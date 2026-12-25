
/* ===== Stage 2b part 2: comments =====
   A comment is any object with `ann` = {by, at, txt, mod?, re?: [{id, by, at, txt}]}; it exports as a PDF annotation.
   New types: note (sticky note), markup (highlight / underline / strikethrough over text quads), line (lines and
   arrows), ink (freehand). Rectangles and ellipses are `shape` objects with `ann`; text boxes are `text` objects with `ann`. */
Object.assign(ICONS,{
  note:'<path d="M5 4.5h14v10l-5 5H5z"/><path d="M14 19.5v-5h5M8.5 9h7M8.5 12h4.5"/>',
  highlight:'<path d="M14.5 4.5l5 5-8 8H7.5v-4z"/><path d="M11.5 7.5l5 5"/><path class="hlp" d="M3.5 20.5h11"/>',
  underline:'<path d="M7 4.5v6.5a5 5 0 0 0 10 0V4.5M5.5 20h13"/>',
  strike:'<path d="M16.2 7.6c-.6-1.6-2.2-2.6-4.1-2.6-2.4 0-4.1 1.4-4.1 3.3 0 1.2.6 2 1.7 2.6M8 16.4c.6 1.6 2.3 2.6 4.2 2.6 2.4 0 4.1-1.4 4.1-3.3 0-.7-.2-1.3-.6-1.8M4.5 12h15"/>',
  textbox:'<rect x="3.5" y="5" width="17" height="14" rx="1.5"/><path d="M8 9.5h8M12 9.5v6"/>',
  ink:'<path d="M3.5 16c2-4.5 3.6-9 5.6-9 2.6 0 .2 10 3.4 10 2.4 0 2.6-6.5 5-6.5 1.4 0 2 1.4 3 3"/>',
  rect:'<rect x="4" y="5.5" width="16" height="13" rx="1"/>',
  ellipse:'<ellipse cx="12" cy="12" rx="8.5" ry="6.5"/>',
  line:'<path d="M5 19 19 5"/>',
  arrow:'<path d="M5 19 19 5M10.5 5H19v8.5"/>',
  person:'<circle cx="12" cy="8.5" r="3.5"/><path d="M5 19.5a7 7 0 0 1 14 0"/>'
});
const NOTE=20;
const HLP=['#FFE45E','#A6E87D','#8FD0FF','#FF9FD0','#FFBE6B','#CDB2FF'];
const CM_DEF={note:{color:'#FFD43B'},hl:{color:'#FFE45E',opacity:1},ul:{color:'#1F5FD6'},so:{color:'#C62828'},
  shape:{stroke:'#C62828',sw:2,fill:null,dash:false,opacity:1},line:{color:'#C62828',sw:2,dash:false,opacity:1},ink:{color:'#C62828',sw:2,opacity:1},box:{bd:'#C62828'},eraser:{size:10,mode:'partial'}};
/* Last-used style per kind of comment, remembered across sessions */
const CmStyle={
  d:(()=>{const s=Prefs.get('cmStyle',{})||{},d={};for(const k in CM_DEF) d[k]={...CM_DEF[k],...(s[k]&&typeof s[k]==='object'?s[k]:{})};return d;})(),
  get(k){return {...this.d[k]};},
  save(k,v){
    const d=this.d[k];
    if(!d) return;
    for(const key in v) if(key in CM_DEF[k]) d[key]=v[key];
    Prefs.set('cmStyle',this.d);
    bus.emit('cmstyle',k);
  }
};
const cmKind=o=>o.type==='markup'?o.kind:o.type==='shape'?'shape':o.type==='text'?'box':o.type;
const Author={
  get(){return String(Prefs.get('author','')||'').trim()||'Guest';},
  async ask(){
    const v=await Dialog.prompt({title:'Your name',label:'New comments and replies are signed with this name.',value:Prefs.get('author',''),ok:'Save'});
    if(v==null) return;
    Prefs.set('author',v.replace(/\s+/g,' ').trim().slice(0,80));
    toast(`Comments are now signed ${Author.get()}`);
  }
};
const mkAnn=()=>({by:Author.get(),at:Date.now(),txt:''});
function fmtWhen(t){
  if(!t) return '';
  const d=new Date(t),now=new Date();
  if(d.toDateString()===now.toDateString()) return d.toLocaleTimeString(undefined,{hour:'numeric',minute:'2-digit'});
  return d.toLocaleDateString(undefined,d.getFullYear()===now.getFullYear()?{month:'short',day:'numeric'}:{year:'numeric',month:'short',day:'numeric'});
}
const fmtFull=t=>t?new Date(t).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'}):'';
const dashOf=sw=>`${Math.round(sw*300)/100} ${Math.round(sw*200)/100}`;
/* Character widths in a generic family (sans-serif, serif, monospace), for placing selections inside PDF text runs */
const CW={ctx:null,f:'',m:new Map()};
function charW(ch,fam){
  const k=fam+'\u0001'+ch;
  let v=CW.m.get(k);
  if(v===undefined){
    if(!CW.ctx) CW.ctx=document.createElement('canvas').getContext('2d');
    if(CW.f!==fam){CW.ctx.font='100px '+(fam||'sans-serif');CW.f=fam;}
    v=CW.ctx.measureText(ch).width;
    if(CW.m.size>20000) CW.m.clear();
    CW.m.set(k,v);
  }
  return v;
}

/* ===== Comment geometry (pure; unit-tested) ===== */
/* Character boundaries of a text run, as fractions of its width */
function pfx(it){
  if(it._pf) return it._pf;
  const s=it.str,n=s.length,w=new Array(n).fill(0);
  let tot=0,u=0;/* a cluster's width goes to its first unit, 0 to the rest, so no boundary falls inside it */
  for(const g of graphemes(s)){const c=charW(g,it.fam);w[u]=c;tot+=c;u+=g.length;}
  const out=[0];
  let acc=0;
  for(let i=0;i<n;i++){acc+=w[i];out.push(tot>0?acc/tot:(i+1)/n);}
  return it._pf=out;
}
/* Position of character boundary c along the run's baseline */
function uAt(it,c){const f=pfx(it)[c];return it.ux+it.w*(it.dir==='rtl'?1-f:f);}
/* Nearest character boundary to a page point. maxD limits the distance, in font sizes (vertical counts 4×). */
function charAt(items,P,maxD){
  let best=null,bd=Infinity;
  items.forEach((it,k)=>{
    if(!(it.w>0)||!it.str) return;
    const [ux,uy]=rotVec(P.x,P.y,-it.ang),t=it.uy-it.asc*it.size,b=it.uy+it.desc*it.size;
    const dy=uy<t?t-uy:uy>b?uy-b:0,dx=ux<it.ux?it.ux-ux:ux>it.ux+it.w?ux-it.ux-it.w:0,d=(dy*4+dx)/it.size;
    if(d<bd){bd=d;best={k,ux};}
  });
  if(!best||bd>(maxD??Infinity)) return null;
  const it=items[best.k],n=it.str.length;
  let c=0,cd=Infinity;
  for(const i of graphemeBounds(it.str)){const d=Math.abs(uAt(it,i)-best.ux);if(d<cd){cd=d;c=i;}}
  return {k:best.k,c};
}
/* The text between two character positions, in content order (the order a reader's selection follows) */
function segsBetween(items,a,b){
  if(!a||!b) return [];
  if(b.k<a.k||(b.k===a.k&&b.c<a.c)) [a,b]=[b,a];
  const out=[];
  for(let k=a.k;k<=b.k;k++){const c0=k===a.k?a.c:0,c1=k===b.k?b.c:items[k].str.length;if(c1>c0) out.push({k,c0,c1});}
  return out;
}
/* One quad per line of selected text, as [x1,y1, x2,y2, x3,y3, x4,y4] = top-left, top-right, bottom-left,
   bottom-right in page units (the PDF QuadPoints order), plus the selected text itself.
   X (optional, exactBoxes' provider; marking): a piece's boxes come from X.boxes(k, c0, c1) where it gives them (null: the estimate). A box with its glyphs'
   offsets (vs) joins a line only when all of them are within 0.35 of the size of that line's baseline and the angles agree: the writer takes a glyph within
   0.36 of the line, so a second run on a sloped line can't carry a word past it */
