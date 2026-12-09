# v1.2.3 Hotfix: a drawing jitters while a stroke is added to it (fix/pen-jitter)

## Goal

The user's report (2026-12-08): "try drawing something, say a smiley face, then draw a line from its center to the bottom of the page. while doing so, the smiley face jitters and deforms, but snaps back to normal once the pen is released."

Fix it so that a drawing's strokes never move on screen unless they really moved: while a stroke joined to the drawing is drawn, while part of it is erased, and whenever its box changes in any other way that leaves the strokes where they are (undo or redo of a joined stroke, for example).

## Cause (the main session's investigation)

- A stroke started within 1.5 s of the last one, with the same style, joins that drawing (`Pen.down`, src/comments.js:551-581 on main at 4141413). Every animation frame, `setInk` recomputes the drawing's box from all of its points and `paintObj` repaints it: `place()` (src/core.js:287-291) moves and resizes the `.ob` element, and `ObjTypes.ink.paint` (src/comments.js:296-311) draws the strokes in an SVG that fills the element (`svgIn`, src/comments.js:212-218: viewBox `0 0 w h`, the box in points, `preserveAspectRatio="none"`; CSS `.cmsvg` at src/head.html:418 puts it at left 0, top 0, 100% wide and tall).
- The model is exact. `base=inkAbs(o)` is taken once, at the press, and rounding moves a point by under 0.05 pt. The movement is Chromium's: it rounds an SVG element's position on screen to whole device pixels. When the box's left or top edge moves by a fraction of a pixel, the whole drawing drifts with it, then jumps back, in a sawtooth: up to about 1 device pixel at 100% display scaling, 1.2 at 125%, and 1.5 at 150% (zoom 233%).
- It shows when the new stroke moves the box's left or top edge, for example a line from the smiley's center toward a bottom corner, past the face's left edge. Straight down, the box grows only to the right and the bottom, and the face moves under 0.3 px. On release the box stops changing, so the drawing settles: "snaps back".
- Measured on v1.3.0, on the real GPU (D3D11) and headless: the smiley's upper half moved up to 1.35 CSS px (1.7 device px) between frames, with pixels changing by up to 126/255.
- A bare page without Folio's code reproduces it: the main session's scratchpad, `bcpen/mech/mech2.js`.
  - Its mode "viewBox box grows left" (today's structure): a 1.2 px sawtooth.
  - Its mode "page-anchored svg + translate g": 0.01 to 0.03 px, which is only the 0.01 pt rounding of path coordinates.
  - Playwright's headless shell, the browser the suite uses, shows the same 1.2 px sawtooth, so the suite can check it.

## Decisions (the main session's)

- **M1 Fix it where drawings are painted, for every drawing: anchor the ink's SVG at the page's origin, not at the drawing's box.**
  - **The helper.** Add `svgPg(el,o,v)` next to `svgIn`, with a comment saying why. `ObjTypes.ink.paint` becomes `paint(o,el,v)` and uses `svgPg(el,o,v)` instead of `svgIn(el,o.w,o.h)`.
  - **The element.** It is created like svgIn's: an `svg` with class `cmsvg` and `preserveAspectRatio="none"`, appended to el and kept as `el._svg`.
  - **The rounding.** Let `X=Math.round(o.x*1000)/1000` and `Y=Math.round(o.y*1000)/1000`. These are exactly the numbers `place()` passes through `zpx` (src/core.js:28), and the SVG uses their negatives. Write them as `-X`, never as `Math.round(-o.x*1000)/1000`, which rounds halves the other way.
  - **Position.** `style.left` = `calc(var(--z) * ${-X}px)` and `style.top` = `calc(var(--z) * ${-Y}px)`.
  - **Size.** The page's: W = v.p.w and H = v.p.h, with 1000 for each when paint gets no view. `style.width` = zpx(W) and `style.height` = zpx(H).
  - **The viewBox.** `${-X} ${-Y} ${W} ${H}`.
  - **When each is set.** All five (viewBox, left, top, width and height) are set on every paint, before the cache check, and each only when its value has changed, as svgIn already does for its viewBox.
  - **The paths stay exactly as they are**, box-relative through `smoothPath(a,o.w,o.h)`, with the hit path and the visible path. So the paint cache (`s._k`, `s._p`) and its key don't change.
  - **Why it works.** The box's left plus the SVG's left is the page's origin whatever the box does, so Chromium rounds the SVG's position the same way every frame. The viewBox offset puts the content back where the box is, with fractional precision.
- **M2 Only ink.** The other SVG objects keep `svgIn`: markup during a text-selection drag, a measurement's vertex edit, lines, shapes and stamps. Their content changes with their box, or rarely has a part that stays still while the box moves. Measure's live drawing uses its own page-coordinate layer (`mlive`), so it doesn't have the problem. The general cause goes in notes/drawing.md, with a line saying markup and measurement edits could be anchored the same way if anyone notices a shift there.
- **M3 `Pen.down` and the eraser stay as they are.** In particular, don't touch src/comments.js:559, Pen.down's join line. v1.3.1 (feat/comments-behind, in its own lane) changes it, and this branch merges first.
- **M4 Rotation, opacity, blend, forced dark and zoom keep working.** The SVG stays a child of the `.ob` element, so the element's `rotate()` (around the box's center), its opacity and its blend still apply to it, and the zoom is still the `--z` variable.
- **M5 The version.** This is v1.2.3, in the v1.2 pen series, a hotfix numbered the way v1.1.6 was. The branch is fix/pen-jitter, from main at 4141413 (v1.3.0). It merges before v1.3.1, so checkpoint 1 includes it. FOLIO_BUILD becomes 'v1.2.3' in the main session's merge prep, not here.

