
/* ===== Stage 3 part 3: form fields and stamps ===== */
Object.assign(ICONS,{
  fText:'<rect x="3" y="7" width="18" height="10" rx="1.5"/><path d="M7.5 10v4M6.5 10h2M6.5 14h2"/>',
  fMulti:'<rect x="3" y="4.5" width="18" height="15" rx="1.5"/><path d="M6.5 8.5h11M6.5 12h11M6.5 15.5h6"/>',
  fCheck:'<rect x="4.5" y="4.5" width="15" height="15" rx="2"/><path d="M8 12.2l2.8 2.8 5.2-6"/>',
  fRadio:'<circle cx="12" cy="12" r="7.5"/><circle cx="12" cy="12" r="3" fill="currentColor"/>',
  fChoice:'<rect x="3" y="7" width="18" height="10" rx="1.5"/><path d="M14.5 11l2 2 2-2"/>',
  fInit:'<rect x="3" y="5.5" width="18" height="13" rx="1.5"/><path d="M7.5 15V9M10.5 15l2-6 2 6M11.2 13h2.6"/>',
  fSig:'<rect x="3" y="5.5" width="18" height="13" rx="1.5"/><path d="M6 14c1.2-.4 2-4 3.2-4 1 0 .1 3.8 1.2 3.8.9 0 1.1-1.9 2-1.9.7 0 .6 1.4 1.4 1.4M15.5 15.5h3"/>',
  stamp:'<path d="M9.5 11.5V9a2.5 2.5 0 1 1 5 0v2.5"/><path d="M5 15.5h14v2.5H5zM6.5 11.5h11l1.5 4H5z"/><path d="M5 20.5h14"/>'
});

/* ===== Form fields you create (`field` objects) =====
   {kind: text|multi|check|radio|choice|sig|init, name, value, on (check and radio), opts (choice), tip, req, ro,
    size (0 = auto), align, font (sans|serif|mono), color, bd, bg, max}. Fields with the same name share their value. */
const FKIND={text:['Text field','fText','Text',[180,22]],multi:['Multi-line text','fMulti','Text',[240,64]],check:['Checkbox','fCheck','Check',[14,14]],
  radio:['Radio button','fRadio','Group',[14,14]],choice:['Dropdown','fChoice','Dropdown',[150,22]],sig:['Signature field','fSig','Signature',[180,40]],
  init:['Initials field','fInit','Initials',[60,30]]};
