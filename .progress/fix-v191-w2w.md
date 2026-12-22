# fix/v191-w2w: v1.9.1 wave 2, group W (the writer)

**Goal:** W1 a moved PDF picture keeps its original stream; W2 duplicated pages share identical pictures and fonts; W3 long documents save fast; W4 Download options honour `ops.bad`. Decisions: session helpers/rv191_fixes_w2.md, "Group W". Branch fix/v191-w2w from chore/final-review bc89fa4.

## Checklist
- [x] W1 code (streams.js inPlace records `this.origImg` (o.id -> {pg,ref}) and keeps the name in resources via `reuse`; save.js PageOps.image draws it with orient 1)
- [x] W2 code (save.js `dedupeDoc`, called in build just before `sweepDoc`)
- [x] W3 code (save.js build loop yields by time, 60 ms, not every 4th page)
- [x] W4 code (optimize.js: doNames, Type3 charproc check, formGet and the page walk honour ops.bad)
- [x] browser section "v1.9.1 wave 2, group W" in tests/browser/smoke.js (15 rows, all pass; at bc89fa4 the W1, W2, W3 and W4 rows fail)
- [ ] each row seen to fail without its fix
- [ ] FOLIO_PART=1,2,3 mode 3; whole suite mode 5

## Findings
- W3: the time was not in the awaited hooks (zones, drawBelow, hfDraw, drawFront, wmAbove together ~0.1 s for 1,600 pages) but in `await sleep(0)` every 4th page: 400 timer waits of about 65 ms each, because every wait lets the browser paint the viewer of a long document. 1,600 plain pages, one rotated: 31 to 34 s before, 4.3 s after (Out.build in the page, Chromium, shared machine). Output is unchanged (only the yield rhythm changed), so no hook-skipping or copyPages batching was needed.

## Doc lines for the docs group
(filled in at the end)

## Next step
Write the browser section.
