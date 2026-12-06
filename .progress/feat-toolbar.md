# Progress: v1.2.0 Toolbar layout (feat/toolbar)

Branch `feat/toolbar`, worktree `.worktrees/feat-toolbar`. The plan is this version's section of docs/roadmap.md (copied below as the checklist, with the main session's decisions). CLAUDE.md's rules apply, including "When a feature lands".

## Goal
The pen easy to find and the Annotate strip shorter (the user's main issue 1; their choice of a, b and c, not d), and improvement E (disabled buttons). Annotate becomes: Select, Hand | Note, Stamp, Highlight, Underline, Strikethrough | Pen | Text box, Shapes, Measure (11 buttons now, 12 once v1.2.2 adds the Eraser after the Pen).

## Checklist, in the steps the agents take in turn

Step A, split buttons and the Annotate layout:
- [x] A1 Split buttons: a strip item `{id, label, items}` (an object in a group's `items`, beside tool and action ids and '|'). The main part runs the last member used (icon and label of that member, remembered in Prefs per split id; the default is the first member); the arrow opens a Menu of the members with their keys. Shapes = rect, ellipse, line, arrow. Measure = mdist, mperim, marea, then a separator and Scale (`mscale`, an action: run from the menu, never becomes the "last used" main part).
- [x] A2 One helper (for example `groupTools(g)` in app.js) flattens a group's items to plain ids (split members included, separators dropped), used by every reader of `group.items`: renderStrip, setGroup (`g.items.includes(App.tool)`), the tool-key lookup in onKeyDown, help.js's tool rows, StripFit's More menu, and the code that splices or pushes into items (forms.js puts 'stamp' after 'note'; pdfimages.js and pagetools, watermark, fonts, imgtools, measure, ocr, redact, save, print, protect push into theirs). R, O, L, A (rect, ellipse, line, arrow) and D (distance) still pick their tools directly by key, as the other members' keys do.
- [x] A3 The Annotate group's items become `['note','stamp','highlight','underline','strike','|','pen','|','textbox',SHAPES,MEASURE]` (comments.js:993 sets the list, forms.js:392 inserts stamp, measure.js:216 pushes the measure tools: make them build the final layout; keep each file's own tools registered where they are).
- [x] A4 A `bus.on('tool')` listener keeps a split button's main part on the member in use however it was chosen (keys, menus, the tour, Escape back to Select leaves it on the last member); renderStrip follows the same rule; a split button is aria-pressed (and highlighted like a tool) while one of its members is the tool.
- [x] A5 Code that finds a member's button by `#strip [data-tool="…"]` (fillsign.js:496 anchors, forms.js:355 stamp popover, app.js:44 aria-pressed) falls back to its split button: give the split button's main part `data-tool` of its current member, or add a small helper `stripBtn(id)` and use it at those call sites.
- [x] A6 Checks (smoke.js): the Annotate strip's order and count; each split menu's members and keys; choosing a member from the menu makes it the tool and the main part; the main part following a tool chosen by its key (R, then L, then D) and through setTool from code; Scale from the menu opens its dialog and doesn't become the main part; the last member used survives a reload (Prefs); the shortcut sheet still lists every Annotate tool key; screenshots of both split menus open.

Step B, fitting the strip:
- [x] B1 Pinning: items marked `pin` (the Pen now; the Eraser from v1.2.2) never move into More, at any width; StripFit sheds the others from the end first, skipping pinned ones (look.js:278).
- [x] B2 The More menu keeps its groups' separators (status.md's gap): a '|' between hidden items becomes a Menu separator ('-'), with no separator first, last or doubled. A split button hidden in More shows as its members (a submenu if Menu supports one; otherwise its members in a run between separators, Scale included).
- [x] B3 S-pen-6: StripFit's comment says only the window width (and rebuilds) re-fit the strip; side panels don't change its width.
- [x] B4 The Edit group's rail icon is no longer a pencil (it read as the Pen): a text-and-cursor style icon of its own (Groups in app.js:7 uses 'pen'; the Pen tool uses 'ink'). Keep icons in the existing ICONS style (24-unit viewBox strokes).
- [x] B5 The top bar at about 900 px with a document open: the zoom box no longer covers the Settings and shortcut buttons (status.md's gap; find the cause in head.html's top-bar CSS, check 800 to 1000 px and 390 px).
- [x] B6 Checks: the strip at 2560, 1920, 1440, 1280, 1024, 768 and 390 px in Annotate with a document open: the Pen visible (not in More) at every width, no strip overflow, More holding the rest; More's separators (no leading, trailing or doubled ones); the top bar at 900 px: the zoom box's rect doesn't intersect the Settings or shortcut buttons; screenshots at 2560 and 390 px and at 900 px (top bar).

