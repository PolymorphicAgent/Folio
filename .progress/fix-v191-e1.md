# fix/v191-e1: v1.9.1 review, wave 1, group E1 (content streams and redaction)

Goal: fix E1a to E1e (see the main session's rv191_fixes.md, section Group E1).

- [x] E1a inline image end: csOps (streams.js) ends AHx/A85 images at their EOD, looks ~10 bytes after EI, sets ops.bad when no EI is confirmed; inPlace treats bad like unreadable (picture where it must remove content, else unchanged)
- [x] E1b streamText returns null for /F or a Predictor > 1 (dict or array entry)
- [x] E1c csDictWithout (pure) + inPlace strips /ActualText, /Alt, /E from every BDC (inline and the page's /Properties copies) on a page with applied marks
- [x] E1d hfDraw skips header/footer lines touching a mark; wmOps skips a text watermark whose rotated box touches a mark
- [x] E1e F3, Shift+F3, Ctrl+G, Ctrl+Shift+G bound with inInput; act only from the Find field or outside text fields
- Tests: unit cases (run_unit_tests.py, before the ink gate block), browser section "v1.9.1 wave 1, group E1" before the Page clipboard section (11 rows; all fail at e4e2cd0)

Gotchas / not done:
- optimize.js's csOps callers (doNames, walk) are group F's file: they do not look at ops.bad. A bad stream there is read as before.
- Other streams.js callers (bareNames, font scans) do not check ops.bad beyond streamText; only inPlace and bareNames' Do names are affected (bareNames: see code).
- Image watermarks under a mark are left alone (decision: text only).
