
/* ===== Stage 4 part 2: saving PDFs with pdf-lib; Extract and Split ===== */
Object.assign(ICONS,{
  extract:'<path d="M12.5 20.5H6V2.75h8.5l4.5 4.5V12"/><path d="M14.5 2.75v4.5H19M14.5 17.25h6.75M18.5 14.25l3 3-3 3"/>',
  split:'<path d="M5.5 9.5v-6h9l4 4v2M5.5 14.5v6h13v-6"/><path d="M3 12h2.2M7.4 12h2.2M11.8 12h2.2M16.2 12h2.2M20.6 12h.4"/>'
});

/* ===== Writer math (pure, unit-tested) ===== */
const nf=v=>{const r=Math.round(v*1e4)/1e4;return !isFinite(r)||Object.is(r,-0)?'0':String(r);};
function rgbOf(c){
  let s=String(c||'').trim(),m=s.match(/^#([0-9a-f])([0-9a-f])([0-9a-f])$/i);
  if(m) s='#'+m[1]+m[1]+m[2]+m[2]+m[3]+m[3];
  m=s.match(/^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/i);
  if(m) return [m[1],m[2],m[3]].map(x=>parseInt(x,16)/255);
  m=s.match(/^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)\s*(?:[,/]\s*([\d.]+)(%?))?/i);
  if(m&&!(m[4]!=null&&parseFloat(m[4])===0)) return [m[1],m[2],m[3]].map(x=>clamp(+x/255,0,1));
  return null;
}
const pdfFill=c=>{const v=rgbOf(c)||[0,0,0];return v.map(nf).join(' ')+' rg\n';};
const pdfStroke=c=>{const v=rgbOf(c)||[0,0,0];return v.map(nf).join(' ')+' RG\n';};
/* A box (x, y, w, h, rot in page units) as a frame: (0,0) at its top-left, y down, mapped into PDF space.
   [a b c d e f] maps (x, y) to (a x + c y + e, b x + d y + f). */
function boxCM(o,view){
  const t=(o.rot||0)*Math.PI/180,c=Math.cos(t),s=Math.sin(t),cx=o.x+o.w/2,cy=o.y+o.h/2;
  return [c,-s,-s,-c,view[0]+cx-o.w/2*c+o.h/2*s,view[3]-cy+o.w/2*s+o.h/2*c];
}
/* A stored JPEG's EXIF orientation: its unit square (y up, as PDF draws images) onto the upright image (0..1, y down) */
const ORIENT={1:[1,0,0,-1,0,1],2:[-1,0,0,-1,1,1],3:[-1,0,0,1,1,0],4:[1,0,0,1,0,0],5:[0,1,-1,0,1,0],6:[0,1,1,0,0,0],7:[0,-1,1,0,0,1],8:[0,-1,-1,0,1,1]};
const cmOp=M=>M.map(nf).join(' ')+' cm\n';
function ellipseOps(cx,cy,rx,ry){
  const k=0.5522847498,a=rx*k,b=ry*k,P=(x,y)=>nf(x)+' '+nf(y);
  return `${P(cx+rx,cy)} m ${P(cx+rx,cy+b)} ${P(cx+a,cy+ry)} ${P(cx,cy+ry)} c ${P(cx-a,cy+ry)} ${P(cx-rx,cy+b)} ${P(cx-rx,cy)} c `+
    `${P(cx-rx,cy-b)} ${P(cx-a,cy-ry)} ${P(cx,cy-ry)} c ${P(cx+a,cy-ry)} ${P(cx+rx,cy-b)} ${P(cx+rx,cy)} c h\n`;
}
/* SVG path data (M L H V C S Q T A Z, absolute or relative) as PDF path operators: each point goes through the optional
   matrix M [a,b,c,d,e,f] first, then is scaled by k and moved by (ox, oy). S reflects the last cubic control only after
   C or S, and T the last quadratic control only after Q or T; otherwise the control is the current point. */
function svgPathOps(d,k=1,ox=0,oy=0,M=null){
  const t=String(d||'').match(/[-+]?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?|[a-zA-Z]/g)||[],isCmd=s=>/^[a-zA-Z]$/.test(s);
  const P=(x,y)=>M?nf(ox+(M[0]*x+M[2]*y+M[4])*k)+' '+nf(oy+(M[1]*x+M[3]*y+M[5])*k):nf(ox+x*k)+' '+nf(oy+y*k),num=()=>parseFloat(t[i++]);
  let i=0,cmd='',x=0,y=0,sx=0,sy=0,cx=0,cy=0,pk='',out='';
  while(i<t.length){
    if(isCmd(t[i])) cmd=t[i++];
    else if(!cmd){i++;continue;}
    const C=cmd.toUpperCase(),r=cmd!==C,bx=r?x:0,by=r?y:0;
    if(C==='Z'){out+='h\n';x=sx;y=sy;pk='';cmd='';continue;}
    if(i>=t.length||isCmd(t[i])){cmd='';continue;}
    let nk='';
    if(C==='M'){x=bx+num();y=by+num();sx=x;sy=y;out+=P(x,y)+' m\n';cmd=r?'l':'L';}
    else if(C==='L'){x=bx+num();y=by+num();out+=P(x,y)+' l\n';}
    else if(C==='H'){x=bx+num();out+=P(x,y)+' l\n';}
    else if(C==='V'){y=by+num();out+=P(x,y)+' l\n';}
    else if(C==='C'||C==='S'){
      let x1=pk==='C'?2*x-cx:x,y1=pk==='C'?2*y-cy:y;
      if(C==='C'){x1=bx+num();y1=by+num();}
      const x2=bx+num(),y2=by+num(),ex=bx+num(),ey=by+num();
      out+=`${P(x1,y1)} ${P(x2,y2)} ${P(ex,ey)} c\n`;x=ex;y=ey;cx=x2;cy=y2;nk='C';
    }else if(C==='Q'||C==='T'){
      let qx=pk==='Q'?2*x-cx:x,qy=pk==='Q'?2*y-cy:y;
      if(C==='Q'){qx=bx+num();qy=by+num();}
      const ex=bx+num(),ey=by+num();
      out+=`${P(x+2/3*(qx-x),y+2/3*(qy-y))} ${P(ex+2/3*(qx-ex),ey+2/3*(qy-ey))} ${P(ex,ey)} c\n`;x=ex;y=ey;cx=qx;cy=qy;nk='Q';
    }else if(C==='A'){
      const rx=num(),ry=num(),ph=num()*Math.PI/180,fa=num()?1:0,fs=num()?1:0,ex=bx+num(),ey=by+num();
      for(const c of arcToCubics(x,y,rx,ry,ph,fa,fs,ex,ey)) out+=`${P(c[0],c[1])} ${P(c[2],c[3])} ${P(c[4],c[5])} c\n`;
      x=ex;y=ey;
    }else{i++;continue;}
    pk=nk;
  }
  return out;
}
const CRC32=(()=>{const t=new Uint32Array(256);for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++) c=c&1?0xEDB88320^(c>>>1):c>>>1;t[n]=c>>>0;}return t;})();
function crc32(b){let c=0xFFFFFFFF;for(let i=0;i<b.length;i++) c=CRC32[(c^b[i])&255]^(c>>>8);return (c^0xFFFFFFFF)>>>0;}
/* A zip's pieces without compression (PDFs and images are compressed already), for [{name, data}]: data a Uint8Array, or
   anything a Blob takes (a Blob) with its crc and size given (stage 7 part 5a's backups); gives {parts, size} */
function zipParts(files,when=new Date()){
  const enc=new TextEncoder(),loc=[],cen=[],dt=(((when.getFullYear()-1980)&127)<<25)|((when.getMonth()+1)<<21)|(when.getDate()<<16)|(when.getHours()<<11)|(when.getMinutes()<<5)|(when.getSeconds()>>1);
  let off=0;
  for(const f of files){
    const nm=enc.encode(f.name),n=f.size??f.data.length,crc=f.crc??crc32(f.data),L=new DataView(new ArrayBuffer(30)),C=new DataView(new ArrayBuffer(46));
    L.setUint32(0,0x04034b50,true);L.setUint16(4,20,true);L.setUint16(6,0x0800,true);L.setUint32(10,dt,true);L.setUint32(14,crc,true);L.setUint32(18,n,true);L.setUint32(22,n,true);L.setUint16(26,nm.length,true);
    C.setUint32(0,0x02014b50,true);C.setUint16(4,20,true);C.setUint16(6,20,true);C.setUint16(8,0x0800,true);C.setUint32(12,dt,true);C.setUint32(16,crc,true);C.setUint32(20,n,true);C.setUint32(24,n,true);C.setUint16(28,nm.length,true);C.setUint32(42,off,true);
    loc.push(new Uint8Array(L.buffer),nm,f.data);cen.push(new Uint8Array(C.buffer),nm);
    off+=30+nm.length+n;
  }
  const size=cen.reduce((s,a)=>s+a.length,0),E=new DataView(new ArrayBuffer(22));
  if(files.length>0xFFFF||off+size>0xFFFFFFFF) throw new Error('That’s too much for one zip file (over 4 GB or 65,535 files).');
  E.setUint32(0,0x06054b50,true);E.setUint16(8,files.length,true);E.setUint16(10,files.length,true);E.setUint32(12,size,true);E.setUint32(16,off,true);
  return {parts:[...loc,...cen,new Uint8Array(E.buffer)],size:off+size+22};
}
/* A zip of [{name, data}] in one buffer */
function zipStore(files,when=new Date()){
  const {parts,size}=zipParts(files,when),out=new Uint8Array(size);
  let p=0;for(const a of parts){out.set(a,p);p+=a.length;}
  return out;
}
/* 0-based page indices as a label: [0,1,2,4] gives '1-3, 5' */
function rangeLabel(idx){
  const s=[...idx].sort((a,b)=>a-b),out=[];
  for(let i=0;i<s.length;i++){let j=i;while(j+1<s.length&&s[j+1]===s[j]+1) j++;out.push(j>i?`${s[i]+1}-${s[j]+1}`:String(s[i]+1));i=j;}
  return out.join(', ');
}
/* Pages 0..n-1 cut before each index in `cuts`, as [first, last] ranges */
function splitRanges(n,cuts){
  const out=[];let a=0;
  for(const c of [...new Set(cuts)].filter(c=>c>0&&c<n).sort((x,y)=>x-y)){out.push([a,c-1]);a=c;}
  out.push([a,n-1]);
  return out;
}
/* An SVG elliptical arc as cubic Béziers: [[c1x, c1y, c2x, c2y, x, y], ...] (SVG implementation notes, F.6.5) */
function arcToCubics(x1,y1,rx,ry,phi,fa,fs,x2,y2){
  if(!rx||!ry||(x1===x2&&y1===y2)) return [[x1,y1,x2,y2,x2,y2]];
  rx=Math.abs(rx);ry=Math.abs(ry);
  const s=Math.sin(phi),c=Math.cos(phi),dx=(x1-x2)/2,dy=(y1-y2)/2,xp=c*dx+s*dy,yp=-s*dx+c*dy,lam=xp*xp/(rx*rx)+yp*yp/(ry*ry);
  if(lam>1){rx*=Math.sqrt(lam);ry*=Math.sqrt(lam);}
  const den=rx*rx*yp*yp+ry*ry*xp*xp,co=(fa===fs?-1:1)*Math.sqrt(Math.max(0,(rx*rx*ry*ry-den)/den));
  const cxp=co*rx*yp/ry,cyp=-co*ry*xp/rx,cx=c*cxp-s*cyp+(x1+x2)/2,cy=s*cxp+c*cyp+(y1+y2)/2;
  const ang=(ux,uy,vx,vy)=>Math.atan2(ux*vy-uy*vx,ux*vx+uy*vy),t1=ang(1,0,(xp-cxp)/rx,(yp-cyp)/ry);
  let dt=ang((xp-cxp)/rx,(yp-cyp)/ry,(-xp-cxp)/rx,(-yp-cyp)/ry);
  if(!fs&&dt>0) dt-=2*Math.PI;else if(fs&&dt<0) dt+=2*Math.PI;
  const n=Math.max(1,Math.ceil(Math.abs(dt)/(Math.PI/2)-1e-9)),d=dt/n,k=4/3*Math.tan(d/4),P=(ex,ey)=>[cx+rx*ex*c-ry*ey*s,cy+rx*ex*s+ry*ey*c],out=[];
  for(let i=0;i<n;i++){
    const a=t1+i*d,b=a+d,p1=P(Math.cos(a)-k*Math.sin(a),Math.sin(a)+k*Math.cos(a)),p2=P(Math.cos(b)+k*Math.sin(b),Math.sin(b)-k*Math.cos(b)),e=P(Math.cos(b),Math.sin(b));
    out.push([...p1,...p2,...e]);
  }
  return out;
}
function roundRectOps(x,y,w,h,r){
  r=Math.max(0,Math.min(r,w/2,h/2));
  const k=r*0.4477152502,P=(a,b)=>nf(a)+' '+nf(b);
  return `${P(x+r,y)} m ${P(x+w-r,y)} l ${P(x+w-k,y)} ${P(x+w,y+k)} ${P(x+w,y+r)} c ${P(x+w,y+h-r)} l ${P(x+w,y+h-k)} ${P(x+w-k,y+h)} ${P(x+w-r,y+h)} c `+
    `${P(x+r,y+h)} l ${P(x+k,y+h)} ${P(x,y+h-k)} ${P(x,y+h-r)} c ${P(x,y+r)} l ${P(x,y+k)} ${P(x+k,y)} ${P(x+r,y)} c h\n`;
}
/* Line endings, the same shapes as headSvg: at (x, y), pointing along +x (dir 1) or -x (dir -1) */
function headOps(kind,x,y,dir,sw){
  if(!kind||kind==='none') return '';
  const L=sw*3+4,W=L*0.45,r=sw*1.2+1.5,bx=x-dir*L,P=(a,b)=>nf(a)+' '+nf(b);
  if(kind==='open') return `${P(bx,y-W)} m ${P(x,y)} l ${P(bx,y+W)} l S\n`;
  if(kind==='closed') return `${P(bx,y-W)} m ${P(x,y)} l ${P(bx,y+W)} l h B\n`;
  if(kind==='circle') return ellipseOps(x,y,r,r)+'f\n';
  if(kind==='square') return `${P(x-r,y-r)} ${nf(2*r)} ${nf(2*r)} re f\n`;
  if(kind==='diamond'){const d=r*1.3;return `${P(x-d,y)} m ${P(x,y-d)} l ${P(x+d,y)} l ${P(x,y+d)} l h f\n`;}
  return '';
}
/* The room an ink's stroke needs past its box: half the width less the nearest point's distance to an edge (0 for a stroke just drawn, more once its width grew or the drawing shrank) */
function inkPad(o,sw){
  let dm=Infinity;
  for(const P of o.paths||[]) for(let i=0;i+1<P.length;i+=2) dm=Math.min(dm,P[i]*o.w,(1-P[i])*o.w,P[i+1]*o.h,(1-P[i+1])*o.h);
  return dm===Infinity?0:Math.max(0,sw/2-dm);
}
/* An annotation's /Rect: the box (grown by pad) after its frame, as an upright rectangle in PDF space */
function annRect(o,v,pad=0){
  const M=boxCM(o,v),xs=[],ys=[],lo=n=>Math.floor(n*100)/100,hi=n=>Math.ceil(n*100)/100;
  for(const [x,y] of [[-pad,-pad],[o.w+pad,-pad],[-pad,o.h+pad],[o.w+pad,o.h+pad]]){xs.push(M[0]*x+M[2]*y+M[4]);ys.push(M[1]*x+M[3]*y+M[5]);}
  return [lo(Math.min(...xs)),lo(Math.min(...ys)),hi(Math.max(...xs)),hi(Math.max(...ys))];
}
/* The note icon, as ObjTypes.note paints it (20 x 20) */
const NOTE_D=['M3 3.5h14a1.5 1.5 0 0 1 1.5 1.5v8.5a1.5 1.5 0 0 1-1.5 1.5H9.5l-4 3.5V15H3a1.5 1.5 0 0 1-1.5-1.5V5A1.5 1.5 0 0 1 3 3.5z','M5.5 7.6h9M5.5 10.6h6'];
/* A web address as the ASCII a PDF's /URI wants: URL.href percent-encodes a non-ASCII path and punycodes the host; an address that doesn't parse only gets its non-ASCII characters encoded */
function urlAscii(u){
  u=String(u??'').trim();
  try{return new URL(u).href;}catch(e){}
  return u.replace(/[^\x00-\x7f]+/g,m=>[...new TextEncoder().encode(m)].map(b=>'%'+b.toString(16).toUpperCase().padStart(2,'0')).join(''));/* a lone surrogate becomes U+FFFD here, where encodeURIComponent throws */
}
/* What the standard fonts (WinAnsi) write for one cluster, a cluster at a time (v1.4.0): its invisible joiners and variation selectors dropped, then the cluster
   as it is if every character is WinAnsi and ok(it) (the font's own encode test), else its NFC form if that is one such character
   (a decomposed é saves as é), else null (a "?"). A cluster of only such characters writes nothing: ''. */
