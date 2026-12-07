
/* ===== Stage 7 part 5: backing everything up to one file, and restoring it (user request) =====
   Settings › Back up everything… (part 5a) makes one zip of what Folio keeps in this browser, for moving to another
   browser or computer, or in case this browser clears its storage: manifest.json (what's inside: each document's record
   as the home page lists it, with its files and their types, the tour marked; the fonts' details; the languages),
   README.txt, settings.json (every folio: setting; the saved signatures and stamps are among them), documents/<id>/
   (state.json as the library keeps it, the source PDFs and images under their library keys, thumb.jpg), fonts/<id>.ttf
   or .otf and, when ticked, the text recognition languages (ocr/). Nothing is compressed (PDFs, images and fonts mostly
   are already); the zip is a Blob of pieces (zipParts, save.js), so a big library isn't copied into one buffer.
   Restore from a backup… (part 5b; also a zip dropped on the page, or the link on an empty home page) reads it back
   (Zip: the central directory, stored or deflated entries, each file's CRC checked), shows what's inside, and adds it to
   what's here (a document kept in both keeps its newer version; the tours count as one) or replaces what's here. */

/* ===== Backup files (pure, unit-tested) ===== */
const BK_V=1;
const bkSafe=s=>String(s).replace(/[^\w.-]+/g,'_');
/* the file's name: Folio backup 2026-10-11.zip */
const bkName=d=>`Folio backup ${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}.zip`;
/* an image's extension from its type (bin for one the library doesn't keep) */
function bkExt(type){
  const t=String(type||'').toLowerCase().split(';')[0].trim();
  return {'application/pdf':'pdf','image/png':'png','image/jpeg':'jpg','image/gif':'gif','image/webp':'webp','image/svg+xml':'svg','image/tiff':'tif','image/bmp':'bmp','image/avif':'avif'}[t]||'bin';
}
/* where a library file goes: docId/s/srcId gives documents/docId/s/srcId.pdf (sources are PDFs; images by their type) */
function bkFile(id,key,type){
  const rest=String(key).slice(String(id).length+1).split('/').map(bkSafe).join('/');
  return `documents/${bkSafe(id)}/${rest}.${rest.startsWith('s/')?'pdf':bkExt(type)}`;
}
/* a font with PostScript outlines (OTTO) is .otf, TrueType .ttf; gzipped language data keeps .gz */
const bkFontExt=b=>b?.length>=4&&b[0]===0x4F&&b[1]===0x54&&b[2]===0x54&&b[3]===0x4F?'otf':'ttf';
const bkOcrName=(l,b)=>`ocr/${bkSafe(l)}.traineddata${b?.length>=2&&b[0]===0x1F&&b[1]===0x8B?'.gz':''}`;
/* 'a', 'a and b', 'a, b and c' */
const bkList=L=>L.length<2?L.join(''):L.slice(0,-1).join(', ')+' and '+L[L.length-1];
/* what a backup holds, in words: 3 documents, 1 font, the settings and 2 languages */
function bkSummary(c){
  const n=(k,w)=>c[k]?[c[k]===1?'1 '+w:c[k]+' '+w+'s']:[];
  return bkList([...n('docs','document'),...n('fonts','font'),...(c.settings?['the settings']:[]),...n('langs','language')])||'nothing';
}
/* a record as JSON, without what JSON can't hold (blobs and bytes go in files of their own) */
const bkJSON=v=>JSON.stringify(v,(k,x)=>(typeof Blob!=='undefined'&&x instanceof Blob)||x instanceof ArrayBuffer||ArrayBuffer.isView(x)?undefined:x);
/* Reading a zip (part 5b): the end record in the file's last bytes b ({n, size, off, zip64}; null when there's none) */
function zipEnd(b){
  for(let i=b.length-22;i>=0&&i>=b.length-22-65535;i--) if(b[i]===0x50&&b[i+1]===0x4B&&b[i+2]===5&&b[i+3]===6){
    const v=new DataView(b.buffer,b.byteOffset+i,22),n=v.getUint16(10,true),size=v.getUint32(12,true),off=v.getUint32(16,true);
    return {n,size,off,zip64:n===0xFFFF||size===0xFFFFFFFF||off===0xFFFFFFFF};
  }
  return null;
}
/* the central directory's entries: [{name, flags, method, crc, csize, size, at (where the entry's local header is)}] */
function zipCentral(b,n){
  const v=new DataView(b.buffer,b.byteOffset,b.byteLength),dec=new TextDecoder(),out=[];
  let p=0;
  for(let i=0;i<n;i++){
    if(p+46>b.length||v.getUint32(p,true)!==0x02014B50) throw new Error('The backup’s list of files is damaged.');
    const nl=v.getUint16(p+28,true);
    out.push({name:dec.decode(b.subarray(p+46,p+46+nl)),flags:v.getUint16(p+8,true),method:v.getUint16(p+10,true),crc:v.getUint32(p+16,true),csize:v.getUint32(p+20,true),size:v.getUint32(p+24,true),at:v.getUint32(p+42,true)});
    p+=46+nl+v.getUint16(p+30,true)+v.getUint16(p+32,true);
  }
  return out;
}
/* a local header's length, from its first 30 bytes (-1 when they aren't one) */
const zipLocal=b=>b.length>=30&&b[0]===0x50&&b[1]===0x4B&&b[2]===3&&b[3]===4?30+(b[26]|b[27]<<8)+(b[28]|b[29]<<8):-1;
/* the folder the backup is in: where its manifest.json is (the top, or a folder when it was unzipped and zipped again) */
function bkRoot(names){
  let best=null;
  for(const n of names) if(n==='manifest.json'||n.endsWith('/manifest.json')){const r=n.slice(0,-13);if(best==null||r.length<best.length) best=r;}
  return best;
}
/* why a manifest can't be restored ('' when it can) */
function bkCheck(M){
  if(!M||typeof M!=='object'||M.folio!=='backup'||!(M.v>=1)) return 'That file isn’t a Folio backup.';
  if(M.v>BK_V) return 'This backup was made by a newer Folio. Update Folio to restore it.';
  return '';
}
/* the backup's tour: marked in the manifest; in part 5a's backups, the settings' tourId; with no settings, by its name */
function bkTour(M,S,name){
  const D=M?.documents||[],t=D.find(d=>d.tour);
  if(t) return t.id;
  if(S) return S.tourId&&D.some(d=>d.id===S.tourId)?S.tourId:null;
  return D.find(d=>d.name===name)?.id||null;
}
const BK_ST={new:'Not in this browser',newer:'Newer than the copy here',older:'Older than the copy here',same:'The same as the copy here'};
/* what restoring does with each of the backup's documents. local: the records kept here, docs: the backup's, tour: the
   backup's tour, tourHere: the tour here. In Add, a document kept in both keeps its newer version (the two tours count as
   one: over is the tour here, which a restored tour replaces); st is new, newer, older or same, take whether it's ticked
   to begin with. In Replace, everything is taken. */
