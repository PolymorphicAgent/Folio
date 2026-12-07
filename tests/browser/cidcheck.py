"""Structural check of a CID-keyed user font in a saved PDF, independent of any viewer: the character codes written for a
text are mapped through the embedded font program's CFF charset to glyph ids, and each must be the glyph the font's own
cmap gives for that character. Holds for the sparse test font today (CIDs written as codes) and after any fix of S-cid-1
(the renumbered charset embedded since v1.1.4), so it is not a known failure.
Usage: python cidcheck.py saved.pdf FamilyRegex text fontfile   (prints JSON: {found, codes, gids, expected, ok})"""
import io, json, re, sys

import pikepdf
from fontTools.ttLib import TTFont

pdf, fam, text = sys.argv[1], sys.argv[2], sys.argv[3]
P = pikepdf.open(pdf)
pg = P.pages[0]
out = {'found': False, 'codes': [], 'gids': [], 'expected': [], 'ok': False}
for key, v in pg.Resources.Font.items():
    if v.get('/Subtype') != '/Type0' or not re.search(fam, str(v.BaseFont)):
        continue
    d = v.DescendantFonts[0]
    f3 = d.FontDescriptor.get('/FontFile3')
    if f3 is None:
        continue
    out['found'] = True
    raw = f3.read_bytes()
    if f3.get('/Subtype') == '/OpenType':
        order = TTFont(io.BytesIO(raw)).getGlyphOrder()
    else:
        # bare CFF (/CIDFontType0C): its charset gives the glyph order
        from fontTools.cffLib import CFFFontSet
        cs_ = CFFFontSet()
        cs_.decompile(io.BytesIO(raw), None)
        order = list(cs_[0].charset)
    # the font file itself (argv[4]) says which glyph each character is
    font = TTFont(sys.argv[4])
    cmap = font.getBestCmap()
    cs = pg.Contents
    data = b''.join(c.read_bytes() for c in (cs if isinstance(cs, pikepdf.Array) else [cs]))
    k = data.index(key.encode())
    seg = data[k:]
    m = re.search(rb'<([0-9a-fA-F]+)>\s*Tj', seg)
    if not m:
        break
    hexs = m.group(1).decode()
    out['codes'] = [int(hexs[i:i + 4], 16) for i in range(0, len(hexs), 4)]
    for c in out['codes']:
        name = 'cid%05d' % c
        out['gids'].append(order.index(name) if name in order else -1)
    out['expected'] = [font.getGlyphID(cmap[ord(ch)]) if ord(ch) in cmap else -2 for ch in text]
    out['ok'] = out['gids'] == out['expected'] and len(out['gids']) == len(text) > 0
    break
print(json.dumps(out))
