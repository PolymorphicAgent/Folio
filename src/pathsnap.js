/* v1.6.0: the lines of a page's own content (strokes and the edges of fills) as snap targets for Measure.
   PathModel reads a page's PDF.js operator list the way ImgModel and CrInk do, walks its paths into straight segments
   (pathWalk, in slices so a dense page never freezes the page), and keeps them in a grid (segGrid) that gridNear queries. */

/* ===== PDF paths (pure, unit-tested) ===== */
const PW_CAP=300000,PW_OFF=0.25;
/* A path walk's state. opt: cap (the most segments kept), bounds [x0,y0,x1,y1] in PDF space (segments wholly outside are
   dropped), vis(data) (an optional-content group's visibility), every (how many steps between two calls of stop).
   The state is all there is to resume from: i (operator), k (the position in a constructPath: a code of 3.11's operator list
   or a place in PDF.js 5's buffer) and nj (3.11's number index). out and fl are the kept segments (x0,y0,x1,y1 in PDF space, and
   a flag: 1 when the start is a vertex of the path, 2 when the end is; the inside of a flattened curve has neither). */
function pathNew(opt={}){
  return {i:0,k:0,nj:0,S:xfNew(),mc:[],hid:0,has:false,cx:0,cy:0,sub:null,subs:[],pa:[],pf:[],out:[],fl:[],cap:opt.cap||PW_CAP,trunc:false,
    bounds:opt.bounds||null,vis:opt.vis||null,every:opt.every||256,steps:0,done:false};
}
/* a segment of the pending path (the end of the walk when the cap is reached: the pending part is kept as it is) */
function pwSeg(st,x0,y0,x1,y1,f){
  if(st.done) return;
  if(Math.abs(x1-x0)<1e-6&&Math.abs(y1-y0)<1e-6) return;
  const b=st.bounds;
  if(b&&((x0<b[0]&&x1<b[0])||(x0>b[2]&&x1>b[2])||(y0<b[1]&&y1<b[1])||(y0>b[3]&&y1>b[3]))) return;
  if(st.out.length/4+st.pf.length>=st.cap){st.trunc=true;st.done=true;pwDump(st);return;}
  st.pa.push(x0,y0,x1,y1);st.pf.push(f);
}
function pwDump(st){
  const a=st.pa,f=st.pf;
  for(let i=0;i<f.length;i++){st.out.push(a[4*i],a[4*i+1],a[4*i+2],a[4*i+3]);st.fl.push(f[i]);}
  st.pa=[];st.pf=[];
}
function pwMove(st,x,y){st.cx=x;st.cy=y;st.has=true;st.sub={sx:x,sy:y,ex:x,ey:y,n:0,cv:false,closed:false};st.subs.push(st.sub);}
/* a subpath to add to: the open one, or a new one at the current point (after a close); false with no current point */
function pwOpen(st){
  if(!st.has) return false;
  if(!st.sub||st.sub.closed) pwMove(st,st.cx,st.cy);
  return true;
}
function pwLine(st,x,y){
  if(!pwOpen(st)){pwMove(st,x,y);return;}
  const s=st.sub;
  pwSeg(st,st.cx,st.cy,x,y,3);
  s.n++;s.ex=st.cx=x;s.ey=st.cy=y;
}
/* a cubic curve from the current point, flattened into 2 to 16 straight pieces (only its two ends are vertices) */
function pwCurve(st,x1,y1,x2,y2,x3,y3){
  if(!pwOpen(st)) pwMove(st,x1,y1);
  const s=st.sub,x0=st.cx,y0=st.cy,len=Math.hypot(x1-x0,y1-y0)+Math.hypot(x2-x1,y2-y1)+Math.hypot(x3-x2,y3-y2),
    N=Math.max(2,Math.min(16,Math.ceil(Math.sqrt(len/PW_OFF))));
  let px=x0,py=y0;
  for(let k=1;k<=N;k++){
    const t=k/N,u=1-t,a=u*u*u,b=3*u*u*t,c=3*u*t*t,d=t*t*t,x=k===N?x3:a*x0+b*x1+c*x2+d*x3,y=k===N?y3:a*y0+b*y1+c*y2+d*y3;
    pwSeg(st,px,py,x,y,(k===1?1:0)|(k===N?2:0));
    px=x;py=y;
  }
  s.n++;s.cv=true;s.ex=st.cx=x3;s.ey=st.cy=y3;
}
function pwClose(st){
  const s=st.sub;
  if(!s||s.closed||!st.has) return;
  if(s.n>1||s.cv) pwSeg(st,st.cx,st.cy,s.sx,s.sy,3);
  s.closed=true;st.cx=s.sx;st.cy=s.sy;
}
function pwClear(st){st.pa=[];st.pf=[];st.subs=[];st.sub=null;st.has=false;}
/* A paint ends the path: its edges are kept when it shows (a fill at alpha 0 or a stroke at alpha 0 doesn't, a fill and stroke only
   when both don't) and no hidden optional-content group is open. A fill closes every subpath, a closing paint the last one. */
