# fix/v191-r5g: v1.9.1 fix round 5, group G (forms and Fill & Sign)

Goal: G1, G2, G3 of helpers/rv191_fixes_r5.md. All confirmed as defects and fixed; done.

- [x] G1 (forms.5): Sign.picker's New signature button focuses the anchor (field or tool button) before sigDialog
- [x] G2 (forms.6, tests.n8): the Tab binding leaves Tab to the browser on a control inside #selo
- [x] G3 (forms.n7): removing a saved signature focuses the anchor (none left, picker closed) or the picker's first button
- [x] smoke.js section "v1.9.1 fix round 5, group G" (v98g, before "review round 1, group C"), 9 rows. It adds an 'after' text field
  behind the second signature field, so that "Tab goes on" has a field to go to. Folio's own last-field case uses a page without PDF fields
- [x] seen failing: with 276593e's src, 7 rows fail; the two G2 "outside the fields" rows pass there and fail with keepFocus(el) removed (tests.n8);
  the two "two more Tabs" rows also fail with only the #selo condition removed
- [x] unit 1271, server 64, part 1 640/0, part 2 936/0, part 3 770/0 (mode 3)

No UI text changed, so no screenshots. Nothing left to do.

## Doc lines (docs group)

- testing.md: v1.9.1 fix round 5, group G: one section before "review round 1, group C" (part 3): New signature then Esc or Cancel (second
  signature field, and the toolbar's picker), Tab past a last signature field (the PDF's and Folio's own) and along the selection's bar, removing
  saved signatures from the picker by keyboard.
- extending.md (keys), where the Tab binding is described: Tab on a control of the selection's bar (#selo) is the browser's (it goes along the bar
  and into the Inspector, Shift+Tab back), also after a mouse click on a bar button; elsewhere with a selection it still cycles the selection.
- notes, or wherever the signature picker's focus is described: New signature, and removing the last saved signature, give the field or the
  Signature button the focus; removing one of several keeps it on the picker's first button.
- status.md / decisions.md: nothing needed.
