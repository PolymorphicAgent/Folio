# fix/v191-w2f: Find (F1, F2)

Goal: Find over a huge document (cap, memory, stopping) and the current page first with progress.

- [x] F1 cap 10,000 hits ("10,000+ found", Mark button hidden when capped), Find.pages LRU of 200 (drops the models Find loaded: TextModel.cache, TextCache), typing/closing stops a run at once
- [x] F2 search order current page -> end -> start, hits in document order, status progress at least every 300 ms ("n+ found (k of N pages)"), "No results (vertical text isn't searched)" when m.vert on a searched page
- [x] runs: unit, parts 1-3 in modes 3 and 5 all green (m5 p3 re-run after the progress row was slowed with an 8 ms delay per page)
- Mutation check: with src/redact.js at bc89fa4, 7 of 12 rows fail

Deviation (F1): hits stay full objects ({p,quads,text,pdf,objs}), not {page,item,range}: Redact.markNow, remap, the quiet rerun and many tests read quads/pdf/objs. At 10,000 hits the memory is small (heap 30 MB after the search of the 600-page file); the real cost was the unbounded page texts and models.

Gotchas: the browser section is group F's in smoke.js before "v1.8.0 Download options (step 2b)"; scratch smoke tests/browser/_v191-w2f.js is never committed.

Docs lines:
- status.md / decisions.md: Find stops at 10,000 hits ("10,000+ found"; Mark for redaction is hidden then, since the list is not every hit); Find keeps the text of at most 200 pages; Find searches from the page in view, then onward, then from the start; status shows pages searched; "No results (vertical text isn't searched)" when a searched page has vertical text left out (needs group U's `vert` flag).
- testing.md: section "v1.9.1 wave 2, group F" (v92f) builds 600- and 300-page pikepdf files.
