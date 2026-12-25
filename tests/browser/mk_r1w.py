"""v1.9.1 fix round 1, group W (the writer): fixtures (make DIR, which needs DIR/pages.pdf and DIR/test.pdf) and a reader of a saved file (check FILE)."""
import json, sys
import pikepdf
from pikepdf import Name, Dictionary, Array, String


def add_annot(pg, a):
    if '/Annots' in pg.obj:
        pg.obj.Annots.append(a)
    else:
        pg.obj.Annots = Array([a])


def make(d):
    p = pikepdf.open(d + '/pages.pdf')
    while len(p.pages) > 5:
        del p.pages[len(p.pages) - 1]
    p.Root.PageLabels = Dictionary(Nums=Array([0, Dictionary(S=Name.r), 2, Dictionary(S=Name.D)]))
    p.save(d + '/r1w-lab.pdf')
    # a tagged base, and a tagged file to insert (their pages and links carry keys into their own trees)
    p = pikepdf.open(d + '/pages.pdf')
    p.Root.StructTreeRoot = p.make_indirect(Dictionary(Type=Name.StructTreeRoot, K=Array([]), ParentTree=Dictionary(Nums=Array([]))))
    p.Root.MarkInfo = Dictionary(Marked=True)
    for i, pg in enumerate(p.pages):
        pg.obj.StructParents = i
    p.save(d + '/r1w-struct.pdf')
    p = pikepdf.open(d + '/test.pdf')
    p.Root.StructTreeRoot = p.make_indirect(Dictionary(Type=Name.StructTreeRoot, K=Array([]), ParentTree=Dictionary(Nums=Array([]))))
    p.Root.MarkInfo = Dictionary(Marked=True)
    for i, pg in enumerate(p.pages):
        pg.obj.StructParents = 50 + i
    add_annot(p.pages[0], p.make_indirect(Dictionary(Type=Name.Annot, Subtype=Name.Link, Rect=Array([10, 10, 60, 30]), Border=Array([0, 0, 0]), StructParent=150, A=Dictionary(S=Name.URI, URI=String('https://example.com')))))
    p.save(d + '/r1w-ins.pdf')
    # a check box whose /AP /N is an indirect state dictionary
    p = pikepdf.open(d + '/test.pdf')
    while len(p.pages) > 1:
        del p.pages[1]
    pg = p.pages[0]
    st = lambda t: p.make_stream(t, Type=Name.XObject, Subtype=Name.Form, BBox=Array([0, 0, 20, 20]))
    nd = p.make_indirect(Dictionary(Yes=st(b'0 0 20 20 re S 4 4 12 12 re f'), Off=st(b'0 0 20 20 re S')))
    w = p.make_indirect(Dictionary(Type=Name.Annot, Subtype=Name.Widget, FT=Name.Btn, T=String('cb1'), V=Name.Off, AS=Name.Off, Rect=Array([60, 60, 80, 80]), F=4, P=pg.obj, AP=Dictionary(N=nd)))
    add_annot(pg, w)
    p.Root.AcroForm = Dictionary(Fields=Array([w]))
    p.save(d + '/r1w-cb.pdf')
    # a signed file (a certified one: /DocMDP)
    p = pikepdf.open(d + '/test.pdf')
    pg = p.pages[0]
    sg = p.make_indirect(Dictionary(Type=Name.Sig, Filter=Name.Adobe_PPKLite, SubFilter=Name('/adbe.pkcs7.detached'), ByteRange=Array([0, 10, 20, 30]), Contents=String(b'\x00' * 16), Name=String('Tester')))
    w = p.make_indirect(Dictionary(Type=Name.Annot, Subtype=Name.Widget, FT=Name.Sig, T=String('Signature1'), Rect=Array([50, 50, 200, 100]), F=4, V=sg, P=pg.obj))
    add_annot(pg, w)
    p.Root.AcroForm = Dictionary(Fields=Array([w]), SigFlags=3)
    p.Root.Perms = Dictionary(DocMDP=sg)
    p.save(d + '/r1w-signed.pdf')


def check(f):
    p = pikepdf.open(f)
    r = p.Root
    o = {}
    o['sps'] = [pg.obj.get('/StructParents') is not None and int(pg.obj.StructParents) for pg in p.pages]
    o['sp'] = [sum(1 for a in pg.obj.get('/Annots', []) if '/StructParent' in a) for pg in p.pages]
    o['tree'] = '/StructTreeRoot' in r
    o['labels'] = [pg.label for pg in p.pages] if '/PageLabels' in r else None
    cb = []
    for pg in p.pages:
        for a in pg.obj.get('/Annots', []):
            if a.get('/Subtype') == '/Widget' and '/AP' in a:
                n = a.AP.N
                cb.append([list(n.Yes.objgen), list(n.Off.objgen)] if '/Yes' in n else None)
    o['cb'] = cb
    print(json.dumps(o))


if __name__ == '__main__':
    (make if sys.argv[1] == 'make' else check)(sys.argv[2])
