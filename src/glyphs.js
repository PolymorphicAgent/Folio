/* ===== v1.4.1: picture glyphs =====
   Emoji and every character the fonts Folio writes with can't hold (or can't shape) are saved as the pictures they are on
   screen, as glyphs of Type3 fonts ("pools" of 254 glyphs), with a ToUnicode map so the text still searches and copies.
   This file holds the pure parts (below), then the rasterizer and the writer's parts (later in the file). The decisions
   (Q1 to Q12) are in .progress/feat-picture-glyphs.md and, once merged, in docs/notes/pdf-output.md. */

/* ===== Picture glyphs (pure, unit-tested) ===== */
/* Codes of a Type3 pool: 1-31 and 33-255 (0 is left out; 32 because word spacing applies to it), so 254 glyphs. The state is
   {pool,used}: picCodes(st,n) hands out n codes that stay together in one pool (a new pool opens when fewer than n are free)
   and returns {pool,codes}, or null when n can't fit in any pool (n over 254) */
const PIC_CODES=(()=>{const a=[];for(let c=1;c<256;c++) if(c!==32) a.push(c);return a;})();
const picState=()=>({pool:0,used:0});
function picCodes(st,n){
  if(!(n>=1)||n>PIC_CODES.length) return null;
  if(st.used+n>PIC_CODES.length){st.pool++;st.used=0;}
  const codes=PIC_CODES.slice(st.used,st.used+n);st.used+=n;
  return {pool:st.pool,codes};
}
/* UTF-16BE as hex, surrogates included ('x' is 0078, an emoji D83DDE00) */
const picU16=s=>{let r='';for(let i=0;i<s.length;i++) r+=s.charCodeAt(i).toString(16).padStart(4,'0').toUpperCase();return r;};
/* A ToUnicode CMap for a font of 1-byte codes: entries [[code,text],...] (entries with no text are left out), bfchar blocks of
   at most 100, ASCII only (flateStream turns a string into bytes by charCodeAt) */
function cmapText1(entries){
  const E=entries.filter(e=>e[1]).sort((a,b)=>a[0]-b[0]);
  let cm='/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n/CMapName /Adobe-Identity-UCS def\n/CMapType 2 def\n1 begincodespacerange\n<00> <FF>\nendcodespacerange\n';
  for(let i=0;i<E.length;i+=100){const B=E.slice(i,i+100);cm+=`${B.length} beginbfchar\n`+B.map(e=>`<${e[0].toString(16).padStart(2,'0').toUpperCase()}> <${picU16(e[1])}>`).join('\n')+'\nendbfchar\n';}
  return cm+'endcmap\nCMapName currentdict /CMap defineresource pop\nend\nend\n';
}
/* A glyph's procedure. kind 'd1': a 1-bit image mask that takes the text color (no color operators, a box that encloses the
   image); 'd0': the color image (with its SMask); 'tail': draws nothing and only advances (the second half of a split picture).
   wx is the advance and box [llx,lly,urx,ury] the image's place, both in glyph space (thousandths of an em) */
function charProcText(kind,wx,box,imgName){
  if(kind==='tail') return `${nf(wx)} 0 d0\n`;
  const [x0,y0,x1,y1]=box,Do=`q ${nf(x1-x0)} 0 0 ${nf(y1-y0)} ${nf(x0)} ${nf(y0)} cm /${imgName} Do Q\n`;
  return kind==='d1'?`${nf(wx)} 0 ${nf(Math.floor(x0))} ${nf(Math.floor(y0))} ${nf(Math.ceil(x1))} ${nf(Math.ceil(y1))} d1\n${Do}`:`${nf(wx)} 0 d0\n${Do}`;
}
/* The image mask's dictionary: sample 0 paints (the default Decode, so no /Decode entry) */
const maskDict=(w,h)=>({Type:'XObject',Subtype:'Image',Width:w,Height:h,ImageMask:true,BitsPerComponent:1});
/* alpha (w*h values) to the mask's bits: 0 where the pixel is ink (alpha at least thr), rows padded to whole bytes (the
   padding bits are 0 too, so a solid mask is all zero bytes) */
function packMask(alpha,w,h,thr=128){
  const rb=(w+7)>>3,out=new Uint8Array(rb*h);
  for(let y=0;y<h;y++) for(let x=0;x<w;x++) if(alpha[y*w+x]<thr) out[y*rb+(x>>3)]|=0x80>>(x&7);
  /* ink is 0: the loop sets the bits of the pixels without ink, then the padding bits of each row are cleared again */
  if(w&7){const m=(0xff<<(8-(w&7)))&0xff;for(let y=0;y<h;y++) out[y*rb+rb-1]&=m;}
  return out;
}
/* Does a glyph keep its own colors? black and white are the RGBA of the same glyph drawn with a black and with a white fill.
   Of the pixels with alpha at least 128 in both, those whose largest channel difference is at most 48 kept their color; the
   glyph is in color when they are more than 10% of those pixels. colorShare is that fraction */
