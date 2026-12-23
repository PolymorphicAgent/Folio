# fix/v191-r4w: v1.9.1 fix round 4, group W (the writer)

Goal: W1 (redaction.1): simple WinAnsi / MacRoman fonts without ToUnicode are read by widen.

Checklist
- [x] W1 code: helper next to winChar, fontOf sets F.dec, widen's str falls back to F.dec
- [x] W1 unit case, mk_r4w.py, group W section in smoke.js (anchor: "v1.8.0 Download options (step 2c)...")
- [x] rows seen failing without the fix (streams.js of 9edbe67: all three W1 rows fail; (a) and (c) became a picture, (b) lost 17 and the dots)
- [x] unit 1267, server 64; mode 3 parts: part 1 640/640, part 2 936/936, part 3 730/730

Next step: none (W1 done).

Gotchas
- A code listed in /Differences reads as null even if the name equals the base encoding's (no glyph-name table): conservative.
- WinAnsi codes are read by winChar as the Decision says (173 is U+00AD, not a hyphen as in PDF.js; the rule skip does not see it).

Checked on public file 09 (check.mjs R1): the same as round 3 ('في' 113 found, 1 left on page 39, no pictures, 15 pages with other changes; 'األهداف' 15 found, 0 left, no pictures).

Doc lines for the docs group
- notes/pdf-output.md (redaction, right-to-left marks): widen reads a glyph's text from the font's ToUnicode; a simple (Type1, TrueType, MMType1) font without one is read too when its encoding is WinAnsiEncoding (codes 32 and up) or MacRomanEncoding (32 to 126), named or as /BaseEncoding, except codes its /Differences lists (encReading, PdfWriter.encDec, F.dec; never F.T, which F.ws depends on). So dots, underscores, hyphens and digits of Word-made files are known: a name over a dotted line no longer turns the page into a picture, and a contents line keeps its leader and page number. Other encodings and two-byte fonts without ToUnicode still give a picture where an occurrence holds such a glyph.
- status.md known gaps: where it says a font that can't say which letters its glyphs stand for, note that simple WinAnsi and MacRoman fonts now can.
- model.md / files.md: nothing in the model; tests/browser/mk_r4w.py is the maker for the group W section of round 4.
- testing.md: section "v1.9.1 fix round 4, group W" (3 rows, part 3, mk_r4w.py); 4 unit cases for encReading (unit count 1267 on this branch).

Verified (second agent): W1 rows fail 3 of 3 and the unit suite stops (encReading not defined) with 9edbe67 streams.js; with the fix 5/5, unit 1267, server 64, part 3 730/730 (mode 3). encDec /BaseEncoding and /Differences dictionary path checked with a pdf-lib scratch script.
