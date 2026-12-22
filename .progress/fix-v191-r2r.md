# fix/v191-r2r: v1.9.1 fix round 2, group R (redaction)

Goal: R1 (rtl marks without an anchor go back to the loose touch), R2 (Find's rtl marks anchored to the text: rtlSkel/rtlAnchor/rtlPick, writer decodes glyphs by ToUnicode), R3 (why Find misses one 'في' on file 09 page 39).

## Checklist
- [x] R1 loose touch for unanchored rtl marks (streams.js widen)
- [x] R2 pure block "Right-to-left anchors" in redact.js (rtlSkel, rtlStarts, rtlAnchor, rtlPick), Find.pageHits anchor, markNow stores `an`, redbox copy keeps `an`+`txt`, redOutM passes `an`,`t`, fontOf keeps `F.T`, widen uses rtlPick
- [x] unit cases (run_unit_tests.py, registered in build_harness)
- [x] browser section "v1.9.1 fix round 2, group R" in smoke.js (before the Page clipboard anchor), fixture tests/browser/mk_r2r.py
- [x] public file 09 checks, R3 cause
- [x] full runs: unit 1257/0, server 64/0, part 3 664 passed + 1 failed (group T's 'T1: a press into a kept edit, then Esc' timed out under load; passes alone at HEAD on rerun and at 28e94ec), part 1 640/0, part 2 935/0. The three new rows fail at 28e94ec (seen).
- Next step: none; ready for the merge.

## Findings / gotchas
- PDF.js reverses a right-to-left item's whole text, so a glyph whose ToUnicode has several letters (file 09's lam + alef-hamza glyph, 'في' ligature glyph) reads backwards in Find's text: rtlPick reverses each glyph's skeleton. Without it 11 pages of file 09 'األهداف' became pictures.
- If a glyph in the line can't be decoded and the occurrence count differs from the anchor's, rtlPick returns null (picture): the unreadable glyph may hide the hit itself.
- pdfium returns the base letters in logical order; the browser rows compare NFKC of the reversed visual strings, joined without spaces (pdfium splits words where it likes).
- A fixture where PDF.js finds the text but the font has no ToUnicode is not possible: PDF.js then reads the CIDs as text (r2r-ar-notu.pdf gives garbage, Find finds nothing). The unit cases cover the no-ToUnicode path (a glyph with str null).

## Results on file 09 (public file, 1-based pages)
- 'في': 114 occurrences, 113 found; 1 left (page 39, the one Find doesn't find, R3); 0 pages pictured; other words went on 15 pages (1, 8, 10, 11, 14 (4 words), 15, 17, 30, 33, 38 (4), 40, 43, 44 (3), 45 (2), 48): words under boxes that sit beside a hit, per-glyph rule. At 1a6d6b5: 11 left.
- 'األهداف': 15 occurrences, none left, 0 pictured, only page 1 'هذه' -> 'هذ' (per-glyph rule).
- R3: page 39 holds two 'في' for pdfium ('تنفيـذ' in 'سياق تنفيـذ سياسات' and 'نريّد تنفيذ االستراتيجيات'). PDF.js's text of the second line is 'وستنصتراتيجيات' (item 22 'وستنص', 28 pt wide at ux 425, then 'تراتيجيات...'), not what pdfium reads: PDF.js's extraction of those glyphs differs, so Find can't see it. Not group R's code; nothing changed.

## Doc lines for the docs group
- status.md: known gaps: after Apply a right-to-left Find mark's box stays where Find's estimate put it (up to about a word off on file 09); the saved file takes out the found word itself and whatever the box covers. A right-to-left mark without a text anchor (a Mark text drag, or a Find hit that spans two text runs or holds digits or Latin letters) takes out every word it touches, so a neighbour the box grazes goes too (M1). File 09 page 39 has one 'في' that Find doesn't find (PDF.js's text for that line differs from pdfium's), so it stays.
- model.md: a `redact` object made from a right-to-left Find hit has `an` = {b: the item's baseline ends in page units, r: rank of the hit among the occurrences of its text in the item, n: how many}; the `redbox` it becomes keeps `an` and `txt` (the text is held until the file is saved).
- decisions.md: round 2 R1/R2 (loose touch without an anchor; anchor by text; picture when the text can't be found).
- notes/pdf-output.md: the writer's widen: anchored marks take the occurrence's glyphs (decoded by ToUnicode, each glyph's letters reversed as PDF.js does) and their words; unanchored rtl marks take every word the box touches at all; fontOf keeps `F.T` (the font's ToUnicode map).
- testing.md: mk_r2r.py (long rtl line with inflated /W, target twice and inside a longer word); no row for "font without ToUnicode" (PDF.js reads garbage), unit cases cover it.
- files.md/extending.md: redact.js has a pure block "Right-to-left anchors" (rtlSkel, rtlStarts, rtlAnchor, rtlPick).

- Final check: the R2 browser row had `&&[expr]` (always true); fixed so the rank check really runs.
