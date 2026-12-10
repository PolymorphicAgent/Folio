/* ===== v1.3.2: ink as Chrome's PDF viewer saves it =====
   Chrome and Opera write each pen stroke as a filled path (a closed polygon: one moveto, then linetos) in page space, inside
   a marked-content sequence tagged GOOG:INKIsInker. Folio finds those paths in the operator list, lets the Eraser remove them whole
   (App.clean.ink, see below), leaves them out of the page render and drops them from saved files. */

/* ===== Chrome ink (pure, unit-tested) ===== */
const CRINK_TAG='GOOG:INKIsInker';
const crTag=t=>typeof t==='string'?t:(t&&typeof t.name==='string'?t.name:'');/* PDF.js sends a Name through the worker as {name} */
const crR2=v=>Math.round(v*100)/100;
/* Every Chrome ink stroke of a page, in content order: [{k, n, p0, b, P}] in PDF default user space (after the transform
   in force): k = its index among the page's strokes, n = its point count (moveto + linetos), p0 = its first point, b = its
   bounding box [x1,y1,x2,y2] (both rounded to 2 decimals) and P = the flat point list. A stroke is a painted path (fill or
   stroke, not endPath) inside a marked sequence with the tag whose first segment is a moveto and every other one a lineto, a
   closepath allowed at the end, as Chromium's own reader takes it (curves, rectangles and further subpaths are not strokes;
   a path of one point isn't either). Reads both operator lists: PDF.js 3.11's constructPath [ops, args, minMax] followed by
   a separate paint operator, and PDF.js 5's [paintOp, [Float32Array of drawing codes], minMax] with the paint inside. */
function crinkScan(fn,args,OPS){
  const out=[],st=[],mc=[],PAINT=new Set([OPS.fill,OPS.eoFill,OPS.stroke,OPS.closeStroke,OPS.fillStroke,OPS.eoFillStroke,OPS.closeFillStroke,OPS.closeEOFillStroke].filter(v=>v!=null));
  let T=[1,0,0,1,0,0],seg=null,depth=0;/* depth: form XObjects and groups open; only top-level strokes count, as in Chromium's reader and csDropInk */
  const pt=(x,y)=>[T[0]*x+T[2]*y+T[4],T[1]*x+T[3]*y+T[5]];
  /* one path segment: kind m, l or h; anything else spoils the shape */
  const add=(kind,x,y)=>{
    seg||=(seg={P:[],closed:false,bad:false});
    if(seg.bad) return;
    if(kind==='m'){if(seg.P.length||seg.closed){seg.bad=true;return;}seg.P.push(...pt(x,y));}
    else if(kind==='l'){if(!seg.P.length||seg.closed){seg.bad=true;return;}seg.P.push(...pt(x,y));}
    else if(kind==='h'){if(!seg.P.length){seg.bad=true;return;}seg.closed=true;}/* a second close is a no-op: PDF.js 5 adds one for s, b and b* */
    else seg.bad=true;
  };
  const end=op=>{
    const s=seg;seg=null;
    if(!s||s.bad||s.P.length<4||!PAINT.has(op)||depth>0||!mc.some(Boolean)) return;
    const P=s.P,xs=P.filter((v,i)=>!(i%2)),ys=P.filter((v,i)=>i%2);
    out.push({k:out.length,n:P.length/2,p0:[crR2(P[0]),crR2(P[1])],b:[crR2(Math.min(...xs)),crR2(Math.min(...ys)),crR2(Math.max(...xs)),crR2(Math.max(...ys))],P});
  };
  for(let i=0;i<fn.length;i++){
    const f=fn[i],a=args[i]||[];
    if(f===OPS.save) st.push(T);
    else if(f===OPS.beginGroup){st.push(T);depth++;}
    else if(f===OPS.endGroup||f===OPS.paintFormXObjectEnd){if(st.length) T=st.pop();depth=Math.max(0,depth-1);}
    else if(f===OPS.restore){if(st.length) T=st.pop();}
    else if(f===OPS.transform) T=mmul(T,a);
    else if(f===OPS.paintFormXObjectBegin){st.push(T);depth++;if(a[0]&&a[0].length===6) T=mmul(T,a[0]);}
    else if(f===OPS.beginMarkedContent||f===OPS.beginMarkedContentProps) mc.push(crTag(a[0])===CRINK_TAG);
    else if(f===OPS.endMarkedContent) mc.pop();
    else if(f===OPS.constructPath){
      if(Array.isArray(a[0])){/* PDF.js 3.11: the operators, then their numbers; the paint comes as the next operator */
        const ops=a[0],v=a[1]||[];
        for(let o=0,j=0;o<ops.length;o++){
          const c=ops[o];
          if(c===OPS.moveTo){add('m',v[j],v[j+1]);j+=2;}
          else if(c===OPS.lineTo){add('l',v[j],v[j+1]);j+=2;}
          else if(c===OPS.closePath) add('h');
          else{add('x');break;}
        }
      }else{/* PDF.js 5: drawing codes moveTo 0, lineTo 1, curveTo 2, quadraticCurveTo 3, closePath 4 */
        const d=a[1]&&a[1][0];
        seg=null;
        if(d){
          for(let j=0;j<d.length;){
            const c=d[j++];
            if(c===0){add('m',d[j],d[j+1]);j+=2;}
            else if(c===1){add('l',d[j],d[j+1]);j+=2;}
            else if(c===4) add('h');
            else{add('x');break;}
          }
        }
        end(a[0]);
      }
    }
    else if(PAINT.has(f)||f===OPS.endPath) end(f);
  }
  return out;
}
/* The operations of a page's content (csOps) to drop for removed strokes (App.clean.ink entries: k, n, p0, b): the stroke's construction
   operators (m, l, h) and its paint operator; marked-content operators, q, Q, colors and gs stay. Finds the strokes as crinkScan
   does (q, Q and cm followed; the same marked content, shape rule and counting of k) and checks each removed one against its
   stored n, p0 and b (PDF space, 0.05 tolerance). Returns the sorted operation indices, or null when a removed stroke is not
   found or doesn't match (its page is then saved as a picture). */
