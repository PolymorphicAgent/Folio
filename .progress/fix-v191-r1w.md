# fix/v191-r1w: v1.9.1 fix round 1, group W (the writer)

**Goal:** W1 to W7 of the main session's decisions (rv191_fixes_r1.md, group W).

## Checklist
- [x] W1 sigSigned: a throw or a null open() returns false and caches nothing
- [x] W2 page labels: pageLabels passes null for an unlabelled page; pageLabelRuns continues the run before it
- [x] W3 noStruct(plan,ctx,null) for non-base pages when the tree stays; dropStructKeys in Out.parts
- [x] W4 dedupeDoc: ap() follows a ref to a state dictionary; direct /Annots entries are visited
- [x] W5 notes.picRed / picInk (pictured stays the total); noteBits gives one sentence per reason; flatten.js resets them
- [x] W6 saveCs waits for the Saved toast in the same Promise.all as the download; CS4 and CS8 require it
- [x] W7 C2: waits for [data-sig] / for src.signed to settle
- [x] runs (mode 3): unit 1239 passed; server 64 passed; part 3 585 passed 0 failed; part 2 934 passed 1 failed (EBN3, a pointer-timing row of the Eraser's comment section, nothing the writer touches; not rerun alone: its section needs fixtures made earlier in the run; not checked at 7850cfb). Failing-first: W1..W5 rows all failed with src/save.js and flatten.js at 7850cfb (6 rows); W6 and W7 are waits, not shown failing.

## Tests
Unit: two pageLabelRuns cases. Browser: section "v1.9.1 fix round 1, group W" (rows W1..W5) before the v1.8.0 step 2c anchor, fixtures from tests/browser/mk_r1w.py.
Scratch run: tests/browser/_v191-r1w.js (never committed).

## Doc lines for the docs group
- decisions.md / notes pdf-output.md: a failed signature check (library not loaded, parse error) is not remembered; only a finished parse is cached on the source.
- pdf-output.md: page labels: a page with no label of its own (inserted blank page, PDF without /PageLabels) continues the run before it (same style and prefix); after a run of names or with no run before, its position.
- pdf-output.md: with a base that keeps its structure tree, pages that aren't the base's own (copies, repeats) lose /StructParents and their annotations /StructParent; Split's parts lose them on every page.
- pdf-output.md: dedupeDoc keeps the appearance streams behind an indirect /AP state dictionary and of annotations held directly in /Annots apart per copy.
- status.md/pdf-output.md: the picture note gives one reason a page: redaction, then erased Chrome ink, then edited PDF images ("a redacted page was saved as a picture", "a page with erased ink was saved as a picture"); notes.pictured stays the total.
- testing.md: smoke.js section "v1.9.1 fix round 1, group W", maker mk_r1w.py; saveCs reads the Saved toast with the download and CS4/CS8 need it.
