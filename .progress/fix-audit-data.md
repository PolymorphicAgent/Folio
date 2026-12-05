# Progress: v1.1.3 The audit's standalone fixes, part 1: data and privacy (fix/audit-data)

Branch `fix/audit-data`, worktree `.worktrees/fix-audit-data`. The plan is this version's section of docs/roadmap.md (copied below as the checklist); the items' causes and fix sketches are in docs/audit-2026-12.md (section "Standalone app bugs"). CLAUDE.md's rules apply.

## Goal
A third of the audit's standalone list, each fixed with a regression check where the harness can reach it (a unit check for pure logic, otherwise a browser check in tests/browser/smoke.js). An item found not to be a bug moves to the audit's "Refuted" list with the reason, and is unticked here with a note.

## Checklist (from docs/roadmap.md), in the groups the agents take in turn
Group 1, stored copies:
- [x] C4-3 Restore › Replace empties the library before reading the backup (src/backup.js)
- [x] C4-5 Undo and redo of a password change and Folio's stored copy (src/protect.js)

Group 2, tabs, parking and saving:
- [x] C4-1 Switching tabs during a save can blank the parked document's tab (src/docs.js)
- [x] C4-2 Closing a background tab whose last save failed discards the document (src/docs.js)
- [x] C4-9 A throw while packing a background document aborts "save all" (src/docs.js)
- [x] C1-2 Images to PDF over a clean document leaves a ghost tab (src/images.js)

Group 3, other browser tabs, fonts' storage, a licence:
- [x] C4-4 A document removed in one browser tab comes back without its files when another tab saves it (only this part; two tabs saving one document, last save wins, is documented and refuted)
- [x] C2-6 Failed font writes reported as saved; one unreadable stored font stops the rest (src/fonts.js)
- [x] S-infra-38 Caladea's licence in tools/twins.py's comments

Group 4, feedback privacy:
- [x] C4-6 An old unsent draft replaces the error text from "Report this" (src/feedback.js)
- [x] C4-7 fbScrub only knows the open documents' current names (src/feedback.js)

Wrap-up (the agent's part; the main session does the merge prep):
- [x] Unit, server and browser suites pass (unit 263, server 29, browser 368 passed + 1 known S-cid-1)
- [x] docs/status.md and docs/notes/ updated where behavior changed; docs/decisions.md for any choice the user should know about

## Done
- Group 1: C4-3 (Backup.apply reads and writes each document first, then removes the rest of the library in Replace; a document that can't be read keeps its copy here) and C4-5 (History.step wrapper in protect.js calls Protect.store when undo/redo changes App.protect). Checks in smoke.js part 3 (both fail without the fix).
- Group 2: Docs.activate/close serialized (Docs.sw, _activate/_close), park() bails if App changed (C4-1); close of a parked tab saves first and asks via closeOk on failure (C4-2); pack throw caught, saveAll per-entry catch (C4-9); images guard no longer skips confirmDiscard for a clean doc (C1-2). Checks in smoke.js part 3 after the autosave-in-background check (C4-1 seen failing without the fix; the later ones depend on it).
- Group 3: C4-4 (Lib.commit reads the docs record in the save's transaction and writes every file again when it is gone; used by Lib.write and Docs.saveParked). Check in smoke.js part 3 (seen failing without the fix).
- S-infra-38: comments in tools/twins.py and src/twins.js say Caladea is OFL 1.1 upstream (google/fonts ofl/caladea METADATA.pb and OFL.txt), Apache-2.0 in older Debian packages. The shipped base64 has the licence name records stripped, so it can't be read from the font itself.
- C2-6: UserFonts.add notes a failed IndexedDB write (put resolves null) and says the font works only until reload; tx also rejects on abort; load() skips an unreadable record. Check in smoke.js part 2 after the fonts-stay check (seen failing without the fix).
- Group 4: C4-6 (Report this puts the shown line in front of a restored draft; details stay opt-in per decisions.md) and C4-7 (Feedback.names keeps every seen name for the session, file inputs/drops/pastes noted; FB_FILE regex swallows capitalised words before an extension; the shown line is scrubbed). Unit check, check in smoke.js part 3 after the Report this check.

## Next step
Opus review (main session)

## Gotchas
- Run the suites from this worktree's tests/ folder: `npm run setup` once, then `npm run unit`, `npm run server`, `npm run browser` (about five minutes; run it in the background).
- Another lane (v1.1.5, fix/audit-interaction) works in .worktrees/fix-audit-interaction at the same time: stay in this worktree.
- Never use `git stash`: the stash is shared by every worktree of this repository, and on 2026-12-04 the two lanes popped each other's stashes (each lane's fixes landed in the other's worktree). To see a check fail without its fix, put the old files back with `git checkout <commit> -- <files>`, rebuild and run the check, then restore them with `git checkout HEAD -- <files>` (or copy them aside outside the repository).
- Never use `git stash` here: the stash list is shared by all worktrees, and the other lane's stash/pop swapped changes with mine once (recovered from the dangling stash commit).