function colorShare(black,white,cw,c0,c1){
  let n=0,k=0;
  for(let i=0;i+3<black.length;i+=4){
    if(cw){const x=(i>>2)%cw;if(x<c0||x>=c1) continue;}/* optional: only the columns c0 to c1 of an image cw wide */
    if(black[i+3]<128||white[i+3]<128) continue;
    n++;
    if(Math.max(Math.abs(black[i]-white[i]),Math.abs(black[i+1]-white[i+1]),Math.abs(black[i+2]-white[i+2]))<=48) k++;
  }
  return n?k/n:0;
}
const colorOf=(black,white,cw,c0,c1)=>colorShare(black,white,cw,c0,c1)>0.1;
/* The Type3 font's numbers. glyphs: [{code,w,box?}] (w in thousandths; a tail has no box). FontBBox is the union of the
   boxes (an all-zero box makes PDF.js work the boxes out per character); Widths run from FirstChar to LastChar with 0 for
   codes not used; Differences name each used code 'g<code>' in runs of consecutive codes */
function type3Desc(glyphs){
  const G=[...glyphs].sort((a,b)=>a.code-b.code),first=G[0].code,last=G[G.length-1].code,Widths=new Array(last-first+1).fill(0);
  let bb=null;const Differences=[];let prev=-2;
  for(const g of G){
    Widths[g.code-first]=g.w;
    if(g.box){const [a,b,c,d]=g.box;bb=bb?[Math.min(bb[0],a),Math.min(bb[1],b),Math.max(bb[2],c),Math.max(bb[3],d)]:[a,b,c,d];}
    if(g.code!==prev+1) Differences.push(g.code);
    Differences.push('g'+g.code);prev=g.code;
  }
  bb=bb?[Math.floor(bb[0]),Math.floor(bb[1]),Math.ceil(bb[2]),Math.ceil(bb[3])]:[0,0,Math.max(1,...Widths),1000];
  return {FirstChar:first,LastChar:last,Widths,FontBBox:bb,FontMatrix:[0.001,0,0,0.001,0,0],Differences};
}
/* The size (pixels per em) a unit is drawn at: 3 per point of the size it is used at, at least 256, the wanted size rounded
   up to a bucket (256, 384, 512, 768, 1024, 1536, ...) so that sizes near each other share a glyph; then lowered until the
   bitmap is within 4,000,000 pixels and 16,384 on a side. widthEm and heightEm are the unit's box in em. Null when that
   takes it under 64 */
const PIC_MAXPX=4e6,PIC_MAXSIDE=16384,PIC_MINPPEM=64;
function ppemBucket(sizePt){
  const want=Math.max(256,3*sizePt);let b=256,big=true;/* 256, 384, 512, 768, 1024, 1536, ... */
  while(b<want){b=big?b*3/2:b*4/3;big=!big;}
  return b;
}
function ppemFor(widthEm,heightEm,sizePt){
  let p=Math.min(ppemBucket(sizePt),Math.floor(PIC_MAXSIDE/Math.max(widthEm,heightEm,1e-6)),Math.floor(Math.sqrt(PIC_MAXPX/Math.max(widthEm*heightEm,1e-6))));
  while(p>=PIC_MINPPEM&&(Math.ceil(widthEm*p)*Math.ceil(heightEm*p)>PIC_MAXPX||Math.ceil(widthEm*p)>PIC_MAXSIDE||Math.ceil(heightEm*p)>PIC_MAXSIDE)) p--;
  return p>=PIC_MINPPEM?p:null;
}
/* Does a picture glyph need splitting for PDF.js? It treats a glyph whose text holds a nonspacing mark anywhere as a
   zero-width diacritic glued to the item before it. So text with a mark after a first part is written as two glyphs: the
   picture, mapped to the text up to the first mark (its advance 2/1000 em shorter), and a tail glyph with the rest. Text that
   starts with a mark stays one glyph, marked 'led' (the writer then makes sure a font change comes before it); text with no
   mark is one glyph. A first part that ends in a format character (ZWJ, ZWNJ, ...) gives that character to the tail, because
   PDF.js drops a whole text that ends with one. Returns {k:'one'|'led'|'split',t,tail?} */
function markSplit(text){
  const m=/\p{Mn}/u.exec(text);
  if(!m) return {k:'one',t:text};
  let head=text.slice(0,m.index),rest=text.slice(m.index);
  const cf=/\p{Cf}+$/u.exec(head);
  if(cf){head=head.slice(0,cf.index);rest=cf[0]+rest;}
  return head?{k:'split',t:head,tail:rest}:{k:'led',t:text};
}
/* Cuts a long unit into slices of text of at most max UTF-16 units (pdfium ignores a mapping of 64 or more). texts: the
   texts of the unit's clusters, in the order they are mapped. Cuts fall between words, whitespace going to the slice on its
   left, so no slice's text starts with whitespace (leading whitespace stays in the picture, not in the text); a word over max
   is cut between clusters; a slice of only whitespace joins a neighbour. Returns [{a,b,t}] (clusters a up to b, and the text),
   or null when one cluster alone is over max */
