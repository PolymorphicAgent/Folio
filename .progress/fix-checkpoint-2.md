# v1.6.1 What checkpoint 2 found (fix/checkpoint-2)

**Goal:** what the user asked for at checkpoint 2, a version indicator at the bottom of the home page with the commit hash ("just for dummy-proofing"), and audit item R-drag-1 (a drag still running across a document switch acts on the other document), which v1.6.0's review found. **The user's testing (2026-12-14):** a light test found nothing to fix, the phone looked good, and main is pushed and live at folio.polimorph.dev.

**Base:** main at abc8033 (v1.4.2 merged, checkpoint 2 done). Size S.

## Decisions (the main session's; Claude's choices go into decisions.md as such, the user can change them)

- **D1 Which commit.** The commit the page was built from, stamped by build.sh: `git rev-parse --short HEAD` at build time, followed by `+` when the build's inputs differ from HEAD (src/ or build.sh with staged, unstaged or untracked changes: `git status --porcelain -- src build.sh` not empty). Without git, or outside a repository, the stamp is empty and no commit is shown. Not the deployed checkout's commit: the homelab's Docker image holds only folio.html and feedback.js (deploy/Dockerfile.folio and its .dockerignore), so the server can't know it without new deploy steps, and a stamp inside the page also tells a cached or downloaded copy apart from the live one.
- **D2 Where the stamp goes.** build.sh writes one line, `<script>const FOLIO_COMMIT='7c2e9d0';</script>`, between head.html and the main `<script>`: outside every source file, and outside the `/* @@JS */\nboot();` tail, which tests/browser/page.py's exposures and tools/split_html.py both anchor on. A classic script's top-level `const` is visible to the next script, and it runs first, so there is no TDZ. tools/split_html.py drops that line from head.html, so a split is still exact; its docstring says the round trip (`bash build.sh /tmp/check.html && cmp`) needs the same commit and the same clean state. Code that reads it guards with `typeof FOLIO_COMMIT==='string'`.
- **D3 The home page.** Below the documents table (`#hdocs`), so at the very bottom of the home page, a small muted line in the hm-note style: "Folio v1.6.1 · 7c2e9d0", or "Folio v1.6.1" with no stamp. The commit's tooltip: "Built from commit 7c2e9d0", or "Built from commit 7c2e9d0 with changes not yet committed" when it ends in `+`. The line is selectable text, readable in both themes and Opera's forced dark (docs/notes/look.md), and it stays at the bottom whether the table is empty, short or long.
- **D4 Feedback reports.** The report's `build` detail becomes FOLIO_BUILD plus ` (7c2e9d0)` when there is a stamp, so the homelab panel and the in-app preview show "Folio: v1.6.1 (7c2e9d0)". No server change: `build` is a plain string field (server/feedback.js LIM.field). The commit comes from no document.
- **D5 Releases in two commits** (CLAUDE.md's Merging bullet changes): (1) "Release vX: name the build, ..." with everything but folio.html (merge_prep.py, testing.md's counts); (2) `bash build.sh folio.html` on that clean tree, then "Release page for vX, built from <hash of (1)>" with folio.html alone. The merge message names that hash too. The live page then names the commit "Release vX", which `git log` and GitHub find.
- **D6 R-drag-1** (docs/audit-2026-12.md): (a) a document switch first aborts a running drag, while its own document is still active, so the drag's cancel reverts that document's change; find the one place every switch goes through before History is swapped (Docs.park or what calls it): the tab keys, a click or tap on another tab (a second pointer can do it during a drag), opening another document from the library or the home page, closing the active document; (b) every Drag.track cancel the audit lists (objects.js Drag.move, Drag.resize and Drag.rotate; comments.js's five; redact.js's box; text.js's box) reverts only its own entry, `History.revert(ent)` with the entry its own first move pushed, as measure.js does; (c) gestures that don't use Drag.track get the same look (the Pen's stroke, Crop, Place, the marquee, Organize's page drag, the Eraser, which already aborts on 'reset'): fix the ones a switch can leave acting on the next document and list the rest as checked. After a switch, Escape, a release or a blur change nothing in the next document, and it isn't marked dirty.

## Checklist

Group A, the version:
- [ ] A1 build.sh's stamp (D1, D2) and split_html.py (D2)
- [ ] A2 the home page line (D3); its CSS immediately before the `/* @@CSS */` marker
- [ ] A3 the feedback report's build detail (D4)
- [ ] A4 docs: decisions.md (the user's request, and Claude's choices D1 to D5); status.md (the home page shows the version and commit); files.md (build.sh's stamp, split_html.py); CLAUDE.md's Merging bullet and the folio.html row (D5); README (one line); testing.md (the new checks); the roadmap: a section "### v1.6.1 What checkpoint 2 found (fix/checkpoint-2)" after the Checkpoint 2 section (the user's testing above, then the items, as v1.3.2's), and on the final checkpoint's list a line for what checkpoint 2's light test didn't reach
- [ ] A5 checks (browser): the home page's line shows FOLIO_BUILD and the page's own stamp, and the stamp's hash is a commit of the repository (`git cat-file -e <hash>^{commit}` from run.mjs or the section); the feedback preview's Folio line; split_html.py splits dist/folio.html back into a temporary folder whose files equal src/ (head.html included); with SHOTS=1, the home page's bottom at 1500 and 2560 px, light and dark

Group B, R-drag-1:
- [ ] B1 a switch aborts a running drag before History is swapped (D6a)
- [ ] B2 History.revert(ent) in each listed cancel (D6b)
- [ ] B3 the other gestures (D6c), each fixed or listed as checked
- [ ] B4 checks (browser, a real mouse through Playwright): in Select, start a move drag on a text box of document 1, press Ctrl+Alt+Right mid-drag: document 1's object is back where it was and its undo stack is as before; document 2's undo stack and objects are unchanged and it is not dirty; Escape and a release afterwards change nothing. The same for a resize and a rotate, a comment's drag, a box drawn with Add text and a redaction box. Each check fails on the old code.

Suites: unit, server, browser part runs while working; the full suite in both modes at the release. Landing: no tour change (no new tool); no new key, so the shortcut sheet is unchanged; screenshots as in A5.

## Next step
An Opus plan review of this note (main session), then the lane.
