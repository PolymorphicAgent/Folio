# fix/v191-d: text, fonts and math (wave 1 group D)
Goal: fix D1..D8 from helpers/rv191_fixes.md. Files: text.js edittext.js fonts.js fontmatch.js math.js, mkmathfix.mjs, math-fixtures.json, smoke.js (one section before 'Stage 8 parts 3a and 3b: Send'), run_unit_tests.py.
- [x] code for D1..D8 done and committed; unit rows (fixtures: 24 formulas) pass, fail without D5 fix
- [x] browser section v9d written (15 rows, each seen failing without its fix), committed
- [ ] full runs FOLIO_PART=1,2,3 (logs in temp v191-d-part*.log)
Next: run parts, report.
