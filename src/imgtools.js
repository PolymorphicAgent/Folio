
/* ===== Stage 2a part 2: image tools ===== */
Object.assign(ICONS,{
  crop:'<path d="M6.5 2.5v13.5a1.5 1.5 0 0 0 1.5 1.5h13.5"/><path d="M2.5 6.5h13.5A1.5 1.5 0 0 1 17.5 8v13.5"/>',
  replace:'<path d="M4.5 10a7.5 7.5 0 0 1 13.3-3.6l1.7 2.1"/><path d="M19.5 4v4.5H15"/><path d="M19.5 14a7.5 7.5 0 0 1-13.3 3.6l-1.7-2.1"/><path d="M4.5 20v-4.5H9"/>',
  flipH:'<path d="M12 3.5v17" stroke-dasharray="2 2.5"/><path d="M9 7.5 4 16.5h5zM15 7.5l5 9h-5z"/>',
  flipV:'<path d="M3.5 12h17" stroke-dasharray="2 2.5"/><path d="M7.5 9 16.5 4v5zM7.5 15l9 5v-5z"/>',
  link:'<path d="M10 14l4-4"/><path d="M11 7l1.4-1.4a3.6 3.6 0 0 1 5 5L16 12M13 17l-1.4 1.4a3.6 3.6 0 0 1-5-5L8 12"/>',
  unlink:'<path d="M11 7l1.4-1.4a3.6 3.6 0 0 1 5 5L16 12M13 17l-1.4 1.4a3.6 3.6 0 0 1-5-5L8 12"/>',
  alL:'<path d="M4.5 3.5v17"/><rect x="7.5" y="6.5" width="11" height="4" rx="1"/><rect x="7.5" y="13.5" width="6.5" height="4" rx="1"/>',
  alC:'<path d="M12 3.5v17"/><rect x="6" y="6.5" width="12" height="4" rx="1"/><rect x="8.5" y="13.5" width="7" height="4" rx="1"/>',
  alR:'<path d="M19.5 3.5v17"/><rect x="5.5" y="6.5" width="11" height="4" rx="1"/><rect x="10" y="13.5" width="6.5" height="4" rx="1"/>',
  alT:'<path d="M3.5 4.5h17"/><rect x="6.5" y="7.5" width="4" height="11" rx="1"/><rect x="13.5" y="7.5" width="4" height="6.5" rx="1"/>',
  alM:'<path d="M3.5 12h17"/><rect x="6.5" y="6" width="4" height="12" rx="1"/><rect x="13.5" y="8.5" width="4" height="7" rx="1"/>',
  alB:'<path d="M3.5 19.5h17"/><rect x="6.5" y="5.5" width="4" height="11" rx="1"/><rect x="13.5" y="10" width="4" height="6.5" rx="1"/>',
  disH:'<path d="M4.5 3.5v17M19.5 3.5v17"/><rect x="9.5" y="7" width="5" height="10" rx="1"/>',
  disV:'<path d="M3.5 4.5h17M3.5 19.5h17"/><rect x="7" y="9.5" width="10" height="5" rx="1"/>',
  front:'<rect x="3.5" y="3.5" width="10" height="10" rx="1.5"/><rect x="10.5" y="10.5" width="10" height="10" rx="1.5" fill="currentColor"/>',
  back:'<rect x="10.5" y="10.5" width="10" height="10" rx="1.5"/><rect x="3.5" y="3.5" width="10" height="10" rx="1.5" fill="currentColor"/>',
  forward:'<rect x="3.5" y="9.5" width="10" height="10" rx="1.5"/><rect x="8.5" y="6.5" width="10" height="10" rx="1.5" fill="currentColor"/><path d="M17.5 2.5h4v4"/>',
  backward:'<rect x="8.5" y="6.5" width="10" height="10" rx="1.5"/><rect x="3.5" y="9.5" width="10" height="10" rx="1.5" fill="currentColor"/><path d="M17.5 21.5h4v-4"/>',
  warn:'<path d="M12 4 2.8 19.5h18.4z"/><path d="M12 10v4.5M12 17.2v.01"/>'
});
Object.assign(ObjTypes.image,{label:'image',keepAspect:()=>true,freeEdges:true,dbl:()=>Crop.start()});

