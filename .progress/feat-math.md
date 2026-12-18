# v1.9.0 Inline LaTeX: `$...$` in text, on screen and in saved files (feat/math)

**Goal:** the user's endpoint for the LaTeX feedback (docs/decisions.md, "Inline LaTeX"). `$...$` inside text objects and text boxes is typeset as math, on screen and in saved files, with no new toolbar button. The roadmap's v1.9.0 section is the plan, and the decisions below make it exact. Size XL: built in steps on this branch, merged once.

**Base:** main at e8c91f1 (v1.7.2 merged).

**Runs beside:**
- v1.7.0 (feat/font-match, in .worktrees/feat-font-match), in review. It will merge into main first.
- Then v1.7.1 and v1.8.x, in that lane.

The main session merges main into this branch before the release.

**Shared files.** The other lane also touches:
- build.sh's ORDER (fontmatch.js);
- text.js: ObjTypes.text.paint's `key` line, setTextProp, TextEdit.style, and TextEdit.done's unchanged test (it gains `!S.extra&&`);
- tour.js: a step on the Edit page, between the emoji step and the "Press Escape to finish the text" step;
- streams.js's keepLine;
- smoke.js: its head gains a `b.newPage` wrapper, at lines 24-25;
- page.py (its `__fx` line), run_unit_tests.py (its block before `Promise.all(LATER)` and a `js.append` after `'''`), and the docs.

Put your changes on lines of your own:
- **text.js:** change only layoutText's first line, add mathLayoutOf beside it, and change baselineOf, BaseFix.want, caretAt and textQuads. Paint, TextEdit and setTextProp stay untouched: math.js wraps them.
- **Unit harness:** math's unit rows go after the svgPathOps or tour rows, never just before `Promise.all(LATER)`. Register the block inside the `js` list, not with `js.append`.
- **smoke.js:**
  - the network gate goes on a line just above `@@part-head-end`;
  - the part 1 section just before "Saving PDFs";
  - the part 2 section just before "Stage 6 part 1: OCR";
  - the part 3 rows beside the Stage 7 library and backup sections.

**Hands off:**
- fontmatch.js;
- fonts.js (the font dialog);
- pdffonts.js;
- keepLine's body in streams.js;
- Find's own code in redact.js. You change textQuads in text.js, which Find uses.

**Plan review:** an Opus review in four lenses (tokenizing and the cache; layout, the screen and editing; saving; tests and the merge) gave 52 findings. A Sonnet skeptic upheld all 52, and they are folded in below. The reviewers measured with the real MathJax 3.2.2, PDF.js 3.11 and 5.7, and pdfium:
- the screen layout (line tops, baselines, the zero-height inline box, alignment, zoom) works as M6 and M7 plan it;
- the path conversion matches Chromium's own drawing (intersection-over-union 0.977 to 0.996 over 18 formulas);
- an invisible run inside an ActualText span is extracted exactly once by all three readers;
- one transparency group per object keeps overlaps at single-layer darkness in pdfium and PDF.js 3.11.

The reviews are in the main session's helpers (planreview_v190.md). Their measurement scripts are in the session scratchpad's rv/ and lay/ folders.

Follow the decisions exactly. If the code contradicts the note, write it in Gotchas, keep the item open and say so; don't improvise around it.

## Facts measured (MathJax 3.2.2 in headless Chromium; the main session's probes and the plan review)

- **Addresses:** both return 200 and 2,275,113 bytes, about 546 KB on the wire:
  - `https://cdnjs.cloudflare.com/ajax/libs/mathjax/3.2.2/es5/tex-svg-full.js`;
  - `https://cdn.jsdelivr.net/npm/mathjax@3.2.2/es5/tex-svg-full.js`.

  Both allow a cross-origin `fetch`. A cold load takes about 0.23 s.
- **Loading:**
  - `window.MathJax` is the config object until the script runs.
  - Startup is immediate, and nothing else is fetched (\cancel, \boxed, \mathbb and \ce included).
  - `MathJax.tex2svgPromise` and `MathJax.texReset` exist.
  - Fetching the script and injecting it as a `blob:` URL works the same as a script tag.
- **A second copy breaks MathJax for the session.** Running the script a second time, after the first or as a late copy of a timed-out tag, throws "Cannot set property Package of #<Object> which has only a getter", and typesetting then hangs. A removed script tag whose response arrives later still executes. Startup can hang rather than reject.
- **tex2svgPromise works synchronously when called.** A large matrix takes 283 ms. Concurrent calls give the same results as sequential ones.
- **Removing packages:** with `tex:{packages:{'[-]':['html','require','noundefined','newcommand','action']}}` MathJax starts with no error. All of these become errors with the message "Undefined control sequence \x":
  - `\href`, `\class`, `\style` and `\cssId`;
  - `\require`;
  - `\def` and `\newcommand`;
  - `\toggle` and `\mathtip`;
  - any undefined macro.

  mathtools, mhchem, color, cancel, enclose, bbox, unicode and verb keep working. With newcommand kept, a `\def` in one formula changes the next (measured). `\mmlToken` (in base) can still emit `<a href="javascript:…">` with style and class, so `a` is never drawn (M13).
- **Elements and attributes:**
  - svg (x, y, width, height, viewBox, preserveAspectRatio; nested ones for stretchy pieces, \xrightarrow, \overbrace, \underbrace);
  - g (transform, fill, stroke, stroke-width, style, class, id, data-*);
  - path (d, transform);
  - rect (x, y, width, height, rx, fill, stroke-width, class, data-frame, data-background, pointer-events);
  - line (x1, y1, x2, y2, stroke-width, class, data-line);
  - polygon (points, fill, stroke);
  - ellipse (cx, cy, rx, ry, fill, stroke-width);
  - text (transform, font-size like "884px", font-family, data-variant), for `\text{é}`, `\mbox{é}`, `\text{日本}`, emoji and `\unicode`;
  - title;
  - a, from `\eqref`, `\ref` and `\mmlToken`.

  No use or defs.
- **Transforms:** `translate(` (as "translate(267, 0)" or "translate(0 750)"), `scale(` (`scale(1,-1)` included), `rotate(a cx cy)` (\cancelto, \enclose{updiagonalarrow}), and `matrix(` (\tag), several in one attribute. Fills: currentColor, names (red, yellow, transparent), #hex, rgb() and none. `\color{…}` strings pass through unchanged (url(#a) included).
- **CSS:** array frames and rules (`\hline`, `|c|`, `c:c`, \hdashline) are `rect[data-frame]` and `line[data-line]` with class `mjx-solid`, `mjx-dashed` or `mjx-dotted`, and with no fill or stroke-width of their own. Their look comes from MathJax's stylesheet (`MathJax.svgStylesheet()`), which Folio's page doesn't have. `\enclose{longdiv}` and `{phasorangle}` give their width only as `style="stroke-width: 67;"`, with stroke-linecap and stroke-linejoin. `\celsius` gives g@class.
- **Path commands:** only M, L, H, V, Q, T and Z, all absolute. T is everywhere: x^2 has 42 of them.
- **Units:** the root svg's viewBox is in 1000 units per em, with the baseline at y=0. width and height are in ex. Folio uses 1000 units = the text's em, the same on screen and in the file.
  - For x^2, viewBox is `0 -833.9 1008.6 844.9`: width 1.0086 em, height above the baseline 0.8339 em, depth 0.011 em.
  - Display `x=1 \tag{1}` has a root with width="100%" and no viewBox.
  - MathJax can draw outside the viewBox: `\kern-2em x`, `\llap` and `\smash`.
- **Errors:** a TeX error is a `g[data-mml-node="merror"]` with `data-mjx-error` and `title` set to the message, for example "Missing close brace" or "Extra \left or missing \right". MathJax doesn't throw for these.
- **Overlaps:** pieces overlap, darker under per-element opacity, in the braced matrix, a tall `\left[` array, \underbrace, \overbrace, \overrightarrow and \xrightarrow. `\left(\frac{a}{b}\right)`, `\sqrt{\frac{a}{b}}` and a 2×2 pmatrix have none.
- **Readers:** with an ActualText span holding an invisible `3 Tr` run plus paths, pdfium, PDF.js 3.11 and PDF.js 5.7 each extract the text exactly once, also inside a transparency-group form. With ActualText alone over paths, none extracts anything.
  - Visible text inside the span: pdfium swallows it (ActualText wins), while both PDF.js builds extract it as well.
  - Anything marked (BDC or BMC) nested in the span makes pdfium emit the ActualText twice.
- **Graphics state:** `Tr` and `Tz` are graphics state and outlive `ET`. Text drawn after an unwrapped `3 Tr` run in the same `q` is invisible (measured).
- Probe scripts and results are in the main session's helpers (mjprobe*.mjs and .json). Re-measure anything you rely on in the browser suite.

## Decisions (the main session's; Claude's choices go into decisions.md as such)

