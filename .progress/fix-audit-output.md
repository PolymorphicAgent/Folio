# Progress: v1.1.4 The audit's standalone fixes, part 2: output (fix/audit-output)

Branch `fix/audit-output`, worktree `.worktrees/fix-audit-output`. The plan is this version's section of docs/roadmap.md (copied below as the checklist); the items' causes and fix sketches are in docs/audit-2026-12.md (section "Standalone app bugs"). CLAUDE.md's rules apply. Each item carries the main session's **Decision**: follow it.

## Goal
The output third of the audit's standalone list, each fixed with a regression check where the harness can reach it (a unit check for pure logic, otherwise a browser check in tests/browser/smoke.js, with pikepdf or pdfium reading the saved file where the bug is in the file). An item found not to be a bug moves to the audit's "Refuted" list with the reason, and is unticked here with a note.

## Checklist (from docs/roadmap.md), in the groups the agents take in turn
Group 1, a removed user font (the high one, first):
- [x] C2-1 Text in a user font that's no longer in the list throws in PdfFonts.face and stops its whole page from drawing (src/pdffonts.js, src/fonts.js, src/core.js)
  **Decision:** an object whose `o.tw` (or its PDF font's `I.tw`) names a user font that isn't loaded (removed, not loaded yet at startup, or missing in this browser: a library document, a backup, a parked document from before the removal) measures, draws and saves in its standard family (`o.font`), with no error. `o.tw` stays, so the object gets its font back when the same font is added again or finishes loading (UserFonts.changed already lays out again; check that re-adding gives the same key). Guard every reader of `TWINS[...]` that can meet such a key, not only face(): twinOf, width, the save path (PageOps.text, twinsDone), the font chooser and the Inspector's font label. Also paint each object in syncObjs inside its own try/catch (console.warn naming the type), so one object's failure can never leave the rest of a page unpainted. Checks: add a user font, set it on a text box, add a second object after it on the page, remove the font: both objects paint, the text box is in its standard family, saving works and the saved text box uses a standard font; adding the font back gives the text box its font again. A check for the per-object guard (for example, wrap one type's paint to throw for one object: the page's other objects still paint).

Group 2, edits in the PDF's own fonts:
- [x] C2-3 Size and color changes made during an Edit text session are lost when the edit is written into the original text operation (src/streams.js)
  **Decision:** the audit's fix: the TextEdit.done wrapper sets `o.inl` only when the style is the one the session started with (styleKey(o)===S.style0: no size, color, font, bold or italic change; check styleKey covers them all), otherwise it deletes `o.inl`, so the edit is saved as a normal text object. Check: edit one line of a PDF, change its size and color in the same session, save: the saved file has the new size and color (pikepdf: the Tf size and the fill color of the operation showing the new text, or a pdfium render).
- [x] C2-2 Switching documents clears PdfFonts.cache, and only documents reopened from the library get their PDF fonts back (src/pdffonts.js, src/library.js)
  **Decision:** the audit's first fix: drop the `App.fromLib` gate in Lib.refont, so after any document switch an object whose `o.pf.bn` is set and whose PdfFonts.of(o) is null finds its font again on the 'text' event (a document without such objects costs nothing). Make sure it also runs for a document opened from a file and parked, and for one restored from a backup. Check: open a PDF from a file (not the library), edit a line in its own font, switch to another document and back, then save: on screen fontOf(o) is the PDF's font again, and the saved edit uses the PDF's font (pikepdf: the font resource its text uses has the PDF font's BaseFont), not a standard font.

Group 3, the writer:
- [ ] C3-3 (refuted in review round 1, AC6: pdf-lib's normalize wraps /Contents; now in the audit's Refuted list; its check stays as a guard) Folio's drawing is appended without q/Q around the page's own content (src/save.js)
  **Decision:** the audit's fix: once per output page, before the first appended stream, wrap the page's existing /Contents in a balanced `q ... Q` (a 'q' stream before, a 'Q' stream after); a page inPlace already rewrote as `q ... Q` needn't be wrapped again (harmless if it is). Check: a new test PDF (tests/browser's reportlab maker, or a hand-written stream) whose content ends with its graphics state changed (an unbalanced q, a cm that scales and moves, a fill color left set); add a rectangle and a text box, save: a pdfium render shows them where Folio drew them (compare with the same objects on a clean page, or sample pixels at the expected spot), and the saved content balances.
- [x] C3-7 URLs are written with PDFString.of, unescaped: an unbalanced parenthesis or a backslash corrupts the object (src/save.js, src/pagetools.js)
- [x] S-chars-16 Link and bookmark URLs aren't ASCII; measurement unit text is written the same way (src/pagetools.js, src/save.js, src/measure.js)
  **Decision (both):** one pure helper, in a unit-tested block, turns a URL into the ASCII the spec wants: `new URL(u).href` when it parses (it percent-encodes non-ASCII paths and punycodes hosts), otherwise the non-ASCII characters percent-encoded. Link and bookmark URIs are then written as hex strings of those ASCII bytes (PDFHexString), which need no escaping. `o.url` keeps what the user typed (the link dialog shows it as typed); only the file gets the encoded form. measure.js's /R and /U unit text uses PDFHexString.fromText. Checks: unit checks for the helper (parentheses, a backslash, a non-ASCII path, a non-ASCII host, a plain URL unchanged); a browser check that saves a link to `https://example.com/a(b\c/ü?q=ä` and a bookmark with a URL: pikepdf opens the file and reads each /URI as the percent-encoded ASCII.
