
/* ===== Stage 2b part 1: text =====
   Screen fonts Arimo, Tinos and Cousine have the same character widths as Helvetica, Times and Courier,
   the fonts the saved PDF will use. Lines are laid out here (not by the browser), so the exported file
   can reproduce exactly the line breaks shown on screen. */
Object.assign(ICONS,{
  addText:'<path d="M4.5 7V4.5h11V7M10 4.5v14M7.5 18.5h5"/><path d="M18.5 12.5v7M15 16h7"/>',
  editText:'<path d="M4 5.5h10M9 5.5v12.5M7 18h4"/><path d="M14.5 20l.7-2.8 4.9-4.9a1.4 1.4 0 0 1 2 2l-4.9 4.9z"/>',
  whiteout:'<rect x="3.5" y="6.5" width="17" height="11" rx="1.5"/><path d="M7 10.5h6M7 13.5h3.5" stroke-dasharray="1.5 2"/>',
  bold:'<path d="M7.5 4.8h5.6a3.3 3.3 0 0 1 0 6.6H7.5zM7.5 11.4h6.4a3.6 3.6 0 0 1 0 7.2H7.5z"/>',
  italic:'<path d="M10.5 5H17M7 19h6.5M14 5l-4 14"/>',
  alignL:'<path d="M4 6h16M4 10h10M4 14h16M4 18h10"/>',
  alignC:'<path d="M4 6h16M7 10h10M4 14h16M7 18h10"/>',
  alignR:'<path d="M4 6h16M10 10h10M4 14h16M10 18h10"/>',
  restore:'<path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3L4.5 9"/><path d="M4.5 4.5V9H9"/>'
});
const FONTS={
  sans:{label:'Sans',css:'Arimo, Arial, Helvetica, "Liberation Sans", sans-serif',A:0.905,D:0.212},
  serif:{label:'Serif',css:'Tinos, "Times New Roman", Times, "Liberation Serif", serif',A:0.891,D:0.216},
  mono:{label:'Mono',css:'Cousine, "Courier New", Courier, "Liberation Mono", monospace',A:0.833,D:0.3}
};
const fontOf=o=>((o?.pf||o?.tw)&&PdfFonts.face(o))||FONTS[o?.font]||FONTS.sans;/* a PDF font (pdffonts.js) first */
const Measure={
  ctx:null,last:'',cache:new Map(),am0:new Map(),
  spec(o){return this.specAt(o,100);},
  specAt(o,px){return `${o.italic?'italic ':''}${o.bold?700:400} ${px}px ${fontOf(o).css}`;},
  c(f){
    if(!this.ctx){this.ctx=document.createElement('canvas').getContext('2d');try{this.ctx.fontKerning='none';}catch(e){}}
    if(f!==this.last){this.ctx.font=f;this.last=f;}
    return this.ctx;
  },
  w(str,o){
    if(!str) return 0;
    if(o.pf||o.tw){const w=PdfFonts.width(o,str,g=>this.w(g,{...o,pf:undefined,tw:undefined}));if(w!=null) return w;}/* the PDF's own widths, and the twin's */
    return this.raw(str,o);
  },
  /* A string measured as typed in the object's font (no PDF font or twin widths), at the object's size */
  raw(str,o){
    if(!str) return 0;
    const kr=o.kern==='auto',f=this.spec(o),k=f+(kr?'\u0002':'\u0001')+str;/* kern 'auto': the browser's default kerning, as the watermark on screen has it */
    let v=this.cache.get(k);
    if(v===undefined){
      const cx=this.c(f);
      if(kr) try{cx.fontKerning='auto';}catch(e){}
      v=cx.measureText(str).width/100;
      if(kr) try{cx.fontKerning='none';}catch(e){}
      if(this.cache.size>40000) this.cache.clear();
      this.cache.set(k,v);
    }
    return v*o.size;
  },
  /* Ascent and descent (fractions of the font size) as the browser uses them to place baselines */
  am(o){
    const f=this.spec(o);
    let m=this.am0.get(f);
    if(!m){
      const t=this.c(f).measureText('Hg'),F=fontOf(o);
      m=t.fontBoundingBoxAscent>0?{A:t.fontBoundingBoxAscent/100,D:t.fontBoundingBoxDescent/100}:{A:F.A,D:F.D};
      if(document.fonts?.check(f)) this.am0.set(f,m);
    }
    return m;
  },
  reset(){this.cache.clear();this.am0.clear();this.last='';LayoutCache.clear();if(typeof BaseFix!=='undefined') BaseFix.m.clear();}
};
const Fonts={
  pending:new Set(),
  need(o,text){
    if(!document.fonts) return;
    const f=Measure.spec(o),t=text||' ';
    try{if(document.fonts.check(f,t)) return;}catch(e){return;}
    const k=f+'|'+[...new Set(t)].slice(0,40).join('');
    if(this.pending.has(k)) return;
    this.pending.add(k);
    document.fonts.load(f,t).then(()=>{this.pending.delete(k);Measure.reset();refitAll();},()=>this.pending.delete(k));
  }
};
function refitAll(){
  for(const p of App.pages){
    if(!p.objs.some(o=>o.type==='text')) continue;
    for(const o of p.objs) if(o.type==='text') fitText(o);
    Viewer.refresh(p);
  }
  if(TextEdit.on) TextEdit.style();
  Overlay.update();
}

/* ===== Line layout ===== */
const lhOf=o=>o.size*(o.lh||1.2);
/* Break opportunities: after spaces, and after a hyphen inside a word */
function tokens(s){
  const out=[];
  let cur='';
  const B=GFAST.test(s)?null:new Set(graphemeBounds(s));/* a break never falls inside a cluster */
  for(let i=0;i<s.length;i++){
    const c=s[i],n=s[i+1];
    cur+=c;
    if(n===undefined) break;
    const sp=c===' '||c==='\t',nsp=n===' '||n==='\t';
    if(((sp&&!nsp)||(c==='-'&&!nsp&&n!=='-'&&cur.length>1&&!/\s/.test(s[i-1])))&&(!B||B.has(i+1))){out.push(cur);cur='';}
  }
  if(cur) out.push(cur);
  return out;
}
function wrapPara(para,o,maxW){
  if(!para||!(maxW<Infinity)) return [para];
  const out=[],fits=s=>Measure.w(s.replace(/\s+$/,''),o)<=maxW+0.01;
  let line='';
  const breakLong=t=>{
    let cur='';
    for(const ch of graphemes(t)){if(cur&&!fits(cur+ch)){out.push(cur);cur=ch;}else cur+=ch;}
    return cur;
  };
  for(const t of tokens(para)){
    if(fits(line+t)){line+=t;continue;}
    if(line){out.push(line);line='';}
    line=fits(t)?t:breakLong(t);
  }
  out.push(line);
  return out;
}
const LayoutCache=new Map();
function layoutText(o){
  if(mathFor(o)) return mathLayoutOf(o);
  const pad=o.pad??2,maxW=o.auto?Infinity:Math.max(1,o.w-2*pad),lh=lhOf(o);
  const key=[o.text,o.font,o.size,o.bold?1:0,o.italic?1:0,o.auto?'a':Math.round(maxW*100),o.lh||1.2,pad,o.tw||'',o.pf?.ln||''].join('\u0001');/* a twin or PDF font measures differently */
  let L=LayoutCache.get(key);
  if(L) return L;
  const lines=[],starts=[];
  let off=0;
  for(const para of String(o.text||'').split('\n')){
    for(const l of wrapPara(para,o,maxW)){starts.push(off);lines.push(l);off+=l.length;}
    off+=1;
  }
  const widths=lines.map(l=>Measure.w(l.replace(/\s+$/,''),o));
  L={lines,starts,widths,lh,pad,W:Math.max(o.size*0.6,...widths)+2*pad,H:Math.max(1,lines.length)*lh+2*pad};
  if(LayoutCache.size>3000) LayoutCache.clear();
  LayoutCache.set(key,L);
  return L;
}
/* The layout of a text with formulas (math.js's mathLayout), cached with a stamp per formula: its entry's id, 'w' while it waits, 'f'
   when MathJax can't be had. A landing entry changes only its own formulas' layouts. */
