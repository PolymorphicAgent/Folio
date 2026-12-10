"""crink.pdf (v1.3.2): ink as Chrome's PDF viewer saves it, for the Eraser's checks. Usage: python mkcrink.py outdir
Chromium writes each pen stroke as a filled path (a closed polygon of the stroke's outline: one moveto, then linetos) inside
/GOOG:INKIsInker BMC ... EMC, each in q ... Q with its color (and, for a highlighter, an ExtGState /ca), in page space.
Page 1 (Letter): S0 blue and S1 yellow highlighter (one marked region, /GS1 gs with /ca 0.4), S2 red (a second region, inside
q 1 0 0 1 10 20 cm ... Q), D1 (an unmarked green polygon) and D2 (a marked path with a curve), neither of which is a stroke.
Page 2: /CropBox [36 36 576 756] and /Rotate 90, with S3. No stroke touches another drawing, so each has pixels of its own.
Also writes crink.json: each stroke's page, point count n, first point p0 (PDF default user space, after the cm) and a probe
point inside its band (the same space)."""
import json, math, os, sys
from pikepdf import Pdf, Name, Dictionary, Page


def band(x0, x1, cy, amp, th, n, per):
    """A wavy band as a closed outline: n points along the top edge left to right, then n along the bottom back."""
    xs = [x0 + (x1 - x0) * i / (n - 1) for i in range(n)]
    cy_of = lambda x: cy + amp * math.sin(2 * math.pi * (x - x0) / per)
    top = [(round(x, 2), round(cy_of(x) + th / 2, 2)) for x in xs]
    bot = [(round(x, 2), round(cy_of(x) - th / 2, 2)) for x in reversed(xs)]
    mid = xs[n // 4]
    return top + bot, (round(mid, 2), round(cy_of(mid), 2))


def path(pts, fill, gs=None):
    """What PDFium writes for one path object: q, color, [gs], m, l..., h, f, Q."""
    s = 'q %s rg ' % fill + ('/%s gs ' % gs if gs else '')
    s += '%.2f %.2f m ' % pts[0] + ' '.join('%.2f %.2f l' % p for p in pts[1:]) + ' h f Q\n'
    return s


def make(outdir):
    pdf = Pdf.new()
    font = pdf.make_indirect(Dictionary(Type=Name.Font, Subtype=Name.Type1, BaseFont=Name.Helvetica))
    gs1 = Dictionary(Type=Name.ExtGState, ca=0.4, CA=0.4)
    res = lambda: Dictionary(Font=Dictionary(F1=font), ExtGState=Dictionary(GS1=gs1))
    meta = {}
    p0, probe = band(80, 280, 650, 12, 8, 20, 100)      # S0: 40 points
    s0 = (p0, probe)
    p1, probe1 = band(80, 380, 560, 14, 18, 24, 150)    # S1: 48 points
    p2, probe2 = band(80, 260, 430, 10, 8, 15, 90)      # S2: 30 points, drawn in local space (the cm moves it by 10, 20)
    d1 = [(400, 600), (470, 610), (500, 660), (440, 690), (390, 650)]                 # unmarked green polygon
    c = 'BT /F1 14 Tf 72 740 Td (Ink as Chrome saves it) Tj ET\n'
    c += '/GOOG:INKIsInker BMC\n' + path(p0, '0 0 1') + path(p1, '1 0.9 0', 'GS1') + 'EMC\n'
    c += '/GOOG:INKIsInker BMC\nq 1 0 0 1 10 20 cm\n' + path(p2, '1 0 0') + 'Q\nEMC\n'
    c += path(d1, '0 0.6 0')
    c += ('/GOOG:INKIsInker BMC\nq 0.8 0 0.8 rg 400 450 m 460 450 l 490 470 500 500 460 520 c 400 520 l h f Q\nEMC\n')
    pdf.pages.append(Page(Dictionary(Type=Name.Page, MediaBox=[0, 0, 612, 792], Contents=pdf.make_stream(c.encode('latin-1')), Resources=res())))
    p3, probe3 = band(100, 300, 400, 12, 8, 20, 100)    # S3: 40 points
    c2 = 'BT /F1 14 Tf 72 740 Td (Page two, cropped and turned) Tj ET\n/GOOG:INKIsInker BMC\n' + path(p3, '0 0.5 0') + 'EMC\n'
    pdf.pages.append(Page(Dictionary(Type=Name.Page, MediaBox=[0, 0, 612, 792], CropBox=[36, 36, 576, 756], Rotate=90,
                                     Contents=pdf.make_stream(c2.encode('latin-1')), Resources=res())))
    pdf.save(os.path.join(outdir, 'crink.pdf'))
    sh = lambda page, pts, probe, dx=0, dy=0: dict(page=page, n=len(pts), p0=[pts[0][0] + dx, pts[0][1] + dy], probe=[probe[0] + dx, probe[1] + dy])
    meta = dict(S0=sh(0, p0, probe), S1=sh(0, p1, probe1), S2=sh(0, p2, probe2, 10, 20), S3=sh(1, p3, probe3),
                D1=dict(page=0, probe=[440, 645]), D2=dict(page=0, probe=[430, 480]))
    with open(os.path.join(outdir, 'crink.json'), 'w') as f:
        json.dump(meta, f)


if __name__ == '__main__':
    make(sys.argv[1])
