
/* ===== Stage 4 part 9: page tools (links, page crop, header and footer) =====
   Links are objects (type link: a box with url, or page = a page id), saved as Link annotations. Crop page sets p.crop,
   which saving writes as the CropBox. Header and footer is a document setting (App.hf), drawn on every page it applies to
   (page numbers, dates and Bates numbers follow the current order) and written into saved pages as text. */
Object.assign(ICONS,{
  link:'<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1.2 1.2"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1.2-1.2"/>',
  crop:'<path d="M6 2v16h16"/><path d="M2 6h16v16"/>',
  cropOff:'<path d="M6 2v16h16"/><path d="M2 6h16v16"/><path d="M4 4l16 16"/>',
  hf:'<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 7h8M8 17h8"/><path d="M8 12h8" opacity=".35"/>'
});

/* ===== Header and footer text (pure, unit-tested) ===== */
/* A slot's text for page i (0-based) of n: {page}, {pages}, {date}, {bates} */
function hfText(t,i,n,hf,date){
  const B=hf.bates||{},k=hfPages(hf.pages,n).indexOf(i),bn=String((+B.start||1)+Math.max(0,k)).padStart(Math.max(1,+B.digits||6),'0');
  return String(t||'').replace(/\{page\}/g,String((+hf.start||1)+i)).replace(/\{pages\}/g,String(n)).replace(/\{date\}/g,date||'').replace(/\{bates\}/g,(B.prefix||'')+bn);
}
/* The pages (0-based) a range like "1-3, 5" names; all of them when empty or "all" */
function hfPages(r,n){
  const s=String(r||'').trim();
  if(!s||/^all$/i.test(s)) return Array.from({length:n},(_,i)=>i);
  const out=new Set();
  for(const part of s.replace(/\s*[-–—]\s*/g,'-').split(/[,;\s]+/)){
    const m=part.match(/^(\d+)(?:-(\d*))?$/);
    if(!m) continue;
    const a=+m[1],b=m[2]===undefined?a:m[2]===''?n:+m[2];
    for(let k=Math.max(1,Math.min(a,b));k<=Math.min(n,Math.max(a,b));k++) out.add(k-1);
  }
  return [...out].sort((x,y)=>x-y);
}
/* A point of the page as shown (u right, v down, from the top-left of the visible area) in page units, and back */
function dispToNative(p,u,v){
  const c=cropOf(p),R=rotOf(p);
  return R===90?{x:c.x+v,y:c.y+c.h-u}:R===180?{x:c.x+c.w-u,y:c.y+c.h-v}:R===270?{x:c.x+c.w-v,y:c.y+u}:{x:c.x+u,y:c.y+v};
}
/* ===== end of header and footer text ===== */

/* Dragging out a box on a page: done({x, y, w, h} in page units, big enough) */
const BoxDrags=new Set();
bus.on('pinch',()=>{for(const c of [...BoxDrags]) c();});
function dragBox(e,hit,done){
  const id=e.pointerId,v=hit.v,pin=pinAt(v,e),box=h('div','zbox');
  let x0=e.clientX,y0=e.clientY;
  document.body.append(box);
  e.preventDefault();
  const mv=ev=>{if(ev.pointerId!==id) return;({x:x0,y:y0}=pin());Object.assign(box.style,{left:Math.min(x0,ev.clientX)+'px',top:Math.min(y0,ev.clientY)+'px',width:Math.abs(ev.clientX-x0)+'px',height:Math.abs(ev.clientY-y0)+'px'});};
  const unf=scrollFollow(e,mv);
  const end=()=>{unf();BoxDrags.delete(cancel);Drag.extra.delete(cancel);for(const t of ['pointermove','pointerup','pointercancel'])document.removeEventListener(t,t==='pointermove'?mv:t==='pointerup'?up:pc,true);document.removeEventListener('keydown',key,true);removeEventListener('blur',cancel);box.remove();};
  const up=ev=>{
    if(ev.pointerId!==id) return;
    ({x:x0,y:y0}=pin());end();
    const P=[[x0,y0],[ev.clientX,y0],[x0,ev.clientY],[ev.clientX,ev.clientY]].map(([x,y])=>clientToNative(v,x,y)),xs=P.map(q=>q.x),ys=P.map(q=>q.y);
    const x=Math.min(...xs),y=Math.min(...ys);
    done({x,y,w:Math.max(...xs)-x,h:Math.max(...ys)-y},Math.abs(ev.clientX-x0)>6&&Math.abs(ev.clientY-y0)>6);
  };
  const cancel=()=>end();
  const pc=ev=>{if(ev.pointerId===id) end();};
  const key=ev=>{if(ev.key==='Escape'){ev.preventDefault();end();}};
  BoxDrags.add(cancel);Drag.extra.add(cancel);/* a document switch ends the box too (Drag.abortAll) */
  document.addEventListener('pointermove',mv,true);document.addEventListener('pointerup',up,true);document.addEventListener('pointercancel',pc,true);document.addEventListener('keydown',key,true);addEventListener('blur',cancel);
}