const FFONT={sans:'Helv',serif:'TiRo',mono:'Cour'};
const fv=o=>o.value??(o.kind==='check'||o.kind==='radio'?'Off':'');
const fAdapt=o=>({size:o.size||0,multi:o.kind==='multi',h:o.h,w:o.w,font:FFONT[o.font||'sans']});
/* The PDF's own field names; ids: name → the widgets' 'source:annotation id', so a name taken over by field objects is free again (live) */
const FormNames={pdf:new Set(),ids:new Map(),gen:0,q:Promise.resolve(),live(n){if(!this.pdf.has(n)) return false;const L=this.ids.get(n);if(!L?.length) return true;const G=goneIds();return L.some(id=>!G.has(id));}};
function fieldNames(){const s=new Set(FormNames.pdf);for(const p of App.pages) for(const o of p.objs) if(o.type==='field') s.add(o.name);return s;}
function freshName(stem){const S=fieldNames();let i=1;while(S.has(stem+i)) i++;return stem+i;}
const sameName=name=>App.pages.flatMap(p=>p.objs.filter(o=>o.type==='field'&&o.name===name).map(o=>({p,o})));
/* Check boxes, radio buttons and signature fields are reached from the keyboard in Fill & Sign: a role, a name and a tab stop */
const FF_KEYED={check:'checkbox',radio:'radio',sig:'button',init:'button'};
function ffAccess(el,o){
  const role=FF_KEYED[o.kind];
  if(!role) return;
  el.setAttribute('role',role);
  el.setAttribute('aria-label',(o.tip||o.name||'')+(o.kind==='radio'&&o.on?': '+o.on:''));
  if(role==='button') el.removeAttribute('aria-checked');else el.setAttribute('aria-checked',String(fv(o)===o.on));
  if(App.group==='sign'&&!o.ro) el.tabIndex=0;else el.removeAttribute('tabindex');
}
bus.on('group',()=>{for(const el of document.querySelectorAll('#pages .ob-field')) if(el._o) ffAccess(el,el._o);});
ObjTypes.field={
  label:o=>(FKIND[o?.kind]?.[0]||'form field').toLowerCase(),
  keepAspect:o=>o?.kind==='check'||o?.kind==='radio',
  make(){
    const el=h('div','ob ob-field');
    /* In Fill & Sign the fields you made are filled in, not moved */
    el.addEventListener('pointerdown',e=>{
      if(App.group!=='sign'||App.tool!=='select'||e.button!==0||App.space) return;
      const v=el.closest('#pages>.pw')?._v,o=v?.p.objs.find(x=>x.id===el.dataset.oid);
      if(!o) return;
      e.stopPropagation();e.preventDefault();
      FormFill.edit(v.p,o,el);
    });
    /* From the keyboard: check boxes, radio buttons and signature fields take Space or Enter (Tab goes through FormFill.next) */
    el.addEventListener('keydown',e=>{
      if(e.target!==el||App.group!=='sign'||!el.hasAttribute('tabindex')) return;
      const v=el.closest('#pages>.pw')?._v,o=v?.p.objs.find(x=>x.id===el.dataset.oid);
      if(!o) return;
      if(e.key===' '||e.key==='Enter'){e.preventDefault();e.stopPropagation();FormFill.edit(v.p,o,el);}
      else if(e.key==='Tab'&&!e.ctrlKey&&!e.altKey&&!e.metaKey){e.stopPropagation();if(FormFill.next(v.p,o,e.shiftKey?-1:1)) e.preventDefault();}
    });
    return el;
  },
  paint(o,el,v){
    place(el,o);
    el.dataset.kind=o.kind;el.classList.toggle('ro',!!o.ro);
    el._o=o;
    if(v&&Viewer.views.get(v.p.id)===v) ffAccess(el,o);
    else for(const a of ['tabindex','role','aria-label','aria-checked']) el.removeAttribute(a);/* thumbnails and the Organize grid draw copies: not tab stops */
    /* A signature or initials field that already holds one (its center inside the field) drops its hint */
    const signed=(o.kind==='sig'||o.kind==='init')&&!!v?.p?.objs.some(x=>x.sig&&Math.abs(x.x+x.w/2-(o.x+o.w/2))<o.w/2&&Math.abs(x.y+x.h/2-(o.y+o.h/2))<o.h/2);
    const k=JSON.stringify([o.kind,o.name,o.value,o.on,o.bd,o.bg,o.color,o.size,o.align,o.font,o.opts,o.w,o.h,o.x,o.y,signed]);
    if(el._k===k||el._ed) return;
    el._k=k;el.textContent='';
    const box=h('div','ff-box'),c=o.color||'#000000';
    if(o.bd) box.style.boxShadow=`inset 0 0 0 ${zpx(1)} ${o.bd}`;
    if(o.bg) box.style.background=o.bg;
    el.append(box);
    if(o.kind==='check'||o.kind==='radio'){
      if(fv(o)===o.on) el.append(h('div',{class:'ff-mark',html:o.kind==='check'?`<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="${esc(c)}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>`
        :`<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="6" fill="${esc(c)}"/></svg>`}));
    }else if(o.kind==='sig'||o.kind==='init'){if(!signed) el.append(h('div','ff-sig',o.kind==='init'?'Initials':'Sign here'));}
    else{
      const s=String(fv(o)),val=h('div','ff-val'+(o.kind==='multi'?' ml':''));
      Object.assign(val.style,{color:c,fontFamily:ffam(FFONT[o.font||'sans']),fontSize:zpx(fieldSize(fAdapt(o),s)),justifyContent:['flex-start','center','flex-end'][o.align||0],textAlign:['left','center','right'][o.align||0]});
      val.textContent=s;
      el.append(val);
      if(o.kind==='choice') el.append(h('span',{class:'ff-arrow',html:'<svg viewBox="0 0 24 24"><path d="M7 10l5 5 5-5" fill="none" stroke="currentColor" stroke-width="2"/></svg>'}));
    }
    el.append(h('span',{class:'ff-name',title:o.kind==='radio'?`${o.name}: ${o.on}`:null},o.kind==='radio'?o.on:o.name));
  }
};