const CP1252='€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ';
const winOk=ch=>{const c=ch.codePointAt(0);return c===10||c===9||(c>=32&&c<=126)||(c>=160&&c<=255)||CP1252.includes(ch);};
/* characters that join a cluster without being drawn: ZWNJ, ZWJ, the combining grapheme joiner, variation selectors, tags */
const INVIS=/[\u034F\u200C\u200D\uFE00-\uFE0F\u{E0020}-\u{E007F}\u{E0100}-\u{E01EF}]/gu;
function stdCluster(g,ok){
  const d=g.replace(INVIS,'');
  if(!d) return '';
  const good=x=>[...x].every(winOk)&&(!ok||ok(x));
  if(good(d)) return d;
  const n=d.normalize('NFC');
  if(n!==d&&[...n].length===1&&good(n)) return n;
  return null;
}
/* Text as the standard fonts write it: tabs as spaces, one "?" per cluster that isn't savable; n counts those clusters */
function stdText(s,ok){
  s=String(s??'').replace(/\t/g,' ');
  if(/^[ -~]*$/.test(s)) return {text:s,n:0};/* printable ASCII: the usual case, no segmenting */
  let text='',n=0;
  for(const g of graphemes(s)){const r=stdCluster(g,ok);if(r===null){text+='?';n++;}else text+=r;}
  return {text,n};
}
/* What becomes a picture (v1.4.1): a line cut into units. has(g) says a font the object is written with holds the cluster g (default: the standard fonts).
   A unit is {k:'text'|'pic'|'gap', s (the text, logical), d (the string drawn on the canvas), rtl (true for a right-to-left stretch)}; what isn't drawn at all is left out.
   The rules apply in this order: controls and invisibles, a right-to-left stretch, a shaping run, a gap, a cluster no font holds (a picture), text.
   Folio writes glyphs one by one without shaping, so a script that needs shaping or runs right to left is always a picture, whatever the fonts hold. */
const PU_RTL_SC=['Hebr','Arab','Syrc','Thaa','Nkoo','Samr','Mand','Adlm','Rohg','Mend','Phnx','Armi','Avst','Prti','Phli','Phlp','Lydi','Nbat','Palm','Hatr','Cprt','Sogd','Sogo','Elym','Chrs','Yezi','Mani','Orkh','Hung','Merc','Mero','Khar'];
const PU_SHAPE_SC=['Deva','Beng','Guru','Gujr','Orya','Taml','Telu','Knda','Mlym','Sinh','Thai','Laoo','Khmr','Mymr','Tibt','Mong','Java','Bali','Sund','Batk','Bugi','Cham','Kthi','Limb','Lana','Talu','Tale','Tavt','Lepc','Rjng','Saur','Kali','Phag','Brah','Takr','Cakm','Shrd','Gran','Newa','Sidd','Khoj','Modi','Tirh','Ahom','Bhks','Marc','Gonm','Soyo','Zanb','Diak','Kawi','Sind'];
const puSc=(names,prop)=>names.filter(n=>{try{new RegExp('\\p{'+prop+'='+n+'}','u');return true;}catch(e){return false;}});/* a browser that doesn't know a script name leaves it out instead of failing the whole page */
const PU_RX={
  rtlSc:new RegExp('[\\p{sc='+puSc(PU_RTL_SC,'sc').join('}\\p{sc=')+'}]','u'),/* a letter of these scripts is strong R or AL */
  rtlPunct:/[\u05BE\u05C0\u05C3\u05C6\u05F3\u05F4\u061B\u061F\u0640\u066D\u06D4\u07FA\uFDFC]/,/* strong R or AL outside the letters: the Arabic tatweel and rial sign are Common, not Arabic, to the script test */
  an:/[\u0600-\u0605\u0660-\u0669\u066B\u066C\u06DD\u08E2\u{10E60}-\u{10E7E}]/u,/* Arabic-indic digits and signs (bidi class AN) */
  letter:/[\p{L}\p{Nl}\u200E]/u,
  shape:new RegExp('[\\p{sc='+puSc(PU_SHAPE_SC,'sc').join('}\\p{sc=')+'}]','u'),/* starts a shaping run: the Script property, so CJK punctuation, U+202F and combining accents (Common or Inherited) don't */
  shapeOf:puSc(PU_SHAPE_SC,'sc').map(x=>({sc:new RegExp('[\\p{sc='+x+'}]','u'),scx:new RegExp('[\\p{scx='+x+'}]','u')})),/* scx only extends a run that has started, so a danda after a Devanagari letter still joins */
  gone:/[\u0000-\u0008\u000B-\u001F\u007F-\u009F\u200B\u2060\uFEFF\u2028\u2029]/g,/* never drawn, whatever the context */
  bidi:/^[\u200E\u200F\u061C\u202A-\u202E\u2066-\u2069]$/,/* a bidi control: dropped outside a stretch, kept for drawing inside one */
  explicit:/^[\u200F\u061C\u202A-\u202E\u2066-\u2069]$/,/* the ones that make the rest of the line one stretch */
  gap:/^[\u1680\u2000-\u200A\u202F\u205F\u3000]$/,
  space:/^[\p{Zs}\t\n]+$/u
};
/* Whether a cluster holds a code point of a script that needs shaping or runs right to left: no font is "had" for it, because Folio writes glyphs one by one (v1.4.1, Q6) */
const picShaped=g=>{g=String(g);if(g.length===1&&g.charCodeAt(0)<0x590) return false;return /[\u0590-\uFFFF\u{10000}-\u{10FFFF}]/u.test(g)&&(PU_RX.shape.test(g)||PU_RX.rtlSc.test(g)||PU_RX.rtlPunct.test(g)||PU_RX.an.test(g));};
function picUnits(line,has){
  line=String(line??'');
  if(!line) return [];
  has=has||(g=>stdCluster(g)!==null);
  const quick=stdText(line);
  if(quick.n===0) return quick.text===''?[]:[{k:'text',s:line,d:line,rtl:false}];/* WinAnsi text and its invisible joiners: one unit, no more work */
  const R=PU_RX,C=[];
  for(const g0 of graphemes(line)){
    const g=g0.replace(R.gone,m=>'');/* "\r\n" keeps its "\n" */
    if(g==='') continue;
    let r=false,L=false;
    for(const ch of g){
      if(R.an.test(ch)||(R.rtlSc.test(ch)&&/\p{L}/u.test(ch))||R.rtlPunct.test(ch)) r=true;
      else if(R.letter.test(ch)) L=true;
    }
    C.push({g,r,L,b:R.bidi.test(g),x:R.explicit.test(g),w:R.space.test(g)});
  }
  /* the right-to-left stretch: from the first strong R, AL or AN character to just before the first strong L after the last one (or the line's end), or to the line's end after an explicit control; trailing whitespace stays out. At most one per line. */
  let a=-1,b=-1;
  const fr=C.findIndex(c=>c.r),fx=C.findIndex(c=>c.x);
  if(fr>=0||fx>=0){
    a=fr<0?fx:fx<0?fr:Math.min(fr,fx);
    if(fx>=0) b=C.length;
    else{
      let last=C.length-1;while(!C[last].r) last--;
      b=last+1;while(b<C.length&&!C[b].L) b++;
    }
    while(b>a&&C[b-1].w) b--;
    if(b<=a||C.slice(a,b).every(c=>c.b||c.w)) a=b=-1;
  }
  const out=[],add=(k,s,d,rtl)=>{
    const t=out[out.length-1];
    if(t&&t.k===k&&(k==='text'||k==='gap')){t.s+=s;t.d+=d;return;}
    out.push({k,s,d,rtl:!!rtl});
  };
  for(let i=0;i<C.length;i++){
    if(i===a){
      const s=C.slice(a,b).map(c=>c.g).join('').replace(/[\t\n]/g,' ');
      out.push({k:'pic',s,d:s,rtl:true});
      i=b-1;continue;
    }
    const c=C[i],g=c.g;
    if(c.b) continue;
    if(R.gap.test(g)){add('gap',g,g);continue;}
    if(g==='\t'||g==='\n'||g===' '){add('text',g,g);continue;}
    if(R.shape.test(g)){
      const rx=R.shapeOf.find(x=>x.sc.test(g)).scx;let j=i;
      while(j+1<C.length&&(a<0||j+1<a||j+1>=b)&&!C[j+1].b&&rx.test(C[j+1].g)) j++;
      const s=C.slice(i,j+1).map(x=>x.g).join('');
      out.push({k:'pic',s,d:s,rtl:false});i=j;continue;
    }
    if(has(g)) add('text',g,g);else out.push({k:'pic',s:g,d:g,rtl:false});
  }
  return out;
}
/* The distinct strings drawn as pictures in a text (one line at a time), in the order they first appear: the panel's note */
function picturesOf(s,has){
  const seen=new Set(),out=[];
  for(const ln of String(s??'').split('\n')) for(const u of picUnits(ln,has)) if(u.k==='pic'&&!seen.has(u.s)){seen.add(u.s);out.push(u.s);}
  return out;
}
/* What a picture's text is (its ToUnicode entry), one unit's text in logical order: NFC; variation selectors, tag characters and the controls and
   invisibles of picUnits removed; space-like characters as U+0020; a ZWJ or ZWNJ at the end dropped (PDF.js drops a text that ends in a format
   character); no whitespace at the start (PDF.js takes the glyph for a space) */
function picText(s){
  return picTail(picBase(s)).replace(/^\s+/,'');
}
/* The part of picText that holds for any piece of a text: NFC, the removals and Zs as U+0020, with joiners and whitespace kept (a cluster's text) */
function picBase(s){
  return String(s??'').replace(PU_RX.gone,'').replace(/[\u200E\u200F\u061C\u202A-\u202E\u2066-\u2069\uFE00-\uFE0F\u{E0020}-\u{E007F}\u{E0100}-\u{E01EF}]/gu,'').normalize('NFC').replace(/[\p{Zs}]/gu,' ');
}
/* A glyph's text without the ZWJ and ZWNJ at its end (a joiner inside it stays) */
const picTail=t=>t.replace(/[\u200C\u200D]+$/,'');
/* Characters a right-to-left run mirrors (Bidi_Mirrored): the readers mirror them back when they extract the text, so a picture's text holds them as drawn */
const MIRRORS='()[]{}<>\u00AB\u00BB\u2039\u203A\u2045\u2046\u207D\u207E\u208D\u208E\u2264\u2265\u226A\u226B\u2208\u220B\u2282\u2283\u2286\u2287\u227A\u227B\u2308\u2309\u230A\u230B\u2329\u232A\u27E6\u27E7\u27E8\u27E9\u27EA\u27EB\u3008\u3009\u300A\u300B\u300C\u300D\u300E\u300F\u3010\u3011\u3014\u3015\u3016\u3017\u3018\u3019\u301A\u301B\uFF08\uFF09\uFF3B\uFF3D\uFF5B\uFF5D\uFF1C\uFF1E';
function mirrorRtl(s){
  return String(s??'').replace(/[^]/gu,ch=>{const i=MIRRORS.indexOf(ch);return i<0?ch:MIRRORS[i^1];});
}
/* Page labels for a saved order (/PageLabels): labels is each output page's label text. Returns the number tree's entries
   [{at, S, P, St}] (S 'D' decimal, 'r' lower roman, 'R' upper roman; P the prefix; St the start, left out when 1),
   or [] when every page's label is its own number. A page whose label isn't a number, a roman numeral or a prefix and a number is its own entry with /P. */
function pageLabelRuns(labels){
  const rom=[[1000,'m'],[900,'cm'],[500,'d'],[400,'cd'],[100,'c'],[90,'xc'],[50,'l'],[40,'xl'],[10,'x'],[9,'ix'],[5,'v'],[4,'iv'],[1,'i']];
  const toRom=n=>{let r='';for(const [v,t] of rom) while(n>=v){r+=t;n-=v;}return r;};
  const fromRom=t=>{const l=t.toLowerCase();let n=0,rest=l;for(const [v,x] of rom) while(rest.startsWith(x)){n+=v;rest=rest.slice(x.length);}return rest===''&&n>0&&toRom(n)===l?n:0;};
  const fmt=(S,n)=>S==='r'?toRom(n):S==='R'?toRom(n).toUpperCase():String(n);
  const parse=L=>{
    L=String(L??'');
    if(/^[ivxlcdm]+$/.test(L)){const n=fromRom(L);if(n) return {S:'r',P:'',n};}
    if(/^[IVXLCDM]+$/.test(L)){const n=fromRom(L);if(n) return {S:'R',P:'',n};}
    const m=L.match(/^(.*?)([1-9]\d{0,8})$/);
    if(m) return {S:'D',P:m[1],n:+m[2]};
    return {S:null,P:L,n:1};
  };
  /* a null label (a page with no label of its own) is the next number of the run before it, in its style and prefix; after a run of names, or with none before it, its position */
  const qs=[];
  labels=labels.map((L,i)=>{
    const pv=qs[i-1];
    if(L==null) L=pv&&pv.S?pv.P+fmt(pv.S,pv.n+1):String(i+1);
    qs.push(parse(L));
    return L;
  });
  if(labels.every((L,i)=>String(L)===String(i+1))) return [];
  const out=[];let prev=null;
  labels.forEach((L,i)=>{
    const q=qs[i],last=out[out.length-1];
    if(prev&&q.S&&last.S===q.S&&last.P===q.P&&q.n===prev.n+1){prev=q;return;}
    const e={at:i,S:q.S,P:q.P};if(q.n!==1) e.St=q.n;
    out.push(e);prev=q;
  });
  return out;
}
/* ===== end of writer math ===== */