/* ===== Modes: one temporary editing mode at a time (crop now; text editing in 2b) ===== */
const Mode={
  cur:null,
  set(m){if(this.cur&&this.cur!==m) this.cur.commit?.();this.cur=m;Overlay.barKey='';Overlay.update();},
  clear(m){if(this.cur===m){this.cur=null;Overlay.custom=null;Overlay.barKey='';Overlay.update();}}
};
let dblAt=0;
Hooks.objDbl=()=>{
  const now=performance.now();
  if(now-dblAt<500||App.tool!=='select') return;
  dblAt=now;
  if(Mode.cur){Mode.cur.enter?.();return;}
  const o=Sel.objs()[0];
  if(Sel.ids.size===1&&o){Drag.abort();ObjTypes[o.type]?.dbl?.(o,Sel.p);}
};
Hooks.escapeFirst=()=>{
  if(Mode.cur){Mode.cur.esc();return true;}
  if(App.tool==='image'&&(Place.a||Place.q.length)){Place.cancel();setTool('select');return true;}
  return false;
};
Hooks.selectDown=(e,hit)=>!!Mode.cur?.down?.(e,hit);
Hooks.overlayDown=e=>!!Mode.cur?.overlayDown?.(e);
Hooks.barKey=()=>Mode.cur?.key||'';
Hooks.barCustom=(b,btn)=>!!Mode.cur?.bar?.(b,btn);
Hooks.selChange=()=>Mode.cur?.selChange?.();
Hooks.selectLeave=()=>Mode.cur?.commit?.();
Hooks.beforeStep=()=>Mode.cur?.commit?.();
{
  const undo=Keys.m.get('mod+z').fn;
  Keys.bind('mod+z',e=>{if(Mode.cur){Mode.cur.esc();return;}return undo(e);});
  for(const k of [...ARROWS,...ARROWS.map(k=>'shift+'+k)]){
    const prev=Keys.m.get(k).fn;
    Keys.bind(k,e=>{
      if(Mode.cur?.arrow){const s=e.shiftKey?10:1,d={ArrowLeft:[-s,0],ArrowRight:[s,0],ArrowUp:[0,-s],ArrowDown:[0,s]}[e.key];Mode.cur.arrow(d[0],d[1]);return;}
      return prev(e);
    });
  }
}
Keys.bind('enter',()=>{if(Mode.cur?.enter){Mode.cur.enter();return;}return false;});

/* ===== Loading and placing images ===== */
const IMG_ACCEPT='image/*,.heic,.heif,.avif,.svg';
const IMG_EXT=/\.(jpe?g|jfif|png|gif|webp|bmp|svg|heic|heif|avif|tiff?)$/i;
const isImgFile=f=>/^image\//.test(f.type||'')||IMG_EXT.test(f.name||'');
function pickImages(multiple){
  return new Promise(res=>{
    const inp=h('input',{type:'file',accept:IMG_ACCEPT,multiple:multiple||null,hidden:true});
    let done=false;
    const fin=v=>{if(done) return;done=true;inp.remove();res(v);};
    inp.addEventListener('change',()=>fin([...inp.files]));
    inp.addEventListener('cancel',()=>fin([]));
    document.body.append(inp);
    inp.click();
  });
}
async function loadImages(files){
  const out=[];
  Busy.start(files.length>1?`Reading ${files.length} images`:`Reading ${files[0].name}`);
  try{
    for(const f of files){
      try{out.push(await Img.load(f));}
      catch(e){toast(e?.message&&e.message!=='decode'?e.message:`${f.name} couldn't be read.`,{kind:'err'});}
    }
  }finally{Busy.end();}
  return out;
}
function noteToast(list){
  const n=list.filter(a=>a.note);
  if(n.length===1) toast(`${n[0].name}: ${n[0].note}`,{ms:6000});
  else if(n.length>1) toast(`${n.length} images were adjusted on import. Select one to see what changed.`,{ms:6000});
}
/* Natural size from the file's resolution, capped at 60% of the page */
function natSize(a,p){
  /* an SVG is rasterized at 3000 px, so its dpi is above 1200 when it is under 240 px wide: its own size (0.75 pt per px) is exact */
  const svg=a.dpi>0&&/^Converted from SVG/.test(a.note||''),d=dispSize(p),dpi=svg||(a.dpi>=72&&a.dpi<=1200)?a.dpi:96,w=a.w*72/dpi,hh=a.h*72/dpi,k=Math.min(1,d.w*0.6/w,d.h*0.6/hh);
  return {w:w*k,h:hh*k};
}
function viewCenter(p){
  const v=viewOf(p),c=cropOf(p),fb={x:c.x+c.w/2,y:c.y+c.h/2};
  if(!v) return fb;
  const r=v.wrap.getBoundingClientRect(),d=$('#desk').getBoundingClientRect();
  const x1=Math.max(r.left,d.left),x2=Math.min(r.right,d.right),y1=Math.max(r.top,d.top),y2=Math.min(r.bottom,d.bottom);
  return x2>x1&&y2>y1?clientToNative(v,(x1+x2)/2,(y1+y2)/2):fb;
}
/* Placed upright as the user sees the page, even on rotated pages */
function placeImage(p,a,c,size,opt){
  const sz=size||natSize(a,p),R=rotOf(p);
  const o={id:uid('o'),type:'image',asset:Img.adopt(a),x:c.x-sz.w/2,y:c.y-sz.h/2,w:sz.w,h:sz.h,rot:R?360-R:0};
  if(!opt||opt.clamp!==false) keepInside(o,p);
  p.objs.push(o);
  return o;
}
function placeMany(assets,at){
  /* the page may have been deleted or replaced (undo) while the images loaded: use its current self, or the current page */
  const live=at?.p&&App.pages.find(q=>q.id===at.p.id);
  if(at&&!live) at=null;
  const p=live||App.pages[App.cur];
  if(!p||!assets.length) return;
  History.push(assets.length>1?`Add ${assets.length} images`:'Add image');
  const base=at?{x:at.x,y:at.y}:viewCenter(p),ids=[];
  const made=assets.map((a,k)=>placeImage(p,a,{x:base.x+k*16,y:base.y+k*16},null,{clamp:false}));
  const kk=keepInsideAll(made,cropOf(p));/* the staggered pictures keep their shape at an edge */
  for(const o of made){o.x+=kk.dx;o.y+=kk.dy;ids.push(o.id);}
  markDirty();Viewer.refresh(p);
  if(App.tool!=='select') setTool('select');
  Sel.set(p.id,ids);
  noteToast(assets);
}
/* The first picture of a clipboard item as a File named like a pasted screenshot, or null */
async function clipItemImage(it){
  const t=it.types.find(x=>x.startsWith('image/'));
  if(!t) return null;
  const b=await it.getType(t);
  return new File([b],'Pasted image.'+(t.split('/')[1]||'png').replace('jpeg','jpg'),{type:t});
}
async function pasteSystem(at){
  try{
    for(const it of await navigator.clipboard.read()){
      const f=await clipItemImage(it);
      if(!f) continue;
      const as=await loadImages([f]);
      if(as.length) placeMany(as,at);
      return;
    }
    toast('There’s no image on the clipboard.');
  }catch(e){toast(`Press ${MOD}V to paste an image.`);}
}

