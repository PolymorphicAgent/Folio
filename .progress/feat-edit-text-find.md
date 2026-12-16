# v1.7.2 Original text under edits hidden; Find searches Folio's text (feat/edit-text-find)

**Goal:** the second half of improvement F, which the user asked for: the original text under an edit can't be selected, copied or found. Claude's addition: Find also finds Folio's own text. Also Text export's two problems, found by v1.4.0's review. The roadmap's v1.7.2 section is the spec, as corrected by the decisions below.

**Base:** main at 1ea1604. Size M.

**Runs beside:**
- v1.7.0 (feat/font-match, in .worktrees/feat-font-match);
- v1.6.1 (fix/checkpoint-2), which may merge into main while this lane works. The main session merges main in later.

**Shared files.** Both v1.7 lanes touch tour.js's Edit page, FOLIO_BUILD, smoke.js, tests/browser/page.py and tests/run_unit_tests.py. Add your sections, fixtures, `__f` names and harness rows on lines of your own.

**Hands off.** Keep out of these, which v1.7.0 changes:
- PdfFonts (pdffonts.js);
- FontPick (fonts.js);
- the text bar's font controls and setTextProp (text.js);
- keepLine's width test and the editRuns wrappers (streams.js).

**Your two one-line changes inside keepLine's neighbourhood**, which v1.7.0 knows about and won't rewrite:
- the field `ci` in keepLine's `Object.assign(pt,{…})` of the cover (E1);
- an offset field on lineChars' entries.

v1.9.0 later builds on this version's textQuads (E4).

**Plan review:** an Opus review in two lenses (the covered characters and the text layer; Find and export) upheld all of its 19 findings, after a Sonnet skeptic checked each. They are folded in below. The reviewer measured E2's mechanism in Chromium on the real PDF.js 3.11 and on 5's TextLayer, and it holds:
- a span split around an `<i>` with visibility:hidden and user-select:none keeps its width, scaleX and later positions (within 0.05 px);
- Selection.toString(), copy and the highlight skip the hidden text;
- 3.11 puts no spans for empty items in the DOM, and `_ti` maps right.

Follow the decisions exactly. If the code contradicts the note, write it in Gotchas, keep the item open and say so; don't improvise around it.

## Decisions (the main session's; Claude's choices go into decisions.md as such)

- **E1 Covered characters.** A pure function, `coveredChars(items, covers, pos)`, sits in streams.js's "Content streams" pure block, beside onBase and coverAt, which the harness already loads. It returns, for each text item, the covered UTF-16 ranges of its `str`, by one of three rules:
  - **A cover made by keepLine** (a level one-line edit whose ends were kept). keepLine records on the cover which characters it covers: `ci:[a, e]`, the indices into its line's text `t0` (the cover's `lines[0]` names the line), set in keepLine's `Object.assign(pt,{…})`. unkeepAt and restoreOriginal reset or remove the cover, so `ci` goes with it.
    - To map indices to items, lineChars' entries get the offset of their unit in `it.str`. Synthetic spaces, `it:null`, have none and are skipped.
    - These characters are covered whatever their positions. The text layer and Find therefore don't depend on whether the page's fonts are loaded (lineRefine needs PdfFonts.load), and they agree with keepLine.
  - **Any other cover with `base`** (a full-line edit, a turned line, unkeepAt's widened cover) tests each glyph's origin with `onBase(base, x, y, ws)`, the saver's rule (`pick` in PageOps' inPlace):
    - `ws` is set for a whitespace cluster, so b[8] and b[9] count;
    - the origins are uAt's estimates, enough at these covers' reach of 0.3 em or more;
    - a right-to-left glyph's origin is its left edge, the smaller of its two boundaries.
  - **An older cover without `base`** tests the glyph's middle with `coverAt([c], x, y)===0`. The middle is the origin, plus half the advance along the baseline, plus 0.35 em up, as csText places it.
  - **Which covers count:** patches with `lines` and `rects`. Under-patches (`lines:[]`) and covers without rects cover nothing.
  - **Recognized words** (items whose font is `folio-ocr` or `folio-ocr-o`) follow the saver's own rule for them, ocrDraw's. A whole word is covered when the middle of its box passes `ocrIn` for any patch with lines. The text layer, Find and the saved file then agree; the saved file already leaves those words out.
  - **Clusters:** a grapheme cluster is covered whole or not at all. PDF.js decomposes ligatures (U+FB00-06 never reach text items), so each letter of a ligature is judged on its own (a note in text-and-fonts.md).
  - **Coordinates:** page units relative to `p.view`, y down; the frame of TextModel items and of `base`.
