
/* ===== PDF.js setup ===== */
pdfjsLib.GlobalWorkerOptions.workerSrc='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
/* One shared engine for every open file. PDF.js runs it in a background worker when the
   page allows it, and falls back to the main thread by itself when it doesn't. */
let PDFW=null;
function pdfWorker(){
  if(!PDFW){
    PDFW=new pdfjsLib.PDFWorker();
    PDFW.promise.then(()=>console.info('Folio: PDF engine running '+(PDFW._webWorker?'in a background worker':'on the main thread'))).catch(()=>{});
  }
  return PDFW;
}

/* Images that became objects are listed in p.hid (their corners in page units). Rendering skips their draw calls,
   recognized by where they land on the canvas. Everything painted after the first skipped image goes to a second,
   transparent canvas (c._over) that sits above those objects, so text printed over a photo stays on top. */
const hidKey=p=>(p.hid?.length?JSON.stringify(p.hid):'')+goneKey(p)+inkKey(p)+coverKey(p);/* views re-render when this changes */
function hidBox(q,s){const xs=[q[0],q[2],q[4],q[6]],ys=[q[1],q[3],q[5],q[7]];return [Math.min(...xs)*s,Math.min(...ys)*s,Math.max(...xs)*s,Math.max(...ys)*s];}
/* A page with blend modes or soft masks is drawn by PDF.js on a full-size "transparent" canvas of its own, made right
   after it fills ours with the page's background, and pasted onto ours at the end; without this, images on such pages
   couldn't be left out (they got page-colored covers hiding what was under them) and text edits kept their original
   glyphs. The gates put on our context go on that canvas's too (apply), and its paste passes them (_tpass). */
