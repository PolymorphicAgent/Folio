
/* ===== Stage 2b part 1: editing the PDF's own text =====
   Clicking a line covers the original with a background-matched patch and puts an editable copy
   on top in the closest matching font, size, weight and color. Leaving it unchanged undoes it all. */
const TextCache=new Map();
const TextModel={
  cache:new Map(),failed:new Map(),/* page key -> the source it failed in, for pages whose text could not be read: no model, and no retry on every hover frame; forgotten when the source is replaced, when the page's text loads elsewhere, and on a document change */
  /* a page's model key and text: the PDF's own (TextCache, per source page); ocr.js adds recognized words, also on pages
     made from images, whose model has no PDF page (has) */
  key(p){return p.src!=null?p.src+':'+p.si:'p:'+p.id;},
  merge(tc,p){return tc;},
  has(p){return false;},
  peek(p){return this.cache.get(this.key(p))||null;},
  async get(p){
    const k=this.key(p),hit=this.cache.get(k);
    if(hit) return hit;
    if(this.failed.has(k)){
      if(this.failed.get(k)===App.sources.get(p.src)) return null;
      this.failed.delete(k);/* its source was loaded again */
    }
    try{return await this.load(p,k);}catch(err){this.failed.set(k,App.sources.get(p.src));return null;}
  },
  async load(p,k){
    let page=null,tc={items:[],styles:{}};
    if(p.src!=null){
      const src=App.sources.get(p.src);
      if(!src) return null;
      page=await src.pdf.getPage(p.si+1);
      const k0=p.src+':'+p.si;
      tc=TextCache.get(k0);
      if(!tc){tc=await page.getTextContent();TextCache.set(k0,tc);}
    }else if(!this.has(p)) return null;
    tc=this.merge(tc,p);
    const items=this.items(tc,p),vbox=this.vboxes(tc,p),m={page,items,lines:this.lines(tc,p,items),vert:vbox.length>0,vbox};
    this.cache.set(k,m);
    return m;
  },
  /* Positioned text runs in content order. In each run's rotated frame, ux runs along the baseline and uy is the baseline. */
  items(tc,p){
    const vb=p.view,items=[];
    tc.items.forEach((it,idx)=>{
      if(!it.str||!it.transform) return;
      const st=tc.styles?.[it.fontName]||{};
      if(st.vertical) return;
      const [a,b,c,d,e,f]=it.transform,size=Math.hypot(c,d)||Math.hypot(a,b);
      if(!(size>0.5)) return;
      const ang=-Math.atan2(b,a)/D2R,[ux,uy]=rotVec(e-vb[0],vb[3]-f,-ang);
      items.push({idx,str:it.str,size,ang,ux,uy,w:Math.abs(it.width)||0,font:it.fontName,
        asc:st.ascent>0&&st.ascent<1.5?st.ascent:0.8,desc:st.descent<0&&st.descent>-1?-st.descent:0.2,fam:st.fontFamily||'',dir:it.dir});
    });
    return items;
  },
  /* The boxes of the vertical runs items() leaves out, in page units: Edit text and the markers say so over them */
  vboxes(tc,p){
    const vb=p.view,out=[];
    for(const it of tc.items){
      if(!it.str||!it.transform||!tc.styles?.[it.fontName]?.vertical) continue;
      const [a,b,c,d,e,f]=it.transform,size=Math.hypot(c,d)||Math.hypot(a,b);
      if(!(size>0.5)) continue;
      const ext=Math.abs(it.height)||size*[...it.str].length,x0=e-vb[0],y0=vb[3]-f,x1=x0-c/size*ext,y1=y0+d/size*ext,pad=size*0.6;
      out.push({x:Math.min(x0,x1)-pad,y:Math.min(y0,y1)-pad,w:Math.abs(x1-x0)+2*pad,h:Math.abs(y1-y0)+2*pad});
    }
    return out;
  },
  /* Group text runs into lines: same direction, same baseline, no big horizontal gap (table columns stay separate) */
  lines(tc,p,items=this.items(tc,p)){
    const groups=new Map(),out=[];
    for(const it of items){const k=Math.round(it.ang);if(!groups.has(k)) groups.set(k,[]);groups.get(k).push(it);}
    for(const list of groups.values()){
      list.sort((a,b)=>a.uy-b.uy||a.ux-b.ux);
      let row=[];
      const flush=()=>{if(row.length) this.split(row,out);row=[];};
      for(const it of list){
        if(row.length&&Math.abs(it.uy-row[0].uy)>0.35*Math.min(it.size,row[0].size)) flush();
        row.push(it);
      }
      flush();
    }
    return out;
  },
  split(row,out){
    row.sort((a,b)=>a.ux-b.ux);
    let seg=[];
    const emit=()=>{
      if(!seg.length) return;
      let text='',end=null;
      for(const it of seg){
        if(end!=null&&it.ux-end>0.18*it.size&&!/\s$/.test(text)&&!/^\s/.test(it.str)) text+=' ';
        text+=it.str;end=it.ux+it.w;
      }
      text=text.replace(/[\uFB00-\uFB06]/g,c=>({'\uFB00':'ff','\uFB01':'fi','\uFB02':'fl','\uFB03':'ffi','\uFB04':'ffl','\uFB05':'st','\uFB06':'st'})[c]).replace(/\s+$/,'');
      if(!text.trim()){seg=[];return;}
      const main=seg.reduce((a,b)=>b.w>a.w?b:a);
      out.push({key:seg[0].idx+'-'+seg[seg.length-1].idx,ang:seg.reduce((s,i)=>s+i.ang,0)/seg.length,ux0:seg[0].ux,ux1:Math.max(...seg.map(i=>i.ux+i.w)),
        uy:main.uy,size:Math.max(...seg.map(i=>i.size)),asc:main.asc,desc:main.desc,text,font:main.font,fam:main.fam});
      seg=[];
    };
    for(const it of row){
      const prev=seg[seg.length-1];
      if(prev&&(it.ux-(prev.ux+prev.w)>1.5*Math.max(it.size,prev.size)||Math.max(it.size,prev.size)/Math.min(it.size,prev.size)>1.3)) emit();
      seg.push(it);
    }
    emit();
  }
};
bus.on('reset',()=>{TextCache.clear();TextModel.cache.clear();TextModel.failed.clear();});
bus.on('doc',()=>TextModel.failed.clear());
const usedLines=p=>new Set(p.objs.filter(o=>o.type==='patch').flatMap(o=>o.lines||[]));
function lineRect(l){return {x:l.ux0,y:l.uy-l.asc*l.size,w:l.ux1-l.ux0,h:(l.asc+l.desc)*l.size};}
function lineAt(m,P,used){
  let best=null,bd=Infinity;
  for(const l of m.lines){
    if(used.has(l.key)) continue;
    const [ux,uy]=rotVec(P.x,P.y,-l.ang),r=lineRect(l),s=l.size;
    if(ux<r.x-0.3*s||ux>r.x+r.w+0.3*s||uy<r.y-0.15*s||uy>r.y+r.h+0.15*s) continue;
    const d=Math.abs(uy-(r.y+r.h/2));
    if(d<bd){bd=d;best=l;}
  }
  return best;
}
/* Consecutive compatible lines (same size, spacing, left edge) become one multi-line text box */
function runsOf(lines){
  const runs=[];
  for(const l of [...lines].sort((a,b)=>a.uy-b.uy||a.ux0-b.ux0)){
    let best=null,bd=Infinity;
    for(const r of runs){
      const last=r[r.length-1],dy=l.uy-last.uy,dx=Math.abs(l.ux0-r[0].ux0);
      if(Math.round(l.ang)!==Math.round(last.ang)||Math.abs(l.size-last.size)>0.15*last.size||dy<0.5*last.size||dy>2.4*last.size||dx>2*last.size) continue;
      if(dx+dy<bd){bd=dx+dy;best=r;}
    }
    if(best) best.push(l);else runs.push([l]);
  }
  return runs;
}
function fontInfo(page,l){
  let name='',bold=false,italic=false;
  try{if(page.commonObjs.has(l.font)){const f=page.commonObjs.get(l.font);name=String(f?.name||'');bold=!!(f?.bold||f?.black);italic=!!f?.italic;}}catch(e){}
  name=name.replace(/^[A-Z]{6}\+/,'');
  if(/bold|black|heavy|semibold|demi/i.test(name)) bold=true;
  if(/italic|oblique/i.test(name)) italic=true;
  const fam=l.fam==='monospace'||/mono|courier|consol|menlo/i.test(name)?'mono'
    :l.fam==='serif'||(/times|georgia|garamond|cambria|minion|palatino|baskerville|serif/i.test(name)&&!/sans/i.test(name))?'serif':'sans';
  return {fam,bold,italic};
}
/* Background and text color around a line, read from the rendered page */
const hex=c=>'#'+c.map(v=>clamp(Math.round(v),0,255).toString(16).padStart(2,'0')).join('');
function sampleLine(v,l){
  const fb={bg:'#ffffff',fg:'#000000'},c=v.canvas,s=v.rs;
  if(!c||!s) return fb;
  const r=lineRect(l),e=0.25*l.size,P=(u,w)=>{const [nx,ny]=rotVec(u,w,l.ang);return [nx*s,ny*s];};
  const cs=[[r.x-e,r.y-e],[r.x+r.w+e,r.y-e],[r.x-e,r.y+r.h+e],[r.x+r.w+e,r.y+r.h+e]].map(q=>P(...q));
  const x0=clamp(Math.floor(Math.min(...cs.map(q=>q[0]))),0,c.width),x1=clamp(Math.ceil(Math.max(...cs.map(q=>q[0]))),0,c.width);
  const y0=clamp(Math.floor(Math.min(...cs.map(q=>q[1]))),0,c.height),y1=clamp(Math.ceil(Math.max(...cs.map(q=>q[1]))),0,c.height);
  if(x1-x0<2||y1-y0<2) return fb;
  let D;
  try{D=pageData(v,x0,y0,x1-x0,y1-y0);}catch(err){return fb;}
  const px=(u,w)=>{const [X,Y]=P(u,w),i=Math.round(X)-x0,j=Math.round(Y)-y0;if(i<0||j<0||i>=D.width||j>=D.height) return null;const k=(j*D.width+i)*4;return [D.data[k],D.data[k+1],D.data[k+2]];};
  const ring=[];
  for(let i=0;i<=24;i++){const u=r.x-e+(r.w+2*e)*i/24;ring.push(px(u,r.y-e),px(u,r.y+r.h+e));}
  for(let i=1;i<6;i++){const w=r.y-e+(r.h+2*e)*i/6;ring.push(px(r.x-e,w),px(r.x+r.w+e,w));}
  const R=ring.filter(Boolean);
  if(!R.length) return fb;
  const med=k=>{const a=R.map(q=>q[k]).sort((m,n)=>m-n);return a[a.length>>1];},bg=[med(0),med(1),med(2)];
  const inner=[];
  for(let i=0;i<=48;i++) for(let j=0;j<=8;j++){const q=px(r.x+r.w*i/48,r.y+r.h*j/8);if(q) inner.push(q);}
  const dist=q=>Math.abs(q[0]-bg[0])+Math.abs(q[1]-bg[1])+Math.abs(q[2]-bg[2]);
  const far=inner.filter(q=>dist(q)>90).sort((a,b)=>dist(b)-dist(a)),top=far.slice(0,Math.max(1,Math.ceil(far.length*0.3)));
  const fg=far.length?[0,1,2].map(k=>top.reduce((t,q)=>t+q[k],0)/top.length):(bg[0]+bg[1]+bg[2]>384?[0,0,0]:[255,255,255]);
  return {bg:hex(bg),fg:hex(fg)};
}
async function editRuns(p,v,runs,click){
  const m=await TextModel.get(p);
  if(!m||!runs.length||!App.pages.includes(p)) return;
  History.push('Edit text');
  const made=[];
  for(const run of runs){
    const L0=run[0],info=fontInfo(m.page,L0),colors=run.map(l=>sampleLine(v,l));
    const sizes=run.map(l=>l.size).sort((a,b)=>a-b),size=Math.round(sizes[sizes.length>>1]*10)/10,ang=run.reduce((s,l)=>s+l.ang,0)/run.length;
    const lh=run.length>1?clamp((run[run.length-1].uy-run[0].uy)/(run.length-1)/size,0.8,3):1.2;
    const o={id:uid('o'),type:'text',text:run.map(l=>l.text).join('\n'),font:info.fam,size,color:colors[0].fg,align:'left',lh:Math.round(lh*100)/100,pad:0,auto:true,rot:normDeg(ang),x:0,y:0,w:1,h:1};
    if(info.bold) o.bold=true;
    if(info.italic) o.italic=true;
    const Lt=layoutText(o),left=Math.min(...run.map(l=>l.ux0)),top=run[0].uy-baselineOf(o,0),[cx,cy]=rotVec(left+Lt.W/2,top+Lt.H/2,ang);
    o.w=Lt.W;o.h=Lt.H;o.x=cx-o.w/2;o.y=cy-o.h/2;
    const R=run.map((l,i)=>{const r=lineRect(l),mx=0.12*l.size,my=0.1*l.size;return [r.x-mx,r.y-my,r.w+2*mx,r.h+2*my,colors[i].bg];});
    const bx=Math.min(...R.map(r=>r[0])),by=Math.min(...R.map(r=>r[1])),bw=Math.max(...R.map(r=>r[0]+r[2]))-bx,bh=Math.max(...R.map(r=>r[1]+r[3]))-by;
    const [pcx,pcy]=rotVec(bx+bw/2,by+bh/2,ang);
    const patch={id:uid('o'),type:'patch',x:pcx-bw/2,y:pcy-bh/2,w:bw,h:bh,rot:normDeg(ang),rects:R.map(r=>[r[0]-bx,r[1]-by,r[2],r[3],r[4]]),lines:run.map(l=>l.key),
      /* each line's baseline (start, end, size, glyphs): its own glyphs are left out of the page image and of saved files, so close lines aren't cut */
      base:run.map(l=>[...rotVec(l.ux0,l.uy,l.ang),...rotVec(l.ux1,l.uy,l.ang),l.size,glyphMin(l.text)].map(n=>Math.round(n*100)/100)),gm:1};
    o.patch=patch.id;
    const k=p.objs.findIndex(x=>x.type!=='patch');
    p.objs.splice(k<0?p.objs.length:k,0,patch);
    p.objs.push(o);made.push(o);
  }
  markDirty();Viewer.refresh(p);TeHover.hide();
  const o=made[0];
  TextEdit.start(o,p,{noHistory:true,fromPdf:true,caret:click?caretAt(o,click):undefined});
}

