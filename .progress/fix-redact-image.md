# Progress: v1.1.6 Hotfix: a picture wholly under a redaction leaves the saved file (fix/redact-image)

Branch `fix/redact-image`, worktree `.worktrees/fix-redact-image`, opened from main at v1.2.1's merge (5fbf6bf). The user asked for this as a hotfix on main ahead of v1.3.0 (2026-12-07), after v1.3.0's first review found it (S-redact-3; on main since redaction was written). v1.3.0 fixes the same thing in its rewritten inPlace (its review round 1, ZC1); when v1.3.0 later merges main, its version of inPlace wins and this branch's checks stay. CLAUDE.md's rules apply.

## Goal
When applied redactions (redbox objects) wholly cover an image on a page with no images taken out, the saved file must not keep that image. Today only its `Do` is removed: the image XObject stays listed in the page's /Resources /XObject, so its pixels stay in the file (pikepdf `page.images`, PyMuPDF `get_images()` or a raw object dump recover them). Keep the change to this fix, its checks and its docs.

## Cause (src/streams.js, PdfWriter.inPlace, main at 5fbf6bf)
- inPlace gives the page its own cloned /Resources and /XObject dictionary (`xo`) only inside `if(hid.length){...}` (images taken out).
- The redaction loop drops a wholly covered image with `edits.push([d.i,'']);used.add(d.i);`.
- The prune at the end (`if(xo){ ... xo.delete(k) }`) removes the images nothing draws any more, but only when `xo` is set. On a page with nothing taken out the dropped image's name stays, so sweepDoc keeps the referenced stream.

