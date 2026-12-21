# fix/v191-h2: v1.9.1 whole-app review, wave 1, group H2

Goal: fix H2a..H2i (documents, home page, tour, feedback, deploy). Decisions: helpers/rv191_fixes.md (session folder).

- [x] H2a Lib.deleted() on versionchange newVersion===null (library.js), Lib.gone stops saves; saveParked guard (docs.js)
- [x] H2b Docs._close keeps the home page (home0)
- [x] H2c Recent.paint restores focus (home.js, fxOf, focusin tracker)
- [x] H2d Docs.close(id,discard) used by Tour.reset
- [x] H2e Lib.save chain promise
- [x] H2f tour text; [x] H2g fbDetails cut; [x] H2h update.sh + README + test; [x] H2i header comment
- [x] all done: unit, deploy (117), mutation proof (8 of 10 rows fail at e4e2cd0), parts 1,2,3 pass (640, 935, 414). Nothing left.
Next: write the smoke section, see rows fail without fixes, run FOLIO_PART=3.