function quadsOf(items,segs,cov,X){
  const L=[];
  let text='',pit=null,brk=false;
  /* cov (optional): Map(item index -> covered [c0, c1] ranges), the characters Edit text hides: left out of the quads and the text, and no quad runs across them */
  const pieces=[];
  let prevK=-1,prevEnd=0;
  /* covered text between the previous piece and this one: another item's, or ranges of this item between them */
  const gapBefore=s=>{
    if(!cov) return false;
    for(const [k,R] of cov){
      if(k>prevK&&k<s.k) return true;
      if(k===s.k){if(R.some(r=>r[1]>(prevK===k?prevEnd:0)&&r[0]<s.c0)) return true;}
      else if(k===prevK&&R.some(r=>r[1]>prevEnd)) return true;
    }
    return false;
  };
  for(const s of segs){
    if(gapBefore(s)) brk=true;
    prevK=s.k;prevEnd=s.c1;
    const R=cov?.get(s.k);
    if(!R){if(brk&&s.c1>s.c0){pieces.push({...s,brk:true});brk=false;}else pieces.push(s);continue;}
    let at=s.c0;
    for(const [r0,r1] of R){
      if(r1<=at||r0>=s.c1) continue;
      if(r0>at){pieces.push({k:s.k,c0:at,c1:r0,brk});brk=false;}
      brk=true;at=Math.max(at,r1);
    }
    if(at<s.c1){pieces.push({k:s.k,c0:at,c1:s.c1,brk});brk=false;}else brk=true;
  }
  let pend=false;
  for(const s of pieces){
    const bk=s.brk||pend,it=items[s.k],str=it.str,B=graphemeBounds(str);
    pend=false;
    let c0=s.c0,c1=s.c1;
    if(B.length!==str.length+1){/* a selection or match edge inside a cluster covers the whole cluster */
      while(c0>0&&!B.includes(c0)) c0--;
      while(c1<str.length&&!B.includes(c1)) c1++;
    }
    if(pit&&pit!==it){
      const same=Math.abs(pit.ang-it.ang)<1&&Math.abs(pit.uy-it.uy)<0.35*Math.min(pit.size,it.size);
      if(!same||it.ux-(pit.ux+pit.w)>0.18*it.size) text+=' ';
    }
    text+=str.slice(c0,c1);pit=it;
    while(c0<c1&&/\s/.test(str[c0])) c0++;
    while(c1>c0&&/\s/.test(str[c1-1])) c1--;
    if(B.length!==str.length+1){/* a cluster led by a space is trimmed whole */
      while(c0<c1&&!B.includes(c0)) c0++;
      while(c1>c0&&!B.includes(c1)) c1--;
    }
    if(c1<=c0){pend=bk;continue;}
    let boxes=X?.boxes(s.k,c0,c1);
    if(!boxes){
      let u0=uAt(it,c0),u1=uAt(it,c1);
      if(u1<u0) [u0,u1]=[u1,u0];
      boxes=[{u0,u1,uy:it.uy}];
    }
    boxes.forEach(({u0,u1,uy,vs},i)=>{
      const t=uy-it.asc*it.size,b=uy+it.desc*it.size,q=L[L.length-1];
      if(!(bk&&!i)&&q&&Math.abs(q.ang-it.ang)<1&&Math.abs(q.uy-uy)<0.35*Math.min(q.size,it.size)&&u0-q.u1<1.5*Math.max(q.size,it.size)&&u1>q.u0-0.5*it.size&&(!vs||(Math.abs(q.ang-it.ang)<=0.02&&vs.every(v=>Math.abs(v-q.uy)<=0.35*q.size+1e-9)))){
        q.u0=Math.min(q.u0,u0);q.u1=Math.max(q.u1,u1);q.t=Math.min(q.t,t);q.b=Math.max(q.b,b);
      }else L.push({ang:it.ang,uy,size:it.size,u0,u1,t,b});
    });
  }
  const P=(q,u,v)=>rotVec(u,v,q.ang);
  return {quads:L.map(q=>[...P(q,q.u0,q.t),...P(q,q.u1,q.t),...P(q,q.u0,q.b),...P(q,q.u1,q.b)]),text:text.replace(/\s+/g,' ').trim(),lines:L.map(q=>{const [bx,by]=P(q,q.u0,q.uy);return {ang:q.ang,size:q.size,bx,by};})};
}
/* Box of a set of quads; the quads are stored relative to the box's top-left corner */
function markupBox(quads){
  const xs=[],ys=[];
  for(const q of quads) for(let i=0;i<8;i+=2){xs.push(q[i]);ys.push(q[i+1]);}
  const x=Math.min(...xs),y=Math.min(...ys),r2=v=>Math.round(v*100)/100;
  return {x,y,w:Math.max(0.5,Math.max(...xs)-x),h:Math.max(0.5,Math.max(...ys)-y),q:quads.map(q=>q.map((v,i)=>r2(v-(i%2?y:x))))};
}
/* A line is a box rotated to the line's angle: w is the length, h the stroke width, endpoints at the box's left and right */
function setLine(o,A,B){
  const dx=B.x-A.x,dy=B.y-A.y,len=Math.hypot(dx,dy);
  o.w=Math.max(0.01,len);o.h=Math.max(0.25,o.sw||1);
  if(len>1e-6) o.rot=normDeg(Math.atan2(dy,dx)/D2R);
  o.x=(A.x+B.x)/2-o.w/2;o.y=(A.y+B.y)/2-o.h/2;
}
function lineEnds(o){
  const [dx,dy]=rotVec(o.w/2,0,o.rot||0),cx=o.x+o.w/2,cy=o.y+o.h/2;
  return [{x:cx-dx,y:cy-dy},{x:cx+dx,y:cy+dy}];
}
/* Ramer–Douglas–Peucker simplification of a flat [x0,y0,x1,y1,...] list */
function simplify(pts,eps){
  const n=pts.length/2;
  if(n<3) return pts.slice();
  const keep=new Uint8Array(n),st=[[0,n-1]];
  keep[0]=keep[n-1]=1;
  while(st.length){
    const [a,b]=st.pop(),ax=pts[2*a],ay=pts[2*a+1],dx=pts[2*b]-ax,dy=pts[2*b+1]-ay,L=Math.hypot(dx,dy);
    let md=-1,mi=-1;
    for(let i=a+1;i<b;i++){
      const px=pts[2*i]-ax,py=pts[2*i+1]-ay,d=L<1e-9?Math.hypot(px,py):Math.abs(px*dy-py*dx)/L;
      if(d>md){md=d;mi=i;}
    }
    if(md>eps){keep[mi]=1;st.push([a,mi],[mi,b]);}
  }
  const out=[];
  for(let i=0;i<n;i++) if(keep[i]) out.push(pts[2*i],pts[2*i+1]);
  return out;
}
/* Ink strokes are stored normalized (0–1) inside a box padded by half the stroke width, so resizing scales them */
function setInk(o,paths){
  let x1=Infinity,y1=Infinity,x2=-Infinity,y2=-Infinity;
  for(const P of paths) for(let i=0;i<P.length;i+=2){x1=Math.min(x1,P[i]);x2=Math.max(x2,P[i]);y1=Math.min(y1,P[i+1]);y2=Math.max(y2,P[i+1]);}
  const m=Math.max(1,(o.sw||1)/2),r4=v=>Math.round(v*1e4)/1e4;
  x1-=m;y1-=m;x2+=m;y2+=m;
  o.x=x1;o.y=y1;o.w=x2-x1;o.h=y2-y1;o.rot=0;
  o.paths=paths.map(P=>P.map((v,i)=>r4(i%2?(v-y1)/o.h:(v-x1)/o.w)));
}
function inkAbs(o){
  const cx=o.x+o.w/2,cy=o.y+o.h/2,r=o.rot||0;
  return (o.paths||[]).map(P=>{
    const out=[];
    for(let i=0;i<P.length;i+=2){const [dx,dy]=rotVec((P[i]-0.5)*o.w,(P[i+1]-0.5)*o.h,r);out.push(cx+dx,cy+dy);}
    return out;
  });
}
/* Smooth SVG path through the points (quadratic curves via midpoints); sx, sy scale normalized points */
function smoothPath(P,sx,sy){
  const n=P.length/2,f=v=>Math.round(v*100)/100,X=i=>f(P[2*i]*sx),Y=i=>f(P[2*i+1]*sy);
  if(!n) return '';
  if(n===1) return `M${X(0)} ${Y(0)}h0.01`;
  let d=`M${X(0)} ${Y(0)}`;
  for(let i=1;i<n-1;i++) d+=`Q${X(i)} ${Y(i)} ${f((P[2*i]+P[2*i+2])/2*sx)} ${f((P[2*i+1]+P[2*i+3])/2*sy)}`;
  return d+`L${X(n-1)} ${Y(n-1)}`;
}
/* Line ending at (x, y), pointing along +x (dir 1) or -x (dir -1) */
function headSvg(kind,x,y,dir,sw,c){
  if(!kind||kind==='none') return '';
  const f=v=>Math.round(v*100)/100,L=sw*3+4,W=L*0.45,r=sw*1.2+1.5,bx=x-dir*L;
  const tri=`${f(bx)},${f(y-W)} ${f(x)},${f(y)} ${f(bx)},${f(y+W)}`;
  if(kind==='open') return `<polyline points="${tri}" fill="none" stroke="${c}" stroke-width="${sw}"/>`;
  if(kind==='closed') return `<polygon points="${tri}" fill="${c}" stroke="${c}" stroke-width="${sw}"/>`;
  if(kind==='circle') return `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" fill="${c}"/>`;
  if(kind==='square') return `<rect x="${f(x-r)}" y="${f(y-r)}" width="${f(2*r)}" height="${f(2*r)}" fill="${c}"/>`;
  if(kind==='diamond'){const d=r*1.3;return `<polygon points="${f(x-d)},${f(y)} ${f(x)},${f(y-d)} ${f(x+d)},${f(y)} ${f(x)},${f(y+d)}" fill="${c}"/>`;}
  return '';
}
/* ===== end of comment geometry ===== */

/* ===== Comment object types ===== */
const cmClass=(el,o)=>el.classList.toggle('cm',!!o.ann);
/* Decides the look and the editing UI (style panels, quick bar), not the zone and not the class: an item sent behind the page's content (o.flat) keeps its comment look */
const cmLook=o=>!!(o&&(o.ann||o.flat));
/* What a comment would lose when it becomes page content: whether it has comment text, and how many replies */
const cmCount=o=>({txt:!!String(o.ann?.txt||'').trim(),re:o.ann?.re?.length||0});
const opac=(el,o)=>{el.style.opacity=o.opacity!=null&&o.opacity<1?String(o.opacity):'';};
function svgIn(el,w,hh){
  let s=el._svg;
  if(!s){s=document.createElementNS('http://www.w3.org/2000/svg','svg');s.setAttribute('class','cmsvg');s.setAttribute('preserveAspectRatio','none');el.append(s);el._svg=s;}
  const vb=`0 0 ${w} ${hh}`;
  if(s.getAttribute('viewBox')!==vb) s.setAttribute('viewBox',vb);
  return s;
}
/* A drawing's SVG is anchored at the page's origin, not at the drawing's box. Chromium rounds an SVG element's position to whole device pixels, so when the box's left or top edge moves by a fraction of a pixel (a stroke joined to the drawing, a part erased, an undo) an SVG that sits at the box drifts by up to a pixel and jumps back, a sawtooth the whole drawing shows. Here the box's left plus the SVG's left is always the page's origin, so the rounding is the same every frame; the viewBox's offset puts the strokes back where the box is, at full precision. X and Y are the numbers place() passes through zpx. */
function svgPg(el,o,v){
  let s=el._svg;
  if(!s){s=document.createElementNS('http://www.w3.org/2000/svg','svg');s.setAttribute('class','cmsvg');s.setAttribute('preserveAspectRatio','none');el.append(s);el._svg=s;}
  const X=Math.round(o.x*1000)/1000,Y=Math.round(o.y*1000)/1000,W=v?.p?.w||1000,H=v?.p?.h||1000,st=s.style;
  const vb=`${-X} ${-Y} ${W} ${H}`;
  if(s.getAttribute('viewBox')!==vb) s.setAttribute('viewBox',vb);
  const L=zpx(-X),T=zpx(-Y),Wd=zpx(W),Ht=zpx(H);
  if(st.left!==L) st.left=L;
  if(st.top!==T) st.top=T;
  if(st.width!==Wd) st.width=Wd;
  if(st.height!==Ht) st.height=Ht;
  return s;
}
const cmIcon=o=>ObjTypes[o.type]?.cmIcon?.(o)||(o.type==='note'?'note':o.type==='markup'?({hl:'highlight',ul:'underline',so:'strike'})[o.kind]||'highlight'
  :o.type==='shape'?(o.shape==='ellipse'?'ellipse':'rect'):o.type==='line'?(objLabel(o)==='arrow'?'arrow':'line'):o.type==='ink'?'ink':'textbox');
const cmColor=o=>o.type==='shape'?o.stroke||o.fill||'#868FA0':o.type==='text'?o.bd||o.color||'#868FA0':o.color||'#868FA0';
const cmOpen=(o,p)=>CmPop.open(o,p);

