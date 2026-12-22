/* ===== Flatten pages to images (v1.8.1): every page of a download becomes one picture =====
   This file: the pure block (the choice, the options it joins, the page's drawing ops, the picture's samples, what a
   flattened file keeps), the writer's stage (Flatten: the snapshot, the pictures, the apply, Keep searchable text, the
   card with Stop), the dialog row and the save message.
   The decisions behind every rule are in the v1.8.1 progress note (D1 to D16) and docs/notes/pdf-output.md. */

/* ===== Flatten pages to images (pure, unit-tested) ===== */
const FL_DPIS=[72,150,300];
/* The choice {dpi,fmt,keep}, validated: anything unknown becomes 150 dpi, PNG, no recognized text */
function flChoice(f){
  f=f&&typeof f==='object'?f:{};
  return {dpi:FL_DPIS.includes(f.dpi)?f.dpi:150,fmt:f.fmt==='jpeg'?'jpeg':'png',keep:f.keep===true};
}
/* A download's options with the flatten choice added. Off (or none) returns the options as they are, null included;
   on with no options is Original plus flatten, so the writer's stages still run */
function dlWithFlat(o,f){
  if(!f||!f.on) return o;
  return {...(o||{preset:'original'}),flat:flChoice(f)};
}
/* The content of a flattened page: the picture across the page's visible box v=[x0,y0,x1,y1] (name with its slash) */
function flOps(v,name){
  return `q ${nf(v[2]-v[0])} 0 0 ${nf(v[3]-v[1])} ${nf(v[0])} ${nf(v[1])} cm ${name} Do Q\n`;
}
/* Samples of a canvas's RGBA bytes: one component when every pixel is gray, else three; alpha is dropped (the page is
   drawn on white). Returns {s,comps} */
function flSamples(rgba){
  const n=rgba.length>>2;
  let gray=true;
  for(let i=0,j=0;i<n;i++,j+=4) if(rgba[j]!==rgba[j+1]||rgba[j]!==rgba[j+2]){gray=false;break;}
  if(gray){const s=new Uint8Array(n);for(let i=0;i<n;i++) s[i]=rgba[i*4];return {s,comps:1};}
  const s=new Uint8Array(n*3);
  for(let i=0,j=0,k=0;i<n;i++,j+=4,k+=3){s[k]=rgba[j];s[k+1]=rgba[j+1];s[k+2]=rgba[j+2];}
  return {s,comps:3};
}
/* The save message's flatten part */
function flSaid(n,keep){
  return n===1?`1 page flattened to an image${keep?', with its recognized text':''}`:`${n} pages flattened to images${keep?', with their recognized text':''}`;
}
/* What a flattened file keeps (the names without their slash): a page's keys (Contents and Resources are made anew),
   the catalog's, and the Info dictionary's */
const FL_PAGE_KEEP=['Type','Parent','MediaBox','CropBox','Rotate','UserUnit'];
const FL_CAT_KEEP=['Type','Pages','Version'];
const FL_INFO_KEEP=['Producer','CreationDate','ModDate'];
/* ===== end of flatten ===== */

/* The stage. It runs before Shrink, only for a build whose options carry `flat`. The file as built so far is saved once
   and read back by PDF.js (what Save pages as images does), each page is drawn unturned as one picture, and only then
   are the pages, the catalog and the Info dictionary rewritten: a failure leaves nothing half flattened (the build fails). */
