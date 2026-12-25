
/* ===== Stage 6: OCR with tesseract.js =====
   Recognized words live on their page (p.ocr). Words over the page's own content are kept in page units; words over an
   image (pages made from images, images placed on pages) are kept with that image (p.ocr.g holds its geometry when it
   was read), so they follow it when it's moved, resized, turned, flipped or cropped, and go with it (ocrLive). They join
   the page's text as ordinary text items after the PDF's own (TextModel.merge): the text layer, selection and copying,
   Find, highlights and redaction treat them like the PDF's text; words over images get a text layer of their own above
   the objects (layer otext), so they can be selected there. Saving writes them as invisible text (3 Tr). tesseract.js
   runs in its own worker, loaded from jsDelivr; Folio gets the language data itself (from jsDelivr, or from a file
   picked once where the page may not download it) and puts it in tesseract.js's own cache. */
Object.assign(ICONS,{
  ocr:'<path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3"/><path d="M8 9h8M8 12h8M8 15h5"/>',
  ocrboxes:'<rect x="3" y="5" width="8" height="5" rx="1"/><rect x="13" y="5" width="8" height="5" rx="1"/><rect x="3" y="14" width="12" height="5" rx="1"/>',
  ocrstraight:'<path d="M7.5 4.2l10.6 1.9-2.4 13.6-10.6-1.9z"/><path d="M3 21.5h18"/>',
  ocrcheck:'<rect x="3" y="6" width="12" height="7" rx="1.5"/><path d="M13.5 17.5l3 3 5-6"/>',
  ocrclear:'<path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3"/><path d="M9.5 9.5l5 5M14.5 9.5l-5 5"/>'
});

/* ===== OCR math (pure, unit-tested) ===== */
const OCR_STYLE={fontFamily:'sans-serif',ascent:0.8,descent:-0.2,vertical:false};
const ocrR=v=>Math.round(v*100)/100;
/* A point and a direction of the recognized image (the page turned as shown, R a multiple of 90° clockwise) in the
   unturned page's pixels; W and H are the unturned image's size */
function ocrMap(R,W,H){
  R=((R%360)+360)%360;
  if(R===90) return {pt:(X,Y)=>[Y,H-X],dir:(a,b)=>[b,-a]};
  if(R===180) return {pt:(X,Y)=>[W-X,H-Y],dir:(a,b)=>[-a,-b]};
  if(R===270) return {pt:(X,Y)=>[W-Y,X],dir:(a,b)=>[-b,a]};
  return {pt:(X,Y)=>[X,Y],dir:(a,b)=>[a,b]};
}
/* tesseract.js blocks (image pixels, S per point) to stored lines: a = the line's direction (degrees, page units, y down),
   s = its size (points), w = words [text, x, y (the baseline where the word starts), length along the line, confidence] */
function ocrLines(blocks,S,map){
  const out=[];
  for(const b of blocks||[]) for(const pa of b.paragraphs||[]) for(const l of pa.lines||[]){
    const ws=(l.words||[]).filter(w=>w?.text&&w.text.trim()&&w.bbox);
    if(!ws.length) continue;
    const bb=l.bbox||ws[0].bbox,bl=l.baseline,lh=Math.max(1,bb.y1-bb.y0);
    let x0=bb.x0,y0=bb.y1,x1=bb.x1,y1=bb.y1;
    if(bl&&[bl.x0,bl.y0,bl.x1,bl.y1].every(Number.isFinite)&&bl.x1-bl.x0>1){x0=bl.x0;y0=bl.y0;x1=bl.x1;y1=bl.y1;}
    const k=(y1-y0)/(x1-x0),ang=Math.atan(k),c=Math.cos(ang),rh=l.rowAttributes?.rowHeight;
    const size=rh>0?Math.min(2*lh,Math.max(0.5*lh,rh)):lh,[dx,dy]=map.dir(c,Math.sin(ang));
    out.push({a:ocrR(Math.atan2(dy,dx)*180/Math.PI),s:ocrR(size/S),w:ws.map(w=>{
      const X=w.bbox.x0,[x,y]=map.pt(X,y0+k*(X-x0));
      return [w.text.trim(),ocrR(x/S),ocrR(y/S),ocrR((w.bbox.x1-w.bbox.x0)/c/S),Math.round(w.confidence??0)];
    })});
  }
  return out;
}
/* A word's length with the space after it: up to where the next word starts */
const ocrSpan=(l,i)=>{const w=l.w[i],n=l.w[i+1];if(!n) return w[3];const a=l.a*Math.PI/180;return Math.max(w[3],(n[1]-w[1])*Math.cos(a)+(n[2]-w[2])*Math.sin(a));};
/* Stored lines as PDF.js text items (they go after the PDF's own). An item reaches at most half an em past its word: Find's estimate mustn't lie across a
   black box over the gap to the next word (redHides would drop the word, which stays in the saved file) */
