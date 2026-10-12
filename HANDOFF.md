# Folio: handoff

Folio is a PDF editor in one self-contained HTML file (PDF.js 3.11 renders, pdf-lib 1.17.1 writes, vanilla JS and CSS), with Acrobat-like tool groups, built for the user in parts. It's published as a claude.ai artifact: **https://claude.ai/artifact/DETcaxg3dLy61L3MmnyNLs**. This file is enough to resume; the files in `docs/` are reference: read only the ones a task needs (the map is below).

## State (October 11, 2026)

Stages 1 to 7 are done, and printing, which the user put before stage 8:
- **Stages 1 to 6:** the viewer; images (placing, editing the PDF's own); comments; text editing; Fill & Sign; Find and Redact; form fields; Organize; saving with pdf-lib (comments and fields as real annotations, true redaction, the PDF's own fonts and bundled twins); export; the look (palettes, browsers forcing dark pages, the shortcut sheet); Measure; the user's fonts; OCR with tesseract.js.
- **Stage 7, home and documents:** documents kept in the browser (autosave, Settings, Ctrl+S keeps, Ctrl+E downloads); several open at once in a browser-like tab row; a home page like Word's start screen (pinning, how long documents are kept, storage); the tour; backup to one zip and restore (Add or Replace); Delete all data; password protection (AES-256 written by Folio; protected PDFs decrypted in memory so their pages keep their text; downloads and Folio's own copy follow the protection; an author's limits stay until their permissions password is typed).
- **Printing:** Print (top bar, Export, Ctrl+P) prints the pages as they'd download, each at its own size.