function slices(texts,max=63){
  const n=texts.length,len=i=>texts[i].length,isWs=t=>/^\s*$/.test(t),lead=t=>t.replace(/^\s+/,'');
  if(texts.some(t=>t.length>max)) return null;
  const out=[];let i=0;
  while(i<n){
    let j=i,sum=0;
    while(j<n&&sum+len(j)<=max){sum+=len(j);j++;}
    if(j<n){
      let c=j;
      while(c>i+1&&!(isWs(texts[c-1])&&!isWs(texts[c]))) c--;
      j=c>i+1?c:j;
    }
    out.push({a:i,b:j});i=j;
  }
  for(let k=0;k<out.length;k++){/* a slice of only whitespace joins its neighbour */
    const s=out[k];
    if(isWs(texts.slice(s.a,s.b).join(''))&&out.length>1){
      if(k>0) out[k-1].b=s.b;else out[k+1].a=s.a;
      out.splice(k,1);k--;
    }
  }
  for(const s of out){let t=lead(texts.slice(s.a,s.b).join(''));if(t.length>max) t=t.trimEnd();s.t=t;}
  return out;
}
/* Which clusters the fonts an object is written with hold: the standard fonts, and its PDF font or twin (v1.4.1, C1) */
const hasFor=(I,T)=>(I||T)?(g=>pfHas(I,g)||twHas(T,g)||stdCluster(g)!==null):(g=>stdCluster(g)!==null);
/* A line as runs to write, in order: picUnits with the object's has, then txRuns on the text units (which splits them into own, twin and std
   runs). Returns [{k:'own'|'twin'|'std'|'pic'|'gap', s, d, rtl?, w?}]; w is the width in em of an own or twin run (std, pic and gap runs are
   measured by the writer); what picUnits drops is left out. */
function planRuns(s,has,I,T){
  const out=[];
  for(const u of picUnits(s,has)){
    if(u.k==='text'){for(const r of txRuns(u.s,1,I,T,()=>0)) out.push({k:r.k,s:r.s,d:r.s,w:r.k==='std'?0:r.w});}
    else out.push({k:u.k,s:u.s,d:u.d,rtl:u.rtl});
  }
  return out;
}
/* ===== end of picture glyphs */

/* ===== The rasterizer (v1.4.1, B2 and B3) =====
   A unit (a string no font holds, or a right-to-left stretch, or a shaping run) is drawn on a canvas of its own with the object's font
   stack, twice (a black fill, then white); picBitmap turns the passes into the pieces a Type3 font holds. A piece is {w, box, kind, ...}:
   w the advance and box [llx,lly,urx,ury] the image's place, in thousandths of an em, kind 'd0' (color: RGB with an alpha) or 'd1' (a 1-bit
   mask that takes the text color), with its text for ToUnicode. A unit has one piece, except one whose text is over 63 units (cut at its spaces
   or between clusters), and a right-to-left stretch holding colour clusters (cut at them, each piece d0 or d1 on its own). A stretch kept in
   logical order is one piece (none, so "?", over 63 units) and mirrors nothing. Cluster texts are picBase'd (joiners kept); picTail strips joiners only at a glyph text's end. Everything is synchronous: the caller has awaited document.fonts.load. */
const PicR={cv:null,draws:0,fail:false,cache:new Map(),bytes:0};
const PIC_CACHE_BYTES=96e6,PIC_CACHE_N=2000;
const picForce=on=>{PicR.fail=!!on;};/* test switch: the rasterizer throws, so every picture falls back to "?" */
const picClear=()=>{PicR.cache.clear();PicR.bytes=0;};/* test switch: forget the bitmaps drawn so far */
const picStats=()=>({draws:PicR.draws,cached:PicR.cache.size,bytes:PicR.bytes});
const picSpec=(P,px)=>`${P.italic?'italic ':''}${P.bold?700:400} ${px}px ${P.css}`;
function picSetup(ctx,spec,kern){
  ctx.font=spec;ctx.direction='ltr';ctx.textAlign='left';ctx.textBaseline='alphabetic';
  try{ctx.textRendering='geometricPrecision';}catch(e){}
  try{ctx.fontKerning=kern==='none'?'none':'auto';}catch(e){}
  if('lang' in ctx){try{ctx.lang=document.documentElement.lang||'inherit';}catch(e){}}
}
/* The grapheme clusters of d in logical order with their left and right edges on screen in em ({g,x0,x1}, x null for a cluster that
   takes no room): the string is laid out by the browser in a hidden span (never display:none, which gives no rectangles) in the
   object's font, left to right, and each cluster measured with a Range. This is how the visual order of a right-to-left stretch is
   found without bidi code. */