ObjTypes.note={
  label:'note',handles:[],noRotate:true,keepAspect:()=>true,
  make(){return h('div','ob ob-note');},
  paint(o,el){
    place(el,o);cmClass(el,o);opac(el,o);
    const s=svgIn(el,NOTE,NOTE),c=esc(o.color||CM_DEF.note.color);
    if(s._k===c) return;
    s._k=c;
    s.innerHTML=`<path d="M3 3.5h14a1.5 1.5 0 0 1 1.5 1.5v8.5a1.5 1.5 0 0 1-1.5 1.5H9.5l-4 3.5V15H3a1.5 1.5 0 0 1-1.5-1.5V5A1.5 1.5 0 0 1 3 3.5z" fill="${c}" stroke="rgba(0,0,0,.5)" stroke-width=".9" stroke-linejoin="round"/>`
      +'<path d="M5.5 7.6h9M5.5 10.6h6" stroke="rgba(0,0,0,.45)" stroke-width="1.1" stroke-linecap="round" fill="none"/>';
  },
  dbl:cmOpen,
  scaled(o){o.w=o.h=NOTE;}
};
ObjTypes.markup={
  label:o=>({hl:'highlight',ul:'underline',so:'strikethrough'})[o?.kind]||'highlight',
  handles:[],noRotate:true,fixed:true,
  make(){return h('div','ob ob-mk');},
  paint(o,el){
    place(el,o);cmClass(el,o);opac(el,o);
    el.classList.toggle('hl',o.kind==='hl');
    const s=svgIn(el,o.w,o.h),c=esc(o.color||CM_DEF.hl.color),k=[o.kind,c,o.w,o.h,JSON.stringify(o.q)].join('|');
    if(s._k===k) return;
    s._k=k;
    let out='';
    for(const q of o.q||[]){
      const pts=`${q[0]},${q[1]} ${q[2]},${q[3]} ${q[6]},${q[7]} ${q[4]},${q[5]}`;
      if(o.kind==='hl'){out+=`<polygon class="q" points="${pts}" fill="${c}"/>`;continue;}
      const t=o.kind==='ul'?0.86:0.54,ht=Math.hypot(q[4]-q[0],q[5]-q[1]),r=v=>Math.round(v*100)/100;
      out+=`<polygon class="q" points="${pts}" fill="transparent"/><line x1="${r(q[0]+(q[4]-q[0])*t)}" y1="${r(q[1]+(q[5]-q[1])*t)}" x2="${r(q[2]+(q[6]-q[2])*t)}" y2="${r(q[3]+(q[7]-q[3])*t)}" stroke="${c}" stroke-width="${r(Math.max(0.5,ht/13))}"/>`;
    }
    s.innerHTML=out;
  },
  /* Selection outline follows each highlighted line instead of the whole box */
  outline(o,v,host){
    const z=App.z,R=rotOf(v.p);
    for(const q of o.q||[]){
      const w=Math.hypot(q[2]-q[0],q[3]-q[1]),hh=Math.hypot(q[4]-q[0],q[5]-q[1]),a=Math.atan2(q[3]-q[1],q[2]-q[0])/D2R,c=deskPt(v,o.x+(q[0]+q[6])/2,o.y+(q[1]+q[7])/2);
      host.append(h('div',{class:'so-q',style:{left:(c.x-w*z/2)+'px',top:(c.y-hh*z/2)+'px',width:w*z+'px',height:hh*z+'px',transform:`rotate(${R+a}deg)`}}));
    }
  },
  dbl:cmOpen
};
ObjTypes.line={
  label:o=>(o?.a0&&o.a0!=='none')||(o?.a1&&o.a1!=='none')?'arrow':'line',
  handles:['w','e'],noKnob:true,
  make(){return h('div','ob ob-line');},
  paint(o,el){
    place(el,o);cmClass(el,o);opac(el,o);
    const s=svgIn(el,o.w,o.h),c=esc(o.color||CM_DEF.line.color),sw=o.sw||1,y=o.h/2,k=[o.w,o.h,c,sw,o.dash?1:0,o.a0,o.a1].join('|');
    if(s._k===k) return;
    s._k=k;
    s.innerHTML=`<line x1="0" y1="${y}" x2="${o.w}" y2="${y}" stroke="${c}" stroke-width="${sw}"${o.dash?` stroke-dasharray="${dashOf(sw)}"`:''}/>`+headSvg(o.a0,0,y,-1,sw,c)+headSvg(o.a1,o.w,y,1,sw,c);
  },
  /* The two handles are the endpoints: drag one and the other stays put. Shift snaps to 45°. */
  resizeDrag(e,k,o,p,v){
    const [A0,B0]=lineEnds(o),F0=k==='w'?B0:A0;
    let moved=false,ent=null;
    Drag.track(e,ev=>{
      if(!moved){if(Math.hypot(ev.clientX-e.clientX,ev.clientY-e.clientY)<2) return;moved=true;History.push('Change '+objLabel(o));ent=History.undo.at(-1);Overlay.dragging=true;}
      const F=nativeToClient(v,F0.x,F0.y);
      let dx=ev.clientX-F.x,dy=ev.clientY-F.y;
      if(ev.shiftKey){const a=Math.round(Math.atan2(dy,dx)/(Math.PI/4))*Math.PI/4,L=Math.hypot(dx,dy);dx=L*Math.cos(a);dy=L*Math.sin(a);}
      const P=clientToNative(v,F.x+dx,F.y+dy);
      if(k==='w') setLine(o,P,F0);else setLine(o,F0,P);
      paintObj(v,o);Readout.show(ev,`${Units.fmt(o.w)} ${Units.u}`);Overlay.now();
    },()=>{Drag.done();if(moved){markDirty();Viewer.refresh(p);bus.emit('geom');}Overlay.update();},
    ()=>{Drag.done();if(moved) History.revert(ent);else Overlay.update();});
  },
  scaled(o){o.h=Math.max(0.25,o.sw||1);},
  dbl:cmOpen
};
ObjTypes.ink={
  label:'drawing',keepAspect:()=>false,
  make(){return h('div','ob ob-ink');},
  paint(o,el,v){
    place(el,o);cmClass(el,o);opac(el,o);
    const P=o.paths||[],last=P[P.length-1]||[],s=svgPg(el,o,v),c=esc(o.color||CM_DEF.ink.color),sw=o.sw||1;
    /* setInk and History restores always give o.paths a new array, so the array itself says the points changed (an interior point can move with every count and the last point the same) */
    const k=[o.w,o.h,c,sw,P.length,P.reduce((n,a)=>n+a.length,0),last[last.length-2],last[last.length-1]].join('|');
    if(s._k===k&&s._p===o.paths) return;
    s._k=k;s._p=o.paths;
    const d=P.map(a=>smoothPath(a,o.w,o.h)).join('');
    s.innerHTML=`<path class="hit" d="${d}" fill="none" stroke="transparent" stroke-width="${sw+6}" stroke-linecap="round"/>`
      +`<path d="${d}" fill="none" stroke="${c}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"/>`;
  },
  dbl:cmOpen
};
/* Rectangles and ellipses: whiteout keeps its plain fill; outlined shapes draw with SVG so the stroke sits inside the box */
{
  const paint0=ObjTypes.shape.paint;
  Object.assign(ObjTypes.shape,{
    paint(o,el,v){
      if(!o.stroke&&!cmLook(o)){if(el._svg){el._svg.remove();el._svg=null;}paint0(o,el,v);cmClass(el,o);return;}
      place(el,o);cmClass(el,o);opac(el,o);
      const st=el.style;st.background=st.border=st.borderRadius='';
      const s=svgIn(el,o.w,o.h),sw=o.stroke?o.sw||1:0,W=Math.max(0,o.w-sw),H=Math.max(0,o.h-sw);
      const a=`fill="${esc(o.fill||'none')}" stroke="${esc(o.stroke||'none')}" stroke-width="${sw}"${o.dash&&sw?` stroke-dasharray="${dashOf(sw)}"`:''}`;
      s.innerHTML=o.shape==='ellipse'?`<ellipse cx="${o.w/2}" cy="${o.h/2}" rx="${W/2}" ry="${H/2}" ${a}/>`:`<rect x="${sw/2}" y="${sw/2}" width="${W}" height="${H}" ${a}/>`;
    },
    dbl:(o,p)=>{if(o.ann) CmPop.open(o,p);}
  });
}
/* Text boxes: border and background sit on the box itself, so they stay visible while typing */
{
  const paint0=ObjTypes.text.paint;
  ObjTypes.text.paint=(o,el,v)=>{
    paint0(o,el,v);cmClass(el,o);
    el.style.background=o.bg||'';el.firstChild.style.background='';
    el.style.boxShadow=o.bd?`inset 0 0 0 ${zpx(o.bw||1)} ${o.bd}`:'';
  };
  ObjTypes.text.label=o=>cmLook(o)?'text box':'text';
}