function bkPlan(local,docs,replace,tour,tourHere){
  const here=new Map(local.map(d=>[d.id,d]));
  return docs.map(d=>{
    if(replace) return {id:d.id,st:'new',take:true,over:null};
    let o=here.get(d.id),over=null;
    if(!o&&tour&&d.id===tour&&tourHere&&here.has(tourHere)){o=here.get(tourHere);over=tourHere;}
    if(!o) return {id:d.id,st:'new',take:true,over:null};
    const a=d.edited||0,b=o.edited||0,st=a>b?'newer':a<b?'older':'same';
    return {id:d.id,st,take:st==='newer',over};
  });
}
/* two lists without repeats (by key): here's first, then the backup's */
function bkUnion(a,b,key){
  const L=[...(Array.isArray(a)?a:[])],K=new Set(L.map(key));
  for(const x of Array.isArray(b)?b:[]) if(x!=null&&!K.has(key(x))){K.add(key(x));L.push(x);}
  return L;
}
/* saved signatures from both, the newest four of each kind (as Sigs.add keeps them) */
function bkSigs(a,b){
  const L=bkUnion(a,b,s=>s?.url).filter(s=>s?.url).sort((x,y)=>(x.at||0)-(y.at||0));
  for(const k of new Set(L.map(s=>s.kind))) while(L.filter(s=>s.kind===k).length>4) L.splice(L.findIndex(s=>s.kind===k),1);
  return L;
}
/* the settings restoring writes ({key: value}; undefined removes one): the backup's, but never this browser's own
   (BK_OWN; restoring sets tourId and keepFrom itself). In Add, the saved signatures, stamps and font lists are combined
   with the ones here; in Replace, settings only here go. */
const BK_OWN=['tourId','keepFrom','backupAt'];
function bkPrefs(here,from,replace){
  here=here||{};from=from||{};
  const out={};
  for(const [k,v] of Object.entries(from)) if(!BK_OWN.includes(k)) out[k]=v;
  if(replace){for(const k of Object.keys(here)) if(!(k in out)&&!BK_OWN.includes(k)) out[k]=undefined;}
  else{
    const C={sigs:bkSigs(here.sigs,from.sigs),stamps:bkUnion(here.stamps,from.stamps,s=>s?.url).slice(-6),
      fontFav:bkUnion(here.fontFav,from.fontFav,x=>x),fontMRU:bkUnion(here.fontMRU,from.fontMRU,x=>x).slice(0,12)};
    for(const [k,v] of Object.entries(C)) if(k in from||k in here) out[k]=v;
  }
  return out;
}
/* the document a library record belongs to: the key itself in docs and states, and in files the key without its /s/<id> or /a/<id> */
const bkDocOf=(store,key)=>store==='files'?String(key).replace(/\/[sa]\/[^/]+$/,''):String(key);
/* ===== end of backup files ===== */

Object.assign(ICONS,{backup:'<path d="M4.5 8.5h15v11h-15z"/><path d="M3.5 4.5h17v4h-17z"/><path d="M9.5 12.5h5"/>'});
const BK_README=['This is a backup of Folio, the PDF editor: the documents, fonts and settings it kept in one browser.','',
  'To restore it, open Folio, then Settings (Ctrl+,) and Restore from a backup.','',
  'The files inside are for Folio: a document’s PDFs are as they were when it was opened, and its changes are in its',
  'state.json. To get a document as a PDF with its changes, open it in Folio and download it (Ctrl+E).',''].join('\r\n');