function adoptTransparent(ctx,apply){
  const fr=ctx.fillRect;
  ctx.fillRect=function(x,y,w,hh){
    if(!ctx._tdone&&x===0&&y===0&&w===this.canvas.width&&hh===this.canvas.height){
      ctx._tdone=true;
      const P=HTMLCanvasElement.prototype,gc=P.getContext;
      let off=false;
      const undo=()=>{if(!off){off=true;if(P.getContext===hook) P.getContext=gc;}};
      const hook=function(t,...r){const c=gc.call(this,t,...r);if(t==='2d'&&c&&!off){undo();this._tpass=true;try{apply(c);}catch(e){console.warn('Folio: transparent canvas',e);}}return c;};
      P.getContext=hook;queueMicrotask(undo);/* beginDrawing makes it synchronously; nothing else gets the hook */
    }
    return fr.call(this,x,y,w,hh);
  };
}
/* phase 0 paints up to the first skipped image, phase 1 only after it */
function gateCtx(ctx,boxes,phase,st0){
  const st=st0||{split:false,hits:0,drew:false},on=()=>phase?st.split:!st.split;
  for(const k of ['fill','stroke','fillRect','strokeRect','clearRect','fillText','strokeText','putImageData']){
    const f=ctx[k];
    ctx[k]=function(...a){if(!on()) return;st.drew=true;return f.apply(this,a);};
  }
  const di=ctx.drawImage;
  ctx.drawImage=function(img,...a){
    if(img&&img._tpass) return di.call(this,img,...a);/* PDF.js pasting its transparent canvas (adoptTransparent) */
    const n=a.length,[x,y,w,hh]=n>=8?a.slice(4):n>=4?a:[a[0],a[1],img.width,img.height],m=this.getTransform();
    let x1=Infinity,y1=Infinity,x2=-Infinity,y2=-Infinity;
    for(const [u,v] of [[x,y],[x+w,y],[x,y+hh],[x+w,y+hh]]){
      const X=m.a*u+m.c*v+m.e,Y=m.b*u+m.d*v+m.f;
      x1=Math.min(x1,X);x2=Math.max(x2,X);y1=Math.min(y1,Y);y2=Math.max(y2,Y);
    }
    if(boxes.some(b=>{const t=Math.max(2,0.015*Math.max(b[2]-b[0],b[3]-b[1]));return Math.abs(b[0]-x1)<=t&&Math.abs(b[1]-y1)<=t&&Math.abs(b[2]-x2)<=t&&Math.abs(b[3]-y2)<=t;})){st.hits++;st.split=true;return;}
    if(!on()) return;
    st.drew=true;
    return di.call(this,img,...a);
  };
  return st;
}
/* Pixels of a page as shown: the page image plus, where images were taken out, the content painted over them */
function pageData(v,x,y,w,hh){
  const c=v.canvas,o=v.layers.over?.firstChild;
  if(!o) return c.getContext('2d').getImageData(x,y,w,hh);
  const t=document.createElement('canvas');
  t.width=w;t.height=hh;
  const g=t.getContext('2d');
  g.drawImage(c,-x,-y);g.drawImage(o,-x,-y);
  const d=g.getImageData(0,0,w,hh);
  t.width=t.height=0;
  return d;
}
async function paintPage(page,scale,holder,hid,amode){
  const vp=page.getViewport({scale,rotation:0}),boxes=(hid||[]).map(e=>hidBox(e.q,scale));
  /* text edits: their lines' own glyphs are left out (textGate, streams.js); c._covers counts them per cover */
  const covers=(holder?.p?.objs||[]).filter(o=>o.type==='patch'&&o.base?.length),seen=new Map();
  const inkOn=!!holder?.p&&CrInk.removed(holder.p).length>0;/* Chrome ink the Eraser removed is left out (crink.js) */
  const mk=()=>{const c=document.createElement('canvas');c.width=Math.max(1,Math.floor(vp.width));c.height=Math.max(1,Math.floor(vp.height));return c;};
  const run=async(c,phase,mode)=>{
    const ctx=c.getContext('2d',{alpha:phase===1}),st=boxes.length?gateCtx(ctx,boxes,phase):null;
    if(covers.length) textGate(ctx,covers,scale,phase?null:seen);
    if(inkOn) crGate(ctx,holder.p,scale);/* last: a skipped stroke isn't drawn (crink.js) */
    adoptTransparent(ctx,t=>{if(st) gateCtx(t,boxes,phase,st);if(covers.length) textGate(t,covers,scale,phase?null:seen);if(inkOn) crGate(t,holder.p,scale);});
    const task=page.render({canvasContext:ctx,viewport:vp,annotationMode:mode});
    if(holder) holder.task=task;
    try{await task.promise;}finally{if(holder) holder.task=null;}
    return st;
  };
  let M=amode??Viewer.annotationMode;
  /* Comments deleted from the file: PDF.js skips just those annotations (see hideGone) */
  if(M===1&&hideGone(holder?.p)) M=pdfjsLib.AnnotationMode?.ENABLE_STORAGE??3;
  const c=mk(),st=await run(c,0,M);
  c._over=null;
  if(st?.hits){const o=mk(),s2=await run(o,1,M);if(s2.drew) c._over=o;else o.width=o.height=0;}
  c._covers=seen;
  return c;
}

/* A plain copy of a canvas paintPage made (its _over and _covers carried over): the original keeps its gate, which drops whatever
   is drawn on it after the first skipped image, so anything added to the page image (OCR's images, redactions) goes on the copy */
function ungate(c){
  const t=document.createElement('canvas');t.width=c.width;t.height=c.height;t.getContext('2d').drawImage(c,0,0);
  t._over=c._over;t._covers=c._covers;c.width=0;return t;
}

