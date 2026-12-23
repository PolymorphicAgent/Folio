# v1.9.1 fix round 5, group R (redaction)

Goal: fix R1 to R5 of rv191_fixes_r5.md. Branch fix/v191-r5r from 276593e.

- [x] R1 a Find hit in a right-to-left stretch of a left-to-right run marks the whole stretch (redact.js: rtlStretches, Find.pageHits mq block; unit cases; mk_r5r.py; 6 + 2 guard rows)
- [x] R2 comment on the several-piece anchor
- [x] R3 row: a hit from 2030 into Folio's own edited line
- [x] R4 rows: /Encoding dictionary (BaseEncoding + unused rename; period renamed to /a)
- [x] R5 group T's section no longer calls mkv92u.py

## Done
- Seen to fail: all six R1 rows with redact.js as at 276593e; R3 with markNow using x.pdf; R4 (i) with encDec not reading /BaseEncoding from the dictionary; R4 (ii) with encDec not reading /Differences.
- File 09 (check.mjs R1, mode 3), found / left / pages with other words changed, no page a picture, all equal to round 4b:
  في 113/1 (page 39)/15; األهداف 15/0/1; ها، 27/0/5; ية، 76/0/15; وا، 11/0/0; 2030 121/0/14.
- Unit 1276/0, server 64/0.

## Check pass
- rtlStretches' regex now writes its ranges as \u escapes, as RTL_RE does (the edit had left literal characters, one an invisible U+FEFF, one U+FB1D that Unicode normalising would split).

## Next step
Done: browser mode 3 part 3 772/0, part 1 640/0, part 2 936/0. Nothing left but the main session merge.

## Gotchas
- A digits-only hit has no right-to-left letter, so its redbox gets no rtl flag: the box over the whole stretch takes its glyphs by the glyph rule alone.
- page.py must run with the tests venv python (PIL).

## Doc lines for the docs group
- status.md (the known gap on Find in a left-to-right run, about line 33): replace with: In a mostly left-to-right line (PDF.js reads it as left to right), a Find hit that lies in or overlaps a right-to-left stretch is marked over the whole stretch: the phrase's other words and the digits beside it go with it (leading digits left in place, as in 'Phone: 555-1234' before a Hebrew name, too). Find's highlight stays the estimate and can sit on another word of the phrase.
- notes/pdf-output.md (redaction, Find marks): pieces in right-to-left items are widened to the whole item; pieces in other items to the right-to-left stretches they overlap (rtlStretches, the pure block Right-to-left anchors: a run of characters that are no left-to-right letters, holding a right-to-left character, trimmed from its first letter or digit to its last letter, digit or mark), whatever the hit's own characters are; anchored hits are unchanged.
- decisions.md: v1.9.1 round 5: the whole mixed stretch is taken (same trade-off as round 4's R2).
- testing.md: tests/browser/mk_r5r.py (one-run English lines with Hebrew in visual order; round 4's group W case (a) with /Encoding dictionaries); round 4's group T section takes garden.pdf from page.py's folder (D7), not mkv92u.py (mkv92u.py makes vert.pdf; see text.n4).
