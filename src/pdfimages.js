
/* ===== Stage 2b part 3: images already in the PDF =====
   A PDF image becomes a regular image object: its pixels become an asset, the object takes its exact place,
   and the page records the original's corners in p.hid so rendering leaves it out (see paintPage in viewer.js).
   The object keeps `from` = {p (page id), q (corners), id (PDF.js object id), asset (the extracted pixels), patch?}. */
Object.assign(ICONS,{
  editImage:'<rect x="3.5" y="4.5" width="13" height="11" rx="1.5"/><circle cx="7.5" cy="8.5" r="1.3"/><path d="M16.5 13 13 9.5l-6.5 6"/><path d="M13.5 20.5l.6-2.5 5.3-5.3a1.25 1.25 0 0 1 1.8 1.8l-5.3 5.3z"/>'
});

/* ===== Image placements (pure; unit-tested) ===== */
const mmul=(A,B)=>[A[0]*B[0]+A[2]*B[1],A[1]*B[0]+A[3]*B[1],A[0]*B[2]+A[2]*B[3],A[1]*B[2]+A[3]*B[3],A[0]*B[4]+A[2]*B[5]+A[4],A[1]*B[4]+A[3]*B[5]+A[5]];
/* The graphics state an operator list is read with: the transform, the fill and stroke alpha and the blend mode, and the
   stack save, beginGroup and a form's start push. xfNew makes one; xfStep applies one operator to it and says whether
   it was one of these (imagePlacements and the path walker both read lists through it). A form's matrix is tested by
   its length, because PDF.js 5 hands it over as a Float32Array. */
const xfNew=()=>({T:[1,0,0,1,0,0],ca:1,CA:1,BM:'',st:[]});
function xfStep(S,f,a,OPS){
  if(f===OPS.save||f===OPS.beginGroup) S.st.push([S.T,S.ca,S.CA,S.BM]);
  else if(f===OPS.restore||f===OPS.endGroup||f===OPS.paintFormXObjectEnd){if(S.st.length) [S.T,S.ca,S.CA,S.BM]=S.st.pop();}
  else if(f===OPS.transform) S.T=mmul(S.T,a);
  else if(OPS.setGState!=null&&f===OPS.setGState){for(const [k,v] of a[0]||[]){if(k==='ca') S.ca=+v;else if(k==='CA') S.CA=+v;else if(k==='BM') S.BM=String(v||'');}}
  else if(f===OPS.paintFormXObjectBegin){S.st.push([S.T,S.ca,S.CA,S.BM]);if(a[0]&&a[0].length===6) S.T=mmul(S.T,a[0]);}
  else return false;
  return true;
}
/* Every image a page paints, in drawing order, with the corners of the image (top-left, top-right, bottom-left,
   bottom-right) in PDF coordinates. Follows the transform through save/restore, form XObjects and groups. */
function imagePlacements(fn,args,OPS){
  const out=[],S=xfNew();
  const add=(kind,id,M,data,pw,ph)=>{
    const P=(x,y)=>[M[0]*x+M[2]*y+M[4],M[1]*x+M[3]*y+M[5]];
    out.push({kind,id,data:data||null,pw:pw||0,ph:ph||0,alpha:S.ca,blend:S.BM,q:[...P(0,1),...P(1,1),...P(0,0),...P(1,0)]});
  };
  for(let i=0;i<fn.length;i++){
    const f=fn[i],a=args[i]||[],T=S.T;
    if(xfStep(S,f,a,OPS)) continue;
    if(f===OPS.paintImageXObject) add('x',a[0],T,null,a[1],a[2]);
    else if(f===OPS.paintInlineImageXObject) add('inline',null,T,a[0],a[0]?.width,a[0]?.height);
    else if(f===OPS.paintImageXObjectRepeat) for(let j=0;j+1<(a[3]||[]).length;j+=2) add('x',a[0],mmul(T,[a[1],0,0,a[2],a[3][j],a[3][j+1]]),null);
  }
  return out;
}
/* PDF coordinates to page units (top-left origin) */
const natQ=(q,vb)=>q.map((v,i)=>i%2?vb[3]-v:v-vb[0]);
/* The box an image object needs to sit exactly on these corners: size, rotation, mirroring, and how slanted it is */
function placeOf(q){
  const ex=[q[2]-q[0],q[3]-q[1]],ey=[q[4]-q[0],q[5]-q[1]],W=Math.hypot(ex[0],ex[1]),H=Math.hypot(ey[0],ey[1]),cx=(q[0]+q[6])/2,cy=(q[1]+q[7])/2;
  return {x:cx-W/2,y:cy-H/2,w:W,h:H,rot:normDeg(Math.atan2(ex[1],ex[0])/D2R),flipV:ex[0]*ey[1]-ex[1]*ey[0]<0,skew:Math.abs(ex[0]*ey[0]+ex[1]*ey[1])/(W*H||1)};
}
function inQuad(q,P){
  const ex=[q[2]-q[0],q[3]-q[1]],ey=[q[4]-q[0],q[5]-q[1]],d=ex[0]*ey[1]-ex[1]*ey[0];
  if(Math.abs(d)<1e-9) return false;
  const px=P.x-q[0],py=P.y-q[1],s=(px*ey[1]-py*ey[0])/d,t=(ex[0]*py-ex[1]*px)/d;
  return s>=0&&s<=1&&t>=0&&t<=1;
}
const sameQuad=(a,b)=>a.length===b.length&&a.every((v,i)=>Math.abs(v-b[i])<0.5);
/* Whether an image taken from the PDF has left its original's place: moved, resized or turned. A crop or a flip in place
   doesn't count (the whole image, uncropped, is compared). A moved image comes to the front, on screen and in saved
   files; one in place keeps its place among the page's content, so text printed on it stays on top. */
