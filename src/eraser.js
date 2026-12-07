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
/* An ellipse as a polygon (96 sides: the error stays under 0.04% of a radius) */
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
/* A line from A to B of width sw, plus a disc of radius d0 / d1 at an end that has a head */
function erLineHit(S,R,ax,ay,bx,by,sw,d0,d1){
  if(erSegHit(S,R,ax,ay,bx,by,(sw||0)/2)) return true;
  return (d0>0&&erSegD(S,ax,ay,ax,ay)<=R+d0)||(d1>0&&erSegD(S,bx,by,bx,by)<=R+d1);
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
