# fix/v191-r11r: v1.9.1 fix round 11, group R (redaction)

Goal: the Decisions in helpers/rv191_fixes_r11.md. Stage 1 = R1, R2, R3 (code and unit cases). Stage 2 = R4, R5, R6, browser rows (R7), runs, public check.

## Checklist
- [x] R1 matcher.1 = docs-dev.4 (stage 1)
- [x] R2 docs-dev.5 (stage 1)
- [x] R3 find.2 and find.3 (stage 1)
- [x] R4 read-only Find field, one toast (stage 2, e14e1f4)
- [x] R5 Apply dialog text, tour signature picture (stage 2, e14e1f4)
- [x] R6 round 10 banner on one line; redOutM's comment (stage 2, e14e1f4)
- [x] R7 browser rows (mk_r11r.py, the v104r section), each seen failing without its fix; section alone 16/16 in modes 3 and 5; round 10's section 18/18
- [x] Full runs: unit 1356, server 64, browser mode 3 part 1 640/0, part 2 936/0, part 3 873/1 (the round 1 row below, restated, then its section 9/0); section alone 16/0 in modes 3 and 5, 15/0 in Firefox
- [x] Public check: all expected figures (below)

## Done in stage 2
- R4: the Find field is read-only while markHits places the marks. Chromium on a read-only search field: typing gives keydown and beforeinput; Backspace, Delete, Ctrl+Z, Ctrl+Y only keydown; cut and paste their own events; no clear button; a composition (CDP) no event and no change; a drop only if dragover is accepted. So: beforeinput, cut, paste, dragover + drop, pointerdown and a keydown test for editing keys (with 'Process', an IME's key) all call Find.locked, which shows one toast at a time (DOM check). markHits' second-click guard uses it. The clear button's value restore is removed (no clear button, so it couldn't happen). Redact.apply's own wait toast is unchanged (not named by the Decisions).
- R5: dialog text as decided. Tour signature: a 114 x 22.2 pt PNG (570 x 111 px), the curve's bounds plus stroke. A box drawn around the visible signature takes the picture out; one that clips it makes the page a picture on download (writer's rule: the image must be wholly under the mark).
- R7 notes: the stepped-line fixtures are Helvetica (Find's estimate measures it exactly, so the drag takes the whole name; with Carlito the last letter is left by the estimate, not by the line rule). The drifted right-to-left fixture inflates one word to 4500 units (2000 didn't drift far enough). Round 10's (g) typing row now requires exactly one toast; its clear-button row is a press where the button was.

