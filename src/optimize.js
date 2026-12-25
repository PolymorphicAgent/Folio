/* ===== Download options (v1.8.0): shrink the pictures of a downloaded file =====
   This file: the pure block (presets, the new size of a picture, which pictures may change, the page walker, what
   qualifies, PNG predictors, the JPEG scanner). The stage in the writer, the dialog and the wiring join it in later steps.
   The decisions behind every rule are in the v1.8.0 progress note (D1 to D16) and docs/notes/pdf-output.md. */

/* ===== Download options (pure, unit-tested) ===== */
/* The presets. Original runs nothing (null); a threshold ("above") is the resolution over which a picture is shrunk to
   "to". Custom comes from Prefs 'dlCustom' = {dpi, q, streams, thumbs}, read through dlOpts, which validates it. */
const DL_PRESETS={original:null,balanced:{to:150,above:200,q:0.75,streams:true,thumbs:false},small:{to:100,above:150,q:0.6,streams:true,thumbs:true}};
const DL_DPIS=[300,200,150,100,72];
/* The options object {preset,to,above,q,streams,thumbs} of a preset name, or null for Original and anything unknown */
function dlOpts(preset,custom){
  if(preset==='custom') return dlCustomOpts(custom);
  if(typeof preset!=='string'||!Object.prototype.hasOwnProperty.call(DL_PRESETS,preset)||DL_PRESETS[preset]===null) return null;
  return {preset,...DL_PRESETS[preset]};
}
/* Custom is not a table entry: its numbers come from the remembered choice */
function dlCustomOpts(c){
  c=c&&typeof c==='object'?c:{};
  const dpi=DL_DPIS.includes(c.dpi)?c.dpi:150,q=Number.isInteger(c.q)&&c.q>=40&&c.q<=95&&c.q%5===0?c.q:75;
  return {preset:'custom',to:dpi,above:1.25*dpi,q:q/100,streams:typeof c.streams==='boolean'?c.streams:true,thumbs:typeof c.thumbs==='boolean'?c.thumbs:false};
}

/* The resolution a use of an image gives it, per axis, in pixels per inch. C is the matrix at the Do (the image's unit
   square to default user space), uu the page's UserUnit. A turned or flipped image needs no special case; under a
   shear the edge lengths err on the side of keeping pixels. Null when a side has no length (nothing is drawn); [NaN,NaN]
   when the matrix isn't finite (the image becomes unknown and is left alone). */
function optPpi(C,W,H,uu){
  const u=uu||1,a=Math.hypot(C[0],C[1])*u,b=Math.hypot(C[2],C[3])*u;
  if(!isFinite(a)||!isFinite(b)) return [NaN,NaN];
  if(a===0||b===0) return null;
  return [W*72/a,H*72/b];
}
/* What an image needs, given all its uses [[ppiX,ppiY],…]: the largest use decides, so the smallest resolution per axis
   (a NaN anywhere makes it NaN). Null with no use. */
function optNeed(uses){
  if(!uses||!uses.length) return null;
  let x=Infinity,y=Infinity;
  for(const u of uses){x=Math.min(x,u[0]);y=Math.min(y,u[1]);if(u[0]!==u[0]) x=NaN;if(u[1]!==u[1]) y=NaN;}
  return [x,y];
}
/* The new pixel size, or null when nothing changes. An axis above opts.above becomes round(n*to/ppi), never larger. */
function optSize(W,H,ppiX,ppiY,opts){
  if(!opts||!isFinite(ppiX)||!isFinite(ppiY)||!(W>0)||!(H>0)) return null;
  const f=(n,p)=>p>opts.above?Math.min(n,Math.max(1,Math.round(n*opts.to/p))):n;
  const w=f(W,ppiX),h=f(H,ppiY);
  return w===W&&h===H?null:[w,h];
}
/* A soft mask's new size when its colour image goes from W×H to W2×H2: each axis by the colour's ratio, at least 1, never
   larger than its own; null when it stays as it is. */
function optScale(sw,sh,W,H,W2,H2){
  const w=Math.min(sw,Math.max(1,Math.round(sw*W2/W))),h=Math.min(sh,Math.max(1,Math.round(sh*H2/H)));
  return w===sw&&h===sh?null:[w,h];
}
/* The sizes to draw through, from w×h down to W×H: halve while the halved size is still at least twice the target (an axis
   that doesn't shrink stays), then one final draw at the exact size. */
function optSteps(w,h,W,H){
  const out=[];
  let cw=w,ch=h;
  for(;;){
    const nw=Math.floor(cw/2),nh=Math.floor(ch/2),sw=nw>=2*W&&cw>W,sh=nh>=2*H&&ch>H;
    if(!sw&&!sh) break;
    if(sw) cw=nw;
    if(sh) ch=nh;
    out.push([cw,ch]);
  }
  out.push([W,H]);
  return out;
}
/* Keep a result only when the new bytes are under 90% of the old */
const optKeep=(oldBytes,newBytes)=>newBytes<0.9*oldBytes;

/* Which images may change. roots: the handles of the trailer's Root and Info. look(h) → {id, type, subtype, borrow,
   kids:[[key,h],…]} for a handle (a dict, an array (its keys '#0', '#1', …) or a stream; type and subtype are names
   without the slash; borrow is true for a resource dict that borrows its page's, see below), or null. Three kinds of edge:
   clean (they keep the path to an image clean), inert (never followed: they never draw) and the rest, which taint what
   they reach and everything reachable from that (the closure never passes through a page or page tree node: /P, /Parent
   and /Dest point back at pages). A borrowing dict taints its /XObject dict. After the closure: an SMask with several
   parents is tainted with them; an image both drawn and some image's SMask is tainted with its parents; an image whose
   SMask isn't clean isn't clean. Returns {clean: Set of the ids of the images that may be resampled}. */
