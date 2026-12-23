# fix/v191-r4br (v1.9.1 fix round 4b, group R: redaction)

Goal: R3 of helpers/rv191_fixes_r4b.md: a Find hit whose letters all lie in one run is anchored by that run.

- [x] R3 code (Find.pageHits; commit 398c073)
- [x] mk_r4br.py and group R section in smoke.js
- [x] rows seen failing with 4801702's redact.js (both), passing with the fix
- [x] unit and server 64/0; browser mode 3: part 1 640/0, part 2 936/0, part 3 752/0
- [x] check.mjs R1 on file 09 (no page a picture): 'ها،' 27/0 left/5 pages with other changes; 'ية،' 76/0/15; 'وا،' 11/0/0; 'في' 113/1 (page 39)/15; 'األهداف' 15/0/1

Done. Nothing left.

Note on file 09 page 33 ('ها،'): it stays among the changed pages. It is not a comma in a run of its own: the runs are in content order, not reading order, so the
match joins the end of one run to the start of the run to its RIGHT (the two pieces are at opposite ends, two quads). The Decision's one-quad condition keeps
round 4's whole-run mark. Page 5 ('ية،') dropped out (16 pages with other changes to 15).

Doc lines for the docs group:
- status.md (Redact, known gap): replace "runs over two runs of text, a comma in a run of its own included" with "has letters in two runs of text"; a right-to-left
  hit whose letters all lie in one run, with punctuation in runs of its own beside it (one box on one line), is anchored by that run.
- notes/pdf-output.md (True redaction): Find.pageHits also anchors a hit of several pieces (no text objects, one quad) when exactly one piece holds letters,
  right-to-left ones, and the others only punctuation, symbols and spaces: rtlAnchor over that piece's item and quadsOf's text of it alone. The other runs'
  punctuation goes only where the box covers it.
- testing.md: section "v1.9.1 fix round 4b, group R" (2 rows, part 3), fixture tests/browser/mk_r4br.py. files.md: the maker, if makers are listed.
