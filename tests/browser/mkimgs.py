"""Fixtures for Download options (v1.8.0), made with pikepdf and Pillow (no numpy). Usage: python mkimgs.py outdir
Every PDF is saved with compress_streams=False, and every image whose bytes must stay identical is already Flate or DCT, so an optimizer's compressing of raw streams can't touch it.
 dl-big.pdf    four pages: A (DCT, 3000x2000) at 216x144 pt and 72x48 pt plus Helvetica text in a raw content stream; B (DCT, 2400x1600) only in a form (/Matrix 2, cm 1.5, 72x48:
               3 in) that a structure element and an outline item point at; the resampled kinds (flat RGB + SMask, noisy RGB + smaller SMask, predicted gray, ICCBased gray, ICCBased DCT with
               /Interpolate /Intent /DL); the kinds left alone (CMYK, Indexed, ImageMask, 16-bit, /Mask, /Decode). A /Thumb on every page.
 dl-taint.pdf  eighteen pages, one case each of the taint rule (see taint()); 13: a soft-mask group without /Resources drawing the page's image; 14: a form without /Resources inside an appearance
 dl-raw.pdf    one page with two images written with no /Filter (raw 8-bit RGB): 2400x1600 at 2 in and 100x100 at 1 in
 dl-two.pdf    one page with a large DCT image at 2 in and a /Thumb
 dl-exif.jpg   2400x1200, EXIF orientation 6, four coloured quarters and a marker (upright: the marker sits top left)
 dl-icc.jpg    2400x1600 with an sRGB ICC profile
 dl-prot.pdf   dl-big's first page, AES-256 (R6), user password dl1, owner dl2"""
import io, os, random, struct, sys, zlib
import pikepdf
from pikepdf import Name, Dictionary, Array, Stream
from PIL import Image, ImageChops, ImageCms, ImageDraw

LONG_TEXT = b'BT /F1 12 Tf 72 740 Td (Download options keep this line as text.) Tj ET\n'


def noise_rgb(w, h, sigma, seed=1):
    """A smooth gradient with mild noise (a photo's stand-in)."""
    g = Image.linear_gradient('L').resize((w, h), Image.BILINEAR)
    r = g; gg = g.transpose(Image.ROTATE_90).resize((w, h), Image.BILINEAR); b = ImageChops.invert(g)
    chans = []
    for k, c in enumerate((r, gg, b)):
        n = Image.effect_noise((w, h), sigma)
        chans.append(ImageChops.add(c, n, 1, -128))
    return Image.merge('RGB', chans)


def jpeg(im, q, icc=None, exif=None):
    b = io.BytesIO(); kw = {}
    if icc: kw['icc_profile'] = icc
    if exif: kw['exif'] = exif
    im.save(b, 'JPEG', quality=q, **kw); return b.getvalue()


def srgb_icc():
    return ImageCms.ImageCmsProfile(ImageCms.createProfile('sRGB')).tobytes()


def gray_icc():
    """A minimal gray profile by hand: the header plus desc, wtpt, kTRC and cprt."""
    def s15(x): return struct.pack('>i', int(round(x * 65536)))
    txt = b'Folio test gray'
    desc = b'desc' + bytes(4) + struct.pack('>I', len(txt) + 1) + txt + b'\0' + bytes(4) + bytes(4) + bytes(2) + bytes([0]) + bytes(67)
    wtpt = b'XYZ ' + bytes(4) + s15(0.9642) + s15(1.0) + s15(0.8249)
    ktrc = b'curv' + bytes(4) + struct.pack('>I', 1) + struct.pack('>H', 0x0233) + bytes(2)
    cprt = b'text' + bytes(4) + b'Public domain\0'
    tags = [(b'desc', desc), (b'wtpt', wtpt), (b'kTRC', ktrc), (b'cprt', cprt)]
    off = 128 + 4 + 12 * len(tags); table = b''; body = b''
    for sig, d in tags:
        d += bytes(-len(d) % 4)
        table += sig + struct.pack('>II', off + len(body), len(d)); body += d
    head = bytearray(128)
    head[4:8] = b'\0\0\0\0'; head[8:12] = bytes([2, 0x40, 0, 0]); head[12:16] = b'mntr'; head[16:20] = b'GRAY'; head[20:24] = b'XYZ '
    head[24:36] = struct.pack('>6H', 2020, 1, 1, 0, 0, 0); head[36:40] = b'acsp'; head[64:68] = bytes(4)
    head[68:80] = s15(0.9642) + s15(1.0) + s15(0.8249)
    data = bytes(head) + struct.pack('>I', len(tags)) + table + body
    return struct.pack('>I', len(data)) + data[4:]


