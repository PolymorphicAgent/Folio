
/* ===== Stage 2a: object engine ===== */
Object.assign(ICONS,{
  undo:'<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
  redo:'<path d="M15 14l5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/>',
  lock:'<rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/>',
  unlock:'<rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8 10.5V8a4 4 0 0 1 7.7-1.6"/>',
  trash:'<path d="M4.5 6.5h15M9.5 6.5v-2h5v2M6.5 6.5l1 13h9l1-13M10 10.5v6M14 10.5v6"/>',
  dup:'<rect x="8.5" y="8.5" width="11" height="11" rx="2"/><path d="M15.5 8.5V6a1.5 1.5 0 0 0-1.5-1.5H6A1.5 1.5 0 0 0 4.5 6v8A1.5 1.5 0 0 0 6 15.5h2.5"/>'
});
const cap=s=>s.charAt(0).toUpperCase()+s.slice(1);
let flashT=0;
function flash(msg){status(msg);clearTimeout(flashT);flashT=setTimeout(()=>{if($('#status').textContent===msg) status('');},2400);}

/* ===== History: whole-document snapshots; unchanged pages share their JSON ===== */
const History={
  undo:[],redo:[],max:120,last:0,cache:new Map(),
  pagesSnap(){
    const out=[];
    for(const p of App.pages){
      const j=JSON.stringify(p),c=this.cache.get(p.id);
      if(c===j) out.push(c);else{this.cache.set(p.id,j);out.push(j);}
    }
    return out;
  },
  snap(label){return {label,pages:this.pagesSnap(),outline:JSON.stringify(App.outline),meta:JSON.stringify(App.meta),cur:App.cur,sel:Sel.page?{page:Sel.page,ids:[...Sel.ids]}:null};},
  push(label,o={}){
    const now=Date.now(),top=this.undo[this.undo.length-1];
    if(o.merge&&top&&top.label===label&&now-this.last<1200&&!this.redo.length){this.last=now;return;}
    const sn=this.snap(label);
    if(this.redo.length) sn.redoPrev=this.redo.slice();/* so a push that is dropped or reverted gives the redo stack back */
    this.undo.push(sn);
    if(this.undo.length>this.max) this.undo.shift();
    this.redo.length=0;this.last=now;this.ui();
  },
  restore(s){
    App.pages=s.pages.map(j=>JSON.parse(j));
    App.outline=JSON.parse(s.outline);App.meta=JSON.parse(s.meta);
    App.cur=clamp(s.cur,0,Math.max(0,App.pages.length-1));
    Viewer.build();Sel.restore(s.sel);bus.emit('restore');
  },
  step(from,to,verb){
    if(!from.length||Drag.cur) return;
    Hooks.beforeStep?.();
    /* the hook may have taken back the only entry (an unchanged crop or text edit) */
    if(!from.length) return;
    const s=from.pop();
    to.push(this.snap(s.label));
    this.restore(s);markDirty();this.ui();
    flash(`${verb} ${s.label.charAt(0).toLowerCase()+s.label.slice(1)}`);
  },
  undoNow(){this.step(this.undo,this.redo,'Undid');},
  redoNow(){this.step(this.redo,this.undo,'Redid');},
  /* revert and drop restore the redo stack in place (step holds that array while its beforeStep hook may call them) */
  /* revert and drop take an optional expected entry (the caller's own push) and act only while it is on top; they return whether they did */
  revert(e){if(e&&this.undo.at(-1)!==e) return false;const s=this.undo.pop();if(s){this.restore(s);if(s.redoPrev) this.redo.splice(0,this.redo.length,...s.redoPrev);this.ui();}return true;},
  /* takes back the last push when nothing changed after it (no restore needed) */
  drop(e){if(e&&this.undo.at(-1)!==e) return false;const s=this.undo.pop();if(s?.redoPrev) this.redo.splice(0,this.redo.length,...s.redoPrev);this.ui();return true;},
  clear(){this.undo=[];this.redo=[];this.cache.clear();this.ui();},
  ui(){
    const u=$('[data-act="undo"]'),r=$('[data-act="redo"]'),U=this.undo.at(-1),R=this.redo.at(-1);
    if(u){u.disabled=!U;u.title=U?`Undo ${U.label} (${MOD}Z)`:'Undo';}
    if(r){r.disabled=!R;r.title=R?`Redo ${R.label} (${isMac?'⇧⌘Z':'Ctrl+Y'})`:'Redo';}
  }
};
Hooks.beforeChange=(label,o)=>History.push(label,o);
Actions.add({id:'undo',label:'Undo',icon:'undo',on:()=>History.undo.length>0,run:()=>History.undoNow()});
Actions.add({id:'redo',label:'Redo',icon:'redo',on:()=>History.redo.length>0,run:()=>History.redoNow()});

/* ===== Geometry (native page units, top-left origin) ===== */
const D2R=Math.PI/180;
const normDeg=r=>Math.round((((r%360)+360)%360)*100)/100%360;
function objAABB(o){
  const r=(o.rot||0)*D2R,c=Math.abs(Math.cos(r)),s=Math.abs(Math.sin(r)),w=o.w*c+o.h*s,hh=o.w*s+o.h*c;
  return {x:o.x+o.w/2-w/2,y:o.y+o.h/2-hh/2,w,h:hh};
}
function unionAABB(list){
  let x1=Infinity,y1=Infinity,x2=-Infinity,y2=-Infinity;
  for(const o of list){const b=objAABB(o);x1=Math.min(x1,b.x);y1=Math.min(y1,b.y);x2=Math.max(x2,b.x+b.w);y2=Math.max(y2,b.y+b.h);}
  return {x:x1,y:y1,w:x2-x1,h:y2-y1};
}
/* Native point -> #desk content coordinates (the overlay scrolls with the pages) */
/* deskPt for many points: the page wrap's geometry is read once, so a loop that writes between its points doesn't force a layout for each */
function deskFn(v){
  const c=cropOf(v.p),z=App.z,w=v.wrap,R=rotOf(v.p),ox=w.offsetLeft+w.offsetWidth/2,oy=w.offsetTop+w.offsetHeight/2;
  return (x,y)=>{const [rx,ry]=rotVec((x-c.x-c.w/2)*z,(y-c.y-c.h/2)*z,R);return {x:ox+rx,y:oy+ry};};
}
function deskPt(v,x,y){return deskFn(v)(x,y);}
function pageAtPoint(x,y){
  for(const v of Viewer.views.values()){
    if(!v.visible) continue;
    const r=v.wrap.getBoundingClientRect();
    if(x>=r.left&&x<=r.right&&y>=r.top&&y<=r.bottom) return {v,p:v.p,...clientToNative(v,x,y)};
  }
  return null;
}
const viewOf=p=>p&&Viewer.views.get(p.id);
function paintObj(v,o){const el=v?.omap?.get(o.id);if(el) ObjTypes[o.type]?.paint(o,el,v);}
const objLabel=o=>{const L=ObjTypes[o.type]?.label;return (typeof L==='function'?L(o):L)||'object';};
const selectable=o=>!ObjTypes[o.type]?.noSelect;
/* Fixed objects (text markup) stay where their text is; they can be selected and deleted but not moved */
const movable=o=>!o.locked&&!ObjTypes[o.type]?.fixed;
/* ===== Paste placement (pure, unit-tested) ===== */
/* The shift that brings a group inside the crop c as one block (a group wider or taller than the crop is centred on that axis) */
function keepInsideAll(list,c){
  const U=unionAABB(list);
  return {
    dx:U.w<=c.w?clamp(U.x,c.x,c.x+c.w-U.w)-U.x:c.x+c.w/2-(U.x+U.w/2),
    dy:U.h<=c.h?clamp(U.y,c.y,c.y+c.h-U.h)-U.y:c.y+c.h/2-(U.y+U.h/2)
  };
}
/* The shift that puts the group's centre on pt */
function centerShift(list,pt){
  const U=unionAABB(list);
  return {dx:pt.x-(U.x+U.w/2),dy:pt.y-(U.y+U.h/2)};
}
/* Objects that never turn on their own (ObjTypes' noRotate types; written out because the unit harness has no ObjTypes) */
const NO_TURN=['measure','markup','link','note'];
/* Turn a group by dR degrees about ctr, as dragging it to a page turned differently does: each centre goes round ctr, and each object turns with it, except the types that keep rot 0 */
function turnGroup(list,dR,ctr){
  if(!dR) return;
  for(const o of list){
    const [dx,dy]=rotVec(o.x+o.w/2-ctr.x,o.y+o.h/2-ctr.y,dR);
    o.x=ctr.x+dx-o.w/2;o.y=ctr.y+dy-o.h/2;
    if(!NO_TURN.includes(o.type)) o.rot=normDeg((o.rot||0)+dR);
  }
}
/* A paste at the same point of the same page as the last one steps by 12n; tol is the pointer's wobble in points. Returns the step count and the mark to keep */
function pasteStep(last,pid,pt,tol){
  const same=!!last&&last.pid===pid&&Math.hypot(pt.x-last.x,pt.y-last.y)<=tol;
  const n=same?last.n+1:0;
  return {n,last:same?{...last,n}:{pid,x:pt.x,y:pt.y,n}};
}
/* ===== end of paste placement */
function keepInside(o,p){
  const s=keepInsideAll([o],cropOf(p));
  o.x+=s.dx;o.y+=s.dy;
}
function cursorFor(k,ang){
  const base={e:0,se:45,s:90,sw:135,w:180,nw:225,n:270,ne:315}[k];
  return ['ew-resize','nwse-resize','ns-resize','nesw-resize'][Math.round((((base+ang)%180)+180)%180/45)%4];
}
function objsChanged(p){markDirty();Viewer.refresh(p);Overlay.update();bus.emit('geom');}

