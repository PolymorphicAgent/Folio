"""Fixtures for v1.9.1 fix round 11, group R (redaction): names over two runs on a sloping line (a wide gap, a font change), words stepping down a
line for a Mark text drag, a font with a tall ascent at tight leading, recognized words on a blank page, a drifting right-to-left line, two Latin lines
at 1.0 em leading, and reports on a saved tour page.
Usage: python mk_r11r.py make outdir   (writes the PDFs and r11r.json, what the browser test uses)
       python mk_r11r.py page file n   (the n-th page's images, curve operators and first image's box, as JSON)"""
import json, math, os, sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import testenv
import pikepdf
from pikepdf import Array, Dictionary, Name
from fontTools.ttLib import TTFont
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfgen import canvas
import mk_r1r
import mk_r8r

PW, PH = 612, 792
width = pdfmetrics.stringWidth


def page(out, c_draw):
    c = canvas.Canvas(out, pagesize=(PW, PH), pageCompression=0)
    c_draw(c)
    c.save()


def sloped(c, y0, parts, size, deg, gap=.35):
    """One upright Tm per word, on a line deg degrees down to the right; parts: (font, text, extra space after it in em). Returns each word's x."""
    x, at = 45, []
    for font, text, extra in parts:
        for w in text.split():
            c.setFont(font, size)
            c.drawString(x, round(y0 - (x - 45) * math.tan(math.radians(deg)), 2), w)
            at.append((w, x))
            x += width(w, font, size) + gap * size
        x += extra * size
    return at


def split_gap(out):
    """Carlito 11 pt: a wide gap inside the name, so PDF.js starts a new run"""
    def d(c):
        sloped(c, 700, [('C', 'Statement taken in Haifa from Miriam', .65), ('C', 'Anne Cohen on Monday morning', 0)], 11, 1.1)
        sloped(c, 686, [('C', 'The passport of the first applicant', .65), ('C', 'was lost in the harbour in May', 0)], 11, 1.1)
    page(out, d)


def split_font(out):
    """10 pt: 'Smith of Haifa' in Helvetica-Bold after regular text"""
    def d(c):
        sloped(c, 700, [('Helvetica', 'The witness who signed was Mr John', 0), ('Helvetica-Bold', 'Smith of Haifa', 0), ('Helvetica', 'and known here', 0)], 10, 1.0, .28)
        sloped(c, 684, [('Helvetica', 'The second page of the file is blank', 0)], 10, 1.0, .28)
    page(out, d)


def stepped(out, deg, lead):
    """One Helvetica line (Find's estimate measures it exactly), one upright Tm per word, deg degrees down: PDF.js keeps one run; 'Margaret Quill' starts about lead pt after the line start"""
    head = 'She had moved to the new house on Elm Road with her mother, her father and her elder'
    words = head.split()
    text = ''
    for w in words:
        text = (text + ' ' + w).strip()
        if width(text + ' ', 'Helvetica', 11) >= lead:
            break
    def d(c):
        x = 45
        for w in (text + ' Margaret Quill in June').split():
            c.setFont('Helvetica', 11)
            c.drawString(x, round(700 - (x - 45) * math.tan(math.radians(deg)), 2), w)
            x += width(w + ' ', 'Helvetica', 11)
    page(out, d)
    start = 45 + width(text + ' ', 'Helvetica', 11)
    return {'start': start, 'end': start + width('Margaret Quill', 'Helvetica', 11), 'deg': deg, 'head': text}


def tall(out):
    """Carlito in a Type0 font whose descriptor says ascent 1200 and descent -300 (1.5 em), three lines 8.2 pt apart at 11 pt (0.75 em
    leading), so a mark over one line covers over a third of the next but not its middle"""
    lines = ['Alpha bravo charlie delta echo', 'Foxtrot golf hotel india juliett', 'Kilo lima mike november oscar']
    t = TTFont(testenv.font('Carlito-Regular.ttf'))
    cm, order, hm, upm = t.getBestCmap(), t.getGlyphOrder(), t['hmtx'], t['head'].unitsPerEm
    chars = sorted(set(''.join(lines)))
    gid = {ch: order.index(cm[ord(ch)]) for ch in chars}
    wid = [round(hm[cm[ord(ch)]][0] * 1000 / upm) for ch in chars]
    pdf = pikepdf.new()
    pdf.add_blank_page(page_size=(PW, PH))
    data = open(testenv.font('Carlito-Regular.ttf'), 'rb').read()
    desc = pdf.make_indirect(Dictionary(Type=Name.FontDescriptor, FontName=Name('/AAAAAA+Tall'), Flags=32, FontBBox=[-500, -300, 1500, 1200],
                                        ItalicAngle=0, Ascent=1200, Descent=-300, CapHeight=700, StemV=80, FontFile2=pdf.make_stream(data, Length1=len(data))))
    W = Array([])
    for ch in chars:
        W.append(gid[ch])
        W.append(Array([wid[chars.index(ch)]]))
    cid = pdf.make_indirect(Dictionary(Type=Name.Font, Subtype=Name.CIDFontType2, BaseFont=Name('/AAAAAA+Tall'), CIDToGIDMap=Name.Identity,
                                       CIDSystemInfo=Dictionary(Registry=pikepdf.String('Adobe'), Ordering=pikepdf.String('Identity'), Supplement=0),
                                       FontDescriptor=desc, W=W))
    cmap = ('/CIDInit /ProcSet findresource begin 12 dict begin begincmap /CMapName /X def /CMapType 2 def 1 begincodespacerange <0000> <FFFF> '
            'endcodespacerange\n%d beginbfchar\n%s\nendbfchar\nendcmap CMapName currentdict /CMap defineresource pop end end'
            % (len(chars), '\n'.join('<%04X> <%04X>' % (gid[ch], ord(ch)) for ch in chars)))
    font = pdf.make_indirect(Dictionary(Type=Name.Font, Subtype=Name.Type0, BaseFont=Name('/AAAAAA+Tall'), Encoding=Name('/Identity-H'),
                                        DescendantFonts=Array([cid]), ToUnicode=pdf.make_stream(cmap.encode())))
    h = lambda s: '<' + ''.join('%04X' % gid[ch] for ch in s) + '>'
    pdf.pages[0].Contents = pdf.make_stream(('BT /F1 11 Tf\n' + ''.join('1 0 0 1 45 %.1f Tm %s Tj\n' % (700 - 8.2 * i, h(s)) for i, s in enumerate(lines)) + 'ET').encode())
    pdf.pages[0].Resources = Dictionary(Font=Dictionary(F1=font))
    pdf.save(out)
    return {'x': 45, 'w': sum(wid[chars.index(ch)] for ch in lines[0]) * 11 / 1000, 'lines': lines}


