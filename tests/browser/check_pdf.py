"""Facts about a saved PDF, or a zip of PDFs, as JSON for the browser smoke test.
Usage: python check_pdf.py file '{"find": ["text"], "px": [[page, x0, y0, x1, y1], ...]}'
pic boxes ([page, x0, y0, x1, y1] in points) give the mean R, G, B inside the page's largest /Image.
px regions are in points from the rendered page's top-left; each gives [min luminance, mean R, mean G, mean B]."""
import io, json, sys, zipfile
import pikepdf, pypdfium2 as pdfium

def facts(data, q):
    pdf = pikepdf.open(io.BytesIO(data))
    pages = list(pdf.pages)
    idx = {p.obj.objgen: i for i, p in enumerate(pages)}
    f = {'n': len(pages), 'rot': [int(p.obj.get('/Rotate', 0)) for p in pages],
         'crop': [[round(float(x), 2) for x in p.obj.get('/CropBox', p.obj.get('/MediaBox'))] for p in pages],
         'info': {str(k)[1:]: str(v) for k, v in pdf.docinfo.items()}, 'xmp': '/Metadata' in pdf.Root,
         'annots': [[str(a.get('/Subtype')) for a in p.obj.get('/Annots', [])] for p in pages],
         'pok': all(a.get('/P') is None or a.get('/P').objgen == p.obj.objgen for p in pages for a in p.obj.get('/Annots', []))}
    def annx(p):
        arr = list(p.obj.get('/Annots', [])); og = [a.objgen for a in arr]; out = []
        def rnd(x):
            return round(float(x), 6)
        def nfs(arr):
            # a /Measure number format array as [C, D, F] triples (C at full precision)
            return [[float(n.get('/C', 0)), int(n.get('/D', 0)), str(n.get('/F', ''))] for n in arr]
        for a in arr:
            irt = a.get('/IRT')
            m = a.get('/Measure')
            ap = a.get('/AP')
            apn = None
            if q.get('apn') and str(a.get('/Subtype')) in ('/Line', '/PolyLine', '/Polygon'):
                # the decoded appearance stream (a widget's state dictionary is not a stream)
                try:
                    n = ap.get('/N') if ap is not None else None
                    if isinstance(n, pikepdf.Stream): apn = n.read_bytes().decode('latin-1')
                except Exception:
                    apn = None
            out.append({'s': str(a.get('/Subtype')), 't': str(a.get('/T', '')), 'c': str(a.get('/Contents', '')), 'ap': '/AP' in a,
                        'irt': og.index(irt.objgen) if irt is not None and irt.objgen in og else None,
                        'q': len(a.get('/QuadPoints', [])), 'ink': len(a.get('/InkList', [])), 'le': [str(x) for x in a.get('/LE', [])],
                        'uri': str(a['/A'].get('/URI', '')) if '/A' in a else '', 'dest': idx.get(a['/Dest'][0].objgen) if '/Dest' in a and len(a['/Dest']) else None,
                        'it': str(a.get('/IT', '')), 'l': [rnd(x) for x in a.get('/L', [])], 'v': [rnd(x) for x in a.get('/Vertices', [])],
                        'r': [rnd(x) for x in a.get('/Rect', [])], 'f': int(a.get('/F', 0)),
                        'mc': {k[1:]: nfs(m[k]) for k in ('/X', '/D', '/A') if k in m} if m is not None else None, 'apn': apn})
        return out
    f['annx'] = [annx(p) for p in pages]
    def inh(x, key):
        for _ in range(32):
            if x is None: return None
            if key in x: return x[key]
            x = x.get('/Parent')
        return None
    def fields():
        out = []
        def walk(d, pre, depth):
            if depth > 30: return
            t = d.get('/T'); name = (pre + '.' if pre else '') + str(t) if t is not None else pre
            kids = list(d.get('/Kids', [])); sub = [k for k in kids if '/T' in k]
            for k in sub: walk(k, name, depth + 1)
            ws = [k for k in kids if '/T' not in k] if kids else [d]
            if ws:
                v = inh(d, '/V')
                out.append({'name': name, 'ft': str(inh(d, '/FT')), 'ff': int(inh(d, '/Ff') or 0),
                            'v': None if v is None else [str(x) for x in v] if isinstance(v, pikepdf.Array) else str(v),
                            'w': [{'as': str(w['/AS']) if '/AS' in w else None, 'pg': idx.get(w['/P'].objgen) if '/P' in w else None,
                                   'mkr': int(w['/MK'].get('/R', 0)) if '/MK' in w else 0, 'ap': '/AP' in w, 'r': [round(float(x), 1) for x in w.get('/Rect', [])]} for w in ws]})
        for d in pdf.Root.get('/AcroForm', {}).get('/Fields', []): walk(d, '', 0)
        return out
    f['fields'] = fields()
    f['fonts'] = [[str(x.get('/BaseFont')) for x in p.obj.get('/Resources', {}).get('/Font', {}).values()] if '/Font' in p.obj.get('/Resources', {}) else [] for p in pages]
    f['multiply'] = sum(1 for o in pdf.objects if isinstance(o, pikepdf.Dictionary) and str(o.get('/BM', '')) == '/Multiply')  # blend modes written
    f['resetgs'] = sum(1 for o in pdf.objects if isinstance(o, pikepdf.Dictionary) and str(o.get('/SMask', '')) == '/None' and str(o.get('/BM', '')) == '/Normal' and str(o.get('/OP', '')) == 'False')  # the reset states of an inserted back zone
    f['images'] = sum(1 for o in pdf.objects if isinstance(o, pikepdf.Stream) and o.get('/Subtype') == '/Image')
    out = []
    with pdf.open_outline() as ol:
        def walk(items, d):
            for it in items:
                dest = it.destination
                pg = idx.get(dest[0].objgen) if isinstance(dest, pikepdf.Array) and len(dest) else None
                out.append([d, str(it.title), pg]); walk(it.children, d + 1)
        walk(ol.root, 0)
    f['outline'] = out
    hay = b''
    for o in pdf.objects:
        if isinstance(o, pikepdf.Stream):
            try: hay += o.read_bytes() + b'\n'
            except Exception: pass
    f['found'] = [t for t in q.get('find', []) if t.encode('latin-1') in hay]
    if q.get('ops'):  # per page: the Tf (size) and fill color operators of its content
        f['ops'] = [[[str(op.operator), [round(float(x), 3) for x in op.operands if not isinstance(x, pikepdf.Name)]]
                     for op in pikepdf.parse_content_stream(pg) if str(op.operator) in ('Tf', 'rg', 'g', 'k')] for pg in pages]
    if q.get('gsbm'):  # per page: its ExtGState names and their blend modes
        f['gsbm'] = [{str(k): str(v.get('/BM', '')) for k, v in (p.obj.get('/Resources', {}).get('/ExtGState', {}) or {}).items()} for p in pages]
    if q.get('cs'):  # per page: its content streams, decoded, in order (latin-1 text)
        f['cs'] = [[x.read_bytes().decode('latin-1') for x in (list(c) if isinstance(c, pikepdf.Array) else [c])] if (c := p.obj.get('/Contents')) is not None else [] for p in pages]
    if q.get('pop'):  # per page: Ink and Popup counts, Popups whose /Parent is not an annotation of the page, Ink whose /Popup is not one
        f['pop'] = []
        for pg in pages:
            ann = list(pg.obj.get('/Annots', [])); og = {a.objgen for a in ann}
            f['pop'].append({'ink': sum(1 for a in ann if str(a.get('/Subtype')) == '/Ink'), 'popup': sum(1 for a in ann if str(a.get('/Subtype')) == '/Popup'),
                             'orphan': sum(1 for a in ann if str(a.get('/Subtype')) == '/Popup' and not ('/Parent' in a and a['/Parent'].objgen in og)),
                             'dangling': sum(1 for a in ann if str(a.get('/Subtype')) == '/Ink' and '/Popup' in a and a['/Popup'].objgen not in og)})
    if q.get('ink'):  # per page: Chrome's ink strokes (filled m, l.. paths inside /GOOG:INKIsInker marks, the cm followed): [n, first point, rg color]
        f['ink'] = []
        for pg in pages:
            out, mc, st, T, seg, col = [], [], [], [1, 0, 0, 1, 0, 0], None, None
            for op in pikepdf.parse_content_stream(pg):
                o, a = str(op.operator), [x for x in op.operands]
                if o == 'q': st.append(T)
                elif o == 'Q': T = st.pop() if st else T
                elif o == 'cm':
                    m = [float(x) for x in a]; T = [m[0] * T[0] + m[1] * T[2], m[0] * T[1] + m[1] * T[3], m[2] * T[0] + m[3] * T[2], m[2] * T[1] + m[3] * T[3], m[4] * T[0] + m[5] * T[2] + T[4], m[4] * T[1] + m[5] * T[3] + T[5]]
                elif o in ('BMC', 'BDC'): mc.append(str(a[0]) == '/GOOG:INKIsInker')
                elif o == 'EMC': mc and mc.pop()
                elif o == 'rg': col = [float(x) for x in a]
                elif o in ('m', 'l', 'h', 're', 'c', 'v', 'y'):
                    seg = seg or {'P': [], 'bad': False}
                    if o in ('m', 'l') and (o == 'm') == (not seg['P']): x, y = float(a[0]), float(a[1]); seg['P'].append([round(T[0] * x + T[2] * y + T[4], 2), round(T[1] * x + T[3] * y + T[5], 2)])
                    elif o != 'h': seg['bad'] = True
                elif o in ('f', 'F', 'f*', 'S', 's', 'B', 'B*', 'b', 'b*', 'n'):
                    if seg and not seg['bad'] and len(seg['P']) > 1 and o != 'n' and any(mc): out.append([len(seg['P']), seg['P'][0], col])
                    seg = None
            f['ink'].append(out)
    doc = pdfium.PdfDocument(data)
    if q.get('forms'): doc.init_forms()
    f['text'] = [doc[i].get_textpage().get_text_range() for i in range(len(doc))]
    if q.get('chars'):  # per page: each character with its box [left, bottom, right, top] as pdfium reads them
        f['chars'] = []
        for i in range(len(doc)):
            tp = doc[i].get_textpage(); f['chars'].append([[tp.get_text_range(k, 1)] + [round(v, 2) for v in tp.get_charbox(k)] for k in range(tp.count_chars())])
    if q.get('flatchars'):  # as chars, after pdfium flattens each page's annotations into its content (its text page has no annotation text otherwise)
        import pypdfium2.raw as pdfraw
        fd = pdfium.PdfDocument(data)
        for i in range(len(fd)): pdfraw.FPDFPage_Flatten(fd[i].raw, pdfraw.FLAT_NORMALDISPLAY)
        buf = io.BytesIO(); fd.save(buf); fd = pdfium.PdfDocument(buf.getvalue())
        f['flatchars'] = []
        for i in range(len(fd)):
            tp = fd[i].get_textpage(); f['flatchars'].append([[tp.get_text_range(k, 1)] + [round(v, 2) for v in tp.get_charbox(k)] for k in range(tp.count_chars())])
    f['px'] = []
    for pi, x0, y0, x1, y1 in q.get('px', []):
        im = doc[pi].render(scale=2).to_pil().convert('RGB').crop((int(x0 * 2), int(y0 * 2), int(x1 * 2), int(y1 * 2)))
        b = im.tobytes(); px = [b[i:i + 3] for i in range(0, len(b), 3)]; n = len(px)
        lum = [0.299 * r + 0.587 * g + 0.114 * b for r, g, b in px]
        f['px'].append([round(min(lum))] + [round(sum(c[k] for c in px) / n) for k in range(3)] + [round(max(lum))])
    if q.get('pic'):
        # the page's own largest /Image (the picture of a page saved as one), not the render: the mean R, G, B inside each box (in points from the page's top-left)
        f['pic'] = []
        for pi, x0, y0, x1, y1 in q['pic']:
            pg = pages[pi]; mb = [float(x) for x in pg.obj.get('/CropBox', pg.obj.get('/MediaBox'))]
            ims = [pikepdf.PdfImage(o) for o in pg.images.values()]
            if not ims: f['pic'].append(None); continue
            pim = max(ims, key=lambda i: i.width * i.height).as_pil_image().convert('RGB'); sc = pim.width / (mb[2] - mb[0])
            b = pim.crop((int(x0 * sc), int(y0 * sc), max(int(x0 * sc) + 1, int(x1 * sc)), max(int(y0 * sc) + 1, int(y1 * sc)))).resize((1, 1), 1).getpixel((0, 0))
            f['pic'].append(list(b))
    if q.get('cmp'):
        # screen vs file: the mean colour of each box (in points) in a screenshot of the page (q.cmp.png) and in pdfium's render at its scale
        from PIL import Image
        c = q['cmp']; sh = Image.open(c['png']).convert('RGB'); pw = doc[0].get_size()[0]; sc = sh.width / pw
        fi = doc[0].render(scale=sc).to_pil().convert('RGB')
        def mean(im, bx):
            x0, y0, x1, y1 = [int(round(v * sc)) for v in bx]
            b = im.crop((x0 + 1, y0 + 1, max(x0 + 2, x1 - 1), max(y0 + 2, y1 - 1))).resize((1, 1), Image.BOX).getpixel((0, 0))
            return list(b)
        f['cmp'] = [[mean(sh, bx), mean(fi, bx)] for bx in c['boxes']]
    return f

if __name__ == '__main__':
    data = open(sys.argv[1], 'rb').read()
    q = json.loads(sys.argv[2]) if len(sys.argv) > 2 else {}
    if data[:2] == b'PK':
        z = zipfile.ZipFile(io.BytesIO(data))
        out = []
        for n in z.namelist():
            b = z.read(n)
            if n.lower().endswith('.pdf'):
                p = pikepdf.open(io.BytesIO(b)); out.append([n, len(p.pages), len(p.Root.get('/AcroForm', {}).get('/Fields', []))])
            else:
                from PIL import Image
                im = Image.open(io.BytesIO(b)); out.append([n, im.width, im.height])
        print(json.dumps({'bad': z.testzip(), 'files': out}))
    else:
        print(json.dumps(facts(data, q)))
