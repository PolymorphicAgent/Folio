
/* ===== Tools, actions, groups ===== */
const Tools={m:{},add(t){this.m[t.id]=t;},get(id){return this.m[id];}};
const Actions={m:{},add(a){this.m[a.id]=a;},run(id,...x){const a=this.m[id];if(a&&(!a.on||a.on())) return a.run(...x);}};
const Groups=[
  {id:'view',label:'View',icon:'eye',items:[]},
  {id:'comment',label:'Annotate',icon:'annotate',items:[],note:''},
  {id:'edit',label:'Edit',icon:'textcur',items:[],note:'Text and image editing arrive in stage 2.'},
  {id:'sign',label:'Sign',icon:'sign',items:[],note:'Fill & Sign tools arrive in stages 2 and 3.'},
  {id:'forms',label:'Forms',icon:'forms',items:[],note:'Form field tools arrive in stage 3.'},
  {id:'organize',label:'Organize',icon:'grid',items:[],note:'Page organizing arrives in stage 4.'},
  {id:'redact',label:'Redact',icon:'redact',items:[],note:'Redaction arrives in stage 3.'},
  {id:'export',label:'Export',icon:'export',items:[],note:'Saving and exporting arrive in stage 4.'}
];
const group=id=>Groups.find(g=>g.id===id);
const UNIVERSAL=['select','hand'];

function renderRail(){
  const r=$('#rail');r.textContent='';
  for(const g of Groups) r.append(h('button',{type:'button',class:'grp','data-group':g.id,'aria-current':String(g.id===App.group),
    html:icon(g.icon)+`<span>${esc(g.label)}</span>`,onclick:()=>setGroup(g.id)}));
}
/* ===== Strip items: a tool or action id, '|' (a separator) or a split button {id,label,items} (from v1.2.0). Its main part
   runs the member used last (remembered in Prefs per split id; the first tool member at first), its arrow opens a Menu of the
   members. A '-' among the members is a menu separator; an action member (Scale) runs from the menu and is never the main part.
   Code that reads a group's tools uses groupTools(g), never g.items directly. ===== */
const isSplit=x=>!!x&&typeof x==='object'&&Array.isArray(x.items);
function groupTools(g){
  const out=[];
  for(const it of g.items||[]){
    if(it==='|'||it==='-') continue;
    if(isSplit(it)){for(const m of it.items) if(m!=='|'&&m!=='-') out.push(m);}
    else out.push(it);
  }
  return out;
}
const splitOf=(g,id)=>(g.items||[]).find(x=>isSplit(x)&&x.items.includes(id));
const splitById=id=>{for(const g of Groups) for(const x of g.items||[]) if(isSplit(x)&&x.id===id) return x;return null;};
/* the member a split button's main part stands for: the tool in use if it is a member, else the last one used, else the first */
function splitMain(sp){
  if(sp.main&&Actions.m[sp.main]) return sp.main;/* a split whose main part runs an action (Export's Download PDF) */
  const tool=m=>typeof m==='string'&&Tools.get(m)&&m;
  if(tool(App.tool)&&sp.items.includes(App.tool)) return App.tool;
  const v=Prefs.get('split-'+sp.id,null);
  if(v&&sp.items.includes(v)&&tool(v)) return v;
  return sp.items.find(tool)||null;
}
/* a strip button for a tool id: its own, or the main part of the split button it is a member of */
function stripBtn(id){
  const s=$('#strip');
  if(!s) return null;
  const own=$(`[data-tool="${id}"]`,s);
  if(own) return own;
  return [...s.querySelectorAll('.split')].find(w=>w.dataset.members.split(' ').includes(id))?.querySelector('.main')||null;
}
/* a tick means the tool in use; the main part shows the member it runs */
/* the members of a split button as Menu items (the arrow's menu, and More's when the whole split is hidden there) */
function splitMenu(sp){
  return sp.items.map(m=>{
    if(m==='-'||m==='|') return '-';
    const t=Tools.get(m),a=!t&&Actions.m[m];
    if(t) return {label:t.label,checked:App.tool===m,kbd:t.key?t.key.toUpperCase():undefined,run:()=>chooseTool(m)};
    if(a) return {label:a.label,icon:a.icon,kbd:a.kbd,disabled:actOff(a),run:()=>Actions.run(m)};
    return null;
  }).filter(Boolean);
}
function paintSplit(w,sp){
  const m=splitMain(sp),t=Tools.get(m),act=!t&&sp.main===m&&Actions.m[m];
  const b=$('.main',w);
  if(act){
    b.removeAttribute('data-tool');b.dataset.act=act.id;
    b.title=act.label+(act.kbd?` (${act.kbd})`:'');
    b.classList.toggle('cmp',!!act.compact);
    b.innerHTML=icon(act.icon)+`<span class="lbl">${esc(act.label)}</span>`;
    b.removeAttribute('aria-pressed');w.classList.remove('on');
    return;
  }
  if(!t) return;
  b.removeAttribute('data-act');
  b.dataset.tool=m;
  b.title=t.label+(t.key?` (${t.key.toUpperCase()})`:'');
  b.classList.toggle('cmp',!!t.compact);
  b.innerHTML=icon(t.icon)+`<span class="lbl">${esc(t.label)}</span>`;
  const on=sp.items.includes(App.tool)&&!!Tools.get(App.tool);
  b.setAttribute('aria-pressed',String(on));
  w.classList.toggle('on',on);
}
/* aria-expanded on the button that opened the current menu, true until the menu closes */
function menuExpanded(btn){
  if(!Menu.cur) return;
  btn.setAttribute('aria-expanded','true');
  Menu.cur.onClose=()=>btn.setAttribute('aria-expanded','false');
}
/* Closes the open menu when its button is in the strip (the strip is about to change under it). Returns a function to call
   once the strip is rebuilt: it puts the focus back on that button (the live More when More was rebuilt) if it was inside
   the menu, and the new More says aria-expanded false. */
