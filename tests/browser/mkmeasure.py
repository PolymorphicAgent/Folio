"""lines.pdf (v1.6.0): the PDF's own lines as snap targets for Measure. Usage: python mkmeasure.py outdir
Written as raw content with pikepdf, so each operator is what PDF.js reads. Coordinates are PDF user space (y up).
Page 1 (Letter), one of each:
  A 'm l S'; B 'm m l S' (a doubled moveTo, as pdf-lib's drawLine writes); C 're S'; D a closed triangle 'h S'; E a cubic 'c';
  F 'v' and 'y' curves; G a line inside a 'W n' clip (the clip's rectangle itself must not snap); H a filled rectangle;
  I a form XObject with /Matrix [2 0 0 2 10 10]; J a 'q cm Q' block; K a path inside BT...ET;
  L a line in an optional-content layer that is off by default, inside a Span BDC (and a line after the EMCs, which shows);
  M a stroke at CA 0 with ca 1 (skipped) and a fill at CA 0 with ca 1 (kept); Z a line near the left edge; N an image (not a path).
Page 2: /Rotate 90 and a CropBox [36 36 576 756]: a line, a rectangle and a line wholly outside the crop box.
Page 3: dense, 220 x 230 tiny strokes (about 50k segments). Page 4: one path of 50k lines in a single paint. Pages 5 to 10: one line each.
lines.json: each page's points as [x, y] in PDF user space ('pdf') and as the page's native units ('nat': x - left, top - y of its
view), the points that must be absent ('absent', same two forms) and the segment counts."""
import json, math, os, sys
from pikepdf import Pdf, Name, Dictionary, Array, Page

LETTER = [0, 0, 612, 792]


def nat(pts, vb):
    return [[round(x - vb[0], 2), round(vb[3] - y, 2)] for x, y in pts]


