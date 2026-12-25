"""Fixtures for v1.9.1 fix round 5, group R (redaction), made with pikepdf and fontTools.
Usage: python mk_r5r.py make outdir   (writes the PDFs and r5r.json, the words the browser test uses)
       python mk_r5r.py check file [spec]   (mkredact2's check: pdfium's text per page, images, fields, the dark boxes)"""
import json, os, sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import testenv
import pikepdf
from pikepdf import Array, Dictionary, Name
from fontTools.ttLib import TTFont
import mkredact2
import mk_r1r
import mk_r3r
import mk_r4w

SIZE, Y = 11, 700
tt = TTFont(testenv.font('DejaVuSans.ttf'))
cm, order, hm, upm = tt.getBestCmap(), tt.getGlyphOrder(), tt['hmtx'], tt['head'].unitsPerEm


def line(out, visual):
    """One line in one run (one Tj, spaces as space glyphs), in visual order, the widths right: PDF.js makes it one left-to-right item"""
    chars = sorted(set(visual))
    gid = {c: order.index(cm[ord(c)]) for c in chars}
    wid = {c: int(round(hm[cm[ord(c)]][0] * 1000 / upm)) for c in chars}
    pdf = pikepdf.new()
    font = mk_r1r.type0(pdf, [gid[c] for c in chars], chars, [wid[c] for c in chars])
    w = sum(wid[c] for c in visual) * SIZE / 1000
    pdf.add_blank_page(page_size=(max(612, int(w) + 80), 792))
    page = pdf.pages[0]
    page.Contents = pdf.make_stream(('BT /F1 %d Tf 1 0 0 1 40 %d Tm <%s> Tj ET\n' % (SIZE, Y, ''.join('%04X' % gid[c] for c in visual))).encode())
    page.Resources = Dictionary(Font=Dictionary(F1=font))
    pdf.save(out)


def extent(visual, word):
    """[x0, x1] of the word as line() draws it: its first occurrence in the visual string, from 40, with the same whole-unit widths"""
    w = lambda s: sum(int(round(hm[cm[ord(c)]][0] * 1000 / upm)) for c in s) * SIZE / 1000
    at = visual.index(word)
    return [40 + w(visual[:at]), 40 + w(visual[:at]) + w(word)]


def encoding(out, enc, widths=None):
    """Round 4's group W case (a) (mk_r4w.py): a name over forty dots in Helvetica without ToUnicode, the font's /Encoding replaced by `enc`"""
    N, lab = mk_r3r.pick(4, 0, 3)
    dot, x = mk_r4w.DOT, 40
    end = x + 40 * dot
    words = [(N, x + (40 * dot - mk_r4w.width(N)) / 2), (lab[0], end + 0.3), (lab[1], end + 0.3 + mk_r4w.width(lab[0]) + 0.6 * mk_r3r.SIZE)]
    info = mk_r4w.page(out, '/WinAnsiEncoding', [('.' * 40, x)], words, {'T': N, 'file': os.path.basename(out)})
    with pikepdf.open(out, allow_overwriting_input=True) as pdf:
        f2 = pdf.pages[0].Resources.Font.F2
        f2.Encoding = enc
        if widths:
            f2.FirstChar, f2.LastChar, f2.Widths = widths[0], widths[0] + len(widths[1]) - 1, Array(widths[1])
        pdf.save(out)
    return info


def make(d):
    os.makedirs(d, exist_ok=True)
    f = lambda n: os.path.join(d, n)
    # logical order; a right-to-left stretch is drawn as its characters reversed, a number to the right of it stands as it is
    abr, itz, kohen, sara, levi, num = 'אברהם', 'יצחק', 'כהן', 'שרה', 'לוי', '123456789012'
    r = lambda s: s[::-1]
    info = {'lines': {
        'a': {'file': 'r5r-a.pdf', 'words': [abr, itz, kohen]},
        'b': {'file': 'r5r-b.pdf', 'words': [sara, levi]},
        'c': {'file': 'r5r-c.pdf', 'words': [sara, kohen], 'num': num},
        'g': {'file': 'r5r-guard.pdf'}}}
    A = 'The report was signed by David Levi (%s) on behalf of the company in March of that year.' % r(' '.join([abr, itz, kohen]))
    G = 'The next meeting is planned for the spring of 2041 in the old library hall.'
    line(f('r5r-a.pdf'), A)
    line(f('r5r-b.pdf'), 'Sarah Cohen, %s, was present at the meeting.' % r(sara + ' ' + levi))
    line(f('r5r-c.pdf'), 'The claim was filed for %s %s under the policy of the insurer that year.' % (r(sara + ' ' + kohen), num))
    line(f('r5r-guard.pdf'), G)
    info['lines']['a']['ext'] = {w: extent(A, w) for w in ('Levi', 'behalf')}
    info['lines']['g']['ext'] = {w: extent(G, w) for w in ('meeting', '2041')}
    # R4: /Encoding as a dictionary: a code no run uses renamed; the period's code renamed to a letter (the same width, so the glyphs stay where they were)
    info['enc'] = {
        'i': encoding(f('r5r-base.pdf'), Dictionary(Type=Name.Encoding, BaseEncoding=Name.WinAnsiEncoding, Differences=Array([65, Name.Adieresis]))),
        'ii': encoding(f('r5r-dot.pdf'), Dictionary(Type=Name.Encoding, BaseEncoding=Name.WinAnsiEncoding, Differences=Array([46, Name.a])), (46, [278]))}
    json.dump(info, open(f('r5r.json'), 'w'), ensure_ascii=False)


if __name__ == '__main__':
    if sys.argv[1] == 'make':
        make(sys.argv[2])
    else:
        mkredact2.check(sys.argv[2], json.loads(sys.argv[3]) if len(sys.argv) > 3 else {})