- [x] C3-9 A deleted page's content is kept in the file by a non-Link annotation's GoTo action (src/save.js)
  **Decision:** the audit's fix: fixAnnots also remaps or drops GoTo destinations in /A and /AA of non-Link annotations (widgets included), and pruneFields does the same for a field's /AA, with the same page mapping; an action whose target page is gone is deleted. Then look at the other ways a deleted page can stay reachable (the catalog's /OpenAction, named destinations in /Dests or the /Names tree, outline items): fix any that keep a deleted page's content in the file the same way, or note in this file why they don't. Check: a test PDF with a push button whose /A is a GoTo to page 3 (plus a Link to page 3); delete page 3, save: pikepdf finds none of page 3's content in the file (search every stream for its marker text), and the button's action is gone; a GoTo to a kept page is remapped and still works.

Group 4, fonts in saved files:
- [x] S-chars-17 Text-box comments always get /DA /Helv (src/save.js)
  **Decision:** the audit's fix: the DA names `FFONT[o.font||'sans']` (forms.js). No /DS. Check: saved serif and mono text boxes have /TiRo and /Cour in their /DA (pikepdf).
- [x] S-cid-1 A CID-keyed CFF user font whose glyph ids differ from its CIDs draws the wrong glyphs in pdfium (src/pdffonts.js, src/fonts.js)
  **Decision:** embed a CID-keyed CFF font as its bare CFF table (FontFile3 /Subtype /CIDFontType0C) instead of the OpenType wrapper, keeping the codes and /W by CID (the spec's way, and how Acrobat writes such fonts). If pdfium still draws the wrong glyphs that way, renumber the charset to identity instead (as cffToCID does for name-keyed fonts) and write the codes and /W by glyph id. Name-keyed CFF fonts converted by cffToCID may stay as they are. The browser check 'saved, their glyphs are the right ones: drawn like the font file itself, by CID' must pass and its entry leaves tests/known-failures.json; the identity-font check keeps passing, and the suite's PDF.js stand-in still draws both right.

Wrap-up (the agent's part; the main session does the merge prep):
- [x] Unit, server and browser suites pass (counts below)
- [x] docs/status.md and docs/notes/ updated where behavior changed; docs/decisions.md for any choice the user should know about

## Done
- C2-1: Twin.get returns null for a key missing from TWINS; PdfFonts.face ignores a twin key not in TWINS (fontOf falls to o.font); FontPick.cur shows std for it; syncObjs paints each object in its own try/catch; UserFonts.changed warns instead of swallowing. o.tw is kept. Checks in smoke.js (part 2, fonts section): removed font paints with its page's other objects, saves in Times-Roman, returns on re-add, a throwing paint leaves others painted. Without the fix the check crashes. Added ObjTypes to window.__f in tests/browser/page.py.
- C2-3: TextEdit.done wrapper records o.inlS (styleKey at the session's end, null if the style changed from the PDF's own) and sets o.inl only while styleKey(o)===o.inlS, else deletes it, so a restyled edit is saved as a normal text object. inlS is dropped wherever inlA is (unkeepAt, clipIn). Check in smoke.js part 2 (fonts section), fails without the fix.
- C2-2: dropped the App.fromLib gate in Lib.refont (it only reloads when an object has pf.bn and PdfFonts.of is null, so other documents cost nothing). Check in smoke.js part 2 (fonts section): file-opened doc, edit in PDF font, switch away and back, fontOf/PdfFonts.of is the PDF font and the saved file has two Carlito resources; fails without the fix.
- C3-3: PageOps.done wraps the page's /Contents in q/Q once per page (WeakSet on the writer). Check in smoke.js part 2 (before 'Fonts drawn as paths'), test PDF from tests/browser/mkaudit.py (called by page.py). The page's own unbalanced q stays unbalanced (depth 1 in the check), only Folio's part is isolated.
- C3-7/S-chars-16: urlAscii (unit-tested) + pdfUri hex strings in save.js and pagetools.js; measure.js R/U use PDFHexString.fromText (no browser check for measure). A plain URL gets a trailing slash from URL.href: the old link check now expects it.
- C3-9: eachActionOf/goToFixer in save.js; fixAnnots handles non-Link annots' and the page's A/AA, pruneFields the fields'. OpenAction, named dests and bookmarks were already handled. Check in smoke.js (same section).
- Independent check of group 3: C3-3's wrap was redundant (pdf-lib's PageLeaf.normalize, called by PageOps' constructor, already wraps /Contents in q...Q), and its browser check passed without the fix; removed the PageOps.done change, kept the check as a guard. C3-7, S-chars-16 and C3-9 checks fail without their fixes.
- S-chars-17: the FreeText /DA names FFONT[o.font] (/Helv, /TiRo, /Cour). Check in smoke.js part 2 (comments section); fails without the fix.
- S-cid-1 (superseded by AC8, see Done (group C)): PdfWriter.twinsDone embeds a CID-keyed CFF (E.T.cid, which includes converted name-keyed fonts) as its bare CFF table, FontFile3 /CIDFontType0C. The sparse-font glyph check passes (corr > 0.85) and its entry left known-failures.json (now {}). cidcheck.py reads either wrapper and takes the font file as a 4th argument. The 'saved as CIDFontType0 with FontFile3' check accepts /CIDFontType0C. The renumbering fallback wasn't needed.

## Next step
The main session runs the server and browser suites on the merge of main (a78d0c7) and an Opus re-review of review round 2 and the merge; then its browser check and the release prep.

## Gotchas
- NEVER use `git stash`: the stash is shared by every worktree of this repository, and on 2026-12-04 two lanes popped each other's stashes. To see a check fail without its fix, put the old files back with `git checkout <commit> -- <files>`, rebuild and run the check, then restore them with `git checkout HEAD -- <files>`.
- Run the suites from this worktree's tests/ folder: `npm run setup` once, then `npm run unit`, `npm run server`, `npm run browser` (about five minutes; run it in the background and wait for its notification).
- Other lanes work in .worktrees/fix-audit-interaction (v1.1.5) and .worktrees/fix-audit-data (v1.1.3) at the same time: stay in this worktree. Both edit tests/browser/smoke.js too, so put each new check in the existing section closest to its feature.
- On this machine use `python`, not `python3`.

## Suite counts (wrap-up)
Unit 263 passed, 0 failed; server 64 passed, 0 failed; browser 369 passed, 0 failed, 0 known (known-failures.json is {}). Passed on the first round.

## Review round 1 (Opus review, 2026-12-05): fixes
Findings and decisions: the session scratchpad's rv114_fixes.md (named in the agents' prompts). Never use `git stash`.
Group A, text and fonts:
- [x] AC1 Lib.refontPage(p), view-free; awaited before the writer for unbound PDF fonts; multi-page check
- [x] AC2 a font picked in More fonts during a session counts as a change (S.fontSet): no keepLine, no revert
- [x] AC3 inlKey covers background, opacity and line spacing when set (old keys unchanged); legacy edits keep o.inl through an empty session
Group B, the writer:
- [x] AC4 /CO filtered by the kept fields
- [x] AC5 article-thread /B removed when the page set changes, from copied pages, and in Out.parts
- [x] AC6 (not a defect: every append path goes through PageOps and so normalize; the C3-3 tick above is stale) C3-3 moved to the audit's Refuted list (pdf-lib's normalize wraps); every append path checked
- [x] AC7 the picture fallback's /Resources has Font, XObject and ExtGState (save no longer crashes)
- [x] ACN1 a dropped GoTo's /Next chain takes its place
- [x] ACN2 C3-9 checks: /AA, page /AA, /Next, the insert run; destsToIdx remaps page /AA
- [x] ACN3 urlAscii survives a lone surrogate
Group C, fonts in saved files, docs:
- [x] AC8 every CFF font with the OpenType wrapper; non-identity CID fonts get an identity charset and codes by glyph id; char-box, line-break and PDF.js checks
- [x] ACN4 bold and italic left out of /DA on purpose (audit, pdf-output.md, decisions.md)
- [x] ACN5 docs consistent with AC8; status.md's v1.1.4 bullet moved to the feature sections

Done (group A): AC1 Lib.refontPage (view-free, per-page pending promise; wrapper on PdfWriter.build awaits it; prewarmed in Docs.activate and Lib.open); AC2 S.fontSet from FontPick.apply (streams.js `same`, text.js revert); AC3 inlKey appends bg/opacity/lh only when set, legacy edits (no inlS) keep o.inl through a session that leaves the style, nothing touched when the session changed nothing. Checks in smoke.js part 2 (four, each seen failing on the previous src); font3.pdf in page.py; TextEdit and inlKey exposed on __f. Unit 263, browser parts 1-3 pass.

Done (group B): AC4 pruneFields collects kept field refs and filters /CO; AC5 /B deleted with /Threads when the page set changes, always from non-base pages, and from parts in Out.parts; AC6 audit/roadmap/note updated, all appenders (header/footer, watermark, OCR, Measure, inPlace, picture) checked: PageOps->PageRes->normalize first, so refuted; AC7 picture /Resources has Font, XObject, ExtGState; ACN1 eachAction rewritten (a dropped action's /Next chain takes its place); ACN2 gotos.pdf extended (widget /AA, page /AA, /Next chains, calc field in /CO), insert run, destsToIdx remaps page /AA; ACN3 urlAscii via TextEncoder, unit case added. Checks in smoke.js part 2 (writer section, plus threads.pdf in mkaudit.py). Without the fix: GoTo/chain/CO/thread/picture checks fail (the picture one times out on the crash); the insert check was not run against the old src. Unit 263, browser part 2 152 passed.

Review of group B: the dict branch of eachAction now drops dangling entries from a dropped action's /Next before using the first one (it threw on a non-dict). Suites: unit 263, part 2 152 pass; the old src fails the GoTo, chain, CO, thread and picture checks.

Done (group C): AC8 cffKit (shared helpers, cffToCID refactored onto it) and cffIdentity (fonts.js): a CID-keyed CFF with non-identity charset is laid out anew with an identity charset; Twin.get keeps the rewritten copy as F.emb (sfBuild, OTTO), twinsDone embeds E.T.emb||E.T.bytes as /OpenType always, codes are glyph ids; only if the rewrite fails do F.cid/F.gid (codes by CID) stay. The bare-CFF path is gone. Checks: unit (identity charset, font still reads, idempotent); smoke.js part 2 fonts section: pdfium char boxes of the Unifont lines < 2x font size and extracted text keeps its lines (both fail on the previous src: 0 boxes found and 'ABCDE ABCDE' on one line), the PDF.js stand-in canvas (zoom 3) compared with the font file by cffchk.py for the sparse and the full font, against a control text (passes before and after: a guard). ACN4: audit, pdf-output.md, decisions.md say bold and italic are left out of /DA on purpose. ACN5: files.md, fonts.js header, text-and-fonts.md, audit S-cid-1 resolution; status.md's v1.1.4 bullet moved into the Edit and Export rows. Suites: unit 264, browser parts 1-3 116, 155, 112 pass.

Next step: Opus re-review of the fix round (main session)


Suite counts after review round 1: unit 264 passed, 0 failed; server 64 passed, 0 failed; browser 381 passed, 0 failed, 0 known (known-failures.json is {}). Passed on the first round; docs checked against the round's commits (no changes needed).

## Review round 2 (first Opus re-review, 2026-12-05): fixes
Four real findings and seven nits, all to fix (findings, skeptics' verdicts and the main session's decisions: the main session's rv114b_fixes.md, passed to the fix round). Main (v1.1.3) is not merged in yet: the main session merges it once v1.1.5 has landed, then the re-review covers this round and the merge.
- [x] AF1 A legacy edit restyled in one session can't go back to the inline write in a later text-only session
- [x] AFN1 S.fontSet only when the font really changes
- [x] AFN2 The AC1 check also proves the PdfWriter.build wrapper
- [x] AFN3 refontPage's in-flight map can't keep a settled promise
- [x] AF4 eachAction remembers what it visited (no exponential walk; long chains reach their tail)
- [x] AF3 Links' action chains and an /OpenAction's /Next are fixed like other actions
- [x] AF2 The insert check really inserts gotos.pdf (a copy, not the base)
- [x] AFN4 Split parts fix field-level GoTo actions
- [x] AFN5 The copied-text regex's \s escapes
- [x] AFN6 The CIDFontType0 check requires /OpenType
- [x] AFN7 cffIdentity writes ROS Adobe-Identity-0 when it renumbers
Next step: fix round 2 (agents), then the main session merges main and runs the re-review.

Done (round 2, group A): AF1 streams.js records inlS for a legacy edit only if it was inlinable at session start (S.orig) and the session kept its style, else null; two checks (session size change then text-only session, saved at the new size; Inspector size change between sessions), both fail on 2391d60. AFN1 FontPick.apply sets S.fontSet only when pf.ln/tw change; check: picking 'This PDF' on a PDF line and Escape reverts (fails on 2391d60). AFN2 the AC1 check stubs Lib.refontAll for the switches and asserts page 3 is still unbound before saving; fails with the PdfWriter.build wrapper removed. AFN3 refontPage body runs in Promise.resolve().then after pends.set; no new check (the AC1 checks cover it). Unit 264, browser part 2 158 pass.
Next step: group B and C fixes (other agents), then the re-review

Done (round 2, group B): AF4 eachAction threads a `seen` Map (action dict -> {keep,out}), a dropped action's expanded /Next is remembered, depth cap 200; AF3 destsToIdx and fixAnnots walk every annotation's actions (Links too, after the Link-destination handling), an action-dict /OpenAction goes through eachAction with goToFixer; AF2 the insert check opens filler4.pdf (4 pages) first so gotos.pdf is the copy source; AFN4 partFields passes a goToFixer keeping only the part's pages. Checks in smoke.js part 2 (writer section): Link/OpenAction chains (deleting a page, insert run), eachAction self-array/long chain/shared GoTo (in-page, via __f.eachAction), Split field /AA (splitf.pdf). Without the fix (HEAD src): the GoTo, Link chain, insert-link, eachAction and Split checks fail; with destsToIdx's two walks removed the two insert checks fail. Unit 264, part 2 162 pass.
Next step: group C fixes (other agent), then the re-review

Done (round 2, group C): AFN5 the copied-text regex uses String.raw so its \s and 
 are real; AFN6 the CIDFontType0 check requires /OpenType; AFN7 cffIdentity replaces ROS with Adobe-Identity-0 (strings INDEX gets Adobe and Identity) and CIDCount with the glyph count; unit check relabels the test font's ROS supplement to 1 and fails on the previous fonts.js (reads Adobe-Identity-1, CIDCount 63487). Unit 265, browser part 2 162 pass. All three confirmed as defects.
Next step: the main session merges main and runs the re-review

Suite counts after review round 2: unit 265 passed, 0 failed; server 64 passed, 0 failed; browser 388 passed, 0 failed, 0 known (known-failures.json is {}). Passed on the first round; docs checked against round 2's commits (status, pdf-output, text-and-fonts, documents, files already match; no changes needed). All round 2 items (AF1-AF4, AFN1-AFN7) ticked.

Next step: Opus re-review of the fix round (main session)

## Merging main (v1.1.3, v1.1.5) (main session, 2026-12-05)
- a78d0c7 merges main at aa65005 (v1.1.3 and v1.1.5). Conflicts, all resolved: src/text.js (TextEdit.done reverts an unchanged session only when its own entry is on top and no font was set: `S.fromPdf&&own&&!S.fontSet&&...`), tests/browser/page.py (both sides' __f names; main's __fi line), docs/files.md (main's library.js and docs.js rows plus refontPage and refontAll), docs/notes/pdf-output.md and text-and-fonts.md (both paragraphs), docs/audit-2026-12.md (S-chars-17's resolution note; C1-6 ticked as on main).
- After the merge: unit 271 passed, 0 failed; build and node --check pass. tests/known-failures.json stays {}.
- To review with the merge: Lib.refontAll runs, not awaited, at the end of Docs._activate (now serialized by v1.1.3's sw), so it can still run after a quick second switch; TextEdit.done (v1.1.5's own/drop/revert) under streams.js's done wrapper (v1.1.4's same/keepLine/inlS).
- Release note: v1.1.4 merges after v1.1.5, so its FOLIO_BUILD 'v1.1.4' names a build that includes v1.1.5; the roadmap's History line says so.

## Review round 3 (second re-review, after the merge of main): group A
- [x] AG1 / AG1b Lib.refontPage carries a valid o.inl across the pf.ln rebind (no other place rewrites an existing edit's ln)
- [x] AG2 L26 covers the positive path (text-only session on a legacy edit keeps inl and inlS), comment corrected
- [x] AGN1 FontPick.apply compares with the session's starting font (S.fk0), so picking another font and back is no restyle

Done (round 3, group A): library.js refontPage re-keys o.inl when it matched before the rebind; fonts.js FontPick.apply sets S.fontSet=fk(S.o)!==S.fk0; page.py exposes styleKey. Checks in smoke.js part 2 (font section): stale-ln rebind keeps the key, legacy text-only session keeps inl/inlS, save after the rebind reads in order, twin-then-This-PDF reverts. All four fail on f94769f (also the legacy-restyle check, which depended on the sticky flag). Unit 271, browser parts 1-3 118, 210, 139 pass.
Next step: Opus re-review (main session)

## Review round 3: group B (writer)
- [x] AG3 A dropped action's list is listed once per distinct action (no exponential DAG)
- [x] AGN3 A dropped action shared by /A and a trigger splices its /Next once, onto a copy of the kept action
- [x] AG4 Split keeps a parent field's GoTo to a page in the part (destsToIdx numbers field actions, partFields maps in-part numbers)
- [x] AGN2 A numeric /OpenAction /D is the base's page (also pruneFields' fixer)
- [x] AGN5 (group C's item, done with the docs) the orphaned C3-3 Why/Fix lines are gone from the audit

Done (round 4, group B): save.js eachAction (expand dedupes entries that came from a dropped action by dict, a loop instead of a spread; the splice onto out[0] works on a clone, dedupes against the existing /Next, and replaces the holder's action only when something is added), destsToIdx walks /AcroForm /Fields (depth 30), build's /OpenAction and pruneFields fixer use num=n=>outRef(base+':'+n), formsave.js partFields(full,part,pgs,a,b). Insert (AG4 point 3) isn't a small change (the fields of copied files pass one fixer with no per-source numbering): left as it is, the loss documented in pdf-output.md (it was a drop before too: the orphan ref went to null). Fixtures: mkaudit.splitf has a second parent with a GoTo to page 1, mkaudit.acts (acts.pdf, registered in page.py). Four checks in smoke.js part 2 (DAG; Split in-part GoTo; unedited numeric /OpenAction kept plus deleted-page drop; shared dropped GoTo spliced once, stable on a second save); the first four fail on f94769f's save.js/formsave.js (the drop-case passes before and after). Unit 271, browser parts 1-3 118, 215, 139 pass.
Next step: Opus re-review (main session)

## Review round 3: group C (CFF unit check, audit file)
- [x] AGN4 The cffIdentity unit check relabels the whole ROS (Adobe-Japan1-6, CIDCount 23058, via fontTools in tests/mkcidfont.py relabel_japan1; FOLIO_CIDJ), asserts Adobe-Identity-0 and CIDCount = glyph count, and compares the CharStrings INDEX items byte for byte by glyph id
- [x] AGN5 Not a defect any more: group B already removed the orphaned C3-3 Why/Fix lines (only the Refuted entry at the end remains; grep finds no other orphans)

Done (round 4, group C): tests/run_unit_tests.py check rewritten; the check fails with d3be948's fonts.js (ROS copied raw: 'Adobe-Japan1-6' out), passes with HEAD's. docs/testing.md mentions relabel_japan1 (unit tests build it in a temp folder; setup needs nothing). Unit 271 pass.
Next step: Opus re-review (main session)

## Suite counts after review round 3
Unit 271 passed, 0 failed; server 64 passed, 0 failed; browser 470 passed, 0 failed, 0 known (known-failures.json is {}). Passed on the first round; docs checked against rounds 3 and 4 (pdf-output.md, testing.md, audit already match; no changes needed). Items AG1, AG1b, AG2, AGN1, AG3, AGN3, AG4, AGN2, AGN4, AGN5 ticked above.

Next step: Opus re-review of the fix round (main session)

## Review round 4 (third re-review, 2026-12-06): fixes
(The two headings above that said "round 4" were round 3's groups B and C; renamed.)
Findings, skeptics' verdicts and the main session's decisions: C:/Users/peter/AppData/Local/Temp/claude/52adf86ead55a873/6bc8992d-a211-49a9-88c8-89974d548b6c/scratchpad/rv114d_fixes.md.
Group A, the writer:
- [x] AI4 (must-fix) an inserted form's parent-field GoTos use their own source's page numbering before pruneFields (they no longer jump to the base file's page with the same index)
- [x] AIN1 a plain-array numeric /OpenAction is remapped, or dropped with its page
- [x] AIN2 testing.md names the font each CID check uses
Group B, inline keys and the font flag:
- [x] AI1 refontPage treats a key that differs only in the font's loaded name as valid (legacy edits from v1.1.3's rebind)
- [x] AI2 the saved-after-a-reopen check keys o.inl with the bogus name, so only refontPage's carry can make it inline
- [x] AI3 the bar's Font menu sets and clears the session's font flag like More fonts does (shared fontKey)
Group C, the main session's browser check:
- [x] AH1 a narrowed inline edit keeps the space before the changed word (positions from the PDF font's widths; the pick never takes whitespace outside the replaced span)
Done (round 4, group A): AI4 joinFields maps a joined field tree's GoTos with its source's numbering (own(), this.outRef/this.keep set in build; kept refs stay); AIN1 a plain-array numeric /OpenAction is rewritten with the page ref or dropped; AIN2 testing.md names the fonts. Checks in smoke.js part 2 (plain3.pdf, insform.pdf from mkaudit.py) fail on the previous src. Unit 271, browser part 2 217 pass. All three confirmed as defects.
Next step: group B (AI1-AI3), group C (AH1) (other agents).
Done (round 4, group B): AI1 inlKeyNoLn (streams.js pure block, unit-tested) blanks the ln element; refontPage re-keys when the stored key matches that way; AI2 the saved-after-reopen check keys o.inl with the bogus name (fails with the carry removed); AI3 shared fontKey (text.js), setTextProp records S.fk0 and sets S.fontSet for k==='font', FontPick uses fontKey. Checks in smoke.js part 2 (stale-ln legacy edit, bar Sans then This PDF reverts, bar Sans alone kept as a normal object, undone) fail on the previous src; unit 274, browser part 2 221 pass. All three confirmed as defects. text-and-fonts.md updated.
Next step: group C (AH1) (another agent), Opus re-review (main session)
Done (round 4, group C): AH1 confirmed as a defect. streams.js lineRefine (positions from the PDF font's widths, in keepLine) and onBase's start reach (base[7]), set to 0.08 em beside a space. Fixture garden.pdf (page.py, DejaVu Sans), check_pdf.py 'chars' query; three checks in smoke.js part 2: (a) the garden line fails on the previous streams.js (gap 1.7 pt, 'thepeas'; x 289.9 vs 292.1), (b) a changed first and last word, (c) two spaces before and after a changed word on a line of narrow letters: passes before and after (the model reads the PDF's double space as one, so the old estimate stayed inside the reach); kept as a guard. Unit 274, browser part 2 224 pass.
Next step: Opus re-review (main session)

## Suite counts after review round 4
Unit 274 passed, 0 failed; server 64 passed, 0 failed; browser 479 passed, 0 failed, 0 known (known-failures.json is {}). Passed on the first round. Docs checked against round 4 (files.md names inlKeyNoLn, text-and-fonts.md names fontKey; the rest already matched). Round 4's checklist (AI4, AIN1, AIN2, AI1, AI2, AI3, AH1) is done.

Next step: Opus re-review of the fix round (main session)

## Review round 5 (fourth re-review, 2026-12-06): fixes
The fourth re-review found nothing in groups A and B of round 4; two findings in AH1's pick and a testing.md nit. Findings, verdicts and decisions: C:/Users/peter/AppData/Local/Temp/claude/52adf86ead55a873/6bc8992d-a211-49a9-88c8-89974d548b6c/scratchpad/rv114e_fixes.md.
- [x] AJ1 the cover's own glyphs keep the 0.15 em reach; whitespace outside the span is rejected by its character (save path and on-screen gate); P.n, bump and gateN count only non-whitespace glyphs
- [x] AJ2 a check where lineRefine can't help fails without the whitespace rejection; text-and-fonts.md says what the pick guarantees
- [x] AJN1 testing.md: the large-font warning sits next to the Unifont Sparse sentence again
Done (round 5): AJ1 confirmed. keepLine's base is now [x0,y0,x1,y1,size,glyphs,0.15,0.15,spaceBefore,spaceAfter]; onBase(B,x,y,ws) rejects a whitespace glyph before the start (flag 8) or past the end (flag 9); csText items carry ws (code 32/160, or the two-byte font's ToUnicode via toUni in fontOf; unknown = letter); textGate passes /^\s+$/.test(string) and doesn't count whitespace; P.n and bump count non-whitespace only. AJ2: checks in smoke.js part 2 (gardentw.pdf with Tw 2 in page.py, EditKeep exposed on __f): the AJ1 check fails on 3b99a6c's streams.js ('dgrew', gate count 30 of 31); the fallback check (lineRefine marked done before the edit closes, so lineChars' estimate is used) fails with only the rejection line removed (gap 0, 'thepeas'). text-and-fonts.md and model.md state what the pick guarantees (an outside space is excluded while its estimated origin is on its own side; unknown characters count as letters). AJN1: testing.md's parenthesis sits next to the Unifont Sparse sentence. Unit 274, browser parts 1-3 118, 226, 139 pass.
Next step: Opus re-review (main session)


## Suite counts after review round 5
Unit 274 passed, 0 failed; server 64 passed, 0 failed; browser 481 passed, 0 failed, 0 known (known-failures.json is {}). Passed on the first round. Docs checked against round 5 (text-and-fonts.md, model.md, testing.md, files.md already match; no changes needed). Round 5's checklist (AJ1, AJ2, AJN1) is done.

Next step: Opus re-review of the fix round (main session)

## Review round 6 (fifth re-review, 2026-12-06): fixes
Four findings in round 5's pick and counts; findings, verdicts and decisions: C:/Users/peter/AppData/Local/Temp/claude/52adf86ead55a873/6bc8992d-a211-49a9-88c8-89974d548b6c/scratchpad/rv114f_fixes.md.
- [x] AK1 the whitespace flags only when the span's own edge character is not whitespace (deleting one space of a double space is saved)
- [x] AK2 base[5] is a lower bound on glyphs (a pure helper subtracts possible ligature joins), so ligature lines go see-through and inline again
- [x] AK3 one-byte fonts with a ToUnicode decide whitespace from it
- [x] AK4 a check that a forced edge miss keeps the cover and blocks the inline write
Done (round 6): AK1 confirmed in the code: spanSpaces (streams.js pure block) sets a flag only when the span's own edge character is not whitespace. No browser check: the editor's model collapses the fixture's double space into one (DBG output showed 'hills and beans' in t0), so a span edged by whitespace can't be made from garden.pdf; unit check on spanSpaces instead (fails without it: function absent). AK2: glyphMin (pure, unit-tested) is base[5] everywhere (keepLine, editRuns, unkeepAt; TextModel line carries st); ligs.pdf (fi and ffi glyphs) check fails with the old count (whole-line edit not see-through). AK3: fontOf sets F.ws from ToUnicode for any font (wsCode, unit-tested: code 3 mapped to space, 160 to a dagger, 32 without ToUnicode); no browser fixture (unit check only). AK4: check forcing an edge miss (base shifted 3.6 pt): the white cover stays and the write isn't inline; fails with P.n++ and bump(c,1) counting spaces again (the old 'd' stays in the text layer under the cover, so the check doesn't assert absence of 'dgrew'). docs: text-and-fonts.md, model.md, files.md. Unit 280, browser parts 118, 228, 139 pass.
Next step: Opus re-review (main session)


## Suite counts after review round 6
Unit 280 passed, 0 failed; server 64 passed, 0 failed; browser 483 passed, 0 failed, 0 known (known-failures.json is {}). Passed on the first round. Docs checked against round 6 (text-and-fonts.md, files.md, model.md already match; no changes needed). Round 6's checklist (AK1, AK2, AK3, AK4) is done.

Next step: Opus re-review of the fix round (main session)

## Review round 7 (sixth re-review, 2026-12-06): fixes
Four findings in round 6 (each the safe fallback, none a wrong write) and one nit; findings, verdicts and decisions: C:/Users/peter/AppData/Local/Temp/claude/52adf86ead55a873/6bc8992d-a211-49a9-88c8-89974d548b6c/scratchpad/rv114g_fixes.md.
- [x] AL1 the ligs.pdf check's narrowed edit replaces a span holding a joined glyph ('first' to 'best'), so keepLine's glyphMin is proven
- [x] AL2 the dead st branch goes (PDF.js has already normalized U+FB05/FB06); st and ſt are named among the residuals that keep the cover solid
- [x] AL3 covers saved by earlier versions count spaces as main did (no `gm` mark); covers made now carry `gm:1` and count only non-whitespace glyphs
- [x] AL4 docs: on screen, whitespace is recognised only for fonts PDF.js doesn't embed (embedded glyphs are private-use characters); a known gap in status.md
- [x] ALN1 files.md and model.md describe glyphMin, spanSpaces, wsCode, inlKeyNoLn and base[5] (a lower bound) correctly
Next step: fix round 7 (an implementer agent).
Done (round 7, group A): AL1 confirmed (check only): the ligs.pdf narrowed edit is now 'first' to 'best' (span holds fi/ffi); fails with keepLine's count back to the \S count. AL2 confirmed: st flag removed (TextModel.split, line object, glyphMin's parameter, its unit check replaced by 'st is never taken as a join'); docs name st, ſt, ft, tt as residuals. AL3 confirmed: patch `gm:1` set in editRuns, unkeepAt, keepLine; P.n, bump and textGate's note count whitespace glyphs for covers without it; check on ligs.pdf (gm deleted, base[5]=28) asserts no white cover in the saved file and fails without the `!c.gm` branches; gm lives on the patch, so snapshots, library and backups keep it. AL4: sentence in text-and-fonts.md and a known gap in status.md. ALN1: files.md and model.md. Unit and browser part 2 pass (229).
Next step: Opus re-review (main session)

## Suite counts after review round 7
Unit 280 passed, 0 failed; server 64 passed, 0 failed; browser 484 passed, 0 failed, 0 known (known-failures.json is {}). Passed on the first round. Docs checked against round 7 (text-and-fonts.md, status.md, files.md, model.md already match; no changes needed). Round 7's checklist (AL1, AL2, AL3, AL4, ALN1) is done.

Next step: Opus re-review of the fix round (main session)

## Review round 8 (seventh re-review, 2026-12-06): fixes
No product bug: one check that proves only one of AL3's three branches, one doc sentence on the wrong side. Findings, verdicts and decisions: C:/Users/peter/AppData/Local/Temp/claude/52adf86ead55a873/6bc8992d-a211-49a9-88c8-89974d548b6c/scratchpad/rv114h_fixes.md.
- [x] AM1 the legacy-cover check reads the see class and a file-level inline signal (and the ligature check too); each of the three gm branches, reverted alone, fails it
- [x] AM2 text-and-fonts.md: the missed-glyph guarantee is for gm covers; legacy covers keep main's counting
Next step: fix round 8 (an implementer agent).
Done (round 8): AM1 confirmed (test gap only, no src change). The legacy-cover check now edits ligs.pdf's first line whole (base[5]=30) and reads the saved page in order with pdfjs: the edit must sit before the second line (an inline write; a separate object is appended after it), plus no white cover and inl. The ligature check reads the saved order the same way (narrowed first-line edit before the second line's). textGate's branch can't be seen through the `see` class on ligs.pdf (the screen draws no space glyphs), so a direct call to textGate (exposed on __f in page.py) with a fake context proves it: a space counts for a cover without gm, not for one with it. Each branch reverted alone fails: `||!c.gm` in P.n (legacy check), in bump (legacy check, white cover), `||!o.gm` in textGate (the new direct check); all pass restored (part 2: 230). AM2: text-and-fonts.md's guarantee sits with gm covers; legacy covers keep main's counting (spaces can still make up for a missed edge glyph, accepted). model.md already says the same.
Next step: Opus re-review (main session)

## Suite counts after review round 8
Unit 280 passed, 0 failed; server 64 passed, 0 failed; browser 485 passed, 0 failed, 0 known (known-failures.json is {}). Passed on the first round. Docs checked against round 8 (text-and-fonts.md already matches; status, model, files, decisions, extending need no change). Round 8's checklist (AM1, AM2) is done.

Next step: Opus re-review of the fix round (main session)

## Review round 9 (eighth re-review, 2026-12-07): fixes
No product bug: the ligature check's whole-line edit is the last line in ligs.pdf's content order, so its order signal can't tell an inline write from an appended separate object; and one doc sentence names bump without its unknown-font exception. Findings, verdicts and decisions: C:/Users/peter/AppData/Local/Temp/claude/52adf86ead55a873/6bc8992d-a211-49a9-88c8-89974d548b6c/scratchpad/rv114i_fixes.md.
- [x] AN1 the ligature check also counts the saved page's beginText operations (as many as the original's, 2); proven failing with the whole-line edit forced to a separate object (where the order signal alone passes)
- [x] ANN1 text-and-fonts.md: bump's count for fonts without widths (the whole op, by its length, spaces included, as before)
Next step: Opus re-review (main session)
Done (round 9): AN1 confirmed (test gap only, no src change): the ligature check now also counts beginText operations in the saved page and in the original ligs.pdf (read with pdfjs getOperatorList) and asserts they are equal. The original has 3, not 2 as the decision guessed, so the check compares with the original's count instead of a constant. Proven: with the inline gate forced false for the 'Every desk is tidy now!' cover, the order regex still passed (text order identical) while the count was 4 against 3 and the check failed; restored, it passes (part 2: 230). ANN1: text-and-fonts.md's counting sentence says bump counts non-whitespace glyphs in fonts with known widths and text in a font without widths is dropped whole, counted by length, spaces included; model.md says nothing contrary. Unit 280 passes.

## Suite counts after review round 9
Unit 280 passed, 0 failed; server 64 passed, 0 failed; browser 485 passed, 0 failed, 0 known (known-failures.json is {}). Passed on the first round. Docs checked against round 9 (a test-only change plus the text-and-fonts.md sentence, already in; status, model, files, decisions, extending need no change). Round 9's checklist (AN1, ANN1) is done.

Next step: Opus re-review of the fix round (main session)

## Ninth re-review (2026-12-07): clean
No findings; one nit (text-and-fonts.md: a font without widths is counted as before, a Tj string by its bytes and a TJ array as one), applied by the main session. Next step: merge main (v1.1.5, v1.2.0 and the launch config) into this branch, then the release (main session).