function pwPaint(st,stroke,fill,close){
  const S=st.S,show=st.hid===0&&(stroke&&fill?(S.ca>0||S.CA>0):stroke?S.CA>0:S.ca>0);
  if(show&&!st.done){
    const n=st.subs.length;
    st.subs.forEach((s,j)=>{
      if(s.closed||(s.n<2&&!s.cv)||(!fill&&!(close&&j===n-1))) return;
      if(Math.abs(s.ex-s.sx)>1e-6||Math.abs(s.ey-s.sy)>1e-6) pwSeg(st,s.ex,s.ey,s.sx,s.sy,3);
    });
    pwDump(st);
  }
  pwClear(st);
}
/* The paint operators: true when f was one (endPath only ends the path) */
function pwPaintOp(st,f,OPS){
  if(f===OPS.stroke) pwPaint(st,1,0,0);
  else if(f===OPS.closeStroke) pwPaint(st,1,0,1);
  else if(f===OPS.fill||f===OPS.eoFill) pwPaint(st,0,1,0);
  else if(f===OPS.fillStroke||f===OPS.eoFillStroke) pwPaint(st,1,1,0);
  else if(f===OPS.closeFillStroke||f===OPS.closeEOFillStroke) pwPaint(st,1,1,1);
  else if(f===OPS.endPath) pwClear(st);
  else return false;
  return true;
}
/* Everything but constructPath: the graphics state (xfStep), paints, marked content. A clip leaves the pending path alone. */
function pwOp(st,f,a,OPS){
  if(xfStep(st.S,f,a,OPS)||pwPaintOp(st,f,OPS)) return;
  if(f===OPS.beginMarkedContent) st.mc.push(false);
  else if(f===OPS.beginMarkedContentProps){
    const oc=a[0]==='OC'||a[0]?.name==='OC',hide=!!(oc&&st.vis&&st.vis(a[1])===false);
    st.mc.push(hide);if(hide) st.hid++;
  }else if(f===OPS.endMarkedContent){if(st.mc.pop()) st.hid--;}
}
/* A constructPath: 3.11's [ops, numbers, minMax] (paint operators come as operators of their own; a rectangle is one code, and
   v and y are curves with the first control point the current point and the second the end) or PDF.js 5's [paint operator,
   [Float32Array of codes], minMax] (0 moveTo, 1 lineTo, 2 curveTo, 3 quadraticCurveTo, 4 closePath; each code followed by its
   numbers; a rectangle is m l l l h). Points go through the transform in force now. Returns false when stop() paused it. */
