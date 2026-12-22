"""Fixtures of the v1.9.1 fix round 1 group K browser rows. Usage: python mk_r1k.py outdir"""
import sys, os
from reportlab.pdfgen import canvas
from reportlab.lib.pagesizes import letter
d = sys.argv[1]
os.makedirs(d, exist_ok=True)
c = canvas.Canvas(d + '/v93k-mix.pdf', pagesize=letter)
for i, (w, h) in enumerate([(612, 792), (612, 792), (1684, 1191), (612, 792)]):
    c.setPageSize((w, h)); c.setFont('Helvetica', 24); c.drawString(72, h - 100, 'Mixed page %d' % (i + 1)); c.showPage()
c.save()
c = canvas.Canvas(d + '/v93k-two.pdf', pagesize=letter)
for i in range(2):
    c.setFont('Helvetica', 24); c.drawString(72, 692, 'Two page %d' % (i + 1)); c.showPage()
c.save()
c = canvas.Canvas(d + '/v93k-30.pdf', pagesize=letter)
for i in range(30):
    c.setFont('Helvetica', 24); c.drawString(72, 692, 'Thirty page %d' % (i + 1)); c.showPage()
c.save()
