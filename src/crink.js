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
  let T=[1,0,0,1,0,0],seg=null;
  const pt=(x,y)=>[T[0]*x+T[2]*y+T[4],T[1]*x+T[3]*y+T[5]];
  /* one path segment: kind m, l or h; anything else spoils the shape */
  const add=(kind,x,y)=>{
    seg||=(seg={P:[],closed:false,bad:false});
    if(seg.bad) return;
    if(kind==='m'){if(seg.P.length||seg.closed){seg.bad=true;return;}seg.P.push(...pt(x,y));}
    else if(kind==='l'){if(!seg.P.length||seg.closed){seg.bad=true;return;}seg.P.push(...pt(x,y));}
    else if(kind==='h'){if(!seg.P.length||seg.closed){seg.bad=true;return;}seg.closed=true;}
    else seg.bad=true;
  };
  const end=op=>{
    const s=seg;seg=null;
    if(!s||s.bad||s.P.length<4||!PAINT.has(op)||!mc.some(Boolean)) return;
    const P=s.P,xs=P.filter((v,i)=>!(i%2)),ys=P.filter((v,i)=>i%2);
    out.push({k:out.length,n:P.length/2,p0:[crR2(P[0]),crR2(P[1])],b:[crR2(Math.min(...xs)),crR2(Math.min(...ys)),crR2(Math.max(...xs)),crR2(Math.max(...ys))],P});
  };
  for(let i=0;i<fn.length;i++){
    const f=fn[i],a=args[i]||[];
    if(f===OPS.save||f===OPS.beginGroup) st.push(T);
    else if(f===OPS.restore||f===OPS.endGroup||f===OPS.paintFormXObjectEnd){if(st.length) T=st.pop();}
    else if(f===OPS.transform) T=mmul(T,a);
    else if(f===OPS.paintFormXObjectBegin){st.push(T);if(a[0]&&a[0].length===6) T=mmul(T,a[0]);}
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
/* ===== end of Chrome ink ===== */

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
        page.cleanup?.();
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