/* An edit of the PDF's text keeps the unchanged start and end of its line as the PDF's own glyphs (keepLine, streams.js),
   but the line counts as used. A press on those kept glyphs makes the whole line the edit again, the kept text put back
   around the new (one undo step), and opens it where pressed; the line then stays one edit, as the keep logic's
   character map no longer matches it (user report). keptKeys: the used lines whose edit kept part of them. */
function keptKeys(p,m){
  const out=new Set();
  for(const pt of p.objs) if(pt.type==='patch'&&pt.lines?.length===1){const l=m.lines.find(x=>x.key===pt.lines[0]);if(l&&pt.w<lineRect(l).w-0.5) out.add(l.key);}
  return out;
}
/* The rebuild itself (one undo step): the cover widened to the whole line, the kept text put back around the edit's own.
   o is the edit; l its line (the model's). Returns false when nothing was kept or the line can't be rebuilt. */
let unkeepPre=0;/* the length of the kept start the last rebuild put in front of the edit's text (a caret into the old text moves by it) */
let unkeepCopy=null;/* {o, p (JSON of the edit and its cover before the last rebuild), pt (the cover)}: what an unchanged session puts back in place */
/* What a rebuild needs, or null when nothing was kept or the line can't be rebuilt */
function unkeepPlan(p,m,l,o){
  if(!l||Math.abs(normDeg(l.ang||0))>0.5) return null;
  const pt=p.objs.find(q=>q.type==='patch'&&q.lines?.length===1&&q.lines[0]===l.key),C=pt&&lineChars(m,l);
  if(!C||!o||o.patch!==pt.id||/\n/.test(o.text||'')) return null;
  const pre=C.filter(c=>(c.x0+c.x1)/2<pt.x).map(c=>c.ch).join(''),suf=C.filter(c=>(c.x0+c.x1)/2>pt.x+pt.w).map(c=>c.ch).join('');
  return pre||suf?{pt,pre,suf}:null;
}
function unkeepEdit(p,m,l,o){
  const plan=unkeepPlan(p,m,l,o);
  if(!plan) return false;
  const {pt,pre,suf}=plan;
  History.push('Edit text');
  unkeepCopy={o:JSON.stringify(o),p:JSON.stringify(pt),pt};
  const r=lineRect(l),mx=0.12*l.size,my=0.1*l.size,col=pt.rects?.[0]?.[4]||'#ffffff';
  Object.assign(pt,{x:r.x-mx,y:r.y-my,w:r.w+2*mx,h:r.h+2*my,rot:0,rects:[[0,0,r.w+2*mx,r.h+2*my,col]],base:[[l.ux0,l.uy,l.ux1,l.uy,l.size,glyphMin(l.text)].map(v=>Math.round(v*100)/100)],gm:1});
  delete pt.ci;
  unkeepPre=pre.length;
  o.text=pre+o.text+suf;delete o.inl;delete o.inlA;delete o.inlS;delete o.kl;
  const Lt=layoutText(o);
  Object.assign(o,{w:Lt.W,h:Lt.H,x:l.ux0,y:l.uy-baselineOf(o,0)});
  objsChanged(p);
  return true;
}
/* Every session on an edit of a kept line (TextEdit.start, text.js: the Select tool, a double click, Enter and F2, the bar and
   the menu, the Edit text and the comments tools) rebuilds the line first, after its lock and already-open checks: a second
   session on the middle text alone would let the new text overprint the kept glyphs. Returns true when it rebuilt the line
   (unkeepPre is then the kept start's length), 'load' when the page's text model isn't loaded yet (the caller loads it and
   starts again), false otherwise (also for a locked object or one being edited). */