let mathLayoutSeq=0;
function mathLayoutOf(o){
  const pad=o.pad??2,maxW=o.auto?Infinity:Math.max(1,o.w-2*pad),info=new Map(),stamps=[],segs=mathSegs(o.text);
  for(const s of segs){
    if(s.k!=='m') continue;
    const tex=o.text.slice(s.ta,s.tb),e=MathCache.get(tex,s.disp);
    let st,stamp;
    if(e){st=e.err?'err':'ok';stamp=e.id;if(e.ld) MathCache.need(tex,s.disp);}
    else if(MathJaxLoad.off()){st='off';stamp='f';}
    else{st='wait';stamp='w';MathCache.need(tex,s.disp);}
    info.set(s.a,{entry:e||null,state:st});stamps.push(stamp);
  }
  const key=[o.text,o.font,o.size,o.bold?1:0,o.italic?1:0,o.auto?'a':Math.round(maxW*100),o.lh||1.2,pad,o.tw||'',o.pf?.ln||''].join('\u0001')+'\u0001M'+stamps.join(',');
  let L=LayoutCache.get(key);
  if(L) return L;
  L=mathLayout(o,segs,maxW,{w:s=>Measure.w(s,o),box:g=>info.get(g.a),am:Measure.am(o)});
  L.m=++mathLayoutSeq;
  if(LayoutCache.size>3000) LayoutCache.clear();
  LayoutCache.set(key,L);
  return L;
}
/* Distance from the top of the box to the baseline of line i (same model the browser uses); a line with a tall formula has extra space above it */
function baselineOf(o,i){const L=layoutText(o),{A,D}=Measure.am(o);return (L.y?L.y[i]+L.ex[i]:L.pad+i*L.lh)+(L.lh-(A+D)*o.size)/2+A*o.size;}
/* Where the browser really puts a line's baseline. Blink rounds a font's ascent and descent to whole pixels at the size
   shown and floors the half-leading (on Linux it can also move a pixel from ascent to descent), so a line can sit up to
   about a pixel above where baselineOf, and the saved file, put it: one edited letter then stood out from the line.
   Each text object's lines (and its editor) are shifted by the difference (--bl on the object), measured once per font,
   pixel size and line height, and measured again when the zoom settles (zoom only changes --z). */