- **E2 The text layer.** A pass in streams.js, `coverText(v)`, works like redactText. Claude's choice of inline wrappers over positioned copies: PDF.js's span keeps its own transform and scaleX, so the uncovered words stay where they were in both PDF.js 3.11 and 5.
  - **What it does to spans:**
    - A span whose characters are all covered gets the class `cov-x`: `visibility:hidden; user-select:none`, not display:none. The span then keeps its box, so redactText's measurement and red-x still work on a span that is both covered and redacted.
    - A partly covered span keeps its geometry. Its text node is split into text nodes, with an `<i class="cov-i">` (`visibility:hidden; user-select:none; font-style:inherit`) around each covered stretch. Keep it an `<i>`: `.textLayer :is(span,br)` makes any span absolutely positioned in both builds' CSS.
    - Selection, copying and `getSelection().toString()` skip the covered characters.
  - **Undo first.** The pass begins by undoing its own work on the view (it unwraps cov-i and removes cov-x). Each run therefore starts from PDF.js's spans, after edits, moves, undo and redo alike.
  - **Only pages with covers.** After undoing, a page with no patch that has lines stops there, without loading its text model. A page with covers loads its model (TextModel.get) if needed, then applies the pass when it resolves, if the view still shows that page.
  - **When it runs:**
    - on 'text' (a view's layer was built);
    - after Viewer.refresh when the page's cover key changed (the wrapper streams.js already has);
    - on 'restore' and on 'pages'.
    Zoom never rebuilds the layer, so it needs no trigger.
  - **The cover key** is coverKey plus each cover's `ci` and the rects of older covers.
  - **OCR words** (the otext layer) get the same pass, by E1's word rule.
- **E3 Selection, markup and the hidden characters.** Every path that turns text into marks skips covered characters, through one optional argument: the covered ranges, given to `quadsOf` (or `segsBetween`) in comments.js.
  - **What the argument does:** quadsOf leaves covered characters out of both the quads and the text, and never merges a quad across a covered gap.
  - **Who passes it:**
    - markRange (a selection);
    - markDown (the Highlight, Underline and Strikethrough tools' drag, whose `o.sel` the comment card and the comments list quote);
    - Redact's text drag;
    - Find.
  - **markRange** reads a span's text nodes and skips those inside `.cov-i`. It counts each node's offset over all the span's text, the hidden text included.
- **E4 Find** (redact.js).
  - **pageText** takes the covered ranges and leaves those characters out.
  - **Splicing an edit into its hole.** An edit still in its line is spliced into the page text where its cover's characters were. That is an object with `o.patch` naming the cover, one line, still where keepLine or editRuns put it (its position equal to `o.inlA`, as the inline route checks). Its characters get map entries pointing at the object (`{o:id, c}`). "grew twelve percent" edited to "grew ten percent" (keepLine covers "welve", the object holds "en") is then found as "ten" and as "grew ten percent". Such an object isn't searched again on its own.
  - **A hole no edit fills** (a cover whose edit was deleted, moved or made several lines) is a word break: "foo[covered]bar" isn't found as "foobar".
  - **rangeSegs** starts a new segment whenever a character isn't the previous one's index + 1 within the same run. A hit's quads and text (and a redaction mark's `txt`) then never include covered characters. Its segments are of two kinds: PDF pieces, which go through quadsOf, and object pieces, which go through textQuads.
  - **Folio's own text:** Find also searches every other `type:'text'` object on the page: text objects, and text boxes with or without a border. An object open in the editor is searched with its current text.
    - Each object's searchable text is built with pageText's own rules (whitespace collapsed) from one pseudo-run, with a map back to `o.text` offsets. findIn and rangeSegs then work on it unchanged.
    - These hits come after the page's PDF hits, in `p.objs` order.
    - Every page is searched for objects, blank and image pages too. Only the PDF hits need a text model (`p.src!=null||TextModel.has(p)`).
  - **Not searched** (a gap in status.md): comment notes, stamps, headers and footers, watermarks, field values, measurement labels.
  - **The page text cache** keeps one entry per page id, `{key, T}`. The key is TextModel.key(p), the cover key, and the texts and positions of the spliced objects. A new key replaces the entry. The cache never lives on the model, which duplicated pages share, and is cleared on 'reset'.
  - **Hit shape:** hits keep `{p, quads, text}`. A hit with object pieces adds the objects' ids and ranges.
- **E5 `textQuads(o, a, b)`** lives in text.js, inside the stretch the harness already extracts (from `const lhOf` to `/* Characters the built-in`), or in a new pure block registered beside it. It is the one function from an object and a character range to quads on the page.
  - **One quad per line** of the layout, from layoutText's lines, starts and widths.
  - **x:** each line starts where the CSS (`.tx` padding with text-align) and textBody place it: left, pad; centred, (w − width) ÷ 2; right, w − pad − width.
  - **y:** from the line's top to its bottom, pad + i × lh.
  - **Corners** are turned about the box's centre with boxPt, in the order TL, TR, BL, BR.
  - Find's highlights and its redaction marks both use it. v1.9.0 changes it in one place.
- **E6 Marking hits in Folio's own text for redaction** (Claude's choice: deleting a whole text box for one marked word would surprise).
  - **Marking.** Redact.markHits stores, on a mark made from object pieces, the object's id, range and text: `o.ot=[id, a, b, text]`. A hit across a spliced edit gives a mark for its PDF part and one for its object part.
    - clonePage remaps `ot[0]` (beside `o.patch`), so a duplicated page's mark points at its own copy.
    - Copying or pasting a mark drops `ot`, as objects.js drops `patch`.
  - **On Apply,** for each object:
    - all its `ot` marks are checked against its text before anything is cut. Each needs the stored text at a..b, or else the occurrence nearest a, and the mark's quads must still overlap `textQuads(o, a, b)`;
    - the ranges are merged and cut, grapheme-aligned, from the highest offset down, by a pure `cutRanges(text, ranges)`;
    - the rest of the text closes up;
    - an object left with only whitespace is deleted. An edit with `o.patch` keeps its cover, so the original stays hidden;
    - locked objects are cut like any other, as today's Apply deletes them.
  - **What an `ot` mark leaves.** It draws no black box and removes nothing else from the page: there is nothing of the PDF's under Folio's own text to cover. It goes once applied.
  - **A mark whose `ot` no longer resolves** (the text changed, the mark or the object moved) is applied as a mark drawn by hand. A hand mark keeps today's rule: an object under it is deleted.
  - **Wording.** The Apply dialog's sentence becomes, for example, "Objects you added that touch a mark are deleted, except text found with Find, which loses only the marked words." decisions.md's M9 (v1.3.1) gets a line saying so.
