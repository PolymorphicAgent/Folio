
/* ===== Stage 4 part 1: Organize pages, and page actions in the sidebar ===== */
Object.assign(ICONS,{
  selpg:'<rect x="4" y="4" width="16" height="16" rx="2" stroke-dasharray="3.2 2.6"/><path d="M8.5 12.25l2.4 2.4 4.6-4.9"/>'
});

/* ===== Page operations (pure, unit-tested) ===== */
/* New order (as old indices) after moving the pages at `from` (ascending) to the insertion point `to` of the old order */
function moveIdx(n,from,to){
  const set=new Set(from),rest=[];
  for(let i=0;i<n;i++) if(!set.has(i)) rest.push(i);
  rest.splice(to-from.filter(i=>i<to).length,0,...from);
  return rest;
}
/* A copy of a page with fresh ids. Links between its objects follow the copy; an image that was taken
   from another page's content becomes a plain image, as duplicated objects do. `hid` is copied as is. */
/* A name for a copy: name_2, name_3… (a name ending in _N counts on from N), not in taken */
function dupName(n,taken){const m=String(n).match(/^(.*)_(\d+)$/),st=m?m[1]:String(n);let i=m?+m[2]+1:2;while(taken.has(`${st}_${i}`)) i++;return `${st}_${i}`;}
function clonePage(p){
  const c=JSON.parse(JSON.stringify(p)),ids=new Map();
  c.id=uid('p');
  if(c.src!=null) c.fdup=uid('d');/* the copy's own PDF form fields: their values are keyed apart (fkey) */
  for(const o of c.objs){const n=uid('o');ids.set(o.id,n);o.id=n;for(const r of o.ann?.re||[]) r.id=uid('r');}
  for(const o of c.objs){
    if(o.patch) o.patch=ids.get(o.patch)||o.patch;
    if(o.ot) o.ot=[ids.get(o.ot[0])||o.ot[0],...o.ot.slice(1)];/* a mark on an object's text points at the copy's own */
    if(o.from){
      if(o.from.p===p.id){o.from.p=c.id;if(o.from.patch) o.from.patch=ids.get(o.from.patch)||o.from.patch;}
      else{delete o.from;delete o.z;}/* an added image now: no stale order */
    }
  }
  return c;
}
/* ===== end of page operations ===== */

/* Pages selected in the sidebar or the Organize grid (page ids). The sidebar marks them only when there are several. */
const PageSel={
  ids:new Set(),anchor:null,
  has(id){return this.ids.has(id);},
  list(){return App.pages.filter(p=>this.ids.has(p.id));},
  idx(){const out=[];App.pages.forEach((p,i)=>{if(this.ids.has(p.id)) out.push(i);});return out;},
  set(ids,anchor){this.ids=new Set(ids);if(anchor!==undefined) this.anchor=anchor;this.paint();},
  clear(){this.set([],null);},
  toggle(id){const s=new Set(this.ids);if(s.has(id)) s.delete(id);else s.add(id);this.set([...s],id);},
  range(id){
    this.anchor||=App.pages[App.cur]?.id||id;
    const a=App.pages.findIndex(p=>p.id===this.anchor),b=App.pages.findIndex(p=>p.id===id);
    if(a<0||b<0){this.set([id],id);return;}
    this.set(App.pages.slice(Math.min(a,b),Math.max(a,b)+1).map(p=>p.id));
  },
  /* the pages a drag carries: the selection if it includes this page, otherwise just this page */
  grab(p){if(!this.has(p.id)) this.set([p.id],p.id);return this.idx();},
  prune(){
    const live=new Set(App.pages.map(p=>p.id));
    if(this.anchor&&!live.has(this.anchor)) this.anchor=null;
    this.set([...this.ids].filter(id=>live.has(id)));
  },
  /* what a page action applies to: the selection, or else the current page */
  target(){const l=this.list();return l.length?l:App.pages[App.cur]?[App.pages[App.cur]]:[];},
  /* what a page action applies to outside Organize: the selection when Organize is open or it holds several pages (the sidebar
     marks only those), otherwise the page in view; a lone selected page is invisible there, so it isn't the target */
  acting(){return Org.on||this.ids.size>1?this.target():App.pages[App.cur]?[App.pages[App.cur]]:[];},
  paint(){
    const multi=this.ids.size>1;
    for(const v of Thumbs.views.values()) v.btn.classList.toggle('sel',multi&&this.ids.has(v.p.id));
    Org.paintSel();
    bus.emit('pagesel');
  }
};

