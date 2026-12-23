# fix/v191-r6g: v1.9.1 fix round 6, group G (forms and Fill & Sign)

Goal: G1 (forms.2, docs.5). Tab cycles the selection only while the page itself (body or #desk) has the focus.

- [x] G1: src/objects.js Tab binding (the reviewer's broader line, as decided)
- [x] G1: browser section "v1.9.1 fix round 6, group G" (variables v99g, before "review round 1, group C"): 3 rows and a guard
- [x] rows seen failing with round 5's line (`closest('#selo')`): the 3 rows fail, the guard passes
- [x] unit 1276/0, server 64/0, FOLIO_PART=3 785/0, FOLIO_PART=1 640/0 (PDF.js mode 3)

Next: nothing left.

Gotchas: test shape objects are {type:'shape',shape:'rect'}. No rows in smoke.js expected cycling with another control focused.

## Doc lines for the docs group
- docs/status.md line 11: "on a button of the selection's floating bar, Tab goes on along the bar ..." becomes: Tab cycles the selection only while the page itself has the focus; on any other control, such as a page link or a button of the selection's floating bar, Tab is the browser's (so past the last field, with its new signature selected, Tab goes on to any links after it and then along the bar into the Inspector, and Shift+Tab goes back).
- docs/decisions.md line 150: "While a control of the selection's floating bar has the focus ..., Tab is the browser's ...; elsewhere it still cycles the selection (r5 G2)" becomes: Tab cycles the selection only while the page itself (the page area or nothing) has the focus, as after a mouse click on an object; on any other control, such as a page link or the selection's bar, it is the browser's (r5 G2, r6 G1).
- docs/extending.md line 59: replace the "While a control of the selection's floating bar (inside `#selo`) ... still cycles the selection." sentence with: The binding cycles the selection only while the focus is on `body` or `#desk`; on any other focused element (page links in `.ly-links`, buttons of `#selo`, ...) Tab is the browser's.
- docs/testing.md: v1.9.1, fix round 6, section 'v1.9.1 fix round 6, group G' (variables v99g, part 3, after round 5's group G): a mailto link after the last signature field (Tab and Shift+Tab pass it), one before the first field (Shift+Tab leaves it), and the mouse-selection guard. Files made in the section with reportlab and pikepdf.
