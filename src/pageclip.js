/* Page clipboard (v1.5.1): copying, cutting and pasting pages within a document and between open ones. First the pure helpers (unit-tested), then PageClip: copy() takes a synchronous snapshot and finishes it asynchronously (finish(), whose promise is pend.done and the returned done); paste() waits for that, then place() puts the pages in; the native clipboard events, the menus and the second menu for another document come last. */

/* ===== Page clipboard (pure, unit-tested) =====
   Plain objects in, new objects out: none of these functions changes its arguments.
   A page is {id, src, si, fdup, objs}; "records" are what was taken out of a source's pages:
   {gone:[{a, si, rect, field}], ink:[{si, k, n, p0, b}]} (a: the annotation's id without the "src:" prefix). */
const pcClone=v=>v===undefined?undefined:JSON.parse(JSON.stringify(v));
/* The key of a field's typed value: as fkey in fillsign.js (a duplicated page's fields are its own) */
const pcKey=(src,name,ns)=>src+':'+name+(ns?'@'+ns:'');
/* The records of one source in App.clean's form (gone ids "src:annot", ink by source) */
function pcRecs(clean,srcId){
  const pre=srcId+':',gone=[],ink=[];
  for(const x of clean?.gone||[]) if(x.src===srcId) gone.push({a:String(x.id).startsWith(pre)?String(x.id).slice(pre.length):String(x.id),si:x.si,rect:x.rect?[...x.rect]:null,field:!!x.field});
  for(const x of clean?.ink||[]) if(x.src===srcId) ink.push({si:x.si,k:x.k,n:x.n,p0:x.p0?[...x.p0]:x.p0,b:x.b?[...x.b]:x.b});
  return {gone,ink};
}
/* Same records? Order doesn't matter; gone ones by annotation and field flag, ink by page index and stroke */
function pcSameRecs(r1,r2){
  const g=r=>(r?.gone||[]).map(x=>x.a+'|'+(x.field?1:0)).sort().join(','),i=r=>(r?.ink||[]).map(x=>x.si+'|'+x.k).sort().join(',');
  return g(r1)===g(r2)&&i(r1)===i(r2);
}
/* The namespace each (source, namespace) of the pasted pages gets in the destination: it is kept unless the destination has a page
   with the same pair or typed values left under it; then one fresh namespace (mk()) for the pair, so pages that shared fields
   still share them (a key belongs to a namespace only if it ends in one a page of that source has). pasted: pages, already on destination source ids; dest: {pages, keys: App.fields' keys}. Map 'src|ns' -> ns */
function pcNs(pasted,dest,mk){
  const out=new Map(),pages=dest?.pages||[],keys=dest?.keys||[];
  /* the namespaces in use for a source: a key ends in one of them, or it is a plain name (no guessing from the key's shape) */
  const nssOf=src=>[...pages,...pasted].filter(q=>q.src===src&&q.fdup).map(q=>q.fdup);
  const used=(src,ns)=>pages.some(q=>q.src===src&&(q.fdup||'')===ns)||keys.some(k=>{
    if(!String(k).startsWith(src+':')) return false;
    return ns?String(k).endsWith('@'+ns):!nssOf(src).some(n=>String(k).endsWith('@'+n));
  });
  for(const p of pasted){
    if(p.src==null) continue;
    const ns=p.fdup||'',k=p.src+'|'+ns;
    if(!out.has(k)) out.set(k,used(p.src,ns)?mk():ns);
  }
  return out;
}
/* The pages, records and typed values moved from source `from` to source `to` (p.src, the PDF-font references keeping their
   base names, record sources and ids, value keys). Returns {pages, recs, vals}; the arguments stay as they were */
