
/* ===== Stage 5 part 3b: Measure =====
   Three tools in the Annotate group: Distance (drag from one point to another), Perimeter (click each corner, then
   double-click or press Enter) and Area (the same, closed). Shift keeps a segment level, upright or at 45°. Each
   measurement is a comment object (type measure) labelled with its value; the document's scale (App.mscale: "1 in on
   the page = 10 ft", and decimal places) applies to all of them, so changing it relabels every one. Saved files get
   Line, PolyLine and Polygon annotations with /Measure dictionaries, as Acrobat writes them, and the value as their text. */
Object.assign(ICONS,{
  mdist:'<path d="M4.5 17.5l13-13"/><path d="M3 15l3 3M15 3l3 3"/><path d="M8.5 13.5l1.4 1.4M11.5 10.5l1.4 1.4"/>',
  mperim:'<path d="M5 18l3-11 8 3 3 8"/><circle cx="5" cy="18" r="1.3"/><circle cx="8" cy="7" r="1.3"/><circle cx="16" cy="10" r="1.3"/><circle cx="19" cy="18" r="1.3"/>',
  marea:'<path d="M5 18l2-12 11 3 1 9z" fill="currentColor" fill-opacity=".16"/>',
  mscale:'<rect x="3" y="8" width="18" height="8" rx="1"/><path d="M7 8v3M11 8v4M15 8v3M19 8v2"/>'
});

/* ===== Measurement math (pure, unit-tested) ===== */
/* Points per unit */
const M_UNITS={pt:1,in:72,ft:864,yd:2592,mi:4561920,mm:72/25.4,cm:72/2.54,m:7200/2.54,km:7200000/2.54};
const M_DEF={pv:1,pu:'in',rv:1,ru:'in',prec:2,rnd:0};
/* A path's length (page units), and the area it encloses (shoelace) */
function mLen(P){let L=0;for(let i=0;i+3<P.length;i+=2) L+=Math.hypot(P[i+2]-P[i],P[i+3]-P[i+1]);return L;}
function mArea(P){const n=Math.floor(P.length/2);let A=0;for(let i=0;i<n;i++){const j=(i+1)%n;A+=P[2*i]*P[2*j+1]-P[2*j]*P[2*i+1];}return Math.abs(A)/2;}
/* Page units to the scale's real units (lengths; squared for areas) */
const mK=sc=>(sc.rv/(sc.pv||1))/(M_UNITS[sc.pu]||72);
/* A number with a fixed count of decimals and thousands separators */
function mNum(v,prec){const s=(Math.round(v*10**prec)/10**prec).toFixed(prec),[i,d]=s.split('.');return i.replace(/\B(?=(\d{3})+(?!\d))/g,',')+(d?'.'+d:'');}
/* The steps "Round lengths to" offers for a real unit (in that unit): inches take fractions up to a whole inch, feet, yards and miles decimal steps,
   metric units and points powers of ten */
const M_RND={in:[1/32,1/16,1/8,1/4,1/2,1],ft:[0.1,0.25,0.5,1,5,10],yd:[0.1,0.25,0.5,1,5,10],mi:[0.1,0.25,0.5,1,5,10]};
const mRndSteps=ru=>M_RND[ru]||[0.001,0.01,0.1,1,10,100];
/* The step rnd if the unit ru offers it (the offered value itself), else 0 (off) */
function mRndFor(ru,rnd){const r=+rnd;if(!(r>0)) return 0;for(const v of mRndSteps(ru)) if(Math.abs(v-r)<1e-9) return v;return 0;}
/* The denominator when the scale rounds to a fraction of an inch (1/2 to 1/32), else 0 */
function mDen(sc){const r=+(sc.rnd??0),d=Math.round(1/r);return sc.ru==='in'&&r>0&&r<1&&d>=2&&d<=32&&Math.abs(1/r-d)<1e-6?d:0;}
/* A length (page units) rounded to the scale's step along its own direction; a length that would round to nothing stays as it is */
function mRound(L,sc){
  const r=+(sc.rnd??0);if(!(r>0)||!(L>0)) return L;
  const k=mK(sc),n=Math.round(L*k/r);
  return n>0?n*r/k:L;
}
/* The decimals a length shows: the scale's, or more when the step needs them (a step of 0.25 shows two) */
function mDec(sc){
  const pr=sc.prec??2,r=+(sc.rnd??0);let d=0;
  if(r>0&&r<1) while(d<6&&Math.abs(r*10**d-Math.round(r*10**d))>1e-9) d++;
  return Math.max(pr,d);
}
/* A number written with a fraction of den (2 to 32): whole part with thousands separators, then ¼ ½ ¾ or a/b (reduced); nothing but a/b for under 1 */
function mFrac(v,den){
  let w=Math.floor(v+1e-9),n=Math.round((v-w)*den);
  if(n>=den){w++;n=0;}
  const g=(a,b)=>b?g(b,a%b):a,d=g(n,den),a=n/d,b=den/d;
  const W=String(w).replace(/\B(?=(\d{3})+(?!\d))/g,','),F=n?(b===4&&a===1?'\u00bc':b===2?'\u00bd':b===4?'\u00be':a+'/'+b):'';
  return F?(w?W+' '+F:F):W;
}
/* A measurement's value as shown: kind dist, perim or area; P its points in page units */
function mText(kind,P,sc){
  const k=mK(sc),pr=sc.prec??2;
  if(kind==='area') return `${mNum(mArea(P)*k*k,pr)} ${sc.ru}²`;
  const den=mDen(sc);
  return den?`${mFrac(mLen(P)*k,den)} ${sc.ru}`:`${mNum(mLen(P)*k,mDec(sc))} ${sc.ru}`;
}
const mScaleStr=sc=>{const t=v=>mNum(v,4).replace(/\.?0+$/,'');return `${t(sc.pv)} ${sc.pu} = ${t(sc.rv)} ${sc.ru}`;};
/* Shift: b moved onto the nearest level, upright or 45° line from a (how far the pointer went along it) */
function mSnap(ax,ay,bx,by){const dx=bx-ax,dy=by-ay,a=Math.round(Math.atan2(dy,dx)/(Math.PI/4))*(Math.PI/4),c=Math.cos(a),sn=Math.sin(a),L=Math.max(0,dx*c+dy*sn);return [ax+L*c,ay+L*sn];}
/* Where the label goes (y down): above the middle of a distance, of a perimeter's longest side, or at an area's centroid. w and h are the label's
   size as it stands on screen (upright); on a page turned a quarter its sides swap in the page's own coordinates. R is the page's turn: the side
   chosen is the one that is up on screen, and the label clears the line by half its extent across it (+3). */
function mLabelAt(kind,P,w=0,h=14,R=0){
  const n=Math.floor(P.length/2);
  if(kind==='area'&&n>=3){
    let A=0,cx=0,cy=0;
    for(let i=0;i<n;i++){const j=(i+1)%n,c=P[2*i]*P[2*j+1]-P[2*j]*P[2*i+1];A+=c;cx+=(P[2*i]+P[2*j])*c;cy+=(P[2*i+1]+P[2*j+1])*c;}
    if(Math.abs(A)>1e-9) return {x:cx/(3*A),y:cy/(3*A),ax:cx/(3*A),ay:cy/(3*A)};
    let sx=0,sy=0;for(let i=0;i<n;i++){sx+=P[2*i];sy+=P[2*i+1];}return {x:sx/n,y:sy/n,ax:sx/n,ay:sy/n};
  }
  let b=0,bl=-1;
  for(let i=0;i+1<n;i++){const l=Math.hypot(P[2*i+2]-P[2*i],P[2*i+3]-P[2*i+1]);if(l>bl){bl=l;b=i;}}
  const x0=P[2*b],y0=P[2*b+1],x1=P[2*b+2]??x0,y1=P[2*b+3]??y0,L=Math.hypot(x1-x0,y1-y0)||1;
  let nx=(y1-y0)/L,ny=-(x1-x0)/L;
  const r=R*Math.PI/180,c=Math.cos(r),s=Math.sin(r),sx=nx*c-ny*s,sy=nx*s+ny*c,q=Math.abs(Math.round(R/90))%2===1,nw=q?h:w,nh=q?w:h;
  /* up on screen; a side level on screen takes the right one when the page is upright (as it always did), else the left one */
  if(Math.abs(sy)<1e-9?(((Math.round(R/90)%4)+4)%4===0?sx<0:sx>0):sy>0){nx=-nx;ny=-ny;}
  const d=Math.abs(nx)*nw/2+Math.abs(ny)*nh/2+3;
  return {x:(x0+x1)/2+nx*d,y:(y0+y1)/2+ny*d,ax:(x0+x1)/2,ay:(y0+y1)/2};
}
/* The label where it was dragged to (lab: its offset from where it goes by itself), and the point its leader starts at */
const mLabel=(kind,P,lab,w=0,h=14,R=0)=>{const d=mLabelAt(kind,P,w,h,R);return {...d,x:d.x+(lab?.[0]||0),y:d.y+(lab?.[1]||0),moved:Math.hypot(lab?.[0]||0,lab?.[1]||0)>1};};
/* The scale from a line drawn along something of known length: L page units long stand for value ru (1 pu = rv ru) */
const mCalib=(L,value,ru,pu)=>({pv:1,pu,rv:value/(L/(M_UNITS[pu]||72)),ru});
const mBounds=P=>{let a=Infinity,b=Infinity,c=-Infinity,d=-Infinity;for(let i=0;i+1<P.length;i+=2){a=Math.min(a,P[i]);b=Math.min(b,P[i+1]);c=Math.max(c,P[i]);d=Math.max(d,P[i+1]);}return [a,b,c,d];};
/* The one geometry rule: a measurement's box is its points' bounds padded by 6, and pts are relative to it, kept to 1e-9 pt (only float noise is cleared, so a typed length reads back as typed) */
function mRefit(P){const B=mBounds(P),pad=6,x=B[0]-pad,y=B[1]-pad;return {x,y,w:B[2]-B[0]+2*pad,h:B[3]-B[1]+2*pad,pts:P.map((v,i)=>Math.round((v-(i%2?y:x))*1e9)/1e9)};}
/* A measurement's points in page units */
const mAbs=o=>(o.pts||[]).map((v,i)=>v+(i%2?o.y:o.x));
/* Points scaled about (cx,cy): by s, or by s across and sy down */
const mScaleAbout=(P,s,cx,cy,sy=s)=>P.map((v,i)=>i%2?cy+(v-cy)*sy:cx+(v-cx)*s);
/* A /Measure number format's factor at full precision (a 1 cm = 1 m scale must not become 0.0012) */
const mNF=c=>Number(c.toPrecision(10));
/* A measurement the old Inspector or a group resize left turned (rot) or in a box that doesn't bound its points: its points as they
   were seen (turned about the box's centre, as the screen turned the whole div) and its label offset turned the same way, or null
   when its box is already right. The caller refits the result with rot 0. */
