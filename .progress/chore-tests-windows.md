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
- [ ] (skipped, see gotchas) Tesseract through winget, once: `page.py --regen-ocr` writes `tests/browser/fixtures/scan.png` and `ocr-scan.json`, which are committed; normal runs read them, so the tests no longer need tesseract.

Changes:
- [x] run_unit_tests.py takes its fonts from testenv; a check whose font is missing skips with a message instead of aborting the harness (S-infra-35).
- [x] `tests/browser/run.mjs` replaces run.sh: a temporary folder, page.py, an in-process static server with explicit MIME types, smoke.js with a timeout (default 1200 s), cleanup even after a failure (S-infra-37), and `FOLIO_PART=1|2|3` cut in memory for quick loops. split.py and the `run[0-9].js` ignore entry go.
- [x] **Ports:** one helper hands out free ports (or takes `FOLIO_PORT`): the static server, the feedback service, its panel and the ntfy stand-in in smoke.js (8765 to 8768 today, behind 46 hard-coded addresses, with the allowed origins and the sample strings derived from them), and the three servers tests/server/test.js starts (18766 to 18768). So two lanes run the suites at once without colliding.
- [x] smoke.js loads playwright and pdf-lib from `tests/node_modules`; one helper runs Python with `execFileSync(PY, args)` at the 27 call sites that built POSIX shell strings (S-infra-36), with `PYTHONUTF8=1`; screenshots only with `SHOTS`, into `SHOTS_DIR` or the temporary folder (S-infra-39).
- [x] page.py builds from (tools/twins.py reading FOLIO_FONTS NOT done yet) `dist/folio.html`, takes PDF.js from `FOLIO_PDFJS_DIR` or tests/node_modules, writes LF, and finds fonts through testenv. tools/twins.py reads `FOLIO_FONTS`.
- [x] The server suite's one Windows failure: its path check uses `path.resolve`.
- [x] **Known failures:** mechanism is in run_unit_tests.py and smoke.js (tests/known-failures.json is `{}` so far); no entries needed yet `tests/known-failures.json` maps a check's name to an audit ID. Both runners report those checks as known instead of failing, and fail when a listed check starts passing, so the list can't go stale; the fix versions remove entries as they fix them.
- [x] npm scripts (npm run setup calls `python setup.py`, which does NOT exist yet: write it): `npm test` (all three), `npm run unit`, `server`, `browser`, `fonts`, `setup`.
- [x] The first full run triages version drift (pdfjs-dist, pikepdf, pypdfium2, Chromium): a check that fails for harness reasons gets a harness fix; a real Folio bug goes into the audit, for v1.1.3 to v1.1.5, and into the known failures.
- [x] Docs: testing.md rewritten for Windows (setup, commands, timings, worktrees and lanes, the quirks that still hold); CLAUDE.md's test commands and Windows status; hosting.md's container section becomes a note.

**Done when:** the unit checks (262) pass with the fonts fetched and skip cleanly without them; the server suite (29) passes; the browser suite's 354 checks pass in one background run; each suite with no failures except those listed in known-failures.json, each with its audit ID; and the browser suite's time is recorded.

## Done (one line per commit)
- Branch opened from main (v1.0.0) by the main session.
- Server tests: tests/ports.js (free ports, FOLIO_PORT base) and path.resolve for the site path check; suite passes (29). .gitignore: tests/.venv/, tests/.cache/.
- testenv.py/testenv.js (venv + fonts through git common dir), py.js, fetch_fonts.py + fonts-manifest.json (checksums recorded), package.json/requirements.txt; unit tests take fonts from testenv, skip cleanly, known-failures hook: 262 pass.
- page.py: dist build, testenv paths, LF output, OCR fixtures moved to tests/browser/ocrfix.py (committed fixtures in tests/browser/fixtures/ do NOT exist: tesseract could not be installed, so page.py makes a synthetic stand-in from PIL word boxes each run).
- smoke.js on testenv/ports/PYX (execFile Python, 27 sites)/SHOT; run.mjs replaces run.sh and split.py (FOLIO_PART=1|2|3, timeout, cleanup). Parts 1 and 2 passed (116, 128).
- Chrome-printed page embeds the fetched DejaVu (Windows lacks it); full Chromium launched from a copy; forced-dark checks made portable (Chromium 159 honors only light): part 2 128/128.
- Portable feedback preview and build-name checks, PYX stdio ignore fix (protected-PDF check passes now).

- Select-tool fix for the copy/paste check; setup.py; twins.py; docs. Full run: unit 262, server 29, browser 354 passed in 278 s, no known failures.

## Next step
Everything on the checklist is done except the OCR fixture regeneration (needs tesseract: not installable by winget per-user here). The main session does the merge preparation (FOLIO_BUILD, root folio.html, roadmap line, audit ticks S-infra-35, 36, 37, 39, deleting this note). Nothing else pending.

## Gotchas
- Use python, not python3. Node v24, npm 11.
- Tools live in the MAIN checkout: tests/.venv and tests/.cache (fonts/, chrome/); node_modules is per worktree (playwright 1.65.2, pdfjs-dist 5.7.284, pdf-lib 1.17.1).
- Playwright's Chromium under AppData/Local/ms-playwright will not start from Node (SxS error, spawn UNKNOWN); a copy of chrome-win64 at tests/.cache/chrome/chrome-win64 starts fine; testenv.js CHROME finds it (FOLIO_CHROMIUM overrides). The headless shell works as is.
- Windows lacks DejaVu: the Chrome-printed nb.pdf page embeds the fetched fonts as data: @font-face.
- This machine's OS is in dark mode and has a touchscreen: tests that assume light or no touch must be portable.
- Heredocs in the Bash tool mangle backslashes: write scripts with the Write tool or use chr(92); avoid backslashes in Python heredocs.
- Never commit dist/, node_modules/, tests/.venv/, tests/.cache/, smoke-dbg.js, screenshots. Do not touch server/feedback.js or the v1.1.2 block of tests/server/test.js (chore/deploy-git owns them; it keeps my port variables).
- winget tesseract: 'No applicable installer found' with --scope user: skipped as instructed.

## Review fixes (Opus review, decided by the main session): F1-F15
Done so far: F1 (setup order), F2 (versioned Chromium copy), F10 (clipboard caveat removed), parts of F11 (testing.md lines, check_pdf usage).
Open: F3 Unifont sparse CID font, F4 partial-font gating, F5 SHOTS dir + 11 shot-*.png calls, F6 emulated forced-dark check + skipped summary, F7 OCR comments + from_tesseract checks, F8 service ports in smoke feedback section, F9 dir90 under temp + taskkill tree on timeout, F11 files.md rows + timings, F12 pin Carlito/Latin Modern + fetch_fonts continue past mismatch, F13 run.mjs style (if( catch( ), F14 twins.py via python -m fontTools.subset, F15 this note (drop stale asides and the Unifont tick, record triage findings).
