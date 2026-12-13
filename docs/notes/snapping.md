# Measure's snapping and the PDF's own lines (v1.6.0)

How a measurement's points are chosen, and where the page's own lines come from. Code: `src/measure.js` (the pure "Snapping" block, `MeasureT.pick`, `cands`, the ring) and `src/pathsnap.js` (the walker, the grid, `PathModel`).

## The picker

`MeasureT.pick(v, p, q, ev, opt)` is the one place a point is chosen, for Distance, Perimeter, Area, the corner drags and the hover ring. In order: the Shift ray (a 45 degree line from the fixed neighbour `opt.ref`), snapping, rounding (only when nothing snapped and never while calibrating).

- `snapPick(sources, x, y, th, opt)` (pure): a source is `{id, pts, segs}`. The nearest point within `th` wins; else the nearest point on a side; with a ray, points near the ray count and move onto it, and a side counts where the ray crosses it.
- The threshold is 7 screen pixels (12 for touch). Ctrl or Command turns snapping off. The measurement being edited is left out (`opt.ex`), and a perimeter's or area's own first corner is a target once 3 corners are placed (it closes the shape).
- A corner drag's own targets (`snapOwn`) are the measurement's other corners and the sides not touching the dragged corner, but not the two corners next to it along its sides (a corner adjusted near its neighbour almost always means a short side, not none); an open perimeter's first and last corners stay targets of each other, so closing it by dragging one onto the other still works.
- The modifier keys are read from `MeasureT.mods`, fed by capture listeners on keys and pointers, so holding Shift or Ctrl takes effect at once: `replay()` re-picks with the last pointer position on a modifier key, a scroll, a zoom or when a model arrives. Losing focus or hiding the page resets them; a dialog, a pinch or the pointer leaving the desk hides the ring.
- Sources (`MeasureT.cands(p, ex, own, q)`, cached per page and dropped on every change): the crop box's corners, midpoints and sides; other measurements and objects (`objSnapPts`: true corners, edge midpoints and centres, turned ones included, line ends, pen points, markups' quads); images not taken out (`ImgModel`); text lines (`TextModel`, baseline ends and ascender and descender lines); and the PDF's own lines. Models load on demand with failures remembered; the warm-up reads the six pages nearest the current one when a Measure tool is chosen.
- The ring (`.snap-ring`, one fixed element) shows a point, a highlighted segment (`.snap-seg` in the page layer `msnap`) a side. They are painted one animation frame after the event.

## The PDF's lines

`PathModel` reads a page's operator list itself (`getOperatorList` with `AnnotationMode.DISABLE`, the arguments `ImgModel` and `CrInk` use, so PDF.js's cached list is shared with them, not with the viewer's render) and keeps only the compact result.

- `pathWalk` (pure, resumable by operator and number index) turns the list into straight segments in page units. It reads `constructPath` in PDF.js 3.11's format (`[ops, nums, minMax]`, the paint a later operator) and 5's (`[paintOp, [codes], minMax]`, code 3 being a quadratic curve). It tracks the transform with `xfStep` (shared with `imagePlacements`: save, restore, `cm`, `gs` alpha, forms, groups). Only painted paths count; clip-only paths and `endPath` are dropped; a closing stroke or fill adds the closing edge (also for a subpath that is a single curve: its chord); curves are flattened, and only their ends are vertices.
- Skipped: paths in an optional-content layer that is off, a fill at alpha 0 and a stroke at alpha 0. Not walked: annotations, patterns, Type 3 glyphs, shadings. Known limits: the lines come from the original file, so removed Chrome ink and lines under a patch or a redaction mark still snap; clip paths are tracked only to be dropped, not applied, so lines a clip path or a form's BBox hides still snap too.
- Segments go into a CSR grid (about four a cell) built in slices; `gridNear` answers queries. A page is capped at 300,000 segments (the walk stops and the console says so); segments outside the page's view plus a margin are dropped; the crop is applied at query time, so a duplicated or later-cropped page gets the right lines.
- Work is time-sliced (about 8 ms, `PathModel.stats.maxSlice` records the longest). An LRU keeps 12 pages, each tagged with its source's pdf identity and a generation bumped on `'reset'`, so a build still running after a document switch writes nothing. A pick on a page whose lines the LRU dropped asks for them again (lines only), and the arrival drops the page's snap cache and replays the pointer. The segment grid takes its cell size from the walk's bounds (the crop widened by the margin): the ends of a segment that runs far outside are clamped for the size, and a segment with a non-finite end is left out.
- PDF.js keeps its own copy of the operator list until `page.cleanup()` or, for pages with very large images, its delayed cleanup about 5 seconds after a render, so a dense page's list can be held twice. PDF.js 3.11's `getOperatorList` can't yield: one huge path is a long task of PDF.js's own.

## Touch

Chromium ignores `touch-action` on SVG children, so the corner dots and the label grip are HTML elements, and the pages get `touch-action: none` while a Measure tool is chosen. A finger's corners are placed on release (it can pan first; a second finger cancels). The double-tap zoom (view2.js) skips Measure tools and a tap in the selection box of one selected measurement, so a double tap adds a corner or finishes a shape.