def drift(out):
    """A Hebrew line drawn visually in DejaVu with inflated widths on its last (rightmost) word, so Find's proportional estimate of the words before it
    lies to the right of them: left to right, the neighbour N, the word B the box goes over, two more, and the wide word"""
    N, B, F1, F2, WIDE = 'שלום', 'ירושלים', 'משפחה', 'תאריך', 'טטטטטטט'
    logical = [WIDE, F2, F1, B, N]
    vis = ' '.join(w[::-1] for w in logical[::-1])
    t = TTFont(testenv.font('DejaVuSans.ttf'))
    cm, order, hm, upm = t.getBestCmap(), t.getGlyphOrder(), t['hmtx'], t['head'].unitsPerEm
    chars = sorted(set(vis))
    gid = {c: order.index(cm[ord(c)]) for c in chars}
    wid = [round(hm[cm[ord(c)]][0] * 1000 / upm) if c != 'ט' else 4500 for c in chars]
    pdf = pikepdf.new()
    pdf.add_blank_page(page_size=(PW, PH))
    font = mk_r1r.type0(pdf, [gid[c] for c in chars], chars, wid)
    pdf.pages[0].Contents = pdf.make_stream(('BT /F1 11 Tf 1 0 0 1 45 700 Tm <%s> Tj ET' % ''.join('%04X' % gid[c] for c in vis)).encode())
    pdf.pages[0].Resources = Dictionary(Font=Dictionary(F1=font))
    pdf.save(out)
    w = lambda s: sum(wid[chars.index(c)] for c in s) * 11 / 1000
    x = 45 + w(N[::-1] + ' ')
    return {'N': N, 'B': B, 'bx': x, 'bw': w(B[::-1]), 'others': [F1, F2, N]}


def stacked(out):
    """Carlito 11 pt, two lines at 1.0 em leading with the same start, so the two words stand one above the other"""
    a, b = 'The holder Finch signs', 'The holder Quill signs'
    def d(c):
        c.setFont('C', 11)
        c.drawString(40, 750, a)
        c.drawString(40, 739, b)
    page(out, d)
    return {'x': 40 + width('The holder ', 'C', 11), 'w': width('Finch', 'C', 11), 'base': PH - 750}


def blank(out):
    page(out, lambda c: c.rect(20, 20, 40, 40))


def make(d):
    os.makedirs(d, exist_ok=True)
    f = lambda n: os.path.join(d, n)
    mk_r8r.make(d)  # r8r-many.pdf (the locked bar)
    info = {}
    split_gap(f('r11r-gap.pdf'))
    split_font(f('r11r-font.pdf'))
    info['step10'] = stepped(f('r11r-step10.pdf'), 1.0, 235)
    info['step07'] = stepped(f('r11r-step07.pdf'), 0.7, 330)
    info['tall'] = tall(f('r11r-tall.pdf'))
    info['drift'] = drift(f('r11r-drift.pdf'))
    info['stack'] = stacked(f('r11r-stack.pdf'))
    blank(f('r11r-blank.pdf'))
    json.dump(info, open(f('r11r.json'), 'w'), ensure_ascii=False)


def report(path, n):
    pdf = pikepdf.open(path)
    pg = pdf.pages[n]
    xo = pg.obj.get('/Resources', {}).get('/XObject', {})
    images = [str(k) for k, v in xo.items() if v.get('/Subtype') == '/Image']
    curves, box, stack, ctm = 0, None, [], (1, 0, 0, 1, 0, 0)
    mul = lambda m, c: (m[0] * c[0] + m[1] * c[2], m[0] * c[1] + m[1] * c[3], m[2] * c[0] + m[3] * c[2], m[2] * c[1] + m[3] * c[3],
                        m[4] * c[0] + m[5] * c[2] + c[4], m[4] * c[1] + m[5] * c[3] + c[5])
    drawn = []
    for ins in pikepdf.parse_content_stream(pg):
        op = str(ins.operator)
        if op == 'q':
            stack.append(ctm)
        elif op == 'Q':
            ctm = stack.pop()
        elif op == 'cm':
            ctm = mul(tuple(float(v) for v in ins.operands), ctm)
        elif op == 'c':
            curves += 1
        elif op == 'Do' and str(ins.operands[0]) in images:
            drawn.append(str(ins.operands[0]))
            xs = [ctm[4], ctm[4] + ctm[0]]
            ys = [ctm[5], ctm[5] + ctm[3]]
            box = box or [min(xs), min(ys), max(xs), max(ys)]
    print(json.dumps({'images': len(images), 'drawn': len(drawn), 'curves': curves, 'box': box}))


if __name__ == '__main__':
    if sys.argv[1] == 'make':
        make(sys.argv[2])
    else:
        report(sys.argv[2], int(sys.argv[3]))
