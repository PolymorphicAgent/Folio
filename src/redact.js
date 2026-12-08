
/* ===== Stage 3 part 2: Find and Redact ===== */
Object.assign(ICONS,{
  find:'<circle cx="10.5" cy="10.5" r="6"/><path d="M15 15l5 5"/>',
  up:'<path d="M6.5 14.5 12 9l5.5 5.5"/>',
  down:'<path d="M6.5 9.5 12 15l5.5-5.5"/>',
  redText:'<path d="M4 7.5h16M4 12h10"/><rect x="3.5" y="15" width="17" height="4.5" rx="1" fill="currentColor"/>',
  redArea:'<rect x="4" y="5" width="16" height="14" rx="1.5" stroke-dasharray="3 2.4"/><rect x="7.5" y="9" width="9" height="6" rx=".5" fill="currentColor"/>',
  redApply:'<rect x="3.5" y="6" width="11" height="5" rx="1" fill="currentColor"/><path d="M3.5 15h8M13.5 17l2.5 2.5 5-5.5"/>',
  clean:'<path d="M5 20.5h14M7 20.5l1.5-8h7l1.5 8M10 12.5V5a2 2 0 0 1 4 0v7.5"/>'
});

/* ===== Find and redaction geometry (pure; unit-tested) ===== */
const LIGS={'\uFB00':'ff','\uFB01':'fi','\uFB02':'fl','\uFB03':'ffi','\uFB04':'ffl','\uFB05':'st','\uFB06':'st'};
/* Lowercase that keeps every character at its index */
const foldCase=s=>{let o='';for(const ch of s){const l=ch.toLowerCase();o+=l.length===ch.length?l:ch;}return o;};
/* A page's searchable text: runs in content order, one space between lines and wide gaps, ligatures spelled out.
   map[i] is [run index, character index] for character i (null for spaces added between runs). */
function pageText(items){
  let s='',prev=null;
  const map=[],add=(ch,at)=>{if(ch===' '&&(!s.length||s[s.length-1]===' ')) return;s+=ch;map.push(at);};
  items.forEach((it,k)=>{
    if(!it.str) return;
    if(prev){
      const same=Math.abs(prev.ang-it.ang)<1&&Math.abs(prev.uy-it.uy)<0.35*Math.min(prev.size,it.size);
      if(!same||it.ux-(prev.ux+prev.w)>0.18*it.size) add(' ',null);
    }
    for(let c=0;c<it.str.length;c++){const ch=it.str[c],e=LIGS[ch]||(/\s/.test(ch)?' ':ch);for(const x of e) add(x,[k,c]);}
    prev=it;
  });
  return {s,map};
}
const WORDCH=/[\p{L}\p{N}_]/u;
/* Non-overlapping matches as [start, end) in the page text */
function findIn(T,q,opt={}){
  const Q=(opt.case?q:foldCase(q)).replace(/\s+/g,' ').trim();
  if(!Q) return [];
  const S=opt.case?T.s:(T.low??=foldCase(T.s)),out=[];
  for(let i=S.indexOf(Q);i>=0;i=S.indexOf(Q,i+1)){
    const e=i+Q.length;
    if(opt.word&&((i>0&&WORDCH.test(S[i-1]))||(e<S.length&&WORDCH.test(S[e])))) continue;
    out.push([i,e]);i=e-1;
  }
  return out;
}
/* A match back to text pieces {k, c0, c1}, ready for quadsOf */
function rangeSegs(T,a,b){
  const segs=[];
  for(let i=a;i<b;i++){
    const m=T.map[i];
    if(!m) continue;
    const L=segs[segs.length-1];
    if(L&&L.k===m[0]){L.c0=Math.min(L.c0,m[1]);L.c1=Math.max(L.c1,m[1]+1);}
    else segs.push({k:m[0],c0:m[1],c1:m[1]+1});
  }
  return segs;
}
/* A point of a box given in box-relative 0–1 units (rotation included) */
function boxPt(o,u,v){const [dx,dy]=rotVec((u-0.5)*o.w,(v-0.5)*o.h,o.rot||0);return [o.x+o.w/2+dx,o.y+o.h/2+dy];}
const FULLQ=[[0,0,1,0,0,1,1,1]];
/* Redaction marks keep their quads relative to the box (0–1), so moving or resizing the mark carries them along */
const redQuads=o=>(o.q||FULLQ).map(q=>[...boxPt(o,q[0],q[1]),...boxPt(o,q[2],q[3]),...boxPt(o,q[4],q[5]),...boxPt(o,q[6],q[7])]);
function redFromQuads(quads){
  const B=markupBox(quads),r4=v=>Math.round(v*1e4)/1e4;
  return {x:B.x,y:B.y,w:B.w,h:B.h,rot:0,q:B.q.map(q=>q.map((v,i)=>r4(i%2?v/B.h:v/B.w)))};
}
const objQuad=o=>[...boxPt(o,0,0),...boxPt(o,1,0),...boxPt(o,0,1),...boxPt(o,1,1)];
/* Do two convex quads overlap (separating axis test; just touching doesn't count)? */
function quadsHit(A,B){
  const P=q=>[[q[0],q[1]],[q[2],q[3]],[q[6],q[7]],[q[4],q[5]]],a=P(A),b=P(B);
  for(const poly of [a,b]) for(let i=0;i<4;i++){
    const [x1,y1]=poly[i],[x2,y2]=poly[(i+1)%4],nx=y1-y2,ny=x2-x1;
    if(!nx&&!ny) continue;
    let a0=Infinity,a1=-Infinity,b0=Infinity,b1=-Infinity;
    for(const [x,y] of a){const d=x*nx+y*ny;a0=Math.min(a0,d);a1=Math.max(a1,d);}
    for(const [x,y] of b){const d=x*nx+y*ny;b0=Math.min(b0,d);b1=Math.max(b1,d);}
    if(a1<=b0+1e-9||b1<=a0+1e-9) return false;
  }
  return true;
}
/* ===== end of find and redaction geometry ===== */

