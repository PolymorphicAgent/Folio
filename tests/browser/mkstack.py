"""Test PDFs for the stacking checks (v1.3.0). Usage: python mkstack.py outdir"""
import os, sys, zlib
from pikepdf import Pdf, Name, Dictionary, Page


def unreadable(path):
    """One page whose content stream pdf-lib can't decode (the abbreviated filter name /Fl, which PDF.js and pdfium accept):
    text that a redaction has to take out of the file."""
    pdf = Pdf.new()
    f = pdf.make_indirect(Dictionary(Type=Name.Font, Subtype=Name.Type1, BaseFont=Name.Helvetica))
    raw = zlib.compress(b'BT /F1 18 Tf 72 700 Td (SECRETCODE4711) Tj ET\nBT /F1 14 Tf 72 600 Td (Plain line below) Tj ET\n')
    st = pdf.make_stream(b'')
    st.write(raw, filter=Name.FlateDecode)
    st['/Filter'] = Name.Fl
    pdf.pages.append(Page(Dictionary(Type=Name.Page, MediaBox=[0, 0, 612, 792], Contents=st, Resources=Dictionary(Font=Dictionary(F1=f)))))
    pdf.save(path)


if __name__ == '__main__':
    unreadable(os.path.join(sys.argv[1], 'unreadable.pdf'))
