"""Fixtures of the v1.9.1 fix round 2 group G browser rows. Usage: python mk_r2g.py outdir"""
import sys, os
from pikepdf import Pdf, Name, Dictionary, Array, String
out = sys.argv[1]
os.makedirs(out, exist_ok=True)

# a form whose /AcroForm /Fields keeps a text widget of a deleted second page
pdf = Pdf.new()
pdf.add_blank_page(page_size=(612, 792))
pdf.add_blank_page(page_size=(612, 792))
pg2 = pdf.pages[1].obj
w = pdf.make_indirect(Dictionary(Type=Name.Annot, Subtype=Name.Widget, FT=Name.Tx, T=String('gone'), Rect=[100, 600, 300, 624], F=4, P=pg2))
pg2['/Annots'] = Array([w])
pdf.Root['/AcroForm'] = pdf.make_indirect(Dictionary(Fields=Array([w])))
del pdf.pages[1]
pdf.save(os.path.join(out, 'r2g-orphan.pdf'))