/* ===== Find bar (Ctrl+F) ===== */
const Find={
  el:null,inp:null,count:null,markBtn:null,opt:{case:false,word:false},hits:[],cur:-1,tok:0,busy:false,
  build(){
    const keep=e=>e.preventDefault(),ib=(ic,label,fn)=>h('button',{type:'button',class:'ib',title:label,'aria-label':label,html:icon(ic,'i s'),onpointerdown:keep,onclick:fn});
    const tog=(k,text,label)=>{
      const b=h('button',{type:'button',class:'fb-t',title:label,'aria-label':label,'aria-pressed':'false',onpointerdown:keep,onclick:()=>{this.opt[k]=!this.opt[k];b.setAttribute('aria-pressed',String(this.opt[k]));this.run();}},text);
      return b;
    };
    this.inp=h('input',{class:'field',type:'search',placeholder:'Find in document','aria-label':'Find in document',autocomplete:'off',spellcheck:'false',enterkeyhint:'search'});
    this.count=h('span',{class:'fb-count','aria-live':'polite'});
    this.markBtn=h('button',{type:'button',class:'btn sm danger',hidden:true,onpointerdown:keep,onclick:()=>Redact.markHits()});
    this.el=h('div',{class:'findbar',role:'search',hidden:true},this.inp,this.count,ib('up','Previous (Shift+Enter)',()=>this.go(-1)),ib('down','Next (Enter)',()=>this.go(1)),
      tog('case','Aa','Match case'),tog('word','“ab”','Whole words only'),this.markBtn,ib('x','Close (Esc)',()=>this.close()));
    this.inp.addEventListener('input',()=>this.soon());
    this.inp.addEventListener('keydown',e=>{
      if(e.key==='Enter'){e.preventDefault();e.stopPropagation();if(this.busy&&!this.hits.length) return;this.go(e.shiftKey?-1:1);}
      else if(e.key==='Escape'){e.preventDefault();e.stopPropagation();this.close();}
    });
    document.body.append(this.el);
    new ResizeObserver(()=>this.place()).observe($('#desk'));
  },
  open(){
    if(!App.pages.length) return;
    if(!this.el) this.build();
    const was=!this.el.hidden;
    this.el.hidden=false;this.place();
    const s=getSelection(),t=s&&!s.isCollapsed&&inTextLayer(s.anchorNode)?s.toString().replace(/\s+/g,' ').trim():'';
    if(t&&t.length<80&&t!==this.inp.value){this.inp.value=t;this.run();}
    else if(!was&&this.inp.value) this.run();
    this.inp.focus();this.inp.select();
    this.mark();
  },
  close(){
    if(!this.el||this.el.hidden) return;
    this.el.hidden=true;this.tok++;this.busy=false;this.hits=[];this.cur=-1;this.paint();
    $('#desk').focus({preventScroll:true});
  },
  place(){
    if(!this.el||this.el.hidden) return;
    const r=$('#desk').getBoundingClientRect();
    this.el.style.top=(r.top+10)+'px';this.el.style.right=Math.max(8,innerWidth-r.right+18)+'px';
  },
  soon:debounce(()=>Find.run(),200),
  async run(){
    const tok=++this.tok,q=this.inp.value,start=App.cur;
    this.hits=[];this.cur=-1;this.paint();
    if(!q.trim()){this.busy=false;this.status();return;}
    this.busy=true;this.status();
    const pages=[...App.pages];
    for(let i=0;i<pages.length;i++){
      const p=pages[i];
      if(p.src==null&&!TextModel.has(p)) continue;
      const m=await TextModel.get(p);
      if(tok!==this.tok) return;
      if(!m) continue;
      const T=m._ft||(m._ft=pageText(m.items));
      for(const [a,b] of findIn(T,q,this.opt)){
        const Q=quadsOf(m.items,rangeSegs(T,a,b));
        if(Q.quads.length&&!redHit(p,Q.quads)) this.hits.push({p,quads:Q.quads,text:Q.text});/* redacted text isn't found */
      }
      if(this.cur<0&&i>=start&&this.hits.some(x=>App.pages.indexOf(x.p)>=start)){this.cur=this.hits.findIndex(x=>App.pages.indexOf(x.p)>=start);this.show();}
      if(i%8===7){this.status(i+1,pages.length);this.paint();await sleep(0);if(tok!==this.tok) return;}
    }
    this.busy=false;
    if(this.cur<0&&this.hits.length){this.cur=0;this.show();}
    this.paint();this.status();
  },
  status(done,total){
    const n=this.hits.length,c=this.count;
    if(!c) return;
    c.textContent=!this.inp.value.trim()?'':this.busy?(n?`${n}+ found`:total?`Searching ${done} of ${total}`:'Searching…'):n?`${this.cur+1} of ${n}`:'No results';
    this.el.classList.toggle('none',!this.busy&&!!this.inp.value.trim()&&!n);
    this.mark();
  },
  mark(){
    if(!this.markBtn) return;
    const n=this.hits.length;
    this.markBtn.hidden=App.group!=='redact'||!n||this.busy;
    this.markBtn.textContent=`Mark ${n===1?'it':plural(n,'result')} for redaction`;
  },
  go(d){
    const n=this.hits.length;
    if(!n){if(!this.busy) flash('No results');return;}
    this.cur=((this.cur<0?(d>0?-1:0):this.cur)+d+n)%n;
    this.show();
  },
  show(){
    const H=this.hits[this.cur];
    if(!H) return;
    this.paint();this.status();
    const v=viewOf(H.p),i=App.pages.indexOf(H.p);
    if(!v||i<0) return;
    const xs=H.quads.flatMap(q=>[q[0],q[2],q[4],q[6]]),ys=H.quads.flatMap(q=>[q[1],q[3],q[5],q[7]]);
    const a=nativeToClient(v,Math.min(...xs),Math.min(...ys)),b=nativeToClient(v,Math.max(...xs),Math.max(...ys)),r=$('#desk').getBoundingClientRect();
    const top=Math.min(a.y,b.y),bot=Math.max(a.y,b.y),lft=Math.min(a.x,b.x),rgt=Math.max(a.x,b.x);
    if(top<r.top+60||bot>r.bottom-20||lft<r.left||rgt>r.right) goToPage(i,rotOf(H.p)?{}:{y:Math.max(0,Math.min(...ys)-110)});
  },
  /* Highlights live in a "find" layer on each page */
  paint(){
    const by=new Map();
    this.hits.forEach((x,i)=>{if(!by.has(x.p.id)) by.set(x.p.id,[]);by.get(x.p.id).push([x,i]);});
    for(const v of Viewer.views.values()){
      const L=by.get(v.p.id);
      if(!L){if(v.layers.find){v.layers.find.remove();delete v.layers.find;}continue;}
      const p=v.p,vw=p.view[2]-p.view[0],vh=p.view[3]-p.view[1],ly=v.layer('find');
      ly.innerHTML=`<svg viewBox="0 0 ${vw} ${vh}" preserveAspectRatio="none">${L.map(([x,i])=>x.quads.map(q=>`<polygon class="${i===this.cur?'cur':''}" points="${q[0]},${q[1]} ${q[2]},${q[3]} ${q[6]},${q[7]} ${q[4]},${q[5]}"/>`).join('')).join('')}</svg>`;
    }
  }
};
Actions.add({id:'find',label:'Find',icon:'find',kbd:`${MOD}F`,run:()=>Find.open()});
group('view').items.push('|','find');
Keys.bind('mod+f',e=>{if(!App.pages.length) return false;Find.open();},{inInput:true});
Keys.bind(['f3','mod+g'],()=>{if(!Find.el||Find.el.hidden){Find.open();return;}Find.go(1);});
Keys.bind(['shift+f3','mod+shift+g'],()=>{if(Find.el&&!Find.el.hidden) Find.go(-1);});
bus.on('pages',()=>{if(Find.el&&!Find.el.hidden&&Find.inp.value.trim()) Find.soon();});
bus.on('reset',()=>{Find.close();});
bus.on('group',()=>Find.mark());