/* ===== Selection (objects on one page) ===== */
const Sel={
  page:null,ids:new Set(),from:null,
  get p(){return this.page?App.pages.find(p=>p.id===this.page)||null:null;},
  objs(){const p=this.p;return p?p.objs.filter(o=>this.ids.has(o.id)):[];},
  set(page,ids,o={}){
    const nx=[...ids],fresh=nx.length>0&&nx.some(id=>!this.ids.has(id));
    this.ids=new Set(nx);this.page=this.ids.size?page:null;
    Hooks.selChange?.();
    Overlay.update();
    /* A new selection made while a fill field has the focus (a signature placed from the keyboard, a paste) hands the focus to the page, so arrows and Delete act on it; a field being typed in keeps it */
    const a=document.activeElement;
    if(fresh&&a?.closest?.('.pf,.ob-field')&&!isTyping(a)){this.from=a.closest('.pf,.ob-field');$('#desk').focus({preventScroll:true});}
    if(!o.quiet) Inspector.render();
    bus.emit('sel');
  },
  clear(o){if(this.ids.size||this.page) this.set(null,[],o);},
  toggle(page,id){
    if(this.page!==page){this.set(page,[id]);return;}
    const s=new Set(this.ids);
    if(s.has(id)) s.delete(id);else s.add(id);
    this.set(page,[...s]);
  },
  restore(s){
    const p=s&&App.pages.find(x=>x.id===s.page),ids=p?s.ids.filter(id=>p.objs.some(o=>o.id===id)):[];
    if(ids.length) this.set(p.id,ids);else this.clear();
  },
  prune(){
    const p=this.p;
    if(!p){if(this.page) this.clear();return;}
    const ids=[...this.ids].filter(id=>p.objs.some(o=>o.id===id));
    if(ids.length!==this.ids.size) this.set(p.id,ids);
  }
};

/* ===== Smart guides, readout, snapping ===== */
const Guides={els:[],
  show(v,list){
    this.hide();
    const L=v.layer('guides'),c=cropOf(v.p);
    for(const g of list){
      const el=h('div','guide '+(g.axis==='x'?'gx':'gy'));
      Object.assign(el.style,g.axis==='x'?{left:zpx(g.v),top:zpx(c.y),height:zpx(c.h)}:{left:zpx(c.x),top:zpx(g.v),width:zpx(c.w)});
      L.append(el);this.els.push(el);
    }
  },
  hide(){for(const e of this.els) e.remove();this.els=[];}
};
const Readout={el:null,
  show(ev,t){
    if(!this.el){this.el=h('div','readout');document.body.append(this.el);}
    const e=this.el;e.textContent=t;e.style.display='block';
    e.style.left=Math.min(ev.clientX+16,innerWidth-e.offsetWidth-8)+'px';e.style.top=Math.min(ev.clientY+18,innerHeight-e.offsetHeight-8)+'px';
  },
  hide(){if(this.el) this.el.style.display='none';}
};
const Snap={
  th(){return 7/App.z;},
  cands(p,ex){
    const c=cropOf(p),xs=[c.x,c.x+c.w/2,c.x+c.w],ys=[c.y,c.y+c.h/2,c.y+c.h];
    for(const o of p.objs){if(ex.has(o)) continue;const b=objAABB(o);xs.push(b.x,b.x+b.w/2,b.x+b.w);ys.push(b.y,b.y+b.h/2,b.y+b.h);}
    return {xs,ys};
  },
  near(val,list,t){let best=null,bd=t;for(const v of list){const d=Math.abs(v-val);if(d<=bd){bd=d;best={v};}}return best;},
  axis(edges,list,t){
    let best=null;
    for(const e of edges) for(const v of list){const d=v-e;if(Math.abs(d)<=t&&(!best||Math.abs(d)<Math.abs(best.d))) best={d,v};}
    return best;
  },
  move(b,p,ex){
    const C=this.cands(p,ex),t=this.th(),sx=this.axis([b.x,b.x+b.w/2,b.x+b.w],C.xs,t),sy=this.axis([b.y,b.y+b.h/2,b.y+b.h],C.ys,t),g=[];
    if(sx) g.push({axis:'x',v:sx.v});
    if(sy) g.push({axis:'y',v:sy.v});
    return {dx:sx?sx.d:0,dy:sy?sy.d:0,g};
  }
};

