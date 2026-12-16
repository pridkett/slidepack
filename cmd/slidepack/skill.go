package main

import (
	"fmt"
	"path/filepath"

	"github.com/pridkett/slidepack/internal/cli"
	"github.com/pridkett/slidepack/internal/inspect"
	"github.com/pridkett/slidepack/internal/unpack"
	"github.com/pridkett/slidepack/skills"
)

func skillCommand() *cli.Command {
	return withGlobals(&cli.Command{
		Name:    "skill",
		Summary: "Print or install the agent skill for authoring presentations",
		Description: `Prints the instructions an agent needs to create, edit, build and test a presentation with slidepack.

The complete skill is compiled into this executable: the instructions, a starter deck with presenter controls, optional widgets, a speaker cue sheet, a build script and the format documentation. It always matches the version you are running and needs no network access.

With no options, prints SKILL.md on stdout. With --output, writes the whole skill to a directory, which is what you need to use its templates or to install it for an agent.`,
		Usage: []string{
			"",
			"--list",
			"--output <directory> [--force]",
		},
		Options: []cli.Option{
			{
				Name: "output", Short: "o", Type: cli.TypeString, Placeholder: "directory",
				Summary: "Directory to write the complete skill into",
				Details: "Created if it does not exist. SKILL.md is written directly inside it, so name the skill's own directory rather than the directory that holds all of your skills.",
			},
			{
				Name: "list", Type: cli.TypeBoolean,
				Summary: "Print only the paths of the bundled files, one per line",
			},
			{
				Name: "force", Type: cli.TypeBoolean,
				Summary: "Write into the destination even if it already contains files",
				Details: "Use this to update an installed skill. Files with the same names are overwritten, including any you edited; other files are left alone.",
			},
			{
				Name: "quiet", Short: "q", Type: cli.TypeBoolean,
				Summary: "Print nothing after writing the skill",
			},
		},
		Examples: []cli.Example{
			{Summary: "Read the instructions", Command: "slidepack skill"},
			{Summary: "See which files are bundled", Command: "slidepack skill --list"},
			{Summary: "Install it for Claude Code",
				Command: "slidepack skill -o ~/.claude/skills/" + skills.Name},
			{Summary: "Install it for agents that read ~/.agents/skills",
				Command: "slidepack skill -o ~/.agents/skills/" + skills.Name},
			{Summary: "Update an installed copy after upgrading slidepack",
				Command: "slidepack skill -o ~/.claude/skills/" + skills.Name + " --force"},
		},
		SeeAlso: []string{"help", "pack", "validate"},
		Run:     runSkill,
	})
}

func runSkill(env *cli.Env, v *cli.Values) int {
	applyColor(env, v)
	output := v.String("output")

	usage := func(message, hint string) int {
		return reportUsage(env, &cli.UsageError{
			Command: mustLookup(env.App, "skill"), Message: message, Hint: hint,
		})
	}
	switch {
	case v.Seen("output") && output == "":
		return usage("--output needs a directory", "name the directory to write the skill into")
	case output != "" && v.Bool("list"):
		return usage("--list and --output cannot be used together", "run them as separate commands")
	case output == "" && v.Bool("force"):
		return usage("--force only applies with --output", "name the directory to write the skill into")
	}

	if output == "" && !v.Bool("list") {
		text, err := skills.Instructions()
		if err != nil {
			return fail(env, err)
		}
		_, err = env.Out.Write(text)
		return fail(env, err)
	}

	files, err := skills.Files()
	if err != nil {
		return fail(env, err)
	}
	if v.Bool("list") {
		for _, f := range files {
			fmt.Fprintln(env.Out, f.Path)
		}
		return exitOK
	}

	// Extraction gives the skill the same staging, overwrite and symlink
	// protection as an unpacked presentation.
	pkg := &unpack.Package{}
	for _, f := range files {
		pkg.Files = append(pkg.Files, unpack.File{Path: f.Path, Mode: 0o644, Data: f.Data})
	}
	res, err := unpack.Extract(pkg, output, unpack.ExtractOptions{Force: v.Bool("force")})
	if err != nil {
		return fail(env, err)
	}
	if v.Bool("quiet") {
		return exitOK
	}
	p := env.Style
	fmt.Fprintf(env.Out, "%s Wrote the %s skill to %s %s\n",
		p.MarkOK(), p.Value(skills.Name), p.Path(output),
		p.Muted(fmt.Sprintf("(%d files, %s)", res.FileCount, inspect.HumanBytes(res.TotalBytes))))
	fmt.Fprintf(env.Out, "  %s %s\n", p.Muted("start with"), p.Path(filepath.Join(output, "SKILL.md")))
	return exitOK
}