function ocrItems(lines,view,font='folio-ocr'){
  const out=[];
  for(const l of lines||[]){
    const a=l.a*Math.PI/180,dx=Math.cos(a),dy=Math.sin(a),s=l.s;
    l.w.forEach((w,i)=>{
      const last=i===l.w.length-1;
      out.push({str:last?w[0]:w[0]+' ',dir:'ltr',width:Math.min(ocrSpan(l,i),w[3]+0.5*s),height:s,transform:[s*dx,-s*dy,s*dy,s*dx,w[1]+view[0],view[3]-w[2]],fontName:font,hasEOL:last});
    });
  }
  return out;
}
/* A word's box as a quad (top-left, top-right, bottom-left, bottom-right) in page units, as redaction compares them */
function ocrQuad(l,w,len){
  const a=l.a*Math.PI/180,dx=Math.cos(a),dy=Math.sin(a),s=l.s,L=len??w[3],x=w[1],y=w[2];
  const ux=dy*0.8*s,uy=-dx*0.8*s,lx=-dy*0.2*s,ly=dx*0.2*s;
  return [x+ux,y+uy,x+ux+dx*L,y+uy+dy*L,x+lx,y+ly,x+lx+dx*L,y+ly+dy*L];
}
/* Saving: each character gets a 2-byte code of the invisible-text font, in order of first use */
function ocrHex(str,codes){
  let s='';
  for(const ch of str){let c=codes.get(ch);if(!c){c=codes.size+1;codes.set(ch,c);}s+=c.toString(16).padStart(4,'0');}
  return s;
}
/* ...Tz stretches its glyphs (each half an em wide) to the word's length... */
const ocrTz=(len,n,s)=>n&&s?Math.max(1,Math.min(1000,100*len/(n*0.5*s))):100;
/* ...and its ToUnicode CMap maps the codes back to the text */
function ocrCMap(codes){
  const u16=ch=>{const c=ch.codePointAt(0);return (c>0xffff?[0xd800+((c-0x10000)>>10),0xdc00+((c-0x10000)&1023)]:[c]).map(n=>n.toString(16).padStart(4,'0')).join('');};
  const E=[...codes].map(([ch,c])=>`<${c.toString(16).padStart(4,'0')}> <${u16(ch)}>`);
  let cm='/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n/CMapName /Adobe-Identity-UCS def\n/CMapType 2 def\n1 begincodespacerange\n<0000> <FFFF>\nendcodespacerange\n';
  for(let i=0;i<E.length;i+=100){const B=E.slice(i,i+100);cm+=`${B.length} beginbfchar\n${B.join('\n')}\nendbfchar\n`;}
  return cm+'endcmap\nCMapName currentdict /CMap defineresource pop\nend\nend\n';
}
/* Whether a file looks like Tesseract language data: gzipped, or a traineddata header (its number of entries) */
const ocrDataOk=b=>{if(!(b?.length>1000)) return false;if(b[0]===31&&b[1]===139) return true;const n=b[0]+b[1]*256+b[2]*65536+b[3]*16777216;return n>0&&n<=64;};
/* ...and, for a gzipped file, whether it really unzips (a fake or cut one doesn't) into more than a header */
async function ocrDataCheck(b){
  if(!ocrDataOk(b)) return false;
  if(!(b[0]===31&&b[1]===139)||typeof DecompressionStream==='undefined') return true;
  try{
    const u=new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
    if(u.length<=1000) return false;
    const n=u[0]+u[1]*256+u[2]*65536+u[3]*16777216;/* a traineddata file starts with its number of entries */
    return n>0&&n<=64;
  }catch(e){return false;}
}
/* Whether a point is inside an object's (turned) box */
function ocrIn(o,x,y){const t=-(o.rot||0)*Math.PI/180,X=x-(o.x+o.w/2),Y=y-(o.y+o.h/2);return Math.abs(X*Math.cos(t)-Y*Math.sin(t))<=o.w/2&&Math.abs(X*Math.sin(t)+Y*Math.cos(t))<=o.h/2;}
/* Recognized lines split into runs over the same image (the topmost under each word's middle; o = its id) or the page */
function ocrOwn(lines,imgs){
  const out=[];
  for(const l of lines){
    let run=null;
    for(const w of l.w){
      const q=ocrQuad(l,w),cx=(q[0]+q[6])/2,cy=(q[1]+q[7])/2;
      let o=null;
      for(let k=imgs.length-1;k>=0;k--) if(ocrIn(imgs[k],cx,cy)){o=imgs[k].id;break;}
      if(!run||(run.o||null)!==o){run={a:l.a,s:l.s,...(o?{o}:{}),w:[]};out.push(run);}
      run.w.push(w);
    }
  }
  return out;
}
/* An image object's geometry: box, turn, crop, flips and its picture */
const ocrGeo=o=>{const c=o.crop||{x:0,y:0,w:1,h:1};return [o.x,o.y,o.w,o.h,o.rot||0,c.x,c.y,c.w,c.h,o.flipH?1:0,o.flipV?1:0,o.asset];};
/* The affine map [a,b,c,d,e,f] (x' = a u + c v + e, y' = b u + d v + f) from the whole picture (u, v from 0 to 1) to the page */
function ocrAff(g){
  const [x,y,w,h,r,cx,cy,cw,ch,fh,fv]=g,t=r*Math.PI/180,co=Math.cos(t),si=Math.sin(t);
  const D1=w*(fh?-1:1)/cw,D2=h*(fv?-1:1)/ch,lx=w*(fh?1+cx/cw:-cx/cw)-w/2,ly=h*(fv?1+cy/ch:-cy/ch)-h/2,X=x+w/2,Y=y+h/2;
  return [co*D1,si*D1,-si*D2,co*D2,co*lx-si*ly+X,si*lx+co*ly+Y];
}
const ocrInv=m=>{const [a,b,c,d,e,f]=m,k=a*d-b*c;return [d/k,-b/k,-c/k,a/k,(c*f-d*e)/k,(b*e-a*f)/k];};
const ocrMul=(m,n)=>[m[0]*n[0]+m[2]*n[1],m[1]*n[0]+m[3]*n[1],m[0]*n[2]+m[2]*n[3],m[1]*n[2]+m[3]*n[3],m[0]*n[4]+m[2]*n[5]+m[4],m[1]*n[4]+m[3]*n[5]+m[5]];/* m after n */
/* Stored lines as they are now: those over an image follow it (cur(id) is its geometry now, null once deleted), go when
   it's deleted or its picture replaced, and lose the words cropped out; li and wi say where each word is stored */
function ocrLiveLines(lines,g,cur){
  const out=[];
  lines.forEach((l,li)=>{
    const all=l.w.map((_,i)=>i);
    if(!l.o){out.push({...l,li,wi:all});return;}
    const G=g?.[l.o],C=cur(l.o);
    if(!G||!C||C[11]!==G[11]) return;
    if(C.every((v,i)=>v===G[i])){out.push({...l,li,wi:all});return;}
    const U=ocrInv(ocrAff(G)),T=ocrMul(ocrAff(C),U),a=l.a*Math.PI/180,dx=Math.cos(a),dy=Math.sin(a);
    const ex=T[0]*dx+T[2]*dy,ey=T[1]*dx+T[3]*dy,k=Math.hypot(ex,ey)||1,det=Math.abs(T[0]*T[3]-T[1]*T[2]),w=[],wi=[];
    l.w.forEach((x,i)=>{
      const q=ocrQuad(l,x),cx=(q[0]+q[6])/2,cy=(q[1]+q[7])/2,u=U[0]*cx+U[2]*cy+U[4],v=U[1]*cx+U[3]*cy+U[5];
      if(u<C[5]-1e-6||u>C[5]+C[7]+1e-6||v<C[6]-1e-6||v>C[6]+C[8]+1e-6) return;
      w.push([x[0],ocrR(T[0]*x[1]+T[2]*x[2]+T[4]),ocrR(T[1]*x[1]+T[3]*x[2]+T[5]),ocrR(x[3]*k),x[4]]);wi.push(i);
    });
    if(w.length) out.push({a:ocrR(Math.atan2(ey,ex)*180/Math.PI),s:ocrR(l.s*det/k),o:l.o,w,li,wi});
  });
  return out;
}
/* A threshold between ink and paper (Otsu) from a 256-bin histogram of n pixels */
function ocrOtsu(hist,n){
  let sum=0,sB=0,wB=0,best=-1,t=127;
  for(let i=0;i<256;i++) sum+=i*hist[i];
  for(let i=0;i<256;i++){
    wB+=hist[i];
    if(!wB) continue;
    const wF=n-wB;
    if(!wF) break;
    sB+=i*hist[i];
    const d=sB/wB-(sum-sB)/wF,v=wB*wF*d*d;
    if(v>best){best=v;t=i;}
  }
  return t;
}
/* How far lines of text are turned (degrees, clockwise as seen) in a grey image W×H: the turn that stacks the ink into
   the sharpest rows (a projection profile), within ±M degrees; 0 when there's too little ink, or too much, to tell */
function ocrSkew(g,W,H,M=8){
  const hist=new Uint32Array(256);
  for(let i=0;i<g.length;i++) hist[g[i]]++;
  const t=Math.min(ocrOtsu(hist,g.length),200),st=Math.max(1,Math.round(Math.sqrt(W*H/1.5e6))),X=[],Y=[];
  let all=0;
  for(let y=0;y<H;y+=st) for(let x=0;x<W;x+=st){all++;if(g[y*W+x]<=t){X.push(x);Y.push(y);}}
  if(X.length<200||X.length>0.5*all) return 0;
  const n=X.length,off=Math.ceil((W+H)/st)+2,B=new Float64Array(2*off+2);
  const score=a=>{const r=a*Math.PI/180,c=Math.cos(r),s=Math.sin(r);B.fill(0);for(let i=0;i<n;i++) B[Math.round((Y[i]*c-X[i]*s)/st)+off]++;let e=0;for(let i=0;i<B.length;i++) e+=B[i]*B[i];return e;};
  let best=0,be=score(0);
  for(let k=-4*M;k<=4*M;k++){const a=k/4,e=score(a);if(e>be){be=e;best=a;}}
  const b0=best;
  for(let k=-5;k<=5;k++){const a=b0+k/20,e=score(a);if(e>be){be=e;best=a;}}
  return Math.round(best*100)/100;
}
/* ===== end of OCR math ===== */
/* The page's recognized lines now (cached on the stored object, keyed by its id and its images' geometry) */
const OCR_LIVE=new WeakMap();
function ocrLiveKey(p){
  const O=p.ocr;
  if(!O?.lines?.length) return '';
  return O.id+(O.g?'|'+Object.keys(O.g).map(id=>{const o=p.objs.find(x=>x.id===id);return o?ocrGeo(o).join(','):'-';}).join(';'):'');
}
function ocrLive(p){
  const O=p.ocr;
  if(!O?.lines?.length) return [];
  const k=ocrLiveKey(p),c=OCR_LIVE.get(O);
  if(c?.k===k) return c.L;
  const L=ocrLiveLines(O.lines,O.g,id=>{const o=p.objs.find(x=>x.id===id);return o&&o.type==='image'?ocrGeo(o):null;});
  OCR_LIVE.set(O,{k,L});
  return L;
}

