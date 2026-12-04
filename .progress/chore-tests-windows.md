# Progress: v1.1.0 The test suites run on Windows (chore/tests-windows)

Branch `chore/tests-windows`, worktree `.worktrees/chore-tests-windows`. The plan is this version's section of docs/roadmap.md (copied below as the checklist); CLAUDE.md's rules apply.

## Goal
the unit, server and browser suites run on this machine as they did in the claude.ai container, one command each, the browser suite in a single run, and two lanes can run them at once.

## Checklist (from docs/roadmap.md)
**Goal:** the unit, server and browser suites run on this machine as they did in the claude.ai container, one command each, the browser suite in a single run, and two lanes can run them at once.

Setup:
- [x] `tests/package.json` (exact versions: playwright 1.65.2, pdfjs-dist 5.7.284, pdf-lib 1.17.1), `tests/requirements.txt`, and the virtual environment in the main checkout's tests/.venv.
- [x] `tests/fetch_fonts.py` with `fonts-manifest.json`: DejaVu 2.37, Carlito Regular (google/fonts commit 07ace6a), Latin Modern 2.004 (GUST) and the Unifont 18.0.02 sample, sha256 enforced, every mismatch reported at the end.
- [x] `tests/testenv.py` and `tests/testenv.js`: the virtual environment, fonts and Chromium copy are found in the main checkout; FOLIO_PY, FOLIO_FONTS, FOLIO_PDFJS_DIR, FOLIO_CHROMIUM, FOLIO_PORT and FOLIO_TIMEOUT override.
- [x] `npm run setup` is `npm ci && npx playwright install chromium && node py.js setup.py`; setup.py makes the venv, fetches the fonts and copies Playwright's Chromium into tests/.cache/chrome/chromium-<rev> (atomically, sweeping only stale temporary folders).
- [ ] Tesseract through winget: not done. winget found no per-user installer, so no OCR fixtures are committed and page.py builds a PIL stand-in on every run. `page.py --regen-ocr` writes the fixtures once tesseract is installed.

Changes:
- [x] run_unit_tests.py takes its fonts from testenv and skips a check whose font is missing (S-infra-35); the .ttc, .otc and CID checks each have their own gate.
- [x] `tests/browser/run.mjs` replaces run.sh and split.py: temporary folder, page.py, in-process static server, smoke.js with a timeout (exit 124, process tree killed), cleanup (S-infra-37), `FOLIO_PART=1|2|3`.
- [x] Ports: tests/ports.js hands out free ports; smoke.js and tests/server/test.js use it.
- [x] smoke.js loads playwright and pdf-lib from tests/node_modules and runs Python without a shell (S-infra-36); screenshots only with SHOTS, into tests/.cache/shots (S-infra-39).
- [x] page.py builds from dist/folio.html, takes PDF.js from tests/node_modules, writes LF and finds fonts through testenv. tools/twins.py reads FOLIO_FONTS and runs fontTools.subset through the test Python.
- [x] The server suite's path check uses path.resolve.
- [x] Known failures: tests/known-failures.json has one entry, S-cid-1 (the pdfium correlation check of the sparse CID font).
- [x] npm scripts: test, unit, server, browser, fonts, setup.
- [x] First full run triaged (see below); docs rewritten (testing.md, CLAUDE.md, hosting.md, files.md).

**Done when:** unit (262), server (29) and browser (359 checks plus 1 known) pass; the browser suite takes about 280 s.

## Done (one line per group of commits)
- Branch opened from main (v1.0.0). Server tests on free ports (tests/ports.js), path.resolve fix.
- testenv.py/.js, py.js, fetch_fonts.py + fonts-manifest.json, package.json, requirements.txt, setup.py; unit tests on testenv with skips and known failures.
- page.py (dist build, LF, OCR fixtures through ocrfix.py), smoke.js ported (PYX execFile Python, free ports, SHOT), run.mjs (replaces run.sh/split.py).
- Docs: testing.md, CLAUDE.md, hosting.md note, files.md rows.
- Review fixes F1-F15 (Opus review, decided by the main session): setup order and versioned atomic Chromium copy (tests/.cache/chrome/chromium-<rev>); sparse CID test font (tests/mkcidfont.py) and per-variable gating of .ttc/.otc/CID checks; SHOTS into tests/.cache/shots; emulated forced-dark check (every build) and skipped sections named in the final line; feedback-section ports taken in place, dir90 under the runner's folder, process-tree kill on timeout (exit 124); OCR fixture return-code checks; fonts pinned (Carlito at google/fonts commit 07ace6a, Latin Modern 2.004 from GUST, byte-identical to the earlier files) and fetch_fonts reports all mismatches; run.mjs style; twins.py via fontTools.subset; clipboard caveat removed (Playwright's Chromium has its own).

- Final round G1 to G11: timeout exit 124 and no taskkill after exit; setup.py concurrency, PLAYWRIGHT_BROWSERS_PATH, node py.js; CID checks (identity font, rendered, structural, known only on the pdfium correlation); CID unit check in its own block; docs.

## Triage findings (what the first runs showed)
- One real Folio bug: S-cid-1 (audit, v1.1.4): a CID-keyed OpenType user font with gid != cid draws wrong glyphs in pdfium; the saved codes are right. Its browser check is in known-failures.json.
- Harness/environment, fixed in the harness: Windows has no DejaVu (embedded in the Chrome-printed page); Playwright's Chromium under AppData will not start from Node (copy in tests/.cache/chrome); Chromium 159 honors only light (forced-dark checks probe the build; emulated check covers Folio's side); OS dark mode and touchscreen (feedback preview compares with the test browser); the build is v1.0.0 not 'stage N part X'; the section before the copy/paste check leaves Edit text on (Select tool set first); PYX with stdio ignore returned null.
- Unifont's own sample has gid == cid (all releases 15.0 to 18.0): hence mkcidfont.py.

## Next step
All review fixes (F1 to F15 and G1 to G11) are done; final counts: unit 262, server 29, browser 359 plus 1 known in about 280 s. Open: OCR fixture regeneration needs tesseract. The main session does the merge preparation (FOLIO_BUILD, root folio.html, roadmap line, audit ticks S-infra-35, 36, 37, 39, deleting this note).

## Gotchas
- Use python, not python3. Node v24, npm 11.
- Tools live in the MAIN checkout: tests/.venv and tests/.cache (fonts/, chrome/chromium-<rev>/, shots/); node_modules is per worktree (playwright 1.65.2, pdfjs-dist 5.7.284, pdf-lib 1.17.1).
- Playwright's Chromium under AppData/Local/ms-playwright will not start from Node (SxS error, spawn UNKNOWN); the copy made by setup.py does. The headless shell works as is.
- This machine's OS is in dark mode and has a touchscreen; Playwright's Chromium keeps its own clipboard (the real one is never touched).
- Bash-tool heredocs mangle backslashes (n, b, U ...) inside Python source: use chr(92) or chr(10), or the Write tool; check regexes written that way (a stray backspace character is easy to miss).
- Never commit dist/, node_modules/, tests/.venv/, tests/.cache/, smoke-dbg.js or other scratch, screenshots. Do not touch server/feedback.js or the v1.1.2 block of tests/server/test.js (chore/deploy-git owns them; it keeps my port variables).
- winget tesseract: 'No applicable installer found' with --scope user: skipped as instructed.