/* ===== Page frames ===== */
class FrameView{
  constructor(p){
    this.p=p;this.layers={};this.canvas=null;this.alive=true;this.visible=false;this.index=0;
    this.wrap=h('div','pw');
    const pr=h('div','pr'),pc=h('div','pc');
    this.pg=h('div','pg');
    pc.append(this.pg);pr.append(pc);this.wrap.append(pr);
    this.wrap._v=this;
  }
  layer(n){let l=this.layers[n];if(!l){l=this.layers[n]=h('div','ly ly-'+n);this.pg.append(l);}return l;}
  geom(){setGeom(this.wrap,this.p);}
  setCanvas(c){const o=this.canvas;if(o){o.replaceWith(c);o.width=o.height=0;}else this.pg.prepend(c);this.canvas=c;}
  setOver(c){
    const L=this.layers.over;
    if(L) for(const x of L.children) x.width=x.height=0;
    if(!c){if(L){L.remove();delete this.layers.over;}return;}
    this.layer('over').replaceChildren(c);
  }
  release(){if(this.canvas){this.canvas.remove();this.canvas.width=this.canvas.height=0;this.canvas=null;}this.setOver(null);}
  destroy(){this.alive=false;try{this.task?.cancel();}catch(e){}this.release();this.wrap.remove();}
}

class PageView extends FrameView{
  constructor(p){super(p);this.rs=0;this.textDone=false;this.linksDone=false;}
  zoom(){return App.z;}
  target(){
    let s=App.z*(devicePixelRatio||1);
    const px=this.p.w*this.p.h*s*s;
    if(px>MAXPX) s=Math.sqrt(MAXPX/(this.p.w*this.p.h));
    return s;
  }
  needs(){
    if(this.p.src==null) return !this.textDone&&TextModel.has(this.p);/* a page made from images: the text layer of its recognized words */
    if(!this.canvas||(this.hk||'')!==hidKey(this.p)) return true;
    const t=this.target();
    return this.rs<t*0.97||this.rs>t*2;
  }
  prio(){return this.visible?Math.abs(this.index-App.cur):Infinity;}
  async render(){
    const p=this.p,src=App.sources.get(p.src);
    if(p.src==null){if(!this.textDone) await this.text(null);return;}
    if(!src) return;
    const page=await src.pdf.getPage(p.si+1);
    if(!this.alive) return;
    if(performance.now()<Render.until){Render.q.add(this);return;}
    const s=this.target(),hk=hidKey(p);
    const c=await paintPage(page,s,this,p.hid);
    if(!this.alive) return;
    this.setCanvas(c);this.setOver(c._over);this.seeCovers(c);this.rs=s;this.hk=hk;
    if(hk!==hidKey(this.p)) Render.q.add(this);/* left-out images changed while drawing */
    Thumbs.seed(this);
    if(!this.textDone) this.text(page);
    if(!this.linksDone||this.lk!==goneKey(p)) this.links(page);/* a redacted or deleted link leaves the layer, and comes back on undo */
  }
  release(){
    super.release();this.rs=0;
    if(this.layers.text){this.layers.text.remove();delete this.layers.text;this.textDone=false;}
  }
  async text(page){
    this.textDone=true;
    try{
      const tc0=page?await page.getTextContent():{items:[],styles:{}};
      if(page){TextCache.set(this.p.src+':'+this.p.si,tc0);TextModel.failed.delete(TextModel.key(this.p));}/* the text layer read the page: a failed model load is tried again */
      if(!this.alive||!this.textDone) return;
      const tc=TextModel.merge(tc0,this.p),n=tc.main??tc.items.length;this.tk=TextModel.key(this.p);/* recognized words join the PDF's own text (ocr.js) */
      const vp=page?page.getViewport({scale:App.z,rotation:0}):{scale:App.z,rotation:0,rawDims:{pageWidth:this.p.w,pageHeight:this.p.h,pageX:0,pageY:0}};
      const L=this.layer('text'),main=n<tc.items.length?{...tc,items:tc.items.slice(0,n)}:tc;
      L.classList.add('textLayer');L.textContent='';
      const divs=[];
      await pdfjsLib.renderTextLayer({textContentSource:main,container:L,viewport:vp,textDivs:divs}).promise;
      for(let i=0,j=0;i<main.items.length;i++){if(main.items[i].str===undefined) continue;const d=divs[j++];if(d) d._ti=i;}
      L.append(h('div','endOfContent'));
      await TextModel.extra?.(this,tc,n,vp);/* recognized words over images: a layer above the objects (ocr.js) */
      bus.emit('text',this);
    }catch(e){this.textDone=false;console.warn('text layer',e);}
  }
  async links(page){
    this.linksDone=true;this.lk=goneKey(this.p);
    let anns=[];
    try{anns=await page.getAnnotations({intent:'display'});}catch(e){return;}
    if(!this.alive) return;
    const L=this.layer('links'),vb=this.p.view,sid=this.p.src;
    L.textContent='';
    const gone=new Set((App.clean?.gone||[]).map(x=>x.id)),NAMED={NextPage:1,PrevPage:-1,FirstPage:-1e9,LastPage:1e9};
    for(const a of anns){
      if(a.subtype!=='Link'||!a.rect||gone.has(sid+':'+a.id)) continue;
      const [x1,y1,x2,y2]=a.rect;
      const el=h('a',{style:{left:zpx(x1-vb[0]),top:zpx(vb[3]-y2),width:zpx(x2-x1),height:zpx(y2-y1)}});
      if(a.url){
        if(!/^(https?:|mailto:)/i.test(a.url)) continue;
        el.href=a.url;el.target='_blank';el.rel='noopener noreferrer';el.title=a.url;
      }else if(a.dest){
        el.href='#';el.title='Go to linked page';
        el.addEventListener('click',e=>{e.preventDefault();goToDest(sid,a.dest);});
      }else if(a.action in NAMED){
        el.href='#';
        el.addEventListener('click',e=>{e.preventDefault();goToPage(clamp(App.cur+NAMED[a.action],0,App.pages.length-1));});
      }else continue;
      L.append(el);
    }
  }
}

