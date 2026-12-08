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


def _page(pdf, content, extra=None):
    """A letter page with Helvetica as /F1, two solid images (/Im red, /Im2 green) and the given content."""
    f = pdf.make_indirect(Dictionary(Type=Name.Font, Subtype=Name.Type1, BaseFont=Name.Helvetica))

    def img(rgb):
        st = pdf.make_stream(zlib.compress(bytes(rgb) * 4), Filter=Name.FlateDecode)
        for k, v in dict(Type=Name.XObject, Subtype=Name.Image, Width=2, Height=2, ColorSpace=Name.DeviceRGB, BitsPerComponent=8).items():
            st['/' + k] = v
        return st

    res = Dictionary(Font=Dictionary(F1=f), XObject=Dictionary(Im=img((200, 60, 60)), Im2=img((60, 200, 60))))
    if extra:
        for k, v in extra.items():
            res['/' + k] = v
    pdf.pages.append(Page(Dictionary(Type=Name.Page, MediaBox=[0, 0, 612, 792], Contents=pdf.make_stream(content.encode('latin-1')), Resources=res)))


CAP = '1 1 1 rg BT /F1 14 Tf 84 470 Td (Caption printed over the photo) Tj ET\n'  # white text over the photo, as images.pdf has


def clips(outdir):
    """The photo of images.pdf (72,462 216x135, caption over it) in three wrappings the back zone must survive:
    clipown (the image inside its own clip), clipouter (everything inside one page-sized clip, flipped as Chrome's PDFs are, over a\n    white background), clipsmask (a soft mask, dash and line width set before the image and left in force)."""
    pdf = Pdf.new()
    _page(pdf, 'q 72 462 216 135 re W n 216 0 0 135 72 462 cm /Im Do Q\n' + CAP)
    pdf.save(os.path.join(outdir, 'clipown.pdf'))
    pdf = Pdf.new()
    _page(pdf, 'q 0.75 0 0 -0.75 0 792 cm q 0 0 816 1056 re W n 1 1 1 rg 0 0 816 1056 re f q 288 0 0 -180 96 440 cm /Im Do Q '
               '1 1 1 rg BT /F1 18.667 Tf 1 0 0 -1 112 429.33 Tm (Caption printed over the photo) Tj ET Q Q\n')
    pdf.save(os.path.join(outdir, 'clipouter.pdf'))
    pdf = Pdf.new()
    form = pdf.make_stream(b'1 g 72 462 216 135 re f')
    for k, v in dict(Type=Name.XObject, Subtype=Name.Form, BBox=[0, 0, 612, 792], Group=Dictionary(S=Name.Transparency, CS=Name.DeviceGray)).items():
        form['/' + k] = v
    gs = Dictionary(Type=Name.ExtGState, SMask=Dictionary(Type=Name.Mask, S=Name.Luminosity, G=form))
    _page(pdf, '/GS1 gs [3 2] 0 d 4 w\nq 216 0 0 135 72 462 cm /Im Do Q\n' + CAP, {'ExtGState': Dictionary(GS1=gs)})
    pdf.save(os.path.join(outdir, 'clipsmask.pdf'))
    # a margin clip, and a page-sized clip written as m l l l h, each over an opaque white background painted inside it
    pdf = Pdf.new()
    _page(pdf, 'q 10 10 592 772 re W n 1 1 1 rg 0 0 612 792 re f q 216 0 0 135 72 462 cm /Im Do Q\n' + CAP + 'Q\n')
    pdf.save(os.path.join(outdir, 'clipmargin.pdf'))
    pdf = Pdf.new()
    _page(pdf, 'q 0 0 m 612 0 l 612 792 l 0 792 l h W n 1 1 1 rg 0 0 612 792 re f q 216 0 0 135 72 462 cm /Im Do Q\n' + CAP + 'Q\n')
    pdf.save(os.path.join(outdir, 'clippath.pdf'))
    # a margin clip (the lower part of the page) closed before the photo is drawn: nothing clips the photo, so nothing may clip the zone
    pdf = Pdf.new()
    _page(pdf, 'q 0 0 612 400 re W n 1 1 1 rg 0 0 612 792 re f Q\nq 216 0 0 135 72 462 cm /Im Do Q\n' + CAP)
    pdf.save(os.path.join(outdir, 'clipclosed.pdf'))
    # a layered page: the content in /OC /L0 BDC ... EMC, a white background painted before the photo (the layer is on)
    pdf = Pdf.new()
    ocg = pdf.make_indirect(Dictionary(Type=Name.OCG, Name='Layer 0'))
    pdf.Root.OCProperties = Dictionary(OCGs=[ocg], D=Dictionary(ON=[ocg], Order=[ocg]))
    _page(pdf, '/OC /L0 BDC 1 1 1 rg 0 0 612 792 re f q 216 0 0 135 72 462 cm /Im Do Q\n' + CAP + 'EMC\n', {'Properties': Dictionary(L0=ocg)})
    pdf.save(os.path.join(outdir, 'layered.pdf'))


def balance(outdir):
    """Pages the back block and the redaction wrapper must cope with (v1.3.0 review): bigbg (a full-page image drawn under a
    612 0 0 792 cm left in force, the photo drawn inside it: the block's inverse is that scale), stray (a Q with nothing to close,
    then vector content under a mark) and excess (two q's never closed, vector content under a mark)."""
    pdf = Pdf.new()
    _page(pdf, '612 0 0 792 0 0 cm /Im2 Do\nq 0.352941 0 0 0.170455 0.117647 0.583333 cm /Im Do Q\n')
    pdf.save(os.path.join(outdir, 'bigbg.pdf'))
    vec = '1 0 0 rg 100 620 100 50 re f\n'
    img = 'q 216 0 0 135 72 462 cm /Im Do Q\n'
    pdf = Pdf.new()
    _page(pdf, 'Q\n' + vec + img)
    pdf.save(os.path.join(outdir, 'stray.pdf'))
    pdf = Pdf.new()
    _page(pdf, 'Q\n' + img)
    pdf.save(os.path.join(outdir, 'strayfirst.pdf'))
    pdf = Pdf.new()
    _page(pdf, img + 'q 1 0 0 rg q 1 0 0 1 0 0 cm 100 620 100 50 re f\n')
    pdf.save(os.path.join(outdir, 'excess.pdf'))


def overlap(path):
    """Two images, the second drawn over the first where they overlap: red (72,462 216x135), then green (200,500 216x135)."""
    pdf = Pdf.new()
    _page(pdf, 'q 216 0 0 135 72 462 cm /Im Do Q\nq 216 0 0 135 200 500 cm /Im2 Do Q\n')
    pdf.save(path)


def between(path):
    """The known difference: content the PDF paints between two images that overlap. Red image (72,462 216x135), a blue
    rectangle (210,520 60x40) inside the overlap, then the green image (200,500 216x135) over both."""
    pdf = Pdf.new()
    _page(pdf, 'q 216 0 0 135 72 462 cm /Im Do Q\n0 0 1 rg 210 520 60 40 re f\nq 216 0 0 135 200 500 cm /Im2 Do Q\n')
    pdf.save(path)


if __name__ == '__main__':
    unreadable(os.path.join(sys.argv[1], 'unreadable.pdf'))
    clips(sys.argv[1])
    balance(sys.argv[1])
    overlap(os.path.join(sys.argv[1], 'overlap.pdf'))
    between(os.path.join(sys.argv[1], 'between.pdf'))