function closeStripMenu(){
  const c=Menu.cur,at=c?.at;
  if(!(at instanceof Element)||!at.closest('#strip')) return ()=>{};
  const was=c.m.contains(document.activeElement),more=at.matches('.more');
  Menu.close();
  return ()=>{
    /* an anchor the re-fit moved into More (.ovf is display:none) can't take the focus: the live More does */
    const live=at.isConnected&&!at.closest('.ovf');
    const t=live?at:$('#strip .more');
    if(more&&t) t.setAttribute('aria-expanded','false');
    /* nothing to do when something else (the find bar, a dialog) already has the focus */
    const ae=document.activeElement;
    if(was&&(!ae||ae===document.body)){
      const f=t||$('#strip');
      if(f.id==='strip') f.tabIndex=-1;
      f.focus();
      if(document.activeElement!==f){const s=$('#strip');s.tabIndex=-1;s.focus();}
    }
  };
}
/* the restorer of a menu that renderStrip closed; look.js's renderStrip wrapper runs it once the strip is re-fitted */
let stripBack=null;
function stripBackRun(){const b=stripBack;stripBack=null;b?.();}
function splitBtn(sp){
  const w=h('span',{class:'split','data-split':sp.id,'data-members':sp.items.filter(x=>x!=='-'&&x!=='|').join(' '),role:'group','aria-label':sp.label});
  const main=h('button',{type:'button',class:'tool main',onclick:e=>{const d=e.currentTarget.dataset;if(d.act) Actions.run(d.act);else chooseTool(d.tool);}});
  const arrow=h('button',{type:'button',class:'tool arrow','aria-haspopup':'menu',title:sp.label,'aria-label':sp.label+' menu',html:icon('chevD','i s'),
    onclick:e=>{Menu.open(e.currentTarget,splitMenu(sp));menuExpanded(e.currentTarget);}});
  w.append(main,arrow);
  paintSplit(w,sp);
  return w;
}
function renderStrip(){
  const prevBack=stripBack,nowBack=closeStripMenu();
  stripBack=()=>{prevBack?.();nowBack();};
  const s=$('#strip');s.textContent='';
  const g=group(App.group);
  const items=g.bare?[...g.items]:[...UNIVERSAL,...(g.items.length?['|',...g.items]:[])];
  for(const it of items){
    if(it==='|'){s.append(h('span','sep'));continue;}
    if(isSplit(it)){if(splitMain(it)) s.append(splitBtn(it));continue;}
    const t=Tools.get(it),a=!t&&Actions.m[it];
    if(t) s.append(h('button',{type:'button',class:'tool'+(t.compact?' cmp':'')+(t.pin?' pin':'')+(t.last?' last':''),'data-tool':t.id,'aria-pressed':String(App.tool===t.id),
      title:t.label+(t.key?` (${t.key.toUpperCase()})`:''),html:icon(t.icon)+`<span class="lbl">${esc(t.label)}</span>`,onclick:()=>chooseTool(t.id)}));
    else if(a) s.append(h('button',{type:'button',class:'tool'+(a.compact?' cmp':''),'data-act':a.id,title:a.label+(a.kbd?` (${a.kbd})`:''),
      html:icon(a.icon)+`<span class="lbl">${esc(a.label)}</span>`,onclick:()=>Actions.run(a.id)}));
  }
  if(g.note) s.append(h('span','sep'),h('span','note',g.note));
  stripEnable();
}
/* An action's strip button is disabled while its on() test (the gate Actions.run uses) is false, or while it needs a page
   selection (data-need='sel', Organize's buttons) and none is selected. Refreshed when the strip is rebuilt and on the events
   that change what on() looks at. More's menu reads on() when it opens. */