function optTaint(roots,look){
  const CLEAN={cat:{Pages:'pages'},pages:{Kids:'kids',Resources:'res'},kids:{'*':'kid'},page:{Resources:'res'},res:{XObject:'xod'},xod:{'*':'xo'},form:{Resources:'res'},img:{SMask:'smask'}};
  const INERT=new Set(['StructTreeRoot','Outlines','OCProperties','Metadata','PageLabels','Threads']);
  const nodes=new Map(),get=h=>{const L=look(h);if(!L) return null;if(!nodes.has(L.id)) nodes.set(L.id,L);return nodes.get(L.id);};
  const isPg=L=>L.type==='Page'||L.type==='Pages';
  const kindOf=(want,L)=>{
    if(want==='kid') return L.type==='Page'?'page':L.type==='Pages'?'pages':'other';
    if(want==='xo') return L.subtype==='Form'?'form':L.subtype==='Image'?'img':'other';
    if(want==='smask') return L.subtype==='Image'?'img':'other';
    return want;
  };
  const rootL=roots[0]!=null?get(roots[0]):null,catId=rootL?rootL.id:null;
  /* pass 1: what the clean edges reach, by kind */
  const kinds=new Map(),seen=new Set(),drawn=new Set();
  const todo=[];
  if(rootL) todo.push([roots[0],'cat',false]);
  while(todo.length){
    const [h,want,fromXod]=todo.pop(),L=get(h);
    if(!L) continue;
    const k=kindOf(want,L),key=L.id+'|'+k;
    if(fromXod&&k==='img') drawn.add(L.id);
    if(seen.has(key)) continue;
    seen.add(key);
    if(!kinds.has(L.id)) kinds.set(L.id,new Set());
    kinds.get(L.id).add(k);
    const tbl=CLEAN[k];
    if(!tbl) continue;
    for(const [name,c] of L.kids){
      if(k==='cat'&&INERT.has(name)) continue;
      const ck=tbl[name]||tbl['*'];
      if(ck) todo.push([c,ck,k==='xod']);
    }
  }
  /* pass 2: everything reachable (the inert edges aside); an edge the node's kinds don't call clean seeds taint */
  const reach=new Set(),seeds=[],smParents=new Map(),t2=roots.filter(h=>h!=null);
  while(t2.length){
    const L=get(t2.pop());
    if(!L||reach.has(L.id)) continue;
    reach.add(L.id);
    const ks=kinds.get(L.id)||new Set();
    for(const [name,c] of L.kids){
      if(L.id===catId&&INERT.has(name)) continue;
      let clean=false;
      for(const k of ks){const tbl=CLEAN[k];if(tbl&&(tbl[name]||tbl['*'])) clean=true;}
      if(L.subtype==='Image'&&name==='SMask'){
        const S=get(c);
        if(S){if(!smParents.has(S.id)) smParents.set(S.id,new Set());smParents.get(S.id).add(L.id);}
      }
      if(!clean||(L.borrow&&name==='XObject')) seeds.push(c);
      t2.push(c);
    }
  }
  /* the closure of the taint */
  const taint=new Set(),t3=seeds.slice();
  while(t3.length){
    const L=get(t3.pop());
    if(!L||isPg(L)||taint.has(L.id)) continue;
    taint.add(L.id);
    for(const [,c] of L.kids) t3.push(c);
  }
  for(const [sid,ps] of smParents){
    if(ps.size>1||drawn.has(sid)){taint.add(sid);for(const p of ps) taint.add(p);}
  }
  const clean=new Set();
  for(const [id,ks] of kinds) if(ks.has('img')&&!taint.has(id)) clean.add(id);
  for(const [sid,ps] of smParents) if(!clean.has(sid)) for(const p of ps) clean.delete(p);
  return {clean};
}

/* Where each image is drawn on a page. top = {ops, res}: the page's operations (only q, Q, cm and Do matter, in csOps's
   form: {op, args}) and its resources handle. R.xo(res, name) → null (a missing name, a PostScript XObject: ignored),
   {t:'img', k, w, h} or {t:'form', k, m, res, ops:()=>ops|null} (res null means the parent's; m the form's /Matrix or
   null). R.uu is the UserUnit. caps = {depth: 24, ops: 2000000}, per call. Returns {uses: Map(k → [[ppiX,ppiY],…]),
   bad: false|'cycle'|'unreadable'|'depth'|'ops', dicts: Set of the resource handles of every page and form walked}. */
function optWalk(top,R,caps){
  const cap={depth:24,ops:2000000,...(caps||{})},uses=new Map(),dicts=new Set(),onPath=new Set(),uu=R.uu||1;
  let bad=false,count=0;
  const walk=(ops,res,C0,depth)=>{
    dicts.add(res);
    const st=[];
    let C=C0;
    for(const o of ops){
      if(bad) return;
      if(++count>cap.ops){bad='ops';return;}
      if(o.op==='q') st.push(C);
      else if(o.op==='Q'){if(st.length) C=st.pop();}
      else if(o.op==='cm'){if(o.args&&o.args.length===6&&o.args.every(x=>typeof x==='number')) C=mmul(C,o.args);}
      else if(o.op==='Do'){
        const name=o.args&&o.args[0]&&o.args[0].name;
        if(name==null) continue;
        let x=R.xo(res,name);
        if(!x&&res!==top.res) x=R.xo(top.res,name);
        if(!x) continue;
        if(x.t==='img'){
          const p=optPpi(C,x.w,x.h,uu);
          if(!p) continue;
          if(!uses.has(x.k)) uses.set(x.k,[]);
          uses.get(x.k).push(p);
        }else if(x.t==='form'){
          if(onPath.has(x.k)){bad='cycle';return;}
          if(depth+1>cap.depth){bad='depth';return;}
          const fo=x.ops();
          if(!fo){bad='unreadable';return;}
          onPath.add(x.k);
          walk(fo,x.res==null?res:x.res,x.m?mmul(C,x.m):C,depth+1);
          onPath.delete(x.k);
        }
      }
    }
  };
  if(!top.ops) bad='unreadable';
  else walk(top.ops,top.res,[1,0,0,1,0,0],0);
  return {uses,bad,dicts};
}

/* What qualifies for resampling, over a plain description of an image's dictionary:
   {subtype, w, h, bpc, imageMask, mask, decode, smaskInData, alternates, f, cs ('DeviceGray', 'DeviceRGB', {icc:N} or
   any other name), filter (array of names), parms (the /DecodeParms: undefined or null, a dict of numbers as an object,
   or an array of those), jpeg (jpegScan's result, for DCT), smask (the same description of its /SMask, or null),
   matte}. → {ok:true, kind:'dct'|'flate', comps, pred, gray, icc, smask?:{pred}} or {ok:false, why}. */
function optQual(d){
  const no=why=>({ok:false,why});
  if(!d||d.subtype!=='Image') return no('subtype');
  const comps=colorComps(d.cs);
  if(!comps) return no('colour space');
  const bad=optQualBase(d,comps);
  if(bad) return no(bad);
  const fl=d.filter&&d.filter.length===1?d.filter[0]:null;
  let pred=1;
  if(fl==='FlateDecode'){
    const p=parmOf(d.parms);
    if(p===false) return no('parameters');
    pred=predOf(p,comps,d.w);
    if(pred===false) return no('predictor');
  }else if(fl==='DCTDecode'){
    const p=parmOf(d.parms);
    if(p===false||(p&&Object.keys(p).some(k=>!(k==='Predictor'&&(p[k]===1||p[k]==null))))) return no('parameters');
    const j=d.jpeg;
    if(!j||!(j.sof>=0xC0&&j.sof<=0xC2)||j.prec!==8||j.w!==d.w||j.h!==d.h||j.comps!==comps) return no('JPEG');
    if(comps===3&&j.adobe&&j.adobe.transform===0) return no('JPEG colour');
  }else if(!d.filter||!d.filter.length){
    /* no filter: the stream holds the samples as they are (the stream pass will Flate it, so a second pass would see Flate) */
    if(parmOf(d.parms)!==null) return no('parameters');
  }else return no('filter');
  const r={ok:true,kind:fl==='DCTDecode'?'dct':'flate',comps,pred,gray:comps===1,icc:!!(d.cs&&d.cs.icc)};
  if(d.smask){
    const s=d.smask,sf=s.filter&&s.filter.length===1?s.filter[0]:null,sraw=!s.filter||!s.filter.length;
    if(s.subtype!=='Image'||!(sf==='FlateDecode'||sraw)||s.cs!=='DeviceGray'||s.bpc!==8||s.matte||s.decode||s.f||s.imageMask) return no('soft mask');
    if(!(s.w>0&&s.h>0&&s.w<=16384&&s.h<=16384&&s.w*s.h<=50e6)) return no('soft mask size');
    const p=parmOf(s.parms);
    if(p===false||(sraw&&p!==null)) return no('soft mask parameters');
    const sp=predOf(p,1,s.w);
    if(sp===false) return no('soft mask predictor');
    r.smask={pred:sp};
  }
  return r;
}
function colorComps(cs){
  if(cs==='DeviceGray') return 1;
  if(cs==='DeviceRGB') return 3;
  if(cs&&typeof cs==='object'&&(cs.icc===1||cs.icc===3)) return cs.icc;
  return 0;
}
/* The checks every kind shares; the reason, or null */
function optQualBase(d,comps){
  if(d.bpc!==8) return 'bits per component';
  if(d.imageMask) return 'image mask';
  if(d.mask) return 'mask';
  if(d.decode) return 'decode';
  if(d.smaskInData) return 'soft mask in data';
  if(d.alternates) return 'alternates';
  if(d.f) return 'external data';
  if(!(d.w>0&&d.h>0&&d.w<=16384&&d.h<=16384&&d.w*d.h<=50e6)) return 'size';
  return null;
}
/* A /DecodeParms as one dict, null for none (absent, null, an empty entry), false when it can't be read */
function parmOf(p){
  if(p==null) return null;
  if(Array.isArray(p)){
    if(p.length>1) return false;
    return p.length?parmOf(p[0]):null;
  }
  return typeof p==='object'?p:false;
}
/* The predictor of a Flate stream: 1 (none), 10 to 15 (PNG, with its Colors, BitsPerComponent and Columns as the colour
   space and width say), or false (TIFF's 2, or parameters that don't fit the image) */
