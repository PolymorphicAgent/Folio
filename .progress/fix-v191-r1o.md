# fix/v191-r1o: v1.9.1 fix round 1, group O (text recognition)

Goal: O1 to O6 of the Decisions file (helpers/rv191_fixes_r1.md), src/ocr.js and its stand-ins.

## Checklist
- [x] O1 ocrOwnText inside the per-page try
- [x] O2 skip on ocrLive(p).length
- [x] O3 straightDialog refuses while Straight.busy (before and after Dialog.open)
- [x] O4 spawn captures the Worker tesseract creates and ends it on fail; ocrDataCheck checks the unzipped data's count
- [x] O5 ocrWhy: er.data only for data-like messages; the appended sentence gets its period
- [x] O6 Stop races the engine start (Ocr.worker keeps the pending start in Ocr.pend; Ocr.start is the old worker)
- [x] failing-without-fix runs (old src/ocr.js: 8 rows fail), unit, server, part 3 (589 passed) all green

## Done
All code and rows (smoke.js section "v1.9.1 fix round 1, group O" before the Page clipboard step 4 anchor; unit row in run_unit_tests.py).
Fixtures: page.py's eng.traineddata.gz now unzips to a header (24 entries) + data; the stub's "no data" error reads "Failed loading language ..."; page.py exposes window.__fo={Straight}. H1's stub error in place: 'Error: Failed loading language'.

## Gotchas
- scratch smoke: tests/browser/_v191-r1o.js (regen script in the temp folder), never commit.

## Doc lines
- status.md / notes/ocr.md: a page whose recognized words are all gone is read again with the checkbox off; a page whose own-text check fails counts as failed only itself; a second Straighten is refused while one runs; a failed engine start ends the worker tesseract created; language data must unzip to a traineddata header (a count of 1 to 64); only data-like start errors delete the stored file; Stop during the engine start ends the run at once and the start goes on (Ocr.pend), the next run reuses it.
- testing.md: smoke section "v1.9.1 fix round 1, group O" (stub hooks window.__v93o: starts, workers, slow, err); page.py's __fo handle.
