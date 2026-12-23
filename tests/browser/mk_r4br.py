"""Fixture for v1.9.1 fix round 4b, group R (redaction), made with pikepdf and fontTools.
Usage: python mk_r4br.py make outdir   (writes the PDF and r4br.json, the positions the browser test uses)
       python mk_r4br.py check file [spec]   (mkredact2's check: pdfium's text per page, images, fields, the dark boxes)"""
import json, os, sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pikepdf
import mkredact2
import mk_r1r
import mk_r4r

SIZE, PH, Y, INFL = mk_r4r.SIZE, mk_r4r.PH, mk_r4r.Y, mk_r4r.INFL
T, FILL = mk_r4r.T, mk_r4r.FILL
cm, order, hm, upm = mk_r4r.cm, mk_r4r.order, mk_r4r.hm, mk_r4r.upm
COMMA = '\u060c'


def make(d):
    """One line, three text objects in logical order: the run on the right (four words with inflated /W, then the target, leftmost on the page), the Arabic
    comma in a second font right against the target, and the run on the left (words with the target twice more, without a comma)."""
    os.makedirs(d, exist_ok=True)
    runs = [[(w, 1) for w in FILL[:4]] + [(T, 0)], None, [(FILL[4], 0), (T, 0), (FILL[5], 0), (FILL[6], 0), (T, 0), (FILL[7], 0)]]
    chars = sorted(set(''.join(w for r in runs if r for w, _ in r)))
    gid = {c: order.index(cm[ord(c)]) for c in chars + [COMMA]}
    big = set(c for w, b in runs[0] if b for c in w)
    wid = {c: int(round(hm[cm[ord(c)]][0] * 1000 / upm * (INFL if c in big else 1))) for c in chars + [COMMA]}
    pdf = pikepdf.new()
    f1 = mk_r1r.type0(pdf, [gid[c] for c in chars], chars, [wid[c] for c in chars])
    f2 = mk_r1r.type0(pdf, [gid[COMMA]], [COMMA], [wid[COMMA]])
    size = lambda s: sum(wid[c] for c in s) * SIZE / 1000
    gap = 0.24 * SIZE
    width = lambda r: sum(size(w) for w, _ in r) + gap * (len(r) - 1)
    xl = 40
    xc = xl + width(runs[2]) + gap
    xr = xc + size(COMMA)
    cs, words = '', []
    for font, x, r in (('/F1', xr, runs[0]), ('/F2', xc, [(COMMA, 0)]), ('/F1', xl, runs[2])):
        parts, cur = [], x
        for i, (w, _) in enumerate(reversed(r)):
            v = w[::-1]
            words.append({'x0': cur, 'x1': cur + size(v), 'vis': v, 'role': 'C' if w == COMMA else 'T' if w == T else 'f', 'run': 'right' if x == xr else 'left'})
            parts.append('<%s>' % ''.join('%04X' % gid[c] for c in v))
            cur += size(v) + gap
            if i < len(r) - 1:
                parts.append('-240')
        cs += 'BT\n%s %d Tf 1 0 0 1 %.3f %d Tm [%s] TJ\nET\n' % (font, SIZE, x, Y, ' '.join(parts))
    pdf.add_blank_page(page_size=(int(xr + width(runs[0])) + 60, PH))
    page = pdf.pages[0]
    page.Contents = pdf.make_stream(cs.encode())
    page.Resources = pikepdf.Dictionary(Font=pikepdf.Dictionary(F1=f1, F2=f2))
    pdf.save(os.path.join(d, 'r4br.pdf'))
    json.dump({'T': T, 'comma': COMMA, 'file': 'r4br.pdf', 'words': words}, open(os.path.join(d, 'r4br.json'), 'w'))


if __name__ == '__main__':
    if sys.argv[1] == 'make':
        make(sys.argv[2])
    else:
        mkredact2.check(sys.argv[2], json.loads(sys.argv[3]) if len(sys.argv) > 3 else {})