/* pdf-lib loads on the first save */
const PDFLIB_URLS=['https://cdnjs.cloudflare.com/ajax/libs/pdf-lib/1.17.1/pdf-lib.min.js','https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/dist/pdf-lib.min.js'];
let libLoad=null;
function loadScript(src){return new Promise((ok,bad)=>{const s=h('script',{src});s.onload=ok;s.onerror=()=>{s.remove();bad(new Error('load'));};document.head.append(s);});}
function pdfLib(){
  if(window.PDFLib) return Promise.resolve(window.PDFLib);
  return libLoad||=(async()=>{
    for(const u of PDFLIB_URLS){try{await loadScript(u);if(window.PDFLib) return window.PDFLib;}catch(e){}}
    libLoad=null;
    throw new Error('The PDF writer couldn’t be loaded. Check your connection and try again.');
  })();
}

/* ===== pdf-lib plumbing ===== */
const pNm=k=>PDFLib.PDFName.of(k);
function pLook(ctx,o,T){if(o==null) return undefined;try{const v=ctx.lookup(o);return !T||v instanceof T?v:undefined;}catch(e){return undefined;}}
const pName=o=>o instanceof PDFLib.PDFName?o.decodeText():'';
const pTxt=o=>{try{return o.decodeText();}catch(e){return String(o);}};
/* A link's destination, from /Dest or a GoTo action */
function linkDest(ctx,a){
  if(a.has(pNm('Dest'))) return a.get(pNm('Dest'));
  const A=pLook(ctx,a.get(pNm('A')),PDFLib.PDFDict);
  return A&&pName(A.get(pNm('S')))==='GoTo'?A.get(pNm('D')):undefined;
}
function setLinkDest(a,D){a.set(pNm('Dest'),D);a.delete(pNm('A'));}
function treeEntries(ctx,node,out=[],depth=0){
  const {PDFDict,PDFArray}=PDFLib;node=pLook(ctx,node,PDFDict);
  if(!node||depth>40) return out;
  const n=pLook(ctx,node.get(pNm('Names')),PDFArray);
  if(n) for(let i=0;i+1<n.size();i+=2) out.push([n.get(i),n.get(i+1)]);
  const kids=pLook(ctx,node.get(pNm('Kids')),PDFArray);
  if(kids) for(const c of kids.asArray()) treeEntries(ctx,c,out,depth+1);
  return out;
}
/* Named destinations: name -> destination */
function namedDests(ctx,cat){
  const {PDFDict}=PDFLib,m=new Map(),old=pLook(ctx,cat.get(pNm('Dests')),PDFDict),names=pLook(ctx,cat.get(pNm('Names')),PDFDict);
  if(old) for(const [k,v] of old.entries()) m.set(pTxt(k),v);
  const root=names&&pLook(ctx,names.get(pNm('Dests')),PDFDict);
  if(root) for(const [k,v] of treeEntries(ctx,root)) m.set(pTxt(k),v);
  return m;
}
/* The explicit destination array of a destination (array, reference, dict with /D, or a name) */
function destArr(ctx,D,names){
  const {PDFDict,PDFArray,PDFName,PDFString,PDFHexString}=PDFLib;
  for(let k=0;k<5&&D!=null;k++){
    if(D instanceof PDFName||D instanceof PDFString||D instanceof PDFHexString){D=names?.get(pTxt(D));continue;}
    const v=pLook(ctx,D);
    if(v instanceof PDFArray) return v;
    if(v instanceof PDFDict){D=v.get(pNm('D'));continue;}
    return undefined;
  }
  return undefined;
}
/* Every action under holder[key] (an action and its /Next chain); fn(action) returns false to drop that action.
   `seen` remembers each action's outcome, so shared or cyclic chains cost one visit per action and a long chain is walked to its tail */
function eachAction(ctx,holder,key,fn,seen=new Map(),depth=0){
  const {PDFDict,PDFArray}=PDFLib,raw=holder.get(pNm(key)),v=pLook(ctx,raw);
  if(depth>200||!v) return;
  const Next=pNm('Next'),listOf=n=>pLook(ctx,n) instanceof PDFArray?pLook(ctx,n,PDFArray).asArray():[n];
  /* the entries that stay: a dropped action's /Next chain takes its place. Entries that come from a dropped action are listed once per distinct action
     (a DAG of dropped actions would otherwise multiply its lists at every level); a kept action the file lists twice stays as written */
  const expand=(list,d)=>{
    const out=[],from=new Set();
    for(const r of list){
      const A=pLook(ctx,r,PDFDict);
      if(!A){out.push(r);continue;}
      let s=seen.get(A);
      if(!s){
        s={keep:fn(A)!==false,out:[]};seen.set(A,s);
        const n=A.get(Next);
        if(s.keep) eachAction(ctx,A,'Next',fn,seen,d+1);
        else if(n&&d<200) s.out=expand(listOf(n),d+1);
      }
      if(s.keep){out.push(r);from.add(A);}
      else for(const e of s.out){
        const E=pLook(ctx,e,PDFDict);
        if(E&&from.has(E)) continue;
        if(E) from.add(E);
        out.push(e);
      }
    }
    return out;
  };
  if(v instanceof PDFDict){
    const out=expand([raw],depth).filter(r=>pLook(ctx,r,PDFDict));/* a dropped action's /Next may hold a dangling entry */
    if(!out.length) holder.delete(pNm(key));
    else{
      holder.set(pNm(key),out[0]);
      if(out.length>1){
        /* the first action takes the rest as its /Next, on a copy of its own (others may reference it), each action once */
        const A0=pLook(ctx,out[0],PDFDict),A=A0.clone(ctx),n=A0.get(Next),ex=n?listOf(n):[],have=new Set(ex.map(e=>pLook(ctx,e,PDFDict)).filter(Boolean));
        const add=out.slice(1).filter(e=>{const E=pLook(ctx,e,PDFDict);if(!E) return true;if(have.has(E)||E===A0) return false;have.add(E);return true;});
        if(add.length){A.set(Next,ctx.obj([...ex,...add]));holder.set(pNm(key),A);}
      }
    }
  }
  else if(v instanceof PDFArray) holder.set(pNm(key),ctx.obj(expand(v.asArray(),depth)));
}
/* Every action of an annotation, a page or a field: /A and each trigger of /AA */
function eachActionOf(ctx,d,fn){
  const {PDFDict}=PDFLib,AA=pLook(ctx,d.get(pNm('AA')),PDFDict);
  const seen=new Map();
  eachAction(ctx,d,'A',fn,seen);
  if(AA) for(const [k] of AA.entries()) eachAction(ctx,AA,pName(k),fn,seen);
}
/* A GoTo action's destination: kept (pointing at the page in this file), or the action is dropped when its page isn't in the file */
function goToFixer(ctx,{num,ref,names}){
  const {PDFNumber,PDFRef}=PDFLib;
  return A=>{
    if(pName(A.get(pNm('S')))!=='GoTo') return true;
    const D=destArr(ctx,A.get(pNm('D')),names),t=D?.get(0),to=t instanceof PDFNumber?num(t.asNumber()):t instanceof PDFRef?ref(t):null;
    if(!to) return false;
    if(to!==t) A.set(pNm('D'),ctx.obj([to,...D.asArray().slice(1)]));
    return true;
  };
}
/* Before copying pages out of a document: link destinations become page numbers, so they can point at the copies */
function destsToIdx(d){
  const {PDFArray,PDFDict,PDFRef,PDFNumber}=PDFLib,ctx=d.context,pages=d.getPages(),idx=new Map(pages.map((pg,i)=>[pg.ref.tag,i])),names=namedDests(ctx,d.catalog);
  const toIdx=A=>{
    const D=pName(A.get(pNm('S')))==='GoTo'&&destArr(ctx,A.get(pNm('D')),names),t=D&&D.get(0);
    if(t instanceof PDFRef&&idx.has(t.tag)) A.set(pNm('D'),ctx.obj([PDFNumber.of(idx.get(t.tag)),...D.asArray().slice(1)]));
    return true;
  };
  const af=pLook(ctx,d.catalog.get(pNm('AcroForm')),PDFDict),seenF=new Set(),field=(r,depth)=>{
    const f=pLook(ctx,r,PDFDict);
    if(!f||depth>30||seenF.has(f)) return;
    seenF.add(f);
    eachActionOf(ctx,f,toIdx);/* a field's GoTo (a parent's too, which no page's annotations reach) */
    for(const k of pLook(ctx,f.get(pNm('Kids')),PDFArray)?.asArray()||[]) field(k,depth+1);
  };
  if(af) for(const r of pLook(ctx,af.get(pNm('Fields')),PDFArray)?.asArray()||[]) field(r,0);
  for(const pg of pages){
    eachActionOf(ctx,pg.node,toIdx);/* the page's own actions */
    const arr=pLook(ctx,pg.node.get(pNm('Annots')),PDFArray);
    if(arr) for(const r of arr.asArray()){
      const a=pLook(ctx,r,PDFDict);
      if(a) eachActionOf(ctx,a,toIdx);/* Links' action chains too: their GoTos become page numbers */
      if(!a||pName(a.get(pNm('Subtype')))!=='Link') continue;
      const D=destArr(ctx,linkDest(ctx,a),names),t=D?.get(0);
      if(t instanceof PDFRef&&idx.has(t.tag)) setLinkDest(a,ctx.obj([PDFNumber.of(idx.get(t.tag)),...D.asArray().slice(1)]));
    }
  }
}
/* A URI action's string: hex of the ASCII bytes, which needs no escaping */
const pdfUri=u=>PDFLib.PDFHexString.of([...urlAscii(u)].map(c=>(c.charCodeAt(0)&255).toString(16).padStart(2,'0')).join(''));
const annKey=(id,r)=>`${id}:${r.objectNumber}R${r.generationNumber||''}`;/* PDF.js's annotation id, with the source */
function annGone(ctx,r,isG){
  if(isG(r)) return true;
  const a=pLook(ctx,r,PDFLib.PDFDict);
  return !!a&&(isG(a.get(pNm('IRT')))||pName(a.get(pNm('Subtype')))==='Popup'&&isG(a.get(pNm('Parent'))));
}
/* Does an annotation leave the file before the writer's page loop (RV33): deleted in Folio (annGone), or taken out by the Remove hidden information
   options fixAnnots applies (every annotation that isn't a Widget or a Link; a FileAttachment) */
