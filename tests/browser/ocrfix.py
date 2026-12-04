"""The OCR test fixtures: scan.png (four lines of text on a letter page at 150 dpi) and ocr-scan.json (what the
stand-in for tesseract.js answers: tesseract.js's `blocks` and the expected `lines`).
The committed fixtures in tests/browser/fixtures/ come from `python page.py --regen-ocr`, which needs the tesseract
binary (winget install UB-Mannheim.TesseractOCR). Without the fixtures page.py makes a stand-in from the words' own
boxes (synthetic(), not committed), so the suite runs without tesseract."""
import html, json, os, re, subprocess, sys
from PIL import Image, ImageDraw, ImageFont

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
import testenv

SW, SH = 1275, 1650  # letter at 150 dpi
TEXT = ['Folio reads scanned pages', 'The quick brown fox jumps over the lazy dog', 'Invoice 2026 total 1234 dollars', 'Recognized words become searchable text']
FIXTURES = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'fixtures')


def font():
    f = testenv.font('DejaVuSans.ttf')
    if not f:
        sys.exit('DejaVuSans.ttf is missing: run python tests/fetch_fonts.py')
    return ImageFont.truetype(f, 34)


def draw_scan(png):
    im = Image.new('L', (SW, SH), 255); dr = ImageDraw.Draw(im); fnt = font()
    for i, t in enumerate(TEXT):
        dr.text((120, 200 + i * 90), t, fill=0, font=fnt)
    im.save(png)


def doubtful(blocks):
    """Two doubtful words for Check doubtful words: one right (brown), one misread (dollars as dol1ars)."""
    for b_ in blocks:  # two doubtful words for Check doubtful words: one right, one misread
        for p_ in b_['paragraphs']:
            for l_ in p_['lines']:
                for w_ in l_['words']:
                    w_['confidence'] = 55 if w_['text'] == 'brown' else 41 if w_['text'] == 'dollars' else 95
                    if w_['text'] == 'dollars': w_['text'] = 'dol1ars'
    return blocks


def lines_of(blocks):
    return [' '.join(w['text'] for w in l['words']) for b in blocks for p in b['paragraphs'] for l in p['lines'] if l['words']]


def from_tesseract(png):
    try:
        run = subprocess.run(['tesseract', png, '-', '--dpi', '150', 'hocr'], capture_output=True, text=True, encoding='utf-8')
    except FileNotFoundError:
        sys.exit('tesseract is not installed (winget install UB-Mannheim.TesseractOCR), so the fixtures cannot be regenerated')
    if run.returncode != 0:
        sys.exit('tesseract failed (exit %d): %s' % (run.returncode, run.stderr.strip()[-400:]))
    hocr = run.stdout
    def bbox(t):
        return dict(zip(['x0', 'y0', 'x1', 'y1'], map(int, re.search(r'bbox (\d+) (\d+) (\d+) (\d+)', t).groups())))
    blocks = []
    for m in re.finditer(r"<(?:div|p|span) class='(ocr_carea|ocr_par|ocr_line|ocr_header|ocr_textfloat|ocr_caption|ocrx_word)'[^>]*?title=[\"']([^\"']*)[\"'][^>]*>([^<]*)", hocr):
        k, t, txt = m.groups()
        if k == 'ocr_carea': blocks.append({'bbox': bbox(t), 'paragraphs': []})
        elif k == 'ocr_par': blocks[-1]['paragraphs'].append({'bbox': bbox(t), 'lines': []})
        elif k == 'ocrx_word':
            cf = re.search(r'x_wconf (\d+)', t)
            blocks[-1]['paragraphs'][-1]['lines'][-1]['words'].append({'text': html.unescape(txt), 'bbox': bbox(t), 'confidence': int(cf.group(1)) if cf else 90})
        else:
            b = bbox(t); bl = re.search(r'baseline (-?[\d.]+) (-?[\d.]+)', t); xs = re.search(r'x_size ([\d.]+)', t)
            s_, o_ = (float(bl.group(1)), float(bl.group(2))) if bl else (0.0, 0.0)
            blocks[-1]['paragraphs'][-1]['lines'].append({'bbox': b, 'baseline': {'x0': b['x0'], 'y0': b['y1'] + o_, 'x1': b['x1'], 'y1': b['y1'] + o_ + s_ * (b['x1'] - b['x0'])},
                'rowAttributes': {'rowHeight': float(xs.group(1)) if xs else b['y1'] - b['y0']}, 'words': []})
    got = lines_of(blocks)
    if len(got) != len(TEXT) or any(len(g) < 8 for g in got):
        sys.exit('tesseract read %d lines (expected %d), refusing to write the fixtures: %r' % (len(got), len(TEXT), got))
    return doubtful(blocks)


def synthetic():
    """Blocks made from the words' own boxes: the same shape tesseract's hOCR gives, one block of lines of words."""
    fnt = font(); im = Image.new('L', (SW, SH), 255); dr = ImageDraw.Draw(im); asc = fnt.getmetrics()[0]
    lines = []
    for i, t in enumerate(TEXT):
        y = 200 + i * 90; words = []
        for k, w in enumerate(t.split(' ')):
            x = 120 + dr.textlength(' '.join(t.split(' ')[:k]) + (' ' if k else ''), font=fnt)
            x0, y0, x1, y1 = dr.textbbox((x, y), w, font=fnt)
            words.append({'text': w, 'bbox': {'x0': round(x0), 'y0': round(y0), 'x1': round(x1), 'y1': round(y1)}, 'confidence': 95})
        b = {'x0': min(w['bbox']['x0'] for w in words), 'y0': min(w['bbox']['y0'] for w in words), 'x1': max(w['bbox']['x1'] for w in words), 'y1': max(w['bbox']['y1'] for w in words)}
        base = y + asc
        lines.append({'bbox': b, 'baseline': {'x0': b['x0'], 'y0': base, 'x1': b['x1'], 'y1': base}, 'rowAttributes': {'rowHeight': b['y1'] - b['y0']}, 'words': words})
    bb = {'x0': min(l['bbox']['x0'] for l in lines), 'y0': lines[0]['bbox']['y0'], 'x1': max(l['bbox']['x1'] for l in lines), 'y1': lines[-1]['bbox']['y1']}
    return doubtful([{'bbox': bb, 'paragraphs': [{'bbox': bb, 'lines': lines}]}])


def write(path, blocks):
    with open(path, 'w', encoding='utf-8', newline=chr(10)) as f:
        json.dump({'w': SW, 'h': SH, 'blocks': blocks, 'lines': lines_of(blocks)}, f)


def regen():
    os.makedirs(FIXTURES, exist_ok=True)
    png = os.path.join(FIXTURES, 'scan.png'); draw_scan(png)
    write(os.path.join(FIXTURES, 'ocr-scan.json'), from_tesseract(png))
    print('wrote', FIXTURES)


def install(D):
    """scan.png and ocr-scan.json into D: the committed fixtures, else a stand-in. Returns what it used."""
    png, js = os.path.join(FIXTURES, 'scan.png'), os.path.join(FIXTURES, 'ocr-scan.json')
    if os.path.exists(png) and os.path.exists(js):
        for n in ('scan.png', 'ocr-scan.json'):
            with open(os.path.join(FIXTURES, n), 'rb') as a, open(os.path.join(D, n), 'wb') as b:
                b.write(a.read())
        return 'fixtures'
    draw_scan(os.path.join(D, 'scan.png')); write(os.path.join(D, 'ocr-scan.json'), synthetic())
    return 'synthetic'


if __name__ == '__main__':
    if '--regen-ocr' in sys.argv:
        regen()