/* ===== Redaction marks ===== */
ObjTypes.redact={
  label:'redaction mark',keepAspect:()=>false,
  make(){return h('div','ob ob-red');},
  paint(o,el){
    place(el,o);
    const s=svgIn(el,1,1),k=JSON.stringify(o.q||0);
    if(s._k===k) return;
    s._k=k;
    s.innerHTML=(o.q||FULLQ).map(q=>`<polygon points="${q[0]},${q[1]} ${q[2]},${q[3]} ${q[6]},${q[7]} ${q[4]},${q[5]}"/>`).join('');
  },
  panel(o){return h('section','sec',h('h2',null,'Redaction'),o.txt?h('p','cm-quote',o.txt):null,
    h('p','op-note','Marked, not yet removed. Choose Apply redactions to black it out and remove what’s underneath.'));}
};
/* Mark text: drag across it, like the highlight tool; anywhere else (or with Mark area) a rectangle */
function redDown(e,hit,area){
  if(e.button!==0||!hit) return;
  e.preventDefault();
  if(TextEdit.on) TextEdit.done();
  getSelection()?.removeAllRanges();
  const v=hit.v,p=hit.p,P0={x:hit.x,y:hit.y},pin=pinAt(v,e);let x0=e.clientX,y0=e.clientY;
  let m=area?null:TextModel.peek(p),a=m?charAt(m.items,P0,0.8):null,mode=null,o=null,box=null;
  if(!area&&!m&&(p.src!=null||TextModel.has(p))) TextModel.get(p).then(mm=>{if(mm&&!mode){m=mm;a=charAt(m.items,P0,0.8);}});
  Drag.track(e,ev=>{({x:x0,y:y0}=pin());
    if(!mode){if(Math.hypot(ev.clientX-x0,ev.clientY-y0)<4) return;mode=a?'text':'area';}
    if(mode==='text'){
      const Q=quadsOf(m.items,segsBetween(m.items,a,charAt(m.items,clientToNative(v,ev.clientX,ev.clientY))));
      if(!Q.quads.length){if(o){o.q=[];paintObj(v,o);}return;}
      if(!o){History.push('Mark for redaction');o={id:uid('o'),type:'redact',...redFromQuads(Q.quads),txt:Q.text.slice(0,500)};p.objs.push(o);syncObjs(v);}
      else Object.assign(o,redFromQuads(Q.quads),{txt:Q.text.slice(0,500)});
      paintObj(v,o);
    }else{
      if(!box){box=h('div','zbox redb');document.body.append(box);}
      Object.assign(box.style,{left:Math.min(x0,ev.clientX)+'px',top:Math.min(y0,ev.clientY)+'px',width:Math.abs(ev.clientX-x0)+'px',height:Math.abs(ev.clientY-y0)+'px'});
    }
  },()=>{
    if(mode==='text'&&o){
      if(!o.q.length){p.objs.splice(p.objs.indexOf(o),1);History.drop();Viewer.refresh(p);return;}
      markDirty();Viewer.refresh(p);
    }else if(mode==='area'&&box){
      const r=box.getBoundingClientRect(),R=rotOf(p);
      box.remove();
      if(r.width<4||r.height<4||!App.pages.includes(p)) return;
      const C=clientToNative(v,r.left+r.width/2,r.top+r.height/2),w=r.width/App.z,hh=r.height/App.z;
      History.push('Mark for redaction');
      p.objs.push({id:uid('o'),type:'redact',x:C.x-w/2,y:C.y-hh/2,w,h:hh,rot:R?360-R:0});
      markDirty();Viewer.refresh(p);
    }
  },()=>{box?.remove();if(o) History.revert();});
}
for(const [id,label,icon,key,area] of [['redtext','Mark text','redText','t',false],['redarea','Mark area','redArea','a',true]]){
  Tools.add({id,label,icon,key,
    enter(){status(area?'Drag to mark an area for redaction.':'Drag across text to mark it for redaction, or drag anywhere else to mark an area.');if(!area) for(const v of Viewer.views.values()) if(v.visible&&v.p.src!=null) TextModel.get(v.p);},
    leave(){status('');},
    down(e,hit){redDown(e,hit,area);}
  });
}

