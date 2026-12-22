"""Fixtures and checks for v1.9.1 wave 2, group R (redaction), made with reportlab, pikepdf and Pillow.
Usage: python mkredact2.py make outdir   (writes the PDFs and v92r.json, the positions the browser test marks)
       python mkredact2.py check file [spec]   (JSON: per page pdfium's text, images [w, h, filter], the fields [name, value];
       spec {"dark": [[page, x0, y0, x1, y1]]} adds each box's mean luminance in a 2x render, points from the top-left)"""
import io, json, os, sys, zlib

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import testenv
import pikepdf
from pikepdf import Dictionary, Name, Array, Stream

PW, PH = 612, 792


def blank(pdf, size=(PW, PH)):
    pdf.add_blank_page(page_size=size)
    return pdf.pages[-1]


def set_content(pdf, page, text, fonts=None):
    page.Contents = pdf.make_stream(text.encode('latin-1'))
    page.Resources = Dictionary(Font=Dictionary(**(fonts or {})))


def arabic(out):
    """An Arabic line in presentation forms, in visual order (DejaVu Sans has them), and a line right below it with tight leading."""
    from reportlab.pdfbase import pdfmetrics
    from reportlab.pdfbase.ttfonts import TTFont
    from reportlab.pdfgen import canvas
    pdfmetrics.registerFont(TTFont('DejaVuAr', testenv.font('DejaVuSans.ttf')))
    words = [''.join(chr(c + k) for k in range(5)) for c in (0xFE91, 0xFEA1, 0xFEB1, 0xFEC1, 0xFED1)]
    words2 = [''.join(chr(c + k) for k in range(5)) for c in (0xFEE1, 0xFEF1, 0xFE81, 0xFE71, 0xFE76)]
    size, x0 = 16, 72
    c = canvas.Canvas(out, pagesize=(PW, PH))
    c.setFont('DejaVuAr', size)
    info = {'size': size, 'x0': x0, 'lines': []}
    for n, (ws, y) in enumerate(((words, 700), (words2, 683))):
        line = ' '.join(ws)
        c.drawString(x0, y, line)
        pos, x = [], x0
        for w in ws:
            wd = pdfmetrics.stringWidth(w, 'DejaVuAr', size)
            pos.append([x, x + wd, w])
            x += wd + pdfmetrics.stringWidth(' ', 'DejaVuAr', size)
        info['lines'].append({'y': y, 'words': pos})
    c.save()
    return info


def vertical(out):
    """A column of ten letters in a Type0 font with Identity-V (DejaVu Sans embedded, the glyph ids as CIDs), on two pages."""
    from fontTools.ttLib import TTFont
    src = testenv.font('DejaVuSans.ttf')
    tt = TTFont(src)
    cm = tt.getBestCmap()
    order = tt.getGlyphOrder()
    letters = 'ABCDEFGHIJ'
    gids = [order.index(cm[ord(ch)]) for ch in letters]
    pdf = pikepdf.new()
    ff = pdf.make_stream(open(src, 'rb').read())
    ff.Length1 = os.path.getsize(src)
    desc = pdf.make_indirect(Dictionary(Type=Name.FontDescriptor, FontName=Name.DejaVuSans, Flags=4, FontBBox=Array([-1021, -463, 1793, 1232]),
                                        ItalicAngle=0, Ascent=928, Descent=-236, CapHeight=729, StemV=80, FontFile2=ff))
    bf = ['<%04X> <%04X>' % (g, ord(ch)) for g, ch in zip(gids, letters)]
    tu = pdf.make_stream(('/CIDInit /ProcSet findresource begin 12 dict begin begincmap /CMapName /Adobe-Identity-UCS def /CMapType 2 def '
                          '1 begincodespacerange <0000> <FFFF> endcodespacerange %d beginbfchar %s endbfchar endcmap CMapName currentdict /CMap defineresource pop end end'
                          % (len(bf), ' '.join(bf))).encode())
    cid = pdf.make_indirect(Dictionary(Type=Name.Font, Subtype=Name.CIDFontType2, BaseFont=Name.DejaVuSans,
                                       CIDSystemInfo=Dictionary(Registry='Adobe', Ordering='Identity', Supplement=0), FontDescriptor=desc,
                                       CIDToGIDMap=Name.Identity, DW=1000))
    font = pdf.make_indirect(Dictionary(Type=Name.Font, Subtype=Name.Type0, BaseFont=Name.DejaVuSans, Encoding=Name('/Identity-V'),
                                        DescendantFonts=Array([cid]), ToUnicode=tu))
    hexs = ''.join('%04X' % g for g in gids)
    for _ in range(2):
        page = blank(pdf)
        set_content(pdf, page, 'BT /F1 20 Tf 300 700 Td <%s> Tj ET\n' % hexs, {'F1': font})
    pdf.save(out)
    return {'x': 300, 'top': 700, 'size': 20, 'n': len(letters)}


