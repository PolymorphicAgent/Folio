# fix/v191-r8r: v1.9.1 fix round 8, group R (redaction)

Goal: Find's redaction marks placed from the page's own glyphs (Decisions: helpers/rv191_fixes_r8.md).

- [x] R1 (stage 1): pure block "Exact text positions" + unit cases (d1c961d). Unit 1317 passed, 0 failed.
- [x] R2, R3, R4 code (redact.js, comments.js, unit cases; unit 1309 passed)
- [ ] R5 browser rows (mk_r8r.py, smoke section), earlier rows, runs, public check

Next step: tests/browser/mk_r8r.py and the round 8 section.

## The block's API (src/redact.js, "Exact text positions", after the right-to-left anchors)

- `opGlyphs(ol.fnArray, ol.argsArray, pdfjsLib.OPS, fontOf, page.view)` -> glyphs. `fontOf(loadedName)` returns the resolved
  commonObjs font ({fontMatrix, vertical, isType3Font}; PDF.js 5 has no fontMatrix, fine) or null when not there in time (glyphs bad).
  It is called synchronously: resolve every font named by OPS.setFont (args[0]) and by setGState's 'Font' entry (args[0] is a list of
  [key, value]; value[0] is the name) first.
- `exactRuns(tc.items, glyphs, pdfjsLib.normalizeUnicode||(s=>s))` -> per tc.items index, a match or null. Opaque to stage 2.
- `exactBoxes(D.m.items, E, p.view, norm)` -> the provider X. E = {tc, glyphs, runs} (the copy's text content), or {failed:true}, or {}
  (page without a source). p.view here is Folio's page view (the one TextModel.items used); it equals the PDF.js view used by opGlyphs
  unless a page's view was changed: pass page.view to opGlyphs and p.view to exactBoxes.
  - `X.boxes(k, c0, c1)`: k = index in D.m.items; returns [{u0, u1, uy}] sorted by uy then u0, in the items' frame (as it.ux/it.uy),
    or null = use the estimate (only a recognized word without right-to-left text). An empty array is possible (a piece with no
    visible character). Handles item.idx mapping and the str check itself, the fallback stretch, and recognized words (R2 step 7).
  - `X.span(k)`: [lo, hi] for a right-to-left run (union) or an unmatched run (stretch), else null. For rtlAnchor:
    `const s=X.span(k); s?{...it,ux:s[0],w:s[1]-s[0]}:it`.
  - X caches per item; make one per page.

## Gotchas
- tests/ops-standin.json lacks the text operators; the unit cases add them with 3.11's numbers.
- Scratch check (Node, PDF.js 3.11): on the prototype's and critic's fixtures and the public files (first 30 pages) only the negative-size
  run, the runs after a bad operator and vertical file 18 are unmatched; glyph places equal the prototype's (soft-mask page aside).

## Where R1 differs from the Decisions (see the commit; also for the result)
- "mn glyphs aside" would drop letter-plus-point glyphs (pointed Hebrew is exactly such glyphs), leaking them. Left out of an extent:
  only glyphs of marks alone; an mn glyph with a letter or digit counts when on the run's baseline, and off it (the next line's first
  letter glued on) gets a box of its own (so an 'rtl' piece can have more than one box). In a run of one glyph it always counts.
- Matcher's end check uses the last non-mn glyph, and is skipped for a run of mn glyphs only (its width is 0).
- Fallback neighbours: whitespace-only items don't count (PDF.js's ' ' items would stop the stretch at once); "at or before its start"
  allows 0.1 em of overlap.
- Font size 0 and Type3 spacing with a negative size follow the spec (and the writer), not canvas.js.
- The recognized-word rule (R2 step 7) is inside exactBoxes.

## Doc lines for the docs pass
- files.md (src/redact.js): new pure block "Exact text positions": opGlyphs (walks an operator list with the drawn pen and
  getTextContent's), exactRuns (matches text runs to glyphs), exactBoxes (a mark's boxes).
- notes/pdf-output.md: PDF.js 3.11's pen differs from the drawn one (Tw on any whitespace glyph, U+00AD-ending glyphs skipped, Mn
  glyphs without advance, out-of-view glyphs without Tc, TJ number with no glyph before it), so a run's width can be wrong; marks
  come from the drawn positions.
- testing.md: unit cases for opGlyphs/exactRuns/exactBoxes; unit count 1317 (stage 2 removes rtlStretches' 9).