/* ===== Page changes: each one is an undo step, then a rebuild ===== */
const Pages={
  keep:null,
  label:(n,verb)=>n===1?verb+' page':`${verb} ${n} pages`,
  /* Before a change: the undo step, and where the current page sits on screen */
  begin(label){
    History.push(label);
    const p=App.pages[App.cur],v=viewOf(p);
    this.keep=p?{id:p.id,i:App.cur,off:v?v.wrap.offsetTop-$('#desk').scrollTop:0}:null;
  },
  /* After it: rebuild and make page `cur` current. If the current page stays current, it stays put on screen. */
  done(cur){
    const k=this.keep,d=$('#desk');
    this.keep=null;markDirty();
    let i=cur?App.pages.findIndex(p=>p.id===cur):-1;
    if(i<0&&k) i=App.pages.findIndex(p=>p.id===k.id);
    if(i<0) i=k?k.i:0;
    App.cur=clamp(i,0,Math.max(0,App.pages.length-1));
    Viewer.build();
    const p=App.pages[App.cur],v=viewOf(p);
    if(v){
      Viewer.jump=App.cur;clearTimeout(Viewer.jumpT);Viewer.jumpT=setTimeout(()=>{Viewer.jump=null;},400);
      d.scrollTop=k&&k.id===p.id?v.wrap.offsetTop-k.off:Math.max(0,v.wrap.offsetTop-14);
    }
    updatePager();Thumbs.mark(App.cur);bus.emit('cur',App.cur);
    Org.reveal(p?.id);
  },
  move(from,to){
    if(!from.length) return;
    const order=moveIdx(App.pages.length,from,to);
    if(order.every((v,i)=>v===i)) return;
    const moving=from.map(i=>App.pages[i]);
    this.begin(this.label(moving.length,'Move'));
    App.pages=order.map(i=>App.pages[i]);
    PageSel.set(moving.map(p=>p.id),moving[0].id);
    this.done();
  },
  rotate(list,deg){
    if(!list.length) return;
    this.begin(this.label(list.length,'Rotate'));
    for(const p of list){
      p.rot=((((p.rot||0)+deg)%360)+360)%360;
      const R=rotOf(p);
      for(const o of p.objs) if(o.type==='note') o.rot=R?360-R:0;/* notes stay upright */
    }
    this.done();
  },
  /* o: quiet (no toast), msg (the toast's verb: 'cut' says "Page cut"; the undo step is still one "Delete"). Returns true when the pages were removed */
  remove(list,o={}){
    if(!list.length) return false;
    if(list.length>=App.pages.length){toast('A document needs at least one page.');return false;}
    const ids=new Set(list.map(p=>p.id)),first=App.pages.findIndex(p=>ids.has(p.id));
    this.begin(this.label(list.length,'Delete'));
    const gone=ids.has(this.keep?.id);
    App.pages=App.pages.filter(p=>!ids.has(p.id));
    const next=App.pages[Math.min(first,App.pages.length-1)];
    PageSel.set([next.id],next.id);
    this.done(Org.on||gone?next.id:null);
    if(!o.quiet){const w=o.msg||'deleted';toast(list.length===1?'Page '+w:`${list.length} pages ${w}`,{action:{label:'Undo',run:()=>History.undoNow()}});}
    return true;
  },
  duplicate(list){
    if(!list.length) return;
    this.begin(this.label(list.length,'Duplicate'));
    const copies=list.map(clonePage),last=Math.max(...list.map(p=>App.pages.indexOf(p))),taken=fieldNames();
    /* fields you made get new names on each copy (Text1 → Text1_2), so the copies don't share values */
    for(const c of copies){const m=new Map();for(const o of c.objs) if(o.type==='field'&&o.name){if(!m.has(o.name)){const n=dupName(o.name,taken);m.set(o.name,n);taken.add(n);}o.name=m.get(o.name);}}
    App.pages.splice(last+1,0,...copies);
    PageSel.set(copies.map(p=>p.id),copies[0].id);
    this.done(copies[0].id);
  },
  /* A blank page shaped like the page before it (as that page is shown, rotation included) */
  insertBlank(at){
    at=clamp(at,0,App.pages.length);
    const r=App.pages[at-1]||App.pages[at],d=r&&dispSize(r),[w,hh]=d?[d.w,d.h]:PAPER[defaultPaper()];
    this.begin('Insert blank page');
    const p=blankPage(w,hh);
    App.pages.splice(at,0,p);
    PageSel.set([p.id],p.id);
    this.done(p.id);
  },
  pick(at){
    const inp=$('#f-open');
    inp.accept='.pdf,application/pdf,image/*,.heic,.heif,.avif,.svg';
    inp.onchange=()=>{const f=[...inp.files];inp.value='';this.insertFiles(f,at);};
    inp.click();
  },
  async insertFiles(files,at){
    const kinds=await Promise.all(files.map(f=>sniff(f).catch(()=>null)));
    const pdfs=files.filter((f,i)=>kinds[i]==='pdf'),imgs=files.filter((f,i)=>kinds[i]==='image'),skip=files.length-pdfs.length-imgs.length;
    if(skip) toast(`${skip===1?'1 file was':skip+' files were'} skipped. Folio inserts PDFs and images.`);
    const before=new Set(App.pages.map(p=>p.id));
    at=clamp(at,0,App.pages.length);
    for(const f of pdfs) at=await insertPdf(f,at);
    if(imgs.length) await imagesIn(imgs,at);
    const added=App.pages.filter(p=>!before.has(p.id));
    if(added.length){PageSel.set(added.map(p=>p.id),added[0].id);Org.reveal(added[0].id);}
  },
  /* Insertion point after the selection, or after the current page */
  after(){const L=PageSel.list();return L.length?App.pages.indexOf(L[L.length-1])+1:App.cur+1;},
  insertMenu(at){
    const i=this.after();
    Menu.open(at,[
      {label:`Blank page after page ${i}`,icon:'filePlus',run:()=>this.insertBlank(i)},
      {label:`PDF or images after page ${i}…`,icon:'open',run:()=>this.pick(i)}
    ]);
  },
  /* The page menu shared by the sidebar and the Organize grid */
  menu(){
    const L=PageSel.target(),n=L.length,first=App.pages.indexOf(L[0]),last=App.pages.indexOf(L[n-1]),s=n>1?` ${n} pages`:' page';
    return [
      {label:'Rotate clockwise',icon:'rotR',kbd:Org.on?'R':'',run:()=>this.rotate(L,90)},
      {label:'Rotate counterclockwise',icon:'rotL',kbd:Org.on?'Shift+R':'',run:()=>this.rotate(L,-90)},
      {label:'Duplicate'+s,icon:'dup',kbd:Org.on?MOD+'D':'',run:()=>this.duplicate(L)},
      {label:'Extract'+s+'…',icon:'extract',run:()=>Out.extract(L)},
      '-',
      {label:'Insert blank page before',run:()=>this.insertBlank(first)},
      {label:'Insert blank page after',run:()=>this.insertBlank(last+1)},
      {label:'Insert PDF or images after…',icon:'filePlus',run:()=>this.pick(last+1)},
      '-',
      {label:'Delete'+s,icon:'trash',kbd:'Del',disabled:n>=App.pages.length,run:()=>this.remove(L)},
      ...(Org.on?[]:['-',{label:'Organize pages',icon:'grid',run:()=>setGroup('organize')}])
    ];
  }
};