/* ===== Text markup: highlight, underline, strikethrough ===== */
const MK={hl:'Highlight',ul:'Underline',so:'Strikethrough'};
function mkMarkup(kind,Q){
  const st=CmStyle.get(kind);
  const o={id:uid('o'),type:'markup',kind,color:st.color,rot:0,...markupBox(Q.quads),sel:Q.text.slice(0,2000),ann:mkAnn()};
  if(st.opacity<1) o.opacity=st.opacity;
  return o;
}
const inTextLayer=n=>!!(n&&(n.nodeType===1?n:n.parentElement)?.closest?.('.textLayer'));
const selInText=s=>!!(s&&s.rangeCount&&!s.isCollapsed&&(inTextLayer(s.anchorNode)||inTextLayer(s.focusNode)));
/* One range over the whole selection: Firefox splits a selection around text that can't be selected (the covered text of an edit) into several ranges */
function selRange(s){
  const r0=s.getRangeAt(0);
  if(s.rangeCount<2) return r0;
  const r=r0.cloneRange();
  for(let i=1;i<s.rangeCount;i++){
    const x=s.getRangeAt(i);
    if(x.compareBoundaryPoints(Range.START_TO_START,r)<0) r.setStart(x.startContainer,x.startOffset);
    if(x.compareBoundaryPoints(Range.END_TO_END,r)>0) r.setEnd(x.endContainer,x.endOffset);
  }
  return r;
}
/* Turn the browser's text selection into markup, one comment per page it touches */
async function markRange(range,kind){
  const made=[];
  for(const v of [...Viewer.views.values()]){
    const L=v.layers.text;
    if(!L||!range.intersectsNode(L)) continue;
    const m=await TextModel.get(v.p);
    if(!m) continue;
    const ix=m.byIdx||(m.byIdx=new Map(m.items.map((it,k)=>[it.idx,k]))),segs=[];
    for(const sp of L.querySelectorAll('span')){
      const k=ix.get(sp._ti);
      if(k==null) continue;
      /* a span split around hidden text (coverText) reads as one string: each text node's offset counts the hidden text too */
      let off=0;
      const n=m.items[k].str.length;
      for(const tn of sp.childNodes){
        const len=tn.nodeType===3?tn.length:(tn.textContent||'').length,at=off;
        off+=len;
        if(tn.nodeType!==3||!range.intersectsNode(tn)) continue;
        const c0=at+(range.startContainer===tn?range.startOffset:0),c1=at+(range.endContainer===tn?range.endOffset:tn.length);
        if(Math.min(c1,n)>c0) segs.push({k,c0,c1:Math.min(c1,n)});
      }
    }
    segs.sort((a,b)=>a.k-b.k);
    const Q=quadsOf(m.items,segs,coveredOf(v.p,m));
    if(Q.quads.length) made.push({p:v.p,o:mkMarkup(kind,Q)});
  }
  if(!made.length){flash('Select text on the page first');return false;}
  History.push(MK[kind]);
  for(const {p,o} of made){p.objs.push(o);Viewer.refresh(p);}
  markDirty();getSelection()?.removeAllRanges();SelBar.hide();
  return true;
}
function markDown(e,hit,kind){
  if(e.button!==0||!hit) return;
  e.preventDefault();
  if(TextEdit.on) TextEdit.done();
  getSelection()?.removeAllRanges();
  const v=hit.v,p=hit.p,P0={x:hit.x,y:hit.y},x0=e.clientX,y0=e.clientY;
  let m=TextModel.peek(p),a=m?charAt(m.items,P0,0.8):null,mode=null,o=null,box=null,cov,ent=null;
  if(!m&&(p.src!=null||TextModel.has(p))) TextModel.get(p).then(mm=>{if(mm&&!mode){m=mm;a=charAt(m.items,P0,0.8);}});
  Drag.track(e,ev=>{
    if(!mode){
      if(Math.hypot(ev.clientX-x0,ev.clientY-y0)<4) return;
      mode=a?'text':kind==='hl'?'area':'none';
      if(mode==='text') cov=coveredOf(p,m);
      if(mode==='none'){flash(`There’s no text here to ${kind==='ul'?'underline':'strike through'}`);return;}
    }
    if(mode==='text'){
      const Q=quadsOf(m.items,segsBetween(m.items,a,charAt(m.items,clientToNative(v,ev.clientX,ev.clientY))),cov);
      if(!Q.quads.length){if(o){o.q=[];paintObj(v,o);}return;}
      if(!o){History.push(MK[kind]);ent=History.undo.at(-1);o=mkMarkup(kind,Q);p.objs.push(o);syncObjs(v);}
      Object.assign(o,markupBox(Q.quads));o.sel=Q.text.slice(0,2000);
      paintObj(v,o);
    }else if(mode==='area'){
      if(!box){box=h('div','zbox hlb');document.body.append(box);}
      Object.assign(box.style,{left:Math.min(x0,ev.clientX)+'px',top:Math.min(y0,ev.clientY)+'px',width:Math.abs(ev.clientX-x0)+'px',height:Math.abs(ev.clientY-y0)+'px'});
    }
  },ev=>{
    if(mode==='text'&&o){
      if(!o.q.length){p.objs.splice(p.objs.indexOf(o),1);History.drop(ent);Viewer.refresh(p);return;}
      markDirty();Viewer.refresh(p);
    }else if(mode==='area'&&box){
      const r=box.getBoundingClientRect();
      box.remove();
      if(r.width<4||r.height<4||!App.pages.includes(p)) return;
      const c=[[r.left,r.top],[r.right,r.top],[r.left,r.bottom],[r.right,r.bottom]].map(([x,y])=>clientToNative(v,x,y));
      History.push(MK[kind]);
      const n=mkMarkup(kind,{quads:[c.flatMap(q=>[q.x,q.y])],text:''});
      p.objs.push(n);markDirty();Viewer.refresh(p);
    }
  },()=>{box?.remove();if(o) History.revert(ent);});
}
function markTool(id,kind,key){
  Tools.add({id,label:MK[kind],icon:id,key,
    enter(){
      status(kind==='hl'?'Drag across text to highlight it, or drag anywhere else to highlight an area.':`Drag across text to ${kind==='ul'?'underline':'strike through'} it.`);
      for(const v of Viewer.views.values()) if(v.visible&&(v.p.src!=null||TextModel.has(v.p))) TextModel.get(v.p);
      const s=getSelection();
      if(selInText(s)) markRange(selRange(s),kind);
    },
    leave(){status('');},
    down(e,hit){markDown(e,hit,kind);}
  });
}
markTool('highlight','hl','k');markTool('underline','ul','u');markTool('strike','so','s');

/* ===== Sticky note ===== */
Tools.add({id:'note',label:'Note',icon:'note',key:'n',
  enter(){status('Click where the note should go.');},
  leave(){status('');},
  down(e,hit){
    if(e.button!==0||!hit) return;
    e.preventDefault();
    if(TextEdit.on) TextEdit.done();
    const p=hit.p,ob=e.target.closest?.('.ly-objs .ob'),ex=ob&&p.objs.find(x=>x.id===ob.dataset.oid&&x.type==='note');
    if(ex){setTool('select');CmPop.open(ex,p);return;}
    const R=rotOf(p),o={id:uid('o'),type:'note',color:CmStyle.get('note').color,x:hit.x-NOTE/2,y:hit.y-NOTE/2,w:NOTE,h:NOTE,rot:R?360-R:0,ann:mkAnn()};
    keepInside(o,p);
    History.push('Add note');
    const snap=History.undo[History.undo.length-1];
    p.objs.push(o);markDirty();Viewer.refresh(p);
    setTool('select');
    CmPop.open(o,p,{snap});
  }
});

/* ===== Rectangle and ellipse: drag to draw (Shift for a square or circle); a click makes a default size ===== */
function shapeTool(id,shape,key){
  const name=shape==='rect'?'rectangle':'ellipse';
  Tools.add({id,label:cap(name),icon:id,key,compact:true,
    enter(){status(`Drag to draw ${shape==='rect'?'a rectangle':'an ellipse'}. Hold Shift for a ${shape==='rect'?'square':'circle'}.`);},
    leave(){status('');},
    down(e,hit){
      if(e.button!==0||!hit) return;
      e.preventDefault();
      if(TextEdit.on) TextEdit.done();
      const v=hit.v,p=hit.p,st=CmStyle.get('shape'),R=rotOf(p),pin=pinAt(v,e);let x0=e.clientX,y0=e.clientY;
      const o={id:uid('o'),type:'shape',shape,stroke:st.stroke,sw:st.sw,x:hit.x-48,y:hit.y-32,w:96,h:64,rot:R?360-R:0,ann:mkAnn()};
      if(st.fill) o.fill=st.fill;
      if(st.dash) o.dash=true;
      if(st.opacity<1) o.opacity=st.opacity;
      if(!o.stroke&&!o.fill) o.stroke=CM_DEF.shape.stroke;
      let live=false,ent=null;
      Drag.track(e,ev=>{({x:x0,y:y0}=pin());
        let w=Math.abs(ev.clientX-x0),hh=Math.abs(ev.clientY-y0);
        if(!live){if(Math.hypot(w,hh)<4) return;live=true;History.push('Add '+name);ent=History.undo.at(-1);p.objs.push(o);syncObjs(v);}
        if(ev.shiftKey) w=hh=Math.max(w,hh);
        const C=clientToNative(v,(ev.clientX<x0?x0-w:x0)+w/2,(ev.clientY<y0?y0-hh:y0)+hh/2);
        o.w=Math.max(1,w/App.z);o.h=Math.max(1,hh/App.z);o.x=C.x-o.w/2;o.y=C.y-o.h/2;
        paintObj(v,o);Readout.show(ev,Units.size(o.w,o.h));
      },()=>{
        Readout.hide();
        if(!App.pages.includes(p)) return;
        if(!live){History.push('Add '+name);keepInside(o,p);p.objs.push(o);}
        markDirty();Viewer.refresh(p);setTool('select');Sel.set(p.id,[o.id]);
      },()=>{Readout.hide();if(live) History.revert(ent);});
    }
  });
}
shapeTool('rect','rect','r');shapeTool('ellipse','ellipse','o');

/* ===== Line and arrow: drag from start to end (Shift snaps to 45°); a click makes a one-inch line ===== */
function lineTool(id,arrow,key){
  const name=arrow?'arrow':'line';
  Tools.add({id,label:cap(name),icon:id,key,compact:true,
    enter(){status(`Drag to draw ${arrow?'an arrow':'a line'}. Hold Shift to snap to 45° angles.`);},
    leave(){status('');},
    down(e,hit){
      if(e.button!==0||!hit) return;
      e.preventDefault();
      if(TextEdit.on) TextEdit.done();
      const v=hit.v,p=hit.p,st=CmStyle.get('line'),A={x:hit.x,y:hit.y},pin=pinAt(v,e);let x0=e.clientX,y0=e.clientY;
      const o={id:uid('o'),type:'line',color:st.color,sw:st.sw,x:0,y:0,w:1,h:1,rot:0,ann:mkAnn()};
      if(st.dash) o.dash=true;
      if(st.opacity<1) o.opacity=st.opacity;
      if(arrow) o.a1='open';
      const to=(cx,cy,snap)=>{
        let dx=cx-x0,dy=cy-y0;
        if(snap){const a=Math.round(Math.atan2(dy,dx)/(Math.PI/4))*Math.PI/4,L=Math.hypot(dx,dy);dx=L*Math.cos(a);dy=L*Math.sin(a);}
        return clientToNative(v,x0+dx,y0+dy);
      };
      let live=false,ent=null;
      Drag.track(e,ev=>{({x:x0,y:y0}=pin());
        if(!live){if(Math.hypot(ev.clientX-x0,ev.clientY-y0)<4) return;live=true;History.push('Add '+name);ent=History.undo.at(-1);p.objs.push(o);syncObjs(v);}
        setLine(o,A,to(ev.clientX,ev.clientY,ev.shiftKey));
        paintObj(v,o);Readout.show(ev,`${Units.fmt(o.w)} ${Units.u}`);
      },()=>{
        Readout.hide();
        if(!App.pages.includes(p)) return;
        if(!live){History.push('Add '+name);setLine(o,A,to(x0+72*App.z,y0,false));p.objs.push(o);}
        markDirty();Viewer.refresh(p);setTool('select');Sel.set(p.id,[o.id]);
      },()=>{Readout.hide();if(live) History.revert(ent);});
    }
  });
}
lineTool('line',false,'l');lineTool('arrow',true,'a');

