"""Fixtures for v1.9.1 fix round 3, group R (redaction), made with pikepdf and fontTools.
Usage: python mk_r3r.py make outdir   (writes the PDFs and r3r.json, the positions the browser test uses)
       python mk_r3r.py check file [spec]   (mkredact2's check: pdfium's text per page, images, fields, the dark boxes)
       python mk_r3r.py dark orig saved x0 x1 y    (the share of dark pixels in the boxes of the original's characters between x0 and x1 on the baseline y,
                                                    rendered from the saved file)"""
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
Y = 700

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


def pick(k, n, fillers, size=4):
    """A found word of k letters and `fillers` words of `size` letters each made from the other letters"""
    L = letters()
    rest = L[k:]
    words = [''.join(rest[(i * size + j + i // 3) % len(rest)] for j in range(size)) for i in range(fillers)]
    return ''.join(L[:k]), words


def glyph(c):
    # the test fonts' DejaVu Sans has no U+FDF2 (the Allah ligature): a letter's glyph stands for it, which the ToUnicode maps to U+FDF2
    return cm.get(ord(c)) or cm[0xFEDF]


def real(c):
    return hm[glyph(c)][0] * 1000 / upm


def line(out, words, over=(), tu=True, rotate=0, infl=INFL):
    """words: (logical word, /W inflated, role), the first standing rightmost; written in visual order with TJ word gaps.
    over: (character, index of a word, extra points on each side, count or None): a separate run on the same baseline across that word.
    'dots': (character, x, count) a run of its own, written before the line."""
    pre = [o for o in over if o[0] == 'dots']
    over = [o for o in over if o[0] != 'dots']
    chars = sorted(set(''.join(w[0] for w in words) + ''.join(o[0] for o in over) + ''.join(o[1] for o in pre)))
    gid = {c: order.index(glyph(c)) for c in chars}
    big = set(c for w, b, _ in words if b for c in w)
    wid = {c: int(round(real(c) * (infl if c in big else 1))) for c in chars}
    pdf = pikepdf.new()
    font = mk_r1r.type0(pdf, [gid[c] for c in chars], chars, [wid[c] for c in chars])
    code = gid
    if not tu:
        # no ToUnicode, and each code is its character's code point: PDF.js and pdfium read the codes as text, the writer has no map to read them by
        del font['/ToUnicode']
        code = {c: ord(c) for c in chars}
        m = bytearray(2 * (max(code.values()) + 1))
        for c in chars:
            m[2 * code[c]:2 * code[c] + 2] = gid[c].to_bytes(2, 'big')
        cid = font.DescendantFonts[0]
        cid.CIDToGIDMap = pdf.make_stream(bytes(m))
        cid.W = pikepdf.Array([x for c in chars for x in (code[c], pikepdf.Array([wid[c]]))])
    vis = list(reversed(words))
    x0, x, parts, row = 40, 40, [], []
    for i, (w, _, role) in enumerate(vis):
        v = w[::-1]
        x1 = x
        x += sum(wid[c] for c in v) * SIZE / 1000
        row.append({'x0': x1, 'x1': x, 'vis': v, 'role': role})
        parts.append('<%s>' % ''.join('%04X' % code[c] for c in v))
        if i < len(vis) - 1:
            parts.append('-240')
            x += 0.24 * SIZE
    pdf.add_blank_page(page_size=(max(PW, int(x) + 60), PH))
    page = pdf.pages[0]
    cs = ''
    for _, ch, at, n in pre:
        cs += 'BT /F1 %d Tf 1 0 0 1 %.3f %d Tm <%s> Tj ET\n' % (SIZE, at, Y, '%04X' % gid[ch] * n)
    cs += 'BT\n/F1 %d Tf 1 0 0 1 %d %d Tm [%s] TJ\nET\n' % (SIZE, x0, Y, ' '.join(parts))
    logical = list(reversed(row))
    for ch, k, pad in over:
        w = logical[k]
        step = wid[ch] * SIZE / 1000
        a = w['x0'] - pad
        n = int((w['x1'] - w['x0'] + 2 * pad) / step + 0.999)
        cs += 'BT /F1 %d Tf 1 0 0 1 %.3f %d Tm <%s> Tj ET\n' % (SIZE, a, Y, '%04X' % gid[ch] * n)
    page.Contents = pdf.make_stream(cs.encode())
    page.Resources = pikepdf.Dictionary(Font=pikepdf.Dictionary(F1=font))
    if rotate:
        page.Rotate = rotate
    pdf.save(out)
    return {'size': SIZE, 'y': Y, 'words': row}


def names():
    """The r2r layout: the name twice on one line among fillers, four of them with inflated /W so Find's boxes drift off the words"""
    T, fill = pick(3, 0, 10)
    words, fi = [], 0
    for role, big in [('f', 1)] * 4 + [('T', 0), ('f', 0), ('f', 0), ('f', 0), ('T', 0), ('f', 0), ('f', 0), ('f', 0)]:
        if role == 'T':
            words.append((T, 0, 'T'))
        else:
            words.append((fill[fi], big, 'f'))
            fi += 1
    return T, words


def make(d):
    os.makedirs(d, exist_ok=True)
    f = lambda n: os.path.join(d, n)
    info = {}
    T, words = names()
    second = [i for i, w in enumerate(words) if w[2] == 'T'][1]
    info['u'] = dict(line(f('r3r-under.pdf'), words, over=[('_', second, 4)]), T=T)
    info['h'] = dict(line(f('r3r-struck.pdf'), words, over=[('-', second, 4)]), T=T)
    # (c): forty dots as one run, the name typed over their middle as its own item, a label word right against the dots
    N, lab = pick(4, 0, 3)
    dw = real('.') * SIZE / 1000
    wname = sum(real(c) for c in N) * SIZE / 1000
    x_dots = 40
    end = x_dots + 40 * dw
    lw = sum(real(c) for c in lab[0]) * SIZE / 1000
    cs_words = [(N, x_dots + (40 * dw - wname) / 2), (lab[0], end + 0.3), (lab[1], end + 0.3 + lw + 0.6 * SIZE)]
    chars = sorted(set(N + ''.join(lab) + '.'))
    gid = {c: order.index(glyph(c)) for c in chars}
    pdf = pikepdf.new()
    font = mk_r1r.type0(pdf, [gid[c] for c in chars], chars, [int(round(real(c))) for c in chars])
    pdf.add_blank_page(page_size=(PW, PH))
    page = pdf.pages[0]
    cs = 'BT /F1 %d Tf 1 0 0 1 %d %d Tm <%s> Tj ET\n' % (SIZE, x_dots, Y, '%04X' % gid['.'] * 40)
    row = []
    for w, x in cs_words:
        v = w[::-1]
        cs += 'BT /F1 %d Tf 1 0 0 1 %.3f %d Tm <%s> Tj ET\n' % (SIZE, x, Y, ''.join('%04X' % gid[c] for c in v))
        row.append({'x0': x, 'x1': x + sum(real(c) for c in v) * SIZE / 1000, 'vis': v, 'role': 'T' if w == N else 'f'})
    page.Contents = pdf.make_stream(cs.encode())
    page.Resources = pikepdf.Dictionary(Font=pikepdf.Dictionary(F1=font))
    pdf.save(f('r3r-dots.pdf'))
    info['c'] = {'size': SIZE, 'y': Y, 'words': row, 'T': N}
    # R2: words holding a lam-alef and the Allah ligature as one presentation-form character each (the ToUnicode gives them as such)
    four, fill = pick(4, 0, 4)
    a, b, c, e = four
    L = a + '\ufefb' + b
    A = c + '\ufdf2' + e
    words = [(fill[0], 0, 'f'), (L, 0, 'L'), (fill[1], 0, 'f'), (fill[2], 0, 'f'), (A, 0, 'A'), (fill[3], 0, 'f')]
    info['l'] = dict(line(f('r3r-lig.pdf'), words), L=L, A=A)
    # R3: a font without ToUnicode (the writer can't say which letters a glyph stands for: a picture), upright and with /Rotate 90
    T, words = names()
    for nm, rot in (('r3r-notu.pdf', 0), ('r3r-notu90.pdf', 90)):
        info[nm] = dict(line(f(nm), words, tu=False, rotate=rot, infl=2.4), T=T)
    json.dump(info, open(f('r3r.json'), 'w'))


def dark(orig, saved, x0, x1, y):
    """The share of dark pixels (under 60 of 255) in the boxes pdfium gives the original's characters between x0 and x1 near the baseline y"""
    import pypdfium2 as pdfium
    o = pdfium.PdfDocument(orig)[0]
    tp = o.get_textpage()
    boxes = []
    for i in range(tp.count_chars()):
        l, b, r, t = tp.get_charbox(i, loose=True)
        if x0 - 0.5 <= (l + r) / 2 <= x1 + 0.5 and b < y + 5 and t > y:
            boxes.append((l, b, r, t))
    s = pdfium.PdfDocument(saved)[0]
    rot = s.get_rotation()
    W, H = s.get_mediabox()[2], s.get_mediabox()[3]
    img = s.render(scale=4).to_pil().convert('L')
    n = bad = 0
    for l, b, r, t in boxes:
        box = (l, H - t, r, H - b) if rot == 0 else (b, l, t, r)
        px = list(img.crop(tuple(int(round(v * 4)) for v in box)).getdata())
        n += len(px)
        bad += sum(1 for v in px if v >= 60)
    print(json.dumps({'chars': len(boxes), 'dark': 1 - bad / max(1, n)}))


if __name__ == '__main__':
    if sys.argv[1] == 'make':
        make(sys.argv[2])
    elif sys.argv[1] == 'dark':
        dark(sys.argv[2], sys.argv[3], *map(float, sys.argv[4:7]))
    else:
        mkredact2.check(sys.argv[2], json.loads(sys.argv[3]) if len(sys.argv) > 3 else {})