function picClusters(d,P){
  const sp=document.createElement('span'),node=document.createTextNode(d),out=[];
  sp.style.cssText='position:absolute;left:-99999px;top:0;visibility:hidden;white-space:pre;direction:ltr;unicode-bidi:normal';
  sp.style.font=picSpec(P,100);/* the shorthand resets kerning, so it is set after it; ligatures stay as the canvas draws them (it can't turn them off) */
  sp.style.fontKerning=P.kern==='none'?'none':'auto';
  sp.append(node);document.body.append(sp);
  try{
    const base=sp.getBoundingClientRect().left,rg=document.createRange();let off=0;
    for(const g of graphemes(d)){
      rg.setStart(node,off);rg.setEnd(node,off+g.length);off+=g.length;
      const rs=[...rg.getClientRects()].filter(r=>r.width>0);
      out.push(rs.length?{g,x0:(Math.min(...rs.map(r=>r.left))-base)/100,x1:(Math.max(...rs.map(r=>r.right))-base)/100}:{g,x0:null,x1:null});
    }
  }finally{sp.remove();}
  return out;
}
/* A cluster's bidi kind: 'R' strong right-to-left, 'D' a digit (acts as R next to a neutral), 'L' strong left-to-right, 'N' neutral */
function picCls(g){
  const R=PU_RX,ch=String.fromCodePoint(g.codePointAt(0));
  if(R.an.test(ch)) return 'D';
  if((R.rtlSc.test(ch)&&/\p{L}/u.test(ch))||R.rtlPunct.test(ch)) return 'R';
  if(/\p{Nd}/u.test(ch)) return 'D';
  if(R.letter.test(ch)) return 'L';
  return 'N';
}
const picCT=g=>picBase(g);/* a cluster's text, whitespace and joiners kept (a joiner is dropped only at the end of a glyph's text) */
/* The texts of a right-to-left stretch's clusters in the order they appear on screen, left to right (Q4b): each cluster's text is
   picText'd, the characters of a BMP right-to-left cluster reversed, and a neutral cluster (a bracket) between two right-to-left
   ones mirrored when drawn left of the cluster before it; a leading bracket is decided from the next drawn cluster. A stretch of only astral
   right-to-left clusters stays in logical order and mirrors nothing (readers don't reverse surrogates).
   Returns [{g,t,x0,x1,i}] in visual order. */
function picVisual(cl){
  const K=cl.map(c=>picCls(c.g));
  const rs=K.map((k,i)=>k==='R'?i:-1).filter(i=>i>=0);
  const logical=rs.length>0&&rs.every(i=>cl[i].g.codePointAt(0)>0xFFFF);/* readers neither reverse nor mirror astral text */
  const it=cl.map((c,i)=>{
    let t=picCT(c.g);
    if(logical) return {g:c.g,t,x0:c.x0,x1:c.x1,i};
    if(K[i]==='R'&&c.g.codePointAt(0)<=0xFFFF) t=[...t].reverse().join('');
    else if(K[i]==='N'&&c.x0!=null){
      /* mirrored as drawn: the browser's bidi pass drew it left of the nearest earlier cluster that takes room (a bracket pair around
         right-to-left content, or a pair at the stretch's end); with none before it (the stretch starts at a control), right of the next one that takes room. mirrorRtl only changes bracket-like characters */
      let a=i-1;while(a>=0&&cl[a].x0==null) a--;
      if(a>=0){if(c.x1<=cl[a].x0+0.005) t=mirrorRtl(t);}
      else{
        let n=i+1;while(n<cl.length&&cl[n].x0==null) n++;
        if(n<cl.length&&c.x0>=cl[n].x1-0.005) t=mirrorRtl(t);
      }
    }
    return {g:c.g,t,x0:c.x0,x1:c.x1,i};
  });
  if(logical){it.logical=true;return it;}
  /* stable order by left edge; a cluster that takes no room keeps its place after the one before it */
  let last=-1;const key=it.map(c=>{if(c.x0!=null) last=c.x0;return last;});
  return it.map((c,i)=>({c,k:key[i],i})).sort((a,b)=>a.k-b.k||a.i-b.i).map(o=>o.c);
}
/* What a unit is made of: [{t,b0,b1,a,b}], one per piece, t the piece's text, b0 and b1 its edges in em (null for a unit drawn whole).
   Null when the text is too long for a unit that can't be sliced. */
