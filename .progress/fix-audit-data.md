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
Opus re-review of the fix round (main session)

## Gotchas
- Post-merge check for U1: whichever of v1.1.3 and v1.1.5 merges second adds it. v1.1.5's History.drop/revert put the redo stack back and step returns early. Check: set an open password, undo, start an Edit text session or a crop and change nothing, press the toolbar Undo (Actions.run('undo')), then Redo: App.pw.user is the password and Folio's stored copy is encrypted with it. It can't happen on this branch alone, so there is no check here.
- Run the suites from this worktree's tests/ folder: `npm run setup` once, then `npm run unit`, `npm run server`, `npm run browser` (about five minutes; run it in the background).
- Another lane (v1.1.5, fix/audit-interaction) works in .worktrees/fix-audit-interaction at the same time: stay in this worktree.
- Never use `git stash`: the stash is shared by every worktree of this repository, and on 2026-12-04 the two lanes popped each other's stashes (each lane's fixes landed in the other's worktree). To see a check fail without its fix, put the old files back with `git checkout <commit> -- <files>`, rebuild and run the check, then restore them with `git checkout HEAD -- <files>` (or copy them aside outside the repository).
- Never use `git stash` here: the stash list is shared by all worktrees, and the other lane's stash/pop swapped changes with mine once (recovered from the dangling stash commit).

## Review round 1 (Opus review, 2026-12-04): fixes
The findings, with evidence, the skeptics' verdicts and the main session's decisions, are in the session scratchpad file named in the agents' prompts (rv113_fixes.md); this list is the checklist.
Group A, feedback privacy:
- [x] R7 (must-fix) Feedback.names() throws on App.sources (a Map): open documents' names are not scrubbed
- [x] R8 names read in Lib.open and the home page's list noted for scrubbing; FB_FILE hardened (R9's cases)
- [x] NA1 the C4-6 check's cleanup order
Group B, tabs, library saves, docs:
- [x] R1 C4-1's sibling: a park through confirmDiscard racing a tab switch; _close's front branch
- [x] R4 Lib.write/saveParked re-add a stored key after reSource dropped it (undo during a save)
- [x] NB1 after closing a background tab that had to ask, go back to the document the user was in
- [x] NB2 the C1-2 check asserts its clean-document precondition
- [x] NB3 files.md and model.md (Lib.commit, putMeta)
Group C, backup and passwords:
- [x] R2 a damaged backup never removes documents in Replace
- [x] R3 the same for fonts: read first, remove only when everything read
- [x] R5 Protect.store serialized
- [x] R6 undo of Remove password re-encrypts the stored copy
- [x] NC1 Replace's key-cursor id normalisation

Done (review round 1, Group A): R7 (Feedback.names takes App.sources' Map values, one try per part), R8 (Hooks.seen from Lib.open and Recent.render; FB_FILE takes copy suffixes, lowercase words, heic/heif/avif/jfif, leading ordinary words kept by fbFile), NA1 (clear the draft after the dialog closes; check 89 fills the text). Unit 264 pass; browser part 3 121 pass (new check fails without the fix).

Done (review round 1, Group C): R2 (Replace removes nothing when a ticked document failed; res.keptHere; dialog note), R3 (fonts read first, cleared only when all read), NC1 (bkDocOf, String ids), R5 (Protect.store queued, _store), R6 (Remove keeps App.pw; dialog prefill guarded). Unit 265; browser part 3 128 pass; the new checks fail without the fixes.

Suites after review round 1 (2026-12-04): unit 265 passed, server 64 passed, browser 376 passed + 1 known (S-cid-1). Docs checked: status, notes/ (documents, feedback, pdf-output, text-and-fonts), model, extending, files, decisions match the round.

## Review round 2 (Opus re-review of round 1, 2026-12-04): fixes
Findings and decisions: the session scratchpad's rv113b_fixes.md (named in the agents' prompts). Never use `git stash`.
Group A, feedback and tabs:
- [x] S1 FB_FILE: any whitespace between words; no punctuation stop except after ! and ?
- [x] S2 _close(id, to) returns to the user's document with no detour through the neighbour
- [x] S3 a check for Lib.open noting a kept document's source names
- [x] SN1 files.md and extending.md for Feedback.seen, note, Hooks.seen; orphaned comment
Group B, backup and passwords:
- [x] S4 one rule for the whole restore: Replace removes nothing when any ticked part failed
- [x] S6 fonts: put first, then delete stale records in one transaction (no duplicates, a failed put keeps the local font)
- [x] S5 snapshots keep their passwords in memory; an empty open password counts as missing
- [x] SN2 documents.md restore paragraph, files.md (bkDocOf, store/_store)
- [x] SN3 a check that a removed password isn't prefilled

Done (review round 2, Group A): S1 (any whitespace between words; stop only after ! and ?), S2 (_close(id,to) goes straight to the document the user was in; checks for Cancel and no detour), S3 (Lib.open note check), SN1 (docs, orphaned comment). Checks seen failing without the fixes. Unit 265; browser parts 1-3 pass.

Next step (review round 2): Group B, S4.

Done (review round 2, Group B): S4 (fonts read before the documents block; one rule: Replace removes no document and no font when anything ticked failed), S6 (fonts put first, then one transaction deletes stale local records; a failed put keeps the local font), S5 (missing() counts an empty open password as missing; History snapshots carry a random token for their passwords, held in memory only), SN2 (documents.md, files.md, pdf-output.md), SN3 (check that the Protect dialog after Remove is empty; it guards existing code, so it passes without the fix). Checks for S4/S6 and S5 seen failing without the fixes. Unit 265; browser part 3 134 pass.

