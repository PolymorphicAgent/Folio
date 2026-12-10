# fix/checkpoint-1 (v1.3.2): what the user's testing at checkpoint 1 found

Goal: fix what the user reported from the CP1 checklist (docs/roadmap.md, "v1.3.2 What checkpoint 1 found"), then merge
as v1.3.2 before v1.4.0 and v1.5.0. The user's testing is complete (2026-12-09): the homelab, touch and stylus (jitter
fixed), other viewers' order, Opera's Force dark and Safari on an iPhone passed. Two findings: D1 (done) and C (to build).

## D1 The homelab's container never started (done, 34ce5ac; confirmed by the user)

- Cause: v1.0.0's template added `security_opt: [no-new-privileges:true]`. EPERM at runc's exec, before the entrypoint
  runs, is what an AppArmor-confined Docker gives under no-new-privileges (snap-installed Docker: Launchpad bug 1908448).
- Fix: the compose template drops exactly the two lines (a homelab copy edited the same way is byte-identical, so
  update.sh says "unchanged"; keep it that way: no other edit to deploy/docker-compose.folio.yml in this version);
  Dockerfile.folio strips setuid/setgid bits; README and decisions.md say why. Deploy tests: 111 passed.
- Confirmed (2026-12-09): with the two lines deleted, the container starts (6 old reports kept, ntfy on). The new
  Dockerfile line is untested until the homelab updates: after the merge the user runs README checklist item 11
  (`docker exec folio find / -xdev -perm /6000 -type f 2>/dev/null` prints nothing). Before the update it lists 11
  setuid/setgid files (mount, chfn, passwd, chage, umount, gpasswd, su, newgrp, expiry, chsh, unix_chkpwd), as expected.

## C The Eraser removes strokes drawn with the pen of Chrome's PDF viewer