/* ===== Selection overlay: box, handles, rotate knob, floating action bar ===== */
const BarHooks=[],MenuHooks=[];
const Overlay={
  root:null,box:null,hs:{},rot:null,rl:null,lk:null,outl:null,bar:null,cropEl:null,raf:0,dragging:false,barKey:'',tap:0,custom:null,
  init(){
    const r=this.root=h('div',{id:'selo',hidden:true});
    this.box=h('div',{class:'so-box','data-h':'move'});
    for(const k of ['nw','n','ne','e','se','s','sw','w']){const e=h('i',{class:'so-h','data-h':k});this.hs[k]=e;this.box.append(e);}
    this.rl=h('i','so-rl');
    this.rot=h('i',{class:'so-h so-r','data-h':'rot',title:'Drag to rotate (snaps to 15°; hold Alt for free rotation)'});
    this.lk=h('i',{class:'so-lock',html:icon('lock','i s')});
    this.box.append(this.rl,this.rot,this.lk);
    this.outl=h('div','so-outl');
    this.cropEl=h('div',{class:'so-crop',hidden:true});
    this.bar=h('div',{class:'so-bar',role:'toolbar','aria-label':'Selection actions'});
    r.append(this.outl,this.cropEl,this.box,this.bar);
    $('#desk').append(r);
    r.addEventListener('pointerdown',e=>this.down(e));
    r.addEventListener('dblclick',e=>{e.stopPropagation();Hooks.objDbl?.();});
  },
  update(){if(!this.raf) this.raf=requestAnimationFrame(()=>{this.raf=0;this.draw();});},
  now(){if(this.raf){cancelAnimationFrame(this.raf);this.raf=0;}this.draw();},
  draw(){
    const r=this.root;
    if(!r) return;
    const p=Sel.p,v=viewOf(p),items=Sel.objs();
    if(!v||(App.tool!=='select'&&!this.custom)||!items.length){r.hidden=true;this.barKey='';return;}
    r.hidden=false;
    this.buildBar(items);
    if(this.custom){this.box.hidden=true;this.outl.textContent='';this.custom(v);return;}
    this.box.hidden=false;
    const z=App.z,R=rotOf(p),one=items.length===1?items[0]:null,dp=deskFn(v);
    let C,W,H,ang;
    if(one){C=dp(one.x+one.w/2,one.y+one.h/2);W=one.w*z;H=one.h*z;ang=R+(one.rot||0);}
    else{const U=unionAABB(items);C=dp(U.x+U.w/2,U.y+U.h/2);W=U.w*z;H=U.h*z;ang=R;}
    Object.assign(this.box.style,{left:(C.x-W/2)+'px',top:(C.y-H/2)+'px',width:W+'px',height:H+'px',transform:`rotate(${ang}deg)`});
    const locked=items.every(o=>o.locked);
    this.box.classList.toggle('locked',locked);this.box.classList.toggle('multi',!one);
    const T1=one&&ObjTypes[one.type],HT=T1?.handles;
    for(const k in this.hs){
      const e=this.hs[k],small=((k==='n'||k==='s')&&W<36)||((k==='e'||k==='w')&&H<36);
      e.hidden=locked||(HT&&!HT.includes(k))||(small&&!(HT&&HT.length<=2));
      e.style.cursor=cursorFor(k,ang);
    }
    this.rot.hidden=this.rl.hidden=locked||!one||!!T1?.noRotate||!!T1?.noKnob;
    this.box.classList.toggle('fixed',!!T1?.fixed);
    this.lk.hidden=!locked;
    if(!(one&&T1?.ownOutline)) this.outl.textContent='';/* a type with ownOutline keeps its own elements in place */
    if(one) T1?.outline?.(one,v,this.outl);
    else{
      const fr=document.createDocumentFragment();
      for(const o of items){
        const c=dp(o.x+o.w/2,o.y+o.h/2);
        fr.append(h('div',{class:'so-o',style:{left:(c.x-o.w*z/2)+'px',top:(c.y-o.h*z/2)+'px',width:o.w*z+'px',height:o.h*z+'px',transform:`rotate(${R+(o.rot||0)}deg)`}}));
      }
      this.outl.append(fr);
    }
    this.placeBar(C,W,H,ang,this.rot.hidden);
    Hooks.objSync?.();
  },
  placeBar(C,W,H,ang,noKnob){
    const b=this.bar;
    if(this.dragging){b.hidden=true;return;}
    b.hidden=false;
    const r=ang*D2R,hh=(Math.abs(W*Math.sin(r))+Math.abs(H*Math.cos(r)))/2,d=$('#desk'),bh=b.offsetHeight||40,bw=b.offsetWidth||200;
    let top=C.y-hh-(noKnob?12:44)-bh;
    if(top<d.scrollTop+6) top=C.y+hh+14;
    const minX=d.scrollLeft+bw/2+6,maxX=d.scrollLeft+d.clientWidth-bw/2-6;
    b.style.left=clamp(C.x,minX,Math.max(minX,maxX))+'px';b.style.top=top+'px';
  },
  buildBar(items){
    const key=(Hooks.barKey?.()||'')+[...Sel.ids].join(',')+'|'+items.map(o=>(o.locked?1:0)+(o.ann?'a':'')).join('');
    if(key===this.barKey) return;
    this.barKey=key;
    const b=this.bar,p=Sel.p,one=items.length===1?items[0]:null,locked=items.every(o=>o.locked);
    b.textContent='';
    const btn=(ic,label,fn,text,cls)=>h('button',{type:'button',class:'sb'+(text?' t':'')+(cls?' '+cls:''),title:label,'aria-label':label,
      html:(ic?icon(ic,'i s'):'')+(text?`<span>${esc(text===true?label:text)}</span>`:''),onclick:fn});
    if(Hooks.barCustom?.(b,btn)) return;
    if(locked) b.append(btn('unlock','Unlock',toggleLock,true));
    else{
      for(const f of BarHooks) f(b,btn,items,p,one);
      b.append(btn('dup','Duplicate',duplicateSel),btn('trash','Delete',deleteSel));
    }
    b.append(btn('more','More actions',ev=>objMenu(ev.currentTarget)));
  },
  down(e){
    if(e.button===1||App.space) return;
    e.stopPropagation();
    if(e.button!==0||e.target.closest('.so-bar')) return;
    if(Hooks.overlayDown?.(e)) return;
    const t=e.target.closest('[data-h]');
    if(!t) return;
    e.preventDefault();$('#desk').focus({preventScroll:true});
    const k=t.dataset.h;
    if(k==='move'){
      if(e.shiftKey||e.ctrlKey||e.metaKey){const u=objUnder(e.clientX,e.clientY);if(u) Sel.toggle(u.p.id,u.id);return;}
      Drag.move(e,{click:true});
    }else if(k==='rot') Drag.rotate(e);
    else Drag.resize(e,k);
  }
};
function objUnder(x,y){
  for(const e of document.elementsFromPoint(x,y)){
    const el=e.closest?.('.ly-objs .ob');
    if(!el) continue;
    const w=el.closest('#pages>.pw');
    if(w?._v) return {p:w._v.p,id:el.dataset.oid};
  }
  return null;
}