/* ===== Pen: freehand ink. Strokes drawn within 1.5 s of each other join one drawing. ===== */
const PEN_LADDER=[0.5,1,1.5,2,3,4,5,6,8,10,12,16,20,24];/* the thicknesses [ and ] step through */
const Pen={last:null,stylus:false,
  /* Prefs stylusOnly: a finger never draws in the Pen tool, it pans the page; a mouse and a stylus draw */
  only(){return Prefs.get('stylusOnly',false)===true;},
  setOnly(v){Prefs.set('stylusOnly',!!v);bus.emit('prefs','stylusOnly');},
  hint(){status(this.only()?'Draw with a mouse or pen. A finger scrolls the page. Strokes drawn in quick succession form one drawing.':'Draw with a mouse, pen or finger. Strokes drawn in quick succession form one drawing.');},
  /* Stylus only (the Pen and the Eraser share it): a finger pans the page (a second finger ends the pan, the pinch takes over); a touch during a stylus stroke is ignored.
     True when the press was a touch handled here. */
  touchPan(e){
    if(e.pointerType!=='touch'||!Pen.only()) return false;
    if(e.isPrimary===false||Pen.stylus) return true;
    e.preventDefault();
    const stop=startPan(e),d=$('#desk'),second=ev=>{if(ev.pointerType==='touch'&&ev.pointerId!==e.pointerId){d.removeEventListener('pointerdown',second,true);stop();}};
    d.addEventListener('pointerdown',second,true);
    const end=ev=>{if(ev&&ev.pointerId!==e.pointerId) return;d.removeEventListener('pointerdown',second,true);d.removeEventListener('pointerup',end);d.removeEventListener('pointercancel',end);if(Pen.pan===stop) Pen.pan=null;};
    d.addEventListener('pointerup',end);d.addEventListener('pointercancel',end);
    Pen.pan=stop;
    return true;
  },
  /* A stylus press (a stroke or an erase) ends a finger pan already running; the flag lasts until this pen's own pointer lifts (or the window loses focus) */
  penDown(e){
    if(e.pointerType!=='pen') return;
    if(Pen.pan){Pen.pan();Pen.pan=null;}
    Pen.stylus=true;
    const pid=e.pointerId,f=ev=>{if(ev&&ev.type!=='blur'&&ev.pointerId!==pid) return;Pen.stylus=false;window.removeEventListener('pointerup',f,true);window.removeEventListener('pointercancel',f,true);window.removeEventListener('blur',f);};
    window.addEventListener('pointerup',f,true);window.addEventListener('pointercancel',f,true);window.addEventListener('blur',f);
  }
};
bus.on('prefs',k=>{if(k==='stylusOnly'&&App.tool==='pen') Pen.hint();});
Tools.add({id:'pen',label:'Pen',icon:'ink',key:'p',compact:true,pin:true,
  enter(){Pen.hint();},
  leave(){status('');Pen.last=null;},
  size(dir){const sw=stepLadder(PEN_LADDER,CmStyle.get('ink').sw||1,dir);CmStyle.save('ink',{sw});},/* [ and ] (app.js) */
  down(e,hit){
    if(e.button!==0||!hit||App.pinching) return;
    if(Pen.touchPan(e)) return;
    if(Drag.cur) return;/* one drag at a time: a palm landing during a stylus erase or stroke starts nothing */
    Pen.penDown(e);
    e.preventDefault();
    if(TextEdit.on) TextEdit.done();
    const v=hit.v,p=hit.p,st=CmStyle.get('ink'),L=Pen.last;
    let o=L&&L.p===p.id&&performance.now()-L.t<1500?p.objs.find(x=>x.id===L.id&&x.type==='ink'&&x.ann):null;
    if(o&&(o.rot||o.locked||o.color!==st.color||o.sw!==st.sw||(o.opacity==null?1:o.opacity)!==(st.opacity==null?1:st.opacity))) o=null;
    const cr=cropOf(p),inPg=P=>({x:clamp(P.x,cr.x,cr.x+cr.w),y:clamp(P.y,cr.y,cr.y+cr.h)});/* strokes stay inside the page: a point past the edge sits on it (the box is then within the crop plus half the width) */
    const h0=inPg(hit),base=o?inkAbs(o):[],pts=[h0.x,h0.y],tol=0.6/App.z;
    History.push('Draw');const ent=History.undo.at(-1);
    if(!o){o={id:uid('o'),type:'ink',color:st.color,sw:st.sw,paths:[],x:0,y:0,w:1,h:1,rot:0,ann:mkAnn()};if(st.opacity<1) o.opacity=st.opacity;p.objs.push(o);setInk(o,[pts]);}
    /* A joined drawing isn't touched until the release: the stroke being drawn is its own path in the drawing's SVG (user units: page points plus the viewBox's offset), so no point of the drawing moves while its box changes. It is merged into the drawing on release. */
    syncObjs(v);
    let raf=0;const lp=document.createElementNS('http://www.w3.org/2000/svg','path');
    for(const [k,val] of [['fill','none'],['stroke',o.color||CM_DEF.ink.color],['stroke-width',o.sw||1],['stroke-linecap','round'],['stroke-linejoin','round']]) lp.setAttribute(k,val);
    const draw=()=>{raf=0;const s=v.omap?.get(o.id)?._svg;if(!s) return;if(lp.parentNode!==s) s.append(lp);const vb=s.viewBox.baseVal;lp.setAttribute('d',smoothPath(pts.map((q,i)=>i%2?q+vb.y:q+vb.x),1,1));};
    draw();
    Drag.track(e,ev=>{
      const cs=ev.getCoalescedEvents?.();
      for(const c of cs?.length?cs:[ev]){
        const P=inPg(clientToNative(v,c.clientX,c.clientY)),n=pts.length;
        if(Math.hypot(P.x-pts[n-2],P.y-pts[n-1])>=tol) pts.push(P.x,P.y);
      }
      if(!raf) raf=requestAnimationFrame(draw);
    },()=>{
      cancelAnimationFrame(raf);lp.remove();
      setInk(o,[...base,simplify(pts,0.35/App.z)]);
      markDirty();Viewer.refresh(p);bus.emit('geom');
      Pen.last={p:p.id,id:o.id,t:performance.now()};
    },()=>{cancelAnimationFrame(raf);lp.remove();History.revert(ent);});
  }
});

/* The pen's color dot on its strip button, and a ring under the pointer showing the stroke's thickness at the zoom */
const PenDot={
  inv:c=>c,/* look.js sets the forced-dark inverse */
  paint(){const b=$('#strip [data-tool="pen"]');if(b) {const c=CmStyle.get('ink').color;b.style.setProperty('--pc',c);b.style.setProperty('--pc-inv',PenDot.inv(c));}}
};
{
  const rs0=renderStrip;
  renderStrip=function(...a){const r=rs0.apply(this,a);PenDot.paint();return r;};
  bus.on('cmstyle',k=>{if(k==='ink'){PenDot.paint();PenRing.refresh();}else if(k==='eraser') PenRing.refresh();});
}
const PenRing={
  el:null,x:0,y:0,touch:false,forced:null,
  /* which size the ring shows: the Pen's thickness or the Eraser's radius (forced: set while a stylus's eraser end erases in another tool) */
  kind(){return this.forced||(App.tool==='pen'?'ink':App.tool==='eraser'?'eraser':null);},
  hide(){if(this.el) this.el.hidden=true;},
  pageAt(x,y){return document.elementFromPoint(x,y)?.closest?.('#pages .pw')?._v||null;},
  /* show it at a client point for a mouse or stylus; never for touch, off the pages, with another tool or during a pinch */
  at(x,y){
    this.x=x;this.y=y;
    const k=this.kind(),v=k&&!this.touch&&!App.pinching?this.pageAt(x,y):null;
    if(!v||!v.p){this.hide();return;}
    if(!this.el){this.el=h('div',{class:'pen-ring',hidden:true,'aria-hidden':'true'});document.body.append(this.el);}
    const d=Math.max(6,(k==='eraser'?2*(CmStyle.get('eraser').size||10):CmStyle.get('ink').sw||1)*v.zoom()),s=this.el.style;
    s.width=s.height=d+'px';s.transform=`translate(${x-d/2}px,${y-d/2}px)`;this.el.dataset.d=d.toFixed(2);this.el.hidden=false;
  },
  refresh(){if(this.el&&!this.el.hidden) this.at(this.x,this.y);},
  ev(e){
    if(e.pointerType==='touch'){this.touch=true;this.hide();return;}
    this.touch=false;this.at(e.clientX,e.clientY);
  }
};
for(const t of ['pointermove','pointerdown']) window.addEventListener(t,e=>PenRing.ev(e),{capture:true,passive:true});
document.documentElement.addEventListener('pointerleave',()=>PenRing.hide());
window.addEventListener('blur',()=>PenRing.hide());
window.addEventListener('scroll',()=>PenRing.refresh(),{capture:true,passive:true});/* the page moves under a still pointer */
bus.on('tool',()=>PenRing.hide());
for(const t of ['pinch','zoom']) bus.on(t,()=>{if(t==='pinch') PenRing.hide();else requestAnimationFrame(()=>PenRing.refresh());});

/* ===== Text box: a bordered text comment (click for a 2.5-inch box, or drag to set its width) ===== */
Tools.add({id:'textbox',label:'Text box',icon:'textbox',key:'x',
  enter(){status('Click to add a text box, or drag to set its width.');},
  leave(){status('');},
  down(e,hit){
    if(e.button!==0) return;
    if(TextEdit.on){if(TextEdit.on.el.contains(e.target)) return;TextEdit.done();hit=pageAtPoint(e.clientX,e.clientY);}/* done() may have replaced the page objects */
    if(!hit) return;
    const ob=e.target.closest?.('.ly-objs .ob'),hitObj=ob&&hit.p.objs.find(x=>x.id===ob.dataset.oid);
    if(hitObj?.type==='text'){e.preventDefault();editAt(hitObj,hit.p,e);return;}
    e.preventDefault();
    const v=hit.v,p=hit.p,pin=pinAt(v,e);
    let box=null,x0=e.clientX,y0=e.clientY;
    Drag.track(e,ev=>{({x:x0,y:y0}=pin());
      if(!box){if(Math.hypot(ev.clientX-x0,ev.clientY-y0)<6) return;box=h('div','zbox');document.body.append(box);}
      Object.assign(box.style,{left:Math.min(x0,ev.clientX)+'px',top:Math.min(y0,ev.clientY)+'px',width:Math.abs(ev.clientX-x0)+'px',height:Math.abs(ev.clientY-y0)+'px'});
    },()=>{
      const r=box?.getBoundingClientRect(),wide=r&&r.width>12;
      box?.remove();
      if(!App.pages.includes(p)) return;
      const o=mkText(p,'',false);
      Object.assign(o,{pad:4,bg:'#FFFFFF',bd:CmStyle.get('box').bd,bw:1,ann:mkAnn()});
      o.w=wide?Math.max(o.size*3,r.width/App.z):180;o.h=layoutText(o).H;
      const TL=wide?clientToNative(v,r.left,r.top):{x:hit.x,y:hit.y},[cx,cy]=rotVec(o.w/2,o.h/2,o.rot);
      o.x=TL.x+cx-o.w/2;o.y=TL.y+cy-o.h/2;
      History.push('Add text box');
      p.objs.push(o);Viewer.refresh(p);
      TextEdit.start(o,p,{isNew:true,noHistory:true,caret:0});
    },()=>box?.remove());
  }
});

