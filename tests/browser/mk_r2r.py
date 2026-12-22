"""Fixtures for v1.9.1 fix round 2, group R (redaction), made with pikepdf and fontTools.
Usage: python mk_r2r.py make outdir   (writes the PDFs and r2r.json, the positions the browser test uses)
       python mk_r2r.py check file [spec]   (mkredact2's check: pdfium's text per page, images, fields, the dark boxes)"""
import json, os, sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import testenv
import pikepdf
from fontTools.ttLib import TTFont
import mkredact2
import mk_r1r

SIZE = 14
PW, PH = 612, 792
# Words in logical order (the first one stands rightmost). The letters are Arabic presentation forms (written in visual order, as file 09 does).
# T is the target, standing twice as a word and once inside the longer word X. 'big' words have /W widths inflated against the font's own, so the
# item's letter positions that Find estimates from the font's real widths drift away from where the glyphs really are.
ROLES = [('f', 1), ('f', 1), ('f', 1), ('f', 1), ('T', 0), ('f', 0), ('X', 0), ('f', 0), ('T', 0), ('f', 0), ('f', 0), ('f', 0)]
INFL = 1.9


def arabic(out, tu=True):
    tt = TTFont(testenv.font('DejaVuSans.ttf'))
    cm, order, hm = tt.getBestCmap(), tt.getGlyphOrder(), tt['hmtx']
    upm = tt['head'].unitsPerEm
    ok = [chr(c) for c in range(0xFE80, 0xFEFC) if c in cm]
    pool = iter(ok)
    T = ''.join(next(pool) for _ in range(3))
    e1, e2 = next(pool), next(pool)
    X = e1 + T + e2
    fill = [''.join(next(pool) for _ in range(4)) for _ in range(9)]
    words, fi = [], 0
    for role, big in ROLES:
        if role == 'T':
            words.append((T, 0, 'T'))
        elif role == 'X':
            words.append((X, 0, 'X'))
        else:
            words.append((fill[fi], big, 'f'))
            fi += 1
    chars = sorted(set(''.join(w[0] for w in words)))
    gid = {c: order.index(cm[ord(c)]) for c in chars}
    real = {c: hm[cm[ord(c)]][0] * 1000 / upm for c in chars}
    big_chars = set(c for w, b, _ in words if b for c in w)
    wid = {c: int(round(real[c] * (INFL if c in big_chars else 1))) for c in chars}
    pdf = pikepdf.new()
    font = mk_r1r.type0(pdf, [gid[c] for c in chars], chars, [wid[c] for c in chars])
    if not tu:
        del font['/ToUnicode']
    pdf.add_blank_page(page_size=(PW, PH))
    page = pdf.pages[0]
    # visual order: the last logical word stands leftmost; the letters of a word are written reversed
    vis = list(reversed(words))
    x0, y = 40, 700
    x, parts, row = x0, [], []
    for i, (w, big, role) in enumerate(vis):
        v = w[::-1]
        x1 = x
        x += sum(wid[c] for c in v) * SIZE / 1000
        row.append({'x0': x1, 'x1': x, 'vis': v, 'role': role})
        parts.append('<%s>' % ''.join('%04X' % gid[c] for c in v))
        if i < len(vis) - 1:
            parts.append('-240')
            x += 0.24 * SIZE
    cs = 'BT\n/F1 %d Tf 1 0 0 1 %d %d Tm [%s] TJ\nET\n' % (SIZE, x0, y, ' '.join(parts))
    page.Contents = pdf.make_stream(cs.encode())
    page.Resources = pikepdf.Dictionary(Font=pikepdf.Dictionary(F1=font))
    pdf.save(out)
    return {'size': SIZE, 'y': y, 'words': row, 'T': T, 'X': X}


def make(d):
    os.makedirs(d, exist_ok=True)
    info = {'a': arabic(os.path.join(d, 'r2r-ar.pdf')), 'n': arabic(os.path.join(d, 'r2r-ar-notu.pdf'), tu=False)}
    json.dump(info, open(os.path.join(d, 'r2r.json'), 'w'))


if __name__ == '__main__':
    if sys.argv[1] == 'make':
        make(sys.argv[2])
    else:
        mkredact2.check(sys.argv[2], json.loads(sys.argv[3]) if len(sys.argv) > 3 else {})
