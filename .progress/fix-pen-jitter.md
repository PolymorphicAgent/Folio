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

- [ ] **A1 src/comments.js: `svgPg` and the ink paint, as M1 says.**
  - The SVG keeps the class `cmsvg` (pointer-events none, overflow visible).
  - Its inline left, top, width and height override the class's 0 and 100%.
- [ ] **A2 Check what might assume the ink's SVG fills its element or read its geometry, in src/ and tests/.**
  - Grep for `_svg`, `cmsvg`, `viewBox`, `ob-ink`, `getBBox`, `getScreenCTM` and `getBoundingClientRect` on ink.
  - Read the forced-dark code (src/look.js), the eraser (src/eraser.js) and selection and hit-testing. The `.hit` path takes pointer events: clicking a drawing's stroke in Select must still select it, and hovering a stroke must show the move cursor.
  - Look for anything that clones the objects' DOM.
  - Fix or record each.
- [ ] **A3 Browser checks in tests/browser/smoke.js: a new block of its own.**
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
- [ ] **D1 docs/roadmap.md.**
  - A v1.2.3 section after v1.2.2's, titled "### v1.2.3 Hotfix: a drawing jitters while a stroke is added to it (fix/pen-jitter)". It holds the user's report (short), the cause in two sentences, the fix and the checks.
  - A row in "At a glance" after v1.2.2's: `| v1.2.3 | fix/pen-jitter | Hotfix: a drawing jitters while a stroke is added to it | v1.3.0 | v1.3.1 | S |`.
  - No History line: the main session adds it at the merge.
- [ ] **D2 The other docs.**
  - docs/notes/drawing.md: how drawings are painted (the page-anchored SVG and why, with the measured sawtooth) and the other SVG objects (M2).
  - docs/testing.md: the new checks.
  - docs/status.md: only if it mentions the jitter.
  - docs/files.md, model.md and extending.md: only where something they say has changed, such as a description of svgIn or of the ink paint.

## Done

- Plan (the main session).

## Next step

Step 1 (A1 to A3, D1, D2): the implementer, then the independent check, then the suites.

## Gotchas

- Never cd into the main checkout or another worktree: v1.3.1's lane works in `.worktrees/feat-comments-behind`.
- The page's `.pw` has `content-visibility: auto`, which contains its paint, so the page-sized SVG adds no scroll area. Check this anyway on a page whose crop differs from its full size.
- Name log files with the prefix `fix-pen-jitter-` in your own scratch folder, and take counts from your own run.
