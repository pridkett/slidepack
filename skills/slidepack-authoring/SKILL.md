---
name: slidepack-authoring
description: Create, customize, recover and test offline HTML presentations for Slide Pack (slidepack), including single-file decks, staged reveals, local media, live demos and speaker notes, presenter controls and private cue sheets. Use for slidepack source directories or packed HTML talks.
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
  cp "$SKILL/assets/presenter-cues.html" my-talk/cues.html &&
  cp "$SKILL/assets/build.py" my-talk/
cd my-talk
```

For an existing talk edit its source in place. If given just a packed file,
use `slidepack inspect --json existing.html` and `slidepack unpack existing.html -o deck`
in a fresh workspace. Keep the payload opaque. Rebuild from source after edits.

Use the standard controls in the template for new talks. Keep the toolbar
visible by default. Customize content and theme without replacing the navigation,
search, shortcuts, progress markers, notes or playback behavior. Use a separate
script for talk-specific interactions. For existing decks preserve custom behavior.

Pack **only deck/** for distribution. Even unreferenced files are archived. Keep private cues,
drafts, source recordings, tests and generated output outside it. Review comments,
inline data and media metadata too. A hidden element is public.

## Customize the example

- In `deck/index.html`, replace the document title, headings, copy, alt text,
  demo labels and local media. Keep stable, unique fragment IDs on direct
  `main > section` children. Add or remove sections as the story needs. Match
  the IDs in `cues.html` and update timing, actions and fallback lines.
  Set `data-duration` on body to the talk length in seconds. Give slides with
  long headings a short `data-title` for search and the presenter window.
- The bookends frame one question. Use a 16:9 clip with a poster and a text
  alternative. Match the scale, crop and units of comparison figures. For a
  manual build, leave the first point visible and add `data-step hidden` to
  each subsequent point. Add `data-label` to name the next reveal in notes.
  Adjust row heights for longer builds. A click on the slide advances. Mark
  interactive regions with `data-interactive` to keep clicks local.
- Use one visible video or audio clip at a time. Clips start muted, loop by
  default, pause on tab changes and wait for P with reduced motion. Add
  `data-once` for a clip that should play just once. Keep audio optional.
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

## Optional 3D turntable

For a package, model or other CSS 3D object, copy `assets/widgets/turntable.js`
beside the talk’s deck.js and load it first with a deferred classic script.
Keep the original template intact. Use one perspective container with a
`data-model` child. Put transforms for individual faces on the grandchildren.
The controller owns the model’s transform. Use local photos and document
which faces you reconstructed.

```html
<div data-turntable data-duration-ms="16000" data-tilt-shrink="0.18"
     style="perspective:150rem" role="img"
     aria-label="Drag to rotate the object. Double-click to restart.">
  <div data-model style="transform-style:preserve-3d">
    <!-- Size the model and position its faces in the talk's theme. -->
  </div>
</div>
```

In the talk’s copy of deck.js, build a map once after declaring `current`.

```js
const models = new Map([...document.querySelectorAll('[data-turntable]')]
  .map(view => [view, createTurntable(view, update)]));
```

In `show`, include `[data-turntable]` alongside video and audio when finding
the first visible element. Use `models.get(element) || element` as the clip
both for comparison and assignment. Check `clip.hasAttribute?.('data-once')`
in both motion handlers. Hide the mute button for clips with `clip.flip`.
Call `clip.flip()` for F when available and keep the normal fallback elsewhere.
P, R, visibility and reduced motion then use the same playback controls as video.
The optional shrink fraction leaves room for large manual tilts.

Test that drag pauses at the chosen angle, a click stays on the slide and
double-click or double-tap resumes from the first pose. Confirm normal reveal
navigation outside the object. In reduced motion wait for manual playback.

## Prepare notes and both builds

Write the speaker's context, evidence, cues, transitions and exact demo
actions in `cues.html`. Use one article per slide with the two divs shown
in the sample. Keep each article well-formed XML, escape ampersands and
use simple formatting such as p, strong, em, code and kbd. Use
`<p data-beat="1">` for the initial view, 2 for the first reveal and so on.
Unnumbered notes apply to the whole slide. Check print layout.

Run the copied builder from the talk directory with Python 3.9+ and slidepack
on PATH. Set `SLIDEPACK_BIN` to override the executable. It validates the
cue mapping, validates and packs both sources, checks both packages and
replaces the two generated files below. It injects notes only in a temporary
copy. Keep the private copy and cues on the presenter's machine.

```sh
python3 build.py &&
  slidepack inspect --files dist/audience.html
```

- Present from **dist/presenter.html**. Press N before sharing the audience
  display. Move the presenter window to the private display and start its
  timer. If popups are blocked, enable them. Only use the inline notes
  fallback on a private screen. The presenter file contains readable notes.
- Share **dist/audience.html**. N opens the timer and controls without notes.
  Unpack into a fresh directory to verify that private phrases are absent.
- For a plain deck without a builder, run `slidepack validate --strict deck`,
  `slidepack pack deck -o dist/audience.html` and
  `slidepack validate --strict dist/audience.html`. Check the packed file list.
  Use a fresh output or replace only known generated files.

## Rehearse offline

Open each **packed** file by absolute `file://` URL with the network blocked.
In Playwright use an offline context in Chromium and Firefox, record failed
requests, HTTP(S) attempts and page/console errors, and wait for
`window.slidepack?.diagnostics.stage === 'ready'`. Inspect the child frame
`#slidepack-frame`. Send keys through the page before clicking.

- At 1280×720 and 1920×1080, check every slide and final reveal. Compare scroll
  and client dimensions and review screenshots for overlap, clipping and legibility.
- Right, Enter, Space or PageDown reveal then advance. Left or Backspace
  undo one step, crossing to the previous slide's final view. Shift+Left or
  PageUp return to the previous slide's first view. S skips, R replays the
  clip or resets the build. Home and End jump to the first and last slides.
- Check the progress bar, counter, help (?), search (/ or digits), H to hide
  and restore controls, and Shift+F to present full screen on the current
  display. Esc exits full screen or closes a panel. Test N, timer, next
  reveal and synchronized navigation from both windows.
- Verify decoded images and advancing media time. P toggles play, M toggles
  sound. Confirm playback stops on leaving. Emulate reduced motion and verify
  the clip waits for explicit play and reveals appear without animation.
- Tab to the demo, open with Enter, interact, return and advance without clicking.
  Test F and blocked popups. Print-preview the separate cue sheet.
  Fix failures, repack, and repeat. Report the editable source, packed artifact,
  private sheet and any untested paths separately.
