"""Fixtures for v1.9.1 fix round 4, group R (redaction), made with pikepdf and fontTools.
Usage: python mk_r4r.py make outdir   (writes the PDFs and r4r.json, the positions the browser test uses)
       python mk_r4r.py check file [spec]   (mkredact2's check: pdfium's text per page, images, fields, the dark boxes)"""
import json, os, sys, unicodedata

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import testenv
import pikepdf
from fontTools.ttLib import TTFont
import mkredact2
import mk_r1r

SIZE = 14
PW, PH = 612, 792
INFL = 1.9
Y, Y2 = 700, 672

tt = TTFont(testenv.font('DejaVuSans.ttf'))
cm, order, hm = tt.getBestCmap(), tt.getGlyphOrder(), tt['hmtx']
upm = tt['head'].unitsPerEm


def letters():
    """One presentation form per base letter, so a found word's letters stand nowhere else in its line"""
    seen, out = set(), []
    for c in range(0xFE80, 0xFEF5):
        b = unicodedata.normalize('NFKC', chr(c))
        if c in cm and b not in seen and b.strip():
            seen.add(b)
            out.append(chr(c))
    return out


L = letters()
T = ''.join(L[:3])
FILL = [''.join(L[3 + (i * 4 + j + i // 3) % (len(L) - 3)] for j in range(4)) for i in range(12)]


def doc(out, lines):
    """lines: (y, words), each word (text, /W inflated, role), the first standing rightmost. A right-to-left word is written reversed (visual order);
    digits and Latin letters (roles D and A) run left to right. One TJ per line, words 0.24 em apart."""
    text = [w for _, ws in lines for w, _, _ in ws]
    chars = sorted(set(''.join(text)))
    gid = {c: order.index(cm[ord(c)]) for c in chars}
    big = set(c for _, ws in lines for w, b, _ in ws if b for c in w)
    wid = {c: int(round(hm[cm[ord(c)]][0] * 1000 / upm * (INFL if c in big else 1))) for c in chars}
    pdf = pikepdf.new()
    font = mk_r1r.type0(pdf, [gid[c] for c in chars], chars, [wid[c] for c in chars])
    cs, rows, right = '', [], 0
    for y, ws in lines:
        vis = list(reversed(ws))
        x, parts, row = 40, [], []
        for i, (w, _, role) in enumerate(vis):
            v = w if role in 'DA' else w[::-1]
            x1 = x
            x += sum(wid[c] for c in v) * SIZE / 1000
            row.append({'x0': x1, 'x1': x, 'vis': v, 'role': role})
            parts.append('<%s>' % ''.join('%04X' % gid[c] for c in v))
            if i < len(vis) - 1:
                parts.append('-240')
                x += 0.24 * SIZE
        cs += 'BT\n/F1 %d Tf 1 0 0 1 40 %d Tm [%s] TJ\nET\n' % (SIZE, y, ' '.join(parts))
        rows.append(row)
        right = max(right, x)
    pdf.add_blank_page(page_size=(max(PW, int(right) + 60), PH))
    page = pdf.pages[0]
    page.Contents = pdf.make_stream(cs.encode())
    page.Resources = pikepdf.Dictionary(Font=pikepdf.Dictionary(F1=font))
    pdf.save(out)
    return rows


def make(d):
    os.makedirs(d, exist_ok=True)
    f = lambda n: os.path.join(d, n)
    info = {'T': T, 'y': Y, 'size': SIZE}
    # R1: the word three times, one of them with a comma (or a full stop) on it, behind four words with inflated /W so Find's box drifts off it
    for key, mark in (('comma', '\u060c'), ('stop', '.')):
        ws = [(w, 1, 'f') for w in FILL[:4]] + [(T + mark, 0, 'M'), (FILL[4], 0, 'f'), (FILL[5], 0, 'f'), (T, 0, 'T'), (FILL[6], 0, 'f'), (T, 0, 'T'),
                                                (FILL[7], 0, 'f'), (FILL[8], 0, 'f'), (FILL[9], 0, 'f')]
        info[key] = {'file': 'r4r-%s.pdf' % key, 'mark': mark, 'words': doc(f('r4r-%s.pdf' % key), [(Y, ws)])[0]}
    # R2: a number and a Latin word inside one right-to-left run, and a second line below; in each file the word to be found stands right behind the
    # inflated words, where Find's box misses it
    for key, a, b in (('num', ('2030', 'D'), ('PDF', 'A')), ('lat', ('PDF', 'A'), ('2030', 'D'))):
        ws = [(w, 1, 'f') for w in FILL[:4]] + [(a[0], 0, a[1]), (FILL[4], 0, 'f'), (b[0], 0, b[1]), (FILL[5], 0, 'f'), (FILL[6], 0, 'f')]
        rows = doc(f('r4r-%s.pdf' % key), [(Y, ws), (Y2, [(w, 0, 'f') for w in FILL[7:12]])])
        info[key] = {'file': 'r4r-%s.pdf' % key, 'words': rows[0], 'below': rows[1]}
    json.dump(info, open(f('r4r.json'), 'w'))


if __name__ == '__main__':
    if sys.argv[1] == 'make':
        make(sys.argv[2])
    else:
        mkredact2.check(sys.argv[2], json.loads(sys.argv[3]) if len(sys.argv) > 3 else {})
