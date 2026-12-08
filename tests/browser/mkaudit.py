"""Test PDFs for the writer checks of the December 2026 audit. Usage: python mkaudit.py outdir"""
import os, sys
import pikepdf
from pikepdf import Pdf, Name, Dictionary, Array, String


def page(pdf, content, extra=None):
    f = pdf.make_indirect(Dictionary(Type=Name.Font, Subtype=Name.Type1, BaseFont=Name.Helvetica))
    d = Dictionary(Type=Name.Page, MediaBox=[0, 0, 612, 792], Contents=pdf.make_stream(content.encode('latin-1')),
                   Resources=Dictionary(Font=Dictionary(F1=f)))
    if extra:
        for k, v in extra.items():
            d[k] = v
    pdf.pages.append(pikepdf.Page(pdf.make_indirect(d)))


def unbalanced(path):
    """One page whose content leaves an extra q, a scaling cm and a red fill set."""
    pdf = Pdf.new()
    page(pdf, 'BT /F1 14 Tf 72 700 Td (Original line) Tj ET\nq 0.5 0 0 0.5 100 100 cm 1 0 0 rg\n0 0 20 20 re f\n')
    pdf.save(path)


def gotos(path):
    """Three pages; page 1 has a push button with a GoTo to page 3, one to page 2, and a Link to page 3. Page 3 prints a marker."""
    pdf = Pdf.new()
    page(pdf, 'BT /F1 14 Tf 72 700 Td (Page one) Tj ET\n')
    page(pdf, 'BT /F1 14 Tf 72 700 Td (Page two) Tj ET\n')
    page(pdf, 'BT /F1 14 Tf 72 700 Td (MARKER-PAGE-THREE) Tj ET\n')
    p1, p2, p3 = [p.obj for p in pdf.pages]
    def widget(name, rect, target):
        return pdf.make_indirect(Dictionary(Type=Name.Annot, Subtype=Name.Widget, FT=Name.Btn, Ff=65536, T=String(name), Rect=rect, F=4, P=p1,
                                            A=Dictionary(S=Name.GoTo, D=Array([target, Name.Fit]))))
    b3, b2 = widget('toThree', [72, 600, 172, 630], p3), widget('toTwo', [200, 600, 300, 630], p2)
    link = pdf.make_indirect(Dictionary(Type=Name.Annot, Subtype=Name.Link, Rect=[72, 500, 172, 530], Border=[0, 0, 0], F=4, P=p1,
                                        Dest=Array([p3, Name.Fit])))
    def goto(target, nxt=None):
        d = Dictionary(S=Name.GoTo, D=Array([target, Name.Fit]))
        if nxt is not None:
            d.Next = nxt
        return d
    # /A GoTo(3) whose /Next is GoTo(2): the chain takes the dropped action's place
    chain = widget('chain', [72, 400, 172, 430], p3); chain.A = goto(p3, goto(p2))
    # /A GoTo(2) whose /Next is GoTo(3): the action stays, its /Next goes
    keepn = widget('keepNext', [200, 400, 300, 430], p2); keepn.A = goto(p2, goto(p3))
    # triggers: /U to page 3 goes, /D to page 2 stays
    aa = widget('aa', [72, 300, 172, 330], p2); del aa['/A']; aa.AA = Dictionary(U=goto(p3), D=goto(p2))
    p1.AA = Dictionary(O=goto(p3), C=goto(p2))
    # a calculated text field on page 3, listed in /CO
    calc = pdf.make_indirect(Dictionary(Type=Name.Annot, Subtype=Name.Widget, FT=Name.Tx, T=String('calc'), Rect=[72, 600, 172, 630], F=4, P=p3))
    p3.Annots = Array([calc])
    # links with an action chain: a URI whose /Next goes to page 3, and a GoTo to page 1 whose /Next goes to page 3
    luri = pdf.make_indirect(Dictionary(Type=Name.Annot, Subtype=Name.Link, Rect=[72, 200, 172, 230], Border=[0, 0, 0], F=4, P=p1,
                                        A=Dictionary(S=Name.URI, URI=String('https://example.com/'), Next=goto(p3))))
    lgo = pdf.make_indirect(Dictionary(Type=Name.Annot, Subtype=Name.Link, Rect=[200, 200, 300, 230], Border=[0, 0, 0], F=4, P=p1,
                                       A=goto(p1, goto(p3))))
    pdf.Root.OpenAction = Dictionary(S=Name.URI, URI=String('https://example.com/open'), Next=goto(p3))
    p1.Annots = Array([b3, b2, link, chain, keepn, aa, luri, lgo])
    pdf.Root.AcroForm = Dictionary(Fields=Array([b3, b2, chain, keepn, aa, calc]), CO=Array([calc, b2]))
    pdf.save(path)