## Checklist, in one step

- [x] **A1 src/comments.js: `svgPg` and the ink paint, as M1 says.**
  - The SVG keeps the class `cmsvg` (pointer-events none, overflow visible).
  - Its inline left, top, width and height override the class's 0 and 100%.
- [x] **A2 Check what might assume the ink's SVG fills its element or read its geometry, in src/ and tests/.**
  - Grep for `_svg`, `cmsvg`, `viewBox`, `ob-ink`, `getBBox`, `getScreenCTM` and `getBoundingClientRect` on ink.
  - Read the forced-dark code (src/look.js), the eraser (src/eraser.js) and selection and hit-testing. The `.hit` path takes pointer events: clicking a drawing's stroke in Select must still select it, and hovering a stroke must show the move cursor.
  - Look for anything that clones the objects' DOM.
  - Fix or record each.
- [x] **A3 Browser checks in tests/browser/smoke.js: a new block of its own.**
  - **Where.** Header `/* ----- v1.2.3: a drawing holds still while strokes join it ----- */`, placed immediately before the `/* ----- v1.2.2 step C: the Eraser (Folio's own comments) ----- */` header (smoke.js:1336 on main). v1.3.1 adds checks inside and after the Eraser block, and this place keeps the two branches from colliding.
  - **Scope.** It opens its own page with test.pdf, like the v1.2.x blocks (pS, pB, pC, pD), and uses unique variable names. Pixels are read with Python and PIL through the suite's existing helper pattern (see the PYX call near smoke.js:3801).
  - **(a) The jitter.**
    - With the real Pen (page.mouse), draw one drawing in strokes under 1.5 s apart: a circle of radius about 60 px and two short strokes for eyes.
    - Within 1.5 s, press at the circle's center and draw a joined stroke toward the page's bottom-left, in steps chosen so the box's left edge moves left by uneven fractions of a pixel each step (the bottom moves down too).
    - Before the stroke, and at about ten points mid-drag (each after two animation frames), screenshot the drawing's upper half: a clip ending above the eyes' lower ends, which the new stroke never enters. Compute the dark-ink centroid (x and y, in device px).
    - Assert that every mid-drag centroid is within 0.15 px of the one before the stroke, and that the drag moved the box's left edge by at least 30 px, so the check exercises the case.
    - Also assert the structure: the ink's SVG has viewBox `-X -Y W H` (X and Y rounded to 0.001, W and H the page's size), and its style left and top are exactly the negation of the element's.
    - It must fail on today's code, where the centroid moves up to about 1 px: see it fail.
  - **(b) The eraser.**
    - In one drawing, draw a long horizontal stroke about 400 px long, then a short stroke near its right end.
    - Rub away its left end with the Eraser in steps that move the box's left edge right by uneven fractions of a pixel.
    - The short stroke's centroid stays within 0.15 px mid-drag. It must fail on today's code: see it fail.
  - **(c) Placement (a guard: today's code passes it too).**
    - The visible stroke (the second path) of a drawing made of straight two-point strokes must sit where the model says. Straight strokes make the path's box the points' box.
    - Cases: a drawing at a fractional position; one resized unevenly (o.w changed, then objsChanged); one turned 30 degrees; each at two zoom levels; and one near the far corner of a 2000 by 3000 point blank page, added through the app's own code.
    - Compare each visible path's `getBoundingClientRect` with the client rectangle of its points: inkAbs(o) through nativeToClient. Allow 1 px; widen the expected rectangle by half the stroke width times the zoom if the browser's rectangle includes the stroke.
    - If the screen-against-file comparison (scRun and scOk, near smoke.js:2382) has no pen drawing, add a plain one and a turned one there.
  - Screenshots aren't needed (no new UI).
- [x] **D1 docs/roadmap.md.**
  - A v1.2.3 section after v1.2.2's, titled "### v1.2.3 Hotfix: a drawing jitters while a stroke is added to it (fix/pen-jitter)". It holds the user's report (short), the cause in two sentences, the fix and the checks.
  - A row in "At a glance" after v1.2.2's: `| v1.2.3 | fix/pen-jitter | Hotfix: a drawing jitters while a stroke is added to it | v1.3.0 | v1.3.1 | S |`.
  - No History line: the main session adds it at the merge.
- [x] **D2 The other docs.**
  - docs/notes/drawing.md: how drawings are painted (the page-anchored SVG and why, with the measured sawtooth) and the other SVG objects (M2).
  - docs/testing.md: the new checks.
  - docs/status.md: only if it mentions the jitter.
  - docs/files.md, model.md and extending.md: only where something they say has changed, such as a description of svgIn or of the ink paint.

## Done

- Plan (the main session).
- Step 1 (A1 to A3, D1, D2): `svgPg` and `ObjTypes.ink.paint(o,el,v)` in src/comments.js as M1 says (the five properties set each paint, each only when changed). A2: nothing else reads the ink SVG's geometry (grep of `_svg`, `cmsvg`, `viewBox`, `getBBox`, `getScreenCTM`, look.js, eraser.js, objects.js; the images.js drag ghost clones only image-type elements); recorded: none to fix. A3: the "v1.2.3" block in smoke.js before the Eraser block: (a) Pen, (b) Eraser, (c) placement, plus (d) a Select hit-test check (my addition). D1 and D2 written (roadmap section and At a glance row, notes/drawing.md, extending.md, testing.md; status, files and model needed nothing).
- Choices: (1) the clip of check (a) is [200,258,420,283] (the steep part of the circle, not its flat top): Skia snaps edges to a quarter pixel vertically, and the flat top showed 0.2 px of noise in two frames on the OLD structure too. Measured: new 0.064 px (Pen) and 0.014 (Eraser); old 0.57 and 0.186; threshold 0.15 as the plan says. (2) Check (c) compares with the box of the points in the drawing's own frame, turned (Chromium's rectangle of a turned path is that of its turned box, not of the turned segment). (3) (c) adds a 2000x3000 page via Pages.begin/done and removes it with Pages.remove at its end.
- Seen failing on the old code (src/comments.js from HEAD): the jitter checks, the structure check and the eraser check.

