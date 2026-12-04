# Folio: roadmap

The plan from v1.0.0 (the claude.ai handoff, set up for Claude Code) to v2.0.0: everything the user asked for in December 2026 (decisions.md), then a comprehensive and exhaustive final review and test. After the plan: what comes after v2.0.0, and the history of every part. Code references are as of v1.0.0; line numbers drift as versions land.

## How the work runs

- **Versions and branches.** Each version is one branch (named in its section) and one merge to main (`git merge --no-ff`). A merged version is complete in itself: no half-built feature reaches main, so the homelab can fast-forward at any time.
- **The steps of a version:**
  1. The main session opens the branch from main and commits its progress note, `.progress/<branch>.md`: the goal, this section as a checklist, the next step.
  2. A Sonnet agent implements it, committing after every step with the note updated, so if it's stopped (usage limits), the next agent resumes from the branch alone. Haiku takes the mechanical parts: bulk edits, doc ticks, summaries of test logs.
  3. The suites run: unit, server, and the browser suite (in the background; it takes several minutes).
  4. An Opus reviewer (effort high) reads the diff against this section, CLAUDE.md and decisions.md. Its findings are checked, and what holds up is fixed.
  5. The main session tries the feature in the in-app browser, with screenshots (very wide windows too), then prepares the merge as CLAUDE.md says (up to date with main, `FOLIO_BUILD`, the root folio.html, the roadmap line, audit ticks, progress note deleted) and merges.
- **Two lanes.** Versions that touch different files run side by side in their own worktrees ("Runs beside" below). Merges stay one at a time: the second one merges main in and runs the suites again first.
- **Checkpoints.** After v1.3.1, v1.6.2 and v1.9.1, work pauses until the user has tested main with a checklist of only what Claude couldn't test. What they find is fixed first, on fix/… branches. The checkpoint releases are tagged, like v1.0.0 and v2.0.0.
- **Every feature version** also does what CLAUDE.md's "When a feature lands" asks: the tour, the shortcut sheet, unit and browser tests, screenshots, docs, and README's "Coming in version 2.0" list.
- **Claude's choices** in the sections below (where the user's answers left room) go into decisions.md as each version lands; the user can change any of them.

## At a glance

| Version | Branch | What | Needs | Runs beside | Size |
|---|---|---|---|---|---|
| v1.0.0 | chore/claude-code-setup | The handoff, set up for Claude Code | | | done |
| v1.1.0 | chore/tests-windows | The test suites run on Windows | v1.0.0 | v1.1.2 | M |
| v1.1.1 | chore/tests-pdfjs3 | The browser suite also runs on the real PDF.js 3.11 | v1.1.0 | v1.1.2, v1.1.3 | S–M |
| v1.1.2 | chore/deploy-git | Deploying by git fast-forward; server and Docker hardening | v1.0.0 | v1.1.0, v1.1.1 | M |
| v1.1.3 | fix/audit-standalone | The audit's standalone fixes | v1.1.0 | v1.1.1, v1.2.0 | M |
| v1.2.0 | feat/toolbar | Toolbar: Shapes and Measure buttons, pinned Pen, disabled buttons | v1.1.0 | v1.1.3, v1.3.0 | M |
| v1.2.1 | feat/tool-options | Options popover for the pen and shapes; stylus only | v1.2.0 | v1.3.0 | M |
| v1.2.2 | feat/eraser | The eraser | v1.2.1 | v1.3.0 | M–L |
| v1.3.0 | feat/stacking | One stacking order per page, the same on screen and in the file | v1.1.3 | v1.2.x | L |
| v1.3.1 | feat/comments-behind | Annotate items sent behind become page content | v1.2.2, v1.3.0 | | M |
| **CP1** | | Checkpoint 1; tag v1.3.1 | | | |
| v1.4.0 | feat/graphemes | Text handled by grapheme clusters | CP1 | v1.5.x | M |
| v1.4.1 | feat/picture-glyphs | Emoji and every script saved as picture glyphs | v1.4.0 | v1.5.x | L |
| v1.4.2 | feat/picture-glyphs-fields | Picture glyphs in form fields | v1.4.1 | v1.5.x, v1.6.x | S–M |
| v1.5.0 | feat/paste-pointer | Paste at the pointer; Ctrl+Shift+V pastes in place | CP1 | v1.4.x | S–M |
| v1.5.1 | feat/page-clipboard | Copying and moving pages between documents | v1.5.0 | v1.4.x, v1.6.x | L |
| v1.6.0 | feat/measure-edit | Measurement corners, exact lengths, the scale from a measurement | v1.4.1 | v1.4.2, v1.5.x | M |
| v1.6.1 | feat/measure-snap | Snapping while measuring, to the PDF's own lines too | v1.6.0 | v1.5.x | L |
| v1.6.2 | feat/measure-labels | Label snapping, rounded lengths, upright labels | v1.6.1 | v1.5.x | S–M |
| **CP2** | | Checkpoint 2; tag v1.6.2 | | | |
| v1.7.0 | feat/font-match | Font matching by appearance, with a top-5 chooser | CP2 | v1.7.2, v1.9.0 | L |
| v1.7.1 | feat/font-match-installed | Comparing the computer's installed fonts too | v1.7.0 | v1.7.2, v1.9.x | M |
| v1.7.2 | feat/edit-text-find | Original text under edits hidden; Find searches Folio's text | CP2 | v1.7.x, v1.8.x | M |
| v1.8.0 | feat/download-options | Download options: compression and shrinking images | CP2 | v1.7.x, v1.9.x | L |
| v1.8.1 | feat/flatten | Flatten pages to images | v1.8.0 | v1.9.x | M |
| v1.9.0 | feat/math | Inline LaTeX: `$...$` in text, on screen and in saved files | CP2 | v1.7.x, v1.8.x | L |
| v1.9.1 | feat/math-polish | Math preview, formulas kept for offline use, opacity groups | v1.9.0 | v1.8.x | M |
| **CP3** | | Checkpoint 3; tag v1.9.1 | | | |
| v2.0.0 | chore/v2-review | The comprehensive, exhaustive final review and test | CP3 | | L |

