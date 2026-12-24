# fix/v191-r8r: v1.9.1 fix round 8, group R (redaction)

Goal: Find's redaction marks placed from the page's own glyphs (Decisions: helpers/rv191_fixes_r8.md).

- [x] R1 (stage 1): pure block "Exact text positions" + unit cases (d1c961d). Unit 1317 passed, 0 failed.
- [x] R2, R3, R4 code (redact.js, comments.js, unit cases; unit 1309 passed)
- [x] R5 browser rows (mk_r8r.py, the round 8 section, earlier rows), runs, public checks: all done

Next step: none (the independent check, then the docs pass).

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

## Stage 2 results
- Unit 1309 passed; server 64; part 1 640, part 2 936, part 3 825 (0 failed, mode 3). The markHits message fix (cae71eb) came after the parts: the section
  was rerun alone in mode 3 and mode 5 (27 passed each, with the MathJax and page-error rows); r4 to r8 group R sections in mode 5: 61 passed.
- Fails at c2d3960: (a) 4 rows, (b) tw, tz, form, (c) 4, (d) 2, (e), (g) Zo, (h) close, (i) 2, (j). Pass there: (b) tj, tc, turned (luck), (f) (guard;
  fails with the gap's trim off), (g) Vq (luck). The "changed" message row fails with again() not ending Busy first.
- File 09 (check.mjs R1, 'في' 'األهداف' 'ها،' 'ية،' 'وا،' '2030'): found 113/15/27/76/11/121, left 1 (page 39)/0/0/0/0/0, no pictures, other words changed
  on 15/1/5/15/0/14 pages; the saved files' pdfium text is identical to a c2d3960 build's on all six.
- File 06 (594 pages): 'motion' 1396 hits on 329 pages marked in 10.5 s (32 ms a page), 'gravity' 404 on 135 in 1.2 s (8.6 ms a page).

## More doc lines (stage 2)
- A Find mark (decisions.md, status.md, notes/pdf-output.md, notes/text-and-fonts.md, model.md): Find's search and highlight stay uAt's estimate; Mark for
  redaction reads each page with hits from a private copy of its PDF (Find.exact; pictures not decoded), places the marks from the drawn glyphs
  (exactBoxes through quadsOf's provider), shows "Placing the marks: page i of n", and makes the marks only when every page is done; a change meanwhile
  says "The document changed. Mark the results again."; a page not read in 30 s (fonts 10 s) has each run marked across its line between its neighbours.
  While placing, closing or switching the document is refused like during other tasks (Busy).
- Accepted costs: a few to some tens of ms a page; an unmatched run is marked across its line; a hit's digits or punctuation inside a right-to-left stretch
  of a left-to-right run take the stretch's whole gap; the highlight stays the estimate; the Mark text tool keeps the estimate (what you see is what goes);
  a mark on a form XObject's text still makes the page a picture.
- Removed (files.md, notes, model.md): Find.lostBrackets, rtlStretches and its 9 unit cases, pageHits' stretch rule, quadsOf's keep; so the known gaps about
  a short word or outer digits at a stretch's end, the bracket wording (docs.8, docs.9) and cost.n5 are gone.
- files.md: comments.js quadsOf takes a provider X; redact.js has DocEnd (waits that end with 'reset'), Find.exact/exactRead.
- testing.md: unit 1309; round 8's group R section (mk_r8r.py, also running mk_r7r.py) and its rows (a) to (j); the r5 and r7 guard rows now check the drawn
  extent (mk_r5r.py and mk_r7r.py write it); rows that call markHits await it.

## Independent check
- Found and fixed: a capped search (Find.CAP) lists only the first hits of its last page; markHits compared that count with the page's full one and said
  "The document changed", marking nothing. Now only fewer hits than listed count as a change there, and the listed ones are marked (row (j), second part;
  it failed on 449b267 and passes at c2d3960).
- Doc line (testing.md): row (j) also checks a capped search that stops inside a page.