function unkeepForEdit(p,o,loaded){
  if(!o||o.type!=='text'||!o.patch||p.src==null||o.locked||TextEdit.on?.o===o) return false;
  const pt=p.objs.find(q=>q.id===o.patch);
  if(!pt||pt.lines?.length!==1) return false;
  const m=TextModel.peek(p);
  if(!m) return !loaded&&(pt.ci||o.kl)?'load':false;
  const l=m.lines.find(x=>x.key===pt.lines[0]);
  if(!l||!(pt.ci||o.kl||pt.w<lineRect(l).w-0.5)) return false;
  return unkeepEdit(p,m,l,o);
}
function unkeepAt(p,hit,e){
  const m=TextModel.peek(p);
  if(!m) return false;
  const kept=keptKeys(p,m);
  if(!kept.size) return false;
  const l=lineAt(m,hit,new Set(m.lines.filter(x=>!kept.has(x.key)).map(x=>x.key)));
  if(!l||Math.abs(normDeg(l.ang||0))>0.5) return false;
  const pt=p.objs.find(o=>o.type==='patch'&&o.lines?.length===1&&o.lines[0]===l.key),o=pt&&p.objs.find(t=>t.type==='text'&&t.patch===pt.id);
  if(!o) return false;
  if(!unkeepPlan(p,m,l,o)) return false;
  e.preventDefault();
  editAt(o,p,e);/* TextEdit.start rebuilds the line (after its lock check) and puts the caret where the press was */
  return true;
}