Step C, disabled buttons:
- [x] C1 The strip shows an action disabled (the `disabled` attribute and a dimmed style) when its existing `on()` test, the gate Actions.run uses (app.js:3), is false. Refreshed on page, current-page, document and undo changes (bus events: find the ones that exist, for example 'pages', 'cur', 'doc', 'restore', 'change') and when the page selection changes: PageSel (organize.js:36) gets a change hook (for example `bus.emit('pagesel')` in set()). More's menu items follow it (a Menu item with `disabled`).
- [x] C2 Organize's own `data-need` disabling (organize.js:306, 366) keeps working: a button is disabled when either rule says so (combine, don't overwrite).
- [x] C3 History's own handling of the Undo and Redo buttons stays as it is (they are in the top bar, not the strip; don't double-handle them).
- [x] C4 S-pen-5: Remove crop (pagetools.js:136) is disabled when no target page is cropped, and enabled once one is (after a crop, after selecting a cropped page in Organize).
- [x] C5 Checks: Remove crop disabled on an uncropped document, enabled after a crop and disabled again after Remove crop (and after Undo of the crop); in More (a narrow strip), its menu item is disabled too; Split disabled with one page; a disabled button's click does nothing and shows no error.

Step D, the tour, the shortcut sheet and docs:
- [x] D1 Tour: the Annotate page shows the Shapes and Measure buttons (TOUR_PAGES and TOUR_PRACTICE in src/tour.js; text within WinAnsi; the unit check passes).
- [x] D2 Shortcut sheet: the Annotate tools (including split members) keep their keys; nothing new is bound (no new Keys.bind combos, so no new Help rows unless one is added).
- [x] D3 Docs: decisions.md (Claude's choices made here, marked as such), status.md (the strip, the gaps fixed: More's separators, the 900 px top bar), files.md, extending.md (split buttons and `pin` as strip items; the flatten helper is how code reads a group's tools; PageSel's change event; disabled actions follow `on()`), notes/look.md if the strip's fitting rules are described there, README.md (what this adds moves from "Coming in version 2.0" into "What it does", if listed).