function movedOut(o){
  if(!o?.from?.q) return false;
  const R=placeOf(o.from.q),c=o.crop,fw=c?o.w/(c.w||1):o.w,fh=c?o.h/(c.h||1):o.h;
  let dx=c?(0.5-(c.x+c.w/2))*fw:0,dy=c?(0.5-(c.y+c.h/2))*fh:0;
  if(o.flipH) dx=-dx;
  if(o.flipV) dy=-dy;
  const a=(o.rot||0)*D2R,cx=o.x+o.w/2+dx*Math.cos(a)-dy*Math.sin(a),cy=o.y+o.h/2+dx*Math.sin(a)+dy*Math.cos(a),dr=Math.abs(normDeg((o.rot||0)-R.rot));
  return Math.hypot(cx-(R.x+R.w/2),cy-(R.y+R.h/2))>0.75||Math.abs(fw-R.w)>0.75||Math.abs(fh-R.h)>0.75||Math.min(dr,360-dr)>0.1;
}
/* ===== end of image placements ===== */

/* ===== Stacking zones (pure, unit-tested) ===== */
/* Objects that can go behind the page's content: added images, shapes (not whiteout), text and marks (multiplied under
   its ink), images taken from the PDF (back in their own place among it), and annotate items already made page content
   (o.flat: lines, pen drawings and stamps; shapes and text pass anyway). Comments and fields stay on top. */
const zOk=o=>!o.ann&&(o.type==='image'||o.type==='mark'||o.type==='text'||(o.type==='shape'&&!o.whiteout)||(!!o.flat&&(o.type==='line'||o.type==='ink'||o.type==='stamp')));
/* Comments that Send backward / Send to back can turn into page content (the rest stay comments) */
const FLAT_T=['shape','line','ink','text','stamp'],flatOk=o=>!!o.ann&&FLAT_T.includes(o.type);
/* In front of the page's content: brought there (Arrange), or moved and not sent back; else in its own place */
const fromFront=o=>!!o?.from&&(o.z==='front'||(o.z!=='back'&&movedOut(o)));
/* Multiplied: an object with the blend, or an added one sent to the back (it shows through the page's ink) */
const blendOf=o=>o.blend==='multiply'||(!o.from&&o.z==='back')?'multiply':null;
/* The page's one stacking order, bottom to top, in four lists of objects: back (added objects sent to the back, list order),
   inPlace (the covers under taken-out images (under-patches), then taken-out images still in their place, in content order: nOf(o) is the
   image's operator index, Infinity when unknown), front (everything else, list order: objects, moved and brought-forward
   images, covers, redboxes and pending marks) and ann (comments, fields and links). */
function stackZones(objs,pid,nOf){
  const back=[],under=[],img=[],front=[],ann=[];
  (objs||[]).forEach((o,i)=>{
    if(o.ann||o.type==='field'||o.type==='link') ann.push(o);
    else if(!o.from&&o.z==='back'&&zOk(o)) back.push(o);
    else if(o.type==='patch'&&o.under) under.push(o);
    else if(o.type==='image'&&o.from&&o.from.p===pid&&!fromFront(o)) img.push({o,i,n:nOf?nOf(o):Infinity});
    else front.push(o);
  });
  const lt=(a,b)=>a===b?0:a<b?-1:1;
  img.sort((a,b)=>lt(a.n,b.n)||a.i-b.i);
  return {back,inPlace:under.concat(img.map(x=>x.o)),front,ann};
}
/* Whether a page's images in place need their content order loaded: an older document's images have no stored order (from.n), and it
   matters only when two or more of them are sorted against each other (stackZones' in-place images). */
