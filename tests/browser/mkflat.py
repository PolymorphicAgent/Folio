"""Fixtures for Flatten pages to images (v1.8.1), made with reportlab and pikepdf. Usage: python mkflat.py outdir
 flat.pdf    four pages, each with a line of Helvetica text and a solid mark of 20 pt or more near a corner of its visible box (a turn or a misplacement shows):
             1: 612x792, a red rectangle, a small photo-like image, a Text annotation (with a Popup, a hidden and a NoView square) and a text field "name" = "Ada" (12 pt, with its appearance)
             2: 792x612 (landscape), black only (a gray page), a Link annotation (/URI)
             3: MediaBox 612x792, CropBox [36 36 576 756], /Rotate 90; a blue square outside the crop box (must not show) and a 30 pt mark inside it
             4: MediaBox [-100 -50 512 742] (a negative origin), /Rotate 270
             the catalog: Outlines (two items), PageLabels, Names (Dests), OpenAction, StructTreeRoot, MarkInfo, Lang, ViewerPreferences, PageMode, an XMP /Metadata whose dc:title equals Info's Title;
             Info: Title, Author, Subject, Keywords, Creator
 flat30.pdf  thirty plain pages with one line of text each (a few turned)"""
import os, sys
from reportlab.pdfgen import canvas
from reportlab.lib.utils import ImageReader
from PIL import Image
import pikepdf
from pikepdf import Name, Dictionary, Array, String


