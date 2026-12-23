# fix/v191-r4w: v1.9.1 fix round 4, group W (the writer)

Goal: W1 (redaction.1): simple WinAnsi / MacRoman fonts without ToUnicode are read by widen.

Checklist
- [x] W1 code: helper next to winChar, fontOf sets F.dec, widen's str falls back to F.dec
- [x] W1 unit case, mk_r4w.py, group W section in smoke.js (anchor: "v1.8.0 Download options (step 2c)...")
- [ ] rows seen failing without the fix
- [ ] unit, server, FOLIO_PART=3 (and others as needed)

Next step: run the section alone (tests/browser/_v191-r4w.js, uncommitted), see it fail without the fix, then suites.