function orderUnknown(objs,pid){
  const ip=stackZones(objs,pid).inPlace.filter(o=>o.type==='image'&&o.from);
  return ip.length>1&&ip.some(o=>o.from.n==null);
}
/* Arrange on one page, as a plan: objs (the page's list), the selected ids, a mode (front, back, forward, backward) and the
   images' content order (nOf). Returns {objs, z, msg, changed, cross, flat, stayed}: the new list, a Map of id to the z to set (undefined
   deletes it), a toast text ('' for none), whether anything changes, what a zone crossing was ('front', 'back' or '') and two Sets of
   ids: flat (comments that become page content: the caller deletes their ann and sets flat) and stayed (comments that were asked
   to go behind and can't: notes, highlights, measurements). The order
   is the page's one order: the back zone (Behind), images in place (fixed: content order), the front zone. Forward and
   backward step over a neighbor in the same zone; past the end of a zone they cross into the next (an added object between the back
   and front zones, an image in place into the front zone and, moved or unmoved, back to its place); front and back go to the
   far end. Locked objects keep their place; covers and redboxes (not selectable) keep their order. Comments are one list above the
   front zone: forward and backward swap them with their neighbor comment, front and back go to its ends (fields and links keep
   their places). Backward from the bottom of the comments steps down past the front zone's top item and back goes past all of
   it: a shape, line, pen drawing, text box or stamp then becomes page content (flat), the rest stay comments. Whiteout and other
   front-only things move within the front zone but can't go behind the content. */
