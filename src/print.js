
/* ===== Printing (user request, before stage 8) =====
   Print (the top bar, Export, Ctrl+P) prints the document as Download saves it: the PDF is built and read back with
   PDF.js (Exp.doc), each page drawn as an image into a layer only printing shows, each at its own size (named @page
   rules), then the browser's print dialog. Limits set by a file's author apply: no printing, or low quality only. The
   browser's own print command prints a note pointing here, rather than Folio's screen. */
Object.assign(ICONS,{print:'<path d="M7 9V4h10v5"/><rect x="4" y="9" width="16" height="8" rx="1.5"/><path d="M7.5 13.5h9v6.5h-9z"/>'});

/* ===== Print layout (pure, unit-tested) ===== */
/* a page size's @page name, and the rules for the sizes used ([[w, h] in points]) */
const prName=(w,h)=>`fp${Math.round(w*10)}x${Math.round(h*10)}`;
const prRules=S=>[...new Map(S.map(([w,h])=>[prName(w,h),[w,h]])).entries()].map(([k,[w,h]])=>`@page ${k}{size:${+w.toFixed(2)}pt ${+h.toFixed(2)}pt;margin:0}`).join('\n');
/* the scale a page is drawn at: the dpi chosen (150 at most when the author allows low quality only), within 36 million pixels (16 million on phones, which pass their own max) */
const prScale=(dpi,w,h,low,max=36e6)=>Math.min((low?Math.min(dpi,150):dpi)/72,Math.sqrt(max/(w*h)));
/* ===== end of print layout ===== */

const Print={
  async dialog(){
    if(!App.pages.length||Out.busy) return;
    if(Out.entering){toast('Wait for the current task to finish.');return;}
    const P=App.protect,limit=P?.lock?P.print:'high';
    if(limit==='none'){
      const v=await Dialog.open({title:'Print',body:h('p','set-note','The file’s author doesn’t allow printing it. To lift that, open Password and type the file’s permissions password.'),
        cls:'print',actions:[{label:'Close',value:null},{label:'Password…',value:'pw',kind:'primary'}]});
      if(v==='pw') Protect.dialog();
      return;
    }
    const n=App.pages.length,st={which:'all',dpi:limit==='low'?150:(+Prefs.get('printDpi',300)===150?150:300)};
    const range=h('input',{class:'field',placeholder:'like 1-3, 5','aria-label':'Pages to print',spellcheck:'false'}),rRow=h('div','pr-range',range);
    const which=seg([['all',n===1?'The page':`All ${n} pages`],...(n>1?[['cur',`Page ${App.cur+1}`],['range','Pages']]:[])],'all',v=>{st.which=v;rRow.hidden=v!=='range';if(v==='range') range.focus();});
    rRow.hidden=true;
    const q=seg([['150','Standard'],['300','High']],String(st.dpi),v=>{st.dpi=+v;});
    if(limit==='low') for(const b of q.children) b.disabled=true;
    const prog=h('p',{class:'bk-prog',role:'status'});
    const body=h('div','pr-dlg',
      h('div','fld',h('span',null,'Pages'),which,rRow),
      h('div','fld',h('span',null,'Quality'),q,h('p','set-note',limit==='low'?'The file’s author allows low-quality printing only.':'High prints at 300 dpi: sharper, and slower to prepare.')),
      h('p','set-note','Pages print as they’d download, with everything you’ve added.'),prog);
    const go=async()=>{
      const idx=st.which==='cur'?[App.cur]:st.which==='range'?(range.value.trim()?hfPages(range.value,n):[]):App.pages.map((_,i)=>i);
      if(!idx.length){toast('Type the pages to print, like 1-3, 5.');range.focus();return false;}
      if(limit!=='low') Prefs.set('printDpi',st.dpi);
      try{return await this.run(idx.map(i=>App.pages[i]),st.dpi,t=>{prog.textContent=t;status(t);});}
      catch(e){
        console.error(e);
        toast(/too large/.test(e?.message||'')?'This page is too large to print at this quality.':'The pages couldn’t be prepared for printing.',{kind:'err'});
        return false;
      }
      finally{prog.textContent='';status('');}
    };
    await Dialog.open({title:'Print',body,cls:'print',actions:[{label:'Cancel',value:null},{label:'Print',kind:'primary',value:true,guard:go}]});
  },
  async run(pages,dpi,note=()=>{}){
    document.getElementById('print-pages')?.remove();document.getElementById('print-css')?.remove();
    const nt={},pdf=await Exp.doc(pages,'Preparing to print',nt);
    if(!pdf) return false;
    const layer=h('div',{id:'print-pages','aria-hidden':'true'}),urls=[],sizes=[],low=!!(App.protect?.lock&&App.protect.print==='low');
    Busy.start('Preparing to print…');
    try{
      for(let i=1;i<=pdf.numPages;i++){
        note(pdf.numPages>1?`Preparing page ${i} of ${pdf.numPages}…`:'Preparing the page…');
        const page=await pdf.getPage(i),v1=page.getViewport({scale:1}),{c}=await pageCanvas(page,prScale(dpi,v1.width,v1.height,low,MOBILE?16e6:36e6));
        const b=await new Promise(r=>c.toBlob(r,'image/jpeg',0.95));
        c.width=c.height=0;page.cleanup();
        const u=URL.createObjectURL(b);urls.push(u);sizes.push([v1.width,v1.height]);
        layer.append(h('div',{class:'pp',style:{page:prName(v1.width,v1.height)}},h('img',{src:u,alt:'',style:{width:v1.width+'pt',height:v1.height+'pt'}})));/* Chromium names pages by blocks, not images */
        await sleep(0);
      }
    }catch(e){for(const u of urls) URL.revokeObjectURL(u);throw e;}
    finally{Busy.end();try{await pdf.destroy();}catch(e){}}
    const css=h('style',{id:'print-css'},prRules(sizes));
    document.head.append(css);document.body.append(layer);
    note('Opening the print dialog…');
    await Promise.all([...layer.querySelectorAll('img')].map(i=>i.decode().catch(()=>{})));
    const done=()=>{layer.remove();css.remove();for(const u of urls) URL.revokeObjectURL(u);document.body.classList.remove('printing');};
    document.body.classList.add('printing');
    window.addEventListener('afterprint',done,{once:true});
    try{window.print();}catch(e){done();toast('This view can’t print. Download the PDF (Ctrl+E) and print it from a PDF reader.',{kind:'err'});return false;}
    {const nm=nt.notes?.math,pn=[nt.notes?.chars?Out.charNote(nt.notes.chars,nt.notes.chars===1?'prints as':'print as'):'',nm?`${nm} formula${nm>1?'s':''} printed as typed.`:''].filter(Boolean).join(' ');if(pn) toast(pn,{ms:9000});}/* the toast doesn't print: head.html hides body>* in print media */
    return true;
  }
};
Actions.add({id:'print',label:'Print',icon:'print',kbd:MOD+'P',on:()=>App.pages.length>0,run:()=>Print.dialog()});
{const it=group('export').items;it.splice(it.indexOf('save')+1,0,'print');}
Keys.bind('mod+p',()=>{if(App.pages.length) Print.dialog();},{inInput:true});
$('#top [data-act="save"]')?.before(h('button',{class:'ib doc-only',type:'button','data-act':'print','data-i':'print','aria-label':'Print',title:`Print (${MOD}P)`}));
