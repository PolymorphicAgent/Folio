# v1.9.1 fix round 6, group R (redaction)

Goal: R1 (rtlStretches keeps the punctuation PDF.js moved to the stretch's front), R2 (test waits for Find), R3 (guard row for a Latin hit in a Hebrew line).
Base: fb3744c. Decisions: helpers/rv191_fixes_r6.md (group R).

- [ ] R1 src/redact.js rtlStretches + comment, unit cases, mk_r6r.py, smoke section (d)-(g)
- [ ] R2 v98rFind waits for F.busy/F.stale
- [ ] R3 guard rows on r5r-a.pdf (Levi, behalf)
- [ ] fail-without-fix, unit, server, browser part 3 (and others if needed), check.mjs R1 on file 09

Next: apply R1.
