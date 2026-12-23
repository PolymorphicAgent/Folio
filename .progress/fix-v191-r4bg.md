# fix/v191-r4bg: v1.9.1 fix round 4b, group G (G2)

Goal: after signing a field through the saved-signature picker from the keyboard, Tab / Shift+Tab go on from the field
(helpers/rv191_fixes_r4b.md, Group G). Owns src/fillsign.js Sign.intoField and the group G smoke section.

- [x] confirm: picker buttons call Pop.close() (removes the focused button) before pick, so go() runs with focus on body
- [x] fix in Sign.intoField's go (as the Decision says)
- [x] browser section "fix round 4b, group G": 9 rows. The 8 keyboard rows fail with 4801702's fillsign.js (focus ends on
      BODY). The 9th (another field focused while the signature loads, timed by holding back crypto.subtle.digest) is a
      guard: it passes without the fix by nature, and fails when the "focus is on the body" condition is removed.
- [x] unit 1271 / 0, server 64 / 0, FOLIO_PART=2 936 / 0, FOLIO_PART=3 759 / 0 (mode 3)

Done; nothing left. No UI text changed.

Gotcha (not changed, outside the Decision): picker > New signature > Cancel or Esc leaves the focus on the page body
(the picker is already gone, so the dialog has no return address).

## Doc lines for the docs group
- testing.md (browser coverage): v1.9.1 fix round 4b, group G: signing a signature field (the PDF's and Folio's own) from
  the keyboard through the picker, with the saved signature and with New signature, then Tab / Shift+Tab go on from the
  field; a field focused while the signature loads keeps the place.
- notes (where round 4's G1 "Tab goes on from the field" is described), or extending.md's focus text: Sign.intoField
  gives the field back the focus before putting the signature when the picker's removed button left it on the page's body,
  so Sel.set's hand-off can remember the field.
- status.md, decisions.md, model.md, files.md: nothing.
