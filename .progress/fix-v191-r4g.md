# fix/v191-r4g: v1.9.1 fix round 4, group G (forms and Fill & Sign)

Goal: G1 (forms-writer.4): Tab goes on from the field a selection took the focus from.

- [x] G1 code (src/objects.js: Sel.from, Tab binding, listeners)
- [x] G1 rows (smoke.js, new section before "review round 1, group C"), seen failing without the fix
- [x] unit 1263, server 64, FOLIO_PART=1 640/0, FOLIO_PART=3 738/0 (mode 3)
- [ ] FOLIO_PART=2 (an earlier run was cut off; rerunning)

Failing first: without the src change 9 rows fail (the eight Tab rows and the window-blur row). The
"click elsewhere" row fails with the pointerdown listener removed, "focus to another control" with the
blur listener removed, and "window lost the focus" with the blur listener's activeElement test removed.

Differences from the Decision: the #desk blur listener ignores a blur that leaves #desk the active
element (the window losing the focus), so switching windows does not lose the place.

## Doc lines for the docs group
- status.md (forms / Fill & Sign): after signing a signature field from the keyboard, Tab and Shift+Tab
  go on from that field, also after Delete or Esc on the signature.
- extending.md or model.md (selection/keys): Sel.from holds the form field a selection took the focus
  from; the Tab binding goes on from it while #desk has the focus; cleared when #desk loses the focus
  to something else or on any pointerdown.
- testing.md: smoke.js has a "v1.9.1 fix round 4, group G" section (part 3).

Next: finish part 2, then report.
