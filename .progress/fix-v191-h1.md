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

Runs: unit 1201/0; part 1 640/0; part 2 crashed once at p14t's redaction dialog (a 30 s wait, machine heavily loaded; nothing of OCR in it): rerun; part 3 425/1: the feedback "tells ntfy" row (feedback server, unrelated to ocr.js): rerun. The section alone: 22/0; against the old src/ocr.js the rows H1a,b,c,d,e,f,g,h all fail (H1c rows partly crash when old code never asks).
Notes for the result: ocr.n3 not touched. Stray-worker leak when the engine's start itself fails (not from data): tesseract.js gives no handle to terminate, so only validation before spawning prevents the data cause; late-resolving workers are still terminated.