/* ===== Comment popover: the note's text, who wrote it and when, and replies. Pinned beside the object. ===== */
const CmPop={
  cur:null,
  open(o,p,opt={}){
    if(!o?.ann||!p||o.type==='text') return;
    if(this.cur?.o===o){this.place();this.cur.ta.focus({preventScroll:true});return;}
    this.close();
    if(App.tool!=='select') setTool('select');
    if(!(Sel.page===p.id&&Sel.ids.size===1&&Sel.ids.has(o.id))) Sel.set(p.id,[o.id]);
    const a=o.ann,lk=!!o.locked;
    const ta=h('textarea',{class:'cm-ta',rows:'2',placeholder:o.type==='note'?'Write a note':'Add a comment','aria-label':'Comment',spellcheck:'true',maxlength:'20000',disabled:lk||null});
    ta.value=a.txt||'';
    const reps=h('div','cm-reps'),rin=h('textarea',{class:'cm-ta cm-rin',rows:'1',placeholder:'Reply','aria-label':'Reply',maxlength:'20000'});
    const el=h('div',{class:'cm-pop',role:'dialog','aria-label':cap(objLabel(o))},
      h('div','cm-ph',h('span',{class:'cm-dot',style:{background:cmColor(o)}}),h('button',{type:'button',class:'cm-who',title:'Change your name',onclick:async e=>{const b=e.currentTarget;await Author.ask();b.textContent=a.by||'Guest';}},a.by||'Guest'),h('span',{class:'cm-when',title:fmtFull(a.at)},fmtWhen(a.at)),
        h('button',{type:'button',class:'ib sm',title:'Close','aria-label':'Close',html:icon('x','i s'),onclick:()=>this.close(true)})),
      ta,reps,rin);
    for(const t of ['pointerdown','dblclick','contextmenu']) el.addEventListener(t,e=>e.stopPropagation());
    const S=this.cur={o,p,el,ta,reps,rin,snap:opt.snap||null,edited:false};
    S.down=e=>{
      if(this.cur!==S){document.removeEventListener('pointerdown',S.down,true);return;}
      const t=e.target;
      if(el.contains(t)) return;
      /* Clicking its own object keeps it open; give the text focus back once the Select tool has focused the page */
      if(viewOf(S.p)?.omap?.get(S.o.id)?.contains(t)||t.closest?.('#selo .so-box')){if(!lk) setTimeout(()=>{if(this.cur===S) ta.focus({preventScroll:true});},0);return;}
      if(t.closest?.('#selo,.pop,.menu,.dlg-back')) return;
      /* The top bar's Undo and Redo leave history to the step: its restore closes the popup. A toast's Undo closes it first, like any press outside (a click listener below covers the keyboard); for an empty new note that means it undoes the action it named */
      if(t.closest?.('[data-act="undo"],[data-act="redo"]')) return;
      this.close();
    };
    ta.addEventListener('input',()=>{
      if(this.cur!==S) return;
      if(!S.edited){History.push('Edit comment');S.edited=true;}
      a.txt=ta.value;a.mod=Date.now();markDirty();this.grow(ta);this.replies();CmList.soon();bus.emit('cmtext',o);
    });
    const keys=e=>{
      if(e.key==='Escape'||(e.key==='Enter'&&(e.ctrlKey||e.metaKey)&&e.target===ta)){e.preventDefault();e.stopPropagation();this.close(true);}
      else if(e.target===rin&&e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();this.reply(rin.value);}
    };
    ta.addEventListener('keydown',keys);rin.addEventListener('keydown',keys);
    rin.addEventListener('input',()=>this.grow(rin));
    $('#desk').append(el);
    this.replies();this.grow(ta);this.place();
    setTimeout(()=>{if(this.cur===S) document.addEventListener('pointerdown',S.down,true);},0);
    /* Focus again once the click that opened it has finished (the Select tool focuses the page on pointerdown) */
    const focus=()=>{if(this.cur===S&&!lk&&!S.el.contains(document.activeElement)) ta.focus({preventScroll:true});};
    focus();ta.setSelectionRange(ta.value.length,ta.value.length);
    setTimeout(focus,0);
  },
  grow(t){t.style.height='auto';t.style.height=Math.min(240,t.scrollHeight+2)+'px';},
  replies(){
    const S=this.cur,R=S.o.ann.re||[];
    S.reps.textContent='';
    for(const r of R) S.reps.append(h('div','cm-re',
      h('div','cm-ph',h('span','cm-who',r.by||'Guest'),h('span',{class:'cm-when',title:fmtFull(r.at)},fmtWhen(r.at)),
        h('button',{type:'button',class:'ib sm',title:'Delete reply','aria-label':'Delete reply',html:icon('trash','i s'),onclick:()=>this.delReply(r.id)})),
      h('p',null,r.txt)));
    S.rin.hidden=!R.length&&!String(S.o.ann.txt||'').trim();
  },
  reply(t){
    const S=this.cur;
    t=String(t||'').trim();
    if(!S||!t) return;
    History.push('Add reply');
    (S.o.ann.re||=[]).push({id:uid('r'),by:Author.get(),at:Date.now(),txt:t});
    S.edited=false;S.rin.value='';this.grow(S.rin);
    markDirty();this.replies();this.place();CmList.soon();
  },
  delReply(id){
    const S=this.cur;
    if(!S) return;
    History.push('Delete reply');
    S.o.ann.re=(S.o.ann.re||[]).filter(r=>r.id!==id);
    if(!S.o.ann.re.length) delete S.o.ann.re;
    S.edited=false;markDirty();this.replies();this.place();CmList.soon();
  },
  /* Beside the object (right, else left, else below), kept inside the visible desk */
  place(){
    const S=this.cur;
    if(!S) return;
    const ob=viewOf(S.p)?.omap?.get(S.o.id);
    if(!ob||!App.pages.includes(S.p)){this.close();return;}
    const d=$('#desk'),dr=d.getBoundingClientRect(),r=ob.getBoundingClientRect(),w=S.el.offsetWidth,hh=S.el.offsetHeight;
    let x=r.right+12,y=r.top;
    if(x+w>dr.right-8) x=r.left-12-w;
    if(x<dr.left+8){x=clamp(r.left,dr.left+8,dr.right-8-w);y=r.bottom+10;}
    y=clamp(y,dr.top+8,Math.max(dr.top+8,dr.bottom-8-hh));
    S.el.style.left=(x-dr.left+d.scrollLeft)+'px';S.el.style.top=(y-dr.top+d.scrollTop)+'px';
  },
  close(refocus){
    const S=this.cur;
    if(!S) return;
    this.cur=null;S.el.remove();
    document.removeEventListener('pointerdown',S.down,true);
    /* A new note closed without any text disappears, and so do its undo steps */
    if(S.snap&&!String(S.o.ann.txt||'').trim()&&!S.o.ann.re?.length){
      const i=S.p.objs.indexOf(S.o),k=History.undo.lastIndexOf(S.snap);
      if(i>=0){
        S.p.objs.splice(i,1);
        if(k>=0){
          /* on top: give Redo back; later entries hold the note, so those cut the stack and leave Redo empty */
          if(!History.drop(S.snap)){History.undo.length=k;History.ui();}
        }
        Sel.clear();Viewer.refresh(S.p);CmList.soon();
      }
    }
    if(refocus) $('#desk').focus({preventScroll:true});
  }
};
Hooks.objClick=()=>{const o=Sel.objs()[0];if(Sel.ids.size===1&&o?.type==='note') CmPop.open(o,Sel.p);};
{
  const sync=Hooks.objSync;
  Hooks.objSync=()=>{sync?.();CmPop.place();};
}

/* ===== Changing comment styles (floating bar and properties) ===== */
function cmSet(list,p,props,label,from){
  History.push(label,{merge:true});
  for(const o of list){
    if(o.locked) continue;
    for(const k in props){const v=props[k];if(v==null||v===false) delete o[k];else o[k]=v;}
    if(o.type==='line'&&'sw' in props){const c=o.y+o.h/2;o.h=Math.max(0.25,o.sw||1);o.y=c-o.h/2;}
  }
  CmStyle.save(cmKind(list[0]),props);
  objsChanged(p);Overlay.barKey='';Overlay.update();
  if(from==='bar') Inspector.render();
}
const WIDTHS=[0.5,1,1.5,2,3,4,6,8,12];
function widthSel(o,p){
  const cur=o.sw||1,opts=WIDTHS.includes(cur)?WIDTHS:[...WIDTHS,cur].sort((a,b)=>a-b);
  const s=h('select',{class:'field','aria-label':'Line width',title:'Line width'},...opts.map(v=>h('option',{value:String(v),selected:v===cur},v+' pt')));
  s.addEventListener('change',()=>cmSet([o],p,{sw:+s.value},'Change line width','bar'));
  return s;
}
const palOf=o=>o.type==='note'||(o.type==='markup'&&o.kind==='hl')?HLP:PALETTE;
BarHooks.push((b,btn,items,p,one)=>{
  if(!cmLook(one)||one.type==='text') return;
  const t=one.type,keep=e=>e.preventDefault();
  const sw=(c,label,fn,none,pal)=>h('button',{type:'button',class:'sb',title:label,'aria-label':label,onpointerdown:keep,
    html:`<span class="swc${c?'':' nofill'}" style="background:${c?esc(c):''}"></span>`,onclick:ev=>colorPop(ev.currentTarget,c,fn,none,pal)});
  if(t==='markup') for(const k of ['hl','ul','so']) b.append(h('button',{type:'button',class:'sb'+(one.kind===k?' on':''),'aria-pressed':String(one.kind===k),title:MK[k],'aria-label':MK[k],
    html:icon(k==='hl'?'highlight':k==='ul'?'underline':'strike','i s'),onclick:()=>{if(one.kind!==k) cmSet([one],p,{kind:k,color:CmStyle.get(k).color},'Change '+MK[k].toLowerCase(),'bar');}}));
  if(t==='shape') b.append(sw(one.stroke,'Border color',c=>cmSet([one],p,{stroke:c},'Change color','bar'),true,PALETTE),sw(one.fill,'Fill color',c=>cmSet([one],p,{fill:c},'Change fill','bar'),true,PALETTE));
  else if(!ObjTypes[t]?.noColor?.(one)) b.append(sw(one.color,'Color',c=>cmSet([one],p,{color:c||CM_DEF[cmKind(one)]?.color||'#000000'},'Change color','bar'),false,ObjTypes[t]?.palette||palOf(one)));
  if(t==='shape'||t==='line'||t==='ink') b.append(widthSel(one,p));
  if(one.ann) b.append(btn('comment',t==='note'?'Open note':'Comment',()=>CmPop.open(one,p),t==='note'?'Open':null));
});
MenuHooks.push((L,items,p,locked)=>{
  const one=items.length===1?items[0]:null;
  if(!one?.ann||one.type==='text') return;
  L.push('-',{label:one.type==='note'?'Open note':'Open comment',kbd:'Enter',run:()=>CmPop.open(one,p)});
});
{
  const prev=Keys.m.get('enter').fn;
  Keys.bind('enter',e=>{
    const o=Sel.objs()[0];
    if(Sel.ids.size===1&&o?.ann&&o.type!=='text'&&App.tool==='select'&&!Mode.cur&&focusFree()){CmPop.open(o,Sel.p);return;}
    return prev(e);
  });
}

