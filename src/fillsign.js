
/* ===== Stage 3 part 1: saving files, copying images, Fill & Sign ===== */
Object.assign(ICONS,{
  dl:'<path d="M12 4.5v11M7.5 11l4.5 4.5 4.5-4.5M5 19.5h14"/>',
  copyImg:'<rect x="8.5" y="8.5" width="11.5" height="11.5" rx="1.5"/><path d="M15.5 8.5V5.5A1.5 1.5 0 0 0 14 4H5.5A1.5 1.5 0 0 0 4 5.5V14a1.5 1.5 0 0 0 1.5 1.5h3"/><path d="M11 17.5l2.5-3 2 2 1.5-1.5 2 2.5"/>',
  calendar:'<rect x="4" y="5.5" width="16" height="14" rx="2"/><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4M8 13.5h2M11 13.5h2M14 13.5h2M8 16.5h2M11 16.5h2"/>',
  mCheck:'<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  mCross:'<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>',
  mDot:'<circle cx="12" cy="12" r="4.5" fill="currentColor"/>',
  initials:'<path d="M6 17.5v-11M10 17.5l3.2-11 3.3 11M11 13.8h4.4"/><path d="M3.5 20.5h17"/>'
});

/* ===== Saving files =====
   Inside the claude.ai viewer, files go through the downloads capability (the viewer confirms each save).
   A copy of Folio opened anywhere else uses an ordinary download link. */
const Save={
  ns:null,
  async file(blob,name){
    if(window.claude?.use){
      const d=await (this.ns||(this.ns=Promise.resolve().then(()=>window.claude.use('downloads')).catch(()=>null)));
      if(!d){toast('Saving files isn’t available in this view.',{kind:'err'});return false;}
      try{await d.save({filename:name,data:blob});return true;}
      catch(e){
        const c=e?.code;
        if(c==='declined') return false;
        toast(c==='rate_limited'?'A save is already waiting for your answer.':c==='too_large'?'That file is too large to save here.'
          :c==='rejected_extension'||c==='extension_not_enabled'?'That kind of file can’t be saved here.':'The file couldn’t be saved.',{kind:'err'});
        return false;
      }
    }
    const url=URL.createObjectURL(blob),a=h('a',{href:url,download:name});
    document.body.append(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(url),60000);
    return true;
  }
};

/* ===== Copying and downloading images (from the PDF, or image objects) ===== */
async function canvasBlob(c,png){
  const kind=png||hasAlpha(c.getContext('2d'),c.width,c.height)||flatColors(c)?'png':'jpeg';
  const b=await new Promise(r=>{try{c.toBlob(r,'image/'+kind,0.92);}catch(e){r(null);}});
  return b&&{blob:b,ext:kind==='png'?'png':'jpg'};
}
async function toPng(blob){
  const d=await decodeImg(blob);
  try{
    const c=document.createElement('canvas');
    c.width=d.img.naturalWidth;c.height=d.img.naturalHeight;
    c.getContext('2d').drawImage(d.img,0,0);
    const b=await new Promise(r=>c.toBlob(r,'image/png'));
    c.width=c.height=0;
    return b;
  }finally{URL.revokeObjectURL(d.url);}
}
const ImgOut={
  /* An image object's picture with its crop and flips (rotation and opacity belong to its placement) */
  async objFile(o){
    const a=App.assets.get(o.asset);
    if(!a) return null;
    const stem=String(a.name||'Image').replace(/\.[a-z0-9]{2,4}$/i,'');
    if(!o.crop&&!o.flipH&&!o.flipV) return {blob:a.blob,name:`${stem}.${a.kind==='png'?'png':'jpg'}`};
    const d=await decodeImg(a.blob);
    try{
      const W=d.img.naturalWidth,H=d.img.naturalHeight,cr=o.crop||{x:0,y:0,w:1,h:1},sw=Math.max(1,Math.round(cr.w*W)),sh=Math.max(1,Math.round(cr.h*H));
      const c=document.createElement('canvas');
      c.width=sw;c.height=sh;
      const x=c.getContext('2d');
      x.translate(o.flipH?sw:0,o.flipV?sh:0);x.scale(o.flipH?-1:1,o.flipV?-1:1);
      x.drawImage(d.img,cr.x*W,cr.y*H,sw,sh,0,0,sw,sh);
      const e=await canvasBlob(c,a.kind==='png');
      c.width=c.height=0;
      return e&&{blob:e.blob,name:`${stem}.${e.ext}`};
    }finally{URL.revokeObjectURL(d.url);}
  },
  async pdfFile(p,g,m){
    const c=await imgCanvas(m.page,g);
    if(!c) return null;
    const e=await canvasBlob(c,false);
    c.width=c.height=0;
    return e&&{blob:e.blob,name:`${baseName(App.sources.get(p.src)?.name||'PDF')} page ${App.pages.indexOf(p)+1} image ${g.n+1}.${e.ext}`};
  },
  async download(get){
    Busy.start('Preparing the image');
    let f=null;
    try{f=await get();}catch(e){console.warn('image',e);}
    finally{Busy.end();}
    if(!f){toast('This image couldn’t be read.',{kind:'err'});return;}
    if(await Save.file(f.blob,f.name)&&!window.claude?.use) flash('Image downloaded');
  },
  /* The clipboard item is created during the click (Safari requires that); its PNG is made in the background */
  copy(get){
    const png=(async()=>{const f=await get();if(!f) throw new Error('unreadable');return f.blob.type==='image/png'?f.blob:toPng(f.blob);})();
    const fail=e=>{
      console.warn('copy',e);
      if(e?.message==='unreadable'){toast('This image couldn’t be read.',{kind:'err'});return;}
      toast('Copying images isn’t allowed here.',{action:{label:'Download instead',run:()=>this.download(get)}});
    };
    try{
      if(!navigator.clipboard?.write||typeof ClipboardItem==='undefined') throw new Error('no clipboard');
      navigator.clipboard.write([new ClipboardItem({'image/png':png})]).then(()=>flash('Image copied'),fail);
    }catch(e){png.catch(()=>{});fail(e);}
  }
};
MenuHooks.push((L,items,p)=>{
  const one=items.length===1?items[0]:null;
  if(one?.type!=='image') return;
  L.push('-',{label:'Copy image',icon:'copyImg',run:()=>ImgOut.copy(()=>ImgOut.objFile(one))},{label:'Download image',icon:'dl',run:()=>ImgOut.download(()=>ImgOut.objFile(one))});
});
{
  const menu0=Hooks.pageMenu;
  Hooks.pageMenu=(L,hit)=>{
    menu0?.(L,hit);
    const m=ImgModel.peek(hit.p),g=m&&imgAt(m,hit,hit.p);
    if(g) L.push({label:'Copy image',icon:'copyImg',run:()=>ImgOut.copy(()=>ImgOut.pdfFile(hit.p,g,m))},{label:'Download image',icon:'dl',run:()=>ImgOut.download(()=>ImgOut.pdfFile(hit.p,g,m))});
  };
  const panel0=ObjTypes.image.panel;
  ObjTypes.image.panel=(o,p,lk)=>h('div',null,
    h('section','sec',h('h2',null,'Picture'),h('div','op-row',
      h('button',{type:'button',class:'btn sm',html:icon('copyImg','i s')+'<span>Copy</span>',onclick:()=>ImgOut.copy(()=>ImgOut.objFile(o))}),
      h('button',{type:'button',class:'btn sm',html:icon('dl','i s')+'<span>Download</span>',onclick:()=>ImgOut.download(()=>ImgOut.objFile(o))}))),
    panel0?.(o,p,lk)||null);
}

