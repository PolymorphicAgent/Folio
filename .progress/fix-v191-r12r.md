# v1.9.1 fix round 12, group R (redaction) - stage 1

Goal: Decisions in helpers/rv191_fixes_r12.md (R1-R4; R5 rows, full runs and public check are stage 2). Base c063279.

Checklist:
- [x] R1 matcher.n1: redOutM ex, glyphMarked middle test only for marks Find didn't place, comments (redOutM, glyphMarked, redGlyphMid)
- [x] R2 find.2: redFindQ own, redHides, comments, 4 unit cases
- [x] R3 tour intro and step 2, panel note, Redact.cutText's two comments (no test read the old texts)
- [x] R4 tests.n3, n4, n5, each seen to fail
- [x] R1's check: round 10 (a) row fails again with redOnLine margin 0.35 (17/1); round 11 (b) rows pass
- [x] unit 1360 passed, 0 failed (was 1356: +4 R2 cases)

Done: stage 1 complete. Next: stage 2 (R5 in smoke.js + tests/browser/mk_r12r.py, full runs, public check).

## What was seen to fail
- n5: redHides' first-end check removed -> 1 unit case fails (1359/1).
- R2 unit: c063279's redact.js -> the 'carries own' and 'drifted estimate' cases fail (1358/2).
- n3: redMoved returning false -> both reworded round 1 R2 rows fail (7/2); unchanged code passes.
- n4: glyphMarked's line test removed -> the tall row fails (only the third line left, 15/1); unchanged passes.
- R1 check: redOnLine 0.36 -> 0.35 -> 'R r10 (a)' fails ('city' stays in the saved text); 17/1.
- Sections r1, r10, r11 on the finished code: 39/0 (mode 3). ok() prints only failures.

## Stage 2: how each change shows in a browser row
- (a) R1: needs a new fixture (mk_r12r.py). The reviewer's realC.pdf page 5 (maker skewreal.py in rr12_merge_keep): Carlito 10 pt on 10 pt leading,
  one upright Tm per word, 0.5 degrees slope (0.5 to 1.5 degrees gave hits in 0.6 to 3.9% of marks; leading 1.1 and up gave none). Find 'the',
  Mark for redaction, Apply, Download: with 74425c9's streams.js the 'May' above a 'the' reads 'y'; 6718ffa and the fix keep it. To check that the
  fix is really what keeps it, make ex always false in redOutM and see the row fail. Unit suite has no case for redOutM (streams writer).
- (b) R2: r11r-drift.pdf (mk_r11r.py drift(), DejaVu 11 pt Hebrew, baseline y 700) works as it is. r11r.json's drift gives N, B, bx=72.83, bw=35.46.
  Mark text tool (redtext), mouse drag at PDF y 703 from bx+1 to bx+bw-1 (mark x 71.1 w 35.7, ln set, no fq, no an; its txt reads 'של' because the
  text is placed by the estimate), Apply, then Find N: New code 1 hit (estimate quad x 45 to 106.7), c063279's redact.js 0 hits. Stage 1 ran exactly
  this probe (scratch section, not committed). Add the saved-file check (N whole, B gone).
- (c) R3: Tour.fresh(), page 9 of 11 is Redact (find it by 'Remove private information for good' and 'Choose Mark area' in its text); intro
  ends '...redaction deletes the text and pictures underneath.', step 2 'Choose Mark area and drag a box around the whole signature.'; make a mark
  (redarea), press v, click '#pages .ob-red': .op-note reads 'Marked, not yet removed. Choose Apply redactions to black it out and remove the
  text and pictures underneath.'

## Screenshots (SHOTS=1, main checkout tests/.cache/shots)
v191-r12r-tour-redact-1400.png, v191-r12r-tour-redact-2560.png (the tour's Redact page with a mark selected; panel note visible).

## Doc lines for the docs pass
- R1: the writer's middle test (a glyph off a mark's line goes when the mark covers its middle, round 11) now applies only to marks Find didn't place
  (a Mark text drag, or a mark from an earlier version): redOutM carries ex (fq or an) for Find's. Why: placed from the glyphs, a Find mark keeps all
  its glyphs within 0.35 em of its lines, and on a sloping page at about 1.0 em leading its box can stand 0.35 em off the found word and took letters
  of the line above. Round 10's 0.36 margin of the line test again decides for Find marks (round 10's (a) row guards it again). Accepted known gap,
  back as before round 11: a Find mark over a run that can't be matched and drifts is stretched along its first baseline, so a found word off that
  line can stay. Accepted: a drag's box stays level with a sloping run's start, so on tight leading it takes what it visibly covers on the line above
  or below.
- R2: after Apply, a Mark text drag's box (or a Find mark from an earlier version: a line but no fq or an) hides a right-to-left hit only when it holds
  the hit's whole runs from end to end, like an area box; Find's own marks and Latin hits are judged as before. Accepted: a right-to-left word such a
  drag took stays listed unless the box holds its whole run (a listed word that is gone is harmless; a missed word that stays is not).
- R3: tour Redact intro '...redaction deletes the text and pictures underneath.', step 2 'Choose Mark area and drag a box around the whole
  signature.', the panel note '...remove the text and pictures underneath.' Any doc quoting the old texts needs the new ones. cutText comments reworded.
- R4: round 1's two R2 rows now use o.h+=0.5 and o.y+=0.5 (names reworded); round 11's tall row is at 0.75 em leading (mk_r11r tall(), 8.2 pt).
- Unit count 1360 (was 1356). New browser section: stage 2.