/* ===== Edit text tool ===== */
const TeHover={
  el:null,raf:0,ev:null,
  move(e){this.ev=e;if(!this.raf) this.raf=requestAnimationFrame(()=>{this.raf=0;this.update();});},
  update(){
    const e=this.ev;
    if(!e||App.tool!=='edittext'){this.hide();return;}
    const hit=pageAtPoint(e.clientX,e.clientY);
    if(!hit||hit.p.src==null||e.target?.closest?.('.ly-objs .ob')){this.hide();return;}
    const m=TextModel.peek(hit.p);
    if(!m){TextModel.get(hit.p).then(m2=>{if(m2&&this.ev===e) this.update();});this.hide();return;}
    const used=usedLines(hit.p);
    for(const k of keptKeys(hit.p,m)) used.delete(k);/* a line an edit kept part of can be pressed again */
    const l=lineAt(m,hit,used);
    if(!l){this.hide();return;}
    const r=lineRect(l),pad=0.12*l.size,[cx,cy]=rotVec(r.x+r.w/2,r.y+r.h/2,l.ang),c=deskPt(hit.v,cx,cy),z=App.z,W=(r.w+2*pad)*z,H=(r.h+2*pad)*z;
    Object.assign(this.el.style,{left:(c.x-W/2)+'px',top:(c.y-H/2)+'px',width:W+'px',height:H+'px',transform:`rotate(${rotOf(hit.p)+l.ang}deg)`});
    this.el.hidden=false;
  },
  hide(){if(this.el) this.el.hidden=true;}
};
const noTextHinted=new Set();
/* r: where the person pressed or dragged, a point or a box in page units; over vertical text the hint says so
   (the wrappers of noTextHint in pdfimages.js and streams.js take only the page, so this one stands in front of them) */