function arrangePlan(objs,pid,selIds,mode,nOf){
  const S=selIds instanceof Set?selIds:new Set(selIds||[]),Z=stackZones(objs,pid,nOf);
  const noop=(msg,stayed)=>({objs,z:new Map(),msg,changed:false,cross:'',flat:new Set(),stayed:stayed||new Set()});
  const sel=objs.filter(o=>S.has(o.id)&&selectable(o));
  if(!sel.length) return noop('');
  if(sel.every(o=>o.locked)) return noop('Locked objects keep their place');
  const is=o=>S.has(o.id)&&!o.locked;
  const B=Z.back.slice(),P=Z.inPlace.filter(selectable),F=Z.front.filter(selectable),A=Z.ann.filter(selectable);
  const canBack=o=>zOk(o)&&(!o.from||o.from.p===pid);
  const rz=o=>movedOut(o)?'back':undefined;/* an image returning to its place */
  const refused=Z.ann.filter(o=>is(o)&&!o.ann),fz=new Map();
  const C0=A.filter(o=>o.ann);let Cn=C0,flatC=[],stayC=[];
  const up=a=>{for(let i=a.length-2;i>=0;i--) if(is(a[i])&&!is(a[i+1])) [a[i],a[i+1]]=[a[i+1],a[i]];return a;};
  const down=a=>{for(let i=1;i<a.length;i++) if(is(a[i])&&!is(a[i-1])) [a[i],a[i-1]]=[a[i-1],a[i]];return a;};
  let Bn=B,Fn=F,leaveP=[],cross='',fromP=false,toBack=false,toPlace=false;
  const toFront=a=>{for(const o of a){if(o.from){if(o.z!=='front') fz.set(o.id,'front');}else if(o.z!==undefined) fz.set(o.id,undefined);}};
  if(mode==='front'){
    const b=B.filter(is),pp=P.filter(is);
    fromP=pp.length>0;toFront(b);toFront(pp);
    Bn=B.filter(o=>!is(o));Fn=[...F.filter(o=>!is(o)),...b,...pp,...F.filter(is)];
    leaveP=pp;cross=b.length||pp.length?'front':'';
    Cn=[...C0.filter(o=>!is(o)),...C0.filter(is)];
  }else if(mode==='forward'){
    Bn=B.slice();const ex=[];
    while(Bn.length&&is(Bn[Bn.length-1])) ex.unshift(Bn.pop());
    up(Bn);
    const pp=P.filter(is);fromP=pp.length>0;
    toFront(ex);toFront(pp);leaveP=pp;
    Fn=[...ex,...pp,...up(F.slice())];cross=ex.length||pp.length?'front':'';
    Cn=up(C0.slice());
  }else if(mode==='back'){
    const mv=[...B.filter(is),...F.filter(o=>is(o)&&canBack(o))],add=mv.filter(o=>!o.from),ret=mv.filter(o=>o.from);
    for(const o of F) if(is(o)&&!canBack(o)) refused.push(o);
    for(const o of add) if(o.z!=='back') fz.set(o.id,'back');
    for(const o of ret){const v=rz(o);if(o.z!==v) fz.set(o.id,v);}
    flatC=C0.filter(o=>is(o)&&flatOk(o));stayC=C0.filter(o=>is(o)&&!flatOk(o));
    for(const o of flatC) fz.set(o.id,'back');
    Cn=[...stayC,...C0.filter(o=>!is(o)&&!stayC.includes(o)&&!flatC.includes(o))];
    Bn=[...add,...flatC,...B.filter(o=>!is(o))];Fn=F.filter(o=>!ret.includes(o)&&!add.includes(o));
    toBack=F.some(o=>add.includes(o));toPlace=ret.length>0;
    cross=toBack||toPlace?'back':'';
    P.push(...ret);
  }else{
    Bn=down(B.slice());Fn=F.slice();
    const ex=[];let k=0;
    while(k<Fn.length&&is(Fn[k])){if(canBack(Fn[k])) ex.push(Fn.splice(k,1)[0]);else{refused.push(Fn[k]);k++;}}
    down(Fn);
    const add=ex.filter(o=>!o.from),ret=ex.filter(o=>o.from);
    for(const o of add) if(o.z!=='back') fz.set(o.id,'back');
    for(const o of ret){const v=rz(o);if(o.z!==v) fz.set(o.id,v);}
    Bn=[...Bn,...add];P.push(...ret);toBack=add.length>0;toPlace=ret.length>0;
    cross=ex.length?'back':'';
    /* the comments at the bottom of their list step down past the front zone's top item; the ones that can't be page content stay */
    let nb=0;while(nb<C0.length&&is(C0[nb])) nb++;
    flatC=C0.slice(0,nb).filter(flatOk);stayC=C0.slice(0,nb).filter(o=>!flatOk(o));
    Cn=down([...stayC,...C0.slice(nb)]);
    if(flatC.length){
      const at=Fn.length&&is(Fn[Fn.length-1])?Fn.length:Math.max(Fn.length-1,0);
      Fn.splice(at,0,...flatC);
    }
  }
  const same=(a,b)=>a.length===b.length&&a.every((o,i)=>o===b[i]);
  const flat=new Set(flatC.map(o=>o.id)),stayed=new Set(stayC.map(o=>o.id)),cmoved=!same(Cn,C0);
  const changed=fz.size>0||!same(Bn,B)||!same(Fn,F)||cmoved||flat.size>0;
  const stayMsg='Notes, highlights and measurements stay comments.';
  const refMsg=!refused.length&&!stayed.size?'':refused.find(o=>o.whiteout)?'Whiteout stays in front of the page’s content: behind it, it couldn’t cover anything.'
    :stayed.size?stayMsg:refused.find(o=>o.type==='field')?'Form fields stay in front of the page’s content.':'This stays in front of the page’s content.';
  if(!changed){
    const mov=sel.filter(is);
    return noop(refMsg||(mode==='front'||mode==='forward'?'Already at the front':mov.every(o=>P.includes(o))?'Already in its place among the page’s content':'Already at the back'),stayed);
  }
  /* only comments swapped places: a selected field or link next to them is no refusal worth a toast */
  const cOnly=cmoved&&!flat.size&&!fz.size&&same(Bn,B)&&same(Fn,F)&&!stayed.size;
  const msg=flat.size?(stayed.size?'Notes, highlights and measurements stay comments; the rest is now part of the page.':flat.size>1?'Now part of the page: other PDF apps won’t list them as comments.':'Now part of the page: other PDF apps won’t list it as a comment.')
    :cross==='front'?(fromP?'Text printed on it no longer covers it':'In front of the page’s content'):cross==='back'?(toBack?'Behind the page’s content':'Back in its place among the page’s content'):cOnly?'':refMsg;
  /* the comments in their new order in the comments' slots (fields and links keep theirs; slots of comments that left are dropped) */
  let ci=0;const A2=[];
  for(const a of A){if(!a.ann) A2.push(a);else if(ci<Cn.length) A2.push(Cn[ci++]);}
  const pset=new Set(P),out=[...objs.filter(o=>!selectable(o)),...Bn,...objs.filter(o=>pset.has(o)&&!leaveP.includes(o)),...Fn,...A2];
  return {objs:out,z:fz,msg,changed:true,cross,flat,stayed};
}
/* Objects dropped on another page: taken-out images go in at the bottom of its front zone (before the first selectable front
   object, else the end), the rest at the end. An image from another page loses a z of 'back' (it means nothing there: it stays in the front zone).
   Returns the new list. */