/* ----- Links ----- */
ObjTypes.link={
  label:'link',keepAspect:()=>false,noRotate:true,
  make(){return h('div','ob ob-link');},
  paint(o,el){
    place(el,o);
    const n=o.page?App.pages.findIndex(p=>p.id===o.page):-1;
    el.title=o.url||(n>=0?`Go to page ${n+1}`:'');
    el.classList.toggle('bad',!o.url&&n<0);
  },
  dbl(o,p){linkDialog(p,o);},
  panel(o,p,lk){
    const n=o.page?App.pages.findIndex(x=>x.id===o.page):-1;
    return h('section','sec',h('h2',null,'Link'),h('p',{class:'op-note',style:{margin:'0 0 8px',overflowWrap:'anywhere'}},o.url||(n>=0?`Goes to page ${n+1}`:'Its page was deleted')),
      h('button',{type:'button',class:'btn sm',disabled:lk||null,onclick:()=>linkDialog(p,o)},'Edit link'));
  }
};
async function linkDialog(p,o,box){
  const isNew=!o,st={kind:o?.page?'page':'url'},cur=o?.page?App.pages.findIndex(x=>x.id===o.page)+1:App.pages.indexOf(p)+1;
  const url=h('input',{class:'field',type:'url',value:o?.url||'https://',placeholder:'https://example.com','aria-label':'Web address',spellcheck:'false'});
  const num=h('input',{class:'field',type:'number',min:'1',max:String(App.pages.length),value:String(Math.max(1,cur)),'aria-label':'Page',style:{width:'96px'}});
  const rU=h('label','fld',h('span',null,'Web address'),url),rP=h('label','fld',h('span',null,'Page'),num);
  const upd=()=>{rU.hidden=st.kind!=='url';rP.hidden=st.kind!=='page';};
  const body=h('div',null,seg([['url','Web address'],['page','A page here']],st.kind,v=>{st.kind=v;upd();(v==='url'?url:num).focus();}),rU,rP);
  const ok=await Dialog.open({title:isNew?'Add a link':'Edit link',body,init:()=>{upd();(st.kind==='url'?url:num).select();},
    actions:[{label:'Cancel',value:false},...(isNew?[]:[{label:'Delete',value:'del',cls:'danger'}]),{label:isNew?'Add link':'Save',kind:'primary',value:true}]});
  if(!ok) return;
  if(ok==='del'){History.push('Delete link');p.objs=p.objs.filter(x=>x!==o);Sel.prune?.();objsChanged(p);return;}
  let val={};
  if(st.kind==='url'){
    let u=url.value.trim();
    if(u&&!/^[a-z][a-z0-9+.-]*:/i.test(u)) u=(/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(u)?'mailto:':'https://')+u;
    if(!/^(https?|mailto):/i.test(u)||u==='https://'){toast('Type a web address, like https://example.com.');return;}
    val={url:u};
  }else{
    const k=clamp(parseInt(num.value,10)||1,1,App.pages.length);
    val={page:App.pages[k-1].id};
  }
  History.push(isNew?'Add link':'Edit link');
  if(isNew){o={id:uid('o'),type:'link',...box,rot:0,...val};p.objs.push(o);}
  else{delete o.url;delete o.page;Object.assign(o,val);}
  objsChanged(p);
  if(isNew){if(App.tool!=='select') setTool('select');Sel.set(p.id,[o.id]);}
}
Tools.add({id:'link',label:'Link',icon:'link',key:'l',compact:true,down(e,hit){
  if(!hit||e.button!==0||e.isPrimary===false||App.pinching) return;
  dragBox(e,hit,(r,big)=>{if(big&&App.pages.includes(hit.p)) linkDialog(hit.p,null,r);else toast('Drag a box over what the link should cover.');});
}});
/* Saving: Link annotations (a web address, or a page of the saved file) */
PdfWriter.prototype.links=function(pg,p,plan){
  const L=p.objs.filter(o=>o.type==='link');
  if(!L.length) return;
  const {PDFArray}=PDFLib,ctx=this.doc.context,v=p.view,fx=n=>+nf(n);
  let arr=pLook(ctx,pg.node.get(pNm('Annots')),PDFArray);
  if(!arr){arr=ctx.obj([]);pg.node.set(pNm('Annots'),arr);}
  for(const o of L){
    const b=objAABB(o),A={Type:'Annot',Subtype:'Link',Rect:[b.x+v[0],v[3]-b.y-b.h,b.x+b.w+v[0],v[3]-b.y].map(fx),Border:[0,0,0],F:4,P:pg.ref};
    if(o.url) A.A={S:'URI',URI:pdfUri(o.url)};
    else{const t=plan.find(s=>s.p.id===o.page);if(!t) continue;const c=cropOf(t.p);A.Dest=[t.pg.ref,'XYZ',null,fx(t.p.view[3]-c.y),null];}
    arr.push(ctx.register(ctx.obj(A)));
  }
};