/* ===== Applying redactions =====
   Until export can rewrite content streams (stage 4), an affected PDF page is replaced by an image of itself with
   the marks painted black, so nothing under them survives. Image objects under a mark are blacked out the same way;
   other objects that touch a mark are removed. */
async function drawImgObj(x,o,S){
  const a=App.assets.get(o.asset);
  if(!a) return;
  const d=await decodeImg(a.blob);
  try{
    const W=d.img.naturalWidth,H=d.img.naturalHeight,cr=o.crop||{x:0,y:0,w:1,h:1};
    x.save();x.globalAlpha=o.opacity??1;
    x.translate((o.x+o.w/2)*S,(o.y+o.h/2)*S);x.rotate((o.rot||0)*D2R);x.scale(o.flipH?-1:1,o.flipV?-1:1);
    x.drawImage(d.img,cr.x*W,cr.y*H,cr.w*W,cr.h*H,-o.w/2*S,-o.h/2*S,o.w*S,o.h*S);
    x.restore();
  }finally{URL.revokeObjectURL(d.url);}
}
function fillQuads(x,quads,S){
  x.fillStyle='#000';
  for(const q of quads){x.beginPath();x.moveTo(q[0]*S,q[1]*S);x.lineTo(q[2]*S,q[3]*S);x.lineTo(q[6]*S,q[7]*S);x.lineTo(q[4]*S,q[5]*S);x.closePath();x.fill();}
}
/* Field values the user filled in, drawn into the page image */
async function drawFields(x,p,S){
  const m=await FieldModel.get(p);
  for(const f of m?.fields||[]){
    const k=fkey(p,f);
    if(!Object.hasOwn(App.fields,k)) continue;
    const v=App.fields[k];
    if(sameVal(v,f.orig)) continue;
    const X=f.x*S,Y=f.y*S,W=f.w*S,H=f.h*S;
    x.save();x.beginPath();x.rect(X,Y,W,H);x.clip();
    if(f.t==='check'||f.t==='radio'){
      const on=v===f.on;
      if(on!==(f.orig===f.on)){
        if(!on){x.fillStyle=f.bg||'#fff';x.fillRect(X,Y,W,H);}
        else{
          const s=Math.min(W,H)/24;
          x.translate(X+(W-24*s)/2,Y+(H-24*s)/2);x.scale(s,s);x.fillStyle=x.strokeStyle=f.color;
          if(f.t==='check'){x.lineWidth=3;x.lineCap=x.lineJoin='round';x.stroke(new Path2D('M5 12.5l4.5 4.5L19 7.5'));}
          else{x.beginPath();x.arc(12,12,5.5,0,7);x.fill();}
        }
      }
    }else{
      const s=f.t==='choice'?[].concat(v).map(z=>f.opts.find(o=>o.v===z)?.l??z).join(', '):String(v??'');
      if(!emptyVal(f.orig)){x.fillStyle=f.bg||'#fff';x.fillRect(X,Y,W,H);}
      const z=fieldSize(f,s)*S,lines=f.multi?s.split('\n'):[s];
      x.font=`${z}px ${ffam(f.font)}`;x.fillStyle=f.color;
      x.textAlign=['left','center','right'][f.align]||'left';
      const tx=f.align===1?X+W/2:f.align===2?X+W-2*S:X+2*S;
      if(f.multi){x.textBaseline='top';lines.forEach((L,i)=>x.fillText(L,tx,Y+2*S+i*z*1.15));}
      else{x.textBaseline='middle';x.fillText(s,tx,Y+H/2);}
    }
    x.restore();
  }
}
/* Pages of text stay PNG (crisp black boxes); pages full of photos become JPEG. Colors are counted coarsely,
   so the many grays of smoothed text don't look like a photo. */