function annLeaves(ctx,r,isG,clean){
  if(annGone(ctx,r,isG)) return true;
  if(!clean.annots&&!clean.files) return false;
  const a=pLook(ctx,r,PDFLib.PDFDict);
  if(!a) return false;
  const sub=pName(a.get(pNm('Subtype')));
  return !!(clean.annots&&sub!=='Widget'&&sub!=='Link'||clean.files&&sub==='FileAttachment');
}
/* Comments of the file that were deleted in Folio (and the annotations Remove hidden information takes out), before copying pages out of it */
function dropGone(d,id,gone,rec,clean={}){
  if(!gone.size&&!clean.annots&&!clean.files) return;
  const {PDFArray,PDFRef}=PDFLib,ctx=d.context,isG=r=>r instanceof PDFRef&&gone.has(annKey(id,r));
  for(const pg of d.getPages()){
    const arr=pLook(ctx,pg.node.get(pNm('Annots')),PDFArray);
    if(!arr) continue;
    const all=arr.asArray(),go=all.filter(r=>annLeaves(ctx,r,isG,clean));
    if(go.length&&rec) rec(ctx,go);/* the pictures their appearances draw (streams.js picGone), before they leave */
    pg.node.set(pNm('Annots'),ctx.obj(all.filter(r=>!go.includes(r))));
  }
}
/* An output page's annotations: /P is the page, links point at pages in this file (or go), and Remove hidden info applies */
function fixAnnots(ctx,pg,{num,ref,names,clean={},isGone=null}){
  const {PDFArray,PDFDict,PDFRef,PDFNumber}=PDFLib,arr=pLook(ctx,pg.node.get(pNm('Annots')),PDFArray),kept=[];
  const fix=goToFixer(ctx,{num,ref,names});
  eachActionOf(ctx,pg.node,fix);/* the page's own actions */
  if(!arr) return kept;
  for(const r of arr.asArray()){
    if(isGone&&annGone(ctx,r,isGone)) continue;
    const a=pLook(ctx,r,PDFDict);
    if(!a) continue;
    const sub=pName(a.get(pNm('Subtype')));
    if(clean.annots&&sub!=='Widget'&&sub!=='Link') continue;
    if(clean.files&&sub==='FileAttachment') continue;
    if(clean.js){a.delete(pNm('AA'));const A=pLook(ctx,a.get(pNm('A')),PDFDict);if(A&&pName(A.get(pNm('S')))==='JavaScript') a.delete(pNm('A'));}
    if(a.has(pNm('P'))) a.set(pNm('P'),pg.ref);
    if(sub==='Link'){
      const D0=linkDest(ctx,a);
      if(D0!==undefined){
        const D=destArr(ctx,D0,names),t=D?.get(0),to=t instanceof PDFNumber?num(t.asNumber()):t instanceof PDFRef?ref(t):null;
        if(!to) continue;
        if(to!==t) setLinkDest(a,ctx.obj([to,...D.asArray().slice(1)]));
      }
    }
    eachActionOf(ctx,a,fix);/* a GoTo to a deleted page goes (a button's, a field's, a link's /Next), so the page's content isn't kept */
    kept.push(r);
  }
  if(kept.length) pg.node.set(pNm('Annots'),ctx.obj(kept));else pg.node.delete(pNm('Annots'));
  return kept;
}
function pruneNames(ctx,cat,alive){
  const {PDFDict,PDFRef}=PDFLib,ok=v=>{const t=destArr(ctx,v,null)?.get(0);return t instanceof PDFRef&&alive(t);};
  const old=pLook(ctx,cat.get(pNm('Dests')),PDFDict),names=pLook(ctx,cat.get(pNm('Names')),PDFDict),root=names&&pLook(ctx,names.get(pNm('Dests')),PDFDict);
  if(old) for(const [k,v] of old.entries()) if(!ok(v)) old.delete(k);
  if(root) names.set(pNm('Dests'),ctx.register(ctx.obj({Names:ctx.obj(treeEntries(ctx,root).filter(([,v])=>ok(v)).flat())})));
}
/* Form fields whose widgets all went with deleted pages go too */
function pruneFields(ctx,cat,annots,clean,fix){
  const {PDFDict,PDFArray,PDFRef}=PDFLib,af=pLook(ctx,cat.get(pNm('AcroForm')),PDFDict);
  if(!af) return;
  const alive=new Set(),keep=(r,depth=0)=>{
    const f=pLook(ctx,r,PDFDict);
    if(!f||depth>30) return false;
    if(clean.js) f.delete(pNm('AA'));else if(fix) eachActionOf(ctx,f,fix);
    const kids=pLook(ctx,f.get(pNm('Kids')),PDFArray);
    let ok;
    if(kids){const k=kids.asArray().filter(x=>keep(x,depth+1));f.set(pNm('Kids'),ctx.obj(k));ok=k.length>0;}
    else ok=r instanceof PDFRef&&annots.has(r.tag);
    if(ok&&r instanceof PDFRef) alive.add(r.tag);
    return ok;
  };
  const F=pLook(ctx,af.get(pNm('Fields')),PDFArray);
  if(F) af.set(pNm('Fields'),ctx.obj(F.asArray().filter(r=>keep(r))));
  const CO=pLook(ctx,af.get(pNm('CO')),PDFArray);/* the calculation order names fields too: one on a deleted page would keep that page */
  if(clean.js) af.delete(pNm('CO'));
  else if(CO) af.set(pNm('CO'),ctx.obj(CO.asArray().filter(r=>r instanceof PDFRef&&alive.has(r.tag))));
}
function writeOutline(doc,refOf){
  const {PDFHexString,PDFString,PDFNumber}=PDFLib,ctx=doc.context,cat=doc.catalog;
  const build=(list,parent)=>{
    const items=[];
    for(const b of list){
      const pr=b.page?refOf(b.page):null,ref=ctx.nextRef(),kids=build(b.kids||[],ref);
      if(b.page&&!pr&&!kids.items.length) continue;/* its page isn't in this file */
      const d=ctx.obj({Title:PDFHexString.fromText(String(b.title||'Untitled')),Parent:parent}),p=pr&&App.pages.find(x=>x.id===b.page);
      if(b.url) d.set(pNm('A'),ctx.obj({S:'URI',URI:pdfUri(b.url)}));
      else if(pr) d.set(pNm('Dest'),ctx.obj([pr,'XYZ',null,b.y!=null&&p?PDFNumber.of(p.view[3]-b.y):null,null]));
      if(b.color) d.set(pNm('C'),ctx.obj(b.color.map(v=>PDFNumber.of(clamp((+v||0)/255,0,1)))));
      if(b.bold||b.italic) d.set(pNm('F'),PDFNumber.of((b.italic?1:0)|(b.bold?2:0)));
      if(kids.items.length){d.set(pNm('First'),kids.items[0].ref);d.set(pNm('Last'),kids.items.at(-1).ref);d.set(pNm('Count'),PDFNumber.of(b.open?kids.count:-kids.count));}
      items.push({ref,d,open:!!b.open,n:kids.count});
    }
    items.forEach((it,i)=>{if(i) it.d.set(pNm('Prev'),items[i-1].ref);if(i<items.length-1) it.d.set(pNm('Next'),items[i+1].ref);ctx.assign(it.ref,it.d);});
    return {items,count:items.reduce((s,it)=>s+1+(it.open?it.n:0),0)};
  };
  const root=ctx.nextRef(),top=build(App.outline||[],root);
  if(!top.items.length){cat.delete(pNm('Outlines'));return;}
  ctx.assign(root,ctx.obj({Type:'Outlines',First:top.items[0].ref,Last:top.items.at(-1).ref,Count:PDFNumber.of(top.count)}));
  cat.set(pNm('Outlines'),root);
}
const META_KEYS=[['title','Title'],['author','Author'],['subject','Subject'],['keywords','Keywords']];
function writeInfo(doc,src,drop){
  const {PDFHexString,PDFString}=PDFLib,info=doc.getInfoDict(),M=App.meta||{},cat=doc.catalog;
  for(const [k,K] of META_KEYS){const v=String(M[k]||'').trim();if(v) info.set(pNm(K),PDFHexString.fromText(v));else info.delete(pNm(K));}
  if(App.clean?.meta||drop){
    for(const [k] of info.entries()) if(!META_KEYS.some(([,K])=>K===k.decodeText())) info.delete(k);
    cat.delete(pNm('Metadata'));
    if(App.clean?.meta) return;
    /* a pasted base: nothing of its own stays, but the download still gets Folio's Producer and dates */
    const t=PDFString.fromDate(new Date());info.set(pNm('Producer'),PDFHexString.fromText('Folio'));info.set(pNm('ModDate'),t);info.set(pNm('CreationDate'),t);return;
  }
  const when=new Date(),now=PDFString.fromDate(when),was=src?.meta?.info||{};
  info.set(pNm('Producer'),PDFHexString.fromText('Folio'));info.set(pNm('ModDate'),now);
  if(!info.has(pNm('CreationDate'))) info.set(pNm('CreationDate'),now);
  if(!src||META_KEYS.some(([k,K])=>String(M[k]||'').trim()!==String(was[K]||'').trim())) cat.delete(pNm('Metadata'));/* the XMP copy would be stale */
  else fixXmp(doc,when);
}
/* A kept XMP packet no longer claims PDF/A (Folio's writer can't keep it) and agrees with the Info dictionary on the producer and dates;
   one that doesn't parse goes. The OutputIntents stay. */
function fixXmp(doc,now){
  const {PDFStream,PDFRawStream,PDFRef,decodePDFRawStream}=PDFLib,ctx=doc.context,cat=doc.catalog,ref=cat.get(pNm('Metadata')),st=ref&&ctx.lookup(ref);
  if(!ref) return;
  try{
    if(!(st instanceof PDFStream)) throw new Error('no stream');
    const bytes=st instanceof PDFRawStream?decodePDFRawStream(st).decode():st.getContents(),flate=st.dict.has(pNm('Filter'));
    const x=new DOMParser().parseFromString(new TextDecoder('utf-8').decode(bytes),'application/xml');
    if(x.getElementsByTagName('parsererror').length||!x.documentElement) throw new Error('bad XMP');
    const PDFAID='http://www.aiim.org/pdfa/ns/id/',NS={Producer:'http://ns.adobe.com/pdf/1.3/',ModifyDate:'http://ns.adobe.com/xap/1.0/',MetadataDate:'http://ns.adobe.com/xap/1.0/'};
    const all=[...x.getElementsByTagName('*')],iso=now.toISOString().replace(/\.\d+Z$/,'Z'),val={Producer:'Folio',ModifyDate:iso,MetadataDate:iso};
    for(const e of all){
      if(e.namespaceURI===PDFAID&&['part','conformance','amd','rev'].includes(e.localName)) e.parentNode.removeChild(e);
      else{
        for(const a of [...e.attributes]){
          if(a.namespaceURI===PDFAID||(a.name.startsWith('xmlns:')&&a.value===PDFAID)) e.removeAttributeNode(a);
          else if(a.namespaceURI===NS[a.localName]&&val[a.localName]!=null) a.value=val[a.localName];
        }
      }
    }
    for(const e of all) if(e.parentNode&&e.namespaceURI===NS[e.localName]&&val[e.localName]!=null&&e.children.length===0) e.textContent=val[e.localName];
    const out=new TextEncoder().encode(new XMLSerializer().serializeToString(x)),dict={Type:'Metadata',Subtype:'XML'};
    const ns=flate?ctx.flateStream(out,dict):ctx.stream(out,dict);
    if(ref instanceof PDFRef) ctx.assign(ref,ns);else cat.set(pNm('Metadata'),ctx.register(ns));
  }catch(e){console.warn('Folio: the XMP was left out',e);cat.delete(pNm('Metadata'));}
}
/* Reader usage rights are tied to the original bytes: a Folio copy can't carry valid ones */
function dropUsageRights(doc){
  const {PDFDict}=PDFLib,ctx=doc.context,cat=doc.catalog,pm=pLook(ctx,cat.get(pNm('Perms')),PDFDict);
  if(!pm) return;
  pm.delete(pNm('UR3'));pm.delete(pNm('UR'));
  if(!pm.keys().length) cat.delete(pNm('Perms'));
}
/* Is the file digitally signed (a signature field with a value, or certified with /DocMDP)? pdf-lib reads it once per source. */
async function sigSigned(src){
  if(src.signed!=null) return src.signed;
  let r=false;
  try{
    await pdfLib();
    const d=await new PdfWriter('').open(src);
    if(!d) return false;/* no answer: not cached, so a retry asks again */
    {
      const {PDFDict,PDFArray}=PDFLib,ctx=d.context,pm=pLook(ctx,d.catalog.get(pNm('Perms')),PDFDict),seen=new Set();
      if(pm?.has(pNm('DocMDP'))) r=true;
      const af=pLook(ctx,d.catalog.get(pNm('AcroForm')),PDFDict),field=(o,ft,depth)=>{
        const f=pLook(ctx,o,PDFDict);
        if(r||!f||depth>30||seen.has(f)) return;
        seen.add(f);
        const t=pName(f.get(pNm('FT')))||ft;
        if(t==='Sig'&&pLook(ctx,f.get(pNm('V')),PDFDict)){r=true;return;}
        for(const k of pLook(ctx,f.get(pNm('Kids')),PDFArray)?.asArray()||[]) field(k,t,depth+1);
      };
      if(af) for(const o of pLook(ctx,af.get(pNm('Fields')),PDFArray)?.asArray()||[]) field(o,null,0);
    }
  }catch(e){return false;}/* a failure isn't an answer: only a parse that ran to the end is kept */
  return src.signed=r;
}
function cleanDoc(ctx,cat,pasted){
  const {PDFDict}=PDFLib,c=pasted?{...App.clean,js:true,files:true}:(App.clean||{}),names=pLook(ctx,cat.get(pNm('Names')),PDFDict);
  if(c.js){
    cat.delete(pNm('AA'));names?.delete(pNm('JavaScript'));
    const oa=pLook(ctx,cat.get(pNm('OpenAction')),PDFDict);
    if(oa&&pName(oa.get(pNm('S')))==='JavaScript') cat.delete(pNm('OpenAction'));
  }
  if(c.files){names?.delete(pNm('EmbeddedFiles'));cat.delete(pNm('AF'));}
}
/* Keep one copy of what is written twice (a duplicated page copies its pictures and fonts with it): streams with the same dictionary (but for /Length) and the
   same data, then the fonts, their descriptors and encodings, and the colour spaces and number lists that became identical once their parts were merged.
   Every reference then points at the first. Pages, annotations (their appearances too) and everything else stay as they are. Rounds, because a font
   is the same only after its descriptor's file is. Only objects made by this build (numbered above `from`: the copies of pages) are merged away: what the PDF
   came with stays as it was, so an Original download keeps every picture. */
function dedupeDoc(doc,from){
  const {PDFRef,PDFDict,PDFArray,PDFStream,PDFName,PDFNumber,PDFRawStream}=PDFLib,ctx=doc.context,L=x=>ctx.lookup(x);
  const keepOut=new Set();/* the appearance streams of annotations: fields and comments keep their own */
  const ap=(x,d=0)=>{
    if(x instanceof PDFRef){keepOut.add(x.tag);const t=ctx.lookup(x);if(t instanceof PDFDict&&!(t instanceof PDFStream)&&d<4) ap(t,d+1);}/* a state dictionary kept apart: its streams too */
    else if(x instanceof PDFDict) for(const [,v] of x.entries()) ap(v,d);
  };
  const withAp=o=>{if(o instanceof PDFDict&&o.has(PDFName.of('AP'))) ap(o.get(PDFName.of('AP')));};
  for(const [,o] of ctx.enumerateIndirectObjects()){
    withAp(o);
    if(o instanceof PDFDict&&o.has(PDFName.of('Annots'))){for(const v of pLook(ctx,o.get(PDFName.of('Annots')),PDFArray)?.asArray()||[]) withAp(v);}/* annotations held directly in /Annots */
  }
  const TYPES=new Set(['Font','FontDescriptor','Encoding']),CS=new Set(['ICCBased','Indexed','Separation','DeviceN','CalRGB','CalGray','Lab']);
  const isNum=x=>x instanceof PDFNumber,bytes=x=>{if(x instanceof PDFRawStream) return x.contents;try{return x.getUnencodedContents?x.getUnencodedContents():null;}catch(e){return null;}};
  const canon=new Map(),cn=t=>{let k=t,n=0;while(canon.has(k)&&n++<50) k=canon.get(k);return k;};
  const ser=(x,out)=>{
    if(x instanceof PDFRef) out.push('R'+cn(x.tag));
    else if(x instanceof PDFDict){out.push('<');for(const [k,v] of [...x.entries()].sort((a,b)=>a[0].toString()<b[0].toString()?-1:1)){if(k.toString()==='/Length') continue;out.push(k.toString());ser(v,out);}out.push('>');}
    else if(x instanceof PDFArray){out.push('[');for(const v of x.asArray()) ser(v,out);out.push(']');}
    else out.push(String(x));
  };
  const sig=o=>{const out=[];if(o instanceof PDFStream){out.push(o.constructor.name);ser(o.dict,out);}else ser(o,out);return out.join(' ');};
  const hash=b=>{let h1=2166136261,h2=5381;for(let i=0;i<b.length;i++){const c=b[i];h1=Math.imul(h1^c,16777619);h2=(Math.imul(h2,33)+c)|0;}return (h1>>>0)+'.'+(h2>>>0);};
  const same=(a,b)=>{if(a.length!==b.length) return false;for(let i=0;i<a.length;i++) if(a[i]!==b[i]) return false;return true;};
  const kind=o=>{
    if(o instanceof PDFStream){const t=o.dict.get(PDFName.of('Type'));return (t instanceof PDFName&&(t.decodeText()==='XRef'||t.decodeText()==='ObjStm'))||bytes(o)==null?null:'s';}
    if(o instanceof PDFDict){const t=o.get(PDFName.of('Type'));return t instanceof PDFName&&TYPES.has(t.decodeText())?'d':null;}
    if(o instanceof PDFArray){const a=o.asArray();return a.length&&(a.every(isNum)||(a[0] instanceof PDFName&&CS.has(a[0].decodeText())))?'a':null;}
    return null;
  };
  const objs=[],refs=new Map();
  for(const [r,o] of ctx.enumerateIndirectObjects()){refs.set(r.tag,r);const k=kind(o);if(k&&!keepOut.has(r.tag)) objs.push({r,o,k});}
  for(let round=0;round<8&&objs.length;round++){
    const buckets=new Map();
    for(const e of objs){if(canon.has(e.r.tag)) continue;const key=e.k+sig(e.o)+(e.k==='s'?'#'+bytes(e.o).length:'');let b=buckets.get(key);if(!b) buckets.set(key,b=[]);b.push(e);}
    let merged=0;
    for(const b of buckets.values()){
      if(b.length<2) continue;
      const by=new Map();
      for(const e of b){
        let key='';
        if(e.k==='s'){e.b=bytes(e.o);key=hash(e.b);}
        const l=by.get(key)||[];
        const first=e.r.objectNumber>from?l.find(f=>e.k!=='s'||same(f.b,e.b)):null;
        if(first){canon.set(e.r.tag,first.r.tag);merged++;}else{l.push(e);by.set(key,l);}
      }
    }
    if(!merged) break;
    /* the references that pointed at a copy now point at the first (what is merged next compares them) */
    const fix=x=>{
      if(x instanceof PDFDict){for(const [k,v] of [...x.entries()]){if(v instanceof PDFRef&&canon.has(v.tag)) x.set(k,refs.get(cn(v.tag)));else fix(v);}}
      else if(x instanceof PDFArray){const a=x.asArray();for(let i=0;i<a.length;i++){const v=a[i];if(v instanceof PDFRef&&canon.has(v.tag)) x.set(i,refs.get(cn(v.tag)));else fix(v);}}
      else if(x instanceof PDFStream) fix(x.dict);
    };
    for(const [,o] of ctx.enumerateIndirectObjects()) fix(o);
    fix(ctx.trailerInfo.Root);
  }
  for(const [r] of ctx.enumerateIndirectObjects()) if(canon.has(r.tag)) ctx.delete(r);
}
/* Leave out everything nothing points to: deleted pages, replaced content, old bookmarks */
function sweepDoc(doc){
  const {PDFRef,PDFDict,PDFArray,PDFStream}=PDFLib,ctx=doc.context,seen=new Set(),todo=[ctx.trailerInfo.Root,ctx.trailerInfo.Info];
  while(todo.length){
    const o=todo.pop();
    if(o instanceof PDFRef){if(!seen.has(o.tag)){seen.add(o.tag);todo.push(ctx.lookup(o));}}
    else if(o instanceof PDFDict){for(const [,v] of o.entries()) todo.push(v);}
    else if(o instanceof PDFArray){for(const v of o.asArray()) todo.push(v);}
    else if(o instanceof PDFStream) todo.push(o.dict);
  }
  for(const [r] of ctx.enumerateIndirectObjects()) if(!seen.has(r.tag)) ctx.delete(r);
}

