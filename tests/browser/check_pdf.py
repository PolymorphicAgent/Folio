"""Facts about a saved PDF, or a zip of PDFs, as JSON for the browser smoke test.
Usage: python check_pdf.py file '{"find": ["text"], "px": [[page, x0, y0, x1, y1], ...]}'
pic boxes ([page, x0, y0, x1, y1] in points) give the mean R, G, B inside the page's largest /Image.
t3: Type3 fonts (glyphs, widths, ToUnicode, Tj codes); grp: transparency-group forms; inkx: {png, boxes} ink edges and column runs in pdfium's render and a screenshot; inkb: {boxes, png, scale, origin} ink bounds and area; grp 'full': group forms with their whole decoded body.
imgs: every image stream (imgfacts), pw: the password to open with, gridcmp: two renders compared (gridcmp); a zip's PDFs get their own facts under 'members' with imgs.
ap: each annotation's /AP /N stream, decoded.
px regions are in points from the rendered page's top-left; each gives [min luminance, mean R, mean G, mean B]."""
import io, json, sys, zipfile
import pikepdf, pypdfium2 as pdfium

def t3facts(pdf, pages, want_t3, want_grp):
    """Type3 fonts (q.t3) and transparency-group forms (q.grp) found by walking the pages' resources, annotation appearances and nested forms.
    A font is keyed by object number and generation ('n,g'); where lists where it was found ('page0', 'ap0.1', 'form:n,g')."""
    fonts, groups, err = {}, [], []
    def cmap(tu):
        out = {}
        try: txt = tu.read_bytes().decode('latin-1')
        except Exception as e: err.append('tounicode: %s' % e); return out
        def dec(h):
            raw = bytes.fromhex(h)
            return raw.decode('utf-16-be', 'surrogatepass') if len(raw) % 2 == 0 else raw.decode('latin-1')
        import re
        for blk in re.findall(r'beginbfchar(.*?)endbfchar', txt, re.S):
            for a, b in re.findall(r'<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]*)>', blk): out[int(a, 16)] = dec(b)
        for blk in re.findall(r'beginbfrange(.*?)endbfrange', txt, re.S):
            for a, b, c in re.findall(r'<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>', blk):
                for k in range(int(a, 16), int(b, 16) + 1):
                    base = dec(c); out[k] = base[:-1] + chr(ord(base[-1]) + k - int(a, 16)) if base else ''
        return out
    def note_font(fd, where):
        key = '%d,%d' % fd.objgen
        if key in fonts:
            if where not in fonts[key]['where']: fonts[key]['where'].append(where)
            return key
        cps = fd.get('/CharProcs', {}); glyphs = {}
        enc = fd.get('/Encoding', {}); diff = list(enc.get('/Differences', [])) if hasattr(enc, 'get') else []
        names, cur = {}, 0
        for x in diff:
            if isinstance(x, pikepdf.Name): names[str(x)[1:]] = cur; cur += 1
            else: cur = int(x)
        res = fd.get('/Resources', {}); xo = res.get('/XObject', {}) if hasattr(res, 'get') else {}
        for nm, st in cps.items():
            code = names.get(str(nm)[1:])
            if code is None:
                try: code = int(str(nm)[1:])
                except Exception: code = None
            try: body = st.read_bytes().decode('latin-1')
            except Exception: body = ''
            import re
            kind = 'd1' if re.search(r'(?<![A-Za-z0-9])d1(?![A-Za-z0-9])', body) else 'd0'
            g = {'kind': kind, 'img': None}
            import re
            m = re.search(r'/(\S+) Do', body)
            if m and ('/' + m.group(1)) in xo:
                im = xo['/' + m.group(1)]
                g['img'] = {'mask': bool(im.get('/ImageMask', False)), 'smask': '/SMask' in im, 'w': int(im['/Width']), 'h': int(im['/Height']), 'bpc': int(im.get('/BitsPerComponent', 0)), 'decode': '/Decode' in im}
            g['body'] = body[:200]
            glyphs[str(code)] = g
        fonts[key] = {'name': str(fd.get('/Name', '')), 'basefont': str(fd.get('/BaseFont', '')), 'where': [where], 'n': len(cps),
                      'first': int(fd.get('/FirstChar', 0)), 'last': int(fd.get('/LastChar', 0)),
                      'widths': [float(x) for x in fd.get('/Widths', [])], 'fm': [float(x) for x in fd.get('/FontMatrix', [])],
                      'bbox': [float(x) for x in fd.get('/FontBBox', [])], 'glyphs': glyphs,
                      'tu': {str(k): v for k, v in cmap(fd['/ToUnicode']).items()} if '/ToUnicode' in fd else None, 'tj': [], 'codes': sorted(int(k) for k in glyphs if k != 'None')}
        return key
    seen_forms = set()
    def scan(stream, res, where, depth):
        """walk one content stream: the Tj and TJ bytes per Type3 font (Tf-aware), and the forms it draws"""
        if depth > 8: return
        fres = res.get('/Font', {}) if res is not None and hasattr(res, 'get') else {}
        xres = res.get('/XObject', {}) if res is not None and hasattr(res, 'get') else {}
        cur, st = None, []
        try: ops = list(pikepdf.parse_content_stream(stream))
        except Exception as e: err.append('content: %s' % e); return
        for op in ops:
            o, a = str(op.operator), list(op.operands)
            if o == 'q': st.append(cur)
            elif o == 'Q': cur = st.pop() if st else cur
            elif o == 'Tf':
                fd = fres.get(a[0]) if a else None
                cur = note_font(fd, where) if fd is not None and str(fd.get('/Subtype')) == '/Type3' else None
                if cur is not None and str(a[0]) not in fonts[cur].setdefault('rn', []): fonts[cur]['rn'].append(str(a[0]))  # the resource names a content stream shows it by
            elif o in ('Tj', "'", '"') and cur: fonts[cur]['tj'].append(list(bytes(a[-1])))
            elif o == 'TJ' and cur: fonts[cur]['tj'].append([c for x in a[0] if isinstance(x, pikepdf.String) for c in bytes(x)])
            elif o == 'Do' and a and a[0] in xres:
                fx = xres[a[0]]
                if str(fx.get('/Subtype')) == '/Form': form(fx, res, where, depth + 1)
    def form(fx, parent_res, where, depth):
        key = '%d,%d' % fx.objgen
        r = fx.get('/Resources', parent_res)
        if '/Group' in fx and str(fx['/Group'].get('/S')) == '/Transparency' and key not in seen_forms:
            seen_forms.add(key)
            try: body = fx.read_bytes().decode('latin-1')
            except Exception: body = ''
            groups.append({'id': key, 'where': where, 'bbox': [round(float(x), 2) for x in fx.get('/BBox', [])], 'tj': body.count(' Tj') + body.count('>Tj'), 'do': body.count(' Do'),
                           'k': bool(fx['/Group'].get('/K', False)), 'cs': str(fx['/Group'].get('/CS', '')), 'text': body[:300], **({'body': body} if want_grp == 'full' else {})})
        if (key, where) in seen_forms: return
        seen_forms.add((key, where))
        for fk, fd in (r.get('/Font', {}) if hasattr(r, 'get') else {}).items():
            if str(fd.get('/Subtype')) == '/Type3': note_font(fd, 'form:' + key)
        scan(fx, r, 'form:' + key, depth)
    for i, p in enumerate(pages):
        r = p.obj.get('/Resources', {})
        for fk, fd in (r.get('/Font', {}) if hasattr(r, 'get') else {}).items():
            if str(fd.get('/Subtype')) == '/Type3': note_font(fd, 'page%d' % i)
        try: scan(p, r, 'page%d' % i, 0)
        except Exception as e: err.append('page %d: %s' % (i, e))
        # a page's own xobject forms that no content reaches are still read below
        for xk, fx in (r.get('/XObject', {}) if hasattr(r, 'get') else {}).items():
            if str(fx.get('/Subtype')) == '/Form': form(fx, r, 'page%d' % i, 1)
        for j, a in enumerate(p.obj.get('/Annots', [])):
            try:
                n = a['/AP']['/N']
                if isinstance(n, pikepdf.Stream):
                    ar = n.get('/Resources', {})
                    for fk, fd in (ar.get('/Font', {}) if hasattr(ar, 'get') else {}).items():
                        if str(fd.get('/Subtype')) == '/Type3': note_font(fd, 'ap%d.%d' % (i, j))
                    form(n, ar, 'ap%d.%d' % (i, j), 1)
            except Exception as e: err.append('annot %d.%d: %s' % (i, j, e))
    return fonts, groups, err

