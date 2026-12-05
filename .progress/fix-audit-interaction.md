# Progress: v1.1.5 The audit's standalone fixes, part 3: interaction (fix/audit-interaction)

Branch `fix/audit-interaction`, worktree `.worktrees/fix-audit-interaction`. The plan is this version's section of docs/roadmap.md (copied below as the checklist); the items' causes and fix sketches are in docs/audit-2026-12.md (section "Standalone app bugs"). CLAUDE.md's rules apply.

## Goal
A third of the audit's standalone list, each fixed with a regression check where the harness can reach it (a unit check for pure logic, otherwise a browser check in tests/browser/smoke.js). An item found not to be a bug moves to the audit's "Refuted" list with the reason, and is unticked here with a note.

## Checklist (from docs/roadmap.md), in the groups the agents take in turn
Group 1, pointer, hit boxes and undo history:
- [x] S-measure-26 A measurement's whole padded box catches clicks in Select (src/head.html)
- [x] C3-8 The rubber band (dragBox) and pointercancel (src/pagetools.js)
- [x] C1-5 Redo cleared by an unchanged crop or a cancelled drag (src/imgtools.js)
- [x] C1-6 The bookmark group added after an undone insert, outside undo history (src/view2.js)
- [x] C1-7 Paste image onto a page that's gone after the await (src/imgtools.js)

Group 2, turned pages:
- [x] C1-3 Destinations with a y offset on pages turned 90 or 270 degrees (src/viewer.js)
- [x] C1-4 Dragging objects onto a page with a different rotation (src/objects.js)
- [x] C3-5 Signing into a Forms field on a turned page (src/fillsign.js)
- [x] C3-6 The form tool's ghost on turned pages (src/forms.js)

Group 3, text editing:
- [x] C2-4 Re-editing an already edited line ignores rotation (src/edittext.js)
- [x] C2-9 TextEdit.done undoes the wrong history entry (src/text.js)
- [x] C2-10 Pasting huge text (src/text.js)
- [x] C2-11 Unhandled TextModel rejections (src/edittext.js)

