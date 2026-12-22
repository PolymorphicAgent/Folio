# fix/v191-w2w: v1.9.1 wave 2, group W (the writer)

**Goal:** W1 a moved PDF picture keeps its original stream; W2 duplicated pages share identical pictures and fonts; W3 long documents save fast; W4 Download options honour `ops.bad`. Decisions: session helpers/rv191_fixes_w2.md, "Group W". Branch fix/v191-w2w from chore/final-review bc89fa4.

## Checklist
- [x] W1 code (streams.js inPlace records `this.origImg` (o.id -> {pg,ref}) and keeps the name in resources via `reuse`; save.js PageOps.image draws it with orient 1)
- [x] W2 code (save.js `dedupeDoc`, called in build just before `sweepDoc`)
- [x] W3 code (save.js build loop yields by time, 60 ms, not every 4th page)
- [x] W4 code (optimize.js: doNames, Type3 charproc check, formGet and the page walk honour ops.bad)
- [x] browser section "v1.9.1 wave 2, group W" in tests/browser/smoke.js (15 rows, all pass; at bc89fa4 the W1, W2, W3 and W4 rows fail)
- [x] each row seen to fail without its fix (W1 to W4 rows at bc89fa4)
- [x] FOLIO_PART=1,2,3 mode 3 (640, 935, 537 passed, 0 failed)
- [ ] whole suite mode 5

## Findings
- W3: the time was not in the awaited hooks (zones, drawBelow, hfDraw, drawFront, wmAbove together ~0.1 s for 1,600 pages) but in `await sleep(0)` every 4th page: 400 timer waits of about 65 ms each, because every wait lets the browser paint the viewer of a long document. 1,600 plain pages, one rotated: 31 to 34 s before, 4.3 s after (Out.build in the page, Chromium, shared machine). Output is unchanged (only the yield rhythm changed), so no hook-skipping or copyPages batching was needed.

- dedupeDoc(doc,from) merges only objects numbered above the doc's largestObjectNumber at the start of build (copies of pages): an Original download keeps every picture of the PDF (four Download options rows failed when it merged all).
- Out.busy was only observable by wave 1's E2a rows (v9e2) thanks to the sleep(0) yields; the loop now yields on its first page, by time after that, and once more before fillFields.

## Doc lines for the docs group
- pdf-output.md: a moved, resized or turned picture of the PDF's own (pixels not replaced, not a stencil mask) is drawn from its original XObject (`origImg`, streams.js inPlace + PageOps.image), not the re-encoded asset.
- pdf-output.md: dedupeDoc (save.js, last step before sweepDoc) keeps one copy of streams, Font/FontDescriptor/Encoding dictionaries and colour space or number arrays that were made by this build (duplicated or inserted pages) and are identical; annotation appearances are never merged; objects the PDF came with are never merged.
- pdf-output.md/testing.md: the save loop yields about every 60 ms (and on the first page and before the finishing steps), not every 4th page: a 1,600-page rotation-only save went from 31 to 34 s to 4.3 s; waiting in the page's timers was the cost.
- status.md/decisions.md: Download options' Balanced, Small and Custom leave all pictures of a page alone when its content stream (or a form's, or a Type3 charproc) has an inline image whose end can't be confirmed (ops.bad).

## Next step
Write the browser section.
