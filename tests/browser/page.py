"""Builds the browser test page in a folder: the built page (dist/folio.html) with PDF.js, and the reportlab test PDFs.
FOLIO_PDFJS=3 serves the real 3.11.174 build (tests/node_modules/pdfjs-dist-3, hash-checked against the cdnjs files);
FOLIO_PDFJS=5 has PDF.js 5.x standing in for it, with a small v3-compatibility shim (from FOLIO_PDFJS_DIR or tests/node_modules/pdfjs-dist); fonts from FOLIO_FONTS (python tests/fetch_fonts.py).
Usage: python page.py <folder> [path/to/folio.html]
       python page.py --regen-ocr     rewrites the committed OCR fixtures with tesseract (see ocrfix.py)"""
import os, shutil, subprocess, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE)); sys.path.insert(0, HERE)
import testenv
if '--regen-ocr' in sys.argv:
    import ocrfix; ocrfix.regen(); sys.exit(0)
D = sys.argv[1]
SRC = sys.argv[2] if len(sys.argv) > 2 else os.path.join(testenv.ROOT, 'dist', 'folio.html')
PJ = testenv.PDFJS_DIR
CARLITO = testenv.font('Carlito-Regular.ttf')
if not CARLITO or not testenv.font('DejaVuSans.ttf'):
    sys.exit('the test fonts are missing: run python tests/fetch_fonts.py')
if not os.path.exists(SRC):
    sys.exit(SRC + ' is missing: run bash build.sh')
POLY = '''for(const C of [Map,WeakMap]){
  if(!C.prototype.getOrInsertComputed) C.prototype.getOrInsertComputed=function(k,f){if(!this.has(k)) this.set(k,f(k));return this.get(k);};
  if(!C.prototype.getOrInsert) C.prototype.getOrInsert=function(k,v){if(!this.has(k)) this.set(k,v);return this.get(k);};
}
'''
os.makedirs(D, exist_ok=True)
MODE = testenv.PDFJS_MODE
if MODE not in ('3', '5'): sys.exit('FOLIO_PDFJS is 3 or 5, not ' + MODE)
print('PDF.js mode:', MODE, '(the real 3.11.174 build)' if MODE == '3' else '(the PDF.js 5 stand-in)')
src = open(SRC, encoding='utf-8').read()
cdn = '<script src="https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js"></script>'
assert src.count(cdn) == 1
if MODE == '3':
    # The real build: Folio's own loader and worker address, with the two cdnjs files served from the test folder (same origin, so the real worker runs).
    # The npm copy must be byte-identical to the cdnjs files (hashes in pdfjs3-hashes.json), which is the comparison made once, rerun offline.
    import hashlib, json
    H = json.load(open(os.path.join(os.path.dirname(HERE), 'pdfjs3-hashes.json'), encoding='utf-8'))['files']
    if not os.path.isdir(os.path.join(testenv.PDFJS3_DIR, 'build')): sys.exit('pdfjs-dist-3 is missing: run npm ci in tests/ (or set FOLIO_PDFJS=5)')
    for name, want in H.items():
        data = open(os.path.join(testenv.PDFJS3_DIR, 'build', name), 'rb').read()
        got = hashlib.sha256(data).hexdigest()
        if got != want: sys.exit('pdfjs-dist-3 build/%s differs from the cdnjs 3.11.174 file (sha256 %s, expected %s)' % (name, got, want))
        open(os.path.join(D, name), 'wb').write(data)
    wk = "workerSrc='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js'"
    assert src.count(wk) == 1
    # One harness-only addition, used only by the path-fonts check (the test flag window.__folioPathFonts, which draws every glyph as a path):
    # PDF.js 3.11 then has no glyph paths for a font the PDF doesn't embed (tight.pdf's Helvetica) unless it reads its own standard font data
    # instead of the system font; Folio passes neither option (production draws such fonts with the system's), and PDF.js 5 needs neither.
    shutil.copytree(os.path.join(testenv.PDFJS3_DIR, 'standard_fonts'), os.path.join(D, 'standard_fonts'), dirs_exist_ok=True)
    shim3 = '<script>{const L=window.pdfjsLib;window.pdfjsLib={...L,getDocument(o){if(globalThis.__folioPathFonts&&o&&typeof o==="object") o={...o,useSystemFonts:false,standardFontDataUrl:new URL("standard_fonts/",location.href).href};return L.getDocument(o);}};}</script>'
    src = src.replace(cdn, '<script src="./pdf.min.js"></script>' + shim3).replace(wk, "workerSrc='./pdf.worker.min.js'")
else:
    open(os.path.join(D, 'pdf.mjs'), 'w', encoding='utf-8', newline=chr(10)).write(open(os.path.join(PJ, 'build/pdf.mjs'), encoding='utf-8').read())
    open(os.path.join(D, 'pdf.worker.mjs'), 'w', encoding='utf-8', newline=chr(10)).write(POLY + open(os.path.join(PJ, 'build/pdf.worker.mjs'), encoding='utf-8').read())
    css = open(os.path.join(PJ, 'web/pdf_viewer.css'), encoding='utf-8').read()
    i = css.index('.textLayer{'); j = css.find('.annotationLayer', i)
    tl = css[i:j if j > 0 else len(css)]  # PDF.js 5 positions text-layer spans with these rules
    shim = '<script>' + POLY + '''</script><script type="module">
import * as L from './pdf.mjs';
const G=L.GlobalWorkerOptions;G.workerSrc='./pdf.worker.mjs';
window.pdfjsLib={...L,GlobalWorkerOptions:{set workerSrc(v){},get workerSrc(){return G.workerSrc;}},
  renderTextLayer({textContentSource,container,viewport,textDivs}){
    const tl=new L.TextLayer({textContentSource,container,viewport});
    return {promise:tl.render().then(()=>{if(textDivs) textDivs.push(...tl.textDivs);})};
  }};
</script><style>''' + tl + '</style>'
    src = src.replace(cdn, shim)
    k = src.rindex('<script>'); src = src[:k] + '<script type="module">' + src[k + len('<script>'):]  # runs after the PDF.js module