const vertOver=(m,r)=>!!m?.vbox?.some(b=>r.x<=b.x+b.w&&r.x+(r.w||0)>=b.x&&r.y<=b.y+b.h&&r.y+(r.h||0)>=b.y);
function noTextAt(p,r){
  if(vertOver(TextModel.peek(p),r)){toast("Vertical text can't be edited.",{ms:4500});return;}
  noTextHint(p);
}
function noTextHint(p){
  if(noTextHinted.has(p.id)) return;
  noTextHinted.add(p.id);
  toast('No editable text there. On scanned pages, cover text with Whiteout and use Add text instead.',{ms:6500});
}
Tools.add({id:'edittext',label:'Edit text',icon:'editText',key:'e',
  enter(){
    status('Click a line of text to edit it, or drag across several lines.');
    for(const v of Viewer.views.values()) if(v.visible&&v.p.src!=null) TextModel.get(v.p);
  },
  leave(){TeHover.hide();status('');},
  hover(e){TeHover.move(e);},
  down(e,hit){
    if(e.button!==0) return;
    if(TextEdit.on){if(TextEdit.on.el.contains(e.target)) return;TextEdit.done();hit=pageAtPoint(e.clientX,e.clientY);}/* done() may have replaced the page objects */
    if(!hit) return;
    const ob=e.target.closest('.ly-objs .ob'),own=ob&&hit.p.objs.find(x=>x.id===ob.dataset.oid);
    if(own?.type==='text'){e.preventDefault();editAt(own,hit.p,e);return;}
    /* a press on a line already edited but beside its new text (the cover is the old line's width): that edit again (user report) */
    {const cv=hit.p.objs.find(o=>{
       if(o.type!=='patch'||!o.lines?.length||o.under) return false;
       const [dx,dy]=rotVec(hit.x-(o.x+o.w/2),hit.y-(o.y+o.h/2),-(o.rot||0));/* the point in the cover's own (turned) frame */
       return Math.abs(dx)<=o.w/2&&Math.abs(dy)<=o.h/2;});
     const tx=cv&&hit.p.objs.find(o=>o.type==='text'&&o.patch===cv.id);
     if(tx){e.preventDefault();editAt(tx,hit.p,e);return;}}
    if(unkeepAt(hit.p,hit,e)) return;
    if(hit.p.src==null){noTextHint(hit.p);return;}
    e.preventDefault();
    const v=hit.v,p=hit.p,pin=pinAt(v,e),mp=TextModel.get(p);
    let box=null,x0=e.clientX,y0=e.clientY;
    Drag.track(e,ev=>{({x:x0,y:y0}=pin());
      if(!box){if(Math.hypot(ev.clientX-x0,ev.clientY-y0)<6) return;box=h('div','zbox');document.body.append(box);TeHover.hide();}
      Object.assign(box.style,{left:Math.min(x0,ev.clientX)+'px',top:Math.min(y0,ev.clientY)+'px',width:Math.abs(ev.clientX-x0)+'px',height:Math.abs(ev.clientY-y0)+'px'});
    },async ev=>{
      const br=box?.getBoundingClientRect();
      box?.remove();
      const m=await mp;
      if(!m){noTextHint(p);return;}
      const used=usedLines(p);
      if(!br){
        const l=lineAt(m,hit,used);
        if(!l){noTextAt(p,hit);return;}
        editRuns(p,v,[[l]],{x:hit.x,y:hit.y});
        return;
      }
      const q=[[br.left,br.top],[br.right,br.top],[br.left,br.bottom],[br.right,br.bottom]].map(([x,y])=>clientToNative(v,x,y));
      const nx=Math.min(...q.map(a=>a.x)),ny=Math.min(...q.map(a=>a.y)),nX=Math.max(...q.map(a=>a.x)),nY=Math.max(...q.map(a=>a.y));
      const picked=m.lines.filter(l=>{
        if(used.has(l.key)) return false;
        const r=lineRect(l),pts=[[r.x,r.y],[r.x+r.w,r.y],[r.x,r.y+r.h],[r.x+r.w,r.y+r.h]].map(([u,w])=>rotVec(u,w,l.ang));
        const xs=pts.map(a=>a[0]),ys=pts.map(a=>a[1]);
        return Math.min(...xs)<nX&&Math.max(...xs)>nx&&Math.min(...ys)<nY&&Math.max(...ys)>ny;
      });
      if(!picked.length){noTextAt(p,{x:nx,y:ny,w:nX-nx,h:nY-ny});return;}
      editRuns(p,v,runsOf(picked),null);
    },()=>box?.remove());
  }
});