const BaseFix={
  m:new Map(),probe:null,q:new Set(),raf:0,
  /* the baseline's distance from the top of a line box, in px, as laid out; null while its font is still loading */
  of(cs){
    const k=[cs.fontFamily,cs.fontWeight,cs.fontStyle,cs.fontSize,cs.lineHeight].join('|');
    if(this.m.has(k)) return this.m.get(k);
    if(!this.probe){
      const pin=h('span'),ln=h('div','ln',pin),tx=h('div','tx',ln),el=h('div','ob ob-text',tx);
      pin.style.cssText='display:inline-block;width:0;height:0;vertical-align:baseline';
      el.style.cssText='position:fixed;left:-9999px;top:0;width:40px;height:40px;visibility:hidden;pointer-events:none;contain:strict';
      this.probe={el,tx,ln,pin};
    }
    const P=this.probe;
    if(!P.el.isConnected) document.body.append(P.el);
    Object.assign(P.tx.style,{fontFamily:cs.fontFamily,fontWeight:cs.fontWeight,fontStyle:cs.fontStyle,fontSize:cs.fontSize,lineHeight:cs.lineHeight,padding:'0'});
    const v=P.pin.getBoundingClientRect().top-P.ln.getBoundingClientRect().top;
    let ready=true;
    try{ready=!document.fonts||document.fonts.check(`${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`);}catch(e){}
    if(!Number.isFinite(v)) return null;
    if(ready){if(this.m.size>400) this.m.clear();this.m.set(k,v);}
    return v;
  },
  /* after painting: tx's model baseline, as a fraction of the size, from the top of its first line */
  want(tx,o,L){tx._bw=(baselineOf(o,0)-(L.y?L.y[0]+L.ex[0]:L.pad))/o.size;this.q.add(tx);this.kick();},
  kick(){if(!this.raf) this.raf=requestAnimationFrame(()=>{this.raf=0;const Q=[...this.q];this.q.clear();this.fix(Q);});},
  fix(Q){
    /* read every style first, then measure, then write, so the page is laid out once rather than once per object */
    const R=[];
    for(const tx of Q){
      if(tx._bw==null||!tx.isConnected||!tx.parentNode) continue;
      const cs=getComputedStyle(tx),fs=parseFloat(cs.fontSize);
      if(fs>0&&parseFloat(cs.lineHeight)>0) R.push({tx,fs,cs:{fontFamily:cs.fontFamily,fontWeight:cs.fontWeight,fontStyle:cs.fontStyle,fontSize:cs.fontSize,lineHeight:cs.lineHeight}});
    }
    for(const r of R) r.got=this.of(r.cs);
    for(const {tx,fs,got} of R){
      const el=tx.parentNode,d=got==null?0:Math.round((tx._bw*fs-got)*100)/100;
      if(el._bl!==d){el._bl=d;el.style.setProperty('--bl',d+'px');}
    }
  },
  all(){for(const tx of $$('.ob-text > .tx')) if(tx._bw!=null) this.q.add(tx);this.kick();}
};
if(typeof bus!=='undefined') bus.on('zoom',debounce(()=>BaseFix.all(),160));
if(typeof document!=='undefined'&&document.fonts) try{document.fonts.addEventListener('loadingdone',()=>{BaseFix.m.clear();BaseFix.all();});}catch(e){}
/* Resize the box while keeping one of its local points (fractions ax, ay) fixed on the page */
function keepAnchor(o,W,H,ax,ay){
  const r=o.rot||0,[px,py]=rotVec((ax-0.5)*o.w,(ay-0.5)*o.h,r),A={x:o.x+o.w/2+px,y:o.y+o.h/2+py};
  placeAt(o,W,H,ax,ay,A);
}
function placeAt(o,W,H,ax,ay,A){
  const [qx,qy]=rotVec((ax-0.5)*W,(ay-0.5)*H,o.rot||0);
  o.w=W;o.h=H;o.x=A.x-qx-W/2;o.y=A.y-qy-H/2;
}
const ANCH={left:0,center:0.5,right:1};
function fitText(o,ax,ay){
  const L=layoutText(o),W=o.auto?L.W:o.w,H=L.H;
  if(Math.abs(W-o.w)>1e-6||Math.abs(H-o.h)>1e-6) keepAnchor(o,W,H,ax??(o.auto?ANCH[o.align||'left']:0),ay??0);
  return L;
}
/* Character offset in o.text nearest to a page point */
function caretAt(o,P){
  const L=layoutText(o),[lx,ly]=rotVec(P.x-(o.x+o.w/2),P.y-(o.y+o.h/2),-(o.rot||0));
  if(L.y){/* formulas: the line is the last one whose top is above the point; the candidates are the cluster boundaries of text and the ends of a typeset formula or a `\$` */
    const yy=ly+o.h/2,xx=lx+o.w/2;
    let li=0;
    for(let i=0;i<L.y.length;i++) if(L.y[i]<=yy) li=i;
    const wd=L.widths[li],off=mathLineX(o,L,li,wd);
    let ci=L.starts[li],best=Infinity;
    const cand=(c,px)=>{const d=Math.abs(off+px-xx);if(d<best){best=d;ci=c;}};
    for(const g of L.segs[li]){
      if(g.k==='d'||(g.k==='m'&&g.st==='ok')){cand(g.a,g.x);cand(g.b,g.x+g.w);}
      else for(const i of graphemeBounds(g.s)) cand(g.a+i,g.x+(i?Measure.w(g.s.slice(0,i),o):0));
    }
    return ci;
  }
  const x=lx+o.w/2-L.pad,y=ly+o.h/2-L.pad,li=clamp(Math.floor(y/L.lh),0,L.lines.length-1),line=L.lines[li].replace(/\s+$/,'');
  const inner=o.w-2*L.pad,off=o.align==='center'?(inner-L.widths[li])/2:o.align==='right'?inner-L.widths[li]:0;
  let ci=0,best=Infinity;
  for(const i of graphemeBounds(line)){const d=Math.abs(Measure.w(line.slice(0,i),o)-(x-off));if(d<best){best=d;ci=i;}}
  return L.starts[li]+ci;
}
/* The quads of characters a..b of a text object's text on the page ({x, y} of a page's top-left, rotation included): one per line,
   [TLx, TLy, TRx, TRy, BLx, BLy, BRx, BRy], from the line's top to its bottom. A line starts where the box's padding and alignment put it (the CSS's and the writer's). */
function textQuads(o,a,b){
  const L=layoutText(o),pad=L.pad,out=[],W=o.w||1,H=o.h||1;
  if(L.y){/* formulas: a range that starts or ends inside a typeset formula or a `\$` takes the whole unit */
    L.segs.forEach((segs,i)=>{
      let x0=Infinity,x1=-Infinity;
      for(const g of segs){
        const lo=Math.max(a,g.a),hi=Math.min(b,g.b);
        if(hi<=lo) continue;
        const whole=g.k==='d'||(g.k==='m'&&g.st==='ok');
        x0=Math.min(x0,g.x+(whole||lo===g.a?0:Measure.w(g.s.slice(0,lo-g.a),o)));
        x1=Math.max(x1,g.x+(whole||hi===g.b?g.w:Measure.w(g.s.slice(0,hi-g.a),o)));
      }
      if(!(x1>x0)) return;
      const wd=L.widths[i],off=mathLineX({align:o.align,w:W},L,i,wd),u0=(off+x0)/W,u1=(off+x1)/W,v0=L.y[i]/H,v1=(L.y[i]+L.hs[i])/H;
      out.push([...boxPt(o,u0,v0),...boxPt(o,u1,v0),...boxPt(o,u0,v1),...boxPt(o,u1,v1)]);
    });
    return out;
  }
  L.lines.forEach((line,i)=>{
    const s=L.starts[i],vis=line.replace(/\s+$/,'').length,lo=Math.max(a,s),hi=Math.min(b,s+vis);
    if(hi<=lo) return;
    const x0=Measure.w(line.slice(0,lo-s),o),x1=Measure.w(line.slice(0,hi-s),o),wd=L.widths[i],al=o.align||'left';
    const off=al==='center'?(W-wd)/2:al==='right'?W-pad-wd:pad,u0=(off+x0)/W,u1=(off+x1)/W,v0=(pad+i*L.lh)/H,v1=(pad+(i+1)*L.lh)/H;
    out.push([...boxPt(o,u0,v0),...boxPt(o,u1,v0),...boxPt(o,u0,v1),...boxPt(o,u1,v1)]);
  });
  return out;
}
/* Characters the built-in PDF fonts (WinAnsi) can't save: clusters, same test the writer uses (stdCluster, save.js), each listed once */
function unsavable(s){
  const bad=new Set();
  for(const g of graphemes(String(s??''))) if(stdCluster(g)===null) bad.add(g);
  return [...bad];
}
/* The same for an object: text in the PDF's own font or a twin only counts where it goes to a standard font */
function unsavableOf(o){
  if(!(PdfFonts.of(o)||PdfFonts.twinOf(o))) return unsavable(o.text);
  const bad=new Set();
  for(const r of txRuns(String(o.text??''),1,PdfFonts.of(o),PdfFonts.twinOf(o),()=>0)) if(r.k==='std') for(const g of unsavable(r.s)) bad.add(g);
  return [...bad];
}

