
/* ===== Stage 7 part 1: documents kept in this browser =====
   Lib keeps each document in IndexedDB folio-docs: docs (a small record to list: name, dates, size, pages, a thumbnail),
   states (Folio's state as History.snap makes it, which modules extend: pages, outline, meta, fields, clean, hf, wm,
   mscale; with the sources' names and page ids, the images' details, the current page and zoom) and files (each source
   PDF's bytes and each image's blob, written once, under docId/s/id and docId/a/id). With autosave on (Settings), changes
   are saved a moment after they're made and when the page is hidden; with it off, Ctrl+S saves, and the discard prompts
   stay. Reopening restores the state with the same ids; the undo history starts fresh, as in Word. Ctrl+E downloads. */
Object.assign(ICONS,{
  gear:'<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
  libok:'<path d="M5 12.5l4 4 10-10"/>',
  libwait:'<circle cx="12" cy="12" r="8"/><path d="M12 7.5V12l3 2"/>',
  liberr:'<path d="M12 4l9 16H3z"/><path d="M12 10v4M12 17v.5"/>'
});
if(!ICONS.download) ICONS.download='<path d="M12 4v11"/><path d="M7.5 10.5L12 15l4.5-4.5"/><path d="M5 19.5h14"/>';
const LibDB={
  db:null,
  open(){return this.db||=new Promise((res,rej)=>{
    const r=indexedDB.open('folio-docs',1);
    r.onupgradeneeded=()=>{const d=r.result;for(const n of ['docs','states','files']) if(!d.objectStoreNames.contains(n)) d.createObjectStore(n,n==='docs'?{keyPath:'id'}:undefined);};
    r.onsuccess=()=>{const d=r.result;d.onversionchange=ev=>{d.close();this.db=null;if(ev.newVersion===null) Lib.deleted();};res(d);};r.onerror=()=>{this.db=null;rej(r.error);};
  });},
  /* one transaction: f gets the stores by name and returns requests (or arrays of them), whose results come back */
  async tx(names,mode,f){
    const db=await this.open();
    return new Promise((res,rej)=>{
      const t=db.transaction(names,mode),S=Object.fromEntries(names.map(n=>[n,t.objectStore(n)])),v=o=>Array.isArray(o)?o.map(v):o instanceof IDBRequest?o.result:o;
      let out;
      try{out=f(S);}catch(e){try{t.abort();}catch(x){}rej(e);return;}
      t.oncomplete=()=>res(v(out));t.onerror=()=>rej(t.error);t.onabort=()=>rej(t.error||new Error('The save was interrupted.'));
    });
  }
};
function libWhy(e){
  if(e?.name==='QuotaExceededError') return 'This browser is out of space for documents, so this one isn’t kept here. Download it (Ctrl+E) to keep your changes.';
  return 'Folio couldn’t keep this document in the browser: '+String(e?.message||e||'unknown error').slice(0,140);
}
const libTime=t=>new Date(t).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'});
function libAgo(t){
  const s=(Date.now()-t)/1000,d=new Date(t),y=new Date();
  y.setHours(0,0,0,0);
  if(s<60) return 'just now';
  if(s<3600){const m=Math.round(s/60);return m+(m===1?' minute ago':' minutes ago');}
  if(t>=y.getTime()){const n=Math.round(s/3600);return n+(n===1?' hour ago':' hours ago');}
  if(t>=y.getTime()-864e5) return 'yesterday';
  return d.toLocaleDateString([],{month:'short',day:'numeric',...(d.getFullYear()!==y.getFullYear()?{year:'numeric'}:{})});
}
/* An image's details as kept (its blob is a file of its own) */
const libAsset=a=>Object.fromEntries(Object.entries(a).filter(([k,v])=>k!=='blob'&&k!=='url'&&(v==null||['string','number','boolean'].includes(typeof v))));
/* what the user is told when the library was deleted from another tab */
const GONE_MSG='Folio’s data was deleted in another tab. Reload this tab.';
const Lib={
  t:0,first:0,busy:null,chain:null,gone:false,again:false,gen:0,ver:0,saved:0,st:'idle',err:null,warned:false,at:0,
  stored:new Set(),thumb:null,thumbKey:null,created:0,opened:0,edited:0,inLib:false,
  on(){return !this.gone&&Prefs.get('autosave',true)!==false;},
  /* the database is being deleted from another tab (Delete all data): nothing is kept from here on, or the next save would write the document back */
  deleted(){
    if(this.gone) return;
    this.gone=true;clearTimeout(this.t);clearTimeout(this.vt);this.t=this.vt=0;this.first=0;this.inLib=false;this.stored=new Set();
    for(const e of Docs.list){const L=e.parked?.lib;if(L){L.inLib=false;L.stored=new Set();if(!e.parked.unloaded) e.parked.dirty=true;}}
    if(App.pages.length&&!App.dirty){App.dirty=true;bus.emit('dirty');}
    this.ui();
    toast(GONE_MSG,{kind:'err'});
  },
  setAuto(v){
    Prefs.set('autosave',!!v);
    if(!v){clearTimeout(this.t);this.t=0;this.first=0;}
    else if(App.pages.length&&this.ver!==this.saved) this.schedule();
    this.ui();
  },
  /* a document just opened or made: a new entry, kept right away when autosave is on */
  fresh(){
    this.reset();
    App.docId=uid('d');this.created=this.opened=this.edited=Date.now();this.ver=1;
    if(this.on()) this.t=setTimeout(()=>this.save(),400);
    this.ui();
  },
  reset(){clearTimeout(this.t);Object.assign(this,{t:0,first:0,gen:this.gen+1,stored:new Set(),thumb:null,thumbKey:null,ver:0,saved:0,inLib:false,st:'idle',err:null,warned:false});App.docId=null;App.fromLib=false;this.ui();},
  changed(){this.ver++;this.edited=Date.now();this.schedule();},
  /* a moment after the last change, and at most 8 s after the first one */
  schedule(){
    this.ui();
    if(!this.on()||!App.pages.length) return;
    const now=Date.now();
    if(!this.first) this.first=now;
    clearTimeout(this.t);
    this.t=setTimeout(()=>this.save(),Math.max(0,Math.min(1500,this.first+8000-now)));
  },
  ok(){return this.ver===this.saved&&this.st!=='error';},
  flush(){return this.ver!==this.saved||this.busy||this.t?this.save():Promise.resolve(this.ok());},
  async save(){
    clearTimeout(this.t);this.t=0;this.first=0;
    if(!App.pages.length) return true;
    if(this.gone) return false;
    if(this.chain){this.again=true;return this.chain;}/* the whole chain, its again round included, so ok() isn't read too early */
    this.chain=(async()=>{
      do{
        this.again=false;
        this.busy=this.write();
        try{await this.busy;}finally{this.busy=null;}
      }while(this.again&&this.ver!==this.saved&&!this.gone);
      this.again=false;
      return this.ok();
    })();
    try{return await this.chain;}finally{this.chain=null;}
  },
  /* what keeping the open document under id takes (stored: the files already kept under that id) */
  pack(id,stored){
    /* edits in a PDF's own font keep its base name, to find it again when reopened (PDF.js names fonts anew each time) */
    for(const p of App.pages) for(const o of p.objs) if(o.pf&&!o.pf.bn){const I=PdfFonts.of(o);if(I?.bn) o.pf.bn=I.bn;}
    const snap=History.snap('Saved'),srcs=[...App.sources.values()];
    const all=Object.values(snap).map(v=>typeof v==='string'?v:Array.isArray(v)?v.join('\n'):JSON.stringify(v??null)).join('\n');
    const used=[...App.assets.values()].filter(a=>all.includes(a.id));
    const state={v:1,snap,docName:App.docName,primary:App.primary,cur:App.cur,z:App.z,zoomMode:App.zoomMode,
      sources:srcs.map(s=>({id:s.id,name:s.name,pids:s.pids||null,encrypted:!!s.encrypted,clipFrom:s.clipFrom||null})),assets:used.map(libAsset)};
    const K=s=>`${id}/s/${s.id}`,A=a=>`${id}/a/${a.id}`,files=[];
    const every=[...srcs.map(s=>[K(s),s.bytes]),...used.filter(a=>a.blob).map(a=>[A(a),a.blob])];
    for(const f of every) if(!stored.has(f[0])) files.push(f);
    const keep=new Set([...srcs.map(K),...used.map(A)]),drop=[...stored].filter(k=>!keep.has(k));
    const size=srcs.reduce((n,s)=>n+(s.bytes?.length||0),0)+used.reduce((n,a)=>n+(a.blob?.size||0),0)+all.length;
    return {snap,state,files,every,drop,size};
  },
  /* what a save wrote counts as stored only while the source still has those bytes: Protect.reSource drops the key when it
     swaps a source's bytes, and a save already in flight must not put it back (undo of a password during a save) */
  keepStored(files,sources,id,into=this.stored){
    const cur=new Map([...sources.values()].map(s=>[`${id}/s/${s.id}`,s.bytes]));
    for(const [k,v] of files) if(!cur.has(k)||cur.get(k)===v) into.add(k);
  },
  async write(){
    const gen=this.gen,ver=this.ver,id=App.docId||(App.docId=uid('d')),now=Date.now();
    this.st='saving';this.ui();
    try{
      const P=this.pack(id,this.stored),{snap,state,files,drop,size}=P;
      const hide=this.hideThumb();let thumb=hide?null:this.thumb;const tk=this.tkey(snap);
      if(!hide&&this.thumbKey!==tk){try{const b=await this.makeThumb();if(b) thumb=b;}catch(e){}}
      if(gen!==this.gen||this.gone) return;
      const meta={id,name:App.docName,created:this.created||now,opened:this.opened||now,edited:this.edited||now,size,pages:App.pages.length,thumb:thumb||null,thumbV:3,...(hide?{locked:true}:{}),view:{cur:App.cur,z:App.z,zoomMode:App.zoomMode}};
      await LibDB.tx(['docs','states','files'],'readwrite',S=>Lib.commit(S,id,P,meta));
      if(gen!==this.gen||this.gone) return;
      this.keepStored(files,App.sources,id);
      for(const k of drop) this.stored.delete(k);
      Object.assign(this,{thumb,thumbKey:tk,created:meta.created,opened:meta.opened,inLib:true,at:Date.now(),st:'saved',err:null});
      this.saved=Math.max(this.saved,ver);
      if(this.ver===this.saved&&App.dirty){App.dirty=false;bus.emit('dirty');}
      Recent.later();
    }catch(e){
      console.warn('Folio library',e);
      if(gen===this.gen){this.st='error';this.err=e;if(!this.warned){this.warned=true;toast(libWhy(e),{kind:'err'});}}
    }finally{this.ui();}
  },
  /* the page and zoom aren't changes, so they're kept in the small record a moment after they move */
  viewLater(){if(App.docId&&this.inLib){clearTimeout(this.vt);this.vt=setTimeout(()=>this.saveView(),800);}},
  async saveView(){
    const id=App.docId,v={cur:App.cur,z:App.z,zoomMode:App.zoomMode};
    if(!id||!this.inLib||this.gone) return;
    try{await LibDB.tx(['docs'],'readwrite',S=>{const r=S.docs.get(id);r.onsuccess=()=>{if(r.result&&r.result.id===App.docId) S.docs.put({...r.result,view:v});};return r;});}catch(e){}
  },
  async makeThumb(){
    const p=App.pages[0];
    if(!p) return null;
    const d=dispSize(p),S=Math.min(2,200/Math.max(d.w,d.h)),{t,W,H,R}=await ocrShown(p,S);
    try{await WM.drawOn(t,p,S,R,W,H);}catch(e){console.warn('Folio: the watermark on a thumbnail',e);}
    const b=await new Promise(r=>t.toBlob(r,'image/jpeg',0.82));
    t.width=0;
    return b;
  },
  /* what the thumbnail shows: page 1, the watermark when page 1 has one, and what was erased from page 1's source page (file comments, Chrome's ink: document state outside the page's JSON) */
  tkey(snap){return snap.pages[0]+goneKey(App.pages[0])+inkKey(App.pages[0])+(WM.on(0)?'\n'+snap.wm:'')+(this.hideThumb()?'\nlocked':'');},
  /* whether the document's thumbnail is left out (protect.js: a document that asks for a password) */
  hideThumb(){return false;},
  /* a kept thumbnail drawn before watermarks showed in thumbnails (thumbV 2), or before deleted file comments counted (thumbV 3), is drawn again, once */
  async reThumb(id){
    if(this.hideThumb()) return;
    const gen=this.gen;
    try{
      const b=await this.makeThumb();
      if(!b||gen!==this.gen||this.gone||App.docId!==id) return;
      this.thumb=b;
      await LibDB.tx(['docs'],'readwrite',S=>{const r=S.docs.get(id);r.onsuccess=()=>{if(r.result) S.docs.put({...r.result,thumb:b,thumbV:3});};return r;});
      Recent.later();
    }catch(e){}
  },
  async saveNow(){
    if(!App.pages.length) return;
    if(this.gone){toast(GONE_MSG,{kind:'err'});return;}
    if(await this.save()) toast('Saved in this browser.');
  },
  chip(){if(this.gone) this.saveNow();else if(this.ok()&&this.inLib) toast(`Saved in this browser at ${libTime(this.at)}.`);else this.saveNow();},
  /* the status by the document's name */
  ui(){
    const b=$('#lib-st');
    if(!b) return;
    if(!App.pages.length){b.hidden=true;return;}
    const un=this.ver!==this.saved||!this.inLib;
    let t,c,i,tip;
    if(this.gone){t='Not saved';c='err';i='liberr';tip=GONE_MSG;}
    else if(this.st==='error'){t='Not saved';c='err';i='liberr';tip=libWhy(this.err)+' Click to try again.';}
    else if(this.on()){if(un||this.st==='saving'){t='Saving…';c='busy';i='libwait';tip='Saving in this browser';}else{t='Saved';c='ok';i='libok';tip=`Saved in this browser at ${libTime(this.at)}`;}}
    else if(un){t='Save';c='save';i='libok';tip=`Save in this browser (${MOD}S)`;}
    else{t='Saved';c='ok';i='libok';tip=`Saved in this browser at ${libTime(this.at)}`;}
    b.hidden=false;b.className='lib-st '+c;b.title=tip;
    if(b._i!==i){b.firstChild.innerHTML=icon(i);b._i=i;}
    b.lastChild.textContent=t;
  },
  async list(){return ((await LibDB.tx(['docs'],'readonly',S=>S.docs.getAll()))||[]).sort((a,b)=>Math.max(b.opened,b.edited)-Math.max(a.opened,a.edited));},
  async remove(id){
    const r=IDBKeyRange.bound(id+'/',id+'/\uffff');
    await LibDB.tx(['docs','states','files'],'readwrite',S=>{S.docs.delete(id);S.states.delete(id);S.files.delete(r);});
  },
  /* one save's records. If the document was removed from another browser tab since (no docs record), the files this tab thinks are
     stored are gone too, so all of them are written again (audit C4-4) */
  commit(S,id,P,meta){
    const r=S.docs.get(id);
    r.onsuccess=()=>{
      for(const [k,v] of r.result?P.files:P.every) S.files.put(v,k);
      for(const k of P.drop) S.files.delete(k);
      S.states.put(P.state,id);
      S.docs.put(r.result?.pinned?{...meta,pinned:true}:meta);
    };
    return r;
  },
  /* stage 7 part 3: pinned documents list first and are never removed */
  async pin(id,on){await LibDB.tx(['docs'],'readwrite',S=>{const r=S.docs.get(id);r.onsuccess=()=>{if(!r.result) return;const o={...r.result};if(on) o.pinned=true;else delete o.pinned;S.docs.put(o);};return r;});},
  /* documents unused for longer than Settings says (Prefs keepDays; 0 keeps them) leave this browser; pinned and open ones stay */
  async purge(){
    const keep=+Prefs.get('keepDays',90);
    if(!(keep>0)) return 0;
    let L=[];try{L=await this.list();}catch(e){return 0;}
    const open=new Set(Docs.list.map(e=>e.id));if(App.docId) open.add(App.docId);
    const gone=docExpired(L,keep,Date.now(),open,+Prefs.get('keepFrom',0)||0);
    for(const d of gone){try{await this.remove(d.id);}catch(e){}}
    if(gone.length){const t=keep===365?'a year':keep+' days';toast(gone.length===1?`${gone[0].name} wasn’t opened in ${t}, so it was removed from this browser.`:`${gone.length} documents not opened in ${t} were removed from this browser.`);Recent.later();}
    return gone.length;
  },
  /* the open document as it is now, kept as a new document under another name (Duplicate); the new one's id */
  async dup(name){
    if(this.gone){toast(GONE_MSG,{kind:'err'});return null;}/* the data was deleted in another tab: nothing is written into the recreated library */
    const id=uid('d'),now=Date.now(),P=this.pack(id,new Set());
    P.state.docName=name;
    let thumb=this.thumb;
    const hide=this.hideThumb();
    if(hide) thumb=null;else if(this.thumbKey!==this.tkey(P.snap)){try{thumb=(await this.makeThumb())||thumb;}catch(e){}}
    const meta={id,name,created:now,opened:now,edited:now,size:P.size,pages:App.pages.length,thumb:thumb||null,thumbV:3,...(hide?{locked:true}:{}),view:{cur:App.cur,z:App.z,zoomMode:App.zoomMode}};
    await LibDB.tx(['docs','states','files'],'readwrite',S=>{for(const [k,v] of P.files) S.files.put(v,k);S.states.put(P.state,id);S.docs.put(meta);});
    return id;
  },
  /* a kept document copied, files and all, under another name; the copy's id */
  async copy(id,name){
    const nid=uid('d'),now=Date.now(),r=IDBKeyRange.bound(id+'/',id+'/\uffff');
    const [meta,state,keys,vals]=await LibDB.tx(['docs','states','files'],'readonly',S=>[S.docs.get(id),S.states.get(id),S.files.getAllKeys(r),S.files.getAll(r)]);
    if(!meta||!state) throw new Error('That document is no longer in this browser.');
    await LibDB.tx(['docs','states','files'],'readwrite',S=>{keys.forEach((k,i)=>S.files.put(vals[i],nid+String(k).slice(id.length)));S.states.put({...state,docName:name},nid);S.docs.put({...meta,id:nid,name,created:now,opened:now,edited:now,pinned:undefined});});
    return nid;
  },
  /* a kept document's new name, in its record and its state (nothing to do for one that isn't kept) */
  async rename(id,name){
    await LibDB.tx(['docs','states'],'readwrite',S=>{const a=S.docs.get(id),b=S.states.get(id);a.onsuccess=()=>{if(a.result) S.docs.put({...a.result,name});};b.onsuccess=()=>{if(b.result) S.states.put({...b.result,docName:name},id);};return [a,b];});
  },
  /* Reopening: the sources (a protected PDF asks for its password again), the images, then the state as undo restores it */
  async open(id){
    if(id===App.docId&&App.pages.length){Home.hide();return true;}
    if(!(await confirmDiscard('Opening a saved document'))) return false;
    Busy.start('Opening');
    try{
      const [meta,state]=await LibDB.tx(['docs','states'],'readonly',S=>[S.docs.get(id),S.states.get(id)]);
      if(!meta||!state) throw new Error('That document is no longer in this browser.');
      Hooks.seen?.([meta.name,state.docName,...state.sources.map(s=>s.name)]);
      const keys=[...state.sources.map(s=>`${id}/s/${s.id}`),...state.assets.map(a=>`${id}/a/${a.id}`)];
      const vals=await LibDB.tx(['files'],'readonly',S=>keys.map(k=>S.files.get(k))),srcs=[];
      for(const [i,s] of state.sources.entries()){
        const v=vals[i];
        if(!v) throw new Error(`${s.name} is missing from this browser’s copy.`);
        const src=await loadSource(v instanceof Uint8Array?v:new Uint8Array(v instanceof Blob?await v.arrayBuffer():v),s.name);
        src.id=s.id;src.pids=s.pids||src.pids;src.clipFrom=s.clipFrom||null;srcs.push(src);
      }
      const as=state.assets.map((a,i)=>{const blob=vals[state.sources.length+i];return blob?{...a,blob,url:URL.createObjectURL(blob)}:null;}).filter(Boolean);
      resetDoc();
      for(const s of srcs) App.sources.set(s.id,s);
      for(const a of as) App.assets.set(a.id,a);
      App.primary=state.primary;App.docName=state.docName||meta.name;App.docId=id;App.fromLib=true;
      this.stored=new Set(keys);Object.assign(this,{created:meta.created,opened:Date.now(),edited:meta.edited,thumb:meta.thumb||null,thumbKey:state.snap.pages[0],inLib:true,at:meta.edited,st:'saved',ver:0,saved:0});
      $('#app').classList.remove('no-doc');$('#docname').textContent=App.docName;document.title=App.docName+' · Folio';
      if(typeof MathCache!=='undefined') MathCache.load(state.math,id);/* the typeset formulas kept with the document (v1.9.0) */
      History.clear();History.restore(state.snap);History.clear();
      this.thumbKey=this.tkey(state.snap);
      const vw=meta.view||state,zm=vw.zoomMode||'auto',z=zm==='custom'?vw.z:fitZ(zm);/* setZoom needs the pages */
      setZoom(z>0&&isFinite(z)?z:fitZ('auto'),{mode:zm,keep:false});
      App.dirty=false;
      goToPage(Math.max(0,Math.min(App.pages.length-1,vw.cur||0)));
      Inspector.render();bus.emit('doc');this.ui();this.refontAll();
      LibDB.tx(['docs'],'readwrite',S=>S.docs.put({...meta,opened:this.opened})).catch(()=>{});
      if((WM.on(0)&&!(meta.thumbV>=2))||(goneKey(App.pages[0])&&!(meta.thumbV>=3))) this.reThumb(id);
      return true;
    }catch(e){
      if(!isCancel(e)) toast(e?.message?String(e.message):'That document couldn’t be opened.',{kind:'err'});
      return false;
    }finally{Busy.end();}
  },
  /* edits in the PDF's own fonts find them again by base name once the page's fonts are loaded (no change to undo): after a document is reopened, switched back to or restored */
  pends:new WeakMap(),/* a page -> the run in flight, so callers share one */
  unbound(p){return p&&p.src!=null?p.objs.filter(o=>o.pf?.src===p.src&&o.pf.bn&&!PdfFonts.of(o)):[];},
  /* needs no view: the page's fonts come from its operator list. Resolves to whether an edit got its font back */
  refontPage(p){
    if(!this.unbound(p).length) return Promise.resolve(false);
    let r=this.pends.get(p);
    if(r) return r;
    r=Promise.resolve().then(async()=>{/* after the map entry is set: a throw before the first await can't leave a settled promise in it */
      try{
        const todo=this.unbound(p),page=await App.sources.get(p.src).pdf.getPage(p.si+1),ol=await page.getOperatorList(),names=new Set(),by=new Map();
        for(let i=0;i<ol.fnArray.length;i++) if(ol.fnArray[i]===pdfjsLib.OPS.setFont) names.add(ol.argsArray[i][0]);
        for(const n of names){const I=PdfFonts.load(p.src,n,page);if(I?.bn&&!by.has(I.bn)) by.set(I.bn,n);}
        let ch=0;
        for(const o of todo){const n=by.get(o.pf.bn);if(n){const k0=o.inl&&inlKeyNoLn(o.inl),k=k0!=null&&k0===inlKeyNoLn(inlKey(o));/* a key that differs only in the font's loaded name counts as valid */o.pf={...o.pf,ln:n};if(k) o.inl=inlKey(o);/* a valid inline key stays valid across the rebind */ch++;}}
        return ch>0;
      }catch(e){console.warn('Folio: the fonts of a reopened document',e);return false;}
      finally{this.pends.delete(p);}
    });
    this.pends.set(p,r);
    return r;
  },
  async refont(v){if(await this.refontPage(v.p)) Viewer.refresh(v.p);},
  /* every page at once, for after a document comes back and before the writer */
  async refontAll(){await Promise.all(App.pages.map(async p=>{if(await this.refontPage(p)&&App.pages.includes(p)) Viewer.refresh(p);}));}
};
/* Settings: every setting Folio keeps (more come with the later parts) */
const Settings={
  more:[],/* sections later files add (backup.js): f({sec, note, tog, fld}) gives one, shown after Documents */
  open(){
    const sec=(t,...r)=>h('section','set-sec',h('h3',null,t),...r),note=t=>h('p','set-note',t);
    const tog=(label,on,f)=>{const i=h('input',{type:'checkbox',checked:on});i.addEventListener('change',()=>f(i.checked));return h('label','chk',i,h('span',null,label));};
    const fld=(label,c)=>h('div','fld',h('span',null,label),c);
    const au=h('input',{type:'text',class:'field',value:Prefs.get('author',''),placeholder:'Guest','aria-label':'Your name'});
    au.addEventListener('change',()=>Prefs.set('author',au.value.trim()));
    /* the palettes with their swatches, as the theme button's menu shows them (user request) */
    const swOf=k=>{const p=PALETTES[k],md=darkShown()?'dark':'light';return [(md==='dark'?p.darkBar:p.bar)?.bar||p[md].chrome,p[md].accent];};
    const pal=h('button',{type:'button',class:'field pal-pick','aria-label':'Palette','aria-haspopup':'menu'});
    const palShow=()=>{const sw=h('span','sw'),c=swOf(App.palette);sw.style.background=`linear-gradient(135deg,${c[0]} 50%,${c[1]} 50%)`;pal.replaceChildren(sw,h('span',null,PALETTES[App.palette]?.label||App.palette),h('span',{class:'pal-chev',html:icon('chevD')}));};
    pal.addEventListener('click',()=>{Menu.open(pal,Object.entries(PALETTES).map(([k,p])=>({label:p.label,checked:App.palette===k,swatch:swOf(k),run:()=>{Palette.set(k);palShow();}})));if(Menu.cur){pal.setAttribute('aria-expanded','true');Menu.cur.onClose=()=>pal.setAttribute('aria-expanded','false');}});
    palShow();
    const lang=h('select',{class:'field','aria-label':'Language'},...OCR_LANGS.map(([k,n])=>h('option',{value:k,selected:k===Prefs.get('ocrLang','eng')},n)));
    lang.addEventListener('change',()=>Prefs.set('ocrLang',lang.value));
    const unl=h('select',{class:'field','aria-label':'Unload documents after'},...[[2,'2 minutes'],[10,'10 minutes'],[30,'30 minutes'],[0,'Never']].map(([v,l])=>h('option',{value:String(v),selected:+Prefs.get('unloadAfter',10)===v},l)));
    unl.addEventListener('change',()=>{Prefs.set('unloadAfter',+unl.value);Docs.sweep();});
    const keepSel=h('select',{class:'field','aria-label':'Keep documents for'},...[[30,'30 days'],[90,'90 days'],[365,'A year'],[0,'Forever']].map(([v,l])=>h('option',{value:String(v),selected:+Prefs.get('keepDays',90)===v},l)));
    keepSel.addEventListener('change',()=>{Prefs.set('keepDays',+keepSel.value);Prefs.set('keepFrom',Date.now());Recent.later();});
    const stor=h('div','set-note set-stor','Checking how much space Folio uses…'),prot=h('button',{type:'button',class:'btn',hidden:true},'Ask the browser to keep it');
    const showStore=async()=>{
      const S=navigator.storage;
      if(!S?.estimate){stor.textContent='How much space Folio uses shows on a secure (HTTPS) connection.';return;}
      try{
        const [e,p]=await Promise.all([S.estimate(),S.persisted?S.persisted():false]);
        stor.replaceChildren(storeBar(e.usage||0,e.quota||0),h('span',null,p?'The browser keeps Folio’s data even when space runs low.':'The browser may clear Folio’s data when space runs low.'));
        prot.hidden=!!p||!S.persist;
      }catch(x){stor.textContent='This browser doesn’t say how much space Folio uses.';}
    };
    prot.addEventListener('click',async()=>{let ok=false;try{ok=await navigator.storage.persist();}catch(x){}if(!ok) toast('The browser didn’t agree. Browsers decide by how much you use a site; bookmarking Folio can help.');showStore();});
    showStore();
    const body=h('div','set-dlg',
      sec('Documents',tog('Save documents automatically',Lib.on(),v=>Lib.setAuto(v)),
        note('Folio keeps your documents in this browser as you work, so you can reopen them from the home page. With this off, press Ctrl+S to keep a document here, and Folio asks before closing changes you haven’t saved. Ctrl+E downloads a document as a PDF.'),
        fld('Unload documents in the background after',unl),note('Unloading frees memory. A document reloads from this browser when you go back to it, with its undo history starting over. Documents with unsaved changes stay loaded.'),
        fld('Keep documents in this browser for',keepSel),note('Counted from when you last opened a document. Pinned and open documents are always kept, and the home page warns about others in their last week. A change gives every document at least a week.'),stor,prot),
      ...this.more.map(f=>f({sec,note,tog,fld})),
      sec('Appearance',fld('Theme',seg([['system','Match system'],['light','Light'],['dark','Dark']],App.theme||'system',v=>Theme.set(v))),fld('Palette',pal)),
      sec('Comments',fld('Your name',au),note('New comments and replies are signed with it.')),
      sec('Drawing',tog('Draw with a stylus only',Pen.only(),v=>Pen.setOnly(v)),note('With this on, a finger scrolls the page instead of drawing with the Pen or erasing with the Eraser, so a resting palm leaves no marks. A mouse and a stylus still work. The options of the Pen and the Eraser (click the tool again) have the same switch.')),
      sec('Measurements',fld('Units',seg([['in','Inches'],['mm','Millimeters'],['pt','Points']],Units.u,v=>Units.set(v)))),
      sec('Text recognition',fld('Language',lang),tog('Straighten tilted pages first',Prefs.get('ocrStraight',true)!==false,v=>Prefs.set('ocrStraight',v))));
    return Dialog.open({title:'Settings',body,cls:'set',actions:[{label:'Done',value:true,kind:'primary'}],init:(box,close)=>{this.close=close;}});
  }
};
/* Wiring: changes, documents opened or made, leaving one, the page going away, fonts once pages render */
bus.on('dirty',()=>{if(App.dirty&&App.pages.length) Lib.changed();else Lib.ui();});
bus.on('reset',()=>Lib.reset());
bus.on('text',v=>Lib.refont(v));
/* the writer needs the PDF's fonts bound whatever has rendered (Save, Export, Print, Extract and Split all go through build) */
{const b0=PdfWriter.prototype.build;PdfWriter.prototype.build=async function(pages,...a){await Promise.all((pages||[]).map(p=>Lib.refontPage(p)));return b0.call(this,pages,...a);};}
bus.on('cur',()=>Lib.viewLater());
bus.on('zoom',()=>Lib.viewLater());
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden'&&Lib.on()&&App.pages.length&&Lib.ver!==Lib.saved) Lib.save();});
window.addEventListener('pagehide',()=>{if(Lib.on()&&App.pages.length&&Lib.ver!==Lib.saved) Lib.save();});
{const ao0=afterOpen;afterOpen=function(...a){Lib.fresh();return ao0.apply(this,a);};}/* its id before doc, which registers it (docs.js) */
/* with autosave on nothing is lost by leaving a document, once it's saved; with it off (or a failed save), the prompt as before */
{const cd0=confirmDiscard;confirmDiscard=async function(next){if(!App.pages.length) return true;if(Lib.on()&&await Lib.flush()) return true;return cd0(next);};}
Object.assign(Actions.m.save,{label:'Download PDF',kbd:MOD+'E'});
Actions.add({id:'libsave',label:'Save in this browser',icon:'libok',kbd:MOD+'S',on:()=>App.pages.length>0,run:()=>Lib.saveNow()});
Actions.add({id:'settings',label:'Settings',icon:'gear',kbd:MOD+',',run:()=>Settings.open()});
Keys.bind('mod+s',()=>{if(App.pages.length) Lib.saveNow();},{inInput:true});
Keys.bind('mod+e',()=>{if(App.pages.length) Actions.run('save');},{inInput:true});
Keys.bind('mod+,',()=>Settings.open(),{inInput:true});
/* The top bar: Download instead of Save, the status by the name, Settings by the keyboard shortcuts */
{
  const sv=$('#top [data-act="save"]');
  if(sv){sv.dataset.i='download';sv.title=`Download PDF (${MOD}E)`;const s=sv.querySelector('span');if(s) s.textContent='Download';}
  $('#top [data-act="keys"]')?.before(h('button',{class:'ib',type:'button','data-act':'settings','data-i':'gear','aria-label':'Settings',title:`Settings (${MOD},)`}));
  $('#docname')?.after(h('button',{id:'lib-st',class:'lib-st',type:'button',hidden:true,onclick:()=>Lib.chip()},h('span','lib-ic'),h('span','lib-tx')));
}
Boot.push(()=>{Recent.render();Lib.ui();});