- **E7 Find runs again quietly.** While the bar is open with a query, Find also reruns on 'geom', 'restore' and the Viewer.refresh wrapper (edits, moves, undo, redo), besides 'pages'. These fire at a drag's end, not per frame, and Find.soon is debounced.
  - **A rerun is quiet:** the old hits stay painted until the new ones are ready.
  - **The current hit** becomes the first hit at or after the old current hit (its page, then its quad), and the count updates.
  - **No scrolling:** a rerun never calls show() or goToPage.
- **E8 Text export** (export.js). Its toasts are one short sentence each.
  - **Pages saved as a picture.** Such a page (edited PDF images, ink, redaction, a protected source) loses its original text in the file; Folio's text objects and recognized words on it are still written.
    - The export says so with a sentence of its own: "The original text of 1 page saved as a picture isn't in the file.", plural with plural().
    - It uses the writer's counts (`pictured`, `locked`), not noteBits' download sentences.
    - Claude's choice: the export is what the file holds; text from before the picture could bring back what a redaction removed.
  - **The no-text toast.** With no text and no pages saved as pictures, the old "comes in stage 6" toast becomes one sentence pointing at OCR, such as "No text found: recognize text in the OCR group first.". Its action, "Open OCR", runs setGroup('ocr'). With no text but pages saved as pictures, the sentence above is shown instead.

