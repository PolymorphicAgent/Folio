/* ===== Eraser geometry (pure, unit-tested) ===== */
/* The eraser's reach is a capsule: the disc of radius r swept along S = {x0,y0,x1,y1} (a point when both ends match).
   Every function here works in one flat frame (page points, or an object's own frame after erLocal). */
const ER_EPS=1e-9;
/* Distance from a point to a segment */
function erPtSegD(px,py,ax,ay,bx,by){
  const dx=bx-ax,dy=by-ay,l=dx*dx+dy*dy;
  let t=l>0?((px-ax)*dx+(py-ay)*dy)/l:0;
  t=t<0?0:t>1?1:t;
  return Math.hypot(px-(ax+t*dx),py-(ay+t*dy));
}
/* Distance between two segments (0 when they cross) */
function erSegSegD(ax,ay,bx,by,cx,cy,dx,dy){
  const o=(px,py,qx,qy,rx,ry)=>(qx-px)*(ry-py)-(qy-py)*(rx-px);
  const d1=o(cx,cy,dx,dy,ax,ay),d2=o(cx,cy,dx,dy,bx,by),d3=o(ax,ay,bx,by,cx,cy),d4=o(ax,ay,bx,by,dx,dy);
  if(((d1>0&&d2<0)||(d1<0&&d2>0))&&((d3>0&&d4<0)||(d3<0&&d4>0))) return 0;
  return Math.min(erPtSegD(ax,ay,cx,cy,dx,dy),erPtSegD(bx,by,cx,cy,dx,dy),erPtSegD(cx,cy,ax,ay,bx,by),erPtSegD(dx,dy,ax,ay,bx,by));
}
/* Distance from the eraser's path S to a segment */
const erSegD=(S,ax,ay,bx,by)=>erSegSegD(S.x0,S.y0,S.x1,S.y1,ax,ay,bx,by);
/* The part of the segment A->B (t from 0 to 1) inside the disc of radius r around C, or null */
function erDiscIv(ax,ay,dx,dy,cx,cy,r){
  const fx=ax-cx,fy=ay-cy,a=dx*dx+dy*dy,c=fx*fx+fy*fy-r*r;
  if(a<1e-18) return c<=0?[0,1]:null;
  const b=fx*dx+fy*dy,D=b*b-a*c;
  if(D<0) return null;
  const q=Math.sqrt(D),t0=Math.max(0,(-b-q)/a),t1=Math.min(1,(-b+q)/a);
  return t0>t1?null:[t0,t1];
}
/* Clip iv to lo <= v0+t*dv <= hi */
function erClipLin(iv,lo,hi,v0,dv){
  if(!iv) return null;
  if(Math.abs(dv)<1e-12) return v0>=lo&&v0<=hi?iv:null;
  let a=(lo-v0)/dv,b=(hi-v0)/dv;
  if(a>b) [a,b]=[b,a];
  const t0=Math.max(iv[0],a),t1=Math.min(iv[1],b);
  return t0>t1?null:[t0,t1];
}
/* The part of the segment A->B inside the capsule (exact): the capsule is convex, so it is one interval,
   the union of the parts in the two end discs and in the middle slab. Returns [t0,t1] or null. */
