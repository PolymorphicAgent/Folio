#!/usr/bin/env bash
# Build Folio into one self-contained HTML file, with the syntax, code-style and line-ending checks.
# Usage: bash build.sh [output path]   (default: dist/folio.html; the root folio.html is the latest release build)
# Works in Git Bash on Windows and on Linux. Needs node.
set -euo pipefail
cd "$(dirname "$0")"
OUT=${1:-dist/folio.html}
# Script order matters: later files extend earlier ones. Add new files to the end.
ORDER="core.js viewer.js app.js view2.js images.js objects.js imgtools.js objpanel.js text.js edittext.js comments.js pdfimages.js fillsign.js redact.js forms.js organize.js save.js filecomments.js formsave.js formedit.js streams.js export.js twins.js pdffonts.js pagetools.js look.js watermark.js help.js measure.js fonts.js ocr.js library.js docs.js home.js tour.js backup.js protect.js print.js feedback.js toolopts.js eraser.js crink.js pageclip.js glyphs.js pathsnap.js fontmatch.js"
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
ALL="$TMP/folio-all.js"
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
# Sources must be LF-only: a CR breaks the split markers (core.autocrlf on Windows can introduce them).
if grep -q $'\r' "$ALL" src/head.html; then
  echo "Line-ending check failed: CR characters found. Convert these to LF:"
  grep -l $'\r' src/*.js src/head.html | head
  exit 1
fi
mkdir -p "$(dirname "$OUT")"
{ cat src/head.html; echo '<script>'; cat "$ALL"; echo '/* @@JS */'; echo 'boot();'; echo '</script>'; echo '</body>'; echo '</html>'; } > "$OUT"
echo "Built $OUT ($(wc -c < "$OUT") bytes). Syntax, style and line-ending checks passed."