/* ===== Organize: every page in a grid ===== */
class OrgView extends FrameView{
  constructor(p){
    super(p);
    this.rs=0;
    const b=(ic,label,act)=>h('button',{type:'button',class:'og-b',tabindex:'-1',title:label,'aria-label':label,html:icon(ic,'i s'),
      onclick:e=>{e.stopPropagation();Org.act(this,act);}});
    this.num=h('span','og-n');
    this.card=h('div',{class:'og-card',role:'option',tabindex:'-1','aria-selected':'false'},
      h('div','og-frame',this.wrap,h('div','og-tools',b('rotL','Rotate left','rotl'),b('rotR','Rotate right','rotr'),b('trash','Delete','del'))),this.num);
    this.card._v=this;
  }
  zoom(){return this.z;}
  geom(){super.geom();const d=dispSize(this.p),S=Org.size;this.z=Math.min(S/d.w,S*1.3/d.h);this.wrap.style.setProperty('--z',this.z);}
  scale(){return this.z*Math.min(2,devicePixelRatio||1);}
  needs(){return Org.on&&this.p.src!=null&&(!this.canvas||this.rs<this.scale()*0.8||(this.hk||'')!==hidKey(this.p));}
  prio(){return Org.on&&this.visible?50+Math.abs(this.index-App.cur):Infinity;}
  release(){super.release();this.rs=0;}
  async render(){
    const src=App.sources.get(this.p.src);
    if(!src) return;
    const page=await src.pdf.getPage(this.p.si+1);
    if(!this.alive||!this.needs()) return;
    const s=this.scale(),hk=hidKey(this.p),c=await paintPage(page,s,this,this.p.hid);
    if(!this.alive) return;
    this.setCanvas(c);this.setOver(c._over);this.rs=s;this.hk=hk;
    if(hk!==hidKey(this.p)) Render.q.add(this);
  }
  /* Borrow pixels from another view of the same source page while this one renders */
  seed(v){
    const c=v?.canvas;
    if(this.canvas||!c||!c.width||hidKey(this.p)||v.p.src!==this.p.src||v.p.si!==this.p.si) return;
    const s=Math.min(this.scale(),c.width/this.p.w),w=Math.max(1,Math.round(this.p.w*s)),hh=Math.max(1,Math.round(this.p.h*s));
    const n=document.createElement('canvas');n.width=w;n.height=hh;
    const x=n.getContext('2d');x.imageSmoothingQuality='high';x.drawImage(c,0,0,w,hh);
    this.setCanvas(n);this.rs=s;
  }
}
const Org={
  on:false,views:new Map(),size:clamp(Prefs.get('orgSize',150)|0,90,320),prev:'view',host:null,grid:null,
  init(){
    const host=this.host=$('#org'),g=this.grid=h('div',{class:'og',role:'listbox','aria-label':'Pages','aria-multiselectable':'true'}),mark=h('div','og-mark');
    g.append(mark);host.append(g);
    host.style.setProperty('--og-w',this.size+'px');
    IO.org=new IntersectionObserver(es=>{for(const en of es){const v=en.target._v;if(!v) continue;v.visible=en.isIntersecting;if(v.visible) Render.want(v);}},{root:host,rootMargin:'400px 0px'});
    sortable(g,{item:'.og-card',marker:mark,scroller:host,dragSet:el=>PageSel.grab(el._v.p),onDrop:(f,t)=>Pages.move(f,t),
      ghost:gh=>gh.style.setProperty('--og-w',this.size+'px')});
    host.addEventListener('click',e=>{
      const c=e.target.closest('.og-card');
      if(c) this.click(e,c._v);
      else if(!e.target.closest('button')) PageSel.clear();
    });
    g.addEventListener('dblclick',e=>{const c=e.target.closest('.og-card');if(c&&!e.target.closest('.og-b')) this.open(c._v.index);});
    g.addEventListener('keydown',e=>this.key(e));
    g.addEventListener('contextmenu',e=>{
      const c=e.target.closest('.og-card');
      if(!c||g.classList.contains('sorting')) return;
      e.preventDefault();
      const v=c._v;
      if(!PageSel.has(v.p.id)){PageSel.set([v.p.id],v.p.id);setCur(v.index);}
      this.focus(v,false);
      Menu.open({x:e.clientX,y:e.clientY},Pages.menu());
    });
  },
  show(){
    if(this.on||!App.pages.length) return;
    this.on=true;
    Sel.clear();Menu.close();CmPop.close();SelBar.hide();getSelection()?.removeAllRanges();
    $('#app').classList.add('organizing');
    const p=App.pages[App.cur];
    if(PageSel.ids.size<=1&&p) PageSel.set([p.id],p.id);
    this.build();
    this.reveal(p?.id,'center');
  },
  hide(){
    if(!this.on) return;
    this.on=false;
    $('#app').classList.remove('organizing');
    for(const [id,v] of this.views) this.drop(v,id);
    if(App.pages.length){goToPage(App.cur);Thumbs.mark(App.cur);}/* the sidebar shows where you are */
    for(const V of [Viewer.views,Thumbs.views]) for(const v of V.values()) if(v.visible) Render.want(v);
    stripEnable();/* page actions now act on the page in view, not on Organize's selection */
  },
  /* Open a page in the group you came from */
  open(i){App.cur=clamp(i,0,App.pages.length-1);setGroup(this.prev||'view');},
  build(){
    if(!this.on) return;
    const g=this.grid,seen=new Set();
    for(const p of App.pages){const v=this.views.get(p.id);if(v&&(v.p.src!==p.src||v.p.si!==p.si)) this.drop(v,p.id);}
    let ref=g.firstChild;
    App.pages.forEach((p,i)=>{
      let v=this.views.get(p.id);
      if(!v){v=new OrgView(p);this.views.set(p.id,v);IO.org.observe(v.card);}
      v.p=p;v.index=i;v.geom();syncObjs(v);
      if(!v.canvas){
        v.seed(Viewer.views.get(p.id));v.seed(Thumbs.views.get(p.id));
        for(const o of this.views.values()){if(v.canvas) break;if(o!==v) v.seed(o);}
      }
      v.num.textContent=i+1;v.card.setAttribute('aria-label','Page '+(i+1));
      if(v.card===ref) ref=ref.nextSibling;else g.insertBefore(v.card,ref);
      seen.add(p.id);
    });
    for(const [id,v] of this.views) if(!seen.has(id)) this.drop(v,id);
    this.paintSel();stripEnable();
    for(const v of this.views.values()) if(v.visible) Render.want(v);
    const a=document.activeElement;/* moving a focused card in the DOM drops its focus */
    if(!a||a===document.body){const v=this.views.get(App.pages[App.cur]?.id);if(v) this.focus(v,false);}
  },
  drop(v,id){IO.org.unobserve(v.card);v.destroy();v.card.remove();this.views.delete(id);},
  paintSel(){
    if(!this.on) return;
    for(const v of this.views.values()){
      const on=PageSel.has(v.p.id);
      if(v.card.classList.contains('sel')!==on){v.card.classList.toggle('sel',on);v.card.setAttribute('aria-selected',String(on));}
    }
    const n=PageSel.ids.size,c=$('#strip .og-count');
    if(c) c.textContent=n?`${n} of ${App.pages.length} selected`:plural(App.pages.length,'page');
    stripEnable();
  },
  reveal(id,block='nearest'){
    if(!this.on||!id) return;
    const v=this.views.get(id);
    if(!v) return;
    v.card.scrollIntoView({block});
    this.focus(v,false);
  },
  /* One card is in the Tab order at a time */
  focus(v,scroll=true){
    for(const x of this.views.values()) if(x!==v&&x.card.tabIndex!==-1) x.card.tabIndex=-1;
    v.card.tabIndex=0;v.card.focus({preventScroll:true});
    if(scroll) v.card.scrollIntoView({block:'nearest'});
  },
  click(e,v){
    const id=v.p.id;
    if(e.shiftKey) PageSel.range(id);
    else if(e.ctrlKey||e.metaKey) PageSel.toggle(id);
    else PageSel.set([id],id);
    setCur(v.index);this.focus(v,false);
  },
  /* Card buttons act on their own page unless it's part of the selection */
  act(v,what){
    const L=v&&!PageSel.has(v.p.id)?[v.p]:this.on?PageSel.list():PageSel.target();
    if(!L.length) return;
    if(what==='rotl') Pages.rotate(L,-90);
    else if(what==='rotr') Pages.rotate(L,90);
    else if(what==='dup') Pages.duplicate(L);
    else if(what==='del') Pages.remove(L);
  },
  cols(){
    let n=0,t=null;
    for(const p of App.pages){const v=this.views.get(p.id);if(!v) break;const y=v.card.offsetTop;if(t==null) t=y;else if(y!==t) break;n++;}
    return Math.max(1,n);
  },
  key(e){
    const v=e.target.closest?.('.og-card')?._v,k=e.key,mod=e.ctrlKey||e.metaKey,n=App.pages.length;
    if(mod&&!e.altKey&&(k==='a'||k==='A')){e.preventDefault();PageSel.set(App.pages.map(p=>p.id));return;}
    if(mod&&!e.altKey&&(k==='d'||k==='D')){e.preventDefault();this.act(null,'dup');return;}
    if(!v) return;
    if(k==='Delete'||k==='Backspace'){e.preventDefault();this.act(null,'del');return;}
    if((k==='r'||k==='R')&&!mod&&!e.altKey){e.preventDefault();this.act(null,e.shiftKey?'rotl':'rotr');return;}
    if(k==='Escape'){if(PageSel.ids.size){e.preventDefault();PageSel.clear();}return;}
    if(k==='Enter'){e.preventDefault();this.open(v.index);return;}
    if(k===' '){e.preventDefault();PageSel.toggle(v.p.id);return;}
    const i=v.index,cols=this.cols(),j={ArrowRight:i+1,ArrowLeft:i-1,ArrowDown:i+cols,ArrowUp:i-cols,Home:0,End:n-1}[k];
    if(j==null) return;
    e.preventDefault();
    if(mod){/* move the selected pages one step */
      const from=PageSel.has(v.p.id)?PageSel.idx():[i],a=from[0],b=from[from.length-1];
      Pages.move(from,clamp({ArrowRight:b+2,ArrowLeft:a-1,ArrowDown:b+1+cols,ArrowUp:a-cols,Home:0,End:n}[k],0,n));
      return;
    }
    const t=clamp(j,0,n-1),id=App.pages[t].id;
    if(e.shiftKey) PageSel.range(id);else PageSel.set([id],id);
    setCur(t);this.focus(this.views.get(id));
  },
  /* Extras at the end of the Organize strip: thumbnail size and the selection count */
  strip(){
    for(const id of ['org-rotl','org-rotr','org-dup','org-del','extract']) $(`#strip [data-act="${id}"]`)?.setAttribute('data-need','sel');
    const r=h('input',{type:'range',min:'90',max:'320',step:'10',value:String(this.size),'aria-label':'Thumbnail size'});
    r.addEventListener('input',()=>this.resize(+r.value));
    $('#strip').append(h('span','sep'),h('label',{class:'og-size',title:'Thumbnail size',html:icon('grid','i s')},r),h('span',{class:'og-count','aria-live':'polite'}));
    this.paintSel();stripEnable();
  },
  resize(px){
    this.size=px;Prefs.set('orgSize',px);this.host.style.setProperty('--og-w',px+'px');
    for(const v of this.views.values()) v.geom();
    this.rerender();
  },
  rerender:debounce(()=>{for(const v of Org.views.values()) if(v.visible) Render.want(v);},150),
  selectMenu(at){
    const pick=f=>{const L=App.pages.filter(f);PageSel.set(L.map(p=>p.id),L[0]?.id??null);if(L[0]) this.reveal(L[0].id);};
    const wide=p=>{const d=dispSize(p);return d.w>d.h;},tall=p=>{const d=dispSize(p);return d.h>d.w;};
    Menu.open(at,[
      {label:'All pages',kbd:MOD+'A',run:()=>pick(()=>true)},
      {label:'Odd pages',run:()=>pick((p,i)=>i%2===0)},
      {label:'Even pages',run:()=>pick((p,i)=>i%2===1)},
      {label:'Portrait pages',run:()=>pick(tall)},
      {label:'Landscape pages',run:()=>pick(wide)},
      '-',
      {label:'Invert selection',run:()=>pick(p=>!PageSel.has(p.id))},
      {label:'Select none',disabled:!PageSel.ids.size,run:()=>PageSel.clear()}
    ]);
  }
};