/* ===== Marks for forms without fields: check, cross, dot ===== */
const MARKS={check:['Check mark','mCheck','M5 12.5l4.5 4.5L19 7.5'],cross:['Cross','mCross','M6.5 6.5l11 11M17.5 6.5l-11 11'],dot:['Dot','mDot','']};
const MarkStyle={get(){return Prefs.get('markStyle',{color:'#1A1A1A',size:14});},save(v){Prefs.set('markStyle',{...this.get(),...v});}};
ObjTypes.mark={
  label:o=>MARKS[o?.kind]?.[0].toLowerCase()||'mark',keepAspect:()=>true,
  make(){return h('div','ob ob-mark');},
  paint(o,el){
    place(el,o);
    el.style.opacity=o.opacity!=null&&o.opacity<1?String(o.opacity):'';
    const s=svgIn(el,24,24),c=esc(o.color||'#1A1A1A'),k=o.kind+c;
    if(s._k===k) return;
    s._k=k;
    s.innerHTML=o.kind==='dot'?`<circle cx="12" cy="12" r="6" fill="${c}"/>`:`<path d="${MARKS[o.kind]?.[2]||''}" fill="none" stroke="${c}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`;
  },
  panel(o,p,lk){
    return h('section','sec',h('h2',null,'Mark'),colorRow('Color',o.color||'',c=>{ObjPanel.edit(p,'Change color',()=>{o.color=c||'#1A1A1A';});MarkStyle.save({color:o.color});},lk,false));
  }
};
for(const [id,key] of [['check','c'],['cross','x'],['dot','o']]){
  Tools.add({id,label:MARKS[id][0],icon:MARKS[id][1],key,compact:true,
    enter(){status(`Click to add a ${MARKS[id][0].toLowerCase()}. The tool stays on, so you can mark several boxes.`);},
    leave(){status('');},
    down(e,hit){
      if(e.button!==0||!hit) return;
      e.preventDefault();
      if(TextEdit.on) TextEdit.done();
      const p=hit.p,st=MarkStyle.get(),s=st.size||14,R=rotOf(p);
      const o={id:uid('o'),type:'mark',kind:id,color:st.color,x:hit.x-s/2,y:hit.y-s/2,w:s,h:s,rot:R?360-R:0};
      History.push('Add '+MARKS[id][0].toLowerCase());
      p.objs.push(o);markDirty();Viewer.refresh(p);
    }
  });
}
BarHooks.push((b,btn,items,p,one)=>{
  if(one?.type!=='mark') return;
  b.append(h('button',{type:'button',class:'sb',title:'Color','aria-label':'Color',onpointerdown:e=>e.preventDefault(),html:`<span class="swc" style="background:${esc(one.color||'#1A1A1A')}"></span>`,
    onclick:ev=>colorPop(ev.currentTarget,one.color,c=>{History.push('Change color',{merge:true});one.color=c||'#1A1A1A';MarkStyle.save({color:one.color});objsChanged(p);Overlay.barKey='';Overlay.update();Inspector.render();})}));
});

/* ===== Date: today's date as a text box ===== */
Tools.add({id:'date',label:'Date',icon:'calendar',key:'d',
  enter(){status('Click where today’s date should go.');},
  leave(){status('');},
  down(e,hit){
    if(e.button!==0||!hit) return;
    e.preventDefault();
    if(TextEdit.on) TextEdit.done();
    const p=hit.p,o=mkText(p,new Date().toLocaleDateString(undefined,{year:'numeric',month:'long',day:'numeric'}),true),L=layoutText(o);
    o.w=L.W;o.h=L.H;
    const [cx,cy]=rotVec(o.w/2-L.pad,o.h/2-(L.pad+L.lh/2),o.rot);
    o.x=hit.x+cx-o.w/2;o.y=hit.y+cy-o.h/2;
    History.push('Add date');
    p.objs.push(o);markDirty();Viewer.refresh(p);
    setTool('select');Sel.set(p.id,[o.id]);
  }
});

/* ===== Fill: the PDF's own form fields =====
   The page image keeps drawing each field as the PDF does; an overlay shows a value only once it differs from the
   file's. Values live in App.fields, keyed `${source}:${field name}` (widgets sharing a name share the value). */
