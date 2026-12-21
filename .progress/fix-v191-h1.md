# fix/v191-h1: text recognition (v1.9.1 review, wave 1, group H1)

Goal: fix H1a-H1h of the decisions file (helpers/rv191_fixes.md, "Group H1"). Files: src/ocr.js, tests/browser/smoke.js (one section "v1.9.1 wave 1, group H1", before the Page clipboard (v1.5.1) step 4 anchor, vars v9h1*), tests/run_unit_tests.py.

## Checklist
- [x] H1a skip pages already recognized in Folio
- [x] H1b per-page try/catch, commit always
- [x] H1c validate language data (gunzip), delete only if stored this run, no leak
- [x] H1d snapshot image geometry; refuse Straighten while a run is on
- [x] H1e Stop: keeps text, abortable download, checks after steps
- [x] H1f offline: script first; dialog words
- [x] H1g ensure + engine before straightening
- [x] H1h focus back on close
- [ ] browser section + unit case; FOLIO_PART=3 (and others) runs

## Done / next / gotchas
(started) The fixture eng.traineddata.gz is gzip of random bytes, so the gunzip check can't also demand a traineddata header.

Done: all eight items coded in src/ocr.js, browser section (22 rows) passes alone, unit row added (ocrDataCheck).
Next: show rows fail on old ocr.js (git checkout e4e2cd0 -- src/ocr.js, rebuild, scratch run, checkout HEAD -- src/ocr.js), then FOLIO_PART=1..3 and unit.
Gotchas: __f lacks OcrRun/Straight (use __fF.OcrRun and the strip button); Ocr.end() before a failing-engine row (a live worker is reused); the fixture gz is random bytes so no header check after unzip.
