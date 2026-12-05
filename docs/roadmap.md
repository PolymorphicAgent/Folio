# Folio: roadmap

The plan from v1.0.0 (the claude.ai handoff, set up for Claude Code) to v2.0.0: everything the user asked for in December 2026 (decisions.md), then a comprehensive and exhaustive final review and test. After the plan: what comes after v2.0.0, and the history of every part. Code references are as of v1.0.0; line numbers drift as versions land.

## How the work runs

- **Versions and branches.** Each version is one branch (named in its section) and one merge to main (`git merge --no-ff`). A merged version is complete in itself: no half-built feature reaches main, so the homelab can update at any time. Measure and inline LaTeX are one version each, as the user asked ("dedicate a 3rd digit version and add everything"); they're built in steps on their one branch and merge once. (Every version here has three digits; a version each for these two is Claude's reading of the user's "3rd digit version".)
- **The steps of a version:**
  1. The main session opens the branch from main and commits its progress note, `.progress/<branch>.md`: the goal, this section as a checklist, the next step.
  2. A Sonnet agent implements it, committing after every step with the note updated, so if it's stopped (usage limits), the next agent resumes from the branch alone. Haiku takes the mechanical parts: bulk edits, doc ticks, summaries of test logs.
  3. The suites run: unit, server, and the browser suite (in the background; it takes several minutes).
  4. An Opus review (effort high; for the big versions, several reviewers by area) reads the diff against this section, CLAUDE.md and decisions.md. Its findings are checked against the code, and what holds up is fixed.
  5. The main session tries the feature in the in-app browser, with screenshots (very wide windows too), then prepares the merge as CLAUDE.md says (up to date with main, `FOLIO_BUILD`, the root folio.html, the roadmap line, audit ticks, progress note deleted) and merges.
- **Two lanes.** Versions that touch different files run side by side, each in its own worktree ("Runs beside" below). Worktrees share the main checkout's virtual environment and fonts and run `npm run setup` once for their own node_modules (v1.1.0), and each lane runs the suites on ports of its own; until v1.1.0 is merged, the two lanes don't run the server suite at the same time. Merges stay one at a time: the second one merges main in and runs the suites again first.
- **Checkpoints.** A couple, as the user asked: after v1.3.1 and after v1.6.0, work pauses until the user has tested main with a checklist of only what Claude couldn't test (other PDF viewers, touch screens and styluses, Safari, the homelab, their own documents). What they find is fixed first, in a version of its own (v1.3.2, v1.6.1). A third and last checklist, after v1.9.1, is the user's part of v2.0.0's final review and test.
- **Tags** mark major commits only: v1.0.0, the two checkpoint releases (v1.3.1 and v1.6.0) and v2.0.0. Claude counts the checkpoint releases as major commits because they're the tested versions the homelab can go back to (Claude's reading; decisions.md).
- **Deploying.** Claude commits and never pushes. Main reaches the homelab when the user pushes it to GitHub (`origin`) and runs `update.sh` there (v1.1.2).
- **Downloads.** The user approved v1.1.0's test tools. Anything else waits for their yes, and the steps that need one say so: pdfjs-dist 3.11.174 and Playwright's Firefox and WebKit (v1.1.1, v1.9.1), qpdf and a collection of public PDFs (v1.9.1). "Both PDF.js builds" below holds once v1.1.1 is in. The test browser loads what the page itself loads (MathJax, Google Fonts) from the network, as Folio does for its users. Claude asks once, listing each download with its source and size, and doesn't stop to wait: v1.1.1 runs when the yes comes (until then the stand-in stays), and v1.9.1's items are asked again before v1.9.1 if still open. Without a yes, Firefox goes on the checklists.
- **Every feature version** also does what CLAUDE.md's "When a feature lands" asks: the tour, the shortcut sheet, unit and browser tests, screenshots, docs; and in README.md, what it adds moves from "Coming in version 2.0" into "What it does".
- **Claude's choices and additions** below (where the user's answers left room, or beyond what they asked) are marked as such and go into decisions.md as each version lands; the user can change any of them.

## At a glance