function csDropInk(ops,gone){
  const want=new Map(gone.map(g=>[g.k,g])),drop=[],st=[],mc=[],near=(a,b)=>Math.abs(a-b)<=0.05;
  const PAINT=new Set(['f','F','f*','S','s','B','B*','b','b*']);
  let T=[1,0,0,1,0,0],seg=null,k=0,hit=0;
  const add=(kind,i,a)=>{
    seg||=(seg={P:[],idx:[],closed:false,bad:false});
    if(seg.bad) return;
    seg.idx.push(i);
    if(kind==='h'){if(!seg.P.length||seg.closed) seg.bad=true;else seg.closed=true;return;}
    if(kind==='x'||a.length<2||typeof a[0]!=='number'||typeof a[1]!=='number'||seg.closed||(kind==='m')!==!seg.P.length){seg.bad=true;return;}
    seg.P.push(T[0]*a[0]+T[2]*a[1]+T[4],T[1]*a[0]+T[3]*a[1]+T[5]);
  };
  for(let i=0;i<ops.length;i++){
    const o=ops[i],c=o.op;
    if(c==='q') st.push(T);
    else if(c==='Q'){if(st.length) T=st.pop();}
    else if(c==='cm'){if(o.args.length===6&&o.args.every(x=>typeof x==='number')) T=mmul(T,o.args);}
    else if(c==='BMC'||c==='BDC') mc.push(crTag(o.args[0])===CRINK_TAG);
    else if(c==='EMC') mc.pop();
    else if(c==='m'||c==='l') add(c,i,o.args);
    else if(c==='h') add('h',i);
    else if(c==='re'||c==='c'||c==='v'||c==='y') add('x',i);
    else if(PAINT.has(c)||c==='n'){
      const s=seg;seg=null;
      if(!s||s.bad||s.P.length<4||c==='n'||!mc.some(Boolean)) continue;
      const P=s.P,xs=P.filter((v,j)=>!(j%2)),ys=P.filter((v,j)=>j%2),g=want.get(k++);
      if(!g) continue;
      const b=[Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)];
      if(g.n!==P.length/2||!near(P[0],g.p0[0])||!near(P[1],g.p0[1])||!b.every((v,j)=>near(v,g.b[j]))) return null;
      drop.push(...s.idx,i);hit++;
    }
  }
  return hit===want.size?drop.sort((x,y)=>x-y):null;
}
/* ===== end of Chrome ink ===== */