def png_filter(rows, bpp, types):
    """PNG-filter the rows (bytes each) with types[y % len(types)]: returns the predicted stream's bytes (a filter byte before each row)."""
    out = bytearray(); prev = bytes(len(rows[0]))
    for y, row in enumerate(rows):
        ft = types[y % len(types)]; n = len(row); o = bytearray(n)
        for i in range(n):
            a = row[i - bpp] if i >= bpp else 0
            b = prev[i]; c = prev[i - bpp] if i >= bpp else 0
            if ft == 0: p = 0
            elif ft == 1: p = a
            elif ft == 2: p = b
            elif ft == 3: p = (a + b) >> 1
            else:
                pa = abs(b - c); pb = abs(a - c); pc = abs(a + b - 2 * c)
                p = a if pa <= pb and pa <= pc else (b if pb <= pc else c)
            o[i] = (row[i] - p) & 255
        out.append(ft); out += o; prev = row
    return bytes(out)


def flate(pdf, data, **kw):
    return Stream(pdf, zlib.compress(data, 6), Filter=Name.FlateDecode, **kw)


def image(pdf, w, h, cs, data, bpc=8, **kw):
    """An image XObject with Flate-compressed data (data = the raw samples)."""
    return flate(pdf, data, Type=Name.XObject, Subtype=Name.Image, Width=w, Height=h, ColorSpace=cs, BitsPerComponent=bpc, **kw)


def dct(pdf, w, h, jb, cs=None, **kw):
    return Stream(pdf, jb, Filter=Name.DCTDecode, Type=Name.XObject, Subtype=Name.Image, Width=w, Height=h, ColorSpace=cs or Name.DeviceRGB, BitsPerComponent=8, **kw)


def form(pdf, body, bbox, res=None, matrix=None, **kw):
    d = dict(Type=Name.XObject, Subtype=Name.Form, BBox=Array(bbox)); d.update(kw)
    if res is not None: d['Resources'] = res
    if matrix: d['Matrix'] = Array(matrix)
    return Stream(pdf, body, **d)


def xo(**kw): return Dictionary(XObject=Dictionary(**kw))


def thumb(pdf):
    return image(pdf, 16, 16, Name.DeviceRGB, bytes((200, 80, 40)) * 256)


def stamp(pdf, rect, ap):
    return pdf.make_indirect(Dictionary(Type=Name.Annot, Subtype=Name.Stamp, Rect=Array(rect), F=4, AP=Dictionary(N=ap)))


FONT = lambda: Dictionary(Font=Dictionary(F1=Dictionary(Type=Name.Font, Subtype=Name.Type1, BaseFont=Name.Helvetica)))


def big_page1(pdf, jA):
    pg = pdf.add_blank_page(page_size=(612, 792)); A = dct(pdf, 3000, 2000, jA)
    res = FONT(); res.XObject = Dictionary(ImA=A)
    pg.obj.Resources = res
    pg.obj.Contents = Stream(pdf, LONG_TEXT + b'q 216 0 0 144 72 540 cm /ImA Do Q q 72 0 0 48 72 440 cm /ImA Do Q\n')
    pg.obj.Thumb = thumb(pdf)
    return pg