function photoLike(c){
  const t=document.createElement('canvas');
  t.width=t.height=64;
  const x=t.getContext('2d');
  x.imageSmoothingEnabled=false;x.drawImage(c,0,0,64,64);
  const d=x.getImageData(0,0,64,64).data,seen=new Set();
  for(let i=0;i<d.length;i+=4){seen.add((d[i]>>4)<<8|(d[i+1]>>4)<<4|(d[i+2]>>4));if(seen.size>200) return true;}
  return false;
}
/* An image object's pixels under the marks painted black: a new asset */
async function blackenImage(o,quads){
  const a=App.assets.get(o.asset);
  if(!a) return null;
  const d=await decodeImg(a.blob);
  try{
    const W=d.img.naturalWidth,H=d.img.naturalHeight,cr=o.crop||{x:0,y:0,w:1,h:1},cx=o.x+o.w/2,cy=o.y+o.h/2;
    const c=document.createElement('canvas');
    c.width=W;c.height=H;
    const x=c.getContext('2d');
    x.drawImage(d.img,0,0);
    const px=(X,Y)=>{const [lx,ly]=rotVec(X-cx,Y-cy,-(o.rot||0));let u=lx/o.w+0.5,v=ly/o.h+0.5;if(o.flipH) u=1-u;if(o.flipV) v=1-v;return [(cr.x+u*cr.w)*W,(cr.y+v*cr.h)*H];};
    fillQuads(x,quads.map(q=>[...px(q[0],q[1]),...px(q[2],q[3]),...px(q[4],q[5]),...px(q[6],q[7])]),1);
    const e=await canvasBlob(c,a.kind==='png');
    c.width=c.height=0;
    if(!e) return null;
    const n=await Img.wrap({name:String(a.name||'Image').replace(/\.[a-z0-9]{2,4}$/i,'')+' (redacted).'+e.ext,dpi:a.dpi||0,date:0,notes:['Redacted'],kind:e.ext==='png'?'png':'jpeg',
      bytes:new Uint8Array(await e.blob.arrayBuffer()),rw:W,rh:H,orient:1,alpha:a.alpha});
    return Img.adopt(n);
  }finally{URL.revokeObjectURL(d.url);}
}
const Redact={
  count(){let n=0,pg=0;for(const p of App.pages){const k=p.objs.filter(o=>o.type==='redact').length;n+=k;if(k) pg++;}return {n,pg};},
  markHits(){
    const H=Find.hits;
    if(!H.length) return;
    History.push('Mark for redaction');
    const touched=new Set();
    for(const x of H){x.p.objs.push({id:uid('o'),type:'redact',...redFromQuads(x.quads),txt:x.text.slice(0,500)});touched.add(x.p);}
    for(const p of touched) Viewer.refresh(p);
    markDirty();
    toast(`Marked ${plural(H.length,'result')} for redaction. Choose Apply redactions to remove ${H.length===1?'it':'them'}.`);
  },
  async apply(){
    const {n,pg}=this.count();
    if(!n){toast('Mark text or areas first, with Mark text or Mark area.');return;}
    const ok=await Dialog.confirm('Apply redactions?',`${plural(n,'marked area')} on ${plural(pg,'page')} will be blacked out, and what’s underneath removed. Those pages become images, so their text can no longer be selected or searched. Objects you added that touch a mark are blacked out (images) or removed. You can undo this until you close the document.`,'Apply redactions','danger');
    if(!ok) return;
    Busy.start('Applying redactions');
    let done=0;
    try{
      History.push('Apply redactions');
      for(let i=0;i<App.pages.length;i++){
        const p=App.pages[i],marks=p.objs.filter(o=>o.type==='redact');
        if(!marks.length) continue;
        App.pages[i]=await this.page(p,marks);done++;
      }
    }catch(e){console.warn('redact',e);toast('Redaction couldn’t be applied to every page. Undo and try again.',{kind:'err'});}
    finally{Busy.end();}
    Sel.clear();markDirty();Viewer.build();
    toast(`Redacted ${plural(done,'page')}`,{action:{label:'Undo',run:()=>History.undoNow()}});
  },
  async page(p,marks){
    const quads=marks.flatMap(redQuads),hits=o=>{const q=objQuad(o);return quads.some(m=>quadsHit(q,m));};
    const keep=[],np=blankPage(p.w,p.h);
    Object.assign(np,{rot0:p.rot0,rot:p.rot,crop:p.crop?{...p.crop}:null});
    if(p.src!=null){
      const src=App.sources.get(p.src),page=await src.pdf.getPage(p.si+1);
      const S=Math.min(250/72,Math.sqrt(24e6/(p.w*p.h))),c=await paintPage(page,S,{p},p.hid),x=c.getContext('2d');/* {p}: comments deleted from the file stay out */
      for(const o of p.objs) if(o.type==='image'&&o.from) await drawImgObj(x,o,S);
      if(c._over){x.drawImage(c._over,0,0);c._over.width=c._over.height=0;}
      for(const o of p.objs) if(o.type==='patch'&&!seeThrough(o,c._covers)){
        x.save();x.translate((o.x+o.w/2)*S,(o.y+o.h/2)*S);x.rotate((o.rot||0)*D2R);
        for(const [rx,ry,rw,rh,col] of o.rects||[]){x.fillStyle=col;x.fillRect((rx-o.w/2)*S,(ry-o.h/2)*S,rw*S,rh*S);}
        x.restore();
      }
      await drawFields(x,p,S);
      fillQuads(x,quads,S);
      const e=await canvasBlob(c,!photoLike(c));
      c.width=c.height=0;
      const a=await Img.wrap({name:`${baseName(src.name||'PDF')} page ${App.pages.indexOf(p)+1} (redacted).${e.ext}`,dpi:S*72,date:0,notes:['Redacted page'],
        kind:e.ext==='png'?'png':'jpeg',bytes:new Uint8Array(await e.blob.arrayBuffer()),rw:Math.round(p.w*S),rh:Math.round(p.h*S),orient:1,alpha:false});
      keep.push({id:uid('o'),type:'image',asset:Img.adopt(a),x:0,y:0,w:p.w,h:p.h,rot:0,locked:true,red:true});
    }
    for(const o of p.objs){
      if(o.type==='redact'||o.type==='patch'||(p.src!=null&&o.type==='image'&&o.from)) continue;
      if(!hits(o)){keep.push(o);continue;}
      if(o.type==='image'){const id=await blackenImage(o,quads);if(id){delete o.from;o.asset=id;keep.push(o);}}
    }
    if(p.src==null) for(const m of marks) keep.push({id:uid('o'),type:'shape',shape:'rect',fill:'#000000',x:m.x,y:m.y,w:m.w,h:m.h,rot:m.rot||0,locked:true});
    np.objs=keep;
    return np;
  }
};

