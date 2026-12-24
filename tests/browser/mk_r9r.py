"""Fixtures for v1.9.1 fix round 9, group R (redaction): lines set word by word on a slope (upright text, and invisible text over a picture of it), a
drifting line with Hebrew in it and a drifting right-to-left line, a superscript set back by a TJ number, names beside and below one another, pages with an
offset origin, a three-page file and a second one to insert, and a password-protected copy.
Usage: python mk_r9r.py make outdir   (writes the PDFs and r9r.json, what the browser test uses)"""
import json, math, os, sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import testenv
import pikepdf
from pikepdf import Array, Dictionary, Name
from reportlab.lib.utils import ImageReader
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfgen import canvas
import mk_r8r

PH = mk_r8r.PH
LINE = ('The applicant named below was born in Haifa and moved to the city with her family; the passport was issued in May 1980 by Miriam Cohen')
SKEW_W = 700
SHALOM = 'שלום'


def skew_lines(c, mode):
    """Four 10 pt Carlito lines, one drawString per word, each line 1 degree down to the right; returns the box of each '1980' (top-down y)"""
    found = []
    for j in range(4):
        x = 45
        for w in LINE.split():
            y = 700 - 40 * j - (x - 45) * math.tan(math.radians(1))
            t = c.beginText(x, y)
            t.setFont('C', 10)
            t.setTextRenderMode(mode)
            t.textOut(w + ' ')
            c.drawText(t)
            if w == '1980':
                found.append({'x0': x, 'x1': x + pdfmetrics.stringWidth(w, 'C', 10), 'base': PH - y})
            x += pdfmetrics.stringWidth(w + ' ', 'C', 10)
    return found


def skew(out):
    c = canvas.Canvas(out, pagesize=(SKEW_W, PH), pageCompression=0)
    found = skew_lines(c, 0)
    c.save()
    return found


def scan(out, source):
    """A picture of the source's page, with the same words as invisible text over it (a scan with a recognition layer)"""
    import pypdfium2
    im = pypdfium2.PdfDocument(source)[0].render(scale=2).to_pil().convert('L')
    c = canvas.Canvas(out, pagesize=(SKEW_W, PH), pageCompression=0)
    c.drawImage(ImageReader(im), 0, 0, SKEW_W, PH)
    skew_lines(c, 3)
    c.save()


def drift(out, words, end, at):
    """One upright Tm per word (DejaVu 10 pt, the words in the order given, left to right), the baseline falling so that word `at` starts `end` pt low"""
    pdf = pikepdf.new()
    pdf.add_blank_page(page_size=(612, PH))
    font, h = mk_r8r.type0(pdf, [' '.join(words) + ' '])
    wd = lambda s: pdfmetrics.stringWidth(s, 'D', 10)
    total = wd(' '.join(words[:at]) + ' ')
    x, body = 45, 'BT /F1 10 Tf\n'
    for w in words:
        body += '1 0 0 1 %.3f %.3f Tm %s Tj\n' % (x, 700 - (x - 45) * end / total, h(w + ' '))
        x += wd(w + ' ')
    pdf.pages[0].Contents = pdf.make_stream((body + 'ET').encode())
    pdf.pages[0].Resources = Dictionary(Font=Dictionary(F1=font))
    pdf.save(out)


def superscript(out):
    """'12' raised, in the same font, after a TJ number that sets it back: PDF.js takes 0.4 pt off the run's width before it ends it"""
    mk_r8r.raw(out, lambda pdf, res: 'BT /F1 11 Tf 40 700 Td [(Report of Ruth Cohen,) 40] TJ 4 Ts (12) Tj 0 Ts ( and all others follow) Tj ET\n',
               lambda pdf: Dictionary(Font=Dictionary(F1=mk_r8r.simple_font(pdf))))


def stacked(out):
    """Two names on consecutive lines, four times, at leadings of 12, 13, 13.43 and 14 pt (11 pt text)"""
    c = canvas.Canvas(out, pagesize=(612, PH), pageCompression=0)
    y = 750
    for lead in (12, 13, 13.43, 14):
        c.setFont('C', 11)
        c.drawString(40, y, 'Oliver Finch lives at 4 Elm Road')
        c.drawString(40, y - lead, 'Margaret Quill is his sister')
        y -= 70
    c.save()


def pages(out, lines):
    c = canvas.Canvas(out, pagesize=(612, PH), pageCompression=0)
    for s in lines:
        c.setFont('C', 11)
        c.drawString(40, 750, s)
        c.showPage()
    c.save()


def make(d):
    os.makedirs(d, exist_ok=True)
    f = lambda n: os.path.join(d, n)
    mk_r8r.make(d)
    info = {'skew': skew(f('r9r-skew1.pdf'))}
    scan(f('r9r-scan1.pdf'), f('r9r-skew1.pdf'))
    r = lambda s: s[::-1]
    drift(f('r9r-mix42.pdf'), ['The', 'applicant', 'named', 'below', 'moved', 'to', 'the', 'city', 'with', r(SHALOM), 'and'], 4.0, 9)
    hw = ['ילד', 'בית', 'מלך', 'עיר', 'ספר', SHALOM, 'אדם']
    drift(f('r9r-rtl8.pdf'), [r(w) for w in hw], 8, 5)
    info['shalom'] = SHALOM
    info['far'] = hw[-1]
    superscript(f('r9r-super.pdf'))
    mk_r8r.draw(f('r9r-hollis.pdf'), ['Our client Dr. William Hollis (NHS 943 476 5919) was seen on Monday'])
    stacked(f('r9r-stack.pdf'))
    for name, boxes, turn in (('r9r-crop.pdf', {'CropBox': [30, 300, 500, 780]}, 90), ('r9r-media.pdf', {'MediaBox': [-100, -50, 512, 842]}, 0)):
        p = pikepdf.open(f('r8r-num-carlito.pdf'))
        for k, v in boxes.items():
            p.pages[0][Name('/' + k)] = Array(v)
        if turn:
            p.pages[0].Rotate = turn
        p.save(f(name))
    pages(f('r9r-three.pdf'), ['The first page talks about the rent and the garden only, nothing else.',
                               'The second page lists the keys that were handed over to the tenant in May.',
                               'On the third page the witness Margaret Quill confirms the date today.'])
    pages(f('r9r-second.pdf'), ['A letter from the solicitor says Quill was not present at all.'])
    p = pikepdf.open(f('r8r-num-carlito.pdf'))
    p.save(f('r9r-pw.pdf'), encryption=pikepdf.Encryption(user='fixture 9', owner='fixture 9 owner', R=4))
    json.dump(info, open(f('r9r.json'), 'w'), ensure_ascii=False)


if __name__ == '__main__':
    make(sys.argv[2])