const OCR_LANGS=[['eng','English'],['fra','French'],['deu','German'],['spa','Spanish'],['ita','Italian'],['por','Portuguese'],['nld','Dutch'],['dan','Danish'],['swe','Swedish'],['nor','Norwegian'],['fin','Finnish'],['pol','Polish'],['ces','Czech'],['slk','Slovak'],['hun','Hungarian'],['ron','Romanian'],['hrv','Croatian'],['tur','Turkish'],['ell','Greek'],['rus','Russian'],['ukr','Ukrainian'],['bul','Bulgarian'],['heb','Hebrew'],['ara','Arabic'],['hin','Hindi'],['vie','Vietnamese'],['ind','Indonesian'],['tha','Thai'],['chi_sim','Chinese (Simplified)'],['chi_tra','Chinese (Traditional)'],['jpn','Japanese'],['kor','Korean'],['lat','Latin']];
const ocrName=k=>OCR_LANGS.find(l=>l[0]===k)?.[1]||k;
const ocrN=(n,w)=>n+' '+w+(n===1?'':'s');
const OCR_V='7.0.0',OCR_CDN='https://cdn.jsdelivr.net/npm/',OCR_JS=OCR_CDN+`tesseract.js@${OCR_V}/dist/tesseract.min.js`,
  OCR_WORKER=OCR_CDN+`tesseract.js@${OCR_V}/dist/worker.min.js`,OCR_CORE=OCR_CDN+'tesseract.js-core@7.0.0',
  OCR_DATA=l=>OCR_CDN+`@tesseract.js-data/${l}/4.0.0_best_int/${l}.traineddata.gz`;

/* Language data, kept in tesseract.js's own cache (IndexedDB keyval-store, as idb-keyval makes it) under folio-ocr/:
   the worker reads it there (cacheMethod readOnly) instead of downloading it */
const OcrData={
  db:null,stored:null,key:l=>`folio-ocr/${l}.traineddata`,
  open(){return this.db||=new Promise((res,rej)=>{const r=indexedDB.open('keyval-store');r.onupgradeneeded=()=>r.result.createObjectStore('keyval');r.onsuccess=()=>{const d=r.result;d.onversionchange=()=>{d.close();this.db=null;};res(d);};r.onerror=()=>{this.db=null;rej(r.error);};});},
  async tx(mode,f){const db=await this.open();return new Promise((res,rej)=>{const t=db.transaction('keyval',mode),q=f(t.objectStore('keyval'));t.oncomplete=()=>res(q?.result);t.onerror=t.onabort=()=>rej(t.error);});},
  async langs(){try{return (await this.tx('readonly',s=>s.getAllKeys())).filter(k=>typeof k==='string'&&k.startsWith('folio-ocr/')).map(k=>k.slice(10,-12));}catch(e){return [];}},
  async has(l){try{return !!(await this.tx('readonly',s=>s.count(this.key(l))));}catch(e){return false;}},
  put(l,b){return this.tx('readwrite',s=>s.put(b,this.key(l)));},
  async del(l){try{await this.tx('readwrite',s=>s.delete(this.key(l)));}catch(e){}},
  async fetch(l,signal){
    const r=await fetch(OCR_DATA(l),{signal});
    if(!r.ok) throw new Error('HTTP '+r.status);
    const n=+r.headers.get('content-length')||0,rd=r.body?.getReader?.();
    if(!rd) return new Uint8Array(await r.arrayBuffer());
    const parts=[];let got=0;
    for(;;){const {done,value}=await rd.read();if(done) break;parts.push(value);got+=value.length;OcrRun.note(`Downloading the ${ocrName(l)} language data… `+(n?Math.round(got/n*100)+'%':fmtBytes(got)));}
    const b=new Uint8Array(got);let o=0;
    for(const p of parts){b.set(p,o);o+=p.length;}
    return b;
  },
  /* When it can't be downloaded (offline, blocked): a file the user picks once */
  async ask(l){
    const name=ocrName(l);
    for(;;){
      const v=await Dialog.open({title:`${name} language data`,
        body:h('div','ocr-data',
          h('p',null,`Folio couldn’t download the ${name} language data. Check your connection, or add the file: download it once and Folio keeps it in this browser.`),
          h('p',null,h('a',{href:OCR_DATA(l),target:'_blank',rel:'noopener noreferrer'},`${l}.traineddata.gz`),' (from jsDelivr). Any ',h('b',null,`${l}.traineddata`),' for Tesseract 4 or 5 works too.')),
        actions:[{label:'Cancel',value:null},{label:'Add language file…',value:'add',kind:'primary'}]});
      if(v!=='add') return null;
      const f=await pickOne('.traineddata,.gz');
      if(!f) continue;
      const b=new Uint8Array(await f.arrayBuffer());
      if(await ocrDataCheck(b)) return b;
      toast('That file isn’t Tesseract language data.',{kind:'err'});
    }
  },
  /* true when the data is there; this.stored names the language when this call put it there (so a later failure of the engine on it may take it out again) */
  async ensure(l,signal){
    this.stored=null;
    if(await this.has(l)) return true;
    let b=null;
    try{b=await this.fetch(l,signal);if(!await ocrDataCheck(b)){console.warn('Folio OCR: what was downloaded isn’t language data');b=null;}}catch(e){console.warn('Folio OCR: the language data couldn’t be downloaded',e);}
    if(signal?.aborted) return false;/* Stop: not the add-the-file dialog */
    if(!b) b=await this.ask(l);
    if(!b) return false;
    await this.put(l,b);
    this.stored=l;
    return true;
  }
};

