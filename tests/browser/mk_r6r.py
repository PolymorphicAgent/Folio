"""Fixtures for v1.9.1 fix round 6, group R (redaction): right-to-left names followed by punctuation and a one-letter Latin word, which PDF.js moves to the
front of the right-to-left stretch. Made with mk_r5r.py's line (DejaVu Sans, one run, visual order, the widths right).
Usage: python mk_r6r.py make outdir   (writes the PDFs and r6r.json, the words the browser test uses)"""
import json, os, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import mk_r5r


def make(d):
    os.makedirs(d, exist_ok=True)
    f = lambda n: os.path.join(d, n)
    # logical order; a right-to-left stretch is drawn as its characters reversed (no palindromic words)
    ron, gal, moshe, levi, kohen, sara, yu = 'רון', 'גל', 'משה', 'לוי', 'כהן', 'שרה', 'יו'
    r = lambda *w: ' '.join(w)[::-1]
    info = {'d': {'file': 'r6r-d.pdf', 'words': [ron, gal]},
            'e': {'file': 'r6r-e.pdf', 'words': [moshe, levi]},
            'f': {'file': 'r6r-f.pdf', 'words': [kohen]},
            'g': {'file': 'r6r-g.pdf', 'words': [sara, yu]}}
    mk_r5r.line(f('r6r-d.pdf'), 'The lease names David Gal (%s), a resident of Haifa, as the tenant.' % r(ron, gal))
    mk_r5r.line(f('r6r-e.pdf'), 'Name: %s .......... I agree to the terms.' % r(moshe, levi))
    mk_r5r.line(f('r6r-f.pdf'), 'Signed: %s ........ I agree.' % r(kohen))
    mk_r5r.line(f('r6r-g.pdf'), '%s, a resident of Haifa, signed the lease.' % r(sara, yu))  # the last word narrower than the comma and space moved before it
    json.dump(info, open(f('r6r.json'), 'w'), ensure_ascii=False)


if __name__ == '__main__':
    make(sys.argv[2])