## Checklist
- [x] H1 The fix: a helper inside inPlace, `own()`, that gives the page its own resources once: `res=res0?res0.clone(ctx):ctx.obj({}); xo=xo0?xo0.clone(ctx):null; if(xo) res.set(pNm('XObject'),xo); pg.node.set(pNm('Resources'),res)`, doing nothing when it already ran. The hid branch uses it (replacing its inline clone, same behavior), and the redaction loop calls it just before a wholly covered image's `Do` is dropped. The prune then removes the dropped names. A name another `Do` on the page still uses stays (the prune keeps every name the new stream still draws), and other pages that share the image keep it (their resources are untouched).
- [x] H2 Checks (tests/browser/smoke.js, with check_pdf.py facts; docs/testing.md has the harness): (a) a page with one image wholly under a mark and nothing taken out, saved: pikepdf finds no /Image on that page and none in the file, seen failing on 5fbf6bf; (b) a page with two images, one wholly under a mark: exactly one image stays, the uncovered one; (c) an image shared by two pages (one XObject), wholly under a mark on one page only: the other page still has and draws it; (d) the existing redaction checks still pass. Use existing fixtures where they fit; a new fixture goes where the others are made.
- [x] H3 Docs: docs/audit-2026-12.md gets **S-redact-3** (high, confirmed; found in v1.3.0's first review on 2026-12-07; on main before; its cause, fix and check), unticked (the release ticks it). docs/roadmap.md gets a v1.1.6 row in the version table (`fix/redact-image`, "Hotfix: a picture wholly under a redaction leaves the saved file", needs v1.2.1, runs beside v1.2.2 and v1.3.0, size S) and a short section after v1.1.5's. docs/notes/pdf-output.md's redaction paragraph says an image wholly under a mark leaves the file on every page; status.md too if it says otherwise. No merge preparation: the main session does it.

## Done
- H1 to H3: `own()` in inPlace (src/streams.js); fixture sharedimg.pdf (tests/browser/page.py); three checks in smoke.js before the Fonts-as-paths section (all three failed on 5fbf6bf, pass now; part 2 run: 238 passed); audit S-redact-3, roadmap v1.1.6 row and section, pdf-output.md. Choice: mark box x60 y185 w240 h155 covers images.pdf's photo; checks use an explicit pikepdf one-liner for per-page image counts.

- Review round 1, group 1 (H4 to H7): the prune in inPlace covers only names whose Do an edit dropped, keeps names drawn by resource-less forms and Type3 charprocs, and returns null (page as a picture) when one can't be read and a mark dropped a name; check for formimg.pdf fails on 268bcc8; check (a) also needs page text and the 120x80 image; sharedimg.pdf shares one indirect /Resources (check (c) fails with an in-place prune); testing.md names both fixtures.

## Wrap-up
- [x] Suites: unit 296 passed, server 64 passed, browser 672 passed, 0 known (known-failures.json is {}); all on the final code.
- [x] Docs checked against the final code (tour, shortcuts, status.md, decisions.md, README, files/model/extending need nothing: no UI, key or API change; audit, roadmap and pdf-output.md done in H3).

## Next step
Opus re-review of the fix round (main session).

- Review round 1 suites on the final code: unit 296 passed, server 64 passed, browser 673 passed, 0 known (known-failures.json is {}). Docs: pdf-output.md's redaction paragraph now names the prune's scope (dropped names only, forms and Type3 kept, picture fallback); the other docs need nothing.

## Review round 1 (the Opus review of 268bcc8, 2026-12-07)
3 findings and 1 nit, all confirmed by a skeptic. The brief with the evidence and the main session's **Decision** for each: C:/Users/peter/AppData/Local/Temp/claude/52adf86ead55a873/6bc8992d-a211-49a9-88c8-89974d548b6c/scratchpad/rv116_fixes.md. Each item gets a check that fails without its fix (H7 is docs only).
- [x] H4 The prune removes only the names this pass dropped, and keeps names drawn by resource-less form XObjects and Type3 fonts (a picture when one can't be read); a fixture and a check.
- [x] H5 Check (a): the page stays text and the remaining image is the 120x80 graphic.
- [x] H6 sharedimg.pdf: the two pages share one /Resources dictionary; check (c) proven against an in-place prune.
- [x] H7 testing.md: the two fixtures.
- [x] The suites (unit, server, browser) after the round.

## Review round 2 (the Opus re-review of f9e0096, 2026-12-07)
1 must-fix and 2 nits, all confirmed. The brief with the evidence and the main session's **Decision** for each: C:/Users/peter/AppData/Local/Temp/claude/52adf86ead55a873/6bc8992d-a211-49a9-88c8-89974d548b6c/scratchpad/rv116b_fixes.md.
- [x] H8 (must-fix) Shared and inherited resource dictionaries: inPlace records the refs of the pictures whose Do it dropped (both paths); one shared 'which names does this content draw' scan; after the page loop and before sweepDoc, every saved page and reachable form that lists such a ref without drawing it gets its own clone without the name; a fixture and checks that fail before the fix.
- [x] H9 The readability decision comes before the covers block, so notes.under isn't bumped for a page saved as a picture.
- [x] H10 pdf-output.md and S-redact-3 say exactly what the code does.
- [x] The suites (unit, server, browser) after the round: unit 296 passed, server 64 passed, browser 676 passed, 0 known.

- Review round 2, group 1 (H8 to H10): `streamText` and `bareNames` helpers shared by inPlace's prune and the new `PdfWriter.dropGone` (streams.js; called in save.js build after the page loop, before sweepDoc), which uses the refs recorded in `this.redGone`; the bare-stream readability decision comes right after the form check in the redaction block (H9: notes.under can't be bumped for a page that then returns null; redDrop is set only for named Do). Fixtures sharedres/inheritres/formres and three smoke checks (failed on the old code: 239 passed, 3 failed; now part 2 242 passed). pdf-output.md, audit S-redact-3 and testing.md updated. Suites on the final code: unit 296, server 64, browser 297 + 242 + 139 = 678, 0 failed.

## Review round 3 (the Opus re-review of 3b66fa7, 2026-12-07)
4 findings, all confirmed (1 must-fix). The brief with the evidence and the main session's **Decision** for each: C:/Users/peter/AppData/Local/Temp/claude/52adf86ead55a873/6bc8992d-a211-49a9-88c8-89974d548b6c/scratchpad/rv116c_fixes.md. The main session's own browser check of 3b66fa7 with the real PDF.js 3.11 passed (sharedres, inheritres and formres: the 8x8 picture gone from each saved file; main keeps it in all three).
- [x] H11 (must-fix) The picture path records the page's pictures in redGone before replacing /Resources; a fixture and a check.
- [x] H12 dropGone descends only into forms the owner draws; a listed but undrawn form that reaches a recorded ref loses its name; Type3 fonts, patterns and appearance streams documented as a limit; a check.
- [x] H13 A redacted page whose own content can't be decoded is saved as a picture (no notes.under bump); audit S-redact-5; a fixture and a check.
- [x] H14 The roadmap's v1.1.6 bullet and a merge note in v1.3.0's section; S-redact-3's Check line.
- [x] The suites (unit, server, browser) after the round.

- Review round 3, group 1 (H11 to H14): `recordOut` in the picture branch (save.js), dropGone follows only drawn forms and removes undrawn forms that reach a recorded ref, an unreadable redacted page returns null from inPlace, fixtures partres, undrawnres, badflate and three smoke checks (all three fail on ed77f62: 242 passed, 3 failed; part 2 now 245). Docs: status, pdf-output, audit (S-redact-3 Check line, new S-redact-5), roadmap (v1.1.6 bullet, v1.3.0 merge note), testing.
- Review round 3 suites on the final code: unit 296 passed, server 64 passed, browser 679 passed, 0 known (known-failures.json is {}). Docs checked against round 3's commits (status, pdf-output, audit, roadmap, testing already updated; files/model/extending/decisions need nothing: no UI, key or API change).

## Review round 4, the last (the Opus re-review of df37850, 2026-12-08)
The completeness pass found 3 more leak paths, 1 pre-existing gap and 2 nits, all confirmed. The brief with the main session's **Decision** for each: C:/Users/peter/AppData/Local/Temp/claude/52adf86ead55a873/6bc8992d-a211-49a9-88c8-89974d548b6c/scratchpad/rv116d_fixes.md. After this round, rarer paths are documented as limits and the hotfix merges.
- [x] H15 recordOut records forms too (a picture inside a form on a page saved as a picture); a check.
- [x] H16 Duplicated pages: recorded entries matched by a content fingerprint as well as the ref; a check.
- [x] H17 Extract records what the left-out redacted pages would drop; a check.
- [x] H18 /Thumb and /PieceInfo leave redacted pages (and pages with images taken out); audit S-redact-6; a check.
- [x] H19 and H20 The limits' wording (soft-mask groups included) and S-redact-3's Check line, the roadmap's fixtures.
- [x] The suites (unit, server, browser) after the round: unit 296 passed, server 64 passed, browser 684 passed, 0 known (known-failures.json is {}).

- Review round 4, group 1 (H15 to H20): `redAdd`, `fpOf`, `isRec` in streams.js (tag or stream fingerprint; the full hash only when the coarse key matches), recordOut records forms too and dropGone also visits recorded forms; build copies the redacted pages an Extract leaves out, runs inPlace/recordOut on the copy and restores `notes`; the page loop deletes /Thumb and /PieceInfo when `red||p.hid?.length`. Fixtures formpicres, thumbpg; five smoke checks (all fail without the fix: 245 passed, 5 failed; now part 2 250; suites on the final code: unit 296, browser 684, 0 failed). Docs: audit (S-redact-3 wording and Check line, S-redact-6), status, pdf-output, roadmap.

## Review round 5: the last fixes (the Opus re-review of 10dcaad, 2026-12-08)
Round 4's re-review found one regression of that round (the left-out loop with a source pdf-lib can't open) and 2 nits, each spelled out; the main session has them applied without another Opus review. The brief: C:/Users/peter/AppData/Local/Temp/claude/52adf86ead55a873/6bc8992d-a211-49a9-88c8-89974d548b6c/scratchpad/rv116e_fixes.md.
- [x] H21 (must-fix) the left-out loop skips a source that can't be opened and keeps each opened source; a check.
- [x] H22 a record-only inPlace run leaves the twins' glyph lists alone; a check.
- [x] H23 pdf-output.md's redaction paragraph; status.md and pdf-output.md name every partial save.
- [x] The suites (unit, server, browser) after the round: unit 296, server 64, browser 686, 0 known.