/* The engine: one tesseract.js worker, reused, re-initialized for another language */
class OcrErr extends Error{}
function ocrWhy(e){
  if(e instanceof OcrErr) return e;
  const m=String(e?.message||e||'').replace(/^Error:\s*/,'');
  if(m==='timeout') return new OcrErr('The OCR engine didn’t start. Check your connection and try again.');
  const why=/worker/i.test(m)&&/polic|denied|secur/i.test(m)?'background workers are blocked here':/wasm|webassembly|compil|unsafe-eval/i.test(m)?'WebAssembly is blocked here':/polic|secur/i.test(m)?'the page’s security policy blocks it':'';
  if(why) return new OcrErr(`This viewer doesn’t let pages run the OCR engine (${why}). Download Folio and open the file from your computer to use OCR.`);
  const er=new OcrErr('The OCR engine couldn’t start: '+m.slice(0,160));
  er.data=/traineddata|compression|initiali[sz]ation|Failed loading language|Error opening data file/i.test(m);/* only a message that is about the data blames it: a script or network failure leaves the stored file alone */
  return er;
}
const Ocr={
  w:null,lang:null,log:null,
  async script(){
    if(window.Tesseract?.createWorker) return window.Tesseract;
    try{await loadScript(OCR_JS);}catch(e){}
    if(!window.Tesseract?.createWorker) throw new OcrErr('The OCR engine (tesseract.js) couldn’t be loaded from jsDelivr. Check your connection and try again.');
    return window.Tesseract;
  },
  /* the engine for a language. A start that Stop walked away from goes on in the background (pend): the next run takes it up instead of starting a second engine */
  pend:null,
  worker(l){
    if(this.pend?.l===l) return this.pend.p;
    const prev=this.pend?.p,mine=OcrData.stored===l;/* whether this run saved the language data: decided now, as a later run resets it */
    const e={l,p:null},clear=()=>{if(this.pend===e) this.pend=null;};
    e.p=(async()=>{if(prev){try{await prev;}catch(x){}}return this.start(l,mine);})();
    this.pend=e;
    e.p.then(clear,clear);
    return e.p;
  },
  async start(l,mine){
    if(this.w&&this.lang===l) return this.w;
    const T=await this.script();
    if(this.w){try{await this.w.reinitialize(l,1);this.lang=l;return this.w;}catch(e){await this.end();}}
    try{this.w=await this.spawn(T,l);}
    catch(e){
      /* data this run stored and the engine then failed on: take it out, so the next run downloads or asks again */
      if(e?.data&&mine){await OcrData.del(l);if(OcrData.stored===l) OcrData.stored=null;e.message=e.message.replace(/\.?$/,'.')+' Folio removed the language file it had just saved, so the next try starts again.';}
      throw e;
    }
    this.lang=l;
    console.info(`Folio: OCR engine running (tesseract.js ${OCR_V}, ${l})`);
    return this.w;
  },
  /* createWorker never settles when its language or init fails, unless an errorHandler is given: that rejects here */
  spawn(T,l){
    return new Promise((res,rej)=>{
      let done=false,dead=false;
      /* the Web Worker tesseract.js creates is caught, so that a start that fails can end it (the engine's own terminate isn't reachable then) */
      const made=[],W0=window.Worker,W1=function(...a){restore();const w=new W0(...a);if(dead) w.terminate();else made.push(w);return w;};
      W1.prototype=W0.prototype;window.Worker=W1;
      const restore=()=>{if(window.Worker===W1) window.Worker=W0;};
      const fail=e=>{if(done) return;done=true;dead=true;clearTimeout(tm);restore();for(const w of made){try{w.terminate();}catch(x){}}made.length=0;rej(ocrWhy(e));};
      const tm=setTimeout(()=>fail('timeout'),120000);
      let p;
      try{p=T.createWorker(l,1,{workerPath:OCR_WORKER,corePath:OCR_CORE,cachePath:'folio-ocr',cacheMethod:'readOnly',
        logger:m=>this.log?.(m),errorHandler:e=>{console.warn('Folio OCR:',e);fail(e);}});}catch(e){fail(e);return;}
      Promise.resolve(p).then(w=>{restore();if(done){w?.terminate?.();return;}done=true;clearTimeout(tm);res(w);},e=>{restore();fail(e);});
    });
  },
  async end(){const w=this.w;this.w=null;this.lang=null;try{await w?.terminate();}catch(e){}}
};

/* Whether a page has text of its own (scanned PDFs with a text layer already, files Folio saved after OCR) */
async function ocrOwnText(p){
  const k=p.src+':'+p.si;
  let tc=TextCache.get(k);
  if(!tc){tc=await (await App.sources.get(p.src).pdf.getPage(p.si+1)).getTextContent();TextCache.set(k,tc);}
  return tc.items.reduce((n,it)=>n+(it.str?it.str.replace(/\s/g,'').length:0),0)>=20;
}
/* The page as shown, without its comments: the PDF's drawing (or a white sheet for a page made from images), images taken
   from the PDF, what the PDF paints after them, then the images added on the page (signatures aside) */
const ocrImg=o=>o.type==='image'&&!o.sig&&App.assets.has(o.asset);
async function ocrCanvas(p,S){
  let c,ov=null;
  if(p.src!=null){c=await paintPage(await App.sources.get(p.src).pdf.getPage(p.si+1),S,{p},p.hid,0);ov=c._over;}
  else{c=document.createElement('canvas');c.width=Math.max(1,Math.round(p.w*S));c.height=Math.max(1,Math.round(p.h*S));const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);}
  /* paintPage's canvas keeps its gate (viewer.js gateCtx), which drops what is drawn after the first skipped image: compose on a plain copy */
  if(p.src!=null) c=ungate(c);
  const x=c.getContext('2d');
  if(p.src!=null&&orderUnknown(p.objs,p.id)) await ImgModel.get(p).catch(()=>null);
  /* the images in the page's stacking order, bottom to top (stackZones): the back zone, images in place, the rest of the PDF, the front zone */
  /* the images are used as they are now, as copies: a move or a turn while the page is read mustn't change where its words are taken to be (ocrLive maps them to the image's geometry at this moment, wherever it is later) */
  const cp=new Map(),snap=o=>{let c=cp.get(o);if(!c){c={...o};cp.set(o,c);}return c;};
  const Z=stackZones(p.objs,p.id,o=>imgN(p,o)),pick=a=>a.filter(ocrImg).map(snap),imgs=[...pick(Z.back),...pick(Z.inPlace),...pick(Z.front)];
  for(const o of pick(Z.back)) await drawImgObj(x,o,S);
  /* the covers of images that couldn't be left out hide the original, as on screen; then the images in place */
  for(const o of Z.inPlace){
    if(o.type==='patch'){
      const t=(o.rot||0)*D2R;x.save();x.translate((o.x+o.w/2)*S,(o.y+o.h/2)*S);x.rotate(t);x.translate(-o.w/2*S,-o.h/2*S);
      for(const r of o.rects||[]){x.fillStyle=r[4]||'#fff';x.fillRect(r[0]*S,r[1]*S,r[2]*S,r[3]*S);}
      x.restore();
    }else if(ocrImg(o)) await drawImgObj(x,snap(o),S);
  }
  if(ov){x.drawImage(ov,0,0);ov.width=0;}
  for(const o of pick(Z.front)) await drawImgObj(x,o,S);
  fillQuads(x,[...redOut(p),...redOutLines(p)],S);/* applied redactions are black, so recognition never reads what is under a mark, or a found word the box missed */
  return {c,imgs};
}
/* One page: drawn at about 300 dpi as shown (turned like the screen, so turned scans read upright), recognized, back in
   page units; words over an image are kept with it */
