#!/usr/bin/env bash
# Browser smoke test: drives the built folio.html in headless Chromium with real pointer and keyboard events.
# Needs (all present in the container): Playwright with Chromium in /opt/pw-browsers, a global pdfjs-dist 5.x, reportlab.
# Usage, after bash build.sh:  bash tests/browser/run.sh
set -uo pipefail
cd "$(dirname "$0")"
D=$(mktemp -d)
python3 page.py "$D" || exit 1
(cd "$D" && exec python3 -m http.server 8765 --bind 127.0.0.1 >/dev/null 2>&1) & SRV=$!
sleep 1
PLAYWRIGHT_BROWSERS_PATH=${PLAYWRIGHT_BROWSERS_PATH:-/opt/pw-browsers} timeout 600 node ${SMOKE:-smoke.js} "$D"; rc=$?
kill $SRV 2>/dev/null; rm -rf "$D"
exit $rc
