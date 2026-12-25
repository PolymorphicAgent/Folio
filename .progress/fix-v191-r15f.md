# fix/v191-r15f: v1.9.1 fix round 15 (tests and testing.md only, never src/)

Decisions: helpers/rv191_fixes_r15.md (in the session folder). Goal: the Firefox and WebKit runs of the release are clean.

- [x] ff.1: G5's starting signature is over the cap in every engine (30 strokes and a 1400 x 160 band of seeded grey noise)
- [x] wk.1: named WebKit skips (round 2 T4, round 3 T2, D5), the link rows of G1 r6 (WebKit's Tab passes over links), and two harness fixes in r11 (e) (Backspace in a read-only field goes back a page; no pointerdown after a drag)
- [x] wk.1 check: WebKit over part 3 from fix round 1 group T to the end 394 passed, 0 failed; Chromium part 3 881 passed, 0 failed; Firefox, G5's section 21 passed, 0 failed
- [x] docs.1: testing.md (the new skips; G5 and the two WebKit harness differences in the list)

G5 measured (data URL characters, original / the 800 px copy): before (60 strokes, no noise) Chromium 564290 / 314406, Firefox 385446 (not shrunk), WebKit 298274 (not shrunk). After: Chromium 766526 / 325890, Firefox 658882 / 258686, WebKit 629546 / 223142.

Checker: G5's row logic passes on the real build and fails with Sigs.shrink returning false, in all three engines; the changed sections pass in WebKit (98) and Firefox (122); testing.md's sentence on the skips that aren't about the library now names the bracket rows too.

Suites at 2d618b0, part 3: Chromium mode 3 881 passed, 0 failed (1460 s); mode 5 880/0; Firefox 877/0; WebKit 722/0, ran to the end in 1917 s (four runs side by side).

- [x] Opus re-review: RR15-1 (should-fix) the press-before-drop reorder left the focus on the page, so the row's Enter never reached the Find field and 'Enter does not' could not fail; RR15-2 (nit) an untracked tests/browser/undefined/ (scratch PDFs) was deleted
- [x] RR15-1 fixed by the main session: the row focuses the field before Enter and asserts the focus is there (navAt)
- [x] testing.md (the main session): 'Where it stands' has the final Firefox and WebKit numbers (parts 1 and 2 from the release's run at 5c1490d, part 3 from this round) and 'How long it takes' the measured times, within the 5400 s default
- [x] Check of the fix (workflow r15-fixcheck-v191, run wf_9d684587-511): on the real build Chromium part 3 881 passed, 0 failed, and the section alone passed in Chromium (16), Firefox (15) and WebKit (15); with Enter in the field during marking showing the wait toast, the r11 (e) row failed in all three (navAt true, wait 1) and nothing else did. The Opus re-check found nothing to fix (merge_ok); the Opus docs check of testing.md's two lines found one nit (Unlock's time), made on chore/final-review

Next step: none; the main session merges this branch into chore/final-review.