App.fields={};
{
  const snap0=History.snap.bind(History),rest0=History.restore.bind(History);
  History.snap=label=>({...snap0(label),fields:JSON.stringify(App.fields)});
  History.restore=s=>{App.fields=s.fields?JSON.parse(s.fields):{};rest0(s);};
}
/* Tab out of a text editor at either end of the field order: the focus goes to the field's own element, and the browser's Tab goes on from there */
function keepFocus(el){
  const own=el.hasAttribute('tabindex');
  if(!own) el.setAttribute('tabindex','-1');
  el.focus({preventScroll:true});
  if(!own) el.addEventListener('blur',()=>el.removeAttribute('tabindex'),{once:true});
}
const FieldModel={
  cache:new Map(),busy:new Map(),
  get(p){
    if(p.src==null) return Promise.resolve(null);
    const k=p.src+':'+p.si;
    if(this.cache.has(k)) return Promise.resolve(this.cache.get(k));
    if(!this.busy.has(k)) this.busy.set(k,this.load(p,k).finally(()=>this.busy.delete(k)));
    return this.busy.get(k);
  },
  async load(p,k){
    const src=App.sources.get(p.src);
    if(!src) return null;
    try{
      const page=await src.pdf.getPage(p.si+1),anns=await page.getAnnotations({intent:'display'}),vb=p.view,fields=[],col=c=>c?.length===3?hex([...c]):null;
      for(const a of anns){
        if(a.subtype!=='Widget'||!a.fieldName||!a.rect||a.hidden) continue;
        const t=a.fieldType==='Tx'?'text':a.fieldType==='Ch'?'choice':a.fieldType==='Sig'?'sig':a.checkBox?'check':a.radioButton?'radio':null;
        if(!t) continue;
        const [x1,y1,x2,y2]=a.rect,da=a.defaultAppearanceData||{};
        let orig=a.fieldValue??'';
        if(Array.isArray(orig)) orig=a.multiSelect?orig:orig[0]??'';
        fields.push({id:a.id,name:a.fieldName,t,x:Math.min(x1,x2)-vb[0],y:vb[3]-Math.max(y1,y2),w:Math.abs(x2-x1),h:Math.abs(y2-y1),orig,
          on:t==='check'?a.exportValue:t==='radio'?a.buttonValue:null,ro:!!a.readOnly,multi:!!a.multiLine,max:a.maxLen||0,comb:!!a.comb&&a.maxLen>0,
          align:a.textAlignment||0,size:da.fontSize||0,color:col(da.fontColor)||'#000000',font:da.fontName||'',bg:col(a.backgroundColor),bd:col(a.borderColor),
          bw:a.borderStyle?.width??1,req:!!a.required,rot:Number.isFinite(a.rotation)?a.rotation:null,opts:(a.options||[]).map(o=>({v:String(o.exportValue??o.displayValue),l:String(o.displayValue??o.exportValue)})),tip:a.alternativeText||''});
      }
      const m={page,fields};
      this.cache.set(k,m);
      return m;
    }catch(e){console.warn('fields',e);return null;}
  }
};
const fkey=(p,f)=>p.src+':'+f.name+(p.fdup?'@'+p.fdup:'');/* a duplicated page's fields are its own */
const goneIds=()=>new Set((App.clean?.gone||[]).map(x=>x.id));/* the PDF's fields taken over by field objects are left out */
const fval=(p,f)=>Object.hasOwn(App.fields,fkey(p,f))?App.fields[fkey(p,f)]:f.orig;
const sameVal=(a,b)=>JSON.stringify(a??'')===JSON.stringify(b??'');
const emptyVal=v=>v==null||v===''||v==='Off'||(Array.isArray(v)&&!v.length);
const ffam=n=>/cour/i.test(n)?'"Cousine","Courier New",monospace':/tiro|times/i.test(n)?'"Tinos","Times New Roman",serif':'"Arimo",Helvetica,Arial,sans-serif';
/* Font size for a value: the field's own, or for auto size (0) as large as fits, up to 12 pt */
function fieldSize(f,s){
  if(f.size>0) return f.size;
  if(f.multi) return Math.min(10,Math.max(4,f.h*0.4));
  let z=Math.min(12,Math.max(4,f.h*0.72));
  const c=CW.ctx||(CW.ctx=document.createElement('canvas').getContext('2d'));
  c.font=`${z}px ${ffam(f.font)}`;CW.f='';
  const w=c.measureText(s||'').width,room=f.w-4;
  if(w>room&&w>0) z=Math.max(4,z*room/w);
  return z;
}
const Fields={
  async sync(v){
    if(!v?.alive||v.p.src==null) return;
    const m=await FieldModel.get(v.p);
    if(!v.alive||!m?.fields.length) return;
    let L=v.layers.fields;
    const gk=goneKey(v.p),G=goneIds();
    if(!L||L._m!==m||L._gk!==gk){
      L=v.layer('fields');L.textContent='';L._m=m;L._gk=gk;
      for(const f of m.fields){
        if(G.has(v.p.src+':'+f.id)) continue;
        const el=h('div',{class:`pf pf-${f.t}${f.ro?' ro':''}`,title:f.tip||null,role:f.t==='check'?'checkbox':f.t==='radio'?'radio':f.t==='sig'?'button':'textbox','aria-label':(f.tip||f.name)+(f.t==='radio'&&f.on?': '+f.on:''),tabindex:!f.ro&&(f.t==='check'||f.t==='radio'||f.t==='sig')?'0':null,'data-name':f.t==='radio'?f.on||f.name:f.name,
          style:{left:zpx(f.x),top:zpx(f.y),width:zpx(f.w),height:zpx(f.h)}});
        el._f=f;
        el.addEventListener('pointerdown',e=>{
          if(App.tool!=='select'||e.button!==0||App.space) return;
          e.stopPropagation();e.preventDefault();
          if(App.group==='forms'){Hooks.pdfField?.(e,v.p,f);return;}/* in Forms they're edited as fields (formedit.js) */
          this.edit(v.p,el);
        });
        /* Check boxes, radio buttons and signature fields take Space or Enter; Tab follows the PDF's order */
        el.addEventListener('keydown',e=>{
          if(e.target!==el||el._ed||App.group==='forms') return;
          if(e.key===' '||e.key==='Enter'){e.preventDefault();e.stopPropagation();this.edit(v.p,el);}
          else if(e.key==='Tab'&&!e.ctrlKey&&!e.altKey&&!e.metaKey&&el.hasAttribute('tabindex')){e.stopPropagation();if(this.next(v.p,f,e.shiftKey?-1:1)) e.preventDefault();}/* past the ends the browser's Tab leaves the layer; the selection's Tab binding never sees it */
        });
        L.append(el);
      }
    }
    for(const el of L.children) if(!el._ed) this.paint(v.p,el);
  },
  paint(p,el){
    const f=el._f,k=fkey(p,f),has=Object.hasOwn(App.fields,k),val=has?App.fields[k]:f.orig;
    el.textContent='';
    el.setAttribute('aria-checked',f.t==='check'||f.t==='radio'?String(val===f.on):'');
    if(!has||sameVal(val,f.orig)) return;
    const box=h('div','pf-v'),bg=f.bg||'#ffffff';
    if(f.t==='check'||f.t==='radio'){
      const on=val===f.on;
      if(on===(f.orig===f.on)) return;
      if(on) box.innerHTML=f.t==='check'?`<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="${esc(f.color)}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>`
        :`<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="5.5" fill="${esc(f.color)}"/></svg>`;
      else{box.style.background=bg;if(f.bd) box.style.boxShadow=`inset 0 0 0 ${zpx(f.bw||1)} ${f.bd}`;if(f.t==='radio') box.style.borderRadius='50%';}
      el.append(box);
      return;
    }
    const s=f.t==='choice'?[].concat(val).map(x=>f.opts.find(o=>o.v===x)?.l??x).join(', '):String(val??'');
    box.classList.add(f.multi?'ml':'sl');
    Object.assign(box.style,{color:f.color,fontFamily:ffam(f.font),fontSize:zpx(fieldSize(f,s)),justifyContent:['flex-start','center','flex-end'][f.align]||'flex-start',textAlign:['left','center','right'][f.align]||'left'});
    if(!emptyVal(f.orig)){box.style.background=bg;if(f.bd) box.style.boxShadow=`inset 0 0 0 ${zpx(f.bw||1)} ${f.bd}`;}
    if(f.comb){box.classList.add('comb');for(const ch of graphemes(s).slice(0,f.max)) box.append(h('span',null,ch));}
    else box.textContent=s;
    el.append(box);
  },
  edit(p,el){
    const f=el._f;
    if(f.ro){flash('This field can’t be changed');return;}
    if(f.t==='check'){this.set(p,f,fval(p,f)===f.on?'Off':f.on);return;}
    if(f.t==='radio'){this.set(p,f,f.on);return;}
    if(f.t==='sig'){Sign.intoField(p,f,/^init/i.test(f.name)?'init':'sig');return;}
    if(el._ed) return;
    const cur=fval(p,f),s=String(Array.isArray(cur)?cur[0]??'':cur??'');
    let inp;
    if(f.t==='choice'){
      inp=h('select',{class:'pf-in','aria-label':f.tip||f.name},...(f.opts.some(o=>o.v===s)?[]:[h('option',{value:s},s)]),...f.opts.map(o=>h('option',{value:o.v,selected:o.v===s},o.l)));
      inp.addEventListener('change',()=>{this.set(p,f,inp.value);inp.blur();});
    }else{
      inp=h(f.multi?'textarea':'input',{class:'pf-in','aria-label':f.tip||f.name,spellcheck:'true',maxlength:f.max||null});
      inp.value=s;
    }
    Object.assign(inp.style,{color:f.color,fontFamily:ffam(f.font),fontSize:zpx(fieldSize(f,s)),textAlign:['left','center','right'][f.align]||'left'});
    el._ed=true;el.textContent='';el.append(inp);el.classList.add('editing');
    let gone=false;
    const end=commit=>{
      if(gone) return;
      gone=true;el._ed=false;el.classList.remove('editing');
      if(commit&&f.t==='text') this.set(p,f,inp.value);
      inp.remove();this.paint(p,el);
    };
    inp.addEventListener('blur',()=>end(true));
    inp.addEventListener('keydown',e=>{
      e.stopPropagation();
      if(e.key==='Escape'){e.preventDefault();end(false);$('#desk').focus({preventScroll:true});}
      else if(e.key==='Enter'&&!f.multi&&f.t==='text'){e.preventDefault();end(true);this.next(p,f,1);}
      else if(e.key==='Tab'){end(true);if(this.next(p,f,e.shiftKey?-1:1)) e.preventDefault();else keepFocus(el);}
    });
    for(const t of ['pointerdown','dblclick','contextmenu']) inp.addEventListener(t,e=>e.stopPropagation());
    inp.focus({preventScroll:true});
    if(inp.select&&f.t==='text') inp.select();
    if(f.t==='choice') try{inp.showPicker?.();}catch(e){}
  },
  set(p,f,v){
    const k=fkey(p,f);
    if(sameVal(fval(p,f),v)) return;
    History.push('Fill in '+graphemeClip(f.tip||f.name,40),{merge:f.t==='text'&&this.mk===k});
    this.mk=k;
    if(sameVal(v,f.orig)) delete App.fields[k];else App.fields[k]=v;
    markDirty();this.repaint(p.src,f.name);
  },
  repaint(src,name){
    for(const v of Viewer.views.values()) if(v.p.src===src) for(const el of v.layers.fields?.children||[]) if(!el._ed&&(name==null||el._f.name===name)) this.paint(v.p,el);
  },
  /* Tab order: the PDF's widget order on each page, pages in document order */
  next(p,f,dir){
    const all=[],G=goneIds();
    App.pages.forEach((q,i)=>{const m=FieldModel.peek(q);if(m) for(const g of m.fields) if(!g.ro&&(g.t==='text'||g.t==='choice'||g.t==='check'||g.t==='radio'||g.t==='sig')&&!G.has(q.src+':'+g.id)) all.push({q,i,g});});
    const at=all.findIndex(x=>x.q===p&&x.g===f),n=all[at+dir];
    if(at<0||!n) return false;
    const go=()=>{const el=[...(viewOf(n.q)?.layers.fields?.children||[])].find(e=>e._f===n.g);if(!el) return;if(n.g.t==='check'||n.g.t==='radio'||n.g.t==='sig') el.focus({preventScroll:true});else this.edit(n.q,el);};
    /* Same page: open it right away, so keys typed straight after Tab land in it */
    if(n.q===p) go();
    else{goToPage(n.i,{y:Math.max(0,n.g.y-80)});requestAnimationFrame(()=>requestAnimationFrame(go));}
    return true;
  }
};
FieldModel.peek=p=>p.src!=null?FieldModel.cache.get(p.src+':'+p.si)||null:null;
{
  const render0=PageView.prototype.render;
  PageView.prototype.render=async function(){await render0.call(this);Fields.sync(this);};
}
bus.on('restore',()=>{for(const v of Viewer.views.values()) Fields.sync(v);});
bus.on('reset',()=>{App.fields={};FieldModel.cache.clear();FieldModel.busy.clear();});
/* Whether the file has a signature's marker (a /ByteRange): a signature field in it is already signed */
const bytesHave=(b,s)=>{const n=s.length,c0=s.charCodeAt(0);for(let i=0,e=b.length-n;i<=e;i++){if(b[i]!==c0) continue;let k=1;while(k<n&&b[i+k]===s.charCodeAt(k)) k++;if(k===n) return true;}return false;};
/* Whether a person can fill something in: from PDF.js's field objects, so a long file costs no page scans. A visible, editable text field, check box, radio button or list with a box;
   a signature field counts only in a file with no signature marker (a /ByteRange), and then its page's FieldModel decides (size and read-only). Push buttons don't count. */