## Checklist

Group 1, the covered characters, the text layer and marks:
- [x] 1a `ci` in keepLine's cover; the offset on lineChars' entries; coveredChars (E1). Unit rows:
  - a keepLine cover by `ci`;
  - a full-line edit;
  - a turned line;
  - an older cover by its rects, with glyph middles;
  - under-patches and covers without rects ignored;
  - clusters whole;
  - right to left;
  - an OCR word by ocrIn.
- [x] 1b coverText (E2), the cover key and the triggers; E3's covered-ranges argument in quadsOf or segsBetween; markRange's text nodes; markDown and Redact's drag passing the ranges.
- [x] 1c Browser rows, in part 1 or 2 beside the existing selection and Find rows, at 1400 × 900 (mode 5's native selection quirk, testing.md). Clipboard rows sit inside the suite's CHROMIUM guard with the permission granted.
  - **A full-line edit:** its span is hidden; a selection across the line, copied, gives the text around it only (getSelection().toString() and the clipboard).
  - **An edit in the middle of a line, its ends kept:** the kept words can be selected and copied, the covered ones can't.
  - **Undo and redo:** undo brings the original back, selectable; redo hides it again.
  - **Markup from a selection,** across a split span, with one long covered gap and one short one (a single replaced letter): the quads and `o.sel` leave the covered characters out, and no quad bridges either gap.
  - **The Highlight tool's own drag** across a mid-line edit: the covered word is left out of `o.sel` and of the quads.
  - **A span both covered and redacted** keeps red-x after Apply.
  - **A duplicated page** edited on one copy only.
  - **OCR words** under a cover.
  - All of it also in a mode 5 part run.

Group 2, Find:
- [x] 2a pageText's skip and splice; rangeSegs' split; the cache (E4); Folio's text objects in Find; textQuads (E5); E6's marks, clonePage's remap, the copy, cutRanges and Apply; E7's quiet reruns.
- [x] 2b Unit rows:
  - pageText with covered ranges (a hole no edit fills is a word break) and with a splice;
  - rangeSegs across a hole (two segments, no covered characters in the text);
  - an object's pseudo-run (double spaces, a tab, a blank line found by a single-space query);
  - textQuads: left, centred, right; wrapped lines; a range across lines; padding; a turned object;
  - cutRanges: two ranges, overlapping ranges, a range across a cluster.
- [x] 2c Browser rows:
  - **An edit in the middle of a word**, "twelve" to "ten": "ten" and "grew ten percent" are found, the old text isn't, and the highlight runs across the PDF text and the edit.
  - **A whole-line edit and a turned text object:** found, with highlights in their frames.
  - **A text box** is found, also on an inserted blank page.
  - **Reruns:** Find runs again after an edit, an undo and a move on another page, without scrolling the desk or moving the current hit.
  - **A duplicated page** with an edit on one copy still finds the other copy's text.
  - **Redaction of object hits:**
    - two hits in one text box marked, then Apply: only those characters go, and the rest stays;
    - the saved file's characters (check_pdf.py with pdfium): the cut characters are absent and the rest present;
    - undo brings them back;
    - a duplicated page's marked text box is cut on both pages;
    - a mark drawn by hand over an object still deletes it.

Group 3, Text export and landing:
- [x] 3a E8's toasts, with browser rows:
  - a document with a page saved as a picture and a text box on it: the .txt holds the box's text, and the toast has the sentence;
  - a document whose every page is a picture and has no other text: the sentence, not the OCR pointer;
  - a document with no text: the OCR pointer, whose action opens the OCR group.
- [x] 3b Tour: TOUR_PAGES' Edit page says Find finds the text you added, and not the text an edit replaced. WinAnsi only (its unit row). Add the step on a line of its own: v1.7.0 edits the same page.
- [x] 3c Docs:
  - decisions.md: Claude's choices E2, E4's splice, E6 with M9's line, E8;
  - status.md: the "Hidden text is still selectable" gap closes; the Find gap shrinks to what isn't searched;
  - text-and-fonts.md: the covered characters, `ci`, the text layer, decomposed ligatures;
  - pdf-output.md: E6's Apply;
  - files.md, model.md (the cover's `ci`, a mark's `ot`);
  - extending.md if a hook or event changes;
  - testing.md;
  - README.md: What it does, moving any line from "Coming in version 2.0".
- [x] 3d Screenshots: a Find highlight across an edit in the middle of a line, and on a turned text object, at 1500 and 2560 px, light and dark.

Suites: unit, server and browser part runs while working; the full browser suite at the end of the lane. No new key, so the shortcut sheet is unchanged.

## Done
- Group 1 (1a to 1c): `coveredChars(items, covers, lines)` in streams.js's pure block (the third argument is the model's `lines`, which the ci route needs; no separate `pos`); `ci:[a,e]` (e exclusive) set in keepLine and deleted by unkeepAt; lineChars' entries carry `off`; `coveredOf(p,m)` (cached per page in a WeakMap) and `coverText(v)` / `uncoverText` / `coverTextKey` at the end of streams.js; CSS `cov-x` and `cov-i` before the CSS marker; `quadsOf(items,segs,cov)` with `cov` = the Map coveredChars returns (breaks quads at covered gaps even when the segs were already split, as markRange's are); markRange reads all of a span's text nodes; markDown and redDown pass `cov`. Unit rows: coveredChars (12) and quadsOf with cov (4). Browser rows: smoke.js 'The original text under a text edit can't be selected...' (part 1, before 'Creating form fields'), 21 checks, run in PDF.js 3 and 5; seen failing with coverText disabled (11 fail). page.py: `coveredChars,coveredOf,coverText,quadsOf` on a `__f` line of its own.
- Choices: the quads' text joins across a covered gap with no space (like the clipboard); an OCR word's box middle uses item.w scaled by the trimmed length (the saver uses w[3], unknown to the item); the cover key (coverTextKey) is separate from coverKey so hidKey doesn't change.