def make(outdir):
    pdf = Pdf.new()
    font = pdf.make_indirect(Dictionary(Type=Name.Font, Subtype=Name.Type1, BaseFont=Name.Helvetica))
    ocg = pdf.make_indirect(Dictionary(Type=Name.OCG, Name='Hidden layer'))
    pdf.Root.OCProperties = Dictionary(OCGs=Array([ocg]), D=Dictionary(OFF=Array([ocg]), Order=Array([ocg])))
    gs0 = Dictionary(Type=Name.ExtGState, CA=0, ca=1)
    form = pdf.make_stream(b'50 200 m 100 200 l S\n')
    form.Type = Name.XObject; form.Subtype = Name.Form; form.BBox = [0, 0, 612, 792]; form.Matrix = [2, 0, 0, 2, 10, 10]
    img = pdf.make_stream(bytes([255, 0, 0, 0, 255, 0, 0, 0, 255, 255, 255, 0]))
    img.Type = Name.XObject; img.Subtype = Name.Image; img.Width = 2; img.Height = 2; img.ColorSpace = Name.DeviceRGB; img.BitsPerComponent = 8
    res = lambda: Dictionary(Font=Dictionary(F1=font), ExtGState=Dictionary(GS0=gs0), XObject=Dictionary(Fm1=form, Im1=img),
                             Properties=Dictionary(MC0=ocg))
    c = 'BT /F1 12 Tf 72 760 Td (Lines of the page) Tj ET\n0 0 0 RG 1 w\n'
    c += '100 700 m 200 700 l S\n'                                               # A
    c += '100 680 m 100 680 m 200 680 l S\n'                                      # B
    c += '250 650 80 40 re S\n'                                                   # C
    c += '400 650 m 460 650 l 430 700 l h S\n'                                    # D
    c += '100 600 m 120 640 160 640 180 600 c S\n'                                # E
    c += '220 600 m 260 640 300 600 v S\n320 600 m 340 640 380 600 y S\n'         # F
    c += 'q 100 500 60 40 re W n 105 520 m 155 520 l S Q\n'                       # G
    c += '250 500 60 40 re f\n'                                                   # H
    c += '/Fm1 Do\n'                                                              # I
    c += 'q 1 0 0 1 20 30 cm 300 300 m 380 300 l S Q\n'                           # J
    c += 'BT /F1 12 Tf 72 380 Td (x) Tj 100 250 m 180 250 l S ET\n'               # K
    c += '/Span <</MCID 0>> BDC /OC /MC0 BDC 100 150 m 200 150 l S EMC EMC\n100 140 m 200 140 l S\n'   # L
    c += 'q /GS0 gs 300 150 m 400 150 l S Q\nq /GS0 gs 300 100 60 30 re f Q\n'    # M
    c += '30 740 m 90 740 l S\n'                                                  # Z
    c += 'q 60 0 0 60 450 100 cm /Im1 Do Q\n'                                     # N
    pdf.pages.append(Page(Dictionary(Type=Name.Page, MediaBox=LETTER, Contents=pdf.make_stream(c.encode('latin-1')), Resources=res())))
    c2 = '0 0 0 RG 1 w 100 400 m 300 400 l S\n150 500 100 50 re S\n10 300 m 30 300 l S\n'
    vb2 = [36, 36, 576, 756]
    pdf.pages.append(Page(Dictionary(Type=Name.Page, MediaBox=LETTER, CropBox=vb2, Rotate=90, Contents=pdf.make_stream(c2.encode('latin-1')), Resources=res())))
    c3 = ['0 0 0 RG 0.5 w\n']
    for i in range(220):
        for j in range(230):
            x, y = 20 + i * 2.6, 30 + j * 3.2
            c3.append('%.1f %.1f m %.1f %.1f l S\n' % (x, y, x + 1.2, y + 1.2))
    pdf.pages.append(Page(Dictionary(Type=Name.Page, MediaBox=LETTER, Contents=pdf.make_stream(''.join(c3).encode('latin-1')), Resources=res())))
    n4 = 50000
    pts4 = [(round(10 + 592 * i / n4, 2), round(400 + 300 * math.sin(i / 50), 2)) for i in range(n4 + 1)]
    c4 = '0 0 0 RG 0.5 w\n%.2f %.2f m\n' % pts4[0] + ''.join('%.2f %.2f l\n' % p for p in pts4[1:]) + 'S\n'
    pdf.pages.append(Page(Dictionary(Type=Name.Page, MediaBox=LETTER, Contents=pdf.make_stream(c4.encode('latin-1')), Resources=res())))
    for i in range(6):                                                   # pages 5 to 10: one line each (the warm-up cap's check needs pages)
        c5 = '0 0 0 RG 1 w %d 300 m %d 300 l S\n' % (100 + i * 10, 200 + i * 10)
        pdf.pages.append(Page(Dictionary(Type=Name.Page, MediaBox=LETTER, Contents=pdf.make_stream(c5.encode('latin-1')), Resources=res())))
    pdf.save(os.path.join(outdir, 'lines.pdf'))
    vb1 = LETTER
    P1 = dict(
        A=[(100, 700), (200, 700)], B=[(100, 680), (200, 680)], C=[(250, 650), (330, 650), (330, 690), (250, 690)],
        D=[(400, 650), (460, 650), (430, 700)], E=[(100, 600), (180, 600)], F=[(220, 600), (300, 600), (320, 600), (380, 600)],
        G=[(105, 520), (155, 520)], H=[(250, 500), (310, 500), (310, 540), (250, 540)], I=[(110, 410), (210, 410)],
        J=[(320, 330), (400, 330)], K=[(100, 250), (180, 250)], Lafter=[(100, 140), (200, 140)], M=[(300, 100), (360, 100), (360, 130), (300, 130)],
        Z=[(30, 740), (90, 740)])
    absent1 = dict(clip=[(100, 500), (160, 500), (160, 540), (100, 540)], hidden=[(100, 150), (200, 150)], ca0=[(300, 150), (400, 150)],
                   image=[(450, 100), (510, 100), (510, 160), (450, 160)])
    P2 = dict(line=[(100, 400), (300, 400)], rect=[(150, 500), (250, 500), (250, 550), (150, 550)])
    meta = dict(
        p1=dict(pdf={k: v for k, v in P1.items()}, nat={k: nat(v, vb1) for k, v in P1.items()},
                absent={k: nat(v, vb1) for k, v in absent1.items()}, absentPdf=absent1, curveMid=nat([(140, 630)], vb1)[0]),
        p2=dict(pdf=P2, nat={k: nat(v, vb2) for k, v in P2.items()}, outside=nat([(10, 300), (30, 300)], vb2), vb=vb2),
        p3=dict(segs=220 * 230), p4=dict(segs=n4))
    with open(os.path.join(outdir, 'lines.json'), 'w') as f:
        json.dump(meta, f)


if __name__ == '__main__':
    make(sys.argv[1])