/* ===== Properties panels ===== */
function xyFields(o,p,lk){
  const F=v=>Units.fmt(v);
  return [ObjPanel.num('X',Units.u,()=>dispAABB(o,p).x,v=>ObjPanel.edit(p,'Move',()=>moveDisp(o,p,v-dispAABB(o,p).x,0)),lenStep,F,parseLen,lk),
    ObjPanel.num('Y',Units.u,()=>dispAABB(o,p).y,v=>ObjPanel.edit(p,'Move',()=>moveDisp(o,p,0,v-dispAABB(o,p).y)),lenStep,F,parseLen,lk)];
}
ObjTypes.note.geo=(o,p,lk)=>{const [x,y]=xyFields(o,p,lk);return h('section','sec',ObjPanel.head('Note',[o]),h('div','op-grid',x.el,y.el));};
ObjTypes.markup.geo=o=>h('section','sec',ObjPanel.head(cap(objLabel(o)),[o]),o.sel?h('p','cm-quote',o.sel):null);
ObjTypes.line.geo=(o,p,lk)=>{
  const [x,y]=xyFields(o,p,lk),to=(len,deg)=>{const [A]=lineEnds(o),[dx,dy]=rotVec(len,0,deg);setLine(o,A,{x:A.x+dx,y:A.y+dy});};
  const len=ObjPanel.num('Length',Units.u,()=>o.w,v=>ObjPanel.edit(p,'Resize',()=>to(Math.max(0.5,v),o.rot||0)),lenStep,v=>Units.fmt(v),parseLen,lk);
  const ang=ObjPanel.num('Angle','°',()=>normDeg((o.rot||0)+rotOf(p)),v=>ObjPanel.edit(p,'Rotate',()=>to(o.w,v-rotOf(p))),()=>1,v=>String(Math.round(v*10)/10),parseNum,lk);
  return h('section','sec',ObjPanel.head(cap(objLabel(o)),[o]),h('div','op-grid',x.el,y.el),h('div','op-grid',len.el,ang.el));
};
const ENDS=[['none','None'],['open','Open arrow'],['closed','Closed arrow'],['circle','Circle'],['square','Square'],['diamond','Diamond']];
function styleSec(o,p,lk){
  const L=[o],t=o.type,s=h('section','sec',h('h2',null,'Style'));
  const lock=el=>{if(lk) el.setAttribute('aria-disabled','true');return el;};
  const wf=()=>ObjPanel.num('Line width','pt',()=>o.sw||1,v=>cmSet(L,p,{sw:clamp(Math.round(v*4)/4,0.25,24)},'Change line width'),()=>0.5,v=>String(Math.round(v*100)/100),parseNum,lk);
  const dash=()=>h('div','op-row',h('span','lab','Line'),lock(seg([['solid','Solid'],['dash','Dashed']],o.dash?'dash':'solid',v=>cmSet(L,p,{dash:v==='dash'},'Change line style'))));
  if(t==='markup') s.append(h('div','op-row',h('span','lab','Type'),lock(seg(['hl','ul','so'].map(k=>[k,h('span',{html:icon(k==='hl'?'highlight':k==='ul'?'underline':'strike','i s'),title:MK[k],'aria-label':MK[k]})]),o.kind,
    v=>{cmSet(L,p,{kind:v,color:CmStyle.get(v).color},'Change '+MK[v].toLowerCase());Inspector.render();}))));
  if(t==='shape') s.append(colorRow('Border',o.stroke||'',c=>cmSet(L,p,{stroke:c},'Change color'),lk,true),colorRow('Fill',o.fill||'',c=>cmSet(L,p,{fill:c},'Change fill'),lk,true));
  else s.append(colorRow('Color',o.color||'',c=>cmSet(L,p,{color:c||CM_DEF[cmKind(o)].color},'Change color'),lk,false,palOf(o)));
  if(t==='shape'||t==='line'||t==='ink') s.append(h('div','op-grid',wf().el));
  if(t==='shape'||t==='line') s.append(dash());
  if(t==='line'){
    const end=(label,k)=>{
      const sel=h('select',{class:'field sel','aria-label':label,disabled:lk||null},...ENDS.map(([v,l])=>h('option',{value:v,selected:(o[k]||'none')===v},l)));
      sel.addEventListener('change',()=>cmSet(L,p,{[k]:sel.value==='none'?null:sel.value},'Change line ends'));
      return h('label','nf-wrap',h('span','nf-l',label),sel);
    };
    s.append(h('div','op-grid',end('Start','a0'),end('End','a1')));
  }
  if(t!=='note'){
    /* the opacity is remembered for the kind, as color and width are (the options popover and the next item drawn use it) */
    const row=ObjPanel.opacityRow(L,p,lk);
    row.querySelector('input')?.addEventListener('input',e=>CmStyle.save(cmKind(L[0]),{opacity:+e.target.value/100}));
    s.append(row);
  }
  return s;
}
let cmPanelTa=null;
function cmSec(o,p,lk){
  const a=o.ann,n=a.re?.length||0,s=h('section','sec',h('h2',null,'Comment'),
    h('div','cm-meta',h('span',{class:'cm-av',html:icon('person','i s')}),h('span','cm-who',a.by||'Guest'),h('span',{class:'cm-when',title:fmtFull(a.at)},fmtWhen(a.at))));
  if(o.type!=='text'){
    const ta=h('textarea',{class:'field cm-pta',rows:'3',placeholder:'Add a comment','aria-label':'Comment',disabled:lk||null});
    ta.value=a.txt||'';
    let edited=false;
    ta.addEventListener('focus',()=>{edited=false;});
    ta.addEventListener('input',()=>{if(!edited){History.push('Edit comment');edited=true;}a.txt=ta.value;a.mod=Date.now();markDirty();CmList.soon();bus.emit('cmtext',o);});
    s.append(ta);cmPanelTa={o,ta};
  }
  if(o.type!=='text') s.append(h('div','op-row',n?h('span','lab',n===1?'1 reply':`${n} replies`):null,
    h('button',{type:'button',class:'btn sm',html:icon('comment','i s')+`<span>${n?'Show replies':'Open'}</span>`,onclick:()=>CmPop.open(o,p)})));
  return s;
}
bus.on('cmtext',o=>{
  const S=CmPop.cur,P=cmPanelTa;
  if(S?.o===o&&document.activeElement!==S.ta){S.ta.value=o.ann.txt||'';CmPop.grow(S.ta);}
  if(P?.o===o&&P.ta.isConnected&&document.activeElement!==P.ta) P.ta.value=o.ann.txt||'';
});
for(const t of ['note','markup']) ObjTypes[t].panel=(o,p,lk)=>h('div',null,styleSec(o,p,lk),cmSec(o,p,lk));
for(const t of ['line','ink']) ObjTypes[t].panel=(o,p,lk)=>h('div',null,styleSec(o,p,lk),o.ann?cmSec(o,p,lk):null);
{
  const shape0=ObjTypes.shape.panel,text0=ObjTypes.text.panel;
  ObjTypes.shape.panel=(o,p,lk)=>cmLook(o)?h('div',null,styleSec(o,p,lk),o.ann?cmSec(o,p,lk):null):shape0(o,p,lk);
  ObjTypes.text.panel=(o,p,lk)=>{
    const s=text0(o,p,lk);
    if(!cmLook(o)) return s;
    s.append(colorRow('Border',o.bd||'',c=>cmSet([o],p,{bd:c},'Change border'),lk,true));
    return o.ann?h('div',null,s,cmSec(o,p,lk)):s;
  };
}

/* ===== Quick bar for text selected with the Select tool ===== */
const SelBar={
  el:null,
  build(){
    const keep=e=>e.preventDefault(),b=(ic,label,fn,text)=>h('button',{type:'button',title:label,'aria-label':label,onpointerdown:keep,onclick:fn,
      html:icon(ic,'i s')+(text?`<span>${esc(label)}</span>`:'')});
    this.el=h('div',{class:'selbar',role:'toolbar','aria-label':'Selected text',hidden:true},
      b('highlight','Highlight',()=>this.run('hl'),true),b('underline','Underline',()=>this.run('ul')),b('strike','Strikethrough',()=>this.run('so')),h('span','sep'),b('dup','Copy',()=>this.copy()));
    document.body.append(this.el);
  },
  show(){
    const s=getSelection();
    if(App.tool!=='select'||Dialog.stack.length||!selInText(s)){this.hide();return;}
    const rs=[...selRange(s).getClientRects()].filter(r=>r.width>0&&r.height>0);
    if(!rs.length){this.hide();return;}
    if(!this.el) this.build();
    const e=this.el;
    e.hidden=false;
    const L=Math.min(...rs.map(r=>r.left)),R=Math.max(...rs.map(r=>r.right)),T=Math.min(...rs.map(r=>r.top)),B=Math.max(...rs.map(r=>r.bottom)),bw=e.offsetWidth,bh=e.offsetHeight;
    let y=T-bh-8;
    if(y<8) y=B+8;
    e.style.left=clamp((L+R)/2-bw/2,8,innerWidth-bw-8)+'px';e.style.top=clamp(y,8,innerHeight-bh-8)+'px';
  },
  hide(){if(this.el) this.el.hidden=true;},
  run(kind){const s=getSelection();if(selInText(s)) markRange(selRange(s),kind);else this.hide();},
  copy(){
    let ok=false;
    try{ok=document.execCommand('copy');}catch(e){}
    if(ok){flash('Copied');this.hide();}
    else toast(`Press ${MOD}C to copy the selected text.`);
  }
};

/* ===== Comments already in the opened file (read-only; they're drawn into the page image) ===== */
const FILE_CM={Text:['Note','note'],FreeText:['Text box','textbox'],Highlight:['Highlight','highlight'],Underline:['Underline','underline'],
  StrikeOut:['Strikethrough','strike'],Squiggly:['Squiggly underline','underline'],Square:['Rectangle','rect'],Circle:['Ellipse','ellipse'],
  Line:['Line','line'],Polygon:['Polygon','rect'],PolyLine:['Polyline','line'],Ink:['Drawing','ink'],Stamp:['Stamp','note'],Caret:['Insertion','textbox'],
  FileAttachment:['Attachment','note'],Sound:['Sound','note']};
