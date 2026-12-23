# fix/v191-r2o: group O (text recognition), v1.9.1 fix round 2

Goal: O1 (Worker wrap restores on first construction), O2 (start(l,mine)), O3 (page-timed Stop row).

- [x] O1 W1 restores first  - [x] O2 mine captured in Ocr.worker  - [x] O3 row timed in page
- Rows: section "v1.9.1 fix round 2, group O" before the Page clipboard step 4 anchor; O6 row changed in place.

Docs lines: notes/ocr.md: the Worker wrap lasts one construction (W1 restores itself on its first call); a start's ownership of the stored data (`mine`) is decided when the start is created.