/* ===== Image tool: pick files, then click to place or drag to size ===== */
const Place={
  q:[],a:null,ghost:null,drag:false,
  async pick(at){
    const files=await pickImages(!at);
    if(!files.length){if(App.tool==='image'&&!this.a) setTool('select');return;}
    const as=await loadImages(files);
    if(!as.length){if(App.tool==='image'&&!this.a) setTool('select');return;}
    if(at){placeMany(as,at);return;}
    if(App.tool!=='image'){as.forEach(a=>Img.discard(a));return;}
    if(matchMedia('(hover:none)').matches){placeMany(as,null);return;}
    this.q=as;this.next();
  },
  next(){
    this.a=this.q.shift()||null;
    if(!this.a){this.hideGhost();status('');return false;}
    if(!this.ghost){this.ghost=h('div','place-ghost',h('img',{alt:''}));document.body.append(this.ghost);}
    this.ghost.firstChild.src=this.a.url;
    status(`Click to place ${this.a.name}, or drag to set its size${this.q.length?` (${this.q.length} more after this)`:''}. Esc cancels.`);
    return true;
  },
  cancel(){
    for(const a of [this.a,...this.q]) if(a) Img.discard(a);
    this.a=null;this.q=[];this.hideGhost();status('');
  },
  hideGhost(){if(this.ghost) this.ghost.style.display='none';},
  hover(e){
    if(!this.a||this.drag) return;
    const hit=pageAtPoint(e.clientX,e.clientY);
    if(!hit){this.hideGhost();return;}
    const s=natSize(this.a,hit.p),W=s.w*App.z,H=s.h*App.z;
    Object.assign(this.ghost.style,{display:'block',left:e.clientX-W/2+'px',top:e.clientY-H/2+'px',width:W+'px',height:H+'px'});
  },
  down(e,hit){
    if(e.button!==0) return;
    if(!this.a){if(hit){e.preventDefault();this.pick({p:hit.p,x:hit.x,y:hit.y});}return;}
    if(!hit) return;
    e.preventDefault();
    const a=this.a,v=hit.v,p=hit.p,pin=pinAt(v,e),ar=a.w/a.h;
    let rect=null,x0=e.clientX,y0=e.clientY;
    this.drag=true;
    Drag.track(e,ev=>{({x:x0,y:y0}=pin());
      let w=Math.abs(ev.clientX-x0),hh=Math.abs(ev.clientY-y0);
      if(!rect&&Math.hypot(w,hh)<5) return;
      if(!ev.shiftKey){if(w/ar>hh) hh=w/ar;else w=hh*ar;}
      rect={L:ev.clientX<x0?x0-w:x0,T:ev.clientY<y0?y0-hh:y0,w,h:hh};
      Object.assign(this.ghost.style,{display:'block',left:rect.L+'px',top:rect.T+'px',width:w+'px',height:hh+'px'});
      Readout.show(ev,Units.size(w/App.z,hh/App.z));
    },()=>{
      this.drag=false;Readout.hide();
      if(!App.pages.includes(p)) return;
      History.push('Add image');
      const o=rect&&rect.w>6&&rect.h>6
        ?placeImage(p,a,clientToNative(v,rect.L+rect.w/2,rect.T+rect.h/2),{w:rect.w/App.z,h:rect.h/App.z})
        :placeImage(p,a,{x:hit.x,y:hit.y});
      markDirty();Viewer.refresh(p);noteToast([a]);
      if(!this.next()){setTool('select');Sel.set(p.id,[o.id]);}
      else this.hideGhost();
    },()=>{this.drag=false;Readout.hide();this.hideGhost();});
  }
};
Tools.add({id:'image',label:'Image',icon:'image',key:'i',
  enter(){if(!Place.a) Place.pick();},
  leave(){Place.cancel();},
  hover(e){Place.hover(e);},
  down(e,hit){Place.down(e,hit);}
});
group('edit').items.push('image');
group('edit').note='Text editing arrives in stage 2b.';

