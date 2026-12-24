# fix/v191-r10r: v1.9.1 fix round 10, group R (redaction)

Goal: the Decisions in helpers/rv191_fixes_r10.md (findings: helpers/v191_rereview10_findings.md). Base 98d0142.

## Checklist
- [x] Stage 1: matcher.1, matcher.2, matcher.3, tests.n9, find.4, find.5 (pure part), unit cases
- [x] Stage 2: find.6 (ocrCut), R3 (guards.7), R4 (tour), R5 browser rows (a) to (h), tests.8, tests.n10, public check
- [x] Stage 2: full runs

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

## Done (stage 2)
- e904e63: ocrCut splits a line at each removed word; the Find bar is locked while marks are placed (Find.locked: beforeinput, toggles, close button, Esc; Find.open
  keeps the query; the Mark button's toast; the fallback 'The search changed. Mark the results again.'); the tour step; rmSync retries.
- Section 'v1.9.1 fix round 10, group R' (v103r, tests/browser/mk_r10r.py): 14 rows, 16 checks with the two page-error ones, 16/0 in modes 3 and 5; with 98d0142's redact.js,
  ocr.js, streams.js and tour.js all 14 of its own rows fail. tests.8 applied; round 9 + 10 sections 19/0 modes 3 and 5; dropping each Find mark's
  first glyph box fails (c), (d) twice and (e).
- Public: file 09 113/1 (p39)/15, 15/0/1, 27/0/5, 76/0/15, 11/0/0, 121/0/14, no pictures. File 08: Find 发展 316 before and after redacting 可持续; both leave only
  the 8 and 4 occurrences that run over a line break (Find never lists those). File 03: 'your' 3519 before and after 'income'.
- Seen, not changed: OcrCheck keeps li/wi indexes; redacting while its card is open can point it at another word (already so for wi; the split now also shifts
  later lines' li).

## Runs (stage 2)
Unit 1341/0, server 64/0. Browser mode 3: part 1 640/0, part 2 936/0, part 3 858/0. New section and round 9 + 10 sections also in mode 5.
Part 1's first run failed one older row ('... says nothing, when the bar is closed while it waits': a script closes the bar, the same document is open), which now
requires 'The search changed. Mark the results again.', as the Decisions say (11aad8f).

## Check
- Fixed: the Find field's own clear button fires input without beforeinput, so it emptied the query while marks were placed; the value is put back (with the toast).
- Fixed: ocrCut closes the Check doubtful words card (it holds li/wi; open across Apply, Keep wrote its word, perhaps the removed one, over another). This replaces the
  'Seen, not changed' line above.
- Two rows added: R r10 (f) card, R r10 (g) clear button.

## Check, proofs and full runs (done)
- Rows (a) to (h) (16 checks) all fail with 98d0142's redact.js, ocr.js and tour.js and pass at HEAD (35/0 with round 9's section, modes 3 and 5). With d2c703b's src
  turned off, the card and clear-button rows fail.
- tests.8: with exactBoxes dropping each hit's first glyph box, round 9's (c), both (d) and (e) fail; (b, mix) is a whole-word right-to-left mark, so it was proven with
  that plus the writer's widen off (one letter left between 'with' and 'and').
- Full runs after the check's fixes: unit 1341/0, server 64/0, browser mode 3 part 1 640/0, part 2 936/0, part 3 860/0.

## Next step
Nothing: the group is finished; the main session merges.

## Doc lines
- While marks are placed the Find field's own clear button is refused too (the same toast).
- Applying redactions that remove recognized words closes the Check doubtful words card.
- Redaction: the writer's mark-line test (redOnLine) takes a glyph within 0.36 of the size of the mark's line (was 0.35), so a glyph the boxes keep at 0.35 isn't
  refused by rounding.
- drifts() leaves out nonspacing-mark glyphs (a letter with its point glued from another line doesn't make a flat run drift).
- A drifting right-to-left run's on-baseline box covers only the glyphs on that baseline, not the item's span.
- redHides: a mark with a line hides a hit that has that line and overlaps it drawn in at its ends (redInQ); a mark without one (area box, moved, resized or turned)
  takes a hit as the writer takes a glyph (redGlyphHit: middle, or a third both ways). redInQ moved from the redaction drawing helpers to the pure geometry block.
  decisions.md's r9 sentence "a box drawn by hand ... hides what it overlaps on any line" must be replaced.
- Unit count: 1341.
- ocrCut splits a recognized line at each removed word (copied or exported recognized text gets a line break where the word was).
- While marks are being placed the Find bar is locked: typing, the option toggles, the close button, Esc and a second Mark click show 'Wait for the marks to be
  placed, then try again.'; Find opened over a selection keeps the query; a search changed anyway shows 'The search changed. Mark the results again.' on the status line.
- The tour's Redact step 3 now says to type the whole Phone number.
- New browser section 'v1.9.1 fix round 10, group R' (mk_r10r.py).
