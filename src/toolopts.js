/* ===== Tool options: the popover a tool opens when it is chosen again (Pen, shapes, lines, Highlight; the Eraser later) ===== */
/* Each tool declares a spec: {title, sample, style, controls[]}. `style` names the CmStyle kind the controls read and write
   (or give read() and write(patch) for another store). A control is
     {type:'color', key, label, pal, none, needs}   swatches and a custom color; `needs` is the key that must stay set when this one is None
     {type:'range', key, label, min, max, step, unit, presets, pct}   a slider with a readout; `pct` stores 0 to 1 and shows 0 to 100
     {type:'switch', label, text, get(), set(v)}   one checkbox for a setting kept elsewhere (Prefs); it follows the 'prefs' bus event
     {type:'choice', key, label, options:[[value,label]...]}   a row of exclusive buttons
   A change applies at once to the store (the next item drawn) and the preview; nothing already drawn changes. */
const ToolOpts={
  specs:{},cur:null,
  add(id,spec){
    this.specs[id]=spec;
    const t=Tools.get(id);
    if(t) t.again=anchor=>this.toggle(id,anchor);
  },
  isOpen(id){return !!(this.cur&&this.cur.el.isConnected&&(id==null||this.cur.id===id));},
  close(){if(this.cur){const c=this.cur;this.cur=null;if(Pop.cur?.el===c.el) Pop.close();}},
  toggle(id,anchor){
    if(this.isOpen(id)){this.close();return;}
    this.open(id,anchor);
  },
  preview(spec,st){
    const z=App.z||1,w=clamp((st.sw!=null?st.sw:2)*z,0.5,36),op=st.opacity==null?1:st.opacity,sk=spec.sample;
    const col=st.color||st.stroke||'#000000',e=esc;
    let g='';
    if(sk==='ink') g=`<path d="M14 40 C 40 6, 66 6, 86 30 S 140 54, 162 26 S 200 12, 212 26" fill="none" stroke="${e(col)}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
    else if(sk==='rect'||sk==='ellipse'){
      const f=st.fill?e(st.fill):'none',s=st.stroke?`stroke="${e(st.stroke)}" stroke-width="${w}"`:'';
      g=sk==='rect'?`<rect x="40" y="12" width="144" height="34" fill="${f}" ${s} stroke-linejoin="miter"/>`:`<ellipse cx="112" cy="29" rx="72" ry="17" fill="${f}" ${s}/>`;
    }else if(sk==='line'||sk==='arrow'){
      const hl=Math.min(18,6+w*2.2);
      g=`<line x1="18" y1="42" x2="206" y2="16" stroke="${e(col)}" stroke-width="${w}" stroke-linecap="${sk==='arrow'?'butt':'round'}"/>`;
      if(sk==='arrow'){const a=Math.atan2(-26,188),x=206,y=16,b=0.5;
        g+=`<polyline points="${x-hl*Math.cos(a-b)},${y-hl*Math.sin(a-b)} ${x},${y} ${x-hl*Math.cos(a+b)},${y-hl*Math.sin(a+b)}" fill="none" stroke="${e(col)}" stroke-width="${w}" stroke-linejoin="miter"/>`;}
    }else if(sk==='hl'){
      g=`<rect x="22" y="14" width="180" height="28" rx="2" fill="${e(col)}" opacity="${op}"/><text x="112" y="34" text-anchor="middle" font-size="15" style="fill:#222;font-family:sans-serif">Highlighted text</text>`;
      return `<svg viewBox="0 0 224 56" aria-hidden="true">${g}</svg>`;
    }
    return `<svg viewBox="0 0 224 56" aria-hidden="true" data-w="${+w.toFixed(2)}"><g opacity="${op}">${g}</g></svg>`;
  },
  open(id,anchor){
    const spec=this.specs[id];
    if(!spec||!anchor) return;
    const read=spec.read||(()=>CmStyle.get(spec.style)),write=spec.write||(patch=>CmStyle.save(spec.style,patch));
    const prev=h('div',{class:'to-prev','data-sample':spec.sample}),upd=[];
    const refresh=()=>{const st=read();prev.innerHTML=this.preview(spec,st);for(const f of upd) f(st);};
    const set=(k,v)=>{write({[k]:v});refresh();};
    const rows=[];
    for(const c of spec.controls){
      const lab=h('div','to-lab',c.label);
      if(c.type==='color'){
        const g=swatchGrid(read()[c.key],v=>set(c.key,v),v=>set(c.key,v),c.none,c.pal||PALETTE);
        g.el.dataset.key=c.key;
        upd.push(st=>{g.mark(st[c.key]);if(c.needs) g.noneOff(!st[c.needs]);});
        rows.push(h('section',{class:'to-sec','aria-label':c.label},lab,g.el));
      }else if(c.type==='range'){
        const k=c.pct?100:1,out=h('span','to-out'),
          rng=h('input',{type:'range',class:'range','data-key':c.key,min:String(c.min*k),max:String(c.max*k),step:String(c.step*k),'aria-label':c.label});
        const fmt=v=>c.pct?Math.round(v*100)+'%':v+(c.unit||'');
        rng.addEventListener('input',()=>set(c.key,c.pct?+rng.value/100:+rng.value));
        const pre=c.presets?h('div',{class:'to-pre',role:'group','aria-label':c.label+' presets'},...c.presets.map(v=>h('button',{type:'button','data-v':String(v),
          title:fmt(v),'aria-label':fmt(v),onclick:()=>set(c.key,v)},h('i',{style:{height:Math.max(1,v*14/Math.max(...c.presets))+'px'}})))):null;
        upd.push(st=>{const v=st[c.key]==null?c.max:st[c.key];rng.value=String(v*k);out.textContent=fmt(v);
          if(pre) for(const b of pre.children) b.setAttribute('aria-pressed',String(+b.dataset.v===v));});
        rows.push(h('section',{class:'to-sec','aria-label':c.label},h('div','to-head',lab,out),rng,pre));
      }else if(c.type==='switch'){
        const i=h('input',{type:'checkbox','aria-label':c.label});
        i.addEventListener('change',()=>{c.set(i.checked);});
        upd.push(()=>{i.checked=!!c.get();});
        rows.push(h('section',{class:'to-sec','aria-label':c.label},h('label','chk',i,h('span',null,c.text||c.label))));
      }else if(c.type==='choice'){
        const bs=c.options.map(([v,t])=>h('button',{type:'button',class:'btn sm','data-v':String(v),onclick:()=>set(c.key,v)},t));
        upd.push(st=>{for(const b of bs) b.setAttribute('aria-pressed',String(b.dataset.v===String(st[c.key])));});
        rows.push(h('section',{class:'to-sec','aria-label':c.label},lab,h('div','to-choice',...bs)));
      }
    }
    const el=h('div',{class:'to-box','data-tool':id},h('div','to-title',spec.title),prev,...rows);
    refresh();
    const t=Tools.get(id);
    /* the tool's key closes the options from inside them too (the global key handler skips inputs) */
    el.addEventListener('keydown',e=>{
      if(t?.key&&e.key.toLowerCase()===t.key&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&e.target.type!=='color'){e.preventDefault();this.close();anchor.focus?.();}
    });
    Pop.open(anchor,el,'to-pop');
    this.cur={id,el:Pop.cur.el,anchor,refresh};
  }
};
for(const ev of ['group','doc']) bus.on(ev,()=>ToolOpts.close());
bus.on('prefs',()=>{if(ToolOpts.isOpen()) ToolOpts.cur.refresh();});
bus.on('tool',id=>{if(ToolOpts.cur&&ToolOpts.cur.id!==id) ToolOpts.close();});
{
  /* a strip rebuild that disconnects the anchor closes the options */
  const gone=()=>{if(ToolOpts.cur&&!ToolOpts.cur.anchor.isConnected) ToolOpts.close();};
  const rs0=renderStrip;
  renderStrip=function(...a){const r=rs0.apply(this,a);gone();return r;};
  const fit0=StripFit.fit;
  StripFit.fit=function(...a){const r=fit0.apply(this,a);gone();return r;};
}
const OPA={type:'range',key:'opacity',label:'Opacity',min:0,max:1,step:0.01,pct:true};
ToolOpts.add('pen',{title:'Pen',sample:'ink',style:'ink',controls:[
  {type:'color',key:'color',label:'Color'},
  {type:'range',key:'sw',label:'Thickness',min:0.5,max:24,step:0.5,unit:' pt',presets:[1,2,4,8,16]},OPA,
  {type:'switch',label:'Draw with a stylus only',text:'Draw with a stylus only',get:()=>Pen.only(),set:v=>Pen.setOnly(v)}]});
for(const id of ['rect','ellipse']) ToolOpts.add(id,{title:'Shapes',sample:id,style:'shape',controls:[
  {type:'color',key:'stroke',label:'Outline',none:true,needs:'fill'},
  {type:'color',key:'fill',label:'Fill',none:true,needs:'stroke'},
  {type:'range',key:'sw',label:'Thickness',min:0.5,max:12,step:0.5,unit:' pt',presets:[1,2,4,8]},OPA]});
for(const id of ['line','arrow']) ToolOpts.add(id,{title:id==='line'?'Line':'Arrow',sample:id,style:'line',controls:[
  {type:'color',key:'color',label:'Color'},
  {type:'range',key:'sw',label:'Thickness',min:0.5,max:12,step:0.5,unit:' pt',presets:[1,2,4,8]},OPA]});
ToolOpts.add('highlight',{title:'Highlight',sample:'hl',style:'hl',controls:[
  {type:'color',key:'color',label:'Color',pal:HLP},OPA]});
