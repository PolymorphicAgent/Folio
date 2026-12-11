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
function colorShare(black,white){
  let n=0,k=0;
  for(let i=0;i+3<black.length;i+=4){
    if(black[i+3]<128||white[i+3]<128) continue;
    n++;
    if(Math.max(Math.abs(black[i]-white[i]),Math.abs(black[i+1]-white[i+1]),Math.abs(black[i+2]-white[i+2]))<=48) k++;
  }
  return n?k/n:0;
}
const colorOf=(black,white)=>colorShare(black,white)>0.1;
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
/* ===== end of picture glyphs */