function pcRewrite(pages,recs,vals,from,to){
  const P=pcClone(pages||[]),R=pcClone(recs||{gone:[],ink:[]}),V={};
  for(const p of P){
    if(p.src===from) p.src=to;
    for(const o of p.objs||[]) for(const f of ['pf','pf0']) if(o[f]?.src===from) o[f].src=to;
  }
  for(const x of R.gone||[]){
    if(x.src===from) x.src=to;
    if(typeof x.id==='string'&&x.id.startsWith(from+':')) x.id=to+x.id.slice(from.length);
  }
  for(const x of R.ink||[]) if(x.src===from) x.src=to;
  for(const k of Object.keys(vals||{})) V[k.startsWith(from+':')?to+k.slice(from.length):k]=pcClone(vals[k]);
  return {pages:P,recs:R,vals:V};
}
/* Fields you made (objects of type field) whose name is in `taken` get a new name from dupName; one Map for the whole paste, so a
   name shared by several pages stays one name. The new name avoids `taken`, `avoid` (names in use elsewhere), every field name on
   the pasted pages and the names made so far. Returns {pages, map: old -> new} */
function pcRename(pages,taken,dupName,avoid){
  const P=pcClone(pages||[]),ren=new Set(taken||[]),map=new Map(),A=new Set([...ren,...(avoid||[])]);
  for(const p of P) for(const o of p.objs||[]) if(o.type==='field'&&o.name) A.add(o.name);
  for(const p of P) for(const o of p.objs||[]) if(o.type==='field'&&o.name&&ren.has(o.name)){
    if(!map.has(o.name)){const n=dupName(o.name,A);map.set(o.name,n);A.add(n);}
    o.name=map.get(o.name);
  }
  return {pages:P,map};
}
/* Links to pages: a link to a copied page follows the copy (idMap: old page id -> new one); a link to another page stays within
   one document and is dropped, and counted, into another (foreign). Returns {pages, dropped} */
function pcLinks(pages,idMap,foreign){
  const P=pcClone(pages||[]);
  let dropped=0;
  for(const p of P) p.objs=(p.objs||[]).filter(o=>{
    if(o.type!=='link'||!o.page) return true;
    if(idMap?.has(o.page)){o.page=idMap.get(o.page);return true;}
    if(foreign){dropped++;return false;}
    return true;
  });
  return {pages:P,dropped};
}
/* A typed value's key split into name and namespace: only a suffix that is one of nss (the namespaces in use) counts */
const pcNsOf=(k,src,nss)=>{const r=String(k).slice(src.length+1);for(const n of nss||[]) if(n&&r.endsWith('@'+n)) return {name:r.slice(0,-n.length-1),ns:n};return {name:r,ns:''};};
/* ===== end of page clipboard ===== */

/* The clipboard of pages: what is held. Read-only once committed (a paste starts from deep copies), and outside App, so it survives
   document switches and closes. stamp: the text written to the system clipboard; pend: a capture still running ({stamp,gen,done});
   mv: after a cut, {ids,kept,used} for the put-back (a move); loose: the newest stamp is not (yet) on the system clipboard, so while that
   copy is pending or held, any paste asks for it; last: the newest copy's stamp (not a local one), whether its capture committed or
   stopped: only its write clears loose, and once its capture stopped, loose asks for nothing (pcWants). */
