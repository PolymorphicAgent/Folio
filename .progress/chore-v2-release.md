# chore/v2-release (v2.0.0)

## Goal

v2.0.0, the release. The user's quick test of main at the final checkpoint (2026-12-25) found nothing to fix. They asked: "Just make sure to update the tour document. I'm wondering if you can make it less verbose, highlighting the most useful features first?" So v2.0.0 is the shorter tour, then the release (README's "Coming in version 2.0" goes, status.md and decisions.md brought up to date, `FOLIO_BUILD` v2.0.0, the root folio.html, the merge and the tag v2.0.0: the main session does the release itself).

The main session designed the new tour below. The text is final unless the walkthrough shows that a step is wrong. If it is, change only that step, keep it as short, and say why in this note.

## The new tour (design)

- **Order, most useful first:** cover, Edit, Sign, Annotate, Organize, the upside-down page, Export, Redact, OCR, Forms. 10 pages (was 11).
- **The View page goes.** Its basics (moving around, zoom, Ctrl+F, the shortcuts) move to the cover's "Good to know" list, and so does the pelican search.
- **Every tool page has 3 to 5 steps,** one or two short sentences each. Before: 54 steps and 1,166 step words (the longest step 229 characters). After: 36 steps and 570 step words (the longest 139).
- **Keys:** a tool's key follows its name in brackets, as the strip's tooltips show it.
- **What left the tour** (it's still in the app, the shortcut sheet and README):
  - View's Fit buttons, the Hand tool and Properties.
  - Annotate's Comments panel step, Underline and Strikethrough, the Eraser's options and Chrome's and Opera's pen ink, Send to back (Ctrl+Shift+[), moving a measurement's corners and Set the scale from this measurement.
  - Edit's emoji step, More fonts… and Search installed fonts…, pasting at the pointer (Ctrl+V and Ctrl+Shift+V), sending text behind the picture, and "the first formula loads MathJax".
  - Sign's emoji line.
  - Forms' required and default.
  - Organize's thumbnail slider, Shift and Ctrl selecting, and Copy to document….
  - OCR's Check doubtful words.
  - Export's Text and Images buttons, and Settings. The home page now has a line on the cover.
- **New in the tour:**
  - Export's Password and Print.
  - Organize's Delete, and pages copied between open documents.
  - Sign's Check mark for forms without fields.
  - Forms: a dropdown's options in the panel.

### TOUR_PAGES (put this in src/tour.js, inside the pure block, exactly)

The cover's other text moves out of `Tour.build` into the data (`free`, `how`, `good`), so the unit test checks it for WinAnsi. The closing line becomes `TOUR_END`, also in the pure block.

```js
const TOUR_PAGES=[
  {t:'Welcome to Folio',i:'Folio edits, signs and organizes PDFs right in your browser. Your files never leave this device.',cover:true,
    free:['Completely free','No account, no subscription, no ads and no limits. Nothing is ever added to your files.'],
    how:'Each page shows a group of tools from the rail on the left, the most useful first, with something to try on the page. This copy is yours to change: to start over, choose Reset tour in its menu on the home page.',
    good:['Press Ctrl+E to download your work as a PDF.',
      'Everything you open is kept in this browser: click the Folio logo for the home page.',
      'Press Ctrl+F to find words: there’s a pelican on several pages of this tour.',
      'Scroll or use the sidebar to move between pages; hold Ctrl and turn the mouse wheel to zoom.',
      'Press ? for the keyboard shortcuts.']},
  {t:'Edit',c:'change text and pictures',i:'Change the text and pictures that make up the page.',p:'edit',s:[
    'Choose Edit text (E), click the sentence below and fix the typo: editer should be editor. Folio matches the font.',
    'Choose Edit image (M), click the picture, then move, resize or rotate it. Crop it in the panel on the right.',
    'Choose Add text (T), click anywhere and type. Write $x^2$ and press Escape to see it as math.',
    'Choose Whiteout (W) and drag over the DRAFT label to hide it.',
    'Add page numbers with Header & footer, or a Watermark, from the strip above the page.']},
  {t:'Sign',c:'fill in forms and sign them',i:'Fill in forms and sign them. Your signature is kept on this device for next time.',p:'sign',s:[
    'Click the Name field and type your name; Tab moves to the next field.',
    'Tick the box, and choose a color from the list.',
    'Choose Signature (S): draw, type or upload it, then click the signature line to place it.',
    'Choose Date (D) and click the date line to add today’s date.',
    'A form without fields? Add text (T) and Check mark (C) fill it in all the same.']},
  {t:'Annotate',c:'highlight, comment, draw and measure',i:'Mark up a page. Other PDF apps show your comments too.',p:'annotate',s:[
    'Choose Highlight (K) and drag across the sentence below.',
    'Choose Note (N), click beside the sentence and write a comment.',
    'Choose Pen (P) and scribble beside the star; press P again for its color. Eraser (E) rubs it out.',
    'Choose Rectangle (R) and draw around the star; the small arrow beside it has more shapes. Stamp (M) adds stamps.',
    'Choose Distance (D) to measure. To set the scale, choose Scale under the small arrow beside it, then Draw a known length on the 10 m line.']},
  {t:'Organize',c:'reorder, rotate, add and remove pages',i:'Put pages in order, turn them the right way up, and add or remove them.',p:'organize',s:[
    'Open Organize to see every page. Drag a page to move it, or press Delete to remove it.',
    'The next page is upside down: click it and press R twice.',
    'Select a page and press Ctrl+C, then Ctrl+V: the copy lands after it. It works between open documents too.',
    'Insert adds blank pages, another PDF or images. Extract and Split make new PDFs from your pages.']},
  {t:'Turn me the right way up',flip:true},
  {t:'Export',c:'download, print and protect your work',i:'Take your work out of Folio.',p:'export',s:[
    'Press Ctrl+E to download this document as a PDF with your changes. Nothing is added to it.',
    'Download options (Ctrl+Shift+E, or the arrow beside Download PDF) can make the file smaller, or flatten each page into a picture.',
    'Password sets a password to open the file, or limits printing and copying.',
    'Print (Ctrl+P), or save pages as PNG or JPEG pictures with Page images.']},
  {t:'Redact',c:'remove private information for good',i:'Remove private information for good. A black box on top isn’t enough: redaction deletes the text and pictures underneath.',p:'redact',s:[
    'Choose Mark text (T) and drag over the card number below.',
    'Choose Mark area (A) and drag a box around the whole signature.',
    'Press Ctrl+F, type the whole number beside Phone, brackets included, then choose Mark it for redaction. Only what you search for is marked.',
    'Choose Apply redactions, then download: what you marked is gone from the file, not just hidden.',
    'Remove hidden info clears the document’s properties and other things people might not notice.']},
  {t:'OCR',c:'turn scans into text',i:'Turn a scan into text you can select, copy and search.',p:'ocr',s:[
    'The letter below is a picture: you can’t select its words yet.',
    'Open OCR, choose Recognize text, then Recognize. The first time, Folio downloads the English language data.',
    'Now select and copy its words, or press Ctrl+F to find the pelican.',
    'Straighten pages levels a scan that went in at an angle, like this one.']},
  {t:'Forms',c:'make forms others can fill in',i:'Turn any page into a form people can fill in, in Folio or any PDF app.',p:'forms',s:[
    'Choose Text field (T) and drag a box over the line after Company.',
    'Add a Checkbox (C) on the square by Send me updates, and a Dropdown (D) after Size.',
    'Select a field to name it in the panel on the right, or to list a dropdown’s options there.',
    'Choose Fill in to try your form, then download it: its fields work in other PDF apps too.']}
];
const TOUR_END='That’s the tour. Enjoy Folio: it’s free, always.';
```

### Tour.build changes

- **Cover:**
  - The "Completely free" box draws `P.free[0]` as its title and `P.free[1]` as its text. Its height follows the wrapped text, not the fixed 74 pt, so it always fits.
  - "How this tour works" draws `P.how`.
  - "On these pages" stays as it is (built from `c`).
  - "Good to know" draws `P.good` as bullets.
  - Keep the look: sizes, colors and spacing as now.
- **Remove** `TOUR_PRACTICE.view` and `TOUR_PRACTICE.export`. Export has no practice box.
- **The closing box:** after the last page's practice (Forms), draw the closing box with `TOUR_END`, as `TOUR_PRACTICE.export` draws it now (`tourBox(c,84,'')`, 18 pt bold in the accent color). Key it to the last page (`n===N-1`), not to Forms by name.
- **Leave alone:** the other practice drawers, the upside-down page, the note on the Annotate page, the form fields, `TOUR_SIGN`, `tourScan`, `tourPicture`, `Tour.open`, `fresh`, `reset` and `items`. `TOUR_ANNO_BOX` stays if anything still uses it; otherwise remove it (and its `__fi` entry in tests/browser/page.py).
- **The subject** (`doc.setSubject`) can stay.

## Tests

### Unit (tests/run_unit_tests.py, the "The tour and the storage bar" block near line 1955, and lines 2442 and 2443)

Replace the tour rows with rows that check the new design. Each row must fail on the old tour.

1. **Shape:**
   - 10 pages; the `p` keys in order are edit, sign, annotate, organize, export, redact, ocr, forms; the upside-down page comes right after organize (index 5).
   - Every page with `c` has 3 to 5 steps. Every step is at most 140 characters and at most two sentences. All steps together are at most 650 words.
   - Every string passes `tourText` (`t`, `i`, `c`, `s`, `free`, `how`, `good`, `TOUR_END`), and `tourText('a→b✓')==='ab'` stays.
2. **The cover:**
   - `free[0]` is 'Completely free', and `free[1]` says no account, no subscription and no ads, and that nothing is added to the files.
   - `good` names Ctrl+E, Ctrl+F with the pelican, and `?`.
   - `TOUR_END` says the tour is free.
3. **Annotate** names Rectangle, Distance and Scale, and "arrow beside" appears twice (decisions.md: the page names what the reader sees). The Note step matches `/Choose Note \(N\), click beside the sentence/` (v1.9.1 H2f's row checks this too). The Pen step says `press P again`.
4. **Edit's math step:** `Add text (T)`, `$x^2$` and `Escape`.
5. **Export's Download options step** names Ctrl+Shift+E, "arrow beside Download PDF", making the file smaller, and flattening.
6. **Redact:**
   - step 2 is exactly 'Choose Mark area (A) and drag a box around the whole signature.'
   - step 3 has 'type the whole number beside Phone' and 'Mark it for redaction'.
   - the intro has 'A black box on top isn’t enough: redaction deletes the text and pictures underneath.'
7. **Organize's copy step** has 'Select a page and press Ctrl+C', 'Ctrl+V: the copy lands after it' and 'between open documents'.

Remove the rows for the steps that left the tour:
- the paste step (v1.5.0)
- More fonts and Search installed fonts (v1.7.0, v1.7.1)
- the emoji in text (v1.4.1) and in fields (v1.4.2)
- the Pen's "color, thickness and opacity"
- the Eraser and Chrome's and Opera's ink (v1.3.2)
- Send to back (v1.3.1)

### Browser (tests/browser/smoke.js; run `node --check tests/browser/smoke.js` after editing; unique variable names, since sections share one scope)

- **`pages.length===11`:** every wait for the tour becomes 10. Five are in sections that stay (R r10 (h), R r11 (g), R r12 (c), the Organize step and the 10842 block), plus the two in the sections that are removed.
- **Remove** the paste-step test on the tour (part 1, about lines 588 to 605, "the tour’s paste step works as written…", with its SHOT 'shot-tour-edit-paste.png') and the Send to back tour test (part 2, about lines 4584 to 4612, "the tour’s Send to back step works as written…", with its wide SHOT). The features keep their own tests elsewhere; these only followed the tour's steps.
- **First visit (about line 10842):**
  - the tour has 10 pages
  - page 1 has 'Welcome to Folio' and 'pelican'
  - the upside-down page (now page 6) has 'pelican' and rotation 180
  - the form widgets are on page 3 (Sign)
  - the Text note is on page 4 (Annotate)
  - the row's name says a 10-page tour
- **Replace the two layout rows** (the Annotate page's Eraser step with `ER_BOXGAP`, and the Export page's flatten step) with these two new rows:
  - **Layout, every page but the upside-down one:**
    - nothing is drawn in the 8 pt above the footer (the footer's text sits at y 30, size 8, so its top is y 38: the band is y 38 to 46);
    - nothing is drawn below that band, except the footer's own text;
    - nothing is drawn outside the side margins (x 56 to 556), except the 6 pt accent bar at the top.
    - Measure it from pixels. Render each page of the open tour with PDF.js onto a canvas at scale 1 (`(await src.pdf.getPage(i)).render(...)`), and look for non-white pixels. Folio's own page canvases are drawn lazily and at the zoom, so don't use them.
    - It must run in mode 3 and in mode 5.
    - Prove it can fail (see the check step).
  - **Names and keys:**
    - Expose `TOUR_PAGES` to the page: add it to page.py's `window.__fi` line.
    - For each page with `p` (group: annotate → 'comment', the others the same), every match of `/([A-Z][A-Za-z&]*(?: [a-z&][A-Za-z]*)*) \(([A-Z])\)/g` in its steps must be an item of that group with that label and that key (case-insensitive). Look up tools with `Tools.get`, actions with `Actions.m`, and split members through the group's split items.
    - These names with no key must also be items (or split members) of their page's group, compared without a trailing '…':
      - edit: Header & footer, Watermark
      - annotate: Scale
      - organize: Insert, Extract, Split, Delete
      - export: Download PDF, Download options, Password, Print, Page images
      - redact: Apply redactions, Remove hidden info
      - ocr: Recognize text, Straighten pages
      - forms: Fill in
    - Print every name the check looked at, so a reader sees it isn't vacuous: at least 25 names.
- **R r12 (c) (about line 15960):** expects 'Choose Mark area (A) and drag a box around the whole signature.' (the key is now named).
- **The Organize step (about line 18411):**
  - the step regexes become `/Select a page and press Ctrl\+C/`, `/Ctrl\+V: the copy lands after it/` and `/between open documents/` (not Copy to document);
  - its screenshot goes to the Organize page (now index 4: `goToPage(4)`, not 6);
  - it may keep selecting `pages[8]`, which exists in a 10-page tour.
- **Look for anything else** that depends on the old tour's pages or text: grep smoke.js, run.mjs and page.py for 'tour', 'Tour.', 'pelican', 'getPage(' near a Tour.fresh, 'of 11', '11-page' and `TOUR_`. Fix what you find and list it in this note.

## Docs

- **docs/decisions.md:**
  - Add the user's request (quote it) and the design above: the order, the View page folded into the cover, 3 to 5 short steps, what left the tour and what came in.
  - Say that it replaces line 26's "the tour gains each feature as it lands", and mark that line "(replaced at v2.0.0: …)".
  - The redaction wording the v1.9.1 decisions asked for is kept.
- **docs/notes/documents.md:**
  - line 29: the page numbers (the upside-down page is 6, the note is on page 4), the cover's data, the closing line on the last page;
  - line 31: the closing line is on the last page now, not the Export page;
  - line 51: the Organize step says it works between open documents; Copy to document… left the tour;
  - line 59: the Note step is unchanged.
- **docs/extending.md:89:** TOUR_PAGES' fields (`free`, `how`, `good` on the cover), `TOUR_END`, and "keep each page to a few one-line steps, the most useful first".
- **docs/files.md:42:** tour.js's description.
- **CLAUDE.md, "When a feature lands", the Tour line:** "Tour: if the feature is among the most useful, give it a short step in the tutorial document (`TOUR_PAGES` and `TOUR_PRACTICE` in src/tour.js); the tour stays short, the most useful tools first (the user's request at v2.0.0). Its text must stay within WinAnsi (a unit test checks)."
- **README.md:**
  - the tour bullet: "**A tour:** a short tutorial PDF, the most useful tools first, with something to try on each page. Open it from the home page."
  - remove the "## Coming in version 2.0" section (heading and line).
  - Read "What it does" against docs/status.md, and add only what's missing, in the same style.
- **docs/status.md:** the tour line (line 95) and anything else about the tour.
- **docs/testing.md:**
  - add the two new browser rows and the unit rows, where the tour's tests are described;
  - remove what describes the deleted tests (grep 'tour').
- **docs/roadmap.md, the v2.0.0 section:** add a line that the checkpoint found nothing to fix and the user asked for the shorter tour (quote it). Don't touch the at-a-glance table or the History: the main session does those at the release.

## Gotchas

- Code style: `if(`, `for(`, `while(`, `switch(`, `catch(` with no space (build.sh checks).
- Sources are LF only. Python on Windows writes CRLF unless you pass `newline='\n'`; use `-X utf8`.
- Bind any server to 127.0.0.1 and stop what you start, by PID.
- Never commit dist/, node_modules or scratch files. Commit this note with each step.

## Checklist

- [x] R2-2: Fill in's message stays (src/fillsign.js, a browser row, docs); the row fails without the fix
- [x] R2-1: the scanned letter on a page of its own (tour, unit and browser rows, docs)
- [x] tour.js: TOUR_PAGES, TOUR_END, the cover from data, closing box on the last page, view/export drawers removed
- [x] unit rows replaced
- [x] smoke.js: counts, removed tests, first-visit row, layout row, names-and-keys row, R r12 (c), Organize step
- [x] page.py: TOUR_PAGES in __fi
- [x] docs
- [x] walkthrough in a real build: every step works as written (OCR steps fixed, see Deviations)
- [x] mutation proofs of the new rows
- [x] suites: unit, server, browser mode 3, mode 5, Firefox, WebKit (round 2, at 6f89809)
- [ ] round 3: the review's fixes, its re-check and the suites again

## Done

- tour.js: the note's TOUR_PAGES and TOUR_END, the cover drawn from the data (the box height follows the text), closing box keyed to the last page, view and export drawers removed (`TOUR_PRACTICE[P.p]?.(c)` since Export has none). TOUR_ANNO_BOX stays (the Annotate drawer uses it). build.sh passes.
- Unit rows replaced (7 rows); unit 1354 passed, 0 failed. The 7 rows all fail on main's tour (6b89bb1).
- smoke.js and page.py done. Found beyond the note: the text-behind-picture row (the old Arrange step) read its step from tour.js; the step left the tour, so the row keeps the behaviour and no longer reads tour.js ('text written on a picture can go behind it...'). The math row (mxt) read the Edit page and went with the layout rows. The Organize step waits for 11 pages after the paste (was 12). Unchanged: run.mjs; 13191/13251 'pages.length===11' are not the tour.
- Browser (Chromium, trimmed copies, deleted after): mode 3: paste-sheet, text-behind, Stage 7 part 4 with After part 4, R rounds 10 to 12, Page clipboard step 4: 51 passed; group H2: 10 passed. Mode 5: Stage 7 part 4 with After part 4: 11 passed.
- Mutation proofs of the two new browser rows (a bar drawn in the footer band on page 2; 'Mark area (Z)'): both fail, mode 3.
- Docs done. README's 'What it does' was read against status.md: nothing missing.

## Independent check (beside the walkthrough)

- Fixed: the names-and-keys row matched a keyless name as a substring ('Watermarks' and 'Scales' passed); it now wants the whole word. Stale lines: status.md's 'Copy to document… can't be practised in the tour', documents.md's 'its intro ... say Folio is completely free' (only the cover box does now), testing.md's 'The tour's Edit step is followed literally'.
- Mutation proofs done on scratch copies: the unit tour rows, both new browser rows (modes 3 and 5 for the layout row), the first-visit, Organize step, R r12 (c) and text-behind rows.

## Deviations

Round 2 (the main session's decisions, helpers/v200_r2.md). The first fix round had told the reader to tick Also pages that already have text, because the OCR page has 20 or more characters of its own (`ocrOwnText`), so OCR skipped it and Straighten pages refused it. The tick is replaced: with it, real OCR would also read the page's heading and steps and lay copies over them (Find would list them twice). The scanned letter now has a page of its own (page 10, `scan:true`), the scan alone, so the OCR steps say "The next page", and the picture has a closing line about levelling again. 11 pages, `TOUR_PRACTICE.ocr` gone.

Seen in round 2: Straighten tilted pages first is on by default, so step 2 already levels the letter (toast 'Straightened 1 page; recognized 23 words.' in the test), and Straighten pages after it says 'This page is already straight'. The walkthrough found that step 4 and the letter's line 'Then try Straighten pages to level the scan.' both sent the reader to a tool with nothing left to do, so both changed: step 4 is 'Recognize or Straighten pages levels a crooked scan like this one.' (shorter than before, true on either path) and the letter says 'Recognizing also levels this crooked page.'

Declined in round 2: at 1400x900 the status line cuts Fill in's message before 'Go back to Forms' (the message's text is main's and the decisions file quotes it; only the hint that overwrote it was to change).

Left open (not the tour's text):

- With Also pages that already have text ticked, nothing filters recognized words against the page's own text (`ocrPage`, `ocrOwn`), so Find could count such words twice (app behaviour; the tour no longer sends the reader there). Not checked with real Tesseract.

- After the walkthrough's fixes: build.sh, node --check, the unit suite and the trimmed Stage 7 part 4 with After part 4 (modes 3 and 5: 11 passed each).

## Round 2, done

- R2-1 and R2-2. Unit 1355 passed. Trimmed Chromium run (Stage 7 part 4, After part 4, R r10 to r12, Page clipboard step 4, group H2) in mode 3 and mode 5: 58 passed each. Pages 9 to 11 rendered with pdfium and looked at.

## Round 2's suites (at 6f89809)

Unit 1355, server 64, deploy 117, browser mode 3 2452, mode 5 2451, Firefox 2394, WebKit 2153: no failures.

## Round 3 (the main session, from round 2's Opus review)

- The cover's `how` says to open each page's group in the rail first, since a tool's key works only while its group is open: 'Each page is about one group of tools: open the group in the rail on the left, then try the steps.'
- OCR step 4 is 'To only level a crooked scan like this one, use Straighten pages.' The review found 'Recognize or Straighten pages levels…' hard to parse.
- fillsign.js: an empty status line after the field models load takes the Sign hint, so an older message that ran out no longer keeps it away. A message set meanwhile (Fill in's) still stays.
- Tests: a browser row reads every page's text against TOUR_PAGES (the cover's list and page numbers, the practice words, the closing line). The OCR row wants 'Straightened 1 page; recognized N words', and the unit OCR row wants step 4's 'only level'. A Fill in row covers the message that runs out. page.py's `__fi` drops TOUR_ANNO_BOX, which no test uses.
- Docs: status.md's 11 pages, testing.md's pointers and tour bullet, decisions.md's 'Left the tour', notes/documents.md's practice boxes, files.md, extending.md's limits, and roadmap.md's README rule.

Round 3's checks: unit 1355; trimmed Stage 7 part 4 with After part 4, 15 passed in modes 3 and 5; mutation proofs (the old Sign guard, the closing line not drawn, the Straighten default off, the old step 4) each fail exactly their row. The main session's look at 21f0f0f (headless Chromium, 1400, 1920 and 2560 wide; the downloaded tour rendered with pdfium): all 11 pages fit; Fill in's message shows whole at 1920 and 2560.

## Round 3b (the re-check's two nits)

The Opus re-check of 21f0f0f (code and tests; text and docs) found no must-fix or should-fix, and two nits, both upheld:
- Fill in chosen again while its message still shows (Forms, then Fill in, within 2.4 s) let the Sign hint replace it: `was` held the same text. Fill in now clears the status line first (`status('')` in forms.js), with a browser row (twice42).
- notes/documents.md: only the tool pages have steps.
- Also: tt42 wants each page's title as an item of its own (the re-check noted that a short title such as 'Edit' is also found inside the page's steps).

## Next step

The full suites on round 3b's head (the run on 21f0f0f was stopped after unit 1355, server 64 and deploy 117, before the browser runs), a small Opus re-check of round 3b, then the release.
