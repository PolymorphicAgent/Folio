"""Writes run1.js, run2.js and run3.js: smoke.js in three parts, each well under the 300 s a tool call may take.
Run each with SMOKE=runN.js bash tests/browser/run.sh, one per call; the counts add up to the full suite's."""
import os
here=os.path.dirname(os.path.abspath(__file__))
L=open(os.path.join(here,'smoke.js'),encoding='utf-8').read().splitlines(True)
f=lambda t:next(i for i,l in enumerate(L) if t in l)
b=f('Saving PDFs');k=f('Stage 6 part 1: OCR');e=f("ok('no page errors'")
head,tail=L[:11],L[e:]
parts=[L[:b]+tail,head+L[b:k]+tail,head+L[b:b+4]+L[k:e]+tail]
for n,p in enumerate(parts,1): open(os.path.join(here,'run%d.js'%n),'w',encoding='utf-8').write(''.join(p))
print('wrote run1.js run2.js run3.js')