function picPlan(P,total){
  if(!P.rtl){
    const t=picText(P.d);
    if(t.length<=63) return [{t,b0:0,b1:total}];
    /* a shaping run over 63 units: cut between clusters, which are already in screen order */
    const cl=picClusters(P.d,P);
    return picCut(cl.map(c=>({x0:c.x0})),cl.map(c=>picCT(c.g)),0,total);
  }
  const vis=picVisual(picClusters(P.d,P));
  if(vis.logical){/* astral right-to-left text stays in logical order: x-based cuts would be wrong, so one piece or none */
    const one=picTail(vis.map(c=>c.t).join('').replace(/^\s+/,''));
    return one.length<=63?[{t:one,b0:0,b1:total}]:null;
  }
  const segs=picSegs(vis);
  if(segs.length<2) return picCut(vis,vis.map(c=>c.t),0,total);
  /* cut at the edges of the colour clusters (RV6): each segment is drawn, classified and sliced on its own; a segment starts where
     its first cluster that takes room starts, clamped to be in order */
  const S=segs.map((sg,k)=>{
    if(!k) return 0;
    const xs=sg.map(c=>c.x0).filter(x=>x!=null);
    return xs.length?Math.min(...xs):null;
  });
  let prev=0;
  for(let k=0;k<S.length;k++){if(S[k]==null||S[k]<prev) S[k]=prev;if(S[k]>total) S[k]=total;prev=S[k];}
  const out=[];
  for(let k=0;k<segs.length;k++){
    const r=picCut(segs[k],segs[k].map(c=>c.t),S[k],k+1<segs.length?S[k+1]:total);
    if(!r) return null;
    out.push(...r);
  }
  return out;
}
/* Does a cluster draw in color: an emoji, a flag, a keycap, or another astral pictograph */
const picIsColor=g=>/\p{Emoji_Presentation}|\p{Regional_Indicator}|\uFE0F|\u20E3/u.test(g)||(g.codePointAt(0)>0xFFFF&&/\p{Extended_Pictographic}/u.test(g));
/* The clusters of a right-to-left stretch (screen order) in runs that are all color or all plain. Whitespace and clusters that take no
   room join the run before them, so a run always holds something to draw */
function picSegs(vis){
  const out=[];let cur=null,col=false;
  for(const c of vis){
    const free=c.x0==null||!c.g.trim();
    if(!cur){cur=[c];col=!free&&picIsColor(c.g);out.push(cur);continue;}
    if(!free&&picIsColor(c.g)!==col){
      if(out.length===1&&cur.every(d=>d.x0==null||!d.g.trim())){col=!col;cur.push(c);continue;}/* nothing but blanks so far: they join this run */
      col=!col;cur=[c];out.push(cur);continue;
    }
    cur.push(c);
  }
  return out;
}
/* The pieces of a unit from its clusters in screen order (items with x0) and their texts: one piece when the text is 63 units or
   fewer, else slices whose edges are the first x0 of each slice's clusters, clamped to be in order and inside the unit. */