def threads(path):
    """Three pages joined by one article thread (beads 1-2-3), each page printing a marker."""
    pdf = Pdf.new()
    for n in ('ONE', 'TWO', 'THREE'):
        page(pdf, 'BT /F1 14 Tf 72 700 Td (THREAD-MARKER-%s) Tj ET\n' % n)
    pgs = [p.obj for p in pdf.pages]
    beads = [pdf.make_indirect(Dictionary(Type=Name.Bead, P=pg, R=[72, 690, 300, 720])) for pg in pgs]
    th = pdf.make_indirect(Dictionary(Type=Name.Thread, F=beads[0]))
    for i, b in enumerate(beads):
        b.T = th
        b.N = beads[(i + 1) % 3]
        b.V = beads[(i - 1) % 3]
        pgs[i].B = Array([b])
    pdf.Root.Threads = Array([th])
    pdf.save(path)


def filler(path, n=4):
    """n plain pages: a longer document to insert other files into (the file with the most pages is the base)."""
    pdf = Pdf.new()
    for i in range(n):
        page(pdf, 'BT /F1 14 Tf 72 700 Td (Filler %d) Tj ET\n' % (i + 1))
    pdf.save(path)


def splitf(path):
    """Three pages; page 1 has two widgets under one parent field whose /AA GoTo goes to page 3 (which prints a marker)."""
    pdf = Pdf.new()
    for n in ('ONE', 'TWO', 'THREE'):
        page(pdf, 'BT /F1 14 Tf 72 700 Td (SPLITF-MARKER-%s) Tj ET\n' % n)
    p1, p2, p3 = [p.obj for p in pdf.pages]
    par = pdf.make_indirect(Dictionary(FT=Name.Tx, T=String('grp')))
    kids = [pdf.make_indirect(Dictionary(Type=Name.Annot, Subtype=Name.Widget, Parent=par, Rect=r, F=4, P=p1)) for r in ([72, 600, 172, 630], [200, 600, 300, 630])]
    par.Kids = Array(kids)
    par.AA = Dictionary(U=Dictionary(S=Name.GoTo, D=Array([p3, Name.Fit])))
    # a second parent field: its GoTo goes to page 1, inside the part [0, 0]
    par2 = pdf.make_indirect(Dictionary(FT=Name.Tx, T=String('grp2')))
    kids2 = [pdf.make_indirect(Dictionary(Type=Name.Annot, Subtype=Name.Widget, Parent=par2, Rect=r, F=4, P=p1)) for r in ([72, 500, 172, 530], [200, 500, 300, 530])]
    par2.Kids = Array(kids2)
    par2.AA = Dictionary(U=Dictionary(S=Name.GoTo, D=Array([p1, Name.Fit])))
    p1.Annots = Array(kids + kids2)
    pdf.Root.AcroForm = Dictionary(Fields=Array([par, par2]))
    pdf.save(path)


