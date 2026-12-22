# fix/v191-e2 (group E2: the download's base and the unsaved mark)
Goal: E2a (Out.save keeps the unsaved mark when the document changed during the build: Out.chg counted on every 'dirty' event) and E2b (the primary source is the base of a download whenever one of its pages is in the output).
- [x] E2a  - [x] E2b  (code in src/save.js; rows in smoke.js section "v1.9.1 wave 1, group E2", before the Page clipboard step 2 section)
Next: run FOLIO_PART=1,2,3 and unit; report.
Gotcha: never `git checkout HEAD -- file` with uncommitted fixes (it drops them).
