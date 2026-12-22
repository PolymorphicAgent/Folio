"""Fixtures for v1.9.1 fix round 1, group R (redaction), made with pikepdf and fontTools.
Usage: python mk_r1r.py make outdir   (writes the PDFs and r1r.json, the positions the browser test marks)
       python mk_r1r.py check file [spec]   (mkredact2's check: pdfium's text per page, images, fields, the dark boxes)"""
import json, os, sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import testenv
import pikepdf
from pikepdf import Dictionary, Name, Array
from fontTools.ttLib import TTFont
import mkredact2

PW, PH = 612, 792
SIZE = 16


def blank(pdf):
    pdf.add_blank_page(page_size=(PW, PH))
    return pdf.pages[-1]


def type0(pdf, gids, chars, widths, enc='/Identity-H'):
    src = testenv.font('DejaVuSans.ttf')
    ff = pdf.make_stream(open(src, 'rb').read())
    ff.Length1 = os.path.getsize(src)
    desc = pdf.make_indirect(Dictionary(Type=Name.FontDescriptor, FontName=Name.DejaVuSans, Flags=4, FontBBox=Array([-1021, -463, 1793, 1232]),
                                        ItalicAngle=0, Ascent=928, Descent=-236, CapHeight=729, StemV=80, FontFile2=ff))
    bf = ['<%04X> <%04X>' % (g, ord(ch)) for g, ch in zip(gids, chars)]
    tu = pdf.make_stream(('/CIDInit /ProcSet findresource begin 12 dict begin begincmap /CMapName /Adobe-Identity-UCS def /CMapType 2 def '
                          '1 begincodespacerange <0000> <FFFF> endcodespacerange %d beginbfchar %s endbfchar endcmap CMapName currentdict /CMap defineresource pop end end'
                          % (len(bf), ' '.join(bf))).encode())
    d = dict(Type=Name.Font, Subtype=Name.CIDFontType2, BaseFont=Name.DejaVuSans,
             CIDSystemInfo=Dictionary(Registry='Adobe', Ordering='Identity', Supplement=0), FontDescriptor=desc, CIDToGIDMap=Name.Identity, DW=1000)
    if widths:
        d['W'] = Array([x for g, w in zip(gids, widths) for x in (g, Array([w]))])
    cid = pdf.make_indirect(Dictionary(**d))
    return pdf.make_indirect(Dictionary(Type=Name.Font, Subtype=Name.Type0, BaseFont=Name.DejaVuSans, Encoding=Name(enc), DescendantFonts=Array([cid]), ToUnicode=tu))


def arabic(out, per_glyph):
    """Presentation forms in visual order, word gaps written as TJ numbers (-240), no space glyphs (as file 09 does), and a line below with tight leading.
    per_glyph: one Tj per glyph at the same positions."""
    tt = TTFont(testenv.font('DejaVuSans.ttf'))
    cm, order, hm = tt.getBestCmap(), tt.getGlyphOrder(), tt['hmtx']
    upm = tt['head'].unitsPerEm
    ok = [chr(c) for c in range(0xFE80, 0xFEFC) if ord(chr(c)) in cm]
    mk = lambda i: ''.join(ok[i + k] for k in range(5))
    line1 = [mk(i) for i in range(0, 45, 5)]
    line2 = [mk(i) for i in range(45, 70, 5)]
    chars = sorted(set(''.join(line1 + line2)))
    gid = {c: order.index(cm[ord(c)]) for c in chars}
    wid = {c: int(round(hm[cm[ord(c)]][0] * 1000 / upm)) for c in chars}
    pdf = pikepdf.new()
    font = type0(pdf, [gid[c] for c in chars], chars, [wid[c] for c in chars])
    page = blank(pdf)
    x0, ys = 72, (700, 683)
    cs, pos = 'BT\n', []
    for ws, y in ((line1, ys[0]), (line2, ys[1])):
        row, x = [], x0
        if per_glyph:
            for w in ws:
                x1 = x
                for c in w:
                    cs += '/F1 %d Tf 1 0 0 1 %.4f %d Tm <%04X> Tj\n' % (SIZE, x, y, gid[c])
                    x += wid[c] * SIZE / 1000
                row.append([x1, x, w])
                x += 0.24 * SIZE
        else:
            parts = []
            for i, w in enumerate(ws):
                x1 = x
                x += sum(wid[c] for c in w) * SIZE / 1000
                row.append([x1, x, w])
                parts.append('<%s>' % ''.join('%04X' % gid[c] for c in w))
                if i < len(ws) - 1:
                    parts.append('-240')
                    x += 0.24 * SIZE
            cs += '/F1 %d Tf 1 0 0 1 %d %d Tm [%s] TJ\n' % (SIZE, x0, y, ' '.join(parts))
        pos.append({'y': y, 'words': row})
    cs += 'ET\n'
    page.Contents = pdf.make_stream(cs.encode())
    page.Resources = Dictionary(Font=Dictionary(F1=font))
    pdf.save(out)
    return {'size': SIZE, 'lines': pos}


def latin(out):
    """Two Courier lines of 14 pt on a 16 pt leading: the same columns hold the words BETA (line 1) and EPSI (line 2)."""
    pdf = pikepdf.new()
    font = pdf.make_indirect(Dictionary(Type=Name.Font, Subtype=Name.Type1, BaseFont=Name.Courier))
    page = blank(pdf)
    page.Contents = pdf.make_stream(b'BT /F1 14 Tf 100 700 Td (AAAA BETA CCCC) Tj ET\nBT /F1 14 Tf 100 684 Td (DDDD EPSI FFFF) Tj ET\n')
    page.Resources = Dictionary(Font=Dictionary(F1=font))
    pdf.save(out)
    return {'x0': 100, 'adv': 8.4, 'size': 14, 'y': [700, 684]}


def vert_tc(out):
    """The wave 2 column of ten letters (Identity-V, no widths) with -10 Tc: its glyphs stand 30 pt apart."""
    tt = TTFont(testenv.font('DejaVuSans.ttf'))
    cm, order = tt.getBestCmap(), tt.getGlyphOrder()
    letters = 'ABCDEFGHIJ'
    gids = [order.index(cm[ord(c)]) for c in letters]
    pdf = pikepdf.new()
    font = type0(pdf, gids, letters, None, '/Identity-V')
    page = blank(pdf)
    page.Contents = pdf.make_stream(('BT /F1 20 Tf -10 Tc 300 700 Td <%s> Tj ET\n' % ''.join('%04X' % g for g in gids)).encode())
    page.Resources = Dictionary(Font=Dictionary(F1=font))
    pdf.save(out)
    return {'x': 300, 'top': 700, 'step': 30}


def make(d):
    os.makedirs(d, exist_ok=True)
    info = {'a': arabic(os.path.join(d, 'r1r-ar-tj.pdf'), False), 'g': arabic(os.path.join(d, 'r1r-ar-glyph.pdf'), True),
            'l': latin(os.path.join(d, 'r1r-latin.pdf')), 'v': vert_tc(os.path.join(d, 'r1r-vert-tc.pdf'))}
    json.dump(info, open(os.path.join(d, 'r1r.json'), 'w'))


if __name__ == '__main__':
    if sys.argv[1] == 'make':
        make(sys.argv[2])
    else:
        mkredact2.check(sys.argv[2], json.loads(sys.argv[3]) if len(sys.argv) > 3 else {})