src = src.replace('/* @@JS */\nboot();', '/* @@JS */\nboot();\nwindow.__f={ungate,fillQuads,paintPage,drawImgObj,ocrCanvas,ocrOwn,PdfWriter,stackZones,imgN,duplicateSel,pasteObjs,copySel,setInk,paintObj,syncObjs,inkAbs,hiddenInfo,Drag,pageAtPoint,clientToNative,fbScrub,Clip,Dialog,setTool,FDX,Feedback,FbErr,FbConf,toast,Docs,Lib,Prefs,Palette,LibDB,Recent,Settings,Home,PdfFonts,newBlank,Ocr,OcrData,OcrShow,OcrView,OcrCheck,ocrLines,ocrItems,ocrLive,nativeToClient,Pages,blankPage,App,Sel,History,CmPop,CmList,FileCm,TextModel,Viewer,lineEnds,SelBar,Layout,setSideTab,hidKey,Render,restoreImage,setGroup,FieldModel,Fields,Sigs,Sign,Find,Redact,TextModel,Org,PageSel,Pages,Thumbs,Img,objsChanged,moveIdx,clonePage,Out,zipStore,goToPage,Author,FcTip,insertPdf,ImgEdit,PdfFonts,pfMake,CrInk,crGate,Measure,fontOf,baselineOf,layoutText,setZoom,WM,FD,Theme,Help,movedOut,ImgModel,MeasureT,mText,UserFonts,arrange,FontPick,Backup,markDirty,HF,Tour,Protect,Wipe,Decrypt,Print,ObjTypes,setTextProp,TextEdit,inlKey,styleKey,EditKeep,textGate,eachAction,goToFixer,pdfLib,Tools,Actions,Groups,groupTools,stripBtn,CmStyle,HLP,cmLook,flatOk,ToolOpts,Pen,Eraser,PenRing,StripFit,mkAnn,uid,pdfWorker};')
src = src.replace('window.__f={', 'window.__fi={TOUR_PAGES,ocrOwnText,TOUR_ANNO_BOX,Hooks,imgAt,ImgOut,Outline,bus,placeMany,MeasureT,TextEdit,pasteText,TeHover,TextCache,Crop,Tools,flipSel,mkText,ObjPanel,Actions,Pop,FormTake};'+chr(10)+'window.__f={', 1)  # the interaction fixes' extra hooks
src = src.replace('window.__f={', 'window.__fg={graphemes,graphemeBounds,graphemeSnap,graphemeClip,graphemesRx,caretAt,fitText,PageOps,unsavable,unsavableOf,Exp,Save,PdfFonts};'+chr(10)+'window.__f={', 1)  # v1.4.0: the grapheme iterator and caretAt (its own line)
src = src.replace('window.__f={', 'window.__fp={picUnits,picturesOf,picText,mirrorRtl,stdText,picCodes,picState,picU16,cmapText1,charProcText,maskDict,packMask,colorOf,colorShare,type3Desc,ppemFor,ppemBucket,markSplit,slices,picBitmap,picClusters,picVisual,picPlan,picForce,picStats,picClear,picGroupOff,picShaped,hasFor,planRuns,preload,mixedWidth,mixedRuns};'+chr(10)+'window.__f={', 1)  # v1.4.1 picture glyphs: its own names, each added by the commit that defines it
src = src.replace('window.__f={', 'window.__f={viewCenter,viewOf,unionAABB,rotOf,cropOf,Keys,PastePtr,pasteAnchor,PasteMark,', 1)  # v1.5.0 paste at the pointer: its own names
src = src.replace('window.__f={', 'window.__fm={mRefit,mAbs,mScaleAbout,mNF,mLegacy,mBounds,M_DEF,M_UNITS,mText,mRound,mFrac,mDec,mRndFor,mRndSteps,mClosed,mCorners,mMoveCorner,mNearestEdge,mInsertCorner,mRemoveCorner,mSetLength,mParseLen,mCalibArea,mLabelBox,mLabelAt,mLabel,snapLabel,Measure,mLen,mK,toDisp,snapPick,snapRay,objSnapPts,snapOwn,ImgModel,TextModel,PathModel,pathNew,pathWalk,segGridNew,segGridRun,gridNear};'+chr(10)+'window.__f={', 1)  # v1.6.0 Measure: its pure helpers (its own line)
src = src.replace('window.__f={', 'window.__f={FormNames,fieldNames,PageClip,', 1)  # v1.5.1 page clipboard: its own names
src = src.replace('window.__f={', 'window.__f={coveredChars,coveredOf,coverText,quadsOf,textQuads,cutRanges,selRange,markRange,', 1)  # v1.7.2 covered text: its own names
src = src.replace('window.__f={', 'window.__fD={DL_PRESETS,dlOpts,optPpi,optNeed,optSize,optScale,optWalk,optTaint,optQual,pngUnpredict,pngPredict,jpegScan,jpegBare,optKeep,optSteps,Dl,Shrink,splitMenu,splitById};'+chr(10)+'window.__f={', 1)  # v1.8.0 download options: its own line
src = src.replace('window.__f={', 'window.__fF={Flatten,FL_DPIS,flChoice,dlWithFlat,flOps,flSamples,FL_PAGE_KEEP,FL_CAT_KEEP,FL_INFO_KEEP,pageScale,pageCanvas,OcrRun,Busy};'+chr(10)+'window.__f={', 1)  # v1.8.1 flatten: its own line
src = src.replace('window.__f={', 'window.__fo={Straight};'+chr(10)+'window.__f={', 1)  # v1.9.1 fix round 1, group O: Straight, for the Straighten rows
src = src.replace('window.__f={', 'window.__fM={Backup,MathPrefs,MathEdit,MathPrev,MathJaxLoad,MathCache,mathFor,mathSegs,mathOpenAt,mathWiden,mathKey,mathActual,mathActualHex,mjClean,mjTree,mjPaint,refitMath,MJ_V,MATHJAX_URLS,svgPathOps};'+chr(10)+'window.__f={', 1)  # v1.9.0 inline LaTeX: its own names
src = src.replace('window.__f={', 'window.__fx={FontMatch,fmKey,fmPick,fmBlur,fmJaccard,fmScore,fmRank,fmCoarse,fmWord,fmPct,FM_WORDS,FM_FLOOR,charColors};'+chr(10)+'window.__f={', 1)  # v1.7.0 font matching: its own line
src = src.replace('window.__fx={', 'window.__fx={fmInstList,fmInstTop,fmInstOk,fmInstPref,sfPs,sfInfo,sfKey,sfFaceFor,sfProbe,sfFonts,sfTables,sfU32,fbDetails,', 1)  # v1.7.1 installed fonts: its own line (added to v1.7.0's __fx)
open(os.path.join(D, 'index.html'), 'w', encoding='utf-8', newline=chr(10)).write(src)
from PIL import Image
from reportlab.lib.pagesizes import letter
from reportlab.pdfgen import canvas
c = canvas.Canvas(os.path.join(D, 'test.pdf'), pagesize=letter); W, H = letter
c.setFont('Helvetica-Bold', 20); c.drawString(72, H - 90, 'Quarterly review'); c.setFont('Helvetica', 12)
for n, l in enumerate(['The quick brown fox jumps over the lazy dog near the river bank.', 'Revenue grew twelve percent compared with the same period last year.',
                       'Costs stayed flat while the team shipped three new product features.', 'Next quarter we plan to expand into two additional regional markets.']):
    c.drawString(72, H - 130 - n * 16, l)