/* ...turned as shown (so turned scans read upright); W and H are the unturned drawing's size */
async function ocrShown(p,S){
  const R=rotOf(p),{c,imgs}=await ocrCanvas(p,S),W=c.width,H=c.height,t=document.createElement('canvas');
  [t.width,t.height]=R%180?[H,W]:[W,H];
  const x=t.getContext('2d',{willReadFrequently:true});
  x.fillStyle='#fff';x.fillRect(0,0,t.width,t.height);
  x.translate(...(R===90?[H,0]:R===180?[W,H]:R===270?[0,W]:[0,0]));x.rotate(R*Math.PI/180);
  x.drawImage(c,0,0);
  c.width=0;
  return {t,W,H,R,imgs};
}
async function ocrPage(w,p){
  const S=Math.min(300/72,Math.sqrt(30e6/(p.w*p.h))),{t,W,H,R,imgs}=await ocrShown(p,S);
  const blob=await new Promise(r=>t.toBlob(r,'image/png'));
  t.width=0;
  const res=await w.recognize(blob,{},{blocks:true}),lines=ocrOwn(ocrLines(res?.data?.blocks,S,ocrMap(R,W,H)),imgs),g={};
  for(const l of lines) if(l.o&&!g[l.o]) g[l.o]=ocrGeo(imgs.find(o=>o.id===l.o));
  return {lines,g:Object.keys(g).length?g:null};
}
/* A run over some pages, with its progress and a Stop button in a card; one undo step at the end */
const OcrRun={
  on:false,stop:false,card:null,ac:null,
  note(t){if(this.stop&&this.on) t='Stopping…';status(t);const s=this.card?.firstChild;if(s) s.textContent=t;},
  async go(pages,l,opt={}){
    if(this.on){toast('Text is already being recognized.');return;}
    if(Straight.busy){toast('Wait for straightening to finish.');return;}
    this.on=true;this.stop=false;this.ac=new AbortController();
    const back=document.activeElement;
    this.card=h('div',{class:'ocr-run',role:'status'},h('span',null,''),h('button',{type:'button',class:'btn',onclick:()=>{this.stop=true;this.ac.abort();this.note('Stopping…');}},'Stop'));
    document.body.append(this.card);Busy.start('');
    const got=[],skip={text:0,rec:0,img:0};
    let n=0,i=0,bad=0,started=false,fin=false;
    const msg=pc=>`Recognizing text${pages.length>1?` on page ${i} of ${pages.length}`:''}…${pc==null?'':' '+Math.round(pc*100)+'%'}`;
    let st=null;
    /* what was read is kept and told, however the run ended after its first page */
    const finish=()=>{
      if(fin||!started) return;
      fin=true;
      const live=got.filter(([p,r])=>App.pages.includes(p)&&r.lines.length);
      if(live.length){
        History.push(live.length>1?`Recognize text on ${live.length} pages`:'Recognize text');
        for(const [p,r] of live) p.ocr={id:uid('ocr'),lang:l,at:Date.now(),lines:r.lines,...(r.g?{g:r.g}:{})};
        markDirty();OcrView.sync();
      }
      const words=live.reduce((s,[,r])=>s+r.lines.reduce((t,x)=>t+x.w.length,0),0);
      const parts=[];
      if(st?.done.length) parts.push(`straightened ${ocrN(st.done.length,'page')}`);
      parts.push(live.length?`recognized ${ocrN(words,'word')}${pages.length>1?` on ${ocrN(live.length,'page')}`:''}`:n?'no text was found':'no page was recognized');
      if(bad) parts.push(`${ocrN(bad,'page')} couldn’t be read`);
      if(skip.rec&&pages.length===1&&!skip.text) parts.push('this page is already recognized: tick “Also pages that already have text” to read it again');
      else if(skip.text+skip.rec) parts.push(`${ocrN(skip.text+skip.rec,'page')} already had text`);
      const t=parts.join('; ');
      toast((this.stop?'Stopped. ':'')+t[0].toUpperCase()+t.slice(1)+'.');
    };
    const stopped=()=>{if(!this.stop) return false;toast('Stopped. No page was recognized.');return true;};
    try{
      /* the engine's script first (offline says so at once), then the language data, then the engine, and only then the pages are touched */
      this.note('Starting the OCR engine…');
      await Ocr.script();
      this.note(`Getting the ${ocrName(l)} language data…`);
      if(!await OcrData.ensure(l,this.ac.signal)){stopped();return;}
      if(stopped()) return;
      this.note('Starting the OCR engine…');
      Ocr.log=m=>{if(m?.status==='recognizing text') this.note(msg(m.progress||0));};
      /* Stop doesn't wait for the engine's start: it goes on in the background (Ocr.pend) for the next run */
      const wp=Ocr.worker(l);wp.catch(()=>{});
      const sig=this.ac.signal,w=await Promise.race([wp,new Promise(r=>{if(sig.aborted) r(null);else sig.addEventListener('abort',()=>r(null),{once:true});})]);
      if(stopped()) return;
      started=true;
      if(opt.straight){this.note('Straightening tilted pages…');st=await Straight.run(pages,()=>this.stop,pages.length>1?(k,n)=>this.note(`Straightening page ${k} of ${n}…`):null);}
      for(const p of pages){
        i++;
        if(this.stop) break;
        if(!App.pages.includes(p)) continue;
        if(p.src==null&&!p.objs.some(ocrImg)){skip.img++;continue;}/* a blank page: nothing to read */
        if(!opt.all&&ocrLive(p).length){skip.rec++;continue;}/* already read in Folio (and perhaps corrected), and its words still there */
        try{
          if(!opt.all&&p.src!=null&&await ocrOwnText(p)){skip.text++;continue;}
          this.note(msg(null));
          got.push([p,await ocrPage(w,p)]);n++;
        }catch(e){console.warn('Folio OCR: a page couldn’t be read',e);bad++;}
      }
      finish();
    }catch(e){
      console.warn('Folio OCR',e);
      if(e instanceof OcrErr) Dialog.open({title:'OCR couldn’t start',body:h('p','ocr-msg',e.message),actions:[{label:'OK',value:true,kind:'primary'}]});
      else toast('Text recognition failed: '+String(e?.message||e).replace(/^Error:\s*/,'').slice(0,120),{kind:'err'});
    }finally{
      try{finish();}catch(e){console.warn('Folio OCR',e);}
      const had=this.card?.contains(document.activeElement);
      Ocr.log=null;this.on=false;this.ac=null;this.card?.remove();this.card=null;Busy.end();
      if(had) (back?.isConnected&&back!==document.body?back:$('#strip [data-act="ocr"]'))?.focus?.();
    }
  }
};
async function ocrDialog(){
  if(!App.pages.length) return;
  if(OcrRun.on){toast('Text is already being recognized.');return;}
  if(Straight.busy){toast('Wait for straightening to finish.');return;}
  const cur=App.pages[App.cur],sel=PageSel.list(),have=new Set(await OcrData.langs());
  let scope=sel.length>1?'sel':'cur',lang=Prefs.get('ocrLang','eng'),all=false,straight=Prefs.get('ocrStraight',true)!==false;
  if(!OCR_LANGS.some(x=>x[0]===lang)) lang='eng';
  const opts=[['cur','This page'],...(sel.length>1?[['sel',`Selected (${sel.length})`]]:[]),['doc',`All pages (${App.pages.length})`]];
  const L=h('select',{class:'field','aria-label':'Language'},...OCR_LANGS.map(([k,name])=>h('option',{value:k,selected:k===lang},name+(have.has(k)?' (downloaded)':''))));
  L.addEventListener('change',()=>{lang=L.value;});
  const cb=h('input',{type:'checkbox'}),sb=h('input',{type:'checkbox',checked:straight});
  cb.addEventListener('change',()=>{all=cb.checked;});
  sb.addEventListener('change',()=>{straight=sb.checked;});
  const body=h('div','ocr-dlg',
    h('div','fld',h('span',null,'Pages'),seg(opts,scope,v=>{scope=v;})),
    h('label','fld',h('span',null,'Language'),L),
    h('label','chk',sb,h('span',null,'Straighten tilted pages first')),
    h('label','chk',cb,h('span',null,'Also pages that already have text')),
    h('p','ocr-note','Folio reads the words with Tesseract, here in your browser. The first time, it downloads the engine and the language data (a few megabytes) from jsDelivr.'));
  if(!await Dialog.open({title:'Recognize text',body,actions:[{label:'Cancel',value:null},{label:'Recognize',value:true,kind:'primary'}]})) return;
  Prefs.set('ocrLang',lang);Prefs.set('ocrStraight',straight);
  OcrRun.go(scope==='doc'?[...App.pages]:scope==='sel'?sel:[cur],lang,{all,straight});
}
function ocrClear(){
  const L=PageSel.acting().filter(p=>p.ocr);
  if(!L.length){toast(App.pages.some(p=>p.ocr)?'This page has no recognized text.':'No text has been recognized in this document.');return;}
  History.push(L.length>1?`Remove recognized text from ${L.length} pages`:'Remove recognized text');
  for(const p of L) delete p.ocr;
  markDirty();OcrView.sync();
  toast(L.length>1?`Removed the recognized text from ${L.length} pages.`:'Removed the recognized text.');
}

