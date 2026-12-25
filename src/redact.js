
/* ===== Stage 3 part 2: Find and Redact ===== */
Object.assign(ICONS,{
  find:'<circle cx="10.5" cy="10.5" r="6"/><path d="M15 15l5 5"/>',
  up:'<path d="M6.5 14.5 12 9l5.5 5.5"/>',
  down:'<path d="M6.5 9.5 12 15l5.5-5.5"/>',
  redText:'<path d="M4 7.5h16M4 12h10"/><rect x="3.5" y="15" width="17" height="4.5" rx="1" fill="currentColor"/>',
  redArea:'<rect x="4" y="5" width="16" height="14" rx="1.5" stroke-dasharray="3 2.4"/><rect x="7.5" y="9" width="9" height="6" rx=".5" fill="currentColor"/>',
  redApply:'<rect x="3.5" y="6" width="11" height="5" rx="1" fill="currentColor"/><path d="M3.5 15h8M13.5 17l2.5 2.5 5-5.5"/>',
  clean:'<path d="M5 20.5h14M7 20.5l1.5-8h7l1.5 8M10 12.5V5a2 2 0 0 1 4 0v7.5"/>'
});

/* ===== Find and redaction geometry (pure; unit-tested) ===== */
const LIGS={'\uFB00':'ff','\uFB01':'fi','\uFB02':'fl','\uFB03':'ffi','\uFB04':'ffl','\uFB05':'st','\uFB06':'st'};
/* Lowercase that keeps every character at its index */
const foldCase=s=>{let o='';for(const ch of s){const l=ch.toLowerCase();o+=l.length===ch.length?l:ch;}return o;};
/* A page's searchable text: runs in content order, one space between lines and wide gaps, ligatures spelled out.
   map[i] is [run index, character index] for character i (null for spaces added between runs).
   cov (optional): Map(run index -> covered [c0, c1] ranges), characters Edit text hides: left out. A hole is a word break, unless an edit fills it.
   splices (optional): Map('run:char' -> {id, text}), an edit's text put in where its cover's characters began (two edits in one hole are two words; the result's spliced is the ids actually put in); its characters map to {o:id, c}.
   gap is the set of character indices that start after a hole: a match never runs on across one. */
function pageText(items,cov,splices){
  let s='',prev=null,hole=false,filled=false,pend=false;
  const map=[],gap=new Set(),spliced=new Set(),add=(ch,at)=>{
    if(ch===' '&&(!s.length||s[s.length-1]===' ')) return;
    s+=ch;map.push(at);
    if(pend&&at){gap.add(map.length-1);pend=false;}
  };
  const emit=(str,at)=>{for(let c=0;c<str.length;c++){const ch=str[c],e=LIGS[ch]||(/\s/.test(ch)?' ':ch);for(const x of e) add(x,at(c));}};
  items.forEach((it,k)=>{
    if(!it.str) return;
    if(prev){
      const same=Math.abs(prev.ang-it.ang)<1&&Math.abs(prev.uy-it.uy)<0.35*Math.min(prev.size,it.size);
      if(!same||it.ux-(prev.ux+prev.w)>0.18*it.size) add(' ',null);
    }
    const R=cov?.get(k);
    let ri=0;
    for(let c=0;c<it.str.length;c++){
      while(R&&ri<R.length&&R[ri][1]<=c) ri++;
      if(R&&ri<R.length&&c>=R[ri][0]){
        if(!hole){hole=true;filled=false;}
        const sp=splices?.get(k+':'+c);
        if(sp){if(filled) add(' ',null);emit(sp.text,j=>({o:sp.id,c:j}));filled=true;spliced.add(sp.id);}
        continue;
      }
      if(hole){hole=false;if(!filled) add(' ',null);pend=true;}
      const ch=it.str[c],e=LIGS[ch]||(/\s/.test(ch)?' ':ch);
      for(const x of e) add(x,[k,c]);
    }
    prev=it;
  });
  return {s,map,gap,spliced};
}
const WORDCH=/[\p{L}\p{N}_]/u;
/* Non-overlapping matches as [start, end) in the page text */
function findIn(T,q,opt={}){
  const Q=(opt.case?q:foldCase(q)).replace(/\s+/g,' ').trim();
  if(!Q) return [];
  const S=opt.case?T.s:(T.low??=foldCase(T.s)),out=[];
  for(let i=S.indexOf(Q);i>=0;i=S.indexOf(Q,i+1)){
    const e=i+Q.length;
    if(opt.word&&((i>0&&WORDCH.test(S[i-1]))||(e<S.length&&WORDCH.test(S[e])))) continue;
    out.push([i,e]);i=e-1;
  }
  return out;
}
/* A match back to text pieces, ready for quadsOf ({k, c0, c1}, a run of the PDF's) or textQuads ({o, c0, c1}, an edit's own text).
   A piece ends where the next character isn't in its run or comes after a hole. */
function rangeSegs(T,a,b){
  const segs=[];
  for(let i=a;i<b;i++){
    const m=T.map[i];
    if(!m) continue;
    const arr=Array.isArray(m),c=arr?m[1]:m.c,L=segs[segs.length-1];
    if(L&&(arr?L.k===m[0]:L.o===m.o)&&!T.gap?.has(i)){L.c0=Math.min(L.c0,c);L.c1=Math.max(L.c1,c+1);}
    else segs.push(arr?{k:m[0],c0:c,c1:c+1}:{o:m.o,c0:c,c1:c+1});
  }
  return segs;
}
/* the given [a, b) ranges of a text, merged and widened to whole grapheme clusters, sorted */
function cutSpans(text,ranges){
  const B=new Set(graphemeBounds(text)),n=text.length;
  const R=ranges.map(([a,b])=>{a=Math.max(0,Math.min(n,a));b=Math.max(0,Math.min(n,b));while(a>0&&!B.has(a)) a--;while(b<n&&!B.has(b)) b++;return [a,b];})
    .filter(r=>r[1]>r[0]).sort((x,y)=>x[0]-y[0]||x[1]-y[1]),M=[];
  for(const r of R){const L=M[M.length-1];if(L&&r[0]<=L[1]) L[1]=Math.max(L[1],r[1]);else M.push([...r]);}
  return M;
}
/* text without the given [a, b) ranges (merged, widened to whole grapheme clusters), cut from the highest down */
function cutRanges(text,ranges){
  const M=cutSpans(text,ranges);
  let out=text;
  for(let i=M.length-1;i>=0;i--) out=out.slice(0,M[i][0])+out.slice(M[i][1]);
  return out;
}
/* A point of a box given in box-relative 0–1 units (rotation included) */
function boxPt(o,u,v){const [dx,dy]=rotVec((u-0.5)*o.w,(v-0.5)*o.h,o.rot||0);return [o.x+o.w/2+dx,o.y+o.h/2+dy];}
const FULLQ=[[0,0,1,0,0,1,1,1]];
/* Redaction marks keep their quads relative to the box (0–1), so moving or resizing the mark carries them along */
const redQuads=o=>(o.q||FULLQ).map(q=>[...boxPt(o,q[0],q[1]),...boxPt(o,q[2],q[3]),...boxPt(o,q[4],q[5]),...boxPt(o,q[6],q[7])]);
/* lines (optional, from quadsOf): each quad's line, so the mark knows which text it was made from; ln[i] = [angle, size, rx, ry], a point on the baseline in the box's 0 to 1 units.
   fq, fl (optional, a Find mark placed from the drawn glyphs): Find's own estimate of the hit, its quads and their lines, kept as q and ln are (relative to
   the box made from quads, so they may lie outside 0 to 1); Find compares with these after Apply (redFindQ) */
function redFromQuads(quads,lines,fq,fl){
  const B=markupBox(quads),r4=v=>Math.round(v*1e4)/1e4;
  const o={x:B.x,y:B.y,w:B.w,h:B.h,rot:0,q:B.q.map(q=>q.map((v,i)=>r4(i%2?v/B.h:v/B.w)))};
  const rel=l=>[r4(l.ang),r4(l.size),r4((l.bx-B.x)/B.w),r4((l.by-B.y)/B.h)];
  if(lines?.length===quads.length) o.ln=lines.map(rel);
  if(fq?.length){
    o.fq=fq.map(q=>q.map((v,i)=>r4(i%2?(v-B.y)/B.h:(v-B.x)/B.w)));
    if(fl?.length===fq.length) o.fl=fl.map(rel);
  }
  if(o.ln||o.fq) o.lb=[B.x,B.y,B.w,B.h].map(r4);
  return o;
}
/* Whether a mark's box is no longer the one its lines and estimate belong to, lb = [x, y, w, h]: resized, moved or turned */
const redMoved=o=>!!o.lb&&(['x','y','w','h'].some((k,i)=>!(Math.abs(o[k]-o.lb[i])<=0.01))||Math.abs(o.rot||0)>0.01);
/* A stored line [angle, size, rx, ry] in page space, turned with the mark's box */
const redLineAt=(o,l)=>{const [x,y]=boxPt(o,l[2],l[3]);return [l[0]+(o.rot||0),l[1],x,y];};
/* A mark's lines in page space, one per quad (null for a mark without them, or one whose box is no longer the one they were made for, so it is judged by geometry alone) */
const redLines=o=>o.ln?.length===(o.q||FULLQ).length&&!redMoved(o)?o.ln.map(l=>redLineAt(o,l)):(o.q||FULLQ).map(()=>null);
/* What a black box gives Find to compare a hit with: [{q, ln (in page space, or null)}]. A mark placed from the glyphs has Find's own estimate (fq, fl),
   which is used while the box is the one it was made for, so estimate meets estimate; otherwise the box's quads and lines, marked own when the box has no
   anchor (an): a Mark text drag, whose box lies where the pointer went, over the real glyphs, not over Find's estimate of them (redHides). A mark kept
   from v1.8.1 or earlier, or pasted on another page, has no line and is judged by its shape. */
function redFindQ(o){
  if(o.fq&&o.lb&&!redMoved(o)){
    const L=o.fl?.length===o.fq.length?o.fl:null;
    return redQuads({...o,q:o.fq}).map((q,i)=>({q,ln:L?redLineAt(o,L[i]):null}));
  }
  const L=redLines(o);
  return redQuads(o).map((q,i)=>({q,ln:L[i],...(o.an?{}:{own:true})}));
}
/* a line's quad drawn in a little from its ends: a mark's own rounding (it is padded by 0.0001 of its size) mustn't count as touching the next character */
function redInQ(q){const L=Math.hypot(q[2]-q[0],q[3]-q[1])||1,e=Math.min(0.25,0.5/L);return [q[0]+(q[2]-q[0])*e,q[1]+(q[3]-q[1])*e,q[2]-(q[2]-q[0])*e,q[3]-(q[3]-q[1])*e,q[4]+(q[6]-q[4])*e,q[5]+(q[7]-q[5])*e,q[6]-(q[6]-q[4])*e,q[7]-(q[7]-q[5])*e];}
/* The middle of the writer's glyph band (0.85 of the size above the baseline, 0.25 below) along a whole text item, [x0, y0, x1, y1] */
const redSpan=it=>{const v=it.uy-0.3*it.size;return [...rotVec(it.ux,v,it.ang),...rotVec(it.ux+it.w,v,it.ang)];};
/* A hit's quad with the writer's glyph band for its height (l: its line), in place of the estimate's ascent and descent */
function redBandQ(q,l){
  const [ux,uy]=rotVec(0,-1,l.ang),dx=q[2]-q[0],dy=q[3]-q[1],P=h=>[l.bx+ux*h*l.size,l.by+uy*h*l.size],T=P(0.85),B=P(-0.25);
  return [T[0],T[1],T[0]+dx,T[1]+dy,B[0],B[1],B[0]+dx,B[1]+dy];
}
/* Whether Find leaves out a hit (its estimated quads and their lines, from quadsOf) as under a black box: M is what the page's black boxes give (redFindQ).
   A quad of M with a line hides a hit quad that has that line (redOnLine) and overlaps it drawn in at its ends (redInQ: the kept quads are rounded, and
   text that only touches them is still found; text on the line above or below a box, whose tall quads overlap it, is found too). One without a line (a mark
   drawn as an area: Mark area, or a drag that starts off text; one on a text object's part; one moved, resized or turned before Apply; or one kept from
   v1.8.1 or earlier, or pasted on another page) takes a hit as the
   writer takes a glyph (redGlyphHit: its middle, or a third of it both along and across), measured with the writer's band (redBandQ). The estimate drifts
   along right-to-left runs, so for a hit in such text pageHits passes spans (redSpan, one per item of the hit): a box without a line, or a drag's box with one
   (own: the writer took the words standing under it, not under the estimate), hides it only when it holds every one of them from end to end; the drag's
   box is then not tried by its line. Find's own marks (fq or an) are judged by their lines as before. A listed word that is gone is harmless; a missed
   word that stays in the file is not. */
