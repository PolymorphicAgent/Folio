"""Test PDFs for the writer checks of the December 2026 audit. Usage: python mkaudit.py outdir"""
import os, sys
import pikepdf
from pikepdf import Pdf, Name, Dictionary, Array, String


def page(pdf, content, extra=None):
    f = pdf.make_indirect(Dictionary(Type=Name.Font, Subtype=Name.Type1, BaseFont=Name.Helvetica))
    d = Dictionary(Type=Name.Page, MediaBox=[0, 0, 612, 792], Contents=pdf.make_stream(content.encode('latin-1')),
                   Resources=Dictionary(Font=Dictionary(F1=f)))
    if extra:
        for k, v in extra.items():
            d[k] = v
    pdf.pages.append(pikepdf.Page(pdf.make_indirect(d)))


def unbalanced(path):
    """One page whose content leaves an extra q, a scaling cm and a red fill set."""
    pdf = Pdf.new()
    page(pdf, 'BT /F1 14 Tf 72 700 Td (Original line) Tj ET\nq 0.5 0 0 0.5 100 100 cm 1 0 0 rg\n0 0 20 20 re f\n')
    pdf.save(path)


def gotos(path):
    """Three pages; page 1 has a push button with a GoTo to page 3, one to page 2, and a Link to page 3. Page 3 prints a marker."""
    pdf = Pdf.new()
    page(pdf, 'BT /F1 14 Tf 72 700 Td (Page one) Tj ET\n')
    page(pdf, 'BT /F1 14 Tf 72 700 Td (Page two) Tj ET\n')
    page(pdf, 'BT /F1 14 Tf 72 700 Td (MARKER-PAGE-THREE) Tj ET\n')
    p1, p2, p3 = [p.obj for p in pdf.pages]
    def widget(name, rect, target):
        return pdf.make_indirect(Dictionary(Type=Name.Annot, Subtype=Name.Widget, FT=Name.Btn, Ff=65536, T=String(name), Rect=rect, F=4, P=p1,
                                            A=Dictionary(S=Name.GoTo, D=Array([target, Name.Fit]))))
    b3, b2 = widget('toThree', [72, 600, 172, 630], p3), widget('toTwo', [200, 600, 300, 630], p2)
    link = pdf.make_indirect(Dictionary(Type=Name.Annot, Subtype=Name.Link, Rect=[72, 500, 172, 530], Border=[0, 0, 0], F=4, P=p1,
                                        Dest=Array([p3, Name.Fit])))
    p1.Annots = Array([b3, b2, link])
    pdf.Root.AcroForm = Dictionary(Fields=Array([b3, b2]))
    pdf.save(path)