| Version | Branch | What | Needs | Runs beside | Size |
|---|---|---|---|---|---|
| v1.0.0 | chore/claude-code-setup | The handoff, set up for Claude Code | | | done |
| v1.1.0 | chore/tests-windows | The test suites run on Windows | v1.0.0 | v1.1.2 | M |
| v1.1.1 | chore/tests-pdfjs3 | The browser suite also runs on the real PDF.js 3.11 (Claude's addition; its downloads need a yes) | v1.1.0 | v1.1.2, v1.1.3 | S–M |
| v1.1.2 | chore/deploy-git | Deploying by git fast-forward; server and Docker hardening | v1.0.0 | v1.1.0, v1.1.1 | M |
| v1.1.3 | fix/audit-data | The audit's standalone fixes: data and privacy | v1.1.0 | v1.1.1, v1.1.5, v1.2.x | M |
| v1.1.4 | fix/audit-output | The audit's standalone fixes: output | v1.1.0 | v1.1.5, v1.2.x | S–M |
| v1.1.5 | fix/audit-interaction | The audit's standalone fixes: interaction | v1.1.0 | v1.1.3, v1.1.4 | M |
| v1.2.0 | feat/toolbar | Toolbar: Shapes and Measure buttons, pinned Pen, disabled buttons | v1.1.0 | v1.1.3, v1.1.4, v1.3.0 | M |
| v1.2.1 | feat/tool-options | Options popover for the pen and shapes; stylus only | v1.2.0 | v1.1.4, v1.3.0 | M |
| v1.2.2 | feat/eraser | The eraser | v1.2.1 | v1.3.0 | M–L |
| v1.3.0 | feat/stacking | One stacking order per page, the same on screen and in the file | v1.1.4 | v1.2.x | L |
| v1.3.1 | feat/comments-behind | Annotate items sent behind become page content | v1.2.2, v1.3.0 | | M |
| **CP1** | | Checkpoint 1; tag v1.3.1 | | | |
| v1.3.2 | fix/checkpoint-1 | What the user's testing at CP1 found | v1.3.1, then CP1's testing | | ? |
| v1.4.0 | feat/graphemes | Text handled by grapheme clusters | CP1 | v1.5.x | M |
| v1.4.1 | feat/picture-glyphs | Emoji and every script saved as picture glyphs | v1.4.0 | v1.5.x | L |
| v1.4.2 | feat/picture-glyphs-fields | Picture glyphs in form fields | v1.4.1 | v1.5.x | S–M |
| v1.5.0 | feat/paste-pointer | Paste at the pointer; Ctrl+Shift+V pastes in place | CP1 | v1.4.x | S–M |
| v1.5.1 | feat/page-clipboard | Copying and moving pages between documents | v1.5.0 | v1.4.x, v1.6.0 | L |
| v1.6.0 | feat/measure | Measure: corners and lengths, snapping, labels, the scale from a measurement | v1.4.1 | v1.5.x | XL |
| **CP2** | | Checkpoint 2; tag v1.6.0 | | | |
| v1.6.1 | fix/checkpoint-2 | What the user's testing at CP2 found | v1.6.0, then CP2's testing | | ? |
| v1.7.0 | feat/font-match | Font matching by appearance, with a top-5 chooser | CP2 | v1.7.2, v1.9.0 | L |
| v1.7.1 | feat/font-match-installed | Comparing the computer's installed fonts too (Claude's addition) | v1.7.0 | v1.7.2, v1.9.0 | M |
| v1.7.2 | feat/edit-text-find | Original text under edits hidden; Find searches Folio's text | CP2 | v1.7.0, v1.7.1, v1.8.x | M |
| v1.8.0 | feat/download-options | Download options: compression and shrinking images | CP2 | v1.7.2, v1.9.0 | L |
| v1.8.1 | feat/flatten | Flatten pages to images | v1.8.0 | v1.9.0 | M |
| v1.9.0 | feat/math | Inline LaTeX: `$...$` in text, on screen and in saved files | v1.7.2 | v1.7.0, v1.7.1, v1.8.x | XL |
| v1.9.1 | chore/final-review | The final review and test (the first half of v2.0.0's) | all of the above | | L |
| **Final checkpoint** | | The user's last checklist | | | |
| v2.0.0 | chore/v2-release | What the final checkpoint found; the release; tag v2.0.0 | the final checkpoint | | S–M |

"CP1" and "CP2" in later versions' Needs include their fix versions (v1.3.2, v1.6.1), which come first. Sizes: S under about 150 changed lines, M up to about 400, L more, XL more than about 1000 (built in steps). The lanes: before CP1, v1.1.0, v1.1.1, v1.1.5 and v1.2.x in one, and v1.1.2, then v1.1.3, v1.1.4 and v1.3.0 in the other (v1.1.3 starts once v1.1.0 is merged); before CP2, v1.4.x and v1.6.0 in one, v1.5.x in the other; before the final review, v1.7.0, v1.7.1 and v1.8.x in one, v1.7.2 and v1.9.0 in the other.

## v1.0.0: the handoff, set up for Claude Code

On chore/claude-code-setup: CLAUDE.md; build.sh restored from the handoff and made portable (it rebuilds the released page byte for byte); `.gitattributes` (LF) and `.gitignore`; the December audit (audit-2026-12.md: 67 verified bugs); the user's decisions recorded; README.md; this roadmap; HANDOFF.md retired. The merge sets `FOLIO_BUILD` to `v1.0.0` and is tagged v1.0.0.

## v1.1: infrastructure and fixes

### v1.1.0 The test suites run on Windows (chore/tests-windows)
**Goal:** the unit, server and browser suites run on this machine as they did in the claude.ai container, one command each, the browser suite in a single run, and two lanes can run them at once.

Setup (the installs the user approved):
- `tests/package.json`, private, exact versions: playwright (pinned to what installs), pdfjs-dist 5.x (the newest 5.x whose `web/pdf_viewer.css` page.py can read), pdf-lib 1.17.1. `npx playwright install chromium` fetches the headless shell and the full Chromium the forced-dark section launches.
- `tests/requirements.txt` (Pillow, reportlab, pikepdf, pypdfium2 below 5 for the 4.x API the tests use, fonttools) in `tests/.venv`.
- `tests/fetch_fonts.py` (standard library only): DejaVu 2.37, Carlito, Latin Modern OTF and GNU Unifont's sample OTF into `tests/.cache/fonts` (ignored), from a manifest of URL, sha256 and licence; checksums recorded on the first fetch, then enforced. Check that the Unifont build is a CID-keyed CFF whose glyph ids differ from its CIDs, as the tests need. Caladea isn't fetched: only tools/twins.py uses it, to rebuild the bundled twins, which nothing before v2.0.0 does.
- `tests/testenv.py` and environment variables (`FOLIO_PY`, `FOLIO_FONTS`, `FOLIO_PDFJS_DIR`, `FOLIO_PORT`, `FOLIO_TIMEOUT`) shared by the runners. The virtual environment and the fonts are found in the main checkout by default (through `git rev-parse --git-common-dir`).
- `npm run setup`: `npm ci` in tests/ (quick, from npm's cache), then the virtual environment and the fonts if the main checkout lacks them. A new worktree runs it once; Playwright's browsers are installed once per user.
- Tesseract through winget, once: `page.py --regen-ocr` writes `tests/browser/fixtures/scan.png` and `ocr-scan.json`, which are committed; normal runs read them, so the tests no longer need tesseract.

Changes:
- run_unit_tests.py takes its fonts from testenv; a check whose font is missing skips with a message instead of aborting the harness (S-infra-35).
- `tests/browser/run.mjs` replaces run.sh: a temporary folder, page.py, an in-process static server with explicit MIME types, smoke.js with a timeout (default 1200 s), cleanup even after a failure (S-infra-37), and `FOLIO_PART=1|2|3` cut in memory for quick loops. split.py and the `run[0-9].js` ignore entry go.
- **Ports:** one helper hands out free ports (or takes `FOLIO_PORT`): the static server, the feedback service, its panel and the ntfy stand-in in smoke.js (8765 to 8768 today, behind 46 hard-coded addresses, with the allowed origins and the sample strings derived from them), and the three servers tests/server/test.js starts (18766 to 18768). So two lanes run the suites at once without colliding.
- smoke.js loads playwright and pdf-lib from `tests/node_modules`; one helper runs Python with `execFileSync(PY, args)` at the 27 call sites that built POSIX shell strings (S-infra-36), with `PYTHONUTF8=1`; screenshots only with `SHOTS`, into `SHOTS_DIR` or the temporary folder (S-infra-39).
- page.py builds from `dist/folio.html`, takes PDF.js from `FOLIO_PDFJS_DIR` or tests/node_modules, writes LF, and finds fonts through testenv. tools/twins.py reads `FOLIO_FONTS`.
- The server suite's one Windows failure: its path check uses `path.resolve`.
- **Known failures:** `tests/known-failures.json` maps a check's name to an audit ID. Both runners report those checks as known instead of failing, and fail when a listed check starts passing, so the list can't go stale; the fix versions remove entries as they fix them.
- npm scripts: `npm test` (all three), `npm run unit`, `server`, `browser`, `fonts`, `setup`.
- The first full run triages version drift (pdfjs-dist, pikepdf, pypdfium2, Chromium): a check that fails for harness reasons gets a harness fix; a real Folio bug goes into the audit, for v1.1.3 to v1.1.5, and into the known failures.
- Docs: testing.md rewritten for Windows (setup, commands, timings, worktrees and lanes, the quirks that still hold); CLAUDE.md's test commands and Windows status; hosting.md's container section becomes a note.

**Done when:** the unit checks (262) pass with the fonts fetched and skip cleanly without them; the server suite (29) passes; the browser suite's 354 checks pass in one background run; each suite with no failures except those listed in known-failures.json, each with its audit ID; and the browser suite's time is recorded.

### v1.1.1 The browser suite also runs on the real PDF.js 3.11 (chore/tests-pdfjs3)
**Goal:** test against the exact PDF.js build production loads, which until now only the user's own testing covered. Claude's addition. It starts once the user says yes to its downloads (pdfjs-dist 3.11.174 from npm; Playwright's Firefox and WebKit); until then, merges keep using the stand-in.
- An npm alias, `pdfjs-dist-3`, for pdfjs-dist@3.11.174; one comparison confirms its `build/pdf.min.js` and `pdf.worker.min.js` are byte-identical to the cdnjs 3.11.174 files Folio loads.
- `FOLIO_PDFJS=3`, the default once it passes: page.py keeps Folio's own loader and points the CDN addresses at the local copy (same origin, so the real worker runs). `FOLIO_PDFJS=5` keeps today's stand-in, for a later upgrade.
- Checks become mode-aware where the builds differ only for the harness (the text layer's DOM, `annotationStorage` with `noView` or `hidden`). A difference that is a real Folio bug under 3.11 is fixed here if small, or added to the audit.
- `npx playwright install firefox webkit` and a `FOLIO_BROWSER` switch: a first run of the sections that aren't Chromium-specific in Firefox and WebKit, to learn where Folio stands there; recorded in testing.md, not a gate.
- From here on a merge needs the browser suite in mode 3; checkpoints and the final review run both modes.
- Docs: testing.md; CLAUDE.md's Tests bullet and decisions.md's Testing bullet (the real PDF.js 3.11 is now covered by the suite, and Firefox and WebKit have had a first run).

**Done when** both modes pass.

### v1.1.2 Deploying by git fast-forward; server and Docker hardening (chore/deploy-git)
**Goal:** the homelab updates with a `git pull --ff-only` and a script, in the layout the user described (a compose folder holding the Dockerfile, the `.env`, the compose file and `Folio/`, a clone of this repository); and the approved hardening (improvements A and B).

The repository:
- The root `Dockerfile`, `docker-compose.folio.yml` and `feedback.js` go (duplicates of deploy/ and server/); `.env` leaves git with `git rm --cached` (S-infra-30; it only held the example's placeholders, and the file itself stays, ignored). The root folio.html stays as the release build.
- `deploy/` holds the templates, named so a compose folder shared with other services keeps its own files: `Dockerfile.folio`, whose build context is the compose folder (it copies `Folio/server/feedback.js` and `Folio/folio.html`, runs as `USER node`, keeps the health check); `Dockerfile.folio.dockerignore`, an allow-list of just those two files (`*`, then `!Folio/server/feedback.js` and `!Folio/folio.html`), which BuildKit applies to that Dockerfile only; `docker-compose.folio.yml` (`build: {context: ., dockerfile: Dockerfile.folio}`, `env_file: .env`, `read_only` with a tmpfs `/tmp`, `cap_drop: [ALL]`, `no-new-privileges`, the data volume, the same ports); `.env.example`; and `update.sh`.
- `update.sh`, run in the compose folder: `git -C Folio pull --ff-only`; each template that changed is copied over after the old one is saved as `.bak` (the compose file only if it's Folio's own; if the service lives in a shared compose file, it says what changed instead); `.env` is made from the example when missing and never overwritten, and settings the example has but `.env` lacks are named; `docker compose config` checks the result; then `docker compose up -d --build folio`. (Claude's choices, which the user can change: the `.folio` names, the `.bak` copies, and the script rebuilding the service after copying.)
- The clone pulls from GitHub, so main reaches the homelab only when the user pushes it (`git push origin main --tags`); Claude never pushes. deploy/README.md says so.

The server (server/feedback.js), each change with server tests:
- Panel-key attempts through `Authorization: Bearer` count against the sign-in limit (S-infra-29).
- `CLIENT_IP_HEADER` is believed only from `TRUSTED_PROXIES` (address ranges; by default loopback and Docker's private ranges); the leftmost entry of a list is never trusted; IPv6 is limited per /64 (C4-8). `LOG_CLIENTS=1` logs each report's socket address and the address used, to check this on the homelab.
- The panel refuses the placeholder key `change-me` (Folio itself keeps being served); keys under 16 characters get a warning in the log (S-infra-33).
- Sign-in gives a random session token kept by the server, which Sign out revokes; the cookie is `Secure` when the request came over HTTPS (S-infra-32). Everyone signs in once more after the update.
- A half-written last line is repaired at start; unreadable lines go to `reports.bad.jsonl` instead of being dropped at the next save (S-infra-31).
- `readBody` always settles (S-infra-40); when `MAX_REPORTS` is reached, the oldest reports marked done go first, and ntfy says the store is full (S-infra-34).
- The served page can't be framed (`frame-ancestors 'none'`, `X-Frame-Options: DENY`; Claude's addition to improvement A).

Docs: deploy/README.md (the new setup, moving from the old `folio/` folder while keeping its `.env`, pushing and updating, the checklist with the new checks), hosting.md's settings, decisions.md. Docker isn't installed on this machine, so the compose file and Dockerfile are checked by parsing them and by the user's homelab run at CP1.

**Done when** the server suite passes with its new checks.

### v1.1.3 The audit's standalone fixes, part 1: data and privacy (fix/audit-data)
**Goal:** a third of audit-2026-12.md's standalone list, each with a regression check where the harness can reach it. Any found not to be a bug moves to the audit's refuted list with the reason. (The same for v1.1.4 and v1.1.5.)
- **Work that could be lost:** Restore › Replace empties the library before reading the backup (C4-3); closing a background tab whose last save failed (C4-2); switching tabs during a save (C4-1); Images to PDF over a clean document leaves a ghost tab (C1-2); a throw while saving background documents (C4-9); a document removed in one browser tab comes back without its files when another tab saves it (C4-4; the rest of that item, two tabs saving one document with the last save winning, is documented and was refuted); undoing a password change and the stored copy (C4-5).
- **Fonts' storage:** failed writes reported as saved, one bad font stopping the rest (C2-6).
- **Feedback privacy:** an old draft replacing the error text (C4-6); file names beyond the open documents' (C4-7).
- **Docs:** Caladea's licence (S-infra-38).

### v1.1.4 The audit's standalone fixes, part 2: output (fix/audit-output)
- **The high one, first:** text in a removed user font stops its page from drawing (C2-1).
- **Wrong output:** style changes lost when an edit is written into the original operation (C2-3); PDF fonts after switching documents (C2-2); Folio's drawing and the page's own unbalanced content (C3-3: found not to be a bug, pdf-lib's normalize already wraps it; the check stays as a guard); URLs written unescaped (C3-7, S-chars-16); a deleted page's content kept by a non-link action (C3-9); text boxes always saved with /Helv (S-chars-17); a CID-keyed OpenType font of the user's whose glyph ids differ from its CIDs draws the wrong glyphs in Chrome's viewer (pdfium) although Folio writes the right codes (S-cid-1, found by v1.1.0's sharper check: that browser check is a known failure until this is fixed, and its entry leaves tests/known-failures.json when it passes).

### v1.1.5 The audit's standalone fixes, part 3: interaction (fix/audit-interaction)
- A measurement's whole box catching clicks (S-measure-26); the rubber band and pointercancel (C3-8); destinations on pages turned 90 or 270° (C1-3); dragging onto a turned page (C1-4); redo cleared by an unchanged crop (C1-5); re-editing a turned edit (C2-4); TextEdit.done undoing the wrong step (C2-9); pasting huge text (C2-10); unhandled TextModel rejections (C2-11); the bookmark group added after an undone insert (C1-6); Paste image onto a page that's gone (C1-7); signing into and the ghost of fields on turned pages (C3-5, C3-6).
- Moved to v1.6.0, where Measure's drags are rewritten: C2-5, C2-7, C2-8.

## v1.2: pen, eraser and toolbar

### v1.2.0 Toolbar layout (feat/toolbar)
**Goal:** the pen easy to find and the Annotate strip shorter (the user's main issue 1; their choice of a, b and c, not d), and improvement E.
- Annotate becomes Select, Hand | Note, Stamp, Highlight, Underline, Strikethrough | Pen, Eraser (from v1.2.2) | Text box, Shapes, Measure: 12 buttons instead of 17.
- **Split buttons,** a new kind of strip item (`{id, label, items}`): the main part runs the last member used, showing its icon and label (remembered in Prefs); the arrow opens a menu of the members with their keys. Shapes holds rectangle, ellipse, line and arrow; Measure holds distance, perimeter and area, then Scale (an action, never "last used"). One helper flattens the items for the eight readers of `group.items` (renderStrip, setGroup, the key lookup, help.js, StripFit's More menu, the splices in forms.js and pdfimages.js, the pushes in measure, pagetools, watermark and fonts). R, O, L, A and D still pick their tools directly.
- A `bus.on('tool')` listener keeps a split button's main part on the tool in use, however it was chosen (keys, menus, the tour), and renderStrip follows the same rule. Code that finds a member's button (`#strip [data-tool=…]`, as fillsign.js and forms.js do for anchors) falls back to its split button.
- **Pinning:** items marked `pin` (Pen, and the Eraser from v1.2.2) never move into More, at any width; StripFit sheds the others from the end first.
- The More menu keeps its groups' separators (a status.md gap).
- The Edit group's rail icon is no longer a pencil, which read as the Pen.
- **Disabled buttons:** the strip shows an action disabled when its existing `on()` test (the gate Actions.run uses) is false, refreshed on page, current-page, document and undo changes and when the page selection changes (PageSel gets a change hook); More's menu items follow it (Remove crop with nothing cropped: S-pen-5). History's own handling of Undo and Redo stays.
- The top bar at about 900 px with a document open: the zoom box no longer covers the Settings and shortcut buttons (status.md).
- S-pen-6 (a misleading comment in StripFit).
- **Tests:** the strip at 2560, 1920, 1440, 1280, 1024, 768 and 390 px, with the Pen visible at every width; split menus and their keys; the main part following a tool chosen by its key; More's separators; a disabled Remove crop; screenshots wide and narrow.
- **Tour:** the Annotate page shows the Shapes and Measure buttons.

### v1.2.1 Options popover for the pen and shapes (feat/tool-options)
**Goal:** change the pen's color, thickness and opacity while drawing (feedback; main issue 1), and improvement D.
- Clicking the active tool again, or pressing its key again, opens its options; a second click, Escape, a press outside or another tool closes them. A tool hook, `again(btn)`, in renderStrip; the More button anchors the popover when the tool is in More. On a split button, clicking the main part while its member is the tool in use opens that member's options, anchored to the split button; the arrow always opens the members' menu.
- One builder for every tool's options: a live preview, color swatches that stay open (colorPop's grid split out), a custom color, thickness as a slider with presets drawn at their true relative size, and opacity, remembered per kind in CmStyle (which gains opacity). Pen: color, thickness, opacity. Rectangle and ellipse: outline, fill, thickness, opacity. Line and arrow: color, thickness, opacity. Highlight: its colors and opacity.
- The Pen's button shows its color as an outlined dot (visible on the yellow active state); CmStyle.save announces changes on the bus.
- A ring under the pointer shows the pen's thickness at the current zoom (mouse and stylus hover, not touch).
- Strokes stay inside the page (S-pen-4). Strokes join into one drawing only with the same color, thickness and opacity.
- **Draw with a stylus only** (Settings, and a switch in the Pen's options): a finger never draws but scrolls the page (Folio's own panning, so it doesn't depend on `touch-action`); pinching still zooms.
- **Tests:** opening and closing; a split button's main part opening its member's options; a swatch changes the next stroke; thickness and opacity kept after a reload; the joining rule; stylus only with dispatched PointerEvents (touch ignored, pen draws); the ring's size; screenshots wide, at 1280 and dark.
- **Tour:** click the Pen again to change its color.

### v1.2.2 The eraser (feat/eraser)
**Goal:** an eraser that erases anything in the annotation layer (the user's words), one key from the pen.
- The Eraser tool: key E in Annotate (Edit text's E belongs to another group, and keys are looked up in the active group), pinned next to the Pen; its options: size (a radius in page points, 2 to 60) and Partial (the default) or Whole stroke.
- **What it erases:** every comment Folio made, by the Comments panel's own test (`o.ann` and not locked): pen drawings, shapes, lines and arrows, highlights and other markup, notes, text boxes, stamps, measurements; and the file's own comments. Not images, form fields, links, redaction boxes, covers or whiteout. (Claude's reading of the user's "anything in the annotation layer": the comments, Folio's and the file's; links and form fields, which PDF files as annotations too, are left out.)
- **Pen drawings:** Partial cuts them where the eraser passes (round caps included: the radius plus half the stroke width); Whole stroke removes each stroke it touches. The splitter is pure, in the "Comment geometry" block (with its harness check), and fills in the eraser's path so a fast drag can't skip a stroke; leftover pieces under 2 points go.
- **Every other comment Folio made** goes whole when touched, tested by geometry in the object's own frame. A type hook, `ObjTypes.x.erase(o, P, R)`, lets future types join.
- **The file's own comments** go whole when touched, found through `FileCm.byPage()` (so deleted ones and "Remove hidden information" are respected):
  - FileCm.load keeps its promise, so the eraser can wait for the list (this also closes the same gap in Remove hidden information), and it keeps a compact geometry per comment: ink lists, vertices and quads from PDF.js; lines and the rest use their rectangle widened by the stroke width, because PDF.js 3.11 normalizes a line's /L and loses its direction.
  - FileCm.del splits into a non-pushing `FileCm.drop(ids)`, which marks them all and repaints once.
  - During a drag the file's comments about to go are outlined; they go on release (PDF.js redraws the page then), in the same undo step. Partial erases a file's pen drawing whole, and the options say so.
- **One undo step per drag** ("Erase"), pushed just before the first change (History snapshots include the deleted file comments), so Escape, pointercancel or a pinch revert only when something changed. During the drag only the changed objects repaint, as the pen's do, with objsChanged at the end. A second finger is ignored (its pointerdown arrives before pinching starts).
- `[` and `]` change the active tool's size (the eraser's radius, and the pen's thickness: Claude's addition), matched by the character typed, so keyboards that type them with AltGr work too; a ring shows the eraser's size.
- **A stylus's eraser end** erases in the Annotate tools and, as far as the browser allows, in Select and Hand (S-pen-1), through a capture-phase listener on the desk, since some tools stop pointerdown from bubbling. Whether Chrome turns that pen drag into scrolling in Select and Hand (their pages allow panning) is a CP1 item. "Stylus only" applies.
- The eraser's pages get `touch-action: none` and a cursor, as the pen's do.
- First, the ink paint cache key includes the points themselves (as the markup key does), or a partial erase could leave a stale drawing on screen; and the pen stops joining a new stroke to a drawing just cut.
- **Tests:** unit (a cut in the middle, wholly inside, a miss, a sweep between samples, turned ink, everything erased, tiny leftovers); browser (Partial and Whole stroke with one undo each; a shape, a highlight, a note with replies and file comments, a diagonal line among them, erased and back with undo; Escape mid-drag; a stylus's eraser end via dispatched events; `[` and `]`).
- **Tour** and shortcut sheet: draw, then erase part of it; E, `[` and `]`.

## v1.3: stacking order

### v1.3.0 One stacking order per page (feat/stacking)
**Goal:** whatever Folio adds can go in front of or behind anything else, the PDF's own images included, and the saved file matches the screen (main issue 2; the user's choice of one order per page). One known difference stays: content the PDF paints between two taken-out images in place shows above both on screen (it's on the one over canvas), while the file keeps it between them; status.md and pdf-output.md say so.

The order on a page, bottom to top, the same on screen and in the file:
1. The page's content up to its first taken-out image (the opaque canvas).
2. **The back zone:** a watermark set to Behind (lowest; Claude's choice), then objects sent to the back (multiplied with the page, as today).
3. Taken-out images left in place, at their places in the content. On screen they're sorted by their order in the content, so overlapping ones match the file (S-zorder-9).
4. The rest of the page's content (the over canvas), so text printed on those images stays on top.
5. The header and footer.
6. **The front zone,** in the page's list order: Folio's objects (redaction boxes and covers included) and taken-out images that left the content (moved, resized, turned or brought forward), mixing freely.
7. A watermark set to Above.
8. Comments and form fields, which are annotations: Folio's comments in list order, above the file's own.

The writer:
- Objects are drawn through one dispatcher, `PageOps.obj(o, v)`, used by every zone, by inPlace and by the picture fallback (v1.3.1 adds its flattened comments there).
- On a page with taken-out images in place, the back zone goes into the rewritten content (inPlace) before the first taken-out image, at the last point where no clip is in force except one covering the page. The walk tracks `q` depth, clips and the transform (csImages tracks only the transform today), so a page's own clip around an image (`q … re W n … cm /Im Do Q`) or around everything (Chrome and Skia prints) can't cut the back zone. It's drawn in page units under the inverse of the transform there, with its own graphics state (`/SMask /None`, its alpha and Multiply), on the resources inPlace cloned. Where no such point comes before the image, it goes after the content, as today (status.md notes this rare case).
- On other pages the back zone follows the content, as today.
- Then the header and footer, the front zone, an Above watermark and the invisible OCR text, through hooks the writer calls in that order (`wmBehind`, `hfDraw`, `wmAbove`, `ocrDraw`), replacing today's chain of hfDraw wrappers in watermark.js and ocr.js.
- The picture fallback (a page saved as a picture) and the OCR canvas follow the same order, from one pure function listing the zones that the screen and the writer also use (S-zorder-10). The OCR canvas, which draws only images, takes its image layers from it (and ocrOwn its topmost image), and drawImgObj multiplies where the screen does.
- For the header and footer this means: in saved files they move under Folio's objects, as on screen today, and an Above watermark now covers them, as on screen (in saved files today they cover it) (S-zorder-11).
- The old Redact.apply and Redact.page in redact.js, unused since streams.js replaced them, are deleted (after checking the unit harness doesn't extract them).

Arrange:
- Bring forward and Send backward swap with the neighbor in the same zone; past the bottom of the front zone an object goes into the back zone, and back up the same way.
- A taken-out image in place leaves the content on Bring forward (a toast says text printed on it no longer covers it); Send to back returns it to its place. Images in place keep the PDF's order among themselves. Moving a taken-out image puts it at the bottom of the front zone, where it shows today.
- A command that changes nothing makes no undo step and says why ("Already at the back"; S-zorder-8). The Inspector offers all four commands.
- Paste and Duplicate drop `z` values that don't apply to the copy (S-zorder-12).
- Comments keep today's behavior until v1.3.1: they stay above everything, and Arrange on them says so.
- Docs: model.md's page layers rewritten (S-zorder-13), head.html's stale z-index lines removed, pdf-output.md's Arrange, status.md's two known differences.
- **Tests,** comparing pdfium's render of the saved page with the screen: an object behind an image in place with text printed on the image staying on top; the same with the image inside its own clip, on a page wrapped in one outer clip (as Chrome prints are), and after a graphics state with a soft mask; an object between two moved images; two overlapping images taken out in either order; an object over the footer; Behind and Above watermarks; a page saved as a picture, with a moved image over content printed after it; content the PDF paints between two images in place (the known difference: left out of these comparisons, checked on its own); an object sent back, then Apply redactions (in place and as a picture); Arrange that changes nothing; forced dark (its full-Chromium section): a light-filled shape sent to the back and a Behind watermark keep their colors (forced dark's compensation doesn't depend on the order).
- **Tour:** the Edit page: send an object behind one of the PDF's own images.

### v1.3.1 Annotate items sent behind become page content (feat/comments-behind)
**Goal:** Annotate items can go behind things too (the user chose b: they become page content, with a message).
- **Among comments,** Bring forward and Send backward reorder them, on screen and in the file's annotation order; nothing becomes page content.
- **Behind something that isn't a comment:** Send backward from the bottom of the comments, or Send to back, makes a shape, line, arrow, pen drawing, text box or stamp part of the page: Send backward puts it one step down from the top of the front zone, Send to back into the back zone. One undo step, with a toast saying it's no longer a comment in other viewers. If it has comment text or replies, a dialog asks first (before the undo step), since they'd go.
- **It looks the same.** It loses `ann`, so the Comments panel, Delete all comments, Remove hidden information, the author re-sign and the eraser leave it alone by construction, and gets `flat`, which keeps the comment look. One helper, `cmLook(o)` (`o.ann||o.flat`), decides the look where comments are styled and edited: the Inspector panels of shapes, text boxes, lines, pen drawings and stamps (without the Comment section, which would throw without `ann`), the quick bar's color and width swatches (only its Comment button needs `ann`), the text box's label, and the forced-dark wrapper. Flattening closes the comment popover first, and the pen won't join a new stroke to a flattened drawing.
- **Saving:** zOk and `drawable` accept flat lines, pen drawings and stamps (flat shapes and text already pass), and PageOps.obj draws flat items with PageOps.line, ink, stamp, shapeCm (a flat or dashed shape) and textBox (a box with a border), which exist and work with the page's resources.
- Notes, highlights and other markup, and measurements stay comments: Send backward past the comments says so. A selection of both kinds flattens what can be and says what stayed.
- Undo makes it a comment again.
- **Tests:** in the saved file, no annotation for it and its pixels in the right order (a flat item of each of the five kinds, with Multiply in the back zone); reordering among comments (the file's /Annots order); undo; the refusals and a mixed selection; the Inspector and the quick bar for each flat kind (no error); forced dark with a light-filled outlined shape; the item absent from the Comments panel, Delete all comments, Remove hidden information and the eraser; a page whose only addition is a flat pen drawing still saves it.
- **Tour:** send a shape behind the page's text: it becomes part of the page.

### Checkpoint 1 (after v1.3.1; tag v1.3.1)
Work pauses; the user gets a checklist of only what Claude couldn't test. Expected:
- **The homelab:** push main and its tags to GitHub, then move to the git layout (deploy/README.md) and run `update.sh`; Folio through Cloudflare; a report reaching ntfy; signing in to the panel again (session tokens); the rate limit from outside; `LOG_CLIENTS` showing reporters' real addresses (`TRUSTED_PROXIES` right for the network).
- **A touch screen and a stylus:** the pen's options, stylus only (a resting palm doesn't draw, a finger scrolls), the stylus's eraser end (in Select and Hand too), erasing with a finger and a stylus.
- **Other viewers:** a file with objects sent behind images and Annotate items made page content, in Acrobat Reader and a phone's viewer: the same order as in Folio. (Chrome's viewer is pdfium and Firefox's is PDF.js, which Claude checks.)
- **Opera's Force dark pages:** with Light chosen, the page keeps its own colors (whiteout, highlights, red and black shapes). The harness only emulates the detection, since Chromium 159 honors `only light`.
- **Safari** (Mac, iPhone or iPad), if the user uses it.

What the user finds is fixed in v1.3.2 (fix/checkpoint-1) before v1.4.0 and v1.5.0 start.

## v1.4: every character in saved files

### v1.4.0 Text handled by grapheme clusters (feat/graphemes)
**Goal:** text handled by what the user sees as one character; the base for v1.4.1.
- One iterator, `graphemes(s)` (`Intl.Segmenter` by grapheme, with a regex fallback for emoji sequences, flags, keycaps, skin tones and combining marks), in a pure block.
- txRuns, breakLong, caretAt, editSpan and the PDF-font helpers (pfRuns, pfCover, pfShow, pfWidth) use it, so a cluster is never split between runs, lines or an edit's kept start and end (S-chars-19, C2-12); widths are measured per cluster where single code points were measured; a trailing joiner is never trimmed off. Caret placement in right-to-left text stays approximate, as today (caretAt measures logical prefixes).
- `unsavable()` counts clusters.
- Printing and page-image export report the save notes too (today only Download does).
- **Tests:** unit tables for joined families, flags, keycaps, skin tones, combining marks, and surrogate pairs at caret and edit boundaries.

### v1.4.1 Emoji and every script saved as picture glyphs (feat/picture-glyphs)
**Goal:** emoji and any character the PDF's fonts can't hold are saved as they look on screen instead of "?" (main issue 3; the user's choice: picture glyphs for every script).
- **What becomes a picture:** characters no font Folio writes with covers (not in the PDF's own font, a twin or a user font, nor WinAnsi for the standard fonts). Also every character of the scripts that need shaping or right-to-left order (Arabic, Hebrew, Syriac, Thaana, N'Ko, the Indic scripts, Thai, Lao, Khmer, Myanmar and the like), even where a font has them, because Folio's font writer places characters one by one without shaping (Claude's choice: the user's "real fonts where Folio has one" can't draw these right).
- **One picture per:** cluster, for scripts without shaping (emoji, Chinese, Japanese, Korean, extended Latin, Greek and Cyrillic), so repeated characters share a glyph; run of one script within a word, with its joiners and marks, for the shaping scripts; and for right-to-left text, the stretch of the line from its first to its last right-to-left character, with the digits and neutral characters the browser keeps with it. Each is drawn as one string on a canvas with the screen's left-to-right base direction, so the browser shapes and orders it exactly as on screen and Folio needs no bidi code of its own; the pictures then stay in the line's logical order.
- Invisible and space-like characters (narrow no-break space, thin spaces, zero-width space and non-joiner, direction marks, word joiner, BOM) never become pictures or "?": spaces keep their width, the others are dropped, and joiners and variation selectors stay in their cluster.
- **Type3 fonts** in the writer, in pools of 254 glyphs (code 32 is left out, since word spacing applies to it); one glyph per picture and style (the object's CSS font, bold, italic), drawn by the browser at 192 to 256 px per em in the font the screen uses (less for very long runs, so no picture passes about 4 megapixels). Each is drawn twice (black and white) to tell color glyphs from plain ones: color glyphs (d0) are an RGB image with an SMask and keep their colors; plain glyphs (d1) are image masks that take the text color. A picture's width is the screen's measurement of its whole string; ToUnicode maps each glyph to its real characters in logical order (ActualText where a long mapping troubles a viewer), so the text stays searchable and copyable. Finished in a twinsDone wrapper.
- **Writers:** every caller of PdfWriter.clean, which wrote "?", goes through one helper (`mixedRuns`): text objects and text boxes (PageOps.text, and the FreeText appearance through textBox), the PDF-font path's runShow, text stamps with their name-and-date line, the header and footer, watermarks, measurement labels; form fields in v1.4.2. An edit written into the PDF's own text operation (PageOps.inline) never holds pictures: inline declines it, so the edit is drawn as its own text object with them, and no longer copies with its line.
- Center and right alignment use the real widths.
- The text panel's warning becomes a note naming the characters that will be pictures (and it knows what the object's twin or PDF font holds: S-chars-14); the save note about "?" remains only for form fields until v1.4.2. Dates in any locale now save as shown (S-chars-15).
- **Tests:** unit (the picture units for each kind of script, the Type3 dictionary, glyph procedures, widths, ToUnicode for surrogates and joined sequences, the invisible characters); browser: an emoji, a joined family, a flag, Chinese, an Arabic word, an Arabic phrase with digits, Hebrew with digits, Devanagari with a conjunct, lam-alef, a line mixing Latin and Arabic, and extended Latin, in a text object, a text box, the header, a watermark and a stamp; a stamp's date with a narrow no-break space; ZWNJ; an edit of the PDF's own text with an emoji (pictures, no "?"); pikepdf (Type3 fonts, ToUnicode), pdfium against the screen (ink position and order, color emoji in color, plain glyphs in the text color), text extraction with both PDF.js builds, alignment as on screen, a turned object, 50% opacity. Windows' Segoe UI Emoji gives the harness real color emoji. Small differences can come from the screen's `font-variant-ligatures: none`, which a canvas can't set.
- **Tour:** "Type an emoji in a text box: it's kept when you download" (the tour's own text stays WinAnsi).

### v1.4.2 Picture glyphs in form fields (feat/picture-glyphs-fields)
- Field appearances (apText, fieldLines, list boxes; formsave.js's two callers of clean) go through `mixedRuns` with Type3 widths; field values were already Unicode.
- After this, nothing Folio writes becomes "?"; the save note's count stays only as a safety net.
- **Tests:** a field filled with an emoji and Chinese: appearance pixels in pdfium, values intact.

## v1.5: clipboard

### v1.5.0 Paste at the pointer (feat/paste-pointer)
**Goal:** pasted things land where the pointer is (feedback; the user's choice of Ctrl+Shift+V for pasting in place).
- A pointer tracker on the desk (mouse and stylus; touch ignored) and one helper, `pasteAnchor()`, that reads the page under the pointer when pasting.
- Ctrl+V: pasted objects and images center on the pointer, a group keeping its layout (one clamp for the whole group, `keepInsideAll`, in a pure block); a pasted text box starts at the pointer. Pasting again without moving steps 12 pt, as now. With the pointer off the pages, it pastes where it does today (the current page's center).
- Right-click › Paste lands where you clicked (S-clip-22).
- **Ctrl+Shift+V pastes in place:** its keydown (`Keys.bind('mod+shift+v')`) marks the paste, since paste events carry no modifier keys; the paste event that follows puts Folio's copied objects at their copied coordinates (on the page they came from if it's still there, else the current page), after Ctrl+V's usual check that the clipboard still holds Folio's copy. Where no paste event follows (Chrome may not send one for Ctrl+Shift+V outside a text field), the keydown pastes Folio's copy in place itself, a moment later. A picture from another program pastes at the pointer either way. Nothing happens in text fields, dialogs or while Organize is showing.
- Ctrl+V while Organize is showing no longer pastes onto a hidden page (S-clip-21); v1.5.1 gives it its meaning there.
- **Tests:** page 2 at 50% and 200% zoom, a turned page, a cropped page; the group clamp; the pointer off the pages; the context menu; Ctrl+Shift+V in place on page 2 at both zooms, left alone in a text field, and making exactly one undo step; with nothing copied in Folio and a picture on the clipboard, it lands at the pointer. Shortcut sheet: the copy, cut and paste row, and Ctrl+Shift+V.
- **Tour:** pasted things land at the pointer.

### v1.5.1 Copying and moving pages between documents (feat/page-clipboard)
**Goal:** copy pages between open documents in Organize (feedback; the user accepted the default design).
- A new pageclip.js: Ctrl+C, X and V in Organize and the page sidebar copy, cut and paste pages, within a document or between open ones; Copy, Cut and Paste in the page menu; Copy to document… and Move to document… with a list of the other documents.
- **What a copy carries:** the pages (each pasted through clonePage), the bytes of their source PDFs (a protected source as its decrypted bytes), the images they use, the records of deleted comments and taken-over fields for those sources, and the values typed into the PDF's own fields (each with its field name and its page's namespace, read through FieldModel when copying).
- **Sources:** pasting within a document reuses its sources. Pasting into another reuses a source only when that document has the same source id and the same records for it (deleted comments, taken-over fields); otherwise the bytes are loaded again under a new source id, and the pages, records, typed values and PDF-font references are rewritten to it. A source object is never shared between documents (each document destroys its own).
- **Fields:** the PDF's own field values follow the pasted pages under a namespace of their own (`fdup`) wherever the destination has pages of the same source and namespace; pages that shared fields in the source still share them. Form fields you made are renamed where names clash, one rename per name across the whole paste. Links among the copied pages are kept and others dropped with a note; bookmarks stay the destination's (a paste doesn't send 'inserted': it resets the file comments' list and refreshes the field names itself, S-clip-23).
- Pasted pages land after the selection and become the selection. Cut removes them at once (undoable in the source); a paste is one undo step in the destination.
- **Between documents:** Copy to document… and Move to document… copy, bring the destination to the front (an unloaded one reloads), paste there as an ordinary paste, then return to the document you were in, as Download on the home page does; Move then deletes the pages in the source, once the paste worked. A document in the background can't take an undo step, so nothing is written to it until it's in front. Cut and Move are refused when they'd take every page.
- A document whose author restricted it refuses Copy and Cut until its permissions password is typed.
- Copied edits find their PDF fonts again in the destination (Lib.refont opened to pasted sources).
- **Tests:** unit (the duplicate-key rule, comparing the records, rewriting a source id in pages, records, values and fonts, the namespace remap, renames across a paste, link remapping); browser: two pages copied from A to B (with a text edit, a form field, a file comment and a deleted comment), pasted twice; a paste within one document; cut and undo; Move; an unloaded destination; a protected source; a Duplicate of A (shared source ids) with a comment deleted in A only, then in B only (B's own page keeps its comment, the pasted one follows A); B's download checked with pikepdf and pdfium.
- **Tour:** the Organize page: copy pages to another document.

## v1.6: Measure

### v1.6.0 Measure: corners and lengths, snapping, labels (feat/measure)
**Goal:** all of the Measure feedback ("snapping for distances and distance labels", "distance resizing") in one version, as the user asked ("dedicate a 3rd digit version and add everything", snapping to the PDF's own lines included), and improvement C. Built in three steps on the branch, merged once.

**Step 1: corners, exact lengths, the scale from a measurement.**
- A selected measurement shows a dot on each corner; dragging one moves it, with Shift keeping 45° steps and the value updating live. On perimeters and areas, double-clicking an edge adds a corner and Delete removes the selected one (keeping at least two or three; Claude's addition). Built on the overlay's outline hook and a type `resizeDrag`, as lines are.
- The Inspector shows a distance's Length (typed with units, like "12 ft"; the first point stays put), the value of a perimeter or area, and **Set the scale from this measurement** (it asks for the real length; improvement C).
- No more Width, Height and Rotation fields that stretch a measurement without moving its points (S-measure-24); resizing several objects at once keeps measurements right (S-measure-25).
- Measure's drags handle pointercancel, Escape and losing focus (C2-7); Draw a known length works from Perimeter and Area (C2-5); the saved /Measure number formats keep their precision (C2-8).

**Step 2: snapping while measuring.**
- **What it snaps to:** other measurements' corners; objects' true corners, edge midpoints and centers (turned ones included); line ends and pen points; images' corners (from ImgModel); the page's crop corners, midpoints and edges; text lines (the ends of baselines, ascender and descender lines, from TextModel); the PDF's own lines, rectangles and curve ends.
- **The PDF's lines** come from a new walker over PDF.js's operator list: the transform tracked as imagePlacements does (one helper shared with it); `constructPath` read in both PDF.js 3.11's and 5's argument formats; only painted paths (clip paths dropped); curves by their ends and a flattening; annotations not included. A new PathModel (keyed like ImgModel, cleared on 'reset', with a synchronous `peek` for pointer moves, warmed when a Measure tool is chosen) asks PDF.js for the operator list itself, since ImgModel keeps only the images, and keeps only its compact result: typed arrays and a grid index, capped for very dense drawings.
- The nearest point within 7 screen pixels wins, else the nearest point on an edge; a ring (point) or a highlighted segment (edge) shows it, before the first click too. Ctrl turns snapping off; with Shift, the point slides along its 45° ray (Claude's addition).
- Used while drawing (the press, the drag, the rubber band) and while dragging corners.

**Step 3: labels and lengths.**
- A dragged label snaps back to its place when dropped near it (the leader goes); Shift keeps it on the line's normal or along the line; it lines up with other labels and objects (guides: Claude's addition). Ctrl turns snapping off.
- **Rounded lengths** (Claude's addition): "Round lengths to" in the Scale dialog (off by default; steps in the scale's unit, fractions for inches) applies while drawing and dragging; a snapped point wins over rounding.
- Labels stay upright on turned pages, on screen and in saved files (a status.md gap, fixed while here: Claude's addition).

- **Tests:** unit (bounds after a move, moving a corner, scaling a length, adding and removing corners; the snap picker, the walker on made-up operator lists in both formats and against imagePlacements' transform, the grid; label snapping, rounding); browser (drag a corner, type a length, set the scale, undo, the saved annotation's points; snapping on a reportlab drawing of known lines, at exact coordinates, under both PDF.js builds; snap back, the Shift lock, rounded values, a turned page's label in pdfium).
- **Tour** and shortcut sheet: dragging corners, snapping, and its modifier keys.

### Checkpoint 2 (after v1.6.0; tag v1.6.0)
Expected on the checklist:
- Saved emoji, Chinese, Arabic and Hindi text in Acrobat Reader and a phone's viewer (and macOS Preview, if the user has a Mac): how it looks, search and copy.
- Paste at the pointer with a stylus (the pointer seen while hovering); copying pages between the user's own documents.
- Measuring with a stylus, and snapping on the user's own dense drawings (maps, floor plans): its speed, and whether the cap for very dense drawings is reached.
- **The homelab,** if the user wants it on v1.6.0: push main and its tags, then run `update.sh`.

What the user finds is fixed in v1.6.1 (fix/checkpoint-2).

## v1.7: text edits: fonts and Find

### v1.7.0 Font matching by appearance (feat/font-match)
**Goal:** the user's design: render a few characters from the PDF, compare them pixel by pixel with each font, rank the fonts by percent match averaged over those renders, and let the user choose among the top 5 or override. Claude's refinements, which the user can change: the blur, the offset search and the width term in the score, up to 8 samples, the top match applied provisionally, and "Use for all text in this font".
- **Samples** (a new fontmatch.js): up to 8 distinct, telling letters from lines in the same PDF font (this page first, then others), each a coverage tile at 64 px per em with its exact origin. If Folio can use the PDF's font, its glyphs are drawn from its FontFace; otherwise PDF.js renders the line again through a recorder that keeps only that line's glyphs (no images, highlights or background) and gives each glyph's true origin. Turned lines, Type3 fonts and OCR text (no glyphs) are skipped.
- **Candidates:** Arimo, Tinos, Cousine, Carlito and Caladea in all four styles (20), and every style of the user's fonts, each loaded as its own face so no style is synthesized; a family that didn't load (Google Fonts offline) is dropped, not mislabeled.
- **Scoring** (a pure block): both tiles slightly blurred, then weighted Jaccard (the overlap of their ink) at the best offset within ±2 px, worth 85%, plus 15% for how close the run's width is; averaged over the samples, the worst sample breaking ties; shown as the percent with a word (very close, close, similar). Bold and italic come from the scores, not the font's name. With more than 60 candidates, a coarse 16×16 pass picks the 30 to score in full.
- It runs in the background on the first edit of a line in a PDF font (never delaying the edit), cached per document and PDF font.
- **Applying:** a PDF font Folio can use stays first ("Detected in the PDF"), and the match fills in characters its subset lacks; otherwise the top match is applied provisionally ("Closest font: Carlito Bold, 94% · Top 5…"), undoable.
- **One routine applies a match** to an edit, wherever it comes from (a fresh result, a cached one at the next edit, "Use for all text in this font"). If the edit is open in the editor, it refreshes the editor's starting style, so keepLine (which keeps a line's unchanged ends as the PDF's own glyphs) and the "nothing changed, so discard" check still work; otherwise it makes its own undo step, "Closest font". It never overrides a font the user picked by hand (`o.fk`). keepLine sets the font, bold and italic from the PDF's characters and PdfFonts.adopt then resets the font details, so the match is applied again after adopt, whole (in a wrapper of adopt); keepLine's width test uses the matched font, and a match that no longer fits a line whose ends were kept makes the whole line one edit. An edit that was going into its line's own text operation still does (its key is recomputed only if it was valid).
- **Choosing:** More fonts… gets a **Closest match** group at the top: the top 5 with their percents and a preview of the line in each; one click sets the family and the style. "Use for all text in this font" (off by default) updates the other edits in one undo step.
- The choice is kept per document and PDF font (`App.fontMap` in History snapshots and DOC_KEYS; `o.fk` on edits), so later edits use it.
- No toolbar change.
- **Tests:** unit with synthetic bitmaps (identity, shifts, a thickened copy for bold, empty tiles, the blur, the coarse pass, ties, the sample picker); browser with reportlab PDFs in known fonts (embedded DejaVu Serif and Carlito, fetched for the tests, and Windows' own Arial regular and bold, Calibri, Cambria and Times New Roman, which should match Arimo, Carlito, Caladea and Tinos; Helvetica, Times and Courier not embedded; a page printed by Chromium, as Chrome prints; a bold font named Regular; a short heading; a line over an image and a highlight; two fonts on one line), both sampling routes, undo, the choice kept across document switches and reopening; an edit in the middle of a line while a match is pending (keepLine still ran); a cached match at the second edit (a standard and a bold one); an edit opened and closed unchanged while a match arrives leaves nothing; the saved edit still inside its line's text operation after a match.
- **Tour:** the Edit page: the font Folio matched, and Top 5.

### v1.7.1 Comparing installed fonts too (feat/font-match-installed)
**Goal:** Claude's addition to the user's design: the PDF's font is often installed on the user's own computer (Verdana, Segoe UI, Georgia); compare those too, through Local Font Access (Chromium, on HTTPS or localhost).
- **Search installed fonts…** in the Closest match group, where the browser has `queryLocalFonts`: the browser asks permission on that click, then every installed face is compared in short time slices, with a progress line and Stop (faces loaded by their `local()` names, duplicates dropped; a coarse pass, then full scores for the best 30).
- Fonts that forbid embedding are left out of the top 5 (only the best 10 files are read to check).
- Picking an installed font adds it to Your fonts through the existing pipeline (collections, the licence check, trimming), so saved files embed it.
- Installed font names never reach feedback reports (fbScrub).
- **Tests:** the real `queryLocalFonts` over this computer's Windows fonts (Playwright grants `local-fonts` for the page; the call comes from a real click, in the full Chromium if the headless shell lists no fonts): the search finishes, with its time recorded in testing.md; a reportlab PDF set in Georgia gets Georgia first; picking it embeds it (pikepdf). A stub installed before the page loads covers what Windows lacks (a face that forbids embedding, a CFF2 font). Only the browser's permission prompt itself goes to the final checkpoint.

### v1.7.2 Original text under edits hidden; Find searches Folio's text (feat/edit-text-find)
**Goal:** improvement F's second half: the original text under an edit can't be selected, copied or found; and (Claude's addition) Folio's own text can be found.
- The covered characters are worked out as the saved file decides them (on the cover's baselines; older covers by their rectangles), in a pure block.
- **The text layer** leaves them out: a fully covered span is hidden, as redaction hides spans; a partly covered one is split for the text layer only, so its uncovered words stay selectable (`span._ti` and a character offset keep markRange working).
- **Find** skips covered characters (its page text cached per page and cover state, not on the model duplicated pages share) and also searches Folio's own text objects and text boxes, with highlights in their frame; their hits can be marked for redaction. The highlights come from one function (an object and a character range to quads on the page) built on layoutText, which v1.9.0 changes in one place.
- It all updates after edits, undo and redo, moves and refreshes.
- **Tests:** unit (covered characters on turned text and partial covers, the skip, highlights on a turned text object); browser (selection and Find before and after an edit, undo, an edit that keeps its line's ends, Find in a text box).
- **Tour:** the Edit page: Find finds the text you added, and not the text an edit replaced.

## v1.8: download options

### v1.8.0 Download options: compression and shrinking images (feat/download-options)
**Goal:** "customize compression before export" (the user), including shrinking images on download (improvement F's first half).
- **Download options…**: in the Export strip, Download becomes a split button whose menu holds it (no new button; the top bar's Download stays as it is), and Ctrl+Shift+E and the tab and home menus (open documents) open it too (Claude's choices). Presets: **Original** (the default: today's file), **Balanced** (images above 200 dpi to 150, JPEG quality 75, streams compressed), **Small** (above 150 dpi to 100, quality 60, page thumbnails dropped) and **Custom** (resolution, quality, streams, thumbnails).
- **One path for every download:** the dialog opens inside Out.save, after its password, required-field and redaction prompts (a hook, `Out.make`, in save.js's Out.save, defined in optimize.js), so the dialog's Download, Ctrl+E and Download options… all go through it. **Check size** builds the file inside that path, so password protection seals it, and Download then saves those very bytes (encryption is random, so they're kept in the dialog; changing an option drops them). Check size is offered for Download and Extract; Split's dialog names the preset.
- The compression choice is remembered (Prefs); Ctrl+E downloads with it, without asking; Settings has the default and "Ask before downloading". Extract and Split use the same options. Printing, page images and text export stay as they are: the options reach the writer through an `Out.dl` setting made only while Download, Extract and Split build their file (in Out.make and the same step of Extract and Split).
- **The optimizer** (a new optimize.js, at the end of ORDER like any new file: its hooks don't depend on the order, and it doesn't wrap Out.build, whose output protect.js seals) runs inside PdfWriter.build, through a hook after `doc.flush()` and before sweepDoc, on the finished pdf-lib document, so Folio's images, the PDF's own and page pictures are all covered and password protection still seals the result. It walks each page's content, into form XObjects, for each image's effective resolution (its largest use wins). Only plain 8-bit gray or RGB images, DCT or Flate (PNG predictors undone by Folio's own code, since pdf-lib ignores them), more than 1.25 times the target are resampled, color and alpha separately, and re-encoded (JPEG for photos, Flate with a predictor for flat images and masks) under the same reference; a result less than 10% smaller is dropped. Skipped: masks, CMYK, Indexed, 16-bit, JBIG2, CCITT, JPX, inline images, JPEGs with an EXIF rotation or an ICC profile, images only in annotations or patterns, small ones.
- Uncompressed streams get Flate; page thumbnails can go.
- The save message says what it did ("Images shrunk: 14.2 MB to 3.1 MB").
- **Tests:** unit (effective resolution under turned and slanted matrices, the 1.25 margin, undoing all five predictors, new sizes, the presets); browser with PIL and reportlab files (a 3000×2000 JPEG 3 in wide, an RGBA PNG, CMYK, gray with a predictor, Indexed, one image at two sizes, an image in a form XObject, an EXIF-rotated JPEG, an image placed with the Image tool): new sizes within a pixel of the target, skipped streams byte-identical, smaller files, pdfium renders within tolerance, a second pass changing nothing, protection kept; a protected document's Check size result decrypting to the saved file, byte for byte; an unapplied redaction and an empty required field still asking first; printing and page images unchanged with Small chosen.
- **Tour:** the Export page: Download options.

### v1.8.1 Flatten pages to images (feat/flatten)
**Goal:** the user's "flatten pages to images" checkbox: the same as exporting page images and making a PDF of one image per page.
- In Download options: **Flatten pages to images**, with the choices Save pages as images offers (72, 150 or 300 dpi; PNG or JPEG; its last choice first). It says plainly what goes, and it's never remembered: each download starts with it off (Claude's choice, so one tick can't flatten every later download).
- As the user asked, the result is the same as exporting page images and making a PDF of one image per page: each page becomes a page of the same size showing one image, and nothing else stays (no text, links, form fields, comments, bookmarks, page labels or document properties). **Keep searchable text** (Claude's addition, off by default, offered when pages have recognized words) writes the recognized text again, invisibly.
- **How:** in the same PdfWriter.build hook, before the optimizer: the finished document is saved unsealed, opened by PDF.js from a copy of its bytes (getDocument takes over the buffer it's given) and rendered page by page with annotations drawn; each page keeps its size, crop box and turn while its content becomes one image (rendered unturned, so it isn't turned twice), and the annotations, form, outline, labels and properties go. Kept recognized text is written again after the new content (with the OCR text's ToUnicode map reassigned). Password protection seals the result afterwards, as for any download. Page by page, with progress; canvases freed, and the PDF.js document destroyed on cancel or error. The optimizer leaves the new page images alone.
- A small render-to-canvas helper, taken out of the page-image export and printing (each has its own loop today), serves flattening too.
- **Tests:** page count and sizes (the landscape page, a cropped page, a turned page); one image and no text per page; no annotations, form, bookmarks or labels; renders close to the page-image export; a protected file flattened (it opens with its password, every page an image); recognized text kept only when asked; 30 pages with no canvases left behind.
- **Tour:** the Export page: flatten pages to images in Download options.

## v1.9: inline LaTeX

### v1.9.0 `$...$` in text, on screen and in saved files (feat/math)
**Goal:** the user's endpoint for the LaTeX feedback: inline `$...$` in text, in a version of its own, with no new toolbar button. Built in steps on the branch (typesetting and layout; saving; the preview, formulas kept for offline use, opacity), merged once.
- A new math.js, last in ORDER. Math works in text objects and text boxes (Claude's choice: not in the header and footer, watermarks, stamps, measurement labels or form fields, nor in Edit text of the PDF's own lines). It's on for new text (`o.math`; Settings: "Typeset $…$ in new text", and a switch that turns math off everywhere); text made before never changes by itself; the text panel shows "Typeset $…$ as math" when an object has a formula. (Claude's choices, like the Pandoc rules below: math on for new text only, the two Settings switches and the text panel's switch.)
- **Pandoc's rules:** `$` opens only before a non-space and closes only after a non-space and not before a digit, so "$5 and $10" stays text; `\$` is a dollar sign; `$$…$$` is display math on its own centered line; a blank line cancels an opening.
- **MathJax 3.2.2** (tex-svg-full, from cdnjs, else jsDelivr), loaded the first time a formula shows, set up with `startup:{typeset:false}`, `svg:{fontCache:'none'}` (each SVG self-contained) and `options:{enableMenu:false}`; one formula at a time through `tex2svgPromise`, cached; sizes read from the SVG's viewBox.
- **Layout:** each formula is one unbreakable box in layoutText, kept with its punctuation. layoutText gets per-line tops and baselines, which baselineOf, caretAt, Find's highlights (v1.7.2) and the saved baselines use; on screen, lines keep one CSS line-height and get extra space above, and a formula is a zero-height inline box with its SVG placed absolutely, so BaseFix and the textarea editor stay as they are (the editor shows the source, laid out as source). The layout cache key gains the math state; a formula that resolves or fails refits its text, as a loaded font does, and the painted lines rebuild. Text without formulas lays out exactly as before.
- **On screen:** formulas as inline SVG on their line, in the text color; an error shows the source in red with MathJax's message as a tooltip; a formula still loading shows its source, muted.
- **Editing** shows the source; closing the editor renders it (the box grows from its top-left; an unchanged edit still leaves no undo step). While the caret is inside a formula, a small preview under the editor shows it rendered (or its error).
- **Saving:** each formula's SVG becomes PDF paths (nested transforms, `use`, `rect`, the nested `svg` with a clip that stretchy delimiters use, and the other elements MathJax produces), drawn after its line's text in the same frame, in the text color; with opacity, each formula is one transparency group, so overlapping pieces of a stretchy delimiter don't show darker. svgPathOps learns T, which MathJax's glyphs use (and files.md's stale note goes: S-measure-27). Each formula also carries its TeX as ActualText and as invisible text, so search, copy and text export find it; text boxes keep the raw text in /Contents. Saving waits for every formula; one that can't be drawn, or MathJax unreachable with nothing kept, saves as its source text, with a note. An object with math is never written into the PDF's original text operation.
- **Kept for offline use:** each formula's SVG and size go into a cache keyed by its TeX, display mode and MathJax's version and settings (not on App, not in undo snapshots); the library stores the entries a document uses with it (`state.math`) and reads them back, so a document shows and saves its formulas offline or where the CDN can't be reached, and backups and copies keep them.
- **Tests:** unit (about 25 tokenizer cases, layout with a stub for MathJax, svgPathOps T, the SVG-to-paths converter on JSON captured once from real MathJax, the ActualText builder, the cache key); browser with the real MathJax from the CDN, as the page loads it (offline cases block it with page.route): loading only when needed, editing, the preview, size and baseline at three zooms, errors, the switches with undo, display math, rotation and opacity, forced dark, a text box, a tall formula in a wrapped box, a formula resolving after the first layout, Find in a text object and a text box after a formula, a click on a line with a formula placing the caret; the page served by server/feedback.js, with its headers, still loading MathJax; a document reopened with MathJax blocked still shows and saves its formulas; saved files: valid content streams, formulas in pdfium close to MathJax's own drawing (with opacity too), the TeX found by PDF.js and pdfium, raw /Contents; the fallback when nothing is kept and MathJax can't load.
- **Tour:** a text box with `$x^2$`.

## v2.0.0: the final review and test

The user's "comprehensive and exhaustive final review & test", in three parts (Claude's plan): Claude's review and tests, the first half, as v1.9.1, merged on its own so its fixes reach main before the user's last checklist; that checklist, a third pause after the couple of checkpoints; then v2.0.0, the release.

### v1.9.1 The final review and test (chore/final-review)
**Goal:** review and test everything above, and fix what that finds, before the user's last checklist.
1. **Review:** an Opus workflow (effort high) over the whole app, one reviewer per area (the viewer and pages; objects and Arrange; text, fonts and math; comments, the pen and eraser; Measure; forms and signing; the writer; redaction; OCR; documents, the library and backups; protection; export, printing and flattening; the feedback service and deploying; the look, the keyboard and accessibility), each finding checked by skeptics; what holds is fixed on this branch, with tests.
2. **Tests:** every suite, the browser suite under both PDF.js builds; load (500 pages, 100 MB files, thousands of objects, ten documents open). With the user's yes to their downloads: Playwright's Firefox and WebKit on every section that isn't Chromium-only, failures fixed or documented; a collection of public PDFs (forms, scans, Chinese and Arabic, maps and CAD drawings, encrypted, very large, PDF/A) opened, edited and saved, then checked with pikepdf and qpdf and rendered by pdfium against the screen.
3. **Docs:** status.md, decisions.md, model.md, files.md, extending.md, notes/, testing.md and deploy/README.md checked against the code; the tour read through in full; README.md's "What it does" complete.

### The final checkpoint (after v1.9.1)
The user's part of the final test: a checklist of only what Claude's tests couldn't reach. Expected:
- **Fonts:** the browser's permission prompt for installed fonts, in Chrome and Opera on the homelab; an installed font picked and the saved file opened in Acrobat Reader.
- **Downloads:** files made with Download options, and flattened files, in Acrobat Reader and a phone's viewer (and Preview, if the user has a Mac); a phone flattening at 300 dpi.
- **Math:** saved formulas in Acrobat Reader (copy, find), and in Preview if the user has a Mac.
- **Everything:** push main and its tags, then update the homelab to v1.9.1 with `update.sh`; the user's own documents through the main tools; a touch screen and a stylus across the tools; Safari, if the user uses it.

### v2.0.0 The release (chore/v2-release)
- What the final checkpoint found, fixed with tests, through the same steps as any version (suites, an Opus review, the browser check). If a fix needs the user's device to confirm, the tag waits for their word.
- README.md: "Coming in version 2.0" goes, and "What it does" is read through; status.md and decisions.md brought up to date.
- `FOLIO_BUILD` v2.0.0, the root folio.html, the merge, then the tag v2.0.0.

## After v2.0.0 (not planned yet)
- Twins for more families (Gelasio for Georgia, Liberation Sans Narrow for Arial Narrow); Arimo, Tinos and Cousine bundled, for font matching offline.
- Subsetting the user's fonts (embedded whole, trimmed, today).
- Redaction: blacking out image pixels under a mark instead of saving the page as a picture; text and images inside form XObjects; removing path segments under marks rather than clipping them.
- Dragging pages onto another document's tab.
- Editing measurements and comments that came with an opened file.
- Dynamic stamps; list boxes and comb fields; form scripts.
- MathJax served by the homelab itself, for an offline LAN.

## History: every part, in a line or two
- **Stages 1 to 3:** the viewer; images (placing them, Images to PDF, editing the PDF's own images in 2b part 3); comments; text editing; Fill & Sign; Find and Redact; form fields on screen; copying and downloading images (3 part 1); an Initials field (after 3 part 3). Fixed after the user's reports: zoom lag on 100+ page files, home-page buttons misaligned, heavy shadows, the home page squashed on wide windows, top-bar buttons stuck in the middle column, images stretching, always signed "Guest".
- **Stage 4, a complete editor.** 1 Organize (with sidebar dragging, edges and corners of images, Annotate). 2 Save PDF, Extract, Split (the user then asked for a favicon, the cosmetic items that became stage 5, and a Word-like home page that became stage 7). 3 comments in saved files (then: the favicon follows the theme; the file's comments deletable, hover cards, click to find; the author easy to change; fixed: deleting one cleared others in its rectangle, replies not showing). 4 form fields in saved files (fixed: a duplicated page's fields shared values; reopened fields couldn't be selected in Forms). 5a the content-stream parser, images taken out keep pages vector (plus the required-field warning); 5b the text under edits leaves saved files (fixed: an edit cut the line above); 5c true redaction (fixed: a Jupyter page showed the original behind an edit, highlighted code lost its colors). 6 more export (text edits "acceptable"). 7 and 8 edits without solid covers, the PDF's own fonts (fixed in 9's response: other viewers dropped an edit's characters when copying; a missing letter came from another family, hence the twins). 9 links, crop, header and footer.
- **Stage 5, polish.** 1 cosmetic: logo home, palettes, color-scheme (fixed: Chrome-printed PDFs' fonts; Opera's forced dark). 2 watermarks, the palettes redone with colored bars, forced-dark compensation. 3a the shortcut sheet (fixed: the tool chip's color, forced dark blocked with `only light`, the watermark dialog, moved images under text). 3b Measure (fixed: a re-edited watermark image's opacity, a moved image's cover, the shortcut sheet scrolling sideways, unstyled scrollbars). 4 Add fonts (fixed: Arrange doing nothing, strips too narrow, measurement labels, the file's comments' right-click). Follow-ups: the whiteout message, the relative scale, dropping fonts, More fonts…, overriding a detected font; then CFF fonts and collections.
- **Stage 6, OCR.** First, drags follow the page when it scrolls. 1 recognition, the text layer, saved invisible text. 2 pages made from images, images on pages, Check doubtful words, redaction deleting words, Escape hiding the boxes. 3 straightening (plus the dialog note wrapping). Then the stage 7 plan, approved with the user's notes (decisions.md).
- **Stage 7, home and documents.** 1 the library, autosave, Settings, Ctrl+S and Ctrl+E (fixed in 2a: dialog checkboxes, a selection lingering at home, Ctrl+, at home, an edit that couldn't be edited again; the user also asked for password protection). 2a several documents (fixed: Settings ran off small windows, re-editing after Done, Download offered when closing). 2b, split in two at Claude's proposal after the first response ran out of tool calls: the home page like Word's start screen (the user: all green), then the tab row like a browser's (plus: the shortcut sheet's Ctrl+S row corrected; the handoff split into these files at the user's request; after testing, the user asked for Ctrl+Alt+Left/Right to switch tabs). 2c: documents unused for a while unloaded, objects pasted between documents, and those keys caught before the page's own arrow-key handlers. From testing 2c (user reports, fixed at the start of part 3): Settings was narrow on wide windows (now as wide as the window allows, in two columns), and turning autosave on didn't save the documents in the background (now it saves them all). 3 the rest of the home page: pinning, how long documents are kept (a week at least after any change of the setting, so nothing went when it arrived), the warnings, storage, the keyboard on the list. From testing 3 (user nitpicks, fixed at the start of part 4): the palette dropdown in Settings lacked the moon menu's swatches; storage should show as a bar with its percentage, in Settings and on the home page; a dropdown's arrow lit up in the browser's light colors on hover. 4 the tour, with the user's idea of a doodled arrow pointing at it on a first visit. From testing 4 (user reports, fixed before the token reset): dropdown arrows didn't turn when open; the watermark had no More fonts…; the Forms tools gave no hint where a field would land (now a see-through field follows the pointer); the tour should say more about Folio being completely free. 5, split in two at Claude's proposal after the first response for it was spent reading: 5a the backup file (Settings › Back up everything…), plus the user's report that watermarks didn't show in thumbnails (fixed for the sidebar, Organize's grid and the home page; the header and footer too, which had the same gap). From testing 5a (the user kept a backup to test 5b with): going home from Organize showed a blank page, and the tour should come back as the tour, with Reset tour (both in 5b). 5b restoring (Add to what's here or Replace what's here; also a zip dropped on the page and a link on an empty home page). From testing 5b (restore works on a fresh browser), the user asked for Delete all data (done at the start of part 6) and for the next part to be named at the end of each response. 6, split in two at Claude's proposal: 6a password protection for downloads, extracted pages and split files (AES-256 written by Folio; the research found no library to load as a script that could be tested here); from testing 6a (all green), the user asked for a Print button (a follow-up); 6b protected PDFs read properly (decrypted in Folio: RC4, AES-128, AES-256; their pages keep their text, downloads keep their protection, an author's limits stay until their permissions password is typed). Stage 7 done. From testing 6b (all green), the user asked that changing the protection change Folio's own copy too (`Protect.store`, done) and put printing before stage 8 (done: `print.js`, the Print button they'd asked for after 6a). From testing those (all green but one report, fixed before the token reset): Download from the home page's ⋯ menu on a protected document opened the Password dialog instead of downloading; a reopened AES-256 document's own encryption now serves downloads. Then a token reset, with a handoff audit (the recovery steps moved into HANDOFF.md, as recovery.md is inside the zip it would recover).
- **Stage 8 part 1 (research and plan):** feedback backends compared on setup, storage, moderation, spam protection, notifications and privacy (docs/notes/feedback.md); PocketBase recommended, Formbricks the alternative; no code changed.
- **Stage 8 part 2, the form:** Send feedback (the home page's pane, the shortcut sheet's footer), Report this on every error message without a button of its own and on "Something went wrong in Folio." (an uncaught error in Folio's own code, at most every 30 s), the form (a problem or an idea, steps, email, technical details only when ticked), Show what's sent, the draft (`folio:fbDraft`), Copy report and Download; no backend yet.
- **Stage 8 part 3a, the feedback service and Send:** server/feedback.js (one write-only POST with CORS for allowed origins, rate limits per address and overall, a honeypot and a minimum time, one JSON line per report, ntfy, old reports dropped, a list on its own port with Done and Delete and an optional password) with tests/server/test.js; in Folio, folio.config.json names the service, and Send posts with a timeout, says a refusal in words and keeps Copy and Download; one send every 30 s.
- **Stage 8 part 3b, `deploy/` and the panel:** the service also serves Folio (folio.html at /, gzipped with an ETag, and a folio.config.json pointing the form at it), takes each visitor's address from Cloudflare's cf-connecting-ip, and posts to an ntfy topic (`folio_feedback_alerts`); the panel signs in with PANEL_KEY (a cookie), searches every field, sorts by date, problems or ideas, and shows 10, 25 or 50 a page with page buttons; `deploy/` mirrors the downloader (a Dockerfile on node:22-slim, a compose service, .env.example, a README with the checklist). Settings renamed: ADMIN_* became PANEL_*, HOST became BIND_HOST.
- **Stage 8 on the homelab:** deployed at folio.polimorph.dev; reports from people using Folio arrive through the form.
- **December 2026, v1.0.0, the move to Claude Code:** the repository set up for it (CLAUDE.md, the build restored and made portable, LF line endings), a bug audit of the whole app (67 verified bugs: audit-2026-12.md), the user's answers to Claude's questions (decisions.md), README.md, and this plan to v2.0.0.
- **v1.1.0, the test suites on Windows:** `npm run setup` once per worktree (the npm packages, a Python venv, fonts at pinned versions, and a copy of Playwright's Chromium shared from the main checkout), then `npm test`: 262 unit checks, 29 server checks and the browser suite (359 checks in under five minutes) on free ports, so two lanes can run them at once. Known failures live in tests/known-failures.json; there is one, S-cid-1, a real bug the sharper CID check found (fixed in v1.1.4). Tesseract can't be installed per-user, so the OCR checks use a stand-in for its word boxes; Chromium 159 honors `only light`, so forced-dark compensation is checked by emulation here and on Opera at checkpoint 1.
- **v1.1.2, deploying by git fast-forward; server and Docker hardening:** the homelab's compose folder holds Folio's templates (`Dockerfile.folio` with its allow-list, `docker-compose.folio.yml`, `.env`) beside `Folio/`, a clone of this repository; `deploy/update.sh` pulls with `--ff-only`, refreshes the templates (one the user edited gets a `.new` copy and a diff, and the script stops with exit 3 until it is run with `--applied`), checks the compose file and rebuilds. The container runs as `node`, read-only, with no capabilities, and its ports bind IPv4 only, so Docker keeps visitors' real addresses. The server believes the client-address header only from trusted proxies (loopback and Docker's range) and limits IPv6 per /64; panel sign-ins are limited per connection, the right key is refused while locked out, `change-me` is refused, and sign-ins are server sessions with Sign out (Secure cookies over HTTPS); a torn last line is repaired, request bodies always settle, a full store is reported to ntfy, and the pages can't be framed. Three Opus reviews; the first found two security gaps, fixed before the merge.