const TW=132,TH=170;
class ThumbView extends FrameView{
  constructor(p){
    super(p);
    this.btn=h('button',{class:'thumb',type:'button'});
    this.num=h('span','n');
    this.btn.append(this.wrap,this.num);
    this.btn.addEventListener('click',()=>{goToPage(this.index);if(Layout.mobile) Layout.side(false);});
    this.btn._v=this;
  }
  zoom(){return this.z;}
  geom(){super.geom();const d=dispSize(this.p);this.z=Math.min(TW/d.w,TH/d.h);this.wrap.style.setProperty('--z',this.z);}
  scale(){return this.z*Math.min(2,devicePixelRatio||1);}
  needs(){return this.p.src!=null&&(!this.canvas||(this.hk||'')!==hidKey(this.p));}
  prio(){return this.visible?100+Math.abs(this.index-App.cur):Infinity;}
  async render(){
    const src=App.sources.get(this.p.src);
    if(!src) return;
    const page=await src.pdf.getPage(this.p.si+1);
    if(!this.alive||!this.needs()) return;
    const hk=hidKey(this.p),c=await paintPage(page,this.scale(),this,this.p.hid);
    if(this.alive){this.setCanvas(c);this.setOver(c._over);this.seeCovers(c);this.hk=hk;if(hk!==hidKey(this.p)) Render.q.add(this);}
  }
  seedFrom(src){
    if(this.canvas||!src||hidKey(this.p)) return;
    const s=this.scale(),w=Math.max(1,Math.round(this.p.w*s)),hh=Math.max(1,Math.round(this.p.h*s));
    const c=document.createElement('canvas');c.width=w;c.height=hh;
    const x=c.getContext('2d');x.imageSmoothingQuality='high';x.drawImage(src,0,0,w,hh);
    this.setCanvas(c);
  }
}