function dropOnto(objs,pid,items){
  for(const o of items) if(o.from&&o.from.p!==pid&&o.z==='back') delete o.z;
  const f=stackZones(objs,pid).front.find(selectable),at=f?objs.indexOf(f):objs.length,out=objs.slice();
  out.splice(at,0,...items.filter(o=>o.from));
  return out.concat(items.filter(o=>!o.from));
}
/* A gesture that crossed onto another page and ended on an image's own page keeps the z 'back' it started with (dropOnto deletes it
   while the pointer is over another page): the drag holds the ids that had it (not the objects), and the end calls this. */
function restoreBack(items,pid,backIds){
  for(const o of items) if(backIds.has(o.id)&&o.from&&o.from.p===pid&&o.z===undefined) o.z='back';
}
/* ===== end of stacking zones ===== */
/* An image taken out of the PDF's place in the page's content (its operator index): stored in from.n, or for a document
   saved before that found by its id and place among the page's images; Infinity when unknown. Never written back. */
function imgN(p,o){
  const f=o?.from;
  if(!f) return Infinity;
  if(f.n!=null) return f.n;
  const g=ImgModel.peek(p)?.imgs.find(x=>x.id===f.id&&f.q&&sameQuad(f.q,x.q));
  return g?g.n:Infinity;
}

/* ===== Images on each source page (PDF.js operator list, annotations left out) ===== */
const ImgModel={
  cache:new Map(),busy:new Map(),failed:new Set(),
  peek(p){return p.src!=null?this.cache.get(p.src+':'+p.si)||null:null;},
  get(p){
    if(p.src==null) return Promise.resolve(null);
    const k=p.src+':'+p.si;
    if(this.cache.has(k)) return Promise.resolve(this.cache.get(k));
    if(!this.busy.has(k)) this.busy.set(k,this.load(p,k).finally(()=>this.busy.delete(k)));
    return this.busy.get(k);
  },
  async load(p,k){
    const src=App.sources.get(p.src);
    if(!src) return null;
    try{
      const page=await src.pdf.getPage(p.si+1),ol=await page.getOperatorList({annotationMode:pdfjsLib.AnnotationMode.DISABLE});
      const imgs=imagePlacements(ol.fnArray,ol.argsArray,pdfjsLib.OPS).map((g,n)=>({...g,n,q:natQ(g.q,p.view)})).filter(g=>{const R=placeOf(g.q);return R.w>=3&&R.h>=3;});
      const m={page,imgs};
      this.cache.set(k,m);
      /* in-place images without a stored content order (older documents) take their place in the screen's order now */
      for(const q of App.pages) if(q.src===p.src&&q.si===p.si&&orderUnknown(q.objs,q.id)) for(const V of [Viewer.views.get(q.id),Thumbs.views.get(q.id),Org.on?Org.views.get(q.id):null]) if(V) try{syncObjs(V);}catch(e){}
      return m;
    }catch(e){console.warn('images',e);return null;}
  },
  /* start loading a page's model without waiting (syncObjs, for an older document's in-place images); a page whose load failed isn't tried again */
  want(p){
    if(p.src==null) return;
    const k=p.src+':'+p.si;
    if(this.cache.has(k)||this.busy.has(k)||this.failed.has(k)) return;
    this.get(p).then(m=>{if(!m) this.failed.add(k);},()=>{this.failed.add(k);});
  },
  warm(){for(const v of Viewer.views.values()) if(v.visible&&v.p.src!=null) this.get(v.p);}
};
const isHidden=(p,g)=>(p.hid||[]).some(e=>sameQuad(e.q,g.q));
/* Topmost image under a page point that hasn't been taken out already */
function imgAt(m,P,p){
  for(let i=m.imgs.length-1;i>=0;i--){const g=m.imgs[i];if(!isHidden(p,g)&&inQuad(g.q,P)) return g;}
  return null;
}