const PageClip={stamp:null,pages:null,doc:null,cut:false,vals:null,recs:null,srcs:null,assets:null,loose:false,gen:0,pend:null,mv:null,last:null};
const pcRestricted=()=>{
  if(!App.protect?.lock) return false;
  toast('The file’s author limited this document. Unlock it in Password to copy its pages.',{action:{label:'Password',run:()=>Protect.dialog()}});
  return true;
};
/* The core check after every await of a paste: the same document is in front and nothing covers it */
const pcOk=doc=>App.docId===doc&&!Docs.entry(doc)?.parked&&!Home.on&&!Dialog.stack.length&&App.pages.length>0;
Object.assign(PageClip,{
  /* Copy pages (o.local: for Copy to document… and Move to document…: the capture is returned as a payload, and the clipboard stays as it was). Everything that depends on the document's state is taken now, in the event; the typed values and the removed
     annotations follow after a few awaits. Returns null when refused (nothing changes), else {stamp, done}: done resolves true
     when the capture was committed (a local one: the payload), false when it was stopped (the previous clip stays as it was) */
  copy(list,o={}){
    if(!list.length||!App.pages.length) return null;
    if(pcRestricted()) return null;
    if(o.cut&&list.length>=App.pages.length){toast('A document needs at least one page.');return null;}
    const doc=App.docId,local=!!o.local,gen=local?this.gen:++this.gen,stamp='folio:pages:'+uid('c');
    const pages=list.map(p=>pcClone(p));
    for(const p of pages) for(const x of p.objs||[]){
      if(x.pf&&!x.pf.bn){const bn=PdfFonts.of(x)?.bn;if(bn) x.pf.bn=bn;}
      if(x.pf0&&!x.pf0.bn){const bn=PdfFonts.of({pf:x.pf0})?.bn;if(bn) x.pf0.bn=bn;}
    }
    const js=JSON.stringify(pages),assets=[...App.assets.values()].filter(a=>js.includes(a.id)).map(a=>({...a,url:null}));
    const vals={},srcs={},recs={};
    for(const p of pages){
      if(p.src==null) continue;
      const pre=p.src+':',ns=p.fdup||'',nss=App.pages.filter(q=>q.src===p.src).map(q=>q.fdup);
      for(const k of Object.keys(App.fields||{})) if(k.startsWith(pre)&&pcNsOf(k,p.src,nss).ns===ns) vals[k]=pcClone(App.fields[k]);
      if(!srcs[p.src]){
        const s=App.sources.get(p.src);
        if(s) srcs[p.src]={id:s.id,name:s.name,encrypted:s.encrypted,bytes:s.bytes,password:s.password,decP:s.decP,decd:s.decd};
        recs[p.src]=pcRecs(App.clean,p.src);
      }
    }
    const snap={pages,assets,vals,srcs,recs,list:list.slice()},fo={doc,gen,stamp,cut:!!o.cut,local,shown:false},done=this.finish(snap,fo).finally(()=>{if(!local&&this.pend?.gen===gen) this.pend=null;});
    if(!local){this.pend={stamp,gen,done,fo};this.last=stamp;}
    return {stamp,done};
  },
  async finish(snap,o){
    const alive=()=>App.docId===o.doc&&(o.local||this.gen===o.gen)&&!Docs.entry(o.doc)?.parked;
    const stop=()=>{if((o.local||this.gen===o.gen)&&App.docId!==o.doc){o.shown=true;toast('Copying stopped: another document came to the front.');}return false;};
    try{
      const models=await Promise.all(snap.pages.map(p=>FieldModel.get(p)));
      if(!alive()) return stop();
      if(models.every((m,i)=>m||snap.pages[i].src==null)){
        const keep=new Set();
        snap.pages.forEach((p,i)=>{for(const f of models[i]?.fields||[]) keep.add(pcKey(p.src,f.name,p.fdup||''));});
        for(const k of Object.keys(snap.vals)) if(!keep.has(k)) delete snap.vals[k];
      }
      const cl=App.clean||{};
      if(cl.annots||cl.files){
        for(const p of snap.pages){
          const src=App.sources.get(p.src);
          if(!src) continue;
          let anns=[];
          try{anns=await (await src.pdf.getPage(p.si+1)).getAnnotations({intent:'any'});}catch(e){}
          if(!alive()) return stop();
          const R=snap.recs[p.src],have=new Set(R.gone.map(x=>x.a));
          for(const a of anns){
            if(!a.id||!a.rect||have.has(String(a.id))) continue;
            const hide=cl.annots?!['Widget','Link','Popup'].includes(a.subtype):a.subtype==='FileAttachment';
            if(!hide) continue;
            have.add(String(a.id));R.gone.push({a:String(a.id),si:p.si,rect:[...a.rect],field:false});
          }
        }
      }
      if(!alive()) return stop();
      const P={stamp:o.stamp,pages:snap.pages,doc:o.doc,cut:o.cut,vals:snap.vals,recs:snap.recs,srcs:snap.srcs,assets:snap.assets};
      if(o.local) return P;
      Object.assign(this,P,{mv:null});
      Clip.loose=false;/* the desk's paste must not take this for Folio's object copy */
      return true;
    }catch(e){console.warn('page copy',e);return false;}
  },
  /* The focused thumb's page wins in the sidebar (as its Delete key does) */
  sideTarget(){
    const p=document.activeElement?.closest?.('#thumbs .thumb')?._v?.p;
    if(p&&App.pages.includes(p)&&!PageSel.has(p.id)) PageSel.set([p.id],p.id);
    return PageSel.target();
  },
  /* Where the focus goes after a sidebar paste or cut, so the keyboard can go on */
  refocus(id){
    const b=Thumbs.views.get(id)?.btn;
    if(b) b.focus({preventScroll:true});
  },
  /* The page menu's Copy: the stamp goes to the system clipboard by hand; until that worked, any paste asks for this copy */
  menuCopy(list){
    const r=this.copy(list);
    if(r) this.writeStamp(r.stamp);
  },
  writeStamp(stamp){
    this.loose=true;
    /* only the newest copy's write clears it, whether its capture committed or stopped: an older write resolving later leaves the
       clipboard holding an older stamp, and the newest one's stamp on the clipboard asks for nothing once its capture stopped */
    try{navigator.clipboard.writeText(stamp).then(()=>{if(this.last===stamp) this.loose=false;},()=>{});}catch(e){}
  },
  /* Cut: copy completely, then take the pages out (one undo step); a later paste into the same document puts them back (a move) */
  async cutPages(list,o={}){
    const r=this.copy(list,{cut:true});
    if(!r) return false;
    this.writeStamp(r.stamp);/* the page menu's Cut: the stamp goes to the system clipboard by hand, so Ctrl+V can put the pages back */
    return !!(await r.done)&&this.removeCut(list,o.side);
  },
  removeCut(list,side){
    const doc=App.docId,fail=()=>{toast('The pages were copied, not cut.');return false;};
    if(this.doc!==doc||!pcOk(doc)) return fail();
    const live=list.filter(p=>App.pages.includes(p));
    if(live.length!==list.length||live.length>=App.pages.length||!Pages.remove(live,{msg:'cut'})) return fail();
    this.mv={ids:live.map(p=>p.id),kept:new Map([...fieldNames()].map(n=>[n,new Set(sameName(n).map(e=>e.o.id))])),used:false,doc};
    if(side) this.refocus(PageSel.list()[0]?.id);
    return true;
  },
  held(){return !!(this.stamp||this.pend);},
  /* Paste after the selection (or the current page). Returns the new pages' ids, or null. o.side: the sidebar's, which keeps the focus on a thumb */
  async paste(o={}){
    const pend=this.pend,want=o.stamp,doc=App.docId;
    if(pend){
      await pend.done.catch(()=>{});
      /* another document came to the front during the wait: the paste was asked in this one, so nothing goes anywhere else */
      if(App.docId!==doc){if(!pend.fo?.shown) toast('Pasting stopped: another document came to the front.');return null;}
    }
    /* a stamp was asked for and it isn't the held clip: its capture was stopped, and the older clip (if any) is not what was asked for */
    if(want&&this.stamp!==want){if(pend&&want===pend.stamp&&!pend.fo?.shown) toast('Copying stopped.');return null;}
    if(!this.stamp) return null;
    return this.place(this,o);
  },
  /* Put the pages of P (the held clip, or a local capture) into the document in front. Into another document their sources come
     along: a source of the destination is reused when it is the same one with the same records, else the PDF is loaded again
     (decrypted first if it was protected), so the destination never holds an encrypted source */
  async place(P,o={}){
    const doc=App.docId;
    if(!pcOk(doc)) return null;
    /* a copy committed during the awaits below changes the held clip: work from a snapshot of this one */
    const live=P===this,mv0=live?this.mv:null;
    P={...P};
    const foreign=P.doc!==doc,fresh=[],newGone=[],newInk=[],freshRecs=new Map(),M=App.sources;
    /* the destination's own map, as it was: a tab switch during the paste parks it by reference and App.sources is another one then */
    const unload=()=>{
      for(const s of fresh){s.dead=true;M.delete(s.id);try{s.pdf.destroy();}catch(e){}}
      if(fresh.length&&App.docId===doc) FormNames.rebuild();
    };
    let taken0=null;
    let src0=P.pages,vals0=P.vals;
    if(foreign){
      for(const p of P.pages) if(p.src!=null&&!P.srcs[p.src]){toast('Those pages’ document is no longer open.');return null;}
      Busy.start('Pasting pages');
      try{
        for(const sid of [...new Set(P.pages.filter(p=>p.src!=null).map(p=>p.src))]){
          const stub=P.srcs[sid],key=P.doc+':'+sid,rec=P.recs[sid]||{gone:[],ink:[]};
          let dst=[...M.values()].find(s=>!s.dead&&(s.id===stub.id||s.bytes===stub.bytes||s.clipFrom===key)&&pcSameRecs(freshRecs.get(s.id)||pcRecs(App.clean,s.id),rec));
          if(!dst){
            let bytes=stub.bytes;
            if(stub.encrypted){
              const D=await Decrypt.of(stub);
              if(!pcOk(doc)){unload();return null;}
              if(!D?.plain){toast(`${stub.name} couldn’t be read.`,{kind:'err'});unload();return null;}
              bytes=D.plain;
            }
            dst=await loadSource(bytes,stub.name);
            if(!pcOk(doc)){try{dst.pdf.destroy();}catch(e){}unload();return null;}
            dst.clipFrom=key;M.set(dst.id,dst);fresh.push(dst);freshRecs.set(dst.id,rec);
            for(const x of rec.gone) newGone.push({id:dst.id+':'+x.a,src:dst.id,si:x.si,rect:x.rect?[...x.rect]:null,...(x.field?{field:true}:{})});
            for(const x of rec.ink) newInk.push({src:dst.id,si:x.si,k:x.k,n:x.n,p0:x.p0,b:x.b});
          }
          const r=pcRewrite(src0,null,vals0,stub.id,dst.id);
          src0=r.pages;vals0=r.vals;
        }
      }catch(e){
        unload();
        if(!isCancel(e)) toast(errMsg(e,'The pages'),{kind:'err'});
        return null;
      }finally{Busy.end();}
      /* the names in use are taken before the fresh sources join: their own fields are the pasted ones, not a clash */
      await FormNames.q;
      if(!pcOk(doc)){unload();return null;}
      taken0=fieldNames();
      for(const s of fresh) FormNames.add(s);
    }else for(const p of P.pages) if(p.src!=null&&!App.sources.has(p.src)){toast('Those pages’ document is no longer open.');return null;}
    await FormNames.q;
    if(!pcOk(doc)){unload();return null;}
    /* the first paste after a cut, while the cut pages are still out, puts the pages themselves back */
    const mv=live&&!foreign?mv0:null,move=!!(P.cut&&mv&&!mv.used&&mv.doc===doc&&!P.pages.some(p=>App.pages.some(q=>q.id===p.id)));
    if(mv) mv.used=true;
    let pages,idMap=new Map(),vals={},dropped=0;
    if(move){
      pages=pcClone(P.pages);
      const now=fieldNames(),other=new Set(),taken=new Set();
      for(const n of now){
        /* a name is kept while a field that held it at the cut still holds it, or while no field object holds it at all (a PDF
           field alone, as before the cut); a name now held only by other fields is theirs (freed and re-used) */
        const S=sameName(n),ids=mv.kept.get(n);
        if(!ids||(S.length&&!S.some(e=>ids.has(e.o.id)))){taken.add(n);continue;}
        const mine=pages.flatMap(p=>p.objs).find(x=>x.type==='field'&&x.name===n),theirs=S[0]?.o;
        if(mine&&theirs&&mine.kind!==theirs.kind) other.add(n);
      }
      for(const n of other) taken.add(n);
      /* a name a kept page still uses rejoins it: its value is the field's current one (decided by the name as the cut page has it) */
      for(const x of pages.flatMap(p=>p.objs)) if(x.type==='field'&&!taken.has(x.name)){
        const theirs=sameName(x.name).find(e=>e.o.kind===x.kind);
        if(theirs&&now.has(x.name)) x.value=theirs.o.value;
      }
      pages=pcRename(pages,taken,dupName,now).pages;
    }else{
      const orig=pcClone(src0),copies=orig.map(p=>clonePage(p));
      orig.forEach((p,i)=>idMap.set(p.id,copies[i].id));
      const ns=pcNs(orig,{pages:App.pages,keys:Object.keys(App.fields||{})},()=>uid('d'));
      orig.forEach((p,i)=>{
        if(p.src==null) return;
        const nn=ns.get(p.src+'|'+(p.fdup||''))||'',c=copies[i];
        if(nn) c.fdup=nn;else delete c.fdup;
      });
      const nss0=src=>orig.filter(p=>p.src===src).map(p=>p.fdup);
      for(const k of Object.keys(vals0)){
        const src=k.slice(0,k.indexOf(':')),{name,ns:on}=pcNsOf(k,src,nss0(src)),nn=ns.get(src+'|'+on);
        if(nn===undefined) continue;
        vals[pcKey(src,name,nn)]=pcClone(vals0[k]);
      }
      pages=pcRename(copies,taken0||fieldNames(),dupName,taken0?fieldNames():undefined).pages;
      const L=pcLinks(pages,idMap,foreign);
      pages=L.pages;dropped=L.dropped;
    }
    for(const a of P.assets||[]) if(a.blob&&!App.assets.has(a.id)) App.assets.set(a.id,{...a,url:URL.createObjectURL(a.blob)});
    /* one synchronous block: one undo step covers the pages, their values and what was taken out of them */
    const at=Pages.after();
    Pages.begin(Pages.label(pages.length,'Paste'));
    if(Object.keys(vals).length) App.fields={...App.fields,...vals};
    if(newGone.length) App.clean.gone=[...(App.clean.gone||[]),...newGone];
    if(newInk.length) App.clean.ink=[...(App.clean.ink||[]),...newInk];
    App.pages.splice(at,0,...pages);
    const ids=pages.map(p=>p.id);
    PageSel.set(ids,ids[0]);
    Pages.done(ids[0]);
    if(fresh.length){FileCm.reset();CmList.shown();}
    if(dropped) toast(dropped===1?'A link to a page of the other document was left out.':`${dropped} links to pages of the other document were left out.`);
    if(o.side) this.refocus(ids[0]);
    for(const p of pages) Lib.refontPage(p).then(b=>{if(b&&App.pages.includes(p)) Viewer.refresh(p);}).catch(()=>{});
    return ids;
  },
  /* Copy to document… and Move to document…: as Home.download does it: this document's pages are captured completely, the other
     document comes to the front, the pages go in, and this one comes back. The clipboard stays as it was */
  async sendTo(destId,move,list){
    if(Docs.sw){toast('Wait for the current switch to finish.');return;}
    if(Docs.busy()) return;
    const from=App.docId,e=Docs.entry(destId);
    if(!e||destId===from||!list.length) return;
    const r=this.copy(list,{cut:!!move,local:true});
    if(!r) return;
    const P=await r.done;
    if(!P||!pcOk(from)) return;
    const name=Docs.info(e).name,L=list.map(p=>p.id),show={label:'Show',run:()=>Docs.activate(destId)};
    await Docs.activate(destId);
    const inFront=id=>App.docId===id&&!!Docs.entry(id)&&!Docs.entry(id).parked;
    if(!inFront(destId)){
      toast(`${name} couldn’t be opened.`,{kind:'err'});
      if(!inFront(from)&&Docs.has(from)) await Docs.activate(from);
      return;
    }
    const ids=await this.place(P,{});
    await Docs.activate(from);
    if(!inFront(from)){toast(ids?`The pages are in ${name}.`:`${name} is in front.`);return;}
    if(!ids){return;}
    const n=ids.length,w=n===1?'1 page':n+' pages';
    if(move){
      const live=L.map(id=>App.pages.find(p=>p.id===id));
      if(live.every(Boolean)&&live.length<App.pages.length&&Pages.remove(live,{quiet:true})){toast(`Moved ${w} to ${name}.`,{action:show});return;}
      toast(`Copied ${w} to ${name}, but couldn’t take them out of this document.`,{action:show});
      return;
    }
    toast(`Copied ${w} to ${name}.`,{action:show});
  },
  /* the second menu: the open documents but this one */
  sendMenu(move,T){
    const at=Menu.last,pt=at instanceof Element&&at.isConnected?(()=>{const r=at.getBoundingClientRect();return {x:r.left,y:r.bottom};})():at&&!(at instanceof Element)?at:{x:innerWidth/2,y:innerHeight/3};
    const L=Docs.list.filter(e=>e.id!==App.docId).map(e=>{const i=Docs.info(e);return {label:i.name+' ('+plural(i.pages,'page')+(i.cold?', not loaded':'')+')',run:()=>this.sendTo(e.id,move,T)};});
    Menu.open(pt,L.length?L:[{label:'No other document is open',disabled:true}]);
  }
});
/* Native copy, cut and paste events, never Keys.bind (a bound key that doesn't return false is cancelled, and with it the event).
   They act in Organize and on a focused thumb of the sidebar; objects.js's own listeners return early there */