/* ===== Remove hidden information ===== */
App.clean={};
{
  const snap0=History.snap,rest0=History.restore;
  History.snap=label=>({...snap0(label),clean:JSON.stringify(App.clean)});
  History.restore=s=>{App.clean=s.clean?JSON.parse(s.clean):{};rest0(s);};
  const by0=FileCm.byPage.bind(FileCm);
  FileCm.byPage=()=>App.clean.annots?new Map():by0();
}
async function hiddenInfo(){
  if(!App.pages.length) return;
  const srcs=[...new Set(App.pages.map(p=>p.src).filter(s=>s!=null))].map(id=>App.sources.get(id)).filter(Boolean);
  Busy.start('Looking for hidden information');
  let att=0,js=0;
  try{
    for(const s of srcs){
      try{att+=Object.keys(await s.pdf.getAttachments()||{}).length;}catch(e){}
      try{js+=((await s.pdf.getJavaScript())||[]).length;}catch(e){}
    }
    await FileCm.load();
  }finally{Busy.end();}
  const meta=META.filter(([k])=>String(App.meta[k]||'').trim()).length+(srcs.some(s=>s.meta?.info?.Creator||s.meta?.info?.Producer||s.meta?.metadata)?1:0);
  const ours=App.pages.reduce((n,p)=>n+p.objs.filter(o=>o.ann).length,0),theirs=App.clean.annots?0:FileCm.list.filter(e=>!(App.clean.gone||[]).some(x=>x.id===e.id)).length,bm=App.outline.length;
  const rows=[['meta','Document properties and metadata',meta?'Title, author, creator app and similar details':'None found',meta],
    ['bm','Bookmarks',bm?plural(bm,'bookmark'):'None',bm],['ours','Comments you added',ours?plural(ours,'comment'):'None',ours],
    ['annots','Comments already in the file',theirs?plural(theirs,'comment'):'None',theirs],['files','Attached files',att?plural(att,'attachment'):'None',att],
    ['js','Scripts (JavaScript)',js?plural(js,'script'):'None',js]];
  const boxes={},body=h('div','hid-list',h('p','op-note','Choose what to take out. Items marked “when saved” are left out of the PDF you save.'),
    ...rows.map(([k,label,detail,n])=>{
      boxes[k]=h('input',{type:'checkbox',checked:!!n,disabled:!n||null});
      return h('label','chk hid-row',boxes[k],h('span',null,h('b',null,label),h('span','op-note',detail+(n&&['annots','files','js'].includes(k)?' (when saved)':''))));
    }));
  const ok=await Dialog.open({title:'Remove hidden information',body,actions:[{label:'Cancel',value:false},{label:'Remove',kind:'danger',value:true}]});
  if(!ok) return;
  const pick=k=>boxes[k].checked&&!boxes[k].disabled;
  if(!rows.some(([k])=>pick(k))) return;
  History.push('Remove hidden information');
  if(pick('meta')){for(const [k] of META) App.meta[k]='';App.clean.meta=true;DocPanel.update?.();}
  if(pick('bm')) App.outline=[];
  if(pick('ours')) for(const p of App.pages) if(p.objs.some(o=>o.ann)){p.objs=p.objs.filter(o=>!o.ann);Viewer.refresh(p);}
  for(const k of ['annots','files','js']) if(pick(k)) App.clean[k]=true;
  markDirty();Sel.prune();Overlay.update();Outline.render();DocPanel.update();CmList.render();
  toast('Hidden information removed');
}
Actions.add({id:'findred',label:'Find text',icon:'find',kbd:`${MOD}F`,run:()=>Find.open()});
Actions.add({id:'applyred',label:'Apply redactions',icon:'redApply',run:()=>Redact.apply()});
Actions.add({id:'hiddeninfo',label:'Remove hidden info',icon:'clean',run:()=>hiddenInfo()});
group('redact').items=['redtext','redarea','|','findred','applyred','hiddeninfo'];
group('redact').note='';
bus.on('group',id=>{if(id==='redact'&&App.pages.length) flash('Mark text or areas, then choose Apply redactions to remove them for good.');});
bus.on('reset',()=>{App.clean={};});