def inkx(doc, q, pages):
    """q.inkx: {png (a screenshot of page 0, optional), boxes: [[page, x0, y0, x1, y1] in pt from the top-left]}.
    Per box the ink edges (left, right, in pt from the box's left) and the column runs (runs closer than 1 pt merged), in pdfium's render of the page
    and, when a screenshot is given, in the screenshot at the same scale. Ink is a pixel differing from the band's own background (the median of its corners) by more than 40."""
    from PIL import Image
    c = q['inkx']; sh = Image.open(c['png']).convert('RGB') if c.get('png') else None
    def edges(im, x0, y0, x1, y1, sc):
        im = im.crop((int(round(x0 * sc)), int(round(y0 * sc)), int(round(x1 * sc)), int(round(y1 * sc)))); w, h = im.size
        if not w or not h: return {'l': None, 'r': None, 'runs': [], 'n': 0}
        px = im.load(); cs = sorted(px[x, y] for x, y in ((0, 0), (w - 1, 0), (0, h - 1), (w - 1, h - 1)))
        bg = tuple(sorted(v[k] for v in cs)[1] for k in range(3))
        cols = [any(max(abs(px[x, y][k] - bg[k]) for k in range(3)) > 40 for y in range(h)) for x in range(w)]
        runs, st = [], None
        for x in range(w + 1):
            on = x < w and cols[x]
            if on and st is None: st = x
            if not on and st is not None:
                a, b = st / sc, x / sc
                if runs and a - runs[-1][1] < 1: runs[-1][1] = b
                else: runs.append([a, b])
                st = None
        return {'l': round(runs[0][0], 2) if runs else None, 'r': round(runs[-1][1], 2) if runs else None, 'runs': [[round(a, 2), round(b, 2)] for a, b in runs], 'n': sum(cols)}
    out = []
    for pi, x0, y0, x1, y1 in c['boxes']:
        pg = doc[pi]; pw = pg.get_size()[0]
        sc = sh.width / pw if sh is not None else 2
        fi = pg.render(scale=sc).to_pil().convert('RGB')
        out.append({'file': edges(fi, x0, y0, x1, y1, sc), 'shot': edges(sh, x0, y0, x1, y1, sc) if sh is not None else None})
    return out