/* ----- Crop page ----- */
const Crop2={
  set(list,c,label){Pages.begin(label);for(const p of list) p.crop=c?{...c}:null;Pages.done(list[0]?.id);},
  all(p){const c=p.crop,L=App.pages.filter(q=>Math.abs(q.w-p.w)<0.5&&Math.abs(q.h-p.h)<0.5);if(c) this.set(L,c,'Crop pages');toast(`Cropped ${plural(L.length,'page')} the same way`);}
};
Tools.add({id:'crop',label:'Crop page',icon:'crop',key:'c',compact:true,down(e,hit){
  if(!hit||e.button!==0||e.isPrimary===false||App.pinching) return;
  dragBox(e,hit,(r,big)=>{
    const p=hit.p;
    if(!big||!App.pages.includes(p)){toast('Drag a box around the part of the page to keep.');return;}
    const x=clamp(r.x,0,p.w),y=clamp(r.y,0,p.h),c={x,y,w:clamp(r.x+r.w,0,p.w)-x,h:clamp(r.y+r.h,0,p.h)-y};
    if(c.w<9||c.h<9) return;
    Crop2.set([p],c,'Crop page');
    toast(`Cropped page ${App.pages.indexOf(p)+1}`,{action:{label:'All pages',run:()=>Crop2.all(p)}});
  });
}});
Actions.add({id:'uncrop',label:'Remove crop',icon:'cropOff',compact:true,on:()=>PageSel.acting().some(p=>p.crop),run:()=>{const L=PageSel.acting().filter(p=>p.crop);if(L.length){Crop2.set(L,null,'Remove crop');toast(L.length===1?'Crop removed':`Crop removed from ${plural(L.length,'page')}`);}}});

/* ----- Header and footer ----- */
App.hf=null;
{
  const snap0=History.snap,rest0=History.restore;
  History.snap=label=>({...snap0(label),hf:JSON.stringify(App.hf)});
  History.restore=s=>{App.hf=s.hf?JSON.parse(s.hf):null;rest0(s);HF.all();};
}
/* Every view of the pages: the desk's, the sidebar's thumbnails and Organize's grid (after stage 7 part 4, user report:
   the header and footer and the watermark show in all of them) */
