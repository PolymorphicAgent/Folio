# Progress: v1.1.0 The test suites run on Windows (chore/tests-windows)

Branch `chore/tests-windows`, worktree `.worktrees/chore-tests-windows`. The plan is this version's section of docs/roadmap.md (copied below as the checklist); CLAUDE.md's rules apply.

## Goal
the unit, server and browser suites run on this machine as they did in the claude.ai container, one command each, the browser suite in a single run, and two lanes can run them at once.

## Checklist (from docs/roadmap.md)
**Goal:** the unit, server and browser suites run on this machine as they did in the claude.ai container, one command each, the browser suite in a single run, and two lanes can run them at once.

Setup (the installs the user approved):
- [ ] `tests/package.json`, private, exact versions: playwright (pinned to what installs), pdfjs-dist 5.x (the newest 5.x whose `web/pdf_viewer.css` page.py can read), pdf-lib 1.17.1. `npx playwright install chromium` fetches the headless shell and the full Chromium the forced-dark section launches.
- [ ] `tests/requirements.txt` (Pillow, reportlab, pikepdf, pypdfium2 below 5 for the 4.x API the tests use, fonttools) in `tests/.venv`.
- [ ] `tests/fetch_fonts.py` (standard library only): DejaVu 2.37, Carlito, Latin Modern OTF and GNU Unifont's sample OTF into `tests/.cache/fonts` (ignored), from a manifest of URL, sha256 and licence; checksums recorded on the first fetch, then enforced. Check that the Unifont build is a CID-keyed CFF whose glyph ids differ from its CIDs, as the tests need. Caladea isn't fetched: only tools/twins.py uses it, to rebuild the bundled twins, which nothing before v2.0.0 does.
- [ ] `tests/testenv.py` and environment variables (`FOLIO_PY`, `FOLIO_FONTS`, `FOLIO_PDFJS_DIR`, `FOLIO_PORT`, `FOLIO_TIMEOUT`) shared by the runners. The virtual environment and the fonts are found in the main checkout by default (through `git rev-parse --git-common-dir`).
- [ ] `npm run setup`: `npm ci` in tests/ (quick, from npm's cache), then the virtual environment and the fonts if the main checkout lacks them. A new worktree runs it once; Playwright's browsers are installed once per user.
- [ ] Tesseract through winget, once: `page.py --regen-ocr` writes `tests/browser/fixtures/scan.png` and `ocr-scan.json`, which are committed; normal runs read them, so the tests no longer need tesseract.

Changes:
- [ ] run_unit_tests.py takes its fonts from testenv; a check whose font is missing skips with a message instead of aborting the harness (S-infra-35).
- [ ] `tests/browser/run.mjs` replaces run.sh: a temporary folder, page.py, an in-process static server with explicit MIME types, smoke.js with a timeout (default 1200 s), cleanup even after a failure (S-infra-37), and `FOLIO_PART=1|2|3` cut in memory for quick loops. split.py and the `run[0-9].js` ignore entry go.
- [ ] **Ports:** one helper hands out free ports (or takes `FOLIO_PORT`): the static server, the feedback service, its panel and the ntfy stand-in in smoke.js (8765 to 8768 today, behind 46 hard-coded addresses, with the allowed origins and the sample strings derived from them), and the three servers tests/server/test.js starts (18766 to 18768). So two lanes run the suites at once without colliding.
- [ ] smoke.js loads playwright and pdf-lib from `tests/node_modules`; one helper runs Python with `execFileSync(PY, args)` at the 27 call sites that built POSIX shell strings (S-infra-36), with `PYTHONUTF8=1`; screenshots only with `SHOTS`, into `SHOTS_DIR` or the temporary folder (S-infra-39).
- [ ] page.py builds from `dist/folio.html`, takes PDF.js from `FOLIO_PDFJS_DIR` or tests/node_modules, writes LF, and finds fonts through testenv. tools/twins.py reads `FOLIO_FONTS`.
- [ ] The server suite's one Windows failure: its path check uses `path.resolve`.
- [ ] **Known failures:** `tests/known-failures.json` maps a check's name to an audit ID. Both runners report those checks as known instead of failing, and fail when a listed check starts passing, so the list can't go stale; the fix versions remove entries as they fix them.
- [ ] npm scripts: `npm test` (all three), `npm run unit`, `server`, `browser`, `fonts`, `setup`.
- [ ] The first full run triages version drift (pdfjs-dist, pikepdf, pypdfium2, Chromium): a check that fails for harness reasons gets a harness fix; a real Folio bug goes into the audit, for v1.1.3 to v1.1.5, and into the known failures.
- [ ] Docs: testing.md rewritten for Windows (setup, commands, timings, worktrees and lanes, the quirks that still hold); CLAUDE.md's test commands and Windows status; hosting.md's container section becomes a note.

**Done when:** the unit checks (262) pass with the fonts fetched and skip cleanly without them; the server suite (29) passes; the browser suite's 354 checks pass in one background run; each suite with no failures except those listed in known-failures.json, each with its audit ID; and the browser suite's time is recorded.

## Done
- Branch opened from main (v1.0.0) by the main session.

## Next step
Read the roadmap section, CLAUDE.md, docs/testing.md and the files it touches; then start on the first unchecked item.

## Gotchas
- `python`, not `python3` (python3 is the Microsoft Store stub). Node v24.21.0, npm 11.19.0, winget 1.29 are installed.
- Approved installs only: npm packages in tests/ (playwright, pdfjs-dist 5.x, pdf-lib 1.17.1) plus `npx playwright install chromium`; a venv with Pillow, reportlab, pikepdf, pypdfium2 (<5), fonttools; the fonts DejaVu 2.37, Carlito, Latin Modern, GNU Unifont sample; tesseract through winget once. Nothing else (not Caladea, not pdfjs-dist 3, not Firefox/WebKit: those wait for the user's yes).
- The shared tools live in the MAIN checkout (C:/Users/peter/Documents/Folio/tests/.venv and tests/.cache, found through `git rev-parse --git-common-dir`); node_modules goes in this worktree's tests/. .git/info/exclude already ignores tests/.venv/, tests/.cache/ and .worktrees/ locally; add tests/.venv/, tests/.cache/ and tests/node_modules (already covered by node_modules/) to .gitignore on this branch.
- Do the server-test port change early: another lane (chore/deploy-git) runs tests/server/test.js on its fixed ports 18766-18768 meanwhile. Leave the rest of tests/server/test.js to that lane (it adds checks there).
- winget may need elevation for tesseract: try `--scope user` first; if it still prompts or fails, skip the OCR fixture regeneration, note it here, and carry on.
- The browser suite takes several minutes: run it in the background, with FOLIO_PART for quick loops.
- Never commit dist/, node_modules/, tests/.venv/, tests/.cache/, screenshots or scratch files.