/* ===== Pixels of a PDF image ===== */
function toRGBA(d,out){
  const s=d.data,n=d.width*d.height;
  if(d.kind===3||s.length===n*4){out.set(s.subarray(0,n*4));return;}
  if(d.kind===2||s.length===n*3){for(let i=0,j=0;i<n;i++,j+=3){out[i*4]=s[j];out[i*4+1]=s[j+1];out[i*4+2]=s[j+2];out[i*4+3]=255;}return;}
  const rb=(d.width+7)>>3;
  for(let y=0;y<d.height;y++) for(let x=0;x<d.width;x++){
    const v=(s[y*rb+(x>>3)]>>(7-(x&7)))&1?255:0,k=(y*d.width+x)*4;
    out[k]=out[k+1]=out[k+2]=v;out[k+3]=255;
  }
}
async function imgCanvas(page,g){
  let d=g.data;
  if(!d&&g.id){
    const objs=String(g.id).startsWith('g_')?page.commonObjs:page.objs;
    d=await Promise.race([new Promise(r=>{try{objs.get(g.id,r);}catch(e){r(null);}}),sleep(8000).then(()=>null)]);
  }
  if(!d||!(d.width>0&&d.height>0)) return null;
  const c=document.createElement('canvas');
  c.width=d.width;c.height=d.height;
  const x=c.getContext('2d');
  if(!x) return null;
  if(d.bitmap) x.drawImage(d.bitmap,0,0);
  else if(d.data){const id=x.createImageData(d.width,d.height);toRGBA(d,id.data);x.putImageData(id,0,0);}
  else if(d instanceof HTMLImageElement||d instanceof HTMLCanvasElement||(typeof ImageBitmap!=='undefined'&&d instanceof ImageBitmap)) x.drawImage(d,0,0);
  else return null;
  return c;
}
/* Flat graphics (logos, diagrams) stay PNG; photos become JPEG */
function flatColors(c){
  const t=document.createElement('canvas');
  t.width=t.height=48;
  const x=t.getContext('2d');
  x.imageSmoothingEnabled=false;x.drawImage(c,0,0,48,48);
  const d=x.getImageData(0,0,48,48).data,seen=new Set();
  for(let i=0;i<d.length;i+=4){seen.add(d[i]<<16|d[i+1]<<8|d[i+2]);if(seen.size>64) return false;}
  return true;
}
async function pdfAsset(c,name){
  let W=c.width,H=c.height,s=c;
  const notes=['Taken from the PDF'],k=Math.min(1,Math.sqrt(Img.maxPx/(W*H)));
  if(k<1){
    s=document.createElement('canvas');s.width=Math.max(1,Math.round(W*k));s.height=Math.max(1,Math.round(H*k));
    const x=s.getContext('2d');x.imageSmoothingQuality='high';x.drawImage(c,0,0,s.width,s.height);
    notes.push(`Scaled down from ${fmtPx(W,H)} to ${fmtPx(s.width,s.height)} px`);W=s.width;H=s.height;
  }
  const alpha=hasAlpha(s.getContext('2d'),W,H),kind=alpha||flatColors(s)?'png':'jpeg';
  const blob=await new Promise(r=>{try{s.toBlob(r,kind==='png'?'image/png':'image/jpeg',0.92);}catch(e){r(null);}});
  if(s!==c) s.width=s.height=0;
  if(!blob) return null;
  return Img.wrap({name:name+(kind==='png'?'.png':'.jpg'),dpi:0,date:0,notes,kind,bytes:new Uint8Array(await blob.arrayBuffer()),rw:W,rh:H,orient:1,alpha});
}
/* Does leaving this image out of the render actually work? Images painted inside transparency groups go
   through a separate canvas and can't be skipped; those get covered with the page color instead. */
async function canSkip(page,q){
  const s=0.25,vp=page.getViewport({scale:s,rotation:0}),c=document.createElement('canvas');
  c.width=Math.max(1,Math.floor(vp.width));c.height=Math.max(1,Math.floor(vp.height));
  const ctx=c.getContext('2d'),st=gateCtx(ctx,[hidBox(q,s)],0);
  adoptTransparent(ctx,t=>gateCtx(t,[hidBox(q,s)],0,st));
  try{await page.render({canvasContext:ctx,viewport:vp,annotationMode:Viewer.annotationMode}).promise;}catch(e){return false;}
  finally{c.width=c.height=0;}
  return st.hits>0;
}
function rerenderPage(p){for(const V of [Viewer.views.get(p.id),Thumbs.views.get(p.id)]) if(V) Render.want(V);}

