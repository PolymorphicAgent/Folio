"""Fetches the test fonts into tests/.cache/fonts (or FOLIO_FONTS), from the official sources named in
fonts-manifest.json. Standard library only. Each download's sha256 is recorded in the manifest the first time and
enforced after; --update re-records (only when a source changed on purpose). The fonts are never committed.
Usage: python tests/fetch_fonts.py [--update]"""
import hashlib, io, json, os, sys, tarfile, urllib.request, zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import testenv

MANIFEST = os.path.join(HERE, 'fonts-manifest.json')


def get(url):
    req = urllib.request.Request(url, headers={'User-Agent': 'folio-test-fonts'})
    with urllib.request.urlopen(req, timeout=180) as r:
        return r.read()


def members(kind, data, wanted):
    """{member path: bytes} for the wanted members of a tar.bz2 or zip; for a plain file, its bytes under ''."""
    if kind == 'file':
        return {'': data}
    out = {}
    if kind == 'tar.bz2':
        with tarfile.open(fileobj=io.BytesIO(data), mode='r:bz2') as t:
            for m in wanted:
                out[m] = t.extractfile(m).read()
    else:
        with zipfile.ZipFile(io.BytesIO(data)) as z:
            for m in wanted:
                out[m] = z.read(m)
    return out


def main():
    update = '--update' in sys.argv
    man = json.load(open(MANIFEST, encoding='utf-8'))
    os.makedirs(testenv.FONTS, exist_ok=True)
    changed = False
    problems = []  # every source that failed, reported at the end (the others are still fetched)
    for src in man['sources']:
        files = src['files']  # {saved name: member path inside the download ('' for a plain file)}
        if all(os.path.exists(os.path.join(testenv.FONTS, n)) for n in files) and src.get('sha256') and not update:
            print('have', src['name'])
            continue
        print('fetching', src['name'], src['url'])
        try:
            data = get(src['url'])
        except Exception as e:
            problems.append('%s: download failed (%s)' % (src['name'], e))
            continue
        h = hashlib.sha256(data).hexdigest()
        if src.get('sha256') and h != src['sha256'] and not update:
            problems.append('%s: checksum mismatch, got %s, expected %s' % (src['name'], h, src['sha256']))
            continue
        if h != src.get('sha256'):
            src['sha256'] = h; changed = True
        try:
            got = members(src['kind'], data, [m for m in files.values() if m])
        except Exception as e:
            problems.append('%s: cannot read the download (%s)' % (src['name'], e))
            continue
        for n, m in files.items():
            with open(os.path.join(testenv.FONTS, n), 'wb') as f:
                f.write(got[m if m else ''])
    if changed:
        with open(MANIFEST, 'w', encoding='utf-8', newline=chr(10)) as f:
            json.dump(man, f, indent=2); f.write(chr(10))
        print('recorded checksums in fonts-manifest.json')
    print('fonts in', testenv.FONTS)
    if problems:
        print('PROBLEMS:')
        for p in problems:
            print(' ', p)
        sys.exit(1)


if __name__ == '__main__':
    main()
