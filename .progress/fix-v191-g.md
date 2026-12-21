# fix/v191-g: forms, signatures, comments panel, Measure (wave 1, group G)

**Goal:** G1-G10 of helpers/rv191_fixes.md ("Group G"), on branch fix/v191-g from e4e2cd0. Files: src/fillsign.js, forms.js, filecomments.js, comments.js (list only), measure.js, Prefs.set in core.js; tests/browser/smoke.js (one section "v1.9.1 wave 1, group G", before "review round 1, group C"), tests/run_unit_tests.py.

## Checklist (all implemented in one commit; rows in the section)
- [x] G1 Prefs.set returns bool; kept signature copy <=800 px, cap 400000 chars, toast; SavedStamps.add toast
- [x] G2 tabindex/role/name/Space/Enter/Tab for check, radio, sig overlays and Sign-group field objects
- [x] G3 Fields.edit passes 'init' for /^init/i names
- [x] G4 merge only into the same field (Fields.mk, FormFill.mk), text kinds only
- [x] G5 CmList.render wrapper keeps focus in the list
- [x] G6 rows in div role=listitem; headers/empty text role=presentation
- [x] G7 kh returns for isTyping / .menu
- [x] G8 MeasureT.clear() in History.restore wrapper
- [x] G9 status shows Distance hint after calibration (M_HINT)
- [x] G10 Apply with no change returns

## Next step
Run FOLIO_PART=3 (and 1, 2 when in doubt); scratch file tests/browser/_v191-g.js is never committed.

## Gotchas
- Scratch file _v191-g.js: do not commit.