def inkb(doc, q):
    """q.inkb: {boxes: [[page, x0, y0, x1, y1] in pt from the page's top-left], png (optional screenshot), scale (pixels per pt of the screenshot, default: its width over page 0's),
    origin ([x, y] in pt of the screenshot's top-left corner, default [0, 0]: a clipped screenshot), dark (ink threshold, default 40)}.
    Per box the ink's bounds in pt (l, r, t, b: page coordinates; None without ink), the ink's pixel count n and its area in pt^2 (n / scale^2), for pdfium's render at the
    screenshot's scale (file) and for the screenshot itself (shot). Ink is a pixel differing from the box's own background (the median of its corners) by more than the threshold."""
    from PIL import Image
    c = q['inkb']; sh = Image.open(c['png']).convert('RGB') if c.get('png') else None
    org = c.get('origin') or [0, 0]; thr = c.get('dark', 40)
    pw0 = doc[0].get_size()[0]
    sc = c.get('scale') or (sh.width / pw0 if sh is not None else 2)
    def meas(im, ox, oy, x0, y0, x1, y1):
        im = im.crop((int(round((x0 - ox) * sc)), int(round((y0 - oy) * sc)), int(round((x1 - ox) * sc)), int(round((y1 - oy) * sc)))); w, h = im.size
        if not w or not h: return {'l': None, 'r': None, 't': None, 'b': None, 'n': 0, 'area': 0}
        px = im.load(); cs = sorted(px[x, y] for x, y in ((0, 0), (w - 1, 0), (0, h - 1), (w - 1, h - 1)))
        bg = tuple(sorted(v[k] for v in cs)[1] for k in range(3))
        xs0, xs1, ys0, ys1, n = None, None, None, None, 0
        for y in range(h):
            for x in range(w):
                if max(abs(px[x, y][k] - bg[k]) for k in range(3)) > thr:
                    n += 1
                    if xs0 is None or x < xs0: xs0 = x
                    if xs1 is None or x > xs1: xs1 = x
                    if ys0 is None or y < ys0: ys0 = y
                    if ys1 is None or y > ys1: ys1 = y
        if not n: return {'l': None, 'r': None, 't': None, 'b': None, 'n': 0, 'area': 0}
        return {'l': round(x0 + xs0 / sc, 2), 'r': round(x0 + (xs1 + 1) / sc, 2), 't': round(y0 + ys0 / sc, 2), 'b': round(y0 + (ys1 + 1) / sc, 2), 'n': n, 'area': round(n / sc / sc, 2)}
    out, cache = [], {}
    for pi, x0, y0, x1, y1 in c['boxes']:
        if pi not in cache: cache[pi] = doc[pi].render(scale=sc).to_pil().convert('RGB')
        out.append({'file': meas(cache[pi], 0, 0, x0, y0, x1, y1), 'shot': meas(sh, org[0], org[1], x0, y0, x1, y1) if sh is not None else None})
    return out