function pwConstruct(st,a,OPS,stop){
  const T=st.S.T,X=(x,y)=>T[0]*x+T[2]*y+T[4],Y=(x,y)=>T[1]*x+T[3]*y+T[5],tick=()=>{if(++st.steps>=st.every){st.steps=0;return !!(stop&&stop());}return false;};
  if(typeof a[0]==='number'){
    const B=a[1]&&a[1][0];
    if(B){
      const n=B.length;
      let k=st.k;
      while(k<n&&!st.done){
        const c=B[k];
        if(c===0){pwMove(st,X(B[k+1],B[k+2]),Y(B[k+1],B[k+2]));k+=3;}
        else if(c===1){pwLine(st,X(B[k+1],B[k+2]),Y(B[k+1],B[k+2]));k+=3;}
        else if(c===2){pwCurve(st,X(B[k+1],B[k+2]),Y(B[k+1],B[k+2]),X(B[k+3],B[k+4]),Y(B[k+3],B[k+4]),X(B[k+5],B[k+6]),Y(B[k+5],B[k+6]));k+=7;}
        else if(c===3){
          const qx=X(B[k+1],B[k+2]),qy=Y(B[k+1],B[k+2]),ex=X(B[k+3],B[k+4]),ey=Y(B[k+3],B[k+4]),x0=st.has?st.cx:qx,y0=st.has?st.cy:qy;
          pwCurve(st,x0+2*(qx-x0)/3,y0+2*(qy-y0)/3,ex+2*(qx-ex)/3,ey+2*(qy-ey)/3,ex,ey);k+=5;
        }else if(c===4){pwClose(st);k+=1;}
        else break;/* a code it doesn't know: the numbers after it can't be told from codes */
        st.k=k;
        if(tick()) return false;
      }
    }
    if(!st.done) pwPaintOp(st,a[0],OPS);
    return true;
  }
  const ops=a[0]||[],nums=a[1]||[];
  let k=st.k,j=st.nj;
  while(k<ops.length&&!st.done){
    const o=ops[k];
    if(o===OPS.moveTo){pwMove(st,X(nums[j],nums[j+1]),Y(nums[j],nums[j+1]));j+=2;}
    else if(o===OPS.lineTo){pwLine(st,X(nums[j],nums[j+1]),Y(nums[j],nums[j+1]));j+=2;}
    else if(o===OPS.curveTo){pwCurve(st,X(nums[j],nums[j+1]),Y(nums[j],nums[j+1]),X(nums[j+2],nums[j+3]),Y(nums[j+2],nums[j+3]),X(nums[j+4],nums[j+5]),Y(nums[j+4],nums[j+5]));j+=6;}
    else if(o===OPS.curveTo2){
      const ex=X(nums[j+2],nums[j+3]),ey=Y(nums[j+2],nums[j+3]);
      pwCurve(st,st.has?st.cx:ex,st.has?st.cy:ey,X(nums[j],nums[j+1]),Y(nums[j],nums[j+1]),ex,ey);j+=4;
    }else if(o===OPS.curveTo3){
      const ex=X(nums[j+2],nums[j+3]),ey=Y(nums[j+2],nums[j+3]);
      pwCurve(st,X(nums[j],nums[j+1]),Y(nums[j],nums[j+1]),ex,ey,ex,ey);j+=4;
    }else if(o===OPS.closePath) pwClose(st);
    else if(o===OPS.rectangle){
      const x=nums[j],y=nums[j+1],w=nums[j+2],h=nums[j+3];
      pwMove(st,X(x,y),Y(x,y));pwLine(st,X(x+w,y),Y(x+w,y));pwLine(st,X(x+w,y+h),Y(x+w,y+h));pwLine(st,X(x,y+h),Y(x,y+h));pwClose(st);j+=4;
    }
    k++;st.k=k;st.nj=j;
    if(tick()) return false;
  }
  return true;
}
/* Walks an operator list from where st is, until it ends (true) or stop() says to pause (false; call again to go on from
   there). stop is asked every st.every steps. When the cap is reached the walk ends with st.trunc set. */