const FILL_TYPES=new Set(['text','checkbox','radiobutton','combobox','listbox']);
async function hasFillable(src,fo){
  if(src.fillable!=null) return src.fillable;
  fo??=await src.pdf.getFieldObjects();
  let ok=false;const sigPages=new Set();
  for(const L of Object.values(fo||{})) for(const f of L||[]){
    if(f.type==='signature'){sigPages.add(f.page);continue;}
    if(!FILL_TYPES.has(f.type)||f.editable===false||f.hidden||!Array.isArray(f.rect)||!Number.isInteger(f.page)||f.page<0||f.page>=src.pages.length) continue;
    if(Math.abs(f.rect[2]-f.rect[0])>0&&Math.abs(f.rect[3]-f.rect[1])>0){ok=true;break;}
  }
  if(!ok&&sigPages.size&&!bytesHave(src.bytes,'/ByteRange')){
    for(const i of sigPages){
      const pg=src.pages[i];
      if(!pg) continue;
      const m=await FieldModel.get({src:src.id,si:i,view:pg.view});
      if(m?.fields.some(f=>f.t==='sig'&&!f.ro&&f.w>0&&f.h>0)){ok=true;break;}
    }
  }
  src.fillable=ok;/* only a completed check is kept */
  return ok;
}
bus.on('doc',async()=>{
  if(App.resumed) return;
  try{
    const src=[...App.sources.values()][0],fo=src&&await src.pdf.getFieldObjects(),has=!!fo&&Object.keys(fo).length>0;
    if(!src) return;
    const fill=has&&await hasFillable(src,fo);
    if(fill){if(App.group!=='sign') toast('This PDF has a form you can fill in.',{action:{label:'Fill & Sign',run:()=>setGroup('sign')}});}
    else if(src.meta?.info?.IsXFAPresent) toast("This is an XFA form: Folio shows only its placeholder page and can't fill it.");
  }catch(e){}
});