function erSegCap(ax,ay,bx,by,S,r){
  const dx=bx-ax,dy=by-ay,parts=[erDiscIv(ax,ay,dx,dy,S.x0,S.y0,r)];
  const sx=S.x1-S.x0,sy=S.y1-S.y0,L=Math.hypot(sx,sy);
  if(L>ER_EPS){
    parts.push(erDiscIv(ax,ay,dx,dy,S.x1,S.y1,r));
    const ux=sx/L,uy=sy/L,qx=ax-S.x0,qy=ay-S.y0;
    let iv=[0,1];
    iv=erClipLin(iv,0,L,qx*ux+qy*uy,dx*ux+dy*uy);
    iv=erClipLin(iv,-r,r,qy*ux-qx*uy,dy*ux-dx*uy);
    parts.push(iv);
  }
  let t0=Infinity,t1=-Infinity;
  for(const p of parts) if(p){t0=Math.min(t0,p[0]);t1=Math.max(t1,p[1]);}
  return t0<=t1?[t0,t1]:null;
}
/* Pieces of one stroke (a flat list) left after the capsule is cut out, or null when it isn't touched. Not filtered by length. */
function erCut(P,S,r){
  const n=P.length/2,pieces=[];
  if(n===1) return erPtSegD(P[0],P[1],S.x0,S.y0,S.x1,S.y1)<=r?pieces:null;
  let cur=null,touched=false;
  for(let i=0;i<n-1;i++){
    const ax=P[2*i],ay=P[2*i+1],bx=P[2*i+2],by=P[2*i+3],dx=bx-ax,dy=by-ay,iv=erSegCap(ax,ay,bx,by,S,r);
    if(!iv){if(!cur) cur=[ax,ay];cur.push(bx,by);continue;}
    touched=true;
    if(iv[0]>ER_EPS){if(!cur) cur=[ax,ay];cur.push(ax+iv[0]*dx,ay+iv[0]*dy);pieces.push(cur);cur=null;}
    else if(cur){pieces.push(cur);cur=null;}
    if(iv[1]<1-ER_EPS) cur=[ax+iv[1]*dx,ay+iv[1]*dy,bx,by];
  }
  if(cur) pieces.push(cur);
  return touched?pieces:null;
}
const erLen=P=>{let s=0;for(let i=2;i<P.length;i+=2) s+=Math.hypot(P[i]-P[i-2],P[i+1]-P[i-1]);return s;};
/* Cut the capsule out of a drawing's strokes (absolute flat lists). r is the eraser's radius plus half the stroke width.
   mode 'partial' cuts each touched stroke where the eraser passes (pieces under 2 pt go); 'whole' drops each touched stroke.
   Untouched strokes are kept as they are. Returns the strokes left (maybe none), or null when nothing was touched. */
function eraseInk(strokes,S,r,mode){
  const out=[];
  let hit=false;
  for(const P of strokes){
    const pc=erCut(P,S,r);
    if(!pc){out.push(P);continue;}
    hit=true;
    if(mode==='whole') continue;
    for(const q of pc) if(q.length>=4&&erLen(q)>=2) out.push(q);
  }
  return hit?out:null;
}

