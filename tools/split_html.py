#!/usr/bin/env python3
"""Split a built folio.html back into src/head.html and src/*.js, and print the build order.
Usage: python3 tools/split_html.py folio.html [out dir, default src]
build.sh starts each file with a line '// @@file name.js', so the split is exact: afterwards
`FOLIO_COMMIT=<the page's stamp> bash build.sh /tmp/check.html && cmp /tmp/check.html folio.html` reports
nothing (the round trip needs the same stamp; a page built before the stamp existed splits as it did)."""
import os, re, sys
html = open(sys.argv[1], encoding='utf-8', newline='').read()
out = sys.argv[2] if len(sys.argv) > 2 else 'src'
start = html.index('<script>\n// @@file ')
head, js = html[:start], html[start + len('<script>\n'):]
# build.sh puts the commit stamp line between head.html and the main script; it is not part of head.html
head = re.sub(r"^<script>const FOLIO_COMMIT='[0-9a-f]*\+?';</script>\n\Z", '', head, flags=re.M)
js = js[:js.rindex('/* @@JS */\nboot();')]
parts = re.split(r'^// @@file (\S+)\n', js, flags=re.M)
assert parts[0] == '', 'unexpected text before the first file'
os.makedirs(out, exist_ok=True)
open(os.path.join(out, 'head.html'), 'w', encoding='utf-8', newline='').write(head)
names = parts[1::2]
for name, body in zip(names, parts[2::2]):
    open(os.path.join(out, name), 'w', encoding='utf-8', newline='').write(body)
print('ORDER="' + ' '.join(names) + '"')
