# v1.7.0 Font matching by appearance (feat/font-match)

**Goal:** the user's design (docs/decisions.md, "Font matching"): render a few characters from the PDF, compare them pixel by pixel with each candidate font, rank the fonts by percent match averaged over the samples, and let the user choose among the top 5 or override. Claude's refinements, which the user can change (the roadmap's v1.7.0 section): the blur, the offset search and the width term in the score, up to 8 samples, the top match applied provisionally, and "Use for all text in this font". The roadmap's v1.7.0 section is the spec, as corrected by the decisions below.

**Base:** main at 1ea1604. Size L. **Runs beside** v1.7.2 (feat/edit-text-find, in .worktrees/feat-edit-text-find) and v1.6.1 (fix/checkpoint-2), which may merge into main while this lane works; the main session merges main in later. Both v1.7 lanes touch tour.js's Edit page, FOLIO_BUILD, smoke.js, tests/browser/page.py and tests/run_unit_tests.py: add your sections, fixtures, `__f` names and harness rows on lines of your own. Keep out of Find (redact.js), the text layer (viewer.js's PageView.text, streams.js's redactText) and export.js, which v1.7.2 changes.

**Plan review:** (filled in after the Opus plan review.)

## Decisions (the main session's; Claude's choices go into decisions.md as such)

- **F1 The font key.** A PDF font is known by its base name without the subset tag: `fmKey(name)`, PDF.js's font `name` with a leading `ABCDEF+` removed, so the subsets of one font (Chrome prints them so) share a match, and the key survives a document switch, reopening and copying pages (PDF.js's loadedName, `g_d0_f1`, doesn't). A font without a name gets no key and is never matched. An edit made from PDF text records the key of the font of the characters it replaced, `o.pfk` (set where adopt runs: the editRuns wrapper and keepLine); copying an object keeps it.
- **F2 Samples (`FontMatch.samples`).** A glyph is drawn the way PDF.js 3.11's CanvasGraphics.setFont draws it, without rendering the page: `ctx.font = \`${italic} ${bold} 64px ${typeface}\``, where typeface is `font.systemFontInfo?.css || \`"${font.loadedName}", ${font.fallbackName}\`` and bold and italic come from the font object's `black`, `bold` and `italic` (PDF.js sets those only for fonts it draws with a system font). The character drawn is `I.map.get(ch).f` when pfMake reads the font (PdfFonts.load), otherwise, for a font PDF.js draws with a system font (`missingFile`, or `systemFontInfo`), the character itself. Any other font gets no samples and so no match, and its edits keep today's fonts: Type3, a composite font with a CMap pfMake can't read, and a font whose FontFace isn't in `document.fonts` (as in the suite's `__folioPathFonts` mode). Turned lines (|ang| > 0.5), OCR text (font names starting `folio-ocr`), and right-to-left or shaping scripts (picShaped) are never sampled. This replaces the roadmap's recorder: each sample is one glyph alone in its tile, so no background, image or highlight can reach it, and its origin is the tile's (Claude's choice). The letters: up to 8 distinct "telling" characters, picked by a pure, unit-tested `fmPick(have, n)` in a fixed order of preference (letters whose shapes tell fonts apart, such as a g R e t k y M Q 2, then the others). They come from the characters the font has (I.map's keys) when pfMake reads it, otherwise from the text in that font on this page, then on the document's other pages whose text model is loaded (TextModel.peek). Each sample is a 96 × 96 coverage tile (alpha 0 to 1) at 64 px per em, with the origin 16 px from the left and the baseline 72 px from the top, plus its advance (I.map's w, else the font object's own widths when PDF.js gives them, else none).
- **F3 Candidates (`FontMatch.cands`).** Arimo, Tinos and Cousine (the Google Fonts stylesheet in head.html), Carlito and Caladea (the twins, Twin.get), each in four styles; and the user's fonts in the styles they really have (UserFonts.list's records), never Twin.get's nearest-style stand-ins. A candidate is drawn only after `document.fonts.load(spec, letters)` resolves with a face of its family; a load that rejects or resolves empty drops it, so with Google Fonts offline Arimo, Tinos and Cousine drop out instead of being measured in Arial (`document.fonts.check` can't tell: it is true for a family nobody defined). Candidate ids: `arimo`, `tinos` and `cousine` (o.font sans, serif, mono), `carlito` and `caladea` (o.tw), `u:<key>` (o.tw), each with bold and italic.
- **F4 Scoring** (a pure, unit-tested "Font matching" block in fontmatch.js). Both tiles are blurred slightly (a 3 × 3 box, or a Gaussian of about 1 px). The score is the weighted Jaccard (Σ min ÷ Σ max) at the best offset within ±2 px, worth 85%, plus 15% for the advances, 1 − |Σp − Σc| ÷ max(Σp, Σc), when the PDF font gives them (otherwise the Jaccard alone). It is averaged over the samples, and the worst sample breaks ties; a sample whose two tiles are both empty is left out. With more than 60 candidates, a coarse pass on 16 × 16 tiles picks the 30 to score in full. The percent is shown with a word, very close, close or similar, at thresholds chosen from the fixtures' scores and written into decisions.md. Bold and italic come from the scores, not the font's name.
- **F5 When it runs.** In the editRuns wrapper, after adopt, for each new edit with a key: when the session cache (`FontMatch.cache`, keyed `App.docId + '|' + key`) has the key's result, it is applied at once (F6). Otherwise one run per key starts, and the edit's id joins that key's waiting list. The run is in the background: started after the editor has opened, in slices of about 16 ms, after the render queue, never awaited by the edit. Results are not document state: a reopened document matches again at its first edit, with the same result. A document's entries go when it closes, and all of them on UserFonts.changed() (new candidates).
- **F6 Applying: one routine, `FontMatch.apply(p, o, m, how)`,** used for a fresh result, a cached one at the next edit, the adopt wrapper, a pick in the Closest match group and Use for all. It never touches an object with `o.fk`, a font the user picked by hand (FontPick.apply and setTextProp's font branch set `o.fk=1`), nor an object without `o.pfk`.
  - **how 'auto'** (a match nobody chose). An edit in a PDF font Folio uses (o.pf) keeps it ("Detected in the PDF" stays first). The match only becomes the family that fills in the characters the subset lacks: `o.tw` for a twin or user font, otherwise `o.font`. Its bold and italic stay as adopt and keepLine set them, so the PDF's own glyphs draw as before. PdfFonts.face and PdfFonts.twinOf prefer `o.tw` to the PDF font's own twin (I.tw) when the edit has one; today an edit never holds both pf and tw.
  - An edit in a font Folio can't use gets the whole match: o.font or o.tw, bold and italic. Once per key and document, a toast says "Closest font: Carlito Bold, 94%." with the action "Top 5…", which opens More fonts… on that edit at the Closest match group.
  - **how 'pick'** (the Closest match group, Use for all, and later edits through App.fontMap). The whole match, as FontPick.apply does for its other rows: o.pf moves to o.pf0, so the "This PDF" row puts it back. It sets no o.fk and leaves the recent fonts list alone.
  - **Afterwards:**
    1. If `o.inl` was valid (`o.inl===inlKey(o)`), it recomputes o.inl and o.inlS.
    2. It runs fitText(o).
    3. If the edit is open in TextEdit, it refreshes the session's starting style: `S.style0=styleKey(o)`, and `S.fk0=fontKey(o)` when S.fk0 is set; S.fontSet is unchanged. Then TextEdit.style().
    4. It runs objsChanged(p).
  - **Undo.** A match applied while its edit's editor is open belongs to the edit's 'Edit text' step. A result arriving after the editor closed gets a step of its own, `History.push('Closest font')`, only when all three hold:
    - the object is still on a page in App.pages (found by id);
    - no editor is open (if one is, the result waits until it closes);
    - the redo list is empty.
    Otherwise it is only cached, for the next edit in that font.
  - **keepLine.** Its width test measures the new middle in the font the match will give it, through a hook keepLine calls when it exists (`typeof FontMatch!=='undefined'`). The adopt wrapper re-applies the match, whole, after keepLine's adopt. A late match can change the middle's width by more than keepLine's tolerance (max(0.5, 0.15 × size)) on an edit whose ends were kept. Then the whole line goes back into the edit (as unkeepAt does), and the match is applied.
- **F7 Choosing.** For a single edit with a key, FontPick's dialog gets a "Closest match" group at the top. It is hidden for the watermark's callback and for objects without o.pfk.
  - It has five rows. Each shows a family and style ("Carlito Bold"), its percent and word, and a preview of the edit's text in that face. Previews load the face first, so bold and italic aren't synthesized.
  - While the run is pending, a "Finding the closest fonts…" row stands in until it ends.
  - A click applies 'pick' to the edit and sets `App.fontMap[key]={c,b,i}`.
  - The group's switch "Use for all text in this font" is off by default. When on, the click also applies to every other edit with that key and no o.fk, all in one undo step, "Change font".
  - Search, favourites and recent use don't apply to the group.
- **F8 `App.fontMap`.** Per document, it maps a key to the user's Closest match choice. It goes into the History snapshots (wrap snap and restore as watermark.js does for App.wm) and DOC_KEYS, and resets to {} on 'reset' with a new document; the library and backups keep it through those. The adopt wrapper applies an App.fontMap choice ('pick') before any automatic match. A choice whose user font was removed is ignored.
- **F9 Test fonts: no downloads.**
  - Fonts tests/.cache/fonts already has: Carlito Regular, DejaVu Sans and Latin Modern Roman (lmroman10-regular.otf, a CFF serif). Latin Modern Roman replaces the roadmap's DejaVu Serif, which isn't fetched.
  - Carlito Bold and Caladea, decoded from src/twins.js's TWIN_DATA.
  - This machine's Windows fonts in C:/Windows/Fonts: arial.ttf, arialbd.ttf, calibri.ttf, cambriab.ttf (cambria.ttc is a collection) and times.ttf. reportlab embeds them into fixtures that are never committed. A row whose Windows font is missing fails and says so: the suite runs here.
  - Rows that expect Arimo, Tinos or Cousine depend on Google Fonts loading, as other rows already do.

## Checklist

Group 1, foundations (nothing a user sees):
- [ ] 1a src/fontmatch.js at the end of build.sh's ORDER (and docs/files.md). Its pure block "Font matching" holds fmKey, fmPick, fmBlur, fmJaccard (with the offset), fmScore, fmRank (top N, ties by the worst sample), fmCoarse and fmWord, registered in build_harness. Unit rows on synthetic bitmaps:
  - identity is 100%;
  - a 1 or 2 px shift is found by the offset search;
  - a thickened copy scores below the original;
  - empty tiles;
  - the blur;
  - the coarse pass keeps the best;
  - ties;
  - the picker's order and limit;
  - fmKey on subset tags.
- [ ] 1b Fixtures in tests/browser/page.py (F9), one PDF per font. Each has a long line, a short heading, the same line over an image and a highlight, and a line in two fonts. Also:
  - a bold font named Regular (arialbd.ttf embedded under a regular name);
  - lines in non-embedded Helvetica, Times-Roman and Courier;
  - a page printed by Chromium with a web font, as smoke.js's NB20 prints one.

Group 2, matching:
- [ ] 2a FontMatch.samples (F2), FontMatch.cands (F3) and FontMatch.run (F5: background, time slices, the cache, the waiting lists), exposed to the tests through page.py's `__f`.
- [ ] 2b Browser rows:
  - **Each fixture's top match:**
    - Carlito → Carlito;
    - Arial → Arimo, and Arial Bold → Arimo Bold;
    - Calibri → Carlito;
    - Cambria Bold → Caladea Bold;
    - Times New Roman → Tinos;
    - non-embedded Helvetica, Times and Courier → Arimo, Tinos and Cousine;
    - the Chromium page → its font;
    - the bold font named Regular → a bold face;
    - DejaVu Sans → a sans;
    - Latin Modern → a serif.
  - The heading is still matched.
  - The line over an image and a highlight matches as the plain one.
  - Both sampling routes, and the letters sampled.
  - A candidate whose load resolves empty is dropped (a stub).
  - A run's time, recorded in testing.md.

Group 3, applying:
- [ ] 3a FontMatch.apply (F6); o.fk in FontPick.apply and setTextProp; o.pfk; the adopt wrapper; keepLine's hook and the late path; PdfFonts.face and twinOf preferring o.tw; the toast; App.fontMap (F8).
- [ ] 3b Browser rows:
  - **Applying:**
    - a provisional match applied while the editor is open (the editor's font on screen), and its undo;
    - the cached match at the second edit, for a standard face and a bold one;
    - an edit in the middle of a line while a match is pending: keepLine still ran, and the ends stay the PDF's glyphs;
    - an edit opened and closed unchanged while a match arrives leaves nothing: no object, cover or undo entry.
  - **Late results and hand picks:**
    - a late result (editor closed) gets its own 'Closest font' step, and none while the redo list isn't empty;
    - a hand-picked font is never overridden.
  - **The PDF's own font:**
    - an edit in a font Folio uses keeps it (the saved file's own-font runs), and its missing characters use the match (saved twin runs);
    - the saved edit is still inside its line's text operation after a match (check_pdf.py).
  - **Keeping it:**
    - the choice is kept across a document switch and reopening from the library;
    - the font menu names the match.

Group 4, choosing and landing:
- [ ] 4a The Closest match group (F7) and Use for all.
- [ ] 4b Browser rows:
  - five rows with percents and previews;
  - a click sets family, style and App.fontMap;
  - Use for all updates the other edits in one undo step and skips o.fk;
  - later edits in that font use the choice;
  - screenshots of the dialog, at 1500 and 2560 px, light and dark.
- [ ] 4c Tour: TOUR_PAGES' Edit page says that Folio matches the font, and where Top 5 is; WinAnsi only (its unit row).
- [ ] 4d Docs:
  - decisions.md: Claude's choices F1 to F9;
  - status.md: Edit text matching, Fonts for edits;
  - text-and-fonts.md: a section on matching;
  - model.md: o.pfk, o.fk, App.fontMap;
  - extending.md, files.md;
  - testing.md: the fixtures, the Windows fonts, the run's time;
  - README.md: What it does.

Suites: unit, server and browser part runs while working; the full browser suite at the end of the lane. No new key, so the shortcut sheet is unchanged.

## Next step
The Opus plan review (main session), then the lane.

## Gotchas
- adopt runs after TextEdit.start (the editRuns wrapper in streams.js), so `S.style0` and `S.orig` never include pf or tw. styleKey ignores pf and tw, and fontKey ignores o.font, bold and italic.
- History.restore parses the pages again: never hold `o` or `p` across an await; hold ids.
- `PdfFonts.cache` is keyed `src|loadedName` and cleared on 'reset', which a document switch fires.
- Arimo, Tinos and Cousine are screen faces only: an edit in them is saved in Helvetica, Times or Courier (not embedded), as every standard-family text is today.