Moved to v1.6.0 (Measure's drags are rewritten there): C2-5, C2-7, C2-8. Not this branch.

Wrap-up (the agent's part; the main session does the merge prep):
- [x] Unit, server and browser suites pass (counts below)
- [x] docs/status.md and docs/notes/ updated where behavior changed; docs/decisions.md for any choice the user should know about

## Done
- Group 1 (all five confirmed and fixed): S-measure-26 (`.ly-objs .ob.ob-ms{pointer-events:none}`; line, fill and label keep their own hits); C3-8 (dragBox pointercancel cleanup); C1-5 (History.push keeps the old redo stack on the snapshot as `redoPrev`; new `History.drop()` and `History.revert()` give it back; the five `History.undo.pop();History.ui();` sites now call drop()); C1-6 (inserted handler bookmarks the first of the source's pages still present, none if the insert was undone; it stays outside history, as the undo snapshot already has the old outline); C1-7 (placeMany looks the page up by id, else uses the current page).
- Test hooks: tests/browser/page.py exports `window.__fi={Outline,bus,placeMany,MeasureT}` on its own line.
- C1-3: goToPage ignores a y offset on pages turned 90/270 (opens at the page top; native y runs across the screen there). C1-4: a cross-page move turns each object's centre offset by the rotation difference and adds it to o.rot. Checks: smoke part 1 (drag onto a rotated page, with Ctrl held to avoid snapping) and part 2 (goToPage on a turned page); both fail on the old code.
- C3-5: intoField skips the box swap when the box says upright:true (forms.js passes it for Forms fields; PDF widgets still swap). C3-6: FormGhost no longer swaps (the created field is upright). Checks in smoke part 2 (p9 section), both fail on the old code. Gotcha: in smoke, `document.querySelector('.ob-field')` finds the thumbnail's copy first; use `#pages .ob-field`. Status note added in docs/status.md.

- Group 3 (all four confirmed and fixed; checks in smoke part 2, after the 'rest of a partly covered line' check, all fail on old code): C2-4 (re-edit press tests the cover in its own rotated frame and takes the text whose patch is that cover); C2-9 (TextEdit.on.hist is the entry start left on top; done() reverts or drops only if it is still on top); C2-10 (loop over the sliced text; toast 'Pasted the first 20,000 characters.'); C2-11 (TextModel.get catches, remembers the key in TextModel.failed, returns null; cleared on reset). Test hooks: __fi gains TextEdit and pasteText.

## Next step
Opus re-review of the fix round (main session)

## Gotchas
- NEVER use `git stash` here: the stash is shared by all worktrees, and it mixed in the other lane's changes once (cleaned up). To test without a fix, edit the file and copy it back.
- Run the suites from this worktree's tests/ folder: `npm run setup` once, then `npm run unit`, `npm run server`, `npm run browser` (about five minutes; run it in the background).
- Another lane (v1.1.3, fix/audit-data) works in .worktrees/fix-audit-data at the same time: stay in this worktree.
- Never use `git stash`: the stash is shared by every worktree of this repository, and on 2026-12-04 the two lanes popped each other's stashes (each lane's fixes landed in the other's worktree). To see a check fail without its fix, put the old files back with `git checkout <commit> -- <files>`, rebuild and run the check, then restore them with `git checkout HEAD -- <files>` (or copy them aside outside the repository).

- Check of group 1: all five checks fail on the old code (pointercancel, late bookmark, ghost page, padded box; redo check throws without drop). Added the audit's touch-action:none rule for the link and crop tools (head.html), so touch drags reach dragBox at all. Part 2 passes (138).

## Suite counts (wrap-up)
- Unit: 262 passed, 0 failed
- Server: 64 passed, 0 failed
- Browser: 380 passed, 0 failed, 1 known (S-cid-1)
(After review round 1, all three re-run on the final commit; docs checked, a note on unreadable pages and re-edits added to docs/notes/text-and-fonts.md.)

## Review round 1 (Opus review, 2026-12-04): fixes
The findings, with evidence, the skeptics' verdicts and the main session's decisions, are in the session scratchpad file named in the agents' prompts (rv115_fixes.md); this list is the checklist. Never use `git stash` (shared by every worktree).
Group A, text editing:
- [x] V9 (must-fix) Edit text hover loops forever on a page whose text can't be read
- [x] VN3 TextModel.failed forgotten when the source reloads or the document changes
- [x] VN2 the C2-9 check drives a real Inspector control if reachable
Group B, undo history:
- [x] V4 History.drop(s)/revert(s) act only on their own entry; Crop records its entry
- [x] V3 closing an empty new note gives Redo back when its entry is on top
- [x] V5 real-path checks for C1-5 (Crop unchanged and cancelled, unchanged text edit, Inspector change during Crop)
- [x] V12 model.md, extending.md, files.md: redoPrev, revert, drop
- [x] VN4 the ob19 check cleans up its fake sources
Group C, pointer, turned pages, docs:
- [x] V2 a pinch in Link or Crop cancels the box; one pointer only; Escape and blur
- [x] V6 measurements keep rot 0 when dragged onto a turned page
- [x] V7 signing into a Forms field swaps by page turn plus the field's own rot
- [x] V1 status.md line 57 reworded (measurement box, paste)
- [x] VN1 the S-measure-26 check also proves line, label and fill still take clicks

Group A done: V9 (TeHover re-runs update only when a model came back; check hovers a failing page, proves a timer fires and the box is hidden; hangs without the fix), VN3 (TextModel.failed is a Map key -> source; retried when the source object changed or TextCache has the page; cleared on 'doc' too), VN2 (the check clicks the Inspector's real Wrap button mid-edit). Part 2 passes (146). Test hook: __fi gains TeHover, TextCache.

Group B done: V4 (History.drop(e)/revert(e) act only while e is on top; Crop.start saves its entry as S.hist; Crop.done/cancel remove just their own entry when the Inspector pushed one meanwhile; TextEdit uses drop(S.hist)), V3 (CmPop.close drops the note's entry when on top, else cuts as before), V5 (rd19 renamed to the API; new real-path checks for Crop unchanged/cancelled, flip during Crop then Enter/Esc, unchanged text edit; __fi gains Crop, Tools, flipSel, mkText), V12 (model.md, extending.md, files.md), VN4 (fake sources deleted). Part 2 passes (149); the flip-during-Crop and note checks fail on the old code. Gotcha: History.undoNow replaces App.pages, so re-fetch page and objects after it in checks.

Group C done: V2 (link/crop down() ignore non-primary pointers and App.pinching; dragBox follows its own pointerId, and a 'pinch' on the bus, Escape or window blur cancels it via a module Set BoxDrags; check dispatches two pointerdowns and a pinch), V6 (cross-page drag adds the page turn to o.rot except for measurements; check in part 1), V7 (Sign.intoField takes f.turn = the field's rot, swaps when page turn + turn is odd; check in part 2; a separate `turn` since PDF widgets may carry their own rot), V1 (status.md reworded), VN1 (check clicks a measurement's line, label and area fill). All new checks fail on the old code. Parts 1 and 2 pass; unit 262.

## Review round 2 (Opus re-review of round 1, 2026-12-04): fixes
Findings and decisions: the session scratchpad's rv115b_fixes.md (named in the agents' prompts). Never use `git stash`.
Group A, undo and text:
- [x] W1 an Inspector change during Crop commits the crop first (no cancelled crop comes back on undo)
- [x] W2 a new text box closed empty after a Width change leaves no entry and no empty object
- [x] WN1 the V9 check fails by name instead of hanging the suite
- [x] WN2 TextModel.failed keys and identities match load()'s
Group B, checks and docs:
- [x] WN3 the pinch check also covers a stray pointer's up, Escape and the Crop tool
- [x] W3 status.md:56, model.md and a code comment: measurements turn with their page
- [x] WN4 model.md:27 documents `turn`

Round 2 group A done: W1 (History.push wrapped in imgtools.js: while Crop.on, a push other than 'Crop image' calls Crop.done() first; check in part 2 next to rc19), W2 (empty new text box cuts the stack like CmPop.close; check n24), WN1 (v24 raced on the Node side), WN2 (failed keyed by TextModel.key and compared with the source identity on both sides; dropped where viewer.js stores TextCache; check w24). Part 2 passes (155), unit 262; checks fail on old code.

Round 2 group B done: WN3 (check sp19 in part 2: an up from a stray pointer leaves the Link and Crop boxes and makes nothing, Escape cancels; both fail without the pointerId filter in dragBox's up), W3 (status.md, model.md, comment in objects.js), WN4 (model.md `turn`). Part 2 passes (157), unit 262.

Next step: see the end of this note.

Review of round 2 group B: the model.md measurement clause had landed on the `note` line; moved to the Measurements paragraph. Check sp19 fails without dragBox's pointerId filter (2 failures), passes with it.

## Round 2 wrap-up (suites re-run on the final commit, 2026-12-04)
- Unit: 262 passed, 0 failed
- Server: 64 passed, 0 failed
- Browser: 385 passed, 0 failed, 1 known (S-cid-1)
- Docs checked against all commits (status, model, extending, files, decisions, notes/text-and-fonts, notes/pdf-output): nothing missing.
- All round 2 checklist items are ticked.

Next step: Opus re-review of the fix round (main session)

## Review round 3 (second Opus re-review, 2026-12-04): fixes
Findings and decisions: the session scratchpad's rv115c_fixes.md (named in the agents' prompts). Never use `git stash`.
- [x] X1 the crop wrapper keeps the Inspector in place (done({keepPanel:true}), one deferred render)
- [x] X2 docs: model.md History paragraph, files.md, extending.md, decisions.md
- [x] XN1 w24 sets up its cached-text condition; a check for the retry at TextCache.set

Round 3 done: X1 (Crop.done({keepPanel:true}) from the History.push wrapper; Crop.laterRender renders the Inspector once focus has left #insp-body and no pointer is down; two checks, opacity slider and Width ArrowUp, both fail with the plain Crop.done()), X2 (docs moved to model.md, files.md, extending.md, decisions.md), XN1 (w24 sets TextCache and asserts it; new check that a text layer render clears failed; fails without the viewer.js delete). Part 2 passes (160).

Next step: Opus re-review (main session).

## Round 3 wrap-up (suites re-run on the final commit, 2026-12-05)
- Unit: 262 passed, 0 failed
- Server: 64 passed, 0 failed
- Browser: 388 passed, 0 failed, 1 known (S-cid-1)
- Docs checked against all commits (status, model, extending, files, decisions, notes): X2 already covers round 3; nothing missing.
- All round 3 checklist items are ticked.

Next step: Opus re-review of the fix round (main session)

## Review round 4 (third Opus re-review, 2026-12-05): fixes
Findings and decisions: the session scratchpad's rv115d_fixes.md (named in the agents' prompts). Never use `git stash`.
- [x] Y1 the opacity handler reads its value before it pushes; kp19 asserts the first input; sweep the image panel for the same pattern
- [x] Y2 a pointer tracker (window capture), laterRender waits for no pointer down and focus outside #insp-body; check with an unfocused slider drag
- [x] Y3 a matrix check: every image Inspector control during a moved crop

Round 4 group A done: Y1 (opacity handler reads before it pushes; sweep of the image panel found no other control reading its own state after its push: fields get the value as an argument, buttons read Sel), Y2 (Crop.down pointer set, window capture; laterRender idle = no pointer down and focus outside #insp-body, listens for focusout/pointerup/pointercancel/blur; check yp19), Y3 (matrix check ym19: 25 pushing controls plus chain and Crop button; it caught Y1 itself). ObjPanel added to __fi in tests/browser/page.py. All three checks fail on 94a3600's src, pass now. Part 2 passes (162). Docs: model.md, extending.md.

Next step: Opus re-review (main session).

## Round 4 wrap-up (suites re-run on the final commit, 2026-12-05)
- Unit: 262 passed, 0 failed
- Server: 64 passed, 0 failed
- Browser: 390 passed, 0 failed, 1 known (S-cid-1)
- Docs checked against all commits (status, model, extending, files, decisions, notes): Y1 to Y3 already covered in model.md and extending.md; nothing missing.
- All round 4 checklist items are ticked.

Next step: Opus re-review of the fix round (main session)

## Review round 5 (fourth Opus re-review, 2026-12-05): fixes
Findings and decisions: the session scratchpad's rv115e_fixes.md (named in the agents' prompts). Never use `git stash`.
- [x] Z1 the pointer set is Crop.ptrs (Crop.down was overwriting Crop's Mode down() hook, so a click on the page during Crop threw); the wrapper comment back in place; real-mouse checks
- [x] Z2 History.drop and revert restore the redo stack in place; step re-checks after beforeStep; toolbar-Undo checks during an unchanged crop and text edit

Round 5 group A done: Z1 (pointer set renamed Crop.ptrs, Crop's Mode down() is a method again; no other Mode method is overwritten; two real-mouse checks: click on empty page, click on another object), Z2 (History.drop and revert restore the redo stack in place with splice; step re-checks `from` after beforeStep; three checks: unchanged crop with Redo, crop as only entry, unchanged text edit). All five fail on e5477e8's src and pass now (part 2: 167; unit 262, server 64). The checks refetch the page after undoNow (restore replaces page objects).

Next step: Opus re-review (main session).

## Round 5 wrap-up (suites re-run on the final commit, 2026-12-05)
- Unit: 262 passed, 0 failed
- Server: 64 passed, 0 failed
- Browser: 395 passed, 0 failed, 1 known (S-cid-1)
- Docs checked against all commits (status, model, extending, files, decisions, notes): Z1 and Z2 already covered in model.md; nothing missing.
- All round 5 checklist items are ticked.

Next step: Opus re-review of the fix round (main session)

## Review round 6 (fifth Opus re-review, 2026-12-05): fixes
Findings and decisions: the session scratchpad's rv115f_fixes.md (named in the agents' prompts). Never use `git stash`.
- [x] AA1 Z1's second check clicks the other object's center and asserts the press is consumed (as on main); decisions.md line
- [x] AA2 a note's popup closed by an undo's restore changes no history (the restored snapshot is authoritative); restore listeners checked
- [x] AAN1 checks: the revert path through toolbar Undo, the only-entry text variant, labels, leftover lines removed

Round 6 group A done: AA1 (the second Z1 variant now clicks the second image's own .ob center with the real mouse and asserts the crop is applied, 'Crop image' on top, no error, and the selection is still only the cropped image. This differs from the round-5 decision text ('selects that object'): on main Crop's down() consumes a press outside the crop, so another object needs a second click; behavior kept, decisions.md line added). AA2 (the 'restore' listener in comments.js clears the popup's snap before closing, so a restore never makes CmPop.close drop or cut history; the other 'restore' listeners (FileCm.repaint, Fields.sync, OcrCheck.end/OcrView.later, Thumbs redraw, redactAll, TextEdit teardown, Outline/DocPanel) only repaint or tear down UI and touch no history, so they are safe; checks through Ctrl+Z and toolbar Undo). AAN1 (revert-path check with a fromPdf edit and Redo, only-entry variants for both text paths, labels asserted, leftover lines removed). The AA2 check and the revert check fail on 8dab6f7's src (and with `this.redo=s.redoPrev.slice()` in revert); part 2 passes (171).

Next step: Opus re-review (main session).

## Round 6 wrap-up (suites re-run on the final commit, 2026-12-05)
- Unit: 262 passed, 0 failed
- Server: 64 passed, 0 failed
- Browser: 399 passed, 0 failed, 1 known (S-cid-1)
- Docs checked against all commits (status, model, extending, files, decisions, notes): AA1 and AA2 already covered in decisions.md; nothing missing.
- All round 6 checklist items are ticked.

Next step: Opus re-review of the fix round (main session)

## Review round 7 (sixth Opus re-review and final pass, 2026-12-05): fixes
Findings and decisions: the session scratchpad's rv115g_fixes.md (named in the agents' prompts). Never use `git stash`.
- [x] AB1 a press on Undo or Redo (toolbar, toast) doesn't close a note's popup first; real-click checks
- [x] AB2 an image drop finds its page by id after an Undo during decoding; a gone page frees the images

Merge note: v1.1.3 (fix/audit-data) wraps History.step in protect.js and relies on this branch's in-place redo restore. Whichever of the two merges second adds the post-merge check written in docs/roadmap.md's v1.1.5 section on the v1.1.3 branch (password, undo, an unchanged Edit text session or crop, toolbar Undo, Redo: App.pw.user is the password and the stored copy is encrypted with it).

Round 7 group A done: AB1 (CmPop's outside-press handler lets presses on Undo/Redo buttons and a toast's Undo (data-toast-undo) through, so the step's restore closes the popup; the AA2 'toolbar' variant and a new one-step check use a real click), AB2 (the drop handler places images when a page with the hit page's id exists, else Img.discard; checks with the Undo race and a gone page). Checks fail on 02930f7's src; part 2 passes (174).

Next step: Opus re-review (main session).

## Round 7 wrap-up (suites re-run on the final commit, 2026-12-05)
- Unit: 262 passed, 0 failed
- Server: 64 passed, 0 failed
- Browser: 402 passed, 0 failed, 1 known (S-cid-1)
- Docs checked against all commits (status, model, extending, files, decisions, notes): AB1 and AB2 already covered in decisions.md; nothing missing.
- All round 7 checklist items are ticked.

Next step: Opus re-review of the fix round (main session)

## Merging main (v1.1.3) and the post-merge check (main session, 2026-12-05)
v1.1.3 merged to main first (6dc23ff), so this branch merged main in (one conflict, tests/browser/page.py's hooks: both sides kept) and adds the post-merge check that docs/roadmap.md's v1.1.5 section describes.
- [x] PM1 The post-merge check in tests/browser/smoke.js (near v1.1.3's password checks in part 3): set an open password through the Protect dialog (or Protect's own API as v1.1.3's checks do); undo; start an Edit text session on a PDF line (or a crop) and change nothing; press the toolbar Undo (Actions.run('undo'), and a real click on `#top [data-act="undo"]` as a second variant if cheap); then Redo. Expected: App.pw.user is the password, and Folio's stored copy (the library record) is encrypted with it (decrypting it with the password works, as v1.1.3's C4-5 check reads it). It must fail if protect.js's History.step wrapper goes back to counting entries by length (v1.1.3 review U1: `git show 1973e54:src/protect.js` is the old wrapper), or if objects.js's drop/revert go back to replacing the redo array (`this.redo=s.redoPrev`).
- [x] PM2 Unit, server and browser suites pass on the merged branch.
PM1 and PM2 done. The check is in smoke.js part 3 after T2 (variants: Undo with an earlier entry below the password's, Actions.run('undo') and a real click on the toolbar Undo with nothing below). Fail-proof: the old length-counting step wrapper (1973e54's protect.js, which differs only in that wrapper) fails the two nothing-below variants (the hook's revert restores the redo entry, so the length grows and the entry's password is overwritten with the current, empty one; Redo then leaves App.pw and the stored copy unencrypted); replacing the redo array in drop and revert fails the below variant (the undone entry goes into the stale array and is lost), with the old wrapper it passes that variant, so both variants are needed. Counts: unit 268, server 64, browser 430 passed, 1 known (S-cid-1).
Next step: Opus re-review of round 7 and the merge (main session).

## Review round 8 (seventh Opus re-review: round 7 and the merge, 2026-12-05): fixes
No must-fix or should-fix defects in round 7, the merge or the post-merge check. Three nits, all to fix (findings and decisions: the main session's rv115h_fixes.md, passed to the fix round).
- [x] AD1 A toast's Undo keeps its meaning: CmPop's outside-press handler no longer returns early for a toast's Undo (the popup closes first, so with an empty new note open the toast undoes what it named); decisions.md corrected
- [x] AD2 A real-click check: a toast's Undo with an empty new note's popup open (fails on 9303660)
- [x] AD3 The post-merge check closes and removes its password-protected document, as T2 does

Round 8 done: AD1 (CmPop's outside-press handler lets only the top bar's Undo/Redo through; a toast's Undo closes the popup first; data-toast-undo removed from core.js; decisions.md corrected), AD2 (real-click check in part 2 next to AB1; fails with the toast press let through: note undone, deletion not), AD3 (the post-merge check closes and removes its document as T2 does). Unit 268, browser part 2 176 passed, part 3 139 passed.

Next step: the eighth Opus re-review (main session).

## Round 8 wrap-up (suites re-run on the final commit, 2026-12-05)
- Unit: 268 passed, 0 failed
- Server: 64 passed, 0 failed
- Browser: 431 passed, 0 failed, 1 known (S-cid-1)
- Docs checked against all commits (status, model, extending, files, decisions, notes): AD1 already covered in decisions.md (corrected in round 8); nothing missing.
- All round 8 checklist items (AD1, AD2, AD3) are ticked.

Next step: Opus re-review of the fix round (main session)

## Review round 9 (eighth Opus re-review: round 8, 2026-12-05): fixes
No code defect. One docs should-fix and one nit, both to fix (findings and decisions: the main session's rv115i_fixes.md, passed to the fix round).
- [x] AE1 decisions.md (and the comment above CmPop's early return) say honestly what a toast's Undo does with a note that has text
- [x] AE2 A toast's Undo pressed from the keyboard closes the popup first too (a capture click listener); a keyboard variant of the AD2 check (fails on 95efa5e)
Next step: fix round 9 (agents), then the ninth re-review.

Round 9 done: AE1 (decisions.md and the comment above CmPop's early return say what a toast's Undo does with a note that has text), AE2 (a capture click listener on document in comments.js closes the popup before a toast button's handler; a keyboard variant of the AD2 check, Enter on the focused toast Undo, fails on 95efa5e's src). Unit 268, browser part 2 177 passed.

Next step: the ninth Opus re-review (main session).

## Round 9 wrap-up (suites re-run on the final commit, 2026-12-05)
- Unit: 268 passed, 0 failed
- Server: 64 passed, 0 failed
- Browser: 432 passed, 0 failed, 1 known (S-cid-1)
- Docs checked against all commits (status, model, extending, files, decisions, notes): AE1 and AE2 already covered in decisions.md (updated in round 9); nothing missing.
- All round 9 checklist items (AE1, AE2) are ticked.

Next step: Opus re-review of the fix round (main session)
