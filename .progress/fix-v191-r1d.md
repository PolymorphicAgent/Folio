# fix/v191-r1d: v1.9.1 fix round 1, group D (documents)

**Goal:** D1 to D6 of the Decisions file (Lib.write/reThumb/saveParked after a wipe, front-row close focus, chip and dialog after a wipe, parked close stays home, saveParked's hide, H2a toast wait).

- [x] D1 Lib.write, reThumb and saveParked check Lib.gone (library.js, docs.js)
- [x] D2 Home.show({keepFocus}), _close's front branch gives the list focus back
- [x] D3 chip "Not saved" + tooltip, saveNow repeats the toast, closeOk leaves out Save in this browser (Download primary)
- [x] D4 parked branch of _close shows the home page again
- [x] D5 saveParked's hide = Lib.hideThumb() inside the lent moment
- [x] D6 H2a waits for the toast right after Wipe.run
- Rows: one section "v1.9.1 fix round 1, group D" before the H2 section in smoke.js (variables v93d).

**Gotchas:** Python on Windows writes CRLF: sed -i 's/\r$//' after editing sources.

**Doc lines:** decisions.md: after Delete all data in another tab, the chip reads "Not saved" (tooltip is the toast's words), Save repeats the toast, the close dialog leaves out "Save in this browser"; no write (document, thumbnail, parked) reaches the deleted library. status.md: closing a parked unsaved document from the home page returns to the home page; the front row's × by keyboard keeps the list focus. documents.md note: a parked document's library write decides the thumbnail with Lib.hideThumb() (primary, protect.open without a source, any source with an open password).

**Runs:** unit 1237 passed; server 64 passed; part 1 640/0; part 3 584/0; part 2 934 passed, 1 failed: EBN3 (a drag timing row in the Eraser section, no code of this group) under load; an earlier part 2 run crashed in fimStubOpen (15 s timeout under load) and passed it on the rerun. Not rerun at 7850cfb. Failing first: with the old src, D1 to D5 rows all failed (D3's close dialog row crashed the section at D1's old code, then ran with only the docs.js and look.js old).
