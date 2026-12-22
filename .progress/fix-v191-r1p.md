# fix/v191-r1p: group P (protection), v1.9.1 fix round 1

Goal: P1 (single-flight Out.save/extract/split wrappers), P2 (the file's own P kept after an owner's unlock; permOf never loosens; legacy lock gets P), P3 (pdfEncrypt leaves a signature's /Contents in clear).

- [x] P1 done: wrappers use `this.entering` set before any await; only the owner clears it and the lock.
- [x] P2 done: pdfEncrypt `st.P!=null?st.P`; dialog keeps P0.P when choices equal permOf(P0.P) (or locked); adopt sets st.P from D.sec.P/src.P for a lock without P; permOf takes the largest subset of the change bits.
- [x] P3 done: pdfEncrypt's walk skips /Contents in a dict with /ByteRange or /Type /Sig.
- Tests: unit row in run_unit_tests.py (permOf); browser section "v1.9.1 fix round 1, group P" in smoke.js (before the 6b anchor), maker tests/browser/mk_r1p.py.

Gotchas: Print (print.js) checks only Out.busy, so a print started in the entering window (before busy) could have its Out.build sealed (pre-existing, not fixed; print.js isn't group P's).

Docs lines: see the result's docs field.

Final check (independent): each fix's old code put back fails its rows (P1 wrapper: 3 rows; P3 skip: 1; P2 pdfEncrypt: 2; dialog line: 1; adopt line: 1; permOf: unit). Stray font-matching timeout edit in smoke.js backed out (not this group's). Unit 1238/0, server 64/0, part 3 589/0, part 2 935/0.
