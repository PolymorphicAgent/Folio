# fix/v191-w2u: v1.9.1 wave 2, group U (smaller fixes across the app)

**Goal:** U1 to U8 of helpers/rv191_fixes_w2.md. Branch fix/v191-w2u from chore/final-review at bc89fa4. Browser rows: one section "v1.9.1 wave 2, group U" before the anchor "v1.8.0 Download options (step 2c)", variables v92u*; fixtures from tests/browser/mkv92u.py.

## Checklist (all fixed; each row seen failing at bc89fa4's src)
- [x] U1 XFA notice and the fill toast (fillsign.js): rows for xfa-only, 0x0 widget, signed read-only sig, hybrid and plain form
- [x] U2 vertical text (edittext.js): TextModel vert/vbox; Edit text and the four markers say so. Edit text's hint goes through new noTextAt() because the noTextHint wrappers in pdfimages.js and streams.js take only the page
- [x] U3 dir=auto on the editor textarea (text.js; there is no other text box editor)
- [x] U4 OCR straightening counter (ocr.js), in OCR's run and in the Straighten dialog
- [x] U5 sortable cache (images.js): rects read at drag start and after a non-grid scroll
- [x] U6 thumb focus (organize.js)
- [x] U7 deskFn / Overlay.draw fragment (objects.js): 2,000 selected objects 2.9 s -> 0.04 s, nudge 2.8 s -> 0.09 s
- [x] U8 thin black on a highlight (streams.js); unit rows (6 fail at bc89fa4's streams.js)

## Runs
Unit 1219 passed. My section alone: Chromium 16 passed (11 fail at bc89fa4), WebKit first run 16 passed. Whole browser suite mode 3 and mode 5: see the result.

## Gotchas
- U2: markers (comments.js, redact.js) aren't mine, so edittext.js wraps their `down` in a microtask after all files ran.
- U6: Chromium focuses a clicked button itself, so the row uses element.click() (no focus move, as in Safari) and a spy on focus() for preventScroll. K7's own classifier script was not run; the same row passed in Playwright's WebKit.
- U7: measure.js:409 also writes between deskPt reads (not mine; Measure's dot loop).
- U1: PDF.js gives signature fields no value or read-only flag in getFieldObjects, so a signature counts as signed when the file has a /ByteRange. Long files (over 300 pages) are assumed to have fillable fields.
- U5 timing row is generous (<700 ms longest task); the sharp check is the count of getBoundingClientRect calls (80161 before, 144 after).

## Doc lines
- status.md, known gaps: Arabic text editing: the editor box is dir=auto now, but an edit retypes the whole line from the lossy visual-order text, and copying gives visual word order. Vertical text (Identity-V fonts) is not editable, found or marked as text: Edit text and the markers say so; Mark area redacts it. XFA-only forms show only the PDF's placeholder page; Folio says so on opening (hybrid forms are filled through their AcroForm fields).
- status.md: the fill toast counts only fillable fields (visible, not read-only, not an already signed signature).
- decisions.md: U1 to U8 as in the wave 2 decisions file.
- files.md: tests/browser/mkv92u.py makes the fixtures of the group U section.
- extending.md/model.md: TextModel entries carry vert and vbox (page units); deskFn(v) returns a deskPt for one page read once.
- testing.md: group U section needs tess-stub.js/eng.traineddata.gz from the run's fixture folder (like H1) and mkv92u.py.