function picCut(vis,texts,b0,b1){
  const one=picTail(texts.join('').replace(/^\s+/,''));
  if(one.length<=63) return [{t:one,b0,b1}];
  const sl=slices(texts,63);
  if(!sl) return null;
  const E=sl.map((s,k)=>{
    if(!k) return 0;
    const xs=vis.slice(s.a,s.b).map(c=>c.x0).filter(x=>x!=null);
    return xs.length?Math.min(...xs):null;
  });
  E[0]=b0;
  let prev=b0;
  for(let k=0;k<E.length;k++){if(E[k]==null||E[k]<prev) E[k]=prev;if(E[k]>b1) E[k]=b1;prev=E[k];}
  return sl.map((s,k)=>({t:picTail(s.t),b0:E[k],b1:k+1<sl.length?E[k+1]:b1}));
}
/* Draws a unit and cuts it into pieces. P: {d,rtl,css,bold,italic,kern,size}. Returns {pieces,bytes} or throws. */
function picDraw(P){
  const cv=PicR.cv||(PicR.cv=document.createElement('canvas'));
  cv.width=cv.height=1;
  const ctx=cv.getContext('2d',{alpha:true,willReadFrequently:true});
  picSetup(ctx,picSpec(P,256),P.kern);
  const m=ctx.measureText(P.d),pad=0.08,total0=m.width/256;
  const Lm=Math.max(m.actualBoundingBoxLeft||0,0)/256+pad,Rm=Math.max(m.width,m.actualBoundingBoxRight||0)/256+pad;
  const Am=Math.max(m.actualBoundingBoxAscent||0,m.fontBoundingBoxAscent||0,0)/256+pad,Dm=Math.max(m.actualBoundingBoxDescent||0,m.fontBoundingBoxDescent||0,0)/256+pad;
  const plan=picPlan(P,total0);
  if(!plan) throw new Error('unit too long');
  let ppem=ppemFor(Lm+Rm,Am+Dm,P.size||12);
  if(!ppem) throw new Error('unit too big');
  let ox,oy,cw,ch;
  for(;;){
    ox=Math.ceil(Lm*ppem);oy=Math.ceil(Am*ppem);cw=ox+Math.ceil(Rm*ppem);ch=oy+Math.ceil(Dm*ppem);
    if(cw*ch<=PIC_MAXPX&&cw<=PIC_MAXSIDE&&ch<=PIC_MAXSIDE) break;
    ppem=Math.floor(ppem*0.98);if(ppem<PIC_MINPPEM) throw new Error('unit too big');
  }
  cv.width=cw;cv.height=ch;
  picSetup(ctx,picSpec(P,ppem),P.kern);
  const total=ctx.measureText(P.d).width/ppem;
  ctx.fillStyle='#000';ctx.fillText(P.d,ox,oy);
  const blk=ctx.getImageData(0,0,cw,ch).data;
  ctx.clearRect(0,0,cw,ch);ctx.fillStyle='#fff';ctx.fillText(P.d,ox,oy);
  const wht=ctx.getImageData(0,0,cw,ch).data;
  PicR.draws++;
  cv.width=cv.height=1;/* the canvas is let go */
  const pieces=[];let bytes=0;
  const edge=k=>k<=0?0:k>=plan.length?cw:Math.round(ox+Math.min(plan[k].b0,total)*ppem);
  for(let k=0;k<plan.length;k++){
    const pl=plan[k],c0=edge(k),c1=k+1<plan.length?edge(k+1):cw;
    const color=colorOf(blk,wht,cw,c0,c1),thr=color?1:128;/* per piece: letters take the text color, an emoji keeps its own */
    let x0=cw,x1=-1,y0=ch,y1=-1;
    for(let y=0;y<ch;y++){
      const row=y*cw*4;
      for(let x=c0;x<c1;x++) if(blk[row+x*4+3]>=thr){if(x<x0) x0=x;if(x>x1) x1=x;if(y<y0) y0=y;if(y>y1) y1=y;}
    }
    if(x1<0) throw new Error('blank');
    const w=x1-x0+1,h=y1-y0+1,org=ox+(k?pl.b0:0)*ppem,alpha=new Uint8Array(w*h);
    let rgb=null,mask=null;
    if(color) rgb=new Uint8Array(w*h*3);
    for(let y=0;y<h;y++) for(let x=0;x<w;x++){
      const s=((y0+y)*cw+x0+x)*4,i=y*w+x;
      alpha[i]=blk[s+3];
      if(rgb){rgb[i*3]=blk[s];rgb[i*3+1]=blk[s+1];rgb[i*3+2]=blk[s+2];}
    }
    if(!color) mask=packMask(alpha,w,h,128);
    const r2=v=>Math.round(v*100)/100,th=v=>r2(v*1000/ppem);
    const wv=r2(((k+1<plan.length?plan[k+1].b0:total)-(k?pl.b0:0))*1000);
    pieces.push({t:pl.t,w:wv,box:[th(x0-org),th(oy-(y1+1)),th(x1+1-org),th(oy-y0)],kind:color?'d0':'d1',iw:w,ih:h,rgb,alpha:color?alpha:null,mask});
    bytes+=(rgb?rgb.length+alpha.length:mask.length);
  }
  return {pieces,bytes,ppem};
}
/* The bitmap record of a unit, from the cache or drawn (null when it can't be: the caller writes "?" and counts it). The cache keeps
   what Print, Page images and a second download would draw again, bounded by count and bytes. */
function picBitmap(P){
  const key=[P.italic?1:0,P.bold?1:0,P.kern==='none'?0:1,ppemBucket(P.size||12),P.rtl?1:0,P.css,P.d].join('\u0001'),C=PicR.cache;
  let rec=C.get(key);
  if(rec){C.delete(key);C.set(key,rec);return rec;}
  try{
    if(PicR.fail) throw new Error('forced');
    rec=picDraw(P);
  }catch(e){return null;}
  C.set(key,rec);PicR.bytes+=rec.bytes;
  for(const [k,v] of C){if(C.size<=PIC_CACHE_N&&PicR.bytes<=PIC_CACHE_BYTES||C.size<=1) break;C.delete(k);PicR.bytes-=v.bytes;}
  return rec;
}
/* ===== Picture glyph pools in a file (v1.4.1, B4 and B5) =====
   A writer keeps its pools in this.picPools: {ref (reserved when the pool opens), glyphs:[{code,w,box,text,proc,img}]}; the Type3
   dictionaries are assembled by picsDone, at the end of the build (twinsDone calls it). */
