# Progress: v1.1.5 The audit's standalone fixes, part 3: interaction (fix/audit-interaction)

Branch `fix/audit-interaction`, worktree `.worktrees/fix-audit-interaction`. The plan is this version's section of docs/roadmap.md (copied below as the checklist); the items' causes and fix sketches are in docs/audit-2026-12.md (section "Standalone app bugs"). CLAUDE.md's rules apply.

## Goal
A third of the audit's standalone list, each fixed with a regression check where the harness can reach it (a unit check for pure logic, otherwise a browser check in tests/browser/smoke.js). An item found not to be a bug moves to the audit's "Refuted" list with the reason, and is unticked here with a note.

## Checklist (from docs/roadmap.md), in the groups the agents take in turn
Group 1, pointer, hit boxes and undo history:
- [ ] S-measure-26 A measurement's whole padded box catches clicks in Select (src/head.html)
- [ ] C3-8 The rubber band (dragBox) and pointercancel (src/pagetools.js)
- [ ] C1-5 Redo cleared by an unchanged crop or a cancelled drag (src/imgtools.js)
- [ ] C1-6 The bookmark group added after an undone insert, outside undo history (src/view2.js)
- [ ] C1-7 Paste image onto a page that's gone after the await (src/imgtools.js)

Group 2, turned pages:
- [ ] C1-3 Destinations with a y offset on pages turned 90 or 270 degrees (src/viewer.js)
- [ ] C1-4 Dragging objects onto a page with a different rotation (src/objects.js)
- [ ] C3-5 Signing into a Forms field on a turned page (src/fillsign.js)
- [ ] C3-6 The form tool's ghost on turned pages (src/forms.js)

Group 3, text editing:
- [ ] C2-4 Re-editing an already edited line ignores rotation (src/edittext.js)
- [ ] C2-9 TextEdit.done undoes the wrong history entry (src/text.js)
- [ ] C2-10 Pasting huge text (src/text.js)
- [ ] C2-11 Unhandled TextModel rejections (src/edittext.js)

Moved to v1.6.0 (Measure's drags are rewritten there): C2-5, C2-7, C2-8. Not this branch.

Wrap-up (the agent's part; the main session does the merge prep):
- [ ] Unit, server and browser suites pass (counts below)
- [ ] docs/status.md and docs/notes/ updated where behavior changed; docs/decisions.md for any choice the user should know about

## Done
(nothing yet)

## Next step
Group 1: read the audit entries for S-measure-26, C3-8, C1-5, C1-6 and C1-7, then fix S-measure-26.

## Gotchas
- Run the suites from this worktree's tests/ folder: `npm run setup` once, then `npm run unit`, `npm run server`, `npm run browser` (about five minutes; run it in the background).
- Another lane (v1.1.3, fix/audit-data) works in .worktrees/fix-audit-data at the same time: stay in this worktree.
