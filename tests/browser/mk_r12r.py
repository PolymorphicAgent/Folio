"""Fixtures for v1.9.1 fix round 12, group R (redaction): a sloping page at 0.97 em leading with one upright Tm per word, where a found word's box
covers the middle of letters of the line above; and round 11's drifting right-to-left line.
Usage: python mk_r12r.py make outdir   (writes the PDFs and r12r.json, what the browser test uses)"""
import json, math, os, random, sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import testenv
import mk_r8r   # registers Carlito as 'C'
import mk_r11r
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfgen import canvas

WORDS = 'the May applicant was with of in by and held a hall bill told kind lady moved city named below born'.split()


def slope(out):
    """Carlito 10 pt on 9.7 pt leading (0.97 em), 14 lines, each word placed upright on a line 0.5 degrees down to the right (a skewed scan's text layer), so
    PDF.js keeps a line in one run and a word 0.35 em below the run's start has its box that far above it. The words and their order are fixed by the
    seed; with round 11's middle test on Find's marks, fourteen letters of lines above a found 'the' left the file too."""
    r, deg, lines = random.Random(12), .5, []
    c = canvas.Canvas(out, pagesize=(612, 792), pageCompression=0)
    c.setFont('C', 10)
    for j in range(14):
        x, L = 45, []
        while x < 520:
            t = r.choice(WORDS + ['the'] * 5)
            c.drawString(x, round(700 - 9.7 * j - (x - 45) * math.tan(math.radians(deg)), 2), t + ' ')
            L.append(t)
            x += pdfmetrics.stringWidth(t + ' ', 'C', 10)
        lines.append(L)
    c.showPage()
    c.save()
    return {'lines': lines}


def make(d):
    os.makedirs(d, exist_ok=True)
    f = lambda n: os.path.join(d, n)
    info = {'slope': slope(f('r12r-slope.pdf')), 'drift': mk_r11r.drift(f('r12r-drift.pdf'))}
    json.dump(info, open(f('r12r.json'), 'w'), ensure_ascii=False)


if __name__ == '__main__':
    make(sys.argv[2])
