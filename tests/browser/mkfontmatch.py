"""Fixtures for font matching (v1.7.0): one PDF per font, named fm-<name>.pdf. Usage: python mkfontmatch.py outdir
Each page has a long line (drawn at y=700), a short heading (y=740) and a line in two fonts (y=660: the font, then non-embedded Times-Roman).
Fonts: Carlito Regular (tests/.cache/fonts), Carlito Bold and Caladea Regular (decoded from src/twins.js), DejaVu Sans, Latin Modern Roman (pikepdf, CFF),
this machine's Windows fonts (arial, arialbd, calibri, cambriab, times; C:/Windows/Fonts, embedded here and never committed), arialbd renamed to a font called
'Arial' Regular ('boldreg', its bold outlines under a regular name), the non-embedded Helvetica, Times-Roman and Courier ('helv', 'timesstd', 'courier'),
and 'ariali' (italic), 'cour' (Courier New), 'consola' (Consolas, a mono) and 'georgia' (Georgia; v1.7.1's installed-fonts search finds it again) from the Windows fonts, 'wingdings' (a symbol font: nothing of it should match) and 'greek': a Greek and Cyrillic line in DejaVu Sans (the twins have no such letters).
A font that is missing is reported and its fixture left out (the smoke row that needs it then fails and says so)."""
import base64, os, re, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
import testenv
from reportlab.lib.pagesizes import letter
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas

WIN = os.environ.get('FOLIO_WINFONTS') or 'C:/Windows/Fonts'
LONG = 'Quarterly Review: the Market grew by 12 percent, key results kept going.'
HEAD = 'Quality Report 2024'
MIXED = 'Mixed line in one font '
TAIL = 'then another'
GREEK = '\u0391\u03b2\u03b3\u03b4 \u03a3\u03c9\u03ba\u03c1\u03ac\u03c4\u03b7\u03c2 \u041f\u0440\u0438\u0432\u0435\u0442 \u043c\u0438\u0440 Quality 2024'
MISSING = []


def twin(fam, st):
    """A Carlito or Caladea style, decoded from src/twins.js (trimmed to Latin, the same bytes Folio embeds)."""
    js = open(os.path.join(testenv.ROOT, 'src', 'twins.js'), encoding='utf-8').read()
    m = re.search(fam + r":\{[^}]*?\b" + st + r":'([^']+)'", js)
    return base64.b64decode(m.group(1))


def page(path, font, size=16, long_=LONG, head=HEAD, std=None):
    """One page: heading, long line and the two-font line. `font` is a registered TTFont name or a standard font's name (std=True)."""
    c = canvas.Canvas(path, pagesize=letter)
    c.setFont(font, size + 8); c.drawString(72, 740, head)
    c.setFont(font, size); c.drawString(72, 700, long_)
    c.drawString(72, 660, MIXED)
    x = 72 + pdfmetrics.stringWidth(MIXED, font, size)
    c.setFont('Helvetica' if font == 'Times-Roman' else 'Times-Roman', size); c.drawString(x, 660, TAIL)
    c.save()


def ttf(D, name, file, data=None, **kw):
    path = os.path.join(D, 'fm-' + name + '.pdf')
    if data is None:
        if not file or not os.path.exists(file):
            MISSING.append(file or name); print('font matching fixtures: missing', file or name); return None
        src = file
    else:
        src = os.path.join(D, 'fm-' + name + '.ttf'); open(src, 'wb').write(data)
    pdfmetrics.registerFont(TTFont('FM' + name, src))
    page(path, 'FM' + name, **kw)
    return path


def bold_as_regular(D):
    """arialbd.ttf with its names changed to Arial Regular and the bold bits cleared, so the PDF's BaseFont says Arial and nothing but the outlines is bold."""
    src = os.path.join(WIN, 'arialbd.ttf')
    if not os.path.exists(src):
        MISSING.append(src); print('font matching fixtures: missing', src); return
    from fontTools.ttLib import TTFont as FT
    f = FT(src)
    for rec in f['name'].names:
        if rec.nameID == 1: rec.string = 'Arial'
        elif rec.nameID == 2: rec.string = 'Regular'
        elif rec.nameID == 4: rec.string = 'Arial'
        elif rec.nameID == 6: rec.string = 'ArialMT'
    f['OS/2'].fsSelection = (f['OS/2'].fsSelection & ~0x20) | 0x40
    f['OS/2'].usWeightClass = 400
    f['head'].macStyle = 0
    out = os.path.join(D, 'fm-boldreg.ttf'); f.save(out)
    pdfmetrics.registerFont(TTFont('FMboldreg', out))
    page(os.path.join(D, 'fm-boldreg.pdf'), 'FMboldreg')


