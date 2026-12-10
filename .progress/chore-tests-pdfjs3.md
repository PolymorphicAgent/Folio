# chore/tests-pdfjs3 (v1.1.1): the browser suite also runs on the real PDF.js 3.11

Goal: docs/roadmap.md's v1.1.1 section. Production loads PDF.js 3.11.174 from cdnjs. Until now the browser suite has run
on a PDF.js 5 stand-in, so only the user's own testing covered the real build. Done when the suite passes in both modes.

The user approved this version's downloads on 2026-12-09 ("Download approved."), after having been asked: "Download
pdfjs-dist 3.11.174 and Playwright's Firefox and WebKit for v1.1.1?"

Main-session decisions (where they leave room, choose the simplest thing and write it here):
- N1 Downloads, and nothing else:
  - `npm install --save-dev pdfjs-dist-3@npm:pdfjs-dist@3.11.174` in tests/ (package.json and package-lock.json);
  - `npx playwright install firefox webkit`, with the pinned Playwright;
  - one fetch each of https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js and .../pdf.worker.min.js into
    a scratch folder (never committed), for the byte comparison.
  Record the two files' SHA-256 in docs/testing.md, and add a check that the npm copies hash the same, so the comparison
  is rerun offline every time.
- N2 `FOLIO_PDFJS=3` becomes the default once mode 3 passes. page.py keeps Folio's own loader and points the cdnjs
  addresses at the local 3.11 copy, from the same origin, so the real worker runs. `FOLIO_PDFJS=5` keeps today's stand-in.
- N3 Checks become mode-aware only where the builds differ for the harness alone (the text layer's DOM, annotationStorage
  with noView or hidden, operator-list shapes). Each such branch gets a comment naming the difference.
- N4 A difference that is a real Folio bug under 3.11 is fixed here if it is small (about 30 lines or fewer, with a check
  that fails without it). Otherwise it becomes a new item in docs/audit-2026-12.md (an ID like S-pdfjs3-1, with cause and
  fix sketch) and a tests/known-failures.json entry for its check.
- N5 `FOLIO_BROWSER=firefox|webkit` gives a first run of the sections that aren't Chromium-specific, in mode 3. It is
  recorded in testing.md (what passes, what fails and why, in brief). It is not a gate: failures are listed, not fixed,
  unless a fix is trivial.
- N6 New worktrees get it all from `npm run setup`: the npm alias through npm ci, and firefox and webkit in its
  Playwright install, since they are approved and cached after the first time.
- v1.3.2 (fix/checkpoint-1) runs at the same time in .worktrees/fix-checkpoint-1. It adds a canvas gate for Chrome's
  PDF ink that must work on 3.11. Don't touch its files; whichever version merges second merges main in first.

## Step 1: the real PDF.js 3.11 mode

- [x] T1 The npm alias, the recorded hashes and the offline hash check (N1).
- [x] T2 The `FOLIO_PDFJS` switch: page.py, and wherever the stand-in is wired (run.mjs, testenv.*). The worker loads
  from the same origin. The mode is printed at the start of a run.
- [x] T3 Mode-aware checks (N3): a full `FOLIO_PDFJS=3` run passes, and `FOLIO_PDFJS=5` still passes.
- [x] T4 Real 3.11 differences in Folio (N4): fixed, or added to the audit and known failures.

## Step 2: Firefox and WebKit

- [x] T5 `npx playwright install firefox webkit`, the `FOLIO_BROWSER` switch, and a first run of the sections that aren't
  Chromium-specific. Results go in docs/testing.md (N5).

## Step 3: setup and docs

- [x] T6 `npm run setup` installs everything for a new worktree (N6). Docs:
  - testing.md: the modes, the hashes, the browsers;
  - CLAUDE.md's Tests bullets: the real PDF.js 3.11 is covered by the suite in mode 3, which is the default; Firefox and
    WebKit have had a first run; touch, Safari and real devices are still the user's;
  - decisions.md's Testing bullet;
  - roadmap.md: from here on a merge needs the browser suite in mode 3, and checkpoints and the final review run both
    modes.

## Done

- T1: `pdfjs-dist-3` (exact 3.11.174, devDependency, lockfile updated). `tests/pdfjs3-hashes.json` holds the SHA-256 of the cdnjs
  `pdf.min.js` (5b5799e6...6946) and `pdf.worker.min.js` (feabdf30...b8527b); the fetched files and the npm copies were identical.
  page.py checks the npm copies against the file on every mode-3 run (the comparison, rerun offline) and exits on a mismatch.
- T2: `FOLIO_PDFJS=3|5` (testenv.py/.js; default now 3, since mode 3 passes). Mode 3: page.py copies the two npm files into the
  test folder and rewrites the two cdnjs addresses in the built page to `./pdf.min.js` / `./pdf.worker.min.js` (same origin, real
  worker). Mode 5 keeps the stand-in unchanged. The mode is printed first ("PDF.js mode: 3 (the real 3.11.174 build)").