function pathWalk(fn,args,OPS,st,stop){
  const N=fn.length;
  while(st.i<N&&!st.done){
    const f=fn[st.i],a=args[st.i]||[];
    if(f===OPS.constructPath){
      if(!pwConstruct(st,a,OPS,stop)) return false;
      st.i++;st.k=0;st.nj=0;
    }else{
      pwOp(st,f,a,OPS);st.i++;
      if(++st.steps>=st.every){st.steps=0;if(stop&&stop()&&st.i<N) return false;}
    }
  }
  st.done=true;
  return true;
}

/* The segments in a grid of cells (CSR: start[c] to start[c+1] index idx, the segments touching cell c), about 4 a cell, at most
   about 65k cells of 8 pt or more. F is a Float32Array of x0,y0,x1,y1 and fl a Uint8Array of the flags of pathWalk. Built in
   steps: segGridNew, then segGridRun(g,stop) until it says true (segGrid does both at once). */
function segGridNew(F,fl,nb){
  return {F,fl,nb:nb||null,n:fl.length,x0:0,y0:0,s:8,gx:1,gy:1,start:null,idx:null,phase:0,pos:0,mark:null,q:0,bb:[Infinity,Infinity,-Infinity,-Infinity]};
}
const SG_EPS=1e-3;
/* a segment with an end that is not a number is left out of the grid (it can never be found) */
function sgOk(F,i){return Number.isFinite(F[4*i]+F[4*i+1]+F[4*i+2]+F[4*i+3]);}
/* the cells segment i touches, one call of fn(cell) each: per column of cells, the rows its part there spans */
function sgEach(g,i,fn){
  const F=g.F,s=g.s;
  if(!sgOk(F,i)) return;
  let ax=F[4*i]-g.x0,ay=F[4*i+1]-g.y0,bx=F[4*i+2]-g.x0,by=F[4*i+3]-g.y0;
  if(ax>bx){let t=ax;ax=bx;bx=t;t=ay;ay=by;by=t;}
  const c0=Math.max(0,Math.floor((ax-SG_EPS)/s)),c1=Math.min(g.gx-1,Math.floor((bx+SG_EPS)/s)),dx=bx-ax;
  for(let c=c0;c<=c1;c++){
    let ya=ay,yb=by;
    if(dx>1e-9){const xa=Math.max(ax,c*s),xb=Math.min(bx,(c+1)*s);ya=ay+(by-ay)*(xa-ax)/dx;yb=ay+(by-ay)*(xb-ax)/dx;}
    const r0=Math.max(0,Math.floor((Math.min(ya,yb)-SG_EPS)/s)),r1=Math.min(g.gy-1,Math.floor((Math.max(ya,yb)+SG_EPS)/s));
    for(let r=r0;r<=r1;r++) fn(r*g.gx+c);
  }
}
function segGridRun(g,stop){
  const F=g.F,n=g.n;
  let cnt=0;
  const tick=()=>(++cnt%4096===0)&&stop&&stop();
  if(g.phase===0){/* the bounds, then the cell size */
    const b=g.bb;
    while(g.pos<n){
      const i=g.pos++;
      if(!sgOk(F,i)) continue;
      for(let e=0;e<4;e+=2){let x=F[4*i+e],y=F[4*i+e+1];if(g.nb){x=Math.max(g.nb[0],Math.min(g.nb[2],x));y=Math.max(g.nb[1],Math.min(g.nb[3],y));}if(x<b[0]) b[0]=x;if(x>b[2]) b[2]=x;if(y<b[1]) b[1]=y;if(y>b[3]) b[3]=y;}
      if(tick()) return false;
    }
    if(!(b[0]<=b[2])){g.phase=4;g.n=0;return true;}
    const w=Math.max(b[2]-b[0],1e-3),h=Math.max(b[3]-b[1],1e-3);
    let s=Math.max(8,Math.sqrt(w*h/Math.max(1,Math.min(65536,n/4))));
    while(Math.ceil(w/s)*Math.ceil(h/s)>65536) s*=1.25;
    g.x0=b[0];g.y0=b[1];g.s=s;g.gx=Math.max(1,Math.ceil(w/s));g.gy=Math.max(1,Math.ceil(h/s));
    g.start=new Int32Array(g.gx*g.gy+1);g.phase=1;g.pos=0;
  }
  if(g.phase===1){/* counts */
    const S=g.start,inc=c=>{S[c+1]++;};
    while(g.pos<n){sgEach(g,g.pos++,inc);if(tick()) return false;}
    for(let c=0;c<g.gx*g.gy;c++) S[c+1]+=S[c];
    g.idx=new Int32Array(S[g.gx*g.gy]);g.fillAt=S.slice(0,g.gx*g.gy);g.phase=2;g.pos=0;
  }
  if(g.phase===2){/* the entries */
    const A=g.fillAt,I=g.idx;
    let cur=0;
    const put=c=>{I[A[c]++]=cur;};
    while(g.pos<n){cur=g.pos++;sgEach(g,cur,put);if(tick()) return false;}
    g.fillAt=null;g.mark=new Int32Array(n);g.phase=4;
  }
  return true;
}
function segGrid(F,fl,nb){const g=segGridNew(F,fl,nb);segGridRun(g);return g;}
/* What is near (x,y) within r: {pts:[x,y,…] the vertices, segs:[x0,y0,x1,y1,…] the segments} (a snap source of Measure's picker).
   A segment is in when its nearest point to (x,y) is within r, which also covers every crossing of the Shift ray near the point. */