const r2p=v=>Math.round(v*100)/100;
PdfWriter.prototype.picGlyph=function(key,P){
  const ctx=this.doc.context,k=[key||'',P.italic?1:0,P.bold?1:0,P.kern==='none'?0:1,ppemBucket(P.size||12),P.rtl?1:0,P.css,P.d].join('\u0001'),M=this.pics||(this.pics=new Map());
  let G=M.get(k);
  if(G) return G;
  const rec=picBitmap(P);
  if(!rec){this.notes.chars++;return null;}
  const gl=[];
  for(const pc of rec.pieces){/* the mark split (Q4c): a picture whose text holds a nonspacing mark is a head glyph and a 2/1000 em tail */
    const sp=markSplit(pc.t);
    if(sp.k==='split'&&pc.w>2) gl.push({pc,w:r2p(pc.w-2),text:sp.t,led:false},{pc:null,w:2,text:sp.tail,tail:true});
    else gl.push({pc,w:pc.w,text:pc.t,led:sp.k==='led'});
  }
  const out=[],al=picCodes(this.picSt||(this.picSt=picState()),gl.length);
  if(!al){this.notes.chars++;return null;}
  const pools=this.picPools||(this.picPools=[]);
  while(pools.length<=al.pool) pools.push({ref:ctx.nextRef(),glyphs:[]});
  const pool=pools[al.pool];
  gl.forEach((g,j)=>{
    const c=al.codes[j];
    let img=null,proc;
    if(g.tail) proc=charProcText('tail',2);
    else{
      const pc=g.pc,nm='Im'+c;
      if(pc.kind==='d0'){
        const sm=ctx.register(ctx.flateStream(pc.alpha,{Type:'XObject',Subtype:'Image',Width:pc.iw,Height:pc.ih,ColorSpace:'DeviceGray',BitsPerComponent:8}));
        img=ctx.register(ctx.flateStream(pc.rgb,{Type:'XObject',Subtype:'Image',Width:pc.iw,Height:pc.ih,ColorSpace:'DeviceRGB',BitsPerComponent:8,SMask:sm}));
      }else img=ctx.register(ctx.flateStream(pc.mask,maskDict(pc.iw,pc.ih)));
      proc=charProcText(pc.kind,g.w,pc.box,nm);
    }
    pool.glyphs.push({code:c,w:g.w,box:g.tail?undefined:g.pc.box,text:g.text,proc:ctx.register(ctx.flateStream(proc)),img});
    out.push({ref:pool.ref,pool:al.pool,code:c,w:g.w/1000,markLed:!!g.led,tail:!!g.tail});
  });
  M.set(k,out);
  return out;
};
/* Assembles the Type3 fonts of the pools (synchronous, and it never throws: a pool that can't be assembled gets a minimal valid font, so no
   reserved reference is left empty) */
PdfWriter.prototype.picsDone=function(){
  const ctx=this.doc.context;
  (this.picPools||[]).forEach((P,i)=>{
    let dict;
    try{
      const D=type3Desc(P.glyphs.map(g=>({code:g.code,w:g.w,box:g.box}))),CP={},XO={};
      for(const g of P.glyphs){CP['g'+g.code]=g.proc;if(g.img) XO['Im'+g.code]=g.img;}
      dict=ctx.obj({Type:'Font',Subtype:'Type3',Name:'FolioPics'+(i+1),FontBBox:D.FontBBox,FontMatrix:D.FontMatrix,CharProcs:CP,Encoding:{Type:'Encoding',Differences:D.Differences},
        FirstChar:D.FirstChar,LastChar:D.LastChar,Widths:D.Widths,Resources:{XObject:XO},ToUnicode:ctx.register(ctx.flateStream(cmapText1(P.glyphs.map(g=>[g.code,g.text]))))});
    }catch(e){
      console.warn('Folio: a picture font could not be assembled',e);
      dict=ctx.obj({Type:'Font',Subtype:'Type3',Name:'FolioPics'+(i+1),FontBBox:[0,0,1000,1000],FontMatrix:[0.001,0,0,0.001,0,0],CharProcs:{},Encoding:{Type:'Encoding',Differences:[]},FirstChar:0,LastChar:0,Widths:[0],Resources:{}});
    }
    ctx.assign(P.ref,dict);
  });
};
{const tw0=PdfWriter.prototype.twinsDone;PdfWriter.prototype.twinsDone=function(){tw0?.call(this);this.picsDone();};}

/* ===== Mixed lines (v1.4.1, C1): widths and runs for the writers ===== */
/* Loads the fonts the pictures of strings are drawn in (the canvas draws only what is loaded). style: an object-like {font,bold,italic,pf,tw} */
async function preload(strings,style,I,T){
  const has=hasFor(I,T),spec=Measure.specAt(style,100),seen=new Set(),jobs=[];
  for(const s of strings) for(const u of picUnits(s,has)){
    if(u.k==='text') continue;
    const k=u.d;
    if(seen.has(k)) continue;
    seen.add(k);
    try{jobs.push(document.fonts.load(spec,u.d).catch(()=>0));}catch(e){}
  }
  await Promise.all(jobs);
}
/* The width of a line at size 1, synchronous (the fonts are loaded by preload): std runs by wStd(text), own and twin runs by their fonts,
   pictures and gaps as the screen measures them */