def big(path):
    random.seed(3)
    pdf = pikepdf.new()
    jA = jpeg(noise_rgb(3000, 2000, 10), 88)
    big_page1(pdf, jA)
    # page 2: B only inside a form with a /Matrix and a cm
    pg = pdf.add_blank_page(page_size=(612, 792))
    B = dct(pdf, 2400, 1600, jpeg(noise_rgb(2400, 1600, 10), 88))
    fm = form(pdf, b'q 1.5 0 0 1.5 0 0 cm 72 0 0 48 0 0 cm /ImB Do Q', [0, 0, 300, 300], res=xo(ImB=B), matrix=[2, 0, 0, 2, 0, 0])
    pg.obj.Resources = xo(Fm0=fm)
    pg.obj.Contents = Stream(pdf, b'q 1 0 0 1 72 400 cm /Fm0 Do Q\n')
    pg.obj.Thumb = thumb(pdf)
    st = pdf.make_indirect(Dictionary(Type=Name.StructTreeRoot))
    el = pdf.make_indirect(Dictionary(Type=Name.StructElem, S=Name.Figure, P=st, Pg=pg.obj, K=Dictionary(Type=Name.MCR, Pg=pg.obj, Stm=fm)))
    st.K = Array([el])
    ol = pdf.make_indirect(Dictionary(Type=Name.Outlines))
    it = pdf.make_indirect(Dictionary(Title=pikepdf.String('Picture'), Parent=ol, SE=el, Dest=Array([pg.obj, Name.Fit])))
    ol.First = it; ol.Last = it; ol.Count = 1
    pdf.Root.StructTreeRoot = st; pdf.Root.Outlines = ol
    # page 3: the resampled kinds, each at 144x108 pt
    pg = pdf.add_blank_page(page_size=(612, 792))
    W, H = 1600, 1200
    flat = Image.new('RGB', (W, H), (240, 240, 235)); d = ImageDraw.Draw(flat)
    d.rectangle((100, 100, 900, 700), fill=(200, 40, 40)); d.ellipse((600, 400, 1500, 1100), fill=(40, 90, 200)); d.rectangle((0, 1000, W, H), fill=(30, 160, 70))
    fm_ = Image.new('L', (W, H), 255); ImageDraw.Draw(fm_).ellipse((200, 100, 1400, 1100), fill=120)
    c1 = image(pdf, W, H, Name.DeviceRGB, flat.tobytes(), SMask=image(pdf, W, H, Name.DeviceGray, fm_.tobytes()))
    ph = noise_rgb(W, H, 40, 2); sm = Image.effect_noise((800, 600), 40).point(lambda v: 255 if v > 200 else v)
    c2 = image(pdf, W, H, Name.DeviceRGB, ph.tobytes(), SMask=image(pdf, 800, 600, Name.DeviceGray, sm.tobytes()))
    gw, gh = 1200, 900
    tex = ImageChops.add(Image.linear_gradient('L').resize((gw, gh), Image.BILINEAR), Image.effect_noise((gw, gh), 25), 1, -128).tobytes()
    rows = [tex[y * gw:(y + 1) * gw] for y in range(gh)]
    c3 = flate(pdf, png_filter(rows, 1, [0, 4, 2, 3, 1]), Type=Name.XObject, Subtype=Name.Image, Width=gw, Height=gh, ColorSpace=Name.DeviceGray, BitsPerComponent=8,
               DecodeParms=Dictionary(Predictor=15, Colors=1, Columns=gw, BitsPerComponent=8))
    gicc = flate(pdf, gray_icc(), N=1)
    c4 = image(pdf, gw, gh, Array([Name.ICCBased, gicc]), tex)
    sicc = flate(pdf, srgb_icc(), N=3, Alternate=Name.DeviceRGB)
    c5 = dct(pdf, W, H, jpeg(noise_rgb(W, H, 12), 85), cs=Array([Name.ICCBased, sicc]), Interpolate=True, Intent=Name.Perceptual, DL=1234567)
    names = dict(Im1=c1, Im2=c2, Im3=c3, Im4=c4, Im5=c5)
    pg.obj.Resources = Dictionary(XObject=Dictionary(**names))
    body = b''.join(b'q 144 0 0 108 %d %d cm /Im%d Do Q\n' % (36 + (i % 3) * 190, 640 - (i // 3) * 160, i + 1) for i in range(5))
    pg.obj.Contents = Stream(pdf, body); pg.obj.Thumb = thumb(pdf)
    # page 4: left alone
    pg = pdf.add_blank_page(page_size=(612, 792)); n = 600; px = n * n
    pat = bytes((i * 7 + j * 3) & 255 for i in range(64) for j in range(64))
    def tile(per):  # a compressible, non-trivial image body of n*n*per bytes
        row = bytes((x * 5 // 3 + 17 * per) & 255 for x in range(n * per))
        return b''.join(bytes((b + y // 8) & 255 for b in row) for y in range(n))
    cmyk = image(pdf, n, n, Name.DeviceCMYK, tile(4))
    pal = bytes(x for i in range(256) for x in ((i * 3) & 255, (i * 5) & 255, (255 - i) & 255))
    idx = image(pdf, n, n, Array([Name.Indexed, Name.DeviceRGB, 255, pikepdf.String(pal)]), tile(1))
    bits = bytes((0xAA if (y // 10) % 2 else 0xCC) for y in range(n) for _ in range((n + 7) // 8))
    msk = flate(pdf, bits, Type=Name.XObject, Subtype=Name.Image, Width=n, Height=n, ImageMask=True, BitsPerComponent=1)
    g16 = image(pdf, n, n, Name.DeviceGray, bytes((v >> 8 if k == 0 else v & 255) for y in range(n) for x in range(n) for k, v in ((0, (x * 100 + y * 50) & 65535), (1, (x * 100 + y * 50) & 65535))), bpc=16)
    keyd = image(pdf, n, n, Name.DeviceRGB, tile(3), Mask=Array([250, 255, 250, 255, 250, 255]))
    decd = image(pdf, n, n, Name.DeviceRGB, tile(3), Decode=Array([1, 0, 1, 0, 1, 0]))
    ims = dict(ImCmyk=cmyk, ImIdx=idx, ImMask=msk, Im16=g16, ImKey=keyd, ImDec=decd)
    pg.obj.Resources = Dictionary(XObject=Dictionary(**ims))
    body = b''.join(b'q 72 0 0 72 %d %d cm /%s Do Q\n' % (36 + (i % 3) * 120, 640 - (i // 3) * 120, k.encode()) for i, k in enumerate(ims))
    pg.obj.Contents = Stream(pdf, body); pg.obj.Thumb = thumb(pdf)
    pdf.save(path, compress_streams=False)


def taint(path):
    """Eighteen pages, one case each (see the note's D4.3 and D4.4); every image 1200x800 DCT, drawn at 1 in on its page except where a case says otherwise."""
    pdf = pikepdf.new(); jb = jpeg(noise_rgb(1200, 800, 6), 60)
    IM = lambda: dct(pdf, 1200, 800, jb)
    one = lambda nm, x=72, y=600: b'q 72 0 0 72 %d %d cm /%s Do Q\n' % (x, y, nm.encode())
    big5 = lambda nm: b'360 0 0 360 0 0 cm /%s Do' % nm.encode()
    def page(res, body, extra=None):
        pg = pdf.add_blank_page(page_size=(612, 792)); pg.obj.Resources = res; pg.obj.Contents = Stream(pdf, body)
        if extra: extra(pg)
        return pg
    def annots(pg, *a): pg.obj.Annots = Array(list(a))
    # 1 control
    page(xo(Im1=IM()), one('Im1'))
    # 2 the page's /Resources is also a stamp's appearance /Resources, which draws the image at 5 in
    r2 = pdf.make_indirect(xo(Im2=IM()))
    pg = page(r2, one('Im2')); annots(pg, stamp(pdf, [72, 100, 432, 460], form(pdf, big5('Im2'), [0, 0, 360, 360], res=r2)))
    # 3 a form drawn on the page and also an annotation's appearance, drawn larger there
    f3 = form(pdf, b'72 0 0 72 0 0 cm /Im3 Do', [0, 0, 72, 72], res=xo(Im3=IM()))
    pg = page(xo(Fm3=f3), b'q 1 0 0 1 72 600 cm /Fm3 Do Q\n'); annots(pg, stamp(pdf, [72, 100, 432, 460], f3))
    # 4 the image on the page and in an annotation's own appearance resources
    i4 = IM(); pg = page(xo(Im4=i4), one('Im4')); annots(pg, stamp(pdf, [72, 100, 432, 460], form(pdf, big5('Im4'), [0, 0, 360, 360], res=xo(Im4=i4))))
    # 5 the image on the page and in a tiling pattern's resources (the pattern draws it at 5 in)
    i5 = IM()
    pat = Stream(pdf, big5('Im5'), Type=Name.Pattern, PatternType=1, PaintType=1, TilingType=1, BBox=Array([0, 0, 360, 360]), XStep=360, YStep=360, Resources=xo(Im5=i5))
    page(Dictionary(XObject=Dictionary(Im5=i5), Pattern=Dictionary(P1=pat)), one('Im5') + b'/Pattern cs /P1 scn 72 300 200 200 re f\n')
    # 6 two images sharing one SMask
    sm = image(pdf, 1200, 800, Name.DeviceGray, bytes([200]) * (1200 * 800))
    page(xo(Im6a=dct(pdf, 1200, 800, jb, SMask=sm), Im6b=dct(pdf, 1200, 800, jb, SMask=sm)), one('Im6a') + one('Im6b', 200, 600))
    # 7 a bare annotation appearance (no /Resources) drawing the page's image name at 5 in
    pg = page(xo(Im7=IM()), one('Im7')); annots(pg, stamp(pdf, [72, 100, 432, 460], form(pdf, big5('Im7'), [0, 0, 360, 360])))
    # 8 a tiling pattern whose /Resources lacks /XObject, drawing the page's image name at 5 in
    pat = Stream(pdf, big5('Im8'), Type=Name.Pattern, PatternType=1, PaintType=1, TilingType=1, BBox=Array([0, 0, 360, 360]), XStep=360, YStep=360, Resources=Dictionary())
    page(Dictionary(XObject=Dictionary(Im8=IM()), Pattern=Dictionary(P1=pat)), one('Im8') + b'/Pattern cs /P1 scn 72 300 200 200 re f\n')
    # 9 a Type3 font without /Resources whose glyph draws a form holding an image (the form is found in the page's resources)
    f9 = form(pdf, b'1000 0 0 1000 0 0 cm /Im9 Do', [0, 0, 1000, 1000], res=xo(Im9=IM()))
    t3 = Dictionary(Type=Name.Font, Subtype=Name.Type3, FontBBox=Array([0, 0, 1000, 1000]), FontMatrix=Array([0.001, 0, 0, 0.001, 0, 0]),
                    CharProcs=Dictionary(g=Stream(pdf, b'1000 0 0 0 1000 1000 d1 /Fm9 Do')), Encoding=Dictionary(Type=Name.Encoding, Differences=Array([65, Name.g])),
                    FirstChar=65, LastChar=65, Widths=Array([1000]))
    page(Dictionary(XObject=Dictionary(Fm9=f9, Im9p=IM()), Font=Dictionary(T3=t3)), one('Im9p') + b'BT /T3 72 Tf 72 400 Td (A) Tj ET\n')
    # 10 and 11: X drawn at 1 in by the first content part and at 3 in by an unreadable second part; page 11 draws X at 1 in
    X = IM(); pg = pdf.add_blank_page(page_size=(612, 792)); pg.obj.Resources = xo(ImX=X)
    bad = Stream(pdf, b'\x00\x01 this is not a flate stream \xff\xfe', Filter=Name.FlateDecode)
    pg.obj.Contents = Array([Stream(pdf, one('ImX')), bad])
    page(xo(ImX=X), one('ImX'))
    # 12 an image only in an annotation's appearance
    pg = page(Dictionary(), b'0 g 72 700 20 20 re f\n'); annots(pg, stamp(pdf, [72, 100, 144, 172], form(pdf, b'72 0 0 72 0 0 cm /Im12 Do', [0, 0, 72, 72], res=xo(Im12=IM()))))
    # 13 a luminosity soft mask whose group form has no /Resources and draws the page's image name over the whole page
    g13 = form(pdf, b'612 0 0 792 0 0 cm /Im13 Do', [0, 0, 612, 792], Group=Dictionary(S=Name.Transparency, CS=Name.DeviceRGB))
    gs = Dictionary(Type=Name.ExtGState, SMask=Dictionary(Type=Name.Mask, S=Name.Luminosity, G=g13))
    page(Dictionary(XObject=Dictionary(Im13=IM()), ExtGState=Dictionary(GS1=gs)), one('Im13') + b'q /GS1 gs 0.5 g 0 0 612 792 re f Q\n')
    # 14 an appearance whose own /Resources hold a form without /Resources; that form draws the page's image name at 5 in (PDF.js and pdfium draw nothing there; viewers that follow PDF 1.1's rule draw the page's image)
    f14 = form(pdf, big5('Im14'), [0, 0, 360, 360])
    pg = page(xo(Im14=IM()), one('Im14')); annots(pg, stamp(pdf, [72, 100, 432, 460], form(pdf, b'/Fm14 Do', [0, 0, 360, 360], res=xo(Fm14=f14))))
    # 15 a form whose own ExtGState sets a luminosity soft mask; the mask's group has no /Resources and draws /Im15 (pdfium reads it with the page's resources)
    g15 = form(pdf, b'612 0 0 792 0 0 cm /Im15 Do', [0, 0, 612, 792], Group=Dictionary(S=Name.Transparency, CS=Name.DeviceRGB))
    gs15 = Dictionary(Type=Name.ExtGState, SMask=Dictionary(Type=Name.Mask, S=Name.Luminosity, G=g15))
    f15 = form(pdf, b'q /GS1 gs 0.5 g 0 0 612 792 re f Q', [0, 0, 612, 792], res=Dictionary(ExtGState=Dictionary(GS1=gs15)))
    page(Dictionary(XObject=Dictionary(Im15=IM(), Fm15=f15)), one('Im15') + b'/Fm15 Do\n')
    # 16 page 15's structure, but the soft-mask group has /Resources without /XObject; it draws /Im16 (pdfium reads the page's pictures then too)
    g16 = form(pdf, b'612 0 0 792 0 0 cm /Im16 Do', [0, 0, 612, 792], res=Dictionary(ExtGState=Dictionary()), Group=Dictionary(S=Name.Transparency, CS=Name.DeviceRGB))
    gs16 = Dictionary(Type=Name.ExtGState, SMask=Dictionary(Type=Name.Mask, S=Name.Luminosity, G=g16))
    f16 = form(pdf, b'q /GS1 gs 0.5 g 0 0 612 792 re f Q', [0, 0, 612, 792], res=Dictionary(ExtGState=Dictionary(GS1=gs16)))
    page(Dictionary(XObject=Dictionary(Im16=IM(), Fm16=f16)), one('Im16') + b'/Fm16 Do\n')
    # 17 page 14's structure, but the form in the appearance's resources has /Resources without /XObject (ProcSet only); it draws /Im17 at 5 in (pdfium reads the page's pictures)
    f17 = form(pdf, big5('Im17'), [0, 0, 360, 360], res=Dictionary(ProcSet=Array([Name.PDF, Name.ImageC])))
    pg = page(xo(Im17=IM()), one('Im17')); annots(pg, stamp(pdf, [72, 100, 432, 460], form(pdf, b'/Fm17 Do', [0, 0, 360, 360], res=xo(Fm17=f17))))
    # 18 an appearance draws a form with its own pictures, which draws a form without /Resources, then draws that form itself, where the image name it draws is missing (PDF.js and pdfium draw nothing there; viewers that follow PDF 1.1's rule draw the page's image)
    x18 = form(pdf, big5('Im18'), [0, 0, 360, 360])
    fm18 = form(pdf, b'/X18 Do', [0, 0, 360, 360], res=xo(X18=x18, Im18=IM()))
    pg = page(xo(Im18=IM()), one('Im18')); annots(pg, stamp(pdf, [72, 100, 432, 460], form(pdf, b'/Fm18 Do /X18 Do', [0, 0, 360, 360], res=xo(Fm18=fm18, X18=x18))))
    pdf.save(path, compress_streams=False)


def raw(path):
    pdf = pikepdf.new(); pg = pdf.add_blank_page(page_size=(612, 792))
    def rawimg(w, h, seed): return Stream(pdf, noise_rgb(w, h, 10, seed).tobytes(), Type=Name.XObject, Subtype=Name.Image, Width=w, Height=h, ColorSpace=Name.DeviceRGB, BitsPerComponent=8)
    pg.obj.Resources = xo(ImBig=rawimg(2400, 1600, 1), ImSmall=rawimg(100, 100, 2))
    pg.obj.Contents = Stream(pdf, b'q 144 0 0 96 72 600 cm /ImBig Do Q\nq 72 0 0 72 72 480 cm /ImSmall Do Q\n')
    pdf.save(path, compress_streams=False)


def two(path):
    pdf = pikepdf.new(); pg = pdf.add_blank_page(page_size=(612, 792))
    pg.obj.Resources = xo(ImT=dct(pdf, 2400, 1600, jpeg(noise_rgb(2400, 1600, 10), 88)))
    pg.obj.Contents = Stream(pdf, b'q 144 0 0 96 72 600 cm /ImT Do Q\n'); pg.obj.Thumb = thumb(pdf)
    pdf.save(path, compress_streams=False)


def exif_jpg(path):
    im = Image.new('RGB', (2400, 1200), (240, 240, 240)); d = ImageDraw.Draw(im)
    d.rectangle((0, 0, 1199, 599), fill=(220, 40, 40)); d.rectangle((1200, 0, 2399, 599), fill=(40, 80, 220))
    d.rectangle((0, 600, 1199, 1199), fill=(40, 170, 70)); d.rectangle((1200, 600, 2399, 1199), fill=(240, 200, 30))
    d.ellipse((100, 100, 400, 400), fill=(0, 0, 0))
    for k in range(0, 2400, 120): d.line((k, 0, k, 1200), fill=(255, 255, 255), width=3)
    ex = Image.Exif(); ex[0x0112] = 6
    open(path, 'wb').write(jpeg(im, 90, exif=ex.tobytes()))


def icc_jpg(path):
    open(path, 'wb').write(jpeg(noise_rgb(2400, 1600, 10), 88, icc=srgb_icc()))


def prot(path):
    pdf = pikepdf.new(); big_page1(pdf, jpeg(noise_rgb(3000, 2000, 10), 88))
    pdf.save(path, compress_streams=False, encryption=pikepdf.Encryption(user='dl1', owner='dl2', R=6))


def make(D):
    big(os.path.join(D, 'dl-big.pdf')); taint(os.path.join(D, 'dl-taint.pdf')); two(os.path.join(D, 'dl-two.pdf')); raw(os.path.join(D, 'dl-raw.pdf'))
    exif_jpg(os.path.join(D, 'dl-exif.jpg')); icc_jpg(os.path.join(D, 'dl-icc.jpg')); prot(os.path.join(D, 'dl-prot.pdf'))


if __name__ == '__main__':
    os.makedirs(sys.argv[1], exist_ok=True); make(sys.argv[1])