/* Whole-object tests. Each takes the path S and the radius R in the frame the shape is given in. */
/* S turned into the box's own frame (origin at its top-left corner, unturned): the object's rot is undone about its centre */
function erLocal(S,o){
  const cx=o.x+o.w/2,cy=o.y+o.h/2,r=-(o.rot||0),T=(x,y)=>{const [a,b]=rotVec(x-cx,y-cy,r);return [a+o.w/2,b+o.h/2];};
  const [x0,y0]=T(S.x0,S.y0),[x1,y1]=T(S.x1,S.y1);
  return {x0,y0,x1,y1};
}
/* Inside a polygon (even-odd) */
function erInPoly(x,y,P){
  let c=false;
  const n=P.length/2;
  for(let i=0,j=n-1;i<n;j=i++){
    const xi=P[2*i],yi=P[2*i+1],xj=P[2*j],yj=P[2*j+1];
    if((yi>y)!==(yj>y)&&x<(xj-xi)*(y-yi)/(yj-yi)+xi) c=!c;
  }
  return c;
}
/* The capsule touches a rectangle (x1,y1)-(x2,y2) */
function erRectHit(S,R,x1,y1,x2,y2){
  const inside=(x,y)=>x>=x1&&x<=x2&&y>=y1&&y<=y2;
  if(inside(S.x0,S.y0)||inside(S.x1,S.y1)) return true;
  const E=[[x1,y1,x2,y1],[x2,y1,x2,y2],[x2,y2,x1,y2],[x1,y2,x1,y1]];
  return E.some(e=>erSegD(S,e[0],e[1],e[2],e[3])<=R);
}
/* A box of an object, turned as the object is, anywhere inside it (a note, a stamp, a filled rectangle) */
const erBoxHit=(S,R,o)=>{const L=erLocal(S,o);return erRectHit(L,R,0,0,o.w,o.h);};
/* Within R of a segment of half-width hw */
const erSegHit=(S,R,ax,ay,bx,by,hw)=>erSegD(S,ax,ay,bx,by)<=R+(hw||0);
/* A polyline or polygon: its line (half-width hw), and, when fill is set, its inside */
function erPolyHit(S,R,P,closed,fill,hw){
  const n=P.length/2,lim=R+(hw||0);
  if(!n) return false;
  if(n===1) return erPtSegD(P[0],P[1],S.x0,S.y0,S.x1,S.y1)<=lim;
  for(let i=0;i<n-1;i++) if(erSegD(S,P[2*i],P[2*i+1],P[2*i+2],P[2*i+3])<=lim) return true;
  if(closed&&erSegD(S,P[2*n-2],P[2*n-1],P[0],P[1])<=lim) return true;
  return !!fill&&(erInPoly(S.x0,S.y0,P)||erInPoly(S.x1,S.y1,P));
}
/* Quads, as 8 numbers each in any corner order: the whole quad (convex) */
function erQuadsHit(S,R,Q){
  for(let i=0;i+7<Q.length;i+=8){
    const pts=[];
    for(let k=0;k<4;k++) pts.push([Q[i+2*k],Q[i+2*k+1]]);
    const mx=pts.reduce((a,p)=>a+p[0],0)/4,my=pts.reduce((a,p)=>a+p[1],0)/4;
    pts.sort((a,b)=>Math.atan2(a[1]-my,a[0]-mx)-Math.atan2(b[1]-my,b[0]-mx));
    if(erPolyHit(S,R,pts.flat(),true,true,0)) return true;
  }
  return false;
}
/* The outline of a rectangle drawn with stroke sw (a box w by h in its own frame): only its band, around the centre line */
function erRectOutlineHit(S,R,o){
  const sw=o.sw||0,hx=Math.max(0,(o.w-sw)/2),hy=Math.max(0,(o.h-sw)/2),L=erLocal(S,o),cx=o.w/2,cy=o.h/2;
  return erPolyHit(L,R,[cx-hx,cy-hy,cx+hx,cy-hy,cx+hx,cy+hy,cx-hx,cy+hy],true,false,sw/2);
}
/* An ellipse as a polygon (96 sides: the error stays under 0.06% of a radius) */
function erEllipsePoly(cx,cy,rx,ry){
  const P=[];
  for(let i=0;i<96;i++){const a=i*Math.PI/48;P.push(cx+rx*Math.cos(a),cy+ry*Math.sin(a));}
  return P;
}
/* An ellipse in a box w by h: filled, its inside out to the box (the stroke's outer edge); otherwise only its band around the centre line */
function erEllipseHit(S,R,o,filled){
  const L=erLocal(S,o),sw=o.sw||0;
  if(filled) return erPolyHit(L,R,erEllipsePoly(o.w/2,o.h/2,o.w/2,o.h/2),true,true,0);
  return erPolyHit(L,R,erEllipsePoly(o.w/2,o.h/2,Math.max(0,(o.w-sw)/2),Math.max(0,(o.h-sw)/2)),true,false,sw/2);
}
/* An arrow head as headSvg (comments.js) draws it, at the line's end (x,y) pointing along dir (+1 or -1) in the line's own frame:
   open = its two strokes, closed = the filled triangle (both with half-width sw/2), circle/square/diamond = a disc over the drawn shape */
function erHeadHit(S,R,kind,x,y,dir,sw){
  if(!kind||kind==='none') return false;
  const L=sw*3+4,W=L*0.45,r=sw*1.2+1.5,bx=x-dir*L;
  if(kind==='open'||kind==='closed'){
    if(erPolyHit(S,R,[bx,y-W,x,y,bx,y+W],kind==='closed',kind==='closed',sw/2)) return true;
    /* the default miter join sticks out past the tip by (sw/2)*hypot(L,W)/W */
    const hy=Math.hypot(L,W);
    if(erSegD(S,x,y,x+dir*(sw/2)*hy/W,y)<=R) return true;
    if(kind==='closed'){
      /* and past each base corner, along the corner's outer bisector (base angle atan(L/W)) */
      const m=(sw/2)/Math.sin(Math.atan2(L,W)/2),ox=-dir*L/hy,oy=W/hy+1,on=Math.hypot(ox,oy);
      for(const sg of [1,-1]) if(erSegD(S,bx,y+sg*W,bx+ox/on*m,y+sg*W+sg*oy/on*m)<=R) return true;
    }
    return false;
  }
  const d=kind==='square'?r*Math.SQRT2:kind==='diamond'?r*1.3:r;
  return erSegD(S,x,y,x,y)<=R+d;
}
/* A line from A to B of width sw (A to B runs along +x in the line's frame), plus the heads k0 (at A) and k1 (at B) */
function erLineHit(S,R,ax,ay,bx,by,sw,k0,k1){
  if(erSegHit(S,R,ax,ay,bx,by,(sw||0)/2)) return true;
  return erHeadHit(S,R,k0,ax,ay,-1,sw)||erHeadHit(S,R,k1,bx,by,1,sw);
}
/* ===== end of eraser geometry ===== */

