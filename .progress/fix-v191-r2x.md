# fix/v191-r2x: test races (group X, fix round 2)

Goal: X1 (EBN3, EF1, EG3 gate the list load on a promise the row opens), X2 (closeMany with autosave on can't hang part 2).

- [x] X1: slowB() is a gate (window.__fcOpen set when a rub asks for the list, __fcDone when it arrived); rows wait on waitForFunction instead of fixed waits. EG3 uses its own gated load.
- [x] X2: with autosave on, closeMany races a 20 s timeout; an open .dlg records ok('closeMany asks nothing with autosave on',false), then Don't save.
- [x] Run 1 of part 2: 936 passed, 0 failed. Runs 2 and 3: 936 passed, 0 failed each.

No src/ change; both are test-only, so no "fails without the fix" run applies (the old code was a timing race).

Docs lines: testing.md: the Eraser file-comment rows EBN3/EF1/EG3 gate the list load on a promise (no fixed delay); the closeMany loop fails fast (20 s) with a row if autosave-on opens a prompt.