/* ===== Render queue (main-thread PDF.js, one job at a time) ===== */
const Render={
  q:new Set(),busy:false,until:0,active:null,
  want(v){if(v.alive&&v.needs()){this.q.add(v);if(!this.busy) this.loop();}},
  /* While a zoom gesture is live: cancel the page being drawn and wait until it settles */
  hold(ms){
    this.until=performance.now()+ms;
    const a=this.active;
    if(a instanceof PageView&&a.task){try{a.task.cancel();}catch(e){}}
  },
  async loop(){
    this.busy=true;
    try{
      while(this.q.size){
        const wait=this.until-performance.now();
        if(wait>0){await sleep(wait+5);continue;}
        let best=null,bs=Infinity;
        for(const v of this.q){const s=v.alive?v.prio():Infinity;if(s<bs){bs=s;best=v;}}
        if(!best){this.q.clear();break;}
        this.q.delete(best);
        if(!best.needs()) continue;
        this.active=best;
        try{await best.render();}
        catch(e){if(e?.name!=='RenderingCancelledException') console.warn('render',e);}
        finally{this.active=null;}
        this.trim();
        await sleep(0);
      }
    }finally{this.busy=false;}
  },
  trim(){
    const main=[...Viewer.views.values()].filter(v=>v.canvas);
    let px=main.reduce((s,v)=>s+v.canvas.width*v.canvas.height,0);
    if(px>BUDGET){
      main.sort((a,b)=>Math.abs(b.index-App.cur)-Math.abs(a.index-App.cur));
      for(const v of main){if(px<=BUDGET) break;if(v.visible) continue;px-=v.canvas.width*v.canvas.height;v.release();}
    }
    const th=[...Thumbs.views.values()].filter(v=>v.canvas&&!v.visible);
    if(th.length>140){
      th.sort((a,b)=>Math.abs(b.index-App.cur)-Math.abs(a.index-App.cur));
      th.slice(0,th.length-140).forEach(v=>v.release());
    }
  }
};
const IO={};

/* ===== Main view ===== */
const Viewer={
  views:new Map(),annotationMode:1,jump:null,
  build(){
    const host=$('#pages'),seen=new Set();
    for(const p of App.pages){
      const v=this.views.get(p.id);
      if(v&&(v.p.src!==p.src||v.p.si!==p.si)){IO.main.unobserve(v.wrap);v.destroy();this.views.delete(p.id);}
    }
    let ref=host.firstChild;
    App.pages.forEach((p,i)=>{
      let v=this.views.get(p.id);
      if(!v){v=new PageView(p);this.views.set(p.id,v);IO.main.observe(v.wrap);}
      v.p=p;v.index=i;v.geom();syncObjs(v);
      v.wrap.setAttribute('aria-label','Page '+(i+1));
      if(v.wrap===ref) ref=ref.nextSibling;else host.insertBefore(v.wrap,ref);
      seen.add(p.id);
    });
    for(const [id,v] of this.views) if(!seen.has(id)){IO.main.unobserve(v.wrap);v.destroy();this.views.delete(id);}
    Thumbs.build();
    App.cur=clamp(App.cur,0,Math.max(0,App.pages.length-1));
    updatePager();
    for(const v of this.views.values()) if(v.visible) Render.want(v);
    bus.emit('pages');
  },
  clear(){for(const v of this.views.values()) v.destroy();this.views.clear();$('#pages').textContent='';Thumbs.clear();},
  refresh(p){const v=this.views.get(p.id);if(v){v.geom();syncObjs(v);}Thumbs.refresh(p);}
};