function gridNear(g,x,y,r){
  const R={pts:[],segs:[]};
  if(!g||!g.n||g.phase<4||!g.start) return R;
  const ox=x-g.x0,oy=y-g.y0,s=g.s;
  if(ox<-r||oy<-r||ox>g.gx*s+r||oy>g.gy*s+r) return R;
  const c0=Math.max(0,Math.floor((ox-r)/s)),c1=Math.min(g.gx-1,Math.floor((ox+r)/s)),r0=Math.max(0,Math.floor((oy-r)/s)),r1=Math.min(g.gy-1,Math.floor((oy+r)/s)),
    F=g.F,fl=g.fl,M=g.mark,q=++g.q,seen=new Set();
  const pt=(px,py)=>{const k=px+','+py;if(seen.has(k)||Math.hypot(px-x,py-y)>r) return;seen.add(k);R.pts.push(px,py);};
  for(let rr=r0;rr<=r1;rr++) for(let c=c0;c<=c1;c++){
    const cell=rr*g.gx+c;
    for(let e=g.start[cell];e<g.start[cell+1];e++){
      const i=g.idx[e];
      if(M[i]===q) continue;
      M[i]=q;
      const ax=F[4*i],ay=F[4*i+1],bx=F[4*i+2],by=F[4*i+3],ex=bx-ax,ey=by-ay,L=ex*ex+ey*ey,
        t=L<1e-12?0:Math.max(0,Math.min(1,((x-ax)*ex+(y-ay)*ey)/L));
      if(Math.hypot(ax+ex*t-x,ay+ey*t-y)>r) continue;
      R.segs.push(ax,ay,bx,by);
      if(fl[i]&1) pt(ax,ay);
      if(fl[i]&2) pt(bx,by);
    }
  }
  return R;
}
/* ===== end of PDF paths ===== */

/* ===== The lines of each source page (PDF.js operator list, annotations left out) =====
   PathModel.peek(p) is the page's model {F, fl, n, grid, trunc} in page units once it has loaded, else null (while loading, after
   a failure, and for a page with no lines); get(p) loads it; want(p) starts a load once. A walk and a grid build run in slices
   of about 8 ms, so PathModel.stats.maxSlice stays small however dense the page is. Each entry remembers the source's pdf and a
   generation (bumped on 'reset'), so a build that outlives its document writes nothing. At most 12 pages are kept. */
