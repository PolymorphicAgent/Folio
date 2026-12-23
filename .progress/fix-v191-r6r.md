# v1.9.1 fix round 6, group R (redaction)

Goal: R1 (rtlStretches keeps the punctuation PDF.js moved to the stretch's front), R2 (test waits for Find), R3 (guard row for a Latin hit in a Hebrew line).
Base: fb3744c. Decisions: helpers/rv191_fixes_r6.md (group R).

- [x] R1: src/redact.js rtlStretches and its comment, per the Decision; unit cases; tests/browser/mk_r6r.py; section "fix round 6, group R" rows (d)-(g)
- [x] R2: v98rFind waits for F.busy/F.stale; the new section's helper likewise
- [x] R3: round 5's guard loop also runs Levi and behalf on r5r-a.pdf
- [x] Runs: unit 1278, server 64, browser part 3 (mode 3) 787 passed, 0 failed; check.mjs R1 on file 09
- Done. Nothing left.

Change from the Decision: row (g)'s name is 'שרה יו', not a two-word name with a wide last word. With 'שרה כהן' the box, shifted by the moved
space and comma (about 7 pt), still touched כהן and the row passed at fb3744c. 'יו' (about 5 pt) is narrower than the shift and stays there.

Failing first: with fb3744c's redact.js rows (d)-(g) fail (15 passed, 4 failed in the scratch run). R2: with TextModel.get delayed 400 ms the four
guard rows fail without the wait and pass with it (the delayed run then stops in the edited-line row, whose fixed waits don't allow the delay).
R3: with the overlap test in Find.pageHits changed to true, the Levi and behalf rows fail.

The one-letter word after the name went with it in (d), (e) and (g) (the accepted cost).

File 09 (found / left / pages with other words changed): 'في' 113/1 (page 39)/15; 'األهداف' 15/0/1; 'ها،' 27/0/5; 'ية،' 76/0/15; 'وا،' 11/0/0;
'2030' 121/0/14. No pictures. The same as round 5.

## Doc lines for the docs group
- status.md (right-to-left and vertical text, the sentence on a Find hit in a right-to-left stretch of a left-to-right run): the stretch includes the
  punctuation and spaces PDF.js moves to its front when a one-letter Latin word ('a', 'I') follows. Accepted: an opening bracket or a second space
  before the name goes with the stretch, and the box can reach the one-letter word after it, which may go too.
- status.md, known gap: when there is no space between the Latin word before and the name ('Gal(<name>), a', 'Cohen,<name>, a'), or the first space
  there is itself one of the moved characters, the moved characters stay outside and the mark can miss up to their width.
- notes/pdf-output.md (redaction of right-to-left stretches), if it describes rtlStretches: PDF.js 3.11's bidi N1 step reads types[end+1] for the
  character after the next strong one, so neutrals before a one-letter Latin word become R and move to the stretch's front in the str. The start
  of a stretch: the item's start keeps all the lead; otherwise everything after the lead's first space; with no space, the first letter or digit.
- testing.md: v1.9.1 fix round 6, group R: section in part 3 (variables v99r), maker tests/browser/mk_r6r.py (uses mk_r5r.py's line), four rows
  (d)-(g); round 5's guard loop now also runs 'Levi' and 'behalf' on r5r-a.pdf (four guard rows), and v98rFind waits until F.busy and F.stale
  are false; two new rtlStretches unit cases, and the bracket case now expects the '('.