- Group 2 (2a to 2c) and 3a to 3c written. pageText(items,cov,splices) with `gap` (indices after a hole); rangeSegs splits on gap or a change of run, object pieces are `{o,c0,c1}`; cutRanges and textQuads (text.js, after caretAt) are pure and unit-tested (856 unit checks). Find: `pageData` (cache `Find.pages`, per page id, key = TextModel.key + coverTextKey + spliced objects), `pageHits`, `run(quiet)`, `again` (250 ms) on geom, restore and Viewer.refresh. Redact.markHits stores `ot`; Redact.cutText (streams.js) cuts at Apply; clonePage remaps ot[0]; addObjs drops ot. Export toasts (E8). Tour sentence, docs.
- Choices: a hit's text with object pieces is T.s.slice(a,b); `Find.hits[i].pdf` ({quads,text}) and `.objs` ([{id,a,b,quads,text}]) hold the parts; the quiet rerun picks the first hit at or after the old current one, else 0; rangeSegs splits only at a hole (T.gap), so a dropped double space inside a run doesn't split it.

- Check of step 2: a hit across the PDF text and an edit, Apply: the PDF part's mark (padded by 0.0001 of its size) overlapped the edit's first remaining character by 0.002 px and deleted the edit even with the tight test. Redact.mark now draws a tight object's line quads in 0.5 px from their ends (inQ); the new smoke row fails without it. Part 1: 547 passed, part 2: 750 passed, unit 856 (own runs).

