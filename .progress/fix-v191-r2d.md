# fix/v191-r2d: group D (documents), v1.9.1 fix round 2
Goal: D1 (parked close keeps list focus), D2 (Lib.dup refuses while Lib.gone), D3 (D5 row waits for toast with the download).
- [x] D1 docs.js parked branch; row: D4 row extended in place (keyboard Enter on x, focus in #hdocs)
- [x] D2 Lib.dup returns null with the toast; Docs.duplicate already handles null (`if(nid)`); only caller; row in new section "fix round 2, group D"
- [x] D3 v9d D5 row: toast wait in the Promise.all with download and click
Next: failing-first proof, unit/server, FOLIO_PART=3.
Docs lines: decisions/status: Duplicate while the data was deleted in another tab shows the "deleted in another tab" toast and writes nothing (Restore backup stays explicit). Closing a parked unsaved document from its home-page row keeps the list focus.
