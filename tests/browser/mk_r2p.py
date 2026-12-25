"""v1.9.1 fix round 2, group P: fixtures (make DIR, which needs DIR/pages.pdf and DIR/test.pdf) and a reader of a saved file's page labels (labels FILE)."""
import json, sys
import pikepdf
from pikepdf import Name, Dictionary, Array, String


def make(d):
    # ten pages without labels
    p = pikepdf.open(d + '/pages.pdf')
    while len(p.pages) < 10:
        p.pages.append(p.pages[0])
    while len(p.pages) > 10:
        del p.pages[len(p.pages) - 1]
    p.save(d + '/r2p-base.pdf')
    # one page labelled iv
    p = pikepdf.open(d + '/pages.pdf')
    while len(p.pages) > 1:
        del p.pages[len(p.pages) - 1]
    p.Root.PageLabels = Dictionary(Nums=Array([0, Dictionary(S=Name.r, St=4)]))
    p.save(d + '/r2p-front.pdf')
    # a signed file
    p = pikepdf.open(d + '/test.pdf')
    pg = p.pages[0]
    sg = p.make_indirect(Dictionary(Type=Name.Sig, Filter=Name.Adobe_PPKLite, SubFilter=Name('/adbe.pkcs7.detached'), ByteRange=Array([0, 10, 20, 30]), Contents=String(b'\x00' * 16), Name=String('Tester')))
    w = p.make_indirect(Dictionary(Type=Name.Annot, Subtype=Name.Widget, FT=Name.Sig, T=String('Signature1'), Rect=Array([50, 50, 200, 100]), F=4, V=sg, P=pg.obj))
    pg.obj.Annots = Array([w])
    p.Root.AcroForm = Dictionary(Fields=Array([w]), SigFlags=3)
    p.Root.Perms = Dictionary(DocMDP=sg)
    p.save(d + '/r2p-signed.pdf')


if __name__ == '__main__':
    if sys.argv[1] == 'make':
        make(sys.argv[2])
    else:
        p = pikepdf.open(sys.argv[2])
        print(json.dumps({'labels': [pg.label for pg in p.pages] if '/PageLabels' in p.Root else None}))