/* ===== Filling them in (Sign group) ===== */
const FormFill={
  set(name,v,merge){
    History.push('Fill in '+graphemeClip(name,40),{merge:!!merge&&this.mk===name});
    this.mk=name;
    for(const {p,o} of sameName(name)){o.value=v;paintObj(viewOf(p),o);Thumbs.refresh?.(p);}
    markDirty();
  },
  edit(p,o,el){
    if(o.ro){flash('This field can’t be changed');return;}
    if(o.kind==='check'){this.set(o.name,fv(o)===o.on?'Off':o.on);return;}
    if(o.kind==='radio'){this.set(o.name,o.on);return;}
    if(o.kind==='sig'||o.kind==='init'){Sign.intoField(p,{x:o.x,y:o.y,w:o.w,h:o.h,turn:o.rot||0},o.kind,el);return;}
    if(el._ed) return;
    const cur=String(fv(o));
    let inp;
    if(o.kind==='choice'){
      inp=h('select',{class:'pf-in','aria-label':o.tip||o.name},h('option',{value:''},''),...(o.opts||[]).map(x=>h('option',{value:x,selected:x===cur},x)));
      inp.addEventListener('change',()=>{this.set(o.name,inp.value);inp.blur();});
    }else{
      inp=h(o.kind==='multi'?'textarea':'input',{class:'pf-in','aria-label':o.tip||o.name,spellcheck:'true',maxlength:o.max||null});
      inp.value=cur;
    }
    Object.assign(inp.style,{color:o.color||'#000',fontFamily:ffam(FFONT[o.font||'sans']),fontSize:zpx(fieldSize(fAdapt(o),cur)),textAlign:['left','center','right'][o.align||0]});
    el._ed=true;el.classList.add('editing');el.append(inp);
    let gone=false;
    const end=commit=>{
      if(gone) return;
      gone=true;el._ed=false;el.classList.remove('editing');
      if(commit&&o.kind!=='choice'&&inp.value!==cur) this.set(o.name,inp.value,true);
      inp.remove();el._k='';paintObj(viewOf(p),o);
    };
    inp.addEventListener('blur',()=>end(true));
    inp.addEventListener('keydown',e=>{
      e.stopPropagation();
      if(e.key==='Escape'){e.preventDefault();end(false);$('#desk').focus({preventScroll:true});}
      else if(e.key==='Enter'&&o.kind==='text'){e.preventDefault();end(true);this.next(p,o,1);}
      else if(e.key==='Tab'){end(true);if(this.next(p,o,e.shiftKey?-1:1)) e.preventDefault();else keepFocus(el);}
    });
    for(const t of ['pointerdown','dblclick','contextmenu']) inp.addEventListener(t,e=>e.stopPropagation());
    inp.focus({preventScroll:true});
    if(o.kind!=='choice') inp.select();else try{inp.showPicker?.();}catch(e){}
  },
  /* Tab order: pages in order, then top to bottom and left to right */
  next(p,o,dir){
    const all=[];
    App.pages.forEach(q=>{for(const x of q.objs.filter(x=>x.type==='field'&&!x.ro).sort((a,b)=>a.y-b.y||a.x-b.x)) all.push({q,x});});
    const at=all.findIndex(e=>e.x===o),n=all[at+dir];
    if(at<0||!n) return false;
    const go=()=>{const el=viewOf(n.q)?.omap?.get(n.x.id);if(!el) return;if(FF_KEYED[n.x.kind]) el.focus({preventScroll:true});else this.edit(n.q,n.x,el);};
    if(n.q===p) go();
    else{goToPage(App.pages.indexOf(n.q),{y:Math.max(0,n.x.y-80)});requestAnimationFrame(()=>requestAnimationFrame(go));}
    return true;
  }
};

/* ===== Field tools (Forms group): click for a standard size, or drag to size it ===== */
const FormTool={radio:null};
for(const [kind,key] of [['text','t'],['multi','m'],['check','c'],['radio','r'],['choice','d'],['sig','s'],['init','i']]){
  const K=FKIND[kind],small=kind==='check'||kind==='radio';
  Tools.add({id:'f'+kind,label:K[0],icon:K[1],key,compact:kind!=='text',
    enter(){
      if(kind==='radio') FormTool.radio=null;
      status(small?`Click to add a ${K[0].toLowerCase()}. The tool stays on${kind==='radio'?'; buttons you add now form one group':''}.`:`Click to add a ${K[0].toLowerCase()}, or drag to set its size.`);
    },
    leave(){status('');FormGhost.hide();if(kind==='radio') FormTool.radio=null;},
    hover(e){FormGhost.show(e,K,small,kind);},
    down(e,hit){
      if(e.button!==0||!hit) return;
      e.preventDefault();
      FormGhost.hide();
      if(TextEdit.on) TextEdit.done();
      const v=hit.v,p=hit.p,pin=pinAt(v,e);
      let box=null,x0=e.clientX,y0=e.clientY;
      Drag.track(e,ev=>{({x:x0,y:y0}=pin());
        if(small) return;
        if(!box){if(Math.hypot(ev.clientX-x0,ev.clientY-y0)<6) return;box=h('div','zbox');document.body.append(box);}
        Object.assign(box.style,{left:Math.min(x0,ev.clientX)+'px',top:Math.min(y0,ev.clientY)+'px',width:Math.abs(ev.clientX-x0)+'px',height:Math.abs(ev.clientY-y0)+'px'});
      },()=>{
        const r=box?.getBoundingClientRect(),wide=r&&r.width>8&&r.height>6,R=rotOf(p);
        box?.remove();
        if(!App.pages.includes(p)) return;
        const [dw,dh]=K[3],w=wide?r.width/App.z:dw,hh=wide?r.height/App.z:dh;
        const o={id:uid('o'),type:'field',kind,name:'',x:0,y:0,w,h:hh,rot:R?360-R:0,bd:'#6B7A99',color:'#000000'};
        if(small){o.x=hit.x-w/2;o.y=hit.y-hh/2;}
        else{const TL=wide?clientToNative(v,r.left,r.top):{x:hit.x,y:hit.y},[cx,cy]=rotVec(w/2,hh/2,o.rot);o.x=TL.x+cx-w/2;o.y=TL.y+cy-hh/2;}
        if(kind==='radio'){
          const g=FormTool.radio&&sameName(FormTool.radio).length?FormTool.radio:freshName('Group'),n=sameName(g).length;
          FormTool.radio=g;Object.assign(o,{name:g,on:'Choice'+(n+1),value:sameName(g)[0]?.o.value??'Off'});
        }else o.name=freshName(K[2]);
        if(kind==='check') Object.assign(o,{on:'Yes',value:'Off'});
        if(kind==='choice') Object.assign(o,{opts:['Option 1','Option 2','Option 3'],value:''});
        History.push('Add '+K[0].toLowerCase());
        p.objs.push(o);markDirty();Viewer.refresh(p);
        if(!small){setTool('select');Sel.set(p.id,[o.id]);}
      },()=>box?.remove());
    }
  });
}