const Thumbs={
  views:new Map(),
  build(){
    const host=$('#thumbs'),seen=new Set();
    for(const p of App.pages){
      const v=this.views.get(p.id);
      if(v&&(v.p.src!==p.src||v.p.si!==p.si)){IO.thumb.unobserve(v.btn);v.destroy();v.btn.remove();this.views.delete(p.id);}
    }
    let ref=host.firstChild;
    App.pages.forEach((p,i)=>{
      let v=this.views.get(p.id);
      if(!v){v=new ThumbView(p);this.views.set(p.id,v);IO.thumb.observe(v.btn);}
      v.p=p;v.index=i;v.geom();syncObjs(v);
      v.num.textContent=i+1;
      v.btn.setAttribute('aria-label','Page '+(i+1));
      v.btn.classList.toggle('cur',i===App.cur);
      if(v.btn===ref) ref=ref.nextSibling;else host.insertBefore(v.btn,ref);
      seen.add(p.id);
    });
    for(const [id,v] of this.views) if(!seen.has(id)){IO.thumb.unobserve(v.btn);v.destroy();v.btn.remove();this.views.delete(id);}
  },
  clear(){for(const v of this.views.values()){v.destroy();v.btn.remove();}this.views.clear();},
  refresh(p){const v=this.views.get(p.id);if(v){v.geom();syncObjs(v);}},
  seed(pv){this.views.get(pv.p.id)?.seedFrom(pv.canvas);},
  mark(i){
    for(const v of this.views.values()) v.btn.classList.toggle('cur',v.index===i);
    const v=App.pages[i]&&this.views.get(App.pages[i].id);
    if(v&&App.sideTab==='pages'&&$('#app').classList.contains('side-on')) v.btn.scrollIntoView({block:'nearest'});
  }
};