c.textAnnotation('Please double-check these numbers.', Rect=(400, H - 140, 420, H - 120), relative=0)
c.showPage(); c.setFont('Helvetica', 12); c.drawString(72, H - 90, 'Second page text.'); c.save()
# v1.7.0 edit colours: black text with one red word (an edit in the middle of a line keeps the ink colour, not an anti-aliasing fringe)
c = canvas.Canvas(os.path.join(D, 'editcolor.pdf'), pagesize=letter); c.setFont('Helvetica', 13)
c.drawString(72, H - 100, 'Revenue grew twelve percent compared with the same period last year.')
c.drawString(72, H - 160, 'The alert word is '); c.setFillColorRGB(0.8, 0, 0); c.drawString(72 + c.stringWidth('The alert word is ', 'Helvetica', 13), H - 160, 'colored'); c.setFillColorRGB(0, 0, 0)
c.drawString(72 + c.stringWidth('The alert word is colored', 'Helvetica', 13), H - 160, ' here today.');
c.setFillColorRGB(0.5, 0.5, 0.5); c.drawString(72, H - 220, 'ill will fill hill'); c.setFillColorRGB(0, 0, 0)  # grey text full of tight pairs of stems
c.drawString(72, H - 260, 'lilt is the first word')  # a thin first letter
def hl(y, pre, word, post, grey):  # a word on a yellow rectangle that covers only the text height, so the line's ring stays page white
    x = 72 + c.stringWidth(pre, 'Helvetica', 13); w = c.stringWidth(word, 'Helvetica', 13)
    c.setFillColorRGB(1, 1, 0); c.rect(x, y - 0.21 * 13, w, 0.93 * 13, fill=1, stroke=0)
    c.setFillColorRGB(0, 0, 0); c.drawString(72, y, pre)
    c.setFillColorRGB(*grey); c.drawString(x, y, word)
    c.setFillColorRGB(0, 0, 0); c.drawString(x + w, y, post)
hl(H - 300, 'A ', 'highlighted', ' word sits here.', (0, 0, 0))
hl(H - 340, 'A grey ', 'marked', ' word here.', (0.5, 0.5, 0.5))
c.save()
c = canvas.Canvas(os.path.join(D, 'pages.pdf'))
for n in range(1, 7):
    pw, ph = (H, W) if n == 4 else (W, H)
    c.setPageSize((pw, ph)); c.setFont('Helvetica-Bold', 48); c.drawString(72, ph - 130, f'Page {n}'); c.showPage()