function mLegacy(o){
  if(!o||!o.pts||o.pts.length<4) return null;
  const th=(o.rot||0)*Math.PI/180,c=Math.cos(th),sn=Math.sin(th),cx=o.x+o.w/2,cy=o.y+o.h/2;let P=mAbs(o),lab=o.lab&&[o.lab[0],o.lab[1]];
  if(o.rot){
    const T=(x,y)=>[x*c-y*sn,x*sn+y*c],Q=[];
    for(let i=0;i+1<P.length;i+=2){const [u,w]=T(P[i]-cx,P[i+1]-cy);Q.push(cx+u,cy+w);}
    P=Q;
    if(lab){const [u,w]=T(lab[0],lab[1]);lab=[Math.round(u*100)/100,Math.round(w*100)/100];}
  }
  const R=mRefit(P),e=0.02;
  if(!o.rot&&Math.abs(R.x-o.x)<e&&Math.abs(R.y-o.y)<e&&Math.abs(R.w-o.w)<e&&Math.abs(R.h-o.h)<e) return null;
  return {P,lab};
}
/* ----- Corners (step 2) ----- */
/* Whether the path closes on itself: an area always does; a perimeter does when its last point is on its first (0.01 pt) and it has
   at least 4 points (3 corners and the closing point) */
function mClosed(kind,P){const n=Math.floor(P.length/2);if(kind==='area') return true;if(kind!=='perim'||n<4) return false;return Math.hypot(P[2*n-2]-P[0],P[2*n-1]-P[1])<=0.01;}
/* The corners that can be dragged: every point, but a closed perimeter's closing point is its first corner again */
const mCorners=(kind,P)=>{const n=Math.floor(P.length/2);return n-(kind==='perim'&&mClosed(kind,P)?1:0);};
/* Corner i moved to (x,y); a closed perimeter's first corner takes its closing point along */
function mMoveCorner(kind,P,i,x,y){
  const Q=P.slice(),n=Math.floor(P.length/2);
  if(!(i>=0&&i<n)) return Q;
  Q[2*i]=x;Q[2*i+1]=y;
  if(i===0&&kind==='perim'&&mClosed(kind,P)){Q[2*n-2]=x;Q[2*n-1]=y;}
  return Q;
}
/* The point of the nearest side to (x,y): side i runs from point i to the next (a closed path also has the side from its last point to its first), t is how far along it */
function mNearestEdge(P,closed,x,y){
  const n=Math.floor(P.length/2),m=closed?n:n-1;let best=null;
  for(let i=0;i<m;i++){
    const j=(i+1)%n,ax=P[2*i],ay=P[2*i+1],dx=P[2*j]-ax,dy=P[2*j+1]-ay,L=dx*dx+dy*dy,t=L>0?Math.max(0,Math.min(1,((x-ax)*dx+(y-ay)*dy)/L)):0,px=ax+dx*t,py=ay+dy*t,d=Math.hypot(x-px,y-py);
    if(!best||d<best.d) best={i,t,x:px,y:py,d};
  }
  return best;
}
/* A corner added on the side nearest to (x,y): {P, i (the new corner), x, y}, or null for a distance, within r of a corner, or at the very end of a side */
function mInsertCorner(kind,P,x,y,r=0){
  if(kind!=='perim'&&kind!=='area') return null;
  const E=mNearestEdge(P,mClosed(kind,P),x,y);
  if(!E||E.t<0.01||E.t>0.99) return null;
  const u=mCorners(kind,P);
  for(let k=0;k<u;k++) if(Math.hypot(E.x-P[2*k],E.y-P[2*k+1])<=r) return null;
  return {P:[...P.slice(0,2*E.i+2),E.x,E.y,...P.slice(2*E.i+2)],i:E.i+1,x:E.x,y:E.y};
}
/* Corner i taken away, or null when too few would be left (an open perimeter keeps 2 corners, a closed one and an area 3; a distance keeps both).
   A closed perimeter's first corner takes its closing point with it and the path closes again on the new first point */
