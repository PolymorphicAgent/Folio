/* Font matching by appearance (v1.7.0). Renders a few characters of a PDF font, compares them pixel by pixel with each candidate font and ranks the candidates.
   This part holds the pure math (the block below, unit-tested); the browser part (samples, candidates, runs, applying) follows it in later commits. */

/* ===== Font matching (pure, unit-tested) =====
   A tile is a square Float32Array of coverage (0 to 1), FM_N pixels a side: one glyph at 64 px per em, the origin 16 px from the left and the baseline 72 px from the top.
   A sample is {ch, t, w}: the character, its tile and its advance in em (0 = unknown). A candidate's sample is the same, with t null when the font lacks the character. */
const FM_N=96,FM_EM=64,FM_OX=16,FM_OY=72;
const FM_BLUR_R=1;                 // the blur's radius: a 3 x 3 box
const FM_SHIFT=2;                  // the offset search: +-2 px each way
const FM_W_JAC=0.85,FM_W_ADV=0.15; // the share of the glyph overlap and of the advances in a candidate's score
const FM_INK_MIN=4;                // a PDF tile with less ink than this (in full pixels) is not a sample: no outline to compare
const FM_COARSE_N=16,FM_COARSE_ABOVE=60,FM_COARSE_KEEP=30;
/* The words for a percent, and the floor under which nothing is applied by itself. Set from the measured scores of the test fixtures (docs/decisions.md, "Font matching"). */
const FM_WORDS=[[0.83,'very close'],[0.74,'close'],[0.45,'similar']];
const FM_FLOOR=0.45;
/* Characters whose shapes tell fonts apart, in the order a sample picks them; the rest follow. */
const FM_TELLING='gRetkyMQ2aGfJ&rWKS';
const fmSide=t=>Math.round(Math.sqrt(t.length));
/* A font's key: its base name without the subset tag (ABCDEF+). '' when it has no name. */
const fmKey=name=>{
  if(typeof name!=='string') return '';
  const s=name.trim().replace(/^[A-Z]{6}\+/,'');
  return s;
};
/* Up to n distinct characters of `have` (a string, array or Set), the telling ones first, then the others by code point. `skip(ch)` drops characters (picture-shaped ones); spaces and controls never count. */
const fmPick=(have,n,skip)=>{
  const set=new Set();
  for(const ch of (typeof have==='string'?Array.from(have):Array.from(have||[]))){
    if(typeof ch!=='string'||!ch||/^[\s\u0000-\u001f\u007f-\u009f\u00ad\u200b-\u200f\u2028-\u202f\u2060\ufeff]$/.test(ch)) continue;
    if(Array.from(ch).length!==1||(skip&&skip(ch))) continue;
    set.add(ch);
  }
  const out=[];
  for(const ch of FM_TELLING) if(set.has(ch)){out.push(ch);set.delete(ch);}
  const rest=[...set].sort((a,b)=>a.codePointAt(0)-b.codePointAt(0));
  return out.concat(rest).slice(0,Math.max(0,n|0));
};
/* A 3 x 3 box blur (zero outside the tile); the sum of the coverage stays the same. */
const fmBlur=t=>{
  const n=fmSide(t),r=FM_BLUR_R,k=1/(2*r+1),tmp=new Float32Array(t.length),o=new Float32Array(t.length);
  for(let y=0;y<n;y++) for(let x=0;x<n;x++){let s=0;for(let d=-r;d<=r;d++){const xx=x+d;if(xx>=0&&xx<n) s+=t[y*n+xx];}tmp[y*n+x]=s*k;}
  for(let y=0;y<n;y++) for(let x=0;x<n;x++){let s=0;for(let d=-r;d<=r;d++){const yy=y+d;if(yy>=0&&yy<n) s+=tmp[yy*n+x];}o[y*n+x]=s*k;}
  return o;
};
const fmSum=t=>{let s=0;for(let i=0;i<t.length;i++) s+=t[i];return s;};
const fmInk=fmSum;
/* The box of a tile's ink, [x0,y0,x1,y1] inclusive, or null. */
const fmBox=(t,th=0.01)=>{
  const n=fmSide(t);let x0=n,y0=n,x1=-1,y1=-1;
  for(let y=0;y<n;y++) for(let x=0;x<n;x++) if(t[y*n+x]>th){if(x<x0)x0=x;if(x>x1)x1=x;if(y<y0)y0=y;if(y>y1)y1=y;}
  return x1<0?null:[x0,y0,x1,y1];
};
/* The weighted Jaccard (sum of the minimums over the sum of the maximums) of two tiles, at the best offset of b within +-r px. 0 when either has no ink. */
const fmJaccard=(a,b,r=FM_SHIFT)=>{
  const n=fmSide(a),A=fmBox(a),B=fmBox(b);
  if(!A||!B) return 0;
  const sa=fmSum(a),sb=fmSum(b);let best=0;
  for(let dy=-r;dy<=r;dy++) for(let dx=-r;dx<=r;dx++){
    const y0=Math.max(A[1],B[1]+dy,0),y1=Math.min(A[3],B[3]+dy,n-1),x0=Math.max(A[0],B[0]+dx,0),x1=Math.min(A[2],B[2]+dx,n-1);
    let m=0;
    for(let y=y0;y<=y1;y++){const ra=y*n,rb=(y-dy)*n-dx;for(let x=x0;x<=x1;x++){const u=a[ra+x],v=b[rb+x];m+=u<v?u:v;}}
    const j=m/(sa+sb-m);
    if(j>best) best=j;
  }
  return best;
};
/* The samples with enough ink in the PDF's tile, as {ch,t,w} in the same order. */
const fmLive=samples=>samples.filter(s=>s&&s.t&&fmInk(s.t)>=FM_INK_MIN);
/* A candidate's score against the PDF's samples (both lists blurred already, equally long, in the same letters).
   85% the mean overlap of the glyphs, 15% the advances (when the PDF font gives them: 1 - |sum p - sum c| / max). A letter the candidate lacks (t null) scores 0 and counts its advance as 0.
   Returns {score, worst, per}; worst is the lowest sample's score. */
const fmScore=(P,C)=>{
  const per=[];let sp=0,sc=0,hasW=false;
  for(let i=0;i<P.length;i++){
    const c=C[i];
    per.push(c&&c.t?fmJaccard(P[i].t,c.t):0);
    if(P[i].w>0){hasW=true;sp+=P[i].w;sc+=c&&c.w>0?c.w:0;}
  }
  const mean=per.length?per.reduce((a,b)=>a+b,0)/per.length:0,mx=Math.max(sp,sc);
  const score=hasW&&mx>0?FM_W_JAC*mean+FM_W_ADV*(1-Math.abs(sp-sc)/mx):mean;
  return {score,worst:per.length?Math.min(...per):0,per};
};
/* The best n rows of [{id,score,worst}]: highest score first, equal scores (within 1e-6) by the better worst sample, then in the given order.
   `ok` is false when even the best is under the floor (nothing to apply by itself; the rows may still be listed). */