function pcWhere(e){
  if(e.defaultPrevented||isTyping(e.target)||Dialog.stack.length||Home.on||!App.pages.length) return null;
  if(Org.on) return 'org';
  if(!document.activeElement?.closest?.('#thumbs .thumb')) return null;
  const s=getSelection();
  return s&&!s.isCollapsed?null:'side';
}
const pcPick=w=>w==='side'?PageClip.sideTarget():PageSel.target();
document.addEventListener('copy',e=>{
  const w=pcWhere(e);
  if(!w) return;
  const r=PageClip.copy(pcPick(w));
  if(r){e.clipboardData?.setData('text/plain',r.stamp);PageClip.loose=false;e.preventDefault();}
});
document.addEventListener('cut',e=>{
  const w=pcWhere(e);
  if(!w) return;
  const L=pcPick(w),r=PageClip.copy(L,{cut:true});
  if(!r) return;
  e.clipboardData?.setData('text/plain',r.stamp);PageClip.loose=false;e.preventDefault();
  r.done.then(ok=>{if(ok) return PageClip.removeCut(L,w==='side');}).catch(()=>{});
});
/* a paste event holds our stamp (or the stamp could not be written) */
function pcWants(e){
  const t=(e.clipboardData?.getData('text/plain')||'').trim();
  if(!PageClip.held()) return null;
  /* the newest copy's stamp is not on the clipboard (not yet written, or refused): while that copy is pending or held, any paste asks
     for it; once its capture stopped, the older clip is pasted only for its own stamp */
  if(PageClip.loose&&(PageClip.pend||PageClip.last===PageClip.stamp)) return PageClip.pend?{stamp:PageClip.pend.stamp}:{};
  if(t&&(t===PageClip.stamp||t===PageClip.pend?.stamp)) return {stamp:t};
  return null;
}
Hooks.orgPaste=e=>{
  const w=pcWants(e);
  if(!w) return false;
  e.preventDefault();PageClip.paste(w);return true;
};
Hooks.sidePaste=e=>{
  const w=pcWants(e);
  if(!w) return false;
  e.preventDefault();PageClip.sideTarget();PageClip.paste({...w,side:true});return true;
};
{
  const cs0=copySel;
  copySel=function(){const ok=cs0.apply(this,arguments);if(ok) PageClip.loose=false;return ok;};/* an object copy disarms the page paste */
  const open0=Menu.open;
  Menu.open=function(at){Menu.last=at;return open0.apply(this,arguments);};/* where the page menu was opened, for the second menu */
  const menu0=Pages.menu;
  Pages.menu=function(){
    const L=menu0.call(this),T=PageSel.target(),n=T.length,s=n>1?` ${n} pages`:' page',i=L.findIndex(x=>x&&x.label&&x.label.startsWith('Duplicate'));
    L.splice(i+1,0,
      {label:'Copy'+s,kbd:MOD+'C',run:()=>PageClip.menuCopy(T)},
      {label:'Cut'+s,kbd:MOD+'X',disabled:n>=App.pages.length,run:()=>PageClip.cutPages(T,{side:!Org.on})},
      {label:'Paste',kbd:MOD+'V',disabled:!PageClip.held(),run:()=>PageClip.paste({stamp:PageClip.pend?.stamp||PageClip.stamp,side:!Org.on})},
      {label:'Copy to document…',disabled:Docs.list.length<2,run:()=>PageClip.sendMenu(false,T)},
      {label:'Move to document…',disabled:Docs.list.length<2||n>=App.pages.length,run:()=>PageClip.sendMenu(true,T)});
    return L;
  };
}
Boot.push(()=>{
  /* a press on a thumb clears text selected earlier on the page, so Ctrl+C copies the page, not that text */
  $('#thumbs').addEventListener('pointerdown',()=>{getSelection()?.removeAllRanges();},true);
});