const FileCm={
  list:[],tok:0,state:'',
  pr:null,/* the run that is loading (or loaded) the list: every caller waits on the same one */
  reset(){this.tok++;this.list=[];this.state='';this.pr=null;},
  /* Resolves when the list is loaded, or when a reset abandoned the run: callers re-check state */
  load(){
    if(this.pr) return this.pr;
    if(this.state) return Promise.resolve();
    return this.pr=this.run();
  },
  async run(){
    this.state='loading';
    const tok=this.tok,out=[],byId=new Map(),str=v=>String(v?.str??v??'').trim();
    for(const src of [...App.sources.values()]){
      for(let si=0;si<src.n;si++){
        let anns=[];
        try{anns=await (await src.pdf.getPage(si+1)).getAnnotations({intent:'display'});}catch(e){}
        if(tok!==this.tok) return;
        for(const a of anns){
          const T=FILE_CM[a.subtype];
          if(!T||!a.rect) continue;
          const e={id:src.id+':'+a.id,src:src.id,si,type:T[0],ic:T[1],by:str(a.titleObj??a.title),txt:str(a.contentsObj??a.contents),
            at:pdfDate(a.modificationDate||a.creationDate)?.getTime()||0,rect:a.rect,sub:a.subtype,g:fcGeom(a),color:a.color?.length===3?hex([...a.color]):null,
            irt:a.inReplyTo?src.id+':'+a.inReplyTo:null,re:[]};
          byId.set(e.id,e);out.push(e);
        }
        if(si%25===24){await sleep(0);if(tok!==this.tok) return;}
      }
    }
    /* Replies (and replies to replies) belong to the comment at the top of their thread. re: the ones with text, shown
       oldest first; kids: all of them, deleted with it. */
    const root=e=>{let r=e;for(let i=0;i<64&&r.irt&&byId.get(r.irt)&&byId.get(r.irt)!==e;i++) r=byId.get(r.irt);return r;};
    for(const e of out) if(e.irt&&byId.get(e.irt)) e.child=true;
    for(const e of out){if(!e.child) continue;const top=root(e);if(top===e||top.child) continue;(top.kids||=[]).push(e);if(e.txt) top.re.push(e);}
    for(const e of out) if(e.re.length>1) e.re.sort((a,b)=>(a.at||0)-(b.at||0));
    this.list=out.filter(e=>!e.child);this.state='done';
    CmList.render();
  },
  byPage(){
    /* The page a comment of the file belongs to; if that page was deleted, the first copy of it that's left */
    const m=new Map(),live=new Set(),first=new Map();
    for(const p of App.pages){live.add(p.id);if(p.src!=null&&!first.has(p.src+':'+p.si)) first.set(p.src+':'+p.si,p.id);}
    for(const e of this.list){
      const p0=App.sources.get(e.src)?.pids?.[e.si],pid=live.has(p0)?p0:first.get(e.src+':'+e.si);
      if(!pid) continue;
      if(!m.has(pid)) m.set(pid,[]);
      m.get(pid).push(e);
    }
    return m;
  },
  show(id,pi){
    const e=this.list.find(x=>x.id===id),p=App.pages[pi];
    if(!e||!p) return;
    const vb=p.view,r=e.rect,y=vb[3]-r[3];
    goToPage(pi,rotOf(p)?{}:{y:Math.max(0,y-48)});
    const v=viewOf(p);
    if(!v) return;
    const f=h('div',{class:'cm-flash',style:{left:zpx(r[0]-vb[0]),top:zpx(y),width:zpx(r[2]-r[0]),height:zpx(r[3]-r[1])}});
    v.layer('guides').append(f);
    setTimeout(()=>f.remove(),1900);
  }
};

/* ===== Comments list (sidebar tab): by page, then top to bottom ===== */
const CmList={
  el:null,box:null,q:'',stale:true,
  build(){
    const q=h('input',{class:'field',type:'search',placeholder:'Search comments','aria-label':'Search comments',autocomplete:'off',spellcheck:'false'});
    q.addEventListener('input',()=>{this.q=q.value.trim().toLowerCase();this.render();});
    const more=h('button',{type:'button',class:'ib',title:'More','aria-label':'More comment options',html:icon('more','i s'),onclick:e=>this.menu(e.currentTarget)});
    this.box=h('div',{class:'cm-list',role:'list','aria-label':'Comments'});
    this.el=h('div',{class:'tp',id:'tp-comments','data-tab':'comments',hidden:true},h('div','tp-bar cm-bar',q,more),this.box);
    $('#side').append(this.el);
    this.box.addEventListener('click',e=>{const it=e.target.closest('.cm-it');if(it) this.go(it);});
  },
  visible(){return !!this.el&&!this.el.hidden&&$('#app').classList.contains('side-on');},
  shown(){
    if(!this.visible()) return;
    if(!FileCm.state&&App.sources.size) FileCm.load();
    this.render();
  },
  soon:debounce(()=>CmList.render(),180),
  render(){
    if(!this.visible()){this.stale=true;return;}
    this.stale=false;
    const box=this.box,q=this.q,has=list=>!q||list.some(s=>String(s||'').toLowerCase().includes(q)),ext=FileCm.byPage();
    box.textContent='';
    let n=0;
    App.pages.forEach((p,i)=>{
      const rows=[];
      for(const o of p.objs.filter(o=>o.ann).sort((a,b)=>{const A=dispAABB(a,p),B=dispAABB(b,p);return A.y-B.y||A.x-B.x;})){
        const a=o.ann,re=a.re||[];
        const quote=ObjTypes[o.type]?.cmQuote?.(o)??(o.type==='markup'?o.sel:o.type==='text'?o.text:'');
        if(!has([a.by,a.txt,quote,...re.flatMap(r=>[r.by,r.txt])])) continue;
        rows.push(this.row({ic:cmIcon(o),color:cmColor(o),by:a.by,at:a.mod||a.at,quote,
          txt:o.type==='text'?'':a.txt,label:cap(objLabel(o)),re,pid:p.id,oid:o.id,sel:Sel.page===p.id&&Sel.ids.has(o.id)}));
      }
      for(const e of ext.get(p.id)||[]){
        if(!has([e.by,e.txt,e.type,...e.re.flatMap(r=>[r.by,r.txt])])) continue;
        rows.push(this.row({ic:e.ic,color:e.color||'#868FA0',by:e.by||'Unknown author',at:e.at,quote:'',txt:e.txt,label:e.type,re:e.re,pid:p.id,ext:e.id}));
      }
      if(rows.length){box.append(h('div',{class:'cm-pg',role:'presentation'},`Page ${i+1}`),...rows);n+=rows.length;}
    });
    if(!n) box.append(h('p',{class:'empty',role:'presentation'},q?'No comments match your search.':FileCm.state==='loading'?'Looking for comments…':'No comments yet. Use the Annotate tools to add notes, highlights, shapes and drawings.'));
  },
  row(d){
    return h('div',{class:'cm-li',role:'listitem'},h('button',{type:'button',class:'cm-it'+(d.sel?' sel':'')+(d.ext?' ext':''),'data-p':d.pid,'data-o':d.oid||null,'data-x':d.ext||null,
      title:d.ext?'This comment was already in the file, so it can’t be edited here. Press Delete or right-click to delete it.':null},
      h('span',{class:'cm-ic',style:{background:`color-mix(in srgb, ${d.color} 30%, transparent)`},html:icon(d.ic,'i s')}),
      h('span','cm-bd',
        h('span','cm-hd',h('span','cm-who',d.by||'Guest'),h('span',{class:'cm-when',title:fmtFull(d.at)},fmtWhen(d.at))),
        d.quote?h('span','cm-qt',d.quote):null,
        d.txt?h('span','cm-tx',d.txt):d.quote?null:h('span','cm-tx none',d.label),
        /* the replies themselves, oldest first (the file's own comments have no pop-up to show them) */
        d.re?.length?h('span',{class:'cm-res','aria-label':d.re.length===1?'1 reply':`${d.re.length} replies`},...d.re.map(r=>h('span','cm-r',
          h('span','cm-hd',h('span','cm-who',r.by||(d.ext?'Unknown author':'Guest')),h('span',{class:'cm-when',title:fmtFull(r.at)},fmtWhen(r.at))),
          h('span','cm-tx',r.txt)))):null,
        d.ext?h('span','cm-sub','In the original file'):null)));
  },
  go(it){
    const pi=App.pages.findIndex(p=>p.id===it.dataset.p);
    if(pi<0) return;
    if(Layout.mobile) Layout.side(false);
    if(it.dataset.x){FileCm.show(it.dataset.x,pi);return;}
    const p=App.pages[pi],o=p.objs.find(x=>x.id===it.dataset.o);
    if(!o) return;
    if(App.tool!=='select') setTool('select');
    goToPage(pi,rotOf(p)?{}:{y:Math.max(0,objAABB(o).y-60)});
    Sel.set(p.id,[o.id]);
    if(o.type!=='text') requestAnimationFrame(()=>CmPop.open(o,p));
  },
  mark(){
    if(!this.box) return;
    for(const b of this.box.querySelectorAll('.cm-it[data-o]')){
      const on=Sel.page===b.dataset.p&&Sel.ids.has(b.dataset.o);
      if(on!==b.classList.contains('sel')){b.classList.toggle('sel',on);if(on&&this.visible()) b.scrollIntoView({block:'nearest'});}
    }
  },
  menu(at){
    const any=App.pages.some(p=>p.objs.some(o=>o.ann));
    Menu.open(at,[
      {label:`Your name: ${Author.get()}…`,icon:'person',run:()=>Author.ask()},
      '-',
      {label:'Delete all comments',icon:'trash',disabled:!any,run:()=>this.deleteAll()}
    ]);
  },
  async deleteAll(){
    const n=App.pages.reduce((s,p)=>s+p.objs.filter(o=>o.ann).length,0);
    if(!n||!(await Dialog.confirm('Delete all comments?',`${plural(n,'comment')} you added will be deleted. Comments that were already in the file stay.`,'Delete','danger'))) return;
    CmPop.close();
    History.push('Delete all comments');
    for(const p of App.pages) if(p.objs.some(o=>o.ann)){p.objs=p.objs.filter(o=>!o.ann);Viewer.refresh(p);}
    markDirty();Sel.prune();Overlay.update();this.render();
    toast(`${plural(n,'comment')} deleted`,{action:{label:'Undo',run:()=>History.undoNow()}});
  }
};

/* ===== Wiring ===== */
/* Annotate (v1.2.0): the Pen on its own, Shapes as one split button (forms.js adds Stamp after Note, measure.js adds Measure at the end) */
group('comment').items=['note','highlight','underline','strike','|','pen','eraser','|','textbox',{id:'shapes',label:'Shapes',items:['rect','ellipse','line','arrow']}];
group('comment').note='';
SideTabs.push({id:'comments',label:'Comments',icon:'comment'});
{
  const tab0=setSideTab,side0=Layout.side;
  setSideTab=id=>{tab0(id);if(id==='comments') CmList.shown();};
  Layout.side=function(on,save){side0.call(this,on,save);if(on&&App.sideTab==='comments') CmList.shown();};
}
bus.on('reset',()=>{CmPop.close();SelBar.hide();FileCm.reset();Pen.last=null;cmPanelTa=null;});
bus.on('restore',()=>{Pen.last=null;});/* a stroke never joins a drawing that undo or redo just changed */
bus.on('doc',()=>{FileCm.reset();CmList.shown();CmList.render();});
bus.on('inserted',()=>{FileCm.reset();CmList.shown();});
bus.on('restore',()=>{if(CmPop.cur) CmPop.cur.snap=null;/* the restored snapshot is authoritative: closing must not drop or cut history */CmPop.close();CmList.soon();});
bus.on('pages',()=>CmList.soon());
bus.on('dirty',()=>CmList.soon());
bus.on('sel',()=>{
  const S=CmPop.cur;
  if(S&&!(Sel.page===S.p.id&&Sel.ids.has(S.o.id))) CmPop.close();
  CmList.mark();
});
bus.on('tool',()=>{CmPop.close();SelBar.hide();});
bus.on('zoom',()=>{CmPop.place();SelBar.hide();});
Boot.push(()=>{
  CmList.build();
  const desk=$('#desk');
  desk.addEventListener('pointerup',()=>setTimeout(()=>SelBar.show(),0));
  desk.addEventListener('keyup',e=>{if(e.shiftKey) SelBar.show();});
  desk.addEventListener('scroll',()=>SelBar.hide(),{passive:true});
  /* A toast's button activated from the keyboard fires click without a pointer press: close a note's popup first, as the press does */
  document.addEventListener('click',e=>{if(CmPop.cur&&e.target.closest?.('.toast button')) CmPop.close();},true);
  document.addEventListener('selectionchange',()=>{if(SelBar.el&&!SelBar.el.hidden&&!selInText(getSelection())) SelBar.hide();});
});
