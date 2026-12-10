# v1.4.0 Text handled by grapheme clusters (feat/graphemes)

**Goal** (roadmap, v1.4.0): text handled by what the user sees as one character, so a cluster (a joined emoji family, a flag, a keycap, a skin tone, a letter with combining marks, a surrogate pair) is never split between runs, lines, an edit's kept start and end, a selection or a cut; widths measured per cluster; the save note counts clusters; printing and page-image export report the save notes too. Fixes S-chars-19 and C2-12. It is the base for v1.4.1 (picture glyphs).

Plan: the roadmap's v1.4.0 section as corrected by the decisions and roadmap changes below, mapped to the code on main at 75861e1 by a code map and an Opus planner (2026-12-10). src/ line numbers are as of 75861e1 (main 22f43e8 changed no src file); tests/ files moved with v1.1.1's merge, so find places in them by content. Earlier steps' commits move lines a little.

**Runs beside:** v1.5.0 (feat/paste-pointer) in `.worktrees/feat-paste-pointer`. It changes `pasteText` in text.js (a second argument `c`, placement at the pointer) but leaves its 20,000-character cut line alone: change only that cut (G12). It also adds names to page.py's `window.__f`, harness registrations to tests/run_unit_tests.py, a smoke.js section, and lines in status.md, files.md, decisions.md, extending.md and testing.md. Add your own lines and names on their own, so the merge only has to combine both.

## Decisions (the main session's; Claude's choices go into decisions.md as such, the user can change them)