/* ===== Wiring ===== */
[
  {id:'org-insert',label:'Insert',icon:'filePlus',run:()=>Pages.insertMenu($('#strip [data-act="org-insert"]'))},
  {id:'org-rotl',label:'Rotate left',icon:'rotL',kbd:'Shift+R',run:()=>Org.act(null,'rotl')},
  {id:'org-rotr',label:'Rotate right',icon:'rotR',kbd:'R',run:()=>Org.act(null,'rotr')},
  {id:'org-dup',label:'Duplicate',icon:'dup',kbd:MOD+'D',run:()=>Org.act(null,'dup')},
  {id:'org-del',label:'Delete',icon:'trash',kbd:'Del',run:()=>Org.act(null,'del')},
  {id:'org-select',label:'Select',icon:'selpg',run:()=>Org.selectMenu($('#strip [data-act="org-select"]'))}
].forEach(a=>Actions.add(a));
Object.assign(group('organize'),{items:['org-insert','|','org-rotl','org-rotr','org-dup','org-del','|','org-select'],note:'',bare:true});
{
  const rs0=renderStrip;
  renderStrip=function(){rs0();if(App.group==='organize') Org.strip();};
  const ref0=Viewer.refresh;
  Viewer.refresh=function(p){ref0.call(this,p);const v=Org.on&&Org.views.get(p.id);if(v){v.geom();syncObjs(v);}};
  const prio0=PageView.prototype.prio;
  PageView.prototype.prio=function(){return Org.on?Infinity:prio0.call(this);};/* the page view waits while the grid is up */
  const trim0=Render.trim;
  Render.trim=function(){
    trim0.call(this);
    if(!Org.on) return;
    const L=[...Org.views.values()].filter(v=>v.canvas&&!v.visible);
    if(L.length>240){L.sort((a,b)=>Math.abs(b.index-App.cur)-Math.abs(a.index-App.cur));L.slice(0,L.length-240).forEach(v=>v.release());}
  };
  const find0=Find.open;
  Find.open=function(...a){if(Org.on) setGroup(Org.prev||'view');return find0.apply(this,a);};
  const menu0=Hooks.pageMenu;
  Hooks.pageMenu=(L,hit)=>{
    menu0?.(L,hit);
    L.push('-',{label:'Rotate page clockwise',icon:'rotR',run:()=>Pages.rotate([hit.p],90)},
      {label:'Rotate page counterclockwise',icon:'rotL',run:()=>Pages.rotate([hit.p],-90)},
      {label:'Delete page',icon:'trash',disabled:App.pages.length<2,run:()=>Pages.remove([hit.p])});
  };
}
bus.on('group',id=>{if(id==='organize') Org.show();else{Org.prev=id;Org.hide();}});
bus.on('pages',()=>{PageSel.prune();Org.build();});
bus.on('reset',()=>{PageSel.ids=new Set();PageSel.anchor=null;for(const [id,v] of Org.views) Org.drop(v,id);});
Boot.push(()=>{
  Org.init();
  /* Sidebar: drag to reorder; Ctrl or Shift+click to select several; right-click for page actions; Delete */
  const th=$('#thumbs'),mark=h('div','th-mark');
  th.append(mark);
  sortable(th,{item:'.thumb',axis:'y',marker:mark,scroller:$('#tp-pages'),dragSet:el=>PageSel.grab(el._v.p),onDrop:(f,t)=>Pages.move(f,t)});
  th.addEventListener('click',e=>{
    const b=e.target.closest('.thumb'),p=b?._v?.p;
    if(!p) return;
    if(document.activeElement!==b) b.focus({preventScroll:true});/* Safari doesn't focus a clicked button, and Copy pages looks for the focus here */
    if(e.shiftKey||e.ctrlKey||e.metaKey){e.preventDefault();e.stopPropagation();if(e.shiftKey) PageSel.range(p.id);else PageSel.toggle(p.id);return;}
    PageSel.set([p.id],p.id);
  },true);
  th.addEventListener('contextmenu',e=>{
    const b=e.target.closest('.thumb'),p=b?._v?.p;
    if(!p||th.classList.contains('sorting')) return;
    e.preventDefault();
    if(!PageSel.has(p.id)) PageSel.set([p.id],p.id);
    Menu.open({x:e.clientX,y:e.clientY},Pages.menu());
  });
  th.addEventListener('keydown',e=>{
    const p=e.target.closest('.thumb')?._v?.p;
    if(!p||e.ctrlKey||e.metaKey||e.altKey||(e.key!=='Delete'&&e.key!=='Backspace')) return;
    e.preventDefault();
    if(!PageSel.has(p.id)) PageSel.set([p.id],p.id);
    if(Pages.remove(PageSel.target())===true) PageClip.refocus(PageSel.list()[0]?.id);
  });
});
