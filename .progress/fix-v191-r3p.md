# v1.9.1 fix round 3, group P (fix/v191-r3p, from ec9759e)

Goal: P1 (protection-writer.n5) and P2 (protection-writer.n6) from helpers/rv191_fixes_r3.md, section Group P.

- [ ] P1 Document info's signature row after Download ran the check (view2.js DocPanel.update)
- [ ] P2 a duplicate of the base's page keeps its position label (save.js pageLabels)
- [ ] rows seen failing without the fix
- [ ] unit, server, FOLIO_PART=3

Done: code and smoke.js section (before the "After stage 7 part 6b" anchor) written; both confirmed as defects by reading the code.
Next: run the section alone (scratch tests/browser/_v191-r3p.js, never committed).
