# fix/v191-r1f: v1.9.1 fix round 1, group F (Find)

Goal: F1 to F7 of the Decisions file (group F). Owns src/redact.js's Find (pageData, keep, pageHits, run, status, go, mark), Redact.markHits and markNow, and F1's heap row (wave 2 group F).

- [x] F1 Enter during a run keeps its hit; the end of the run doesn't show() again
- [x] F2 a capped quiet rerun starts at the current hit's page (else the page in view); the list then starts there, not at page 1
- [x] F3 keep(): a page with patch/text objects, a rendered or visible view, or TextEdit.on's page keeps its model and TextCache entry
- [x] F4 pageHits keeps quadsOf's lines (hit.lines, or pdf.lines with objs); markHits has no TextModel.get loop; markNow() takes no argument
- [x] F5 caps only when total+L.length>CAP
- [x] F6 page counts formatted with toLocaleString('en-US')
- [x] F7 heap row only on Chromium, else a named skip
Tests: ONE section "v1.9.1 fix round 1, group F" before the v1.8.0 optimizer section (variables v93f); heap row changed in place.

Gotchas: Viewer.views holds a view for EVERY page (not just live ones), so "live view" is v.visible||v.canvas; rendered pages keep their canvas, so F4's cache size is about KEEP plus the pages on screen (test allows 210). F3's row clears the page's canvas/visible by hand to isolate the edit clause.

Docs lines: notes/pdf-output.md or status: Find's eviction keeps the model of a page with edits, a rendered view or the open text edit; a capped rerun starts at the current hit's page, so the list then begins there; Mark uses the lines the hits brought (no model reload); the cap is exact (10,000 hits read without +); progress counts have thousands separators; testing.md: heap row is Chromium-only (named skip).
