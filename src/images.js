
/* ===== Stage 1b: image import pipeline =====
   Rules: JPEG and PNG files that are already embeddable are kept byte-for-byte.
   A photo's EXIF orientation is stored (not baked in) so the original stays untouched;
   the browser displays it upright, and export applies the same orientation.
   Everything else is converted once, with a note the user can see. */
const ANIM_NOTE='Only the first frame of the animation is used';
const fmtPx=(w,hh)=>`${w.toLocaleString()} × ${hh.toLocaleString()}`;

function parseTiff(b,o,len){
  const end=Math.min(b.length,o+len);
  if(o+8>end) return null;
  const le=b[o]===0x49&&b[o+1]===0x49;
  if(!le&&!(b[o]===0x4D&&b[o+1]===0x4D)) return null;
  const u16=p=>p+2<=end?(le?b[p]|(b[p+1]<<8):(b[p]<<8)|b[p+1]):0;
  const u32=p=>p+4<=end?(le?(b[p]|(b[p+1]<<8)|(b[p+2]<<16)|(b[p+3]<<24))>>>0:((b[p]<<24)|(b[p+1]<<16)|(b[p+2]<<8)|b[p+3])>>>0):0;
  if(u16(o+2)!==42) return null;
  const r={orient:1,dpi:0,date:0};
  let xres=0,unit=2,exif=0;
  const ifd=o+u32(o+4),n=u16(ifd);
  for(let k=0;k<n&&k<400;k++){
    const e=ifd+2+k*12;
    if(e+12>end) break;
    const tag=u16(e);
    if(tag===0x0112) r.orient=u16(e+8);
    else if(tag===0x011A){const p=o+u32(e+8),d=u32(p+4);if(d) xres=u32(p)/d;}
    else if(tag===0x0128) unit=u16(e+8);
    else if(tag===0x8769) exif=o+u32(e+8);
  }
  if(xres) r.dpi=unit===3?xres*2.54:unit===2?xres:0;
  if(exif&&exif+2<end){
    const m=u16(exif);
    for(let k=0;k<m&&k<400;k++){
      const e=exif+2+k*12;
      if(e+12>end) break;
      if(u16(e)!==0x9003) continue;
      const p=o+u32(e+8),s=latin1(b.subarray(p,Math.min(end,p+19)));
      const mm=s.match(/^(\d{4}):(\d\d):(\d\d) (\d\d):(\d\d):(\d\d)/);
      if(mm) r.date=new Date(+mm[1],mm[2]-1,+mm[3],+mm[4],+mm[5],+mm[6]).getTime()||0;
    }
  }
  if(!(r.orient>=1&&r.orient<=8)) r.orient=1;
  return r;
}
function parseJpeg(b){
  if(b[0]!==0xFF||b[1]!==0xD8) return null;
  const r={w:0,h:0,comps:0,prec:8,sof:0,orient:1,dpi:0,date:0};
  let i=2;
  while(i+3<b.length){
    if(b[i]!==0xFF){i++;continue;}
    const m=b[i+1];
    if(m===0xFF){i++;continue;}
    if(m===0x01||(m>=0xD0&&m<=0xD8)){i+=2;continue;}
    if(m===0xD9||m===0xDA) break;
    const len=(b[i+2]<<8)|b[i+3],s=i+4;
    if(len<2||s+len-2>b.length) break;
    if(m===0xE0&&len>=16&&latin1(b.subarray(s,s+5))==='JFIF\0'){
      const u=b[s+7],x=(b[s+8]<<8)|b[s+9];
      if(x>1&&!r.dpi) r.dpi=u===1?x:u===2?x*2.54:0;
    }else if(m===0xE1&&latin1(b.subarray(s,s+6))==='Exif\0\0'){
      const t=parseTiff(b,s+6,len-8);
      if(t){r.orient=t.orient;if(t.dpi>1&&!r.dpi) r.dpi=t.dpi;r.date=t.date;}
    }else if(m>=0xC0&&m<=0xCF&&m!==0xC4&&m!==0xC8&&m!==0xCC){
      r.prec=b[s];r.h=(b[s+1]<<8)|b[s+2];r.w=(b[s+3]<<8)|b[s+4];r.comps=b[s+5];r.sof=m;
    }
    i=s+len-2;
  }
  return r.w&&r.h?r:null;
}
function parsePng(b){
  if(b.length<33||b[0]!==0x89||latin1(b.subarray(1,4))!=='PNG') return null;
  const dv=new DataView(b.buffer,b.byteOffset,b.byteLength);
  const r={w:0,h:0,alpha:false,dpi:0,orient:1,anim:false};
  let i=8;
  while(i+8<=b.length){
    const len=dv.getUint32(i),type=latin1(b.subarray(i+4,i+8)),s=i+8;
    if(s+len>b.length) break;
    if(type==='IHDR'){r.w=dv.getUint32(s);r.h=dv.getUint32(s+4);const ct=b[s+9];r.alpha=ct===4||ct===6;}
    else if(type==='tRNS') r.alpha=true;
    else if(type==='pHYs'&&len>=9&&b[s+8]===1) r.dpi=dv.getUint32(s)*0.0254;
    else if(type==='acTL') r.anim=true;
    else if(type==='eXIf'){const t=parseTiff(b,s,len);if(t) r.orient=t.orient;}
    else if(type==='IEND') break;
    i=s+len+4;
  }
  return r.w&&r.h?r:null;
}
function webpInfo(b){
  const f=latin1(b.subarray(12,16)),flags=b[20]||0;
  return {anim:f==='VP8X'&&!!(flags&2),lossless:f==='VP8L'||latin1(b.subarray(0,Math.min(b.length,512))).includes('VP8L')};
}
function svgSize(t){
  const m=t.match(/<svg\b[^>]*>/i);
  if(!m) return null;
  const tag=m[0];
  const num=a=>{const r=tag.match(new RegExp('\\s'+a+'\\s*=\\s*["\']\\s*([\\d.]+)\\s*(px)?\\s*["\']','i'));return r?parseFloat(r[1]):0;};
  let w=num('width'),hh=num('height');
  const vb=tag.match(/viewBox\s*=\s*["']\s*[-\d.e]+[\s,]+[-\d.e]+[\s,]+([\d.e]+)[\s,]+([\d.e]+)/i);
  if((!w||!hh)&&vb){
    const vw=+vb[1],vh=+vb[2];
    if(vw&&vh){if(w) hh=w*vh/vw;else if(hh) w=hh*vw/vh;else{w=vw;hh=vh;}}
  }
  return w>0&&hh>0?{w,h:hh}:null;
}
function svgPrep(t,tw,th,sz){
  return t.replace(/<svg\b[^>]*>/i,tag=>{
    let s=tag.replace(/\s(width|height)\s*=\s*(["'])[^"']*\2/gi,'');
    if(!/viewBox\s*=/i.test(s)) s=s.replace(/^<svg/i,`<svg viewBox="0 0 ${sz.w} ${sz.h}"`);
    return s.replace(/^<svg/i,`<svg width="${tw}" height="${th}"`);
  });
}
async function sha256(b){
  try{const d=await crypto.subtle.digest('SHA-256',b);return Array.from(new Uint8Array(d),x=>x.toString(16).padStart(2,'0')).join('');}
  catch(e){return null;}
}
function decodeImg(blob){
  return new Promise((res,rej)=>{
    const url=URL.createObjectURL(blob),img=new Image();
    img.onload=()=>res({img,url});
    img.onerror=()=>{URL.revokeObjectURL(url);rej(new Error('decode'));};
    img.src=url;
  });
}
function hasAlpha(x,w,hh){
  const band=Math.max(1,Math.floor(4e6/(w*4)));
  for(let y=0;y<hh;y+=band){
    const d=x.getImageData(0,y,w,Math.min(band,hh-y)).data;
    for(let i=3;i<d.length;i+=4) if(d[i]<255) return true;
  }
  return false;
}

const Img={
  maxPx:MOBILE?16e6:36e6,
  keepPx:MOBILE?36e6:64e6,
  cantRead(name,kind){
    if(kind==='heic') return `${name} is a HEIC photo, which this browser can't read. Convert it to JPEG first, or use Safari.`;
    if(kind==='avif') return `${name} is an AVIF image, which this browser can't read. Convert it to JPEG or PNG first.`;
    if(kind==='tiff') return `${name} is a TIFF image, which this browser can't read. Convert it to PNG or JPEG first.`;
    return `${name} couldn't be read. The file may be damaged.`;
  },
  async load(file){
    const name=file.name||'Image';
    const bytes=new Uint8Array(await file.arrayBuffer());
    if(!bytes.length) throw new Error(`${name} is empty.`);
    const kind=imgKind(bytes,latin1(bytes.subarray(0,1024)),file);
    const base={name,dpi:0,date:file.lastModified||0,notes:[]};
    if(kind==='jpeg'){
      const j=parseJpeg(bytes);
      if(j){
        base.dpi=j.dpi;
        if(j.date) base.date=j.date;
        const plain=j.prec===8&&j.sof<=0xC2&&(j.comps===1||j.comps===3);
        if(plain&&j.w*j.h<=this.keepPx) return this.wrap({...base,kind:'jpeg',bytes,rw:j.w,rh:j.h,orient:j.orient,alpha:false});
        if(j.comps===4) base.notes.push('Colors converted from CMYK');
      }
      return this.recode(bytes,'image/jpeg',base,'jpeg',kind);
    }
    if(kind==='png'){
      const p=parsePng(bytes);
      if(p){
        base.dpi=p.dpi;
        if(p.anim) base.notes.push(ANIM_NOTE);
        if(p.w*p.h<=this.maxPx&&p.orient===1) return this.wrap({...base,kind:'png',bytes,rw:p.w,rh:p.h,orient:1,alpha:p.alpha});
      }
      return this.recode(bytes,'image/png',base,'png',kind);
    }
    if(kind==='svg') return this.svg(bytes,base);
    if(!kind) throw new Error(`${name} isn't an image Folio can read.`);
    let out='auto';
    if(kind==='webp'){const w=webpInfo(bytes);if(w.anim) base.notes.push(ANIM_NOTE);if(w.lossless) out='png';}
    else if(kind==='gif'){out='png';if(latin1(bytes.subarray(0,Math.min(bytes.length,65536))).includes('NETSCAPE2.0')) base.notes.push(ANIM_NOTE);}
    else if(kind==='bmp'||kind==='tiff') out='png';
    const mime={webp:'image/webp',gif:'image/gif',bmp:'image/bmp',avif:'image/avif',heic:'image/heic',tiff:'image/tiff'}[kind]||file.type||'';
    return this.recode(bytes,mime,base,out,kind);
  },
  async recode(bytes,mime,base,out,kind){
    let d;
    try{d=await decodeImg(new Blob([bytes],{type:mime}));}
    catch(e){throw new Error(this.cantRead(base.name,kind));}
    try{
      const W=d.img.naturalWidth,H=d.img.naturalHeight;
      if(!W||!H) throw new Error(this.cantRead(base.name,kind));
      const k=Math.min(1,Math.sqrt(this.maxPx/(W*H))),tw=Math.max(1,Math.round(W*k)),th=Math.max(1,Math.round(H*k));
      if(k<1) base.notes.unshift(`Scaled down from ${fmtPx(W,H)} to ${fmtPx(tw,th)} px`);
      return await this.encode(d.img,tw,th,base,out);
    }finally{URL.revokeObjectURL(d.url);}
  },
  async svg(bytes,base){
    const text=new TextDecoder().decode(bytes),sz=svgSize(text)||{w:1000,h:1000},long=Math.max(sz.w,sz.h);
    let tw=Math.max(1,Math.round(sz.w/long*3000)),th=Math.max(1,Math.round(sz.h/long*3000));
    const k=Math.min(1,Math.sqrt(this.maxPx/(tw*th)));
    tw=Math.max(1,Math.round(tw*k));th=Math.max(1,Math.round(th*k));
    let d;
    try{d=await decodeImg(new Blob([svgPrep(text,tw,th,sz)],{type:'image/svg+xml'}));}
    catch(e){throw new Error(`${base.name} couldn't be read. Check that it's a valid SVG file.`);}
    try{
      base.dpi=96*tw/sz.w;
      base.notes.push(`Converted from SVG to a ${fmtPx(tw,th)} px image`);
      return await this.encode(d.img,tw,th,base,'png');
    }catch(e){throw new Error(`${base.name} couldn't be converted. It may use SVG features that can't be drawn as an image.`);}
    finally{URL.revokeObjectURL(d.url);}
  },
  async encode(src,tw,th,base,out){
    const c=document.createElement('canvas');
    c.width=tw;c.height=th;
    const x=c.getContext('2d');
    if(!x) throw new Error(`${base.name} is too large to process in this browser.`);
    x.imageSmoothingEnabled=true;x.imageSmoothingQuality='high';
    x.drawImage(src,0,0,tw,th);
    const alpha=out==='jpeg'?false:hasAlpha(x,tw,th);
    if(out==='auto') out=alpha?'png':'jpeg';
    const blob=await new Promise(r=>{try{c.toBlob(r,out==='png'?'image/png':'image/jpeg',0.92);}catch(e){r(null);}});
    c.width=c.height=0;
    if(!blob) throw new Error(`${base.name} is too large to process in this browser.`);
    return this.wrap({...base,kind:out,bytes:new Uint8Array(await blob.arrayBuffer()),rw:tw,rh:th,orient:1,alpha});
  },
  async wrap(a){
    const sw=a.orient>=5;
    a.w=sw?a.rh:a.rw;a.h=sw?a.rw:a.rh;
    a.note=a.notes?.length?a.notes.join('. ')+'.':null;
    delete a.notes;
    a.hash=await sha256(a.bytes);
    a.blob=new Blob([a.bytes],{type:a.kind==='png'?'image/png':'image/jpeg'});
    a.size=a.blob.size;
    delete a.bytes;
    a.url=URL.createObjectURL(a.blob);
    return a;
  },
  adopt(a){
    if(a.id&&App.assets.has(a.id)) return a.id;
    if(a.hash) for(const x of App.assets.values()) if(x.hash===a.hash){
      if(x.url!==a.url) URL.revokeObjectURL(a.url);
      a.id=x.id;a.url=x.url;
      return x.id;
    }
    a.id=uid('a');App.assets.set(a.id,a);
    return a.id;
  },
  discard(a){if(a&&!(a.id&&App.assets.has(a.id))) URL.revokeObjectURL(a.url);}
};

/* ===== Image objects on pages =====
   Box (x,y,w,h,rot) in page units; crop is a normalized rect of the upright image;
   flips mirror the visible content inside the box. */
ObjTypes.image={
  layer:'objs',
  make(){
    const el=h('div','ob ob-img'),fl=h('div','fl');
    fl.append(h('img',{alt:'',draggable:'false',decoding:'async',loading:'lazy'}));
    el.append(fl);
    return el;
  },
  paint(o,el){
    place(el,o);
    const a=App.assets.get(o.asset),fl=el.firstChild,img=fl.firstChild,c=o.crop,s=img.style;
    if(a&&img.getAttribute('src')!==a.url) img.src=a.url;
    if(c){s.width=(100/c.w)+'%';s.height=(100/c.h)+'%';s.left=(-100*c.x/c.w)+'%';s.top=(-100*c.y/c.h)+'%';}
    else{s.width=s.height='100%';s.left=s.top='0';}
    fl.style.transform=o.flipH||o.flipV?`scale(${o.flipH?-1:1},${o.flipV?-1:1})`:'';
    el.style.opacity=o.opacity!=null&&o.opacity<1?String(o.opacity):'';
  }
};

/* ===== Sortable grid: mouse drags after a small move, touch after press-and-hold =====
   Also used by the sidebar thumbnails (axis 'y') and the Organize grid; dragSet supports multi-select. */
function sortable(host,o){
  let s=null;
  const els=()=>$$(o.item,host);
  host.addEventListener('touchmove',e=>{if(s&&s.on&&e.cancelable) e.preventDefault();},{passive:false});
  host.addEventListener('contextmenu',e=>{if(s) e.preventDefault();});
  host.addEventListener('pointerdown',e=>{
    if(s||e.button!==0) return;
    const el=e.target.closest(o.item);
    if(!el||!host.contains(el)) return;
    const ctl=e.target.closest('button,input,select,textarea,a');
    if(ctl&&ctl!==el) return;
    const touch=e.pointerType==='touch';
    const st=s={el,id:e.pointerId,x0:e.clientX,y0:e.clientY,x:e.clientX,y:e.clientY,on:false,to:-1,from:[],ghost:null,raf:0,timer:0};
    const onScroll=ev=>{if(ev.target!==o.scroller) st.dirty=true;};
    document.addEventListener('scroll',onScroll,true);
    const onSize=()=>{st.dirty=true;};/* a resize moves the cards: the cache is read again */
    window.addEventListener('resize',onSize);
    const stopNow=()=>end(false);Drag.extra.add(stopNow);/* a document switch ends the drag without a drop (Drag.abortAll) */
    const track=()=>{
      st.ghost.style.transform=`translate(${st.x-st.gx}px,${st.y-st.gy}px) rotate(1.5deg)`;
      /* the cards' centers are read once when the drag starts and again after a scroll that isn't the grid's own (its scrolling
         only shifts them); reading every card's rect on each pointer move stalled a long document */
      const sc=o.scroller;
      let K=st.K;
      if(!K||st.dirty){
        const list=els(),cx=new Float64Array(list.length),cy=new Float64Array(list.length);
        list.forEach((c,i)=>{const r=c.getBoundingClientRect();cx[i]=r.left+r.width/2;cy[i]=r.top+r.height/2;});
        K=st.K={list,cx,cy,sl:sc?sc.scrollLeft:0,st:sc?sc.scrollTop:0};st.dirty=false;
      }
      const list=K.list,ox=sc?sc.scrollLeft-K.sl:0,oy=sc?sc.scrollTop-K.st:0;
      let best=-1,bd=Infinity,after=false;
      const vert=o.axis==='y';
      for(let i=0;i<list.length;i++){
        const cx=K.cx[i]-ox,cy=K.cy[i]-oy,d=vert?Math.abs(st.y-cy):Math.abs(st.y-cy)*3+Math.abs(st.x-cx);
        if(d<bd){bd=d;best=i;after=vert?st.y>cy:st.x>cx;}
      }
      let to=best<0?-1:best+(after?1:0);
      const f=st.from,ins=to-f.filter(i=>i<to).length;
      if(to>=0&&f.every((v,k)=>v===ins+k)) to=-1;
      st.to=to;
      const m=o.marker;
      if(!m) return;
      if(to<0){m.style.display='none';return;}
      const hr=host.getBoundingClientRect(),cs=getComputedStyle(host),rr=list[best].getBoundingClientRect();/* beside the card under the pointer */
      if(vert){
        const gap=parseFloat(cs.rowGap)||0,y=after?rr.bottom+gap/2:rr.top-gap/2;
        Object.assign(m.style,{display:'block',left:(rr.left-hr.left)+'px',top:(y-hr.top-1.5)+'px',width:rr.width+'px',height:'3px'});
      }else{
        const gap=parseFloat(cs.columnGap)||0,x=after?rr.right+gap/2:rr.left-gap/2;
        Object.assign(m.style,{display:'block',left:(x-hr.left-1.5)+'px',top:(rr.top-hr.top)+'px',height:rr.height+'px'});
      }
    };
    const tick=()=>{
      if(s!==st) return;
      const sc=o.scroller;
      if(sc){
        const r=sc.getBoundingClientRect(),edge=56;
        let dy=0;
        if(st.y<r.top+edge) dy=-(r.top+edge-st.y)/3;
        else if(st.y>r.bottom-edge) dy=(st.y-(r.bottom-edge))/3;
        if(dy){sc.scrollTop+=clamp(dy,-22,22);track();}
      }
      st.raf=requestAnimationFrame(tick);
    };
    const begin=()=>{
      if(s!==st||st.on) return;
      st.on=true;st.K=null;
      const list=els(),r=el.getBoundingClientRect();
      st.from=o.dragSet?o.dragSet(el,list):[list.indexOf(el)];
      st.gx=st.x0-r.left;st.gy=st.y0-r.top;
      const g=el.cloneNode(true),c0=$$('canvas',el),c1=$$('canvas',g);
      c0.forEach((c,i)=>{const d=c1[i];if(d&&c.width&&c.height){d.width=c.width;d.height=c.height;d.getContext('2d').drawImage(c,0,0);}});/* clones come out blank */
      o.ghost?.(g,el);
      g.classList.add('ghost');g.removeAttribute('tabindex');g.setAttribute('aria-hidden','true');
      Object.assign(g.style,{position:'fixed',left:'0',top:'0',width:r.width+'px',height:r.height+'px',margin:'0',zIndex:'2000',pointerEvents:'none'});
      if(st.from.length>1) g.append(h('span','ghost-n',String(st.from.length)));
      document.body.append(g);st.ghost=g;
      st.from.forEach(i=>list[i]?.classList.add('dragging'));
      host.classList.add('sorting');
      if(touch) navigator.vibrate?.(8);
      track();tick();
    };
    const move=ev=>{
      if(ev.pointerId!==st.id) return;
      st.x=ev.clientX;st.y=ev.clientY;
      if(!st.on){
        const d=Math.hypot(st.x-st.x0,st.y-st.y0);
        if(touch){if(d>10) end(false);return;}
        if(d<6) return;
        begin();
      }
      ev.preventDefault();track();
    };
    const up=ev=>{if(ev.pointerId===st.id) end(st.on&&ev.type==='pointerup');};
    const esc=ev=>{if(ev.key==='Escape'&&st.on){ev.preventDefault();ev.stopPropagation();end(false);}};
    const end=commit=>{
      clearTimeout(st.timer);cancelAnimationFrame(st.raf);
      window.removeEventListener('pointermove',move);window.removeEventListener('pointerup',up);
      window.removeEventListener('pointercancel',up);window.removeEventListener('keydown',esc,true);document.removeEventListener('scroll',onScroll,true);window.removeEventListener('resize',onSize);
      if(st.on){
        st.ghost?.remove();
        if(o.marker) o.marker.style.display='none';
        host.classList.remove('sorting');
        $$('.dragging',host).forEach(x=>x.classList.remove('dragging'));
        suppressClick();
      }
      s=null;Drag.extra.delete(stopNow);
      if(commit&&st.to>=0) o.onDrop(st.from,st.to);
    };
    if(touch) st.timer=setTimeout(begin,300);
    window.addEventListener('pointermove',move,{passive:false});
    window.addEventListener('pointerup',up);window.addEventListener('pointercancel',up);
    window.addEventListener('keydown',esc,true);
  });
}

/* ===== Images to PDF (also: insert images as pages) ===== */
const ImgDlg={cur:null};
async function imagesDialog(files,at){
  if(ImgDlg.cur){ImgDlg.cur.add(files);return;}
  const insert=at!=null,MARG={none:0,small:18,large:36},FW=136,FH=176;
  const st=Object.assign({size:defaultPaper(),orient:'auto',margin:'small'},Prefs.get('img2pdf',{}));
  if(!(st.size in PAPER)&&st.size!=='match') st.size=defaultPaper();
  if(!(st.margin in MARG)) st.margin='small';
  if(!['auto','portrait','landscape'].includes(st.orient)) st.orient='auto';
  const items=[];
  let closed=false,queue=Promise.resolve();

  const layout=it=>{
    const a=it.asset,r=it.rot,sw=r%180!==0,dw=sw?a.h:a.w,dh=sw?a.w:a.h,m=MARG[st.margin],lg=Math.max(dw,dh);
    let pw,ph;
    if(st.size==='match'){
      const dpi=a.dpi>=100&&a.dpi<=1200?a.dpi:0;
      let s=dpi?72/dpi:792/lg;
      s=clamp(s,144/lg,(14400-2*m)/lg);
      pw=dw*s+2*m;ph=dh*s+2*m;
    }else{
      [pw,ph]=PAPER[st.size];
      if(st.orient==='landscape'||(st.orient==='auto'&&dw>dh)) [pw,ph]=[ph,pw];
    }
    const s=Math.min((pw-2*m)/dw,(ph-2*m)/dh),W=dw*s,H=dh*s,w=sw?H:W,hh=sw?W:H;
    return {pw,ph,x:(pw-w)/2,y:(ph-hh)/2,w,h:hh,rot:r};
  };

  const grid=h('div',{class:'ig',role:'list','aria-label':'Pages'});
  const mark=h('div','ig-mark'),empty=h('p','ig-empty','Add images to turn each one into a page.');
  grid.append(empty,mark);
  const picker=h('input',{type:'file',accept:'image/*,.heic,.heif,.avif,.svg',multiple:true,hidden:true});
  picker.addEventListener('change',()=>{const f=[...picker.files];picker.value='';add(f);});
  const sizeSel=h('select',{class:'field sel','aria-label':'Page size'},
    ...[['letter','Letter (8.5 × 11 in)'],['a4','A4 (210 × 297 mm)'],['legal','Legal (8.5 × 14 in)'],['match','Match each image']].map(([v,l])=>h('option',{value:v,selected:st.size===v},l)));
  const changed=()=>{Prefs.set('img2pdf',st);orientSeg.setAttribute('aria-disabled',String(st.size==='match'));items.forEach(paint);};
  sizeSel.addEventListener('change',()=>{st.size=sizeSel.value;changed();});
  const orientSeg=seg([['auto','Auto'],['portrait','Portrait'],['landscape','Landscape']],st.orient,v=>{st.orient=v;changed();});
  const marginSeg=seg([['none','None'],['small','Small'],['large','Large']],st.margin,v=>{st.margin=v;changed();});
  orientSeg.setAttribute('aria-label','Orientation');marginSeg.setAttribute('aria-label','Margins');
  orientSeg.setAttribute('aria-disabled',String(st.size==='match'));
  const sortBtn=h('button',{type:'button',class:'btn ghost ig-sort',html:icon('sort','i s')+'<span>Sort</span>'});
  sortBtn.addEventListener('click',()=>Menu.open(sortBtn,[
    {label:'By file name',run:()=>{items.sort((a,b)=>a.file.name.localeCompare(b.file.name,undefined,{numeric:true,sensitivity:'base'}));reorder();}},
    {label:'By date taken',run:()=>{items.sort((a,b)=>(a.asset?.date||a.file.lastModified||0)-(b.asset?.date||b.file.lastModified||0));reorder();}},
    {label:'Reverse order',run:()=>{items.reverse();reorder();}}
  ]));
  const opt=(label,ctl)=>h('div','ig-opt',h('span',null,label),ctl);
  const hint=h('p','ig-hint',matchMedia('(hover:none)').matches?'Press and hold a page, then drag it to reorder.':'Drag pages to reorder. Select a page and press R to rotate it.');
  const body=h('div',null,h('div','ig-bar',opt('Page size',sizeSel),opt('Orientation',orientSeg),opt('Margins',marginSeg),sortBtn),hint,grid,picker);
  const addBtn=h('button',{type:'button',class:'btn ghost',html:icon('plus','i s')+'<span>Add images</span>',onclick:()=>picker.click()});
  const sum=h('span',{class:'ig-sum','aria-live':'polite'});

  const makeCard=it=>{
    const img=h('img',{alt:'',draggable:'false'}),fig=h('div','ig-img',img),page=h('div','ig-page',fig);
    const btn=(ic,label,fn)=>h('button',{type:'button',class:'ig-b','aria-label':label,title:label,html:icon(ic,'i s'),onclick:fn});
    const tools=h('div','ig-tools',btn('rotL','Rotate left',()=>rotate(it,-90)),btn('rotR','Rotate right',()=>rotate(it,90)),btn('x','Remove',()=>removeItem(it)));
    const n=h('span','ig-n'),note=h('div','ig-note');
    it.el=h('div',{class:'ig-card loading',role:'listitem',tabindex:'0'},h('div','ig-frame',page,tools),
      h('div','ig-cap',n,h('span',{class:'ig-name',title:it.file.name},it.file.name)),note);
    it.el._it=it;it.ui={img,fig,page,n,note};
    return it.el;
  };
  const num=(it,i)=>{it.ui.n.textContent=i+1;it.el.setAttribute('aria-label',`Page ${i+1}: ${it.file.name}`);};
  const paint=it=>{
    num(it,items.indexOf(it));
    const U=it.ui;
    if(!it.asset){
      const [pw,ph]=PAPER[st.size==='match'?'letter':st.size],k=Math.min(FW/pw,FH/ph);
      U.page.style.width=pw*k+'px';U.page.style.height=ph*k+'px';U.fig.hidden=true;U.note.hidden=true;
      return;
    }
    it.el.classList.remove('loading');U.fig.hidden=false;
    const L=layout(it),k=Math.min(FW/L.pw,FH/L.ph);
    U.page.style.width=L.pw*k+'px';U.page.style.height=L.ph*k+'px';
    Object.assign(U.fig.style,{left:L.x*k+'px',top:L.y*k+'px',width:L.w*k+'px',height:L.h*k+'px',transform:L.rot?`rotate(${L.rot}deg)`:''});
    if(U.img.getAttribute('src')!==it.asset.url) U.img.src=it.asset.url;
    U.note.textContent=it.asset.note||'';U.note.hidden=!it.asset.note;
  };
  const rotate=(it,d)=>{it.rot=(it.rot+d+360)%360;if(it.asset) paint(it);};
  const reorder=focusIt=>{for(const it of items) grid.insertBefore(it.el,mark);items.forEach(num);focusIt?.el.focus();};
  const moveMany=(from,to)=>{
    const set=new Set(from),moving=from.map(i=>items[i]),rest=items.filter((x,i)=>!set.has(i));
    rest.splice(to-from.filter(i=>i<to).length,0,...moving);
    items.splice(0,items.length,...rest);reorder(moving[0]);
  };
  const removeItem=it=>{
    const i=items.indexOf(it);
    if(i<0) return;
    const had=it.el.contains(document.activeElement);
    it.gone=true;items.splice(i,1);it.el.remove();
    if(it.asset) Img.discard(it.asset);
    items.forEach(num);update();
    if(had) (items[Math.min(i,items.length-1)]?.el||addBtn).focus();
  };
  const okA={label:insert?'Insert pages':'Create PDF',kind:'primary',value:'ok',
    guard:async()=>insert||!App.pages.length||confirmDiscard('Creating a PDF from these images')};
  const update=()=>{
    const n=items.length,wait=items.filter(it=>!it.asset).length;
    sum.textContent=wait?`Reading ${plural(wait,'image')}…`:n?plural(n,'page'):'';
    if(okA._btn){okA._btn.disabled=!n||wait>0;okA._btn.textContent=insert&&n?`Insert ${plural(n,'page')}`:okA.label;}
    empty.hidden=n>0;sortBtn.disabled=n<2;
  };
  const process=it=>{
    queue=queue.then(async()=>{
      if(closed||it.gone) return;
      try{
        const a=await Img.load(it.file);
        if(closed||it.gone){Img.discard(a);return;}
        it.asset=a;paint(it);
      }catch(e){
        if(!closed) toast(e?.message&&e.message!=='decode'?e.message:`${it.file.name} couldn't be read.`,{kind:'err'});
        removeItem(it);
      }
      update();
    });
  };
  async function add(list){
    list=[...list];
    if(!list.length||closed) return;
    const kinds=await Promise.all(list.map(f=>sniff(f).catch(()=>null)));
    const bad=list.filter((f,i)=>kinds[i]!=='image');
    if(bad.length) toast(bad.length===1?`${bad[0].name} isn't an image, so it was skipped.`:`${bad.length} files aren't images, so they were skipped.`);
    let first=null;
    for(const f of list.filter((f,i)=>kinds[i]==='image')){
      if(closed) return;
      const it={file:f,rot:0,asset:null};
      items.push(it);grid.insertBefore(makeCard(it),mark);paint(it);process(it);
      first||=it;
    }
    update();
    first?.el.scrollIntoView({block:'nearest'});
  }
  grid.addEventListener('keydown',e=>{
    const card=e.target.closest('.ig-card');
    if(!card||e.target!==card) return;
    const it=card._it,i=items.indexOf(it),k=e.key,mod=e.ctrlKey||e.metaKey;
    if(i<0) return;
    const cols=(()=>{const t=items[0].el.offsetTop;let n=0;for(const x of items){if(x.el.offsetTop!==t) break;n++;}return Math.max(1,n);})();
    const j={ArrowRight:i+1,ArrowLeft:i-1,ArrowDown:i+cols,ArrowUp:i-cols,Home:0,End:items.length-1}[k];
    if(j!=null){
      e.preventDefault();
      const t=clamp(j,0,items.length-1);
      if(mod&&t!==i){items.splice(t,0,items.splice(i,1)[0]);reorder(it);}
      else items[t].el.focus();
    }else if(k==='Delete'||k==='Backspace'){e.preventDefault();removeItem(it);}
    else if(k==='r'||k==='R'){e.preventDefault();rotate(it,e.shiftKey?-90:90);}
  });

  ImgDlg.cur={add};
  const done=Dialog.open({title:insert?'Insert images as pages':'Images to PDF',body,cls:'xl',sticky:true,
    actions:[{label:'Cancel',value:null},okA],
    init:box=>{
      box.querySelector('footer').prepend(addBtn,sum);
      sortable(grid,{item:'.ig-card',marker:mark,scroller:box.querySelector('.body'),onDrop:moveMany});
      update();
    }});
  add(files);
  const res=await done;
  closed=true;ImgDlg.cur=null;
  if(res!=='ok'){for(const it of items) if(it.asset) Img.discard(it.asset);return;}
  const build=()=>items.map(it=>{
    const L=layout(it),p=blankPage(L.pw,L.ph);
    p.objs.push({id:uid('o'),type:'image',asset:Img.adopt(it.asset),x:L.x,y:L.y,w:L.w,h:L.h,rot:L.rot});
    return p;
  });
  if(insert){
    Hooks.beforeChange?.('Insert images');
    const pages=build();
    at=clamp(at,0,App.pages.length);
    App.pages.splice(at,0,...pages);
    markDirty();Viewer.build();goToPage(at);
    toast(`Added ${plural(pages.length,'page')}`);
  }else{
    resetDoc();
    App.pages=build();
    App.docName=baseName(items[0].file.name)+'.pdf';
    afterOpen();markDirty();
  }
}
Hooks.images=(files,at)=>imagesDialog(files,at);
const Drops=[];
Hooks.drop=(files,e)=>{
  if(ImgDlg.cur){ImgDlg.cur.add(files);return true;}
  if(Dialog.stack.length) return true;
  return Drops.some(f=>f(files,e));
};
Actions.add({id:'images',label:'Images to PDF',icon:'image',run:()=>pickFiles('image/*,.heic,.heif,.avif,.svg','images')});
