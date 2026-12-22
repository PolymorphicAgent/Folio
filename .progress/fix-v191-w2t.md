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
All T edits made. First Firefox/WebKit runs (r1) found residuals, fixed in a second commit:
- T10 residual: Firefox's `new ClipboardEvent('paste',{clipboardData})` gives a fresh EMPTY DataTransfer (truthy), so the `e.clipboardData?e:defineProperty` shim never fired. All 13 synthetic paste events now build the event without clipboardData and always defineProperty (also fixes wave 1's group D D3 crash on Firefox).
- T9 residual: calR whole-pixel drags at 100 % zoom (z = 4/3) gave exactly 72 page units, so "known-length drag is not rounded" could not tell. calR(172.75) gives 72.75 (97 px).
- open26 (Add fonts) predicate `__f.App.pages[0]?.id` (Firefox crash + cascade errs).
- Wave 1 group E2 (download base): waited for `Out.busy` which is false while the gate holds; now waits for `window.__v9e2At` set when the held make reached the gate (Firefox flaked; Chromium same strength).
- Wave 1 group C, C1 (cut image, close, reopen from the library): hangs WebKit (Blob in IndexedDB): skipped on WebKit with a named skip.

## Next
Runs r2: Firefox (all parts, log v191-w2t-firefox-r2-p*.log), WebKit p3 (v191-w2t-wk-p3b.log), then Chromium modes 3 and 5.

## Doc lines for the docs group
(to fill in once runs finish)
