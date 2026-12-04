# Progress: v1.1.0 The test suites run on Windows (chore/tests-windows)

Branch `chore/tests-windows`, worktree `.worktrees/chore-tests-windows`. The plan is this version's section of docs/roadmap.md (copied below as the checklist); CLAUDE.md's rules apply.

## Goal
the unit, server and browser suites run on this machine as they did in the claude.ai container, one command each, the browser suite in a single run, and two lanes can run them at once.

## Checklist (from docs/roadmap.md)
**Goal:** the unit, server and browser suites run on this machine as they did in the claude.ai container, one command each, the browser suite in a single run, and two lanes can run them at once.

Setup (the installs the user approved):
- [x] `tests/package.json`, private, exact versions: playwright (pinned to what installs), pdfjs-dist 5.x (the newest 5.x whose `web/pdf_viewer.css` page.py can read), pdf-lib 1.17.1. `npx playwright install chromium` fetches the headless shell and the full Chromium the forced-dark section launches.
- [x] `tests/requirements.txt` (Pillow, reportlab, pikepdf, pypdfium2 below 5 for the 4.x API the tests use, fonttools) in `tests/.venv`.
- [x] `tests/fetch_fonts.py` (standard library only): DejaVu 2.37, Carlito, Latin Modern OTF and GNU Unifont's sample OTF into `tests/.cache/fonts` (ignored), from a manifest of URL, sha256 and licence; checksums recorded on the first fetch, then enforced. Check that the Unifont build is a CID-keyed CFF whose glyph ids differ from its CIDs, as the tests need. Caladea isn't fetched: only tools/twins.py uses it, to rebuild the bundled twins, which nothing before v2.0.0 does.
- [x] `tests/testenv.py` and environment variables (`FOLIO_PY`, `FOLIO_FONTS`, `FOLIO_PDFJS_DIR`, `FOLIO_PORT`, `FOLIO_TIMEOUT`) shared by the runners. The virtual environment and the fonts are found in the main checkout by default (through `git rev-parse --git-common-dir`).
- [x] `npm run setup`: `npm ci` in tests/ (quick, from npm's cache), then the virtual environment and the fonts if the main checkout lacks them. A new worktree runs it once; Playwright's browsers are installed once per user.
- [ ] Tesseract through winget: NOT done (winget: no applicable per-user installer); the OCR fixtures are not committed, page.py builds a PIL stand-in, once: `page.py --regen-ocr` writes `tests/browser/fixtures/scan.png` and `ocr-scan.json`, which are committed; normal runs read them, so the tests no longer need tesseract.

Changes:
- [x] run_unit_tests.py takes its fonts from testenv; a check whose font is missing skips with a message instead of aborting the harness (S-infra-35).
- [x] `tests/browser/run.mjs` replaces run.sh: a temporary folder, page.py, an in-process static server with explicit MIME types, smoke.js with a timeout (default 1200 s), cleanup even after a failure (S-infra-37), and `FOLIO_PART=1|2|3` cut in memory for quick loops. split.py and the `run[0-9].js` ignore entry go.
- [x] **Ports:** one helper hands out free ports (or takes `FOLIO_PORT`): the static server, the feedback service, its panel and the ntfy stand-in in smoke.js (8765 to 8768 today, behind 46 hard-coded addresses, with the allowed origins and the sample strings derived from them), and the three servers tests/server/test.js starts (18766 to 18768). So two lanes run the suites at once without colliding.
- [x] smoke.js loads playwright and pdf-lib from `tests/node_modules`; one helper runs Python with `execFileSync(PY, args)` at the 27 call sites that built POSIX shell strings (S-infra-36), with `PYTHONUTF8=1`; screenshots only with `SHOTS`, into `SHOTS_DIR` or the temporary folder (S-infra-39).
- [x] page.py builds from; tools/twins.py reads FOLIO_FONTS and runs fontTools.subset through the test Python `dist/folio.html`, takes PDF.js from `FOLIO_PDFJS_DIR` or tests/node_modules, writes LF, and finds fonts through testenv. tools/twins.py reads `FOLIO_FONTS`.
- [x] The server suite's one Windows failure: its path check uses `path.resolve`.
- [x] **Known failures:** mechanism is in run_unit_tests.py and smoke.js (one entry: S-cid-1) `tests/known-failures.json` maps a check's name to an audit ID. Both runners report those checks as known instead of failing, and fail when a listed check starts passing, so the list can't go stale; the fix versions remove entries as they fix them.
- [x] npm scripts (npm run setup = npm ci, npx playwright install chromium, python setup.py): `npm test` (all three), `npm run unit`, `server`, `browser`, `fonts`, `setup`.
- [x] The first full run triages version drift (pdfjs-dist, pikepdf, pypdfium2, Chromium): a check that fails for harness reasons gets a harness fix; a real Folio bug goes into the audit, for v1.1.3 to v1.1.5, and into the known failures.
- [x] Docs: testing.md rewritten for Windows (setup, commands, timings, worktrees and lanes, the quirks that still hold); CLAUDE.md's test commands and Windows status; hosting.md's container section becomes a note.

**Done when:** the unit checks (262) pass with the fonts fetched and skip cleanly without them; the server suite (29) passes; the browser suite's 354 checks pass in one background run; each suite with no failures except those listed in known-failures.json, each with its audit ID; and the browser suite's time is recorded.

## Done (one line per group of commits)
- Branch opened from main (v1.0.0). Server tests on free ports (tests/ports.js), path.resolve fix.
- testenv.py/.js, py.js, fetch_fonts.py + fonts-manifest.json, package.json, requirements.txt, setup.py; unit tests on testenv with skips and known failures.
- page.py (dist build, LF, OCR fixtures through ocrfix.py), smoke.js ported (PYX execFile Python, free ports, SHOT), run.mjs (replaces run.sh/split.py).
- Docs: testing.md, CLAUDE.md, hosting.md note, files.md rows.
- Review fixes F1-F15 (Opus review, decided by the main session): setup order and versioned atomic Chromium copy (tests/.cache/chrome/chromium-<rev>); sparse CID test font (tests/mkcidfont.py) and per-variable gating of .ttc/.otc/CID checks; SHOTS into tests/.cache/shots; emulated forced-dark check (every build) and skipped sections named in the final line; feedback-section ports taken in place, dir90 under the runner's folder, process-tree kill on timeout (exit 124); OCR fixture return-code checks; fonts pinned (Carlito at google/fonts commit 07ace6a, Latin Modern 2.004 from GUST, byte-identical to the earlier files) and fetch_fonts reports all mismatches; run.mjs style; twins.py via fontTools.subset; clipboard caveat removed (Playwright's Chromium has its own).