def kerned(out):
    """Courier lines set with TJ kerning: glyph k of line 1 starts 0.2 pt before its neighbour's end (+10 before each), so a mark's edge overlaps the next box by a hair."""
    pdf = pikepdf.new()
    font = pdf.make_indirect(Dictionary(Type=Name.Font, Subtype=Name.Type1, BaseFont=Name.Courier))
    page = blank(pdf)
    l1 = '[(A) 10 (B) 10 (C) 10 (D) 10 (E) 10 (F)] TJ'
    cs = ('BT /F1 20 Tf 100 700 Td %s ET\nBT /F1 20 Tf 100 640 Td (GHIJK) Tj ET\nBT /F1 20 Tf 100 580 Td (LMNOP) Tj ET\n' % l1)
    set_content(pdf, page, cs, {'F1': font})
    pdf.save(out)
    return {'x0': 100, 'adv': 12, 'size': 20, 'y': [700, 640, 580]}


def fields(out):
    from reportlab.pdfgen import canvas
    c = canvas.Canvas(out, pagesize=(PW, PH))
    c.setFont('Helvetica', 12)
    c.drawString(72, 700, 'Taxpayer name')
    c.acroForm.textfield(name='first_field', x=72, y=650, width=200, height=20, value='Hello', borderWidth=1, forceBorder=True)
    c.drawString(72, 630, 'Second line')
    c.acroForm.textfield(name='second_field', x=72, y=600, width=200, height=20, value='Second', borderWidth=1, forceBorder=True)
    c.save()
    return {'f1': [72, 650, 272, 670], 'f2': [72, 600, 272, 620]}


def scans(out):
    from PIL import Image, ImageDraw, ImageFilter
    pdf = pikepdf.new()
    page = blank(pdf, (600, 825))
    im = Image.linear_gradient('L').resize((2400, 3300)).convert('RGB')
    d = ImageDraw.Draw(im)
    for k in range(60):
        d.rectangle([200, 100 + k * 50, 2200 - (k % 7) * 150, 120 + k * 50], fill=(30 + k * 3, 40, 60))
    im = im.filter(ImageFilter.GaussianBlur(1.2))
    buf = io.BytesIO()
    im.save(buf, 'JPEG', quality=70)
    x1 = pdf.make_stream(buf.getvalue())
    x1.Type, x1.Subtype, x1.Width, x1.Height = Name.XObject, Name.Image, 2400, 3300
    x1.ColorSpace, x1.BitsPerComponent, x1.Filter = Name.DeviceRGB, 8, Name.DCTDecode
    page.Resources = Dictionary(XObject=Dictionary(Im1=x1))
    page.Contents = pdf.make_stream(b'q 600 0 0 825 0 0 cm /Im1 Do Q\n')
    page2 = blank(pdf, (600, 825))
    g = Image.new('L', (1200, 1650), 255)
    ImageDraw.Draw(g).rectangle([100, 100, 1000, 140], fill=0)
    x2 = pdf.make_stream(zlib.compress(g.tobytes()), Filter=Name.FlateDecode)
    x2.Type, x2.Subtype, x2.Width, x2.Height = Name.XObject, Name.Image, 1200, 1650
    x2.ColorSpace, x2.BitsPerComponent = Name.DeviceGray, 8
    page2.Resources = Dictionary(XObject=Dictionary(Im1=x2))
    page2.Contents = pdf.make_stream(b'q 600 0 0 825 0 0 cm /Im1 Do Q\n')
    pdf.save(out)


def make(d):
    os.makedirs(d, exist_ok=True)
    info = {'ar': arabic(os.path.join(d, 'v92r-ar.pdf')), 'v': vertical(os.path.join(d, 'v92r-vert.pdf')),
            'k': kerned(os.path.join(d, 'v92r-kern.pdf')), 'f': fields(os.path.join(d, 'v92r-fields.pdf'))}
    scans(os.path.join(d, 'v92r-scan.pdf'))
    json.dump(info, open(os.path.join(d, 'v92r.json'), 'w'))


def check(path, spec):
    import pypdfium2 as pdfium
    out = {'text': [], 'imgs': [], 'fields': [], 'dark': []}
    doc = pdfium.PdfDocument(path)
    for i in range(len(doc)):
        out['text'].append(doc[i].get_textpage().get_text_range())
    for x0 in spec.get('dark', []):
        pi, a, b, c, e = x0
        bm = doc[pi].render(scale=2).to_pil().convert('L')
        box = bm.crop((int(a * 2), int(b * 2), int(c * 2), int(e * 2)))
        px = list(box.getdata())
        out['dark'].append(sum(px) / max(1, len(px)))
    pdf = pikepdf.open(path)
    for pg in pdf.pages:
        L = []
        xo = pg.get('/Resources', {}).get('/XObject', {})
        for k in xo.keys():
            x = xo[k]
            if str(x.get('/Subtype')) == '/Image':
                f = x.get('/Filter')
                L.append([int(x.Width), int(x.Height), str(f[0] if isinstance(f, pikepdf.Array) else f)])
        out['imgs'].append(L)
    af = pdf.Root.get('/AcroForm')
    if af is not None:
        for f in af.get('/Fields', []):
            out['fields'].append([str(f.get('/T')), str(f.get('/V')) if f.get('/V') is not None else None])
    print(json.dumps(out))


if __name__ == '__main__':
    if sys.argv[1] == 'make':
        make(sys.argv[2])
    else:
        check(sys.argv[2], json.loads(sys.argv[3]) if len(sys.argv) > 3 else {})
