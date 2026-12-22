
/* ===== Stage 2a part 2: object properties, align & distribute =====
   Positions and alignment use the page as the user sees it (after page rotation). */
function toDisp(p,x,y){
  const c=cropOf(p),d=dispSize(p),[rx,ry]=rotVec(x-c.x-c.w/2,y-c.y-c.h/2,rotOf(p));
  return {x:rx+d.w/2,y:ry+d.h/2};
}
function dispAABB(o,p){
  const b=objAABB(o),q=[[b.x,b.y],[b.x+b.w,b.y],[b.x,b.y+b.h],[b.x+b.w,b.y+b.h]].map(([x,y])=>toDisp(p,x,y));
  const xs=q.map(a=>a.x),ys=q.map(a=>a.y),x=Math.min(...xs),y=Math.min(...ys);
  return {x,y,w:Math.max(...xs)-x,h:Math.max(...ys)-y};
}
function moveDisp(o,p,dx,dy){const [nx,ny]=rotVec(dx,dy,-rotOf(p));o.x+=nx;o.y+=ny;}
function alignSel(mode){
  const p=Sel.p,items=Sel.objs().filter(movable);
  if(!p||!items.length) return;
  const B=items.map(o=>dispAABB(o,p));
  let R;
  if(items.length===1){const d=dispSize(p);R={x:0,y:0,w:d.w,h:d.h};}
  else{const x=Math.min(...B.map(b=>b.x)),y=Math.min(...B.map(b=>b.y));R={x,y,w:Math.max(...B.map(b=>b.x+b.w))-x,h:Math.max(...B.map(b=>b.y+b.h))-y};}
  History.push(items.length===1?'Align to page':'Align');
  items.forEach((o,i)=>{
    const b=B[i],dx={l:R.x-b.x,c:R.x+R.w/2-(b.x+b.w/2),r:R.x+R.w-(b.x+b.w)}[mode]||0,dy={t:R.y-b.y,m:R.y+R.h/2-(b.y+b.h/2),b:R.y+R.h-(b.y+b.h)}[mode]||0;
    moveDisp(o,p,dx,dy);
  });
  objsChanged(p);
}
function distribute(axis){
  const p=Sel.p,items=Sel.objs().filter(movable);
  if(!p||items.length<3) return;
  const H=axis==='h',L=items.map(o=>({o,b:dispAABB(o,p)})).sort((a,b)=>H?a.b.x-b.b.x:a.b.y-b.b.y);
  const first=L[0].b,last=L[L.length-1].b,span=H?last.x+last.w-first.x:last.y+last.h-first.y;
  const gap=(span-L.reduce((s,e)=>s+(H?e.b.w:e.b.h),0))/(L.length-1);
  History.push('Distribute');
  let pos=H?first.x:first.y;
  for(const e of L){
    const d=pos-(H?e.b.x:e.b.y);
    moveDisp(e.o,p,H?d:0,H?0:d);
    pos+=(H?e.b.w:e.b.h)+gap;
  }
  objsChanged(p);
}
/* Accepts "2", "2.5in", "50 mm", "3cm", "144pt", "200px"; plain numbers use the current unit */
function parseLen(s){
  const m=String(s).trim().replace(',','.').match(/^(-?\d*\.?\d+)\s*(in|"|mm|cm|pt|px)?$/i);
  if(!m) return null;
  const v=parseFloat(m[1]),u=(m[2]||Units.u).toLowerCase();
  return u==='in'||u==='"'?v*72:u==='mm'?v/25.4*72:u==='cm'?v/2.54*72:u==='px'?v*0.75:v;
}
const lenStep=()=>Units.u==='in'?7.2:Units.u==='mm'?72/25.4:1;
const parseNum=s=>{const n=parseFloat(String(s).replace(',','.'));return isFinite(n)?n:null;};
function ppiOf(o){
  const a=App.assets.get(o.asset);
  if(!a) return 0;
  const c=o.crop||{w:1,h:1};
  return Math.min(a.w*c.w/(o.w/72),a.h*c.h/(o.h/72));
}

const ObjPanel={
  keep:Prefs.get('keepAspect',true),fields:[],ppi:null,ppiObj:null,ops:[],
  get(){
    const items=Sel.objs(),p=Sel.p;
    if(!items.length||!p) return null;
    this.fields=[];this.ppi=null;this.ppiObj=null;this.ops=[];
    return items.length===1?this.single(items[0],p):this.multi(items,p);
  },
  edit(p,label,fn){History.push(label,{merge:true});fn();objsChanged(p);},
  num(label,unit,get,set,step,fmt,parse,dis){
    const inp=h('input',{class:'field nf',inputmode:'decimal',autocomplete:'off',spellcheck:'false','aria-label':label,disabled:dis||null});
    const f={el:h('label','nf-wrap',h('span','nf-l',label),h('span','nf-box',inp,h('span','nf-u',unit))),
      show:()=>{if(document.activeElement!==inp) inp.value=fmt(get());}};
    const commit=()=>{const v=parse(inp.value);if(v!=null&&isFinite(v)&&Math.abs(v-get())>1e-9) set(v);inp.value=fmt(get());};
    inp.addEventListener('change',commit);
    inp.addEventListener('focus',()=>inp.select());
    inp.addEventListener('keydown',e=>{
      if(e.key==='Enter'){e.preventDefault();commit();inp.select();}
      else if(e.key==='Escape'){e.preventDefault();e.stopPropagation();inp.value=fmt(get());inp.blur();}
      else if(e.key==='ArrowUp'||e.key==='ArrowDown'){
        e.preventDefault();
        set((parse(inp.value)??get())+(e.key==='ArrowUp'?1:-1)*step()*(e.shiftKey?10:1));
        inp.value=fmt(get());
      }
    });
    f.show();this.fields.push(f);
    return f;
  },
  head(title,items){
    const lk=items.every(o=>o.locked);
    return h('div','op-head',h('h2',null,title),h('button',{type:'button',class:'ib sm','aria-pressed':String(lk),title:lk?'Unlock':'Lock','aria-label':lk?'Unlock':'Lock',html:icon(lk?'lock':'unlock','i s'),onclick:toggleLock}));
  },
  resize(o,p,axis,val){
    val=Math.max(1,val);
    const b0=dispAABB(o,p),cx=o.x+o.w/2,cy=o.y+o.h/2;
    if(axis==='w'){if(this.keep) o.h*=val/o.w;o.w=val;}else{if(this.keep) o.w*=val/o.h;o.h=val;}
    o.x=cx-o.w/2;o.y=cy-o.h/2;
    const b1=dispAABB(o,p);
    moveDisp(o,p,b0.x-b1.x,b0.y-b1.y);
  },
  single(o,p){
    const a=o.type==='image'?App.assets.get(o.asset):null,lk=!!o.locked,F=v=>Units.fmt(v),T=ObjTypes[o.type]||{};
    if(T.geo) return h('div','objp',T.geo(o,p,lk),T.panel?.(o,p,lk)||null,T.fixed?null:this.alignSec([o],lk),this.arrangeSec(lk));
    const fx=this.num('X',Units.u,()=>dispAABB(o,p).x,v=>this.edit(p,'Move',()=>moveDisp(o,p,v-dispAABB(o,p).x,0)),lenStep,F,parseLen,lk);
    const fy=this.num('Y',Units.u,()=>dispAABB(o,p).y,v=>this.edit(p,'Move',()=>moveDisp(o,p,0,v-dispAABB(o,p).y)),lenStep,F,parseLen,lk);
    const fw=this.num('Width',Units.u,()=>o.w,v=>{if(v>0) this.edit(p,'Resize',()=>T.setW?T.setW(o,p,v):this.resize(o,p,'w',v));},lenStep,F,parseLen,lk);
    const fh=this.num('Height',Units.u,()=>o.h,v=>{if(v>0) this.edit(p,'Resize',()=>this.resize(o,p,'h',v));},lenStep,F,parseLen,lk||T.autoH);
    const fr=this.num('Rotation','°',()=>normDeg((o.rot||0)+rotOf(p)),v=>this.edit(p,'Rotate',()=>{o.rot=normDeg(v-rotOf(p));}),()=>1,v=>String(Math.round(v*10)/10),parseNum,lk);
    const chain=h('button',{type:'button',class:'ib sm chain','aria-pressed':String(this.keep),title:'Keep proportions','aria-label':'Keep proportions',html:icon(this.keep?'link':'unlink','i s')});
    if(T.autoH) chain.style.visibility='hidden';
    chain.addEventListener('click',()=>{this.keep=!this.keep;Prefs.set('keepAspect',this.keep);chain.setAttribute('aria-pressed',String(this.keep));chain.innerHTML=icon(this.keep?'link':'unlink','i s');});
    const ib=(ic,label,fn)=>h('button',{type:'button',class:'ib sm',title:label,'aria-label':label,disabled:lk||null,html:icon(ic,'i s'),onclick:fn});
    const geo=h('section','sec',this.head(cap(objLabel(o)),[o]),
      h('div','op-grid',fx.el,fy.el),
      h('div','op-grid wh',fw.el,chain,fh.el),
      h('div','op-grid rot',fr.el,h('div','op-btns',ib('rotL','Rotate 90° left',()=>rotSel(-90)),ib('rotR','Rotate 90° right',()=>rotSel(90)))));
    return h('div','objp',geo,a?this.imageSec(o,p,a,lk):null,T.panel?.(o,p,lk)||null,this.alignSec([o],lk),this.arrangeSec(lk));
  },
  multi(items,p){
    const lk=items.every(o=>o.locked),imgs=items.filter(o=>o.type==='image');
    const s=h('section','sec',this.head(`${items.length} objects`,items));
    if(imgs.length===items.length) s.append(this.opacityRow(imgs,p,lk));
    return h('div','objp',s,this.alignSec(items,lk),this.arrangeSec(lk));
  },
  opacityRow(list,p,lk){
    const pct=h('span','op-pct'),rng=h('input',{type:'range',class:'range',min:'0',max:'100',step:'1','aria-label':'Opacity',disabled:lk||null});
    const show=()=>{const v=Math.round((list[0].opacity??1)*100);rng.value=v;pct.textContent=v+'%';};
    rng.addEventListener('input',()=>{
      /* read first: the push can end a Crop, whose geom update resets this slider to the old opacity */
      const s=rng.value,v=+s/100;
      History.push('Change opacity',{merge:true});
      for(const o of list){if(o.locked) continue;if(v>=1) delete o.opacity;else o.opacity=v;}
      pct.textContent=s+'%';objsChanged(p);
    });
    show();this.ops.push(show);
    return h('div','op-row',h('span','lab','Opacity'),rng,pct);
  },
  imageSec(o,p,a,lk){
    const b=(ic,label,fn)=>h('button',{type:'button',class:'btn sm',disabled:lk||null,html:icon(ic,'i s')+`<span>${esc(label)}</span>`,onclick:fn});
    const s=h('section','sec',h('h2',null,'Image'),this.opacityRow([o],p,lk),
      h('div','op-row',b('crop','Crop',()=>Crop.start()),o.crop?b('x','Reset crop',resetCrop):null,b('replace','Replace',replaceImage)),
      h('div','op-row',b('flipH','Flip horizontal',()=>flipSel('h')),b('flipV','Flip vertical',()=>flipSel('v'))));
    this.ppi=h('div','ppi');this.ppiObj=o;this.updPpi();
    const dl=h('dl','kv');
    for(const [k,v] of [['File',a.name],['Pixels',fmtPx(a.w,a.h)],['Format',`${a.kind==='png'?'PNG':'JPEG'}, ${fmtBytes(a.size)}`]]) dl.append(h('dt',null,k),h('dd',null,v));
    s.append(this.ppi,dl);
    if(a.note) s.append(h('p','op-note',a.note));
    return s;
  },
  updPpi(){
    const o=this.ppiObj;
    if(!this.ppi||!o) return;
    const v=Math.round(ppiOf(o)),low=v<150;
    this.ppi.className='ppi'+(low?' low':'');
    this.ppi.innerHTML=(low?icon('warn','i s'):'')+`<span>${low
      ?`${v} ppi when printed. This may look blurry. Make it smaller or use a larger image.`
      :`${v} ppi when printed, ${v>=300?'sharp':'fine for most printing'}.`}</span>`;
  },
  alignSec(items,lk){
    const one=items.length===1;
    const B=(ic,label,fn,dis)=>h('button',{type:'button',class:'ib',title:label,'aria-label':label,disabled:(lk||dis)||null,html:icon(ic,'i s'),onclick:fn});
    const s=h('section','sec',h('h2',null,one?'Align to page':'Align'),
      h('div','op-icons',B('alL','Align left',()=>alignSel('l')),B('alC','Align centers horizontally',()=>alignSel('c')),B('alR','Align right',()=>alignSel('r')),
        B('alT','Align top',()=>alignSel('t')),B('alM','Align centers vertically',()=>alignSel('m')),B('alB','Align bottom',()=>alignSel('b'))));
    if(!one) s.append(h('div','op-row',h('span','lab',items.length<3?'Distribute (select 3 or more)':'Distribute'),
      B('disH','Distribute horizontally',()=>distribute('h'),items.length<3),B('disV','Distribute vertically',()=>distribute('v'),items.length<3)));
    return s;
  },
  arrangeSec(lk){
    const b=(ic,label,fn,cls)=>h('button',{type:'button',class:'btn sm'+(cls?' '+cls:''),html:icon(ic,'i s')+`<span>${esc(label)}</span>`,onclick:fn});
    const del=b('trash','Delete',deleteSel,'danger-ghost');
    if(lk) del.disabled=true;
    return h('section','sec',h('h2',null,'Arrange'),h('div','op-row',b('front','Bring to front',()=>arrange('front')),b('forward','Bring forward',()=>arrange('forward'))),h('div','op-row',b('backward','Send backward',()=>arrange('backward')),b('back','Send to back',()=>arrange('back'))),h('div','op-row',del));
  },
  update(){
    for(const f of this.fields) f.show();
    for(const f of this.ops) f();
    this.updPpi();
  }
};
Inspector.providers.unshift(()=>ObjPanel.get());
Hooks.objSync=()=>ObjPanel.update();
bus.on('geom',()=>ObjPanel.update());
bus.on('units',()=>{if(Sel.ids.size) Inspector.render();});
