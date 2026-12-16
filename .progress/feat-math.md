# v1.9.0 Inline LaTeX: `$...$` in text, on screen and in saved files (feat/math)

**Goal:** the user's endpoint for the LaTeX feedback (docs/decisions.md, "Inline LaTeX"). `$...$` inside text objects and text boxes is typeset as math, on screen and in saved files, with no new toolbar button. The roadmap's v1.9.0 section is the plan, and the decisions below make it exact. Size XL: built in steps on this branch, merged once.

**Base:** main at e8c91f1 (v1.7.2 merged).

**Runs beside:**
- v1.7.0 (feat/font-match, in .worktrees/feat-font-match), in review. It will merge into main first.
- Then v1.7.1 and v1.8.x, in that lane.

The main session merges main into this branch before the release.

**Shared files.** The other lane also touches:
- build.sh's ORDER (fontmatch.js);
- text.js: ObjTypes.text.paint's `key` line (v1.7.0 splits it in two), setTextProp, TextEdit.style, and TextEdit.done's unchanged test (it gains `!S.extra&&`);
- tour.js (a step on the Edit page);
- streams.js's keepLine;
- the docs, smoke.js, page.py and run_unit_tests.py.

Put your changes on lines of your own. In text.js, keep paint's key change to one added line after the existing key line, and don't touch TextEdit.done (math.js wraps it).

**Hands off:**
- fontmatch.js;
- fonts.js (the font dialog);
- pdffonts.js;
- keepLine's body in streams.js;
- Find's own code in redact.js. You change textQuads in text.js, which Find uses.

**Plan review:** (filled in after the Opus review)

Follow the decisions exactly. If the code contradicts the note, write it in Gotchas, keep the item open and say so; don't improvise around it.

## Facts measured (MathJax 3.2.2 in headless Chromium; the main session's probes)

- **Addresses:** both return 200 and 2,275,113 bytes, about 546 KB on the wire:
  - `https://cdnjs.cloudflare.com/ajax/libs/mathjax/3.2.2/es5/tex-svg-full.js`;
  - `https://cdn.jsdelivr.net/npm/mathjax@3.2.2/es5/tex-svg-full.js`.
- **Loading:** about 0.1 s from cache. Startup is immediate, and nothing else is fetched (\cancel, \boxed, \mathbb and \ce included). `window.MathJax` is the config object until the script runs. `MathJax.tex2svgPromise` and `MathJax.texReset` exist.
- **Removing packages:** with `tex:{packages:{'[-]':['html','require','noundefined','newcommand','action']}}` MathJax starts with no error. All of these become errors with the message "Undefined control sequence \x":
  - `\href`, `\class`, `\style` and `\cssId`;
  - `\require`;
  - `\def` and `\newcommand`;
  - `\toggle` and `\mathtip`;
  - any undefined macro.

  mathtools (`\coloneqq`), mhchem (`\ce`), color, cancel, enclose, bbox, unicode and verb keep working. With newcommand kept, a `\def` in one formula changes the next one (measured), so it goes. Without removing action, `\mathtip` emits a foreignObject.
- **Elements and attributes:**
  - svg (x, y, width, height, viewBox; nested ones for stretchy pieces, \xrightarrow and \overbrace);
  - g (transform, fill, stroke, stroke-width, style, data-*);
  - path (d, transform);
  - rect (x, y, width, height, rx, fill, stroke-width);
  - line (x1, y1, x2, y2, stroke-width);
  - polygon (points, fill, stroke);
  - ellipse (cx, cy, rx, ry, fill, stroke-width);
  - text (transform, font-size, font-family, data-variant), for `\text{é}`, `\mbox{é}`, `\text{日本}`, emoji and `\unicode`;
  - title.

  No use or defs. Transforms are only `translate(` and `scale(`, including `scale(1,-1)`. Fills: currentColor, names (red, yellow), #hex and none.
- **Path commands:** only M, L, H, V, Q, T and Z, all absolute. T is everywhere: x^2 has 42 of them.
- **Units:** the root svg's viewBox is in 1000 units per em, with the baseline at y=0. width and height are in ex. Folio uses 1000 units = the text's em, the same on screen and in the file, so formulas don't follow the font's x-height.
  - For x^2, viewBox is `0 -833.9 1008.6 844.9`: width 1.0086 em, height above the baseline 0.8339 em, depth 0.011 em.
- **Errors:** a TeX error is a `g[data-mml-node="merror"]` with `data-mjx-error` and `title` set to the message, for example "Missing close brace" or "Extra \left or missing \right". MathJax doesn't throw for these.
- Probe scripts and results are in the main session's helpers (mjprobe*.mjs and .json). Re-measure anything you rely on in the browser suite.

## Decisions (the main session's; Claude's choices go into decisions.md as such)

