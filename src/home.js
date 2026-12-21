
/* ===== Stage 7 part 2b: the home page, like Word's start screen =====
   It fills the window under the top bar and the tabs: a colored pane on the left (Back to the document, Home, New, Open;
   Settings and the keyboard shortcuts at the bottom; it takes the palette's bar colors), then a greeting with a search
   box, tiles to open a file, start a blank document or make one from images, and a table of every document: the open
   ones first, in tab order, then the others kept in this browser, in the order of a column (Name, Pages, Size, Edited,
   Opened; pressing a column again reverses it). Pressing a row opens its document (or goes to it); its ⋯ button or a
   right-click gives its menu: an open document's is its tab's (docs.js), the others' Open, Download, Rename, Duplicate
   and Remove from this browser. The search box keeps the rows whose names have every word typed. */
/* ===== Home page lists (pure, unit-tested) ===== */
const greet=(hr,name)=>(hr>=5&&hr<12?'Good morning':hr>=12&&hr<18?'Good afternoon':'Good evening')+(name?', '+name:'');
const docUsed=d=>Math.max(d.opened||0,d.edited||0);
/* documents in a column's order (d: 1 ascending, -1 descending); ties go to the most recently used */
function docSort(L,k,d){
  const f={pages:x=>x.pages||0,size:x=>x.size||0,edited:x=>x.edited||0,opened:docUsed}[k]||docUsed;
  const cmp=k==='name'?(a,b)=>String(a.name||'').localeCompare(String(b.name||''),undefined,{numeric:true,sensitivity:'base'}):(a,b)=>{const p=f(a),q=f(b);return p<q?-1:p>q?1:0;};
  return L.slice().sort((a,b)=>cmp(a,b)*d||docUsed(b)-docUsed(a));
}
/* the search: every word typed is in the name, case aside */
const docMatch=(name,q)=>{const n=foldCase(String(name||''));return String(q||'').trim().split(/\s+/).filter(Boolean).every(w=>n.includes(foldCase(w)));};
/* a copy's name that isn't taken yet: test.pdf, then test (copy).pdf, test (copy 2).pdf… */
function copyName(name,taken){
  const m=/^(.*?)(\.pdf)?$/i.exec(String(name||'Untitled.pdf')),ext=m[2]||'.pdf',base=m[1].replace(/ \(copy(?: \d+)?\)$/i,'')||'Untitled';
  const has=new Set([...(taken||[])].map(x=>String(x).toLowerCase()));
  for(let n=1;;n++){const c=`${base} (copy${n>1?' '+n:''})${ext}`;if(!has.has(c.toLowerCase())) return c;}
}
/* a name typed for a document: characters file names can't have become dashes, and it ends in .pdf */
function pdfName(s){
  s=String(s||'').replace(/[\\/:*?"<>|\u0000-\u001f]+/g,'-').replace(/\s+/g,' ').trim();
  return !s||/^\.pdf$/i.test(s)?'':/\.pdf$/i.test(s)?s:s+'.pdf';
}
/* how many days a kept document has before it goes (keep: days kept, 0 forever; from: when that setting last changed,
   which gives every document a week at least) */
const docLeft=(used,keep,now,from=0)=>keep>0?Math.ceil((Math.max(used+keep*864e5,from+7*864e5)-now)/864e5):Infinity;
const docWarn=left=>left<=1?'now':left<=7?'soon':null;
const docWarnText=left=>left<=1?'Removed within a day: open or pin it to keep it':`Removed in ${left} days: open or pin it to keep it`;
/* the documents to remove: unused too long, not pinned, not open */
const docExpired=(L,keep,now,open,from=0)=>keep>0?L.filter(d=>!d.pinned&&!open.has(d.id)&&docLeft(docUsed(d),keep,now,from)<=0):[];
/* the share of storage used, in words */
const pctText=p=>!(p>0)?'0%':p<0.1?'under 0.1%':p<10?(Math.round(p*10)/10)+'%':Math.round(p)+'%';
/* ===== end of home page lists ===== */
Object.assign(ICONS,{
  goBack:'<circle cx="12" cy="12" r="8.5"/><path d="M12.5 8.5 9 12l3.5 3.5M9.3 12H16"/>',
  search:'<circle cx="10.5" cy="10.5" r="6"/><path d="m15 15 4.5 4.5"/>',
  rename:'<path d="M4.5 19.5h4l10-10-4-4-10 10z"/><path d="m13 7 4 4"/>',
  arUp:'<path d="M12 18.5v-13M7.5 10 12 5.5l4.5 4.5"/>',
  arDown:'<path d="M12 5.5v13M7.5 14l4.5 4.5 4.5-4.5"/>',
  pin:'<path d="M9 3.5h6"/><path d="M10 3.5v5.2L7.2 12.5h9.6L14 8.7V3.5z"/><path d="M12 12.5v8"/>'
});
/* how much of the browser's storage Folio uses, as a bar with its numbers (Settings and the home page; user request) */
function storeBar(u,q){
  const p=q>0?u/q*100:0;
  return h('div','stbar'+(p>=95?' full':p>=80?' high':''),
    h('div',{class:'stbar-b',role:'progressbar','aria-label':'Storage used','aria-valuemin':'0','aria-valuemax':'100','aria-valuenow':String(Math.round(p*10)/10)},h('i',{style:{width:(p>0?Math.max(1.5,Math.min(100,p)):0)+'%'}})),
    h('span','stbar-t',`${fmtBytes(u)} of ${fmtBytes(q)} · ${pctText(p)}`));
}
const HOME_COLS=[['name','Name'],['pages','Pages'],['size','Size'],['edited','Edited'],['opened','Opened']];
/* a name typed in the Rename dialog ('' when cancelled or empty), the text selected to type over */
function askName(name){
  const inp=h('input',{class:'field',type:'text',value:baseName(name||''),autocomplete:'off',spellcheck:'false'});
  return Dialog.open({title:'Rename',body:h('label','fld',h('span',null,'Name'),inp),init:()=>setTimeout(()=>inp.select(),0),
    actions:[{label:'Cancel',value:null},{label:'Rename',kind:'primary',value:()=>inp.value}]}).then(v=>v==null?'':pdfName(v));
}
const Recent={
  urls:[],fx:null,t:0,q:'',flash:null,n:0,L:null,
  sort(){const s=Prefs.get('homeSort',null);return s&&HOME_COLS.some(c=>c[0]===s.k)&&(s.d===1||s.d===-1)?s:{k:'opened',d:-1};},
  setSort(k){const s=this.sort();Prefs.set('homeSort',{k,d:s.k===k?-s.d:k==='name'?1:-1});this.render();},
  later(){if((Home.on||!App.pages.length)&&!this.t) this.t=setTimeout(()=>{this.t=0;this.render();},300);},
  /* painted right away from the last list read (the open documents are always current), then again once the library answers */
  async render(){
    const host=$('#hdocs');
    if(!host) return;
    Home.chrome();
    const n=++this.n;
    if(this.L) this.paint(host,this.L,false);
    let L=this.L||[];
    try{L=await Lib.list();}catch(e){}
    try{const es=await navigator.storage?.estimate?.();if(es) this.est={u:es.usage||0,q:es.quota||0};}catch(e){}
    if(n!==this.n) return;/* a newer one is on its way */
    this.L=L;Hooks.seen?.(L.map(d=>d.name));this.paint(host,L,true);
  },
  /* the control a row's focus is on, to give back after the list is rebuilt: its row, which control, and the row's place */
  fxOf(el,host=$('#hdocs')){
    const r=el?.closest?.('.hd-row[data-doc]'),c=r&&['hd-open','hd-pin','hd-more','hd-x'].find(k=>el.classList.contains(k));
    return c?{doc:r.dataset.doc,c,i:$$('.hd-row[data-doc]',host).indexOf(r)}:null;
  },
  paint(host,L,fin){
    const A=document.activeElement,fx=A&&host.contains(A)?this.fxOf(A,host):(!A||A===document.body)?this.fx:null;
    for(const u of this.urls) URL.revokeObjectURL(u);
    this.urls=[];
    const by=new Map(L.map(d=>[d.id,d])),q=this.q,s=this.sort();
    const open=Docs.list.map(e=>Docs.info(e,by.get(e.id))).filter(d=>docMatch(d.name,q));
    const kept=L.filter(d=>!Docs.has(d.id)&&d.id!==App.docId&&docMatch(d.name,q)),pins=docSort(kept.filter(d=>d.pinned),s.k,s.d),rest=docSort(kept.filter(d=>!d.pinned),s.k,s.d);
    host.classList.toggle('none',!Docs.list.length&&!L.length);
    if(!Docs.list.length&&!L.length){host.replaceChildren(this.empty());return;}
    const col=([k,l])=>{const on=s.k===k;return h('button',{type:'button',class:`hd-c c-${k} hd-sort`+(on?' on':''),role:'columnheader','aria-sort':on?(s.d>0?'ascending':'descending'):'none',title:`Sort by ${l.toLowerCase()}`,onclick:()=>this.setSort(k)},
      h('span',null,l),on?h('span',{class:'hd-ar',html:icon(s.d>0?'arUp':'arDown','i s')}):null);};
    const out=[h('div',{class:'hd-row hd-head',role:'row'},...HOME_COLS.map(col),h('span',{class:'hd-c c-act',role:'columnheader','aria-label':'Actions'}))];
    if(open.length) out.push(this.group('Open now',open.map(d=>this.row(d,true)),'open'));
    if(pins.length) out.push(this.group('Pinned',pins.map(d=>this.row(d,false)),'pinned'));
    if(rest.length) out.push(this.group('Recent',rest.map(d=>this.row(d,false)),'recent'));
    if(!open.length&&!pins.length&&!rest.length) out.push(h('p','hd-none',`No documents match “${q.trim()}”.`));
    out.push(h('div','hd-foot',h('span',null,`${plural(L.length,'document')} kept in this browser`),this.est?storeBar(this.est.u,this.est.q):null));
    host.replaceChildren(...out);
    if(fx&&(Home.on||!App.pages.length)){/* the focus stays in the list: the same control, else the row now at that place, else the search */
      const rows=$$('.hd-row[data-doc]',host),r=rows.find(x=>x.dataset.doc===fx.doc);
      const t=r?(r.querySelector('.'+fx.c)||r.querySelector('.hd-open')):rows.length?rows[Math.min(fx.i,rows.length-1)].querySelector('.hd-open'):$('#hfind input');
      t?.focus({preventScroll:true});
    }
    if(fin&&this.flash){
      const r=$$('.hd-row[data-doc]',host).find(x=>x.dataset.doc===this.flash);
      this.flash=null;
      if(r){r.scrollIntoView({block:'nearest'});r.classList.add('flash');r.querySelector('.hd-open')?.focus({preventScroll:true});}
    }
  },
  group(label,rows,g){return h('div',{class:'hd-grp',role:'rowgroup','data-g':g},h('div',{class:'hd-gl',role:'row'},h('span',{role:'rowheader'},label)),...rows);},
  row(d,open){
    const th=h('span','hd-th');
    if(d.thumb){const u=URL.createObjectURL(d.thumb);this.urls.push(u);th.style.backgroundImage=`url("${u}")`;}
    else if(d.locked){th.classList.add('locked');th.innerHTML=icon('lock');th.title='Protected with a password';}
    const sub=[d.front?'Current':'',d.cold?'Unloaded to save memory':'',d.dirty?'Unsaved changes':''].filter(Boolean).join(' · ');
    const meta=[d.pages!=null?plural(d.pages,'page'):'',d.size?fmtBytes(d.size):''].filter(Boolean).join(' · ');
    const at=t=>t?new Date(t).toLocaleString():'',ago=t=>t?libAgo(t):'—',used=docUsed(d);
    const left=!open&&!d.pinned?docLeft(used,+Prefs.get('keepDays',90),Date.now(),+Prefs.get('keepFrom',0)||0):Infinity,w=docWarn(left);
    return h('div',{class:'hd-row'+(d.front?' front':'')+(w?' w-'+w:''),role:'row','data-doc':d.id,
        onclick:e=>{if(!e.target.closest('.hd-act')) this.go(d,open);},
        oncontextmenu:e=>{e.preventDefault();this.menu(d,open,e.clientX||e.clientY?{x:e.clientX,y:e.clientY}:e.currentTarget.querySelector('.hd-more'));}},
      h('div',{class:'hd-c c-name',role:'cell'},
        h('button',{type:'button',class:'hd-open',title:open?(d.front?`Back to ${d.name}`:`Switch to ${d.name}`):`Open ${d.name}`},th,
          h('span','hd-tx',h('b',null,d.name),sub?h('small',null,sub):null,w?h('small','hd-warn',docWarnText(left)):null,meta?h('small','hd-meta',meta):null))),
      h('span',{class:'hd-c c-pages',role:'cell'},d.pages!=null?String(d.pages):'—'),
      h('span',{class:'hd-c c-size',role:'cell'},d.size?fmtBytes(d.size):'—'),
      h('span',{class:'hd-c c-edited',role:'cell',title:at(d.edited)},ago(d.edited)),
      h('span',{class:'hd-c c-opened',role:'cell',title:at(used)},ago(used)),
      h('span',{class:'hd-c c-act hd-act',role:'cell'},
        (open?d.kept:true)?h('button',{type:'button',class:'ib hd-pin'+(d.pinned?' on':''),'aria-pressed':String(!!d.pinned),'aria-label':(d.pinned?'Unpin ':'Pin ')+d.name,title:d.pinned?'Unpin':'Pin to the top',html:icon('pin'),onclick:()=>this.pin(d,!d.pinned)}):null,
        h('button',{type:'button',class:'ib hd-more','aria-label':`More for ${d.name}`,title:'More',html:icon('more'),onclick:e=>this.menu(d,open,e.currentTarget)}),
        open?h('button',{type:'button',class:'ib hd-x','aria-label':`Close ${d.name}`,title:'Close',html:icon('x'),onclick:()=>Docs.close(d.id)}):null));
  },
  async pin(d,on){
    try{await Lib.pin(d.id,on);}catch(e){toast('It couldn’t be pinned: '+(e?.message||e),{kind:'err'});}
    this.render();
  },
  /* the keyboard on the list: arrows, Home and End between documents; Delete asks to remove a kept one */
  key(e){
    const b=e.target.closest?.('#hdocs .hd-open');
    if(!b||e.ctrlKey||e.metaKey||e.altKey) return false;
    const L=$$('#hdocs .hd-open'),i=L.indexOf(b),r=b.closest('.hd-row');
    if(e.key==='Delete'){
      const d=r?.closest('.hd-grp')?.dataset.g!=='open'&&this.L?.find(x=>x.id===r.dataset.doc);
      if(!d) return false;
      e.preventDefault();e.stopPropagation();this.remove(d);return true;
    }
    const j={ArrowDown:i+1,ArrowUp:i-1,Home:0,End:L.length-1}[e.key];
    if(j==null) return false;
    const t=L[clamp(j,0,L.length-1)];
    e.preventDefault();e.stopPropagation();t.focus();t.scrollIntoView({block:'nearest'});
    return true;
  },
  go(d,open){if(!open) Lib.open(d.id);else if(d.front) Home.hide();else Docs.activate(d.id);},
  menu(d,open,at){
    if(open) return Docs.menu(d.id,at);
    Menu.open(at,[{label:'Open',icon:'open',run:()=>Lib.open(d.id)},{label:d.pinned?'Unpin':'Pin to the top',icon:'pin',run:()=>this.pin(d,!d.pinned)},{label:'Download',icon:'download',run:()=>this.download(d)},
      {label:'Rename…',icon:'rename',run:()=>this.rename(d)},{label:'Duplicate',icon:'dup',run:()=>this.duplicate(d)},...Tour.items(d.id),'-',
      {label:'Remove from this browser',icon:'trash',run:()=>this.remove(d)}]);
  },
  async rename(d){
    const name=await askName(d.name);
    if(!name||name===d.name) return;
    try{await Lib.rename(d.id,name);}catch(e){toast('It couldn’t be renamed: '+(e?.message||e),{kind:'err'});}
    this.render();
  },
  async duplicate(d){
    let L=[];try{L=await Lib.list();}catch(e){}
    try{this.flash=await Lib.copy(d.id,copyName(d.name,[...L.map(x=>x.name),...Docs.list.map(x=>x.name)]));}catch(e){toast(libWhy(e),{kind:'err'});}
    this.render();
  },
  /* it's opened to build the PDF, then closed again, and the home page comes back */
  async download(d){
    const prev=App.docId,was=Docs.has(d.id);
    if(!(await Lib.open(d.id))) return;
    await Out.save();
    if(!was&&App.docId===d.id&&!App.dirty) await Docs.close(d.id);
    if(prev&&Docs.has(prev)&&App.docId!==prev) await Docs.activate(prev);
    if(App.pages.length) Home.show();
  },
  async remove(d){
    if(!(await Dialog.confirm('Remove from this browser?',`${d.name} and its edits will be removed from this browser. Files on your computer aren’t touched.`,'Remove','danger'))) return;
    try{await Lib.remove(d.id);}catch(e){toast('It couldn’t be removed: '+(e?.message||e),{kind:'err'});}
    this.render();
  },
  empty(){
    return h('div','hd-empty',h('span',{class:'hd-e-ic',html:icon('file')}),h('b',null,'No documents yet'),
      h('p',null,Lib.on()?'Open a PDF or start a new one above. Folio keeps what you work on in this browser, so it’s here when you come back.':`Open a PDF or start a new one above. Press ${MOD}S to keep a document in this browser, so it’s here when you come back.`));
  }
};
/* The greeting and the Back button follow the time, your name (Settings) and the document behind the home page */
Home.chrome=function(){
  const g=$('#hello');
  if(g) g.textContent=greet(new Date().getHours(),String(Prefs.get('author','')||'').trim());
  const b=$('#hnav .hn-back');
  if(b){const on=this.on&&App.pages.length>0;b.hidden=!on;if(on){b.title=`Back to ${App.docName} (Esc)`;b.setAttribute('aria-label',`Back to ${App.docName}`);}}
};
Home.card=function(){Recent.render();};
/* the line at the bottom of the home page: the version and the commit the page was built from (build.sh's stamp, FOLIO_COMMIT) */
const folioCommit=()=>typeof FOLIO_COMMIT==='string'?FOLIO_COMMIT:'';
Home.version=function(){
  const el=$('#hver');if(!el) return;
  const c=folioCommit();
  el.textContent='Folio '+FOLIO_BUILD;
  if(!c) return;
  const s=document.createElement('span');
  s.textContent=c;
  s.title='Built from commit '+c.replace('+','')+(c.endsWith('+')?', with changes not yet committed':'');
  el.append(' \u00b7 ',s);
};
/* Escape in a search with text clears it first */
Home.esc=function(e){const f=e.target?.closest?.('#hfind');if(!f||!e.target.value) return false;e.target.value='';Recent.q='';Recent.render();return true;};
Boot.push(()=>{
  const f=$('#hfind input');
  if(f){
    const go=debounce(()=>{Recent.q=f.value;Recent.render();},120);
    f.addEventListener('input',go);
    f.addEventListener('keydown',e=>{if(!Home.on&&e.key==='Escape'&&f.value){e.preventDefault();e.stopPropagation();Home.esc(e);}});
  }
  $('#hnav .hn-back')?.addEventListener('click',()=>Home.hide());
  $('#hdocs')?.addEventListener('keydown',e=>Recent.key(e));
  document.addEventListener('focusin',e=>{const t=e.target;if(t.closest?.('#hdocs')){const x=Recent.fxOf(t);if(x) Recent.fx=x;}else if(!t.closest?.('.dlg,.menu')) Recent.fx=null;});
  if(!(+Prefs.get('keepFrom',0)>0)) Prefs.set('keepFrom',Date.now());/* nothing goes in this setting's first week */
  setTimeout(()=>Lib.purge(),4000);setInterval(()=>Lib.purge(),36e5);
  $('#hnav .hn[aria-current="page"]')?.addEventListener('click',()=>$('#hmain')?.scrollTo({top:0,behavior:'smooth'}));
  Home.chrome();
  Home.version();
});
/* at home the key guard hands the list its keys */
{const own0=Home.own;Home.own=e=>{if(e.target.closest?.('#hdocs')) Recent.key(e);else own0(e);};}
