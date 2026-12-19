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
  }else return no('filter');
  const r={ok:true,kind:fl==='DCTDecode'?'dct':'flate',comps,pred,gray:comps===1,icc:!!(d.cs&&d.cs.icc)};
  if(d.smask){
    const s=d.smask,sf=s.filter&&s.filter.length===1?s.filter[0]:null;
    if(s.subtype!=='Image'||sf!=='FlateDecode'||s.cs!=='DeviceGray'||s.bpc!==8||s.matte||s.decode||s.f||s.imageMask) return no('soft mask');
    if(!(s.w>0&&s.h>0&&s.w<=16384&&s.h<=16384&&s.w*s.h<=50e6)) return no('soft mask size');
    const p=parmOf(s.parms);
    if(p===false) return no('soft mask parameters');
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
/* Out.make: Download opens the Download options dialog when asked to (Ctrl+Shift+E, the arrow's item, or Prefs dlAsk);
   every other case builds with the remembered preset. The dialog (Dl.dialog) joins in step 2c. */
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
