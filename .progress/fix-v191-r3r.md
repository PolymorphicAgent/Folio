# fix/v191-r3r: v1.9.1 fix round 3, group R (redaction)

Goal: fix redaction-find.1/.4 (R1), .3 (R2), .2 (R3). Decisions: helpers/rv191_fixes_r3.md, "Group R".

- [x] R1 letters-only skeletons (rtlLetters), null when fewer occurrences
- [x] R2 rtlPick takes PDF.js's normalizeUnicode
- [x] R3 redOutLines burned into pictures, recognition render, ocrDraw
- [x] unit cases, mk_r3r.py, smoke section v95r (9 rows), r2r-ar-notu removed
- [x] final runs: unit 1263/0, server 64/0, part 3 710/1 (the known round 2 T4 flake), part 2 936/0. Nothing left.

Failing first: with ec9759e's src, all 7 rows of the section fail (plus the page-error rows pass); with ec9759e's redact.js alone, R1 (a), (b), (c) and R2 fail.
Unit: with the old letter and count logic put back, 4 new cases fail. With the rule skip in widen off, R1 (a), (b), (c) fail (neighbour words and labels go). PDF.js 5 stand-in: pdfjsLib.normalizeUnicode is a
function; the section passed 10/10 there (with a temporary check row).
File 09 ('في' and 'األهداف'): every page's pdfium text is identical to ec9759e's build (113 found, 1 left on page 39; 15 found, 0 left; no pictures).

Deviations from the Decisions:
1. widen (streams.js) also leaves a glyph whose whole reading is dots, underscores or hyphens out of the word building for an anchored mark, unless it is one
   of the found text's glyphs: otherwise a rule or dotted line chains the neighbouring words and labels into the found word, and they are taken too.
2. The test fonts' DejaVu Sans has no U+FDF2: the fixture maps a letter's glyph to U+FDF2 in the ToUnicode.
3. R3's fixture is not r2r-ar-notu (PDF.js reads no text from it): no ToUnicode, each code is its code point (CIDToGIDMap stream).

## Doc lines
- status.md, known gap (replaces round 2's): a right-to-left Find mark whose text the writer can't find among the page's glyphs turns its page into a picture,
  with the mark's whole text line blacked out. This happens with a font that can't say which letters a glyph stands for, with fewer occurrences under the item
  than PDF.js reports, or with a word drawn twice. On screen, after Apply, the box still stays where Find's estimate put it.
- notes/pdf-output.md (redaction): anchors count right-to-left letters only (rtlLetters), so rules, dots, hyphens and digits don't break an occurrence; fewer
  occurrences than counted: a picture; a glyph is read as PDF.js builds it (normalizeUnicode, reversed, then each character's skeleton); in widen, rule
  glyphs (dots, underscores, hyphens) outside the found text don't join words; pictures, the recognition render and recognized text also lose the whole line
  of every anchored mark (redOutLines: the item's ends plus 0.25 size, 1.0 size above the baseline, 0.45 below).
- testing.md: tests/browser/mk_r3r.py (make, check, dark) and the smoke section "v1.9.1 fix round 3, group R" (part 3).
