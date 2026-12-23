
/* ===== Stage 7 part 2a: several documents open at once =====
   Folio's document is the global App, so the other open documents are parked: their state (App's document fields; the
   sources with their PDF.js documents and the assets, moved out of App rather than copied; the undo history; the library's
   counters; the scroll) waits in Docs.list until it's brought back (activate), without reading anything from the PDF again
   (App.resumed). Opening a PDF, a blank document, images or a document from the library parks the open one (confirmDiscard)
   instead of closing it; if that open fails, the parked one comes back. Closing asks only when work would be lost. The tab
   row shows the documents when there are two or more, and the home page lists them all.
   Part 2b: an open document's menu (Rename, Duplicate, Download, Show on the home page, Close, Close other tabs, Close tabs
   to the right), used by the home page's rows and the tabs, and the tab row like a browser's (TabBar, below). */
/* ===== Tab math (pure, unit-tested) ===== */
/* where a dragged tab lands: i is its index, mid its middle now, mids the tabs' middles as laid out */
function tabSlot(i,mid,mids){
  let to=i;
  for(let j=i+1;j<mids.length;j++) if(mid>mids[j]) to=j;
  for(let j=i-1;j>=0;j--) if(mid<mids[j]) to=j;
  return to;
}
/* how far tab j moves aside while tab i is dragged to slot to (w: the dragged tab's width and the gap) */
const tabShift=(j,i,to,w)=>i<to&&j>i&&j<=to?-w:to<i&&j>=to&&j<i?w:0;
const tabMove=(L,i,to)=>{const a=L.slice(),[x]=a.splice(i,1);a.splice(to,0,x);return a;};
/* the tab a key goes to: d is 1 or -1, wrapping round; -1 when there are none */
const tabStep=(i,d,n)=>n?((i+d)%n+n)%n:-1;
/* ===== end of tab math ===== */
const DOC_KEYS=['pages','outline','meta','fields','clean','hf','wm','fontMap','mscale','primary','docName','dirty','cur','z','zoomMode','docId','fromLib','protect','pw'];
const LIB_KEYS=['ver','saved','stored','thumb','thumbKey','created','opened','edited','inLib','st','err','warned','at'];
const Docs={
  list:[],pend:null,after:null,w:0,sw:false,
  has(id){return this.list.some(e=>e.id===id);},
  entry(id=App.docId){return id?this.list.find(e=>e.id===id)||null:null;},
  busy(){
    if(OcrRun.on){toast('Wait for text recognition to finish, or stop it.');return true;}
    if(Busy.n){toast('Wait for the current task to finish.');return true;}
    return false;
  },
  /* the open document into the background; App is left empty and nothing of it is destroyed */
  async park(){
    const e=this.entry();
    if(!e||!App.pages.length) return false;
    Drag.abortAll();/* a drag in flight undoes its change while its own document is still the front one */
    Mode.cur?.commit?.();
    for(const p of App.pages) for(const o of p.objs) if(o.pf&&!o.pf.bn){const I=PdfFonts.of(o);if(I?.bn) o.pf.bn=I.bn;}/* found again by name if it's saved in the background or reloads */
    if(Lib.on()) await Lib.flush();
    if(this.entry()!==e||!App.pages.length) return false;/* another switch got in during the save */
    Drag.abortAll();/* a drag may have started during the save */
    const st={sources:App.sources,assets:App.assets,hist:{undo:History.undo,redo:History.redo,cache:History.cache,last:History.last},lib:{},scroll:{x:$('#desk').scrollLeft,y:$('#desk').scrollTop}};
    for(const k of DOC_KEYS) st[k]=App[k];
    for(const k of LIB_KEYS) st.lib[k]=Lib[k];
    e.parked=st;e.name=App.docName;e.at=Date.now();
    App.sources=new Map();App.assets=new Map();
    History.undo=[];History.redo=[];History.cache=new Map();
    Sel.clear();
    resetDoc();
    return true;
  },
  /* one switch at a time: a second click on a tab while a switch waits for a save is ignored (a parked document's state can't be taken twice) */
  async activate(id){
    if(this.sw||!this.entry(id)) return;
    this.sw=true;
    try{return await this._activate(id);}finally{this.sw=false;}
  },
  async _activate(id){
    const e=this.entry(id);
    if(!e) return;
    if(!e.parked){Home.hide();return;}
    if(this.busy()) return;
    if(e.parked.unloaded) return this.reload(e);
    if(App.pages.length&&!(await this.park())) return;
    const st=e.parked;
    e.parked=null;
    App.sources=st.sources;App.assets=st.assets;
    for(const k of DOC_KEYS) App[k]=st[k];
    Object.assign(History,{undo:st.hist.undo,redo:st.hist.redo,cache:st.hist.cache,last:st.hist.last});
    Object.assign(Lib,st.lib);
    if(Home.on){Home.at=null;Home.hide();}
    $('#app').classList.remove('no-doc');$('#docname').textContent=App.docName;document.title=App.docName+' · Folio';
    App.resumed=true;
    try{
      Viewer.build();
      setZoom(st.z>0?st.z:fitZ('auto'),{mode:st.zoomMode||'auto',keep:false});/* after the pages: setZoom needs them */
      const d=$('#desk'),put=()=>{d.scrollLeft=st.scroll.x;d.scrollTop=st.scroll.y;};
      put();requestAnimationFrame(()=>{put();setTimeout(put,150);});
      History.ui();Inspector.render();
      bus.emit('doc');bus.emit('pages');
    }finally{App.resumed=false;}
    Lib.ui();this.render();
    Lib.refontAll();/* the pages far from the scroll don't render, so their edits would wait for the writer */
  },
  /* closing: with autosave on it's saved first (a failed save asks); with it off, unsaved changes ask */
  async close(id,discard){
    if(this.sw||!this.entry(id)) return;
    this.sw=true;
    try{return await this._close(id,undefined,discard);}finally{this.sw=false;}
  },
  /* `to`: the document to show once the front one is gone (default: its neighbour) */
  /* `discard`: close without asking about unsaved changes (Reset tour, which has asked already) */
  async _close(id,to,discard){
    const e=this.entry(id);
    if(!e) return;
    if(e.parked){
      const st=e.parked;
      /* a parked document that isn't safe (unsaved with autosave off, or its save failed) comes to the front to ask, like the front one */
      if(!discard&&(Lib.on()?!(await this.saveParked(e)):st.dirty)){
        const back=App.docId,home0=Home.on;/* the document the user was in, and whether it was on the home page */
        const A=document.activeElement,fx0=home0&&A?.closest?.('#hdocs')?Recent.fxOf(A):null;/* the list focus, read before _activate hides the page */
        await this._activate(id);
        if(App.docId!==id) return;
        await this._close(id,back);
        if(back&&back!==id&&App.docId!==back&&this.has(back)) await this._activate(back);
        if(home0&&App.pages.length){if(fx0) Recent.fx=fx0;Home.show(fx0?{keepFocus:true}:undefined);if(fx0){Recent.fx=fx0;Recent.later();}}/* the row's × (or Cancel) leaves the user in the list; this branch returns before the shared Recent.later() */
        return;
      }
      if(e.parked!==st||!this.has(id)) return;
      for(const s of st.sources?.values()||[]){try{s.pdf.destroy();}catch(x){}}
      for(const a of st.assets?.values()||[]) URL.revokeObjectURL(a.url);
      this.list.splice(this.list.indexOf(e),1);
      if(typeof MathCache!=='undefined') MathCache.forget(id);
    }else{
      if(this.busy()) return;
      Drag.abortAll();
      Mode.cur?.commit?.();
      if(!discard&&!(await this.closeOk())) return;
      if(e.parked||App.docId!==id||!this.has(id)) return;/* a file opened during the flush parked it */
      const i=this.list.indexOf(e);
      this.list.splice(i,1);
      if(typeof MathCache!=='undefined') MathCache.forget(id);
      const home0=Home.on;/* resetDoc's 'reset' hides the home page */
      const A=document.activeElement,fx0=home0&&A?.closest?.('#hdocs')?Recent.fxOf(A):null;/* the list focus, to give back to the row now at its place */
      resetDoc();/* destroys this document's PDFs and images */
      const next=(to&&to!==id&&this.entry(to))||this.list[Math.min(i,this.list.length-1)];
      if(next) await this._activate(next.id);else this.empty();
      if(home0&&App.pages.length){Home.show(fx0?{keepFocus:true}:undefined);if(fx0) Recent.fx=fx0;}
    }
    this.render();
    if(Home.on) Home.card();
    Recent.later();
  },
  async closeOk(){
    if(Lib.on()){if(await Lib.flush()) return true;}
    else if(!App.dirty) return true;
    const v=await Dialog.open({title:`Close ${App.docName}?`,body:h('p','ocr-msg',Lib.on()?'It couldn’t be saved in this browser.':'It has changes you haven’t saved.'),
      actions:[{label:'Cancel',value:null},{label:'Don’t save',value:'drop',kind:'danger'},...(Lib.gone?[{label:'Download',value:'dl',kind:'primary'}]:[{label:'Download',value:'dl'},{label:'Save in this browser',value:'save',kind:'primary'}])]});
    if(v==='save') return await Lib.save();
    if(v==='dl'){await Out.save();return !App.dirty;}/* a download that went through and wasn't flattened clears dirty */
    return v==='drop';
  },
  empty(){
    if(Home.on){Home.at=null;Home.hide();}
    $('#app').classList.add('no-doc');$('#docname').textContent='';document.title='Folio';
    Lib.ui();Recent.render();
  },
  /* the document now open gets its entry (after the one it was opened from) */
  sync(){
    const id=App.docId;
    if(id&&App.pages.length){
      let e=this.entry(id);
      if(!e){
        e={id,name:App.docName,parked:null};
        const at=this.after?this.list.findIndex(x=>x.id===this.after):-1;
        this.list.splice(at>=0?at+1:this.list.length,0,e);
      }
      e.name=App.docName;this.after=null;this.pend=null;
    }
    this.render();
  },
  /* if an open fails after parking (a bad file, a cancelled password or dialog), the parked document comes back */
  watch(){
    clearTimeout(this.w);
    const t0=Date.now(),tick=()=>{
      if(!this.pend) return;
      if(App.pages.length){this.pend=null;return;}
      if(!Busy.n&&!Dialog.stack.length&&Date.now()-t0>1200){const id=this.pend;this.pend=null;this.activate(id);return;}
      this.w=setTimeout(tick,300);
    };
    this.w=setTimeout(tick,300);
  },
  /* ===== Stage 7 part 3's fix (user report): turning autosave on saves the documents in the background too =====
     Their state is taken (Lib.pack) with App, History's cache and the selection lent to them for that one synchronous
     moment; the write then goes on with nothing borrowed. The thumbnail waits for their next save in front. */
  async saveParked(e){
    const st=e.parked;
    if(!st||st.unloaded) return true;
    const L=st.lib;
    if(Lib.gone) return false;/* the library was deleted in another tab */
    if(L.inLib&&L.ver===L.saved&&L.st!=='error') return true;
    if(e.saving) return e.saving;
    const run=async()=>{
      const keep={},was={sources:App.sources,assets:App.assets,cache:History.cache,sp:Sel.page,si:Sel.ids},ver=L.ver;
      for(const k of DOC_KEYS) keep[k]=App[k];
      let P,hide=false;
      try{
        for(const k of DOC_KEYS) App[k]=st[k];
        App.sources=st.sources;App.assets=st.assets;History.cache=st.hist.cache;Sel.page=null;Sel.ids=new Set();
        P=Lib.pack(st.docId,L.stored);
        hide=Lib.hideThumb();
      }catch(err){L.st='error';L.err=err;console.warn('Folio library',err);return false;}
      finally{
        for(const k of DOC_KEYS) App[k]=keep[k];
        App.sources=was.sources;App.assets=was.assets;History.cache=was.cache;Sel.page=was.sp;Sel.ids=was.si;
      }
      const id=st.docId,now=Date.now();
      const meta={id,name:st.docName,created:L.created||now,opened:L.opened||now,edited:L.edited||now,size:P.size,pages:st.pages.length,thumb:hide?null:L.thumb||null,...(hide?{locked:true}:{}),view:{cur:st.cur,z:st.z,zoomMode:st.zoomMode}};
      try{
        if(Lib.gone) return false;
        await LibDB.tx(['docs','states','files'],'readwrite',S=>Lib.commit(S,id,P,meta));
        if(Lib.gone) return false;
        Lib.keepStored(P.files,st.sources||new Map(),id,L.stored);
        for(const k of P.drop) L.stored.delete(k);
        Object.assign(L,{inLib:true,at:Date.now(),st:'saved',err:null,created:meta.created,opened:meta.opened});
        L.saved=Math.max(L.saved,ver);
        if(L.ver===L.saved) st.dirty=false;
        return true;
      }catch(err){L.st='error';L.err=err;console.warn('Folio library',err);return false;}
    };
    e.saving=run().finally(()=>{e.saving=null;});
    return e.saving;
  },
  async saveAll(){
    for(const e of [...this.list]) if(e.parked&&!e.parked.unloaded){try{await this.saveParked(e);}catch(x){console.warn('Folio library',x);}}
    this.render();
    Recent.later();
  },
  /* ===== Stage 7 part 2c: documents unused for a while are unloaded, and reload from this browser when brought back =====
     A document in the background for the time set in Settings (Prefs unloadAfter, minutes; 0 never), fully saved in this
     browser, lets go of its PDFs, images and undo history; its entry keeps a stub (unloaded, its name, page count,
     thumbnail, dates and scroll), and bringing it back opens it from the library where it was, with a fresh undo
     history. A document with unsaved changes, a failed save, or not kept in this browser stays loaded. */
  idle(e){const st=e.parked,L=st?.lib||{};return !!st&&!st.unloaded&&!st.dirty&&!!L.inLib&&L.ver===L.saved&&L.st!=='error';},
  sweep(){
    const m=+Prefs.get('unloadAfter',10),now=Date.now();
    if(!(m>0)) return;
    for(const e of this.list) if(this.idle(e)&&now-(e.at||now)>=m*60000) this.unload(e);
  },
  unload(e){
    const st=e.parked;
    if(!this.idle(e)) return;
    for(const s of st.sources.values()){try{s.pdf.destroy();}catch(x){}}
    for(const a of st.assets.values()) URL.revokeObjectURL(a.url);
    e.parked={unloaded:true,docName:st.docName,n:st.pages.length,dirty:false,scroll:st.scroll,lib:{edited:st.lib.edited,opened:st.lib.opened,thumb:st.lib.thumb,inLib:true}};
    this.render();
    if(Home.on) Recent.render();
  },
  /* back from the library (Lib.open's own path parks the front document); a document gone from this browser loses its tab */
  async reload(e){
    const st=e.parked;
    e.parked=null;
    let ok=false;
    try{ok=await this.load(e.id);}catch(x){}
    if(ok&&App.docId===e.id){
      const d=$('#desk'),sc=st.scroll||{x:0,y:0},put=()=>{d.scrollLeft=sc.x;d.scrollTop=sc.y;};
      put();requestAnimationFrame(()=>{put();setTimeout(put,150);});
      this.render();return;
    }
    let gone=false;
    try{gone=!(await LibDB.tx(['docs'],'readonly',S=>S.docs.get(e.id)));}catch(x){}
    if(gone){const i=this.list.indexOf(e);if(i>=0) this.list.splice(i,1);}else e.parked=st;
    this.render();
    if(Home.on) Recent.render();
  },
  /* what the home page shows for an open document (rec: its record in this browser, when it's kept there) */
  info(e,rec){
    const front=!e.parked&&e.id===App.docId,st=e.parked||{pages:[],lib:{}},lb=front?Lib:(st.lib||{});
    const srcs=front?App.sources:st.sources,bytes=srcs?[...srcs.values()].reduce((n,s)=>n+(s.bytes?.length||0),0):0;
    return {id:e.id,front,cold:!!st.unloaded,pinned:!!rec?.pinned,kept:!!rec,name:(front?App.docName:e.name)||'Untitled.pdf',pages:front?App.pages.length:st.unloaded?st.n:(st.pages||[]).length,dirty:front?!!App.dirty:!!st.dirty,
      size:rec?.size||bytes,edited:lb.edited||rec?.edited||0,opened:lb.opened||rec?.opened||0,thumb:lb.thumb||rec?.thumb||null,locked:!!rec?.locked};
  },
  /* an open document's menu: its tab's, and its row's on the home page */
  async menu(id,at){
    const e=this.entry(id);
    if(!e) return;
    let rec=null;try{rec=await LibDB.tx(['docs'],'readonly',S=>S.docs.get(id));}catch(x){}
    if(!this.has(id)) return;
    const i=this.list.indexOf(e),n=this.list.length;
    Menu.open(at,[{label:'Rename…',icon:'rename',run:()=>this.rename(id)},{label:'Duplicate',icon:'dup',run:()=>this.duplicate(id)},
      {label:'Download',icon:'download',kbd:e.parked?null:MOD+'E',run:()=>this.download(id)},{label:'Download options…',icon:'download',kbd:e.parked?null:MOD+'Shift+E',run:()=>this.download(id,{ask:true})},...(rec?[{label:rec.pinned?'Unpin':'Pin to the top',icon:'pin',run:()=>Recent.pin(rec,!rec.pinned)}]:[]),...(Home.on?[]:[{label:'Show on the home page',icon:'home',run:()=>this.show(id)}]),...Tour.items(id),'-',
      {label:'Close',icon:'x',run:()=>this.close(id)},{label:'Close other tabs',disabled:n<2,run:()=>this.closeMany(this.list.filter(x=>x!==e).map(x=>x.id))},
      {label:'Close tabs to the right',disabled:i>=n-1,run:()=>this.closeMany(this.list.slice(i+1).map(x=>x.id))}]);
  },
  async rename(id){
    const e=this.entry(id);
    if(!e) return;
    const name=await askName(e.parked?e.name:App.docName);
    if(name&&this.has(id)) this.setName(id,name);
  },
  setName(id,name){
    const e=this.entry(id);
    if(!e) return;
    e.name=name;
    if(e.parked) e.parked.docName=name;
    else{App.docName=name;$('#docname').textContent=name;const t=name+' · Folio';if(!Home.on) document.title=t;else if(Home.at) Home.at.title=t;}
    this.render();
    Lib.rename(id,name).catch(()=>{}).finally(()=>{if(Home.on||!App.pages.length) Recent.render();});
  },
  /* the document as it is now becomes a new one, opened in a tab of its own just after this one */
  async duplicate(id){
    if(this.busy()) return;
    if(this.entry(id)?.parked){await this.activate(id);if(App.docId!==id) return;}
    Mode.cur?.commit?.();
    let L=[];try{L=await Lib.list();}catch(x){}
    const name=copyName(App.docName,[...L.map(d=>d.name),...this.list.map(x=>x.name)]);
    let nid=null;
    Busy.start('Duplicating');
    try{nid=await Lib.dup(name);}catch(err){toast(libWhy(err),{kind:'err'});}
    finally{Busy.end();}
    if(nid) await Lib.open(nid);
  },
  async download(id,o){
    if(this.entry(id)?.parked){await this.activate(id);if(App.docId!==id) return;}
    await Out.save(o);
  },
  show(id){Recent.flash=id;if(Home.on) Recent.render();else Home.show();},
  /* one after another, stopping at one kept open (Cancel) */
  async closeMany(ids){for(const id of ids){if(!this.has(id)) continue;await this.close(id);if(this.has(id)) break;}},
  /* the next or previous document, wrapping round; and the front one's tab moved along */
  step(d){const e=this.entry(),j=tabStep(Math.max(0,this.list.indexOf(e)),d,this.list.length);if(j>=0&&this.list[j]!==e) this.activate(this.list[j].id);},
  shift(d){const e=this.entry(),i=this.list.indexOf(e),j=i+d;if(i<0||j<0||j>=this.list.length) return;this.list=tabMove(this.list,i,j);this.render();if(Home.on) Recent.render();},
  render(){
    if(TabBar.drag) return;/* the drop renders */
    const n=this.list.length;
    $('#app').classList.toggle('tabs-on',n>1);
    const bar=$('#tabs')||TabBar.make(),s=bar.querySelector('.dt-strip');
    s.replaceChildren(...this.list.map(e=>{
      const act=!e.parked&&e.id===App.docId,dirty=act?App.dirty:!!e.parked?.dirty,name=act?App.docName:e.name;
      return h('div',{class:'dtab'+(act?' on':'')+(e.parked?.unloaded?' cold':''),role:'tab','aria-selected':String(act),'data-id':e.id,title:name+(dirty?' (unsaved changes)':'')+(e.parked?.unloaded?' (unloaded to save memory; it reloads when you open it)':'')},
        h('button',{type:'button',class:'dt-name',tabindex:act?null:'-1',onclick:()=>{if(TabBar.moved()) return;act?Home.hide():this.activate(e.id);}},h('span',null,name),dirty?h('i','dt-dot'):null),
        h('button',{type:'button',class:'dt-x',tabindex:'-1','aria-label':'Close '+name,title:'Close',html:icon('x'),onclick:ev=>{ev.stopPropagation();this.close(e.id);}}));
    }));
    TabBar.fit();
    s.querySelector('.dtab.on')?.scrollIntoView?.({block:'nearest',inline:'nearest'});
  }
};
/* ===== Stage 7 part 2b, second half: the tab row, like a browser's =====
   Drag a tab to move it: past 6 px it follows the pointer and the others slide aside, and the drop reorders Docs.list
   (a drag doesn't switch documents; renders wait for the drop). Right-click or long-press a tab for Docs.menu;
   middle-click closes it. Left, Right, Home and End move between tabs while one has the focus. Tabs that don't fit
   (they shrink to 96 px first) scroll: the wheel, buttons at either end, and a menu of every open document. */
