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

- [ ] T1 The npm alias, the recorded hashes and the offline hash check (N1).
- [ ] T2 The `FOLIO_PDFJS` switch: page.py, and wherever the stand-in is wired (run.mjs, testenv.*). The worker loads
  from the same origin. The mode is printed at the start of a run.
- [ ] T3 Mode-aware checks (N3): a full `FOLIO_PDFJS=3` run passes, and `FOLIO_PDFJS=5` still passes.
- [ ] T4 Real 3.11 differences in Folio (N4): fixed, or added to the audit and known failures.

## Step 2: Firefox and WebKit

- [ ] T5 `npx playwright install firefox webkit`, the `FOLIO_BROWSER` switch, and a first run of the sections that aren't
  Chromium-specific. Results go in docs/testing.md (N5).

## Step 3: setup and docs

- [ ] T6 `npm run setup` installs everything for a new worktree (N6). Docs:
  - testing.md: the modes, the hashes, the browsers;
  - CLAUDE.md's Tests bullets: the real PDF.js 3.11 is covered by the suite in mode 3, which is the default; Firefox and
    WebKit have had a first run; touch, Safari and real devices are still the user's;
  - decisions.md's Testing bullet;
  - roadmap.md: from here on a merge needs the browser suite in mode 3, and checkpoints and the final review run both
    modes.

## Done

(nothing yet)

## Next step

The lane: step 1 (T1 to T4).

## Gotchas

- In page.evaluate code use plain DOM, never Playwright-only selectors.
- Name log files with the prefix chore-tests-pdfjs3- in your own scratch folder, and take counts from your own run: the
  other lane runs suites at the same time.
