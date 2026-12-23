# fix/v191-r7r: v1.9.1 fix round 7, group R (redaction)

Goal: R1 to R4 of helpers/rv191_fixes_r7.md (made from bbe3118).

- [x] R1: brackets PDF.js drops (Find.lostBrackets, whole item); rows (a) to (d) and guard (e)
- [x] R2: keep flag, quadsOf skips the whitespace trims; rows (f), (g)
- [x] R3: rtlStretches end keeps R/AL/AN punctuation; rows (h), (i)
- [x] R4: comment above rtlStretches
- [x] unit 1282/1282, server 64/64, rows failing without the fix, guard mutation, mode 5 section, file 09
- [x] mode 3: part 3 801/0, part 1 640/0, part 2 936/0 (on 69fb439)

Next: nothing; the group is done.

## Seen
- At bbe3118, mode 3: (a) (b) (c) (d) (f) (g) (h) (i) fail, guard (e) passes. Mode 5: the R1 and R3 rows fail, (f) and (g) pass (the stand-in moves no space).
- Guard (e)'s two rows fail when lostBrackets returns drawn>0.
- Unit: the Arabic-question-mark stretch case and both quadsOf keep cases fail at bbe3118.
- (b): at bbe3118 the search for the first word fails; the last word goes there by the drift.
- File 09: identical to round 6 (في 113/1 on page 39/15 pages, األهداف 15/0/1, ها، 27/0/5, ية، 76/0/15, وا، 11/0/0, 2030 121/0/14; no pictures).

## Gotchas
- A stretch's ends are still Find's estimate (only the whole run's ends are exact). In the longer first form of row (i)'s line the box ended 0.17 pt
  short of a one-letter first word ('أ', drawn rightmost), which then stayed even with the fix. The row uses a shorter line ('He wrote (...) in the margin.').
  Likewise round 6's and R2's one-letter words depend on the estimate being within the letter's width. Not fixed here (outside R1 to R4).

## Doc lines
- status.md / notes (pdf-output or text-and-fonts, the stretch rule): on a page where PDF.js dropped a '<' or '>' from a run that holds right-to-left
  text (it draws more of them than its text has: Find.lostBrackets, from the operator list against the text content, once per page data), a Find hit in
  any left-to-right run with right-to-left text on that page marks that whole run (often the whole line). Accepted cost. A doubled (fake bold) bracket or
  an operator list that fails counts as lost too.
- A stretch-widened or whole-run segment keeps its leading and trailing spaces (quadsOf's keep flag): a moved space is drawn at the stretch's other end.
- A stretch ends at its last letter, digit or mark, or at later punctuation PDF.js types right to left (R, AL, AN: Arabic question mark and semicolon,
  Hebrew geresh and maqaf; not the Arabic comma).
- Known gap: a stretch's ends come from the canvas estimate, so a one-letter word at a stretch's far end can stay when the estimate is off by more than
  the letter's width.
- testing.md: v1.9.1 round 7 group R section (mk_r7r.py): rows (a) to (d) lost brackets, two guards (e), (f) and (g) a one-letter word at the stretch's
  end, (h) and (i) Arabic question marks; each line is checked to be one left-to-right item, and in (a) to (d) that its str has no '<' or '>' (both modes).
  Mode-aware: (f) and (g) exercise the fix in mode 3 only (in mode 5 they check the result alone). Unit suite 1282 (4 new cases).