/* ===== Chrome ink gate (pure, unit-tested) ===== */
/* The render leaves a removed stroke out by what it paints: a path of the same point count whose first point and box match the
   stroke's (the canvas can't see the content mark). A path is recorded as it is built: r = {P (flat points, user space), closed, bad}. */
const CR_CAP=20000;/* points: a longer path isn't matched */
/* One segment of a path being built (kind m, l or h; anything else, a second subpath, a segment after the close or a huge path spoils it); returns the record */
function crRecAdd(r,kind,x,y){
  r||={P:[],closed:false,bad:false};
  if(r.bad) return r;
  if(kind==='m'){if(r.P.length||r.closed) r.bad=true;else r.P.push(x,y);}
  else if(kind==='l'){if(!r.P.length||r.closed||r.P.length>=2*CR_CAP) r.bad=true;else r.P.push(x,y);}
  else if(kind==='h'){if(!r.P.length) r.bad=true;else r.closed=true;}
  else r.bad=true;
  return r;
}
/* Removed strokes (App.clean.ink entries: n, p0, b in PDF space) as targets in a render's device space (rotation 0, scale s, view box vb) */
function crTargets(list,vb,s){
  const X=x=>(x-vb[0])*s,Y=y=>(vb[3]-y)*s;
  return list.map(e=>{
    const xa=X(e.b[0]),xb=X(e.b[2]),ya=Y(e.b[1]),yb=Y(e.b[3]),b=[Math.min(xa,xb),Math.min(ya,yb),Math.max(xa,xb),Math.max(ya,yb)];
    return {n:e.n,x:X(e.p0[0]),y:Y(e.p0[1]),b,tol:Math.max(0.05*s,0.02)};/* the real error: p0 and b are rounded to 0.01 pt, both sides go through the same transform */
  });
}
/* Whether a path in device space (flat points, the closing ignored) is one of the targets: same count, first point and box within the tolerance */
function crMatch(D,T){
  const n=D.length/2;
  let b=null;
  for(const t of T){
    if(t.n!==n||Math.abs(D[0]-t.x)>t.tol||Math.abs(D[1]-t.y)>t.tol) continue;
    if(!b){b=[Infinity,Infinity,-Infinity,-Infinity];for(let i=0;i<D.length;i+=2){b[0]=Math.min(b[0],D[i]);b[2]=Math.max(b[2],D[i]);b[1]=Math.min(b[1],D[i+1]);b[3]=Math.max(b[3],D[i+1]);}}
    if(Math.abs(b[0]-t.b[0])<=t.tol&&Math.abs(b[1]-t.b[1])<=t.tol&&Math.abs(b[2]-t.b[2])<=t.tol&&Math.abs(b[3]-t.b[3])<=t.tol) return true;
  }
  return false;
}
/* A recorded path painted under the matrix m ({a..f}, the canvas's transform at the paint): does the gate leave it out? */
function crGateSkip(r,m,T){
  if(!r||r.bad||r.P.length<4||!T.length) return false;
  const P=r.P,n=P.length/2;
  if(!T.some(t=>t.n===n)) return false;
  const D=[];
  for(let i=0;i<P.length;i+=2) D.push(m.a*P[i]+m.c*P[i+1]+m.e,m.b*P[i]+m.d*P[i+1]+m.f);
  return crMatch(D,T);
}
/* ===== end of Chrome ink gate ===== */

/* Removed strokes are App.clean.ink = [{src, si, k, n, p0, b}]: the source's id, its page index, the stroke's index among that
   page's Chrome strokes (crinkScan's k), its point count, first point and box (PDF space). Keyed by source page, as deleted file
   comments are (App.clean.gone), so every copy of the page loses the stroke; History snapshots App.clean, so undo brings them back. */