/* ===== File comments' geometry (pure, unit-tested) ===== */
/* A compact geometry for the eraser, from PDF.js's getAnnotations data, in PDF space (numbers to 0.01):
   {k:'ink',L:[flat...],w}, {k:'poly',P,closed,w}, {k:'quads',Q}, or {k:'rect',R:[x1,y1,x2,y2]} (the rect widened by the border width).
   Reads PDF.js 3.11 ({x,y} arrays, quads as 4 points) and flat typed arrays; any missing, malformed or huge data gives the rect. */
const FC_MAX=4000;
/* Flatten arrays, typed arrays and {x,y} points into numbers; null when malformed or longer than max */
function fcNums(v,max){
  const out=[];
  let bad=false;
  const walk=x=>{
    if(bad) return;
    if(typeof x==='number'){if(Number.isFinite(x)) out.push(x);else bad=true;}
    else if(x&&typeof x==='object'&&typeof x.x==='number'&&typeof x.y==='number'){walk(x.x);walk(x.y);}
    else if(x&&typeof x==='object'&&typeof x.length==='number'){for(let i=0;i<x.length&&!bad;i++) walk(x[i]);}
    else bad=true;
    if(out.length>max) bad=true;
  };
  walk(v);
  return bad?null:out;
}
function fcGeom(a){
  const f=v=>Math.round(v*100)/100,bw=a?.borderStyle?.width,w=typeof bw==='number'&&bw>=0?bw:1;
  const rect=()=>{
    const r=fcNums(a?.rect,4);
    if(!r||r.length!==4) return null;
    const x1=Math.min(r[0],r[2])-w,y1=Math.min(r[1],r[3])-w,x2=Math.max(r[0],r[2])+w,y2=Math.max(r[1],r[3])+w;
    return {k:'rect',R:[f(x1),f(y1),f(x2),f(y2)]};
  };
  try{
    const sub=a?.subtype;
    if(sub==='Ink'&&a.inkLists&&typeof a.inkLists.length==='number'){
      const L=[];
      let tot=0;
      for(let i=0;i<a.inkLists.length;i++){
        const P=fcNums(a.inkLists[i],FC_MAX);
        if(!P||P.length%2||!P.length) return rect();
        tot+=P.length;
        if(tot>FC_MAX) return rect();
        L.push(P.map(f));
      }
      if(L.length) return {k:'ink',L,w:f(w)};
    }else if((sub==='Polygon'||sub==='PolyLine')&&a.vertices){
      const P=fcNums(a.vertices,FC_MAX);
      if(P&&P.length>=2&&P.length%2===0) return {k:'poly',P:P.map(f),closed:sub==='Polygon',w:f(w)};
    }else if((sub==='Highlight'||sub==='Underline'||sub==='StrikeOut'||sub==='Squiggly')&&a.quadPoints){
      const Q=fcNums(a.quadPoints,FC_MAX);
      if(Q&&Q.length&&Q.length%8===0) return {k:'quads',Q:Q.map(f)};
    }
  }catch(e){}
  return rect();
}
/* ===== end of file comments' geometry ===== */

/* ===== Size ladders (pure, unit-tested) ===== */
/* [ and ] step a size through a ladder: from a value between two rungs, the next rung that way; at the ends the value stays */
function stepLadder(L,v,dir){
  if(dir>0){for(const r of L) if(r>v+1e-9) return r;return v;}
  for(let i=L.length-1;i>=0;i--) if(L[i]<v-1e-9) return L[i];
  return v;
}
/* ===== end of size ladders ===== */

