// Package docs embeds the format documentation, so a lone slidepack binary
// can hand it out with the authoring skill.
package docs

import "embed"

// Files holds the source-format guide and the packed-format specification.
//
//go:embed source-format.md format-v1.md
var Files embed.FS
