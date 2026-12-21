# fix/v191-f: Download options and password protection (wave 1, group F)

Goal: fix F1-F8 of the v1.9.1 whole-app review (files: src/optimize.js, src/protect.js, my section of tests/browser/smoke.js, tests/run_unit_tests.py).

- [x] F1 measure uses o?.flat
- [x] F2 describe treats an identity /Decode as absent
- [x] F3 App.protect.P keeps the author's exact P; pdfEncrypt writes it while locked; pwLimits describes real bits
- [x] F4 Protect with nothing changed leaves App.pw; Enter in Unlock presses Unlock (capture listener ahead of the dialog's)
- [x] F5 toast without "this document" when there is no primary; Lib.hideThumb true then
- [x] F6 hideThumb: any source encrypted with an open password
- [x] F7 autofocus on the intended field
- [x] F8 dialog note rewritten

Section: "v1.9.1 wave 1, group F" before the Page clipboard (v1.5.1) step 3 anchor. Scratch run file tests/browser/_v191-f.js (never commit).
Next: run section, see each row fail without its fix, then parts 1-3.