- **M1 Where math works, and the flag.**
  - **Where:** text objects and text boxes (`type:'text'`, with or without `ann`). Never objects with `o.patch` (Edit text of the PDF's own lines; edittext.js never calls mkText). The header and footer, watermarks, stamps, measurement labels and form fields aren't text objects, so they never get math.
  - **The flag:** `o.math===true` turns math on for an object. math.js wraps `mkText` (`const mk0=mkText;mkText=function(...a){const o=mk0.apply(this,a);if(MathPrefs.newOn) o.math=true;return o;}`), so Add text, Text box, plain-text paste and the Date tool all set it. Only the panel switch (M10) sets it otherwise.
  - Text made before has no `o.math` and never changes by itself.
  - Copies, duplicates, pasting between documents and undo carry the flag (whole-object JSON) with no code.
  - **`mathFor(o)`** (math.js) is the one test everything uses: `o.type==='text'&&o.math===true&&!o.patch&&MathPrefs.on&&o!==MathEdit.src&&typeof o.text==='string'&&o.text.includes('$')&&mathSegs(o.text).some(s=>s.k!=='t')`. So only text with a formula or a `\$` takes the math path. Prices like "Total $5" keep the old path byte for byte.
- **M2 Settings.**
  - **The section:** math.js adds it with `Settings.more.unshift(…)`, so it shows directly after Documents (backup.js pushes Backup and Delete data):
    - title 'Math';
    - `tog('Typeset math', …)`: Prefs key `mathOn`, default true. Off, every formula shows and saves as the source typed, `$` included, on screen and in saved files; objects keep `o.math`.
    - `tog('Typeset $…$ in new text', …)`: Prefs key `mathNew`, default true.
    - `note('With math off, formulas show and save as you typed them. Text made before keeps its own setting: switch it in the text panel.')`.
  - **`MathPrefs`** = `{on, newOn, set(k,v), reread()}`:
    - It reads Prefs once at load (`Prefs.get('mathOn',true)!==false`) and keeps the values in memory, because layoutText reads them on every call.
    - `set` writes Prefs, updates the value and calls `bus.emit('prefs',k)`. For `mathOn` it also refits every text object of the front document (refitAll); parked documents refit when they come to the front (M5).
  - **Restoring a backup:** math.js wraps `Backup.applyPrefs`. After it runs, `MathPrefs.reread()` reads both keys again and, if `on` changed, takes set's refit path without writing Prefs. A restored backup otherwise leaves the in-memory values stale until a reload. Delete data reloads, so it's fine.
  - Backups and Delete data already carry every `folio:` key. An absent key means the default.
  - Add both keys to extending.md's Prefs list.
- **M3 Pandoc's rules: `mathSegs(text)`** (pure, memoized for the last 200 texts).
  - **Segments:** it returns segments covering the text in order:
    - `{k:'t',a,b}`, text;
    - `{k:'d',a,b}`, an escaped dollar `\$`, which shows as `$`;
    - `{k:'m',a,b,ta,tb,disp}`, a formula. a..b is the whole span with its delimiters, and the TeX is `text.slice(ta,tb)`.
  - **Rules** (Pandoc's mathWith, where the first `$` decides):
    - **Escapes:** a `$` after an odd number of backslashes is escaped. Outside a formula it is a `d` segment (backslash and dollar). Inside a formula it is TeX and never closes.
    - **Brace groups:** inside a formula a `{…}` group is opaque, so a `$` inside it doesn't close (`$\text{a $b$ c}$` is one formula). `\{` and `\}` don't count, an extra `}` is ignored, and a group left open fails the attempt.
    - **Order:** at each unescaped `$` outside a formula, try `$$` first, then inline.
    - **Display:** `$$` opens; the first later unescaped `$$` outside brace groups closes it. Spaces, tabs and single newlines may separate the delimiters from the TeX, and ta..tb leaves them out. The TeX must not be empty.
    - **Inline:** `$` can open only when the next character is neither a space (space, tab or newline) nor `$`. After it, the first unescaped `$` outside brace groups ends the attempt:
      - if that `$` follows a non-space and isn't followed by a digit, it closes the formula;
      - otherwise the opener is text and scanning resumes at the character after the opener.

      So "$5 and $10", "$20,000 and $30,000" and "Pay $5 or $x$" (the formula x only) work as Pandoc does. The TeX of an inline formula never holds an unescaped `$` outside braces.
    - **Blank lines:** a blank line (a newline, then only spaces or tabs, then a newline) cancels an opening of either kind, even inside a brace group.
    - **Single newlines** may be inside a formula: TeX reads them as spaces. The formula stays one box on one line (M6).
    - **Fallbacks:** a `$` that can't open is text. A `$$` that can't open display leaves its first `$` as text, and scanning goes on at the second `$` (`$$x$` is a `$` and the formula x).
  - **`mathOpenAt(text,caret)`** (pure, for the preview) applies when the caret isn't inside a formula. Scanning from the nearest candidate opener before the caret, if the attempt hasn't ended (no closer, no blank line) by the caret, it returns `{a,ta,tb:caret,disp}`.
  - **`mathWiden(text,R)`** (pure) widens each `[a,b)` range that touches a formula span or a `\$` to the whole span (M11).
- **M4 Loading MathJax** (`MathJaxLoad`, math.js).
  - **Addresses:** `MATHJAX_URLS` holds the two addresses in Facts, cdnjs first.
  - **Config:** before the first injection, and once only, set `window.MathJax={startup:{typeset:false},svg:{fontCache:'none'},options:{enableMenu:false},tex:{packages:{'[-]':['html','require','noundefined','newcommand','action']}}}`.
  - **`MathJaxLoad.get()`** returns a promise of the ready MathJax, with one shared in-flight promise. If `typeof MathJax.tex2svgPromise==='function'` already holds, it resolves at once and injects nothing.
  - **How it loads:** for each address in turn, `fetch(url,{signal})` with an AbortController. The fetch and reading the text both count against 20 s, and aborting guarantees a late copy never runs. Then it injects the text as a script whose src is a `blob:` URL (`URL.createObjectURL(new Blob([text],{type:'text/javascript'}))`, revoked after load). Not inline text: an error thrown by inline code carries the page's own file name, and feedback.js would take it for Folio's own.
  - **Ready:** after `await MathJax.startup.promise`, raced against what's left of the 20 s, `typeof MathJax.tex2svgPromise==='function'`.
  - **After a copy has run:** a second injection happens only while `window.MathJax` has no `version` (no copy has run). Once a copy has run and isn't ready, math stays off for the rest of the session, because a second copy breaks MathJax (Facts).
  - **Waiting:** a hung network can make one attempt wait up to 40 s (two addresses). Say so in the code's comment and in hosting.md.
  - **Failure:** total failure resets the promise, sets `failAt=Date.now()`, clears the queue (M5), and refits the objects with formulas that have no entry, so they show 'off'. While the 30 s window lasts, `get()` fails at once. When it ends, a timer refits those objects again, and their layouts call `need` again, so a document with formulas retries by itself every 30 s while it is offline.
  - **Toast:** the first failure in a session shows one plain (not error) toast: "Math couldn’t be loaded, so formulas show as typed." It shows again only after a later success. Not `kind:'err'`, which goes through Hooks.errAction and offers "Report this".
  - **When it loads:** only through `MathCache.need` (M5). Never at boot, never for text without formulas, and never for a document whose formulas are all kept (M18).
  - Nothing reaches the console or an unhandled rejection (M19).
  - Use the typographic apostrophe (’) in every string this note fixes.
- **M5 Typesetting and the cache** (`MathCache`, math.js; not on App, not in History snapshots, not in DOC_KEYS).
  - **Key:** `mathKey(tex,disp)` (pure) = `MJ_V+'|'+(disp?'D':'I')+'|'+tex`, with `MJ_V='3.2.2/svg/-html-require-noundefined-newcommand-action/t1'` (t1 is Folio's tree format).
  - **Entries** (each gets `id=++MathCache.seq` when made or loaded):
    - `{w,a,d,t}`: w, a (above the baseline) and d (below) in em, from the root viewBox: `w=vb[2]/1000`, `a=-vb[1]/1000`, `d=(vb[3]+vb[1])/1000`; t is the tree.
    - `{err:'message'}`:
      - an merror anywhere gives an error entry with its `data-mjx-error`, else its `title`;
      - a root svg without a four-number viewBox, or w, a or d not finite, or w below 0, gives `{err:'Folio can’t draw part of this formula.'}` (`\tag` in display math is one);
      - so does anything the whitelist would lose (below).
    - `{err:'Folio couldn’t typeset this formula.',tr:1}`, transient: an exception thrown by MathJax, or a formula that hasn't settled after 10 s. It lives in the main map for this session only, so it doesn't loop. It is never written to `state.math`, and it's tried again in the next session.
  - **The queue:** `need(tex,disp,{preview})` queues a formula that has no entry and isn't queued. The queue typesets one at a time: `MathJax.texReset()` (so `\label` doesn't error the second time a formula is typeset, as in the preview), then `await` `MathJax.tex2svgPromise(tex,{display:disp})` raced against 10 s. Then it yields a macrotask (`setTimeout` 0) before the next one, so a document with hundreds of formulas doesn't block input or frames.
  - **`mjTree(svg)`** (browser part) makes the raw tree `[tag,{attrs},...children]`, with a text element's content as its one string child:
    - Numeric attributes become numbers; lengths with px become numbers.
    - **MathJax's CSS is resolved into attributes,** because the page doesn't have MathJax's stylesheet:
      - `rect[data-frame]` and `line[data-line]` without their own get `fill:none` and `stroke-width:70`;
      - `.mjx-dashed` gets `stroke-dasharray:140`;
      - `.mjx-dotted` gets `stroke-linecap:round` and `stroke-dasharray:0,140`;
      - a `style` holding `stroke-width: N` becomes the attribute.

      Read `MathJax.svgStylesheet()`'s text once, resolve every rule it holds for elements MathJax emits with fontCache 'none' (merror and link rules don't matter: those entries are errors), and list what you resolved in Gotchas.
    - **Colors:** `currentColor` (any case) stays and is checked first, and 'none' stays. Anything else goes through a 2D canvas context, `x.fillStyle=S1;x.fillStyle=c` with two sentinels: try '#010203', then '#040506', and c is invalid only when both survive.
      - A result that is neither `#rrggbb` nor `rgba(…)` (CSS Color 4 forms like `color(srgb …)` or `oklch(…)` come back unchanged) is filled on a 1×1 canvas and read back with getImageData.
      - Alpha 0 (`transparent`) becomes 'none', and an invalid color becomes 'currentColor'.
      - Partial alpha is kept on screen and painted opaque in the file, a known limit for status.md.
  - **Making an entry:** MathCache makes it from `mjClean(mjTree(svg))` (M13). If `lost` names anything that isn't ignorable, the entry is the "can’t draw" error, so screen and file agree. These are ignorable and dropped silently:
    - title;
    - data-*, class and id (after the CSS step);
    - style (after the stroke-width step);
    - role, aria-*, focusable, xmlns and pointer-events;
    - the root svg's width, height and style (sizes come from the viewBox).
  - **Landing:** entries land in batches, debounced 30 ms. A batch refits only the objects of the front document whose formulas use a landed key: it fitTexts them and calls `Viewer.refresh` on their pages. Then `TextEdit.on&&TextEdit.style()` and `Overlay.update()`.

    Landing is not a document change: no History, no markDirty (as for fonts). The library's save is M18's.
  - **`refitMath()`** (silent: no History, no markDirty) runs fitText with its default anchor on every math object of the front document, refreshing their pages. math.js runs it on bus 'doc' (Lib.open and Docs._activate emit it) and 'restore'. That catches entries that landed while a document was parked, a 'Typeset math' change, undo across a change, and a document reopened without its formulas.
  - **Preview entries** (`{preview:true}`) go into an LRU of 40, never into `state.math`, and their landing only calls `Overlay.update()`. A lookup from the layout promotes one into the main map.
  - **The main map** is not trimmed during a session.
  - **`get(tex,disp)`** returns the exact entry, else an entry with the same display mode and TeX under an older `MJ_V` loaded from a library state (M18), else null. The older `MJ_V` must have the same tree format, t1.
- **M6 Layout** (text.js, with the pure part in math.js).
  - **Branch:** `layoutText(o)` begins with `if(mathFor(o)) return mathLayoutOf(o);`. Everything after it (key, cache, old path) is unchanged, so text without formulas lays out exactly as before; the rows that pin today's numbers pass untouched.
  - **`mathLayoutOf(o)`** (text.js, beside layoutText):
    - Its key is the old key plus `'\u0001M'`, plus one stamp per formula in order, in the same LayoutCache. A stamp is the entry's id, else 'f' while MathJaxLoad is in its failure window or math is off for the session, else 'w'. There's no global version, so a landing changes only its own formulas' layouts.
    - It calls the pure `mathLayout(o,segs,maxW,M)` with `M={w:s=>Measure.w(s,o),box:(seg)=>{entry, state},am:Measure.am(o)}`, and calls `MathCache.need` for each formula stamped 'w'.
    - A formula's state: 'ok' with its entry; 'err' with an error entry; 'wait' while queued or loading; 'off' for 'f'.
  - **What `mathLayout` returns:** the old fields (`lines, starts, widths, lh, pad, W, H`) with their old meaning (lines are slices of o.text, `starts[i]` their offsets, widths their visible widths), plus:
    - `m`: a serial, `++mathLayoutSeq`, never 0. The paint wrapper keys its DOM on it (M7).
    - per line: `y[i]`, the line box's top from the box's top, padding included; `ex[i]` and `eb[i]`, the extra space above and below the line's normal lh-high box; `hs[i]=ex[i]+lh+eb[i]`; and `al[i]`, 'center' for a display line, else null;
    - `segs[i]`, the line's visible segments in order, with no trailing spaces (as the old code strips them):
      - `{k:'t',a,b,s,x,w}` is text, s the shown string. A `\$` is a segment of its own with s '$'.
      - `{k:'m',a,b,x,w,st,e,src,s}` is a formula. s is the shown string of a formula that isn't 'ok': its source with every `\n` and `\t` replaced by a space, 1:1 with the source, so the screen and the writer show it on one line.

      x is measured from the line's start, before the alignment offset, in points.
  - **Breaking:**
    - Paragraphs split at a `\n` outside every formula span.
    - A paragraph with no 'm' or 'd' segment goes through the unchanged `wrapPara`, so it matches by construction. For the others:
      - Units: grapheme clusters of text, a `\$`, and a formula, each one unit.
      - Break opportunities are tokens()'s: after a run of spaces or tabs before a non-space, and after a hyphen inside a word. Never inside a formula or a `\$`, so a formula keeps its punctuation.
      - A display formula forces a break before and after it: its own line, centered, in every state ('ok', 'wait', 'err' or 'off'), even with text on both sides. Spaces right after it belong to its line, as trailing spaces. A display formula that starts or ends a paragraph adds no empty line.
      - A unit too wide for an empty line: text is broken by clusters, as breakLong does. A formula or `\$` never breaks: it overflows, and widens W of an auto box.

      Generalizing wrapPara with a token list and a width function over offsets, or writing the breaker beside it, is the implementer's choice.
  - **Widths:** a run of text between formulas is measured whole, with Measure.w of its shown string. An 'ok' formula is `e.w*size`. Other states are Measure.w of their shown string, laid out as text.
  - **Heights:**
    - `b0=(lh-(A+D)*size)/2+A*size` (baselineOf's baseline within a line).
    - On a line with 'ok' formulas: `ex=max(0,max(e.a*size)-b0)` and `eb=max(0,max(e.d*size)-(lh-b0))`.
    - `y[0]=pad`, `y[i+1]=y[i]+hs[i]`, `H=y[n-1]+hs[n-1]+pad`, at least one line. W is as before.
    - Any metric that isn't finite makes that formula 'err'.
  - **`baselineOf(o,i)`:** `L.y?L.y[i]+L.ex[i]+b0:` today's formula. Its callers don't change, and the writer gets per-line baselines for free.
  - **`BaseFix.want`:** `tx._bw=(baselineOf(o,0)-(L.y?L.y[0]+L.ex[0]:L.pad))/o.size`, the baseline within line 0's own box. It equals today's value for plain text. The plan review measured that one `--bl` corrects every line, with or without padding.
  - **The unit harness** extracts text.js's layout region. build_harness gets:
    - `let mathFor=()=>false`, reassignable by rows;
    - a `MathCache` stub (seq, get, need);
    - a `MathJaxLoad` stub with a failure flag;
    - a `MathEdit` stub.

    The BaseFix row sets `BaseFix.kick=()=>{}` before calling want with a plain object as tx. The harness has no requestAnimationFrame.
- **M7 On screen** (a paint wrapper in math.js).
  - **The wrapper:** math.js wraps `ObjTypes.text.paint`. It is the outermost wrapper (after comments.js and look.js), so text.js's paint stays untouched.
    - **Forcing a plain rebuild:** before calling p0, if `tx._mk` is set (the element holds math DOM) and `layoutText(o)` isn't a math layout any more (an edit began, math was switched off), clear `tx._k`, so text.js rebuilds its plain lines.
    - **Building math DOM:** after p0, when `L=layoutText(o)` is a math layout, it rebuilds tx's children from `L.segs` under its own key, `tx._k+'|'+L.m+'|'+(fdx?1:0)`, where fdx is `tx.classList.contains('fdx')` after look.js has run. size, line height, font, the formulas' states and forced dark all change the key.
  - **Lines:** each `.ln` gets `padding-top:zpx(ex)` and `padding-bottom:zpx(eb)` when they aren't 0, and `text-align:center` on a display line. Its children:
    - a text node per 't' segment (through pfShow for an object in a PDF's font, as text.js does);
    - for 'ok', a `span.mx` (`display:inline-block;position:relative;width:zpx(w);height:0;vertical-align:baseline`) holding `mathSvg(e)`. The svg is placed `position:absolute;left:0;bottom:calc(-1 * zpx(d));width:zpx(w);height:zpx(a+d);overflow:visible`, with w, a and d in points (em·size);
    - 'wait': `span.mx-wait`, the shown string in the text color at `opacity:.55`;
    - 'err': `span.mx-err`, the shown string in #d93025, with `title` set to MathJax's message;
    - 'off': `span.mx-off`, the shown string in the text color, `title` "Math couldn’t be loaded".

    The `title` and every message go in only through `title` and textContent, never as HTML.
  - **`mathSvg(e)`** builds the svg from the cleaned tree with createElementNS and setAttribute of whitelisted names only (M13), with the root's viewBox. The raw MathJax node is never attached to the page or the preview.
  - **Color:** the root g's `fill` and `stroke` are currentColor, so formulas take o.color from `.tx`, and explicit colors (`\color`) stay. When `.tx` has `fdx` (look.js's invert filter), explicit fills and strokes and the error red are written through fdInv, so the filter turns them back; currentColor needs nothing.
  - **CSS:** `.mx`, `.mx-wait`, `.mx-err` and `.mx-off` in head.html, before `/* @@CSS */`.
  - **The panel's picture note:** `picturesOf(o.text,…)` in text.js's panel lists characters saved as pictures. When mathFor(o), it must consider only the shown text: the 't' segments, and the shown strings of formulas that aren't 'ok'. Typeset formulas are paths, not pictures. The same applies to picGroupWanted's scan. Make that change in math.js's panel wrapper and its picGroupWanted wrapper (M10, M15).
- **M8 Editing.**
  - **Source layout:** `MathEdit.src` is the object being edited, and mathFor is false for it, so the textarea, the box and the painted lines match, as for plain text.
  - **Opening:** math.js wraps `TextEdit.start`. After start0, when `TextEdit.on?.o===o` and the object has `o.math`, set `MathEdit.src=o`, for every such session, also a new empty text and one without formulas. That way typing `$x^2$` into a new text box never switches the layout mid-edit. Only when mathFor held just before the start: fitText(o) with its default anchor (the alignment edge stays, as for every other text change), paint the object and call `TextEdit.style()`. start0 has already captured S.orig.
  - **Closing:** math.js wraps `TextEdit.done`; its wrapper is the outermost, ahead of streams.js's and text.js's. If `S.o===MathEdit.src`:
    - clear `MathEdit.src`;
    - with `O=JSON.parse(S.orig)`, if `JSON.stringify({...o,x:O.x,y:O.y,w:O.w,h:O.h})===S.orig` (nothing but the geometry changed), restore `x,y,w,h` exactly from O;
    - otherwise call fitText(o) with its default anchor;
    - call `paintObj(viewOf(S.p),o)`. text.js's unchanged branch doesn't repaint, and the source layout would stay painted otherwise.

    Then done0 runs, and its `JSON.stringify(o)===S.orig` test leaves no undo step for an unchanged edit.
  - **Teardown:** text.js's `bus.on('reset')` and `bus.on('restore')` tear the editor down without done, so math.js also clears `MathEdit.src` on both, and removes the preview's listeners (M9).
  - The textarea and BaseFix stay as they are.
- **M9 The preview.** math.js wraps `TextEdit.draw(v)`, which returns at once when `!TextEdit.on`, because Overlay draws on requestAnimationFrame.
  - **When:** after draw0, if the object has `o.math` and `MathPrefs.on` holds, and the caret (`selectionEnd`) is either:
    - strictly inside a formula of `mathSegs(ta.value)` (a<caret<b);
    - or after an unclosed opener (`mathOpenAt`) whose TeX so far doesn't start with a digit and holds one of `\ ^ _ { }`. So typing "$5 and $10" never previews and never loads MathJax.
  - **Where:** a `div.mx-prev` in `Overlay.outl`, placed from the bar's real position (Overlay.placeBar):
    - When the bar is above the box, the preview goes 6 px under the box's axis-aligned bounds.
    - When the bar is below the box, the preview goes 6 px under the bar.
    - When there's no room below, it goes above the box, or above the bar if the bar is above.

    It is kept inside the visible desk and never covers the text being edited.
  - **What:**
    - the formula rendered at `max(14,o.size*App.z)` px per em, its width capped at 90% of the desk;
    - "Typesetting…" muted while waiting;
    - the error message in red;
    - "Math couldn’t be loaded".
  - **Updates:** it typesets through `need(…,{preview:true})`, and a preview entry landing only calls `Overlay.update()`. The textarea's `input` already updates it. `keyup` and `pointerup` on the textarea, and a `selectionchange` listener on document while the textarea has the focus, call `Overlay.update()`, debounced 80 ms. All are removed in the done wrapper and on reset and restore. A throw inside the wrapper is caught (M19).
  - **Look:** the app's popover look (var(--panel), border, radius 6, shadow) and `pointer-events:none`.
- **M10 The text panel switch.** math.js wraps `ObjTypes.text.panel` and is the outermost wrapper. comments.js returns either the section or a div holding it, so find it with `res.matches?.('.sec')?res:res.querySelector('.sec')`.
  - **When it shows:** `!o.patch` and `mathSegs(o.text)` has a formula, whatever `o.math` is. Then append `h('div','op-row',h('span','lab','Math'),btn)`. btn is an `ib sm` toggle with aria-pressed and the label "Typeset $…$ as math".
  - **A click:**
    - `History.push(o.math?'Show math source':'Typeset math')`;
    - toggle `o.math` (delete it when off);
    - fitText(o) with its default anchor;
    - `objsChanged(p)`;
    - `Inspector.render()`.
  - **Disabled:** when locked (`lk`), like the other rows, and while `TextEdit.on?.o===o`, because the edited object shows its source either way.
  - It doesn't go through setTextProp, which saves TextStyle.
- **M11 Find, the caret and redaction.**
  - **caretAt** on a math layout:
    - The line is the last i with `y[i]<=y`, y measured from the box's top with the padding included.
    - x is taken from the line's alignment offset (al[i], else o.align).
    - The candidates are every cluster boundary inside 't' segments and inside the shown strings of non-ok formulas (1:1 with the source), and both ends of a `\$` and of an 'ok' formula. A click inside a typeset formula goes to its nearer end.
  - **textQuads** on a math layout:
    - x0 and x1 come from segs; a range that starts or ends inside an 'ok' formula or a `\$` takes the whole unit.
    - `v0=y[i]/H`, `v1=(y[i]+hs[i])/H`.

    Find (v1.7.2) searches o.text as typed, so a hit in a formula's TeX highlights the whole formula, and text after a formula is highlighted where it is drawn.
  - **Redaction:** in streams.js's cut of Find hits in Folio's text, R is a destructured const. So write `const R2=mathFor(o)?mathWiden(o.text,R):R;` and use R2 in cutSpans, the ink loop and cutRanges. A hand-drawn redaction box still deletes the whole object.
- **M12 Saving: the lines.** In `textBody` (save.js), when `L.m`, for line i:
  - **Offset:** `x0` = `(o.w-wd)/2` when `al[i]==='center'`, else o.align's offset as today (center `(o.w-wd)/2`, right `o.w-pad-wd`, else pad), with `wd=L.widths[i]`, the layout's width.
  - **Text:** each 't' segment, and each formula that isn't 'ok' (its shown string; M16), is written at `x0+seg.x` through the existing three paths (the PDF's font or a twin, the standard font, mixed runs). The plan review measured that the screen's x fits all three.
  - **Formulas:** 'ok' ones are collected as `{x:x0+seg.x,y:baselineOf(o,i),e,src}` and drawn after the object's `ET`, still inside its `q`, so they share the frame, alpha and fill (M13 to M15). Paths and a form's Do never sit inside BT…ET.
  - Lines of a math layout without formulas go through the same segment loop. Objects that aren't math layouts keep their bytes exactly.
- **M13 The converter and the whitelist** (pure, math.js).
  - **`mathOps(tree,k,x,y,col)`** returns `{ops,texts,box,bad}`.
    - **Base matrix:** `[k,0,0,k,x,y]` with `k=size/1000`. The root svg's user units are viewBox units, with the baseline at y=0 and x from 0 (measured). The frame is y-down like the svg, so there's no flip.
    - **Walk:** a matrix stack, and inherited paint: fill, stroke, stroke-width, stroke-linecap, stroke-linejoin and stroke-dasharray, starting at the root with MathJax's own (currentColor, currentColor, 0).
      - transform: `translate(x[,y])`, `scale(s[,t])` (negative included), `rotate(a[ cx cy])` and `matrix(a b c d e f)`, composed in order, with commas or spaces between numbers and several functions in one attribute.
      - Points are transformed in JS and written through nf (4 decimals, in points). There's never a cm, so cmOp's rounding loses nothing.
    - **Shapes:** svgPathOps gains an optional fifth parameter, a matrix `[a,b,c,d,e,f]` applied in its point emitter; k, ox and oy keep working. Every shape becomes an SVG path string drawn through it:
      - rect: `M x y H x+w V y+h H x Z`, or with arcs when rx or ry is given;
      - ellipse and circle: two arcs;
      - line: `M x1 y1 L x2 y2`;
      - polygon and polyline: `M p0 L p1 … (Z)`.
    - **Painting:**
      - A fill other than none gives `f`, never `f*` (MathJax's glyphs rely on non-zero winding).
      - A stroke with a width above 0 gives `S`, with `w` = stroke-width·√|det|, `J` and `j` from linecap and linejoin, and `d` from the dasharray (scaled the same way). Both give `B`.
      - Each painted element sets its own color: currentColor is col (o.color), anything else goes through rgbOf, pdfFill and pdfStroke. When rgbOf returns null, that paint is skipped, never black.
    - **Nested svg:** inside `q … Q`, first a clip, the rect x, y, width, height (transformed) then `W n`. Then the matrix gains translate(x,y), the scale from viewBox to width and height (preserveAspectRatio as given, default xMidYMid meet) and translate(-vbx,-vby).
    - **`title`** draws nothing.
    - **`text`:** becomes an item `{s,x,y,fs,bold,italic,fam,fill}`, with position and size from the matrix. The element's own scale(1,-1) makes it upright in the y-down frame, and `fs` = font-size·|matrix d|. bold and italic come from data-variant, font-weight and font-style.
    - **`box`:** the bounds of every point emitted and every text item, in frame units, for the BBoxes (M15, M16).
    - **Bad input:** it never emits NaN or a partial operator. Anything it can't read sets `bad:true`, and the formula falls back (M16).
  - **`mjClean(tree)`** returns `{t,lost}`.
    - **Tags kept:** svg, g, path, rect, line, polyline, polygon, ellipse, circle, text and title. `use`, `defs` and `a` are not kept: MathJax doesn't emit use or defs with fontCache 'none', and `a` comes from \eqref, \ref and \mmlToken, the last with a javascript: href. A formula holding one is the "can’t draw" error.
    - **Attributes kept:**
      - geometry, per tag;
      - `transform`, `fill`, `stroke`, `stroke-width`, `stroke-linecap`, `stroke-linejoin` and `stroke-dasharray` on all of them;
      - on svg: `viewBox` and `preserveAspectRatio`;
      - on text: `font-size`, `font-family`, `font-weight`, `font-style`, `data-variant` and its string content.
    - **Values checked:**
      - numbers, finite with |n|≤1e6;
      - `d` against `/^[MLHVCSQTAZmlhvcsqtaz0-9.eE+\-,\s]*$/`;
      - points as numbers;
      - transforms as a list of translate, scale, rotate and matrix with numbers;
      - colors as '#hex', 'rgb(a)(…)' (spaced, decimal alpha), 'currentColor' or 'none';
      - linecap and linejoin from their keywords, and dasharray as numbers;
      - font-family from serif, sans-serif, monospace, cursive or fantasy (else serif);
      - viewBox as four numbers, and preserveAspectRatio by its grammar.
    - **Lost:** anything else is dropped and `lost` lists it, without the ignorable names (M5).
    - **Limits:** depth ≤ 64 and at most 50,000 nodes; beyond that, the whole tree is lost.
    - **Where it runs:** on every entry made from MathJax, and again on every entry read from a library state (M18). A shared backup can't put anything else into the page: the svg is built only from what mjClean keeps.
- **M14 ActualText and invisible text.** For each drawn formula in page content, wrap the formula in `/Span <</ActualText <FEFF…>>> BDC … EMC`.
  - **The string:** the formula's source with its delimiters (`$x^2$`, `$$…$$`), from the pure `mathActual(src)` (UTF-16BE hex with the BOM, and the operator string).
  - **Inside the span, in this order, with nothing else marked (no BDC or BMC) nested in it:**
    1. The invisible run, wrapped in `q … Q` as ocrDraw does, because Tr and Tz outlive ET: `q BT 3 Tr <font> <size> Tf 1 0 0 -1 x y Tm <tz> Tz <hex> Tj ET Q`. It uses the OCR font (`this.w.ocrFont()`, codes through ocrHex, squeezed by ocrTz to the formula's width).
    2. The paths.
    3. The formula's `texts` (M16).
  - **Nesting:** all of it sits inside the object's `q`, after its `ET`.
  - **Text boxes:** not inside a text box's appearance stream. PdfWriter.comments sets `g.ap=true` on its PageOps, and mathDraw writes neither the span nor the run there. The box's /Contents already holds the raw text, and viewers don't extract appearance text. A flat text box (sent behind) is page content and gets both.
  - **A known limit for status.md:** PDF.js also extracts a formula's visible `\text` characters beside its TeX. pdfium doesn't.
- **M15 Opacity.** An object is written as one transparency group when its math layout has an 'ok' formula and it has opacity below 1 or is drawn under a blend (`this._bm`).
  - **How:** math.js wraps `PageOps.prototype.picGroupWanted` to return true then (never when `PicG.off`). picWrap and picGroup are v1.4.1's, already tested in pdfium and PDF.js.
  - **Why the whole object:** the screen composites the object as one group (CSS opacity on the element), so overlapping pieces of a stretchy delimiter don't show darker, and neither does text over its own formulas. The roadmap's one group per formula gives the same result for formulas; record the change in decisions.md.
  - **BBox:** picGroup's BBox, `[-m,-m,o.w+m,o.h+m]`, is widened to include the drawn formulas' `box` (PageOps records their union while textBody runs). A formula that overflows its box, or draws outside its viewBox, isn't clipped in the file while the screen shows it.
  - A text box's background and border keep their own alpha, so S-alpha-1 stays open.
- **M16 Saving waits, and the fallback.**
  - **An open editor:** math.js wraps `PdfWriter.prototype.build(pages,…)` and is the outermost wrapper. If `MathEdit.src` is on one of those pages, it first ends the edit (`TextEdit.done()`, awaiting its result if it is a promise). Ctrl+E and Ctrl+P work inside the textarea, and the source would otherwise be written as text.
  - **Waiting:**
    - for every text object on those pages for which mathFor holds, it needs each formula without an entry and awaits them all (MathJaxLoad.get with its 20 s per address, then the queue's 10 s per formula), with `Busy` showing "Typesetting math…";
    - then it fitTexts those objects synchronously, because the debounced landing refit may not have run, so their stored boxes match what the screen will show.
  - **Fallback:** in textBody a formula that isn't 'ok' when written (no entry, an error, a `bad` conversion, MathJax unreachable) is written as its shown string, at its laid-out place, in the object's font and color. It counts `this.notes.math++`: a fifth key in the constructor. The record-only run's `{...this.notes}` copy carries it.
  - **The note:** noteBits adds `${n} formula${n>1?'s were':' was'} saved as typed`. The explicit callers pass `math`: export.js:52 and :79-80, and print.js:76 (a math note beside the chars one).
  - With math off, nothing is a formula and there's no note.
  - **`texts`:** a formula's texts (M13) are written inside its span (M14) through mixedRuns, as text of that size, color and family (bold and italic as given), in their own `BT … ET`: WinAnsi characters in the standard font, others as picture glyphs.
  - **Text box appearances:** the appearance's BBox and the annotation's Rect are widened to the drawn formulas' `box`, as picGroup's BBox is (M15).
- **M17 (dropped by the plan review).** The inPlace `inl` filter takes only objects with `y.patch`, and mathFor excludes them, so a guard there would protect nothing.
- **M18 Kept for offline use.**
  - **Storing:** math.js wraps `Lib.pack(id,stored)`. `P.state.math` = `{key:entry}` for every formula in a text object of `App.pages` with `o.math`, whatever MathPrefs.on says.
    - It takes main-map or older-version entries: ok entries, and deterministic errors (TeX errors and "can’t draw"); never transient ones or preview-only ones.
    - Add `JSON.stringify(P.state.math).length` to `P.size`.
    - Docs.saveParked, Lib.dup, Lib.copy and backups carry it, because they pack or copy the state whole.
  - **Loading:** in library.js's Lib.open, one line before `History.restore(state.snap)`: `if(typeof MathCache!=='undefined') MathCache.load(state.math);`. load treats the state as untrusted:
    - it checks each entry inside its own try/catch: the key's format and a known tree format (t1);
    - `t` must be an array that passes mjClean (depth, node and number limits) with nothing lost;
    - w, a and d must be finite, with 0≤w≤1000 and |a|,|d|≤1000;
    - `err` must be a string of at most 500 characters.

    Anything wrong is skipped, and a bad state never fails the open. Loaded entries get fresh ids, so layouts that were 'wait' or 'off' change their keys.
  - **New entries:** when a batch lands while the open document is kept and autosaved (`Lib.on()&&Lib.inLib`), and one of its objects uses a landed key, `Lib.ver++` and `Lib.schedule()`. Not `Lib.changed()`, which stamps the edit time, and not markDirty.
    - With autosave off, nothing: `Lib.ver++` alone would turn the chip to "Save" and keep the document from unloading. The next save packs every entry anyway.
    - Lib.schedule's own delay applies.
  - **Older entries:** an older-version entry in use is re-typeset under the current `MJ_V` only when MathJax is already loaded for something else. MathJax is never loaded just for that.
- **M19 Reports.** Nothing from a formula enters a feedback report. feedback.js puts uncaught errors, unhandled rejections and every `kind:'err'` toast into FbErr.list:
  - The loader, the queue, the preview and the paint wrapper catch everything.
  - No console.error carries TeX.
  - MathJax's messages appear only in tooltips and the preview, through textContent and title.
- **M20 Tests and the network.**
  - **Real MathJax:** browser rows use the real MathJax from the CDN, as the page loads it.
  - **The gate:** it is computed in smoke.js's head, on a line just above `@@part-head-end`, so every FOLIO_PART has it: `MJNET` = a Node-side fetch of the cdnjs address with a timeout of a few seconds.
    - Every math section is wrapped in `if(MJNET)` and named on the `skipped:` line when false.
    - Unreachability is one failing row, "MathJax can be loaded from the CDN (the math rows need it)", unless `FOLIO_OFFLINE=1` is set. So a run with the math rows skipped can't pass as green.
    - Don't put the strings run.mjs cuts at ("Saving PDFs", "Stage 6 part 1: OCR", `ok('no page errors'`) in new rows or comments.
  - **Offline cases:** `page.route('**/tex-svg-full.js',r=>r.abort())`, set before goto or before a reload.
  - **The feedback.js row:** it proves the page works when server/feedback.js serves it, with its headers. That is not CSP coverage: feedback.js sends only `frame-ancestors 'none'`.
    - Start feedback.js as stage 8 does: `SITE_DIR=process.argv[2]` (goto /index.html); `DATA_DIR` in a folder under process.argv[2]; `BIND_HOST` and `PANEL_BIND_HOST` 127.0.0.1; ports from tests/ports.js `free(2)`.
    - Kill it and wait for its exit before stage 8, because with FOLIO_PORT set both sections get the same ports.
    - It runs in mode 3 only: feedback.js serves .mjs as octet-stream, and mode 5's module shim needs JavaScript.
  - **Unit fixtures:** tests/math-fixtures.json, made by tests/browser/mkmathfix.mjs. The script serves dist/folio.html on 127.0.0.1 itself and stops its server afterwards. In Playwright it runs the real MathJax from the CDN through the built page's own mjTree. Per formula it stores:
    - the raw tree from mjTree, before mjClean;
    - the svg's outerHTML, for reference;
    - the viewBox.

    The unit rows run mjClean on each raw tree. A browser row checks that the live MathCache trees for x^2 and the braced matrix deep-equal mjClean(raw).t of the fixtures, so a stale fixture fails. Both files are committed. No downloads: no npm MathJax.
  - **Time:** run.mjs's default FOLIO_TIMEOUT goes from 2100 to 3000 s in this branch. v1.7.2's mode 5 run took 2031 s, and v1.7.0 doesn't touch run.mjs. Record the times in testing.md.
- **M21 Tour.** A step on the Edit page, after the "Press Escape to finish the text … Ctrl+Shift+V" step: "Choose Add text (T) again, type $x^2$ and press Escape: Folio typesets it as math. The first formula loads MathJax."
  - **Why not Annotate:** the roadmap said a text box, but the Annotate page has no Text box step and no room: its practice box ends 12 pt above the footer. Record the change in decisions.md.
  - **Room:** the Edit page keeps 31 pt free with both this step and v1.7.0's.
  - **Checks:** a unit row finds the step on the Edit page (WinAnsi through tourText). A browser row checks that the Edit page's practice area ends above the footer, like the Annotate page's.

## Checklist

Group 1, foundations (nothing a user sees):
- [x] 1a **src/math.js** at the end of build.sh's ORDER (and docs/files.md), with a pure block "Math" (`/* ===== Math (pure, unit-tested)` … `/* ===== end of math`), registered inside build_harness's `js` list.
  - **In the block:** mathSegs, mathOpenAt, mathWiden, mathKey, mathActual and mjClean. mathLayout and mathOps join it in 2a and 3a.
  - **svgPathOps:**
    - T and t reflect the last quadratic control only after Q, q, T or t; otherwise the control is the current point;
    - S and s reflect only after C, c, S or s;
    - implicit repeats;
    - the matrix parameter;
    - files.md's stale "(no arcs yet)" goes (S-measure-27).
  - **Unit rows:**
    - **Tokenizer, about 30:**
      - plain text;
      - `$x$`;
      - "$5 and $10";
      - "$20,000 and $30,000";
      - "It costs $5, and $x^2$ is math" (only x^2);
      - "Pay $5 or $x$" (only x);
      - `$x $y$` (only y);
      - `$a$5 $b$` (only b);
      - `$ x$` and `$x $`;
      - `$x$5`;
      - `$x$ $y$`;
      - `\$` outside and inside;
      - `\\$x$`;
      - `$\text{a $b$ c}$` (one formula);
      - `$\frac{$` (no formula: the group is left open);
      - `$$x$$`;
      - `$$ x $$`;
      - `$$\nx\n$$`;
      - `$$$$`;
      - `$$x$`;
      - a blank line cancelling both kinds, also inside braces;
      - a single newline inside;
      - unclosed openers;
      - several formulas;
      - `$\text{\$}$`.
    - **mathOpenAt:** an opener with TeX so far; none after a closer; none across a blank line.
    - **mathWiden:** a formula and a `\$`.
    - **mathKey:** display versus inline, and the version.
    - **mathActual:** non-ASCII, and the BOM.
    - **mjClean:**
      - it drops, and lists in lost: script, foreignObject, use, defs, a, on* attributes, a `d` with other letters, an unknown transform, url() and other bad colors;
      - it keeps the whitelist (rotate included);
      - it ignores the ignorable names without listing them;
      - it enforces the depth, node and number limits.
    - **svgPathOps:** T after Q, a T chain, T after L, relative t, S after Q, S after C, the matrix with a flip.
- [x] 1b **The browser part:**
  - MathPrefs (with reread), mathFor, MathEdit, and MathJaxLoad (M4: fetch with abort, the blob injection, one copy only, the 20 s, the 30 s window with its timer, the one toast).
  - MathCache (M5): the queue with texReset, the 10 s race and the yield; mjTree with the CSS and color steps; entries and their ids; error, lost and transient entries; the preview LRU; landing batches; refitMath on 'doc' and 'restore'; get with older versions; load (M18's checks).
  - The Backup.applyPrefs wrapper.
  - page.py's `__fM` line exposing them, with the pure functions, placed after v1.7.2's line.
  - tests/browser/mkmathfix.mjs and tests/math-fixtures.json (M20), for these formulas:
    - x^2;
    - \frac{a}{b};
    - \sqrt{x^2+1};
    - \left(\frac{a}{b}\right);
    - the braced matrix (`\left\{ \begin{matrix} a & b \\ c & d \\ e & f \end{matrix} \right.`);
    - \underbrace{a+b+c}_{n};
    - \cancel{x};
    - \cancelto{0}{x} (rotate);
    - \boxed{x};
    - \enclose{circle}{x};
    - \enclose{roundedbox}{x};
    - \enclose{longdiv}{x};
    - \bbox[2px,border:1px solid red]{x};
    - \color{red}{x}+\color{#00f}{y};
    - \text{é};
    - \xrightarrow{abc};
    - `\begin{array}{|c|c|}\hline a&b\\\hline\end{array}`;
    - `\begin{array}{c:c}a&b\end{array}`;
    - \celsius;
    - \frac{ (an error);
    - display \sum_{i=1}^n i;
    - display `x=1 \tag{1}` (no viewBox: an error entry).
  - **Unit rows on the fixtures:**
    - mjClean of every raw tree loses nothing that isn't ignorable, except \frac{ (merror) and the \tag one (no viewBox), which become error entries;
    - the array rules carry their resolved stroke-width and fill none.

Group 2, layout and screen:
- [x] 2a **mathLayout and text.js** (M6, M11): mathLayout (pure); then in text.js, layoutText's branch, mathLayoutOf with its stamps, baselineOf, BaseFix.want, caretAt and textQuads; build_harness's stubs (M6). Unit rows, with a stub cache:
  - a math text whose paragraphs have no formula lays out exactly like the old path (lines, starts, widths, H);
  - a formula is one unit and keeps its punctuation;
  - an over-wide formula overflows and widens an auto box;
  - display lines: their own line, centered in every state, with forced breaks and the spaces after them, and no empty line at a paragraph's start or end;
  - ex, eb, y, hs and H with a tall and a deep formula;
  - 'wait', 'err' and 'off' laid out as their shown string, a newline inside shown as a space;
  - a non-finite metric becomes 'err';
  - `\$`: its width is '$', and the caret goes only to its ends;
  - caretAt and textQuads after a formula and inside one;
  - baselineOf per line;
  - BaseFix.want's value unchanged for plain text;
  - the layout key changes when a formula's stamp changes, and not when another formula lands.
- [x] 2b **The screen and the controls:** the paint wrapper (M7, CSS), landing and refitMath, editing (M8), Settings (M2), the mkText wrapper (M1), the panel switch (M10) and the picture note. Browser rows in part 1, a "Math on screen" section with `mx`-prefixed names, inside `if(MJNET)`:
  - **Loading only when needed:** "$5 and $10" typed with the keyboard into a new text box, and plain text, make no request for tex-svg-full.js, and the first formula makes exactly one.
  - **Size and baseline at three zooms** (fit, 100% and 200%):
    - the svg's box is w·size·z by (a+d)·size·z within 0.6 px;
    - its bottom is at the line's baseline + d·size·z within 0.6 px, with the baseline from a pin in the same line;
    - after a corner resize and a size change in the panel, the box is w·size·z again (the paint key).
  - **A text run between two formulas:** it ends at its start plus Measure.w of the whole run, within 0.5 px.
  - **A formula resolving after the first layout:** the script is delayed by a route; then set `App.dirty=false` and record `History.undo.length` and `Lib.ver` before releasing it. The formula shows muted, then typeset; the box refits; the undo length, `App.dirty` and `Lib.ver` (autosave off) are unchanged.
  - **Errors:** `$x^$` and `$\left( x$` are red with MathJax's message as their title ("Extra \left or missing \right" for the second). `$\href{x}{y}$` and `$\def\R{1}\R$` are errors.
  - **Editing:**
    - a double-click shows the source, and the box fits the source;
    - typing `$x^2$` into a new text box keeps the source layout while typing (no span.mx in the object, and the textarea as wide as the source);
    - Escape renders it;
    - an unchanged edit leaves no undo step, x, y, w and h exactly as before, and the object holding a span.mx svg again with no `$` source in any .ln;
    - a changed edit keeps the box's alignment edge, checked on a left-aligned, a centered and a right-aligned auto box.
  - **The switches with undo:**
    - the panel switch off and on, with undo;
    - "Typeset math" off shows the source everywhere, and back;
    - with two documents open, math off, then switching to the other document: its boxes fit;
    - "Typeset $…$ in new text" off means new text has no o.math.
  - **Display math:** `a $$\sum_i x_i$$ b` gives three lines with the middle one centered, in an auto box and in a wrapped one.
  - **Rotation and opacity on screen**, and a text box with a formula (its border and background unchanged).
  - **A tall formula in a wrapped box:** each painted line's `(top − --bl)/z` equals y[i] within 0.1 px, and the textarea matches the source layout while editing.
  - **Find in a text object and a text box after a formula:** the highlight's left edge is at the text's drawn x within 1 px, and a hit inside the TeX highlights the whole formula.
  - **A click on a line with a formula:** past the formula, the caret goes after `$…$`; on the formula, to its nearer end.
  - **`\$`** shows as `$` and opens nothing.
  - **Forced dark,** in the emulated section, against the DOM:
    - a formula with a `\color{red}` part is added before FD turns on;
    - after the section's FD.on, FDX.all() and objsChanged, `.tx` has fdx, the red element's fill is fdInv('#ff0000'), and the currentColor elements are untouched;
    - with FD off, the fill is red again.

    Whether real Chromium forced dark recolors inline SVG under `.fdx` can't be seen in this build. It goes on the user's checkpoint list (Opera's Force dark).
  - **Screenshots** (SHOT), at 1500 and 2560 wide, in light and dark:
    - the Settings dialog after its fade-in, scrolled to Math;
    - the inspector with the Math row;
    - a page with an inline formula, a display formula, an error and a waiting formula.

Group 3, saving:
- [x] 3a **mathOps** (pure, M13). Unit rows on mjClean(raw).t of the fixtures:
  - no NaN;
  - `box` near the viewBox times k at (x,y);
  - a clip for each nested svg;
  - \cancel's line stroked with its width;
  - \cancelto's rotate;
  - the array's rules with their width and `d` for the dashed one;
  - \boxed's rect;
  - the ellipse through arcs;
  - the named color as RGB;
  - a transparent color is not painted;
  - \text{é} as one texts item, with its size and place;
  - an unknown element gives bad.
- [x] 3b **The writer:** textBody's math lines (M12), formulas after ET, the span with the run, paths and texts (M14), picGroupWanted with the widened BBox (M15), the build wrapper with the open editor and the waits (M16), the appearance's BBox and Rect, notes and their callers, and the cut widening (M11). Also check_pdf.py:
  - **a new query `inkb`** (not `ink`, which exists for Chrome ink): per box `[page,x0,y0,x1,y1]` in points, the ink's left, right, top and bottom and its pixel count per pt². pdfium renders at the screenshot's own scale, as inkx and cmp do, or the query takes `{png,scale,origin}` for a clipped screenshot. Add it to facts()'s fallback object and to testing.md.
  - **the full decoded body of every form XObject** (transparency groups included), by a new query or a `full` flag on `grp`. `grp` cuts bodies at 300 characters.

  Browser rows in part 2, a "Math in saved files" section inside `if(MJNET)`:
  - **Valid content streams:** pikepdf opens the file and pdfium renders the page. No path operator or Do sits between BT and ET, checked in the page streams, the group forms' full bodies and the text boxes' `ap` streams.
  - **Formulas in pdfium close to MathJax's drawing:** `inkb` on x^2, \frac{a}{b} and the braced matrix, file against screen at the same scale (a screenshot with a viewport big enough for the page, or a clip with its origin). The bounds are within 0.75 pt on every edge, and the ink per pt² within 15%.
  - **Overlap under opacity:** the braced matrix (or \underbrace) at opacity 0.5. The group is present (`grp`), and its darkest pixel in the formula's box (`px`) is at single-layer level, about 120 or more for black. With `picGroupOff(true)` the same row gets about 64.
  - **The TeX found:** by PDF.js (Folio's text export, in both modes) and by pdfium (`text`), exactly once.
  - **Raw /Contents** for a text box (`annx`).
  - **\text{é}:** the content stream (`cs`, or the group body) has a Tj with é's WinAnsi code (\351) in a BT with a standard font that isn't the 3 Tr run, and there is ink in its box.
  - **Overflow:** an over-wide formula in a narrow text box, and one at opacity 0.5. Its ink outside the box is in the file (`inkb`).
  - **Save waits:** delay the MathJax route by about 1.5 s, add `$x^2$` and save at once. The formula is drawn (ActualText present, no note in the toast), and the stored box fits the typeset layout.
  - **Saving with the editor open:** Ctrl+E while a formula is being edited saves it typeset.
  - **Cut widening:** Find "^2" inside `$x^2$`, mark the hit, apply and save. The whole formula is gone (no TeX in pdfium's text, no ink in its box), and the neighboring words stay.
  - **Math off:** with "Typeset math" off, the saved file has `$x^2$` as text and no math note.
  - **The fallback:** with MathJax blocked and nothing kept, the formula is saved as typed (pdfium's text has `$x^2$`), with the note in the toast.

Group 4, the preview, offline, the rest:
- [x] 4a **The preview** (M9). Rows:
  - it shows with the caret inside a formula, and after an unclosed opener with TeX in it;
  - typing "$5 and $10" shows none and makes no request;
  - it shows the error message;
  - it hides outside a formula;
  - it never overlaps the bar or the edited text, with a text near the top of the visible desk (bar below) and one near the bottom;
  - it is gone after Escape, with no listener left.

  Screenshots at 1500 and 2560 wide, light and dark.
- [x] 4b **Kept for offline use and loading failures** (M18, M4). Rows in part 3, beside the Stage 7 library and backup sections, inside `if(MJNET)`. Each offline row keeps the document (Lib saved), sets the abort route, reloads in the same context (a new page has an empty IndexedDB), and opens it with Lib.open:
  - a kept document reopened with MathJax blocked shows its formulas (svg) and saves them (pdfium's text and ink);
  - after that reload there is no request for tex-svg-full.js;
  - a page copied into another document keeps its formula after a reload with MathJax blocked;
  - a backup's state.json (read from the zip with Python, as bkchk.py does) carries state.math;
  - a crafted state.math written into IndexedDB (script, foreignObject, use with an href, 1e308, deep nesting): the document opens, nothing outside the whitelist is in the DOM, and no request is made;
  - an entry landing for a kept document with autosave on schedules a library save without App.dirty; with autosave off, the chip stays "Saved";
  - with tex-svg-full.js aborted, a new formula goes from muted to `span.mx-off` with the title "Math couldn’t be loaded", the toast shows once, and the formula is laid out again after the 30 s window (a stub or shortened timer is fine);
  - **reports:** after the error formulas and an offline load, FbErr.list has no entry holding TeX.
- [x] 4c **The rest:**
  - the feedback.js row (mode 3; M20): a formula renders, and the headers are as server/feedback.js sends them;
  - the tour step (M21), its unit row and the Edit page's footer row;
  - the docs:
    - decisions.md: Claude's choices in v1.9.0, among them the alignment edge kept when a box refits, one group per object, and the tour step on the Edit page;
    - status.md: a math row and the known limits (no definitions, links or interactive commands; `\tag` and `\eqref` can't be drawn; Find searches the source; a formula never breaks across lines; MathJax needs the CDN the first time a formula is typeset; partial alpha is opaque in the file; PDF.js extracts `\text` characters twice);
    - files.md, model.md (`o.math`, `state.math`, MathCache), extending.md (the new hooks and Prefs keys), notes/text-and-fonts.md and notes/pdf-output.md (the formulas);
    - hosting.md: MathJax's addresses, fetch with a blob: script (a future CSP needs connect-src for the two CDNs and script-src blob:), up to 40 s on a hung network, and the offline cache;
    - testing.md: the network gate and FOLIO_OFFLINE, the fixtures, `inkb`, the form bodies, FOLIO_TIMEOUT 3000 and the times;
    - README.md: the bullet moves into "What it does".

Wrap-up:
- [x] The full suites in both modes (unit, server, browser in mode 3 and mode 5, FOLIO_TIMEOUT 3000), with no math row skipped. Record the counts and the times in Done, then the Next step for the main session's review.

## Done

- **1a (6b06ab7):** src/math.js (end of ORDER; files.md row): pure block Math (MJ_V, mathKey, mathActualHex/mathActual, mathSegs, mathOpenAt, mathWiden, mjClean and its helpers). svgPathOps: T, S/T reflect only after their own family, implicit repeats, fifth parameter M (matrix), files.md's stale note gone (S-measure-27). Unit rows: tokenizer, mathOpenAt, mathWiden, key, ActualText, mjClean, svgPathOps (6 rows fail against the old svgPathOps).
- **1b:** MathPrefs, MathEdit, mathFor, refitMath (+ bus doc/restore/reset), Backup.applyPrefs wrapper, MATHJAX_URLS, MathJaxLoad, mjRules/mjPaint/mjTree, MathCache (need/pump/make/put/land/drop/refitMissing/load/get). page.py `__fM` line. tests/browser/mkmathfix.mjs and tests/math-fixtures.json (22 formulas; unit rows read them through FOLIO_MATHFIX). smoke.js: MJNET gate + its row above @@part-head-end; section "Math foundations" (mx names) just before Saving PDFs.
- **Step 1 check:** mutations proved the unit rows (old svgPathOps, mathOpenAt without the `$$` skip, no digit rule, script allowed, mathKey without display fail) and browser part 1 (shared load promise, preview LRU of 41) can fail. It found two gaps: no row pinned mathOpenAt's `$$x` rule, and a backslash before a newline hid a blank line from mathScan (so `$a\\\n\nb$` stayed a formula). Fixed in mathScan with two unit rows (unit 917 passed, 0 failed; both rows fail on the old code).
- **2a:** `mathLayout(o,segs,maxW,M)` in math.js's pure block (units: tokens, `\$`, formula; chunks glue a formula to its punctuation; a chunk wider than an empty line is split atom by atom, text by clusters, formulas overflow; display chunk = formula plus the spaces after it, flushed before and after). Returned segs carry `src` (the span with its delimiters), `tex`, `disp`, `st`, `e`; `s` only for formulas that aren't 'ok'. text.js: `layoutText`'s first line, `mathLayoutOf` (stamps: entry id, 'w' (calls MathCache.need on every call, so a retry after the 30 s window works), 'f'; `L.m=++mathLayoutSeq`), `baselineOf`, `BaseFix.want`, `caretAt`, `textQuads`. build_harness stubs (`let mathFor`, MathCache with table/needed, MathJaxLoad.off, MathEdit); about 20 unit rows after the math fixtures rows.
- **2a check:** a long word was broken one cluster too late (mathLayout's breaker tested the piece before adding the cluster, so lines overflowed by a cluster); fixed to test piece+cluster as breakLong does, with 2 new unit rows (unit 941 passed); they failed before the fix.
- **2b:** math.js's second half: the mkText wrapper (`o.math` while `MathPrefs.newOn`), Settings › Math (`Settings.more.unshift`), `mathSvg(e,fdx)` (createElementNS of the cleaned tree only; explicit fills and strokes through fdInv under `.fdx`), `mathBuild` (a `.ln` per layout line with `ex`/`eb` as padding, `span.mx` zero-height boxes with an absolutely placed svg, `mx-wait`/`mx-err`/`mx-off` spans), the outermost paint wrapper (key `tx._k|L.m|fdx`; forces text.js's plain rebuild when the element holds math DOM but the layout isn't a math one), `TextEdit.start` (MathEdit.src, refit to the source only when mathFor held) and `TextEdit.done` wrappers, the text panel's Math row (`button.ib.sm.mx-sw`, label "Typeset $…$ as math", aria-pressed) and the picture note from shown text only. CSS in head.html. Browser: section "Math on screen" (33 rows, all `mx`-prefixed) just before Saving PDFs, inside `if(MJNET)`. Mutations (each fails the rows meant for it): no `L.m` in the paint key, no `ex` padding, `Settings.more.push`, the switch not disabled while editing, no geometry restore in done (rotated boxes of every alignment). Screenshots (SHOTS=1; SHOTS_DIR): math-settings-1400, math-page-1400, math-page-2560 (+ -dark), math-inspector-1500, math-inspector-2560-dark, math-waiting-1400.
- **3a:** `mathOps(tree,k,x,y,col)` and `mjMatrix` in math.js's pure block (after mjClean). Returns `{ops,texts,box,bad}`; `ops` is wrapped in `q…Q` by mathOps itself (empty string when nothing is drawn, e.g. text-only formulas such as \text{é}); colors, widths, caps and dashes are written only when they change, and restored after each nested svg's `q…Q` clip (`W n`). Fill `f`, stroke `S`, both `B`; glyph paths are `B` with width 3·k. `texts` items `{s,x,y,fs,bold,italic,fam,fill}` in frame units; text bounds in `box` are estimated (0.5 em per character). Bad input (unknown tag, bad transform, NaN, non-svg root) gives `{ops:'',texts:[],box:null,bad:true}`. 20 unit rows on the fixtures (unit 962 passed); a mutation (rotate sign, f*) fails four of them.

- **3b:** the writer (WIP from an implementer stopped by a usage limit, then verified and finished): textBody's math lines (`put` per segment at `x0+seg.x`, formulas after ET), `PageOps.mathDraw` (ActualText span, the 3 Tr run in q…Q with the OCR font, paths, texts; no span or run in an appearance stream, `g.ap`), `mathText`, `picGroupWanted` wrapper (one group per object with an ok formula under opacity or a blend), picWrap/picGroup with `mb` (BBox widened), `mathRect` for the text box's Rect, `mathBeforeBuild` (closes an open editor, waits for formulas, fitTexts), notes (`math` key, noteBits, export.js and print.js callers), the cut widening in streams.js. check_pdf.py: `inkb` and `grp:'full'` (testing.md). Fixes found by the new rows: the fallback counted `this.notes` (undefined on PageOps; now `this.w.notes`); MathJax's 3-unit outline on filled glyphs is left out of the file (pdfium draws a thin stroke a whole pixel wide, so the ink was 30% heavier than the screen's; with fill only it is within 15%). Browser: section "Math in saved files" (19 rows, `mxw`/`mxi`/`mxo`/`mxv`/`mxd`/`mxe`/`mxk`/`mxf`/`mxg` names) just before the OCR section, inside `if(MJNET)`; mutations (no picGroupWanted wrapper, no build wrapper, no cut widening, no BBox widening) fail six of its rows. Unit 962 passed; browser part 2 768 passed in mode 3 (720 s) and 768 in mode 5 (713 s), run side by side, no math row skipped.

- **4a:** `MathPrev` in math.js (at/listen/unlisten/draw) and the `TextEdit.draw` wrapper: the caret inside a formula, or after an opener whose TeX has no leading digit and holds one of `\ ^ _ { }`; a `div.mx-prev` in Overlay.outl placed from the bar's real top and height (below the bar when the bar is below the box, else 6 px under the box; above the box, or above an upper bar, when no room); listeners (keyup, pointerup on the textarea, selectionchange on document, debounced 80 ms) added in the TextEdit.start wrapper and removed in done, reset and restore (which also remove the element). The drawing is max(14, size*z) px per em, width capped at 90% of the desk (a px max-width: `#selo` is 0 wide, so percent widths collapse). CSS `.mx-prev*` in head.html. Section "Math preview" (12 rows, `mxp` names) just before Saving PDFs, inside `if(MJNET)`; page.py exposes MathPrev. Screenshots: math-preview-1500, -1500-dark, -2560, -2560-dark.

- **4b:** `Lib.pack` wrapper in math.js (state.math from `MathCache.kept()`, size counted; only when a document has formulas; also used by Docs.saveParked, Lib.dup and, through the stored state, Lib.copy and backups), `Lib.open` reads them through `MathCache.load` (one line in library.js), `load` remembers an older entry's tree version (`ent.v`) so `kept` writes it back under its own key; `MathCache.land` bumps `Lib.ver` and calls `Lib.schedule()` when autosave is on, the document is kept and one of its objects uses a landed non-transient key. Section "Math kept for offline use and loading failures" (16 rows, `mxn` names, in `if(MJNET)`) just before Stage 7 part 2a. Mutations (no Lib.open load, no landing hook, load accepting what mjClean lost) each fail the rows meant for them. Offline open of a document with a TeX error saves that one formula as typed (the note says so), as designed.

- **4c:** tour step on the Edit page after the paste step (unit row; browser row in part 3 next to the tour rows: the step's text, its order, and the practice area ending above the footer); the feedback.js row (part 3, just before the feedback section, mode 3 only, `mxs` names: spawns server/feedback.js with SITE_DIR=process.argv[2], a formula typesets, nosniff, X-Frame-Options DENY, frame-ancestors, no script-src; the process is killed and awaited; mode 5 names it on the skipped line); docs (decisions Claude's choices, status row and limits, files, model, extending, hosting, text-and-fonts, pdf-output, testing, README); run.mjs's default FOLIO_TIMEOUT 3000. Unit 963 passed; part 3 273 passed in mode 3 (436 s) and 272 in mode 5 (412 s, feedback row skipped by design).

- **Wrap-up (final suites):** unit 963 passed; server 64 passed; browser mode 3 1674 passed, 0 failed (1709 s, none skipped); mode 5 1673 passed, 0 failed (1710 s; skipped only the feedback.js row, mode 3 only, by design). known-failures.json stays {}. testing.md counts updated.

## Next step

Release prep (main session). Review round 3 is done (unit 970, server 64, browser mode 3 1688 in 1815 s at d695f10), and its Opus re-review found nothing to fix (two doc nits, applied by the main session).

- **Done (review round 1, suites):** unit 970 passed; server 64 passed; browser mode 3 1684 passed, 0 failed, none skipped, math sections ran (MathJax from the CDN), 1503 s. known-failures.json stays {}. testing.md counts and time updated; docs checked against the round (already matched). Mode 5 runs at the release.

## Review round 1 (the Opus review of ed88e81)

- [x] **Group A: the cache and loading.** R1: loaded entries become per-document stand-ins (`MathCache.ld` by docId; no session-wide `old`), get() looks in map, prev, then the front document's stand-ins; a stand-in is typeset again only when MathJax is ready (need's guard; mathLayoutOf on every call, mathBeforeBuild, MathPrev.draw; queue all on load and on bus 'doc'); kept() writes map entries or the packed document's own stand-ins. Rows (a) another document's stand-in is never used, (b) an older entry is typeset again once MathJax is loaded, (c) the fully-kept row unchanged. R2: startup at least 5 s, off() false once ready(), a late startup is honoured (dead and failAt cleared, refitMissing). Docs.
- [x] **Group B: layout and the file.** R3: `mathLineX(o,L,i,wd)` in the pure block, clamped as Chromium does, used by save.js textBody, caretAt and textQuads; unit and browser rows. R4: an indent before a display formula joins its line with no width (no empty line; L.starts contiguous; centered as without it; nothing drawn); trailing side checked; rows. R5: the done wrapper's unchanged branch sets S.orig after paintObj; row. R6: each typeset formula is written where it falls (ET, mathDraw, BT, fill, st.cur=null); pdfium and PDF.js reading-order rows.
- [x] **Group C: tests and docs.** R7 testing.md (3000 s; times), R8 hosting.md timing, R9 screenshots (Settings › Math at 1500 light and 2560 dark; the other 2b shots at both widths and themes), R10 the two missing plan rows (Find in a text box after a formula; the tall box's textarea), R11 nits (a) to (g).
- [x] **Suites:** unit, server, and the full browser suite in mode 3 (FOLIO_TIMEOUT 3000); counts and times in testing.md and Done. Mode 5 runs at the release.

- Done (review round 1, group A): R1 per-document stand-ins (MathCache.ld, forget on close, restand on MathJax ready and bus doc), R2 startup >=5 s, off() false once ready, late startup honoured (read only). Rows in the kept-for-offline section fail on the old src (crash on missing MathCache.ld). Unit green, browser part 3: 276 passed.
- Done (review round 1, group B): R3 `mathLineX` (pure) used by textBody, caretAt, textQuads (an over-wide line starts at the padding); R4 an indent before a display formula joins its line with no width; R5 done wrapper sets S.orig after the refit; R6 each typeset formula is written where it falls (ET, mathDraw, BT, fill, st.cur=null). Unit 970 passed; 3 unit rows + 4 browser rows in part 2 (math in saved files), all failing on the old src; part 2 772 passed, part 3 276 passed (mode 3).
- Done (review round 1, group C): R7 testing.md 3000 s and measured times (parts 446/745/436 s; unit 970, browser 639+773+273); R8 hosting.md and math.js comment; R9 SHOTS for Settings > Math (1500 light, 2560 dark), waiting/page/inspector at 1500 and 2560 light and dark (scratch folder %TEMP%/feat-math-shots); R10 Find after a formula in a padded/bg/bordered box and a comment box, the tall box's textarea; R11 a-g (g: stale stored box before save, fails with the writer's fitText removed). Next: suites summary / release.

## Review round 2 (the Opus re-review of round 1, 712d300..740db0f)

- [x] **Group A: the cache.** R12: restand() returns unless math is on and MathJax is ready, and queues only formulas that show a stand-in (no get() promotion); a row with math off on a fresh page (no tex-svg-full.js request, no toast). R13: get() never lets a transient `{err,tr}` map entry hide a stand-in; a row (the stand-in is drawn and saved). R14: row (b) rewritten on a fresh page (stand-in drawn without MathJax; MathJax loads for another formula; F refit to MathJax's width; kept() holds only the current key; fails with restand() removed from the load's then) and a row for the bus 'doc' trigger. R15: mathBeforeBuild's lim counts the 5 s startup minimum per address.
- [x] **Group B: tests and docs.** R16: a real contiguity row for L.starts (shown failing with emit's `a=at[k0].a`). R17: R11(c)'s row counts a miss and a hit (LayoutCache.clear() first). R18: the Find rows' boxes no longer hang off the page; screenshots re-taken and looked at. R19: testing.md's mode-3 and mode-5 times agree. R20: the MathJaxLoad comment and hosting.md say 45 s and the late startup right. R21: decisions.md line 9, a "Kept formulas" bullet in text-and-fonts.md, status.md's copied-pages gap.
- [x] **Suites:** unit, server, and the full browser suite in mode 3 (FOLIO_TIMEOUT 3000); counts and times in testing.md and Done. Mode 5 runs at the release.
- Done (review round 2, group A): R12 restand() returns unless math is on and MathJax ready, queues only stand-in formulas (no get() promotion); R13 get() lets a transient entry never hide a stand-in; R14 row (b) rewritten on a fresh page plus a doc-event row; R15 lim counts the 5 s startup minimum per address. Part 3: 279 passed; on the old math.js the R12 and R13 rows fail; with restand() removed from the load's then, the R14 row fails. Not provable: the bus 'doc' restand() call is redundant when MathJax is ready, because refitMath() (the doc handler's first call) refits every math object and mathLayoutOf queues stand-ins itself; the row passes without the call. The call is kept (cheap, per the decision), the row guards the behavior. Next: group B.
- Done (review round 2, group B): R16 `cov(L,t)` is a real contiguity check (fails with emit's starts set to `at[k0].a`: 3 rows fail); R17 LayoutCache.clear() before the two counted calls (miss, then hit; fails with need skipped on a later call); R18 the Find rows' boxes at x:400 (on the page; screenshots in %TEMP%/feat-math-shots2, math-page-1500.png looked at); R19 testing.md times; R20 the MathJaxLoad comment, hosting.md, status.md (45 s); R21 decisions.md, a Kept formulas bullet in text-and-fonts.md, status.md's copied-pages gap. Unit 970 passed, browser part 1 639 passed. Next: the suites.
- Done (review round 2, suites at a6c0fd8): unit 970 passed, 0 failed; server 64 passed, 0 failed; browser mode 3 1687 passed, 0 failed in 1545 s (no math section skipped; MathJax loaded from the CDN); known-failures {}. testing.md updated. Next step: Opus re-review of the fix round (main session).

## Review round 3 (the Opus re-review of round 2, 42fca99..4b9bd81)

The re-review found three should-fixes (R22, R24, R25) and three nits fixed here (R23, R26, R27). The findings and the main session's decisions are in C:/Users/peter/.claude/projects/C--Users-peter-Documents-Folio/6bc8992d-a211-49a9-88c8-89974d548b6c/helpers/rv190_r3_fixes.md (the review itself: C:/Users/peter/.claude/projects/C--Users-peter-Documents-Folio/6bc8992d-a211-49a9-88c8-89974d548b6c/helpers/v190_r2_review.json).

- [x] **Group A: the cache.** R22: get() lets a transient `{err,tr}` prev entry win only when there is no stand-in, restand() retries a formula whose prev entry is transient; a row next to R13's (synchronous get() checks, restand() queues it, the box draws an svg, the saved file draws it; fails on 4b9bd81). R23: R14's row (b) checks the stand-in was drawn at its width before MathJax lands (svw0>0, 9 em at size 30, w0 at least 270; fails when the stand-in isn't painted).
- [x] **Group B: docs and a test layout.** R24: text-and-fonts.md's need() sentence, no review-round tags in docs or src comments, R22 in the bullet. R25: model.md:76 (transient entries never hide a stand-in; restand() only while math is on; kept() skips transient entries). R26: testing.md's times agree. R27: the picture-note objects no longer overlap; screenshots re-taken and looked at.
- [x] **Suites:** unit, server, and the full browser suite in mode 3 (FOLIO_TIMEOUT 3000); counts and times in testing.md and Done. Mode 5 runs at the release.

## Gotchas

- **3b, for 4c's decisions.md (Claude's choices):** the hairline outline (stroke 3 on every glyph) is not written, so glyphs are `f`; a filled shape with a wider stroke is still `B`. One transparency group per object (M15) was built as planned. The `mathDraw` span holds the run, paths and texts; a text box's appearance stream gets paths and texts only.
- **3b: the Rect widening** (`mathRect`) and `mathBoxUnion` are in math.js outside the pure block (not unit-tested); the smoke row "a text box whose formula is wider than the box" covers the Rect.
- **3b: part 2 is run with `FOLIO_PART=2`** in both modes; Out.save with `Save.file` stubbed is how the rows read a saved file (`mxwSave`), `Out.build` for the others.

- **2b: text.js's paint calls `fitText(o)` on every paint,** so a stored box that isn't what a fit gives is reset at the next paint (a hand-set taller h is gone after any repaint). The done wrapper's restore of x, y, w, h therefore only guards against rounding left by the two fits (source layout, then the typeset one); the smoke row uses rotated boxes of every alignment for that.
- **2b: `Settings.open()` returns the dialog's promise,** so a smoke evaluate must not return it (`{__f.Settings.open();}`), or the page call never ends and the run stalls until FOLIO_TIMEOUT.
- **2b: SHOTS_DIR defaults to the main checkout's tests/.cache/shots** (commonRoot): set `SHOTS_DIR` to a scratch folder when a lane must not write there.
- **2b: a quick loop for the section:** generate a scratch smoke (head up to @@part-head-end, the section, the tail from the no-page-errors check) into tests/browser/smoke-mx-scratch.js (untracked, never commit) and run it with `SMOKE=smoke-mx-scratch.js node browser/run.mjs` (40 s).
- **2b, for 4c's decisions.md:** Claude's choices: the panel switch is a text button "Typeset $…$ as math" (aria-pressed) in an op-row labelled Math; the object's whole box follows the typeset layout on every paint (text.js's own fitText).

- **2a: `mathLayout` returns `m`-less layouts;** `L.m` is set by text.js's `mathLayoutOf` (`mathLayoutSeq`). A formula seg has `src` = the whole span with its delimiters (for mathActual), `tex`, `disp`, `st` ('ok'|'err'|'wait'|'off'), `e`; `s` exists only when it isn't 'ok'.
- **2a: a chunk wider than an empty line** is split atom by atom (so a break between a word and a formula may then appear); text atoms break by clusters, formulas overflow.
- **2a: `mathLayoutOf` calls `MathCache.need` on every call for a 'w' stamp** (also on a layout cache hit), so the retry after the 30 s window runs.

- **mjClean drops the `title` tag silently** (M13 lists it as kept, M5 as ignorable): error messages live in err entries, so the tree never needs it. mathOps needs no title case.
- **mjClean loses nothing for the \frac{ and \tag fixtures:** the error entries come from MathCache.make (the merror node in the DOM, a root without a viewBox), not from mjClean. The unit rows say so.
- **MathJax's stylesheet rules resolved in mjTree** (read with `MathJax.svgStylesheet()`, matched with `el.matches` on the detached tree; CSS beats presentation attributes, as in a browser): `g[data-mml-node=mtable] > line[data-line]` and `> rect[data-frame]` (stroke-width 70, fill none), `.mjx-dashed` (stroke-dasharray 140), `.mjx-dotted` (stroke-linecap round, dasharray 0,140), and `mjx-container[jax=SVG] path[data-c]` (stroke-width 3: **every glyph path is filled and stroked with width 3**, so the writer's glyph paths are `B`; the plan didn't list this one). Not resolved, because they never reach a kept tree: merror and `svg a` rules (errors and anchors are entries of their own).
- **mjClean: rotate with two numbers is refused** (SVG's rotate takes one or three); `data-variant` is the one data-* kept (on text).

- Use `python`, not `python3`.
- Full browser runs take about 25 min in mode 3 and 35 min in mode 5: FOLIO_TIMEOUT=3000 until run.mjs's default is raised (M20). Run them in the background, and use FOLIO_PART=1|2|3 for loops.
- Run `node --check tests/browser/smoke.js` after every smoke edit. Give section variables an `mx` prefix: names are shared across the file.
- `window.MathJax` is the config object until the script runs; test `MathJax.tex2svgPromise`. Never let a second copy of MathJax run (M4).
- `nf` rounds to 4 decimals, so never put k=size/1000 into a cm: transform points in JS (M13).
- PDF.js 3.11 blanks a page whose content stream is malformed. Never emit NaN, an odd operand count, or a path or Do inside BT…ET.
- Tr and Tz outlive ET: wrap the invisible run in q…Q (M14).
- The other lane merges first. Expect conflicts on ORDER, page.py, run_unit_tests.py, smoke.js's head and the docs; the main session resolves them.
- No downloads (no npm MathJax). The fixtures come from the CDN through the built page.
- If you look at the page in Claude's in-app browser while its pane is hidden, style changes aren't applied before a read, and BaseFix measures stale layout. Check visuals in headless Playwright.

Done (round 3, group A): R22 get() lets a transient prev entry win only without a stand-in, restand() retries a transient prev entry; new row 'a transient preview failure never hides a stand-in' (mxnRp, part 3): without the fix it fails (get() moved the transient entry into map, inMap true). R23 row (b) now checks svw0>0, w0>=270 and the drawn width = 9*30*px per pt within 1 px (I did not mutate the paint path to see it fail). Part 3 280/0 passed; part 2 and unit green. Next: group B (R24 to R27); text-and-fonts.md's bullet should mention R22 there.

Done (round 3, group B): R24 text-and-fonts.md bullet reworded (need() holds back only a formula with a stand-in; R22 mentioned; no review-round tags in docs or src; smoke.js test comments keep theirs). R25 model.md:76 reworded. R26 testing.md times: 1688 checks, 1856 s at 628cac9 (unit 970, mode 3, other lane running). R27 the second picture-note object moved to y:660; screenshots re-taken with SHOTS=1 (shared cache C:/Users/peter/Documents/Folio/tests/.cache/shots, math-*.png) and math-page-1500 looked at: nothing overlaps. Full browser run 1688 passed, 0 failed. Next: round 3 suites/merge prep by the main session.

Done (round 3, suites at d695f10): unit 970 passed, 0 failed; server 64 passed, 0 failed; browser mode 3 1688 passed, 0 failed in 1815 s (no math section skipped; MathJax loaded from the CDN); known-failures {}. testing.md times set to this run. Next step: Opus re-review of the fix round (main session).