/* bytes from what IndexedDB gives back: a Uint8Array, an ArrayBuffer, another view or a Blob */
async function bkBytes(v){
  if(v instanceof Uint8Array) return v;
  if(v instanceof Blob) return new Uint8Array(await v.arrayBuffer());
  if(v instanceof ArrayBuffer) return new Uint8Array(v);
  if(ArrayBuffer.isView(v)) return new Uint8Array(v.buffer,v.byteOffset,v.byteLength);
  return new Uint8Array(0);
}
const bkWhy=e=>e?.name==='QuotaExceededError'?'this browser is out of space':String(e?.message||e||'unknown error').replace(/\.$/,'');
/* a part of the backup, with its checkbox (s: the line under its name) */
function bkPart(title,detail,on,dis){
  const c=h('input',{type:'checkbox',checked:on&&!dis,disabled:dis||null}),s=h('small',null,detail);
  return {c,s,el:h('label','chk bk-part'+(dis?' off':''),c,h('span','bk-t',h('b',null,title),s))};
}
/* Reading a zip file without loading all of it: its directory, then one entry at a time */
const Zip={
  async dir(f){
    const t=new Uint8Array(await f.slice(Math.max(0,f.size-65557)).arrayBuffer()),E=zipEnd(t);
    if(!E) throw new Error('That file isn’t a zip, so it isn’t a Folio backup.');
    if(E.zip64) throw new Error('That backup is over 4 GB, which Folio can’t read.');
    return zipCentral(new Uint8Array(await f.slice(E.off,E.off+E.size).arrayBuffer()),E.n);
  },
  async read(f,e){
    if(e.flags&1) throw new Error(`${e.name} is encrypted.`);
    const n=zipLocal(new Uint8Array(await f.slice(e.at,e.at+30).arrayBuffer()));
    if(n<0) throw new Error(`${e.name} is damaged in the backup.`);
    let b=f.slice(e.at+n,e.at+n+e.csize);
    if(e.method===8){/* a backup someone unzipped and zipped again */
      if(typeof DecompressionStream!=='function') throw new Error('This browser can’t unpack a compressed zip. Restore the file as Folio made it.');
      b=await new Response(b.stream().pipeThrough(new DecompressionStream('deflate-raw'))).blob();
    }else if(e.method!==0) throw new Error(`${e.name} is packed in a way Folio can’t read.`);
    const u=new Uint8Array(await b.arrayBuffer());
    if(u.length!==e.size||crc32(u)!==e.crc) throw new Error(`${e.name} is damaged in the backup.`);
    return u;
  }
};
const Backup={
  /* what the result says when Replace kept the documents and fonts here (the settings, signatures and stamps are still replaced) */
  keptNote:'No document or font here was removed, as the backup couldn’t be read in full.',
  /* the text recognition languages in tesseract.js's cache, where Folio puts them: [{lang, v}] */
  async langs(){
    try{
      const db=await OcrData.open(),r=IDBKeyRange.bound('folio-ocr/','folio-ocr/\uffff');
      return await new Promise((res,rej)=>{
        const t=db.transaction('keyval','readonly'),s=t.objectStore('keyval'),k=s.getAllKeys(r),v=s.getAll(r);
        t.oncomplete=()=>res(k.result.map((x,i)=>({lang:String(x).slice(10).replace(/\.traineddata$/,''),v:v.result[i]})).filter(x=>x.v));
        t.onerror=t.onabort=()=>rej(t.error);
      });
    }catch(e){return [];}
  },
  /* every setting Folio keeps (localStorage folio:…), the saved signatures and stamps among them */
  prefs(){
    const o={};
    try{for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);if(k?.startsWith('folio:')) try{o[k.slice(6)]=JSON.parse(localStorage.getItem(k));}catch(e){}}}catch(e){}
    return o;
  },
  /* what's kept here, for the dialog */
  async info(){
    const [docs,langs]=await Promise.all([Lib.list().catch(()=>[]),this.langs()]),sz=v=>v?.byteLength??v?.size??v?.length??0;
    return {docs,langs,fonts:UserFonts.list.slice(),sigs:Sigs.all().length,stamps:(Prefs.get('stamps',[])||[]).length,
      dsize:docs.reduce((n,d)=>n+(d.size||0)+(d.thumb?.size||0),0),fsize:UserFonts.list.reduce((n,f)=>n+(f.size||f.bytes?.length||0),0),lsize:langs.reduce((n,l)=>n+sz(l.v),0)};
  },
  /* the zip, as a Blob: o says what goes in ({docs, fonts, settings, langs}); note(text) shows how far it's got */
  async make(o,note=()=>{}){
    const made=Date.now(),files=[],enc=new TextEncoder(),tourId=Prefs.get('tourId',''),M={folio:'backup',v:BK_V,made,settings:false,documents:[],fonts:[],ocr:[]};
    /* each file's checksum now; then only a Blob of it is kept */
    const put=async(name,v)=>{const u=typeof v==='string'?enc.encode(v):await bkBytes(v);files.push({name,data:v instanceof Blob?v:new Blob([u]),crc:crc32(u),size:u.length});return u.length;};
    if(o.docs){
      const L=await Lib.list();
      for(const [i,d] of L.entries()){
        note(L.length>1?`Packing document ${i+1} of ${L.length}…`:'Packing the document…');
        const r=IDBKeyRange.bound(d.id+'/',d.id+'/\uffff');
        const [rec,state,keys,vals]=await LibDB.tx(['docs','states','files'],'readonly',S=>[S.docs.get(d.id),S.states.get(d.id),S.files.getAllKeys(r),S.files.getAll(r)]);
        if(!rec||!state) continue;
        const dir=`documents/${bkSafe(d.id)}/`,fl=[];
        for(const [j,k] of keys.entries()){
          const v=vals[j],blob=v instanceof Blob,type=blob?v.type||'':String(k).startsWith(d.id+'/s/')?'application/pdf':'',path=bkFile(d.id,k,type);
          fl.push({key:String(k).slice(d.id.length+1),path,type,blob,size:await put(path,v)});
          vals[j]=null;
        }
        await put(dir+'state.json',bkJSON(state));
        const th=rec.thumb instanceof Blob?dir+'thumb.jpg':null;
        if(th) await put(th,rec.thumb);
        M.documents.push({...JSON.parse(bkJSON(rec)),...(d.id===tourId?{tour:true}:{}),thumb:th,state:dir+'state.json',files:fl});
      }
    }
    if(o.fonts){
      note('Packing your fonts…');
      for(const x of (await UserFonts.tx('readonly',s=>s.getAll()))||[]){
        const {bytes,...meta}=x,u=await bkBytes(bytes),path=`fonts/${bkSafe(x.id)}.${bkFontExt(u)}`;
        await put(path,u);
        M.fonts.push({...JSON.parse(bkJSON(meta)),path,size:u.length});
      }
    }
    if(o.settings){note('Packing the settings…');await put('settings.json',JSON.stringify(this.prefs(),null,1));M.settings=true;}
    if(o.langs){
      note('Packing the text recognition languages…');
      for(const l of await this.langs()){const u=await bkBytes(l.v),path=bkOcrName(l.lang,u);await put(path,u);M.ocr.push({lang:l.lang,path,size:u.length});}
    }
    note('Writing the backup…');
    const {parts}=zipParts([{name:'manifest.json',data:enc.encode(JSON.stringify(M,null,1))},{name:'README.txt',data:enc.encode(BK_README)},...files],new Date(made));
    return {blob:new Blob(parts,{type:'application/zip'}),name:bkName(new Date(made)),M};
  },
  /* Settings › Back up everything…: what goes in, then the file */
  async dialog(){
    if(Docs.busy()) return;
    if(Lib.on()&&App.pages.length) await Lib.flush();
    const I=await this.info(),fams=[...new Set(I.fonts.map(f=>f.family))];
    const more=[...(I.sigs?[plural(I.sigs,'signature')]:[]),...(I.stamps?[plural(I.stamps,'stamp')]:[])];
    const P={
      docs:bkPart('Documents',I.docs.length?`${plural(I.docs.length,'document')}, ${fmtBytes(I.dsize)}`:'No documents are kept in this browser',true,!I.docs.length),
      fonts:bkPart('Your fonts',fams.length?`${fams.join(', ')}, ${fmtBytes(I.fsize)}`:'No fonts added',true,!fams.length),
      settings:bkPart('Settings, signatures and stamps','Theme, palette, your name and more'+(more.length?', plus '+bkList(more):''),true,false),
      langs:I.langs.length?bkPart('Text recognition languages',`${bkList(I.langs.map(l=>ocrName(l.lang)))}, ${fmtBytes(I.lsize)}. Folio can download these again.`,false,false):null};
    const L=Object.values(P).filter(Boolean),tot=h('p','bk-tot'),prog=h('p',{class:'bk-prog',role:'status'});
    const sum=()=>{tot.textContent=`About ${fmtBytes((P.docs.c.checked?I.dsize:0)+(P.fonts.c.checked?I.fsize:0)+(P.langs?.c.checked?I.lsize:0)+2048)}.`;};
    for(const p of L) p.c.addEventListener('change',sum);
    sum();
    /* open documents with changes this browser hasn't kept yet go in as they were last kept */
    const unk=x=>x&&(x.ver!==x.saved||!x.inLib);
    const un=(App.pages.length&&unk(Lib))||Docs.list.some(e=>e.parked&&!e.parked.unloaded&&unk(e.parked.lib));
    const body=h('div','bk-dlg',h('p','set-note','One file with what Folio keeps in this browser, for moving to another browser or computer, or in case this browser clears its storage.'),
      h('div','bk-parts',...L.map(p=>p.el)),
      un?h('p','bk-warn','Some open documents have changes this browser hasn’t kept yet, so they go in as last saved. Save them first (Ctrl+S) to include those changes.'):null,
      tot,prog);
    const go=async()=>{
      const o={docs:P.docs.c.checked,fonts:P.fonts.c.checked,settings:P.settings.c.checked,langs:!!P.langs?.c.checked};
      if(!Object.values(o).some(Boolean)){toast('Choose something to back up.');return false;}
      const was=L.map(p=>p.c.disabled);
      for(const p of L) p.c.disabled=true;
      Busy.start('Backing up');
      try{
        const B=await this.make(o,t=>{prog.textContent=t;status(t);});
        prog.textContent=`Saving ${B.name} (${fmtBytes(B.blob.size)})…`;
        if(!(await Save.file(B.blob,B.name))){prog.textContent='';return false;}
        Prefs.set('backupAt',B.M.made);
        toast(`Backed up to ${B.name}.`);
        return true;
      }catch(e){
        console.warn('Folio backup',e);prog.textContent='';
        toast('The backup couldn’t be made: '+bkWhy(e).slice(0,140),{kind:'err'});
        return false;
      }finally{Busy.end();L.forEach((p,i)=>{p.c.disabled=was[i];});}
    };
    return Dialog.open({title:'Back up everything',body,cls:'bk',actions:[{label:'Cancel',value:null},{label:'Back up',kind:'primary',value:true,guard:go}]});
  },
  /* Part 5b: a backup, read without unpacking all of it: {file, M (the manifest), S (its settings, or null), get(path), has(path), tour} */
  async read(file){
    const E=await Zip.dir(file),root=bkRoot(E.map(e=>e.name));
    if(root==null) throw new Error('That file isn’t a Folio backup.');
    const map=new Map(E.map(e=>[e.name,e])),dec=new TextDecoder();
    const get=p=>{const e=map.get(root+p);if(!e) return Promise.reject(new Error(`${p} is missing from the backup.`));return Zip.read(file,e);};
    const json=async p=>{const u=await get(p);try{return JSON.parse(dec.decode(u));}catch(e){throw new Error(`${p} in the backup can’t be read.`);}};
    let M;
    try{M=await json('manifest.json');}catch(e){throw /damaged/.test(e?.message)?e:new Error('That file isn’t a Folio backup.');}
    const why=bkCheck(M);
    if(why) throw new Error(why);
    for(const k of ['documents','fonts','ocr']) if(!Array.isArray(M[k])) M[k]=[];
    let S=null;
    if(M.settings&&map.has(root+'settings.json')){try{S=await json('settings.json');if(!S||typeof S!=='object') S=null;}catch(e){S=null;}}
    return {file,M,S,get,has:p=>!!p&&map.has(root+p),tour:bkTour(M,S,Tour.name)};
  },
  /* Restore from a backup…: pick the file (or one dropped), read it, show what's inside */
  async restore(file){
    if(Docs.busy()) return;
    file=file||await pickOne('.zip,application/zip');
    if(!file) return;
    let B;
    Busy.start('Reading the backup');
    try{B=await this.read(file);}
    catch(e){toast(e?.message||'That file couldn’t be read.',{kind:'err'});return;}
    finally{Busy.end();}
    return this.preview(B);
  },
  async preview(B){
    const M=B.M,docs=M.documents,fonts=M.fonts,langs=M.ocr,S=B.S;
    const local=await Lib.list().catch(()=>[]),fhere=(await UserFonts.tx('readonly',s=>s.getAll()))||[];
    const tt=Prefs.get('tourId',''),tourHere=tt&&local.some(d=>d.id===tt)?tt:null;
    const fams=[...new Set(fonts.map(f=>f.family))],dup=fonts.filter(f=>fhere.some(x=>x.key===f.key&&x.st===f.st)).length;
    const sg=S&&Array.isArray(S.sigs)?S.sigs.length:0,sp=S&&Array.isArray(S.stamps)?S.stamps.length:0,more=[...(sg?[plural(sg,'signature')]:[]),...(sp?[plural(sp,'stamp')]:[])];
    const P={
      docs:bkPart('Documents',docs.length?`${plural(docs.length,'document')}, ${fmtBytes(docs.reduce((n,d)=>n+(d.size||0),0))}`:'None in this backup',true,!docs.length),
      fonts:bkPart('Your fonts',fams.length?fams.join(', '):'None in this backup',true,!fams.length),
      settings:bkPart('Settings, signatures and stamps',S?'Theme, palette, your name and more'+(more.length?', plus '+bkList(more):''):'Not in this backup',true,!S),
      langs:langs.length?bkPart('Text recognition languages',bkList(langs.map(l=>ocrName(l.lang))),true,false):null};
    const rows=docs.map(d=>{const c=h('input',{type:'checkbox'}),s=h('small');return {d,c,s,p:null,el:h('label','chk bk-doc',c,h('span','bk-dn',d.name||'Untitled'),s)};});
    const list=rows.length?h('div','bk-docs',...rows.map(r=>r.el)):null;
    const mnote=h('p','set-note'),wnote=h('p',{class:'bk-warn',hidden:true}),prog=h('p',{class:'bk-prog',role:'status'});
    const act={label:'Restore',kind:'primary',value:true};
    let mode='add',R=null;
    /* the open documents restoring replaces: all of them in Replace, otherwise the ones ticked (and the tour here when the backup's replaces it) */
    const closing=()=>{
      if(!P.docs.c.checked||!docs.length) return [];
      if(mode==='replace') return Docs.list.map(e=>e.id);
      const T=new Set();for(const r of rows) if(r.c.checked){T.add(r.d.id);if(r.p?.over) T.add(r.p.over);}
      return Docs.list.filter(e=>T.has(e.id)).map(e=>e.id);
    };
    const notes=()=>{
      const rep=mode==='replace';
      list?.classList.toggle('off',!P.docs.c.checked);
      for(const r of rows) r.c.disabled=!P.docs.c.checked;
      if(fams.length) P.fonts.s.textContent=fams.join(', ')+(!rep&&dup?(dup===fonts.length?' (already here)':` (${dup} of ${fonts.length} already here)`):'');
      const gone=[...(P.docs.c.checked&&docs.length&&local.length?[plural(local.length,'document')]:[]),...(P.fonts.c.checked&&fams.length&&fhere.length?[plural(fhere.length,'font')]:[])];
      mnote.textContent=rep?(gone.length?`The ${bkList(gone)} kept here now are removed once the backup is read, unless part of it can’t be.`:'Nothing kept here is removed.')+(P.settings.c.checked&&S?' The settings here are replaced.':'')
        :'Adds the backup to what’s here: a document kept in both keeps its newer version, and the saved signatures and stamps are combined.';
      const n=closing().length;
      wnote.hidden=!n;wnote.textContent=n?`${n===1?'One open document is':n+' open documents are'} closed first, as restoring replaces ${n===1?'it':'them'}.`:'';
      if(act._btn){act._btn.textContent=rep?'Replace and restore':'Restore';act._btn.className='btn '+(rep?'danger':'primary');}
    };
    const plan=()=>{
      const rep=mode==='replace',Pl=bkPlan(local,docs,rep,B.tour,tourHere);
      rows.forEach((r,i)=>{r.p=Pl[i];r.c.checked=Pl[i].take;r.s.textContent=(rep?'':BK_ST[Pl[i].st]+', ')+'edited '+libAgo(r.d.edited||r.d.created||M.made);});
      notes();
    };
    for(const p of Object.values(P)) p?.c.addEventListener('change',notes);
    for(const r of rows) r.c.addEventListener('change',notes);
    const ms=seg([['add','Add to what’s here'],['replace','Replace what’s here']],'add',v=>{mode=v;plan();});
    const made=new Date(M.made||0);
    act.guard=async()=>{
      const rep=mode==='replace',o={replace:rep,docsPart:P.docs.c.checked&&docs.length>0,docs:P.docs.c.checked?rows.filter(r=>r.c.checked).map(r=>r.p):[],
        fonts:P.fonts.c.checked&&fonts.length>0,settings:P.settings.c.checked&&!!S,langs:!!P.langs?.c.checked};
      if(!o.docs.length&&!(rep&&o.docsPart)&&!o.fonts&&!o.settings&&!o.langs){toast('Choose something to restore.');return false;}
      const cl=closing();
      if(cl.length){await Docs.closeMany(cl);if(cl.some(id=>Docs.has(id))){toast('Nothing was restored: a document stayed open.');return false;}}
      const all=[...Object.values(P).filter(Boolean).map(p=>p.c),...rows.map(r=>r.c)],was=all.map(c=>c.disabled);
      for(const c of all) c.disabled=true;
      Busy.start('Restoring');
      try{R=await this.apply(B,o,local,t=>{prog.textContent=t;status(t);});return true;}
      catch(e){console.warn('Folio restore',e);toast('The backup couldn’t be restored: '+bkWhy(e),{kind:'err'});return false;}
      finally{Busy.end();prog.textContent='';all.forEach((c,i)=>{c.disabled=was[i];});}
    };
    const body=h('div','bk-dlg',
      h('p','set-note rs-made',`${B.file.name||'This backup'}, made ${made.toLocaleDateString([],{year:'numeric',month:'long',day:'numeric'})} at ${libTime(made.getTime())}.`),
      h('div','bk-parts',P.docs.el,list,P.fonts.el,P.settings.el,P.langs?P.langs.el:null),
      h('div','bk-mode',ms,mnote),wnote,prog);
    const v=await Dialog.open({title:'Restore from a backup',body,cls:'bk rs',actions:[{label:'Cancel',value:null},act],init:()=>plan()});
    if(!v||!R) return;
    if(App.pages.length&&!Home.on) Home.show();
    try{await Recent.render();}catch(e){}
    await this.result(R);
  },
  /* what a restore says when it is done: a toast, or a dialog listing what couldn’t be restored */
  async result(R){
    const what=bkSummary({docs:R.docs,fonts:R.fonts,settings:R.settings,langs:R.langs});
    if(R.bad.length) await Dialog.open({title:'Part of the backup couldn’t be restored',body:h('div','bk-dlg',h('p','set-note',what==='nothing'?'Nothing was restored. These couldn’t be:':`Restored ${what}. These couldn’t be:`),h('ul','bk-bad',...R.bad.map(t=>h('li',null,t))),R.keptHere?h('p','set-note',Backup.keptNote):null)});
    else toast(what==='nothing'?'Nothing needed restoring: what you ticked is here already.':`Restored ${what}.`);
  },
  /* the restore itself: o = {replace, docsPart, docs (bkPlan's entries ticked), fonts, settings, langs}; what came back, and what couldn't */
  async apply(B,o,local,note=()=>{}){
    const res={docs:0,fonts:0,settings:false,langs:0,bad:[],keptHere:false},dec=new TextDecoder(),Rg=x=>IDBKeyRange.bound(x+'/',x+'/\uffff');
    let tour=null;
    /* one rule for the whole restore: every ticked part is read first, and Replace removes nothing here when any of it failed */
    const fhere=o.fonts?(await UserFonts.tx('readonly',s=>s.getAll()))||[]:[],fgot=[];
    let fbad=0;
    if(o.fonts) for(const f of B.M.fonts){
      if(!o.replace&&fhere.some(x=>x.key===f.key&&x.st===f.st)) continue;
      try{const {path,...meta}=f;fgot.push({...meta,bytes:await B.get(path)});}
      catch(e){fbad++;res.bad.push(`${f.family||f.name||'A font'}: ${bkWhy(e)}`);}
    }
    if(o.docsPart&&(o.docs.length||o.replace)){
      const kept=new Set();let failed=0;/* replacing: the ids the backup brings, as strings */
      const here=new Map(local.map(d=>[d.id,d])),D=new Map(B.M.documents.map(d=>[d.id,d]));
      for(const [i,p] of o.docs.entries()){
        const d=D.get(p.id);
        if(!d) continue;
        note(o.docs.length>1?`Restoring document ${i+1} of ${o.docs.length}…`:'Restoring the document…');
        try{
          const state=JSON.parse(dec.decode(await B.get(d.state))),files=[];
          for(const f of d.files||[]){const u=await B.get(f.path);files.push([`${d.id}/${f.key}`,f.blob?new Blob([u],{type:f.type||''}):u]);}
          const thumb=B.has(d.thumb)?new Blob([await B.get(d.thumb)],{type:'image/jpeg'}):null;
          const {state:_s,files:_f,thumb:_t,tour:_u,...rec}=d,over=o.replace?null:p.over,old=o.replace?null:here.get(d.id)||(over&&here.get(over));
          const meta={...rec,thumb};
          if(old?.pinned) meta.pinned=true;
          await LibDB.tx(['docs','states','files'],'readwrite',S=>{
            S.files.delete(Rg(d.id));
            if(over){S.docs.delete(over);S.states.delete(over);S.files.delete(Rg(over));}
            for(const [k,v] of files) S.files.put(v,k);
            S.states.put(state,d.id);S.docs.put(meta);
          });
          res.docs++;kept.add(String(d.id));
          if(d.id===B.tour) tour=d.id;
        }catch(e){console.warn('Folio restore',e);kept.add(String(d.id));failed++;res.bad.push(`${d.name||'A document'}: ${bkWhy(e)}`);}
      }
      /* Replace removes the rest only now, after the backup was read, and only when every ticked document came back: if one
         couldn't be read the backup may be damaged, so nothing here is removed */
      if(o.replace&&!failed&&!fbad) await LibDB.tx(['docs','states','files'],'readwrite',S=>{
        for(const n of ['docs','states','files']){const q=S[n].openKeyCursor();q.onsuccess=()=>{const c=q.result;if(!c) return;if(!kept.has(bkDocOf(n,c.primaryKey))) S[n].delete(c.primaryKey);c.continue();};}
      });
    }
    if(o.replace&&(fbad||res.bad.length)) res.keptHere=true;
    if(o.fonts){
      note('Restoring your fonts…');
      const ok=[];let pbad=0;
      for(const f of fgot){
        try{if((await UserFonts.put(f))==null) throw new Error('it couldn’t be kept in this browser');ok.push(f);res.fonts++;}
        catch(e){pbad++;res.bad.push(`${f.family||f.name||'A font'}: ${bkWhy(e)}`);}
      }
      /* put first, then drop what is stale in one go: a font that didn't go in keeps the copy here, and one that did leaves no
         twin (same family and style under another id); Replace also drops the fonts the backup didn't bring, when nothing failed */
      const put=new Set(ok.map(f=>f.id)),sig=new Set(ok.map(f=>f.key+'/'+f.st)),sweep=o.replace&&!res.keptHere&&!pbad;
      if(o.replace) await UserFonts.tx('readwrite',s=>{for(const x of fhere) if(!put.has(x.id)&&(sweep||sig.has(x.key+'/'+x.st))) s.delete(x.id);});
      UserFonts.list=[];await UserFonts.load();UserFonts.changed();
    }
    if(o.settings&&B.S){
      note('Restoring the settings…');
      for(const [k,v] of Object.entries(bkPrefs(this.prefs(),B.S,o.replace))){try{if(v===undefined) localStorage.removeItem('folio:'+k);else Prefs.set(k,v);}catch(e){}}
      this.applyPrefs();res.settings=true;
    }
    if(o.langs){
      note('Restoring the text recognition languages…');
      for(const l of B.M.ocr){
        try{const u=await B.get(l.path);if(!ocrDataOk(u)) throw new Error('it isn’t Tesseract language data');await OcrData.put(l.lang,u);res.langs++;}
        catch(e){res.bad.push(`${ocrName(l.lang)}: ${bkWhy(e)}`);}
      }
    }
    /* the tour (user request): the backup's, with Reset tour, when it came back; none when the one here is gone */
    if(tour) Prefs.set('tourId',tour);
    else{const t=Prefs.get('tourId','');if(t&&!Docs.has(t)){let r=null;try{r=await LibDB.tx(['docs'],'readonly',S=>S.docs.get(t));}catch(e){}if(!r) Prefs.set('tourId','');}}
    /* what came back counts from now: a backup's documents last opened long ago aren't removed within the week */
    if(res.docs||res.settings) Prefs.set('keepFrom',Date.now());
    return res;
  },
  /* settings that came back take effect now: the look, units, autosave, and the tools' remembered styles read at start */
  applyPrefs(){
    try{
      Theme.set(Prefs.get('theme','system'));Palette.set(Prefs.get('palette','pencil'));
      const u=Prefs.get('units',null);if(u&&u!==Units.u) Units.set(u);
      Lib.setAuto(Prefs.get('autosave',true)!==false);
      Object.assign(TextStyle.d,Prefs.get('textStyle',{})||{});
      const cs=Prefs.get('cmStyle',{})||{};for(const k in CM_DEF) CmStyle.d[k]={...CM_DEF[k],...(cs[k]&&typeof cs[k]==='object'?cs[k]:{})};
      for(const k in CM_DEF) bus.emit('cmstyle',k);bus.emit('prefs','stylusOnly');/* the Pen's dot and status line follow */
      Home.chrome?.();
    }catch(e){console.warn('Folio: settings from a backup',e);}
  }
};
/* Settings: Backup, after Documents */
Settings.more.push(({sec,note})=>{
  const last=h('p','set-note bk-last'),show=()=>{const t=+Prefs.get('backupAt',0)||0;last.textContent=t?`Last backed up ${libAgo(t)}.`:'Not backed up from this browser yet.';};
  show();
  return sec('Backup',note('Your documents, fonts, settings, signatures and stamps in one file, for moving to another browser or computer, or in case this browser clears its storage.'),
    h('div','bk-btns',h('button',{type:'button',class:'btn',onclick:async()=>{await Backup.dialog();show();}},'Back up everything…'),
      h('button',{type:'button',class:'btn',onclick:()=>{Settings.close?.(null);Backup.restore();}},'Restore from a backup…')),last);
});
/* a zip dropped on the page is restored; an empty home page offers it too */
Drops.push(files=>{if(files.length!==1||!/\.zip$/i.test(files[0].name||'')) return false;Backup.restore(files[0]);return true;});
{const e0=Recent.empty;Recent.empty=function(){const el=e0.call(this);el.append(h('p','hd-e-bk','Moving from another browser? ',h('button',{type:'button',onclick:()=>Backup.restore()},'Restore from a backup')));return el;};}