/* ===== Turning a PDF image into an image object, and back ===== */
const ImgEdit={
  busy:false,hinted:new Set(),
  async at(hit,quiet){
    const p=hit.p,m=p.src!=null?await ImgModel.get(p):null;
    if(!App.pages.includes(p)) return false;
    const g=m&&imgAt(m,hit,p);
    if(g){await this.take(p,g,m);return true;}
    if(!quiet&&!this.hinted.has(p.id)){
      this.hinted.add(p.id);
      const n=m?m.imgs.filter(x=>!isHidden(p,x)).length:0;
      toast(n?'No image there. Images on this page are outlined when you point at them.':'There are no images on this page to edit.');
    }
    return false;
  },
  /* An image of a PDF page as an object in its place, the original left out of the page (Straighten uses it too): push()
     is called just before the page changes. false when the image can't be read, null when the page or image went meanwhile */
  async takeObj(p,g,m,push){
    const R=placeOf(g.q),c=await imgCanvas(m.page,g);
    let a=null,ok=false;
    if(c){a=await pdfAsset(c,`${baseName(App.sources.get(p.src)?.name||'PDF')} image ${g.n+1}`);c.width=c.height=0;}
    if(a) try{ok=await canSkip(m.page,g.q);}catch(e){ok=false;}
    if(!a) return false;
    if(!App.pages.includes(p)||isHidden(p,g)){Img.discard(a);return null;}
    push();
    const aid=Img.adopt(a),o={id:uid('o'),type:'image',asset:aid,x:R.x,y:R.y,w:R.w,h:R.h,rot:R.rot,from:{p:p.id,q:g.q,id:g.id,n:g.n,asset:aid}};
    if(R.flipV) o.flipV=true;
    /* the opacity and multiply it was painted with (a saved watermark's, say) */
    if(g.alpha<0.999){o.opacity=Math.round(g.alpha*1000)/1000;o.from.alpha=o.opacity;}
    if(g.blend==='multiply') o.blend='multiply';
    let k=p.objs.findIndex(x=>x.type!=='patch');
    if(k<0) k=p.objs.length;
    if(!ok){
      const cover={id:uid('o'),type:'patch',x:R.x,y:R.y,w:R.w,h:R.h,rot:R.rot,lines:[],under:true};/* drawn under the image, in its layer */
      cover.rects=[[0,0,R.w,R.h,pageColor(viewOf(p),edgePts(cover,-Math.min(4,R.w/4)))]];
      p.objs.splice(k++,0,cover);o.from.patch=cover.id;
    }
    p.objs.splice(k,0,o);
    (p.hid||=[]).push({q:g.q,id:g.id});
    return o;
  },
  async take(p,g,m){
    if(this.busy||isHidden(p,g)) return;
    if(placeOf(g.q).skew>0.035){toast('This image is slanted, which can’t be edited yet.');return;}
    this.busy=true;Busy.start('Reading the image');
    let o=null;
    try{o=await this.takeObj(p,g,m,()=>History.push('Edit image'));}catch(e){console.warn('image',e);o=false;}
    finally{Busy.end();this.busy=false;}
    if(o===false){toast('This image couldn’t be read.',{kind:'err'});return;}
    if(!o) return;
    markDirty();Viewer.refresh(p);rerenderPage(p);
    if(App.tool!=='select') setTool('select');
    Sel.set(p.id,[o.id]);
    dblAt=performance.now();/* the click that picked the image plus a quick press to drag it isn't a double-click (which would crop) */
    flash('Drag to move it, or use the handles to resize, crop or rotate');
  }
};
function restoreImage(o,p){
  const f=o.from,pg=f&&App.pages.find(x=>x.id===f.p);
  if(!pg) return;
  History.push('Restore original image');
  p.objs=p.objs.filter(x=>x.id!==o.id);
  pg.hid=(pg.hid||[]).filter(e=>!sameQuad(e.q,f.q));
  if(!pg.hid.length) delete pg.hid;
  if(f.patch) pg.objs=pg.objs.filter(x=>x.id!==f.patch);
  Sel.clear();objsChanged(p);
  if(pg!==p) objsChanged(pg);
  rerenderPage(pg);
}
/* Images from the PDF stay in the page's own layer: above what was drawn before them, below what was drawn after */
{
  const paint0=ObjTypes.image.paint;
  ObjTypes.image.paint=(o,el,v)=>{paint0(o,el,v);el.classList.toggle('from',!!o.from);};
  ObjTypes.image.panel=(o,p,lk)=>{
    if(!o.from) return null;
    const pg=App.pages.find(x=>x.id===o.from.p);
    return h('section','sec',h('h2',null,'Original'),
      h('p','op-note',pg?'This image came from the PDF. Its old spot stays empty wherever you move it, and '+(o.from.p!==p.id||fromFront(o)?'text that was printed over it no longer covers it.':'text that was printed over it stays on top.'):'This image came from a page that has since been deleted.'),
      pg?h('div','op-row',h('button',{type:'button',class:'btn sm',disabled:lk||null,html:icon('restore','i s')+'<span>Restore original image</span>',onclick:()=>restoreImage(o,p)})):null);
  };
}
MenuHooks.push((L,items,p,locked)=>{
  const one=items.length===1?items[0]:null;
  if(one?.type==='image'&&one.from&&App.pages.some(x=>x.id===one.from.p)) L.push({label:'Restore original image',disabled:locked,run:()=>restoreImage(one,p)});
});