function predOf(p,comps,w){
  const pr=p&&p.Predictor!=null?p.Predictor:1;
  if(pr===1) return 1;
  if(!(pr>=10&&pr<=15)) return false;
  const c=p.Colors!=null?p.Colors:1,b=p.BitsPerComponent!=null?p.BitsPerComponent:8,n=p.Columns!=null?p.Columns:1;
  return c===comps&&b===8&&n===w?pr:false;
}

/* PNG's row filters (None, Sub, Up, Average, Paeth) over 8-bit samples. pngUnpredict takes the filtered rows (a filter
   byte, then cols*comps bytes) and gives the samples, or null for a bad filter byte or a length that isn't whole rows. */
function pngUnpredict(bytes,cols,comps){
  const rl=cols*comps,n=rl+1;
  if(!(rl>0)||!bytes.length||bytes.length%n) return null;
  const rows=bytes.length/n,out=new Uint8Array(rows*rl);
  for(let r=0;r<rows;r++){
    const f=bytes[r*n],o=r*rl,p=o-rl;
    if(f>4) return null;
    for(let i=0;i<rl;i++){
      const x=bytes[r*n+1+i],a=i>=comps?out[o+i-comps]:0,b=r?out[p+i]:0,c=r&&i>=comps?out[p+i-comps]:0;
      out[o+i]=(f===0?x:f===1?x+a:f===2?x+b:f===3?x+((a+b)>>1):x+paeth(a,b,c))&255;
    }
  }
  return out;
}
function paeth(a,b,c){
  const p=a+b-c,pa=Math.abs(p-a),pb=Math.abs(p-b),pc=Math.abs(p-c);
  return pa<=pb&&pa<=pc?a:pb<=pc?b:c;
}
/* The reverse: each row gets the filter whose bytes, read as signed, add up the smallest (libpng's rule; the first wins a tie) */
function pngPredict(samples,cols,comps){
  const rl=cols*comps;
  if(!(rl>0)||!samples.length||samples.length%rl) return null;
  const rows=samples.length/rl,out=new Uint8Array(rows*(rl+1)),cand=[0,1,2,3,4].map(()=>new Uint8Array(rl));
  for(let r=0;r<rows;r++){
    const o=r*rl,p=o-rl;
    for(let i=0;i<rl;i++){
      const x=samples[o+i],a=i>=comps?samples[o+i-comps]:0,b=r?samples[p+i]:0,c=r&&i>=comps?samples[p+i-comps]:0;
      cand[0][i]=x;cand[1][i]=(x-a)&255;cand[2][i]=(x-b)&255;cand[3][i]=(x-((a+b)>>1))&255;cand[4][i]=(x-paeth(a,b,c))&255;
    }
    let best=0,bs=Infinity;
    for(let f=0;f<5;f++){
      let s=0;
      for(let i=0;i<rl;i++){const v=cand[f][i];s+=v<128?v:256-v;}
      if(s<bs){bs=s;best=f;}
    }
    out[r*(rl+1)]=best;
    out.set(cand[best],r*(rl+1)+1);
  }
  return out;
}

/* A JPEG's marker segments up to the first SOS: {sof (the marker, 0xC0 to 0xCF), w, h, comps, prec, exif:[[start,end],…]
   (APP1 segments that start Exif\0\0), icc:[…] (APP2 segments that start ICC_PROFILE\0, every chunk), adobe:{transform}|null}
   with each segment's start at its 0xFF; null when it isn't a JPEG or no frame header comes before the scan. */
function jpegScan(b){
  const n=b.length;
  if(n<4||b[0]!==0xFF||b[1]!==0xD8) return null;
  const r={sof:0,w:0,h:0,comps:0,prec:0,exif:[],icc:[],adobe:null};
  const at=(i,s)=>{for(let k=0;k<s.length;k++) if(b[i+k]!==s.charCodeAt(k)) return false;return true;};
  let i=2,found=false;
  while(i<n){
    if(b[i]!==0xFF){i++;continue;}
    let j=i;
    while(j<n&&b[j]===0xFF) j++;
    if(j>=n) return null;
    const m=b[j],s=j-1;
    if(m===0||m===0x01||(m>=0xD0&&m<=0xD8)){i=j+1;continue;}
    if(m===0xD9) return found?r:null;
    if(j+2>=n) return null;
    const len=b[j+1]<<8|b[j+2],e=j+1+len;
    if(len<2||e>n) return null;
    if(m===0xDA) return found?r:null;
    const d=j+3;
    if(m>=0xC0&&m<=0xCF&&m!==0xC4&&m!==0xC8&&m!==0xCC){
      if(!found&&len>=8){found=true;r.sof=m;r.prec=b[d];r.h=b[d+1]<<8|b[d+2];r.w=b[d+3]<<8|b[d+4];r.comps=b[d+5];}
    }else if(m===0xE1&&at(d,'Exif\0\0')) r.exif.push([s,e]);
    else if(m===0xE2&&at(d,'ICC_PROFILE\0')) r.icc.push([s,e]);
    else if(m===0xEE&&len>=14&&at(d,'Adobe')) r.adobe={transform:b[d+11]};
    i=e;
  }
  return null;
}
/* The same JPEG without its Exif and ICC segments (so the browser neither turns the picture nor converts its colours:
   viewers ignore both); everything else, the scan and its restart markers included, is copied as it was. */
function jpegBare(b){
  const s=jpegScan(b);
  if(!s||!(s.exif.length+s.icc.length)) return b;
  const cut=[...s.exif,...s.icc].sort((x,y)=>x[0]-y[0]);
  let len=b.length;
  for(const c of cut) len-=c[1]-c[0];
  const out=new Uint8Array(len);
  let o=0,p=0;
  for(const c of cut){out.set(b.subarray(p,c[0]),o);o+=c[0]-p;p=c[1];}
  out.set(b.subarray(p),o);
  return out;
}
/* ===== end of download options ===== */