const actOff=a=>{try{return !!a.on&&!a.on();}catch(e){return false;}};
/* a split's arrow stands with its main part when that runs an action: the pair is off together */
const btnOff=b=>{
  const k=b.matches('.arrow')?b.parentNode.querySelector('.main')?.dataset.act:b.dataset.act,a=k&&Actions.m[k];
  return !!a&&actOff(a);
};
function stripEnable(){
  const sel=typeof PageSel!=='undefined'&&PageSel.ids.size>0;
  for(const b of $$('#strip [data-act], #strip .split .arrow')){
    if(b.matches('.arrow')&&!b.parentNode.querySelector('.main')?.dataset.act) continue;
    const off=btnOff(b)||(b.dataset.need==='sel'&&!sel);
    /* a button about to disable while it has the keyboard focus hands the focus on, so Tab doesn't restart from the top */
    if(off&&!b.disabled&&document.activeElement===b){
      const all=$$('#strip button'),i=all.indexOf(b),good=x=>x!==b&&!x.disabled&&!x.closest('.ovf')&&!btnOff(x);
      const to=all.slice(i+1).find(good)||all.slice(0,i).reverse().find(good);
      if(to) to.focus();
      if(!to||document.activeElement!==to){const s=$('#strip');s.tabIndex=-1;s.focus();}
    }
    b.disabled=off;
  }
}
for(const ev of ['pages','cur','doc','restore','dirty','pagesel','group','reset','geom']) bus.on(ev,stripEnable);
/* a tool chosen any way (key, menu, the tour, code) puts a split button's main part on its member; Escape back to Select
   leaves it on the last member */
