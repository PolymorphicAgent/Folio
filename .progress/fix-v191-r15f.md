# fix/v191-r15f: v1.9.1 fix round 15 (tests and testing.md only, never src/)

Decisions: helpers/rv191_fixes_r15.md (in the session folder). Goal: the Firefox and WebKit runs of the release are clean.

- [x] ff.1: G5's starting signature is over the cap in every engine (30 strokes and a 1400 x 160 band of seeded grey noise)
- [ ] wk.1: named WebKit skips for the rows that need the library
- [ ] docs.1: testing.md (the new skips; G5 in the Firefox list)

G5 measured (data URL characters, original / the 800 px copy): before (60 strokes, no noise) Chromium 564290 / 314406, Firefox 385446 (not shrunk), WebKit 298274 (not shrunk). After: Chromium 766526 / 325890, Firefox 658882 / 258686, WebKit 629546 / 223142.

Next step: wk.1.