Suites after review round 2 (2026-12-05): unit 265 passed, server 64 passed, browser 382 passed + 1 known (S-cid-1). Docs checked: status, notes/, model, extending, files, decisions match the round.

## Review round 3 (second Opus re-review, 2026-12-05): fixes
Findings and decisions: the session scratchpad's rv113c_fixes.md (named in the agents' prompts). Never use `git stash`.
- [x] T1 passwords live with the undo and redo entries (a WeakMap filled at push and step), never in a snapshot; restore applies them only when the protection changes
- [x] T2 a document reopened from the library, a copy or a backup asks for its passwords again (check)
- [x] T3 the Replace result note says no document or font was removed (wording, documents.md, assertion)
- [x] TN1 FB_FILE keeps names with a straight apostrophe whole (sc3)
- [x] TN2 error text is scrubbed before it is cut (caught, fbErrPush)
- [x] TN3 docs: files.md's protect.js row, the password docs and the protect.js header match T1

Done (review round 3, Group A): T1 (PW_OF WeakMap keyed by undo/redo entries, filled by a History.push wrapper and by History.step; restore applies an entry's passwords only when the protection changes; pwk and PW_AT dropped), T2 (stored snapshots carry no passwords, so a reopened document, copy or backup asks again). Grep: no other code copies or rebuilds undo/redo entries (docs.js parks the same arrays, so the WeakMap still resolves; Lib.pack's snapshot never enters a stack); a copied entry would keep the current passwords. One browser check (part 3, next to S5) fails on 0d134b4 and passes now; unit 265; part 3 135 pass. Docs: files.md, pdf-output.md.

Done (review round 3, Group B): T3 (Backup.keptNote: 'No document or font here was removed...'; documents.md, decisions.md; assertion in smoke part 3), TN1 (FB_FILE words may contain a straight apostrophe, not start with one; sc3 cases and a timing check), TN2 (fbErrPush takes names and scrubs before the 500 cut; Report this scrubs before the 200 cut; unit check, fails without the fix), TN3 (files.md protect.js row, protect.js header). Unit 267; browser part 3 136 pass.

Suites after review round 3 (2026-12-05): unit 267 passed, server 64 passed, browser 384 passed + 1 known (S-cid-1). Docs checked: status, notes/, model, extending, files, decisions match the round (no change needed).

Next step: Opus re-review of the fix round (main session).

## Review round 4 (third Opus re-review, 2026-12-05): fixes
Findings and decisions: the session scratchpad's rv113d_fixes.md (named in the agents' prompts). Never use `git stash`.
- [x] U1 the History.step wrapper registers only an entry step created (identity, not length); a merge note for the post-merge check
- [x] U2 the reopen check drives the real library path (Lib.flush, close, Lib.open)
- [x] U3 fbErrPush cuts at 2,000 characters before scrubbing; a timing check
- [x] UN1 the T3 check reads the note the result dialog shows

Done (review round 4, group A): U1 (History.step wrapper registers only an entry step created: `t&&!PW_OF.has(t)`), U2 (the T2 check now sets limits only, closes and reopens through Lib.open; fails on round 2's token design), U3 (fbErrPush cuts at 2,000 characters before scrubbing; unit timing check, fails without the fix), UN1 (Backup.result split out of restore; the T3 check reads the dialog's note). Unit 268, server 64, browser part 3 137 pass.

Next step: Opus re-review of the fix round (main session).

Suites after review round 4 (2026-12-05): unit 268 passed, server 64 passed, browser 385 passed + 1 known (S-cid-1). Docs checked: status, notes/ (feedback gained the error-text paragraph), model, extending, files, decisions match the round.

Next step: Opus re-review of the fix round (main session).

## Review round 5 (fourth Opus re-review and final pass, 2026-12-05): fixes
Findings and decisions: the session scratchpad's rv113e_fixes.md (named in the agents' prompts). Never use `git stash`.
- [x] V1 the post-merge check gets a line in docs/roadmap.md's v1.1.5 section (this note is deleted at merge)
- [x] V2 Lib.open's wrapper answers whether the document is really in front; Home's Download can't save the wrong one
- [x] V3 docs: files.md's backup.js row, feedback.md's two sentences

Done (review round 5, group A): V1 (post-merge check line in docs/roadmap.md's v1.1.5 section), V2 (Lib.open's wrapper answers App.docId===id && not parked; Home hides only then; other callers ignore the answer or use it only in Home download; check in smoke part 3 fails on d332935), V3 (files.md backup.js row, feedback.md's two sentences). Unit 268; browser part 3 138 pass.

Next step: Opus re-review of the fix round (main session).

Suites after review round 5 (2026-12-05): unit 268 passed, server 64 passed, browser 386 passed + 1 known (S-cid-1). Docs checked: status, notes/, model, extending, files, decisions match the round (V1-V3 docs already in e8ab380; no change needed).
- [x] V1, V2, V3 done and verified by the suites

Next step: Opus re-review of the fix round (main session).

## Review round 6 (fifth Opus re-review, 2026-12-05)
No findings. Two nits, fixed by the main session: feedback.md now says a name with a lead word is cut only after that word (`Smith and [file]`); the V2 check (lo41) also runs Home's Download with the switch done (it saves once and the tab in front comes back). Part 3: 138 passed. The main session's browser check: closing a background tab with unsaved changes (autosave off) brings it to the front and asks, Cancel keeps it and brings back the tab in front; the restore result dialog lists what couldn't be restored and says nothing here was removed. Next step: merge prep (main session).