/* ===== Navigation ===== */
function updatePager(){
  const n=App.pages.length;
  $('#pg-of').textContent='of '+n;
  if(document.activeElement!==$('#pg-in')) $('#pg-in').value=n?App.cur+1:'';
  const pv=$('[data-act="prev"]'),nx=$('[data-act="next"]');
  /* the new states first: what will be enabled is enabled, the focus of a button about to disable goes to the other arrow, then the disabling */
  const pvOff=App.cur<=0,nxOff=App.cur>=n-1;
  if(!pvOff) pv.disabled=false;
  if(!nxOff) nx.disabled=false;
  if(document.activeElement===pv&&pvOff) (nxOff?$('#pg-in'):nx).focus();
  if(document.activeElement===nx&&nxOff) (pvOff?$('#pg-in'):pv).focus();
  pv.disabled=pvOff;nx.disabled=nxOff;
}
function setCur(i){
  if(i===App.cur&&$('#pg-in').value==String(i+1)) return;
  App.cur=i;updatePager();Thumbs.mark(i);bus.emit('cur',i);
}
/* A y offset is a native height: on a page turned 90 or 270 degrees it runs across the screen, so those pages open at their top */
function goToPage(i,o={}){
  if(!App.pages.length) return;
  i=clamp(i|0,0,App.pages.length-1);
  const v=Viewer.views.get(App.pages[i].id);
  if(!v) return;
  let y=v.wrap.offsetTop-14;
  if(o.y!=null&&rotOf(v.p)%180===0){
    const r=v.wrap.getBoundingClientRect(),c=cropOf(v.p);
    y=v.wrap.offsetTop+(nativeToClient(v,c.x+c.w/2,o.y).y-r.top)-14;
  }
  deskJump(i,y,null,o.smooth);
}
/* The desk's scrollLeft that brings page i into view sideways (centred when narrower than the desk, else its left edge); null when it is already in view: a page no wider than the desk when wholly in view, a wider one when 40 px of it are (the reader's own sideways scroll stays) */
function deskLeftFor(i){
  const d=$('#desk'),pg=App.pages[i],v=pg&&Viewer.views.get(pg.id);
  if(!v||!d.clientWidth) return null;
  const l=v.wrap.offsetLeft,w=v.wrap.offsetWidth;
  if(w<=d.clientWidth){if(l>=d.scrollLeft&&l+w<=d.scrollLeft+d.clientWidth) return null;}
  else if(l+w>d.scrollLeft+40&&l<d.scrollLeft+d.clientWidth-40) return null;/* a wide page with a real part in view: leave the reader's own sideways scroll alone */
  return w<d.clientWidth?l+w/2-d.clientWidth/2:l;
}
/* Scroll the desk to top (and left, if given) and make page i current; the scroll isn't taken for the reader's own (Viewer.jump) for a moment */
function deskJump(i,top,left,smooth){
  Viewer.jump=i;
  clearTimeout(Viewer.jumpT);Viewer.jumpT=setTimeout(()=>{Viewer.jump=null;},400);
  const to={top:Math.max(0,top),behavior:smooth?'smooth':'auto'};
  if(left==null) left=deskLeftFor(i);
  if(left!=null) to.left=Math.max(0,left);
  $('#desk').scrollTo(to);
  setCur(i);
}
async function resolveDest(src,dest,cache){
  try{
    let ex=dest;
    if(typeof dest==='string'){
      ex=cache?.dests?cache.dests[dest]:null;
      if(!ex) ex=await src.pdf.getDestination(dest);
    }
    if(!Array.isArray(ex)) return null;
    const ref=ex[0];
    let si=-1;
    if(ref&&typeof ref==='object'){
      const k=ref.num+'R'+ref.gen;
      if(cache?.refs.has(k)) si=cache.refs.get(k);
      else{si=await src.pdf.getPageIndex(ref);cache?.refs.set(k,si);}
    }else if(Number.isInteger(ref)) si=ref;
    if(!(si>=0&&si<src.n)) return null;
    const kind=ex[1]?.name;
    const top=kind==='XYZ'?ex[3]:(kind==='FitH'||kind==='FitBH')?ex[2]:null;
    return {si,top:typeof top==='number'?top:null};
  }catch(e){return null;}
}
async function goToDest(sid,dest){
  const src=App.sources.get(sid);
  if(!src) return;
  const d=await resolveDest(src,dest);
  if(!d) return;
  const pi=App.pages.findIndex(p=>p.src===sid&&p.si===d.si);
  if(pi<0){toast('The linked page is no longer in this document.');return;}
  const p=App.pages[pi];
  goToPage(pi,d.top!=null?{y:p.view[3]-d.top}:{});
}
function trackScroll(){
  if(!App.pages.length) return;
  if(Viewer.jump!=null){setCur(Viewer.jump);return;}
  const d=$('#desk');
  if(d.scrollTop+d.clientHeight>=d.scrollHeight-2){setCur(App.pages.length-1);return;}
  const mid=d.scrollTop+d.clientHeight*0.35;
  let lo=0,hi=App.pages.length-1,ans=0;
  while(lo<=hi){
    const m=(lo+hi)>>1,w=Viewer.views.get(App.pages[m].id).wrap;
    if(w.offsetTop<=mid){ans=m;lo=m+1;}else hi=m-1;
  }
  setCur(ans);
}

