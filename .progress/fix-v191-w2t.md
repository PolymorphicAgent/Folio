# fix/v191-w2t: v1.9.1 wave 2, group T (the suite in Firefox and WebKit)

Goal: make the Firefox and WebKit runs mean something (harness changes in tests/browser/smoke.js and run.mjs only; no src/, no docs/).
Items T1 to T16 are the numbered list of the Decisions file's "Group T".

## Checklist
- [x] T1 Firefox cancel on file inputs (head, init script)
- [x] T2 feedback rows: browser name and system from the page's user agent
- [x] T3 drags ending outside the window clamped (inVp helper)
- [x] T4 v1.2.3 stroke box from getBBox + getScreenCTM
- [x] T5 Link rubber band: real pointerId
- [x] T6 golden streams: Tf/Tm rounded to 2 decimals off Chromium
- [x] T7 flag picture: expectation from what the engine draws
- [x] T8 scrollbar-width thin on Chromium only
- [x] T9 Measure rows: whole-pixel presses, expected values read back
- [x] T10 paste events with clipboardData in every engine; F1-1 skipped off Chromium
- [x] T11 WebKit pasteboard: setData/getData shim (K7)
- [x] T12 WebKit default skip list in run.mjs; RR3 and CE16 blocks skipped on WebKit with named skips
- [x] T13 helpers of skipped sections (e35, e42): standalone fallback pages for the two dependent sections
- [x] T14 Font matching: Don't save answered while closing; apRel waits for the result to settle
- [x] T15 focus after click: Download accepted off Chromium
- [x] T16 picture glyph rows: 1.5 px overlap on WebKit; bracket rows skipped on WebKit

## Status
All edits made; runs pending (see below).