const PathModel={
  map:new Map(),gen:0,failed:new Set(),cfg:new WeakMap(),max:12,slice:8,margin:36,
  stats:{maxSlice:0,last:null},
  key:p=>p.src+':'+p.si,
  ent(p){
    if(p?.src==null) return null;
    const k=this.key(p),e=this.map.get(k),src=App.sources.get(p.src);
    if(!e) return null;
    if(!src||e.pdf!==src.pdf||e.gen!==this.gen){this.map.delete(k);return null;}
    return e;
  },
  /* the page's model if it is loaded and has lines (it counts as used again) */
  peek(p){
    const e=this.ent(p);
    if(!e||!e.v||!e.v.n) return null;
    this.map.delete(e.k);this.map.set(e.k,e);
    return e.v;
  },
  /* whether a load has started or finished for the page (a blank page has an entry and no model to peek) */
  has(p){return !!this.ent(p);},
  get(p){
    if(p?.src==null||!App.sources.get(p.src)) return Promise.resolve(null);
    const e=this.ent(p)||this.start(p);
    if(e.v) this.map.delete(e.k),this.map.set(e.k,e);
    return e.pr;
  },
  want(p){
    if(p?.src==null||this.failed.has(this.key(p))||this.ent(p)) return;
    this.get(p);
  },
  alive(e){return this.map.get(e.k)===e&&e.gen===this.gen&&App.sources.get(e.src)?.pdf===e.pdf;},
  /* runs fn in slices until it says it is done, giving the page the floor between them */
  async slices(e,fn){
    for(;;){
      const t0=performance.now(),stop=()=>performance.now()-t0>this.slice,done=fn(stop),dt=performance.now()-t0;
      if(dt>this.stats.maxSlice) this.stats.maxSlice=dt;
      if(done) return true;
      await sleep(0);
      if(!this.alive(e)) return false;
    }
  },
  start(p){
    const src=App.sources.get(p.src),k=this.key(p),e={k,src:p.src,pdf:src.pdf,gen:this.gen,v:null,pr:null};
    this.map.set(k,e);
    while(this.map.size>this.max) this.map.delete(this.map.keys().next().value);
    e.pr=(async()=>{
      const t0=performance.now();
      try{
        const page=await src.pdf.getPage(p.si+1),ol=await page.getOperatorList({annotationMode:pdfjsLib.AnnotationMode.DISABLE});
        if(!this.alive(e)) return null;
        if(!this.cfg.has(src.pdf)) this.cfg.set(src.pdf,Promise.resolve(src.pdf.getOptionalContentConfig?.()).catch(()=>null));
        const oc=await this.cfg.get(src.pdf);
        if(!this.alive(e)) return null;
        const vb=p.view,m=this.margin,st=pathNew({bounds:[vb[0]-m,vb[1]-m,vb[2]+m,vb[3]+m],vis:oc?d=>{try{return oc.isVisible(d)!==false;}catch(x){return true;}}:null});
        if(!await this.slices(e,stop=>pathWalk(ol.fnArray,ol.argsArray,pdfjsLib.OPS,st,stop))) return null;
        const n=st.fl.length,F=new Float32Array(n*4),fl=Uint8Array.from(st.fl);
        for(let i=0;i<n;i++){F[4*i]=st.out[4*i]-vb[0];F[4*i+1]=vb[3]-st.out[4*i+1];F[4*i+2]=st.out[4*i+2]-vb[0];F[4*i+3]=vb[3]-st.out[4*i+3];}
        const g=segGridNew(F,fl,[-m,-m,vb[2]-vb[0]+m,vb[3]-vb[1]+m]);
        if(!await this.slices(e,stop=>segGridRun(g,stop))) return null;
        if(st.trunc) console.warn('Folio: a page with more lines than snapping reads ('+n+' kept)');
        this.stats.last={n,ms:performance.now()-t0,trunc:st.trunc};
        e.v={F,fl,n,grid:g,trunc:st.trunc};
        return e.v;
      }catch(err){
        console.warn('Folio: reading a page’s lines',err);
        this.failed.add(k);
        return null;
      }
    })();
    return e;
  }
};
bus.on('reset',()=>{PathModel.gen++;PathModel.map.clear();PathModel.failed.clear();});