- **G1 The iterator's contract** (src/core.js, a pure block): (a) `graphemes(s)` returns an array of cluster strings that join back to `s` exactly. (b) `graphemeBounds(s)` returns the UTF-16 boundary offsets `[0,…,s.length]`. (c) `graphemeSnap(s,i)` returns the largest boundary <= i (clamped to 0..s.length). (d) `graphemesRx(s)` is the regex fallback, exported so tests can call it directly (Node and Chromium always have Intl.Segmenter, so the normal path never reaches it). (e) The exact fast path: a string with no character from U+0300 to U+FFFF (surrogates included) and no CR is one cluster per UTF-16 unit, so `s.split('')` is the answer (every grapheme rule that joins, CR+LF, marks, ZWJ, RI pairs, variation selectors, lies at or above U+0300). (f) A bounded Map cache (cleared at about 2000 entries) for strings that miss the fast path; one lazily created `Intl.Segmenter(undefined,{granularity:'grapheme'})`, null where Intl.Segmenter is missing. Always `String(s??'')`; never throws on lone surrogates (a lone surrogate is its own cluster). **UTF-16 offsets stay the unit everywhere** (layoutText.starts, caretAt, the textarea's selection, editSpan and keepLine, lineChars): the iterator only says where the boundaries are.
- **G2 A partly covered cluster** (Claude's choice): a cluster goes to the PDF's own font only if the font has every code point of it (`pfHas(I,g)`), to the twin only if the twin has every code point (`twHas(T,g)`), and otherwise to the standard font as a whole. The same predicates in txRuns, pfShow, pfWidth, pfCover and pfPick, so the screen draws what the layout measured and the writer writes; v1.4.1's mixedRuns reuses them.
- **G3 The NFC form on writing** (Claude's choice): when the writer meets a cluster the standard fonts can't hold, but whose NFC form is one WinAnsi character, it writes that form (a decomposed é saves as é instead of "e?"). o.text is never normalized, since offsets depend on it. unsavable() uses the same test, so the panel's warning, the written text and the save note agree.
- **G4 One "?" per cluster:** PdfWriter.clean and unsavable() work per cluster through one pure helper (`stdText(s,ok)` in save.js's writer-math block): one "?" per cluster that isn't savable, and notes.chars counts clusters (a joined family: 7 → 1). No split/join over cluster strings (a base emoji is a substring of its skin-tone form).
- **G5 Printing and export report the "?":** Exp.doc(pages,label,out) hands back Out.build's notes through `out.notes` (callers that pass nothing see no change). Print (after window.print() returns; toasts don't print, head.html hides `body>*` in print media) shows a note only when characters became "?": "N characters the standard fonts can't show printed as “?”." Page images and Text export add the same note to their own toast ("became “?”"). Extract and Split already report through Out.report; Images export is unchanged (no text reaches it). The pictured, locked and under sentences don't apply to a print or a page image and aren't shown there (Text export may add the "under" sentence, since that original text is in the .txt). Claude's choice for the wording and when it shows.
- **G6 PageOps.inline's advance:** runShow's std branch records the text it actually wrote (`r.out`), and inline's width, Tc and Tw loop runs over `r.k==='std'?(r.out||''):r.s`, so the advance matches what the PDF draws and the rest of the PDF's line doesn't shift. own and twin runs keep their per-code-point loop.
- **G7 editSpan** snaps its kept start and end down to offsets that are grapheme boundaries in both the old and the new text, still in UTF-16 counts (`while(a>0&&!(isB(t0,a)&&isB(t1,a))) a--; while(b>0&&!(isB(t0,n-b)&&isB(t1,m-b))) b--;`), which keeps a+b<=min(n,m); keepLine's indexes are untouched. Code-point snapping isn't enough (it still cuts ZWJ sequences).
- **G8 The PDF's own line, per character:** lineChars gives every unit of a multi-unit cluster its first unit's x0 and its last unit's x1, so unkeepAt's centers can't separate them; lineRefine skips a run that holds a multi-unit cluster, so refinement never undoes the grouping; comments.js pfx gives a cluster's width to its first unit and 0 to the rest, and charAt steps over cluster boundaries only, so selection, markup and Find never put a boundary inside a cluster. Write the grouping as a small pure helper (`groupClusters(C,text)`) in the content-streams pure block if lineChars itself can't be reached from the harness.
- **G9 glyphMin** counts non-space clusters before the ligature reductions: identical for BMP text, and it only affects covers made from now on (stored covers keep their base[5]).
- **G10 pfCover's denominator** becomes clusters, which moves PdfFonts.adopt's 0.9 threshold for text with emoji or marks (identical for WinAnsi text): noted in docs/notes/text-and-fonts.md.
- **G11 tokens()** never breaks between a space or hyphen and a following mark, ZWJ or variation selector (only checked when the string fails the fast path).
- **G12 Cuts snap to clusters:** pasteText's 20,000-character cut (text.js:609, `t.slice(0,graphemeSnap(t,20000))`), the stamp text's 60 (forms.js:295, 349), and the History labels' 40 (forms.js:73, fillsign.js:327; cosmetic, one-liners); formsave.js wrapField's long-word loop walks clusters. TextEdit.start snaps the initial caret (text.js:470), which covers every caller (double-click, editAt, editRuns).
- **G13 Right-to-left text:** caretAt still measures logical prefixes, so a click inside a right-to-left run lands mirrored within the run, as today; the editor's own caret movement and deletion are the browser's. Recorded in status.md (caretPositionFromPoint on the .tx element is a possible later fix).
- **G14 A trailing joiner is never trimmed off:** already true of the existing `/\s+$/` and trimEnd trims (none matches U+200D, U+200C, U+200B, U+FE0E or U+FE0F); a regression row guards it, and it carries to v1.4.1 as a constraint (invisible characters are dropped per cluster after segmentation, never by stripping U+200D from the text).
- **G15 No tour or shortcut-sheet change:** nothing new is visible to teach (the emoji step belongs to v1.4.1) and there's no new Keys.bind.
- **G16 Tests use long-stable sequences only** (Node's ICU and Chromium's can differ on new emoji and Unicode 15.1 Indic conjuncts): 👨‍👩‍👧‍👦 (1F468 200D 1F469 200D 1F467 200D 1F466), 🇺🇸🇩🇪, 1️⃣, 👍🏽, e+U+0301+U+0323, the tag flag 🏴 (1F3F4 E0067 E0062 E0065 E006E E0067 E007F). Write them as JS escapes in the test files.

## Roadmap changes (write them into the roadmap's v1.4.0 section in step 4)

- "pfRuns" → pfRuns deleted (dead code, pdffonts.js:71, called only by a unit test); txRuns is the splitter. pfPick and PageOps.inline join the list (G6).
- The iterator's contract (G1): UTF-16 offsets as the shared unit, the exact fast path below U+0300, the cache, graphemesRx exported; it lives in src/core.js.
- editSpan snaps in both strings (G7); the partly covered cluster rule (G2).
- Added to the list: tokens() (G11), lineChars, unkeepAt, lineRefine and comments.js pfx/charAt (G8), glyphMin (G9), TextEdit.start, pasteText's and the stamp text's cuts, wrapField (G12).
- "unsavable() counts clusters" → unsavable() and PdfWriter.clean work per cluster through one pure helper (G4); the NFC form (G3).
- "Printing and page-image export report the save notes" → Print, Page images and Text export report the characters that became "?" (G5); Extract and Split already did.
- RTL (G13); the trailing joiner (G14).

## Implementation notes (gotchas)

- Segment the whole string you measure (the trimmed line in caretAt, each string in editSpan), never a prefix: segmenting `'a\uD83D'` gives a lone unit, and boundaries depend on context (e vs e+U+0301, RI pairs, ZWJ).
- The harness's Measure stub (tests/run_unit_tests.py, `const Measure={w:(s,o)=>[...s].length*0.5*o.size,...}`) counts code points: make it `graphemes(s).length*0.5*o.size`. Run the unit suite once before and once after that change alone: every row must stay green (identical for ASCII).
- Register the core block in build_harness with `between(core,'/* ===== Graphemes (pure','/* ===== end of graphemes')` next to `func(core,'rotVec')`. unsavable() and CP1252 sit after the text.js extract's end marker ('/* Characters the built-in'): register `cline(text,'const CP1252=')` and `func(text,'unsavable')` (or move CP1252 into save.js's writer-math block beside winOk and keep one copy).
- page.py's `window.__f` lacks graphemes, graphemeBounds, caretAt, unsavable and Exp: add them (and any other name your checks need).
- Caret rows must accept a set of offsets (0 or 2 around an emoji, never 1): ties are broken by the strict `d<best`.
- Per-keystroke cost: every input re-lays out, and objects in a PDF font or twin measure through txRuns for every fits() candidate. The fast path and the cache keep ASCII and WinAnsi text off Intl.Segmenter. A browser check times 50 keystrokes in a 5,000-character text with an emoji per line (record the before and after in the note; it must not be dramatically slower).
- Existing rows that must stay unchanged: the wrapping rows (starts [0,10,20,31,42,47,48], Supercal|ifragili|stic, caret 12), editSpan's rows, txRuns('45!'), the writer-math rows, the tour checks; the keepLine and inPlace browser sections; the 6-page print check.

## Checklist

### Step 1: the iterator, and text objects' wrapping and caret
- [ ] A1 src/core.js: the pure block `/* ===== Graphemes (pure, unit-tested) =====` … `/* ===== end of graphemes =====` after the utilities, with GFAST (`/^[^\r̀-￿]*$/`), the lazy Segmenter, graphemesRx (a `u`-flag alternation: `\r\n`, an RI pair, then any code point followed by any number of `[\p{M}\p{Emoji_Modifier}︀-️‌\u{E0020}-\u{E007F}\u{E0100}-\u{E01EF}]` or `‍\p{Extended_Pictographic}?`; lone surrogates match as one code point), graphemes, graphemeBounds, graphemeSnap (G1).
- [ ] A2 tests/run_unit_tests.py: register the block; the cluster-aware Measure stub (run before and after).
- [ ] A3 text.js breakLong (98-102): `for(const ch of graphemes(t))`.
- [ ] A4 text.js tokens() (81-93): no break before a mark, ZWJ or VS (G11).
- [ ] A5 text.js caretAt (195-202): loop over graphemeBounds(line), `L.starts[li]+bestB`, strict `d<best` kept.
- [ ] A6 text.js:470 TextEdit.start snaps the caret (G12).
- [ ] A7 The cuts: pasteText's 20,000 (text.js:609), the stamp text's 60 (forms.js:295, 349), the History labels' 40 (forms.js:73, fillsign.js:327), formsave.js:51 wrapField per cluster (G12).
- [ ] A8 page.py `__f` gains graphemes, graphemeBounds, caretAt.
- Checks: unit, the iterator tables (G16 sequences; `'a\uD83D'` → ['a','\uD83D']; '\r\n' → 1; a trailing ZWJ stays in its cluster), the same table through graphemesRx, joining graphemesRx(s) gives back s for strings with lone surrogates, graphemeBounds and graphemeSnap on each. Unit, layout: a narrow box (w=20, size 10) with a long token of families, flags, keycaps and e+U+0301: no line starts with U+200D, U+FE0F, U+20E3, a combining mark, a low surrogate or the second RI of a pair, and the lines rejoin to the text; 'word-́x' doesn't break before the mark; a text ending in ZWJ or FE0F comes back intact (G14); a WinAnsi paragraph lays out identically with the Segmenter and with graphemesRx forced; the existing rows unchanged. Unit, caretAt: on 'a😀b' every click x from 0 to 15 gives an offset in {0,1,3,4}; the family gives 0 or 11 only; 'éx' gives 0, 2 or 3; the flag pair 0, 4 or 8. Browser (a new smoke.js section): mkText in a 40 pt box, keyboard.insertText of 👨‍👩‍👧‍👦🇩🇪1️⃣: lines rejoin and none starts with a joiner, mark or low surrogate; a double-click in the middle of the emoji puts selectionStart in graphemeBounds(text); typing a letter leaves no lone surrogate (`/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/`); pasting 20,001 characters ending in emoji cuts at a boundary; the keystroke timing. node --check tests/browser/smoke.js; bash build.sh.

### Step 2: PDF-font helpers and the PDF's own text
- [ ] B1 pdffonts.js pure block (10-112): pfHas and twHas (G2).
- [ ] B2 txRuns (101-111) per cluster: own if pfHas, twin if twHas, else std with `w=std(g)` for the whole cluster; same-k runs merged as today.
- [ ] B3 pfShow (39), pfWidth (41), pfCover (43, over non-space clusters), pfPick (60, code points of pfHas clusters only) per cluster; delete pfRuns (71-78) and split the combined unit assertion that calls it into pfShow, pfWidth and pfCover checks. text.js:33: the std callback's parameter renamed to g.
- [ ] B4 runShow's std branch sets `r.out`; PageOps.inline's loop uses it (G6).
- [ ] B5 streams.js editSpan (356-361) snaps in both strings (G7), with a comment on the contract.
- [ ] B6 streams.js lineChars (889-907) groups clusters; lineRefine (911-923) skips runs with multi-unit clusters (G8).
- [ ] B7 streams.js glyphMin (409-415) counts non-space clusters (G9).
- [ ] B8 comments.js pfx (71-79) and charAt (95) per cluster (G8).
- Checks: unit, txRuns('45!') unchanged; the family → one std run with std() called once with the whole string; 'é' (e+U+0301) with I holding e only → one std run, with both → own, a twin holding both → twin; pfCover on 'A👨‍👩‍👧 B' counts 3 clusters; pfShow keeps a partly covered cluster as typed; pfPick ignores the code points of partly covered clusters; the split pfShow/pfWidth/pfCover checks. Unit, editSpan: 'a😀'→'a😁' [1,0]; '😀b'→'😁b' [0,1]; the family with its last member changed → a=0; '🇩🇪x'→'🇩🇰x' [0,1]; 'xe'→'xé' (decomposed) [1,0]; a boundary in only one string; t1.slice(a,m-b) never holds a lone surrogate; the existing rows unchanged. Unit, comment geometry: str 'a😀b' with charW=()=>1: pfx [0,1/3,2/3,2/3,1] and charAt never returns 2; glyphMin('a😀 b')===3, ASCII and ligature rows unchanged; groupClusters. Browser (garden.pdf, as the keepLine checks do): insert '😀' mid-word in a line and close: the kept start and end stay, the new text object holds only the new characters with no lone surrogate, and after saving pdfium's boxes for the characters after the edit start at or after the edit's end; the line's text extraction; the ASCII keepLine checks stay green.

### Step 3: the writer's "?" per cluster, unsavable(), the notes in printing and export
- [ ] C1 save.js writer-math block (8-160): winOk and stdText(s,ok) → {text,n} (G3, G4): tabs to spaces; a winOk cluster kept; else its NFC form if winOk; else "?" and n++; then the `ok(cluster)` encode test as the safety net, per cluster.
- [ ] C2 text.js unsavable(s) (205-209): the distinct clusters that fail both winOk and the NFC test; the panel warning (text.js:440-441) keeps `slice(0,5).join(' ')` over clusters. Register CP1252/unsavable in the harness (see the notes).
- [ ] C3 save.js PdfWriter.clean (664-669) through stdText with the font's encode test; notes.chars += n. Callers unchanged.
- [ ] C4 save.js Out.report (838-845): split out `noteBits(n)` (sentences) and `Out.charNote(n,verb)`; Save, Extract and Split unchanged.
- [ ] C5 export.js Exp.doc(pages,label,out) (14-20); Exp.pageImages and Exp.text add the note (G5).
- [ ] C6 print.js Print.run: `const nt={}`, Exp.doc(…,nt), the note after window.print() returns, only when chars (G5).
- [ ] C7 page.py `__f` gains unsavable and Exp.
- Checks: unit, stdText on 'A👨‍👩‍👧 Ł🇩🇪 1️⃣ 👍🏽' gives n=5 with "?" at each cluster's place; 'é' → 'é' with n=0; '\t' → ' '; a base emoji next to its skin-tone form → two "?"; ASCII and WinAnsi strings unchanged with n=0; unsavable gives one entry for a family and none for 'café €—'; the writer-math rows unchanged. Browser: a text object with '👨‍👩‍👧 Ł x': the panel's warning lists 2 entries; Download's toast says 2 characters became "?" and pdfium reads '? ? x'; a twin object with the same text keeps Ł. Print with window.print stubbed (the existing print check's pattern): the note appears for the emoji document and nothing for the existing 6-page print check; Exp.pageImages with Save.file stubbed: its toast carries the note; Exp.text: the .txt holds "?" and its toast carries the note.

### Step 4: docs, screenshots
- [ ] D1 docs/notes/text-and-fonts.md: "Grapheme clusters (v1.4.0)": the iterator and its fast path, UTF-16 offsets as the shared unit, the partly covered cluster rule, editSpan snapping, lineChars grouping, inline using written text, stdText (one "?" per cluster, the NFC form), pfCover's denominator, RTL, the trailing-joiner constraint for v1.4.1.
- [ ] D2 docs/files.md (core.js: the graphemes block; pdffonts.js: pfHas, twHas, pfRuns removed; save.js: winOk, stdText, noteBits, charNote; export.js: Exp.doc's out; streams.js: groupClusters if added), docs/extending.md (the convention: anything that splits, cuts, measures per character or places a caret uses graphemes()/graphemeBounds(), never for-of or an index walk), docs/model.md (o.text offsets stay UTF-16).
- [ ] D3 docs/status.md (clusters never split by wrapping, the caret, edits, selection or cuts; the save note counts characters as seen; print, page images and text export report it; RTL caret mirrored), docs/testing.md (the cluster-aware Measure stub, graphemesRx tested directly, the new `__f` names, the real unit count), docs/decisions.md (Claude's choices G2, G3, G5), the roadmap's v1.4.0 section (the roadmap changes above). The tour and the shortcut sheet are unchanged (G15): say so under Done.
- [ ] D4 Screenshots: the text panel's warning listing a family emoji as one entry; the print note toast and the page-image toast, in a normal and a very wide (about 2400 px) window.

## Wrap-up
- [ ] Build, unit, server and browser suites on the final code; counts recorded here.
- [ ] Docs checked against the code.
- [ ] Opus review (main session).
- [ ] Release prep (main session; ticks S-chars-19 and C2-12 in docs/audit-2026-12.md).

## Checkpoint 2 items for the user (only what Claude can't test)
Typing emoji with Windows' emoji panel (Win+.) and an IME in real Chrome and Opera; the caret in Hebrew or Arabic text (mirrored within the run, as before); printing a document with an emoji to a real printer or Save as PDF; Firefox and Safari; the homelab page.

## Done

## Next step
Step 1 (A1 to A8).

## Gotchas
