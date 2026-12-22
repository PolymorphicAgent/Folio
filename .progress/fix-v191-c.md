# fix/v191-c: objects, images and field names (v1.9.1 wave 1, group C)

Goal: fix C1..C7 of helpers/rv191_fixes.md. Files: objects.js, objpanel.js, imgtools.js, formedit.js, formsave.js, smoke.js (one section), run_unit_tests.py.

- [x] C1 pasteObjs re-adds Clip.assets for every paste
- [x] C2 Drag.move crossing uses offset from pressed point at base positions
- [x] C3 focusFree ignores .cm-pop
- [x] C4 addObjs renews reply ids
- [x] C5 natSize: SVG assets (note 'Converted from SVG') use their dpi as is
- [x] C6 Width/Height setters ignore <=0
- [x] C7 clipIn renames clashing field names; FormTake.take renames when another source's live field has the name; newFields safety net
- [x] browser section (tests/browser/smoke.js, v9c rows; all fail at e4e2cd0)
- [ ] runs: FOLIO_PART=3 etc.

Next: done; part 2 timed out after the forced-dark section (see result).

Independent check: every row fails without its fix (C4 shown alone, since C3 reverted breaks its setup); FOLIO_PART=2 935 passed, FOLIO_PART=3 417 passed, unit ok.