Sizes: S under about 150 changed lines, M up to about 400, L more. A likely pairing of lanes: before CP1, v1.1.0, v1.1.1 and v1.2.x beside v1.1.2, v1.1.3 and v1.3.0; before CP2, v1.4.x and v1.6.x beside v1.5.x; before CP3, v1.7.0, v1.7.1 and v1.8.x beside v1.7.2 and v1.9.x.

## v1.0.0: the handoff, set up for Claude Code

On chore/claude-code-setup: CLAUDE.md; build.sh restored from the handoff and made portable (it rebuilds the released page byte for byte); `.gitattributes` (LF) and `.gitignore`; the December audit (audit-2026-12.md: 67 verified bugs); the user's decisions recorded; README.md; this roadmap; HANDOFF.md retired. The merge sets `FOLIO_BUILD` to `v1.0.0` and is tagged v1.0.0.

## v1.1: infrastructure and fixes

### v1.1.0 The test suites run on Windows (chore/tests-windows)
**Goal:** the unit, server and browser suites run on this machine as they did in the claude.ai container, one command each, the browser suite in a single run.

Setup (the user approved these installs):
- `tests/package.json`, private, exact versions: playwright (pinned to what installs), pdfjs-dist 5.x (the newest 5.x whose `web/pdf_viewer.css` page.py can read), pdf-lib 1.17.1. `npx playwright install chromium` fetches the headless shell and the full Chromium the forced-dark section launches.
- `tests/requirements.txt` (Pillow, reportlab, pikepdf, pypdfium2 below 5 for the 4.x API the tests use, fonttools) in `tests/.venv`.
- `tests/fetch_fonts.py` (standard library only): DejaVu 2.37, Carlito, Caladea (for tools/twins.py), Latin Modern OTF and GNU Unifont's sample OTF into `tests/.cache/fonts` (ignored), from a manifest of URL, sha256 and licence; checksums recorded on the first fetch, then enforced. Check that the Unifont build is a CID-keyed CFF whose glyph ids differ from its CIDs, as the tests need.
- `tests/testenv.py` and environment variables (`FOLIO_PY`, `FOLIO_FONTS`, `FOLIO_PDFJS`, `FOLIO_PORT`, `FOLIO_TIMEOUT`) shared by the runners.
- Tesseract through winget, once: `page.py --regen-ocr` writes `tests/browser/fixtures/scan.png` and `ocr-scan.json`, which are committed; normal runs read them, so the tests no longer need tesseract.

Changes:
- run_unit_tests.py takes its fonts from testenv; a check whose font is missing skips with a message instead of aborting the harness (S-infra-35).
- `tests/browser/run.mjs` replaces run.sh: a temporary folder, page.py, an in-process static server with explicit MIME types, smoke.js with a timeout (default 1200 s), cleanup even after a failure (S-infra-37), and `FOLIO_PART=1|2|3` cut in memory for quick loops. split.py and the `run[0-9].js` ignore entry go.
- smoke.js requires playwright and pdf-lib from `tests/node_modules`; one helper runs Python with `execFileSync(PY, args)` at the 27 call sites that built POSIX shell strings (S-infra-36), with `PYTHONUTF8=1`; one `BASE` from `FOLIO_PORT` replaces the 46 hard-coded addresses (and the feedback ports); screenshots only with `SHOTS`, into `SHOTS_DIR` or the temporary folder (S-infra-39).
- page.py builds from `dist/folio.html`, takes PDF.js from `FOLIO_PDFJS` or `tests/node_modules`, writes LF, and finds fonts through testenv. tools/twins.py reads `FOLIO_FONTS`.
- npm scripts: `npm test` (all three), `npm run unit`, `server`, `browser`, `fonts`.
- The server suite's one Windows failure (a POSIX path in the test) is v1.1.2's, which owns tests/server.
- The first full run triages version drift (pdfjs-dist, pikepdf, pypdfium2, Chromium): a check that fails for harness reasons gets a harness fix; a real Folio bug goes into the audit for v1.1.3.
- Docs: testing.md rewritten for Windows (setup, commands, timings, the quirks that still hold); CLAUDE.md's test commands and Windows status; hosting.md's container section becomes a note.

**Done when:** 262 unit checks pass with the fonts fetched (and skip cleanly without them), the browser suite's 354 checks pass in one background run, and its time is recorded.