- 3d: smoke.js's shotsFnd saves the two Find shots at 1500 and 2560 px, light and dark, with SHOTS=1 (shot-find-across-edit-<w>-<theme>.png, shot-find-turned-text-...). Part 1 passed (547).

- Check of step 3: docs/testing.md had no v1.7.2 entry and status.md's Export line didn't mention the Text export sentence: both added. The Text export rows fail on the old export.js (3 fail) and pass on the new (part 2: 750 passed). Shots looked right.

## Wrap-up (suite run)
- [x] build, unit, server, browser (mode 3), mode 5 parts 1 and 2; docs checked against the final code.
- Counts (own runs): unit 856, server 64, browser 1533 (mode 3, known failures none); mode 5 part 1: 547, part 2: 750.

## Review round 1
The lane's Opus review found six things (helpers/v172_review.md in the main session's folder); the findings and the main session's decisions are in its scratchpad file rv172_r1_fixes.md (the fix agents get its path).
- [x] R1 Apply: test the other marks against an object's remaining characters before cutting it; cut objects are skipped by mark() (must-fix, redaction leak)
- [x] R5 selRange(s): one range over all of a selection's ranges (Firefox splits it around covered text)
- [x] R2 pageText: a splice is looked up whatever `filled` says; pageData's `used` = the ids actually spliced (must-fix)
- [x] R3 undo and redo: the 'pages' rerun is quiet while History.restore runs (Find.restoring)
- [x] R4 quiet rerun: read the old hit at the end, match pages by id, the same hit first, else the nearest at or after
- [x] R6 redHit only on a hit's PDF quads
- [x] Suites (unit, server, browser mode 3) and docs

- Group A done: R1 (cutText judges the other marks against the characters that stay before cutting; cut objects go into Redact.cut and mark skips them; cutSpans in redact.js, redInQ shared; two smoke rows after 'a mark whose text changed...', both seen failing on the old streams.js, with Find's text at y 700 because Find doesn't find text over an old redbox: that is R6) and R5 (selRange in comments.js at the three places; smoke row with a stand-in two-range selection, seen failing with selRange returning the first range; Firefox not run). Docs: pdf-output.md, decisions.md, testing.md. Unit 856, part 1 passed.

- Group B done: R2 (pageText looks the splice up whatever `filled` says, adds a space between two; `spliced` set feeds `used`), R3 (Find.restoring set by the History.restore wrapper in redact.js; 'pages' then repaints and calls Find.again), R4 (old hit read at the end, pages by id, same hit first, else nearest at or after), R6 (redHit on the PDF quads only). 4 unit rows, 5 smoke rows in the Find section, all seen failing on the old redact.js. Unit 860, browser part 1 passed (556).

- Review round 1 suite run (own runs): unit 860, server 64, browser 1542 (mode 3, FOLIO_TIMEOUT=3000), 0 failed, known failures none. Docs (pdf-output.md Apply, decisions.md M9/E7, status.md, testing.md, text-and-fonts.md) checked against the round.

## Review round 2
Round 1's re-review (helpers/v172_rereview1.md in the main session's folder) upheld two should-fix findings and two nits, all to be fixed; the decisions are in the main session's scratchpad file rv172_r2_fixes.md. Main (v1.6.1) was merged in first, at ad2f28c (three one-line conflicts, both sides kept).
- [x] R7 cutText tests only the kept non-whitespace runs; the widened hand-mark row
- [x] R8 an object left whole by another mark is deleted in cutText itself
- [x] R9 Find's stale flag; hits moved to the new page objects after a restore; markHits searches first when stale
- [x] R10 the quiet rerun's fallback when the old hit's page is gone
- [x] Suites (unit, server, browser part 1 in both modes, part 3 in mode 3) and docs