/* ===== The wiring: the choice, the build with options, the action and its places ===== */
const Dl={
  kept:null,
  /* the remembered preset, validated (a backup can restore any value) */
  preset(){const p=Prefs.get('dlPreset','original');return ['original','balanced','small','custom'].includes(p)?p:'original';},
  /* the options of the remembered choice: null for Original */
  opts(){const p=this.preset();return dlOpts(p,p==='custom'?Prefs.get('dlCustom',null):null);},
  /* Out.build with the options set for the length of that one build: nothing else (Print, page images) ever sees them */
  async build(pages,label,opts){
    Out.dl=opts||null;
    try{return await Out.build(pages,label);}finally{Out.dl=null;}
  }
};
/* ===== The Download options dialog, kept bytes, Extract's and Split's lines (D5 to D7) ===== */
const DL_NAMES={original:'Original',balanced:'Balanced',small:'Small',custom:'Custom'};
const DL_TEXT={
  original:'The file as it is, with nothing shrunk.',
  balanced:'Pictures sharper than 200 dpi become 150 dpi, at JPEG quality 75. Good for reading and printing.',
  small:'Pictures sharper than 150 dpi become 100 dpi, at JPEG quality 60, and page thumbnails go. Good for email.',
  custom:'Choose the resolution and quality yourself.'
};
Object.assign(Dl,{
  /* what a kept result is valid for: the document and its undo history (every change pushes History) */
  stamp(){const u=History.undo;return {doc:App.docId,n:u.length,top:u[u.length-1]};},
  stampOk(a){const b=this.stamp();return !!a&&a.doc===b.doc&&a.n===b.n&&a.top===b.top;},
  key(kind,pages,opts){return JSON.stringify([kind,pages.map(p=>p.id),opts]);},
  /* the remembered Custom numbers, validated, as the dialog's state {dpi,q,streams,thumbs} */
  custom(){const o=dlOpts('custom',Prefs.get('dlCustom',null));return {dpi:o.to,q:Math.round(o.q*100),streams:o.streams,thumbs:o.thumbs};},
  /* The rows of the dialog below its choice: each is (st,changed,{pages,kind}) => {el, show(st), opts?(o)}. v1.8.1 adds its flatten row here. */
  rows:[],
  async dialog(pages,label,kind='save'){
    const st={preset:this.preset(),custom:this.custom()};
    this.kept=null;
    const cur=()=>parts.reduce((o,r)=>r.opts?r.opts(o):o,dlOpts(st.preset,st.custom));
    const size=h('p',{class:'op-note','aria-live':'polite',style:{minHeight:'1.45em'}});
    const text=h('p','op-note'),parts=[];
    let busy=false;
    const body=h('div','dlo-dlg');
    const lock=on=>{busy=on;for(const x of body.querySelectorAll('input,select,button')) x.disabled=on;};
    const changed=()=>{
      if(busy) return;
      this.kept=null;size.textContent='';text.textContent=DL_TEXT[st.preset]||'';
      for(const r of parts) r.show?.(st);
    };
    const sg=seg(Object.entries(DL_NAMES),st.preset,v=>{st.preset=v;changed();});
    sg.querySelector('[aria-checked="true"]')?.setAttribute('autofocus','');
    for(const mk of [this.customRow,...this.rows]) parts.push(mk(st,changed,{pages,kind}));
    body.append(sg,text,...parts.map(r=>r.el),h('p','op-note','The document in Folio keeps its pictures as they are: only the downloaded file changes.'),size);
    text.textContent=DL_TEXT[st.preset]||'';
    for(const r of parts) r.show?.(st);
    /* builds with the dialog open and locked (Check size, and a Download that flattens: the document can't be edited meanwhile,
       and a flatten is refused while text recognition, straightening or another background task runs: a toast says so) */
    const measure=async(o,k,label,checking)=>{
      if(o?.flat){
        if(OcrRun.on){toast('Wait for text recognition to finish, or stop it.');return null;}
        if(Busy.n){toast('Wait for the current task to finish.');return null;}
      }
      this.kept=null;size.textContent=checking?'Checking size…':'';
      /* the lock disables the focused control, and the focus would fall to the page behind: keep it on Download */
      if(body.contains(document.activeElement)) go._btn?.focus();
      lock(true);
      let r=null;
      try{r=await this.build(pages,label,o);}
      finally{
        lock(false);
        /* the focus goes back on Download only when it dropped to the page (a click on the backdrop, a toast's button that went away)
           and this dialog is still the top one: a dialog opened on top during the build keeps the focus it has */
        const ae=document.activeElement,bk=body.closest('.dlg-back'),all=document.querySelectorAll('.dlg-back');
        if((!ae||ae===document.body)&&bk&&all[all.length-1]===bk) go._btn?.focus();
      }
      return r;
    };
    let built=null;
    const check={label:'Check size',guard:async()=>{
      const o=cur(),k=this.key(kind,pages,o),stamp=this.stamp();
      const r=await measure(o,k,'Checking size',true);
      if(r&&this.key(kind,pages,cur())===k){this.kept={bytes:r.bytes,notes:r.notes,key:k,stamp};size.textContent=`This download: ${fmtBytes(r.bytes.length)}.`;}
      else{this.kept=null;size.textContent='';}
      return false;
    }};
    const go={label:'Download',kind:'primary',guard:async()=>{
      built=null;
      const o=cur();
      if(!o?.flat) return true;
      const k=this.key(kind,pages,o),kp=this.kept;
      if(kp&&kp.key===k&&this.stampOk(kp.stamp)) return true;
      const r=await measure(o,k,'Saving',false);
      if(r&&this.key(kind,pages,cur())===k){built={key:k,bytes:r.bytes,notes:r.notes};return true;}
      return false;
    },value:()=>{
      const o=cur(),k=this.key(kind,pages,o),kp=this.kept;
      Prefs.set('dlPreset',st.preset);
      if(st.preset==='custom') Prefs.set('dlCustom',st.custom);
      if(built?.key===k) return {kept:{bytes:built.bytes,notes:built.notes}};
      if(kp&&kp.key===k&&this.stampOk(kp.stamp)) return {kept:{bytes:kp.bytes,notes:kp.notes}};
      return {opts:o};
    }};
    return Dialog.open({title:'Download options',cls:'dlopt',body,actions:[{label:'Cancel',value:null},check,go]});
  },
  /* the Custom rows: resolution, JPEG quality, and two switches (shown only with Custom) */
  customRow(st,changed){
    const c=st.custom;
    const dpi=h('select',{class:'field','aria-label':'Resolution'},...DL_DPIS.map(d=>h('option',{value:String(d),selected:d===c.dpi},d+' dpi')));
    const qv=h('span','dlo-q',String(c.q)),q=h('input',{type:'range',class:'range',min:'40',max:'95',step:'5',value:String(c.q),'aria-label':'JPEG quality'});
    const st1=h('input',{type:'checkbox',checked:c.streams}),th=h('input',{type:'checkbox',checked:c.thumbs});
    dpi.addEventListener('change',()=>{c.dpi=+dpi.value;changed();});
    q.addEventListener('input',()=>{c.q=+q.value;qv.textContent=q.value;changed();});
    st1.addEventListener('change',()=>{c.streams=st1.checked;changed();});
    th.addEventListener('change',()=>{c.thumbs=th.checked;changed();});
    const el=h('div','dlo-custom',
      h('div','fld',h('span',null,'Resolution'),dpi,h('span','op-note','Pictures sharper than 1.25 times this are shrunk to it')),
      h('div','op-row',h('span','lab','JPEG quality'),q,qv),
      h('label','chk',st1,h('span',null,'Compress what isn’t compressed')),
      h('label','chk',th,h('span',null,'Leave out page thumbnails')));
    return {el,show:s=>{el.hidden=s.preset!=='custom';}};
  }
});
/* Extract's dialog line and Check size (save.js calls this when it exists): {body, actions, take(), done()} */
Out.dlCheck=function(pages){
  Dl.kept=null;
  const size=h('p',{class:'op-note','aria-live':'polite',style:{margin:'4px 0 0',minHeight:'1.45em'}});
  const act={label:'Check size',guard:async()=>{
    const o=Dl.opts(),k=Dl.key('extract',pages,o),stamp=Dl.stamp();
    Dl.kept=null;size.textContent='Checking size…';
    const r=await Dl.build(pages,'Checking size',o);
    if(r){Dl.kept={bytes:r.bytes,notes:r.notes,key:k,stamp};size.textContent=`This download: ${fmtBytes(r.bytes.length)}.`;}
    else size.textContent='';
    return false;
  }};
  return {body:[Out.dlLine(),size],actions:[act],
    take(){const kp=Dl.kept;Dl.kept=null;return kp&&kp.key===Dl.key('extract',pages,Dl.opts())&&Dl.stampOk(kp.stamp)?{bytes:kp.bytes,notes:kp.notes}:null;},
    done(){Dl.kept=null;}};
};
/* Extract and Split say which option they use: the remembered one */
Out.dlLine=()=>h('p',{class:'op-note',style:{margin:'10px 0 0'}},`Download option: ${DL_NAMES[Dl.preset()]}.`);
Settings.more.unshift(({sec,note,tog,fld})=>{
  const sel=h('select',{class:'field','aria-label':'Compression'},...Object.entries(DL_NAMES).map(([v,l])=>h('option',{value:v,selected:v===Dl.preset()},l)));
  sel.addEventListener('change',()=>Prefs.set('dlPreset',sel.value));
  return sec('Downloads',fld('Compression',sel),tog('Ask before downloading',Prefs.get('dlAsk',false)===true,v=>Prefs.set('dlAsk',v)),
    note('Set Custom’s resolution and quality, and check how big a download will be, in Download options (Ctrl+Shift+E, or the arrow beside Download PDF in Export).'));
});
/* ===== The optimizer: a stage of the writer that shrinks the pictures of the file being made (D4) ===== */
const Shrink={
  fail:false,/* a test hook: when true, the walk throws, so a row can show that a failure leaves the download as it was */
  /* Never lets an error out: one in here must not abort the download. Nothing is changed before the last step. */
  async run(w,doc,dl){
    if(!dl||!['balanced','small','custom'].includes(dl.preset)) return;
    try{await this.go(w,doc,dl);}
    catch(e){console.warn('Folio: shrinking pictures failed, the file is saved as it was',e);}
  },
  async go(w,doc,dl){
    const {PDFRef,PDFDict,PDFArray,PDFStream,PDFRawStream,PDFName,PDFNumber,PDFNull,decodePDFRawStream}=PDFLib,ctx=doc.context;
    const L=o=>pLook(ctx,o),num=o=>{o=L(o);return o instanceof PDFNumber?o.asNumber():undefined;},nm=o=>pName(L(o));
    const keepOps=new Set(['q','Q','cm','Do']);
    const pages=[],seenP=new Set();
    for(const pg of w.outPages||[]){if(pg?.ref&&!seenP.has(pg.ref.tag)){seenP.add(pg.ref.tag);pages.push(pg);}}
    const thumbs=dl.thumbs?pages.filter(pg=>pg.node.has(pNm('Thumb'))):[];
    const imgStage=new Map(),strStage=new Map();
    let nShrunk=0,bytesA=0,bytesB=0;
    /* ---- reading content ---- */
    const hasPred=st=>{
      const chk=d=>{d=L(d);return d instanceof PDFDict&&num(d.get(pNm('Predictor')))>1;};
      const p=L(st.dict.get(pNm('DecodeParms')));
      return p instanceof PDFArray?p.asArray().some(chk):chk(p);
    };
    /* a stream's text, or null when it can't be read as the viewers read it (a predictor, external data, too big) */
    const readStream=st=>{
      if(!(st instanceof PDFStream)||st.dict.has(pNm('F'))||hasPred(st)) return null;
      const t=streamText(ctx,st);
      return t==null||t.length>8e6?null:t;
    };
    /* ---- which resource dicts borrow (D4.3) ---- */
    /* the names a stream draws with Do, each once, read once per download (null when it can't be read as the viewers read it) */
    const doMemo=new Map();
    const doNames=st=>{
      let v=doMemo.get(st);
      if(v===undefined){
        const t=readStream(st);
        const O=t!=null&&t.includes('Do')?csOps(t):null;/* O.bad: an inline image whose end can't be confirmed, so what follows it is unknown (as unreadable as a stream we can't decode) */
        v=t==null||O?.bad?null:O?[...new Set(O.filter(o=>o.op==='Do'&&o.args[0]?.name!=null).map(o=>o.args[0].name))]:[];
        doMemo.set(st,v);
      }
      return v;
    };
    /* Does the stream draw a name that isn't in an /XObject dict of the resources it uses (its own, or its parent's when it has
       none)? pdfium falls back to the page's pictures when those resources have no /XObject dict at all, so such a stream borrows
       and every form it draws is followed, each with its own resources when they are a dict, otherwise with the parent's. A name
       missing from an existing /XObject dict draws nothing in PDF.js and pdfium, but PDF 1.1's rule reads the page's, so it counts
       too, to be safe. A form with its own resources is checked once per call; a form without any is checked in each context it
       is drawn from (seen is keyed by the form and the resources it is checked with). Each stream's names are read once per
       download (doNames); results are not kept, because they depend on the context. */
    const drawsMissing=(st,own,depth=0,seen=new Map())=>{
      const names=doNames(st);
      if(names==null) return true;
      const xo=own&&L(own.get(pNm('XObject')));
      for(const n of names){
        const r=xo instanceof PDFDict?xo.get(pNm(n)):undefined;
        if(r===undefined) return true;
        const f=L(r);
        if(!(f instanceof PDFStream)||nm(f.dict.get(pNm('Subtype')))!=='Form') continue;
        const fr=L(f.dict.get(pNm('Resources'))),use=fr instanceof PDFDict?fr:own;
        let cx=seen.get(f);
        if(!cx) seen.set(f,cx=new Set());
        if(cx.has(use)) continue;
        if(depth>=24) return true;
        cx.add(use);
        if(drawsMissing(f,use,depth+1,seen)) return true;
      }
      return false;
    };
    const resRaw=pg=>{let n=pg.node;for(let i=0;n&&i<64;i++){const v=n.get(pNm('Resources'));if(v!==undefined) return v;n=L(n.get(pNm('Parent')));if(!(n instanceof PDFDict)) break;}return undefined;};
    const annotBorrows=pg=>{
      const A=L(pg.node.get(pNm('Annots')));
      if(!(A instanceof PDFArray)) return false;
      for(const r of A.asArray()){
        const a=L(r),ap=a instanceof PDFDict?L(a.get(pNm('AP'))):null;
        if(!(ap instanceof PDFDict)) continue;
        for(const k of ['N','R','D']){
          const v=L(ap.get(pNm(k)));
          const list=v instanceof PDFStream?[v]:v instanceof PDFDict?[...v.entries()].map(([,x])=>L(x)).filter(x=>x instanceof PDFStream):[];
          for(const s of list){const own=L(s.dict.get(pNm('Resources')));if(!(own instanceof PDFDict)||drawsMissing(s,own)) return true;}
        }
      }
      return false;
    };
    const patFont=d=>{
      if(!d.has(pNm('XObject'))) return false;
      const pats=L(d.get(pNm('Pattern')));
      if(pats instanceof PDFDict) for(const [,r] of pats.entries()){
        const p=L(r);
        if(p instanceof PDFStream&&num(p.dict.get(pNm('PatternType')))===1&&drawsMissing(p,L(p.dict.get(pNm('Resources'))))) return true;
      }
      const gss=L(d.get(pNm('ExtGState')));
      if(gss instanceof PDFDict) for(const [,r] of gss.entries()){
        const g=L(r),sm=g instanceof PDFDict?L(g.get(pNm('SMask'))):null,G=sm instanceof PDFDict?L(sm.get(pNm('G'))):null;
        if(G instanceof PDFStream&&drawsMissing(G,L(G.dict.get(pNm('Resources'))))) return true;
      }
      const fonts=L(d.get(pNm('Font')));
      if(fonts instanceof PDFDict) for(const [,r] of fonts.entries()){
        const f=L(r);
        if(!(f instanceof PDFDict)||nm(f.get(pNm('Subtype')))!=='Type3'||f.has(pNm('Resources'))) continue;
        const cp=L(f.get(pNm('CharProcs')));
        if(cp instanceof PDFDict) for(const [,c] of cp.entries()){
          const t=readStream(L(c));
          const O=t!=null&&t.includes('Do')?csOps(t):null;
          if(t==null||(O&&(O.bad||O.some(o=>o.op==='Do')))) return true;
        }
      }
      return false;
    };
    /* ---- the taint (D4.3): a decision over the whole document, before any walk ---- */
    const ids=new Map();let nid=0;
    const idOf=h=>{if(h instanceof PDFRef) return h.tag;let k=ids.get(h);if(!k){k='d'+(++nid);ids.set(h,k);}return k;};
    const isH=v=>v instanceof PDFRef||v instanceof PDFDict||v instanceof PDFArray||v instanceof PDFStream;
    /* pdfium reads a soft-mask group whose resources have no /XObject dict (or which has no /Resources) with the PAGE's pictures,
       wherever the gs is set (PDF.js reads a group without /Resources with the resources where the gs is set, which patFont
       covers). So a page that reaches such a group, through its own resources,
       a form's, a pattern's, a Type3 font's or another soft-mask group's, borrows. Memoized per dict; a cycle ends as false. */
    const smMemo=new Map();
    const smIn=(res,depth=0)=>{
      if(!(res instanceof PDFDict)) return false;
      if(smMemo.has(res)) return smMemo.get(res);
      if(depth>=24) return true;
      smMemo.set(res,false);
      let hit=false;
      const sub=r=>{if(!hit){const v=L(r);if(v instanceof PDFDict&&smIn(v,depth+1)) hit=true;}};
      const gss=L(res.get(pNm('ExtGState')));
      if(gss instanceof PDFDict) for(const [,r] of gss.entries()){
        if(hit) break;
        const g=L(r),sm=g instanceof PDFDict?L(g.get(pNm('SMask'))):null,G=sm instanceof PDFDict?L(sm.get(pNm('G'))):null;
        if(!(G instanceof PDFStream)) continue;
        const gr=L(G.dict.get(pNm('Resources')));
        if(drawsMissing(G,gr instanceof PDFDict?gr:null)) hit=true;
        if(gr instanceof PDFDict) sub(gr);
      }
      const xo=L(res.get(pNm('XObject')));
      if(xo instanceof PDFDict) for(const [,r] of xo.entries()){const f=L(r);if(f instanceof PDFStream&&nm(f.dict.get(pNm('Subtype')))==='Form') sub(f.dict.get(pNm('Resources')));}
      const pats=L(res.get(pNm('Pattern')));
      if(pats instanceof PDFDict) for(const [,r] of pats.entries()){const p=L(r);if(p instanceof PDFStream) sub(p.dict.get(pNm('Resources')));}
      const fonts=L(res.get(pNm('Font')));
      if(fonts instanceof PDFDict) for(const [,r] of fonts.entries()){const f=L(r);if(f instanceof PDFDict&&nm(f.get(pNm('Subtype')))==='Type3') sub(f.get(pNm('Resources')));}
      smMemo.set(res,hit);
      return hit;
    };
    const annSm=pg=>{
      const A=L(pg.node.get(pNm('Annots')));
      if(!(A instanceof PDFArray)) return false;
      for(const r of A.asArray()){
        const a=L(r),ap=a instanceof PDFDict?L(a.get(pNm('AP'))):null;
        if(!(ap instanceof PDFDict)) continue;
        for(const k of ['N','R','D']){
          const v=L(ap.get(pNm(k)));
          const list=v instanceof PDFStream?[v]:v instanceof PDFDict?[...v.entries()].map(([,x])=>L(x)).filter(x=>x instanceof PDFStream):[];
          for(const s of list) if(smIn(L(s.dict.get(pNm('Resources'))))) return true;
        }
      }
      return false;
    };
    const annB=new Set();
    for(const pg of pages){const r=resRaw(pg);if(r!==undefined&&isH(r)&&(annotBorrows(pg)||smIn(L(r))||annSm(pg))) annB.add(idOf(r));}
    const looks=new Map();
    const look=h=>{
      const o=h instanceof PDFRef?L(h):h;
      if(o==null) return null;
      const id=idOf(h);
      let X=looks.get(id);
      if(X) return X;
      const d=o instanceof PDFStream?o.dict:o instanceof PDFDict?o:null,kids=[];
      if(d) for(const [k,v] of d.entries()){if(isH(v)) kids.push([k.decodeText(),v]);}
      else if(o instanceof PDFArray) o.asArray().forEach((v,i)=>{if(isH(v)) kids.push(['#'+i,v]);});
      X={id,type:d?nm(d.get(pNm('Type'))):'',subtype:d?nm(d.get(pNm('Subtype'))):'',borrow:o instanceof PDFDict&&(annB.has(id)||patFont(o)),kids};
      looks.set(id,X);
      return X;
    };
    const {clean}=optTaint([ctx.trailerInfo.Root,ctx.trailerInfo.Info].filter(x=>x!=null),look);
    /* ---- the walk (D4.4) ---- */
    const imgs=new Map(),allUses=new Map(),blocked=new Set(),formOps=new Map();
    let pageForms,pageBytes;
    const formGet=(k,st)=>{
      let e=formOps.get(k);
      if(e===undefined){const t=readStream(st),O=t==null?null:csOps(t);e=O==null||O.bad?null:{ops:O.filter(o=>keepOps.has(o.op)),len:t.length};formOps.set(k,e);}
      if(!e) return null;
      if(!pageForms.has(k)){pageForms.add(k);pageBytes+=e.len;if(pageBytes>16e6) return null;}
      return e.ops;
    };
    const R={uu:1,xo:(res,name)=>{
      const xod=res&&L(res.get(pNm('XObject')));
      if(!(xod instanceof PDFDict)) return null;
      const raw=xod.get(pNm(name));
      if(!(raw instanceof PDFRef)) return null;
      const st=L(raw);
      if(!(st instanceof PDFStream)) return null;
      const sub=nm(st.dict.get(pNm('Subtype')));
      if(sub==='Image'){
        const W=num(st.dict.get(pNm('Width'))),H=num(st.dict.get(pNm('Height')));
        if(!(W>0&&H>0)){blocked.add(raw.tag);return null;}
        if(!imgs.has(raw.tag)) imgs.set(raw.tag,{ref:raw,st,W,H});
        return {t:'img',k:raw.tag,w:W,h:H};
      }
      if(sub==='Form'){
        const mx=L(st.dict.get(pNm('Matrix'))),m=mx instanceof PDFArray?mx.asArray().map(num):null;
        return {t:'form',k:raw.tag,m:m&&m.length===6&&m.every(x=>typeof x==='number')?m:null,res:L(st.dict.get(pNm('Resources')))instanceof PDFDict?L(st.dict.get(pNm('Resources'))):null,ops:()=>formGet(raw.tag,st)};
      }
      return null;
    }};
    const block=(res,seen)=>{
      const xod=res&&L(res.get(pNm('XObject')));
      if(!(xod instanceof PDFDict)) return;
      for(const [,v] of xod.entries()){
        if(!(v instanceof PDFRef)) continue;
        const st=L(v);
        if(!(st instanceof PDFStream)) continue;
        const sub=nm(st.dict.get(pNm('Subtype')));
        if(sub==='Image') blocked.add(v.tag);
        else if(sub==='Form'&&!seen.has(v.tag)){seen.add(v.tag);const r=L(st.dict.get(pNm('Resources')));block(r instanceof PDFDict?r:res,seen);}
      }
    };
    for(const pg of pages){
      status('Shrinking pictures…');
      await sleep(0);
      if(this.fail) throw new Error('Shrink.fail');
      const r0=L(resRaw(pg)),res=r0 instanceof PDFDict?r0:null;
      pageForms=new Set();pageBytes=0;
      const C=L(pg.node.get(pNm('Contents'))),parts=C instanceof PDFArray?C.asArray():C?[C]:[],texts=[];
      let bad=false;
      for(const r of parts){const t=readStream(L(r));if(t==null){bad=true;break;}texts.push(t);pageBytes+=t.length;}
      if(!bad&&pageBytes>16e6) bad=true;
      let wk=null;
      if(!bad){
        const joined=texts.join('\n');
        if(!joined.includes('Do')) continue;
        R.uu=num(pg.node.get(pNm('UserUnit')))||1;
        const O=csOps(joined);
        if(O.bad) bad=true;/* its pictures stay as they are: what is drawn after the misread part is unknown */
        else{
          wk=optWalk({ops:O.filter(o=>keepOps.has(o.op)),res},R,{depth:24,ops:2000000});
          if(wk.bad) bad=true;
        }
      }
      if(bad){block(res,new Set());continue;}
      for(const [k,u] of wk.uses){if(!allUses.has(k)) allUses.set(k,[]);allUses.get(k).push(...u);}
    }
    /* ---- the images (D4.5 to D4.12) ---- */
    const intentBlocks=(()=>{
      const cat=L(ctx.trailerInfo.Root),oi=cat instanceof PDFDict?L(cat.get(pNm('OutputIntents'))):null;
      if(!(oi instanceof PDFArray)) return false;
      return oi.asArray().some(r=>{
        const d=L(r),pr=d instanceof PDFDict?L(d.get(pNm('DestOutputProfile'))):null;
        return pr instanceof PDFStream&&num(pr.dict.get(pNm('N')))!==3;
      });
    })();
    for(const [tag,uses] of allUses){
      if(!clean.has(tag)||blocked.has(tag)||w.optSkip?.has?.(tag)) continue;
      const im=imgs.get(tag);
      if(!im||w.optSkip?.has?.(im.ref)) continue;
      try{
        const need=optNeed(uses),sz=need&&optSize(im.W,im.H,need[0],need[1],dl);
        if(!sz) continue;
        const r=await this.image(ctx,im,sz,dl,intentBlocks);
        if(!r) continue;
        imgStage.set(tag,r);
        if(r.sref) imgStage.set(r.sref.tag,{ref:r.sref,stream:r.sstream});
        nShrunk++;bytesA+=r.a;bytesB+=r.b;
        await sleep(0);
      }catch(e){console.warn('Folio: a picture was left as it was',e);}
    }
    /* ---- streams that aren't compressed (D4.13) ---- */
    if(dl.streams){
      const seen=new Set(),todo=[ctx.trailerInfo.Root,ctx.trailerInfo.Info];
      while(todo.length){
        const o=todo.pop();
        if(o instanceof PDFRef){
          if(seen.has(o.tag)) continue;
          seen.add(o.tag);
          const x=L(o);
          if(x instanceof PDFStream&&!imgStage.has(o.tag)){
            const d=x.dict;
            if(!d.has(pNm('Filter'))&&!d.has(pNm('F'))&&!d.has(pNm('DecodeParms'))&&nm(d.get(pNm('Type')))!=='Metadata'){
              try{
                const b=x.getContents();
                if(b.length>64){
                  const z=ctx.flateStream(b).contents;
                  if(z.length<b.length){
                    const nd=d.clone(ctx);
                    nd.set(pNm('Filter'),pNm('FlateDecode'));nd.set(pNm('Length'),PDFNumber.of(z.length));
                    strStage.set(o.tag,{ref:o,stream:PDFRawStream.of(nd,z)});
                  }
                }
              }catch(e){console.warn('Folio: a stream was left as it was',e);}
            }
          }
          todo.push(x);
        }
        else if(o instanceof PDFDict){for(const [,v] of o.entries()) todo.push(v);}
        else if(o instanceof PDFArray){for(const v of o.asArray()) todo.push(v);}
        else if(o instanceof PDFStream) todo.push(o.dict);
      }
    }
    /* ---- apply (D4.14): nothing below decodes or encodes ---- */
    for(const pg of thumbs) pg.node.delete(pNm('Thumb'));
    for(const {ref,stream} of imgStage.values()) ctx.assign(ref,stream);
    for(const {ref,stream} of strStage.values()) ctx.assign(ref,stream);
    if(nShrunk) w.notes.shrunk={n:nShrunk,a:bytesA,b:bytesB};
  },
  /* One picture: a plain description of its dictionary, then decode, resample, encode, keep or drop. Returns
     {ref, stream, sref, sstream, a, b} or null to leave it as it was. */
  async image(ctx,im,sz,dl,intentBlocks){
    const {PDFName,PDFDict,PDFArray,PDFStream,PDFRawStream,PDFNumber,PDFNull,decodePDFRawStream}=PDFLib;
    const L=o=>pLook(ctx,o),num=o=>{o=L(o);return o instanceof PDFNumber?o.asNumber():undefined;},nm=o=>pName(L(o));
    const parm=o=>{
      o=L(o);
      if(o==null||o===PDFNull) return null;
      if(o instanceof PDFArray) return o.asArray().map(parm);
      if(!(o instanceof PDFDict)) return false;
      const r={};
      for(const [k,v] of o.entries()){const x=L(v);if(x instanceof PDFNumber) r[k.decodeText()]=x.asNumber();}
      return r;
    };
    /* a /Decode that maps every component to itself ([0 1], [0 1 0 1 0 1]) changes nothing: as if absent */
    const idDecode=a=>a instanceof PDFArray&&a.size()>0&&a.size()%2===0&&a.asArray().every((x,i)=>num(x)===i%2);
    const describe=(st,sub)=>{
      const d=st.dict,g=k=>L(d.get(pNm(k)));
      const f=g('Filter'),filter=f==null?[]:f instanceof PDFArray?f.asArray().map(nm):[pName(f)];
      const c=g('ColorSpace');
      let cs='other';
      if(c instanceof PDFName) cs=pName(c);
      else if(c instanceof PDFArray&&nm(c.asArray()[0])==='ICCBased'){const p=L(c.asArray()[1]);cs={icc:p instanceof PDFStream?num(p.dict.get(pNm('N'))):0};}
      const out={subtype:nm(d.get(pNm('Subtype'))),w:num(d.get(pNm('Width'))),h:num(d.get(pNm('Height'))),bpc:num(d.get(pNm('BitsPerComponent'))),
        imageMask:g('ImageMask')?.asBoolean?.()===true,mask:d.has(pNm('Mask')),decode:d.has(pNm('Decode'))&&!idDecode(g('Decode')),smaskInData:num(d.get(pNm('SMaskInData')))>0,
        alternates:d.has(pNm('Alternates')),f:d.has(pNm('F')),cs,filter,parms:parm(d.get(pNm('DecodeParms'))),matte:d.has(pNm('Matte')),
        jpeg:filter.length===1&&filter[0]==='DCTDecode'&&st instanceof PDFRawStream?jpegScan(st.contents):null,smask:null};
      if(!sub){const m=g('SMask');if(m instanceof PDFStream) out.smask=describe(m,true);else if(m!=null&&!(m instanceof PDFName)) out.smask={subtype:'bad'};}
      return out;
    };
    const st=im.st;
    if(!(st instanceof PDFRawStream)) return null;
    const q=optQual(describe(st));
    if(!q.ok) return null;
    const {W,H}=im,[W2,H2]=sz,comps=q.comps;
    const sm=q.smask?L(st.dict.get(pNm('SMask'))):null,smRef=q.smask?st.dict.get(pNm('SMask')):null;
    if(q.smask&&(!(sm instanceof PDFRawStream)||!(smRef instanceof PDFLib.PDFRef))) return null;
    const mkC=(w,h)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return c;};
    const free=c=>{if(c){c.width=0;c.height=0;}};
    const samplesOf=(s,pred,w,h,n)=>{
      let b=decodePDFRawStream(s).decode();
      if(pred>=10){b=pngUnpredict(b,w,n);if(!b) return null;}
      return b.length===w*h*n?b:null;
    };
    const toCanvas=(s,w,h,n)=>{
      const c=mkC(w,h),x=c.getContext('2d'),id=x.createImageData(w,h),d=id.data;
      for(let i=0,j=0,m=w*h;i<m;i++,j+=4){
        if(n===3){d[j]=s[3*i];d[j+1]=s[3*i+1];d[j+2]=s[3*i+2];}else d[j]=d[j+1]=d[j+2]=s[i];
        d[j+3]=255;
      }
      x.putImageData(id,0,0);
      return c;
    };
    const resample=(src,w,h)=>{
      let cur=src;
      for(const [sw,sh] of optSteps(src.width,src.height,w,h)){
        const c=mkC(sw,sh),x=c.getContext('2d');
        x.imageSmoothingQuality='high';x.drawImage(cur,0,0,sw,sh);
        if(cur!==src) free(cur);
        cur=c;
      }
      return cur;
    };
    const planes=(c,n)=>{
      const w=c.width,h=c.height,d=c.getContext('2d').getImageData(0,0,w,h).data,o=new Uint8Array(w*h*n);
      for(let i=0,j=0,m=w*h;i<m;i++,j+=4){if(n===3){o[3*i]=d[j];o[3*i+1]=d[j+1];o[3*i+2]=d[j+2];}else o[i]=d[j];}
      return o;
    };
    const toJpeg=async c=>{
      const b=await new Promise(r=>c.toBlob(r,'image/jpeg',dl.q));
      if(!b) throw new Error('JPEG');
      return jpegBare(new Uint8Array(await b.arrayBuffer()));
    };
    const deflate=(s,cols,n)=>ctx.flateStream(pngPredict(s,cols,n)).contents;
    const mk=(old,w,h,bytes,filter,predN,cs)=>{
      const d=old.dict.clone(ctx);
      d.set(pNm('Width'),PDFNumber.of(w));d.set(pNm('Height'),PDFNumber.of(h));d.set(pNm('BitsPerComponent'),PDFNumber.of(8));
      d.set(pNm('Filter'),pNm(filter));
      if(predN) d.set(pNm('DecodeParms'),ctx.obj({Predictor:15,Colors:predN,BitsPerComponent:8,Columns:w}));else d.delete(pNm('DecodeParms'));
      if(cs) d.set(pNm('ColorSpace'),pNm(cs));
      d.delete(pNm('DL'));
      d.set(pNm('Length'),PDFNumber.of(bytes.length));
      return PDFRawStream.of(d,bytes);
    };
    let src=null,dst=null,msrc=null,mdst=null;
    try{
      /* decode */
      let photo=true;
      if(q.kind==='flate'){
        const s=samplesOf(st,q.pred,W,H,comps);
        if(!s) return null;
        src=toCanvas(s,W,H,comps);
        photo=!flatColors(src);
      }else{
        const bare=jpegBare(st.contents),{img,url}=await decodeImg(new Blob([bare],{type:'image/jpeg'}));
        try{
          if(img.naturalWidth!==W||img.naturalHeight!==H) return null;
          src=mkC(W,H);src.getContext('2d').drawImage(img,0,0);
        }finally{URL.revokeObjectURL(url);}
      }
      /* the soft mask first: if it can't be read, the picture stays */
      let sres=null,smSize=null;
      if(sm){
        const smd=describe(sm,true);
        smSize=optScale(smd.w,smd.h,W,H,W2,H2);
        if(smSize){
          const sw=smd.w,sh=smd.h,ss=samplesOf(sm,q.smask.pred,sw,sh,1);
          if(!ss) return null;
          msrc=toCanvas(ss,sw,sh,1);
          mdst=resample(msrc,smSize[0],smSize[1]);
          sres=deflate(planes(mdst,1),smSize[0],1);
        }
      }
      dst=resample(src,W2,H2);
      /* encode */
      const asJpeg=q.kind==='dct'?(comps===3||(!q.icc&&!intentBlocks)):photo&&(comps===3||(!q.icc&&!intentBlocks));
      let stream,newColor;
      if(asJpeg){
        newColor=await toJpeg(dst);
        stream=mk(st,W2,H2,newColor,'DCTDecode',0,comps===1?'DeviceRGB':null);
      }else{
        newColor=deflate(planes(dst,comps),W2,comps);
        stream=mk(st,W2,H2,newColor,'FlateDecode',comps,null);
      }
      /* keep or drop */
      const a=st.contents.length+(sres?sm.contents.length:0),b=newColor.length+(sres?sres.length:0);
      if(!optKeep(a,b)) return null;
      const r={ref:im.ref,stream,a,b,sref:null,sstream:null};
      if(sres){
        r.sref=smRef;
        r.sstream=mk(sm,smSize[0],smSize[1],sres,'FlateDecode',1,null);
      }
      return r;
    }finally{free(src);free(dst);free(msrc);free(mdst);}
  }
};
PdfWriter.after.push(function(doc,dl){return Shrink.run(this,doc,dl);});