### v1.1.1 The browser suite also runs on the real PDF.js 3.11 (chore/tests-pdfjs3)
**Goal:** test against the exact PDF.js build production loads, which until now only the user's own testing covered.
- An npm alias, `pdfjs-dist-3`, for pdfjs-dist@3.11.174; one comparison confirms its `build/pdf.min.js` and `pdf.worker.min.js` are byte-identical to the cdnjs 3.11.174 files Folio loads.
- `FOLIO_PDFJS=3`, the default once it passes: page.py keeps Folio's own loader and points the CDN addresses at the local copy (same origin, so the real worker runs). `FOLIO_PDFJS=5` keeps today's stand-in, for a later upgrade.
- Checks become mode-aware where the builds differ only for the harness (the text layer's DOM, `annotationStorage` with `noView` or `hidden`). A difference that is a real Folio bug under 3.11 is fixed here if small, or added to the audit.
- A first run of the sections that aren't Chromium-specific in Playwright's Firefox and WebKit, to learn where Folio stands there; recorded in testing.md, not a gate.
- From here on a merge needs the browser suite in mode 3; checkpoints and v2.0.0 run both modes.

**Done when** both modes pass.

### v1.1.2 Deploying by git fast-forward; server and Docker hardening (chore/deploy-git)
**Goal:** the homelab updates with a `git pull --ff-only` and a script, in the layout the user described (a compose folder holding the Dockerfile, the `.env`, the compose file and `Folio/`, a clone of this repository); and the approved hardening (improvements A and B).

The repository:
- The root `Dockerfile`, `docker-compose.folio.yml` and `feedback.js` go (duplicates of deploy/ and server/); `.env` is untracked and deleted (S-infra-30; it only held the example's placeholders). The root folio.html stays as the release build.
- `deploy/` holds the templates: a `Dockerfile` whose build context is the compose folder (it copies `Folio/server/feedback.js` and `Folio/folio.html`, runs as `USER node`, keeps the health check); `docker-compose.folio.yml` (`build: .`, `env_file: .env`, `read_only` with a tmpfs `/tmp`, `cap_drop: [ALL]`, `no-new-privileges`, the data volume, the same ports); a `.dockerignore` that keeps `Folio/.git` and `.env` out of the image; `.env.example`; and `update.sh`.
- `update.sh`, run in the compose folder: `git -C Folio pull --ff-only`; each template that changed is copied over after the old one is saved as `.bak` (the compose file only if it's Folio's own; if the service lives in a shared compose file, it says what changed instead); `.env` is made from the example when missing and never overwritten, and settings the example has but `.env` lacks are named; then `docker compose up -d --build folio`.

The server (server/feedback.js), each change with server tests:
- Panel-key attempts through `Authorization: Bearer` count against the sign-in limit (S-infra-29).
- `CLIENT_IP_HEADER` is believed only from `TRUSTED_PROXIES` (address ranges; by default loopback and Docker's private ranges); the leftmost entry of a list is never trusted; IPv6 is limited per /64 (C4-8). `LOG_CLIENTS=1` logs each report's socket address and the address used, to check this on the homelab.
- The panel refuses the placeholder key `change-me` (Folio itself keeps being served); keys under 16 characters get a warning in the log (S-infra-33).
- Sign-in gives a random session token kept by the server, which Sign out revokes; the cookie is `Secure` when the request came over HTTPS (S-infra-32). Everyone signs in once more after the update.
- A half-written last line is repaired at start; unreadable lines go to `reports.bad.jsonl` instead of being dropped at the next save (S-infra-31).
- `readBody` always settles (S-infra-40); when `MAX_REPORTS` is reached, the oldest reports marked done go first, and ntfy says the store is full (S-infra-34).
- The served page can't be framed (`frame-ancestors 'none'`, `X-Frame-Options: DENY`).
- The Windows path check in tests/server/test.js uses `path.resolve`.

Docs: deploy/README.md (the new setup, moving from the old `folio/` folder while keeping its `.env`, updating, the checklist with the new checks), hosting.md's settings, decisions.md. Docker isn't installed on this machine, so the compose and Dockerfile changes are checked by parsing them and by the user's homelab run at CP1.

**Done when** the server suite passes with its new checks.

### v1.1.3 The audit's standalone fixes (fix/audit-standalone)
**Goal:** the bugs of audit-2026-12.md's standalone list, the high one first, each with a regression check where the harness can reach it. Any found not to be a bug moves to the audit's refuted list with the reason.
- **The high one:** text in a removed user font stops its page from drawing (C2-1).
- **Work that could be lost:** Restore › Replace empties the library before reading the backup (C4-3); closing a background tab whose last save failed (C4-2); switching tabs during a save (C4-1); Images to PDF over a clean document leaves a ghost tab (C1-2); a throw while saving background documents (C4-9); two Folio browser tabs on one document, detected and warned about (C4-4); undoing a password change and the stored copy (C4-5).
- **Wrong output:** style changes lost when an edit is written into the original operation (C2-3); PDF fonts after switching documents (C2-2); Folio's drawing appended without q/Q around the page's own content (C3-3; checked with a PDF that leaves its graphics state changed); URLs written unescaped (C3-7, S-chars-16); a deleted page's content kept by a non-link action (C3-9); text boxes always saved with /Helv (S-chars-17).
- **Interaction:** a measurement's whole box catching clicks (S-measure-26); the rubber band and pointercancel (C3-8); destinations on pages turned 90 or 270° (C1-3); dragging onto a turned page (C1-4); redo cleared by an unchanged crop (C1-5); re-editing a turned edit (C2-4); TextEdit.done undoing the wrong step (C2-9); pasting huge text (C2-10); unhandled TextModel rejections (C2-11); the bookmark group added after an undone insert (C1-6); Paste image onto a page that's gone (C1-7); signing into and the ghost of fields on turned pages (C3-5, C3-6).
- **Fonts' storage:** failed writes reported as saved, one bad font stopping the rest (C2-6).
- **Feedback privacy:** an old draft replacing the error text (C4-6); file names beyond the open documents' (C4-7).
- **Docs:** Caladea's licence (S-infra-38).
- Moved to v1.6.0, where Measure's drags are rewritten: C2-5, C2-7, C2-8.

## v1.2: pen, eraser and toolbar

### v1.2.0 Toolbar layout (feat/toolbar)
**Goal:** the pen easy to find and the Annotate strip shorter (the user's main issue 1; their choice of a, b and c, not d), and improvement E.
- Annotate becomes Select, Hand | Note, Stamp, Highlight, Underline, Strikethrough | Pen, Eraser (from v1.2.2) | Text box, Shapes, Measure: 12 buttons instead of 17.
- **Split buttons,** a new kind of strip item (`{id, label, items}`): the main part runs the last member used, showing its icon and label (remembered in Prefs); the arrow opens a menu of the members with their keys. Shapes holds rectangle, ellipse, line and arrow; Measure holds distance, perimeter and area, then Scale (an action, never "last used"). One helper flattens the items for the eight readers of `group.items` (renderStrip, setGroup, the key lookup, help.js, StripFit's More menu, the splices in forms.js and pdfimages.js, the pushes in measure, pagetools, watermark and fonts). R, O, L, A and D still pick their tools directly.
- **Pinning:** items marked `pin` (Pen and Eraser) never move into More; StripFit sheds the others from the end first.
- The More menu keeps its groups' separators (a status.md gap).
- The Edit group's rail icon is no longer a pencil, which read as the Pen.
- **Disabled buttons:** actions get an `enabled()` test the strip checks again on page, selection and document changes (Remove crop with nothing cropped: S-pen-5).
- The top bar at about 900 px with a document open: the zoom box no longer covers the Settings and shortcut buttons (status.md).
- S-pen-6 (a misleading comment in StripFit).
- **Tests:** the strip at 2560, 1920, 1440, 1280, 1024, 768 and 390 px (Pen never in More from 1024 px up), split menus and their keys, More's separators, a disabled Remove crop; screenshots wide and narrow.
- **Tour:** the Annotate page shows the Shapes and Measure buttons.

### v1.2.1 Options popover for the pen and shapes (feat/tool-options)
**Goal:** change the pen's color, thickness and opacity while drawing (feedback; main issue 1), and improvement D.
- Clicking the active tool again, or pressing its key again, opens its options; a second click, Escape, a press outside or another tool closes them. A tool hook, `again(btn)`, in renderStrip; the More button anchors the popover when the tool is in More.
- One builder for every tool's options: a live preview, color swatches that stay open (colorPop's grid split out), a custom color, thickness as a slider with presets drawn at their true relative size, and opacity, remembered per kind in CmStyle (which gains opacity). Pen: color, thickness, opacity. Rectangle and ellipse: outline, fill, thickness, opacity. Line and arrow: color, thickness, opacity. Highlight: its colors and opacity.
- The Pen's button shows its color as an outlined dot (visible on the yellow active state); CmStyle.save announces changes on the bus.
- A ring under the pointer shows the pen's thickness at the current zoom (mouse and stylus hover, not touch).
- Strokes stay inside the page (S-pen-4). Strokes join into one drawing only with the same color, thickness and opacity.
- **Draw with a stylus only** (Settings, and a switch in the Pen's options): a finger never draws but scrolls the page (Folio's own panning, so it doesn't depend on `touch-action`); pinching still zooms.
- **Tests:** opening and closing; a swatch changes the next stroke; thickness and opacity kept after a reload; the joining rule; stylus only with dispatched PointerEvents (touch ignored, pen draws); the ring's size; screenshots wide, at 1280 and dark.
- **Tour:** click the Pen again to change its color.

### v1.2.2 The eraser (feat/eraser)
**Goal:** an eraser that erases anything in the annotation layer (the user's words), one key from the pen.
- The Eraser tool: key E in Annotate, pinned next to the Pen; its options: size (a radius in page points, 2 to 60) and Partial (the default) or Whole stroke.
- **Pen drawings:** Partial cuts them where the eraser passes (round caps included: the radius plus half the stroke width); Whole stroke removes each stroke it touches. The splitter is pure, in the "Comment geometry" block, and fills in the eraser's path so a fast drag can't skip a stroke.
- **Every other comment Folio made** (shapes, lines and arrows, highlights and other markup, notes, text boxes, stamps, measurements) goes whole when touched, tested by geometry in the object's own frame. A type hook, `ObjTypes.x.erase(o, P, R)`, lets future types join. Locked objects are left alone; form fields and links aren't comments.
- **The file's own comments** go whole too when touched (their geometry from PDF.js: ink lists, line ends, quads, vertices, else the rectangle), through the existing undoable deletion.
- One undo step per drag ("Erase"), made only when something changed; Escape or a pinch reverts.
- `[` and `]` change the active tool's size (the eraser's radius, the pen's thickness); a ring shows the eraser's size.
- A stylus's eraser end erases in any tool (S-pen-1), and "stylus only" applies.
- First, the ink paint cache key includes a hash of the points, or an erase could leave a stale drawing on screen.
- **Tests:** unit (a cut in the middle, wholly inside, a miss, a sweep between samples, turned ink, everything erased); browser (Partial and Whole stroke with one undo each; a shape, a highlight, a note with replies and a file comment erased, and back with undo; a stylus's eraser end via dispatched events; `[` and `]`).
- **Tour** and shortcut sheet: draw, then erase part of it; E, `[` and `]`.

## v1.3: stacking order

### v1.3.0 One stacking order per page (feat/stacking)
**Goal:** whatever Folio adds can go in front of or behind anything else, the PDF's own images included, and the saved file matches the screen (main issue 2; the user's choice of one order per page).

The order on a page, bottom to top, the same on screen and in the file:
1. The page's content up to its first taken-out image (the opaque canvas).
2. **The back zone:** objects sent to the back (multiplied with the page, as today) and a watermark set to Behind.
3. Taken-out images left in place, at their places in the content. On screen they're sorted by their order in the content, so overlapping ones match the file (S-zorder-9).
4. The rest of the page's content (the over canvas), so text printed on those images stays on top.
5. The header and footer.
6. **The front zone,** in the page's list order: Folio's objects and taken-out images that left the content (moved, resized, turned or brought forward), mixing freely.
7. A watermark set to Above.
8. Comments and form fields, which are annotations.

The writer changes to match: back-zone objects are drawn into the rewritten content just before the first taken-out image's original Do (or after the content when the page has none); then the header and footer, the front zone in list order, an Above watermark, and the invisible OCR text. The picture fallback and the redaction and OCR canvases use the same order (S-zorder-10). This moves the header and footer under Folio's objects in saved files, as on screen today, and an Above watermark over them, as in saved files today (S-zorder-11).

Arrange:
- Bring forward and Send backward swap with the neighbor in the same zone; past the bottom of the front zone an object goes into the back zone, and back up the same way.
- A taken-out image in place leaves the content on Bring forward (a toast says text printed on it no longer covers it); Send to back returns it to its place. Images in place keep the PDF's order among themselves. Moving a taken-out image puts it at the bottom of the front zone, where it shows today.
- A command that changes nothing makes no undo step and says why ("Already at the back"; S-zorder-8). The Inspector offers all four commands.
- Paste and Duplicate drop `z` values that don't apply to the copy (S-zorder-12).
- Docs: model.md's page layers rewritten (S-zorder-13), head.html's stale z-index lines removed, pdf-output.md's Arrange.
- **Tests,** comparing pdfium's render of the saved page with the screen: an object behind an image in place with text printed on the image staying on top; an object between two moved images; two overlapping images taken out in either order; an object over the footer; Behind and Above watermarks; the picture fallback; Arrange that changes nothing.

### v1.3.1 Annotate items sent behind become page content (feat/comments-behind)
**Goal:** Annotate items can go behind things too (the user chose b: they become page content, with a message).
- Sending a shape, line, arrow, pen drawing, text box or stamp backward or to the back makes it part of the page, as one undo step, with a toast saying it's no longer a comment in other viewers. If it has comment text or replies, a dialog asks first, since they'd go.
- It looks the same: it loses `ann`, gets `flat`, takes its place in the zones like Folio's other objects, and the writer draws it into the page with the appearance code it had as an annotation (the ink, line, shape, text box and stamp drawing in PageOps).
- Notes, highlights and other markup, and measurements stay comments: Send backward on them says so.
- The Comments panel no longer lists a flattened item, and the eraser leaves it alone; Undo makes it a comment again.
- **Tests:** in the saved file, no annotation for it and its pixels in the right order; undo; the refusals.

### Checkpoint 1 (after v1.3.1; tag v1.3.1)
Work pauses; the user gets a checklist of only what Claude couldn't test. Expected:
- **The homelab:** moving to the git layout (deploy/README.md) and `update.sh`; Folio through Cloudflare; a report reaching ntfy; the panel's sign-in; the rate limit from outside; `LOG_CLIENTS` showing reporters' real addresses (`TRUSTED_PROXIES` right for the network).
- **A touch screen and a stylus:** the pen's options, stylus only (a resting palm doesn't draw, a finger scrolls), the stylus's eraser end, erasing with a finger and a stylus.
- **Other viewers:** a file with objects sent behind images and Annotate items made page content, in Acrobat or Edge and on a phone: the same order as in Folio.
- Firefox or Safari, if the user uses them.

## v1.4: every character in saved files

### v1.4.0 Text handled by grapheme clusters (feat/graphemes)
**Goal:** text handled by what the user sees as one character; the base for v1.4.1.
- One iterator, `graphemes(s)` (`Intl.Segmenter` by grapheme, with a regex fallback for emoji sequences, flags, keycaps, skin tones and combining marks), in a pure block.
- txRuns, breakLong, caretAt, editSpan and the PDF-font helpers (pfRuns, pfCover, pfShow, pfWidth) use it, so a cluster is never split between runs, lines or an edit's kept start and end (S-chars-19, C2-12); widths are measured per cluster where single code points were measured; a trailing joiner is never trimmed off.
- `unsavable()` counts clusters.
- Printing and page-image export report the save notes too (today only Download does).
- **Tests:** unit tables for joined families, flags, keycaps, skin tones, combining marks, and surrogate pairs at caret and edit boundaries.

### v1.4.1 Emoji and every script saved as picture glyphs (feat/picture-glyphs)
**Goal:** emoji and any character the PDF's fonts can't hold are saved as they look on screen instead of "?" (main issue 3; the user's choice: picture glyphs for every script).
- A new run kind for clusters no font covers: not in the PDF's own font, a twin or a user font, nor WinAnsi for the standard fonts.
- **Type3 fonts** in the writer, a pool of 255 glyphs each; one glyph per cluster and style (the object's CSS font, bold, italic), drawn by the browser on a canvas at 192 to 256 px per em in the font the screen uses. Each is drawn twice (black and white) to tell color glyphs from plain ones: color glyphs (d0) are an RGB image with an SMask and keep their colors; plain glyphs (d1) are image masks that take the text color. Widths come from the same measurement as the screen; ToUnicode maps each glyph to its real characters, so the text stays searchable and copyable. Finished in a twinsDone wrapper.
- Every writer that drew "?" goes through one helper (`mixedRuns`): text objects and text boxes (both PageOps.text paths and the FreeText appearance), the header and footer, watermarks, text stamps with their name-and-date line, measurement labels.
- Center and right alignment use the real widths.
- The text panel's warning becomes a note naming the characters that will be pictures (and it knows what the object's twin or PDF font holds: S-chars-14); the save note about "?" remains only for form fields until v1.4.2. Dates in any locale now save as shown (S-chars-15).
- **Tests:** unit (the Type3 dictionary, glyph procedures, widths, ToUnicode for surrogates and joined sequences); browser: an emoji, a joined family, a flag, Chinese, Arabic and Latin Extended in a text object, a text box, the header, a watermark and a stamp; pikepdf (Type3 fonts, ToUnicode), pdfium (ink where the screen has it, color emoji in color, plain glyphs in the text color), text extraction with both PDF.js builds, alignment as on screen, a turned object, 50% opacity. Windows' Segoe UI Emoji gives the harness real color emoji.
- **Tour:** "Type an emoji in a text box: it's kept when you download" (the tour's own text stays WinAnsi).

### v1.4.2 Picture glyphs in form fields (feat/picture-glyphs-fields)
- Field appearances (apText, fieldLines, list boxes) go through `mixedRuns` with Type3 widths; field values were already Unicode.
- After this, nothing Folio writes becomes "?"; the save note's count stays only as a safety net.
- **Tests:** a field filled with an emoji and Chinese: appearance pixels in pdfium, values intact.

## v1.5: clipboard

### v1.5.0 Paste at the pointer (feat/paste-pointer)
**Goal:** pasted things land where the pointer is (feedback; the user's choice of Ctrl+Shift+V for pasting in place).
- A pointer tracker on the desk (mouse and stylus; touch ignored) and one helper, `pasteAnchor()`, that reads the page under the pointer when pasting.
- Ctrl+V: pasted objects and images center on the pointer, a group keeping its layout (one clamp for the whole group, `keepInsideAll`, in a pure block); a pasted text box starts at the pointer. Pasting again without moving steps 12 pt, as now. With the pointer off the pages, it pastes where it does today (the current page's center).
- Right-click › Paste lands where you clicked (S-clip-22).
- Ctrl+Shift+V pastes in place (the copied coordinates).
- Ctrl+V while Organize is showing no longer pastes onto a hidden page (S-clip-21); v1.5.1 gives it its meaning there.
- **Tests:** page 2 at 50% and 200% zoom, a turned page, a cropped page; the group clamp; the pointer off the pages; the context menu; Ctrl+Shift+V. Shortcut sheet: the copy, cut and paste row, and Ctrl+Shift+V.

### v1.5.1 Copying and moving pages between documents (feat/page-clipboard)
**Goal:** copy pages between open documents in Organize (feedback; the user accepted the default design).
- A new pageclip.js: Ctrl+C, X and V in Organize and the page sidebar copy, cut and paste pages, within a document or between open ones; Copy, Cut and Paste in the page menu; Copy to document… and Move to document… with a list of the other documents (an unloaded one reloads; Move deletes the pages only after the paste worked).
- A copy carries the pages, their whole source PDFs (shared bytes, reused when the destination has the same source, compared by content), the images they use, the records of deleted comments and taken-over fields, and the values typed into the PDF's own fields. Form fields you made are renamed where names clash; links among the copied pages are kept and others dropped with a note; bookmarks stay the destination's.
- Pasted pages land after the selection and become the selection. Cut removes them at once (undoable in the source); a paste is one undo step in the destination.
- A document whose author restricted it refuses Copy and Cut until its permissions password is typed.
- Copied edits find their PDF fonts again in the destination (Lib.refont opened to pasted sources); the PDF's field names refresh after inserts (S-clip-23).
- **Tests:** unit (the duplicate-key rule, field-key rewriting, renames, link remapping, the same-source test); browser: two pages copied from A to B (with a text edit, a form field, a file comment and a deleted comment), pasted twice; a paste within one document; cut and undo; Move; an unloaded destination; a protected source; B's download checked with pikepdf and pdfium.
- **Tour:** the Organize page: copy pages to another document.

## v1.6: Measure

### v1.6.0 Measurement corners, exact lengths, the scale from a measurement (feat/measure-edit)
**Goal:** measurements you can reshape (feedback: "distance resizing"; all of Measure in versions of its own) and improvement C.
- A selected measurement shows a dot on each corner; dragging one moves it, with Shift keeping 45° steps and the value updating live. On perimeters and areas, double-clicking an edge adds a corner and Delete removes the selected one (keeping at least two or three). Built on the overlay's outline hook and a type `resizeDrag`, as lines are.
- The Inspector shows a distance's Length (typed with units, like "12 ft"; the first point stays put), the value of a perimeter or area, and **Set the scale from this measurement** (it asks for the real length).
- No more Width, Height and Rotation fields that stretch a measurement without moving its points (S-measure-24); resizing several objects at once keeps measurements right (S-measure-25).
- Measure's drags handle pointercancel, Escape and losing focus (C2-7); Draw a known length works from Perimeter and Area (C2-5); the saved /Measure number formats keep their precision (C2-8).
- **Tests:** unit (bounds after a move, moving a corner, scaling a length, adding and removing corners); browser (drag a corner, type a length, set the scale, undo; the saved annotation's points).

### v1.6.1 Snapping while measuring (feat/measure-snap)
**Goal:** "snapping for distances" (feedback), to everything on the page, the PDF's own drawn lines included.
- **What it snaps to:** other measurements' corners; objects' true corners, edge midpoints and centers (turned ones included); line ends and pen points; images' corners (from ImgModel); the page's crop corners, midpoints and edges; text lines (the ends of baselines, ascender and descender lines, from TextModel); the PDF's own lines, rectangles and curve ends.
- **The PDF's lines** come from a new walker over PDF.js's operator list: the transform tracked as imagePlacements does; `constructPath` read in both PDF.js 3.11's and 5's argument formats; only painted paths (clip paths dropped); curves by their ends and a flattening. It's built lazily per page from the same getOperatorList pass ImgModel uses, cached with it, with a grid index and a cap for very dense drawings.
- The nearest point within 7 screen pixels wins, else the nearest point on an edge; a ring (point) or a highlighted segment (edge) shows it, before the first click too. Ctrl turns snapping off; with Shift, the point slides along its 45° ray.
- Used while drawing (the press, the drag, the rubber band) and while dragging corners.
- **Tests:** unit (the picker, the walker on made-up operator lists in both formats, the grid); browser on a reportlab drawing of known lines (exact coordinates) under both PDF.js builds.

### v1.6.2 Label snapping, rounded lengths, upright labels (feat/measure-labels)
**Goal:** the "distance labels" half of the feedback, and Measure's remaining known gaps.
- A dragged label snaps back to its place when dropped near it (the leader goes); Shift keeps it on the line's normal or along the line; it lines up with other labels and objects (guides). Ctrl turns snapping off.
- **Rounded lengths:** "Round lengths to" in the Scale dialog (off by default; steps in the scale's unit, fractions for inches) applies while drawing and dragging; a snapped point wins over rounding.
- Labels stay upright on turned pages, on screen and in saved files (a status.md gap), and a label's width is the same on screen and in the file.
- **Tests:** unit (label snapping, rounding); browser (snap back, the Shift lock, rounded values, a turned page's label in pdfium).
- **Tour** and shortcut sheet: dragging corners, snapping, and its modifier keys.

### Checkpoint 2 (after v1.6.2; tag v1.6.2)
Expected on the checklist:
- Saved emoji, Chinese and Arabic text in Acrobat, Edge, Chrome, Firefox, Preview and phone viewers: how it looks, search and copy.
- Paste at the pointer with a stylus; copying pages between the user's real documents (large ones, protected ones).
- Measuring real drawings (maps, floor plans) with a mouse and a stylus: snapping, corners, labels.

## v1.7: text edits: fonts and Find

### v1.7.0 Font matching by appearance (feat/font-match)
**Goal:** the user's design: render a few characters from the PDF, compare them pixel by pixel with each font, rank the fonts by percent match averaged over those renders, and let the user choose among the top 5 or override.
- **Samples** (a new fontmatch.js): up to 8 distinct, telling letters from lines in the same PDF font (this page first, then others), each a coverage tile at 64 px per em with its exact origin. If Folio can use the PDF's font, its glyphs are drawn from its FontFace; otherwise PDF.js renders the line again through a recorder that keeps only that line's glyphs (no images, highlights or background) and gives each glyph's true origin. Turned lines, Type3 fonts and OCR text (no glyphs) are skipped.
- **Candidates:** Arimo, Tinos, Cousine, Carlito and Caladea in all four styles (20), and every style of the user's fonts, each loaded as its own face so no style is synthesized; a family that didn't load (Google Fonts offline) is dropped, not mislabeled.
- **Scoring** (a pure block): both tiles slightly blurred, then weighted Jaccard (the overlap of their ink) at the best offset within ±2 px, worth 85%, plus 15% for how close the run's width is; averaged over the samples, the worst sample breaking ties; shown as the percent with a word (very close, close, similar). Bold and italic come from the scores, not the font's name. With more than 60 candidates, a coarse 16×16 pass picks the 30 to score in full.
- It runs in the background on the first edit of a line in a PDF font (never delaying the edit), cached per document and PDF font.
- **Applying:** a PDF font Folio can use stays first ("Detected in the PDF"), and the match fills in characters its subset lacks; otherwise the top match is applied provisionally ("Closest font: Carlito Bold, 94% · Top 5…"), undoable.
- **Choosing:** More fonts… gets a **Closest match** group at the top: the top 5 with their percents and a preview of the line in each; one click sets the family and the style. "Use for all text in this font" (off by default) updates the other edits in one undo step.
- The choice is kept per document and PDF font (`App.fontMap` in History snapshots and DOC_KEYS; `o.fk` on edits), so later edits use it, and it survives keepLine and PdfFonts.adopt (applied in a wrapper of adopt).
- No toolbar change.
- **Tests:** unit with synthetic bitmaps (identity, shifts, a thickened copy for bold, empty tiles, the blur, the coarse pass, ties, the sample picker); browser with reportlab PDFs in known fonts (embedded DejaVu Serif, Liberation Sans regular and bold, Carlito; Helvetica, Times and Courier not embedded; a bold font named Regular; a short heading; a line over an image and a highlight; two fonts on one line), both sampling routes, undo, and the choice kept across document switches and reopening.
- **Tour:** the Edit page: the font Folio matched, and Top 5.

### v1.7.1 Comparing installed fonts too (feat/font-match-installed)
**Goal:** the PDF's font is often installed on the user's own computer (Verdana, Segoe UI, Georgia); compare those too, through Local Font Access (Chromium, on HTTPS or localhost).
- **Search installed fonts…** in the Closest match group, where the browser has `queryLocalFonts`: the browser asks permission on that click, then every installed face is compared in short time slices, with a progress line and Stop (faces loaded by their `local()` names, duplicates dropped; a coarse pass, then full scores for the best 30).
- Fonts that forbid embedding are left out of the top 5 (only the best 10 files are read to check).
- Picking an installed font adds it to Your fonts through the existing pipeline (collections, the licence check, trimming), so saved files embed it.
- Installed font names never reach feedback reports (fbScrub).
- **Tests:** `queryLocalFonts` stubbed with font-like objects backed by the test fonts (plus one that forbids embedding and one CFF2); picking one embeds it (pikepdf). The real permission prompt and Windows' own fonts are a CP3 item.

### v1.7.2 Original text under edits hidden; Find searches Folio's text (feat/edit-text-find)
**Goal:** improvement F's second half: the original text under an edit can't be selected, copied or found, and the edit's own text can be found.
- The covered characters are worked out as the saved file decides them (on the cover's baselines; older covers by their rectangles), in a pure block.
- **The text layer** leaves them out: a fully covered span is hidden, as redaction hides spans; a partly covered one is split for the text layer only, so its uncovered words stay selectable (`span._ti` and a character offset keep markRange working).
- **Find** skips covered characters (its page text cached per page and cover state, not on the model duplicated pages share) and also searches Folio's own text objects and text boxes, with highlights in their frame; their hits can be marked for redaction.
- It all updates after edits, undo and redo, moves and refreshes.
- **Tests:** unit (covered characters on turned text and partial covers, the skip, highlights on a turned text object); browser (selection and Find before and after an edit, undo, an edit that keeps its line's ends, Find in a text box).

## v1.8: download options

### v1.8.0 Download options: compression and shrinking images (feat/download-options)
**Goal:** "customize compression before export" (the user), including shrinking images on download (improvement F's first half).
- **Download options…** in the Export strip, on Ctrl+Shift+E, and in the tab and home menus (open documents): presets **Original** (the default: today's file), **Balanced** (images above 200 dpi to 150, JPEG quality 75, streams compressed), **Small** (above 150 dpi to 100, quality 60, page thumbnails dropped) and **Custom** (resolution, quality, streams, thumbnails). **Check size** builds the file and shows its size first; Download then saves those very bytes. The choice is remembered (Prefs); Ctrl+E downloads with it, without asking; Settings has the default and "Ask before downloading". Extract and Split use the same options, and their dialogs name the preset; printing and page images stay as they are. No new toolbar button.
- **The optimizer** (a new optimize.js, before protect.js in ORDER) runs inside PdfWriter.build before sweepDoc, on the finished pdf-lib document, so Folio's images, the PDF's own and page pictures are all covered and password protection still seals the result. It walks each page's content, into form XObjects, for each image's effective resolution (its largest use wins). Only plain 8-bit gray or RGB images, DCT or Flate (PNG predictors undone by Folio's own code, since pdf-lib ignores them), more than 1.25 times the target are resampled, color and alpha separately, and re-encoded (JPEG for photos, Flate with a predictor for flat images and masks) under the same reference; a result less than 10% smaller is dropped. Skipped: masks, CMYK, Indexed, 16-bit, JBIG2, CCITT, JPX, inline images, JPEGs with an EXIF rotation or an ICC profile, images only in annotations or patterns, small ones.
- Uncompressed streams get Flate; page thumbnails can go.
- The save message says what it did ("Images shrunk: 14.2 MB to 3.1 MB").
- **Tests:** unit (effective resolution under turned and slanted matrices, the 1.25 margin, undoing all five predictors, new sizes, the presets); browser with PIL and reportlab files (a 3000×2000 JPEG 3 in wide, an RGBA PNG, CMYK, gray with a predictor, Indexed, one image at two sizes, an image in a form XObject, an EXIF-rotated JPEG, an image placed with the Image tool): new sizes within a pixel of the target, skipped streams byte-identical, smaller files, pdfium renders within tolerance, a second pass changing nothing, protection kept, Check size equal to the download.
- **Tour:** the Export page: Download options.

### v1.8.1 Flatten pages to images (feat/flatten)
**Goal:** the user's "flatten pages to images" checkbox: the same as exporting page images and making a PDF of one image per page.
- In Download options: **Flatten pages to images**, with resolution (100, 150, 200 or 300 dpi; 150 by default), format (Auto, JPEG or lossless) and quality, and **Keep searchable text** when pages have recognized words; it says plainly what goes (text, links, form fields).
- Inside Out.build, the file as it would download is rendered page by page by PDF.js (annotations drawn), each page becoming a page of the same size and rotation holding one image; bookmarks, page labels and document properties stay; recognized text is written again invisibly when kept; password protection still applies. Page by page, with progress, each canvas freed.
- Page images, printing and flattening share one page renderer.
- **Tests:** page count and sizes (the landscape page, a cropped page); one image and no text per page; no annotations or form; bookmarks and labels kept; renders close to the page-image export; protection; OCR text kept; 30 pages with no canvases left behind.

## v1.9: inline LaTeX

### v1.9.0 `$...$` in text, on screen and in saved files (feat/math)
**Goal:** the user's endpoint for the LaTeX feedback: inline `$...$` in text, in a version of its own, with no new toolbar button.
- A new math.js, last in ORDER. Math is on for new text (`o.math`; Settings: "Typeset $…$ in new text", and a switch that turns math off everywhere); text made before, Edit text of the PDF's own lines and watermarks never change by themselves; the text panel shows "Typeset $…$ as math" when an object has a formula.
- **Pandoc's rules:** `$` opens only before a non-space and closes only after a non-space and not before a digit, so "$5 and $10" stays text; `\$` is a dollar sign; `$$…$$` is display math on its own centered line; a blank line cancels an opening.
- **MathJax 3.2.2** (tex-svg-full, from cdnjs, else jsDelivr), loaded the first time a formula shows, with page typesetting off; one formula at a time through `tex2svgPromise`, cached; sizes read from the SVG's viewBox.
- **Layout:** each formula is one unbreakable box in layoutText, kept with its punctuation; lines grow for tall formulas (per-line heights and baselines, with baselineOf, caretAt and BaseFix following); text without formulas lays out exactly as before.
- **On screen:** formulas as inline SVG on their line, in the text color; an error shows the source in red with MathJax's message as a tooltip; a formula still loading shows its source, muted.
- **Editing** shows the source; closing the editor renders it (the box grows from its top-left; an unchanged edit still leaves no undo step).
- **Saving:** each formula's SVG becomes PDF paths (nested transforms, `use`, `rect`, the nested `svg` with a clip that stretchy delimiters use, and the other elements MathJax produces), drawn after its line's text in the same frame, in the text color. svgPathOps learns T, which MathJax's glyphs use (and files.md's stale note goes: S-measure-27). Each formula also carries its TeX as ActualText and as invisible text, so search, copy and text export find it; text boxes keep the raw text in /Contents. Saving waits for every formula; one that can't be drawn, or MathJax unreachable, saves as its source text, with a note. An object with math is never written into the PDF's original text operation.
- **Tests:** unit (about 25 tokenizer cases, layout with a stub for MathJax, svgPathOps T, the SVG-to-paths converter on JSON captured once from real MathJax, the ActualText builder); browser with the real MathJax from the CDN (and a local copy for offline runs): loading only when needed, editing, size and baseline at three zooms, errors, the switches with undo, display math, rotation and opacity, forced dark, a text box; saved files: valid content streams, formulas in pdfium close to MathJax's own drawing, the TeX found by PDF.js and pdfium, raw /Contents; the offline fallback.
- **Tour:** a text box with `$x^2$`.

### v1.9.1 Math preview, formulas kept for offline use, opacity groups (feat/math-polish)
- While the caret is inside a formula, a small preview under the editor shows it rendered (or its error).
- Each formula's rendered SVG is kept with the document, so a document with math shows and saves its formulas offline, or on a computer that can't reach the CDN.
- An object with opacity draws each formula as one transparency group, so overlapping pieces of a stretchy delimiter don't show darker.
- **Tests:** the preview; a document reopened with MathJax blocked still shows and saves its formulas; opacity in pdfium.

### Checkpoint 3 (after v1.9.1; tag v1.9.1)
Expected on the checklist:
- Font matching on the user's own documents (Word exports in Calibri, Cambria or Times New Roman; Chrome prints); the Local Font Access prompt in Chrome and Opera on the homelab; how long the installed-fonts search takes; an installed font picked and the file opened in Acrobat.
- Download options and flattening on real scans and photo PDFs (quality at Balanced and Small, speed); flattened files in other viewers; a phone flattening at 300 dpi.
- Math: MathJax loading on the homelab, how editing feels, saved formulas in Acrobat (copy, find) and Preview.

## v2.0.0: the final review and test (chore/v2-review)
**Goal:** the user's "comprehensive and exhaustive final review & test" of everything above.
1. **Review:** an Opus workflow (effort high) over the whole app, one reviewer per area (the viewer and pages; objects and Arrange; text, fonts and math; comments, the pen and eraser; Measure; forms and signing; the writer; redaction; OCR; documents, the library and backups; protection; export, printing and flattening; the feedback service and deploying; the look, the keyboard and accessibility), each finding checked by skeptics; what holds is fixed on fix/… branches, with tests.
2. **Tests:** every suite, the browser suite under both PDF.js builds; Playwright's Firefox and WebKit on every section that isn't Chromium-only, failures fixed or documented; a corpus of real-world public PDFs (forms, scans, Chinese and Arabic, maps and CAD drawings, encrypted, very large, PDF/A) opened, edited and saved, then checked with pikepdf and qpdf and rendered by pdfium against the screen; load (500 pages, 100 MB files, thousands of objects, ten documents open).
3. **Docs:** README's "What it does" gains every v2 feature; status.md, decisions.md, model.md, files.md, extending.md, notes/, testing.md and deploy/README.md checked against the code; the tour read through in full.
4. **Release:** `FOLIO_BUILD` v2.0.0, the root folio.html, tag v2.0.0, and the final checklist: only what this version's tests couldn't reach (the homelab's update, the user's own documents, physical devices).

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
