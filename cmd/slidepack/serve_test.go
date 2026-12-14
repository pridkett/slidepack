package main

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/pridkett/slidepack/internal/cli"
)

func TestServeMetadata(t *testing.T) {
	code, out, errOut := capture(t, "help", "--json", "serve")
	var cmd cli.Command
	if err := json.Unmarshal([]byte(out), &cmd); err != nil || code != exitOK {
		t.Fatalf("help --json serve: %v, exit %d: %s", err, code, errOut)
	}
	if cmd.Name != "serve" || len(cmd.Arguments) != 1 || !cmd.Arguments[0].Required {
		t.Fatalf("unexpected command: %+v", cmd)
	}
	for name, want := range map[string]string{"listen": "127.0.0.1", "port": "8787"} {
		if opt, ok := cmd.Option(name); !ok || opt.Default != want {
			t.Errorf("--%s default = %q, want %q", name, opt.Default, want)
		}
	}
}

func TestServeRejectsBadArguments(t *testing.T) {
	for _, args := range [][]string{
		{"serve"}, {"serve", "one.html", "two.html"},
		{"serve", "deck.html", "--listen="}, {"serve", "--listen", "127.0.0.1:80", "deck.html"},
		{"serve", "deck.html", "--port=-1"}, {"serve", "--port", "65536", "deck.html"},
		{"serve", "deck.html", "--port", "http"},
	} {
		if code, _, msg := capture(t, args...); code != exitUsage || !strings.Contains(msg, "usage:") {
			t.Errorf("%v: exit %d, stderr %q", args, code, msg)
		}
	}
}

func TestServeValidatesBeforeListening(t *testing.T) {
	// Hold the port throughout. Only a valid deck should reach the bind.
	ln, err := net.Listen("tcp4", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer ln.Close()
	port := strconv.Itoa(ln.Addr().(*net.TCPAddr).Port)
	packed := packFixture(t, "basic")
	dir := filepath.Dir(packed)
	for _, tc := range []struct {
		path string
		code int
		want string
	}{
		{filepath.Join(dir, "absent.html"), exitError, "absent.html"},
		{dir, exitInvalid, "regular file"},
		{fixturePath("basic/index.html"), exitInvalid, "NOT_SLIDEPACK"},
		{corruptFixture(t), exitInvalid, "PAYLOAD_HASH_MISMATCH"},
		{packed, exitError, port},
	} {
		code, out, msg := capture(t, "serve", "--listen=127.0.0.1", tc.path, "--port", port)
		if code != tc.code || out != "" || !strings.Contains(msg, tc.want) {
			t.Errorf("%s: exit %d, stdout %q, stderr %q", tc.path, code, out, msg)
		}
	}
}

func TestServeURL(t *testing.T) {
	// Exercise LAN and wildcard output without opening a public listener.
	for _, tc := range []struct {
		ip, host string
		warn     bool
	}{
		{"127.0.0.1", "127.0.0.1", false},
		{"192.168.1.42", "192.168.1.42", true},
		{"::1", "[::1]", false},
		{"0.0.0.0", "127.0.0.1", true},
		{"::", "[::1]", true},
	} {
		var out, msg strings.Builder
		env := &cli.Env{Out: &out, Err: &msg, Style: &cli.Palette{}, ErrStyle: &cli.Palette{}}
		printServeURL(env, net.TCPAddr{IP: net.ParseIP(tc.ip), Port: 9000})
		if !strings.Contains(out.String(), "http://"+tc.host+":9000/") || !strings.Contains(out.String(), "Ctrl+C") {
			t.Errorf("%s: unexpected instructions %q", tc.ip, out.String())
		}
		if strings.Contains(msg.String(), "unencrypted") != tc.warn {
			t.Errorf("%s: unexpected warning %q", tc.ip, msg.String())
		}
	}
}

func TestServeDeck(t *testing.T) {
	data, err := os.ReadFile(packFixture(t, "browser"))
	if err != nil {
		t.Fatal(err)
	}
	ln, err := net.Listen("tcp4", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	ctx, cancel := context.WithCancel(context.Background())
	done := make(chan error, 1)
	go func() { done <- serveDeck(ctx, ln, data) }()
	t.Cleanup(func() {
		cancel()
		select {
		case err := <-done:
			if err != nil {
				t.Errorf("shutdown: %v", err)
			}
		case <-time.After(6 * time.Second):
			t.Error("server did not stop")
		}
	})

	client := &http.Client{
		Timeout:       5 * time.Second,
		CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
	}
	for _, tc := range []struct {
		method, path string
		status       int
	}{
		{"GET", "/", 200}, {"HEAD", "/", 200},
		{"GET", "/deck.html", 404}, {"GET", "/index.html", 404}, {"HEAD", "/secret", 404},
		{"GET", "/assets/", 404}, {"GET", "//", 404}, {"GET", "/../", 404},
		{"GET", "/%2e%2e/secret", 404}, {"GET", "/favicon.ico", 404},
		{"POST", "/", 405}, {"PUT", "/", 405}, {"DELETE", "/", 405},
	} {
		t.Run(tc.method+" "+tc.path, func(t *testing.T) {
			req, err := http.NewRequest(tc.method, "http://"+ln.Addr().String()+tc.path, nil)
			if err != nil {
				t.Fatal(err)
			}
			resp, err := client.Do(req)
			if err != nil {
				t.Fatal(err)
			}
			defer resp.Body.Close()
			body, err := io.ReadAll(resp.Body)
			if err != nil {
				t.Fatal(err)
			}
			if resp.StatusCode != tc.status {
				t.Fatalf("status = %d, want %d", resp.StatusCode, tc.status)
			}
			if tc.status == 405 && resp.Header.Get("Allow") != "GET, HEAD" {
				t.Error("missing or incorrect Allow header")
			}
			if tc.status == 200 {
				if resp.Header.Get("Content-Type") != "text/html; charset=utf-8" || resp.ContentLength != int64(len(data)) {
					t.Errorf("unexpected headers: %v", resp.Header)
				}
				if tc.method == "GET" && !bytes.Equal(body, data) {
					t.Error("response differs from packed file")
				}
			}
			if tc.method == "HEAD" && len(body) != 0 {
				t.Error("HEAD returned a body")
			}
		})
	}
}