Wrap-up (the agents' part; the main session does the merge prep):
- [x] Unit, server and browser suites pass (unit 275, server 64, browser 425 passed + 1 known S-cid-1)
- [x] Docs checked against the final code (nothing missing: decisions, status, files, extending, look.md, README, tour all cover it; model.md needs nothing, PageSel is UI state already described)

## Done
- Step A (all of A1 to A6), committed. Unit 270, browser parts 1 and 2 pass (full run: only the More-menu check needed its `hid` text widened for split wrappers; part 3 untouched by it).
  Choices (write into decisions.md as Claude's choices in step D): a split button is `span.split[data-split][data-members]` holding `button.tool.main[data-tool]` (the current member; own onclick = setTool) and `button.tool.arrow` (own onclick = Menu of the members); the wrapper gets class `on` while a member is the tool (lights both parts; the arrow has no aria-pressed). Separator among members is '-'. app.js has `isSplit`, `groupTools(g)`, `splitOf(g,id)`, `splitById(id)`, `splitMain(sp)` (tool in use if a member, else Prefs `split-<id>`, else first tool member), `stripBtn(id)` (own button or the split's main part), `splitMenu(sp)` (Menu items; also used by More for a hidden split), `paintSplit`. The `bus.on('tool')` listener in app.js saves Prefs and repaints. Items are in comments.js (Shapes) and measure.js (Measure, pushed last); forms.js still splices Stamp after Note.
  StripFit (look.js): kids now include `.split`; a split hidden in More shows as its members via splitMenu (B2 should add separators/submenu); `mark()` looks inside `.ovf` splits. head.html has the `.split` CSS. page.py's `__f` exports Tools, Actions, Groups, groupTools, stripBtn (other lanes may touch that line: merge conflict risk).
  smoke.js: `pickTool(page,id)` helper in the head picks a tool through its split menu; old clicks of arrow, mperim, marea, mscale use it; new section "v1.2.0 step A" at the end of part 1 (shots shot-split-shapes-menu.png, shot-split-measure-menu.png). Unit: groupTools.
  v1.2.1's `again(btn)`: main part and arrow are separate elements with their own handlers (`splitBtn` in app.js); anchor options to the `.split` wrapper.
- Step B (B1 to B6), committed. Unit 274, browser parts 1, 2, 3 pass (part 1 has the new "v1.2.0 step B" section; I saw its pin, More and top-bar checks fail without the change).
  Choices (write into decisions.md as Claude's choices in step D): pin is a property of the tool (`pin:true` on the Pen; renderStrip gives its button class `pin`; StripFit never hides `.pin` or a split holding one). Pure helpers `stripSeps` (which separators of the shown strip to hide) and `menuSeps` (More's menu: no '-' first, last or doubled) sit in look.js between `Strip separators (pure, unit-tested)` markers, registered in run_unit_tests.py. Menu has no submenu: a hidden split shows as its members in a run between '-' (Scale included). Edit's rail icon is the new ICONS.textcur (a T with a cursor arrow).
  Top bar (B5) cause: the right column `minmax(0,1fr)` shrank below its buttons and they ran left under the zoom box; the left column also overflowed under the pager with the library chip and lock showing. Fix in head.html: at 1100 px and below the grid is `minmax(0,1fr) auto max-content` and "Folio" text hides; at 1000 and below: shortcut button, document name, library chip's text hidden, Open/Save icon only; at 860 and below: "of N" and the zoom -/+ buttons hidden; at 759 and below tighter gaps, Print button hidden; at 480 and below the lock and library chips hidden. All trade-offs are Claude's choices (mention in decisions.md). Smoke checks the top bar from 1280 to 390 px with the lock and chip forced visible (no two buttons overlap).
  Screenshots (SHOTS=1): shot-strip-2560.png, shot-strip-390.png, shot-strip-390-more.png, shot-topbar-900.png.
  Step D docs to write: status.md's gaps (More's separators and the 900 px top bar are fixed; the hidden shortcut button, Print and zoom -/+ buttons at narrow widths are the new trade-offs), look.md (strip fitting rules), extending.md (`pin`).
