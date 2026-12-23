# v1.9.1 fix round 3, group T (text): progress

Goal: fix T1-T5 from helpers/rv191_fixes_r3.md (third re-review), branch fix/v191-r3t from ec9759e.

- [ ] T1 in-place undo sets S.orig (streams.js wrapper must not re-key inl)
- [ ] T2 Esc during an autosave write marks dirty again
- [ ] T3 a press cancels a pending start
- [ ] T4 round 2's T4 row: Sel.clear, hit check, comment; Sel.clear in T1 rows
- [ ] T5 autosave off in the two "not dirty" rows

Next: code fixes, then the new smoke section before the Stage 8 anchor.