function redHides(M,quads,lines,spans){
  const at=(m,x,y)=>redGlyphMid([x,y,x,y,x,y,x,y],m);
  if(spans&&M.some(m=>(!m.ln||m.own)&&spans.every(([x0,y0,x1,y1])=>at(m.q,x0,y0)&&at(m.q,x1,y1)))) return true;
  return quads.some((q,i)=>{
    const l=lines?.[i],r=l?l.ang*Math.PI/180:0;
    return M.some(m=>m.ln?!(spans&&m.own)&&quadsHit(q,redInQ(m.q))&&!!l&&redOnLine(m.ln,l.bx,l.by,Math.cos(r),Math.sin(r)):!spans&&redGlyphHit(l?redBandQ(q,l):q,m.q));
  });
}
const objQuad=o=>[...boxPt(o,0,0),...boxPt(o,1,0),...boxPt(o,0,1),...boxPt(o,1,1)];
/* Do two convex quads overlap (separating axis test; just touching doesn't count)? */
function quadsHit(A,B){
  const P=q=>[[q[0],q[1]],[q[2],q[3]],[q[6],q[7]],[q[4],q[5]]],a=P(A),b=P(B);
  for(const poly of [a,b]) for(let i=0;i<4;i++){
    const [x1,y1]=poly[i],[x2,y2]=poly[(i+1)%4],nx=y1-y2,ny=x2-x1;
    if(!nx&&!ny) continue;
    let a0=Infinity,a1=-Infinity,b0=Infinity,b1=-Infinity;
    for(const [x,y] of a){const d=x*nx+y*ny;a0=Math.min(a0,d);a1=Math.max(a1,d);}
    for(const [x,y] of b){const d=x*nx+y*ny;b0=Math.min(b0,d);b1=Math.max(b1,d);}
    if(a1<=b0+1e-9||b1<=a0+1e-9) return false;
  }
  return true;
}
/* A convex polygon [[x, y], ...] cut to a box (Sutherland-Hodgman) */
function polyClip(P,x0,y0,x1,y1){
  const edges=[[p=>p[0]-x0,(a,b,da,db)=>[x0,a[1]+(b[1]-a[1])*da/(da-db)]],[p=>x1-p[0],(a,b,da,db)=>[x1,a[1]+(b[1]-a[1])*da/(da-db)]],[p=>p[1]-y0,(a,b,da,db)=>[a[0]+(b[0]-a[0])*da/(da-db),y0]],[p=>y1-p[1],(a,b,da,db)=>[a[0]+(b[0]-a[0])*da/(da-db),y1]]];
  for(const [d,cut] of edges){
    const out=[];
    for(let i=0;i<P.length;i++){
      const a=P[i],b=P[(i+1)%P.length],da=d(a),db=d(b);
      if(da>=0) out.push(a);
      if((da>=0)!==(db>=0)) out.push(cut(a,b,da,db));
    }
    P=out;
    if(!P.length) break;
  }
  return P;
}
const quadPoly=q=>[[q[0],q[1]],[q[2],q[3]],[q[6],q[7]],[q[4],q[5]]];
/* Whether a mark's quad M covers the middle of the glyph box G (a quad; a point when it has no width or height, taken with 0.01 around it). The writer's test
   for a glyph off the line its mark was made from (a word stepped up or down that the box visibly covers most of), when Find didn't place the mark (a
   Mark text drag: a mark with a line and without fq or an; a mark kept from v1.8.1 or earlier, or pasted on another page, has no line and is judged by
   its shape): the box's middle is 0.3 em above the baseline, so a mark as tall as a line reaches it on the next line only under a leading of about 0.5 em. That holds for a
   box level with the glyph's own baseline: a drag's box stays level with a sloping run's start, so it can sit nearer the line above or below, and then
   takes what it visibly covers there (it shows on screen). A Find mark's box can stand 0.35 em off its word on a sloping line, so it gets no middle test */
function redGlyphMid(G,M){
  const cx=(G[0]+G[2]+G[4]+G[6])/4,cy=(G[1]+G[3]+G[5]+G[7])/4;
  if(Math.abs((G[2]-G[0])*(G[5]-G[1])-(G[3]-G[1])*(G[4]-G[0]))<1e-9) return quadsHit(M,[cx-0.01,cy-0.01,cx+0.01,cy-0.01,cx-0.01,cy+0.01,cx+0.01,cy+0.01]);
  const P=quadPoly(M);
  let pos=0,neg=0;/* a convex polygon of either winding */
  for(let i=0;i<4;i++){
    const a=P[i],b=P[(i+1)%4],c=(b[0]-a[0])*(cy-a[1])-(b[1]-a[1])*(cx-a[0]);
    if(c>1e-9) pos++;else if(c<-1e-9) neg++;
  }
  return !(pos&&neg);
}
/* Whether a mark's quad M takes out the glyph whose box is G (a quad, in the PDF's quad order): the mark covers the box's centre, or
   overlaps at least a third of it both along and across the line. A box the mark only grazes stays (neighbours of marked text,
   whose boxes TJ kerning makes overlap the mark's edge). */
function redGlyphHit(G,M){
  if(redGlyphMid(G,M)) return true;
  const ax=G[2]-G[0],ay=G[3]-G[1],bx=G[4]-G[0],by=G[5]-G[1],det=ax*by-ay*bx;
  if(Math.abs(det)<1e-9) return false;
  const L=quadPoly(M).map(([x,y])=>{const dx=x-G[0],dy=y-G[1];return [(dx*by-dy*bx)/det,(ax*dy-ay*dx)/det];});
  const C=polyClip(L,0,0,1,1);
  if(C.length<3) return false;
  const us=C.map(p=>p[0]),vs=C.map(p=>p[1]);
  return Math.max(...us)-Math.min(...us)>=1/3-1e-9&&Math.max(...vs)-Math.min(...vs)>=1/3-1e-9;
}
/* Whether a glyph (origin gx, gy and direction gdx, gdy, in the same space as the line) stands on the line a mark was made from,
   ln = [angle in degrees, size, x, y of a point on its baseline]: within 0.36 of the size, and the same direction (within 2 degrees). exactBoxes and quadsOf
   keep a glyph up to 0.35 off its line, and the stored line is rounded: the margin lets such a glyph through */