/* ===== Field properties ===== */
ObjTypes.field.panel=(o,p,lk)=>{
  const ed=(label,fn)=>ObjPanel.edit(p,label,fn),k=o.kind;
  const text=(label,val,apply,area)=>{
    const i=h(area?'textarea':'input',{class:'field'+(area?' ff-opts':''),'aria-label':label,disabled:lk||null});
    i.value=val??'';
    i.addEventListener('change',()=>apply(i.value,i));
    if(!area) i.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();i.blur();}});
    return h('label','nf-wrap ff-row',h('span','nf-l',label),i);
  };
  const check=(label,on,apply)=>{const i=h('input',{type:'checkbox',checked:!!on,disabled:lk||null});i.addEventListener('change',()=>apply(i.checked));return h('label','chk ff-chk',i,h('span',null,label));};
  const rename=(v,i)=>{
    v=v.trim();
    if(!v||v===o.name){i.value=o.name;return;}
    if(FormNames.live(v)||App.pages.some(q=>q.objs.some(x=>x.type==='field'&&x.name===v&&x.kind!==k))){toast('Another kind of field already uses that name.');i.value=o.name;return;}
    const join=sameName(v).length>0,old=o.name;
    ed(k==='radio'?'Rename group':'Rename field',()=>{
      if(k==='radio'&&!join){for(const e of sameName(old)) e.o.name=v;}
      else{o.name=v;if(join) o.value=sameName(v).find(e=>e.o!==o)?.o.value??o.value;}
    });
    for(const q of App.pages) if(q!==p) Viewer.refresh(q);
    Inspector.render();
  };
  const f=h('section','sec',h('h2',null,k==='radio'?'Radio button':'Field'),
    text(k==='radio'?'Group':'Name',o.name,rename),
    k==='radio'?text('Value of this button',o.on,v=>{v=v.trim();if(v&&v!==o.on) ed('Change value',()=>{if(o.value===o.on) for(const e of sameName(o.name)) e.o.value=v;o.on=v;});}):null,
    text('Tooltip',o.tip,v=>ed('Change tooltip',()=>{o.tip=v.trim()||undefined;})),
    h('div','ff-chks',check('Required',o.req,c=>ed('Change field',()=>{o.req=c||undefined;})),check('Read-only',o.ro,c=>ed('Change field',()=>{o.ro=c||undefined;}))));
  if(k==='text'||k==='multi'){
    f.append(text('Default value',o.value,v=>ed('Change default value',()=>{for(const e of sameName(o.name)) e.o.value=v;}),k==='multi'));
    const sz=h('select',{class:'field sel','aria-label':'Font size',disabled:lk||null},...[0,8,9,10,11,12,14,16,18,24].map(n=>h('option',{value:String(n),selected:(o.size||0)===n},n?n+' pt':'Auto')));
    sz.addEventListener('change',()=>ed('Change font size',()=>{o.size=+sz.value||undefined;}));
    f.append(h('div','op-grid',h('label','nf-wrap',h('span','nf-l','Font size'),sz),
      ObjPanel.num('Max length','',()=>o.max||0,v=>ed('Change field',()=>{o.max=Math.max(0,Math.round(v))||undefined;}),()=>1,v=>v?String(v):'None',v=>{const n=parseInt(v,10);return isNaN(n)?0:n;},lk||k==='multi').el),
      h('div','op-row',h('span','lab','Align'),seg([[0,'Left'],[1,'Center'],[2,'Right']],o.align||0,v=>ed('Change alignment',()=>{o.align=v||undefined;}))));
  }
  if(k==='check') f.append(check('Checked by default',fv(o)===o.on,c=>ed('Change default',()=>{for(const e of sameName(o.name)) e.o.value=c?o.on:'Off';})),
    text('Export value',o.on,v=>{v=v.trim();if(v&&v!==o.on) ed('Change value',()=>{if(o.value===o.on) o.value=v;o.on=v;});}));
  if(k==='radio') f.append(check('Selected by default',fv(o)===o.on,c=>ed('Change default',()=>{for(const e of sameName(o.name)) e.o.value=c?o.on:'Off';})));
  if(k==='choice'){
    f.append(text('Options, one per line',(o.opts||[]).join('\n'),v=>{const L=[...new Set(v.split('\n').map(s=>s.trim()).filter(Boolean))].slice(0,200);ed('Change options',()=>{o.opts=L;if(o.value&&!L.includes(o.value)) o.value='';});Inspector.render();},true));
    const d=h('select',{class:'field sel','aria-label':'Default choice',disabled:lk||null},h('option',{value:''},'None'),...(o.opts||[]).map(x=>h('option',{value:x,selected:x===o.value},x)));
    d.addEventListener('change',()=>ed('Change default',()=>{for(const e of sameName(o.name)) e.o.value=d.value;}));
    f.append(h('label','nf-wrap ff-row',h('span','nf-l','Default'),d));
  }
  if(k==='sig'||k==='init') f.append(h('p','op-note',k==='init'?'People add their initials here in Fill & Sign.':'People sign here in Fill & Sign.'));
  if(sameName(o.name).length>1&&k!=='radio') f.append(h('p','op-note',`${plural(sameName(o.name).length,'field')} share this name, so they share their value.`));
  const look=h('section','sec',h('h2',null,'Appearance'),
    colorRow('Border',o.bd||'',c=>ed('Change border',()=>{o.bd=c||undefined;}),lk,true),
    colorRow('Fill',o.bg||'',c=>ed('Change fill',()=>{o.bg=c||undefined;}),lk,true),
    k==='sig'||k==='init'?null:colorRow(k==='check'||k==='radio'?'Mark':'Text',o.color||'',c=>ed('Change color',()=>{o.color=c||'#000000';}),lk,false),
    k==='text'||k==='multi'||k==='choice'?h('div','op-row',h('span','lab','Font'),seg([['sans','Sans'],['serif','Serif'],['mono','Mono']],o.font||'sans',v=>ed('Change font',()=>{o.font=v==='sans'?undefined:v;}))):null);
  return h('div',null,f,look);
};
/* the status line is cleared first, so the Sign group's hint (fillsign.js) sees Fill in's message as new and leaves it, also when Fill in is chosen again while the message shows */
Actions.add({id:'formpreview',label:'Fill in',icon:'sign',run:()=>{status('');setGroup('sign');flash('Fill in your form here. Go back to Forms to keep editing it.');}});
group('forms').items=['ftext','fmulti','fcheck','fradio','fchoice','fsig','finit','|','formpreview'];
group('forms').note='';
/* The PDF's own field names. Both writers wait their turn on FormNames.q, so a rebuild (a new document) and an add (a source joined: Insert PDF, a pasted page's source) never overwrite each other; a reset makes a queued rebuild stale (gen). */
FormNames.fieldsOf=async function(s){const F=(await s.pdf.getFieldObjects())||{},o=[];for(const n in F){const ids=[];for(const x of F[n]||[]) if(x?.id&&!x.kidIds) ids.push(s.id+':'+x.id);o.push([n,ids]);}return o;};
FormNames.rebuild=function(){
  const g=this.gen;
  return this.q=this.q.then(async()=>{
    const S=new Set(),I=new Map();
    for(const s of [...App.sources.values()]){try{for(const [n,ids] of await this.fieldsOf(s)){S.add(n);if(!I.has(n)) I.set(n,[]);I.get(n).push(...ids);}}catch(e){}}
    if(g===this.gen){this.pdf=S;this.ids=I;}
  }).catch(()=>{});
};
FormNames.add=function(src){
  const g=this.gen;
  return this.q=this.q.then(async()=>{
    let L=[];
    try{L=await this.fieldsOf(src);}catch(e){}
    if(g!==this.gen||!L.length) return;
    const S=new Set(this.pdf),I=new Map(this.ids);
    for(const [n,ids] of L){S.add(n);I.set(n,[...(I.get(n)||[]),...ids]);}
    this.pdf=S;this.ids=I;
  }).catch(()=>{});
};
bus.on('doc',()=>FormNames.rebuild());
bus.on('inserted',({src})=>FormNames.add(src));
bus.on('reset',()=>{FormNames.gen++;FormNames.pdf=new Set();FormNames.ids=new Map();FormTool.radio=null;});
/* In Fill & Sign your fields are for filling: keep them out of the selection, whose box would cover them */
{
  const drop=()=>{
    if(App.group!=='sign'||!Sel.page) return;
    const keep=Sel.objs().filter(o=>o.type!=='field');
    if(keep.length!==Sel.ids.size){if(keep.length) Sel.set(Sel.page,keep.map(o=>o.id));else Sel.clear();}
  };
  bus.on('group',drop);bus.on('sel',drop);
}

