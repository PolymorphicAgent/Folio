# fix/v191-w2r: v1.9.1 wave 2, group R (redaction)

Goal: R1 to R5 of the wave 2 decisions file. Branch from chore/final-review at bc89fa4.

## Items
- [x] R1 Arabic: marks from text store their line (ln: [angle, size, rx, ry] per quad, redFromQuads/redLines/redLineOf in redact.js, quadsOf's `lines`); the applier takes only glyphs on that line; a mark with right-to-left text (rtl on the redbox) widens to whole words (space or 250/1000 gap); a font without ToUnicode (two-byte) makes the page a picture.
- [x] R2 unknown-width runs: unknownBox in inPlace (glyph count x 1 em along the writing direction, vertical for -V or WMode 1); touching a mark makes the page a picture.
- [x] R3 redGlyphHit: centre covered, or a third both ways.
- [x] R4 annsHit: a field goes only on a 2 pt overlap both ways; Apply's dialog names fields; toast counts them.
- [x] R5 rasterScale (streams.js) + save.js: a redaction-picture page with a dominant picture is drawn at its pixel size (cap 25 MP), JPEG if DCT/JPX else Flate (canvas._fmt).
- [x] full runs: unit 64/0, server ok, whole suite mode 3 2105 passed 0 failed, mode 5 2104 passed 0 failed. Mutation proof (fixes removed): 9 of the 12 rows fail.

## Tests
- unit block in run_unit_tests.py (after "object outline as a quad").
- smoke.js section "v1.9.1 wave 2, group R" before Stage 7 part 6b; fixtures tests/browser/mkredact2.py.

## Gotchas
- pdfium lists right-to-left lines from the right end.
- Find's own hits get lines in Redact.markHits (redLineOf from TextModel items), so Find (group F) is untouched.

## Doc lines for the docs group
- status.md / pdf-output.md: redaction marks made from text remember their line and take glyphs of that line only; right-to-left marks widen to whole words; a glyph goes when the mark covers its centre or a third of its box both ways; runs with unknown widths count by glyph count x 1 em (vertical for Identity-V) and make the page a picture when a mark touches the extent; a form field goes only on a 2 pt overlap, Apply names them and the toast counts them; a scan redacted into a picture keeps its pixel size (max 25 MP, JPEG for DCT/JPX).
- decisions.md: the R1 to R5 decisions above.
- testing.md: tests/browser/mkredact2.py fixtures.

- Redact.markHits is now slower to mark (reads each hit's line first), so older smoke rows that called it without await before Apply (cafe.pdf redact, ZEBRAWORD, '^2') now await it.

- Review: the smoke apply helper v92rApply now waits for the Redacted toast before reading it (it read an earlier toast when run alone). Rows re-proved: with src at bc89fa4, 9 of 12 fail (each item has a failing row); at HEAD 12 pass.
