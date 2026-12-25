"""Fixtures for v1.9.1 fix round 10, group R (redaction): words set one by one on a slope with coordinates on a 0.1 pt grid (a non-embedded Arial),
pointed Hebrew lines whose next line starts with a letter drawn with its point, stacked sloping Hebrew lines, numbers and words that touch what is
redacted, names stacked at 12 pt leading, and a page with no text to hold recognized words.
Usage: python mk_r10r.py make outdir   (writes the PDFs and r10r.json, what the browser test uses)"""
import json, math, os, random, sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import testenv
import pikepdf
from pikepdf import Array, Dictionary, Name
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfgen import canvas
import mk_r8r

PH = mk_r8r.PH
LINE = ('The applicant named below was born in Haifa and moved to the city with her family; the passport was issued in May 1980 by Miriam Cohen')
# Arial's widths (AFM units) for the characters of LINE
AFM = dict(zip('abcdefghijklmnopqrstuvwxyz', [556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500]))
AFM.update({'T': 667, 'H': 722, 'M': 833, 'C': 722, ' ': 278, ';': 278})
AFM.update({c: 556 for c in '0123456789'})
HEB = ['שלום', 'ישראל', 'מנחם', 'תיק', 'כהן', 'דירה', 'רחוב', 'מספר', 'אישור', 'חתימה', 'בנק', 'לקוח', 'ירושלים', 'משפחה', 'תאריך', 'עבודה', 'חשבון', 'פקיד']


def slope(out):
    """Four 10 pt lines in Arial as many recognition layers name it (not embedded, its widths and descriptor), one upright Tm per word, each line 0.7
    degrees down to the right, the positions written on a 0.1 pt grid"""
    pdf = pikepdf.new()
    pdf.add_blank_page(page_size=(700, PH))
    desc = pdf.make_indirect(Dictionary(Type=Name.FontDescriptor, FontName=Name.ArialMT, Flags=32, FontBBox=[-665, -325, 2000, 1006], ItalicAngle=0,
                                        Ascent=905, Descent=-212, CapHeight=716, StemV=80))
    font = pdf.make_indirect(Dictionary(Type=Name.Font, Subtype=Name.TrueType, BaseFont=Name.ArialMT, Encoding=Name.WinAnsiEncoding, FirstChar=32,
                                        LastChar=126, Widths=Array([AFM.get(chr(c), 556) for c in range(32, 127)]), FontDescriptor=desc))
    body = 'BT /F1 10 Tf\n'
    for j in range(4):
        x = 45
        for w in LINE.split():
            y = round((700 - 40 * j - (x - 45) * math.tan(math.radians(0.7))) / 0.1) * 0.1
            body += '1 0 0 1 %.2f %.2f Tm (%s ) Tj\n' % (x, y, w)
            x += sum(AFM.get(c, 556) for c in w + ' ') * 10 / 1000
    pdf.pages[0].Contents = pdf.make_stream((body + 'ET').encode())
    pdf.pages[0].Resources = Dictionary(Font=Dictionary(F1=font))
    pdf.save(out)


def words(seed, n):
    r = random.Random(seed)
    return [r.choice(HEB) for _ in range(n)]


def visual(ws):
    """Logical words in the order a right-to-left line draws them, left to right"""
    return ' '.join(w[::-1] for w in ws[::-1])


def pointed(out):
    """Three flat Hebrew lines, 16 pt apart; lines 2 and 3 start (at the left) with a bet with its point as one glyph, mapped to two code points"""
    lines = [words(21 + j, 9) for j in range(3)]
    shown = [('' if j == 0 else 'בּ') + visual(ws) + ' ' for j, ws in enumerate(lines)]
    pdf = pikepdf.new()
    pdf.add_blank_page(page_size=(612, PH))
    font, h = mk_r8r.type0(pdf, shown)
    pdf.pages[0].Contents = pdf.make_stream(('BT /F1 10 Tf\n' + ''.join('1 0 0 1 45 %d Tm %s Tj\n' % (700 - 16 * j, h(s)) for j, s in enumerate(shown)) + 'ET').encode())
    pdf.pages[0].Resources = Dictionary(Font=Dictionary(F1=font))
    pdf.save(out)
    p = pikepdf.open(out, allow_overwriting_input=True)
    n = 0
    for f in p.objects:
        if isinstance(f, pikepdf.Stream) and b'beginbf' in f.read_bytes():
            d = f.read_bytes()
            d2 = d.replace(b'<FB31>', b'<05D105BC>')
            n += d != d2
            f.write(d2)
    assert n, 'no ToUnicode entry changed'
    p.save(out)
    return lines


