# v1.9.1 fix round 13, group R (redaction)

Goal: the Decisions in helpers/rv191_fixes_r13.md (R1 writer.1, R2 tests.n2, R3 comments), branch from 9de14d6.

- [x] R1: pasteObjs drops ln, lb, fq, fl, an from redaction marks landing on another page (every mode); other paths checked (below)
- [x] R2: mk_r12r.py slope() at 9.7 pt; row (a) texts; ex forced false loses 14 letters (mode 3 and 5), passes with the code (seed unchanged)
- [x] R3: comments of redFindQ, redGlyphMid (redact.js), glyphMarked and redOutM (streams.js); redHides' comment needed no change
- [x] new section (mk_r13r.py, rows a to c): pass in modes 3 and 5; (a) and (c) fail with 9de14d6's objects.js in both, (b) is the guard
- [x] unit 1360/0, server 64/0, browser mode 3: part 1 640/0, part 2 936/0, part 3 881/0

Next: nothing; the main session merges.

## Other paths (R1, step 4)
- Duplicate: same page, moved by 12 pt: no fault.
- Page clipboard and Duplicate page: copy the page with its content, so marks stay over their own text: right.
- Drag to another page (Drag.move, not an owned part): the object lands under the pointer, so x/y change unless the pointer moved by exactly the
  page pitch (to 0.01 pt). Theoretical (needs a pixel-exact drop); not changed. A mark dragged to another page and dropped elsewhere counts as moved.
- Nothing else puts a mark on another page or document (grep of objs.push/objs= in src).

## Doc lines
- R1: a redaction mark pasted on a page other than the one it was copied from (another document, a deleted or other page; any paste mode) loses its
  line data (ln, lb, fq, fl, an; txt stays) and is judged by its shape, as a moved mark is, because the data describes the text it was made from and
  would let the writer keep text under the box. A paste on the copied page (cut or copy) keeps everything. model.md (redaction mark fields),
  notes/pdf-output.md (redaction), decisions.md if it lists paste behaviour.
- R2: round 12's row (a) fixture is at 0.97 em leading (9.7 pt at 10 pt Carlito), testing.md wording "1.0 em" -> "0.97 em".
- R3: comments only. Docs wording "a mark made by an earlier version" is the docs pass's: no released version stored lines on marks.
- New browser section "v1.9.1 fix round 13, group R" (3 rows, mk_r13r.py: r13r-a, r13r-b 4.2 pt higher, r13r-two), in part 3, after round 12's.
