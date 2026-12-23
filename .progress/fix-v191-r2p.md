# fix/v191-r2p: v1.9.1 fix round 2, group P (protection and the writer)

Goal: P1 to P7 of helpers/rv191_fixes_r2.md.

- [x] P1 Busy around signedFirst's sigSigned loop (save.js) and requiredFirst's emptyRequired (formedit.js, where requiredFirst lives); Out.lockDoc backstop in protect.js (build and parts return null, toast); Print and Save pages as images, Save text, Collect images toast and return while Out.entering (print.js, export.js). Flatten has no entry point of its own (it is a Download option inside Out.make), so nothing to do there.
- [x] P2 adopt: the new line replaces round 1's `if(st.lock&&st.P==null)` line (which would have filled P first, so the Decision's line never ran).
- [x] P3 mkSt/sameOf/sameNow in Protect.dialog; the guard skips the same-password refusal when nothing changed.
- [x] P4 pageLabels: base pages without labels push String(i+1).
- [x] P5 DocPanel.sigRow, run at build and again at update while src.signed==null (one check at a time).
- [x] P6, P7 rows W1 and W5 of round 1's group W changed in place.

Rows: section "v1.9.1 fix round 2, group P" before "After stage 7 part 6b" (smoke.js), fixtures tests/browser/mk_r2p.py.

Docs lines: status.md/decisions.md: a download's signature check and required-field check show Busy (a tab switch is refused meanwhile); Print and exports wait while a download is prepared; a build whose lock was decided for another document stops ('Switching documents stopped the download.'); legacy limit records take the file's P and choices at adopt; Protect with nothing changed closes quietly even when one password is both; base pages without labels keep their position numbers when a labelled page is inserted; Document info's signature row retries after a failed check. testing.md: tests/browser/mk_r2p.py.