function redOnLine(ln,gx,gy,gdx,gdy){
  const [ang,size,bx,by]=ln,r=ang*Math.PI/180,dx=Math.cos(r),dy=Math.sin(r),gl=Math.hypot(gdx,gdy);
  if(gl<1e-9) return true;
  if(Math.abs(dx*gdy-dy*gdx)/gl>0.035) return false;
  return Math.abs((gx-bx)*dy-(gy-by)*dx)<=0.36*size;
}
/* How far a mark's quad reaches into a rectangle [x0, y0, x1, y1]: [width, height] of the overlap's box (0, 0 for none) */
function quadRectOverlap(M,R){
  const C=polyClip(quadPoly(M),R[0],R[1],R[2],R[3]);
  if(C.length<3) return [0,0];
  const xs=C.map(p=>p[0]),ys=C.map(p=>p[1]);
  return [Math.max(...xs)-Math.min(...xs),Math.max(...ys)-Math.min(...ys)];
}
const RTL_RE=/[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/;
/* ===== end of find and redaction geometry ===== */
/* ===== Right-to-left anchors (pure, unit-tested) =====
   Find's boxes in right-to-left text come from uAt's canvas estimate, which drifts by up to a short word along a long item. The item's span along its
   baseline is exact (PDF.js measures it with the font's widths), so a Find mark keeps the hit's place among the occurrences of its text in the item
   (an = {b: the baseline's two ends, r: how many occurrences start before the hit's, n: how many there are}), and the writer finds those glyphs
   again by decoding the glyphs under the item's span through the font's ToUnicode. */
/* A text's skeleton: each code point through NFKC (presentation forms and lam-alef ligatures become their letters, as in PDF.js's text), without
   whitespace, combining marks, tatweel and format characters. {s, ix}: ix[i] is the index in the text of the code unit skeleton character i came from. */
function rtlSkel(t){
  t=String(t??'');
  const o=[],ix=[];
  for(let i=0;i<t.length;){
    const ch=String.fromCodePoint(t.codePointAt(i));
    for(const c of ch.normalize('NFKC')){
      if(c==='\u0640'||/[\s\p{M}\p{Cf}]/u.test(c)) continue;
      for(let j=0;j<c.length;j++){o.push(c[j]);ix.push(i);}
    }
    i+=ch.length;
  }
  return {s:o.join(''),ix};
}
/* Every index where a skeleton starts in another, overlaps included */
function rtlStarts(hay,need){
  const out=[];
  if(!need) return out;
  for(let i=hay.indexOf(need);i>=0;i=hay.indexOf(need,i+1)) out.push(i);
  return out;
}
/* Only the right-to-left letters of a skeleton: rules, dots, hyphens and digits drawn by other runs sort in among a word's letters on the page, so they
   must not break an occurrence of it (the anchor counts the item's occurrences the same way) */
function rtlLetters(s){return [...String(s??'')].filter(c=>/^\p{L}$/u.test(c)&&RTL_RE.test(c)).join('');}
/* The anchor of a hit in item `it` ({str, dir, ux, uy, w, ang}), characters c0 to c1 of its str, whose text is `text`; null when the hit can't be anchored:
   not a right-to-left item, a text without a right-to-left letter, or with anything besides them that isn't punctuation or a symbol (digits and Latin
   letters run left to right inside it, so their visual order isn't their logical order), characters between c0 and c1 that the text doesn't have (covered ones), or no occurrence at the hit's place */
function rtlAnchor(it,c0,c1,text){
  if(!it||it.dir!=='rtl'||typeof it.str!=='string'||String(text).length>500) return null;
  const h=rtlSkel(text);
  if(!h.s||h.s!==rtlSkel(it.str.slice(c0,c1)).s) return null;
  const need=rtlLetters(h.s);/* the hit is known by its letters: a comma or full stop adds nothing, and the writer takes the whole word holding them */
  if(!need||[...h.s].some(ch=>!(/^\p{L}$/u.test(ch)&&RTL_RE.test(ch))&&!/^[\p{P}\p{S}]$/u.test(ch))) return null;
  const L=rtlStarts(rtlLetters(rtlSkel(it.str).s),need),r=L.indexOf(rtlLetters(rtlSkel(it.str.slice(0,c0)).s).length);
  if(r<0) return null;
  const a=it.ang*Math.PI/180,c=Math.cos(a),s=Math.sin(a),P=(x,y)=>[x*c-y*s,x*s+y*c],rd=v=>Math.round(v*100)/100;
  return {b:[...P(it.ux,it.uy),...P(it.ux+it.w,it.uy)].map(rd),r,n:L.length};
}
/* The glyphs of a found text, by their own decoded text. G: the glyphs on the mark's line, {p (origin along the line), gw (width), em, str (decoded: null,
   or U+FFFD, when the font can't say)}; span: [lo, hi], the item's extent along the line; an: the anchor; txt: the hit's text; norm: PDF.js's
   normalizeUnicode (null: none). Only right-to-left letters are read: a glyph of dots, a rule, hyphens or digits adds nothing. Returns the indices into G
   of the glyphs of the hit's occurrence (of every occurrence when there are more than the anchor counts, which takes more than the hit only when PDF.js
   and the file disagree), from its first letter to its last, or null when there are fewer than the anchor counts (the hit may be the missing one) or a
   glyph inside a chosen occurrence can't be decoded: the page becomes a picture. */
function rtlPick(G,span,an,txt,norm){
  const need=rtlLetters(rtlSkel(txt).s);
  if(!need||!an) return null;
  const sel=[];
  G.forEach((g,i)=>{const m=g.p+g.gw/2,e=0.25*g.em;if(m>=span[0]-e&&m<=span[1]+e) sel.push(i);});
  sel.sort((a,b)=>G[b].p-G[a].p);/* right to left: the logical order */
  let S='';
  const own=[],bad=new Set();
  sel.forEach((gi,k)=>{
    const t=G[gi].str;
    if(t==null||String(t).includes('\uFFFD')){bad.add(k);return;}
    /* read as PDF.js builds the item: normalizeUnicode (which leaves some presentation forms as one character), then the whole right-to-left text
       reversed, so a glyph that stands for several letters (a ligature) reads backwards too; each character's letters after that */
    const K=rtlLetters([...(norm?norm(String(t)):String(t))].reverse().map(c=>rtlSkel(c).s).join(''));
    S+=K;
    for(let j=0;j<K.length;j++) own.push(k);
  });
  const L=rtlStarts(S,need);
  if(!L.length||L.length<an.n||(bad.size&&L.length!==an.n)) return null;/* a glyph that can't be read may hide the hit itself */
  const use=L.length===an.n&&an.r>=0&&an.r<L.length?[L[an.r]]:L,out=new Set();
  for(const st of use){
    for(let k=own[st];k<=own[st+need.length-1];k++){
      if(bad.has(k)) return null;
      out.add(sel[k]);
    }
  }
  return [...out].sort((a,b)=>a-b);
}
/* ===== end of right-to-left anchors ===== */
/* ===== Exact text positions (pure, unit-tested) =====
   Where each glyph of a page is really drawn, matched to PDF.js's text runs, so a Find mark can be placed from the glyphs instead of uAt's estimate.
   opGlyphs walks the operator list with two pens: the drawn one (CanvasGraphics) and getTextContent's (buildTextContentItem), which differs from it
   after Tw on a two-byte space, a TJ number with no glyph before it, a hyphen mapped to U+00AD, a nonspacing mark and a glyph outside the view.
   exactRuns finds each text run by its origin on PDF.js's pen and confirms it by its text; exactBoxes then gives a run's boxes from the drawn places. */
/* PDF.js 3.11's getCharUnicodeCategory, exactly: leftmost match, so whitespace only at the start, a nonspacing mark anywhere, a format character only at
   the end */
const EXACT_CAT=/^(\s)|(\p{Mn})|(\p{Cf})$/u;
const exactLatin=c=>/^\p{L}$/u.test(c)&&!RTL_RE.test(c);
/* Every glyph of an operator list in drawing order: {u (its unicode), x, y (the drawn origin in user space, rise included), ax, ay (its own advance,
   without Tc, Tw or TJ), tx, ty, tx1, ty1 (where getTextContent's pen starts and ends it), ws, cf, mn, out (that pen's flags), bad}.
   fontOf(loadedName): {fontMatrix, vertical, isType3Font} or null. view: the PDF.js page's view. A soft mask's form is left out (getTextContent never
   reads it). Invisible Type3 text moves the pen and takes the rise (as the spec, the text layer and the writer do, not canvas.js). */
function opGlyphs(fnArray,argsArray,OPS,fontOf,view){
  const mul=(m,n)=>[m[0]*n[0]+m[2]*n[1],m[1]*n[0]+m[3]*n[1],m[0]*n[2]+m[2]*n[3],m[1]*n[2]+m[3]*n[3],m[0]*n[4]+m[2]*n[5]+m[4],m[1]*n[4]+m[3]*n[5]+m[5]];
  const mat=a=>a&&a.length===6?a:a?.[0];/* PDF.js 5 passes one array */
  const I=[1,0,0,1,0,0],out=[],stack=[];
  /* x, y, lx, ly: the text position and line start; tx: getTextContent's x */
  let s={ctm:I,Tm:I,x:0,y:0,lx:0,ly:0,tx:0,Tc:0,Tw:0,Th:1,TL:0,Ts:0,font:null,size:0};
  const save=()=>stack.push({...s}),restore=()=>{if(stack.length) s=stack.pop();};
  const setFont=(name,size)=>{s.font=fontOf(name)||null;s.size=size;};
  const move=(x,y)=>{s.x=s.lx+=x;s.y=s.ly+=y;s.tx=s.x;};
  const showText=glyphs=>{
    const f=s.font,dir=s.size<0?-1:1,size=Math.abs(s.size),Th=s.Th*dir,m=mul(s.ctm,s.Tm);
    const fm=f?.fontMatrix||[0.001,0,0,0.001,0,0],t3=!!f?.isType3Font;
    const badFont=!f||!!f.vertical||!(Math.abs(m[0]*m[3]-m[1]*m[2])>1e-12)||!(Math.abs(fm[0])>0);
    const at=(px,py)=>[m[0]*px+m[2]*py+m[4],m[1]*px+m[3]*py+m[5]];
    let X=0,owner=false;/* X: the drawn advance, as canvas.js's x; owner: a nonzero TJ number now is the spacing of the glyph before it */
    for(let i=0;i<glyphs.length;i++){
      const g=glyphs[i];
      if(typeof g==='number'){
        X+=-g*size/1000;
        if(g!==0){if(!owner) s.tx+=(s.Tc-g*s.size/1000)*s.Th;owner=false;}
        continue;
      }
      const adv=(t3?g.width*fm[0]+fm[4]:g.width*fm[0])*size,y=s.y+s.Ts,[x0,y0]=at(s.x+Th*X,y),ex=adv*Th;
      /* getTextContent's pen: the spacing of the TJ number after the glyph goes with it */
      let extra=0;
      for(let k=i+1;k<glyphs.length&&typeof glyphs[k]==='number';k++) if(glyphs[k]!==0){extra=-glyphs[k]*s.size/1000;break;}
      owner=true;
      const c=String(g.unicode??'').match(EXACT_CAT),ws=!!c?.[1],mn=!!c?.[2],cf=!!c?.[3],dim=g.width*fm[0]*s.size;
      const [tx,ty]=at(s.tx,y);
      let tx1=tx,ty1=ty,isOut=false;
      if(!cf){
        const Tc=s.Tc+extra;
        if(ws) s.tx+=(Tc+dim+s.Tw)*s.Th;
        else if(!mn&&(tx+dim<view[0]||tx>view[2]||ty<view[1]||ty>view[3])){isOut=true;s.tx+=dim*s.Th;}
        else{
          const d=mn?0:dim*s.Th;
          [tx1,ty1]=at(s.tx+d,y);
          s.tx+=d+Tc*s.Th;
        }
      }
      const ax=m[0]*ex,ay=m[1]*ex;
      out.push({u:g.unicode,x:x0,y:y0,ax,ay,tx,ty,tx1,ty1,ws,cf,mn,out:isOut,bad:badFont||![x0,y0,ax,ay,tx,ty,tx1,ty1].every(Number.isFinite)});
      X+=adv+(s.Tc+(g.isSpace?s.Tw:0))*dir;
    }
    s.x+=X*Th;
  };
  let mask=0;/* depth inside a soft mask's group */
  for(let i=0;i<fnArray.length;i++){
    const fn=fnArray[i],a=argsArray[i];
    if(mask){
      if(fn===OPS.beginGroup) mask++;
      else if(fn===OPS.endGroup) mask--;
      continue;
    }
    switch(fn){
      case OPS.save: save();break;
      case OPS.restore: restore();break;
      case OPS.transform: s.ctm=mul(s.ctm,mat(a));break;
      case OPS.paintFormXObjectBegin: save();if(a?.[0]?.length===6) s.ctm=mul(s.ctm,a[0]);break;
      case OPS.paintFormXObjectEnd: restore();break;
      case OPS.beginGroup: if(a?.[0]?.smask) mask=1; else save();break;
      case OPS.endGroup: restore();break;
      case OPS.setGState: for(const [k,v] of a[0]) if(k==='Font') setFont(v[0],v[1]); break;
      case OPS.beginText: s.Tm=I;s.x=s.y=s.lx=s.ly=s.tx=0;break;
      case OPS.setCharSpacing: s.Tc=a[0];break;
      case OPS.setWordSpacing: s.Tw=a[0];break;
      case OPS.setHScale: s.Th=a[0]/100;break;
      case OPS.setLeading: s.TL=a[0];break;
      case OPS.setTextRise: s.Ts=a[0];break;
      case OPS.setFont: setFont(a[0],a[1]);break;
      case OPS.moveText: move(a[0],a[1]);break;
      case OPS.setLeadingMoveText: s.TL=-a[1];move(a[0],a[1]);break;
      case OPS.setTextMatrix: s.Tm=Array.from(mat(a));s.x=s.y=s.lx=s.ly=s.tx=0;break;
      case OPS.nextLine: move(0,-s.TL);break;
      case OPS.showText: showText(a[0]);break;
    }
  }
  return out;
}
/* The glyphs of each of getTextContent's text items (items: {str, transform, width, dir}; norm: PDF.js's normalizeUnicode), per item index, or null:
   {mode:'ltr', at: the glyph index of each code unit of str (-1 for whitespace)}
   {mode:'mix', at: the same for the Latin letters only, gaps: [{lo, hi (the str range between two Latin letters, or before the first, after the last),
     ids: every glyph drawn there, spaces and '<', '>' included}]}
   {mode:'rtl', ids: the run's glyphs, spaces included}
   A run is found by the glyph PDF.js's pen starts at its origin, confirmed by its text: in order in a run without right-to-left text; in a mixed run
   the Latin letters in order and each gap as a multiset; in a right-to-left run a multiset ('<' and '>', which its bidi drops, aside). Positions
   are only checked on PDF.js's own pen: where the drawn ones differ, PDF.js is wrong. Across the run's direction each glyph may step no more than half the
   size from the one before it: a line set at a slope is still one run, however far it drifts from its first baseline. */
function exactRuns(items,glyphs,norm){
  const st=[],index=new Map();/* st: one entry per visible character of the glyphs getTextContent keeps; index: by a glyph's rounded start on its pen */
  glyphs.forEach((g,gi)=>{
    if(g.ws||g.cf||g.out) return;
    let first=true;
    for(const c of norm(String(g.u??''))){
      if(/\s/.test(c)) continue;
      if(first){
        const key=Math.round(g.tx)+','+Math.round(g.ty);
        if(!index.has(key)) index.set(key,[]);
        index.get(key).push(st.length);
        first=false;
      }
      st.push({c,gi});
    }
  });
  const near=(x,y)=>{
    const out=[];
    for(let i=-1;i<=1;i++) for(let j=-1;j<=1;j++) for(const k of index.get((Math.round(x)+i)+','+(Math.round(y)+j))||[]){
      const g=glyphs[st[k].gi];
      if(Math.abs(g.tx-x)<0.05&&Math.abs(g.ty-y)<0.05) out.push(k);
    }
    return out.sort((a,b)=>a-b);
  };
  const tryAt=(R,str,S,p,dirRtl,special)=>{
    const drop=c=>special&&(c==='<'||c==='>'),need=[];
    for(const s of S) for(const c of s.c) if(!drop(c)) need.push(c);
    const along=(x,y)=>(x-R.ox)*R.dx+(y-R.oy)*R.dy,eps=0.05+1e-4*R.w;
    /* a step across the run's direction, from the previous glyph's end to this one's start, on getTextContent's pen: PDF.js starts a new item at 0.25 of the
       height, so a line that drifts in small steps stays one item however far it gets from its first baseline. A nonspacing mark drawn anywhere is glued to
       the run (no step, and none from it); a glyph of several characters is no step from itself. */
    let prev=null;
    const jumps=g=>!g.mn&&!!prev&&g!==prev&&Math.abs((g.tx-prev.tx1)*R.dy-(g.ty-prev.ty1)*R.dx)>0.5*R.size;
    let q=p,n=0;
    while(q<st.length&&n<need.length){
      const c=st[q].c,g=glyphs[st[q].gi];
      if(!special&&c!==need[n]) return null;
      if(jumps(g)) return null;
      if(!g.mn) prev=g;
      if(!drop(c)) n++;
      q++;
    }
    if(n<need.length||q===p) return null;
    /* brackets after the last character that still lie in the run */
    while(q<st.length&&drop(st[q].c)){
      const g=glyphs[st[q].gi];
      if(jumps(g)||along(g.tx1,g.ty1)>R.w+eps||along(g.tx,g.ty)<-eps) break;
      if(!g.mn) prev=g;
      q++;
    }
    const E=st.slice(p,q);
    if(E.some(e=>glyphs[e.gi].bad)) return null;
    let last=null;
    for(let k=E.length-1;k>=0&&!last;k--) if(!glyphs[E[k].gi].mn) last=glyphs[E[k].gi];
    if(last){/* a run of nonspacing marks only (pointed letters) has no width to check */
      const end=along(last.tx1,last.ty1);
      /* PDF.js adds the advance to the next glyph before it ends the item for a baseline step: negative for a glyph set back by a TJ number (a superscript) */
      if(end>R.w+0.25*R.size+eps||end<R.w-0.6*R.size-eps) return null;
    }
    const sorted=a=>a.slice().sort().join(''),first=E[0].gi,fin=E[E.length-1].gi;
    const range=(a,b)=>{const o=[];for(let i=a;i<=b;i++) o.push(i);return o;};
    if(special&&sorted(E.filter(e=>!drop(e.c)).map(e=>e.c))!==sorted(need)) return null;
    if(dirRtl) return {q,res:{mode:'rtl',ids:range(first,fin)}};
    const at=new Array(str.length).fill(-1),put=(s,gi)=>{for(let i=0;i<s.len;i++) at[s.ci+i]=gi;};
    if(!special){
      let k=p;
      for(const s of S){put(s,st[k].gi);k+=[...s.c].length;}
      return {q,res:{mode:'ltr',at}};
    }
    const latin=S.filter(s=>exactLatin(s.c)),lg=E.filter(e=>exactLatin(e.c));
    if(latin.map(s=>s.c).join('')!==lg.map(e=>e.c).join('')) return null;
    latin.forEach((s,k)=>put(s,lg[k].gi));
    const eg=[[]],sg=[[]];
    for(const e of E){if(exactLatin(e.c)) eg.push([]);else if(!drop(e.c)) eg[eg.length-1].push(e);}
    for(const s of S){if(exactLatin(s.c)) sg.push([]);else if(!drop(s.c)) sg[sg.length-1].push(s.c);}
    const gaps=[];
    for(let k=0;k<sg.length;k++){
      if(sorted(sg[k])!==sorted(eg[k].map(e=>e.c))) return null;
      const ids=new Set(range(k?lg[k-1].gi+1:first,k<latin.length?lg[k].gi-1:fin));
      for(const e of eg[k]) ids.add(e.gi);/* a glyph of a Latin letter and punctuation together */
      gaps.push({lo:k?latin[k-1].ci+latin[k-1].len:0,hi:k<latin.length?latin[k].ci:str.length,ids:[...ids].sort((a,b)=>a-b)});
    }
    return {q,res:{mode:'mix',at,gaps}};
  };
  const res=new Array(items.length).fill(null);
  let p=0;/* where the previous match ended */
  items.forEach((it,i)=>{
    if(!it.str||!it.transform) return;
    const S=[];
    for(let j=0;j<it.str.length;){
      const c=String.fromCodePoint(it.str.codePointAt(j));
      if(!/\s/.test(c)) S.push({c,ci:j,len:c.length});
      j+=c.length;
    }
    if(!S.length) return;
    const t=it.transform,L=Math.hypot(t[0],t[1])||1;
    const R={ox:t[4],oy:t[5],dx:t[0]/L,dy:t[1]/L,size:Math.hypot(t[2],t[3])||L,w:Math.abs(it.width)||0};
    const cand=near(R.ox,R.oy),dirRtl=it.dir==='rtl',special=dirRtl||RTL_RE.test(it.str);
    for(const k of [...cand.filter(k=>k>=p),...cand.filter(k=>k<p)]){
      const r=tryAt(R,it.str,S,k,dirRtl,special);
      if(r){res[i]=r.res;p=Math.max(p,r.q);break;}
    }
  });
  return res;
}
/* The boxes of a marking, from a page's exact data. items: the page model's items; E: {tc (the copy's text content), glyphs, runs}, or {} or a failed
   one (every item then has no match); view: the page's view; norm: as exactRuns got it. All in the items' frame: u along the baseline, v (uy) across.
   boxes(k, c0, c1): the boxes {u0, u1, uy, vs (the offsets across the line of the glyphs on that box; quadsOf)} of item k's characters c0 to c1, left to right, or null for the estimate (a recognized word without
   right-to-left text). span(k): [lo, hi], the extent of a right-to-left run or of a run without a match, else null. drifts(k): whether item k's run is
   matched and has a glyph off its baseline, spaces and nonspacing-mark glyphs aside (a line set at a slight slope; a letter drawn with its point is such a
   glyph, and PDF.js glues one from another line to a flat run). */
function exactBoxes(items,E,view,norm){
  const G=E?.glyphs||[],nf=norm||(s=>s),runs=new Map(),spans=new Map();
  const run=k=>{
    if(!runs.has(k)){const it=items[k],t=E?.tc?.items[it.idx];runs.set(k,t&&t.str===it.str&&E.runs[it.idx]||null);}
    return runs.get(k);
  };
  const ocr=it=>it.font==='folio-ocr'||it.font==='folio-ocr-o';
  /* a glyph's place in the frame of item it: {u0, u1, v} */
  const place=(g,it)=>{
    const [a,v]=rotVec(g.x-view[0],view[3]-g.y,-it.ang),[b]=rotVec(g.x+g.ax-view[0],view[3]-g.y-g.ay,-it.ang);
    return {u0:Math.min(a,b),u1:Math.max(a,b),v};
  };
  const off=(v,it)=>Math.abs(v-it.uy)>0.35*it.size;
  const box=(i,it)=>{const P=place(G[i],it);return {u0:P.u0,u1:P.u1,uy:off(P.v,it)?P.v:it.uy,vs:[P.v]};};
  const chars=i=>[...nf(String(G[i].u??''))].filter(c=>!/\s/.test(c));
  /* a nonspacing-mark glyph to leave out of a run's extent: PDF.js glues such a glyph to a run from anywhere. A letter drawn with its point (Hebrew)
     is such a glyph too, so one that holds a letter or a digit counts */
  const bare=i=>G[i].mn&&chars(i).every(c=>!/[\p{L}\p{N}]/u.test(c));
  /* a glyph off the item's baseline (a drifting line, a gap or a right-to-left run set off it, a letter glued from another line): boxed on its own
     baseline, where the writer (within 0.35 of the size of a mark's line) takes it */
  const stray=(i,it)=>!bare(i)&&off(place(G[i],it).v,it);
  const extent=(ids,it,lo,hi)=>{for(const i of ids){const P=place(G[i],it);lo=Math.min(lo,P.u0);hi=Math.max(hi,P.u1);}return [lo,hi];};
  /* a right-to-left run: the union of the item's span and its glyphs' drawn extent, plus strays. With strays, the box on the baseline is that of the glyphs on
     it alone: the item's span reaches on past them, where a sloped run's neighbours are (the line above or below comes within 0.35 of the size there) */
  const union=(R,it)=>{
    const ids=R.ids.filter(i=>!G[i].ws),many=ids.length>1;
    const on=ids.filter(i=>!many||!(bare(i)||stray(i,it))),far=on.length>0&&ids.some(i=>stray(i,it));
    const [lo,hi]=far?extent(on,it,Infinity,-Infinity):extent(on,it,it.ux,it.ux+it.w);
    return {lo,hi,vs:on.map(i=>place(G[i],it).v),more:many?ids.filter(i=>stray(i,it)).map(i=>box(i,it)):[]};
  };
  /* a run without a match: along its baseline to 0.02 em short of the nearest run on the line at each side, or to the page's edge */
  const stretch=k=>{
    const it=items[k],tol=0.1*it.size,end=it.ux+it.w;
    let lo=null,hi=null;
    items.forEach((n,j)=>{
      if(j===k||!/\S/.test(n.str)||Math.abs(((n.ang-it.ang)%360+540)%360-180)>1) return;
      const P=rotVec(...rotVec(n.ux,n.uy,n.ang),-it.ang);/* its origin in this item's frame */
      if(Math.abs(P[1]-it.uy)>0.35*Math.min(it.size,n.size)) return;
      const a=P[0],b=a+n.w;
      if(b<=it.ux+tol){if(lo===null||b>lo) lo=b;}
      else if(a>=end-tol){if(hi===null||a<hi) hi=a;}
    });
    const W=view[2]-view[0],H=view[3]-view[1],us=[[0,0],[W,0],[0,H],[W,H]].map(c=>rotVec(c[0],c[1],-it.ang)[0]);
    lo=lo===null?Math.min(...us):lo+0.02*it.size;
    hi=hi===null?Math.max(...us):hi-0.02*it.size;
    return [Math.min(lo,it.ux),Math.max(hi,end)];
  };
  const span=k=>{
    if(!spans.has(k)){
      const it=items[k],R=run(k);
      let s=null;
      if(!ocr(it)){
        if(!R) s=stretch(k);
        else if(R.mode==='rtl'){const U=union(R,it);s=[U.lo,U.hi];}
      }
      spans.set(k,s);
    }
    return spans.get(k);
  };
  /* The glyphs of a gap of a mixed run that a box covers: not spaces or bare marks, and at either end not the punctuation that belongs to a Latin word
     beside it (the comma of 'Cohen,', the '(' of '(applicant'): punctuation or symbols the piece doesn't hold, joined to a Latin letter in drawing
     order with no space and no gap over 0.15 em */
  const gapGlyphs=(ids,it,text)=>{
    const all=ids.filter(i=>!G[i].ws&&!bare(i));
    const loose=i=>{const c=chars(i);return c.length>0&&c.every(x=>/^[\p{P}\p{S}]$/u.test(x)&&!RTL_RE.test(x)&&!text.includes(x));};
    const joined=(i,step)=>{
      let prev=i;
      for(let j=i+step;G[j];j+=step){
        if(G[j].ws) return false;
        if(bare(j)) continue;
        const a=place(G[prev],it),b=place(G[j],it);
        if(Math.abs(a.v-b.v)>0.5*it.size||Math.max(a.u0,b.u0)-Math.min(a.u1,b.u1)>0.15*it.size) return false;
        if(chars(j).some(exactLatin)) return true;
        if(!loose(j)) return false;
        prev=j;
      }
      return false;
    };
    let a=0,b=all.length;
    while(a<b&&loose(all[a])&&joined(all[a],-1)) a++;
    while(b>a&&loose(all[b-1])&&joined(all[b-1],1)) b--;
    return a<b?all.slice(a,b):all;
  };
  const boxes=(k,c0,c1)=>{
    const it=items[k];
    if(ocr(it)) return RTL_RE.test(it.str)?[{u0:it.ux,u1:it.ux+it.w,uy:it.uy}]:null;
    const R=run(k);
    if(!R){const [lo,hi]=span(k);return [{u0:lo,u1:hi,uy:it.uy}];}
    let out;
    if(R.mode==='rtl'){const U=union(R,it);out=[{u0:U.lo,u1:U.hi,uy:it.uy,vs:U.vs},...U.more];}
    else{
      out=[...new Set(R.at.slice(c0,c1).filter(i=>i>=0))].map(i=>box(i,it));
      for(const gap of R.gaps||[]){
        const a=Math.max(c0,gap.lo),b=Math.min(c1,gap.hi);
        if(a>=b||!/\S/.test(it.str.slice(a,b))) continue;/* the piece doesn't touch it */
        const ids=gapGlyphs(gap.ids,it,it.str.slice(c0,c1)),on=ids.filter(i=>!stray(i,it));
        out.push(...ids.filter(i=>stray(i,it)).map(i=>box(i,it)));
        if(!on.length) continue;
        let [u0,u1]=extent(on,it,Infinity,-Infinity);
        if(u1-u0>0.04*it.size){u0+=0.02*it.size;u1-=0.02*it.size;}/* so the writer's word rule touches no neighbour */
        out.push({u0,u1,uy:it.uy,vs:on.map(i=>place(G[i],it).v)});
      }
    }
    return out.sort((a,b)=>a.uy-b.uy||a.u0-b.u0);
  };
  const drifts=k=>{
    const it=items[k],R=ocr(it)?null:run(k);
    if(!R) return false;
    const ids=R.ids||[...R.at.filter(i=>i>=0),...(R.gaps||[]).flatMap(g=>g.ids)];
    return ids.some(i=>!G[i].ws&&!G[i].mn&&stray(i,it));
  };
  return {boxes,span,drifts};
}
/* ===== end of exact text positions ===== */

/* ===== Waiting with the document ===== */
/* bus has no off: waits that must end with the document wait here. resetDoc and parking a document emit 'reset'. race(promise, ms) gives the promise's
   value, GONE when the document went first, or LATE after ms (the promise's own error is thrown). */
const GONE={gone:true},LATE={late:true};
const DocEnd={
  set:new Set(),
  race(promise,ms){
    return new Promise((res,rej)=>{
      let t=0;
      const end=()=>{clearTimeout(t);this.set.delete(gone);},gone=()=>{end();res(GONE);};
      this.set.add(gone);
      if(ms) t=setTimeout(()=>{end();res(LATE);},ms);
      Promise.resolve(promise).then(v=>{end();res(v);},e=>{end();rej(e);});
    });
  }
};
bus.on('reset',()=>{for(const f of [...DocEnd.set]) f();});

/* ===== Find bar (Ctrl+F) ===== */
const Find={
  el:null,inp:null,count:null,markBtn:null,opt:{case:false,word:false},hits:[],cur:-1,tok:0,busy:false,stale:false,capped:false,prog:null,CAP:10000,KEEP:200,
  build(){
    const keep=e=>e.preventDefault(),ib=(ic,label,fn)=>h('button',{type:'button',class:'ib',title:label,'aria-label':label,html:icon(ic,'i s'),onpointerdown:keep,onclick:fn});
    const tog=(k,text,label)=>{
      const b=h('button',{type:'button',class:'fb-t',title:label,'aria-label':label,'aria-pressed':'false',onpointerdown:keep,onclick:()=>{if(this.locked()) return;this.opt[k]=!this.opt[k];b.setAttribute('aria-pressed',String(this.opt[k]));this.run();}},text);
      return b;
    };
    this.inp=h('input',{class:'field',type:'search',placeholder:'Find in document','aria-label':'Find in document',autocomplete:'off',spellcheck:'false',enterkeyhint:'search'});
    this.count=h('span',{class:'fb-count','aria-live':'polite'});
    this.markBtn=h('button',{type:'button',class:'btn sm danger',hidden:true,onpointerdown:keep,onclick:()=>Redact.markHits()});
    this.el=h('div',{class:'findbar',role:'search',hidden:true},this.inp,this.count,ib('up','Previous (Shift+Enter)',()=>this.go(-1)),ib('down','Next (Enter)',()=>this.go(1)),
      tog('case','Aa','Match case'),tog('word','“ab”','Whole words only'),this.markBtn,ib('x','Close (Esc)',()=>{if(!this.locked()) this.close();}));
    /* while the marks are placed the field is read-only (Redact.markHits), so no edit can change the query, an input method's composition included (it
       can't be cancelled). Each attempt to edit says to wait: typing gives beforeinput; Backspace, Delete, Undo and the like only a key; cut and paste
       their own events; a drop only when the drag over the field is accepted; a phone keyboard only the press on the field */
    this.inp.addEventListener('beforeinput',e=>{if(this.locked()) e.preventDefault();});
    this.inp.addEventListener('cut',()=>{this.locked();});
    this.inp.addEventListener('paste',()=>{this.locked();});
    this.inp.addEventListener('dragover',e=>{if(Redact.marking) e.preventDefault();});
    this.inp.addEventListener('drop',e=>{if(!e.dataTransfer?.types.includes('Files')&&this.locked()) e.preventDefault();});
    this.inp.addEventListener('pointerdown',()=>{this.locked();});
    this.inp.addEventListener('input',()=>{this.tok++;this.stale=true;this.sgen=(this.sgen|0)+1;this.soon();});/* until the debounced run starts, the hits are the previous query's: Mark must not trust them (option toggles run at once, busy covers them) */
    const edits=e=>!e.altKey&&(e.ctrlKey||e.metaKey?/^([vxzy]|Backspace|Delete)$/i.test(e.key):e.key.length===1||['Backspace','Delete','Process'].includes(e.key));
    this.inp.addEventListener('keydown',e=>{
      if(e.key==='Enter'){e.preventDefault();e.stopPropagation();if(this.busy&&!this.hits.length) return;this.go(e.shiftKey?-1:1);}
      else if(e.key==='Escape'){e.preventDefault();e.stopPropagation();if(!this.locked()) this.close();}
      else if(edits(e)) this.locked();
    });
    document.body.append(this.el);
    new ResizeObserver(()=>this.place()).observe($('#desk'));
  },
  /* while the marks are being placed (Redact.markHits) the search can't change: the user is told to wait, by one toast at a time. close() itself stays free,
     for a closed or parked document */
  locked(){
    if(!Redact.marking) return false;
    const m='Wait for the marks to be placed, then try again.';
    if(![...$('#toasts').children].some(t=>t.textContent===m&&!t.classList.contains('out'))) toast(m);
    return true;
  },
  open(){
    if(!App.pages.length) return;
    if(!this.el) this.build();
    const was=!this.el.hidden;
    this.el.hidden=false;this.place();
    const s=getSelection(),t=s&&!s.isCollapsed&&inTextLayer(s.anchorNode)&&!Redact.marking?s.toString().replace(/\s+/g,' ').trim():'';
    if(t&&t.length<80&&t!==this.inp.value){this.inp.value=t;this.run();}
    else if(!was&&this.inp.value) this.run();
    this.inp.focus();this.inp.select();
    this.mark();
  },
  close(){
    if(!this.el||this.el.hidden) return;
    this.el.hidden=true;this.tok++;this.busy=false;this.stale=false;this.capped=false;this.prog=null;this.hits=[];this.cur=-1;this.paint();
    $('#desk').focus({preventScroll:true});
  },
  place(){
    if(!this.el||this.el.hidden) return;
    const r=$('#desk').getBoundingClientRect();
    this.el.style.top=(r.top+10)+'px';this.el.style.right=Math.max(8,innerWidth-r.right+18)+'px';
  },
  soon:debounce(()=>{if(Find.el&&!Find.el.hidden) Find.run();},200),
  _again:debounce(()=>{if(Find.el&&!Find.el.hidden&&Find.inp.value.trim()) Find.run(true);},250),
  /* the hits are out of date until the quiet rerun has set new ones (Mark for redaction searches first meanwhile) */
  again(){if(this.el&&!this.el.hidden&&this.inp.value.trim()){this.stale=true;this.sgen=(this.sgen|0)+1;}this._again();},
  /* after an undo or redo the pages are new objects: the kept hits move to them by id (those whose page is gone drop out) so painting and Enter work */
  remap(){
    const out=[];let cur=0;
    this.hits.forEach((x,i)=>{
      const p=App.pages.find(q=>q.id===x.p.id);
      if(!p) return;
      x.p=p;out.push(x);
      if(i<this.cur) cur=out.length;
    });
    /* the current hit if it is kept, else the next kept one */
    if(this.cur<0) cur=-1;
    else if(cur>=out.length) cur=out.length-1;
    this.hits=out;this.cur=out.length?cur:-1;
  },
  own:new Set(),/* the model and text keys Find itself loaded (so a page spared at eviction still has its owner) */
  pages:new Map(),/* page id -> {key, m, T, used}: the page's searchable text, replaced when its key changes; at most KEEP pages (the least recently used go first, and with them the models Find itself loaded: TextModel.cache and TextCache) */
  keep(id,r){
    this.pages.delete(id);this.pages.set(id,r);
    while(this.pages.size>this.KEEP){
      const [k0,e]=this.pages.entries().next().value;
      this.pages.delete(k0);
      /* a page other code uses keeps its model and text: one with edits, a view on screen or the open text edit (Find forgets only its own entry) */
      const pg=App.pages.find(q=>q.id===k0);
      const v=pg&&Viewer.views.get(pg.id);
      if(pg&&(pg.objs.some(o=>o.type==='patch'||o.type==='text')||v?.visible||v?.canvas||TextEdit.on?.p===pg)) continue;
      if(e.mk&&!e.hadM){TextModel.cache.delete(e.mk);this.own.delete(e.mk);}
      if(e.ck0&&!e.hadC){TextCache.delete(e.ck0);this.own.delete(e.ck0);}
    }
  },
  /* A page's text for Find: the PDF's (covered characters left out, an edit still in its line spliced into its hole) and the model it came from */
  async pageData(p){
    const e0=this.pages.get(p.id),mk=TextModel.key(p),ck0=p.src!=null?p.src+':'+p.si:null;
    const hadM=e0?e0.hadM:!!TextModel.peek(p)&&!this.own.has(mk),hadC=e0?e0.hadC:(!ck0||TextCache.has(ck0))&&!this.own.has(ck0);/* what was there before Find loaded it stays when Find lets go */
    const m=p.src!=null||TextModel.has(p)?await TextModel.get(p):null;
    if(!m) return {m:null,T:null,used:new Set()};
    const cand=[];
    for(const c of p.objs) if(c.type==='patch'&&c.lines?.length){
      const o=p.objs.find(x=>x.type==='text'&&x.patch===c.id&&x.text&&!/\n/.test(x.text)&&x.inlA&&Math.abs(x.x-x.inlA[0])<0.01&&Math.abs(x.y-x.inlA[1])<0.01);
      if(o&&!cand.some(e=>e[1]===o)) cand.push([c,o]);
    }
    const key=[TextModel.key(p),coverTextKey(p),...cand.map(([c,o])=>[c.id,o.id,o.text,o.x,o.y].join(':'))].join('|'),e=this.pages.get(p.id);
    if(e&&e.key===key&&e.m===m){this.keep(p.id,e);return e;}
    const cov=coveredOf(p,m),sp=new Map();
    for(const [c,o] of cand){
      const cm=coveredChars(m.items,[c],m.lines);
      if(!cm.size) continue;
      const k=Math.min(...cm.keys());
      sp.set(k+':'+cm.get(k)[0][0],{id:o.id,text:o.text});
    }
    if(!hadM) this.own.add(mk);
    if(!hadC&&ck0) this.own.add(ck0);
    const T=pageText(m.items,cov,sp),r={key,m,T,used:T.spliced,cov,mk,ck0,hadM,hadC};
    this.keep(p.id,r);
    return r;
  },
  /* A page's exact data for one marking, from a private copy of its PDF (C: the marking's copies, one per source): {tc, glyphs, runs} for
     exactBoxes, {} for a page without a source, {failed:true} on any error or past 30 s (each run of the page is then marked whole), GONE when the
     document is closed or switched. Find's search never reads an operator list: that decodes and keeps every picture of the page. */
  async exact(p,C){
    const src=App.sources.get(p.src);
    if(!src) return {};
    try{
      const r=await DocEnd.race(this.exactRead(p,src,C),30000);
      return r===LATE?{failed:true}:r;
    }catch(e){console.error(e);return {failed:true};}
  },
  async exactRead(p,src,C){
    let c=C.get(src.id);
    /* no onPassword: a copy that asks for one fails; maxImageSize 0 decodes no picture */
    if(!c){c={task:pdfjsLib.getDocument({data:src.bytes.slice(),password:src.password||undefined,worker:pdfWorker(),isEvalSupported:false,useSystemFonts:true,enableXfa:false,maxImageSize:0})};C.set(src.id,c);}
    const page=await (await c.task.promise).getPage(p.si+1),tc=await page.getTextContent(),ol=await page.getOperatorList({annotationMode:pdfjsLib.AnnotationMode.DISABLE});
    const names=new Set(),fonts=new Map(),OPS=pdfjsLib.OPS;
    ol.fnArray.forEach((fn,i)=>{
      const a=ol.argsArray[i];
      if(fn===OPS.setFont) names.add(a[0]);
      else if(fn===OPS.setGState) for(const [k,v] of a[0]) if(k==='Font') names.add(v[0]);
    });
    /* fonts arrive on their own: one not there in time is unknown, so its glyphs are bad and their runs are marked whole */
    if(await DocEnd.race(Promise.all([...names].map(n=>new Promise(res=>page.commonObjs.get(n,f=>{fonts.set(n,f);res();})))),10000)===GONE) return GONE;
    const glyphs=opGlyphs(ol.fnArray,ol.argsArray,OPS,n=>fonts.get(n)||null,page.view);
    const runs=exactRuns(tc.items,glyphs,pdfjsLib.normalizeUnicode||(x=>x));
    page.cleanup();
    return {tc,glyphs,runs};
  },
  /* A page's hits: the PDF's text first, then Folio's own text objects in their order. Two modes:
     - Find's search (no E): each hit's quads, text and lines, placed by uAt's estimate (the highlight stays one);
     - marking (E: the page's exact data, from exact()): the mark's quads and lines come from the drawn glyphs (exactBoxes): the glyphs of the hit's own
       characters; in a left-to-right run with right-to-left text its Latin letters and, for a stretch it touches, the stretch's glyphs; a right-to-left
       run whole; a run that can't be matched, stretched along its line; recognized words the estimate, whole when right to left. A right-to-left hit
       that names its glyphs (rtlAnchor) keeps its own box as its mark, its anchor spanning the run's real extent. */
  async pageHits(p,q,E){
    const D=await this.pageData(p),out=[],byId=new Map(p.objs.map(o=>[o.id,o]));
    const X=E&&D.m?exactBoxes(D.m.items,E,p.view,pdfjsLib.normalizeUnicode||(x=>x)):null;
    /* the run an anchor is made from, as wide as its glyphs really are */
    const wide=k=>{const it=D.m.items[k],s=X.span(k);return s?{...it,ux:s[0],w:s[1]-s[0]}:it;};
    /* what the page's black boxes give Find to compare a hit with (redFindQ) */
    const M=p.objs.filter(o=>o.type==='redbox').flatMap(redFindQ);
    const add=(quads,text,pdf,objs,spans)=>{if(quads.length&&!(pdf.quads.length&&redHides(M,pdf.quads,pdf.lines,spans))) out.push({p,quads,text,...(objs.length?{pdf,objs}:pdf.lines?{lines:pdf.lines,...(pdf.an?{an:pdf.an}:{}),...(pdf.mq?{mq:pdf.mq}:{})}:{})});};/* PDF text under a black box isn't found (text put on top of one later is) */
    if(D.T) for(const [a,b] of findIn(D.T,q,this.opt)){
      const segs=rangeSegs(D.T,a,b),ps=segs.filter(x=>x.k!=null),os=segs.filter(x=>x.o!=null);
      const Q=ps.length?quadsOf(D.m.items,ps,D.cov):{quads:[],text:'',lines:[]};
      const objs=os.map(x=>{const o=byId.get(x.o);return {id:x.o,a:x.c0,b:x.c1,quads:textQuads(o,x.c0,x.c1),text:o.text.slice(x.c0,x.c1)};});
      let an=null,mq=null;
      /* right-to-left text: Find's estimate drifts along a line, so a box without a line must hold the hit's whole runs to hide it (redHides) */
      const I=ps.map(x=>D.m.items[x.k]),spans=I.some(it=>it.dir==='rtl'||RTL_RE.test(it.str))?I.map(redSpan):null;
      if(X){
        /* a right-to-left hit inside one item keeps its place among the item's occurrences of its text (rtlAnchor): Apply finds its glyphs again by their own text */
        /* a run that drifts (X.drifts) gets no anchor: an anchored mark and the writer's rtlPick follow its first baseline, and the drifted glyphs aren't on it */
        an=ps.length===1&&!os.length&&Q.quads.length===1&&!X.drifts(ps[0].k)?rtlAnchor(wide(ps[0].k),ps[0].c0,ps[0].c1,Q.text):null;
        /* so is a hit in several runs side by side whose letters all lie in one right-to-left run, the others holding only punctuation, symbols and spaces (a comma
           drawn in a run of its own): that run anchors it, by its own text as quadsOf gives it; the other runs' glyphs go where the box covers them, or with the word when drawn tight
           against it (widen; dots, underscores and hyphens don't join) */
        if(ps.length>1&&!os.length&&Q.quads.length===1){
          const txt=x=>D.m.items[x.k].str.slice(x.c0,x.c1),L=ps.filter(x=>/\p{L}/u.test(txt(x))),x=L[0];
          if(L.length===1&&!X.drifts(x.k)&&rtlLetters(rtlSkel(txt(x)).s)&&ps.every(y=>y===x||/^[\p{P}\p{S}\s]*$/u.test(txt(y)))) an=rtlAnchor(wide(x.k),x.c0,x.c1,quadsOf(D.m.items,[x],D.cov).text);
        }
        if(!an&&ps.length){
          const W=quadsOf(D.m.items,ps,D.cov,X);
          if(W.quads.length) mq={quads:W.quads,lines:W.lines};
        }
      }
      add([...Q.quads,...objs.flatMap(x=>x.quads)],objs.length?D.T.s.slice(a,b):Q.text,{quads:Q.quads,text:Q.text,lines:Q.lines,an,mq},objs,spans);
    }
    for(const o of p.objs){
      if(o.type!=='text'||!o.text||D.used.has(o.id)) continue;
      const T=pageText([{str:o.text}]);
      for(const [a,b] of findIn(T,q,this.opt)){
        const sg=rangeSegs(T,a,b);
        if(!sg.length) continue;
        const c0=Math.min(...sg.map(x=>x.c0)),c1=Math.max(...sg.map(x=>x.c1)),quads=textQuads(o,c0,c1);
        add(quads,T.s.slice(a,b),{quads:[],text:''},[{id:o.id,a:c0,b:c1,quads,text:o.text.slice(c0,c1)}]);
      }
    }
    return out;
  },
  /* quiet: a rerun after an edit, a move, undo or redo: the old hits stay painted until the new ones are ready, and nothing scrolls */
  async run(quiet){
    const tok=++this.tok,q=this.inp.value,start=App.cur,sg=this.sgen|0,id=App.docId;/* a run clears stale only if nothing went stale since it began */
    if(!quiet){this.hits=[];this.cur=-1;this.capped=false;this.prog=null;this.paint();}
    if(!q.trim()){this.hits=[];this.cur=-1;this.stale=false;this.capped=false;this.prog=null;this.paint();this.busy=false;this.status();return;}
    if(!quiet){this.busy=true;this.status();}
    const pages=[...App.pages],n=pages.length,res=new Array(n),gone=()=>tok!==this.tok||App.docId!==id;
    /* the current page first, then on to the end, then from the start up to it (a quiet rerun goes in document order); the hits are kept in document order */
    let from=quiet||start<0||start>=n?0:start;
    if(quiet){const c0=this.hits[this.cur],ci=c0?pages.findIndex(q=>q.id===c0.p.id):-1;from=ci>=0?ci:Math.max(0,Math.min(n-1,start));}/* a list that is capped, or still being built, holds the hits from one page on: a rerun starts at the current hit's page (else the page in view), not at page 1 (flat() keeps document order, so a complete list comes out the same) */
    const order=[];
    for(let k=0;k<n;k++) order.push((from+k)%n);
    const flat=()=>{const o=[];for(const L of res) if(L) o.push(...L);return o;};
    let out=[],total=0,vert=false,t0=performance.now(),curHit=null,shown=false,capped=false;
    for(let k=0;k<n;k++){
      const i=order[k],p=pages[i];
      if(p.src==null&&!TextModel.has(p)&&!p.objs.some(o=>o.type==='text')) continue;
      let L=await this.pageHits(p,q);
      if(gone()) return;
      if(this.pages.get(p.id)?.m?.vert) vert=true;
      if(total+L.length>this.CAP){L=L.slice(0,this.CAP-total);capped=true;}
      total+=L.length;
      if(L.length){
        res[i]=L;out=flat();
        if(!quiet){
          const cu=this.hits[this.cur];/* the hit the user is on (Enter during the run) stays; the first one only until something is shown */
          this.hits=out;this.capped=capped;
          if(cu&&out.includes(cu)) curHit=cu;else if(!curHit) curHit=out.find(x=>App.pages.indexOf(x.p)>=from)||out[0];
          this.cur=out.indexOf(curHit);
          if(!shown){shown=true;this.show();}
        }
      }
      if(capped) break;
      const now=performance.now();
      if(!quiet&&now-t0>=300){t0=now;this.prog=[k+1,n];this.status(k+1,n);this.paint();}
      if(k%8===7){await sleep(0);if(gone()) return;}
    }
    this.capped=capped;this.prog=null;this.vert=vert&&!total;
    if(quiet){
      /* the current hit stays the same hit if it is still there; else it becomes the one at or after its place (page, top, left); the old one is read now, so Enter or F3 during the run counts */
      const old=this.hits[this.cur],pix=x=>App.pages.findIndex(q=>q.id===x.p.id);
      const at=x=>{const ys=x.quads.flatMap(z=>[z[1],z[3],z[5],z[7]]),xs=x.quads.flatMap(z=>[z[0],z[2],z[4],z[6]]);return [pix(x),Math.min(...ys),Math.min(...xs)];};
      const cmp=(a,b)=>a[0]!==b[0]?a[0]-b[0]:Math.abs(a[1]-b[1])>0.01?a[1]-b[1]:Math.abs(a[2]-b[2])>0.01?a[2]-b[2]:0;
      const pq=x=>x.objs?x.pdf.quads:x.quads,near=(a,b)=>a.length===b.length&&a.every((z,i)=>z.every((v,j)=>Math.abs(v-b[i][j])<0.01));
      const same=x=>x.p.id===old.p.id&&(x.objs||[]).length===(old.objs||[]).length&&(x.objs||[]).every((o,i)=>o.id===old.objs[i].id&&o.a===old.objs[i].a&&o.b===old.objs[i].b)&&near(pq(x),pq(old));
      let ci=-1;
      if(out.length){
        if(old&&pix(old)>=0){
          ci=out.findIndex(same);
          if(ci<0){const o0=at(old);let best=null;out.forEach((x,i)=>{const a=at(x);if(cmp(a,o0)>=0&&(!best||cmp(a,best[0])<0)) best=[a,i];});ci=best?best[1]:0;}
        }else ci=Math.max(0,out.findIndex(x=>pix(x)>=App.cur));
      }
      this.hits=out;this.busy=false;if(sg===(this.sgen|0)) this.stale=false;this.cur=ci;
      this.paint();this.status();
      return;
    }
    const cu=this.hits[this.cur];
    this.hits=out;this.busy=false;if(sg===(this.sgen|0)) this.stale=false;
    if(cu&&out.includes(cu)) curHit=cu;
    this.cur=out.length?Math.max(0,out.indexOf(curHit)):-1;
    if(this.cur>=0&&!shown) this.show();
    this.paint();this.status();
  },
  status(done,total){
    const n=this.hits.length,c=this.count;
    if(!c) return;
    if(done==null&&this.prog) [done,total]=this.prog;
    const ns=n.toLocaleString('en-US');
    c.textContent=!this.inp.value.trim()?'':this.busy?(n?`${ns}+ found${total?` (${done.toLocaleString('en-US')} of ${total.toLocaleString('en-US')} pages)`:''}`:total?`Searching ${done.toLocaleString('en-US')} of ${total.toLocaleString('en-US')}`:'Searching…'):this.capped&&n?`${ns}+ found`:n?`${this.cur+1} of ${n}`:this.vert?'No results (vertical text isn\'t searched)':'No results';
    this.el.classList.toggle('none',!this.busy&&!!this.inp.value.trim()&&!n);
    this.mark();
  },
  mark(){
    if(!this.markBtn) return;
    const n=this.hits.length;
    this.markBtn.hidden=App.group!=='redact'||!n||this.busy||this.capped;/* a capped list is not every hit: nothing to mark */
    this.markBtn.textContent=`Mark ${n===1?'it':plural(n,'result')} for redaction`;
  },
  go(d){
    const n=this.hits.length;
    if(!n){if(!this.busy) flash('No results');return;}
    this.cur=((this.cur<0?(d>0?-1:0):this.cur)+d+n)%n;
    this.show();
  },
  show(){
    const H=this.hits[this.cur];
    if(!H) return;
    this.paint();this.status();
    const v=viewOf(H.p),i=App.pages.indexOf(H.p);
    if(!v||i<0) return;
    const xs=H.quads.flatMap(q=>[q[0],q[2],q[4],q[6]]),ys=H.quads.flatMap(q=>[q[1],q[3],q[5],q[7]]);
    const a=nativeToClient(v,Math.min(...xs),Math.min(...ys)),b=nativeToClient(v,Math.max(...xs),Math.max(...ys)),r=$('#desk').getBoundingClientRect();
    const top=Math.min(a.y,b.y),bot=Math.max(a.y,b.y),lft=Math.min(a.x,b.x),rgt=Math.max(a.x,b.x);
    if(top<r.top+60||bot>r.bottom-20||lft<r.left||rgt>r.right) goToPage(i,rotOf(H.p)?{}:{y:Math.max(0,Math.min(...ys)-110)});
  },
  /* Highlights live in a "find" layer on each page */
  paint(){
    const by=new Map();
    this.hits.forEach((x,i)=>{if(!by.has(x.p.id)) by.set(x.p.id,[]);by.get(x.p.id).push([x,i]);});
    for(const v of Viewer.views.values()){
      const L=by.get(v.p.id);
      if(!L){if(v.layers.find){v.layers.find.remove();delete v.layers.find;}continue;}
      const p=v.p,vw=p.view[2]-p.view[0],vh=p.view[3]-p.view[1],ly=v.layer('find');
      ly.innerHTML=`<svg viewBox="0 0 ${vw} ${vh}" preserveAspectRatio="none">${L.map(([x,i])=>x.quads.map(q=>`<polygon class="${i===this.cur?'cur':''}" points="${q[0]},${q[1]} ${q[2]},${q[3]} ${q[6]},${q[7]} ${q[4]},${q[5]}"/>`).join('')).join('')}</svg>`;
    }
  }
};
Actions.add({id:'find',label:'Find',icon:'find',kbd:`${MOD}F`,run:()=>Find.open()});
group('view').items.push('|','find');
Keys.bind('mod+f',e=>{if(!App.pages.length) return false;Find.open();},{inInput:true});
/* next and previous hit: from the Find field or from outside any text field (another field keeps its own keys) */
const findKey=e=>!isTyping(e.target)||e.target===Find.inp;
Keys.bind(['f3','mod+g'],e=>{if(!findKey(e)) return false;if(!Find.el||Find.el.hidden){Find.open();return;}Find.go(1);},{inInput:true});
Keys.bind(['shift+f3','mod+shift+g'],e=>{if(!findKey(e)) return false;if(Find.el&&!Find.el.hidden) Find.go(-1);},{inInput:true});
/* an undo or redo rebuilds the pages: its rerun is the quiet one */
bus.on('pages',()=>{if(Find.el&&!Find.el.hidden&&Find.inp.value.trim()){if(Find.restoring){Find.tok++;Find.remap();Find.paint();Find.again();Find.status();}else{Find.stale=true;Find.sgen=(Find.sgen|0)+1;Find.soon();}}});
bus.on('geom',()=>Find.again());
bus.on('restore',()=>Find.again());
{const r0=Viewer.refresh;Viewer.refresh=function(...a){const r=r0.apply(this,a);Find.again();return r;};}
bus.on('reset',()=>{Find.close();Find.pages.clear();Find.own.clear();});
bus.on('group',()=>Find.mark());

/* ===== Redaction marks ===== */
ObjTypes.redact={
  label:'redaction mark',keepAspect:()=>false,
  make(){return h('div','ob ob-red');},
  paint(o,el){
    place(el,o);
    const s=svgIn(el,1,1),k=JSON.stringify(o.q||0);
    if(s._k===k) return;
    s._k=k;
    s.innerHTML=(o.q||FULLQ).map(q=>`<polygon points="${q[0]},${q[1]} ${q[2]},${q[3]} ${q[6]},${q[7]} ${q[4]},${q[5]}"/>`).join('');
  },
  panel(o){return h('section','sec',h('h2',null,'Redaction'),o.txt?h('p','cm-quote',o.txt):null,
    h('p','op-note','Marked, not yet removed. Choose Apply redactions to black it out and remove the text and pictures underneath.'));}
};
/* Mark text: drag across it, like the highlight tool; anywhere else (or with Mark area) a rectangle */
function redDown(e,hit,area){
  if(e.button!==0||!hit) return;
  e.preventDefault();
  if(TextEdit.on) TextEdit.done();
  getSelection()?.removeAllRanges();
  const v=hit.v,p=hit.p,P0={x:hit.x,y:hit.y},pin=pinAt(v,e);let x0=e.clientX,y0=e.clientY;
  let m=area?null:TextModel.peek(p),a=m?charAt(m.items,P0,0.8):null,mode=null,o=null,box=null,cov,ent=null;
  if(!area&&!m&&(p.src!=null||TextModel.has(p))) TextModel.get(p).then(mm=>{if(mm&&!mode){m=mm;a=charAt(m.items,P0,0.8);}});
  Drag.track(e,ev=>{({x:x0,y:y0}=pin());
    if(!mode){if(Math.hypot(ev.clientX-x0,ev.clientY-y0)<4) return;mode=a?'text':'area';if(mode==='text') cov=coveredOf(p,m);}
    if(mode==='text'){
      const Q=quadsOf(m.items,segsBetween(m.items,a,charAt(m.items,clientToNative(v,ev.clientX,ev.clientY))),cov);
      if(!Q.quads.length){if(o){o.q=[];paintObj(v,o);}return;}
      if(!o){History.push('Mark for redaction');ent=History.undo.at(-1);o={id:uid('o'),type:'redact',...redFromQuads(Q.quads,Q.lines),txt:Q.text.slice(0,500)};p.objs.push(o);syncObjs(v);}
      else Object.assign(o,redFromQuads(Q.quads,Q.lines),{txt:Q.text.slice(0,500)});
      paintObj(v,o);
    }else{
      if(!box){box=h('div','zbox redb');document.body.append(box);}
      Object.assign(box.style,{left:Math.min(x0,ev.clientX)+'px',top:Math.min(y0,ev.clientY)+'px',width:Math.abs(ev.clientX-x0)+'px',height:Math.abs(ev.clientY-y0)+'px'});
    }
  },()=>{
    if(mode==='text'&&o){
      if(!o.q.length){p.objs.splice(p.objs.indexOf(o),1);History.drop(ent);Viewer.refresh(p);return;}
      markDirty();Viewer.refresh(p);
    }else if(mode==='area'&&box){
      const r=box.getBoundingClientRect(),R=rotOf(p);
      box.remove();
      if(r.width<4||r.height<4||!App.pages.includes(p)) return;
      const C=clientToNative(v,r.left+r.width/2,r.top+r.height/2),w=r.width/App.z,hh=r.height/App.z;
      History.push('Mark for redaction');
      p.objs.push({id:uid('o'),type:'redact',x:C.x-w/2,y:C.y-hh/2,w,h:hh,rot:R?360-R:0});
      markDirty();Viewer.refresh(p);
    }
  },()=>{box?.remove();if(o) History.revert(ent);});
}
for(const [id,label,icon,key,area] of [['redtext','Mark text','redText','t',false],['redarea','Mark area','redArea','a',true]]){
  Tools.add({id,label,icon,key,
    enter(){status(area?'Drag to mark an area for redaction.':'Drag across text to mark it for redaction, or drag anywhere else to mark an area.');if(!area) for(const v of Viewer.views.values()) if(v.visible&&v.p.src!=null) TextModel.get(v.p);},
    leave(){status('');},
    down(e,hit){redDown(e,hit,area);}
  });
}

/* ===== Redaction drawing helpers =====
   Applying redactions is in streams.js (Redact.mark and Redact.apply there): marks become black boxes over the page's own
   content, which is rewritten in place, and the page is saved as a picture only when that can't be done. drawImgObj draws
   image objects onto the OCR canvas (ocr.js); fillQuads and drawFields burn the black boxes and the typed-in values into a
   page saved as a picture (save.js); the rest picks the picture's format. */
async function drawImgObj(x,o,S){
  const a=App.assets.get(o.asset);
  if(!a) return;
  const d=await decodeImg(a.blob);
  try{
    const W=d.img.naturalWidth,H=d.img.naturalHeight,cr=o.crop||{x:0,y:0,w:1,h:1};
    x.save();x.globalAlpha=o.opacity??1;if(blendOf(o)) x.globalCompositeOperation='multiply';
    x.translate((o.x+o.w/2)*S,(o.y+o.h/2)*S);x.rotate((o.rot||0)*D2R);x.scale(o.flipH?-1:1,o.flipV?-1:1);
    x.drawImage(d.img,cr.x*W,cr.y*H,cr.w*W,cr.h*H,-o.w/2*S,-o.h/2*S,o.w*S,o.h*S);
    x.restore();
  }finally{URL.revokeObjectURL(d.url);}
}
function fillQuads(x,quads,S){
  x.fillStyle='#000';
  for(const q of quads){x.beginPath();x.moveTo(q[0]*S,q[1]*S);x.lineTo(q[2]*S,q[3]*S);x.lineTo(q[6]*S,q[7]*S);x.lineTo(q[4]*S,q[5]*S);x.closePath();x.fill();}
}
/* Field values the user filled in, drawn into the page image */
async function drawFields(x,p,S){
  const m=await FieldModel.get(p);
  for(const f of m?.fields||[]){
    const k=fkey(p,f);
    if(!Object.hasOwn(App.fields,k)) continue;
    const v=App.fields[k];
    if(sameVal(v,f.orig)) continue;
    const X=f.x*S,Y=f.y*S,W=f.w*S,H=f.h*S;
    x.save();x.beginPath();x.rect(X,Y,W,H);x.clip();
    if(f.t==='check'||f.t==='radio'){
      const on=v===f.on;
      if(on!==(f.orig===f.on)){
        if(!on){x.fillStyle=f.bg||'#fff';x.fillRect(X,Y,W,H);}
        else{
          const s=Math.min(W,H)/24;
          x.translate(X+(W-24*s)/2,Y+(H-24*s)/2);x.scale(s,s);x.fillStyle=x.strokeStyle=f.color;
          if(f.t==='check'){x.lineWidth=3;x.lineCap=x.lineJoin='round';x.stroke(new Path2D('M5 12.5l4.5 4.5L19 7.5'));}
          else{x.beginPath();x.arc(12,12,5.5,0,7);x.fill();}
        }
      }
    }else{
      const s=f.t==='choice'?[].concat(v).map(z=>f.opts.find(o=>o.v===z)?.l??z).join(', '):String(v??'');
      if(!emptyVal(f.orig)){x.fillStyle=f.bg||'#fff';x.fillRect(X,Y,W,H);}
      const z=fieldSize(f,s)*S,lines=f.multi?s.split('\n'):[s];
      x.font=`${z}px ${ffam(f.font)}`;x.fillStyle=f.color;
      x.textAlign=['left','center','right'][f.align]||'left';
      const tx=f.align===1?X+W/2:f.align===2?X+W-2*S:X+2*S;
      if(f.multi){x.textBaseline='top';lines.forEach((L,i)=>x.fillText(L,tx,Y+2*S+i*z*1.15));}
      else{x.textBaseline='middle';x.fillText(s,tx,Y+H/2);}
    }
    x.restore();
  }
}
/* Pages of text stay PNG (crisp black boxes); pages full of photos become JPEG. Colors are counted coarsely,
   so the many grays of smoothed text don't look like a photo. */
function photoLike(c){
  const t=document.createElement('canvas');
  t.width=t.height=64;
  const x=t.getContext('2d');
  x.imageSmoothingEnabled=false;x.drawImage(c,0,0,64,64);
  const d=x.getImageData(0,0,64,64).data,seen=new Set();
  for(let i=0;i<d.length;i+=4){seen.add((d[i]>>4)<<8|(d[i+1]>>4)<<4|(d[i+2]>>4));if(seen.size>200) return true;}
  return false;
}
const Redact={
  count(){let n=0,pg=0;for(const p of App.pages){const k=p.objs.filter(o=>o.type==='redact').length;n+=k;if(k) pg++;}return {n,pg};},
  async markHits(){
    if(this.marking){Find.locked();return;}
    this.marking=true;
    if(Find.inp) Find.inp.readOnly=true;
    const C=new Map();/* the private copies of the PDFs, one per source (Find.exact) */
    let busy=false;
    try{
      /* the click's own context: a search that ends after the query, the options, the bar or the document changed marks nothing, and says so while the document
         is still the same one (the bar is locked and the field read-only meanwhile, but a script can still change the search) */
      const q=Find.inp.value.trim(),ko=JSON.stringify(Find.opt),id=App.docId,pg0=App.pages[0]?.id;
      const here=()=>App.docId===id&&(!!id||App.pages[0]?.id===pg0);
      const same=()=>!!Find.el&&!Find.el.hidden&&Find.inp.value.trim()===q&&JSON.stringify(Find.opt)===ko&&here();
      /* the busy status goes first: Busy.end clears the status line, where the message shows */
      const stop=msg=>{if(busy){Busy.end();busy=false;}flash(msg);};
      const searchChanged=()=>{if(here()) stop('The search changed. Mark the results again.');};
      if(!q||!same()) return;
      /* hits that may be out of date (after an undo, a move, an edit) are searched again first; every wait ends with the document (DocEnd) */
      const old=()=>Find.stale||Find.busy||Find.hits.some(x=>!App.pages.includes(x.p));
      /* then the marks are placed page by page from each page's own glyphs, and only when every page is done are they made. A drag in flight then is waited
         for: its own History entry must stay on top, or Esc couldn't take it back. Undone, it leaves the document as it was, and the marks are placed again
         (once); a drag that changed something ends like any other change. */
      for(let pass=0;;pass++){
        for(let k=0;k<3&&old();k++){if(await DocEnd.race(Find.run(true))===GONE) return;if(!same()){searchChanged();return;}}
        if(old()){stop('Still searching. Try again in a moment.');return;}
        const sg=Find.sgen|0,n=new Map(),base=App.pages.map(p=>JSON.stringify(p));
        for(const x of Find.hits) n.set(x.p,(n.get(x.p)||0)+1);
        const pages=App.pages.filter(p=>n.has(p)),H=[];
        const changed=p=>Find.stale||(Find.sgen|0)!==sg||!App.pages.includes(p)||Find.hits.filter(x=>x.p===p).length!==n.get(p);
        const again=()=>stop('The document changed. Mark the results again.');
        if(pages.length&&!busy){Busy.start('Placing the marks');busy=true;}
        for(let i=0;i<pages.length;i++){
          const p=pages[i];
          status(`Placing the marks: page ${i+1} of ${pages.length}`);
          const E=p.src!=null?await Find.exact(p,C):{};
          if(E===GONE) return;
          if(!same()){searchChanged();return;}
          if(changed(p)){again();return;}
          const L=await DocEnd.race(Find.pageHits(p,Find.inp.value,E));
          if(L===GONE) return;
          if(!same()){searchChanged();return;}
          /* a capped search (Find.CAP) lists only the first hits of its last page */
          const m=n.get(p);
          if(changed(p)||(Find.capped?L.length<m:L.length!==m)){again();return;}
          H.push(...L.slice(0,m));
        }
        if(Drag.cur){
          while(Drag.cur){if(await DocEnd.race(sleep(50))===GONE) return;if(!same()){searchChanged();return;}}
          if(pages.some(changed)){
            if(!pass&&App.pages.length===base.length&&App.pages.every((p,i)=>JSON.stringify(p)===base[i])) continue;
            again();return;
          }
        }
        this.markNow(H);
        return;
      }
    }finally{
      for(const c of C.values()) c.task.destroy().catch(()=>{});
      if(busy) Busy.end();
      this.marking=false;
      if(Find.inp) Find.inp.readOnly=false;
    }
  },
  /* The marks of the placed hits H. One placed from the drawn glyphs (mq) also keeps Find's own estimate (fq, fl): Find compares with it after Apply */
  markNow(H){
    if(!H.length){flash('No results');return;}
    History.push('Mark for redaction');
    const touched=new Set();
    for(const x of H){
      /* text found in an object you added is marked by its characters (ot: object, range, text): Apply cuts them out of it */
      if(x.objs?.length){
        if(x.pdf?.quads.length){const m=x.pdf.mq||x.pdf,e=x.pdf.mq?x.pdf:{};x.p.objs.push({id:uid('o'),type:'redact',...redFromQuads(m.quads,m.lines,e.quads,e.lines),txt:x.pdf.text.slice(0,500)});}
        for(const t of x.objs) x.p.objs.push({id:uid('o'),type:'redact',...redFromQuads(t.quads),txt:t.text.slice(0,500),ot:[t.id,t.a,t.b,t.text]});
      }else{const m=x.mq||x,e=x.mq?x:{};x.p.objs.push({id:uid('o'),type:'redact',...redFromQuads(m.quads,m.lines,e.quads,e.lines),txt:x.text.slice(0,500),...(x.an&&x.lines?.length===1?{an:x.an}:{})});}
      touched.add(x.p);
    }
    for(const p of touched) Viewer.refresh(p);
    markDirty();
    toast(`Marked ${plural(H.length,'result')} for redaction. Choose Apply redactions to remove ${H.length===1?'it':'them'}.`);
  }
};

/* ===== Remove hidden information ===== */
App.clean={};
{
  const snap0=History.snap,rest0=History.restore;
  History.snap=label=>({...snap0(label),clean:JSON.stringify(App.clean)});
  History.restore=s=>{App.clean=s.clean?JSON.parse(s.clean):{};const r0=Find.restoring;Find.restoring=true;try{rest0(s);}finally{Find.restoring=r0;}};
  const by0=FileCm.byPage.bind(FileCm);
  FileCm.byPage=()=>App.clean.annots?new Map():by0();
}
async function hiddenInfo(){
  if(!App.pages.length) return;
  const srcs=[...new Set(App.pages.map(p=>p.src).filter(s=>s!=null))].map(id=>App.sources.get(id)).filter(Boolean);
  Busy.start('Looking for hidden information');
  let att=0,js=0;
  try{
    for(const s of srcs){
      try{att+=Object.keys(await s.pdf.getAttachments()||{}).length;}catch(e){}
      try{js+=((await s.pdf.getJavaScript())||[]).length;}catch(e){}
    }
    await FileCm.load();
  }finally{Busy.end();}
  const meta=META.filter(([k])=>String(App.meta[k]||'').trim()).length+(srcs.some(s=>s.meta?.info?.Creator||s.meta?.info?.Producer||s.meta?.metadata)?1:0);
  const ours=App.pages.reduce((n,p)=>n+p.objs.filter(o=>o.ann).length,0),theirs=App.clean.annots?0:FileCm.list.filter(e=>!(App.clean.gone||[]).some(x=>x.id===e.id)).length,bm=App.outline.length;
  const rows=[['meta','Document properties and metadata',meta?'Title, author, creator app and similar details':'None found',meta],
    ['bm','Bookmarks',bm?plural(bm,'bookmark'):'None',bm],['ours','Comments you added',ours?plural(ours,'comment'):'None',ours],
    ['annots','Comments already in the file',theirs?plural(theirs,'comment'):'None',theirs],['files','Attached files',att?plural(att,'attachment'):'None',att],
    ['js','Scripts (JavaScript)',js?plural(js,'script'):'None',js]];
  const boxes={},body=h('div','hid-list',h('p','op-note','Choose what to take out. Items marked “when saved” are left out of the PDF you save.'),
    ...rows.map(([k,label,detail,n])=>{
      boxes[k]=h('input',{type:'checkbox',checked:!!n,disabled:!n||null});
      return h('label','chk hid-row',boxes[k],h('span',null,h('b',null,label),h('span','op-note',detail+(n&&['annots','files','js'].includes(k)?' (when saved)':''))));
    }));
  const ok=await Dialog.open({title:'Remove hidden information',body,actions:[{label:'Cancel',value:false},{label:'Remove',kind:'danger',value:true}]});
  if(!ok) return;
  const pick=k=>boxes[k].checked&&!boxes[k].disabled;
  if(!rows.some(([k])=>pick(k))) return;
  History.push('Remove hidden information');
  if(pick('meta')){for(const [k] of META) App.meta[k]='';App.clean.meta=true;DocPanel.update?.();}
  if(pick('bm')) App.outline=[];
  if(pick('ours')) for(const p of App.pages) if(p.objs.some(o=>o.ann)){p.objs=p.objs.filter(o=>!o.ann);Viewer.refresh(p);}
  for(const k of ['annots','files','js']) if(pick(k)) App.clean[k]=true;
  markDirty();Sel.prune();Overlay.update();Outline.render();DocPanel.update();CmList.render();
  toast('Hidden information removed');
}
Actions.add({id:'findred',label:'Find text',icon:'find',kbd:`${MOD}F`,run:()=>Find.open()});
Actions.add({id:'applyred',label:'Apply redactions',icon:'redApply',run:()=>Redact.apply()});
Actions.add({id:'hiddeninfo',label:'Remove hidden info',icon:'clean',run:()=>hiddenInfo()});
group('redact').items=['redtext','redarea','|','findred','applyred','hiddeninfo'];
group('redact').note='';
bus.on('group',id=>{if(id==='redact'&&App.pages.length) flash('Mark text or areas, then choose Apply redactions to remove them for good.');});
bus.on('reset',()=>{App.clean={};});
