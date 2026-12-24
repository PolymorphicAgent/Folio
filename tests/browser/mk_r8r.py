"""Fixtures for v1.9.1 fix round 8, group R (redaction): lines whose Find estimate drifts off the drawn glyphs (a Carlito or DejaVu line, spacing
operators, a form with a /Matrix, a turned line), the text PDF.js 3.11 measures wrongly (soft hyphens, a decomposed ToUnicode, Tw on a two-byte space,
pointed Hebrew), right-to-left words in left-to-right lines, an operator list cut short, picture pages and pages past Find.KEEP.
Usage: python mk_r8r.py make outdir   (writes the PDFs and r8r.json, the words the browser test uses)"""
import io, json, math, os, re, sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import testenv
import pikepdf
from pikepdf import Array, Dictionary, Name, String
from fontTools.ttLib import TTFont
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont as RLFont
from reportlab.pdfgen import canvas
import mk_r1r

CARLITO = testenv.font('Carlito-Regular.ttf')
DEJAVU = testenv.font('DejaVuSans.ttf')
pdfmetrics.registerFont(RLFont('C', CARLITO))
pdfmetrics.registerFont(RLFont('D', DEJAVU))
PW, PH = 612, 792
NUM = 'SOCIAL SECURITY NUMBER: 482-91-5533 (applicant), born in Haifa.'
LI = 'PATIENT IDENTIFICATION NUMBER AND FULL NAME: Li Wei, admitted with a broken wrist.'


def draw(out, lines, font='C', size=11):
    """reportlab: one string per line, 40 pt apart"""
    c = canvas.Canvas(out, pagesize=(PW, PH), pageCompression=0)
    y = 750
    for s in lines:
        c.setFont(font, size)
        c.drawString(40, y, s)
        y -= 40
    c.save()


def simple_font(pdf, path=CARLITO):
    """A WinAnsi TrueType font with the whole file embedded and no ToUnicode: one byte a character, so Tw works on the space"""
    t = TTFont(path)
    cm, hm, upm = t.getBestCmap(), t['hmtx'], t['head'].unitsPerEm
    data = open(path, 'rb').read()
    ff = pdf.make_stream(data, Length1=len(data))
    desc = pdf.make_indirect(Dictionary(Type=Name.FontDescriptor, FontName=Name.Carlito, Flags=32, FontBBox=[-500, -300, 1500, 1000], ItalicAngle=0,
                                        Ascent=750, Descent=-250, CapHeight=630, StemV=80, FontFile2=ff))
    widths = [round(hm[cm[c]][0] * 1000 / upm) if c in cm else 0 for c in range(32, 127)]
    return pdf.make_indirect(Dictionary(Type=Name.Font, Subtype=Name.TrueType, BaseFont=Name.Carlito, Encoding=Name.WinAnsiEncoding, FirstChar=32,
                                        LastChar=126, Widths=Array(widths), FontDescriptor=desc))


def raw(out, body, res_of):
    pdf = pikepdf.new()
    pdf.add_blank_page(page_size=(PW, PH))
    res = res_of(pdf)
    pdf.pages[0].Contents = pdf.make_stream(body(pdf, res).encode('latin-1'))
    pdf.pages[0].Resources = res
    pdf.save(out)


