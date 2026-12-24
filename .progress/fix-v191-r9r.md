# v1.9.1 fix round 9, group R (redaction)

Goal: the Decisions in helpers/rv191_fixes_r9.md (stage 1: R1, R2's pure part, unit cases of R1, R2, R6; stage 2: the rest).

## Checklist
- [x] R1 (pure block "Exact text positions": step test, bracket loop, end check, stray, drifts)
- [x] R2 pure part (redFindQ, redHides, redFromQuads fq/fl)
- [x] R1/R2/R6 unit cases (all seen failing by mutation: each R1, R2 and R6 case fails with its branch removed; the 0.6 em single-step case is a guard of the step test). 1334 passed
- [ ] R2 app part, R3, R4, R5 rows, R7 comments, runs, public check (stage 2)

## API for stage 2
- `exactBoxes(...)` now returns `{boxes, span, drifts}`. `drifts(k)`: item k's run is matched and has a letter/digit glyph (not a bare mark or space) more than 0.35 size off its baseline. In pageHits: a right-to-left hit whose run drifts gets an = null in both anchor cases (R1 item 6); `ps[0].k` / `x.k` is the k.
- `redFromQuads(quads, lines, fq, fl)`: fq = Find's estimate quads (page space, x.quads or x.pdf.quads), fl = their lines (x.lines / x.pdf.lines, objects {ang,size,bx,by} as quadsOf gives). Stored as `o.fq` (box units like q; may lie outside 0..1) and `o.fl` (like ln: [ang,size,rx,ry]; only when lengths match), and `o.lb` whenever ln or fq. Pass fq only when the mark is placed from the glyphs (x.mq / x.pdf.mq).
- `Redact.mark` must carry `fq` and `fl` to the redbox (beside ln, lb).
- `redFindQ(o)` -> [{q, ln}] (page space; ln [ang,size,x,y] or null) for one black box: fq/fl while lb still matches (not moved, resized or turned), else redQuads/redLines.
- `redHides(M, quads, lines)`: M = `p.objs.filter(o=>o.type==='redbox').flatMap(redFindQ)`; quads/lines = the hit's estimate (pdf.quads, pdf.lines). Replaces `redHit(p,pdf.quads)` in pageHits' add() only; redHit stays.

## Doc lines (docs pass)
- R1: a line that drifts in small steps (a slightly skewed per-word layer) now matches; glyphs more than 0.35 size off the baseline get boxes of their own; a drifting right-to-left run is marked whole (not anchored); a run that can't be matched is still marked along its first baseline. A run followed by a glyph set back by a TJ number now matches (end check +0.25 size).
- R2 (model.md): marks and black boxes of Find marks placed from glyphs carry fq, fl (Find's estimate, box units). After Apply, Find compares its estimate with each mark's kept estimate, line by line. Text a mark took beyond the hit's own estimate (a right-to-left run's union, a fallback bar) can still be listed.
- Tests: unit 1334 passed, 0 failed (stage 1). New cases in the "fix round 8" exact-positions block and a new R2 block in tests/run_unit_tests.py; no new names to register (the functions live in already-extracted blocks).

## Next step (stage 2)
R2 app part (pageHits add(): redHides; markNow: fq/fl; Redact.mark carries them), R1 item 6 (an=null when X.drifts(k)), R3, R4, R5 rows, R7, runs, public check.