/* ===== Drawing Folio's objects into a page ===== */
const STD_FONTS={sans:['Helvetica','Helvetica-Bold','Helvetica-Oblique','Helvetica-BoldOblique'],serif:['Times-Roman','Times-Bold','Times-Italic','Times-BoldItalic'],mono:['Courier','Courier-Bold','Courier-Oblique','Courier-BoldOblique']};
/* Where drawing resources go: a page's /Resources, or an appearance stream's own */
class PageRes{
  constructor(pg){this.pg=pg;pg.node.normalize();}
  xo(r){return this.pg.node.newXObject('FIm',r);}
  font(r){return this.pg.node.newFontDictionary('FF',r);}
  gs(r){return this.pg.node.newExtGState('FGs',r);}
}
class FormRes{
  constructor(){this.d={};this.n=0;}
  add(kind,r){const k=kind[0]+(++this.n);(this.d[kind]||={})[k]=r;return PDFLib.PDFName.of(k);}
  xo(r){return this.add('XObject',r);}
  font(r){return this.add('Font',r);}
  gs(r){return this.add('ExtGState',r);}
}
const annSub=o=>({note:'Text',line:'Line',ink:'Ink',text:'FreeText',stamp:'Stamp',shape:o.shape==='ellipse'?'Circle':'Square',markup:({hl:'Highlight',ul:'Underline',so:'StrikeOut'})[o.kind]||'Highlight'})[o.type];
function annSubj(o){const L=ObjTypes[o.type]?.label,t=String((typeof L==='function'?L(o):L)||o.type);return t[0].toUpperCase()+t.slice(1);}
/* The comment way of drawing, by object type: the comments' appearances and the flat items (page content) use the same routines */
const CM_DRAW={note:'note',markup:'markup',line:'line',ink:'ink',shape:'shapeCm',text:'textBox',stamp:'stamp'};
class PageOps{
  constructor(w,pg,R){this.w=w;this.pg=pg;this.R=R||new PageRes(pg);this.s='';this.names=new Map();}
  res(kind,ref,mk){const k=kind+ref.tag;let n=this.names.get(k);if(!n){n=mk().toString();this.names.set(k,n);}return n;}
  xo(ref){return this.res('x',ref,()=>this.R.xo(ref));}
  font(f){return this.res('f',f.ref,()=>this.R.font(f.ref));}
  alpha(op,bm,force){/* force: say it even at 1 (an image whose original was painted see-through, now opaque) */
    bm=bm||this._bm;
    if(!force&&(op==null||!(op<1))&&!bm) return '';
    const r=this.w.gs(op==null?1:clamp(op,0,1),bm);
    return this.res('g',r,()=>this.R.gs(r))+' gs\n';
  }
  /* A canvas of the page's content, covering its view box */
  async picture(c,p,png){
    const jpg=c._fmt?c._fmt==='jpg':!png&&photoLike(c),b=await new Promise(r=>c.toBlob(r,jpg?'image/jpeg':'image/png',0.9)),bytes=new Uint8Array(await b.arrayBuffer());
    const im=jpg?await this.w.doc.embedJpg(bytes):await this.w.doc.embedPng(bytes),v=p.view;
    this.s+=`q ${nf(p.w)} 0 0 ${nf(p.h)} ${nf(v[0])} ${nf(v[1])} cm ${this.xo(im.ref)} Do Q\n`;
  }
  /* The box clips; inside it the upright image is flipped, placed so its crop fills the box, and turned upright from its EXIF orientation */
  imgOps(o,v,draw,orient){/* draw paints the unit square: an image's Do, or an inline image */
    const c=o.crop||{x:0,y:0,w:1,h:1},w=o.w,hh=o.h;
    let s='q\n'+this.alpha(o.opacity,o.blend==='multiply'?'Multiply':null,o.from?.alpha<1)+cmOp(boxCM(o,v))+`0 0 ${nf(w)} ${nf(hh)} re W n\n`;
    if(o.flipH||o.flipV) s+=cmOp([o.flipH?-1:1,0,0,o.flipV?-1:1,o.flipH?w:0,o.flipV?hh:0]);
    return s+cmOp([w/c.w,0,0,hh/c.h,-c.x*w/c.w,-c.y*hh/c.h])+cmOp(ORIENT[orient]||ORIENT[1])+draw+'\nQ\n';
  }
  async image(o,v){
    const a=App.assets.get(o.asset);
    const oi=this.w.origImg?.get(o.id);
    if(oi&&oi.pg===this.pg){this.s+=this.imgOps(o,v,this.xo(oi.ref)+' Do',1);return;}/* the page's own picture, moved: its original stream (inPlace) */
    if(!a) return;
    this.s+=this.imgOps(o,v,this.xo((await this.w.image(a)).ref)+' Do',a.orient);
  }
  /* Lines and baselines come from layoutText, as on screen; never re-wrapped. One loop for every font an object is written in (standard, the PDF's own, a
     twin) and for pictures (v1.4.1): a line with nothing to picture is written as it always was; a line with pictures, gaps or invisible characters
     is cut into runs (mixedRuns), each with its own Tm. */
  async text(o,v){
    /* a picture under opacity or a blend: the whole object is a transparency group (glyphs.js), whose fonts are its own */
    return this.picWrap(o,v,this.picGroupWanted(o),g=>this.textBody(o,v,g));
  }
  async textBody(o,v,grp){
    const I0=PdfFonts.use(o),pr=I0&&this.pdfFont(I0,o.text),I=pr?I0:null,T=PdfFonts.twinOf(o),own=!!(I||T);
    const L=layoutText(o),f=await this.w.font(o),sz=o.size,has=own?hasFor(I,T):undefined,std=ch=>Measure.w(ch,{...o,pf:undefined,tw:undefined});
    let s=grp?'q\n':'q\n'+this.alpha(o.opacity)+cmOp(boxCM(o,v));
    if(o.bg&&rgbOf(o.bg)) s+=pdfFill(o.bg)+`0 0 ${nf(o.w)} ${nf(o.h)} re f\n`;
    const tf=`${this.font(f)} ${nf(sz)} Tf`,st={cur:own?null:tf};
    s+='BT\n'+pdfFill(o.color||'#000')+(own?'':tf+'\n');
    /* one piece of a line at a baseline (y, written), its left edge from xOf(width): a whole line, or a segment of a math line */
    const put=async(t,y,xOf)=>{
      const us=picUnits(t,has);
      if(!us.length) return;/* nothing but characters that aren't drawn */
      const plain=us.length===1&&us[0].k==='text'&&us[0].s===t;
      if(plain&&own){
        const R=txRuns(t,sz,I,T,std),lw=R.reduce((a,r)=>a+r.w,0);
        let x=xOf(lw);
        for(const r of R){s+=`1 0 0 -1 ${nf(x)} ${y} Tm `+this.runShow(r,{I,pr,T,f,fs:sz});x+=r.w;}
        st.cur=null;
      }
      else if(plain){
        const tt=this.w.clean(f,t);
        if(!tt) return;
        const lw=f.widthOfTextAtSize(tt,sz),x=xOf(lw);
        if(st.cur!==tf){s+=tf+'\n';st.cur=tf;}
        s+=`1 0 0 -1 ${nf(x)} ${y} Tm ${f.encodeText(tt).toString()} Tj\n`;
      }
      else{
        const M=await mixedRuns(t,{w:this.w,o,f,size:sz,I,T,kern:o.kern||'none'});
        const x0=xOf(M.w);
        s+=this.runLine(M.runs,{f,fs:sz,I,pr,T,st},dx=>`1 0 0 -1 ${nf(x0+dx)} ${y} Tm `);
      }
    };
    for(let i=0;i<L.lines.length;i++){
      if(L.m){/* a math layout: text and the formulas that fall back are written at their segments' places, typeset ones between ET and BT */
        const wd=L.widths[i],x0=mathLineX(o,L,i,wd),y=baselineOf(o,i);
        for(const g of L.segs[i]){
          let txt;
          if(g.k==='t') txt=g.s;
          else if(g.k==='d') txt='$';
          else{
            if(g.st==='ok'){
              const r=mathOps(g.e.t,sz/1000,x0+g.x,y,o.color||'#000');
              if(!r.bad){/* written where it falls, outside BT…ET, so text extraction reads the line in order */
                s+='ET\n'+await this.mathDraw(o,{g,r,x:x0+g.x,y})+'BT\n'+pdfFill(o.color||'#000');
                st.cur=null;
                continue;
              }
            }
            this.w.notes.math++;
            txt=g.s??String(g.src).replace(/[\n\t]/g,' ');
          }
          txt=String(txt).replace(/\s+$/,'');
          if(txt.trim()) await put(txt,nf(y),()=>x0+g.x);
        }
        continue;
      }
      const t=L.lines[i].replace(/\s+$/,'');
      if(!t) continue;
      await put(t,nf(baselineOf(o,i)),w=>o.align==='center'?(o.w-w)/2:o.align==='right'?o.w-L.pad-w:L.pad);
    }
    s+='ET\n';
    if(grp) return s+'Q\n';
    this.s+=s+'Q\n';
  }
  patch(o,v){
    let s='q\n'+cmOp(boxCM(o,v));
    for(const r of o.rects||[]) s+=pdfFill(r[4]||'#fff')+`${nf(r[0])} ${nf(r[1])} ${nf(r[2])} ${nf(r[3])} re f\n`;
    this.s+=s+'Q\n';
  }
  /* Fill the box; a border sits inside it */
  shape(o,v){
    const fill=rgbOf(o.fill),st=o.stroke&&rgbOf(o.stroke),sw=o.sw||1;
    if(!fill&&!st) return;
    const path=i=>o.shape==='ellipse'?ellipseOps(o.w/2,o.h/2,Math.max(0,o.w/2-i),Math.max(0,o.h/2-i)):`${nf(i)} ${nf(i)} ${nf(Math.max(0,o.w-2*i))} ${nf(Math.max(0,o.h-2*i))} re\n`;
    let s='q\n'+this.alpha(o.opacity)+cmOp(boxCM(o,v));
    if(fill) s+=pdfFill(o.fill)+path(0)+'f\n';
    if(st) s+=pdfStroke(o.stroke)+`${nf(sw)} w\n`+path(sw/2)+'S\n';
    this.s+=s+'Q\n';
  }
  /* Marks are drawn on a 24 x 24 grid fitted into the box, as on screen */
  mark(o,v){
    const k=Math.min(o.w,o.h)/24,ox=(o.w-24*k)/2,oy=(o.h-24*k)/2,c=o.color||'#1A1A1A';
    let s='q\n'+this.alpha(o.opacity)+cmOp(boxCM(o,v));
    if(o.kind==='dot') s+=pdfFill(c)+ellipseOps(ox+12*k,oy+12*k,6*k,6*k)+'f\n';
    else s+=pdfStroke(c)+`${nf(3*k)} w 1 J 1 j\n`+svgPathOps(MARKS[o.kind]?.[2],k,ox,oy)+'S\n';
    this.s+=s+'Q\n';
  }
  /* ===== Comment appearances (stage 4 part 3): drawn as on screen, into each annotation's own stream ===== */
  note(o,v){
    const k=o.w/NOTE;
    this.s+='q\n'+this.alpha(o.opacity)+cmOp(boxCM(o,v))+pdfFill(o.color||CM_DEF.note.color)+svgPathOps(NOTE_D[0],k)+'f\n'
      +'q '+this.alpha(0.5)+`0 0 0 RG ${nf(0.9*k)} w 1 j\n`+svgPathOps(NOTE_D[0],k)+'S Q\n'
      +'q '+this.alpha(0.45)+`0 0 0 RG ${nf(1.1*k)} w 1 J\n`+svgPathOps(NOTE_D[1],k)+'S Q\nQ\n';
  }
  /* Highlights multiply with the page, as on screen; underline and strikeout lines sit 86% and 54% down each quad */
  markup(o,v){
    const c=o.color||CM_DEF[o.kind]?.color||CM_DEF.hl.color,P=(a,b)=>nf(a)+' '+nf(b);
    let s='q\n'+this.alpha(o.opacity,o.kind==='hl'?'Multiply':null)+cmOp(boxCM(o,v));
    for(const q of o.q||[]){
      if(o.kind==='hl'){s+=pdfFill(c)+`${P(q[0],q[1])} m ${P(q[2],q[3])} l ${P(q[6],q[7])} l ${P(q[4],q[5])} l h f\n`;continue;}
      const t=o.kind==='ul'?0.86:0.54,ht=Math.hypot(q[4]-q[0],q[5]-q[1]);
      s+=pdfStroke(c)+`${nf(Math.max(0.5,ht/13))} w ${P(q[0]+(q[4]-q[0])*t,q[1]+(q[5]-q[1])*t)} m ${P(q[2]+(q[6]-q[2])*t,q[3]+(q[7]-q[3])*t)} l S\n`;
    }
    this.s+=s+'Q\n';
  }
  line(o,v){
    const c=o.color||CM_DEF.line.color,sw=o.sw||1,y=o.h/2;
    this.s+='q\n'+this.alpha(o.opacity)+cmOp(boxCM(o,v))+pdfStroke(c)+pdfFill(c)+`${nf(sw)} w\n`+(o.dash?`[${nf(sw*3)} ${nf(sw*2)}] 0 d\n`:'')
      +`0 ${nf(y)} m ${nf(o.w)} ${nf(y)} l S\n[] 0 d\n`+headOps(o.a0,0,y,-1,sw)+headOps(o.a1,o.w,y,1,sw)+'Q\n';
  }
  ink(o,v){
    let s='q\n'+this.alpha(o.opacity)+cmOp(boxCM(o,v))+pdfStroke(o.color||CM_DEF.ink.color)+`${nf(o.sw||1)} w 1 J 1 j\n`;
    for(const a of o.paths||[]) s+=svgPathOps(smoothPath(a,o.w,o.h))+'S\n';
    this.s+=s+'Q\n';
  }
  /* Rectangle and ellipse comments: the stroke sits inside the box */
  shapeCm(o,v){
    const sw=o.stroke?o.sw||1:0,W=Math.max(0,o.w-sw),H=Math.max(0,o.h-sw);
    const path=o.shape==='ellipse'?ellipseOps(o.w/2,o.h/2,W/2,H/2):`${nf(sw/2)} ${nf(sw/2)} ${nf(W)} ${nf(H)} re\n`;
    let s='q\n'+this.alpha(o.opacity)+cmOp(boxCM(o,v));
    if(rgbOf(o.fill)) s+=pdfFill(o.fill)+path+'f\n';
    if(sw&&rgbOf(o.stroke)) s+=pdfStroke(o.stroke)+`${nf(sw)} w\n`+(o.dash?`[${nf(sw*3)} ${nf(sw*2)}] 0 d\n`:'')+path+'S\n';
    this.s+=s+'Q\n';
  }
  /* Text boxes: background, then the border inside the box, then the text */
  async textBox(o,v){
    let s='q\n'+this.alpha(o.opacity)+cmOp(boxCM(o,v));
    if(rgbOf(o.bg)) s+=pdfFill(o.bg)+`0 0 ${nf(o.w)} ${nf(o.h)} re f\n`;
    if(rgbOf(o.bd)){const bw=o.bw||1;s+=pdfStroke(o.bd)+`${nf(bw)} w ${nf(bw/2)} ${nf(bw/2)} ${nf(Math.max(0,o.w-bw))} ${nf(Math.max(0,o.h-bw))} re S\n`;}
    this.s+=s+'Q\n';
    await this.text({...o,bg:null},v);
  }
  /* Text stamps as stampSvg draws them: a rounded border, then lines squeezed to fit as SVG textLength does (Tz) */
  async stamp(o,v){
    if(o.kind==='image') return this.image({...o,crop:null,flipH:false,flipV:false},v);
    const W=o.w,H=o.h,c=o.color||'#C62828',sw=Math.max(0.8,H*0.055),two=!!o.sub,pad=H*0.24,fs=two?H*0.42:H*0.56,ss=H*0.2;
    const fb=await this.w.font({font:'sans',bold:true}),fr=await this.w.font({font:'sans'}),has=hasFor(null,null);
    /* a line is written as it always was unless it holds pictures, gaps or characters that aren't drawn (then a Tm per run, scaled by Tz, v1.4.1) */
    const plainOf=text=>{const us=picUnits(String(text||''),has);return us.length===1&&us[0].k==='text'&&us[0].s===String(text||'');};
    const line=async(f,size,text,base,len,bold)=>{
      if(plainOf(text)){
        const t=this.w.clean(f,text||'');
        if(!t) return '';
        const nat=f.widthOfTextAtSize(t,size),tz=len&&nat>0?len/nat*100:100,wd=nat*tz/100;
        return `BT ${this.font(f)} ${nf(size)} Tf ${nf(tz)} Tz 1 0 0 -1 ${nf(W/2-wd/2)} ${nf(base)} Tm ${f.encodeText(t).toString()} Tj ET\n`;
      }
      if(!picUnits(String(text||''),has).length) return '';
      const M=await mixedRuns(String(text),{w:this.w,o:{font:'sans',bold},f,size,I:null,T:null}),nat=M.w,tz=len&&nat>0?len/nat*100:100,x0=W/2-nat*tz/100/2;
      const ops=this.runLine(M.runs,{f,fs:size,I:null,pr:null,T:null,st:{cur:null}},dx=>`1 0 0 -1 ${nf(x0+dx*tz/100)} ${nf(base)} Tm `);
      return ops?`BT ${nf(tz)} Tz\n${ops}ET\n`:'';
    };
    const want=!PicG.off&&(o.opacity<1||this._bm)&&[o.text,o.sub].some(t=>picUnits(String(t||''),has).some(u=>u.k==='pic'));
    await this.picWrap({...o,size:fs},v,want,async grp=>{
      const s=(grp?'q\n':'q\n'+this.alpha(o.opacity)+cmOp(boxCM(o,v)))+pdfStroke(c)+pdfFill(c)+`${nf(sw)} w\n`+roundRectOps(sw/2,sw/2,W-sw,H-sw,H*0.16)+'S\n'
        +await line(fb,fs,o.text,two?H*0.5:H*0.69,W-2*pad,true)+(two?await line(fr,ss,o.sub,H*0.82,o.r2?Math.min(W-2*pad,o.r2*ss):0,false):'')+'Q\n';
      if(grp) return s;
      this.s+=s;
    });
  }
  redact(o,v){/* an applied redaction: black */
    let s='q 0 0 0 rg\n';
    for(const q of redQuads(o)){const P=k=>`${nf(q[k]+v[0])} ${nf(v[3]-q[k+1])}`;s+=`${P(0)} m ${P(2)} l ${P(6)} l ${P(4)} l h f\n`;}
    this.s+=s+'Q\n';
  }
  /* One object of the page, whatever its type (the writer's dispatcher). bm: the blend it is drawn with ('Multiply' for the back zone),
     for this object only. A cover under a taken-out image (under-patch) is drawn by the in-place zone, and fields and comments aren't drawn here;
     a flat item (a comment sent behind, page content now) is drawn the comment way (CM_DRAW), so its look is the comment's. */
  async obj(o,v,bm){
    this._bm=bm||null;
    try{
      if(o.flat&&CM_DRAW[o.type]) await this[CM_DRAW[o.type]](o,v);
      else if(o.type==='patch'){if(!o.under) this.patch(o,v);}/* a text edit's cover isn't needed once its text is gone */
      else if(o.type==='image') await this.image(o,v);
      else if(o.type==='text') await this.text(o,v);
      else if(o.type==='shape') this.shape(o,v);
      else if(o.type==='mark') this.mark(o,v);
      else if(o.type==='redbox') this.redact(o,v);
    }finally{this._bm=null;}
  }
  done(){if(this.s){const ctx=this.w.doc.context;this.pg.node.addContentStream(ctx.register(ctx.flateStream(this.s)));}}
}

