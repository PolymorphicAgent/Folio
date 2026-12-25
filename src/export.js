
/* ===== Stage 4 part 6: more export =====
   Page images (PNG or JPEG at a chosen resolution: one file, or a zip), the document's text (.txt) and every image in
   it (a zip). All three read the PDF as Save PDF would write it, so edits, redactions and added objects are included. */
Object.assign(ICONS,{
  pageImg:'<rect x="4" y="3" width="16" height="18" rx="2"/><circle cx="9.5" cy="9" r="1.6"/><path d="M4 17l4.5-4.5 3.5 3.5 2.5-2.5L20 19"/>',
  textFile:'<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M9 12h6M9 15.5h6M9 19h4"/>',
  images:'<rect x="3" y="6" width="14" height="12" rx="1.5"/><path d="M7 3h13a1 1 0 0 1 1 1v11"/><circle cx="8" cy="10" r="1.4"/><path d="M3 16l4-4 3 3 2-2 5 5"/>'
});
const hasAlphaC=c=>{const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;for(let i=3;i<d.length;i+=4) if(d[i]<250) return true;return false;};
const canvasBytes=async(c,png,q=0.92)=>{const b=await new Promise(r=>c.toBlob(r,png?'image/png':'image/jpeg',q));return b?new Uint8Array(await b.arrayBuffer()):null;};
/* ===== Page images (pure, unit-tested) ===== */
/* The scale a page is drawn at: the dpi chosen, within a budget of pixels (36 million; 16 million on phones) */
const pageScale=(dpi,w,h,max=36e6)=>Math.min(dpi/72,Math.sqrt(max/(w*h)));
/* ===== end of page images ===== */
/* A page drawn on a white canvas (display intent, annotations as shown). rotation: undefined keeps the page's own turn
   (page images, printing), 0 draws it unturned (flattening). Returns {c,vp}; the caller frees c (c.width=c.height=0) */