const allViews=()=>[Viewer.views,Thumbs.views,Org.views].flatMap(M=>[...M.values()]);
const HF={
  slots:[['top','l'],['top','c'],['top','r'],['bot','l'],['bot','c'],['bot','r']],
  date:()=>new Date().toLocaleDateString(undefined,{year:'numeric',month:'short',day:'numeric'}),
  /* Each slot's text and where it goes on page i, in the page as shown: [{t, u, v (top of the text), al}] */
  items(p,i){
    const hf=App.hf;
    if(!hf||!hfPages(hf.pages,App.pages.length).includes(i)) return [];
    const d=dispSize(p),m=+hf.margin||36,sz=+hf.size||10,date=this.date(),out=[];
    for(const [r,s] of this.slots){
      const t=hfText(hf[r]?.[s],i,App.pages.length,hf,date);
      if(!t.trim()) continue;
      out.push({t,u:s==='l'?m:s==='c'?d.w/2:d.w-m,v:r==='top'?m:d.h-m-sz*1.2,al:s});
    }
    return out;
  },
  paint(v){
    if(!(v instanceof FrameView)||!v.alive) return;
    const p=v.p,i=App.pages.indexOf(p),L=this.items(p,i);
    let el=v.layers.hf;
    if(!L.length){if(el){el.remove();delete v.layers.hf;}return;}
    el=v.layer('hf');el.textContent='';
    const hf=App.hf,R=rotOf(p),sz=+hf.size||10,F=FONTS[hf.font]||FONTS.sans;
    for(const it of L){
      const n=dispToNative(p,it.u,it.v);
      el.append(h('div',{class:'hf-t',style:{left:zpx(n.x),top:zpx(n.y),fontFamily:F.css,fontSize:zpx(sz),lineHeight:zpx(sz*1.2),color:hf.color||'#000',
        transform:`rotate(${-R}deg) translateX(${it.al==='c'?'-50%':it.al==='r'?'-100%':'0'})`}},it.t));
    }
  },
  all(V){for(const v of V?V.values():allViews()) this.paint(v);},
  async dialog(){
    if(!App.pages.length) return;
    const hf=App.hf||{top:{},bot:{},size:10,font:'sans',margin:36,pages:'',start:1,bates:{prefix:'',start:1,digits:6}};
    const F={},mk=(r,s,lab)=>{const i=h('input',{class:'field',value:hf[r]?.[s]||'','aria-label':lab,spellcheck:'false'});i.addEventListener('focus',()=>{this.last=i;});F[r+s]=i;return i;};
    const grid=h('div','hf-grid',h('span',null,''),h('span','hf-h','Left'),h('span','hf-h','Center'),h('span','hf-h','Right'),
      h('span','hf-h','Header'),mk('top','l','Header left'),mk('top','c','Header center'),mk('top','r','Header right'),
      h('span','hf-h','Footer'),mk('bot','l','Footer left'),mk('bot','c','Footer center'),mk('bot','r','Footer right'));
    this.last=F.botc;
    const tok=(t,lab)=>h('button',{type:'button',class:'btn sm',onclick:()=>{const i=this.last;const a=i.selectionStart??i.value.length;i.value=i.value.slice(0,a)+t+i.value.slice(i.selectionEnd??a);i.focus();i.setSelectionRange(a+t.length,a+t.length);}},lab);
    const st={font:hf.font||'sans'},size=h('input',{class:'field',type:'number',min:'5',max:'72',value:String(hf.size||10),style:{width:'72px'},'aria-label':'Size'});
    const marg=h('input',{class:'field',value:Units.fmt?Units.fmt(hf.margin||36):String(hf.margin||36),style:{width:'96px'},'aria-label':'Margin'});
    const pages=h('input',{class:'field',value:hf.pages||'',placeholder:'All pages, or like 1-3, 5','aria-label':'Pages'});
    const bp=h('input',{class:'field',value:hf.bates?.prefix||'',style:{width:'96px'},'aria-label':'Bates prefix'}),bs=h('input',{class:'field',type:'number',min:'0',value:String(hf.bates?.start??1),style:{width:'88px'},'aria-label':'Bates start'}),bd=h('input',{class:'field',type:'number',min:'1',max:'12',value:String(hf.bates?.digits??6),style:{width:'64px'},'aria-label':'Bates digits'});
    const body=h('div','hf-dlg',grid,
      h('div','op-row',h('span','lab','Insert'),tok('{page}','Page'),tok('{pages}','Pages'),tok('{date}','Date'),tok('{bates}','Bates')),
      h('div','op-row',h('span','lab','Font'),seg([['sans','Sans'],['serif','Serif'],['mono','Mono']],st.font,v=>{st.font=v;}),h('span','lab','Size'),size,h('span','lab','Margin'),marg),
      h('div','op-row',h('span','lab','Pages'),pages),
      h('div','op-row',h('span','lab','Bates'),bp,h('span','lab','from'),bs,h('span','lab','digits'),bd));
    const v=await Dialog.open({title:'Header & footer',body,actions:[{label:'Cancel',value:null},...(App.hf?[{label:'Remove',value:'off',cls:'danger'}]:[]),{label:'Apply',kind:'primary',value:'on'}],init:()=>F.botc.focus()});
    if(!v) return;
    History.push(v==='off'?'Remove header & footer':'Header & footer');
    if(v==='off') App.hf=null;
    else{
      const val=k=>F[k].value.replace(/\s+/g,' ').trim(),m=typeof parseLen==='function'?parseLen(marg.value):parseFloat(marg.value);
      App.hf={top:{l:val('topl'),c:val('topc'),r:val('topr')},bot:{l:val('botl'),c:val('botc'),r:val('botr')},size:clamp(+size.value||10,5,72),font:st.font,
        margin:clamp(Number.isFinite(m)&&m>0?m:36,0,288),pages:pages.value.trim(),start:1,bates:{prefix:bp.value.trim(),start:Math.max(0,parseInt(bs.value,10)||0),digits:clamp(parseInt(bd.value,10)||6,1,12)}};
      if(!this.slots.some(([r,s])=>App.hf[r][s])) App.hf=null;
    }
    markDirty();this.all();
    toast(App.hf?'Header & footer applied':'Header & footer removed',{action:{label:'Undo',run:()=>History.undoNow()}});
  }
};
Actions.add({id:'hf',label:'Header & footer',icon:'hf',compact:true,on:()=>App.pages.length>0,run:()=>HF.dialog()});
{
  const r0=PageView.prototype.render;
  PageView.prototype.render=async function(...a){const r=await r0.apply(this,a);HF.paint(this);return r;};
}
bus.on('pages',()=>HF.all());bus.on('zoom',()=>HF.all(Viewer.views));bus.on('reset',()=>{App.hf=null;});
/* Saving: each line as text in a standard font, upright on the page as shown */
PdfWriter.prototype.hfDraw=async function(pg,p){
  const i=App.pages.indexOf(p),L=i>=0?HF.items(p,i):[];
  if(!L.length) return;
  const hf=App.hf,sz=+hf.size||10,g=new PageOps(this,pg),f=await this.font({font:hf.font||'sans'}),R=rotOf(p)*Math.PI/180,c=Math.cos(R),s=Math.sin(R),v=p.view,FF=FONTS[hf.font]||FONTS.sans,A=FF.A,D=FF.D;
  const tf0=`${g.font(f)} ${nf(sz)} Tf`,st={cur:tf0},has=hasFor(null,null),MQ=redOut(p);
  /* a line whose box touches an applied redaction is left out of the file (a clip would hide it but keep its text) */
  const under=(it,du,w,lh)=>{
    if(!MQ.length) return false;
    const P=(x,y)=>{const n=dispToNative(p,x,y);return [n.x,n.y];},x0=it.u+du;
    return MQ.some(m=>quadsHit([...P(x0,it.v),...P(x0+w,it.v),...P(x0,it.v+lh),...P(x0+w,it.v+lh)],m));
  };
  let ops='q\nBT\n'+pdfFill(hf.color||'#000')+tf0+'\n';
  for(const it of L){
    const us=picUnits(it.t,has),lh=sz*1.2,bv=it.v+(lh-(A+D)*sz)/2+A*sz;/* the baseline, where the line box puts it on screen */
    if(us.length===1&&us[0].k==='text'&&us[0].s===it.t){/* nothing to picture: written as it always was */
      const t=this.clean(f,it.t),w=f.widthOfTextAtSize(t,sz),du=it.al==='c'?-w/2:it.al==='r'?-w:0;
      if(under(it,du,w,lh)) continue;
      const n=dispToNative(p,it.u+du,bv),X=n.x+v[0],Y=v[3]-n.y;
      if(st.cur!==tf0){ops+=tf0+'\n';st.cur=tf0;}/* a picture item before this one changed the font */
      ops+=`${nf(c)} ${nf(s)} ${nf(-s)} ${nf(c)} ${nf(X)} ${nf(Y)} Tm ${f.encodeText(t).toString()} Tj\n`;
      continue;
    }
    if(!us.length) continue;
    /* pictures, gaps or characters that aren't drawn: a Tm per run along the item's direction (upright: the page is not flipped here) */
    const M=await mixedRuns(it.t,{w:this,o:{font:hf.font||'sans'},f,size:sz,I:null,T:null}),du=it.al==='c'?-M.w/2:it.al==='r'?-M.w:0;
    if(under(it,du,M.w,lh)) continue;
    const n=dispToNative(p,it.u+du,bv),X=n.x+v[0],Y=v[3]-n.y;
    ops+=g.runLine(M.runs,{f,fs:sz,I:null,pr:null,T:null,st},dx=>`${nf(c)} ${nf(s)} ${nf(-s)} ${nf(c)} ${nf(X+c*dx)} ${nf(Y+s*dx)} Tm `);
  }
  g.s+=ops+'ET\nQ\n';g.done();
};
group('edit').items.push('|','link','crop','uncrop','hf');