/* ===== Sign: signatures and initials. Draw, type or upload one; saved ones stay on this device (Prefs `sigs`). ===== */
const SIG_FONTS=['Dancing Script','Great Vibes','Caveat'],SIG_INK=['#1A1A1A','#1F3FA6'];
/* A kept signature is a copy at most 800 px on its long side and 400,000 characters of data */
const SIG_KEEP_PX=800,SIG_KEEP_MAX=400000;
const Sigs={
  all(){return (Prefs.get('sigs',[])||[]).filter(s=>s&&s.url);},
  list(kind){return this.all().filter(s=>s.kind===kind);},
  add(s){
    const L=this.all().filter(x=>x.url!==s.url);
    L.push(s);
    while(L.filter(x=>x.kind===s.kind).length>4) L.splice(L.findIndex(x=>x.kind===s.kind),1);
    if(s.url.length>SIG_KEEP_MAX){toast('This signature is too large to keep on this device.');return false;}
    if(!Prefs.set('sigs',L)){toast('This device’s storage for Folio is full, so the signature wasn’t kept.');return false;}
    return true;
  },
  remove(url){Prefs.set('sigs',this.all().filter(x=>x.url!==url));},
  /* Signatures kept before v1.9.1 can be several MB: once at boot they are re-encoded at the kept size; one that fails stays as it is */
  async shrink(){
    const L=this.all();
    if(!L.some(s=>s.url.length>SIG_KEEP_MAX)) return false;
    const done=[];
    for(let i=0;i<L.length;i++){
      const s=L[i];
      if(s.url.length<=SIG_KEEP_MAX) continue;
      try{
        const im=new Image();im.src=s.url;await im.decode();
        const c=document.createElement('canvas');c.width=im.naturalWidth;c.height=im.naturalHeight;c.getContext('2d').drawImage(im,0,0);
        const k=sigKeepCopy(c,s.kind);
        if(k&&k.url.length<s.url.length) done.push([s.url,{...s,url:k.url,w:k.w,h:k.h}]);
      }catch(e){}
    }
    if(!done.length) return false;
    /* the list is read again: a signature added while the images decoded stays */
    const now=this.all().map(x=>{const d=done.find(y=>y[0]===x.url);return d?d[1]:x;});
    Prefs.set('sigs',now);
    return true;
  }
};
setTimeout(()=>{Sigs.shrink().catch(()=>{});},2000);
function trimCanvas(c,pad=6){
  const W=c.width,H=c.height,d=c.getContext('2d').getImageData(0,0,W,H).data;
  let x1=W,y1=H,x2=-1,y2=-1;
  for(let y=0;y<H;y++) for(let x=0;x<W;x++) if(d[(y*W+x)*4+3]>12){if(x<x1) x1=x;if(x>x2) x2=x;if(y<y1) y1=y;if(y>y2) y2=y;}
  if(x2<0) return null;
  x1=Math.max(0,x1-pad);y1=Math.max(0,y1-pad);x2=Math.min(W-1,x2+pad);y2=Math.min(H-1,y2+pad);
  const o=document.createElement('canvas');
  o.width=x2-x1+1;o.height=y2-y1+1;
  o.getContext('2d').drawImage(c,x1,y1,o.width,o.height,0,0,o.width,o.height);
  return o;
}
const sigOut=(c,kind)=>c&&{kind,url:c.toDataURL('image/png'),w:c.width,h:c.height,at:Date.now()};
/* The copy that is kept on the device: the long side at most SIG_KEEP_PX */
function sigKeepCopy(c,kind){
  const k=Math.min(1,SIG_KEEP_PX/Math.max(c.width,c.height));
  if(k>=1) return sigOut(c,kind);
  const o=document.createElement('canvas');
  o.width=Math.max(1,Math.round(c.width*k));o.height=Math.max(1,Math.round(c.height*k));
  const x=o.getContext('2d');x.imageSmoothingQuality='high';x.drawImage(c,0,0,o.width,o.height);
  return sigOut(o,kind);
}
/* Paper turns transparent and the ink stays: pixels fade out as they get lighter */
function inkOnly(c){
  const x=c.getContext('2d'),D=x.getImageData(0,0,c.width,c.height),d=D.data;
  for(let i=0;i<d.length;i+=4){const l=0.299*d[i]+0.587*d[i+1]+0.114*d[i+2];d[i+3]=Math.round(d[i+3]*clamp((225-l)/95,0,1));}
  x.putImageData(D,0,0);
  return c;
}
async function sigDialog(kind){
  const init=kind==='init',who=Author.get()==='Guest'?'':Author.get(),S={mode:'draw',ink:SIG_INK[0],font:SIG_FONTS[0],strokes:[],up:null};
  /* Draw */
  const pad=h('canvas',{class:'sig-pad','aria-label':init?'Draw your initials':'Draw your signature'});
  const box=()=>pad.getBoundingClientRect();
  const redraw=()=>{
    const r=box(),k=pad.width/(r.width||1),x=pad.getContext('2d');
    x.setTransform(1,0,0,1,0,0);x.clearRect(0,0,pad.width,pad.height);x.setTransform(k,0,0,k,0,0);
    x.strokeStyle='#C9CED8';x.lineWidth=1;x.beginPath();x.moveTo(18,r.height-38);x.lineTo(r.width-18,r.height-38);x.stroke();
    x.strokeStyle=S.ink;x.lineWidth=2.6;x.lineCap=x.lineJoin='round';
    for(const P of S.strokes) x.stroke(new Path2D(smoothPath(P,1,1)));
  };
  const fit=()=>{const r=box(),d=devicePixelRatio||1;if(!r.width) return;pad.width=Math.round(r.width*d);pad.height=Math.round(r.height*d);redraw();};
  let cur=null;
  pad.addEventListener('pointerdown',e=>{
    if(e.button!==0) return;
    e.preventDefault();pad.setPointerCapture(e.pointerId);
    const r=box();cur=[e.clientX-r.left,e.clientY-r.top];S.strokes.push(cur);redraw();
  });
  pad.addEventListener('pointermove',e=>{
    if(!cur) return;
    const r=box(),cs=e.getCoalescedEvents?.();
    for(const c of cs?.length?cs:[e]){const x=c.clientX-r.left,y=c.clientY-r.top,n=cur.length;if(Math.hypot(x-cur[n-2],y-cur[n-1])>=1.2) cur.push(x,y);}
    redraw();
  });
  for(const t of ['pointerup','pointercancel']) pad.addEventListener(t,()=>{if(cur){S.strokes[S.strokes.length-1]=simplify(cur,0.4);cur=null;redraw();}});
  /* Type */
  const name=h('input',{class:'field sig-name',value:init?who.split(/\s+/).map(w=>w[0]||'').join('').toUpperCase().slice(0,3):who,placeholder:init?'Your initials':'Your name','aria-label':init?'Your initials':'Your name',autocomplete:'name'});
  const fonts=h('div','sig-fonts');
  const fontBtns=()=>{
    fonts.textContent='';
    for(const f of SIG_FONTS) fonts.append(h('button',{type:'button',class:'sig-font','aria-pressed':String(S.font===f),style:{fontFamily:`"${f}",cursive`,color:S.ink},onclick:()=>{S.font=f;fontBtns();}},name.value||(init?'AB':'Your name')));
  };
  name.addEventListener('input',fontBtns);
  /* Upload */
  const upImg=h('img',{class:'sig-up-img',alt:'',hidden:true}),upNote=h('p','op-note','Use a photo or scan of your signature on white paper. The paper becomes transparent.');
  const upBtn=h('button',{type:'button',class:'btn',html:icon('image','i s')+'<span>Choose an image…</span>',onclick:async()=>{
    const [f]=await pickImages(false);
    if(!f) return;
    try{
      const d=await decodeImg(f);
      try{
        const k=Math.min(1,1400/d.img.naturalWidth),c=document.createElement('canvas');
        c.width=Math.max(1,Math.round(d.img.naturalWidth*k));c.height=Math.max(1,Math.round(d.img.naturalHeight*k));
        c.getContext('2d').drawImage(d.img,0,0,c.width,c.height);
        S.up=trimCanvas(inkOnly(c),8);
        if(!S.up) throw new Error('blank');
        upImg.src=S.up.toDataURL('image/png');upImg.hidden=false;
      }finally{URL.revokeObjectURL(d.url);}
    }catch(e){toast(`${f.name} couldn’t be used. Choose a JPEG or PNG picture of your signature.`,{kind:'err'});}
  }});
  const panes={draw:h('div','sig-pane',pad,h('div','op-row',h('span','op-note',init?'Draw your initials above the line.':'Sign above the line.'),h('button',{type:'button',class:'btn sm',onclick:()=>{S.strokes=[];redraw();}},'Clear'))),
    type:h('div','sig-pane',name,fonts),upload:h('div','sig-pane',upBtn,upImg,upNote)};
  const inks=h('div','op-swatches',...SIG_INK.map(c=>h('button',{type:'button',class:'sw'+(c===S.ink?' on':''),title:c===SIG_INK[0]?'Black ink':'Blue ink','aria-label':c===SIG_INK[0]?'Black ink':'Blue ink',style:{background:c},
    onclick:e=>{S.ink=c;for(const b of inks.children) b.classList.toggle('on',b===e.currentTarget);redraw();fontBtns();}})));
  const show=m=>{S.mode=m;for(const k in panes) panes[k].hidden=k!==m;inksRow.hidden=m==='upload';if(m==='draw') requestAnimationFrame(fit);if(m==='type') name.focus();};
  const inksRow=h('div','op-row',h('span','lab','Ink'),inks);
  const keep=h('input',{type:'checkbox',checked:true});
  const body=h('div','sig-dlg',seg([['draw','Draw'],['type','Type'],['upload','Upload']],'draw',show),panes.draw,panes.type,panes.upload,inksRow,
    h('label','chk',keep,h('span',null,'Save on this device for next time')));
  fontBtns();show('draw');
  let lastC=null;
  const mk=c=>{lastC=c;return sigOut(c,kind);};
  const make=async()=>{
    if(S.mode==='draw'){
      if(!S.strokes.length) return null;
      let x1=Infinity,y1=Infinity,x2=-Infinity,y2=-Infinity;
      for(const P of S.strokes) for(let i=0;i<P.length;i+=2){x1=Math.min(x1,P[i]);x2=Math.max(x2,P[i]);y1=Math.min(y1,P[i+1]);y2=Math.max(y2,P[i+1]);}
      const k=3,m=4,c=document.createElement('canvas');
      c.width=Math.ceil((x2-x1+2*m)*k);c.height=Math.ceil((y2-y1+2*m)*k);
      const x=c.getContext('2d');
      x.setTransform(k,0,0,k,(m-x1)*k,(m-y1)*k);x.strokeStyle=S.ink;x.lineWidth=2.6;x.lineCap=x.lineJoin='round';
      for(const P of S.strokes) x.stroke(new Path2D(smoothPath(P,1,1)));
      return mk(c);
    }
    if(S.mode==='type'){
      const t=name.value.trim();
      if(!t) return null;
      const font=`${init?150:130}px "${S.font}"`;
      try{await document.fonts.load(font,t);}catch(e){}
      const c=document.createElement('canvas'),x=c.getContext('2d');
      x.font=font;
      c.width=Math.ceil(x.measureText(t).width+120);c.height=300;
      x.font=font;x.fillStyle=S.ink;x.textBaseline='alphabetic';x.fillText(t,60,200);
      return mk(trimCanvas(c,10));
    }
    return S.up?mk(S.up):null;
  };
  let out=null,outKeep=null;
  const r=await Dialog.open({title:init?'Add your initials':'Add your signature',body,wide:true,cls:'sig-box',
    actions:[{label:'Cancel',value:null},{label:'Use',kind:'primary',value:()=>out,guard:async()=>{out=await make();outKeep=out&&lastC?sigKeepCopy(lastC,kind):null;if(!out) toast(S.mode==='upload'?'Choose a picture of your signature first.':S.mode==='type'?'Type your name first.':'Draw your signature first.');return !!out;}}]});
  if(r&&keep.checked) Sigs.add(outKeep||r);
  return r;
}
function sigAsset(s){
  const bin=atob(s.url.split(',')[1]||''),bytes=new Uint8Array(bin.length);
  for(let i=0;i<bin.length;i++) bytes[i]=bin.charCodeAt(i);
  return Img.wrap({name:s.kind==='init'?'Initials.png':'Signature.png',dpi:0,date:0,notes:[],kind:'png',bytes,rw:s.w,rh:s.h,orient:1,alpha:true});
}
/* Default size on the page: signatures 40 pt tall, initials 28 pt (both capped in width) */
const sigSize=(a,kind)=>{const H=kind==='init'?28:40,W=kind==='init'?90:220,k=Math.min(H/a.h,W/a.w);return {w:a.w*k,h:a.h*k};};
const Sign={
  kind:'sig',a:null,ghost:null,
  async start(kind,tool){
    this.kind=kind;this.a=null;this.hideGhost();
    const anchor=stripBtn(tool);
    if(Sigs.list(kind).length){this.picker(kind,anchor,s=>this.use(s,tool));status(`Choose a saved ${kind==='init'?'set of initials':'signature'}, or make a new one.`);return;}
    const s=await sigDialog(kind);
    if(App.tool!==tool) return;
    if(s) this.use(s,tool);else setTool('select');
  },
  async use(s,tool){
    const a=await sigAsset(s);
    if(App.tool!==tool){Img.discard(a);return;}
    this.a=a;
    if(!this.ghost){this.ghost=h('div','place-ghost',h('img',{alt:''}));document.body.append(this.ghost);}
    this.ghost.firstChild.src=a.url;
    status(`Click where your ${this.kind==='init'?'initials go':'signature goes'}. Esc cancels.`);
  },
  stop(){if(this.a) Img.discard(this.a);this.a=null;this.hideGhost();Pop.close();status('');},
  hideGhost(){if(this.ghost) this.ghost.style.display='none';},
  hover(e){
    if(!this.a) return;
    const hit=pageAtPoint(e.clientX,e.clientY);
    if(!hit){this.hideGhost();return;}
    const s=sigSize(this.a,this.kind),W=s.w*App.z,H=s.h*App.z;
    Object.assign(this.ghost.style,{display:'block',left:e.clientX-W/2+'px',top:e.clientY-H/2+'px',width:W+'px',height:H+'px'});
  },
  down(e,hit,tool){
    if(e.button!==0||!hit) return;
    e.preventDefault();
    if(!this.a){this.start(this.kind,tool);return;}
    const s=sigSize(this.a,this.kind),a=this.a;
    this.a=null;this.hideGhost();
    this.put(hit.p,a,hit.x,hit.y,s.w,s.h,this.kind);
  },
  put(p,a,cx,cy,w,hh,kind){
    const R=rotOf(p),o={id:uid('o'),type:'image',asset:Img.adopt(a),x:cx-w/2,y:cy-hh/2,w,h:hh,rot:R?360-R:0,sig:kind};
    History.push(kind==='init'?'Add initials':'Add signature');
    p.objs.push(o);markDirty();Viewer.refresh(p);
    setTool('select');Sel.set(p.id,[o.id]);
  },
  picker(kind,anchor,pick){
    const L=Sigs.list(kind),what=kind==='init'?'initials':'signature';
    const box=h('div','sig-pick',...L.map(s=>h('div','sig-it',
      h('button',{type:'button',class:'sig-use',title:`Use this ${what}`,onclick:()=>{Pop.close();pick(s);}},h('img',{src:s.url,alt:`Saved ${what}`})),
      h('button',{type:'button',class:'ib sm',title:'Remove from this device','aria-label':`Remove saved ${what}`,html:icon('trash','i s'),
        onclick:e=>{
          Sigs.remove(s.url);e.currentTarget.closest('.sig-it').remove();
          /* the removed button had the focus: it goes to the field or tool button (none left), or stays in the picker */
          if(!Sigs.list(kind).length){Pop.close();anchor?.focus?.({preventScroll:true});}else box.querySelector('button')?.focus({preventScroll:true});
        }}))),
      h('button',{type:'button',class:'btn sm',html:icon('plus','i s')+`<span>New ${what}</span>`,onclick:async()=>{
        /* closing the picker removes this button, so the anchor takes the focus first: the dialog returns it there on Cancel or Esc */
        Pop.close();anchor?.focus?.({preventScroll:true});
        const s=await sigDialog(kind);if(s) pick(s);
      }}));
    Pop.open(anchor||$('#strip'),box);
  },
  /* A signature (or initials) field, the PDF's own or one made in Forms: the signature is fitted inside it. A PDF field's box is in the page's own axes (swapped on a page turned 90 or 270); a field made in Forms has its own turn (turn, its rot), which together with the page's decides whether it shows swapped */
  async intoField(p,f,kind='sig',anchor){
    const el=anchor||[...(viewOf(p)?.layers.fields?.children||[])].find(e=>e._f===f);
    const go=async s=>{
      const a=await sigAsset(s),[fw,fh]=(rotOf(p)+Math.round((f.turn||0)/90)*90)%180?[f.h,f.w]:[f.w,f.h],k=Math.min((fw-4)/a.w,(fh-4)/a.h);
      /* the picker's button that had the focus left with the picker, so the focus is on the page's body: the field takes it back, and Sel.set remembers it for Tab */
      if(el?.isConnected&&(!document.activeElement||document.activeElement===document.body)) el.focus({preventScroll:true});
      this.put(p,a,f.x+f.w/2,f.y+f.h/2,a.w*k,a.h*k,kind);
    };
    if(Sigs.list(kind).length) this.picker(kind,el,go);
    else{const s=await sigDialog(kind);if(s) go(s);}
  }
};
for(const [id,kind,key] of [['sign','sig','s'],['initials','init','i']]){
  Tools.add({id,label:kind==='init'?'Initials':'Signature',icon:id==='sign'?'sign':'initials',key,
    enter(){Sign.start(kind,id);},
    leave(){Sign.stop();},
    hover(e){Sign.hover(e);},
    down(e,hit){Sign.down(e,hit,id);}
  });
}
{
  const l0=ObjTypes.image.label;
  ObjTypes.image.label=o=>o?.sig==='init'?'initials':o?.sig?'signature':typeof l0==='function'?l0(o):l0||'image';
}

/* ===== Sign group ===== */
group('sign').items=['addtext','date','check','cross','dot','|','sign','initials'];
group('sign').note='';
bus.on('group',async id=>{
  document.body.dataset.group=id;
  if(id!=='sign'||!App.pages.length) return;
  /* a message set while the field models load (Fill in's) stays: the hint would replace it. An empty line (an older message ran out) takes the hint. */
  const was=$('#status')?.textContent;
  const vs=[...Viewer.views.values()].filter(v=>v.visible&&v.p.src!=null),ms=await Promise.all(vs.map(v=>FieldModel.get(v.p)));
  const now=$('#status')?.textContent;
  if(App.group!=='sign'||(now&&now!==was)) return;
  flash(ms.some(m=>m?.fields.length)?'Click a highlighted field to fill it in. Text, Date and marks work anywhere on the page.':'Use Text, Date and marks to fill in the page, then add your signature.');
});
Boot.push(()=>{document.body.dataset.group=App.group;});