- Review round group B (BB1, BB2, BB3), committed. BB1: StripFit's shed loop skips separators, stripSeps decides them. BB2: at 480 px and below only `#pw-st,#lib-st.ok,#lib-st.busy` hide (classes ok, busy, save, err); 390 px has room for the icon chip, so the theme button stays. BB3: 'at N px and narrower' in decisions.md and head.html, dead `.split:has(.pin)` removed, Open has aria-label and title `Open (Ctrl+O)` (app.js), re-fit triggers, split-<id> in extending.md, splitBtn in files.md; status.md/decisions.md corrected about the chip. smoke.js: widths 900 and 700 added, check no `ip`/`pi` around the Pen, chip check at 480 and 390 in err/save/ok; both new checks fail on the old look.js/head.html. Unit 275, browser part 1 163 pass. Screenshots via SHOTS=1: tests/.cache/shots (shot-topbar-900.png, shot-strip-*.png).
- Step B check (independent): the Pen-pin, top-bar and Edit-icon checks fail on the old code, but two of the More checks (separators kept; separator where a group ended) passed on the old code too (Scale's own '-' satisfied them). Tightened in smoke.js: a '-' must sit before Rectangle, before Distance and after Perimeter/Area... (Distance+3), and Strikethrough, '-', Text box with no Pen between; both now fail with the old look.js. Seen: split menu in More shows a check on both Rectangle and Distance (the last-used member of each split, from step A's splitMenu): left as is.
- Step C (C1 to C5), committed. Browser parts 1, 2, 3 and unit (274) pass.
  Choices (decisions.md as Claude's choices in step D): app.js `actOff(a)` and `stripEnable()` set `disabled` on every `#strip [data-act]` from the action's `on()` (errors in on() count as enabled) and from `data-need='sel'` with PageSel empty (Organize's rule combined, not overwritten: Org.paintSel and Org.strip call stripEnable). Called at the end of renderStrip and on bus events pages, cur, doc, restore, dirty, pagesel, group, reset, geom. PageSel.paint emits the new bus event 'pagesel'. More's menu items read `actOff(a)||k.disabled` when it opens (look.js). Dimmed style was already `.tool:disabled{opacity:.4}`. C3: Undo/Redo are top-bar, untouched. C4 needed no change to uncrop's on(): the events refresh it (the target is the selection if any, else the current page: entering Organize selects the current page).
  smoke.js: section "v1.2.0 step C" (shot-strip-disabled-edit.png). Tests must PageSel.clear() before checking current-page behaviour: Pages.done and Organize select pages.

- Step D (D1 to D3), committed. Unit 275 (new: the tour's Annotate page names Shapes, Measure and Scale; fails on old tour.js), browser part 1 passes. D2: nothing new bound, step A's smoke check already covers the sheet listing every Annotate key. Docs: decisions.md (Claude's choices for the toolbar and top bar), status.md, files.md, extending.md (Strip items, pagesel), look.md, README (tidier toolbar removed from Coming in 2.0).
- Review round group A (BA1, BA1b, BA1c, BA2, BA3), committed. splitMenu ticks `App.tool===m` (arrow menu and More), uses actOff for actions; the arrow anchors the menu (`Menu.open(e.currentTarget,...)`); `menuExpanded(btn)` in app.js sets aria-expanded and clears it through Menu.cur.onClose (arrow and More). smoke.js: step A checks updated and extended (no tick with Select, Escape focus, main-part click closes, aria-expanded), step B More tick check at 390 px; all fail on the old src. Unit 275, browser part 1 161 pass. No check for a throwing on() in splitMenu (a one-word change to the existing guard).

- Review round group C (BC1, BC2, BC3), committed. BC1: `PageSel.acting()` (organize.js) = selection in Organize or with several pages selected, else the page in view; used by uncrop (on, run), ocrClear and Out.extract() with no list (the strip's Extract). Others keep target(): export.js:23 already tests ids.size>1; organize.js and Org's own menus run inside Organize or on an explicit list; save.js Out.extract(L) gets a list. BC2: stripEnable moves focus to the next (else previous) enabled strip button, else #strip (tabindex -1), before disabling the focused one. BC3: tour steps name Rectangle, Distance, the small arrow, Scale; unit check updated; decisions/roadmap/extending docs. smoke.js: real-path crop checks (thumbnail click, real drag, forced click) and focus check; PageSel.clear() after the crop removed; 4 new checks fail on 8c54962's app.js and pagetools.js.

## Next step
Opus re-review (main session) after group B

## Gotchas
- Stay in this worktree; other lanes work in .worktrees/fix-audit-output (v1.1.4) and .worktrees/fix-audit-interaction (v1.1.5) at the same time.
- Never use `git stash` (the stash is shared by every worktree). Never detach HEAD: no `git checkout <commit>` or `git switch --detach`; to see old code use `git show <rev>:<path>`, and to test a check against old code use `git checkout <rev> -- <files>`, then `git checkout HEAD -- <files>`. `git branch --show-current` must print feat/toolbar before every commit.
- Run the suites from this worktree's tests/ folder: `npm run setup` once, then `npm run unit`, `npm run server`, `npm run browser` (about five minutes; in the background). `FOLIO_PART=1|2|3` runs a third.
- smoke.js's sections share one scope: give new variables unique names and run `node --check tests/browser/smoke.js`.

## Review round 1 (Opus review of the lane, 2026-12-05): fixes
Eight real findings (one must-fix: Remove crop follows a hidden one-page selection) and nits, plus the main session's browser check (its three findings fold into BA1, BB1, BA3). Findings, skeptics' verdicts and the main session's decisions: the main session's rv120_fixes.md, passed to the fix round.
- [x] BA1 A tick in a menu means the tool in use, in the split's menu and in More (BA1b, BA1c are the same defect)
- [x] BA2 The split menu anchors to the arrow: Escape returns focus to it; a press on the main part closes the menu
- [x] BA3 splitMenu guards on() with actOff; aria-expanded on the split's arrow (and More)
- [x] BB1 StripFit doesn't shed separators; stripSeps decides them (a separator stays before the pinned Pen)
- [x] BB2 At 480 px and below only the library chip's quiet states hide (save and error stay)
- [x] BB3 Nits: 'at N px and narrower'; the dead pinned-split selector and its claims removed; the Open button's title and name; re-fit triggers in look.md and the comment; split-<id> and splitBtn in the reference lists
- [x] BC1 Page actions outside Organize ignore a hidden one-page selection (a helper next to PageSel.target; uncrop and its siblings); real-path checks
- [x] BC2 A focused strip button that disables itself hands the focus to a neighbour
- [x] BC3 The tour names what the reader sees (Rectangle, Distance, the small arrow, Scale)
Fix round 1 done: suites pass after it (unit 275, server 64, browser 439 passed + 1 known S-cid-1); docs checked against the round's commits, nothing missing.
Next step: Opus re-review of the fix round (main session).

## Review round 2, group A (BD2, BD2b, BDN1, BD1, BDN2), committed
- [x] BD2/BD2b stripEnable's hand-off skips buttons inside `.ovf` (so it reaches More) and falls back to #strip if the focus didn't move. Check steps the width down until hf is in More while Remove crop shows.
- [x] BDN1 `Menu.cur` stores `at`; app.js `closeStripMenu()` (called in the tool listener and at the top of StripFit.fit, which now calls `layout()`) closes a strip menu and returns a restorer: focus back on the anchor or the live More, More says aria-expanded false. Checks: More + L, split arrow + O.
- [x] BD1 the four top-bar media queries moved before `/* @@CSS */`. Checked each declaration against later same-specificity rules: only `.brand{padding:0 6px}` (1100) would now beat the phone layout's `.brand{padding:0 2px}` (759), so it is limited to min-width 760. All others set the same values the phone block sets or touch properties nothing later sets (#top grid columns, .brand .bn, .docname, .lib-tx, .icon-m, .of, .zoomer, #pw-st/#lib-st !important). Chip padding check (5px 5px 2px at 1000 and below) fails on the old CSS.
  Found by it: the old top-bar overlap check passed at 390 px with the chip showing only because redo sat entirely inside the pager's box (the containment exemption); with the compact chip redo overlapped the pager. Fix (Claude's choice, in decisions/status): at 480 px and narrower the zoom box hides while the chip shows Save or Not saved (`#top:has(#lib-st.save,#lib-st.err) .zoomer`). The check's bad list now carries the rects.
- [x] BDN2 files.md: menuExpanded, closeStripMenu, the main-part re-fit trigger.
Suites: unit 275, browser parts 1 (174), 2 (134 + 1 known), 3 (138) pass; the four new checks fail on ce9d359's src.

## Review round 2, group B (BD3, BD4, BD5), committed
- [x] BD3 `Org.hide()` calls `stripEnable()` after `Org.on=false` (the earlier runs on 'group' still saw Org.on true). Check on the real path (rail clicks, Ctrl-click cards): selection {page 1}, page 3 in view; both cropped cases.
- [x] BD4 export.js pageImages uses `PageSel.acting()`; check: sidebar click on page 1, page 4 in view, 'This page' saves 'page 4'. Out.split (save.js) left as is by decision: its info line shows the ranges before anything happens.
- [x] BD5 the PageSel.clear() after the Organize round trip is gone; a check asserts the hidden one-page selection exists first.
Checks fail on 9107508~1's organize.js/export.js (BD3 x2, BD4). Unit 275, browser part 1 179 pass.
Fix round 2 done: suites pass after it (unit 275, server 64, browser 449 passed + 1 known S-cid-1); docs checked against the round's commits (status, decisions, extending, files already cover BD1-BD5), nothing missing.
Next step: Opus re-review of the fix round (main session).

## Main merged in (2026-12-05)
main at aa65005 (v1.1.3, v1.1.5) merged in at eb4f550. Conflicts only in tests: page.py (the toolbar's window.__f names plus main's window.__fi line) and smoke.js (main's measurement click checks, then pickTool for Perimeter). Suites after the merge: unit 275, server 64, browser 495 passed and 1 known (S-cid-1).

## Review round 3 (second re-review of fix round 2, 2026-12-05): fixes
Findings, skeptics' verdicts and the main session's decisions: C:/Users/peter/AppData/Local/Temp/claude/52adf86ead55a873/6bc8992d-a211-49a9-88c8-89974d548b6c/scratchpad/rv120c_fixes.md.
Group A, strip menus never drop the focus to body:
- [x] BE1 BDN1's More check rebuilds More (main part rect to line) and asserts the focused More is the new node
- [x] BEN1 closeStripMenu runs in renderStrip; its restorer runs after the rebuild unless something else has the focus
- [x] BEN2 the restorer skips an anchor hidden in .ovf (then the live More, then #strip)
- [x] BEN3 a keyboard choice in a split's menu or More leaves the focus in the strip
Group B, the top bar at every width, and a check that sees sibling overlaps:
- [x] BE5 the overlap check exempts only DOM containment
- [x] BE2 base grid `minmax(0,1fr) auto minmax(max-content,1fr)`: no overlap from 1101 to 1139 px; the pager centred in wide windows
- [x] BE3 the zoom box hides at 400 px and narrower; 320 px settled (340 px rule or a documented 360 px floor)
- [x] BE4 the chip's label and compact padding go at 1040 px; widths 1001 to 1060 with the lock and the busy and error chips
- [x] BEN4 the padding check covers its whole range
- [x] BEN5 where new top-bar CSS goes (head.html comment, files.md, extending.md, CLAUDE.md)
- [x] BEN6 decisions.md lists Page images' This page
Done, group A (BE1, BEN1, BEN2, BEN3): app.js restorer skips an anchor in .ovf (live More, then #strip), acts only if the focus is on body, and re-focuses #strip if the focus didn't move; renderStrip calls closeStripMenu() first and keeps the restorer in `stripBack`, which look.js's renderStrip wrapper runs after StripFit.fit(); core.js Menu item click keeps the focus in the strip after a choice (anchor, else More, else #strip). smoke.js (step B): BDN1 check rewritten (rect to line, old More tagged), More choice, narrowing with a split's menu open, Shapes arrow choice, Ctrl+F in Organize. Unit 275, browser part 1 185 pass. Tests can't read Menu.cur (not in __f): they look for .menu in the DOM.
Done, group B: smoke.js topB uses DOM containment only (BE5; fails on ce9d359 at 390 save/err), real chip labels and pager text, widths 3440..320 x chip states, centre-group check within 2 px at 3440/1920/1280, padding check for 1040 and narrower vs 1060 and wider, zoom hidden at 400 and narrower. head.html: base grid third column minmax(max-content,1fr) (BE2), 1100 query keeps only .brand .bn, chip text and compact padding at 1040 (BE4), zoom box hidden at 400 (BE3), comment says top-bar rules go above the block (BEN5). 320 px: prev/next were already hidden at 759 and narrower; nothing allowed to hide clears Redo vs the page box, so 360 px is documented as the narrowest supported width (decisions, status) and 320 only asserts no sideways scroll. Docs: decisions (incl. BEN6), status, files, extending, CLAUDE.md. Unit 275, browser part 1 188 pass; checks failed before the fixes.
Next step: Opus re-review (main session) after group B.

Fix round 3 done: suites pass after it (unit 275, server 64, browser 502 passed + 1 known S-cid-1); all checklist items ticked; docs checked against the round's commits (group B's already in; added the strip-menu focus rule to extending.md and decisions.md).
Next step: Opus re-review of the fix round (main session).

## Main session's browser check (2026-12-06, build adb2f83)
Playwright and the in-app browser, the tour open, 33 widths from 3440 to 320 px: no top-bar overlap from 3440 down to 340 px (DOM-containment rule; the documented 320 px case only), nothing scrolls sideways, the Pen is visible at every width, the centre group is centred in wide windows; split menus list their members with keys (Rectangle R, Ellipse O, Line L, Arrow A; Distance D, Perimeter, Area, Scale); More keeps the groups' separators at 768 and 390 px; a keyboard choice of Line in the Shapes menu leaves the focus on its arrow; O, A and D move the main parts; Edit shows Remove crop disabled with nothing cropped and its rail icon is the T with a cursor. Found: BF3 below (the 1399 px rule hides the Pen's and the split buttons' labels where they fit).

## Review round 4 (third re-review, 2026-12-06): fixes
Findings, skeptics' verdicts and the main session's decisions: C:/Users/peter/AppData/Local/Temp/claude/52adf86ead55a873/6bc8992d-a211-49a9-88c8-89974d548b6c/scratchpad/rv120d_fixes.md. The third re-review found nothing to fix in the main merge.
Group A, strip menus:
- [x] BF1 the focus goes back into the strip only after a keyboard choice (e.detail===0); a mouse choice leaves it as before
- [x] BF2 the target is focused before run(), so a dialog opened from a strip menu gives the focus back to it
- [x] BFN1 the renderStrip restorer's effect is checked directly (setGroup with a strip menu open)
Group B, labels and the top bar:
- [x] BF3 the 1399 px rule goes; StripFit compacts compact items one at a time from the end, the Pen last
- [x] BFN4 at 360 px Redo keeps at least 4 px to the page box in every chip state
- [x] BFN5 400 and 401 px sampled for the zoom box
- [x] BFN2 docs: the page number and zoom group is what stays centred
- [x] BFN3 docs: the 360 px floor's reason, Previous, Next and Properties in the hide lists, the Download label
- [x] BFN6 docs: what runs under the page box at 320 px, measured after BFN4
Done, group A (BF1, BF2, BFN1): core.js Menu item click takes the event, keeps the focus only for keyboard activations (detail 0), focuses the target (anchor, else live More, else #strip) right after close and before run() so a dialog records it, and re-checks after run() (body or inside .ovf counts as lost). smoke.js: mouse choice in the Shapes arrow menu and in More at 390 px (Space opens no menu), Scale from the Measure arrow and from More at 390 px then Escape, setGroup(view) with Organize Select menu open. All five fail on the old core.js / without stripBackRun in look.js; part 1 193 pass. decisions.md and extending.md updated.
Next step: fix round 4, group B (BF3, BFN4, BFN5, BFN2, BFN3, BFN6).
Done, group B (BF3, BFN4, BFN5, BFN2, BFN3, BFN6): the 1399 px rule and `.tight` are gone; StripFit.layout adds `tc` to compact items one at a time from the end (split main parts included), the Pen last, recomputed from the full-label state, then More. At 1280 px Annotate shows all labels; Edit shows Link, Crop page and Remove crop with labels and Header, Watermark, Fonts as icons. BFN4: at 400 px and narrower `.t-l` and `.hist` gaps are 0: gap Redo to page box 8 px (Save, Not saved) or 34 px (Saved, Saving) at 360 px; check requires 4 px at 360..400 and 2 px at 401+. BFN5: 401 and 400 sampled. Measured at 320 px: clear in Saved and Saving; Save and Not saved: Redo only runs 26 px under the page box, Undo is clear (docs say so; 360 px stays the floor). BFN2/3/6 docs in decisions, status, look.md, files.md. New checks fail on the old head.html/look.js (4 of them). Suites: unit 275, browser 197, 177 + 1 known, 139 pass. Screenshots (SHOTS=1, main checkout's tests/.cache/shots): shot-strip-annotate-1280/1101/1024.png, shot-strip-edit-1280.png.
Next step: Opus re-review of fix round 4 (main session).

Fix round 4 done: suites pass after it (unit 275, server 64, browser 511 passed + 1 known S-cid-1); all of review round 4's checklist ticked; docs checked against the round's commits (status, decisions, extending, files and look.md already cover BF1 to BFN6), nothing missing.
Next step: Opus re-review of the fix round (main session).

## Review round 5 (fourth re-review, 2026-12-06): fixes
The main session's sweep of 6fb2223's build: labels show at 1280 and 1440 px, compaction goes from the end with the Pen last, no top-bar overlap from 3440 to 320 px. The fourth re-review's findings, verdicts and decisions: C:/Users/peter/AppData/Local/Temp/claude/52adf86ead55a873/6bc8992d-a211-49a9-88c8-89974d548b6c/scratchpad/rv120e_fixes.md.
- [x] BG1 labels come back after the shed where they fit (the Pen first), so the Pen is labelled at 900 and 390 px
- [x] BGN2 the focus on More survives a re-fit that rebuilds More
- [x] BGN4 `#top .hist{margin-left:0}` at 400 px and narrower; the dead 759 px declaration goes
- [x] BG2 extending.md's `compact` sentence
- [x] BGN1 decisions.md: a dialog a keyboard choice opens
- [x] BGN3 docs: what 320 px measures in each chip state after BGN4
- [x] BGN5 head.html comment: Open and Download
Done, round 5 (all seven): look.js StripFit.layout gives labels back after the shed when More exists (Pen first, then from the start, stop at the first that doesn't fit); StripFit.fit refocuses the new More if the old one had the focus and the focus fell to body (BGN2); head.html: `#top .hist{margin-left:0}` in the 400 px block, dead 759 px declaration removed, comment says Open and Download; docs (extending, decisions, status, look.md). Measured gaps Redo to page box: 400 px 32/58, 360 px 12/38 (save,err / quiet), 320 px -22/4. smoke.js: BG1 check (Pen labelled at 900 and 390) and BGN2 check (O at 390 px keeps the focus on the live More); both fail on the old look.js (197 pass, 2 fail). Unit 275, browser part 1 199 pass.
Next step: Opus re-review of fix round 5 (main session).


Fix round 5 done: suites pass after it (unit 275, server 64, browser 513 passed + 1 known S-cid-1); all seven items of review round 5's checklist ticked; docs checked against the round's commit (decisions, extending, look.md and status already cover BG1 to BGN5), nothing missing.
Next step: Opus re-review of the fix round (main session).

## Fifth re-review (2026-12-06): nothing to fix
The fifth Opus re-review found no defects in round 5 (two areas, all sweeps clean), only three nits, applied by the main session in a1f4796: a check that a non-Pen compact item gets its label back after the shed (Export at 900 px, Password), the BG1 check's name cut to what it checks, the 360 px Redo gap checked at 11 px (it was 8 before round 5's margin fix), and the docs say the library chip keeps its 2 px margin. Browser part 1: 200 passed; with ab7b484's look.js and head.html the four round-5 checks fail (Pen label at 900 and 390 px, Export's Password label, the 360 px gap, the focus on More), and pass again restored. The main session's sweep of 35222ac's build: 33 widths clean, the Pen labelled at 900 and 390 px.
Next step: after v1.1.4 is merged into main, merge main into this branch (expect conflicts in tests/browser/page.py and smoke.js), run all three suites, then release prep (FOLIO_BUILD v1.2.0, ticks S-pen-5 and S-pen-6) and the merge.