const Flatten={
  stop:false,card:null,fail:0,last:null,
  note(t){status(t);const s=this.card?.firstChild;if(s) s.textContent=t;},
  /* the page drawn unturned at scale S; the stage draws through this (tests wrap it to hold the loop) */
  async canvas(page,S){return (await pageCanvas(page,S,0)).c;},
  /* the card with Stop; Escape stops too (a window capture listener runs before Dialog's, which ignores Escape while Check size runs) */
  cardOn(){
    this.stop=false;this.was=document.activeElement;
    const stop=()=>{this.stop=true;this.note('Stopping after this page…');};
    this.card=h('div',{class:'fl-run',role:'status'},h('span',null,''),h('button',{type:'button',class:'btn',onclick:stop},'Stop'));
    this.escDown=false;
    this.key=e=>{
      if(e.key!=='Escape') return;
      /* an open menu or a dialog that isn't busy takes its own Escape (a busy one is the build's own dialog) */
      if(Menu.cur||Dialog.stack.some(d=>!d.busy)) return;
      e.preventDefault();e.stopPropagation();this.escDown=true;if(!e.repeat) stop();
    };
    this.keyUp=e=>{if(e.key==='Escape') this.escDown=false;};
    window.addEventListener('keydown',this.key,true);
    window.addEventListener('keyup',this.keyUp,true);
    document.body.append(this.card);
  },
  cardOff(){
    window.removeEventListener('keydown',this.key,true);
    window.removeEventListener('keyup',this.keyUp,true);
    /* Escape still held after a stop: its auto-repeats must not reach Dialog (which would close the dialog and lose the choices) */
    if(this.escDown){
      const eat=e=>{if(e.key==='Escape'&&e.repeat){e.preventDefault();e.stopPropagation();}};
      const up=e=>{if(e.key!=='Escape') return;window.removeEventListener('keydown',eat,true);window.removeEventListener('keyup',up,true);};
      window.addEventListener('keydown',eat,true);window.addEventListener('keyup',up,true);
    }
    this.escDown=false;
    const had=this.card?.contains(document.activeElement),was=this.was;
    this.card?.remove();this.card=null;this.key=null;this.was=null;status('');
    /* the focus goes back only where it is reachable: inside the top dialog, or on the page when no dialog is open (Stop clicked above a dialog opened during the build leaves it on body) */
    const bk=was?.closest?.('.dlg-back'),all=document.querySelectorAll('.dlg-back');
    if(had&&was&&was.isConnected&&(bk?all[all.length-1]===bk:!all.length)) was.focus?.();
  },
  /* One picture of the canvas, registered in the document: Flate (gray when every pixel is gray, PNG-predicted) or JPEG */
  async image(ctx,c,fmt){
    if(fmt==='jpeg'){
      const b=await new Promise(r=>c.toBlob(r,'image/jpeg',0.92));
      if(!b) throw new Error('no picture');
      return ctx.register(ctx.stream(new Uint8Array(await b.arrayBuffer()),{Type:'XObject',Subtype:'Image',Width:c.width,Height:c.height,ColorSpace:'DeviceRGB',BitsPerComponent:8,Filter:'DCTDecode'}));
    }
    const {s,comps}=flSamples(c.getContext('2d').getImageData(0,0,c.width,c.height).data),pr=pngPredict(s,c.width,comps),data=pr||s;
    const z=typeof CompressionStream==='function'?new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer()):ctx.flateStream(data).contents;
    const d={Type:'XObject',Subtype:'Image',Width:c.width,Height:c.height,ColorSpace:comps===1?'DeviceGray':'DeviceRGB',BitsPerComponent:8,Filter:'FlateDecode'};
    if(pr) d.DecodeParms={Predictor:15,Colors:comps,BitsPerComponent:8,Columns:c.width};
    return ctx.register(ctx.stream(z,d));
  },
  async run(w,doc,dl){
    const f=dl?.flat;
    if(!f) return;
    const ctx=doc.context,pgs=w.outPages,ps=w.outFolio,n=pgs.length,pics=[],stopped=()=>{
      if(!this.stop) return;
      toast('Flattening stopped.');
      throw Object.assign(new Error('Flattening stopped.'),{quiet:true});
    };
    if(!ps||ps.length!==n) throw new Error('The pages couldn’t be matched to flatten them.');
    let task=null;
    this.cardOn();
    try{
      this.note('Preparing to flatten…');
      sweepDoc(doc);
      const bytes=await doc.save({useObjectStreams:false,updateFieldAppearances:false});
      this.last=null;
      let pdf;
      try{task=pdfjsLib.getDocument({data:bytes,worker:pdfWorker(),isEvalSupported:false});pdf=await task.promise;}
      catch(e){console.error(e);throw new Error('The pages couldn’t be read back to flatten them.');}
      this.last=pdf;
      for(let i=0;i<n;i++){
        stopped();
        this.note(`Flattening page ${i+1} of ${n}…`);
        const page=await pdf.getPage(i+1);
        if(page.ref?.num!==pgs[i].ref.objectNumber) throw new Error('The pages couldn’t be matched to flatten them.');
        const v=page.view,v1=page.getViewport({scale:1,rotation:0}),S=pageScale(f.dpi,v1.width,v1.height,MOBILE?16e6:36e6);
        let c=null,ref;
        try{
          c=await this.canvas(page,S);
          ref=await this.image(ctx,c,f.fmt);
        }catch(e){console.error(e);throw new Error(`Page ${i+1} couldn’t be drawn as a picture.`);}
        finally{if(c) c.width=c.height=0;page.cleanup();}
        pics.push({ref,v});
        if(this.fail===i+1) throw new Error('Flatten.fail');
        await sleep(0);
      }
      stopped();
    }finally{
      this.cardOff();
      try{await task?.destroy();}catch(e){}
    }
    /* every page is drawn: apply */
    const {PDFHexString}=PDFLib,cut=(d,keep)=>{if(d) for(const [k] of d.entries()) if(!keep.includes(k.decodeText())) d.delete(k);};
    let kept=0;
    for(let i=0;i<n;i++){
      const pg=pgs[i];
      cut(pg.node,FL_PAGE_KEEP);
      pg.node.set(pNm('Contents'),ctx.obj([]));pg.node.set(pNm('Resources'),ctx.obj({Font:{},XObject:{},ExtGState:{}}));
      const g=new PageOps(w,pg);
      g.s=flOps(pics[i].v,g.xo(pics[i].ref));g.done();
      if(f.keep){
        const c0=pg.node.get(pNm('Contents')).size();
        w.ocrDraw(pg,ps[i]);
        if(pg.node.get(pNm('Contents')).size()>c0) kept++;
      }
    }
    if(f.keep&&w._ocr) ctx.assign(w._ocr.tu,ctx.flateStream(ocrCMap(w._ocr.codes)));
    cut(doc.catalog,FL_CAT_KEEP);
    cut(ctx.lookup(ctx.trailerInfo.Info),FL_INFO_KEEP);
    const hx=[...crypto.getRandomValues(new Uint8Array(16))].map(b=>b.toString(16).padStart(2,'0')).join('');
    ctx.trailerInfo.ID=ctx.obj([PDFHexString.of(hx),PDFHexString.of(hx)]);
    w.optSkip||=new Set();
    for(const p of pics){w.optSkip.add(p.ref);w.optSkip.add(p.ref.tag);}
    w.notes.flat={n,keep:kept>0};
    w.notes.under=w.notes.pictured=w.notes.picRed=w.notes.picInk=w.notes.locked=0;
  }
};
PdfWriter.after.unshift(function(doc,dl){return Flatten.run(this,doc,dl);});
/* Escape at the home page: look.js's handler is a window capture listener added before the card's, so it runs first. A Download
   from the home page's document menu builds inside the busy Download options dialog, where that listener returns at once; this wrap
   now covers only a build started without the dialog (none in the app; the tests' fltStart): Home.esc answers true while the card
   shows and the home page stays, and the card's own listener then stops the flatten */
{const esc0=Home.esc;Home.esc=function(e){return Flatten.card?true:esc0.apply(this,arguments);};}
/* the save message names what flattening did */
{
  const rep0=Out.report;
  Out.report=function(n,what){
    if(n?.flat?.n) what=`${what}. ${flSaid(n.flat.n,n.flat.keep)}`;
    return rep0.call(this,n,what);
  };
}
/* The dialog's row (D3): Flatten pages to images, with its resolution, format and note. The choice is the dialog's own and
   never remembered; resolution and format start from Save pages as images' last choice, which is only read */
