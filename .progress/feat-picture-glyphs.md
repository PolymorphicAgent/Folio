# v1.4.1 Emoji and every script saved as picture glyphs (feat/picture-glyphs)

**Goal** (roadmap, v1.4.1; the user's choice for main issue 3, docs/decisions.md 'Characters the fonts can't hold'): emoji and any character the fonts Folio writes with can't hold are saved as they look on screen, as picture glyphs in Type3 fonts, instead of "?". Color emoji keep their colors, other scripts take the text color, and the text stays searchable and copyable. It covers text objects (the PDF's own text edited in place included), text boxes, the header and footer, watermarks and stamps. Measurement labels are WinAnsi by construction and keep clean() (Q7); form fields follow in v1.4.2. Fixes S-chars-15; S-chars-14 was fixed by v1.4.0 and is ticked with this version.

Plan: the roadmap's v1.4.1 section as corrected by the decisions and roadmap changes below. Five Sonnet readers mapped the code at 9e51c98 (v1.4.0 merged) and an Opus planner checked the map. The main session probed how pdfium, PDF.js 3.11 and PDF.js 5 extract text from Type3 picture glyphs (Q4). An Opus plan review (three lenses: writers and layout, Type3 and readers, tests and feasibility; 43 findings, 42 upheld by skeptics, several backed by probes of their own) then corrected the plan into what follows. src/ line numbers are as of 9e51c98. The probe scripts were in the main session's scratchpad (t3probe/, rev_t3/, rvT/); they may be gone, and nothing here depends on them.

