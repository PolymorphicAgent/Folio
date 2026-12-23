# v1.9.1 fix round 3, group T (text): progress

Goal: fix T1-T5 from helpers/rv191_fixes_r3.md (third re-review), branch fix/v191-r3t from ec9759e.

- [x] T1 in-place undo sets S.orig (S.fromPdf is false on that path: rebuilt requires !opt.fromPdf, so no S.kept flag; streams.js untouched)
- [x] T2 Esc during an autosave write marks dirty again (Lib.busy)
- [x] T3 window capture pointerdown clears TextEdit.pending; then() also needs !Drag.cur
- [x] T4 round 2's T4 row: Sel.clear, hit check and tx-edit opened in the ok, comment; the redundant markDirty removed (the rebuild marks dirty itself). Sel.clear before the presses in round 2's T1 rows.
- [x] T5 autosave off in round 1's T1 press row and round 2's T2 row, put back

Seen failing first: with ec9759e's src/text.js the four new fix rows fail (T1 turned, T1 old, T2, T3 drag); the T3 slow-model control passes both ways, as meant.
T5: with a 2.5 s wait before Esc (scratch copy), both rows fail without the setAuto(false) and pass with it.

Unit 1257/0, server 64/0. Next: browser parts 3, 1 and 2 (running), then report.

Gotcha: the T3 row drags with Ctrl held (snapping moved x otherwise).

Check (second agent): T1-T5 proven failing on old code. Added a T3 row for a plain click elsewhere (the drag row alone passes without the pointerdown listener, !Drag.cur covering it); it fails without the listener. All three browser parts passed before that row was added.

## Doc lines for the docs group
- docs/notes/text-and-fonts.md (where the in-place undo of an unchanged kept-edit session and the pending start are described): done()'s in-place branch also sets S.orig to the restored object, so streams.js's TextEdit.done wrapper takes its "nothing changed" exit and leaves inl, inlS and inlA alone (a turned edit is not written back into its line unrotated). A library save being written when Esc comes (Lib.busy) counts as one that ran: the document is marked dirty and saved again. A start waiting for the page's text model is cancelled by any later press (window capture pointerdown), a tool change or Escape, and doesn't open while a drag is under way.
- docs/testing.md: new browser section "v1.9.1 fix round 3, group T" (variables v95t; 6 rows, the last a control); round 2's T4 row clears the selection and checks its hit; round 1's T1 press row and round 2's T2 row run with autosave off.
