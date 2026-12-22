# fix/v191-r1r: v1.9.1 fix round 1, group R (redaction)

**Goal:** R1 to R6 of the main session's Decisions (helpers/rv191_fixes_r1.md, "Group R"). Made from chore/final-review at 7850cfb.

## Checklist
- [x] R1 widen along the line (streams.js: widen(recs) before the splice loop; csText items carry gw and em)
- [x] R2 lb on marks (redFromQuads, redLines, redox copy)
- [x] R3 csRunEm (pure) used by unknownBox
- [x] R4 rasterCap (pure), used by rasterScale
- [x] R5 csOps: bad where PDF.js ends an unfiltered inline image earlier
- [x] R6 row through the real Find path (reversed letters: PDF.js gives a right-to-left line in logical order)
- [ ] failing-first checks, runs (unit, server, parts), file 09 by hand (check.mjs R1)

## Where
Browser rows: one section "v1.9.1 fix round 1, group R" before the Page clipboard anchor in tests/browser/smoke.js, fixtures from tests/browser/mk_r1r.py. Unit cases next to the csOps ones in tests/run_unit_tests.py. Scratch smoke file tests/browser/_v191-r1r.js is never committed (regenerate: see the task text).

## Doc lines for the docs group
(filled in at the end)