- T3: a full run passes in both modes: 439 + 403 + 144 (parts 1, 2, 3), 0 failures each, in mode 3 and in mode 5. Mode-aware spots
  (smoke.js `PDFJS3`, each with a comment):
  - badflate.pdf (cut-short deflate): 3.11 rejects the stream ("Bad encoding in flate stream"), so the page has no text model; the
    check expects `BFpre===null` in mode 3 and the secret text before the save in mode 5. The saved file is checked the same.
  - v1.2.3 "upper half stays put": under 3.11 the ink's lightest anti-aliased pixels (at most 16 levels) change when the live stroke
    path is added though the SVG geometry doesn't, centroid shift 0.09 px: the limit is 0.12 px in mode 3 (0.05 in mode 5; the
    20-level pixel limit is the same). Not a Folio bug visible in geometry; if the user sees a shimmer while joining strokes, look here.
  - path fonts check: 3.11 draws no glyphs for a non-embedded font (tight.pdf's Helvetica) with disableFontFace unless it reads its
    standard font data and not the system font; page.py (mode 3 only) wraps `pdfjsLib.getDocument` so that, only with the test flag
    `window.__folioPathFonts`, it passes `standardFontDataUrl` (the npm `standard_fonts`, copied into the test folder) and
    `useSystemFonts:false`. Production passes neither and draws such fonts with the system's.
- T4: no Folio source change was needed. The three differences above are harness differences; nothing for the audit or known failures.
- Step 1 check: the hash check was proven to fail (a tampered copy exits with the mismatch). Added a smoke check that the page really runs
  pdfjsLib 3.11.174 with its own worker file in mode 3 (5.x in mode 5); part 1 passes 440/0 in mode 3.

- T5: done. setup.py's browser_copy runs (idempotent, firefox copy exists). Firefox 907/30 (all parts), WebKit part 1 362/0, part 2 386/4, part 3 50/5
  with FOLIO_SKIP="Stage 7" (WebKit's Windows build can't store a Blob in IndexedDB) and FOLIO_SKIP="Eraser" (a hang). Written in docs/testing.md
  ("Firefox and WebKit"); some Firefox failure causes are listed there as not looked into. Added FOLIO_SKIP to run.mjs. testing.md's Setup bullet still
  says chromium only: T6 updates it.
- T5 check: FOLIO_SKIP of the last section left an unclosed block (syntax error in the wrapped script); fixed in run.mjs, checked by generating the wrapped script with a skipped last section and with Eraser, node --check on both; Chromium part 3 144/0.

- T6: done. `npm run setup` = npm ci (brings pdfjs-dist-3) + `playwright install chromium firefox webkit` + setup.py (which copies Chromium and Firefox); setup.py ran clean. Docs: testing.md (Setup, env vars, new 'PDF.js modes' section, stale lines), CLAUDE.md Tests/Setup/checkpoint bullets, decisions.md Testing bullet, roadmap v1.1.1 line. Merge prep (FOLIO_BUILD, root folio.html, History line) left for the main session.

## Gotchas found
- The part runs (FOLIO_PART=1|2|3) can run side by side; timings: about 220 s, 400 s, 200 s.

## Paused (2026-12-09, 17:40)

The main session stopped the lane during step 2's build (T5) so the user could shut the machine down for a RAM upgrade:
- Committed before the stop: 2161487, the `FOLIO_BROWSER` switch in run.mjs, smoke.js and testenv.js (WIP).
- Uncommitted at the stop and committed with this note: tests/setup.py's Chromium copy became
  `browser_copy(name, folder, cache_name)` and also copies Firefox. It compiles; it hasn't been run or checked.
- Firefox's first run had finished (all three parts in mode 3): 907 passed, 30 failed, forced dark skipped (log
  chore-tests-pdfjs3-firefox-all.log). The results aren't in testing.md yet.
- WebKit: part 2 ran (386 passed, 4 failed); parts 1 and 3 ran into the time limit. A full run
  (chore-tests-pdfjs3-webkit-all.log) had just started and was stopped, so it runs again.
- If the logs are gone after the restart, rerun the runs; the counts above are what they said.

## Wrap-up (2026-12-09, after the restart)

- [x] Unit 466/0, server 64/0, browser mode 3 985/0 (default), browser mode 5 985/0 (FOLIO_PDFJS=5); no known failures.
- [x] Docs checked against the code; docs/status.md's file-comments line no longer says the harness only runs PDF.js 5.

## Next step

Opus review (main session).

## Gotchas

- In page.evaluate code use plain DOM, never Playwright-only selectors.
- Name log files with the prefix chore-tests-pdfjs3- in your own scratch folder, and take counts from your own run: the
  other lane runs suites at the same time.
- T6 check: docs, package.json and setup.py match the code (testenv, page.py, hashes file, Firefox copy path); setup.py docstring named the wrong folder for the Firefox copy, fixed. No src/ change, so no check to break.