def stacked_heb(out):
    """Four Hebrew lines at 12 pt leading, one upright Tm per word, each line 1 degree down; line 3 holds a word of its own near its left end"""
    lines = []
    for j in range(4):
        ws = (['אברהם'] if j == 1 else []) + words(j + 3, 19)
        if j == 2:
            ws[-2] = 'בית'
        lines.append(ws)
    pdf = pikepdf.new()
    pdf.add_blank_page(page_size=(612, PH))
    font, h = mk_r8r.type0(pdf, [' '.join(w) for w in lines] + [' '])
    wd = lambda s: pdfmetrics.stringWidth(s, 'D', 10)
    body = 'BT /F1 10 Tf\n'
    for j, ws in enumerate(lines):
        x = 45
        for w in visual(ws).split():
            body += '1 0 0 1 %.3f %.3f Tm %s Tj\n' % (x, 700 - 12 * j - (x - 45) * math.tan(math.radians(1)), h(w + ' '))
            x += wd(w + ' ')
    pdf.pages[0].Contents = pdf.make_stream((body + 'ET').encode())
    pdf.pages[0].Resources = Dictionary(Font=Dictionary(F1=font))
    pdf.save(out)
    return lines


def plain(out, lines, lead=20):
    """reportlab: lines in Carlito, each (x, text) or (x, text, size); 11 pt when no size is given"""
    c = canvas.Canvas(out, pagesize=(612, PH), pageCompression=0)
    for i, (x, s, *z) in enumerate(lines):
        c.setFont('C', z[0] if z else 11)
        c.drawString(x, 750 - lead * i, s)
    c.save()


def make(d):
    os.makedirs(d, exist_ok=True)
    f = lambda n: os.path.join(d, n)
    mk_r8r.make(d)  # r8r-many.pdf, six pages with a number each (row g)
    info = {}
    slope(f('r10r-slope.pdf'))
    info['ptd'] = pointed(f('r10r-ptd.pdf'))
    info['heb'] = stacked_heb(f('r10r-heb.pdf'))
    # a number, then the rest of a longer one with no space between, at twenty-four places, the sizes and lengths different (the rounding of the kept
    # quads depends on them: digits are all as wide as each other)
    nums = ['7%02d7' % i + '555'[:i % 4] for i in range(24)]
    rests = ['%dGBR' % (874 * 10 ** (i % 3) + 37 * i) for i in range(24)]
    info['nums'], info['rests'] = nums, rests
    every = ' | '.join(n + r for n, r in zip(nums, rests))
    assert all(every.count(t) == 1 for t in nums + rests), 'a number or its rest stands in two places'
    plain(f('r10r-ref.pdf'), [(40 + 7.3 * i, 'Ref ' + n + r + ' end', 8 + 0.3 * i) for i, (n, r) in enumerate(zip(nums, rests))], 24)
    # words with 'or' in them, one a line: the part before the 'or' ends where the 'or' begins. [the word, that part, what follows the 'or']
    parts = [(w, w.split('or')[0], w.split('or')[1]) for w in ('passport before visitor doctor harbor mirror tailor factory major minor tractor elevator '
             'monitor motor author editor sailor anchor vendor razor tutor color donor favor').split()]
    info['parts'] = parts
    plain(f('r10r-part.pdf'), [(40 + 7.3 * i, 'Item %d: %s noted' % (i + 1, w[0])) for i, w in enumerate(parts)], 24)
    plain(f('r10r-stack.pdf'), [(40, 'Oliver Finch lives at 4 Elm Road'), (40, 'Margaret Quill is his sister')], 12)
    info['finch'] = [40, 750, pdfmetrics.stringWidth('Oliver Finch', 'C', 11)]
    c = canvas.Canvas(f('r10r-blank.pdf'), pagesize=(612, PH), pageCompression=0)
    c.rect(20, 20, 40, 40)
    c.save()
    json.dump(info, open(f('r10r.json'), 'w'), ensure_ascii=False)


if __name__ == '__main__':
    make(sys.argv[2])