- Round 2 group A done: R7 (cutText tests only the kept non-whitespace runs), R8 (cutText deletes the object itself when another mark touches its kept characters); smoke rows for 3 pt wider mark, 9 pt mark into the next word, and a narrow box with an overflowing kept letter. Docs: pdf-output.md.

- Round 2 group B done: R9 (Find.stale, again() wrapper over _again, Find.remap in the restoring 'pages' branch, async Redact.markHits that reruns Find quietly while stale, markNow does the marking), R10 (no old hit or its page gone: first hit at or after App.cur). Three smoke rows at the end of the pFnd2 section, seen failing on the old redact.js. Part 1 passed (562). Docs: text-and-fonts.md.

- Review round 2 suite run (own runs, FOLIO_TIMEOUT=3000): unit 860 passed (plus the 16 stamp rows, printed separately), server 64, browser part 1 562 in mode 3 and 562 in mode 5, part 3 mode 3 256; 0 failed, known failures none. Docs: decisions.md E7 and testing.md gained a line each; pdf-output.md and text-and-fonts.md already match.

## Review round 3
Round 2's re-review (helpers/v172_rereview2.md in the main session's folder) found the merge clean and upheld three should-fix findings in round 2's Find code and two nits; the decisions are in the main session's scratchpad file rv172_r3_fixes.md.
- [x] R11 the restoring 'pages' branch: paint and status, no show() (nothing scrolls on undo, redo or revert)
- [x] R12 a staleness generation: a run clears stale only if nothing went stale since it began
- [x] R13 markHits keeps the click's query, options and document, and marks only fresh, complete hits
- [x] R14 a row for remap itself
- [x] R15 pdf-output.md: a mark reaching into a kept word's line counts (doc only)
- [x] Suites (unit, server, browser part 1 in both modes) and docs

- Review round 3 group A done: R11 (restoring branch: paint, again, status; no show()), R12 (Find.sgen generation; runs clear stale only when it matches), R13 (markHits keeps query, options, docId or first page, bar open; 'Still searching' flash otherwise), R14 (rows for remap: seen failing with remap disabled), R15 (doc only, pdf-output.md). 7 smoke rows after stG3 in the pFnd2 section; the five for R11 to R13 seen failing on the old redact.js, the two remap rows on a build without remap. Part 1 569 passed. Docs: pdf-output.md, decisions.md E7, text-and-fonts.md.

- Review round 3 suite run (own runs, FOLIO_TIMEOUT=3000): unit 860 passed (plus the 16 stamp rows, printed separately), server 64, browser part 1 569 in mode 3 and 569 in mode 5; 0 failed, known failures none. Docs (decisions.md E7, pdf-output.md Apply, text-and-fonts.md) already match the round.

## Review round 4
Round 3's re-review (helpers/v172_rereview3.md in the main session's folder) upheld three small findings and two nits, each with an exact fix; the decisions are in the main session's scratchpad file rv172_r4_fixes.md.
- [x] R16 the R12 row: the second move lands after the box's page's hits are computed (a pageHits wrapper)
- [x] R17 typing marks the hits stale before the debounced search (input handler)
- [x] R18 the restoring branch cancels a run in flight (Find.tok++) before remap
- [x] R19 Find.soon does nothing once the bar is closed
- [x] R20 the document-switch row: a real switch, or the first-page check
- [x] Suites (unit, server, browser part 1 in both modes) and docs