/* ===== Straighten tilted scans (stage 6 part 3) =====
   A page that is one scanned image (an image covering most of it) is measured as shown (ocrSkew at 100 dpi) and its
   image turned level: an image object directly, a PDF's image taken out first (ImgEdit.takeObj). Recognized words over
   the page's content become the image's first (ocrAdopt), so they turn with it. Pages with text of their own are left:
   that text wouldn't turn. One undo step for a run. */
function ocrAdopt(p,o){
  const O=p.ocr;
  if(!O?.lines?.some(l=>!l.o)) return;
  const L=[];
  for(const l of O.lines){if(l.o) L.push(l);else L.push(...ocrOwn([l],[o]));}
  if(!L.some(l=>l.o===o.id)) return;
  p.ocr={...O,id:uid('ocr'),lines:L,g:{...(O.g||{}),[o.id]:ocrGeo(o)}};
}
const Straight={
  async scan(p){
    const A=p.w*p.h,objs=p.objs.filter(o=>ocrImg(o)&&o.w*o.h>=0.6*A).sort((a,b)=>b.w*b.h-a.w*a.h);
    if(objs.length) return {o:objs[0]};
    if(p.src==null) return null;
    const m=await ImgModel.get(p),G=(m?.imgs||[]).filter(g=>!isHidden(p,g)).map(g=>({g,R:placeOf(g.q)})).filter(x=>x.R.skew<=0.035&&x.R.w*x.R.h>=0.6*A).sort((a,b)=>b.R.w*b.R.h-a.R.w*a.R.h);
    /* a scan under a redaction mark isn't taken out: the copy would carry the pixels the mark hides (ImgEdit.at refuses it too) */
    if(G.length&&redHit(p,[G[0].g.q])) return {red:true};
    return G.length?{g:G[0].g,m}:null;
  },
  async skew(p){
    const {t}=await ocrShown(p,100/72),d=t.getContext('2d',{willReadFrequently:true}).getImageData(0,0,t.width,t.height).data,g=new Uint8Array(t.width*t.height);
    for(let i=0,j=0;j<g.length;i+=4,j++) g[j]=(d[i]*77+d[i+1]*150+d[i+2]*29)>>8;
    const a=ocrSkew(g,t.width,t.height);
    t.width=0;
    return a;
  },
  busy:false,
  async run(pages,stop,prog){
    const r={done:[],level:0,scan:0,text:0,red:0};
    let pushed=false;
    const push=()=>{if(!pushed){History.push(pages.length>1?'Straighten pages':'Straighten page');pushed=true;}};
    let k=0;
    for(const p of pages){
      k++;
      if(stop?.()) break;
      if(!App.pages.includes(p)) continue;
      prog?.(k,pages.length);
      try{
        if(p.src!=null&&await ocrOwnText(p)){r.text++;continue;}
        const s=await this.scan(p);
        if(!s){r.scan++;continue;}
        if(s.red){r.red++;continue;}
        const a=await this.skew(p);
        if(Math.abs(a)<0.2){r.level++;continue;}
        let o=s.o;
        if(o) push();
        else{o=await ImgEdit.takeObj(p,s.g,s.m,push);if(!o){r.scan++;continue;}rerenderPage(p);}
        ocrAdopt(p,o);
        o.rot=ocrR((((o.rot||0)-a)%360+540)%360-180);
        r.done.push([p,a]);
        objsChanged(p);
      }catch(e){console.warn('Folio straighten',e);r.scan++;}
    }
    return r;
  }
};
function straightMsg(r,n){
  const d=r.done;
  if(n===1) return d.length?`Straightened the page by ${Math.abs(d[0][1]).toFixed(1)}°`:r.level?'This page is already straight':r.red?'Pages with redactions aren’t straightened':r.text?'This page has text of its own, which wouldn’t turn with it':'Only a page that is one scanned image can be straightened';
  const parts=[d.length?`Straightened ${ocrN(d.length,'page')}`:'No page needed straightening'];
  if(r.level&&d.length) parts.push(`${r.level} ${r.level===1?'was':'were'} already straight`);
  if(r.scan) parts.push(`${r.scan} ${r.scan===1?'isn’t a scanned image':'aren’t scanned images'}`);
  if(r.text) parts.push(`${r.text} ${r.text===1?'has text of its own':'have text of their own'}`);
  if(r.red) parts.push(`${r.red} ${r.red===1?'has':'have'} redactions`);
  return parts.join('; ');
}
async function straightDialog(){
  if(!App.pages.length) return;
  if(Straight.busy){toast('Wait for straightening to finish.');return;}
  const cur=App.pages[App.cur],sel=PageSel.list();
  let scope=sel.length>1?'sel':'cur';
  const opts=[['cur','This page'],...(sel.length>1?[['sel',`Selected (${sel.length})`]]:[]),['doc',`All pages (${App.pages.length})`]];
  const body=h('div','ocr-dlg',h('div','fld',h('span',null,'Pages'),seg(opts,scope,v=>{scope=v;})),
    h('p','ocr-note','Folio turns tilted scans level: pages that are one scanned image, tilted up to 8° either way. Recognized words turn with them.'));
  if(OcrRun.on){toast('Wait for text recognition to finish, or stop it.');return;}
  if(!await Dialog.open({title:'Straighten pages',body,actions:[{label:'Cancel',value:null},{label:'Straighten',value:true,kind:'primary'}]})) return;
  if(OcrRun.on){toast('Wait for text recognition to finish, or stop it.');return;}
  if(Straight.busy){toast('Wait for straightening to finish.');return;}
  const pages=scope==='doc'?[...App.pages]:scope==='sel'?sel:[cur];
  Busy.start('Straightening');Straight.busy=true;
  let r=null;
  try{r=await Straight.run(pages,null,pages.length>1?(k,n)=>status(`Straightening page ${k} of ${n}…`):null);}finally{Straight.busy=false;Busy.end();}
  toast(straightMsg(r,pages.length)+'.');
}

/* The page's text: the PDF's own, then the recognized words over its content, then those over images (copies of a page
   share them, and their model). Words over images get a text layer above the objects: otext */
