# v1.9.1 The final review and test (chore/final-review)

**Goal:** review and test everything above (every version up to v1.8.1, and v1.9.0), fix what holds with tests, and check the docs, before the user's last checklist. The plan is the v1.9.1 section of docs/roadmap.md.

**Start:** branch chore/final-review from main at dae7b13 (v1.8.1 merged); worktree `.worktrees/chore-final-review`, its tests/node_modules moved in from the session's helpers/nm_spare2 (same tests/package-lock.json), `node py.js setup.py` run; unit 1200 passed.

The session folder below is C:/Users/peter/.claude/projects/C--Users-peter-Documents-Folio/6bc8992d-a211-49a9-88c8-89974d548b6c (its `helpers/` holds the review results and the main session's Decisions).

## Plan

1. **Review** (workflow `review-whole-app-v191`): sixteen Opus reviewers at effort high, one per area of the roadmap (text, fonts and math, and the writer each in two halves), read-only, trying the main flows in scratch builds; one Sonnet skeptic per area tries to refute that area's findings. Result: `helpers/v191_review_result.json`.
2. **Tests, beside the review** (workflow `tests-v191`): Playwright's Firefox and WebKit on the whole suite (PDF.js mode 3), each failure classified (Chromium only by nature, a harness difference, or a real Folio bug, reproduced); load: 500 pages, a file of about 100 MB, thousands of objects, ten documents open, timed and checked (errors, stuck UI, memory, the saved files). Result: `helpers/v191_tests_result.json`.
3. **Triage:** the main session's Decision for every upheld finding (`helpers/rv191_fixes.md`), in fix groups.
4. **Fix rounds:** per group a Sonnet implementer, an independent check that each new row fails without its fix, the suites; then an Opus re-review, until it leaves nothing to fix.
5. **Docs:** status.md, decisions.md, model.md, files.md, extending.md, notes/, testing.md and deploy/README.md against the code; the tour read through in full; README.md's "What it does" complete.
6. **Public PDFs, only with the user's yes** (asked 2026-12-20, not answered yet): the 20 files of `helpers/v191_downloads.md` into tests/.cache/public-pdfs/ (ignored), opened, edited and saved, checked with pikepdf (`check_pdf_syntax`, qpdf's `--check` logic; no qpdf download) and rendered by pdfium against the screen. Without the yes this part is named as not done in the History line and in the final checkpoint's checklist.
7. **Release:** main merged in, the suites in both PDF.js modes, FOLIO_BUILD v1.9.1, the merge.

## Checklist

- [x] 1. Whole-app review and its skeptics (done: 45 findings, all upheld by the skeptics, 4 must-fix; 32 nits; `helpers/v191_review_result.json`)
- [ ] 2. Firefox, WebKit and load. Load done (`helpers/v191_load_result.json`: no errors or stuck states; two findings for wave 2: Overlay.draw calls deskPt in a read-after-write loop, so thousands of selected objects freeze the page and a library document saved with them selected takes about a minute to reopen; Balanced and Small leave pictures with an ASCII85Decode + DCTDecode chain alone). Firefox (1844 passed, 45 failed) and WebKit (Stage 7 and Eraser step C skipped as before, plus Font matching (v1.7.0) and Page clipboard step 3, which hung: 40 failed) ran on 75f1100; logs in the session scratchpad's logs/v191-{firefox,webkit}-{1,2,3}.log. Their 85 failures are being classified (workflow classify-ffwk-v191, nine clusters K1 to K9, each with a skeptic) on a frozen copy, scratchpad v191/base.
- [x] 3. Triage (done for the review: `helpers/rv191_fixes.md`, 69 items in ten wave 1 groups A, B, C, D, E1, E2, F, G, H1, H2; Firefox, WebKit, load and the public PDFs still to come)
- [ ] 4. Fix rounds and re-reviews. Wave 1 is running: ten groups at once, each on its own branch `fix/v191-<g>` in `.worktrees/v191-<g>` from e4e2cd0, with its own progress note `.progress/fix-v191-<g>.md` and one smoke section before its own anchor in part 3. Then: merge the ten into this branch (after the tests workflow is done with this worktree), drop their notes, the suites in both modes. Wave 2: objects.2 (a moved PDF picture keeps its original stream) and writer-save.3 (no duplicate picture per duplicated page), the Firefox, WebKit and load findings, and the docs group (status.md: viewer.n1, documents.n2, protection.n2, export.n0, export.4's ASCII85 chain; feedback.md; ocr.md; ocr.n3 as a known gap). Then an Opus re-review.
- [ ] 5. Docs checked against the code; the tour read through
- [ ] 6. Public PDFs. The user said yes on 2026-12-21 ("Approve the downloads"). 19 of the 20 are in tests/.cache/public-pdfs/ with the expected sizes (`helpers/v191_public_pdfs.md`: hashes and contents); #10 was refused (HTTP 403, not retried), #7 has a text layer, so the image-only scan is made from three pages of #6. No qpdf download (pikepdf's check_pdf_syntax). The tests run in workflow public-pdfs-v191 (groups P1 forms, P2 scans and OCR, P3 Chinese, Arabic and Japanese, P4 map, CAD and PDF/A, P5 very large and signed), each with a skeptic.
- [ ] 7. Release suites and the release

## Next step

The main session waits for wave 1 (workflow fix-wave1-v191), the classification (classify-ffwk-v191) and the public PDFs (public-pdfs-v191). Then: merge wave 1 here (this worktree is free now: the tests workflow is done with it), run the suites, and plan wave 2 from the load, Firefox, WebKit and public-PDF findings.

## Gotchas

- Review and test agents change nothing in the worktree. Browser checks run on scratch copies (`git archive HEAD`, built with FOLIO_COMMIT), served on 127.0.0.1 by the agent's own server and stopped by PID; Playwright from the session's helpers/nm_spare/node_modules.
- The tests workflow builds dist/ in the worktree for the Firefox and WebKit runs; nobody else runs the browser suite there meanwhile.
- docs/audit-2026-12.md's two open items (S-redact-8, S-alpha-1) are known and not this version's unless the review finds them worse.
