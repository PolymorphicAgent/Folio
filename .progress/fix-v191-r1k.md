# fix/v191-r1k: v1.9.1 fix round 1, group K (keys and the viewer)

Goal: K1 (updatePager hands the focus to an enabled button), K2 (a dialog opened from a popover returns the focus to its anchor), K3 (deskLeftFor centres a narrow page that isn't wholly in view), K4 (a resize during a sortable drag refreshes the card cache).

## Checklist
- [x] K1 viewer.js updatePager
- [x] K2 core.js Dialog.open (pa anchor from ToolOpts.cur or Pop.cur), text.js Pop.open keeps `anchor` on Pop.cur
- [x] K3 viewer.js deskLeftFor
- [x] K4 images.js sortable: 'resize' listener sets st.dirty
- [x] Rows: smoke.js section "v1.9.1 fix round 1, group K" (v93k vars; fixtures tests/browser/mk_r1k.py); A3 row extended (onPen); the B2 row "a one-column document never moves sideways" removed and replaced by the three K3 rows in v93k section (v9b-wide.pdf)
- [ ] mutation checks, full runs

## Gotchas
- K4's row needs a tall window (1800x1700 then 1100x1700): at 900 high card 11 is below the fold and the autoscroll moves the grid.

## Doc lines for the docs group
- decisions/notes: deskLeftFor leaves a page no wider than the desk alone only when it is wholly in view; a wider page keeps the 40 px rule.
- notes: Dialog.open gives the focus back to the anchor of a ToolOpts or generic Pop that held it (Pop.cur.anchor).
- notes: sortable's card cache is also marked dirty by a window resize.
- testing.md: K section rows; mk_r1k.py fixtures.