/* ===== Stamps (Comment group) =====
   `stamp` objects are comments (`ann`): {kind: text|image, text, color, sub (name and date line), r2, asset}. */
const STAMPS=[['APPROVED','#2E7D32'],['FINAL','#2E7D32'],['DRAFT','#1F5FD6'],['FOR COMMENT','#1F5FD6'],['CONFIDENTIAL','#C62828'],['REJECTED','#C62828'],['NOT APPROVED','#C62828'],['VOID','#C62828']];
const STAMP_PAL=['#2E7D32','#1F5FD6','#C62828','#B26A00','#6A1B9A','#37474F','#000000'];
const subLine=()=>`${Author.get()}, ${new Date().toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'})}`;
/* Text width per point of font size, measured in Arimo (Helvetica's metrics) */
function textRatio(t,bold){
  const c=CW.ctx||(CW.ctx=document.createElement('canvas').getContext('2d'));
  c.font=`${bold?700:400} 100px Arimo,Helvetica,Arial,sans-serif`;CW.f='';
  return c.measureText(t).width/100;
}
/* Layout of a text stamp: 34 pt tall (46 with the name and date line), as wide as its text */
function stampBox(r1,r2,sub){
  const H=sub?46:34,pad=H*0.24,w=Math.max(r1*(sub?H*0.42:H*0.56),sub?r2*H*0.2:0)+2*pad;
  return {w:Math.round(w*10)/10,h:H};
}
function stampSvg(o){
  const W=o.w,H=o.h,c=esc(o.color||'#C62828'),sw=Math.max(0.8,H*0.055),two=!!o.sub,pad=H*0.24,fs=two?H*0.42:H*0.56,ss=H*0.2,f='font-family="Arimo,Helvetica,Arial,sans-serif"';
  const subLen=o.r2?Math.min(W-2*pad,o.r2*ss):0;
  return `<rect x="${sw/2}" y="${sw/2}" width="${W-sw}" height="${H-sw}" rx="${H*0.16}" fill="none" stroke="${c}" stroke-width="${sw}"/>`
    +`<text x="${W/2}" y="${two?H*0.5:H*0.69}" text-anchor="middle" ${f} font-weight="700" font-size="${fs}" fill="${c}" textLength="${W-2*pad}" lengthAdjust="spacingAndGlyphs">${esc(o.text||'')}</text>`
    +(two?`<text x="${W/2}" y="${H*0.82}" text-anchor="middle" ${f} font-size="${ss}" fill="${c}"${subLen?` textLength="${subLen}" lengthAdjust="spacingAndGlyphs"`:''}>${esc(o.sub)}</text>`:'');
}
const stampUrl=s=>'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${s.w*2}" height="${s.h*2}" viewBox="0 0 ${s.w} ${s.h}">${stampSvg(s)}</svg>`);
function stampSpec(text,color,withSub){
  const sub=withSub?subLine():'',r2=sub?textRatio(sub,false):0;
  return {kind:'text',text,color,sub:sub||undefined,r2:r2||undefined,...stampBox(textRatio(text,true),r2,!!sub)};
}
ObjTypes.stamp={
  label:o=>o?.kind==='image'?'image stamp':'stamp',
  keepAspect:()=>true,
  cmIcon:()=>'stamp',
  cmQuote:o=>o.kind==='image'?'':o.text,
  noColor:o=>o.kind==='image',
  palette:STAMP_PAL,
  make(){return h('div','ob ob-stamp');},
  paint(o,el){
    place(el,o);cmClass(el,o);opac(el,o);
    if(o.kind==='image'){
      let img=el._img;
      if(!img){img=h('img',{alt:'',draggable:'false'});el.append(img);el._img=img;}
      const u=App.assets.get(o.asset)?.url||'';
      if(img.getAttribute('src')!==u) img.src=u;
      return;
    }
    const s=svgIn(el,o.w,o.h),k=[o.text,o.sub,o.color,o.w,o.h,o.r2].join('|');
    if(s._k===k) return;
    s._k=k;s.innerHTML=stampSvg(o);
  },
  dbl:cmOpen,
  panel(o,p,lk){
    if(o.kind==='image') return o.ann?h('div',null,cmSec(o,p,lk)):null;
    const t=h('input',{class:'field',value:o.text||'','aria-label':'Stamp text',disabled:lk||null});
    t.addEventListener('change',()=>{
      const v=graphemeClip(t.value.trim(),60);
      if(!v||v===o.text){t.value=o.text;return;}
      ObjPanel.edit(p,'Change stamp text',()=>{const cx=o.x+o.w/2,b=stampBox(textRatio(v,true),o.r2||0,!!o.sub);o.text=v;o.w=b.w*o.h/b.h;o.x=cx-o.w/2;});
    });
    t.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();t.blur();}});
    const sub=h('input',{type:'checkbox',checked:!!o.sub,disabled:lk||null});
    sub.addEventListener('change',()=>ObjPanel.edit(p,'Change stamp',()=>{if(sub.checked){o.sub=subLine();o.r2=textRatio(o.sub,false);}else{delete o.sub;delete o.r2;}}));
    return h('div',null,h('section','sec',h('h2',null,'Stamp'),h('label','nf-wrap ff-row',h('span','nf-l','Text'),t),
      colorRow('Color',o.color||'',c=>ObjPanel.edit(p,'Change color',()=>{o.color=c||'#C62828';}),lk,false,STAMP_PAL),
      h('label','chk ff-chk',sub,h('span',null,'Your name and the date'))),o.ann?cmSec(o,p,lk):null);
  }
};
/* Image stamps you've used are kept on this device (Prefs `stamps`, small copies) */
const SavedStamps={
  list(){return (Prefs.get('stamps',[])||[]).filter(s=>s&&s.url);},
  add(s){const L=this.list().filter(x=>x.url!==s.url);L.push(s);while(L.length>6) L.shift();if(!Prefs.set('stamps',L)){toast('This stamp is too large to keep on this device.');return false;}return true;},
  remove(url){Prefs.set('stamps',this.list().filter(x=>x.url!==url));}
};
function dataUrlAsset(url,name,w,hh){
  const png=url.startsWith('data:image/png'),bin=atob(url.split(',')[1]||''),bytes=new Uint8Array(bin.length);
  for(let i=0;i<bin.length;i++) bytes[i]=bin.charCodeAt(i);
  return Img.wrap({name,dpi:0,date:0,notes:[],kind:png?'png':'jpeg',bytes,rw:w,rh:hh,orient:1,alpha:png});
}
async function pickStampImage(){
  const [f]=await pickImages(false);
  if(!f) return null;
  let a;
  try{a=await Img.load(f);}catch(e){toast(e.message||'That image couldn’t be read.',{kind:'err'});return null;}
  try{
    const d=await decodeImg(a.blob);
    try{
      const k=Math.min(1,600/Math.max(d.img.naturalWidth,d.img.naturalHeight)),c=document.createElement('canvas');
      c.width=Math.max(1,Math.round(d.img.naturalWidth*k));c.height=Math.max(1,Math.round(d.img.naturalHeight*k));
      c.getContext('2d').drawImage(d.img,0,0,c.width,c.height);
      const url=c.toDataURL(a.alpha?'image/png':'image/jpeg',0.9);
      if(url.length<500000) SavedStamps.add({url,w:c.width,h:c.height,name:a.name});
      c.width=c.height=0;
    }finally{URL.revokeObjectURL(d.url);}
  }catch(e){}
  return {kind:'image',a};
}
const StampTool={
  spec:null,ghost:null,
  enter(){document.fonts?.load('700 20px Arimo').catch(()=>{});this.spec=null;this.picker();},
  picker(){
    const withSub=h('input',{type:'checkbox',checked:Prefs.get('stampSub',true)!==false});
    withSub.addEventListener('change',()=>Prefs.set('stampSub',withSub.checked));
    const go=s=>{Pop.close();this.use(s);};
    const box=h('div','stamp-pick',
      ...STAMPS.map(([t,c])=>h('button',{type:'button',class:'st-it',title:cap(t.toLowerCase()),'aria-label':cap(t.toLowerCase())+' stamp',onclick:()=>go(stampSpec(t,c,withSub.checked))},h('img',{src:stampUrl(stampSpec(t,c,false)),alt:''}))),
      h('label','chk st-wide',withSub,h('span',null,'Add my name and the date')),
      h('button',{type:'button',class:'btn sm st-wide',html:icon('textbox','i s')+'<span>Custom text…</span>',onclick:async()=>{
        Pop.close();
        const t=await Dialog.prompt({title:'Custom stamp',label:'Stamp text',value:'',ok:'Use'});
        if(t?.trim()) this.use(stampSpec(graphemeClip(t.trim(),60),'#C62828',withSub.checked));
      }}),
      ...SavedStamps.list().map(s=>h('div','st-saved st-wide',
        h('button',{type:'button',class:'st-it',title:'Use this image stamp',onclick:async()=>{Pop.close();this.use({kind:'image',a:await dataUrlAsset(s.url,s.name||'Stamp.png',s.w,s.h)});}},h('img',{src:s.url,alt:'Saved image stamp'})),
        h('button',{type:'button',class:'ib sm',title:'Remove from this device','aria-label':'Remove saved stamp',html:icon('trash','i s'),onclick:e=>{SavedStamps.remove(s.url);e.currentTarget.closest('.st-saved').remove();}}))),
      h('button',{type:'button',class:'btn sm st-wide',html:icon('image','i s')+'<span>Image stamp…</span>',onclick:async()=>{Pop.close();const s=await pickStampImage();if(s) this.use(s);}}));
    Pop.open(stripBtn('stamp')||$('#strip'),box);
    status('Choose a stamp, then click where it goes.');
  },
  use(s){
    if(App.tool!=='stamp'){if(s.a) Img.discard(s.a);return;}
    if(this.spec?.a&&this.spec.a!==s.a) Img.discard(this.spec.a);
    this.spec=s;
    if(!this.ghost){this.ghost=h('div','place-ghost',h('img',{alt:''}));document.body.append(this.ghost);}
    this.ghost.firstChild.src=s.kind==='image'?s.a.url:stampUrl(s);
    status('Click where the stamp goes. Esc cancels.');
  },
  size(s){if(s.kind==='image'){const H=60,k=H/(s.a.h||1);return {w:s.a.w*k,h:H};}return {w:s.w,h:s.h};},
  hover(e){
    if(!this.spec) return;
    const hit=pageAtPoint(e.clientX,e.clientY);
    if(!hit){this.ghost.style.display='none';return;}
    const s=this.size(this.spec),W=s.w*App.z,H=s.h*App.z;
    Object.assign(this.ghost.style,{display:'block',left:e.clientX-W/2+'px',top:e.clientY-H/2+'px',width:W+'px',height:H+'px'});
  },
  down(e,hit){
    if(e.button!==0||!hit) return;
    e.preventDefault();
    if(!this.spec){this.picker();return;}
    const s=this.spec,{w,h:hh}=this.size(s),p=hit.p,R=rotOf(p);
    const o={id:uid('o'),type:'stamp',kind:s.kind,x:hit.x-w/2,y:hit.y-hh/2,w,h:hh,rot:R?360-R:0,ann:mkAnn()};
    if(s.kind==='image') o.asset=Img.adopt(s.a);
    else Object.assign(o,{text:s.text,color:s.color,...(s.sub?{sub:s.sub,r2:s.r2}:{})});
    this.spec=null;this.ghost.style.display='none';
    History.push('Add stamp');
    p.objs.push(o);markDirty();Viewer.refresh(p);
    setTool('select');Sel.set(p.id,[o.id]);
  },
  stop(){if(this.spec?.a&&!App.assets.has(this.spec.a.id)) Img.discard(this.spec.a);this.spec=null;if(this.ghost) this.ghost.style.display='none';Pop.close();status('');}
};
Tools.add({id:'stamp',label:'Stamp',icon:'stamp',key:'m',
  enter(){StampTool.enter();},leave(){StampTool.stop();},hover(e){StampTool.hover(e);},down(e,hit){StampTool.down(e,hit);}});
{
  const C=group('comment').items;
  C.splice(C.indexOf('note')+1,0,'stamp');
}

/* ===== Stage 7 part 4's fix (user request): with a field tool, a see-through field follows the pointer where a click
   would put it (checkboxes and radio buttons centred on it, the others with their corner there) ===== */
const FormGhost={
  el:null,
  show(e,K,small,kind){
    const hit=e.buttons?null:pageAtPoint(e.clientX,e.clientY);
    if(!hit){this.hide();return;}
    const [dw,dh]=K[3];/* the field is made upright whatever the page's turn, so the preview is not swapped */
    const W=dw*App.z,H=dh*App.z;
    if(!this.el){this.el=h('div','place-ghost form-ghost');document.body.append(this.el);}
    this.el.className='place-ghost form-ghost fg-'+kind;
    this.el.textContent=small?'':K[0];
    Object.assign(this.el.style,{display:'flex',left:(small?e.clientX-W/2:e.clientX)+'px',top:(small?e.clientY-H/2:e.clientY)+'px',width:W+'px',height:H+'px',fontSize:Math.max(9,Math.min(13,11*App.z))+'px'});
  },
  hide(){if(this.el) this.el.style.display='none';}
};
Boot.push(()=>$('#desk')?.addEventListener('pointerleave',()=>FormGhost.hide()));