## Triage findings (what the first runs showed)
- One real Folio bug: S-cid-1 (audit, v1.1.4): a CID-keyed OpenType user font with gid != cid draws wrong glyphs in pdfium; the saved codes are right. Its browser check is in known-failures.json.
- Harness/environment, fixed in the harness: Windows has no DejaVu (embedded in the Chrome-printed page); Playwright's Chromium under AppData will not start from Node (copy in tests/.cache/chrome); Chromium 159 honors only light (forced-dark checks probe the build; emulated check covers Folio's side); OS dark mode and touchscreen (feedback preview compares with the test browser); the build is v1.0.0 not 'stage N part X'; the section before the copy/paste check leaves Edit text on (Select tool set first); PYX with stdio ignore returned null.
- Unifont's own sample has gid == cid (all releases 15.0 to 18.0): hence mkcidfont.py.

## Next step
All review fixes are done; the three suites were rerun at the end (see the final report). Open: OCR fixture regeneration needs tesseract. The main session does the merge preparation (FOLIO_BUILD, root folio.html, roadmap line, audit ticks S-infra-35, 36, 37, 39, deleting this note).

## Gotchas
- Use python, not python3. Node v24, npm 11.
- Tools live in the MAIN checkout: tests/.venv and tests/.cache (fonts/, chrome/chromium-<rev>/, shots/); node_modules is per worktree (playwright 1.65.2, pdfjs-dist 5.7.284, pdf-lib 1.17.1).
- Playwright's Chromium under AppData/Local/ms-playwright will not start from Node (SxS error, spawn UNKNOWN); the copy made by setup.py does. The headless shell works as is.
- This machine's OS is in dark mode and has a touchscreen; Playwright's Chromium keeps its own clipboard (the real one is never touched).
- Bash-tool heredocs mangle backslashes (n, b, U ...) inside Python source: use chr(92) or chr(10), or the Write tool; check regexes written that way (a stray backspace character is easy to miss).
- Never commit dist/, node_modules/, tests/.venv/, tests/.cache/, smoke-dbg.js or other scratch, screenshots. Do not touch server/feedback.js or the v1.1.2 block of tests/server/test.js (chore/deploy-git owns them; it keeps my port variables).
- winget tesseract: 'No applicable installer found' with --scope user: skipped as instructed.