The user: "I can't erase ink made in opera's default editor, but I can erase ink made by a folio-exported pdf, and vice
versa (In opera's editor, I can erase its own ink but not folios after an export-import)."

How Chromium saves them (Chromium source, main: pdf/pdf_ink_constants.h, pdf/pdfium/pdfium_ink_writer.cc,
pdfium_ink_reader.cc): not as annotations. Each stroke outline is one PDF path page object: FPDFPageObj_CreateNewPath at
the first outline vertex, FPDFPath_LineTo for the rest, FPDFPath_Close, FPDFPath_SetDrawMode(FILLMODE_WINDING, no
stroke), fill color = brush RGB with alpha = opacity (a highlighter < 255: PDFium writes it as an ExtGState `ca`),
coordinates baked in PDF page space, and a content mark named `GOOG:INKIsInker` with no parameters, so in the content
stream: `/GOOG:INKIsInker BMC` ... `EMC` (PDFium may group consecutive marked objects in one sequence, and usually wraps
each object in q ... Q with its rg and gs). A stroke can be several such paths (one per outline). Chromium's reader takes a
path object as an ink stroke when it carries the mark and its first segment is a moveto and every other segment a lineto
(it doesn't check fill mode, color or the close flag). Chrome's eraser removes whole strokes (page objects).

Main-session decisions (the lane follows these; where they leave room, choose the simplest thing and write it here):
- M1 A Chrome stroke always goes whole (as in Chrome), in either Eraser mode. No select, move or partial erase.
- M2 Removed strokes are document state in `App.clean.ink = [{src, si, k, n, p0:[x,y], b:[x1,y1,x2,y2]}]`: src = the
  source's id, si = the source page index, k = the stroke's index among the page's Chrome strokes in content order
  (0-based), n = its point count (moveto + linetos), p0 = its first point and b = its bounding box, both in PDF default
  user space (after the CTM), rounded to 2 decimals. App.clean is already in History snapshots (redact.js) and DOC_KEYS
  (docs.js). Keyed by source page: every copy of the page loses the stroke, as with deleted file comments.
- M3 The screen leaves a removed stroke out with a canvas gate matched by geometry (the canvas can't see the mark).
- M4 Saving drops the removed stroke's path (construction operators and paint operator) from the page's content;
  everything else in the stream stays. If a removed stroke can't be found or doesn't match, the page is saved as a picture
  (the existing fallback; it renders through the gate, so the stroke is gone there too).
- M5 Folio's own pen drawings stay standard Ink comments (Chrome's eraser can't remove them; recorded in decisions.md).
- M6 Production renders with PDF.js 3.11; the harness has only the PDF.js 5 stand-in until v1.1.1 (chore/tests-pdfjs3,
  running in parallel) merges. The code must handle both builds' operator lists and canvas calls; unit checks cover the
  3.11 shapes. If v1.1.1 merges first, this branch merges main in and its release run uses the real 3.11 too.

### Step 1: the fixture, the scan and the model

- [x] C1 Fixture `crink.pdf`, made by a script beside the other test PDFs (tests/browser/mk*.py; see how page.py builds
  them). Raw content as PDFium writes it. Page 1 (Letter, a line of Helvetica text):
  - a region `/GOOG:INKIsInker BMC` with S0 (blue, opaque) and S1 (yellow highlighter, ExtGState /ca 0.4), each
    `q r g b rg [/GSn gs] x0 y0 m x y l ... h f Q`, 30 to 60 points along a wavy band, then `EMC`;
  - a second region with S2 (red), inside `q 1 0 0 1 10 20 cm ... Q`, so the scan and the writer follow the CTM;
  - decoy D1, an unmarked filled polyline (green), and decoy D2, a GOOG-marked filled path with a curve (`c`). Both are
    not strokes and must stay.
  - Page 2 has /CropBox [36 36 576 756] and /Rotate 90, with S3.
  Strokes are placed so that each has a pixel that no other drawing covers (for pixel checks). The main session may add
  a real Opera-saved file later; don't wait for it.
- [x] C2 The scan: a pure walker in a pure block (registered in tests/run_unit_tests.py's build_harness), for example
  `crinkScan(fnArray, argsArray, OPS)`. It returns `[{k, n, p0, b, P}]` in PDF default user space, where P is the flat
  point list (for the Eraser's hit test).
  - Track save, restore and transform (CTM), as imagePlacements does in pdfimages.js.
  - Marked content: beginMarkedContent [tag] and beginMarkedContentProps [tag, props] push, endMarkedContent pops. A path
    is in ink while any open sequence's tag is `GOOG:INKIsInker`; normalize the tag (string or Name-like) for both
    builds.
  - Inside ink, a painted path (a fill or stroke paint; not endPath) whose segments are one moveto followed only by
    linetos (a trailing closepath allowed) is a stroke. Curves, rectangles and several subpaths are not strokes, as in
    Chromium's reader.
  - PDF.js 3.11: constructPath args `[ops[], args[], minMax]`, followed by a separate paint op.
  - PDF.js 5 (the stand-in in tests/node_modules): constructPath carries its paint op and a Float32Array of drawing
    codes. Read the stand-in's source to confirm both shapes, and use pdfjsLib.OPS by name.
  - The loader, CrInk: one `page.getOperatorList({annotationMode: DISABLE})` per source page, cached by
    `src.id:si` (dropped when the source closes). It starts when the Eraser tool is entered, for the pages in view (as
    FileCm.load does), and when an erase starts on a page.
  - Unit checks with synthetic op lists in both shapes: nested BMC and BDC; q, Q and cm; the shape rule; k counting across
    regions; empty regions; tag types.
- [x] C3 The model: App.clean.ink (M2).
  - `inkKey(p)`, for the removed strokes of p's source page, joins hidKey in viewer.js, so views re-render when it
    changes.
  - grep `App.clean` and make sure its other users (Remove hidden information, redaction, protection, the library, page
    copies, split and extract) handle the new key correctly, or ignore it as they should.

### Step 2: erasing on screen

- [x] C4 The Eraser (src/eraser.js, Eraser.start):
  - Alongside the file comments (fcStart, fcSeg, fcTake), it takes the page's Chrome strokes, mapped into native page
    points as fcNative does (X=x-vb[0], Y=vb[3]-y with p.view). Each one is tested as a filled polygon: it is touched when
    the capsule (Sg, R) overlaps it (an edge within R, or the center inside it).
  - Touched ones get the same dashed outline (`er-fc`) during the drag and go when it ends, in the drag's undo step
    (`first()`), whatever the mode. Already-removed ones are skipped.
  - If the list was still loading, the drag's path is replayed when it arrives, as fcStart does (and the late toast).
  - The stylus's eraser end works through Eraser.start, so it gets this too.
- [x] C5 The screen: paintPage leaves removed strokes out with a path gate. It is installed only when the page has
  removed strokes.
  - The gate records the current path in device space (native times scale; the render's viewport has rotation 0).
  - It skips a paint whose path matches a removed stroke: the same point count (closepath ignored), with the first point
    and bounding box within max(1 px, 0.5% of the stroke's size).
  - PDF.js 3.11 builds paths with ctx.beginPath, moveTo, lineTo and closePath, and paints with ctx.fill(rule) or
    ctx.stroke().
  - PDF.js 5 builds Path2D objects and caches them in its operator list across renders, then paints with
    ctx.fill(path, rule). So record Path2D points with a wrapper installed once at boot, before any page renders.
  - Don't call getTransform per lineTo; once per path is enough.
  - It coexists with gateCtx (both phases), textGate and adoptTransparent (the transparent canvas gets it too).
- [x] C6 Every view loses a removed stroke:
  - the page's thumbnails and the sidebar's live copy;
  - Organize's grid;
  - copies of the page (Duplicate, and the page copied into another open document);
  - OCR and pages saved as pictures, which render through paintPage.
  grep `.render(` for places that render pages outside paintPage, and route them through it or note why they need not.
- Browser checks for C4 to C6 (a new smoke.js section on crink.pdf, unique names):
  - Rub across S1 with the Eraser: a dashed outline during the drag. Afterwards S1's own pixel is page-colored, while
    S0, S2, D1 and D2 keep theirs, and there is one 'Erase' undo step. Undo brings S1 back (pixel); redo removes it.
  - Rubbing across D1 and D2 changes nothing and adds no undo step.
  - A duplicate of page 1 lacks S1 too.
  - Page 2: erasing S3 works (crop and rotation).
  - The stylus's eraser end removes S2, if the harness can send pen button 5; otherwise say so in the note.
  - Both Eraser modes remove a whole stroke.

### Step 3: saving

- [x] C7 PdfWriter.inPlace (streams.js and save.js) takes a page whose source page has removed strokes, even when nothing
  else needs it.
  - It finds the strokes in the decoded content with csOps, following q, Q and cm as csImages does, marked content as
    the scan does, and the same shape rule and counting k.
  - It checks each removed k against its stored n, p0 and b (PDF space, tolerance 0.05).
  - It drops that path's construction operators and its paint operator. The marked-content operators, q, Q, colors and
    gs stay; they are harmless.
  - A pure helper does the dropping (for example `csDropInk(ops, src, gone)`), unit-tested.
  - Mismatch, a missing stroke or unreadable content means the picture path (M4), counted in the save's notes like the
    other picture fallbacks.
  - Pages with no removed strokes are saved exactly as before.
- [x] C8 Nothing left: after a save, no decoded stream in the file contains the removed stroke's coordinates. The page's
  old content stream must leave the file when nothing else uses it (sweepDoc).
- Saved-file checks (check_pdf.py gets the facts it needs: GOOG ink paths per page, whether given coordinates appear in
  any decoded stream):
  - Page 1 keeps S0, S2, D1 and D2 and loses S1.
  - S1's coordinates appear nowhere in the file.
  - pdfium's render of the saved page has no ink at S1's pixel and keeps the others.
  - A save with nothing erased keeps the decoded content identical.
  - The saved file reopened in Folio: S1 is absent, and S0 can still be erased, since the strokes Folio kept are still
    Chrome strokes.

### Step 4: the tour and the docs

- [x] C9 The tour: one sentence in the Eraser's step (TOUR_PAGES or TOUR_PRACTICE in src/tour.js): it also erases what
  Chrome's or Opera's PDF pen drew. WinAnsi only; the page's room check still holds.
- [x] C10 Docs:
  - notes/drawing.md (the Eraser: Chrome strokes, the scan and the gate);
  - status.md (the Eraser's line, and the known limit that Chrome can't erase Folio's drawings);
  - model.md (App.clean.ink);
  - notes/pdf-output.md (inPlace drops removed Chrome strokes);
  - extending.md (CrInk, the scan, csDropInk, the path gate);
  - testing.md (crink.pdf);
  - decisions.md (Claude's choices M1 to M5).

## Done

- D1 (34ce5ac, 4ee0542).
- Step 1 (C1 to C3): tests/browser/mkcrink.py (crink.pdf and crink.json: n, p0 and a probe point per stroke S0 to S3, D1, D2 probes;
  called from page.py); src/crink.js (end of ORDER; pure block 'Chrome ink', registered in build_harness; 22 unit checks for both
  shapes); smoke.js section CI1 to CI4 (scan of crink.pdf on the stand-in, loader cache, App.clean.ink take/undo/hidKey). Unit 487
  passed; browser part 1: 439 passed. Choices: a stroke needs at least 2 points (a lone moveto isn't one); k counts only strokes;
  PDF.js 5 turns `re` into m l l l h so a rectangle inside ink counts as a stroke there but not in 3.11 (Chrome writes no `re`;
  C7's n/p0/b check catches a mismatch); CrInk entries are validated by the source's pdf object, cleared on 'reset';
  `CrInk.take(p,list)` is the model's writer (no History push: caller pushes first; calls markDirty and FileCm.repaint).
  C3 audit: App.clean users (redact, save's clean flags, library, DOC_KEYS) ignore or carry `ink` correctly; there is no page
  copy into another open document (only objects), so nothing to carry. files.md has crink.js; other docs are step 4.
- Step 1 check: unit mutations (restore not popping, a wrong drawing code) fail as they should; two cm in a row were not covered (an
  identity start hid a wrong order), so a unit check for composing cm was added (489 passed).

- Step 2 (C4 to C6): Eraser.start takes the page's Chrome strokes beside the file comments (crStart/crTake/crSeg; same `er-fc` dashed
  outline over the stroke's box; taken on release in the drag's one 'Erase' step through CrInk.take; both modes remove whole; a late
  list replays the path and toasts the existing 'Rub again' line). The gate: crink.js has a second pure block 'Chrome ink gate'
  (crRecAdd, crTargets, crMatch, crGateSkip; 8 unit checks, unit 497 passed) and, outside it, a boot-time Path2D hook (CrRec weak map,
  records moveTo/lineTo/closePath, anything else spoils the record) and `crGate(ctx,p,s)` (records ctx.beginPath/moveTo/lineTo/closePath
  for 3.11, skips fill/stroke of a matching recorded path, or a Path2D argument for PDF.js 5). paintPage installs it last (after
  gateCtx and textGate, and in adoptTransparent's callback) only when CrInk.removed(holder.p) is non-empty. Views (main, thumbs,
  Organize, copies) and OCR/picture renders all go through paintPage with holder.p, so they follow; hidKey already holds inkKey.
  Smoke CE1 to CE14 (part 2; 421 passed; part 1: 439; with the gate disabled CE3, 4, 6 to 10 fail). Stylus eraser end: works in the
  harness (pointerType pen, button 5), CE10. CE14 drives the gate with 3.11's context calls on a canvas.
  page.py's __f got CrInk and crGate (step 1's CI checks had never run: they sit in part 2 and CrInk wasn't exposed).
  Screenshot: tests/.cache/shots/shot-crink-outline.png (the dashed outline over the highlighter band).
  Choices: the outline is the stroke's box (like a file comment's), not its shape; a stroke is touched by the capsule's edge reach or
  centre inside (erPolyHit with fill); strokes painted with stroke() in PDF.js 5 under a non-uniform scale aren't matched (rescaleAndStroke
  builds a new path; Chrome writes fills); a Chrome stroke inside a transparency group's own sub-canvas isn't gated (the picture
  fallback in step 3 renders through the same gate, so it has the same limit). Export as images and Print render through
  Exp.doc (the saved document), so they follow step 3's inPlace, not the gate. canSkip (pdfimages.js) needn't change.

- Step 3 (C7, C8): crink.js csDropInk(ops,gone) (pure, 8 unit checks; unit 505 passed) names the m/l/h and paint ops of each removed
  stroke (same walk and k counting as the scan; n, p0, b checked at 0.05; null on a mismatch). save.js: a page with removed strokes
  (CrInk.removed) takes inPlace and, if it returns null, the picture path (the existing fallback and note). streams.js inPlace:
  unreadable content with removed strokes returns null; the drops join `edits`. The page's new content stream replaces /Contents, so
  the old streams are unreferenced and leave the file (sweepDoc/pdf-lib only writes reachable objects; CS3 confirms). check_pdf.py:
  `ink` (GOOG paths per page) and `cs` facts. Smoke CS0 to CS8 (part 2: 430 passed): nothing erased keeps content identical, erase
  on pages 1 and 2 plus a duplicate, coordinates in no stream, pdfium pixels, only S1's tokens removed, reopen and erase S0, picture
  fallback when inPlace says no. Choice: a page's hid/red work is unchanged; ink drops are skipped in the `only` record run.

- Step 4 (C9, C10): tour.js: the Eraser's step gained "It erases Chrome's and Opera's pen ink too." (kept to two lines: the
  Annotate page has almost no room left, an estimate with Helvetica widths puts the box's bottom about 25 pt above the page's edge, and a third line would
  have run over the footer; there is no automatic room check). Docs: drawing.md, status.md, model.md, pdf-output.md, extending.md, testing.md,
  decisions.md. Unit 505 passed; part 2: 430 passed. Step 3's independent check verdict was not re-run by this agent (main session's job).

## Review round 1 (2026-12-09)

Opus review of af68090 (four areas, a Sonnet skeptic per finding): one must-fix, three should-fix and five nits (one
of them a refuted finding kept as a docs tidy), plus the user's real samples. The findings, the skeptics' verdicts and
the main session's decisions are in rv132_fixes.md in the main session's scratch folder (the fix round's prompt names
it). Groups, in order: A (R1, R3, R4, N1, N4, N5), B (R2, N2), C (S1, N3).

- [x] R1 CrInk.load no longer cleans up the shared page, so Edit image still reads the page's images after the Eraser
- [x] R3 the gate's tolerance comes from the real error (about 0.05 pt, scaled), not a 1 device px floor
- [x] R4 only top-level strokes count, as in Chrome and csDropInk; the docs drop the transparency-group limit
- [x] N1 PDF.js 5's extra closepath for s, b and b*
- [x] N4 files.md's crink.js row
- [x] N5 status.md: "covered by the suite on the real PDF.js 3.11 once v1.1.1 is merged"
- [x] R2 the home page's thumbnail follows erased Chrome ink (Lib.tkey)
- [x] N2 one late-list toast: 'Rub again: the page was still loading.'
- [x] S1 the user's Opera and Edge samples as tests/browser/samples/, with checks
- [x] N3 CS8 drives the real mismatch inside inPlace

- Review group A (R1, R3, R4, N1, N4, N5): R1 removed `page.cleanup?.()` from CrInk.load; smoke CE15 (images.pdf: ImgOut.pdfFile after
  CrInk.load must read the image within 2.5 s) fails with the line put back ("timeout"), passes without. R3: tolerance is
  max(0.05*s, 0.02) device px; measured the largest gap between recorded path and target (first point and box) over the main view,
  sidebar thumbnail, Organize grid and the cropped, turned page 2 (scales 1, 0.245, 0.215, 0.183): 0.00003 px (0.00005 pt), no
  systematic offset, so the mapping is fine; unit checks replaced (2 targets 3 pt apart at s=0.2, self matches at 0.2 and 4).
  R4: crinkScan keeps a form depth (forms and groups; transform and marked-content tracking continue inside) and counts only
  top-level strokes; unit checks for both builds; status.md and drawing.md no longer name the transparency-group limit.
  N1: a second h is a no-op in crinkScan; the harness's to5 adds PDF.js 5's closePath for s, b and b*; `h s`/`h b` unit checks for
  both builds (csDropInk counts `h s` as one stroke already: it reads the raw operators, one h). N4: files.md row extended.
  N5: refuted as a finding (no checklist line), status.md reworded to "covered by the suite on the real PDF.js 3.11 once v1.1.1 is
  merged". Unit 509 passed; part 2: 431 passed. The unit checks fail against the old crink.js (6 fail).

- Review group B (R2, N2): R2 `Lib.tkey` appends goneKey(App.pages[0]) and inkKey(App.pages[0]) (both cope with no pages: they return ''
  for a missing page). goneKey too: makeThumb renders through ocrShown and paintPage, which leave deleted file comments out
  (hideGone), so it was the same bug for App.clean.gone. Smoke CE16 (library thumbKey after Lib autosave: erase page 1's S0, then
  undo) fails without the change (key unchanged) and passes with it. N2: both toasts in eraser.js say 'Rub again: the page was
  still loading.'; CE13b checks the exact sentence; no doc quoted the old one. Unit 509 passed; part 2: 433 passed.

- Review group C (S1, N3): S1 the two samples are committed byte for byte (SHA-256 f4b64a0c... and 44760263..., checked against the originals) in
  tests/browser/samples/; smoke SA0 to SA8 (after CS8; part 2: 442 passed): Opera's six strokes, the stem found by the scan, a rub at y 698
  takes it alone (one Erase step, one App.clean.ink entry), saved file has five GOOG paths and no stem coordinates, the reopened file's T bar
  goes with a second rub; Edge's first Ink goes alone from a rub at y 700, saved: 5 Ink and 5 Popup, no orphan, none dangling (check_pdf.py
  `pop`). Note: the widest stroke of the reopened file is the t's crossbar, which crosses the t's stem, so the second rub uses the T's bar.
  N3 CS8 no longer stubs inPlace: it changes the taken entry's k to one past the last, so the real csDropInk returns null inside inPlace;
  with `if(!drop) return null;` removed the save throws and the suite crashes at CS8's download (timeout); with it, CS8 passes. testing.md says the samples are the
  only binary test files.

## Review round 2 (2026-12-10)

Opus re-review of fix round 1 (f70e9fe): no must-fix or should-fix defect (one should-fix about status.md's wording was refuted
by its skeptic); three nits. The nits and the main session's decisions are in rv132_fixes2.md in the main session's scratch
folder (the fix round's prompt names it). One group: A (RR1, RR3). RR2 and RR4 are docs the main session words at release prep.

- [x] RR1 csDropInk treats a second h on a closed path as a no-op, as crinkScan and crRecAdd do (k stays aligned)
- [x] RR3 records are written with thumbV 3; opening an older record whose page 1 has deleted file comments redraws its thumbnail
- [ ] RR2 (main session, release prep) drawing.md: the measured 0.00003 px is transform noise on crink.pdf (two-decimal
  coordinates); real files' stored p0 and b are off by up to 0.005 pt (the Opera sample reaches 0.00500 pt), so 0.05*s is a tenfold margin
- [ ] RR4 (main session, release prep) status.md's Chrome ink line keeps saying the real PDF.js 3.11 build isn't covered by the suite yet

- Review round 2, group A (RR1, RR3): RR1 csDropInk's second h is a no-op on a closed path (an m or l after the close stays bad); unit check
  in the csDropInk block (fails on the old line) plus a crinkScan `h h` agreement check in both builds. RR3 records are written with thumbV 3;
  open() redraws when (watermark and thumbV<2) or (page 1 has deleted comments and thumbV<3). Smoke RR3 control + RR3 (after the Eraser's
  file-comment section; the watermark check now expects 3); RR3 fails with the old library.js. Unit 512 passed; part 2: 444 passed.

## Next step

Opus re-review of the fix round (main session).

## Wrap-up (2026-12-09, test run lane)

- [x] Build, unit, server and browser suites run on the final code: unit 506 passed, server 64 passed, browser 1011 passed
  (none known failing, none failed).
- [x] Docs checked against the code (drawing, status, model, pdf-output, extending, files, testing, decisions, tour); README's
  Annotate line now mentions Chrome's and Opera's pen ink. Nothing was listed under "Coming in version 2.0" for it.
- [x] Opus review of af68090 (main session): see Review round 1.
- [ ] Release prep (main session).

## Fix round test run (2026-12-10)

- [x] Review round 1's checklist (R1 to R4, N1 to N5, S1) all done and ticked above.
- [x] Counts from this run's logs: unit 509 passed, server 64 passed, browser 1023 passed (0 failed, none known; known-failures.json is {}).
- [x] Docs: files.md and notes/documents.md now say Lib.tkey also follows goneKey and inkKey; the rest matched.

## Review round 2 test run (2026-12-10)

- [x] RR1 and RR3 done and ticked above.
- [x] Counts from this run's logs: unit 512 passed, server 64 passed, browser 1025 passed (0 failed, none known; known-failures.json is {}).
- [x] Docs: files.md, model.md and notes/documents.md already name thumbV 3 and the redraw; csDropInk's second h is a detail the docs needn't carry.

## Gotchas

- Keep the compose template's change to the two deleted lines (see D1).
- The current page's sidebar thumbnail draws live copies of that page's objects: document-wide `.ob[data-oid=...]` queries
  find two elements. Scope DOM queries to `Viewer.views.get(pid).layer('objs')` or `.omap`.
- In page.evaluate code use plain DOM, never Playwright-only selectors.
- Independent check of step 4 (C9, C10): docs match src/crink.js names; added a unit check that the tour's Eraser step mentions Chrome's and Opera's pen ink (failed against the old tour.js, passes now; unit 506). Step 3's check is separate.
