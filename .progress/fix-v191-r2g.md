# fix/v191-r2g: group G (forms and Fill & Sign), fix round 2
Goal: G1-G7 of rv191_fixes_r2.md.
- [x] G1 Tab stops propagation, focusFree false in fill fields (fillsign.js, forms.js, objects.js)
- [x] G2 hasFillable page check
- [x] G3 Sigs.shrink re-reads list
- [x] G4 fillable===false in U1 zerow/signed and G4 longsigned rows
- [x] G5 Organize row scoped to #org, plus Tab-from-thumbnail check
- [x] G6 boot row reloads and waits
- [x] G7 too-large toast row
Section: "v1.9.1 fix round 2, group G" in smoke.js; fixtures tests/browser/mk_r2g.py.
Next: run section alone, see rows fail without fix, full runs.
