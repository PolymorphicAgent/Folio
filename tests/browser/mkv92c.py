"""v1.9.1 wave 2, group C: fixtures for the catalog-on-save rows (make DIR) and a reader of what a download kept (check FILE)."""
import json, sys
import pikepdf
from pikepdf import Name, Dictionary, Array, String


def make(d):
    p = pikepdf.open(d + '/test.pdf')
    with p.open_metadata(set_pikepdf_as_editor=False) as m:
        m['pdfaid:part'] = '3'
        m['pdfaid:conformance'] = 'B'
        m['pdf:Producer'] = 'OldTool 1.0'
        m['xmp:ModifyDate'] = '2020-01-01T00:00:00Z'
        m['xmp:MetadataDate'] = '2020-01-01T00:00:00Z'
        m['dc:title'] = 'Archive copy'
    p.Root.OutputIntents = Array([p.make_indirect(Dictionary(Type=Name.OutputIntent, S=Name.GTS_PDFA1, OutputConditionIdentifier=String('sRGB')))])
    p.save(d + '/v92c-pdfa.pdf')
    p = pikepdf.open(d + '/test.pdf')
    p.Root.Metadata = p.make_stream(b'<?xpacket begin="x" id="W5M0MpCehiHzreSzNTczkc9d"?><x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" xmlns:pdfaid="http://www.aiim.org/pdfa/ns/id/" pdfaid:part="2"/></rdf:RDF></x:xmpmeta>')
    p.Root.Metadata.Type = Name.Metadata
    p.Root.Metadata.Subtype = Name.XML
    p.save(d + '/v92c-badxmp.pdf', compress_streams=False)
    raw = open(d + '/v92c-badxmp.pdf', 'rb').read()
    assert raw.count(b'</rdf:RDF>') == 1
    open(d + '/v92c-badxmp.pdf', 'wb').write(raw.replace(b'</rdf:RDF>', b'</rdf:RDX>'))  # a closing tag that matches nothing: not XML, and pikepdf leaves it alone

    def sigdoc(name, doc, perms):
        p = pikepdf.open(d + '/test.pdf')
        pg = p.pages[0]
        sg = p.make_indirect(Dictionary(Type=Name.Sig, Filter=Name.Adobe_PPKLite, SubFilter=Name('/adbe.pkcs7.detached'), ByteRange=Array([0, 10, 20, 30]), Contents=String(b'\x00' * 16), Name=String('Tester')))
        if doc:
            w = p.make_indirect(Dictionary(Type=Name.Annot, Subtype=Name.Widget, FT=Name.Sig, T=String('Signature1'), Rect=Array([50, 50, 200, 100]), F=4, V=sg, P=pg.obj))
            if '/Annots' in pg.obj:
                pg.obj.Annots.append(w)
            else:
                pg.obj.Annots = Array([w])
            p.Root.AcroForm = Dictionary(Fields=Array([w]), SigFlags=3)
        if perms == 'DocMDP':
            p.Root.Perms = Dictionary(DocMDP=sg)
        if perms == 'UR3':
            p.Root.Perms = Dictionary(UR3=p.make_indirect(Dictionary(Type=Name.Sig, Filter=Name.Adobe_PPKLite, ByteRange=Array([0, 1, 2, 3]), Contents=String(b'\x00' * 8))))
        p.save(d + '/' + name)
    sigdoc('v92c-signed.pdf', True, 'DocMDP')
    sigdoc('v92c-ur3.pdf', False, 'UR3')
    p = pikepdf.open(d + '/pages.pdf')
    p.Root.StructTreeRoot = p.make_indirect(Dictionary(Type=Name.StructTreeRoot, K=Array([]), ParentTree=Dictionary(Nums=Array([]))))
    p.Root.MarkInfo = Dictionary(Marked=True)
    for i, pg in enumerate(p.pages):
        pg.obj.StructParents = i
    lk = p.make_indirect(Dictionary(Type=Name.Annot, Subtype=Name.Link, Rect=Array([10, 10, 60, 30]), Border=Array([0, 0, 0]), StructParent=100, A=Dictionary(S=Name.URI, URI=String('https://example.com'))))
    pg = p.pages[4]
    if '/Annots' in pg.obj:
        pg.obj.Annots.append(lk)
    else:
        pg.obj.Annots = Array([lk])
    p.Root.PageLabels = Dictionary(Nums=Array([0, Dictionary(S=Name.r), 2, Dictionary(S=Name.D)]))
    p.save(d + '/v92c-struct.pdf')


def check(f):
    p = pikepdf.open(f)
    r = p.Root
    o = {}
    md = r.get('/Metadata')
    o['xmp'] = md.read_bytes().decode('utf-8', 'replace') if md is not None else None
    o['intent'] = '/OutputIntents' in r
    o['perms'] = [str(k) for k in r.Perms.keys()] if '/Perms' in r else None
    o['info'] = {str(k): str(v) for k, v in p.docinfo.items()}
    af = r.get('/AcroForm')
    o['sig'] = [f.get('/V') is not None for f in (af.Fields if af is not None else [])]
    o['struct'] = '/StructTreeRoot' in r
    o['mark'] = '/MarkInfo' in r
    o['sps'] = sum(1 for pg in p.pages if '/StructParents' in pg.obj)
    o['sp'] = sum(1 for pg in p.pages for a in pg.obj.get('/Annots', []) if '/StructParent' in a)
    o['labels'] = [pg.label for pg in p.pages] if '/PageLabels' in r else None
    print(json.dumps(o))


if __name__ == '__main__':
    (make if sys.argv[1] == 'make' else check)(sys.argv[2])