/* ===== Pointer drags: move (across pages too), resize, rotate, marquee ===== */
const Drag={
  cur:null,
  track(e,move,end,cancel){
    const id=e.pointerId;
    const mv=ev=>{if(ev.pointerId===id) move(ev);};
    const up=ev=>{if(ev.pointerId!==id) return;stop();if(ev.type==='pointercancel') cancel?.();else end?.(ev);};
    const key=ev=>{if(ev.key==='Escape'){ev.preventDefault();ev.stopPropagation();stop();cancel?.();}};
    const blur=()=>{stop();cancel?.();};
    const unf=scrollFollow(e,mv);
    const stop=()=>{
      unf();window.removeEventListener('pointermove',mv);window.removeEventListener('pointerup',up);window.removeEventListener('pointercancel',up);
      window.removeEventListener('keydown',key,true);window.removeEventListener('blur',blur);this.cur=null;
    };
    window.addEventListener('pointermove',mv);window.addEventListener('pointerup',up);window.addEventListener('pointercancel',up);
    window.addEventListener('keydown',key,true);window.addEventListener('blur',blur);
    this.cur={cancel:blur};
  },
  abort(){this.cur?.cancel();},
  /* Before a document switch or close, while the document is still the front one: every drag in flight ends and undoes its own change.
     pre: hooks that run first (the Eraser marks its drag dead, so it keeps what it erased); extra: ends of drags that don't use track (the sortable grids) */
  pre:[],extra:new Set(),
  abortAll(){for(const f of this.pre) f();this.abort();for(const f of [...this.extra]) f();},
  done(){Guides.hide();Readout.hide();Overlay.dragging=false;},
  move(e,opt={}){
    let p=Sel.p,v=viewOf(p);
    if(!v) return;
    const all=Sel.objs(),items=all.filter(movable);
    if(!items.length){if(all.some(o=>o.locked)) flash(all.length>1?'These objects are locked':'This object is locked');return;}
    const touched=new Set([p]),base=items.map(o=>({o,x:o.x,y:o.y}));
    /* the move is the pointer's way on the page from the pressed point, so the objects come along when the desk scrolls mid-drag */
    let P0=clientToNative(v,e.clientX,e.clientY),U0=unionAABB(items),moved=false,ent=null;
    const backIds=new Set(items.filter(o=>o.from&&o.z==='back').map(o=>o.id));/* dropOnto drops z 'back' over another page; a drop on the image's own page gives it back */
    this.track(e,ev=>{
      if(!moved){
        const S=nativeToClient(v,P0.x,P0.y);
        if(Math.hypot(ev.clientX-S.x,ev.clientY-S.y)<(ev.pointerType==='touch'?6:3)) return;
        moved=true;History.push(items.length>1?`Move ${items.length} objects`:'Move '+objLabel(items[0]));ent=History.undo.at(-1);Overlay.dragging=true;
      }
      const tgt=pageAtPoint(ev.clientX,ev.clientY);
      if(tgt&&tgt.p!==p){
        const ids=new Set(items.map(o=>o.id)),dR=rotOf(p)-rotOf(tgt.p);
        p.objs=p.objs.filter(o=>!ids.has(o.id));
        /* an image taken from the PDF goes in at the bottom of the target page's front zone (it is part of the page's own order there); the rest at the end */
        tgt.p.objs=dropOnto(tgt.p.objs,tgt.p.id,items);
        syncObjs(v);syncObjs(tgt.v);
        p=tgt.p;v=tgt.v;touched.add(p);Sel.page=p.id;
        /* the offset from the pressed point (at the base positions, before the clamp held anything back) is in the old page's axes: turn it by the difference of the two pages' rotations, and the object with it, so it keeps its place and look on screen; a measurement keeps rot 0 and turns with its new page, so the saved file matches */
        for(const b of base){
          const o=b.o,[dx,dy]=rotVec(b.x+o.w/2-P0.x,b.y+o.h/2-P0.y,dR);
          if(dR&&o.type!=='measure') o.rot=normDeg((o.rot||0)+dR);
          b.x=tgt.x+dx-o.w/2;b.y=tgt.y+dy-o.h/2;o.x=b.x;o.y=b.y;
        }
        P0={x:tgt.x,y:tgt.y};U0=unionAABB(items);
      }
      const P=clientToNative(v,ev.clientX,ev.clientY);
      let nx=P.x-P0.x,ny=P.y-P0.y,g=[];
      if(!(ev.ctrlKey||ev.metaKey)){const s=Snap.move({x:U0.x+nx,y:U0.y+ny,w:U0.w,h:U0.h},p,new Set(items));nx+=s.dx;ny+=s.dy;g=s.g;}
      const c=cropOf(p),cx=U0.x+U0.w/2+nx,cy=U0.y+U0.h/2+ny;
      nx+=clamp(cx,c.x,c.x+c.w)-cx;ny+=clamp(cy,c.y,c.y+c.h)-cy;
      for(const b of base){b.o.x=b.x+nx;b.o.y=b.y+ny;paintObj(v,b.o);}
      Guides.show(v,g);
      Readout.show(ev,`${Units.fmt(U0.x+nx-c.x)}, ${Units.fmt(U0.y+ny-c.y)} ${Units.u}`);
      Overlay.now();
    },ev=>{
      this.done();
      if(moved){
        if(backIds.size) restoreBack(items,p.id,backIds);
        markDirty();for(const t of touched) Viewer.refresh(t);
        const i=App.pages.indexOf(p);if(i>=0&&i!==App.cur) setCur(i);
        bus.emit('geom');
      }else if(opt.click){
        if(Sel.ids.size>1){const u=objUnder(ev.clientX,ev.clientY);if(u&&Sel.ids.has(u.id)) Sel.set(u.p.id,[u.id]);}
        if(ev.pointerType==='touch'){const now=performance.now();if(now-Overlay.tap<350){Overlay.tap=0;Hooks.objDbl?.();}else Overlay.tap=now;}
        Hooks.objClick?.(ev);
      }
      Overlay.update();
    },()=>{this.done();if(moved) History.revert(ent);else Overlay.update();});
  },
  resize(e,k){
    const p=Sel.p,v=viewOf(p),items=Sel.objs().filter(movable);
    if(!v||!items.length) return;
    if(items.length===1&&ObjTypes[items[0].type]?.resizeDrag){ObjTypes[items[0].type].resizeDrag(e,k,items[0],p,v);return;}
    const sx=k.includes('e')?1:k.includes('w')?-1:0,sy=k.includes('s')?1:k.includes('n')?-1:0,base=items.map(o=>({o,x:o.x,y:o.y,w:o.w,h:o.h,size:o.size}));
    let moved=false,ent=null;
    const begin=ev=>{
      if(moved) return true;
      if(Math.hypot(ev.clientX-e.clientX,ev.clientY-e.clientY)<2) return false;
      moved=true;History.push(items.length>1?`Resize ${items.length} objects`:'Resize '+objLabel(items[0]));ent=History.undo.at(-1);Overlay.dragging=true;
      return true;
    };
    const end=()=>{this.done();if(moved){markDirty();Viewer.refresh(p);bus.emit('geom');}Overlay.update();};
    const cancel=()=>{this.done();if(moved) History.revert(ent);else Overlay.update();};
    if(items.length===1){
      const o=items[0],th=o.rot||0,w0=o.w,h0=o.h,c0={x:o.x+w0/2,y:o.y+h0/2},ar=w0/h0,A={x:-sx*w0/2,y:-sy*h0/2},MIN=Math.max(2,6/App.z);
      this.track(e,ev=>{
        if(!begin(ev)) return;
        const P=clientToNative(v,ev.clientX,ev.clientY),[lx,ly]=rotVec(P.x-c0.x,P.y-c0.y,-th);
        let w=sx?Math.max(MIN,sx*(lx-A.x)):w0,hh=sy?Math.max(MIN,sy*(ly-A.y)):h0,g=[],snX=false,snY=false;
        /* Corners keep proportions for types that ask for it; on types with freeEdges an edge stretches. Shift inverts both. */
        const T=ObjTypes[o.type],keep=((T?.keepAspect?.(o)??false)&&!!(sx&&sy||!T?.freeEdges))!==ev.shiftKey;
        if(normDeg(th)===0&&!(ev.ctrlKey||ev.metaKey)){
          const S=Snap.cands(p,new Set([o])),t=Snap.th(),ax=c0.x+A.x,ay=c0.y+A.y;
          if(sx){const m=Snap.near(ax+sx*w,S.xs,t);if(m){w=Math.max(MIN,sx*(m.v-ax));snX=true;g.push({axis:'x',v:m.v});}}
          if(sy){const m=Snap.near(ay+sy*hh,S.ys,t);if(m){hh=Math.max(MIN,sy*(m.v-ay));snY=true;g.push({axis:'y',v:m.v});}}
        }
        if(keep){
          if(sx&&sy){
            if(snX&&!snY){hh=w/ar;g=g.filter(q=>q.axis==='x');}
            else if(snY&&!snX){w=hh*ar;g=g.filter(q=>q.axis==='y');}
            else{const s=Math.max(w/w0,hh/h0);w=w0*s;hh=h0*s;if(snX&&snY) g=[];}
          }else if(sx) hh=w/ar;
          else w=hh*ar;
        }
        const [ox,oy]=rotVec(sx?A.x+sx*w/2:0,sy?A.y+sy*hh/2:0,th);
        o.w=w;o.h=hh;o.x=c0.x+ox-w/2;o.y=c0.y+oy-hh/2;
        paintObj(v,o);Guides.show(v,g);Readout.show(ev,Units.size(w,hh));Overlay.now();
      },end,cancel);
    }else{
      const U=unionAABB(items),A={x:sx>0?U.x:sx<0?U.x+U.w:U.x+U.w/2,y:sy>0?U.y:sy<0?U.y+U.h:U.y+U.h/2},smin=4/Math.min(U.w,U.h);
      this.track(e,ev=>{
        if(!begin(ev)) return;
        const P=clientToNative(v,ev.clientX,ev.clientY),fx=sx?sx*(P.x-A.x)/U.w:0,fy=sy?sy*(P.y-A.y)/U.h:0;
        const s=Math.max(smin,sx&&sy?Math.max(fx,fy):sx?fx:fy);
        for(const b of base){
          const cx=A.x+(b.x+b.w/2-A.x)*s,cy=A.y+(b.y+b.h/2-A.y)*s;
          b.o.w=b.w*s;b.o.h=b.h*s;
          if(b.o.type==='text'){b.o.size=clamp(Math.round(b.size*s*2)/2,2,400);fitText(b.o);}
          ObjTypes[b.o.type]?.scaled?.(b.o,s,b);
          b.o.x=cx-b.o.w/2;b.o.y=cy-b.o.h/2;paintObj(v,b.o);
        }
        Readout.show(ev,Units.size(U.w*s,U.h*s));Overlay.now();
      },end,cancel);
    }
  },
  rotate(e){
    const p=Sel.p,v=viewOf(p),o=Sel.objs()[0];
    if(!v||!o||o.locked) return;
    const c={x:o.x+o.w/2,y:o.y+o.h/2},P0=clientToNative(v,e.clientX,e.clientY),a0=Math.atan2(P0.y-c.y,P0.x-c.x),r0=o.rot||0;
    let moved=false,ent=null;
    this.track(e,ev=>{
      if(!moved){if(Math.hypot(ev.clientX-e.clientX,ev.clientY-e.clientY)<2) return;moved=true;History.push('Rotate '+objLabel(o));ent=History.undo.at(-1);Overlay.dragging=true;}
      const P=clientToNative(v,ev.clientX,ev.clientY);
      let r=r0+(Math.atan2(P.y-c.y,P.x-c.x)-a0)/D2R;
      if(!ev.altKey) r=Math.round(r/15)*15;
      o.rot=normDeg(r);
      paintObj(v,o);Readout.show(ev,`${Math.round(o.rot*10)/10}°`);Overlay.now();
    },()=>{this.done();if(moved){markDirty();Viewer.refresh(p);bus.emit('geom');}Overlay.update();},
    ()=>{this.done();if(moved) History.revert(ent);else Overlay.update();});
  },
  marquee(e,hit){
    const v=hit.v,p=hit.p,pin=pinAt(v,e),prev=e.shiftKey&&Sel.page===p.id?[...Sel.ids]:[];
    let box=null,x0=e.clientX,y0=e.clientY;
    this.track(e,ev=>{({x:x0,y:y0}=pin());
      if(!box){if(Math.hypot(ev.clientX-x0,ev.clientY-y0)<4) return;box=h('div','zbox mq');document.body.append(box);}
      const L=Math.min(x0,ev.clientX),T=Math.min(y0,ev.clientY),W=Math.abs(ev.clientX-x0),H=Math.abs(ev.clientY-y0);
      Object.assign(box.style,{left:L+'px',top:T+'px',width:W+'px',height:H+'px'});
      const q=[[L,T],[L+W,T],[L,T+H],[L+W,T+H]].map(([x,y])=>clientToNative(v,x,y)),xs=q.map(a=>a.x),ys=q.map(a=>a.y);
      const nx=Math.min(...xs),ny=Math.min(...ys),nX=Math.max(...xs),nY=Math.max(...ys),ids=new Set(prev);
      for(const o of p.objs){if(!selectable(o)) continue;const b=objAABB(o);if(b.x<nX&&b.x+b.w>nx&&b.y<nY&&b.y+b.h>ny) ids.add(o.id);}
      if(ids.size) Sel.set(p.id,[...ids],{quiet:true});else Sel.clear({quiet:true});
    },()=>{if(box){box.remove();Inspector.render();}},()=>box?.remove());
  }
};
bus.on('pinch',()=>Drag.abort());