/* ===== Object types: text, shape (whiteout now; comment shapes later), cover patch ===== */
ObjTypes.text={
  label:'text',keepAspect:()=>true,autoH:true,handles:['nw','ne','se','sw','e','w'],
  make(){const el=h('div','ob ob-text');el.append(h('div','tx'));return el;},
  paint(o,el){
    const L=fitText(o);
    place(el,o);
    const tx=el.firstChild,s=tx.style;
    s.fontFamily=fontOf(o).css;s.fontWeight=o.bold?'700':'400';s.fontStyle=o.italic?'italic':'normal';
    s.fontSize=zpx(o.size);s.lineHeight=zpx(L.lh);s.padding=zpx(L.pad);s.color=o.color||'#000';
    s.textAlign=o.align||'left';s.background=o.bg||'';
    const I=PdfFonts.use(o);
    s.fontSynthesis=I?'none':'';/* the PDF's own glyphs are never faux-bolded or slanted: bold and italic pick the fill-in's face */
    const key=L.lines.join('\n')+(I?'|'+I.ln:'');
    if(tx._k!==key){
      tx._k=key;tx.textContent='';
      for(const l of L.lines){const t=l.replace(/\s+$/,'');tx.append(h('div','ln',(I?pfShow(I,t):t)||'\u200b'));}
    }
    el.style.opacity=o.opacity!=null&&o.opacity<1?String(o.opacity):'';
    BaseFix.want(tx,o,L);
    Fonts.need(o,o.text);
  },
  dbl(o,p){
    const v=viewOf(p),d=lastDown&&performance.now()-lastDown.t<800?lastDown:null;
    TextEdit.start(o,p,{caret:d&&v?caretAt(o,clientToNative(v,d.x,d.y)):String(o.text||'').length});
    /* the press that opened the editor still moves the focus to the desk afterwards: give the text its focus back (as the comment pop-up does) */
    const S=TextEdit.on;
    if(S) setTimeout(()=>{if(TextEdit.on===S&&document.activeElement!==S.ta) S.ta.focus({preventScroll:true});},0);
  },
  setW(o,p,v){delete o.auto;o.w=Math.max(o.size,v);fitText(o,0,0);},
  resizeDrag(e,k,o,p,v){
    const corner=k.length===2,ax=k.includes('w')?1:0,ay=corner&&k.includes('n')?1:0,r=o.rot||0;
    const [px,py]=rotVec((ax-0.5)*o.w,(ay-0.5)*o.h,r),A={x:o.x+o.w/2+px,y:o.y+o.h/2+py},w0=o.w,s0=o.size,auto0=!!o.auto;
    let moved=false,ent=null;
    Drag.track(e,ev=>{
      if(!moved){
        if(Math.hypot(ev.clientX-e.clientX,ev.clientY-e.clientY)<2) return;
        moved=true;History.push(corner?'Resize text':'Change text width');ent=History.undo.at(-1);Overlay.dragging=true;
      }
      const P=clientToNative(v,ev.clientX,ev.clientY),[lx]=rotVec(P.x-A.x,P.y-A.y,-r),nw=Math.max(4,ax?-lx:lx);
      if(corner){
        o.size=clamp(Math.round(s0*(nw/w0)*2)/2,2,400);
        if(!auto0) o.w=w0*o.size/s0;
        Readout.show(ev,`${o.size} pt`);
      }else{
        delete o.auto;o.w=Math.max(o.size,nw);
        Readout.show(ev,`Width ${Units.fmt(o.w)} ${Units.u}`);
      }
      const L=layoutText(o);
      placeAt(o,o.auto?L.W:o.w,L.H,ax,ay,A);
      paintObj(v,o);Overlay.now();
    },()=>{
      Overlay.dragging=false;Readout.hide();
      if(moved){markDirty();Viewer.refresh(p);bus.emit('geom');Inspector.render();}
      Overlay.update();
    },()=>{Overlay.dragging=false;Readout.hide();if(moved) History.revert(ent);else Overlay.update();});
  }
};
ObjTypes.shape={
  label:o=>o.whiteout?'whiteout':o.shape==='ellipse'?'ellipse':'rectangle',
  keepAspect:()=>false,
  make(){return h('div','ob ob-shape');},
  paint(o,el){
    place(el,o);
    const s=el.style;
    s.background=o.fill||'transparent';
    s.border=o.stroke?`${zpx(o.sw||1)} solid ${o.stroke}`:'';
    s.borderRadius=o.shape==='ellipse'?'50%':'';
    s.opacity=o.opacity!=null&&o.opacity<1?String(o.opacity):'';
  }
};
/* Hides original page text that was replaced by an editable copy; never selected directly */
ObjTypes.patch={
  label:'cover',noSelect:true,
  make(){return h('div','ob ob-patch');},
  paint(o,el){
    place(el,o);
    const R=o.rects||[];
    while(el.children.length>R.length) el.lastChild.remove();
    while(el.children.length<R.length) el.append(h('i'));
    R.forEach((r,i)=>Object.assign(el.children[i].style,{left:zpx(r[0]),top:zpx(r[1]),width:zpx(r[2]),height:zpx(r[3]),background:r[4]||'#fff'}));
  }
};