def imgfacts(pdf, pages):
    """q.imgs: every image stream as [obj 'n,g', W, H, Filter, ColorSpace, BPC, DecodeParms, smaskW, smaskH, rawLen, sha1(raw), dict, qsum, where]; dict is the dictionary as sorted text
    without /Length and with references as 'R' (object numbers change between files); qsum is a DCT image's first quantization table's sum (else None); where lists 'p<page>:/Name'
    for each place a page's content draws it (through forms too), 'thumb:p<page>' for a thumbnail. An image no walk reaches (an annotation appearance's) has an empty list.
    Second result: per page {'thumb': bool, 'cf': the /Filter of each /Contents part (None for none)}. Entries are sorted by object."""
    import hashlib, re
    where = {}
    def add(o, w): where.setdefault('%d,%d' % o.objgen, []).append(w)
    def walk(ops_src, res, tag, depth, seen):
        if depth > 12: return
        xres = res.get('/XObject', {}) if res is not None and hasattr(res, 'get') else {}
        try: ops = list(pikepdf.parse_content_stream(ops_src))
        except Exception: return
        for op in ops:
            if str(op.operator) == 'Do' and op.operands and op.operands[0] in xres:
                x = xres[op.operands[0]]
                st = str(x.get('/Subtype'))
                if st == '/Image': add(x, '%s:%s' % (tag, str(op.operands[0])))
                elif st == '/Form' and x.objgen not in seen:
                    walk(x, x.get('/Resources', res), tag, depth + 1, seen | {x.objgen})
    per = []
    for i, p in enumerate(pages):
        c = p.obj.get('/Contents'); parts = list(c) if isinstance(c, pikepdf.Array) else ([c] if c is not None else [])
        res = p.obj.get('/Resources')
        for part in parts:
            walk(part, res, 'p%d' % i, 0, set())
        th = p.obj.get('/Thumb')
        if th is not None: add(th, 'thumb:p%d' % i)
        per.append({'thumb': th is not None, 'cf': [None if not isinstance(x, pikepdf.Stream) else (None if '/Filter' not in x else re.sub(r'\s+', ' ', x['/Filter'].unparse().decode('latin-1'))) for x in parts]})
    def txt(v):
        if isinstance(v, bool): return 'true' if v else 'false'
        if not hasattr(v, 'unparse'): return str(v)
        return re.sub(r'\d+ \d+ R', 'R', v.unparse().decode('latin-1'))
    out = []
    for o in pdf.objects:
        if not (isinstance(o, pikepdf.Stream) and o.get('/Subtype') == '/Image'): continue
        raw = o.read_raw_bytes(); key = '%d,%d' % o.objgen; sm = o.get('/SMask')
        flt = o.get('/Filter'); qsum = None
        if flt is not None and txt(flt) == '/DCTDecode':
            try:
                from PIL import Image
                qsum = sum(Image.open(io.BytesIO(raw)).quantization[0])
            except Exception: qsum = None
        d = ' '.join('%s %s' % (k, txt(v)) for k, v in sorted(o.items()) if k != '/Length')
        out.append([key, int(o['/Width']), int(o['/Height']), None if flt is None else txt(flt), txt(o['/ColorSpace']) if '/ColorSpace' in o else None,
                    int(o['/BitsPerComponent']) if '/BitsPerComponent' in o else None, txt(o['/DecodeParms']) if '/DecodeParms' in o else None,
                    int(sm['/Width']) if sm is not None else None, int(sm['/Height']) if sm is not None else None, len(raw), hashlib.sha1(raw).hexdigest(), d, qsum, where.get(key, [])])
    out.sort(key=lambda r: tuple(int(x) for x in r[0].split(',')))
    return out, per

