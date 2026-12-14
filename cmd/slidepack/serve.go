package main

import (
	"context"
	"fmt"
	"net"
	"net/http"
	"os"
	"os/signal"
	"strconv"
	"syscall"
	"time"

	"github.com/pridkett/slidepack/internal/cli"
	"github.com/pridkett/slidepack/internal/validate"
)

func serveCommand() *cli.Command {
	return withGlobals(&cli.Command{
		Name:    "serve",
		Summary: "Serve one packed presentation over HTTP",
		Description: `Validates the packed file before listening, then serves those exact bytes at / for GET and HEAD. Restart after repacking to serve the new file.

Open the printed URL in a browser. By default only this computer can connect. Press Ctrl+C to stop.`,
		Usage: []string{"<file.html> [options]"},
		Arguments: []cli.Argument{
			{Name: "file.html", Summary: "The packed presentation to serve.", Required: true},
		},
		Options: []cli.Option{
			{
				Name: "listen", Type: cli.TypeString, Placeholder: "address", Default: "127.0.0.1",
				Summary: "Local IP address to bind",
				Details: "Use this computer's LAN IP to allow other devices to connect. Use 0.0.0.0 only to listen on all IPv4 interfaces.",
			},
			{
				Name: "port", Type: cli.TypeString, Placeholder: "port", Default: "8787",
				Summary: "TCP port from 1 to 65535, or 0 to pick a free port",
			},
		},
		Notes: []cli.Note{
			{Title: "LAN access", Body: "Anyone who can connect can download the entire deck. Use a trusted network. For HTTPS, keep slidepack on loopback and put a reverse proxy in front of it."},
		},
		Examples: []cli.Example{
			{Summary: "Preview on this computer", Command: "slidepack serve talk.html"},
			{Summary: "Share on a trusted LAN using this computer's IP", Command: "slidepack serve talk.html --listen 192.168.1.42 --port 9000"},
		},
		SeeAlso: []string{"pack", "validate", "inspect"},
		ExitCodes: []cli.ExitCode{
			{Code: exitOK, Name: "ok", Summary: "The server stopped cleanly"},
			{Code: exitError, Name: "error", Summary: "Could not read the file, listen, or finish serving"},
			{Code: exitUsage, Name: "usage", Summary: "Invalid arguments, address or port"},
			{Code: exitInvalid, Name: "invalid", Summary: "The target is not a valid packed presentation"},
		},
		Run: runServe,
	})
}

func runServe(env *cli.Env, v *cli.Values) int {
	applyColor(env, v)
	ip := net.ParseIP(v.String("listen"))
	if ip == nil {
		return reportUsage(env, &cli.UsageError{
			Command: mustLookup(env.App, "serve"), Message: "--listen needs an IP address",
			Hint: "use --listen 127.0.0.1 for local preview and set the port with --port",
		})
	}
	port, err := strconv.ParseUint(v.String("port"), 10, 16)
	if err != nil {
		return reportUsage(env, &cli.UsageError{
			Command: mustLookup(env.App, "serve"), Message: "--port needs a number from 0 to 65535",
		})
	}

	target := v.Args()[0]
	info, err := os.Stat(target)
	if err != nil {
		return fail(env, err)
	}
	if !info.Mode().IsRegular() {
		errorf(env, "%s is not a regular file. Supply one packed HTML file.", target)
		return exitInvalid
	}
	data, err := os.ReadFile(target)
	if err != nil {
		return fail(env, err)
	}
	res := validate.Packed(data, target)
	renderDiagnostics(env.Err, env.ErrStyle, res)
	if !res.Valid {
		errorf(env, "%s is not a valid packed presentation", target)
		return exitInvalid
	}

	// Keep wildcard binds and their local preview URLs in the same IP family.
	network := "tcp6"
	if ip.To4() != nil {
		network = "tcp4"
	}
	ln, err := net.ListenTCP(network, &net.TCPAddr{IP: ip, Port: int(port)})
	if err != nil {
		return fail(env, fmt.Errorf("%w (check --listen or try --port 0)", err))
	}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	printServeURL(env, *ln.Addr().(*net.TCPAddr))
	return fail(env, serveDeck(ctx, ln, data))
}

func printServeURL(env *cli.Env, addr net.TCPAddr) {
	if !addr.IP.IsLoopback() {
		fmt.Fprintln(env.Err, env.ErrStyle.Warn("Anyone who can connect can download the entire deck over unencrypted HTTP."))
	}
	if addr.IP.IsUnspecified() {
		if addr.IP.To4() != nil {
			addr.IP = net.IPv4(127, 0, 0, 1)
		} else {
			addr.IP = net.IPv6loopback
		}
		fmt.Fprintln(env.Out, "For LAN access, replace the loopback address below with this computer's LAN IP.")
	}
	fmt.Fprintf(env.Out, "Open %s\nPress Ctrl+C to stop.\n", env.Style.Value("http://"+addr.String()+"/"))
}

func serveDeck(ctx context.Context, ln net.Listener, data []byte) error {
	server := &http.Server{
		Handler:                      deckHandler(data),
		DisableGeneralOptionsHandler: true,
		ReadHeaderTimeout:            5 * time.Second,
		WriteTimeout:                 2 * time.Minute,
		IdleTimeout:                  30 * time.Second,
	}
	defer server.Close()
	done := make(chan error, 1)
	go func() { done <- server.Serve(ln) }()

	select {
	case err := <-done:
		return err
	case <-ctx.Done():
		shutdown, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		return server.Shutdown(shutdown)
	}
}

// Requests can only see the validated snapshot, even if the file is replaced.
func deckHandler(data []byte) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.EscapedPath() != "/" {
			http.NotFound(w, r)
			return
		}
		if r.Method != http.MethodGet && r.Method != http.MethodHead {
			w.Header().Set("Allow", "GET, HEAD")
			http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
			return
		}
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.Header().Set("Content-Length", strconv.Itoa(len(data)))
		w.Header().Set("Cache-Control", "no-store")
		if r.Method == http.MethodGet {
			w.Write(data)
		}
	})
}