/* ===== Select tool: objects first, then text, then marquee on empty page areas ===== */
function objDown(e,hit,id){
  const p=hit.p;
  if(e.shiftKey||e.ctrlKey||e.metaKey){e.preventDefault();Sel.toggle(p.id,id);return;}
  getSelection()?.removeAllRanges();
  if(!(Sel.page===p.id&&Sel.ids.has(id))) Sel.set(p.id,[id]);
  if(e.pointerType==='touch'){Overlay.tap=performance.now();return;}
  e.preventDefault();$('#desk').focus({preventScroll:true});
  Drag.move(e,{click:true});
}
Object.assign(Tools.get('select'),{
  down(e,hit){
    if(e.button!==0) return;
    if(Hooks.selectDown?.(e,hit)) return;
    const ob=e.target.closest?.('.ly-objs .ob');
    if(ob&&hit){objDown(e,hit,ob.dataset.oid);return;}
    const onText=!!e.target.closest?.('.textLayer span'),onLink=!!e.target.closest?.('.ly-links a');
    if(!e.shiftKey&&!onLink) Sel.clear();
    if(hit&&!onText&&!onLink&&e.pointerType!=='touch'){
      e.preventDefault();$('#desk').focus({preventScroll:true});getSelection()?.removeAllRanges();
      Drag.marquee(e,hit);
    }
  },
  leave(){Hooks.selectLeave?.();}
});