const TabBar={
  until:0,drag:null,
  moved(){return Date.now()<this.until;},
  make(){
    const s=h('div',{class:'dt-strip',role:'tablist','aria-label':'Open documents'});
    const sc=(c,d,ic,t)=>h('button',{type:'button',class:'ib dt-sc '+c,tabindex:'-1','aria-label':t,title:t,html:icon(ic),onclick:()=>s.scrollBy({left:d*Math.max(120,s.clientWidth*0.7),behavior:'smooth'})});
    const bar=h('nav',{id:'tabs','aria-label':'Documents'},sc('dt-l',-1,'chevL','Scroll the tabs left'),s,sc('dt-r',1,'chevR','Scroll the tabs right'),
      h('button',{type:'button',class:'ib dt-all','aria-label':'All open documents',title:'All open documents',html:icon('chevD'),onclick:ev=>this.all(ev.currentTarget)}));
    $('#top').after(bar);
    s.addEventListener('pointerdown',e=>this.down(e));
    s.addEventListener('mousedown',e=>{if(e.button===1&&e.target.closest('.dtab')) e.preventDefault();});/* no autoscroll */
    s.addEventListener('auxclick',e=>{const t=e.target.closest('.dtab');if(e.button===1&&t){e.preventDefault();Docs.close(t.dataset.id);}});
    s.addEventListener('contextmenu',e=>{const t=e.target.closest('.dtab');if(!t) return;e.preventDefault();Docs.menu(t.dataset.id,e.clientX||e.clientY?{x:e.clientX,y:e.clientY}:t);});
    onLongPress(s,(t,at)=>Docs.menu(t.dataset.id,at),'.dtab');
    s.addEventListener('wheel',e=>{
      if(e.ctrlKey||s.scrollWidth<=s.clientWidth+1) return;
      const k=e.deltaMode===1?40:e.deltaMode===2?s.clientWidth:1;
      s.scrollLeft+=(Math.abs(e.deltaX)>Math.abs(e.deltaY)?e.deltaX:e.deltaY)*k;e.preventDefault();
    },{passive:false});
    s.addEventListener('scroll',()=>this.ends(),{passive:true});
    s.addEventListener('keydown',e=>this.key(e));
    if(typeof ResizeObserver==='function') new ResizeObserver(()=>this.fit()).observe(s);
    return bar;
  },
  /* the end buttons and the menu show only when the tabs don't fit */
  fit(){
    const bar=$('#tabs'),s=bar?.querySelector('.dt-strip');
    if(!s) return;
    bar.classList.toggle('ovf',s.scrollWidth>s.clientWidth+1);
    this.ends();
  },
  ends(){
    const bar=$('#tabs'),s=bar?.querySelector('.dt-strip');
    if(!s) return;
    bar.querySelector('.dt-l').disabled=s.scrollLeft<=1;
    bar.querySelector('.dt-r').disabled=s.scrollLeft>=s.scrollWidth-s.clientWidth-1;
  },
  all(btn){Menu.open(btn,Docs.list.map(e=>{const act=!e.parked;return {label:act?App.docName:e.name,checked:act,run:()=>act?Home.hide():Docs.activate(e.id)};}));},
  /* Left, Right, Home and End between the tabs (at home the key guard hands them over) */
  key(e){
    const b=e.target.closest?.('.dt-name');
    if(!b) return false;
    const L=$$('#tabs .dt-name'),i=L.indexOf(b),j={ArrowRight:tabStep(i,1,L.length),ArrowLeft:tabStep(i,-1,L.length),Home:0,End:L.length-1}[e.key];
    if(j==null||!L[j]) return false;
    e.preventDefault();e.stopPropagation();L[j].focus();L[j].scrollIntoView({block:'nearest',inline:'nearest'});
    return true;
  },
  down(e){
    if(e.button!==0||e.pointerType==='touch') return;
    const t=e.target.closest('.dtab');
    if(!t||e.target.closest('.dt-x')) return;
    const s=t.parentNode,tabs=[...s.children],i=tabs.indexOf(t),x0=e.clientX,rs=tabs.map(x=>x.getBoundingClientRect()),sr=s.getBoundingClientRect(),r=rs[i];
    const mids=rs.map(q=>q.left+q.width/2),gap=parseFloat(getComputedStyle(s).columnGap)||0;
    let to=i;
    const move=ev=>{
      const dx=ev.clientX-x0;
      if(!this.drag){if(Math.abs(dx)<6) return;this.drag={};t.classList.add('drag');s.classList.add('dragging');}
      const d=clamp(dx,Math.min(0,sr.left-r.left),Math.max(0,sr.right-r.right));
      t.style.transform=`translateX(${d}px)`;
      to=tabSlot(i,r.left+r.width/2+d,mids);
      tabs.forEach((x,j)=>{if(j!==i){const v=tabShift(j,i,to,r.width+gap);x.style.transform=v?`translateX(${v}px)`:'';}});
    };
    const up=()=>{
      removeEventListener('pointermove',move);removeEventListener('pointerup',up);removeEventListener('pointercancel',up);
      if(!this.drag) return;
      this.drag=null;this.until=Date.now()+350;/* the click that ends a drag doesn't switch */
      s.classList.remove('dragging');
      for(const x of tabs){x.style.transform='';x.classList.remove('drag');}
      if(to!==i) Docs.list=tabMove(Docs.list,i,to);
      Docs.render();
      if(Home.on) Recent.render();
    };
    addEventListener('pointermove',move);addEventListener('pointerup',up);addEventListener('pointercancel',up);
  }
};
/* Opening something parks the open document instead of closing it */
{const cd1=confirmDiscard;confirmDiscard=async function(next){
  if(!App.pages.length) return true;
  if(Docs.busy()) return false;
  const id=App.docId;
  if(!(await Docs.park())){
    if(App.docId!==id||Docs.entry(id)?.parked) return false;/* another switch got in during the park: don't answer for the document it brought in */
    return cd1(next);
  }
  Docs.after=id;Docs.pend=id;Docs.watch();
  return true;
};}
/* Turning autosave on saves the documents in the background too (user report after 2c) */
{const sa0=Lib.setAuto.bind(Lib);Lib.setAuto=function(v){sa0(v);if(v) Docs.saveAll();};}
/* A document from the library that's already open: its tab */
{const lo0=Lib.open.bind(Lib);Docs.load=lo0;Lib.open=async function(id){if(Docs.has(id)){await Docs.activate(id);const ok=App.docId===id&&!Docs.entry(id)?.parked;/* a switch already running makes activate do nothing: answer only for a document really in front */if(ok&&Home.on) Home.hide();return ok;}return lo0(id);};}
bus.on('doc',()=>Docs.sync());
bus.on('dirty',()=>Docs.render());
/* Ctrl+Alt+Right and Left: the next and previous document (the user's choice after testing; Chrome keeps Ctrl+Tab and
   Ctrl+Page Up/Down for its own tabs); with Shift the front document's tab moves. They're caught before anything else on
   the page (Organize, the bookmarks tree and a focused tab use arrows with Ctrl or Alt), at home too; the bindings put them
   in the shortcut sheet. */
const TAB_KEYS={'mod+alt+arrowright':[1,0],'mod+alt+arrowleft':[-1,0],'mod+alt+shift+arrowright':[0,1],'mod+alt+shift+arrowleft':[0,-1]};
const tabKey=e=>{const t=TAB_KEYS[comboKey(e)];if(!t||Docs.list.length<2) return false;if(t[0]) Docs.step(t[0]);else Docs.shift(t[1]);};
window.addEventListener('keydown',e=>{if(e.defaultPrevented||Dialog.stack.length||Menu.cur||!TAB_KEYS[comboKey(e)]||Docs.list.length<2) return;e.preventDefault();e.stopPropagation();tabKey(e);},true);
Keys.bind(Object.keys(TAB_KEYS),tabKey,{inInput:true});
Home.keys.push(...Object.keys(TAB_KEYS));
/* documents unused for a while are unloaded (Settings: Prefs unloadAfter) */
setInterval(()=>Docs.sweep(),30000);
Home.own=e=>{if(e.target.closest?.('#tabs')) TabBar.key(e);};
window.addEventListener('beforeunload',e=>{if(Docs.list.some(x=>x.parked?.dirty)){e.preventDefault();e.returnValue='';}});