/* The page is found by id: an Undo or Redo while the images decode replaced the page objects; a page that is really gone frees them */
function dropImages(files,hit){
  return loadImages(files).then(as=>{
    if(!as.length) return;
    if(App.pages.some(q=>q.id===hit.p.id)) placeMany(as,{p:hit.p,x:hit.x,y:hit.y});
    else as.forEach(a=>Img.discard(a));
  });
}
/* Drop images straight onto a page (anywhere else still offers inserting pages) */
Drops.push((files,e)=>{
  if(!App.pages.length||!files.length||!files.every(isImgFile)) return false;
  const hit=pageAtPoint(e.clientX,e.clientY);
  if(!hit) return false;
  dropImages(files,hit);
  return true;
});
/* Paste screenshots and copied images onto the current page */
Hooks.paste=(e,c)=>{
  const files=[...(e.clipboardData?.files||[])].filter(isImgFile);
  if(!files.length) return false;
  e.preventDefault();
  const named=files.map((f,i)=>f.name&&f.name!=='image.png'?f:new File([f],`Pasted image${files.length>1?' '+(i+1):''}.${(f.type.split('/')[1]||'png').replace('jpeg','jpg')}`,{type:f.type}));
  const spot=c?pastePlace(c.at):null;/* the place and the step are settled now, before the pictures decode */
  loadImages(named).then(as=>{if(as.length) placeMany(as,spot);});
  return true;
};
Hooks.pageMenu=(L,hit)=>{
  const at={p:hit.p,x:hit.x,y:hit.y};
  if(navigator.clipboard?.read) L.splice(1,0,{label:'Paste image',run:()=>pasteSystem(at)});
  L.push('-',{label:'Add image here…',run:()=>Place.pick(at)});
};

/* ===== Image operations ===== */
async function replaceImage(){
  const p=Sel.p,o=Sel.objs()[0];
  if(!p||!o||o.type!=='image'||Sel.ids.size!==1) return;
  if(o.locked){flash('This image is locked');return;}
  const files=await pickImages(false);
  if(!files.length) return;
  const as=await loadImages(files.slice(0,1)),a=as[0];
  if(!a) return;
  if(!App.pages.includes(p)||!p.objs.includes(o)){Img.discard(a);return;}
  History.push('Replace image');
  const cx=o.x+o.w/2,cy=o.y+o.h/2,ar=a.w/a.h;
  let w=o.w,hh=w/ar;
  if(hh>o.h){hh=o.h;w=hh*ar;}
  Object.assign(o,{asset:Img.adopt(a),w,h:hh,x:cx-w/2,y:cy-hh/2});
  delete o.crop;delete o.flipH;delete o.flipV;
  objsChanged(p);Inspector.render();noteToast([a]);
}
function flipSel(axis){
  const p=Sel.p,items=Sel.objs().filter(o=>!o.locked&&o.type==='image');
  if(!p||!items.length) return;
  History.push(axis==='h'?'Flip horizontally':'Flip vertically');
  const k=axis==='h'?'flipH':'flipV';
  for(const o of items){if(o[k]) delete o[k];else o[k]=true;}
  objsChanged(p);
}
function rotSel(d){
  const p=Sel.p,items=Sel.objs().filter(o=>movable(o)&&!ObjTypes[o.type]?.noRotate);
  if(!p||!items.length){if(Sel.objs().some(o=>o.locked)) flash('This object is locked');return;}
  History.push(d>0?'Rotate right':'Rotate left');
  for(const o of items) o.rot=normDeg((o.rot||0)+d);
  objsChanged(p);
}
/* Full (uncropped) image frame of an image object, in page units */
function fullImg(o){
  const c=o.crop||{x:0,y:0,w:1,h:1},FW=o.w/c.w,FH=o.h/c.h,fx=c.x*FW,fy=c.y*FH;
  const lx=fx+o.w/2-FW/2,ly=fy+o.h/2-FH/2,[ox,oy]=rotVec(o.flipH?-lx:lx,o.flipV?-ly:ly,o.rot||0);
  return {FW,FH,fx,fy,G:{x:o.x+o.w/2-ox,y:o.y+o.h/2-oy}};
}
function resetCrop(){
  const p=Sel.p,o=Sel.objs()[0];
  if(!p||!o?.crop||o.locked) return;
  const F=fullImg(o);
  History.push('Reset crop');
  Object.assign(o,{w:F.FW,h:F.FH,x:F.G.x-F.FW/2,y:F.G.y-F.FH/2});
  delete o.crop;
  objsChanged(p);Inspector.render();
}
BarHooks.push((b,btn,items,p,one)=>{
  if(one?.type!=='image') return;
  b.append(btn('crop','Crop',()=>Crop.start()),btn('replace','Replace image',replaceImage),btn('rotR','Rotate 90° right',()=>rotSel(90)));
});
MenuHooks.push((L,items,p,locked)=>{
  const one=items.length===1?items[0]:null,imgs=items.filter(o=>o.type==='image'),X=[];
  if(one?.type==='image'){
    X.push({label:'Crop',disabled:locked,run:()=>Crop.start()});
    if(one.crop) X.push({label:'Reset crop',disabled:locked,run:resetCrop});
    X.push({label:'Replace image…',disabled:locked,run:replaceImage});
  }
  if(imgs.length) X.push({label:'Flip horizontally',disabled:locked,run:()=>flipSel('h')},{label:'Flip vertically',disabled:locked,run:()=>flipSel('v')});
  X.push({label:'Rotate 90° right',disabled:locked,run:()=>rotSel(90)},{label:'Rotate 90° left',disabled:locked,run:()=>rotSel(-90)},
    {label:'Properties',run:()=>Layout.insp(true)});
  L.push('-',...X);
});

