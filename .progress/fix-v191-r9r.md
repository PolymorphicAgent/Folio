# v1.9.1 fix round 9, group R (redaction)

Goal: the Decisions in helpers/rv191_fixes_r9.md (stage 1: R1, R2's pure part, unit cases of R1, R2, R6; stage 2: the rest).

## Checklist
- [x] R1 (pure block "Exact text positions": step test, bracket loop, end check, stray, drifts)
- [x] R2 pure part (redFindQ, redHides, redFromQuads fq/fl)
- [x] R1/R2/R6 unit cases (all seen failing by mutation: each R1, R2 and R6 case fails with its branch removed; the 0.6 em single-step case is a guard of the step test). 1334 passed
- [x] R1 item 6, R2 app part, R3, R4 (stage 2)
- [x] R5 rows (section v102r, mk_r9r.py), round 8 rows (tests.8), R7 comments. Section 19/0, round 8 + 9 45/0 in modes 3 and 5
- [x] fail-first: faeab7d's src fails every new row but the (h) guards; mutations (view origin, getPage(1), one copy, no password, no drift rule, no fq, first box dropped, no fallback) each fail their rows
- [x] full runs: unit 1334/0, server 64/0, browser mode 3 part 1 640/0, part 2 936/0, part 3 844/0
- [x] public check: file 09 unchanged from round 8 (found/left/pages changed: 113/1 (p39)/15; 15/0/1; 27/0/5; 76/0/15; 11/0/0; 121/0/14; no pictures). File 03: 'your' 3519 before and after redacting 'income' (1460 marks); marking and applying 'your' then leaves none (pdfium). Pages 15, 43, 78, 87, 113 are saved as pictures when 'your' is marked, the same at faeab7d

## API for stage 2
- `exactBoxes(...)` now returns `{boxes, span, drifts}`. `drifts(k)`: item k's run is matched and has a glyph (not a bare mark or space) more than 0.35 size off its baseline. In pageHits: a right-to-left hit whose run drifts gets an = null in both anchor cases (R1 item 6); `ps[0].k` / `x.k` is the k.
- `redFromQuads(quads, lines, fq, fl)`: fq = Find's estimate quads (page space, x.quads or x.pdf.quads), fl = their lines (x.lines / x.pdf.lines, objects {ang,size,bx,by} as quadsOf gives). Stored as `o.fq` (box units like q; may lie outside 0..1) and `o.fl` (like ln: [ang,size,rx,ry]; only when lengths match), and `o.lb` whenever ln or fq. Pass fq only when the mark is placed from the glyphs (x.mq / x.pdf.mq).
- `Redact.mark` must carry `fq` and `fl` to the redbox (beside ln, lb).
- `redFindQ(o)` -> [{q, ln}] (page space; ln [ang,size,x,y] or null) for one black box: fq/fl while lb still matches (not moved, resized or turned), else redQuads/redLines.
- `redHides(M, quads, lines)`: M = `p.objs.filter(o=>o.type==='redbox').flatMap(redFindQ)`; quads/lines = the hit's estimate (pdf.quads, pdf.lines). Replaces `redHit(p,pdf.quads)` in pageHits' add() only; redHit stays.

## Doc lines (docs pass)
- R1: a line that drifts in small steps (a slightly skewed per-word layer) now matches; glyphs more than 0.35 size off the baseline get boxes of their own; a drifting right-to-left run is marked whole (not anchored); a run that can't be matched is still marked along its first baseline. A run followed by a glyph set back by a TJ number now matches (end check +0.25 size).
- R2 (model.md): marks and black boxes of Find marks placed from glyphs carry fq, fl (Find's estimate, box units). After Apply, Find compares its estimate with each mark's kept estimate, line by line. Text a mark took beyond the hit's own estimate (a right-to-left run's union, a fallback bar) can still be listed.
- Tests: unit 1334 passed, 0 failed (stage 1). New cases in the "fix round 8" exact-positions block and a new R2 block in tests/run_unit_tests.py; no new names to register (the functions live in already-extracted blocks).

## Stage 2 notes
- R4 deviation: after a drag ends, a change that leaves every page's JSON as it was before placing (Esc undid the drag; History.revert makes new page objects and reruns Find) places the marks again (once) instead of 'The document changed'. Without this row (g)'s Esc case can't make the marks.
- Next step: none; stage 2 is done (the independent check follows).

## More doc lines (stage 2)
- R3: while Mark for redaction places the marks, Apply redactions and every download or export say 'Wait for the marks to be placed, then try again.'
- R4: the marks wait for a drag to end; an undone drag (Esc) keeps them, a completed one stops with 'The document changed. Mark the results again.'
- Tests: new section 'fix round 9, group R' (19 rows, mk_r9r.py); round 8 rows check what stands where the word was (testing.md's 'pass by the luck of the estimate' for (g)'s line with Hebrew is wrong: c2d3960 leaks 'V' there).

## Independent check
- Read the diff against the Decisions; only a comment fixed (drifts counts punctuation off the baseline too).
- Rounds 8 and 9 alone: 45/0 in modes 3 and 5. faeab7d's src: 12 new rows fail. First ltr glyph box dropped: round 8's Li, number and (b) rows fail (the Vq row is unmatched, so it is proved with the fallback off: 'V' is left). View origin ignored: both offset rows fail.
- Next step: none.