## Done in stage 1 (unit: 1356 passed, 0 failed)
- R1: exactBoxes' boxes carry `vs` (the v of each glyph on the box: single glyph, right-to-left union, gap box; none for a stretched unmatched run or a recognized word). quadsOf joins a box with vs into the previous entry only if the angles differ by at most 0.02 degrees and every v is within 0.35 of q.size of q.uy; otherwise it starts its own entry on its own uy. Estimates (no vs) keep the old rule. Other readers of a Find mark's quads (markNow, redFromQuads, redLines, the writer's MQ/MK loop, widen, ocrCut, cutText) work per quad; anchors (rtlAnchor) use the estimate's quads, so are unaffected.
- R2: redGlyphMid(G,M) in the pure geometry block (shared with redGlyphHit, same degenerate-glyph rule). streams.js glyphMarked: for a mark with a line, a glyph failing redOnLine goes when redGlyphMid(q,MQ[j]).
- R3 find.2: ocrItems width = min(ocrSpan, w[3]+0.5*s). ocrDraw and ocrCut unchanged.
- R3 find.3: redHides(M,quads,lines,spans). redSpan(it) = segment [x0,y0,x1,y1] at the middle of the writer's band (0.3 em above the baseline) from ux to ux+w. pageHits passes spans (one per item of the hit) when an item is dir 'rtl' or RTL_RE matches its str. A box without a line hides such a hit only if one box holds every span's both ends; other hits are tested with redBandQ(q,line) (0.85 em up, 0.25 down) instead of the estimate's height. Boxes with a line unchanged.
- Unit cases added/restated: quadsOf (sloped second run, flat, raised number, angle), redGlyphMid (4), redSpan, redHides (5), redBandQ, OCR width (restated, plus long/short gap). The new quadsOf sloped/angle cases, redHides cases and OCR cases fail on the old code (checked); flat, raised and lined-mark cases are guards.

## Next step
Done. Report to the main session.

## Round 1's R2 undo row (deviation)
Part 3 failed 'R2: undo back to the original box brings the line test back: the line below stays'. Its hand-made mark was 2.2 em tall, covering the middle of the line below, which R2 takes (the Decision's rule: the box visibly covers it). The mark is now 1.7 em: over a third of the line below, not its middle, so the row still tests the line (seen to fail with the mark's ln removed). That section is not in this round's list of owned parts.

## Public check (stage 2)
File 09 found/left/pages with other words changed: 113/1 (page 39)/15; 15/0/1; 27/0/5; 76/0/15; 11/0/0; 121/0/14, no pictures; the saved files' pdfium text is identical to round 10's on every page. File 09 page 1: after a box over the word at its real position, Find of its neighbour gives 7 before and after, the page 1 hit still listed. File 08: 316 before and after. File 03: 3519 before and after. File 06: 29 hits, 0 left.

## How stage 2 sees each change in a browser row
- R1 (a): like rr11 name3.pdf: Carlito 11 pt, one upright Tm per word (y on a 0.01 grid), slope 1.1 degrees falling to the right; line 'Statement taken in Haifa from Miriam' then an extra gap of about 0.65 em (words otherwise .35 em apart) then 'Anne Cohen on Monday morning', start x 45. The gap makes PDF.js start a new run; 'Cohen' is farther than 0.35 em below the first run's baseline. Find 'Miriam Anne Cohen', Mark (1 result, now 2 quads on that mark; before 1), Apply, Download: before the fix 'Cohen' stays ('...from Cohen on Monday...'). The second case: 10 pt, slope 0.8 to 1.1 degrees, 'Smith of Haifa' in Helvetica-Bold after regular text (a font change starts a new run); at 11 pt the two runs' baselines must differ by under 0.35 em while a later word differs more than 0.36 em from the first run's baseline.
- R2 (b): Mark text drag over words far along a one-font line set word by word with upright Tm on a slope, so PDF.js keeps one run (check the page text items). The mark box stays level with the run's first baseline; a covered word with step d below it goes when d <= about 0.51 em (above: 0.6 em), and before the fix stayed once d > 0.36 em. At 11 pt: 1.0 degree, name starting about 230 to 320 pt after the line start (d = 4 to 5.6 pt); 0.7 degree, 325 to 450 pt (keep the page 612 wide). Guard: a font with ascent+descent 1.5 em at 1.0 em leading, drag one line, next line stays whole.
- R3 (c) find.2: p.ocr.lines = [{a:0,s:14,w:[['Signed',72,100,45,95],['Margaret',123,100,55,95],['Quill',184,100,32,95],['Date',360,100,28,95],['2024',394,100,30,95]]}] (w = [text, x, baseline from top, length, confidence]); Mark area box over x 235 to 340 on that line. Old Quill item reaches 360 (hidden: 0 hits); new reaches 223 (1 hit). For 'Dr. William' [box] '(NHS': apply the box first, then set the words on both sides of it (same layout idea: the box starts more than 0.5 em past William's end).
- R3 (d) right to left: needs an estimate that lies over the neighbour (file 09 page 1: estimate of the neighbour x 320.7..347.4, the box over the other word at x 333.9..361.4). In a fixture, one RTL item whose glyph widths or TJ gaps differ from Find's fallback measure; read Find.hits[i].quads to place the box over the other word's real position (pdfium) overlapping the neighbour's estimate by over a third. The box must not cover the whole run.
- R3 (d) Latin height: Carlito 11 pt (or DejaVu; not Helvetica, whose estimate is too short to show it) at 1.0 em leading (11 pt), area box over a word of line 1 reaching 0.5 em (5.5 pt) below its baseline, overlapping more than a third of the word below horizontally. Before: Find of the word below lists nothing (estimate overlap 4.97 pt of 13.4); after: listed (writer's band overlap 3.85 pt, under a third of 12.1).

## Gotchas
- In tests/run_unit_tests.py's exact-text block, a second run farther than 1.5 em in x from the first is its own quad anyway (quadsOf's gap rule): keep the gap small in R1 cases.
- A saved file's recognized words use ocrDraw (any overlap with the word's own quad), not redGlyphHit.

## Doc lines (for the docs pass)
- R1: exactBoxes' boxes carry their glyphs' offsets across the line (vs); quadsOf joins such a box into a line's quad only when every glyph is within 0.35 of the size of that line's baseline and the angles agree to 0.02 degrees, otherwise it starts a quad of its own. A found phrase over two runs on a sloped line can so give a mark two quads on one visual line. (notes/pdf-output.md, model.md on redact marks; decisions.md not needed.)
- R2: the writer takes a glyph off a mark's line (another line or direction) when the mark covers the middle of its box (redGlyphMid); on its line, a third both ways or the middle as before. Known gaps (status.md, Redact limits): a Mark text drag's box stays level with the run's start, so on stepped lines a word it covers less than half of stays and shows outside the box; on a drifting right-to-left line a drag takes the covered letters of a drifted word, not the whole word (Find marks such a run whole).
- R3: a recognized word's text item reaches at most half an em past the word (so Find's estimate stops short of a black box over the gap after it). After Apply, a box without a line (area mark, drag off text, text object's part, moved mark) hides a hit in right-to-left text only when it holds the hit's whole runs; other hits are measured with the writer's glyph band (0.85 em up, 0.25 down). Known and accepted: a right-to-left word, or any word in a run with right-to-left text, under such a box that doesn't cover its whole run stays listed.
- Unit count after stage 1: 1356.

- R4: while the marks are placed the Find field is read-only, so no edit (an input method's composition included) changes the query; each attempt says to wait, one toast at a time. The other controls behave as in round 10; the field shows no clear button meanwhile. 'The search changed. Mark the results again.' now only follows a script's change. (status.md, notes/pdf-output.md; on a phone, turning read-only may close the keyboard: not tried on a device.)
- R5: the Apply dialog says text, images, comments, links and form fields under a mark are taken out, and the PDF's own drawings under a mark are hidden but stay in the file. The tour's practice signature is a small picture; step 4 says the text and pictures you marked are gone from the file.
- testing.md: new section 'v1.9.1 fix round 11, group R' (v104r, mk_r11r.py): 14 rows. Round 10's banner is one line now.
- files.md: tests/browser/mk_r11r.py.