const fmRank=(rows,n,floor=FM_FLOOR)=>{
  const s=rows.map((r,i)=>({r,i})).sort((a,b)=>{
    const d=b.r.score-a.r.score;
    if(Math.abs(d)>1e-6) return d;
    const w=b.r.worst-a.r.worst;
    return Math.abs(w)>1e-9?w:a.i-b.i;
  }).map(x=>x.r).slice(0,Math.max(0,n|0));
  return {rows:s,ok:s.length>0&&s[0].score>=floor};
};
/* A tile shrunk to FM_COARSE_N x FM_COARSE_N by averaging, for the first pass over many candidates. */
const fmShrink=(t,m=FM_COARSE_N)=>{
  const n=fmSide(t),f=n/m,o=new Float32Array(m*m);
  for(let y=0;y<n;y++) for(let x=0;x<n;x++) o[Math.min(m-1,Math.floor(y/f))*m+Math.min(m-1,Math.floor(x/f))]+=t[y*n+x];
  for(let i=0;i<o.length;i++) o[i]/=f*f;
  return o;
};
/* Which candidates to score in full. P is the PDF's tiles, C a list of candidates, each a list of tiles (null where it lacks the letter). With no more than `limit`
   candidates all of them (their indices in order); otherwise the `keep` with the best coarse overlap (no offset: the 16 x 16 tiles are blurred by the shrinking), best first. */
const fmCoarse=(P,C,keep=FM_COARSE_KEEP,limit=FM_COARSE_ABOVE)=>{
  if(C.length<=limit) return C.map((_,i)=>i);
  const sp=P.map(t=>fmShrink(t)),sums=sp.map(fmSum);
  const sc=C.map((tiles,i)=>{
    let tot=0;
    for(let k=0;k<sp.length;k++){
      const t=tiles[k];if(!t) continue;
      const c=fmShrink(t),a=sp[k];let m=0;
      for(let j=0;j<c.length;j++) m+=Math.min(a[j],c[j]);
      const u=sums[k]+fmSum(c)-m;
      tot+=u>0?m/u:0;
    }
    return {i,s:tot/Math.max(1,sp.length)};
  });
  sc.sort((a,b)=>b.s-a.s||a.i-b.i);
  return sc.slice(0,keep).map(x=>x.i);
};
/* The word for a score: very close, close or similar; '' under the floor. */
const fmWord=s=>{const p=fmPct(s)/100;for(const [t,w] of FM_WORDS) if(p>=t) return w;return '';};/* decided on the percent shown, so "74% similar" never says "similar" under a word's own start */
/* The percent shown for a score. */
const fmPct=s=>Math.round(Math.max(0,Math.min(1,s))*100);
/* A FontFace's unicodeRange ("U+0-FF, U+131, U+4??") as [[lo,hi],...]; the default "U+0-10FFFF" contains everything. */
const fmRange=str=>{
  const out=[];
  for(const part of String(str==null?'U+0-10FFFF':str).split(',')){
    const m=/^\s*U\+([0-9a-f?]+)(?:-([0-9a-f]+))?\s*$/i.exec(part);
    if(!m) continue;
    const a=m[1];
    if(a.includes('?')) out.push([parseInt(a.replace(/\?/g,'0'),16),parseInt(a.replace(/\?/g,'F'),16)]);
    else out.push([parseInt(a,16),m[2]?parseInt(m[2],16):parseInt(a,16)]);
  }
  return out;
};
/* Whether a code point is in the ranges fmRange returns */
const fmInRange=(ranges,cp)=>ranges.some(r=>cp>=r[0]&&cp<=r[1]);
/* ---- Installed fonts (v1.7.1) ---- */
/* The families Folio's own candidates cover (the run compared them already) */
const FM_OWN=['arimo','tinos','cousine','carlito','caladea'];
/* The browser's list of installed fonts (Local Font Access: {postscriptName, fullName, family}) as [{ps, full, fam, fd}] in its order (fd: the entry, for blob()). Dropped: no PostScript name, a repeat of one (by normalised
   PostScript name, then by full name), Folio's own families, and the fonts `have` lists (PostScript names of Your fonts). */
const fmInstList=(list,have=[])=>{
  const ps0=new Set(Array.from(have||[],sfPs)),seen=new Set(),full=new Set(),out=[];
  for(const e of list||[]){
    const ps=sfPs(e?.postscriptName);
    if(!ps||seen.has(ps)||ps0.has(ps)||FM_OWN.includes(sfKey(e.family))) continue;
    const fn=String(e.fullName??'');
    if(fn&&full.has(fn)) continue;
    seen.add(ps);if(fn) full.add(fn);
    out.push({ps,full:fn||ps,fam:String(e.family??''),fd:e});
  }
  return out;
};
/* How well an installed face's names say it is the PDF font (key: the PDF font's name): 2 when its PostScript or full name is that name, 1 when its family is part of it, else 0. For ties. */
const fmInstPref=(key,it)=>{
  const k=sfKey(key),f=sfKey(it?.fam);
  if(!k) return 0;
  if(sfKey(it?.ps)===k||sfKey(it?.full)===k) return 2;
  return f&&k.includes(f)?1:0;
};
/* The running best n (15) of an installed-fonts search: `top` (best first) with `row` ({score,worst,pref}) put in its place. Returns {top, out}: the new list, and the rows no longer in it (the row itself when it
   didn't make it, one pushed off the end, or the loser of a tie). Rows whose score and worst are equal within 1e-9 are the same look (variable fonts' named instances, clones): the higher pref stays, then the earlier.
   The winner of a tie comes back as a new object with `alts` (the losers' {ps,full,fam,fd,pref} from their `inst`, then the losers' own alts, then the winner's earlier ones, sorted by pref, best first, otherwise in order):
   names that draw the same face, for a file that doesn't answer to the winner's own (a variable font's default instance). Never changes `top` or the rows. */
const fmInstTop=(top,row,n=15)=>{
  const list=top.slice(),out=[],eq=(a,b)=>Math.abs(a-b)<=1e-9,pf=r=>r.pref||0;
  const k=list.findIndex(r=>eq(r.score,row.score)&&eq(r.worst,row.worst));
  if(k>=0){
    const old=list[k],win=pf(row)>pf(old)?row:old,lose=win===row?old:row;
    const li=lose.inst||{},al=[{ps:li.ps,full:li.full,fam:li.fam,fd:li.fd,pref:pf(lose)},...(lose.alts||[]),...(win.alts||[])];
    al.sort((a,b)=>(b.pref||0)-(a.pref||0));
    out.push(lose);
    list[k]={...win,alts:al};
    return {top:list,out};
  }
  let at=list.findIndex(r=>r.score<row.score||(eq(r.score,row.score)&&r.worst<row.worst));
  if(at<0) at=list.length;
  list.splice(at,0,row);
  while(list.length>Math.max(0,n)) out.push(list.pop());
  return {top:list,out};
};
/* The FontFace source of an installed face: local() by the browser's own PostScript name (fd.postscriptName; `ps` is normalised, which Chromium's local() doesn't match: "Microsoft Himalaya"), then by the full name when it differs.
   Names are escaped to stay inside one string. */
