"""Fixtures of the v1.9.1 fix round 1 group G browser rows (forms and Fill & Sign). Usage: python mk_r1g.py outdir"""
import sys, os
import pikepdf
from pikepdf import Pdf, Name, Dictionary, Array, String
from reportlab.pdfgen import canvas
from reportlab.lib.pagesizes import letter
out = sys.argv[1]
os.makedirs(out, exist_ok=True)
W, H = letter

def rl(fn, build):
    c = canvas.Canvas(os.path.join(out, fn), pagesize=letter)
    c.setFont('Helvetica', 12); c.drawString(72, H - 80, fn)
    build(c, c.acroForm)
    c.showPage(); c.save()

def checks(c, f):
    f.checkbox(name='first', tooltip='first', x=72, y=H - 150, size=16, borderWidth=1, forceBorder=True)
    f.checkbox(name='last', tooltip='last', x=72, y=H - 190, size=16, borderWidth=1, forceBorder=True)
rl('g-checks.pdf', checks)
rl('g-textonly.pdf', lambda c, f: f.textfield(name='only', tooltip='only', x=72, y=H - 150, width=200, height=20, fontSize=12, borderWidth=1, forceBorder=True))
rl('g-plain.pdf', lambda c, f: None)
rl('g-formb.pdf', lambda c, f: f.textfield(name='Text1', tooltip='Text1', value='Bob', x=72, y=H - 150, width=200, height=20, fontSize=12, borderWidth=1, forceBorder=True))

def widget(pdf, pg, ft, name, rect, ff=0, v=None):
    d = Dictionary(Type=Name.Annot, Subtype=Name.Widget, FT=Name(ft), T=String(name), Rect=rect, F=4, Ff=ff, P=pg)
    if v is not None:
        d['/V'] = v
    w = pdf.make_indirect(d)
    if '/Annots' not in pg:
        pg['/Annots'] = Array()
    pg.Annots.append(w)
    return w

def many(n, fn, fields, xfa=False):
    pdf = Pdf.new()
    for i in range(n):
        pdf.add_blank_page(page_size=(612, 792))
    ws = fields(pdf)
    af = Dictionary(Fields=Array(ws))
    if xfa:
        af['/XFA'] = Array([String('template'), pdf.make_stream(b'<template xmlns="http://www.xfa.org/schema/xfa-template/3.3/"/>')])
    pdf.Root['/AcroForm'] = pdf.make_indirect(af)
    pdf.save(os.path.join(out, fn))

def sigf(pdf):
    sig = pdf.make_indirect(Dictionary(Type=Name.Sig, Filter=Name('/Adobe.PPKLite'), SubFilter=Name('/adbe.pkcs7.detached'),
                                       ByteRange=[0, 10, 20, 30], Contents=String(b'\x00' * 8)))
    return [widget(pdf, pdf.pages[0].obj, '/Sig', 'signed', [100, 100, 220, 140], ff=1, v=sig)]
many(310, 'g-longsigned.pdf', sigf)
many(310, 'g-long305.pdf', lambda pdf: [widget(pdf, pdf.pages[304].obj, '/Tx', 'late', [100, 600, 300, 624])])
many(1, 'g-hybrid.pdf', lambda pdf: [widget(pdf, pdf.pages[0].obj, '/Tx', 'name', [100, 600, 300, 624])], xfa=True)
many(1, 'g-xfaonly.pdf', lambda pdf: [], xfa=True)