function mixedWidth(s,style,wStd){
  const I=PdfFonts.use(style),T=PdfFonts.twinOf(style);
  let w=0;
  for(const r of planRuns(s,hasFor(I,T),I,T)){
    if(r.k==='std') w+=wStd(stdText(r.s).text);
    else if(r.k==='own'||r.k==='twin') w+=r.w;
    else w+=Measure.raw(r.d,{...style,size:1});
  }
  return w;
}
/* A line as runs with widths in points at c.size, the pictures made in the writer c.w: c={w (PdfWriter), o (style), f (the standard font),
   size, kern, I, T (override the object's fonts), css}. Returns {runs:[{k,s,d,w,gl?}],w}. A picture that can't be made becomes a std run
   "?" (picGlyph has counted it). PageOps-free. */
async function mixedRuns(s,c){
  const o=c.o,I=c.I!==undefined?c.I:PdfFonts.use(o),T=c.T!==undefined?c.T:PdfFonts.twinOf(o),sz=c.size,css=c.css||fontOf(o).css;
  await preload([s],o,I,T);
  const runs=planRuns(s,hasFor(I,T),I,T);
  let tot=0;
  for(const r of runs){
    if(r.k==='own'||r.k==='twin') r.w*=sz;
    else if(r.k==='gap') r.w=Measure.raw(r.d,{...o,size:sz});
    else if(r.k==='pic'){
      const gl=c.w.picGlyph('',{d:r.d,rtl:r.rtl,css,bold:!!o.bold,italic:!!o.italic,kern:c.kern,size:sz});
      if(gl){r.gl=gl;r.w=gl.reduce((a,g)=>a+g.w,0)*sz;}
      else{r.k='std';r.s='?';r.w=c.f.widthOfTextAtSize('?',sz);}
    }
    if(r.k==='std') r.w=c.f.widthOfTextAtSize(stdText(r.s).text,sz);
    tot+=r.w;
  }
  return {runs,w:tot};
}
/* The run writer (v1.4.1, C1): a line's runs, each with its own Tm at its place (tm(dx) gives the operator text for an offset of dx points along the
   line, with its trailing space) and a Tf only when the font changes. c: runShow's {f,fs,I,pr,T,st}. A run that writes nothing writes no Tm. */
PageOps.prototype.runLine=function(runs,c,tm){
  let s='',dx=0;
  for(const r of runs){
    const t=this.runShow(r,c);
    if(t) s+=tm(dx)+t;
    dx+=r.w;
  }
  return s;
};

/* ===== The transparency group (v1.4.1, C6) =====
   pdfium draws a Type3 color glyph (d0) opaque whatever the fill opacity, and doubts it for masks. An object with a picture under opacity or a blend is
   so drawn as a Form XObject with a transparency group, whose Do carries the graphics state: q /GA gs cm /Fm Do Q. The form is in the object's own
   coordinates (the cm stays outside, so a turned object stays turned) and has its own Resources. */
const PicG={off:false};
const picGroupOff=on=>{PicG.off=!!on;};/* test switch: pictures are drawn without the group, for the negative control */
PageOps.prototype.picGroupWanted=function(o){
  if(PicG.off||!(o.opacity<1||this._bm)) return false;
  const I=PdfFonts.use(o),T=PdfFonts.twinOf(o),has=hasFor(I,T);
  return layoutText(o).lines.some(l=>picUnits(l.replace(/\s+$/,''),has).some(u=>u.k==='pic'));
};
/* Runs build(grp) as a transparency group when want is true: the group's own fonts and gs names, the result drawn by picGroup. build(true) returns the
   object's operators (in its own coordinates, without the cm); build(false) appends to this.s as the object always did. o: {w,h,size,opacity}. */
PageOps.prototype.picWrap=async function(o,v,want,build){
  if(!want) return build(false);
  const R0=this.R,n0=this.names,FR=new FormRes(),mb0=this.mb;
  this.R=FR;this.names=new Map();this.mb=null;
  let inner,mb;
  try{inner=await build(true);}finally{this.R=R0;this.names=n0;mb=this.mb;this.mb=mathBoxUnion(mb0,mb);}
  this.s+=this.picGroup(mb?{...o,mb}:o,v,inner,FR.d);
};
PageOps.prototype.picGroup=function(o,v,inner,res){
  const ctx=this.w.doc.context,m=Math.max(4,o.size||12),
    bb=o.mb?[Math.min(-m,o.mb[0]-1),Math.min(-m,o.mb[1]-1),Math.max(o.w+m,o.mb[2]+1),Math.max(o.h+m,o.mb[3]+1)]:[-m,-m,o.w+m,o.h+m],/* widened to the formulas drawn (math.js) */
    ref=ctx.register(ctx.flateStream(inner,{Type:'XObject',Subtype:'Form',BBox:bb,Group:{S:'Transparency',I:true},Resources:res}));
  return 'q\n'+this.alpha(o.opacity)+cmOp(boxCM(o,v))+this.xo(ref)+' Do\nQ\n';
};