async function pageCanvas(page,scale,rotation){
  const vp=page.getViewport(rotation==null?{scale}:{scale,rotation}),c=document.createElement('canvas');
  c.width=Math.max(1,Math.floor(vp.width));c.height=Math.max(1,Math.floor(vp.height));
  const x=c.getContext('2d');
  if(!x){c.width=c.height=0;throw new Error('This page is too large to draw.');}
  x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);
  try{await page.render({canvasContext:x,viewport:vp,annotationMode:1}).promise;}
  catch(e){c.width=c.height=0;throw e;}
  return {c,vp};
}
const Exp={
  /* The PDF as it would be saved, opened with PDF.js */
  /* out: an object that gets .notes, the save's notes (Out.build's), for callers that report them */
  async doc(pages,label,out){
    if(!(await Out.redactFirst(pages))) return null;
    const r=await Out.build(pages,label);
    if(!r) return null;
    if(out) out.notes=r.notes;
    try{return await pdfjsLib.getDocument({data:r.bytes.slice(),worker:pdfWorker(),isEvalSupported:false}).promise;}
    catch(e){console.error(e);toast('The pages couldn’t be read back for export.',{kind:'err'});return null;}
  },
  async pageImages(){
    if(!App.pages.length||Out.busy) return;
    if(Out.entering){toast('Wait for the current task to finish.');return;}
    const T=PageSel.acting(),some=T.length&&T.length<App.pages.length,st={which:some&&PageSel.ids.size>1?'these':'all',fmt:Prefs.get('expFmt','png'),dpi:String(Prefs.get('expDpi',150))};
    const body=h('div',null,
      h('div','fld',h('span',null,'Pages'),seg([['all','All pages'],...(some?[['these',T.length===1?'This page':`${T.length} selected`]]:[])],st.which,v=>{st.which=v;})),
      h('div','fld',h('span',null,'Format'),seg([['png','PNG'],['jpeg','JPEG']],st.fmt,v=>{st.fmt=v;})),
      h('div','fld',h('span',null,'Resolution'),seg([['72','72 dpi'],['150','150 dpi'],['300','300 dpi']],st.dpi,v=>{st.dpi=v;})),
      h('p',{class:'op-note',style:{margin:'10px 0 0'}},'PNG keeps text sharp; JPEG makes smaller files of photos.'));
    if(!(await Dialog.open({title:'Save pages as images',body,actions:[{label:'Cancel',value:false},{label:'Save',kind:'primary',value:true}]}))) return;
    Prefs.set('expFmt',st.fmt);Prefs.set('expDpi',+st.dpi);
    const pages=st.which==='these'?T:App.pages,nums=pages.map(p=>App.pages.indexOf(p)+1),png=st.fmt==='png',ext=png?'png':'jpg';
    const nt={},pdf=await this.doc(pages,'Saving images',nt);
    if(!pdf) return;
    Out.busy=true;Busy.start('Saving images…');
    try{
      const files=[],base=baseName(App.docName);
      try{
        for(let i=1;i<=pdf.numPages;i++){
          status(`Page ${i} of ${pdf.numPages}`);
          const page=await pdf.getPage(i),v1=page.getViewport({scale:1}),{c}=await pageCanvas(page,pageScale(+st.dpi,v1.width,v1.height,MOBILE?16e6:36e6));
          files.push({name:`${base} page ${nums[i-1]}.${ext}`,data:await canvasBytes(c,png)});
          c.width=c.height=0;page.cleanup();await sleep(0);
        }
      }finally{try{await pdf.destroy();}catch(e){}}
      const ok=files.length===1?await Save.file(new Blob([files[0].data],{type:png?'image/png':'image/jpeg'}),files[0].name)
        :await Save.file(new Blob([zipStore(files)],{type:'application/zip'}),`${base} pages.zip`);
      if(ok) Out.report({chars:nt.notes?.chars||0,math:nt.notes?.math||0},files.length===1?'Page saved as an image':`${plural(files.length,'page')} saved as images`);
    }catch(e){console.error(e);toast(/too large/.test(e?.message||'')?'This page is too large to save as an image at this quality.':`The images couldn’t be made. ${e?.message||''}`.trim(),{kind:'err'});}
    finally{Out.busy=false;Busy.end();}
  },
  async text(){
    if(!App.pages.length||Out.busy) return;
    if(Out.entering){toast('Wait for the current task to finish.');return;}
    const nt={},pdf=await this.doc(App.pages,'Saving text',nt);
    if(!pdf) return;
    Out.busy=true;Busy.start('Saving text…');
    try{
      const parts=[];
      for(let i=1;i<=pdf.numPages;i++){
        const tc=await (await pdf.getPage(i)).getTextContent();
        let s='';
        for(const it of tc.items){if(it.str===undefined) continue;s+=it.str;if(it.hasEOL) s+='\n';}
        parts.push(s.replace(/[ \t]+\n/g,'\n').replace(/\n{3,}/g,'\n\n').trim());
      }
      await pdf.destroy();
      const txt=parts.join('\n\n');
      /* a page saved as a picture (edited PDF images, ink, a redaction, a protected source) has lost its original text in the file; Folio's own text and recognized words on it are still written */
      const pic=(nt.notes?.pictured||0)+(nt.notes?.locked||0),picNote=`The original text of ${plural(pic,'page')} saved as ${pic===1?'a picture':'pictures'} isn’t in the file.`;
      if(!txt.trim()){
        if(pic) toast(picNote);
        else toast('No text found: recognize text in the OCR group first.',{action:{label:'Open OCR',run:()=>setGroup('ocr')}});
        return;
      }
      if(await Save.file(new Blob([txt],{type:'text/plain;charset=utf-8'}),baseName(App.docName)+'.txt')){
        if(!pic) Out.report({chars:nt.notes?.chars||0,under:nt.notes?.under||0,math:nt.notes?.math||0},'Text saved');
        else{const bits=noteBits({chars:nt.notes?.chars||0,under:nt.notes?.under||0,math:nt.notes?.math||0});toast(`Text saved. ${picNote}${bits.length?` Note: ${bits.join('; ')}.`:''}`,{ms:9000});}
      }
    }catch(e){console.error(e);toast(`The text couldn’t be saved. ${e?.message||''}`.trim(),{kind:'err'});}
    finally{Out.busy=false;Busy.end();}
  },
  async images(){
    if(!App.pages.length||Out.busy) return;
    if(Out.entering){toast('Wait for the current task to finish.');return;}
    const pdf=await this.doc(App.pages,'Collecting images');
    if(!pdf) return;
    Out.busy=true;Busy.start('Collecting images…');
    try{
      const files=[],seen=new Set(),base=baseName(App.docName);
      for(let i=1;i<=pdf.numPages;i++){
        status(`Page ${i} of ${pdf.numPages}`);
        const page=await pdf.getPage(i),ol=await page.getOperatorList({annotationMode:pdfjsLib.AnnotationMode.DISABLE});
        let k=0;
        for(const g of imagePlacements(ol.fnArray,ol.argsArray,pdfjsLib.OPS)){
          if(g.id){if(seen.has(g.id)) continue;seen.add(g.id);}
          const c=await imgCanvas(page,g);
          if(!c) continue;
          const png=hasAlphaC(c)||flatColors(c);
          files.push({name:`${base} page ${i} image ${++k}.${png?'png':'jpg'}`,data:await canvasBytes(c,png,0.95)});
          c.width=c.height=0;
        }
        await sleep(0);
      }
      await pdf.destroy();
      if(!files.length){toast('There are no images in this document.');return;}
      if(await Save.file(new Blob([zipStore(files)],{type:'application/zip'}),`${base} images.zip`)) toast(`${plural(files.length,'image')} saved`);
    }catch(e){console.error(e);toast(`The images couldn’t be saved. ${e?.message||''}`.trim(),{kind:'err'});}
    finally{Out.busy=false;Busy.end();}
  }
};
[
  {id:'pageimgs',label:'Page images',icon:'pageImg',on:()=>App.pages.length>0,run:()=>Exp.pageImages()},
  {id:'exptext',label:'Text',icon:'textFile',on:()=>App.pages.length>0,run:()=>Exp.text()},
  {id:'allimgs',label:'Images',icon:'images',on:()=>App.pages.length>0,run:()=>Exp.images()}
].forEach(a=>Actions.add(a));
Object.assign(group('export'),{items:['save','|','extract','split','|','pageimgs','exptext','allimgs'],note:''});
