# fix/v191-r15f: v1.9.1 fix round 15 (tests and testing.md only, never src/)

Decisions: helpers/rv191_fixes_r15.md (in the session folder). Goal: the Firefox and WebKit runs of the release are clean.

- [x] ff.1: G5's starting signature is over the cap in every engine (30 strokes and a 1400 x 160 band of seeded grey noise)
- [x] wk.1: named WebKit skips (round 2 T4, round 3 T2, D5), the link rows of G1 r6 (WebKit's Tab passes over links), and two harness fixes in r11 (e) (Backspace in a read-only field goes back a page; no pointerdown after a drag)
- [x] wk.1 check: WebKit over part 3 from fix round 1 group T to the end 394 passed, 0 failed; Chromium part 3 881 passed, 0 failed; Firefox, G5's section 21 passed, 0 failed
- [x] docs.1: testing.md (the new skips; G5 and the two WebKit harness differences in the list)

G5 measured (data URL characters, original / the 800 px copy): before (60 strokes, no noise) Chromium 564290 / 314406, Firefox 385446 (not shrunk), WebKit 298274 (not shrunk). After: Chromium 766526 / 325890, Firefox 658882 / 258686, WebKit 629546 / 223142.

Checker: G5's row logic passes on the real build and fails with Sigs.shrink returning false, in all three engines; the changed sections pass in WebKit (98) and Firefox (122); testing.md's sentence on the skips that aren't about the library now names the bracket rows too.

Next step: none; the suites stage runs the full WebKit part 3.