TextModel.key=p=>(p.src!=null?p.src+':'+p.si:'p:'+p.id)+(p.ocr?.lines?.length?'|'+ocrLiveKey(p):'');
TextModel.has=p=>ocrLive(p).length>0;
TextModel.merge=(tc,p)=>{
  const L=ocrLive(p);
  if(!L.length) return tc;
  const a=ocrItems(L.filter(l=>!l.o),p.view),b=ocrItems(L.filter(l=>l.o),p.view,'folio-ocr-o');
  return {items:[...tc.items,...a,...b],styles:{...tc.styles,'folio-ocr':OCR_STYLE,'folio-ocr-o':OCR_STYLE},lang:tc.lang,main:tc.items.length+a.length};
};
TextModel.extra=async(v,tc,n,vp)=>{
  let L=v.layers.otext;
  if(n>=tc.items.length){if(L){L.remove();delete v.layers.otext;}return;}
  if(!L){L=v.layer('otext');L.classList.add('textLayer');}
  L.textContent='';
  const divs=[];
  await pdfjsLib.renderTextLayer({textContentSource:{items:tc.items.slice(n),styles:tc.styles},container:L,viewport:vp,textDivs:divs}).promise;
  divs.forEach((d,j)=>{d._ti=n+j;});
  L.append(h('div','endOfContent'));
};
{const rl0=PageView.prototype.release;PageView.prototype.release=function(){rl0.call(this);if(this.layers.otext){this.layers.otext.remove();delete this.layers.otext;}};}
/* After recognizing, removing, correcting, undo and redo, and when images move: text layers whose words changed are made again */
const OcrView={
  t:0,
  later(){if(!this.t) this.t=setTimeout(()=>{this.t=0;this.sync();});},
  drop(v){for(const n of ['text','otext']) if(v.layers[n]){v.layers[n].remove();delete v.layers[n];}v.textDone=false;},
  sync(){
    const keys=new Set(App.pages.map(p=>TextModel.key(p)));
    for(const k of [...TextModel.cache.keys()]) if(k.includes('|')&&!keys.has(k)) TextModel.cache.delete(k);
    for(const v of Viewer.views.values()){
      if(!v.alive) continue;
      const k=TextModel.key(v.p);
      if(v.p.src==null){
        if((v.tk||'')!==k&&(v.textDone||TextModel.has(v.p))){this.drop(v);v.tk='';if(TextModel.has(v.p)) v.text(null);}
      }else if(v.textDone&&(v.tk||'')!==k){
        this.drop(v);
        App.sources.get(v.p.src)?.pdf.getPage(v.p.si+1).then(pg=>{if(v.alive&&!v.textDone&&v.canvas) v.text(pg);});
      }
      OcrShow.paint(v);
    }
  }
};
/* Show recognized text: each word's box, low-confidence words in orange */
const OcrShow={
  on:false,
  set(on){if(this.on===on) return;this.on=on;this.all();ocrPressed();},
  paint(v){
    const p=v.p,L0=this.on?ocrLive(p):[];
    let L=v.layers?.ocr;
    if(!L0.length){if(L){L.remove();delete v.layers.ocr;}return;}
    if(!L) L=v.layer('ocr');
    const cur=OcrCheck.on&&OcrCheck.cur?.p===p?OcrCheck.cur:null,k=ocrLiveKey(p)+':'+p.w+':'+p.h+':'+(cur?cur.li+'.'+cur.wi:'');
    if(L._k===k) return;
    L._k=k;
    let s=L._svg;
    if(!s){s=document.createElementNS('http://www.w3.org/2000/svg','svg');L.append(s);L._svg=s;}
    s.setAttribute('viewBox',`0 0 ${p.w} ${p.h}`);Object.assign(s.style,{width:zpx(p.w),height:zpx(p.h)});
    let m='';
    for(const l of L0) l.w.forEach((w,j)=>{
      const q=ocrQuad(l,w).map(ocrR),c=cur&&l.li===cur.li&&l.wi[j]===cur.wi?'cur':w[4]<60?'lo':'';
      m+=`<polygon${c?` class="${c}"`:''} points="${q[0]},${q[1]} ${q[2]},${q[3]} ${q[6]},${q[7]} ${q[4]},${q[5]}"/>`;
    });
    s.innerHTML=m;
  },
  all(){for(const v of Viewer.views.values()) if(v.alive) this.paint(v);}
};
/* Check doubtful words: from this page on, each word under 60% certain in turn, in a small card under it; Enter keeps
   what's typed (a correction or the word as it is), and it isn't doubtful any more */
const OcrCheck={
  on:false,list:[],i:0,el:null,inp:null,cur:null,was:false,back:null,
  start(){
    if(this.on) return;
    const n=App.pages.length,list=[];
    for(let k=0;k<n;k++){const p=App.pages[(App.cur+k)%n];for(const l of ocrLive(p)) l.w.forEach((w,j)=>{if(w[4]<60) list.push({p,li:l.li,wi:l.wi[j]});});}
    if(!list.length){toast(App.pages.some(p=>p.ocr?.lines?.length)?'No doubtful words: every recognized word is at least 60% certain.':'No text has been recognized in this document yet.');return;}
    this.on=true;this.list=list;this.i=0;this.was=OcrShow.on;this.back=document.activeElement;
    this.inp=h('input',{class:'field',type:'text','aria-label':'The recognized word',spellcheck:'true'});
    this.inp.addEventListener('keydown',e=>{e.stopPropagation();if(e.key==='Enter'){e.preventDefault();if(e.shiftKey) this.go(-1);else this.keep();}else if(e.key==='Escape'){e.preventDefault();this.end();}});
    const B=(t,f,k)=>h('button',{type:'button',class:'btn'+(k?' '+k:''),onclick:f},t);
    this.el=h('div',{class:'ocr-check',role:'dialog','aria-label':'Check doubtful words'},h('div','oc-head',''),this.inp,
      h('div','oc-acts',B('Back',()=>this.go(-1)),B('Skip',()=>this.go(1)),B('Keep',()=>this.keep(),'primary'),B('Done',()=>this.end())));
    document.body.append(this.el);
    OcrShow.set(true);this.show();
  },
  word(){const W=this.list[this.i];return W&&App.pages.includes(W.p)&&W.p.ocr?.lines?.[W.li]?.w?.[W.wi]?W:null;},
  show(){
    let W=this.word();
    while(!W&&this.i<this.list.length-1){this.i++;W=this.word();}
    if(!W){this.end(true);return;}
    const {p,li,wi}=W;
    this.cur={p,li,wi};
    this.el.firstChild.textContent=`Doubtful word ${this.i+1} of ${this.list.length}`;
    this.inp.value=p.ocr.lines[li].w[wi][0];
    const i=App.pages.indexOf(p);
    if(i!==App.cur) setCur(i);
    OcrShow.all();
    const l=ocrLive(p).find(x=>x.li===li),j=l?l.wi.indexOf(wi):-1,v=Viewer.views.get(p.id),D=$('#desk');
    if(j>=0&&v){
      const q=ocrQuad(l,l.w[j]),c=nativeToClient(v,(q[0]+q[6])/2,(q[1]+q[7])/2),d=D.getBoundingClientRect();
      if(c.x<d.left+40||c.x>d.right-40||c.y<d.top+40||c.y>d.bottom-170) D.scrollBy({left:c.x-(d.left+d.width/2),top:c.y-(d.top+d.height/3)});
      const P=[0,2,4,6].map(k=>nativeToClient(v,q[k],q[k+1])),y=Math.max(...P.map(r=>r.y))+10,x=Math.min(...P.map(r=>r.x));
      Object.assign(this.el.style,{left:Math.max(8,Math.min(innerWidth-this.el.offsetWidth-8,x))+'px',top:Math.max(8,Math.min(innerHeight-this.el.offsetHeight-8,y))+'px'});
    }
    this.inp.focus();this.inp.select();
  },
  keep(){
    const W=this.word();
    if(!W){this.go(1);return;}
    const w=W.p.ocr.lines[W.li].w[W.wi],t=this.inp.value.trim();
    if(!t){this.go(1);return;}
    History.push(t!==w[0]?'Correct a recognized word':'Keep a recognized word');
    w[0]=t;w[4]=100;W.p.ocr.id=uid('ocr');
    markDirty();OcrView.sync();this.go(1);
  },
  go(d){this.i=Math.max(0,this.i+d);if(this.i>=this.list.length) this.end(true);else this.show();},
  end(all){
    if(!this.on) return;
    this.on=false;this.cur=null;
    const had=this.el?.contains(document.activeElement);
    this.el?.remove();this.el=this.inp=null;
    if(had){const b=this.back;(b?.isConnected&&b!==document.body?b:$('#strip [data-act="ocrcheck"]'))?.focus?.();}
    this.back=null;
    if(!this.was) OcrShow.set(false);else OcrShow.all();
    if(all) toast('Checked the doubtful words.');
  }
};
/* Applying redactions deletes the recognized words under the marks (Redact.mark, in the same undo step). A line is split where a word went, so the word
   before the hole keeps its own width (ocrSpan gives the others up to the next word, which would now reach across the black box). The doubtful-words
   card closes: it holds word positions, and Keep would write its word (perhaps the removed one) over another */