- Review round 4 group A done: R16 (the R12 row's second move lands after the box's page's hits via a pageHits wrapper; Mark position fails alone with R12 reverted), R17 (input handler marks hits stale), R18 (Find.tok++ in the restoring branch), R19 (soon guarded by bar open), R20 (a real switch with Docs newBlank/activate and a gated pageHits; it passes on old code too, since docId was already checked, but now exercises the real park). Rows seen failing on old redact.js (R16, R17, R18, R19). Part 1 572 passed in mode 3; unit 860 ok.

- Review round 4 suite run (own runs, FOLIO_TIMEOUT=3000): unit 860 passed (plus the 16 stamp rows, printed separately), server 64 (one run failed a check that was itself flaky: it required the random cookie token not to contain the letters 'pw', the test key; it now compares the cookie with the key), browser part 1 572 in mode 3 and 572 in mode 5; 0 failed, known failures none. decisions.md E7 now mentions typing marking hits stale and the closed bar; text-and-fonts.md already matched.

## Review round 5 (the last before the release)
The re-review of round 4 (helpers/v172_r4_result.json in the main session's folder) found no defect in the product code. It upheld one finding in a row and reported one nit; the main session's decisions are in its scratchpad file rv172_r5_fixes.md (the fix agents get its path). Correction to round 4's note: the R20 row did not close its blank document (newBlank returns nothing); R21 fixes that (it now records App.docId after the switch, closes that document and its library record, and checks Docs.has is false).
- [x] R21 the real-switch row records the blank document's id after the switch, closes it (and its library record) once the original is back, and checks it is gone
- [x] R22 the typing row is a positive case: a box with 'zqxmarkq', Mark within the debounce makes exactly its one mark (fails when markHits gives up while stale, and with round 4's input-handler change reverted)
- [x] Release suites: unit, server, browser FULL in both modes; testing.md's Unit and Browser lines

- Review round 5 group A done: R21 (stH4 closes the blank document by its id and checks it is gone; seen failing with the close left out), R22 (stI1 is a positive case: a box 'zqxmarkq', hits made fresh before typing, exactly one mark with ot naming the box, stale false, one hit in the box, then undone; seen failing with markHits giving up while stale for that query, and with round 4's input-handler change reverted). Part 1 572 passed in mode 3; unit ok. Full release suites still to run.

- Review round 5 release suite run (own runs, FOLIO_TIMEOUT=3000): unit 860 passed (plus the 16 stamp rows, printed separately), server 64, browser FULL mode 3 1576 passed in 1405 s and mode 5 1576 passed in 2031 s; 0 failed, known failures none. A first mode 3 run (both modes at once, with another lane running) failed 1 check, CS8 (the Chrome-ink picture note's toast was not on screen when read; the pixels and picture were right), passed in mode 5 and on the rerun: a timing flake under load, not touched by this branch. Docs match the round (no product change).

## Next step
Opus re-review of the fix round (main session)

## Gotchas
- Redact.apply() in a browser row: don't await it in page.evaluate (it waits on a dialog); click the dialog's danger button.
- Mode 5's native selection ends a few characters early at line ends: the selection rows don't test the last characters.
- keepLine only keeps a line's end when the new characters are about as wide as the old: 'twelve' to 'twenty' covers 'lve' (the prefix 'twe' matches); 'twelve' to 'ten' covers up to the end of the line (b=0).
- TextModel's cache is keyed `src:si`, so duplicated pages share one model: `m._ft` and `m.byIdx` live on it.
- editRuns calls only `Viewer.refresh(p)`, with no 'geom' event, so a hook on 'geom' alone misses the first cover.
- The suite's existing waits on `#pages .pw .textLayer span` still find a hidden span: it stays in the DOM.
- `_ti` is the index into PDF.js's `tc.items`, which equals the model item's `idx`; `m.byIdx` maps it back (comments.js).
- TextModel.peek(p) is null after every 'reset', which a document switch fires; use TextModel.get.
- A mark on the PDF part of a spliced hit could, if its quads overlap the edit's box slightly, delete the edit as an object under a hand-style mark (only touching edges are safe).
- Find's text objects: locked and hidden ones are searched like any other.
