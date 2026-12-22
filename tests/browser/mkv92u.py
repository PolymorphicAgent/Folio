"""Fixtures of the v1.9.1 wave 2 group U browser rows (U1 forms, U2 vertical text, U5 a long document). Usage: python mkv92u.py outdir"""
import sys, os
import pikepdf
from pikepdf import Pdf, Name, Dictionary, Array, String
out = sys.argv[1]
os.makedirs(out, exist_ok=True)

def base(content='BT /F1 14 Tf 72 700 Td (Form page) Tj ET'):
    pdf = Pdf.new()
    f = pdf.make_indirect(Dictionary(Type=Name.Font, Subtype=Name.Type1, BaseFont=Name.Helvetica))
    pg = pdf.make_indirect(Dictionary(Type=Name.Page, MediaBox=[0, 0, 612, 792], Contents=pdf.make_stream(content.encode()),
                                      Resources=Dictionary(Font=Dictionary(F1=f))))
    pdf.pages.append(pikepdf.Page(pg))
    return pdf, pg

def widget(pdf, pg, ft, name, rect, ff=0, v=None):
    d = Dictionary(Type=Name.Annot, Subtype=Name.Widget, FT=Name(ft), T=String(name), Rect=rect, F=4, Ff=ff, P=pg)
    if v is not None:
        d['/V'] = v
    w = pdf.make_indirect(d)
    if '/Annots' not in pg:
        pg['/Annots'] = Array()
    pg.Annots.append(w)
    return w

def form(pdf, fields, xfa=False):
    af = Dictionary(Fields=Array(fields))
    if xfa:
        af['/XFA'] = Array([String('template'), pdf.make_stream(b'<template xmlns="http://www.xfa.org/schema/xfa-template/3.3/"/>')])
    pdf.Root['/AcroForm'] = pdf.make_indirect(af)

pdf, pg = base()
form(pdf, [], xfa=True); pdf.save(os.path.join(out, 'xfaonly.pdf'))
pdf, pg = base()
form(pdf, [widget(pdf, pg, '/Tx', 'zero', [0, 0, 0, 0])]); pdf.save(os.path.join(out, 'zerow.pdf'))
pdf, pg = base()
sig = pdf.make_indirect(Dictionary(Type=Name.Sig, Filter=Name('/Adobe.PPKLite'), SubFilter=Name('/adbe.pkcs7.detached'),
                                   ByteRange=[0, 10, 20, 30], Contents=String(b'\x00' * 8)))
form(pdf, [widget(pdf, pg, '/Sig', 'signed', [100, 100, 220, 140], ff=1, v=sig)]); pdf.save(os.path.join(out, 'signed.pdf'))
pdf, pg = base()
form(pdf, [widget(pdf, pg, '/Tx', 'name', [100, 600, 300, 624])], xfa=True); pdf.save(os.path.join(out, 'hybrid.pdf'))
pdf, pg = base()
form(pdf, [widget(pdf, pg, '/Tx', 'name', [100, 600, 300, 624])]); pdf.save(os.path.join(out, 'plainform.pdf'))

# vertical text: Identity-V Type0 font with a ToUnicode map, plus a horizontal line
pdf = Pdf.new()
tu = b"""/CIDInit /ProcSet findresource begin 12 dict begin begincmap
/CMapName /Adobe-Identity-UCS def /CMapType 2 def
1 begincodespacerange <0000> <FFFF> endcodespacerange
1 beginbfrange <0041> <005A> <0041> endbfrange
endcmap CMapName currentdict /CMap defineresource pop end end"""
fd = pdf.make_indirect(Dictionary(Type=Name.FontDescriptor, FontName=Name('/ArialMT'), Flags=4, FontBBox=[0, -200, 1000, 900],
                                  ItalicAngle=0, Ascent=900, Descent=-200, CapHeight=700, StemV=80))
cid = pdf.make_indirect(Dictionary(Type=Name.Font, Subtype=Name.CIDFontType2, BaseFont=Name('/ArialMT'),
                                   CIDSystemInfo=Dictionary(Registry=String('Adobe'), Ordering=String('Identity'), Supplement=0),
                                   FontDescriptor=fd, CIDToGIDMap=Name.Identity, DW=1000))
f0 = pdf.make_indirect(Dictionary(Type=Name.Font, Subtype=Name.Type0, BaseFont=Name('/ArialMT'), Encoding=Name('/Identity-V'),
                                  DescendantFonts=Array([cid]), ToUnicode=pdf.make_stream(tu)))
f1 = pdf.make_indirect(Dictionary(Type=Name.Font, Subtype=Name.Type1, BaseFont=Name.Helvetica))
c = b'BT /F0 24 Tf 400 700 Td <00410042004300440045> Tj ET BT /F1 14 Tf 72 700 Td (Horizontal line) Tj ET'
pg = pdf.make_indirect(Dictionary(Type=Name.Page, MediaBox=[0, 0, 612, 792], Contents=pdf.make_stream(c),
                                  Resources=Dictionary(Font=Dictionary(F0=f0, F1=f1))))
pdf.pages.append(pikepdf.Page(pg)); pdf.save(os.path.join(out, 'vert.pdf'))

# 2000 blank pages
pdf = Pdf.new()
for i in range(2000):
    pdf.add_blank_page(page_size=(200, 200))
pdf.save(os.path.join(out, 'big2000.pdf'))
print('ok')
