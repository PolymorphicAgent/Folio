# Progress: v1.2.1 Options popover for the pen and shapes (feat/tool-options)

Branch `feat/tool-options`, worktree `.worktrees/feat-tool-options`, opened from main after v1.2.0's merge. The plan is this version's section of docs/roadmap.md (copied below as the checklist, with the main session's decisions). CLAUDE.md's rules apply, including "When a feature lands". Code references are as of main at v1.2.0.

## Goal
Change the pen's color, thickness and opacity while drawing (feedback; the user's main issue 1), and improvement D (stylus only). decisions.md, Features for v2.0.0, Pen: "clicking the active Pen opens a popover (colors and a custom color, a thickness slider with presets and a live preview, opacity, all remembered); Rectangle, Ellipse, Line, Arrow and Highlight get the same popover. A 'stylus only' option, so a resting palm doesn't draw."

## Checklist, in the steps the agents take in turn

Step A, the options popover:
- [x] A1 The `again(anchor)` tool hook. Choosing the tool already in use calls `Tools.get(id).again(anchor)` instead of setTool, from: its strip button (renderStrip, app.js:131), a split button's main part while its member is the tool (splitBtn, app.js:112; the arrow always opens the members' menu), its key pressed again (onKeyDown, app.js:461), and More's menu (look.js:350, whose items click the hidden button; splitMenu, app.js:56, for a split hidden in More, which is also the split arrow's menu: choosing the member in use there opens its options too). The anchor is stripBtn(id) (the tool's own button, or the split's main part for a member); when that button is hidden in More (inside `.ovf`), the More button (`#strip>.more`). Tools without `again` behave as today.
- [x] A2 ToolOpts, in a new file `src/toolopts.js` at the end of build.sh's ORDER (and in docs/files.md): `toggle(id, anchor)` opens the tool's options in a popover (Pop, text.js:322) or closes them when they're open for that tool. They close on a second click or key press, Escape (the focus goes back to the anchor and the tool stays; Pop's capture-phase key handler already stops the global Escape binding from switching to Select), a press outside (the press still does what it does, so pressing the page to draw closes the options and draws), another tool (bus 'tool'), a group change, a document switch, and a strip rebuild that disconnects the anchor. Pop gives the first control the focus; everything works from the keyboard and has labels.
- [x] A3 The swatch grid split out of colorPop (text.js:337) into a function that builds the grid and the custom color input. colorPop keeps closing after a pick, as today; the options stay open after a pick and mark the chosen swatch.
- [x] A4 One builder for every tool's options: a live preview (an SVG of the tool's sample drawn with the current style, at the thickness it will have on screen at the current zoom, capped to fit), color swatches with a custom color, thickness as a slider in 0.5 pt steps with preset buttons drawn at their true relative size, and opacity (a slider with the range of the Inspector's opacity row, ObjPanel.opacityRow, objpanel.js:123). A change applies at once to CmStyle (the next item drawn) and the preview; nothing already drawn changes. Per tool:
  - Pen (CmStyle 'ink'): color (PALETTE), thickness 0.5 to 24 pt (presets 1, 2, 4, 8, 16), opacity.
  - Rectangle and ellipse ('shape', one style for both): outline and fill (PALETTE, each with None, as the quick bar's swatches have; the None of one is disabled while the other is None, so a shape can't be invisible), thickness 0.5 to 12 pt (presets 1, 2, 4, 8), opacity.
  - Line and arrow ('line'): color, thickness 0.5 to 12 pt (presets 1, 2, 4, 8), opacity.
  - Highlight ('hl'): its colors (HLP) and opacity.
  (The ranges and presets are Claude's choice: WIDTHS, comments.js:704, goes to 12 pt; the pen gets more room.)
- [x] A5 CmStyle gains opacity: `opacity:1` in CM_DEF's ink, shape, line and hl (comments.js:21; CmStyle.save keeps only CM_DEF's keys, and backup.js:464 rebuilds from CM_DEF). New pen drawings, shapes, lines, arrows and highlights take it (comments.js:339, 452, 486, 520; `opacity` set only below 1, as the opacity row does). CmStyle.save announces the change: `bus.emit('cmstyle',k)`. Claude's choice: the Inspector's opacity row on a comment also remembers the opacity for its kind, as cmSet (comments.js:693) does for color and width.
- [x] A6 Checks (smoke.js): clicking the active Pen opens its options and clicking it again closes them; P, then P again, the same; Escape closes them with the tool still Pen and the focus on the Pen button; a press outside closes them; choosing another tool closes them; with Rectangle in use, clicking the Shapes main part opens the shape options anchored to it, and the arrow still opens the members' menu; at 390 px, a tool hidden in More (Line, say) opens its options anchored to More when its key is pressed again; a swatch leaves the popover open and colors the next stroke; the thickness and opacity sliders change the next stroke and the next shape; the values survive a reload; the preview follows the controls; Highlight's options offer its own colors. Screenshots of the Pen's and the shapes' options.

Step B, the Pen:
- [x] B1 The Pen's strip button shows its color as an outlined dot, visible on the yellow active state and in dark, repainted on 'cmstyle' (ink) and when the strip is rebuilt; it changes no widths StripFit measures.
- [x] B2 A ring under the pointer shows the pen's thickness at the current zoom: for a mouse and a stylus (hovering and drawing), never for touch; hidden off the pages, on pointerleave, with another tool and during a pinch; it follows zoom changes, keeps a small minimum size so a thin pen still shows, and takes no pointer events.
- [x] B3 S-pen-4: strokes stay inside the page. Each point is clamped to cropOf(p) itself, so the drawing's box and selection box reach at most the crop plus half the stroke width; the writer pads an ink /Rect by 0 (setInk's box already holds the half width), so the saved /Rect stays within that too (review round 1, BB5).
- [x] B4 The joining rule: a new stroke joins the last drawing only with the same color, thickness and opacity (comments.js:523).
- [x] B5 Checks: the dot follows a swatch; the ring's diameter is the stroke width times the page's screen scale at two zoom levels, and no ring shows for touch; a stroke dragged past the page edge stays within cropOf(p) plus half the width (its box and the saved /Rect; a cropped page too); same style joins, a changed opacity starts a new drawing.