/* ===== Operations ===== */
const Clip={items:null,page:null,n:0,stamp:'',loose:false,doc:null,assets:null,rot:0,last:null};
function copySel(){
  const items=Sel.objs();
  if(!items.length) return false;
  Object.assign(Clip,{items:JSON.parse(JSON.stringify(items)),page:Sel.page,n:0,rot:Sel.p?rotOf(Sel.p):0,last:null,stamp:'folio:objects:'+uid('c'),loose:false,doc:App.docId,assets:clipAssets(items)});
  return true;
}
function menuCopy(){
  if(!copySel()) return;
  Clip.loose=true;
  try{navigator.clipboard.writeText(Clip.stamp).then(()=>{Clip.loose=false;},()=>{});}catch(e){}
}
/* A step as seen on screen (right and down), as a shift on a page that may be turned */
function screenStep(p,dx,dy){
  const [rx,ry]=rotVec(dx||0,dy||0,-rotOf(p)),r9=v=>Math.round(v*1e9)/1e9;
  return [r9(rx),r9(ry)];
}
/* opts: at (a native point for the group's centre), dx and dy (a step as seen on screen), dR (degrees to turn the group by, for a page turned differently) */
function addObjs(p,list,label,opts={}){
  if(!list.length) return;
  History.push(label);
  const copies=list.map(it=>{
    const o=JSON.parse(JSON.stringify(it));
    o.id=uid('o');for(const r of o.ann?.re||[]) r.id=uid('r');delete o.locked;delete o.patch;delete o.ot;if(o.from) delete o.z;/* a copy of a taken-out image is an added one: no stale order */delete o.from;
    return o;
  });
  if(opts.dR){const U=unionAABB(copies);turnGroup(copies,opts.dR,{x:U.x+U.w/2,y:U.y+U.h/2});}
  let sx=0,sy=0;
  if(opts.at){const s=centerShift(copies,opts.at);sx=s.dx;sy=s.dy;}
  if(opts.dx||opts.dy){const [rx,ry]=screenStep(p,opts.dx,opts.dy);sx+=rx;sy+=ry;}
  for(const o of copies){o.x+=sx;o.y+=sy;}
  const k=keepInsideAll(copies,cropOf(p)),ids=[];
  for(const o of copies){o.x+=k.dx;o.y+=k.dy;p.objs.push(o);ids.push(o.id);}
  markDirty();Viewer.refresh(p);
  if(App.tool!=='select') setTool('select');
  Sel.set(p.id,ids);
}
/* Stage 7 part 2c: the clipboard keeps the images its objects use, so they can be pasted into another document */
function clipAssets(items){
  const out=[];
  for(const o of items){const a=o.asset&&App.assets.get(o.asset);if(a&&!out.some(x=>x.id===a.id)) out.push({...a,url:null});}
  return out;
}
/* objects copied in another document: their images join this one; the PDF's own fonts and links to its pages stay behind */
function clipIn(list){
  const pages=new Set(App.pages.map(p=>p.id));
  let left=0;
  const out=list.filter(o=>{if(o.type==='link'&&o.page&&!pages.has(o.page)){left++;return false;}return true;})
    .map(o=>{const c={...o};delete c.pf;delete c.pf0;delete c.pfk;delete c.inl;delete c.inlA;delete c.inlS;return c;});
  /* a field's name must not be one the document already has (a live field of its own form, or another of your fields), or the saved file would have two fields with one name; the copies of one field keep one name */
  const taken=fieldNames(),as=new Map();
  for(const o of out) if(o.type==='field'&&o.name){
    if(!as.has(o.name)) as.set(o.name,taken.has(o.name)?dupName(o.name,taken):o.name);
    taken.add(as.get(o.name));o.name=as.get(o.name);
  }
  if(left) toast(left===1?'A link to a page of the other document was left out.':`${left} links to pages of the other document were left out.`);
  return out;
}
/* Paste: at a point of the page (at, native points), else on the visible middle of the page. A paste at the same point as the last one steps down and to the right. mode 'inPlace': at the copied coordinates, on the page they came from */
function pasteObjs(target,at,mode){
  if(!Clip.items?.length) return;
  /* the clipboard's images come back whenever they are missing: a cut image is no longer in the document, which may have been closed and reopened since */
  for(const a of Clip.assets||[]) if(a.blob&&!App.assets.has(a.id)) App.assets.set(a.id,{...a,url:URL.createObjectURL(a.blob)});
  const foreign=!!Clip.doc&&Clip.doc!==App.docId,inPlace=mode==='inPlace';
  let p=inPlace?(!foreign&&App.pages.find(q=>q.id===Clip.page))||App.pages[App.cur]:target||App.pages[App.cur];
  if(!p) return;
  let list=foreign?clipIn(Clip.items):Clip.items;
  if(!list.length) return;
  /* a redaction mark's lines, its kept estimate and its anchor describe the text it was made from. On another page (or in another document) it would
     lie at the same coordinates and still count as placed there, so the writer could keep text under its box: it is pasted without them and judged by
     its shape, like a moved mark. New objects: the clipboard keeps the data for a paste back on the copied page */
  if(foreign||p.id!==Clip.page) list=list.map(o=>{if(o.type!=='redact') return o;const {ln,lb,fq,fl,an,...r}=o;return r;});
  if(inPlace){
    Clip.last=null;
    addObjs(p,list,'Paste',{});
    scrollToPasted(p);
    return;
  }
  const sp=pasteSpot(p,at);
  addObjs(p,list,'Paste',{at:sp.pt,dx:12*sp.n,dy:12*sp.n,dR:(Clip.rot||0)-rotOf(p)});
}
/* Where a paste on page p lands: the anchor (native points of p) or the visible middle, and how many 12 pt steps to add for a paste at the same place as the last one (pictures and text step too). Call it before any await */
function pasteSpot(p,at){
  const pt=at&&Number.isFinite(at.x)&&Number.isFinite(at.y)?{x:at.x,y:at.y}:viewCenter(p),st=pasteStep(Clip.last,p.id,pt,1/(App.z||1));
  Clip.last=st.last;
  return {pt,n:st.n};
}
/* The same for a picture or text: the page (the anchor's, if it is still there, else the current one) and the point with the step added, as {p,x,y} */
function pastePlace(at){
  const p=at?.p&&App.pages.includes(at.p)?at.p:App.pages[App.cur];
  if(!p) return null;
  const sp=pasteSpot(p,at?.p===p?at:null),[rx,ry]=screenStep(p,12*sp.n,12*sp.n);
  return {p,x:sp.pt.x+rx,y:sp.pt.y+ry};
}
/* After a paste in place: bring the objects into view if they are off screen (their top-left corner 14 px inside the desk, as goToPage places a page) */
function scrollToPasted(p){
  const v=viewOf(p),items=Sel.objs();
  if(!v||!items.length) return;
  const U=unionAABB(items),d=$('#desk').getBoundingClientRect();
  const xs=[],ys=[];
  for(const [x,y] of [[U.x,U.y],[U.x+U.w,U.y],[U.x,U.y+U.h],[U.x+U.w,U.y+U.h]]){const c=nativeToClient(v,x,y);xs.push(c.x);ys.push(c.y);}
  const hit=Math.max(...xs)>d.left&&Math.min(...xs)<d.right&&Math.max(...ys)>d.top&&Math.min(...ys)<d.bottom;
  if(hit) return;
  /* by the corners as they are on screen, so a page turned any way works; each axis only if the objects are out of view in it */
  const desk=$('#desk'),offY=Math.max(...ys)<=d.top||Math.min(...ys)>=d.bottom,offX=Math.max(...xs)<=d.left||Math.min(...xs)>=d.right;
  deskJump(App.pages.indexOf(p),offY?desk.scrollTop+Math.min(...ys)-d.top-14:desk.scrollTop,offX?desk.scrollLeft+Math.min(...xs)-d.left-14:null);
}
function duplicateSel(){const p=Sel.p,items=Sel.objs();if(p&&items.length) addObjs(p,items,'Duplicate',{dx:12,dy:12});}
function deleteSel(){
  const p=Sel.p,items=Sel.objs();
  if(!p||!items.length) return;
  const del=items.filter(o=>!o.locked);
  if(!del.length){flash(items.length>1?'These objects are locked':'This object is locked');return;}
  const label=del.length>1?`Delete ${del.length} objects`:'Delete '+objLabel(del[0]);
  History.push(label);
  const ids=new Set(del.map(o=>o.id));
  p.objs=p.objs.filter(o=>!ids.has(o.id));
  markDirty();Viewer.refresh(p);
  Sel.set(p.id,items.filter(o=>o.locked).map(o=>o.id));
  toast(del.length>1?`${del.length} objects deleted`:cap(objLabel(del[0]))+' deleted',{action:{label:'Undo',run:()=>History.undoNow()}});
}
function nudge(dx,dy){
  const p=Sel.p,items=Sel.objs().filter(movable);
  if(!p||!items.length){if(Sel.objs().some(o=>o.locked)) flash('This object is locked');return;}
  const [nx,ny]=rotVec(dx,dy,-rotOf(p));
  History.push('Nudge',{merge:true});
  for(const o of items){o.x+=nx;o.y+=ny;}
  objsChanged(p);
}
let arranging=false;/* a command waits for its dialog: no second one meanwhile */
function arrange(mode){
  const p=Sel.p;
  if(!p||!Sel.ids.size||arranging) return;
  /* decide first: a command that changes nothing leaves no undo step and doesn't mark the document changed */
  const plan=arrangePlan(p.objs,p.id,Sel.ids,mode,o=>imgN(p,o));
  if(!plan.changed){if(plan.msg) toast(plan.msg);return;}
  /* comments that become page content lose their text and replies: ask first (a text box has neither) */
  const ask=o=>{const c=cmCount(o);return o.type!=='text'&&(c.txt||c.re>0);};
  const asked=p.objs.filter(o=>plan.flat.has(o.id)&&ask(o));
  if(!asked.length) return arrangeDo(p,plan,mode);
  const items=asked.map(cmCount),n=items.length,tx=items.filter(c=>c.txt).length,re=items.reduce((t,c)=>t+c.re,0);
  const one=n===1&&plan.flat.size===1,reps=re===1?'1 reply':re+' replies',what=one?(tx&&re?`Its comment and ${reps} will be deleted.`:tx?'Its comment will be deleted.':`Its ${reps} will be deleted.`)
    :`${[tx?plural(tx,'comment'):'',re?reps:''].filter(Boolean).join(' and ')} will be deleted.`;
  arranging=true;
  const label={back:'Send to back',backward:'Send backward'}[mode]||'OK';
  Dialog.confirm(plan.flat.size===1?'Make it part of the page?':'Make them part of the page?',what,label,'danger').then(yes=>{
    arranging=false;
    if(!yes||Sel.p!==p||!App.pages.includes(p)) return;/* undo during the dialog replaced the page's objects: nothing to apply */
    const again=arrangePlan(p.objs,p.id,Sel.ids,mode,o=>imgN(p,o));
    if(!again.changed) return;
    const had=new Set(asked.map(o=>o.id));
    if(p.objs.some(o=>again.flat.has(o.id)&&ask(o)&&!had.has(o.id))) return;
    arrangeDo(p,again,mode);
  },()=>{arranging=false;});
}
function arrangeDo(p,plan,mode){
  if(CmPop.cur&&plan.flat.has(CmPop.cur.o.id)) CmPop.close();
  if(Pen.last&&plan.flat.has(Pen.last.id)) Pen.last=null;
  History.push({front:'Bring to front',back:'Send to back',forward:'Bring forward',backward:'Send backward'}[mode]);
  const byId=new Map(plan.objs.map(o=>[o.id,o]));
  for(const [id,z] of plan.z){const o=byId.get(id);if(z===undefined) delete o.z;else o.z=z;}
  for(const id of plan.flat){const o=byId.get(id);delete o.ann;o.flat=true;}
  p.objs=plan.objs;
  if(plan.msg) toast(plan.msg,plan.flat.size?{action:{label:'Undo',run:()=>History.undoNow()}}:undefined);
  objsChanged(p);Inspector.render();/* the image's note depends on where it stands */
}
function toggleLock(){
  const p=Sel.p,items=Sel.objs();
  if(!p||!items.length) return;
  const lock=!items.every(o=>o.locked);
  History.push(lock?'Lock':'Unlock');
  for(const o of items){if(lock) o.locked=true;else delete o.locked;}
  Hooks.lockChange?.(lock);
  objsChanged(p);Inspector.render();
}
function cycleSel(dir){
  const p=Sel.p;
  if(!p?.objs.length) return;
  const L=p.objs.filter(selectable),n=L.length,cur=L.findIndex(o=>Sel.ids.has(o.id));
  if(n) Sel.set(p.id,[L[((cur<0?0:cur)+dir+n)%n].id]);
}