/* Out.make: Download opens the Download options dialog when asked to (Ctrl+Shift+E, the arrow's item, or Prefs dlAsk);
   every other case builds with the remembered preset.*/
{
  const make0=Out.make;
  Out.make=async function(pages,label,o){
    const ask=o?.kind==='save'&&(o.ask||Prefs.get('dlAsk',false)===true)&&typeof Dl.dialog==='function';
    try{
      let opts;
      if(ask){
        Dl.kept=null;
        const v=await Dl.dialog(pages,label);
        if(!v) return null;
        if(v.kept) return v.kept;
        opts=v.opts;
      }else opts=Dl.opts();
      return opts?await Dl.build(pages,label,opts):await make0.call(this,pages,label,o);
    }finally{Dl.kept=null;}
  };
  const rep0=Out.report;
  Out.report=function(n,what){
    if(n?.shrunk?.n) what=`${what}. Images shrunk: ${fmtBytes(n.shrunk.a)} to ${fmtBytes(n.shrunk.b)}`;
    return rep0.call(this,n,what);
  };
}
Actions.add({id:'dlopts',label:'Download options…',icon:'download',kbd:MOD+'Shift+E',on:()=>App.pages.length>0,run:()=>Out.save({ask:true})});
Keys.bind('mod+shift+e',()=>{if(App.pages.length) Actions.run('dlopts');},{inInput:true});
/* Export's Download PDF becomes a split button: the main part downloads, the arrow lists Download options. It comes after
   print.js and protect.js have spliced their items next to 'save'. */
{const it=group('export').items,k=it.indexOf('save');if(k>=0) it[k]={id:'download',label:'Download PDF',main:'save',items:['save','dlopts']};}
