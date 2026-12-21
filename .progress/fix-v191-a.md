# fix/v191-a: dialogs, menus and keys (wave 1)
Goal: A1-A6 of rv191_fixes.md. Files: core.js (Dialog, Menu), app.js (keys), help.js, smoke.js section "v1.9.1 wave 1, group A", before "Post-merge check (v1.1.5".
- [x] A1 initial focus among visible controls; Tab from outside pulls in
- [x] A2 keyboard menu choice keeps focus on the anchor; Tab returns to it
- [x] A3 Dialog.open closes Menu, ToolOpts, and a Pop when no dialog is open yet
- [x] A4 zoom/fit/home/end return false with no pages
- [x] A5 Dialog onKey prevents mod+s/o/p/e
- [x] A6 sheet rows (Tab, Home/End, Left/Right, Find G/Shift+F3); org-* kept out of More
Rows fail at e4e2cd0 (all 7), pass with fixes. Runs: part 1 640 passed, part 2 935 passed, part 3 412 passed and 1 failed ("Stop during a flattening Download": the 3.4 s toast had expired after a 3 s wait under load from the other groups; unrelated to the keys and menus).
Gotcha: git checkout HEAD -- src discards uncommitted fixes: commit first.
