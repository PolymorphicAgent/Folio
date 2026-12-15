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
const FM_WORDS=[[0.88,'very close'],[0.80,'close'],[0.72,'similar']];
const FM_FLOOR=0.72;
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
const fmWord=s=>{for(const [t,w] of FM_WORDS) if(s>=t) return w;return '';};
/* The percent shown for a score. */
const fmPct=s=>Math.round(Math.max(0,Math.min(1,s))*100);
/* ===== end of font matching ===== */
