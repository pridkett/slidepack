package main

import (
	"bytes"
	"io/fs"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestSkillPrintsInstructionsVerbatim(t *testing.T) {
	want, err := os.ReadFile(filepath.Join("..", "..", "skills", "slidepack-authoring", "SKILL.md"))
	if err != nil {
		t.Fatal(err)
	}
	code, out, errOut := capture(t, "skill")
	if code != exitOK || out != string(want) || errOut != "" {
		t.Errorf("exit = %d, matches SKILL.md = %v, stderr = %q", code, out == string(want), errOut)
	}
}

// The repository is the source of truth: the exported skill must contain every
// file in it, byte for byte, plus the format documentation.
func TestSkillExportMatchesTheRepository(t *testing.T) {
	want := map[string][]byte{}
	add := func(name, src string) {
		data, err := os.ReadFile(src)
		if err != nil {
			t.Fatal(err)
		}
		want[name] = data
	}
	root := filepath.Join("..", "..", "skills", "slidepack-authoring")
	err := filepath.WalkDir(root, func(p string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		// go:embed leaves these out on purpose.
		if strings.HasPrefix(d.Name(), ".") || strings.HasPrefix(d.Name(), "_") {
			if d.IsDir() {
				return filepath.SkipDir
			}
			return nil
		}
		if !d.IsDir() {
			rel, _ := filepath.Rel(root, p)
			add(filepath.ToSlash(rel), p)
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	for _, name := range []string{"source-format.md", "format-v1.md"} {
		add("references/"+name, filepath.Join("..", "..", "docs", name))
	}

	dest := filepath.Join(t.TempDir(), "skills", "slidepack-authoring")
	if code, _, errOut := capture(t, "skill", "-o", dest); code != exitOK {
		t.Fatalf("exit = %d: %s", code, errOut)
	}
	_, out, _ := capture(t, "skill", "--list")
	listed := strings.Fields(out)
	if len(listed) != len(want) {
		t.Errorf("listed %d files, want %d:\n%s", len(listed), len(want), out)
	}
	for _, name := range listed {
		got, err := os.ReadFile(filepath.Join(dest, filepath.FromSlash(name)))
		if err != nil {
			t.Error(err)
		} else if data, ok := want[name]; !ok || !bytes.Equal(got, data) {
			t.Errorf("%s does not match the repository", name)
		}
	}

	if code, _, errOut := capture(t, "validate", "--strict", filepath.Join(dest, "assets", "templates", "live-demo")); code != exitOK {
		t.Errorf("the exported starter deck is not valid: %s", errOut)
	}
}

func TestSkillOverwritesOnlyWithForce(t *testing.T) {
	dest := t.TempDir()
	skill := filepath.Join(dest, "SKILL.md")
	mustWrite(t, skill, "edited")
	mustWrite(t, filepath.Join(dest, "mine.txt"), "keep")

	code, _, errOut := capture(t, "skill", "-o", dest)
	if code != exitError || !strings.Contains(errOut, "--force") {
		t.Errorf("exit = %d, stderr = %q; want a refusal that mentions --force", code, errOut)
	}
	if got, _ := os.ReadFile(skill); string(got) != "edited" {
		t.Error("a refused export changed an existing file")
	}

	code, out, errOut := capture(t, "skill", "-o", dest, "--force", "--quiet")
	if code != exitOK || out != "" {
		t.Errorf("exit = %d, stdout = %q, stderr = %q", code, out, errOut)
	}
	if got, _ := os.ReadFile(skill); string(got) == "edited" {
		t.Error("--force did not update SKILL.md")
	}
	if got, _ := os.ReadFile(filepath.Join(dest, "mine.txt")); string(got) != "keep" {
		t.Error("--force changed an unrelated file")
	}
}

func TestSkillRejectsConflictingOptions(t *testing.T) {
	for _, args := range [][]string{
		{"skill", "--force"},
		{"skill", "--output="},
		{"skill", "--list", "-o", "unused"},
		{"skill", "unexpected"},
	} {
		if code, out, _ := capture(t, args...); code != exitUsage || out != "" {
			t.Errorf("%v: exit = %d, stdout = %q; want a usage error", args, code, out)
		}
	}
}
