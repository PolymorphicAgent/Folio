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
- keepLine's body and the editRuns wrapper (streams.js);
- the text bar's font controls (text.js).

v1.9.0 later builds on this version's textQuads (E4).

**Plan review:** (filled in after the Opus plan review.)

## Decisions (the main session's; Claude's choices go into decisions.md as such)

- **E1 Covered characters.** A pure function, `coveredChars(items, pos, covers)`, sits in streams.js's "Content streams" pure block beside onBase and coverAt, which the harness already loads. It returns, for each text item, the covered UTF-16 ranges of its `str`. The rule is the saver's own (`pick` in PageOps' inPlace):
  - **Which covers count:** patches with `lines` and `rects`. Under-patches (`lines:[]`) and covers without rects cover nothing.
  - **A cover with `base`** tests each glyph's origin with `onBase(base, x, y, ws)`. `ws` is set for a whitespace cluster, so b[8] and b[9] count.
  - **An older cover without `base`** tests the glyph's middle with `coverAt([c], x, y)===0`. The middle is the origin, plus half the advance along the baseline, plus 0.35 em up, as csText places it.
  - **Glyphs:** a grapheme cluster (graphemeBounds) and a ligature glyph (U+FB00-06) each count as one glyph, covered whole or not at all.
  - **Coordinates:** page units relative to `p.view`, y down; the frame of TextModel items and of `base`.
  - **Positions (`pos`)** are computed by the caller, which isn't pure:
    - On a level line that keepLine can split, they are keepLine's own: lineChars refined by lineRefine with the PDF's font. A kept end then splits exactly where keepLine split it, since its reach is only 0.15 em and uAt's estimates can be off by more mid-line.
    - Elsewhere (turned lines, full-line covers, whose reach is 0.3 em or more) they are uAt's estimates.
    - A right-to-left glyph's origin is its left edge, the smaller of its two boundaries.
- **E2 The text layer.** A pass in streams.js, `coverText(v)`, works like redactText. Claude's choice of inline wrappers over positioned copies: PDF.js's span keeps its own transform and scaleX, so the uncovered words stay exactly where they were, the same in PDF.js 3.11 and 5.
  - **What it does to spans:**
    - A span whose characters are all covered gets the class `cov-x` (display:none, as red-x does).
    - A partly covered span keeps its geometry. Its text node is split into text nodes, with an `<i class="cov-i">` around each covered stretch. cov-i has `user-select:none` and `visibility:hidden`.
    - Selection, copying and `getSelection().toString()` skip the covered characters.
  - **markRange** (comments.js) reads every text node of a span. Each node's offset into the item's `str` is the length of the text before it in that span. Markup and redaction marks made from a selection then keep working.
  - **Undo first.** The pass begins by undoing its own work on the view: it unwraps cov-i and removes cov-x. Each run therefore starts from PDF.js's spans, after edits, moves, undo, redo and zoom alike.
  - **When it runs:**
    - on 'text' (a view's layer was built);
    - after Viewer.refresh when the page's cover key changed (the wrapper streams.js already has);
    - on 'restore' and on 'pages'.
  - **The cover key** is coverKey plus the rects of older covers.
  - **A view whose text model isn't loaded** loads it (TextModel.get), and applies the pass when it resolves, if the view still shows that page.
  - **OCR words** (the otext layer) get the same pass. Recognized text under an edit still stays in the saved file's invisible text: a gap in status.md, unchanged by this version.
- **E3 Find** (redact.js).
  - **pageText** takes the covered ranges and leaves those characters out. A hole between uncovered characters is a word break: "foo[covered]bar" isn't found as "foobar".
  - **The page text cache** is a Map keyed by the page's id, TextModel.key(p) and the cover key, cleared on 'reset'. It never lives on the model, which duplicated pages share.
  - **Folio's own text:** Find also searches every `type:'text'` object on the page: text objects, the edits' own text, and text boxes with or without a border. An object open in the editor is searched with its current text. These hits come after the page's PDF hits, in `p.objs` order. The searched text has newlines as spaces, so offsets stay those of `o.text`.
  - **Not searched** (a gap in status.md): comment notes, stamps, headers and footers, watermarks, field values, measurement labels.
  - **Hit shape:** hits keep `{p, quads, text}`. An object hit adds `o` (its id) and its range.
- **E4 `textQuads(o, a, b)`** lives in text.js, inside the stretch the harness already extracts (from `const lhOf` to `/* Characters the built-in`), or in a new pure block registered beside it. It is the one function from an object and a character range to quads on the page.
  - **One quad per line** of the layout, from layoutText's lines, starts and widths.
  - **x:** each line starts where textBody and the CSS place it: left, pad; centred, (w − width) ÷ 2; right, w − pad − width.
  - **y:** from the line's top to its bottom, pad + i × lh.
  - **Corners** are turned about the box's centre with boxPt, in the order TL, TR, BL, BR.
  - Find's highlights and its redaction marks both use it. v1.9.0 changes it in one place.
- **E5 Marking an object hit for redaction** (Claude's choice: deleting a whole text box for one marked word would surprise).
  - Redact.markHits stores the object's id, range and text on a mark made from an object hit: `o.ot=[id, a, b, text]`.
  - Apply then removes exactly those characters from the object's text, and the rest is laid out again. This holds while the object still has that text at that range.
  - Otherwise, and for marks drawn by hand, today's rule stays: an object under a mark is deleted.
- **E6 Find runs again** while the bar is open with a query (Find.soon). Besides 'pages', it reruns on 'geom', 'restore' and the Viewer.refresh wrapper, which cover edits, moves, undo and redo.
- **E7 Text export** (export.js). Its toasts are one short sentence each.
  - **Pages saved as a picture.** Such a page (edited PDF images, ink, redaction, a protected source) has no text of its own in the file. The export says so, using the writer's own counts (`pictured`, `locked`) in its report: "The text of 1 page saved as a picture isn't in the file." Claude's choice: the export is what the file holds, and text from before the picture could bring back what a redaction removed.
  - **The no-text toast** becomes one sentence pointing at OCR, such as "No text found: recognize text in the OCR group first.". Its action, "Open OCR", runs setGroup('ocr'). The old "comes in stage 6" goes.

## Checklist

Group 1, the covered characters and the text layer:
- [ ] 1a coveredChars (E1) and unit rows:
  - a level edit whose ends keepLine kept (reach 0.15 em, the whitespace flags);
  - a full-line edit;
  - a turned line;
  - an older cover by its rects, with glyph middles;
  - under-patches and covers without rects ignored;
  - clusters and ligatures whole;
  - right to left.
- [ ] 1b coverText (E2), markRange's text nodes, the cover key and the triggers.
- [ ] 1c Browser rows, in part 1 or part 2 beside the existing selection and Find rows, at 1400 × 900 (mode 5's native selection quirk, testing.md):
  - **A full-line edit:** its span is hidden; a selection across the line, copied, gives the text around it only (getSelection().toString() and the clipboard).
  - **An edit in the middle of a line, its ends kept:** the kept words can be selected and copied, the covered ones can't.
  - **Undo and redo:** undo brings the original back, selectable; redo hides it again.
  - **Markup:** a highlight made from a selection across a split span covers only the uncovered words.
  - **A duplicated page** edited on one copy only.
  - **OCR words** under a cover.
  - All of it also in a mode 5 part run.

Group 2, Find:
- [ ] 2a pageText's skip and the cache (E3); Folio's text objects in Find; textQuads (E4); E5's marks and Apply; E6's reruns.
- [ ] 2b Unit rows:
  - pageText with covered ranges (a hole is a word break);
  - textQuads: left, centred, right; wrapped lines; a range across lines; padding; a turned object;
  - E5's text removal if it has pure parts.
- [ ] 2c Browser rows:
  - **Text an edit replaced:** after an edit the old text isn't found and the new text is, its highlight in the text object's frame (a turned object too).
  - **Text boxes:** a text box's text is found.
  - **Reruns:** Find runs again after an edit, an undo and a move.
  - **Duplicated pages:** a duplicated page with an edit on one copy still finds the other copy's text.
  - **Redaction:** marking an object hit for redaction, then Apply, removes only those characters and leaves the rest of the object; a mark drawn by hand over an object still deletes it.

Group 3, Text export and landing:
- [ ] 3a E7's two toasts, with browser rows: the export of a document with a page saved as a picture, and of a document with no text (the action opens the OCR group).
- [ ] 3b Tour: TOUR_PAGES' Edit page says Find finds the text you added, and not the text an edit replaced. WinAnsi only (its unit row).
- [ ] 3c Docs:
  - decisions.md: Claude's choices E2, E5, E7;
  - status.md: the "Hidden text is still selectable" gap closes; the Find gap shrinks to what isn't searched; recognized text under an edit in saved files;
  - text-and-fonts.md: the covered characters and the text layer;
  - pdf-output.md: E5's Apply;
  - files.md, extending.md if a hook or event changes;
  - testing.md;
  - README.md: What it does.
- [ ] 3d Screenshots: a Find highlight on a turned text object, at 1500 and 2560 px, light and dark.

Suites: unit, server and browser part runs while working; the full browser suite at the end of the lane. No new key, so the shortcut sheet is unchanged.

## Next step
The Opus plan review (main session), then the lane.

## Gotchas
- TextModel's cache is keyed `src:si`, so duplicated pages share one model: `m._ft` and `m.byIdx` live on it.
- editRuns calls only `Viewer.refresh(p)`, with no 'geom' event, so a hook on 'geom' alone misses the first cover.
- The test suite's existing waits on `#pages .pw .textLayer span` still find a hidden span (it stays in the DOM), so don't remove spans.
- `_ti` is the index into PDF.js's `tc.items`, which equals the model item's `idx`; `m.byIdx` maps it back (comments.js).