/* ===== The writer: the base file's own pages, copies from the other files, blank pages, pictures of pages pdf-lib can't read ===== */
/* The stages that change the built document before it is swept (Download options' optimizer, later flatten): each is
   called as stage.call(writer,doc,dl) while Out.dl is set, in order. A stage reads writer.outPages, never doc.getPages(). */
class PdfWriter{
  constructor(label){this.label=label;this.fonts=new Map();this.imgs=new Map();this.gss=new Map();this.notes={locked:0,pictured:0,picRed:0,picInk:0,chars:0,under:0,math:0};}
  async open(src){
    if(!src||src.encrypted) return null;
    try{return await PDFLib.PDFDocument.load(src.bytes,{updateMetadata:false});}catch(e){console.warn('Folio: pdf-lib can’t read',src.name,e);return null;}
  }
  async font(o){
    const k=STD_FONTS[o.font]?.[(o.bold?1:0)+(o.italic?2:0)]||'Helvetica';
    let f=this.fonts.get(k);
    if(!f){f=await this.doc.embedFont(k);this.fonts.set(k,f);}
    return f;
  }
  async image(a){
    let r=this.imgs.get(a.id);
    if(!r){const b=new Uint8Array(await a.blob.arrayBuffer());r=a.kind==='jpeg'?await this.doc.embedJpg(b):await this.doc.embedPng(b);this.imgs.set(a.id,r);}
    return r;
  }
  gs(op,bm){
    const k=nf(op)+(bm||''),ctx=this.doc.context;
    let r=this.gss.get(k);
    if(!r){r=ctx.register(ctx.obj({Type:'ExtGState',ca:+nf(op),CA:+nf(op),...(bm?{BM:bm}:{})}));this.gss.set(k,r);}
    return r;
  }
  /* A graphics state that undoes what content before it may have left in force (soft mask, alpha, blend): opens a block drawn inside the content */
  gsReset(){const ctx=this.doc.context;return this.gsr&&this.gsr.ctx===ctx?this.gsr.r:(this.gsr={ctx,r:ctx.register(ctx.obj({Type:'ExtGState',SMask:'None',ca:1,CA:1,BM:'Normal',OP:false,op:false,OPM:0}))}).r;}
  blankAP(){const ctx=this.doc.context;return this.blank||=ctx.register(ctx.flateStream('',{Type:'XObject',Subtype:'Form',BBox:[0,0,1,1]}));}
  /* Comments become annotations with their own appearance streams, so other viewers show them as Folio does.
     Replies are Text annotations in reply to them (IRT), with nothing to draw. */
  async comments(pg,p){
    const list=p.objs.filter(o=>o.ann);
    if(!list.length) return;/* (a measurement has no routine here: measure.js's annMeasure writes it, in its place in the list) */
    const {PDFHexString,PDFString,PDFArray}=PDFLib,ctx=this.doc.context,v=p.view,S=t=>PDFHexString.fromText(String(t||'')),D=t=>PDFString.fromDate(new Date(t||Date.now()));
    let arr=pLook(ctx,pg.node.get(pNm('Annots')),PDFArray);
    if(!arr){arr=ctx.obj([]);pg.node.set(pNm('Annots'),arr);}
    for(const o of list){
      const g=new PageOps(this,pg,new FormRes()),sw=o.sw||1,draw=CM_DRAW[o.type];g.ap=true;/* an appearance stream: no ActualText span or invisible run (math.js) */
      if(!draw){if(o.type==='measure') await this.annMeasure?.(pg,p,o,arr);continue;}
      await g[draw](o,v);
      const rect=annRect(o,v,o.type==='line'?sw*5+4:o.type==='ink'?inkPad(o,sw):o.type==='note'||o.type==='markup'?1:0);
      if(g.mb) mathRect(rect,g.mb,boxCM(o,v));/* formulas drawn outside the box widen the annotation (math.js) */
      const A={Type:'Annot',Subtype:annSub(o),Rect:rect,F:4,P:pg.ref,NM:S(o.id),T:S(o.ann.by),Contents:S(o.type==='text'?o.text:o.ann.txt),Subj:S(annSubj(o)),
        CreationDate:D(o.ann.at),M:D(o.ann.mod||o.ann.at),AP:{N:ctx.register(ctx.flateStream(g.s,{Type:'XObject',Subtype:'Form',BBox:rect,Resources:g.R.d}))}};
      const fx=n=>+nf(n),c=rgbOf(cmColor(o))?.map(fx),M=boxCM(o,v),at=(x,y)=>[fx(M[0]*x+M[2]*y+M[4]),fx(M[1]*x+M[3]*y+M[5])],/* a NaN would make the whole annotation unreadable */bs={W:sw,S:o.dash?'D':'S',...(o.dash?{D:[sw*3,sw*2]}:{})};
      if(c&&o.type!=='text') A.C=c;
      if(o.opacity!=null&&o.opacity<1) A.CA=o.opacity;/* also drawn into the appearance, which is what viewers show */
      if(o.type==='note') Object.assign(A,{Name:'Comment',Open:false});
      else if(o.type==='markup') A.QuadPoints=(o.q||[]).flatMap(q=>[0,2,4,6].flatMap(i=>at(q[i],q[i+1])));
      else if(o.type==='line'){
        const E={open:'OpenArrow',closed:'ClosedArrow',circle:'Circle',square:'Square',diamond:'Diamond'};
        Object.assign(A,{L:[...at(0,o.h/2),...at(o.w,o.h/2)],LE:[E[o.a0]||'None',E[o.a1]||'None'],BS:bs});
        if(c) A.IC=c;
      }else if(o.type==='ink') Object.assign(A,{InkList:(o.paths||[]).map(a=>{const out=[];for(let i=0;i+1<a.length;i+=2) out.push(...at(a[i]*o.w,a[i+1]*o.h));return out;}),BS:bs});
      else if(o.type==='shape'){A.BS=o.stroke?bs:{W:0};const f=rgbOf(o.fill);if(f) A.IC=f.map(fx);}
      else if(o.type==='text'){
        const k=(rgbOf(o.color||'#000')||[0,0,0]).map(fx);
        Object.assign(A,{DA:PDFString.of(`/${FFONT[o.font||'sans']||'Helv'} ${nf(o.size)} Tf ${k.map(nf).join(' ')} rg`),Q:o.align==='center'?1:o.align==='right'?2:0});
        if(o.bd) A.BS={W:o.bw||1};
      }
      const ref=ctx.register(ctx.obj(A));
      arr.push(ref);
      for(const r of o.ann.re||[]) arr.push(ctx.register(ctx.obj({Type:'Annot',Subtype:'Text',Rect:rect,F:28,P:pg.ref,IRT:ref,RT:'R',Name:'Comment',NM:S(r.id),T:S(r.by),Contents:S(r.txt),CreationDate:D(r.at),M:D(r.at),AP:{N:this.blankAP()}})));
    }
  }
  /* Text the standard fonts can encode; each cluster they can't becomes one '?' */
  clean(f,s){
    const r=stdText(s,g=>{try{f.encodeText(g);return true;}catch(e){return false;}});
    this.notes.chars+=r.n;
    return r.text;
  }
  /* One order, bottom to top (the stacking zones, pdfimages.js): the picture, a Behind watermark, the back zone (multiplied), images
     taken out in place (their covers first), the content printed after them; then the header and footer, the front zone (added
     objects, moved images, covers and redactions), an Above watermark and the invisible OCR text. Each part adds a content stream,
     in that order. skip: objects already drawn in place (inPlace, streams.js); skip.back: the back zone and a Behind watermark were too. */
  async zones(pg,p,skip){
    if(p.src!=null&&orderUnknown(p.objs,p.id)) await ImgModel.get(p).catch(()=>null);/* the images' places in the content, for objects without a stored one (older documents) */
    return stackZones(p.objs,p.id,o=>imgN(p,o));
  }
  async drawBelow(pg,p,ras,skip,Z){
    const sk=o=>!!skip?.has(o.id),v=p.view,g=new PageOps(this,pg);
    if(ras) await g.picture(ras,p,false);
    if(!skip?.back){
      await this.wmBehind?.(pg,p,g);
      for(const o of Z.back) if(!sk(o)) await g.obj(o,v,'Multiply');
    }
    for(const o of Z.inPlace) if(!sk(o)){if(o.type==='patch') g.patch(o,v);else await g.obj(o,v);}
    if(ras?._over) await g.picture(ras._over,p,true);
    g.done();
  }
  async drawFront(pg,p,skip,Z){
    const sk=o=>!!skip?.has(o.id),v=p.view,g=new PageOps(this,pg);
    for(const o of Z.front) if(!sk(o)) await g.obj(o,v);
    g.done();
  }
  async build(pages){
    const {PDFDocument,PDFDict,PDFArray,PDFNumber,PDFRef,degrees}=PDFLib,clean=App.clean||{};
    const ids=[...new Set(pages.filter(p=>p.src!=null).map(p=>p.src))],docs=new Map(),tally=new Map();
    for(const id of ids) docs.set(id,await this.open(App.sources.get(id)));
    for(const p of pages) if(docs.get(p.src)) tally.set(p.src,(tally.get(p.src)||0)+1);
    let base=null;/* the output starts from the document's own file (the primary) while one of its pages is in it, so its form, names and other parts survive; otherwise from the file with the most pages */
    /* an inserted or pasted file never takes over: its attachments, scripts and metadata stay out. A pasted source (clipFrom) is the base only when no source of the document itself has pages here */
    const own=[...tally.keys()].some(id=>!App.sources.get(id)?.clipFrom);
    if(App.primary!=null&&tally.has(App.primary)&&!App.sources.get(App.primary)?.clipFrom) base=App.primary;
    else for(const [id,n] of tally){
      if(own&&App.sources.get(id)?.clipFrom) continue;
      if(base==null||n>tally.get(base)||(n===tally.get(base)&&id===App.primary)) base=id;
    }
    const pastedBase=!!(base&&App.sources.get(base)?.clipFrom);
    this.origImg=new Map();
    const doc=this.doc=base?docs.get(base):await PDFDocument.create({updateMetadata:false}),ctx=doc.context,cat=doc.catalog,dd0=ctx.largestObjectNumber;
    const orig=base?doc.getPages():[],origIdx=new Map(orig.map((pg,i)=>[pg.ref.tag,i]));
    for(const pg of orig) for(const k of ['Resources','MediaBox','CropBox','Rotate']){
      const n=pNm(k);
      if(!pg.node.has(n)){const val=pg.node.getInheritableAttribute(n);if(val) pg.node.set(n,val);}
    }
    /* The file's own page goes to its first copy that isn't a duplicate (p.fdup), else to its first copy */
    const prim=new Map();
    pages.forEach((p,i)=>{if(p.src==null) return;const k=p.src+':'+p.si,j=prim.get(k);if(j==null||(pages[j].fdup&&!p.fdup)) prim.set(k,i);});
    const first=new Map(),plan=pages.map((p,i)=>{
      const d=p.src!=null?docs.get(p.src):null;
      if(p.src==null) return {p,kind:'blank'};
      if(!d||p.si>=d.getPageCount()) return {p,kind:'raster'};
      const key=p.src+':'+p.si,rep=prim.get(key)!==i;
      if(!rep) first.set(key,i);
      return {p,kind:rep?'repeat':p.src===base?'base':'copy'};
    });
    const gone=new Set((App.clean?.gone||[]).map(g=>g.id)),prepped=new Set(),prep=(d,id)=>{if(!prepped.has(d)){
      dropGone(d,id,gone,(c,l)=>this.picGone(c,l),clean);destsToIdx(d);prepped.add(d);
      /* a copied source's pages that no copy uses leave with their pool codes (RV36); copyPages takes each pool font whole */
      if(id!==base){const used=new Set(plan.filter(s=>s.p.src===id).map(s=>s.p.si)),pgs=d.getPages();for(let i=0;i<pgs.length;i++) if(!used.has(i)) this.picPage(pgs[i].node,d.context,true);}
    }};
    for(const id of ids){
      const list=plan.filter(s=>s.kind==='copy'&&s.p.src===id);
      if(!list.length) continue;
      const d=docs.get(id);prep(d,id);
      (await doc.copyPages(d,list.map(s=>s.p.si))).forEach((pg,k)=>{list[k].pg=pg;});
    }
    for(const s of plan){
      const p=s.p;
      if(s.kind==='base') s.pg=orig[p.si];
      else if(s.kind==='repeat'){/* each repeat gets its own copy, annotations included */
        const d=p.src===base?(this.again||=await this.open(App.sources.get(base))):docs.get(p.src);
        prep(d,p.src);s.pg=(await doc.copyPages(d,[p.si]))[0];
      }else if(!s.pg){s.pg=doc.addPage([p.w,p.h]);s.pg.setMediaBox(p.view[0],p.view[1],p.w,p.h);}
    }
    let yieldAt=performance.now();
    for(let i=0;i<plan.length;i++){
      const s=plan[i],p=s.p,pg=s.pg,v=p.view;
      /* the page is let breathe about every 60 ms, not every few pages: each wait lets the browser paint a long document's pages, which cost far more than the pages' work (a rotation-only save of 1,600 pages took 30 s) */
      if(i===0||performance.now()-yieldAt>60){status(`${this.label} page ${i+1} of ${plan.length}`);await sleep(0);yieldAt=performance.now();}
      pg.setRotation(degrees(rotOf(p)));
      if(p.crop){const c=p.crop;pg.setCropBox(v[0]+c.x,v[3]-c.y-c.h,c.w,c.h);}
      if(clean.js) pg.node.delete(pNm('AA'));
      let ras=null,skip=null;
      /* A page with images taken out keeps its own content when the images are found in it (streams.js); otherwise it's saved as a picture */
      const red=redOut(p).length>0,ink=CrInk.removed(p).length>0;/* ink: strokes of Chrome's pen the Eraser removed (crink.js) */
      /* a page's thumbnail and an editor's private copy of it show what was under a mark or in a picture taken out; viewers redo thumbnails */
      if(red||ink||p.hid?.length){pg.node.delete(pNm('Thumb'));pg.node.delete(pNm('PieceInfo'));}
      if(s.kind!=='raster'&&(p.hid?.length||red||ink||p.objs.some(o=>o.type==='patch'&&o.lines?.length))) skip=await this.inPlace(pg,p);
      if(s.kind==='raster'||((p.hid?.length||red||ink)&&!skip)){
        const page=await App.sources.get(p.src).pdf.getPage(p.si+1);
        let S=Math.min(200/72,Math.sqrt(16e6/(p.w*p.h))),fmt=null;
        if(red&&s.kind!=='raster'){const sc=await this.rasterScale(pg,p);if(sc){S=sc.S;fmt=sc.lossy?'jpg':'png';}}/* a scan keeps its own pixel size (streams.js) */
        ras=ungate(await paintPage(page,S,{p},p.hid,s.kind==='raster'?1:0));/* a plain canvas: the redactions and fields drawn on it below must not be dropped by the gate */
        if(fmt) ras._fmt=fmt;
        skip=new Set(p.objs.filter(o=>o.type==='patch'&&seeThrough(o,ras._covers)).map(o=>o.id));/* their text isn't in the picture */
        if(red){const RQ=[...redOut(p),...redOutLines(p)];fillQuads(ras.getContext('2d'),RQ,S);if(ras._over) fillQuads(ras._over.getContext('2d'),RQ,S);}/* redactions are burned into pictures */
        if(s.kind==='raster'){this.notes.locked++;await drawFields(ras.getContext('2d'),p,S);}/* what was typed into its fields goes into the picture */
        else{this.recordOut(pg);pg.node.set(pNm('Contents'),ctx.obj([]));pg.node.set(pNm('Resources'),ctx.obj({Font:{},XObject:{},ExtGState:{}}));this.notes.pictured++;if(red) this.notes.picRed++;else if(ink) this.notes.picInk++;/* one reason a page: redaction, then erased ink, then edited images */ /* the entries normalize() made, which it won't make again */}
      }
      const Z=await this.zones(pg,p,skip);
      await this.drawBelow(pg,p,ras,skip,Z);
      await this.hfDraw?.(pg,p);/* header and footer (pagetools.js) */
      await this.drawFront(pg,p,skip,Z);
      await this.wmAbove?.(pg,p);/* an Above watermark (watermark.js) */
      this.ocrDraw?.(pg,p);/* the invisible text of recognized pages (ocr.js) */
      if(ras){if(ras._over) ras._over.width=0;ras.width=0;}
    }
    /* pages left out of this file (Extract) that have redactions still record what those take out, as copies whose output is dropped, so a
       saved page that lists such a picture without drawing it loses it too */
    const extra=new Map();
    for(const p of App.pages){
      if(pages.includes(p)||p.src==null||!redOut(p).length||!App.sources.get(p.src)) continue;
      if(p.src!==base&&!docs.has(p.src)&&!extra.has(p.src)) extra.set(p.src,await this.open(App.sources.get(p.src)));/* kept for the rest of the loop */
      const d=p.src===base?(this.again||=await this.open(App.sources.get(base))):(docs.get(p.src)||extra.get(p.src));
      if(!d||p.si>=d.getPageCount()) continue;/* a source pdf-lib can't open is saved as pictures: nothing to record */
      const pg=(await doc.copyPages(d,[p.si]))[0],n0={...this.notes};
      try{if(!(await this.inPlace(pg,p,true))) this.recordOut(pg);}catch(e){console.warn('Folio: a left-out page could not be read for redaction',e);}
      this.notes=n0;
    }
    if(base!=null&&(gone.size||clean.annots||clean.files)) for(const pg of orig){/* the base document's gone annotations leave now, on every page of it (a page left out too), so the font scan no longer counts their appearances as drawing */
      const arr=pLook(ctx,pg.node.get(pNm('Annots')),PDFArray);
      if(!arr) continue;
      const all=arr.asArray(),isG=r=>r instanceof PDFRef&&gone.has(annKey(base,r)),go=all.filter(r=>annLeaves(ctx,r,isG,clean));
      if(!go.length) continue;
      this.picGone(ctx,go);
      pg.node.set(pNm('Annots'),ctx.obj(all.filter(r=>!go.includes(r))));
    }
    {/* the base document's pages that left (deleted, or left out of a partial save) give up the pool codes of their fonts, comments included (RV36) */
      const kept=new Set(plan.filter(s=>s.kind==='base').map(s=>s.pg.ref.tag));
      for(const pg of orig) if(!kept.has(pg.ref.tag)) this.picPage(pg.node,ctx,true);
    }
    this.dropGone(plan.map(s=>s.pg.node));/* pictures a redaction took out leave pages that only list them (streams.js) */
    /* A flat page tree in the new order */
    const pagesRef=cat.get(pNm('Pages')),root=pLook(ctx,pagesRef,PDFDict);
    root.set(pNm('Kids'),ctx.obj(plan.map(s=>s.pg.ref)));root.set(pNm('Count'),PDFNumber.of(plan.length));
    for(const k of ['Resources','MediaBox','CropBox','Rotate']) root.delete(pNm(k));
    for(const s of plan) s.pg.node.set(pNm('Parent'),pagesRef);
    const keep=new Set(plan.map(s=>s.pg.ref.tag)),outRef=key=>{const i=first.get(key);return i==null?null:plan[i].pg.ref;};
    const ref=r=>keep.has(r.tag)?r:origIdx.has(r.tag)?outRef(base+':'+origIdx.get(r.tag)):null;
    const names=base?namedDests(ctx,cat):null,annots=new Set();
    for(const s of plan){
      const src=s.p.src,num=n=>src!=null?outRef(src+':'+n):null;
      for(const r of fixAnnots(ctx,s.pg,{num,ref,names:s.kind==='base'?names:null,clean,isGone:s.kind==='base'&&gone.size?r=>r instanceof PDFRef&&gone.has(annKey(base,r)):null})) if(r instanceof PDFRef) annots.add(r.tag);
    }
    for(const s of plan) await this.comments(s.pg,s.p);/* after fixAnnots, so Remove hidden info leaves them alone */
    for(const s of plan) this.links?.(s.pg,s.p,plan);/* links you made (pagetools.js) */
    this.outRef=outRef;this.keep=keep;
    this.outPages=plan.map(s=>s.pg);/* the PDFPage objects in output order (doc.getPages() is stale after a build) */
    this.outFolio=plan.map(s=>s.p);/* the Folio page of each, for a stage's recognized words (v1.8.1 flatten) */
    await this.joinFields(plan,base,docs);/* before pruneFields, which drops widgets left on pages that aren't saved */
    if(base){
      if(plan.length!==orig.length||plan.some((s,i)=>s.kind!=='base'||s.p.si!==i)){await this.pageLabels(plan,ctx,cat);cat.delete(pNm('Threads'));for(const s of plan) s.pg.node.delete(pNm('B'));/* a bead leads to the thread's other pages */}
      if(orig.some(pg=>!keep.has(pg.ref.tag))){cat.delete(pNm('StructTreeRoot'));cat.delete(pNm('MarkInfo'));}
      pruneNames(ctx,cat,r=>keep.has(r.tag));
      const oa=cat.get(pNm('OpenAction')),oad=pLook(ctx,oa,PDFDict);
      const num=n=>outRef(base+':'+n),fixG=goToFixer(ctx,{num,ref,names});/* a page number in a destination is the base file's page */
      if(oad&&oad.has(pNm('S'))) eachAction(ctx,cat,'OpenAction',fixG);/* an action: its GoTos, /Next chain included */
      else{
        const D=oa&&destArr(ctx,oad?.get(pNm('D'))??oa,names),t=D?.get(0);
        if(t instanceof PDFRef&&!keep.has(t.tag)) cat.delete(pNm('OpenAction'));
        else if(t instanceof PDFNumber){/* a plain array's page number is the base file's page, like an action's */
          const to=num(t.asNumber());
          if(!to) cat.delete(pNm('OpenAction'));
          else cat.set(pNm('OpenAction'),ctx.obj([to,...D.asArray().slice(1)]));
        }
      }
      pruneFields(ctx,cat,annots,clean,fixG);
    }
    for(const s of plan) if(s.kind!=='base') s.pg.node.delete(pNm('B'));/* another file's /Threads never comes along */
    await sleep(0);/* once more before the finishing steps, whatever the page count (the first page yields too) */
    await this.fillFields();
    await this.newFields(plan);
    this.picOldDone(plan.map(s=>s.pg.node));/* a replaced field value's old pictures leave the pool fonts (F8) */
    this.twinsDone?.();/* bundled twins used by edits (pdffonts.js) */
    if(!cat.has(pNm('StructTreeRoot'))) this.noStruct(plan,ctx,cat);/* no tree: no key that points into one */
    else this.noStruct(plan.filter(s=>s.kind!=='base'),ctx,null);/* the base's tree stays: pages that aren't its own lose the keys that would index it */
    cleanDoc(ctx,cat,pastedBase);
    dropUsageRights(doc);
    writeOutline(doc,id=>plan.find(s=>s.p.id===id)?.pg.ref||null);
    writeInfo(doc,base?App.sources.get(base):null,pastedBase);
    await doc.flush();
    if(this.dl) for(const f of PdfWriter.after) await f.call(this,doc,this.dl);
    dedupeDoc(doc,dd0);
    sweepDoc(doc);
    return doc.save({useObjectStreams:true,updateFieldAppearances:false});
  }
}
PdfWriter.after=[];
/* The structure tree is gone: the pages' and annotations' keys into it go too, and MarkInfo (it says the file is tagged) */
PdfWriter.prototype.noStruct=function(plan,ctx,cat){
  if(cat) cat.delete(pNm('MarkInfo'));
  for(const s of plan) dropStructKeys(ctx,s.pg.node);
};
function dropStructKeys(ctx,node){
  const {PDFDict,PDFArray}=PDFLib;
  node.delete(pNm('StructParents'));
  for(const r of pLook(ctx,node.get(pNm('Annots')),PDFArray)?.asArray()||[]) pLook(ctx,r,PDFDict)?.delete(pNm('StructParent'));
}
/* /PageLabels for the saved order, from the labels each page had in its own file (PDF.js reads them); none when no label differs from its number */
PdfWriter.prototype.pageLabels=async function(plan,ctx,cat){
  const {PDFHexString,PDFNumber}=PDFLib;
  cat.delete(pNm('PageLabels'));
  try{
    const cache=new Map(),of=async id=>{if(!cache.has(id)){let L=null;try{L=await App.sources.get(id)?.pdf?.getPageLabels();}catch(e){}cache.set(id,L);}return cache.get(id);};
    const labels=[],bs=plan.find(s=>s.kind==='base')?.p.src;/* the base file */
    for(let i=0;i<plan.length;i++){
      const p=plan[i].p,L=p.src!=null?await of(p.src):null;
      /* null: no label of its own (pageLabelRuns carries the run on, or uses the position); the base file's own unlabelled pages, duplicates included, keep their position */
      labels.push(L?.[p.si]??((plan[i].kind==='base'||(p.src!=null&&p.src===bs))?String(i+1):null));
    }
    const runs=pageLabelRuns(labels);
    if(!runs.length) return;
    const nums=[];
    for(const e of runs){
      const d={};
      if(e.S) d.S=e.S;
      if(e.P) d.P=PDFHexString.fromText(e.P);
      if(e.St) d.St=PDFNumber.of(e.St);
      nums.push(PDFNumber.of(e.at),ctx.obj(d));
    }
    cat.set(pNm('PageLabels'),ctx.obj({Nums:nums}));
  }catch(e){console.warn('Folio: page labels',e);}
};

