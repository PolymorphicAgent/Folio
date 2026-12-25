"""Fixtures for v1.9.1 fix round 13, group R (redaction): a letter (Carlito 11 pt), the same letter with its text 4.2 pt higher, and a two-page
letter, for redaction marks pasted on another page.
Usage: python mk_r13r.py make outdir   (writes the PDFs; the browser test knows their words)"""
import os, sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import testenv
import mk_r8r   # registers Carlito as 'C'
from reportlab.pdfgen import canvas

LINES = [(740, 'This letter was posted to the office in June'),
         (700, 'Name Margaret Quill of Haifa'),
         (660, 'Please send the answer before the end of July')]


def letter(out, dy=0, pages=1):
    c = canvas.Canvas(out, pagesize=(612, 792), pageCompression=0)
    for i in range(pages):
        c.setFont('C', 11)
        for y, s in LINES if i == 0 else [(700, 'A second page with other words')]:
            c.drawString(60, y + dy, s)
        c.showPage()
    c.save()


def make(d):
    os.makedirs(d, exist_ok=True)
    letter(os.path.join(d, 'r13r-a.pdf'))
    letter(os.path.join(d, 'r13r-b.pdf'), 4.2)
    letter(os.path.join(d, 'r13r-two.pdf'), pages=2)


if __name__ == '__main__':
    make(sys.argv[2])