def spacing(out):
    """A TJ-kerned line, a Tc line, a Tw line, a Tz line, the same in a form with a /Matrix, and a turned line: one target word in the middle of each"""
    lab = 'PATIENT IDENTIFICATION NUMBER AND FULL NAME: '
    lines = {
        'tj': 'BT /F1 11 Tf 40 750 Td [(%s) -90 (alpha ) 120 (Zo ) -60 (omega close)] TJ ET\n' % lab,
        'tc': 'BT /F1 11 Tf 40 710 Td 0.6 Tc (%sbravo Qu delta end) Tj 0 Tc ET\n' % lab,
        'tw': 'BT /F1 11 Tf 40 670 Td 3 Tw (%secho Yo foxtrot) Tj 0 Tw ET\n' % lab,
        'tz': 'BT /F1 11 Tf 40 630 Td 80 Tz (%sgolf Ju hotel illicit) Tj 100 Tz ET\n' % lab,
    }
    def res_of(pdf):
        f = simple_font(pdf)
        form = pdf.make_stream(('BT /F1 11 Tf 40 100 Td (%sindia Vq kilo illicit) Tj ET' % lab).encode(), Type=Name.XObject, Subtype=Name.Form,
                               BBox=[30, 90, 420, 115], Matrix=[1.1, 0, 0, 1.1, 0, 440], Resources=Dictionary(Font=Dictionary(F1=f)))
        return Dictionary(Font=Dictionary(F1=f), XObject=Dictionary(Fm=form))
    a = math.radians(30)
    turned = 'BT /F1 11 Tf %.5f %.5f %.5f %.5f 100 200 Tm (%slima Xy november) Tj ET\n' % (math.cos(a), math.sin(a), -math.sin(a), math.cos(a), lab)
    raw(out, lambda pdf, res: ''.join(lines.values()) + '/Fm Do\n' + turned, res_of)
    w = lambda s: pdfmetrics.stringWidth(s, 'C', 11)
    x0 = 1.1 * (40 + w(lab + 'india '))
    return {'formbox': [x0, x0 + 1.1 * w('Vq')], 'tj': ['Zo', 'alpha', 'omega'], 'tc': ['Qu', 'bravo', 'delta'], 'tw': ['Yo', 'echo', 'foxtrot'],
            'tz': ['Ju', 'golf', 'hotel'], 'form': ['Vq', 'india', 'kilo'], 'turned': ['Xy', 'lima', 'november']}


def decomposed(out):
    """'e acute' as two characters (base and combining mark) in the ToUnicode: PDF.js takes the glyph for a nonspacing mark, which has no width in its text"""
    draw(out, ['Résumé numéro hélé 482915'])
    p = pikepdf.open(out, allow_overwriting_input=True)
    n = 0
    for f in p.objects:
        if isinstance(f, pikepdf.Stream) and b'beginbf' in f.read_bytes():
            d = f.read_bytes()
            d2 = re.sub(rb'<00E9>', b'<00650301>', d)
            n += d != d2
            f.write(d2)
    assert n, 'no ToUnicode entry changed'
    p.save(out)


def type0(pdf, texts, extra=()):
    """mk_r1r's Type0 DejaVu font with the characters of the texts and their real widths; extra: {character: its ToUnicode text}"""
    t = TTFont(DEJAVU)
    cm, order, hm, upm = t.getBestCmap(), t.getGlyphOrder(), t['hmtx'], t['head'].unitsPerEm
    chars = sorted(set(''.join(texts)))
    gid = {c: order.index(cm[ord(c)]) for c in chars}
    wid = [round(hm[cm[ord(c)]][0] * 1000 / upm) for c in chars]
    font = mk_r1r.type0(pdf, [gid[c] for c in chars], chars, wid)
    return font, lambda s: '<' + ''.join('%04X' % gid[c] for c in s) + '>'


def twobyte_tw(out):
    """A Type0 line with Tw 2.5: the canvas and the spec add it only for a one-byte 32, getTextContent for every space"""
    line = 'The holder of this lease is Margaret Quill today'
    pdf = pikepdf.new()
    pdf.add_blank_page(page_size=(PW, PH))
    font, h = type0(pdf, [line])
    pdf.pages[0].Contents = pdf.make_stream(('BT /F1 11 Tf 2.5 Tw 40 750 Td %s Tj ET' % h(line)).encode())
    pdf.pages[0].Resources = Dictionary(Font=Dictionary(F1=font))
    pdf.save(out)


def pointed(out):
    """A Hebrew line drawn visually whose bet and shin glyphs stand for the letter with its point (ToUnicode: letter and mark), as fonts with pointed
    letters write it: PDF.js takes such a glyph for a nonspacing mark"""
    line = 'בני כהן ביקש שבוע בבית שבת של דוד ברק'
    draw(out, [line[::-1]], 'D')
    p = pikepdf.open(out, allow_overwriting_input=True)
    n = 0
    for f in p.objects:
        if isinstance(f, pikepdf.Stream) and b'beginbf' in f.read_bytes():
            d = f.read_bytes()
            d2 = re.sub(rb'<05D1>', b'<05D105BC>', re.sub(rb'<05E9>', b'<05E905C1>', d))
            n += d != d2
            f.write(d2)
    assert n, 'no ToUnicode entry changed'
    p.save(out)