## Gotchas found

- elementFromPoint at some page points hits test.pdf's form fields: the Select check draws at y 640.
- Skia's quarter-pixel vertical snapping (see Choices).

## Review round 1 (the main session's decisions are in the brief: scratchpad rv123_fixes.md)

The Opus review found no defect in src/comments.js (the arithmetic, the cancellation, rotation, pages, opacity, zoom, the paint callers and hit-testing all checked). Its findings are in the tests and the docs:
- [x] RA1 (with RA1b, the same finding from the other area) A plain and a turned pen drawing in the screen-against-file comparison: a plan item that was skipped without a word.
- [x] RT1 The eraser check (b): move the short stroke clear of the long one and clip only the short stroke, so the old code's drift clears the limit by a wide margin.
- [x] RN1 notes/drawing.md: the leftover movement comes from the model's rounding (setInk's 1e-4 of the box, smoothPath's 0.01 pt).
- [x] RN2 Check (a): refresh the pen's join timer just before the press; the check still asserts the join and the left edge's move.
- [x] RN3 notes/drawing.md and this note's gotcha: `.pc`'s `overflow: hidden` (not `.pw`'s content-visibility) keeps the page-sized SVG from adding scroll area, in the pages, the thumbnails and Organize.

## Review round 1 fixes (Group R)

- RA1/RA1b: scRun case 'a plain and a turned pen drawing' (smoke.js, after the footer/watermark case): two sw 10 drawings (plain, rot 30) plus a blank control box. Guard; seen failing with svgPg's viewBox origin broken to `0 0` (max difference 255), passing restored.
- RT1: short stroke moved to [470,420,476,440,482,460], clip [455,410,497,470]. Old code (main's comments.js) drift 0.41 px (limit 0.15; the new code stays under it); Pen check old 0.57.
- RN1, RN3: wording in notes/drawing.md. RN2: the check sets Pen.last.t just before the press.
- Suites: browser parts 1 and 2 pass (391, 350, 0 failed).

## Step 2 (the main session, after review round 1's re-review): the stroke being drawn is its own path

**Why.** With the page-anchored SVG alone, a joined stroke still renormalizes the whole drawing every frame. `setInk` stores points to 1e-4 of a box that changes every frame, so the drawing's points move by up to 0.04 pt. Skia's quarter-pixel edge quantization turns that into a shimmer: on the GPU, in the bottom-left case, the smiley's centroid still moves 0.28 CSS px, with up to 31 pixels changing by up to 85/255. For comparison, the old build moved 1.35 px over 377 pixels, and a control where the stroke starts a separate drawing moves exactly 0.

The main session's prototype draws the stroke being drawn as its own path in the drawing's SVG and merges it on release. During the stroke no pixel of the smiley changes: the centroid moves under 0.02 px in four scenarios. On release, when the stroke merges, 5 to 15 pixels change once. Each frame's work also becomes the stroke's own points instead of the whole drawing's.

**Decisions.**
- **M6 `Pen.down` (src/comments.js).** The lines after the join check change; the join line itself stays as it is (M3).
  - **At the press.** A joined drawing isn't touched: no setInk until the release. A new drawing gets `setInk(o,[pts])` at the press (its box around the first point), as today; then `syncObjs(v)` as today.
  - **The live path.** One SVG `path`, created at the press with the visible path's attributes: fill none, stroke the drawing's color, stroke-width its sw, round caps and joins. It is appended to the drawing's SVG (`v.omap.get(o.id)._svg`), and appended again whenever it's found detached: a repaint replaces the SVG's innerHTML, and a re-sync can replace the element.
  - **Its d.** `smoothPath` of the points in the SVG's user units, with sx = sy = 1. User units are page points plus the viewBox's offset: u = x + vb.x and v = y + vb.y, with vb read from the SVG's viewBox. It's drawn once at the press, so the first point shows at once as today, then on each animation frame.
  - **On release.** Cancel the frame and remove the live path. Then, as today: setInk with the simplified stroke, markDirty, Viewer.refresh, bus 'geom', Pen.last.
  - **On cancel** (Escape, blur, pointercancel). Cancel the frame, remove the live path, then History.revert().
  - **The reference.** The prototype is the main session's scratchpad copy rel123a/src/comments.js (C:/Users/peter/AppData/Local/Temp/claude/52adf86ead55a873/6bc8992d-a211-49a9-88c8-89974d548b6c/scratchpad/rel123a/src/comments.js). Its Pen.down differs from the branch's only by this change: diff it against the branch's file. Write the code comment in Folio's style.
- **M7 The eraser keeps renormalizing every frame.** Its strokes change anyway. With the page-anchored SVG, a still stroke moves only by the model's rounding, and only when the box changes.

**Checklist.**
- [x] **B1** M6 in Pen.down.
- [x] **B2 Check (a) tightened.**
  - During the joined stroke, the smiley's clip doesn't change at all: no pixel by more than 20 levels at any mid-drag sample, and the centroid within 0.05 px.
  - Mid-drag, the drawing's visible path's d, the SVG's viewBox and o.paths (the same array) are unchanged.
  - It must fail on the branch before B1, where the anchoring alone shimmers: see it fail. It must still fail on the old code too.
- [x] **B3 New checks in the v1.2.3 block.**
  - **(e) The live path.** During a drag there is exactly one extra path in the drawing's SVG. It has the drawing's stroke color and width, and its points are where the pointer went: its bounding box matches the pointer's path through nativeToClient within 1 px. After the release it's gone and the drawing has one more path. Escape mid-stroke removes it and leaves the drawing and the undo stack as before. A new drawing's first press shows a dot at once, before any move.
  - **(f) Opacity.** On a drawing at opacity 0.5, a joined stroke crossing an existing stroke looks the same at the crossing mid-drag as after the release, because the element's opacity groups both paths.
  - **(g) Forced dark.** In the emulated forced-dark section, with unique names: the live path's color matches the final path's (computed stroke, or pixels).
- [x] **B4 The turned screen-against-file case (re-review finding, must-fix).** In the case 'a plain and a turned pen drawing':
  - Set rot after setInk (`f.setInk(d,[pts]);d.rot=rot;`).
  - Move the turned drawing's box onto the turned stroke: [377,572,383,578], the point 40 pt below the center, turned 30 degrees.
  - Add a control box where the unturned stroke would be, [397,577,403,583]. It is blank on screen and in the file.
  - Pass scOk's `extra`, so the turned box must really show the drawing's purple on screen.
  - See it fail with the turn dropped on screen (for example place() without its rotate, temporarily), and pass on the real code.
- [x] **B5 Docs.**
  - notes/drawing.md: the live stroke as its own path and why, with the measured numbers. Also the re-review's nit: the Eraser check's old drift is about 0.4 px; the Pen check clips the steep part of the smiley's arc, and the Eraser check clips a short stroke clear of the long one.
  - The roadmap's v1.2.3 section: a paragraph for step 2 and its checks.
  - testing.md: the new checks.

## Step 2 done (the implementer)

- B1 Pen.down as in the prototype (identical but for a code comment). B2 check (a): clip pixels <=20 levels, centroid 0.05, frozen d/viewBox/paths probed mid-drag; the structure check now reads after the release (the box doesn't move mid-stroke any more), as do the 'joined' counts. B3 (e) live path, Escape, first-press dot; (f) opacity (colour 226,147,147 at crossing and alone); (g) emulated forced dark. B4 rot after setInk, boxes [377,572,383,578] and control [397,577,403,583], scOk extra. B5 docs.
- Seen failing: before B1 (HEAD's comments.js): the pixel/centroid, frozen and live-path checks, Escape, dot (parts 1); B4 failed with place()'s rotate dropped (part 2). Suites: browser 396 / 351 / 144, 0 failed (one flaky 'initials' failure in a first part 1 run, not seen again).
- Choice: (f) compares colours (crossing vs alone vs after release) with tolerance 6.

## Next step (before step 2's notes)

Step 2 (B1 to B5): the implementer, then the independent check, then the suites; then the Opus review of the branch (main session).

Wrap-up done: suites on the final code (unit 429 passed, server 64 passed, browser 882 passed, 0 failed, none known); docs checked against the code (roadmap, notes/drawing.md, extending.md, testing.md written; status, files, model, tour, shortcuts and README need nothing).

## Gotchas

- Never cd into the main checkout or another worktree: v1.3.1's lane works in `.worktrees/feat-comments-behind`.
- The layers sit inside `.pc`, which has `overflow: hidden`, so the page-sized SVG (even a turned drawing's) adds no scroll area in the pages, the thumbnails or Organize.
- Name log files with the prefix `fix-pen-jitter-` in your own scratch folder, and take counts from your own run.

## Review round 1 fix round: suites

- All Group R items (RA1, RA1b, RT1, RN1, RN2, RN3) ticked above; docs checked against the code, nothing missing.
- Suites on the final code: unit 429 passed, server 64 passed, browser 883 passed (882 plus the new pen case in the screen-against-file check), 0 failed, none known.
- Independent check of step 2: all five items read against the code and plan, no defect. Old comments.js put back: part 1 fails 6 checks (centroid/pixels, frozen path, live path, Escape, dot, opacity counts), part 2 fails (g), part 3 passes (no step-2 check there); restored, part 1 passes 396.

## Wrap-up after step 2

- Suites on the final code (HEAD after step 2): unit 429 passed, server 64 passed, browser 889 passed, 0 failed, none known (794 s).
- Docs checked against the code (CLAUDE.md's list): roadmap, notes/drawing.md, testing.md and extending.md cover the page-anchored SVG and the live stroke path; status, files, model, tour, shortcuts and README need nothing (no new UI, no key, not listed under Coming in version 2.0).

## Review round 2 (step 2 and the whole branch; the main session's decisions are in the brief: scratchpad rv123c_fixes.md)

The Opus review found no defect, only nits. The main session's GPU check of step 2 (50fef1a, Chromium with the GPU, CDP screencast): the smiley's centroid moves at most 0.044 px in five setups (100%, 125% and 150% display scaling; mouse and pen; up to 3440 px wide), against 1.347 px on main and 0.283 px after step 1, identical to the prototype; a mid-stroke frame shows the live stroke.

- [x] SN1 testing.md's v1.2.3 bullets and jpath's comment in smoke.js: the Pen check's drawing isn't touched until the release (centroid within 0.05 px, no pixel over 20 levels, d, viewBox, paths and box unchanged mid-stroke); the Eraser case (b) is the one whose box moves mid-drag (0.15 px).
- [x] SN2 Check (g) compares the stroke's pixels mid-stroke and after the release under the emulated forced-dark detection (the computed-style asserts stay); seen failing with a paint-only difference on the live path; testing.md and the roadmap say what it checks.
- [x] SN3 notes/drawing.md: on cancel the live path is removed and `History.revert()` puts the drawing back (nothing is merged).

## Review round 2 fix round (Group S)

- SN1: testing.md's v1.2.3 bullets and jpath's comment describe the Pen check as it is since step 2 (untouched drawing: 0.05 px, 20 levels; box moves only at the release) and the Eraser case (b) as the one that moves the box (0.15 px); the roadmap's step 2 paragraph already said so.
- SN2: check (g) now also compares the joined stroke's mean colour in a clip [198,150,202,170] mid-stroke and after the release (within 6 per channel; blue minus red at least 60, red under 120). Seen: after the release the clip is rgb(31,95,214) (blue-red 183, red 31). Seen failing with `lp.style.opacity='0.3'` on the live path (mid 160,180,216 against 31,95,214); src/comments.js restored (git diff empty). testing.md and the roadmap updated.
- SN3: notes/drawing.md: cancel removes the live path and History.revert() puts the drawing back; triggers checked against Drag.track (Escape, pointercancel, blur, Drag.abort for a pinch).
- Browser part 2: 351 passed, 0 failed.

## Next step

(Done) Review round 2's fix round (Group S: SN1 to SN3), then the suites; then the main session's release prep (no re-review: tests and docs only).

## Review round 2 fix round: suites and wrap-up

- SN1 to SN3 are ticked above; docs checked against the code (roadmap, notes/drawing.md, testing.md already match; status, files, model, extending need nothing more).
- Suites on the final code: unit 429 passed, server 64 passed, browser 889 passed, 0 failed, none known (727 s).

## Next step

Opus re-review of the fix round (main session).
