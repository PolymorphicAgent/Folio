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

## Done
All items committed. Rows fail without fix (G1 x5, G2, G3 seen failing at 28e94ec src). Runs: unit ok, server 64/0, part 3 671/1 (T1 text row, passes alone: load), part 1 640/0, part 2 935/0.
## Doc lines
- status.md/decisions.md: Tab past the first/last field always leaves the field layer (selection untouched); Delete, arrows, Ctrl+D/A, Tab binding don't act on a selection while a fill field has focus (focusFree false in .pf/.ob-field).
- hasFillable ignores widgets whose page isn't in the document; Sigs.shrink re-reads the list before writing, so a signature added meanwhile stays.
- testing.md: group G r2 section (mk_r2g.py); round 1 G3/G4/G5 and U1 rows tightened.
