# fix/v191-r3x: v1.9.1 fix round 3, group X (test rows)

Goal: make two sets of rows in tests/browser/smoke.js trustworthy. No src/ changes. Done; nothing left.

- [x] X1 (tests.n14): round 2's F1 row. The edit is made in the evaluate that waits for the first hits; pageHits for pages after 301 is held until the quiet rerun starts; Find.run is wrapped to record capped at that moment, and the ok() requires false.
  Failing first: with `if(quiet&&this.capped)` back in redact.js the row fails (pg [0,0,1,1,2]), and still fails with a 200 ms wait added before the edit.
- [x] X2 (tests.n15): .catch on the .er-fc wait and the toast waits (EBN3 a, b, EG3); gateAsked and gateOpen record a named ok(false) row instead of throwing.
  Beyond the Decision: a gateAsked failure also ungates F.load (window.__fcUngate), or a later await FileCm.load() would hang the part; EG3 now calls slowB() instead of its own copy of the same gate.
  Failing first: with the late outline removed from eraser.js, EBN3 (a) reports FAIL and the run goes on; with the toast text changed, EBN3 (b) and EG3 report FAIL; with the gate never seen, the named gate rows report FAIL; no CRASH in any.
- [x] Runs (mode 3): unit 1257/0; part 2 936/0; part 3 703/1, the one failure being round 2's T4 row ([false,{"whole":false}]), the known flake at ec9759e that group T fixes.

Docs group: no doc line is required (test-only changes).
