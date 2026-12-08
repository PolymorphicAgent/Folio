/* ===== Tool options: the popover a tool opens when it is chosen again (Pen, shapes, lines, Highlight; the Eraser registers its own in eraser.js) ===== */
/* Each tool declares a spec: {title, sample, style, controls[]}. `style` names the CmStyle kind the controls read and write
   (or give read() and write(patch) for another store). A control is
     {type:'color', key, label, pal, none, needs}   swatches and a custom color; `needs` is the key that must stay set when this one is None
     {type:'range', key, label, min, max, step, unit, presets, pct}   a slider with a readout; `pct` stores 0 to 1 and shows 0 to 100
     {type:'switch', label, text, get(), set(v)}   one checkbox for a setting kept elsewhere (Prefs); it follows the 'prefs' bus event
     {type:'choice', key, label, options:[[value,label]...], note}   a row of exclusive buttons; `note` is a line of text right under them
   `sample` is optional: without it there is no preview (the Eraser's options have none) and the focus goes to the first control.
   The popover also follows its own style's 'cmstyle' event, so a key that changes the style ([ and ]) shows in it.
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
  /* The preview is a canvas (a browser that forces dark pages never recolors a canvas, as with the PDF pages); the box stays white in every theme.
     data-w is the stroke's on-screen width, data-op the opacity, data-col the color, for the checks. */
  draw(cv,spec,st){
    const dpr=window.devicePixelRatio||1,W=224,H=56;
    if(cv.width!==Math.round(W*dpr)){cv.width=Math.round(W*dpr);cv.height=Math.round(H*dpr);}
    const z=App.z||1,w=clamp((st.sw!=null?st.sw:2)*z,0.5,36),op=st.opacity==null?1:st.opacity,sk=spec.sample;
    const col=st.color||st.stroke||'#000000';
    cv.dataset.w=String(+w.toFixed(2));cv.dataset.op=String(op);cv.dataset.col=col;
    const m=cv.getContext('2d');
    m.setTransform(dpr,0,0,dpr,0,0);m.globalAlpha=1;m.clearRect(0,0,W,H);m.fillStyle='#ffffff';m.fillRect(0,0,W,H);
    /* The sample is drawn opaque on a scratch canvas and faded once, as the page fades a whole object (outline over fill, arrow shaft over head); Highlight is one fill and draws directly */
    let off=null,c=m;
    if(sk!=='hl'){off=document.createElement('canvas');off.width=cv.width;off.height=cv.height;c=off.getContext('2d');c.setTransform(dpr,0,0,dpr,0,0);}
    else c.globalAlpha=op;
    c.lineWidth=w;c.lineCap='round';c.lineJoin='round';c.strokeStyle=col;c.fillStyle=col;
    if(sk==='ink'){
      c.stroke(new Path2D('M14 40 C 40 6, 66 6, 86 30 S 140 54, 162 26 S 200 12, 212 26'));
    }else if(sk==='rect'||sk==='ellipse'){
      c.lineJoin='miter';
      const path=new Path2D();
      if(sk==='rect') path.rect(40,12,144,34);else path.ellipse(112,29,72,17,0,0,Math.PI*2);
      if(st.fill){c.fillStyle=st.fill;c.fill(path);}
      if(st.stroke){c.strokeStyle=st.stroke;c.stroke(path);}
    }else if(sk==='line'||sk==='arrow'){
      const hl=Math.min(18,6+w*2.2);
      c.lineCap=sk==='arrow'?'butt':'round';
      c.beginPath();c.moveTo(18,42);c.lineTo(206,16);c.stroke();
      if(sk==='arrow'){const a=Math.atan2(-26,188),x=206,y=16,b=0.5;
        c.lineJoin='miter';c.beginPath();c.moveTo(x-hl*Math.cos(a-b),y-hl*Math.sin(a-b));c.lineTo(x,y);c.lineTo(x-hl*Math.cos(a+b),y-hl*Math.sin(a+b));c.stroke();}
    }else if(sk==='hl'){
      c.fillRect(22,14,180,28);
      c.globalAlpha=1;c.fillStyle='#222222';c.font='15px sans-serif';c.textAlign='center';c.fillText('Highlighted text',112,34);/* the opacity is the color's only */
      cv.removeAttribute('data-w');
    }
    if(off){m.setTransform(1,0,0,1,0,0);m.globalAlpha=op;m.drawImage(off,0,0);m.globalAlpha=1;}
  },
  open(id,anchor){
    const spec=this.specs[id];
    if(!spec||!anchor) return;
    const read=spec.read||(()=>CmStyle.get(spec.style)),write=spec.write||(patch=>CmStyle.save(spec.style,patch));
    const cv=spec.sample?h('canvas',{class:'to-cv','aria-hidden':'true'}):null,prev=cv?h('div',{class:'to-prev','data-sample':spec.sample},cv):null,upd=[];
    const refresh=()=>{const st=read();if(cv) this.draw(cv,spec,st);for(const f of upd) f(st);};
    const set=(k,v)=>{write({[k]:v});refresh();};
    const rows=[];
    for(const c of spec.controls){
      const lab=h('div','to-lab',c.label);
      if(c.type==='color'){
        const g=swatchGrid(read()[c.key],v=>set(c.key,v),v=>set(c.key,v),c.none,c.pal||PALETTE);
        g.el.dataset.key=c.key;
        {const sg=g.el.querySelector('.sw-grid');if([6,11].includes(sg.children.length)) sg.classList.add('six');}/* 6 in one row, 11 as 6 + 5 */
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
        const nid=c.note?'to-note-'+id+'-'+c.key:null,grp=h('div',{class:'to-choice',role:'group','aria-label':c.label,'aria-describedby':nid},...bs);
        rows.push(h('section',{class:'to-sec','aria-label':c.label},lab,grp,c.note?h('div',{class:'to-note',id:nid},c.note):null));
      }
    }
    const el=h('div',{class:'to-box','data-tool':id},h('div','to-title',spec.title),...[prev,...rows].filter(Boolean));
    refresh();
    const t=Tools.get(id);
    /* the tool's key closes the options from inside them too (the global key handler skips inputs) */
    el.addEventListener('keydown',e=>{
      if(t?.key&&e.key.toLowerCase()===t.key&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&e.target.type!=='color'){e.preventDefault();this.close();anchor.focus?.();}
    });
    Pop.open(anchor,el,'to-pop',{exempt:!anchor.matches('.more')});/* a press on More counts as outside and closes them before More's menu opens; the Menu.open wrapper below covers the keyboard */
    this.cur={id,el:Pop.cur.el,anchor,refresh,style:spec.style};
    /* the focus goes on the chosen swatch of the first color row, so the focus ring and the chosen ring sit on one swatch */
    const fg=el.querySelector('.sw-grid');
    if(fg) (fg.querySelector('.sw.on:not(:disabled)')||fg.querySelector('.sw:not(:disabled)'))?.focus({preventScroll:true});
    else el.querySelector('button:not(:disabled),input:not(:disabled)')?.focus({preventScroll:true});
  }
};
/* More's menu opening for the options' anchor closes them, whatever the input (a key press makes no pointerdown) */
{
  const open0=Menu.open;
  Menu.open=function(at,...a){
    if(ToolOpts.cur&&at===ToolOpts.cur.anchor) ToolOpts.close();
    return open0.call(this,at,...a);
  };
}
for(const ev of ['group','doc']) bus.on(ev,()=>ToolOpts.close());
bus.on('prefs',()=>{if(ToolOpts.isOpen()) ToolOpts.cur.refresh();});
bus.on('cmstyle',k=>{if(ToolOpts.isOpen()&&ToolOpts.cur.style===k) ToolOpts.cur.refresh();});
/* the preview's thickness follows the zoom */
bus.on('zoom',()=>{if(ToolOpts.isOpen()) requestAnimationFrame(()=>{if(ToolOpts.isOpen()) ToolOpts.cur.refresh();});});
/* the popover doesn't follow a resized window: it closes */
window.addEventListener('resize',()=>ToolOpts.close());
bus.on('tool',id=>{if(ToolOpts.cur&&ToolOpts.cur.id!==id) ToolOpts.close();});
{
  /* a strip rebuild that disconnects the anchor closes the options */
  const gone=()=>{const a=ToolOpts.cur?.anchor;if(a&&(!a.isConnected||a.getClientRects().length===0)) ToolOpts.close();};/* also an anchor shed into More (display:none, no rects) */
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
