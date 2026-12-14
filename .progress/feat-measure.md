# v1.6.0 Measure: corners and lengths, snapping, labels (feat/measure)

**Goal** (roadmap, v1.6.0): all of the user's Measure feedback ("snapping for distances and distance labels", "distance resizing"; the user asked to "dedicate a 3rd digit version and add everything", snapping to the PDF's own lines included) and improvement C, in one version, built in steps on one branch and merged once. It also fixes the audit items S-measure-24, S-measure-25, C2-5, C2-7 and C2-8. Checkpoint 2 follows it (tag v1.6.0).

**Plan:** the roadmap's v1.6.0 section, corrected by the decisions and roadmap changes below.
- Four Sonnet readers mapped the code at 3abe5f9, and an Opus planner checked the map; its maps and plan are in the main session's scratchpad (lanes/v160_maps.json, lanes/v160_plan.json).
- An Opus plan review (three lenses, a Sonnet skeptic per finding) then checked this note, and its 36 findings are folded in. An Opus re-check of the revised note found 13 more (12 upheld, all folded in).
- src/ line numbers are as of 3abe5f9 (main's src/ is unchanged at 49fe062).
- **v1.5.1 merged before this branch opened** (main 9b156ea; the branch starts at ca5bad2). It changed build.sh, src/feedback.js, forms.js, help.js, library.js, objects.js (only around lines 783 and 848), organize.js, save.js, tour.js and the new pageclip.js, plus page.py and smoke.js (one line at 567, then part 3 after line 6949). Line numbers this note cites in those files may have moved: find the code by its text. objects.js:263 and :448 and smoke.js's Measure checks (about 5285 to 5495) are where they were.

**Runs beside:**
- **v1.4.1** (feat/picture-glyphs, in its build lane) changes the text writers:
  - save.js's text paths, text.js, pdffonts.js, watermark.js, pagetools.js, streams.js's inline and redaction code, and a new glyphs.js;
  - it leaves measurement labels on clean(), because their text is WinAnsi by construction;
  - it adds a comment at measure.js:232 and a unit row checking that every unit's mText passes stdText unchanged.

  Labels here must stay WinAnsi (F2 and step 6's WinAnsi row), and that comment line is kept when the branches meet.
- **v1.5.1** (feat/page-clipboard) merged before this branch opened: pageclip.js is in build.sh's ORDER, and objects.js's paste listener, help.js, tour.js, page.py and smoke.js's part 3 have its changes.
- **Keeping merges small:**
  - your new file goes at the end of ORDER, on a line of its own;
  - your page.py names go on a line of their own (`window.__fm=`, A10);
  - your smoke.js sections go in part 2, after the Measure section (about smoke.js:5351);
  - keep objects.js's changes to the `scaled` call (A8) and the `ownOutline` test (B2), and core.js's to the MODK line (G2).

## Decisions (the main session's; Claude's choices go into decisions.md as such, the user can change them)

### M1 One geometry rule
- **The object:** a measurement stays `{kind, pts (flat, relative to a box padded by 6, kept to 1e-9 pt since round 5), lab, color, sw, ann, rot 0, x, y, w, h}`. No new object field.
- **One refit:**
  - one pure `mRefit(P)` (absolute points → {x,y,w,h,pts}) is the math make() uses today (measure.js:165-166);
  - `MeasureT.refit(o,P)` applies it with rot 0;
  - every edit goes through it: make, corner drags, adding and removing corners, the Length field, the group resize, the legacy normalisation;
  - every move of a drag is computed from the absolute points stashed at the press, never cumulatively, because refits would drift;
  - smoke.js:854's '6,6,166,6' pins the pad and the rounding.
- **Legacy measurements:**
  - **What they are:** the old Inspector's Width, Height and Rotation (S-measure-24) or a group resize (S-measure-25) may have left rot≠0, or a box that doesn't bound the points.
  - **The decision:** keep what the user saw (Claude's choice, decisions.md). place() (core.js:347-350) turned a rot≠0 measurement's div on screen, label included, while the writer ignored rot, so screen and file disagreed. Each absolute point (o.x+pts) is rotated by o.rot about the old box's centre (o.x+o.w/2, o.y+o.h/2): x' = cx + dx·cosθ − dy·sinθ, y' = cy + dx·sinθ + dy·cosθ, as CSS rotate(θdeg) in y-down space. A dragged label's offset o.lab is rotated by o.rot too. Then refit with rot 0. The saved file then matches what the screen showed.
  - **A box wider than its points** (rot 0) is a plain refit, with no change on screen.
  - **When:** on 'doc' and in the History.restore wrapper (measure.js:62), without a History step, so undo never brings the old turn back.

### M2 Corners
- **Drawing the overlay** (B2):
  - **Contents:** a selected, unlocked measurement in Select shows a dot on each corner (`.so-md`, data-h 'c0', 'c1', …) and a label grip (`.so-ml`, data-h 'lab') over the label's screen box (mLabelBox through deskPt).
  - **Drawn by:** ObjTypes.measure.outline (objects.js:263-264), in .so-outl, above .so-box (z-index, pointer-events auto).
  - **The ownOutline test:** Overlay.draw empties .so-outl on every draw (objects.js:263) and Overlay.now() runs on every drag move, so a dot would be replaced mid-drag. objects.js:263 becomes `if(!(one&&T1?.ownOutline)) this.outl.textContent='';`.
  - **The hook's own job:** ObjTypes.measure sets ownOutline, and its hook owns the whole container whenever it runs.
    - It keeps its key (object id, corner count, locked) on its own root node (`root.dataset.k`), never in a module variable.
    - It updates in place only when `c.firstElementChild===root&&root.dataset.k===key`; otherwise it runs `c.textContent=''` and rebuilds.
    - So a measurement selected again after a rectangle, a markup or a multi-selection (whose draws cleared the container and added their own outline or .so-o boxes) is rebuilt cleanly.
    - The custom path (objects.js:245) and any other selection still clear as today.
  - **Locked measurements** show no dots and no grip; handles stay [].
  - **A closed Perimeter** (M6) draws one dot for its first and last point (see mClosed below).
- **Routing:**
  - the dots and the grip route through Overlay.down's data-h (objects.js:303-311) to Drag.resize and then ObjTypes.measure.resizeDrag (objects.js:402);
  - Drag.resize filters locked objects (`movable`);
  - resizeDrag sends 'lab' to the label drag (one shared MeasureT.labelDrag) and 'cN' to the corner drag.
- **Touch** (Chromium ignores touch-action on SVG children: in a test on Chromium 159 with CDP touch events, `touch-action:none` on a `<g>` or a `<rect>` still panned and fired pointercancel, while on an HTML element or the `<svg>` root it held):
  - the dots and the grip are HTML with `touch-action:none`, plus a larger `::after` hit area under `@media (pointer:coarse)` as .so-h has;
  - no touch-action rule goes on the measurement's div, svg or label, so a finger still pans over an area's fill in Select;
  - the capture-phase label listener (measure.js:261-279) skips touch, so a tap on an unselected measurement's label selects it (objDown); the grip then drags it.
- **Closed shapes:**
  - one pure `mClosed(kind,P)`: an area is always closed; a perimeter is closed when its last point is within 0.01 pt of its first and it has at least 4 points (3 corners and the closing point);
  - every corner rule goes through it: a closed Perimeter draws n-1 dots, and dragging its corner 0 also moves the last point;
  - mNearestEdge gets closed=true for it;
  - the minimums count unique corners (a closed Perimeter keeps 3); removing its corner 0 drops the duplicate too and closes again on the new first point;
  - the Shift and snap references use the unique corner's neighbours.
- **Dragging a corner:**
  - the corner moves live, and its value shows in a readout;
  - Shift keeps 45° from the previous corner (from the next one for corner 0), applied by MeasureT.pick (B3), never by the drag itself;
  - undo is one step, pushed after a 2 px threshold;
  - cancelling (pointercancel, Escape, blur, a pinch) reverts and leaves no step.
- **Selecting a corner:** clicking a dot without moving selects that corner (MeasureT.corner={id,i}; it is not document state).
- **MeasureT.selCorner():**
  - this one accessor returns the selected corner only while its object exists, is the single selection, is unlocked and still has that corner;
  - otherwise it returns null;
  - every user of the selected corner goes through it: Delete, Backspace, the bar button and its visibility, Escape first;
  - MeasureT.corner is also cleared on 'sel', 'reset' and 'tool'.
- **Double-click:**
  - **The callers:** Hooks.objDbl takes no event and has three callers: objects.js:234 (dblclick on #selo), the touch double tap (objects.js:393), and imgtools.js:545 (a capture pointerdown at a mouse double-click's second press, registered before text.js's lastDown listener). So ObjTypes.measure.dbl reads lastDown (text.js:642, under 800 ms old).
  - **Adding a corner:** on a perimeter or area, a double-click within 8 screen px of an edge (pure mNearestEdge) adds a corner there.
  - **Refused inserts:** mInsertCorner refuses (returns null) within the dot radius (8 screen px, passed in page units) of an existing corner, or at t within 0.01 of either end. When an edge is within 8 px, dbl always returns after trying the insert: a refused insert does nothing (no comment, the selected corner unchanged). So a double-click on a dot adds nothing and opens nothing.
  - **The rest of the press:** only the imgtools.js:545 route runs dbl at the second press itself, before that press reaches Overlay.down and Drag.move (the other two callers fire after the press's move).
    - After an insert, dbl sets `MeasureT.swallowAt=performance.now()`.
    - measure.js wraps Hooks.overlayDown (imgtools.js:47, called at objects.js:302 before the routing). The wrapper swallows one press arriving within 50 ms of it (returns true) and clears the flag either way. No objects.js change.
    - So a wobble mustn't move the measurement.
  - **Opening the comment:** only a distance, a locked measurement, or no edge within 8 px opens it (`if(o.ann) CmPop.open(o,p)`), as for every other comment type (comments.js:261-350).
- **Removing a corner:**
  - Delete or Backspace, by wrapping Keys' 'delete' and 'backspace' as imgtools.js:54-61 does;
  - for touch, a 'Remove corner' button on the selection bar (BarHooks, with selCorner() folded into a wrapped Hooks.barKey, imgtools.js:48);
  - minimums (unique corners, mClosed): an open perimeter keeps 2 corners, a closed perimeter and an area 3; a distance's corners are never removed; at the minimum, a flash says so in one sentence;
  - with no corner selected (selCorner() null, a locked measurement included), Delete falls through to deleteSel, which deletes it or flashes the lock message;
  - Escape clears a selected corner first (wrap Hooks.escapeFirst, imgtools.js:41).
- **Claude's choices:** the minimums, the bar button, X and Y as the first point (M3), the label grip, closed Perimeters (one dot for the first and last point), a refused insert doing nothing, and the legacy rule (M1).

### M3 The Inspector (S-measure-24)
ObjTypes.measure.geo replaces the generic X, Y, Width, Height and Rotation block (objpanel.js:100-111).
- **X and Y are the first point**, in the Inspector's display coordinates:
  - shown as `toDisp(p,o.x+pts[0],o.y+pts[1])` through ObjPanel.num with Units.fmt and parseLen, as xyFields does (comments.js:843-847);
  - set with `ObjPanel.edit(p,'Move',()=>moveDisp(o,p,v-cur.x,0))` (the same with dy for Y), with cur read inside the callback;
  - typing them moves the whole measurement.
- **A distance** shows Length:
  - typed with units: '12 ft', '3.5 m', '12 1/2 in', '½ in', or a bare number in the scale's unit;
  - the pure mParseLen reads every M_UNITS key, longest match first (mi before m, mm before m), plus ' and ";
  - zero and negative lengths are refused;
  - the first point stays put and only the second moves (pure mSetLength; a zero-length line falls back to +x);
  - a typed length is never rounded (M9).
- **A perimeter** shows its length, and **an area** its area and its perimeter, read-only.
- **Set the scale from this measurement** (improvement C):
  - a distance or perimeter asks for its real length;
  - an area asks for its real area, with the units offered as ², and calibrates by the square root (pure mCalibArea; Claude's choice);
  - calAsk (measure.js:173-186) gets a wording and kind parameter.
- **setScale:**
  - every scale change (the Scale dialog, calAsk, this button) goes through one MeasureT.setScale(S,label);
  - it pushes History, keeps unknown fields (`{...App.mscale,...S}`) with rnd checked by mRndFor (M9), repaints and re-renders the Inspector;
  - the History.restore wrapper needs no re-render: Sel.restore's Sel.set already re-renders the Inspector (objects.js:36-41, 162-165).
- No comment section in the measure panel: the comment is written with Enter (comments.js:836-840) or opened by a double-click (M2), and M10 saves it.

### M4 The group resize (S-measure-25)
- objects.js:448 becomes `ObjTypes[b.o.type]?.scaled?.(b.o,s,b)`; notes and lines ignore the extra arguments.
- ObjTypes.measure.scaled stashes the absolute points and o.lab on b at its first call, scales the points about the box's centre, refits, and scales lab.
- The caller's recentring (objects.js:449) places it.
- The value changes with the size: by design (decisions.md).

### M5 Drags, touch and stylus (C2-7)
- **Drag.track** (objects.js:327-342) runs the Distance drag, the label drag, the corner drags and every touch press in Perimeter and Area. It brings what the label-drag guard (measure.js:263) and History rely on:
  - the pointerId filter;
  - pointercancel;
  - a captured Escape;
  - blur;
  - scrollFollow;
  - Drag.cur.

  bus 'pinch' already calls Drag.abort() (objects.js:484).
- **MeasureT.down** ignores `e.button!==0` and `e.isPrimary===false`. A right click or a pen's barrel button (button 2) places a corner today, because the desk's dispatch (app.js:518-523) doesn't filter buttons. The stylus's eraser end (button 5) never reaches it: eraser.js's capture listener (eraser.js:450-466) takes it in the Annotate group.
- **touch-action:none** goes on the pages while mdist, mperim or marea is the tool (head.html:427's selector; .pw is HTML). In Select, only the dots and the grip get it (M2).
- **Touch corners on release** (Claude's choice):
  - on touch, every Perimeter and Area press runs on Drag.track, the first one included, and nothing is created until its end callback places the corner;
  - the move callback shows the snapped preview from the first pointerdown;
  - cancel (a pinch, pointercancel, blur) only clears the preview, with no History step and nothing placed, even when the second finger lifts first;
  - mouse and pen place corners on pointerdown, as today;
  - there is no time-based take-back rule.
- **Finishing:**
  - the double-press finish test (measure.js:135) uses the raw pointer point (before snapping, Shift and rounding), within 4 screen px for mouse and pen and 12 for touch, within 450 ms;
  - it runs in the release path for touch;
  - it runs before the zero-length guard (M6).
- **The desk's double-tap zoom** (view2.js:483-494) skips:
  - when the tool is mdist, mperim or marea;
  - when the tap lands in #selo while the selection is one measurement.

  So double-tapping to finish, or to add a corner, doesn't also zoom.

### M6 Snapping (step 3; the PDF's lines in step 4)
- **What it snaps to:**
  - **Measurements:**
    - other measurements' corners and edges;
    - of the live measurement being drawn, only its first corner P[0], and only as the closing target once 3 or more corners are placed (below). With fewer, nothing of its own is a candidate: no other placed corner and no side.
  - **Objects:**
    - objects' true corners, edge midpoints and centres; turned ones included (boxPt and objQuad, redact.js:59 and 67); an ellipse only its midpoints and centre, a note only its centre;
    - line ends and midpoints (lineEnds, comments.js:154);
    - pen points and segments (inkAbs, comments.js:186, cached by o.paths identity, capped per stroke);
    - markup quads' corners;
    - noSelect types (patches, redaction boxes) are left out.
  - **The page:**
    - images' corners (ImgModel.peek, not hidden ones);
    - text lines: the ends of the baseline, ascender and descender lines from TextModel.peek, skipping lines under edits (usedLines, edittext.js:96);
    - the page's crop corners, midpoints and edges;
    - the PDF's own lines (M7).
- **Closing on the first corner** (Claude's choice):
  - P[0] is a candidate for an Area or a Perimeter with 3 or more placed corners, and with 2 or fewer it is no candidate at all (a press there places an ordinary point);
  - a press snapped to it finishes: an Area without adding a point (no duplicate in /Vertices); a Perimeter adds it as its closing point (its length includes the closing side) and is then a closed Perimeter (mClosed, M2);
  - snapPick's exclusion set is built from the same rule, so the ring and the segment never show P[0] at 2 corners.
- **No zero-length sides:** a press whose final point is within 0.5 pt of the last corner places nothing, whatever the time.
- **A corner drag, or a Length or label edit, of measurement M:**
  - cands(p,M.id) leaves M out of the cached sources (by object identity);
  - for a corner drag of corner i, M's other corners and its edges that don't touch i are added fresh;
  - a distance contributes nothing of its own.
- **The rule:**
  - the nearest point within the threshold wins, else the nearest point on an edge;
  - the pure snapPick does this, comparing points from every source before edges, with an exclusion set.
- **The threshold:** 7 screen px for mouse and pen (Snap.th()=7/App.z, objects.js:194), and 12 for touch (Claude's choice).
- **Ctrl or Meta** turns snapping off (macOS: ⌘, since Ctrl+click is a context click there).
- **Shift:**
  - the point is first held on its 45° ray from the fixed neighbour (mSnap, measure.js:33);
  - the snap candidates are then points within the threshold of that ray, projected onto it, and intersections of the ray with edges near the pointer (Claude's addition).
- **The ring and the highlighted segment:**
  - **When:** a ring at a snapped point, or a highlighted segment for an edge, shows while drawing and dragging, and on hover before the first click.
  - **Elements:** the ring is one fixed element on document.body, like PenRing (comments.js:623-637); the segment is an SVG in a page layer with vector-effect:non-scaling-stroke.
  - **Updates:** both are updated in place and coalesced with one rAF.
  - **Hiding:** on desk pointerleave, tool leave (measure.js:212), 'pinch', 'reset', a dialog opening, window blur and visibilitychange, and while Ctrl or Meta is held.
- **The replay:**
  - **What MeasureT keeps:** the last pointer record (clientX, clientY, pointerType, target) and the modifier state (shift, ctrl, meta), updated from every real pointer event and from window keydown and keyup (capture).
  - **Live modifiers everywhere:** every Measure move handler (the hover, the Distance drag, the rubber band, the corner drag, the label drag) reads Shift, Ctrl and Meta from that live state, never from its event. So real pointermoves, scrollFollow's synthetic events and the replays all agree. scrollFollow (core.js:332-339) already re-calls a Drag.track drag's move on any scroll, with the last pointermove's frozen flags.
  - **When it replays:**
    - pressing or releasing Shift, Ctrl or Meta;
    - a #desk 'scroll', only while no drag is running (Drag.cur null: the hover), since scrollFollow covers drags;
    - a 'zoom', after its re-layout (a full re-pick, since the threshold and the point under the pointer change);
    - a model resolving.
  - **How:** a replay calls MeasureT's stored current callback directly, with a synthetic event built from the last record.
  - **When it doesn't:** if the tool changed, or a newer pointer event arrived.
- **Speed:**
  - MeasureT.draw (measure.js:96-105) and the label drag's per-move refresh (measure.js:273, objsChanged) move to one rAF, with paintObj and Overlay.now() instead of objsChanged per move;
  - snap candidates are cached per page in a WeakMap keyed by the page object;
  - an entry is dropped on bus 'dirty' (markDirty, core.js:306: every add, paste, delete, patch, crop, turn and page operation), 'geom', 'reset' and History restore, and when one of that page's models resolves (before the replay);
  - on lookup, an entry also checks p.objs' identity and length;
  - only the live or dragged measurement is computed fresh.
- **Loading the models:**
  - MeasureT.cands is the one place that loads them: when ImgModel, TextModel or PathModel has nothing for a page (peek null), it starts a want-style load (ImgModel.want, pdfimages.js:240-245, is the model) and replays when it resolves;
  - a failed load is remembered per model and not retried;
  - choosing a Measure tool, or selecting one measurement (bus 'sel'), warms the visible pages as a head start (as edittext.js:251 does): ImgModel and TextModel for every visible page;
  - PathModel is warmed for at most 6 visible pages: the current page and the page under the pointer first, then the nearest to the viewport's centre. The loads are queued, each starting after the previous one resolves. Very wide windows at low zoom show more than its LRU holds, and a warm-up must not evict its own entries; peek and get refresh an entry's recency;
  - until a model resolves, snapping works without that source.
- **Known limits** (status.md):
  - the models show the original file, so removed Chrome ink and paths under a patch or a redaction mark still snap;
  - so do lines clipped away by a clip path or a form's BBox.

### M7 The PDF's own lines (PathModel, a new src/pathsnap.js at the end of ORDER)
- **The shared transform helper:**
  - xfStep goes in the Image placements block (pdfimages.js:10-60, already in the harness) and owns one state object `{T, ca, CA, BM}` with its save/restore stack;
  - it handles save and restore, setGState (ca, CA and BM from its `[[key,value],…]` args), beginGroup and endGroup, paintFormXObjectBegin and End, and transform;
  - its form-matrix test is `a[0]&&a[0].length===6`, which fixes PDF.js 5's Float32Array matrices that the `Array.isArray` test at pdfimages.js:27 misses today;
  - imagePlacements uses it, and its rows stay green.
- **pathWalk** (pure, resumable by operator index and number index, so it can stop inside one constructPath) decodes constructPath:
  - **PDF.js 3.11:** [ops,nums,minMax], with the paint as a separate later operator; rectangle with no moveTo; curveTo2 'v' and curveTo3 'y'. Consecutive path operators share one constructPath.
  - **PDF.js 5:** [paintOp,[Float32Array codes],minMax], with rectangles as m l l l h. An empty path is [paintOp,[null],null]. Code 3 (quadraticCurveTo, 4 numbers) must be read, or the buffer desyncs.
  - **OPS** are read at run time, and minMax is never trusted.
  - **The pending path and the current point** live in the walker's own state, not in the saved graphics state. They persist across save, restore, clip, eoClip and further constructPath operators until a paint or endPath: 3.11 wraps a path inside a text object as save, constructPath, restore, and 'v' or a lineTo after it must start from the right point.
  - **Dropped:** clip-only paths (W n) and endPath. A closing stroke or fill adds the closing edge.
  - **Marked content:** an entry is pushed for every BMC and BDC (beginMarkedContent, beginMarkedContentProps) and popped on every EMC; an entry is hidden only when it is 'OC' and the config's isVisible says no; a path is skipped while any entry is hidden. The config is read with getOptionalContentConfig once per source, and a failure means visible.
  - **Alpha:** a fill is skipped when ca is 0, a stroke when CA is 0, and a fill-and-stroke only when both are.
  - **Curves** are flattened (N=clamp(ceil(sqrt(chord/0.25)),2,16)); only their ends are vertices.
  - **Coordinates:** points go through natQ (pdfimages.js:35) with p.view.
- **segGrid:**
  - Float32Array segments, each end with a vertex flag (curve interiors off), and no global de-duplication (it cost about 350 ms at the cap; duplicate vertices tie in a query);
  - a CSR grid sized for about 4 segments a cell (at most about 65k cells, cells at least 8 pt), built in slices too;
  - gridNear does the queries, including the Shift ray's intersections.
- **PathModel** is keyed by p.src+':'+p.si, with peek (sync; null while loading, after a failure or for a blank page), get and want.
  - **Reading the list:** get reads the page's operator list with `annotationMode: AnnotationMode.DISABLE`, the same arguments as ImgModel (pdfimages.js:230) and CrInk (crink.js:186), so PDF.js's cached list is shared with them (not with the viewer's render, which uses annotationMode 1).
  - **Time:** it walks on a time budget, yielding with await sleep(0) when about 8 ms have passed (checked every few hundred segments). The grid build yields the same way. PathModel.stats.maxSlice records the longest synchronous slice.
  - **Bounds:** segments outside p.view (with a margin) are dropped at build time; p.view is the same for every copy of a source page. The crop is applied at query time in MeasureT.cands (cropOf(p) plus the threshold), so a duplicated page, or a page cropped later, gets the right lines.
  - **The cap:** about 300k segments a page, enforced inside the walk (a 'truncated' flag and a console note).
  - **Memory and staleness:**
    - an LRU of about 12 pages; it keeps no page or operator list;
    - each entry stores {pdf, gen}: the source's pdf identity, as CrInk.ent does (crink.js:170-174), and a generation counter bumped on 'reset';
    - both are checked in peek and get, and before each write after an await, so a build still running after a document switch or a library reload (which reuses source ids, library.js:254) writes nothing.
- **PDF.js's own copy of the list** is accepted and documented in docs/notes (no line numbers there):
  - it is kept until page.cleanup() or, on pages with very large images, until PDF.js's own delayed cleanup about 5 s after a render;
  - it is shared with ImgModel and CrInk, not with the viewer's render, so a dense page's list is held twice while both exist;
  - PDF.js 3.11's own getOperatorList and render can't yield, so one huge path is a long task of PDF.js's, outside PathModel's control.
- **Not walked:** annotations, patterns, Type3 glyphs and shadings.

### M8 Labels (step 5)
- **Default place by size and turn:**
  - **The signature:** pure `mLabelAt(kind,P,w=0,h=14,R=0)` and `mLabel(kind,P,lab,w=0,h=14,R=0)`. w and h are always the upright label's on-screen text box. The defaults keep run_unit_tests.py:869 unchanged (0·0/2+1·14/2+3=10).
  - **The offset:** inside mLabelAt, w and h become native extents when R%180 is 90 (nw=h, nh=w), and the offset from the segment is |nx|·nw/2+|ny|·nh/2+3.
  - **The side:** choose the normal n with rotVec(n.x,n.y,R)[1]<0, so it points up on screen (core.js:320-330: a native vector's screen direction is rotVec(v,+R)). When the result is level on screen (that component about 0), choose the one whose screen x is below 0, as today.
  - **Areas:** an area's label ignores w, h and R for placement.
  - **What changes:** this also stops labels overlapping vertical and steep lines today. Existing labels shift slightly; dragged ones keep their offset (decisions.md).
- **One label box:**
  - mLabelBox gives the label's rect in page units, with w and h swapped at 90 and 270;
  - its size is w=Measure.w(t,{font:'sans',size:9})+8 and h=14;
  - the screen (mSvg), the writer (PageOps.measure), the eraser (eraser.js:267) and the label grip (M2) all use it.
- **Upright on turned pages:**
  - **On screen:** paint gets R from its view argument and adds it to the cache key (measure.js:87). mSvg wraps the label group in rotate(-R about its centre), and the leader stays unrotated.
  - **In the file:** the label's box and text are drawn about its centre inside `q cos sin -sin cos tx ty cm … Q`. That is counter-clockwise R in y-up space, cancelling the viewer's clockwise /Rotate (checked in pdfium on a /Rotate 90 page). The y-negation at measure.js:231-232 is kept. /Rect and the appearance's BBox include the rotated label box.
- **Snapping a dragged label:**
  - **Snap back:** dropped within the threshold of its default place, the label snaps back (`delete o.lab`, and the leader goes).
  - **Shift:** keeps it on its segment's normal or along the segment, whichever is nearer the pointer's motion. An area's label locks to the page axes (Claude's choice).
  - **Otherwise:** it lines up with other measurements' labels (mLabelBox) and objects' edges, with guides (Guides.show, objects.js:176; Claude's addition).
  - **Off:** Ctrl or Meta turns it off.
  - **The end:** Drag.done() hides the guides.
  - **No empty step:**
    - History.push returns nothing, so take `const e=History.undo.at(-1)` right after History.push('Move label');
    - at the end of a finished drag whose final lab equals the starting one (both absent, or equal), call History.drop(e) (objects.js:58, as text.js:518 and imgtools.js:458 do) and skip markDirty, the refresh and 'geom';
    - a cancel (Escape, pointercancel, blur) after o.lab moved uses History.revert(e);
    - a label that started set and snapped back did change, so it keeps its step.

### M9 Rounded lengths (Claude's addition; step 6)
- **The setting:**
  - App.mscale.rnd is a step in the scale's real unit (0 = off, the default), and it goes in M_DEF;
  - mText and mRound read `sc.rnd??0` themselves (like `sc.prec??2`), so old documents, snapshots, library records, backups and every raw reader work unchanged: measure.js:87, 92 and 104, eraser.js:265, and the smoke checks.
- **Where it applies:**
  - a point is rounded along its ray from the fixed neighbour, after the Shift ray, and only when no snap hit (a snap wins). While drawing, the fixed neighbour is the previous corner; in a corner drag, it is the previous corner, or the next one for corner 0;
  - never to a typed Length, never to an area, and never while MeasureT.cal is set: calibration lines stay exact, though snapping and Shift still apply.
- **Steps per unit:** one pure `mRndFor(ru,rnd)` returns rnd if it is a step offered for the unit ru, else 0. The Scale dialog's options and setScale both use it. setScale applies it whenever S has no rnd of its own, so a calibration from in to cm with a 1/8 step ends at 0. A unit change that keeps the step valid keeps it.
- **Decimals:**
  - a decimal step finer than the decimals shown would be lost in the label, so pure `mDec(sc)` = max(prec, the step's decimal places);
  - it is used for distances and perimeters and in their NumberFormat D, while areas keep prec;
  - the Decimals setting itself isn't changed (Claude's choice, decisions.md).
- **Fractions:**
  - only when the scale's real unit is inches and the step is a fraction (1/2 to 1/32);
  - written ¼ ½ ¾ (WinAnsi 0xBC-0xBE) or ASCII a/b (1/8, 1/16, 1/32), reduced, with thousands separators ('1,234 ¼ in');
  - never ⅛ or the fraction slash, so the label stays WinAnsi.
- **The saved /Measure:** NF gets a kind argument.
  - **X and D:** F 'F' with D = the denominator when fractions are on, otherwise F 'D' with D 10^mDec.
  - **A:** always F 'D' with D 10^prec.
  - **Readers:** neither PDF.js nor pdfium reads /Measure; Acrobat-class readers do.
- **The Scale dialog:**
  - it gets a 'Round lengths to' select: Off, then steps for the unit (powers of ten for metric and pt, 1/32 to 1 for in, decimal steps for ft, yd and mi);
  - its options are rebuilt when the unit changes, and mRndFor resets an incompatible step.

### M10 The saved annotation
- /L and /Vertices come from the refitted points.
- **C2-8:** the /Measure C factors are written at full precision, with a pure mNF(c)=Number(c.toPrecision(10)); fx stays for coordinates.
- The rotated label is included (M8).
- **A fix found while planning:** a measurement's comment, typed through Enter (comments.js:836-840), is dropped today, because Contents is written as mText alone (measure.js:247).
  - Contents becomes the measurement's text, then the comment's text on the next line when there is one.
  - Replies stay as they are (measure.js:256 writes them as Text annotations with IRT).

### M11 Draw a known length from Perimeter or Area (C2-5)
MeasureT.dialog (measure.js:199) calls setTool('mdist') first, then sets cal and the status. The Perimeter and Area tools' leave() clears cal (measure.js:212, app.js:178).

### M12 Existing checks
- Once snapping exists, all real-mouse Measure checks in the section starting at smoke.js:5285 may snap an end to a nearby target: the Distance drag (smoke.js:5295-5299), the Perimeter and Area clicks (5322-5329) and the known-length check (5472-5495).
- Hold Control in those drags, or show from test.pdf's geometry that nothing is near, and say which in the commit.
- V6 (smoke.js:849-856) calls MeasureT.make and is unaffected.

## Roadmap changes (step 7 writes them into the roadmap's v1.6.0 section; the at-a-glance row in step 1)
- **At a glance:** Needs CP1; Runs beside v1.4.1 and v1.5.1.
- **Wording outside this branch:** the v1.4.1 Writers bullet (roadmap.md:300) and decisions.md:44 still say labels go through mixedRuns. v1.4.1 keeps them on clean(), and the main session fixes that wording when v1.4.1 merges.
- **Step 1's wording:** "corner dots and a label grip drawn by the outline hook above the selection box, routed through data-h to the type's resizeDrag, as the line's handles are". Add:
  - one shared refit;
  - legacy measurements kept as they looked;
  - Remove corner on the selection bar;
  - Escape clearing a selected corner;
  - a double-click away from an edge opening the comment;
  - the area's calibration by area;
  - X and Y as the first point in display coordinates;
  - the comment saved in Contents.
- **C2-7's details:**
  - button and isPrimary guards;
  - touch presses on Drag.track, with corners placed on release and a pinch cancelling;
  - the HTML dots and label grip for touch (Chromium ignores touch-action on SVG children);
  - the double-tap zoom kept out of measuring.
- **Snapping:**
  - the sources' list as in M6;
  - 12 px for touch;
  - the Shift and snap rule;
  - closing on the first corner;
  - no zero-length sides;
  - the measurement being edited left out;
  - the cache dropped on every change;
  - models loaded on demand;
  - the replay with live modifiers on keys, scroll and zoom;
  - optional content and alpha 0 skipped;
  - paths kept across save and restore;
  - the imagePlacements fix for PDF.js 5;
  - PathModel bounded by the source page and time-sliced;
  - PDF.js's retention of operator lists documented.
- **Labels:**
  - the default place by size and turn (existing labels shift slightly);
  - one label box for screen, file, eraser and grip;
  - an area's Shift locking to the page axes;
  - no empty undo step.
- **Rounding:**
  - the fixed neighbour's ray;
  - never typed lengths, areas or calibration;
  - steps checked per unit;
  - decimals widened for finer steps;
  - fractions only in inches (WinAnsi);
  - /Measure F and D for lengths only.
- **Tests:**
  - Ctrl held in the old real-mouse Measure drags;
  - a fixture module tests/browser/mkmeasure.py;
  - a page.py `window.__fm` line;
  - tests/ops-standin.json shared by the unit harness and the browser check;
  - check_pdf.py's annx gains /IT, /L, /Vertices, /Rect, /F, the /Measure C, D and F values and the appearance stream ('apn'), plus a flattened-chars option.

## Implementation notes (gotchas)
- **Fixed values:** smoke.js:854 asserts pts==='6,6,166,6': keep the pad of 6 in mRefit (its rounding is 1e-9 since round 5, MV37; whole numbers stay as they are).
- **paint's cache key:** paint (measure.js:81-93) ignores its third argument today (the view); it is called as paint(o,el,v) (objects.js:96, core.js:366). Its cache key (kind, color, sw, w, h, pts, text, lab) must gain R.
- **The label is outside the object's box** (mBounds uses only points), so anything that needs the label's rect uses mLabelBox.
- **The label and the selection box:** for a selected measurement, the .so-box covers part of a label near its line, so a press there moves the measurement today. The grip, above .so-box, fixes that.
- **Lines and handles:** lines don't use the outline hook; their handles are box handles (comments.js:295-321). .so-outl comes before .so-box in #selo (objects.js:231), so the dots and the grip need a z-index above it.
- **Routing:** Overlay.down's data-h routing (objects.js:303-311) reaches Drag.resize and then resizeDrag (objects.js:402) unchanged; Hooks.overlayDown runs first.
- **touch-action and SVG:** Chromium ignores touch-action on SVG children (see M2). getComputedStyle still reports the value, so a computed-style check proves nothing for an SVG child. Check computed touch-action only on the HTML dots and grip and on the pages.
- **Unit harness scope:** names share one scope with ok, near, SKIP, KNOWN, pass and fail (run_unit_tests.py:157-163), Snap and mSnap. Name new pure functions so they don't collide: snapPick, pathWalk, xfStep, segGrid, gridNear, mRefit, mAbs, mScaleAbout, mNF, mNearestEdge, mInsertCorner, mRemoveCorner, mMoveCorner, mSetLength, mParseLen, mCalibArea, mRound, mFrac, mDec, mRndFor, mLabelBox, snapLabel.
- **The OPS stand-in:**
  - the harness's OPS table (run_unit_tests.py:281) and the imagePlacements block's own (around :355) move into tests/ops-standin.json (D0);
  - the browser check asserts that each stand-in key has the same value in pdfjsLib.OPS under both builds. It is a one-way subset check, since mode 5 has more keys.
- **Stale audit line references** (correct them when ticking at merge; the main session ticks):
  - S-measure-25 is objects.js:437-452;
  - C2-5's setTool is app.js:175-186;
  - C2-7's Drag.track is objects.js:327-342; the touch-action rule head.html:427 and #desk head.html:117; the label drag measure.js:260-279;
  - C2-8's NumberFormat is measure.js:244.
- **docs/files.md:3's build order is stale:**
  - it stops at feedback; build.sh:9 continues with toolopts.js, eraser.js and crink.js;
  - v1.5.1 adds pageclip.js and v1.4.1 glyphs.js;
  - fix it with your new file.
- **The tutorial:**
  - its 10 m line is pdf-lib's drawLine: 'q RG w [] 0 d x y m x y m x2 y2 l S Q', a doubled moveTo (a unit row covers it);
  - its Annotate page has about 12.6 pt to spare (G1).
- **The full browser run is near its limit** (about 1000-1070 s against 1200 s; v1.4.1 raises the default to 1500 s):
  - keep new checks lean and batch them on one page per step;
  - run the full suite in the background.
- **Usage limits** can stop an agent at any moment: commit after every meaningful piece, with this note updated.

## Checklist

### Step 1: foundations and the audit fixes (refit, legacy, C2-5, C2-7, C2-8, S-measure-25, the comment in Contents)
- [x] A1 Pure (the measurement block, measure.js:15-55): mRefit(P), mAbs(o), mScaleAbout(P,s,cx,cy), mNF(c). make() uses mRefit.
- [x] A2 MeasureT.refit(o,P) and the legacy normalisation (M1: turned points, turned lab, then refit).
- [x] A3 C2-7, Distance: Drag.track in MeasureT.down, plus the button and isPrimary guards (M5).
- [x] A4 C2-7, the label drag on Drag.track as MeasureT.labelDrag (measure.js:260-279):
  - per move: o.lab, paintObj and Overlay.now() (one rAF);
  - at the end: markDirty, Viewer.refresh and 'geom';
  - cancel reverts;
  - the capture listener skips touch.
- [x] A5 Touch (M5): touch-action on the pages for the three tools, Perimeter and Area touch presses on Drag.track with corners placed on release, the finish test by pointer type on the raw point, and the double-tap zoom guard for the Measure tools.
- [x] A6 C2-5 (M11).
- [x] A7 C2-8, mNF in annMeasure (M10), and the comment in Contents (M10).
- [x] A8 S-measure-25: the scaled call and ObjTypes.measure.scaled (M4).
- [x] A9 The roadmap's at-a-glance row: done by the main session on main (ca5bad2: Needs CP1, Runs beside v1.4.x), together with the status. Don't edit the table in this branch.
- [x] A10 page.py: one v1.6.0 line, `window.__fm={mRefit,mAbs,...}`, inserted as its own replace line before the `window.__f={` line; later steps extend the same line. testing.md mentions __fm.
- [x] A11 check_pdf.py: annx gains it, l, v, r, f, mc (the /Measure C, D and F values).
  - It also gains apn, the decoded /AP /N stream, opt-in only: present only when the query passes `apn: true` (the Measure checks do) and only for Line, PolyLine and Polygon annotations.
  - It is decoded only when /AP /N is a pikepdf.Stream (checkbox and radio widgets have a state dictionary there), inside try/except, and null in every other case.
  - Every other check's facts stay as they are.
- Checks:
  - **unit:**
    - mRefit([100,100,260,100]) gives pts '6,6,166,6', x 94, w 172;
    - mScaleAbout keeps the centre;
    - mNF(1/72/72): relative error below 1e-9, equal to Number((1/72/72).toPrecision(10)), and not 2e-4. 1 cm = 1 m isn't rounded to 0.0012.
  - **browser** (a new section after smoke.js:5351, part 2, on its own page):
    - **Distance cancels:** a press, then a dispatched pointercancel, Escape (the tool stays mdist) and window blur: no live drawing is left, no measurement is added, and a later pointermove draws nothing;
    - **guards and touch** (one compact check in Perimeter, with real pointerTypes; each press has its own pointerId and ends with its pointerup, so nothing carries over; dispatched with bubbles on a page's .pw):
      - a mouse pointerdown with button 2, and a pen pointerdown with button 2, each place nothing (MeasureT.st null, no mlive layer);
      - so does a pointerdown with isPrimary false;
      - a touch press places no corner until its pointerup;
      - a touch press, then App.pinching=true and __fi.bus.emit('pinch'), then its pointerup places nothing and leaves no mlive layer. Then set App.pinching=false (endPin normally clears it after 50 ms; MeasureT.down returns early while it is set);
      - no button-5 row: eraser.js takes the eraser end before MeasureT.down, so such a row couldn't fail. If one is added as a regression check that the eraser takes it, put it last and release that pen first, then assert Eraser.cur is null;
    - **the label drag:** cancelled after moving, o.lab is restored and there is no undo step;
    - **touch-action:** computed 'none' on the pages with mdist, mperim and marea;
    - **C2-5:** from Perimeter and from Area, the drag asks for the length, the scale changes, and no measurement is added;
    - **S-measure-25:** with a measurement and a rectangle selected, the group's corner handle dragged: points scaled, the box bounding them padded 6, lab scaled, and the saved /L (pikepdf) equal to the scaled points;
    - **C2-8:** a distance and an area saved with M_DEF: /Measure A[0].C ≈ 1.929e-4 and X[0].C ≈ 0.0138889;
    - **the comment:** a measurement with a typed comment saves a Contents that holds the measurement and the comment;
    - **legacy:**
      - set a measurement's rot to 30 (and widen its box) in the page, record its corners' screen positions, then History.push, move it, and undo: the restore wrapper normalises it;
      - rot is 0, the corners' screen positions match within 0.5 px, and the saved /L equals the turned points;
      - a box wider than its points (rot 0) is refitted with no change on screen.

### Step 2: corners, the label grip and the Inspector (S-measure-24, improvement C)
- [x] B1 Pure:
  - mClosed(kind,P) (M2), used by every corner rule below;
  - mMoveCorner (corner 0 of a closed Perimeter moves its last point too);
  - mNearestEdge(P,closed,x,y)→{i,t,x,y,d};
  - mInsertCorner (null within the dot radius of a corner or at t within 0.01 of an end);
  - mRemoveCorner (the minimums in unique corners; never for dist; corner 0 of a closed Perimeter drops the duplicate and closes again on the new first point);
  - mSetLength (the first point kept; zero length → +x);
  - mParseLen(s,ru);
  - mCalibArea.
- [x] B2 The outline:
  - ObjTypes.measure.ownOutline and the objects.js:263 test;
  - the outline hook drawing the dots and the label grip, updated in place;
  - their CSS before the /* @@CSS */ marker: z-index, pointer-events auto, touch-action none, and the coarse `::after`.
- [x] B3 ObjTypes.measure.resizeDrag:
  - 'lab' goes to MeasureT.labelDrag; 'cN' starts the corner drag (M2);
  - the corner drag: Drag.track, the 2 px threshold, History, the readout, the corner selection on a click, the cancel;
  - every point goes through MeasureT.pick(v,p,q,ev,opt), which from this step takes the fixed neighbour and applies Shift (mSnap) itself (it snaps to nothing until step 3; it reads Shift from its event until C7 brings the live modifier state);
  - no caller calls mSnap directly: the corner drag passes the raw point, and so do the Distance drag and the Perimeter and Area presses (measure.js:119, 133, 142), which move onto pick in this step.
- [x] B4 Double-click (M2):
  - add a corner near an edge, through lastDown, with the guards;
  - the press's Drag.move swallowed after an insert;
  - elsewhere, CmPop.open;
  - the desk's double-tap zoom skipped for a tap in #selo on one selected measurement.
- [x] B5 Remove a corner (M2): MeasureT.selCorner(), Delete and Backspace, the bar's 'Remove corner', Escape first, the minimums' flash.
- [x] B6 The Inspector (M3): geo with X and Y of the first point (display coordinates), Length for a distance, the values for a perimeter and an area, and 'Set the scale from this measurement'.
- [x] B7 MeasureT.setScale (M3), used by the Scale dialog, calAsk and the button.
- Checks:
  - **unit:**
    - mMoveCorner, then mRefit (the bounds after a move);
    - mClosed: an area; a perimeter ending on its first point (4 or more points); an open one; [P0,P1,P0] is not closed;
    - on a closed Perimeter: mMoveCorner of corner 0 keeps it closed; mRemoveCorner of corner 0 closes it again on the new first point; mInsertCorner on its closing side;
    - mInsertCorner at the nearest edge for open and closed paths, and null at an existing corner;
    - mRemoveCorner's minimums;
    - mSetLength keeps P[0],P[1] exactly;
    - mParseLen: '12 ft' with ru 'in' is 144; '3.5 m' with ru 'ft'; '12 1/2'; '½'; '5mi' against '5 m'; bad strings, 0 and negatives give null;
    - mCalibArea against mCalib on a square.
  - **browser:**
    - **a corner drag:** a distance made with MeasureT.make, its corner dot dragged by the real mouse with Shift: the points lie on the 45° line, the label updates live, and the dot element is the same node through the drag. Undo restores; Escape mid-drag reverts with no step;
    - **the label grip:** on a selected measurement, the grip drags the label; computed touch-action is 'none' on a dot and on the grip;
    - **the outline after other selections:** a measurement, then a rectangle, then the measurement again; and a measurement, then a multi-selection including it, then the measurement alone. Each time .so-outl's children are exactly its dots and grip (no .so-o box or markup outline left);
    - **a perimeter:**
      - a double-click on an edge's midpoint adds a corner there; a real-mouse double-click that inserts, with a 2-3 px wobble on its second press, leaves the other corners and the new one unmoved;
      - a double-click on a dot adds none, and no comment pop-up opens;
      - a double-click away from the edges opens the comment;
      - a click on a dot, then Delete, removes it; at 2 corners Delete leaves it and flashes;
      - with no corner selected, Delete deletes the measurement;
      - the bar's 'Remove corner' does the same as Delete;
      - a corner selected, then Lock, then Delete: the corner count is unchanged and the lock flash shows;
    - **a closed Perimeter** (made with MeasureT.make from points ending on the first): it shows n-1 dots, and dragging corner 0 keeps it closed (its first and last points move together);
    - **S-measure-24:** no Width, Height or Rotation in the Inspector for a measurement (aria-label lookups, as near smoke.js:4844);
    - **X on a turned page:** on a page turned 90 with a crop, typing X moves the first point right on screen by that amount;
    - **Length:** '12 ft' at 1 in = 10 ft makes the line 1.2 in long, with its first point unchanged;
    - **improvement C:**
      - a 2 in distance answered 5 cm gives 1 in = 2.5 cm;
      - an area answered in m² follows the square root;
      - undo returns the old scale, and the Inspector shows the old values;
    - **a save after a corner drag:** /Vertices and /L equal the points (view offset, y flipped) within 0.01;
    - **screenshots:** the dots and grip on a selected area, and the Inspector for a distance and an area, also at 2560 px wide.

### Step 3: snapping, the core (the picker, the sources other than the PDF's lines, the ring, modifiers, hover)
- [x] C1 Pure:
  - snapPick(cands,x,y,th,opt): points before edges, the Shift ray rule, an exclusion set;
  - objSnapPts' pure parts (M6).
- [x] C2 MeasureT.cands(p,exId) (M6):
  - the per-page WeakMap cache and its invalidation ('dirty', 'geom', 'reset', restore, a model resolving, the p.objs guard);
  - the on-demand model loads with remembered failures;
  - the live and dragged measurement's own candidates.
- [x] C3 MeasureT.pick(v,p,q,ev,opt) gains the snap after its Shift ray (step 2 already put Shift there): Ctrl or Meta off, the threshold by pointer type, candidates projected onto the ray and the ray-edge intersections, the ring and the segment. It is called from the press, the Distance drag, the rubber band and the corner drags; delete any direct mSnap call left over.
- [x] C4 Closing on the first corner, and the zero-length guard (M6).
- [x] C5 Hover before the first click, and the ring's and segment's lifecycle (M6).
- [x] C6 One rAF for MeasureT.draw; touch's snapped preview while pressed.
- [x] C7 The replay (M6): the pointer record and the live modifier state, read by every Measure move handler; replays on keys, #desk scroll (hover only), 'zoom' and model loads.
- [x] C8 Warm-ups (Measure tools' enter, a measurement selected; PathModel's capped and queued from step 4). The old real-mouse Measure checks were left as they were (no snap target on test.pdf is within the threshold of their points: the text is at y 130 to 178, the crop sides at x 0 and 612); a smoke check picks at each of their points and finds no snap (review MV16).
- Checks:
  - **unit:**
    - snapPick:
      - a point within the threshold beats a nearer edge;
      - the nearest edge point wins when there's no point;
      - nothing beyond the threshold;
      - with Shift, the ray projection and the ray-edge intersection;
      - zero-length segments;
      - the exclusion set;
    - objSnapPts for a turned rectangle (its true corners, not its bounding box), an ellipse, a line and a note.
  - **browser** (one page, reused):
    - **the ring at three zooms:** at zoom 0.5, 1 and 2, with the mouse 5 screen px from another measurement's corner, a turned shape's corner (rot 30) and an image's corner (images.pdf), the ring shows at that corner; at 9 px it is hidden;
    - **drawing from a target:** a Distance drawn from there starts exactly at the target (0.01);
    - **modifiers:**
      - Ctrl held gives the raw point;
      - Shift slides along the 45° ray onto a target;
      - Shift pressed with the mouse still moves the ring onto the ray;
      - Ctrl held before moving onto a target, then released with the mouse still, shows the ring;
    - **scroll:** a wheel scroll with the mouse still re-picks or hides the ring; during a corner drag, Shift pressed and then a scroll keeps the point on the 45° ray (the live Shift state, not scrollFollow's frozen flags);
    - **the cache:** a measurement deleted with Delete no longer shows the ring at its corner; a pasted one does;
    - **drags:**
      - a distance's end dragged 3 px off its own line doesn't snap back onto it;
      - a corner drag in Select snaps to the crop corner;
      - a text baseline's end snaps;
    - **drawing an Area or a Perimeter:**
      - a slow second click on an Area's last corner adds no point;
      - with 2 placed corners, on an Area and on a Perimeter, a click on the first corner places an ordinary point and doesn't finish (and no ring shows there before it);
      - with 3 placed corners, a click on an Area's first corner finishes it with no duplicate in the saved /Vertices;
      - a Perimeter closed the same way ends with its first point;
    - **on-demand loading:** with Distance chosen, scrolling to a page that wasn't visible shows the ring at an image's corner there;
    - **a turned page:** on a page turned 90, the ring sits on the target and the snapped point matches in native coordinates;
    - **regressions:** the existing Measure checks still pass (FOLIO_PART=2).

### Step 4: the PDF's own lines (the shared table, the transform helper, the walker, PathModel and its grid)
- [x] D0 The unit builders:
  - **tests/ops-standin.json:** the 3.11 values of every op pathWalk and imagePlacements read:
    - the path ops (13-19) and constructPath (91);
    - clip (29) and eoClip (30);
    - setGState (9), beginText (31) and endText (32);
    - the paintImage* ops;
    - the marked-content, form and group ops.
  - **Its readers:** run_unit_tests.py loads it into the harness, so both the crink block's OPS (:281) and imagePlacements' (around :355) come from it.
  - **to5** (:287) is rewritten:
    - it tracks the current point and the subpath start;
    - it emits 5's codes, converting 'v' to [cur,x1,y1,x,y] and 'y' to [x1,y1,x,y,x,y];
    - it throws on an op it doesn't know;
    - the crink rows stay green.
- [x] D1 xfStep with its {T, ca, CA, BM} state in the Image placements block, with imagePlacements using it (M7). Its rows stay green.
- [x] D2 src/pathsnap.js:
  - at the end of ORDER, on a line of its own, plus a row in docs/files.md (fix its stale order);
  - its pure block '/* ===== PDF paths (pure, unit-tested)' … '/* ===== end of PDF paths' is registered in build_harness after the pdfimages block;
  - it holds pathWalk (resumable) and segGrid with gridNear (M7).
- [x] D3 PathModel (M7): peek, get and want; time-budget slices; p.view bounds; marked content; alpha; the cap inside the walk; {pdf, gen} checks; the LRU; stats.maxSlice; 'reset'.
- [x] D4 PathModel joins MeasureT.cands' queries, with the crop applied there (points from every source before edges) and the same on-demand loading; its warm-up is capped at 6 pages and queued (M6).
- [x] D5 Fixtures: tests/browser/mkmeasure.py (called from page.py next to mkcrink), written with pikepdf raw content, plus lines.json with the expected native points.
  - **Page 1** (one of each):
    - **lines and curves:** 'm l S', 'm m l S' (the doubled moveTo), 're S', a closed polygon, 'c' and 'v'/'y' curves;
    - **clipped and filled:** a 'W n' clipped rectangle that must not snap, a filled shape;
    - **transforms:** a form XObject with /Matrix [2 0 0 2 10 10], a q cm Q block, a path inside BT…ET;
    - **hidden or invisible:** an optional-content layer hidden by default, nested inside a Span BDC; a stroke at CA 0 with ca 1 (skipped); a fill at CA 0 with ca 1 (kept);
    - **an image.**
  - **Page 2:** /Rotate 90 and a CropBox offset.
  - **Page 3:** dense, many small paths, about 50k segments.
  - **Page 4:** one path of about 50k segments in a single paint.
- [x] D6 The __fm line gains PathModel and snapPick.
- Checks:
  - **unit:**
    - **painting:** painted against endPath and clip;
    - **shapes:** 3.11's rectangle against 5's m l l l h; curves 15/16/17 against 5's codes; a 'v' or 'y' mid-path followed by more segments; 'm m l S';
    - **edges and subpaths:** closing edges on closeStroke and fill; several subpaths;
    - **5's oddities:** a 5 empty path ([null] buffer); a code 3 quadratic;
    - **state across operators:** a path split across save, constructPath and restore, with a 'v' after it;
    - **forms:** the form matrix (Array and Float32Array) giving imagePlacements' corners for the same ops;
    - **marked content:** a hidden OC group nested in a Span BDC;
    - **alpha:** a stroke at CA 0 with ca 1 is skipped; a fill at CA 0 with ca 1 is kept;
    - **the cap:** with a small cap, the walk stops inside one constructPath, with 'truncated';
    - **slicing:** resuming from a mid-operator position gives the same segments as one pass;
    - **the grid:** a vertex beats a segment, a far query is empty, and cells' borders.
  - **browser**, under both FOLIO_PDFJS=3 and 5 (`FOLIO_PDFJS=5 FOLIO_PART=2`):
    - **the model:** PathModel.get on lines.pdf gives the segment count and vertices of lines.json within 0.01 pt; the clipped rectangle, the hidden layer and the CA-0 stroke are absent; the form XObject's path is in place;
    - **snapping to lines:**
      - a Distance hovered near the stroked line's end shows the ring, and one drawn from end to end equals the line's ends (0.01);
      - a curve's end;
      - an edge snap mid-side of the rectangle;
      - the same on the turned and cropped page;
    - **duplicates and crops:** the lines page duplicated and one copy cropped: the uncropped copy still snaps to a line outside that crop;
    - **the OPS table:** each key of tests/ops-standin.json has the same value in pdfjsLib.OPS;
    - **the warm-up cap:** zoomed out so more than 6 pages show (duplicate the lines page if no fixture has enough pages), choosing Distance leaves at most 6 PathModel entries plus the page under the pointer, and the current page's entry survives;
    - **speed:** pages 3 and 4 build within a bound written in docs/testing.md, and PathModel.stats.maxSlice stays under 50 ms (after the page has rendered, with its operator list loaded).

### Step 5: labels (the default place by size and turn, upright on screen and in files, snap back, the Shift lock, guides)
- [x] E1 Pure: mLabelAt(kind,P,w=0,h=14,R=0), mLabel(kind,P,lab,w=0,h=14,R=0), mLabelBox(…), snapLabel(lab,def,th,shift,ctrl,others) (M8).
- [x] E2 Screen:
  - paint takes R from its view, with R in the cache key;
  - mSvg rotates the label;
  - MeasureT.draw passes rotOf(S.p);
  - the eraser's label rect and the grip use mLabelBox.
- [x] E3 File:
  - PageOps.measure(o,P,t,R) with the q…cm…Q about the label's centre, and /Rect and the BBox including it;
  - annMeasure passes rotOf(p);
  - keep v1.4.1's comment at measure.js:232 when the branches meet; labels stay on clean().
- [x] E4 The label drag (M8): snap back, the Shift lock (an area to the page axes), the guides, Ctrl or Meta off, no empty undo step.
- [x] E5 check_pdf.py: a q.flatchars option. It runs pdfium's FPDFPage_Flatten (FLAT_NORMALDISPLAY) on each page, saves to bytes, reopens, then returns the chars with their boxes; pdfium's text page has no annotation text without it.
- Checks:
  - **unit:**
    - **side and offset:**
      - R=90, P=[50,0,50,100] gives a label x<50;
      - R=90, P=[0,50,100,50] (vertical on screen) gives a label y>50;
      - the mirror cases at R=270;
      - R=0 with a vertical line clears it by w/2+3;
      - R=90 with a native vertical line clears it by h/2+3=10;
      - row 869 unchanged;
    - **snapLabel:** the snap-back threshold; Shift's normal and tangent projections; an area's axis lock; alignment within the threshold; Ctrl off.
  - **browser:**
    - **snap back:** a label with no lab dragged 4 px from its place and dropped leaves no o.lab and no leader, with the undo depth and the redo stack unchanged (History.drop); a drop that really moves it leaves exactly one step; a cancel after moving restores lab (History.revert);
    - **Shift:** a Shift drag keeps lab parallel to the normal;
    - **alignment:** a drag near another measurement's label shows .guide elements and aligns the centres within 0.01;
    - **Escape:** mid-drag, it restores lab with no step;
    - **turned pages:** a perimeter and a distance on pages turned 90 and 270, saved:
      - apn (queried with `apn: true`) shows the label's cm (the expected quarter-turn about its centre) before its BT;
      - flatchars' union box for the label text, in pdfium's unrotated space, is taller than wide (wider than tall as displayed);
      - /Rect contains that union;
      - on screen, the label's text box is wider than tall;
    - **regression:** an unturned page's horizontal distance keeps its saved label position;
    - **screenshots:** a label snapped with guides, and an upright label on a turned page.

### Step 6: rounded lengths and fractions
- [x] F1 rnd in M_DEF; mText and mRound read `sc.rnd??0` (M9).
- [x] F2 Pure:
  - mRound(L,sc), mFrac(v,den), mDec(sc), mRndFor(ru,rnd);
  - mText uses mFrac for inches with a fraction step, otherwise decimals at mDec for lengths and prec for areas.
- [x] F3 Rounding in MeasureT.pick: after the Shift ray, only if no snap hit, along the ray from the fixed neighbour, never while MeasureT.cal is set.
- [x] F4 The Scale dialog's 'Round lengths to' select (aria-label 'Round lengths to'):
  - options by unit through mRndFor, rebuilt on a unit change;
  - setScale applies mRndFor when S has no rnd of its own.
- [x] F5 The saved /Measure: NF(u,c,kind). X and D get F 'F' and D = the denominator with fractions, otherwise F 'D' and D 10^mDec; A always gets F 'D' and D 10^prec.
- Checks:
  - **unit:**
    - **mRound:** at 1 in = 10 ft with a 1 ft step, and at 1:100 metric with a 0.1 m step; with a scale object that has no rnd;
    - **mFrac:** (12.5,2) is '12 ½'; 1.125 with den 8 is '1 1/8'; 1234.25 is '1,234 ¼'; 0.0625 is '1/16';
    - **mDec:** rnd 0.25 with prec 0 gives '20.25 ft' and D 100;
    - **mRndFor:** in to cm with 1/8 gives 0; in to ft; mm to cm with 0.1 keeps it;
    - **WinAnsi:** for every unit, every fraction step and all three kinds, with values such as 0.0625, 1234.25 and 12.5 and with '²': `unsavable(t).length===0` and `stdText(t).text===t&&stdText(t).n===0` (unsavable is extracted at run_unit_tests.py:101, stdText for the v1.4.0 rows). v1.4.1's stdText row is also green once the branches meet.
  - **browser:**
    - **whole feet:** 'Round lengths to' 1 ft at 1 in = 10 ft: a freehand Distance shows whole feet; a drag onto a snap target keeps the exact snapped length;
    - **calibration:** with a step set, a known-length drag gives the exact scale; a calibration from in to cm with a 1/8 step ends with rnd 0 and the dialog showing Off;
    - **fractions:** inches with 1/8: the label shows '2 3/8 in'-style text, in the Comments panel too;
    - **pikepdf:**
      - the saved Contents begins with the screen's label;
      - with fractions, /Measure X[0] and D[0] have F /F and D 8;
      - with decimals, they have F /D and D 10^mDec;
      - A[0] is always F /D;
    - **a screenshot** of the Scale dialog with 'Round lengths to'.

### Step 7: landing (tour, shortcut sheet, docs, screenshots)
- [x] G1 Tour (src/tour.js), the Annotate page (it has about 12.6 pt to spare; smoke.js:6214-6226's ta42 check and unit row 1102 guard it):
  - **The budget:** about 12.6 pt to spare, plus 28 pt from the box shrink, is about 40 pt. A new two-line step costs about 37 pt, so the Distance step must stay at two lines (a third line costs about 16 pt).
  - **Make room:** shrink the practice box first, tourBox(c,214) to about 186 (the 10 m line is at b.top-172, with ticks at ±6, so the box can't go below about 180). Measure the box's bottom after the build: it must stay at least 46 pt above the page's bottom (ta42). Re-derive smoke.js's ER_BOXGAP from the constants (186-172+9) rather than editing a number.
  - **Reword the Distance step** (tour.js:42) within its two lines, keeping 'Distance', 'Scale' (capital S) and 'arrow beside'. Row 1102 needs /Scale/ and exactly two steps with 'arrow beside': this step and tour.js:36. For example, "Choose Distance (D): ends snap to lines and corners (hold Ctrl to place freely). For the scale, open the small arrow beside Distance, choose Scale, then draw the 10 m line."
  - **Add one two-line step** (it may say 'scale' freely, since the Distance step keeps row 1102 satisfied), for example "In Select, click your measurement and drag a corner dot (Shift keeps 45 degrees); in Properties, Set the scale from this measurement."
  - **If ta42 fails after the build:** shorten the wording rather than the box. Cmd for Macs is named in the shortcut sheet and the tool hints, not on this page.
  - WinAnsi only (no ⌘).
  - Run unit row 1102 and smoke.js part 3 (ta42).
- [x] G2 The shortcut sheet and hints:
  - **MODK:** add `const MODK=isMac?'⌘':'Ctrl'` next to MOD in core.js (MOD is 'Ctrl+', which would show 'Ctrl+' for a held key).
  - **help.js's Measure entry:**
    - **New rows:** 'Snap off while measuring or dragging' [MODK]; 'Add a corner' (Double-click an edge); 'Remove the selected corner' (Delete); 'Keep a label on its line' (Shift while dragging a label).
    - **The existing Shift row** 'Keep a side level, upright or at 45°' is reworded to cover corners, sides and the 45° ray, instead of adding a second Shift row.
  - **The tool hints** (measure.js:208-210) become template literals that mention MODK.
  - **A check:** no kbd text in the sheet ends in '+'.
- [x] G3 Docs:
  - **decisions.md:** Claude's choices from M1 to M9:
    - legacy turns kept as seen;
    - X and Y as the first point;
    - the grip;
    - the minimums;
    - closing on the first corner, and closed Perimeters;
    - a double-click elsewhere opening the comment;
    - 12 px for touch;
    - corners on release for touch;
    - the area calibration;
    - the Shift lock for areas;
    - the label guides;
    - mDec;
    - mRndFor;
  - **status.md:39:** the Measure gaps replaced, and the known limits (M6, M7);
  - **model.md:64-67:** refit, mscale.rnd, the selected corner not being document state;
  - **files.md:** pathsnap.js, the corrected order, the new functions;
  - **extending.md:** MeasureT.refit, pick, cands, setScale, labelDrag, selCorner, PathModel, the ownOutline flag and the scaled hook's new arguments;
  - **notes/pdf-output.md:** rotated labels, the /Measure C, F and D, Contents with the comment;
  - **a notes/ part for snapping and PathModel:** the walker, the grid, the cap, slicing, PDF.js's retention, touch-action on SVG;
  - **testing.md:** mkmeasure.py, __fm, ops-standin.json, flatchars and apn, the dense pages' timing;
  - **README's Measure line;**
  - **the roadmap's v1.6.0 section:** the roadmap changes above.
- [x] G4 Screenshots (after the dialogs' fade-in), including a very wide window (2560 px or more): corner dots and the grip, the snap ring and a highlighted segment, the Inspector, the Scale dialog, a label with guides, and an upright label on a turned page.
- [x] G5 No merge preparation: the main session does it (FOLIO_BUILD, the root folio.html, the roadmap History line, the audit ticks, the tag).

## Checkpoint 2 items for the user (only what Claude can't test)
- **Stylus:** measuring, the hover ring, dragging corners, the readout, and the eraser end placing nothing.
- **Finger:**
  - corners placed on release;
  - a double tap to finish a Perimeter or Area, without the page zooming;
  - a double tap on a selected measurement's edge adding a corner, without zooming;
  - Remove corner;
  - a pinch while measuring;
  - a tap on a label to select it, then dragging it by its grip;
  - panning over an area's fill in Select.
- **Your own dense drawings** (maps, floor plans): snapping's speed, and whether the cap is reached (the console says so).
- **Turned pages:** labels in Acrobat Reader and a phone's viewer; Acrobat's display of rounded and fractional values (it reads /Measure; PDF.js and pdfium don't).

## Done
- Review round 1, group A (MV1 to MV6): see the checklist above.
- Step 1a (A1, A2, A10, A11): the pure mRefit, mAbs, mScaleAbout (optional 5th argument sy), mNF and mLegacy (the legacy rule of M1 as a pure function: null when a box is right, else the turned points and label) in the measurement math block; make() uses mRefit; MeasureT.refit(o,P) and MeasureT.legacy() (run on 'doc' and after History.restore, no History step); page.py's `window.__fm={...}` line; check_pdf.py's annx facts (it, l, v, r, f, mc as [C,D,F] triples per X/D/A, apn opt-in). Unit rows after the label row; a smoke section 'v1.6.0 step 1a' in part 2 after the Measure section.
- Step 1b (A3, A4, A5): MeasureT.down ignores button!==0, isPrimary false and a press during another drag (Drag.cur); Distance runs on Drag.track (cancel clears the drawing); Perimeter and Area keep mouse/pen placement on pointerdown, and a finger runs on Drag.track with the preview from the first touch (st.P may be empty then; draw() and keys handle it) and the corner placed on release; the finish test (place()) uses the raw point stored as st.raw, 4 screen px for mouse and pen, 12 for touch, 450 ms; MeasureT.labelDrag(e,v,p,o) on Drag.track (History.push at 1 unit of movement, revert on cancel; the capture listener skips touch and non-primary); head.html rule for touch-action none on the pages for mdist, mperim, marea; view2.js's double-tap zoom skips those tools. Smoke section 'v1.6.0 step 1b' in part 2 (7 checks, all fail against the old code).
- Step 1c (A6, A7, A8): dialog() calls setTool('mdist') before setting cal (C2-5); the /Measure C factors use mNF; Contents is the measurement's text, then the comment's text on a new line; objects.js passes (o,s,b) to scaled(), and ObjTypes.measure.scaled scales the points stashed on b about the box's centre, refits, scales lab. Smoke section 'v1.6.0 step 1c' in part 2 (4 checks; the C2-5 check fails on the old code; S-measure-25, C2-8 and the comment are checked on the new code only). Step 1 is complete.
- Step 2a (B1, B2, B3): the pure mClosed, mCorners, mMoveCorner, mNearestEdge, mInsertCorner (returns {P,i,x,y} or null; the caller checks the 8 px edge test with mNearestEdge first), mRemoveCorner, mSetLength, mParseLen, mCalibArea and mLabelBox (R swaps the sides) in the math block (unit rows; page.py's __fm line has them); ObjTypes.measure.ownOutline with the objects.js test, the outline hook (root .so-mroot with data-k, dots .so-md data-h cN, grip .so-ml data-h lab, CSS before the marker) and resizeDrag; MeasureT.pick(v,p,q,ev,opt{ref}) (Shift only, the one place Distance, Perimeter, Area and hover pick a point), MeasureT.cornerDrag, MeasureT.selCorner() and MeasureT.corner (cleared on sel, reset, tool). Smoke section 'v1.6.0 step 2a' in part 2 after step 1c.
- Not yet (superseded): The double-tap zoom guard for a tap in #selo on one selected measurement belongs to step 2 (the corner dots).
- Step 2b (B4, B5): ObjTypes.measure.dbl (insert within 8 screen px of a side via lastDown, a refused insert does nothing, else CmPop.open); MeasureT.swallowAt with a Hooks.overlayDown wrapper (50 ms); view2.js's double-tap zoom skips a tap in #selo on one selected measurement; MeasureT.removeCorner() with wrapped delete/backspace keys, Hooks.escapeFirst, Hooks.barKey and a BarHooks 'Remove corner' button (not for a distance); flash texts 'A distance keeps both ends', 'This shape needs at least 3 corners', 'A perimeter needs at least 2 corners'. Smoke section 'v1.6.0 step 2b' in part 2 (11 checks; part 2 passes, 495/0). Not seen failing on old code (the behaviours did not exist).
- Step 2b check: the double-tap zoom check could not fail (the selection box stops its own presses, so the desk's tap timer was never stamped); the smoke now stamps it with a button-2 touch press on the desk first, and the double-click check wobbles 9 px. Both fail on the old view2.js and without the 50 ms swallow, pass on the new code (part 2: 495/0).
- Step 2c (B6, B7): ObjTypes.measure.geo (X and Y of the first point in display coordinates, Length for a distance typed with mParseLen and never rounded, an untouched field changes nothing; perimeter Length, area Area and Perimeter as read-only kv rows pushed on ObjPanel.fields so they follow edits; the button 'Set the scale from this measurement'); MeasureT.setScale(S,label) (one History step, `{...App.mscale,...S}`, repaint, Inspector.render, toast) used by the dialog, calAsk and the button; MeasureT.calFrom(o) and calAsk(L,kind) (an area asks for its real area with ² units, mCalibArea). setScale does not apply mRndFor yet: it doesn't exist before step 6, which must add it to setScale (S without its own rnd). page.py's __fm line gained mLen, mK, toDisp. Smoke section 'v1.6.0 step 2c' in part 2 (9 checks). Step 2 is complete.
- Step 2c check: the 'untouched Length' check could not fail (the length was round, so the field's own 1e-9 test already skipped it); added a check on an irregular length (9.9028 shown, 4 decimals) that fails without the 5e-5 guard and passes with it (part 2: 506/0).
- Step 3a check: the 'deleted measurement' cache check also passed with the 'dirty'/'geom'/'restore' invalidation removed (a new objects array trips the identity guard); added a check that moves an object in place and calls objsChanged, which fails without the event hooks. Also confirmed Ctrl, the length guard and the hooks each make a check fail when removed (part 2: 519/0).

- Step 3b (C4 to C8): a hit on the drawing's own first corner is marked `close` (snapOwn live, snapPick carries it); place() finishes on it with 3 or more corners placed (an Area adds no point, a Perimeter adds P[0]; a snap of another target on the very same spot closes too) and drops a press within 0.5 pt of the last corner; MeasureT.hover (mouse/pen, no drag, not over a dialog) picks with no click; draw() is one rAF (drawNow paints; clear cancels); MeasureT.track wraps Drag.track and keeps dragCb for the replay; MeasureT.mods/rec/seq and note() are fed by capture listeners on pointermove/down/up and key events; every move handler reads Shift/Ctrl/Meta from mods; replay() (one rAF, skipped if a newer pointer event came) on Shift/Ctrl/Meta keys, #desk scroll without a drag, 'zoom' and modelDone; lose() on blur, visibilitychange, 'pinch', Dialog.open and desk pointerleave; warm() on tool enter and when one measurement is selected (Img and Text only; PathModel joins in step 4). Smoke section 'v1.6.0 step 3b' (hover, zoom, scroll, Shift live, closing, the one frame, warm-ups) in part 2; the old step 1b checks' __sN helper flushes the one-frame paint. Part 2: 528/0, unit 659/0.

- Step 4a (D0, D1): tests/ops-standin.json (the 3.11 values of the path, clip, gstate, text-object, image, marked-content, form and group ops, plus constructPath); run_unit_tests.py injects it as `OPS_STANDIN` at the top of the harness and the crink and imagePlacements blocks use `{...OPS_STANDIN}`; to5 rewritten (tracks the current point and subpath start, v and y become full curves, throws on an unknown op). src/pdfimages.js: `xfNew()` and `xfStep(S,f,a,OPS)` (state {T,ca,CA,BM,st}; handles save, restore, transform, setGState ca/CA/BM, beginGroup/endGroup, form begin/end; form matrix tested by `a[0]&&a[0].length===6`; returns false for any other op); imagePlacements uses them (the Image placements block). Unit rows for xfStep, the Float32Array matrix and to5 (666/0). The browser-side OPS subset check comes with D5/D6 (the key set is the same in 3.11 and 5.7: checked by reading both tables).
- Step 4b (D2, D3): src/pathsnap.js (build.sh gets `ORDER="$ORDER pathsnap.js"` on its own line; docs/files.md row and fixed order). Pure block 'PDF paths': pathNew(opt{cap,bounds,vis,every}), pathWalk(fn,args,OPS,st,stop) (resumable by st.i/st.k/st.nj; 3.11 and 5 shapes; pending path and current point kept in the walker's state in transformed coordinates; paints, closing edges, marked content with vis(data), alpha, bounds, cap with trunc and the pending part kept), segGridNew/segGridRun(g,stop)/segGrid (CSR grid per column of cells), gridNear(g,x,y,r) returning {pts,segs} (a snap source for snapPick). PathModel {map,gen,failed,max 12,stats{maxSlice,last}}: peek, has, get, want, start; 8 ms slices; {pdf,gen} checks; bus 'reset'. Choices: a curve's flatten count comes from the control polygon length (not the chord); on a truncated walk the pending path is kept as it is; a segment kept only if it touches p.view plus 36 pt; model coordinates are page units (natQ). Unit rows (687/0, mutations of alpha, marked content, closing edges and code 3 each make one fail); run_unit_tests.py registers the block after Image placements; page.py's __fm line gained PathModel, pathNew, pathWalk, segGridNew, segGridRun, gridNear (D6's PathModel part; snapPick was already there). Smoke section 'v1.6.0 step 4b' in part 2 (crink.pdf: counts, vertices, crop, slice, LRU, reset).

- Step 4c (D4, D5, D6): MeasureT.cands(p,ex,own,q) takes the pick's {x,y,r} and adds the PDF's lines near it as one more source (points only inside cropOf(p), sides when they touch the crop widened by r: Claude's choice, a point just outside the crop would be an invisible target); build() and want(p,paths) load PathModel on demand like Img and Text (a page with no lines is not a 'failure'); warm() reads the lines of the 6 pages nearest App.cur, one at a time (MeasureT.pq, pump), 'reset' clears the queue. tests/browser/mkmeasure.py (lines.pdf 10 pages, lines.json; page.py calls it after mkcrink); smoke section 'v1.6.0 step 4c' in part 2 (model vs lines.json, rings for 10 kinds of point and a side, what must not snap, Distances drawn end to end within 0.01, the turned and cropped page, a duplicated page with one copy cropped, the OPS subset check, the warm-up cap, speed: mode 5 shows 73 ms / 19 ms slice for the 50k-segment page and 12 ms for the single 50k path). docs/testing.md has the fixture. Part 2: mode 3 and mode 5 pass. Checks not seen failing on old code (the feature did not exist: no source, no ring).

- Step 5a (E1, E2, E3, E5): mLabelAt(kind,P,w,h,R)/mLabel/mLabelBox take the label's upright size and the page's turn (up on screen, clearance by the extent across the line + 3); paint(o,el,v) puts R in its cache key and mSvg rotates the label group by -R about its centre (the leader stays); draw() passes rotOf; the grip and the eraser use mLabelBox with R; PageOps.measure(o,P,t,R) and annMeasure (rotOf(p)) draw the label counter-clockwise by R about its centre with /Rect covering it; check_pdf.py's q.flatchars. Unit rows and a smoke section 'v1.6.0 step 5a' in part 2 after step 4c; page.py's __fm line gained mLabelAt, mLabel, Measure.
- Step 6 (F1 to F5): M_DEF gets rnd:0; pure mRndSteps(ru)/mRndFor(ru,rnd), mDen(sc) (the denominator 2 to 32 when the unit is in and the step is a fraction below 1), mRound(L,sc) (rounds the real length to the step along its own direction; a length that would round to 0 stays as it is, so a click makes no line), mDec(sc), mFrac(v,den) in the measurement math block; mText uses mFrac or mDec for lengths and prec for areas. MeasureT.pick rounds after the Shift ray when no snap hit and a ref exists, never while MeasureT.cal; MeasureT.setScale applies mRndFor when S has no rnd; the Scale dialog has 'Round lengths to' (rebuilt on a unit change, Apply passes mRndFor); the Inspector's Length step uses mDec; annMeasure's NF(u,c,kind) writes F /F with D = the denominator for X and D with fractions, else F /D with D 10^mDec; A is F /D with D 10^prec. Unit rows (701/0) and a smoke section 'v1.6.0 step 6' in part 2 (shot-scale-round.png); page.py's __fm line gained mRound, mFrac, mDec, mRndFor, mRndSteps.
- Step 7 (G1 to G3): tour.js's Distance step rewritten (two lines) plus a new step on corner dots and Set the scale from this measurement, the Annotate practice box 214 -> 186 (smoke's ER_BOXGAP follows: 186-172+9); MODK in core.js; help.js's Measure rows (the Shift row reworded, rows for MODK, Add a corner, Remove the selected corner, Keep a label on its line); the three tool hints name MODK; smoke section 'v1.6.0 step 7' (sheet rows, no kbd ending in '+', hints, a 2600 px shot of corners and grip); docs: decisions.md (Claude's choices), status.md, model.md, files.md, extending.md, notes/pdf-output.md, new notes/snapping.md (and CLAUDE.md's docs map), testing.md, README, roadmap's 'As built'. Existing shots: corners, snap ring, Inspector (incl. wide), Scale dialog, label guides, upright turned label were taken by earlier steps; step 7 adds shot-measure-corners-wide.png.
- Step 7 check (independent): the sheet and hint checks fail on the step-6 help.js, core.js and measure.js and pass now; ta42 could not fail on the box (ER_BOXGAP was a hand-copied 186, so a 214 box passed): tour.js has TOUR_ANNO_BOX, page.py exposes it in __fi and smoke.js derives ER_BOXGAP from it (box 214 fails, 186 passes). Unit 701, part 3 238 passed.

## Review round 1 (the Opus review's findings; group A done by one agent, groups B to D by others)
- [x] MV1 a double-click on a corner dot's hit area (elementFromPoint at the press, closest('.so-md')) adds nothing and opens nothing; smoke 'v1.6.0 review round 1, group A'
- [x] MV2 cornerDrag takes ent right after its push and cancels with History.revert(ent); no new check (the existing cancel checks)
- [x] MV3 the Length setter refuses a length not above 0; smoke: ArrowDown on one step, Shift+ArrowDown on a short one
- [x] MV4 mParseLen: thousands groups dropped, one comma between digits is the decimal point, others null; unit row
- [x] MV5 selCorner clears MeasureT.corner when its measurement is locked; smoke: Lock, Unlock, no corner, Delete deletes the measurement
- [x] MV6 snapOwn leaves out corner i's neighbours (an open perimeter's ends stay targets of each other); unit rows changed; docs/notes/snapping.md

- [x] MV7 closedAt {p,t,raw} set after a close on the first corner; down() ignores a press within 450 ms and 4 px (12 touch) of it (cleared on tool leave); MV8 Distance's 2 pt test on the raw points (S.r0, S.raw); MV9 track() keeps the pointerId, replayNow feeds only that pointer; MV10 the touch track's end and cancel call snapUnmark; MV11 cands asks gridNear with r*sqrt2 while a ray is active. Smoke 'v1.6.0 review round 1, group B' (5 checks, all fail on the old code; part 2: 577/0).
- [x] MV12 cands asks for the lines only (want(p,true,true)) when the page has a source and PathModel lacks it; smoke check in the 4c section (cands counts before, after eviction, after the reload; fails on the old code). MV13 segGrid takes the walk's bounds (nb, natQ form) and clamps ends before bb, and leaves out segments with a non-finite end; unit rows (fail on the old code). MV14 s.cv in pwCurve, used in pwClose and pwPaint; unit row for h and fill after one curve. Docs: snapping.md. Group C done.
- [x] MV15 the zoom check wraps MeasureT.replay, counts the calls made synchronously by setZoom (>=1) and asserts the ring before (within 1.5 px of the corner) and after (hidden); fails with the 'zoom' hook removed (seen: count 0). MV16 roadmap 'As built' and C8 corrected; a smoke check picks (snapPick over cands) at every point of the old real-mouse checks and finds no snap (seen failing with a point on the text). MV17 the tour step reads 'Choose Distance (D) and measure something: ... then Draw a known length on the 10 m line.'; it wrapped to a third line, so TOUR_ANNO_BOX is 170 and the line sits 14 pt above the box's bottom (relative), smoke's ER_BOXGAP is 14+9; shot s-tour-p3.png. MV18 the mNF row also tests 1 cm = 1 m (an extra assertion of a property that already held: it cannot fail on the old code). MV19 docs: status.md and snapping.md limits, decisions.md (M1, M5, M8, MV6/MV3/MV4 choices), roadmap (labels, Checkpoint 2), model.md, pdf-output.md, extending.md, snapping.md modifiers. Group D done.

## Review round 2 (the re-review's findings; decisions in the main session's scratchpad file rv160_r2_fixes.md, path in the fix round's prompt)
Group E, drawing and corner snapping:
- [x] MV20 Distance: the release also needs the stored points 0.5 apart (no 0-length distance from a snapped wobble); make()'s calibration branch keeps cal and its status when the length would be refused
- [x] MV21 snapAvoid(kind,P,i) and snapPick's avoid: a dragged corner skips any target within 0.5 of the corners next to it, in every pass and from every source; pick() passes it for a corner drag only
- [x] MV30 the double-click control check (30 and 20 px from dot 0 along a side) written again: not reproduced; the checks pass on old and new code, the cause of round 1's failure is unknown (its check was not kept); they stay as controls
Group F, the Length field, the lines reload and two checks:
- [x] MV24 mParseLen's thousands groups start with 1-9 ('0,250' is 0.25); decisions.md M1 states the comma rule
- [x] MV29 MeasureT.want and cands skip a page in PathModel.failed
- [x] MV22 MV13's unit row checks finiteness and the count (fails without sgEach's guard)
- [x] MV28 the 'nothing snaps near the old points' check waits for the text and image models and asserts the text source
Group G, docs:
- [x] MV23 snapping.md Touch; MV25 roadmap 'As built' Labels; MV26 snapping.md grid bounds; MV27 tour.js's TOUR_ANNO_BOX comment

- [x] Group E done: MV20 release needs S.cur 0.5 from S.P, make()'s calibration returns early on !(L>0.5) before clearing cal; MV21 snapNear/snapAvoid, snapPick opt.avoid (all passes), pick() passes it for a corner drag; MV30 the double-click check (30 and 20 px from dot 0) rewritten in smoke 'v1.6.0 review round 2, group E' and both pass on the unchanged app: not reproduced, cause unknown (see MV30 below). Unit 710.

- [x] Group F done: MV24 regex /^[1-9]\d{0,2}(,\d{3})+.../ (unit rows 1,250 / 0,250 / 00,123; decisions.md M1 states the whole comma rule); MV29 MeasureT.want and cands skip a page in PathModel.failed (smoke check counting PathModel.start); MV22 the row checks every segment is finite and the count equals brute (seen failing without sgEach's guard); MV28 the old-points check awaits TextModel and ImgModel and asserts the text source. Unit 710, part 2 585/0. Not seen failing: the MV29 and MV28 checks on the old code (not run), MV24 rows.

- [x] Group G done: MV23, MV25, MV26 reworded as decided; MV27 comment in tour.js names ER_BOXGAP (14+9) (no shared constant). All four were real.

## Review round 3 (the re-review's findings; decisions in the main session's scratchpad file rv160_r3_fixes.md, path in the fix round's prompt)
Group H, the distance's other end, the calibration checks, the notes:
- [x] MV31 snapAvoid for a distance returns its other end (a dragged end never lands on it); unit rows and a browser row
- [x] MV32 snapping.md: an open perimeter's ends aren't neighbours of each other unless it has 2 corners; a distance's end avoids its other end
- [x] MV33 calibration started through the real UI path, #status checked after the snapped wobble; a direct make() check that fails without its guard
- [x] MV34 the MV30 lines say: not reproduced, cause unknown, the two checks are controls
- [x] Group H done: MV31 snapAvoid('dist') returns the other end (pick() already passes it for a distance's corner drag): unit rows (the old row changed; a snapPick row for a point and a ray; both seen failing on old code) and a smoke check in group E (end B dragged to 3 px from end A, which has another distance's end under it); MV32 snapping.md and decisions.md M1 reworded; MV33 the MV20 check starts calibration through the Scale dialog's Draw a known length, asserts #status, and calls make() directly with [100,200,100.2,200] (returns null, cal, status, no dialog, no undo step); MV34 reworded. Unit 711.
Suites: the first full browser run since round 1 (round 2's died with its agent); docs against rounds 2 and 3.

## Review round 4 (the re-review's findings; decisions in the main session's scratchpad file rv160_r4_fixes.md, path in the fix round's prompt)
Group I, a 3-corner perimeter's ends, the docs:
- [x] MV35 an open perimeter with 3 corners: its two ends are neighbours of each other in snapNear (as with 2 corners), so they never snap onto each other; comments, snapping.md and decisions.md M1 say the ends close a perimeter from 4 corners; unit rows and a browser row
- [x] MV36 files.md names snapNear and snapAvoid; extending.md names snapPick's opt.avoid; the rounds 2 and 3 docs line corrected
- [x] Group I done: MV35 snapNear makes an open perimeter's two ends neighbours at 3 corners (code, comments, snapping.md, decisions.md M1); unit row and smoke checks in group E (3 corners stays open, 4 corners closes), seen failing on old code (unit 712 pass; FOLIO_PART=2 588 pass). MV36 files.md and extending.md now name snapNear, snapAvoid and opt.avoid; they were missing from the rounds 2 and 3 docs check (the line saying they were checked is corrected in round 4).
Suites: unit, server, browser part 2 in mode 3 and FOLIO_PDFJS=5 FOLIO_PART=2 (the main session runs the full browser suite at the release, after merging main).
- [x] Round 4's re-review (main session): no findings; one wording nit, taken into round 5 as MV40.

## Review round 5 (the main session's browser check and round 4's re-review nit; decisions in the main session's scratchpad file rv160_r5_fixes.md, path in the fix round's prompt)
Group J, exact typed lengths, the Scale dialog's numbers, the drawing hints, a comment:
- [x] MV37 mRefit keeps points to 1e-9 pt (not 0.01), so a typed Length reads back as typed ("2 in" on a slanted line read 1.9999) and a scale set from it is exact; comments, docs and the gotcha; unit row and browser rows
- [x] MV38 the Scale dialog shows its numbers with 10 significant digits (mNF), and a field left as shown keeps the stored value on Apply; browser row
- [x] MV39 the Perimeter and Area hints say clicking the first corner again finishes (and closes a perimeter); tour, help and tests checked; a screenshot
- [x] MV40 snapAvoid's comment and files.md name snapNear's neighbours (an open 3-corner perimeter's other end too); the 2-corner reason is a zero-length line, the 3-corner one a line drawn there and back (snapNear comment, snapping.md, decisions.md M1)
Suites: unit, server, browser part 2 in mode 3 and FOLIO_PDFJS=5 FOLIO_PART=2 (the full browser suite runs at the release, after merging main).

## Review round 6 (round 5's re-review: one upheld finding about the hint's screenshot, three nits; the main session's own fixes, re-reviewed together with the release merge)
- [x] MV41 the Perimeter and Area hints start with "double-click or press Enter" again, then say that clicking the first corner again finishes (the status bar cuts a long hint short: at 1300 px only "Click each corner; click t…" showed, without a way to finish); the hint screenshot retaken at 1500 and 2560 px, with nothing selected and no toasts (shot-measure-perimeter-hint.png, shot-measure-perimeter-hint-wide.png); the MV39 check reads both hints from their start
- [x] MV42 the Area hint says Backspace takes back a corner, as the Perimeter hint does (the key works while drawing either)
- [x] MV43 files.md: snapNear's neighbours include an open 3-corner perimeter's other end
- [x] MV44 this note: the second 0.01 gotcha and the screenshot's viewport corrected
Suites: unit, browser part 2 in mode 3 (the full suites, in both modes since v1.6.0 is a checkpoint, run at the release after merging main).

Round 6 test run (the main session's): unit 713, browser FOLIO_PART=2 mode 3: 591 passed, 0 failed; the hint shots at 1500 px ("Click each corner; double-click or press ...") and 2560 px (all but the Ctrl sentence).

## Release (main session)
- [x] main (v1.4.1) merged in (517e041): five conflicts resolved by the main session's script (build.sh, README, files.md, measure.js's label line, page.py's __fi); unit 810, server 64 after the merge
- [x] docs that each side wrote without the other: roadmap's 'Wording outside this branch' bullet dropped (main's v1.4.1 Writers bullet already says labels are WinAnsi by construction), decisions.md's picture-glyph entry no longer lists measurement labels, pdf-output.md's label characters gain the fractions, '/' and the space
- [x] the full browser suite: 1453 passed, 0 failed in mode 3 (1301 s) and in FOLIO_PDFJS=5 (1267 s); unit 810, server 64
- [x] an Opus review of round 6 and the merge (four areas): no code findings; files.md's build order now names glyphs, status.md's Saving gap no longer says characters become "?", CLAUDE.md's docs map names picture glyphs, and the hint shots choose the tool through Annotate (part 2: 708 passed, 0 failed)
- [x] the main session's browser check of the merged build (the main session's scratchpad file v160_maincheck_findings.md, second check)
- [ ] merge_prep (FOLIO_BUILD, History line, done, audit ticks S-measure-24, S-measure-25, C2-5, C2-7, C2-8, this note deleted), folio.html, testing.md's counts, the release commit

## Next step
The full browser suites and the release review (main session)

Round 4 test run (this branch's own run, known-failures {}): unit 712 passed, server 64 passed, browser FOLIO_PART=2 mode 3: 588 passed, 0 failed; FOLIO_PDFJS=5 FOLIO_PART=2: 588 passed, 0 failed. Docs checked against round 4 (snapping.md, decisions M1, files.md, extending.md: MV35 and MV36 already in; status.md needs nothing). Suites item of review round 4 ticked.

Rounds 2 and 3 test run (this branch's own run, known-failures {}): unit 711 passed, server 64 passed, browser 1331 passed (mode 3, 0 failed, 1137 s); FOLIO_PDFJS=5 FOLIO_PART=2: 586 passed. Docs checked against rounds 2 and 3 (decisions M1, snapping, status, model, extending, files): only the MV29 failed-page rule was missing from snapping.md, added; files.md and extending.md were also missing snapNear, snapAvoid and opt.avoid (found in round 4, MV36, added). Suites and docs items of review round 3 ticked.

Review round 1 test run (this branch's own run, known-failures {}): unit 705 passed, server 64 passed, browser 1324 passed (mode 3, 0 failed); FOLIO_PDFJS=5 FOLIO_PART=2: 579 passed. Docs checked against the round's commits (decisions, status, model, extending, pdf-output, snapping, roadmap): nothing missing.

Test run at the wrap-up (this branch's own run, tests/known-failures.json is {}): unit 701 passed, server 64 passed, browser 1313 passed (mode 3, 0 failed); FOLIO_PDFJS=5 FOLIO_PART=2: 568 passed. Docs checked against the final code (CLAUDE.md, README: the Measure line moved from "Coming in version 2.0" into "What it does", decisions, status, files, model, extending, notes, testing). Wrap-up items ticked; merge preparation (G5) is the main session's.

Group J done: MV37 mRefit rounds to 1e-9 (checked: mLegacy's 0.02 tolerance, mClosed's 0.01 test, make() and drags' no-change tests, annMeasure's nf, History and library JSON are all unaffected); unit row and smoke checks (12 ft, 2 in, 20 ft read back as typed, scale from a slanted typed distance within 1e-9). MV38 dialog fields via mNF, a field left as shown keeps the stored value. MV39 hints (nothing else quoted them), shot shot-measure-perimeter-hint.png (SHOTS_DIR in the lane's temp folder; it was taken at the block's 1300 px viewport, with toasts and a selection in view, and was retaken in round 6 at 1500 and 2560 px, MV41). MV40 comments and docs. Unit 713, FOLIO_PART=2 mode 3: 591 passed, 0 failed. Not run: the new checks against the old code, FOLIO_PDFJS=5.

Round 5 test run (this branch's own run, known-failures {}): unit 713 passed, server 64 passed, browser FOLIO_PART=2 mode 3: 591 passed, 0 failed; FOLIO_PDFJS=5 FOLIO_PART=2: 591 passed, 0 failed (591 = 588 + MV37, MV38, MV39). Docs checked against round 5 (decisions M1, snapping.md, model.md, files.md already carry MV37 to MV40; status.md needs nothing). Suites item of review round 5 ticked.

## Gotchas
- MV30: not reproduced; the rewritten checks (30 and 20 px from dot 0) pass on old and new code, so the app's double-click insert is right; the cause of round 1's failure is unknown (its check was not kept). One untested possibility: it ran on the same page right after the MV1 double-click and Escape, so the selection or lastDown carried over. The two checks stay as controls.
- Step 5a: a side level on screen takes the right-hand one when the page is upright (as today: today's rule gives nx>0) and the left-hand one when turned (so R=90 on a native horizontal line puts the label at y>50, as the note's check wants); M8's 'as today' and 'screen x below 0' disagree at R=0, and keeping today's side keeps legacy dragged labels where they were. The grip is drawn upright (no rotate) at the label's upright size. PageOps.measure draws a turned label inside `q cs sn -sn cs lx ly cm`, with the box and text about the origin; R=0 emits the old text unchanged. The eraser's measure.erase takes the page as a 4th argument. The old unit row for mLabelBox at R=90 changed with the new place (50+23+5).
- Since step 3b a live preview is painted one frame after the event: a test reading '#pages .ly-mlive' right after a dispatched event must flush with MeasureT.drawNow() (smoke's __sN does).
- Step 3b: the hover's ring is not shown for touch; hiding over a toolbar relies on the desk's pointerleave.
- Snapping choices: sides of rectangle-like objects (text boxes, images, rectangles, stamps) are side targets too; an ellipse and a note only points; markups only quad corners; the thinning of a long stroke keeps every Nth point and the last. A press on a Perimeter's or Area's own first corner is not a target yet (C4 passes own.live).
- The ring is only shown while drawing or dragging (hover is C5); in tests, ring reads need ~120 ms after the move (rAF).
- A smoke check that presses at a spot 60 px below the target fails at zoom 2 when that spot is off the 900 px viewport: keep drag starts near the target.
- mLegacy treats a box off by more than 0.02 from mRefit(points) as legacy; make() leaves x,y unrounded and pts kept to 1e-9 pt (since round 5, MV37), so a fresh measurement is never legacy. A group resize that scales the box but not the points (S-measure-25) is refitted on the next 'doc' or restore, which is how the legacy rule reads it; A8's scaled() must refit itself.
- The legacy check in smoke.js mutates rot and box BEFORE History.push, so the snapshot holds the legacy state and undo exercises the restore wrapper.
- MeasureT.labelDrag takes (e,v,p,o), the page view, page and object; step 2's resizeDrag 'lab' route calls it the same way. In a test, scroll the measurement into view before elementFromPoint (Control+0 leaves page 1's lower part off screen).
- A touch's first press creates MeasureT.st with P=[] (preview only); anything that reads st.P must tolerate it (finish and Backspace already do).
- Step 2a choices: a dragged corner is not selected afterwards (only a click selects one; a drag clears the selection), the drag puts the corner under the pointer (no offset from the press), the History label is 'Move corner', the dots are 10 px circles (14 px on coarse pointers), the grip a 1 px outline over the label. mInsertCorner measures the dot radius from the new point on the side, not the pointer.
- The label grip (.so-ml) is drawn rotating with the page, because today the label turns with the page; step 5 (labels upright) must change the grip with it (no rotate; mLabelBox with R, which already swaps the sides) and the outline hook's mLabelBox call (R 0 now).
- Screenshots: smoke's SHOT helper saves into the main checkout's tests/.cache/shots by default; lanes run with SHOTS=1 SHOTS_DIR=<scratch>.
- Step 5b done: E4. snapLabel (pure, unit-tested) and MeasureT.labelDrag: back to place within th (lab deleted), alignment to other labels' boxes and Snap.cands edges with Guides, Shift along or across the segment (an area's to the page axes) from the drag's start offset, Ctrl or Meta off (read from MeasureT.mods), a drag ending where it began drops its undo step (History.drop(ent)), Escape reverts with its entry. Smoke checks in part 2 after the Measure section ('v1.6.0 step 5b'); shot-label-guides.png. Test gotcha: after an undo, Escape or a drag the grip is rebuilt, so the checks wait 350 ms before reading the grip (an earlier version was flaky). Part 2 in mode 3: 557 passed; unit 695 passed. Not run: the checks against the pre-change labelDrag, and part 2 under FOLIO_PDFJS=5. Next: step 6 (F1 to F5).
- Step 6 choices (Claude's, for decisions.md in step 7): the steps offered are in: 1/32 to 1; ft, yd, mi: 0.1, 0.25, 0.5, 1, 5, 10; metric and pt: 0.001 to 100 by powers of ten. Ctrl or Meta turn snapping off but NOT rounding (the rule is 'only if no snap hit'; a smoke check holds Ctrl so a nearby target cannot take the end). Rounding applies to every side of a Distance, Perimeter and Area (from the previous corner, or the next one for corner 0), never to an area's value. A length that would round to 0 stays as drawn. A step of 1 in with inches is decimals ('2.50 in'), not a fraction; fractions are steps below 1 in.
- The Scale dialog check: a step both units offer is kept on a unit change (1 ft to 1 in stays '1'), one the new unit lacks goes to Off (1/8 in to cm, 5 ft to in). Not run: the step-6 checks against the old code (the select and the NumberFormat kinds did not exist), FOLIO_PDFJS=5.