const fmInstSrc=it=>{
  const q=x=>'local("'+String(x).replace(/[\\"]/g,'\\$&')+'")',raw=String(it?.fd?.postscriptName||it?.ps||''),full=String(it?.full||'');
  return q(raw)+(full&&full!==raw?', '+q(full):'');
};
/* Whether Your fonts would take a face (sfInfo's answer): outlines Folio uses (glyf, or CFF; not CFF2 alone), a licence that allows embedding, and not a bitmap-only font */
const fmInstOk=I=>!!I&&!!(I.glyf||I.cff)&&!!I.embed&&!I.bitmap;
/* ===== end of font matching ===== */

/* ===== The browser part: samples, candidates, runs and the cache =====
   A run draws up to 8 characters of a PDF font the way PDF.js draws them (FontMatch.samples), draws the same characters in each candidate font (FontMatch.cands), scores and
   ranks the candidates (the pure block above) in slices, and keeps the result for the session (FontMatch.cache, docId|key). Applying a result is a later part (FontMatch.deliver). */
const STD_OF={arimo:'sans',tinos:'serif',cousine:'mono'};/* a candidate's id to the standard family (o.font) it stands for */
/* An object as text with its keys in order: a property deleted and added again moves, which is no change */
const canon=v=>JSON.stringify(v,(k,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.keys(x).sort().map(n=>[n,x[n]])):x);
const FontMatch={
  cache:new Map(),/* docId|key -> {key, rows:[{id,c,b,i,score,worst}], ok, n (samples), letters, ms}; session state, not document state */
  runs:new Map(),/* docId|key -> the run in progress: {ck,docId,key,gen,font,I,src,ln,pid,waiting:[[docId,objId]],done (a promise of the result, which resolves when the scoring is done even while held)} */
  gen:0,/* bumped when the candidates change (UserFonts.changed): older runs drop their results */
  hold:false,held:[],/* for the tests: with hold on, a finished run's result waits for release() */
  ctiles:new Map(),gcov:new Map(),
  inst:new Map(),/* docId|key -> {rows,n,of,left,gen}: the last installed-fonts search of a PDF font, kept for the session (the rows own their faces); session state, not document state */
  instShown:new Set(),/* the FontFaces of the installed rows an open font dialog shows */
  instRun:null,/* the search in progress (a promise of its result), else null */
  instLoadMs:3000,instConc:6,instDelay:0,/* a face's load time limit, how many faces load ahead of the one compared, and a wait before each load (a test hook) */
  instK:0,probe:null,
  loadMs:5000,/* how long a candidate's face may take to load before the result counts as partial (the tests shorten it) */
  cv:null,
  ctx(){
    if(!this.cv){this.cv=document.createElement('canvas');this.cv.width=this.cv.height=FM_N;this.c2=this.cv.getContext('2d',{willReadFrequently:true});}
    return this.c2;
  },
  /* One glyph alone in a 96 x 96 tile: coverage 0 to 1, the origin FM_OX from the left and the baseline FM_OY from the top */
  tile(ch,font){
    const c=this.ctx();
    c.clearRect(0,0,FM_N,FM_N);
    c.font=font;c.textBaseline='alphabetic';c.fillStyle='#000';
    c.fillText(ch,FM_OX,FM_OY);
    const d=c.getImageData(0,0,FM_N,FM_N).data,t=new Float32Array(FM_N*FM_N);
    for(let i=0;i<t.length;i++) t[i]=d[i*4+3]/255;
    return t;
  },
  /* Whether a face of this family has finished loading (PDF.js's FontFaces are in document.fonts until its document is destroyed) */
  faceLoaded(family){
    let ok=false;
    try{document.fonts.forEach(f=>{if(!ok&&f.status==='loaded'&&String(f.family).replace(/^["']|["']$/g,'')===family) ok=true;});}catch(e){}
    return ok;
  },
  /* The text of a font on the pages of its source (this page's first), for the letters of a font pfMake can't read */
  textOf(src,ln,pid){
    let s='';
    const ps=App.pages.filter(q=>q.src===src).sort((a,b)=>(b.id===pid)-(a.id===pid));
    for(const q of ps){const m=TextModel.peek(q);if(m) for(const it of m.items) if(it.font===ln) s+=it.str;}
    return s;
  },
  /* The PDF's samples [{ch,t (raw coverage),w (advance in em, 0 = unknown)}] drawn as PDF.js's CanvasGraphics.setFont draws them; null when the font can't be sampled
     (Type3, a CMap pfMake can't read, a font that isn't embedded and has no system font, or a face that isn't loaded). font: PDF.js's font object, I: PdfFonts.load's result. */
  canSample(font,I){
    if(!font||font.isType3Font||font.vertical) return false;
    const sys=font.systemFontInfo,fam=I?font.loadedName:sys?.loadedName;
    return !(!I&&!sys||!fam||!this.faceLoaded(fam));
  },
  samples(font,I,have,n=10){
    if(!this.canSample(font,I)) return null;
    const sys=font.systemFontInfo;
    const bold=font.black?(font.bold?'bolder':'bold'):(font.bold?'bold':'normal'),ital=font.italic?'italic':'normal';
    const face=`${ital} ${bold} ${FM_EM}px ${sys?.css||`"${font.loadedName}", ${font.fallbackName}`}`;
    const chars=fmPick(I?[...I.map.keys()]:have,n,picShaped);
    let inv=null;
    const adv=ch=>{
      if(I) return I.map.get(ch)?.w||0;
      if(!inv){
        inv=new Map();
        const tu=font.toUnicode,T=tu?._map||tu;
        if(T) for(const k of Object.keys(T)){const u=T[k];if(typeof u==='string'&&!inv.has(u)) inv.set(u,+k);}
      }
      const code=inv.get(ch);
      if(code==null) return 0;
      const w=+((font.widths?.[code])??font.defaultWidth);
      return w>0?w/1000:0;
    };
    return chars.map(ch=>({ch,t:this.tile(I?I.map.get(ch).f:ch,face),w:adv(ch)}));
  },
  /* A candidate's name as the menus call it: Sans, Serif and Mono for the standard families, then Carlito, Caladea or the user's family; its style follows */
  name(c,b,i){
    const f=c==='arimo'?'Sans':c==='tinos'?'Serif':c==='cousine'?'Mono':TWINS[c]?.name||c;
    return f+(b&&i?' Bold Italic':b?' Bold':i?' Italic':'');
  },
  /* A candidate's CSS family, for a row's preview */
  css(c){return c==='arimo'?'"Arimo"':c==='tinos'?'"Tinos"':c==='cousine'?'"Cousine"':TWINS[c]?.css||'sans-serif';},
  /* Whether a match is what the edit shows now */
  isCur(o,m){
    const std=STD_OF[m.c];
    return !!m.b===!!o.bold&&!!m.i===!!o.italic&&(std?!o.pf&&!o.tw&&(o.font||'sans')===std:!o.pf&&o.tw===m.c);
  },
  /* Whether a Google family really has a character: one of its faces in this weight and style declares the code point in its unicodeRange, and in that face the width is the same in front of three different
     generic fallbacks. Once the face is loaded, the width in the candidate's own style is the same in front of serif, sans-serif and monospace; a letter the face lacks falls back and measures differently, except in scripts
     where all three generics fall back to one system font (CJK, Hangul, arrows), which is why the unicodeRange test comes first. Null while the face isn't loaded yet (nothing is stored then). */
  gHas(x,ch){
    const k=x.id+'|'+ch;
    let v=this.gcov.get(k);
    if(v!==undefined) return v;
    const cp=ch.codePointAt(0),wt=x.b?700:400,st=x.i?'italic':'normal';
    let any=false,loaded=false;
    try{document.fonts.forEach(f=>{
      if(String(f.family).replace(/^["']|["']$/g,'')!==x.fam||(f.style||'normal')!==st) return;
      const ws=String(f.weight||'400').split(/\s+/).map(Number),lo=ws[0],hi=ws[ws.length-1];
      if(!(wt>=lo&&wt<=hi)||!fmInRange(fmRange(f.unicodeRange),cp)) return;
      any=true;if(f.status==='loaded') loaded=true;
    });}catch(e){}
    if(!any) v=false;
    else if(!loaded) return null;
    else{
      const c=this.ctx(),w=g=>{c.font=`${x.spec}, ${g}`;return c.measureText(ch).width;};
      v=w('serif')===w('sans-serif')&&w('serif')===w('monospace');
    }
    this.gcov.set(k,v);
    return v;
  },
  /* The candidates [{id,c,b,i,fam,spec,T}] with their faces loaded for these letters: the Google families of the page, the bundled twins and the user's fonts, each in the styles it really has.
     A face that doesn't load (Google Fonts offline) drops out. */
  async cands(letters){
    const L=[];
    const add=(c,b,i,fam,spec,T)=>L.push({id:c+(b?'-b':'')+(i?'-i':''),c,b,i,fam,spec:`${i?'italic':'normal'} ${b?700:400} ${FM_EM}px ${spec}`,T,
      load:`${i?'italic':'normal'} ${b?700:400} ${FM_EM}px ${spec}`});
    for(const [c,fam] of [['arimo','Arimo'],['tinos','Tinos'],['cousine','Cousine']]) for(const st of ['r','b','i','bi']) add(c,st.includes('b'),st.includes('i'),fam,`"${fam}"`,null);
    for(const k of Object.keys(TWINS)){
      const own=TWINS[k].user?UserFonts.list.filter(x=>'u:'+x.key===k):null;
      for(const st of ['r','b','i','bi']){
        if(own?!own.some(x=>x.st===st):!TWIN_DATA[k]?.[st]) continue;
        const T=Twin.get(k,st.includes('b'),st.includes('i'));
        if(T&&T.st===st) add(k,st.includes('b'),st.includes('i'),TWINS[k].css.replace(/"/g,''),TWINS[k].css,T);
      }
    }
    const text=letters.join('');
    let partial=false;
    const ok=await Promise.all(L.map(async x=>{
      try{
        const r=await Promise.race([document.fonts.load(x.load,text),sleep(this.loadMs).then(()=>null)]);
        if(r===null){partial=true;return false;}/* too slow, not missing: the result is not kept */
        return r.some(f=>String(f.family).replace(/^["']|["']$/g,'')===x.fam&&f.status==='loaded');
      }catch(e){return false;}
    }));
    const X=L.filter((_,i)=>ok[i]);
    X.partial=partial;
    return X;
  },
  /* A candidate's blurred sample of a character, or {t:null,w:0} when it lacks it */
  ctile(x,ch){
    const k=this.gen+'|'+x.id+'|'+ch;
    let v=this.ctiles.get(k);
    if(v) return v;
    const cp=ch.codePointAt(0);
    if(x.T){
      const g=x.T.t.map.get(cp);
      v=g==null?{ch,t:null,w:0}:{ch,t:fmBlur(this.tile(ch,x.spec)),w:x.T.t.adv[g]/x.T.t.upm};
    }else if(!this.gHas(x,ch)){
      v={ch,t:null,w:0};
      if(this.gHas(x,ch)===null) return v;/* the face isn't loaded yet: not recorded */
    }else{const t=this.tile(ch,x.spec);v={ch,t:fmBlur(t),w:this.ctx().measureText(ch).width/FM_EM};}
    if(this.ctiles.size>6000) this.ctiles.clear();
    this.ctiles.set(k,v);
    return v;
  },
  /* A document's session state is dropped with the candidates: UserFonts.changed */
  reset(){
    this.gen++;this.pend.clear();this.cache.clear();this.ctiles.clear();this.gcov.clear();
    {const ff=[];for(const e of this.inst.values()) for(const r of e.rows) ff.push(r.inst.ff);this.inst.clear();this.instDrop(ff);}/* a dialog still showing them keeps them until it closes */
    /* a run in progress would drop its result (older generation) and leave its edits without a match: it restarts under the new one */
    for(const r of [...this.runs.values()]){const n=this.startRun(r.docId,r.key,r.font,r.src,r.ln,null,r.pid,r.I);n.waiting=r.waiting.slice();}
  },
  /* ---- Installed fonts (v1.7.1) ---- */
  /* "Folio Probe" (sfProbe), loaded once: the only fallback behind an installed face, so a character it lacks measures exactly 3 em. False when it can't load. */
  probeLoad(){
    if(!this.probe) this.probe=(async()=>{
      const ff=new FontFace('Folio Probe',sfProbe());
      document.fonts.add(ff);
      await ff.load();
      return true;
    })().catch(()=>{console.warn('Folio: installed fonts');this.probe=null;return false;});
    return this.probe;
  },
  /* Whether an installed face (its FontFace family) has a character */
  instHas(fam,ch){
    const w=this.ctx();
    w.font=`normal 400 ${FM_EM}px "${fam}", "Folio Probe"`;
    return w.measureText(ch).width<3*FM_EM-0.5;
  },
  /* A face's blurred samples of the PDF's letters (t null where it lacks one) */
  instTiles(fam,letters){
    const f=`normal 400 ${FM_EM}px "${fam}", "Folio Probe"`;
    return letters.map(ch=>{
      if(!this.instHas(fam,ch)) return {ch,t:null,w:0};
      const t=fmBlur(this.tile(ch,f));
      return {ch,t,w:this.ctx().measureText(ch).width/FM_EM};
    });
  },
  /* The faces nobody needs any more are taken out of document.fonts: a face stays while a cached search or an open dialog holds it */
  instDrop(faces){
    const keep=new Set(this.instShown);
    for(const e of this.inst.values()) for(const r of e.rows) keep.add(r.inst.ff);
    for(const ff of faces) if(ff&&!keep.has(ff)){try{document.fonts.delete(ff);}catch(e){}}
  },
  /* Searches of documents that are no longer open are forgotten */
  instPrune(){
    const gone=[];
    for(const [k,e] of [...this.inst]){const d=k.slice(0,k.indexOf('|'));if(!this.open(d)){this.inst.delete(k);for(const r of e.rows) gone.push(r.inst.ff);}}
    if(gone.length) this.instDrop(gone);
  },
  /* A finished search (searchInstalled's answer) as the session's entry for that PDF font; the old entry's faces go. False (and its faces go) when the candidates changed since. */
  instKeep(ck,out){
    const old=this.inst.get(ck),mine=out.rows.map(r=>r.inst.ff);
    if(out.gen!==this.gen||!this.open(ck.slice(0,ck.indexOf('|')))){this.instDrop(mine);return false;}
    this.inst.set(ck,out);
    if(old) this.instDrop(old.rows.map(r=>r.inst.ff).filter(f=>!mine.includes(f)));
    return true;
  },
  /* The names of installed faces a dialog shows or uses go to the report scrub (Feedback.fonts) */
  instNames(rows){for(const r of rows||[]) for(const n of [r.inst?.full,r.inst?.fam,r.inst?.ps]) if(n) Feedback.fonts.add(String(n));},
  /* Compares the PDF's letters (res.P) with each installed face of `list` (fmInstList's rows): every face is registered at 400 normal as a local() FontFace and drawn at once, scored, and kept only while it is in the best 15.
     The best 10 files are then read and checked for embedding; up to 5 that Your fonts would take are the answer, {rows, n (compared), of, left (refused), gen}. o: {step({n,of}), stop() (true ends the search early),
     live() (false when the dialog has closed)}. Null when the candidates changed or the dialog closed. No font name goes into a message or a log. */
  searchInstalled(res,list,o={}){
    const p=this.instSearch(res,list,o);
    this.instRun=p;
    p.then(()=>{if(this.instRun===p) this.instRun=null;});
    return p;
  },
  async instSearch(res,list,o){
    const gen=this.gen,step=o.step||(()=>{}),stop=o.stop||(()=>false),live=o.live||(()=>true),of=list.length,own=new Set(),jobs=[];
    let top=[],n=0,ended=false,result=null;
    const alive=()=>this.gen===gen&&live()!==false;
    const kill=ff=>{if(!ff) return;own.delete(ff);try{document.fonts.delete(ff);}catch(e){}};
    try{
      this.instPrune();
      if(!res?.P?.length||!await this.probeLoad()||!alive()) return null;
      const start=i=>{
        if(i>=of||jobs[i]) return;
        const it=list[i],fam='Folio I '+(++this.instK);
        jobs[i]=(async()=>{
          let ff=null;
          try{
            await sleep(this.instDelay);await sleep(0);
            if(ended||stop()||!alive()) return null;
            ff=new FontFace(fam,fmInstSrc(it),{weight:'400',style:'normal'});
            own.add(ff);document.fonts.add(ff);
            const ok=await Promise.race([ff.load().then(()=>true),sleep(this.instLoadMs).then(()=>false)]);
            if(ok&&!ended) return {ff,fam};
          }catch(e){}
          kill(ff);
          return null;
        })();
      };
      for(let i=0;i<Math.min(of,Math.max(1,this.instConc));i++) start(i);
      let t1=performance.now();
      for(let i=0;i<of;i++){
        if(stop()) break;
        if(!alive()) return null;
        const f=await jobs[i];
        start(i+Math.max(1,this.instConc));
        if(!alive()) return null;
        n=i+1;
        if(f){
          const s=fmScore(res.P,this.instTiles(f.fam,res.letters));
          const it=list[i];
          if(s.score>0){
            const row={id:'i:'+it.ps,c:'i:'+it.ps,b:false,i:false,score:s.score,worst:s.worst,pref:fmInstPref(res.key,it),inst:{ps:it.ps,full:it.full,fam:it.fam,face:f.fam,ff:f.ff,fd:it.fd,cff:false}};
            const R=fmInstTop(top,row);
            top=R.top;
            for(const g of R.out) kill(g.inst.ff);
          }else kill(f.ff);
        }
        step({n,of});
        if(performance.now()-t1>16){await sleep(0);t1=performance.now();}
      }
      ended=true;
      if(!alive()) return null;
      const allowed=[];
      let left=0,reads=0;
      for(const row of top){
        if(allowed.length>=5||reads>=10) break;
        if(!alive()) return null;
        reads++;
        try{
          const bytes=new Uint8Array(await(await row.inst.fd.blob()).arrayBuffer());
          let face=sfFaceFor(bytes,row.inst.ps);
          if(!face) for(const a of row.alts||[]){/* a tie draws one face: the same file may answer to an alternate's name (a variable font's default instance) */
            face=a.ps?sfFaceFor(bytes,a.ps):null;
            if(face){row.inst={...row.inst,ps:a.ps,full:a.full,fam:a.fam};row.id=row.c='i:'+a.ps;break;}
          }
          if(!face) continue;
          const I=sfInfo(face);
          if(!fmInstOk(I)){left++;continue;}
          row.inst.cff=!I.glyf;
          allowed.push(row);
        }catch(e){}
      }
      if(!alive()) return null;
      result={rows:allowed,n,of,left,gen};
      return result;
    }catch(e){
      console.warn('Folio: installed fonts');
      return null;
    }finally{
      ended=true;/* a face whose load ends from now on is deleted by its own job */
      const keepF=new Set(result?result.rows.map(r=>r.inst.ff):[]);
      for(const ff of [...own]) if(!keepF.has(ff)) kill(ff);
    }
  },
  pend:new Map(),/* edit id -> {docId,id,res,t}: a result for an edit whose editor has closed, waiting for the app to be idle */
  sig:new Map(),/* edit id -> {sk,x,y}: its style and place when its editor last closed */
  auto:new Map(),/* edit id -> the whole match 'auto' gave it while its editor was open (the toast, once the edit is kept) */
  toasted:new Set(),
  valid(m){return !!m&&(!!STD_OF[m.c]||!!TWINS[m.c]);},
  find(id){for(const p of App.pages){const o=p.objs.find(x=>x.id===id);if(o) return {p,o};}return null;},
  open(docId){return !!docId&&(App.docId===docId||Docs.has(docId));},
  /* Called by the adopt wrapper: the font of the characters an edit replaced. Sets o.pfk; a cached result is delivered, otherwise the edit joins the font's run. */
  seen(o,src,ln,page){
    let font=null,key=o.pfk;/* keepLine can pass no font: the edit keeps the key it had */
    if(ln){
      try{if(page?.commonObjs?.has(ln)) font=page.commonObjs.get(ln);}catch(e){}
      key=fmKey(font?.name);
      if(!key){delete o.pfk;return;}
      o.pfk=key;
    }
    if(!key) return;
    const docId=App.docId;
    if(!docId) return;
    const mp=App.fontMap?.[key];
    if(mp&&this.valid(mp)){this.apply(App.pages.find(q=>q.objs.includes(o)),o,mp,'map');return;}/* the user's own choice for this font comes first */
    const ck=docId+'|'+key;
    if(this.cache.has(ck)){this.arrived(docId,o,this.cache.get(ck));return;}
    if(!ln) return;
    let r=this.runs.get(ck);
    if(r&&r.gen!==this.gen) r=null;
    if(!r){
      if(window.__folioNoMatch) return;
      const p=App.pages.find(q=>q.objs.includes(o));
      r=this.startRun(docId,key,font,src,ln,page,p?.id);
    }
    if(!r.waiting.some(w=>w[1]===o.id)) r.waiting.push([docId,o.id]);
  },
  /* A run for a font of the document in front, started after the editor has shown */
  startRun(docId,key,font,src,ln,page,pid,I){
    const ck=docId+'|'+key,r={ck,docId,key,gen:this.gen,font,I:I||PdfFonts.load(src,ln,page),src,ln,pid,waiting:[]};
    r.done=new Promise(res=>{r.res=res;});
    this.runs.set(ck,r);
    setTimeout(()=>this.go(r),60);
    return r;
  },
  /* A cached result reaching an edit (the adopt wrapper): applied as the top match, provisionally */
  arrived(docId,o,res){this.autoApply(App.pages.find(q=>q.objs.includes(o)),o,res,false);},
  /* The run: the PDF's tiles are drawn at once (a closing document takes its FontFaces with it), the rest in slices */
  async go(r){
    const end=res=>{
      if(this.runs.get(r.ck)===r) this.runs.delete(r.ck);
      r.res(res);
    };
    try{
      if(window.__folioNoMatch||r.gen!==this.gen||!this.open(r.docId)){end(null);return;}
      for(const k of [...this.cache.keys()]){const d=k.slice(0,k.indexOf('|'));if(!this.open(d)) this.cache.delete(k);}
      this.instPrune();
      const t0=performance.now();
      const raw=this.samples(r.font,r.I,r.I?'':this.textOf(r.src,r.ln,r.pid));
      let P=raw?fmLive(raw).slice(0,8):[];
      P=P.map(s=>({ch:s.ch,t:fmBlur(s.t),w:s.w}));
      let res={key:r.key,rows:[],ok:false,n:P.length,letters:P.map(s=>s.ch),ms:0,partial:false,P};/* P (the PDF's blurred tiles) stays for a later installed-fonts search: session only */
      if(P.length){
        const X=await this.cands(res.letters);
        let t1=performance.now();
        const tick=async()=>{if(performance.now()-t1>16){await sleep(0);t1=performance.now();}};
        const C=[];
        for(const x of X){C.push(res.letters.map(ch=>this.ctile(x,ch)));await tick();}
        const idx=fmCoarse(P.map(s=>s.t),C.map(l=>l.map(s=>s.t)));
        const rows=[];
        for(const i of idx){
          const s=fmScore(P,C[i]);
          rows.push({id:X[i].id,c:X[i].c,b:X[i].b,i:X[i].i,score:s.score,worst:s.worst});
          await tick();
        }
        const rk=fmRank(rows,5);
        res={...res,rows:rk.rows,ok:rk.ok,partial:!!X.partial};
      }
      res.ms=Math.round(performance.now()-t0);
      if(r.gen!==this.gen||!this.open(r.docId)){end(null);return;}
      const fin=()=>this.finish(r,res);
      if(this.hold){this.held.push(fin);r.res(res);if(this.runs.get(r.ck)===r) r.held=true;}
      else{fin();r.res(res);}
    }catch(e){
      console.warn('Folio: font matching',e);
      if(this.runs.get(r.ck)===r) this.runs.delete(r.ck);
      r.res(null);
    }
  },
  /* A finished run: cached when its document is still open, delivered to the edits that waited when that document is the one in front */
  finish(r,res){
    if(this.runs.get(r.ck)===r) this.runs.delete(r.ck);
    if(r.gen!==this.gen||!this.open(r.docId)) return;
    if(res.partial){r.waiting=[];return;}/* a candidate only timed out: the group shows the rows, but nothing is kept or applied, and the next edit runs again */
    this.cache.set(r.ck,res);
    if(App.docId===r.docId) this.deliver(r,res);
    r.waiting=[];
  },
  /* A result for the edits that waited for it: applied now when its editor is open, otherwise it waits for the app to be idle (late) */
  deliver(r,res){
    for(const [d,id] of r.waiting){
      if(d!==App.docId) continue;
      const f=this.find(id);
      if(!f||f.o.pfk!==r.key) continue;/* the edit is gone, or keepLine gave it another font (a line in two fonts) since it queued */
      if(TextEdit.on&&TextEdit.on.o===f.o){this.autoApply(f.p,f.o,res,false);continue;}
      if(res.ok&&res.rows.length) this.pend.set(id,{docId:d,id,res,t:Date.now()});
    }
    if(this.pend.size) this.lateSoon();
  },
  /* ---- Applying (F6) ---- */
  /* Sets the match's fields on an object (or a copy of one): 'keep' when the PDF's own font stays and the match only fills in what it lacks, 'whole' otherwise */
  mutate(o,m,how){
    const keep=how==='auto'&&!!o.pf,std=STD_OF[m.c];
    if(!keep&&o.pf){o.pf0=o.pf;delete o.pf;}
    if(std){o.font=std;delete o.tw;}else o.tw=m.c;
    if(m.b) o.bold=true;else delete o.bold;
    if(m.i) o.italic=true;else delete o.italic;
    if(how!=='auto'){o.fm=1;delete o.fk;}
    return keep?'keep':'whole';
  },
  /* Whether an automatic match may touch this edit at all: not one the user styled, picked or locked, not one without a font key, not one whose font has a real twin of its name */
  canAuto(o){return !!o&&o.type==='text'&&!o.locked&&!o.fk&&!o.fm&&!!o.pfk&&!o.tw&&!PdfFonts.of(o)?.tw;},
  /* The match on an edit. how: 'auto' (a match nobody chose), 'pick' (a click in the Closest match group, Use for all), 'map' (App.fontMap's choice, when the edit starts).
     Returns 'whole' or 'keep' when it changed the edit, false otherwise. */
  apply(p,o,m,how){
    if(!p||!o||o.type!=='text'||o.locked||!this.valid(m)) return false;
    const S=TextEdit.on,open=!!(S&&S.o===o);
    if(how==='auto'){
      if(!this.canAuto(o)) return false;
      if(open&&(S.fontSet||styleKey(o)!==S.style0)) return false;/* the session was restyled: the match is only cached */
    }
    const b0=baselineOf(o,0),inlOk=!!o.inl&&o.inl===inlKey(o),atA=!!o.inlA&&Math.abs(o.x-o.inlA[0])<0.01&&Math.abs(o.y-o.inlA[1])<0.01,sg=x=>[x.font||'',x.tw||'',!!x.bold,!!x.italic,x.pf?.ln||''].join('|'),s0=sg(o);
    if(how==='pick'&&open) S.fk0??=fontKey(o);
    const r=this.mutate(o,m,how);
    if(how==='auto'&&sg(o)===s0) return false;
    fitText(o);
    /* the baseline stays where the line's is: a new family's ascent and descent would move the text */
    const [dx,dy]=rotVec(0,b0-baselineOf(o,0),o.rot||0);
    o.x+=dx;o.y+=dy;
    if(inlOk){o.inl=inlKey(o);o.inlS=styleKey(o);}
    /* an edit still at its place in its line (Find splices it into its hole: Find.pageData) takes its anchor along */
    if(inlOk||atA) o.inlA=[o.x,o.y];
    if(open){
      if(how==='pick') S.fontSet=true;else S.style0=styleKey(o);
      TextEdit.style();
    }
    objsChanged(p);
    if(open||(Sel.page===p.id&&Sel.ids.has(o.id))){Overlay.barKey='';Overlay.update();Inspector.render();}
    return r;
  },
  /* The user's choice for a font, for the document's later edits in it (a click in the Closest match group; App.fontMap) */
  choose(key,m){if(key&&this.valid(m)) App.fontMap[key]={c:m.c,b:!!m.b,i:!!m.i};},
  /* A result as the top match, for the edit's whole font or its fill-in; a whole match is remembered for the toast */
  autoApply(p,o,res,late){
    if(!p||!res?.ok||!res.rows?.length) return false;
    if(p.objs.some(x=>x.type==='redact'&&x.ot?.[0]===o.id)) return false;/* Find marked characters of this edit for redaction (Mark for redaction): a match nobody chose would move them off the mark */
    const m=res.rows[0],r=this.apply(p,o,m,'auto');
    if(r==='whole'){
      if(late) this.toastFor(o,res.key,m);
      else this.auto.set(o.id,{docId:App.docId,key:res.key,m});
    }
    return !!r;
  },
  /* "Closest font: Carlito Bold, 94%." with "Top 5…", once per font and document */
  toastFor(o,key,m){
    const k=App.docId+'|'+key;
    if(this.toasted.has(k)) return;
    this.toasted.add(k);
    const docId=App.docId,id=o.id;
    toast(`Closest font: ${this.name(m.c,m.b,m.i)}, ${fmPct(m.score)}%.`,{ms:8000,action:{label:'Top 5…',run:()=>this.top(docId,id)}});
  },
  /* The toast's action: the font dialog on that edit (another open edit is closed first; a gone edit does nothing) */
  top(docId,id){
    if(App.docId!==docId) return;
    let f=this.find(id);
    if(!f) return;
    if(TextEdit.on&&TextEdit.on.o.id!==id){TextEdit.done();f=this.find(id);if(!f) return;}
    if(typeof FontPick!=='undefined') FontPick.open([f.o],f.p,'toast');
  },
  /* The font and style keepLine measures an edit's letters the PDF font lacks in: what the match will give them (null: the usual) */
  keepSt(o,ln,page){
    try{
      if(!ln||!page?.commonObjs?.has(ln)||o.locked) return null;
      const font=page.commonObjs.get(ln),key=fmKey(font?.name);
      if(!key) return null;
      let m=null,whole=false;
      const mp=App.fontMap?.[key];/* seen applies the map first, whatever o.fk or o.fm say, so this does too */
      if(mp&&this.valid(mp)){m=mp;whole=true;}
      else if(!o.fk&&!o.fm&&!twinFor(font.name)){const res=this.cache.get(App.docId+'|'+key);if(res?.ok&&res.rows.length) m=res.rows[0];}
      if(!m) return null;
      const std=STD_OF[m.c];
      return {font:std||o.font,tw:std?undefined:m.c,bold:!!m.b,italic:!!m.i,whole};
    }catch(e){return null;}
  },
  /* An edit's session ended (TextEdit.done, keepLine included): its style and place are recorded for a late result, and a whole match it was given is announced */
  ended(S){
    const f=S?.o&&this.find(S.o.id);
    if(!f) return;
    if(f.o.pfk) this.sig.set(f.o.id,{sk:styleKey(f.o),x:f.o.x,y:f.o.y});
    const a=this.auto.get(f.o.id);
    if(a){this.auto.delete(f.o.id);if(a.docId===App.docId&&!f.o.fk&&!f.o.fm&&this.isCur(f.o,a.m)) this.toastFor(f.o,a.key,a.m);}
    if(this.pend.size) this.lateSoon();
  },
  /* ---- Late results: an edit whose editor has closed ---- */
  idle(){return !TextEdit.on&&!Mode.cur&&!Drag.cur&&!Dialog.stack.length&&!History.redo.length&&!Busy.n;},
  lateSoon(ms=150){
    if(this.lt||!this.pend.size) return;
    this.lt=setTimeout(()=>{this.lt=0;try{this.lateRun();}catch(e){console.warn('Folio: font matching',e);}},ms);
  },
  lateRun(){
    for(const [id,e] of [...this.pend]){
      const f=e.docId===App.docId&&Date.now()-e.t<120000&&this.find(id),sg=this.sig.get(id);
      /* gone, restyled, moved or too old: the result stays in the cache for the next edit in that font */
      if(!f||!sg||f.o.pfk!==e.res.key||styleKey(f.o)!==sg.sk||f.o.x!==sg.x||f.o.y!==sg.y||!this.canAuto(f.o)){this.pend.delete(id);continue;}
    }
    if(!this.pend.size) return;
    if(!this.idle()){this.lateSoon(300);return;}
    for(const [id,e] of [...this.pend]){
      this.pend.delete(id);
      const f=this.find(id),m=e.res.rows[0];
      if(!f||!m) continue;
      if(f.p.objs.some(x=>x.type==='redact'&&x.ot?.[0]===id)) continue;/* text in it is marked for redaction by its characters: a late match would move them off the mark (the result stays cached) */
      /* a kept middle's ends stay the PDF's: a match that would change its width by more than keepLine allows is only cached */
      if(f.o.kl){
        const c=JSON.parse(JSON.stringify(f.o));
        this.mutate(c,m,'auto');
        if(Math.abs(Measure.w(c.text||'',c)-Measure.w(f.o.text||'',f.o))>Math.max(0.5,0.15*f.o.size)) continue;
      }
      History.push('Closest font');
      const h0=History.undo[History.undo.length-1];
      if(!this.autoApply(f.p,f.o,e.res,true)) History.drop(h0);
    }
  },
  /* ---- The Closest match group of the font dialog (F7) ---- */
  /* The group's state for an edit: {res} (a result in the cache), {run} (a result is on its way: run.done), {none:true} (a font that can't be sampled: no group), or a promise of one of these
     (the font is looked up on the page first, for an edit that was reopened, copied or undone, whose run isn't pending). Null: no group (no key, or a recognized line). */
  state(o,p){
    if(!o?.pfk||o.type!=='text'||!p||!App.docId) return null;
    const docId=App.docId,key=o.pfk,ck=docId+'|'+key,res=this.cache.get(ck);
    if(res) return res.n>0?{res}:null;
    const r=this.runs.get(ck);
    if(r&&r.gen===this.gen) return this.canSample(r.font,r.I)?{run:r}:null;
    return this.lookup(o,p,docId,key,ck);
  },
  async lookup(o,p,docId,key,ck){
    try{
      const m=await TextModel.get(p);
      if(!m?.page||App.docId!==docId||!this.open(docId)) return null;
      let hit=this.runs.get(ck);
      if(hit&&hit.gen!==this.gen) hit=null;
      if(!hit){
        let ln=null,font=null;
        for(const it of m.items){
          if(!it.font||it.font===ln) continue;
          try{if(m.page.commonObjs.has(it.font)){const f=m.page.commonObjs.get(it.font);if(fmKey(f?.name)===key){ln=it.font;font=f;break;}}}catch(e){}
        }
        if(!font) return null;
        const I=PdfFonts.load(p.src,ln,m.page);
        if(!this.canSample(font,I)) return null;
        if(window.__folioNoMatch) return null;
        hit=this.startRun(docId,key,font,p.src,ln,m.page,p.id);
      }
      return {run:hit};
    }catch(e){return null;}
  },
  /* The text a row's preview shows: the cover's line (it may be longer than a kept middle), else the edit's text, else the letters sampled */
  previewText(o,p,res){
    let t='';
    try{
      const pt=o.patch&&p.objs.find(x=>x.id===o.patch),m=TextModel.peek(p),k=pt?.lines?.[0];
      if(k&&m){const l=m.lines.find(x=>x.key===k);t=l?.text||'';}
    }catch(e){}
    t=(t||o.text||'').replace(/\s+/g,' ').trim();
    return t||(res?.letters||[]).join('');
  },
  /* A click in the group: the match goes to the edit (and, with `all`, to the document's other edits in that font), and is kept for the later ones */
  pick(p,o,m,all){
    const S=TextEdit.on,key=o.pfk;
    if(!S) History.push('Change font');
    this.apply(p,o,m,'pick');
    if(key){
      const mp=App.fontMap[key];
      if(S&&!(mp&&mp.c===m.c&&!!mp.b===!!m.b&&!!mp.i===!!m.i)) S.extra=true;/* the map changed: the session's step must stay even if this edit didn't */
      this.choose(key,m);
    }
    if(all&&key) for(const q of App.pages) for(const x of q.objs.slice()){
      if(x===o||x.type!=='text'||x.pfk!==key||x.fk||x.locked) continue;
      const j=S&&canon(x);
      this.apply(q,x,m,'pick');
      if(S&&canon(x)!==j) S.extra=true;/* only an edit that changed needs the step */
    }
    if(S) S.ta?.focus({preventScroll:true});
  },
  /* A click on an installed row: that face alone is added to Your fonts (read again from its file, its licence checked as for any added font), then used like any other match. live() is false once the dialog has closed:
     closed before the add, nothing is added; closed during it, the font stays in Your fonts (with its toast) and nothing is picked. Resolves true when the pick was made. No font name goes into an error: the toasts here are plain. */
  async pickInstalled(p,o,row,all,live){
    const I=row.inst;
    let rec=null,kept=true;
    this.instNames([row]);
    try{
      const bytes=new Uint8Array(await(await I.fd.blob()).arrayBuffer()),face=sfFaceFor(bytes,I.ps);
      if(face){
        if(live&&live()===false) return false;/* closed while the file was read: nothing is added */
        const r=await UserFonts.add([new File([face],I.ps+(I.cff?'.otf':'.ttf'))],{quiet:true});
        rec=r.added[0]||null;kept=r.kept;
      }
    }catch(e){console.warn('Folio: installed fonts');}
    if(!rec){toast('That font can’t be added.');return false;}
    const big=rec.size>4e6?` (${fmtBytes(rec.size)}: saved PDFs that use it include all of it)`:'';
    const say=()=>toast(kept?`${I.full} was added to Your fonts${big}.`:`${I.full} was added to Your fonts until you reload: this browser couldn’t keep it${big}.`);
    if(live&&live()===false){say();return false;}/* closed during the add itself: the font is in Your fonts, nothing is picked */
    this.pick(p,o,{c:'u:'+rec.key,b:rec.st.includes('b'),i:rec.st.includes('i'),score:row.score},all);
    say();
    return true;
  },
  release(){this.hold=false;const h=this.held.splice(0);for(const f of h) f();},
  /* For the tests: resolves with the result when that key's run in the document in front is scored (even while held), at once with what is cached otherwise */
  wait(key){
    const ck=(App.docId||'')+'|'+key,r=this.runs.get(ck);
    return r?r.done:Promise.resolve(this.cache.get(ck)||null);
  }
};
{
  const ad0=PdfFonts.adopt;
  PdfFonts.adopt=function(o,src,ln,page){
    const r=ad0.apply(this,arguments);
    try{
      FontMatch.seen(o,src,ln,page);
      if(TextEdit.on?.o===o) TextEdit.style();/* the editor started before adopt chose the PDF's font: it shows it now */
    }catch(e){console.warn('Folio: font matching',e);}
    return r;
  };
  const uc0=UserFonts.changed;
  UserFonts.changed=function(...a){FontMatch.reset();return uc0.apply(this,a);};
  /* an edit's session ends (keepLine runs inside TextEdit.done, so this wraps it from outside) */
  const d0=TextEdit.done;
  TextEdit.done=function(...a){
    const S=this.on,r=d0.apply(this,a);
    const fin=()=>{try{FontMatch.ended(S);}catch(e){console.warn('Folio: font matching',e);}};
    if(r&&typeof r.then==='function') r.then(fin);else fin();
    return r;
  };
  /* the user's choices per font belong to the document: undo, the library, parked documents and backups keep them (like the watermark) */
  App.fontMap={};
  const snap0=History.snap,rest0=History.restore;
  History.snap=label=>({...snap0(label),fm:JSON.stringify(App.fontMap)});
  History.restore=s=>{App.fontMap=s.fm?JSON.parse(s.fm):{};rest0(s);};
  bus.on('reset',()=>{App.fontMap={};});
  bus.on('restore',()=>FontMatch.lateSoon());
  bus.on('doc',()=>FontMatch.lateSoon());
}
/* ===== end of the browser part ===== */
