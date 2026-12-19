# v1.7.0 Font matching by appearance (feat/font-match)

**Goal:** the user's design (docs/decisions.md, "Font matching"): render a few characters from the PDF, compare them pixel by pixel with each candidate font, rank the fonts by percent match averaged over the samples, and let the user choose among the top 5 or override. Claude's refinements, which the user can change (the roadmap's v1.7.0 section): the blur, the offset search and the width term in the score, up to 8 samples, the top match applied provisionally, and "Use for all text in this font". The roadmap's v1.7.0 section is the spec, as corrected by the decisions below.

**Base:** main at 1ea1604. Size L.

**Runs beside:**
- v1.7.2 (feat/edit-text-find, in .worktrees/feat-edit-text-find);
- v1.6.1 (fix/checkpoint-2), which may merge into main while this lane works. The main session merges main in later.

**Shared files.** Both v1.7 lanes touch tour.js's Edit page, FOLIO_BUILD, smoke.js, tests/browser/page.py and tests/run_unit_tests.py. Add your sections, fixtures, `__f` names and harness rows on lines of your own.

**Hands off.** Keep out of these, which v1.7.2 changes:
- Find (redact.js);
- the text layer (viewer.js's PageView.text, streams.js's redactText);
- comments.js's quadsOf, segsBetween and markRange;
- export.js.

**v1.7.2's two small changes beside your code.** Don't rewrite those lines:
- the field `ci` in keepLine's `Object.assign(pt,{…})` of the cover;
- an offset field on lineChars' entries.

**Plan review:** an Opus review in three lenses (samples and scoring, applying, choosing) gave 45 findings. A Sonnet skeptic upheld 42 of them; they are folded in below. The reviewer measured in Chromium on the real PDF.js 3.11:
- F2's drawing reproduces PDF.js's (setFont builds ctx.font the same way in 3.11 and 5.7);
- the expected candidate ranks first for Arial, Arial Bold, Calibri, Cambria Bold and Carlito, by 0.1 to 0.13;
- a 20-candidate run is about 0.1 s of work.

Follow the decisions exactly. If the code contradicts the note, write it in Gotchas, keep the item open and say so; don't improvise around it.

## Decisions (the main session's; Claude's choices go into decisions.md as such)

- **F1 The font key.** A PDF font is known by its base name without the subset tag: `fmKey(name)`, PDF.js's font `name` with a leading `ABCDEF+` removed. The subsets of one font (Chrome prints them so) then share a match, and the key survives a document switch, reopening and copying pages (PDF.js's loadedName, `g_d0_f1`, doesn't). A font without a name gets no key and is never matched; recognized text (font `folio-ocr`) has no PDF.js font and so no key.
  - **`o.pfk`** is the key of the font of the characters an edit replaced, set where adopt runs (F5).
  - **Copies.** Copying within a document and duplicating pages keep it. Pasting into another document drops it: objects.js's clipIn deletes `pfk` next to `pf`.
- **F2 Samples (`FontMatch.samples`).** A glyph is drawn the way PDF.js's CanvasGraphics.setFont draws it, without rendering the page: `ctx.font = \`${italic} ${bold} 64px ${typeface}\``. Here:
  - typeface is `font.systemFontInfo?.css || \`"${font.loadedName}", ${font.fallbackName}\``;
  - bold and italic come from the font object's `black`, `bold` and `italic`, which PDF.js sets only for fonts it draws with a system font.
  - **Which fonts.** The face PDF.js draws with is the family `font.systemFontInfo ? font.systemFontInfo.loadedName : font.loadedName`. A font is sampled only when a face of that family in `document.fonts` has status 'loaded'. Otherwise, and for these, there are no samples and so no match, and the edit keeps today's fonts:
    - Type3;
    - a composite font with a CMap pfMake can't read;
    - a `missingFile` font without systemFontInfo, which would be measured in the browser's generic sans-serif and always come out Sans;
    - fonts in the suite's `__folioPathFonts` mode.
  - **The character drawn.** When pfMake reads the font (PdfFonts.load), it is `I.map.get(ch).f`. For a font PDF.js draws with a system font (systemFontInfo), it is the character itself.
  - **The letters.** Up to 8 distinct "telling" characters, picked by a pure, unit-tested `fmPick(have, n)` in a fixed order of preference: letters whose shapes tell fonts apart, such as a g R e t k y M Q 2, then the others. picShaped letters are never picked.
    - Where pfMake reads the font, the letters come from the characters it has (I.map's keys).
    - Otherwise they come from the text in that font on this page, then on the document's other pages whose text model is loaded (TextModel.peek).
  - **Upright tiles.** Each glyph is drawn upright in its own tile, so turned lines are sampled like any other.
  - **The tile.** Each sample is a 96 × 96 coverage tile (alpha 0 to 1) at 64 px per em, with the origin 16 px from the left and the baseline 72 px from the top.
  - **The advance:**
    - I.map's w where pfMake reads the font;
    - for a system-font face, `font.widths[code] ?? font.defaultWidth`, with the code found by inverting `font.toUnicode` (Courier has empty widths and defaultWidth 600);
    - 0 counts as none.
  - **No ink, no sample.** A sample whose PDF tile has (nearly) no ink is dropped, as with a glyphless OCR font's empty outlines. With no samples left, there is no result.
  - **Drawn at the start.** All of a run's PDF tiles are drawn synchronously when it starts, before any await or slice. Closing a document destroys its PDF, and PDF.js then removes its FontFaces from document.fonts.
  - **Claude's choice.** This replaces the roadmap's recorder: each sample is one glyph alone in its tile, so no background, image or highlight can reach it, and its origin is the tile's.
  - **A known gap** (status.md): bold faked with text render mode 2 and italic faked with a skewed matrix aren't in the samples, so such text matches as regular.
- **F3 Candidates (`FontMatch.cands`).**
  - **Which:** Arimo, Tinos and Cousine (the Google Fonts stylesheet in head.html), Carlito and Caladea (the twins, Twin.get), each in four styles, plus the user's fonts in the styles they really have (UserFonts.list's records), never Twin.get's nearest-style stand-ins.
  - **Loading.** A candidate is drawn only after `document.fonts.load(spec, letters)` resolves with a face of its family. A load that rejects or resolves empty drops it, so with Google Fonts offline Arimo, Tinos and Cousine drop out instead of being measured in Arial (`document.fonts.check` can't tell: it is true for a family nobody defined).
  - **Coverage.** For each sample letter, each candidate's coverage is checked:
    - twins and user fonts through `Twin.get(...).t.map`;
    - Google families by comparing measureText against a sentinel fallback face.
    A candidate that lacks a letter scores 0 on that sample; it is never drawn in the browser's fallback. The twins have no Greek or Cyrillic.
  - **Ids:** `arimo`, `tinos` and `cousine` (o.font sans, serif, mono), `carlito` and `caladea` (o.tw), `u:<key>` (o.tw), each with bold and italic.
  - **Names** (Claude's choice, recorded in decisions.md). Every name the user sees calls them as Folio's menus do: Sans, Serif and Mono for the standard families (with their existing notes, such as "Helvetica in saved files"), Carlito and Caladea, a user font by its family. Each is followed by its style: "Sans Bold", "Carlito Italic". The toast, the Closest match group, the menu and the tests all use these names.
- **F4 Scoring** (a pure, unit-tested "Font matching" block in fontmatch.js).
  - **Blur.** Both tiles are blurred slightly: a 3 × 3 box, or a Gaussian of about 1 px.
  - **The score per sample** is the weighted Jaccard (Σ min ÷ Σ max) at the best offset within ±2 px, worth 85%. Limiting each offset's loop to the union of the two tiles' ink boxes is a cheap speed-up.
  - **The width term,** worth 15%, is 1 − |Σp − Σc| ÷ max(Σp, Σc) over the advances, when the PDF font gives them. Otherwise the Jaccard counts alone.
  - **Averaging.** The scores are averaged over the samples, and the worst sample breaks ties.
  - **The coarse pass.** With more than 60 candidates, a pass on 16 × 16 tiles picks the 30 to score in full. Keep `fmCoarse` pure: v1.7.1 needs it.
  - **Thresholds.** The percent is shown with a word: very close, close or similar. Set the thresholds from the fixtures' measured scores, not round numbers, and record them in decisions.md. The review measured right matches at about 0.84 to 0.95 (even the same font scores about 0.945 against its unhinted twin) and the best wrong one at about 0.71 to 0.75.
  - **A floor** below the "similar" threshold: under it, 'auto' applies nothing, while the Closest match group still lists the rows. A symbol or script font would otherwise get a meaningless "Closest font: X, 41%".
  - **Style.** Bold and italic come from the scores, not the font's name.
- **F5 When it runs: one hook, a wrapper of `PdfFonts.adopt`.** adopt runs after TextEdit.start for every new edit (the editRuns wrapper in streams.js), and again in keepLine for the narrowed edit. The wrapper, after the original adopt, does in order:
  1. Set `o.pfk` from the font (keep the previous one when `ln` is missing: keepLine can pass undefined).
  2. If App.fontMap has the key, apply that choice ('pick', F6) and stop. No run is queued and no 'auto' is applied for that edit.
  3. Otherwise, if the session cache has the key's result, apply it ('auto').
  4. Otherwise queue the edit on the key's run, starting one if none is pending. The start is deferred until the editor has shown; the queuing isn't. The editRuns wrapper then needs no change.
  - **A run's identity.** It captures `App.docId` and the cache's generation when it starts, and is keyed `docId|key`. Its waiting list holds `[docId, id]` pairs.
  - **How it runs.** It works in slices of about 16 ms after the render queue, and is never awaited by the edit.
  - **When it ends.** If its document is no longer open, or the generation changed (UserFonts.changed bumps it and clears the cache), the result is dropped. If its document is open but no longer active, the result is cached and the waiting list dropped.
  - **The cache** (`FontMatch.cache`, `docId|key`) is session state, not document state. A reopened document matches again at its first edit, with the same result. Entries of documents that are no longer open are pruned when a run starts: neither App.docId nor `Docs.has(docId)`.
  - **For the tests**, exposed through page.py's `__f`:
    - `FontMatch.hold` keeps results until `FontMatch.release()`;
    - `FontMatch.wait(key)` resolves when that key's run ends;
    - `window.__folioNoMatch`, read when a run would start, stops matching altogether. The suite sets it by default for the sections written before v1.7.0 (about 14 rows check fonts, Helvetica or undo counts on PDF edits); the new sections clear it. testing.md says so.
- **F6 Applying: one routine, `FontMatch.apply(p, o, m, how)`,** for every source:
  - a cached result applied by the adopt wrapper;
  - a fresh result while the editor is open;
  - a late result;
  - an App.fontMap choice;
  - a click in the Closest match group;
  - Use for all.
  - **Flags.**
    - `o.fk=1`: the user set this edit's font or style by hand. Set by FontPick.apply (every row outside the Closest match group, 'This PDF' included), setTextProp's font branch, and setTextProp's bold and italic branch.
    - `o.fm=1`: the edit's font came from a Closest match pick, Use for all or an App.fontMap choice.
    - Copying keeps both.
  - **how 'auto'** (a match nobody chose) never touches:
    - an object with `o.fk`, `o.fm` or `o.locked`;
    - an object without `o.pfk`;
    - an edit with a name-based twin: `I.tw` (the PDF font's own twin, PdfFonts.load), or an `o.tw` that adopt set by name (twinFor finds the user's own font of that family first, then Carlito for Calibri and Caladea for Cambria). Those are real full fonts of that family (decisions.md, "Fonts"); the match is then only offered in the Closest match group.
    - Otherwise, in one of two ways:
      - **An edit in a PDF font Folio uses** (o.pf) keeps it, so "Detected in the PDF" stays first. The match becomes the face that fills in the characters the subset lacks: `o.tw` for a twin or user font, otherwise `o.font`, with bold and italic from the match, which pick the fill-in's face. PdfFonts.face and PdfFonts.twinOf prefer `o.tw` to I.tw (I.tw is null here). The `.tx` element and the editor's textarea of an object drawn in a PDF font (PdfFonts.use(o)) get `font-synthesis:none`. PDF.js registers its FontFaces with normal weight and style, so o.bold and o.italic never faux-bold or slant the PDF's own glyphs. This also ends today's mismatch, where an embedded "Arial-BoldMT" edit is faux-bolded on screen but not in the saved file.
      - **An edit in a font Folio can't use** gets the whole match (provisional): o.font or o.tw, bold and italic.
    - **An open editor.** 'auto' applies to it only while the session hasn't been restyled: `!S.fontSet && styleKey(o)===S.style0`. Otherwise the result is only cached.
  - **how 'pick'** (a group click, Use for all, an App.fontMap choice) applies the whole match, as FontPick.apply does for its other rows: o.pf moves to o.pf0, so the "This PDF" row puts it back. It sets `o.fm`, clears `o.fk`, and leaves the recent fonts list alone.
    - A group click always applies to its own edit, even one with `o.fk` (it is a hand choice).
    - Use for all skips the other edits with `o.fk` or `o.locked`.
  - **Afterwards:**
    1. **The baseline stays.** Record the edit's baseline point, turned with o.rot, before the change. Run fitText(o). Then set o.y (and o.x for a turned edit) so `baselineOf(o,0)` lands on that point again, on screen and in the saved file. fitText alone keeps the box's corner, and a new family's ascent and descent would move the text up to about 0.08 em off its line.
    2. If `o.inl` was valid (`o.inl===inlKey(o)`), recompute o.inl, o.inlS and o.inlA.
    3. **An open editor.** Only automatic applications ('auto', and an App.fontMap choice in the adopt wrapper) refresh the session's starting style, `S.style0=styleKey(o)`. A 'pick' inside a session does what FontPick.apply does: `S.fk0??=fontKey(o)` before the change, then `S.fontSet=true`. The pick, Use for all and App.fontMap then survive closing the editor unchanged; the session's revert would otherwise take them back, the bug smoke row AC2 (around line 4087) guards against. keepLine and the inline route treat the session as restyled, as decisions.md says for a font change in a session.
    4. Run TextEdit.style() if the editor is open, then objsChanged(p).
    5. If the edit is open or selected, rebuild the bar and the panel: `Overlay.barKey='';Overlay.update();Inspector.render()`.
  - **Two hand paths** that would lose the match:
    - setTextProp's bold and italic branch keeps `o.tw||PdfFonts.of(o)?.tw`;
    - FontPick.apply's 'pdf' row keeps the match's o.tw when the PDF font has no I.tw.
  - **Undo.** A match applied while its edit's editor is open belongs to the edit's 'Edit text' step (a pick there too). A result for an edit whose editor has closed is a late result:
    - It is deferred to a later task, never applied inside TextEdit.done or History.step.
    - It is applied, with a step of its own, `History.push('Closest font')`, only when the app is idle: `!TextEdit.on && !Mode.cur && !Drag.cur && !Dialog.stack.length && !History.redo.length`, and not busy. It is retried on done, 'restore', 'doc' and a short timer.
    - Only if the edit is still on a page in App.pages (found by id) and unchanged since its editor closed: its styleKey, x and y as recorded when the waiting edit's session ended.
    - Otherwise it is only cached, for the next edit in that font.
  - **keepLine.** Its width test measures the new middle in the font the match will give it, through a hook keepLine calls when it exists (`typeof FontMatch!=='undefined'`). The adopt wrapper re-applies the match after keepLine's adopt. A late result that would change a kept middle's width by more than keepLine's tolerance (max(0.5, 0.15 × size)) isn't applied; it is only cached, and the Closest match group still offers it.
  - **The toast.** When 'auto' gives a whole match to an edit the user keeps (at its editor's close, or when a late result is applied), a toast shows, once per key and document: "Closest font: Carlito Bold, 94%.", with the action "Top 5…" and a life of about 8 s.
    - The toast holds the document's, page's and object's ids, and resolves them when clicked.
    - If that edit is open, the dialog opens on it. If another edit is open, TextEdit.done() runs first. If the edit is gone, nothing happens.
- **F7 Choosing.** FontPick's dialog gets a "Closest match" group at the top, for a single edit with a key whose font can be sampled (FontMatch.samples decides up front). It is hidden for the watermark's callback and for other objects.
  - **Rows.** Five, one per face (family and style, named as F3 says): its percent and word, and a preview in that face of the text of the cover's line, read from TextModel by the patch's line keys. The preview falls back to o.text, then to the sampled letters, and is cut with a CSS ellipsis (after keepLine, o.text may be a single letter). Previews load the face first, so bold and italic aren't synthesized.
  - **States.** If the key has no result and nothing pending (a reopened, copied or undone edit), opening the dialog starts a run. While it runs, a "Finding the closest fonts…" row stands in. "No close match found" shows for a run that ends empty or fails. The run redraws the open dialog through a listener that goes when the dialog closes.
  - **A click** applies 'pick' to the edit and sets `App.fontMap[key]={c,b,i}`.
  - **The switch** "Use for all text in this font" is off by default and kept across the dialog's redraws. When on, the click also applies to the other edits with that key (F6's guards). Outside an editor, all of it is one undo step, "Change font"; inside one, it belongs to the 'Edit text' step (F6, step 3).
  - **Not the group's:** search, favourites and recent use.
- **F8 `App.fontMap`.** Per document, it maps a key to the user's Closest match choice.
  - It goes into the History snapshots (wrap snap and restore as watermark.js does for App.wm) and DOC_KEYS, and resets to {} on 'reset' with a new document. The library and backups keep it through those.
  - The adopt wrapper applies a choice before anything else (F5, step 2).
  - A choice whose user font was removed is ignored.
- **F9 Fixtures and test fonts: no downloads.**
  - **Fonts tests/.cache/fonts already has:**
    - Carlito Regular and DejaVu Sans, embedded with reportlab;
    - Latin Modern Roman (lmroman10-regular.otf, a CFF serif). reportlab can't embed CFF outlines, and Chromium prints a CFF web font as an unnamed Type3, so page.py builds this one with pikepdf: a simple font with /FontFile3 /Subtype /OpenType holding the .otf, WinAnsiEncoding, and /Widths from its hmtx (fontTools). Check that PDF.js names it and pfMake reads it. Latin Modern replaces the roadmap's DejaVu Serif, which isn't fetched.
  - **Carlito Bold and Caladea,** decoded from src/twins.js's TWIN_DATA.
  - **This machine's Windows fonts** in C:/Windows/Fonts: arial.ttf, arialbd.ttf, calibri.ttf, cambriab.ttf (cambria.ttc is a collection) and times.ttf. reportlab embeds them into fixtures that are never committed. A row whose Windows font is missing fails and says so: the suite runs here.
  - **The bold font named Regular.** arialbd.ttf, renamed with fontTools first: name IDs 1, 2, 4 and 6 to Arial, Regular, Arial and ArialMT; the bold bits of OS/2 fsSelection and head.macStyle cleared; usWeightClass 400. reportlab takes the BaseFont from the PostScript name, so without the rename the PDF would still say Arial-BoldMT. The row asserts the BaseFont.
  - **The page printed by Chromium** is made in smoke.js beside the new rows, as NB20's is (page.py runs before the browser), with a TrueType face that is a candidate (Carlito or a decoded twin). It sits inside the suite's CHROMIUM guard.
  - **Google Fonts gate.** Rows that expect Sans, Serif or Mono (Arimo, Tinos, Cousine) are gated: if `document.fonts.load('16px Arimo','a')` (and Tinos, Cousine) resolves empty, they are skipped with one 'skipped:' entry, as the suite's font gates do. No row depends on Google Fonts today. The twin and user-font rows always run.
  - **Measure first.** Before writing 2b's expectations, measure in the page with the real faces:
    - DejaVu Sans against Cousine (its advances favour Mono);
    - Courier New (PDF.js's system face for Courier) against Cousine.
    "A sans" means Sans or Carlito.

## Checklist

Group 1, foundations (nothing a user sees):
- [x] 1a src/fontmatch.js at the end of build.sh's ORDER (and docs/files.md). Its pure block "Font matching" holds fmKey, fmPick, fmBlur, fmJaccard (with the offset), fmScore (the coverage zero, the floor), fmRank (top N, ties by the worst sample), fmCoarse and fmWord, registered in build_harness. Unit rows on synthetic bitmaps:
  - identity;
  - a 1 or 2 px shift found by the offset search;
  - a thickened copy scoring below the original;
  - an empty PDF tile dropped;
  - a candidate lacking a letter scoring 0 there;
  - the blur;
  - the coarse pass keeping the best;
  - ties;
  - the floor;
  - the picker's order and limit;
  - fmKey on subset tags.
- [x] 1b Fixtures in tests/browser/page.py (F9), one PDF per font, each with a long line, a short heading and a line in two fonts. Also:
  - the bold font named Regular;
  - Latin Modern through pikepdf;
  - lines in non-embedded Helvetica, Times-Roman and Courier;
  - a Greek or Cyrillic line in a font a twin lacks.

Group 2, matching:
- [x] 2a FontMatch.samples (F2), FontMatch.cands (F3), the runs and the cache (F5: the adopt wrapper's queue, slices, docId and generation, pruning), and the test hooks (hold, release, wait, `__folioNoMatch`), exposed through page.py's `__f`.
- [x] 2b Browser rows, after the measurements F9 asks for:
  - **Each fixture's top match:**
    - Carlito → Carlito;
    - Arial → Sans, and Arial Bold → Sans Bold;
    - Calibri → Carlito;
    - Cambria Bold → Caladea Bold;
    - Times New Roman → Serif;
    - non-embedded Helvetica, Times and Courier → Sans, Serif and Mono, or what the measurement shows;
    - the Chromium page → its font;
    - the bold font named Regular → a bold face;
    - DejaVu Sans → a sans;
    - Latin Modern → Serif or Caladea.
  - The heading is still matched.
  - The Greek line doesn't make a twin win through the fallback.
  - Both sampling routes, the letters sampled, and Courier's width term.
  - A candidate whose load resolves empty is dropped (a stub).
  - A run's time, recorded in testing.md.

Group 3, applying:
- [x] 3a FontMatch.apply (F6) with the flags (`o.fk` in FontPick.apply and both setTextProp branches; `o.fm`); `o.pfk` and clipIn's delete; the adopt wrapper (F5); keepLine's hook; the late path; PdfFonts.face and twinOf preferring o.tw; `font-synthesis:none` on PDF-font objects; the two hand paths; the toast; App.fontMap (F8).
- [x] 3b Browser rows, each using `FontMatch.hold`/`release`/`wait` so it fails without its change:
  - **Applying:**
    - a provisional match applied while the editor is open (the editor's font on screen, and the menu's name read while it is open), and its undo;
    - the cached match at the second edit, for a standard face and a bold one;
    - the baseline after a match that changes the family equals the line's within 0.05 pt;
    - an edit in the middle of a line while a match is pending: keepLine still ran, and the ends stay the PDF's glyphs;
    - the line in two fonts: the narrowed edit gets the second font's match;
    - an edit opened and closed unchanged while a match arrives leaves nothing: no object, cover or undo entry.
  - **Restyles and picks inside an open editor:**
    - an in-session Bold, then a held result released: not applied, and the Bold stays;
    - a Closest match pick during a session, closed without typing: the pick, App.fontMap and the Use for all changes stay, and `!o.inl` (like AC2).
  - **Late results:**
    - a late result (editor closed) gets its own 'Closest font' step;
    - none while the redo list isn't empty;
    - a held result released during a redo with the editor open leaves redo working;
    - one released during a drag waits until the drag ends.
  - **Hand choices:** a hand-picked font and a hand Italic are never overridden.
  - **The user's own font:** with a user font of the PDF font's family added, an edit keeps it after the match arrives.
  - **The PDF's own font:**
    - an edit in a font Folio uses keeps it (the saved file's own-font runs), and its missing characters use the match (saved twin runs);
    - the bold-named-Regular fixture's missing character is drawn and saved in a bold face;
    - the saved edit is still inside its line's text operation after a match (check_pdf.py).
  - **Keeping it:** the choice is kept across a document switch and reopening from the library.

Group 4, choosing and landing:
- [x] 4a The Closest match group (F7) and Use for all.
- [x] 4b Browser rows:
  - **The group:**
    - five rows with percents and previews;
    - the preview is longer than o.text after a keepLine edit;
    - a click sets family, style and App.fontMap;
    - Use for all updates the other edits in one undo step and skips `o.fk`;
    - later edits in that font use the choice.
  - **Its states:**
    - the group on a reopened document fills in;
    - an edit in a Type3 font, or a recognized line, has no group.
  - **The toast:** Top 5… clicked after the editor has closed, and after Ctrl+Z.
  - **Screenshots** of the dialog at 1500 and 2560 px, light and dark.
- [x] 4c Tour: a step on TOUR_PAGES' Edit page, on a line of its own (v1.7.2 edits the same array), worded around the lasting route. For example: "Folio matches the line's font; to see the five closest, choose More fonts... in the Font menu while editing." The tour's line is in non-embedded Helvetica, so its match is Sans and nothing visibly changes. WinAnsi only; a unit row checks /More fonts/ and /closest/.
- [x] 4d Docs:
  - decisions.md: Claude's choices F1 to F9, the thresholds, the names, the floor, `font-synthesis:none`;
  - status.md: Edit text matching, Fonts for edits, the faked bold and italic gap;
  - text-and-fonts.md: a section on matching;
  - model.md: o.pfk, o.fk, o.fm, App.fontMap;
  - extending.md, files.md;
  - testing.md: the fixtures, the Windows fonts, the Google Fonts gate, `__folioNoMatch`, the hold, the run's time;
  - README.md: move "Font matching by appearance…" from "Coming in version 2.0" to "What it does".

Suites: unit, server and browser part runs while working; the full browser suite at the end of the lane. No new key, so the shortcut sheet is unchanged.

## Done
- Review round, group A (R1 to R3). fontmatch.js: pure `fmRange`/`fmInRange` (unit rows); `gHas(x,ch)` per candidate (face of that weight and style whose unicodeRange has the code point, then the width test in x.spec; null and not stored while the face isn't loaded; ctile doesn't cache that); `FontMatch.loadMs`, cands() marks `partial` on a timeout (not on a failed or empty load), finish() neither caches nor delivers a partial result (rows still reach the group via run.done); reset() restarts pending runs (startRun takes I) with their waiting list, seen/state/lookup ignore a run of an older gen; go()'s catch deletes only its own run. fonts.js: the group asks FontMatch.state again (up to 3 times) when run.done gives null. smoke.js (font matching section): the existing "finished before the candidates changed" row now expects the restarted run (runs 1); new rows for the restart and the group, the timed-out partial result (and a rejected load cached), coverage of Han, Kana, Hangul and the arrow, and a CJK-only sample scoring 0. All six fail on the old code (checked with the old fontmatch.js and fonts.js). text-and-fonts.md: candidates paragraph. Browser part 2 ran green apart from the two rows' own mistakes, fixed; the font section alone (cut file) 100 passed.
- Step 4 (4a to 4d). fonts.js: FontPick.open draws the Closest match group (fmBox) above the list for one edit (not for a callback `from`): rows with percent and word, previews (the cover's line via FontMatch.previewText, face loaded before use), Use for all switch, a click calls FontMatch.pick. fontmatch.js: canSample (samples uses it), startRun (seen uses it), state(o,p) (result / run / null; async lookup of the font by key on the page for reopened edits), css, isCur, previewText, pick. CSS .fp-fm etc. before the marker. Choices: the group closes the dialog on a click; a result with n=0 (not sampleable) hides the group; 'No close match found' for a run that ends with no rows. Tour: a step 'Folio matches the font... More fonts…' on the Edit page, line of its own, unit row. smoke.js section 'The Closest match group' (12 checks, before 'Golden content streams'; screenshots font-match-group-*). Docs: decisions (Claude's choices), status, text-and-fonts, model, extending, files, testing, README.
- Step 3 (3a, 3b). fontmatch.js: `FontMatch.apply(p,o,m,how)` (how 'auto'|'pick'|'map'; mutate/canAuto/baseline fix/inl/S.style0/fontSet), `autoApply`, `choose` (App.fontMap), `deliver`, `arrived`, late path (`pend`, `sig`, `lateRun`, idle test, kept-middle width guard via `o.kl` set by keepLine), the toast (`toastFor`, `top` opens FontPick.open([o],p,'toast')), `keepSt` (keepLine's hook), TextEdit.done wrapper (`ended`), App.fontMap in History.snap/restore and DOC_KEYS, clipIn deletes pfk; `o.fk` in FontPick.apply and setTextProp; PdfFonts.face/twinOf prefer o.tw with o.pf; `font-synthesis:none` on PDF-font objects and the textarea; both hand paths. smoke.js section 'Applying the closest font' (31 checks, before 'Golden content streams'). Choice: a pick/'map' passes how 'pick'|'map' to mutate (both whole). FontMatch.apply for 'map' is called from seen(). Not done here: FontPick.open's 'toast' caller arg is used by step 4 (the Closest match group); until then Top 5… just opens the dialog.
- Step 2 (2a, 2b). src/fontmatch.js browser part: `FontMatch` (cache `docId|key`, runs, gen, hold/held/release, wait(key)), samples (F2: tile drawn as PDF.js's setFont does, `font.systemFontInfo` route or pfMake's `.f` route, advance from I.map or by inverting toUnicode with font.widths/defaultWidth), cands (F3: 12 Google rows + twins + user fonts, `document.fonts.load` with a 5 s cap, family check, `gHas` = same width in serif, sans-serif and monospace fallbacks), ctile (cached blurred tile, null when the font lacks the letter), `go` (run in 16 ms slices), `finish`, `seen` (called by the wrapper of `PdfFonts.adopt`; sets o.pfk, queues), a wrapper of `UserFonts.changed` (reset: gen++, cache cleared). The run starts 60 ms after queueing. `__fx` line in page.py. smoke.js: head wrapper sets `__folioNoMatch` in every page (F5), section 'Font matching (v1.7.0): ...' before 'Golden content streams' (17 fixtures' top matches, the heading, letters, both routes, Courier's advances, a symbol font under the floor, Greek, candidates and stubs, user font, hooks, generation, pruning, the Chromium-printed page). 53 checks; seen failing under mutations (no gen check, no pruning, no hold, no NoMatch).
- Measurements (F9, all at the fixtures): see decisions.md; thresholds are now FM_WORDS 0.83/0.74/0.45 and FM_FLOOR 0.45 (the unit rows follow). DejaVu Sans: Sans 0.738 over Mono 0.639. Courier New (embedded 'cour' and system Courier): Mono 0.508 (the width term helps little; thin strokes). Run times 15 to 30 ms after the first, about 120 ms the first.
- mkfontmatch.py: 'boldreg' is built in a subprocess (reportlab keeps fonts by PostScript name and embedded the regular Arial under ArialMT otherwise); added ariali, cour, consola, wingdings fixtures.
- Step 1 (1a, 1b). src/fontmatch.js (end of ORDER, files.md) holds only the pure block "Font matching" so far: FM_* constants, fmKey, fmPick(have,n,skip), fmBlur (3x3 box), fmSum/fmInk, fmBox, fmJaccard(a,b,r=2) (best offset, ink-box limited), fmLive (drops tiles under FM_INK_MIN=4), fmScore(P,C) (85% mean Jaccard + 15% advances; lacking letter = t null scores 0; returns {score,worst,per}), fmRank(rows,n,floor) ({rows,ok}), fmShrink, fmCoarse(P,C,keep=30,limit=60) (returns indices), fmWord, fmPct. 24 unit rows in run_unit_tests.py (block registered before the feedback block; rows before `Promise.all(LATER)`). Tiles are square Float32Array, FM_N=96; fmScore expects tiles already blurred (callers fmBlur once).
- **Thresholds are provisional** (FM_WORDS 0.88/0.80/0.72, FM_FLOOR 0.72, from the review's numbers); 2b must set them from the fixtures' measured scores and record them in decisions.md.
- Fixtures: tests/browser/mkfontmatch.py (`make(D)`, called by one line at the end of page.py): fm-<name>.pdf for carlito, carlitob, caladea (decoded from twins.js), dejavu, greek (DejaVu with Greek and Cyrillic), arial, arialbd, calibri, cambriab, times (Windows fonts, FOLIO_WINFONTS overrides C:/Windows/Fonts), boldreg (arialbd renamed; BaseFont ArialMT), lm (Latin Modern via pikepdf), helv, timesstd, courier. Each page: heading y=740 (size 24), long line y=700 (size 16), two-font line y=660 (the font, then Times-Roman; Helvetica for timesstd). A missing font is reported and skipped (MISSING list returned), the smoke row must fail and say so.
- Check of step 1: the unit rows fail under mutations (no offset search, no advance term, no tie-break, no coarse pass); docs/files.md lacked a table row for fontmatch.js, added.

## Wrap-up (done)
- Suites on the final code: unit 834 passed (816 + 18 new), server 64 passed, browser mode 3 1584 passed (1490 + 94 new), 0 failed, none known. FOLIO_PDFJS=5 parts 1, 2 and 3: 509, 839 and 238 passed, 0 failed.
- Docs checked against the final code (decisions, status, files, model, extending, text-and-fonts, testing, README, tour); nothing missing. No new key.

## Review round 1
The lane's Opus review (helpers/v170_review.md in the main session's folder) upheld eight findings (one pair is the same bug) and seven nits, all to be fixed. The findings and the main session's decisions are in its scratchpad file rv170_r1_fixes.md (the fix agents get its path).
- [x] R1 coverage of Arimo, Tinos and Cousine: the face's unicodeRange and the width test in the candidate's own style; gcov by style; fmRange/fmInRange (pure)
- [x] R2 a candidate that only timed out: the result is partial, not cached, not applied automatically; gcov not stored before the face loads
- [x] R3 reset() restarts pending runs under the new generation; seen/state ignore a stale run; the group asks again on a null result
- [x] R4 keepSt mirrors seen: App.fontMap first (o.locked still refuses)
- [x] R5 ended(): toast only an edit that still shows its automatic match
- [x] R6 Use for all inside an editor keeps the session's undo step (S.extra)
- [x] R7 the once-per-font toast row can fail
- [x] R8 the Top 5... after undo row uses the real edit
- [x] R9 the Use for all undo row checks App.fontMap
- [x] R10 mkfontmatch.py: a missing font is reported, not a crash
- [x] R11 text-and-fonts.md and decisions.md sentences
- [x] R12 testing.md's browser count and time (the suites step)
- [x] Suites (unit, server, browser mode 3) and docs: unit 836 passed, server 64 passed, browser mode 3 1593 passed, 0 failed, 1448 s (Google Fonts rows ran, no skips); docs checked, testing.md set to 1593 in about 1450 s

- Group B done: R4 keepSt (map first), R5 ended() (entry always deleted, toast only if no fk/fm and isCur), R6 pick sets S.extra (TextEdit.done keeps the session's entry). Smoke rows 11 to 13 at the end of the applying section (part 2); each failed on the old code. decisions.md's Use for all sentence is left to R11.

- Group C done: R7 (a MutationObserver counts the 'Closest font' toasts of the second edit; fails without the toasted guard), R8 (real edit's id: Top 5... opens the dialog while the edit exists, nothing after the edit's own undo; fails when top() falls back on a stale reference), R9 (fontMap before, after Use for all names the pick, restored by undo; fails without fm in History.snap), R10 (ttf() copes with a falsy file), R11 (decisions.md; the text-and-fonts sentence was done with R1), R12 (testing.md: 1593 in about 1540 s).

## Review round 2
The re-review of round 1 (helpers/v170_rereview1.md in the main session's folder) upheld five findings and four nits. The main session also added R20, an edit-colour bug from its browser check of v1.7.2: main has had it since stage 5c, and it is fixed here because this branch already changes keepLine. The findings and the main session's decisions are in its scratchpad file rv170_r2_fixes.md (the fix agents get its path).
- [x] R13 a timed-out run on fm-arial.pdf (no twin, so canAuto is true) applies nothing, in-session or late; deliver/autoApply spies see no partial result
- [x] R16 a row for the group's retry: the dialog open on a run still in cands() when the user's fonts change (no hold); fails with the fonts.js retry reverted
- [x] R17 fmOpen/apOpen/cgOpen skip a block on a missing fixture with one failing row named after it (shown in a scratch run)
- [x] R18 the "next edit runs again" check counts startRun calls
- [x] R15 pick's `all` loop sets S.extra only for an edit that changed; rows: map only (fails without line 566), unchanged Use for all (no step); the R6 row checks App.fontMap
- [x] R20 edit colours: a pure block (inkColor, editColorAt), charColors skips whitespace, keepLine uses editColorAt; unit rows; browser rows that fail on the old code; a red-word control; docs
- [x] R14 text-and-fonts.md and the gHas comment state the width test as the code does
- [x] R19 testing.md (unit count), files.md (fmRange, fmInRange, the Edit colours block), FontMatch.loadMs in the test-hook lists
- [x] Suites (unit, server, browser mode 3) and docs; testing.md's Unit and Browser lines

- Group A (round 2) done: R13 (a boldreg run with Arimo Italic stalled: partial, top row Arimo Bold not applied in the open editor or after it closes; spies on deliver/autoApply count 0), R16 (the group opened on a run still in cands(), fonts change, group follows; fails with the fonts.js retry reverted), R17 (fmHave in fmOpen/apOpen/cgOpen: one failing row per missing fixture, block skipped; scratch run with FOLIO_WINFONTS lacking calibri.ttf reached the end with only that row failing), R18 (startRun counted). With a mutated finish() (delivers a partial result) and the retry reverted, part 2 failed exactly the R13, R16 and spy rows (5 failed with the missing calibri row); unmutated part 2: 852 passed, 0 failed.

- Group B (round 2) done: R15. fontmatch.js pick: the `all` loop sets S.extra only when the other edit changed (compared with `canon`, a key-order-independent JSON, since apply may delete and re-add a property); line 566 (the map half) stays. smoke.js applying section: R6 row also records App.fontMap before the pick and requires it back after the undo; new rows for a pick (all=false) that changes only the map (undo +1, one undo restores the map) and for a Use for all where every edit and the map already have the row (no new step). Both fail on the old code: with the map line removed the map row failed, with the unconditional `if(S) S.extra=true` the unchanged row failed (cut run, 38 passed unmutated). Not-a-defect: none.

- Group C (round 2) done: R20. Pure block `Edit colours` in streams.js (`inkColor`, `editColorAt`), `charColors` skips whitespace, keepLine uses `editColorAt`. The decision's neighbour refinement did NOT work on real data: Chromium's LCD filter gives a thin black 'l' the pixels (255,183,87), (0,0,87), (183,255,255), so no channel pair reaches 0 in one neighbour (B stays 87, #000057). `inkColor` instead takes the most contrasting pixel P and its two row neighbours, and per channel scales the farthest value by the channel's share of the stem's total ink on P's side of bg (D = max of far*top/sum over channels with over 20% of the top sum): black, red, grey, dark blue and black-on-yellow all come out right. Unit rows (12, 848 passed) include the measured stem. Browser rows at zoom 0.71 (editcolor.pdf, new in page.py): twelve to twenty (old #000057, new black), a comma after twelve (old #b7ffff light cyan, new black), and a red word kept red (control). Old code failed the first two at 0.71 and 0.5. At 0.5 the new code still shows a faint tint (glyphs too faint to recover the exact colour): not asserted. Part 2: 857 passed, 0 failed. Docs: text-and-fonts.md, files.md.

- Group D (round 2) done: R14 (gHas comment and text-and-fonts.md say the width is equal once the face is loaded, a missing letter differs except in CJK/Hangul/arrows, hence unicodeRange first), R19 (testing.md Unit 848, files.md fmRange/fmInRange, FontMatch.loadMs in testing.md and extending.md; Edit colours block was already in files.md). Both are docs and a comment: unit 848 passed. Suites step left to the main run.

- Suites of the round 2 fixes: unit 848 passed, server 64 passed, browser mode 3 1602 passed (1593 + 9), 0 failed, 1864 s; Google Fonts rows ran. testing.md set (848; 1602 in about 1860 s). status.md and decisions.md got the R20 edit-colour sentence.

## Review round 3
The re-review of round 2 (helpers/v170_rereview2.md in the main session's folder) upheld four findings and a nit. The main session declined applying-1: Folio adds a step and marks the document unsaved for any unchanged format change, and R26 records it as a known gap. The findings and the main session's decisions are in its scratchpad file rv170_r3_fixes.md (the fix agents get its path).
- [x] R21 a late-path row: the editor closes while the boldreg run is still in cands(); nothing is applied late; a precondition row; it fails with finish() writing the partial result into pend; the old row retitled
- [x] R22 pa and pb await the spy's run (`__fmSpy.last.done`), not X.wait
- [x] R23 inkColor scales every channel with ink (the 0.2 share only chooses D)
- [x] R24 inkColor's window grows from P to the background on each side (at most 6 px)
- [x] R25 charColors pads the strip by 7 px
- [x] Unit rows (solids, a thin #cc0000 stem, tight pairs in grey, navy, dark grey and black, mirrored, second stem, a triple) that fail on the round-2 code; browser rows (grey pairs, a thin first letter, a tighter red control) with old and new values
- [x] R26 status.md's known gap; testing.md's counts
- [x] Suites (unit, server, browser mode 3) and docs

- Group A (round 3) done: R22 (fmSpyOn keeps `__fmSpy.last`, the run startRun returned; pa and pb await `last.done`, `{missing:true}` fails; shown with fmEdit's wait lengthened to 1500 ms in a scratch copy: old pa/pb failed, new passed). R21 (a second boldreg block: editor closed while the run is in cands(), precondition row running+sig, late-path row: edit unchanged, pend 0, no auto, no new undo step, spies 0; the old row retitled). With finish() writing the partial result into pend, the precondition row passed and both the late row and the retitled row failed (857 passed, 2 failed); unmutated part 2: 859 passed, 0 failed. Not-a-defect: none.

- Group B (round 3) done: R23, R24, R25. inkColor (streams.js) follows the Decision: window from P outward while contrast > 12 (6 px a side, inside the strip), sum/far over it, 0.2 share only picks D, every channel with ink scaled and capped; charColors pads the strip 7 px. Unit rows (12, 860 passed): 10 fail on the round-2 inkColor (solids, thin #cc0000, pairs in grey/navy/dark grey, mirrored, triple); the black pair and the cap row pass on both. Browser part 2: 863 passed, 0 failed. Browser rows (editcolor.pdf gets a grey 'ill will fill hill' line and a black 'lilt is the first word' line): grey pair (will to wilt, zoom 0.71) old #4b8f83, new grey; red control moved to zoom 1 (old #ff0000, new within 185..225; at 0.71 the old code was already near #cc0000); first-letter rows (lilt to list, to silt) at zoom 1 are guards: at 0.71 a black 'l' is 0.8 px wide and comes out #272737 (the documented limit), and the old code was black at zoom 1 as well. Doc: text-and-fonts.md. Not-a-defect: none.

- Group C (round 3) done: R26. status.md's font-matching gap line records the declined applying-1 (an unchanged choice outside the editor adds a step and marks unsaved; inside a session nothing). Docs checked against R23-R25: text-and-fonts.md (group B), files.md (Edit colours block already lists inkColor/editColorAt). Suites: unit 860 passed, server 64 passed, browser mode 3 1608 passed, 0 failed, 1653 s. testing.md: 860 and 1608 in about 1650 s. Not-a-defect: none.

- Suites re-run after round 3 (own logs): unit 860 passed, server 64 passed, browser mode 3 (FOLIO_TIMEOUT=3000) 1608 passed, 0 failed, 1862 s; Google Fonts rows ran (no skips), known-failures.json is {}. Docs checked against R21 to R26: nothing missing; testing.md time set to about 1860 s.

## Review round 4
The re-review of round 3 (helpers/v170_rereview3.md in the main session's folder) found one must-fix and two nits. The findings and the main session's decisions are in its scratchpad file rv170_r4_fixes.md (the fix agents get its path; a copy is in helpers/). R27's inkColor is given there as tested code.
- [x] R28 retitle the first boldreg row (keepLine's adopt starts a second, also partial, run; nothing is applied late; the late path is the next block's)
- [x] R29 `lr` null-safe: `return res?{part:res.partial===true,top:res.rows[0]?.id}:{none:true};`
- [x] R27 inkColor: full-strength strokes; what the text sits on (the flat colour on P's row nearest bg); the window stops at a flat run of another colour; the comment's known limits
- [x] R27 unit rows (11, given in the Decision; all fail on round 3's inkColor), editcolor.pdf's two highlight lines, three browser rows (black at ECZ and at zoom 1, grey at ECZ) with round 3's values in the commit message
- [x] R27 docs: text-and-fonts.md's edit-colours paragraph, status.md if it lists the limits
- [x] Suites (unit 871, browser part 2 866; server untouched) and testing.md's counts

- Round 4 group A (R28, R29) done: the first boldreg row retitled; `lr` null-safe (a null done now fails the late-path row by name). Test-only changes, so no mutation proof beyond reading; browser part 2: 863 passed, 0 failed.

- Round 4 group B (R27) done: inkColor replaced by the Decision's code (what the text sits on, full-strength strokes, window stops at a flat run); 11 unit rows (871 passed); editcolor.pdf got two highlight lines; browser rows black at ECZ and zoom 1, grey at ECZ (fresh load, since after an edit/undo the canvas can stay 1x, where a 2 px grey stem reads as flat: added as a known limit in text-and-fonts.md). On round 3's code only the grey row failed (#807b00, yellow); the two black rows pass on both (the black word's strokes are wide enough in the real render), so they are guards and the thin-black case is held by the unit rows. Browser part 2: 866 passed with the fix. testing.md 871 / 1611.

- Suites re-run after round 4 (own logs): unit 871 passed, server 64 passed, browser mode 3 (FOLIO_TIMEOUT=3000) 1611 passed, 0 failed, 1484 s; no skips in the log, so the Google Fonts rows (R28, R29) ran; known-failures.json is {}. Docs checked against R27 to R29: text-and-fonts.md, status.md, testing.md (871; 1611 in about 1480 s) already match.

## Review round 5
The re-review of round 4 (helpers/v170_rereview4.md in the main session's folder) found one must-fix (R30) and two should-fixes (R31, R32) in edit colours; the matching checks were right. The findings and the main session's decisions are in its scratchpad file rv170_r5_fixes.md (the fix agents get its path; a copy is in helpers/). R30's inkColor is tested code in C:/Users/peter/.claude/projects/C--Users-peter-Documents-Folio/6bc8992d-a211-49a9-88c8-89974d548b6c/helpers/v170_r5_inkColor.js and its four unit rows are in C:/Users/peter/.claude/projects/C--Users-peter-Documents-Folio/6bc8992d-a211-49a9-88c8-89974d548b6c/helpers/v170_r5_rows.js: copy both verbatim.
- [x] R30 inkColor replaced (with its comment) by v170_r5_inkColor.js: what the character sits on from a histogram of flat colours (a quarter as common as the commonest; the page colour skipped; one less common than the page's must show in the inner columns; the ink darker than it and apart from bg; its median), the window and D as before, never near S
- [x] R30 unit rows: the 35 unchanged, plus the four real-strip rows (v170_r5_rows.js); (1) to (3) shown failing on 0b7ae9b's inkColor, (4) without the inner-columns condition, values in the commit message
- [x] R31 one list of limits (comment, text-and-fonts.md line 9, status.md line 65); the paragraph's description of inkColor rewritten; the old edge limit and 'grey at 1x' dropped
- [x] R32 three browser rows: (a) black at ECZ, the second 'h' of 'highlighted'; (b) black at zoom 1, its first 'i'; (c) grey at zoom 1 without a reload, the 'r' of 'marked'; each shown failing on round 4's and/or round 3's inkColor as the Decision says, canvas scale logged, values in the commit message; testing.md
- [x] Suites (unit 875, server 64, browser about 1614 in mode 3) and testing.md's counts

- Round 5 group A (R30, R31) done: inkColor and its comment replaced verbatim by v170_r5_inkColor.js; four real-strip unit rows added (875 passed; browser part 2: 866 passed, 0 failed). On 0b7ae9b's inkColor rows 1 to 3 fail (#ffff00, #7e8000, #ffff00); row 4 fails without the inner-columns condition (#3033ff). text-and-fonts.md (histogram description, one list of five limits) and status.md (highlight or filled box, pointer) updated. Not-a-defect: none.

- Round 5 group B (R32) done: three rows after ec7 and ec7b in smoke.js (ecEdit now returns the canvas scale s). Values round 3 / round 4 / round 5: (a) second 'h' at 0.71, s 0.709: #000000 / #ffff00 / #000000; (b) first 'i' at zoom 1, s 1: #e6e500 / #000000 / #000000; (c) 'r' of marked at zoom 1 without a reload, s 1: #808000 / #ffff00 / #807c80. The Decision's row (a) did not fail on round 4 when it ran after a zoom-1 edit (the canvas comes out differently; every letter of the word was black on round 4 there), so it sits straight after ec7, another edit at ECZ, where round 4 gave #ffff00. Browser part 2: 869 passed, 0 failed (with the new rows; on round 4 two rows fail, on round 3 (b), (c) and ec8). testing.md: the edit-colours description, counts 875 and 1614 (the full mode-3 run is left to the main session). Not-a-defect: none.

- Suites re-run after round 5 (own logs): unit 875 passed, server 64 passed, browser mode 3 (FOLIO_TIMEOUT=3000) 1614 passed, 0 failed, 1487 s; no skips in the log, so the Google Fonts rows ran; known-failures.json is {}. Docs checked against R30 to R32: text-and-fonts.md, status.md, testing.md already match; testing.md time set to about 1490 s.

## Review round 6
The re-review of round 5 (C:/Users/peter/.claude/projects/C--Users-peter-Documents-Folio/6bc8992d-a211-49a9-88c8-89974d548b6c/helpers/v170_r5_review.json) found that the edit-colour rows read a canvas at another scale than they log (R35), and with the canvas really at 0.709 the black twelve-to-twenty edit is #472737 on every round (R33: a thin letter reads as a lighter, tinted black); the limits list was too narrow (R34). The findings and the main session's decisions are in its scratchpad file rv170_r6_fixes.md (a copy is in helpers/). R33's editColorAt is tested code in C:/Users/peter/.claude/projects/C--Users-peter-Documents-Folio/6bc8992d-a211-49a9-88c8-89974d548b6c/helpers/v170_r6_editColor.js and its 8 unit rows are in C:/Users/peter/.claude/projects/C--Users-peter-Documents-Folio/6bc8992d-a211-49a9-88c8-89974d548b6c/helpers/v170_r6_rows.js: copy both verbatim.
- [x] R33 editColorAt and thinBlack replaced verbatim by v170_r6_editColor.js; charColors returns bg and em on its array; keepLine passes cols.bg and cols.em; every caller and wrapper checked
- [x] R33 unit rows (v170_r6_rows.js after the `const cl=` line); rows 1 and 2 shown failing on 98145fc's editColorAt
- [x] R34 one list of six limits (inkColor's comment, text-and-fonts.md line 9) and the paragraph's sentence on small black text; status.md line 65
- [x] R35 ecEdit draws each row's canvas at its zoom (z/4 then z, wait for the scale) and logs the scale charColors read; comments; ec8's reload only if needed; per row and copy (rounds 3, 4, 5 and HEAD) the read scale and colour in the commit message; testing.md line 51
- [x] R36 round 5's group B line corrected
- [x] Suites (unit 883, server 64, browser about 1614 in mode 3) and testing.md's counts
- Done, round 6 group A (R33, R34): editColorAt and thinBlack verbatim; charColors sets bg and em on its array (EditKeep keeps the same array; keepLine is the only caller); 8 unit rows (unit 883); rows 1 and 2 (and the olive row) fail on 98145fc's editColorAt, the rest pass on both; one list of six limits in inkColor, text-and-fonts.md and status.md. Browser ec1 proof is R35's.
- Done, round 6 group B (R35, R36): ecEdit zooms to z/4, then z, and waits for canvas.width/p.w within 0.02 of z*dpr; a wrapper on window.charColors records the read scale, returned as s; comments on (a) and ec8 removed, ec8's reload dropped (it passes without). Scratch copies of rounds 3, 4, 5 and HEAD, read scale and colour (round 3 / 4 / 5 / HEAD): ec1 0.709 #472737 / #472737 / #472737 / #000000; ec2 0.709 black on all; ec3b 1 #c80000 / #cc0000 / #cc0000 / #cc0000; ec7 0.709 black on all (guard); (a) 0.709 #000000 / #ffff00 / #000000 / #000000; ec7b 1 black on all (guard); (b) 1 #e6e500 / #000000 / #000000 / #000000; (c) 1 #808000 / #ffff00 / #807c80 / #807c80; ec8 0.709 #7a8000 / #ffff00 / #788082 / #788082. Fails: round 3 ec1, (b), (c), ec8; round 4 ec1, (a), (c), ec8; round 5 ec1 only; HEAD none. Scratch copies are in the scratchpad (feat-font-match-r35). R36 line corrected.

- Suites re-run after round 6 (own logs): unit 883 passed, server 64 passed, browser mode 3 (FOLIO_TIMEOUT=3000) 1614 passed, 0 failed, 1494 s; no skips in the log, so the Google Fonts rows ran; known-failures.json is {}. Docs checked against R33 to R35: text-and-fonts.md, status.md, testing.md already match (testing.md counts 883 and 1614 in about 1494 s); files.md now names thinBlack in the Edit colours block.

## Review round 7
The re-review of round 6 (C:/Users/peter/.claude/projects/C--Users-peter-Documents-Folio/6bc8992d-a211-49a9-88c8-89974d548b6c/helpers/v170_r6_review.json) found that dark navy, green, red and blue-grey words turn black on small-text edits (R37: one letter reading darker than the ink sets thinBlack off); the limits say coloured text keeps its reading (R38); ecEdit's quarter-zoom step and read scale are assumed, not checked (R39, hardening). The findings and the main session's decisions are in its scratchpad file rv170_r7_fixes.md (a copy is in helpers/). R37's editColorAt and thinBlack are tested code in C:/Users/peter/.claude/projects/C--Users-peter-Documents-Folio/6bc8992d-a211-49a9-88c8-89974d548b6c/helpers/v170_r7_editColor.js and its unit row is in C:/Users/peter/.claude/projects/C--Users-peter-Documents-Folio/6bc8992d-a211-49a9-88c8-89974d548b6c/helpers/v170_r7_rows.js: copy both verbatim.
- [x] R37 editColorAt and thinBlack (with the comment above them) replaced verbatim by v170_r7_editColor.js: the edit takes the word's strongest reading, not black
- [x] R37 unit row (v170_r7_rows.js after round 6's 'ill' row); shown failing on 97bab9a's editColorAt; round 6's 8 rows unchanged and passing
- [x] R38 limit (1) reworded in inkColor's comment and text-and-fonts.md line 9 (same words), the paragraph's small-text sentence; status.md line 65 checked
- [x] R39 ecEdit waits for the quarter-zoom canvas (waitForFunction, caught) and every row's check requires its read scale; shown biting with the z/4 step removed in a scratch copy; testing.md line 51
- [x] Suites: unit 884, server 64, browser 1614 in 1575 s (mode 3, FOLIO_TIMEOUT=3000), 0 failed; testing.md counts set

- Round 7's Opus re-review (helpers/v170_r7_review.json): both findings were refuted by the skeptic (R37's accepted trade-off; a quarter-zoom paint over 5 s crashing the part instead of failing a row); the main session applied the nits itself: limit (1), the paragraph and editColorAt's comment say black text's edits take black or a near-black within 40 (one misread letter can pass a darker hue to a dark word), and ecEdit's final zoom wait is caught too, so a canvas at another scale fails its row by name through sOk. Unit 884 passed.

## Review round 8
The release review of 44c3c73, main merged in (C:/Users/peter/.claude/projects/C--Users-peter-Documents-Folio/6bc8992d-a211-49a9-88c8-89974d548b6c/helpers/v170_release_review.json), found that the 13 edit-colour rows fail in mode 5 (R40: a wrapper on window can't see a module's function); a font match moves an edit off its Find anchor, o.inlA (R41, found in three areas); v1.7.2's and v1.9.0's sections run with matching on, because their pages come from b.newContext (R42); a late match can move marked words off their mark (R43, nit); and docs are stale (R44). The findings and the main session's decisions are in its scratchpad file rv170_r8_fixes.md (a copy is in helpers/). The failing mode 5 run is the scratchpad's v170rel-b5.log.
- [x] R40 the `charColors.s` seam, `charColors` in page.py's __fx line, ecEdit reads `__fx.charColors.s`; testing.md line 51; part 2 in mode 5: the 13 rows pass
- [x] R42 b.newContext wrapped in the head; the row in cxEtf's section (fails on 44c3c73); line 29's comment and testing.md line 14
- [x] R41 FontMatch.apply takes o.inlA along for an edit at its anchor; the Find row (fails on 44c3c73); text-and-fonts.md's Applying bullet
- [x] R43 lateRun skips an edit a Find mark points into; the row (fails without the line); text-and-fonts.md
- [x] R44 status.md line 67, the roadmap's As built for v1.7.0, the decisions.md sub-bullet, extending.md line 118, files.md's streams.js and text.js rows, CLAUDE.md's docs map
- [x] Suites: unit 1038, server 64, browser in full in mode 3 and part 2 in mode 5; testing.md's counts

- Done, round 8 group A (R40, R42): charColors.s seam (streams.js), charColors in page.py's __fx, ecEdit reads __fx.charColors.s (no window wrapper); part 2 in mode 5: 897 passed, 0 failed (the 13 edit-colour rows pass; they failed with s:null on 44c3c73). b.newContext wrapped in smoke.js's head and a row in cxEtf's section; part 1 mode 3: 640 passed; with the newContext wrapper removed in a scratch edit the row fails (639 passed, 1 failed). testing.md lines 14 and 51.

- Done, round 8 group B (R41, R43): apply records atA before the change and moves o.inlA along when inlOk or atA; lateRun skips an edit a Find mark points into; two rows after the keepLine block (6b, 6c). Both fail on 44c3c73's fontmatch.js (R41: used false, no hits, anchor off by 0.16 pt; R43: late step applied); with the fix part 2 in mode 3: 899 passed, 0 failed; unit 1038. text-and-fonts.md's Applying bullet updated.

- Done, round 8 group C (R44): status.md line 67 (both sentences, checked against text-and-fonts.md's Samples, Applying and PDF's own font), the roadmap's v1.7.0 As built list, decisions.md's samples sub-bullet, extending.md (math wrapper line and a TextEdit.done bullet in Font matching), files.md (streams.js and text.js rows, descriptions checked against the code), CLAUDE.md's two docs map rows. testing.md and text-and-fonts.md already match R41 to R43 (counts are set by the suites step).

- Suites after review round 8 (own logs): unit 1038 passed, server 64 passed, browser part 2 mode 5 (FOLIO_TIMEOUT=3000) 899 passed, 0 failed, 918 s (the 13 edit-colour rows pass); browser full mode 3 1815 passed, 0 failed, 1710 s; no skips in either log, so the Google Fonts rows ran; known-failures.json is {}. testing.md's Unit and Browser lines (and the Time line) set. Docs checked against R40 to R44: testing.md, text-and-fonts.md, status.md, roadmap, decisions, extending, files, CLAUDE.md match.

## Review round 9
The Opus re-review of round 8 (C:/Users/peter/.claude/projects/C--Users-peter-Documents-Folio/6bc8992d-a211-49a9-88c8-89974d548b6c/helpers/v170_r8_rereview.json) found no defect in R40 to R44's code. It upheld one docs should-fix: the roadmap says a late match "waits" for marked text, but lateRun drops it. Its nits include R45: deliver() applies a match to an edit that is open again without R43's mark check. The findings and the main session's decisions are in the scratchpad file rv170_r9_fixes.md (a copy is in helpers/).
- [x] R45 autoApply refuses an edit a Find mark points into; block 6d's row (fails on b7e7c91's fontmatch.js)
- [x] R46 block 6b releases its held run; R43's cached check reads the edit's own key; the R43 row says "skips"
- [x] R47 roadmap line 421, text-and-fonts.md's Applying bullet, testing.md line 14 and its run times, files.md's streams.js row, status.md lines 33 and 67
- [x] Suites: unit, server, the full browser suite in mode 3 and in mode 5 (the release runs); testing.md's counts and times

- Done, round 9 group A (R45, R46): autoApply refuses an edit a Find mark points into (covers deliver's open-editor branch, arrived and lateRun); block 6d's row; block 6b releases its run with apRel; r43c reads the edit's own cache key; R43 row renamed to 'skips'. Unit 1038 passed; browser part 2 mode 3: 900 passed, 0 failed (972 s). On b7e7c91 fontmatch.js the 6d row fails (the reopened edit kept an "Edit text" step, undo 3 against 2; 899 passed, 1 failed). R43 and R41 rows pass with 6b releasing its run. Not-a-defect: none.

- Done, round 9 group B (R47): roadmap line 421, text-and-fonts.md's Applying bullet, testing.md line 14 (forced-dark section checked: bF's page makes no text edit) and both run times (now both 1710 s; the suites step sets the final figure), files.md's streams.js row (names and events checked against src/streams.js 1531-1590), status.md lines 33 and 67 (checked against fontmatch.js and decisions.md: recognized text is never matched, key null for it). Not-a-defect: none.

- Done, round 9 suites at a3ca798: unit 1038 passed, server 64 passed, browser mode 3 1816 passed, 0 failed (1862 s), mode 5 1815 passed, 0 failed (1840 s; skipped only the math feedback.js row, mode 3 only), side by side. testing.md's Unit/Browser/Time lines set to 1816 and 1862 s; line 77 gives mode 5's 1840 s. No fixes needed.

## Next step
Opus re-review of the fix round (main session)
