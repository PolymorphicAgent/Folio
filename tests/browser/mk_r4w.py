"""Fixtures for v1.9.1 fix round 4, group W (the writer: WinAnsi and MacRoman fonts without ToUnicode are read), made with pikepdf and fontTools.
Usage: python mk_r4w.py make outdir   (writes the PDFs and r4w.json, the positions the browser test uses)
The check of a saved file is mk_r3r.py's (python mk_r3r.py check file)."""
import json, os, sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pikepdf
from pikepdf import Dictionary, Name
import mk_r1r
import mk_r3r
from mk_r3r import SIZE, Y, PW, PH

DOT, DIGIT = 278 * SIZE / 1000, 556 * SIZE / 1000  # Helvetica's full stop and digits


def width(w):
    return sum(mk_r3r.real(c) for c in w) * SIZE / 1000


def page(out, enc, runs, words, head):
    """A page with `words` (logical word, x) in a Type0 font with ToUnicode, and `runs` (text, x) in Helvetica with `enc` and no ToUnicode, written first"""
    chars = sorted(set(''.join(w for w, _ in words)))
    gid = {c: mk_r3r.order.index(mk_r3r.glyph(c)) for c in chars}
    pdf = pikepdf.new()
    f1 = mk_r1r.type0(pdf, [gid[c] for c in chars], chars, [int(round(mk_r3r.real(c))) for c in chars])
    f2 = pdf.make_indirect(Dictionary(Type=Name.Font, Subtype=Name.Type1, BaseFont=Name.Helvetica, Encoding=Name(enc)))
    pdf.add_blank_page(page_size=(PW, PH))
    p = pdf.pages[0]
    cs = ''.join('BT /F2 %d Tf 1 0 0 1 %.3f %d Tm (%s) Tj ET\n' % (SIZE, x, Y, t) for t, x in runs)
    row = []
    for w, x in words:
        v = w[::-1]
        cs += 'BT /F1 %d Tf 1 0 0 1 %.3f %d Tm <%s> Tj ET\n' % (SIZE, x, Y, ''.join('%04X' % gid[c] for c in v))
        row.append({'x0': x, 'x1': x + width(v), 'vis': v})
    p.Contents = pdf.make_stream(cs.encode())
    p.Resources = Dictionary(Font=Dictionary(F1=f1, F2=f2))
    pdf.save(out)
    return dict(head, words=row)


def make(d):
    os.makedirs(d, exist_ok=True)
    f = lambda n: os.path.join(d, n)
    N, lab = mk_r3r.pick(4, 0, 3)
    info = {}
    # (a) and (c): forty dots as one run, the name typed over their middle as its own item, a label word right against the dots
    x_dots = 40
    end = x_dots + 40 * DOT
    words = [(N, x_dots + (40 * DOT - width(N)) / 2), (lab[0], end + 0.3), (lab[1], end + 0.3 + width(lab[0]) + 0.6 * SIZE)]
    for key, nm, enc in (('a', 'r4w-win.pdf', '/WinAnsiEncoding'), ('c', 'r4w-mac.pdf', '/MacRomanEncoding')):
        info[key] = page(f(nm), enc, [('.' * 40, x_dots)], words, {'T': N, 'file': nm})
    # (b): a contents line: '17' and forty dots in one run, right against the word; another word further right
    x = 40
    end = x + 2 * DIGIT + 40 * DOT
    words = [(N, end), (lab[0], end + width(N) + 0.6 * SIZE)]
    info['b'] = page(f('r4w-toc.pdf'), '/WinAnsiEncoding', [('17' + '.' * 40, x)], words, {'T': N, 'file': 'r4w-toc.pdf'})
    json.dump(info, open(f('r4w.json'), 'w'))


if __name__ == '__main__':
    make(sys.argv[2])