/* ===== Context menus ===== */
const KB={front:isMac?'⇧⌘]':'Ctrl+Shift+]',fwd:MOD+']',bwd:MOD+'[',back:isMac?'⇧⌘[':'Ctrl+Shift+['};
function objMenu(at){
  const items=Sel.objs(),p=Sel.p;
  if(!items.length||!p) return;
  /* Paste lands where the menu was opened (no point when it opened from the More actions button) */
  const v=viewOf(p),pt=v&&at&&!(at instanceof Element)&&Number.isFinite(at.x)&&Number.isFinite(at.y)?clientToNative(v,at.x,at.y):null;
  const locked=items.every(o=>o.locked),L=[
    {label:'Cut',kbd:MOD+'X',disabled:locked,run:()=>{menuCopy();deleteSel();}},
    {label:'Copy',kbd:MOD+'C',run:menuCopy},
    {label:'Paste',kbd:MOD+'V',disabled:!Clip.items,run:()=>pasteObjs(p,pt)},
    {label:'Duplicate',kbd:MOD+'D',run:duplicateSel},
    {label:'Delete',kbd:'Del',disabled:locked,run:deleteSel}
  ];
  for(const f of MenuHooks) f(L,items,p,locked);
  L.push('-',
    {label:'Bring to front',kbd:KB.front,run:()=>arrange('front')},
    {label:'Bring forward',kbd:KB.fwd,run:()=>arrange('forward')},
    {label:'Send backward',kbd:KB.bwd,run:()=>arrange('backward')},
    {label:'Send to back',kbd:KB.back,run:()=>arrange('back')},
    '-',{label:locked?'Unlock':'Lock',run:toggleLock});
  Menu.open(at,L);
}
function pageMenu(hit,at){
  const L=[
    {label:'Paste',kbd:MOD+'V',disabled:!Clip.items,run:()=>pasteObjs(hit.p,{x:hit.x,y:hit.y})},
    {label:'Select all objects on this page',kbd:hit.p.objs.some(selectable)?MOD+'A':'',disabled:!hit.p.objs.some(selectable),run:()=>Sel.set(hit.p.id,hit.p.objs.filter(selectable).map(o=>o.id))}
  ];
  Hooks.pageMenu?.(L,hit);
  Menu.open(at,L);
}

