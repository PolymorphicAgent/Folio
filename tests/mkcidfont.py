"""Makes the CID-keyed test font whose glyph ids differ from its CIDs, from the fetched GNU Unifont sample.
Unifont's own CFF has glyph id == CID everywhere, so a check of 'each glyph's CID, from its charset' could pass with a charset
bug. Subsetting to a sparse set of glyphs (default options, no retain_gids) leaves the glyph order .notdef, the 20 Latin letters and
digits kept for the browser check (cid00049 ... cid00105, at gids 1 to 20), then cid01097, cid02094 and so on: glyph ids differ from
CIDs everywhere (ROS Adobe-Identity kept).
Usage: python mkcidfont.py out.otf   (prints the [gid, cid] pairs as JSON); or build(out) from Python."""
import json, os, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import testenv

LETTERS = 'ABCDEFGHabcdefgh0123'
GIDS = [0] + list(range(100, 63000, 997))


def build(out):
    """Writes the font to out and returns the [gid, cid] pairs of its glyphs; stops when too few differ."""
    from fontTools import subset
    from fontTools.ttLib import TTFont
    src = testenv.font('unifont_sample.otf')
    if not src:
        raise FileNotFoundError('unifont_sample.otf is missing: run python tests/fetch_fonts.py')
    font = TTFont(src)
    opts = subset.Options()
    sub = subset.Subsetter(opts)
    sub.populate(gids=GIDS, unicodes=[ord(c) for c in LETTERS])
    sub.subset(font)
    for rec in font['name'].names:  # its own family, so it can be added next to the full sample
        t = rec.toUnicode()
        if 'Unifont' in t:
            rec.string = t.replace('Unifont Sample', 'Unifont Sparse').replace('UnifontSample', 'UnifontSparse')
    font.save(out)
    order = TTFont(out).getGlyphOrder()
    pairs = [[i, int(n[3:])] for i, n in enumerate(order) if n.startswith('cid') and n[3:].isdigit()]
    differ = [p for p in pairs if p[0] != p[1]]
    if len(differ) < 5:
        raise RuntimeError('the CID test font has only %d glyphs with gid != cid: the check would not test the charset' % len(differ))
    return pairs


def relabel_japan1(src, out):
    """Writes the font at src again with its ROS changed to Adobe-Japan1-6 and CIDCount 23058 (what a real Japanese font says),
    for the check that cffIdentity relabels it Adobe-Identity-0 and keeps every glyph."""
    from fontTools.ttLib import TTFont
    font = TTFont(src)
    top = font['CFF '].cff.topDictIndex[0]
    top.ROS = ('Adobe', 'Japan1', 6)
    top.CIDCount = 23058
    font.save(out)


if __name__ == '__main__':
    print(json.dumps(build(sys.argv[1])))
