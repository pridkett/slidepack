// Package skills embeds the Slide Pack authoring skill, so the instructions
// and templates an agent needs always match the binary it is running.
package skills

import (
	"embed"
	"io/fs"
	"path"

	"github.com/pridkett/slidepack/docs"
)

// Name is the skill's name, and the conventional name of its directory.
const Name = "slidepack-authoring"

// Embedding the directory by name skips files that begin with "." or "_",
// which keeps .DS_Store and __pycache__ out of the binary.
//
//go:embed slidepack-authoring
var tree embed.FS

// File is one file of the skill, with a slash-separated path relative to the
// skill directory.
type File struct {
	Path string
	Data []byte
}

// Instructions returns SKILL.md.
func Instructions() ([]byte, error) {
	return tree.ReadFile(Name + "/SKILL.md")
}

// Files returns the complete skill: the skill directory, plus the format
// documentation under references/.
func Files() ([]File, error) {
	skill, err := fs.Sub(tree, Name)
	if err != nil {
		return nil, err
	}
	files, err := collect(nil, skill, "")
	if err != nil {
		return nil, err
	}
	return collect(files, docs.Files, "references")
}

func collect(files []File, fsys fs.FS, prefix string) ([]File, error) {
	err := fs.WalkDir(fsys, ".", func(p string, d fs.DirEntry, err error) error {
		if err != nil || d.IsDir() {
			return err
		}
		data, err := fs.ReadFile(fsys, p)
		if err != nil {
			return err
		}
		files = append(files, File{Path: path.Join(prefix, p), Data: data})
		return nil
	})
	return files, err
}