/* ===== Keyboard ===== */
const focusFree=()=>{const a=document.activeElement;return !a||a===document.body||(!!a.closest?.('#desk')&&!a.closest('.cm-pop')&&!a.closest('.pf,.ob-field'));};
const canEdit=()=>Sel.ids.size>0&&App.tool==='select'&&focusFree()&&!Overlay.custom;
Keys.bind('mod+z',()=>History.undoNow());
Keys.bind(['mod+shift+z','mod+y'],()=>History.redoNow());
Keys.bind(['delete','backspace'],()=>{if(!canEdit()) return false;deleteSel();});
Keys.bind('mod+d',()=>{if(!canEdit()) return false;duplicateSel();});
Keys.bind('mod+a',()=>{
  if(!canEdit()) return false;
  const p=Sel.p;Sel.set(p.id,p.objs.filter(selectable).map(o=>o.id));
});
/* Tab goes on from the field a selection took the focus from (Sel.from, set in Sel.set) while the page still has that focus; otherwise it cycles the selection */
Keys.bind(['tab','shift+tab'],e=>{
  const dir=e.shiftKey?-1:1,el=Sel.from;
  if(el?.isConnected&&document.activeElement===$('#desk')&&App.group==='sign'){
    Sel.from=null;
    const p=el.closest('#pages>.pw')?._v?.p,own=el.matches('.ob-field');
    if(p){
      if((own?FormFill:Fields).next(p,own?el._o:el._f,dir)) return;
      keepFocus(el);return false;/* past the first or last field: the browser's Tab goes on from it */
    }
  }
  /* Tab cycles the selection only while the page itself (body or #desk) has the focus: on any other control, such as a page link or a button of the selection's bar, it is the browser's */
  const at=document.activeElement;
  if(!canEdit()||(at&&at!==document.body&&at!==$('#desk'))) return false;
  cycleSel(dir);
});
/* The place in the form lasts until the page loses the focus or something is pressed. A window that loses the focus blurs #desk too, but leaves it the active element */
Boot.push(()=>{
  const desk=$('#desk');
  desk.addEventListener('blur',()=>{if(document.activeElement!==desk) Sel.from=null;});
  window.addEventListener('pointerdown',()=>{Sel.from=null;},true);
});
Keys.bind(['mod+]'],()=>{if(!canEdit()) return false;arrange('forward');});
Keys.bind(['mod+['],()=>{if(!canEdit()) return false;arrange('backward');});
Keys.bind(['mod+shift+]','mod+shift+}'],()=>{if(!canEdit()) return false;arrange('front');});
Keys.bind(['mod+shift+[','mod+shift+{'],()=>{if(!canEdit()) return false;arrange('back');});
/* Ctrl+Shift+V pastes in place. It must return false (the browser's own paste event has to happen); on a held key's repeats it returns undefined, so the repeats are cancelled and paste nothing */
Keys.bind('mod+shift+v',e=>{
  if(e.repeat) return;
  if(!Home.on&&!Org.on&&App.pages.length) PasteMark.arm();
  return false;
});
const ARROWS=['arrowleft','arrowright','arrowup','arrowdown'];
Keys.bind([...ARROWS,...ARROWS.map(k=>'shift+'+k)],e=>{
  if(canEdit()){
    const s=e.shiftKey?10:1,d={ArrowLeft:[-s,0],ArrowRight:[s,0],ArrowUp:[0,-s],ArrowDown:[0,s]}[e.key];
    nudge(d[0],d[1]);return;
  }
  if(e.shiftKey||e.key==='ArrowUp'||e.key==='ArrowDown') return false;
  const d=$('#desk');
  if(!App.pages.length||d.scrollWidth>d.clientWidth+1) return false;
  goToPage(App.cur+(e.key==='ArrowRight'?1:-1));
});
Hooks.escape=()=>{
  if(Hooks.escapeFirst?.()) return true;
  if(Sel.ids.size){Sel.clear();return true;}
  return false;
};
document.addEventListener('copy',e=>{
  if(isTyping(e.target)||!canEdit()) return;
  const s=getSelection();
  if(s&&!s.isCollapsed) return;
  if(copySel()){e.clipboardData?.setData('text/plain',Clip.stamp);e.preventDefault();}
});
document.addEventListener('cut',e=>{
  if(isTyping(e.target)||!canEdit()) return;
  const s=getSelection();
  if(s&&!s.isCollapsed) return;
  if(copySel()){e.clipboardData?.setData('text/plain',Clip.stamp);e.preventDefault();deleteSel();}
});
/* The mouse or pen's place, kept for paste: Ctrl+V pastes where the pointer is. Touch has no pointer to speak of, so a touch press forgets the place (the paste then lands on the visible middle of the page) */
const PastePtr={
  x:null,y:null,
  ev(e){
    if(e.pointerType==='touch'){this.x=this.y=null;return;}
    if(e.pointerType==='mouse'||e.pointerType==='pen'){this.x=e.clientX;this.y=e.clientY;}
  },
  clear(){this.x=this.y=null;}
};
for(const t of ['pointermove','pointerdown']) window.addEventListener(t,e=>PastePtr.ev(e),{capture:true,passive:true});
document.documentElement.addEventListener('pointerleave',()=>PastePtr.clear());
/* The page under the pointer, as {v,p,x,y} (native points), or null when the pointer isn't over a page (keyboard only, over a side panel, a menu, a dialog, the selection bar, a comment pop-up, the home page, a page gutter) */
function pasteAnchor(){
  if(PastePtr.x==null||Home.on||Org.on||Dialog.stack.length||!App.pages.length) return null;
  const x=PastePtr.x,y=PastePtr.y,d=$('#desk').getBoundingClientRect();
  if(x<d.left||x>d.right||y<d.top||y>d.bottom) return null;
  const el=document.elementFromPoint(x,y);
  if(!el||!el.closest('#desk')||el.closest('.cm-pop,.so-bar,#welcome')) return null;
  return pageAtPoint(x,y);
}
const isFolioStamp=t=>/^folio:(objects|pages):/.test(String(t||'').trim());
/* Folio's own copy is what the clipboard holds: its stamp is the text, or the stamp could not be written */
const folioHeld=t=>!!Clip.items&&(t===Clip.stamp||Clip.loose);
/* Ctrl+Shift+V pastes in place. The keydown marks it pending and starts a short timer; the paste event, if it comes, takes the mark and pastes in place itself. If the timer runs first the paste event is swallowed, so one press is one paste; the swallow ends at the next key press (not a repeat) or after a second */
const PasteMark={
  st:null,timer:0,at:0,
  arm(){
    clearTimeout(this.timer);
    this.st='pending';
    this.timer=setTimeout(()=>this.fire(),100);
  },
  take(){
    const s=this.st;
    if(s==='pending'){clearTimeout(this.timer);this.st=null;return 'inPlace';}
    if(s==='spent'){this.st=null;return Date.now()-this.at<1000?'spent':null;}
    return null;
  },
  fire(){
    if(this.st!=='pending') return;
    if(Dialog.stack.length||Org.on||Home.on||isTyping(document.activeElement)||!App.pages.length){this.st=null;return;}
    this.st='spent';this.at=Date.now();
    pasteProbe(pasteAnchor(),{ask:false});
  }
};
window.addEventListener('keydown',e=>{if(!e.repeat&&PasteMark.st==='spent') PasteMark.st=null;},true);
/* Paste when there was no paste event to read (the timer), or when the event holds nothing readable (a picture another program copied, which Chrome gives a paste as plain text). Reads the clipboard: with ask (a paste event, so a key press the user just made) the browser may show its clipboard prompt (Chrome asks once, Firefox shows its Paste button each time); without it, only if that permission is already granted */
async function pasteProbe(at,o){
  const ask=!!o?.ask,ok=()=>!Dialog.stack.length&&!Org.on&&!Home.on&&App.pages.length&&!isTyping(document.activeElement);
  const mine=()=>{if(Clip.items) pasteObjs(null,null,'inPlace');};
  let items=null;
  if(ask){
    try{items=await navigator.clipboard.read();}
    catch(e){if(ok()) toast(`Press ${MOD}V to paste a picture.`);return;}
  }else{
    try{
      const s=await navigator.permissions.query({name:'clipboard-read'});
      if(s.state==='granted') items=await navigator.clipboard.read();
    }catch(e){items=null;}
  }
  if(!ok()) return;
  if(!items){mine();return;}
  let file=null,txt=null;
  try{
    for(const it of items){file=await clipItemImage(it);if(file) break;}
    if(!file) for(const it of items) if(it.types.includes('text/plain')){txt=await (await it.getType('text/plain')).text();break;}
  }catch(e){if(!ask){if(ok()) mine();return;}if(ok()) toast(`Press ${MOD}V to paste a picture.`);return;}
  if(!ok()) return;
  if(file){
    const sp=pastePlace(at),as=await loadImages([file]);
    if(!as.length) return;
    if(!ok()){as.forEach(a=>Img.discard(a));return;}
    placeMany(as,sp);
    return;
  }
  if(txt==null||!txt.trim()) return;
  if(folioHeld(txt)){mine();return;}
  if(isFolioStamp(txt)) return;
  pasteText({clipboardData:{getData:()=>txt},preventDefault(){}},{at,inPlace:false});
}
document.addEventListener('paste',e=>{
  const mk=PasteMark.take();
  if(isTyping(e.target)||!App.pages.length||Dialog.stack.length) return;
  /* The home page keeps the document loaded behind it, and Organize shows its own pages: no paste onto a page nobody sees (S-clip-21). v1.5.1 (pageclip.js) defines Hooks.orgPaste and decides there what a paste does in Organize */
  if(Home.on) return;
  if(Org.on){Hooks.orgPaste?.(e);return;}
  if(document.activeElement?.closest?.('#thumbs .thumb')&&Hooks.sidePaste?.(e)) return;
  if(mk==='spent'){e.preventDefault();return;}
  const ctx={at:pasteAnchor(),inPlace:mk==='inPlace'};
  if(Hooks.paste?.(e,ctx)) return;
  const t=e.clipboardData?.getData('text/plain')||'';
  if(ctx.inPlace){
    if(folioHeld(t)){e.preventDefault();pasteObjs(null,null,'inPlace');}
    else if(!t){e.preventDefault();pasteProbe(ctx.at,{ask:true});}
    return;
  }
  if(folioHeld(t)||(Clip.items&&!t)){e.preventDefault();pasteObjs(ctx.at?.p,ctx.at);}
});

/* ===== Wiring ===== */
bus.on('reset',()=>{History.clear();Sel.page=null;Sel.ids=new Set();Overlay.custom=null;Overlay.update();});/* the clipboard stays: it pastes into other documents (stage 7 part 2c) */
bus.on('pages',()=>{Sel.prune();Overlay.update();});
bus.on('zoom',()=>Overlay.update());
bus.on('tool',()=>Overlay.update());
Boot.push(()=>{
  Overlay.init();History.ui();
  const desk=$('#desk');
  new ResizeObserver(()=>Overlay.update()).observe($('#pages'));
  desk.addEventListener('pointerdown',e=>{if(!e.target.closest('input,textarea,select,button,a,[contenteditable]')) desk.focus({preventScroll:true});},true);
  desk.addEventListener('contextmenu',e=>{
    if(!App.pages.length||App.tool!=='select'||e.target.closest('.textLayer span,input,textarea,select,.so-bar,#welcome')) return;
    e.preventDefault();
    if(e.pointerType==='touch'||Date.now()-lpAt<1000||Overlay.custom) return;
    const at={x:e.clientX,y:e.clientY};
    if(e.target.closest('#selo .so-box')){objMenu(at);return;}
    const ob=e.target.closest('.ly-objs .ob'),hit=pageAtPoint(e.clientX,e.clientY);
    if(ob&&hit){const id=ob.dataset.oid;if(!(Sel.page===hit.p.id&&Sel.ids.has(id))) Sel.set(hit.p.id,[id]);objMenu(at);return;}
    if(hit) pageMenu(hit,at);
  });
  onLongPress(desk,(el,pt)=>{
    if(App.tool!=='select'||Overlay.custom) return;
    if(!el.closest('#selo')){
      const hit=pageAtPoint(pt.x,pt.y),id=el.dataset.oid;
      if(!hit||!id) return;
      if(!(Sel.page===hit.p.id&&Sel.ids.has(id))) Sel.set(hit.p.id,[id]);
    }
    objMenu(pt);
  },'.ly-objs .ob,#selo .so-box');
});