def rtl_lines(out, lines):
    """Each line one Tj of a Type0 DejaVu font (the right-to-left words already in visual order), 30 pt apart, a wide page"""
    pdf = pikepdf.new()
    w = 40 + max(pdfmetrics.stringWidth(s, 'D', 11) for s in lines) + 40
    pdf.add_blank_page(page_size=(max(PW, int(w)), PH))
    font, h = type0(pdf, lines)
    body = ''.join('BT /F1 11 Tf 1 0 0 1 40 %d Tm %s Tj ET\n' % (750 - 30 * i, h(s)) for i, s in enumerate(lines))
    pdf.pages[0].Contents = pdf.make_stream(body.encode())
    pdf.pages[0].Resources = Dictionary(Font=Dictionary(F1=font))
    pdf.save(out)


def cut(out):
    """A bad operator ('/Pattern cs /P9 scn': PDF.js 3.11's operator list ends there, with no error), then a Latin line and a line with Hebrew"""
    r = lambda s: s[::-1]
    before = 'A line before the damage.'
    latin = 'PATIENT IDENTIFICATION NUMBER AND FULL NAME: Zo, the clerk will sign it later.'
    mixed = 'PATIENT IDENTIFICATION NUMBER AND FULL NAME: ' + r('\u05d3\u05d5\u05d3') + ' wrote Vq about the lease.'
    pdf = pikepdf.new()
    pdf.add_blank_page(page_size=(PW, PH))
    font, h = type0(pdf, [before, latin, mixed])
    body = 'BT /F1 11 Tf 40 750 Td %s Tj ET\n/Pattern cs /P9 scn\n' % h(before)
    body += 'BT /F1 11 Tf 40 720 Td %s Tj ET\nBT /F1 11 Tf 40 690 Td %s Tj ET\n' % (h(latin), h(mixed))
    pdf.pages[0].Contents = pdf.make_stream(body.encode())
    pdf.pages[0].Resources = Dictionary(Font=Dictionary(F1=font))
    pdf.save(out)


def pictures(out, n=16):
    """n pages with a picture of their own and a line with Hebrew in it"""
    from PIL import Image
    from reportlab.lib.utils import ImageReader
    c = canvas.Canvas(out, pagesize=(PW, PH))
    for i in range(n):
        im = Image.new('RGB', (200, 200), ((i * 40) % 255, 120, 200))
        b = io.BytesIO()
        im.save(b, 'PNG')
        b.seek(0)
        c.drawImage(ImageReader(b), 100, 300, 300, 300)
        c.setFont('D', 11)
        c.drawString(40, 750, 'Page %d: ' % i + 'דוד'[::-1] + ' signs for the Kestrel lease.')
        c.showPage()
    c.save()


def many(out, n=6):
    c = canvas.Canvas(out, pagesize=(PW, PH))
    for i in range(n):
        c.setFont('C', 11)
        c.drawString(40, 750, NUM)
        c.showPage()
    c.save()


def make(d):
    os.makedirs(d, exist_ok=True)
    f = lambda n: os.path.join(d, n)
    info = {}
    for key, font in (('carlito', 'C'), ('dejavu', 'D')):
        draw(f('r8r-num-%s.pdf' % key), [NUM], font)
        draw(f('r8r-li-%s.pdf' % key), [LI], font)
    info['spacing'] = spacing(f('r8r-space.pdf'))
    shy = lambda w: '\u00ad'.join(w)  # a soft hyphen between every two letters: PDF.js leaves each one out of the run's width
    draw(f('r8r-shy.pdf'), [shy('Nonsmoking') + ' ' + shy('cooperative') + ' ' + shy('policyholder') + ' number 48291553'])
    decomposed(f('r8r-nfd.pdf'))
    twobyte_tw(f('r8r-tw2.pdf'))
    pointed(f('r8r-ptd.pdf'))
    r = lambda s: s[::-1]
    moshe, gan = 'משה', 'גן'
    rtl_lines(f('r8r-two.pdf'), ['MEMORANDUM TO ALL MEMBERS: %s will fill it in, list it.' % r(moshe + ' ' + gan)])
    rtl_lines(f('r8r-emp.pdf'), ['EMPLOYEE NUMBER AND NAME: 482915 %s will sign it later in the office.' % r(moshe)])
    rtl_lines(f('r8r-report.pdf'), ['Report by Ruth Cohen, %s and all the others who came to the meeting.' % r('דוד')])
    cut(f('r8r-cut.pdf'))
    pictures(f('r8r-pics.pdf'))
    many(f('r8r-many.pdf'))
    info['gan'] = gan
    json.dump(info, open(f('r8r.json'), 'w'), ensure_ascii=False)


if __name__ == '__main__':
    make(sys.argv[2])