function mRemoveCorner(kind,P,i){
  if(kind!=='perim'&&kind!=='area') return null;
  const u=mCorners(kind,P),cl=mClosed(kind,P);
  if(!(i>=0&&i<u)||u<=(cl?3:2)) return null;
  const Q=P.slice();
  if(kind==='perim'&&cl&&i===0){Q.splice(0,2);Q.splice(Q.length-2,2);Q.push(Q[0],Q[1]);}else Q.splice(2*i,2);
  return Q;
}
/* A distance made L long: its first point stays, the second moves along the line (along +x when the line has no length) */
function mSetLength(P,L){
  const Q=P.slice();let dx=P[2]-P[0],dy=P[3]-P[1],d=Math.hypot(dx,dy);
  if(d<1e-9){dx=1;dy=0;d=1;}
  Q[2]=P[0]+dx/d*L;Q[3]=P[1]+dy/d*L;return Q;
}
/* A typed length in the unit ru: '12 ft', '3.5 m', '12 1/2', '\u00bd in', 12' or 6", a bare number in ru; null for anything else, zero or negative */
function mParseLen(s,ru){
  let t=String(s??'').trim().toLowerCase().replace(/[\u2019\u2032]/g,"'").replace(/[\u201d\u2033]/g,'"');
  /* commas: proper thousands groups are dropped, one comma between digits is the decimal point (as X and Y read it), any other is refused */
  const run=/^[\d.,]+/.exec(t);
  if(run&&run[0].includes(',')){
    const r=run[0],n=/^[1-9]\d{0,2}(,\d{3})+(\.\d+)?$/.test(r)?r.replace(/,/g,''):/^\d+,\d+$/.test(r)?r.replace(',','.'):null;
    if(n==null) return null;
    t=n+t.slice(r.length);
  }
  if(t.includes(',')) return null;
  const m=/^(\d+(?:\.\d+)?|\.\d+)?\s*(?:(\d+)\s*\/\s*(\d+)|([\u00bc\u00bd\u00be]))?\s*([a-z'"]*)$/.exec(t);
  if(!m||(m[1]==null&&m[2]==null&&m[4]==null)) return null;
  let v=m[1]!=null?parseFloat(m[1]):0;
  if(m[2]!=null){if(!(+m[3]>0)) return null;v+=+m[2]/+m[3];}
  else if(m[4]!=null) v+=({'\u00bc':0.25,'\u00bd':0.5,'\u00be':0.75})[m[4]];
  let f=1;
  if(m[5]){const u=m[5]==="'"?'ft':m[5]==='"'?'in':m[5];if(!M_UNITS[u]) return null;f=M_UNITS[u]/(M_UNITS[ru]||72);}
  v*=f;
  return v>0&&isFinite(v)?v:null;
}
/* The scale from an area of known size: A page units squared stand for value ru squared, so the length scale is the square root of each */
const mCalibArea=(A,value,ru,pu)=>mCalib(Math.sqrt(A),Math.sqrt(value),ru,pu);
/* A label's box in page units (w wide and h high, upright on screen; a quarter turn of the page swaps them), centred where the label goes */
function mLabelBox(kind,P,lab,w,h=14,R=0){const L=mLabel(kind,P,lab,w,h,R),q=Math.abs(Math.round(R/90))%2===1,bw=q?h:w,bh=q?w:h;return {x:L.x-bw/2,y:L.y-bh/2,w:bw,h:bh};}
/* Where a dragged label lands. lab is the offset the pointer asks for, from where the label goes by itself, def the default place
   {x,y: its centre, ax,ay: the point its leader starts at, w,h: its box in page units, l0: the offset the drag started from, area: true for an
   area's}, th the threshold in page units, others {xs,ys}: edges and centres of other labels and objects. Order: Shift keeps the move on the
   segment's normal or along it (the nearer to the pointer's motion; an area's label keeps to the page's axes); then, unless Ctrl or Meta is held,
   a label within th of its default place goes back to it (lab null) and otherwise lines up with the others, each of its left, centre and right
   edges and top, centre and bottom edges alone. Returns {lab, g: the guides [{axis:'x'|'y', v}]}; Shift gives no alignment. */
function snapLabel(lab,def,th,shift,ctrl,others){
  let lx=lab[0],ly=lab[1];
  if(shift){
    const l0=def.l0||[0,0],dx=lx-l0[0],dy=ly-l0[1];
    let tx=1,ty=0,nx=0,ny=1;
    if(!def.area){const ex=def.x-def.ax,ey=def.y-def.ay,L=Math.hypot(ex,ey);if(L>1e-9){nx=ex/L;ny=ey/L;tx=-ny;ty=nx;}}
    const dn=dx*nx+dy*ny,dt=dx*tx+dy*ty;
    if(Math.abs(dn)>=Math.abs(dt)){lx=l0[0]+nx*dn;ly=l0[1]+ny*dn;}else{lx=l0[0]+tx*dt;ly=l0[1]+ty*dt;}
  }
  if(ctrl) return {lab:[lx,ly],g:[]};
  if(Math.hypot(lx,ly)<=th) return {lab:null,g:[]};
  const g=[];
  if(!shift&&others){
    const best=(es,list)=>{let b=null;for(const e of es) for(const v of list){const d=v-e;if(Math.abs(d)<=th&&(!b||Math.abs(d)<Math.abs(b.d))) b={d,v};}return b;};
    const cx=def.x+lx,cy=def.y+ly,sx=best([cx-def.w/2,cx,cx+def.w/2],others.xs||[]),sy=best([cy-def.h/2,cy,cy+def.h/2],others.ys||[]);
    if(sx){lx+=sx.d;g.push({axis:'x',v:sx.v});}
    if(sy){ly+=sy.d;g.push({axis:'y',v:sy.v});}
  }
  return {lab:[lx,ly],g};
}
/* ===== end of measurement math ===== */

/* ===== Snapping (pure, unit-tested) ===== */
/* A source of snap targets is {id, pts:[x,y,…], segs:[x0,y0,x1,y1,…]} (id: the measurement or object it belongs to, or null). The 45° ray Shift
   holds a point on, from (ax,ay) towards (bx,by): {x,y,dx,dy}, dx and dy a unit vector. */
function snapRay(ax,ay,bx,by){const a=Math.round(Math.atan2(by-ay,bx-ax)/(Math.PI/4))*(Math.PI/4);return {x:ax,y:ay,dx:Math.cos(a),dy:Math.sin(a)};}
/* The snap target for the point (x,y): the nearest point within th of any source, else the nearest point on a side within th. With a ray (the point
   is already on it), points within th of the ray count and are moved onto it, and a side counts where the ray crosses it within th of the point.
   opt.ex: ids of sources to leave out. opt.avoid: flat points (a dragged corner's neighbours) whose own place, within 0.5, is never returned: that hit is skipped and the search goes on. Returns {x,y,kind:'pt'|'edge',d,seg?} or null. */
function snapPick(srcs,x,y,th,opt={}){
  const ex=opt.ex,ray=opt.ray,uq=ray?(x-ray.x)*ray.dx+(y-ray.y)*ray.dy:0,av=opt.avoid;
  const bad=(hx,hy)=>{if(av) for(let k=0;k+1<av.length;k+=2) if(Math.hypot(hx-av[k],hy-av[k+1])<=0.5) return true;return false;};
  let best=null,bd=Infinity;
  for(const s of srcs){
    const P=s.pts;
    if(!P||(ex&&s.id!=null&&ex.has(s.id))) continue;
    for(let i=0;i+1<P.length;i+=2){
      if(ray){
        const rx=P[i]-ray.x,ry=P[i+1]-ray.y,u=rx*ray.dx+ry*ray.dy,w=Math.abs(rx*ray.dy-ry*ray.dx);
        if(u<0||w>th||Math.abs(u-uq)>th) continue;
        const d=Math.hypot(w,u-uq);
        if(d<bd&&!bad(ray.x+u*ray.dx,ray.y+u*ray.dy)){bd=d;best={x:ray.x+u*ray.dx,y:ray.y+u*ray.dy,kind:'pt',d,close:!!s.close};}
      }else{
        const d=Math.hypot(P[i]-x,P[i+1]-y);
        if(d<=th&&d<bd&&!bad(P[i],P[i+1])){bd=d;best={x:P[i],y:P[i+1],kind:'pt',d,close:!!s.close};}
      }
    }
  }
  if(best) return best;
  for(const s of srcs){
    const G=s.segs;
    if(!G||(ex&&s.id!=null&&ex.has(s.id))) continue;
    for(let i=0;i+3<G.length;i+=4){
      const ax=G[i],ay=G[i+1],ex2=G[i+2]-ax,ey=G[i+3]-ay,L=ex2*ex2+ey*ey;
      if(L<1e-12) continue;
      if(ray){
        const den=ray.dx*ey-ray.dy*ex2;
        if(Math.abs(den)<1e-9*Math.sqrt(L)) continue;
        const wx=ax-ray.x,wy=ay-ray.y,t=(wx*ey-wy*ex2)/den,k=(wx*ray.dy-wy*ray.dx)/den;
        if(k<-1e-9||k>1+1e-9||t<0) continue;
        const d=Math.abs(t-uq);
        if(d<=th&&d<bd&&!bad(ray.x+t*ray.dx,ray.y+t*ray.dy)){bd=d;best={x:ray.x+t*ray.dx,y:ray.y+t*ray.dy,kind:'edge',d,seg:[ax,ay,G[i+2],G[i+3]]};}
      }else{
        const t=Math.max(0,Math.min(1,((x-ax)*ex2+(y-ay)*ey)/L)),px=ax+ex2*t,py=ay+ey*t,d=Math.hypot(px-x,py-y);
        if(d<=th&&d<bd&&!bad(px,py)){bd=d;best={x:px,y:py,kind:'edge',d,seg:[ax,ay,G[i+2],G[i+3]]};}
      }
    }
  }
  return best;
}
/* A closed ring of points as sides */
const snapRing=Q=>{const G=[];for(let i=0;i<Q.length;i+=2){const j=(i+2)%Q.length;G.push(Q[i],Q[i+1],Q[j],Q[j+1]);}return G;};
/* A box's targets, turned with it: corners, edge midpoints, centre (an ellipse only the midpoints and centre, a note only the centre) */
function snapBoxSet(o,mode){
  const B=(u,v)=>boxPt(o,u,v),c=B(0.5,0.5);
  if(mode==='note') return {pts:[...c],segs:[]};
  const m=[...B(0.5,0),...B(1,0.5),...B(0.5,1),...B(0,0.5)];
  if(mode==='ellipse') return {pts:[...m,...c],segs:[]};
  const q=[...B(0,0),...B(1,0),...B(1,1),...B(0,1)];
  return {pts:[...q,...m,...c],segs:snapRing(q)};
}
const SNAP_INK_CAP=300;
/* An object's targets {pts,segs}, or null when it has none (patches and redaction boxes are left out) */
function objSnapPts(o){
  if(!o||!selectable(o)) return null;
  const t=o.type;
  if(t==='measure'){
    const P=mAbs(o),n=Math.floor(P.length/2),u=mCorners(o.kind,P),segs=[];
    if(n<2) return null;
    for(let i=0;i+1<n;i++) segs.push(P[2*i],P[2*i+1],P[2*i+2],P[2*i+3]);
    if(o.kind==='area'&&n>2) segs.push(P[2*n-2],P[2*n-1],P[0],P[1]);
    return {pts:P.slice(0,2*u),segs};
  }
  if(t==='line'){const [a,b]=lineEnds(o);return {pts:[a.x,a.y,b.x,b.y,(a.x+b.x)/2,(a.y+b.y)/2],segs:[a.x,a.y,b.x,b.y]};}
  if(t==='ink'){
    const pts=[],segs=[];
    for(const P of inkAbs(o)){
      const n=P.length/2,st=Math.max(1,Math.ceil(n/SNAP_INK_CAP)),idx=[];let lx=null,ly=null;
      for(let i=0;i<n;i+=st) idx.push(i);
      if(n&&idx[idx.length-1]!==n-1) idx.push(n-1);
      for(const i of idx){
        const x=P[2*i],y=P[2*i+1];
        pts.push(x,y);
        if(lx!=null) segs.push(lx,ly,x,y);
        lx=x;ly=y;
      }
    }
    return {pts,segs};
  }
  if(t==='markup'){
    const pts=[];
    for(const q of o.q||[]) for(let i=0;i+1<q.length;i+=2) pts.push(q[i]+o.x,q[i+1]+o.y);
    return {pts,segs:[]};
  }
  if(t==='note') return snapBoxSet(o,'note');
  return snapBoxSet(o,t==='shape'&&o.shape==='ellipse'?'ellipse':'box');
}
/* The page's crop: corners, midpoints and sides */
function snapCropSet(c){
  const x1=c.x+c.w,y1=c.y+c.h,xm=c.x+c.w/2,ym=c.y+c.h/2;
  return {pts:[c.x,c.y,x1,c.y,x1,y1,c.x,y1,xm,c.y,x1,ym,xm,y1,c.x,ym],segs:snapRing([c.x,c.y,x1,c.y,x1,y1,c.x,y1])};
}
/* The ends of each text line's baseline, ascender and descender lines (the lines under edits are left out) */
function snapTextPts(lines,used){
  const pts=[];
  for(const l of lines||[]){
    if(used&&used.has(l.key)) continue;
    for(const y of [l.uy,l.uy-l.asc*l.size,l.uy+l.desc*l.size]) for(const x of [l.ux0,l.ux1]) pts.push(...rotVec(x,y,l.ang));
  }
  return pts;
}
/* A corner drag's own targets: the measurement's other corners and the sides not touching corner i (a distance gives none of its own targets, but its dragged end avoids its other end; a closed perimeter's
   closing point is its first corner), and while drawing (live) its first corner once 3 corners are placed. An open perimeter's two ends are neighbours of each other
   with 2 or 3 corners (with 2, joining them would make a zero-length line; with 3, a line drawn there and back, not a closed shape); from 4 corners they stay targets of each other, and dragging one onto the other closes it */
function snapNear(kind,cl,u,i){
  if(kind==='perim'&&!cl){const o=[i-1,i+1].filter(k=>k>=0&&k<u);if(u===3&&i!==1) o.push(2-i);return o;}
  return [(i+1)%u,(i+u-1)%u];
}
/* The positions of corner i's neighbours from snapNear (the corners next to it along its sides, and an open 3-corner perimeter's other end), flat [x,y,...] (what a dragged corner never snaps onto); for a distance, its other end */
function snapAvoid(kind,P,i){
  if(kind==='dist'){const k=i===0?1:0;return P.length>=4?[P[2*k],P[2*k+1]]:[];}
  const u=mCorners(kind,P),o=[];
  for(const k of snapNear(kind,mClosed(kind,P),u,i)) o.push(P[2*k],P[2*k+1]);
  return o;
}
function snapOwn(kind,P,i,live){
  const n=Math.floor(P.length/2);
  if(kind==='dist') return null;
  if(live) return n>=3?{id:null,pts:[P[0],P[1]],segs:[],close:true}:null;
  const cl=mClosed(kind,P),ci=k=>cl&&kind==='perim'&&k===n-1?0:k,pts=[],segs=[],u=mCorners(kind,P);
  /* the corners next to i along its sides are left out (a short side is wanted, not none); from 4 corners an open perimeter's two ends stay targets of each other (with 2 or 3 they are neighbours) */
  const nb=k=>k===i||snapNear(kind,cl,u,i).includes(k);
  for(let k=0;k<u;k++) if(!nb(k)) pts.push(P[2*k],P[2*k+1]);
  for(let k=0;k<(kind==='area'?n:n-1);k++){const j=(k+1)%n;if(ci(k)===i||ci(j)===i) continue;segs.push(P[2*k],P[2*k+1],P[2*j],P[2*j+1]);}
  return {id:null,pts,segs};
}
/* ===== end of snapping ===== */

const M_KIND={dist:'Distance',perim:'Perimeter',area:'Area'},M_COLOR='#D32F2F',SVGNS='http://www.w3.org/2000/svg';
App.mscale={...M_DEF};
{
  const snap0=History.snap,rest0=History.restore;
  History.snap=label=>({...snap0(label),ms:JSON.stringify(App.mscale)});
  History.restore=s=>{App.mscale=s.ms?JSON.parse(s.ms):{...M_DEF};rest0(s);MeasureT.clear();MeasureT.legacy();MeasureT.dropCands();MeasureT.repaint(false);};
}
/* A measurement's SVG in its box (or, while drawing, in the page): the path, ticks or corners, the labelled value */
function mSvg(kind,P,c,sw,t,lab,R=0){
  const r=v=>Math.round(v*100)/100,n=Math.floor(P.length/2),pts=[];
  for(let i=0;i<n;i++) pts.push(`${r(P[2*i])},${r(P[2*i+1])}`);
  let s=kind==='area'&&n>=3?`<polygon class="q" points="${pts.join(' ')}" fill="${c}" fill-opacity=".12" stroke="${c}" stroke-width="${sw}" stroke-linejoin="round"/>`
    :`<polyline points="${pts.join(' ')}" fill="none" stroke="${c}" stroke-width="${sw}" stroke-linejoin="round" stroke-linecap="round"/><polyline class="hit" points="${pts.join(' ')}" fill="none" stroke="transparent" stroke-width="${Math.max(8,sw+6)}"/>`;
  if(kind==='dist'&&n===2){
    const L=Math.hypot(P[2]-P[0],P[3]-P[1])||1,nx=-(P[3]-P[1])/L*(3+sw),ny=(P[2]-P[0])/L*(3+sw);
    for(const i of [0,2]) s+=`<line x1="${r(P[i]-nx)}" y1="${r(P[i+1]-ny)}" x2="${r(P[i]+nx)}" y2="${r(P[i+1]+ny)}" stroke="${c}" stroke-width="${sw}" stroke-linecap="round"/>`;
  }else for(let i=0;i<n;i++) s+=`<circle cx="${r(P[2*i])}" cy="${r(P[2*i+1])}" r="${r(sw+0.9)}" fill="${c}"/>`;
  if(t&&n>=2){
    const fs=9,w=Measure.w(t,{font:'sans',size:fs})+8,hh=fs+5,L=mLabel(kind,P,lab,w,hh,R);
    if(L.moved) s+=`<line x1="${r(L.ax)}" y1="${r(L.ay)}" x2="${r(L.x)}" y2="${r(L.y)}" stroke="${c}" stroke-width=".75" stroke-dasharray="2.5 1.5"/>`;
    s+=`<g class="mlab"${R?` transform="rotate(${-R} ${r(L.x)} ${r(L.y)})"`:''}><rect x="${r(L.x-w/2)}" y="${r(L.y-hh/2)}" width="${r(w)}" height="${r(hh)}" rx="2" fill="#fff" stroke="${c}" stroke-width=".75"/><text x="${r(L.x)}" y="${r(L.y+fs*0.35)}" text-anchor="middle" font-size="${fs}" font-family="Arimo, Arial, Helvetica, sans-serif" fill="#1E2430">${esc(t)}</text></g>`;
  }
  return s;
}
ObjTypes.measure={
  label:o=>(M_KIND[o?.kind]||'Distance').toLowerCase(),
  handles:[],noRotate:true,ownOutline:true,
  make(){return h('div','ob ob-ms');},
  paint(o,el,v){
    place(el,o);cmClass(el,o);opac(el,o);
    const P=o.pts||[],c=esc(o.color||M_COLOR),sw=o.sw||1.5,t=mText(o.kind,P,App.mscale),s=svgIn(el,o.w,o.h),R=v?rotOf(v.p):0,k=[o.kind,c,sw,o.w,o.h,P.join(),t,o.lab?.join(),R].join('|');
    if(s._k===k) return;
    s._k=k;s.innerHTML=mSvg(o.kind,P,c,sw,t,o.lab,R);
  },
  /* A group resize: the points scale about the box's centre from where they were at the press (stashed on b), the box is refitted
     around them and the label's offset scales too; the caller then re-centres the box */
  scaled(o,s,b){
    if(!b||!(s>0)) return;
    if(!b.mP){b.mP=mAbs({...o,x:b.x,y:b.y});b.mLab=o.lab&&[...o.lab];}
    MeasureT.refit(o,mScaleAbout(b.mP,s,b.x+b.w/2,b.y+b.h/2));
    if(b.mLab) o.lab=[Math.round(b.mLab[0]*s*100)/100,Math.round(b.mLab[1]*s*100)/100];
  },
  /* A selected, unlocked measurement shows a dot on each corner and a grip over its label (HTML, so a finger can hold them: Chromium
     ignores touch-action on SVG children). The hook owns the whole container: it updates in place while it holds the same dots and
     rebuilds otherwise (it keeps its key on its own root, so a draw that cleared the container never leaves it half there). */
  outline(o,v,c){
    const P=mAbs(o),u=mCorners(o.kind,P),t=P.length>=4?mText(o.kind,P,App.mscale):'',lock=!!o.locked,key=o.id+'|'+u+'|'+(lock?1:0)+'|'+(t?1:0);
    let root=c.firstElementChild;
    if(!(root&&c.childElementCount===1&&root.dataset.k===key)){
      c.textContent='';root=h('div',{class:'so-mroot','data-k':key});
      if(!lock){
        for(let i=0;i<u;i++) root.append(h('i',{class:'so-md','data-h':'c'+i,title:'Drag to move this corner'}));
        if(t) root.append(h('i',{class:'so-ml','data-h':'lab',title:'Drag to move the label'}));
      }
      c.append(root);
    }
    if(lock) return;
    const z=App.z,sc=MeasureT.selCorner();
    for(let i=0;i<u;i++){const e=root.children[i],q=deskPt(v,P[2*i],P[2*i+1]);e.style.left=q.x+'px';e.style.top=q.y+'px';e.classList.toggle('on',!!sc&&sc.id===o.id&&sc.i===i);}
    if(t){
      /* the label stands upright on screen: the grip is its upright size, centred where the label goes */
      const lw=Measure.w(t,{font:'sans',size:9})+8,B=mLabelBox(o.kind,P,o.lab,lw,14,rotOf(v.p)),q=deskPt(v,B.x+B.w/2,B.y+B.h/2),e=root.lastElementChild;
      Object.assign(e.style,{left:(q.x-lw*z/2)+'px',top:(q.y-14*z/2)+'px',width:lw*z+'px',height:14*z+'px',transform:''});
    }
  },
  /* The dots and the grip route here from Drag.resize (the data-h of 'c0', 'c1', … and 'lab') */
  resizeDrag(e,k,o,p,v){
    if(k==='lab') MeasureT.labelDrag(e,v,p,o);
    else if(/^c\d+$/.test(k)) MeasureT.cornerDrag(e,v,p,o,+k.slice(1));
  },
  /* A double-click: within 8 screen px of a side of a perimeter or area it adds a corner there (where the press landed, read from lastDown, since
     the three callers of Hooks.objDbl pass no event); a refused insert (on a dot, at a side's end) does nothing; elsewhere it opens the comment */
  dbl(o,p){
    const d=lastDown&&performance.now()-lastDown.t<800?lastDown:null,v=d&&viewOf(p);
    if(v&&!o.locked&&(o.kind==='perim'||o.kind==='area')){
      /* a press that landed on a corner dot (its whole hit area) adds nothing and opens nothing */
      if(document.elementFromPoint(d.x,d.y)?.closest('.so-md')) return;
      const Q=clientToNative(v,d.x,d.y),P=mAbs(o),E=mNearestEdge(P,mClosed(o.kind,P),Q.x,Q.y),z=Math.max(0.2,App.z||1);
      if(E&&E.d*z<=8){
        const r=mInsertCorner(o.kind,P,Q.x,Q.y,8/z);
        if(r){
          History.push('Add corner');MeasureT.refit(o,r.P);MeasureT.corner=null;MeasureT.swallowAt=performance.now();
          objsChanged(p);bus.emit('geom');Overlay.update();
        }
        return;
      }
    }
    if(o.ann) CmPop.open(o,p);
  },
  /* The Inspector: X and Y are the first point (in the page as shown), then the measurement's values; a distance's length can be typed. No
     width, height or turn: the box follows the points. */
  geo(o,p,lk){
    const F=v=>Units.fmt(v),pt=()=>toDisp(p,o.x+(o.pts[0]||0),o.y+(o.pts[1]||0));
    const fx=ObjPanel.num('X',Units.u,()=>pt().x,v=>ObjPanel.edit(p,'Move',()=>moveDisp(o,p,v-pt().x,0)),lenStep,F,parseLen,lk);
    const fy=ObjPanel.num('Y',Units.u,()=>pt().y,v=>ObjPanel.edit(p,'Move',()=>moveDisp(o,p,0,v-pt().y)),lenStep,F,parseLen,lk);
    const k=()=>mK(App.mscale),len=()=>mLen(mAbs(o))*k(),trim=v=>mNum(v,4).replace(/(\.\d*?)0+$/,'$1').replace(/\.$/,'');
    const sec=h('section','sec',ObjPanel.head(cap(objLabel(o)),[o]),h('div','op-grid',fx.el,fy.el));
    if(o.kind==='dist'){
      const L=ObjPanel.num('Length',App.mscale.ru,len,v=>{
        if(!(v>0)||Math.abs(v-len())<5e-5) return;/* a length not above 0 is refused; an untouched field must not round the length to what it shows */
        ObjPanel.edit(p,'Resize',()=>MeasureT.refit(o,mSetLength(mAbs(o),v/k())));
      },()=>Math.pow(10,-mDec(App.mscale)),trim,s=>mParseLen(s,App.mscale.ru),lk);
      sec.append(h('div','op-grid',L.el));
    }else{
      const dl=h('dl','kv'),rows=[['Perimeter',()=>mText('perim',mAbs(o),App.mscale)]];
      if(o.kind==='area') rows.unshift(['Area',()=>mText('area',mAbs(o),App.mscale)]);
      if(o.kind==='perim') rows[0][0]='Length';
      for(const [n,fn] of rows){const dd=h('dd',null,fn());dl.append(h('dt',null,n),dd);ObjPanel.fields.push({show:()=>{dd.textContent=fn();}});}
      sec.append(dl);
    }
    sec.append(h('div','op-row',h('button',{type:'button',class:'btn sm',html:icon('mscale','i s')+'<span>Set the scale from this measurement</span>',onclick:()=>MeasureT.calFrom(o)})));
    return sec;
  },
  cmIcon:o=>o.kind==='area'?'marea':o.kind==='perim'?'mperim':'mdist',
  cmQuote:o=>`${M_KIND[o.kind]||'Distance'}: ${mText(o.kind,o.pts||[],App.mscale)}`
};
const MeasureT={
  st:null,/* the measurement being drawn: {kind, p, v, P (page units), cur, t} */
  /* One paint a frame: draw() only asks for it */
  draw(){if(!this.dr) this.dr=requestAnimationFrame(()=>{this.dr=0;this.drawNow();});},
  drawNow(){
    const S=this.st;
    if(!S||!S.v.alive) return;
    const el=S.v.layer('mlive');
    let svg=el.firstChild;
    if(!svg){svg=document.createElementNS(SVGNS,'svg');svg.setAttribute('class','cmsvg');svg.setAttribute('preserveAspectRatio','none');el.append(svg);}
    svg.setAttribute('viewBox',`0 0 ${S.p.w} ${S.p.h}`);
    const P=[...S.P,...(S.cur||[])];
    if(!P.length){el.firstChild?.replaceChildren?.();return;}
    const live=S.kind==='area'&&P.length===4?'perim':S.kind;
    svg.innerHTML=P.length>=4?mSvg(live,P,M_COLOR,1.5,mText(live,P,App.mscale),null,rotOf(S.p)):`<circle cx="${P[0]}" cy="${P[1]}" r="2.4" fill="${M_COLOR}"/>`;
  },
  clear(){
    const S=this.st;
    if(this.dr){cancelAnimationFrame(this.dr);this.dr=0;}
    if(S){S.v.layers?.mlive?.remove();if(S.v.layers) delete S.v.layers.mlive;}
    this.st=null;this.keys(false);this.snapUnmark();
  },
  cancel(){this.clear();},
  at(S,e){const Q=clientToNative(S.v,e.clientX,e.clientY);return [Q.x,Q.y];},
  /* The one place a point of a measurement is picked: from the raw pointer point q (page units), Shift holds it on its 45° ray from the
     fixed neighbour opt.ref ([x,y], or none), then snaps it to the nearest target (MeasureT.cands; opt.ex is the id of a measurement being edited, which
     is left out, opt.own its own targets). Shift, Ctrl and Meta are read from the live state (this.mods), never from ev. Ctrl or Meta turns snapping off; the threshold is 7 screen px, 12 for a finger. */
  pick(v,p,q,ev,opt={}){
    const r=opt.ref,M=this.mods;let x=q[0],y=q[1],ray=null;
    this.lastHit=null;
    if(M.shift&&r){[x,y]=mSnap(r[0],r[1],q[0],q[1]);ray=snapRay(r[0],r[1],q[0],q[1]);}
    /* "Round lengths to": the length from the fixed neighbour rounded along its ray, when nothing snapped (not while a known length is drawn) */
    const rnd=()=>{
      if(!r||this.cal||!(+(App.mscale.rnd??0)>0)) return [x,y];
      const L=Math.hypot(x-r[0],y-r[1]),L2=mRound(L,App.mscale);
      return L>0&&L2!==L?[r[0]+(x-r[0])*L2/L,r[1]+(y-r[1])*L2/L]:[x,y];
    };
    if(M.ctrl||M.meta){this.snapUnmark();return rnd();}/* Ctrl or Meta: snapping off */
    const th=(ev?.pointerType==='touch'?12:7)/Math.max(0.05,App.z||1),hit=snapPick(this.cands(p,opt.ex,opt.own,{x,y,r:th,ray:!!ray}),x,y,th,{ray,avoid:opt.own&&opt.own.drag!=null&&!opt.own.live?snapAvoid(opt.own.kind,opt.own.P,opt.own.drag):null});
    if(!hit){this.snapUnmark();return rnd();}
    this.lastHit=hit;this.snapMark(v,hit);
    return [hit.x,hit.y];
  },
  corner:null,/* the selected corner {id,i} (not document state) */
  /* The selected corner, only while its measurement is the one unlocked selection and still has it */
  selCorner(){
    const c=this.corner;if(!c) return null;
    const o=Sel.ids.size===1&&Sel.ids.has(c.id)?Sel.p?.objs.find(x=>x.id===c.id):null;
    if(o&&o.locked) this.corner=null;/* locking lets go of the corner: it must not come back on Unlock */
    return o&&o.type==='measure'&&!o.locked&&c.i<mCorners(o.kind,mAbs(o))?c:null;
  },
  /* The selected corner taken away (Delete, Backspace, the bar's button): true when it handled the key, with a flash when too few corners would be left */
  removeCorner(){
    const c=this.selCorner();if(!c) return false;
    const p=Sel.p,o=p.objs.find(x=>x.id===c.id),P=mAbs(o),Q=mRemoveCorner(o.kind,P,c.i);
    if(!Q){
      flash(o.kind==='dist'?'A distance keeps both ends':o.kind==='area'||mClosed(o.kind,P)?'This shape needs at least 3 corners':'A perimeter needs at least 2 corners');
      return true;
    }
    History.push('Remove corner');this.refit(o,Q);this.corner=null;
    objsChanged(p);bus.emit('geom');Overlay.barKey='';Overlay.update();
    return true;
  },
  down(e,hit,kind){
    if(App.pinching||!hit?.p||!hit.v||Drag.cur) return;
    /* the main button, a touch or a pen's tip only: a right click or a pen's barrel button places nothing, nor does a second finger */
    if(e.button!==0||e.isPrimary===false) return;
    const p=hit.p,v=hit.v;
    if(kind==='dist'){
      this.clear();
      const S=this.st={kind,p,v,P:this.pick(v,p,[hit.x,hit.y],e),cur:null,r0:[hit.x,hit.y],raw:null};
      /* the 2 pt test for a click is on the raw points: a rounding step must not turn a wobble into a line */
      this.track(e,ev=>{S.raw=this.at(S,ev);S.cur=this.pick(v,p,S.raw,ev,{ref:S.P});this.draw();},
        ()=>{if(this.st===S&&S.cur&&Math.hypot((S.raw||S.cur)[0]-S.r0[0],(S.raw||S.cur)[1]-S.r0[1])>=2&&Math.hypot(S.cur[0]-S.P[0],S.cur[1]-S.P[1])>=0.5) this.make(p,kind,[...S.P,...S.cur]);if(this.st===S) this.clear();},
        ()=>{if(this.st===S) this.clear();});
      this.draw();
      return;
    }
    if(this.st&&(this.st.p!==p||this.st.kind!==kind)) this.finish();
    const touch=e.pointerType==='touch';
    /* the second press of a double-click on the first corner has just closed the shape: it starts nothing */
    const ca=this.closedAt;
    if(ca&&!this.st){
      const q=clientToNative(v,e.clientX,e.clientY);
      if(ca.p===p&&performance.now()-ca.t<450&&Math.hypot(q.x-ca.raw[0],q.y-ca.raw[1])<=(touch?12:4)/Math.max(0.2,App.z||1)) return;
      this.closedAt=null;
    }
    let T=this.st;
    if(!T){T=this.st={kind,p,v,P:[],cur:null,t:-1e9,raw:null};this.keys(true);}
    /* a corner, from a raw point: Shift keeps the segment level, upright or at 45° */
    const cand=ev=>{const n=T.P.length;return this.pick(v,p,this.at(T,ev),ev,{ref:n>=2?[T.P[n-2],T.P[n-1]]:null,own:{kind,P:T.P,live:true}});};
    /* the second press of a double-click (or double tap) lands where the first one added a corner: that finishes it. The test uses the raw point,
       before Shift: within 4 screen px for a mouse or pen, 12 for a finger, within 450 ms */
    const place=ev=>{
      if(this.st!==T) return;
      const now=performance.now(),raw=this.at(T,ev);
      if(T.P.length&&T.raw&&now-T.t<450&&Math.hypot(raw[0]-T.raw[0],raw[1]-T.raw[1])<=(touch?12:4)/Math.max(0.2,App.z||1)){this.finish();return;}
      const q=cand(ev),n=T.P.length;
      /* a press snapped to the first corner (three or more are placed) closes the shape: an area adds no point, a perimeter ends on its first point */
      if(n>=6&&(this.lastHit?.close||Math.hypot(q[0]-T.P[0],q[1]-T.P[1])<0.01)){/* (another target on the same spot counts too) */if(kind==='perim') T.P.push(T.P[0],T.P[1]);this.finish();this.closedAt={p,t:now,raw};return;}
      if(n&&Math.hypot(q[0]-T.P[n-2],q[1]-T.P[n-1])<0.5) return;/* no zero-length side, whatever the time */
      T.P.push(q[0],q[1]);T.t=now;T.raw=raw;T.cur=null;this.draw();
    };
    if(!touch){place(e);return;}
    /* a finger: the corner follows it, with the snapped preview, and is placed where it lifts; a pinch or a cancel places nothing */
    const mv=ev=>{if(this.st!==T) return;T.cur=cand(ev);this.draw();};
    this.track(e,mv,ev=>{place(ev);if(this.st===T) this.snapUnmark();},()=>{this.snapUnmark();if(this.st!==T) return;T.cur=null;if(T.P.length) this.draw();else this.clear();});
    mv(e);
  },
  move(e){
    const S=this.st;
    if(!S){this.hover(e);return;}
    if(S.kind==='dist') return;
    const n=S.P.length;
    S.cur=this.pick(S.v,S.p,this.at(S,e),e,{ref:n>=2?[S.P[n-2],S.P[n-1]]:null,own:{kind:S.kind,P:S.P,live:true}});this.draw();
  },
  /* A pointer drag of Measure on Drag.track; the move callback is kept (dragCb) so a key, a zoom or a model arriving can run it again */
  track(e,move,end,cancel){
    const t={move,id:e.pointerId};this.dragCb=t;
    const fin=()=>{if(this.dragCb===t) this.dragCb=null;};
    Drag.track(e,move,ev=>{fin();end?.(ev);},()=>{fin();cancel?.();});
  },
  /* Hover with a Measure tool before the first click (a mouse or pen over a page): the ring at what a click there would snap to */
  hover(e){
    if(this.st||Drag.cur||App.pinching||e.pointerType==='touch'||e.buttons){return;}
    const hit=hitPage(e);
    if(!hit||Dialog.stack.length){this.snapUnmark();return;}
    this.pick(hit.v,hit.p,[hit.x,hit.y],e,{});
  },
  finish(){
    const S=this.st;
    if(!S) return;
    if(S.P.length>=(S.kind==='area'?6:4)) this.make(S.p,S.kind,S.P);
    this.clear();
  },
  keys(on){
    if(on&&!this.kh){
      this.kh=e=>{
        if(!this.st||Dialog.stack.length) return;
        if(isTyping(e.target)||e.target.closest?.('.menu')) return;/* those keys belong to the field or menu in front of the user */
        if(e.key==='Enter'){e.preventDefault();e.stopPropagation();this.finish();}
        else if(e.key==='Escape'){e.preventDefault();e.stopPropagation();this.clear();}
        else if(e.key==='Backspace'){e.preventDefault();e.stopPropagation();if(this.st.P.length>2){this.st.P.length-=2;this.draw();}else this.clear();}
      };
      window.addEventListener('keydown',this.kh,true);
    }else if(!on&&this.kh){window.removeEventListener('keydown',this.kh,true);this.kh=null;}
  },
  make(p,kind,P){
    if(!App.pages.includes(p)) return;
    if(this.cal&&kind==='dist'){const L=mLen(P);if(!(L>0.5)) return null;this.cal=false;status(M_HINT.mdist||'');this.calAsk(L);return null;}/* drawing a known length for the scale */
    const o={id:uid('o'),type:'measure',kind,rot:0,color:M_COLOR,sw:1.5,...mRefit(P),ann:mkAnn()};
    History.push(M_KIND[kind]);
    p.objs.push(o);objsChanged(p);
    return o;
  },
  /* Every edit of a measurement's points goes through here: the box follows the points (turn 0), the label offset stays */
  refit(o,P){Object.assign(o,mRefit(P),{rot:0});return o;},
  /* Old measurements may be turned or in a box that doesn't bound them: refit them as they were seen, without a History step */
  legacy(){
    let n=0;
    for(const p of App.pages) for(const o of p.objs||[]){
      if(o.type!=='measure') continue;
      const L=mLegacy(o);
      if(!L) continue;
      this.refit(o,L.P);if(L.lab) o.lab=L.lab;n++;
    }
    if(n) this.repaint(false);
    return n;
  },
  repaint(dirty=true){for(const p of App.pages) if(p.objs.some(o=>o.type==='measure')){if(dirty) objsChanged(p);else for(const V of [Viewer.views.get(p.id),Thumbs.views.get(p.id)]) if(V) try{syncObjs(V);}catch(e){}}},
  /* Every change of the scale (the dialog, the drawn length, a measurement's value) goes through here: one undo step, other fields of the scale kept */
  setScale(S,label='Measurement scale'){
    History.push(label);
    const m={...App.mscale,...S};
    if(!('rnd' in S)) m.rnd=mRndFor(m.ru,m.rnd);/* a step the new unit doesn't offer goes off */
    App.mscale=m;
    markDirty();this.repaint();
    if(Sel.ids.size) Inspector.render();
    toast(`Scale: ${mScaleStr(App.mscale)}`);
  },
  /* The scale from a measurement the user knows the size of */
  calFrom(o){return this.calAsk(o.kind==='area'?mArea(mAbs(o)):mLen(mAbs(o)),o.kind);},
  /* the size the drawn line (L, page units; for kind 'area', the page area) stands for */
  async calAsk(L,kind='dist'){
    const ar=kind==='area';
    if(!(L>(ar?0.25:0.5))) return;
    const sc={...M_DEF,...App.mscale},U=Object.keys(M_UNITS),pu=M_UNITS[sc.pu]||72;
    const val=h('input',{class:'field',type:'number',min:'0',step:'any',value:'1',style:{width:'110px'},'aria-label':ar?'The area’s real size':kind==='perim'?'The perimeter’s real length':'The line’s real length'});
    const un=h('select',{class:'field','aria-label':'Its unit'});for(const u of U) un.append(h('option',{value:u,selected:u===sc.ru||null},ar?u+'²':u));
    const note=ar?`The area is ${mNum(L/(pu*pu),3)} ${sc.pu}² on the page. How big is it really?`
      :`The ${kind==='perim'?'perimeter':'line'} you ${kind==='perim'?'selected':'drew'} is ${mNum(L/pu,3)} ${sc.pu} long on the page. How long is it really?`;
    const body=h('div','hf-dlg ms-dlg',h('p','ms-note',note),h('div','op-row',h('span','lab','It is'),val,un));
    const v=await Dialog.open({title:'Measurement scale',body,actions:[{label:'Cancel',value:null},{label:'Apply',kind:'primary',value:'on'}],init:()=>{val.focus();val.select();}});
    const n=parseFloat(val.value);
    if(v!=='on'||!(n>0)) return;
    this.setScale({...(ar?mCalibArea(L,n,un.value,sc.pu):mCalib(L,n,un.value,sc.pu)),prec:sc.prec??2});
  },
  async dialog(){
    if(!App.pages.length) return;
    const sc={...M_DEF,...App.mscale},U=Object.keys(M_UNITS);
    const num=(v,lab)=>h('input',{class:'field',type:'number',min:'0',step:'any',value:String(mNF(v)),style:{width:'96px'},'aria-label':lab});
    const sel=(v,lab)=>{const s=h('select',{class:'field','aria-label':lab});for(const u of U) s.append(h('option',{value:u,selected:u===v||null},u));return s;};
    const pv=num(sc.pv,'Length on the page'),pu=sel(sc.pu,'Unit on the page'),rv=num(sc.rv,'Length it stands for'),ru=sel(sc.ru,'Unit it stands for'),st={prec:sc.prec??2,rnd:mRndFor(sc.ru,sc.rnd)};
    /* "Round lengths to": the steps of the unit it stands for, rebuilt when that unit changes (a step the new unit doesn't offer goes to Off) */
    const rd=h('select',{class:'field ms-rnd','aria-label':'Round lengths to'}),fillRnd=()=>{
      st.rnd=mRndFor(ru.value,st.rnd);rd.textContent='';
      rd.append(h('option',{value:'0',selected:!st.rnd||null},'Off'));
      for(const v of mRndSteps(ru.value)){const n=Math.round(1/v),t=ru.value==='in'&&v<1?`1/${n}`:mNum(v,3).replace(/\.?0+$/,'');rd.append(h('option',{value:String(v),selected:v===st.rnd||null},`${t} ${ru.value}`));}
    };
    fillRnd();rd.addEventListener('change',()=>{st.rnd=+rd.value;});ru.addEventListener('change',fillRnd);
    const body=h('div','hf-dlg ms-dlg',
      h('div','op-row',h('span','lab','On the page'),pv,pu),
      h('div','op-row',h('span','lab','Stands for'),rv,ru),
      h('div','op-row',h('span','lab','Decimals'),seg([[0,'0'],[1,'1'],[2,'2'],[3,'3']],st.prec,v=>{st.prec=+v;})),
      h('div','op-row',h('span','lab','Round lengths to'),rd),
      h('p','ms-note','Every measurement in this document uses this scale.'));
    const v=await Dialog.open({title:'Measurement scale',body,actions:[{label:'Draw a known length…',value:'draw'},{label:'Cancel',value:null},{label:'Apply',kind:'primary',value:'on'}],init:()=>rv.focus()});
    if(v==='draw'){setTool('mdist');this.cal=true;status('Drag along something whose length you know, then type that length.');return;}
    if(!v) return;
    const keep=(f,v)=>f.value===String(mNF(v))?v:parseFloat(f.value),n={pv:Math.max(1e-6,keep(pv,sc.pv)||1),pu:pu.value,rv:Math.max(1e-6,keep(rv,sc.rv)||1),ru:ru.value,prec:st.prec,rnd:mRndFor(ru.value,st.rnd)};
    if(['pv','pu','rv','ru'].every(k=>n[k]===sc[k])&&n.prec===(sc.prec??2)&&n.rnd===mRndFor(sc.ru,sc.rnd)) return;/* nothing changed: no undo step */
    this.setScale(n);
  }
};
const M_HINT={};
for(const [id,kind,label,key,hint] of [
  ['mdist','dist','Distance','d',`Drag from one point to another. Ends snap to lines and corners (hold ${MODK} to place freely). Shift keeps it level, upright or at 45°.`],/* also draws the known length for Scale */
  /* the commonest way to finish comes first: the status bar cuts a long hint short in a narrow window */
  ['mperim','perim','Perimeter',null,`Click each corner; double-click or press Enter to finish, or click the first corner again to close it. Backspace takes back a corner. Hold ${MODK} to turn snapping off.`],
  ['marea','area','Area',null,`Click each corner of the area; double-click, press Enter or click the first corner again to finish. Backspace takes back a corner. Hold ${MODK} to turn snapping off.`]])
  Tools.add({id,label,icon:id,...(key?{key}:{}),compact:true,
    enter(){M_HINT[id]=hint;status(MeasureT.cal?'Drag along something whose length you know, then type that length.':hint);MeasureT.warm();},leave(){status('');MeasureT.clear();MeasureT.closedAt=null;MeasureT.cal=false;},
    down(e,hit){MeasureT.down(e,hit,kind);},
    hover(e){MeasureT.move(e);}});
Actions.add({id:'mscale',label:'Scale',icon:'mscale',compact:true,on:()=>App.pages.length>0,run:()=>MeasureT.dialog()});
group('comment').items.push({id:'measure',label:'Measure',items:['mdist','mperim','marea','-','mscale']});
bus.on('reset',()=>{MeasureT.clear();App.mscale={...M_DEF};});
bus.on('doc',()=>MeasureT.legacy());
for(const ev of ['sel','reset','tool']) bus.on(ev,()=>{MeasureT.corner=null;});
/* The press right after a double-click that added a corner is swallowed (one arriving within 50 ms), so a wobble can't move the measurement */
{
  const od0=Hooks.overlayDown;
  Hooks.overlayDown=function(e){
    const s=MeasureT.swallowAt;MeasureT.swallowAt=0;
    if(s&&performance.now()-s<50) return true;
    return od0.call(this,e);
  };
  for(const k of ['delete','backspace']){
    const prev=Keys.m.get(k).fn;
    Keys.bind(k,e=>{if(canEdit()&&MeasureT.removeCorner()) return;return prev(e);});
  }
  const esc0=Hooks.escapeFirst;
  Hooks.escapeFirst=function(){
    if(MeasureT.selCorner()){MeasureT.corner=null;Overlay.update();return true;}
    return esc0.call(this);
  };
  const bk0=Hooks.barKey;
  Hooks.barKey=function(){return bk0.call(this)+(MeasureT.selCorner()?'mc':'');};
  BarHooks.push((b,btn,items,p,one)=>{
    if(one?.type==='measure'&&one.kind!=='dist'&&MeasureT.selCorner()) b.append(btn('trash','Remove corner',()=>MeasureT.removeCorner(),true));
  });
}
/* Saving: Line, PolyLine and Polygon annotations with the measurement as their text, a /Measure dictionary for viewers
   that read it, and an appearance drawn as on screen */
PageOps.prototype.measure=async function(o,P,t,R=0){
  const c=o.color||M_COLOR,sw=o.sw||1.5,n=Math.floor(P.length/2),f=await this.w.font({font:'sans'}),fs=9,k=0.5523;
  const path=()=>{let s=`${nf(P[0])} ${nf(P[1])} m `;for(let i=1;i<n;i++) s+=`${nf(P[2*i])} ${nf(P[2*i+1])} l `;return s+(o.kind==='area'?'h ':'');};
  let s='q\n'+this.alpha(o.opacity)+pdfStroke(c)+pdfFill(c)+`${nf(sw)} w 1 J 1 j\n`;
  if(o.kind==='area') s+='q\n'+this.alpha(0.12)+path()+'f\nQ\n';
  s+=path()+'S\n';
  if(o.kind==='dist'&&n===2){
    const L=Math.hypot(P[2]-P[0],P[3]-P[1])||1,nx=-(P[3]-P[1])/L*(3+sw),ny=(P[2]-P[0])/L*(3+sw);
    for(const i of [0,2]) s+=`${nf(P[i]-nx)} ${nf(P[i+1]-ny)} m ${nf(P[i]+nx)} ${nf(P[i+1]+ny)} l S\n`;
  }else for(let i=0;i<n;i++){const x=P[2*i],y=P[2*i+1],r=sw+0.9;s+=`${nf(x+r)} ${nf(y)} m ${nf(x+r)} ${nf(y+k*r)} ${nf(x+k*r)} ${nf(y+r)} ${nf(x)} ${nf(y+r)} c ${nf(x-k*r)} ${nf(y+r)} ${nf(x-r)} ${nf(y+k*r)} ${nf(x-r)} ${nf(y)} c ${nf(x-r)} ${nf(y-k*r)} ${nf(x-k*r)} ${nf(y-r)} ${nf(x)} ${nf(y-r)} c ${nf(x+k*r)} ${nf(y-r)} ${nf(x+r)} ${nf(y-k*r)} ${nf(x+r)} ${nf(y)} c f\n`;}
  /* the label, upright, where the screen puts it (mLabelAt works y down, so in PDF space with y turned) */
  const Y=[];for(let i=0;i<n;i++) Y.push(P[2*i],-P[2*i+1]);
  const tt=this.w.clean(f,t),/* clean() is enough here: t is mText (digits, ',', '.', a space, '/', the fractions \u00bc \u00bd \u00be, a unit from M_UNITS' ASCII keys and '\u00b2'), all WinAnsi by construction, so a label never holds a picture (v1.4.1; a unit row checks every unit, kind and rounding step) */tw=f.widthOfTextAtSize(tt,fs),bw=tw+8,bh=fs+5,La=mLabel(o.kind,Y,o.lab&&[o.lab[0],o.lab[1]],bw,bh,R),lx=La.x,ly=-La.y;
  if(La.moved) s+=`q 0.75 w [2.5 1.5] 0 d ${nf(La.ax)} ${nf(-La.ay)} m ${nf(lx)} ${nf(ly)} l S Q\n`;
  const sp=Math.abs(Math.round(R/90))%2===1,ew=sp?bh:bw,eh=sp?bw:bh;/* the label's extents in the page's own coordinates */
  if(!R) s+=`q 1 g 0.75 w ${nf(lx-bw/2)} ${nf(ly-bh/2)} ${nf(bw)} ${nf(bh)} re B Q\nBT\n${pdfFill('#1E2430')}${this.font(f)} ${nf(fs)} Tf ${nf(lx-tw/2)} ${nf(ly-fs*0.35)} Td ${f.encodeText(tt).toString()} Tj\nET\nQ\n`;
  else{
    /* on a turned page the viewer turns the page clockwise by R: the label is drawn counter-clockwise by R about its centre, so it stands upright */
    const a=R*Math.PI/180,cs=Math.round(Math.cos(a)*1e6)/1e6,sn=Math.round(Math.sin(a)*1e6)/1e6;
    s+=`q ${nf(cs)} ${nf(sn)} ${nf(-sn)} ${nf(cs)} ${nf(lx)} ${nf(ly)} cm\nq 1 g 0.75 w ${nf(-bw/2)} ${nf(-bh/2)} ${nf(bw)} ${nf(bh)} re B Q\nBT\n${pdfFill('#1E2430')}${this.font(f)} ${nf(fs)} Tf ${nf(-tw/2)} ${nf(-fs*0.35)} Td ${f.encodeText(tt).toString()} Tj\nET\nQ\nQ\n`;
  }
  this.s+=s;
  const B=mBounds([...P,lx-ew/2,ly-eh/2,lx+ew/2,ly+eh/2]),m=sw+6;
  return [B[0]-m,B[1]-m,B[2]+m,B[3]+m].map(v=>+nf(v));
};
/* A measurement as an annotation (with its replies): PdfWriter.comments (save.js) calls this where a comment has no routine of its own
   (type 'measure'), so measurements are written in the page's list order like every other comment. Returns false when there is nothing to write. */
PdfWriter.prototype.annMeasure=async function(pg,p,o,arr){
  if(o.type!=='measure'||!o.ann||(o.pts||[]).length<4) return false;
  const {PDFHexString,PDFString}=PDFLib,ctx=this.doc.context,v=p.view,S=t=>PDFHexString.fromText(String(t||'')),Dt=t=>PDFString.fromDate(new Date(t||Date.now()));
  const sc={...M_DEF,...App.mscale},k=mK(sc),fx=n=>+nf(n),den=mDen(sc),NF=(u,c,kind)=>({Type:'NumberFormat',U:PDFHexString.fromText(u),C:mNF(c),...kind!=='A'&&den?{D:den,F:'F'}:{D:10**(kind==='A'?sc.prec??2:mDec(sc)),F:'D'}});
  const P=[];for(let i=0;i+1<o.pts.length;i+=2) P.push(o.x+o.pts[i]+v[0],v[3]-(o.y+o.pts[i+1]));
  const t=mText(o.kind,o.pts,sc),g=new PageOps(this,pg,new FormRes()),rect=await g.measure(o,P,t,rotOf(p));
  const A={Type:'Annot',Subtype:o.kind==='dist'?'Line':o.kind==='perim'?'PolyLine':'Polygon',Rect:rect,F:4,P:pg.ref,NM:S(o.id),T:S(o.ann.by),Contents:S(o.ann.txt?.trim()?t+'\n'+o.ann.txt.trim():t),Subj:S(M_KIND[o.kind]),
    CreationDate:Dt(o.ann.at),M:Dt(o.ann.mod||o.ann.at),C:(rgbOf(o.color||M_COLOR)||[0.83,0.18,0.18]).map(fx),BS:{W:fx(o.sw||1.5)},
    IT:o.kind==='dist'?'LineDimension':o.kind==='perim'?'PolyLineDimension':'PolygonDimension',
    Measure:{Type:'Measure',Subtype:'RL',R:PDFHexString.fromText(mScaleStr(sc)),X:[NF(sc.ru,k,'X')],D:[NF(sc.ru,k,'D')],A:[NF(sc.ru+'\u00b2',k*k,'A')]},
    AP:{N:ctx.register(ctx.flateStream(g.s,{Type:'XObject',Subtype:'Form',BBox:rect,Resources:g.R.d}))}};
  if(o.kind==='dist') Object.assign(A,{L:P.slice(0,4).map(fx),Cap:true});else A.Vertices=P.map(fx);
  if(o.opacity!=null&&o.opacity<1) A.CA=o.opacity;
  const ref=ctx.register(ctx.obj(A));
  arr.push(ref);
  for(const r of o.ann.re||[]) arr.push(ctx.register(ctx.obj({Type:'Annot',Subtype:'Text',Rect:rect,F:28,P:pg.ref,IRT:ref,RT:'R',Name:'Comment',NM:S(r.id),T:S(r.by),Contents:S(r.txt),CreationDate:Dt(r.at),M:Dt(r.at),AP:{N:this.blankAP()}})));
  return true;
};
/* The label moves on its own: drag it with Select (a dashed leader joins it to what it measures). A touch drags it by its grip instead (step 2) */
Object.assign(MeasureT,{
  /* A corner dragged: it follows the pointer (Shift keeps its side level, upright or at 45° from its neighbour), and the box refits around the points
     as they were at the press. One undo step, after 2 px; a click without moving selects the corner; Escape, a cancel or a pinch puts it back. */
  cornerDrag(e,v,p,o,i){
    const kind=o.kind,P0=mAbs(o),u=mCorners(kind,P0);
    if(!(i>=0&&i<u)) return;
    const j=i>0?i-1:Math.min(1,u-1),ref=j===i?null:[P0[2*j],P0[2*j+1]];/* Shift's fixed neighbour: the previous corner, the next one for the first */
    let moved=false,ent=null;
    this.track(e,ev=>{
      if(!moved){if(Math.hypot(ev.clientX-e.clientX,ev.clientY-e.clientY)<2) return;moved=true;History.push('Move corner');ent=History.undo.at(-1);Overlay.dragging=true;}
      const Q=clientToNative(v,ev.clientX,ev.clientY),q=this.pick(v,p,[Q.x,Q.y],ev,{ref,ex:o.id,own:{kind,P:P0,drag:i}});
      this.refit(o,mMoveCorner(kind,P0,i,q[0],q[1]));
      paintObj(v,o);Readout.show(ev,mText(kind,mAbs(o),App.mscale));Overlay.now();
    },()=>{
      Drag.done();this.snapUnmark();
      if(moved){this.corner=null;markDirty();Viewer.refresh(p);bus.emit('geom');}else this.corner={id:o.id,i};
      Overlay.update();
    },()=>{Drag.done();this.snapUnmark();if(moved) History.revert(ent);else Overlay.update();});
  },
  /* The label drag. It snaps (snapLabel): back to its place within the threshold, lined up with other labels and objects (guides), Shift along or
     across its segment, Ctrl or Meta off. A drag that ends where it started leaves no undo step; a cancel gives the label back. */
  labelDrag(e,v,p,o){
    const s=clientToNative(v,e.clientX,e.clientY),l0=o.lab&&[...o.lab],R=rotOf(p);
    let moved=false,st=null,ent=null;
    const setup=()=>{
      const P=mAbs(o),lw=Measure.w(mText(o.kind,P,App.mscale),{font:'sans',size:9})+8,B=mLabelBox(o.kind,P,null,lw,14,R),d=mLabelAt(o.kind,P,lw,14,R),
        C=Snap.cands(p,new Set([o])),xs=[...C.xs],ys=[...C.ys];
      for(const m of p.objs){
        if(m===o||m.type!=='measure'||!m.pts||m.pts.length<4) continue;
        const Q=mAbs(m),t=mText(m.kind,Q,App.mscale);if(!t) continue;
        const b=mLabelBox(m.kind,Q,m.lab,Measure.w(t,{font:'sans',size:9})+8,14,R);
        xs.push(b.x,b.x+b.w/2,b.x+b.w);ys.push(b.y,b.y+b.h/2,b.y+b.h);
      }
      st={def:{x:d.x,y:d.y,ax:d.ax,ay:d.ay,w:B.w,h:B.h,l0:l0||[0,0],area:o.kind==='area'},others:{xs,ys}};
    };
    const same=()=>(!o.lab&&!l0)||(o.lab&&l0&&o.lab[0]===l0[0]&&o.lab[1]===l0[1])||(!o.lab&&l0&&!l0[0]&&!l0[1])||(o.lab&&!l0&&!o.lab[0]&&!o.lab[1]);
    this.track(e,ev=>{
      const q=clientToNative(v,ev.clientX,ev.clientY),M=this.mods;
      if(!moved){
        if(Math.hypot(q.x-s.x,q.y-s.y)<1) return;
        moved=true;History.push('Move label');ent=History.undo.at(-1);Overlay.dragging=true;setup();
      }
      const w=snapLabel([(l0?l0[0]:0)+q.x-s.x,(l0?l0[1]:0)+q.y-s.y],st.def,Snap.th(),M.shift,M.ctrl||M.meta,st.others);
      if(w.lab) o.lab=[Math.round(w.lab[0]*100)/100,Math.round(w.lab[1]*100)/100];else delete o.lab;
      Guides.show(v,w.g);paintObj(v,o);Overlay.now();
    },()=>{
      Drag.done();
      if(moved){
        if(same()){if(l0) o.lab=l0;else delete o.lab;History.drop(ent);paintObj(v,o);}
        else{markDirty();Viewer.refresh(p);bus.emit('geom');}
      }
      Overlay.update();
    },()=>{Drag.done();if(moved) History.revert(ent);else Overlay.update();});
  }
});
/* ----- Snapping: the targets of a page (cached), the ring and the highlighted side ----- */
Object.assign(MeasureT,{
  snapCache:new WeakMap(),/* page -> {objs, n, list: the sources of the page and its objects} */
  objEnt:new WeakMap(),/* object -> {sig, src}: its targets, rebuilt when it changes */
  loading:new Set(),failedModels:new Set(),gen:0,
  /* a page's cached targets are forgotten (every page when none is given) */
  dropCands(p){if(p) this.snapCache.delete(p);else this.snapCache=new WeakMap();},
  /* an object's targets as a source, rebuilt only when its geometry changed */
  objSrc(o){
    const sig=[o.x,o.y,o.w,o.h,o.rot,o.paths,o.pts,o.q,o.shape,o.kind,o.type],E=this.objEnt.get(o);
    if(E&&E.sig.every((v,i)=>v===sig[i])) return E.src;
    const t=objSnapPts(o),src=t?{id:o.id,pts:t.pts,segs:t.segs}:null;
    this.objEnt.set(o,{sig,src});
    return src;
  },
  /* A model (images, text, the PDF's lines) the page hasn't got yet is loaded now and the page's targets rebuilt when it arrives; a load that failed
     isn't tried again. paths false leaves out the lines (a warm-up asks for them separately, a few pages at a time); only true asks for the lines alone (a page whose lines were evicted). It returns when the loads are over. */
  want(p,paths=true,only=false){
    const g=this.gen,ks=[],all=[];
    if(!only&&p.src!=null&&!ImgModel.peek(p)) ks.push(['i'+p.src+':'+p.si,()=>ImgModel.get(p)]);
    if(!only&&(p.src!=null||TextModel.has(p))&&!TextModel.peek(p)) ks.push(['t'+TextModel.key(p),()=>TextModel.get(p)]);
    if(paths&&p.src!=null&&!PathModel.has(p)&&!PathModel.failed.has(PathModel.key(p))) ks.push(['p'+PathModel.key(p),()=>PathModel.get(p)]);
    for(const [k,load] of ks){
      if(this.loading.has(k)||this.failedModels.has(k)) continue;
      this.loading.add(k);
      all.push(load().then(m=>m,()=>null).then(m=>{
        if(g!==this.gen) return;
        this.loading.delete(k);
        if(!m&&k[0]!=='p') this.failedModels.add(k);/* a page with no lines has no model, and isn't a failure */
        for(const q of App.pages) if(q===p||(p.src!=null&&q.src===p.src&&q.si===p.si)) this.dropCands(q);
        this.modelDone(p);
      }));
    }
    return Promise.all(all);
  },
  /* a page's model arrived (or failed): the pointer's last place is picked again */
  modelDone(p){this.replay();},
  /* The page's cached sources: its crop, the images and text lines of the PDF, and every object's targets */
  build(p){
    const list=[],c=cropOf(p),cs=snapCropSet(c);
    list.push({id:null,...cs});
    const im=ImgModel.peek(p),tx=TextModel.peek(p);
    if(im){const pts=[];for(const g of im.imgs) if(!isHidden(p,g)) pts.push(...g.q);if(pts.length) list.push({id:null,pts,segs:[]});}
    if(tx){const pts=snapTextPts(tx.lines,usedLines(p));if(pts.length) list.push({id:null,pts,segs:[]});}
    if(!im||!tx||(p.src!=null&&!PathModel.has(p))) this.want(p);
    for(const o of p.objs){const s=this.objSrc(o);if(s) list.push(s);}
    return {objs:p.objs,n:p.objs.length,list};
  },
  /* The targets for a point on page p: the cached sources without the measurement ex (by id), plus own: {kind,P,drag} (a corner drag of that
     measurement: its other corners and the sides not touching the corner) or {kind,P,live:true} (one being drawn: its first corner once 3 are placed).
     With q {x,y,r} (a pick) the lines of the PDF's own content within r of the point are added: its points only inside the crop, its sides when
     they touch the crop widened by r. The crop is applied here, not in the model, so a duplicated or later cropped page gets its own. */
  cands(p,ex,own,q){
    let E=this.snapCache.get(p);
    if(!(E&&E.objs===p.objs&&E.n===p.objs.length)){E=this.build(p);this.snapCache.set(p,E);}
    let L=E.list;
    if(ex!=null) L=L.filter(s=>s.id!==ex);
    const o=own&&snapOwn(own.kind,own.P,own.drag,own.live),pm=q&&PathModel.peek(p);
    if(q&&p.src!=null&&!PathModel.has(p)&&!PathModel.failed.has(PathModel.key(p))) this.want(p,true,true);/* the page's lines were evicted: read them again (the arrival drops the cache and replays) */
    if(pm){
      const c=cropOf(p),r=q.r,R=gridNear(pm.grid,q.x,q.y,q.ray?r*Math.SQRT2:r),pts=[],segs=[];
      for(let i=0;i<R.pts.length;i+=2) if(R.pts[i]>=c.x&&R.pts[i]<=c.x+c.w&&R.pts[i+1]>=c.y&&R.pts[i+1]<=c.y+c.h) pts.push(R.pts[i],R.pts[i+1]);
      for(let i=0;i<R.segs.length;i+=4){
        const a=R.segs[i],b=R.segs[i+1],d=R.segs[i+2],e=R.segs[i+3];
        if(Math.max(a,d)<c.x-r||Math.min(a,d)>c.x+c.w+r||Math.max(b,e)<c.y-r||Math.min(b,e)>c.y+c.h+r) continue;
        segs.push(a,b,d,e);
      }
      L=[...L,{id:null,pts,segs}];
    }
    return o?[...L,o]:L;
  },
  /* The ring at a snapped point and, for a side, the side highlighted (one frame later, in place) */
  snapMark(v,hit){
    const S=this.sm||(this.sm={ring:null,seg:null,raf:0,v:null,hit:null,sv:null});
    S.v=v;S.hit=hit;
    if(!S.raf) S.raf=requestAnimationFrame(()=>{S.raf=0;this.snapPaint();});
  },
  snapPaint(){
    const S=this.sm,v=S?.v,hit=S?.hit;
    if(!hit||!v?.alive){this.snapUnmark();return;}
    if(!S.ring){S.ring=h('div',{class:'snap-ring','aria-hidden':'true'});document.body.append(S.ring);}
    const c=nativeToClient(v,hit.x,hit.y);
    S.ring.style.transform=`translate(${c.x}px,${c.y}px)`;S.ring.hidden=false;S.ring.dataset.kind=hit.kind;
    if(hit.kind==='edge'&&hit.seg){
      if(S.sv&&S.sv!==v) this.segHide();
      const L=v.layer('msnap');
      let svg=L.firstChild;
      if(!svg){svg=document.createElementNS(SVGNS,'svg');svg.setAttribute('class','cmsvg');svg.setAttribute('preserveAspectRatio','none');svg.innerHTML='<line class="snap-seg" vector-effect="non-scaling-stroke"/>';L.append(svg);}
      svg.setAttribute('viewBox',`0 0 ${v.p.w} ${v.p.h}`);
      const ln=svg.firstChild;
      ['x1','y1','x2','y2'].forEach((a,i)=>ln.setAttribute(a,hit.seg[i]));
      S.sv=v;
    }else this.segHide();
  },
  segHide(){const S=this.sm;if(S?.sv){S.sv.layers?.msnap?.remove();if(S.sv.layers) delete S.sv.layers.msnap;S.sv=null;}},
  snapUnmark(){
    const S=this.sm;if(!S) return;
    if(S.raf){cancelAnimationFrame(S.raf);S.raf=0;}
    S.hit=null;if(S.ring) S.ring.hidden=true;this.segHide();
  }
});
bus.on('reset',()=>{MeasureT.gen++;MeasureT.pq=[];MeasureT.loading.clear();MeasureT.failedModels.clear();MeasureT.dropCands();MeasureT.snapUnmark();});
bus.on('doc',()=>{MeasureT.failedModels.clear();MeasureT.dropCands();});
for(const ev of ['dirty','geom','restore']) bus.on(ev,()=>MeasureT.dropCands());
/* ----- The pointer's record, the live modifiers and the replay -----
   Every Measure move handler reads Shift, Ctrl and Meta from MeasureT.mods (kept by every pointer and key event), never from its own event, so real
   moves, scrollFollow's synthetic ones and the replays agree. A replay runs the current move callback again with the pointer where it last was:
   when Shift, Ctrl or Meta is pressed or released, the desk scrolls under a still pointer (hover only: scrollFollow covers a drag), the zoom changes
   and a model arrives. It does nothing when the tool changed or a newer pointer event arrived. */
Object.assign(MeasureT,{
  mods:{shift:false,ctrl:false,meta:false},rec:null,seq:0,rp:0,dragCb:null,
  note(e){
    this.mods={shift:!!e.shiftKey,ctrl:!!e.ctrlKey,meta:!!e.metaKey};
    if(e.type!=='keydown'&&e.type!=='keyup'){this.rec={id:e.pointerId,type:e.pointerType,x:e.clientX,y:e.clientY,target:e.target,buttons:e.buttons||0};this.seq++;}
  },
  replay(){
    if(this.rp||!this.rec) return;
    const q=this.seq;
    this.rp=requestAnimationFrame(()=>{this.rp=0;if(q===this.seq) this.replayNow();});
  },
  replayNow(){
    const r=this.rec,M=this.mods;
    if(!r) return;
    const ev={pointerId:r.id,pointerType:r.type,clientX:r.x,clientY:r.y,shiftKey:M.shift,ctrlKey:M.ctrl,metaKey:M.meta,altKey:false,button:0,buttons:r.buttons,target:r.target,type:'pointermove',replay:true,preventDefault(){},stopPropagation(){}};
    if(this.dragCb){if(this.dragCb.id==null||this.dragCb.id===r.id) this.dragCb.move(ev);return;}
    if(Drag.cur||!/^m(dist|perim|area)$/.test(App.tool)||r.type==='touch') return;
    ev.target=document.elementFromPoint(r.x,r.y)||r.target;
    this.move(ev);
  },
  /* the models of the visible pages are asked for ahead of the first pick */
  warm(){
    const vs=[...Viewer.views.values()].filter(v=>v.visible&&v.p).sort((a,b)=>a.prio()-b.prio()),ps=[];
    for(const v of vs) this.want(v.p,false);
    for(const v of vs) if(!ps.includes(v.p)&&!ps.some(q=>q.src===v.p.src&&q.si===v.p.si)) ps.push(v.p);
    for(const p of ps.slice(0,6)) if(p.src!=null&&!PathModel.has(p)&&!this.pq.includes(p)) this.pq.push(p);
    this.pump();
  },
  /* the lines of the nearest pages (the current one first) are read one page at a time, so a zoomed-out view doesn't read them all at once */
  pq:[],pqRun:false,
  async pump(){
    if(this.pqRun) return;
    this.pqRun=true;
    try{while(this.pq.length){const p=this.pq.shift();if(!PathModel.has(p)) await this.want(p);}}finally{this.pqRun=false;}
  },
  /* everything shown for a snap is hidden (a dialog, a blur, a pinch, the pointer leaving the desk) */
  lose(){this.snapUnmark();}
});
for(const t of ['pointermove','pointerdown','pointerup']) window.addEventListener(t,e=>MeasureT.note(e),true);
for(const t of ['keydown','keyup']) window.addEventListener(t,e=>{
  MeasureT.note(e);
  if(e.key==='Shift'||e.key==='Control'||e.key==='Meta') MeasureT.replay();
},true);
window.addEventListener('blur',()=>{MeasureT.mods={shift:false,ctrl:false,meta:false};MeasureT.lose();});
document.addEventListener('visibilitychange',()=>{if(document.hidden){MeasureT.mods={shift:false,ctrl:false,meta:false};MeasureT.lose();}});
bus.on('pinch',()=>MeasureT.lose());
bus.on('zoom',()=>MeasureT.replay());
bus.on('sel',()=>{
  const o=Sel.ids.size===1?Sel.p?.objs.find(x=>Sel.ids.has(x.id)):null;
  if(o?.type==='measure') MeasureT.warm();
});
{
  const open0=Dialog.open;
  Dialog.open=function(){MeasureT.lose();return open0.apply(this,arguments);};
}
Boot.push(()=>{
  $('#desk').addEventListener('scroll',()=>{if(!Drag.cur) MeasureT.replay();},{passive:true});
  $('#desk').addEventListener('pointerleave',()=>{if(!MeasureT.dragCb) MeasureT.lose();});
  $('#desk').addEventListener('pointerdown',e=>{
    const g=e.target.closest?.('.ob-ms .mlab');
    if(!g||e.button!==0||e.pointerType==='touch'||e.isPrimary===false||App.tool!=='select'||Eraser.cur||Drag.cur) return;/* not during an erase or any other drag */
    const el=g.closest('.ob'),v=[...Viewer.views.values()].find(V=>V.pg?.contains(el)),p=v?.p,o=p?.objs.find(x=>x.id===el?.dataset.oid);
    if(!o||o.locked) return;
    e.preventDefault();e.stopPropagation();
    if(!(Sel.page===p.id&&Sel.ids.size===1&&Sel.ids.has(o.id))) Sel.set(p.id,[o.id]);
    MeasureT.labelDrag(e,v,p,o);
  },true);
});
