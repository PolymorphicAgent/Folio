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
All T items committed; runs done (below).

Residuals found by the first runs and fixed:
- T10: Firefox's `new ClipboardEvent('paste',{clipboardData:dt})` gives a fresh EMPTY DataTransfer (truthy, not null), so the first shim never fired. All 13 synthetic paste events now build the event without clipboardData and always defineProperty it (also fixed wave 1's group D D3 crash on Firefox).
- T9: calR's whole-pixel drags at 100 % zoom gave a whole number of page units, so "known-length drag is not rounded" could not tell. calR(172.75), and the row compares with 72 (the step's value) instead of the nearest whole unit (the zoom here is not 4/3: the drag came out 73.06).
- open26 (Add fonts) predicate uses `pages[0]?.id` (Firefox crash plus cascades).
- Wave 1 group E2: waited for `Out.busy`, which is false while the held make waits at its gate; now waits for `window.__v9e2At` (set when the held make reaches the gate). Chromium same strength.
- Wave 1 group C, C1 (cut an image, close, reopen from the library, paste): hangs WebKit (Blob in IndexedDB): named skip on WebKit.
- Wave 1 group H2: library-dependent (crash on `#hdocs .hd-pin`): in run.mjs's WebKit default skip list.
- Wave 1 group F, F4: Enter in the Unlock field needs the permissions key (4.8 s in WebKit under load): waits for the lock box to go (40 s max), prints a timing line.
- The WebKit part 3 hang of r1 (7200 s) was the C1 block (Docs.close waits for the library); the run now takes about 55 min.

## Runs (my worktree, commit before this note)
- Firefox (PDF.js 3): part 1 632 passed / 0 failed; part 2 889 / 0; part 3 523 / 0. Total 2044 / 0. Skips named in each run's last line (Chromium only: page.pdf, forced dark, Local Font Access, clipboard permission, D6).
- WebKit (PDF.js 3): part 1 554 / 0; part 2 882 / 1; part 3 368 / 5. Total 1804 passed / 6 failed. Remaining failures are Folio bugs fixed by group U on the merge, not harness:
  - U8 (W2-48): "edit colours: replacing the first i of a highlighted word" gives #404000 in WebKit (thinBlack runs only for em<12, compares with white).
  - U6 (W3-79): clicking a thumb leaves focus on BODY in WebKit (a thumb is a button): 5 rows of Page clipboard step 2 (sidebar: click a thumb Ctrl+C Ctrl+V; a second Ctrl+V; a Tab or arrow to another thumb; text selected earlier; the same paste with the page stamp).
- Chromium PDF.js 3 (whole): 2095 passed / 0 failed. Chromium PDF.js 5 (whole): 2094 passed / 0 failed (math feedback.js row skipped, mode 3 only).
- Protect timing in WebKit: Out.make with an AES-256 open password on a blank page 145 ms (Chromium 125 ms); Unlock (permissions key of an AES-256 file) took 4.8 s in WebKit under load; the "about 15 s" of the classification was the whole Protect section (library skipped on WebKit now).
- Firefox p2 before the T9 fix: 880/4 then 888/1 then 889/0.

## Doc lines for the docs group
- testing.md, Firefox and WebKit: Firefox now passes every part (2044 checks, 0 failed; Chromium-only checks skip and are named). WebKit: 1804 passed; the 6 failures are U8 and U6 (Folio bugs, expected to pass once group U is merged); WebKit's default skip list in run.mjs: Stage 7, v1.2.2 step C, Math kept for offline use, Page clipboard step 3, After stage 7 part 6b, Post-merge check, wave 1 group H2 (all need the library, which cannot store a Blob in Playwright's Windows WebKit), plus the blocks RR3, CE16 and C1 (named skips) and the bracket rows of the picture glyphs (rects overlap by about 1 px). FOLIO_SKIP=none runs everything (it hangs). A WebKit part 3 takes about 55 minutes.
- testing.md, stand-ins: Firefox gets an init script that stops `cancel` events on file inputs; synthetic paste events set clipboardData with Object.defineProperty on every engine (Firefox's constructor yields an empty DataTransfer); WebKit gets a DataTransfer.setData/getData shim (the copy event's setData never reaches the pasteboard in Playwright's Windows WebKit); Measure drags and Link drags use whole pixels and read the pressed point back.
- known engine facts: a clicked button is not focused in Firefox and WebKit (Download keeps the focus; U6); Firefox's computed scrollbar-width is 'none' for thin (not asserted off Chromium).
