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

## Review round 1 (2026-12-09)

Opus review of 1faa352 (three areas, a Sonnet skeptic per finding): one must-fix and seven should-fix findings (one of
them refuted and kept as a docs fix), plus nits. The findings, the skeptics' verdicts and the main session's decisions
are in rv111_fixes.md in the main session's scratch folder (the fix round's prompt names it). Groups, in order:
A (V1, VN1, V2, V6, V7), B (V5), C (V8, V3, V4, V9, VN3, VN4).

- [x] V1 tests/.npmrc omits optional packages (the alias's native canvas package was fetched and built without approval)
- [x] VN1 page.py says "run npm ci" when pdfjs-dist-3 is missing
- [x] V2 a check that a real background worker runs, in both modes
- [x] V6 F0f declared on its own line, so the wrapped sections see it
- [x] V7 the page.pdf() sections and their nb.pdf readers really skip outside Chromium
- [x] V5 a /Fl fixture both builds read; the cut-short stream recorded as a real 3.11 difference
- [x] V8 Firefox and WebKit rerun; their record rewritten
- [x] V3 decisions.md and roadmap.md: Firefox stays on the user's checklists
- [x] V4 status.md: the file-comment geometry is covered on the real 3.11
- [x] V9 both centroid limits named (0.05 px, 0.12 px in mode 3), and the shimmer hint kept in testing.md
- [x] VN3 files.md
- [x] VN4 testing.md: the hashes, mode-5-only lines

## Done in review round 1, group A

- V1: tests/.npmrc `omit=optional`; `npm ci --dry-run --offline` printed 'remove path2d-polyfill, @napi-rs/canvas-win32-x64-msvc, @napi-rs/canvas' (it would leave them out; canvas itself was never installed here). Lockfile untouched. testing.md's setup bullet says why.
- VN1: page.py exits with 'pdfjs-dist-3 is missing: run npm ci in tests/ (or set FOLIO_PDFJS=5)'.
- V2: smoke check that `pdfWorker().promise` ends with `PDFW._webWorker` (both modes; mode 3 also requires workerSrc './pdf.worker.min.js'). Seen to fail in a scratch page with `window.Worker` made to throw (it prints false; fake worker). testing.md line 19 updated.
- V6: smoke.js's `const F26=...,F0f=...` starts its own line. A scan of smoke.js (script outside the repo) found no other mid-line top-level const or let used by a later section (the other hits were reused or longer names). Wrapped script generated for Firefox: node --check passes and F0f is a var.
- V7: the three page.pdf() blocks (Chrome-printed edit, Post-merge's two) and the checks that edit nb.pdf (Add fonts, Before stage 6) skip with a named entry outside Chromium; Add fonts' other checks open test.pdf there. Banner and smoke.js comment reworded. Chromium: part 1 441/0 (one new check), part 2 403/0, part 3 144/0. Firefox parts 2 and 3: no F0f crash, the skipped list names the blocks. testing.md line 70 reworded; line 76 and the counts are left for V8's rerun (the F0f cascade claim there is wrong, see V6).

- V5: new fixture shortfl.pdf (same stream compressed whole, filter /Fl, saved with stream decoding off; grep confirms /Filter /Fl stays) and a parallel smoke check (text readable before the save; saved file has an image and no secret), no PDFJS3 branch. badflate check kept, mode-aware, comment says it is a real 3.11 difference. Wording fixed in page.py, testing.md (new 'Real 3.11 differences' bullet, line 42), audit S-redact-5 Check line; status.md known gap. Part 2 (where the check lives) 404/0 in modes 3 and 5 (was 403). Not run without the fix: the fix is in streams.js (S-redact-5), and the check asserts an image and no secret text, which a page kept as content fails. While running mode 5 part 1 found group A's V2 check was never right in mode 5 (crashed: pdfWorker not a global there; then _webWorker false with the stand-in): __f now has pdfWorker, and the background-worker requirement is mode 3 only (cause in mode 5 not looked into). Part 1 441/0 in both modes; unit 466/0.

## Wrap-up (2026-12-09, after the restart)

- [x] Unit 466/0, server 64/0, browser mode 3 985/0 (default), browser mode 5 985/0 (FOLIO_PDFJS=5); no known failures.
- [x] Docs checked against the code; docs/status.md's file-comments line no longer says the harness only runs PDF.js 5.

## Review round 2 (2026-12-10)

Opus re-review of fix round 1 (6aac213), two areas (harness; records and docs), a Sonnet skeptic per finding: four should-fix
findings (all confirmed) and three nits, all in tests/ and docs. The findings, the skeptics' verdicts and the main session's
decisions are in rv111_fixes2.md in the main session's scratch folder (the fix round's prompt names it). Groups, in order:
A (W1), B (W2, W3, W4, WN1, WN2, WN3).

- [x] W1 the worker check reads `port instanceof Worker` in both modes (PDF.js 5 keeps `#webWorker` private); docs say what the runs show
- [x] W2 WebKit part 2 rerun skipping only the Eraser's step C (step D never hung); testing.md's WebKit record from that run
- [x] W3 Firefox's v1.2.3 stroke-position clause from the r2 log (grows with zoom, 1.7 to 3.8 px fail; 0.85 px passes)
- [x] W4 Firefox on the roadmap's Checkpoints summary and on Checkpoint 2's and the final checkpoint's lists
- [x] WN1 the shortfl.pdf wording names unreadable.pdf (S-redact-1's check) as the mode-3 coverage it already had
- [x] WN2 Firefox part 3's OCR line from the r2 log, with the Stage 6 part 2 cascade
- [x] WN3 the page.pdf() bullet: Print's two blocks once; a skip is named only when its section gets that far

## Done in review round 2, group A

- W1: smoke check now `pdfWorker().port instanceof Worker` in both modes (mode 3 also the worker address), no escape. Part 1: mode 3 441/0, mode 5 441/0. With Worker made to throw (scratch edit of smoke.js, restored): fails in both modes ([false, worker address]). testing.md line 19 corrected; viewer.js left alone.

## Done in review round 2, group B

- W2: reran WebKit part 2 with FOLIO_SKIP="Stage 7|v1.2.2 step C" (FOLIO_TRACE=1, log chore-tests-pdfjs3-webkit-r3-2.log): 393 passed, 1 failed (AE2 toast Undo check, not in step D, not looked into). Step D ran and passed. testing.md: only step C hangs; part 1 skip was step C. Part 1 not rerun (Eraser matched only step C there).
- W3, WN2, WN3: testing.md's Firefox bullets rewritten from the r2 logs / smoke.js.
- W4: roadmap Checkpoints summary, Checkpoint 2 and final checkpoint lists name Firefox; Checkpoint 1 left as the record.
- WN1: confirmed (mkstack.unreadable, smoke 3187-3199, S-redact-1); audit S-redact-5 Check line and testing.md say unreadable.pdf already covered mode 3.

## Next step

Re-review of fix round 2 (2026-12-10): one docs finding (testing.md's AE2 line misread its log) and a nit (WebKit's part
times), both fixed by the main session. Then (main session): merge main (v1.3.2) in, resolve page.py and status.md,
run all suites in modes 3 and 5, browser check, release prep, merge.

## Gotchas

- In page.evaluate code use plain DOM, never Playwright-only selectors.
- Name log files with the prefix chore-tests-pdfjs3- in your own scratch folder, and take counts from your own run: the
  other lane runs suites at the same time.
- T6 check: docs, package.json and setup.py match the code (testenv, page.py, hashes file, Firefox copy path); setup.py docstring named the wrong folder for the Firefox copy, fixed. No src/ change, so no check to break.

## Done in review round 1, group C

- V8: reran Firefox (parts 1-3: 430/6, 370/10, 114/11) and WebKit with FOLIO_SKIP="Stage 7|Eraser" (363/0, 372/0, 50/5); logs chore-tests-pdfjs3-<browser>-r2-<part>.log. Note: FOLIO_SKIP's separator is |, not a comma. testing.md's section rewritten with the review's causes; the F0f and page.pdf() crashes are gone. New Firefox crash noted: Pen colour dot section.
- V3: decisions.md:15 and roadmap.md:18 reworded: Firefox and Safari stay on the user's checklists (Claude's conservative reading).
- V4: status.md erase-fc line; roadmap CP item notes it is covered.
- V9: both limits (0.05 px, 0.12 px in mode 3) in the check's name, testing.md, drawing.md; the 0.09 px shimmer hint in testing.md.
- VN3: files.md. VN4: testing.md hashes and mode-5-only marks.

## Fix round 1 verification (2026-12-10)

- [x] Groups A, B, C done (V1-V9, VN1, VN3, VN4 ticked above).
- Counts from this run: unit 466/0, server 64/0, browser mode 3 (default) 987/0 (985 plus the V2 and V5 checks), browser mode 5 (FOLIO_PDFJS=5) 987/0; known failures {}.

## Fix round 2 verification (2026-12-10)

- [x] Groups A and B done (W1 to W4, WN1 to WN3 ticked above); docs checked, they match the round's commits.
- Counts from this run: unit 466/0, server 64/0, browser mode 3 (default) 987/0, browser mode 5 (FOLIO_PDFJS=5) 987/0; known failures {}.
