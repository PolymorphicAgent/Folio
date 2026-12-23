# v1.9.1 fix round 4, group R (redaction)

Goal: helpers/rv191_fixes_r4.md, "Group R" (branch fix/v191-r4r from 9edbe67). DONE.

- [x] R1: Find hits with punctuation are anchored by their letters (663add6)
- [x] R2: any other right-to-left Find hit is marked over its whole run (663add6)
- [x] rows: unit 4 new or changed cases fail at 9edbe67, browser 6 rows fail at 9edbe67; all pass with the fix
- [x] unit 1267/0, server 64/0, parts (mode 3): 1 640/0, 2 936/0, 3 732/1 (the failure: "Replace what's here says what goes..." in Stage 7 part 5b, backup restore,
      code this branch doesn't touch; its sections rerun alone 17/0, so load)
- [x] check.mjs R1 on public file 09: 'في' 113 found, 1 left (p39), no pictures, other words changed on 15 pages (as round 3); 'األهداف' 15, 0 left (1 page);
      'ها،' 27, 0 left (5 pages); 'ية،' 76, 0 left (16); 'وا،' 11, 0 left (0); '2030' 121, 0 left (14, splits only: words added, none gone); no pictures anywhere

Note for the main session: a punctuation hit whose comma stands in a run of its own can't be anchored (two items), so R2 marks both whole runs
(file 09 pages 5 and 33: a whole line or half line goes). By the Decision; a later refinement could anchor by the one item that holds all the letters.

Next: nothing.

## Doc lines for the docs group
- status.md (Redact row, known gap; replaces the part of M1 that named Find hits): a right-to-left Find hit that can't be anchored to its text (it holds digits or
  Latin letters, or runs over two runs of text, a comma in a run of its own included) is marked over the whole of each run it lies in, so the whole run goes.
  Only a Mark text drag still takes every word its box touches (M1, accepted). Find hits with punctuation (a comma, a full stop) in right-to-left text are
  anchored by their letters (status.md's "one run of right-to-left letters" now reads "right-to-left letters, with or without punctuation").
- notes/pdf-output.md (True redaction): rtlAnchor anchors a hit whose skeleton has a right-to-left letter and otherwise only punctuation or symbols; the key is
  the letters alone, and rtlPick compares rtlLetters of the mark's text. Any other right-to-left hit carries `mq` (quadsOf over each right-to-left item it
  touches, whole), which markNow uses for the mark; Find's highlight stays the estimate. The writer is unchanged.
- decisions.md (Redaction, Claude's choice): an unanchored right-to-left Find hit takes its whole run rather than risk leaving the found text.
- model.md (Find's hits): such a hit's PDF part also has `mq: {quads, lines}` (on the hit, or `pdf.mq` for a hit with objects).
- testing.md: group "v1.9.1 fix round 4, group R" (part 3), fixtures tests/browser/mk_r4r.py (long right-to-left lines with inflated /W: the word with '،' or '.'
  among two without; '2030' and 'PDF' inside one run with a line below); unit cases for rtlAnchor and rtlPick with punctuation.