def flat(D):
    tmp = os.path.join(D, 'flat0.pdf')
    c = canvas.Canvas(tmp, pagesize=(612, 792))
    c.setFont('Helvetica', 14); c.drawString(72, 700, 'Flatten keeps this line as text')
    c.setFillColorRGB(0.9, 0.1, 0.1); c.rect(72, 600, 100, 50, fill=1, stroke=0)
    g = Image.new('RGB', (160, 100)); g.putdata([(255 - x * 255 // 159, 60, x * 255 // 159) for y in range(100) for x in range(160)])
    c.drawImage(ImageReader(g), 200, 580, 160, 100)
    c.setFillColorRGB(0, 0, 0); c.rect(560, 740, 20, 20, fill=1, stroke=0)
    c.showPage()
    c.setPageSize((792, 612)); c.setFont('Helvetica', 14); c.drawString(72, 500, 'Second page black text'); c.rect(740, 560, 20, 20, fill=1, stroke=0); c.showPage()
    c.setPageSize((612, 792)); c.setFont('Helvetica', 14); c.drawString(72, 700, 'Third page cropped and turned'); c.rect(530, 710, 30, 30, fill=1, stroke=0)
    c.setFillColorRGB(0, 0, 1); c.rect(5, 5, 20, 20, fill=1, stroke=0)
    c.showPage()
    c.setPageSize((612, 792)); c.setFillColorRGB(0, 0, 0); c.setFont('Helvetica', 14); c.drawString(-50, 600, 'Fourth page negative origin'); c.rect(470, 700, 20, 20, fill=1, stroke=0); c.rect(-90, -40, 20, 20, fill=1, stroke=0)
    c.showPage(); c.save()
    pdf = pikepdf.open(tmp); P = pdf.pages
    P[2].obj.CropBox = Array([36, 36, 576, 756]); P[2].obj.Rotate = 90
    P[3].obj.MediaBox = Array([-100, -50, 512, 742]); P[3].obj.Rotate = 270

    def ap(w, h, ops, res=None):
        s = pikepdf.Stream(pdf, ops.encode()); s.Type = Name.XObject; s.Subtype = Name.Form; s.BBox = Array([0, 0, w, h])
        if res is not None: s.Resources = res
        return s
    helv = pdf.make_indirect(Dictionary(Type=Name.Font, Subtype=Name.Type1, BaseFont=Name.Helvetica, Encoding=Name.WinAnsiEncoding))
    txt = pdf.make_indirect(Dictionary(Type=Name.Annot, Subtype=Name.Text, Rect=Array([400, 650, 420, 670]), Contents=String('A note'), F=4,
                                       AP=Dictionary(N=ap(20, 20, '1 1 0 rg 0 0 20 20 re f'))))
    popup = pdf.make_indirect(Dictionary(Type=Name.Annot, Subtype=Name.Popup, Rect=Array([420, 600, 560, 670]), Parent=txt, Open=True))
    txt.Popup = popup
    hidden = pdf.make_indirect(Dictionary(Type=Name.Annot, Subtype=Name.Square, Rect=Array([100, 100, 150, 150]), F=2, AP=Dictionary(N=ap(50, 50, '0 1 0 rg 0 0 50 50 re f'))))
    noview = pdf.make_indirect(Dictionary(Type=Name.Annot, Subtype=Name.Square, Rect=Array([200, 100, 250, 150]), F=4 | 32, AP=Dictionary(N=ap(50, 50, '1 0 1 rg 0 0 50 50 re f'))))
    field = pdf.make_indirect(Dictionary(Type=Name.Annot, Subtype=Name.Widget, FT=Name.Tx, T=String('name'), V=String('Ada'), Rect=Array([72, 500, 272, 524]), F=4,
                                         DA=String('/Helv 12 Tf 0 g'), AP=Dictionary(N=ap(200, 24, '/Tx BMC q BT /Helv 12 Tf 0 g 2 7 Td (Ada) Tj ET Q EMC', Dictionary(Font=Dictionary(Helv=helv))))))
    P[0].obj.Annots = Array([txt, popup, hidden, noview, field])
    field.P = P[0].obj
    link = pdf.make_indirect(Dictionary(Type=Name.Annot, Subtype=Name.Link, Rect=Array([72, 490, 300, 520]), Border=Array([0, 0, 0]), A=Dictionary(S=Name.URI, URI=String('https://example.com/'))))
    P[1].obj.Annots = Array([link])
    pdf.Root.AcroForm = Dictionary(Fields=Array([field]), DA=String('/Helv 0 Tf 0 g'), DR=Dictionary(Font=Dictionary(Helv=helv)))
    with pdf.open_outline() as ol:
        ol.root.append(pikepdf.OutlineItem('One', 0)); ol.root.append(pikepdf.OutlineItem('Three', 2))
    pdf.Root.PageLabels = Dictionary(Nums=Array([0, Dictionary(S=Name.r), 2, Dictionary(S=Name.D)]))
    pdf.Root.Names = Dictionary(Dests=Dictionary(Names=Array([String('p2'), Array([P[1].obj, Name.Fit])])))
    pdf.Root.OpenAction = Array([P[0].obj, Name.Fit])
    pdf.Root.StructTreeRoot = pdf.make_indirect(Dictionary(Type=Name.StructTreeRoot)); pdf.Root.MarkInfo = Dictionary(Marked=True); pdf.Root.Lang = String('en-US')
    pdf.Root.ViewerPreferences = Dictionary(DisplayDocTitle=True); pdf.Root.PageMode = Name.UseOutlines
    with pdf.open_metadata(set_pikepdf_as_editor=False) as m: m['dc:title'] = 'Flat test'  # equals Info's Title: save.js drops an XMP whose title differs
    pdf.docinfo['/Title'] = 'Flat test'; pdf.docinfo['/Author'] = 'Tester'; pdf.docinfo['/Subject'] = 'S'; pdf.docinfo['/Keywords'] = 'K'; pdf.docinfo['/Creator'] = 'mkflat'
    pdf.save(os.path.join(D, 'flat.pdf')); pdf.close()
    os.remove(tmp)


def flat30(D):
    tmp = os.path.join(D, 'flat30-0.pdf')
    c = canvas.Canvas(tmp, pagesize=(612, 792))
    for i in range(30):
        c.setFont('Helvetica', 14); c.drawString(72, 700, 'Plain page %d of thirty' % (i + 1)); c.rect(560, 740, 20, 20, fill=1, stroke=0); c.showPage()
    c.save()
    pdf = pikepdf.open(tmp)
    for i in (4, 11, 19, 26): pdf.pages[i].obj.Rotate = 90 if i % 2 else 270
    pdf.save(os.path.join(D, 'flat30.pdf')); pdf.close()
    os.remove(tmp)


def make(D):
    flat(D); flat30(D)


if __name__ == '__main__':
    os.makedirs(sys.argv[1], exist_ok=True); make(sys.argv[1])