/* ===== Crop mode: drag edges to crop, drag the image to reposition it under the frame =====
   Works in "image space": unrotated, unflipped page units measured from the full image's top-left. */
const RATIOS=[['free','Free'],['orig','Original'],['1','Square'],['1.3333','4:3'],['0.75','3:4'],['1.7778','16:9'],['0.5625','9:16']];
const Crop={
  on:null,key:'crop',rk:'free',r:0,els:null,
  init(){
    const gimg=h('img',{alt:'',draggable:'false'}),ghost=h('div',{class:'cr-ghost','data-c':'pan',hidden:true},gimg);
    const fimg=h('img',{alt:'',draggable:'false'}),fl=h('div','fl',fimg);
    const frame=h('div',{class:'cr-frame','data-c':'pan',hidden:true},fl,h('div','cr-g1'),h('div','cr-g2'));
    const hs={};
    for(const k of ['nw','n','ne','e','se','s','sw','w']){hs[k]=h('i',{class:'cr-h','data-c':k});frame.append(hs[k]);}
    Overlay.root.insertBefore(ghost,Overlay.box);Overlay.root.insertBefore(frame,Overlay.box);
    this.els={ghost,gimg,frame,fimg,fl,hs};
  },
  start(){
    if(Mode.cur===this) return;
    const p=Sel.p,o=Sel.objs()[0];
    if(!p||!o||o.type!=='image'||Sel.ids.size!==1) return;
    if(o.locked){flash('This image is locked');return;}
    const a=App.assets.get(o.asset);
    if(!a) return;
    if(App.tool!=='select') setTool('select');
    if(!this.els) this.init();
    Drag.abort();
    History.push('Crop image');
    const F=fullImg(o);
    this.on={p,o,FW:F.FW,FH:F.FH,fx:F.fx,fy:F.fy,fw:o.w,fh:o.h,G:F.G,fH:!!o.flipH,fV:!!o.flipV,orig:{x:o.x,y:o.y,w:o.w,h:o.h,crop:o.crop?{...o.crop}:null},hist:History.undo.at(-1)};/* this crop's own undo entry */
    this.rk='free';this.r=0;
    this.els.gimg.src=this.els.fimg.src=a.url;
    Overlay.custom=v=>this.draw(v);
    Mode.set(this);
    status('Drag the handles to crop, or drag the image to reposition it. Enter applies, Esc cancels.');
  },
  toL(ev){
    const S=this.on,P=clientToNative(viewOf(S.p),ev.clientX,ev.clientY);
    let [lx,ly]=rotVec(P.x-S.G.x,P.y-S.G.y,-(S.o.rot||0));
    if(S.fH) lx=-lx;
    if(S.fV) ly=-ly;
    return {x:lx+S.FW/2,y:ly+S.FH/2};
  },
  recenter(C){
    const S=this.on,lx=S.fx+S.fw/2-S.FW/2,ly=S.fy+S.fh/2-S.FH/2,[ox,oy]=rotVec(S.fH?-lx:lx,S.fV?-ly:ly,S.o.rot||0);
    S.G={x:C.x-ox,y:C.y-oy};
  },
  apply(){
    const S=this.on,o=S.o,lx=S.fx+S.fw/2-S.FW/2,ly=S.fy+S.fh/2-S.FH/2,[ox,oy]=rotVec(S.fH?-lx:lx,S.fV?-ly:ly,o.rot||0);
    o.crop={x:S.fx/S.FW,y:S.fy/S.FH,w:S.fw/S.FW,h:S.fh/S.FH};
    o.w=S.fw;o.h=S.fh;o.x=S.G.x+ox-S.fw/2;o.y=S.G.y+oy-S.fh/2;
    paintObj(viewOf(S.p),o);Overlay.now();
  },
  setRatio(k){
    const S=this.on;
    this.rk=k;this.r=k==='free'?0:k==='orig'?S.FW/S.FH:+k;
    if(!this.r) return;
    let w=S.fw,hh=S.fh;
    if(w/hh>this.r) w=hh*this.r;else hh=w/this.r;
    const cx=S.fx+S.fw/2,cy=S.fy+S.fh/2;
    S.fx=cx-w/2;S.fy=cy-hh/2;S.fw=w;S.fh=hh;
    this.apply();
  },
  fitRatio(k,st,x1,y1,x2,y2,r){
    const S=this.on,ex=/[ew]/.test(k),ey=/[ns]/.test(k);
    if(ex&&ey){
      let w=x2-x1,hh=y2-y1;
      if(w/hh>r) w=hh*r;else hh=w/r;
      const mw=k.includes('w')?st.x2:S.FW-st.x1,mh=k.includes('n')?st.y2:S.FH-st.y1,s=Math.min(1,mw/w,mh/hh);
      w*=s;hh*=s;
      if(k.includes('w')){x2=st.x2;x1=x2-w;}else{x1=st.x1;x2=x1+w;}
      if(k.includes('n')){y2=st.y2;y1=y2-hh;}else{y1=st.y1;y2=y1+hh;}
    }else if(ex){
      let w=x2-x1,hh=w/r;
      const cy=(st.y1+st.y2)/2,mh=2*Math.min(cy,S.FH-cy);
      if(hh>mh){hh=mh;w=hh*r;if(k.includes('w')) x1=x2-w;else x2=x1+w;}
      y1=cy-hh/2;y2=cy+hh/2;
    }else{
      let hh=y2-y1,w=hh*r;
      const cx=(st.x1+st.x2)/2,mw=2*Math.min(cx,S.FW-cx);
      if(w>mw){w=mw;hh=w/r;if(k.includes('n')) y1=y2-hh;else y2=y1+hh;}
      x1=cx-w/2;x2=cx+w/2;
    }
    return [x1,y1,x2,y2];
  },
  handle(e,k0){
    const S=this.on;
    let k=k0;
    if(S.fH) k=k.replace(/[ew]/,m=>m==='e'?'w':'e');
    if(S.fV) k=k.replace(/[ns]/,m=>m==='n'?'s':'n');
    const st={x1:S.fx,y1:S.fy,x2:S.fx+S.fw,y2:S.fy+S.fh},MIN=10/App.z;
    Overlay.dragging=true;
    Drag.track(e,ev=>{
      const L=this.toL(ev);
      let x1=st.x1,y1=st.y1,x2=st.x2,y2=st.y2;
      if(k.includes('w')) x1=clamp(L.x,0,x2-MIN);
      if(k.includes('e')) x2=clamp(L.x,x1+MIN,S.FW);
      if(k.includes('n')) y1=clamp(L.y,0,y2-MIN);
      if(k.includes('s')) y2=clamp(L.y,y1+MIN,S.FH);
      const r=this.r||(ev.shiftKey?(st.x2-st.x1)/(st.y2-st.y1):0);
      if(r) [x1,y1,x2,y2]=this.fitRatio(k,st,x1,y1,x2,y2,r);
      S.fx=x1;S.fy=y1;S.fw=x2-x1;S.fh=y2-y1;
      this.apply();Readout.show(ev,Units.size(S.fw,S.fh));
    },()=>{Overlay.dragging=false;Readout.hide();Overlay.update();},
    ()=>{Overlay.dragging=false;Readout.hide();if(this.on!==S) return;S.fx=st.x1;S.fy=st.y1;S.fw=st.x2-st.x1;S.fh=st.y2-st.y1;this.apply();});
  },
  pan(e){
    const S=this.on,o=S.o,v=viewOf(S.p),C={x:o.x+o.w/2,y:o.y+o.h/2},P0=clientToNative(v,e.clientX,e.clientY),st={fx:S.fx,fy:S.fy,G:S.G};
    Overlay.dragging=true;
    Drag.track(e,ev=>{
      const P=clientToNative(v,ev.clientX,ev.clientY);
      let [dx,dy]=rotVec(P.x-P0.x,P.y-P0.y,-(o.rot||0));
      if(S.fH) dx=-dx;
      if(S.fV) dy=-dy;
      S.fx=clamp(st.fx-dx,0,S.FW-S.fw);S.fy=clamp(st.fy-dy,0,S.FH-S.fh);
      this.recenter(C);this.apply();
    },()=>{Overlay.dragging=false;Overlay.update();},
    ()=>{Overlay.dragging=false;if(this.on!==S) return;S.fx=st.fx;S.fy=st.fy;S.G=st.G;this.apply();});
  },
  arrow(dx,dy){
    const S=this.on,o=S.o,C={x:o.x+o.w/2,y:o.y+o.h/2},[nx,ny]=rotVec(dx,dy,-rotOf(S.p));
    let [lx,ly]=rotVec(nx,ny,-(o.rot||0));
    if(S.fH) lx=-lx;
    if(S.fV) ly=-ly;
    S.fx=clamp(S.fx-lx,0,S.FW-S.fw);S.fy=clamp(S.fy-ly,0,S.FH-S.fh);
    this.recenter(C);this.apply();
  },
  reset(){
    const S=this.on;
    S.fx=0;S.fy=0;S.fw=S.FW;S.fh=S.FH;this.rk='free';this.r=0;
    this.apply();Overlay.barKey='';Overlay.update();
  },
  done(opt){
    const S=this.on;
    if(!S) return;
    const o=S.o,c=o.crop,O=S.orig;
    if(c&&c.x<1e-4&&c.y<1e-4&&c.w>0.9999&&c.h>0.9999) delete o.crop;
    const same=['x','y','w','h'].every(k=>Math.abs(o[k]-O[k])<1e-6)&&JSON.stringify(o.crop||null)===JSON.stringify(O.crop);
    this.exit();
    if(same){
      /* an Inspector change during the crop pushed its own entry on top: remove only the crop's */
      if(!History.drop(S.hist)){const i=History.undo.indexOf(S.hist);if(i>=0){History.undo.splice(i,1);History.ui();}}
    }
    else{markDirty();Viewer.refresh(S.p);bus.emit('geom');}
    if(opt&&opt.keepPanel) this.laterRender();else Inspector.render();
  },
  /* one full Inspector render once focus has left the panel and no pointer is down (so 'Reset crop' appears without pulling a field or slider out from under the user; a slider that took no focus is still held by its pointer) */
  laterRender(){
    if(this.lr) return;
    this.lr=true;
    const D=document,W=window,ev=['focusout','pointerup','pointercancel'],
      idle=()=>{const b=$('#insp-body');return !Crop.ptrs.size&&!(b&&b.contains(D.activeElement));},
      fin=()=>{for(const e of ev) D.removeEventListener(e,chk);W.removeEventListener('blur',chk);this.lr=false;Inspector.render();},
      chk=()=>setTimeout(()=>{if(this.lr&&idle()) fin();},0);
    for(const e of ev) D.addEventListener(e,chk);
    W.addEventListener('blur',chk);
    setTimeout(()=>{if(this.lr&&idle()) fin();},0);
  },
  cancel(){
    const S=this.on;
    if(!S) return;
    this.exit();
    if(History.revert(S.hist)) return;
    /* the Inspector pushed an entry meanwhile: undo only the crop, keep that change undoable */
    const o=S.o,O=S.orig,i=History.undo.indexOf(S.hist);
    Object.assign(o,{x:O.x,y:O.y,w:O.w,h:O.h});
    if(O.crop) o.crop={...O.crop};else delete o.crop;
    if(i>=0){History.undo.splice(i,1);History.ui();}
    objsChanged(S.p);
  },
  exit(){
    const E=this.els;
    if(E) E.ghost.hidden=E.frame.hidden=true;
    this.on=null;Overlay.dragging=false;
    Mode.clear(this);status('');Readout.hide();
  },
  draw(v){
    const S=this.on,E=this.els;
    if(!S||!E) return;
    const z=App.z,o=S.o,ang=rotOf(S.p)+(o.rot||0),g=deskPt(v,S.G.x,S.G.y),f=deskPt(v,o.x+o.w/2,o.y+o.h/2),W=o.w*z,H=o.h*z;
    Object.assign(E.ghost.style,{left:(g.x-S.FW*z/2)+'px',top:(g.y-S.FH*z/2)+'px',width:S.FW*z+'px',height:S.FH*z+'px',
      transform:`rotate(${ang}deg) scale(${S.fH?-1:1},${S.fV?-1:1})`});
    Object.assign(E.frame.style,{left:(f.x-W/2)+'px',top:(f.y-H/2)+'px',width:W+'px',height:H+'px',transform:`rotate(${ang}deg)`});
    E.fl.style.transform=S.fH||S.fV?`scale(${S.fH?-1:1},${S.fV?-1:1})`:'';
    Object.assign(E.fimg.style,{left:(-S.fx*z)+'px',top:(-S.fy*z)+'px',width:S.FW*z+'px',height:S.FH*z+'px'});
    for(const k in E.hs) E.hs[k].style.cursor=cursorFor(k,ang);
    E.ghost.hidden=E.frame.hidden=false;
    Overlay.placeBar(f,W,H,ang,true);
  },
  bar(b,btn){
    const sel=h('select',{class:'field','aria-label':'Aspect ratio',title:'Aspect ratio'},...RATIOS.map(([k,l])=>h('option',{value:k,selected:this.rk===k},l)));
    sel.addEventListener('change',()=>this.setRatio(sel.value));
    b.append(sel,btn('','Reset crop',()=>this.reset(),'Reset'),btn('','Cancel',()=>this.cancel(),true),btn('check','Apply crop',()=>this.done(),'Done','pri'));
    return true;
  },
  esc(){this.cancel();},
  enter(){this.done();},
  commit(){this.done();},
  down(){this.done();return true;},
  overlayDown(e){
    const t=e.target.closest('[data-c]');
    if(t){e.preventDefault();if(t.dataset.c==='pan') this.pan(e);else this.handle(e,t.dataset.c);}
    return true;
  },
  selChange(){const S=this.on;if(S&&(Sel.page!==S.p.id||!Sel.ids.has(S.o.id))) this.done();}
};
/* the pointers now down (window capture, so nothing can stop it first); a release the page missed is dropped on the next event with no button, and on blur */
Crop.ptrs=new Set();
for(const [t,f] of [['pointerdown',e=>{if(e.buttons===0&&e.pointerType==='mouse') Crop.ptrs.delete(e.pointerId);else Crop.ptrs.add(e.pointerId);}],
  ['pointermove',e=>{if(e.buttons===0&&e.pointerType==='mouse') Crop.ptrs.delete(e.pointerId);}],
  ['pointerup',e=>Crop.ptrs.delete(e.pointerId)],['pointercancel',e=>Crop.ptrs.delete(e.pointerId)]]) window.addEventListener(t,f,true);