c.save()
raw = Image.new('RGB', (200, 100), (220, 30, 30)); raw.paste((30, 30, 220), (100, 0, 200, 100))
ex = Image.Exif(); ex[0x0112] = 6  # stored sideways; shown upright with red on top
raw.save(os.path.join(D, 'orient6.jpg'), exif=ex.tobytes(), quality=95)
# Images: an upright photo with a caption printed over it, and a rotated graphic
from PIL import Image
from reportlab.lib.utils import ImageReader
g = Image.new('RGB', (160, 100))
g.putdata([(255 - x * 255 // 159, 60, x * 255 // 159) for y in range(100) for x in range(160)])
s2 = Image.new('RGB', (120, 80), (40, 160, 70))
for y in range(30, 50):
    for x in range(120): s2.putpixel((x, y), (250, 210, 40))
c = canvas.Canvas(os.path.join(D, 'images.pdf'), pagesize=letter)
c.setFont('Helvetica', 12); c.drawString(72, H - 90, 'A page with two images.')
c.drawImage(ImageReader(g), 72, H - 330, 216, 135)
c.setFillColorRGB(1, 1, 1); c.setFont('Helvetica-Bold', 14); c.drawString(84, H - 322, 'Caption printed over the photo')
c.setFillColorRGB(0, 0, 0)
c.saveState(); c.translate(380, 300); c.rotate(30); c.drawImage(ImageReader(s2), 0, 0, 120, 80); c.restoreState()
c.save()
# One picture drawn on two pages (reportlab keeps one image XObject for both)
c = canvas.Canvas(os.path.join(D, 'sharedimg.pdf'), pagesize=letter)
for n in (1, 2):
    c.setFont('Helvetica', 12); c.drawString(72, H - 90, f'Shared picture page {n}.')
    c.drawImage(ImageReader(g), 72, H - 330, 216, 135); c.showPage()
c.save()
# ...and both pages share one indirect /Resources dictionary, as pages that inherit one from the page tree do
import pikepdf
with pikepdf.open(os.path.join(D, 'sharedimg.pdf'), allow_overwriting_input=True) as sp:
    sp.pages[1].obj.Resources = sp.make_indirect(sp.pages[0].obj.Resources)
    sp.save(os.path.join(D, 'sharedimg.pdf'))
# pages.pdf's six pages share one /Font dictionary (reportlab); pages-ownfont.pdf gives every page a /Font dictionary of its own (the same fonts), so a font added to one page's list stays off the others'
with pikepdf.open(os.path.join(D, 'pages.pdf')) as sp:
    for pg in sp.pages:
        pg.obj.Resources.Font = sp.make_indirect(pikepdf.Dictionary({k: v for k, v in pg.obj.Resources.Font.items()}))
    sp.save(os.path.join(D, 'pages-ownfont.pdf'))
# A page whose logo is drawn only by a form XObject without /Resources of its own (it uses the page's), next to a photo
fp = pikepdf.new(); fpg = fp.add_blank_page(page_size=(612, 792))
def _img(w, h, rgb):
    return pikepdf.Stream(fp, bytes(rgb) * (w * h), Type=pikepdf.Name.XObject, Subtype=pikepdf.Name.Image, Width=w, Height=h,
                          ColorSpace=pikepdf.Name.DeviceRGB, BitsPerComponent=8)
fm = pikepdf.Stream(fp, b'q 100 0 0 40 0 0 cm /ImLogo Do Q', Type=pikepdf.Name.XObject, Subtype=pikepdf.Name.Form, BBox=[0, 0, 100, 40])
fpg.obj.Resources = pikepdf.Dictionary(XObject=pikepdf.Dictionary(ImPhoto=_img(8, 8, (200, 60, 60)), ImLogo=_img(20, 20, (30, 160, 70)), Fm0=fm))
fpg.obj.Contents = fp.make_stream(b'q 216 0 0 135 72 457 cm /ImPhoto Do Q q 1 0 0 1 350 650 cm /Fm0 Do Q')
fp.save(os.path.join(D, 'formimg.pdf'))
# The same, but the form draws the very picture the page draws under a mark (it is named alike): the name must stay for the form
fp2 = pikepdf.new(); fpg2 = fp2.add_blank_page(page_size=(612, 792))
fm2 = pikepdf.Stream(fp2, b'q 100 0 0 40 0 0 cm /ImPhoto Do Q', Type=pikepdf.Name.XObject, Subtype=pikepdf.Name.Form, BBox=[0, 0, 100, 40])
fpg2.obj.Resources = pikepdf.Dictionary(XObject=pikepdf.Dictionary(ImPhoto=pikepdf.Stream(fp2, bytes((200, 60, 60)) * 64, Type=pikepdf.Name.XObject, Subtype=pikepdf.Name.Image, Width=8, Height=8, ColorSpace=pikepdf.Name.DeviceRGB, BitsPerComponent=8), Fm0=fm2))
fpg2.obj.Contents = fp2.make_stream(b'q 216 0 0 135 72 457 cm /ImPhoto Do Q q 1 0 0 1 350 650 cm /Fm0 Do Q')
fp2.save(os.path.join(D, 'formsame.pdf'))
# One /Resources dictionary listing two pictures, each page drawing one (page 1's is the one a test redacts): shared by the two
# pages (sharedres.pdf), inherited from the /Pages node (inheritres.pdf), and used by a form XObject that draws the other (formres.pdf)
def _two(path, how):
    q = pikepdf.new()
    def im(w, rgb): return pikepdf.Stream(q, bytes(rgb) * (w * w), Type=pikepdf.Name.XObject, Subtype=pikepdf.Name.Image, Width=w, Height=w,
                                          ColorSpace=pikepdf.Name.DeviceRGB, BitsPerComponent=8)
    xo = pikepdf.Dictionary(ImSecret=im(8, (200, 60, 60)), ImOther=im(20, (30, 160, 70)))
    res = q.make_indirect(pikepdf.Dictionary(XObject=xo))
    if how == 'form':
        fm = pikepdf.Stream(q, b'q 100 0 0 100 0 0 cm /ImOther Do Q', Type=pikepdf.Name.XObject, Subtype=pikepdf.Name.Form, BBox=[0, 0, 100, 100], Resources=res)
        xo.Fm0 = fm
    if how == 'undrawn':  # a form (page 2 draws it) whose resources are the shared ones draws the secret picture
        xo.Fm0 = pikepdf.Stream(q, b'q 100 0 0 100 0 0 cm /ImSecret Do Q', Type=pikepdf.Name.XObject, Subtype=pikepdf.Name.Form, BBox=[0, 0, 100, 100], Resources=res)
    if how == 'formpic':  # page 1 draws a form whose own resources hold the picture; page 2 draws only the other picture
        fi = pikepdf.Stream(q, b'q 1 0 0 1 0 0 cm /ImIn Do Q', Type=pikepdf.Name.XObject, Subtype=pikepdf.Name.Form, BBox=[0, 0, 1, 1],
                            Resources=pikepdf.Dictionary(XObject=pikepdf.Dictionary(ImIn=im(7, (60, 60, 200)))))
        xo.Fm1 = fi
    if how == 'part': xo.ImPart = im(30, (60, 60, 200))  # page 1 also draws this one, reaching out from under the mark
    n = 1 if how == 'form' else 2
    for i in range(n):
        pg = q.add_blank_page(page_size=(612, 792))
        d = b'q 216 0 0 135 72 457 cm /ImSecret Do Q' if i == 0 else b'q 216 0 0 135 72 457 cm /ImOther Do Q'
        if how == 'form': d += b' q 1 0 0 1 350 650 cm /Fm0 Do Q'
        if how == 'formpic' and i == 0: d = b'q 216 0 0 135 72 457 cm /Fm1 Do Q'
        if how == 'part' and i == 0: d += b' q 100 0 0 100 250 500 cm /ImPart Do Q'
        if how == 'undrawn' and i == 1: d = b'q 1 0 0 1 350 650 cm /Fm0 Do Q'
        pg.obj.Contents = q.make_stream(d)
        if how != 'inherit': pg.obj.Resources = res
        else: del pg.obj['/Resources']
    if how == 'inherit': q.Root.Pages.Resources = res
    q.save(path)
for _n, _h in (('sharedres', 'shared'), ('inheritres', 'inherit'), ('formres', 'form'), ('partres', 'part'), ('undrawnres', 'undrawn'), ('formpicres', 'formpic')): _two(os.path.join(D, _n + '.pdf'), _h)
# A page with a thumbnail image (as the page looked, picture included) and an editor's private copy of the page; the picture is drawn at the place the tests put a mark on
tp = pikepdf.new(); tpg = tp.add_blank_page(page_size=(612, 792))
def _timg(w, rgb):
    return pikepdf.Stream(tp, bytes(rgb) * (w * w), Type=pikepdf.Name.XObject, Subtype=pikepdf.Name.Image, Width=w, Height=w, ColorSpace=pikepdf.Name.DeviceRGB, BitsPerComponent=8)
tpg.obj.Resources = pikepdf.Dictionary(XObject=pikepdf.Dictionary(ImPhoto=_timg(8, (200, 60, 60))))
tpg.obj.Contents = tp.make_stream(b'q 216 0 0 135 72 457 cm /ImPhoto Do Q')
tpg.obj.Thumb = _timg(9, (200, 60, 60))
tpg.obj.PieceInfo = pikepdf.Dictionary(Folio=pikepdf.Dictionary(LastModified='D:20260101000000', Private=pikepdf.Dictionary(Copy=b'x')))
tp.save(os.path.join(D, 'thumbpg.pdf'))
# A page whose content stream is deflate data cut short (the checksum and the end of the last block are missing): PDF.js 5 reads it, 3.11 rejects it (a blank page), pdf-lib's inflate rejects it
import zlib
bp = pikepdf.new(); bpg = bp.add_blank_page(page_size=(612, 792))
_raw = b'BT /F1 24 Tf 72 700 Td (BADFLATE-SECRET) Tj ET'
_z = zlib.compress(_raw)[:-6]
bpg.obj.Resources = pikepdf.Dictionary(Font=pikepdf.Dictionary(F1=bp.make_indirect(pikepdf.Dictionary(Type=pikepdf.Name.Font, Subtype=pikepdf.Name.Type1, BaseFont=pikepdf.Name.Helvetica))))
bpg.obj.Contents = pikepdf.Stream(bp, bytes(_z), Filter=pikepdf.Name.FlateDecode)
bp.save(os.path.join(D, 'badflate.pdf'))
# The same page, the stream compressed whole but with the filter named /Fl (the short form): both PDF.js builds read it, pdf-lib decodes only /FlateDecode and rejects it. Saved with stream decoding off so the name stays /Fl
fp = pikepdf.new(); fpg = fp.add_blank_page(page_size=(612, 792))
fpg.obj.Resources = pikepdf.Dictionary(Font=pikepdf.Dictionary(F1=fp.make_indirect(pikepdf.Dictionary(Type=pikepdf.Name.Font, Subtype=pikepdf.Name.Type1, BaseFont=pikepdf.Name.Helvetica))))
fpg.obj.Contents = pikepdf.Stream(fp, zlib.compress(_raw), Filter=pikepdf.Name.Fl)
fp.save(os.path.join(D, 'shortfl.pdf'), stream_decode_level=pikepdf.StreamDecodeLevel.none)
# Close lines: a heading whose box reaches into the line above (its descenders), as in a user's report
c = canvas.Canvas(os.path.join(D, 'tight.pdf'), pagesize=letter)
c.setFont('Helvetica', 12); c.drawString(72, H - 100, 'Examples of typography, gaps and jumps')
c.setFont('Helvetica-Bold', 20); c.drawString(72, H - 116, 'Phasors')
c.save()
# A line of highlighted code: bold green keywords between plain words
from reportlab.pdfbase.pdfmetrics import stringWidth
c = canvas.Canvas(os.path.join(D, 'code.pdf'), pagesize=letter); x = 72
for word, bold in [('import', 1), (' numpy ', 0), ('as', 1), (' np', 0)]:
    f = 'Helvetica-Bold' if bold else 'Helvetica'; c.setFont(f, 14)
    c.setFillColorRGB(0, 0.5, 0) if bold else c.setFillColorRGB(0, 0, 0)
    c.drawString(x, H - 100, word); x += stringWidth(word, f, 14)
c.save()
# A line in an embedded TrueType font (reportlab embeds a subset: only the characters used)
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
pdfmetrics.registerFont(TTFont('Carlito', CARLITO))
c = canvas.Canvas(os.path.join(D, 'font.pdf'), pagesize=letter); c.setFont('Carlito', 16); c.drawString(72, H - 100, 'Quarterly figures 2024'); c.drawString(72, H - 130, 'Second line here'); c.save()
# Lines in an embedded DejaVu Sans subset, whose widths differ from the standard family's: a narrowed edit has to keep the spaces around the changed word
pdfmetrics.registerFont(TTFont('DejaVu', testenv.font('DejaVuSans.ttf')))
c = canvas.Canvas(os.path.join(D, 'garden.pdf'), pagesize=letter); c.setFont('DejaVu', 12)
c.drawString(72, H - 132, 'The tomatoes did well this year, the beans less so.')
c.drawString(72, H - 160, 'Next meeting: the first Tuesday of the month.')
c.drawString(72, H - 188, 'Lilli will fill all hills  and  beans less so.')
c.drawString(72, H - 216, 'The meeting ends at noon sharp')
c.save()
# Hebrew and Arabic lines in the embedded DejaVu Sans (v1.4.1): the PDF's own font holds the letters, but Folio can't shape or order them, so an edit is shown and saved as pictures
c = canvas.Canvas(os.path.join(D, 'dvrtl.pdf'), pagesize=letter); c.setFont('DejaVu', 12)
c.drawString(72, H - 132, 'Hello \u05E9\u05DC\u05D5\u05DD, \u05E2\u05D5\u05DC\u05DD 123 end')
c.drawString(72, H - 160, 'Hi \u0645\u0631\u062D\u0628\u0627 \u0628\u0627\u0644\u0639\u0627\u0644\u0645 now')
c.save()
# A line whose accents are their own glyphs (e + U+0301, DejaVu has the mark): Find and selection quads end inside the cluster
c = canvas.Canvas(os.path.join(D, 'cafe.pdf'), pagesize=letter); c.setFont('DejaVu', 12)
c.drawString(72, H - 132, 'Café wéll done')
c.save()
# The same kind of line with word spacing (Tw 2, as justified paragraphs have): the line's characters drift from where the font puts them
c = canvas.Canvas(os.path.join(D, 'gardentw.pdf'), pagesize=letter)
t = c.beginText(72, H - 132); t.setFont('DejaVu', 12); t.setWordSpace(2); t.textOut('The tomatoes did well this year, the beans less so.'); c.drawText(t)
c.save()
# A line with real ligature glyphs (U+FB01 fi, U+FB03 ffi: one glyph each, with the spaces drawn as glyphs): the glyph count is lower than the text's characters
c = canvas.Canvas(os.path.join(D, 'ligs.pdf'), pagesize=letter); c.setFont('DejaVu', 12)
c.drawString(72, H - 132, 'The ﬁrst oﬃcial report was late.')
c.drawString(72, H - 160, 'The oﬃce is ﬁne today and tidy.')
c.save()
c = canvas.Canvas(os.path.join(D, 'font3.pdf'), pagesize=letter)
for n in (1, 2, 3):
    c.setFont('Carlito', 16); c.drawString(72, H - 100, 'Page %d quarterly figures' % n); c.drawString(72, H - 130, 'Second line here'); c.showPage()
c.save()
# A form: text fields (one pre-filled, one multi-line), a checkbox, a radio pair and a dropdown
c = canvas.Canvas(os.path.join(D, 'form.pdf'), pagesize=letter); f = c.acroForm
c.setFont('Helvetica', 12); c.drawString(72, H - 90, 'Application form')
f.textfield(name='name', tooltip='Full name', x=72, y=H - 150, width=220, height=20, fontSize=12, borderWidth=1, forceBorder=True)
f.textfield(name='city', tooltip='City', value='Paris', x=72, y=H - 180, width=220, height=20, fontSize=12, borderWidth=1, forceBorder=True)
f.checkbox(name='agree', tooltip='I agree', x=72, y=H - 215, size=16, checked=False, buttonStyle='check', forceBorder=True)
f.radio(name='plan', tooltip='Plan', value='basic', selected=False, x=72, y=H - 250, size=16, buttonStyle='circle', forceBorder=True)
f.radio(name='plan', tooltip='Plan', value='pro', selected=False, x=140, y=H - 250, size=16, buttonStyle='circle', forceBorder=True)
f.choice(name='country', tooltip='Country', value='Canada', options=['Canada', 'France', 'Japan'], x=72, y=H - 290, width=150, height=20, fontSize=12, forceBorder=True)
f.textfield(name='notes', tooltip='Notes', x=72, y=H - 380, width=300, height=60, fontSize=10, fieldFlags='multiline', borderWidth=1, forceBorder=True)
c.save()
# v1.4.2: a form for the picture glyphs in fields, one of each layout the writer has (reportlab's default light-blue fill is switched off: a colour check must not pass on it).
# 'single' size 12, 'auto' size 0, 'multi' 300x60, 'comb' (6 cells), 'right' (/Q 2), 'pick' a list box of plain options, 'pickpic' a list box with an emoji and a Han option
# (its /V, /DV and /I name its second option), 'size' a dropdown whose option 'L' has the label '中 😀 large'. formpic-na.pdf is the same with /NeedAppearances true.
c = canvas.Canvas(os.path.join(D, 'formpic.pdf'), pagesize=letter); f = c.acroForm
c.setFont('Helvetica', 12); c.drawString(72, H - 60, 'Picture form')
from reportlab.lib.colors import black, white
TF = dict(borderWidth=1, forceBorder=True, fillColor=white, borderColor=black)
f.textfield(name='single', tooltip='Single', x=72, y=H - 110, width=220, height=24, fontSize=12, **TF)
f.textfield(name='auto', tooltip='Auto', x=72, y=H - 150, width=220, height=24, fontSize=0, **TF)
f.textfield(name='multi', tooltip='Multi', x=72, y=H - 230, width=300, height=60, fontSize=10, fieldFlags='multiline', **TF)
f.textfield(name='comb', tooltip='Comb', x=72, y=H - 270, width=180, height=24, fontSize=14, maxlen=6, fieldFlags='comb', **TF)
f.textfield(name='right', tooltip='Right', x=72, y=H - 310, width=220, height=24, fontSize=12, **TF)
f.listbox(name='pick', tooltip='Pick', value='Banana', options=['Apple', 'Banana', 'Cherry'], x=72, y=H - 400, width=150, height=60, fontSize=12, **TF)
f.listbox(name='pickpic', tooltip='Pick pictures', value='Apple', options=['Apple', 'Banana', 'Cherry'], x=260, y=H - 400, width=150, height=60, fontSize=12, **TF)
f.choice(name='size', tooltip='Size', value='Small', options=['Small', 'Large'], x=72, y=H - 440, width=180, height=24, fontSize=12, **TF)
c.save()
import pikepdf
def _formpic():
    q = pikepdf.open(os.path.join(D, 'formpic.pdf'), allow_overwriting_input=True); S = pikepdf.String
    byname = {str(x.T): x for x in q.Root.AcroForm.Fields}
    byname['right'].Q = 2
    for fn, opts in (('pick', None), ('pickpic', ['Apple', '\U0001F600 smile', '\u4E2D\u6587 text']), ('size', ['Small', ['L', '\u4E2D \U0001F600 large']])):
        d = byname[fn]
        if opts: d.Opt = pikepdf.Array([pikepdf.Array([S(o[0]), S(o[1])]) if isinstance(o, list) else S(o) for o in opts])
    byname['pickpic'].V = S('\U0001F600 smile'); byname['pickpic'].DV = S('\U0001F600 smile'); byname['pickpic'].I = pikepdf.Array([1])
    byname['size'].V = S('Small')
    q.save(os.path.join(D, 'formpic.pdf'))
    q = pikepdf.open(os.path.join(D, 'formpic.pdf')); q.Root.AcroForm.NeedAppearances = True; q.save(os.path.join(D, 'formpic-na.pdf'))
_formpic()

# ----- Stage 6: OCR. A scanned page (an image of text, no text of its own) and a page with text, what the native
# the words in ocr-scan.json (tesseract's boxes when the committed fixtures exist, otherwise the PIL stand-in), a stand-in for tesseract.js, language-data files
import re, html, gzip, json
from PIL import Image, ImageDraw, ImageFont
import ocrfix
SW, SH = ocrfix.SW, ocrfix.SH
print('OCR fixtures:', ocrfix.install(D))
c = canvas.Canvas(os.path.join(D, 'scan.pdf'), pagesize=letter); c.drawImage(os.path.join(D, 'scan.png'), 0, 0, W, H)
c.showPage(); c.setFont('Helvetica', 12); c.drawString(72, H - 90, 'This second page has text of its own, so OCR skips it.'); c.save()
open(os.path.join(D, 'eng.traineddata'), 'wb').write((24).to_bytes(4, 'little') + os.urandom(6000))  # a file the user picks: a traineddata header
open(os.path.join(D, 'eng.traineddata.gz'), 'wb').write(gzip.compress((24).to_bytes(4, 'little') + os.urandom(4000)))  # what jsDelivr serves, gzipped
open(os.path.join(D, 'tess-stub.js'), 'w', encoding='utf-8', newline=chr(10)).write("/* Stands in for tesseract.js in the browser test: checks Folio put the language data in tesseract.js's own cache\n   (IndexedDB keyval-store, idb-keyval's layout) as a read-only cache, then answers with the words in ocr-scan.json (tesseract's boxes when the committed fixtures exist, otherwise the PIL stand-in) */\nwindow.Tesseract={createWorker:async(langs,oem,o={})=>{\n  const key=(o.cachePath||'.')+'/'+langs+'.traineddata';\n  const db=await new Promise((res,rej)=>{const r=indexedDB.open('keyval-store');r.onupgradeneeded=()=>r.result.createObjectStore('keyval');r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error);});\n  const v=await new Promise(res=>{const q=db.transaction('keyval').objectStore('keyval').get(key);q.onsuccess=()=>res(q.result);q.onerror=()=>res(undefined);});\n  db.close();\n  const S=window.__ocrStub={langs,oem,opts:{cachePath:o.cachePath,cacheMethod:o.cacheMethod,workerPath:o.workerPath,corePath:o.corePath},seeded:v?v.length:0,calls:0};\n  if(!v){o.errorHandler?.('Error: Failed loading language (no language data in the cache)');return new Promise(()=>{});}\n  const ref=await (await fetch('ocr-scan.json')).json(),sc=(b,k)=>({x0:b.x0*k,y0:b.y0*k,x1:b.x1*k,y1:b.y1*k});\n  return {\n    async recognize(img,opt,out){\n      const bm=await createImageBitmap(img),k=bm.width/ref.w;\n      S.calls++;S.last={w:bm.width,h:bm.height,blocks:!!out?.blocks};\n      for(let i=1;i<=3;i++){o.logger?.({status:'recognizing text',progress:i/3});await new Promise(r=>setTimeout(r,30));}\n      return {data:{blocks:ref.blocks.map(b=>({...b,bbox:sc(b.bbox,k),paragraphs:b.paragraphs.map(p=>({...p,bbox:sc(p.bbox,k),lines:p.lines.map(l=>({...l,bbox:sc(l.bbox,k),baseline:sc(l.baseline,k),rowAttributes:{rowHeight:l.rowAttributes.rowHeight*k},words:l.words.map(w=>({...w,bbox:sc(w.bbox,k)}))}))}))}))}};\n    },\n    async reinitialize(l){S.langs=l;},\n    async terminate(){}\n  };\n}};\n")

# ----- Stage 6 part 3: a tilted scan (scan.png turned 2.5 degrees clockwise), as a PDF with a page of text after it
tl = Image.open(os.path.join(D, 'scan.png')).convert('L').rotate(-2.5, resample=Image.BICUBIC, fillcolor=255)
tl.save(os.path.join(D, 'tilt.png'))
c = canvas.Canvas(os.path.join(D, 'tilt.pdf'), pagesize=letter); c.drawImage(os.path.join(D, 'tilt.png'), 0, 0, W, H)
c.showPage(); c.setFont('Helvetica', 12); c.drawString(72, H - 90, 'A page with text of its own is left as it is.'); c.save()

# ----- Audit regression PDFs (writer checks: unbalanced content, GoTo actions)
import mkaudit
import mkstack; mkstack.unreadable(os.path.join(D, "unreadable.pdf")); mkstack.clips(D); mkstack.balance(D); mkstack.overlap(os.path.join(D, "overlap.pdf")); mkstack.between(os.path.join(D, "between.pdf"))
mkaudit.unbalanced(os.path.join(D, "unbalanced.pdf")); mkaudit.gotos(os.path.join(D, "gotos.pdf")); mkaudit.threads(os.path.join(D, "threads.pdf")); mkaudit.filler(os.path.join(D, "filler4.pdf")); mkaudit.splitf(os.path.join(D, "splitf.pdf")); mkaudit.acts(os.path.join(D, "acts.pdf")); mkaudit.insform(os.path.join(D, "insform.pdf")); mkaudit.plain3(os.path.join(D, "plain3.pdf")); mkaudit.eraser_fc(os.path.join(D, "erase-fc.pdf"))
import mkcrink; mkcrink.make(D)  # ink as Chrome saves it (crink.pdf, crink.json)
import mkmeasure; mkmeasure.make(D)  # the PDF's own lines as snap targets (lines.pdf, lines.json)
import mkfontmatch; mkfontmatch.make(D)  # font matching's fixtures (fm-*.pdf; v1.7.0)
import mkimgs; mkimgs.make(D)  # Download options' fixtures (dl-*.pdf, dl-exif.jpg, dl-icc.jpg; v1.8.0)
import mkflat; mkflat.make(D)  # flatten's fixture (flat.pdf, flat30.pdf; v1.8.1)