/* ===== Styles and formatting ===== */
const TextStyle={
  d:Object.assign({font:'sans',size:12,color:'#000000',bold:false,italic:false,align:'left',lh:1.2},Prefs.get('textStyle',{})),
  save(o){
    this.d={font:o.font||'sans',size:o.size,color:o.color||'#000000',bold:!!o.bold,italic:!!o.italic,align:o.align||'left',lh:o.lh||1.2};
    Prefs.set('textStyle',this.d);
  }
};
const fontKey=o=>JSON.stringify([o.pf?.ln||'',o.tw||'']);/* which PDF font or twin an object has: a session's font flag compares it (fonts.js, setTextProp) */
const styleKey=o=>JSON.stringify([o.font,o.size,!!o.bold,!!o.italic,o.color,o.align,o.lh,o.bg||null]);
function setTextProp(list,p,k,v,from){
  if(k==='font'&&v==='more'){if(typeof FontPick!=='undefined') FontPick.open(list,p,from);return;}/* the font chooser (fonts.js) */
  if(k==='font'&&v==='pdf') return;/* already in the PDF's own font */
  const S=TextEdit.on;
  if(!S) History.push('Format text',{merge:true});
  if(S&&k==='font') S.fk0??=fontKey(S.o);/* the session's starting font, before the loop drops pf */
  for(const o of list){
    if(o.locked) continue;
    if(v==null||v===false) delete o[k];else o[k]=v;
    if(o.pfk&&(k==='font'||k==='bold'||k==='italic')){o.fk=1;delete o.fm;}/* a hand choice: a closest match never overrides it (fontmatch.js) */
    if(k==='font'){if(o.pf) o.pf0=o.pf;delete o.pf;delete o.tw;}/* another family: a standard font (pf0 remembers the PDF's, for the chooser) */
    else if(o.pf&&(k==='bold'||k==='italic')){const t=o.tw||PdfFonts.of(o)?.tw;o.pf0=o.pf;delete o.pf;if(t) o.tw=t;}/* the PDF font has one weight; its twin has them all */
    fitText(o);
  }
  if(k!=='bg') TextStyle.save(list[0]);
  if(S&&k==='font') S.fontSet=fontKey(S.o)!==S.fk0;
  if(S){TextEdit.style();if(from==='bar') S.ta.focus({preventScroll:true});}
  objsChanged(p);
  Overlay.barKey='';Overlay.update();
  if(from==='bar') Inspector.render();
}
const PALETTE=['#000000','#434A57','#8A93A3','#FFFFFF','#C62828','#E8710A','#F2C200','#2E7D32','#1F5FD6','#7B3FC4'];
const Pop={
  cur:null,
  /* opts.exempt:false makes a press on the anchor count as outside (it closes the popover before the anchor's own click runs) */
  open(anchor,content,cls,opts){
    this.close();
    const el=h('div',{class:'pop'+(cls?' '+cls:''),role:'dialog'},content);
    document.body.append(el);
    const r=anchor.getBoundingClientRect(),w=el.offsetWidth;
    let hh=el.offsetHeight;
    /* below the anchor unless it doesn't fit there and does fit above; if it fits on neither side, the side with more room, capped to that room (it scrolls) */
    const below=innerHeight-8-(r.bottom+6),above=r.top-6-8;
    let up=false;
    if(hh>below){
      if(hh<=above) up=true;
      else{
        up=above>below;
        el.style.maxHeight=Math.max(120,up?above:below)+'px';el.style.overflowY='auto';
        hh=el.offsetHeight;
      }
    }
    const y=up?Math.max(8,r.top-hh-6):r.bottom+6;
    el.style.left=clamp(r.left,8,innerWidth-w-8)+'px';el.style.top=y+'px';
    const key=e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();this.close();anchor.focus?.();}};
    const exempt=!opts||opts.exempt!==false;
    const down=e=>{if(!el.contains(e.target)&&!(exempt&&anchor.contains(e.target))) this.close();};
    document.addEventListener('keydown',key,true);
    setTimeout(()=>{if(this.cur?.el===el) document.addEventListener('pointerdown',down,true);},0);
    this.cur={el,anchor,off:()=>{document.removeEventListener('keydown',key,true);document.removeEventListener('pointerdown',down,true);}};
    el.querySelector('button:not(:disabled),input:not(:disabled)')?.focus({preventScroll:true});
  },
  close(){if(this.cur){this.cur.off();this.cur.el.remove();this.cur=null;}}
};
/* The swatch grid with its custom color input, shared by colorPop (which closes after a pick) and the tools' options (which stay open).
   pick(c) runs for a swatch (c is null for None), custom(c) for the custom input. Returns {el, mark(v), noneOff(b)}. */
