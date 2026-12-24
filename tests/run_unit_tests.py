"""Folio unit tests.

Pulls the pure (DOM-free) functions out of src/*.js, stubs what they need, and checks them in Node:
page geometry, snapping, crop math, alignment on rotated pages, unit parsing, Images-to-PDF layout,
text wrapping / caret / baselines, PDF text-line detection, PDF dates, and image-file parsers
(rotated phone photos, CMYK, progressive JPEG, PNG transparency, WebP, GIF, TIFF, SVG).

Run from anywhere:  python tests/run_unit_tests.py   (or npm run unit in tests/)
Needs: node. Pillow (PIL) and the test fonts (python tests/fetch_fonts.py) are optional: the checks that need them
are skipped, with a message, when they are missing. Checks listed in tests/known-failures.json are reported as known.
If you rename or move a function, update the extraction markers in build_harness().
"""
import json, os, subprocess, sys, tempfile
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import testenv
if os.path.normcase(os.path.abspath(sys.executable)) != os.path.normcase(os.path.abspath(testenv.PY)) and not os.environ.get('FOLIO_REEXEC'):
    # run again with the test virtual environment's Python (Pillow, fontTools), whichever python started us
    sys.exit(subprocess.call([testenv.PY] + sys.argv, env=dict(os.environ, FOLIO_REEXEC='1', PYTHONUTF8='1')))

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'src')


def read(name):
    with open(os.path.join(SRC, name), encoding='utf-8') as f:
        return f.read()


def between(src, start, end):
    """Text from `start` up to (not including) the next `end`."""
    i = src.index(start)
    j = src.index(end, i + len(start))
    return src[i:j] + '\n'


def func(src, name):
    """A whole top-level `function name(...){...}` by brace matching."""
    i = src.index('function ' + name + '(')
    j = src.index('{', i)
    depth = 0
    for k in range(j, len(src)):
        if src[k] == '{':
            depth += 1
        elif src[k] == '}':
            depth -= 1
            if depth == 0:
                return src[i:k + 1] + '\n'
    raise ValueError('unbalanced braces in ' + name)


def make_images(d):
    """Real image files for the parser tests. Returns False if Pillow is missing."""
    try:
        from PIL import Image
    except ImportError:
        return False
    base = Image.new('RGB', (400, 300), (200, 80, 40))
    for o in (1, 3, 6, 8):
        ex = Image.Exif()
        ex[0x0112] = o
        base.save(os.path.join(d, f'orient{o}.jpg'), exif=ex.tobytes(), dpi=(300, 300))
    ex = Image.Exif()
    ex[0x0112] = 6
    ex.get_ifd(0x8769)[0x9003] = '2024:05:17 09:30:00'
    base.save(os.path.join(d, 'dated.jpg'), exif=ex.tobytes())
    base.save(os.path.join(d, 'prog.jpg'), progressive=True, quality=85)
    base.convert('L').save(os.path.join(d, 'gray.jpg'))
    base.convert('CMYK').save(os.path.join(d, 'cmyk.jpg'))
    # v1.8.0 download options: textured PNGs (PIL picks several filters) with their raw samples beside them, and JPEGs with an
    # ICC profile, with EXIF and XMP, and with restart markers
    import random
    rnd = random.Random(7)
    tex = Image.new('RGB', (64, 48))
    tex.putdata([((x * 4 + rnd.randrange(24)) % 256, (y * 5 + (x * y) % 17 + rnd.randrange(8)) % 256, (x ^ y) * 3 % 256) for y in range(48) for x in range(64)])
    for nm, im in (('rgb', tex), ('gray', tex.convert('L'))):
        im.save(os.path.join(d, f'dl-{nm}.png'))
        with open(os.path.join(d, f'dl-{nm}.raw'), 'wb') as f:
            f.write(im.tobytes())
    from PIL import ImageCms
    prof = ImageCms.ImageCmsProfile(ImageCms.createProfile('sRGB')).tobytes()
    tex.save(os.path.join(d, 'dl-icc.jpg'), icc_profile=prof)
    ex = Image.Exif()
    ex[0x0112] = 6
    tex.save(os.path.join(d, 'dl-exif.jpg'), exif=ex.tobytes())
    xmp = b'http://ns.adobe.com/xap/1.0/\0<x:xmpmeta xmlns:x="adobe:ns:meta/"></x:xmpmeta>'
    jb = open(os.path.join(d, 'dl-exif.jpg'), 'rb').read()
    with open(os.path.join(d, 'dl-exifxmp.jpg'), 'wb') as f:
        f.write(jb[:2] + b'\xff\xe1' + (len(xmp) + 2).to_bytes(2, 'big') + xmp + jb[2:])
    tex.save(os.path.join(d, 'dl-rst.jpg'), restart_marker_rows=1)
    Image.new('RGBA', (120, 80), (0, 0, 255, 128)).save(os.path.join(d, 'rgba.png'), dpi=(144, 144))
    Image.new('P', (50, 50)).save(os.path.join(d, 'pal.png'), transparency=0)
    Image.new('RGB', (64, 64), (1, 2, 3)).save(os.path.join(d, 'opaque.png'))
    Image.new('RGB', (64, 64)).save(os.path.join(d, 'lossless.webp'), lossless=True)
    Image.new('RGB', (64, 64)).save(os.path.join(d, 'lossy.webp'), quality=80)
    frames = [Image.new('P', (20, 20), i) for i in range(3)]
    frames[0].save(os.path.join(d, 'anim.gif'), save_all=True, append_images=frames[1:], loop=0)
    Image.new('RGB', (30, 30)).save(os.path.join(d, 'img.tif'))
    with open(os.path.join(d, 'a.svg'), 'w') as f:
        f.write('<?xml version="1.0"?>\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 200"><rect width="400" height="200"/></svg>')
    with open(os.path.join(d, 'b.svg'), 'w') as f:
        f.write('<svg preserveAspectRatio="xMinYMin slice" width="120px" height="60" xmlns="http://www.w3.org/2000/svg"></svg>')
    return True


# PDF.js 3.11's normalizeUnicode (pdf.js; its regex and one-entry map), for rtlPick's norm argument
PDFJS_NORMALIZE = r'''let NormalizeRegex = null, NormalizationMap = null;
function normalizeUnicode(str) {
  if (!NormalizeRegex) {
    NormalizeRegex = /([\u00a0\u00b5\u037e\u0eb3\u2000-\u200a\u202f\u2126\ufb00-\ufb04\ufb06\ufb20-\ufb36\ufb38-\ufb3c\ufb3e\ufb40-\ufb41\ufb43-\ufb44\ufb46-\ufba1\ufba4-\ufba9\ufbae-\ufbb1\ufbd3-\ufbdc\ufbde-\ufbe7\ufbea-\ufbf8\ufbfc-\ufbfd\ufc00-\ufc5d\ufc64-\ufcf1\ufcf5-\ufd3d\ufd88\ufdf4\ufdfa-\ufdfb\ufe71\ufe77\ufe79\ufe7b\ufe7d]+)|(\ufb05+)/gu;
    NormalizationMap = new Map([["\ufb05", "\u017ft"]]);
  }
  return str.replaceAll(NormalizeRegex, (_, p1, p2) => {
    return p1 ? p1.normalize("NFKC") : NormalizationMap.get(p2);
  });
}
'''


def build_harness():
    core, app, view2, images = read('core.js'), read('app.js'), read('view2.js'), read('images.js')
    objects, imgtools, objpanel = read('objects.js'), read('imgtools.js'), read('objpanel.js')
    text, edittext, comments = read('text.js'), read('edittext.js'), read('comments.js')
    viewer, pdfimages = read('viewer.js'), read('pdfimages.js')
    fillsign, redact, forms = read('fillsign.js'), read('redact.js'), read('forms.js')
    organize, save, formsave, streams, pdffonts, twins, pagetools = read('organize.js'), read('save.js'), read('formsave.js'), read('streams.js'), read('pdffonts.js'), read('twins.js'), read('pagetools.js')
    cline = lambda s, start: next(l for l in s.split('\n') if l.startswith(start))
    standin = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'ops-standin.json'), encoding='utf-8').read()
    js = [
        'const OPS_STANDIN=' + standin.strip() + ';',
        "const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));",
        "let Units={u:'in'};",
        "const Measure={w:(s,o)=>graphemes(s).length*0.5*o.size,am:()=>({A:0.905,D:0.212})};",  # 0.5 em per character
        "const viewOf=()=>null,paintObj=()=>{},Overlay={now(){}};",
        "let mathFor=()=>false;const MathCache={seq:0,table:new Map(),needed:[],get(t,d){return this.table.get((d?'D':'I')+'|'+t)||null;},need(t,d){this.needed.push((d?'D':'I')+'|'+t);}};const MathJaxLoad={off:()=>false};const MathEdit={src:null};",
        "const PAPER={letter:[612,792],a4:[595.28,841.89],legal:[612,1008]};",
        "const MARG={none:0,small:18,large:36};let st;",
        func(core, 'latin1'), func(core, 'rotVec'),
        between(core, '/* ===== Graphemes (pure', '/* ===== end of graphemes'),
        func(text, 'unsavable'),
        between(core, 'const rotOf=', 'function setGeom'),
        func(app, 'imgKind'),
        cline(app, 'const isSplit='), func(app, 'groupTools'),
        between(read('look.js'), '/* ===== Strip separators', '/* ===== end of strip separators'),
        between(view2, 'const PAPERS=', 'function pdfDate'), func(view2, 'pdfDate'),
        func(images, 'parseTiff'), func(images, 'parseJpeg'), func(images, 'parsePng'),
        func(images, 'webpInfo'), func(images, 'svgSize'), func(images, 'svgPrep'),
        between(images, '  const layout=it=>{', '  const grid=h('),
        between(objects, 'const D2R', 'function unionAABB'), func(objects, 'unionAABB'), between(objects, '/* ===== Paste placement (pure', '/* ===== end of paste placement'), func(objects, 'cursorFor'),
        between(objects, 'const Snap={', '/* ===== Selection overlay'),
        func(imgtools, 'fullImg'),
        between(imgtools, 'const Crop={', '  handle(e,k0){') + '};',
        func(objpanel, 'toDisp'), func(objpanel, 'dispAABB'), func(objpanel, 'moveDisp'), func(objpanel, 'parseLen'),
        between(text, 'const lhOf', '/* Characters the built-in'),
        between(edittext, 'const TextModel={', 'bus.on('),
        func(edittext, 'lineRect'), func(edittext, 'lineAt'), func(edittext, 'runsOf'),
        "const charW=()=>1;",  # every character equally wide
        between(comments, '/* ===== Comment geometry', '/* ===== end of comment geometry'),
        func(viewer, 'hidBox'), func(viewer, 'gateCtx'),
        between(pdfimages, '/* ===== Image placements', '/* ===== end of image placements'),
        between(read('pathsnap.js'), '/* ===== PDF paths (pure', '/* ===== end of PDF paths'),
        "const ObjTypes={redbox:{noSelect:true},patch:{noSelect:true}};const selectable=o=>!ObjTypes[o.type]?.noSelect;",
        between(pdfimages, '/* ===== Stacking zones (pure', '/* ===== end of stacking zones'),
        between(redact, '/* ===== Find and redaction geometry', '/* ===== end of find and redaction geometry'),
        between(redact, '/* ===== Right-to-left anchors', '/* ===== end of right-to-left anchors'),
        between(redact, '/* ===== Exact text positions', '/* ===== end of exact text positions'),
        PDFJS_NORMALIZE,
        "const esc=s=>String(s).replace(/[&<>\"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','\"':'&quot;'})[c]);",
        cline(forms, 'const FFONT='), cline(forms, 'const fv='), cline(forms, 'const fAdapt='), func(forms, 'stampBox'), func(forms, 'stampSvg'),
        "let uidN=0;const uid=(p='x')=>p+'_'+(uidN++);",
        between(organize, '/* ===== Page operations (pure', '/* ===== end of page operations'),
        between(read('pageclip.js'), '/* ===== Page clipboard (pure', '/* ===== end of page clipboard'),
        between(save, '/* ===== Writer math (pure', '/* ===== end of writer math'),
        between(formsave, '/* ===== Field appearance math (pure', '/* ===== end of field appearance math'),
        between(streams, '/* ===== Content streams (pure', '/* ===== end of content streams'),
        between(pdffonts, '/* ===== PDF font tables (pure', '/* ===== end of PDF font tables'),
        between(read('glyphs.js'), '/* ===== Picture glyphs (pure', '/* ===== end of picture glyphs'),
        cline(streams, 'const LIG_SPLIT='), func(streams, 'lineChars'),
        between(read('look.js'), '/* ===== Palettes (pure', '/* ===== end of palettes'),
        between(read('watermark.js'), '/* ===== Watermark geometry (pure', '/* ===== end of watermark geometry'),
        between(read('ocr.js'), '/* ===== OCR math (pure', '/* ===== end of OCR math'),
        between(read('measure.js'), '/* ===== Measurement math (pure', '/* ===== end of measurement math'),
        between(read('measure.js'), '/* ===== Snapping (pure', '/* ===== end of snapping'),
        between(read('eraser.js'), '/* ===== Eraser geometry (pure', '/* ===== end of eraser geometry'),
        between(read('crink.js'), '/* ===== Chrome ink (pure', '/* ===== end of Chrome ink'),
        between(read('crink.js'), '/* ===== Chrome ink gate (pure', '/* ===== end of Chrome ink gate'),
        between(read('eraser.js'), '/* ===== Size ladders (pure', '/* ===== end of size ladders'),
        between(read('eraser.js'), "/* ===== File comments' geometry (pure", "/* ===== end of file comments' geometry"),
        between(read('fonts.js'), '/* ===== Font files (pure', '/* ===== end of font files'),
        between(read('fonts.js'), '/* ===== Font chooser order (pure', '/* ===== end of font chooser order'),
        twins,
        between(pagetools, '/* ===== Header and footer text (pure', '/* ===== end of header and footer text'),
        between(read('home.js'), '/* ===== Home page lists (pure', '/* ===== end of home page lists'),
        between(read('docs.js'), '/* ===== Tab math (pure', '/* ===== end of tab math'),
        between(read('tour.js'), '/* ===== Tour text (pure', '/* ===== end of tour text'),
        between(read('math.js'), '/* ===== Math (pure', '/* ===== end of math'),
        between(read('optimize.js'), '/* ===== Download options (pure', '/* ===== end of download options'),
        between(read('flatten.js'), '/* ===== Flatten pages to images (pure', '/* ===== end of flatten'),
        between(read('export.js'), '/* ===== Page images (pure', '/* ===== end of page images'),
        between(read('backup.js'), '/* ===== Backup files (pure', '/* ===== end of backup files'),
        between(read('protect.js'), '/* ===== PDF encryption (pure', '/* ===== end of PDF encryption'),
        between(read('protect.js'), '/* ===== PDF decryption (pure', '/* ===== end of PDF decryption'),
        between(read('print.js'), '/* ===== Print layout (pure', '/* ===== end of print layout'),
        cline(fillsign, 'const sameVal='), cline(fillsign, 'const emptyVal='), cline(fillsign, 'const ffam='), cline(fillsign, 'const sigSize='),
    ]
    tests = r'''
let pass=0,fail=0;const LATER=[];
let known=0,skipped=0;const KNOWN=process.env.FOLIO_KNOWN?JSON.parse(require('fs').readFileSync(process.env.FOLIO_KNOWN,'utf8')):{};
const SKIP=what=>{skipped++;console.log('SKIP (missing: '+what+')');};
const ok=(name,cond,got)=>{if(Object.prototype.hasOwnProperty.call(KNOWN,name)){if(cond){fail++;console.log('FAIL (listed in known-failures.json as '+KNOWN[name]+', but passes now: remove it)',name);}else{known++;console.log('KNOWN',KNOWN[name],name);}return;}
  if(cond) pass++;else{fail++;console.log('FAIL',name,got===undefined?'':JSON.stringify(got));}};
const near=(a,b,t=1e-3)=>Math.abs(a-b)<=t;

// --- A group's tools, flattened (split buttons, separators)
ok('groupTools flattens split members and drops separators',groupTools({items:['a','|','b',{id:'s',label:'S',items:['c','d','-','e']},'|',{id:'t',label:'T',items:['f']}]}).join()==='a,b,c,d,e,f');
ok('stripSeps hides separators first, last and doubled among the shown items',JSON.stringify(stripSeps(['s','i','s','h','s','i','s','h','s']))==='[true,false,false,false,true,false,true,false,true]',stripSeps(['s','i','s','h','s','i','s','h','s']));
ok('stripSeps keeps one separator between shown groups',JSON.stringify(stripSeps(['i','i','s','i','s','i']))==='[false,false,false,false,false,false]');
ok('stripSeps: a separator between two shown items with hidden ones between stays single',JSON.stringify(stripSeps(['i','s','h','h','s','i']))==='[false,false,false,false,true,false]');
ok('menuSeps drops leading, trailing and doubled separators',menuSeps(['-','a','-','-','b','-']).join()==='a,-,b'&&menuSeps(['-']).length===0&&menuSeps([]).length===0&&menuSeps(['a','b']).join()==='a,b');
ok('groupTools of a group without items',groupTools({}).length===0);

// --- Object geometry and snapping
{const b=objAABB({x:10,y:20,w:100,h:50,rot:90});ok('AABB of a 90° box',near(b.x,35)&&near(b.y,-5)&&near(b.w,50)&&near(b.h,100),b);}
/* paste placement (v1.5.0) */
{
  const P={w:600,h:800},C={x:0,y:0,w:600,h:800},C2={x:20,y:20,w:500,h:700};
  const box=(x,y,w,h,rot=0,type='shape')=>({x,y,w,h,rot,type});
  const oldKeep=(o,c)=>{const b=objAABB(o);return {dx:b.w<=c.w?clamp(b.x,c.x,c.x+c.w-b.w)-b.x:c.x+c.w/2-(b.x+b.w/2),dy:b.h<=c.h?clamp(b.y,c.y,c.y+c.h-b.h)-b.y:c.y+c.h/2-(b.y+b.h/2)};};
  let k=keepInsideAll([box(10,10,50,50),box(100,100,50,50)],C);ok('keepInsideAll: inside stays',k.dx===0&&k.dy===0,k);
  k=keepInsideAll([box(-30,100,50,50),box(0,200,50,50)],C);ok('keepInsideAll: off the left edge, one common shift',near(k.dx,30)&&k.dy===0,k);
  k=keepInsideAll([box(560,100,30,30),box(580,760,50,50)],C);ok('keepInsideAll: off the right and bottom edges',near(k.dx,-30)&&near(k.dy,-10),k);
  k=keepInsideAll([box(0,0,700,10)],C);ok('keepInsideAll: wider than the crop is centred',near(k.dx,-50),k);
  k=keepInsideAll([box(0,0,10,900)],C);ok('keepInsideAll: taller than the crop is centred',near(k.dy,-50),k);
  k=keepInsideAll([box(0,0,100,40,90)],C2);{const b=objAABB(box(0,0,100,40,90));ok('keepInsideAll: a turned member counts by its AABB',near(b.x+k.dx,30)&&near(b.y+k.dy,20),k);}
  for(const [o,c] of [[box(-5,300,50,50),C],[box(0,0,600,50),C],[box(580,790,50,50,30),C2],[box(100,100,50,50,90),C2]]){
    const a=keepInsideAll([o],c),b=oldKeep(o,c);ok('keepInsideAll of one object equals the old clamp',near(a.dx,b.dx,1e-9)&&near(a.dy,b.dy,1e-9),[a,b]);
  }
  const cs=centerShift([box(0,0,100,100),box(100,100,100,100)],{x:300,y:400});ok('centerShift puts the union centre on the point',near(cs.dx,200)&&near(cs.dy,300),cs);
  let st=pasteStep(null,'a',{x:100,y:100},1);ok('pasteStep: first paste is step 0',st.n===0);
  st=pasteStep(st.last,'a',{x:100,y:100},1);ok('pasteStep: same point is step 1',st.n===1);
  st=pasteStep(st.last,'a',{x:100.5,y:100},1);ok('pasteStep: within the tolerance is step 2',st.n===2);
  ok('pasteStep: 5 pt away resets',pasteStep(st.last,'a',{x:105,y:100},1).n===0);
  ok('pasteStep: another page resets',pasteStep(st.last,'b',{x:100,y:100},1).n===0);
  {const L=[box(100,100,50,30,0,'shape'),box(200,100,40,40,0,'measure'),box(300,100,60,10,0,'markup'),box(400,100,20,20,0,'link'),box(10,10,20,20,0,'note')];
   const ctr={x:250,y:150},before=L.map(o=>({...o}));turnGroup(L,-90,ctr);
   ok('turnGroup: a shape turns',near(L[0].rot,270),L[0]);
   ok('turnGroup: measure, markup, link and note keep rot 0',[1,2,3,4].every(i=>L[i].rot===0));
   ok('turnGroup: every centre went round the group centre',L.every((o,i)=>{const b=before[i],[dx,dy]=rotVec(b.x+b.w/2-ctr.x,b.y+b.h/2-ctr.y,-90);return near(o.x+o.w/2,ctr.x+dx)&&near(o.y+o.h/2,ctr.y+dy);}));
   const M=[box(1,2,3,4)];turnGroup(M,0,ctr);ok('turnGroup: no turn changes nothing',M[0].x===1&&M[0].rot===0);}
}
ok('normDeg',normDeg(-90)===270&&normDeg(450)===90&&normDeg(359.999)===0);
ok('handle cursor follows rotation',cursorFor('n',0)==='ns-resize'&&cursorFor('n',90)==='ew-resize');
Snap.th=()=>7;
{const s=Snap.axis([100,150,200],[0,306,612,203],7);ok('snap to the nearest edge',s&&s.d===3&&s.v===203,s);ok('no snap beyond threshold',Snap.axis([100],[120],7)===null);}

// --- Crop math on a rotated, flipped image round-trips exactly
{const ob={x:100,y:100,w:200,h:100,rot:30,flipH:true},F=fullImg(ob);
 Crop.on={p:null,o:ob,FW:F.FW,FH:F.FH,fx:F.fx,fy:F.fy,fw:ob.w,fh:ob.h,G:F.G,fH:true,fV:false};
 Crop.on.fx=100;Crop.on.fw=100;Crop.apply();
 ok('crop box',near(ob.x,106.699)&&near(ob.y,75)&&ob.w===100&&ob.crop.x===0.5&&ob.crop.w===0.5,ob);
 const F2=fullImg(ob);ok('full image recovered',near(F2.FW,200)&&near(F2.FH,100)&&near(F2.fx,100)&&near(F2.G.x,200)&&near(F2.G.y,150),F2);
 Crop.on={o:{},FW:200,FH:100,fx:0,fy:0,fw:200,fh:100};
 ok('square ratio from a corner',JSON.stringify(Crop.fitRatio('se',{x1:0,y1:0,x2:200,y2:100},0,0,180,100,1))==='[0,0,100,100]');}

// --- Alignment works in the page's displayed orientation
{const pg={w:612,h:792,rot0:90,rot:0,crop:null},box={x:0,y:0,w:100,h:50,rot:0},d=dispAABB(box,pg);
 ok('bounds on a rotated page',near(d.x,742)&&near(d.y,0)&&near(d.w,50)&&near(d.h,100),d);
 moveDisp(box,pg,-742,0);ok('align left on a rotated page',near(dispAABB(box,pg).x,0));}
ok('parseLen',near(parseLen('2'),144)&&near(parseLen('50 mm'),141.732)&&near(parseLen('3cm'),85.039)&&near(parseLen('200px'),150)&&near(parseLen('1,5'),108));

// --- Images to PDF page layout
st={size:'letter',orient:'auto',margin:'small'};
{const L=layout({asset:{w:4032,h:3024,dpi:72},rot:0});ok('landscape photo on Letter',L.pw===792&&L.ph===612&&near(L.x,18)&&near(L.y,22.5)&&near(L.w,756),L);
 const R=layout({asset:{w:4032,h:3024,dpi:72},rot:90});ok('rotated photo gets a portrait page',R.pw===612&&R.ph===792&&R.rot===90,R);}
st={size:'match',orient:'auto',margin:'none'};
{const L=layout({asset:{w:2550,h:3300,dpi:300},rot:0});ok('300 dpi scan matches Letter',near(L.pw,612)&&near(L.ph,792),L);}

// --- Text layout, caret and baselines (stub font: every character is 0.5 em)
{const o={text:'The quick brown fox jumps over well-known dogs\n\nEnd',size:10,pad:0,w:60,lh:1.2,font:'sans'},L=layoutText(o);
 ok('wrapping',JSON.stringify(L.lines)==='["The quick ","brown fox ","jumps over ","well-known ","dogs","","End"]',L.lines);
 ok('line start offsets',JSON.stringify(L.starts)==='[0,10,20,31,42,47,48]',L.starts);
 ok('long words break by character',JSON.stringify(layoutText({text:'Supercalifragilistic',size:10,pad:0,w:40,font:'sans'}).lines)==='["Supercal","ifragili","stic"]');
 o.x=0;o.y=0;o.w=60;o.h=L.H;o.rot=0;ok('caret from a click',caretAt(o,{x:12,y:18})===12,caretAt(o,{x:12,y:18}));}
{const e={text:'x',size:10,pad:0,lh:1.2,auto:true,font:'sans'};ok('baseline offset',near(baselineOf(e,0),9.465),baselineOf(e,0));}
{const b={x:100,y:100,w:50,h:20,rot:30},tl=()=>{const [px,py]=rotVec(-b.w/2,-b.h/2,b.rot);return [b.x+b.w/2+px,b.y+b.h/2+py];},t0=tl();
 keepAnchor(b,80,20,0,0);const t1=tl();ok('resizing keeps the anchor corner',near(t0[0],t1[0])&&near(t0[1],t1[1]),[t0,t1]);}

// --- Line detection from PDF.js text content (page 612 x 792)
{const it=(str,x,y,w,size=10,rot=0)=>{const a=Math.cos(rot*D2R)*size,b=Math.sin(rot*D2R)*size;return {str,width:w,fontName:'f1',transform:[a,b,-b,a,x,y]};};
 const tc={styles:{f1:{ascent:0.9,descent:-0.2,fontFamily:'sans-serif'}},items:[it('Hello ',72,700,30),it('world',102,700,27),it('Total',400,700,25),
   it('Second line',72,686,55),it('Third line',72,672,50),it('Big heading',72,740,120,20),it('Sideways',300,300,40,10,90),it('\uFB01ne print',72,600,45)]};
 const lines=TextModel.lines(tc,{view:[0,0,612,792]}),T=lines.map(l=>l.text);
 ok('runs on one baseline join into a line',T.includes('Hello world'),T);
 ok('table columns stay separate',T.includes('Total'),T);
 ok('ligatures are expanded',T.includes('fine print'),T);
 const side=lines.find(l=>l.text==='Sideways');ok('rotated text keeps its angle',side&&near(side.ang,-90),side);
 ok('hit test',lineAt({lines},{x:100,y:792-700-3},new Set())?.text==='Hello world');
 const runs=runsOf(lines.filter(l=>Math.round(l.ang)===0)).map(r=>r.map(l=>l.text).join('|'));
 ok('paragraph grouping',runs.includes('Hello world|Second line|Third line')&&runs.includes('Total')&&runs.includes('Big heading'),runs);}

// --- Comments: text markup quads, lines, ink (stub font: every character equally wide)
{const it=(str,x,y,w,size=10,rot=0)=>{const a=Math.cos(rot*D2R)*size,b=Math.sin(rot*D2R)*size;return {str,width:w,fontName:'f1',transform:[a,b,-b,a,x,y]};};
 const tc={styles:{f1:{ascent:0.8,descent:-0.2,fontFamily:'sans-serif'}},items:[it('Hello ',72,700,30),it('world',102,700,25),it('Next line',72,686,45)]};
 const items=TextModel.items(tc,{view:[0,0,612,792]}),A=charAt(items,{x:84,y:90},0.8);
 ok('click lands on a character boundary',A&&A.k===0&&A.c===2,A);
 ok('no text far away',charAt(items,{x:300,y:400},0.8)===null);
 const S=segsBetween(items,{k:1,c:3},A);
 ok('selection runs in content order',JSON.stringify(S)==='[{"k":0,"c0":2,"c1":6},{"k":1,"c0":0,"c1":3}]',S);
 const Q=quadsOf(items,S);
 ok('one quad per line, trailing space trimmed',Q.quads.length===1&&JSON.stringify(Q.quads[0])==='[82,84,117,84,82,94,117,94]'&&Q.text==='llo wor',Q);
 const Q2=quadsOf(items,segsBetween(items,{k:0,c:0},{k:2,c:4}));
 ok('multi-line selection',Q2.quads.length===2&&JSON.stringify(Q2.quads[1])==='[72,98,92,98,72,108,92,108]'&&Q2.text==='Hello world Next',Q2);
 const B=markupBox(Q2.quads);
 ok('markup box keeps quads relative',B.x===72&&B.y===84&&B.w===55&&B.h===24&&JSON.stringify(B.q[1])==='[0,14,20,14,0,24,20,24]',B);
 const side=TextModel.items({styles:tc.styles,items:[it('Sideways',300,300,40,10,90)]},{view:[0,0,612,792]}),q=quadsOf(side,[{k:0,c0:0,c1:8}]).quads[0];
 ok('rotated text: glyph tops face the rotation',[292,492,292,452,302,492,302,452].every((v,i)=>near(q[i],v)),q);}
{const o={sw:2};setLine(o,{x:10,y:10},{x:110,y:110});const E=lineEnds(o);
 ok('line from two points',near(o.w,141.421)&&o.h===2&&o.rot===45&&near(E[0].x,10,0.05)&&near(E[1].y,110,0.05),[o,E]);
 setLine(o,{x:110,y:10},{x:10,y:10});const R=lineEnds(o);ok('line drawn right to left',o.rot===180&&near(R[0].x,110,0.05)&&near(R[1].x,10,0.05),R);
 setLine(o,{x:50,y:100},{x:50,y:0});ok('line drawn upward',o.rot===270&&near(lineEnds(o)[1].y,0,0.05));}
{const o={sw:2};setInk(o,[[0,0,10,0,10,10]]);
 ok('ink box padded by half the stroke',o.x===-1&&o.y===-1&&o.w===12&&o.h===12&&o.paths[0][0]===0.0833,o);
 const P=inkAbs(o)[0];ok('ink round trip',[0,0,10,0,10,10].every((v,i)=>near(P[i],v,0.002)),P);
 o.rot=90;const R=inkAbs(o)[0];ok('rotated ink',near(R[0],10,0.002)&&near(R[1],0,0.002),R);}
ok('simplify drops collinear points',JSON.stringify(simplify([0,0,1,0,2,0,3,0],0.1))==='[0,0,3,0]');
ok('simplify keeps corners',JSON.stringify(simplify([0,0,1,0,2,5,3,0,4,0],1))==='[0,0,2,5,4,0]');
ok('smooth paths',smoothPath([0.5,0.5],10,10)==='M5 5h0.01'&&smoothPath([0,0,1,1],10,20)==='M0 0L10 20'&&smoothPath([0,0,1,0,1,1],10,10)==='M0 0Q10 0 10 5L10 10');
ok('open arrowhead',headSvg('open',100,5,1,2,'#000').includes('90,0.5 100,5 90,9.5')&&headSvg('none',0,0,1,1,'#000')==='');

// --- Chrome ink (v1.3.2): the scan of an operator list, in PDF.js 3.11's and 5's shapes
{const OPS={...OPS_STANDIN};
 const sq=(x,y)=>[[OPS.moveTo,OPS.lineTo,OPS.lineTo,OPS.lineTo,OPS.closePath],[x,y,x+10,y,x+10,y+5,x,y+5]];
 /* 3.11: a constructPath of [ops, numbers], then a paint op of its own */
 const v3=(items)=>{const fn=[],ar=[];for(const [o,a] of items){if(o==='path'){fn.push(OPS.constructPath);ar.push([a[0],a[1],[0,0,0,0]]);}else{fn.push(OPS[o]);ar.push(a||[]);}}return crinkScan(fn,ar,OPS);};
 /* 5: the paint op rides in constructPath, with a Float32Array of codes (moveTo 0, lineTo 1, curveTo 2, closePath 4) */
 const to5=(ops,nums,cl)=>{const d=[];let j=0,cx=0,cy=0,sx=0,sy=0;for(const c of ops){
   if(c===OPS.moveTo){cx=sx=nums[j];cy=sy=nums[j+1];d.push(0,cx,cy);j+=2;}
   else if(c===OPS.lineTo){cx=nums[j];cy=nums[j+1];d.push(1,cx,cy);j+=2;}
   else if(c===OPS.curveTo){d.push(2,...nums.slice(j,j+6));cx=nums[j+4];cy=nums[j+5];j+=6;}
   else if(c===OPS.curveTo2){d.push(2,cx,cy,...nums.slice(j,j+4));cx=nums[j+2];cy=nums[j+3];j+=4;}/* v: the first control point is the current point */
   else if(c===OPS.curveTo3){d.push(2,nums[j],nums[j+1],nums[j+2],nums[j+3],nums[j+2],nums[j+3]);cx=nums[j+2];cy=nums[j+3];j+=4;}/* y: the second control point is the end */
   else if(c===OPS.closePath){d.push(4);cx=sx;cy=sy;}
   else if(c===OPS.rectangle){d.push(0,nums[j],nums[j+1],1,nums[j]+nums[j+2],nums[j+1],1,nums[j]+nums[j+2],nums[j+1]+nums[j+3],1,nums[j],nums[j+1]+nums[j+3],4);cx=sx=nums[j];cy=sy=nums[j+1];j+=4;}
   else throw new Error('to5: an operator it does not know: '+c);}
  if(cl) d.push(4);/* PDF.js 5 adds a closePath for s, b and b* */return new Float32Array(d);};
 const v5=(items)=>{const fn=[],ar=[];const pend=[];
   for(const [o,a] of items){
     if(o==='path'){pend.push(a);continue;}
     if(['fill','eoFill','stroke','closeStroke','fillStroke','eoFillStroke','closeFillStroke','closeEOFillStroke','endPath'].includes(o)){fn.push(OPS.constructPath);const [ops,nums]=pend.length?pend.reduce((q,r)=>[q[0].concat(r[0]),q[1].concat(r[1])]):[[],[]];pend.length=0;ar.push(ops.length?[OPS[o],[to5(ops,nums,['closeStroke','closeFillStroke','closeEOFillStroke'].includes(o))],[0,0,0,0]]:[OPS[o],[null],null]);}
     else{fn.push(OPS[o]);ar.push(a||[]);}
   }
   return crinkScan(fn,ar,OPS);};
 const T='GOOG:INKIsInker';
 for(const [nm,run] of [['3.11',v3],['5',v5]]){
   const seq=[['beginMarkedContent',[T]],['save'],['path',sq(0,0)],['fill'],['restore'],['endMarkedContent']];
   const r=run(seq);
   ok(nm+': a marked filled polygon is a stroke',r.length===1&&r[0].k===0&&r[0].n===4&&r[0].p0[0]===0&&JSON.stringify(r[0].b)==='[0,0,10,5]'&&r[0].P.length===8,r);
   ok(nm+': an unmarked path is not',run([['path',sq(0,0)],['fill']]).length===0);
   ok(nm+': another tag is not',run([['beginMarkedContent',['OC']],['path',sq(0,0)],['fill'],['endMarkedContent']]).length===0);
   ok(nm+': Name-like and BDC tags, nested',run([['beginMarkedContentProps',[{name:'Span'},{}]],['beginMarkedContentProps',[{name:T},null]],['path',sq(0,0)],['fill'],['endMarkedContent'],['path',sq(20,0)],['fill'],['endMarkedContent'],['beginMarkedContentProps',[{name:T},{}]],['beginMarkedContent',['Span']],['path',sq(40,0)],['fill'],['endMarkedContent'],['endMarkedContent'],['path',sq(60,0)],['fill']]).map(s=>s.k+':'+s.p0[0]).join()==='0:0,1:40');
   ok(nm+': after the sequence closes, paths are not strokes',run([['beginMarkedContent',[T]],['endMarkedContent'],['path',sq(0,0)],['fill']]).length===0);
   ok(nm+': q, Q and cm follow the transform',(()=>{const r=run([['beginMarkedContent',[T]],['save'],['transform',[1,0,0,1,10,20]],['path',sq(0,0)],['fill'],['restore'],['path',sq(0,0)],['fill'],['endMarkedContent']]);return r.length===2&&r[0].p0.join()==='10,20'&&r[1].p0.join()==='0,0'&&JSON.stringify(r[0].b)==='[10,20,20,25]';})());
   ok(nm+': two cm in a row compose (scale, then move)',run([['beginMarkedContent',[T]],['save'],['transform',[2,0,0,2,0,0]],['transform',[1,0,0,1,5,5]],['path',sq(0,0)],['fill'],['restore'],['endMarkedContent']])[0]?.p0.join()==='10,10');
   ok(nm+': k counts across regions, decoys skipped',(()=>{const r=run([['beginMarkedContent',[T]],['path',sq(0,0)],['fill'],['endMarkedContent'],['beginMarkedContent',[T]],['endMarkedContent'],['beginMarkedContent',[T]],
     ['path',[[OPS.moveTo,OPS.lineTo,OPS.curveTo,OPS.closePath],[0,0,5,5,1,2,3,4,5,6]]],['fill'],['path',sq(30,0)],['fill'],['endMarkedContent']]);return r.length===2&&r[1].k===1&&r[1].p0[0]===30;})());
   ok(nm+': a rectangle (3.11 only: PDF.js 5 turns re into m l l l h), two subpaths and endPath are not strokes',run([['beginMarkedContent',[T]],...(nm==='3.11'?[['path',[[OPS.rectangle],[0,0,5,5]]],['fill']]:[]),['path',sq(0,0)],['endPath'],
     ['path',[[OPS.moveTo,OPS.lineTo,OPS.moveTo,OPS.lineTo],[0,0,1,1,5,5,6,6]]],['fill'],['endMarkedContent']]).length===0);
   ok(nm+': stroke paint and a trailing closepath count; a path of one point does not',run([['beginMarkedContent',[T]],['path',sq(0,0)],['closeStroke'],['path',[[OPS.moveTo],[1,1]]],['fill'],['endMarkedContent']]).length===1);
   ok(nm+': h s and h b (a close, then a closing paint) are strokes, and k stays aligned',(()=>{const r=run([['beginMarkedContent',[T]],['path',sq(0,0)],['closeStroke'],['path',sq(20,0)],['closeFillStroke'],['path',sq(40,0)],['fill'],['path',sq(60,0)],['closeEOFillStroke'],['endMarkedContent']]);return r.map(x=>x.k+':'+x.p0[0]).join()==='0:0,1:20,2:40,3:60';})());
   ok(nm+': two closes in a row (h h) are one stroke, as csDropInk counts it (RR1)',(()=>{const r=run([['beginMarkedContent',[T]],['path',[[OPS.moveTo,OPS.lineTo,OPS.lineTo,OPS.closePath,OPS.closePath],[0,0,5,0,5,5]]],['fill'],['path',sq(1,1)],['fill'],['endMarkedContent']]);return r.map(x=>x.k+':'+x.p0.join('/')).join()==='0:0/0,1:1/1';})());
   ok(nm+': a stroke inside a form XObject or group is not counted; the matrix and k of the top-level ones after it hold',(()=>{const r=run([['beginMarkedContent',[T]],['path',sq(0,0)],['fill'],['paintFormXObjectBegin',[[2,0,0,2,100,0],[0,0,9,9]]],['path',sq(1,1)],['fill'],['beginGroup',[{}]],['path',sq(3,3)],['fill'],['endGroup'],['paintFormXObjectEnd'],['save'],['transform',[1,0,0,1,7,0]],['path',sq(20,0)],['fill'],['restore'],['endMarkedContent']]);return r.length===2&&r[1].k===1&&r[1].p0.join()==='27,0';})());
 }
 ok('5 stand-in: v and y become full curves from the current point, which lineTo and a close move on',(()=>{const r=Array.from(to5([OPS.moveTo,OPS.lineTo,OPS.curveTo2,OPS.curveTo3,OPS.closePath,OPS.curveTo2],[0,0,9,9,1,2,3,4,5,6,7,8,1,1,2,2]));return r.join()==='0,0,0,1,9,9,2,9,9,1,2,3,4,2,5,6,7,8,7,8,4,2,0,0,1,1,2,2';})());
 ok('5 stand-in: an operator it does not know throws',(()=>{try{to5([2],[1]);return false;}catch(e){return /does not know/.test(e.message);}})());
 ok('5: a path without points (null buffer) is ignored',crinkScan([OPS.beginMarkedContent,OPS.constructPath,OPS.endMarkedContent],[[T],[OPS.endPath,[null],null],[]],OPS).length===0);}

// --- Chrome ink's saving (v1.3.2): csDropInk finds the removed strokes in the decoded content and names their operations
{const T='/GOOG:INKIsInker',pa=(x,y,col)=>`q ${col||'0 0 1'} rg ${x} ${y} m ${x+10} ${y} l ${x+10} ${y+5} l ${x} ${y+5} l h f Q\n`;
 const txt=T+' BMC\n'+pa(0,0)+pa(30,0,'1 0 0')+'EMC\n'+'q 1 0 0 1 10 20 cm\n'+T+' BMC\n'+pa(0,0,'0 1 0')+'EMC\nQ\n0 0.6 0 rg 5 5 m 9 5 l 9 9 l f\n'+T+' BMC\n1 1 m 2 2 3 3 4 4 c f\n'+'EMC\n';
 const ops=csOps(txt),mk=(k,n,p0,b)=>({k,n,p0,b}),cut=ix=>csReplace(txt,ops,ix.map(i=>[i,'']));
 const g1=mk(1,4,[30,0],[30,0,40,5]),g2=mk(2,4,[10,20],[10,20,20,25]);
 const d1=csDropInk(ops,[g1]);
 ok('csDropInk: names the stroke’s m, l, h and paint operations and nothing else',d1&&d1.length===6&&d1.every(i=>'mlhf'.includes(ops[i].op))&&ops[d1[0]].args[0]===30,d1);
 const out=cut(d1);
 ok('csDropInk: the stream without them keeps the others, the marks, q, Q, colors; the dropped stroke’s points are gone',!/30 0 m/.test(out)&&/1 0 0 rg/.test(out)&&/0 0 m/.test(out)&&/EMC/.test(out)&&(out.match(/q/g)||[]).length===(txt.match(/q/g)||[]).length&&/5 5 m/.test(out)&&/ c f/.test(out),out);
 ok('csDropInk: follows q, Q and cm (the stroke under cm is found by its point in page space)',csDropInk(ops,[g2])?.length===6&&csDropInk(ops,[mk(2,4,[0,0],[0,0,10,5])])===null);
 ok('csDropInk: several removed strokes; none removed drops nothing',csDropInk(ops,[g1,g2]).length===12&&csDropInk(ops,[]).length===0);
 ok('csDropInk: a mismatch of n, p0 or b is null (the page becomes a picture)',csDropInk(ops,[{...g1,n:5}])===null&&csDropInk(ops,[{...g1,p0:[31,0]}])===null&&csDropInk(ops,[{...g1,b:[30,0,40,6]}])===null&&csDropInk(ops,[{...g1,p0:[30.04,0]}])!==null);
 ok('csDropInk: a stroke that is not there (k too large) is null; the unmarked polygon and the curve are not counted as strokes',csDropInk(ops,[mk(3,3,[5,5],[5,5,9,9])])===null&&csDropInk(ops,[mk(3,4,[0,0],[0,0,1,1])])===null);
 ok('csDropInk: the paint operator may be a stroke (S) or closeStroke (s); n ends a path without painting',(()=>{const t=T+' BMC\n0 0 m 5 0 l 5 5 l s\n9 9 m 10 9 l 10 10 l n\n1 1 m 8 1 l 8 8 l S\nEMC\n',o=csOps(t);return csDropInk(o,[mk(1,3,[1,1],[1,1,8,8])])?.length===4&&csDropInk(o,[mk(0,3,[0,0],[0,0,5,5])])?.length===4;})());
 ok('csDropInk: a second h on a closed path is a no-op, so k stays aligned with crinkScan (RR1)',(()=>{const t=T+' BMC\n0 0 m 5 0 l 5 5 l h h f\n1 1 m 8 1 l 8 8 l h f\nEMC\n',o=csOps(t);return csDropInk(o,[mk(0,3,[0,0],[0,0,5,5])])?.length===6&&csDropInk(o,[mk(1,3,[1,1],[1,1,8,8])])?.length===5;})());
 ok('csDropInk: BDC and nested marks count as ink',(()=>{const t='/Span <</A 1>> BDC\n'+T+' <</X 1>> BDC\n0 0 m 5 0 l 5 5 l f\nEMC\n0 0 m 7 0 l 7 7 l f\nEMC\n',o=csOps(t);return csDropInk(o,[mk(0,3,[0,0],[0,0,5,5])])?.length===4;})());
}

// --- v1.9.1 E1: inline images' ends, marked-content text
{const T=' Q BT /F1 12 Tf 72 700 Td (r\xe9sum\xe9 text) Tj ET',names=t=>{const o=csOps(t);return o.map(x=>x.op).join(' ')+(o.bad?' BAD':'');};
 ok('csOps: an inline image of raw bytes with a high byte after its EI still ends at EI (E1a)',names('q 10 0 0 10 0 0 cm BI /W 2 /H 2 /BPC 8 /CS /G ID \x01\x02\x03\x04 EI'+T)==='q cm BI Q BT Tf Td Tj ET');
 ok('csOps: an ASCIIHex inline image ending in >EI (no space) ends there (E1a)',names('q BI /W 2 /H 2 /BPC 8 /CS /G /F /AHx ID 80 90>EI'+T)==='q BI Q BT Tf Td Tj ET');
 ok('csOps: an ASCII85 image ending in ~>EI, with a filter array, ends there (E1a)',names('q BI /W 2 /H 2 /BPC 8 /CS /G /F [/A85 /Fl] ID 9jqo^~>EI'+T)==='q BI Q BT Tf Td Tj ET');
 ok('csOps: a > inside raw data of an unfiltered image is not an end, but PDF.js ends the image at its first EI, so the stream is bad (R5)',names('q BI /W 2 /H 2 /BPC 8 /CS /G ID a>EI b EI'+T)==='q BI Q BT Tf Td Tj ET BAD');
 ok('csOps: an inline image whose EI has no whitespace before it, with text between it and a second image, is bad (R5)',csOps('q 10 0 0 10 0 0 cm BI /W 2 /H 2 /BPC 8 /CS /G ID \x01\x02\x03EI Q BT /F1 12 Tf (marked) Tj ET q BI /W 1 /H 1 /BPC 8 /CS /G ID \x05 EI Q').bad===true);
 ok('csOps: a plain image with a space before its EI stays good, and so does an ASCIIHex image with its EI right after the >',csOps('q BI /W 2 /H 2 /BPC 8 /CS /G ID \x01\x02\x03\x04 EI Q BT (a) Tj ET').bad!==true&&csOps('q BI /W 2 /H 2 /BPC 8 /CS /G /F /AHx ID 80 90>EI Q BT (a) Tj ET').bad!==true);
 ok('rasterCap: a 600 dpi letter scan is 16 megapixels on a phone and 25 on a desktop (R4)',(()=>{const w=612,h=792,mp=m=>Math.round(rasterCap(w,h,m)**2*w*h/1e6);return mp(true)===16&&mp(false)===25;})());
 ok('csRunEm: a run without widths spans a glyph and its Tc, Tw (one-byte codes only) and TJ numbers, two bytes a glyph only in an Identity CMap (R3)',(()=>{const r={by:20,fs:20,tc:-10,tw:0,adj:0};return csRunEm(r,true,true)===15&&csRunEm(r,true,false)===30&&csRunEm({...r,tc:0,tw:10},false,false)===30&&csRunEm({...r,tc:0,tw:10},true,true)===10&&csRunEm({by:2,fs:10,tc:0,tw:0,adj:2500},true,true)===4;})());
 ok('csOps: an inline image with no confirmed EI marks the result bad (E1a)',names('q BI /W 2 /H 2 /BPC 8 /CS /G ID \x01\x02\x03\x04'+T)==='q BI BAD'&&names('q BI /W 1 /H 1 ID')==='q BI BAD');
 ok('csOps: an ordinary stream is not bad',csOps('q 1 0 0 1 0 0 cm Q').bad!==true);
 const D=csDictWithout;
 ok('csDictWithout: takes ActualText, Alt and E out of an inline dictionary and keeps the rest (E1c)',D('/Span <</MCID 3 /ActualText (TOP (secret) \\) x) /Lang (en) /Alt <FEFF0041> /E (E) >> BDC',['ActualText','Alt','E'])==='/Span <</MCID 3  /Lang (en)   >> BDC');
 ok('csDictWithout: a value that is a dictionary or an array goes whole; nothing to remove is null',D('/Figure <</A <</Alt (x) /K [1 2]>> /Alt [(a) (b)] /B 1>> BDC',['Alt'])==='/Figure <</A <</Alt (x) /K [1 2]>>  /B 1>> BDC'&&D('/Span <</MCID 1>> BDC',['ActualText'])===null&&D('/Span BMC',['Alt'])===null);
}

// --- Chrome ink's gate (v1.3.2): recording a path and matching it to a removed stroke
{const rec=(segs)=>{let r=null;for(const [k,x,y] of segs) r=crRecAdd(r,k,x,y);return r;};
 const sq=[['m',10,20],['l',50,20],['l',50,40],['l',10,40]];
 const ent={n:4,p0:[10,20],b:[10,20,50,40]},vb=[0,0,612,792],s=2;
 const T=crTargets([ent],vb,s),id={a:s,b:0,c:0,d:-s,e:0,f:792*s};/* user space to the device: the render's own matrix */
 ok('gate: a target is in device space (y turned, scaled)',T[0].x===20&&T[0].y===(792-20)*2&&JSON.stringify(T[0].b)==='[20,1504,100,1544]'&&T[0].n===4,T);
 ok('gate: a recorded polygon matches (the close is ignored)',crGateSkip(rec(sq),id,T)&&crGateSkip(rec([...sq,['h']]),id,T));
 ok('gate: a path with the same box but another point count does not match',!crGateSkip(rec([...sq,['l',10,30]]),id,T));
 ok('gate: another first point, another box, another position do not match',!crGateSkip(rec([['m',11,20],['l',50,20],['l',50,40],['l',10,40]]),id,T)&&!crGateSkip(rec([['m',10,20],['l',50,20],['l',50,45],['l',10,40]]),id,T)&&!crGateSkip(rec(sq),{...id,e:30},T));
 ok('gate: the tolerance comes from the real error: 0.05 pt scaled, at least 0.02 px',crGateSkip(rec([['m',10.02,20],['l',50,20],['l',50,40],['l',10,40]]),id,T)&&!crGateSkip(rec([['m',10.2,20],['l',50,20],['l',50,40],['l',10,40]]),id,T)&&T[0].tol===0.1&&crTargets([ent],vb,0.1)[0].tol===0.02);
 ok('gate: two same-count targets 3 pt apart do not both match at s=0.2, and each matches itself at s=0.2 and s=4',(()=>{const A={n:4,p0:[10,20],b:[10,20,14,24]},B={n:4,p0:[13,20],b:[13,20,17,24]};
   const pa=[['m',10,20],['l',14,20],['l',14,24],['l',10,24]],pb=pa.map(([k,x,y])=>[k,x+3,y]);
   return [0.2,4].every(sc=>{const m={a:sc,b:0,c:0,d:-sc,e:0,f:792*sc},TA=crTargets([A],vb,sc),TB=crTargets([B],vb,sc);
     return crGateSkip(rec(pa),m,TA)&&crGateSkip(rec(pb),m,TB)&&!crGateSkip(rec(pb),m,TA)&&!crGateSkip(rec(pa),m,TB);});})());
 ok('gate: curves, a second subpath, a segment after the close and a lone point spoil the record',crRecAdd(rec(sq),'x').bad&&rec([...sq,['m',1,1]]).bad&&rec([...sq,['h'],['l',1,1]]).bad&&!crGateSkip(rec([['m',10,20]]),id,T)&&!crGateSkip(null,id,T)&&!crGateSkip(rec([['l',1,1]]),id,T));
 ok('gate: a path longer than the cap is not recorded as a whole',(()=>{let r=null;r=crRecAdd(r,'m',0,0);for(let i=0;i<CR_CAP+5;i++) r=crRecAdd(r,'l',i,i);return r.bad;})());
 ok('gate: a rotated or moved matrix maps the points (a cm in the stream)',crGateSkip(rec(sq.map(([k,x,y])=>[k,x-5,y-5])),{a:s,b:0,c:0,d:-s,e:10,f:792*s-10},T));
}

// --- Images already in the PDF: placements from the operator list, and leaving them out of the render
{const OPS={...OPS_STANDIN};
 const run=ops=>imagePlacements(ops.map(o=>OPS[o[0]]),ops.map(o=>o[1]||[]),OPS).map(g=>({...g,q:natQ(g.q,[0,0,612,792])}));
 const up=run([['save'],['transform',[200,0,0,100,72,600]],['paintImageXObject',['img_p0_1',400,200]],['restore']])[0];
 ok('upright image corners',JSON.stringify(up.q)==='[72,92,272,92,72,192,272,192]'&&up.id==='img_p0_1'&&up.pw===400,up);
 const P=placeOf(up.q);ok('upright placement',P.x===72&&P.y===92&&P.w===200&&P.h===100&&P.rot===0&&!P.flipV&&P.skew===0,P);
 const F=placeOf(run([['transform',[200,0,0,-100,72,700]],['paintImageXObject',['a']]])[0].q);
 ok('image drawn upside down becomes a vertical flip',F.flipV&&near(F.x,72)&&near(F.y,92)&&F.rot===0,F);
 const R=placeOf(run([['transform',[0,100,-50,0,300,400]],['paintImageXObject',['a']]])[0].q);
 ok('rotated image',R.rot===270&&!R.flipV&&near(R.w,100)&&near(R.h,50)&&near(R.x,225)&&near(R.y,317),R);
 const nest=run([['paintFormXObjectBegin',[[1,0,0,1,100,0],[0,0,10,10]]],['save'],['transform',[50,0,0,50,0,0]],['paintImageXObject',['f']],['restore'],['paintFormXObjectEnd'],
   ['beginGroup',[{}]],['transform',[10,0,0,10,0,0]],['paintImageXObject',['g']],['endGroup'],['transform',[20,0,0,20,0,0]],['paintImageXObject',['h']]]);
 ok('forms and groups nest the transform',nest.length===3&&nest[0].q[0]===100&&nest[0].q[2]===150&&nest[1].q[2]===10&&nest[2].q[2]===20,nest.map(g=>g.q));
 const rep=run([['paintImageXObjectRepeat',['r',10,20,[0,0,100,100]]]]);
 ok('repeated image',rep.length===2&&JSON.stringify(rep[1].q)==='[100,672,110,672,100,692,110,692]',rep);
 const inl=run([['transform',[8,0,0,8,0,0]],['paintInlineImageXObject',[{width:4,height:4,data:new Uint8ClampedArray(64)}]]])[0];
 ok('inline image',inl.kind==='inline'&&inl.pw===4&&inl.data.width===4,inl);
 ok('slanted image detected',placeOf(run([['transform',[100,0,30,50,0,0]],['paintImageXObject',['s']]])[0].q).skew>0.3);
 const rq=run([['transform',[0,100,-50,0,300,400]],['paintImageXObject',['a']]])[0].q;
 ok('point in a rotated image',inQuad(rq,{x:275,y:342})&&!inQuad(rq,{x:200,y:300}));
 ok('same placement',sameQuad(up.q,up.q.map(v=>v+0.2))&&!sameQuad(up.q,up.q.map(v=>v+2)));
 ok('canvas box of a hidden image',JSON.stringify(hidBox(up.q,2))==='[144,184,544,384]');}
{const mock=log=>({getTransform:()=>({a:1,b:0,c:0,d:1,e:0,f:0}),fillRect(){log.push('bg');},fill(){log.push('fill');},fillText(t){log.push('text:'+t);},
   drawImage(img,...a){log.push('img:'+a.join(','));},stroke(){},strokeRect(){},clearRect(){},strokeText(){},putImageData(){}});
 const draw=ctx=>{ctx.fillRect(0,0,612,792);ctx.drawImage({width:9,height:9},300,300,20,20);ctx.fillText('under');ctx.drawImage({width:4,height:4},0,0,4,4,10,10,100,50);ctx.fillText('over');ctx.fill();};
 const L0=[],c0=mock(L0),g0=gateCtx(c0,[[10,10,110,60]],0);draw(c0);
 ok('base pass stops at the left-out image',JSON.stringify(L0)==='["bg","img:300,300,20,20","text:under"]'&&g0.hits===1,L0);
 const L1=[],c1=mock(L1),g1=gateCtx(c1,[[10,10,110,60]],1);draw(c1);
 ok('over pass keeps only what came after',JSON.stringify(L1)==='["text:over","fill"]'&&g1.drew,L1);
 const L2=[],c2=mock(L2),g2=gateCtx(c2,[[400,400,450,450]],0);draw(c2);
 ok('no match: nothing is left out',L2.length===6&&g2.hits===0,L2);}

// --- Find and Redact
{const it=(str,x,y,w,size=10)=>({str,width:w,fontName:'f1',transform:[size,0,0,size,x,y]});
 const items=TextModel.items({styles:{f1:{ascent:0.8,descent:-0.2,fontFamily:'sans-serif'}},items:[it('Hello ',72,700,30),it('world',102,700,25),it('Next \uFB01le',72,686,40)]},{view:[0,0,612,792]});
 const T=pageText(items);
 ok('page text: runs joined, a space between lines, ligatures spelled out',T.s==='Hello world Next file'&&T.map.length===T.s.length,T.s);
 ok('find ignores case unless asked',JSON.stringify(findIn(T,'WORLD'))==='[[6,11]]'&&!findIn(T,'WORLD',{case:true}).length);
 ok('find whole words',!findIn(T,'orld',{word:true}).length&&findIn(T,'world',{word:true}).length===1);
 ok('match across two runs',JSON.stringify(rangeSegs(T,...findIn(T,'lo wor')[0]))==='[{"k":0,"c0":3,"c1":6},{"k":1,"c0":0,"c1":3}]');
 ok('match through a ligature',JSON.stringify(rangeSegs(T,...findIn(T,'file')[0]))==='[{"k":2,"c0":5,"c1":8}]');
 ok('several matches, none overlapping',findIn({s:'aaaa a'},'aa').length===2&&findIn({s:'a b a'},'a').length===2);
 ok('case folding keeps positions',foldCase('İSTANBUL').length==='İSTANBUL'.length);}
{const A=[0,0,10,0,0,10,10,10];
 ok('quads overlap',quadsHit(A,[5,5,15,5,5,15,15,15])&&!quadsHit(A,[10,0,20,0,10,10,20,10])&&!quadsHit(A,[30,0,40,0,30,10,40,10]));
 ok('rotated quads',quadsHit(A,[10,2,13,5,7,5,10,8])&&!quadsHit(A,[25,2,28,5,22,5,25,8]));
 const o={x:0,y:0,w:10,h:20,rot:90},P=boxPt(o,0,0);ok('box point with rotation',near(P[0],15)&&near(P[1],5),P);
 const Q=[[10,20,30,20,10,30,30,30],[10,40,20,40,10,50,20,50]],m=redFromQuads(Q),back=redQuads(m);
 ok('redaction mark keeps its quads relative to the box',m.x===10&&m.y===20&&m.w===20&&m.h===30&&back.every((q,i)=>q.every((v,j)=>near(v,Q[i][j],0.01))),[m,back]);
 const mv={...m,x:m.x+5,w:m.w*2},b2=redQuads(mv);ok('moving or resizing a mark carries its quads',near(b2[0][0],15,0.01)&&near(b2[0][2],55,0.01),b2[0]);
 ok('object outline as a quad',JSON.stringify(objQuad({x:1,y:2,w:3,h:4,rot:0}))==='[1,2,4,2,1,6,4,6]');}
// --- Redaction: which glyphs a mark takes, the line a mark was made from, fields it reaches (v1.9.1 wave 2, R)
{const G=[100,0,112,0,100,22,112,22];/* a 12 x 22 glyph box */
 const M=(x0,x1,y0=-5,y1=30)=>[x0,y0,x1,y0,x0,y1,x1,y1];
 ok('a mark covering a glyph takes it',redGlyphHit(G,M(90,130)));
 ok('a mark grazing a glyph by a hair leaves it (R3)',!redGlyphHit(G,M(111.8,140))&&!redGlyphHit(G,M(60,100.2)));
 ok('a mark over a third of the glyph takes it, under a third leaves it (R3)',redGlyphHit(G,M(60,104.5))&&!redGlyphHit(G,M(60,103.5)));
 ok('a mark covering the middle takes it even when narrow',redGlyphHit(G,M(105,107)));
 ok('a mark across only a sliver of the height leaves it',!redGlyphHit(G,M(90,130,21,40)));
 ok('a turned glyph and mark',redGlyphHit([0,0,0,12,22,0,22,12],[-5,-5,30,-5,-5,30,30,30]));
 /* fix round 11, R2: the middle test, for a glyph off the line its mark was made from */
 ok('redGlyphMid: a mark over the middle takes it; one over a third that misses the middle does not (redGlyphHit still does)',redGlyphMid(G,M(105,107))&&!redGlyphMid(G,M(60,104.5))&&redGlyphHit(G,M(60,104.5)));
 {const g=(y)=>[0,y-8.5,5,y-8.5,0,y+2.5,5,y+2.5],line=(top,bot)=>[-5,top,40,top,-5,bot,40,bot];/* a writer's glyph box of size 10 on baseline y */
  ok('redGlyphMid: a word stepped 4 below a mark\u2019s line is under it, one stepped 6 below is not',redGlyphMid(g(104),line(90.95,102.12))&&!redGlyphMid(g(106),line(90.95,102.12)));
  ok('redGlyphMid: a mark 1.5 em tall on the line above, at 1.0 em leading, misses the line below\u2019s middle',!redGlyphMid(g(100),line(79,94))&&redGlyphHit(g(100),line(79,96)));
  ok('redGlyphMid: a glyph without a width goes by its middle point',redGlyphMid([2,91.5,2,91.5,2,102.5,2,102.5],line(90,98))&&!redGlyphMid([2,91.5,2,91.5,2,102.5,2,102.5],line(90,96)));}
 const L=[0,16,100,50];
 ok('a glyph on the mark’s line, a glyph on the line below (R1)',redOnLine(L,110,50.4,12,0)&&!redOnLine(L,110,67,12,0));
 ok('a glyph turned another way is not on the line',!redOnLine(L,110,50,0,12)&&redOnLine([90,16,100,50],100,60,0,12));
 const ov=quadRectOverlap(M(0,50,0,10),[10,9.4,30,30]);
 ok('how far a mark reaches into a rectangle (R4)',near(ov[0],20)&&near(ov[1],0.6),ov);
 ok('no overlap, no reach',quadRectOverlap(M(0,5,0,5),[10,10,20,20]).every(v=>v===0));
 const mk=redFromQuads([[10,20,30,20,10,30,30,30]],[{ang:0,size:10,bx:10,by:28}]),ln=redLines(mk);
 ok('a mark keeps its line for the box it was made for (lb); a moved, resized or turned box has none (R2); a mark with ln and no lb keeps it',ln.length===1&&near(ln[0][2],10,0.01)&&near(ln[0][3],28,0.01)&&mk.lb.join()==='10,20,20,10'&&redLines({...mk,x:mk.x+5})[0]===null&&redLines({...mk,h:mk.h*2})[0]===null&&redLines({...mk,rot:5})[0]===null&&redLines({...mk,x:mk.x+0.005})[0]!==null&&near(redLines({...mk,lb:undefined,x:mk.x+5})[0][2],15,0.01)&&redLines(redFromQuads([[1,1,2,1,1,2,2,2]]))[0]===null,[mk,ln]);
 ok('right-to-left text is recognised',RTL_RE.test('\u0627\u0644')&&RTL_RE.test('\ufe91')&&!RTL_RE.test('abc \u4e2d'));
 /* right-to-left anchors (R2 of fix round 2) */
 const sk=rtlSkel('\ufefb\u0640\u064e a\u200f\u00a0b');
 ok('rtlSkel: a lam-alef ligature becomes two letters, tatweel, marks, format characters and spaces go, and ix points back at the code unit',sk.s==='\u0644\u0627ab'&&sk.ix.join()==='0,0,4,7',sk);
 ok('rtlSkel: a prefix\u2019s skeleton is a prefix of the whole\u2019s',rtlSkel('\ufedf\ufe8e\u0640\u064b\ufed2').s.startsWith(rtlSkel('\ufedf\ufe8e\u0640').s)&&rtlSkel('\ufedf\ufe8e\u0640\u064b\ufed2').s==='\u0644\u0627\u0641');
 ok('rtlStarts finds overlaps',rtlStarts('aaaa','aa').join()==='0,1,2'&&rtlStarts('abc','').length===0&&rtlStarts('abc','d').length===0);
 /* an item whose logical text is  A B C  x  A B C  (letters 0627 0628 062a) with the word ABC twice and ABC inside a longer word */
 const AL='\u0627\u0628\u062a',itm={str:'\u0645 '+AL+' \u0633'+AL+'\u0635 '+AL+' \u0639',dir:'rtl',ux:100,uy:50,w:200,ang:0};
 const i1=itm.str.indexOf(AL),i2=itm.str.lastIndexOf(AL);
 const a1=rtlAnchor(itm,i1,i1+3,AL),a2=rtlAnchor(itm,i2,i2+3,AL);
 ok('rtlAnchor: the hit\u2019s place among the occurrences of its text, the baseline\u2019s ends in page units',a1&&a2&&a1.r===0&&a1.n===3&&a2.r===2&&a2.n===3&&a1.b.join()==='100,50,300,50',[a1,a2]);
 const t90=rtlAnchor({...itm,ux:10,uy:20,ang:90},i1,i1+3,AL);
 ok('rtlAnchor: a turned item\u2019s ends are turned',t90&&Math.abs(t90.b[0]+20)<0.01&&Math.abs(t90.b[1]-10)<0.01&&Math.abs(t90.b[2]+20)<0.01&&Math.abs(t90.b[3]-210)<0.01,t90);
 ok('rtlAnchor: none for a left-to-right item, digits or Latin letters, a text with characters in between that it lacks, or a text of another place',
   rtlAnchor({...itm,dir:'ltr'},i1,i1+3,AL)===null&&rtlAnchor({str:'\u0627 1',dir:'rtl',ux:0,uy:0,w:5,ang:0},0,3,'\u0627 1')===null&&rtlAnchor({str:'\u0627a',dir:'rtl',ux:0,uy:0,w:5,ang:0},0,2,'\u0627a')===null
   &&rtlAnchor(itm,i1,i2+3,AL)===null&&rtlAnchor(itm,i1+1,i1+4,AL)===null);
 ok('rtlAnchor: a text with marks and tatweel still matches its item\u2019s plain letters',rtlAnchor({...itm,str:'\u0627\u0628\u0640\u064b\u062a'},0,5,AL)?.n===1);
 /* rtlPick: glyphs in visual order (x grows to the left of the logical start); each glyph 10 wide, em 14 */
 const mkG=(strs,x0)=>strs.map((t,k)=>({p:x0+k*10,gw:10,em:14,str:t}));
 /* the line, logical: ABC, two letters, ABC, one letter, ABC; the glyph row is its mirror image */
 const logical=[...'\u0627\u0628\u062a','\u0645','\u0646',...'\u0627\u0628\u062a','\u0639',...'\u0627\u0628\u062a'].map(c=>c),row=mkG([...logical].reverse(),0);
 const word=(a,n)=>[...Array(n)].map((_,k)=>row.length-1-(a+k));/* glyph indices of logical positions a..a+n-1 */
 const sp=[-5,200],hitTxt=AL;
 const sortI=x=>x&&[...x].sort((p,q)=>p-q).join();
 ok('rtlPick: the hit\u2019s own occurrence (its anchor\u2019s rank), wherever the box drifted',sortI(rtlPick(row,sp,{r:0,n:3},hitTxt))===sortI(word(0,3))&&sortI(rtlPick(row,sp,{r:1,n:3},hitTxt))===sortI(word(5,3))&&sortI(rtlPick(row,sp,{r:2,n:3},hitTxt))===sortI(word(9,3)));
 ok('rtlPick: a count that differs from the anchor\u2019s takes every occurrence',sortI(rtlPick(row,sp,{r:0,n:2},hitTxt))===sortI([...word(0,3),...word(5,3),...word(9,3)]));
 ok('rtlPick: no occurrence is null',rtlPick(row,sp,{r:0,n:1},'\u0644\u0645\u0646')===null&&rtlPick(row,[500,600],{r:0,n:3},hitTxt)===null);
 const bad=row.map(g=>({...g})),bad2=row.map(g=>({...g}));bad[1].str=null;bad2[8].str=null;
 ok('rtlPick: a glyph without ToUnicode inside an occurrence is null (the count then differs too), one outside every occurrence is not',rtlPick(bad,sp,{r:2,n:3},hitTxt)===null&&rtlPick(bad,sp,{r:0,n:3},hitTxt)===null&&sortI(rtlPick(bad2,sp,{r:2,n:3},hitTxt))===sortI(word(9,3)));
 const lig=mkG(['\u0627','\u0644\u0623','\u0647'].reverse(),0);/* logical: alef, then one glyph whose ToUnicode is lam + alef-hamza, then heh */
 ok('rtlPick: a glyph for several letters reads backwards, as PDF.js reverses the whole item (its text has alef-hamza before lam)',sortI(rtlPick(lig,[-5,30],{r:0,n:1},'\u0627\u0623\u0644\u0647'))==='0,1,2'&&rtlPick(lig,[-5,30],{r:0,n:1},'\u0627\u0644\u0623\u0647')===null);
 ok('rtlPick: glyphs outside the item\u2019s span are not read',rtlPick(row,[85,95],{r:0,n:1},hitTxt)===null&&sortI(rtlPick(row,[75,115],{r:0,n:1},hitTxt))===sortI(word(0,3)));
 /* fix round 3: letters only, fewer occurrences than counted, and PDF.js's normalization of a glyph */
 ok('rtlLetters: only right-to-left letters stay (no rules, dots, hyphens, digits, Latin letters or punctuation)',rtlLetters('\u0627_.-1a\u0628\u060c\u05d0')==='\u0627\u0628\u05d0'&&rtlLetters('')===''&&rtlLetters('..__')==='');
 const ds={str:'\u0645_\u0627\u0628.\u062a - 12 \u0627_\u0628\u062a \u0639',dir:'rtl',ux:0,uy:0,w:10,ang:0},d2=ds.str.lastIndexOf('\u0627'),a3=rtlAnchor(ds,d2,d2+4,'\u0627_\u0628\u062a');
 const a4=rtlAnchor({...ds,str:'\u0627_\u0628\u062a\u0645 \u0627\u0628\u062a ...'},6,9,AL);
 ok('rtlAnchor: rules, dots, hyphens and digits of the item don\u2019t count: r and n come from the letters alone, also for a hit that holds a rule (punctuation)',a3&&a3.r===1&&a3.n===2&&a4&&a4.r===1&&a4.n===2,[a3,a4]);
 /* fix round 4: a hit with punctuation is anchored by its letters; a digit or a Latin letter still gives none */
 const pn={str:'\u0645 '+AL+'\u060c \u0633 .'+AL+'. \u0639\u060c '+AL+' 7a',dir:'rtl',ux:0,uy:0,w:10,ang:0};
 const hitAt=(t,from)=>{const c=pn.str.indexOf(t,from);return rtlAnchor(pn,c,c+t.length,t);};
 const pc=hitAt(AL+'\u060c'),pl=hitAt('.'+AL),pt=hitAt(AL+'.'),two=hitAt('\u0639\u060c '+AL),sy=hitAt('\u060c \u0633');
 ok('rtlAnchor: a trailing Arabic comma, a leading and a trailing full stop: the anchor of the letters',pc&&pc.r===0&&pc.n===3&&pl&&pl.r===1&&pl.n===3&&pt&&pt.r===1&&pt.n===3,[pc,pl,pt]);
 ok('rtlAnchor: a comma between two words',two&&two.r===0&&two.n===1&&sy&&sy.r===0&&sy.n===1,[two,sy]);
 ok('rtlAnchor: none with a digit or a Latin letter, or for punctuation alone',hitAt(AL+' 7')===null&&hitAt(AL+' 7a')===null&&rtlAnchor(pn,pn.str.length-1,pn.str.length,'a')===null&&hitAt('\u060c')===null,[hitAt(AL+' 7'),hitAt('\u060c')]);
 {const g=mkRow=>[...mkRow].reverse().map((t,k)=>({p:k*10,gw:10,em:14,str:t})),r1=g(['\u0627','\u0628','\u062a','\u060c','\u0645']);
  ok('rtlPick: a comma glyph after the word, and a text with the comma, pick the word\u2019s letters',[AL,AL+'\u060c','.'+AL].every(t=>rtlPick(r1,[-5,60],{r:0,n:1},t)?.join()==='2,3,4')&&rtlPick(r1,[-5,60],{r:0,n:1},'\u060c')===null,[rtlPick(r1,[-5,60],{r:0,n:1},AL+'\u060c')]);}
 /* two occurrences, an underscore run interleaved under the second one (logical), as another run on the same baseline sorts in */
 const nm=[...'\u0627\u0628\u062a'],seq=[...nm,'\u0645',nm[0],'_',nm[1],'_',nm[2],'_'],rowU=mkG([...seq].reverse(),0),at=k=>rowU.length-1-k;
 ok('rtlPick: a rule interleaved under an occurrence doesn\u2019t break it; the rank still picks the hit, and the rule glyphs between its letters go with it',
   sortI(rtlPick(rowU,[-5,200],{r:1,n:2},AL))===sortI([at(4),at(5),at(6),at(7),at(8)])&&sortI(rtlPick(rowU,[-5,200],{r:0,n:2},AL))===sortI([at(0),at(1),at(2)]),rtlPick(rowU,[-5,200],{r:1,n:2},AL));
 ok('rtlPick: fewer occurrences than the anchor counts is null (the hit may be the missing one)',rtlPick(mkG([...'\u062a\u0628\u0627'],0),[-5,200],{r:1,n:2},AL)===null&&rtlPick(mkG([...'\u062a\u0628\u0627'],0),[-5,200],{r:0,n:2},AL)===null);
 const one=t=>mkG(['\u0647',t,'\u0645'],0),find1=(t,need)=>sortI(rtlPick(one(t),[-5,40],{r:0,n:1},need,normalizeUnicode));
 ok('rtlPick: a glyph that is one presentation form PDF.js leaves alone (lam-alef U+FEFB, Allah U+FDF2) reads as PDF.js builds the item',
   find1('\ufefb','\u0645\u0644\u0627\u0647')==='0,1,2'&&find1('\ufdf2','\u0645\u0627\u0644\u0644\u0647\u0647')==='0,1,2');
 ok('rtlPick: with the norm a two-letter ToUnicode still reads backwards, and without it plain letters are still found',
   sortI(rtlPick(lig,[-5,30],{r:0,n:1},'\u0627\u0623\u0644\u0647',normalizeUnicode))==='0,1,2'&&sortI(rtlPick(row,sp,{r:1,n:3},hitTxt,null))===sortI(word(5,3))&&sortI(rtlPick(row,sp,{r:1,n:3},hitTxt,normalizeUnicode))===sortI(word(5,3)));}
/* fix round 8: exact text positions (opGlyphs, exactRuns, exactBoxes) */
{const OPS={...OPS_STANDIN,setCharSpacing:33,setWordSpacing:34,setHScale:35,setLeading:36,setFont:37,setTextRenderingMode:38,setTextRise:39,moveText:40,setLeadingMoveText:41,setTextMatrix:42,nextLine:43,showText:44},F={fontMatrix:[0.001,0,0,0.001,0,0]},T3={fontMatrix:[0.01,0,0,0.01,0,0],isType3Font:true},fonts={F,T3,V:{vertical:true},N:{}};
 const V=[0,0,600,800],G=(s,w=500)=>[...s].map(c=>({unicode:c,width:w,isSpace:c===' '})),g1=(u,w=500)=>({unicode:u,width:w,isSpace:false});
 const run=(ops,view=V)=>opGlyphs(ops.map(o=>OPS[o[0]]),ops.map(o=>o.slice(1)),OPS,n=>fonts[n]||null,view);
 const at=(x,y,...more)=>[['beginText'],['setFont','F',10],...more,['moveText',x,y]],show=(...a)=>['showText',a.flat()];
 const xs=(g,k='x')=>g.map(q=>Math.round(q[k]*100)/100).join();
 let g=run([...at(100,700),show(G('a'),-200,G('b'),0,G('c'))]);
 ok('opGlyphs: TJ numbers move both pens; each glyph has its own advance',xs(g)==='100,107,112'&&xs(g,'tx')==='100,107,112'&&xs(g,'tx1')==='105,112,117'&&g[0].ax===5&&g[0].ay===0&&g[0].y===700&&!g[0].bad,[xs(g),xs(g,'tx'),xs(g,'tx1')]);
 g=run([...at(100,700,['setCharSpacing',1]),show(-300,G('ab'))]);
 ok('opGlyphs: Tc; a TJ number with no glyph before it takes Tc on getTextContent\u2019s pen only',xs(g)==='103,109'&&xs(g,'tx')==='104,110'&&xs(g,'tx1')==='109,115',[xs(g),xs(g,'tx')]);
 g=run([...at(100,700,['setCharSpacing',1]),show(G('a'),-200,-300,G('b'))]);
 ok('opGlyphs: two TJ numbers in a row, the second takes Tc again on getTextContent\u2019s pen',xs(g)==='100,111'&&xs(g,'tx')==='100,112',[xs(g),xs(g,'tx')]);
 g=run([...at(100,700,['setWordSpacing',4]),show(G('a b'))]);
 const two=run([...at(100,700,['setWordSpacing',4]),show(G('a'),g1(' '),G('b'))]);
 ok('opGlyphs: Tw on a one-byte space; on a two-byte code only getTextContent\u2019s pen adds it',xs(g)==='100,105,114'&&xs(g,'tx')==='100,105,114'&&xs(two)==='100,105,110'&&xs(two,'tx')==='100,105,114'&&two[1].ws,[xs(g),xs(two),xs(two,'tx')]);
 g=run([...at(100,700,['setHScale',50],['setTextRise',3]),show(G('ab'))]);
 ok('opGlyphs: Tz and Ts',xs(g)==='100,102.5'&&g[1].y===703&&g[0].ax===2.5&&g[0].ty===703,[xs(g),g[1].y]);
 g=run([...at(100,700),show(G('a')),['moveText',0,-20],show(G('b')),['setLeadingMoveText',0,-12],show(G('c')),['nextLine'],show(G('d')),['nextLine'],['setWordSpacing',1],['setCharSpacing',2],show(G('ef')),
   ['setLeading',30],['nextLine'],show(G('g'))]);
 ok('opGlyphs: Td, TD, TL and T* (\u2019 and " arrive as these operators)',xs(g)==='100,100,100,100,100,107,100'&&xs(g,'y')==='700,680,668,656,644,644,614',[xs(g),xs(g,'y')]);
 g=run([['beginText'],['setFont','F',10],['setTextMatrix',2,0,0,2,50,60],show(G('ab')),['setTextMatrix',new Float32Array([1,0,0,1,20,30])],show(G('c'))]);
 ok('opGlyphs: Tm as six numbers or as one array (PDF.js 5)',xs(g)==='50,60,20'&&xs(g,'y')==='60,60,30'&&g[0].ax===10,[xs(g),xs(g,'y')]);
 g=run([['save'],['transform',2,0,0,2,0,0],...at(10,20),show(G('a')),['restore'],['save'],['transform',new Float32Array([1,0,0,1,7,0])],...at(10,20),show(G('b')),['restore'],
   ['paintFormXObjectBegin',[3,0,0,3,1,1],null],...at(10,20),show(G('c')),['paintFormXObjectEnd'],...at(10,20),show(G('d'))]);
 ok('opGlyphs: q, Q, cm and a form\u2019s matrix',xs(g)==='20,17,31,10'&&xs(g,'y')==='40,20,61,20',[xs(g),xs(g,'y')]);
 g=run([['beginText'],['setFont','T3',10],['setTextRenderingMode',3],['setTextRise',2],['moveText',100,700],show(G('ab',50))]);
 ok('opGlyphs: a Type3 font\u2019s matrix; invisible Type3 text moves the pen and takes the rise',xs(g)==='100,105'&&g[1].y===702,[xs(g),g[1].y]);
 g=run([['beginText'],['setGState',[['LW',1],['Font',['F',20]]]],['moveText',100,700],show(G('ab'))]);
 ok('opGlyphs: a font set by an ExtGState',xs(g)==='100,110'&&!g[0].bad,xs(g));
 g=run([['beginGroup',{smask:{subtype:'Alpha'}}],...at(10,10),['beginGroup',{}],show(G('x')),['endGroup'],show(G('y')),['endGroup'],['beginGroup',{}],...at(10,20),show(G('k')),['endGroup'],...at(10,30),show(G('z'))]);
 ok('opGlyphs: a soft mask\u2019s form is skipped, nested groups included; other groups are read',g.map(q=>q.u).join('')==='kz',g.map(q=>q.u));
 g=run([['beginText'],['setFont','F',-10],['moveText',100,700],show(G('a'),-200,G('b'))]);
 ok('opGlyphs: a negative font size walks left on both pens',xs(g)==='100,93'&&xs(g,'tx')==='100,93'&&g[0].ax===-5&&!g[0].bad,[xs(g),xs(g,'tx'),g[0].ax]);
 ok('opGlyphs: unknown or vertical font and a flat matrix are bad; no font matrix means 0.001',run([['setFont','X',10],show(G('a'))])[0].bad&&run([['setFont','V',10],show(G('a'))])[0].bad&&
   run([['transform',1,0,0,0,0,0],['setFont','F',10],show(G('a'))])[0].bad&&run([['setFont','N',10],show(G('a'))])[0].ax===5);
 g=run([...at(100,700),show(g1('a '),g1(' a'),g1('a\u00ad'),g1('\u00ada'),g1('a\u0301b'))]);
 ok('opGlyphs: PDF.js\u2019s category, leftmost match: whitespace only first, a mark anywhere, a format character only last',g.map(q=>q.ws?'w':q.cf?'c':q.mn?'m':'-').join('')==='-wc-m',g.map(q=>[q.ws,q.cf,q.mn]));
 g=run([...at(100,700,['setCharSpacing',1]),show(G('a'),g1('\u00ad'),G('b'))]);
 ok('opGlyphs: a hyphen mapped to U+00AD is drawn but not on getTextContent\u2019s pen',xs(g)==='100,106,112'&&xs(g,'tx')==='100,106,106'&&g[1].cf&&g[1].ax===5,[xs(g),xs(g,'tx')]);
 g=run([...at(-20,700,['setCharSpacing',1]),show(g1('e\u0301'),G('ab'))]);
 ok('opGlyphs: a nonspacing mark has no advance and no view test; a glyph outside the view takes no Tc',xs(g)==='-20,-14,-8'&&xs(g,'tx')==='-20,-19,-14'&&!g[0].out&&g[1].out&&g[2].out,[xs(g),xs(g,'tx'),g.map(q=>q.out)]);

 /* a page: items as getTextContent gives them (size 10), the model items over them, and the boxes */
 const it=(str,x,y,width,dir='ltr')=>({str,transform:[10,0,0,10,x,y],width,dir});
 const page=(items,glyphs,view=V)=>{
   const runs=exactRuns(items,glyphs,s=>s),m=items.map((t,idx)=>({idx,str:t.str,size:10,ang:0,ux:t.transform[4]-view[0],uy:view[3]-t.transform[5],w:t.width,font:'f',dir:t.dir}));
   return {runs,m,E:{tc:{items},glyphs,runs},X:exactBoxes(m,{tc:{items},glyphs,runs},view)};
 };
 const bx=L=>L===null?null:L.map(b=>[b.u0,b.u1,b.uy].map(v=>Math.round(v*100)/100).join(':')).join(' ');
 let P=page([it('office',100,700,30)],run([...at(100,700),show(G('of'),g1('fi',1000),G('ce'))]));
 ok('exactBoxes: a hit on one letter of a ligature covers the whole glyph',P.runs[0]?.mode==='ltr'&&bx(P.X.boxes(0,2,3))==='110:120:100'&&bx(P.X.boxes(0,1,3))==='105:110:100 110:120:100'&&P.X.span(0)===null,[P.runs[0],bx(P.X.boxes(0,2,3))]);
 P=page([it('a hello',100,700,30)],run([...at(100,700),show(G('a '),g1('hello',2000))]));
 ok('exactBoxes: one character of a five-character glyph covers it',bx(P.X.boxes(0,3,4))==='110:130:100',bx(P.X.boxes(0,3,4)));
 /* 'x <a> ' then a two-letter Hebrew word drawn left to right in visual order: PDF.js drops the brackets and the str is shorter than the glyphs */
 P=page([it('x a \u05d0\u05d1',100,700,40)],run([...at(100,700),show(G('x <a> \u05d1\u05d0'))]));
 ok('exactRuns: a mixed run with dropped brackets: the Latin letters by their glyphs, the gaps as multisets',P.runs[0]?.mode==='mix'&&bx(P.X.boxes(0,2,3))==='115:120:100'&&bx(P.X.boxes(0,4,6))==='130.2:139.8:100',[P.runs[0],bx(P.X.boxes(0,4,6))]);
 P=page([it('x a \u05d0\u05d1!',100,700,40)],run([...at(100,700),show(G('x <a> \u05d1\u05d0'))]));
 ok('exactRuns: a character the glyphs don\u2019t hold leaves the run unmatched',P.runs[0]===null);
 const head='Report by Ruth Cohen, ',name='\u05e9\u05dd',rest='and all';/* drawn visually: the name's letters reversed */
 P=page([it(head+name+rest,20,700,(head+name+rest).length*5)],run([...at(20,700),show(G(head+[...name].reverse().join('')+rest))]));
 const n0=head.length,x0=20+n0*5;
 ok('exactBoxes: a name in a mixed run leaves out the comma of the Latin word and stops 0.02 em short of the next word',bx(P.X.boxes(0,n0,n0+2))===[x0+0.2,x0+9.8,100].join(':'),bx(P.X.boxes(0,n0,n0+2)));
 ok('exactBoxes: the comma stays in the box when the piece holds it',bx(P.X.boxes(0,n0-3,n0+2))===[x0-15,x0-10,100].join(':')+' '+[x0-9.8,x0+9.8,100].join(':'),bx(P.X.boxes(0,n0-3,n0+2)));
 P=page([it('Cohen',100,700,25),it(', \u05e9\u05dd (ab',125,700,40)],run([...at(100,700),show(G('Cohen')),show(G(', \u05dd\u05e9 (ab'))]));
 ok('exactBoxes: punctuation joined to a Latin letter in another run, or to the one after it, is left out',P.runs[1]?.mode==='mix'&&bx(P.X.boxes(1,2,4))==='135.2:144.8:100',[P.runs[1],bx(P.X.boxes(1,2,4))]);
 P=page([it('ab \u05e9 (1) cd',100,700,55)],run([...at(100,700),show(G('ab \u05e9 (1) cd'))]));
 ok('exactBoxes: punctuation away from a Latin word, and digits, stay in the gap\u2019s box',bx(P.X.boxes(0,3,4))==='115.2:139.8:100',bx(P.X.boxes(0,3,4)));
 P=page([it('one',100,700,15),it('two',100,680,15),it('six',100,660,15)],run([...at(100,700),show(G('one')),...at(100,680),show(G('two'))]));
 ok('exactRuns: a cut-short operator list leaves the later runs unmatched and matches the earlier ones',P.runs.map(r=>r?.mode||'-').join()==='ltr,ltr,-',P.runs);
 P=page([it('ab',100,700,10),it('cd',100,650,10)],run([...at(100,700),show(G('ab')),...at(300,300),show(G('zz')),...at(100,650),show(G('cd'))]));
 ok('exactRuns: a run is found by its origin past glyphs getTextContent never read',P.runs[0]?.at.join()==='0,1'&&P.runs[1]?.at.join()==='4,5',P.runs);
 ok('exactRuns: a run whose glyphs end away from its width is unmatched',page([it('ab',100,700,4)],run([...at(100,700),show(G('abc'))])).runs[0]===null&&page([it('ab',100,700,30)],run([...at(100,700),show(G('ab'))])).runs[0]===null);
 /* decomposed ToUnicode: PDF.js glues the next line's first glyph, a letter with a mark, to the line above */
 P=page([it('abe\u0301',100,700,10),it('lan',105,650,15)],run([...at(100,700),show(G('ab')),...at(100,650),show(g1('e\u0301'),G('lan'))]));
 ok('exactBoxes: a glyph PDF.js glued from another line is boxed on its own baseline',P.runs[0]?.mode==='ltr'&&bx(P.X.boxes(0,0,4))==='100:105:100 105:110:100 100:105:150',[P.runs,bx(P.X.boxes(0,0,4))]);
 /* right to left: drawn d, g, then a pointed letter (letter and mark: no advance for PDF.js, so the run is 5 short) */
 P=page([it('\u05d1\u05bc\u05d2\u05d3',100,700,10,'rtl')],run([...at(100,700),show(G('\u05d3\u05d2'),g1('\u05d1\u05bc'))]));
 ok('exactBoxes: a right-to-left run is the union of its span and its glyphs, a pointed letter included',P.runs[0]?.mode==='rtl'&&bx(P.X.boxes(0,0,1))==='100:115:100'&&P.X.span(0).join()==='100,115',[P.runs[0],bx(P.X.boxes(0,0,1))]);
 P=page([it('\u05d2\u05d3\u05d1\u05bc',100,700,10,'rtl')],run([...at(100,700),show(G('\u05d3\u05d2')),...at(400,650),show(g1('\u05d1\u05bc'))]));
 ok('exactBoxes: a glued letter from another line doesn\u2019t stretch the union and has a box of its own',bx(P.X.boxes(0,0,1))==='100:110:100 400:405:150'&&P.X.span(0).join()==='100,110',[P.runs[0],bx(P.X.boxes(0,0,1))]);
 ok('exactBoxes: a letter drawn with its point, glued from another line, is no drift (round 10)',P.X.drifts(0)===false,[P.runs[0],P.X.drifts(0)]);
 P=page([it('\u05d1\u05bc\u05d3\u05bc',100,700,0,'rtl')],run([...at(100,700),show(g1('\u05d3\u05bc'),g1('\u05d1\u05bc'))]));
 ok('exactBoxes: a run of pointed letters only has no width of its own and still matches',P.runs[0]?.mode==='rtl'&&bx(P.X.boxes(0,0,2))==='100:110:100',[P.runs[0],bx(P.X.boxes(0,0,2))]);
 /* no match: stretched to the neighbours on the line (a space item and another line don't count), or to the page's edges */
 const lone=[it('left',50,700,20),it(' ',70,700,30),it('lost',100,700,30),it('right',200,700.5,25),it('up',135,720,10)];
 P=page(lone,run([...at(50,700),show(G('left'))]));
 ok('exactBoxes: a run without a match is stretched to 0.02 em short of its neighbours on the line',P.runs[2]===null&&bx(P.X.boxes(2,1,2))==='70.2:199.8:100'&&P.X.span(2).join()==='70.2,199.8',bx(P.X.boxes(2,1,2)));
 P=page([it('lost',110,720,30)],[],[10,20,610,820]);
 ok('exactBoxes: and to the page\u2019s edges where there is no neighbour',bx(P.X.boxes(0,0,4))==='0:600:100',bx(P.X.boxes(0,0,4)));
 const M=[{idx:0,str:'ab',size:10,ang:0,ux:100,uy:100,w:10,font:'f',dir:'ltr'}],bad=exactBoxes(M,{failed:true},V),other=exactBoxes(M,{tc:{items:[it('zz',100,700,10)]},glyphs:[],runs:[{mode:'ltr',at:[0,0]}]},V);
 ok('exactBoxes: a failed page, or an item whose text differs, has no match',bx(bad.boxes(0,0,1))==='0:600:100'&&bx(other.boxes(0,0,1))==='0:600:100');
 const O=['folio-ocr','folio-ocr-o'].map(font=>({idx:0,str:'\u05d0\u05d1',size:10,ang:0,ux:5,uy:50,w:12,font,dir:'ltr'})),W=exactBoxes([...O,{...O[0],str:'word'}],{},V);
 ok('exactBoxes: a recognized word is marked whole when right to left, else left to the estimate',bx(W.boxes(0,0,1))==='5:17:50'&&bx(W.boxes(1,0,1))==='5:17:50'&&W.boxes(2,0,1)===null&&W.span(2)===null&&W.span(0)===null);
 /* fix round 9, R1: a line that drifts in small steps stays one run; boxes and drifts for glyphs off the baseline */
 const tm=(x,y,s)=>[['setTextMatrix',1,0,0,1,x,y],show(G(s))],line=(...words)=>run([['beginText'],['setFont','F',10],...words.flatMap(w=>tm(...w))]);
 P=page([it('ab cd ef gh ij kl',100,700,85)],line([100,700,'ab '],[115,698.8,'cd '],[130,697.6,'ef '],[145,696.4,'gh '],[160,695.2,'ij '],[175,694,'kl']));
 ok('exactRuns: a line that drifts 0.6 em in small steps is one run, its far word boxed on its own baseline',P.runs[0]?.mode==='ltr'&&bx(P.X.boxes(0,15,17))==='175:180:106 180:185:106'&&P.X.drifts?.(0)===true,[P.runs[0],bx(P.X.boxes(0,15,17))]);
 P=page([it('abcd',100,700,20)],line([100,700,'ab'],[110,694,'cd']));
 ok('exactRuns: a step of 0.6 em inside a run leaves it unmatched',P.runs[0]===null);
 ok('exactRuns: a run whose last glyph ends up to a quarter of the size past its width matches, farther not',page([it('ab',100,700,8)],line([100,700,'ab'])).runs[0]?.mode==='ltr'&&page([it('ab',100,700,7)],line([100,700,'ab'])).runs[0]===null);
 P=page([it('Cohen \u05e9\u05dd',100,700,40)],line([100,700,'Cohen '],[130,695.8,'\u05dd\u05e9']));
 ok('exactBoxes: a gap of a mixed run set 0.42 em off has its glyphs boxed on their own baseline',P.runs[0]?.mode==='mix'&&bx(P.X.boxes(0,6,8))==='130:135:104.2 135:140:104.2',[P.runs[0],bx(P.X.boxes(0,6,8))]);
 P=page([it('\u05d0\u05d1\u05d2\u05d3\u05d4\u05d5\u05d6\u05d7',100,700,55,'rtl')],line([100,700,'\u05d0\u05d1'],[115,697.3,'\u05d2\u05d3'],[130,694.6,'\u05d4\u05d5'],[145,691.9,'\u05d6\u05d7']));
 const flat=page([it('\u05d0\u05d1',100,700,10,'rtl')],line([100,700,'\u05d1\u05d0'])),lost=page([it('\u05d0\u05d1',100,700,10,'rtl')],line([100,700,'\u05d1\u05d2']));
 ok('exactBoxes: a right-to-left run that drifts 0.8 em keeps its union on the baseline and boxes the far glyphs apart',P.runs[0]?.mode==='rtl'&&bx(P.X.boxes(0,0,2))==='100:125:100 130:135:105.4 135:140:105.4 145:150:108.1 150:155:108.1',[P.runs[0],bx(P.X.boxes(0,0,2))]);
 ok('exactBoxes: drifts is true for that run, false for a flat one and an unmatched one',P.X.drifts?.(0)===true&&flat.runs[0]?.mode==='rtl'&&flat.X.drifts?.(0)===false&&lost.runs[0]===null&&lost.X.drifts?.(0)===false,[flat.runs[0],lost.runs[0]]);
 /* fix round 10, R1: the box on the baseline of a drifting run ends with the glyphs on it, so it doesn't reach a neighbouring line's glyph where the run has drifted away */
 {const m=P.m.map(x=>({...x,asc:0.8,desc:0.2})),Q=quadsOf(m,[{k:0,c0:0,c1:8}],null,P.X),mk=redFromQuads(Q.quads,Q.lines),L=redLines(mk),R=redQuads(mk);
  /* a glyph of the line above, come down to within 3.5 of the run's first baseline at the far end */
  const G1=[145,89,150,89,145,99,150,99],took=R.some((q,i)=>redOnLine(L[i],145,97,1,0)&&redGlyphHit(G1,q)),own=R.some((q,i)=>redOnLine(L[i],105,100,1,0)&&redGlyphHit([105,92,110,92,105,102,110,102],q));
  ok('exactBoxes: a drifting right-to-left run\u2019s mark takes its own glyphs and not one of the line above at its far end',own&&!took,[own,took,R]);}
 /* fix round 11, R1: a mark's line takes a second run's box only when its glyphs stay within 0.35 em of it, so the writer (0.36 em) takes every glyph */
 {const all=(P,segs)=>{const m=P.m.map(z=>({...z,asc:0.8,desc:0.2})),Q=quadsOf(m,segs,null,P.X),mk=redFromQuads(Q.quads,Q.lines),L=redLines(mk),R=redQuads(mk),
     took=(x,y)=>R.some((q,i)=>redOnLine(L[i],x,800-y,1,0)&&redGlyphHit([x,800-y-8.5,x+5,800-y-8.5,x,800-y+2.5,x+5,800-y+2.5],q));
     return {Q,took};};
  /* the second run's first baseline is 3.3 below the first run's, its second word 0.6 lower still */
  const P=page([it('ab',100,700,10),it('cd ef',122,696.7,25)],line([100,700,'ab'],[122,696.7,'cd '],[137,696.1,'ef'])),A=all(P,[{k:0,c0:0,c1:2},{k:1,c0:0,c1:5}]);
  const G=[[100,700],[105,700],[122,696.7],[127,696.7],[137,696.1],[142,696.1]];
  ok('quadsOf: a second run on a sloped line starts its own quad where its glyphs pass 0.35 em of the first run\u2019s baseline, and every glyph is within 0.36 em of its quad\u2019s line (round 11)',A.Q.quads.length===2&&G.every(([x,y])=>A.took(x,y)),[A.Q.lines,G.filter(([x,y])=>!A.took(x,y))]);
  const F=page([it('ab',100,700,10),it('cd',112,700,10)],line([100,700,'ab'],[112,700,'cd'])),B=all(F,[{k:0,c0:0,c1:2},{k:1,c0:0,c1:2}]);
  ok('quadsOf: two runs on a flat line stay one quad',B.Q.quads.length===1&&[100,105,112,117].every(x=>B.took(x,700)),B.Q.lines);
  const N=page([it('ab',100,700,10),it('2',110,704,5)],line([100,700,'ab'],[110,704,'2'])),C=all(N,[{k:0,c0:0,c1:2},{k:1,c0:0,c1:1}]);
  ok('quadsOf: a raised number in a run of its own has a quad of its own',C.Q.quads.length===2&&C.took(110,704),C.Q.lines);
  const it2=ang=>({str:'ab',ux:0,w:10,uy:100,size:10,asc:0.8,desc:0.2,ang,dir:'ltr'}),two=vs=>quadsOf([it2(0),{...it2(0.5),ux:11}],[{k:0,c0:0,c1:2},{k:1,c0:0,c1:2}],null,{boxes:k=>[{u0:k*11,u1:k*11+10,uy:100,...(vs?{vs:[100]}:{})}]}).quads.length;
  ok('quadsOf: drawn glyphs at another angle (over 0.02 degrees) start their own quad; the estimate merges as before',two(true)===2&&two(false)===1,[two(true),two(false)]);}
 P=page([it('a \u05e9\u05de',100,700,25)],line([100,700,'a '],[110,697,'\u05de'],[115,694,'\u05e9'],[120,691,'>']));
 ok('exactRuns: a dropped bracket after the last character is taken by the same step test',P.runs[0]?.mode==='mix'&&bx(P.X.boxes(0,2,4)).endsWith('120:125:109'),[P.runs[0],bx(P.X.boxes(0,2,4))]);
 /* fix round 10, R1: a glyph exactly 0.35 em off its run's first baseline is boxed on that baseline, and the writer's test (redOnLine) takes it, however the
   mark's stored line was rounded */
 {const bad=[];let took=0,far=0;
  for(const [asc,desc] of [[0.718,0.207],[0.905,0.212]]) for(const sg of [1,-1]) for(let k=0;k<40;k++){
    const x=100+k*0.37,y=700-k*0.7,gy=y-3.5*sg;/* the far glyphs 3.5 off the first baseline, down and up */
    const P=page([it('abcd',x,y,20)],line([x,y,'ab'],[x+10,gy,'cd']));
    if(P.runs[0]?.mode!=='ltr'){bad.push([asc,sg,k,'unmatched']);continue;}
    const m=P.m.map(z=>({...z,asc,desc})),Q=quadsOf(m,[{k:0,c0:0,c1:4}],null,P.X),mk=redFromQuads(Q.quads,Q.lines),L=redLines(mk),gv=800-gy;
    far++;if(L.length===1&&redOnLine(L[0],x+10,gv,1,0)) took++;else bad.push([asc,sg,k,Q.lines,L]);
  }
  ok('redOnLine: a glyph 0.35 em off its run\u2019s first baseline is taken, whatever the stored line\u2019s rounding (Helvetica and Arial, up and down)',took===160&&far===160&&!bad.length,[took,far,bad.slice(0,3)]);}
/* fix round 10, tests.n9: a nonspacing mark is no step, and none from it; a dropped bracket a step away is not taken */
 {const P=page([it('a\u0301b',100,700,10)],line([100,700,'a'],[105,650,'\u0301'],[105,700,'b']));
  ok('exactRuns: a nonspacing mark drawn 50 below, between two letters, leaves the run matched (no step from it)',P.runs[0]?.mode==='ltr',P.runs[0]);}
 {const P=page([it('a \u05e9\u05dd',100,700,25)],line([100,700,'a '],[110,700,'\u05dd\u05e9'],[120,694,'>'])),ids=P.runs[0]?.gaps?.flatMap(g=>g.ids)||[];
  ok('exactRuns: a dropped bracket 0.6 em below the last letter, inside the item\u2019s width, is not taken into a gap',P.runs[0]?.mode==='mix'&&ids.includes(3)&&!ids.includes(4),[P.runs[0],ids]);}
/* fix round 9, R6: the matcher's text confirmation and the rest */
 const one=(str,drawn,dir)=>page([it(str,100,700,drawn.length*5,dir)],run([...at(100,700),show(G(drawn))])).runs[0];
 ok('exactRuns: other letters at a run\u2019s origin leave it unmatched',one('ab','xb')===null);
 ok('exactRuns: a mixed run whose right-to-left letters differ, or whose Latin letters come in another order, is unmatched',one('ab \u05e9\u05dd','ab \u05e9\u05df')===null&&one('ab \u05e9','ba \u05e9')===null);
 ok('exactRuns: a mixed run is matched gap by gap, not only as a whole',one('a1b \u05e9','a\u05e9b 1')===null);
 ok('exactRuns: a right-to-left run with another letter is unmatched',one('\u05e9\u05dd','\u05e9\u05df','rtl')===null);
 ok('exactRuns: a run in a vertical font is unmatched',page([it('ab',100,700,10)],run([['beginText'],['setFont','V',10],['moveText',100,700],show(G('ab'))])).runs[0]===null);
 P=page([it('a \u05e9\u05dd',100,700,25)],run([...at(100,700),show(G('a \u05dd\u05e9>'))]));
 ok('exactBoxes: a bracket PDF.js dropped after the last character is in the gap\u2019s box',bx(P.X.boxes(0,2,4))==='110.2:124.8:100',[P.runs[0],bx(P.X.boxes(0,2,4))]);
 {const c=Math.cos(Math.PI/6),s=Math.sin(Math.PI/6),items=[{str:'ab',transform:[10*c,10*s,-10*s,10*c,100,700],width:10,dir:'ltr'}],glyphs=run([['beginText'],['setFont','F',10],['setTextMatrix',c,s,-s,c,100,700],show(G('ab'))]);
  const [ux,uy]=rotVec(100,100,30),m=[{idx:0,str:'ab',size:10,ang:-30,ux,uy,w:10,font:'f',dir:'ltr'}],runs=exactRuns(items,glyphs,x=>x),B=exactBoxes(m,{tc:{items},glyphs,runs},V).boxes(0,1,2);
  ok('exactBoxes: a run turned 30 degrees is placed along its own baseline',runs[0]?.mode==='ltr'&&bx(B)===bx([{u0:ux+5,u1:ux+10,uy}]),[bx(B),ux,uy]);}
 const W1=[10,20,610,820];P=page([it('ab',100,700,10)],run([...at(100,700),show(G('ab'))],W1),W1);
 ok('exactBoxes: a page whose view has another origin',P.runs[0]?.mode==='ltr'&&bx(P.X.boxes(0,1,2))==='95:100:120',[P.runs[0],bx(P.X.boxes(0,1,2))]);
 {const items=[it('ofice',100,700,25)],glyphs=run([...at(100,700),show(G('o'),g1('\ufb01',1000),G('ce'))]),runs=exactRuns(items,glyphs,x=>x.normalize('NFKC'));
  const B=exactBoxes([{idx:0,str:'ofice',size:10,ang:0,ux:100,uy:100,w:25,font:'f',dir:'ltr'}],{tc:{items},glyphs,runs},V,x=>x.normalize('NFKC')).boxes(0,2,3);
  ok('exactRuns: a ligature glyph is read through the norm, and a hit on its second letter covers it',runs[0]?.mode==='ltr'&&bx(B)==='105:115:100',[runs[0],bx(B)]);}
 fonts.E={fontMatrix:[0.01,0,0,0.01,0.1,0],isType3Font:true};
 g=run([['beginText'],['setFont','E',10],['moveText',100,700],show(G('ab',50))]);
 ok('opGlyphs: a Type3 matrix\u2019s offset is in the drawn advance, not in getTextContent\u2019s pen',xs(g)==='100,106'&&xs(g,'tx')==='100,105',[xs(g),xs(g,'tx')]);
 g=run([['beginText'],['setFont','F',-10],['setCharSpacing',1],['moveText',100,700],show(G('ab'))]);
 ok('opGlyphs: a negative font size turns Tc round on both pens',xs(g)==='100,96'&&xs(g,'tx')==='100,96',[xs(g),xs(g,'tx')]);
 g=run([...at(100,-5),show(G('a')),['setTextMatrix',1,0,0,1,100,805],show(G('b')),['setTextMatrix',1,0,0,1,605,700],show(G('c')),['setTextMatrix',1,0,0,1,100,700],show(G('d'))]);
 ok('opGlyphs: a glyph below, above or right of the view is out, one inside is not',g.map(q=>q.out?1:0).join('')==='1110',g.map(q=>q.out));}
/* fix round 9, R2: Find's test for text under a black box */
{const box=(x0,x1,base,size=11)=>({q:[x0,base-10.5,x1,base-10.5,x0,base+3,x1,base+3],l:{ang:0,size,bx:x0,by:base}}),hit=b=>[[b.q],[b.l]];
 const exact=box(100,148,100),est=box(100,143,100),mk=redFromQuads([exact.q],[exact.l],[est.q],[est.l]),hollis=box(146,170,100);
 ok('a mark placed from the glyphs keeps Find\u2019s estimate and its line, and gives them back',redQuads({...mk,q:mk.fq})[0].every((v,i)=>near(v,est.q[i],0.01))&&redFindQ(mk).length===1&&near(redFindQ(mk)[0].ln[2],100,0.01)&&near(redFindQ(mk)[0].q[2],143,0.01),[mk,redFindQ(mk)]);
 ok('after Apply, Find leaves out the hit the mark was made from',redHides(redFindQ(mk),...hit(est)));
 ok('and still finds a neighbour whose estimate overlaps the mark\u2019s drawn box',redQuads(mk).some(q=>quadsHit(hollis.q,q))&&!redHides(redFindQ(mk),...hit(hollis)));
 const plain=redFromQuads([exact.q],[exact.l]);
 ok('a hit on the next line, 12 pt below at size 11, is not hidden; one on the same line is',redQuads(plain).some(q=>quadsHit(box(100,143,112).q,q))&&!redHides(redFindQ(plain),...hit(box(100,143,112)))&&redHides(redFindQ(plain),...hit(box(120,160,100))));
 const hand=redFromQuads([exact.q]);
 ok('a box without a line leaves the next line\u2019s word, 12 pt below at size 11, and hides one wholly under it (round 10)',redQuads(hand).some(q=>quadsHit(box(100,143,112).q,q))&&!redHides(redFindQ(hand),...hit(box(100,143,112)))&&redHides(redFindQ(hand),...hit(box(100,143,100))));
 ok('and takes a word it covers a third of both ways or the middle of, not one it only grazes (round 10)',redHides(redFindQ(hand),...hit(box(125,165,100)))&&redHides(redFindQ(hand),...hit(box(146,149,100)))&&!redHides(redFindQ(hand),...hit(box(147,170,100))));
 const moved={...mk,x:mk.x+30};
 ok('a moved mark ignores the kept estimate and its lines: it takes what the box covers, as the writer would (round 10)',redHides(redFindQ(moved),...hit(box(140,170,100)))&&!redHides(redFindQ(moved),...hit(box(160,190,112)))&&!redHides(redFindQ(moved),...hit(box(100,125,100))),redFindQ(moved));
 /* fix round 11, R3: without a line, a hit in right-to-left text is hidden only when a box holds its whole runs; others are measured with the writer's band */
 {const run={ux:100,w:60,uy:100,size:11,ang:0},area=(a,b)=>redFindQ(redFromQuads([box(a,b,100).q])),spans=[redSpan(run)],h=hit(box(100,130,100));
  ok('redSpan: the middle of the writer\u2019s band, end to end along the run',spans[0].every((v,i)=>near(v,[100,96.7,160,96.7][i],0.001)),spans);
  ok('a box without a line beside a drifted right-to-left estimate leaves the hit listed; the same box hides a left-to-right one (round 11)',!redHides(area(105,135),...h,spans)&&redHides(area(105,135),...h));
  ok('and hides the right-to-left hit when it holds the whole run, from end to end (round 11)',redHides(area(98,162),...h,spans)&&!redHides(area(98,150),...h,spans)&&!redHides(area(110,162),...h,spans)&&!redHides(area(98,162),...h,[...spans,redSpan({...run,uy:120})]));
  ok('a mark with a line hides a right-to-left hit as before',redHides(redFindQ(mk),...hit(est),spans));
  /* fix round 12, R2: a Mark text drag's box (lines, no fq or an) is judged like an area box for right-to-left hits */
  {const drag=(a,b)=>redFromQuads([box(a,b,100).q],[box(a,b,100).l]),d=redFindQ(drag(105,135)),an=redFindQ({...drag(105,135),an:{b:[100,100,160,100]}});
    ok('a Mark text drag\u2019s box carries own; a Find mark\u2019s (fq or an) doesn\u2019t (round 12)',d[0].own&&!an[0].own&&!redFindQ(mk)[0].own&&!!d[0].ln,[d,an]);
    ok('a drag\u2019s box over a drifted right-to-left estimate leaves the hit listed, and the same box hides a left-to-right one (round 12)',!redHides(d,...h,spans)&&redHides(d,...h));
    ok('the drag\u2019s box holding the whole run hides the right-to-left hit (round 12)',redHides(redFindQ(drag(98,162)),...h,spans));
    ok('an anchored mark\u2019s box over the same estimate hides it as before (round 12)',redHides(an,...h,spans));}
  const e=[[[20,90.5,40,90.5,20,102.7,40,102.7]],[{ang:0,size:10,bx:20,by:100}]],down=y=>[{q:[0,60,100,60,0,y,100,y],ln:null}];
  ok('a box without a line reaching a third into the estimate\u2019s height but less than a third into the writer\u2019s band leaves the word listed (round 11)',!redHides(down(94.8),...e)&&redHides(down(95.4),...e));
  const t=redBandQ([98,100,98,120,110,100,110,120],{ang:90,size:10,bx:100,by:100});
  ok('redBandQ: a turned line\u2019s band',t.every((v,i)=>near(v,[108.5,100,108.5,120,97.5,100,97.5,120][i],0.001)),t);}
 /* fix round 10, R2: two estimates that share an edge (one uAt value) overlap by the kept quads' rounding about half the time */
 {const lined=[],bad=[];let over=0;
  for(let i=0;i<200;i++){
    const e=130+i*0.0137,a=box(100.003,e,100),b=box(e,e+30.0041,100),drawn=box(100.503,e+1.3107,100),m=redFindQ(redFromQuads([drawn.q],[drawn.l],[a.q],[a.l]));/* the estimate kept relative to the glyphs' box */
    if(quadsHit(b.q,m[0].q)){over++;if(redHides(m,...hit(b))) bad.push(e);}
    if(!redHides(m,...hit(a))) lined.push(e);
  }
  ok('after Apply, Find still lists text that only touches the redacted text, whatever the kept quads\u2019 rounding (round 10)',over>0&&!bad.length&&!lined.length,[over,bad.slice(0,3),lined.slice(0,3)]);}}

// --- Form fields and stamps
{ok('field values default by kind',fv({kind:'check'})==='Off'&&fv({kind:'text'})===''&&fv({kind:'radio',value:'Choice2'})==='Choice2');
 const A=fAdapt({kind:'multi',w:200,h:60,font:'serif'});ok('field look for sizing',A.multi&&A.size===0&&A.font==='TiRo'&&A.h===60);
 const one=stampBox(4,0,false),two=stampBox(4,6,true);
 ok('stamp size from its text',one.h===34&&near(one.w,4*34*0.56+2*34*0.24,0.06)&&two.h===46&&near(two.w,Math.max(4*46*0.42,6*46*0.2)+2*46*0.24,0.06),[one,two]);
 const svg=stampSvg({text:'A&B',color:'#2E7D32',w:100,h:34});
 ok('stamp drawing fits its text to the box',svg.includes('textLength="83.68"')&&svg.includes('A&amp;B')&&!svg.includes('<text x="50" y="37.72"'),svg);
 ok('stamp second line',stampSvg({text:'OK',sub:'Ada, today',r2:3,color:'#000',w:120,h:46}).split('<text').length===3);}

// --- Fill & Sign helpers
{const s=sigSize({w:600,h:200},'sig'),i=sigSize({w:300,h:200},'init'),wide=sigSize({w:2000,h:100},'sig');
 ok('signature size on the page',near(s.w,120)&&near(s.h,40)&&near(i.w,42)&&near(i.h,28)&&near(wide.w,220)&&near(wide.h,11),[s,i,wide]);
 ok('field fonts',/Cousine/.test(ffam('/Cour'))&&/Tinos/.test(ffam('TiRo'))&&/Arimo/.test(ffam('Helv'))&&/Arimo/.test(ffam('')));
 ok('field values',sameVal('a','a')&&sameVal(null,'')&&!sameVal(['x'],'x')&&emptyVal('Off')&&emptyVal('')&&emptyVal([])&&!emptyVal('Yes'));}

// --- Dates and paper names
ok('PDF date with offset',pdfDate("D:20230115143000+01'00'").toISOString()==='2023-01-15T13:30:00.000Z');
ok('paper names',paperName(612,792)==='Letter'&&paperName(842,595)==='A4'&&paperName(500,500)===null);

// --- Page operations: reorder math and page copies
ok('move one page down',moveIdx(6,[0],3).join()==='1,2,0,3,4,5',moveIdx(6,[0],3));
ok('move a selection to the start',moveIdx(6,[1,3],0).join()==='1,3,0,2,4,5',moveIdx(6,[1,3],0));
ok('move the last pages first',moveIdx(6,[4,5],0).join()==='4,5,0,1,2,3');
ok('move a split selection into one block',moveIdx(6,[0,2],2).join()==='1,0,2,3,4,5',moveIdx(6,[0,2],2));
ok('move to the end',moveIdx(5,[2],5).join()==='0,1,3,4,2');
{const p={id:'P',src:'s',si:0,hid:[{q:[0,0,1,0,0,1,1,1],id:'img1'}],objs:[
   {id:'a',type:'patch',rects:[]},{id:'b',type:'text',patch:'a'},{id:'c',type:'patch'},
   {id:'d',type:'image',from:{p:'P',q:[0],id:'img1',asset:'x',patch:'c'}},{id:'e',type:'image',from:{p:'Q',q:[0],id:'img2',asset:'y'}},
   {id:'f',type:'note',ann:{by:'a',at:0,txt:'',re:[{id:'r1',by:'b',at:1,txt:'hi'}]}}]};
 const c=clonePage(p),o=id=>c.objs[p.objs.findIndex(x=>x.id===id)];
 ok('page copy has fresh ids',c.id!=='P'&&c.objs.every((x,i)=>x.id!==p.objs[i].id)&&new Set(c.objs.map(x=>x.id)).size===6,c);
 ok('edited text keeps its own cover',o('b').patch===o('a').id);
 ok('an image taken from the page follows the copy',o('d').from.p===c.id&&o('d').from.patch===o('c').id&&c.hid.length===1);
 ok('an image moved in from another page becomes a plain copy',!o('e').from);
 ok('replies get fresh ids',o('f').ann.re[0].id!=='r1'&&o('f').ann.re[0].txt==='hi');
 ok('the original is untouched',p.objs[1].patch==='a'&&p.objs[3].from.p==='P'&&p.objs[4].from.p==='Q'&&p.objs[5].ann.re[0].id==='r1');}

// --- v1.4.0: what the standard fonts write, one "?" per cluster (stdText, unsavable)
{const FAM='\u{1F468}\u200D\u{1F469}\u200D\u{1F467}',r=stdText('A'+FAM+' \u0141\u{1F1E9}\u{1F1EA} 1\uFE0F\u20E3 \u{1F44D}\u{1F3FD}');
 ok('stdText: one "?" per cluster, and the count is the clusters',r.text==='A? ?? ? ?'&&r.n===5,r);
 ok('stdText: a decomposed é saves as é; ©, ™ and ® with a variation selector save as themselves',stdText('e\u0301').text==='\u00E9'&&stdText('e\u0301').n===0&&stdText('\u00A9\uFE0F\u2122\uFE0F\u00AE\uFE0F').text==='\u00A9\u2122\u00AE'&&stdText('\u00A9\uFE0F').n===0);
 ok('stdText: a lone variation selector writes nothing and is not counted; a keycap is one "?"',JSON.stringify(stdText('\uFE0F'))==='{"text":"","n":0}'&&JSON.stringify(stdText('1\uFE0F\u20E3'))==='{"text":"?","n":1}');
 ok('stdText: a base emoji next to its skin-tone form is two "?"',JSON.stringify(stdText('\u{1F44D}\u{1F44D}\u{1F3FD}'))==='{"text":"??","n":2}');
 ok('stdText: tabs become spaces; ASCII and WinAnsi text pass unchanged with n=0',stdText('a\tb').text==='a b'&&stdText('caf\u00E9 \u20AC\u2014 \u201Cq\u201D \u2026').text==='caf\u00E9 \u20AC\u2014 \u201Cq\u201D \u2026'&&stdText('caf\u00E9 \u20AC\u2014').n===0&&stdText('plain text').n===0);
 ok('stdText: the font\'s own test is a safety net, per cluster',stdText('a\u00E9b',g=>g!=='\u00E9').text==='a?b'&&stdText('a\u00E9b',g=>g!=='\u00E9').n===1);
 ok('unsavable: one entry for a family, none for WinAnsi text or ©️, each cluster once',unsavable('x'+FAM+'y').length===1&&unsavable('x'+FAM+'y')[0]===FAM&&unsavable('caf\u00E9 \u20AC\u2014').length===0&&unsavable('\u00A9\uFE0F').length===0&&unsavable('\u0141\u0141\u{1F600}').length===2);
 ok('stdText: an invisible joiner or selector after a letter drops and the letter stays; a cluster of only those writes nothing',stdText('x\u200Dy').text==='xy'&&stdText('x\u200Dy').n===0&&stdText('f\u200Cl').text==='fl'&&stdText('a\uFE00').text==='a'&&stdText('a\u034F\u{E0100}\u{E0061}').text==='a'&&JSON.stringify(stdText('\u200C'))==='{"text":"","n":0}'&&stdText('\u{1F468}\u200D\u{1F469}\u200D\u{1F467}').text==='?'&&stdText('\u00A9\uFE0F').text==='\u00A9');
 ok('unsavable: a letter with an invisible joiner is savable',unsavable('x\u200Dy').length===0&&unsavable('f\u200Cl').length===0&&unsavable('a\uFE00').length===0);
 ok('unsavable agrees with stdText',['A'+FAM+' \u0141','e\u0301 \u{1F600}','1\uFE0F\u20E3 x'].every(t=>stdText(t).n===[...graphemes(t)].filter(g=>unsavable(g).length).length));}

// --- v1.4.1: what becomes a picture (picUnits, picturesOf, picText, mirrorRtl)
{const FAM='\u{1F468}\u200D\u{1F469}\u200D\u{1F467}',FLAG='\u{1F1E9}\u{1F1EA}',KEY='1\uFE0F\u20E3',J=a=>JSON.stringify(a),U=(s,has)=>picUnits(s,has),K=(s,has)=>U(s,has).map(u=>u.k[0]+':'+u.s).join('|');
 const std=g=>stdCluster(g)!==null,twin=g=>std(g)||'\u0141\u0151'.includes(g);
 ok('picUnits: an emoji, the family, a flag and a keycap are one picture each, repeats equal',K('a\u{1F600}b')==='t:a|p:\u{1F600}|t:b'&&J(U(FAM).map(u=>[u.k,u.s]))===J([['pic',FAM]])&&J(U(FLAG).map(u=>[u.k,u.s]))===J([['pic',FLAG]])&&J(U(KEY).map(u=>[u.k,u.s]))===J([['pic',KEY]])&&K('\u{1F600}\u{1F600}')==='p:\u{1F600}|p:\u{1F600}');
 ok('picUnits: Chinese and Japanese are one picture per cluster',K('\u4E2D\u6587')==='p:\u4E2D|p:\u6587'&&K('x\u3042\u30A2y')==='t:x|p:\u3042|p:\u30A2|t:y');
 ok('picUnits: \u0141 and \u0151 are pictures for a standard-font object and text when has() says a twin holds them',K('a\u0141\u0151')==='t:a|p:\u0141|p:\u0151'&&K('a\u0141\u0151',twin)==='t:a\u0141\u0151');
 ok('picUnits: a Devanagari conjunct word and a Thai word are one unit each',J(U('\u0915\u094D\u0937\u093F').map(u=>[u.k,u.s,u.rtl]))===J([['pic','\u0915\u094D\u0937\u093F',false]])&&K('x \u0E2A\u0E27\u0E31\u0E2A\u0E14\u0E35 y')==='t:x |p:\u0E2A\u0E27\u0E31\u0E2A\u0E14\u0E35|t: y'&&K('\u0915\u0916\u0964\u0916')==='p:\u0915\u0916\u0964\u0916');
 ok('picUnits: two shaping words apart are two units; two scripts side by side too',K('\u0915\u0916 \u0917')==='p:\u0915\u0916|t: |p:\u0917'&&K('\u0915\u0916\u0E01\u0E02')==='p:\u0915\u0916|p:\u0E01\u0E02');
 ok('picShaped: CJK punctuation, U+202F, U+02BC and combining accents are not shaped, letters of shaping scripts are',['\u3002','\u3001','\u300A','\u202F','\u02BC','\u0301','\u0308'].every(c=>!picShaped(c))&&!picShaped('e\u0301')&&picShaped('\u0915')&&picShaped('\u0E01')&&picShaped('\u0915\u0301')&&picShaped('\u0964')===false);
 const all0=g=>true;
 ok('picUnits: Han text with CJK punctuation and a decomposed accent stay text when the font has them',K('\u4F60\u597D\u3002',all0)==='t:\u4F60\u597D\u3002'&&K('e\u0301',all0)==='t:e\u0301'&&K('a\u02BCb',all0)==='t:a\u02BCb');
 ok('picUnits: a danda after a Devanagari letter still joins its unit',K('\u0915\u0964',all0)==='p:\u0915\u0964'&&K('\u0915\u0916\u0964\u0916',all0)==='p:\u0915\u0916\u0964\u0916');
 {ok('picUnits: a GFAST string with U+02BC gives the same runs through planRuns and txRuns',GFAST.test('a\u02BCb')&&planRuns('a\u02BCb',all0,null,null).map(r=>r.s).join()===txRuns('a\u02BCb',1,null,null,()=>0).map(r=>r.s).join());}
 const AR='\u0645\u0631\u062D\u0628\u0627',HE='\u05E9\u05DC\u05D5\u05DD',AR2='\u0639\u0627\u0644\u0645';
 ok('picUnits: an Arabic word and lam-alef are one right-to-left unit each',J(U(AR).map(u=>[u.k,u.s,u.rtl]))===J([['pic',AR,true]])&&J(U('\u0644\u0627').map(u=>[u.k,u.s,u.rtl]))===J([['pic','\u0644\u0627',true]]));
 ok('picUnits: digits after the Arabic go inside the stretch, digits before it stay outside',K(AR+' 123')==='p:'+AR+' 123'&&K('123 '+AR)==='t:123 |p:'+AR);
 ok('picUnits: Latin between two right-to-left words is inside the stretch, the Latin around it is not',K('abc '+AR+' def '+HE+' ghi')==='t:abc |p:'+AR+' def '+HE+'|t: ghi');
 ok('picUnits: a percent sign and brackets after Hebrew stay inside; an opening bracket before it stays outside',K(HE+' 50%')==='p:'+HE+' 50%'&&K(AR+' 50%')==='p:'+AR+' 50%'&&K(HE+' (123)')==='p:'+HE+' (123)'&&K('abc ('+HE+') def')==='t:abc (|p:'+HE+')|t: def');
 ok('picUnits: the stretch ends at the last right-to-left letter when a Latin word follows',K(HE+' abc 123')==='p:'+HE+'|t: abc 123');
 ok('picUnits: trailing punctuation stays inside, trailing whitespace outside',K(AR+' 5.')==='p:'+AR+' 5.'&&K(AR+'!')==='p:'+AR+'!'&&K(AR+'  ')==='p:'+AR+'|t:  ');
 ok('picUnits: a line with an RLM is one stretch from it (or from the first letter) to the end',K('abc\u200Fdef')==='t:abc|p:\u200Fdef'&&K('ab '+AR+'\u200F cd')==='t:ab |p:'+AR+'\u200F cd'&&K('x\u202Bya')==='t:x|p:\u202Bya');
 ok('picUnits: a thin space inside an Arabic phrase is part of its unit',K(AR+'\u2009'+AR2)==='p:'+AR+'\u2009'+AR2);
 ok('picUnits: an Arabic tatweel at the end of a word stays in its stretch (it is strong AL, though Common to the script test)',K('مرحبـ')==='p:مرحبـ');
 ok('picUnits: a ZWNJ inside a Persian word is kept in s and d',J(U('\u0645\u06CC\u200C\u062E\u0648\u0627\u0647\u0645').map(u=>[u.k,u.s,u.d]))===J([['pic','\u0645\u06CC\u200C\u062E\u0648\u0627\u0647\u0645','\u0645\u06CC\u200C\u062E\u0648\u0627\u0647\u0645']]));
 ok('picUnits: a narrow no-break space outside a stretch is a gap, joined with its neighbours',J(U('a\u202Fb').map(u=>[u.k,u.s]))===J([['text','a'],['gap','\u202F'],['text','b']])&&K('a\u2009\u2009b')==='t:a|g:\u2009\u2009|t:b'&&K('a\u00A0b')==='t:a\u00A0b');
 ok('picUnits: ZWSP, LRM, BOM and a word joiner outside a stretch are dropped',K('a\u200Bb\u200Ec\uFEFFd\u2060e')==='t:abcde'&&K('x\u2028\u2029y')==='t:xy');
 ok('picUnits: an LRM inside a stretch stays in what is drawn',J(U(AR+'\u200E 1 '+HE).map(u=>[u.k,u.d]))===J([['pic',AR+'\u200E 1 '+HE]]));
 ok('picUnits: C0 and C1 controls such as U+0001 and U+0085 are dropped',K('a\u0001b\u0085c')==='t:abc');
 ok('picUnits: a string of only invisibles or controls writes nothing',U('\u200B\u200E\uFEFF\u0001').length===0&&U('').length===0&&U('\uFE0F').length===0&&U('\u200F').length===0);
 ok('picUnits: a tab and a newline stay in a text unit as stdText has them',K('a\tb')==='t:a\tb'&&K('a\nb')==='t:a\nb'&&K('a\tb\u{1F600}')==='t:a\tb|p:\u{1F600}'&&stdText('a\tb').text==='a b');
 ok('picUnits: a tab inside a stretch is a space in what is drawn',J(U(AR+'\t'+AR2).map(u=>u.d))===J([AR+' '+AR2]));
 const WIN=['Hello, world.','caf\u00E9 \u2013 \u201Cx\u201D \u20AC','x\u200Dy','e\u0301 decomposed','\u00A9\uFE0F \u2122\uFE0F','tab\there','\u00C4\u00D6\u00DC \u00DF','   '];
 ok('picUnits: WinAnsi samples are exactly one text unit equal to the input',WIN.every(s=>{const u=U(s);return u.length===1&&u[0].k==='text'&&u[0].s===s&&u[0].d===s&&u[0].rtl===false;}),WIN.map(s=>U(s)));
 const GF=['\u201Chi\u201D \u2013 5\u20AC\u2122 \tq\u2026','a\u2018b\u2019','x\u2014y','\u2022 item \u2020'],all=g=>true;
 ok('picUnits: GFAST samples with a has that holds every cluster are one text unit',GF.every(s=>{const u=U(s,all);return u.length===1&&u[0].k==='text'&&u[0].s===s;}));
 ok('picUnits: has() decides each cluster of a mixed line, and the units keep the text in order',K('ab\u4E2Dcd\u{1F600}e',g=>g>='a'&&g<='z')==='t:ab|p:\u4E2D|t:cd|p:\u{1F600}|t:e'&&U('ab\u4E2Dcd\u{1F600}e',g=>g>='a'&&g<='z').map(u=>u.s).join('')==='ab\u4E2Dcd\u{1F600}e');
 ok('picUnits: a shaping or right-to-left cluster is a picture whatever has() holds',K('a'+AR,all)==='t:a|p:'+AR&&K('\u0915\u0916',all)==='p:\u0915\u0916');
 ok('picturesOf: the distinct pictures in order, a family once, an Arabic word as one',J(picturesOf('x'+FAM+' \u0141 '+FAM+'\n'+AR+' '+AR))===J([FAM,'\u0141',AR+' '+AR])&&picturesOf('caf\u00E9 \u20AC').length===0&&J(picturesOf('\u0141\u4E2D',twin))===J(['\u4E2D']));
 ok('picText: a heart with its selector is the heart, a keycap is its digit and U+20E3',picText('\u2764\uFE0F')==='\u2764'&&picText(KEY)==='1\u20E3');
 ok('picText: a decomposed \u00E9 is composed; a trailing ZWJ or ZWNJ is dropped, a family kept whole',picText('e\u0301')==='\u00E9'&&picText('\u0645\u200C')==='\u0645'&&picText('\u{1F600}\u200D')==='\u{1F600}'&&picText(FAM)===FAM);
 ok('picText: NBSP and thin spaces become U+0020 and the text never starts with whitespace',picText('a\u00A0b\u2009c')==='a b c'&&picText(' \u2009\u00A0x')==='x'&&picText('\u{1F44D}\u{1F3FD}')==='\u{1F44D}\u{1F3FD}'&&picText('\u200Ex\u200F')==='x'&&picText('\u{E0067}\u{1F3F4}')==='\u{1F3F4}');
 const pers=[...'\u0645\u06CC\u200C\u062E\u0648\u0627\u0647\u0645'];ok('picBase: a joiner inside a text stays (the per-cluster texts of a Persian word keep U+200C); picTail drops one only at the end',pers.map(picBase).join('').includes('\u200C')&&picTail('a\u200Cb')==='a\u200Cb'&&picTail('\u0645\u200C\u200D')==='\u0645'&&picText('\u0645\u200C')==='\u0645'&&picBase(' \u00A0')==='  ');
 ok('mirrorRtl: the brackets swap, letters, digits and the hyphen stay',mirrorRtl('()[]{}<>\u00AB\u00BB\u2039\u203A')===')(][}{><\u00BB\u00AB\u203A\u2039'&&mirrorRtl('a1-\u05D0')==='a1-\u05D0'&&mirrorRtl('(x)')===')x('&&mirrorRtl('\u{1F600}(')==='\u{1F600})');}

// --- v1.4.1: picture glyph pools (src/glyphs.js)
{const J=a=>JSON.stringify(a),A=s=>/^[\x00-\x7f]*$/.test(s);
 {const st=picState(),all=[];for(let i=0;i<254;i++) all.push(...picCodes(st,1).codes);
  ok('picCodes: 254 codes per pool, 1-31 and 33-255, never 0 or 32',all.length===254&&all[0]===1&&all[30]===31&&all[31]===33&&all[253]===255&&!all.includes(0)&&!all.includes(32)&&new Set(all).size===254&&st.pool===0,all.length);
  const r=picCodes(st,1);ok('picCodes: the 255th glyph opens pool 1 with code 1',r.pool===1&&r.codes[0]===1&&st.pool===1);}
 {const st=picState();picCodes(st,252);const r=picCodes(st,2);ok('picCodes: a 2-code request fits at the end of a pool',r.pool===0&&r.codes.length===2&&r.codes[1]===255,r);
  const r2=picCodes(st,2);ok('picCodes: the next request opens a pool',r2.pool===1&&r2.codes.join()==='1,2',r2);
  const st2=picState();picCodes(st2,253);const r3=picCodes(st2,2);ok('picCodes: a 2-code request that does not fit keeps both codes together in the next pool',r3.pool===1&&r3.codes.join()==='1,2'&&st2.used===2,r3);
  ok('picCodes: a request over 254 or under 1 gives null',picCodes(picState(),255)===null&&picCodes(picState(),0)===null&&picCodes(picState(),254).codes.length===254);}
 ok('picU16: a character, an emoji and an empty string',picU16('x')==='0078'&&picU16('\u{1F600}')==='D83DDE00'&&picU16('')==='');
 {const FAM='\u{1F468}\u200D\u{1F469}\u200D\u{1F467}',cm=cmapText1([[2,'\u{1F600}'],[1,'x'],[3,FAM],[4,'\u0644\u0627'],[5,'\u0915\u094D\u0937\u093F'],[6,'']]);
  ok('cmapText1: the 1-byte codespace, x to 0078 and an emoji to its surrogates',cm.includes('<00> <FF>')&&cm.includes('<01> <0078>')&&cm.includes('<02> <D83DDE00>')&&!cm.includes('<0000>'),cm);
  ok('cmapText1: the family sequence, lam-alef and a conjunct are mapped whole; an empty text is left out',cm.includes('<03> <D83DDC68200DD83DDC69200DD83DDC67>')&&cm.includes('<04> <06440627>')&&cm.includes('<05> <0915094D0937093F>')&&!cm.includes('<06>')&&cm.includes('5 beginbfchar'),cm);
  ok('cmapText1: ASCII only, a block of at most 100 entries',A(cm)&&(()=>{const E=[];for(let i=1;i<=250;i++) E.push([i,'a']);const c=cmapText1(E);return (c.match(/beginbfchar/g)||[]).length===3&&c.includes('100 beginbfchar')&&c.includes('50 beginbfchar')&&!c.includes('101 beginbfchar');})());}
 {const d1=charProcText('d1',720.5,[10.2,-200,700,800.4],'Im3'),d0=charProcText('d0',1000,[0,-200,1000,800],'Im4'),tl=charProcText('tail',2);
  ok('charProcText: d1 holds one mask Do and no color operator, with a box that encloses the image',/^720\.5 0 10 -200 700 801 d1\n/.test(d1)&&(d1.match(/ Do /g)||[]).length===1&&!/\s(rg|RG|g|G|k|K|cs|CS|sc|scn|SC|SCN)\s/.test(d1),d1);
  ok('charProcText: d0 draws the color image, a tail is "2 0 d0" and draws nothing',/^1000 0 d0\n/.test(d0)&&d0.includes('/Im4 Do')&&tl==='2 0 d0\n'&&!tl.includes('Do'),[d0,tl]);}
 {const m=maskDict(9,4);ok('maskDict: an image mask of one bit, no Decode, no ColorSpace',m.ImageMask===true&&m.BitsPerComponent===1&&m.Width===9&&m.Height===4&&!('Decode' in m)&&!('ColorSpace' in m)&&m.Subtype==='Image',m);}
 {const w=9,h=2,al=new Uint8Array(w*h).fill(255);al[0]=0;al[8]=0;al[w+3]=0;const p=packMask(al,w,h);
  ok('packMask: pixels without ink (alpha under 128) set their bit, ink clears it, rows pad to whole bytes',p.length===4&&p[0]===0x80&&p[1]===0x80&&p[2]===0x10&&p[3]===0x00,[...p]);
  ok('packMask: all ink gives zero bytes, no ink sets the pixel bits only (padding stays 0)',packMask(new Uint8Array(9*2).fill(255),9,2).every(v=>v===0)&&J([...packMask(new Uint8Array(9).fill(0),9,1)])===J([0xff,0x80]));
  ok('packMask: the threshold is alpha 128',packMask(Uint8Array.of(127,128),2,1)[0]===0x80&&packMask(Uint8Array.of(127,128),2,1,129)[0]===0xc0);}
 {const mk=(n,fn)=>{const a=new Uint8ClampedArray(n*4);for(let i=0;i<n;i++){const v=fn(i);a.set(v,i*4);}return a;};
  /* a plain glyph: black pass black, white pass white */
  ok('colorOf: every pixel follows the fill is plain',colorOf(mk(100,()=>[0,0,0,255]),mk(100,()=>[255,255,255,255]))===false&&colorShare(mk(100,()=>[0,0,0,255]),mk(100,()=>[255,255,255,255]))===0);
  ok('colorOf: identical passes are color',colorOf(mk(100,()=>[200,30,30,255]),mk(100,()=>[200,30,30,255]))===true);
  const mix=pc=>colorOf(mk(100,i=>i<pc?[200,30,30,255]:[0,0,0,255]),mk(100,i=>i<pc?[200,30,30,255]:[255,255,255,255]));
  ok('colorOf: 5% and 10% of the pixels in color are plain, 15% is color',mix(5)===false&&mix(10)===false&&mix(15)===true);
  ok('colorOf: a pixel whose passes differ by 48 kept its color, one that differs by 49 did not',colorOf(mk(10,()=>[100,100,100,255]),mk(10,()=>[148,100,100,255]))===true&&colorOf(mk(10,()=>[100,100,100,255]),mk(10,()=>[149,100,100,255]))===false);
  {const bw=mk(100,i=>i%10<5?[200,30,30,255]:[0,0,0,255]),ww=mk(100,i=>i%10<5?[200,30,30,255]:[255,255,255,255]);ok('colorOf: a column range is judged on its own (10 wide, 10 high: the left 5 columns are color, the right 5 plain)',colorOf(bw,ww,10,0,10)===true&&colorOf(bw,ww,10,0,5)===true&&colorOf(bw,ww,10,5,10)===false&&colorShare(bw,ww,10,5,10)===0);}
  ok('colorOf: a dark emoji pixel (dark in both passes) still keeps its color; pixels under alpha 128 are not counted',colorOf(mk(10,()=>[10,10,10,255]),mk(10,()=>[20,20,20,255]))===true&&colorOf(mk(10,i=>i<9?[0,0,0,50]:[5,5,5,255]),mk(10,i=>i<9?[255,255,255,50]:[5,5,5,255]))===true&&colorOf(new Uint8ClampedArray(8),new Uint8ClampedArray(8))===false);}
 {const g=[{code:3,w:700,box:[10,-100,690,800]},{code:1,w:1000,box:[-20,-250,1010,900]},{code:2,w:2},{code:7,w:500,box:[0,0,500,700]}],d=type3Desc(g);
  ok('type3Desc: FirstChar, LastChar and Widths with 0 for the codes not used',d.FirstChar===1&&d.LastChar===7&&d.Widths.length===7&&J(d.Widths)===J([1000,2,700,0,0,0,500]),d);
  ok('type3Desc: the FontBBox holds every glyph box (a tail has none), the FontMatrix is a thousandth',J(d.FontBBox)===J([-20,-250,1010,900])&&J(d.FontMatrix)===J([0.001,0,0,0.001,0,0]),d);
  ok('type3Desc: Differences name the used codes in runs',J(d.Differences)===J([1,'g1','g2','g3',7,'g7']),d.Differences);
  ok('type3Desc: a font of tails only still has a box',type3Desc([{code:1,w:2}]).FontBBox.length===4);}
 {const px=(w,h,p)=>Math.ceil(w*p)*Math.ceil(h*p);
  ok('ppemFor: 3 pixels per point, at least 256, a bucket of 256, 384, 512, 768, 1024',ppemFor(1,1.5,12)===256&&ppemFor(1,1.5,100)===384&&ppemFor(1,1.5,150)===512&&ppemFor(1,1.5,60)===256&&ppemBucket(70)===256&&ppemBucket(86)===384&&ppemBucket(171)===768&&ppemBucket(300)===1024&&ppemBucket(500)===1536);
  ok('ppemFor: the size is raised for 150 pt (over 256)',ppemFor(1,1.5,150)>ppemFor(1,1.5,12));
  let ok1=true;for(const [w,h,s] of [[1,1.5,12],[10,1.5,12],[50,1.5,40],[100,1.5,12],[200,1.5,12],[30,1.5,150],[5,5,300],[60,1.5,500]]){const p=ppemFor(w,h,s);if(p===null) continue;if(px(w,h,p)>4e6||Math.ceil(w*p)>16384||Math.ceil(h*p)>16384||p<64) ok1=false;}
  ok('ppemFor: width times height stays within 4,000,000 pixels and each side within 16,384',ok1);
  ok('ppemFor: null under 64 pixels per em (a 600 em stretch), a size for 200 em',ppemFor(600,1.5,12)===null&&ppemFor(200,1.5,12)>=64&&ppemFor(200,1.5,12)<256,ppemFor(200,1.5,12));
  ok('ppemFor: a 100 em line is drawn under the caps',(()=>{const p=ppemFor(100,1.5,12);return p>=64&&px(100,1.5,p)<=4e6;})());}
 {const S=s=>markSplit(s),cp=(...a)=>String.fromCodePoint(...a);
  const ks=S('\u0915\u094D\u0937\u093F');ok('markSplit: a Devanagari conjunct is split at its first mark (the virama)',ks.k==='split'&&ks.t==='\u0915'&&ks.tail==='\u094D\u0937\u093F',ks);
  const th=S('\u0E2A\u0E27\u0E31\u0E2A\u0E14\u0E35');ok('markSplit: a Thai word splits at the first nonspacing vowel sign',th.k==='split'&&th.t==='\u0E2A\u0E27'&&th.tail==='\u0E31\u0E2A\u0E14\u0E35',th);
  const ar=S('\u064E\u0645\u0631');ok('markSplit: a vowelled Arabic visual string that starts with a mark is mark-led and stays one glyph',ar.k==='led'&&ar.t==='\u064E\u0645\u0631'&&ar.tail===undefined,ar);
  ok('markSplit: plain text and an emoji are one glyph',J(S('abc'))===J({k:'one',t:'abc'})&&S('\u{1F600}').k==='one'&&S('\u2764').k==='one'&&S('').k==='one');
  const zw=S('\u06A9\u200D\u064E\u0645');ok('markSplit: a first part ending in a format character gives it to the tail',zw.k==='split'&&zw.t==='\u06A9'&&zw.tail==='\u200D\u064E\u0645',zw);
  ok('markSplit: a spacing combining mark (Mc) is not a mark for PDF.js, so \u093F alone does not split',S('\u0915\u093F').k==='one');
  ok('markSplit: astral nonspacing marks split too',S(cp(0x1E900)+cp(0x1E944)).k==='split');
  ok('markSplit: the parts together are the text',[...['\u0915\u094D\u0937\u093F','\u0E2A\u0E27\u0E31\u0E2A\u0E14\u0E35','\u06A9\u200D\u064E\u0645']].every(t=>{const r=S(t);return (r.t+(r.tail||''))===t;}));}
 {const words=[];for(let i=0;i<40;i++) words.push('w'+i);const toks=[];words.forEach((w,i)=>{toks.push(...[...w]);toks.push(i%7===3?'  ':i%11===5?'\u00A0':' ');});/* about 150 units, double spaces and an NBSP */
  const tot=toks.join('').length,sl=slices(toks);
  ok('slices: a long stretch is cut into pieces of at most 63 units that start without whitespace',tot>=130&&sl&&sl.length>=3&&sl.every(s=>s.t.length<=63&&!/^\s/.test(s.t)&&s.t.length>0),sl&&sl.map(s=>s.t));
  ok('slices: the cuts fall at spaces (a piece ends in whitespace) and the pieces cover the clusters in order',sl.slice(0,-1).every(s=>/\s$/.test(toks[s.b-1]))&&sl[0].a===0&&sl.at(-1).b===toks.length&&sl.every((s,i)=>i===0||s.a===sl[i-1].b),sl.map(s=>[s.a,s.b]));
  ok('slices: the text of the pieces together is the text without the leading whitespace of each',sl.map(s=>s.t).join('').replace(/\s/g,'')===toks.join('').replace(/\s/g,''));
  const one=slices(['a','b',' ','c']);ok('slices: a short unit is one piece',one.length===1&&one[0].t==='ab c');
  const w70=[];for(let i=0;i<70;i++) w70.push('x');const sw=slices(w70);ok('slices: one word over 63 units is cut between clusters',sw.length===2&&sw[0].t.length===63&&sw[1].t.length===7&&sw[0].b===63);
  ok('slices: one cluster over 63 units gives null',slices(['a','x'.repeat(64)])===null);
  const wsOnly=slices(['a'.repeat(63),' ',' ','b'.repeat(63)]);ok('slices: a whitespace-only piece joins its neighbour (its text is cut back to 63 units)',wsOnly.length===2&&wsOnly[0].b===3&&wsOnly[0].t==='a'.repeat(63)&&wsOnly[1].t==='b'.repeat(63),wsOnly);}
}

// --- v1.4.1: runs of a mixed line (planRuns, hasFor)
{const I={map:new Map([['\u0416',{w:0.7,c:1,f:'\u0416'}]]),two:false},T={t:{map:new Map([[0x141,5]]),adv:{5:600},upm:1000}},K=r=>r.map(x=>x.k[0]+':'+x.s).join('|');
 const has=hasFor(I,T),AR='\u0645\u0631\u062D\u0628\u0627';
 ok('planRuns: a line of WinAnsi text is std runs whose text joins to stdText\'s',(()=>{const r=planRuns('caf\u00E9 \u201Cx\u201D \u20AC',hasFor(null,null),null,null);return r.length===1&&r[0].k==='std'&&r.map(x=>x.s).join('')===stdText('caf\u00E9 \u201Cx\u201D \u20AC').text;})());
 ok('planRuns: runs by kind, own and twin from the fonts, a picture for what none holds',K(planRuns('a\u0416\u0141\u{1F600} b',has,I,T))==='s:a|o:\u0416|t:\u0141|p:\u{1F600}|s: b'&&planRuns('a\u0416\u0141',has,I,T).filter(r=>r.k!=='std').map(r=>r.w).join()==='0.7,0.6');
 ok('planRuns: a standard-font object makes \u0141 a picture, an Arabic word one right-to-left picture',K(planRuns('\u0141',hasFor(null,null),null,null))==='p:\u0141'&&(r=>r.length===1&&r[0].k==='pic'&&r[0].rtl===true)(planRuns(AR,hasFor(null,null),null,null)));
 ok('planRuns: a gap run for a thin space, nothing for a zero-width space or an empty line',K(planRuns('a\u2009b\u200Bc',hasFor(null,null),null,null))==='s:a|g:\u2009|s:bc'&&planRuns('',has,I,T).length===0&&planRuns('\u200B',has,I,T).length===0);
 ok('hasFor: with no PDF font or twin the standard fonts only',hasFor(null,null)('a')===true&&hasFor(null,null)('\u0141')===false&&has('\u0416')===true&&has('\u0141')===true&&has('\u{1F600}')===false);}
// --- v1.4.1: redacting picture fonts (rpSets, rpUni, rpImgs, rpWx)
{const S=rpSets([{f:'F1',c:5,k:'drop'},{f:'F1',c:6,k:'drop'},{f:'F1',c:6,k:'keep'},{f:'F1',c:9,k:'keep'},{f:'F2',c:3,k:'keep'},{f:'F3',c:2,k:'drop'},{f:'F3',c:1,k:'drop'},{f:'F3',c:1,k:'skip'}]);
 ok('rpSets: the codes a mark dropped and the page keeps nowhere else, per font, ascending; a font with none is absent',JSON.stringify([...S])==='[["F1",[5]],["F3",[1,2]]]'&&rpSets([]).size===0,JSON.stringify([...S]));
 ok('rpSets: a code kept by another font name does not save the dropped one',JSON.stringify([...rpSets([{f:'A',c:4,k:'drop'},{f:'B',c:4,k:'keep'}])])==='[["A",[4]]]','');
 ok('rpUni: a ToUnicode map without the cleared codes, the others intact (an emoji pair included)',JSON.stringify(rpUni(new Map([[1,'a'],[2,'\u{1F600}'],[3,'bc']]),[2]))==='[[1,"a"],[3,"bc"]]'&&rpUni(new Map(),[1]).length===0,'');
 ok('rpImgs and rpWx: the image a glyph procedure draws, and its advance from d0 or d1',JSON.stringify(rpImgs('620 0 -4 -200 650 800 d1\nq 654 0 0 1000 -4 -200 cm /Im7 Do Q\n'))==='["Im7"]'&&rpImgs('600 0 d0\n').length===0&&rpWx('620 0 -4 -200 650 800 d1\nq')===620&&rpWx('1000 0 d0\n')===1000&&rpWx('garbage')===0&&rpWx('12.5 0 d0')===12.5,'');
{const a={s:'\x01'},b={s:'\x02'},n={n:-50},c={s:'\x03'},d={s:'\x04'},M=rpPairs([a,b,n,c,d],new Set([2,4]));
 ok('rpPairs: a tail pairs with the code before it (TJ numbers skipped), both ways; a code without a tail has no partner',M.get(a)===b&&M.get(b)===a&&M.get(c)===d&&M.get(d)===c&&M.size===4&&rpPairs([b,a],new Set([2])).size===0&&rpPairs([a,b,d],new Set([2,4])).size===2,'');}
}

// --- Writer math: number format, colors, frames, EXIF orientation, SVG paths, zip, page ranges
const BS=String.fromCharCode(92);
ok('urlAscii: a plain address stays, parentheses stay, a backslash and non-ASCII are made ASCII',urlAscii('https://example.com/a?b=1')==='https://example.com/a?b=1'&&urlAscii('https://example.com/a(b'+BS+'c/ü?q=ä')==='https://example.com/a(b/c/%C3%BC?q=%C3%A4'&&urlAscii('https://bücher.example/x')==='https://xn--bcher-kva.example/x'&&urlAscii('not a url ü('+BS)==='not a url %C3%BC('+BS&&/^[ -~]*$/.test(urlAscii('https://example.com/ü?q=ä'))&&urlAscii('not a url \ud800 x')==='not a url %EF%BF%BD x'&&urlAscii('mailto:a@b.c')==='mailto:a@b.c');
ok('number format',nf(1/3)==='0.3333'&&nf(-0.00001)==='0'&&nf(2)==='2'&&nf(NaN)==='0');
ok('colors',rgbOf('#f00').join()==='1,0,0'&&rgbOf('rgb(0, 51, 255)').map(v=>v.toFixed(2)).join()==='0.00,0.20,1.00'&&rgbOf('transparent')===null&&rgbOf('rgba(1,2,3,0)')===null);
{const ap=(M,x,y)=>[M[0]*x+M[2]*y+M[4],M[1]*x+M[3]*y+M[5]].map(v=>Math.round(v*1000)/1000);
 ok('box frame, upright',ap(boxCM({x:10,y:20,w:100,h:50},[0,0,612,792]),0,0).join()==='10,772'&&ap(boxCM({x:10,y:20,w:100,h:50},[0,0,612,792]),100,50).join()==='110,722');
 const B={x:100,y:420,w:200,h:100,rot:90},M=boxCM(B,[0,0,612,792]);
 ok('box frame, turned 90° about its center',ap(M,100,50).join()==='200,322'&&ap(M,0,0).join()==='250,422',[ap(M,100,50),ap(M,0,0)]);
 ok('EXIF orientation: the stored top-left corner lands where it should',ap(ORIENT[1],0,1).join()==='0,0'&&ap(ORIENT[6],0,1).join()==='1,0'&&ap(ORIENT[8],0,1).join()==='0,1'&&ap(ORIENT[3],0,1).join()==='1,1'&&ap(ORIENT[5],0,1).join()==='0,0');}
ok('SVG path to PDF',svgPathOps('M5 12.5l4.5 4.5L19 7.5',2,1,1)==='11 26 m\n20 35 l\n39 16 l\n',svgPathOps('M5 12.5l4.5 4.5L19 7.5',2,1,1));
ok('SVG path: H, V, close',svgPathOps('M1 1H5v2h-4z')==='1 1 m\n5 1 l\n5 3 l\n1 3 l\nh\n');
ok('CRC-32 check value',crc32(new TextEncoder().encode('123456789'))===0xCBF43926);
ok('page range labels',rangeLabel([0,1,2,4])==='1-3, 5'&&rangeLabel([3])==='4'&&rangeLabel([5,4])==='5-6');
{const R=l=>JSON.stringify(pageLabelRuns(l));
 ok('page labels: plain numbers write none',R(['1','2','3'])==='[]');
 ok('page labels: roman then decimal restarts',R(['i','ii','1','2','3'])==='[{"at":0,"S":"r","P":""},{"at":2,"S":"D","P":""}]',R(['i','ii','1','2','3']));
 ok('page labels: a start and a prefix',R(['A-5','A-6','A-7'])==='[{"at":0,"S":"D","P":"A-","St":5}]'&&R(['2','3'])==='[{"at":0,"S":"D","P":"","St":2}]');
 ok('page labels: a name is its own entry',R(['Cover','1','2'])==='[{"at":0,"S":null,"P":"Cover"},{"at":1,"S":"D","P":""}]',R(['Cover','1','2']));
 ok('page labels: upper roman and a non-canonical one',R(['IV','V'])==='[{"at":0,"S":"R","P":"","St":4}]'&&R(['iiii'])==='[{"at":0,"S":null,"P":"iiii"}]');
 ok('page labels: a page with no label of its own (null) goes on with the run before it',R(['i','ii',null,'1','2','3'])==='[{"at":0,"S":"r","P":""},{"at":3,"S":"D","P":""}]'&&R(['i','ii','1','2','3',null,null])==='[{"at":0,"S":"r","P":""},{"at":2,"S":"D","P":""}]'&&R(['A-1',null])==='[{"at":0,"S":"D","P":"A-"}]',[R(['i','ii',null,'1','2','3']),R(['i','ii','1','2','3',null,null]),R(['A-1',null])]);
 ok('page labels: a null with no run before it, or after a name, is its position',R([null,null])==='[]'&&R(['Cover',null])==='[{"at":0,"S":null,"P":"Cover"},{"at":1,"S":"D","P":"","St":2}]'&&R(['1','2','3',null,null])==='[]',[R(['Cover',null])]);}
ok('split ranges',JSON.stringify(splitRanges(9,[4,8]))==='[[0,3],[4,7],[8,8]]'&&JSON.stringify(splitRanges(5,[0,5,2,2]))==='[[0,1],[2,4]]');
{const z=zipStore([{name:'a.pdf',data:new Uint8Array([1,2,3])}],new Date(2026,9,8,12,30,10)),dv=new DataView(z.buffer);
 ok('zip structure',dv.getUint32(0,true)===0x04034b50&&dv.getUint32(z.length-22,true)===0x06054b50&&dv.getUint16(z.length-12,true)===1&&z.length===30+5+3+46+5+22);}

// --- Comment appearances: SVG arcs, rounded rectangles, annotation rectangles
ok('SVG arc to Bézier',svgPathOps('M0 0A10 10 0 0 1 10 10')==='0 0 m\n5.5228 0 10 4.4772 10 10 c\n',svgPathOps('M0 0A10 10 0 0 1 10 10'));
{const d=svgPathOps(NOTE_D[0]);ok('the note icon path converts, arcs included',(d.match(/ c\n/g)||[]).length===4&&d.endsWith('h\n')&&!/NaN/.test(d),d);}
{const r=roundRectOps(0,0,10,10,2);ok('rounded rectangle',r.startsWith('2 0 m 8 0 l')&&(r.match(/ c\b/g)||[]).length===4,r);}
{const R=annRect({x:0,y:0,w:10,h:20,rot:90},[0,0,612,792],0),E=[-5,777,15,787];ok('annotation rectangle of a turned box',R.every((v,i)=>Math.abs(v-E[i])<0.02),R);}
{ok('ink pad: a fresh box (points half a width in) needs none',inkPad({w:100,h:50,paths:[[0.05,0.1,0.95,0.9]]},10)<1e-9);
 ok('ink pad: a width grown from 2 to 12 with points 1 pt from the edge needs 5',Math.abs(inkPad({w:100,h:50,paths:[[0.01,0.5,0.99,0.5]]},12)-5)<1e-9,inkPad({w:100,h:50,paths:[[0.01,0.5,0.99,0.5]]},12));
 ok('ink pad: no paths need none',inkPad({w:100,h:50,paths:[]},12)===0&&inkPad({w:100,h:50},12)===0);
 ok('ink pad: a point past the box edge (x 1.1) adds 0.1 of the width to half the width',Math.abs(inkPad({w:100,h:50,paths:[[0.5,0.5,1.1,0.5]]},30)-25)<1e-9,inkPad({w:100,h:50,paths:[[0.5,0.5,1.1,0.5]]},30));
 ok('ink pad: a point past the left edge (x -0.1) adds 0.1 of the width to half the width',Math.abs(inkPad({w:100,h:50,paths:[[-0.1,0.5,0.5,0.5]]},30)-25)<1e-9,inkPad({w:100,h:50,paths:[[-0.1,0.5,0.5,0.5]]},30));
 ok('ink pad: a point 1 pt below the top edge is measured on the height (5 for a width of 12; 4 if measured on the width)',Math.abs(inkPad({w:100,h:50,paths:[[0.5,0.02,0.5,0.5]]},12)-5)<1e-9,inkPad({w:100,h:50,paths:[[0.5,0.02,0.5,0.5]]},12));
 ok('ink pad: a point 1 pt above the bottom edge is measured on the height (5 for a width of 12)',Math.abs(inkPad({w:100,h:50,paths:[[0.5,0.5,0.5,0.98]]},12)-5)<1e-9,inkPad({w:100,h:50,paths:[[0.5,0.5,0.5,0.98]]},12));
 const oo={x:20,y:30,w:100,h:50,rot:0,paths:[[0.01,0.5,0.99,0.5]]},pad=inkPad(oo,12),R2=annRect(oo,[0,0,612,792],pad);
 ok('ink pad: the /Rect holds the points grown by half the width',R2[0]<=21-6+0.02&&R2[2]>=119+6-0.02&&Math.abs(R2[0]-15)<0.02,R2);}
ok('line endings',headOps('open',10,0,1,1).startsWith('3 -3.15 m 10 0 l')&&headOps('none',0,0,1,1)===''&&/re f/.test(headOps('square',0,0,1,1)));

// --- Image file parsers on real files
const dir=process.env.FOLIO_IMG_DIR;
if(dir){
  const fs=require('fs'),path=require('path'),rd=f=>new Uint8Array(fs.readFileSync(path.join(dir,f))),kind=f=>{const b=rd(f);return imgKind(b,latin1(b.subarray(0,1024)),{name:f,type:''});};
  for(const o of [1,3,6,8]) ok('EXIF orientation '+o,parseJpeg(rd(`orient${o}.jpg`)).orient===o);
  ok('JPEG resolution',Math.round(parseJpeg(rd('orient1.jpg')).dpi)===300);
  ok('EXIF date taken',new Date(parseJpeg(rd('dated.jpg')).date).getFullYear()===2024);
  ok('progressive JPEG',parseJpeg(rd('prog.jpg')).sof===0xC2);
  ok('CMYK JPEG detected',parseJpeg(rd('cmyk.jpg')).comps===4);
  ok('grayscale JPEG',parseJpeg(rd('gray.jpg')).comps===1);
  ok('PNG alpha and dpi',parsePng(rd('rgba.png')).alpha&&Math.round(parsePng(rd('rgba.png')).dpi)===144);
  ok('palette PNG transparency',parsePng(rd('pal.png')).alpha);
  ok('opaque PNG',!parsePng(rd('opaque.png')).alpha);
  ok('WebP lossless vs lossy',webpInfo(rd('lossless.webp')).lossless&&!webpInfo(rd('lossy.webp')).lossless);
  ok('kinds',kind('anim.gif')==='gif'&&kind('img.tif')==='tiff'&&kind('a.svg')==='svg'&&kind('lossy.webp')==='webp');
  ok('animated GIF',latin1(rd('anim.gif')).includes('NETSCAPE2.0'));
  const a=fs.readFileSync(path.join(dir,'a.svg'),'utf8'),b=fs.readFileSync(path.join(dir,'b.svg'),'utf8'),sa=svgSize(a),sb=svgSize(b);
  ok('SVG size from viewBox',sa.w===400&&sa.h===200,sa);ok('SVG size from attributes',sb.w===120&&sb.h===60,sb);
  const tag=svgPrep(b,300,150,sb).match(/<svg\b[^>]*>/)[0];
  ok('SVG prep keeps one preserveAspectRatio and one width',(tag.match(/preserveAspectRatio/g)||[]).length===1&&(tag.match(/\swidth=/g)||[]).length===1,tag);
}else console.log('(image-parser tests skipped: Pillow not installed)');

// --- Text edits on close lines: a cover's own glyphs are the ones on its baselines
{const B=[[72,100,300,100,12,20]];
 ok('a glyph is on an edited line’s baseline, not on the line above or below',onBase(B,80,100.5)&&onBase(B,299,99)&&!onBase(B,80,88)&&!onBase(B,80,105)&&!onBase(B,320,100)&&onBase([[0,0,0,100,10,3]],1,50));
 ok('a cover turns see-through only once every glyph is left out',seeThrough({id:'c',base:B},new Map([['c',20]]))&&!seeThrough({id:'c',base:B},new Map([['c',19]]))&&!seeThrough({id:'c'},new Map([['c',50]])));
 const R=csText(csOps('BT /F1 10 Tf 100 700 Td (ab) Tj ET'),()=>({two:false,w:()=>0.5}));
 ok('glyph origins',near(R[0].items[1].ox,105)&&near(R[0].items[1].oy,700)&&near(R[0].o0[0],100),R[0].items);
}
{const q=csText(csOps('BT /F1 10 Tf 100 700 Td (a) Tj ET'),()=>({two:false,w:()=>0.5}))[0].items[0].q;
 ok('glyph boxes, for redaction',q.map(n=>Math.round(n*10)/10).join()==='100,708.5,105,708.5,100,697.5,105,697.5',q);}
ok('a one-glyph baseline catches only that glyph',onBase([[100,50,100,50,10,1,0.15]],100.5,50)&&!onBase([[100,50,100,50,10,1,0.15]],140,50)&&!onBase([[100,50,100,50,10,1,0.15]],100,80)&&!onBase([[100,50,100,50,10,1,0.15]],72,50));
ok('tight baseline ends for edits within a line',onBase([[100,50,130,50,10,3,0.15]],128,50)&&!onBase([[100,50,130,50,10,3,0.15]],132,50)&&onBase([[100,50,130,50,10,3]],132,50));
ok('where an edit changed a line',editSpan('In [1]:','In [2]:').join()==='4,2'&&editSpan('abc','abc!').join()==='3,0'&&editSpan('import numpy','import numpz').join()==='11,0'&&editSpan('aaa','aa').join()==='2,0'&&editSpan('x','y').join()==='0,0');
// --- Text in content streams (stage 4 part 5b)
{const F={two:false,w:c=>c===32?0.25:0.5};
 const O=csOps('BT /F1 10 Tf 1 0 0 1 100 700 Tm (ab c) Tj 0 -20 Td [(d) -500 (e)] TJ ET'),R=csText(O,()=>F);
 ok('glyphs placed by the text state',R.length===2&&R[0].items.length===4&&near(R[0].items[0].x,102.5)&&near(R[0].items[0].y,703.5)&&near(R[0].items[1].x,107.5)&&near(R[0].items[3].x,115)&&near(R[1].items[0].x,102.5)&&near(R[1].items[0].y,683.5)&&near(R[1].items[2].x,112.5),R.map(r=>r.items));
 const t1=csDropText(O[R[0].i],R[0],it=>it.s==='b'),t2=csDropText(O[R[1].i],R[1],it=>it.s==='d');
 ok('dropped glyphs become an offset of the same width',t1==='[<61> -500 <2063>] TJ',t1);
 ok('…merged with the TJ numbers next to them',t2==='[-1000 <65>] TJ'&&csDropText(O[R[0].i],R[0],()=>false)===null,t2);
 const O3=csOps("BT /F1 10 Tf 12 TL 100 700 Td (x) ' 1 2 (y) \" ET"),R3=csText(O3,()=>F),t3=csDropText(O3[R3[1].i],R3[1],()=>true);
 ok("' and \" keep their line moves and spacing",csDropText(O3[R3[0].i],R3[0],()=>true)==='T* [-500] TJ'&&t3==='1 Tw 2 Tc T* [-700] TJ'&&near(R3[0].items[0].y,700-12+3.5),t3);
 const F2={two:true,w:c=>c===0x41?0.6:1},R4=csText(csOps('BT /F2 20 Tf 50 50 Td <00410042> Tj ET'),()=>F2);
 ok('two-byte codes',R4[0].items.length===2&&near(R4[0].items[1].x,50+12+10),R4[0].items);
 const O5=csOps('BT /F9 10 Tf 100 700 Td (gone) Tj 0 -20 Td (stay) Tj ET BT (a) Tj (b) Tj ET'),R5=csText(O5,()=>null);
 ok('fonts without widths: whole operations, only when nothing after them depends on their width',!R5[0].known&&csSafe(O5,R5[0].i)&&!csSafe(O5,R5[2].i)&&R5[3].lost&&!R5[1].lost,R5.map(r=>[r.known,r.lost]));
 const cv=[{x:100,y:100,w:100,h:20,rot:0,rects:[[0,0,50,20]]},{x:300,y:300,w:40,h:10,rot:90,rects:[[0,0,40,10]]}];
 ok('text-edit covers, turned ones too',coverAt(cv,120,110)===0&&coverAt(cv,170,110)===-1&&coverAt(cv,320,318)===1&&coverAt(cv,335,305)===-1);
 ok('standard font names and WinAnsi',stdFontName('ABCDEF+Arial,BoldItalic')==='Helvetica-BoldOblique'&&stdFontName('TimesNewRomanPS-ItalicMT')==='Times-Italic'&&stdFontName('Courier')==='Courier'&&stdFontName('Calibri')===null&&winChar(0x93)==='\u201C'&&winChar(65)==='A');
 const wa=encReading('WinAnsiEncoding',null),wd=encReading('WinAnsiEncoding',[46,'bullet','x',95,'y']),mr=encReading('MacRomanEncoding',[]);
 ok('a WinAnsi font without ToUnicode reads its codes from 32 up',wa(46)==='.'&&wa(0x93)==='\u201C'&&wa(32)===' '&&wa(31)===null&&wa(0)===null,[wa(46),wa(0x93),wa(31)]);
 ok('…but not the codes /Differences renames (a number sets the next code, each name takes one)',wd(46)===null&&wd(47)===null&&wd(95)===null&&wd(48)==='0'&&wd(96)==='`',[wd(46),wd(47),wd(95),wd(48)]);
 ok('a MacRoman font reads only codes 32 to 126',mr(46)==='.'&&mr(126)==='~'&&mr(127)===null&&mr(0x93)===null&&mr(31)===null);
 ok('other encodings, or none, read nothing',encReading('StandardEncoding',null)===null&&encReading('Identity-H',null)===null&&encReading('',null)===null&&encReading(undefined,[46,'x'])===null);
}
// --- Content streams (stage 4 part 5)
{const S='q 1 0 0 1 10 20 cm % a comment\n/Im1 Do Q BT /F1 12 Tf (a\\(b\\)c \\101) Tj [(x) -250 (y)] TJ <414 2> Tj ET /P <</MCID 3>> BDC EMC\nBI /W 2 /H 1 /BPC 8 /CS /G ID \x00EI\x01 EI q Q';
 const O=csOps(S),ops=O.map(o=>o.op).join(' ');
 ok('content stream operations',ops==='q cm Do Q BT Tf Tj TJ Tj ET BDC EMC BI q Q',ops);
 ok('strings, arrays, names and dictionaries',O[6].args[0].str==='a(b)c A'&&O[7].args[0].length===3&&O[7].args[0][1]===-250&&O[8].args[0].str==='AB'&&O[8].args[0].hex&&O[10].args[1].MCID===3&&O[2].args[0].name==='Im1',[O[6].args,O[8].args,O[10].args]);
 const bi=S.slice(O[12].s,O[12].e);
 ok('an inline image is one operation, data and all',O[12].op==='BI'&&O[12].args[0].W===2&&bi.startsWith('BI')&&bi.endsWith(' EI')&&bi.includes('\x01')&&O[13].op==='q',bi);
 const D=csImages(csOps('q 100 0 0 50 10 20 cm /Im1 Do Q q 2 0 0 2 0 0 cm q 10 0 0 10 5 5 cm /Fm1 Do /Im2 Do Q Q'),n=>n.startsWith('Im'));
 ok('images and their transforms',D.length===2&&D[0].C.join()==='100,0,0,50,10,20'&&D[1].C.join()==='20,0,0,20,10,10',D);
 const Q=csQuad([100,0,0,50,10,20],[0,0,612,792]);
 ok('image corners in page units',Q.join()==='10,722,110,722,10,772,110,772',Q);
 ok('corners match within a small tolerance',quadNear(Q,Q.map(x=>x+0.4))&&!quadNear(Q,Q.map((x,i)=>i===0?x+5:x)));
 const M=[2,1,0.5,3,7,-4],P=mmul(M,minv(M));
 ok('inverse transform',P.every((x,k)=>near(x,[1,0,0,1,0,0][k],1e-9))&&minv([1,2,2,4,0,0])===null,P);
 {const wr=M=>cmExact(M).split(' cm')[0].split(' ').map(Number),mm=(A,B)=>mmul(A,B);
  const okI=M=>{const w=wr(minv(M)),P=mm(M,w);return P.every((x,k)=>near(x,[1,0,0,1,0,0][k],1e-6));};
  ok('the back block’s inverse is written at full precision (a full-page image matrix, a small scale, a shift)',okI([612,0,0,792,0,0])&&okI([0.24,0,0,0.24,0,0])&&okI([216,0,0,135,36,500])&&!/e/i.test(cmExact([1e-9,0,0,1e-9,0,0])),cmExact(minv([612,0,0,792,0,0])));}
 const S2='q /Im1 Do Q BT (keep) Tj ET',O2=csOps(S2);
 ok('replacing operations keeps everything else byte for byte',csReplace(S2,O2,[[1,'']])==='q  Q BT (keep) Tj ET'&&csName('A B#')==='/A#20B#23',csReplace(S2,O2,[[1,'']]));
}
// --- The content walk: where a back zone can go (stacking, C1 to C3, review round ZA1 to ZA3)
{const V=[0,0,612,792],bp=(src,name)=>{const O=csOps(src),W=csWalk(O,V),k=O.findIndex(o=>o.op==='Do'||o.op==='BI');return {O,W,k,pt:csBackPoint(W,k)};};
 const I='1,0,0,1,0,0';
 let r=bp('q 0 0 612 792 re W n q 1 0 0 1 0 0 cm /Im Do Q Q');
 ok('nothing painted before the image: the earliest clean boundary, before its own q and cm (the page transform)',r.pt===0&&r.W[0].C.join()===I&&r.W[0].ok,[r.pt,r.k]);
 r=bp('q 5 0 0 5 3 4 cm /Im Do Q');
 ok('the image’s own cm is left outside the block',r.pt===0&&r.W[r.pt].C.join()===I,[r.pt]);
 r=bp('0 g 5 5 5 5 re f q 1 0 0 1 3 4 cm 10 10 50 50 re W n /Im Do Q');
 ok('what is painted before stays below: the point is after the paint (and before the clip)',r.pt===3&&r.W[3].C.join()===I,[r.pt]);
 r=bp('q 10 10 592 772 re W n 1 g 0 0 612 792 re f q 200 0 0 200 100 100 cm /Im Do Q Q');
 ok('a margin clip with a white background: the point is after the fill, inside the clip (ZA1)',r.pt===7&&r.W[7].ok,[r.pt]);
 r=bp('q 0 0 m 612 0 l 612 792 l 0 792 l h W n 1 g 0 0 612 792 re f q 200 0 0 200 100 100 cm /Im Do Q Q');
 ok('a full-page clip written as m l l l h counts as covering: the point is after the fill (ZA1)',r.pt===11&&r.W[11].ok,[r.pt]);
 r=bp('q 2 2 608 788 re W n 1 g 0 0 612 792 re f /Im Do Q');
 ok('a margin clip 2 pt smaller than the page (a rectangle over half the view) is allowed',r.pt===7,[r.pt]);
 r=bp('q 2 2 608 788 re W n /Im Do Q');
 ok('and with nothing painted the point is before the clip',r.pt===0,[r.pt]);
 r=bp('q 100 100 50 50 re W n 1 g 0 0 612 792 re f /Im Do Q');
 ok('a small rectangle clip is not a margin clip: with painting after it, no clean point (-1)',r.pt===-1,[r.pt]);
 r=bp('q 0 0 m 612 0 l 306 792 l h W n 1 g 0 0 612 792 re f /Im Do Q');
 ok('a clip that is not a rectangle, with painting after it: -1',r.pt===-1,[r.pt]);
 r=bp('q 0 0 612 792 re 100 100 m 200 100 l h W n 1 g 0 0 612 792 re f /Im Do Q');
 ok('a nonzero clip made of more than one subpath is not taken for covering: -1',r.pt===-1,[r.pt]);
 r=bp('100 100 50 50 re W n /Im Do');
 ok('a top-level clip with nothing painted after it: the point stays at the start',r.pt===0,[r.pt]);
 r=bp('100 100 50 50 re W n 1 g 0 0 612 792 re f /Im Do');
 ok('a top-level clip (no q to close it) with painting after it: -1, the zone goes after the content (ZA2)',r.pt===-1,[r.pt]);
 r=bp('q 0 1 -1 0 612 0 cm 0 0 792 612 re W n /Im Do Q');
 ok('a turned transform with a covering rectangle counts as covering',r.pt===0&&r.W[r.k].ok&&r.W[r.k].C.join()==='0,1,-1,0,612,0',[r.pt,r.k]);
 r=bp('q 1 1 610 790 re W n 1 g 0 0 5 5 re f /Im Do Q');
 ok('one 1 pt smaller is within the tolerance',r.pt===r.k&&r.W[r.pt].ok,[r.pt,r.k]);
 r=bp('q -100000 -100000 200000 200000 re 100 100 m 200 100 l 200 200 l 100 200 l h W* n 1 g 0 0 5 5 re f /Im Do Q');
 ok('Folio’s own even-odd redaction clip (its first subpath covers) is harmless',r.pt===r.k&&r.W[r.pt].ok,[r.pt,r.k]);
 r=bp('0 0 612 792 re f /OC /MC0 BDC q /Im Do Q EMC');
 ok('an image inside optional content backs out to before the BDC',r.pt===r.O.findIndex(o=>o.op==='BDC')&&r.W[r.pt].ok,[r.pt]);
 r=bp('q 10 10 592 772 re W n 1 g 0 0 612 792 re f Q q 200 0 0 200 100 100 cm /Im Do Q');
 ok('a margin clip closed before the image: the point is after its Q, where no clip is in force (ZF1)',r.pt===r.O.findIndex((o,i)=>o.op==='Q'&&i>5)+1&&!r.W[r.pt].mg,[r.pt]);
 r=bp('q 10 10 592 772 re W n BT /F1 12 Tf (x) Tj ET Q /Im Do');
 ok('the same with a text object inside the clip (ZF1)',r.W[r.pt].ok&&!r.W[r.pt].mg&&r.pt===r.k,[r.pt,r.k]);
 r=bp('q 0 0 612 400 re W n 1 g 0 0 612 792 re f Q q 200 0 0 200 100 100 cm /Im Do Q');
 ok('a half-page clip closed before the image does not clip the zone (ZF1)',r.pt===r.O.findIndex((o,i)=>o.op==='Q'&&i>5)+1&&!r.W[r.pt].mg,[r.pt]);
 r=bp('q 10 10 592 772 re W n q 10 10 400 772 re W n BT /F1 12 Tf 20 700 Td (column text) Tj ET Q q 200 0 0 150 420 300 cm /Im Do Q Q');
 ok('a margin clip inside another, closed before the image: the point is after the inner Q (ZI1)',r.pt===r.O.findIndex(o=>o.op==='Q')+1,[r.pt]);
 r=bp('q 0 0 612 600 re W n q 0 0 612 500 re W n 1 g 0 0 612 792 re f Q q 200 0 0 150 100 100 cm /Im Do Q Q');
 ok('the same with a fill inside the inner clip (ZI1)',r.pt===r.O.findIndex(o=>o.op==='Q')+1,[r.pt]);
 r=bp('q 0 0 612 700 re W n q 0 0 612 600 re W n q 0 0 612 500 re W n BT /F1 12 Tf (a) Tj ET Q Q /Im Do Q');
 ok('three nested margin clips, the inner two closed: the point is after the second Q (ZI1)',r.pt===r.O.findIndex(o=>o.op==='Q')+2,[r.pt]);
 r=bp('q 0 0 612 600 re W n 1 g 0 0 5 5 re f q 0 0 612 600 re W n Q /Im Do Q');
 ok('equal boxes: the earliest boundary wins (ZI1)',r.pt===r.O.findIndex(o=>o.op==='f')+1&&r.W[r.pt].mg,[r.pt]);
 r=bp('q 0 0 612 600 re W n 1 g 0 0 5 5 re f q 0 0 612 500 re W n /Im Do Q Q');
 ok('a margin clip still in force at the image: the block is clipped to the box the paint was in, not to the inner one (ZI1)',r.pt===r.O.findIndex(o=>o.op==='f')+1&&r.W[r.pt].mg,[r.pt]);
 r=bp('q -1000 400 5000 5000 re W n 1 g 0 0 612 792 re f /Im Do Q');
 ok('an off-page rectangle is measured by its part of the view: under half is not a margin clip (ZFN1)',r.pt===-1,[r.pt]);
 r=bp('q 0 0 306 792 re W n q 0 0 612 400 re W n 1 g 0 0 5 5 re f /Im Do Q Q');
 ok('two nested half-page clips together leave a quarter: not a margin clip (ZFN1)',r.pt===-1,[r.pt]);
 r=bp('q 0 0 m 612 0 l 612 792 l h 0 792 l W n 1 g 0 0 5 5 re f /Im Do Q');
 ok('a path continued after h is not a rectangle (ZFN1)',r.pt===-1,[r.pt]);
 r=bp('/OC /L0 BDC 1 g 0 0 612 792 re f q 200 0 0 200 100 100 cm /Im Do Q EMC');
 ok('an image in a layer that paints before it: the point is inside the layer, after the fill (ZF2)',r.pt===r.O.findIndex(o=>o.op==='f')+1&&r.W[r.pt].ok,[r.pt]);
 r=bp('/OC /A BDC 1 g 0 0 612 792 re f EMC /OC /A BDC /Im Do EMC');
 ok('an earlier sequence with the same name is another layer: its boundaries are not used (ZF2)',r.pt===r.O.findIndex((o,i)=>o.op==='BDC'&&i>3),[r.pt]);
 r=bp('/OC /L0 BDC /Im Do EMC');
 ok('nothing painted before the layer: the boundary before the BDC (ZF2)',r.pt===0,[r.pt]);
 r=bp('BT /F1 12 Tf (a) Tj ET /Im Do');
 ok('not inside a text object, and not in the middle of a path; shown text counts as painting',r.pt===r.k&&!csWalk(csOps('BT /F1 1 Tf (a) Tj'),V)[2].ok&&!csWalk(csOps('0 0 m 5 5 l'),V)[2].ok,[r.pt,r.k]);
 r=bp('BT 7 Tr /F1 12 Tf (a) Tj ET /Im Do');
 ok('a text clip (render mode 7) is a clip that does not cover: the point is before the text object',r.pt===0,[r.pt]);
 r=bp('BT 7 Tr /F1 12 Tf (a) Tj 0 Tr ET /Im Do');
 ok('a text clip stays one when Tr is set back to 0 before ET (ZA3): the point is before the text object, never just before the Do',r.pt===0&&!r.W[r.k].ok,[r.pt,r.k]);
 r=bp('1 g 0 0 5 5 re f BT 7 Tr (a) Tj 0 Tr ET /Im Do');
 ok('painting before a text clip: the point is after it and before the text object (the clip glyphs paint nothing)',r.pt===3,[r.pt]);
 r=bp('BT 7 Tr ET /Im Do');
 ok('a text object in a clip mode that shows nothing makes no clip',r.W[r.k].ok&&r.pt===0,[r.pt,r.k]);
 r=bp('q BT 7 Tr (a) Tj ET Q /Im Do');
 ok('and the text clip ends with its q',r.W[r.k].ok&&r.pt===0,[r.pt,r.k]);
 r=bp('/Im Do q Q');
 ok('an image painted first: the point is the start of the stream',r.k===0&&r.pt===0,[r.pt]);
 ok('nothing to back out to: -1',csBackPoint([],5)===-1&&csBackPoint([{ok:false}],0)===-1);
 r=bp('Q Q q 5 0 0 5 0 0 cm /Im Do Q');
 ok('a stray Q at an empty stack is ignored',r.pt===0&&r.W[r.k].C.join()==='5,0,0,5,0,0',[r.pt]);
 const S='q 1 0 0 1 0 0 cm /Im Do Q',O=csOps(S),k=O.findIndex(o=>o.op==='Do');
 ok('an insertion goes before the operation, as it stands',csReplace(S,O,csWithInsert(S,O,[],k,'<B>'))==='q 1 0 0 1 0 0 cm <B>/Im Do Q');
 ok('and before that operation’s own edit',csReplace(S,O,csWithInsert(S,O,[[k,'/X Do']],k,'<B>'))==='q 1 0 0 1 0 0 cm <B>/X Do Q'&&csReplace(S,O,csWithInsert(S,O,[[k,'']],k,'<B>'))==='q 1 0 0 1 0 0 cm <B> Q');
}
// --- An inline key without the font's loaded name (AI1)
{const k=JSON.stringify([100,200,12,0,'sans',false,false,'#000000','g_d97_f1','','left','p1']),k2=k.replace('g_d97_f1','g_d99_f1'),kb=k.replace('12,','14,'),kc=k.replace('#000000','#ff0000');
 ok('keys that differ only in the loaded name match once it is blanked',inlKeyNoLn(k)===inlKeyNoLn(k2)&&inlKeyNoLn(k)!==inlKeyNoLn(kb)&&inlKeyNoLn(k)!==inlKeyNoLn(kc));
 ok('the extra part after | is kept and compared',inlKeyNoLn(k+'|#ff0,,')===inlKeyNoLn(k2+'|#ff0,,')&&inlKeyNoLn(k+'|#ff0,,')!==inlKeyNoLn(k2+'|#00f,,')&&inlKeyNoLn(k+'|#ff0,,')!==inlKeyNoLn(k2));
 ok('something that is not a key matches nothing',inlKeyNoLn('nope')===null&&inlKeyNoLn('{}')===null&&inlKeyNoLn('')===null);
}
// --- Glyph counts and whitespace codes (AK2, AK3), a span's edge spaces (AK1)
{ok('a span that starts or ends with a letter has its outside space left out; one edged by a space does not',spanSpaces('hills and beans',6,9)+''==='1,1'&&spanSpaces('hills  and',6,10)+''==='0,0'&&spanSpaces('hills  and',5,10)+''==='0,0'&&spanSpaces('a  b c',3,6)+''==='1,0'&&spanSpaces('ab',0,2)+''==='0,0'&&spanSpaces('a b ',2,3)+''==='1,1'&&spanSpaces('a b ',2,4)+''==='1,0'&&spanSpaces('a  b',0,2)+''==='0,0');
ok('a text’s glyph count ignores whitespace',glyphMin('The first one')===(('Thefirstone'.length)-1)&&glyphMin('  ')===0&&glyphMin('')===0&&glyphMin(null)===0);
 ok('ff, fi and fl may be one glyph each, ffi and ffl two fewer, and an ffi is not also counted as fi',glyphMin('off')===2&&glyphMin('fi')===1&&glyphMin('fl')===1&&glyphMin('ffi')===1&&glyphMin('ffl')===1&&glyphMin('office')===4&&glyphMin('fff')===2&&glyphMin('f i')===2);
 ok('st is never taken as a join',glyphMin('must')===4);
 const T=new Map([[3,' '],[160,'†'],[5,'a']]);
 ok('whitespace by the font’s ToUnicode: code 3 mapped to a space is one, 160 mapped to a dagger is not',wsCode(T,false,3)&&!wsCode(T,false,160)&&!wsCode(T,false,5));
 ok('without a mapping: code 32 of a one-byte font is whitespace, a two-byte code is a letter',wsCode(null,false,32)&&wsCode(T,false,32)&&!wsCode(null,true,32)&&!wsCode(T,true,32)&&!wsCode(null,false,65));
}
// --- The PDF's own fonts for edits (stage 4 part 8), and glyphs drawn as paths (part 7)
{const F={loadedName:'g_d0_f1',name:'ABCDEF+Carlito',toUnicode:{_map:Object.assign([],{65:'A',66:'B',32:' ',300:'fi'})},toFontChar:Object.assign([],{65:0xe041,66:0xe042,32:0xe020}),widths:{65:600,66:550,32:250},defaultWidth:250,ascent:0.95,descent:-0.25};
 const I=pfMake(F);
 ok('a PDF font’s characters, codes, glyphs and widths',!!I&&I.map.size===3&&I.map.get('A').c===65&&I.map.get('A').f==='\ue041'&&near(I.map.get('B').w,0.55)&&near(I.map.get(' ').w,0.25)&&I.label==='Carlito'&&I.A===0.95&&I.D===0.25,I&&[...I.map]);
 ok('only codes with widths count in a simple font',!pfMake({...F,widths:{65:600}})?.map.has('B')&&pfMake({...F,widths:{65:600,66:550},composite:true,cMap:{name:'Identity-H'}})?.map.has(' '));
 ok('fonts that can’t be reused',pfMake({...F,isType3Font:true})===null&&pfMake({...F,missingFile:true})===null&&pfMake({...F,composite:true,cMap:{name:'UniJIS-UCS2-H'}})===null&&!!pfMake({...F,composite:true,cMap:{name:'Identity-H'}}));
 const IDH={codespaceRanges:[[],[0,65535],[],[]],numCodespaceRanges:1,_map:[],name:'',vertical:false,useCMap:null,builtInCMap:false};/* PDF.js's Identity-H, as it reaches the page */
 ok('an unnamed Identity-H CMap (what PDF.js gives for Chrome’s fonts) counts as Identity-H; others don’t',cmapIdH(IDH)&&cmapIdH({name:'Identity-H'})&&!cmapIdH({...IDH,vertical:true})&&!cmapIdH({...IDH,_map:Object.assign([],{5:9})})&&!cmapIdH({...IDH,name:'UniGB-UCS2-H'})&&!cmapIdH({...IDH,codespaceRanges:[[0,255],[],[],[]]})&&!cmapIdH(null)&&!!pfMake({...F,composite:true,cMap:IDH}));
 const TU=tuParse('/CIDInit /ProcSet findresource begin 12 dict begin begincmap\n2 beginbfchar\n<0051> <006E>\n<0003> <0020>\nendbfchar\n2 beginbfrange\n<0044> <0046> <0061>\n<0010> <0011> [<0041> <D835DC00>]\nendbfrange\nendcmap');
 ok('ToUnicode CMaps: single codes, ranges and range lists, surrogate pairs',TU.get(0x51)==='n'&&TU.get(3)===' '&&TU.get(0x44)==='a'&&TU.get(0x46)==='c'&&TU.get(0x10)==='A'&&TU.get(0x11)==='\ud835\udc00'&&TU.size===7,[...TU]);
 const IN={map:new Map([['n',{c:0x51,f:'n',w:0.6}],[':',{c:0x1d,f:':',w:0.6}]])},sub1=new Map([[0x1d,':']]),sub2=new Map([[0x51,'n'],[0x1d,':']]);
 ok('of several subsets with one name, the one that has the characters is used',pfPick(IN,'n',[{T:sub1},{T:sub2}])===1&&pfPick(IN,':',[{T:sub1},{T:sub2}])===0&&pfPick(IN,'n',[{T:sub1}])===-1&&pfPick(IN,'n',[{T:null}])===0&&pfPick(IN,'n',[{T:null},{T:sub2}])===1&&pfPick(IN,':',[{T:sub1},{T:sub2,own:true}])===1&&pfPick(IN,'n',[{T:new Map([[0x51,'m']])}])===-1&&pfPick(IN,'xyz',[{T:sub1}])===0&&pfPick(IN,'n',[])===-1);
 ok('shown in the font’s own glyphs',pfShow(I,'AxB')==='\ue041x\ue042');
 ok('measured with the font’s own widths, the fallback for the rest',near(pfWidth(I,'AxB',10,()=>5),16.5));
 ok('how much of a string the font has, spaces aside',near(pfCover(I,'AB x'),2/3)&&pfCover(I,'  ')===1);
 const calls=[],ctx={T:{a:2,b:0,c:0,d:2,e:0,f:0},getTransform(){return this.T;},fillText(t){calls.push('t'+t);},strokeText(t){calls.push('s'+t);},fill(){calls.push('f');},stroke(){calls.push('k');},drawImage(){calls.push('i');}};
 const seen=new Map();textGate(ctx,[{id:'c',base:[[10,50,40,50,10,3]]}],2,seen);
 ctx.fillText('a',15,50);ctx.fillText('b',15,90);
 ctx.T={a:2,b:0,c:0,d:2,e:60,f:100};ctx.fill();ctx.stroke();ctx.drawImage({});
 ctx.T={a:2,b:0,c:0,d:2,e:0,f:0};ctx.fill();
 ok('an edited line’s glyphs are left out however they’re drawn (text, paths, Type3 images), each counted once',calls.join()==='tb,f'&&seen.get('c')?.size===2&&gateN(seen.get('c'))===2&&gateN(5)===5,[calls,seen.get('c')&&[...seen.get('c')]]);
}
{const O6=csOps('BT /F1 10 Tf 100 700 Td (abc) Tj ET'),R6=csText(O6,()=>({two:false,w:()=>0.5}));
 const t6=csSplice(O6[R6[0].i],R6[0],it=>it.s==='b',it=>it.s==='b'?{ops:'/F9 10 Tf <00ff> Tj /F1 10 Tf',adv:7}:null);
 ok('an edit written into the operation it replaces, the rest of the line in place',t6==='[<61>] TJ\n/F9 10 Tf <00ff> Tj /F1 10 Tf\n[200 <63>] TJ'&&R6[0].fn==='F1'&&csSplice(O6[R6[0].i],R6[0],it=>it.s==='b',null)==='[<61> -500 <63>] TJ',t6);
 const tb=Uint8Array.from(atob(TWIN_DATA.carlito.r),c=>c.charCodeAt(0)),tt=ttfParse(tb),wA=tt.adv[tt.map.get(65)]/tt.upm,wS=tt.adv[tt.map.get(32)]/tt.upm;
 ok('the bundled twin font’s tables',tt.upm===2048&&wA>0.5&&wA<0.65&&wS>0.2&&wS<0.25&&tt.map.has(0xe9)&&tt.map.has(0x20ac)&&!tt.map.has(0x6f22)&&tt.asc>0&&tt.desc<0,[tt.upm,wA,wS]);
 const T={t:{map:new Map([[0x35,7]]),adv:Object.assign([],{7:1024}),upm:2048}},I={map:new Map([['4',{c:52,f:'x',w:0.507}]])};
 {const miss=[],low=[];
  for(const [k,P] of Object.entries(PALETTES)) for(const md of ['light','dark']){
   const t=P[md];for(const n of PAL_KEYS) if(!t?.[n]) miss.push(k+'.'+md+'.'+n);
   if(!t) continue;
   for(const [a,b,min] of [['ink','chrome',7],['ink','chrome-3',6],['ink','desk',6],['ink-2','chrome',4.5],['ink-3','chrome',2.8],['accent','chrome',4.5],['accent','chrome-2',4],['on-accent','accent',4.5]]){const c=contrast(t[a],t[b]);if(!(c>=min)) low.push(`${k} ${md} ${a}/${b} ${c.toFixed(2)}`);}
  }
  ok('every palette sets every color token, light and dark',!miss.length,miss);
  ok('every palette is readable: text, hints, accents and text on accents',!low.length,low);
  const css=paletteCss(PALETTES);
  ok('palette CSS: light, the system dark, the chosen dark, and bars of their own (the top bar, the rail and the home page’s pane)',/:root\[data-palette="evergreen"\]\{--desk:#D8E0CF/.test(css)&&/@media \(prefers-color-scheme:dark\)\{:root\[data-palette="evergreen"\]:not\(\[data-theme="light"\]\)\{--desk:#0E1510/.test(css)&&/:root\[data-palette="evergreen"\]\[data-theme="dark"\]\{--desk:#0E1510/.test(css)&&!/\.sheet/.test(css)&&/:root\[data-palette="evergreen"\] :is\(#top,#rail,#hnav\)\{--chrome:#1E3A2B;[^}]*--ink:#F1F6EE/.test(css)&&/--hl:#A3E635;--hl-ink:#142600;--hl-inv:#5C19CA;/i.test(css)&&!/data-palette="pencil"/.test(css)&&near(contrast('#000','#fff'),21,1e-9));
  const lowB=[],missB=[];
  for(const [k,P] of Object.entries(PALETTES)) for(const bk of ['bar','darkBar']){
   const t=P[bk];if(!t){if(!P.base) missB.push(k+'.'+bk);continue;}
   for(const n of BAR_KEYS) if(!t[n]) missB.push(k+'.'+bk+'.'+n);
   for(const [a,b,min] of [['bar-ink','bar',7],['bar-ink','bar-3',4.5],['bar-ink-2','bar',4.5],['bar-ink-3','bar',2.8],['bar-accent','bar',3],['bar-on-accent','bar-accent',4.5]]){const c=contrast(t[a],t[b]);if(!(c>=min)) lowB.push(`${k} ${bk} ${a}/${b} ${c.toFixed(2)}`);}
  }
  ok('every palette but Blue pencil has bars of its own, light and dark, and they are readable',!missB.length&&!lowB.length,[missB,lowB]);
  {const q=[10,20,110,20,10,70,110,70],R=placeOf(q),o={x:R.x,y:R.y,w:R.w,h:R.h,rot:R.rot,from:{q}},mv=d=>movedOut({...o,...d});
   ok('an image taken from the PDF counts as moved once it leaves its place, not for a crop or a flip in place',!mv({})&&mv({x:R.x+5})&&mv({w:R.w+3})&&mv({rot:10})&&!mv({flipH:true})&&!mv({x:R.x+25,w:R.w/2,crop:{x:0.25,y:0,w:0.5,h:1}})&&!mv({w:R.w/2,crop:{x:0,y:0,w:0.5,h:1}})&&mv({crop:{x:0.25,y:0,w:0.5,h:1}})&&!movedOut({x:0,y:0,w:1,h:1}));}
  {const q=[10,20,110,20,10,70,110,70],R=placeOf(q),at=(id,extra,from)=>({id,type:'image',x:R.x,y:R.y,w:R.w,h:R.h,rot:R.rot,from:{p:'P',q,...from},...extra}),
   ids=a=>a.map(o=>o.id).join(','),N={a:5,b:2,c:9},nOf=o=>N[o.id]??Infinity,
   sh=(id,x)=>({id,type:'shape',x:0,y:0,w:5,h:5,...x});
   const objs=[at('a',{}),at('b',{}),at('c',{x:R.x+40}),at('d',{z:'front'}),at('e',{z:'back',x:R.x+40},{p:'Q'}),at('f',{z:'back'}),
    {id:'u',type:'patch',under:true,lines:[1]},{id:'cov',type:'patch',lines:[1]},sh('s1',{}),sh('s2',{z:'back'}),sh('w',{z:'back',whiteout:true}),
    {id:'t',type:'text',z:'back'},{id:'r',type:'redbox'},{id:'cm',type:'note',ann:{}},{id:'fl',type:'field'},{id:'lk',type:'link'},{id:'rd',type:'redact'}];
   const Z=stackZones(objs,'P',nOf);
   ok('stackZones: back zone is the added objects sent back, in list order (whiteout stays in front)',ids(Z.back)==='s2,t'&&Z.front.some(o=>o.id==='w'),ids(Z.back));
   ok('stackZones: in place are under-covers first, then untouched taken-out images in content order (nOf, list order breaking ties)',ids(Z.inPlace)==='u,b,a,f','got '+ids(Z.inPlace));
   ok('stackZones: front holds moved, brought-forward and other-page images, covers, redboxes and marks in list order',ids(Z.front)==='c,d,e,cov,s1,w,r,rd','got '+ids(Z.front));
   ok('stackZones: comments, fields and links are the top bucket',ids(Z.ann)==='cm,fl,lk');
   ok('stackZones: every object lands in exactly one zone',Z.back.length+Z.inPlace.length+Z.front.length+Z.ann.length===objs.length);
   const T=stackZones([at('x',{}),at('y',{})],'P',()=>Infinity);
   ok('stackZones: images without a known place keep list order',ids(T.inPlace)==='x,y');
   {const N=(id,n,extra)=>at(id,extra,{n}),u=a=>orderUnknown(a,'P');
    ok('orderUnknown: a page with one in-place image and no from.n needs no load; two with one missing do',!u([N('a',undefined)])&&u([N('a',undefined),N('b',3)])&&!u([N('a',1),N('b',3)])&&!u([N('a',undefined),N('b',3,{z:'front'})])&&!u([N('a',undefined),{id:'s',type:'shape'}])&&!u([]));}
   {const fl=(type,x)=>({id:'F_'+type,type,x:0,y:0,w:5,h:5,flat:true,...x}),kinds=['shape','line','ink','text','stamp'];
    ok('zOk: flat line, ink and stamp pass; ann ones, non-flat ones and whiteout do not',['line','ink','stamp'].every(t=>zOk(fl(t))&&!zOk(fl(t,{ann:{}}))&&!zOk({id:'n',type:t}))&&zOk(fl('shape'))&&!zOk(fl('shape',{whiteout:true})));
    const ZF=stackZones(kinds.map(t=>fl(t,{z:'back'})).concat(kinds.map(t=>fl(t,{id:'G_'+t}))),'P');
    ok('stackZones: flat items go to the back zone with z back, else the front zone, never the comments',ids(ZF.back)===kinds.map(t=>'F_'+t).join(',')&&ids(ZF.front)===kinds.map(t=>'G_'+t).join(',')&&ZF.ann.length===0,ids(ZF.back)+' | '+ids(ZF.front));
    ok('flatOk: the five kinds with ann; not notes, markup, measurements or ann-less items',kinds.every(t=>flatOk({type:t,ann:{}})&&!flatOk({type:t}))&&!['note','markup','measure','field','image'].some(t=>flatOk({type:t,ann:{}})));}
   ok('stackZones: no nOf and no objects are fine',stackZones([at('x',{})],'P').inPlace.length===1&&stackZones(null,'P').back.length===0);
   ok('blendOf: multiplied for the blend or an added object sent back, not for a taken-out image sent back',blendOf({blend:'multiply'})==='multiply'&&blendOf({z:'back'})==='multiply'&&blendOf({z:'back',from:{}})===null&&blendOf({})===null&&blendOf({z:'front'})===null);
   ok('fromFront: moved or brought forward, not when sent back',fromFront(at('m',{x:R.x+9}))&&fromFront(at('m',{z:'front'}))&&!fromFront(at('m',{}))&&!fromFront(at('m',{x:R.x+9,z:'back'}))&&!fromFront({type:'image'}));}
  {const q=[10,20,110,20,10,70,110,70],R=placeOf(q),im=(id,x,from)=>({id,type:'image',x:R.x,y:R.y,w:R.w,h:R.h,rot:R.rot,from:{p:'P',q,...from},...x}),
   sh=(id,x)=>({id,type:'shape',x:0,y:0,w:5,h:5,...x}),N={a:2,b:5,m:7},nOf=o=>N[o.id]??Infinity,ids=a=>a.map(o=>o.id).join(','),
   run=(objs,sel,mode,pid='P')=>{const r=arrangePlan(objs,pid,new Set(sel),mode,nOf),
     after=r.objs.map(o=>{if(!r.z.has(o.id)&&!r.flat.has(o.id)) return o;const c={...o};if(r.z.has(o.id)){const v=r.z.get(o.id);if(v===undefined) delete c.z;else c.z=v;}if(r.flat.has(o.id)){delete c.ann;c.flat=true;}return c;}),Z=stackZones(after,pid,nOf);
     return {r,after,B:ids(Z.back),P:ids(Z.inPlace),F:ids(Z.front),A:ids(Z.ann),z:Object.fromEntries(r.z)};};
   const base=()=>[sh('k1',{z:'back'}),sh('k2',{z:'back'}),im('a',{}),im('b',{}),sh('s1',{}),sh('s2',{}),sh('s3',{}),{id:'cov',type:'patch',lines:[1]},{id:'rd',type:'redbox'},{id:'cm',type:'note',ann:{}},{id:'fl',type:'field'}];
   let t=run(base(),['s2'],'forward');
   ok('arrangePlan: forward swaps with the next object in the same zone',t.r.changed&&t.F==='cov,rd,s1,s3,s2'&&t.r.msg===''&&t.r.cross==='',t);
   t=run(base(),['s3'],'forward');
   ok('arrangePlan: forward at the top of the front zone changes nothing and says so',!t.r.changed&&t.r.msg==='Already at the front'&&t.r.z.size===0,t.r);
   t=run(base(),['s2'],'backward');
   ok('arrangePlan: backward swaps with the neighbor below; covers and redboxes keep their order at the bottom',t.F==='cov,rd,s2,s1,s3'&&t.r.changed,t);
   t=run(base(),['s1'],'backward');
   ok('arrangePlan: backward from the bottom of the front zone puts an added object at the top of the back zone',t.B==='k1,k2,s1'&&t.z.s1==='back'&&t.r.cross==='back'&&t.r.msg==='Behind the page’s content'&&t.F==='cov,rd,s2,s3',t);
   t=run(base(),['k2'],'forward');
   ok('arrangePlan: forward from the top of the back zone leaves it for the bottom of the front zone and deletes z',t.B==='k1'&&t.F==='cov,rd,k2,s1,s2,s3'&&'k2' in t.z&&t.z.k2===undefined&&t.r.cross==='front'&&t.r.msg==='In front of the page’s content',t);
   t=run(base(),['k1'],'forward');
   ok('arrangePlan: forward inside the back zone swaps and does not cross',t.B==='k2,k1'&&t.r.cross==='',t);
   t=run(base(),['k1'],'backward');
   ok('arrangePlan: backward at the bottom of the back zone is a no-op',!t.r.changed&&t.r.msg==='Already at the back',t.r);
   t=run(base(),['s1','s3'],'back');
   ok('arrangePlan: back sends added objects to the bottom of the back zone in their order',t.B==='s1,s3,k1,k2'&&t.z.s1==='back'&&t.z.s3==='back'&&t.F==='cov,rd,s2',t);
   t=run(base(),['k2'],'back');
   ok('arrangePlan: back moves inside the back zone to its bottom',t.B==='k2,k1'&&t.r.cross==='',t);
   t=run(base(),['k1'],'back');
   ok('arrangePlan: back on the bottom of the back zone is a no-op',!t.r.changed&&t.r.msg==='Already at the back',t.r);
   t=run(base(),['k1','s2'],'front');
   ok('arrangePlan: front takes back-zone objects out (z deleted) and puts everything at the top of the front zone in stacking order',t.B==='k2'&&t.F==='cov,rd,s1,s3,k1,s2'&&t.z.k1===undefined&&'k1' in t.z,t);
   t=run(base(),['s3'],'front');
   ok('arrangePlan: front on the top is a no-op',!t.r.changed&&t.r.msg==='Already at the front',t.r);
   /* images in place */
   t=run(base(),['a'],'forward');
   ok('arrangePlan: forward on an image in place brings it to the bottom of the front zone (z front) with the toast about the text over it',t.z.a==='front'&&t.P==='b'&&t.F==='cov,rd,a,s1,s2,s3'&&t.r.msg==='Text printed on it no longer covers it'&&t.r.cross==='front',t);
   t=run(base(),['a','b'],'front');
   ok('arrangePlan: front on images in place puts them at the top, in content order',t.F==='cov,rd,s1,s2,s3,a,b'&&t.z.a==='front'&&t.z.b==='front'&&t.P==='',t);
   t=run(base(),['a'],'back');
   ok('arrangePlan: back and backward on an image in place change nothing (it is already in its place)',!t.r.changed&&t.r.msg==='Already in its place among the page’s content'&&!run(base(),['a'],'backward').r.changed,t.r);
   t=run(base(),['a','k2'],'back');
   ok('arrangePlan: a mixed selection moves what it can: the image stays in place, the back object goes to the bottom',t.r.changed&&t.B==='k2,k1'&&t.P==='a,b',t);
   t=run([im('m',{z:'front'}),sh('s1',{})],['m'],'backward');
   ok('arrangePlan: backward from the bottom of the front zone returns a brought-forward image to its place (z deleted, unmoved)',t.z.m===undefined&&'m' in t.z&&t.P==='m'&&t.r.msg==='Back in its place among the page’s content',t);
   t=run([sh('s1',{}),im('m',{z:'front'})],['m'],'back');
   ok('arrangePlan: back on a brought-forward image returns it to its place and keeps no z when unmoved',t.z.m===undefined&&'m' in t.z&&t.P==='m'&&t.F==='s1'&&t.B==='',t);
   t=run([im('m',{x:R.x+30}),sh('s1',{})],['m'],'back');
   ok('arrangePlan: back on a moved image sets z back (drawn in its place at its new spot, not multiplied)',t.z.m==='back'&&t.P==='m'&&t.r.cross==='back',t);
   t=run([im('m',{x:R.x+30,z:'back'})],['m'],'forward');
   ok('arrangePlan: forward on a moved image in place sets z front',t.z.m==='front'&&t.F==='m'&&t.P==='',t);
   t=run([im('m',{},{p:'Q'}),sh('s1',{})],['m'],'back');
   ok('arrangePlan: an image from another page is never sent back (it has no place on this one)',!t.r.changed&&t.r.msg==='This stays in front of the page’s content.',t.r);
   /* refusals */
   const wo=()=>[sh('s1',{}),sh('w1',{whiteout:true}),sh('s2',{})];
   t=run(wo(),['w1'],'backward');
   ok('arrangePlan: whiteout can move up and down in the front zone, but not behind the content (today’s text)',t.F==='w1,s1,s2'&&run(wo(),['w1'],'forward').F==='s1,s2,w1'&&run([sh('w1',{whiteout:true})],['w1'],'back').r.msg==='Whiteout stays in front of the page’s content: behind it, it couldn’t cover anything.',t);
   ok('arrangePlan: fields and links are refused for all four commands with their texts',['front','back','forward','backward'].every(m=>{const b=run(base(),['fl'],m).r,c=run([...base(),{id:'lk',type:'link'}],['lk'],m).r;return !b.changed&&b.msg==='Form fields stay in front of the page’s content.'&&!c.changed&&c.msg==='This stays in front of the page’s content.'&&b.flat.size===0&&b.stayed.size===0;}));
   t=run(base(),['s1','cm'],'forward');
   ok('arrangePlan: a selection with a note moves the rest (the note is the only comment: nothing to swap)',t.r.changed&&t.F==='cov,rd,s2,s1,s3'&&t.A==='cm,fl',t);
   {const cs=(id,x)=>({id,type:'shape',x:0,y:0,w:5,h:5,ann:{txt:'t'+id},...x}),nt=id=>({id,type:'note',ann:{}}),ms=id=>({id,type:'measure',ann:{},pts:[0,0,9,9]}),W=(id,x)=>sh(id,{whiteout:true,...x});
    const cb=()=>[sh('f1',{}),sh('f2',{}),cs('c1',{}),{id:'fl',type:'field'},cs('c2',{}),nt('n1'),cs('c3',{})],MS='Now part of the page: other PDF apps won’t list it as a comment.',ST='Notes, highlights and measurements stay comments.';
    t=run(cb(),['c2'],'forward');
    ok('arrangePlan: forward swaps a comment with the next comment, skipping a field',t.r.changed&&t.A==='c1,fl,n1,c2,c3'&&t.r.msg===''&&t.r.flat.size===0&&t.F==='f1,f2',t);
    t=run(cb(),['c2'],'backward');
    ok('arrangePlan: backward swaps with the comment below, skipping a field',t.A==='c2,fl,c1,n1,c3'&&t.r.msg===''&&t.r.flat.size===0,t);
    t=run(cb(),['c2','fl'],'forward');
    ok('arrangePlan: a selected field next to a comment that moves gives no refusal text',t.r.changed&&t.r.msg==='',t.r);
    t=run(cb(),['c3','fl'],'forward');
    ok('arrangePlan: a comment already on top and a selected field: no change, the field’s text',!t.r.changed&&t.r.msg==='Form fields stay in front of the page’s content.',t.r);
    t=run(cb(),['c1'],'front');
    ok('arrangePlan: front moves a comment to the top of the comments',t.A==='c2,fl,n1,c3,c1'&&t.r.msg===''&&!t.r.flat.size,t);
    t=run(cb(),['c3'],'forward');
    ok('arrangePlan: forward on the top comment says already at the front',!t.r.changed&&t.r.msg==='Already at the front',t.r);
    t=run(cb(),['n1'],'front');
    ok('arrangePlan: front on a note goes to the top of the comments and stays a comment',t.A==='c1,fl,c2,c3,n1'&&t.r.flat.size===0,t);
    t=run(cb(),['n1'],'back');
    ok('arrangePlan: back on a note moves it to the bottom of the comments and says it stays one',t.r.changed&&t.A==='n1,fl,c1,c2,c3'&&t.r.msg===ST&&t.r.stayed.has('n1')&&t.r.flat.size===0&&t.r.z.size===0,t);
    for(const [nm,mk] of [['note',nt],['highlight',id=>({id,type:'markup',ann:{}})],['measure',ms]]){
      const o=[sh('f1',{}),mk('x1'),cs('c2',{})];
      for(const m of ['back','backward']){const r=run(o,['x1'],m).r;
        ok(`arrangePlan: ${m} on a ${nm} at the bottom of the comments is a no-op with the stay-comments text`,!r.changed&&r.msg===ST&&r.stayed.has('x1')&&r.flat.size===0&&r.z.size===0,r);}}
    t=run(cb(),['c1'],'backward');
    ok('arrangePlan: backward on the bottom comment shape makes it page content, just below the top front item',t.r.flat.has('c1')&&t.r.flat.size===1&&t.F==='f1,c1,f2'&&t.A==='c2,fl,n1,c3'&&t.r.msg===MS&&t.r.z.size===0&&!t.after.find(o=>o.id==='c1').ann&&t.after.find(o=>o.id==='c1').flat===true,t);
    t=run([cs('c1',{})],['c1'],'backward');
    ok('arrangePlan: an empty front zone takes the comment as its only item',t.F==='c1'&&t.r.flat.has('c1'),t);
    t=run([sh('f1',{}),sh('f2',{}),cs('c1',{})],['c1','f2'],'backward');
    ok('arrangePlan: a selected top front item that steps down: the comment lands just below the new top',t.F==='f2,c1,f1'&&t.r.flat.has('c1'),t);
    t=run([W('w1',{}),cs('c1',{})],['c1','w1'],'backward');
    ok('arrangePlan: a refused selected whiteout alone in the front zone: the comment goes on top of it',t.F==='w1,c1'&&t.r.flat.has('c1')&&t.r.msg===MS,t);
    t=run([W('w1',{}),W('w2',{}),cs('c1',{})],['c1','w1','w2'],'backward');
    ok('arrangePlan: two refused whiteouts: the comment goes on top of both',t.F==='w1,w2,c1',t);
    t=run([sh('x',{}),W('w',{}),cs('c1',{})],['c1','w'],'backward');
    ok('arrangePlan: a selected whiteout stepping down: the comment lands between it and the top item',t.F==='w,c1,x',t);
    t=run([sh('x',{locked:true}),cs('c1',{})],['c1'],'backward');
    ok('arrangePlan: a locked top front item keeps its place: the comment lands below it',t.F==='c1,x'&&t.r.flat.has('c1'),t);
    t=run(cb(),['c1'],'back');
    ok('arrangePlan: back on a comment shape makes it page content at the bottom of the back zone with z back',t.B==='c1'&&t.r.flat.has('c1')&&t.z.c1==='back'&&t.A==='c2,fl,n1,c3'&&t.r.msg===MS&&t.r.cross==='',t);
    t=run([sh('k1',{z:'back'}),cs('c1',{}),cs('c2',{ann:{txt:''}})],['c1','c2'],'back');
    ok('arrangePlan: several comments sent back keep their order under the back zone, and the toast is plural',t.B==='c1,c2,k1'&&t.r.msg==='Now part of the page: other PDF apps won’t list them as comments.',t);
    t=run([sh('k1',{}),cs('c1',{}),nt('n1')],['c1','n1'],'back');
    ok('arrangePlan: a shape and a note: the shape is flattened, the note stays, the mixed text',t.r.flat.has('c1')&&t.r.stayed.has('n1')&&t.A==='n1'&&t.r.msg==='Notes, highlights and measurements stay comments; the rest is now part of the page.',t);
    t=run([sh('k1',{}),cs('c1',{locked:true})],['c1'],'back');
    ok('arrangePlan: a locked comment is unchanged',!t.r.changed&&t.r.msg==='Locked objects keep their place'&&t.r.flat.size===0,t.r);
    t=run([cs('c1',{locked:true}),cs('c2',{}),cs('c3',{})],['c1','c3'],'back');
    ok('arrangePlan: a locked comment in a selection keeps its place; the other becomes page content',t.A==='c1,c2'&&t.r.flat.has('c3')&&!t.r.flat.has('c1'),t);
    for(const k of ['shape','line','ink','text','stamp']){
      t=run([sh('k1',{}),{id:'q',type:k,x:0,y:0,w:5,h:5,ann:{}}],['q'],'back');
      ok(`arrangePlan: a comment ${k} can become page content`,t.r.flat.has('q')&&t.B==='q',t);}
    const all=[sh('k1',{z:'back'}),sh('s1',{}),W('w',{}),cs('c1',{}),nt('n1'),{id:'fl',type:'field'},ms('m1'),cs('c2',{})],sels=['c1','c2','n1','w','fl','m1','s1'];
    ok('arrangePlan: every command with comments in the selection keeps each object once, and flat holds only listed objects',['front','back','forward','backward'].every(m=>sels.every((x,i)=>{const a=arrangePlan(all,'P',new Set(sels.slice(0,i+1)),m,nOf);return a.objs.length===all.length&&new Set(a.objs).size===all.length&&[...a.flat].every(id=>all.some(o=>o.id===id));})));
    ok('arrangePlan: every no-op has empty flat and stayed sets',[arrangePlan(all,'P',new Set(),'back',nOf),run(all,['fl'],'back').r].every(r=>!r.changed&&r.flat.size===0&&r.stayed.size===0));
   }
   t=run([sh('s1',{locked:true}),sh('s2',{})],['s1'],'front');
   ok('arrangePlan: a selection of only locked objects is a no-op with a message',!t.r.changed&&t.r.msg==='Locked objects keep their place',t.r);
   t=run([sh('s1',{locked:true}),sh('s2',{}),sh('s3',{})],['s1','s3'],'back');
   ok('arrangePlan: locked objects in a selection keep their place; the others move',t.B==='s3'&&t.F==='s1,s2'&&!('s1' in t.z),t);
   {const o=[sh('s1',{}),{id:'cov',type:'patch',lines:[1]},sh('s2',{}),{id:'rd',type:'redbox'},{id:'cv2',type:'patch',lines:[1]},sh('s3',{})];
    const all=['front','back','forward','backward'].map(m=>run(o,['s2'],m));
    ok('arrangePlan: covers and redboxes keep their order at the start of the list, and no object is lost or doubled',all.every(a=>a.r.objs.slice(0,3).map(x=>x.id).join()==='cov,rd,cv2'&&a.r.objs.length===o.length&&new Set(a.r.objs).size===o.length),all.map(a=>ids(a.r.objs)));}
   {const o=base();
    ok('arrangePlan: every command keeps each object once, also with several selected',['front','back','forward','backward'].every(m=>{const a=arrangePlan(o,'P',new Set(['s1','k2','a','cm']),m,nOf);return a.objs.length===o.length&&new Set(a.objs).size===o.length;}));}
   ok('arrangePlan: an empty selection is a no-op',!arrangePlan(base(),'P',new Set(),'front',nOf).changed);
   {const tgt=[{id:'cv',type:'patch',lines:[1]},sh('f1',{}),sh('f2',{})],mv=im('m',{},{p:'Q'}),r=dropOnto(tgt,'P',[sh('x',{}),mv]);
    ok('dropOnto: a taken-out image goes in at the bottom of the target page’s front zone, other objects at the end',ids(r)==='cv,m,f1,f2,x'&&ids(tgt)==='cv,f1,f2',ids(r));
    {const bk=im('bk',{z:'back'},{p:'Q'}),own=im('ow',{z:'back'},{p:'P'});dropOnto([],'P',[bk,own]);
     ok('dropOnto: an image from another page loses z back, one of this page keeps it',bk.z===undefined&&own.z==='back');}
    {const bk=im('rt',{z:'back'},{p:'P'}),ids0=new Set(['rt']),onQ=[bk];
     const away=dropOnto([],'Q',onQ);ok('restoreBack: over another page the z is gone, so the image is in that page’s front zone',bk.z===undefined);
     dropOnto([],'P',onQ);restoreBack(onQ,'P',ids0);
     ok('restoreBack: a gesture that comes back to the image’s own page keeps z back, nothing else is added to the object',bk.z==='back'&&Object.keys(bk).sort().join()==='from,h,id,rot,type,w,x,y,z',Object.keys(bk).join());
     const bq=im('rq',{z:'back'},{p:'P'});dropOnto([],'Q',[bq]);restoreBack([bq],'Q',new Set(['rq']));
     ok('restoreBack: one that ends on another page stays in the front zone',bq.z===undefined);}
    ok('dropOnto: on a page with no front objects it goes at the end',ids(dropOnto([sh('k',{z:'back'})],'P',[mv]))==='k,m'&&ids(dropOnto([],'P',[mv]))==='m');}
  }
  {const O={save:1,restore:2,transform:3,paintImageXObject:4,setGState:5},G=imagePlacements([1,5,4,2,4],[[],[[['ca',0.25],['CA',0.25],['BM','multiply']]],['a',1,1],[],['b',1,1]],O);
   ok('an image keeps the opacity and blend mode it was painted with, until the state is restored',G.length===2&&G[0].alpha===0.25&&G[0].blend==='multiply'&&G[1].alpha===1&&G[1].blend==='',G.map(g=>[g.alpha,g.blend]));}
  {const O={...OPS_STANDIN},S=xfNew();
   const st=(f,a)=>xfStep(S,O[f],a||[],O);
   st('save');st('setGState',[[['ca',0.5],['CA',0.25],['BM','multiply']]]);st('transform',[2,0,0,2,10,10]);
   ok('xfStep: tracks the transform, both alphas and the blend mode, and save and restore bring them back',S.ca===0.5&&S.CA===0.25&&S.BM==='multiply'&&S.T.join()==='2,0,0,2,10,10'&&(st('restore'),S.ca===1&&S.CA===1&&S.BM===''&&S.T.join()==='1,0,0,1,0,0'),S);
   ok('xfStep: an operator it does not handle is left alone and reported',xfStep(S,O.moveTo,[0,0],O)===false&&xfStep(S,O.paintImageXObject,['a'],O)===false&&xfStep(S,O.constructPath,[],O)===false);
   const fm=m=>{const X=xfNew();xfStep(X,O.paintFormXObjectBegin,[m,[0,0,1,1]],O);xfStep(X,O.transform,[10,0,0,10,0,0],O);return X.T.join();};
   ok('xfStep: a form matrix as a Float32Array (PDF.js 5) works like an Array (3.11)',fm([2,0,0,2,10,10])===fm(new Float32Array([2,0,0,2,10,10]))&&fm([2,0,0,2,10,10])==='20,0,0,20,10,10',[fm([2,0,0,2,10,10]),fm(new Float32Array([2,0,0,2,10,10]))]);
   ok('xfStep: a form without a matrix keeps the transform, and a form, a group and their ends are balanced',(()=>{const X=xfNew();xfStep(X,O.paintFormXObjectBegin,[null,null],O);xfStep(X,O.beginGroup,[{}],O);xfStep(X,O.transform,[3,0,0,3,0,0],O);xfStep(X,O.endGroup,[],O);xfStep(X,O.paintFormXObjectEnd,[],O);xfStep(X,O.restore,[],O);return X.T.join()==='1,0,0,1,0,0'&&X.st.length===0;})());
   const Q=imagePlacements([O.paintFormXObjectBegin,O.paintImageXObject],[[new Float32Array([2,0,0,2,10,10]),[0,0,1,1]],['a',1,1]],O);
   ok('imagePlacements: an image in a form whose matrix is a Float32Array is placed',Q.length===1&&Q[0].q.join()==='10,12,12,12,10,10,12,10',Q.map(g=>g.q));}
  // --- v1.6.0 step 4b: the path walker and the segment grid, in PDF.js 3.11's and 5's operator lists
  {const O={...OPS_STANDIN};
   /* prims: ['m',x,y] ['l',x,y] ['c',x1,y1,x2,y2,x,y] ['v',x2,y2,x,y] ['y',x1,y1,x,y] ['h'] ['re',x,y,w,h] ['q',cx,cy,x,y] (5 only) */
   const c3=pr=>{const ops=[],nums=[];for(const [k,...a] of pr){if(k==='m') ops.push(O.moveTo);else if(k==='l') ops.push(O.lineTo);else if(k==='c') ops.push(O.curveTo);else if(k==='v') ops.push(O.curveTo2);else if(k==='y') ops.push(O.curveTo3);else if(k==='h') ops.push(O.closePath);else if(k==='re') ops.push(O.rectangle);else throw new Error(k);nums.push(...a);}return [ops,nums,[0,0,0,0]];};
   const c5=pr=>{const d=[];let cx=0,cy=0;for(const [k,...a] of pr){if(k==='m'||k==='l'){d.push(k==='m'?0:1,a[0],a[1]);cx=a[0];cy=a[1];}else if(k==='c'){d.push(2,...a);cx=a[4];cy=a[5];}else if(k==='v'){d.push(2,cx,cy,...a);cx=a[2];cy=a[3];}else if(k==='y'){d.push(2,a[0],a[1],a[2],a[3],a[2],a[3]);cx=a[2];cy=a[3];}else if(k==='q'){d.push(3,...a);cx=a[2];cy=a[3];}else if(k==='h') d.push(4);else if(k==='re') d.push(0,a[0],a[1],1,a[0]+a[2],a[1],1,a[0]+a[2],a[1]+a[3],1,a[0],a[1]+a[3],4);}return new Float32Array(d);};
   const PAINT=['stroke','closeStroke','fill','eoFill','fillStroke','eoFillStroke','closeFillStroke','closeEOFillStroke','endPath'];
   const build=(items,fmt)=>{const fn=[],ar=[];let pend=[];
     for(const [o,a] of items){
       if(o==='path'){if(fmt===3){fn.push(O.constructPath);ar.push(c3(a));}else pend.push(...a);}
       else if(fmt===5&&PAINT.includes(o)){fn.push(O.constructPath);ar.push(pend.length?[O[o],[c5(pend)],null]:[O[o],[null],null]);pend=[];}
       else{if(fmt===3||o!=='clip'||true){fn.push(O[o]);ar.push(a||[]);}}
     }
     return [fn,ar];};
   const walk=(items,fmt,opt,stop)=>{const [fn,ar]=build(items,fmt),st=pathNew(opt);pathWalk(fn,ar,O,st,stop);return st;};
   const rows=st=>{const r=[];for(let i=0;i<st.fl.length;i++) r.push([0,1,2,3].map(j=>+st.out[4*i+j].toFixed(3)).join(',')+':'+st.fl[i]);return r;};
   const both=(items,opt)=>[3,5].map(f=>rows(walk(items,f,opt)));
   const same=(items,opt)=>{const [a,b]=both(items,opt);return a.join('|')===b.join('|')?a:null;};
   const sq=[['m',0,0],['l',10,0],['l',10,5],['l',0,5]];
   ok('pathWalk: a stroked line is a segment with both ends vertices, in 3.11 and 5',JSON.stringify(same([['path',[['m',1,2],['l',4,6]]],['stroke']]))==='["1,2,4,6:3"]',both([['path',[['m',1,2],['l',4,6]]],['stroke']]));
   ok('pathWalk: endPath drops the path, a clip-only path (W n) drops too, and W S strokes it',(()=>{const l=[['path',[['m',0,0],['l',5,5]]]];return same([...l,['endPath']]).length===0&&same([...l,['clip'],['endPath']]).length===0&&same([...l,['clip'],['stroke']]).length===1;})());
   ok('pathWalk: a rectangle (3.11 re) and m l l l h (5) give the same four sides, all vertices',(()=>{const r=same([['path',[['re',2,3,10,5]]],['stroke']]);return !!r&&r.length===4&&r.every(s=>s.endsWith(':3'))&&r.includes('2,3,12,3:3')&&r.includes('2,8,2,3:3');})());
   ok('pathWalk: curve, v and y end where they should, their inside is not a vertex, and 3.11 and 5 agree',(()=>{
     const r=same([['path',[['m',0,0],['c',0,10,10,10,10,0],['v',20,10,20,0],['y',20,-10,30,0]]],['stroke']]);
     if(!r) return false;
     const v=r.filter(s=>s.endsWith(':1')||s.endsWith(':2')||s.endsWith(':3')).length,inner=r.filter(s=>s.endsWith(':0')).length;
     return r.length>=6&&v>=6&&inner>0&&r[0].startsWith('0,0,')&&r[r.length-1].includes(',30,0:');})(),both([['path',[['m',0,0],['c',0,10,10,10,10,0]]],['stroke']]));
   ok('pathWalk: v and y in the middle of a path continue from the right point (a segment after them starts where they end)',(()=>{const r=same([['path',[['m',0,0],['l',10,0],['v',20,10,20,0],['l',30,0]]],['stroke']]);return !!r&&r[r.length-1]==='20,0,30,0:3';})());
   ok('pathWalk: m m l is one segment from the second moveTo',JSON.stringify(same([['path',[['m',1,1],['m',5,5],['l',9,5]]],['stroke']]))==='["5,5,9,5:3"]');
   ok('pathWalk: closing edges: S leaves an open path open, s closes it, f closes every subpath, h closes in the path itself',(()=>{
     const P=[['m',0,0],['l',10,0],['l',10,10]],Q=[...P,['m',20,0],['l',30,0],['l',30,10]];
     return same([['path',P],['stroke']]).length===2&&same([['path',P],['closeStroke']]).length===3&&same([['path',Q],['fill']]).length===6&&same([['path',Q],['closeStroke']]).length===5&&same([['path',[...P,['h']]],['stroke']]).length===3&&same([['path',[['m',0,0],['l',5,5]]],['fill']]).length===1;})());
   ok('pathWalk: two paths in a row do not leak into each other, and a path with only a moveTo is nothing',same([['path',[['m',0,0],['l',1,1]]],['stroke'],['path',[['m',5,5]]],['stroke']]).length===1);
   ok('pathWalk: a 5 path with no points ([null] buffer) is ignored, and a quadratic code 3 is read to its end and the codes after it',(()=>{
     const st=walk([['path',[['m',0,0],['q',5,10,10,0],['l',20,0]]],['stroke']],5),e=walk([['stroke']],5);
     const r=rows(st);return e.fl.length===0&&r.length>=3&&r[r.length-1]==='10,0,20,0:3'&&r[0].startsWith('0,0,')&&st.fl.length>=3;})());
   ok('pathWalk: a path split across save, constructPath and restore keeps its current point (3.11 in a text object)',(()=>{
     const items=[['beginText'],['save'],['path',[['m',10,10]]],['restore'],['save'],['path',[['l',50,10]]],['restore'],['stroke'],['endText']];
     const r=rows(walk(items,3));return JSON.stringify(r)==='["10,10,50,10:3"]';})());
   ok('pathWalk: save, cm and restore move the points, and a form matrix as an Array or a Float32Array is the same',(()=>{
     const base=[['path',[['m',0,0],['l',5,0]]],['stroke']];
     const a=rows(walk([['save'],['transform',[2,0,0,2,10,10]],...base,['restore']],3)),
       f=m=>rows(walk([['paintFormXObjectBegin',[m,[0,0,9,9]]],...base,['paintFormXObjectEnd']],3));
     return a[0]==='10,10,20,10:3'&&f([2,0,0,2,10,10])[0]==='10,10,20,10:3'&&f(new Float32Array([2,0,0,2,10,10]))[0]==='10,10,20,10:3'&&rows(walk([...base],5)).join()==='0,0,5,0:3';})());
   ok('pathWalk: an optional-content group that is hidden, nested in another marked content, hides its paths until its end',(()=>{
     const L=[['path',[['m',0,0],['l',1,0]]],['stroke']],vis=d=>d!=='hid',
       it=[['beginMarkedContentProps',[{name:'Span'},{}]],['beginMarkedContentProps',['OC','hid']],['beginMarkedContent',['X']],...L,['endMarkedContent'],...L,['endMarkedContent'],...L,['endMarkedContent'],...L];
     return [3,5].every(f=>rows(walk(it,f,{vis})).length===2)&&[3,5].every(f=>rows(walk([['beginMarkedContentProps',['OC','ok']],...L,['endMarkedContent']],f,{vis})).length===1)&&rows(walk(it.slice(1,2).concat(L),3)).length===1;})());
   ok('pathWalk: a stroke at CA 0 is skipped, a fill at CA 0 (ca 1) is kept, a fill and stroke only when both are 0',(()=>{
     const L=[['path',[['m',0,0],['l',10,0],['l',10,10]]]],g=(CA,ca)=>['setGState',[[['CA',CA],['ca',ca]]]],n=(p,CA,ca)=>[3,5].map(f=>walk([['save'],g(CA,ca),...L,[p]],f).fl.length).join();
     return n('stroke',0,1)==='0,0'&&n('fill',0,1)==='3,3'&&n('fill',1,0)==='0,0'&&n('fillStroke',0,1)==='3,3'&&n('fillStroke',1,0)==='3,3'&&n('fillStroke',0,0)==='0,0'&&n('stroke',1,0)==='2,2';})());
   ok('pathWalk: segments wholly outside the bounds are dropped, one that crosses them is kept',(()=>{
     const r=rows(walk([['path',[['m',-100,5],['l',-90,5],['l',50,5],['m',500,500],['l',600,600]]],['stroke']],3,{bounds:[0,0,100,100]}));return r.length===1&&r[0]==='-90,5,50,5:3';})());
   ok('pathWalk: with a small cap the walk stops inside one constructPath, truncated, with exactly the cap kept',(()=>{
     const pts=[['m',0,0]];for(let i=1;i<=10;i++) pts.push(['l',i,i*i]);
     return [3,5].every(f=>{const st=walk([['path',pts],['stroke'],['path',[['m',100,100],['l',101,101]]],['stroke']],f,{cap:5});return st.trunc&&st.done&&st.fl.length===5&&rows(st).every(s=>!s.startsWith('100,100'));});})());
   ok('pathWalk: stopping every step and resuming gives the same segments as one pass, in both formats, mid-constructPath too',(()=>{
     const items=[['path',[['m',0,0],['l',10,0],['c',10,5,20,5,20,0],['re',30,0,5,5],['h'],['v',50,5,50,0]]],['stroke'],['save'],['transform',[1,0,0,1,5,5]],['path',[['m',0,0],['l',3,3],['l',3,9]]],['closeStroke'],['restore'],['path',[['m',1,1],['l',2,2]]],['fill']];
     return [3,5].every(f=>{const one=rows(walk(items,f)),[fn,ar]=build(items,f),st=pathNew({every:1});let pauses=0;while(!pathWalk(fn,ar,O,st,()=>{pauses++;return true;})){if(pauses>5000) return false;}
       return pauses>10&&rows(st).join('|')===one.join('|')&&one.length>10;});})());
   ok('pathWalk: a subpath of one curve closed by h or by a fill keeps its closing straight side (the chord)',(()=>{
     const cv=['c',10,5,20,5,20,0],last=it=>{const r=rows(walk(it,3));return r[r.length-1];};
     return [3,5].every(f=>{const hs=rows(walk([['path',[['m',0,0],cv,['h']]],['stroke']],f)),fl=rows(walk([['path',[['m',0,0],cv]],['fill']],f)),op=rows(walk([['path',[['m',0,0],cv]],['stroke']],f));
       return hs[hs.length-1]==='20,0,0,0:3'&&fl[fl.length-1]==='20,0,0,0:3'&&op.length===hs.length-1;});})());
   {const R=(n,seed=7)=>{let s=seed;const r=()=>(s=(s*16807)%2147483647)/2147483647;return Array.from({length:n},()=>[r()*600,r()*800,r()*30-15,r()*30-15]);};
    const mk=(S,flag=3)=>{const F=new Float32Array(S.length*4),fl=new Uint8Array(S.length).fill(flag);S.forEach(([x,y,dx,dy],i)=>{F[4*i]=x;F[4*i+1]=y;F[4*i+2]=x+dx;F[4*i+3]=y+dy;});return {F,fl};};
    const S=R(3000),{F,fl}=mk(S),g=segGrid(F,fl);
    const brute=(x,y,r)=>{let n=0;for(let i=0;i<S.length;i++){const ax=F[4*i],ay=F[4*i+1],ex=F[4*i+2]-ax,ey=F[4*i+3]-ay,L=ex*ex+ey*ey,t=L<1e-12?0:Math.max(0,Math.min(1,((x-ax)*ex+(y-ay)*ey)/L));if(Math.hypot(ax+ex*t-x,ay+ey*t-y)<=r) n++;}return n;};
    let agree=true;const Q=R(150,11);
    for(const [x,y] of Q){const got=gridNear(g,x,y,7).segs.length/4;if(got!==brute(x,y,7)){agree=false;break;}}
    ok('segGrid and gridNear: 150 queries over 3000 random segments give what a brute-force scan gives',agree&&g.gx*g.gy<=65536);
    const V=mk([[10,10,30,0],[100,100,0,0.0001]]),gv=segGrid(V.F,new Uint8Array([2,3]));
    ok('gridNear: only flagged ends are vertices (a curve\u2019s inside is not), the segment is there for edge snapping, and a far query is empty',(()=>{const a=gridNear(gv,10.5,10.5,3),b=gridNear(gv,40.5,10.5,3),c=gridNear(gv,300,300,50);return a.pts.length===0&&a.segs.length===4&&b.pts.join()==='40,10'&&c.segs.length===0&&c.pts.length===0;})());
    {const nb=[-36,-36,636,836],B=mk([...S,[10,10,5,5],[20,20,5,5]]),base=segGrid(B.F,B.fl,nb),O=mk([...S,[0,0,1e6,1e6],[300,300,-1e6,5e5]]),go=segGrid(O.F,O.fl,nb);
     ok('segGrid: with the walk\u2019s bounds, a segment of 1e6 pt among short ones keeps the cell size, and it is still found near its start',go.s<base.s*1.2&&go.gx>=base.gx*0.8&&segGrid(O.F,O.fl).s>1000&&gridNear(go,50,50,3).segs.length>=4);
     const I=mk([...S,[0,0,Infinity,5],[1,1,NaN,2]]),gi=segGrid(I.F,I.fl,nb);
     ok('segGrid: a segment with an end that is not a number is left out, the others stay queryable',gi.s<base.s*1.2&&gridNear(gi,Q[0][0],Q[0][1],7).segs.length/4===brute(Q[0][0],Q[0][1],7)&&(r=>r.segs.every(Number.isFinite)&&r.segs.length/4===brute(0.5,0.5,3))(gridNear(gi,0.5,0.5,3)))}
    const H=mk([[0,0,100,0],[0,0,0,100]]),gh=segGrid(H.F,H.fl);
    ok('gridNear: a long segment is found from every cell it crosses, at cell borders too',[0,7.9,8,8.1,16,40,64,99.9].every(x=>gridNear(gh,x,2,3).segs.length>=4)&&gridNear(gh,50,50,3).segs.length===0);
    const d=gridNear(segGrid(...(()=>{const m=mk([[5,5,10,0],[5,5,0,10],[15,5,0,5]]);return [m.F,m.fl];})()),5,5,2);
    ok('gridNear: a shared vertex is reported once, with both its segments',d.pts.join()==='5,5'&&d.segs.length===8,d);
    ok('segGrid: building in steps (stop at every check) gives the same grid as in one go, an empty list is fine',(()=>{const a=segGridNew(F,fl);let n=0;while(!segGridRun(a,()=>{n++;return true;})){if(n>100000) return false;}const b=segGrid(F,fl),e=segGrid(new Float32Array(0),new Uint8Array(0));return n>0&&a.idx.join()===b.idx.join()&&a.start.join()===b.start.join()&&gridNear(e,0,0,5).segs.length===0;})());}
  }
  {const sq=[0,0,72,0,72,72,0,72],S10={pv:1,pu:'in',rv:10,ru:'ft',prec:2};
   ok('measurement math: lengths, areas, a scale, decimals and separators',near(mLen([0,0,3,4,3,10]),11)&&near(mArea(sq),5184)&&mText('dist',[0,0,72,0],M_DEF)==='1.00 in'&&mText('dist',[0,0,144,0],S10)==='20.00 ft'&&mText('area',sq,S10)==='100.00 ft\u00b2'&&mText('perim',[0,0,72,0,72,72],{...S10,prec:0})==='20 ft'&&mText('dist',[0,0,7200,0],{pv:1,pu:'in',rv:1,ru:'in',prec:1})==='100.0 in'&&mNum(1234567.891,2)==='1,234,567.89'&&mText('dist',[0,0,25.4*72/25.4*10,0],{pv:10,pu:'mm',rv:1,ru:'m',prec:3})!==''&&mScaleStr(S10)==='1 in = 10 ft'&&mScaleStr({pv:2.5,pu:'cm',rv:100,ru:'m'})==='2.5 cm = 100 m',[mText('area',sq,S10),mScaleStr({pv:2.5,pu:'cm',rv:100,ru:'m'})]);
   const c1=mCalib(72,10,'ft','in'),c2=mCalib(3.7795,1.33,'mm','mm');
   ok('v1.4.1: a measurement label is WinAnsi by construction, for every unit and kind (so clean() is enough, no picture)',(()=>{let bad=[];for(const u of Object.keys(M_UNITS)) for(const kind of ['dist','perim','area']) for(const P of [[0,0,72,0,72,72],[0,0,1234567,0,1234567,99999]]){const t=mText(kind,P,{pv:1,pu:'in',rv:1,ru:u,prec:3}),r=stdText(t);if(r.n!==0||r.text!==t) bad.push([u,kind,t]);}return bad.length===0;})(),'');
   ok('a scale set by drawing a known length: one inch drawn as 10 ft, a 1.33 mm line as 1.33 mm',c1.pv===1&&c1.pu==='in'&&near(c1.rv,10)&&c1.ru==='ft'&&mText('dist',[0,0,144,0],{...c1,prec:1})==='20.0 ft'&&near(c2.rv,1.33/(3.7795/(72/25.4)),1e-9)&&mText('dist',[0,0,3.7795,0],{...c2,prec:2})==='1.33 mm',[c1,c2]);
   const sn=mSnap(0,0,10,1),L=mLabelAt('dist',[0,50,100,50]),C=mLabelAt('area',sq);
   ok('a side kept level by Shift, and labels placed above a line and in the middle of an area',near(sn[1],0,1e-9)&&near(sn[0],10,1e-9)&&near(mSnap(0,0,10,9)[0],mSnap(0,0,10,9)[1],1e-9)&&near(L.x,50)&&near(L.y,40)&&near(L.ax,50)&&near(L.ay,50)&&near(C.x,36)&&near(C.y,36)&&mLabel('dist',[0,50,100,50],[5,-20]).y===20&&mLabel('dist',[0,50,100,50],[5,-20]).moved&&!mLabel('dist',[0,50,100,50]).moved,[sn,L,C]);}
   {const R=mRefit([100,100,260,100]),R2=mRefit([10.004,20.006,40,50]),abs=mAbs({x:94,y:94,pts:R.pts}),S=mScaleAbout([0,0,10,20],2,5,10),S2=mScaleAbout([0,0,10,20],2,5,10,3);
   ok('mRefit pads the points\u2019 bounds by 6 and keeps them to 1e-9 (6,6,166,6; box 94, 172 wide; 6,6,35.996,35.994)',R.pts.join()==='6,6,166,6'&&R.x===94&&R.y===94&&R.w===172&&R.h===12&&R2.pts.join()==='6,6,35.996,35.994',[R,R2]);
   ok('mAbs returns the points in page units, mScaleAbout keeps the centre',abs.join()==='100,100,260,100'&&S.join()==='-5,-10,15,30'&&mScaleAbout([5,10],2,5,10).join()==='5,10'&&S2.join()==='-5,-20,15,40',[abs,S,S2]);
   const c=1/72/72,n=mNF(c);
   const kcm=mK({pv:1,pu:'cm',rv:1,ru:'m'});
   ok('mNF keeps ten significant digits (1/72/72 is not 2e-4; 1 cm = 1 m stays exact)',Math.abs(n-c)/c<1e-9&&n===Number(c.toPrecision(10))&&n!==2e-4&&mNF(0.0138888888888889)===0.01388888889&&mNF(kcm)===Number(kcm.toPrecision(10))&&Math.abs(mNF(kcm)-kcm)/kcm<1e-9,[n,kcm]);
   const bx=(x,y,w,h,pts,x2)=>({type:'measure',kind:'dist',x,y,w,h,rot:0,pts,...x2});
   const L0=mLegacy(bx(94,94,172,12,[6,6,166,6])),L1=mLegacy(bx(94,94,300,80,[6,6,166,6])),L2=mLegacy(bx(94,94,172,12,[6,6,166,6],{rot:90,lab:[0,-10]}));
   ok('mLegacy: a right box is left alone; a wider box is refitted unmoved; a turned one keeps what was seen (points and label offset turned)',L0===null&&L1&&L1.P.join()==='100,100,260,100'&&L1.lab==null&&L2&&near(L2.P[0],180,1e-9)&&near(L2.P[1],20,1e-9)&&near(L2.P[2],180,1e-9)&&near(L2.P[3],180,1e-9)&&near(L2.lab[0],10,1e-9)&&near(L2.lab[1],0,1e-9),[L0,L1,L2]);}
  {const op=[0,0,100,0,100,100],cl=[0,0,100,0,100,100,0,0],sq=[0,0,72,0,72,72,0,72];
   ok('mClosed: an area always; a perimeter ending on its first point (4 or more points); an open one, a distance and [P0,P1,P0] are not',mClosed('area',sq)&&mClosed('perim',cl)&&!mClosed('perim',op)&&!mClosed('perim',[0,0,50,0,0,0])&&!mClosed('dist',[0,0,10,0])&&!mClosed('perim',[0,0,100,0,100,100,0,0.5])&&mCorners('perim',cl)===3&&mCorners('perim',op)===3&&mCorners('area',sq)===4&&mCorners('dist',[0,0,5,5])===2);
   const M1=mMoveCorner('perim',op,1,120,10),M0=mMoveCorner('perim',cl,0,-5,-6),Ma=mMoveCorner('area',sq,0,9,9),R1=mRefit(M1);
   ok('mMoveCorner moves one corner and leaves the input alone; corner 0 of a closed perimeter takes its closing point along; mRefit then bounds the move',M1.join()==='0,0,120,10,100,100'&&op.join()==='0,0,100,0,100,100'&&M0.join()==='-5,-6,100,0,100,100,-5,-6'&&mClosed('perim',M0)&&Ma.join()==='9,9,72,0,72,72,0,72'&&R1.x===-6&&R1.w===132&&R1.pts.join()==='6,6,126,16,106,106',[M1,M0,R1]);
   const E=mNearestEdge(op,false,50,-3),E2=mNearestEdge(sq,true,-4,30),E3=mNearestEdge(op,false,-10,-10),E4=mNearestEdge([5,5],false,0,0);
   ok('mNearestEdge: the point on the nearest side, its side and how far along it; a closed path has its closing side; the ends clamp; a lone point has none',E.i===0&&near(E.t,0.5)&&near(E.x,50)&&near(E.y,0)&&near(E.d,3)&&E2.i===3&&near(E2.t,0.583333333,1e-6)&&near(E2.x,0)&&near(E2.y,30)&&near(E2.d,4)&&E3.i===0&&E3.t===0&&near(E3.d,Math.hypot(10,10))&&E4===null,[E,E2,E3]);
   const I1=mInsertCorner('perim',op,50,2,8),I2=mInsertCorner('area',sq,-3,30,8),I3=mInsertCorner('perim',cl,50,50,8),I4=mInsertCorner('perim',op,3,2,8),I5=mInsertCorner('perim',op,50,2,0),I6=mInsertCorner('dist',[0,0,10,0],5,0,8),I7=mInsertCorner('perim',op,0.5,0,0);
   ok('mInsertCorner: a corner on the nearest side (open path, an area\u2019s closing side, a closed perimeter\u2019s closing side); null within the dot radius of a corner, at a side\u2019s end, and for a distance',I1&&I1.P.join()==='0,0,50,0,100,0,100,100'&&I1.i===1&&I2&&I2.P.join()==='0,0,72,0,72,72,0,72,0,30'&&I2.i===4&&I3&&I3.P.join()==='0,0,100,0,100,100,50,50,0,0'&&I3.i===3&&mClosed('perim',I3.P)&&I4===null&&I5&&I6===null&&I7===null,[I1,I2,I3]);
   const RM=[mRemoveCorner('perim',[0,0,10,0,10,10,20,20],1),mRemoveCorner('perim',op,1),mRemoveCorner('perim',[0,0,10,0],0),mRemoveCorner('area',sq,2),mRemoveCorner('area',[0,0,10,0,10,10],1),mRemoveCorner('dist',[0,0,10,0],0),mRemoveCorner('perim',cl,1),mRemoveCorner('perim',op,7)];
   const c4=[0,0,100,0,100,100,0,100,0,0],R4=mRemoveCorner('perim',c4,0),R5=mRemoveCorner('perim',c4,2);
   ok('mRemoveCorner keeps the minimum (an open perimeter 2 corners, a closed one and an area 3, a distance 2); a closed perimeter\u2019s first corner takes its closing point and it closes again on the new first',RM[0].join()==='0,0,10,10,20,20'&&RM[1].join()==='0,0,100,100'&&RM[2]===null&&RM[3].join()==='0,0,72,0,0,72'&&RM[4]===null&&RM[5]===null&&RM[6]===null&&RM[7]===null&&R4.join()==='100,0,100,100,0,100,100,0'&&mClosed('perim',R4)&&R5.join()==='0,0,100,0,0,100,0,0',[RM,R4,R5]);
   const SL=mSetLength([10,20,13,24],10),SZ=mSetLength([5,5,5,5],7);
   ok('mSetLength keeps the first point and sets the length along the line (along +x for a zero-length line)',SL[0]===10&&SL[1]===20&&near(SL[2],16)&&near(SL[3],28)&&SZ[0]===5&&SZ[1]===5&&SZ[2]===12&&SZ[3]===5,[SL,SZ]);
   {const SP=[100,92,200,112],len=(L)=>{const A=mAbs(mRefit(mSetLength(SP,L)));return Math.hypot(A[2]-A[0],A[3]-A[1]);},k1=mK({pv:1,pu:'in',rv:10,ru:'ft'}),k2=mK({pv:1,pu:'in',rv:1,ru:'in'});
   const L2=len(2/k2),L12=len(12/k1),f=(L,k)=>mNum(L*k,4).replace(/\.?0+$/,'');
   ok('a typed length survives mRefit and mAbs (MV37: 2 in on a slanted line reads 2, 12 ft at 1 in = 10 ft reads 12)',Math.abs(L2-144)<1e-6&&f(L2,k2)==='2'&&f(L12,k1)==='12',[L2,L12]);}
   const PL=(s,u)=>mParseLen(s,u);
   ok('mParseLen: units (longest first: mi against m, mm against m), fractions, \u00bd, feet and inches marks, a bare number in the scale\u2019s unit; null for bad strings, zero and negatives',
     PL('12 ft','in')===144&&near(PL('3.5 m','ft'),3.5*M_UNITS.m/M_UNITS.ft,1e-9)&&PL('12 1/2','in')===12.5&&PL('\u00bd','ft')===0.5&&PL('1/2 in','in')===0.5&&PL('12\u00bd','in')===12.5&&near(PL('5mi','m'),5*M_UNITS.mi/M_UNITS.m,1e-6)&&near(PL('5 m','mi'),5*M_UNITS.m/M_UNITS.mi,1e-9)&&PL('5 mm','cm')>0.49&&PL('5 mm','cm')<0.51&&PL("6'",'in')===72&&PL('6"','ft')===0.5&&PL('1,234.5','m')===1234.5&&PL('  7  ','cm')===7&&
     [PL('','in'),PL('abc','in'),PL('0','in'),PL('-3','in'),PL('3 parsecs','in'),PL('1/0','in'),PL('1 2','in'),PL('ft','in'),PL('0 ft','in')].every(x=>x===null),[PL('5mi','m'),PL('12 ft','in')]);
   ok('mParseLen: a comma between digits is the decimal point, proper thousands groups are dropped, any other comma is refused',
     PL('1,5','m')===1.5&&PL('12,5 m','m')===12.5&&PL('1,234','m')===1234&&PL('1,234 1/2 in','in')===1234.5&&PL('1,250','m')===1250&&near(PL('0,250','m'),0.25)&&near(PL('00,123','m'),0.123)&&PL('1,2,3','m')===null&&PL('1,23,4','m')===null&&PL('1 ,5','m')===null&&PL('5,','m')===null,[PL('1,5','m'),PL('1,234','m')]);
   const sqA=mCalibArea(72*72*4,16,'ft','in'),sqL=mCalib(144,4,'ft','in');
   ok('mCalibArea calibrates by the square root: a square drawn 2 in by 2 in answered 16 ft\u00b2 is the scale of a 2 in line answered 4 ft',sqA.pv===1&&sqA.pu==='in'&&sqA.ru==='ft'&&near(sqA.rv,sqL.rv,1e-9)&&near(sqA.rv,2,1e-9),[sqA,sqL]);
   const LB=mLabelBox('dist',[0,50,100,50],null,40),LQ=mLabelBox('dist',[0,50,100,50],[10,5],40,14,90);
   ok('mLabelBox: the label\u2019s rectangle centred where it goes (above a distance, or at its dragged offset); a quarter turn of the page swaps its sides',near(LB.x,30)&&near(LB.y,33)&&LB.w===40&&LB.h===14&&near(LQ.x,50+10-7)&&near(LQ.y,50+23+5-20)&&LQ.w===14&&LQ.h===40,[LB,LQ]);
   const VL=[50,0,50,100],HL=[0,50,100,50],LA=(P,R)=>mLabelAt('dist',P,40,14,R),sqM=[0,0,100,0,100,100,0,100];
   ok('mLabelAt on a turned page: the label goes up on screen (a side level on screen, the left one), clearing the line by half its extent across it plus 3, in the page\u2019s own coordinates',
     near(LA(VL,90).x,50-10)&&near(LA(VL,90).y,50)&&near(LA(HL,90).y,50+23)&&near(LA(HL,90).x,50)&&near(LA(VL,270).x,50+10)&&near(LA(HL,270).y,50-23)&&near(LA(VL,0).x,50+23)&&near(LA(HL,0).y,50-10)&&near(LA(HL,180).y,50+10),
     [LA(VL,90),LA(HL,90),LA(VL,270),LA(HL,270),LA(VL,0),LA(HL,180)]);
   ok('mLabelAt: the defaults keep the old place (10 above a level line), an area\u2019s label ignores size and turn, and mLabel and mLabelBox pass them on',
     near(mLabelAt('dist',HL).y,40)&&near(mLabelAt('area',sqM,40,14,90).x,mLabelAt('area',sqM).x)&&near(mLabelAt('area',sqM,40,14,90).y,mLabelAt('area',sqM).y)&&near(mLabel('dist',VL,[3,4],40,14,90).x,50-10+3)&&near(mLabelBox('dist',VL,null,40,14,90).x,40-7)&&mLabelBox('dist',VL,null,40,14,90).w===14);
   {const S1={pv:1,pu:'in',rv:10,ru:'ft',prec:2,rnd:1},M1={pv:1,pu:'in',rv:100,ru:'m',prec:2,rnd:0.1};
    /* 1 in = 10 ft: 72 page units are 10 ft; 1:100 metric: 1 pt = 100 pt of real length */
    ok('mRound: 1 ft steps at 1 in = 10 ft, 0.1 m steps at a metric scale, a scale object with no rnd, a length that rounds to nothing',near(mRound(100,S1),100.8)&&near(mRound(130,S1),129.6)&&near(mRound(100,{...M_DEF,pv:1,pu:'in',rv:10,ru:'ft'}),100)&&near(mRound(10,{...M1})*mK(M1),Math.round(10*mK(M1)/0.1)*0.1)&&mRound(3,S1)===3&&mRound(0,S1)===0,[mRound(100,S1),mRound(130,S1),mRound(10,M1)]);
    ok('mFrac: ½, ¼, ¾ and reduced a/b, a thousands separator, nothing for a whole number, a carry into the next whole',mFrac(12.5,2)==='12 \u00bd'&&mFrac(1.125,8)==='1 1/8'&&mFrac(1234.25,4)==='1,234 \u00bc'&&mFrac(0.0625,16)==='1/16'&&mFrac(2.75,8)==='2 \u00be'&&mFrac(3,8)==='3'&&mFrac(2.999,8)==='3'&&mFrac(0.5,32)==='\u00bd'&&mFrac(0.3125,32)==='5/16'&&mFrac(0,8)==='0',[mFrac(12.5,2),mFrac(1.125,8),mFrac(1234.25,4),mFrac(0.0625,16)]);
    ok('mDec: the step needs decimals the scale does not show (0.25 with prec 0 shows two), never fewer than prec, none for a whole step',mDec({prec:0,rnd:0.25})===2&&mDec({prec:3,rnd:0.25})===3&&mDec({prec:0,rnd:1})===0&&mDec({prec:1,rnd:0.001})===3&&mDec({prec:2})===2&&mText('dist',[0,0,147.6,0],{pv:1,pu:'in',rv:10,ru:'ft',prec:0,rnd:0.25})==='20.50 ft',[mText('dist',[0,0,147.6,0],{pv:1,pu:'in',rv:10,ru:'ft',prec:0,rnd:0.25})]);
    ok('mRndFor: a step the unit does not offer goes off (in to cm with 1/8), one it offers is kept (mm to cm with 0.1; in with 1/8; ft with 1)',mRndFor('cm',1/8)===0&&mRndFor('in',1/8)===1/8&&mRndFor('ft',1/8)===0&&mRndFor('ft',1)===1&&mRndFor('cm',0.1)===0.1&&mRndFor('mm',0.1)===0.1&&mRndFor('in',0)===0&&mRndFor('in',undefined)===0&&mRndFor('m',3)===0);
    const SF={pv:1,pu:'in',rv:1,ru:'in',prec:2,rnd:1/8},SD={pv:1,pu:'in',rv:10,ru:'ft',prec:0,rnd:0.25};
    ok('mText: inches with a fraction step read as fractions (a length of 2 3/8 in), other steps as decimals at mDec, an area keeps its decimals',mText('dist',[0,0,72*2.375,0],SF)==='2 3/8 in'&&mText('dist',[0,0,72*2.4,0],SF)==='2 3/8 in'&&mText('dist',[0,0,72*2.5,0],{...SF,rnd:1/2})==='2 \u00bd in'&&mText('dist',[0,0,72*2.5,0],{...SF,rnd:1})==='2.50 in'&&mText('dist',[0,0,144,0],SD)==='20.00 ft'&&mText('dist',[0,0,144+3.6,0],SD)==='20.50 ft'&&mText('area',[0,0,72,0,72,72,0,72],{...SF,rnd:1/8})==='1.00 in\u00b2'&&mText('dist',[0,0,72,0],{...SF,rnd:undefined})==='1.00 in'&&mText('dist',[0,0,72*1234.25,0],{...SF,rnd:1/4})==='1,234 \u00bc in',[mText('dist',[0,0,72*2.375,0],SF),mText('dist',[0,0,144+3.6,0],SD)]);
    {const bad=[];
     for(const ru of Object.keys(M_UNITS)) for(const r of [0,...mRndSteps(ru)]) for(const kind of ['dist','perim','area']) for(const len of [0.0625,1234.25,12.5,3,0.999,2.375,100000.125]){
       const sc={pv:1,pu:'in',rv:1,ru,prec:2,rnd:r},P=[0,0,len/mK(sc),0],t=mText(kind,kind==='area'?[0,0,10,0,10,10,0,10]:P,sc);
       if(unsavable(t).length||stdText(t).text!==t||stdText(t).n) bad.push(ru+' '+r+' '+kind+' '+t);}
     ok('every unit, step and kind writes WinAnsi: no cluster the standard fonts lack, and stdText leaves it unchanged',bad.length===0,bad.slice(0,4));}}
   {const D={x:50,y:40,ax:50,ay:50,w:40,h:14,l0:[0,0]},O={xs:[100,200],ys:[300]},sl=(lab,d,sh,ct,o)=>snapLabel(lab,d||D,7,sh,ct,o===undefined?O:o);
    ok('snapLabel: within the threshold of its place the label goes back (lab null), with Ctrl or Meta it stays',sl([3,4]).lab===null&&sl([3,4],D,false,true).lab&&near(sl([3,4],D,false,true).lab[0],3)&&sl([8,0]).lab!==null);
    ok('snapLabel: the label lines up with another edge or centre within the threshold, with a guide; far from any it stays',near(snapLabel([48,-20],D,7,false,false,{xs:[100],ys:[]}).lab[0],50)&&snapLabel([48,-20],D,7,false,false,{xs:[100],ys:[]}).g[0].axis==='x'&&snapLabel([48,-20],D,7,false,false,{xs:[100],ys:[]}).g[0].v===100&&snapLabel([20,-20],D,7,false,false,{xs:[300],ys:[]}).g.length===0&&near(snapLabel([0,-10],D,7,false,false,{xs:[],ys:[300]}).lab[1],-10));
    ok('snapLabel: Ctrl turns the alignment off',snapLabel([48,-20],D,7,false,true,{xs:[100],ys:[]}).g.length===0&&near(snapLabel([48,-20],D,7,false,true,{xs:[100],ys:[]}).lab[0],48));
    const SN=snapLabel([30,-40],D,7,true,false,O),ST=snapLabel([40,-10],D,7,true,false,O),AR=snapLabel([30,-10],{...D,area:true},7,true,false,O),AY=snapLabel([5,-30],{...D,area:true},7,true,false,O);
    ok('snapLabel: Shift keeps the label on the segment\u2019s normal or along it, whichever the pointer went nearer; an area\u2019s keeps to the page axes; no alignment',near(SN.lab[0],0)&&near(SN.lab[1],-40)&&near(ST.lab[0],40)&&near(ST.lab[1],0)&&near(AR.lab[0],30)&&near(AR.lab[1],0)&&near(AY.lab[0],0)&&near(AY.lab[1],-30)&&SN.g.length===0,[SN,ST,AR,AY]);
    const SL=snapLabel([20,-60],{...D,l0:[20,-30]},7,true,false,O);
    ok('snapLabel: Shift works from where the drag started',near(SL.lab[0],20)&&near(SL.lab[1],-60),SL);}
   ok('mLabelAt: a slanted line at any turn puts the label on the up side of the screen',[0,90,180,270].every(R=>{const P=[10,10,60,40],L=mLabelAt('dist',P,40,14,R),a=R*Math.PI/180,c=Math.cos(a),s=Math.sin(a),dx=L.x-L.ax,dy=L.y-L.ay;return dx*s+dy*c<-1e-9;}));}
// --- Snapping (v1.6.0): the picker and the objects' targets
{const A=(id,pts,segs=[])=>({id,pts,segs}),P1=[A('a',[10,10,50,50])],near2=(h,x,y)=>h&&near(h.x,x,1e-6)&&near(h.y,y,1e-6);
 const h1=snapPick([A('p',[100,100]),A('e',[],[0,103,200,103])],102,102,7);
 ok('snapPick: a point within the threshold beats a nearer side',h1&&h1.kind==='pt'&&near2(h1,100,100),h1);
 const h2=snapPick([A('e',[],[0,103,200,103])],50,100,7);
 ok('snapPick: with no point near, the nearest point of a side wins',h2&&h2.kind==='edge'&&near2(h2,50,103)&&h2.seg.length===4,h2);
 ok('snapPick: nothing beyond the threshold',snapPick([A('p',[100,100],[0,120,200,120])],100,108,7)===null&&snapPick([],5,5,7)===null);
 ok('snapPick: the nearest of two points wins, and a side end counts as the side\u2019s nearest point',near2(snapPick([A('p',[10,0,13,0])],12,0,7),13,0)&&near2(snapPick([A('e',[],[0,0,10,0])],20,3,12),10,0));
 ok('snapPick: a zero-length side is no target',snapPick([A('z',[],[5,5,5,5])],5,6,7)===null);
 const hx=snapPick([A('m',[10,10]),A('n',[100,100])],11,11,7,{ex:new Set(['m'])});
 ok('snapPick: the exclusion set leaves a source out (by id), points and sides alike',hx===null&&snapPick([A('m',[],[0,0,100,0])],50,2,7,{ex:new Set(['m'])})===null&&snapPick([A('m',[10,10]),A('n',[12,10])],11,10,7,{ex:new Set(['m'])}).x===12);
 const ray=snapRay(0,0,100,3);
 ok('snapRay: the nearest multiple of 45\u00b0, as a unit vector',near(ray.dx,1)&&near(ray.dy,0)&&near(snapRay(0,0,10,9).dx,Math.SQRT1_2)&&near(snapRay(0,0,-1,-50).dy,-1));
 const hr=snapPick([A('p',[100,4])],100,0,7,{ray});
 ok('snapPick with a ray: a point within the threshold of the ray is projected onto it',hr&&hr.kind==='pt'&&near2(hr,100,0),hr);
 ok('snapPick with a ray: a point too far off the ray, behind its start, or too far along it is no target',snapPick([A('p',[100,9]),A('q',[-20,0]),A('r',[130,0])],100,0,7,{ray})===null);
 const he=snapPick([A('e',[],[60,-40,60,40])],62,0,7,{ray});
 ok('snapPick with a ray: a side crossed within the threshold of the point gives the crossing',he&&he.kind==='edge'&&near2(he,60,0),he);
 ok('snapPick with a ray: a side crossed far from the point, or parallel to the ray, is no target',snapPick([A('e',[],[60,-40,60,40]),A('f',[],[0,2,200,2])],100,0,7,{ray})===null);
 const hd=snapRay(0,0,50,50),hq=snapPick([A('p',[53,47])],50,50,7,{ray:hd});
 ok('snapPick with a 45\u00b0 ray: the projection lies on the diagonal',hq&&near(hq.x,hq.y,1e-9)&&near(hq.x,50,1e-9),hq);
 const rot=objSnapPts({type:'text',x:100,y:100,w:40,h:20,rot:90}),cs=[];for(let i=0;i<8;i+=2) cs.push(rot.pts[i].toFixed(1)+','+rot.pts[i+1].toFixed(1));
 ok('objSnapPts: a turned box gives its true corners (not its bounding box), edge midpoints and centre',cs.join(' ')==='130.0,90.0 130.0,130.0 110.0,130.0 110.0,90.0'&&rot.pts.length===18&&near(rot.pts[16],120)&&near(rot.pts[17],110)&&rot.segs.length===16,[cs,rot.pts.length]);
 const el=objSnapPts({type:'shape',shape:'ellipse',x:0,y:0,w:40,h:20,rot:0}),nt=objSnapPts({type:'note',x:10,y:10,w:20,h:20,rot:0});
 ok('objSnapPts: an ellipse gives only its midpoints and centre, a note only its centre',el.pts.join()==='20,0,40,10,20,20,0,10,20,10'&&el.segs.length===0&&nt.pts.join()==='20,20'&&nt.segs.length===0,[el,nt]);
 const ln=objSnapPts({type:'line',x:0,y:0,w:100,h:2,rot:0});
 ok('objSnapPts: a line gives its ends and middle and its side',near(ln.pts[0],0)&&near(ln.pts[2],100)&&near(ln.pts[4],50)&&ln.segs.length===4,ln);
 ok('objSnapPts: patches and redaction boxes are left out, and so is nothing else of a measurement',objSnapPts({type:'patch',x:0,y:0,w:5,h:5})===null&&objSnapPts({type:'redbox',x:0,y:0,w:5,h:5})===null);
 const mo=objSnapPts({type:'measure',kind:'area',x:0,y:0,w:100,h:100,rot:0,pts:[6,6,96,6,96,96]}),mp=objSnapPts({type:'measure',kind:'perim',x:0,y:0,w:100,h:100,rot:0,pts:[6,6,96,6,96,96,6,6]});
 ok('objSnapPts: an area gives its corners and its closing side; a closed perimeter its corners once',mo.pts.length===6&&mo.segs.length===12&&mp.pts.length===6&&mp.segs.length===12,[mo,mp]);
 const mk=objSnapPts({type:'markup',kind:'hl',x:10,y:20,w:30,h:8,rot:0,q:[[0,0,30,0,0,8,30,8]]}),mk2=objSnapPts({type:'ink',x:0,y:0,w:100,h:100,rot:0,paths:[[0,0,0.5,0.5,1,1]]});
 ok('objSnapPts: a markup\u2019s quad corners, an ink stroke\u2019s points and segments',mk.pts.join()==='10,20,40,20,10,28,40,28'&&mk2.pts.length===6&&mk2.segs.length===8,[mk,mk2]);
 const big=[];for(let i=0;i<3000;i++) big.push(i/3000,0.5);const bk=objSnapPts({type:'ink',x:0,y:0,w:100,h:100,rot:0,paths:[big]});
 ok('objSnapPts: a long stroke is thinned to a cap of points, keeping its last one',bk.pts.length<=2*(SNAP_INK_CAP+1)&&near(bk.pts[bk.pts.length-2],100*(2999/3000),0.01)&&bk.segs.length===2*(bk.pts.length/2-1)*2,[bk.pts.length,bk.segs.length]);
 const sc=snapCropSet({x:10,y:20,w:100,h:50});
 ok('snapCropSet: the crop\u2019s corners and midpoints, and its four sides',sc.pts.length===16&&sc.segs.length===16&&sc.pts[0]===10&&sc.pts[1]===20&&near(sc.pts[8],60),sc);
 const tp=snapTextPts([{key:'a',ux0:10,ux1:50,uy:100,asc:0.8,desc:0.2,size:10,ang:0},{key:'b',ux0:0,ux1:5,uy:0,asc:1,desc:0,size:1,ang:0}],new Set(['b']));
 ok('snapTextPts: the ends of the baseline, ascender and descender lines, leaving out a line under edit',tp.length===12&&tp.slice(0,4).join()==='10,100,50,100'&&tp.slice(4,8).join()==='10,92,50,92'&&tp.slice(8).join()==='10,102,50,102',tp);
 const ro=snapTextPts([{key:'a',ux0:0,ux1:10,uy:0,asc:0,desc:0,size:1,ang:90}]);
 ok('snapTextPts: a turned line\u2019s ends turn with it',near(ro[2],0)&&near(ro[3],10),ro);
 const sq=[0,0,100,0,100,100,0,100],o4=snapOwn('area',sq,2),o5=snapOwn('area',sq,0);
 ok('snapOwn: a dragged corner\u2019s targets leave out its neighbours along the sides (a square\u2019s corner 2 keeps only corner 0), and the sides not touching it',o4.pts.join()==='0,0'&&o4.segs.join()==='0,0,100,0,0,100,0,0'&&o5.pts.join()==='100,100'&&o5.segs.join()==='100,0,100,100,100,100,0,100',[o4,o5]);
 const cl=snapOwn('perim',[0,0,100,0,100,100,0,0],0),op=snapOwn('perim',[0,0,100,0,100,100,50,150],3),op1=snapOwn('perim',[0,0,100,0,100,100,50,150],1);
 ok('snapOwn: a closed perimeter\u2019s corner 0 is its closing point too (both sides touching it are left out); an open one\u2019s ends stay targets of each other; a distance gives nothing',cl.pts.join()===''&&cl.segs.join()==='100,0,100,100'&&op.pts.join()==='0,0,100,0'&&op1.pts.join()==='50,150'&&snapOwn('dist',[0,0,5,5],0)===null,[cl,op,op1]);
 ok('snapOwn while drawing: the first corner only once three are placed',snapOwn('area',[1,2,3,4],0,true)===null&&snapOwn('area',[1,2,3,4,5,6],0,true).pts.join()==='1,2'&&snapOwn('perim',[1,2,3,4],0,true)===null);
 ok('snapPick marks a hit on the drawing\u2019s own first corner as closing, and no other hit',snapPick([snapOwn('area',[1,2,3,4,5,6],0,true)],2,3,5).close===true&&snapPick([{id:'a',pts:[1,2],segs:[]}],2,3,5).close===false)
 const sqA=[0,0,100,0,100,100,0,100],av=snapAvoid('area',sqA,2),srcA=[snapOwn('area',sqA,2)],nA=(x,y,o)=>{const h=snapPick(srcA,x,y,7,{avoid:av,...o});return !h||!(Math.abs(h.x-100)<0.5&&Math.abs(h.y)<0.5);};
 ok('snapPick with avoid: a dragged corner dropped near its neighbour (an end of a kept side) is not put on it',nA(100,5)&&nA(103,3)&&nA(101,1)&&snapPick(srcA,100,5,7,{}).x===100&&snapPick(srcA,100,5,7,{}).y===0);
 const vp=[{id:null,pts:[100,0,103,3],segs:[]}],vh=snapPick(vp,101,1,7,{avoid:av});
 ok('snapPick with avoid: a point source at a neighbour is skipped and a second point 3 units off still snaps',vh&&vh.x===103&&vh.y===3&&snapPick(vp,100,0,7,{avoid:[100,0]}).x===103);
 const rr=snapPick(srcA,100,3,7,{ray:{x:100,y:0,dx:0,dy:1},avoid:av});
 ok('snapPick with avoid: the ray from a neighbour does not return the neighbour',!rr||!(Math.abs(rr.x-100)<0.5&&Math.abs(rr.y)<0.5),[rr]);
 const opn=[0,0,100,0,100,100,50,150],ap=snapAvoid('perim',opn,3);
 ok('snapPick with avoid: an open perimeter\u2019s end still snaps onto its start',snapPick([snapOwn('perim',opn,3)],1,1,7,{avoid:ap}).x===0&&snapAvoid('perim',opn,0).join()==='100,0');
 const tri=[0,0,100,0,50,80],ss=a=>[...a].sort().join(),o3=snapOwn('perim',tri,2),av3=snapAvoid('perim',tri,2);
 ok('an open perimeter with 3 corners: its two ends are neighbours of each other (never snapped onto each other, each avoids the other); with 4 corners or 2 nothing changes',ss(snapNear('perim',false,3,2))==='0,1'&&ss(snapNear('perim',false,3,0))==='1,2'&&ss(snapNear('perim',false,3,1))==='0,2'&&snapNear('perim',false,4,3).join()==='2'&&snapNear('perim',false,2,1).join()==='0'&&o3.pts.length===0&&o3.segs.join()==='0,0,100,0'&&av3.length===4&&ss(av3)==='0,0,0,100'&&!(()=>{const h=snapPick([o3],1,1,7,{avoid:av3});return h&&Math.hypot(h.x,h.y)<0.5;})(),[o3,av3]);
 ok('snapAvoid: the corners next to i (an area wraps, a closed perimeter wraps over its corners, an open one only has i-1 and i+1 that exist, a distance its other end)',snapAvoid('area',sqA,0).join()==='100,0,0,100'&&snapAvoid('perim',[0,0,100,0,100,100,0,0],0).join()==='100,0,100,100'&&ap.join()==='100,100'&&snapAvoid('dist',[0,0,5,5],0).join()==='5,5'&&snapAvoid('dist',[0,0,5,5],1).join()==='0,0');
 ok('snapPick with a distance\u2019s avoid: the other end is never returned, by a point or by a ray from it',(()=>{const av=snapAvoid('dist',[0,0,5,5],1),f=h=>!h||Math.hypot(h.x,h.y)>=0.5;return f(snapPick([{id:null,pts:[0,0],segs:[]}],1,1,7,{avoid:av}))&&f(snapPick([{id:null,pts:[0,0],segs:[]}],1,0,7,{avoid:av,ray:{x:0,y:0,dx:1,dy:0}}));})());
}
  if(!process.env.FOLIO_DJ) SKIP('DejaVu Sans Mono'); else {const fs=require('fs'),dj=new Uint8Array(fs.readFileSync(process.env.FOLIO_DJ)),I=sfInfo(dj),tr=sfTrim(dj),T0=sfTables(dj),T1=sfTables(sfBuild(T0));
   ok('a font file’s family, style, PostScript name, outlines and embedding',I.family==='DejaVu Sans Mono'&&I.st==='r'&&I.ps==='DejaVuSansMono'&&I.glyf&&!I.cff&&I.embed&&!I.bitmap,I);
   ok('a font rebuilt table by table, and trimmed, still has every glyph',Object.keys(T0).sort().join()===Object.keys(T1).sort().join()&&Object.keys(T0).every(t=>t==='head'||T0[t].length===T1[t].length&&T0[t].every((v,i)=>v===T1[t][i]))&&tr.length<dj.length&&ttfParse(tr).ng===ttfParse(dj).ng&&!sfTables(tr).GSUB&&sfInfo(tr).family==='DejaVu Sans Mono',[dj.length,tr.length]);
   const ttc=process.env.FOLIO_TTC?sfFonts(new Uint8Array(fs.readFileSync(process.env.FOLIO_TTC))):[];
   if(!process.env.FOLIO_TTC) SKIP('a .ttc: DejaVu Sans Mono and Bold, and fontTools'); else ok('each font in a .ttc collection, as a font of its own',ttc.length===2&&sfInfo(ttc[0]).st==='r'&&sfInfo(ttc[1]).st==='b'&&sfInfo(ttc[1]).family==='DejaVu Sans Mono'&&ttfParse(ttc[1]).ng>100,ttc.map(b=>sfInfo(b).st));
   const a=pdfFam('ABCDEF+Calibri,Bold'),b2=pdfFam('TimesNewRomanPS-BoldItalicMT'),c=pdfFam('Calibri-Light'),d=pdfFam('AAAAAA+DejaVuSansMono');
   ok('PDF font names to families and styles, matched like the font’s own family name',a.key==='calibri'&&a.bold&&!a.italic&&b2.key==='timesnewroman'&&b2.bold&&b2.italic&&c.key==='calibrilight'&&!c.bold&&d.key===sfKey('DejaVu Sans Mono')&&sfKey('Times New Roman')==='timesnewroman'&&pdfFam('ArialMT').key==='arial',[a,b2,c,d]);}
  {const F=[{id:'a',name:'Arial'},{id:'c',name:'Consolas'},{id:'g',name:'Georgia'},{id:'b',name:'Bahnschrift'}];
   const R=fontOrder(F,['g','c'],['b'],'recent').map(f=>f.id).join(),Z=fontOrder(F,['g','c'],['b'],'az').map(f=>f.id).join();
   ok('the font chooser: favorites first, then recently used (or A to Z), and recent use moves a font to the front',R==='b,g,c,a'&&Z==='b,a,c,g'&&fontOrder([{id:'s',name:'Sans',group:'Built in'},{id:'u',name:'Zed',group:'Your fonts'},{id:'p',name:'Pdf',group:'This PDF'},{id:'c',name:'Carlito',group:'Built in'}],['c'],[],'recent').map(f=>f.id).join()==='c,p,u,s'&&mruPush(['x','y','z'],'y').join()==='y,x,z'&&mruPush([],'q').join()==='q'&&mruPush(Array.from({length:12},(_,i)=>'f'+i),'n').length===12,[R,Z]);}
  if(!process.env.FOLIO_LM) SKIP('Latin Modern'); else {const fs=require('fs'),lm=new Uint8Array(fs.readFileSync(process.env.FOLIO_LM)),I=sfInfo(lm),tr=sfTrim(lm);
   ok('a PostScript-outline (CFF) font: its family and outlines, still an OpenType file when trimmed, keyed by glyph names',I.family==='LM Roman 10'&&I.typo==='Latin Modern Roman'&&I.cff&&!I.glyf&&!I.cff2&&sfTag(tr,0)==='OTTO'&&!!sfTables(tr)['CFF ']&&ttfParse(tr).ng===ttfParse(lm).ng&&cffCids(sfTables(lm)['CFF '])===null,I);
   const cv=cffToCID(sfTables(lm)['CFF ']),ci=cv&&cffCids(cv),T2=sfTables(lm);if(cv) T2['CFF ']=cv;const lm2=sfBuild(T2,0x4F54544F),ng=ttfParse(lm).ng;
   ok('a name-keyed CFF rewritten as CID-keyed: a CID for every glyph, equal to its glyph id, and the font still reads',!!ci&&ci.length===ng&&ci.every((v,i)=>v===i)&&ttfParse(lm2).ng===ng&&sfInfo(lm2).family==='LM Roman 10'&&cffToCID(cv)===cv,[ci&&ci.length,ng]);
   const otc=process.env.FOLIO_OTC?sfFonts(new Uint8Array(fs.readFileSync(process.env.FOLIO_OTC))):[];
   if(!process.env.FOLIO_OTC) SKIP('an .otc: Latin Modern and fontTools'); else ok('each font of a PostScript collection (.otc), as an OpenType file of its own',otc.length===2&&otc.every(b=>sfTag(b,0)==='OTTO'&&sfInfo(b).cff)&&sfInfo(otc[0]).st==='r'&&sfInfo(otc[1]).st==='b',otc.map(b=>sfInfo(b).st));
  }
  if(!process.env.FOLIO_CIDF) SKIP('the CID test font: Unifont sample and fontTools'); else {const fs=require('fs');
   const U=new Uint8Array(fs.readFileSync(process.env.FOLIO_CIDF)),C=cffCids(sfTables(U)['CFF ']),X=JSON.parse(process.env.FOLIO_CIDS||'[]');
   ok('a CID-keyed CFF font: each glyph’s CID, from its charset',!!C&&X.length>3&&X.every(([g,c])=>C[g]===c),[X.slice(0,5),C&&X.slice(0,5).map(([g])=>C[g])]);
   const T3=sfTables(U),I3=cffIdentity(T3['CFF ']),ng3=ttfParse(U).ng;let U3=null;if(I3){T3['CFF ']=I3;U3=sfBuild(T3,0x4F54544F);}
   const I4=I3&&cffCids(I3);
   ok('a CID-keyed CFF whose CIDs differ from its glyph ids, rewritten with the identity charset: a CID equal to the glyph id for every glyph, the glyphs and the font still read, and an identity font comes back unchanged',!!I4&&I4.length===C.length&&I4.every((v,g)=>v===g)&&ttfParse(U3).ng===ng3&&sfInfo(U3).family===sfInfo(U).family&&cffIdentity(I3)===I3,[I4&&I4.length,C&&C.length,ng3]);
   /* a font labelled Adobe-Japan1-6 (CIDCount 23058, made by tests/mkcidfont.py) comes back Adobe-Identity-0, CIDCount the glyph count, with the same glyphs by glyph id */
   if(!process.env.FOLIO_CIDJ) SKIP('cffIdentity on a font labelled Adobe-Japan1: fontTools'); else {
    const J=new Uint8Array(fs.readFileSync(process.env.FOLIO_CIDJ)),TJ=sfTables(J),cj=TJ['CFF '],ngj=ttfParse(J).ng;
    const roc=b=>{const k=cffKit(b),ni=k.idx(b[2]),ti=k.idx(ni.end),si=k.idx(ti.end),d=k.dict(ti.off[0],ti.off[1]),r=d.find(x=>x.op===1230),cc=d.find(x=>x.op===1234),cs=d.find(x=>x.op===17),str=i=>i<391?'#'+i:String.fromCharCode(...si.items[i-391]),ci=k.idx(cs.vals[0]);return {ros:r.vals.length===3?[str(r.vals[0]),str(r.vals[1]),r.vals[2]].join('-'):'?',cc:cc&&cc.vals[0],ch:ci.items.map(x=>Array.from(x).join())};};
    const before=roc(cj),IJ=cffIdentity(cj),aj=IJ&&cffCids(IJ),after=IJ&&roc(IJ);
    let okj=before.ros==='Adobe-Japan1-6'&&before.cc===23058&&!!IJ&&IJ!==cj&&after.ros==='Adobe-Identity-0'&&after.cc===ngj&&!!aj&&aj.every((v,g)=>v===g)&&after.ch.length===ngj&&before.ch.length===ngj&&after.ch.every((v,g)=>v===before.ch[g]);
    if(IJ){const T6=sfTables(J);T6['CFF ']=IJ;okj=okj&&ttfParse(sfBuild(T6,0x4F54544F)).ng===ngj;}
    ok('cffIdentity writes ROS Adobe-Identity-0 and CIDCount = glyph count when it renumbers a font labelled Adobe-Japan1-6, and every glyph keeps its outline by glyph id',okj,[before.ros,before.cc,after&&after.ros,after&&after.cc]);}}
  {const L=[{key:'calibrilight',keys:['calibrilight','calibri'],psk:'calibrilight'},{key:'calibri',keys:['calibri'],psk:'calibri'},{key:'lmroman10',keys:['lmroman10','latinmodernroman'],psk:'lmroman10regular'}];
   ok('a PDF font finds the user font it stands for: by PostScript name, then by family (a font’s own before its other names)',pdfMatch('ABCDEF+Calibri-Light',L)==='calibrilight'&&pdfMatch('Calibri,Bold',L)==='calibri'&&pdfMatch('LMRoman10-Regular',L)==='lmroman10'&&pdfMatch('AAAAAA+LatinModernRoman',L)==='lmroman10'&&pdfMatch('Arial',L)===null&&fontKeys({family:'Calibri Light',typo:'Calibri',ps:'Calibri-Light'}).keys.join()==='calibrilight,calibri');}
  ok('a watermark fits the page along its angle',near(wmFit(3,612,792,0),146.88,0.01)&&near(wmFit(3,612,792,45),0.72*612*Math.SQRT2/3,0.01)&&near(wmFit(100,612,792,0),6)&&wmFit(0.01,612,792,0)<=0.45*792/1.2+1e-9);
  {
    const m0=ocrMap(0,100,200),m90=ocrMap(90,100,200),m180=ocrMap(180,100,200),m270=ocrMap(270,100,200);
    ok('OCR: points of the page as shown map back to the unturned page, directions too',JSON.stringify([m0.pt(10,20),m90.pt(50,10),m180.pt(10,20),m270.pt(50,10),m90.dir(1,0),m270.dir(1,0)])===JSON.stringify([[10,20],[10,150],[90,180],[90,50],[0,-1],[-0,1]]));
    const B=[{paragraphs:[{lines:[{bbox:{x0:20,y0:40,x1:220,y1:80},baseline:{x0:20,y0:76,x1:220,y1:76},rowAttributes:{rowHeight:40},words:[{text:'Hello',confidence:91.6,bbox:{x0:20,y0:40,x1:110,y1:80}},{text:' ',confidence:0,bbox:{x0:111,y0:40,x1:112,y1:80}},{text:'world',confidence:88,bbox:{x0:130,y0:40,x1:220,y1:80}}]}]}]}];
    const L=ocrLines(B,2,ocrMap(0,1000,1000)),L9=ocrLines(B,2,ocrMap(90,1000,1000));
    ok('OCR: tesseract.js blocks become lines of words in page units (baseline start, length, confidence), blank words left out',JSON.stringify(L)===JSON.stringify([{a:0,s:20,w:[['Hello',10,38,45,92],['world',65,38,45,88]]}]),L);
    ok('OCR: on a page turned 90°, the words run up the unturned page',L9[0].a===-90&&L9[0].w[0][1]===38&&L9[0].w[0][2]===490,L9);
    const I=ocrItems([{a:0,s:10,w:[['ab',10,50,20,90],['cd',40,50,15,80]]}],[0,0,612,792]),I2=ocrItems([{a:0,s:10,w:[['ab',10,50,20,90]]}],[0,0,612,792],'folio-ocr-o');
    ok('OCR: lines become PDF.js text items, each word with its space up to the next word but at most half its size past the word',I.length===2&&I[0].str==='ab '&&I[0].width===25&&JSON.stringify(I[0].transform)===JSON.stringify([10,0,0,10,10,742])&&I[1].str==='cd'&&I[1].hasEOL&&I[1].width===15&&I[0].fontName==='folio-ocr'&&I2[0].fontName==='folio-ocr-o',I);
    const J2=ocrItems([{a:0,s:10,w:[['ab',10,50,20,90],['cd',200,50,15,80]]}],[0,0,612,792]),K=ocrItems([{a:0,s:10,w:[['ab',10,50,20,90],['cd',32,50,15,80]]}],[0,0,612,792]);
    ok('OCR: a long gap leaves the item half an em past the word, a short one up to the next word',J2[0].width===25&&K[0].width===22,[J2[0].width,K[0].width]);
    const C=new Map(),hx=ocrHex('a\u00e9\u{1F600}a',C),cm=ocrCMap(C);
    ok('OCR: saved text has a code per character; its ToUnicode CMap maps them back (astral characters as surrogate pairs)',hx==='0001000200030001'&&C.size===3&&/<0003> <d83dde00>/.test(cm)&&/3 beginbfchar/.test(cm),[hx,cm]);
    ok('OCR: Tz stretches half-em glyphs to a word\u2019s length',ocrTz(30,3,10)===200&&ocrTz(5,0,10)===100);
    ok('OCR: a word\u2019s box as a quad, as redaction compares them',JSON.stringify(ocrQuad({a:0,s:10},['w',10,50,20,90]))===JSON.stringify([10,42,30,42,10,52,30,52]));
    const gz=new Uint8Array(2000),td=new Uint8Array(2000),zip=new Uint8Array(2000);gz[0]=31;gz[1]=139;td[0]=24;zip[0]=80;zip[1]=75;zip[2]=3;zip[3]=4;
    const G0=[100,100,200,100,0,0,0,1,1,0,0,'a'],LL=[{a:0,s:10,o:'i',w:[['ab',150,130,20,90]]}],at=g=>id=>id==='i'?g:null;
    ok('OCR: an image’s map from its whole picture to the page, and its inverse',JSON.stringify(ocrAff(G0))===JSON.stringify([200,0,-0,100,100,100])&&JSON.stringify(ocrMul(ocrAff(G0),ocrInv(ocrAff(G0))).map(ocrR))===JSON.stringify([1,0,0,1,0,0]));
    const mv=ocrLiveLines(LL,{i:G0},at([110,120,200,100,0,0,0,1,1,0,0,'a'])),sz=ocrLiveLines(LL,{i:G0},at([100,100,400,200,0,0,0,1,1,0,0,'a'])),rt=ocrLiveLines(LL,{i:G0},at([100,100,200,100,90,0,0,1,1,0,0,'a']));
    ok('OCR: words over an image follow it when it moves, grows (length and size too) and turns',JSON.stringify(mv)===JSON.stringify([{a:0,s:10,o:'i',w:[['ab',160,150,20,90]],li:0,wi:[0]}])&&JSON.stringify(sz[0].w[0])===JSON.stringify(['ab',200,160,40,90])&&sz[0].s===20&&rt[0].a===90&&rt[0].w[0][1]===220&&rt[0].w[0][2]===100,[mv,sz,rt]);
    ok('OCR: and go when it’s deleted, its picture replaced, or the words cropped out; an unchanged image keeps them as stored',ocrLiveLines(LL,{i:G0},at(null)).length===0&&ocrLiveLines(LL,{i:G0},at([...G0.slice(0,11),'b'])).length===0&&ocrLiveLines(LL,{i:G0},at([200,100,100,100,0,0.5,0,0.5,1,0,0,'a'])).length===0&&ocrLiveLines(LL,{i:G0},at(G0))[0].w[0][1]===150);
    const ow=ocrOwn([{a:0,s:10,w:[['in',10,20,10,90],['out',300,20,10,90]]}],[{id:'i1',x:0,y:0,w:100,h:100,rot:0}]);
    ok('OCR: a recognized line is split into the words over an image (kept with it) and the rest',JSON.stringify(ow)===JSON.stringify([{a:0,s:10,o:'i1',w:[['in',10,20,10,90]]},{a:0,s:10,w:[['out',300,20,10,90]]}])&&ocrIn({x:0,y:0,w:100,h:20,rot:90},50,-20)&&!ocrIn({x:0,y:0,w:100,h:20,rot:0},50,-20),ow);
    const mk=deg=>{const W=800,H=600,g=new Uint8Array(W*H).fill(255),t=Math.tan(deg*Math.PI/180);for(let k=0;k<11;k++) for(let x=40;x<760;x++){if(((x/14)|0)%6===5) continue;const y0=Math.round(40+48*k+(x-400)*t);for(let y=y0;y<y0+12;y++) if(y>=0&&y<H) g[y*W+x]=0;}return g;};
    const s3=ocrSkew(mk(3),800,600),sm2=ocrSkew(mk(-2),800,600),s0=ocrSkew(mk(0),800,600),hs=new Uint32Array(256);hs[20]=100;hs[230]=900;
    ok('OCR: a page’s tilt is measured from its lines of text (clockwise as seen is positive); a blank page has none',Math.abs(s3-3)<=0.1&&Math.abs(sm2+2)<=0.1&&Math.abs(s0)<0.1&&ocrSkew(new Uint8Array(800*600).fill(255),800,600)===0,[s3,sm2,s0]);
    ok('OCR: Otsu’s threshold falls between ink and paper',ocrOtsu(hs,1000)>=20&&ocrOtsu(hs,1000)<230);
    ok('OCR: language files are recognized (gzip, or a traineddata header)',ocrDataOk(gz)&&ocrDataOk(td)&&!ocrDataOk(zip)&&!ocrDataOk(new Uint8Array(10)));
    /* v1.9.1 H1c: a gzip file is checked by unzipping it (the fake one has the magic bytes and filler) */
    LATER.push((async()=>{
      const zl=require('zlib'),hd=Buffer.from([24,0,0,0]),good=new Uint8Array(zl.gzipSync(Buffer.concat([hd,require('crypto').randomBytes(4000)]))),other=new Uint8Array(zl.gzipSync(Buffer.concat([Buffer.from([0x50,0x4b,3,4]),require('crypto').randomBytes(4000)]))),cut=good.slice(0,Math.floor(good.length/2)),fake=new Uint8Array(5000).fill(9);fake[0]=31;fake[1]=139;fake[2]=8;
      const rg=await ocrDataCheck(good),rf=await ocrDataCheck(fake),rt=await ocrDataCheck(td),rz=await ocrDataCheck(new Uint8Array(10)),rc=await ocrDataCheck(cut),ro=await ocrDataCheck(other);
      ok('OCR: language data is checked before it is kept: a gzip file must unzip (a fake or a cut one is refused); a traineddata header passes as before',rg&&!rf&&!rc&&rt&&!rz,[rg,rf,rc,rt,rz]);
      ok('OCR: a gzip of other data is refused: what it unzips to must start as a traineddata file does (a count of 1 to 64)',rg&&!ro,[rg,ro]);
    })());
  }
  const T0=wmTm(306,396,0,100,50,0.9,0.2),T9=wmTm(306,396,90,100,50,0.9,0.2);
  ok('a watermark line centred on the page, level and turned',[1,0,0,1,256,378.5].every((x,i)=>near(T0[i],x,1e-9))&&[0,1,-1,0,323.5,346].every((x,i)=>near(T9[i],x,1e-9)),[T0,T9]);
 }
 ok('a line split by font: the PDF’s, the twin, a standard one',JSON.stringify(txRuns('45!',10,I,T,()=>3).map(r=>[r.k,r.s,Math.round(r.w*100)/100]))==='[["own","4",5.07],["twin","5",5],["std","!",3]]');
}
// --- Header and footer (stage 4 part 9)
{const hf={pages:'',start:1,bates:{prefix:'ABC',start:7,digits:4}};
 ok('header and footer text',hfText('Page {page} of {pages}',2,9,hf,'')==='Page 3 of 9'&&hfText('{bates}',0,9,hf,'')==='ABC0007'&&hfText('{bates}',4,9,{...hf,pages:'3-'},'')==='ABC0009'&&hfText('{date}',0,1,hf,'Oct 8, 2026')==='Oct 8, 2026');
 ok('page ranges',hfPages('1-3, 5',9).join()==='0,1,2,4'&&hfPages('',3).join()==='0,1,2'&&hfPages('7-',8).join()==='6,7'&&hfPages('x',3).join()==='');
 ok('page ranges: spaces and en or em dashes around a dash',hfPages('2 - 5',20).join()==='1,2,3,4'&&hfPages('2–5',20).join()==='1,2,3,4'&&hfPages('1 -3',9).join()==='0,1,2'&&hfPages('7 -',8).join()==='6,7'&&hfPages('2 — 3, 6',9).join()==='1,2,5');
 const P0={w:612,h:792,rot0:0,rot:0,crop:null},a=dispToNative(P0,10,20),b=dispToNative({...P0,rot:90},10,20),c=dispToNative({...P0,crop:{x:50,y:60,w:300,h:400}},10,20);
 ok('points on the page as shown, in page units',a.x===10&&a.y===20&&b.x===20&&b.y===782&&c.x===60&&c.y===80,[a,b,c]);
}
// --- Names for copies of fields, and a duplicated page's own fields
ok('names for copies',dupName('Text1',new Set())==='Text1_2'&&dupName('Text1_2',new Set())==='Text1_3'&&dupName('a',new Set(['a_2','a_3']))==='a_4');
{const P={id:'p1',src:'s1',si:0,objs:[]},C=clonePage(P),B=clonePage({id:'p2',src:null,objs:[]});ok('a copy of a PDF page gets fields of its own',!!C.fdup&&C.fdup!==clonePage(P).fdup&&B.fdup===undefined&&P.fdup===undefined);}

// --- Page clipboard (v1.5.1): namespaces, records, rewrite, renames, links; none changes its arguments
{const J=v=>JSON.stringify(v),fz=v=>J(v);
 let n=0;const mk=()=>'d_new'+(n++);
 ok('pcKey is fkey’s format',pcKey('s1','Name','')==='s1:Name'&&pcKey('s1','Name','d_3')==='s1:Name@d_3');
 {const pg=[{id:'p1',src:'s1',fdup:'',objs:[]}],dest={pages:[],keys:[]},b=J([pg,dest]);
  ok('namespace: a new source keeps its namespace',pcNs(pg,dest,mk).get('s1|')===''&&J([pg,dest])===b);}
 {const pg=[{id:'p1',src:'s1',objs:[]},{id:'p2',src:'s1',objs:[]},{id:'p3',src:'s1',fdup:'d_9',objs:[]}],dest={pages:[{id:'q',src:'s1',objs:[]}],keys:[]},b=J([pg,dest]),m=pcNs(pg,dest,mk);
  ok('namespace: a reused source with a destination page of the same namespace gets ONE fresh one for the pages that shared it; another namespace stays',m.get('s1|')&&m.get('s1|')!==''&&m.get('s1|')===pcNs(pg,dest,()=>m.get('s1|')).get('s1|')&&m.get('s1|d_9')==='d_9'&&m.size===2&&J([pg,dest])===b);}
 ok('namespace: a stale typed value of a deleted page forces a fresh one',pcNs([{src:'s1',fdup:'d_4'}],{pages:[],keys:['s1:Name@d_4']},mk).get('s1|d_4')!=='d_4'
   &&pcNs([{src:'s1'}],{pages:[],keys:['s1:Name']},mk).get('s1|')!==''&&pcNs([{src:'s1'}],{pages:[{src:'s1',fdup:'d_4'}],keys:['s1:Name@d_4','s2:Name']},mk).get('s1|')===''&&pcNs([{src:'s1'}],{pages:[{src:'s1',fdup:'dk3f9a1x7q'}],keys:['s1:Name@dk3f9a1x7q']},mk).get('s1|')===''&&pcNs([{src:'s1'}],{pages:[{src:'s1',fdup:'dk3f9a1x7q'}],keys:['s1:Name@dk3f9a1x7q','s1:Other']},mk).get('s1|')!==''
   &&pcNs([{src:'s1'}],{pages:[],keys:['s1:x@dogs']},mk).get('s1|')!==''&&pcNs([{src:'s1'}],{pages:[{src:'s1',fdup:'d_4'}],keys:['s1:x@dogs','s1:Name@d_4']},mk).get('s1|')!==''
   &&pcNs([{src:'s1',fdup:'d_4'}],{pages:[],keys:['s1:Name@d_5']},mk).get('s1|d_4')==='d_4'&&pcNs([{src:null}],{pages:[],keys:[]},mk).size===0);
 const clean={gone:[{id:'s1:12R',src:'s1',si:0,rect:[1,2,3,4]},{id:'s1:9R',src:'s1',si:1,rect:null,field:true},{id:'s2:5R',src:'s2',si:0,rect:[0,0,1,1]}],ink:[{src:'s1',si:0,k:2,n:5,p0:[1,1],b:[0,0,2,2]},{src:'s2',si:0,k:1,n:3,p0:[0,0],b:[0,0,1,1]}]};
 {const b=J(clean),r=pcRecs(clean,'s1'),r2=pcRecs({gone:[...clean.gone].reverse(),ink:[...clean.ink].reverse()},'s1');
  ok('records: one source’s, ids without the prefix, the field flag',r.gone.length===2&&r.gone[0].a==='12R'&&r.gone[1].field===true&&r.ink.length===1&&r.ink[0].k===2&&J(clean)===b&&pcRecs(null,'s1').gone.length===0);
  ok('records: equal whatever the order',pcSameRecs(r,r2)&&pcSameRecs({gone:[],ink:[]},pcRecs(clean,'s9'))&&pcSameRecs(null,{gone:[],ink:[]}));
  ok('records: deleted in one only, or ink different, are not the same',!pcSameRecs(r,{gone:[r.gone[0]],ink:r.ink})&&!pcSameRecs({gone:[r.gone[0]],ink:r.ink},r)&&!pcSameRecs(r,{gone:r.gone,ink:[{...r.ink[0],k:3}]})&&!pcSameRecs(r,{gone:r.gone,ink:[]}));}
 {const pages=[{id:'p1',src:'s1',si:0,objs:[{id:'o1',type:'text',pf:{src:'s1',ln:'F1',bn:'Carlito'},pf0:{src:'s1',ln:'F1',bn:'Carlito'}},{id:'o2',type:'text',pf:{src:'s7',ln:'F1',bn:'X'}}]},{id:'p2',src:'s2',si:0,objs:[]}],
   recs={gone:[{id:'s1:12R',src:'s1',si:0}],ink:[{src:'s1',si:0,k:1}]},vals={'s1:Name@d_2':'Ann','s2:Name':'Bob'},b=J([pages,recs,vals]),r=pcRewrite(pages,recs,vals,'s1','s5');
  ok('rewrite: pages, fonts (keeping bn), records and value keys move to the new source; other sources stay; the arguments are unchanged',r.pages[0].src==='s5'&&r.pages[1].src==='s2'&&r.pages[0].objs[0].pf.src==='s5'&&r.pages[0].objs[0].pf.bn==='Carlito'&&r.pages[0].objs[0].pf0.src==='s5'&&r.pages[0].objs[1].pf.src==='s7'
   &&r.recs.gone[0].id==='s5:12R'&&r.recs.gone[0].src==='s5'&&r.recs.ink[0].src==='s5'&&r.vals['s5:Name@d_2']==='Ann'&&r.vals['s2:Name']==='Bob'&&!('s1:Name@d_2' in r.vals)&&J([pages,recs,vals])===b);
  ok('rewrite: relative records pass through',pcRewrite([],pcRecs(clean,'s1'),{},'s1','s5').recs.gone[0].a==='12R');}
 {const fld=(id,name,kind)=>({id,type:'field',name,kind:kind||'text'}),pages=[{id:'p1',objs:[fld('a','Text1'),fld('b','Radio'),fld('c','Radio'),fld('d','Mine')]},{id:'p2',objs:[fld('e','Text1')]}],b=J(pages),
   r=pcRename(pages,new Set(['Text1','Radio']),dupName);
  ok('rename: one new name per old name across pages; a radio group stays a group; names not taken stay',r.pages[0].objs[0].name==='Text1_2'&&r.pages[1].objs[0].name==='Text1_2'&&r.pages[0].objs[1].name===r.pages[0].objs[2].name&&r.pages[0].objs[1].name==='Radio_2'&&r.pages[0].objs[3].name==='Mine'&&r.map.get('Text1')==='Text1_2'&&J(pages)===b);
  const t=new Set(['Text1']);const r2=pcRename(pages,t,dupName);
  ok('rename: only the names in the taken set (a move passes those made since the cut); the set is not changed; a new name avoids taken ones',r2.pages[0].objs[1].name==='Radio'&&r2.pages[0].objs[0].name==='Text1_2'&&t.size===1&&pcRename(pages,new Set(['Text1','Text1_2']),dupName).pages[0].objs[0].name==='Text1_3');
  const fl=(n)=>({type:'field',name:n,kind:'text'}),nm=r=>r.pages.flatMap(p=>p.objs).map(o=>o.name).join(','),tk=()=>new Set(['Text1']),
   a1=pcRename([{objs:[fl('Text1_2')]},{objs:[fl('Text1')]}],tk(),dupName),a2=pcRename([{objs:[fl('Text1')]},{objs:[fl('Text1_2')]}],tk(),dupName),a3=pcRename([{objs:[fl('Text1'),fl('Text1_2')]}],tk(),dupName),
   a4=pcRename([{objs:[fl('Name')]}],new Set(['Name']),dupName,new Set(['Name','Name_2']));
  ok('rename: the pasted pages’ own names are never taken (any order), and only names in taken are renamed',nm(a1)==='Text1_2,Text1_3'&&nm(a2)==='Text1_3,Text1_2'&&nm(a3)==='Text1_3,Text1_2'&&a3.map.size===1);
  ok('rename: a name in use elsewhere (avoid) is not given out',nm(a4)==='Name_3'&&a4.map.get('Name')==='Name_3');}
 {const k=(s,n,ns)=>s+':'+n+(ns?'@'+ns:'');
  ok('typed value keys: a field named with @d… keeps its name; only a namespace in use is split off',JSON.stringify(pcNsOf('s1:x@dogs','s1',[]))===JSON.stringify({name:'x@dogs',ns:''})&&JSON.stringify(pcNsOf('s1:x@dogs','s1',['d_2']))===JSON.stringify({name:'x@dogs',ns:''})&&JSON.stringify(pcNsOf('s1:Name@d_2','s1',['d_2']))===JSON.stringify({name:'Name',ns:'d_2'})&&k('s1','a','d_2')==='s1:a@d_2');}
 {const lk=(id,page)=>({id,type:'link',page}),pages=[{id:'p1',objs:[lk('l1','p2'),lk('l2','p3'),{id:'x',type:'text'}]}],idm=new Map([['p1','n1'],['p2','n2']]),b=J(pages),
   same=pcLinks(pages,idm,false),other=pcLinks(pages,idm,true);
  ok('links: in the set follow the copy; outside are kept within a document',same.pages[0].objs[0].page==='n2'&&same.pages[0].objs[1].page==='p3'&&same.dropped===0&&same.pages[0].objs.length===3);
  ok('links: outside the set are dropped, and counted, into another document; the arguments are unchanged',other.pages[0].objs.length===2&&other.pages[0].objs[0].page==='n2'&&other.dropped===1&&J(pages)===b);}
}

// --- Form field appearances in saved PDFs (stage 4 part 4)
{const da=parseDA('/Helv 12 Tf .1 .1 .1 rg'),d2=parseDA('0 0 1 0 k /TiRo 0 Tf'),d3=parseDA('/Cour 9 Tf 0.5 g');
 ok('DA strings',da.font==='Helv'&&da.size===12&&da.color.join()==='0.1,0.1,0.1'&&d2.font==='TiRo'&&d2.size===0&&d2.color.join()==='1,1,0'&&d3.color.join()==='0.5,0.5,0.5'&&parseDA('').font==='Helv',[da,d2,d3]);
 ok('color components',compsRgb([0.5]).join()==='0.5,0.5,0.5'&&compsRgb([1,0,0]).join()==='1,0,0'&&compsRgb([0,0,0,1]).join()==='0,0,0'&&compsRgb([])===null);
 ok('field font families',fieldFamily('Helv')==='sans'&&fieldFamily('TiRo')==='serif'&&fieldFamily('Cour')==='mono'&&fieldFamily('F1','TimesNewRomanPSMT')==='serif'&&fieldFamily('F2','MSSansSerif')==='sans'&&fieldFamily('F3','DejaVuSansMono')==='mono'&&fieldFamily('F4')==='sans');
 const ap=(M,x,y)=>[M[0]*x+M[2]*y+M[4],M[1]*x+M[3]*y+M[5]].map(v=>Math.round(v*1000)/1000);
 const bb=(M,w,h)=>{const P=[[0,0],[w,0],[0,h],[w,h]].map(([x,y])=>ap(M,x,y));return [Math.min(...P.map(p=>p[0])),Math.min(...P.map(p=>p[1])),Math.max(...P.map(p=>p[0])),Math.max(...P.map(p=>p[1]))].join();};
 ok('appearance matrices for turned widgets',apMatrix(0,100,20).join()==='1,0,0,1,0,0'&&apMatrix(90,100,20).join()==='0,1,-1,0,20,0'&&bb(apMatrix(90,100,20),100,20)==='0,0,20,100'&&bb(apMatrix(180,100,20),100,20)==='0,0,100,20'&&bb(apMatrix(270,100,20),100,20)==='0,0,20,100'&&ap(apMatrix(90,100,20),1,0).join()==='20,1',[apMatrix(90,100,20),apMatrix(270,100,20)]);
 const wb=widgetBox({x:100,y:50,w:120,h:20,rot:0},[0,0,612,792]),wt=widgetBox({x:100,y:50,w:120,h:20,rot:270},[0,0,612,792]);
 ok('widget rects, upright and on a turned page',wb.R===0&&wb.rect.join()==='100,722,220,742'&&wt.R===90&&wt.rect.join()==='150,672,170,792',[wb,wt]);
 ok('auto font size',apSize(10,false,100,20,5)===10&&near(apSize(0,false,200,20,1),12)&&near(apSize(0,false,100,20,10),9.6)&&near(apSize(0,true,200,60,1),10)&&apSize(0,false,10,10,100)===4);
 const W1=s=>[...s].length;/* one unit per character */
 ok('wrapping multi-line values',wrapField('the quick brown fox',10,W1).join('|')==='the quick|brown fox'&&wrapField('abcdefghijkl',5,W1).join('|')==='abcde|fghij|kl'&&wrapField('a\n\nb',5,W1).join('|')==='a||b'&&wrapField('',5,W1).join('|')==='',wrapField('the quick brown fox',10,W1));
 const L1=fieldLines('Hi',{w:100,h:20,bw:1,size:10,align:0,fam:'sans'},W1),L2=fieldLines('Hi',{w:100,h:20,bw:1,size:10,align:2,fam:'sans'},W1);
 ok('field text placement',L1.size===10&&L1.lines.length===1&&L1.lines[0].x===2&&near(L1.lines[0].y,10-3.45)&&near(L2.lines[0].x,78),[L1,L2]);
 const L3=fieldLines('ab cd',{w:30,h:60,bw:1,size:10,multi:true,fam:'sans'},W1);
 ok('multi-line fields start at the top',L3.lines.length===2&&L3.lines[0].s==='ab'&&near(L3.lines[0].y,60-2-5.75-3.45)&&near(L3.lines[1].y,L3.lines[0].y-11.5),L3);
 const L4=fieldLines('12345',{w:40,h:20,bw:1,size:10,comb:true,max:4,fam:'mono'},W1);
 ok('comb fields: a character per cell, up to the maximum',L4.lines.length===4&&near(L4.lines[1].x,10)&&near(L4.lines[3].x,30)&&L4.size===10,L4);
 /* v1.4.2 G4: the width a line was placed with (lw) and its anchor (a: 0 left, 0.5 center and comb cells, 1 right), and fieldX for a line written at another width */
 const L5=fieldLines('Hi',{w:100,h:20,bw:1,size:10,align:1,fam:'sans'},W1),L6=fieldLines('ab cd',{w:30,h:60,bw:1,size:10,multi:true,align:2,fam:'sans'},W1);
 ok('field lines carry lw and a in all four layouts',L1.lines[0].lw===20&&L1.lines[0].a===0&&L2.lines[0].lw===20&&L2.lines[0].a===1&&L5.lines[0].lw===20&&L5.lines[0].a===0.5&&L3.lines.every(l=>l.lw===20&&l.a===0)&&L6.lines.every(l=>l.lw===20&&l.a===1)&&L4.lines.every(l=>l.lw===10&&l.a===0.5),[L1,L2,L5,L6,L4]);
 ok('fieldX: left stays, center and right keep their anchor, a comb cell stays centered',fieldX({x:3,a:0},5)===3&&fieldX(L1.lines[0],33)===L1.lines[0].x&&near(fieldX(L5.lines[0],30)+15,50)&&near(fieldX(L2.lines[0],35)+35,98)&&near(fieldX(L4.lines[1],4)+2,15)&&near(fieldX(L4.lines[1],10),L4.lines[1].x),[fieldX(L5.lines[0],30),fieldX(L2.lines[0],35),fieldX(L4.lines[1],4)]);
}

// --- Graphemes (v1.4.0): clusters, UTF-16 offsets
{const FAM='\u{1F468}\u200D\u{1F469}\u200D\u{1F467}\u200D\u{1F466}',FLAGS='\u{1F1FA}\u{1F1F8}\u{1F1E9}\u{1F1EA}',KEY='1\uFE0F\u20E3',TONE='\u{1F44D}\u{1F3FD}',EA='e\u0301\u0323',TAG='\u{1F3F4}\u{E0067}\u{E0062}\u{E0065}\u{E006E}\u{E0067}\u{E007F}';
 const J=a=>JSON.stringify(a);
 const same=(s,exp)=>J(graphemes(s))===J(exp)&&J(graphemesRx(s))===J(exp);
 ok('graphemes: the long-stable sequences are one cluster each, by the Segmenter and by the fallback',
   same(FAM,[FAM])&&same(FLAGS,['\u{1F1FA}\u{1F1F8}','\u{1F1E9}\u{1F1EA}'])&&same(KEY,[KEY])&&same(TONE,[TONE])&&same(EA,[EA])&&same(TAG,[TAG])&&same('a'+FAM+'b',['a',FAM,'b']));
 ok('graphemes: lone surrogates, CRLF, a trailing joiner and a flag with a selector',same('a\uD83D',['a','\uD83D'])&&same('\r\n',['\r\n'])&&same('a\u200D',['a\u200D'])&&same('\u{1F1FA}\u{1F1F8}\uFE0F',['\u{1F1FA}\u{1F1F8}\uFE0F'])&&same('\n\uDC00',['\n','\uDC00']));
 ok('graphemesRx joins back to the string, for odd strings too',['','\n','\r','a b','\n\uDC00','\u2028x','a\uD83D','\uDE00\uD83D'+FAM,'\r\n\r'].every(s=>graphemesRx(s).join('')===s&&graphemes(s).join('')===s));
 ok('graphemeBounds and graphemeSnap',J(graphemeBounds('a'+FAM+'b'))===J([0,1,12,13])&&J(graphemeBounds(''))==='[0]'&&graphemeSnap('a'+FAM+'b',5)===1&&graphemeSnap('a'+FAM+'b',12)===12&&graphemeSnap('abc',99)===3&&graphemeSnap('abc',-4)===0&&graphemeSnap('a\u{1F600}',2)===1&&graphemeSnap('a\u{1F600}',3)===3);
 ok('graphemeClip never cuts a cluster',graphemeClip('ab'+FAM,5)==='ab'&&graphemeClip('abcdef',3)==='abc'&&graphemeClip('ab',9)==='ab'&&graphemeClip(null,3)==='');
 {let all=true,why='';const set=[];for(let c=0;c<0x300;c++) if(c!==13) set.push(String.fromCharCode(c));for(const c of [0x2013,0x2014,0x2018,0x2019,0x201A,0x201C,0x201D,0x201E,0x2020,0x2021,0x2022,0x2026,0x2030,0x2039,0x203A,0x20AC,0x2122]) set.push(String.fromCharCode(c));
  const sg=new Intl.Segmenter(undefined,{granularity:'grapheme'}),n=s=>[...sg.segment(s)].length;
  for(const c of set){if(!GFAST.test(c)){all=false;why='GFAST '+c.charCodeAt(0);break;}for(const s of ['a'+c,c+'a',c+c,c+'\u1100',c+'\u11A8']) if(n(s)!==2&&!(c==='\n'&&0)){all=false;why=c.charCodeAt(0).toString(16)+' in '+J(s);break;}if(!all) break;}
  ok('the fast path: no character in GFAST joins its neighbours',all&&set.length>0x280,why);}
 ok('GFAST takes ASCII, Latin-1 and WinAnsi punctuation, and refuses joiners, marks and CR',GFAST.test('“q” – €™… ‘x’ • ‰ † ‡ ‹ › é\n\t')&&!GFAST.test('\u200D')&&!GFAST.test('\u20E3')&&!GFAST.test('e\u0301')&&!GFAST.test('a\r')&&!GFAST.test('\u{1F600}')&&!GFAST.test('\u0394'));
 ok('the fast path answer equals the Segmenter',(()=>{const s='“q” – €™… ‘x’ • ‰ † ‡ ‹ ›',sg=Array.from(new Intl.Segmenter(undefined,{granularity:'grapheme'}).segment(s),x=>x.segment);return J(graphemes(s))===J(sg);})());
 {const restore=graphemes.force(),unit='a\u0301b\u03B1',s=unit.repeat(12500),i=20001;graphemes('\u0301');graphemes.cache.clear();graphemes.ls=undefined;
  const seg=graphemes.seg,orig=seg.segment,lens=[];seg.segment=function(x){lens.push(x.length);return orig.call(this,x);};
  const r=graphemeSnap(s,i);seg.segment=orig;graphemes.cache.clear();graphemes.ls=undefined;
  const b=graphemeBounds(s);let exp=0;for(const x of b) if(x<=i) exp=x;restore();
  ok('graphemeSnap segments only its window',r===exp&&lens.length>0&&Math.max(...lens)<=i+16,[r,exp,lens]);}
 {const big='a'.repeat(1000000),t0=Date.now(),r=graphemeSnap(big,20000);ok('graphemeSnap of a million ASCII characters is quick',r===20000&&Date.now()-t0<300,Date.now()-t0);}
 {const pad=n=>'x'.repeat(n),t=pad(19998)+FAM+'tail';ok('graphemeSnap on a family straddling 20000',graphemeSnap(t,20000)===19998&&graphemeSnap(t,19998+11)===19998+11);
  const RI='\u{1F1FA}';for(const k of [3,4,5,6]){const s=pad(19998)+RI.repeat(k)+'z',b=graphemeBounds(s);let exp=0;for(const x of b) if(x<=20000) exp=x;ok('graphemeSnap in a run of '+k+' regional indicators',graphemeSnap(s,20000)===exp,[graphemeSnap(s,20000),exp]);}
  const m=pad(19999)+'e\u0301z';ok('graphemeSnap with a combining mark at 20000',graphemeSnap(m,20000)===19999);}
 ok('cached results are frozen, and a changed copy leaves the next call alone',(()=>{const g=graphemes('e\u0301x'+Math.random());const c=[...g].reverse();return Object.isFrozen(g)&&J(graphemes(g.join('')))===J(g.slice())&&c.length===g.length;})());
 ok('the cache keeps short strings only',(()=>{graphemes.force(false);const long='\u0394'.repeat(5000);graphemes(long);const k0=graphemes.cache.size;graphemes('\u0394\u0394');return k0===0&&graphemes.cache.size===1;})());
 ok('graphemes.force runs the fallback and restores',(()=>{const r=graphemes.force(true),inForce=graphemes.seg===false&&J(graphemes(FAM+'e\u0301'))===J([FAM,'e\u0301']);r();return inForce&&graphemes.seg===undefined&&(graphemes('\u0394'),!!graphemes.seg);})());
 // layout
 const bw=(s,o)=>[...s].length*0.5*o.size,wC=Measure.w,WORD=FAM+FLAGS+KEY+EA+TONE+FAM+KEY+'x'+TAG+EA;
 for(const [nm,fn] of [['cluster',wC],['code point',bw]]) for(const w of [20,30]){
  Measure.w=fn;LayoutCache.clear();
  try{const L=layoutText({text:WORD,size:10,pad:0,w,lh:1.2,font:'sans'}),B=new Set(graphemeBounds(WORD)),ends=L.starts.map((s,i)=>s+L.lines[i].length);
   ok('long cluster words break only between clusters ('+nm+' measure, w='+w+')',L.lines.join('')===WORD&&L.starts.every(s=>B.has(s))&&ends.every(e=>B.has(e)),[L.starts,ends]);
  }finally{Measure.w=wC;LayoutCache.clear();}}
 ok('tokens never break inside a cluster',tokens('word-\u0301x').length===1&&tokens('a \u{1F3FD}b').length===1&&tokens('a-\u{E0067}b').length===1&&tokens('a \uFE0Fb').length===1&&tokens('a b-c').join('|')==='a |b-|c');
 ok('tokens break offsets are cluster boundaries',['a b\u0301 c-d e\u0301-f \u{1F3FD}x',FAM+' '+FLAGS+'-'+KEY+' z'].every(s=>{const B=new Set(graphemeBounds(s));let n=0;return tokens(s).every(t=>B.has(n+=t.length))&&tokens(s).join('')===s;}));
 ok('layout keeps a trailing joiner and selector',layoutText({text:'ab\u200D',size:10,pad:0,w:100,font:'sans'}).lines.join('')==='ab\u200D'&&layoutText({text:'ab\uFE0F',size:10,pad:0,w:100,font:'sans'}).lines.join('')==='ab\uFE0F');
 {const T='Caf\u00E9 cr\u00E8me br\u00FBl\u00E9e \u03A9 and a long enough paragraph to wrap over several lines of text here',mk=()=>{LayoutCache.clear();const L=layoutText({text:T,size:10,pad:0,w:70,font:'sans'});return J([L.lines,L.starts,L.widths]);};
  const a=mk(),r=graphemes.force(true);let b;try{graphemes('\u0394');b=mk();}finally{r();}
  ok('layout is the same with the fallback for text near the fast path',!GFAST.test(T)&&a===b&&J(JSON.parse(a)[0]).length>40);}
 // caret
 {const mkO=t=>{const o={text:t,size:10,pad:0,w:200,lh:1.2,font:'sans'},L=layoutText(o);o.x=0;o.y=0;o.h=L.H;o.rot=0;return o;};
  const sweep=(t,max)=>{const o=mkO(t),r=new Set();for(let x=0;x<=max;x+=0.5) r.add(caretAt(o,{x,y:6}));return [...r].sort((p,q)=>p-q);};
  ok('caret: an emoji is never split',J(sweep('a\u{1F600}b',16))===J([0,1,3,4]));
  ok('caret: a family, e+mark and a flag pair',J(sweep(FAM,6))===J([0,11])&&J(sweep('e\u0301x',11))===J([0,2,3])&&J(sweep(FLAGS,11))===J([0,4,8]));
  ok('caret: ASCII as before',J(sweep('abc',16))===J([0,1,2,3]));}
 // comb cells
 {const W=s=>graphemes(s).length,o={w:60,h:20,bw:1,size:10,comb:true,max:3,fam:'mono'};
  {/* v1.4.2 G5: pictures are wider than text: a measure that counts an emoji or a Han character as 1.2 and the rest as 0.5 */
   const P=s=>graphemes(s).reduce((t,g)=>t+(g.codePointAt(0)>0x2FFF?1.2:0.5),0),E='\u{1F600}',H='\u4E2D';
   const z0=apSize(0,false,100,20,P('x'+E.repeat(10))),z1=apSize(0,false,100,20,P('x'+E)),zp=apSize(0,false,100,20,P('xxxxxxxxxxx'));
   ok('apSize shrinks a single line of wide clusters and keeps a narrow one at the cap',z0<12&&near(z0*P('x'+E.repeat(10)),96)&&z1===12&&zp===12,[z0,z1,zp]);
   const Wd=wrapField(E.repeat(9)+' '+H.repeat(9),10,P),Wn=wrapField(E.repeat(9),3,P);
   ok('wrapField with wide clusters never splits one and keeps every line within the width',Wd.join('').replace(/ /g,'')===E.repeat(9)+H.repeat(9)&&Wd.length>=3&&Wd.every(l=>P(l)<=10&&graphemes(l).every(g=>g===E||g===H||g===' '))&&Wn.every(l=>P(l)<=3)&&Wn.join('')===E.repeat(9),[Wd,Wn]);
   const Lc=fieldLines(E+H+'a'+E,{w:80,h:20,bw:1,size:10,comb:true,max:4,fam:'mono'},P);
   ok('comb cells hold one emoji each, centered in their cell',Lc.lines.length===4&&Lc.lines[0].s===E&&Lc.lines[3].s===E&&near(Lc.lines[0].x+Lc.lines[0].lw/2,10)&&near(fieldX(Lc.lines[0],8)+4,10)&&near(Lc.lines[2].x+Lc.lines[2].lw/2,50),Lc);}
  ok('comb cells hold one cluster each',fieldLines('e\u0301x',o,W).lines.length===2&&fieldLines('e\u0301x',o,W).lines[0].s==='e\u0301'&&fieldLines('\u{1F600}x',o,W).lines.length===2&&fieldLines('abcd',o,W).lines.length===3);
  ok('wrapField keeps a cluster whole in a long word',wrapField(FAM+FAM+FAM,1.5,W).join('|')===[FAM,FAM,FAM].join('|')&&wrapField('abcdefghijkl',5,W).join('|')==='abcde|fghij|kl');
  const CP=s=>[...s].length;
  ok('wrapField keeps a cluster whole when the measure counts code points',wrapField(FAM+FAM+FAM,1.5,CP).join('|')===[FAM,FAM,FAM].join('|')&&wrapField('abcdefghijkl',5,CP).join('|')==='abcde|fghij|kl');
  for(const [para,w] of [['abcd \u0301efgh',4],['ab \u{1F3FD}cd',2.5]]) for(const [nm,M] of [['clusters',W],['code points',CP]]){
    const B=new Set(graphemeBounds(para)),L=wrapField(para,w,M);let at=0,good=L.length>1;
    for(const l of L){const i=para.indexOf(l,at);if(i<0||!B.has(i)||!B.has(i+l.length)||/^[\p{M}\p{Emoji_Modifier}]/u.test(l)) good=false;at=i+l.length;}
    ok('wrapField never starts a line inside a cluster ('+J(para)+', '+nm+')',good,L);}}
}

// --- Grapheme clusters in the PDF's own text (v1.4.0 step 2)
{const FAM='\u{1F468}\u200D\u{1F469}\u200D\u{1F467}\u200D\u{1F466}',FLAGDE='\u{1F1E9}\u{1F1EA}',J=a=>JSON.stringify(a);
 const mk=chars=>({map:new Map(chars.map((c,i)=>[c,{c:30+i,f:String.fromCharCode(0xe000+i),w:0.5}]))});
 const Ie=mk(['e','x','A',' ']),Ie2=mk(['e','\u0301','x']),Tw=cs=>({t:{map:new Map(cs.map((c,i)=>[c.codePointAt(0),i+1])),adv:Object.assign([],{1:1000,2:1000,3:1000}),upm:2000}});
 ok('pfHas: every code point of a cluster, or none of it',pfHas(Ie2,'e\u0301')&&!pfHas(Ie,'e\u0301')&&pfHas(Ie,'e')&&!pfHas(null,'e')&&twHas(Tw(['e','\u0301']),'e\u0301')&&!twHas(Tw(['e']),'e\u0301')&&!twHas(null,'e'));
 let seen=[];
 const rs=txRuns(FAM,10,null,null,g=>{seen.push(g);return 7;});
 ok('a family is one standard run, measured once as a whole',J(rs.map(r=>[r.k,r.s,r.w]))===J([['std',FAM,7]])&&seen.length===1&&seen[0]===FAM,[rs,seen]);
 ok('a letter with a mark the font only half has goes to the standard font as a whole',J(txRuns('e\u0301',10,Ie,null,()=>4).map(r=>[r.k,r.s,r.w]))===J([['std','e\u0301',4]]));
 ok('with both code points the PDF font has it, and so does a twin',J(txRuns('e\u0301',10,Ie2,null,()=>4).map(r=>[r.k,r.w]))===J([['own',10]])&&J(txRuns('e\u0301',10,null,Tw(['e','\u0301']),()=>4).map(r=>[r.k,r.w]))===J([['twin',10]]));
 ok('a PDF font beats the twin, then the twin beats the standard font, per cluster',J(txRuns('ex'+FLAGDE,10,mk(['e']),Tw(['x']),()=>3).map(r=>[r.k,r.s]))===J([['own','e'],['twin','x'],['std',FLAGDE]]));
 ok('pfCover counts non-space clusters',near(pfCover(Ie,'A'+FAM+' q'),1/3)&&near(pfCover(Ie,'A'+FAM+' e'),2/3)&&pfCover(Ie,' ')===1,[pfCover(Ie,'A'+FAM+' e')]);
 ok('pfShow keeps a partly covered cluster as typed, pfWidth measures it with the fallback',pfShow(Ie,'e\u0301x')==='e\u0301\ue001'&&pfShow(Ie2,'e\u0301x')==='\ue000\ue001\ue002'&&near(pfWidth(Ie,'e\u0301x',10,g=>g.length),7)&&near(pfWidth(Ie2,'e\u0301x',10,g=>9),15));
 {/* v1.4.1 (Q6): the screen follows the file */
  const IH=mk(['a','b',',',' ','1','\u05E9','\u05DC','\u05D5','\u05DD','\u05E2']),HEB='\u05E9\u05DC\u05D5\u05DD, \u05E2\u05D5\u05DC\u05DD 123';
  ok('pfHas and twHas are false for a cluster of a right-to-left or shaping script, pfHasCp keeps the raw test; pfCover counts the raw test',pfHasCp(IH,'\u05E9')&&!pfHas(IH,'\u05E9')&&!twHas(Tw(['\u0915']),'\u0915')&&pfHas(IH,'a')&&near(pfCover(IH,'\u05E9\u05DC'),1));
  const sh=pfShow(IH,HEB);
  ok('pfShow of a Hebrew line has no glyph character between the two words (a picture and a stretch are shown as typed), and a left-to-right word beside it is still in the font\u2019s glyphs',sh===HEB&&!/[\ue000-\uf8ff]/.test(sh)&&pfShow(IH,'ab '+'\u05E9\u05DC').startsWith('\ue000\ue001\ue003'),[sh]);
  ok('pfWidth (keepLine\u2019s measure) gives a Hebrew cluster the fallback width, not the font\u2019s',near(pfWidth(IH,'\u05E9',10,g=>9),9)&&near(pfWidth(IH,'a',10,g=>9),IH.map.get('a').w*10));
 }
 {const S='\u201Chi\u201D \u2013 5\u20AC\u2122 \tq\u2026',Iq=mk(['h','\u201C','5','\u20AC',' ','\t']),Tq=Tw(['i','\u2013','\u2122']),st=g=>3;/* GFAST strings go straight through; the reference is the per-cluster path */
  const ref=[...S].map(g=>pfHas(Iq,g)?['own',g,Iq.map.get(g).w*10]:twHas(Tq,g)?['twin',g,Tq.t.adv[Tq.t.map.get(g.codePointAt(0))]/Tq.t.upm*10]:['std',g,3]),merged=[];
  for(const r of ref){const l=merged[merged.length-1];if(l&&l[0]===r[0]){l[1]+=r[1];l[2]+=r[2];}else merged.push(r.slice());}
  ok('GFAST text (curly quotes, dashes, €, ™, a tab) gives the same runs, glyphs and widths as the cluster path',GFAST.test(S)&&J(txRuns(S,10,Iq,Tq,st).map(r=>[r.k,r.s,r.w]))===J(merged)&&pfShow(Iq,S)===[...S].map(g=>pfHas(Iq,g)?Iq.map.get(g).f:g).join('')&&near(pfWidth(Iq,S,10,st),[...S].reduce((a,g)=>a+(pfHas(Iq,g)?Iq.map.get(g).w*10:3),0)));}
 ok('pfPick ignores the code points of partly covered clusters',pfPick(Ie,'e\u0301',[{T:new Map()}])===0&&pfPick(Ie,'\u{1F600}x\u0301e',[{T:new Map([[30,'e']])}])===0&&pfPick(Ie,'ex',[{T:new Map([[30,'e']])}])===-1);
 // editSpan
 const es=(a,b)=>editSpan(a,b).join();
 ok('editSpan: never inside a cluster',es('a\u{1F600}','a\u{1F601}')==='1,0'&&es('\u{1F600}b','\u{1F601}b')==='0,1'&&es('\u{1F468}\u200D\u{1F469}','\u{1F468}\u200D\u{1F467}')==='0,0'&&es('\u{1F1E9}\u{1F1EA}x','\u{1F1E9}\u{1F1F0}x')==='0,1'&&es('xe','xe\u0301')==='1,0'&&es('wel','we\u0301l')==='1,1');
 {const t0=FAM+'ab',t1=FAM.slice(0,-2)+'\u{1F467}'+'ab',[a,b]=editSpan(FAM+'ab',FAM.slice(0,-2)+'\u{1F467}ab');
  ok('editSpan: the family with its last member changed starts at 0, no lone surrogate in what is cut',a===0&&b===2&&!/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(t1.slice(a,t1.length-b)),[a,b]);}
 ok('editSpan: a boundary in only one string still snaps',es('e','e\u0301')==='0,0'&&es('ab','ab')==='2,0');
 // lineChars
 {const it=(str,ux,w,idx)=>({str,idx,ux,w,uy:100,size:10,asc:0.8,desc:0.2,ang:0,fam:'sans-serif',dir:'ltr'}),m=s=>({items:[it(s,10,s.length*10,0)]}),ln=s=>({key:'0-0',uy:100,size:10,ux0:10,ux1:10+s.length*10,text:s});
  for(const str of ['a\u{1F600}b','e\u0301x']){
   const C=lineChars(m(str),ln(str));
   ok('lineChars: '+str.length+' units rejoin to the line, the units of a cluster share x0 and x1',!!C&&C.map(c=>c.ch).join('')===str&&C.length===str.length,C&&C.map(c=>[c.ch,c.x0,c.x1]));
   if(C){const k=str[1]==='\uD83D'?1:0;ok('lineChars: a cluster\u2019s units have one x0 and one x1',C[k].x0===C[k+1].x0&&C[k].x1===C[k+1].x1&&C[k].x1>C[k].x0);}
  }
  const C0=lineChars(m('ab c'),ln('ab c'));ok('lineChars: plain text is one entry per character as before',C0&&C0.length===4&&C0[2].ch===' '&&near(C0[1].x1,C0[2].x0));}
 // coveredChars (v1.7.2): every character is 1 unit wide here, so a 19-character item at ux 10 with w 190 has its glyph i at x = 10 + 10 i
 {const it=(str,o={})=>({str,idx:0,ux:10,w:str.length*10,uy:100,size:10,asc:0.8,desc:0.2,ang:0,fam:'sans-serif',dir:'ltr',font:'f',...o}),
  patch=(o)=>({type:'patch',id:'c',lines:['0-0'],rects:[[0,0,40,12,'#fff']],x:0,y:0,w:40,h:12,rot:0,...o}),
  cc=(items,covers,lines)=>J([...coveredChars(items,covers,lines)]),T0='grew twelve percent',L0=[{key:'0-0',uy:100,size:10,ux0:10,ux1:200,text:T0}];
  ok('coveredChars: a keepLine cover covers its ci characters, whatever its base says',cc([it(T0)],[patch({ci:[6,11],base:[[500,500,510,500,10,1]]})],L0)==='[[0,[[6,11]]]]',cc([it(T0)],[patch({ci:[6,11],base:[[500,500,510,500,10,1]]})],L0));
  ok('coveredChars: a ci cover maps through the items of its line (two items)',cc([it('grew twe',{idx:0,w:80}),it('lve percent',{idx:1,ux:90,w:110})],[patch({ci:[6,11],lines:['0-1']})],[{key:'0-1',uy:100,size:10,ux0:10,ux1:200,text:T0}])==='[[0,[[6,8]]],[1,[[0,3]]]]',cc([it('grew twe',{idx:0,w:80}),it('lve percent',{idx:1,ux:90,w:110})],[patch({ci:[6,11],lines:['0-1']})],[{key:'0-1',uy:100,size:10,ux0:10,ux1:200,text:T0}]));
  ok('coveredChars: a full-line edit covers every glyph on its baseline',cc([it(T0)],[patch({base:[[10,100,200,100,10,19]]})],L0)==='[[0,[[0,19]]]]');
  ok('coveredChars: a cover of part of a baseline covers the glyphs there',cc([it(T0)],[patch({base:[[50,100,80,100,10,3,0.15]]})],L0)==='[[0,[[4,8]]]]');
  ok('coveredChars: another baseline of the page is not covered',cc([it(T0)],[patch({base:[[10,130,200,130,10,19]]})],L0)==='[]');
  ok('coveredChars: a turned line is judged by its glyphs\u2019 origins',cc([it(T0,{ang:90})],[patch({base:[[-100,50,-100,80,10,3,0.15]]})],L0)==='[[0,[[4,8]]]]',cc([it(T0,{ang:90})],[patch({base:[[-100,50,-100,80,10,3,0.15]]})],L0));
  ok('coveredChars: an older cover without base covers the glyphs whose middles are in its rects',cc([it(T0)],[patch({x:50,y:90,w:40,h:12,rects:[[0,0,40,12,'#fff']]})],L0)==='[[0,[[4,8]]]]',cc([it(T0)],[patch({x:50,y:90,w:40,h:12})],L0));
  ok('coveredChars: under-patches (no lines) and covers without rects cover nothing',cc([it(T0)],[patch({lines:[],base:[[10,100,200,100,10,19]]}),patch({rects:[],base:[[10,100,200,100,10,19]]}),patch({rects:undefined,x:0,y:90,w:300,h:20})],L0)==='[]');
  ok('coveredChars: a cluster is covered whole or not at all',cc([it('a\u{1F600}b',{w:30,ux:0})],[patch({base:[[10,100,10,100,10,1,0.15]]})],[])==='[[0,[[1,3]]]]',cc([it('a\u{1F600}b',{w:30,ux:0})],[patch({base:[[10,100,10,100,10,1,0.15]]})],[]));
  ok('coveredChars: a right-to-left glyph\u2019s origin is its smaller boundary',cc([it('abc',{w:30,ux:0,dir:'rtl'})],[patch({base:[[0,100,10,100,10,2,0.15]]})],[])==='[[0,[[1,3]]]]',cc([it('abc',{w:30,ux:0,dir:'rtl'})],[patch({base:[[0,100,10,100,10,2,0.15]]})],[]));
  ok('coveredChars: whitespace before the span\u2019s start, where b[8] says so, stays uncovered',cc([it('ab cd',{ux:0,w:50})],[patch({base:[[30,100,40,100,10,2,0.15,1,1,0]]})],[])==='[[0,[[3,5]]]]',cc([it('ab cd',{ux:0,w:50})],[patch({base:[[30,100,40,100,10,2,0.15,1,1,0]]})],[]));
  const W=it('word ',{font:'folio-ocr',ux:100,uy:200,w:40});
  ok('coveredChars: a recognized word is covered whole when its box\u2019s middle is in a patch with lines',cc([W],[patch({x:110,y:190,w:20,h:15,base:undefined})],[])==='[[0,[[0,5]]]]'&&cc([W],[patch({x:130,y:190,w:20,h:15})],[])==='[]'&&cc([W],[patch({lines:[],x:110,y:190,w:20,h:15})],[])==='[]'&&cc([{...W,font:'folio-ocr-o'}],[patch({x:110,y:190,w:20,h:15,rects:undefined})],[])==='[[0,[[0,5]]]]');
  ok('coveredChars: no covers, no result',cc([it(T0)],[],L0)==='[]'&&cc([],[patch({})],[])==='[]');}
 // comments geometry, every character equally wide
 {const it={str:'a\u{1F600}b',ux:0,w:3,fam:'f',dir:'ltr',uy:10,size:10,asc:0.8,desc:0.2,ang:0};
  ok('pfx: a cluster\u2019s width goes to its first unit',J(pfx(it).map(v=>Math.round(v*1000)/1000))===J([0,0.333,0.667,0.667,1]));
  const items=[it];
  const cs=[];for(let x=-1;x<=4;x+=0.1) cs.push(charAt(items,{x,y:10},Infinity).c);
  ok('charAt never lands inside a cluster',cs.every(c=>c!==2)&&cs.includes(1)&&cs.includes(3),[...new Set(cs)]);
  const q=quadsOf(items,[{k:0,c0:2,c1:3}]),q2=quadsOf(items,[{k:0,c0:1,c1:3}]);
  {const it2={str:'a \u0301b',ux:0,w:3,fam:'f',dir:'ltr',uy:10,size:10,asc:0.8,desc:0.2,ang:0},z=quadsOf([it2],[{k:0,c0:1,c1:3}]),f=quadsOf([it2],[{k:0,c0:0,c1:4}]);
   ok('quadsOf: a cluster led by a space is trimmed whole (no zero-width quad)',z.quads.length===0&&f.quads.length===1&&near(f.quads[0][2]-f.quads[0][0],3),[z.quads,f.quads]);}
  ok('quadsOf: an edge inside a cluster covers the whole cluster',J(q.quads)===J(q2.quads)&&q.quads.length===1&&near(q.quads[0][2]-q.quads[0][0],1)&&q.text==='\u{1F600}',[q.quads,q.text]);}
 // quadsOf with covered characters (v1.7.2): 'grew twelve percent' as one item of 19 equal glyphs
 {const t='grew twelve percent',it={str:t,ux:0,w:19,fam:'f',dir:'ltr',uy:10,size:10,asc:0.8,desc:0.2,ang:0},seg=[{k:0,c0:0,c1:19}],
   a=quadsOf([it],seg,new Map([[0,[[6,11]]]])),b=quadsOf([it],seg,new Map([[0,[[8,9]]]])),c=quadsOf([it],seg);
  ok('quadsOf: a long covered gap leaves its characters out of the text and splits the quads',a.text==='grew t percent'&&a.quads.length===2&&near(a.quads[0][2],6)&&near(a.quads[1][0],12),[a.text,a.quads]);
  ok('quadsOf: a one-letter covered gap splits the quads too',b.quads.length===2&&near(b.quads[0][2],8)&&near(b.quads[1][0],9)&&b.text==='grew twelve percent'.slice(0,8)+'grew twelve percent'.slice(9),[b.text,b.quads]);
  ok('quadsOf: without covered characters nothing changes',c.quads.length===1&&c.text===t&&J(quadsOf([it],seg,new Map()).quads)===J(c.quads)&&J(quadsOf([it],seg,null).quads)===J(c.quads));
  const two=[{...it,w:10,str:'abcdefghij'},{...it,ux:10,w:10,str:'klmnopqrst'}],all=[{k:0,c0:0,c1:10},{k:1,c0:0,c1:10}];
  ok('quadsOf: a fully covered item between two others breaks the quad',quadsOf(two.concat([{...it,ux:20,w:10,str:'uvwxyzabcd'}]),all.concat([{k:2,c0:0,c1:10}]),new Map([[1,[[0,10]]]])).quads.length===2);
  /* v1.9.1 round 8: exactBoxes' provider X: a null piece keeps the estimate, its boxes replace it, on their own baselines */
  {const sp={...it,str:' ab cd ',w:7,_pf:null},box=(X,cov)=>quadsOf([sp],[{k:0,c0:0,c1:7}],cov,X).quads.map(q=>[q[0],q[1],q[2]]),boxes=b=>({boxes:()=>b}),
     est=box(boxes(null)),two=box(boxes([{u0:2,u1:3,uy:10},{u0:3.5,u1:4,uy:10}])),lines=box(boxes([{u0:2,u1:3,uy:10},{u0:5,u1:6,uy:30}]));
   ok('quadsOf: a provider that gives null keeps the estimate (end spaces trimmed)',J(est)===J(box())&&near(est[0][0],1)&&near(est[0][2],6),[est,box()]);
   ok('quadsOf: the provider\u2019s boxes replace the estimate, merged on one baseline and split on two',two.length===1&&near(two[0][0],2)&&near(two[0][2],4)&&lines.length===2&&near(lines[1][0],5)&&near(lines[1][1]-lines[0][1],20),[two,lines]);
   const cv=new Map([[0,[[3,4]]]]),k=box(boxes([{u0:2,u1:3,uy:10}]),cv);
   ok('quadsOf: covered characters still split the quads between a provider\u2019s boxes, and an empty answer adds none',k.length===2&&box(boxes([])).length===0,[k,box(boxes([]))]);}
 ok('quadsOf: a selection wholly in covered text has no quads',quadsOf(two,[{k:0,c0:2,c1:5}],new Map([[0,[[0,10]]]])).quads.length===0);}
 // Find with covered characters and Folio's own text (v1.7.2)
 {const t='grew twelve percent',I=[{str:t,ux:0,w:19,uy:10,size:10,ang:0}],cov=new Map([[0,[[6,11]]]]),
   T0=pageText(I,cov),T1=pageText(I,cov,new Map([['0:6',{id:'o1',text:'en'}]])),Tn=pageText(I);
  ok('pageText: no covered characters, nothing changes',Tn.s===t&&Tn.map.length===19&&Tn.gap.size===0&&pageText(I,new Map()).s===t);
  ok('pageText: a hole no edit fills is a word break',T0.s==='grew t percent'&&!findIn(T0,'tpercent').length&&findIn(T0,'grew t').length===1&&T0.map.every(m=>!m||m[1]<6||m[1]>=11),T0.s);
  ok('pageText: an edit still in its line is spliced into the hole',T1.s==='grew ten percent'&&J(T1.map[6])==='{"o":"o1","c":0}'&&J(T1.map[7])==='{"o":"o1","c":1}'&&J(T1.map[8])==='[0,11]',[T1.s,T1.map]);
  const f1=findIn(T1,'grew ten percent')[0],s1=rangeSegs(T1,...f1);
  ok('rangeSegs: across a spliced edit: PDF piece, the edit\u2019s piece, PDF piece',J(s1)==='[{"k":0,"c0":0,"c1":6},{"o":"o1","c0":0,"c1":2},{"k":0,"c0":11,"c1":19}]',s1);
  const s0=rangeSegs(T0,...findIn(T0,'grew t percent')[0]);
  ok('rangeSegs: across a hole, two segments of one run and no covered character',s0.length===2&&s0[0].c1===6&&s0[1].c0>=11,s0);
  ok('rangeSegs: dropped double spaces inside a run don\u2019t split it',rangeSegs(pageText([{str:'a  b',ux:0,w:4,uy:0,size:10,ang:0}]),0,3).length===1);
  ok('pageText: an edit\u2019s text found by its own words, and the old text isn\u2019t',findIn(T1,'ten').length===1&&!findIn(T1,'twelve').length&&!findIn(T1,'welve').length);
  const wh=pageText([{str:'ab',ux:0,w:2,uy:0,size:10,ang:0},{str:'XXXX',ux:2,w:4,uy:0,size:10,ang:0},{str:'cd',ux:6,w:2,uy:0,size:10,ang:0}],new Map([[1,[[0,4]]]]));
  ok('pageText: a covered item between two others is a break',wh.s==='ab cd'&&!findIn(wh,'bc').length);
  const l2=[{str:'Old line one',ux:0,w:12,uy:20,size:10,ang:0},{str:'Old line two',ux:0,w:12,uy:10,size:10,ang:0},{str:'After',ux:0,w:5,uy:0,size:10,ang:0}],c2=new Map([[0,[[0,12]]],[1,[[0,12]]]]),
   s2=new Map([['0:0',{id:'a',text:'New first'}],['1:0',{id:'b',text:'New second'}]]),T2=pageText(l2,c2,s2);
  ok('pageText: two whole-line covers in a row, both edits spliced as two words',T2.s==='New first New second After'&&findIn(T2,'New second').length===1&&findIn(T2,'first New').length===1,T2.s);
  ok('pageText: the spliced set lists the ids put in',[...T2.spliced].sort().join()==='a,b'&&pageText(l2,c2).spliced.size===0);
  const l3=[{str:'abcdef',ux:0,w:6,uy:10,size:10,ang:0},{str:'ghijkl',ux:6,w:6,uy:10,size:10,ang:0}],T3=pageText(l3,new Map([[0,[[3,6]]],[1,[[0,3]]]]),new Map([['0:3',{id:'a',text:'X'}],['1:0',{id:'b',text:'Y'}]]));
  ok('pageText: a cover to the end of one item then one from the start of the next',T3.s==='abcX Yjkl'&&[...T3.spliced].sort().join()==='a,b',T3.s);
  const T4=pageText(l3,new Map([[0,[[3,6]]]]),new Map([['0:3',{id:'a',text:'X'}],['0:3x',{id:'b',text:'Y'}]]));
  ok('pageText: an edit whose splice is never reached isn\u2019t in the spliced set',T4.spliced.has('a')&&!T4.spliced.has('b'));
  const OT=pageText([{str:'one  two\tthree\n\nfour'}]);
  ok('an object\u2019s pseudo-run: whitespace collapsed to single spaces, found by a single-space query',OT.s==='one two three four'&&findIn(OT,'three four').length===1&&J(rangeSegs(OT,...findIn(OT,'two three')[0]))==='[{"k":0,"c0":5,"c1":14}]',[OT.s,rangeSegs(OT,...findIn(OT,'two three')[0])]);}
 // textQuads (every character 5 wide at size 10; a line is 12 high, the padding 2)
 {const mk=(o)=>({x:100,y:50,w:100,h:16,size:10,text:'hello world',pad:2,font:'Helvetica',rot:0,...o}),Q=(o,a,b)=>textQuads(o,a,b),eq=(q,r)=>q.length===r.length&&q.every((v,i)=>near(v,r[i],1e-6));
  ok('textQuads: left aligned, one quad from the line\u2019s top to its bottom',eq(Q(mk({}),0,5)[0],[102,52,127,52,102,64,127,64]),Q(mk({}),0,5));
  ok('textQuads: a range inside a line starts at its characters',eq(Q(mk({}),3,5)[0],[117,52,127,52,117,64,127,64]));
  ok('textQuads: centred lines start at (w - width) / 2 (the line is 55 wide)',eq(Q(mk({align:'center'}),0,5)[0],[122.5,52,147.5,52,122.5,64,147.5,64]),Q(mk({align:'center'}),0,5));
  ok('textQuads: right aligned lines end at w - pad',eq(Q(mk({align:'right'}),0,5)[0],[143,52,168,52,143,64,168,64]),Q(mk({align:'right'}),0,5));
  {const o=mk({w:40,h:28}),q=Q(o,3,8);ok('textQuads: a range across wrapped lines gives one quad per line',q.length===2&&eq(q[0],[117,52,127,52,117,64,127,64])&&eq(q[1],[102,64,112,64,102,76,112,76]),q);}
  ok('textQuads: trailing spaces of a line aren\u2019t part of a quad',Q(mk({w:40,h:28}),5,6).length===0&&Q(mk({}),5,6).length===1);
  ok('textQuads: a larger padding moves everything in',eq(Q(mk({pad:10,h:32}),0,5)[0],[110,60,135,60,110,72,135,72]),Q(mk({pad:10,h:32}),0,5));
  {const o=mk({rot:90,x:0,y:0}),q=Q(o,0,5)[0],cx=50,cy=8,P=(lx,ly)=>{const [a,b]=rotVec(lx-50,ly-8,90);return [cx+a,cy+b];},e=[...P(2,2),...P(27,2),...P(2,14),...P(27,14)];
   ok('textQuads: a turned box turns its quads about its centre',eq(q,e),[q,e]);}
  ok('textQuads: nothing outside the text, nothing for an empty range',Q(mk({}),20,30).length===0&&Q(mk({}),4,4).length===0);}
 // cutRanges and the mark's object id when a page is copied (v1.7.2)
 ok('cutRanges: two ranges, cut from the highest down',cutRanges('hello world',[[0,2],[6,8]])==='llo rld');
 ok('cutRanges: overlapping and touching ranges merge',cutRanges('hello world',[[4,8],[2,5]])==='herld'&&cutRanges('hello world',[[0,3],[3,5]])===' world');
 ok('cutRanges: a range inside a cluster takes the whole cluster',cutRanges('a\u{1F600}b',[[2,3]])==='ab'&&cutRanges('abc',[[5,9]])==='abc'&&cutRanges('abc',[])==='abc');
 {const c=clonePage({id:'P',objs:[{id:'a',type:'text'},{id:'m',type:'redact',ot:['a',2,5,'llo']}]});
  ok('clonePage: a mark on an object\u2019s text points at the copy\u2019s own object',c.objs[1].ot[0]===c.objs[0].id&&c.objs[0].id!=='a'&&J(c.objs[1].ot.slice(1))==='[2,5,"llo"]',c.objs[1].ot);}
 // glyphMin
 ok('glyphMin counts clusters',glyphMin('e\u0301')===1&&glyphMin('\u{1F600}')===1&&glyphMin('\u00E9')===1&&glyphMin(FAM)===1&&glyphMin('a\u{1F600} b')===3&&glyphMin('office')===4&&glyphMin('The first one')===10);
}

// --- The home page (stage 7 part 2b)
ok('a greeting by the time of day, with your name',greet(8,'')==='Good morning'&&greet(13,'Peter')==='Good afternoon, Peter'&&greet(19,'')==='Good evening'&&greet(2,'')==='Good evening');
{const L=[{name:'b.pdf',pages:3,size:10,edited:5,opened:9},{name:'A10.pdf',pages:1,size:30,edited:7,opened:2},{name:'a2.pdf',pages:3,size:20,edited:1,opened:1}],N=(k,d)=>docSort(L,k,d).map(x=>x.name).join();
 ok('documents by name (numbers in order, case aside), pages, size, edits and last use; ties by last use',N('name',1)==='a2.pdf,A10.pdf,b.pdf'&&N('name',-1)==='b.pdf,A10.pdf,a2.pdf'&&N('size',-1)==='A10.pdf,a2.pdf,b.pdf'&&N('opened',-1)==='b.pdf,A10.pdf,a2.pdf'&&N('pages',1)==='A10.pdf,b.pdf,a2.pdf'&&N('edited',-1)==='A10.pdf,b.pdf,a2.pdf'&&L[0].name==='b.pdf',[N('name',1),N('pages',1),N('edited',-1)]);}
ok('the search keeps names with every word typed, case aside',docMatch('Q3 Report final.pdf','report q3')&&!docMatch('Q3 Report.pdf','report q4')&&docMatch('x.pdf','')&&docMatch('x.pdf','  ')&&docMatch('ÉTÉ.pdf','été'));
ok('a copy’s name is one not taken: (copy), then (copy 2)…',copyName('test.pdf',[])==='test (copy).pdf'&&copyName('test.pdf',['test (copy).pdf'])==='test (copy 2).pdf'&&copyName('test (copy).pdf',['Test (Copy).pdf','test (copy 2).pdf'])==='test (copy 3).pdf'&&copyName('notes',[])==='notes (copy).pdf');
ok('a typed name ends in .pdf and loses what file names can’t have',pdfName(' Q3: report ')==='Q3- report.pdf'&&pdfName('a.PDF')==='a.PDF'&&pdfName('   ')===''&&pdfName('.pdf')===''&&pdfName('a/b')==='a-b.pdf');

// --- The tab row (stage 7 part 2b)
{const mids=[50,150,250,350];
 ok('a dragged tab lands past the middles it crossed',tabSlot(0,40,mids)===0&&tabSlot(0,160,mids)===1&&tabSlot(0,360,mids)===3&&tabSlot(3,240,mids)===2&&tabSlot(3,10,mids)===0&&tabSlot(1,155,mids)===1);
 ok('the tabs it passes slide aside by its width',tabShift(1,0,2,100)===-100&&tabShift(2,0,2,100)===-100&&tabShift(3,0,2,100)===0&&tabShift(0,3,1,100)===0&&tabShift(1,3,1,100)===100&&tabShift(2,3,1,100)===100&&tabShift(1,1,1,100)===0);
 ok('moving a tab, and keys stepping through the tabs round the ends',tabMove(['a','b','c','d'],0,2).join('')==='bcad'&&tabMove(['a','b','c','d'],3,1).join('')==='adbc'&&tabStep(0,-1,3)===2&&tabStep(2,1,3)===0&&tabStep(1,1,3)===2&&tabStep(0,1,0)===-1);}

// --- How long documents are kept (stage 7 part 3)
{const D=864e5,now=1e12;
 ok('days left before a document goes, with a week at least after the setting changes',docLeft(now-85*D,90,now,0)===5&&docLeft(now-89.5*D,90,now,0)===1&&docLeft(now-91*D,90,now,0)===-1&&docLeft(now-91*D,90,now,now-2*D)===5&&docLeft(now-5*D,0,now,0)===Infinity);
 ok('warnings in the last week and the last day',docWarn(8)===null&&docWarn(7)==='soon'&&docWarn(2)==='soon'&&docWarn(1)==='now'&&docWarn(-3)==='now'&&docWarnText(3)==='Removed in 3 days: open or pin it to keep it'&&/within a day/.test(docWarnText(1)));
 const L=[{id:'a',opened:now-100*D,edited:0},{id:'b',opened:now-100*D,edited:0,pinned:true},{id:'c',opened:now-100*D,edited:0},{id:'d',opened:now-10*D,edited:0}];
 ok('documents to remove: unused too long, not pinned, not open',docExpired(L,90,now,new Set(['c']),0).map(d=>d.id).join()==='a'&&docExpired(L,0,now,new Set(),0).length===0&&docExpired(L,90,now,new Set(),now).length===0);}

// --- The tour and the storage bar (stage 7 part 4)
{const m=s=>s.length*6;
 ok('text wraps to the width it has, keeping paragraphs and long words',JSON.stringify(wrapLines('aaa bbb ccc ddd',m,42))==='["aaa bbb","ccc ddd"]'&&JSON.stringify(wrapLines('one\ntwo three',m,60))==='["one","two three"]'&&JSON.stringify(wrapLines('averyveryverylongword x',m,30))==='["averyveryverylongword","x"]');}
ok('the share of storage used, in words',pctText(0)==='0%'&&pctText(0.004)==='under 0.1%'&&pctText(2.44)==='2.4%'&&pctText(37.6)==='38%'&&pctText(100)==='100%');
ok('the tour: eleven pages, the upside-down one for Organize, steps on every group page, all in what the standard fonts can write',TOUR_PAGES.length===11&&/completely free/.test(TOUR_PAGES[0].i)&&TOUR_PAGES.findIndex(p=>p.flip)===7&&TOUR_PAGES.filter(p=>p.c).length===9&&TOUR_PAGES.filter(p=>p.c).every(p=>p.s&&p.s.length>=3)&&TOUR_PAGES.every(p=>[p.t,p.i||'',...(p.s||[])].every(s=>tourText(s)===s))&&tourText('a→b✓')==='ab');
ok('the tour’s Edit page has a step on pasting at the pointer: Escape, Ctrl+C, Ctrl+V at the pointer, Ctrl+Shift+V over the original, in WinAnsi (v1.5.0)',(x=>!!x&&/Escape/.test(x)&&/V for Select/.test(x)&&/Ctrl\+C/.test(x)&&/Ctrl\+V/.test(x)&&/pointer/.test(x)&&/Ctrl\+Shift\+V/.test(x)&&/original/.test(x)&&tourText(x)===x)(TOUR_PAGES.find(p=>p.p==='edit').s.find(x=>/Ctrl\+Shift\+V/.test(x))));
ok('the tour’s Edit page has a step on font matching: Folio matches the line’s font, and More fonts… in the Font menu shows the five closest, in WinAnsi (v1.7.0)',(x=>!!x&&/More fonts/.test(x)&&/closest/.test(x)&&/Font menu/.test(x)&&tourText(x)===x)(TOUR_PAGES.find(p=>p.p==='edit').s.find(x=>/More fonts/.test(x))));
ok('the tour’s font-matching step also says Search installed fonts… compares the fonts on the computer, naming no browser, in WinAnsi (v1.7.1)',(x=>!!x&&/Search installed fonts/.test(x)&&/your computer/.test(x)&&!/Chrome|Chromium|Edge|Opera/.test(x)&&tourText(x)===x)(TOUR_PAGES.find(p=>p.p==='edit').s.find(x=>/More fonts/.test(x))));
ok('the tour’s Edit page has a step on typing an emoji in your text (not a text box: the page adds text objects) and keeping it on download, in WinAnsi (v1.4.1)',(x=>!!x&&/emoji/.test(x)&&/your text/.test(x)&&!/text box/.test(x)&&/download/.test(x)&&tourText(x)===x)(TOUR_PAGES.find(p=>p.p==='edit').s.find(x=>/emoji/.test(x))))
ok('the tour’s Sign page says an emoji or any script typed into a field is kept as it looks on download, in WinAnsi (v1.4.2)',(x=>!!x&&/emoji/.test(x)&&/field/.test(x)&&/download/.test(x)&&tourText(x)===x)(TOUR_PAGES.find(p=>p.p==='sign').s.find(x=>/emoji/.test(x))));
ok('the tour’s Edit page has a step on typing $x^2$ and pressing Escape to see it typeset as math, after the paste step, in WinAnsi (v1.9.0)',(e=>{const a=e.findIndex(x=>/Ctrl\+Shift\+V/.test(x)),m=e.findIndex(x=>/\$x\^2\$/.test(x));return a>=0&&m===a+1&&/Add text \(T\)/.test(e[m])&&/Escape/.test(e[m])&&/typesets it as math/.test(e[m])&&/MathJax/.test(e[m])&&tourText(e[m])===e[m];})(TOUR_PAGES.find(p=>p.p==='edit').s));
ok('the tour’s Annotate page tells the reader to click the Pen again for its options',TOUR_PAGES.find(p=>p.p==='annotate').s.some(x=>/Pen/.test(x)&&/Pen again/.test(x)&&/color, thickness and opacity/.test(x)));
ok('the tour’s Eraser step says it also erases Chrome’s and Opera’s pen ink (v1.3.2)',TOUR_PAGES.find(p=>p.p==='annotate').s.some(x=>/Press E for the Eraser/.test(x)&&/Chrome’s and Opera’s pen ink/.test(x)));
ok('the tour’s Annotate page has a step that sends a filled rectangle to the back, becoming part of the page',TOUR_PAGES.find(p=>p.p==='annotate').s.some(x=>/Send to back/.test(x)&&/Fill/.test(x)&&/Ctrl\+Shift\+\[/.test(x)&&/part of the page/.test(x)));
ok('the tour’s Annotate page names the buttons the reader sees: Rectangle, Distance, Scale and the small arrow',(a=>/Rectangle/.test(a)&&/Distance/.test(a)&&/Scale/.test(a)&&a.filter(s=>/arrow beside/.test(s)).length===2)(TOUR_PAGES.find(p=>p.p==='annotate').s));

// --- Backing up to one file (stage 7 part 5a)
{const Z=zipParts([{name:'a.txt',data:new Uint8Array([1,2,3])},{name:'b/c.bin',data:{},crc:crc32(new Uint8Array([9,9])),size:2}],new Date(2026,9,11,9,5,0));
 const L1=new DataView(Z.parts[0].buffer),C2=new DataView(Z.parts[8].buffer),E=new DataView(Z.parts[10].buffer);
 ok('zip pieces: data given as a blob counts by its size and checksum, and the directory points at each entry',Z.size===30+5+3+30+7+2+46+5+46+7+22&&Z.parts.length===11&&L1.getUint32(14,true)===crc32(new Uint8Array([1,2,3]))&&C2.getUint32(42,true)===38&&C2.getUint32(16,true)===crc32(new Uint8Array([9,9]))&&C2.getUint32(24,true)===2&&E.getUint16(8,true)===2&&E.getUint32(12,true)===104&&E.getUint32(16,true)===77,Z.size);
 const S=zipStore([{name:'a.txt',data:new Uint8Array([1,2,3])}],new Date(2026,9,11,9,5,0));
 ok('zipStore is the same pieces in one buffer',S.length===30+5+3+46+5+22&&S[38]===0x50&&S[39]===0x4b&&S[40]===1&&S[41]===2);}
ok('Replace: the document a library record belongs to, ids with a slash or a number included',bkDocOf('docs','a/b')==='a/b'&&bkDocOf('states',5)==='5'&&bkDocOf('files','a/b/s/x9')==='a/b'&&bkDocOf('files','d1/a/i3')==='d1'&&bkDocOf('files',7+'/a/z')==='7');
ok('backup names, paths and extensions',bkName(new Date(2026,0,5,23,59))==='Folio backup 2026-01-05.zip'&&bkFile('d1','d1/s/x9','')==='documents/d1/s/x9.pdf'&&bkFile('d1','d1/a/i3','image/jpeg')==='documents/d1/a/i3.jpg'&&bkFile('d 1','d 1/a/q','image/svg+xml')==='documents/d_1/a/q.svg'&&bkFile('d1','d1/a/z','application/x-what')==='documents/d1/a/z.bin'&&bkExt('image/PNG; x=1')==='png');
ok('fonts by their outlines, language data by gzip',bkFontExt(new Uint8Array([0x4F,0x54,0x54,0x4F]))==='otf'&&bkFontExt(new Uint8Array([0,1,0,0]))==='ttf'&&bkOcrName('eng',new Uint8Array([0x1f,0x8b]))==='ocr/eng.traineddata.gz'&&bkOcrName('chi_sim',new Uint8Array([1]))==='ocr/chi_sim.traineddata');
ok('what a backup holds, in words',bkSummary({docs:3,fonts:1,settings:true,langs:0})==='3 documents, 1 font and the settings'&&bkSummary({docs:1})==='1 document'&&bkSummary({settings:true,langs:2})==='the settings and 2 languages'&&bkSummary({})==='nothing');
ok('records as JSON without their blobs and bytes',bkJSON({a:1,b:new Uint8Array([1]),c:new Blob(['x']),d:{e:new ArrayBuffer(2),f:'g'}})==='{"a":1,"d":{"f":"g"}}',bkJSON({a:1,b:new Uint8Array([1]),c:new Blob(['x']),d:{e:new ArrayBuffer(2),f:'g'}}));

// --- Restoring a backup (stage 7 part 5b)
{const enc=new TextEncoder(),z=zipStore([{name:'manifest.json',data:enc.encode('{"folio":"backup","v":1}')},{name:'documents/d1/state.json',data:enc.encode('{}')}]),E=zipEnd(z);
 const C=zipCentral(z.subarray(E.off,E.off+E.size),E.n),n=zipLocal(z.subarray(C[1].at,C[1].at+30)),data=new TextDecoder().decode(z.subarray(C[1].at+n,C[1].at+n+C[1].csize));
 const wc=new Uint8Array(z.length+5);wc.set(z);wc[z.length-2]=5;wc.set(enc.encode('hello'),z.length);
 ok('a zip read back: its end, its directory and an entry’s data, a comment after it too',E.n===2&&!E.zip64&&C.map(e=>e.name).join()==='manifest.json,documents/d1/state.json'&&C[1].method===0&&C[1].crc===crc32(enc.encode('{}'))&&n===30+23&&data==='{}'&&zipEnd(wc)?.off===E.off&&zipEnd(new Uint8Array(100))===null&&zipLocal(new Uint8Array(30))===-1,[E,C]);}
ok('where the backup is in the zip: the top, or the folder it was zipped in again',bkRoot(['a.txt','manifest.json'])===''&&bkRoot(['Folio backup/README.txt','Folio backup/manifest.json'])==='Folio backup/'&&bkRoot(['__MACOSX/Folio backup/._manifest.json'])===null&&bkRoot(['x/manifest.json','manifest.json'])==='');
ok('only Folio backups, and none from a newer Folio',bkCheck({folio:'backup',v:1})===''&&/newer Folio/.test(bkCheck({folio:'backup',v:2}))&&/isn’t a Folio backup/.test(bkCheck({v:1}))&&/isn’t a Folio backup/.test(bkCheck(null)));
{const M={documents:[{id:'a',name:'Report.pdf'},{id:'t',name:'Folio tour.pdf'}]};
 ok('the backup’s tour: marked, else by the settings’ tourId, else by its name when there are no settings',bkTour({documents:[{id:'a'},{id:'b',tour:true}]},null,'Folio tour.pdf')==='b'&&bkTour(M,{tourId:'t'},'Folio tour.pdf')==='t'&&bkTour(M,{tourId:''},'Folio tour.pdf')===null&&bkTour(M,null,'Folio tour.pdf')==='t');}
{const local=[{id:'a',edited:5},{id:'c',edited:3},{id:'t1',edited:9}],docs=[{id:'a',edited:7},{id:'b',edited:1},{id:'c',edited:3},{id:'t2',edited:10},{id:'e',edited:1}],P=bkPlan(local,docs,false,'t2','t1'),Q=bkPlan(local,docs,true,'t2','t1');
 const s=P.map(p=>p.id+':'+p.st+':'+(p.take?1:0)+':'+(p.over||'')).join(' ');
 ok('restoring adds what’s new and keeps what’s newer here, the two tours counting as one',s==='a:newer:1: b:new:1: c:same:0: t2:newer:1:t1 e:new:1:'&&bkPlan([{id:'a',edited:9}],[{id:'a',edited:2}],false,null,null)[0].st==='older'&&Q.every(p=>p.take&&!p.over),s);}
{const sg=n=>({url:'u'+n,kind:'sig',at:n}),S=bkSigs([sg(1),sg(3),sg(5)],[sg(2),sg(3),sg(4),{url:'i1',kind:'ini',at:7}]);
 ok('signatures from both, without repeats, the newest four of each kind',S.filter(s=>s.kind==='sig').map(s=>s.url).join()==='u2,u3,u4,u5'&&S.some(s=>s.url==='i1'),S.map(s=>s.url));}
{const here={author:'L',sigs:[{url:'1',kind:'sig',at:1}],tourId:'x',keepFrom:5,side:true,fontMRU:['a','b']},from={author:'B',sigs:[{url:'2',kind:'sig',at:2}],tourId:'y',theme:'dark',fontMRU:['c','a'],backupAt:9};
 const A=bkPrefs(here,from,false),Rp=bkPrefs(here,from,true);
 ok('settings restored: the backup’s, this browser’s own ids and dates left alone, lists combined in Add, keys only here removed in Replace',A.author==='B'&&A.theme==='dark'&&A.sigs.length===2&&A.fontMRU.join()==='a,b,c'&&!('tourId' in A)&&!('keepFrom' in A)&&!('backupAt' in A)&&!('stamps' in A)&&Rp.sigs.length===1&&('side' in Rp)&&Rp.side===undefined&&!('tourId' in Rp)&&!('keepFrom' in Rp),[A,Rp]);}

// --- Password protection (stage 7 part 6a): checked against qpdf's AES-256 (pikepdf, user Folio-u, owner Folio-o, P -3092) and Node's own AES
ok('permission flags, as Acrobat maps printing, changes and copying, and back',permP({print:'high',edit:'any',copy:true})===-4&&permP({print:'none',edit:'none',copy:false})===(0xFFFFF2C0|0)&&permP({print:'low',edit:'fill',copy:false})===(0xFFFFF0C0|4|256|512|0)&&JSON.stringify(permOf(permP({print:'low',edit:'comment',copy:true})))==='{"print":"low","edit":"comment","copy":true}'&&permOf(-4).edit==='any'&&permOf(-4).print==='high');
ok('permOf never maps a combination that is none of the five choices to a looser one: the largest subset of the file\u2019s change bits',permOf(-1028).edit==='comment'&&permOf(-1028).print==='high'&&permOf(-1028).copy&&permOf(-4-8-32-1024).edit==='fill'&&permOf(-4-32).edit==='fill'&&permOf(-4-8).edit==='comment'&&permOf(-4-8-32-256).edit==='pages'&&permOf(-4-8-256-1024).edit==='none'&&permOf(permP({print:'low',edit:'pages',copy:false})).edit==='pages'&&permOf(permP({print:'low',edit:'fill',copy:false})).edit==='fill');
ok('the Perms block: P, then T and adb, and passwords as UTF-8 at most 127 bytes',pdfHex(permsBlock(-4,new Uint8Array([1,2,3,4])))==='fcffffffffffffff5461646201020304'&&pwBytes('ü').length===2&&pwBytes('x'.repeat(200)).length===127&&pwBytes('ﬁ').length===2);
LATER.push((async()=>{
  const hx=t=>new Uint8Array(t.match(/../g).map(x=>parseInt(x,16))),nc=require('crypto');
  const dec=(alg,k,iv,d,pad)=>{const c=nc.createDecipheriv(alg,Buffer.from(k),iv?Buffer.from(iv):null);c.setAutoPadding(!!pad);return new Uint8Array(Buffer.concat([c.update(Buffer.from(d)),c.final()]));};
  const V={U:hx('f0b378e3ee53c22a5078f3cd81797a0800982bcacc3caffec75845b79c786fd057c0975b480777a24db342a454e165c0'),O:hx('dc92b1c7b31e7878529c38de780c9f8e907a7d92cf3c59b06c14bcded4ff2e9f7317551fdc1f4c118119ae50ca50555c'),
    UE:hx('ab30c82f0398e71851cb04b55709f291a03b745a190a05776a8ecc9814c4d6c4'),Perms:hx('7a7f0748c47a4c125a5218f038a7c04f'),P:-3092};
  const u=pwBytes('Folio-u'),o=pwBytes('Folio-o'),hu=await hash2B(u,V.U.slice(32,40)),ho=await hash2B(o,V.O.slice(32,40),V.U);
  ok('the AES-256 password hash (ISO 32000-2, algorithm 2.B) matches qpdf’s, for the user and the owner',pdfHex(hu)===pdfHex(V.U.slice(0,32))&&pdfHex(ho)===pdfHex(V.O.slice(0,32)),[pdfHex(hu),pdfHex(ho)]);
  const key=dec('aes-256-cbc',await hash2B(u,V.U.slice(40,48)),new Uint8Array(16),V.UE,false),pm=dec('aes-256-ecb',key,null,V.Perms,false);
  ok('qpdf’s file key from UE opens its Perms, laid out as Folio writes them',String.fromCharCode(pm[9],pm[10],pm[11])==='adb'&&(pm[0]|pm[1]<<8|pm[2]<<16|pm[3]<<24)===V.P);
  const Pf=permP({print:'low',edit:'comment',copy:false}),K=await r6Keys(pwBytes('ü-pass'),pwBytes('owner'),Pf);
  const k2=dec('aes-256-cbc',await hash2B(pwBytes('ü-pass'),K.U.slice(40,48)),new Uint8Array(16),K.UE,false),k3=dec('aes-256-cbc',await hash2B(pwBytes('owner'),K.O.slice(40,48),K.U),new Uint8Array(16),K.OE,false),pm2=dec('aes-256-ecb',k2,null,K.Perms,false);
  const s=await aesStr(await aesKey(K.key),new TextEncoder().encode('Hello, PDF')),plain=new TextDecoder().decode(dec('aes-256-cbc',K.key,s.slice(0,16),s.slice(16),true));
  ok('Folio’s own keys: UE and OE give the file key, Perms holds P, and a string decrypts with Node’s AES',K.U.length===48&&K.O.length===48&&K.UE.length===32&&pdfHex(k2)===pdfHex(K.key)&&pdfHex(k3)===pdfHex(K.key)&&pdfHex(await hash2B(pwBytes('ü-pass'),K.U.slice(32,40)))===pdfHex(K.U.slice(0,32))&&String.fromCharCode(pm2[9],pm2[10],pm2[11])==='adb'&&(pm2[0]|pm2[1]<<8|pm2[2]<<16|pm2[3]<<24)===Pf&&plain==='Hello, PDF'&&s.length===32);
})().catch(e=>ok('the AES-256 checks ran',false,String(e))));

// --- Protected PDFs read properly (stage 7 part 6b): qpdf's RC4 40-bit (R2), RC4 128-bit (R3) and AES-128 (R4) files, user u1, owner o1
{const E=new TextEncoder(),H=b=>pdfHex(b);
 ok('MD5 and RC4 test vectors',H(md5(new Uint8Array(0)))==='d41d8cd98f00b204e9800998ecf8427e'&&H(md5(E.encode('abc')))==='900150983cd24fb0d6963f7d28e17f72'&&H(md5(E.encode('The quick brown fox jumps over the lazy dog')))==='9e107d9d372bb6826bd81d3542a419d6'&&H(md5(new Uint8Array(1000).fill(97)))==='cabe45dcc9ae5b66ba86600cca6b8ba8'&&H(rc4(E.encode('Key'),E.encode('Plaintext')))==='bbf316e8d940af0ad3');
 const hx=t=>new Uint8Array(t.match(/../g).map(x=>parseInt(x,16))),id0=hx('e92ef97f92c836186b5ef5e45e58f722');
 const S2={R:2,V:1,len:40,P:-28,O:hx('c6ffd1078f62878bdc0262083006181690ea14eee7431bf2c7beb4c542c4b8fd'),U:hx('9295324587907e8b742e8938bc6d27f56e12e31a152ba40f1255e23efb38e5d0'),id0,encMeta:true};
 const S3={R:3,V:2,len:128,P:-1044,O:hx('21509ea971b71b91cc59614bb095626b99a4bab504b598eac62f5febbcb6e41e'),U:hx('0d8e476a49e89c20cb83dbc5998a8e0a0021446990b9e4114071a4d9104984c1'),id0,encMeta:true},S4={...S3,R:4,V:4};
 const k2=key2(S2,padPw(pwLatin('u1'))),k3=key2(S3,padPw(pwLatin('u1'))),k4=key2(S4,padPw(pwLatin('u1')));
 ok('the file key from the user password, as qpdf has it (revisions 2, 3 and 4), and U checks it',H(k2)==='e31639d91e'&&H(k3)==='8c423a931f3a97ca9d7f08618bd6973f'&&H(k4)===H(k3)&&userOk(S2,k2)&&userOk(S3,k3)&&!userOk(S3,key2(S3,padPw(pwLatin('nope')))),[H(k2),H(k3)]);
 ok('the owner password recovers the user’s (algorithm 7), and passwords pad and unpad',new TextDecoder().decode(unpad(ownerToUser(S2,pwLatin('o1'))))==='u1'&&new TextDecoder().decode(unpad(ownerToUser(S3,pwLatin('o1'))))==='u1'&&H(padPw(new Uint8Array(0)))===H(PDF_PAD)&&unpad(padPw(pwLatin('abc'))).length===3);
 ok('an object’s key: MD5 of the file key, its number and generation (and sAlT for AES), at most 16 bytes',objKey(k2,7,0,false).length===10&&objKey(k3,7,0,true).length===16&&H(objKey(k2,7,0,false))===H(md5(new Uint8Array([...k2,7,0,0,0,0])).slice(0,10))&&H(objKey(k3,7,0,true))!==H(objKey(k3,7,0,false)));
 ok('limits in /P, and in words',restricts(-28)&&!restricts(-4)&&restricts(permP({print:'high',edit:'any',copy:false}))&&pwLimits({print:'low',edit:'none',copy:false})==='printing in low quality only, no changes and no copying'&&pwLimits({print:'high',edit:'any',copy:true})==='nothing limited');
 ok('the author\u2019s own flags in words while locked: only assembly forbidden (P -1028) names that, none of the five choices is guessed',pwLimits({lock:true,P:-1028,print:'high',edit:'any',copy:true})==='no inserting, deleting or turning pages'&&pwLimits({lock:true,P:-1052,print:'high',edit:'any',copy:false})==='no editing and inserting, deleting or turning pages and no copying'&&pwLimits({lock:true,P:permP({print:'high',edit:'none',copy:true}),print:'high',edit:'none',copy:true})==='no changes'&&pwLimits({lock:true,P:-4,print:'high',edit:'any',copy:true})==='nothing limited');
 LATER.push((async()=>{
   const a=await secKey(S3,'o1'),b=await secKey(S3,'u1'),c=await secKey(S2,'wrong');
   const V6={R:6,V:5,U:hx('f0b378e3ee53c22a5078f3cd81797a0800982bcacc3caffec75845b79c786fd057c0975b480777a24db342a454e165c0'),O:hx('dc92b1c7b31e7878529c38de780c9f8e907a7d92cf3c59b06c14bcded4ff2e9f7317551fdc1f4c118119ae50ca50555c'),
     UE:hx('ab30c82f0398e71851cb04b55709f291a03b745a190a05776a8ecc9814c4d6c4'),OE:hx('70ec03d8312d88c2a4a4b54be0569a9e940f89cf85c8c679ac7e3a11125ca3af')};
   const u6=await secKey(V6,'Folio-u'),o6=await secKey(V6,'Folio-o'),w6=await secKey(V6,'Folio-x');
   const key=await aesKey(u6.key),enc=await aesStr(key,E.encode('a string')),back=new TextDecoder().decode(await aesDec(u6.key,enc));
   ok('whose password it is: the owner’s gives full rights and the user’s password back (RC4), the user’s opens it, a wrong one nothing; AES-256 the same, both giving one key; AESV3 strings decrypt',
     a?.auth==='owner'&&a.user==='u1'&&H(a.key)===H(k3)&&b?.auth==='user'&&c===null&&u6?.auth==='user'&&o6?.auth==='owner'&&H(u6.key)===H(o6.key)&&w6===null&&back==='a string');
 })().catch(e=>ok('the decryption checks ran',false,String(e))));}

// --- v1.2.2 size ladders for [ and ]
{const L=[2,3,4,6,8,10];
 ok('ladder: up from a rung goes to the next',stepLadder(L,4,1)===6&&stepLadder(L,4,-1)===3);
 ok('ladder: from between two rungs, the next one in that direction',stepLadder(L,5,1)===6&&stepLadder(L,5,-1)===4&&stepLadder(L,0.5,1)===2);
 ok('ladder: at the ends nothing changes',stepLadder(L,10,1)===10&&stepLadder(L,2,-1)===2&&stepLadder(L,99,1)===99&&stepLadder(L,1,-1)===1);}
// --- v1.2.2 The eraser: the capsule, the splitter, whole-object tests, file comments' geometry
{const S={x0:0,y0:0,x1:0,y1:0},at=(x,y)=>({x0:x,y0:y,x1:x,y1:y});
 {const out=eraseInk([[-20,0,20,0]],S,5,'partial');
  ok('eraser: a cut in the middle gives two pieces ending on the circle',out&&out.length===2&&near(out[0][2],-5,1e-6)&&near(out[1][0],5,1e-6)&&near(Math.hypot(out[0][2],out[0][3]),5,1e-6),out);}
 {const out=eraseInk([[-20,3,20,3]],S,5,'partial');
  ok('eraser: the cut points are on the circle off the centre line',out&&out.length===2&&near(Math.hypot(out[0][2],out[0][3]),5,1e-6)&&near(out[1][0],4,1e-6),out);}
 ok('eraser: a stroke wholly inside goes',JSON.stringify(eraseInk([[-1,0,1,1,2,0]],S,10,'partial'))==='[]');
 ok('eraser: a miss returns null',eraseInk([[-20,30,20,30]],S,5,'partial')===null&&eraseInk([[-20,30,20,30]],S,5,'whole')===null);
 {const out=eraseInk([[-30,0,30,0]],{x0:0,y0:20,x1:0,y1:-20},3,'partial');
  ok('eraser: a sweep between two samples cuts a stroke no sample touches',out&&out.length===2&&near(out[0][2],-3,1e-6)&&near(out[1][0],3,1e-6),out);}
 {const o={x:0,y:0,w:10,h:10,rot:0};setInk(o,[[50,0,50,100]]);o.rot=90;
  const A=inkAbs(o),out=eraseInk(A,at(o.x+o.w/2,o.y+o.h/2),4,'partial');
  ok('eraser: a turned drawing is cut where it shows',near(A[0][1],A[0][3],0.01)&&out&&out.length===2&&near(Math.abs(out[0][2]-o.x-o.w/2),4,0.05)&&near(Math.abs(out[1][0]-o.x-o.w/2),4,0.05),[A,out]);}
 ok('eraser: everything erased gives no strokes',eraseInk([[0,0,1,0],[1,1,2,1]],S,50,'partial').length===0);
 {const out=eraseInk([[-5,0,5,0]],S,4,'partial'),o2=eraseInk([[-6,0,6,0]],S,4,'partial');
  ok('eraser: a sliver under 2 pt goes, one of 2 pt stays',out&&out.length===0&&o2&&o2.length===2,[out,o2]);}
 {const keep=[100,100],out=eraseInk([keep,[0,0],[200,0,300,0]],S,3,'partial');
  ok('eraser: an untouched dot stays (same list), a touched one goes',out&&out.length===2&&out[0]===keep&&out[1][0]===200,out);}
 {const a=[-20,0,20,0],b=[-20,50,20,50],out=eraseInk([a,b],S,3,'whole');
  ok('eraser: whole drops only the touched strokes',out&&out.length===1&&out[0]===b,out);}
 {const out=eraseInk([[-10,0,0,0,0,10]],S,3,'partial');
  ok('eraser: a stroke around a corner is cut on both legs',out&&out.length===2&&near(out[0][2],-3)&&near(out[1][1],3),out);}
 ok('eraser: segment to segment distance',near(erSegSegD(0,0,10,0,5,-5,5,5),0)&&near(erSegSegD(0,0,10,0,0,3,10,3),3)&&near(erSegSegD(0,0,1,0,4,4,4,4),5));
 {const iv=erSegCap(-10,0,10,0,{x0:-2,y0:3,x1:2,y1:3},3);
  ok('eraser: the part of a segment inside a capsule is one exact interval',iv&&near(iv[0],0.4)&&near(iv[1],0.6),iv);}
 {const box={x:100,y:100,w:100,h:20,rot:90};// turned: shows 20 wide and 100 tall around (150,110)
  ok('eraser: a turned box is hit where it shows, not where it was',erBoxHit(at(150,65),1,box)&&!erBoxHit(at(195,110),1,box)&&!erBoxHit(at(120,110),1,box)&&erBoxHit(at(150,110),0,box));
  const L=erLocal(at(150,65),box);
  ok('eraser: erLocal turns a point into the box frame',near(L.x0,5)&&near(L.y0,10),L);
  const R={x:0,y:0,w:100,h:60,rot:0,sw:4};
  ok('eraser: an unfilled rectangle is hit on its outline only',erRectOutlineHit(at(50,2),1,R)&&erRectOutlineHit(at(1,30),1,R)&&!erRectOutlineHit(at(50,30),5,R)&&!erRectOutlineHit(at(50,20),5,R));
  ok('eraser: the outline band reaches the stroke edge, to sw/2 + R from the centre line',erRectOutlineHit(at(50,10),6,R)&&!erRectOutlineHit(at(50,10),5.9,R));
  ok('eraser: a sweep across an unfilled shape hits its line',erRectOutlineHit({x0:50,y0:-10,x1:50,y1:70},1,R));
  const E={x:0,y:0,w:100,h:60,rot:0,sw:2};
  ok('eraser: a filled ellipse is hit inside, not in the empty box corner',erEllipseHit(at(50,30),1,E,true)&&!erEllipseHit(at(3,3),1,E,true)&&erEllipseHit(at(50,0.5),0.5,E,true));
  ok('eraser: an unfilled ellipse is hit on its line only',erEllipseHit(at(50,1),1,E,false)&&!erEllipseHit(at(50,30),3,E,false)&&erEllipseHit({x0:50,y0:30,x1:50,y1:-5},1,E,false));
  ok('eraser: a diagonal line is hit near the line, not in its box corner',erLineHit(at(50,52),2,0,0,100,100,2,0,0)&&!erLineHit(at(90,10),2,0,0,100,100,2,0,0));
  ok('eraser: a closed head is its triangle: a point 8 pt past the tip misses, the head hits',!erLineHit(at(108,40),1,0,40,100,40,2,null,'closed')&&erLineHit(at(95,41),0.5,0,40,100,40,2,null,'closed')&&erLineHit(at(5,43),0.5,0,40,100,40,2,'closed',null)&&!erLineHit(at(5,43),0.5,0,40,100,40,2,null,null));
  ok('eraser: an open head is its two strokes, with no base edge (a closed one is filled there)',erLineHit(at(95,44),2,0,40,100,40,2,null,'open')&&!erLineHit(at(91,38),0.5,0,40,100,40,2,null,'open')&&erLineHit(at(91,38),0.5,0,40,100,40,2,null,'closed')&&!erLineHit(at(108,40),1,0,40,100,40,2,null,'open'));
  {const h=(k,x,y,R)=>erHeadHit(at(x,y),R,k,100,50,1,12);
   ok('eraser: a square head reaches its corners (r*sqrt2), a circle head only r, a diamond 1.3r',h('square',100+15.9,50+15.9,0.5)&&!h('circle',100+15.9,50+15.9,0.5)&&h('diamond',100+20,50,0.5)&&!h('diamond',100+22,50,0.5));
   ok('eraser: a head kind of none or missing is never hit',!h('none',100,50,5)&&!h(null,100,50,5));
   // sw 12: L=40, W=18; the miter tip reaches 6*hypot(40,18)/18 = 14.62 past the tip point, the closed head's base corners 11.05 along their outer bisector
   ok('eraser: the miter tip of an open and a closed head is hit just inside its end, not past it',h('open',113.5,50,0.3)&&h('closed',113.5,50,0.3)&&!h('open',115.5,50,0.3)&&!h('closed',115.5,50,0.3));
   ok('eraser: the base corner of a closed head reaches out along its bisector (an open head has no corner there)',h('closed',54.57,76.4,0.3)&&h('closed',54.57,23.6,0.3)&&!h('open',54.57,76.4,0.3)&&!h('closed',54.57,80.5,0.3));}
  const Q=[0,10,20,10,0,0,20,0];// PDF order: top-left, top-right, bottom-left, bottom-right
  ok('eraser: a quad is hit anywhere inside, in any corner order',erQuadsHit(at(10,5),0.5,Q)&&erQuadsHit(at(10,5),0.5,[0,10,20,10,20,0,0,0])&&!erQuadsHit(at(10,30),5,Q)&&erQuadsHit(at(10,14),5,Q));
  {const T=[15,5,5,15,5,5,15,15];/* an upright 10 pt square from (5,5), corners in a bowtie order: probed away from edges and diagonals */
   ok('eraser: a quad in PDF order is hit left and right of its bowtie crossing',erQuadsHit(at(2,5),0.5,Q)&&erQuadsHit(at(18,5),0.5,Q));
   const U=[10,0,20,10,10,20,0,10],Tu=[U[0],U[1],U[4],U[5],U[2],U[3],U[6],U[7]];/* a turned square (a diamond) with its corners crossed */
   ok('eraser: a turned quad in scrambled corner order is hit inside (off its edges and crossing), not outside its hull',erQuadsHit(at(12,7),0.5,Tu)&&erQuadsHit(at(8,13),0.5,Tu)&&!erQuadsHit(at(1,1),0.5,Tu)&&!erQuadsHit(at(19,19),0.5,Tu)&&!erQuadsHit(at(3,3),0.5,T));}
  const sq=[0,0,10,0,10,10,0,10];
  ok('eraser: a polyline is hit on its line, a polygon also inside',erPolyHit(at(5,0),1,[0,0,10,0,10,10],false,false)&&!erPolyHit(at(2,6),1,sq,true,false)&&erPolyHit(at(2,6),1,sq,true,true)&&erPolyHit(at(0,5),1,sq,true,false)&&!erPolyHit(at(0,5),0.5,[0,0,10,0,10,10,0,10],false,false));
  ok('eraser: a polyline of one point',erPolyHit(at(1,1),2,[0,0],false,false)&&!erPolyHit(at(10,10),2,[0,0],false,false));
  ok('eraser: a plain rectangle',erRectHit(at(5,5),0,0,0,10,10)&&erRectHit(at(12,5),2,0,0,10,10)&&!erRectHit(at(14,5),2,0,0,10,10)&&erRectHit({x0:-5,y0:5,x1:15,y1:5},0,0,0,10,10));
 }
}
{const xy=a=>a.map(([x,y])=>({x,y}));
 ok('fcGeom: an ink list from {x,y} arrays',JSON.stringify(fcGeom({subtype:'Ink',rect:[0,0,5,5],inkLists:[xy([[1,2],[3,4]]),xy([[5,6]])],borderStyle:{width:2}}))==='{"k":"ink","L":[[1,2,3,4],[5,6]],"w":2}');
 ok('fcGeom: an ink list from flat arrays and a Float32Array',JSON.stringify(fcGeom({subtype:'Ink',rect:[0,0,5,5],inkLists:[[1,2,3,4],new Float32Array([5,6])]}))==='{"k":"ink","L":[[1,2,3,4],[5,6]],"w":1}');
 ok('fcGeom: a polygon is closed, a polyline open',(()=>{const g=fcGeom({subtype:'Polygon',rect:[0,0,5,5],vertices:xy([[0,0],[4,0],[4,4]])}),h=fcGeom({subtype:'PolyLine',rect:[0,0,5,5],vertices:new Float32Array([0,0,4,0,4,4])});return g.k==='poly'&&g.closed&&g.P.length===6&&h.k==='poly'&&!h.closed&&h.P[2]===4;})());
 ok('fcGeom: quads, nested and flat',(()=>{const n=fcGeom({subtype:'Highlight',rect:[0,0,5,5],quadPoints:[xy([[0,10],[20,10],[0,0],[20,0]])]}),f=fcGeom({subtype:'Underline',rect:[0,0,5,5],quadPoints:new Float32Array([0,10,20,10,0,0,20,0,0,30,20,30,0,20,20,20])});return n.k==='quads'&&n.Q.length===8&&f.k==='quads'&&f.Q.length===16;})());
 ok('fcGeom: a missing field gives the rect, widened by the border width',JSON.stringify(fcGeom({subtype:'Ink',rect:[10,20,30,40]}))==='{"k":"rect","R":[9,19,31,41]}'&&JSON.stringify(fcGeom({subtype:'Square',rect:[30,40,10,20],borderStyle:{width:3}}))==='{"k":"rect","R":[7,17,33,43]}');
 ok('fcGeom: a Line is its widened rect',fcGeom({subtype:'Line',rect:[0,0,50,50],lineCoordinates:[0,0,50,50]}).k==='rect');
 ok('fcGeom: a huge ink list gives the rect',fcGeom({subtype:'Ink',rect:[0,0,5,5],inkLists:[new Float32Array(4002)]}).k==='rect');
 ok('fcGeom: two ink lists of 3000 numbers together pass the cap and give the rect',fcGeom({subtype:'Ink',rect:[0,0,5,5],inkLists:[new Float32Array(3000),new Float32Array(3000)]}).k==='rect');
 ok('fcGeom: malformed data gives the rect, and nothing at all gives null',fcGeom({subtype:'Highlight',rect:[0,0,5,5],quadPoints:[1,2,3]}).k==='rect'&&fcGeom({subtype:'Polygon',rect:[0,0,5,5],vertices:[{x:1,y:'a'}]}).k==='rect'&&fcGeom({subtype:'Ink'})===null&&fcGeom(null)===null);
 ok('fcGeom: numbers are rounded to 0.01',fcGeom({subtype:'PolyLine',rect:[0,0,1,1],vertices:[0.123456,0.987654]}).P.join()==='0.12,0.99');
}

// --- After 6b: a file's security kept as JSON; printing (before stage 8)
{const sec={V:5,R:6,P:-3092,len:256,encMeta:true,O:new Uint8Array([1,2,255]),U:new Uint8Array([0,16]),OE:new Uint8Array(0),UE:new Uint8Array([9]),id0:new Uint8Array([171])},back=secIn(JSON.parse(JSON.stringify(secOut(sec))));
 ok('a file’s security survives JSON (to unlock limits later)',back.R===6&&back.P===-3092&&pdfHex(back.O)==='0102ff'&&pdfHex(back.U)==='0010'&&back.OE.length===0&&pdfHex(back.id0)==='ab'&&back.encMeta===true);}
ok('print layout: a name per page size, one @page rule each, the scale by dpi within a pixel budget and the author’s low quality',prName(612,792)==='fp6120x7920'&&prRules([[612,792],[792,612],[612,792]])==='@page fp6120x7920{size:612pt 792pt;margin:0}\n@page fp7920x6120{size:792pt 612pt;margin:0}'&&near(prScale(300,612,792,false),300/72)&&near(prScale(300,612,792,true),150/72)&&prScale(300,5000,5000,false)<1.21&&near(prScale(150,595.28,841.89,false),150/72));
ok('print layout: a smaller pixel budget (phones) lowers the scale of a big page',prScale(300,792,1224,false,16e6)<prScale(300,792,1224,false)&&792*1224*prScale(300,792,1224,false,16e6)**2<=16.78e6&&prScale(300,792,1224,false)===prScale(300,792,1224,false,36e6));
LATER.push((async()=>{
  const hx=t=>new Uint8Array(t.match(/../g).map(x=>parseInt(x,16)));
  const V6={R:6,V:5,U:hx('f0b378e3ee53c22a5078f3cd81797a0800982bcacc3caffec75845b79c786fd057c0975b480777a24db342a454e165c0'),O:hx('dc92b1c7b31e7878529c38de780c9f8e907a7d92cf3c59b06c14bcded4ff2e9f7317551fdc1f4c118119ae50ca50555c'),
    UE:hx('ab30c82f0398e71851cb04b55709f291a03b745a190a05776a8ecc9814c4d6c4'),OE:hx('70ec03d8312d88c2a4a4b54be0569a9e940f89cf85c8c679ac7e3a11125ca3af')};
  const K=await r6Keys(pwBytes('same'),pwBytes('same'),-4),S={R:6,V:5,U:K.U,O:K.O,UE:K.UE,OE:K.OE},a=await secKey(S,'same'),o=await secKey(V6,'Folio-o'),oo=await secKey(V6,'Folio-o',true);
  ok('a password that is both the owner’s and the user’s (Folio’s own files without limits) gives full rights and is the open password too',a?.auth==='owner'&&a.user==='same'&&o?.auth==='owner'&&o.user===undefined&&oo?.auth==='owner');
})().catch(e=>ok('the both-passwords check ran',false,String(e))));

// --- v1.9.0 Inline LaTeX: Pandoc's dollar rules, the cache key, ActualText, the SVG whitelist, svgPathOps T and the matrix
{const F=t=>mathSegs(t).filter(s=>s.k==='m').map(s=>t.slice(s.ta,s.tb)).join('¦'),cov=t=>{let p=0;for(const s of mathSegs(t)){if(s.a!==p||s.b<=s.a) return false;p=s.b;}return p===t.length;},K=t=>mathSegs(t).map(s=>s.k).join('');
 ok('mathSegs: plain text is one text segment, and every case covers the whole text in order',K('plain text')==='t'&&K('')===''&&['$x$','a $x$ b','\\$a','$$x$$ y','$5 and $10','$a\n\nb$','x\\\\$y$'].every(cov));
 ok('mathSegs: $x$',F('$x$')==='x'&&JSON.stringify(mathSegs('a $x$ b').find(s=>s.k==='m'))===JSON.stringify({k:'m',a:2,b:5,ta:3,tb:4,disp:false}));
 ok('mathSegs: "$5 and $10" and "$20,000 and $30,000" are text, as in Pandoc',F('$5 and $10')===''&&F('$20,000 and $30,000')===''&&K('$5 and $10')==='t');
 ok('mathSegs: "It costs $5, and $x^2$ is math" holds only x^2; "Pay $5 or $x$" only x',F('It costs $5, and $x^2$ is math')==='x^2'&&F('Pay $5 or $x$')==='x');
 ok('mathSegs: "$x $y$" holds only y; "$a$5 $b$" only b',F('$x $y$')==='y'&&F('$a$5 $b$')==='b');
 ok('mathSegs: a space after the opener or before the closer, and a digit after the closer, make no formula',F('$ x$')===''&&F('$x $')===''&&F('$x$5')===''&&F('$x$ $y$')==='x¦y');
 ok('mathSegs: an escaped dollar outside a formula is its own segment and opens nothing',K('a \\$5 b')==='tdt'&&F('a \\$5 and $x$')==='x'&&mathSegs('a \\$5')[1].a===2&&mathSegs('a \\$5')[1].b===4);
 ok('mathSegs: an escaped dollar inside a formula is TeX and never closes it',F('$a\\$b$')==='a\\$b'&&F('$\\text{\\$}$')==='\\text{\\$}');
 ok('mathSegs: an even run of backslashes does not escape: \\\\$x$ is a formula',F('\\\\$x$')==='x'&&K('\\\\$x$')==='tm');
 ok('mathSegs: a {…} group is opaque, so a $ inside it does not close',F('$\\text{a $b$ c}$')==='\\text{a $b$ c}'&&mathSegs('$\\text{a $b$ c}$').filter(s=>s.k==='m').length===1);
 ok('mathSegs: \\{ and \\} do not count as a group, an extra } is ignored, an open group fails the attempt',F('$\\{ a$')==='\\{ a'&&F('$a}$')==='a}'&&F('$\\frac{$')===''&&K('$\\frac{$')==='t');
 ok('mathSegs: $$x$$, with spaces, and across single newlines; ta and tb leave the blanks out',(t=>{const s=mathSegs(t)[0];return s.k==='m'&&s.disp&&t.slice(s.ta,s.tb)==='x'&&s.a===0&&s.b===t.length;})('$$ x $$')&&F('$$\nx\n$$')==='x'&&mathSegs('$$\nx\n$$')[0].disp);
 ok('mathSegs: $$$$ is text; $$x$ is a $ and the formula x',K('$$$$')==='t'&&K('$$x$')==='tm'&&F('$$x$')==='x'&&mathSegs('$$x$')[0].b===1);
 ok('mathSegs: display, then the first later $$ closes; an empty or unclosed one is text',F('a $$x$$ b')==='x'&&K('$$ $$')==='t'&&K('$$x')==='t');
 ok('mathSegs: a blank line cancels an opening of either kind, also inside braces',F('$a\n\nb$')===''&&F('$$a\n \nb$$')===''&&F('$\\frac{a\n\nb}{c}$')===''&&F('$$\\frac{a\n\nb}$$')==='');
 ok('mathSegs: a single newline may be inside a formula',F('$a\nb$')==='a\nb'&&F('$$a\nb$$')==='a\nb');
 ok('mathSegs: unclosed openers are text',F('a $x')===''&&F('a $$x')===''&&F('$')===''&&F('$$')==='');
 ok('mathSegs: several formulas, display flags in order',F('$a$ and $$b$$ and $c$')==='a¦b¦c'&&mathSegs('$a$ and $$b$$ and $c$').filter(s=>s.k==='m').map(s=>s.disp?'D':'I').join('')==='IDI');
 ok('mathSegs: the memo returns the same array for the same text',mathSegs('$q$')===mathSegs('$q$')&&mathSegs('$q$')!==mathSegs('$r$'));
 {const o=mathOpenAt('a $x^2',6);ok('mathOpenAt: an opener with TeX so far',!!o&&o.a===2&&o.ta===3&&o.tb===6&&!o.disp,o);}
 {const o=mathOpenAt('$$ x',4);ok('mathOpenAt: a display opener, the blanks left out',!!o&&o.a===0&&o.ta===3&&o.disp,o);}
 ok('mathOpenAt: "$5 and $10" is an opener at the second $ (the preview refuses digits)',mathOpenAt('$5 and $10',10)?.a===7);
 ok('mathOpenAt: none inside a formula, after a closer, across a blank line, after an escaped dollar',mathOpenAt('$x^2$',3)===null&&mathOpenAt('$x$ and ',8)===null&&mathOpenAt('$a\n\nb',5)===null&&mathOpenAt('a \\$x',5)===null&&mathOpenAt('plain',5)===null);
 ok('mathOpenAt: "$$x" opens display at the first $ (the second half of a $$ is not an opener of its own)',(o=>!!o&&o.a===0&&o.ta===2&&o.disp)(mathOpenAt('$$x',3))&&mathOpenAt('a$$x^2 ',7)?.a===1);
 ok('mathSegs: a backslash before a newline does not hide a blank line, so the formula is cancelled',F('$a\\\n\nb$')===''&&F('$$a\\\n \nb$$')===''&&F('$a\\\nb$')==='a\\\nb');
 ok('mathOpenAt: a formula after another formula',mathOpenAt('$x$ $y',6)?.a===4);
 ok('mathWiden: a range inside a formula takes the whole formula, one touching its edge does not',JSON.stringify(mathWiden('a $x^2$ b',[[4,5]]))==='[[2,7]]'&&JSON.stringify(mathWiden('a $x^2$ b',[[7,8]]))==='[[7,8]]'&&JSON.stringify(mathWiden('a $x^2$ b',[[4,4]]))==='[[2,7]]');
 ok('mathWiden: an escaped dollar widens to backslash and dollar; ranges in one formula merge; others are kept',JSON.stringify(mathWiden('a \\$5',[[3,5]]))==='[[2,5]]'&&JSON.stringify(mathWiden('$a$ b $c$',[[1,2],[2,3],[5,6]]))==='[[0,3],[5,6]]'&&JSON.stringify(mathWiden('plain',[[1,3]]))==='[[1,3]]');
 ok('mathKey: inline and display differ, the version is in it, and so is the TeX',mathKey('x',true)!==mathKey('x',false)&&mathKey('x',true)===MJ_V+'|D|x'&&mathKey('x^2',false)===MJ_V+'|I|x^2'&&/\/t1$/.test(MJ_V));
 ok('mathActual: UTF-16BE with the byte order mark, a surrogate pair kept, inside the span operator',mathActualHex('$x$')==='FEFF002400780024'&&mathActualHex('é')==='FEFF00E9'&&mathActualHex('😀')==='FEFFD83DDE00'&&mathActual('$é$')==='/Span <</ActualText <FEFF002400E90024>>> BDC\n');
}
{const ML=(text,maxW=200)=>{const o={text,size:12,pad:2,font:'sans',w:maxW+4};return mathLayout(o,mathSegs(text),maxW,{w:s=>s.length*6,box:g=>({entry:{w:2,a:0.8,d:0.2,t:['svg',{}]},state:'ok'}),am:{A:0.8,D:0.2}});};
 const cov=(L,t)=>L.starts[0]===0&&L.starts.every((st,i)=>{const e=st+L.lines[i].length;return i+1<L.starts.length?(L.starts[i+1]===e||(L.starts[i+1]>e&&/^\s+$/.test(t.slice(e,L.starts[i+1])))):e<=t.length&&/^\s*$/.test(t.slice(e));});
 const one=ML('$$x$$'),ind=ML('  $$x$$'),two=ML('ab\n  $$x$$');
 ok('mathLayout: an indent before a display formula adds no line, no height, and no width',ind.lines.length===1&&ind.H===one.H&&ind.widths[0]===one.widths[0]&&ind.starts[0]===0&&ind.al[0]==='center'&&ind.segs[0].every(g=>g.k==='m'),[ind.lines,ind.H,one.H,ind.segs]);
 ok('mathLayout: "ab" then an indented display formula gives two lines, starting at 0 and 3',two.lines.length===2&&two.starts.join()==='0,3'&&two.al[1]==='center',[two.lines,two.starts]);
 ok('mathLayout: spaces after a display formula, with or without a following paragraph, add no line',ML('$$x$$  ').lines.length===1&&ML('$$x$$  \nab').lines.length===2&&ML('$$x$$  ').H===one.H&&ML('ab\n$$x$$  \ncd').lines.length===3);
 ok('mathLayout: the lines cover the text: the first starts at 0, each next one where the previous ends or after only whitespace, and nothing but whitespace follows the last',cov(ind,'  $$x$$')&&cov(two,'ab\n  $$x$$')&&cov(ML('  \t$$x$$ \n  $$y$$'),'  \t$$x$$ \n  $$y$$')&&cov(ML('ab $$x$$ cd'),'ab $$x$$ cd'));
 const LX=(al,w,wd,pad=2,la=null)=>mathLineX({w,align:al},{pad,al:[la]},0,wd);
 ok('mathLineX: a line that fits is where center, right and left put it (as the old formulas)',LX('center',100,40)===(100-40)/2&&LX('right',100,40)===100-2-40&&LX('left',100,40)===2&&LX(undefined,100,40)===2&&LX('left',100,40,2,'center')===30);
 ok('mathLineX: a line wider than the box inner width starts at the padding, whatever the alignment',['center','right','left'].every(a=>LX(a,100,120)===2&&LX(a,100,97)===2)&&LX('left',100,120,2,'center')===2);
 ok('mathLineX: a line exactly as wide as the inner width is at the padding; one a little narrower is centered a little right',LX('center',100,96)===2&&LX('right',100,96)===2&&LX('center',100,94)===3&&LX('right',100,94)===4);
}
{const SV=(...k)=>['svg',{viewBox:'0 -833.9 1008.6 844.9',width:'1ex',height:'2ex',style:'vertical-align: -0.1ex;',role:'img','aria-hidden':'true',focusable:'false',xmlns:'http://www.w3.org/2000/svg'},...k];
 const good=SV(['g',{stroke:'currentColor',fill:'currentColor','stroke-width':0,transform:'scale(1,-1)','data-mml-node':'math',class:'c',id:'i'},['path',{d:'M0 0L10 10Q5 5 6 6T7 7Z',transform:'translate(1, 2) rotate(30 1 2) matrix(1 0 0 1 0 0)','data-c':'x'}],['title',{},'tip'],['rect',{x:1,y:2,width:3,height:4,rx:1,fill:'rgba(1, 2, 3, 0.5)'}]]);
 const C=mjClean(good);
 ok('mjClean: the whitelist is kept (rotate, matrix, rgba), the ignorable names go without a mention, the root keeps its viewBox only',C.lost.length===0&&C.t[0]==='svg'&&C.t[1].viewBox==='0 -833.9 1008.6 844.9'&&C.t[1].width===undefined&&C.t[1].style===undefined&&C.t[2][0]==='g'&&C.t[2][1].transform==='scale(1,-1)'&&C.t[2][1]['data-mml-node']===undefined&&C.t[2][2][1].transform==='translate(1, 2) rotate(30 1 2) matrix(1 0 0 1 0 0)'&&C.t[2].length===4&&C.t[2][3][1].fill==='rgba(1, 2, 3, 0.5)',C);
 const D=mjClean(SV(['script',{},'alert(1)'],['foreignObject',{}],['use',{href:'#a'}],['defs',{}],['a',{href:'javascript:x'}],['path',{d:'M0 0 X',onclick:'x()',transform:'skew(3)',fill:'url(#a)',stroke:'red'}]));
 ok('mjClean: script, foreignObject, use, defs, a, on* attributes, a d with other letters, an unknown transform, url() and a color name are dropped and listed',['script','foreignObject','use','defs','a','@onclick','@d','@transform','@fill','@stroke'].every(n=>D.lost.includes(n))&&D.t.length===3&&Object.keys(D.t[2][1]).length===0,D);
 ok('mjClean: a text element keeps its string, its size without px and a known family; an unknown family becomes serif',(t=>t.lost.length===0&&t.t[2][1]['font-size']===884&&t.t[2][1]['font-family']==='serif'&&t.t[2][1]['data-variant']==='bold'&&t.t[2][2]==='é')(mjClean(SV(['text',{'font-size':'884px','font-family':'Helvetica','data-variant':'bold',transform:'scale(1,-1)'},'é']))));
 ok('mjClean: bad numbers are dropped (1e308, NaN, a string)',mjClean(SV(['rect',{x:1e308,y:'abc',width:NaN,height:4}])).lost.sort().join()==='@width,@x,@y');
 ok('mjClean: colors: #hex and rgb(a) and currentColor and none are kept, hsl() and transparent are not',(t=>t.lost.join()==='@fill'&&t.t[2][1].stroke==='currentColor')(mjClean(SV(['path',{d:'M0 0',fill:'hsl(1,2%,3%)',stroke:'currentColor'}])))&&mjClean(SV(['path',{d:'M0 0',fill:'#F00',stroke:'none'}])).lost.length===0&&mjClean(SV(['path',{d:'M0 0',fill:'transparent'}])).lost.join()==='@fill');
 ok('mjClean: a root that is not an svg gives no tree',mjClean(['g',{}]).t===null&&mjClean(null).t===null&&mjClean('x').lost.includes('root'));
 const deep=n=>{let t=['g',{}];for(let i=0;i<n;i++) t=['g',{},t];return SV(t);};
 ok('mjClean: depth 64 is allowed, deeper loses the whole tree',mjClean(deep(60)).t!==null&&mjClean(deep(80)).t===null&&mjClean(deep(80)).lost.includes('limits'));
 ok('mjClean: more than 50,000 nodes lose the whole tree',mjClean(SV(...Array.from({length:50001},()=>['g',{}]))).t===null&&mjClean(SV(...Array.from({length:40000},()=>['g',{}]))).t!==null);
 ok('mjClean: viewBox must be four numbers, preserveAspectRatio its grammar, points numbers',mjClean(['svg',{viewBox:'0 0 1'}]).lost.includes('@viewBox')&&mjClean(['svg',{viewBox:[0,0,1,2],preserveAspectRatio:'xMidYMid meet'}]).lost.length===0&&mjClean(['svg',{preserveAspectRatio:'alert'}]).lost.includes('@preserveAspectRatio')&&mjClean(SV(['polygon',{points:'0,0 1,1 2,0'}])).lost.length===0&&mjClean(SV(['polygon',{points:'0,0 x'}])).lost.includes('@points'));
 ok('mjClean: it does not change its input',(t=>{const a=JSON.stringify(t);mjClean(t);return a===JSON.stringify(t);})(good));
}
{const eq=(a,b)=>svgPathOps(a)===svgPathOps(b);
 ok('svgPathOps: T after Q reflects the control, a T chain keeps reflecting, a relative t too',eq('M0 0Q10 10 20 0T40 0','M0 0Q10 10 20 0Q30 -10 40 0')&&eq('M0 0Q10 10 20 0T40 0T60 0','M0 0Q10 10 20 0Q30 -10 40 0Q50 10 60 0')&&eq('M0 0Q10 10 20 0t20 0','M0 0Q10 10 20 0Q30 -10 40 0'));
 ok('svgPathOps: T after L (or M) has its control at the current point',eq('M0 0L10 0T20 0','M0 0L10 0Q10 0 20 0')&&eq('M5 5T9 9','M5 5Q5 5 9 9'));
 ok('svgPathOps: S after Q has its control at the current point, S after C reflects, S after S too',eq('M0 0Q10 10 20 0S30 30 40 0','M0 0Q10 10 20 0C20 0 30 30 40 0')&&eq('M0 0C1 2 3 4 5 6S7 8 9 10','M0 0C1 2 3 4 5 6C7 8 7 8 9 10')&&eq('M0 0C1 2 3 4 5 6S7 8 9 10S1 1 2 2','M0 0C1 2 3 4 5 6C7 8 7 8 9 10C11 12 1 1 2 2'));
 ok('svgPathOps: T after a Q whose T-reflection follows a C does not reflect the C',eq('M0 0C1 2 3 4 5 6T9 9','M0 0C1 2 3 4 5 6Q5 6 9 9'));
 ok('svgPathOps: implicit repeats after L, M and Q',eq('M0 0L1 1 2 2','M0 0L1 1L2 2')&&eq('M0 0 1 1','M0 0L1 1')&&eq('M0 0Q1 1 2 0 3 -1 4 0','M0 0Q1 1 2 0Q3 -1 4 0')&&eq('m0 0 1 1 1 1','M0 0L1 1L2 2'));
 ok('svgPathOps: a matrix with a flip, then the scale and the offset',svgPathOps('M0 0L10 5',1,0,0,[1,0,0,-1,0,100])==='0 100 m\n10 95 l\n'&&svgPathOps('M1 2L3 4',2,1,1,[0,1,1,0,0,0])==='5 3 m\n9 7 l\n',[svgPathOps('M1 2L3 4',2,1,1,[0,1,1,0,0,0])]);
 ok('svgPathOps: the matrix reaches the control points of curves and arcs; without it nothing changes',svgPathOps('M0 0Q10 10 20 0',1,0,0,[1,0,0,1,5,5])===svgPathOps('M5 5Q15 15 25 5')&&!/NaN/.test(svgPathOps('M0 0A10 10 0 0 1 10 10',1,0,0,[2,0,0,-2,1,1]))&&svgPathOps('M5 12.5l4.5 4.5L19 7.5',2,1,1,null)==='11 26 m\n20 35 l\n39 16 l\n');
}

{const FX=JSON.parse(require('fs').readFileSync(process.env.FOLIO_MATHFIX,'utf8')),by=id=>FX.items.find(i=>i.id===id),walk=(t,f)=>{if(!Array.isArray(t)) return;f(t);for(const k of t.slice(2)) walk(k,f);},all=(id,tag)=>{const o=[];walk(mjClean(by(id).raw).t,t=>{if(t[0]===tag) o.push(t[1]);});return o;};
 ok('fixtures: MathJax 3.2.2, the 22 formulas of the plan and the two braket ones, each with its raw tree, svg and viewBox',FX.mathjax==='3.2.2'&&FX.items.length===24&&FX.items.every(i=>Array.isArray(i.raw)&&i.raw[0]==='svg'&&/^<svg/.test(i.html))&&['x2','frac','sqrt','paren','brace','underbrace','cancel','cancelto','boxed','circle','roundedbox','longdiv','bbox','color','text','xrightarrow','arrayframe','arraydash','celsius','merror','braket','set','sum','tag'].every(id=>by(id)));
 ok('fixtures: mjClean keeps a tree for every raw one and loses nothing that is not ignorable',FX.items.every(i=>{const c=mjClean(i.raw);return c.t&&c.lost.length===0&&c.t[0]==='svg';}),FX.items.map(i=>[i.id,mjClean(i.raw).lost]).filter(x=>x[1].length));
 ok('fixtures: the cleaned trees hold only whitelisted tags and attribute names',FX.items.every(i=>{let good=true;walk(mjClean(i.raw).t,t=>{if(!MJ_TAGS.has(t[0])||Object.keys(t[1]).some(k=>!/^(x|y|x1|y1|x2|y2|cx|cy|r|rx|ry|width|height|transform|fill|stroke|stroke-width|stroke-linecap|stroke-linejoin|stroke-dasharray|d|points|viewBox|preserveAspectRatio|font-size|font-family|font-weight|font-style|data-variant)$/.test(k))) good=false;});return good;}));
 ok('fixtures: a TeX error stays visible to the cache (the merror node carries its message), and display \\tag has no viewBox: both become error entries there',(()=>{let m=null;walk(by('merror').raw,t=>{if(t[1]['data-mjx-error']) m=t[1]['data-mjx-error'];});return typeof m==='string'&&m.length>0;})()&&by('tag').viewBox===null&&mjClean(by('tag').raw).t[1].viewBox===undefined&&by('x2').viewBox==='0 -833.9 1008.6 844.9');
 ok('fixtures: the array frame and rules carry the stroke width and fill none that MathJax’s stylesheet gives them, the dashed one its dashes',(a=>a.rect.length===1&&a.rect[0]['stroke-width']===70&&a.rect[0].fill==='none'&&a.line.length===1&&a.line[0]['stroke-width']===70&&a.line[0].fill==='none'&&a.line[0]['stroke-dasharray']===undefined)({rect:all('arrayframe','rect'),line:all('arrayframe','line')})&&(l=>l.length===1&&l[0]['stroke-dasharray']==='140')(all('arraydash','line')));
 ok('fixtures: glyph paths carry the stylesheet’s stroke width of 3',all('x2','path').length===2&&all('x2','path').every(p=>p['stroke-width']===3)&&all('x2','path').every(p=>/^M/.test(p.d)));
 ok('fixtures: \\color gives #rrggbb fills and strokes on its groups; the root group is currentColor',(g=>g.some(a=>a.fill==='#ff0000'&&a.stroke==='#ff0000')&&g.some(a=>a.fill==='#0000ff')&&g[0].fill==='currentColor'&&g[0].stroke==='currentColor')(all('color','g')));
 ok('fixtures: \\text{é} is a text element with its size as a number, serif, and the character as its one string',(t=>t.length===1&&t[0]['font-size']===884&&t[0]['font-family']==='serif')(all('text','text'))&&(()=>{let s=null;walk(mjClean(by('text').raw).t,t=>{if(t[0]==='text') s=t.slice(2);});return JSON.stringify(s)==='["é"]';})());
 ok('fixtures: the boxed, circle, bbox and stretchy ones give rect, ellipse, polygon, line, nested svg or path as plain elements',all('boxed','rect').length>=1&&all('bbox','polygon').length>=1&&all('xrightarrow','svg').length>=2&&all('cancel','line').length+all('cancel','path').length>=1&&[...all('circle','ellipse'),...all('circle','path')].length>=1);
 ok('fixtures: transforms of rotate (\\cancelto) and the nested svgs of \\xrightarrow survive the whitelist',(()=>{let r=false;for(const id of ['cancelto','xrightarrow','longdiv','circle','roundedbox','cancel']) walk(mjClean(by(id).raw).t,t=>{if(/rotate\(/.test(t[1].transform||'')) r=true;});return r;})());
 // mathOps (v1.9.0 step 3a): the cleaned fixtures as PDF operators
 const MO=(id,k=0.01,x=10,y=20,col='#000000')=>mathOps(mjClean(by(id).raw).t,k,x,y,col),SY=(t,k=1,x=0,y=0,col='#000000')=>mathOps(['svg',{viewBox:'0 0 100 100'},...t],k,x,y,col),cnt=(s,re)=>(s.match(re)||[]).length;
 ok('mathOps: every fixture converts (the text-only ones give no operators), with no NaN, balanced q and Q, and only known operators',FX.items.every(i=>{const r=MO(i.id);return !r.bad&&!/NaN|Infinity|undefined/.test(r.ops)&&(r.ops===''||(r.ops.startsWith('q\n')&&r.ops.endsWith('Q\n')))&&cnt(r.ops,/^q$/gm)===cnt(r.ops,/^Q$/gm)&&r.ops.trim().split('\n').filter(Boolean).every(l=>/^(q|Q|h|W n|[-\d.e ]+ (m|l|c|rg|RG|w)|[-\d.e]+ J [-\d.e]+ j|\[[-\d.e ]*\] 0 d|[fSB])$/.test(l));}),FX.items.map(i=>{const r=MO(i.id);return [i.id,r.bad,r.ops.trim().split('\n').filter(l=>!/^(q|Q|h|W n|[-\d.e ]+ (m|l|c|rg|RG|w)|[-\d.e]+ J [-\d.e]+ j|\[[-\d.e ]*\] 0 d|[fSB])$/.test(l)).slice(0,3)];}).filter(x=>x[1]||x[2].length));
 ok('mathOps: the box lies inside the viewBox times k at (x, y) and covers most of it: x^2, \\frac, \\sum and the braced matrix',['x2','frac','sum','brace'].every(id=>{const v=by(id).viewBox.split(' ').map(Number),q=0.012,r=MO(id,q,30,40),b=r.box,e=0.01,W=v[2]*q,H=v[3]*q;return b&&b[0]>=30+v[0]*q-e&&b[2]<=30+(v[0]+v[2])*q+e&&b[1]>=40+v[1]*q-e&&b[3]<=40+(v[1]+v[3])*q+e&&b[2]-b[0]>=0.65*W&&b[3]-b[1]>=0.65*H;}),['x2','frac','sum','brace'].map(id=>[id,by(id).viewBox,MO(id,0.012,30,40).box]));
 {const a=MO('x2',0.01,0,0).box,b=MO('x2',0.02,0,0).box;ok('mathOps: doubling k doubles the box',b.every((v,i)=>Math.abs(v-2*a[i])<0.01),[a,b]);}
 ok('mathOps: each nested svg is clipped (\\xrightarrow has three: the root is not), and a formula with none has no clip',(n=>n>=1&&cnt(MO('xrightarrow').ops,/^W n$/gm)===n&&cnt(MO('xrightarrow').ops,/^q$/gm)===n+1)(all('xrightarrow','svg').length-1)&&cnt(MO('x2').ops,/^W n$/gm)===0);
 ok('mathOps: \\cancel’s line is stroked with its width (67 units times k), after the glyph',(r=>/\n0\.67 w\n/.test(r.ops)&&/\n[-\d. ]+ m\n[-\d. ]+ l\nS\n$/.test(r.ops.replace(/Q\n$/,'')))(MO('cancel')));
 ok('mathOps: a glyph is filled (f), never f*, and MathJax’s 3-unit outline is left out (pdfium draws a thin stroke a whole pixel wide); a filled shape with a wider stroke is still B',/\nf\n/.test(MO('x2').ops)&&!/f\*|\nB\n|\n[\d.]+ w\n/.test(MO('x2').ops)&&/\nB\n/.test(SY([['path',{d:'M0 0L10 0L10 10Z',fill:'currentColor',stroke:'currentColor','stroke-width':20}]]).ops));
 ok('mathOps: \\cancelto’s path is rotated: the same tree without the rotate gives other points, and a 90 degree turn is exact',MO('cancelto').ops!==mathOps((function strip(t){return Array.isArray(t)?[t[0],Object.fromEntries(Object.entries(t[1]).filter(([k,v])=>!/rotate\(/.test(v))),...t.slice(2).map(strip)]:t;})(mjClean(by('cancelto').raw).t),0.01,10,20,'#000').ops&&(r=>r.ops==='q\n0 0 0 RG\n1 w\n0 J 0 j\n[] 0 d\n0 10 m\n0 20 l\nS\nQ\n')(SY([['path',{d:'M10 0L20 0',transform:'rotate(90)',fill:'none',stroke:'currentColor','stroke-width':1}]])),SY([['path',{d:'M10 0L20 0',transform:'rotate(90)',fill:'none',stroke:'currentColor','stroke-width':1}]]).ops);
 ok('mathOps: rotate about a point, and a translate then a scale compose in order',(r=>r.ops.includes('10 10 m\n10 0 l\n'))(SY([['path',{d:'M10 0L0 0',transform:'rotate(90 5 5)',fill:'none',stroke:'currentColor','stroke-width':1}]]))&&(r=>r.ops.includes('12 22 m\n14 24 l\n')&&r.ops.includes('2 w\n'))(SY([['g',{transform:'translate(10,20) scale(2)'},['path',{d:'M1 1L2 2',fill:'none',stroke:'currentColor','stroke-width':1}]]])),[SY([['g',{transform:'translate(10,20) scale(2)'},['path',{d:'M1 1L2 2',fill:'none',stroke:'currentColor','stroke-width':1}]]]).ops]);
 ok('mathOps: the array’s frame and rule are stroked 70 units wide with fill none, and the dashed one has its dashes scaled',(r=>/\n0\.7 w\n/.test(r.ops)&&cnt(r.ops,/\nS\n/g)===2&&!/ f\n/.test(r.ops)&&r.ops.includes('h\nS\n'))(MO('arrayframe'))&&MO('arraydash').ops.includes('[1.4] 0 d\n'),[MO('arraydash').ops.split('\n').filter(l=>/ d$| w$/.test(l))]);
 ok('mathOps: \\boxed draws its rect as a closed path, stroked',(r=>r.ops.includes('h\nS\n')&&/\n0\.67 w\n/.test(r.ops)&&cnt(r.ops,/ l\n/g)>=3)(MO('boxed')));
 ok('mathOps: the rounded box and the circle use arcs (curves), closed and stroked; the plain rect has none',cnt(MO('roundedbox').ops,/ c\n/g)>=4&&cnt(MO('circle').ops,/ c\n/g)>=4&&MO('circle').ops.includes('h\nS\n')&&MO('roundedbox').ops.includes('h\nS\n'));
 ok('mathOps: \\color gives RGB fills for the named parts, the rest is the text color',(r=>r.ops.includes('1 0 0 rg\n')&&r.ops.includes('0 0 1 rg\n')&&cnt(r.ops,/ rg\n/g)===2)(MO('color'))&&MO('x2',0.01,0,0,'#ff8000').ops.includes('1 0.502 0 rg\n')&&SY([['path',{d:'M0 0L9 0L9 9Z',fill:'rgb(0, 128, 0)'}]]).ops.includes('0 0.502 0 rg\n'));
 ok('mathOps: a transparent color is not painted, nor an unreadable one (never black), nor a stroke of width 0',SY([['path',{d:'M0 0L9 0L9 9Z',fill:'rgba(0,0,0,0)'}]]).ops===''&&SY([['path',{d:'M0 0L9 0L9 9Z',fill:'hsl(1,2%,3%)'}]]).ops===''&&SY([['path',{d:'M0 0L9 0L9 9Z',fill:'none',stroke:'red','stroke-width':3}]]).ops===''&&SY([['path',{d:'M0 0L9 0L9 9Z',fill:'none',stroke:'#f00','stroke-width':0}]]).ops==='');
 ok('mathOps: a fill is f, a stroke S, both B; colors are written once for runs of the same one',(s=>s.ops.includes('f\n')&&!/B|S\n/.test(s.ops.replace(/ RG/g,'')))(SY([['path',{d:'M0 0L9 0L9 9Z',fill:'#123456'}]]))&&(r=>cnt(r.ops,/ rg\n/g)===1&&cnt(r.ops,/\nf\n/g)===2)(SY([['path',{d:'M0 0L9 0L9 9Z',fill:'#123456'}],['path',{d:'M1 1L9 1L9 8Z',fill:'#123456'}]])));
 ok('mathOps: \\text{é} is one texts item at the formula’s baseline, with its size, serif and not bold',(r=>r.texts.length===1&&r.texts[0].s==='é'&&Math.abs(r.texts[0].fs-884*0.01)<1e-9&&Math.abs(r.texts[0].x-10)<1e-9&&Math.abs(r.texts[0].y-20)<1e-9&&r.texts[0].fam==='serif'&&!r.texts[0].bold&&!r.texts[0].italic&&r.texts[0].fill==='#000000'&&r.ops===''&&r.box&&r.box[2]>r.box[0])(MO('text')),MO('text').texts);
 ok('mathOps: a text’s variant gives bold and italic, its fill the color, and one with fill none is not listed',(r=>r.texts[0].bold&&r.texts[0].italic&&r.texts[0].fill==='#00ff00'&&r.texts[0].fam==='monospace')(SY([['text',{'data-variant':'bold-italic','font-family':'monospace','font-size':500,fill:'#00ff00'},'x']]))&&SY([['text',{'font-size':500,fill:'none'},'x']]).texts.length===0);
 ok('mathOps: a nested svg is clipped to its rect, scaled by its viewBox (meet, centered) and moved',(r=>r.ops.includes('0 0 m\n100 0 l\n100 50 l\n0 50 l\nh\nW n\n')&&r.ops.includes('25 0 m\n75 50 l\nS\n'))(SY([['svg',{x:0,y:0,width:100,height:50,viewBox:'0 0 50 50'},['path',{d:'M0 0L50 50',fill:'none',stroke:'#000','stroke-width':1}]]])));
 ok('mathOps: a nested svg’s state is restored after it (the next shape sets its own color again)',(r=>cnt(r.ops,/ rg\n/g)===2&&r.ops.indexOf('Q\n')<r.ops.lastIndexOf(' rg\n'))(SY([['svg',{x:0,y:0,width:10,height:10},['path',{d:'M0 0L9 0L9 9Z',fill:'#102030'}]],['path',{d:'M0 0L9 0L9 9Z',fill:'#102030'}]])));
 ok('mathOps: an unknown element, a bad transform, a NaN and a non-svg root give bad with no output',[SY([['foreignObject',{}]]),SY([['path',{d:'M0 0L1 1',transform:'skew(3)'}]]),SY([['path',{d:'M0 0L1 1',transform:'rotate(1 2)'}]]),SY([['rect',{x:NaN,y:0,width:1,height:1}]]),SY([['path']]),SY([['svg',{x:0,y:0,width:10,height:10,viewBox:'0 0 0 5'}]]),mathOps(['g',{}],0.01,0,0,'#000'),mathOps(null,0.01,0,0,'#000'),mathOps(mjClean(by('x2').raw).t,NaN,0,0,'#000')].every(r=>r.bad===true&&r.ops===''&&r.texts.length===0&&r.box===null));
 ok('mathOps: it does not change its input, and gives the same result twice',(t=>{const a=JSON.stringify(t),r=mathOps(t,0.01,1,2,'#000'),s=mathOps(t,0.01,1,2,'#000');return a===JSON.stringify(t)&&r.ops===s.ops&&JSON.stringify(r.box)===JSON.stringify(s.box);})(mjClean(by('brace').raw).t));
 ok('mathOps: the dashed rule keeps its dashes scaled by the matrix, a dotted one with round caps keeps its zero-length dashes',SY([['g',{transform:'scale(2)'},['line',{x1:0,y1:0,x2:9,y2:0,'stroke-width':1,'stroke-dasharray':'0,140','stroke-linecap':'round'}]]]).ops.includes('[0 280] 0 d\n')&&SY([['line',{x1:0,y1:0,x2:9,y2:0,'stroke-width':1,'stroke-dasharray':'0,0'}]]).ops.includes('[] 0 d\n'));
}
// --- v1.9.0 math layout: formulas as units, display lines, tall and deep formulas, shown strings, caret and quads (stub cache; every character is 0.5 em)
{const MO=(text,x={})=>({text,size:10,pad:0,w:200,lh:1.2,font:'sans',math:true,x:0,y:0,rot:0,...x});
 const ent=(tex,w,a,d,disp=false)=>{MathCache.table.set((disp?'D':'I')+'|'+tex,{w,a,d,id:++MathCache.seq});};
 const run=f=>{const m0=mathFor,off0=MathJaxLoad.off;mathFor=o=>o.math===true&&mathSegs(o.text).some(g=>g.k!=='t');LayoutCache.clear();MathCache.table.clear();MathCache.needed.length=0;try{return f();}finally{mathFor=m0;MathJaxLoad.off=off0;LayoutCache.clear();}};
 const J=a=>JSON.stringify(a);
 run(()=>{ent('x',1,0.8,0);
  const T='The quick brown fox jumps\n\nEnd and\n$x$',o=MO(T,{w:60}),L=layoutText(o),old=layoutText({...o,math:false}),n=old.lines.length-1;
  ok('math layout: paragraphs without a formula lay out exactly like the plain path',L.m>0&&J(L.lines.slice(0,n))===J(old.lines.slice(0,n))&&J(L.starts.slice(0,n))===J(old.starts.slice(0,n))&&J(L.widths.slice(0,n))===J(old.widths.slice(0,n)),[L.lines,old.lines]);
  const P=MO('plain words only',{w:60,math:true}),LP=layoutText(P);ok('math layout: a text without a formula is the plain layout',LP.y===undefined&&LP.m===undefined);});
 run(()=>{ent('xy',2,0.8,0);
  const L=layoutText(MO('aa $xy$, bb',{w:35}));
  ok('math layout: a formula is one unit and keeps its punctuation',J(L.lines)==='["aa ","$xy$, ","bb"]'&&L.segs[1].length===2&&L.segs[1][0].k==='m'&&L.segs[1][0].x===0&&L.segs[1][0].w===20&&L.segs[1][1].s===','&&L.segs[1][1].x===20,[L.lines,L.segs]);
  const A=layoutText(MO('aa $xy$ bb',{auto:true,w:10}));ok('math layout: the text runs between formulas are measured whole',J(A.lines)==='["aa $xy$ bb"]'&&A.segs[0][0].w===15&&A.segs[0][1].x===15&&A.segs[0][2].x===35&&A.segs[0][2].w===15&&A.widths[0]===50,A.segs);});
 run(()=>{ent('wide',10,0.8,0);
  const a=layoutText(MO('$wide$',{auto:true})),b=layoutText(MO('ab $wide$ cd',{w:40}));
  ok('math layout: a formula wider than the box overflows alone, and widens an auto box',a.W===100&&a.lines.length===1&&b.lines.length===3&&b.widths[1]===100&&b.W>=100,[a.W,b.lines,b.widths]);});
 run(()=>{ent('xy',2,0.8,0);
  const L=layoutText(MO('$xy$ abcdefghij',{w:20}));
  ok('math layout: a word wider than an empty line is broken by clusters, and no line is wider than the box',J(L.lines)==='["$xy$ ","abcd","efgh","ij"]'&&L.widths.every(v=>v<=20.01),[L.lines,L.widths]);
  const U=layoutText(MO('abcdefghij $xy$',{w:20}));ok('math layout: a long word before a formula breaks the same way',U.lines.slice(0,3).join('|')==='abcd|efgh|ij '&&U.widths.every(v=>v<=20.01||U.lines[U.widths.indexOf(v)].includes('$')),[U.lines,U.widths]);});
 run(()=>{ent('S',3,1,0.3,true);
  const L=layoutText(MO('a $$S$$ b'));
  ok('math layout: a display formula has its own centered line, with the spaces after it',J(L.lines)==='["a ","$$S$$ ","b"]'&&J(L.al)==='[null,"center",null]'&&J(L.starts)==='[0,2,8]'&&L.segs[1].length===1&&L.widths[1]===30,[L.lines,L.al,L.starts]);
  ok('math layout: no empty line where a display formula starts or ends a paragraph',layoutText(MO('$$S$$')).lines.length===1&&layoutText(MO('$$S$$\nb')).lines.length===2&&layoutText(MO('a\n$$S$$')).lines.length===2&&layoutText(MO('$$S$$ ')).lines.length===1);
  const W2=layoutText(MO('a $$S$$ b',{w:40}));ok('math layout: a display formula in a wrapped box is centered too',J(W2.al)==='[null,"center",null]');
  MathCache.table.clear();LayoutCache.clear();const U=layoutText(MO('a $$Q$$ b'));
  MathJaxLoad.off=()=>true;LayoutCache.clear();const F=layoutText(MO('a $$Q$$ b'));
  ok('math layout: a display formula that is waiting, or shown as typed, is centered on its own line as well',J(U.al)==='[null,"center",null]'&&U.segs[1][0].st==='wait'&&J(F.al)==='[null,"center",null]'&&F.segs[1][0].st==='off',[U.segs[1],F.segs[1]]);});
 run(()=>{ent('T',1,1.5,0.5);ent('s',1,0.5,0.1);
  const o=MO('a\n$T$ $s$',{pad:2}),L=layoutText(o);
  const b0=(12-(0.905+0.212)*10)/2+9.05;
  ok('math layout: a tall and deep formula adds space above and below its line, and y, hs and H follow',near(L.ex[1],15-b0,1e-9)&&near(L.eb[1],5-(12-b0),1e-9)&&L.ex[0]===0&&L.eb[0]===0&&L.y[0]===2&&near(L.y[1],14,1e-9)&&near(L.hs[1],12+L.ex[1]+L.eb[1],1e-9)&&near(L.H,L.y[1]+L.hs[1]+2,1e-9),[L.ex,L.eb,L.y,L.hs,L.H]);
  ok('math layout: baselineOf per line, with the space above',near(baselineOf(o,0),2+b0,1e-9)&&near(baselineOf(o,1),14+L.ex[1]+b0,1e-9),[baselineOf(o,0),baselineOf(o,1)]);
  const bk=BaseFix.kick;BaseFix.kick=()=>{};try{const tx={},tp={},op=MO('plain',{math:false,pad:2}),o0=MO('$T$ x',{pad:2}),L0=layoutText(o0);BaseFix.want(tx,o0,L0);BaseFix.want(tp,op,layoutText(op));
   ok('BaseFix.want: the baseline within the first line is the same for a tall first line and for plain text',L0.ex[0]>5&&near(tx._bw,b0/10,1e-9)&&near(tp._bw,b0/10,1e-9),[tx._bw,tp._bw]);}finally{BaseFix.kick=bk;}});
 run(()=>{MathCache.table.set('I|bad',{err:'Missing close brace',id:++MathCache.seq});ent('nan',NaN,1,0);
  const o=MO('p $x\ny$ $bad$ $nan$ q',{auto:true}),L=layoutText(o),g=L.segs[0].filter(s=>s.k==='m');
  ok('math layout: waiting, error and non-finite formulas are laid out as their shown string, a newline shown as a space',g.map(s=>s.st).join()==='wait,err,err'&&g[0].s==='$x y$'&&g[0].w===25&&g[1].s==='$bad$'&&g[1].e.err==='Missing close brace'&&g[2].s==='$nan$'&&L.lines[0]==='p $x\ny$ $bad$ $nan$ q'&&L.ex[0]===0,[g,L.lines]);
  LayoutCache.clear();MathCache.needed.length=0;layoutText(o);/* a layout-cache miss */layoutText(o);/* a hit */
  ok('math layout: a waiting formula asks the cache for it on every layout call, a layout-cache hit too (twice in two calls: a miss, then a hit)',MathCache.needed.filter(k=>k==='I|x\ny').length===2,MathCache.needed);
  MathJaxLoad.off=()=>true;LayoutCache.clear();const L2=layoutText(o);ok('math layout: with MathJax unavailable a formula is off and nothing is asked',L2.segs[0].filter(s=>s.k==='m')[0].st==='off',L2.segs[0]);});
 run(()=>{ent('xy',2,0.8,0);
  const o=MO('ab $xy$ cd cost \\$5 now'),L=layoutText(o);o.h=L.H;
  const sw=(y,m)=>{const r=new Set();for(let x=0;x<=m;x+=0.5) r.add(caretAt(o,{x,y}));return [...r].sort((p,q)=>p-q);};
  ok('math layout: a click past a formula puts the caret after it, on it, at its nearer end',caretAt(o,{x:36,y:6})===7&&caretAt(o,{x:30,y:6})===7&&caretAt(o,{x:20,y:6})===3&&caretAt(o,{x:16,y:6})===3,[caretAt(o,{x:36,y:6}),caretAt(o,{x:30,y:6}),caretAt(o,{x:20,y:6})]);
  ok('math layout: a formula and a \\$ take the caret only at their ends',!sw(6,200).some(c=>c>3&&c<7)&&!sw(6,200).includes(17)&&sw(6,200).includes(16)&&sw(6,200).includes(18),sw(6,200));
  const q=textQuads(o,4,5),r=textQuads(o,8,9),s=textQuads(o,17,18);
  ok('math layout: a range inside a formula or a \\$ is highlighted as the whole unit',q.length===1&&near(q[0][0],15)&&near(q[0][2],35)&&s.length===1&&near(s[0][2]-s[0][0],5),[q,s]);
  ok('math layout: a range after a formula starts where the text is drawn',r.length===1&&near(r[0][0],40)&&near(r[0][2],45)&&near(r[0][5],L.H),[r]);
  const d=MO('b\n$xy$',{x:0,y:0});d.h=layoutText(d).H;const qd=textQuads(d,2,3);ok('math layout: quads of a later line take that line’s top and its extra height',qd.length===1&&qd[0][1]>=layoutText(d).y[1]-1e-9,qd);});
 run(()=>{ent('x',1,0.8,0);
  const o=MO('p $x$ $y$'),L1=layoutText(o);ent('y',1,0.8,0);const L2=layoutText(o);
  ok('math layout: a formula landing gives its text a new layout (the stamp changes)',L1!==L2&&L1.segs[0][3].st==='wait'&&L2.segs[0][3].st==='ok'&&layoutText(o)===L2,[L1.m,L2.m]);
  const o2=MO('q $x$'),M1=layoutText(o2);ent('z',1,0.8,0);ent('y',3,0.8,0);ok('math layout: another formula landing leaves this layout as it was',layoutText(o2)===M1&&layoutText(o)!==L2);});
}
// --- v1.8.0 download options (pure): presets, resolution, new sizes, the taint rule, the walker, what qualifies, PNG predictors, the JPEG scanner
{const J=JSON.stringify;
 {const B=dlOpts('balanced'),S=dlOpts('small'),C0=dlOpts('custom',null),C1=dlOpts('custom',{dpi:300,q:90,streams:false,thumbs:true});
  ok('download presets: Original is nothing, Balanced is 150 dpi above 200 at 0.75, Small 100 above 150 at 0.6 with thumbnails going',dlOpts('original')===null&&J(B)===J({preset:'balanced',to:150,above:200,q:0.75,streams:true,thumbs:false})&&J(S)===J({preset:'small',to:100,above:150,q:0.6,streams:true,thumbs:true}),[B,S]);
  ok('download presets: Custom with nothing remembered is Balanced’s resolution and quality, with 1.25 times as the threshold',C0.preset==='custom'&&C0.to===150&&C0.above===187.5&&C0.q===0.75&&C0.streams===true&&C0.thumbs===false,C0);
  ok('download presets: Custom keeps its dpi, stores q whole and uses q/100, keeps its flags',C1.to===300&&C1.above===375&&C1.q===0.9&&C1.streams===false&&C1.thumbs===true,C1);
  const G=[dlOpts('custom',{dpi:123,q:41,streams:'yes',thumbs:1}),dlOpts('custom',{dpi:'300',q:0.9}),dlOpts('custom',{q:100}),dlOpts('custom',{q:40}),dlOpts('custom',{q:95}),dlOpts('custom','x'),dlOpts('custom',[1])];
  ok('download presets: Custom reads garbage as the defaults (dpi 150, q 75, streams on, thumbnails off); the ends 40 and 95 stay',G.slice(0,3).every(o=>o.to===150&&o.q===0.75&&o.streams===true&&o.thumbs===false)&&G[3].q===0.4&&G[4].q===0.95&&G.slice(5).every(o=>o.to===150&&o.q===0.75),G);
  ok('download presets: an unknown or odd preset reads as Original',[undefined,null,'',7,'huge','toString','__proto__','constructor',{}].every(p=>dlOpts(p,{dpi:300})===null));
  ok('download presets: every dpi of the list is accepted',[300,200,150,100,72].every(d=>dlOpts('custom',{dpi:d}).to===d&&dlOpts('custom',{dpi:d}).above===1.25*d));}
 {const ppi=(C,W=300,H=300,u)=>{const r=optPpi(C,W,H,u);return r&&r.map(v=>Math.round(v*1000)/1000);};
  ok('optPpi: 300 px drawn 72 pt wide is 300 ppi',J(ppi([72,0,0,72,0,0]))==='[300,300]',ppi([72,0,0,72,0,0]));
  ok('optPpi: turned 90 degrees, flipped and mirrored read the same',J(ppi([0,72,-72,0,10,10]))==='[300,300]'&&J(ppi([-72,0,0,72,72,0]))==='[300,300]'&&J(ppi([72,0,0,-72,0,72]))==='[300,300]');
  ok('optPpi: the two axes are separate (a 600 by 300 px picture at 72 by 72 pt)',J(ppi([72,0,0,72,0,0],600,300))==='[600,300]');
  ok('optPpi: a slanted picture takes its edge lengths (edge 2 is 80.5 pt long, so 268.3 ppi)',J(ppi([72,0,36,72,0,0]))==='[300,268.328]',ppi([72,0,36,72,0,0]));
  ok('optPpi: UserUnit 2 doubles the page’s points, so halves the resolution',J(ppi([72,0,0,72,0,0],300,300,2))==='[150,150]');
  ok('optPpi: a zero-length side draws nothing (null); a matrix that isn’t finite makes NaN',optPpi([0,0,0,72,0,0],300,300,1)===null&&optPpi([72,0,0,0,0,0],300,300,1)===null&&optPpi([Infinity,0,0,72,0,0],300,300,1).every(v=>Number.isNaN(v)));
  ok('optNeed: uses at 3 in (100 ppi) and 1 in (300 ppi): the 3 in use decides, so 100, whatever the order',J(optNeed([[100,100],[300,300]]))==='[100,100]'&&J(optNeed([[300,300],[100,100]]))==='[100,100]');
  ok('optNeed: per axis; no use is null; a NaN use is NaN',J(optNeed([[100,300],[300,100]]))==='[100,100]'&&optNeed([])===null&&optNeed(null)===null&&Number.isNaN(optNeed([[100,100],[NaN,50]])[0])&&optNeed([[100,100],[NaN,50]])[1]===50);
  const Bo=dlOpts('balanced'),So=dlOpts('small'),Co=dlOpts('custom',{dpi:150});
  ok('optSize: Balanced leaves 199 and 200 ppi alone and shrinks 201 to 150',optSize(2000,1000,199,199,Bo)===null&&optSize(2000,1000,200,200,Bo)===null&&J(optSize(2010,1005,201,201,Bo))==='[1500,750]',optSize(2010,1005,201,201,Bo));
  ok('optSize: Small leaves 150 alone and shrinks 151 to 100',optSize(1500,1500,150,150,So)===null&&J(optSize(1510,1510,151,151,So))==='[1000,1000]');
  ok('optSize: Custom 150 leaves 187 alone and shrinks 188',optSize(1870,1870,187,187,Co)===null&&J(optSize(1880,1880,188,188,Co))==='[1500,1500]');
  ok('optSize: only the axis above the threshold changes; the other keeps its pixels',J(optSize(3000,2000,450,100,Bo))==='[1000,2000]'&&J(optSize(3000,2000,100,450,Bo))==='[3000,667]');
  ok('optSize: never larger, at least one pixel, nothing for NaN or Infinity or no options',optSize(10,10,5000,5000,{to:100000,above:1,q:0.5})===null&&J(optSize(3,3,100000,100000,Bo))==='[1,1]'&&optSize(100,100,NaN,300,Bo)===null&&optSize(100,100,Infinity,300,Bo)===null&&optSize(100,100,100,100,null)===null);
  ok('optSize: the largest use rule end to end (3000 px drawn at 216 pt and at 72 pt: 3 in and 1 in; Balanced gives 450 x 300)',(()=>{const n=optNeed([optPpi([216,0,0,144,0,0],3000,2000,1),optPpi([72,0,0,48,0,0],3000,2000,1)]);return J(optSize(3000,2000,n[0],n[1],Bo))==='[450,300]';})());
  ok('optScale: a soft mask of the colour’s size follows it; one of half the size is scaled by the same ratio; never larger',J(optScale(1000,1000,1000,1000,500,400))==='[500,400]'&&J(optScale(500,500,1000,1000,500,400))==='[250,200]'&&optScale(100,100,1000,1000,1500,1500)===null);
  ok('optScale: a mask that doesn’t change stays (null); one axis alone; at least 1 px',optScale(500,500,1000,1000,1000,1000)===null&&J(optScale(1000,800,1000,800,500,800))==='[500,800]'&&J(optScale(2,2,1000,1000,1,1))==='[1,1]'&&optScale(1,1,1000,1000,1,1)===null);
  ok('optSteps: halves while the halved size is at least twice the target, then the exact size; an axis that doesn’t shrink stays',J(optSteps(4000,3000,500,375))==='[[2000,1500],[1000,750],[500,375]]'&&J(optSteps(1000,800,600,480))==='[[600,480]]'&&J(optSteps(3000,2000,1000,2000))==='[[1000,2000]]'&&J(optSteps(8000,100,1000,100))==='[[4000,100],[2000,100],[1000,100]]',[optSteps(4000,3000,500,375),optSteps(8000,100,1000,100)]);
  ok('optKeep: 89% is kept, 90% is dropped',optKeep(1000,899)&&optKeep(1000,890)&&!optKeep(1000,900)&&!optKeep(1000,1200));}
 // the taint rule on hand-made graphs: [kind, {key:child}, extras]; kinds Page and Pages are types, Form and Image subtypes
 {const T=spec=>{const nodes={};for(const id of Object.keys(spec)){const [ty,kids,ex]=spec[id];nodes[id]={id,type:ty==='Page'||ty==='Pages'?ty:undefined,subtype:ty==='Form'||ty==='Image'?ty:undefined,kids:Object.entries(kids||{}),...ex};}return h=>nodes[h]||null;};
  const base=over=>({cat:['d',{Pages:'P'}],info:['d',{}],P:['Pages',{Kids:'K'}],K:['a',{'#0':'p1'}],p1:['Page',{Resources:'R1',Parent:'P'}],R1:['d',{XObject:'X1'}],X1:['d',{Im1:'img1'}],img1:['Image',{}],...over});
  const cl=(spec,ids)=>{const c=optTaint(['cat','info'],T(spec)).clean;return ids.map(i=>c.has(i)?1:0).join('');};
  const annot={p1:['Page',{Resources:'R1',Annots:'AN'}],AN:['a',{'#0':'a1'}],a1:['d',{AP:'AP1'}],AP1:['d',{N:'fm'}]};
  ok('optTaint: a page’s image is clean',cl(base(),['img1'])==='1');
  ok('optTaint: the same image also in an annotation’s appearance is tainted',cl(base({...annot,fm:['Form',{Resources:'R2'}],R2:['d',{XObject:'X2'}],X2:['d',{I:'img1'}]}),['img1'])==='0');
  ok('optTaint: a resource dict shared by the page and an appearance form that draws the image larger is tainted',cl(base({...annot,fm:['Form',{Resources:'R1'}]}),['img1'])==='0');
  const f1={X1:['d',{Im1:'img1',F:'f1'}],f1:['Form',{Resources:'R3'}],R3:['d',{XObject:'X3'}],X3:['d',{I:'img2'}],img2:['Image',{}]};
  ok('optTaint: a form drawn by the page and also used as an appearance has tainted images (the page’s other image stays clean)',cl(base({...f1,...annot,AP1:['d',{N:'f1'}]}),['img1','img2'])==='10');
  ok('optTaint: the form without the appearance use keeps its image clean (the control of the row above)',cl(base(f1),['img1','img2'])==='11');
  ok('optTaint: an image in a pattern’s resources and on the page is tainted',cl(base({R1:['d',{XObject:'X1',Pattern:'PT'}],PT:['d',{P1:'pat'}],pat:['d',{Resources:'R4'}],R4:['d',{XObject:'X1'}]}),['img1'])==='0');
  const t3={FN:['d',{F1:'t3'}],t3:['d',{CharProcs:'CP'}],CP:['d',{}]};
  ok('optTaint: a bare Type3 font in the page’s resources taints the page’s images when the resources borrow (and not otherwise)',cl(base({...t3,R1:['d',{XObject:'X1',Font:'FN'},{borrow:true}]}),['img1'])==='0'&&cl(base({...t3,R1:['d',{XObject:'X1',Font:'FN'}]}),['img1'])==='1');
  ok('optTaint: /Thumb pointing at an image taints it; so does /Alternates',cl(base({p1:['Page',{Resources:'R1',Thumb:'img1'}]}),['img1'])==='0'&&cl(base({X1:['d',{Im1:'img1',Im2:'alt'}],alt:['Image',{}],img1:['Image',{Alternates:'AL'}],AL:['a',{'#0':'alt'}]}),['img1','alt'])==='10');
  ok('optTaint: a soft mask with two parents taints both parents and itself',cl(base({X1:['d',{Im1:'img1',Im2:'img2'}],img1:['Image',{SMask:'sm'}],img2:['Image',{SMask:'sm'}],sm:['Image',{}]}),['img1','img2','sm'])==='000');
  ok('optTaint: a soft mask with one parent leaves the pair clean',cl(base({img1:['Image',{SMask:'sm'}],sm:['Image',{}]}),['img1','sm'])==='11');
  ok('optTaint: an image both drawn and used as a soft mask is tainted with its parent',cl(base({X1:['d',{Im1:'img1',Im2:'img2'}],img1:['Image',{}],img2:['Image',{SMask:'img1'}]}),['img1','img2'])==='00');
  ok('optTaint: /P, /Pg, /Dest and /Parent back to pages stop at pages (the page’s own image stays clean)',cl(base({p1:['Page',{Resources:'R1',Annots:'AN',Parent:'P'}],AN:['a',{'#0':'a1'}],a1:['d',{P:'p1',Pg:'p1',Dest:'p1',Parent:'P'}]}),['img1'])==='1');
  ok('optTaint: a cycle in the graph ends',cl(base({X1:['d',{Im1:'img1',F:'f1'}],f1:['Form',{Resources:'R5'}],R5:['d',{XObject:'X1'}]}),['img1'])==='1'&&cl(base({a:['d',{b:'b'}],b:['d',{a:'a'}],p1:['Page',{Resources:'R1',Annots:'a'}]}),['img1'])==='1');
  {const s={...f1,ST:['d',{K:'se'}],se:['d',{K:'mcr'}],mcr:['d',{Type:'MCR',Stm:'f1'}],OL:['d',{First:'oi'}],oi:['d',{SE:'se'}]};
   ok('optTaint: a structure tree whose MCR /Stm points at a form, and an outline item whose /SE reaches it, leave the form’s image clean',cl(base({...s,cat:['d',{Pages:'P',StructTreeRoot:'ST',Outlines:'OL'}]}),['img1','img2'])==='11');
   ok('optTaint: the same links from somewhere that isn’t inert (the catalog’s /Names) taint it',cl(base({...s,cat:['d',{Pages:'P',Names:'ST'}]}),['img1','img2'])==='10');}
  ok('optTaint: borrowed resources taint the page’s images and what they reach (a form’s image too)',cl(base({...f1,R1:['d',{XObject:'X1'},{borrow:true}]}),['img1','img2'])==='00');
  ok('optTaint: a soft mask also listed in an appearance’s /XObject dict leaves its parent alone',cl(base({...annot,img1:['Image',{SMask:'sm'}],sm:['Image',{}],fm:['Form',{Resources:'R2'}],R2:['d',{XObject:'X2'}],X2:['d',{S:'sm'}]}),['img1','sm'])==='00');
  ok('optTaint: an image in a second page’s own resource dict stays clean when the first page’s is tainted',cl(base({K:['a',{'#0':'p1','#1':'p2'}],...annot,fm:['Form',{Resources:'R1'}],p2:['Page',{Resources:'R9'}],R9:['d',{XObject:'X9'}],X9:['d',{I:'img9'}],img9:['Image',{}]}),['img1','img9'])==='01');}
 // the walker
 {const ops=s=>csOps(s),img=(k,w=300,h=300)=>({t:'img',k,w,h}),fm=(k,m,res,s)=>({t:'form',k,m,res,ops:()=>typeof s==='function'?s():ops(s)});
  const RR=tbl=>({xo:(res,name)=>(tbl[res]||{})[name]||null,uu:1});
  {const R=RR({pg:{F1:fm('F1',[2,0,0,2,0,0],'fr','1.5 0 0 1.5 0 0 cm 72 0 0 48 0 0 cm /ImB Do')},fr:{ImB:img('B',2400,1600)}}),W=optWalk({ops:ops('q /F1 Do Q'),res:'pg'},R);
   ok('optWalk: a form’s /Matrix and its own cm both count (2 x 1.5 x 72 pt is 3 in: 800 ppi)',W.bad===false&&W.uses.get('B').length===1&&near(W.uses.get('B')[0][0],800)&&near(W.uses.get('B')[0][1],800)&&W.dicts.has('pg')&&W.dicts.has('fr'),[...W.uses]);}
  {const R=RR({pg:{F1:fm('F1',null,null,'/Im1 Do'),Im1:img('i1')}}),W=optWalk({ops:ops('q 72 0 0 72 0 0 cm /F1 Do Q'),res:'pg'},R);
   ok('optWalk: a form without resources uses its parent’s, and without a matrix draws in the caller’s space',W.bad===false&&W.uses.get('i1').length===1&&near(W.uses.get('i1')[0][0],300),[...W.uses]);}
  {const R=RR({pg:{Im1:img('i1'),F1:fm('F1',null,null,'Q Q Q')}}),W=optWalk({ops:ops('q 72 0 0 72 0 0 cm /F1 Do /Im1 Do Q'),res:'pg'},R);
   ok('optWalk: a Q with an empty stack inside a form doesn’t pop the caller’s state',W.uses.get('i1').length===1&&near(W.uses.get('i1')[0][0],300),[...W.uses]);}
  {const R=RR({pg:{F1:fm('F1',null,null,'/F1 Do /Im1 Do'),Im1:img('i1')}}),W=optWalk({ops:ops('/F1 Do'),res:'pg'},R);
   ok('optWalk: a form that draws itself is bad (cycle) and the walk ends',W.bad==='cycle');}
  {const chain=n=>{const t={pg:{}};for(let i=1;i<=n;i++) t.pg['F'+i]=fm('F'+i,null,null,i<n?'/F'+(i+1)+' Do':'/Im1 Do');t.pg.Im1=img('i1');return RR(t);},W24=optWalk({ops:ops('/F1 Do'),res:'pg'},chain(24)),W25=optWalk({ops:ops('/F1 Do'),res:'pg'},chain(25));
   ok('optWalk: 24 forms deep is fine, 25 is bad (depth)',W24.bad===false&&W24.uses.has('i1')&&W25.bad==='depth',[W24.bad,W25.bad]);}
  {const R=RR({pg:{Im1:img('i1')}}),s='/Im1 Do '.repeat(10),a=optWalk({ops:ops(s),res:'pg'},R,{ops:5}),b=optWalk({ops:ops(s),res:'pg'},R,{ops:5}),c=optWalk({ops:ops(s),res:'pg'},R);
   ok('optWalk: the operator cap is per call (two calls both go bad, a call under the cap doesn’t)',a.bad==='ops'&&b.bad==='ops'&&c.bad===false&&c.uses.get('i1').length===10);}
  {const R=RR({pg:{Im1:img('i1')}}),W=optWalk({ops:ops('/Nope Do /PS Do BI /W 1 /H 1 /CS /G /BPC 8 ID x EI /Im1 Do /Im1 Do'),res:'pg'},R);
   ok('optWalk: a missing name and an inline image are ignored; one image drawn twice has two uses',W.bad===false&&W.uses.size===1&&W.uses.get('i1').length===2,[...W.uses]);}
  {const R=RR({pg:{ImP:img('p1'),F1:fm('F1',null,'fr','/ImP Do')},fr:{}}),W=optWalk({ops:ops('/F1 Do'),res:'pg'},R);
   ok('optWalk: a name a form’s own resources lack is looked up in the page’s',W.uses.has('p1'));}
  {const R=RR({pg:{F1:fm('F1',null,null,()=>null)}}),W=optWalk({ops:ops('/F1 Do'),res:'pg'},R),W2=optWalk({ops:null,res:'pg'},R);
   ok('optWalk: a form that can’t be read, or a page that can’t, is bad (unreadable)',W.bad==='unreadable'&&W2.bad==='unreadable');}
  {const R=RR({pg:{Im1:img('i1')}});R.uu=2;const W=optWalk({ops:ops('72 0 0 72 0 0 cm /Im1 Do'),res:'pg'},R);
   ok('optWalk: the page’s UserUnit is in the resolution',near(W.uses.get('i1')[0][0],150));}
  {const R=RR({pg:{F1:fm('F1',[2,0,0,1,0,0],'fr','72 0 0 72 0 0 cm /Im1 Do')},fr:{Im1:img('i1')}}),W=optWalk({ops:ops('0.70710678 0.70710678 -0.70710678 0.70710678 0 0 cm /F1 Do'),res:'pg'},R);
   ok('optWalk: a form’s matrix goes before the caller’s turn, not after it (a turned page and a stretched form: 150 by 300 ppi, not 190 by 190)',near(W.uses.get('i1')[0][0],150,0.01)&&near(W.uses.get('i1')[0][1],300,0.01),[...W.uses]);}}
 // what qualifies
 {const jp=o=>({sof:0xC0,w:100,h:80,comps:3,prec:8,adobe:null,exif:[],icc:[],...o}),QB=o=>({subtype:'Image',w:100,h:80,bpc:8,cs:'DeviceRGB',filter:['FlateDecode'],parms:null,...o}),why=o=>{const r=optQual(o);return r.ok?'ok':r.why;};
  const bad=(name,o)=>ok('optQual: '+name+' is left alone',why(o)!=='ok',optQual(o));
  ok('optQual: plain 8-bit RGB, gray and ICC (N 1 and N 3) Flate qualify, with their facts',(()=>{const a=optQual(QB()),b=optQual(QB({cs:'DeviceGray'})),c=optQual(QB({cs:{icc:3}})),d=optQual(QB({cs:{icc:1}}));return a.ok&&a.kind==='flate'&&a.comps===3&&a.pred===1&&!a.gray&&!a.icc&&b.gray&&b.comps===1&&c.icc&&c.comps===3&&d.icc&&d.gray;})());
  bad('16 bits per component',QB({bpc:16}));bad('an image mask',QB({imageMask:true,cs:'DeviceGray'}));bad('a /Mask',QB({mask:true}));bad('a /Decode',QB({decode:true}));bad('/SMaskInData',QB({smaskInData:1}));bad('/Alternates',QB({alternates:true}));
  bad('an Indexed colour space',QB({cs:'Indexed'}));bad('DeviceCMYK',QB({cs:'DeviceCMYK'}));bad('ICCBased N 4',QB({cs:{icc:4}}));bad('two filters',QB({filter:['ASCII85Decode','FlateDecode']}));bad('LZW',QB({filter:['LZWDecode']}));bad('external data (/F)',QB({f:true}));
  bad('more than 16384 pixels a side',QB({w:16385,h:10}));bad('more than 50 million pixels',QB({w:8000,h:7000}));
  ok('optQual: /DecodeParms as a dict, as a one-element array, null, [null] and <</Predictor 1>> all qualify; two entries don’t',[{Predictor:1},[{Predictor:1}],null,[null],[]].every(p=>why(QB({parms:p}))==='ok')&&why(QB({parms:[null,null]}))!=='ok'&&why(QB({parms:'x'}))!=='ok');
  ok('optQual: PNG predictors 10 to 15 with Colors, 8 bits and Columns = width qualify (pred is kept), gray too',[10,11,12,13,14,15].every(p=>{const r=optQual(QB({parms:{Predictor:p,Colors:3,BitsPerComponent:8,Columns:100}}));return r.ok&&r.pred===p;})&&optQual(QB({cs:'DeviceGray',parms:{Predictor:15,Colors:1,Columns:100}})).pred===15);
  bad('/Predictor 15 with /Columns missing (the default 1 isn’t the width)',QB({parms:{Predictor:15,Colors:3}}));bad('/Predictor 15 with /Colors missing on RGB',QB({parms:{Predictor:15,Columns:100}}));
  bad('TIFF predictor 2',QB({parms:{Predictor:2,Colors:3,Columns:100}}));bad('a predictor with 16 bits',QB({parms:{Predictor:15,Colors:3,Columns:100,BitsPerComponent:16}}));bad('a predictor with the wrong width',QB({parms:{Predictor:15,Colors:3,Columns:99}}));
  const DQ=o=>QB({filter:['DCTDecode'],jpeg:jp(),...o});
  ok('optQual: baseline, extended and progressive JPEGs qualify, and an ICC profile inside doesn’t matter',[0xC0,0xC1,0xC2].every(m=>{const r=optQual(DQ({jpeg:jp({sof:m})}));return r.ok&&r.kind==='dct'&&r.comps===3;})&&why(DQ({jpeg:jp({icc:[[2,100]]})}))==='ok');
  bad('a lossless JPEG (SOF 3)',DQ({jpeg:jp({sof:0xC3})}));bad('a 12-bit JPEG',DQ({jpeg:jp({prec:12})}));bad('a JPEG whose width differs from the dict',DQ({jpeg:jp({w:101})}));bad('a JPEG whose height differs',DQ({jpeg:jp({h:79})}));bad('a JPEG with 4 components',DQ({jpeg:jp({comps:4})}));bad('a JPEG with 1 component under DeviceRGB',DQ({jpeg:jp({comps:1})}));bad('a DCT stream with no scan result',DQ({jpeg:null}));
  ok('optQual: Adobe transform 0 on 3 components is left alone, transform 1 qualifies, and a gray JPEG with Adobe is fine',why(DQ({jpeg:jp({adobe:{transform:0}})}))!=='ok'&&why(DQ({jpeg:jp({adobe:{transform:1}})}))==='ok'&&why(DQ({cs:'DeviceGray',jpeg:jp({comps:1,adobe:{transform:0}})}))==='ok');
  ok('optQual: a DCT with /DecodeParms [null] or <</Predictor 1>> qualifies; other parameters (ColorTransform) don’t',why(DQ({parms:[null]}))==='ok'&&why(DQ({parms:{Predictor:1}}))==='ok'&&why(DQ({parms:{ColorTransform:0}}))!=='ok');
  const SM=o=>({subtype:'Image',w:50,h:40,bpc:8,cs:'DeviceGray',filter:['FlateDecode'],parms:null,...o});
  ok('optQual: a soft mask of any size qualifies with its predictor; Matte, /Decode, a DCT mask, a non-gray mask, 16 bits, /F or a wrong predictor width leave the image alone',(()=>{const r=optQual(QB({smask:SM()})),r2=optQual(QB({smask:SM({parms:{Predictor:15,Colors:1,Columns:50}})}));return r.ok&&r.smask.pred===1&&r2.ok&&r2.smask.pred===15;})()&&[{matte:true},{decode:true},{filter:['DCTDecode']},{cs:'DeviceRGB'},{bpc:16},{f:true},{parms:{Predictor:15,Colors:1,Columns:49}}].every(o=>why(QB({smask:SM(o)}))!=='ok'));
  ok('optQual: a soft mask beside a JPEG colour image qualifies as well',why(DQ({smask:SM()}))==='ok');
  ok('optQual: an image with no filter and no parameters qualifies as Flate with no predictor; /DecodeParms refuses it; other filters still don’t',(()=>{const r=optQual(QB({filter:[]}));return r.ok&&r.kind==='flate'&&r.pred===1&&r.comps===3;})()&&why(QB({filter:[],parms:{Predictor:15,Colors:3,Columns:100}}))==='parameters'&&why(QB({filter:[],parms:{}}))==='parameters'&&why(QB({filter:['ASCII85Decode']}))==='filter');
  ok('optQual: a soft mask with no filter and no parameters qualifies with pred 1; with /DecodeParms it is refused',(()=>{const r=optQual(QB({smask:SM({filter:[]})}));return r.ok&&r.smask.pred===1;})()&&why(QB({smask:SM({filter:[],parms:{Predictor:15,Colors:1,Columns:50}})}))==='soft mask parameters'&&why(DQ({smask:SM({filter:[]})}))==='ok');}
 // PNG predictors
 {const ref=(f,x,a,b,c)=>{const p=a+b-c,pa=Math.abs(p-a),pb=Math.abs(p-b),pc=Math.abs(p-c);return (x-(f===0?0:f===1?a:f===2?b:f===3?((a+b)>>1):(pa<=pb&&pa<=pc?a:pb<=pc?b:c)))&255;};
  const enc=(S,cols,comps,fs)=>{const rl=cols*comps,rows=S.length/rl,o=new Uint8Array(rows*(rl+1));for(let r=0;r<rows;r++){const f=fs[r%fs.length];o[r*(rl+1)]=f;for(let i=0;i<rl;i++){const a=i>=comps?S[r*rl+i-comps]:0,b=r?S[(r-1)*rl+i]:0,c=r&&i>=comps?S[(r-1)*rl+i-comps]:0;o[r*(rl+1)+1+i]=ref(f,S[r*rl+i],a,b,c);}}return o;};
  let seed=12345;const rnd=()=>{seed=(seed*1103515245+12345)&0x7fffffff;return seed>>16&255;};
  const same=(a,b)=>!!a&&!!b&&a.length===b.length&&a.every((v,i)=>v===b[i]);
  for(const comps of [1,3]){const cols=17,rows=9,S=new Uint8Array(cols*comps*rows).map((_,i)=>i%7===0?rnd():(i*3+rnd()%5)&255);
   for(const f of [0,1,2,3,4]) ok('pngUnpredict: filter '+f+', '+(comps===1?'gray':'RGB')+', gives the samples back',same(pngUnpredict(enc(S,cols,comps,[f]),cols,comps),S));
   ok('pngUnpredict: rows that cycle through all five filters, '+(comps===1?'gray':'RGB'),same(pngUnpredict(enc(S,cols,comps,[0,4,2,3,1]),cols,comps),S));}
  ok('pngUnpredict: a Paeth row after a None row (only b: 3 over 5 is 8), and a Paeth row with equal distances',J([...pngUnpredict(new Uint8Array([0,5,4,3]),1,1)])==='[5,8]'&&(()=>{const S=new Uint8Array([10,20,15,30,5,25]);return same(pngUnpredict(enc(S,2,1,[4]),2,1),S);})());
  ok('pngUnpredict: a bad filter byte (5) is null, a length that isn’t whole rows is null, empty is null',pngUnpredict(new Uint8Array([5,1,2]),2,1)===null&&pngUnpredict(new Uint8Array([0,1,2,3]),2,1)===null&&pngUnpredict(new Uint8Array(0),2,1)===null);
  {const S=new Uint8Array(40*3*12).map(()=>rnd()),P=pngPredict(S,40,3);
   ok('pngPredict: round-trips through pngUnpredict (random RGB)',same(pngUnpredict(P,40,3),S)&&P.length===12*(40*3+1));
   const S1=new Uint8Array(30*20).map((_,i)=>(i%30)*3+(i/30|0)*2);
   ok('pngPredict: round-trips a smooth gray picture, and picks a prediction filter, not None, for it',same(pngUnpredict(pngPredict(S1,30,1),30,1),S1)&&pngPredict(S1,30,1)[0]!==0);
   const ramp=new Uint8Array([10,11,12,13,14,15,16,17]);
   ok('pngPredict: a ramp row picks Sub (1)',pngPredict(ramp,8,1)[0]===1,[...pngPredict(ramp,8,1)]);
   const down=new Uint8Array([10,9,8,7,6,5,4,3]);
   ok('pngPredict: a row whose residuals are -1 (255 as bytes) picks by the signed sum (Sub, 17), not the unsigned one (None would win)',pngPredict(down,8,1)[0]===1&&J([...pngPredict(down,8,1)].slice(1))==='[10,255,255,255,255,255,255,255]',[...pngPredict(down,8,1)]);
   ok('pngPredict: a flat row picks None (the first of equal sums wins); a length that isn’t whole rows is null',pngPredict(new Uint8Array([0,0,0,0]),4,1)[0]===0&&pngPredict(new Uint8Array(0),4,1)===null&&pngPredict(new Uint8Array(5),4,1)===null);}}
 // the JPEG scanner on hand-made files
 {const seg=(m,data)=>[0xFF,m,(data.length+2)>>8,(data.length+2)&255,...data],str=s=>[...s].map(c=>c.charCodeAt(0));
  const sof=(m,prec,h,w,n)=>seg(m,[prec,h>>8,h&255,w>>8,w&255,n,...[...Array(n)].flatMap((_,i)=>[i+1,0x11,0])]);
  const EXIF=seg(0xE1,[...str('Exif\0\0'),77,77,0,42,0,0,0,8,0,0]),XMP=seg(0xE1,str('http://ns.adobe.com/xap/1.0/\0<x/>')),JFIF=seg(0xE0,str('JFIF\0\x01\x01\0\0\x01\0\x01\0\0')),ICC=(i,n,len)=>seg(0xE2,[...str('ICC_PROFILE\0'),i,n,...new Array(len).fill(7)]),ADOBE=t=>seg(0xEE,[...str('Adobe'),0,100,0,0,0,0,t]),MPF=seg(0xE2,str('MPF\0abcdef'));
  const SCAN=[0xFF,0xDA,0,8,1,1,0,0,63,0,0x12,0x34,0xFF,0x00,0xFF,0xD0,0x56,0xFF,0xD9];
  const mk=(...ss)=>new Uint8Array([0xFF,0xD8,...ss.flat(),...SCAN]),eq=(a,b)=>a.length===b.length&&a.every((v,i)=>v===b[i]);
  const j1=mk(JFIF,EXIF,XMP,ICC(1,1,10),ADOBE(1),sof(0xC0,8,300,400,3)),s1=jpegScan(j1);
  ok('jpegScan: size, components, precision, the SOF marker, Exif, ICC and Adobe, each with its segment range',s1&&s1.sof===0xC0&&s1.w===400&&s1.h===300&&s1.comps===3&&s1.prec===8&&s1.exif.length===1&&s1.icc.length===1&&s1.adobe.transform===1&&j1[s1.exif[0][0]]===0xFF&&j1[s1.exif[0][0]+1]===0xE1&&s1.exif[0][1]-s1.exif[0][0]===EXIF.length&&s1.icc[0][1]-s1.icc[0][0]===ICC(1,1,10).length,s1);
  ok('jpegScan: a progressive file (SOF2), a gray one, a 12-bit one and Adobe transform 0',jpegScan(mk(sof(0xC2,8,10,20,3))).sof===0xC2&&jpegScan(mk(sof(0xC0,8,10,20,1))).comps===1&&jpegScan(mk(sof(0xC1,12,10,20,3))).prec===12&&jpegScan(mk(ADOBE(0),sof(0xC0,8,10,20,3))).adobe.transform===0&&jpegScan(mk(sof(0xC0,8,10,20,3))).adobe===null);
  ok('jpegScan: a DHT (0xC4) isn’t a frame header; a file with no frame header, a truncated one and a non-JPEG are null',jpegScan(mk(seg(0xC4,[0,1,2,3]),sof(0xC0,8,1,2,3))).sof===0xC0&&jpegScan(mk(JFIF))===null&&jpegScan(j1.subarray(0,30))===null&&jpegScan(new Uint8Array([1,2,3,4,5]))===null&&jpegScan(new Uint8Array(0))===null);
  ok('jpegScan: a frame header of height 0 (a DNL file) says h 0',jpegScan(mk(sof(0xC0,8,0,20,3))).h===0);
  const f1=new Uint8Array([0xFF,0xD8,0xFF,0xFF,0xFF,...EXIF.slice(1),...sof(0xC0,8,5,6,3),...SCAN]),sf=jpegScan(f1);
  ok('jpegScan: fill bytes before a marker are skipped (the segment starts at the last 0xFF)',sf&&sf.exif.length===1&&sf.w===6&&sf.h===5&&f1[sf.exif[0][0]]===0xFF&&f1[sf.exif[0][0]+1]===0xE1);
  const b1=jpegBare(j1),sb=jpegScan(b1);
  ok('jpegBare: drops the Exif APP1 and the ICC APP2, keeps APP0, the XMP APP1 and Adobe, and the frame header is the same',sb&&sb.exif.length===0&&sb.icc.length===0&&sb.w===400&&sb.h===300&&sb.adobe.transform===1&&b1.length===j1.length-EXIF.length-ICC(1,1,10).length&&eq(mk(JFIF,XMP,ADOBE(1),sof(0xC0,8,300,400,3)),b1),[b1.length,j1.length]);
  ok('jpegBare: the scan, with its restart markers and 0xFF00 stuffing, is copied byte for byte',eq(b1.subarray(b1.length-SCAN.length),new Uint8Array(SCAN)));
  const big=mk(ICC(1,2,60000),ICC(2,2,5000),sof(0xC0,8,7,8,3)),sg=jpegScan(big);
  ok('jpegBare: a profile in two APP2 chunks goes entirely',sg.icc.length===2&&eq(jpegBare(big),mk(sof(0xC0,8,7,8,3))));
  ok('jpegBare: other APP2 segments (MPF) stay',eq(jpegBare(mk(MPF,EXIF,sof(0xC0,8,7,8,3))),mk(MPF,sof(0xC0,8,7,8,3))));
  ok('jpegBare: with nothing to drop it returns the very same bytes; a non-JPEG too',(()=>{const j=mk(JFIF,sof(0xC0,8,7,8,3)),x=new Uint8Array([1,2,3]);return jpegBare(j)===j&&jpegBare(x)===x;})());
  const bf=jpegBare(f1);
  ok('jpegBare: with fill bytes before the dropped segment the file stays valid and loses the Exif',jpegScan(bf)&&jpegScan(bf).exif.length===0&&jpegScan(bf).w===6);}
 // on real files
 if(dir){
  const fs=require('fs'),path=require('path'),zlib=require('zlib'),rd=f=>new Uint8Array(fs.readFileSync(path.join(dir,f))),same=(a,b)=>a.length===b.length&&a.every((v,i)=>v===b[i]);
  const idat=f=>{const b=rd(f),parts=[];for(let i=8;i<b.length;){const n=(b[i]<<24|b[i+1]<<16|b[i+2]<<8|b[i+3])>>>0,t=String.fromCharCode(b[i+4],b[i+5],b[i+6],b[i+7]);if(t==='IDAT') parts.push(Buffer.from(b.subarray(i+8,i+8+n)));i+=12+n;}return new Uint8Array(zlib.inflateSync(Buffer.concat(parts)));};
  for(const [nm,comps] of [['gray',1],['rgb',3]]){const raw=idat('dl-'+nm+'.png'),filt=new Set();for(let r=0;r<48;r++) filt.add(raw[r*(64*comps+1)]);
   ok('pngUnpredict: a real encoder’s '+nm+' PNG (several different filters among its rows) gives the raw samples back',filt.size>1&&same(pngUnpredict(raw,64,comps),rd('dl-'+nm+'.raw')),[...filt]);}
  const s6=jpegScan(rd('orient6.jpg')),sc=jpegScan(rd('cmyk.jpg')),si=jpegScan(rd('dl-icc.jpg')),sx=jpegScan(rd('dl-exifxmp.jpg')),sr=jpegScan(rd('dl-rst.jpg'));
  ok('jpegScan on real files: orient6.jpg has Exif, gray.jpg one component, cmyk.jpg four with Adobe, prog.jpg SOF 2, a Pillow JPEG with an sRGB profile has ICC',s6.exif.length===1&&s6.w===400&&s6.h===300&&s6.comps===3&&jpegScan(rd('gray.jpg')).comps===1&&sc.comps===4&&!!sc.adobe&&jpegScan(rd('prog.jpg')).sof===0xC2&&si.icc.length>=1&&si.exif.length===0,[s6,sc,si]);
  ok('jpegBare on real files: the Exif goes and the XMP and APP0 stay; the ICC goes; the size is the same',(()=>{const b=jpegBare(rd('dl-exifxmp.jpg')),t=Buffer.from(b).toString('latin1'),s=jpegScan(b),ib=jpegBare(rd('dl-icc.jpg')),is=jpegScan(ib);return sx.exif.length===1&&s.exif.length===0&&t.includes('ns.adobe.com/xap/1.0/')&&t.includes('JFIF')&&s.w===sx.w&&s.h===sx.h&&is.icc.length===0&&is.w===si.w&&ib.length<rd('dl-icc.jpg').length;})());
  ok('jpegBare on a Pillow JPEG with restart markers: with an Exif segment spliced in and dropped again, the file is the one it was',(()=>{const o=rd('dl-rst.jpg'),ex=[0xFF,0xE1,0,16,...[...'Exif\0\0'].map(c=>c.charCodeAt(0)),77,77,0,42,0,0,0,8],w=new Uint8Array([...o.subarray(0,2),...ex,...o.subarray(2)]);return sr.w===64&&jpegScan(w).exif.length===1&&same(jpegBare(w),o)&&Buffer.from(o).includes(Buffer.from([0xFF,0xD0]));})());
 }else SKIP('download options on real files: Pillow');
}
ok('the tour’s Export page has a step on Download options right after the Ctrl+E step: the arrow beside Download PDF, shrinking pictures, Ctrl+Shift+E, in WinAnsi (v1.8.0)',(e=>{const a=e.findIndex(x=>/Ctrl\+E/.test(x)),m=e.findIndex(x=>/Download options/.test(x));return a>=0&&m===a+1&&/arrow beside Download PDF/.test(e[m])&&/shrink the pictures/.test(e[m])&&/Ctrl\+Shift\+E/.test(e[m])&&tourText(e[m])===e[m];})(TOUR_PAGES.find(p=>p.p==='export').s));
ok('the tour’s Export page has a step on flattening right after the Download options step, in WinAnsi (v1.8.1)',(e=>{const m=e.findIndex(x=>/Download options/.test(x)),f=e.findIndex(x=>/flatten pages to images/i.test(x));return m>=0&&f===m+1&&/Download options/.test(e[f])&&tourText(e[f])===e[f];})(TOUR_PAGES.find(p=>p.p==='export').s));
// --- v1.8.1 flatten pages to images (pure): the choice, the options, the page ops, the samples, what stays, the scale
ok('flChoice keeps each valid value',[72,150,300].every(d=>flChoice({dpi:d}).dpi===d)&&flChoice({fmt:'jpeg'}).fmt==='jpeg'&&flChoice({fmt:'png'}).fmt==='png'&&flChoice({keep:true}).keep===true&&JSON.stringify(flChoice({dpi:300,fmt:'jpeg',keep:true,on:true,extra:1}))==='{"dpi":300,"fmt":"jpeg","keep":true}');
ok('flChoice turns garbage into 150 dpi, PNG and no recognized text',[{dpi:99},{dpi:'300'},{dpi:null},{fmt:'gif'},{fmt:null},{keep:'yes'},{keep:1},null,undefined,'x',7].every(f=>JSON.stringify(flChoice(f))==='{"dpi":150,"fmt":"png","keep":false}'),[flChoice({dpi:99}),flChoice({keep:'yes'})]);
{const o1=dlOpts('balanced'),fl={on:true,dpi:300,fmt:'jpeg',keep:true,junk:1};
 ok('dlWithFlat: off returns the very object and null stays null',dlWithFlat(o1,null)===o1&&dlWithFlat(o1,{on:false,dpi:300})===o1&&dlWithFlat(o1,{})===o1&&dlWithFlat(null,{on:false})===null&&dlWithFlat(null,null)===null);
 ok('dlWithFlat: on with no options is Original plus the validated choice',JSON.stringify(dlWithFlat(null,fl))==='{"preset":"original","flat":{"dpi":300,"fmt":"jpeg","keep":true}}'&&JSON.stringify(dlWithFlat(null,{on:true,dpi:99}))==='{"preset":"original","flat":{"dpi":150,"fmt":"png","keep":false}}');
 ok('dlWithFlat: on with Balanced keeps every Balanced field and adds the choice, leaving the options alone',JSON.stringify(dlWithFlat(o1,fl))===JSON.stringify({...dlOpts('balanced'),flat:{dpi:300,fmt:'jpeg',keep:true}})&&dlWithFlat(o1,fl)!==o1&&!('flat' in o1));}
{const lt=[[612,792],[2384,3370]];
 ok('pageScale: a letter page at 72, 150 and 300 dpi',near(pageScale(72,612,792),1,1e-12)&&near(pageScale(150,612,792),150/72,1e-12)&&near(pageScale(300,612,792),300/72,1e-12));
 ok('pageScale: an A0 page at 300 dpi is held to the pixel budget (36 and 16 million), computed here',near(pageScale(300,2384,3370),Math.sqrt(36e6/(2384*3370)),1e-12)&&near(pageScale(300,2384,3370,16e6),Math.sqrt(16e6/(2384*3370)),1e-12)&&pageScale(300,2384,3370,16e6)<pageScale(300,2384,3370)&&pageScale(300,2384,3370)<300/72);
 ok('pageScale agrees with prScale (printing) when the author allows full quality',lt.every(([w,h])=>[72,150,300].every(d=>prScale(d,w,h,false)===pageScale(d,w,h))));}
ok('flOps: a plain page, a crop box, a negative origin and a fractional box',flOps([0,0,612,792],'/Im1')==='q 612 0 0 792 0 0 cm /Im1 Do Q\n'&&flOps([36,36,576,756],'/Fl0')==='q 540 0 0 720 36 36 cm /Fl0 Do Q\n'&&flOps([-100,-50,512,742],'/Im7')==='q 612 0 0 792 -100 -50 cm /Im7 Do Q\n'&&flOps([0.12345,0,100.5,200.00004],'/I')==='q 100.3766 0 0 200 0.1235 0 cm /I Do Q\n'&&flOps([-0.00001,0,1,1],'/I')==='q 1 0 0 1 0 0 cm /I Do Q\n',flOps([0.12345,0,100.5,200.00004],'/I'));
{const g=flSamples(new Uint8Array([10,10,10,255, 200,200,200,0, 0,0,0,255])),c=flSamples(new Uint8Array([10,10,10,255, 11,10,10,255, 3,4,5,7]));
 ok('flSamples: an all-gray buffer gives one component and its bytes',g.comps===1&&g.s.length===3&&[...g.s].join()==='10,200,0');
 ok('flSamples: one coloured pixel gives three components, the RGB bytes in order and no alpha',c.comps===3&&c.s.length===9&&[...c.s].join()==='10,10,10,11,10,10,3,4,5',[...c.s]);
 ok('flSamples: an empty buffer is gray with no samples',flSamples(new Uint8Array(0)).comps===1&&flSamples(new Uint8Array(0)).s.length===0);}
ok('flSaid: one page and several pages, with and without recognized text',flSaid(1,false)==='1 page flattened to an image'&&flSaid(1,true)==='1 page flattened to an image, with its recognized text'&&flSaid(4,false)==='4 pages flattened to images'&&flSaid(4,true)==='4 pages flattened to images, with their recognized text',[flSaid(1,true),flSaid(4,true)]);
ok('the flatten key lists are exactly the plan’s',JSON.stringify(FL_PAGE_KEEP)==='["Type","Parent","MediaBox","CropBox","Rotate","UserUnit"]'&&JSON.stringify(FL_CAT_KEEP)==='["Type","Pages","Version"]'&&JSON.stringify(FL_INFO_KEEP)==='["Producer","CreationDate","ModDate"]'&&JSON.stringify(FL_DPIS)==='[72,150,300]');
// --- Feedback (stage 8 part 2): the report, as text, and what's left out of it
{const UA={chrome:'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36',
  edge:'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36 Edg/141.0.0.0',
  ff:'Mozilla/5.0 (X11; Linux x86_64; rv:143.0) Gecko/20100101 Firefox/143.0',
  safari:'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Safari/605.1.15',
  ios:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/141.0.0.0 Mobile/15E148 Safari/604.1',
  android:'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Mobile Safari/537.36',
  cros:'Mozilla/5.0 (X11; CrOS x86_64 16328.65.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36'};
 ok('feedback: the browser and system from the user agent',fbBrowser(UA.chrome)==='Chrome 141'&&fbBrowser(UA.edge)==='Edge 141'&&fbBrowser(UA.ff)==='Firefox 143'&&fbBrowser(UA.safari)==='Safari 18'
   &&fbBrowser(UA.ios)==='Chrome 141'&&fbBrowser('')==='unknown'&&fbSystem(UA.chrome)==='Windows'&&fbSystem(UA.ff)==='Linux'&&fbSystem(UA.safari)==='macOS'&&fbSystem(UA.ios)==='iOS'
   &&fbSystem(UA.android)==='Android'&&fbSystem(UA.cros)==='ChromeOS');
 const sc=fbScrub('at f (https://claude.ai/artifact/x/index.html?a=b:10:20) blob:https://claude.ai/123 data:image/png;base64,AAA in My Report.pdf and scan.JPG; https://homelab.local/',['My Report.pdf','ab']);
 ok('feedback: the open documents’ names, file names, blob and data URLs and addresses (down to the file and line) are left out',sc==='at f (index.html:10:20) [blob] [data] in [document] and [file]; page',sc);
 const sc2=fbScrub('Tax Return 2025.pdf isn’t a valid PDF. Could not open Q3 Plan v2.PNG, the file Scan 1.jpg or notes.txt');
 ok('feedback: a file name with spaces goes whole, with only its capitalised or numbered words; ordinary words stay',sc2==='[file] isn’t a valid PDF. Could not open [file], the file [file] or [file]',sc2);
 const sc3=['Bank statement (1).pdf is missing from this browser’s copy.','my tax return 2025.pdf is missing','Couldn’t read IMG 0042.HEIC','Added 2 pages from Bank Statement (March).pdf','Folio ran out of memory. Try fewer pages, and save a copy.','Couldn’t open Doe, Jane.pdf','Could not load Mr. Smith.pdf','Smith, J. Contract.pdf failed','Jane Doe; notes.pdf failed','Could not open Jane  Doe.pdf','Could not open Jane Doe.pdf','Saved! Jane Doe.pdf failed','Could not open Jane'+"'"+'s CV.pdf','Could not open Jane O'+"'"+'Brien.pdf','Opening '+"'"+'Jane Doe.pdf'+"'"+' failed'].map(x=>fbScrub(x));
 ok('feedback: a copy suffix, lowercase words and HEIC names go too; ordinary sentences stay',JSON.stringify(sc3)===JSON.stringify(['[file] is missing from this browser’s copy.','[file] is missing','Couldn’t read [file]','Added 2 pages from [file]','Folio ran out of memory. Try fewer pages, and save a copy.','Couldn’t open [file]','Could not load [file]','[file] failed','[file] failed','Could not open [file]','Could not open [file]','Saved! [file] failed','Could not open [file]','Could not open [file]','Opening '+"'"+'[file]'+"'"+' failed']),sc3);
 ok('feedback: the file-name scrub stays fast on long text',(()=>{const t=Date.now();fbScrub('a'.repeat(5000)+' '+"'".repeat(500)+'x '.repeat(2000));return Date.now()-t<500;})());
 const ep=[];fbErrPush(ep,{msg:'x'.repeat(480)+' Quarterly Plan 2026 draft.pdf and more',t:1},undefined,['Quarterly Plan 2026 draft.pdf']);
 ok('feedback: an error message is scrubbed before it is cut, so no part of a name straddles the cut',!/Quarterly|draft/.test(ep[0].msg)&&ep[0].msg.includes('[document]'),ep[0].msg);
 ok('feedback: recording an error with a very long unbroken message stays fast',(()=>{const t=Date.now(),l=[];fbErrPush(l,{msg:'a'.repeat(100000),t:1});return Date.now()-t<200&&l[0].msg.length===500;})());
 ok('feedback: stack frames, Chrome’s and Firefox’s, six at most, without the message line',JSON.stringify(fbFrames('TypeError: x\n    at a (u:1:2)\n    at b (u:3:4)\nf@https://h/p.js:5:6'))===JSON.stringify(['at a (u:1:2)','at b (u:3:4)','f@https://h/p.js:5:6'])
   &&fbFrames('E\n'+'  at z (u:1:1)\n'.repeat(9)).length===6&&fbFrames(undefined).length===0);
 const L=[];for(let i=1;i<=7;i++) fbErrPush(L,{msg:'e'+i,t:i});
 fbErrPush(L,{msg:'e7',t:9});fbErrPush(L,{msg:'ResizeObserver loop completed with undelivered notifications.',t:10});fbErrPush(L,{msg:'e7',t:11,kind:'shown'});
 ok('feedback: the last five errors, a repeat counted, harmless ones skipped, a shown message kept apart',L.length===5&&L[0].msg==='e4'&&L[3].msg==='e7'&&L[3].n===2&&L[3].t===9&&L[4].kind==='shown'&&L[4].n===1,L);
 ok('feedback: an error is Folio’s own when it comes from the page, not from a library’s script',fbOwn('http://a/b.html#x',[],'http://a/b.html')&&!fbOwn('https://cdnjs.x/pdf.min.js',[],'http://a/b.html')
   &&fbOwn('',['at f (http://a/b.html:1:2)'],'http://a/b.html')&&!fbOwn('',[],'http://a/b.html')&&!fbOwn('x',[],''));
 ok('feedback: an email address is checked for shape, and may be left out',fbEmailOk('')&&fbEmailOk('a@b.co')&&!fbEmailOk('a@b')&&!fbEmailOk('a b@c.de')&&!fbEmailOk('x'.repeat(200)+'@b.co'));
 const E={ua:UA.chrome,w:1600,h:900,dpr:1.25,lang:'en-US',secure:true,where:'a web server',touch:false,build:'stage 8 part 2',names:['Taxes 2026.pdf'],
   errors:[{msg:'TypeError: x of Taxes 2026.pdf',frames:['at f (https://h.example/folio.html:3:4)'],t:new Date(2026,9,11,9,5,7).getTime(),kind:'uncaught',n:3}]};
 const t=fbText(fbReport({kind:'problem',text:'  It broke.\r\nTwice. ',steps:'',email:'a@b.co'},fbDetails(E)));
 ok('feedback: the report as text, with its technical details',t==='Folio feedback: a problem\n\nWhat happened:\nIt broke.\nTwice.\n\nEmail: a@b.co\n\nTechnical details:\nFolio: stage 8 part 2\nBrowser: Chrome 141\nSystem: Windows\nWindow: 1600×900 at 1.25×\nLanguage: en-US\nSecure context: yes\nRunning in: a web server\nTouch: no\nRecent errors:\n1. 09:05:07 TypeError: x of [document] (3 times)\n   at f (folio.html:3:4)',t);
 const I=fbReport({kind:'idea',text:'x'.repeat(6000),steps:'not for ideas',email:''},null),it=fbText(I);
 ok('feedback: an idea has no steps; text is cut at its limit; no details unless asked; the file’s name',I.steps===''&&I.text.length===5000&&I.text.endsWith('…')&&it.startsWith('Folio feedback: an idea\n\nThe idea:\n')
   &&it.endsWith('\n\nEmail: none given')&&!/Technical/.test(it)&&fbName(new Date(2026,0,5).getTime())==='folio-feedback-2026-01-05.txt');}

// --- Feedback, sending (stage 8 part 3a): folio.config.json, what Send posts, why a send failed, the time between sends
{ok('feedback: the address from folio.config.json (http(s), a path, or none) and who gets reports',JSON.stringify(fbConf({feedback:{url:' /feedback/api/feedback ',contact:'Peter'}}))===JSON.stringify({url:'/feedback/api/feedback',contact:'Peter'})
   &&fbConf({feedback:{url:'https://fb.example/api/feedback'}}).url==='https://fb.example/api/feedback'&&fbConf({feedback:{url:'javascript:alert(1)'}}).url===''&&fbConf({feedback:{url:'ftp://x'}}).url===''
   &&fbConf(null).url===''&&fbConf({feedback:{url:'api/feedback',contact:'x'.repeat(99)}}).contact.length===80);
 ok('feedback: what Send posts: the report, the hidden field and the seconds the form was open',JSON.stringify(fbPayload(fbReport({kind:'idea',text:'An idea',steps:'x',email:''},null),'',4.26))
   ===JSON.stringify({v:1,kind:'idea',text:'An idea',steps:'',email:'',details:null,website:'',elapsed:4.3}));
 ok('feedback: why a send failed, in words',/Try again in 10 min/.test(fbWhy({status:429,retry:600}))&&/Try again in 1 min/.test(fbWhy({status:429}))&&/too long/.test(fbWhy({status:413}))&&/busy/.test(fbWhy({status:503}))
   &&/didn’t accept/.test(fbWhy({status:400}))&&/had a problem/.test(fbWhy({status:500}))&&/didn’t answer/.test(fbWhy({status:0,error:'timeout'}))&&/couldn’t be reached/.test(fbWhy({status:0,error:'network'})));
 ok('feedback: one send every 30 s',fbWait(0,5e3)===0&&fbWait(1e6,1e6+1e3)===29&&fbWait(1e6,1e6+30e3)===0&&fbWait(1e6,1e6+29.5e3)===1);}

// --- Font matching (v1.7.0): the pure scoring block
{const N=FM_N,blob=(cx,cy,w,h,v=1)=>{const t=new Float32Array(N*N);for(let y=cy;y<cy+h;y++)for(let x=cx;x<cx+w;x++)t[y*N+x]=v;return t;};
 const near=(a,b,e=1e-6)=>Math.abs(a-b)<e;
 ok('fontmatch: the key drops a subset tag and nothing else',fmKey('ABCDEF+Arial-BoldMT')==='Arial-BoldMT'&&fmKey('Arial-BoldMT')==='Arial-BoldMT'&&fmKey('abcdef+X')==='abcdef+X'&&fmKey('ABCDE+X')==='ABCDE+X'&&fmKey('')===''&&fmKey(undefined)===''&&fmKey(' QWERTY+Calibri ')==='Calibri');
 const a=blob(30,20,20,40);
 ok('fontmatch: a tile against itself is 1, against an empty tile or a far one 0',near(fmJaccard(a,a),1)&&fmJaccard(a,new Float32Array(N*N))===0&&fmJaccard(new Float32Array(N*N),a)===0&&fmJaccard(a,blob(70,20,20,40))===0);
 ok('fontmatch: a shift of 1 or 2 px is found by the offset search, 5 px is not',near(fmJaccard(a,blob(31,22,20,40)),1)&&near(fmJaccard(a,blob(28,18,20,40)),1)&&fmJaccard(a,blob(35,20,20,40))<0.8);
 ok('fontmatch: a thickened copy scores below the original, a thinner one too',fmJaccard(a,blob(28,18,24,44))<fmJaccard(a,a)-0.2&&fmJaccard(a,blob(33,25,10,30))<0.6);
 const ba=fmBlur(blob(40,40,1,1));
 ok('fontmatch: the blur is a 3 x 3 box that keeps the coverage',near(ba[40*N+40],1/9)&&near(ba[41*N+39],1/9)&&ba[42*N+40]===0&&near(fmSum(ba),1)&&near(fmSum(fmBlur(a)),fmSum(a),1e-3));
 const mk=(ch,t,w=0)=>({ch,t:fmBlur(t),w});
 const P=[mk('a',blob(20,20,20,40),0.5),mk('b',blob(50,10,10,50),0.6)];
 const same=fmScore(P,[mk('a',blob(20,20,20,40),0.5),mk('b',blob(50,10,10,50),0.6)]);
 ok('fontmatch: the same shapes and advances score 1',near(same.score,1)&&near(same.worst,1)&&same.per.length===2);
 const lack=fmScore(P,[mk('a',blob(20,20,20,40),0.5),{ch:'b',t:null,w:0}]);
 ok('fontmatch: a candidate lacking a letter scores 0 there, and its advance counts as 0',lack.per[1]===0&&lack.worst===0&&lack.score<0.5&&lack.score<same.score);
 const wide=fmScore(P,[mk('a',blob(20,20,20,40),0.9),mk('b',blob(50,10,10,50),1.0)]);
 ok('fontmatch: the advances count 15%: right shapes with wrong widths score lower',near(wide.score,0.85+0.15*(1-(1.9-1.1)/1.9),1e-3)&&wide.score<same.score);
 const P0=P.map(s=>({...s,w:0})),nw=fmScore(P0,[mk('a',blob(20,20,20,40),0.9),mk('b',blob(50,10,10,50),1.0)]);
 ok('fontmatch: with no advances from the PDF font, the overlap counts alone',near(nw.score,1));
 ok('fontmatch: a tile with no ink is dropped, a small one with ink is kept',fmLive([{ch:'x',t:new Float32Array(N*N),w:0},{ch:'.',t:blob(10,10,3,3),w:0},{ch:'y',t:blob(10,10,1,2,0.5),w:0}]).map(s=>s.ch).join('')==='.');
 const R=fmRank([{id:'a',score:0.5,worst:0.1},{id:'b',score:0.9,worst:0.2},{id:'c',score:0.9,worst:0.6},{id:'d',score:0.9,worst:0.6},{id:'e',score:0.7,worst:0.7}],3);
 ok('fontmatch: ranking by score, ties by the worst sample then by order, limited to n',R.rows.map(r=>r.id).join('')==='cdb'&&R.ok);
 ok('fontmatch: under the floor nothing is applied by itself, the rows are still listed',(r=>!r.ok&&r.rows.length===2)(fmRank([{id:'a',score:0.41,worst:0},{id:'b',score:0.3,worst:0}],5))&&!fmRank([],5).ok&&fmRank([{id:'a',score:0.72,worst:0}],5).ok);
 ok('fontmatch: the percent and its word',fmPct(0.946)===95&&fmWord(0.95)==='very close'&&fmWord(0.85)==='very close'&&fmWord(0.78)==='close'&&fmWord(0.6)==='similar'&&fmWord(0.4)===''&&fmPct(1.2)===100);
 ok('fontmatch: the picker takes the telling letters first, distinct, up to n',fmPick('Hello world, a gRetkyMQ2 test',8)+''==='g,R,e,t,k,y,M,Q'&&fmPick('abcabc',2)+''==='a,b'&&fmPick('zzz',5)+''==='z'&&fmPick('',3).length===0&&fmPick('a b\t',9)+''==='a,b');
 ok('fontmatch: the picker skips what skip() refuses and what is not one character',fmPick('gRb',3,c=>c==='g')+''==='R,b'&&fmPick(['g','ab','R'],3)+''==='g,R'&&fmPick(new Set(['e','g']),1)+''==='g');
 const cands=Array.from({length:80},(_,i)=>[i===47?a:blob(2+i%40,2,3,3)]);
 const keep=fmCoarse([a],cands,30);
 ok('fontmatch: the coarse pass keeps all up to 60 candidates, else the best 30, the right one first',fmCoarse([a],cands.slice(0,60),30).length===60&&keep.length===30&&keep[0]===47&&new Set(keep).size===30);
 ok('fontmatch: a unicodeRange is parsed (single, range, wildcard, the default, several parts)',JSON.stringify(fmRange('U+0041'))==='[[65,65]]'&&JSON.stringify(fmRange('U+0-10FFFF'))==='[[0,1114111]]'&&JSON.stringify(fmRange('U+4??'))==='[[1024,1279]]'&&JSON.stringify(fmRange('U+0000-00FF, U+0131, u+0152-0153'))==='[[0,255],[305,305],[338,339]]'&&fmRange('').length===0&&fmRange(undefined)[0][1]===0x10FFFF);
 ok('fontmatch: a code point is in a range list when it is in any part, not between parts',(r=>fmInRange(r,0x41)&&fmInRange(r,0x131)&&fmInRange(r,0x153)&&!fmInRange(r,0x100)&&!fmInRange(r,0x4E2D)&&!fmInRange(r,0x21C4))(fmRange('U+0000-00FF, U+0131, U+0152-0153'))&&fmInRange(fmRange('U+0-10FFFF'),0x4E2D)&&fmInRange(fmRange('U+4??'),0x4AB)&&!fmInRange(fmRange('U+4??'),0x500));
 ok('fontmatch: the coarse pass skips a candidate lacking the letter',(k=>k.length===30&&!k.includes(47))(fmCoarse([a],cands.map((c,i)=>i===47?[null]:c),30)));}

// --- Installed fonts (v1.7.1): the pure parts
{const E=(ps,full,fam)=>({postscriptName:ps,fullName:full,family:fam}),pr=sfProbe(),T=sfTables(pr);
 ok('installed fonts: the PostScript name loses spaces and controls, as a font file\u2019s own',sfPs('Microsoft Himalaya')==='MicrosoftHimalaya'&&sfPs(' A\tB\u00e9C ')==='ABC'&&sfPs(null)===''&&sfPs('Georgia-Bold')==='Georgia-Bold');
 ok('installed fonts: the list drops entries without a name, repeats by name and by full name, Folio\u2019s own families and Your fonts, and keeps the browser\u2019s order',(L=>L.map(x=>x.ps).join()==='Zed,MicrosoftHimalaya,Georgia'&&L[1].full==='Microsoft Himalaya'&&L[0].fd.family==='Z')(fmInstList([E('Zed','Zed Regular','Z'),E('','Nothing','N'),E('Zed','Zed again','Z'),E('Microsoft Himalaya','Microsoft Himalaya','Microsoft Himalaya'),E('Other','Zed Regular','Z'),E('ArimoBold','Arimo Bold','Arimo'),E('Carlito','Carlito','Carlito'),E('Mine','Mine','Mine'),E('Georgia','Georgia','Georgia'),null],['Mine'])));
 const R=(score,worst,pref,id)=>({score,worst,pref,id});
 ok('installed fonts: the running top is best first (score, then the worst letter, then the earlier), and what leaves it is reported',(()=>{let t=[];const gone=[];for(const r of [R(0.5,0.4,0,'a'),R(0.9,0.3,0,'b'),R(0.5,0.6,0,'c'),R(0.7,0.7,0,'d')]){const x=fmInstTop(t,r,3);t=x.top;gone.push(...x.out.map(g=>g.id));}return t.map(r=>r.id).join()==='b,d,c'&&gone.join()==='a';})());
 ok('installed fonts: a row that doesn\u2019t make the top comes back in out, and the cap of 15 is the default',(()=>{let t=[];for(let i=0;i<15;i++) t=fmInstTop(t,R(0.9-i*0.01,0.5,0,'r'+i)).top;const x=fmInstTop(t,R(0.1,0.1,0,'low')),y=fmInstTop(t,R(0.95,0.5,0,'hi'));return t.length===15&&x.top.length===15&&x.out[0].id==='low'&&y.top[0].id==='hi'&&y.out[0].id==='r14';})());
 ok('installed fonts: equal looks collapse to one (the higher pref, then the earlier) and take no place; the list given is never changed',(()=>{const t0=[R(0.8,0.5,0,'a'),R(0.6,0.5,0,'b')],x=fmInstTop(t0,R(0.8,0.5,1,'c')),y=fmInstTop(t0,R(0.8+1e-10,0.5,0,'d')),z=fmInstTop(t0,R(0.8,0.5,0,'e'));return x.top.map(r=>r.id).join()==='c,b'&&x.out[0].id==='a'&&y.top[0].id==='a'&&y.out[0].id==='d'&&z.out[0].id==='e'&&t0[0].id==='a'&&t0.length===2;})());
 ok('installed fonts: a tie keeps its losers as alternates on a new winner (best pref first, the rows given never changed)',(()=>{const I=(ps,pref)=>({score:0.8,worst:0.5,pref,inst:{ps,full:ps+' F',fam:'Bahn'}}),a=I('Bahnschrift',1),b=I('Bahnschrift-SemiBold',2),x=fmInstTop([a],b);return x.top.length===1&&x.top[0].inst.ps==='Bahnschrift-SemiBold'&&x.top[0]!==b&&x.top[0].alts.map(z=>z.ps).join()==='Bahnschrift'&&x.top[0].alts[0].full==='Bahnschrift F'&&x.out[0]===a&&!a.alts&&!b.alts;})());
 ok('installed fonts: a three-way tie gathers both losers in pref order, the earlier alternates after the new ones',(()=>{const I=(ps,pref)=>({score:0.8,worst:0.5,pref,inst:{ps}}),t1=fmInstTop([I('a',1)],I('b',0)).top,t2=fmInstTop(t1,I('c',2)).top;return t2[0].inst.ps==='c'&&t2[0].alts.map(z=>z.ps).join()==='a,b'&&t1[0].alts.map(z=>z.ps).join()==='b';})());
 ok('installed fonts: the FontFace source is local() by the browser\u2019s own name (with its space), then the full name when it differs',fmInstSrc({ps:'MicrosoftHimalaya',full:'Microsoft Himalaya',fd:{postscriptName:'Microsoft Himalaya'}})==='local("Microsoft Himalaya")'&&fmInstSrc({ps:'Georgia',full:'Georgia',fd:{postscriptName:'Georgia'}})==='local("Georgia")'&&fmInstSrc({ps:'GeorgiaB',full:'Georgia Bold',fd:{postscriptName:'Georgia-Bold'}})==='local("Georgia-Bold"), local("Georgia Bold")'&&fmInstSrc({ps:'Plain',full:'Plain'})==='local("Plain")');
 ok('installed fonts: a quote or backslash in a name is escaped, and a name shaped like an injection stays inside one string',fmInstSrc({ps:'a"b\\c',full:'a"b\\c'})==='local("a\\"b\\\\c")'&&fmInstSrc({ps:'X',full:'X"),local("Constantia',fd:{postscriptName:'X"),local("Constantia'}})==='local("X\\"),local(\\"Constantia")'&&!/[^\\]"\),/.test(fmInstSrc({ps:'X',full:'X"),local("Constantia',fd:{postscriptName:'X"),local("Constantia'}})));
 ok('installed fonts: pref is 2 for a PostScript or full name that is the PDF font\u2019s, 1 for a family inside it, else 0',fmInstPref('ABCDEF+Verdana-Bold'.slice(7),{ps:'Verdana-Bold',full:'x',fam:'Verdana'})===2&&fmInstPref('Verdana-Bold',{ps:'Other',full:'Verdana Bold',fam:'Verdana'})===2&&fmInstPref('Verdana-Bold',{ps:'MSRefSans',full:'MS Reference Sans Serif',fam:'Verdana'})===1&&fmInstPref('Verdana-Bold',{ps:'Georgia',full:'Georgia',fam:'Georgia'})===0&&fmInstPref('',{ps:'a',full:'a',fam:'a'})===0);
 const I0={glyf:true,cff:false,cff2:false,embed:true,bitmap:false};
 ok('installed fonts: what Your fonts would take (outlines Folio uses, a licence that allows embedding, not bitmap only)',fmInstOk(I0)&&fmInstOk({...I0,glyf:false,cff:true})&&!fmInstOk({...I0,embed:false})&&!fmInstOk({...I0,bitmap:true})&&!fmInstOk({...I0,glyf:false,cff2:true})&&!fmInstOk({...I0,glyf:false})&&!fmInstOk(null),'');
 ok('installed fonts: the embedding rule is sfInfo\u2019s own fsType reading (0x2 refused, 0x2 with 0x4 or 0x8 allowed)',(()=>{const mk=v=>{const t=sfTables(sfProbe());t['OS/2']=t['OS/2'].slice();t['OS/2'][8]=v>>8;t['OS/2'][9]=v&255;t.glyf=new Uint8Array(4);return sfInfo(sfBuild(t));};return !mk(2).embed&&mk(0).embed&&mk(6).embed&&mk(10).embed&&!fmInstOk(mk(2))&&!fmInstOk(mk(0x202))&&fmInstOk(mk(0));})());
 ok('installed fonts: a plain font of that PostScript name is given back, any other name gives null',sfFaceFor(pr,'FolioProbe')===pr&&sfFaceFor(pr,'Folio Probe')===pr&&sfFaceFor(pr,'Other')===null&&sfFaceFor(pr,'')===null&&sfFaceFor(new Uint8Array(8),'x')===null);
 if(!process.env.FOLIO_TTC) SKIP('a collection\u2019s member by PostScript name (DejaVu .ttc)'); else {const fs=require('fs'),tc=new Uint8Array(fs.readFileSync(process.env.FOLIO_TTC)),m=sfFaceFor(tc,'DejaVuSansMono-Bold');
  ok('installed fonts: a collection gives only the member of that PostScript name, built alone, and null for another',!!m&&m!==tc&&m.length<tc.length&&sfInfo(m).ps==='DejaVuSansMono-Bold'&&sfInfo(m).st==='b'&&sfFaceFor(tc,'DejaVuSansMono')!==null&&sfInfo(sfFaceFor(tc,'DejaVuSansMono')).st==='r'&&sfFaceFor(tc,'Nope')===null);
  ok('installed fonts: sfInfo with an offset reads a member in place',sfInfo(tc,sfU32(tc,16)).ps===sfInfo(sfFaceFor(tc,sfInfo(tc,sfU32(tc,16)).ps)).ps);}
 ok('installed fonts: the probe font reads as a font, with every table a font needs and an advance of 3 em',['head','hhea','maxp','hmtx','cmap','glyf','loca','name','OS/2','post'].every(t=>T[t])&&pr.length<1000&&sfU16(T.head,18)===1000&&sfU16(T.hmtx,0)===3*sfU16(T.head,18)&&sfU16(T.hhea,34)===1&&sfU16(T.maxp,4)===2&&sfInfo(pr).ps==='FolioProbe');
 ok('installed fonts: the probe\u2019s cmap is one format 13 group from U+0020 to U+2FFFF, all to an empty glyph (1: a browser takes glyph 0 for a missing one)',(c=>sfU16(c,2)===1&&sfU32(c,8)===12&&sfU16(c,12)===13&&sfU32(c,24)===1&&sfU32(c,28)===0x20&&sfU32(c,32)===0x2FFFF&&sfU32(c,36)===1&&sfU32(c,16)===c.length-12)(T.cmap));
 ok('the percent and its word agree: 74% reads close, 73% reads similar, whatever the digits after it',fmWord(0.7399)==='close'&&fmWord(0.7449)==='close'&&fmWord(0.7349)==='similar'&&fmWord(0.7251)==='similar'&&fmWord(0.8249)==='close'&&fmWord(0.8251)==='very close'&&fmWord(0.4449)===''&&fmWord(0.4451)==='similar');
 const nm=['Report 2025.pdf'];
 ok('feedback: installed fonts\u2019 names are replaced in one pass, the longest first, from three characters, after the document\u2019s names',fbScrub('Georgia Bold failed; Georgia too, and Ab, and Report 2025.pdf',nm,['Georgia','Georgia Bold','Ab'])==='[font] failed; [font] too, and Ab, and [document]'&&fbScrub('opened Georgia notes.pdf',['Georgia notes.pdf'],['Georgia'])==='opened [document]'&&fbScrub('x Georgia y',[],[])==='x Georgia y'&&fbScrub('Segoe UI (Semibold) a.b',[],['Segoe UI (Semibold)','a.b'])==='[font] [font]');
 ok('feedback: a name inside a replacement is not replaced again, and a name with regex characters is taken literally',fbScrub('font Font [font]',[],['font','[font]'])==='[font] Font [font]'&&fbScrub('use C++ and C++',[],['C++'])==='use [font] and [font]'&&fbScrub('x',[],['.*','(x'])==='x');
 ok('feedback: a message that grows when scrubbed again still fits the server limit (v1.9.1 H2g)',(()=>{const m=('abc '.repeat(124)).slice(0,495);const d=fbDetails({build:'v',ua:'',names:['abc'],errors:[{msg:m,kind:'shown',t:0,frames:['at '+'abc '.repeat(70)]}]});return m.length<=500&&d.errors[0].msg.length===500&&d.errors[0].frames[0].length===300;})());
 ok('feedback: fbDetails and fbErrPush take the fonts list',(()=>{const l=[];fbErrPush(l,{msg:'bad Georgia here',t:0},5,[],['Georgia']);const d=fbDetails({build:'v',ua:'',errors:[{msg:'Georgia Bold broke',kind:'shown',t:0,frames:['at Georgia']}],fonts:['Georgia Bold','Georgia']});return l[0].msg==='bad [font] here'&&JSON.stringify(d).indexOf('Georgia')<0&&d.errors[0].msg==='[font] broke';})());}

{/* edit colours (inkColor, editColorAt) */
 const strip=(rows)=>{const W=rows[0].length,H=rows.length,d=new Uint8ClampedArray(W*H*4);rows.forEach((r,y)=>r.forEach((c,x)=>{const k=(y*W+x)*4;d[k]=c[0];d[k+1]=c[1];d[k+2]=c[2];d[k+3]=255;}));return [d,W,H];};
 const Wh=[255,255,255],ink=(rows,x0,x1,bg)=>inkColor(...strip(rows),x0,x1,bg||[255,255,255]);
 ok('edit colours: a thin LCD stem (87,0,0) beside (0,39,143) is black',ink([[Wh,[87,0,0],[0,39,143],Wh]],1,2)==='#000000');
 ok('edit colours: a measured thin black stem (Chromium, 13 pt at 94%: (255,183,87),(0,0,87),(183,255,255)) is black',ink([[Wh,[255,183,87],[0,0,87],[183,255,255],Wh]],2,3)==='#000000');
 ok('edit colours: a 3 px black stem with fringes is black',ink([[Wh,[143,39,0],[0,0,0],[0,0,0],[0,0,0],[0,39,143],Wh]],3,4)==='#000000');
 ok('edit colours: a red stem with fringes is red',ink([[Wh,[255,143,143],[255,0,0],[255,143,143],Wh]],2,3)==='#ff0000');
 ok('edit colours: dark blue text is dark blue',ink([[Wh,[0,0,128],Wh]],1,2)==='#000080');
 ok('edit colours: black on yellow with a white pixel beside the stem stays black',ink([[[255,255,0],[255,255,0],[0,0,0],[255,255,255],[255,255,0]]],2,3,[255,255,0])==='#000000');
 ok('edit colours: grey text is grey',ink([[Wh,[128,128,128],Wh]],1,2)==='#808080');
 ok('edit colours: only the background is null',ink([[Wh,Wh,[250,250,250]]],0,3)===null);
 const MP=[[0,72/255,168/255],[1,1,168/255],[72/255,0,0]],MIR=[...MP].reverse().map(a=>[a[2],a[1],a[0]]);
 const stemStrip=(stems,bg)=>{const W=24,d=new Uint8ClampedArray(W*4);for(let x=0;x<W;x++){for(let c=0;c<3;c++){let v=bg[c];for(const {px,T,P} of stems){const j=x-px;if(j>=0&&j<P.length) v=v+P[j][c]*(T[c]-v);}d[x*4+c]=Math.round(v);}d[x*4+3]=255;}return [d,W,1];};
 const stemInk=(stems,x0,x1)=>inkColor(...stemStrip(stems,Wh),x0,x1,Wh);
 const near=(h,w,t)=>{const g=h&&[1,3,5].map(i=>parseInt(h.slice(i,i+2),16));return !!g&&g.every((v,i)=>Math.abs(v-w[i])<=t);};
 const SOL=[[1,1,1],[1,1,1],[1,1,1],[1,1,1]],pair=(T,P)=>[{px:8,T,P},{px:10,T,P}];
 ok('edit colours: solid dark red (204,0,0) stays #cc0000, not #ff0000',stemInk([{px:8,T:[204,0,0],P:SOL}],8,12)==='#cc0000');
 ok('edit colours: solid (0,0,205) stays #0000cd',stemInk([{px:8,T:[0,0,205],P:SOL}],8,12)==='#0000cd');
 ok('edit colours: solid (230,80,0) stays #e65000',stemInk([{px:8,T:[230,80,0],P:SOL}],8,12)==='#e65000');
 ok('edit colours: a thin LCD stem of (204,0,0) is (204,0,0) within 2',near(stemInk([{px:8,T:[204,0,0],P:MP}],8,11),[204,0,0],2));
 ok('edit colours: two grey stems 2 px apart, the first one asked: grey within 6',near(stemInk(pair([128,128,128],MP),8,10),[128,128,128],6));
 ok('edit colours: the same pair, the second one asked: grey within 6',near(stemInk(pair([128,128,128],MP),10,13),[128,128,128],6));
 ok('edit colours: the pair in navy is navy within 6',near(stemInk(pair([0,0,128],MP),8,10),[0,0,128],6));
 ok('edit colours: the pair in dark grey (32) is dark grey within 6',near(stemInk(pair([32,32,32],MP),8,10),[32,32,32],6));
 ok('edit colours: the pair in black is #000000',stemInk(pair([0,0,0],MP),8,10)==='#000000');
 ok('edit colours: the pair with the mirrored coverages in grey is grey within 6',near(stemInk(pair([128,128,128],MIR),8,10),[128,128,128],6));
 ok('edit colours: three grey stems 2 px apart (an m) are grey within 6',near(stemInk([8,10,12].map(px=>({px,T:[128,128,128],P:MP})),8,14),[128,128,128],6));
 ok('edit colours: black inside 10 px of solid ink stays black (the cap holds)',stemInk([{px:6,T:[0,0,0],P:Array(10).fill([1,1,1])}],10,12)==='#000000');
 const YE=[255,255,0],hlStrip=(stems,base,W=40)=>{const d=new Uint8ClampedArray(W*4);for(let x=0;x<W;x++){const b=base(x);for(let c=0;c<3;c++){let v=b[c];for(const {px,T,P} of stems){const j=x-px;if(j>=0&&j<P.length) v=v+P[j][c]*(T[c]-v);}d[x*4+c]=Math.round(v);}d[x*4+3]=255;}return [d,W,1];};
 const hlInk=(stems,base,x0,x1,bg)=>inkColor(...hlStrip(stems,base),x0,x1,bg||Wh),onY=()=>YE,wide=n=>[MP[0],...Array(n).fill([1,1,1]),MP[2]];
 ok('edit colours: a thin black stem on a yellow highlight is black, though the line ring is page white',hlInk([{px:8,T:[0,0,0],P:MP}],onY,8,11)==='#000000');
 ok('edit colours: a thin black stem in a highlighted word (yellow over px 4 to 14) is black',hlInk([{px:8,T:[0,0,0],P:MP}],x=>x>=4&&x<=14?YE:Wh,8,11)==='#000000');
 ok('edit colours: a thin black stem where the highlight starts inside it is black',hlInk([{px:8,T:[0,0,0],P:MP}],x=>x>=9&&x<=20?YE:Wh,8,11)==='#000000');
 ok('edit colours: a thin grey stem on a yellow highlight is grey within 8',near(hlInk([{px:8,T:[128,128,128],P:MP}],onY,8,11),[128,128,128],8));
 ok('edit colours: a tight pair of grey stems on a yellow highlight is grey within 8',near(hlInk(pair([128,128,128],MP),onY,8,10),[128,128,128],8));
 ok('edit colours: a 6 px grey stem on a yellow highlight is grey within 4',near(hlInk([{px:8,T:[128,128,128],P:wide(6)}],onY,8,16),[128,128,128],4));
 ok('edit colours: a thin (204,0,0) stem on a yellow highlight is that red within 8',near(hlInk([{px:8,T:[204,0,0],P:MP}],onY,8,11),[204,0,0],8));
 ok('edit colours: a thin light grey (200) stem on a yellow highlight is light grey within 12',near(hlInk([{px:8,T:[200,200,200],P:MP}],onY,8,11),[200,200,200],12));
 ok('edit colours: a thin navy stem on a light blue fill (200,220,255) is navy within 8',near(hlInk([{px:8,T:[0,0,128],P:MP}],()=>[200,220,255],8,11),[0,0,128],8));
 ok('edit colours: a 10 px dark grey (32) stem with fringes is #202020',hlInk([{px:6,T:[32,32,32],P:wide(10)}],()=>Wh,6,18)==='#202020');
 ok('edit colours: a 24 px grey stem with fringes is #808080',hlInk([{px:4,T:[128,128,128],P:wide(24)}],()=>Wh,4,30)==='#808080');
 /* real strips: Chromium's own LCD text on an opaque canvas (Arial, as charColors cuts them, cropped to the character and 12 px each side), RGB hex by row */
 const realStrip=(hex,w,h)=>{const d=new Uint8ClampedArray(w*h*4);for(let i=0;i<w*h;i++){for(let c=0;c<3;c++) d[i*4+c]=parseInt(hex.substr(i*6+c*2,2),16);d[i*4+3]=255;}return [d,w,h];};
 const RS1='ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffa3ffffa3ffffa3ffffa3ffffa3ffffa3ffffa3ffffa3ffffa3ffffa3ffffa3ffffa3ffffa3ffffa3ffffa3ffffa3ffffa3cb9f80809f94ffffa3ffffa3ffffa3ffffa3ffffa3ffffa3ffffa3ffffa3ffffa3ffffa3ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00cb9f80809f34ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00cb9f80809f34ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00e3e34c8f8080808080808f4ce3ff00ffff00ffe34c8f8080808080808080809f34ffff00ffff1cb38f809f9f60808080809f34cb9f80809f34ffff00ffcb608080808fb31cffff00ffff349f80808080808080809fcb00808f4ce3ff00ffe34c8f80809fcb00ffff1cb38f809fcb00ffff00ffe34c8f8070b3e300ffff1cb38f80808f4ce3ff00ffff00cb9f80809f34ffe34c8f8070b3e300ffff00ffff1cb38f808fb31cffff00ffe34c8f80708fb31cffff00ffff349f80809fcb00ffff00ffff00ffff00ffff00ffcb60808070b3e300ffff1cb38f808fb31cffff00ffff00cb9f80808f708f8070b3e300ffff00ffff00ffe34c8f8060cbff00ffff00ffff00cb9f808fb31cffff00ffff349f80809fcb00ffff00cb9f80808080808080808f708f8070b3e300ffff1cb38f808fb31cffff00ffff00cb9f808080708f8f80809f34ffff00ffff00ffcb608080808080808080808080808080808fb31cffff00ffff349f80809fcb00ffe34c8f8070b3e300ffff00ffe34c8f8070b3e300ffff1cb38f808fb31cffff00ffff00cb9f80809f34ffff349f80809fcb00ffff00ffe34c8f8060cbff00ffff00ffff00ffff008fb31cffff00ffff349f80809fcb00ffe34c8f80809fcb00ffff00cb9f80808070b3e300ffff1cb38f808fb31cffff00ffff00cb9f80809f34ffff00ffcb60808060cbff00ffff1cb38f808fb31cffff00ffff349f80808fb31cffff00ffff349f80809fcb00ffff00cb9f808080808080809fcb349f80809fcb00ffff1cb38f808fb31cffff00ffff00cb9f80809f34ffff00ffff1cb38f80809f34ffff00ffff349f8080808080808080809f34ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff44ffff44ffff44ffff44ffff44ffff44ffff44ffff44ffff44ffff44ffff44ffff44ffff44ffff44ffff44ffff44ffff44ffff44ffff44ffff44ffff44ffff44ffff44ffff44ffff44ffff44ffff44ffff44ffff44';
 const RS2='ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffb4ffffa3ffffa3ffffa3ffffa3ffffa3ffffa3ffffa3ffffa3ffffa3ffffa3ffffa3ffffa3ffffa3ffffa3ffffa3ffffa3ffffa3ffffa3ffffa3ffffa3ffffa3ffffa3cb9f80ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff2effff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00cb9f80ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff2effff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00cb9f808fdfffffffffb75700278fdfffffffffffffffb75700278fdfffffffffffffffffffffffffff3fb38f808fb34c9f8080808080808f4ce3e34c8f8080808080808f4ce3ff00ffff00ffe34c8f8080808080808080809f34ffff00ffff1cb38f809f9f60808080809f34cb9f80000057b7ffffffb75700278fdfffffffffffb75700278fdfffffffffffffffffffffffffffff3fb38f80808060cbff00ffff349f8080808f4ce3ff00ffe34c8f80809fcb00ffff1cb38f809fcb00ffff00ffe34c8f8070b3e300ffff1cb38f80808f4ce3ff00ffff00cb9f808f270057b7ffffffb75700278fdfffffffb75700278fdfffffffffffffffffffffffffffffff3fb38f808fb31cffff00ffff1cb38f808fb31cffff00ffff349f80809fcb00ffff00ffff00ffff00ffff00ffcb60808070b3e300ffff1cb38f808fb31cffff00ffff00cb9f80000000278fdfffffffb75700278fdfffdf8f27278fdfffffffffffffffffffffffffffffffff3fb38f808fb31cffff00ffff1cb38f808fb31cffff00ffff349f80809fcb00ffff00cb9f80808080808080808f708f8070b3e300ffff1cb38f808fb31cffff00ffff00cb9f80ffffffffffffffffffffb75700278fb78f27278fdfffffffffffffffffffffffffffffffffff3fb38f808fb31cffff00ffff1cb38f808fb31cffff00ffff349f80809fcb00ffe34c8f8070b3e300ffff00ffe34c8f8070b3e300ffff1cb38f808fb31cffff00ffff00cb9f8027000057b7ffffffffffffb757000000000057b7ffffffffffffffffffffffffffffffffffff3fb38f808fb31cffff00ffff1cb38f808fb31cffff00ffff349f80809fcb00ffe34c8f80809fcb00ffff00cb9f80808070b3e300ffff1cb38f808fb31cffff00ffff00cb9f80278fdfffffffffffffffffffb75700000057b7ffffffffffffffffffffffffffffffffffffff3fb38f808fb31cffff00ffff1cb38f808fb31cffff00ffff349f80809fcb00ffff00cb9f808080808080809fcb349f80809fcb00ffff1cb38f808fb31cffff00ffff00cb9f80ffffffffffffffffffffffffdf8f270057b7ffffffffffffffffffffffffffffffffffffffff2effff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffffffffffffffffffffffdf8f270057b7ffffffffffffffffffffffffffffffffffffffffff2effff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffffffffffffffdf8f2700000057b7ffffffffffffffffffffffffffffffffffffffffffffff67ffff44ffff44ffff44ffff44ffff44ffff44ffff44ffff44ffff44ffff44ffff44ffff44ffff44ffff44ffff44ffff44ffff44ffff44ffff44ffff44ffff44ffff44ffff44';
 const RS3='ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffdf8f0e57b75affff5affff5affff5adf8f0e57b75affff5affff5affff5affff5affff5affb71e278f4effff5affff5affff5affff40572732dfff40572732dfff5affff5affff5affff5affff5affff40572732dfff5affff5adf8f0057b700ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffb700278f00ffff00ffff00ffff00ffff00572700dfff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00572700dfff00ffff00df8f00575700000000002700dfff00df8f0057b700ffff0057000000000057570057b700ffb700275700270000000000b7ff00ffff00572700dfff00572700dfff00b75700000000275700275700ffff00572700572700000000df8f00005700ffff00b757008fdf00df8f0057b700df8f0057b700ffff008f270057b700ffb700002700dfff00df8f0057b700ffff00572700dfff00572700dfdf00275700ffff00df8f00005700ffff005700008fdf00ffdf00df8f0057b700ffff00b757008fdf00df8f0057b700b757008fdf00ffff00df8f0057b700ffb700278f00ffff00df8f0057b700ffff00572700dfff00572700dfb700278f00ffff00ffdf00275700ffff00572700dfff00ffdf00df8f0057b700ffff00b757008fdf00df8f0057b700df8f0057b700ffff00b7570057b700ffb700278f00ffff00df8f0057b700ffff00572700dfff00572700dfdf00275700ffff00ffb700005700ffff00572700dfff00ffdf00df8f0057b700ffff00b757008fdf00df8f0057b700ffff0057000000000027270057b700ffb700278f00ffff00df8f0057b700ffff00572700dfff00572700dfff00b75700000000002700275700ffff00572700dfff00ffdf00ffff00ffff00ffff00ffff00ffff00ffff00ffff00df8f0057b700ffff00b7570057b700ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffdf00275700ffff00ffb700005700ffff00ffff00ffff00ffff00ffff0fffff0fffff0fffff0fffff0fffff0fffff0fffff0a570000000000002708dfff0fffff0fffff0fffff0fffff0fffff0fffff0fffff0fffff0fffff0fffff0fb757000000000000028fdf0fffff0fffff0fffff0fffff0f';
 const RS4='ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff06ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff06ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff06ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff06ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff06ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffffffffffffffffffffffffffffffffffffffffffe5a5593333333359a5e5ffffffffffffffffffffc579333333333379c5ffffffffffff06ffc521333333333321c5ff00ffff00ffff00e5a529333333335916e5ff00ffff00ffff00ffffffffffffffffffffffffffffffffffffffffffe5a5593333333359a5e5ffffffffffffffffffffc579333333333379c5ffffffffffff06ffc521333333333321c5ff00ffff00ffff00e5a529333333335916e5ff00ffff00ffff00ffffffffffffffffffffffffffffffffffffffffffe5a5593333333359a5e5ffffffffffffffffffffc579333333333379c5ffffffffffff06ffc521333333333321c5ff00ffff00ffff00e5a529333333335916e5ff00ffff00ffff00ffffffffffffffffffffffffffffffffffffffffffe5a5593333333359a5e5ffffffffffffffffffffc579333333333379c5ffffffffffff06ffc521333333333321c5ff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffffffffffffffffffffffffffffffffffffffffffe5a5593333333359a5e5ffffffffffffffffffffc579333333333379c5ffffffffffff06ffc521333333333321c5ff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffffffffffffffffffffffffffffffffffffffffffe5a5593333333359a5e5ffffffffffffffffffffc579333333333379c5ffffffffffff06ffc521333333333321c5ff00ffff00ffff00e5a529333333335916e5ff00ffff00ffff00ffffffffffffffffffffffffffffffffffffffffffe5a5593333333359a5e5ffffffffffffffffffffc579333333333379c5ffffffffffff06ffc521333333333321c5ff00ffff00ffff00e5a529333333335916e5ff00ffff00ffff00ffffffffffffffffffffffffffffffffffffffffffe5a5593333333359a5e5ffffffffffffffffffffc579333333333379c5ffffffffffff06ffc521333333333321c5ff00ffff00ffff00e5a529333333335916e5ff00ffff00ffff00ffffffffffffffffffffffffffffffffffffffffffe5a5593333333359a5e5ffffffffffffffffffffc579333333333379c5ffffffffffff06ffc521333333333321c5ff00ffff00ffff00e5a529333333335916e5ff00ffff00ffff09ffffffffffffffffffffffffffffffffffffffffffe5a5593333333359a5e5ffffffffffffffffffffc579333333333379c5ffffffffffff06ffc521333333333321c5ff00ffff00ffff00e5a529333333335916e5ff00ffff00ffe516ffffffffffffffffffffffffffffffffffffffffffe5a5593333333359a5e5ffffffffffffffffffffc579333333333379c5ffffffffffff06ffc521333333333321c5ff00ffff00ffff00e5a529333333335916e5ff00ffff00ffbf21ffffffffffffffffffffffffffffffffffffffffffe5a5593333333359a5e5ffffffffffffffffffffc579333333333379c5ffffffffffff06ffc521333333333321c5ff00ffff00ffff00e5a529333333335916e5ff00ffff00e5a529ffffffffffffffffffffffffffffffffffffffffffe5a5593333333359a5e5ffffffffffffffffffffc579333333333379c5ffffffffffff06ffc521333333333321c5ff00ffff00ffff00e5a529333333335916e5ff00ffff00e5a529ffffffffffffffffffffffffffffffffffffffffffe5a5593333333359a5e5ffffffffffffffffffffc579333333333379c5ffffffffffff06ffc521333333333321c5ff00ffff00ffff00e5a529333333335916e5ff00ffff00f8b823ffffffffffffffffffffffffffffffffffffffffffe5a5593333333359a5e5ffffffffffffffffffffc579333333333379c5ffffffffffff06ffc521333333333321c5ff00ffff00ffff00e5a529333333335916e5ff00ffff00ffd81bffffffffffffffffffffffffffffffffffffffffffe5a5593333333359a5e5ffffffffffffffffffffc579333333333379c5ffffffffffff06ffc521333333333321c5ff00ffff00ffff00e5a529333333335916e5ff00ffff00ffff09ffffffffffffffffffffffffffffffffffffffffffe5a5593333333359a5e5ffffffffffffffffffffc579333333333379c5ffffffffffff06ffc521333333333321c5ff00ffff00ffff00e5a529333333335916e5ff00ffff00ffff00ffffffffffffffffffffffffffffffffffffffffffe5a5593333333359a5e5ffffffffffffffffffffc579333333333379c5ffffffffffff06ffc521333333333321c5ff00ffff00ffff00e5a529333333335916e5ff00ffff00ffff00ffffffffffffffffffffffffffffffffffffffffffe5a5593333333359a5e5ffffffffffffffffffffc579333333333379c5ffffffffffff06ffc521333333333321c5ff00ffff00ffff00e5a529333333335916e5ff00ffff00ffff00ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff06ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff06ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff06ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff06ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff06ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff06ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00ffff00';
 ok('edit colours: a real strip, a grey (128) "r" inside a highlighted word at 1 px a point, is grey within 8',near(inkColor(...realStrip(RS1,29,15),12,17,Wh),[128,128,128],8),inkColor(...realStrip(RS1,29,15),12,17,Wh));
 ok('edit colours: a real strip, a grey (128) "m" that starts a highlighted word (page white beside it) at 1 px a point, is grey within 8',near(inkColor(...realStrip(RS2,36,15),12,24,Wh),[128,128,128],8),inkColor(...realStrip(RS2,36,15),12,24,Wh));
 ok('edit colours: a real strip, a black "h" inside a highlighted word at 0.71 px a point, is black',inkColor(...realStrip(RS3,30,10),12,18,Wh)==='#000000',inkColor(...realStrip(RS3,30,10),12,18,Wh));
 ok('edit colours: a real strip, a dark grey (51) "l" on the page just before a highlight that starts mid-word, at 2 px a point, is that grey within 8',near(inkColor(...realStrip(RS4,31,30),12,19,Wh),[51,51,51],8),inkColor(...realStrip(RS4,31,30),12,19,Wh));
 const cl=['#111111',null,'#222222',null,'#333333'];
 /* small black text (v1.7.0 round 6): the colours charColors read for 13 pt Helvetica at a true 0.709 canvas (real PDF.js 3.11 page, editcolor.pdf's first line); the thin l, i and full stop read as a lighter, tinted black */
 const TW='Revenue grew twelve percent compared with the same period last year.',CW=['#000000','#000000','#000000','#000000','#000000','#000000','#000000',null,'#000000','#000000','#000000','#000710',null,'#000000','#000005','#000000','#472737','#000000','#000000',null,'#000000','#000000','#000000','#000000','#000000','#000000','#000000',null,'#000000','#000000','#000000','#000000','#000000','#000000','#000000','#000000',null,'#000000','#3d273d','#000000','#000000',null,'#000000','#000000','#000000',null,'#000000','#000000','#000000','#000000',null,'#000000','#000000','#000000','#000000','#000000','#000000',null,'#472737','#000000','#000000','#000000',null,'#000000','#000000','#000000','#000000','#473727'],rep=(i,c)=>CW.map((x,j)=>j===i?c:x);
 ok('edit colours: twelve to twenty at 9.2 px an em: the l reads #472737 and the edit takes black, its word\u2019s colour (without bg and em, the l\u2019s own reading)',editColorAt(TW,16,49,CW,Wh,9.2)==='#000000'&&editColorAt(TW,16,49,CW)==='#472737',editColorAt(TW,16,49,CW,Wh,9.2));
 ok('edit colours: an insertion just after the thin l takes black too',editColorAt(TW,17,51,CW,Wh,9.2)==='#000000',editColorAt(TW,17,51,CW,Wh,9.2));
 ok('edit colours: at 12 px an em or more the l keeps its own reading',editColorAt(TW,16,49,CW,Wh,12)==='#472737',editColorAt(TW,16,49,CW,Wh,12));
 ok('edit colours: a red l inside a black word keeps its red',editColorAt(TW,16,49,rep(16,'#cc0000'),Wh,9.2)==='#cc0000',editColorAt(TW,16,49,rep(16,'#cc0000'),Wh,9.2));
 ok('edit colours: a light reading (under 55% of the way from the page colour to black) keeps its own colour',editColorAt(TW,16,49,rep(16,'#808080'),Wh,9.2)==='#808080',editColorAt(TW,16,49,rep(16,'#808080'),Wh,9.2));
 ok('edit colours: dark grey text (its word\u2019s strongest letter over 40 from black) keeps the thin letter\u2019s reading',editColorAt('twelve',3,2,['#333333','#333333','#333333','#6a5a64','#333333','#333333'],Wh,9.2)==='#6a5a64',editColorAt('twelve',3,2,['#333333','#333333','#333333','#6a5a64','#333333','#333333'],Wh,9.2));
 ok('edit colours: on a yellow page colour, an olive l in a black word gives black',editColorAt('twelve',3,2,['#000000','#000000','#000000','#3c3c00','#000000','#000000'],[255,255,0],9.2)==='#000000',editColorAt('twelve',3,2,['#000000','#000000','#000000','#3c3c00','#000000','#000000'],[255,255,0],9.2));
 ok('edit colours: a word of only thin letters with no near-black reading keeps each reading',editColorAt('ill',1,1,['#472737','#3d273d','#472737'],Wh,9.2)==='#3d273d',editColorAt('ill',1,1,['#472737','#3d273d','#472737'],Wh,9.2));
 ok('edit colours: dark navy text (#001a33) whose word has one letter that reads darker (#000c27) keeps a navy within 40, not black',(c=>c&&[1,3,5].every((k,j)=>Math.abs(parseInt(c.slice(k,k+2),16)-[0,26,51][j])<=40))(editColorAt('Revenue',1,5,['#001a33','#001a33','#000c27','#001a33','#001a33','#00192b','#001a33'],Wh,9.2)),editColorAt('Revenue',1,5,['#001a33','#001a33','#000c27','#001a33','#001a33','#00192b','#001a33'],Wh,9.2));
 ok('edit colours: a first replaced space gives the next letter',editColorAt('a b c',1,2,cl)==='#222222');
 ok('edit colours: a span of only spaces takes the character before',editColorAt('a b c',1,3,cl)==='#111111');
 ok('edit colours: an empty span takes the character before, else after',editColorAt('a b c',2,3,cl)==='#111111'&&editColorAt('a b c',0,5,cl)==='#111111'&&editColorAt('  c',0,1,[null,null,'#333333'])==='#333333');
 /* v1.9.1 U8: WebKit draws small text in grey anti-aliasing, so a thin stem on a highlight reads as black blended with the highlight (#404000 on yellow); the word's own black wins at up to 14 px an em, measured against what each letter sits on */
 const gsInk=cov=>{const st=hlStrip([{px:8,T:[0,0,0],P:[[cov,cov,cov]]}],onY,40);return {c:inkColor(...st,8,9,Wh),back:inkColor.back};};
 const g75=gsInk(0.75),g87=gsInk(0.875),g100=gsInk(1),HW='A highlighted',hcols=Array.from(HW,ch=>ch===' '?null:'#000000'),hbg=Array.from(HW,ch=>ch===' '?null:[255,255,0]);
 hcols[3]=g75.c;hcols[6]=g87.c;
 const hcw=Object.assign([...hcols],{bgs:hbg});
 ok('edit colours (WebKit): greyscale anti-aliasing reads a thin black stem on yellow as #404000 and says it sits on yellow',g75.c==='#404000'&&g87.c==='#202000'&&g100.c==='#000000'&&g75.back?.join()==='255,255,0',[g75,g87,g100]);
 ok('edit colours (WebKit): replacing the thin i of a black word on a highlight, at 13 px an em, takes black (the old reading is #404000)',editColorAt(HW,3,HW.length-4,hcw,Wh,13)==='#000000'&&editColorAt(HW,3,HW.length-4,hcols,Wh,13)==='#404000',[editColorAt(HW,3,HW.length-4,hcw,Wh,13),editColorAt(HW,3,HW.length-4,hcols,Wh,13)]);
 ok('edit colours (WebKit): the same at 14 px an em takes black, at 15 it keeps the reading',editColorAt(HW,3,HW.length-4,hcw,Wh,14)==='#000000'&&editColorAt(HW,3,HW.length-4,hcw,Wh,15)==='#404000');
 ok('edit colours (WebKit): the thin l of the same word (#202000) takes black too',editColorAt(HW,6,HW.length-7,hcw,Wh,13)==='#000000');
 const oh=hlInk([{px:8,T:[0,0,0],P:[[.625,.625,.625]]}],()=>[255,128,0],8,9),ob=inkColor.back,ocw=Object.assign(['#000000','#000000',oh,'#000000'],{bgs:[ob,ob,ob,ob]});
 ok('edit colours (WebKit): a thin stem on an orange highlight is judged against the orange, not the page white, and takes the word\u2019s black',oh==='#603000'&&ob?.join()==='255,128,0'&&editColorAt('abcd',2,1,ocw,Wh,13)==='#000000'&&editColorAt('abcd',2,1,['#000000','#000000',oh,'#000000'],Wh,9.2)==='#603000',[oh,ob]);
 ok('edit colours (Chromium): with each letter\u2019s own background known (the page white), the thin l reads black up to 14 px an em and keeps its reading above',(c=>editColorAt(TW,16,49,c,Wh,9.2)==='#000000'&&editColorAt(TW,16,49,c,Wh,11.9)==='#000000'&&editColorAt(TW,16,49,c,Wh,13)==='#000000'&&editColorAt(TW,16,49,c,Wh,14.5)==='#472737')(Object.assign([...CW],{bgs:CW.map(c=>c&&Wh)})));
 ok('edit colours: nothing usable is null',editColorAt('   ',1,1,[null,null,null])===null&&editColorAt('',0,0,[])===null);}

Promise.all(LATER).then(()=>{console.log(`${pass} passed, ${fail} failed`+(known?`, ${known} known`:'')+(skipped?`, ${skipped} skipped`:''));process.exit(fail?1:0);});
'''
    js.append(between(streams, '/* ===== Edit colours (pure', '/* ===== end of edit colours'))
    js.append(between(read('fontmatch.js'), '/* ===== Font matching (pure', '/* ===== end of font matching'))
    js.append(between(read('feedback.js'), '/* ===== Feedback report (pure, unit-tested)', '/* ===== Feedback (the form)'))
    return '\n'.join(js) + tests


def find_bash():
    """Git Bash on Windows (a bare `bash` can be WSL's or Cygwin's); plain bash elsewhere. Fails clearly when there is none."""
    import shutil
    if os.name != 'nt':
        b = shutil.which('bash')
    else:
        g = shutil.which('git')
        b, up = None, os.path.dirname(g) if g else None
        for _ in range(3):  # git is in Git/cmd or Git/mingw64/bin: Git/bin/bash.exe is one to two folders up
            up = os.path.dirname(up) if up else None
            if up and os.path.exists(os.path.join(up, 'bin', 'bash.exe')):
                b = os.path.join(up, 'bin', 'bash.exe')
                break
    if not b:
        print('FAIL the build-stamp checks need Git Bash (bin/bash.exe beside the git on PATH), and there is none')
        sys.exit(1)
    return b


def build_stamp_checks():
    """build.sh's commit stamp and tools/split_html.py (v1.6.1): the stamp line is in the page and not in head.html, the split
    gives every source file and head.html back exactly, a bad FOLIO_COMMIT fails the build, and an older page (no stamp line) still splits."""
    import re
    bash, bad = find_bash(), 0

    def check(name, cond, got=''):
        nonlocal bad
        print(('ok   ' if cond else 'FAIL ') + name + ('' if cond else '  ' + str(got)))
        bad += 0 if cond else 1
    with tempfile.TemporaryDirectory() as d:
        env = dict(os.environ, FOLIO_COMMIT='0000000')
        page, out = os.path.join(d, 'page.html'), os.path.join(d, 'split')
        r = subprocess.run([bash, 'build.sh', page], cwd=ROOT, env=env, capture_output=True, text=True)
        check('build.sh builds with FOLIO_COMMIT given', r.returncode == 0, r.stdout + r.stderr)
        if r.returncode != 0:
            return bad
        html = open(page, encoding='utf-8', newline='').read()
        line = "<script>const FOLIO_COMMIT='0000000';</script>\n"
        check('the page carries the stamp line once, between head.html and the main script', html.count(line) == 1 and html.index(line) < html.index('<script>\n// @@file '), '')
        subprocess.run([sys.executable, os.path.join(ROOT, 'tools', 'split_html.py'), page, out], check=True, capture_output=True)
        names = os.listdir(out)
        same = [n for n in names if open(os.path.join(out, n), encoding='utf-8', newline='').read() != open(os.path.join(SRC, n), encoding='utf-8', newline='').read()]
        check('split_html.py gives head.html and every source file back exactly', not same and 'head.html' in names and len(names) > 40, same)
        check('head.html has no stamp line', 'FOLIO_COMMIT' not in open(os.path.join(out, 'head.html'), encoding='utf-8').read(), '')
        old, out2 = os.path.join(d, 'old.html'), os.path.join(d, 'split2')
        open(old, 'w', encoding='utf-8', newline='').write(html.replace(line, ''))
        subprocess.run([sys.executable, os.path.join(ROOT, 'tools', 'split_html.py'), old, out2], check=True, capture_output=True)
        check('a page built before the stamp existed still splits to the same head.html', open(os.path.join(out2, 'head.html'), encoding='utf-8', newline='').read() == open(os.path.join(SRC, 'head.html'), encoding='utf-8', newline='').read(), '')
        for v in ('bogus', '12345', 'ABCDEF1', '0000000++'):
            r = subprocess.run([bash, 'build.sh', os.path.join(d, 'x.html')], cwd=ROOT, env=dict(os.environ, FOLIO_COMMIT=v), capture_output=True, text=True)
            check('a bad FOLIO_COMMIT (' + v + ') fails the build', r.returncode == 1 and not os.path.exists(os.path.join(d, 'x.html')), r.stdout + r.stderr)
        r = subprocess.run([bash, 'build.sh', os.path.join(d, 'y.html')], cwd=ROOT, env=dict(os.environ, FOLIO_COMMIT='abcdef0+'), capture_output=True, text=True)
        check('a stamp with + is accepted and written', r.returncode == 0 and "const FOLIO_COMMIT='abcdef0+';" in open(os.path.join(d, 'y.html'), encoding='utf-8').read(), r.stderr)
    build_git_checks(bash, check)
    return bad


def build_git_checks(bash, check):
    """build.sh's git path (no FOLIO_COMMIT), on a scratch repository made from copies of build.sh and src/: the stamp is HEAD's short
    hash, an untracked file in src/ doesn't mark it, a changed input adds +, and the root folio.html is refused until everything is committed."""
    import re, shutil
    with tempfile.TemporaryDirectory() as d:
        shutil.copy(os.path.join(ROOT, 'build.sh'), d)
        shutil.copytree(SRC, os.path.join(d, 'src'))
        env = {k: v for k, v in os.environ.items() if k != 'FOLIO_COMMIT' and not k.startswith('GIT_')}
        env.update(GIT_CONFIG_GLOBAL=os.devnull, GIT_CONFIG_SYSTEM=os.devnull)

        def git(*a):
            return subprocess.run(['git', '-c', 'core.autocrlf=false', '-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false'] + list(a), cwd=d, env=env, capture_output=True, text=True)

        def build(out):
            r = subprocess.run([bash, 'build.sh', out], cwd=d, env=env, capture_output=True, text=True)
            m = re.search(r"const FOLIO_COMMIT='([^']*)';", open(os.path.join(d, out), encoding='utf-8').read()) if r.returncode == 0 and os.path.exists(os.path.join(d, out)) else None
            return r, (m.group(1) if m else None)
        git('init', '-q')
        git('add', '-A')
        git('commit', '-q', '-m', 'scratch')
        head = git('rev-parse', '--short', 'HEAD').stdout.strip()
        check('scratch repository for the stamp checks has a commit', len(head) >= 7, git('log').stderr)
        r, st = build('out.html')
        check('without FOLIO_COMMIT the stamp is the short hash of HEAD', st == head, [st, head, r.stderr])
        open(os.path.join(d, 'src', 'zz.js'), 'w', encoding='utf-8', newline='').write('// scratch\n')
        r, st = build('out.html')
        check('an untracked file in src/ does not mark the stamp', st == head, [st, head])
        os.remove(os.path.join(d, 'src', 'zz.js'))
        with open(os.path.join(d, 'src', 'core.js'), 'a', encoding='utf-8', newline='') as f:
            f.write('// changed\n')
        r, st = build('out.html')
        check('a changed input adds + to the stamp', st == head + '+', [st, head])
        open(os.path.join(d, 'folio.html'), 'w', encoding='utf-8', newline='').write('old release page\n')
        git('add', 'folio.html')
        git('commit', '-q', '-m', 'page')
        head2 = git('rev-parse', '--short', 'HEAD').stdout.strip()
        r = subprocess.run([bash, 'build.sh', 'folio.html'], cwd=d, env=env, capture_output=True, text=True)
        check('the root folio.html is refused while an input has uncommitted changes, and is left as it was', r.returncode != 0 and open(os.path.join(d, 'folio.html'), encoding='utf-8', newline='').read() == 'old release page\n', [r.returncode, r.stderr])
        git('add', '-A')
        git('commit', '-q', '-m', 'change')
        head3 = git('rev-parse', '--short', 'HEAD').stdout.strip()
        r, st = build('folio.html')
        check('once everything is committed the root folio.html builds, stamped with the new HEAD', r.returncode == 0 and st == head3 and head3 != head2, [r.returncode, st, head3, r.stderr])
    return 0


def main():
    if build_stamp_checks():
        sys.exit(1)
    with tempfile.TemporaryDirectory() as d:
        harness = os.path.join(d, 'harness.js')
        with open(harness, 'w', encoding='utf-8') as f:
            f.write(build_harness())
        env = dict(os.environ)
        imgdir = os.path.join(d, 'img')
        os.makedirs(imgdir)
        if make_images(imgdir):
            env['FOLIO_IMG_DIR'] = imgdir
        env['FOLIO_KNOWN'] = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'known-failures.json')
        env['FOLIO_MATHFIX'] = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'math-fixtures.json')
        dj, djb = testenv.font('DejaVuSansMono.ttf'), testenv.font('DejaVuSansMono-Bold.ttf')
        lmr, lmb, uni = testenv.font('lmroman10-regular.otf'), testenv.font('lmroman10-bold.otf'), testenv.font('unifont_sample.otf')
        if dj:
            env['FOLIO_DJ'] = dj
        if lmr:
            env['FOLIO_LM'] = lmr
        try:
            from fontTools.ttLib import TTFont
            from fontTools.ttLib.ttCollection import TTCollection
        except ImportError as e:
            print('fontTools is missing, so the .ttc, .otc and CID font checks will skip:', e)
            TTFont = None
        if TTFont and dj and djb:
            col = TTCollection(); col.fonts = [TTFont(dj), TTFont(djb)]
            col.save(os.path.join(d, 'test.ttc')); env['FOLIO_TTC'] = os.path.join(d, 'test.ttc')
        if TTFont and lmr and lmb:
            col = TTCollection(); col.fonts = [TTFont(lmr), TTFont(lmb)]
            col.save(os.path.join(d, 'test.otc')); env['FOLIO_OTC'] = os.path.join(d, 'test.otc')
        if TTFont and uni:
            import mkcidfont  # a CID font whose glyph ids differ from its CIDs; raises when it cannot be made so
            cf = os.path.join(d, 'sparse-unifont.otf')
            pairs = mkcidfont.build(cf)
            pairs = [p for p in pairs if p[0] != p[1]][:12] + pairs[:: max(1, len(pairs) // 12)][:12]
            env['FOLIO_CIDF'] = cf; env['FOLIO_CIDS'] = json.dumps(pairs)
            cj = os.path.join(d, 'japan1-unifont.otf')
            mkcidfont.relabel_japan1(cf, cj)  # the same font labelled Adobe-Japan1-6, CIDCount 23058
            env['FOLIO_CIDJ'] = cj
        r = subprocess.run(['node', harness], env=env)
        sys.exit(r.returncode)


if __name__ == '__main__':
    main()
