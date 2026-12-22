# fix/v191-r1r: v1.9.1 fix round 1, group R (redaction)

**Goal:** R1 to R6 of the main session's Decisions (helpers/rv191_fixes_r1.md, "Group R"). Made from chore/final-review at 7850cfb.

## Checklist
- [x] R1 widen along the line (streams.js: widen(recs) before the splice loop; csText items carry gw and em)
- [x] R2 lb on marks (redFromQuads, redLines, redox copy)
- [x] R3 csRunEm (pure) used by unknownBox
- [x] R4 rasterCap (pure), used by rasterScale
- [x] R5 csOps: bad where PDF.js ends an unfiltered inline image earlier
- [x] R6 row through the real Find path (reversed letters: PDF.js gives a right-to-left line in logical order)
- [x] failing-first: with src/streams.js and src/redact.js at 7850cfb, the section's rows R1 (both), R6, R2 (tall, moved) and R3 fail (6 of 7; the undo row passes in both, it is a guard); restored
- [x] unit 1241 passed, server 64 passed
- [x] file 09 by hand (check.mjs R1, my copy): 15 hits, 0 occurrences left; 4 of the 5 pages that lost a neighbouring word now keep it; page 1 loses one glyph of the neighbour (a drifted mark overlaps its first glyph by a third: the splice's own strict glyph test, as for Latin), its token 'هذه' becomes 'هذ'
- [ ] browser parts 3, 2, 1 (logs v191-r1r-part*.log in the temp folder)

## Where
Browser rows: one section "v1.9.1 fix round 1, group R" before the Page clipboard anchor in tests/browser/smoke.js, fixtures from tests/browser/mk_r1r.py. Unit cases next to the csOps ones in tests/run_unit_tests.py. Scratch smoke file tests/browser/_v191-r1r.js is never committed (regenerate: see the task text).

## Doc lines for the docs group
- decisions.md / notes/pdf-output.md: whole-word widening for right-to-left marks works along the mark's line, not per operation: the line's glyphs from every operation, ordered along it, split into words at a space glyph or a gap over 0.15 em from a glyph's own width to the next origin; a word is the mark's when the mark covers the middle of one of its glyphs along the line or half the word (a neighbour only grazed by the screen's estimate stays). Marks without a line (or whose box changed) aren't widened.
- model.md: a redact mark made from text has ln (per quad: angle, size, baseline point in box units) and lb = [x, y, w, h], the box the lines were made for; a mark whose x, y, w, h differ from lb by over 0.01, or that is turned, has no line (geometry only). The redact-to-redbox copy carries lb. A mark with ln and no lb keeps its line.
- notes/pdf-output.md: a run without widths spans, per glyph, 1 em plus |Tc|/size (and |Tw|/size in one-byte fonts); two bytes a glyph only in an Identity, UCS2 or UTF16 CMap, else a glyph per byte (csRunEm). The page saved as a picture is capped at 16 megapixels on a phone and 25 on a desktop (rasterCap). csOps marks a stream bad when PDF.js (findDefaultInlineStreamEnd, no whitespace needed before EI) ends an unfiltered inline image earlier than csOps does.
- testing.md: section 'v1.9.1 fix round 1, group R' in smoke.js, fixtures from tests/browser/mk_r1r.py (Arabic with TJ -240 gaps and per-glyph Tj, Latin two lines, vertical column with Tc); R6 searches the word's letters reversed, because PDF.js hands a right-to-left line over in logical order.
- status.md (known gap): a drifted right-to-left mark can still take one glyph of a neighbouring word that it overlaps by a third.
