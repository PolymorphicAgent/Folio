# v1.9.1 fix round 4, group T (text)

Goal: T1 (a turned edit is never written into its line upright), T2 (the autosave-off rows wait for a save being written).

- [x] T1 (src/streams.js: the TextEdit.done wrapper's re-key line and the covers loop; 3 rows in smoke.js "fix round 4, group T")
- [x] T2 (round 1's T1 press row and round 2's T2 row wait for Lib.chain)
- [x] suites: unit 1263/0, server 64/0; browser mode 3 parts 1 640/0, 2 936/0, 3 730/0

Next step: none, the group is done.

Differences from the Decision:
- T1: a kept edit's cover is levelled by keepLine (rot 0) while the edit keeps the line's own tilt (0 to 0.5 degrees), so the
  literal condition would stop writing such an edit into its line. For a levelled cover (cv.ci) a difference of up to 0.5
  degrees is not a turn (both places). A third row guards it (it fails with the literal condition: the edit loses inl and is
  saved at the end of the content).
- Seen, not changed (old): lines tilted the other way (ang -0.5 to 0 gives normDeg 359.x) are never kept by the edit, because
  editRuns' pre-pass and unkeepPlan test Math.abs(normDeg(ang))>0.5.

Failing first:
- T1: streams.js at 9edbe67: rows (a) and (b) fail (35 passed, 2 failed; the kept-tilt row passes, it guards the fix). With the
  literal condition (turn===0 only): the kept-tilt row fails (36, 1).
- T2: a 5x CPU throttle alone left no write in flight at Esc here (both versions passed). With a write held 4 s in LibDB.tx
  and in flight at setAuto (scratch copy of the two rows): without the wait 3 of 3 fail for each row (busy at Esc, dirty),
  with it 3 of 3 pass.

Doc lines for the docs group:
- docs/notes/text-and-fonts.md, "Edits written into the original text operation (inPlace)": the key is set again only while the
  edit's rotation is its cover's (a kept edit's levelled cover allows the line's own tilt, up to 0.5 degrees), and the writer
  checks the same, so a turned edit is drawn as its own text, turned (also one stored with a key before v1.9.1). inlA and inlS
  stay, so turning it back and changing it writes it into the line again. styleKey has no rotation on purpose (stored inlS).
- docs/testing.md: group T's round 4 section (v96t; its tilted-line PDF is made in the section); round 1's T1 press row and
  round 2's T2 row now wait for Lib.chain after setAuto(false).
- status.md: nothing (a fix). decisions.md: nothing.

Independent check (after ab6e050):
- Repaired: the round 4 section now makes its own garden.pdf (mkv92u.py), so it runs alone (223bfda).
- Proven again: T1 rows (a) and (b) fail with streams.js at 9edbe67; the kept-tilt row fails with the literal condition; both
  T2 rows fail without the wait with a write held in flight, and pass with it (28/0).
- unit 1263/0, server 64/0, browser mode 3 part 3 730/0.

