"""Fixtures for v1.9.1 fix round 7, group R (redaction): lines that draw '<' and '>' beside right-to-left names (PDF.js's bidi drops the brackets from the
run's text), a one-letter word at the far end of a right-to-left stretch, and stretches that end in Arabic question marks. As mk_r5r.py's lines (DejaVu
Sans, one run per line in one font, visual order, the widths right), several lines to a page.
Usage: python mk_r7r.py make outdir   (writes the PDFs and r7r.json, the words the browser test uses)"""
import json, os, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import mk_r5r
import mk_r1r
from mk_r5r import cm, order, hm, upm, SIZE, Y
import pikepdf
from pikepdf import Dictionary

OTHER = 'Another line stays here.'


def page(out, lines):
    """Each line one Tj (spaces as space glyphs), top to bottom, 30 pt apart"""
    chars = sorted(set(''.join(lines)))
    gid = {c: order.index(cm[ord(c)]) for c in chars}
    wid = {c: int(round(hm[cm[ord(c)]][0] * 1000 / upm)) for c in chars}
    pdf = pikepdf.new()
    font = mk_r1r.type0(pdf, [gid[c] for c in chars], chars, [wid[c] for c in chars])
    w = max(sum(wid[c] for c in s) for s in lines) * SIZE / 1000
    pdf.add_blank_page(page_size=(max(612, int(w) + 80), 792))
    body = ''.join('BT /F1 %d Tf 1 0 0 1 40 %d Tm <%s> Tj ET\n' % (SIZE, Y - 30 * i, ''.join('%04X' % gid[c] for c in s)) for i, s in enumerate(lines))
    pdf.pages[0].Contents = pdf.make_stream(body.encode())
    pdf.pages[0].Resources = Dictionary(Font=Dictionary(F1=font))
    pdf.save(out)


def make(d):
    os.makedirs(d, exist_ok=True)
    info = {}

    def put(key, lines, words):
        info[key] = {'file': 'r7r-%s.pdf' % key, 'words': words}
        page(os.path.join(d, info[key]['file']), lines)

    # logical order; a right-to-left stretch is drawn as its characters reversed (no palindromic words)
    r = lambda s: s[::-1]
    levi, david, gal, ben, moshe, kohen, sara, ron = 'לוי', 'דוד', 'גל', 'בן', 'משה', 'כהן', 'שרה', 'רון'
    rest = ', Ruth Cohen, Michael Levi and the rest of the committee members'
    to = 'To: Dana <d@x.org>, Avi <a@x.org>, '
    put('a', [to + r(levi) + rest, OTHER], [levi])
    put('b', [to + r(david + ' ' + levi) + rest, OTHER], [david, levi])
    put('c', ['On 3 May <david@example.com> <sarah@example.com> and %s wrote that the lease of the flat ends next spring unless both agree.' % r(gal + ' ' + ben), OTHER], [gal])
    put('d', ['Copy to Dana <d@x.org>, Avi <a@x.org>, Gal, %s, Michael Levi and the rest of the committee members' % r(moshe + ' ' + kohen), OTHER], ['Gal'])
    put('e', ['Mail <a@x.org> about the plan for the spring.', 'Present: %s spoke about the budget and the schedule.' % r(sara + ' ' + ron), OTHER],
        [sara + ' ' + ron, 'budget'])
    # R2: a one-letter word, narrower than a space, drawn at the left of its stretch, with the space after the stretch moved to the front by PDF.js
    # the drawn extent of the Latin word the guard marks: the line starts at x = 40, one Tj of DejaVu Sans with whole-unit widths
    present = 'Present: %s spoke about the budget and the schedule.' % r(sara + ' ' + ron)
    w = lambda s: sum(int(round(hm[cm[ord(c)]][0] * 1000 / upm)) for c in s) * SIZE / 1000
    info['e']['ext'] = [40 + w(present[:present.index('budget')]), 40 + w(present[:present.index('budget')] + 'budget')]
    put('f', ['We agreed that %s a resident of Haifa may sign the lease for the flat.' % r(david + ' י'), OTHER], [david + ' י'])
    put('g', ['See part %s a second time before you sign the lease.' % r('ו'), OTHER], ['ו'])
    # R3: punctuation PDF.js types right to left ends the stretch's str and is drawn at its left
    put('h', ['He asked them (%s) and then he left the room at once.' % r('من هو؟؟؟'), OTHER], ['من'])
    put('i', ['He wrote (%s) in the margin.' % r('أ علي هنا؟'), OTHER], ['أ علي'])
    json.dump(info, open(os.path.join(d, 'r7r.json'), 'w'), ensure_ascii=False)


if __name__ == '__main__':
    make(sys.argv[2])
