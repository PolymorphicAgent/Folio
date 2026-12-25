# fix/v191-r14r: v1.9.1 fix round 14, group R (redaction tests)

Goal: tests.1 (round 13 row (a)'s file chooser) and redHides' comment. From chore/final-review at 0c53213.
Decisions: session helpers/rv191_fixes_r14.md (rules: rv191_fixes_r4.md).

- [x] R1 row (a): waitForEvent, round trip (`q.evaluate(()=>0)`), Ctrl+O, with a comment (83f17a4)
- [x] R1 search for the same fault: none
- [x] R2: redHides' comment (the only one out of step)
- [x] unit suite: 1360 passed, 0 failed
- [x] scratch loop, stress, sections 12+13 in modes 3 and 5

Next: nothing for this group (the checker runs part 3; the main session the whole suite after the merge).

## Search (smoke.js)
- 'filechooser': 224 waits; line 15985 (round 13 row (a)) was the only one not triggered by a click.
- 'dialog' and 'popup': no waits or listeners at all. 'load': 4 waits, not a subscribed event.
- 'download' started by Ctrl+E (not changed, not the same fault): lines 10190, 10920, 11273, 11306, 11415 (dl65),
  11467 (v92cDl), 11488, 11491, 13361, 16589 (v9fDl), 16708 (dl3), 16884, 17158, 17907 (dl5), and the triggers passed
  to dopGet3 (12320, 12440), fltGet (12502, 12580, 12679) and v9e2Dl (16070 to 16089). Line numbers as of 83f17a4.
  Playwright 1.65.2 (lib/coreBundle.js): the client's subscription map holds console, dialog, dialogClosed,
  request, response, requestFinished, requestFailed and fileChooser; download is not in it and the server
  dispatches it always, so there is no listener to be late.
  Measured: a key-started download in a toy page, subscribe then press: 0 missed in 400, with or without the
  round trip. (Without a 150 ms pause every 11th try misses in every form, a plain in-page click too:
  Chromium's download rate limit, not Playwright.)

## Counts (build 83f17a4)
- Scratch loop (git archive build, own server on 127.0.0.1, r13r-a.pdf open, mode 3): fixed form 0 missed in
  1000; old form 12 missed in 1000; document unchanged.
- Stress: round 13's section, 12 copies at once (6 mode 3, 6 mode 5): 12 of 12 passed, 5/0 each.
- Sections of rounds 12 and 13: mode 3 9/0, mode 5 9/0.

## Doc lines
- docs/testing.md, harness quirks (beside the file chooser note under "Browser smoke test"): a file chooser that a
  key press opens needs a round trip to the page (`await q.evaluate(()=>0)`) after `waitForEvent('filechooser')`
  and before the key press: Playwright intercepts choosers only once the listener is in place, and a key press
  makes no round trip first, so the event can be missed (12 in 1000 tries). The same would hold for 'dialog'.
  A download needs none (Playwright always dispatches it).
- testing.md's description of round 13's row (a) (Ctrl+O opens the second file) stays true. No other doc changes.