Step C, stylus only:
- [x] C1 Prefs `stylusOnly` (off by default): a toggle "Draw with a stylus only" in Settings (library.js:295, in the section that fits best or a new Drawing section, with a one-line note) and the same switch in the Pen's options; they stay in step.
- [x] C2 With it on, a finger on a page in the Pen tool never draws: it scrolls the page with Folio's own panning (startPan, viewer.js:474; the Pen's pages have `touch-action: none`, so the browser won't). A second finger ends the pan and pinch zoom works as today (view2.js:461); double-tap zoom is unchanged. A mouse and a stylus draw. Claude's choice: a touch that starts while a stylus stroke is in progress is ignored (it neither draws nor pans), so a resting palm can't move the page under the stylus. The Pen's status line (comments.js:514) says what draws.
- [x] C3 Checks with dispatched PointerEvents: stylus only on: a touch drag adds no ink and scrolls the desk; a pen drag draws; a mouse drag draws; a touch during a pen stroke does nothing; stylus only off: a touch drag draws (today's behavior); the Settings toggle and the Pen's switch agree and survive a reload.

Step D, the tour, the shortcut sheet and docs:
- [x] D1 Tour: the Annotate page tells the reader to click the Pen again to change its color (TOUR_PAGES and TOUR_PRACTICE in src/tour.js; text within WinAnsi; the unit check passes).
- [x] D2 Shortcut sheet (help.js, Help.sections()): a row saying that a tool's key pressed again opens its options (Claude's choice; no new Keys.bind combos).
- [x] D3 Docs: decisions.md (Claude's choices made here, marked as such), status.md, files.md (toolopts.js), extending.md (the `again` hook and the options builder, so later tools use them: the Eraser in v1.2.2; CmStyle's 'cmstyle' event), model.md (CmStyle's opacity; new comments' opacity), notes/look.md (the popover), README.md (what this adds moves from "Coming in version 2.0" into "What it does").
- [x] D4 Screenshots: the Pen's options at 2560 px, at 1280 px and in dark; the shapes' options; the ring.

