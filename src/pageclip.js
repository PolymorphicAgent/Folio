/* Page clipboard (v1.5.1): copying, cutting and pasting pages within a document and between open ones. This file so far holds the pure helpers; the clipboard itself (PageClip) follows. */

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
   still share them. pasted: pages, already on destination source ids; dest: {pages, keys: App.fields' keys}. Map 'src|ns' -> ns */
function pcNs(pasted,dest,mk){
  const out=new Map(),pages=dest?.pages||[],keys=dest?.keys||[];
  const used=(src,ns)=>pages.some(q=>q.src===src&&(q.fdup||'')===ns)||keys.some(k=>{
    if(!String(k).startsWith(src+':')) return false;
    return ns?String(k).endsWith('@'+ns):!/@[A-Za-z]_\d+$/.test(k);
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
   name shared by several pages stays one name. Returns {pages, map: old -> new} */
function pcRename(pages,taken,dupName){
  const P=pcClone(pages||[]),t=new Set(taken||[]),map=new Map();
  for(const p of P) for(const o of p.objs||[]) if(o.type==='field'&&o.name&&t.has(o.name)){
    if(!map.has(o.name)){const n=dupName(o.name,t);map.set(o.name,n);t.add(n);}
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
/* ===== end of page clipboard ===== */

/* The clipboard of pages: what is held (read-only once committed), outside App so it survives document switches. Step 2 fills it in. */
const PageClip={stamp:null,pages:null,doc:null,cut:false,loose:false,gen:0,ready:null};