Dl.rows.push(function flatRow(st,changed,{pages}){
  const dp=+Prefs.get('expDpi',150),f=st.flat={on:false,dpi:FL_DPIS.includes(dp)?dp:150,fmt:Prefs.get('expFmt','png')==='jpeg'?'jpeg':'png',keep:false};
  const on=h('input',{type:'checkbox'});
  const dpi=h('select',{class:'field','aria-label':'Resolution of the flattened pages'},...FL_DPIS.map(d=>h('option',{value:String(d),selected:d===f.dpi},d+' dpi')));
  const fmt=h('select',{class:'field','aria-label':'Format of the flattened pages'},h('option',{value:'png',selected:f.fmt==='png'},'PNG'),h('option',{value:'jpeg',selected:f.fmt==='jpeg'},'JPEG'));
  const keep=h('input',{type:'checkbox'});
  const words=pages.some(p=>TextModel.has(p));
  on.addEventListener('change',()=>{f.on=on.checked;changed();});
  dpi.addEventListener('change',()=>{f.dpi=+dpi.value;changed();});
  fmt.addEventListener('change',()=>{f.fmt=fmt.value;changed();});
  keep.addEventListener('change',()=>{f.keep=keep.checked;changed();});
  const box=h('div','dlo-flat',
    h('div','dlo-flatsel',h('div','fld',h('span',null,'Resolution'),dpi),h('div','fld',h('span',null,'Format'),fmt)),
    h('p','op-note','Each page becomes one picture, and nothing else stays: no text to select or search, no links, form fields, comments or bookmarks, and no title or author. PNG keeps text sharp; JPEG makes smaller files of photos.'),
    ...(words?[h('label','chk',keep,h('span',null,'Keep searchable text (the recognized words stay, invisible)'))]:[]));
  const el=h('div','dlo-flatrow',h('label','chk',on,h('span',null,'Flatten pages to images')),box);
  return {el,show:s=>{box.hidden=!s.flat.on;},opts:o=>dlWithFlat(o,f)};
});
