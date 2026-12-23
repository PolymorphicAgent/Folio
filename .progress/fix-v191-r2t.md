# fix/v191-r2t: v1.9.1 fix round 2, group T (text)

Goal: T1 to T6 of rv191_fixes_r2.md.

- [x] T1 in-place undo of an unchanged rebuilt session (unkeepCopy, done()), re-find after done() in the Add text, Text box and Edit text presses and in TextEdit.start
- [x] T2 unkeepAt hands the edit to TextEdit.start through editAt (`at:` press point; caret worked out after the rebuild); unkeepPlan splits the checks from the rebuild
- [x] T3 vertical-text toast only when an object was added (setTimeout 0, pointerId)
- [x] T4 dirty rule in the in-place undo
- [x] T5 TextEdit.pending token (cleared on start, tool change, Escape, reset)
- [x] T6 round 1's two T1 rows: selection cleared, elementFromPoint, locked flash, dirty read right after Esc
- Rows: section "v1.9.1 fix round 2, group T" in tests/browser/smoke.js; all 14 new rows failed at 28e94ec and pass now (T4 failed once with mid false under load: its wait now polls the autosave).
- T4 row: the rebuild alone marks nothing dirty, so the row calls markDirty after the session opens (a later change) and recomputes the click point after setAuto. Failed without the fix at 28e94ec.
- Final runs: unit, server, FOLIO_PART=1,2,3.

Gotchas: __fi.mkText (not __f); a stale selection handle (so-h) at the edit's centre needs ~300 ms after Sel.clear.

Docs lines:
- status.md/notes text-and-fonts: an unchanged session on a kept edit undoes in place (the edit and its cover get their keys back, History.drop), so page objects survive; only a session from PDF text still uses History.revert, and the press handlers re-read the hit after done().
- A press on a kept line's kept text with Edit text starts through TextEdit.start (lock check, rebuild, caret at the press via opt.at).
- Highlight/Mark text over vertical text: the 'as an area' toast only when an object was made.
- A start waiting for the text model (TextEdit.pending) is cancelled by a press, tool change, Escape or reset.
- testing.md: the round 2 T section's rows.