function inkKey(p){
  const g=App.clean?.ink;
  if(!g?.length||p?.src==null) return '';
  const ks=g.filter(x=>x.src===p.src&&x.si===p.si).map(x=>x.k);
  return ks.length?'|ink:'+ks.join(','):'';
}
const CrInk={
  hold:new Map(),/* 'src:si' -> {pdf, v (the strokes, null while loading), pr} */
  ent(p){
    const src=p?.src==null?null:App.sources.get(p.src),e=src&&this.hold.get(p.src+':'+p.si);
    return e&&e.pdf===src.pdf?e:null;/* an entry of a closed source (or another one with the same id) is not used */
  },
  /* The page's strokes if they are loaded, else null */
  peek(p){return this.ent(p)?.v||null;},
  /* Loads (once) the strokes of a page's source page; resolves to the list, [] when it can't be read or the page has no file */
  load(p){
    const src=p?.src==null?null:App.sources.get(p.src);
    if(!src) return Promise.resolve([]);
    const old=this.ent(p);
    if(old) return old.pr;
    const e={pdf:src.pdf,v:null,pr:null};
    e.pr=(async()=>{
      try{
        const page=await src.pdf.getPage(p.si+1),ol=await page.getOperatorList({annotationMode:pdfjsLib.AnnotationMode.DISABLE});
        e.v=crinkScan(ol.fnArray,ol.argsArray,pdfjsLib.OPS);
      }catch(err){console.warn('Folio: reading a page for Chrome ink',err);e.v=[];}
      return e.v;
    })();
    this.hold.set(p.src+':'+p.si,e);
    return e.pr;
  },
  /* Starts loading the pages in view (the Eraser's entry) */
  loadVisible(){for(const v of Viewer.views.values()) if(v.alive&&v.visible) this.load(v.p);},
  /* The removed strokes of this page's source page */
  removed(p){return p?.src==null?[]:(App.clean?.ink||[]).filter(x=>x.src===p.src&&x.si===p.si);},
  /* Takes strokes (entries of crinkScan's list) of p out, without an undo step of their own: the caller pushes History first.
     Returns how many were added. */
  take(p,list){
    const have=new Set(this.removed(p).map(x=>x.k)),add=[];
    for(const s of list) if(!have.has(s.k)){have.add(s.k);add.push({src:p.src,si:p.si,k:s.k,n:s.n,p0:s.p0,b:s.b});}
    if(!add.length) return 0;
    App.clean.ink=[...(App.clean.ink||[]),...add];
    markDirty();FileCm.repaint();
    return add.length;
  }
};
bus.on('reset',()=>CrInk.hold.clear());

/* PDF.js 5 builds each path as a Path2D and keeps it in the operator list across renders, so Path2D records its points from the
   start (a weak map: nothing outlives the path). PDF.js 3.11 builds paths on the context itself, which crGate records per render. */
const CrRec=new WeakMap();
if(typeof Path2D!=='undefined'){
  const PP=Path2D.prototype;
  for(const [name,kind] of [['moveTo','m'],['lineTo','l'],['closePath','h'],['bezierCurveTo','x'],['quadraticCurveTo','x'],['rect','x'],['arc','x'],['arcTo','x'],['ellipse','x'],['roundRect','x'],['addPath','x']]){
    const f=PP[name];
    if(!f) continue;
    PP[name]=function(...a){CrRec.set(this,crRecAdd(CrRec.get(this),kind,a[0],a[1]));return f.apply(this,a);};
  }
}
/* Leaves the page's removed Chrome strokes out of a render on ctx (scale s, rotation 0); null when the page has none. Wraps the
   path calls to record the path being built (PDF.js 3.11), and fill and stroke to skip a paint of a matching path (3.11's recorded
   one, or PDF.js 5's Path2D argument). Counts the skipped paints in st.hits. Install it after the other gates, so a skipped paint
   doesn't count as drawn. */
function crGate(ctx,p,s){
  const T=p?.view?crTargets(CrInk.removed(p),p.view,s):[];
  if(!T.length) return null;
  const st={hits:0};
  let r=null;
  const path=k=>{const f=ctx[k];ctx[k]=function(...a){r=null;return f.apply(this,a);};};
  path('beginPath');
  for(const [k,kind] of [['moveTo','m'],['lineTo','l'],['closePath','h'],['bezierCurveTo','x'],['quadraticCurveTo','x'],['rect','x'],['arc','x'],['arcTo','x'],['ellipse','x'],['roundRect','x']]){
    const f=ctx[k];
    if(f) ctx[k]=function(...a){r=crRecAdd(r,kind,a[0],a[1]);return f.apply(this,a);};
  }
  for(const k of ['fill','stroke']){
    const f=ctx[k];
    ctx[k]=function(...a){
      const rc=a[0]&&typeof a[0]==='object'?CrRec.get(a[0]):r;
      if(rc&&crGateSkip(rc,this.getTransform(),T)){st.hits++;return;}
      return f.apply(this,a);
    };
  }
  return st;
}
