# fix/v191-r3g: v1.9.1 fix round 3, group G (forms and Fill & Sign)

Goal: rv191_fixes_r3.md, section Group G. Owns src/objects.js Sel.set, the G3 thumbnail rows (in round 1's group G section), a new smoke section.

- [x] G1 (forms.10): Sel.set hands the focus to #desk on a new selection while .pf/.ob-field holds it (not while typing). Section "v1.9.1 fix round 3, group G", 8 rows (fixtures made inline, variables v95g).
- [x] G2 (tests.12): objsChanged repaint in Fill & Sign before the G3 rows' c1 and c3; the Tab row also requires a thumbnail field.

Failing first: with ec9759e's objects.js, the 4 signature-field rows and the Ctrl+V row fail (the two set-up rows and the same-selection guard pass, as they should).
With forms.js's thumbnail branch reverted, all 3 G3 rows fail; restored, they pass.

Runs: unit 1257, server 64, part 1 640/0, part 2 936/0, part 3 711/1 (the one failure is round 2's T4 row, known at ec9759e, group T's).

Next: nothing; done.

## Doc lines for the docs group
- extending.md or model.md (Selection): Sel.set hands the focus to the page (#desk) when a new selection appears while a fill field (.pf, .ob-field) has the focus and nothing is being typed, so arrows and Delete act on a signature placed from the keyboard or a paste. Re-setting the same selection leaves the focus.
- testing.md: smoke.js section "v1.9.1 fix round 3, group G" (fixture made inline with reportlab and pikepdf: a text field, a check box, a /Sig widget, three pages); round 1's G3 rows (group G section) now repaint the thumbnail in Fill & Sign before checking it.