def latin_modern(D):
    """Latin Modern Roman (CFF) as a simple font with /FontFile3 /OpenType, WinAnsiEncoding and widths from hmtx (reportlab can't embed CFF outlines)."""
    import pikepdf
    from pikepdf import Name, Dictionary, Array
    src = testenv.font('lmroman10-regular.otf')
    if not src:
        MISSING.append('lmroman10-regular.otf'); print('font matching fixtures: missing lmroman10-regular.otf'); return
    from fontTools.ttLib import TTFont as FT
    f = FT(src); upm = f['head'].unitsPerEm; cmap = f.getBestCmap(); hm = f['hmtx']
    widths = []
    for code in range(32, 256):
        ch = bytes([code]).decode('cp1252', 'replace')
        g = cmap.get(ord(ch)) if ch != '\ufffd' else None
        widths.append(round(hm[g][0] * 1000 / upm) if g else 0)
    pdf = pikepdf.new(); pg = pdf.add_blank_page(page_size=(612, 792))
    ff = pikepdf.Stream(pdf, open(src, 'rb').read(), Subtype=Name.OpenType)
    desc = pdf.make_indirect(Dictionary(Type=Name.FontDescriptor, FontName=Name.LMRoman10Regular, Flags=32, FontBBox=Array([-40, -250, 1009, 750]),
                                        ItalicAngle=0, Ascent=750, Descent=-250, CapHeight=683, StemV=80, FontFile3=ff))
    font = pdf.make_indirect(Dictionary(Type=Name.Font, Subtype=Name.Type1, BaseFont=Name.LMRoman10Regular, FirstChar=32, LastChar=255,
                                        Widths=Array(widths), Encoding=Name.WinAnsiEncoding, FontDescriptor=desc))
    times = pdf.make_indirect(Dictionary(Type=Name.Font, Subtype=Name.Type1, BaseFont=Name('/Times-Roman')))
    pg.obj.Resources = Dictionary(Font=Dictionary(F1=font, F2=times))
    w = sum(widths[ord(ch) - 32] for ch in MIXED) * 16 / 1000
    pg.obj.Contents = pdf.make_stream(
        ('BT /F1 24 Tf 72 740 Td (%s) Tj ET BT /F1 16 Tf 72 700 Td (%s) Tj ET BT /F1 16 Tf 72 660 Td (%s) Tj ET BT /F2 16 Tf %.2f 660 Td (%s) Tj ET'
         % (HEAD, LONG, MIXED, 72 + w, TAIL)).encode('latin-1'))
    pdf.save(os.path.join(D, 'fm-lm.pdf'))


def make(D):
    ttf(D, 'carlito', testenv.font('Carlito-Regular.ttf'))
    ttf(D, 'carlitob', None, data=twin('carlito', 'b'))
    ttf(D, 'caladea', None, data=twin('caladea', 'r'))
    ttf(D, 'dejavu', testenv.font('DejaVuSans.ttf'))
    ttf(D, 'greek', testenv.font('DejaVuSans.ttf'), long_=GREEK)
    for n, f in (('arial', 'arial.ttf'), ('arialbd', 'arialbd.ttf'), ('calibri', 'calibri.ttf'), ('cambriab', 'cambriab.ttf'), ('times', 'times.ttf'),
                 ('ariali', 'ariali.ttf'), ('cour', 'cour.ttf'), ('consola', 'consola.ttf'), ('wingdings', 'wingding.ttf'),
                 ('georgia', 'georgia.ttf')):  # georgia: v1.7.1, the installed fonts search finds the PDF's own font on this machine
        ttf(D, n, os.path.join(WIN, f))
    # in a process of its own: reportlab keeps fonts by PostScript name, so in this one it would embed the regular Arial under the name ArialMT
    import subprocess
    if subprocess.run([sys.executable, os.path.abspath(__file__), '--boldreg', D]).returncode: MISSING.append('boldreg')
    latin_modern(D)
    for n, f in (('helv', 'Helvetica'), ('timesstd', 'Times-Roman'), ('courier', 'Courier')):
        page(os.path.join(D, 'fm-' + n + '.pdf'), f)
    for f in os.listdir(D):
        if f.startswith('fm-') and f.endswith('.ttf'): os.remove(os.path.join(D, f))
    return MISSING


if __name__ == '__main__':
    if sys.argv[1] == '--boldreg':
        bold_as_regular(sys.argv[2]); sys.exit(1 if MISSING else 0)
    os.makedirs(sys.argv[1], exist_ok=True); make(sys.argv[1])