bus.on('tool',id=>{
  const back=closeStripMenu();
  for(const g of Groups){
    const sp=splitOf(g,id);
    if(!sp||!Tools.get(id)) continue;
    if(Prefs.get('split-'+sp.id,null)!==id) Prefs.set('split-'+sp.id,id);
  }
  for(const w of $$('#strip .split')){
    const sp=splitById(w.dataset.split);
    if(!sp) continue;
    const was=$('.main',w).dataset.tool;
    paintSplit(w,sp);
    if(was!==$('.main',w).dataset.tool&&typeof StripFit!=='undefined') StripFit.fit();
  }
  back();
});
function setTool(id){
  const t=Tools.get(id);
  if(!t) return;
  const prev=Tools.get(App.tool);
  if(prev&&prev!==t) prev.leave?.();
  App.tool=id;
  $('#desk').dataset.tool=id;
  $$('#strip [data-tool]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.tool===id)));
  t.enter?.();
  bus.emit('tool',id);
  Inspector.render();
}
/* Choosing a tool from the strip, a split button, More's menu or its key: the tool already in use with an `again(anchor)` hook
   gets that call instead (its options open or close); anything else is setTool. */
function toolAnchor(id){
  const b=stripBtn(id);
  /* a button hidden in More (.ovf is display:none) can't anchor a popover: the More button does */
  return b&&!b.closest('.ovf')?b:$('#strip>.more')||b;
}
function chooseTool(id){
  const t=Tools.get(id);
  if(t?.again&&App.tool===id){const a=toolAnchor(id);if(a){t.again(a);return;}}
  setTool(id);
}
function setGroup(id){
  App.group=id;
  $$('#rail .grp').forEach(b=>b.setAttribute('aria-current',String(b.dataset.group===id)));
  const g=group(id);
  if(!UNIVERSAL.includes(App.tool)&&!groupTools(g).includes(App.tool)) setTool('select');
  renderStrip();
  bus.emit('group',id);
}

Tools.add({id:'select',label:'Select',icon:'select',key:'v'});
Tools.add({id:'hand',label:'Hand',icon:'hand',key:'h',
  down(e){if(e.button===0&&e.pointerType!=='touch'){e.preventDefault();startPan(e);}}});

/* ===== Inspector (stage 1b adds the document panel) ===== */
const Inspector={
  providers:[],
  render(){
    const b=$('#insp-body');
    b.textContent='';
    for(const f of this.providers){const n=f();if(n){b.append(n);return;}}
  }
};

/* ===== Layout: sidebar, inspector, theme ===== */
const Layout={
  mobile:false,
  init(){
    const mq=matchMedia('(max-width:759px)');
    this.mobile=mq.matches;
    mq.addEventListener('change',e=>{this.mobile=e.matches;this.defaults();});
    this.defaults();
    $('#scrim').addEventListener('click',()=>{this.side(false);this.insp(false);});
  },
  defaults(){
    this.side(this.mobile?false:Prefs.get('side',innerWidth>=900));
    this.insp(this.mobile?false:Prefs.get('insp',innerWidth>=1200));
  },
  side(on,save){$('#app').classList.toggle('side-on',on);if(save&&!this.mobile) Prefs.set('side',on);if(on) Thumbs.mark(App.cur);},
  insp(on,save){$('#app').classList.toggle('insp-on',on);if(save&&!this.mobile) Prefs.set('insp',on);if(on) Inspector.render();}
};
const SideTabs=[{id:'pages',label:'Pages',icon:'pages'}];
function renderTabs(){
  const t=$('#side .tabs');t.textContent='';
  for(const s of SideTabs) t.append(h('button',{type:'button',class:'tab',role:'tab','data-tab':s.id,'aria-selected':String(App.sideTab===s.id),title:s.label,'aria-label':s.label,
    html:icon(s.icon,'i s')+`<span>${esc(s.label)}</span>`,onclick:()=>setSideTab(s.id)}));
}
function setSideTab(id){
  App.sideTab=id;
  $$('#side .tab').forEach(b=>b.setAttribute('aria-selected',String(b.dataset.tab===id)));
  $$('#side .tp').forEach(p=>p.hidden=p.dataset.tab!==id);
  if(id==='pages') Thumbs.mark(App.cur);
}
const Theme={
  set(m){
    App.theme=m;
    const r=document.documentElement;
    if(m==='system') r.removeAttribute('data-theme');else r.setAttribute('data-theme',m);
    Prefs.set('theme',m);
    const b=$('#b-theme');
    b.innerHTML=icon(m==='dark'?'moon':m==='light'?'sun':'auto');
    b.title='Theme: '+({system:'match system',light:'light',dark:'dark'})[m];
  },
  menu(btn){Menu.open(btn,[['system','Match system'],['light','Light'],['dark','Dark']].map(([m,l])=>({label:l,checked:App.theme===m,run:()=>this.set(m)})));}
};

/* ===== Opening files ===== */
function imgKind(b,s,f){
  if(b[0]===0xFF&&b[1]===0xD8&&b[2]===0xFF) return 'jpeg';
  if(b[0]===0x89&&s.slice(1,4)==='PNG') return 'png';
  if(s.startsWith('GIF8')) return 'gif';
  if(s.startsWith('RIFF')&&s.slice(8,12)==='WEBP') return 'webp';
  if(s.startsWith('BM')&&/\.bmp$/i.test(f.name||'')) return 'bmp';
  if(f.type==='image/svg+xml'||/^\s*(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*(<!DOCTYPE[^>]*>\s*)?<svg[\s>]/i.test(s)) return 'svg';
  if((b[0]===0x49&&b[1]===0x49&&b[2]===0x2A&&b[3]===0)||(b[0]===0x4D&&b[1]===0x4D&&b[2]===0&&b[3]===0x2A)) return 'tiff';
  if(s.slice(4,8)==='ftyp'){
    const ft=s.slice(8,40);
    if(/avi[fs]/.test(ft)) return 'avif';
    if(/hei[cxms]|hev[cx]|mif1|msf1/.test(ft)) return 'heic';
  }
  if(/^image\//.test(f.type||'')) return 'other';
  return null;
}
async function sniff(f){
  const b=new Uint8Array(await f.slice(0,1024).arrayBuffer()),s=latin1(b);
  if(s.includes('%PDF-')) return 'pdf';
  return imgKind(b,s,f)?'image':null;
}
function errMsg(e,name){
  const n=e?.name||'';
  if(n==='InvalidPDFException') return `${name} isn't a valid PDF.`;
  if(n==='MissingPDFException') return `${name} is empty.`;
  if(n==='PasswordException') return `${name} needs a password.`;
  return `${name} couldn't be opened. ${e?.message||''}`.trim();
}
async function loadSource(bytes,name){
  let pw=null,aborted=false;
  const task=pdfjsLib.getDocument({data:bytes.slice(),worker:pdfWorker(),isEvalSupported:false,useSystemFonts:true,enableXfa:false,fontExtraProperties:true,disableFontFace:!!globalThis.__folioPathFonts});/* font tables for edits in the PDF's own fonts (pdffonts.js); the switch draws fonts as paths, for tests */
  task.onPassword=(update,reason)=>{
    const wrong=reason===pdfjsLib.PasswordResponses.INCORRECT_PASSWORD;
    Dialog.prompt({title:wrong?'Incorrect password':'Password required',label:wrong?`That password didn't work. Try again for ${name}.`:`${name} is protected. Enter its password to open it.`,type:'password',ok:'Open'})
      .then(v=>{if(v==null){aborted=true;task.destroy();}else{pw=v;update(v);}});
  };
  let pdf;
  try{pdf=await task.promise;}catch(e){if(aborted) throw CANCEL;throw e;}
  const meta=await pdf.getMetadata().catch(()=>null);
  const src={id:uid('s'),name,bytes,pdf,n:pdf.numPages,password:pw,encrypted:pw!=null||!!meta?.info?.EncryptFilterName,meta,pages:[]};
  for(let i=0;i<pdf.numPages;i++){
    const pg=await pdf.getPage(i+1),v=pg.view;
    src.pages.push({view:v.slice(),w:v[2]-v[0],h:v[3]-v[1],rot:pg.rotate||0});
    if(i%40===39){status(`Reading page ${i+1} of ${pdf.numPages}`);await sleep(0);}
  }
  try{src.pageMode=await pdf.getPageMode();}catch(e){}
  return src;
}
function pagesFrom(src){
  const ps=src.pages.map((sp,i)=>({id:uid('p'),src:src.id,si:i,w:sp.w,h:sp.h,view:sp.view,rot0:sp.rot,rot:0,crop:null,objs:[]}));
  src.pids=ps.map(p=>p.id);
  return ps;
}

function resetDoc(){
  Drag.abortAll();
  for(const s of App.sources.values()){try{s.pdf.destroy();}catch(e){}}
  App.sources.clear();
  for(const a of App.assets.values()) URL.revokeObjectURL(a.url);
  App.assets.clear();
  Viewer.clear();
  App.pages=[];App.cur=0;App.primary=null;App.dirty=false;
  bus.emit('reset');
}
async function confirmDiscard(next){
  if(!App.dirty) return true;
  return Dialog.confirm('Discard unsaved changes?',`${next} closes ${App.docName}. Changes you haven't saved will be lost.`,'Discard and continue','danger');
}
function afterOpen(){
  $('#app').classList.remove('no-doc');
  $('#docname').textContent=App.docName;
  document.title=App.docName+' · Folio';
  App.cur=0;
  setZoom(fitZ('auto'),{mode:'auto',keep:false});
  Viewer.build();
  $('#desk').scrollTo(deskLeftFor(0)??0,0);
  Inspector.render();
  bus.emit('doc');
}
async function openPdf(file){
  if(!(await confirmDiscard('Opening '+file.name))) return false;
  Busy.start('Opening '+file.name);
  try{
    const bytes=new Uint8Array(await file.arrayBuffer());
    const src=await loadSource(bytes,file.name);
    resetDoc();
    App.sources.set(src.id,src);
    App.primary=src.id;App.docName=file.name;
    App.pages=pagesFrom(src);
    afterOpen();
    return true;
  }catch(e){
    if(!isCancel(e)) toast(errMsg(e,file.name),{kind:'err'});
    return false;
  }finally{Busy.end();}
}
async function insertPdf(file,at){
  Busy.start('Adding '+file.name);
  try{
    const src=await loadSource(new Uint8Array(await file.arrayBuffer()),file.name);
    App.sources.set(src.id,src);
    const pages=pagesFrom(src);
    Hooks.beforeChange?.('Insert pages');
    App.pages.splice(at,0,...pages);
    markDirty();Viewer.build();goToPage(at);
    bus.emit('inserted',{src,at,pages});
    toast(`Added ${plural(src.n,'page')} from ${file.name}`);
    return at+pages.length;
  }catch(e){
    if(!isCancel(e)) toast(errMsg(e,file.name),{kind:'err'});
    return at;
  }finally{Busy.end();}
}
async function newBlank(){
  if(!(await confirmDiscard('Creating a blank document'))) return;
  resetDoc();
  const [w,hh]=PAPER[defaultPaper()];
  App.pages=[blankPage(w,hh)];App.docName='Untitled.pdf';
  afterOpen();
}
function imagesIn(files,at){
  if(Hooks.images) return Hooks.images(files,at);
  toast('Images to PDF arrives in part 1b.');
}
async function handleFiles(files,mode){
  files=[...files];
  if(!files.length) return;
  const kinds=await Promise.all(files.map(f=>sniff(f).catch(()=>null)));
  const pdfs=files.filter((f,i)=>kinds[i]==='pdf'),imgs=files.filter((f,i)=>kinds[i]==='image');
  const skip=files.length-pdfs.length-imgs.length;
  if(skip) toast(`${skip===1?'1 file was':skip+' files were'} skipped. Folio opens PDFs and images (JPG, PNG, WebP, GIF, SVG).`);
  if(!pdfs.length&&!imgs.length) return;
  let act='open';
  if(App.pages.length&&(mode==='drop'||!pdfs.length)){
    const what=files.length===1?files[0].name:plural(pdfs.length+imgs.length,'file');
    act=await Dialog.open({title:'Add to this document?',body:`What should happen with ${what}?`,actions:[
      {label:'Cancel',value:null},{label:'Open as new document',value:'open'},{label:`Insert after page ${App.cur+1}`,value:'insert',kind:'primary'}]});
    if(!act) return;
  }
  if(act==='open'){
    if(pdfs.length){
      if(!(await openPdf(pdfs[0]))) return;
      let at=App.pages.length;
      for(const f of pdfs.slice(1)) at=await insertPdf(f,at);
      if(imgs.length) await imagesIn(imgs,at);
    }else await imagesIn(imgs,null);
  }else{
    let at=App.cur+1;
    for(const f of pdfs) at=await insertPdf(f,at);
    if(imgs.length) await imagesIn(imgs,at);
  }
}
function pickFiles(accept,mode='open'){
  const inp=$('#f-open');
  inp.accept=accept||'.pdf,application/pdf,image/*';
  inp.onchange=()=>{const f=[...inp.files];inp.value='';handleFiles(f,mode);};
  inp.click();
}

/* ===== Actions ===== */
$('#top [data-act="open"]')?.setAttribute('title',`Open (${MOD}O)`);
[
  {id:'open',label:'Open',icon:'open',kbd:MOD+'O',run:()=>pickFiles()},
  {id:'blank',label:'Blank document',icon:'filePlus',run:newBlank},
  {id:'prev',label:'Previous page',run:()=>goToPage(App.cur-1)},
  {id:'next',label:'Next page',run:()=>goToPage(App.cur+1)},
  {id:'zoom-in',label:'Zoom in',icon:'plus',run:()=>zoomStep(1)},
  {id:'zoom-out',label:'Zoom out',icon:'minus',run:()=>zoomStep(-1)},
  {id:'fit-width',label:'Fit width',icon:'fitW',kbd:MOD+'2',run:()=>applyFit('width')},
  {id:'fit-page',label:'Fit page',icon:'fitP',kbd:MOD+'0',run:()=>applyFit('page')},
  {id:'actual',label:'Actual size',icon:'actual',kbd:MOD+'1',run:()=>applyFit('actual')},
  {id:'toggle-side',label:'Sidebar',icon:'sideL',run:()=>Layout.side(!$('#app').classList.contains('side-on'),true)},
  {id:'toggle-insp',label:'Properties',icon:'info',run:()=>Layout.insp(!$('#app').classList.contains('insp-on'),true)}
].forEach(a=>Actions.add(a));
group('view').items.push('fit-width','fit-page','actual','|','toggle-insp');

/* ===== Keyboard ===== */
const Keys={m:new Map(),bind(combos,fn,o={}){for(const c of [].concat(combos)) this.m.set(c,{fn,...o});}};
const isTyping=t=>!!t?.closest?.('input,textarea,select,[contenteditable="true"],[contenteditable=""]');
function comboKey(e){
  const k=e.key===' '?'space':String(e.key||'').toLowerCase();
  return (e.ctrlKey||e.metaKey?'mod+':'')+(e.altKey?'alt+':'')+(e.shiftKey?'shift+':'')+k;
}
Keys.bind('mod+o',()=>Actions.run('open'),{inInput:true});
Keys.bind(['mod+=','mod++','mod+shift+=','mod+shift++'],()=>{if(!App.pages.length) return false;zoomStep(1);});
Keys.bind(['mod+-','mod+shift+-','mod+shift+_'],()=>{if(!App.pages.length) return false;zoomStep(-1);});
Keys.bind('mod+0',()=>{if(!App.pages.length) return false;applyFit('page');});
Keys.bind('mod+1',()=>{if(!App.pages.length) return false;applyFit('actual');});
Keys.bind('mod+2',()=>{if(!App.pages.length) return false;applyFit('width');});
Keys.bind('home',()=>{if(!App.pages.length) return false;goToPage(0);});
Keys.bind('end',()=>{if(!App.pages.length) return false;goToPage(App.pages.length-1);});
Keys.bind(['arrowleft','arrowright'],e=>{
  const d=$('#desk');
  if(!App.pages.length||d.scrollWidth>d.clientWidth+1||Hooks.arrows?.(e)) return false;
  goToPage(App.cur+(e.key==='ArrowRight'?1:-1));
});
Keys.bind('escape',()=>{Menu.close();if(Hooks.escape?.()) return;if(App.tool!=='select') setTool('select');else return false;});
function onKeyDown(e){
  if(e.defaultPrevented||Dialog.stack.length) return;
  /* [ and ] change the tool's size (its optional size(dir) hook). comboKey can't express an AltGr character; Ctrl alone and Cmd never; range, checkbox, radio, button and color inputs aren't text fields, so the keys work with the options popover focused */
  if(App.pages.length&&(e.key==='['||e.key===']')&&!e.metaKey&&!(e.ctrlKey&&!e.altKey)&&!e.target?.closest?.('textarea,select,[contenteditable="true"],[contenteditable=""],input:not([type=range],[type=checkbox],[type=radio],[type=button],[type=submit],[type=color])')){
    const t=Tools.get(App.tool);
    if(t?.size){t.size(e.key===']'?1:-1);e.preventDefault();return;}
  }
  const typing=isTyping(e.target),k=comboKey(e),b=Keys.m.get(k);
  if(b&&(!typing||b.inInput)){if(b.fn(e)!==false) e.preventDefault();return;}
  if(typing||!App.pages.length) return;
  if(e.key===' '){
    if(e.target.closest('button,a,[role="button"]')) return;
    e.preventDefault();
    if(!App.space){App.space=true;$('#desk').classList.add('space');}
    return;
  }
  if(!e.ctrlKey&&!e.metaKey&&!e.altKey&&k.length===1){
    const g=group(App.group),t=Object.values(Tools.m).find(t=>t.key===k&&((UNIVERSAL.includes(t.id)&&!g.bare)||groupTools(g).includes(t.id)));
    if(t){e.preventDefault();chooseTool(t.id);}
  }
}

/* ===== Boot ===== */
function boot(){
  $$('[data-i]').forEach(el=>el.insertAdjacentHTML('afterbegin',icon(el.dataset.i)));
  $$('[data-act]').forEach(b=>{
    if(!Actions.m[b.dataset.act]){b.hidden=true;return;}
    b.addEventListener('click',()=>Actions.run(b.dataset.act));
  });
  const desk=$('#desk');
  desk.style.setProperty('--z',App.z);
  IO.main=new IntersectionObserver(es=>{for(const en of es){const v=en.target._v;if(!v) continue;v.visible=en.isIntersecting;if(v.visible) Render.want(v);}},{root:desk,rootMargin:'50% 0px'});
  IO.thumb=new IntersectionObserver(es=>{for(const en of es){const v=en.target._v;if(!v) continue;v.visible=en.isIntersecting;if(v.visible) Render.want(v);}},{root:$('#tp-pages'),rootMargin:'300px 0px'});
  Theme.set(Prefs.get('theme','system'));
  $('#b-theme').addEventListener('click',e=>Theme.menu(e.currentTarget));
  $('#z-btn').addEventListener('click',e=>zoomMenu(e.currentTarget));
  renderRail();renderStrip();renderTabs();setSideTab('pages');Layout.init();

  const pin=$('#pg-in');
  pin.addEventListener('focus',()=>pin.select());
  pin.addEventListener('blur',()=>{pin.value=App.pages.length?App.cur+1:'';});
  pin.addEventListener('keydown',e=>{
    if(e.key==='Enter'){const n=parseInt(pin.value,10);if(n>=1&&n<=App.pages.length) goToPage(n-1);pin.blur();}
    else if(e.key==='Escape') pin.blur();
  });

  let sraf=0;
  desk.addEventListener('scroll',()=>{if(!sraf) sraf=requestAnimationFrame(()=>{sraf=0;trackScroll();});},{passive:true});
  ['wheel','touchstart','keydown'].forEach(t=>desk.addEventListener(t,()=>{Viewer.jump=null;},{passive:true}));
  let wf=1,wat=null,wraf=0;
  desk.addEventListener('wheel',e=>{
    if(!(e.ctrlKey||e.metaKey)||!App.pages.length) return;
    e.preventDefault();
    const dy=clamp(e.deltaMode===1?e.deltaY*20:e.deltaY,-50,50);
    wf*=Math.exp(-dy*0.0025);wat={x:e.clientX,y:e.clientY};
    if(!wraf) wraf=requestAnimationFrame(()=>{wraf=0;const f=wf;wf=1;setZoom(App.z*f,{at:wat,live:true});});
  },{passive:false});
  desk.addEventListener('pointerdown',e=>{
    if(!App.pages.length) return;
    if(e.button===1||(App.space&&e.button===0)){e.preventDefault();startPan(e);return;}
    const tl=e.target.closest?.('.textLayer');
    if(tl){tl.classList.add('selecting');window.addEventListener('pointerup',()=>tl.classList.remove('selecting'),{once:true});}
    Tools.get(App.tool)?.down?.(e,hitPage(e));
  });
  desk.addEventListener('pointermove',e=>Tools.get(App.tool)?.hover?.(e));
  new ResizeObserver(debounce(()=>{
    if(App.pages.length&&['width','page','auto'].includes(App.zoomMode)) setZoom(fitZ(App.zoomMode),{mode:App.zoomMode});
  },120)).observe(desk);

  document.addEventListener('keydown',onKeyDown);
  document.addEventListener('keyup',e=>{if(e.key===' '){App.space=false;desk.classList.remove('space');}});
  window.addEventListener('blur',()=>{App.space=false;desk.classList.remove('space');});

  let depth=0;
  const hasFiles=e=>[...(e.dataTransfer?.types||[])].includes('Files');
  window.addEventListener('dragenter',e=>{if(!hasFiles(e)) return;e.preventDefault();depth++;if(!Dialog.stack.length) $('#app').classList.add('dragging');});/* not behind a dialog (fonts dropped on the Fonts dialog) */
  window.addEventListener('dragover',e=>{if(!hasFiles(e)) return;e.preventDefault();e.dataTransfer.dropEffect='copy';});
  window.addEventListener('dragleave',e=>{if(!hasFiles(e)) return;if(--depth<=0){depth=0;$('#app').classList.remove('dragging');}});
  window.addEventListener('drop',e=>{
    if(!hasFiles(e)) return;
    e.preventDefault();depth=0;$('#app').classList.remove('dragging');
    const files=[...e.dataTransfer.files];
    if(Hooks.drop?.(files,e)) return;
    handleFiles(files,'drop');
  });
  window.addEventListener('beforeunload',e=>{if(App.dirty){e.preventDefault();e.returnValue='';}});
  for(const f of Boot) f();
}