function swatchGrid(val,pick,custom,none,pal=PALETTE){
  const cur=String(val||'').toLowerCase();
  const grid=h('div','sw-grid',...[...(none?['']:[]),...pal].map(c=>h('button',{type:'button',class:'sw'+(c?'':' none')+(c.toLowerCase()===cur?' on':''),'data-c':c.toLowerCase(),
    title:c||'None','aria-label':c||'None',style:c?{background:c}:null,onclick:()=>pick(c||null)})));
  const inp=h('input',{type:'color',value:/^#[0-9a-f]{6}$/i.test(val||'')?val:'#000000','aria-label':'Custom color'});
  inp.addEventListener('input',()=>custom(inp.value));
  return {
    el:h('div',null,grid,h('label','sw-custom',h('span',null,'Custom color'),inp)),
    mark(v){const c=String(v||'').toLowerCase();for(const b of grid.querySelectorAll('.sw')) b.classList.toggle('on',b.dataset.c===c);if(/^#[0-9a-f]{6}$/i.test(c)) inp.value=c;},
    noneOff(off){const b=grid.querySelector('.sw.none');if(b) b.disabled=!!off;}
  };
}
function colorPop(anchor,val,fn,none,pal=PALETTE){
  Pop.open(anchor,swatchGrid(val,c=>{fn(c);Pop.close();},fn,none,pal).el);
}
function colorRow(label,val,fn,lk,none,pal=PALETTE){
  const sw=h('div','op-swatches'),mark=v=>{for(const b of sw.querySelectorAll('.sw')) b.classList.toggle('on',b.dataset.c===String(v||'').toLowerCase());};
  for(const c of [...(none?['']:[]),...pal]) sw.append(h('button',{type:'button',class:'sw'+(c?'':' none'),'data-c':c.toLowerCase(),title:c||'None','aria-label':c||'None',
    disabled:lk||null,style:c?{background:c}:null,onclick:()=>{fn(c||null);mark(c);}}));
  const cu=h('input',{type:'color',class:'sw-in',value:/^#[0-9a-f]{6}$/i.test(val||'')?val:'#000000','aria-label':label+', custom color',title:'Custom color',disabled:lk||null});
  cu.addEventListener('input',()=>{fn(cu.value);mark(cu.value);});
  sw.append(cu);mark(val||'');
  return h('div','op-col',h('span','lab',label),sw);
}
const SIZES=[6,7,8,9,10,11,12,14,16,18,20,24,28,32,36,40,48,60,72,96];
const ALIGNS=[['left','alignL','Align left'],['center','alignC','Center'],['right','alignR','Align right']];
function textBar(b,list,p){
  const o=list[0],keep=e=>e.preventDefault();
  const sel=(label,opts,val,fn)=>{
    const s=h('select',{class:'field','aria-label':label,title:label},...opts.map(([v,l])=>h('option',{value:String(v),selected:String(v)===String(val)},l)));
    s.addEventListener('change',()=>fn(s.value));
    return s;
  };
  const tb=(ic,label,on,fn)=>h('button',{type:'button',class:'sb'+(on?' on':''),'aria-pressed':String(!!on),title:label,'aria-label':label,html:icon(ic,'i s'),onpointerdown:keep,onclick:fn});
  const sizes=SIZES.includes(o.size)?SIZES:[...SIZES,o.size].sort((a,b)=>a-b);
  const ai=Math.max(0,ALIGNS.findIndex(a=>a[0]===(o.align||'left'))),next=ALIGNS[(ai+1)%3];
  b.append(
    sel('Font',[...fontChoices(o),['more','More fonts…']],PdfFonts.face(o)?'pdf':o.font||'sans',v=>setTextProp(list,p,'font',v,'bar')),
    sel('Font size',sizes.map(s=>[s,s+' pt']),o.size,v=>setTextProp(list,p,'size',+v,'bar')),
    tb('bold','Bold',o.bold,()=>setTextProp(list,p,'bold',!o.bold,'bar')),
    tb('italic','Italic',o.italic,()=>setTextProp(list,p,'italic',!o.italic,'bar')),
    h('button',{type:'button',class:'sb',title:'Text color','aria-label':'Text color',onpointerdown:keep,html:`<span class="swc" style="background:${esc(o.color||'#000')}"></span>`,
      onclick:ev=>colorPop(ev.currentTarget,o.color,c=>setTextProp(list,p,'color',c,'bar'))}),
    h('button',{type:'button',class:'sb',title:`${ALIGNS[ai][2]} (click for ${next[2].toLowerCase()})`,'aria-label':ALIGNS[ai][2],onpointerdown:keep,html:icon(ALIGNS[ai][1],'i s'),
      onclick:()=>setTextProp(list,p,'align',next[0],'bar')})
  );
}
function restoreOriginal(o,p){
  History.push('Restore original text');
  p.objs=p.objs.filter(x=>x.id!==o.id&&x.id!==o.patch);
  objsChanged(p);Sel.clear();
}
BarHooks.push((b,btn,items,p,one)=>{
  if(one?.type!=='text') return;
  b.append(btn('editText','Edit text',()=>TextEdit.start(one,p,{caret:String(one.text||'').length})));
  textBar(b,[one],p);
});
MenuHooks.push((L,items,p,locked)=>{
  const one=items.length===1?items[0]:null;
  if(one?.type!=='text') return;
  L.push('-',{label:'Edit text',kbd:'Enter',disabled:locked,run:()=>TextEdit.start(one,p,{caret:String(one.text||'').length})});
  if(one.patch&&p.objs.some(x=>x.id===one.patch)) L.push({label:'Restore original text',disabled:locked,run:()=>restoreOriginal(one,p)});
});
ObjTypes.text.panel=(o,p,lk)=>{
  const set=(k,v)=>setTextProp([o],p,k,v,'panel');
  const s=h('section','sec',h('h2',null,'Text'));
  const lock=el=>{if(lk){el.setAttribute('aria-disabled','true');for(const b of el.querySelectorAll('button')) b.disabled=true;}return el;};/* disabled, so the keyboard can't reach them either */
  s.append(h('div','op-row',h('span','lab','Font'),lock(seg(fontChoices(o),PdfFonts.face(o)?'pdf':o.font||'sans',v=>set('font',v)))),
    h('div','op-row',h('span','lab',''),lock(h('button',{type:'button',class:'btn sm','data-fp':'1',onclick:()=>{if(!lk) FontPick.open([o],p,'panel');}},'More fonts…'))));
  const size=ObjPanel.num('Size','pt',()=>o.size,v=>set('size',clamp(Math.round(v*10)/10,2,400)),()=>1,v=>String(Math.round(v*10)/10),parseNum,lk);
  const tg=(ic,label,k)=>{
    const b=h('button',{type:'button',class:'ib sm','aria-pressed':String(!!o[k]),title:label,'aria-label':label,disabled:lk||null,html:icon(ic,'i s')});
    b.addEventListener('click',()=>{set(k,!o[k]);b.setAttribute('aria-pressed',String(!!o[k]));});
    return b;
  };
  const lh=ObjPanel.num('Line spacing','×',()=>o.lh||1.2,v=>set('lh',clamp(Math.round(v*100)/100,0.6,4)),()=>0.05,v=>String(Math.round(v*100)/100),parseNum,lk);
  s.append(h('div','op-grid sz',size.el,h('div','op-btns',tg('bold','Bold','bold'),tg('italic','Italic','italic'))),
    h('div','op-grid',lh.el),
    colorRow('Color',o.color||'#000000',c=>set('color',c),lk),
    h('div','op-row',h('span','lab','Align'),lock(seg(ALIGNS.map(([v,ic,l])=>[v,h('span',{html:icon(ic,'i s'),title:l,'aria-label':l})]),o.align||'left',v=>set('align',v)))),
    h('div','op-row',h('span','lab','Width'),lock(seg([['fit','Fit text'],['wrap','Wrap']],o.auto?'fit':'wrap',v=>{
      if(lk||o.locked||!!o.auto===(v==='fit')) return;
      History.push('Change text width');
      if(v==='fit') o.auto=true;else{delete o.auto;o.w=Math.max(o.w,o.size*4);}
      fitText(o,0,0);objsChanged(p);}))),
    colorRow('Background',o.bg||'',c=>set('bg',c),lk,true));
  /* what is saved as a picture (v1.4.1): a neutral note, not a warning */
  const pics=picturesOf(o.text,hasFor(PdfFonts.use(o),PdfFonts.twinOf(o)));
  if(pics.length) s.append(h('p','ppi',h('span',{html:icon('info','i s')}),h('span',null,`These characters (${pics.slice(0,5).join(' ')}) are saved as pictures: they look the same, and the text can still be searched and copied.`)));
  if(o.patch&&p.objs.some(x=>x.id===o.patch)) s.append(h('div','op-row',h('button',{type:'button',class:'btn sm',disabled:lk||null,html:icon('restore','i s')+'<span>Restore original text</span>',onclick:()=>restoreOriginal(o,p)})));
  return s;
};

/* ===== Editing mode: a textarea laid over the text box, styled identically ===== */
const TextEdit={
  on:null,key:'text',
  start(o,p,opt={}){
    if(this.on){
      if(this.on.o.id===o.id) return;
      const oid=o.id,pid=p.id;
      this.done();
      /* done() of a session started from PDF text puts the whole document back (new page objects): the press goes on with the live ones, or ends */
      p=App.pages.find(x=>x.id===pid);o=p?.objs.find(x=>x.id===oid);
      if(!o) return;
    }
    if(o.locked){flash('This text is locked');return;}
    this.pending=null;
    let rebuilt=false,dirty0=App.dirty,copy=null;
    if(!opt.isNew&&!opt.fromPdf&&typeof unkeepForEdit==='function'){/* an edit that kept part of its line: the whole line becomes the edit (edittext.js), whichever way in */
      const r=unkeepForEdit(p,o,opt.loaded);
      if(r==='load'){
        const tok=this.pending={},tool=App.tool;/* any later press, a tool change or Escape before the model arrives cancels this start, and a drag still under way does too */
        TextModel.get(p).then(()=>{if(this.pending!==tok||Dialog.stack.length||App.tool!==tool||Drag.cur) return;this.pending=null;if(!this.on&&App.pages.includes(p)&&p.objs.includes(o)) this.start(o,p,Object.assign({},opt,{loaded:true}));});
        return;
      }
      if(r===true){rebuilt=true;copy=unkeepCopy;opt=Object.assign({},opt,{noHistory:true});if(opt.caret!=null&&!opt.at) opt.caret+=unkeepPre;}
    }
    if(opt.at) opt=Object.assign({},opt,{caret:caretAt(o,opt.at)});/* the press point, worked out on the line as it is now (after any rebuild) */
    const v=viewOf(p),el=v?.omap?.get(o.id);
    if(!el) return;
    if(!opt.noHistory) History.push('Edit text');
    Drag.abort();
    Sel.set(p.id,[o.id],{quiet:true});
    const ta=h('textarea',{class:'tx-edit',spellcheck:'true',dir:'auto','aria-label':'Text',autocapitalize:'sentences'});
    ta.value=o.text||'';
    el.append(ta);el.classList.add('editing');
    this.on={o,p,el,ta,orig:JSON.stringify(o),text0:o.text||'',style0:styleKey(o),isNew:!!opt.isNew,fromPdf:!!opt.fromPdf,rebuilt,copy,dirty0,hist:History.undo[History.undo.length-1]};/* this edit's own undo entry, to pop only while it is still on top */
    this.style();
    ta.addEventListener('input',()=>this.input());
    ta.addEventListener('keydown',e=>{
      if(e.key==='Escape'||(e.key==='Enter'&&(e.ctrlKey||e.metaKey))){e.preventDefault();e.stopPropagation();this.done();}
    });
    for(const t of ['pointerdown','click','dblclick','contextmenu']) ta.addEventListener(t,e=>e.stopPropagation());
    Overlay.custom=vv=>this.draw(vv);
    Mode.set(this);
    ta.focus({preventScroll:true});
    const pos=graphemeSnap(ta.value,clamp(opt.caret??ta.value.length,0,ta.value.length));
    ta.setSelectionRange(pos,pos);
    Inspector.render();
  },
  style(){
    const S=this.on;
    if(!S) return;
    const {o,ta}=S,L=layoutText(o),s=ta.style;
    s.fontFamily=fontOf(o).css;s.fontWeight=o.bold?'700':'400';s.fontStyle=o.italic?'italic':'normal';s.fontSize=zpx(o.size);
    s.fontSynthesis=PdfFonts.use(o)?'none':'';
    s.lineHeight=zpx(L.lh);s.padding=zpx(L.pad);s.color=o.color||'#000';s.textAlign=o.align||'left';
    s.whiteSpace=o.auto?'pre':'pre-wrap';ta.wrap=o.auto?'off':'soft';
    s.width=o.auto?`calc(100% + ${zpx(o.size)})`:'100%';
    s.left=o.auto&&o.align==='right'?`calc(-1 * ${zpx(o.size)})`:o.auto&&o.align==='center'?`calc(-0.5 * ${zpx(o.size)})`:'0';
  },
  input(){
    const S=this.on;
    if(!S) return;
    if(S.ta.value.includes('\t')){/* a tab is one space in the layout and the file: keep the screen the same */
      const ta=S.ta,a=ta.selectionStart,b=ta.selectionEnd,d=ta.selectionDirection;
      ta.value=ta.value.replace(/\t/g,' ');ta.setSelectionRange(a,b,d);
    }
    S.o.text=S.ta.value;
    fitText(S.o);
    paintObj(viewOf(S.p),S.o);
    this.thumb();markDirty();Overlay.update();
  },
  thumb:debounce(()=>{const S=TextEdit.on;if(S) Thumbs.refresh(S.p);},300),
  done(){
    const S=this.on;
    if(!S) return;
    const {o,p,ta,el}=S;
    ta.remove();el.classList.remove('editing');
    this.on=null;Mode.clear(this);
    const own=!S.hist||History.undo[History.undo.length-1]===S.hist;/* the Inspector can push entries during an edit */
    if((S.fromPdf||S.rebuilt)&&own&&!S.fontSet&&(o.text||'')===S.text0&&styleKey(o)===S.style0){
      if(S.rebuilt&&S.copy&&p.objs.includes(o)&&p.objs.includes(S.copy.pt)){
        /* the rebuild alone isn't a change: both objects get their old keys back in place (History.revert would replace every page object, and the press that ended this session goes on with the live ones) */
        for(const [x,js] of [[o,S.copy.o],[S.copy.pt,S.copy.p]]){const c=JSON.parse(js);for(const k of Object.keys(x)) if(!(k in c)) delete x[k];Object.assign(x,c);}
        History.drop(S.hist);
        Viewer.refresh(p);Overlay.update();bus.emit('geom');Inspector.render();
        if(!App.dirty||Lib.busy) markDirty();/* a library save ran, or is being written, with the rebuilt line: the restored state is saved too */
        else if(!S.dirty0){App.dirty=false;bus.emit('dirty');}
        S.orig=JSON.stringify(o);/* the wrappers' "nothing changed": streams.js must not re-key the restored edit's inl */
        return;
      }
      History.revert();
      if(S.rebuilt&&!S.dirty0&&App.dirty){App.dirty=false;bus.emit('dirty');}
      Overlay.update();Inspector.render();return;
    }
    const empty=!String(o.text||'').trim();
    if(empty){
      const i=p.objs.indexOf(o);
      if(i>=0) p.objs.splice(i,1);
      Sel.clear({quiet:true});
      if(S.isNew){if(!History.drop(S.hist)){const k=History.undo.indexOf(S.hist);if(k>=0){History.undo.length=k;History.ui();}}/* later entries hold the empty box: cut back to before it */Viewer.refresh(p);Overlay.update();Inspector.render();return;}
    }
    if(!empty&&!S.extra&&JSON.stringify(o)===S.orig){History.drop(S.hist);}
    else{markDirty();Viewer.refresh(p);bus.emit('geom');}
    Overlay.update();Inspector.render();
  },
  draw(v){
    const S=this.on;
    if(!S) return;
    const o=S.o,z=App.z,c=deskPt(v,o.x+o.w/2,o.y+o.h/2),W=o.w*z,H=o.h*z,ang=rotOf(S.p)+(o.rot||0);
    Overlay.outl.append(h('div',{class:'so-edit',style:{left:(c.x-W/2)+'px',top:(c.y-H/2)+'px',width:W+'px',height:H+'px',transform:`rotate(${ang}deg)`}}));
    Overlay.placeBar(c,W,H,ang,true);
  },
  bar(b,btn){
    textBar(b,[this.on.o],this.on.p);
    b.append(btn('check','Done editing',()=>this.done(),'Done','pri'));
    return true;
  },
  esc(){this.done();},
  commit(){this.done();},
  down(e){if(this.on?.el.contains(e.target)) return true;this.done();return false;},
  overlayDown(){return false;},
  selChange(){const S=this.on;if(S&&(Sel.page!==S.p.id||!Sel.ids.has(S.o.id))) this.done();}
};
bus.on('reset',()=>{TextEdit.pending=null;if(TextEdit.on){TextEdit.on.ta.remove();TextEdit.on=null;Mode.cur=null;Overlay.custom=null;}Pop.close();});
bus.on('restore',()=>{if(TextEdit.on){TextEdit.on.ta.remove();TextEdit.on=null;Mode.clear(TextEdit);}});

/* ===== Add text tool ===== */
function mkText(p,text,auto){
  const d=TextStyle.d,R=rotOf(p);
  const o={id:uid('o'),type:'text',text,font:d.font,size:d.size,color:d.color,align:d.align,lh:d.lh,pad:2,x:0,y:0,w:10,h:10,rot:R?360-R:0};
  if(d.bold) o.bold=true;
  if(d.italic) o.italic=true;
  if(auto) o.auto=true;
  return o;
}
function editAt(o,p,e){
  const v=viewOf(p);
  TextEdit.start(o,p,{at:v?clientToNative(v,e.clientX,e.clientY):undefined});
}
bus.on('tool',()=>{TextEdit.pending=null;});
/* capture on the window runs before the desk's own listeners, so a press that itself starts a session sets its token after this */
window.addEventListener('pointerdown',()=>{TextEdit.pending=null;},true);
{const esc0=Keys.m.get('escape');Keys.bind('escape',e=>{TextEdit.pending=null;return esc0.fn(e);},{inInput:esc0.inInput});}
Tools.add({id:'addtext',label:'Add text',icon:'addText',key:'t',
  enter(){status('Click where the text should start, or drag to set a width for wrapping.');},
  leave(){status('');},
  down(e,hit){
    if(e.button!==0) return;
    if(TextEdit.on){if(TextEdit.on.el.contains(e.target)) return;TextEdit.done();hit=pageAtPoint(e.clientX,e.clientY);}/* done() may have replaced the page objects */
    if(!hit) return;
    const ob=e.target.closest('.ly-objs .ob'),hitObj=ob&&hit.p.objs.find(x=>x.id===ob.dataset.oid);
    if(hitObj?.type==='text'){e.preventDefault();editAt(hitObj,hit.p,e);return;}
    e.preventDefault();
    const v=hit.v,p=hit.p,pin=pinAt(v,e);
    let box=null,x0=e.clientX,y0=e.clientY;
    Drag.track(e,ev=>{({x:x0,y:y0}=pin());
      if(!box){if(Math.hypot(ev.clientX-x0,ev.clientY-y0)<6) return;box=h('div','zbox');document.body.append(box);}
      Object.assign(box.style,{left:Math.min(x0,ev.clientX)+'px',top:Math.min(y0,ev.clientY)+'px',width:Math.abs(ev.clientX-x0)+'px',height:Math.abs(ev.clientY-y0)+'px'});
    },()=>{
      const r=box?.getBoundingClientRect();
      box?.remove();
      if(!App.pages.includes(p)) return;
      const wide=r&&r.width>12,o=mkText(p,'',!wide),L=layoutText(o);
      if(wide){
        o.w=Math.max(o.size*2,r.width/App.z);o.h=L.H;
        const TL=clientToNative(v,r.left,r.top),[cx,cy]=rotVec(o.w/2,o.h/2,o.rot);
        o.x=TL.x+cx-o.w/2;o.y=TL.y+cy-o.h/2;
      }else{
        o.w=L.W;o.h=L.H;
        const [cx,cy]=rotVec(o.w/2-L.pad,o.h/2-(L.pad+L.lh/2),o.rot);
        o.x=hit.x+cx-o.w/2;o.y=hit.y+cy-o.h/2;
      }
      History.push('Add text');
      p.objs.push(o);Viewer.refresh(p);
      TextEdit.start(o,p,{isNew:true,noHistory:true,caret:0});
    },()=>box?.remove());
  }
});

/* ===== Keyboard and paste ===== */
function textTargets(){
  if(TextEdit.on) return {list:[TextEdit.on.o],p:TextEdit.on.p};
  const L=Sel.objs().filter(o=>o.type==='text'&&!o.locked);
  return L.length&&App.tool==='select'&&focusFree()&&!Mode.cur?{list:L,p:Sel.p}:null;
}
{
  const bookmark=Keys.m.get('mod+b').fn;
  Keys.bind('mod+b',e=>{const t=textTargets();if(t){setTextProp(t.list,t.p,'bold',!t.list[0].bold,'bar');return;}if(isTyping(e.target)) return false;return bookmark(e);},{inInput:true});
  Keys.bind('mod+i',()=>{const t=textTargets();if(!t) return false;setTextProp(t.list,t.p,'italic',!t.list[0].italic,'bar');},{inInput:true});
  const enterPrev=Keys.m.get('enter').fn;
  const editSel=()=>{
    const o=Sel.objs()[0];
    if(Sel.ids.size!==1||o?.type!=='text'||App.tool!=='select'||Mode.cur||!focusFree()) return false;
    TextEdit.start(o,Sel.p,{caret:String(o.text||'').length});
  };
  Keys.bind('enter',e=>{if(Mode.cur?.enter) return enterPrev(e);return editSel();});
  Keys.bind('f2',editSel);
  const pasteImg=Hooks.paste;
  Hooks.paste=(e,c)=>pasteImg(e,c)||pasteText(e,c);
}
/* c (from the paste listener): {at} the page and point under the pointer, or no point for the visible middle; a call without c lands on the visible middle of the current page, as it always did */
function pasteText(e,c){
  const t=(e.clipboardData?.getData('text/plain')||'').replace(/\r\n?/g,'\n').replace(/\t/g,' ');
  if(!t.trim()||isFolioStamp(t)||(Clip.items&&Clip.loose)) return false;
  const pl=c?pastePlace(c.at):null,p=pl?pl.p:App.pages[App.cur];
  if(!p) return false;
  e.preventDefault();
  const cut=t.length>20000,t1=cut?t.slice(0,graphemeSnap(t,20000)):t;
  let longest=0;
  for(const l of t1.split('\n')) if(l.length>longest) longest=l.length;
  const o=mkText(p,t1,longest<=70);
  if(cut) toast('Pasted the first 20,000 characters.');
  if(!o.auto) o.w=dispSize(p).w*0.6;
  const L=layoutText(o);
  o.w=o.auto?L.W:o.w;o.h=L.H;
  if(pl&&c.at?.p===p){/* the first line starts at the pointer, as Add text does */
    const [cx,cy]=rotVec(o.w/2-L.pad,o.h/2-(L.pad+L.lh/2),o.rot);
    o.x=pl.x+cx-o.w/2;o.y=pl.y+cy-o.h/2;
  }else{
    const vc=pl?{x:pl.x,y:pl.y}:viewCenter(p);
    o.x=vc.x-o.w/2;o.y=vc.y-o.h/2;
  }
  keepInside(o,p);
  History.push('Paste text');
  p.objs.push(o);objsChanged(p);
  if(App.tool!=='select') setTool('select');
  Sel.set(p.id,[o.id]);
  return true;
}
let lastDown=null;
Boot.push(()=>$('#desk').addEventListener('pointerdown',e=>{lastDown={x:e.clientX,y:e.clientY,t:performance.now()};},true));
Boot.push(()=>{if(document.fonts) for(const f of ['400 16px Arimo','700 16px Arimo','400 16px Tinos','400 16px Cousine']) document.fonts.load(f).then(()=>{Measure.reset();refitAll();},()=>{});});