/* The markers (Highlight, Underline, Strikethrough, Mark text) can't take vertical text as text: a press on it says so.
   Wrapped once every file has run, because comments.js and redact.js register those tools after this file. */
Promise.resolve().then(()=>{
  for(const id of ['highlight','underline','strike','redtext']){
    const t=Tools.get(id),down0=t?.down;
    if(!down0) continue;
    t.down=function(e,hit){
      if(e.button===0&&hit&&hit.p.src!=null){
        const m=TextModel.peek(hit.p);
        if(m?.vert&&vertOver(m,hit)&&!charAt(m.items,{x:hit.x,y:hit.y},0.8)){
          if(id==='underline'||id==='strike'){e.preventDefault();toast(id==='underline'?"Vertical text can't be underlined.":"Vertical text can't be struck through.",{ms:4500});return;}
          /* Highlight and Mark text keep their area fallback; after a drag that started here, a toast says what it made */
          const x0=e.clientX,y0=e.clientY,pid=e.pointerId,say=id==='highlight'?'Vertical text is highlighted as an area.':'Vertical text is marked as an area.',pg=hit.p.id;
          const count=()=>(App.pages.find(x=>x.id===pg)?.objs||[]).filter(o=>id==='highlight'?o.type==='markup'&&o.kind==='hl':o.type==='redact').length,n0=count();
          const up=ev=>{
            if(ev.pointerId!==pid) return;
            window.removeEventListener('pointerup',up,true);window.removeEventListener('pointercancel',up,true);
            /* after Drag.track's end has run: the toast only when the drag made one (a thin drag or Escape makes nothing) */
            if(ev.type==='pointerup'&&Math.hypot(ev.clientX-x0,ev.clientY-y0)>=4) setTimeout(()=>{if(count()>n0) toast(say,{ms:4500});},0);
          };
          window.addEventListener('pointerup',up,true);window.addEventListener('pointercancel',up,true);
        }
      }
      return down0.call(this,e,hit);
    };
  }
});

