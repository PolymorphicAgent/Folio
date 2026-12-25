
/* ===== Stage 4 part 4 follow-ups: the PDF's own form fields in Forms =====
   Pressing one of the PDF's own fields in Forms turns it into field objects (each of its widgets, on every copy of its
   pages), selected and moving with the drag like the fields you make. Its widgets are left out of the page image and of
   saved files through App.clean.gone, as deleted comments are; undo brings them back. A duplicated page's copy gets a
   name of its own (name_2), so it keeps its own value. */
/* Does a field of the PDF from another source than src, and still live, have this name? Taking one of a second source's fields must not keep a name the first source's field holds */
function otherLive(name,src){
  const L=FormNames.pdf.has(name)?FormNames.ids.get(name):null;
  if(!L?.length) return false;
  const G=goneIds();
  return L.some(id=>!G.has(id)&&!id.startsWith(src+':'));
}
const FormTake={
  busy:false,hinted:false,
  /* The widgets of a field, [{q (page), g (FieldModel entry)}], skipping ones already taken; null while a page's model isn't loaded */
  now(src,name){
    const G=goneIds(),out=[];
    for(const q of App.pages){
      if(q.src!==src) continue;
      const m=FieldModel.peek(q);
      if(!m) return null;
      for(const g of m.fields) if(g.name===name&&!G.has(src+':'+g.id)) out.push({q,g});
    }
    return out;
  },
  async load(src,name){for(const q of App.pages) if(q.src===src&&!FieldModel.peek(q)) await FieldModel.get(q);return this.now(src,name)||[];},
  /* Models load in the background in Forms, so pressing a field can start dragging it right away */
  async warm(){for(const q of [...App.pages]){if(App.group!=='forms') return;if(q.src!=null&&!FieldModel.peek(q)){await FieldModel.get(q);await sleep(0);}}},
  /* A field object for one widget, upright as on screen: a turned page's widgets are taken as turned with it (MK /R), as Folio and Acrobat make them */
  obj(q,g,name){
    const val=fval(q,g),fam=fieldFamily(g.font),R=((Math.round((Number.isFinite(g.rot)?g.rot:rotOf(q))/90)*90)%360+360)%360,turn=R%180!==0;
    const w=turn?g.h:g.w,hh=turn?g.w:g.h,o={id:uid('o'),type:'field',kind:'text',name,x:g.x+g.w/2-w/2,y:g.y+g.h/2-hh/2,w,h:hh,rot:R?360-R:0,color:g.color||'#000000'};
    if(g.bd) o.bd=g.bd;
    if(g.bg) o.bg=g.bg;
    if(g.size) o.size=g.size;
    if(g.align) o.align=g.align;
    if(fam!=='sans') o.font=fam;
    if(g.tip) o.tip=g.tip;
    if(g.ro) o.ro=true;
    if(g.req) o.req=true;
    if(g.t==='text'){o.kind=g.multi?'multi':'text';o.value=String(Array.isArray(val)?val[0]??'':val??'');if(g.max) o.max=g.max;}
    else if(g.t==='check') Object.assign(o,{kind:'check',on:g.on||'Yes',value:val===g.on?g.on:'Off'});
    else if(g.t==='radio') Object.assign(o,{kind:'radio',on:g.on||'Choice1',value:val&&val!=='Off'?String(val):'Off'});
    else if(g.t==='choice'){const v0=[].concat(val??[])[0],L=g.opts.map(x=>x.l);Object.assign(o,{kind:'choice',opts:L.length?L:['Option 1'],value:v0==null?'':g.opts.find(x=>x.v===v0)?.l??String(v0)});}
    else o.kind=/^init/i.test(name)?'init':'sig';
    return o;
  },
  async take(e,p,f){
    if(this.busy) return;
    const v=viewOf(p),src=p.src,name=f.name;
    let L=this.now(src,name);
    const quick=!!L;
    this.busy=true;
    try{
      L??=await this.load(src,name);
      if(!L.length||!App.pages.includes(p)) return;
      History.push('Edit form field');
      const taken=fieldNames(),as=new Map(),G=App.clean.gone=[...(App.clean.gone||[])],have=new Set(G.map(x=>x.id)),pages=new Set();
      let mine=null;
      for(const {q,g} of L){
        const ns=q.fdup||'';
        if(!as.has(ns)){const n=ns||otherLive(name,src)||sameName(name).length?dupName(name,taken):name;as.set(ns,n);taken.add(n);}
        const o=this.obj(q,g,as.get(ns));
        q.objs.push(o);pages.add(q);
        if(q===p&&g===f) mine=o;
        const id=src+':'+g.id;
        if(!have.has(id)){have.add(id);G.push({id,src,si:q.si,rect:null,field:true});}
      }
      for(const k of Object.keys(App.fields)) if(k===src+':'+name||k.startsWith(src+':'+name+'@')) delete App.fields[k];
      markDirty();
      for(const q of pages) objsChanged(q);
      FileCm.repaint();
      for(const w of Viewer.views.values()) Fields.sync(w);
      if(!this.hinted){this.hinted=true;toast('This field now moves and edits like your own. Undo brings back the original.');}
      if(!mine) return;
      if(quick&&v){const n=clientToNative(v,e.clientX,e.clientY);objDown(e,{v,p,x:n.x,y:n.y},mine.id);}
      else Sel.set(p.id,[mine.id]);
    }finally{this.busy=false;}
  }
};
Hooks.pdfField=(e,p,f)=>{FormTake.take(e,p,f);};
bus.on('group',()=>{if(App.group==='forms') FormTake.warm();});
bus.on('doc',()=>{if(App.group==='forms') setTimeout(()=>FormTake.warm(),300);});

