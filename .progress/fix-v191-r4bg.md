# fix/v191-r4bg: v1.9.1 fix round 4b, group G (G2)

Goal: after signing a field through the saved-signature picker from the keyboard, Tab / Shift+Tab go on from the field
(helpers/rv191_fixes_r4b.md, Group G). Owns src/fillsign.js Sign.intoField and the group G smoke section.

- [x] confirm: picker buttons call Pop.close() (removes the focused button) before pick, so go() runs with focus on body
- [ ] fix in Sign.intoField's go
- [ ] browser section, seen failing without the fix
- [ ] unit, server, FOLIO_PART=3

Next: the fix.