- Review round 5 (H21 to H23): the left-out loop skips a null/short source and keeps freshly opened sources in a local Map `extra`; `inPlace(pg,p,only)` skips the inline text step for record-only runs (no glyph reaches the twins); two smoke checks (an unreadable source's Extract; a yen sign edit on a left-out redacted page not in the extract's ToUnicode), both fail on 3d6b26e. Docs: pdf-output paragraph cleaned and names every partial save, status.

## Gotchas
- Stay in this worktree; two other lanes work at the same time (v1.2.2 in .worktrees/feat-eraser, v1.3.0 in .worktrees/feat-stacking). Never use `git stash` (shared by every worktree); never detach HEAD (to test a check against old code use `git checkout <rev> -- <files>`, then `git checkout HEAD -- <files>`).
- Run the suites from this worktree's tests/ folder: `npm run unit`, `npm run server`, `npm run browser` (several minutes; in the background; `FOLIO_PART=1|2|3` runs a third). `bash build.sh` first for the browser suite.
- smoke.js's sections share one scope: give new variables unique names and run `node --check tests/browser/smoke.js`. In `page.evaluate` code use plain DOM, never Playwright-only selectors such as `:has-text`.
- On this machine use the main checkout's tests/.venv/Scripts/python.exe for pikepdf and pdfium scripts, and `python`, not `python3`.
- A server you start (python -m http.server) binds 127.0.0.1 and is stopped by its PID before you finish.

- Review round 4 suites on the final code: unit 296 passed, server 64 passed, browser 684 passed, 0 known. Docs checked against round 4's commits (audit, status, pdf-output, roadmap, testing already updated; files/model/extending/decisions need nothing: no UI, key or API change).
- Review round 5 suites on the final code: unit 296 passed, server 64 passed, browser 686 passed, 0 known (known-failures.json is {}). Docs checked against round 5's commits (status and pdf-output already updated; files/model/extending/decisions need nothing: no UI, key or API change).