window.addEventListener('blur',()=>Crop.ptrs.clear());
/* any other change made during a crop (an Inspector flip, opacity, Replace, a typed size) applies the crop so far first (keeping the Inspector panel in place), so no later entry holds a half-made crop */
const push0=History.push;
History.push=function(label,o){if(Crop.on&&label!=='Crop image') Crop.done({keepPanel:true});return push0.call(this,label,o);};
bus.on('reset',()=>{if(Crop.on) Crop.exit();Place.cancel();});

Boot.push(()=>{
  const desk=$('#desk'),note=$('#dropnote');
  desk.addEventListener('pointerleave',()=>Place.hideGhost());
  /* Mouse double-click on the selected image (its second click lands on the selection box) */
  let ld={t:0,x:0,y:0};
  desk.addEventListener('pointerdown',e=>{
    if(e.pointerType==='touch'||e.button!==0) return;
    const now=performance.now(),dbl=now-ld.t<400&&Math.hypot(e.clientX-ld.x,e.clientY-ld.y)<6;
    ld=dbl?{t:0,x:0,y:0}:{t:now,x:e.clientX,y:e.clientY};
    if(!dbl||App.tool!=='select'||Sel.ids.size!==1||Mode.cur) return;
    const id=[...Sel.ids][0];
    if(e.target.closest('#selo .so-box')||e.target.closest('.ly-objs .ob')?.dataset.oid===id) Hooks.objDbl();
  },true);
  /* While dragging files: say what a drop will do, and highlight the target page */
  let tgt=null;
  const clear=()=>{tgt?.classList.remove('droptgt');tgt=null;};
  window.addEventListener('dragover',e=>{
    if(!App.pages.length||Dialog.stack.length||![...(e.dataTransfer?.types||[])].includes('Files')) return;
    const items=[...(e.dataTransfer.items||[])].filter(i=>i.kind==='file'),imgs=items.length>0&&items.every(i=>/^image\//.test(i.type));
    const hit=imgs?pageAtPoint(e.clientX,e.clientY):null,w=hit?hit.v.wrap:null;
    if(w!==tgt){clear();if(w){w.classList.add('droptgt');tgt=w;}}
    note.textContent=hit?`Drop to place on page ${App.pages.indexOf(hit.p)+1}`:'Drop PDFs or images to add them as pages';
  });
  window.addEventListener('drop',clear,true);
  window.addEventListener('dragend',clear);
  window.addEventListener('dragleave',e=>{if(!e.relatedTarget) clear();});
});