/* Required fields: Save PDF warns about ones still empty (yours and the PDF's own; read-only ones can't be filled, so
   they're left out) and can show the first in Fill & Sign. A signature or initials field is empty until one sits inside. */
async function emptyRequired(pages){
  const out=[],seen=new Set(),G=goneIds(),blank=v=>emptyVal(v)||(typeof v==='string'&&!v.trim());
  const signed=(p,b)=>p.objs.some(x=>x.sig&&Math.abs(x.x+x.w/2-(b.x+b.w/2))<b.w/2&&Math.abs(x.y+x.h/2-(b.y+b.h/2))<b.h/2);
  for(const [i,p] of pages.entries()){
    const add=(key,empty,label,box)=>{if(seen.has(key)) return;seen.add(key);if(empty) out.push({p,i,label,box});};/* fields sharing a value count once */
    for(const o of p.objs) if(o.type==='field'&&o.req&&!o.ro){
      const sig=o.kind==='sig'||o.kind==='init';
      add(sig?'o:'+o.id:'o:'+o.name,sig?!signed(p,o):blank(fv(o)),o.tip||o.name,objAABB(o));
    }
    const m=p.src!=null?await FieldModel.get(p):null;
    for(const f of m?.fields||[]) if(f.req&&!f.ro&&!G.has(p.src+':'+f.id))
      add(f.t==='sig'?'w:'+p.id+':'+f.id:'f:'+fkey(p,f),f.t==='sig'?!signed(p,f):blank(fval(p,f)),f.tip||f.name,{x:f.x,y:f.y,w:f.w,h:f.h});
  }
  return out;
}
async function requiredFirst(pages){
  let L;
  Busy.start('Checking the form');/* reading each page's fields can take a while: no tab switch meanwhile */
  try{L=await emptyRequired(pages);}finally{Busy.end();}
  const one=L.length===1;
  if(!L.length) return true;
  const v=await Dialog.open({title:one?'A required field is empty':`${L.length} required fields are empty`,
    body:h('div',null,h('p',{style:{margin:'0 0 8px'}},`The form asks for ${one?'this':'these'} before it’s complete:`),
      h('ul','req-list',...L.slice(0,6).map(x=>h('li',null,`${x.label} (page ${x.i+1})`)),L.length>6?h('li',null,`and ${L.length-6} more`):null)),
    actions:[{label:'Cancel',value:null},{label:'Save anyway',value:'save'},{label:one?'Go to the field':'Go to the first',value:'go',kind:'primary'}]});
  if(v==='save') return true;
  if(v==='go') showField(L[0]);
  return false;
}
function showField(x){
  if(App.group!=='sign') setGroup('sign');
  goToPage(x.i,rotOf(x.p)?{}:{y:Math.max(0,x.box.y-80)});
  requestAnimationFrame(()=>requestAnimationFrame(()=>{
    const v=viewOf(x.p),b=x.box;
    if(!v) return;
    const f=h('div',{class:'cm-flash',style:{left:zpx(b.x),top:zpx(b.y),width:zpx(b.w),height:zpx(b.h)}});
    v.layer('guides').append(f);setTimeout(()=>f.remove(),1900);
  }));
}
{
  const save0=Out.save;
  Out.save=async function(...a){
    if(!App.pages.length||this.busy) return;
    if(!(await requiredFirst(App.pages))) return;
    return save0.apply(this,a);
  };
}
