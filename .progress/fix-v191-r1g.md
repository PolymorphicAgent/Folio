# fix/v191-r1g: v1.9.1 fix round 1, group G (forms and Fill & Sign)

Goal: G1 to G6 of the Decisions file (helpers/rv191_fixes_r1.md, "Group G").

- [x] G1 Tab at either end: Fields.next and FormFill.next return true/false; keydown handlers prevent only on true; the text editors' Tab at an end ends the edit and keepFocus(el) (fillsign.js) puts focus on the field's element (temporary tabindex -1)
- [x] G2 FormTake.take renames when a field object of that name exists (sameName)
- [x] G3 ObjTypes.field.paint: ffAccess only for the main page view, else tabindex/role/aria removed
- [x] G4 hasFillable(src,fo) from getFieldObjects, signatures via page FieldModel only without /ByteRange, cached in src.fillable after a completed check; Document panel's Forms row added when the check finishes (view2.js)
- [x] G5 Sigs.shrink() once at boot (2 s timer); Sigs.add's storage toast
- [x] G6 U1 rows wait for toast / for src.fillable
- Rows: tests/browser/smoke.js section "v1.9.1 fix round 1, group G" (before group C's anchor), maker tests/browser/mk_r1g.py.

## Done
Failing-first seen (old src: G1, G2, G3, G4 signed and hybrid rows fail, G5 crashes on Sigs.shrink). Unit 1237, server 64, part 1 640, part 2 935, part 3 596 + the Sigs storage row, changed in place to the new toast (rerun part 3 after).
Public files by hand: 02 fillable, row Fillable fields; 05 XFA row, nothing fillable; 16 and 17 not fillable, no Forms row, no fill toast.

## Next
Nothing; part 3 rerun for the changed storage-toast row.

## Gotchas
- Chrome's canvas PNGs are large: the G5 row's test signature is 60 black strokes (a dense scribble stays over the cap after the 800 px copy).
- Negative U1 rows wait for `src.fillable!=null` (set by hasFillable when its check completes).

## Doc lines
- status.md (Forms row): the fill toast and the Document panel's Forms row come from the field objects, with no page limit; "Fillable fields" when something can be filled (a hybrid form too), "XFA form (not supported)" only with nothing to fill, no row when the only field is a signed signature; a signature field counts only in a file with no /ByteRange.
- status.md (Fill & Sign / keyboard): Tab at the first or last field leaves the field layer (browser's own Tab goes on) for check boxes, radio buttons, signature fields and text editors; field objects drawn in thumbnails and the Organize grid aren't tab stops.
- decisions.md: taking a PDF field whose name one of your field objects has renames the taken one (as for a live field of another source); kept signatures over the 400,000-character cap are re-encoded once at boot; a failing Prefs.set gives its own toast ("This device’s storage for Folio is full, so the signature wasn’t kept.").
- testing.md: the U1 toast rows wait for the toast (positive) or for the check to finish, src.fillable (negative).