Wrap-up (the agents' part; the main session does the merge prep):
- [x] Unit, server and browser suites pass (unit 276, server 64, browser 579 passed + 1 known S-cid-1)
- [x] Docs checked against the final code (nothing missing)

## Done
- Step A: A1 `chooseTool`/`toolAnchor` in app.js (strip, split main, split menu, key, More's items all go through it). A2/A4 src/toolopts.js: `ToolOpts.add(id, spec)` with controls of type color, range (presets, pct) and choice; the Eraser adds its spec with `read`/`write` for its own store. A3 `swatchGrid` in text.js (colorPop uses it). A5 CmStyle opacity, 'cmstyle' bus event, Inspector opacity remembered per kind. A6 smoke.js block "v1.2.1 step A" (part 1); tests/browser/page.py exposes CmStyle, HLP, ToolOpts. Part 1 and unit pass. Choices: the options also close from inside when the tool key is pressed (Pop focuses a control, the global handler skips inputs); a strip fit that disconnects the anchor closes them; the popover title for Rectangle/Ellipse is "Shapes"; the preview caps the stroke at 36 px; opacity range 0 to 100 as the Inspector. Not in decisions.md yet (step D).
- Step A check (independent): the A6 checks fail on the old src (Pen options never open) and pass on the new. Fix: `.to-pop` gets max-height and scrolls, so the tall shapes options stay reachable in a short window.
- Step B: PenDot, PenRing and the pen's clamp/joining in src/comments.js (dot CSS and .pen-ring in head.html before @@CSS). Dot: an ::after on the Pen's button (absolute, 8 px, 2 px ink outline), color from `--pc` set by PenDot.paint on renderStrip and 'cmstyle' (ink). Ring: one fixed div, window capture pointermove/pointerdown; diameter max(6, sw*v.zoom()); hidden for touch, off pages (elementFromPoint), other tool, pinch, pointerleave, blur; refreshed on 'zoom' and ink 'cmstyle'. Clamp: each point clamped to cropOf(p) itself (so the box is within the crop plus half the width). Joining also compares opacity. Smoke block "v1.2.1 step B" (part 1 passes, 248; unit 275). Screenshots: shot-pen-dot-1500, shot-pen-ring-1500 (shots dir of the main checkout's tests/.cache).
  Choices/gotchas: the writer's annRect pads an ink /Rect by the stroke width once more (save.js:521), so the saved Rect can reach crop + 1.5 widths; the check allows that (left save.js alone: the v1.1.4 lane owns the writer; a later fix could pad 0 for ink since setInk's box already includes sw/2). I did not run the clamp check against the old comments.js (the tool blocked overwriting it); the ring/dot checks cannot pass without the new code.
- Step C: `Pen.only()/setOnly(v)/hint()` in comments.js (Prefs `stylusOnly`, off by default; setOnly emits bus 'prefs'). Pen.down: with it on, a touch pans via `startPan` (now returns its `up` so a second touch pointer ends the pan; a non-primary touch or a touch while `Pen.stylus` (a pen stroke in progress) is ignored); mouse and pen draw. ToolOpts gets a `switch` control type (get/set, follows 'prefs'); the Pen's spec has it; Settings has a new Drawing section (library.js) with a note. Pen status line changes with the setting. Smoke block "v1.2.1 step C" (part 1: 262 pass; unit 275). tests/browser/page.py exposes Pen. Screenshots: shot-pen-stylus-1500, shot-settings-drawing-1500 (not yet at 2560/dark: step D4). Choice: the check that a touch is ignored was not run against the old code (the no-ink check obviously cannot pass without the change).
  Gotcha: `Settings.open()` returns a promise that resolves on close, so `page.evaluate(()=>__f.Settings.open())` hangs; wrap it in braces.
- Step D: D1 a Pen step in the tour's Annotate page (unit check); D2 a 'Its key again' row in the shortcut sheet's Document section (smoke check); D3 docs (decisions.md 'Tool options v1.2.1' line, status, files, extending, model, look, README); D4 smoke shots toolopts-pen 1280 and dark added (1500, 2560, shapes, ring, dot already). Part 1 264 pass, unit 276. Gotcha: SHOTS_DIR defaults to the main checkout's tests/.cache/shots (git-ignored); pkill was denied so the first part-1 run wrote there.

Round 2 group A done (CA1-CA3 all confirmed, fixed): .to-cv 224x56 with no object-fit; the sample drawn opaque on a scratch canvas and composited once at the opacity (Highlight draws directly); the frame as .to-prev::after. Three checks in smoke.js (size, one color in both halves, edge pixel < 225), each shown failing on 53b712a's head.html and toolopts.js. Part 1 290 passed, unit 276. No UI text changed.

Group B done (CB1 confirmed, fixed): Menu.open wrapped in toolopts.js closes the options when `at` is their anchor, so Enter on More matches a click; a second choice of Line from More therefore reopens the options (reaching More closed them), and the Line key pressed again closes them. smoke.js checks rewritten (Enter on More leaves no .to-pop; Enter on Line opens once; the key closes); on the old src three of them fail. Unit 276, part 1 292.

## Gotchas
- Stay in this worktree; the v1.1.4 lane works in .worktrees/fix-audit-output at the same time.
- Never use `git stash` (the stash is shared by every worktree). Never detach HEAD: no `git checkout <commit>` or `git switch --detach`; to see old code use `git show <rev>:<path>`, and to test a check against old code use `git checkout <rev> -- <files>`, then `git checkout HEAD -- <files>`. `git branch --show-current` must print feat/tool-options before every commit.
- Run the suites from this worktree's tests/ folder: `npm run setup` once (done by the main session), then `npm run unit`, `npm run server`, `npm run browser` (about six minutes; in the background). `FOLIO_PART=1|2|3` runs a third.
- smoke.js's sections share one scope: give new variables unique names and run `node --check tests/browser/smoke.js`. In `page.evaluate` and `waitForFunction` code use plain DOM, never Playwright-only selectors such as `:has-text`.
- Dispatched PointerEvents: give them `pointerType`, `pointerId`, `isPrimary`, `button`/`buttons`, `bubbles: true`; setPointerCapture throws for a pointer id the browser doesn't know, so check how Drag.track (and startPan) treat that before relying on capture in a check.
- Pop is a singleton (colorPop, the text bar's color and fillsign use it too): opening the options closes any other Pop.
- Step D check: a tool in use turned grey under the pointer (dark: unreadable label) right after clicking it again to open its options; `.tool[aria-pressed=true]:hover` now stays lit (also under forced dark), with a smoke check that fails on the old CSS (part 1: 265 pass). The tour's unit check was shown to fail on the old tour.

## Review round 1 (first Opus review, 2026-12-06): fixes
Fifteen findings (three reports of one stylus bug, two pairs of duplicates), five nits and two items from the main session's browser check; findings, verdicts and decisions: C:/Users/peter/AppData/Local/Temp/claude/52adf86ead55a873/6bc8992d-a211-49a9-88c8-89974d548b6c/scratchpad/rv121_fixes.md. One finding was refuted (an Eraser preview: v1.2.2 can make `.to-prev` depend on spec.sample).
Group A, the popover:
- [x] BA1 + MB2 Pop focuses the first enabled control; the options focus the chosen swatch
- [x] BA2 Pop stays below its anchor unless it fits only above; when it fits on neither side, the roomier side, capped and scrolling
- [x] BA3 a press on More closes options anchored to More (Pop's exempt option)
- [x] BA4 the options close when the anchor is hidden (no client rects) and on a window resize
- [x] BA5 the preview follows a zoom change
- [x] MB1 six swatch columns for grids of 6 or 11 swatches
- [x] BAN1 a backup restore repaints the dot and the status line ('cmstyle', 'prefs')
- [x] BAN2 the preview is a canvas (forced dark leaves it alone)
Group B, the Pen and stylus only:
- [x] BB1 (BB1b, BB1c) the stylus flag clears only for the pen's own pointer and on blur; startPan follows one pointer
- [x] BB2 a pen stroke ends a finger pan already running
- [x] BB3 (BB3b) the dot under forced dark (--pc-inv)
- [x] BB4 the dot's outline is currentColor
- [x] BB5 (BB5b) the saved ink /Rect isn't padded past setInk's box (round 2's CC1 found the fix incomplete for a widened or shrunk drawing and finished it)
- [x] BBN1 the ring sits below dialogs and popovers and follows the desk's scroll
Group C, checks and docs:
- [x] BC1 the dot's rebuild check rebuilds the strip, from a non-default color
- [x] BC2 checks for the key from inside the popover, the 'tool', group and document closes
- [x] BC3 decisions.md: the user's requests, then Claude's choices (the lit hover for every tool among them)
- [x] BCN1 extending.md lists the 'prefs' bus event
- [x] BCN2 files.md rows
Group A done (all eight confirmed defects, fixed: Pop.open focus/placement/exempt in text.js; ToolOpts canvas preview, six-column grids, focus on the chosen swatch, zoom refresh, resize and no-rects close in toolopts.js; applyPrefs emits in backup.js; checks in smoke.js step A/B blocks and the emulated forced-dark section). What was proven: most of Group A's checks were seen failing on the old code, but where the old run crashed on the canvas that was the only evidence; the Shapes focus check was never seen failing (it tests ToolOpts' own swatch focus, so it passes with Pop.open's old selector; round 2 renames it and adds Pop's own check); MB1's Highlight and Shapes column counts were not run against the old CSS by the lane (the independent checker did); BA4's two closes (hidden anchor, resize) are not separated by a check. Three checks the decisions asked for were dropped in round 1: BA2's colorPop placement, BB5's pdfium round-cap check and BBN1's scroll refresh (round 2, group D adds the first and the third; CC1 added the pdfium check). Part 1 278, part 2 178 + 1 known, part 3 139, unit 276.
Group A check: a stray change of object-fit contain to cover on the signature and stamp thumbnails (.sig-use img, .stamp-pick .st-it img) was put back.
Group B done (all ten confirmed, fixed): Pen.down's flag per pointer id plus blur, startPan filters by pointerId, Pen.pan ends a running finger pan; PenDot --pc-inv with FD.apply wrapped in look.js; dot border currentColor; annRect pads ink by 0 (save.js; the v1.1.4 lane also touches the writer, so a merge may need a look at that one token); ring z-index 860 and a scroll refresh. Checks in smoke.js (step B and C blocks, emulated forced dark); unit 276, part 1 283, part 2 179 + 1 known.
Group B checks shown failing on the old src (dot outline, ring layer, saved /Rect twice, palm lift-and-land, pan ended by the pen, emulated forced dark dot); the rotated-ink /Rect check is a guard that passes either way.
Group C done (all five confirmed): BC1 the dot check rebuilds the strip (setGroup edit then comment) from a non-default color #2e7d32; BC2 checks for the key on the slider, another tool's key from inside the popover, a group switch and a document switch; BC3 decisions.md split into the user's requests, the audit fix and Claude's choices; BCN1 prefs in extending.md; BCN2 files.md rows. Mutations shown failing: no renderStrip repaint (dot rebuild), no popover keydown handler (slider key, Escape), no bus.on('tool') (key K inside the popover); the group and document checks are guards (the strip re-fit and Docs switch close it anyway). Part 1 287, unit 276.

## Review round 1 wrap-up (suites rerun after the fixes)
- [x] Unit 276 passed, server 64 passed, browser 603 passed + 1 known (S-cid-1); no failures, no code changes needed.
- [x] Docs checked against the round's commits (pdf-output.md gained a line on the ink /Rect).

## Review round 2 (first re-review, 2026-12-07): fixes
The first re-review of round 1 found one must-fix and five should-fixes (all confirmed by skeptics) and six nits. Findings, verdicts and decisions: C:/Users/peter/AppData/Local/Temp/claude/52adf86ead55a873/6bc8992d-a211-49a9-88c8-89974d548b6c/scratchpad/rv121b_fixes.md. The main session's browser check of round 1 (14 checks on 09f7ff9's build: focus, canvas, zoom, six columns, placement, resize, More at 390, dark) passed.
Group A, the preview:
- [x] CA1 the canvas at 1:1 (224 x 56 CSS px, no object-fit)
- [x] CA2 faded as one object (offscreen canvas, one composite at the opacity)
- [x] CA3 its frame above the canvas (::after)
Group B:
- [x] CB1 More's menu opening for the options' anchor closes them, mouse or keyboard (Menu.open wrapped in toolopts.js)
Group C:
- [x] CC1 the saved ink pad: max(0, sw/2 - the smallest point-to-edge distance); a widened or shrunk drawing keeps its caps (pdfium)
Group D, docs and checks:
- [x] CD1 (and CDN1) decisions.md's placement wording
- [x] CDN2 colorPop from the text bar opens below its button
- [x] CDN3 Pop.open's own focus check; the Shapes focus check renamed
- [x] CDN4 files.md: startPan versus the Pen's finger pan
- [x] CDN5 the ring's scroll refresh and z-index checks
- [x] CDN6 the progress note says exactly what was proven

Group C done (CC1 confirmed, fixed): save.js `inkPad` (half the width less the nearest point's distance to the box edge, min 0) replaces the 0 pad; pdf-output.md's paragraph corrected. Checks in smoke.js's saving section (widened to 12 pt through the bar: /Rect holds the stroke, and pdfium shows the end cap whole; shrunk drawing's /Rect), all three shown failing on the old writer; the existing rcK checks guard the fresh stroke. Unit 276, part 1 292, part 2 182 + 1 known.

Group D done (all confirmed): decisions.md's placement wording (below unless it fits only above; roomier side, capped, scrolls); files.md startPan versus the Pen's finger pan; smoke.js: colorPop from the text bar (button in the lower half of the window) opens below its button with no max-height, Pop.open's own focus check (disabled first button; `Pop` added to `__fi` in tests/browser/page.py), the Shapes focus check renamed, the ring's z-index compared with #scrim, .pop, #toasts, and a scroll check (the ring hides when a scroll moves the page from under a still pointer). Mutations shown failing: Pop.open's selector back to `button,input`, the scroll listener removed, ring z-index 875, a placement rule that flips up on more room above. Round-1 and Group A lines in this note corrected to say what was proven. Part 1: 296 pass; unit 276.

Review of group C: CC1 checked (its three checks fail on the old writer, pass now); moved annRect's comment back above annRect.

## Review round 2 wrap-up (suites rerun after the fixes)
- [x] Unit 276 passed, server 64 passed, browser 615 passed + 1 known (S-cid-1); no failures, no code changes needed.
- [x] Docs checked against the round's commits (look.md: the preview's 1:1 canvas, one-composite fade, frame, the Menu.open wrapper; files.md: toolopts.js wraps Menu.open; pdf-output.md already had inkPad).

## Review round 3 (second re-review, 2026-12-07): fixes
Three should-fixes (all confirmed) and seven nits. Findings, verdicts and decisions: C:/Users/peter/AppData/Local/Temp/claude/52adf86ead55a873/6bc8992d-a211-49a9-88c8-89974d548b6c/scratchpad/rv121c_fixes.md.
Group A:
- [x] DA1 the preview box is exactly the canvas's size (forced dark can't darken side bands)
- [x] DAN1 (and DAN5) the frame check reads a column away from a thin sample
Group B:
- [x] DA2 toolopts.js's Pop.open comment says what the code does
- [x] DA3 the text bar's color check guards its real precondition (more room above, the popover fits below)
- [x] DAN2 the S-pen-4 check's comment
- [x] DAN3 inkPad's unit checks
- [x] DAN4 docs: a fresh stroke's /Rect within the crop plus max(1, sw/2)
- [x] DAN6 the ring layer check's name
- [x] DAN7 this note's stale Next step and the BA2 wording
Round 3 group A done (DA1, DAN1, DAN5 confirmed, fixed): .to-prev is 224x56 centred (head.html), look.md corrected; smoke.js: box rect equals canvas rect (light and emulated forced dark), frame read at sw 1 in the box's first columns. Shown failing: old CSS (box check), ::after removed (frame check). Part 1 297, part 2 182 + 1 known, unit 276.
Round 3 group B done (all seven confirmed, fixed): DA2 comment reworded; DA3 guard asserts above>below and the popover fits below (cpT returns above, below, hh); DAN2/DAN4 comment and pdf-output.md say max(1, sw/2); DAN3 five inkPad unit checks (unit 281), and three more for the left, top and bottom edges after the third re-review (unit 284; dropping any of the four edge terms, or measuring a y term on the width, makes one fail); DAN6 check name and note; DAN7 stale Next step removed, BA2 reworded. DA3 mutation (Pop.open flipping up on more room above) fails the main placement check while the guard passes; part 1 297 passed.

## Review round 3 wrap-up (suites rerun after the fixes)
- [x] Unit 281 passed, server 64 passed, browser 616 passed + 1 known (S-cid-1); no failures, no code changes needed.
- [x] Docs checked against the round's commits (look.md and pdf-output.md were corrected in group A and B; nothing else missing).
- [x] Review round 3's checklist (DA1-DA3, DAN1-DAN7) ticked above.

Next step: Opus re-review of the fix round (main session).

## Third re-review (fix round 3)
- One finding, fixed by the main session: inkPad's unit checks caught only the right edge term. Three checks added (left: x -0.1 at sw 30 is 25; top: y 0.02 at sw 12 is 5, 4 if measured on the width; bottom: y 0.98 at sw 12 is 5). Run against seven broken variants of inkPad (each edge term dropped, either or both y terms on the width): each fails at least one check; restored, unit 284 passed.
- Main-session browser re-check of c93a694: 25 of 25 (bc121c/check3.js in the session scratchpad).
- Next step: merge main, release prep (FOLIO_BUILD v1.2.1, S-pen-4), release suites, merge.