The user's last test round was all green apart from one report, fixed and published at the end of this conversation: Download from the home page's ⋯ menu on a protected document opened the Password dialog instead of downloading (a reopened AES-256 document's own encryption now serves downloads, keeping its passwords). Tests then: 250 unit, 336 browser checks.

**This is a token-reset point.** The conversation that built stage 7 parts 5 and 6 and printing ended with a handoff audit: a fresh unpack of the zip rebuilds the published page byte for byte, the recovery at the end of this file rebuilds it from the published page alone, and both test suites pass. A new conversation starts from this file. Folio will be self-hosted on the user's homelab; the artifact stays where each part is published for testing (docs/hosting.md).

**Stage 8, feedback, is built:** the research (docs/notes/feedback.md), the form, the service and Send, and `deploy/` are done and published. server/feedback.js serves Folio itself (folio.polimorph.dev, through the Cloudflare Tunnel) and takes its reports; its panel, on the LAN behind PANEL_KEY, searches, sorts and pages through them (hosting.md lists the settings; deploy/README.md has the setup and a test checklist). Tests: 262 unit, 29 for the service, 354 browser checks, all passing. Claude can't run Docker, so `deploy/` is checked only by the user's homelab run.

**Next:** the user's homelab test of stage 8 (deploy/README.md's checklist); fix what it finds, then choose the next work with the user (docs/roadmap.md's follow-ups).

## Resuming

1. Unzip `folio-handoff.zip` in `/home/claude` (it holds `folio/`).
2. `bash build.sh` builds `/mnt/user-data/outputs/folio.html` and runs `node --check` and the code-style check.
3. `python3 tests/run_unit_tests.py`: 262 pass; `node tests/server/test.js` (the feedback service): 29 pass.
4. The browser test takes longer than one tool call may (300 s), so run it in three parts: `python3 tests/browser/split.py`, then `SMOKE=run1.js bash tests/browser/run.sh`, then `run2.js`, then `run3.js`, one per call (116, 128 and 112 checks; each part adds its own no-page-errors check, so 356 for the 354 distinct checks; the third takes about 180 s). Delete the run files after. docs/testing.md explains the harness.
5. Publish with the Artifact tool: `url` https://claude.ai/artifact/DETcaxg3dLy61L3MmnyNLs, `file_path` /mnt/user-data/outputs/folio.html, favicon 📄, a label naming the part (the last was "Folio, stage 8 part 3b"). Leave `capabilities` out, so the stored `{"downloads": true}` carries over. If updating fails, publish without `url` and give the user the new link.
6. If the zip is missing, the recovery at the end of this file rebuilds the sources from the published page.

## Working agreement

- **Code style (user):** no space between `if`, `for`, `while`, `switch`, `catch` and the parenthesis: `if(x)`. `build.sh` enforces it.
- **One part per response, in this rhythm:** code (and `FOLIO_BUILD` in feedback.js, which reports name); `bash build.sh`; unit tests for new pure logic (pure blocks sit between `/* ===== Name (pure, unit-tested)` markers and are registered in `build_harness()`); browser checks in `tests/browser/smoke.js`; screenshots of new UI (they have caught real layout bugs; take them after a dialog's fade-in, or of the element); publish; update the docs and repackage the zip (present the zip and HANDOFF.md; the HTML is delivered by publishing); a concise summary of what to try, by feature, saying what the browser test covers (touch and the real PDF.js 3.11 build are only covered by the user's own testing); **end by naming the next part and what it does** (the user asked for this, so they needn't open the handoff), then: Reply "next" when you're ready.
- **Tests:** smoke.js's sections share one scope and split.py runs them in three files, so a reused name can hide in a split run: give new variables a unique suffix and run `node --check tests/browser/smoke.js` on the whole file before the split runs. A section starts by closing earlier contexts and must `goto` its page. `__f` exposes app internals (add names in page.py); it has no `Busy` (wait on `#app.busy`).
- **Budget:** about 1,000 new lines is the most a part has needed. Responses ran out of tool calls twice (once mostly spent reading an old 190 KB handoff), and stage 8 part 1 ran out seven times before it was done in about a dozen calls, so: read only the docs a task needs; make edits in one scripted pass (Python with exact-match asserts) rather than many small ones; keep debug loops tight (a trimmed runner of the sections at hand); if a part looks too big, propose a split before starting (parts 5 and 6 of stage 7 were split that way); for research, one web search per project (a comparison page can cover two) and no page fetches unless a fact decides the outcome.
- **The user** replies "next" (often "all green") with a test report, and asks for small additions between parts: do those at the start of the next response. They test in the artifact panel and by downloading the HTML and serving it locally on Windows (`py -m http.server`) in a wide window, so check very wide layouts. Priorities: user-friendly image tools (the user loves them) and Acrobat-level breadth. Text editing is "not perfect, but acceptable": common cases must be solid.
- **Copy:** sentence case, plain words; toasts are one short sentence. Never `alert`, `confirm` or `prompt`: use `Dialog`.
- **Keeping the docs:** update this file's state and next step, and the doc a change belongs to: decisions.md (what the user decided or asked for), status.md (features and gaps), roadmap.md (plans, and a line per finished part), files.md, model.md and extending.md (code), notes/ (how things work and why).

## Docs map

| File | Read it when |
|---|---|
| docs/status.md | You need what works today, by tool group, and the known gaps and limitations. |
| docs/roadmap.md | Planning: stage 8 (feedback: the brief, the user's answers, the plan by part), follow-ups, and a line or two per finished part (with what the user's testing found). |
| docs/decisions.md | Before changing behavior: the user's decisions, preferences and requests, Claude's choices they accepted, and the design direction. |
| docs/files.md | Finding code: the build and what each source file holds. |
| docs/model.md | Touching document state: App, sources, pages, objects, comments, fields, assets, History, palettes, protection. |
| docs/extending.md | Adding a tool, action, object type, hook, key or setting, and the code conventions. |
| docs/hosting.md | Anything that loads, fetches, downloads or stores: the published page's rules, the libraries, the container, self-hosting. |
| docs/testing.md | Writing or debugging tests: running them, the harness, its stand-ins and quirks, what's covered. |
| docs/notes/pdf-output.md | The PDF writer: pages, comments, form fields, images taken out, redaction, export, page tools, watermarks, Measure, Arrange; password protection (encrypting, decrypting, Folio's copy) and printing. |
| docs/notes/text-and-fonts.md | Text edits (covers, keeping the line, writing in place), the PDF's own fonts, bundled twins, the user's fonts. |
| docs/notes/ocr.md | Recognition, OCR on images, straightening. |
| docs/notes/documents.md | The library, several documents, the home page, the tab row, the tour, thumbnails, backup and restore, Delete all data. |
| docs/notes/look.md | Browsers that force dark pages. |
| docs/notes/feedback.md | Stage 8: the feedback backends compared (October 2026), the decision (a custom backend), the report and the form (part 2), the service and Send (3a), `deploy/` (3b). |
| deploy/README.md | Running Folio and its feedback service on the homelab: Docker beside Navidrome, the Cloudflare route, the panel, updating, the test checklist. |
| docs/recovery.md | The same recovery as below. |

## Recovery: if the zip is missing

The published page holds every source file: `build.sh` starts each one with a line `// @@file name.js` inside the page's `<script>` (after `src/head.html`), so they split back exactly.

1. The Artifact tool's action `read` with the URL above copies the published `folio.html` into the container (the result gives its path).
2. In an empty `/home/claude/folio`, save this as `split.py` and run `python3 split.py <that folio.html> src`; it prints the build order:

```python
#!/usr/bin/env python3
"""Split a built folio.html back into src/head.html and src/*.js, and print the build order.
Usage: python3 tools/split_html.py folio.html [out dir, default src]
build.sh starts each file with a line '// @@file name.js', so the split is exact: afterwards
`bash build.sh /tmp/check.html && cmp /tmp/check.html folio.html` reports nothing."""
import os, re, sys
html = open(sys.argv[1], encoding='utf-8').read()
out = sys.argv[2] if len(sys.argv) > 2 else 'src'
start = html.index('<script>\n// @@file ')
head, js = html[:start], html[start + len('<script>\n'):]
js = js[:js.rindex('/* @@JS */\nboot();')]
parts = re.split(r'^// @@file (\S+)\n', js, flags=re.M)
assert parts[0] == '', 'unexpected text before the first file'
os.makedirs(out, exist_ok=True)
open(os.path.join(out, 'head.html'), 'w', encoding='utf-8').write(head)
names = parts[1::2]
for name, body in zip(names, parts[2::2]):
    open(os.path.join(out, name), 'w', encoding='utf-8').write(body)
print('ORDER="' + ' '.join(names) + '"')
```

3. Save this as `build.sh` (its `ORDER` should match the one printed; a newer page may have more files at the end), then `bash build.sh /tmp/check.html && cmp /tmp/check.html <that folio.html>` should print nothing:

```bash
#!/usr/bin/env bash
# Build Folio into one self-contained HTML file, with the syntax and code-style checks.
# Usage: bash build.sh [output path]   (default: /mnt/user-data/outputs/folio.html)
set -euo pipefail
cd "$(dirname "$0")"
OUT=${1:-/mnt/user-data/outputs/folio.html}
# Script order matters: later files extend earlier ones. Add new files to the end.
ORDER="core.js viewer.js app.js view2.js images.js objects.js imgtools.js objpanel.js text.js edittext.js comments.js pdfimages.js fillsign.js redact.js forms.js organize.js save.js filecomments.js formsave.js formedit.js streams.js export.js twins.js pdffonts.js pagetools.js look.js watermark.js help.js measure.js fonts.js ocr.js library.js docs.js home.js tour.js backup.js protect.js print.js feedback.js"
ALL=/tmp/folio-all.js
: > "$ALL"
# Each file starts with a line "// @@file name.js", so tools/split_html.py can split a built page back into src/.
for f in $ORDER; do echo "// @@file $f" >> "$ALL"; cat "src/$f" >> "$ALL"; done
node --check "$ALL"
# The user writes if(...) / for(...) with no space; keep the code consistent with that.
n=$(grep -cE '\b(if|for|while|switch|catch) \(' "$ALL" || true)
if [ "$n" != "0" ]; then
  echo "Style check failed: $n place(s) use 'if (' etc. Write 'if(' instead:"
  grep -nE '\b(if|for|while|switch|catch) \(' "$ALL" | head
  exit 1
fi
mkdir -p "$(dirname "$OUT")"
{ cat src/head.html; echo '<script>'; cat "$ALL"; echo '/* @@JS */'; echo 'boot();'; echo '</script>'; echo '</body>'; echo '</html>'; } > "$OUT"
echo "Built $OUT ($(wc -c < "$OUT") bytes). Syntax and style checks passed."
```

4. The page doesn't hold `tests/`, `docs/`, `tools/` (`twins.py` generated `src/twins.js`, which comes back with the other files) or `runtime-types/`; this file is the summary of the docs, and tests have to be rewritten as needed.