/* ===== Edit image tool: images in the PDF light up under the pointer; click one to edit it ===== */
const IeHover={
  el:null,raf:0,ev:null,
  move(e){this.ev=e;if(!this.raf) this.raf=requestAnimationFrame(()=>{this.raf=0;this.update();});},
  update(){
    const e=this.ev,desk=$('#desk');
    if(!e||App.tool!=='editimage'){this.hide();return;}
    const hit=pageAtPoint(e.clientX,e.clientY);
    if(!hit||hit.p.src==null||e.target?.closest?.('.ly-objs .ob,#selo')){this.hide();return;}
    const m=ImgModel.peek(hit.p);
    if(!m){ImgModel.get(hit.p).then(()=>{if(this.ev===e) this.update();});this.hide();return;}
    const g=imgAt(m,hit,hit.p);
    if(!g){this.hide();return;}
    const R=placeOf(g.q),c=deskPt(hit.v,R.x+R.w/2,R.y+R.h/2),z=App.z;
    Object.assign(this.el.style,{left:(c.x-R.w*z/2)+'px',top:(c.y-R.h*z/2)+'px',width:R.w*z+'px',height:R.h*z+'px',transform:`rotate(${rotOf(hit.p)+R.rot}deg)`});
    this.el.hidden=false;desk.classList.add('on-img');
  },
  hide(){if(this.el) this.el.hidden=true;$('#desk')?.classList.remove('on-img');}
};
Tools.add({id:'editimage',label:'Edit image',icon:'editImage',key:'m',
  enter(){status('Click an image in the PDF to move, resize, crop or replace it.');ImgModel.warm();},
  leave(){IeHover.hide();status('');},
  hover(e){IeHover.move(e);},
  down(e,hit){
    if(e.button!==0||!hit) return;
    e.preventDefault();
    if(TextEdit.on) TextEdit.done();
    const ob=e.target.closest?.('.ly-objs .ob'),own=ob&&hit.p.objs.find(x=>x.id===ob.dataset.oid);
    if(own&&selectable(own)){setTool('select');Sel.set(hit.p.id,[own.id]);return;}
    IeHover.hide();ImgEdit.at(hit);
  }
});
{
  const E=group('edit').items;
  E.splice(E.indexOf('edittext')+1,0,'editimage');
}
/* Edit text pointed at an image offers to edit the image instead */
{
  const hint0=noTextHint;
  noTextHint=p=>{
    const d=lastDown,hit=d&&pageAtPoint(d.x,d.y),m=hit&&ImgModel.peek(hit.p),g=m&&imgAt(m,hit,hit.p);
    if(g){toast('That’s an image, not text.',{action:{label:'Edit image',run:()=>ImgEdit.take(hit.p,g,m)}});return;}
    hint0(p);
  };
}
/* Right-click on a PDF image: Edit this image */
{
  const menu0=Hooks.pageMenu;
  Hooks.pageMenu=(L,hit)=>{
    menu0?.(L,hit);
    const m=ImgModel.peek(hit.p),g=m&&imgAt(m,hit,hit.p);
    if(g) L.push('-',{label:'Edit this image',icon:'editImage',run:()=>ImgEdit.take(hit.p,g,m)});
    else if(hit.p.src!=null) ImgModel.get(hit.p);
  };
}
bus.on('reset',()=>{ImgModel.cache.clear();ImgModel.busy.clear();ImgModel.failed.clear();ImgEdit.hinted.clear();IeHover.hide();});
bus.on('group',g=>{if(g==='edit') ImgModel.warm();});
bus.on('tool',t=>{if(t==='edittext') ImgModel.warm();});
bus.on('zoom',()=>IeHover.hide());
bus.on('restore',()=>{for(const v of Thumbs.views.values()) if(v.visible) Render.want(v);});
Boot.push(()=>{
  IeHover.el=h('div',{class:'te-hov ie-hov',hidden:true});
  const desk=$('#desk');
  desk.append(IeHover.el);
  desk.addEventListener('pointerleave',()=>IeHover.hide());
  /* Select tool: double-click an image in the PDF to edit it (mouse only; a touch double-tap zooms) */
  let pt='mouse';
  desk.addEventListener('pointerdown',e=>{pt=e.pointerType;},true);
  desk.addEventListener('dblclick',e=>{
    if(pt==='touch'||App.tool!=='select'||Mode.cur||e.target.closest?.('.ly-objs .ob,#selo,.textLayer span,a')) return;
    const hit=hitPage(e);
    if(hit&&hit.p.src!=null) ImgEdit.at(hit,true);
  });
});
/* Moved images draw above the page's content on screen too: .moved is set exactly when fromFront(o), and head.html lifts a .z-in image
   with it to the front zone's value. During a drag, resize or turn the image comes above the in-place images, the over canvas, the header,
   the footer and the fields, but stays under front-zone objects listed before it until the drop (it keeps its DOM place; moving it mid-drag could lose the pointer) */
{
  const I=ObjTypes.image,p0=I.paint;
  I.paint=function(o,el,v){p0.call(this,o,el,v);el.classList.toggle('moved',!!o.from&&fromFront(o));};
}