/* ===== After stage 7 part 5 (user request): deleting all data =====
   Settings › Delete all data… deletes everything Folio keeps in this browser, as clearing the site's data would, but only
   Folio's (the folio-docs and folio-fonts databases, its languages in tesseract.js's cache, the folio: settings), after
   the user types a sentence exactly (capitals count; pasting doesn't). Open documents close without saving, and the page
   starts afresh. */
const Wipe={
  phrase:'Delete all my Folio data',
  async dialog(){
    if(Docs.busy()) return;
    const I=await Backup.info();
    const what=bkList([...(I.docs.length?[plural(I.docs.length,'document')]:[]),...(I.fonts.length?[plural(I.fonts.length,'font')]:[]),'your settings',
      ...(I.sigs?[plural(I.sigs,'saved signature')]:[]),...(I.stamps?[plural(I.stamps,'stamp')]:[]),...(I.langs.length?['the '+bkList(I.langs.map(l=>ocrName(l.lang)))+' language data']:[])]);
    const inp=h('input',{class:'field',type:'text',autocomplete:'off',spellcheck:'false','aria-label':'The sentence, to confirm'});
    for(const ev of ['paste','drop']) inp.addEventListener(ev,e=>{e.preventDefault();toast('Type the sentence: pasting it doesn’t count.');});
    const act={label:'Delete all data',kind:'danger',value:'go',disabled:true};
    inp.addEventListener('input',()=>{if(act._btn) act._btn.disabled=inp.value.trim()!==this.phrase;});
    const body=h('div','wipe-dlg',
      h('p',null,`This deletes everything Folio keeps in this browser: ${what}. Open documents close without saving. It can’t be undone.`),
      h('p',null,'To confirm, type ',h('b','wipe-ph',this.phrase),' exactly as it’s written here.'),inp);
    const v=await Dialog.open({title:'Delete all data?',body,cls:'wipe',actions:[{label:'Cancel',value:null},{label:'Back up first…',value:'bk'},act]});
    if(v==='bk') return Backup.dialog();
    if(v==='go') return this.run();
  },
  async run(){
    Busy.start('Deleting');
    try{
      try{await Ocr.end();}catch(e){}
      clearTimeout(Lib.t);
      for(const e of Docs.list){const st=e.parked;if(!st||st.unloaded) continue;for(const s of st.sources?.values()||[]){try{s.pdf.destroy();}catch(x){}}for(const a of st.assets?.values()||[]) URL.revokeObjectURL(a.url);}
      Docs.list=[];App.dirty=false;
      if(App.pages.length) resetDoc();
      for(const o of [LibDB,UserFonts,OcrData]){try{(await o.db)?.close();}catch(e){}o.db=null;}
      const del=n=>new Promise(res=>{let r;try{r=indexedDB.deleteDatabase(n);}catch(e){res();return;}r.onsuccess=r.onerror=()=>res();r.onblocked=()=>toast('Close Folio in your other tabs and windows to finish.');});
      await Promise.race([Promise.all([del('folio-docs'),del('folio-fonts')]),sleep(5000)]);
      try{await OcrData.tx('readwrite',s=>s.delete(IDBKeyRange.bound('folio-ocr/','folio-ocr/\uffff')));}catch(e){}
      try{for(let i=localStorage.length-1;i>=0;i--){const k=localStorage.key(i);if(k?.startsWith('folio:')) localStorage.removeItem(k);}}catch(e){}
      try{sessionStorage.setItem('folio-wiped','1');}catch(e){}
    }finally{Busy.end();}
    location.reload();
  }
};
Settings.more.push(({sec,note})=>sec('Delete data',note('Deletes everything Folio keeps in this browser: documents, fonts, settings, signatures, stamps and text recognition languages, as clearing this site’s data would. Back up first if you might want them again.'),
  h('button',{type:'button',class:'btn danger',onclick:()=>{Settings.close?.(null);Wipe.dialog();}},'Delete all data…')));
Boot.push(()=>{try{if(sessionStorage.getItem('folio-wiped')){sessionStorage.removeItem('folio-wiped');setTimeout(()=>toast('Everything Folio kept in this browser was deleted.'),400);}}catch(e){}});