/* ===== Save PDF, Extract, Split ===== */
/* The sentences of a save's notes (n: pictured with picRed and picInk, locked, under, chars) */
function noteBits(n){
  const bits=[];
  const pr=n.picRed||0,pk=n.picInk||0,pim=(n.pictured||0)-pr-pk;
  if(pr) bits.push(pr===1?'a redacted page was saved as a picture':`${pr} redacted pages were saved as pictures`);
  if(pk) bits.push(pk===1?'a page with erased ink was saved as a picture':`${pk} pages with erased ink were saved as pictures`);
  if(pim>0) bits.push(pim===1?'a page with edited PDF images was saved as a picture':`${pim} pages with edited PDF images were saved as pictures`);
  if(n.locked) bits.push(n.locked===1?'a page from a protected file was saved as a picture':`${n.locked} pages from protected files were saved as pictures`);
  if(n.under) bits.push(n.under===1?'the original text under one text edit stays in the file':`the original text under ${n.under} text edits stays in the file`);
  if(n.chars) bits.push(`${plural(n.chars,'character')} the standard fonts can’t show became “?”`);
  if(n.math) bits.push(`${n.math} formula${n.math>1?'s were':' was'} saved as typed`);
  return bits;
}
const Out={
  busy:false,chg:0,/* chg counts the changes to the document (every 'dirty' event), so a download can tell whether it was edited while it was built */
  async build(pages,label){
    if(this.busy) return null;
    this.busy=true;Busy.start(label+'…');
    try{
      await pdfLib();
      const w=new PdfWriter(label);w.dl=this.dl||null;
      return {bytes:await w.build(pages),notes:w.notes};
    }catch(e){
      if(e?.quiet) return null;/* the code that threw has told the user (Stop while flattening) */
      console.error(e);
      toast(/writer/.test(e?.message||'')?e.message:`The PDF couldn’t be made. ${e?.message||''}`.trim(),{kind:'err'});
      return null;
    }finally{this.busy=false;Busy.end();}
  },
  report(n,what){
    const bits=noteBits(n);
    toast(bits.length?`${what}. Note: ${bits.join('; ')}.`:what,{ms:bits.length?9000:3400});
  },
  /* The note for a print or an export that carries no saved text, only the "?" count: a toast's text, or '' */
  charNote(chars,verb='became'){
    return chars?`${plural(chars,'character')} the standard fonts can’t show ${verb} “?”.`:'';
  },
  /* A signed file's signature can't stay valid in a copy: say so once per document, before the first download */
  async signedFirst(pages){
    const srcs=[...new Set(pages.map(p=>p.src))].map(id=>App.sources.get(id)).filter(s=>s&&!s.clipFrom&&!s.sigOk);
    let ask=false;
    /* the check parses each file with pdf-lib, which can take seconds: Busy keeps a tab switch or a close out meanwhile */
    if(srcs.some(s=>s.signed==null)){
      Busy.start('Checking signatures');
      try{for(const s of srcs) if(await sigSigned(s)) ask=true;}finally{Busy.end();}
    }else for(const s of srcs) if(await sigSigned(s)) ask=true;
    if(!ask) return true;
    const v=await Dialog.open({title:'This PDF is digitally signed',body:'Its signature can’t stay valid in a copy Folio writes: PDF viewers will show it as broken. Keep the original file if you need the signed version.',
      actions:[{label:'Cancel',value:false},{label:'Download',kind:'primary',value:true}]});
    if(v!==true) return false;
    for(const s of srcs) s.sigOk=true;
    return true;
  },
  /* Marks that aren't applied would leave the content in the file */
  async redactFirst(pages){
    if(Redact.marking){toast('Wait for the marks to be placed, then try again.');return false;}/* there are no marks to ask about yet */
    const n=pages.reduce((s,p)=>s+p.objs.filter(o=>o.type==='redact').length,0);
    if(!n) return true;
    const v=await Dialog.open({title:'Apply redactions first?',body:`${plural(n,'area')} ${n===1?'is':'are'} marked for redaction but not applied yet, so what’s under ${n===1?'it':'them'} would stay in the file.`,
      actions:[{label:'Cancel',value:null},{label:'Save without applying',value:'skip'},{label:'Apply redactions',value:'apply',kind:'primary'}]});
    if(v==='skip') return true;
    if(v!=='apply') return false;
    await Redact.apply();
    return !App.pages.some(p=>p.objs.some(o=>o.type==='redact'));
  },
  /* What the downloads build through (optimize.js replaces it to apply the Download options); o: {kind:'save'|'extract'|'split', ask} */
  async make(pages,label,o){return this.build(pages,label);},
  async save(o){
    if(!App.pages.length||this.busy) return;
    if(!(await this.redactFirst(App.pages))) return;
    if(!(await this.signedFirst(App.pages))) return;
    const c0=this.chg;/* an edit made while the file is built isn't in it: the unsaved mark stays then */
    const r=await this.make(App.pages,'Saving',{kind:'save',ask:!!o?.ask});
    if(!r) return;
    if(await Save.file(new Blob([r.bytes],{type:'application/pdf'}),baseName(App.docName)+'.pdf')){if(!r.notes?.flat&&this.chg===c0){App.dirty=false;bus.emit('dirty');}this.report(r.notes,'Saved');}
  },
  async extract(list){
    list=list||PageSel.acting();
    const idx=list.map(p=>App.pages.indexOf(p)).filter(i=>i>=0).sort((a,b)=>a-b);
    if(!idx.length||this.busy) return;
    const lab=rangeLabel(idx),one=idx.length===1,all=idx.length>=App.pages.length,del=h('input',{type:'checkbox',disabled:all||null});
    const ck=this.dlCheck?.(idx.map(i=>App.pages[i]));/* Download options: a line and Check size (optimize.js) */
    let ok=false,r=null,pages=null;
    try{
      ok=await Dialog.open({title:one?'Extract page':`Extract ${idx.length} pages`,
        body:h('div',null,h('p',{style:{margin:'0 0 12px'}},`${one?'Page':'Pages'} ${lab.replace(/-/g,'–')} will be saved as a new PDF.`),
          h('label','ff-chk',del,h('span',null,`Delete ${one?'it':'them'} from this document afterwards`)),...(ck?.body||[])),
        actions:[{label:'Cancel',value:false},...(ck?.actions||[]),{label:'Extract',kind:'primary',value:true}]});
      if(!ok||!(await this.redactFirst(idx.map(i=>App.pages[i])))) return;
      pages=idx.map(i=>App.pages[i]);/* redaction may have replaced the pages */
      if(!(await this.signedFirst(pages))) return;
      r=ck?.take()||await this.make(pages,'Extracting',{kind:'extract'});
    }finally{ck?.done();}
    if(!r||!(await Save.file(new Blob([r.bytes],{type:'application/pdf'}),`${baseName(App.docName)} ${one?'page':'pages'} ${lab}.pdf`))) return;
    this.report(r.notes,one?'Page extracted':'Pages extracted');
    if(del.checked&&!all) Pages.remove(pages);
  },
  async split(){
    const n=App.pages.length;
    if(this.busy) return;
    if(n<2){toast('Split needs at least two pages.');return;}
    const sel=PageSel.idx().filter(i=>i>0),st={mode:sel.length&&PageSel.ids.size>1?'at':'every',every:clamp(Prefs.get('splitEvery',1)|0,1,n-1)};
    const num=h('input',{class:'field',type:'number',min:'1',max:String(n-1),value:String(st.every),'aria-label':'Pages per file',style:{width:'96px'}});
    const row=h('label','fld',h('span',null,'Pages per file'),num),info=h('p',{class:'op-note','aria-live':'polite',style:{margin:'10px 0 2px'}});
    const act={label:'Split',kind:'primary',value:true},modes=seg([['every','Every few pages'],['at','At selected pages']],st.mode,m=>{st.mode=m;upd();});
    if(!sel.length){modes.lastChild.disabled=true;modes.lastChild.title='Select the pages where new files start, in Organize or the sidebar';}
    const ranges=()=>splitRanges(n,st.mode==='every'?Array.from({length:Math.ceil(n/st.every)},(_,k)=>k*st.every):sel);
    const upd=()=>{
      st.every=clamp(parseInt(num.value,10)||1,1,n);row.hidden=st.mode!=='every';
      const R=ranges(),list=R.slice(0,5).map(([a,b])=>a===b?`page ${a+1}`:`pages ${a+1}–${b+1}`).join(', ')+(R.length>5?', …':'');
      info.textContent=R.length<2?'That makes just one file.':`Makes ${R.length} files: ${list}.`;
      if(act._btn) act._btn.disabled=R.length<2;
    };
    num.addEventListener('input',upd);
    const ok=await Dialog.open({title:'Split into several PDFs',body:h('div',null,modes,row,info,...(this.dlLine?[this.dlLine()]:[])),actions:[{label:'Cancel',value:false},act],init:upd});
    if(!ok) return;
    Prefs.set('splitEvery',st.every);
    const R=ranges();
    if(!(await this.redactFirst(App.pages))||!(await this.signedFirst(App.pages))) return;
    const r=await this.make(App.pages,'Splitting',{kind:'split'});
    const files=r&&await this.parts(r.bytes,R);
    if(files&&await Save.file(new Blob([zipStore(files)],{type:'application/zip'}),baseName(App.docName)+' split.zip')) this.report(r.notes,`Split into ${files.length} files`);
  },
  /* Parts are copied out of the whole saved document, so each source is read once */
  async parts(bytes,R){
    this.busy=true;Busy.start('Splitting…');
    try{
      const {PDFDocument}=PDFLib,full=await PDFDocument.load(bytes,{updateMetadata:false}),info=full.getInfoDict(),base=baseName(App.docName),out=[];
      destsToIdx(full);
      for(const [a,b] of R){
        const part=await PDFDocument.create({updateMetadata:false}),idx=[];
        for(let i=a;i<=b;i++) idx.push(i);
        const pgs=await part.copyPages(full,idx),refs=new Set(pgs.map(pg=>pg.ref.tag));
        pgs.forEach(pg=>{pg.node.delete(pNm('B'));dropStructKeys(part.context,pg.node);part.addPage(pg);});/* the part has no structure tree: no key into one *//* article threads would carry the other pages along */
        for(const pg of pgs) fixAnnots(part.context,pg,{num:k=>k>=a&&k<=b?pgs[k-a].ref:null,ref:x=>refs.has(x.tag)?x:null});
        partFields(full,part,pgs,a,b);
        const pi=part.getInfoDict();
        for(const [k,v] of info.entries()) pi.set(k,v);
        await part.flush();sweepDoc(part);
        out.push({name:`${base} ${a===b?'page '+(a+1):`pages ${a+1}-${b+1}`}.pdf`,data:await part.save({useObjectStreams:true})});
        status(`Splitting: file ${out.length} of ${R.length}`);await sleep(0);
      }
      return out;
    }catch(e){console.error(e);toast(`The PDF couldn’t be split. ${e?.message||''}`.trim(),{kind:'err'});return null;}
    finally{this.busy=false;Busy.end();}
  }
};
bus.on('dirty',()=>{Out.chg++;});

/* ===== Wiring ===== */
[
  {id:'save',label:'Save PDF',icon:'save',kbd:MOD+'S',on:()=>App.pages.length>0,run:()=>Out.save()},
  {id:'extract',label:'Extract',icon:'extract',on:()=>App.pages.length>0,run:()=>Out.extract()},
  {id:'split',label:'Split',icon:'split',on:()=>App.pages.length>1,run:()=>Out.split()}
].forEach(a=>Actions.add(a));
Keys.bind('mod+s',()=>{if(App.pages.length) Actions.run('save');},{inInput:true});
Object.assign(group('export'),{items:['save','|','extract','split'],note:'Page images, text and image export arrive in stage 4 part 6.'});
group('organize').items.push('|','extract','split');