**Runs beside:** v1.5.1 (feat/page-clipboard, .worktrees/feat-page-clipboard) is finishing its review and may merge into main while this lane runs; the main session then merges main into this branch. It touches organize.js, a new pageclip.js at the end of build.sh's ORDER, objects.js's paste listener and isFolioStamp, forms.js's FormNames, library.js, docs.js, save.js's writer base (which source's catalog a download keeps), its own smoke.js section in part 3, harness rows and page.py names. Keep out of those. Put your glyphs.js entry in ORDER, your harness registrations, page.py names and smoke.js sections on lines of their own.

## Decisions (the main session's; Claude's choices go into decisions.md as such, the user can change them)

- **Q1 What becomes a picture** (`picUnits(line,has)`, pure, in save.js's writer-math block after stdText):
  - `has(g)` says a font the object is written with holds the cluster. For objects in the standard fonts it is `stdCluster(g)!==null` (save.js:167-176). For objects with a PDF font, a twin or a user font it is `pfHas(g)||twHas(g)||stdCluster(g)!==null`, with the fonts the object really uses (Q6). A cluster holding a code point of a shaping or right-to-left script is never "had": pfHas and twHas exclude it (Q6), because Folio writes glyphs one by one without shaping.
  - The rules apply in this order: controls and invisibles, right-to-left stretches, shaping runs, gaps (outside stretches), per-cluster pictures, text. Units are `{k:'text'|'pic'|'gap'|'drop', s (the text, logical), d (the string drawn on the canvas), rtl (true for a stretch)}`.
  - **Right-to-left stretches** (Hebrew, Arabic, Syriac, Thaana, N'Ko, Samaritan, Mandaic, Adlam, Hanifi Rohingya and the like). A stretch starts at the first strong R or AL character, or AN character (bidi classes). It ends just before the first strong L character after the last R, AL or AN character, or at the line's end. Only trailing whitespace is trimmed off. Everything in between is part of the stretch: digits, '%', separators, brackets, neutrals, emoji, a Latin word between two right-to-left words, and space-like characters. The canvas then sees the same context as the line: a strong L, or the line's own start and end, on both sides, all L because Folio's text is a left-to-right paragraph. So every character resolves as it does on screen ('שלום 50%' keeps its '%', 'שלום (123)' its brackets, and 'שלום abc 123' ends the stretch at ם).
    - A line holding RLM (U+200F), ALM (U+061C) or an explicit embedding, override or isolate (U+202A-202E, U+2066-2069) is one stretch. It runs from the first such character, or the first R, AL or AN if that comes first, to the line's end.
    - Inside a stretch, bidi controls stay in d (they change what's drawn) and out of its text (Q4).
    - A soft-wrapped paragraph's bidi context across the wrap isn't seen by the canvas (each line is drawn alone): accepted.
  - **Shaping scripts** (Devanagari and the other Indic scripts, Sinhala, Thai, Lao, Khmer, Myanmar, Tibetan, Mongolian, Javanese, Balinese and the like): a run of one script within a word is one unit, with its joiners, its marks and the characters its Script_Extensions include (the dandas). Use Unicode property escapes (\p{Script=…}, \p{scx=…}).
  - **Other clusters the fonts lack** (emoji, CJK, and extended Latin, Greek or Cyrillic a font lacks): one unit per cluster, so repeats share a glyph.
  - **Space-like characters** (\p{Zs} other than U+0020 and U+00A0: U+1680, U+2000-200A, U+202F, U+205F, U+3000) become `gap` runs outside stretches (Q5). Inside a stretch they are drawn as part of it.
  - **Dropped**, never a picture or "?":
    - U+200B, U+2060, U+FEFF, U+2028, U+2029, and C0/C1 controls other than tab and newline;
    - U+200E (LRM is strong L, so it can end a stretch; inside one it stays in d);
    - outside the stretch rule above, U+200F, U+061C, U+202A-202E and U+2066-2069.
    - A run of only these writes nothing. stdText turns a control into "?" today and picUnits drops it, so such a line loses its "?" and its note. That is the one exception to the golden guard (Q7).
    - ZWJ, ZWNJ and variation selectors stay in their cluster for drawing.
    - Tab and newline are handled as stdText handles them (check it, and write a row for each).
  - **A quick exit** keeps plain text fast. A line is one text unit when stdText's count is 0 and nothing is at or above U+0590 outside WinAnsi's punctuation (controls make the count non-zero, so they never take it).
- **Q2 Drawing a picture:**
  - **The canvas:** one of its own (never Measure.ctx: Measure.last would go out of step, text.js:26-30), `getContext('2d',{alpha:true,willReadFrequently:true})`.
  - **Font:** the object's own stack at the drawing size, through `Measure.specAt(o,px)` beside Measure.spec (text.js:25, fixed at 100px). When Q6 leaves the PDF font out, the stack is without it.
  - **Canvas settings:** direction 'ltr', textAlign 'left', textBaseline 'alphabetic', textRendering 'geometricPrecision'. `ctx.lang=document.documentElement.lang||'inherit'` where `'lang' in ctx` (it is 'inherit' by default and follows html lang=en anyway). fontKerning matches that writer's screen text: 'none' for text objects and text boxes (head.html:383, text.js:27), the browser default for the header and footer (.hf-t), watermarks (.wm-t) and stamps (SVG text, forms.js:257-263). Check each.
  - **Fonts loaded:** `await document.fonts.load(spec, unit string)` per unit before drawing. Fonts.need loads the whole text, but it isn't awaited and it de-duplicates on its first 40 distinct characters.
  - **Style objects:** non-text writers pass one. The header passes {font:hf.font}, the stamp's name {font:'sans',bold:true} and its line {font:'sans'}, watermarks {font,tw,bold}.
  - **Size:**
    - `ppem = max(256, 3 × the size in points the text is used at)`, lowered until width × height ≤ 4,000,000 px and each side ≤ 16,384 px.
    - Never under 64. A unit that can't meet both caps at 64 (a stretch over about 256 em) falls back to "?", counted in notes.chars.
    - The glyph key holds the style, the kerning, a size bucket (ppem rounded up to 256, 384, 512, 768, 1024, …) and the string.
  - **Color or plain** (Claude's choice):
    - The test: draw twice, fillStyle black then white. Take the pixels with alpha ≥ 128 in both passes. A pixel "keeps its color" when its largest RGB channel difference between the two passes is at most 48 (getImageData is unpremultiplied). The glyph is in color when more than 10% of those pixels keep their color. Probes measured about 100% for emoji, including dark ones, and 0% for plain glyphs, flags on Windows included. The classifier is a pure function of the two RGBA arrays (colorOf, B1).
    - Color glyphs: d0, RGB from the black pass with an 8-bit SMask from its alpha.
    - Plain glyphs: d1, a 1-bit image mask from alpha ≥ 128 that takes the text color. Sample 0 paints (the default Decode, so no /Decode entry), rows are padded to whole bytes, and the dictionary has /ImageMask true and /BitsPerComponent 1 (packMask and maskDict, B1).
    - A color font's layers drawn in the foreground color come out as in the black pass (accepted).
  - **Packing:** trimmed to the ink, packed and flate-compressed at first use, then registered at once; the canvas is cleared. Blank ink or an exception falls back to "?", counted; a save never fails because of a picture.
  - **Cache:** bitmaps are cached across builds by key, in a bounded map (for example 2,000 glyphs), so Print, Page images and Text export after a download draw nothing again. The PDF objects are made per build.
  - **Flags:** Segoe UI Emoji has none, so on Windows a flag is two letters drawn plain, a d1 picture in the text color (a probe confirmed this).
- **Q3 Type3 pools** (a new src/glyphs.js):
  - **Codes:** 254 glyphs per pool, codes 1-31 and 33-255 (0 and 32 are left out because word spacing applies to 32). A pool's ref is reserved with ctx.nextRef() when it opens, as twinFont does (pdffonts.js:274-278). One pool series per writer, shared by every page and appearance stream that uses it.
  - **Units stay whole:** a unit's glyphs (the picture, its tail, its slices) are allocated together. When the current pool has fewer free codes than the unit needs, a new pool opens first, so a unit never straddles two pools. The run writer checks this and writes a Tf per pool if it ever happens.
  - **The font dictionary:**
    - FontMatrix [0.001 0 0 0.001 0 0], Widths in thousandths (0 for unused codes);
    - a real FontBBox, the union of the glyph boxes (an all-zero box makes PDF.js compute boxes per character);
    - FirstChar and LastChar, and an Encoding with Differences;
    - its own /Resources with its glyph images (bareNames treats a Type3 font without Resources as using the page's: streams.js:443);
    - a ToUnicode CMap with the 1-byte codespace <00> <FF>, in ASCII text (ctx.flateStream turns strings into bytes by charCodeAt);
    - a marker by which redaction recognizes Folio's pools (for example `/Name /FolioPics1`, since a Type3 font may carry /Name).
    - Folio's own reader depends on the uniform matrix: csText reads Type3 widths as Widths × FontMatrix[0] (streams.js:474).
  - **CharProcs:** a d1 CharProc sets no color and holds exactly one image-mask Do inside q/cm/Q, with a box that encloses the image. A d0 CharProc draws the RGB image with its SMask. A tail glyph is "2 0 d0" and draws nothing.
  - **picsDone** wraps twinsDone, which stays synchronous (save.js:835 doesn't await it; ocr.js:671-672 wraps it too, without returning). It only assembles the font dictionaries and ToUnicode streams, inside try. On failure it assigns a minimal valid Type3 dictionary, so no reserved ref is left unassigned.
- **Q4 What a picture's text is (ToUnicode).** From the main session's probe (2026-12-10: hand-made Type3 files read with pypdfium2 4.30, pdfjs-dist 3.11.174 and 5.7.284) and the plan review's probes:
  - **a. Per-cluster text.** Each cluster's text is built in logical order, before any reversal:
    - NFC;
    - variation selectors (U+FE00-FE0F, U+E0100-E01EF), tag characters (U+E0020-E007F) and Q1's dropped set removed;
    - Zs characters written as U+0020;
    - a ZWJ or ZWNJ at the unit's logical end dropped.
    - A glyph's text never starts with whitespace: leading whitespace is left out of the text and stays in the picture.
    - Why: PDF.js drops a glyph's whole text when it ends with a format character (Cf), and treats one starting with whitespace as a space. So ❤️ maps to ❤, and a keycap to its digit and U+20E3.
  - **b. Right-to-left stretches map in visual order**, the characters as they appear on screen from left to right. In logical order they came out backwards in pdfium, PDF.js 3.11 and PDF.js 5, and a logical /ActualText changed nothing in any of the three, so none is written.
    - Finding the visual order needs no bidi code. Put the stretch in a hidden span: the object's font, dir ltr, white-space pre, visibility:hidden and position:absolute off-screen (never display:none, under which Range.getClientRects returns nothing). Order its clusters by the left edge of Range.getClientRects, then reverse the characters of each BMP right-to-left cluster.
    - **Brackets** (Claude's choice): inside a right-to-left cluster, Bidi_Mirrored characters (( ) [ ] { } < > « » ‹ › and the like) are written mirrored, as drawn (mirrorRtl, A2). pdfium mirrors them back when it extracts, and so very likely does Acrobat; pdfium is the viewer in Chrome, Edge and Opera, the user's browsers. PDF.js doesn't mirror, so Firefox and Folio's own Text export and text layer show them swapped: a known limit.
    - **Astral right-to-left scripts** (Adlam, Hanifi Rohingya and other code points above U+FFFF with bidi class R or AL): the readers treat surrogates as L and don't reverse them. So a stretch made only of such clusters maps in logical order; in the probe, Adlam came out right in all three readers only that way. Known limits: a stretch that mixes them with BMP right-to-left text, and an astral stretch long enough to be sliced.
    - **Emoji and other astral characters inside a right-to-left stretch:** pdfium on Windows drops them whatever the mapping. Swapping the surrogates fixes pdfium but turns PDF.js's text into garbage, so keep the mapping and record the limit. Checks assert pdfium by the right-to-left words only, never that the emoji is missing.
  - **c. Marks.** PDF.js (3.11 and 5) classifies a glyph's text with /^(\s)|(\p{Mn})|(\p{Cf})$/u. The middle group has no anchor, so a glyph whose text holds a nonspacing mark anywhere counts as a zero-width diacritic: no width, no new-line test, and glued to the text item before it. That is nearly every Devanagari and Thai word, and Arabic or Hebrew with vowel marks.
    - **The split:** such a picture is written as two glyphs. First the picture, mapped to its text up to the first mark, with an advance of W − 2/1000 em. Then a tail glyph mapped to the rest, with an advance of 2/1000 em and the CharProc "2 0 d0". pdfium drops a tail of width 0; any small width keeps it.
    - **Mark-led glyphs:** when the text up to the first mark is empty, the picture stays one glyph.
      - If it is the first glyph of its unit, the writer makes sure a font change comes right before it: either the pool's own Tf, written because the font changes anyway, or a switch to the standard font and back. That makes PDF.js 3.11 start a new item. PDF.js 5 doesn't flush on a font change and still glues it to the text before: a known limit.
      - If it is a later slice of the same stretch, in the same Tj, there is no switch. In the probe, a switch there made PDF.js 3.11 reverse each slice on its own; without one, all three readers gave the logical order.
    - markSplit stays pure: it returns the split, or one glyph marked mark-led, or one glyph. The writer decides about the switch.
    - After an unsplit mark-led glyph, PDF.js doesn't advance its text position, so the text that follows must start with its own Tm (Q7's run writer does that).
  - **d. Length.** pdfium ignores a mapping of 64 or more UTF-16 units and falls back to the raw code; 63 works.
    - A unit whose text is longer (in practice a long right-to-left stretch) is drawn whole and cut into slices of at most 63 units at the spaces between its words, using the hidden span's cluster positions.
    - Each slice is its own glyph, with its own image columns and visual text. The slices are written left to right in one Tj.
    - Whitespace at a cut goes to the slice on its left, so no slice's text starts with whitespace. A slice of only whitespace joins its neighbour.
    - A single word over 63 units is cut between clusters. Any other unit over 63 units falls back to "?".
    - The mark rule (c) applies per slice.
  - **e. Mixed lines in pdfium.** pdfium decides a mixed line's base direction itself ("go " plus a longer vowelled Arabic word came out Arabic first). So a check on a mixed line compares words, not order, in pdfium.
- **Q5 Runs: one planner, three entry points:**
  - **`planRuns(s,has,I,T)`** (pure, in glyphs.js's block): picUnits with the object's has, then txRuns (pdffonts.js:99-119) on the text units only, which splits them into own, twin and std runs. txRuns gets a throwaway width callback, as text.js:214 does. Returns `[{k:'own'|'twin'|'std'|'pic'|'gap', s, d}]`, with drop units left out.
  - **Widths in the file:**
    - own and twin runs take the font's widths, as txRuns has them;
    - std runs take `f.widthOfTextAtSize(stdText(run))` in every writer, so each next run starts where the writer's own advance ends;
    - pictures take picGlyph's width (Measure.raw of the unit at the size);
    - gaps take the screen's width of their characters (Measure.raw). A gap is written as a standard-font space followed by the next run's Tm, so extraction keeps the word break.
    - lw is the sum of the widths; center and right alignment use it.
    - For objects with a PDF font or a twin, std runs take the screen's widths today (pdffonts.js:247), so their bytes change slightly in mixed lines. State that in pdf-output.md; their ink is still checked against the screen.
  - **`preload(strings,style)`:** async; awaits document.fonts.load for every picture unit.
  - **`mixedWidth(s,style,wStd)`:** a synchronous width at size 1 for use after preload. It is built from planRuns, with wStd for std runs, Measure.raw for pictures and gaps, and the font widths for own and twin runs. v1.4.2's fieldLines can use it as wOf; it is synchronous and called on whole values, substrings and comb cells (formsave.js:71-80).
  - **`mixedRuns(s,c)`:** async, per line: preload, planRuns, then picGlyph for each picture. Returns `{runs:[…, each with w], w}` at c.size. It is PageOps-free.
  - **PdfFonts.width** (the screen) is planRuns summed with the screen's measures: own and twin runs from the font widths, std clusters with Measure.w as today, pictures and gaps with Measure.raw.
  - extending.md gets the v1.4.2 recipe: preload the value, run fieldLines with mixedWidth, then call mixedRuns per output line at the size fieldLines returns.
- **Q6 The screen follows the file:**
  - **pfHas and twHas** (pdffonts.js:42-43) return false for a cluster holding a shaping or right-to-left code point. A new pfHasCp keeps today's raw test, and pfCover uses it. So PdfFonts.adopt (its 0.9 threshold), lineRefine (streams.js:926) and keepLine (streams.js:977) behave as they do today. keepLine's pfWidth then measures such clusters with its fallback, which matches the pictures: note it, with a unit row.
  - **pfShow and PdfFonts.width work by unit** (planRuns). Only text units go through I.map and the PDF font's widths. Picture and gap units are shown and measured as typed, with Measure.raw: a whole-string measure in Measure.spec(o) that skips the PdfFonts branch. Otherwise PUA glyph characters, which are bidi class L, would sit between two right-to-left words and reorder the screen.
  - **The PDF's own font is left out** of an object whose text holds a shaping or right-to-left cluster that the PDF font's cmap has (pfHasCp). PDF.js adds those code points to the rebuilt FontFace, which has no shaping tables, so the browser would draw them unshaped from it.
    - One accessor (for example PdfFonts.use(o)) returns null for such an object. The face (its css without "<loadedName>", with the flag in the cache key), pfShow, PdfFonts.width and the writer all use it. The object is then drawn and saved in its twin or standard family, with its pictures shaped.
    - Adopting and lineRefine keep using the raw PdfFonts.of. o.pf is kept, so the PDF font comes back when that text goes. Claude's choice.
  - **Fast paths:** the GFAST paths stay valid, since GFAST holds no such code point. The unit row 'GFAST text gives the same runs' (run_unit_tests.py:1039-1042) guards them.
- **Q7 Writers.** Five callers of clean change in v1.4.1: save.js:512, save.js:593, pdffonts.js:238, pagetools.js:229 and watermark.js:145. formsave.js:287 and 291 stay for v1.4.2, and measure.js:232 stays.
  - **One rule for every writer, in one shared run writer** (glyphs.js):
    - A line with nothing to picture writes exactly today's bytes; the golden guard (A0) checks it.
    - In a line with pictures, each run after the first gets its own Tm at its computed x (x += r.w, scaled by Tz/100 where Tz is set), and a Tf only when the font changes. The BT header's Tf stays for objects without I or T.
    - The run writer also applies the mark-led rule (Q4c) and the one-pool check (Q3).
  - **PageOps.text:** one line loop in save.js, taking over the pdffonts.js wrapper's copy (pdffonts.js:242-262, deleted), with I, pr and T optional. The Date tool's text object (fillsign.js:171) is a text object, so this covers it.
  - **textBox:** FreeText appearances get the pool through FormRes (save.js:465-472, 653-686).
  - **runShow:** a 'pic' branch, `<pool> <fs> Tf <codes> Tj` with a unit's glyphs in one string, and a 'gap' branch, the std font's space.
  - **The stamp** (save.js:588-607): line() becomes async. It writes one BT with Tf switches, each run with its own Tm scaled by Tz/100. nat is the sum of the run widths.
  - **The header and footer** (pagetools.js:222-234): each run's Tm comes from the item's matrix: the origin plus the cumulative width along the item's direction. It is non-flipped, unlike text(), so check the pictures are upright. Items without pictures keep their bytes, the single leading Tf included.
  - **Watermarks:** a watermark with pictures takes the synthetic text-object route the twin branch uses (watermark.js:139-143), inside the Artifact BDC. A savable one keeps the plain path (144-149) and its bytes.
  - **Labels:** nothing to write. mText is digits, ',' and '.', a unit from M_UNITS' ASCII keys and '²', all of it WinAnsi; nothing in an opened PDF sets the unit. A comment at measure.js:232 says so, and a unit row checks that mText for every unit and both kinds passes stdText unchanged.
  - **Opacity and blend: a transparency group.**
    - The problem: pdfium ignores fill opacity (ca) on d0 Type3 glyphs and draws them opaque. Two probes disagreed on whether it applies ca correctly to d1 masks. A Form XObject with `/Group <</S /Transparency>>`, drawn under the gs, came out right for both in pdfium and in PDF.js 3.11.
    - The rule: when an object holds a picture glyph and its alpha is below 1 or its blend isn't Normal, the whole object goes into a transparency-group Form XObject: background, border and BT…ET. Its BBox is the object's box after its cm, with a margin (not the page). It has its own Resources with every font it uses. The gs is applied to the Do: `q /GA gs /Fm Do Q`.
    - Watermarks put the Do inside their Artifact BDC; a FreeText appearance, which also sets /CA (save.js:668), does the same inside the appearance.
    - One helper in glyphs.js serves the text object, text boxes, stamps and the watermark route.
    - Objects without pictures keep their bytes. CSS opacity is group opacity, so this also matches the screen better.
    - Check what Folio's own editor does with text inside such a group in a re-opened file, and record it in status.md if it can't edit it in place.
  - **Inline edits of the PDF's own text** (PageOps.inline, pdffonts.js:263-273):
    - Pictures and gaps are written into the operation they replace, so copying and search keep the line in order. The method: mixedRuns for the middle, runShow's 'pic' and 'gap' branches, adv from the run widths (r.w × fs, plus Tc per glyph code with the tail included, all × Th), then the switch back to rec.fn.
    - It still declines where it does today, and when the operation's text render mode isn't 0, because a picture can't be invisible or stroked. Check the render mode before anything is registered.
    - A picture that fails becomes "?" (Q2); that is no reason to decline.
    - streams.js:603 calls pre.set only for a non-null result. Today, when inline returns null, the callback at 604 sees pre.has(k), skip.adds the object, and the edit vanishes.
    - The candidate filter at streams.js:595 is unchanged.
    - Known limits: an emoji typed into see-through PDF text shows opaque in Chrome's viewer, because inline can't group. And after a mark-led picture in an inline edit, PDF.js's text positions for the rest of the line shift.
- **Q8 Notes and the panel:**
  - **notes.chars** counts only real "?": form fields (until v1.4.2), pictures that failed, and units too long to draw. Print (print.js:76), Page images (export.js:52) and Text export (export.js:72) follow by themselves, and the record-only pass already discards its counts (save.js:793-795). Before asserting it for Text export, check that Out.build reports a form field's "?" at all.
  - **The panel note:** the text panel's warning (text.js:449-450) becomes a neutral note listing the pictures. It is `h('p','ppi',…)`, not 'ppi low', and shows up to 5 units, counting a shaping or right-to-left unit as one. The list comes from `picturesOf(o.text, has-for-o)` in a registered pure block. Example copy, Claude's choice: "These characters (😀 中) are saved as pictures: they look the same, and the text can still be searched and copied."
  - **unsavable and unsavableOf:** unsavable() (text.js:205-209) stays for the form-field safety net. unsavableOf (text.js:211) also stays: it is named on page.py's __fg line, and smoke.js:4253 and 4261 call it. Only the panel stops calling it.
  - **One classifier:** the panel's list, mixedRuns and pfShow all use picUnits, so they agree.
  - **Feedback:** nothing from a document reaches a feedback report (fbScrub).
- **Q9 Dates (S-chars-15):** no change to how dates are formatted. U+202F and the thin spaces from subLine (forms.js:245), HF.date (pagetools.js:157) and the Date tool (fillsign.js:171) become gap runs, and other locales' letters and digits become pictures.
- **Q10 Redacting pictured text** in a re-opened saved file:
  - **The problem:** redaction cuts Tj operands only and never walks fonts (status.md:47, audit S-redact-3). A pool glyph's ToUnicode holds a whole word or stretch, though, and its CharProc image shows it.
  - **The fix:** inPlace already tracks Tf. When it drops codes of a Folio pool font (recognized by Q3's marker) on a page, the codes the page still draws stay. The page gets its own clone of the font, made own()-style before sweepDoc:
    - each dropped code's CharProc is replaced by an empty "0 0 d0";
    - its ToUnicode entry is removed;
    - Widths are kept;
    - the page's /Font points to the clone.
    - sweepDoc then drops the old images when nothing else uses them, and another page that shares the pool keeps the original.
  - **The fallback:** a font that can't be read or cloned means the page is saved as a picture (the S-redact-5 fallback).
  - **Known limits:** a mark on any part of a picture glyph removes the whole glyph (its word, stretch or slice). Type3 fonts that aren't Folio's stay the known limit they are.
- **Q11 Claude's choices for decisions.md:**
  - Shaping and right-to-left scripts become pictures even in the user's fonts and the twins. This narrows decisions.md:44 ("real fonts where Folio has one"), because Folio can't shape. Tell the user at checkpoint 2.
  - The PDF's own font is left out of an object with such text (Q6).
  - The visual-order mapping, the mark split and mirrored brackets (Q4), because of how readers extract text.
  - Flags plain on Windows.
  - The color threshold.
  - The panel note's wording.
  - Small differences from the screen's `font-variant-ligatures: none`, which a canvas can't set.
- **Q12 Robustness:**
  - Never fail a save (Q2's fallbacks).
  - Encryption rewrites every stream (protect.js:189-209): CharProcs, images and group forms included.
  - sweepDoc (save.js:446-457) removes only unreferenced objects, so pools reachable from pages and appearances survive.
  - A writer that draws no pictures makes no Type3 font and no group.

## Roadmap changes (write them into the roadmap's v1.4.1 section in step 5)

- Pools: 254 glyphs (codes 1-31 and 33-255), and a unit never split across pools.
- Picture size: Q2's rule:
  - at least 3 px per point of the size used;
  - 4 MP and 16,384 px a side;
  - the 64 px floor;
  - the size bucket in the key;
  - "?" when a unit can't be drawn.
  - Bitmaps are cached across builds.
- Right-to-left stretches end at the next strong L (Q1). Space-like characters become gap runs outside them; the exact dropped set.
- The screen follows the file (Q6), with the PDF's own font left out where it can't shape.
- ToUnicode (Q4), with the probes' reasons:
  - visual order, mirrored brackets, and logical order for astral right-to-left scripts;
  - no ActualText;
  - the mark split and its switch rule;
  - 63-unit slices;
  - NFC without selectors.
- Writers:
  - one run writer (a Tm per run, a Tf on change);
  - the transparency group for pictures under opacity or a blend;
  - inline edits keep pictures in the line;
  - labels WinAnsi by construction;
  - the Date tool;
  - mixedRuns and mixedWidth for v1.4.2.
- Glyphs are registered at first use. twinsDone only assembles and stays synchronous (Q3). FontMatrix, Widths and a real FontBBox.
- Redacting pictured text in a re-opened file removes its picture and its text (Q10).
- Tests:
  - golden content streams for output that mustn't change;
  - the flag a plain picture on Windows;
  - the "?" note driven through a form field;
  - a pool rollover with a split unit;
  - size bounds and a loose time bound;
  - Find in PDF.js finding the real characters;
  - a user font with Arabic still giving pictures;
  - a PDF in an Arabic and Hebrew font (DejaVu Sans);
  - the checkpoint sample file.
  - The Han-against-DOM check is dropped, because the canvas follows html lang.
- decisions.md records Q11. S-chars-14 was fixed by v1.4.0, and S-chars-15's fix is gap runs (Q9).
- Known limits in status.md:
  - vowelled Arabic and pointed Hebrew in PDF.js 5 viewers (Firefox) copy glued to the text before them;
  - brackets inside right-to-left text come out swapped in PDF.js readers (Firefox, Folio's Text export);
  - pdfium on Windows drops emoji inside right-to-left text;
  - pdfium orders a mixed line by its own base direction;
  - astral right-to-left scripts mixed with BMP ones, or over 63 units;
  - a unit over about 256 em is saved as "?";
  - a redaction mark removes a whole picture glyph;
  - an inline emoji in see-through PDF text is opaque in pdfium;
  - text in a transparency group can't be edited in place after re-opening (if that's what the check finds);
  - ligatures;
  - flags on Windows.

## Implementation notes (gotchas)

- The streams.js:603 trap (Q7).
- twinsDone is called without await (save.js:835), and ocr.js:671-672 wraps it without returning. So picsDone must be synchronous and must not throw.
- Keep graphemes' one-slot memo intact (core.js:46): segment once per line and slice the array.
- Fonts.need loads the whole text, but it isn't awaited and de-duplicates on its first 40 distinct characters. So await document.fonts.load per unit.
- Covers can't turn see-through over Type3 glyphs (streams.js:340). csText reads Widths × FontMatrix[0] (streams.js:474).
- The header writes a non-flipped Tm (pagetools.js:231) while text() flips with '1 0 0 -1': check the pictures are upright in both.
- PDF.js 3.11 compiles a 1-bit mask glyph into paths only up to 1000 px a side and 1000 contour points (compileType3Glyph, POINT_TO_PROCESS_LIMIT). Dense Han and Devanagari glyphs always take the mask-canvas path, so test the compiled path with a simple glyph (一) at a small size next to a dense one. The PDF.js 5 stand-in has no such function.
- Rotation is in boxCM's cm (save.js:23-26), and opacity is one gs before BT (save.js:481-488); the group (Q7) must keep both.
- EditKeep edits hold only the changed middle (streams.js:887-): an emoji typed mid-word keeps the original start and end glyphs.
- check_pdf.py's facts() fallback (smoke.js:2484) prints the last stderr lines but returns only the old keys. Add t3:[], inkx:[] and every other new key to it, and make the new checks fail with a clear message when check_pdf fails, instead of throwing on an undefined key. Chromium runs smoke.js without per-section try.
- page.py:
  - A commit that renames or removes a name on the __f, __fi, __fg or __fp lines edits page.py in the same commit.
  - A name is added to __fp in the commit that defines it; a name that doesn't exist yet throws at boot and every check fails.
  - A check asserts that every __fp name is a function.
- Checks that break when the writer changes, rewritten in the same commit (C7):
  - smoke.js:4250-4254 (the garden emoji edit);
  - smoke.js:4259-4306 (the panel warning's wording and the "?" toasts through text objects);
  - smoke.js:4313-4327 (PageOps.inline writes 'x?y');
  - the v1.4.0 unit rows that assume pfHas or twHas claim every code point (run_unit_tests.py:443-454 stays valid for stdText itself).
- Line references corrected by the planner:
  - txRuns pdffonts.js:99-119, runShow 230-241, the PageOps.text wrapper 242-262;
  - HF.date pagetools.js:157;
  - the panel warning text.js:449-450.
  - The audit cites stale lines for S-chars-14 and S-chars-15 (text.js:415, forms.js:243, pagetools.js:149): correct them in step 5.
- pdf-lib 1.17.1:
  - flateStream is stream(pako.deflate(typedArrayFor(contents))), and a string becomes bytes by charCodeAt;
  - ctx.obj turns strings into PDFName, numbers into PDFNumber and booleans into PDFBool;
  - PngEmbedder writes a separate SMask;
  - ctx.stream wraps bytes in PDFRawStream.
- **Browser tests:**
  - **Where they go:** the new smoke.js sections go in part 2, next to the grapheme section (about smoke.js:4250). cwSave, scShot, scRun, scOk, p17, e17, ed26w and mk26m are in scope there; a part-3 section that used them would throw a ReferenceError under FOLIO_PART=3.
  - **Batching:** one document per writer, holding every string as a separate object, with one save and one facts() call. Separate saves only where needed: rotation and opacity, the garden edit, user fonts, the panel, the form field, redaction and performance.
  - **Time:** recent full runs took 926-996 s against run.mjs's 1200 s default; A5 raises it to 1500.
  - **A font gate,** like grOk (smoke.js:2417-2430):
    - At the start of the section, draw 😀 and 中 through the rasterizer. Require 😀 in color, 中 plain and both non-blank; otherwise push a skip with the measured values.
    - Gate only the font-dependent assertions: color or plain, pdfium pixels, ink against the screen.
    - Font-independent checks stay on: ToUnicode, codes, Widths, FontBBox, goldens, the "?" note.
    - An Adlam probe (Ebrima) gates the Adlam case.
  - **PDF.js 5:** a FOLIO_PDFJS=5 run is `FOLIO_PDFJS=5 FOLIO_PART=2`, with PDF.js-3.11-only assertions behind PDFJS3 (smoke.js:17). FOLIO_SKIP works only in Firefox and WebKit runs.
  - **Tails:** q.t3 assertions skip tail glyphs (d0 with no image) when they count images.

## Checklist

### Step 1: units, the classifier, the goldens and the test plumbing
- [x] A0 Golden content streams, captured before anything else changes. A check in smoke.js part 2 saves fixed objects, then compares or writes:
  - The objects:
    - text objects with ASCII, with 'café – “x” €', with a decomposed é and with x+ZWJ;
    - a text box;
    - a WinAnsi header item and a footer item, with no date tokens;
    - a WinAnsi watermark Behind and one Above;
    - a stamp with a fixed name-and-date line (o.sub set) and no U+202F.
    - All left-aligned, single-line and fixed-size, in boxes wide enough never to wrap.
  - It reads the page content stream (q.cs) and, for the text box and the stamp, the annotation's /AP /N stream (add that to check_pdf.py if it isn't there). pdf-lib's resource names are normalized.
  - `FOLIO_GOLDEN=write` writes tests/browser/golden-v141.json; otherwise the check compares exactly. Run it once on the unmodified build and commit the JSON.
  - The goldens are this machine's; the suite's gate runs here.
- [x] A1 picUnits by Q1, in save.js's writer-math block (save.js:160-184, registered at run_unit_tests.py:129).
- [x] A2 picturesOf(s,has) (the distinct picture strings, for the panel note), picText(s) (Q4a) and mirrorRtl(ch) (Q4b's bracket table), all pure.
- [x] A4 tests/browser/page.py gets one new line, `window.__fp={…}`, listing every name the new checks use. Each name goes in with the commit that defines it: picUnits, picturesOf, picText, mirrorRtl, stdText, and later colorOf, packMask, ppemFor, markSplit, slices, planRuns, preload, mixedWidth and mixedRuns. __fg's unsavableOf stays.
- [x] A5 run.mjs's default FOLIO_TIMEOUT goes to 1500 s (line 146, and the comment at line 5); testing.md says so.
- Checks (unit rows next to v1.4.0's at 443-454 and 970-1042):
  - picUnits:
    - emoji, the family, a flag and a keycap: one picture per cluster, repeats equal;
    - Chinese and Japanese per cluster;
    - Ł and ő per cluster for a standard-font object, and none when has() says a twin holds them;
    - a Devanagari conjunct word (क्षि) and a Thai word, one unit each;
    - an Arabic word and lam-alef, one unit each;
    - 'مرحبا 123', one stretch with the digits; '123 مرحبا', with 123 outside;
    - 'abc مرحبا def שלום ghi', one stretch from م to ם;
    - 'שלום 50%' and 'مرحبا 50%', the % inside;
    - 'שלום (123)', both brackets inside; 'abc (שלום) def', '(' outside and ')' inside;
    - 'שלום abc 123', the stretch ending at ם;
    - 'مرحبا 5.' and 'مرحبا!', the trailing punctuation inside;
    - a line with an RLM, one stretch from it;
    - 'مرحبا' + U+2009 + 'عالم', one unit;
    - ZWNJ inside a Persian word, kept in s and d;
    - U+202F outside a stretch, a gap;
    - ZWSP, LRM and BOM outside a stretch, dropped (d keeps an LRM inside one);
    - U+0001 and U+0085, dropped;
    - a string of only invisibles or controls, nothing written;
    - tab and newline, as stdText.
  - WinAnsi samples with has=stdCluster give exactly one text unit equal to the input. GFAST samples (controls other than tab and newline excluded), with a has that holds every cluster (a stand-in twin), also give one text unit equal to the input.
  - picText:
    - ❤️ → ❤; a keycap → its digit and U+20E3;
    - a decomposed é → é;
    - a trailing ZWJ dropped; a family kept whole;
    - NBSP and U+2009 → U+0020;
    - never a leading whitespace.
  - mirrorRtl: ( ) [ ] { } < > « » ‹ › swap; letters, digits and '-' unchanged.
  - A browser row (part 2): for the stretch strings above, picUnits' stretch ends match where Range.getClientRects puts the stretch on screen.
  - A0 passes.

### Step 2: Type3 picture pools (new src/glyphs.js)
- [x] B1 src/glyphs.js at the end of build.sh's ORDER (after crink.js; v1.5.1 adds pageclip.js there as well, so keep it on a line of its own) and a row in docs/files.md. A pure block, `/* ===== Picture glyphs (pure, unit-tested) =====` … `/* ===== end of picture glyphs`, registered in build_harness after the save and pdffonts blocks, with no pdf-lib and no canvas. It holds:
  - picCodes: 1-31 and 33-255, rollover after 254; a request for n codes that don't fit opens the next pool;
  - u16(s): UTF-16BE hex with surrogates (leave the private copies at pdffonts.js:280 and ocr.js:80 alone);
  - cmapText1(entries): the 1-byte codespace, bfchar blocks of at most 100, ASCII only;
  - charProcText(kind,wx,box,imgName): d1 with one mask Do and no color operators, d0 with the RGB image, the tail "2 0 d0";
  - maskDict(w,h): /ImageMask true, /BitsPerComponent 1, no /Decode;
  - packMask(alpha,w,h,thr=128): bit 0 = ink, rows padded to whole bytes;
  - colorOf(black,white): Q2's classifier;
  - type3Desc(glyphs): FirstChar, LastChar, Widths with 0 for unused codes, FontBBox as the union, FontMatrix, Differences;
  - ppemFor(widthEm,heightEm,sizePt): Q2's area and side caps, null when the 64 floor can't meet them;
  - markSplit(text): Q4c's split, or one glyph marked mark-led, or one glyph;
  - slices(clusters,max=63): Q4d.
- [x] B2 The rasterizer (Q2): its canvas, Measure.specAt, the two passes and colorOf, trimming and packing, the fallbacks, the cross-build cache.
- [x] B3 The visual order (Q4b):
  - the hidden span and the clusters ordered by Range.getClientRects;
  - BMP right-to-left clusters reversed, astral-only stretches left logical;
  - brackets mirrored;
  - Q4a applied per cluster before any reversal;
  - Q4d's cut columns from the same positions.
- [x] B4 `PdfWriter.prototype.picGlyph(key,{d,s,css,bold,italic,kern,size})`, synchronous (mixedRuns has awaited the fonts):
  - measures the width as Measure.raw does;
  - allocates a unit's codes together (Q3);
  - registers the image XObject(s) and the CharProc at once;
  - records each code's text for ToUnicode;
  - returns `[{ref,code,w,markLed}]` in order;
  - uses the cross-build bitmap cache.
- [x] B5 picsDone, wrapping twinsDone at the end of glyphs.js (Q3).
- [x] B6 tests/browser/check_pdf.py, with each item usable by the later checks:
  - **q.t3:**
    - Type3 fonts found by walking page /Resources, Annots' /AP /N /Resources and nested form XObjects, keyed by object number (objgen), with where each was found;
    - per font: CharProcs count, codes used (never 0 or 32), Widths, FontMatrix, FontBBox, the marker, and per glyph d0 or d1, ImageMask or SMask and pixel size;
    - the content's Tj codes per font, from a Tf-aware scan, for Q10;
  - a ToUnicode parser returning {code: text}, with surrogates decoded;
  - **q.inkx** (q.ink is taken):
    - input: [page, box in pt] pairs and a screenshot; output: the screenshot and pdfium's render of that page at the screenshot's scale, any page;
    - ink is any pixel that differs from the band's own background (the median of its corners) by more than a threshold;
    - returns the left and right ink edges in pt and the column runs in order, with runs closer than about 1 pt merged;
    - scShot stays as it is (a separate helper saves the PNG);
  - per Form XObject with /Group /S /Transparency, its BBox and what it draws;
  - errors printed. facts()'s fallback in smoke.js gets every new key.
- [x] B7a A reader check (part 2), with picGlyph called directly and one hand-composed 'BT /Pool sz Tf <codes> Tj ET' per case on a blank page:
  - the cases: an emoji; the family; a Chinese character; a Devanagari word (the split); a stretch over 63 units (slices); an Adlam word (logical, gated on the Adlam probe); '一' at a small size (the compiled path) next to a dense glyph over 1000 px;
  - read back with pikepdf (q.t3, ToUnicode), pdfium (text and pixels) and PDF.js in the suite's mode (getTextContent on the saved bytes, and a render of the page).
- Checks:
  - unit:
    - picCodes skips 0 and 32, rolls over at 255 glyphs, and keeps a 2-code request together at a pool's end;
    - cmapText1 maps 'x' to <0078> and 😀 to <D83DDE00>, and handles the family's whole sequence, lam-alef and a conjunct, in ASCII only;
    - charProcText's d1 holds no rg, g, k, cs or sc; maskDict has no /Decode;
    - packMask: a 9-px-wide sample gives 2 bytes per row with the row boundary right, and all-ink gives zero bytes;
    - colorOf: all pixels following the fill → plain; identical passes → color; 5% and 15% mixes either side of the threshold;
    - type3Desc's Widths length is LastChar-FirstChar+1, and its FontBBox holds every glyph box;
    - ppemFor caps width × height at 4e6 and each side at 16,384, raises the size for 150 pt, returns null under 64 and for a 600 em stretch, and gives a size for a 200 em stretch;
    - markSplit for क्षि, สวัสดี, a vowelled Arabic visual string (mark-led) and plain text (one glyph);
    - slices for a 150-unit stretch with double spaces and an NBSP: pieces of at most 63 units, cut at spaces, none starting with whitespace.
  - browser (B7a), in mode 3 and in one `FOLIO_PDFJS=5 FOLIO_PART=2` run:
    - q.t3 shows the expected glyph count, d0 with an SMask for the emoji, and d1 with ImageMask for Chinese, the flag and Devanagari (tails skipped);
    - pdfium pixels: the emoji's box has spread RGB means, and red Chinese text is red-dominant;
    - getTextContent and pdfium's text give each case's logical text;
    - '一' renders in the page's PDF.js render (mode 3).
  - A writer with no pictures makes no Type3 object. A forced rasterizer failure gives "?", counted in notes.chars, and a valid file.

### Step 3: runs, text objects, the screen, inline edits, opacity and the panel
- [x] C1 planRuns (pure, in glyphs.js's block), preload, mixedWidth and mixedRuns (Q5); the shared run writer (Q7).
- [x] C2 PageOps.text as one loop in save.js (Q7); delete the pdffonts.js wrapper; textBox follows.
- [x] C3 runShow's 'pic' and 'gap' branches (Q7), the mark-led switch (Q4c) and the one-pool check (Q3). The std branch keeps clean() as the safety net.
- [x] C4 Inline edits write pictures and gaps (Q7); streams.js:603.
- [x] C5 The screen (Q6):
  - pfHas and twHas, pfHasCp and pfCover;
  - pfShow and PdfFonts.width by unit;
  - the accessor that leaves the PDF font out;
  - Measure.raw and Measure.specAt.
- [x] C6 The transparency group (Q7) for text objects and text boxes, as a glyphs.js helper the step 4 writers reuse. Add a test-only switch that turns it off, for the negative control.
- [x] C7 In the same commit as the writer change:
  - the panel note (Q8), with picturesOf for the object;
  - the "?" checks re-driven through a form field. The field's value is 'x😀 y', on a page that also holds a line of ordinary text. Assert:
    - the Download, Print and Page images toasts, and notes.chars;
    - Text export's toast, and its .txt for the ordinary line (a field's appearance never reaches the .txt);
    - the field's /AP stream, through pikepdf.
  - the text-object versions assert no "?" note and the real characters in the .txt;
  - the checks listed in the gotchas, rewritten.
- [x] B7b Writer-driven reader cases, through text objects and PageOps.text (part 2):
  - the cases:
    - a vowelled Arabic word (mark-led, after a font change);
    - a 2-slice vowelled line whose right slice is mark-led, and a 3-slice one whose middle slice is;
    - an Arabic stretch with digits; Hebrew with digits; 'שלום 50%';
    - brackets in Arabic ('مرحبا (نص) مرحبا');
    - an emoji between Arabic words;
    - a gap (U+202F);
    - a mixed Latin, Arabic and Latin line.
  - The same cases are also written to tests/.cache/checkpoint2-sample.pdf (E5): each line numbered with digits in the standard font, with the expected text in tests/.cache/checkpoint2-sample.txt.
- Checks:
  - The golden guard (A0) still passes, and those objects make no Type3 font.
  - The roadmap's strings: emoji, the family, a flag, Chinese, an Arabic word, an Arabic phrase with digits, Hebrew with digits, a Devanagari conjunct, lam-alef, Latin + Arabic, extended Latin, and Persian with ZWNJ. Each goes in a text object and in an Annotate text box, batched in one document per writer. Assert:
    - no "?" in pdfium's text;
    - q.inkx against the screen: the ink's left and right edges within 1.5 pt, and the same number and order of ink runs;
    - emoji d0, the rest d1 (the flag d1 on Windows).
  - B7b's cases:
    - getTextContent (mode 3) and pdfium give the logical text;
    - pdfium's mixed lines are compared by words;
    - brackets exact in pdfium, by words in PDF.js;
    - the emoji-in-Arabic line exact in PDF.js, by its Arabic words in pdfium;
    - the item after a vowelled Arabic picture starts within 1 pt of where pdfium puts it.
  - The same mixed line left, centered and right: ink edges within 1.5 pt of the screen.
  - A turned object (rot 30) at 50% opacity holding an emoji and Chinese: pdfium's pixels match the screen within scOk's tolerance (smoke.js:3398). With the group switched off, the same check fails for the emoji (the negative control), and record what d1 alone does.
  - The FreeText appearance lists the pool and renders in pdfium and PDF.js.
  - The garden edit 'we😀ll' (inline):
    - pdfium's text reads 'did we😀ll this year' in order;
    - the neighbours' glyphs are intact;
    - the cover isn't drawn and the object is drawn once;
    - no "?".
  - A Carlito object with Ł and an emoji: Ł a twin glyph, the emoji a picture. A user font holding Arabic (DejaVu Sans through the Fonts dialog, the smoke.js:5403-5460 pattern): the Arabic is a picture.
  - A new reportlab fixture in DejaVu Sans, with a Hebrew line ('שלום, עולם 123') and an Arabic line. An edit of each:
    - is drawn without the PDF font (the face's css, and no PUA character inside the stretch);
    - has its ink order matching pdfium's;
    - shows lam-alef as one ligature;
    - has no "?".
    - pfCover of the Arabic line in that font is unchanged, and adopt still sets o.pf.
  - unit:
    - planRuns rows with stub has, I and T: runs by kind;
    - a std-only line gives all std runs, with the joined text equal to stdText's;
    - the width sum with counting stubs measures each picture unit once, as a whole string, and a std-only line makes no raw call;
    - mixedWidth for WinAnsi samples equals widthOfTextAtSize at size 1;
    - pfShow of 'שלום, עולם 123' with o.pf set has no PUA character between the two Hebrew words;
    - keepLine's measure for an Arabic line (Q6's row);
    - the label row (Q7).
  - The panel note lists the family once and Arabic as one unit; it doesn't list Ł in a Carlito object, and it lists Arabic in a DejaVu user-font object. Screenshots (SHOTS=1) at normal width and at 2400 px wide (the wide26 pattern, smoke.js:4268).
  - The "?" note shows for a form field with an emoji, and never for text objects.

### Step 4: the other writers, dates and redaction
- [x] D1 The stamp (Q7): a Tm per run scaled by Tz, and the group under opacity.
- [x] D2 The header and footer (Q7): a Tm per run from the item's matrix.
- [x] D3 Watermarks (Q7): the synthetic route, and the group with the alpha and Multiply.
- [x] D4 Labels: the comment at measure.js:232 and the mText unit row (Q7); no writer change.
- [x] D5 Dates (Q9): checks only.
- [x] D6 Redacting pictured text (Q10).
- Checks:
  - A header with an emoji and Chinese on 3 pages:
    - one pool (q.t3: one Type3 object number across the pages, with a glyph count equal to the number of distinct units);
    - the center and right slots' ink edges against the DOM .hf-t;
    - upright on a page turned 90;
    - the item after a vowelled Arabic picture within 1 pt of pdfium's position.
  - Watermarks Behind (Multiply) and Above, with an emoji and Arabic: colors kept, and pdfium's pixel means as on screen within tolerance (the group). A WinAnsi watermark's bytes are unchanged (golden).
  - Stamps:
    - one with an emoji;
    - one whose name-and-date line holds U+202F (o.sub set in the page, or the formatter stubbed): pdfium's text shows a space, not "?", and the line's ink width equals the SVG's within 1.5 pt;
    - an older stamp with o.r2=0 keeps its natural width;
    - one with a vowelled Arabic name: the item after the picture within 1 pt of pdfium's position.
  - Redaction: save a file with a pictured word in a text object, re-open it, and draw a mark over the word. In the saved file:
    - no ToUnicode holds the word's codes (UTF-16BE searched in every stream), and its image is gone;
    - an unredacted unit of the same pool still extracts, and the same code drawn outside the mark is kept;
    - with the pool shared by two pages, the unredacted page keeps its glyph.

### Step 5: landing (tour, docs, performance and the checkpoint sample)
- [x] E1 Tour:
  - on the Edit page (src/tour.js:43-50), after 'Choose Add text (T)…', a WinAnsi-only step, for example "Type an emoji in a text box (on Windows press the Windows key and the period): it’s kept, looking the same, when you download.";
  - a unit row beside run_unit_tests.py:1098 (emoji, text box and download, and tourText(x)===x);
  - look at the tour's Edit page in its screenshot.
- [x] E2 No new Keys.bind combo, so the shortcut sheet is unchanged: say so here.
- [x] E3 Docs:
  - text-and-fonts.md:
    - a 'Picture glyphs (v1.4.1)' part: units and stretches, the invisible and space sets, the screen following the file, the PDF font left out, the panel note;
    - corrections to its G2, G3, G17 and 'Where it is used' paragraphs.
  - pdf-output.md:
    - pools, d0 and d1, the mask's polarity, FontMatrix and Widths;
    - the ToUnicode rules of Q4 with the probes' reasons;
    - the run writer, the transparency group, inline edits, twinsDone;
    - redaction (Q10);
    - labels WinAnsi by construction;
    - the twin and PDF-font objects' std widths.
  - extending.md: mixedRuns, mixedWidth and preload for new writers, and v1.4.2's recipe.
  - decisions.md: Q11, as Claude's choices.
  - status.md: the feature and its known limits (the roadmap changes' list; form fields until v1.4.2).
  - files.md: glyphs.js.
  - testing.md: the __fp line, q.t3, q.inkx, the goldens and FOLIO_GOLDEN, B7a and B7b, the font gate, the 1500 s timeout, the checkpoint sample.
  - the roadmap's v1.4.1 section: the roadmap changes above.
  - README.md, if it lists the limit.
  - audit-2026-12.md: correct S-chars-14's and S-chars-15's line references (the main session ticks them at merge).
- [x] E4 Performance and size, measured, then bounded (write both figures down here):
  - 300 distinct Chinese characters in one text object:
    - exactly two pools;
    - 300 pictures drawn (count the rasterizer's draws), and none on a second download of the same document;
    - the file under about twice its measured size;
    - the save under a loose 30 s (note the idle figure).
  - A ~100 em Arabic line: one picture, no image over 4 MP, and no side over 16,384 px.
  - A stretch over 256 em: "?" counted, and a valid file.
- [x] E5 The checkpoint sample: make sure B7b writes tests/.cache/checkpoint2-sample.pdf and .txt (gitignored), and name them in testing.md. The main session sends them to the user at checkpoint 2.

## Review round 1 (the Opus review's 14 confirmed findings; details and the main session's decisions in the main session's scratchpad file rv141_r1_fixes.md, path in the fix round's prompt)
Group A, what becomes a picture:
- [x] RV1 (must-fix) the shaping test starts a run by Script (sc), extends it by Script_Extensions (scx): CJK punctuation, U+202F, U+02BC and combining accents stay text, PDF fonts stay
Group B, slicing and the cluster texts:
- [x] RV2 (must-fix) a left-to-right shaping run over 63 units is sliced between clusters, not one "?"
- [x] RV3 a ZWNJ or ZWJ inside a right-to-left stretch stays in the ToUnicode text (stripped only at a glyph text's end)
- [x] RV4 the hidden span keeps its font-kerning and font-variant-ligatures after the font shorthand
Group C, right-to-left pictures:
- [x] RV5 mirroring from the measured layout (a closing bracket at a stretch's end)
- [x] RV6 colour per piece: a right-to-left stretch is cut at its emoji, letters take the text colour, emoji keep theirs
Group D, redaction:
- [x] RV7 (must-fix) a document-wide pass blanks cleared codes no holder draws (other pages, group forms, /AP), Extract's record-only pass included
- [x] RV8 (must-fix) a split picture's head and tail are redacted together
Group E, the writers' checks:
- [x] RV9 the inline gap's TJ number is checked
- [x] RV10 the garden inline edit is checked to be inline (pool Tf inside the line's BT, no cover, no extra BT)
- [x] RV11 the header's word after the vowelled Arabic is measured against the screen
- [x] RV12 the form field's '?' notes: Print's plural, Page images, Text export, the field's /AP
- [x] RV13 the watermark's pictures use the browser's default kerning, as the screen does
Group F, the gate, the roadmap's claims, the docs:
- [x] RV14 the font gate: testing.md says what the code does; one picGate skips the later colour and pixel rows
- [x] RV15 a flag row and a Find row; the roadmap's Tests line lists only what exists
- [x] RV16 docs nits (testing.md counts, tolerances and fallback; the tour step's wording; unit kinds; lineRefine; 'can edit it'; status.md's limits, including the inline ppem limit)

## Review round 2 (the re-review's confirmed findings; decisions in the main session's scratchpad file rv141_r2_fixes.md)
Group G, redaction of picture glyphs:
- [x] RV17 (must-fix) a form XObject with no /Resources no longer makes blankPicFonts recurse: it marks the pool fonts its parent lists as drawing every code
- [x] RV18 (must-fix) drawn codes are tracked per font object (ref tag); picRedact records each clone's origin fingerprint in this.picCopy; every font object blanks picClr's codes minus its own holders' codes
- [x] RV19 the hidden span keeps the canvas's ligatures (no fontVariantLigatures line)
- [x] RV20 picVisual marks an all-astral right-to-left stretch `logical` and mirrors nothing; picPlan gives one piece or null for it
- [x] RV21 a leading neutral with no earlier cluster is mirrored when drawn right of the next cluster that takes room
- [x] RV22 the watermark row's colour clause depends on picGate
- [x] RV23 glyphs.js comments, testing.md gates and fallback keys, roadmap Tests line
Group J, redaction of picture glyphs, round 3:
- [x] RV25 picFp keys a pool font on /Name, /FirstChar, /Widths and procedure names (no lengths), with a ctx parameter; a font a redaction saved earlier keeps its origin's key
- [x] RV24 picGone (streams.js) records the codes a gone annotation's /N, /D and /R draw; save.js dropGone takes a recorder and the writer removes the base pages' gone annotations just before its dropGone; blankPicFonts' holder scan reads /N, /D and /R (apForms)
- [x] RV26 the 'seven' row also asserts page 1's saved content still has /FmNoRes Do


## Checkpoint 2 items for the user (only what Claude can't test)
- The sample file checkpoint2-sample.pdf, with numbered lines and its expected text. Per line number: how it looks, and what copying gives, in Acrobat Reader, a phone's viewer and macOS Preview (optional). The same for the user's own saved emoji, Chinese, Arabic, Hebrew and Hindi text.
- Firefox's PDF viewer (PDF.js 5) on such a file: vowelled Arabic or pointed Hebrew copied glued to the text before it, and brackets in Arabic copied swapped (the known limits).
- Printing on paper a page with pictures, including a see-through text object or watermark with an emoji.
- That shaping and right-to-left scripts become pictures even in the user's own fonts, and that an edit of an Arabic or Hebrew PDF's own text is shown and saved in the twin or standard font (Q11): does it suit them?

## Done
- Step 1 (A0 to A5) done (unit 634 passed; part 2 464 passed, 0 failed). A0: smoke.js part 2 section 'Golden content streams' (before the 'Ligature glyphs' section) saves one document (text objects g1-g4, a text box, a stamp with o.sub, a header and footer, a watermark Above), then the same with a watermark Behind, and compares the page content streams and every annotation's /AP /N stream (check_pdf.py's new `ap` query) with tests/browser/golden-v141.json, resource names normalized to /R0, /R1. `FOLIO_GOLDEN=write` rewrites it; it was written on the unmodified v1.4.0 build (part 2 run, 482 s, 462 passed). A1/A2: picUnits, picturesOf, picText, mirrorRtl at the end of save.js's writer-math block; unit rows 'v1.4.1: what becomes a picture' in run_unit_tests.py. A4: page.py's `window.__fp={picUnits,picturesOf,picText,mirrorRtl,stdText}` line, and a smoke row (after the golden section) that the classifier's stretches are visual blocks per Range.getClientRects, and that every __fp name is a function. A5: run.mjs default 1500 s, testing.md says so.
- Step 1 check: mutating picUnits, picText and the golden writer made their rows fail (the golden row fails on a changed Tm; run on FOLIO_PART=2). Fixed: the Arabic tatweel (U+0640) and U+FDFC are strong AL though Common to the script test, so a word ending in tatweel was cut (unit row added); the script-name lists in picUnits now skip a name a browser doesn't know instead of throwing at load. Known gap: no row checks the CJK entries of the MIRRORS table.
- Step 2 B1 done (unit 679 passed, 0 failed; seven mutations of glyphs.js each failed a row). src/glyphs.js (last in build.sh's ORDER, on its own line; docs/files.md row) holds the pure block 'Picture glyphs', registered in build_harness after the pdffonts block. Names: picState, picCodes(st,n) (state {pool,used}, returns {pool,codes} or null for n over 254), picU16, cmapText1([[code,text]]), charProcText(kind 'd1'|'d0'|'tail',wx,box,imgName), maskDict, packMask, colorShare and colorOf, type3Desc({code,w,box?}[]), ppemBucket and ppemFor, markSplit (returns {k:'one'|'led'|'split',t,tail?}), slices(texts,max) (returns [{a,b,t}] cluster ranges and text, or null). All are on page.py's __fp line (every one is a function). Unit rows 'v1.4.1: picture glyph pools' in run_unit_tests.py.
- Step 2 B1 check: read glyphs.js against Q2 to Q4 (no defects); a mutation of the color tolerance from 48 to 60 passed every row, so a row now pins the boundary (48 kept, 49 not); unit 680 passed, 0 failed.

- Step 2b (B2 to B5) done. src/glyphs.js, after the pure block: PicR/picBitmap/picDraw (B2), picClusters/picCls/picVisual/picPlan (B3), PdfWriter.picGlyph and picsDone, the latter run from a twinsDone wrapper (B4, B5). text.js: Measure.raw (the cached whole-string measure, which Measure.w now ends in) and Measure.specAt(o,px) (spec is specAt(o,100)). page.py __fp gained picBitmap, picClusters, picVisual, picPlan, picForce, picStats. Smoke part 2 section 'The picture rasterizer, the visual order, picGlyph and picsDone' (before 'Ligature glyphs'): gate on emoji d0 and Chinese d1, then pdf-lib reads back the Type3 fonts (Widths, FontBBox, marker, ToUnicode, CharProcs, images), PDF.js text and ink, cache, no pictures, forced failure, pool rollover. B6 and B7a (check_pdf's q.t3 and q.inkx, pdfium readers) are not done; the section reads the file with pdf-lib in the page instead.
- B2 to B5 choices (Claude's): picGlyph(key,P) with P={d,rtl,css,bold,italic,kern,size}; css is the family stack (the caller passes fontOf(o).css, or the stack without the PDF font), the glyph key holds key, style, kerning, the size bucket, rtl and d; it returns [{ref (the pool's font ref),pool,code,w (em),markLed,tail}] or null, and it counts notes.chars itself when it returns null (the caller writes "?" and must not count again). The cross-build cache holds the raw packed bitmaps (max 2000 units and 96 MB, oldest out), each build compresses them again (there is no pako global). A piece's glyph advance is its share of the canvas width at the drawing size; slice cuts come from the span's cluster left edges at 100 px; an astral-only right-to-left stretch is never sliced by position (known limit). Neutral clusters (brackets) are mirrored only between two right-to-left clusters (digits count as right-to-left there), a neutral cluster is mirrored when drawn left of the nearest earlier measured cluster (RV5; a pair at a stretch's end too). The mark split applies to color glyphs too. picsDone gives a minimal Type3 font when a pool can't be assembled. picForce(true) is the test switch that makes the rasterizer throw.- Step 2b check: read B2 to B5 against Q2 to Q4 (no defect in src/). Mutation (visual sort left in logical order) crashed the whole part-2 run with no FAIL line (exit 1), so the section's page call is now wrapped: a throw becomes one FAIL 'the picture rasterizer section runs without a thrown error'; the mutated run now reports 464 passed, 1 failed. Unmutated run before the wrapper: 481 passed, 0 failed; unit 680 passed. Not asserted: slice image columns (only ToUnicode text and ink), pdfium readers (B7a).

- Step 2c (B6, B7a) done. check_pdf.py: t3facts (q.t3: Type3 fonts keyed 'n,g' with where, glyph kind d0/d1 and image facts, Widths, FontMatrix, FontBBox, ToUnicode parsed to {code:text} with surrogates, Tj codes per font from a Tf-aware scan; q.grp: transparency-group forms with BBox and Tj count), inkx (q.inkx {png?,boxes}: ink edges and column runs, pdfium render and optional screenshot), errors in f.err; facts()'s fallback has t3, grp, inkx, err. Smoke part 2 section 'Picture glyphs read by other readers' (before 'Ligature glyphs'): hand-composed pages (emoji, family, Han red, Devanagari, 20-word Arabic stretch, Adlam if the font exists, sizes, group form) read with pikepdf, pdfium and PDF.js; part 2 in mode 3: 492 passed, 0 failed; FOLIO_PDFJS=5: 492 passed, 0 failed. Fixed in the check: the PDF.js ink counts were taken per page index from the last page; now every page gets all/small/dense. Not asserted: q.inkx's shot side (no screenshot case yet), slice image columns.

- Step 3a (C1 to C3) done. glyphs.js: `hasFor(I,T)` and `planRuns(s,has,I,T)` in the pure block (runs {k,s,d,rtl?,w?}: own and twin runs carry their width in em), then after picsDone `preload(strings,style,I,T)`, `mixedWidth(s,style,wStd)`, `mixedRuns(s,c)` (c={w,o,f,size,kern,I,T,css}; a picture that fails becomes a std '?' run, picGlyph has counted it) and `PageOps.prototype.runLine(runs,c,tm)` (the run writer: a Tm per run from tm(dx), nothing for a run that writes nothing). pdffonts.js: runShow has 'pic' (the unit's codes in one Tj, a Tf per pool, the mark-led switch to the std font when the pool is already in force) and 'gap' (a std space) branches; with c.st={cur} a repeated Tf is left out, without it every run writes its Tf (inline stays as it was); the PageOps.text wrapper is deleted. save.js: PageOps.text is one loop: a line whose picUnits is one text unit equal to the line is written as before (std: header Tf, clean; own/twin: txRuns with the screen's std widths, a Tf per run), a line with nothing drawn is skipped (it loses its '?': the one golden exception), any other line goes through mixedRuns + runLine. textBox follows (it calls text). Unit rows 'runs of a mixed line' (685 passed). page.py __fp: hasFor, planRuns, preload, mixedWidth, mixedRuns, picClear. New smoke section 'Mixed lines through the writer' before 'Ligature glyphs'. The v1.4.0 '?' checks through text objects (panel check kept; the toasts, Print, page images, Text export, the .txt) now assert no '?' note: C7 re-drives them through a form field.

- Step 3b (C4 to C7, B7b) done. C4: PageOps.inline (pdffonts.js) is mixedRuns + runShow with c.rel (a gap is a std space shown by a TJ offset that makes it as wide as the screen's gap, since an inline edit has no Tm) and c.st={cur:null}; advance = sum of run widths + Tc per code (tail glyphs too) + Tw per one-byte space, all x Th; it returns null when csText's new rec.tr (Tr, tracked now) is not 0; streams.js sets pre only for a non-null result (the trap). C5: picShaped(g) (save.js, before picUnits); pfHas/twHas false for shaped clusters, pfHasCp raw (pfCover uses it); pfShow and PdfFonts.width by picUnits unit (pictures and gaps as typed / Measure.raw; GFAST fast paths kept); PdfFonts.use(o) (null when the text holds a shaping or RTL code point the PDF font has; memo by font+text) used by face, width, the text panel's key, PageOps.text, inline, mixedRuns and mixedWidth; face() takes the twin from of(o).tw when use is null. C6: PageOps.textBody(o,v,grp) is the old text(); text() wraps it: picGroupWanted(o) (opacity<1 or the back zone's blend, and a 'pic' unit in some line, per hasFor(use(o),twin)) swaps this.R to a FormRes and this.names to a fresh Map, builds the object in box-local coordinates, and picGroup() writes a Form XObject (BBox [-m,-m,w+m,h+m], /Group /S /Transparency /I true, own Resources) drawn as q alpha cm /Fm Do Q; the textBox's text goes through the same path. picGroupOff(true) is the test switch. C7: the text panel's note is a neutral 'ppi' with picturesOf (info icon, up to 5, wording as in Q8); the form-field '?' checks are driven through a field object; B7b: section 'Writer-driven reader cases' (11 lines, numbered, saved, read by pdfium by words and by PDF.js; it also writes tests/.cache/checkpoint2-sample.pdf/.txt), section 'A PDF in a font that holds Hebrew and Arabic' (new fixture dvrtl.pdf in page.py, __fg gained PdfFonts), section 'Pictures under opacity, the panel's note and the ? note through a form field'. Unit 688 passed; full browser run (mode 3) 1163 passed, 0 failed (916 s).
- Step 3b findings: pdfium without the group does not draw a d0 emoji fully opaque at 50% (box mean B 228 against 241 grouped and 208 opaque) but keeps its dark parts (eyes, outline) at full strength (darkest pixel 42 against 148 grouped), so the check compares the darkest pixel; the Hebrew fixture drawn by reportlab is logical-order LTR, and PDF.js reads the line reversed, so the edit finds a line by its Latin words. A turned object under opacity is checked structurally (a group form with BBox), not by pdfium pixels against the screen.
- Step 3b check (independent): mutations shown to fail their checks: pfHas without picShaped (2 unit rows), `rec.tr` decline removed (the inline Tr 3 row), PdfFonts.use returning the font always (the dvrtl row). The gap's TJ offset could be removed without any check failing; the inline advance row now also asserts the gap run is written with a TJ and a plain line is not (smoke part 2 512 passed). Not covered, still open as the report says: the Font bar loses its 'PDF font' choice when the font is left out and there is no twin.
- Step 3b not done (left open, with the reason): a user font holding Arabic through the Fonts dialog (the smoke.js:5403 pattern) giving pictures; the FreeText appearance's pool and render check in pdfium and PDF.js; ink against the screen (q.inkx shot side) for the edited Hebrew/Arabic fixture lines and lam-alef as a ligature; pfCover/adopt rows on the fixture (the unit row covers pfCover raw); the status.md note on re-opened grouped text (not checked either: Folio's editor on a saved group form).
- Step 3c (the open checks of 3b) done; part 2: 517 passed, 0 failed. Added to smoke part 2: a text box's appearance lists a Type3 pool and renders (pdfium's box mean leans yellow, PDF.js's canvas holds saturated pixels; pdfium's page text leaves comments out, so the text isn't asserted there); a user font (DejaVu through UserFonts.add) with Arabic gives pictures; the edited Hebrew and Arabic fixture lines (the Arabic one holds lam-alef) have ink edges within 1.5 pt of a screenshot of the screen (q.inkx's shot side, boxes widened by 20 pt each side) and the pool has a picture whose ToUnicode holds lam-alef (either order, it is visual); a saved group form opens again in Folio and its text lines (with the emoji) are found by TextModel. Findings: lam-alef is asserted by ToUnicode and the screen/file ink match, not by a glyph count (the unit is drawn by the browser's own shaper, so it is a ligature on screen and in the picture alike); pfCover/adopt: the adopt row (o.pf set) was already there, pfCover raw stays covered by the unit row only. Not checked: the Font bar's 'PDF font' choice when the font is left out and there is no twin; the status.md wording on re-opened grouped text (step 5 writes it: the editor does find the text).
- Step 3c check (independent): mutation shown to fail the new rows: the right-to-left stretch in picUnits switched off (part 2: 9 failed, among them the Hebrew and Arabic ink row, the user-font Arabic row and the saved Hebrew and Arabic row). Two weaker mutations (picShaped false for Arabic; has() true for Arabic) fail none of the new rows because the writer always pictures an RTL stretch whatever those say; that is by design.

- Step 4 (D1 to D6) done; part 2 of the browser suite is the last check (see below for its count). D1 to D3: PageOps.picWrap(o,v,want,build) (glyphs.js) runs a build as a transparency group when wanted (text() uses it too); the stamp's line() is async, writes the old bytes when picUnits is one plain text unit and otherwise one BT with `<tz> Tz` and a Tm per run (x scaled by Tz); the header and footer and the watermark take the runs route in pagetools.js and watermark.js (a savable watermark keeps its bytes). D4: a comment at measure.js's label and a unit row (every unit and kind's mText passes stdText). D5: smoke checks only (a header date in Arabic-Indic digits, a French date with U+202F in a text object). D6: streams.js: inPlace notes the codes a mark dropped (it._m) and the ones the page keeps (rpSets) per FolioPics font, and PdfWriter.picRedact(pg,fonts,S) gives the page its own clone of the Type3 font whose cleared codes draw "wx 0 d0", whose resources lack their images (unless another glyph draws them) and whose ToUnicode lacks them; a font that can't be read or cloned returns false and the page is saved as a picture. dropPicFonts (called at the top of dropGone) takes the replaced font's name out of every saved page that lists it without a Tf of it (pages sharing one /Resources do list it), so sweepDoc drops the old font, ToUnicode and images; a page that draws it keeps it. Unit rows: rpSets, rpUni, rpImgs, rpWx. Smoke part 2 sections: the 4a/4b block after 'A saved transparency group opens in Folio again' (header, dates, stamps, watermarks, redaction on one page and on two sharing the pool).
- Step 4 findings and check changes: (1) pdfium leaves a space character out of its page text when the hole between the neighbouring characters is under about 0.16 em (probe: Tm of the next run moved from 2.2 to 2.8 pt at 16 pt brings it back; Tz, a smaller Tf and moving the space itself don't), so a U+202F gap (0.139 em) is written as a real space character but pdfium's text reads "10déc.2026"; PDF.js keeps it. The checks assert the space characters in the content (`<20> Tj` count) and no "?", and pdfium by `\s*`. Known limit for status.md: Chrome's own viewer drops narrow spaces on copy. (2) Ink-edge checks against the screenshot use 2.5 pt (two pixels of the 0.9 px per pt screenshot): the same stamp measured 1 px apart on two rows, and the 1.5 pt of the plan is under the quantization. (3) A stamp is a /Stamp annotation with an /AP: pdfium's page text leaves it out, so the stamp's space and "?" checks read the AP stream (check_pdf's ap). (4) Stamps are annotations: the transparency group sits in the AP's own resources.

- Step 5 (E1 to E3): the tour's Edit page has the emoji step after 'Choose Add text (T)...' (unit row beside the paste row; the existing tour-edit screenshot 'shot-tour-edit-paste.png' shows the page). E2: no Keys.bind combo was added, so Help.sections() and the shortcut sheet are unchanged. E3: text-and-fonts.md ('Picture glyphs (v1.4.1)', G2 and G3 and G17 corrected), pdf-output.md, extending.md (recipe for new writers and v1.4.2), decisions.md (Q11 as Claude's choices), status.md, testing.md, the roadmap's v1.4.1 section, audit line references. README lists no limit, so unchanged.

- Step 5 E4 (smoke part 2, section 'Size and time', before 'Ligature glyphs'): measured on this machine, 300 distinct Han characters at 12 pt in one text object: exactly two pools (254 and 46 glyphs), 300 pictures drawn, 0 on the second download; the file grew to 297 KB (about 1 KB a glyph; bound asserted: under 600 KB); the save took 0.8 to 1.8 s (first run, cold) and the second 0.3 to 0.5 s (bound asserted: 30 s). A 101 em Arabic line at 5 pt: one unit, five slice images (63-unit slices), the largest 0.53 MP and 3,335 px wide, none over 4 MP or 16,384 px; a 303 em line at 1.8 pt gives "?" counted in the Download toast and a valid file. (The facts() error for annotations without /AP in test.pdf is ignored by the check.) Part 2 in mode 3: 538 passed, 0 failed (458 s).
- Step 5 E5: B7b already writes tests/.cache/checkpoint2-sample.pdf and .txt (gitignored); testing.md names them.

## Next step
Release (main session): merge main into the branch, merge_prep (v1.4.1, audit S-chars-15 and S-chars-14), build folio.html, the suites in mode 3, the main session's browser check, then the release commit and `git merge --no-ff`.

Re-review of round 6 (main session, Opus, 6aab9e7..12117fd): no findings, two nits, both applied by the main session. (1) RV39 row (b) checked one leaving glyph only (code 2); the page saved as a picture now has 32 glyphs of its own after 文 (U+4E88 to U+4EA7), and the row asserts that its codes lie on both sides of 32 and that all of them leave the shared font. Proof: with picPage mutated to drop codes above 32 when called without annots (recordOut's call only), part 2 must fail on that row only. (2) pdf-output.md: picPage's codes don't come from /FirstChar and /Widths, which only the key (picFp) reads.

Test run after review round 6 (own runs, mode 3, none known): unit 701 passed, 0 failed; server 64 passed, 0 failed; browser 1229 passed, 0 failed (1023 s). Docs checked against the round (status, pdf-output already updated by group P); testing.md says 1229. Round 6 checklist RV39, RV40 ticked.

Test run after review round 5 (own runs, mode 3, none known): unit 701 passed, 0 failed; server 64 passed, 0 failed; browser 1226 passed, 0 failed (1048 s). Docs checked against the round (status, pdf-output already updated by groups N and O); testing.md says 1226. Round 5 checklist RV36 to RV38 all ticked.

Test run after review round 1 (own runs, mode 3, none known): unit 701 passed, 0 failed; server 64 passed, 0 failed; browser 1209 passed, 0 failed, no skips (the three parts 509 + 558 + 144 = 1211, as each part adds its own no-page-errors check). Docs checked against the round (status, text-and-fonts, pdf-output, testing, files already match); testing.md now says 1209 for the full run.

Test run after review round 2 (own runs, mode 3, none known): unit 701 passed, 0 failed; server 64 passed, 0 failed; browser 1214 passed, 0 failed (1340 s). Docs checked against the round; testing.md says 1214. Round 2 checklist RV17 to RV23 all ticked.

Test run after review round 3 (own runs, mode 3, none known): unit 701 passed, 0 failed; server 64 passed, 0 failed; browser 1218 passed, 0 failed (1264 s). Docs checked against the round (status, pdf-output already updated by group J and K); testing.md says 1218. Round 3 checklist RV24 to RV26 ticked, group K (RV27 to RV30) done.

Test run after review round 4 (own runs, mode 3, none known): unit 701 passed, 0 failed; server 64 passed, 0 failed; browser 1222 passed, 0 failed (1013 s). Docs checked against the round (status, pdf-output already updated by groups L and M); testing.md says 1222. Round 4 checklist RV31 to RV35 all ticked.

History:
Review round 1, group A (RV1) done: PU_RX.shape and picShaped use Script (sc); shapeOf holds sc and scx per script, scx only extends a run. Unit rows (3 fail without the fix) and a smoke.js PdfFonts.use check (part 2, 539/0; not mutated back out, it rests on the same picShaped the unit rows prove). No docs mention the test. Next: group B (RV2).

Review round 1, group B (RV2, RV3, RV4) done: picText split into picBase (NFC, removals, Zs; joiners and whitespace kept) and picTail (trailing joiners), picCT is picBase, picPlan shares picCut between the right-to-left branch and a new left-to-right branch for text over 63 units (clusters in logical order, no reversal); the tail strip is applied once to the whole text and to each slice. picClusters sets the font shorthand first, then fontVariantLigatures and fontKerning. Checks: a unit row (picBase/picTail), four smoke.js rows in part 2 (Persian ZWNJ in the ToUnicode text, picPlan on Thai, Thai with ZWSP, Tibetan and Khmer, the saved file's glyphs and no "?" note, the span's computed kerning); all four fail on the old code (539/4), pass on the new (543/0); unit 699/0. Next: group C (RV5, RV6).

Review round 1, group C (RV5, RV6) done: picVisual mirrors a neutral cluster when its x1 is at or before the nearest earlier measured cluster's x0 (0.005 em tolerance: layout units are 1/64 px, 1e-6 failed); picPlan cuts a right-to-left stretch into runs by picSegs (colour or plain; whitespace and clusters with no room join the run before) and picCut now takes (vis,texts,b0,b1); picDraw calls colorOf on each piece's columns (colorShare/colorOf take optional cw,c0,c1). Checks: unit row for the column range (700/0), two smoke.js rows in part 2 (545/0). Not covered: the pdfium red-ink reading of a saved line (the piece kinds d1,d0,d1 are asserted instead). Next: group D (RV7, RV8).

Review round 1, group D (RV7, RV8) done: streams.js picBlank (shared by picRedact), picFp, picClr (cleared codes by font fingerprint), blankPicFonts (run from dropGone: union of codes drawn by saved pages, forms and /AP; unreadable holder = draws all), rpPairs (pure; head and tail decided together in inPlace's predicate). Checks: unit row for rpPairs (701/0); four smoke.js rows in the redaction section (part 2 549/0); without the streams.js fix the three leak rows fail (546/3). Next: group E (RV9 to RV13).

Review round 1, group E (RV9 to RV13) done: smoke.js rows (gap TJ number read back; garden inline edit shares one BT, no extra BT or white cover, via check_pdf t3facts 'rn'; header's ' End' word against a Range; two-cluster field in Print, Page images, Text export and the /AP; watermark kerning width), Measure.raw takes o.kern==='auto', textBody passes kern:o.kern||'none', wmOps sets kern:'auto'. Part 2 556/0.

Review round 1, group F (RV14 to RV16) done: smoke.js part 2 has picGate (emoji d0 and Han d1) before the golden section and okPx (skips with one 'skipped:' entry) on the colour and pixel rows; a new section 'A flag, and Find over pictured text' (flag d1 on Windows, d0 elsewhere; Find finds the Latin word, the Han word and the emoji in a saved file); the roadmap's Tests line lists only what exists and names the whole-roadmap-string check as not done; the tour step says 'in your text' (unit row fails on the old tour, 700/1; now 701/0); docs: testing.md (gate, tolerances, counts: unit 701, server 64, browser 509+558+144 = 1211), text-and-fonts.md, pdf-output.md, status.md's limits. Server 64/0. Not mutated: the gate rows (they only skip). Next: nothing in this round.

Review round 2, group G (RV17, RV18) done: streams.js blankPicFonts (listed(), per-tag drawn, form() marks the parent's fonts), picRedact (picCopy). Smoke part 2: rdDo takes a marks callback with a page index and a mid-step (rdForm adds a resource-less form with pdf-lib); rows 'two pages sharing a pool each redact another pictured word' without and with the form. Old streams.js: the first row fails and the form row times out (the save fails); new: part 2 560/0, unit 701/0. With the form, page 1's own fonts (and the original it still lists) stay whole by the decision, so the row checks page 2's own font only; pdf-output.md corrected. Next: group H (RV19 to RV21).

Review round 2, group H (RV19 to RV21) done: glyphs.js picClusters, picVisual, picPlan; smoke.js part 2 rows RV19, RV20, RV21 and the kr4 row ('none/normal', 'auto/normal'); status.md limits. Old glyphs.js: 559/4 failed (RV19, RV20, RV21, kr4); new: part 2 563/0; unit 701/0. Next: group I (RV22, RV23).
Review round 2, group I (RV22, RV23) done: smoke.js watermark row (colour clause behind picGate; okPx records the skip), facts() fallback gains ap, cs, chars; glyphs.js comments; testing.md gates; roadmap Tests line. No mutation (gate logic). Part 2 run and unit 701/0 checked. Next: nothing in round 2.
Review round 3, group J (RV25, RV24, RV26) done: streams.js picFp(d,ctx), apForms, picGone, blankPicFonts reads N/D/R; save.js dropGone(d,id,gone,rec) and the base block before the writer's dropGone (PDFArray added to its destructuring); smoke.js part 2 rows RV25 (two saves), RV24 (text box under a mark, deleted, stamp; the 4 rows fail on the old code, 563/4 against 567/0 part 2) and the inCs clause of the 'seven' row; pdf-output.md and status.md. Unit 701/0.

## Review round 4 (the re-review's confirmed findings; decisions in the main session's scratchpad file rv141_r4_fixes.md)
- [x] RV31 base pass walks every page of orig
- [x] RV33 Remove hidden information's annotations recorded and dropped with the gone ones (annLeaves)
- [x] RV35 recordOut records the page's own pool codes (picPage)
- [x] RV32 check for the copied-source recorder
- [x] RV34 (group M, docs)

## Review round 5 (the re-review's confirmed findings; decisions in the main session's scratchpad file rv141_r5_fixes.md)
- [x] RV36 picPage walks resources (every code of the pool fonts a leaving page lists); base pass for pages not 'base', prep for unused pages of copied sources
- [x] RV37, RV38 (group O, docs)

## Review round 6 (decisions in the main session's scratchpad file rv141_r6_fixes.md)
- [x] RV39 picPage records the codes of a font's g<n> procedures; blankPicFonts keeps only codes the object has a procedure for
- [x] RV40 (docs)

## Gotchas
- The Edit and Write tools turn \uXXXX escapes in the text they are given into literal characters (invisible ones included, even U+2028, which breaks a JS line). After writing code with escapes, grep for non-ASCII characters, or insert the code with a Python script that reads it from a file; src/save.js's new block was fixed by a Python pass that escapes every non-ASCII character in it. Heredocs through Bash keep escapes, but a double-quoted node -e eats backslashes.
- picUnits details decided in step 1 (Claude's choices): at most one stretch per line (it runs to the first strong L after the last R, AL or AN character); a stretch holding only bidi controls and whitespace is no stretch; a tab or newline inside a stretch is a space in s and d; tab and newline outside a stretch stay in the text unit as they are; ZWSP, WJ, BOM, LS, PS and C0/C1 controls are dropped even inside a stretch, bidi controls only outside; the quick exit returns [] when stdText's text is empty (a lone variation selector); every unit has an rtl boolean. Bidi classes come from script and category tests (JS regexes have no Bidi_Class): a letter of a right-to-left script or a small punctuation list is R/AL, the Arabic-indic digits and signs are AN, any other letter, Nl and LRM are strong L.
- mirrorRtl takes a string (one character included) and swaps each mirrored character with its partner: brackets, quotation marks, a few math pairs, CJK brackets.
- B1 choices: the UTF-16 helper is `picU16` (not `u16`) to stay clear of any top-level u16. picCodes is a state machine (picState() makes {pool,used}); a unit's glyph codes are one request. ppemFor returns the final integer ppem: the bucket (256, 384, 512, 768, 1024, 1536, ...) lowered to the caps, null under 64; the glyph key uses ppemBucket(size). packMask pads the row-end bits with 0, so a solid mask is all zero bytes. charProcText 'd1' writes `wx 0 llx lly urx ury d1` with the box rounded outward to integers, the image placed at the exact box; a 'tail' is `<wx> 0 d0`. markSplit moves a trailing format character (ZWJ, ZWNJ) of the head into the tail, and only \p{Mn} counts as a mark (Mc like U+093F does not). slices strips leading whitespace from each piece's text (it stays in the picture), cuts back to the word boundary where one exists in the 63 units, merges a whitespace-only piece into its neighbour, trims trailing whitespace of the text if the merge pushed it over 63, and gives null when one cluster alone is over the max.
- 3a choices: the run writer lives in glyphs.js as PageOps.runLine; the pic path in text() is taken for any line whose picUnits is not one text unit equal to the line (so a line of text plus an invisible character also goes through runs; its std run is written by runShow like before). picClear (test switch) forgets the bitmap cache: the section that counts draws calls it first, because text objects now draw pictures in earlier sections.
- Step 5 check: tour unit row fails on the old tour.js (693/1) and passes on the new (694/0); corrected unsavableOf line ref in the audit.

Review round 3, group K (RV27 to RV30) done: docs only (status.md picture-glyph limits and Redact entry, roadmap.md v1.4.1 limits line, pdf-output.md three sentences) and the rasterizer header comment in src/glyphs.js. All four confirmed as defects.

Review round 4, group L (RV31, RV33, RV35, RV32) done: save.js annLeaves, dropGone(...,clean) and the base pass over every page of orig; streams.js picGone split into picWalk (shared) plus picPage, recordOut calls picPage; smoke.js part 2 rows RV31, RV33, RV32, RV35 after the RV24 rows. Old src: RV31, RV33, RV35 fail (568/3); recorder argument removed from prep: RV32 fails (570/1); fixed: part 2 571/0. All four confirmed as defects. pdf-output.md updated. Next: group M (RV34).

Review round 4, group M (RV34) done: docs only. status.md (form/appearance clause, the astral clause split, Redact entry as group L left the code, new limit for saving only some pages: Split builds the whole document and copyPages copies each pool font whole, so each part holds the other parts' pictured text), roadmap.md limits line, pdf-output.md. Confirmed as a defect. Next: Opus re-review (main session).

Review round 5, group N (RV36) done: streams.js picPage(node,ctx,annots) records every code (FirstChar..+Widths) of the pool fonts the page's resources, forms and (annots) appearances list, no content read; recordOut calls picPage(pg.node); save.js records every orig page that isn't a 'base' entry before dropGone, and prep records unused pages of copied sources (id!==base). Smoke part 2 rows RV36 a to d (deleted page, Extract, deleted page's comment, deleted copy of an inserted file's page): old src 571/4 failed, new 575/0; unit 701/0. RV35's row passes unchanged. Confirmed as a defect. pdf-output.md and status.md updated. Next: group O (docs).

Review round 5, group O (RV37, RV38) done: docs only. status.md: the picture-glyph limit keeps only Split's half (checked save.js parts: copyPages copies each pool font whole); Redact entry says a leaving page's pictured text leaves unless a saved page, form or appearance draws it, except a gone comment's appearance that can't be read. pdf-output.md already held group N's picPage sentence and the Split-only sentence; unchanged. Both confirmed as defects. Next: Opus re-review (main session).

Review round 6, group P (RV39, RV40) done: streams.js picPage records the codes of the font's /CharProcs keys (g<n>), no longer /FirstChar and /Widths; blankPicFonts filters each object's clear list to codes it has a procedure for (picBlank unchanged). Smoke part 2: RV39 rows (a) leaving page, big pool, (b) RV35 on a big pool, (c) a mark and a leaving page in one save; each asserts the file crosses code 32 (g33 and no g32). Old streams.js: 575/3 failed, new: part 2 578/0; unit 701/0. Correction to round 5's group O line: pdf-output.md's sentence was not Split-only (it also named printing and exporting some pages); it now says Extract (or another partial save) and deleting pages, and that printing and exporting build the same way but output pictures (RV40). status.md's limit now lists removed comments too. Both confirmed as defects. Next: Opus re-review (main session).
