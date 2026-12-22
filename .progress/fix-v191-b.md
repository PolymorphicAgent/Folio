# fix/v191-b: group B (viewer, pages, printing)
Goal: B1-B6 of helpers/rv191_fixes.md.
- [x] B1 link layer rebuilt on goneKey change, gone links skipped (viewer.js)
- [x] B2 deskLeftFor in deskJump and afterOpen (viewer.js, app.js)
- [x] B3 refocus after sidebar Delete (organize.js)
- [x] B4 pager hands focus on (viewer.js updatePager)
- [x] B5 hfPages normalizes dashes (pagetools.js)
- [x] B6 prScale max param; Print and page images use MOBILE budget; Print go catches, urls revoked (print.js, export.js)
Tests: unit cases beside page ranges / print layout; smoke section "v1.9.1 wave 1, group B" before the v1.9.0 feedback.js section.
Next: confirm rows fail without fixes, run FOLIO_PART=1,2,3.
Gotcha: scratch file tests/browser/_v191-b.js is never committed.

Done: all six fixed; unit, part 1, 2, 3 pass (CS8 failed twice only when parts ran side by side; passes alone). Nothing left.
