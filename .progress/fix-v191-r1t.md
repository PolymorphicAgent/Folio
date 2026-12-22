# fix/v191-r1t: group T (text), v1.9.1 fix round 1

Goal: T1 to T5 of rv191_fixes_r1.md (helpers folder of the session).

- [x] T1 rebuild moved into TextEdit.start (text.js), unkeepForEdit (edittext.js) returns true / 'load' / false
- [x] T2 vertical-text marker wrapper (edittext.js); U2's row in group U's section changed in place (the toasts)
- [x] T3 apRel floor, T4 closeMany only with autosave off, T5 D5 reads the Saved toast
- [ ] runs: unit, server, scratch section, FOLIO_PART=3, parts 1 and 2

Next: build, scratch run, see rows fail without the fix, full parts.
Docs lines: see bottom (filled at the end).

## Done
All five items fixed and committed. Runs: unit 1237 pass, server 64 pass, parts 1 (640), 2, 3 (591) pass in mode 3. Every new row failed on 7850cfb's text.js and edittext.js (12 of 13 rows; the saved-file row for the double-click also passes there).
Note: the existing U2 row (group U's section) is changed in place to the new toasts.

## Doc lines
- status.md: an edit restyled after it was made (colour, bold, size) makes the whole line the edit, in that style, when it is changed again (text.10). Vertical text: Highlight and Mark text over it make an area highlight or mark and say so; Underline and Strikethrough say they can't.
- decisions.md/notes (text-and-fonts.md, files.md): the kept-line rebuild runs in TextEdit.start (after the lock and already-open checks), loads the text model if needed; an unchanged session reverts (no undo step, dirty as before). unkeepForEdit(p,o,loaded) returns true/'load'/false. Marker wrapper text in files.md and text-and-fonts.md changes to the per-tool toasts.
- testing.md: apRel waits for 700 ms; closeMany answers Don't save only with autosave off; D5 reads the Saved toast.
