
/* ===== Stage 1b: bookmarks, document panel, zoom tool, touch zoom ===== */
Object.assign(ICONS,{
  more:'<circle cx="6.5" cy="12" r="1.4" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none"/><circle cx="17.5" cy="12" r="1.4" fill="currentColor" stroke="none"/>',
  bmAdd:'<path d="M12.5 3.5h-6v17l5.5-4 5.5 4v-9"/><path d="M18 2.75v6.5M14.75 6h6.5"/>',
  rotL:'<path d="M4 4.5v4.75h4.75"/><path d="M4.4 9.25A7.75 7.75 0 1 1 5.3 16"/>',
  rotR:'<path d="M20 4.5v4.75h-4.75"/><path d="M19.6 9.25A7.75 7.75 0 1 0 18.7 16"/>',
  sort:'<path d="M7 4.5v15M4 16.5l3 3 3-3M13.5 6.5h7M13.5 11.5h5M13.5 16.5h3"/>'
});

/* Long-press for touch (context menus). Swallows only the click that ends the press. */
let lpAt=0;
function onLongPress(host,fn,sel){
  host.addEventListener('pointerdown',e=>{
    if(e.pointerType!=='touch') return;
    const t=sel?e.target.closest(sel):host;
    if(!t||!host.contains(t)) return;
    const x0=e.clientX,y0=e.clientY;
    const stop=()=>{clearTimeout(tm);host.removeEventListener('pointermove',mv);host.removeEventListener('pointerup',stop);host.removeEventListener('pointercancel',stop);};
    const mv=ev=>{if(Math.hypot(ev.clientX-x0,ev.clientY-y0)>10) stop();};
    const tm=setTimeout(()=>{
      stop();lpAt=Date.now();
      const eat=ev=>{ev.stopPropagation();ev.preventDefault();};
      window.addEventListener('click',eat,{capture:true,once:true});
      window.addEventListener('pointerup',()=>setTimeout(()=>window.removeEventListener('click',eat,true),80),{capture:true,once:true});
      navigator.vibrate?.(8);
      fn(t,{x:x0,y:y0});
    },520);
    host.addEventListener('pointermove',mv);host.addEventListener('pointerup',stop);host.addEventListener('pointercancel',stop);
  });
}

