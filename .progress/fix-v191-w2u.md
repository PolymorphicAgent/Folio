# fix/v191-w2u: v1.9.1 wave 2, group U (smaller fixes across the app)

**Goal:** U1 to U8 of helpers/rv191_fixes_w2.md. Branch fix/v191-w2u from chore/final-review at bc89fa4. Browser rows: one section "v1.9.1 wave 2, group U" before the anchor "v1.8.0 Download options (step 2c)", variables v92u*.

## Checklist
- [ ] U1 XFA notice and the fill toast (fillsign.js)
- [ ] U2 vertical text: TextModel vert/vbox, messages (edittext.js)
- [ ] U3 dir=auto (text.js)
- [ ] U4 OCR straightening counter (ocr.js)
- [ ] U5 sortable cache (images.js)
- [ ] U6 thumb focus (organize.js)
- [ ] U7 Overlay.draw (objects.js)
- [ ] U8 thin black on a highlight (streams.js)
- [ ] unit rows, browser section, suites (part 3, others, mode 5)

## Done
Code for all eight written, uncommitted; unit run pending.

## Next step
Unit rows for U8, browser section for the rest.

## Gotchas
- U2: the marker tools (comments.js, redact.js) aren't mine, so edittext.js wraps their `down` in a microtask after all files ran.
- U7: measure.js:409 also writes between deskPt reads (not mine; Measure's dot loop).
- U1: PDF.js gives signature fields no value or read-only flag, so a signature counts as signed when the file has a /ByteRange.

## Doc lines