function ocrCut(p,Q){
  if(!p.ocr?.lines?.length||!Q.length) return;
  const gone=new Set();
  for(const l of ocrLive(p)) l.w.forEach((w,j)=>{const q=ocrQuad(l,w);if(Q.some(m=>quadsHit(q,m))) gone.add(l.li+':'+l.wi[j]);});
  if(!gone.size) return;
  OcrCheck.end();
  p.ocr.lines=p.ocr.lines.flatMap((l,li)=>{
    const R=[[]];
    l.w.forEach((w,wi)=>{if(gone.has(li+':'+wi)) R.push([]);else R[R.length-1].push(w);});
    return R.filter(w=>w.length).map(w=>({...l,w}));
  });
  p.ocr.id=uid('ocr');OcrView.later();
}
{const mk0=Redact.mark;Redact.mark=async function(p,marks){ocrCut(p,marks.flatMap(redQuads));return mk0.call(this,p,marks);};}
/* A copy of a page keeps the words of its images (their ids are new) */
{const cp0=clonePage;clonePage=function(p,...a){
  const c=cp0(p,...a);
  if(c?.ocr?.g&&c.objs?.length===p.objs.length){
    const M={};p.objs.forEach((o,i)=>{M[o.id]=c.objs[i].id;});
    c.ocr={...c.ocr,g:Object.fromEntries(Object.entries(c.ocr.g).map(([k,v])=>[M[k]||k,v])),lines:c.ocr.lines.map(l=>l.o?{...l,o:M[l.o]||l.o}:l)};
  }
  return c;
};}

/* Saved files: the words as invisible text (3 Tr) in a Type0 font with Identity-H codes and a ToUnicode CMap, so any
   language is kept; not embedded, which PDF/A allows for invisible text. Words under applied redactions, or under a
   text edit's cover (the edit replaces them), are left out. */
PdfWriter.prototype.ocrFont=function(){
  if(this._ocr) return this._ocr;
  const {PDFString}=PDFLib,ctx=this.doc.context,tu=ctx.nextRef();
  const fd=ctx.register(ctx.obj({Type:'FontDescriptor',FontName:'FolioOCR',Flags:4,FontBBox:[0,-200,500,800],ItalicAngle:0,Ascent:800,Descent:-200,CapHeight:700,StemV:80}));
  const cid=ctx.register(ctx.obj({Type:'Font',Subtype:'CIDFontType2',BaseFont:'FolioOCR',CIDSystemInfo:{Registry:PDFString.of('Adobe'),Ordering:PDFString.of('Identity'),Supplement:0},FontDescriptor:fd,DW:500,CIDToGIDMap:'Identity'}));
  this._ocr={ref:ctx.register(ctx.obj({Type:'Font',Subtype:'Type0',BaseFont:'FolioOCR',Encoding:'Identity-H',DescendantFonts:[cid],ToUnicode:tu})),tu,codes:new Map()};
  return this._ocr;
};
PdfWriter.prototype.ocrDraw=function(pg,p){
  const L=ocrLive(p);
  if(!L.length) return;
  const RQ=[...redOut(p),...redOutLines(p)],cov=p.objs.filter(o=>o.type==='patch'&&o.lines?.length),F=this.ocrFont(),v=p.view;
  let ops='',n=0;
  for(const l of L){
    const a=l.a*Math.PI/180,dx=Math.cos(a),dy=Math.sin(a);
    let line='';
    l.w.forEach((w,i)=>{
      const len=ocrSpan(l,i),q=ocrQuad(l,w);
      if(RQ.some(r=>quadsHit(q,r))||cov.some(o=>ocrIn(o,(q[0]+q[6])/2,(q[1]+q[7])/2))) return;
      const t=i===l.w.length-1?w[0]:w[0]+' ';
      line+=`${nf(dx)} ${nf(-dy)} ${nf(dy)} ${nf(dx)} ${nf(w[1]+v[0])} ${nf(v[3]-w[2])} Tm ${nf(ocrTz(len,[...t].length,l.s))} Tz <${ocrHex(t,F.codes)}> Tj\n`;n++;
    });
    if(line) ops+=`/FONT ${nf(l.s)} Tf\n`+line;
  }
  if(!n) return;
  const g=new PageOps(this,pg);
  g.s+='q\nBT\n3 Tr\n'+ops.replaceAll('/FONT',g.font(F))+'ET\nQ\n';g.done();
};
{
  const tw0=PdfWriter.prototype.twinsDone;
  PdfWriter.prototype.twinsDone=function(){tw0?.call(this);if(this._ocr){const ctx=this.doc.context;ctx.assign(this._ocr.tu,ctx.flateStream(ocrCMap(this._ocr.codes)));}};
}

/* The OCR group (before Export) and Recognize text in Organize too */
Actions.add({id:'ocr',label:'Recognize text',icon:'ocr',on:()=>App.pages.length>0,run:()=>ocrDialog()});
Actions.add({id:'ocrstraight',label:'Straighten pages',icon:'ocrstraight',on:()=>App.pages.length>0,run:()=>straightDialog()});
Actions.add({id:'ocrshow',label:'Show recognized text',icon:'ocrboxes',on:()=>App.pages.length>0,run:()=>{
  OcrShow.set(!OcrShow.on);
  if(OcrShow.on&&!App.pages.some(p=>p.ocr?.lines?.length)) toast('No text has been recognized in this document yet.');
}});
Actions.add({id:'ocrcheck',label:'Check doubtful words',icon:'ocrcheck',on:()=>App.pages.length>0,run:()=>OcrCheck.start()});
Actions.add({id:'ocrclear',label:'Remove recognized text',icon:'ocrclear',on:()=>App.pages.length>0,run:()=>ocrClear()});
Groups.splice(Groups.findIndex(g=>g.id==='export'),0,{id:'ocr',label:'OCR',icon:'ocr',items:['ocr','ocrstraight','ocrshow','ocrcheck','ocrclear'],note:''});
group('organize').items.push('|','ocr');
const ocrPressed=()=>$$('#strip [data-act="ocrshow"]').forEach(b=>b.setAttribute('aria-pressed',String(OcrShow.on)));
{const rs0=renderStrip;renderStrip=function(){rs0();ocrPressed();};}
bus.on('text',v=>OcrShow.paint(v));
bus.on('restore',()=>{OcrCheck.end();OcrView.later();});
bus.on('pages',()=>OcrView.later());
bus.on('geom',()=>{if(App.pages.some(p=>p.ocr?.g)) OcrView.later();});
bus.on('reset',()=>{OcrCheck.end();OcrShow.on=false;});
/* The words' boxes go away on Escape and when another group is picked (user request) */
bus.on('group',()=>{if(App.group!=='ocr'){OcrCheck.end();OcrShow.set(false);}});
{const he0=Hooks.escape;Hooks.escape=()=>{const r=he0?.();if(OcrCheck.on){OcrCheck.end();return true;}if(OcrShow.on){OcrShow.set(false);return true;}return r;};}