/* ===== Units ===== */
const Units={
  u:Prefs.get('units',defaultPaper()==='letter'?'in':'mm'),
  set(u){this.u=u;Prefs.set('units',u);bus.emit('units',u);},
  num(pt){return this.u==='in'?pt/72:this.u==='mm'?pt/72*25.4:pt;},
  fmt(pt){const f=this.u==='in'?100:this.u==='mm'?10:1;return String(Math.round(this.num(pt)*f)/f);},
  size(w,hh){return `${this.fmt(w)} × ${this.fmt(hh)} ${this.u}`;}
};
const PAPERS=[['Letter',612,792],['Legal',612,1008],['Tabloid',792,1224],['Executive',522,756],['A3',841.89,1190.55],['A4',595.28,841.89],['A5',419.53,595.28],['B5',498.9,708.66]];
function paperName(w,hh){
  const a=Math.min(w,hh),b=Math.max(w,hh),f=PAPERS.find(([,x,y])=>Math.abs(x-a)<2&&Math.abs(y-b)<2);
  return f?f[0]:null;
}
function pdfDate(s){
  const m=String(s||'').match(/^(?:D:)?(\d{4})(\d{2})?(\d{2})?(\d{2})?(\d{2})?(\d{2})?([Zz+\-])?(\d{2})?'?(\d{2})?/);
  if(!m) return null;
  const [,Y,Mo='01',D='01',H='00',Mi='00',S='00',tz,th='00',tm='00']=m;
  let t;
  if(!tz) t=new Date(+Y,+Mo-1,+D,+H,+Mi,+S).getTime();
  else{
    t=Date.UTC(+Y,+Mo-1,+D,+H,+Mi,+S);
    const off=(+th*60+ +tm)*60000;
    if(tz==='+') t-=off;else if(tz==='-') t+=off;
  }
  const d=new Date(t);
  return isNaN(d)?null:d;
}
const fmtDate=s=>{const d=pdfDate(s);return d?d.toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'}):null;};

/* ===== Document panel (inspector, when nothing is selected) ===== */
App.meta={};
const META=[['title','Title'],['author','Author'],['subject','Subject'],['keywords','Keywords']];
const DocPanel={
  el:null,inputs:{},
  get(){if(!App.pages.length) return null;if(!this.el) this.build();this.update();return this.el;},
  build(){
    const src=App.sources.get(App.primary),info=src?.meta?.info||{};
    const doc=h('section','sec',h('h2',null,'Document'));
    this.inputs={};
    for(const [k,label] of META){
      const inp=h('input',{class:'field',value:App.meta[k]||'',autocomplete:'off',spellcheck:k==='keywords'?'false':'true',placeholder:k==='keywords'?'Separate with commas':null});
      inp.addEventListener('change',()=>{
        const v=inp.value.replace(/\s+/g,' ').trim();
        if(v===(App.meta[k]||'')) return;
        Hooks.beforeChange?.('Edit document properties');
        App.meta[k]=v;markDirty();
      });
      inp.addEventListener('keydown',e=>{
        if(e.key==='Enter'){e.preventDefault();inp.blur();}
        else if(e.key==='Escape'){inp.value=App.meta[k]||'';inp.blur();}
      });
      this.inputs[k]=inp;
      doc.append(h('label','fld',h('span',null,label),inp));
    }
    const dl=h('dl','kv');
    const row=(k,v)=>{if(v!=null&&v!=='') dl.append(h('dt',null,k),h('dd',null,String(v)));};
    if(src){
      row('File size',fmtBytes(src.bytes.length));
      row('PDF version',info.PDFFormatVersion);
      row('Created',fmtDate(info.CreationDate));
      row('Modified',fmtDate(info.ModDate));
      row('Application',info.Creator);
      row('PDF producer',info.Producer);
      row('Security',src.password!=null?'Password to open':src.encrypted?'Restricted by the author':'None');
      row('Fast web view',info.IsLinearized?'Yes':'No');
      /* Added when the check finishes: fillable fields (a hybrid form too), or XFA with nothing to fill, or no row */
      if(info.IsXFAPresent||info.IsAcroFormPresent) hasFillable(src).then(ok=>{
        const t=ok?'Fillable fields':info.IsXFAPresent?'XFA form (not supported)':null;
        if(!t||dl.querySelector('[data-forms]')) return;
        const a=h('dt',null,'Forms'),b=h('dd',null,t);a.dataset.forms='1';dl.append(a,b);
      }).catch(()=>{});
      if(App.sources.size>1) row('Combined from',plural(App.sources.size,'file'));
      this.infoDl=dl;this.sigP=null;this.sigRow(src);
    }else row('File','Not saved yet');
    doc.append(dl);
    this.pageH=h('h2');this.pageDl=h('dl','kv');
    const pg=h('section','sec',this.pageH,this.pageDl,
      h('div','units',h('span',null,'Units'),seg([['in','in'],['mm','mm'],['pt','pt']],Units.u,u=>Units.set(u))));
    this.el=h('div',null,doc,pg);
  },
  /* the signature row, added when the check finishes; a signed file still without it is asked again at the next update, which covers a check that failed (no answer cached), one that Download ran, and one that ended while the panel was out of the page */
  sigRow(src){
    const dl=this.infoDl;
    if(this.sigP) return;/* a check is running */
    const q=this.sigP=sigSigned(src).then(v=>{if(v&&dl&&dl.isConnected!==false&&!dl.querySelector('[data-sig]')){const a=h('dt',null,'Digital signature'),b=h('dd',null,'Yes (not valid in changed copies)');a.dataset.sig='1';dl.append(a,b);}}).catch(()=>{}).finally(()=>{if(this.sigP===q) this.sigP=null;});
  },
  update(){
    if(!this.el) return;
    const p=App.pages[App.cur];
    if(!p) return;
    {const s0=App.sources.get(App.primary);if(s0&&s0.signed!==false&&this.infoDl&&!this.infoDl.querySelector('[data-sig]')) this.sigRow(s0);}
    this.pageH.textContent=`Page ${App.cur+1} of ${App.pages.length}`;
    const d=dispSize(p),dl=this.pageDl;
    dl.textContent='';
    const row=(k,v)=>{if(v) dl.append(h('dt',null,k),h('dd',null,v));};
    row('Size',Units.size(d.w,d.h));
    row('Paper',paperName(d.w,d.h));
    row('Orientation',Math.abs(d.w-d.h)<1?'Square':d.w>d.h?'Landscape':'Portrait');
    if(rotOf(p)) row('Rotation',rotOf(p)+'°');
    const src=p.src&&App.sources.get(p.src);
    if(!src) row('Source','Added in Folio');
    else if(App.sources.size>1||p.si!==App.cur) row('Source',`${src.name}, page ${p.si+1}`);
    for(const k in this.inputs) if(document.activeElement!==this.inputs[k]) this.inputs[k].value=App.meta[k]||'';
  }
};
Inspector.providers.push(()=>DocPanel.get());

/* ===== Bookmarks ===== */
App.outline=[];
const mkBm=(title,page,y)=>({id:uid('b'),title,page,y:y??null,url:null,bold:false,italic:false,color:null,open:false,kids:[]});
function viewTop(){
  const p=App.pages[App.cur],v=p&&Viewer.views.get(p.id);
  if(!v||rotOf(p)) return null;
  const d=$('#desk').getBoundingClientRect(),r=v.wrap.getBoundingClientRect();
  if(r.top>=d.top) return null;
  return clamp(clientToNative(v,r.left+r.width/2,d.top+4).y,0,p.h);
}
const Outline={
  sel:null,focusId:null,token:0,editing:false,
  async load(src){
    let raw=null;
    try{raw=await src.pdf.getOutline();}catch(e){}
    if(!raw?.length) return [];
    const cache={dests:null,refs:new Map()};
    try{cache.dests=await src.pdf.getDestinations();}catch(e){}
    let n=0;
    const conv=async list=>{
      const out=[];
      for(const it of list){
        const c=it.color;
        const b=mkBm(String(it.title||'').replace(/\s+/g,' ').trim()||'Untitled',null,null);
        b.bold=!!it.bold;b.italic=!!it.italic;b.open=(it.count||0)>0;
        b.color=c&&(c[0]||c[1]||c[2])?[c[0],c[1],c[2]]:null;
        if(it.dest){
          const d=await resolveDest(src,it.dest,cache);
          if(d){b.page=src.pids[d.si]||null;if(d.top!=null) b.y=src.pages[d.si].view[3]-d.top;}
        }else if(it.url&&/^(https?:|mailto:)/i.test(it.url)) b.url=it.url;
        if(it.items?.length) b.kids=await conv(it.items);
        out.push(b);
        if(++n%80===0) await sleep(0);
      }
      return out;
    };
    return conv(raw);
  },
  find(id,list=App.outline,parent=null){
    for(let i=0;i<list.length;i++){
      const b=list[i];
      if(b.id===id) return {list,idx:i,item:b,parent};
      const r=this.find(id,b.kids,b);
      if(r) return r;
    }
    return null;
  },
  count(b){let n=0;for(const k of b.kids) n+=1+this.count(k);return n;},
  render(){
    const host=$('#marks-tree');
    if(!host||this.editing) return;
    host.textContent='';
    if(!App.pages.length) return;
    if(!App.outline.length){host.append(h('p','empty','No bookmarks yet. Add one to mark the page you’re on.'));return;}
    const pidx=new Map(App.pages.map((p,i)=>[p.id,i]));
    let first=null,focused=false;
    const walk=(list,depth)=>list.forEach((b,i)=>{
      const pi=b.page?pidx.get(b.page):undefined,gone=!!b.page&&pi===undefined;
      const row=h('div',{class:'bm'+(b.id===this.sel?' sel':'')+(gone?' gone':''),role:'treeitem','data-id':b.id,
        'aria-level':String(depth+1),'aria-setsize':String(list.length),'aria-posinset':String(i+1),
        'aria-expanded':b.kids.length?String(!!b.open):null,'aria-selected':String(b.id===this.sel),tabindex:'-1',
        title:gone?`${b.title} (its page was deleted)`:b.url?`${b.title} (${b.url})`:b.title,style:{paddingLeft:(4+depth*16)+'px'}});
      const tw=h('span',{class:'bm-tw','aria-hidden':'true'});
      if(b.kids.length) tw.innerHTML=icon(b.open?'chevD':'chevR','i s');
      const t=h('span','bm-t',b.title);
      if(b.bold) t.style.fontWeight='600';
      if(b.italic) t.style.fontStyle='italic';
      row.append(tw,t,h('span','bm-p',pi!=null?String(pi+1):''),h('button',{type:'button',class:'bm-m',tabindex:'-1','aria-label':'Bookmark options',html:icon('more','i s')}));
      if(b.id===this.focusId){row.tabIndex=0;focused=true;}
      first||=row;
      host.append(row);
      if(b.kids.length&&b.open) walk(b.kids,depth+1);
    });
    walk(App.outline,0);
    if(!focused&&first) first.tabIndex=0;
  },
  select(id,focus=true){
    this.sel=id;this.focusId=id;
    for(const r of $$('#marks-tree .bm')){
      const on=r.dataset.id===id;
      r.classList.toggle('sel',on);r.setAttribute('aria-selected',String(on));r.tabIndex=on?0:-1;
    }
    if(focus) $(`#marks-tree .bm[data-id="${id}"]`)?.focus();
  },
  go(b){
    if(b.url){window.open(b.url,'_blank','noopener');return;}
    if(!b.page){toast('This bookmark has no page yet. Use Set to current page to give it one.');return;}
    const i=App.pages.findIndex(p=>p.id===b.page);
    if(i<0){toast('The page this bookmark pointed to was deleted.');return;}
    goToPage(i,b.y!=null?{y:b.y}:{});
    if(Layout.mobile) Layout.side(false);
  },
  add(o={}){
    if(!App.pages.length) return;
    const p=App.pages[App.cur];
    const txt=String(getSelection?.()?.toString()||'').replace(/\s+/g,' ').trim().slice(0,120);
    const b=mkBm(txt||`Page ${App.cur+1}`,p.id,viewTop());
    Hooks.beforeChange?.('Add bookmark');
    const par=o.parent&&this.find(o.parent);
    if(par){par.item.kids.push(b);par.item.open=true;}
    else{
      const l=this.sel&&this.find(this.sel);
      if(l) l.list.splice(l.idx+1,0,b);else App.outline.push(b);
    }
    markDirty();
    this.sel=b.id;this.focusId=b.id;
    if(!$('#app').classList.contains('side-on')) Layout.side(true);
    setSideTab('marks');
    this.render();this.rename(b.id);
  },
  setDest(id){
    const l=this.find(id);
    if(!l||!App.pages.length) return;
    Hooks.beforeChange?.('Change bookmark page');
    l.item.page=App.pages[App.cur].id;l.item.y=viewTop();l.item.url=null;
    markDirty();this.render();this.select(id);
    toast(`“${l.item.title}” now opens page ${App.cur+1}`);
  },
  rename(id){
    const l=this.find(id),row=$(`#marks-tree .bm[data-id="${id}"]`);
    if(!l||!row) return;
    const b=l.item,t=row.querySelector('.bm-t');
    const inp=h('input',{class:'bm-in',value:b.title,'aria-label':'Bookmark name',maxlength:'500'});
    t.replaceWith(inp);this.editing=true;
    inp.focus();inp.select();
    let done=false;
    const finish=ok=>{
      if(done) return;
      done=true;this.editing=false;
      const v=inp.value.replace(/\s+/g,' ').trim();
      if(ok&&v&&v!==b.title){Hooks.beforeChange?.('Rename bookmark');b.title=v;markDirty();}
      this.render();this.select(id);
    };
    inp.addEventListener('keydown',e=>{
      e.stopPropagation();
      if(e.key==='Enter'){e.preventDefault();finish(true);}
      else if(e.key==='Escape'){e.preventDefault();finish(false);}
    });
    inp.addEventListener('blur',()=>finish(true));
    for(const ev of ['click','dblclick','pointerdown']) inp.addEventListener(ev,e=>e.stopPropagation());
  },
  move(id,dir){
    const l=this.find(id);
    if(!l) return;
    const j=l.idx+dir;
    if(j<0||j>=l.list.length) return;
    Hooks.beforeChange?.('Move bookmark');
    l.list.splice(j,0,l.list.splice(l.idx,1)[0]);
    markDirty();this.render();this.select(id);
  },
  indent(id){
    const l=this.find(id);
    if(!l||l.idx===0) return;
    Hooks.beforeChange?.('Move bookmark');
    const prev=l.list[l.idx-1];
    l.list.splice(l.idx,1);prev.kids.push(l.item);prev.open=true;
    markDirty();this.render();this.select(id);
  },
  outdent(id){
    const l=this.find(id);
    if(!l||!l.parent) return;
    const pl=this.find(l.parent.id);
    Hooks.beforeChange?.('Move bookmark');
    l.list.splice(l.idx,1);pl.list.splice(pl.idx+1,0,l.item);
    markDirty();this.render();this.select(id);
  },
  async remove(id){
    const l=this.find(id);
    if(!l) return;
    const n=this.count(l.item);
    if(n&&!(await Dialog.confirm('Delete bookmark?',`“${l.item.title}” and the ${plural(n,'bookmark')} nested under it will be deleted.`,'Delete','danger'))) return;
    const rows=$$('#marks-tree .bm'),ri=rows.findIndex(r=>r.dataset.id===id);
    Hooks.beforeChange?.('Delete bookmark');
    l.list.splice(l.idx,1);markDirty();
    this.sel=this.focusId=null;
    this.render();
    const rest=$$('#marks-tree .bm'),nr=rest[Math.min(ri,rest.length-1)];
    if(nr) this.select(nr.dataset.id);
  },
  expandAll(open){
    const walk=list=>{for(const b of list){b.open=open&&b.kids.length>0;walk(b.kids);}};
    walk(App.outline);this.render();
  },
  menu(id,at){
    const l=this.find(id);
    if(!l) return;
    const alt=isMac?'⌥':'Alt+';
    Menu.open(at,[
      {label:'Go to bookmark',run:()=>this.go(l.item)},
      {label:'Rename',kbd:'F2',run:()=>this.rename(id)},
      {label:'Set to current page',run:()=>this.setDest(id)},
      {label:'Add nested bookmark',run:()=>this.add({parent:id})},
      '-',
      {label:'Move up',kbd:alt+'↑',disabled:l.idx===0,run:()=>this.move(id,-1)},
      {label:'Move down',kbd:alt+'↓',disabled:l.idx===l.list.length-1,run:()=>this.move(id,1)},
      {label:'Nest under previous',kbd:alt+'→',disabled:l.idx===0,run:()=>this.indent(id)},
      {label:'Move out one level',kbd:alt+'←',disabled:!l.parent,run:()=>this.outdent(id)},
      '-',
      {label:'Delete',kbd:'Del',run:()=>this.remove(id)}
    ]);
  }
};
SideTabs.push({id:'marks',label:'Bookmarks',icon:'bookmark'});
Actions.add({id:'bm-add',label:'Add bookmark',icon:'bmAdd',kbd:MOD+'B',on:()=>App.pages.length>0,run:()=>Outline.add()});
Keys.bind('mod+b',()=>Actions.run('bm-add'));

bus.on('reset',()=>{App.outline=[];App.meta={};Outline.sel=Outline.focusId=null;Outline.token++;DocPanel.el=null;});
bus.on('doc',async()=>{
  if(App.fromLib||App.resumed){DocPanel.el=null;Inspector.render();Outline.render();return;}/* reopened from this browser, or brought back to the front: its own properties and bookmarks (library.js, docs.js) */
  const src=App.sources.get(App.primary),info=src?.meta?.info||{},md=src?.meta?.metadata;
  let xt='';
  try{xt=md?.get('dc:title')||'';}catch(e){}
  App.meta={title:String(xt||info.Title||'').trim(),author:String(info.Author||'').trim(),subject:String(info.Subject||'').trim(),keywords:String(info.Keywords||'').trim()};
  DocPanel.el=null;Inspector.render();
  App.outline=[];Outline.render();
  if(!src) return;
  const tok=++Outline.token,items=await Outline.load(src);
  if(tok!==Outline.token||App.primary!==src.id) return;
  App.outline=items;Outline.render();
  if(items.length&&src.pageMode==='UseOutlines'&&!Layout.mobile){Layout.side(true);setSideTab('marks');}
});
bus.on('inserted',async({src})=>{
  const tok=Outline.token,items=await Outline.load(src);
  if(!items.length||tok!==Outline.token||!App.sources.has(src.id)) return;
  /* the insert may have been undone while the outline loaded (its pages are gone): then there's nothing to bookmark */
  const pid=src.pids?.find(id=>App.pages.some(p=>p.id===id));
  if(!pid) return;
  const g=mkBm(baseName(src.name),pid,null);
  g.kids=items;
  App.outline.push(g);Outline.render();
});
bus.on('pages',()=>{Outline.render();DocPanel.update();});
bus.on('cur',()=>DocPanel.update());
bus.on('units',()=>DocPanel.update());
bus.on('restore',()=>{Outline.render();DocPanel.update();});

/* ===== Zoom tool ===== */
function zoomToRect(r){
  const d=$('#desk'),dr=d.getBoundingClientRect();
  const k=Math.min(d.clientWidth/r.width,d.clientHeight/r.height)*0.94;
  const anchor=nativeAt(r.left+r.width/2,r.top+r.height/2);
  setZoom(App.z*k,{anchor,at:{x:dr.left+d.clientWidth/2,y:dr.top+d.clientHeight/2}});
}
Tools.add({id:'zoom',label:'Zoom',icon:'zoom',key:'z',
  down(e){
    if(e.button!==0) return;
    const x0=e.clientX,y0=e.clientY,out=e.altKey||e.shiftKey,touch=e.pointerType==='touch';
    if(!touch) e.preventDefault();
    let box=null;
    const mv=ev=>{
      if(touch) return;
      const x=ev.clientX,y=ev.clientY;
      if(!box&&Math.hypot(x-x0,y-y0)>6){box=h('div','zbox');document.body.append(box);}
      if(box) Object.assign(box.style,{left:Math.min(x,x0)+'px',top:Math.min(y,y0)+'px',width:Math.abs(x-x0)+'px',height:Math.abs(y-y0)+'px'});
    };
    const stopZ=()=>{window.removeEventListener('pointermove',mv);window.removeEventListener('pointerup',fin);window.removeEventListener('pointercancel',fin);Drag.extra.delete(abortZ);};
    const fin=ev=>{
      stopZ();
      if(ev.type==='pointercancel'||App.pinching){box?.remove();return;}
      if(touch&&Math.hypot(ev.clientX-x0,ev.clientY-y0)>10) return;
      if(box){
        const r=box.getBoundingClientRect();
        box.remove();
        if(r.width>8&&r.height>8){zoomToRect(r);return;}
      }
      zoomStep(out?-1:1,{x:x0,y:y0});
    };
    const abortZ=()=>{stopZ();box?.remove();};/* a document switch ends the box without zooming (Drag.abortAll) */
    Drag.extra.add(abortZ);
    window.addEventListener('pointermove',mv);window.addEventListener('pointerup',fin);window.addEventListener('pointercancel',fin);
  }
});
group('view').items.unshift('zoom','|');

Boot.push(()=>{
  const desk=$('#desk'),tree=$('#marks-tree');
  /* Bookmark tree interactions */
  tree.addEventListener('click',e=>{
    const row=e.target.closest('.bm');
    if(!row||e.target.closest('.bm-in')) return;
    const id=row.dataset.id,b=Outline.find(id)?.item;
    if(!b) return;
    if(e.target.closest('.bm-tw')){
      if(b.kids.length){b.open=!b.open;Outline.focusId=Outline.sel=id;Outline.render();Outline.select(id);}
      return;
    }
    if(e.target.closest('.bm-m')){Outline.select(id);Outline.menu(id,e.target.closest('.bm-m'));return;}
    Outline.select(id);Outline.go(b);
  });
  tree.addEventListener('dblclick',e=>{const row=e.target.closest('.bm');if(row&&e.target.closest('.bm-t')) Outline.rename(row.dataset.id);});
  tree.addEventListener('contextmenu',e=>{
    const row=e.target.closest('.bm');
    if(!row) return;
    e.preventDefault();
    if(e.pointerType==='touch'||Date.now()-lpAt<1000) return;
    Outline.select(row.dataset.id);Outline.menu(row.dataset.id,{x:e.clientX,y:e.clientY});
  });
  onLongPress(tree,(row,pt)=>{Outline.select(row.dataset.id);Outline.menu(row.dataset.id,pt);},'.bm');
  tree.addEventListener('keydown',e=>{
    if(e.target.closest('.bm-in')) return;
    const rows=$$('.bm',tree);
    if(!rows.length) return;
    const row=e.target.closest('.bm')||rows[0],i=rows.indexOf(row),id=row.dataset.id,l=Outline.find(id);
    if(!l) return;
    const b=l.item,k=e.key,at=j=>Outline.select(rows[clamp(j,0,rows.length-1)].dataset.id);
    let ok=true;
    if(e.altKey&&k==='ArrowUp') Outline.move(id,-1);
    else if(e.altKey&&k==='ArrowDown') Outline.move(id,1);
    else if(e.altKey&&k==='ArrowRight') Outline.indent(id);
    else if(e.altKey&&k==='ArrowLeft') Outline.outdent(id);
    else if(k==='ArrowDown') at(i+1);
    else if(k==='ArrowUp') at(i-1);
    else if(k==='Home') at(0);
    else if(k==='End') at(rows.length-1);
    else if(k==='ArrowRight'){if(b.kids.length&&!b.open){b.open=true;Outline.render();Outline.select(id);}else if(b.kids.length) at(i+1);}
    else if(k==='ArrowLeft'){if(b.kids.length&&b.open){b.open=false;Outline.render();Outline.select(id);}else if(l.parent) Outline.select(l.parent.id);}
    else if(k==='Enter'||k===' ') Outline.go(b);
    else if(k==='F2') Outline.rename(id);
    else if(k==='ContextMenu'||(e.shiftKey&&k==='F10')) Outline.menu(id,row);
    else if(k==='Delete'||k==='Backspace') Outline.remove(id);
    else ok=false;
    if(ok){e.preventDefault();e.stopPropagation();}
  });
  $('#bm-menu').addEventListener('click',e=>Menu.open(e.currentTarget,[
    {label:'Expand all',disabled:!App.outline.length,run:()=>Outline.expandAll(true)},
    {label:'Collapse all',disabled:!App.outline.length,run:()=>Outline.expandAll(false)}
  ]));

  /* Zoom-out cursor while Alt is held */
  const altK=e=>{if(e.key==='Alt') desk.classList.toggle('alt',e.type==='keydown');};
  document.addEventListener('keydown',altK);document.addEventListener('keyup',altK);
  window.addEventListener('blur',()=>desk.classList.remove('alt'));

  /* Two-finger pinch zoom, anchored between the fingers (also pans) */
  let pin=null,raf=0,last=null;
  const dist=(a,b)=>Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY);
  const mid=(a,b)=>({x:(a.clientX+b.clientX)/2,y:(a.clientY+b.clientY)/2});
  desk.addEventListener('touchstart',e=>{
    if(e.touches.length!==2||!App.pages.length) return;
    e.preventDefault();
    const [a,b]=e.touches,m=mid(a,b);
    pin={d0:Math.max(1,dist(a,b)),z0:App.z,anchor:nativeAt(m.x,m.y)};
    App.pinching=true;Viewer.jump=null;bus.emit('pinch');
  },{passive:false});
  desk.addEventListener('touchmove',e=>{
    if(!pin||e.touches.length!==2) return;
    if(e.cancelable) e.preventDefault();
    const [a,b]=e.touches;
    last={z:pin.z0*dist(a,b)/pin.d0,at:mid(a,b)};
    if(!raf) raf=requestAnimationFrame(()=>{raf=0;if(pin&&last) setZoom(last.z,{anchor:pin.anchor,at:last.at,live:true});});
  },{passive:false});
  const endPin=e=>{if(pin&&e.touches.length<2){pin=null;last=null;setTimeout(()=>{App.pinching=false;},50);}};
  desk.addEventListener('touchend',endPin);desk.addEventListener('touchcancel',endPin);
  desk.addEventListener('gesturestart',e=>e.preventDefault());

  /* Double-tap to zoom in, double-tap again to fit width */
  let tap=null,dT=0,dX=0,dY=0;
  desk.addEventListener('pointerdown',e=>{if(e.pointerType==='touch'){dT=performance.now();dX=e.clientX;dY=e.clientY;}});
  desk.addEventListener('pointerup',e=>{
    if(e.pointerType!=='touch'||pin||App.pinching||!App.pages.length) return;
    const now=performance.now();
    if(now-dT>300||Math.hypot(e.clientX-dX,e.clientY-dY)>12||App.tool==='zoom'||/^m(dist|perim|area)$/.test(App.tool)||e.target.closest('a,button,.textLayer span')||(e.target.closest('#selo')&&Sel.ids.size===1&&Sel.objs()[0]?.type==='measure')){tap=null;return;}
    if(tap&&now-tap.t<330&&Math.hypot(e.clientX-tap.x,e.clientY-tap.y)<32){
      tap=null;
      const fw=fitZ('width'),at={x:e.clientX,y:e.clientY};
      if(App.z<fw*1.35) setZoom(fw*2,{at});else setZoom(fw,{mode:'width',at});
    }else tap={t:now,x:e.clientX,y:e.clientY};
  });
});