def gridcmp(q):
    """q.gridcmp: {a: {path, page, box}, b: {path, page, box}, scale (default 2)}; each box is [x0, y0, x1, y1] in pt from the page's top-left (the image's). Both pages are
    rendered by pdfium at the same scale, cropped to the box, shrunk to 8x8 with Pillow's BOX filter, and the largest difference of any channel of any block is {'max': n, 'n': 64}.
    Measured: the same picture <= 1, flipped 79, channels swapped 63; a predictor decoded wrongly is not seen (the unit rows guard that)."""
    from PIL import Image
    c = q['gridcmp']; sc = c.get('scale', 2); vals = []
    for k in ('a', 'b'):
        s = c[k]; d = pdfium.PdfDocument(open(s['path'], 'rb').read(), password=s.get('pw'))
        im = d[s.get('page', 0)].render(scale=sc).to_pil().convert('RGB')
        x0, y0, x1, y1 = [int(round(v * sc)) for v in s['box']]
        vals.append(list(im.crop((x0, y0, x1, y1)).resize((8, 8), Image.BOX).tobytes()))
    return {'max': max(abs(a - b) for a, b in zip(*vals)), 'n': 64}

def imgcmp(pdf, pages, c):
    """q.imgcmp: {zip, pdf?, pw?}: per page, the one image the page draws (pikepdf's PdfImage), turned by the page's /Rotate, against the PNG of that page in the zip (Save pages as images).
    The member is picked by its page number (the ' page N.' in its name), never by list order. /Rotate turns clockwise, so Pillow needs rotate(-r, expand=True).
    Per page [sameSize, maxDiff, blockMaxDiff]: maxDiff is the largest channel difference of any pixel; blockMaxDiff the same after both images are shrunk to (max(1, w // 16), max(1, h // 16)) with
    Pillow's BOX filter, so each block is 16 by 16 pixels. A page without exactly one image, or without a member, gives null. pdf (a path) replaces the file being read."""
    import re
    from PIL import Image, ImageChops
    if c.get('pdf'): pdf = pikepdf.open(c['pdf'], password=c.get('pw', '')); pages = list(pdf.pages)
    z = zipfile.ZipFile(c['zip']); mem = {}
    for n in z.namelist():
        m = re.search(r' page (\d+)\.(png|jpg)$', n)
        if m: mem[int(m.group(1))] = n
    out = []
    for i, p in enumerate(pages):
        ims = list(p.images.values())
        if len(ims) != 1 or (i + 1) not in mem: out.append(None); continue
        im = pikepdf.PdfImage(ims[0]).as_pil_image().convert('RGB')
        im = im.rotate(-int(p.obj.get('/Rotate', 0)), expand=True)
        zi = Image.open(io.BytesIO(z.read(mem[i + 1]))).convert('RGB')
        if zi.size != im.size: out.append([False, 255, 255]); continue
        md = max(ImageChops.difference(im, zi).getextrema(), key=lambda e: e[1])[1]
        bw, bh = max(1, im.size[0] // 16), max(1, im.size[1] // 16)
        bd = max(ImageChops.difference(im.resize((bw, bh), Image.BOX), zi.resize((bw, bh), Image.BOX)).getextrema(), key=lambda e: e[1])[1]
        out.append([True, md, bd])
    return out

def facts(data, q):
    pdf = pikepdf.open(io.BytesIO(data), password=q.get('pw', ''))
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
    def raw(x):  # a number as written, unrounded
        return [float(v) for v in x]
    if q.get('boxes'):
        f['boxes'] = [[raw(p.obj['/MediaBox']), raw(p.obj['/CropBox']) if '/CropBox' in p.obj else None] for p in pages]  # per page [MediaBox, CropBox or null]
    if q.get('catkeys'):
        f['catkeys'] = sorted(str(k) for k in pdf.Root.keys())  # the catalog's keys
    if q.get('infokeys'):
        f['infokeys'] = sorted(str(k) for k in pdf.docinfo.keys()) if '/Info' in pdf.trailer else []  # the Info dictionary's keys, [] without one
    if q.get('pgkeys'):
        f['pgkeys'] = [sorted(str(k) for k in p.obj.keys()) for p in pages]  # per page: its keys
    if q.get('tid'):
        f['tid'] = [bytes(x).hex() for x in pdf.trailer['/ID']] if '/ID' in pdf.trailer else None  # the trailer's /ID as [first, second] in hex, or null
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
    f['na'] = bool(pdf.Root.get('/AcroForm', {}).get('/NeedAppearances', False))  # v1.4.2: Folio neither sets nor drops it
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
    if q.get('ap'):  # per page: each annotation's normal appearance stream, decoded (latin-1 text), or None
        def apn(a):
            try:
                n = a['/AP']['/N']
                return n.read_bytes().decode('latin-1') if isinstance(n, pikepdf.Stream) else None
            except Exception: return None
        f['ap'] = [[apn(a) for a in p.obj.get('/Annots', [])] for p in pages]
        f['apr'] = [[[round(float(x), 1) for x in a.get('/Rect', [])] for a in p.obj.get('/Annots', [])] for p in pages]  # the same annotations' rectangles, to find a widget's own appearance
        def apf(a):  # the Type3 fonts a normal appearance lists in its own /Resources: {resource name: the font's key in t3}
            try:
                n = a['/AP']['/N']
                fr = n.get('/Resources', {}).get('/Font', {}) if isinstance(n, pikepdf.Stream) else {}
                return {str(k): '%d,%d' % fd.objgen for k, fd in fr.items() if str(fd.get('/Subtype')) == '/Type3'}
            except Exception: return {}
        f['apf'] = [[apf(a) for a in p.obj.get('/Annots', [])] for p in pages]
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
    doc = pdfium.PdfDocument(data, password=q.get('pw'))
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
    if q.get('tboxes'):  # per page: pdfium's text rects with their text, [[text, left, bottom, right, top], ...] (pdfium has no words: each recognized word is its own run with a trailing space, hence the strip)
        f['tboxes'] = []
        for i in range(len(doc)):
            tp = doc[i].get_textpage(); row = []
            for k in range(tp.count_rects()):
                r = tp.get_rect(k); row.append([tp.get_text_bounded(*r).strip(), *[round(v, 3) for v in r]])
            f['tboxes'].append(row)
    if q.get('imgcmp'):
        try: f['imgcmp'] = imgcmp(pdf, pages, q['imgcmp'])
        except Exception as e: print('check_pdf imgcmp: %r' % e, file=sys.stderr); f['imgcmp'] = []; f.setdefault('err', []).append(repr(e))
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
    if q.get('t3') or q.get('grp'):  # Type3 fonts and transparency-group forms, see t3facts
        try:
            fn, gr, er = t3facts(pdf, pages, q.get('t3'), q.get('grp'))
            if q.get('t3'): f['t3'] = fn
            if q.get('grp'): f['grp'] = gr
            f['err'] = er
            for e in er: print('check_pdf: ' + e, file=sys.stderr)
        except Exception as e:
            print('check_pdf t3: %r' % e, file=sys.stderr); f['err'] = [repr(e)]
    if q.get('inkx'):
        try: f['inkx'] = inkx(doc, q, pages)
        except Exception as e: print('check_pdf inkx: %r' % e, file=sys.stderr); f['inkx'] = []; f.setdefault('err', []).append(repr(e))
    if q.get('inkb'):
        try: f['inkb'] = inkb(doc, q)
        except Exception as e: print('check_pdf inkb: %r' % e, file=sys.stderr); f['inkb'] = []; f.setdefault('err', []).append(repr(e))
    if q.get('imgs'):
        try: f['imgs'], f['impg'] = imgfacts(pdf, pages)
        except Exception as e: print('check_pdf imgs: %r' % e, file=sys.stderr); f['imgs'] = []; f['impg'] = []; f.setdefault('err', []).append(repr(e))
    if q.get('gridcmp'):
        try: f['gridcmp'] = gridcmp(q)
        except Exception as e: print('check_pdf gridcmp: %r' % e, file=sys.stderr); f['gridcmp'] = {}; f.setdefault('err', []).append(repr(e))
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
        out = []; members = {}
        for n in z.namelist():
            b = z.read(n)
            if n.lower().endswith('.pdf'):
                p = pikepdf.open(io.BytesIO(b)); out.append([n, len(p.pages), len(p.Root.get('/AcroForm', {}).get('/Fields', []))])
                if q.get('imgs'): members[n] = facts(b, q)
            else:
                from PIL import Image
                im = Image.open(io.BytesIO(b)); out.append([n, im.width, im.height])
        print(json.dumps({'bad': z.testzip(), 'files': out, **({'members': members} if q.get('imgs') else {})}))
    else:
        print(json.dumps(facts(data, q)))