def acts(path):
    """Two pages; the catalog's /OpenAction is a GoTo whose /D starts with the page number 1; a button's /A and /AA /U share a GoTo with no
    destination whose /Next lists a URI and a Named action."""
    pdf = Pdf.new()
    page(pdf, 'BT /F1 14 Tf 72 700 Td (Acts one) Tj ET\n')
    page(pdf, 'BT /F1 14 Tf 72 700 Td (Acts two) Tj ET\n')
    p1 = pdf.pages[0].obj
    X = pdf.make_indirect(Dictionary(S=Name.URI, URI=String('https://example.com/x')))
    Y = pdf.make_indirect(Dictionary(S=Name.Named, N=Name.NextPage))
    D = pdf.make_indirect(Dictionary(S=Name.GoTo, D=Name.nowhere, Next=Array([X, Y])))
    w = pdf.make_indirect(Dictionary(Type=Name.Annot, Subtype=Name.Widget, FT=Name.Btn, Ff=65536, T=String('shared'), Rect=[72, 600, 172, 630], F=4, P=p1,
                                     A=D, AA=Dictionary(U=D)))
    p1.Annots = Array([w])
    pdf.Root.AcroForm = Dictionary(Fields=Array([w]))
    pdf.Root.OpenAction = Dictionary(S=Name.GoTo, D=Array([1, Name.Fit]))
    pdf.save(path)


def insform(path):
    """Two pages; page 1 has two widgets under a parent field 'insgrp' whose /AA GoTo goes to page 2."""
    pdf = Pdf.new()
    page(pdf, 'BT /F1 14 Tf 72 700 Td (INSFORM-ONE) Tj ET' + chr(10))
    page(pdf, 'BT /F1 14 Tf 72 700 Td (INSFORM-TWO) Tj ET' + chr(10))
    p1, p2 = [p.obj for p in pdf.pages]
    par = pdf.make_indirect(Dictionary(FT=Name.Tx, T=String('insgrp')))
    kids = [pdf.make_indirect(Dictionary(Type=Name.Annot, Subtype=Name.Widget, Parent=par, Rect=r, F=4, P=p1)) for r in ([72, 600, 172, 630], [200, 600, 300, 630])]
    par.Kids = Array(kids)
    par.AA = Dictionary(U=Dictionary(S=Name.GoTo, D=Array([p2, Name.Fit])))
    p1.Annots = Array(kids)
    pdf.Root.AcroForm = Dictionary(Fields=Array([par]))
    pdf.save(path)


def plain3(path):
    """Three plain pages; the catalog's /OpenAction is the plain array [1 /Fit] (page 2)."""
    pdf = Pdf.new()
    for n in ('ONE', 'TWO', 'THREE'):
        page(pdf, 'BT /F1 14 Tf 72 700 Td (PLAIN3-%s) Tj ET' % n + chr(10))
    pdf.Root.OpenAction = Array([1, Name.Fit])
    pdf.save(path)


def eraser_fc(path):
    """One page of comments from other software, for the eraser: a Polygon, a PolyLine, a Squiggly, a diagonal Line and an Ink with two lists.
    Only the geometry matters (no appearance streams). PDF space, y up; rects follow the vertices."""
    pdf = Pdf.new()
    page(pdf, 'BT /F1 12 Tf 72 740 Td (Comments from another program) Tj ET\n')
    pg = pdf.pages[0].obj
    def annot(sub, rect, **kw):
        d = Dictionary(Type=Name.Annot, Subtype=Name('/' + sub), Rect=rect, F=4, P=pg, C=[0.8, 0.1, 0.1], T=String('Other'), BS=Dictionary(W=2))
        for k, v in kw.items():
            d[Name('/' + k)] = v
        return pdf.make_indirect(d)
    pg.Annots = Array([
        annot('Polygon', [95, 595, 205, 685], Vertices=[100, 600, 200, 600, 150, 680]),
        annot('PolyLine', [295, 595, 405, 685], Vertices=[300, 600, 400, 600, 400, 680]),
        annot('Squiggly', [72, 500, 272, 514], QuadPoints=[72, 514, 272, 514, 72, 500, 272, 500]),
        annot('Line', [315, 395, 525, 505], L=[320, 400, 520, 500]),
        annot('Ink', [95, 245, 205, 355], InkList=Array([Array([100, 300, 150, 350, 200, 300]), Array([100, 250, 200, 250])])),
    ])
    pdf.save(path)