- **M1 Where math works, and the flag.**
  - **Where:** text objects and text boxes (`type:'text'`, with or without `ann`). Never objects with `o.patch` (Edit text of the PDF's own lines). The header and footer, watermarks, stamps, measurement labels and form fields aren't text objects, so they never get math.
  - **The flag:** `o.math===true` turns math on for an object. math.js wraps `mkText` (`const mk0=mkText;mkText=function(...a){const o=mk0.apply(this,a);if(MathPrefs.newOn) o.math=true;return o;}`), so Add text, Text box, plain-text paste and the Date tool all set it. Only the panel switch (M10) sets it otherwise.
  - Text made before has no `o.math` and never changes by itself.
  - Copies, duplicates, pasting between documents and undo carry the flag (whole-object JSON) with no code.
  - **`mathFor(o)`** (math.js) is the one test everything uses: `o.type==='text'&&o.math===true&&!o.patch&&MathPrefs.on&&o!==MathEdit.src&&typeof o.text==='string'&&o.text.includes('$')`. It doesn't tokenize. A text with only `\$` and no formula takes the math path too, so `\$` shows as `$` (M3).
- **M2 Settings.** math.js pushes a section onto `Settings.more`, so it shows after Documents:
  - title 'Math';
  - `tog('Typeset math', …)`: Prefs key `mathOn`, default true. Off, every formula shows and saves as the source typed, `$` included, on screen and in saved files; objects keep `o.math`.
  - `tog('Typeset $…$ in new text', …)`: Prefs key `mathNew`, default true.
  - `note('With math off, formulas show and save as you typed them. Text made before keeps its own setting: switch it in the text panel.')`.

  `MathPrefs` = `{on, newOn, set(k,v)}`:
  - It reads Prefs once at load (`Prefs.get('mathOn',true)!==false`) and keeps the values in memory, because layoutText reads them on every call.
  - `set` writes Prefs, updates the value and calls `bus.emit('prefs',k)`. For `mathOn` it also calls `refitAll()`; the layout key changes by itself through mathFor.
  - Backups and Delete data already carry every `folio:` key. An absent key means the default.
  - Add both keys to extending.md's Prefs list.
- **M3 Pandoc's rules: `mathSegs(text)`** (pure, memoized for the last 200 texts).
  - **Segments:** it returns segments covering the text in order:
    - `{k:'t',a,b}`, text;
    - `{k:'d',a,b}`, an escaped dollar `\$`, which shows as `$`;
    - `{k:'m',a,b,ta,tb,disp}`, a formula. a..b is the whole span with its delimiters, and the TeX is `text.slice(ta,tb)`.
  - **Rules:**
    - **Escapes:** a `$` after an odd number of backslashes is escaped. Outside a formula it is a `d` segment (backslash and dollar). Inside a formula it is TeX and never closes.
    - **Order:** at each unescaped `$`, try `$$` first, then inline.
    - **Display:** `$$` opens when a later unescaped `$$` closes it. Spaces, tabs and single newlines may separate the delimiters from the TeX, and ta..tb leaves them out. The TeX must not be empty.
    - **Inline:** `$` opens only when the next character is neither a space (space, tab or newline) nor `$`. It closes at the first later unescaped `$` that follows a non-space and isn't followed by a digit. The TeX is not empty. So "$5 and $10" and "$20,000 and $30,000" stay text.
    - **Blank lines:** a blank line (a newline, then only spaces or tabs, then a newline) cancels an opening of either kind.
    - **Single newlines** may be inside a formula: TeX reads them as spaces. The formula stays one box on one line (M6).
    - **Fallbacks:** a `$` that can't open is text. A `$$` that can't open display leaves its first `$` as text, and scanning goes on at the second `$` (`$$x$` is a `$` and the formula x).
  - **`mathOpenAt(text,caret)`** (pure, for the preview) applies when the caret isn't inside a formula. If an unescaped `$` before the caret, with no blank line between them, could open (by the rules above) and has no closer before the caret, it returns `{a,ta,tb:caret,disp}`.
  - **`mathWiden(text,R)`** (pure) widens each `[a,b)` range that touches a formula span to the whole span (M11).
- **M4 Loading MathJax** (`MathJaxLoad`, math.js).
  - **Addresses:** `MATHJAX_URLS` holds the two addresses in Facts, cdnjs first.
  - **Config:** before the first script tag, and once only (not again on a retry), set `window.MathJax={startup:{typeset:false},svg:{fontCache:'none'},options:{enableMenu:false},tex:{packages:{'[-]':['html','require','noundefined','newcommand','action']}}}`.
  - **`MathJaxLoad.get()`** returns a promise of the ready MathJax. Ready means that after `await MathJax.startup.promise`, `typeof MathJax.tex2svgPromise==='function'`; `window.MathJax` itself proves nothing.
    - It copies pdfLib()'s shape (save.js): one shared in-flight promise, cdnjs and then jsDelivr.
    - Each `loadScript` is raced against 20 s. On a timeout or error, remove the tag and try the next address.
    - Total failure resets the promise and sets `failAt=Date.now()`.
  - **Retries:** for 30 s after a failure, `get()` fails at once without adding a tag. After that it tries again on the next call.
  - **Toast:** the first failure in a session shows one: "Math couldn't be loaded. Formulas show as you typed them." It shows again only after a later success.
  - **When it loads:** only through `MathCache.need` (M5). Never at boot, never for text without formulas, and never for a document whose formulas are all kept (M18).
  - Nothing reaches the console or an unhandled rejection (M19).
- **M5 Typesetting and the cache** (`MathCache`, math.js; not on App, not in History snapshots, not in DOC_KEYS).
  - **Key:** `mathKey(tex,disp)` (pure) = `MJ_V+'|'+(disp?'D':'I')+'|'+tex`, with `MJ_V='3.2.2/svg/-html-require-noundefined-newcommand-action/t1'` (t1 is Folio's tree format).
  - **Entries:**
    - `{w,a,d,t}`: w, a (above the baseline) and d (below) in em, from the root viewBox: `w=vb[2]/1000`, `a=-vb[1]/1000`, `d=(vb[3]+vb[1])/1000`; t is the tree.
    - `{err:'message'}`: an merror anywhere gives an error entry with its `data-mjx-error` (else its `title`). A thrown exception gives `{err:'Folio couldn’t typeset this formula.'}`.
  - **The queue:** `need(tex,disp,{preview})` queues a formula that has no entry and isn't queued. The queue typesets one at a time: `MathJax.texReset()`, then `await MathJax.tex2svgPromise(tex,{display:disp})`. texReset keeps `\label` from erroring the second time a formula is typeset, as it is in the preview.
  - **`mjTree(svg)`** (browser part) makes the stored tree `[tag,{attrs},...children]` (a text element's content as its one string child).
    - Numeric attributes become numbers.
    - Colors are normalized through a 2D canvas context: `x.fillStyle='#010203';x.fillStyle=c;`. The result is '#rrggbb' or 'rgba(…)'; it means c was invalid if it still reads '#010203', and then becomes 'currentColor'. 'currentColor' and 'none' stay.
    - Then `mjClean` (M13) applies. If the whitelist removed anything other than `title` and `data-*`/`style`/`role`/`aria-*`/`focusable`/`xmlns` attributes, the entry becomes `{err:'Folio can’t draw part of this formula.'}`, so screen and file agree.
  - **Landing:** every entry that lands bumps `MathCache.ver` and schedules `refitMath()` (debounced 30 ms):
    - for every page with an object for which mathFor holds, it fitTexts those objects and calls `Viewer.refresh(p)`;
    - then `TextEdit.on&&TextEdit.style()` and `Overlay.update()`.

    Landing is not a document change: no History, no markDirty (as for fonts). The library's save is M18's.
  - **Preview entries** (`{preview:true}`) go into an LRU of 40, never into `state.math`. A lookup from the layout promotes one into the main map. The main map is not trimmed during a session.
  - **`get(tex,disp)`** returns the exact entry, else an entry with the same display mode and TeX under an older `MJ_V` loaded from a library state (M18), else null.
- **M6 Layout** (text.js, with the pure part in math.js).
  - **Branch:** `layoutText(o)` begins with `if(mathFor(o)) return mathLayoutOf(o);`. Everything after it (key, cache, old path) is unchanged, so text without formulas lays out exactly as before; the rows that pin today's numbers pass untouched.
  - **`mathLayoutOf(o)`** (text.js, beside layoutText):
    - Its key is the old key plus `'\u0001M'+MathCache.ver`, in the same LayoutCache.
    - It calls the pure `mathLayout(o,segs,maxW,M)` with `M={w:s=>Measure.w(s,o),box:(tex,disp)=>entry or state,am:Measure.am(o)}` and calls `MathCache.need` for missing formulas.
    - A formula's state: 'ok' with its entry; 'err' with an error entry; 'wait' while queued or loading; 'off' when MathJaxLoad is in its failure window and there's no entry.
  - **What `mathLayout` returns:** the old fields (`lines, starts, widths, lh, pad, W, H`) with their old meaning (lines are slices of o.text, `starts[i]` their offsets, widths their visible widths), plus:
    - `m`: the MathCache.ver, which is never 0;
    - per line: `y[i]`, the line box's top from the box's top, padding included; `ex[i]` and `eb[i]`, the extra space above and below the line's normal lh-high box; `hs[i]=ex[i]+lh+eb[i]`; and `al[i]`, 'center' for a display line, else null;
    - `segs[i]`, the line's visible segments in order, with no trailing spaces (as the old code strips them):
      - `{k:'t',a,b,s,x,w}` is text, s the shown string. A `\$` is a segment of its own with s '$'.
      - `{k:'m',a,b,x,w,st,e,src}` is a formula.

      x is measured from the line's start, before the alignment offset, in points.
  - **Breaking:**
    - Paragraphs split at a `\n` outside every formula span.
    - Units: grapheme clusters of text, a `\$`, and a formula, each one unit.
    - Break opportunities are tokens()'s: after a run of spaces or tabs before a non-space, and after a hyphen inside a word. Never inside a formula or a `\$`, so a formula keeps its punctuation.
    - A display formula forces a break before and after it: its own line, even with text on both sides. Spaces right after it belong to its line, as trailing spaces.
    - A unit too wide for an empty line: text is broken by clusters, as breakLong does. A formula or `\$` never breaks: it overflows, and widens W of an auto box.
  - **Widths:** a run of text between formulas is measured whole, with Measure.w of its shown string, so plain stretches measure as before. An 'ok' formula is `e.w*size`. 'wait', 'err' and 'off' are Measure.w of the source, laid out as text.
  - **Heights:**
    - `b0=(lh-(A+D)*size)/2+A*size` (baselineOf's baseline within a line).
    - On a line with 'ok' formulas: `ex=max(0,max(e.a*size)-b0)` and `eb=max(0,max(e.d*size)-(lh-b0))`.
    - `y[0]=pad`, `y[i+1]=y[i]+hs[i]`, `H=y[n-1]+hs[n-1]+pad`, at least one line. W is as before.
  - **`baselineOf(o,i)`:** `L.y?L.y[i]+L.ex[i]+b0:` today's formula. Its callers don't change, and the writer gets per-line baselines for free.
  - **`BaseFix.want`:** `tx._bw=(baselineOf(o,0)-(L.y?L.y[0]+L.ex[0]:L.pad))/o.size`, the baseline within line 0's own box. It equals today's value for plain text.
  - The unit harness extracts text.js's layout region. Give `mathFor` (false unless a row sets it), `MathCache` and `MathEdit` stubs in build_harness.
- **M7 On screen** (ObjTypes.text.paint).
  - **Lines:** for a math layout, each `.ln` gets `padding-top:zpx(ex)` and `padding-bottom:zpx(eb)` when they aren't 0, and `text-align:center` on a display line. Its children come from segs:
    - a text node per 't' segment (through pfShow for an object in a PDF's font, as today);
    - for 'ok', a `span.mx` (`display:inline-block;position:relative;width:zpx(w);height:0;vertical-align:baseline`) holding the svg from `mathSvg(e)`. The svg is placed `position:absolute;left:0;bottom:calc(-1 * zpx(d));width:zpx(w);height:zpx(a+d);overflow:visible`, with w, a and d in points (em·size);
    - 'wait': `span.mx-wait`, the source in the text color at `opacity:.55`;
    - 'err': `span.mx-err`, the source in #d93025, with `title` set to MathJax's message;
    - 'off': `span.mx-off`, the source in the text color, `title` "Math couldn't be loaded".
  - **`mathSvg(e)`** builds the svg from the tree with createElementNS and setAttribute of whitelisted names only (M13), with the root's viewBox.
  - **Key:** paint's `tx._k` key gains `+(L.m?'|M'+L.m:'')`, on its own line after the existing key line.
  - **Color:** MathJax's root g has `fill` and `stroke` currentColor, so formulas take o.color from `.tx`, and explicit colors (`\color`) stay.
    - Under forced dark, when look.js puts `fdx` (the invert filter) on `.tx`, write explicit fills and strokes through fdInv so the filter turns them back; currentColor needs nothing.
    - Check it in the full-flag forced-dark section: the formula's ink is the text color, and a `\color{red}` part stays red. If Chromium recolors the inline svg anyway, handle it as look.js handles highlight SVGs, and write it in Gotchas.
  - **CSS:** `.mx`, `.mx-wait`, `.mx-err` and `.mx-off` in head.html, before `/* @@CSS */`.
- **M8 Editing.**
  - **Source layout:** `MathEdit.src` is the object being edited, and mathFor is false for it, so the textarea, the box and the painted lines match, as for plain text.
  - **Opening:** math.js wraps `TextEdit.start`. After start0, if mathFor held for the object just before it: set `MathEdit.src=o`, call `fitText(o,0,0)` (the top-left stays), paint the object and call `TextEdit.style()`. start0 has already captured S.orig, before the switch.
  - **Closing:** math.js wraps `TextEdit.done`; its wrapper is the outermost, ahead of streams.js's and text.js's. If `S.o===MathEdit.src`:
    - clear `MathEdit.src`;
    - if the text and style are unchanged (`(o.text||'')===S.text0&&styleKey(o)===S.style0`), restore `x,y,w,h` exactly from `JSON.parse(S.orig)`;
    - otherwise call `fitText(o,0,0)`, so the box grows from its top-left.

    Then done0 runs, and its `JSON.stringify(o)===S.orig` test leaves no undo step for an unchanged edit.
  - **Teardown:** text.js's `bus.on('reset')` and `bus.on('restore')` tear the editor down without done, so math.js also clears `MathEdit.src` on both.
  - The textarea and BaseFix stay as they are.
- **M9 The preview.** math.js wraps `TextEdit.draw(v)`.
  - **When:** after draw0, if the object has `o.math`, `MathPrefs.on` holds, and the caret (`selectionEnd`) is strictly inside a formula of `mathSegs(ta.value)` (a<caret<b) or after an unclosed opener (`mathOpenAt`).
  - **Where:** a `div.mx-prev` in `Overlay.outl`, centered 6 px under the editor box's axis-aligned bounds, kept inside the visible desk.
  - **What:**
    - the formula rendered at `max(14,o.size*App.z)` px per em, its width capped at 90% of the desk;
    - "Typesetting…" muted while waiting;
    - the error message in red;
    - "Math couldn't be loaded".
  - **Updates:** it typesets through `need(…,{preview:true})`, and an entry landing calls `Overlay.update()`. The textarea's `input` already updates it. `keyup` and `pointerup` on it, and `selectionchange` while it has the focus, call `Overlay.update()`, debounced 80 ms.
  - **Look:** the app's popover look (var(--panel), border, radius 6, shadow) and `pointer-events:none`. It is gone with the overlay on done, reset and restore.
  - Screenshots at 1500 and 2560 wide, light and dark.
- **M10 The text panel switch.** math.js wraps `ObjTypes.text.panel` and is the outermost wrapper. comments.js returns either the section or a div holding it, so find it with `res.matches?.('.sec')?res:res.querySelector('.sec')`.
  - **When it shows:** `!o.patch` and `mathSegs(o.text)` has a formula, whatever `o.math` is. Then append `h('div','op-row',h('span','lab','Math'),btn)`. btn is an `ib sm` toggle with aria-pressed and the label "Typeset $…$ as math".
  - **A click:**
    - `History.push(o.math?'Show math source':'Typeset math')`;
    - toggle `o.math` (delete it when off);
    - `fitText(o,0,0)`;
    - `objsChanged(p)`;
    - `Inspector.render()`.
  - Locked (`lk`) disables it like the other rows. It doesn't go through setTextProp, which saves TextStyle.
- **M11 Find, the caret and redaction.**
  - **caretAt** on a math layout:
    - The line is the last i with `y[i]<=y`, y measured from the box's top with the padding included.
    - x is taken from the line's alignment offset (al[i], else o.align).
    - The candidates are every cluster boundary inside 't' segments (1:1 with the source), and both ends of a `\$` and of a formula. A click inside a formula goes to its nearer end.
  - **textQuads** on a math layout:
    - x0 and x1 come from segs; a range that starts or ends inside a formula or a `\$` takes the whole unit.
    - `v0=y[i]/H`, `v1=(y[i]+hs[i])/H`.

    Find (v1.7.2) searches o.text as typed, so a hit in a formula's TeX highlights the whole formula, and text after a formula is highlighted where it is drawn.
  - **Redaction:** in streams.js's cut of Find hits in Folio's text, when `mathFor(o)`, widen the ranges with `mathWiden(o.text,R)` before cutSpans and cutRanges. That's one line. A hand-drawn redaction box still deletes the whole object.
- **M12 Saving: the lines.** In `textBody` (save.js), when `L.m`, for line i:
  - **Offset:** `x0` = `(o.w-wd)/2` when `al[i]==='center'`, else o.align's offset as today (center `(o.w-wd)/2`, right `o.w-pad-wd`, else pad), with `wd=L.widths[i]`, the layout's width.
  - **Text:** each 't' segment, and each formula that isn't 'ok' (written as its source; M16), is written at `x0+seg.x` with its shown string, through the existing three paths (the PDF's font or a twin, the standard font, mixed runs).
  - **Formulas:** 'ok' ones are collected as `{x:x0+seg.x,y:baselineOf(o,i),e,src}` and drawn after the object's `ET`, still inside its `q`, so they share the frame, alpha and fill (M13 to M15). Paths and a form's Do never sit inside BT…ET.
  - Lines of a math layout without formulas go through the same segment loop. Objects that aren't math layouts keep their bytes exactly.
- **M13 The converter and the whitelist** (pure, math.js).
  - **`mathOps(tree,k,x,y,col)`** returns `{ops,texts,bad}`.
    - **Base matrix:** `[k,0,0,k,x,y]` with `k=size/1000`. The root svg's user units are viewBox units, with the baseline at y=0 and x from 0 (measured). The frame is y-down like the svg, so there's no flip.
    - **Walk:** a matrix stack, and inherited paint (fill, stroke, stroke-width; at the root, MathJax's own currentColor, currentColor and 0).
      - transform: `translate(x[,y])`, `scale(s[,t])` (negative included) and `matrix(a b c d e f)`, composed in order.
      - Points are transformed in JS and written through nf (4 decimals, in points). There's never a cm, so cmOp's rounding loses nothing.
    - **Shapes:** svgPathOps gains an optional fifth parameter, a matrix `[a,b,c,d,e,f]` applied in its point emitter; k, ox and oy keep working. Every shape becomes an SVG path string drawn through it:
      - rect: `M x y H x+w V y+h H x Z`, or with arcs when rx or ry is given;
      - ellipse and circle: two arcs;
      - line: `M x1 y1 L x2 y2`;
      - polygon and polyline: `M p0 L p1 … (Z)`.
    - **Painting:**
      - A fill other than none gives `f`, never `f*` (MathJax's glyphs rely on non-zero winding).
      - A stroke with a width above 0 gives `S`, with `w` = stroke-width·√|det|. Both give `B`.
      - Each painted element sets its own color: currentColor is col (o.color), anything else goes through rgbOf, pdfFill and pdfStroke.
    - **Nested svg:** inside `q … Q`, first a clip, the rect x, y, width, height (transformed) then `W n`. Then the matrix gains translate(x,y), the scale from viewBox to width and height (preserveAspectRatio as given, default xMidYMid meet) and translate(-vbx,-vby).
    - **`use`:** resolve `href`/`xlink:href` `#id` within the same tree and draw it with translate(x,y). MathJax doesn't produce it with fontCache 'none', but it's cheap.
    - **`a` and `title`:** an `a` draws its children; a `title` draws nothing.
    - **`text`:** becomes an item `{s,x,y,fs,bold,italic,fam,fill}`, with position and size from the matrix. The element's own scale(1,-1) makes it upright in the y-down frame, and `fs` = font-size·|matrix d|. bold and italic come from data-variant, font-weight and font-style.
    - **Bad input:** it never emits NaN or a partial operator. Anything it can't read sets `bad:true`, and the formula falls back (M16).
  - **`mjClean(tree)`** returns `{t,lost}`.
    - **Tags kept:** svg, g, path, rect, line, polyline, polygon, ellipse, circle, text, a, title, use and defs.
    - **Attributes kept:**
      - geometry, per tag;
      - `transform`, `fill`, `stroke` and `stroke-width` on all of them;
      - on svg: `viewBox` and `preserveAspectRatio`;
      - on text: `font-size`, `font-family`, `font-weight`, `font-style`, `data-variant` and its string content;
      - on use: `href` and `xlink:href`, only `#` plus an id.
    - **Values checked:**
      - numbers;
      - `d` against `/^[MLHVCSQTAZmlhvcsqtaz0-9.eE+\-,\s]*$/`;
      - points as numbers;
      - transforms as a list of translate, scale and matrix with numbers;
      - colors as '#hex', 'rgb(a)(numbers)', 'currentColor' or 'none';
      - font-family from serif, sans-serif, monospace, cursive or fantasy (else serif);
      - viewBox as four numbers.
    - **Lost:** anything else is dropped and `lost` lists it.
    - **Where it runs:** on every entry made from MathJax, and again on every entry read from a library state (M18). A shared backup can't put anything else into the page: the svg is built only from what mjClean keeps.
- **M14 ActualText and invisible text.** For each drawn formula in page content, wrap the formula in `/Span <</ActualText <FEFF…>>> BDC … EMC`.
  - **The string:** the formula's source with its delimiters (`$x^2$`, `$$…$$`), from the pure `mathActual(src)` (UTF-16BE hex with the BOM, and the operator string).
  - **Inside the span:** first an invisible run, `BT 3 Tr <font> <size> Tf 1 0 0 -1 x y Tm <tz> Tz <hex> Tj ET`. It uses the OCR font (`this.w.ocrFont()`, codes through ocrHex, squeezed by ocrTz to the formula's width). Then the paths.
  - **Nesting:** all of it sits inside the object's `q`, after its `ET`.
  - **Text boxes:** not inside a text box's appearance stream. PdfWriter.comments sets `g.ap=true` on its PageOps, and mathDraw writes neither part there. The box's /Contents already holds the raw text, and viewers don't extract appearance text. A flat text box (sent behind) is page content and gets both.
  - **Check:** PDF.js 3.11 (mode 3), PDF.js 5 (mode 5) and pdfium must each extract the TeX exactly once (text export and pdfium's text). If one returns it twice, keep the invisible run, drop ActualText, and write it in Gotchas.
- **M15 Opacity.** An object is written as one transparency group when its math layout has an 'ok' formula and it has opacity below 1 or is drawn under a blend (`this._bm`).
  - **How:** math.js wraps `PageOps.prototype.picGroupWanted` to return true then (never when `PicG.off`). picWrap and picGroup are v1.4.1's, already tested in pdfium and PDF.js.
  - **Why the whole object:** the screen composites the object as one group (CSS opacity on the element), so overlapping pieces of a stretchy delimiter don't show darker, and neither does text over its own formulas. The roadmap's one group per formula gives the same result for formulas.
  - A text box's background and border keep their own alpha, so S-alpha-1 stays open.
- **M16 Saving waits, and the fallback.**
  - **Waiting:** math.js wraps `PdfWriter.prototype.build(pages,…)` and is the outermost wrapper. Before build0:
    - for every text object on those pages for which mathFor holds, it needs each formula without an entry and awaits them all (MathJaxLoad.get with its 20 s race, then the queue), with `Busy` showing "Typesetting math…";
    - if any entry landed, it fitTexts those objects, so their stored boxes match what the screen will show.
  - **Fallback:** in textBody a formula that isn't 'ok' when written (no entry, an error, a `bad` conversion, MathJax unreachable) is written as its source text, at its laid-out place, in the object's font and color. It counts `this.notes.math++`: a fifth key in the constructor. The record-only run's `{...this.notes}` copy carries it.
  - **The note:** noteBits adds `${n} formula${n>1?'s were':' was'} saved as typed`. The explicit callers pass `math`: export.js:52 and :79-80, and print.js:76 (a math note beside the chars one).
  - With math off, nothing is a formula and there's no note.
  - A formula's `texts` (M13) are written through mixedRuns as text of that size, color and family (bold and italic as given), in their own `BT … ET`: WinAnsi characters in the standard font, others as picture glyphs.
- **M17 Never written inline.** streams.js's inPlace candidate filter (the `inl` map, about line 692) adds `&&!y.math`. Edit text objects never get `o.math` (M1), so this is a guard.
- **M18 Kept for offline use.**
  - **Storing:** math.js wraps `Lib.pack(id,stored)`. `P.state.math` = `{key:entry}` for every formula in a text object of `App.pages` with `o.math`, whatever MathPrefs.on says, taking main-map or older-version entries, ok and error ones. Add `JSON.stringify(P.state.math).length` to `P.size`. Docs.saveParked, Lib.dup, Lib.copy and backups carry it, because they pack or copy the state whole.
  - **Loading:** in library.js's Lib.open, one line before `History.restore(state.snap)`: `if(typeof MathCache!=='undefined') MathCache.load(state.math);`. load checks each key's format, runs mjClean on each entry, and skips anything wrong.
  - **New entries:** when an entry lands while the open document is kept (`Lib.inLib`) and one of its objects uses it, `Lib.ver++;Lib.schedule()` (debounced 1 s). Not `Lib.changed()`, which stamps the edit time, and not markDirty.
  - **Older entries:** an older-version entry in use is re-typeset under the current `MJ_V` only when MathJax is already loaded for something else. MathJax is never loaded just for that.
- **M19 Reports.** Nothing from a formula enters a feedback report: no console.error carrying TeX and no unhandled rejection. The loader and the queue catch everything. MathJax's messages appear only in tooltips and the preview.
- **M20 Tests and the network.**
  - **Real MathJax:** browser rows use the real MathJax from the CDN, as the page loads it.
  - **Unreachable CDN:** the first math section's first row loads MathJax. When the CDN can't be reached, the rows that need it are skipped and named on the final `skipped:` line, as Chromium-only sections are. A run with them skipped doesn't count for merging.
  - **Offline cases:** `page.route('**/tex-svg-full.js',r=>r.abort())`, set before goto.
  - **The feedback.js row:** run.mjs's server sends no CSP, so one row serves the page from server/feedback.js. It runs in mode 3 only, because feedback.js serves .mjs as octet-stream and mode 5's module shim needs JavaScript.
  - **Unit fixtures:** tests/math-fixtures.json, made by tests/browser/mkmathfix.mjs. The script runs the real MathJax from the CDN in Playwright through the built page's own `mjTree` (dist/folio.html served locally), so the fixtures are exactly the cache's format. Both files are committed. No downloads: no npm MathJax.
- **M21 Tour.** A step on the Annotate page, after the Text box step: "Type $x^2$ in a text box and press Escape: Folio typesets it as math. The first formula loads MathJax." It must be WinAnsi, with a unit row.

## Checklist

Group 1, foundations (nothing a user sees):
- [ ] 1a **src/math.js** at the end of build.sh's ORDER (and docs/files.md), with a pure block "Math" (`/* ===== Math (pure, unit-tested)` … `/* ===== end of math`), registered in build_harness.
  - **In the block:** mathSegs, mathOpenAt, mathWiden, mathKey, mathActual and mjClean. mathLayout and mathOps join it in 2a and 3a.
  - **svgPathOps:**
    - T and t reflect the last quadratic control only after Q, q, T or t; otherwise the control is the current point;
    - S and s reflect only after C, c, S or s;
    - implicit repeats;
    - the matrix parameter;
    - files.md's stale "(no arcs yet)" goes (S-measure-27).
  - **Unit rows:**
    - **Tokenizer, about 25:**
      - plain text;
      - `$x$`;
      - "$5 and $10";
      - "$20,000 and $30,000";
      - `$ x$` and `$x $`;
      - `$x$5`, a closer before a digit;
      - `$x$ $y$`;
      - `\$` outside and inside;
      - `\\$x$`, an escaped backslash;
      - `$$x$$`;
      - `$$ x $$` with spaces;
      - `$$\nx\n$$`;
      - `$$$$`, an empty display;
      - `$$x$`;
      - a blank line cancelling both kinds;
      - a single newline inside;
      - unclosed openers;
      - `$a$b$c$`;
      - several formulas;
      - `$\text{\$}$`;
      - the money sentences.
    - mathOpenAt, mathWiden, mathKey (display versus inline, and the version), mathActual (non-ASCII, the BOM) and mjClean, which drops script, foreignObject, style, on*, href to anything but `#id`, bad d, bad transforms and bad colors, and keeps the whitelist.
    - svgPathOps: T after Q, a T chain, T after L, relative t, S after Q, S after C, the matrix with a flip.
- [ ] 1b **The browser part:**
  - MathPrefs, mathFor, MathEdit, MathJaxLoad (M4), and MathCache (M5: the queue, texReset, mjTree with canvas colors, entries, the preview LRU, ver, refitMath, the error and lost rules).
  - page.py's `__fM` line exposing them, with mathSegs and the pure functions.
  - tests/browser/mkmathfix.mjs and tests/math-fixtures.json, for these formulas:
    - x^2;
    - \frac{a}{b};
    - \sqrt{x^2+1};
    - \left(\frac{a}{b}\right);
    - the braced matrix;
    - \underbrace{a+b+c}_{n};
    - \cancel{x};
    - \boxed{x};
    - \enclose{circle}{x};
    - \enclose{roundedbox}{x};
    - \bbox[2px,border:1px solid red]{x};
    - \color{red}{x}+\color{#00f}{y};
    - \text{é};
    - \xrightarrow{abc};
    - \frac{ (an error);
    - display \sum_{i=1}^n i.
  - A unit row that every fixture passes mjClean unchanged (except \frac{, an error entry).

Group 2, layout and screen:
- [ ] 2a **mathLayout and text.js** (M6, M11): mathLayout (pure); then in text.js, layoutText's branch, mathLayoutOf, baselineOf, BaseFix.want, caretAt and textQuads. Unit rows, with a stub cache:
  - a math text with no formula lays out like the old path (lines, starts, widths, H);
  - a formula is one unit and keeps its punctuation;
  - an over-wide formula overflows and widens an auto box;
  - display lines: their own line, centered, with forced breaks and the spaces after them;
  - ex, eb, y, hs and H with a tall and a deep formula;
  - 'wait' and 'err' laid out as source;
  - `\$`: its width is '$', and the caret goes only to its ends;
  - a newline inside a formula;
  - caretAt and textQuads after a formula and inside one;
  - baselineOf per line;
  - BaseFix.want's value unchanged for plain text.
- [ ] 2b **The screen and the controls:** paint (M7, CSS), refitMath on landing, editing (M8), Settings (M2), the mkText wrapper (M1) and the panel switch (M10). Browser rows in part 1, a "Math on screen" section with `mx`-prefixed names:
  - **Loading only when needed:** plain text and "$5 and $10" make no request for tex-svg-full.js, and the first formula makes exactly one.
  - **Size and baseline at three zooms** (fit, 100% and 200%): the svg's box is w·size·z by (a+d)·size·z within 0.6 px. Its bottom is at the line's baseline + d·size·z within 0.6 px, with the baseline from a pin in the same line.
  - **A formula resolving after the first layout:** the script is delayed by a route. The formula shows muted, then typeset; the box refits; no undo entry; App.dirty unchanged.
  - **Errors:** `$\frac{$` is red with the title "Missing close brace". `$\href{x}{y}$` and `$\def\R{1}\R$` are errors.
  - **Editing:**
    - a double-click shows the source, and the box fits the source;
    - typing and Escape renders it;
    - an unchanged edit leaves no undo step and x, y, w and h exactly as before;
    - a changed edit keeps the box's top-left.
  - **The switches with undo:** the panel switch off and on (with undo); "Typeset math" off shows the source everywhere, and back; "Typeset $…$ in new text" off means new text has no o.math.
  - **Display math:** `a $$\sum_i x_i$$ b` gives three lines with the middle one centered, in an auto box and in a wrapped one.
  - **Rotation and opacity on screen**, and a text box with a formula (its border and background unchanged).
  - **A tall formula in a wrapped box:** the painted lines' tops equal y[i], and the textarea matches the source layout while editing.
  - **Find in a text object and a text box after a formula:** the highlight's left edge is at the text's drawn x within 1 px, and a hit inside the TeX highlights the whole formula.
  - **A click on a line with a formula:** past the formula, the caret goes after `$…$`; on the formula, to its nearer end.
  - **`\$`** shows as `$` and opens nothing.
  - **Forced dark** (M7) in the two forced-dark sections.

Group 3, saving:
- [ ] 3a **mathOps** (pure, M13). Unit rows on the fixtures:
  - no NaN;
  - the emitted points' bounds near the viewBox times k at (x,y);
  - a clip for each nested svg;
  - \cancel's line stroked with its width;
  - \boxed's rect;
  - the ellipse through arcs;
  - the named color as RGB;
  - \text{é} as one texts item, with its size and place;
  - an unknown element gives bad.
- [ ] 3b **The writer:** textBody's math lines (M12), formulas after ET, texts through mixedRuns, ActualText and invisible text (M14), picGroupWanted (M15), the build wrapper (M16), notes and their callers, the inline guard (M17) and the cut widening (M11). Also check_pdf.py's `ink` query: for boxes in points, pdfium's render at 4×, the ink bounds and the ink count at a luminance threshold. Browser rows in part 2, a "Math in saved files" section:
  - **Valid content streams:** pikepdf opens the file, pdfium renders the page, and no path operator or Do sits between BT and ET (`cs`).
  - **Formulas in pdfium close to MathJax's drawing:** each formula's ink bounds in pdfium (4×) are within 0.75 pt of the screen's (a screenshot at zoom 2, the same threshold) on every edge, and the ink counts within 15%. This covers x^2, \frac{a}{b}, \left(\frac{a}{b}\right) and a matrix, with opacity 0.5 too: the group is present (`grp`), and a stretchy delimiter's overlap is no darker than a single layer.
  - **The TeX found:** by PDF.js (Folio's text export, in both modes) and by pdfium (`text`), exactly once.
  - **Raw /Contents** for a text box (`annx`).
  - **The fallback:** with MathJax blocked and nothing kept, the formula is saved as typed (pdfium's text has `$x^2$`), with the note in the toast.
  - **\text{é}:** saved in the standard font, so pdfium's text has é, and the ink is there.
  - **The inline guard:** an Edit text object never inlines when given o.math by hand.

Group 4, the preview, offline, the rest:
- [ ] 4a **The preview** (M9). Rows:
  - it shows with the caret inside a formula and after an unclosed opener;
  - it shows the error message;
  - it hides outside a formula;
  - it is gone after Escape.

  Screenshots at 1500 and 2560 wide, light and dark.
- [ ] 4b **Kept for offline use** (M18). Rows:
  - a kept document reopened with MathJax blocked shows and saves its formulas (pdfium's text and ink);
  - a kept document with all its formulas makes no request for tex-svg-full.js;
  - a backup's state.json carries state.math;
  - a page copied into another document keeps its formula offline;
  - an entry landing for a kept document schedules a library save without App.dirty.
- [ ] 4c **The rest:**
  - the feedback.js row (mode 3; M20): a formula renders, there is no CSP console message, and the headers are as server/feedback.js sends them;
  - the tour step (M21) and its unit row;
  - the docs:
    - decisions.md: Claude's choices in v1.9.0;
    - status.md: a math row and the known limits (no definitions, links or interactive commands; Find searches the source; a formula never breaks across lines; MathJax needs the CDN the first time a formula is typeset);
    - files.md, model.md (`o.math`, `state.math`, MathCache), extending.md (the new hooks and Prefs keys), notes/text-and-fonts.md and notes/pdf-output.md (the formulas), hosting.md (MathJax's addresses and the offline cache), testing.md (the network policy, the fixtures and the `ink` query), and README.md (the bullet moves into "What it does").

Wrap-up:
- [ ] The full suites in both modes (unit, server, browser in mode 3 and mode 5). Record the counts and the times in Done, then the Next step for the main session's review.

## Done

(nothing yet)

## Next step

1a.

## Gotchas

- Use `python`, not `python3`.
- Full browser runs take about 25 min in mode 3 and 35 min in mode 5. Run them in the background, and use FOLIO_PART=1|2|3 for loops.
- Run `node --check tests/browser/smoke.js` after every smoke edit. Give section variables an `mx` prefix: names are shared across the file.
- `window.MathJax` is the config object until the script runs; test `MathJax.tex2svgPromise`.
- `nf` rounds to 4 decimals, so never put k=size/1000 into a cm: transform points in JS (M13).
- PDF.js 3.11 blanks a page whose content stream is malformed. Never emit NaN, an odd operand count, or a path or Do inside BT…ET.
- The other lane merges first. Expect conflicts on paint's key line, ORDER, page.py, run_unit_tests.py and the docs; the main session resolves them.
- No downloads (no npm MathJax). The fixtures come from the CDN through the built page.
- If you look at the page in Claude's in-app browser while its pane is hidden, style changes aren't applied before a read, and BaseFix measures stale layout. Check visuals in headless Playwright.
