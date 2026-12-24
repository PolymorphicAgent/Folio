# fix/v191-r10r: v1.9.1 fix round 10, group R (redaction)

Goal: the Decisions in helpers/rv191_fixes_r10.md (findings: helpers/v191_rereview10_findings.md). Base 98d0142.

## Checklist
- [x] Stage 1: matcher.1, matcher.2, matcher.3, tests.n9, find.4, find.5 (pure part), unit cases
- [ ] Stage 2: find.6 (ocrCut), R3 (guards.7), R4 (tour), R5 browser rows (a) to (h), tests.8, tests.n10, runs, public check

## Done (stage 1, c0e63b1)
- matcher.1: redOnLine accepts up to 0.36 of the size (was 0.35). Callers (the writer's glyph test, loose item test, redHides) need no exact 0.35.
- matcher.2: drifts() leaves out mn glyphs.
- matcher.3: union(): with any stray glyph, the on-baseline box (and span(k)) is the extent of the glyphs on the baseline only, no item span. Flat runs without strays are
  unchanged. span(k)/wide(k): a drifting run gets no anchor anyway; a flat run with a glued letter+point glyph now has far=true too, so its box and its anchor's wide()
  are the glyphs' extent on the line (which covers the drawn pointed letters).
- find.4, find.5: redHides: a mark with a line hides when quadsHit(q, redInQ(m.q)) and the same line; one without takes redGlyphHit(q, m.q). redInQ moved into the
  pure geometry block (streams.js still uses it, unchanged).
- Unit cases: 1341 passed, 0 failed. Checked: the new cases fail with 98d0142's redact.js (8 fail), and the two tests.n9 cases fail under their mutations
  (`prev=g` in the main loop; `jumps(g)||` removed from the bracket loop).
- Deviation: none. (The "two estimates sharing an edge" unit case needs the mark's box from glyphs that differ from the estimate, or the rounding never overlaps.)

## How stage 2 sees each change in a browser row
- (a) matcher.1: Helvetica/Arial words, one upright Tm each on a 0.1 pt grid sloping 0.7 degrees down; Find 'city', Mark, Apply, Download: every 'city' gone
  (before: the down-sloping lines keep it and Find says 'No results').
- (b) matcher.2: flat pointed-Hebrew lines, lines 2/3 starting with a letter+point glyph mapped to two code points (ptd.pdf): Find a word of line 1: only it goes.
- (c) matcher.3: four Hebrew lines, 12 pt leading, 1 degree slope, unique word near the start of line 3 (rtl3.pdf): lines 2 and 4 keep every word.
- (d) find.4: 'Ref <number><rest> end' with no space: redact the number, Apply; Find the rest gives 1 hit and goes after a second Apply.
- (e) find.5: Carlito 11 pt at 12 pt leading, Mark area over 'Oliver Finch', Apply; Find 'Margaret Quill' on the next line gives 1 hit and it goes.

## Next step
Stage 2: find.6 (ocrCut split), then R3, R4, the browser section (v103r, before "Page clipboard (v1.5.1), step 1"), tests.8, tests.n10, runs, public check.

## Doc lines
- Redaction: the writer's mark-line test (redOnLine) takes a glyph within 0.36 of the size of the mark's line (was 0.35), so a glyph the boxes keep at 0.35 isn't
  refused by rounding.
- drifts() leaves out nonspacing-mark glyphs (a letter with its point glued from another line doesn't make a flat run drift).
- A drifting right-to-left run's on-baseline box covers only the glyphs on that baseline, not the item's span.
- redHides: a mark with a line hides a hit that has that line and overlaps it drawn in at its ends (redInQ); a mark without one (area box, moved, resized or turned)
  takes a hit as the writer takes a glyph (redGlyphHit: middle, or a third both ways). redInQ moved from the redaction drawing helpers to the pure geometry block.
  decisions.md's r9 sentence "a box drawn by hand ... hides what it overlaps on any line" must be replaced.
- Unit count: 1341.
