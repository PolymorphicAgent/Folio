#!/usr/bin/env bash
# Build Folio into one self-contained HTML file, with the syntax, code-style and line-ending checks.
# Usage: bash build.sh [output path]   (default: dist/folio.html; the root folio.html is the latest release build)
# Works in Git Bash on Windows and on Linux. Needs node.
set -euo pipefail
cd "$(dirname "$0")"
OUT=${1:-dist/folio.html}
# Script order matters: later files extend earlier ones. Add new files to the end.
ORDER="core.js viewer.js app.js view2.js images.js objects.js imgtools.js objpanel.js text.js edittext.js comments.js pdfimages.js fillsign.js redact.js forms.js organize.js save.js filecomments.js formsave.js formedit.js streams.js export.js twins.js pdffonts.js pagetools.js look.js watermark.js help.js measure.js fonts.js ocr.js library.js docs.js home.js tour.js backup.js protect.js print.js feedback.js toolopts.js eraser.js crink.js pageclip.js glyphs.js pathsnap.js math.js fontmatch.js optimize.js flatten.js"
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
# The commit stamp (docs/decisions.md, "version indicator"): FOLIO_COMMIT from the environment (builds from git archive copies pass it),
# else git's HEAD, with + when an input has uncommitted changes, else empty. The root folio.html must get a clean stamp from git.
git_stamp(){
  command -v git >/dev/null 2>&1 || return 0
  [ -z "$(git rev-parse --show-prefix 2>/dev/null || echo x)" ] || return 0
  local h dirty=""
  h=$(git rev-parse --short HEAD 2>/dev/null || true)
  [ -n "$h" ] || return 0
  local inputs=(build.sh src/head.html) f
  for f in $ORDER; do inputs+=("src/$f"); done
  if [ -n "$(git --no-optional-locks status --porcelain -- "${inputs[@]}" 2>/dev/null || true)" ]; then dirty="+"; fi
  echo "$h$dirty"
}
STAMP=""
IS_ROOT=0
if [ -f folio.html ] && [ -e "$OUT" ] && [ "$OUT" -ef folio.html ]; then IS_ROOT=1; fi
if [ "$IS_ROOT" = 0 ] && [ ! -e "$OUT" ]; then
  # a not yet existing output: compare the resolved folders and names
  if [ "$(basename "$OUT")" = folio.html ] && [ "$(cd "$(dirname "$OUT")" 2>/dev/null && pwd -P || true)" = "$(pwd -P)" ]; then IS_ROOT=1; fi
fi
if [ "$IS_ROOT" = 1 ]; then
  STAMP=$(git_stamp)
  if [ -z "$STAMP" ] || [ "${STAMP%+}" != "$STAMP" ]; then
    echo "Release check failed: the root folio.html is built only from committed inputs (build.sh, src/). Commit first, then build it again." >&2
    exit 1
  fi
elif [ -n "${FOLIO_COMMIT:-}" ]; then
  if ! printf '%s' "$FOLIO_COMMIT" | grep -Eq '^[0-9a-f]{7,40}\+?$'; then
    echo "FOLIO_COMMIT must be 7 to 40 lowercase hex digits, with an optional + (got '$FOLIO_COMMIT')." >&2
    exit 1
  fi
  STAMP=$FOLIO_COMMIT
else
  STAMP=$(git_stamp)
fi
mkdir -p "$(dirname "$OUT")"
{ cat src/head.html; echo "<script>const FOLIO_COMMIT='$STAMP';</script>"; echo '<script>'; cat "$ALL"; echo '/* @@JS */'; echo 'boot();'; echo '</script>'; echo '</body>'; echo '</html>'; } > "$OUT"
echo "Built $OUT ($(wc -c < "$OUT") bytes${STAMP:+, commit $STAMP}). Syntax, style and line-ending checks passed."