/* ===== Whiteout: drag over anything to cover it, in the page's own background color ===== */
function pageColor(v,pts){
  const c=v?.canvas,s=v?.rs;
  if(!c||!s) return '#ffffff';
  const R=[];
  try{
    const x=c.getContext('2d');
    for(const [nx,ny] of pts){
      const X=clamp(Math.round(nx*s),0,c.width-1),Y=clamp(Math.round(ny*s),0,c.height-1),d=x.getImageData(X,Y,1,1).data;
      R.push([d[0],d[1],d[2]]);
    }
  }catch(e){return '#ffffff';}
  const med=k=>{const a=R.map(q=>q[k]).sort((m,n)=>m-n);return a[a.length>>1];},bg=[med(0),med(1),med(2)];
  return bg.every(v=>v>=246)?'#ffffff':hex(bg);
}
function edgePts(o,inset){
  const pts=[],r=o.rot||0,cx=o.x+o.w/2,cy=o.y+o.h/2,w=o.w/2-inset,hh=o.h/2-inset;
  for(let i=0;i<=10;i++){const t=-1+i/5;for(const [u,q] of [[t*w,-hh],[t*w,hh],[-w,t*hh],[w,t*hh]]){const [dx,dy]=rotVec(u,q,r);pts.push([cx+dx,cy+dy]);}}
  return pts;
}
Tools.add({id:'whiteout',label:'Whiteout',icon:'whiteout',key:'w',
  enter(){status('Drag over anything you want to cover.');},
  leave(){status('');},
  down(e,hit){
    if(e.button!==0||!hit) return;
    if(TextEdit.on) TextEdit.done();
    e.preventDefault();
    const v=hit.v,p=hit.p,pin=pinAt(v,e);
    let box=null,x0=e.clientX,y0=e.clientY;
    Drag.track(e,ev=>{({x:x0,y:y0}=pin());
      if(!box){if(Math.hypot(ev.clientX-x0,ev.clientY-y0)<4) return;box=h('div','zbox wo');document.body.append(box);}
      let w=Math.abs(ev.clientX-x0),hh=Math.abs(ev.clientY-y0);
      if(ev.shiftKey) w=hh=Math.max(w,hh);
      Object.assign(box.style,{left:(ev.clientX<x0?x0-w:x0)+'px',top:(ev.clientY<y0?y0-hh:y0)+'px',width:w+'px',height:hh+'px'});
      Readout.show(ev,Units.size(w/App.z,hh/App.z));
    },()=>{
      Readout.hide();
      const r=box?.getBoundingClientRect();
      box?.remove();
      if(!r||r.width<3||r.height<3||!App.pages.includes(p)) return;
      const R=rotOf(p),C=clientToNative(v,r.left+r.width/2,r.top+r.height/2),w=r.width/App.z,hh=r.height/App.z;
      const o={id:uid('o'),type:'shape',shape:'rect',whiteout:true,x:C.x-w/2,y:C.y-hh/2,w,h:hh,rot:R?360-R:0};
      o.fill=pageColor(v,edgePts(o,-Math.min(4,w/4)));
      History.push('Add whiteout');
      p.objs.push(o);markDirty();Viewer.refresh(p);
      setTool('select');Sel.set(p.id,[o.id]);
    },()=>{Readout.hide();box?.remove();});
  }
});
ObjTypes.shape.panel=(o,p,lk)=>{
  const set=c=>{History.push('Change color',{merge:true});o.fill=c||'#ffffff';objsChanged(p);};
  const s=h('section','sec',h('h2',null,o.whiteout?'Cover color':'Fill'),colorRow(o.whiteout?'Color':'Fill',o.fill||'#ffffff',set,lk));
  if(o.whiteout) s.append(h('div','op-row',h('button',{type:'button',class:'btn sm',disabled:lk||null,html:icon('restore','i s')+'<span>Match page color</span>',
    onclick:()=>{const c=pageColor(viewOf(p),edgePts(o,-Math.min(4,o.w/4)));set(c);Inspector.render();flash('Matched the page color around it');}})));
  return s;
};

group('edit').items=['edittext','addtext','image','whiteout'];
group('edit').note='';
Boot.push(()=>{
  TeHover.el=h('div',{class:'te-hov',hidden:true});
  $('#desk').append(TeHover.el);
  $('#desk').addEventListener('pointerleave',()=>TeHover.hide());
  bus.on('zoom',()=>TeHover.hide());
});
