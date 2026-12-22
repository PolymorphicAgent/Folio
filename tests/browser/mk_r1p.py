"""Fixtures of v1.9.1 fix round 1, group P: python mk_r1p.py <outdir> <tests dir>"""
import sys, pikepdf
d, t = sys.argv[1], sys.argv[2]
sys.path.insert(0, t)
from reportlab.pdfgen import canvas
from reportlab.lib.pagesizes import letter
W, H = letter
c = canvas.Canvas(d + '/r1p-base.pdf', pagesize=letter)
for i in range(2):
    c.setFont('Helvetica', 14); c.drawString(72, H - 100, 'Protection page %d' % (i + 1)); c.showPage()
c.save()

def enc(name, user, owner, R, **allow):
    p = pikepdf.open(d + '/r1p-base.pdf')
    p.save(d + '/' + name, encryption=pikepdf.Encryption(user=user, owner=owner, R=R, aes=True, allow=pikepdf.Permissions(**allow)),
           object_stream_mode=pikepdf.ObjectStreamMode.generate)

# only page assembly forbidden (P -1028), as public file 14: two passwords, and one for both
enc('r1p-lim.pdf', 'u1', 'o2', 4, modify_assembly=False)
enc('r1p-lim1.pdf', 'pw3', 'pw3', 4, modify_assembly=False)

def signed(p):
    """a /Sig value with a ByteRange, known /Contents bytes and /Perms /DocMDP"""
    sig = p.make_indirect(pikepdf.Dictionary(Type=pikepdf.Name.Sig, Filter=pikepdf.Name.Adobe_PPKLite, SubFilter=pikepdf.Name('/adbe.pkcs7.detached'),
        ByteRange=pikepdf.Array([0, 10, 20, 10]), Contents=pikepdf.String(bytes(range(1, 121)) + bytes(120)), M=pikepdf.String('D:20260101000000Z')))
    fld = p.make_indirect(pikepdf.Dictionary(FT=pikepdf.Name.Sig, T=pikepdf.String('Sig1'), V=sig, Type=pikepdf.Name.Annot, Subtype=pikepdf.Name.Widget,
        Rect=pikepdf.Array([0, 0, 0, 0]), P=p.pages[0].obj))
    p.pages[0].obj.Annots = pikepdf.Array([fld])
    p.Root.AcroForm = pikepdf.Dictionary(Fields=pikepdf.Array([fld]), SigFlags=3)
    p.Root.Perms = pikepdf.Dictionary(DocMDP=sig)

p = pikepdf.open(d + '/r1p-base.pdf'); signed(p)
p.save(d + '/r1p-sig.pdf')
p = pikepdf.open(d + '/r1p-base.pdf'); signed(p)
p.save(d + '/r1p-sig256.pdf', encryption=pikepdf.Encryption(user='u1', owner='o1', R=6, aes=True))