/* ===== Zoom ===== */
const ZSTEPS=[10,25,33,50,67,75,90,100,110,125,150,175,200,250,300,400,500,600,800];
function nativeAt(cx,cy){
  let best=null,bd=Infinity;
  for(const v of Viewer.views.values()){
    if(!v.visible) continue;
    const r=v.wrap.getBoundingClientRect();
    const dy=cy<r.top?r.top-cy:cy>r.bottom?cy-r.bottom:0;
    const dx=cx<r.left?r.left-cx:cx>r.right?cx-r.right:0;
    if(dy*4+dx<bd){bd=dy*4+dx;best=v;}
  }
  return best?{v:best,...clientToNative(best,cx,cy)}:null;
}
const rerender=debounce(()=>{for(const v of Viewer.views.values()) if(v.visible) Render.want(v);},160);
function setZoom(z,o={}){
  if(!App.pages.length) return;
  z=clamp(z,ZMIN,ZMAX);
  if(o.live) Render.hold(220);
  const d=$('#desk'),r=d.getBoundingClientRect();
  const ax=o.at?o.at.x:r.left+d.clientWidth/2,ay=o.at?o.at.y:r.top+d.clientHeight/2;
  const anchor=o.anchor||(o.keep===false?null:nativeAt(ax,ay));
  App.z=z;App.zoomMode=o.mode||'custom';
  d.style.setProperty('--z',z);
  if(anchor){const c=nativeToClient(anchor.v,anchor.x,anchor.y);d.scrollLeft+=c.x-ax;d.scrollTop+=c.y-ay;}
  $('#z-val').textContent=Math.round(z/CSSU*100)+'%';
  rerender();
  bus.emit('zoom',z);
}
function fitZ(mode){
  const d=$('#desk'),p=App.pages[App.cur]||App.pages[0];
  if(!p) return App.z;
  const ds=dispSize(p),W=d.clientWidth-60,H=d.clientHeight-56;
  const fw=W/ds.w,fp=Math.min(fw,H/ds.h);
  if(mode==='width') return fw;
  if(mode==='page') return fp;
  if(mode==='actual') return CSSU;
  return Math.min(1.25*CSSU,ds.w<=ds.h?fw:fp);
}
function applyFit(mode){setZoom(fitZ(mode),{mode,keep:mode!=='page'});if(mode==='page') goToPage(App.cur);}
function zoomStep(dir,at){
  const pct=App.z/CSSU*100;
  let t=dir>0?ZSTEPS.find(s=>s>pct+0.5):[...ZSTEPS].reverse().find(s=>s<pct-0.5);
  if(t==null) t=dir>0?ZSTEPS[ZSTEPS.length-1]:ZSTEPS[0];
  setZoom(t/100*CSSU,{at});
}
function zoomMenu(btn){
  const pct=Math.round(App.z/CSSU*100);
  Menu.open(btn,[
    {label:'Fit width',icon:'fitW',kbd:MOD+'2',run:()=>applyFit('width')},
    {label:'Fit page',icon:'fitP',kbd:MOD+'0',run:()=>applyFit('page')},
    {label:'Actual size',icon:'actual',kbd:MOD+'1',run:()=>applyFit('actual')},
    '-',
    ...[50,75,100,125,150,200,300,400].map(s=>({label:s+'%',checked:pct===s,run:()=>setZoom(s/100*CSSU)}))
  ]);
}

/* Panning shared by the Hand tool, Space-drag and middle-click */
function suppressClick(){
  const f=ev=>{ev.stopPropagation();ev.preventDefault();};
  window.addEventListener('click',f,{capture:true,once:true});
  setTimeout(()=>window.removeEventListener('click',f,true),60);
}
function startPan(e){
  const d=$('#desk'),sx=d.scrollLeft,sy=d.scrollTop,x0=e.clientX,y0=e.clientY;
  let moved=false;
  try{d.setPointerCapture(e.pointerId);}catch(_){}
  d.classList.add('panning');
  const id=e.pointerId;/* only the pointer that started the pan moves it */
  const move=ev=>{if(ev.pointerId!==id) return;const dx=ev.clientX-x0,dy=ev.clientY-y0;if(Math.abs(dx)+Math.abs(dy)>3) moved=true;d.scrollLeft=sx-dx;d.scrollTop=sy-dy;};
  const up=ev=>{if(ev&&ev.pointerId!==id) return;d.classList.remove('panning');d.removeEventListener('pointermove',move);d.removeEventListener('pointerup',up);d.removeEventListener('pointercancel',up);if(moved) suppressClick();};
  d.addEventListener('pointermove',move);d.addEventListener('pointerup',up);d.addEventListener('pointercancel',up);
  return up;/* ends the pan early */
}
function hitPage(e){
  const w=e.target.closest?.('#pages .pw');
  if(!w||!w._v) return null;
  const v=w._v;
  return {v,p:v.p,...clientToNative(v,e.clientX,e.clientY)};
}