/* ===== The Eraser (v1.2.2): rubs out Folio's own comments (anything with `ann`) ===== */
/* Each comment type may carry `erase(o, S, R)`: S = {x0,y0,x1,y1} in native page points (a point when both ends match), R the radius;
   true when the eraser touches it and it goes whole. A type without the hook falls back to its turned box, so a future comment type is erasable.
   Drawings (ink) are cut by the Eraser itself (it needs the mode and the working copies). */
{
  const box=(o,S,R)=>erBoxHit(S,R,o);
  Object.assign(ObjTypes.note,{erase:box});
  Object.assign(ObjTypes.stamp,{erase:box});
  Object.assign(ObjTypes.text,{erase:box});
  Object.assign(ObjTypes.shape,{erase(o,S,R){
    const sw=o.stroke?o.sw||1:0;
    if(o.shape==='ellipse') return erEllipseHit(S,R,{...o,sw},!!o.fill);
    return o.fill?erBoxHit(S,R,o):erRectOutlineHit(S,R,{...o,sw});
  }});
  Object.assign(ObjTypes.line,{erase(o,S,R){
    const sw=o.sw||1;
    return erLineHit(erLocal(S,o),R,0,o.h/2,o.w,o.h/2,sw,o.a0,o.a1);
  }});
  Object.assign(ObjTypes.markup,{erase:(o,S,R)=>erQuadsHit(erLocal(S,o),R,(o.q||[]).flat())});
  Object.assign(ObjTypes.measure,{erase(o,S,R,p){
    const P=o.pts||[],L=erLocal(S,o),sw=o.sw||1.5,area=o.kind==='area'&&P.length>=6;
    if(erPolyHit(L,R,P,area,area,sw/2)) return true;
    const t=mText(o.kind,P,App.mscale);
    if(!t||P.length<4) return false;
    const lb=mLabelBox(o.kind,P,o.lab,Measure.w(t,{font:'sans',size:9})+8,14,p?rotOf(p):0);
    return erRectHit(L,R,lb.x,lb.y,lb.x+lb.w,lb.y+lb.h);
  }});
}
/* A file comment's geometry (fcGeom, PDF space) in native page points, once per drag: {id, rect:[x1,y1,x2,y2] (its own rect), test(Sg,R)} */
function fcNative(e,vb){
  const g=e.g,X=x=>x-vb[0],Y=y=>vb[3]-y,pts=P=>{const o=[];for(let i=0;i+1<P.length;i+=2) o.push(X(P[i]),Y(P[i+1]));return o;};
  const r=e.rect,rect=[X(r[0]),Y(r[3]),X(r[2]),Y(r[1])];
  let test;
  if(g?.k==='ink'){const L=g.L.map(pts);test=(S,R)=>L.some(P=>erPolyHit(S,R,P,false,false,g.w/2));}
  else if(g?.k==='poly'){const P=pts(g.P);test=(S,R)=>erPolyHit(S,R,P,g.closed,false,g.w/2);}
  else if(g?.k==='quads'){const Q=pts(g.Q);test=(S,R)=>erQuadsHit(S,R,Q);}
  else{const q=g?.R||r,a=[X(q[0]),Y(q[3]),X(q[2]),Y(q[1])];test=(S,R)=>erRectHit(S,R,Math.min(a[0],a[2]),Math.min(a[1],a[3]),Math.max(a[0],a[2]),Math.max(a[1],a[3]));}
  /* pad: how far its drawn lines or its widened rectangle reach past its own rect (the prefilter in the drag) */
  const pad=Math.max(g?.w||0,g?.k==='rect'&&g.R?Math.max(Math.abs(g.R[0]-r[0]),Math.abs(g.R[2]-r[2]),Math.abs(g.R[1]-r[1]),Math.abs(g.R[3]-r[3])):0,2);
  return {id:e.id,rect:[Math.min(rect[0],rect[2]),Math.min(rect[1],rect[3]),Math.max(rect[0],rect[2]),Math.max(rect[1],rect[3])],pad,test};
}
const ER_PAD=24;/* the prefilter's margin: an arrow head and a measurement's label reach past the box */
const Eraser={
  cur:null,
  style(){return CmStyle.get('eraser');},
  hint(){status(Pen.only()?'Rub over comments to erase them. Use a mouse or pen; a finger scrolls the page.':'Rub over comments to erase them.');},
  /* Start a drag on a page (hit: {v,p,x,y} in native page points). Shared by the tool and the stylus's eraser end. */
  start(e,hit){
    if(!hit||!hit.p||!hit.v||App.pinching||e.isPrimary===false) return;
    if(Pen.touchPan(e)) return;
    if(Drag.cur) return;
    Pen.penDown(e);
    e.preventDefault();
    if(TextEdit.on) TextEdit.done();
    const v=hit.v,p=hit.p,st=this.style(),R=Math.max(1,st.size||10),mode=st.mode==='whole'?'whole':'partial';
    const S={p,v,R,mode,pid:e.pointerId,entry:null,pushed:false,dead:false,released:false,work:new Map(),dirty:new Set(),gone:new Set(),warned:false,raf:0,last:null,
      fc:null,pend:new Map(),path:[],tok:FileCm.tok,cr:null,crPend:new Map(),crList:null};/* fc: the page's file comments (native); pend: id -> outline; path: the segments so far (for a late list); cr, crPend, crList: the page's Chrome ink strokes (native), the touched ones and the scan's list */
    this.cur=S;
    const first=()=>{
      if(S.pushed) return;
      S.pushed=true;CmPop.close();History.push('Erase');S.entry=History.undo.at(-1);markDirty();
    };
    const frame=()=>{
      S.raf=0;
      for(const o of S.dirty) if(p.objs.includes(o)&&S.work.has(o.id)) setInk(o,S.work.get(o.id));
      S.dirty.clear();
      syncObjs(v);
    };
    /* The file's own comments (M6): touched ones get a dashed outline now and go when the drag ends */
    const fcSeg=Sg=>{
      if(!S.fc) return;
      const reach=S.R+4,bx1=Math.min(Sg.x0,Sg.x1)-reach,by1=Math.min(Sg.y0,Sg.y1)-reach,bx2=Math.max(Sg.x0,Sg.x1)+reach,by2=Math.max(Sg.y0,Sg.y1)+reach;
      for(const c of S.fc){
        const r=c.rect;
        if(S.pend.has(c.id)||r[0]-c.pad>bx2||r[1]-c.pad>by2||r[2]+c.pad<bx1||r[3]+c.pad<by1||!c.test(Sg,S.R)) continue;
        S.pend.set(c.id,h('div',{class:'er-fc',style:{left:zpx(r[0]),top:zpx(r[1]),width:zpx(r[2]-r[0]),height:zpx(r[3]-r[1])}}));
        v.layer('guides').append(S.pend.get(c.id));
      }
    };
    const fcTake=()=>{
      /* every live file comment of the page's source page, so a copy of a page erases them too (they go from every copy) */
      const vb=p.view,all=[];
      for(const m of FileCm.byPage().values()) if(Array.isArray(m)) all.push(...m);
      S.fc=all.filter(e=>p.src!=null&&e.src===p.src&&e.si===p.si&&e.g&&e.rect&&vb).map(e=>fcNative(e,vb));
    };
    const fcStart=()=>{
      if(FileCm.state==='done'){fcTake();return;}
      FileCm.load().then(()=>{
        if(S.dead||FileCm.tok!==S.tok||FileCm.state!=='done'||!App.pages.includes(p)) return;
        fcTake();
        if(this.cur===S){for(const s of S.path) fcSeg(s);return;}
        /* released before the list came: nothing changes now, but say so if the rub would have touched a file comment */
        const hit=S.path.some(Sg=>S.fc.some(c=>c.test(Sg,S.R)));
        if(hit&&S.released&&!S.dead&&!this.cur&&this.lateTok!==S.tok){this.lateTok=S.tok;toast('Rub again: the page was still loading.');}
      });
    };
    /* The file's Chrome ink strokes (v1.3.2): each is a filled polygon, touched when the capsule reaches an edge or its centre is inside; whole, in either mode */
    const crSeg=Sg=>{
      if(!S.cr) return;
      const reach=S.R,bx1=Math.min(Sg.x0,Sg.x1)-reach,by1=Math.min(Sg.y0,Sg.y1)-reach,bx2=Math.max(Sg.x0,Sg.x1)+reach,by2=Math.max(Sg.y0,Sg.y1)+reach;
      for(const c of S.cr){
        const r=c.rect;
        if(S.crPend.has(c.s.k)||r[0]>bx2||r[1]>by2||r[2]<bx1||r[3]<by1||!erPolyHit(Sg,S.R,c.P,true,true,0)) continue;
        S.crPend.set(c.s.k,h('div',{class:'er-fc',style:{left:zpx(r[0]),top:zpx(r[1]),width:zpx(r[2]-r[0]),height:zpx(r[3]-r[1])}}));
        v.layer('guides').append(S.crPend.get(c.s.k));
      }
    };
    const crTake=L=>{
      const vb=p.view,gone=new Set(CrInk.removed(p).map(x=>x.k));
      S.crList=L;
      S.cr=vb?L.filter(s=>!gone.has(s.k)).map(s=>{
        const P=[];
        for(let i=0;i+1<s.P.length;i+=2) P.push(s.P[i]-vb[0],vb[3]-s.P[i+1]);
        const xs=P.filter((q,i)=>!(i%2)),ys=P.filter((q,i)=>i%2);
        return {s,P,rect:[Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)]};
      }):[];
    };
    const crStart=()=>{
      const L=CrInk.peek(p);
      if(L){crTake(L);return;}
      CrInk.load(p).then(L2=>{
        if(S.dead||!App.pages.includes(p)||CrInk.peek(p)!==L2) return;
        crTake(L2);
        if(this.cur===S){for(const s of S.path) crSeg(s);return;}
        /* released before the list came: say so if the rub would have touched a stroke */
        const hit=S.path.some(Sg=>S.cr.some(c=>erPolyHit(Sg,S.R,c.P,true,true,0)));
        if(hit&&S.released&&!S.dead&&!this.cur&&this.lateTok!==S.tok){this.lateTok=S.tok;toast('Rub again: the page was still loading.');}
      });
    };
    const seg=(x0,y0,x1,y1)=>{
      const Sg={x0,y0,x1,y1},R=S.R,reach=R+ER_PAD;
      S.path.push(Sg);fcSeg(Sg);crSeg(Sg);
      const bx1=Math.min(x0,x1)-reach,by1=Math.min(y0,y1)-reach,bx2=Math.max(x0,x1)+reach,by2=Math.max(y0,y1)+reach;
      let changed=false;
      const keep=[];
      for(const o of p.objs){
        if(!o.ann||!ObjTypes[o.type]){keep.push(o);continue;}
        const T=ObjTypes[o.type];
        if(o.type!=='measure'){const b=objAABB(o);if(b.x>bx2||b.y>by2||b.x+b.w<bx1||b.y+b.h<by1){keep.push(o);continue;}}
        let res=null,goes=false;
        if(o.type==='ink'){
          if(!erBoxHit(Sg,R+(o.sw||1)/2,o)){keep.push(o);continue;}
          const abs=S.work.get(o.id)||inkAbs(o);
          res=eraseInk(abs,Sg,R+(o.sw||1)/2,mode);
          if(!res){keep.push(o);continue;}
          goes=!res.length;
        }else{
          goes=T.erase?!!T.erase(o,Sg,R,p):erBoxHit(Sg,R,o);
          if(!goes){keep.push(o);continue;}
        }
        if(o.locked){
          if(!S.warned){S.warned=true;flash('This comment is locked');}
          keep.push(o);continue;
        }
        first();changed=true;
        if(goes){S.gone.add(o.id);S.work.delete(o.id);S.dirty.delete(o);continue;}
        S.work.set(o.id,res);S.dirty.add(o);keep.push(o);
      }
      if(changed){
        if(keep.length!==p.objs.length) p.objs=keep;
        if(!S.raf) S.raf=requestAnimationFrame(frame);
      }
    };
    const at=ev=>clientToNative(v,ev.clientX,ev.clientY);
    const stop=()=>{
      cancelAnimationFrame(S.raf);S.raf=0;if(this.cur===S) this.cur=null;Pen.last=null;
      for(const el of S.pend.values()) el.remove();
      for(const el of S.crPend.values()) el.remove();
    };
    /* a throw here would leave Eraser.cur set with no drag to clear it */
    try{fcStart();crStart();seg(hit.x,hit.y,hit.x,hit.y);}catch(err){stop();if(S.pushed) History.revert(S.entry);throw err;}
    S.last={x:hit.x,y:hit.y};
    Drag.track(e,ev=>{
      if(S.dead||!App.pages.includes(p)) return;
      const cs=ev.getCoalescedEvents?.();
      for(const c of cs?.length?cs:[ev]){
        const P=at(c);
        seg(S.last.x,S.last.y,P.x,P.y);S.last=P;
      }
    },()=>{
      if(S.dead||!App.pages.includes(p)){stop();return;}
      /* clear the drag first: a throw in the last frame must not leave Eraser.cur set (frame needs only S.dirty, S.work and v) */
      const pend=S.raf,ids=[...S.pend.keys()],tokOk=FileCm.tok===S.tok,ks=new Set(S.crPend.keys()),crOk=ks.size&&CrInk.peek(p)===S.crList;
      S.released=true;
      stop();
      if(pend) frame();
      if(ids.length&&tokOk){first();FileCm.drop(ids);}
      if(crOk){first();CrInk.take(p,S.crList.filter(s=>ks.has(s.k)));}
      if(S.pushed){objsChanged(p);Sel.prune();}
    },()=>{
      const dead=S.dead;
      stop();
      if(dead||!S.pushed) return;
      /* the first change marked the document dirty, and autosave may have kept the half-erased state: mark it again so the restored one is kept */
      if(History.revert(S.entry)) markDirty();
    });
  }
};
Tools.add({id:'eraser',label:'Eraser',icon:'eraser',key:'e',compact:true,pin:true,last:true,
  enter(){Eraser.hint();if(App.pages.length){FileCm.load();CrInk.loadVisible();}},
  leave(){status('');},
  size(dir){CmStyle.save('eraser',{size:stepLadder(ER_LADDER,CmStyle.get('eraser').size||10,dir)});},/* [ and ] (app.js) */
  down(e,hit){if(e.button!==0) return;Eraser.start(e,hit);}
});
const ER_LADDER=[2,3,4,6,8,10,12,16,20,24,30,40,50,60];/* the radii [ and ] step through, in page points */
/* A stylus's eraser end erases in every tool of the Annotate group, with the Eraser's size and mode, without changing the tool */
Boot.push(()=>{
  $('#desk').addEventListener('pointerdown',e=>{
    /* one drag at a time: while an erase runs, another pointer's press (a palm) reaches no tool */
    if(Eraser.cur&&Drag.cur&&e.pointerId!==Eraser.cur.pid){e.preventDefault();e.stopPropagation();return;}
    if(e.pointerType!=='pen'||!(e.button===5||(e.buttons&32))||!App.pages.length||App.group!=='comment'||App.pinching||Drag.cur||Dialog.stack.length) return;
    /* only a press on a page or on the selection's box or outline over one; a note's popup, the selection bar and other floating UI work as for a pen tip */
    if(!e.target.closest?.('#pages .pw,#selo .so-box,#selo .so-outl')||e.target.closest('input,textarea,[contenteditable]')) return;
    const hit=pageAtPoint(e.clientX,e.clientY);
    if(!hit) return;
    e.preventDefault();e.stopPropagation();
    FileCm.load();
    PenRing.forced='eraser';PenRing.touch=false;PenRing.at(e.clientX,e.clientY);
    /* the ring returns on this pen's up or cancel, and when the window loses focus */
    /* the blur listener is not a capture one, so an element losing focus doesn't clear it (as Pen.penDown's) */
    const pid=e.pointerId,f=ev=>{if(ev.type!=='blur'&&ev.pointerId!==pid) return;PenRing.forced=null;PenRing.refresh();window.removeEventListener('pointerup',f,true);window.removeEventListener('pointercancel',f,true);window.removeEventListener('blur',f);};
    window.addEventListener('pointerup',f,true);window.addEventListener('pointercancel',f,true);window.addEventListener('blur',f);
    Eraser.start(e,hit);
  },true);
});
/* [ and ] during a drag: the reach follows the ring */
bus.on('cmstyle',k=>{if(k==='eraser'&&Eraser.cur) Eraser.cur.R=Math.max(1,Eraser.style().size||10);});
bus.on('prefs',k=>{if(k==='stylusOnly'&&App.tool==='eraser') Eraser.hint();});
/* A document switch mid-drag: the drag ends without undoing (its history entry belongs to the parked document, which keeps the erase made so far) */
bus.on('reset',()=>{if(Eraser.cur){Eraser.cur.dead=true;Drag.abort();}});
Drag.pre.push(()=>{if(Eraser.cur) Eraser.cur.dead=true;});
ToolOpts.add('eraser',{title:'Eraser',style:'eraser',controls:[
  {type:'range',key:'size',label:'Size',min:2,max:60,step:1,unit:' pt',presets:[4,8,16,32]},
  {type:'choice',key:'mode',label:'Erase',options:[['partial','Partial'],['whole','Whole stroke']],note:'A pen drawing already in the file, and ink from Chrome’s PDF pen, is erased whole.'},
  {type:'switch',label:'Erase with a stylus only',text:'Erase with a stylus only',get:()=>Pen.only(),set:v=>Pen.setOnly(v)}]});
