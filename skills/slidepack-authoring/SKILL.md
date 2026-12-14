---
name: slidepack-authoring
description: Create, customize, recover and test offline HTML presentations for Slide Pack (slidepack), including single-file decks, staged reveals, local media, live demos and separate speaker cues. Use for slidepack source directories or packed HTML talks.
---

# Author a Slide Pack talk

Run `slidepack help --json` first. Check the installed commands, format version,
options and diagnostic remedies. The examples below use format v1. If only a
repository binary is available, use its path consistently.

## Start with editable files

For a new talk, resolve `SKILL` to the directory containing this SKILL.md.
Use a new destination in the user's workspace. For the standard user install:

```sh
SKILL="$HOME/.agents/skills/slidepack-authoring"
mkdir my-talk &&
  cp -R "$SKILL/assets/templates/live-demo" my-talk/deck &&
  cp "$SKILL/assets/presenter-cues.html" my-talk/cues.html
cd my-talk
```

For an existing talk edit its source in place. If given just a packed file,
use `slidepack inspect --json existing.html` and `slidepack unpack existing.html -o deck`
in a fresh workspace. Keep the payload opaque. Rebuild from source after edits.

Pack **only deck/**. Even unreferenced files are archived. Keep private cues,
drafts, source recordings, tests and generated output outside it. Review comments,
inline data and media metadata too. A hidden element is public.

## Customize the example

- In `deck/index.html`, replace the document title, headings, copy, alt text,
  demo labels and local media. Keep stable, unique fragment IDs on direct
  `main > section` children. Add or remove sections as the story needs. Match
  the IDs in `cues.html` and update timing, actions and fallback lines.
- The bookends frame one question. Use a 16:9 clip with a poster and a text
  alternative. Match the scale, crop and units of comparison figures. For a
  manual build, leave the first point visible and add `data-step hidden` to
  each subsequent point. Adjust row heights for longer builds.
- Set colors and fonts in `theme.css`. Its units fit a 100 by 56.25 rem stage.
  Check line breaks and contrast over actual media. Keep the bottom controls clear.
- `deck.js` handles navigation and playback. `demo.js` runs the example simulator.
  Replace the simulator, inline JSON model and worked example together. The
  demo clones already-resolved DOM into a new tab from a user gesture. Keep
  asset references on real elements, since inert template contents escape URL
  rewriting. For a web demo use a normal `target="_blank" rel="noopener"` link
  and retain a working local fallback. Never navigate the deck away.
- Use static local paths relative to their HTML or CSS file. Copy regular files,
  including fonts, and remove obsolete assets. Bundle scripts as classic JS.
  Read data with `JSON.parse(document.querySelector('#model').textContent)`
  from a script of type `application/json`. Packed assets get blob URLs.
  Avoid runtime path construction, fetch, modules, workers, base tags, local
  iframes and links to sibling documents.

## Build and rehearse

```sh
slidepack validate --json --strict deck &&
  slidepack pack deck -o talk.html &&
  slidepack validate --json --strict talk.html &&
  slidepack inspect --files talk.html
```

Use a fresh output path for each build or replace a known disposable build.
On failure, match findings by `code` against the installed help and fix the
source. Check the file list against the audience assets.

Open the **packed** file by absolute `file://` URL with the network blocked.
In Playwright use an offline context in Chromium and Firefox, record failed
requests, HTTP(S) attempts and page/console errors, and wait for
`window.slidepack?.diagnostics.stage === 'ready'`. Inspect the child frame
`#slidepack-frame`. Send keys through the page before clicking.

- At 1280×720 and 1920×1080, check every slide and final reveal. Compare scroll
  and client dimensions and review screenshots for overlap, clipping and legibility.
- Right, Space or PageDown reveal then advance. Left or PageUp return to the
  previous slide. Home and End jump. S skips the remaining build or clip.
  R restarts the current slide. Check the fragment, counter and visible content.
- Verify decoded images and advancing media time. P toggles play, M toggles
  sound. Confirm playback stops on leaving. Emulate reduced motion and verify
  the clip waits for explicit play and reveals appear without animation.
- Tab to the demo, open with Enter, interact, return and advance without clicking.
  Try the fallback with popups blocked. Print-preview the separate cue sheet.
  Fix failures, repack, and repeat. Report the editable source, packed artifact,
  private sheet and any untested paths separately.
