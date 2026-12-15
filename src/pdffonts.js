
/* ===== Stage 4 part 8: the PDF's own fonts for edited text =====
   PDF.js loads each embedded font as a FontFace named by its loadedName, and (with fontExtraProperties) gives its tables:
   the PDF's character codes to Unicode (toUnicode), to the glyphs in that FontFace (toFontChar), and widths. An edit of
   the PDF's text keeps its font (o.pf = {src, ln, bn}): it's shown with that FontFace, measured with the PDF's own
   widths, and saved with the file's own font resource, so nothing new is embedded and copying text still works. A
   character the font lacks (subset fonts hold only what the document used) falls back to the object's standard family,
   a cluster at a time (a cluster the font only partly has falls back whole). */

/* ===== PDF font tables (pure, unit-tested) ===== */
/* A font's characters: Unicode character → {c (the PDF's code), f (the glyph's character in PDF.js's FontFace), w (width
   per unit size)}; null for fonts that can't be reused (Type3, not embedded, vertical, CMaps other than Identity-H) */
/* Whether a composite font's CMap is Identity-H. PDF.js leaves its built-in Identity CMaps unnamed, so an unnamed CMap that
   maps nothing and has the one two-byte code space 0000–FFFF counts too (Chrome and Edge write all text in such fonts) */
function cmapIdH(cm){
  if(!cm||cm.vertical) return false;
  if(String(cm.name||'')==='Identity-H') return true;
  const R=cm.codespaceRanges,n=x=>Array.isArray(x)?x.length:0;
  return !cm.name&&!cm.useCMap&&!n(cm._map)&&Array.isArray(R)&&!n(R[0])&&n(R[1])===2&&R[1][0]===0&&R[1][1]===0xffff&&!n(R[2])&&!n(R[3]);
}
function pfMake(f){
  if(!f||f.isType3Font||f.missingFile||f.vertical||!f.toFontChar||!f.toUnicode||!f.loadedName) return null;
  if(f.composite&&!cmapIdH(f.cMap)) return null;
  const tu=f.toUnicode,fc=f.toFontChar,W=f.widths||{},dw=+f.defaultWidth||0,map=new Map(),T=tu._map||tu;
  const id=tu.firstChar!=null&&tu.lastChar!=null&&!tu._map;
  const codes=id?Array.from({length:Math.max(0,Math.min(65536,tu.lastChar-tu.firstChar+1))},(_,i)=>tu.firstChar+i):Object.keys(T).map(Number).filter(Number.isFinite);
  for(const c of codes){
    const u=id?String.fromCharCode(c):T[c];
    if(typeof u!=='string'||[...u].length!==1||map.has(u)) continue;
    const g=fc[c],w=f.composite?+(W[c]??dw):+W[c];
    if(!(g>=0)||!(w>0)) continue;/* a simple font's real glyphs have widths; PDF.js fills toUnicode for every code from the encoding */
    map.set(u,{c,f:String.fromCodePoint(g),w:w/1000});
  }
  if(map.size<2) return null;
  const bn=String(f.name||''),nm=bn.replace(/^[A-Z]{6}\+/,'').replace(/(PS)?MT$/,'').replace(/[-,_]+/g,' ').trim();
  return {ln:f.loadedName,bn,label:nm||'PDF font',map,two:!!f.composite,A:f.ascent>0&&f.ascent<2?f.ascent:null,D:f.descent<0&&f.descent>-1?-f.descent:null};
}
/* Whether the PDF font has every code point of a cluster g, and whether a twin T does: a partly covered cluster goes to
   the standard font whole, so it's never drawn in two fonts (the same test in txRuns, pfShow, pfWidth, pfCover and pfPick).
   A GFAST string goes through txRuns, pfShow and pfWidth a unit at a time with one map lookup, which equals these tests for
   a single BMP unit: a change to either test must change that fast path too (the unit row 'GFAST text gives the same runs' guards it) */
const pfHasCp=(I,g)=>{if(!I) return false;for(const ch of g) if(!I.map.has(ch)) return false;return true;};
/* pfHas and twHas are false for a cluster of a script that needs shaping or runs right to left: Folio writes glyphs one by one, so such text is a picture (v1.4.1);
   pfHasCp is the raw test, for how much of a text the font has (pfCover, adopting a font) */
const pfHas=(I,g)=>pfHasCp(I,g)&&!picShaped(g);
const twHas=(T,g)=>{if(!T) return false;for(const ch of g) if(T.t.map.get(ch.codePointAt(0))==null) return false;return !picShaped(g);};
/* What a string shows in PDF.js's FontFace: the font's glyph characters for the clusters it has, other clusters as they are (for the standard family) */
const pfShow=(I,s)=>{
  let t='';
  if(GFAST.test(s)){for(const g of s){const e=I&&I.map.get(g);t+=e?e.f:g;}return t;}
  /* by unit (v1.4.1): the PDF font's glyph characters only in text units; a picture's string and a gap are shown as typed, so no glyph character (a left-to-right one) sits inside a right-to-left stretch */
  for(const u of picUnits(s,g=>pfHas(I,g)||stdCluster(g)!==null)){
    if(u.k!=='text') t+=u.d;
    else for(const g of graphemes(u.s)){if(pfHas(I,g)){for(const ch of g) t+=I.map.get(ch).f;}else t+=g;}
  }
  return t;
};
/* A string's width: the PDF's widths for the clusters the font has, fb(g) for the others */
const pfWidth=(I,s,size,fb)=>{let w=0;const fast=GFAST.test(s);for(const g of fast?s:graphemes(s)){if(fast){const e=I&&I.map.get(g);w+=e?e.w*size:fb(g);}else if(pfHas(I,g)){for(const ch of g) w+=I.map.get(ch).w*size;}else w+=fb(g);}return w;};
/* How much of a string (spaces aside) the font has, in clusters, 0 to 1 */
const pfCover=(I,s)=>{const C=graphemes(String(s)).filter(g=>/\S/.test(g));return C.length?C.filter(g=>pfHasCp(I,g)).length/C.length:1;};
/* A ToUnicode CMap's mappings: code → text (bfchar entries, and bfrange entries with one start or a list) */
function tuParse(src){
  const M=new Map(),hx=t=>parseInt(t,16),u16=t=>{let r='';for(let i=0;i+4<=t.length;i+=4) r+=String.fromCharCode(hx(t.slice(i,i+4)));return r;};
  for(const B of String(src).matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) for(const m of B[1].matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]*)>/g)) M.set(hx(m[1]),u16(m[2]));
  for(const B of String(src).matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) for(const m of B[1].matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*(?:<([0-9a-fA-F]+)>|\[([^\]]*)\])/g)){
    const a=hx(m[1]),b=hx(m[2]);
    if(!(b>=a)||b-a>0xffff) continue;
    if(m[3]!=null){const head=u16(m[3].slice(0,-4)),last=hx(m[3].slice(-4));for(let c=a;c<=b;c++) M.set(c,head+String.fromCharCode(last+c-a));}
    else [...m[4].matchAll(/<([0-9a-fA-F]*)>/g)].forEach((d,i)=>{if(a+i<=b) M.set(a+i,u16(d[1]));});
  }
  return M;
}
/* Which of several font resources (sharing one base font name) shows text s as font I's codes: each candidate is
   {T (its ToUnicode, or null when it has none), own (the text operation's own font)}. A candidate whose ToUnicode maps
   a code s needs to other text, or lacks it, can't (another subset of the font); checked ones come first, then the
   operation's own. The index of the best, or -1. */
function pfPick(I,s,C){
  const need=[...new Set(graphemes(String(s||'')).filter(g=>pfHas(I,g)).flatMap(g=>[...g]))];/* the code points of the clusters the font has; a partly covered cluster goes to the standard font */
  let best=-1,bs=-1;
  C.forEach((c,i)=>{
    if(c.T&&!need.every(ch=>c.T.get(I.map.get(ch).c)===ch)) return;
    const sc=(c.T?2:0)+(c.own?1:0);
    if(sc>bs){bs=sc;best=i;}
  });
  return best;
}
/* A TrueType file's tables: units per em, bounding box, ascent, descent, cap height, italic angle, glyph advances and
   its Unicode map (cmap format 4 or 12) */
function ttfParse(b){
  const dv=new DataView(b.buffer,b.byteOffset,b.byteLength),u16=o=>dv.getUint16(o),i16=o=>dv.getInt16(o),u32=o=>dv.getUint32(o),T={};
  for(let k=0;k<u16(4);k++){const o=12+16*k;T[String.fromCharCode(b[o],b[o+1],b[o+2],b[o+3])]={o:u32(o+8),l:u32(o+12)};}
  const hd=T.head.o,hh=T.hhea.o,ng=u16(T.maxp.o+4),nhm=u16(hh+34),hm=T.hmtx.o,adv=new Uint16Array(ng),map=new Map();
  for(let g=0,w=0;g<ng;g++){if(g<nhm) w=u16(hm+4*g);adv[g]=w;}
  const cm=T.cmap.o;
  let sub=-1,fmt=0;
  for(let k=0;k<u16(cm+2);k++){const pid=u16(cm+4+8*k),eid=u16(cm+6+8*k),at=cm+u32(cm+8+8*k),f=u16(at);if(pid===3&&eid===10&&f===12){sub=at;fmt=12;break;}if(f===4&&(pid===3&&eid===1||pid===0)&&fmt!==4){sub=at;fmt=4;}}
  if(fmt===4){
    const n2=u16(sub+6),E=sub+14,S=E+n2+2,D=S+n2,R=D+n2;
    for(let s=0;s<n2/2;s++){
      const e=u16(E+2*s),st=u16(S+2*s),d=i16(D+2*s),ro=u16(R+2*s);
      for(let c=st;c<=e&&c<0xffff;c++){const g0=ro?u16(R+2*s+ro+2*(c-st)):c;if(ro&&!g0) continue;const g=(g0+d)&0xffff;if(g) map.set(c,g);}
    }
  }else if(fmt===12) for(let k=0;k<u32(sub+12);k++){const o=sub+16+12*k,s=u32(o),e=u32(o+4),g=u32(o+8);for(let c=s;c<=e;c++) map.set(c,g+c-s);}
  const os=T['OS/2'];
  return {upm:u16(hd+18),bbox:[i16(hd+36),i16(hd+38),i16(hd+40),i16(hd+42)],asc:i16(hh+4),desc:i16(hh+6),cap:os&&os.l>=90?i16(os.o+88):Math.round(i16(hh+4)*0.7),
    ital:T.post?dv.getInt32(T.post.o+4)/65536:0,adv,map,ng};
}
/* A line as runs by font, a cluster at a time (a GFAST string, whose every unit is its own cluster, goes through unit by unit): 'own' (the PDF font I, when it has every code point of the cluster), 'twin'
   (the bundled twin T, likewise), 'std' (a standard font, width std(g) of the whole cluster); widths for size */
function txRuns(s,size,I,T,std){
  const out=[];
  const fast=GFAST.test(s);/* every unit its own cluster: iterate the string, one map lookup per unit */
  for(const g of fast?s:graphemes(s)){
    let k='std',w;
    if(fast){
      const e=I&&I.map.get(g),ti=T?T.t.map.get(g.charCodeAt(0)):null;
      if(e){k='own';w=e.w*size;}
      else if(ti!=null){k='twin';w=T.t.adv[ti]/T.t.upm*size;}
      else w=std(g);
    }
    else if(pfHas(I,g)){k='own';w=0;for(const ch of g) w+=I.map.get(ch).w*size;}
    else if(twHas(T,g)){k='twin';w=0;for(const ch of g) w+=T.t.adv[T.t.map.get(ch.codePointAt(0))]/T.t.upm*size;}
    else w=std(g);
    const r=out[out.length-1];
    if(r&&r.k===k){r.s+=g;r.w+=w;}else out.push({k,s:g,w});
  }
  return out;
}
/* ===== end of PDF font tables ===== */

const PdfFonts={
  cache:new Map(),
  /* From PDF.js's shared objects, which hold a font once a page using it has rendered */
  load(src,ln,page){
    const k=src+'|'+ln;
    if(this.cache.has(k)) return this.cache.get(k);
    let I=null;
    try{if(ln&&page?.commonObjs?.has(ln)) I=pfMake(page.commonObjs.get(ln));}catch(e){}
    if(I){I.tw=twinFor(I.bn);this.cache.set(k,I);}
    return I;
  },
  of(o){return o?.pf?this.cache.get(o.pf.src+'|'+o.pf.ln)||null:null;},
  /* The PDF font an object is shown and saved in: of(o), except null when its text holds a character of a script that needs shaping or runs right to left that the font has
     (v1.4.1): PDF.js's rebuilt font has no shaping tables, so such text is a picture in the twin or standard family instead. o.pf stays, so the font comes back when that text goes. */
  use(o){
    const I=this.of(o),t=I&&o.text!=null?String(o.text):'';
    if(!I||!/[\u0590-\uFFFF\u{10000}-\u{10FFFF}]/u.test(t)) return I;
    const M=this.uc||(this.uc=new Map()),k=I.ln+'|'+t;
    let v=M.get(k);
    if(v===undefined){
      v=true;
      for(const ch of t) if(I.map.has(ch)&&picShaped(ch)){v=false;break;}
      if(M.size>500) M.clear();
      M.set(k,v);
    }
    return v?I:null;
  },
  /* fontOf for an object in a PDF font or a twin: the PDF FontFace, then the twin, then the object's standard family */
  face(o){
    const I=this.use(o),tk0=o.pf&&o.tw?o.tw:I?I.tw:this.of(o)?this.of(o).tw:o.tw,tk=tk0&&TWINS[tk0]?tk0:null;/* a user font that isn't loaded (removed, or not yet) counts as none: the standard family stands in */
    if(!I&&!tk) return null;
    const T=tk&&Twin.get(tk,!!o.bold,!!o.italic),fb=FONTS[o.font]||FONTS.sans,key=(o.font||'sans')+'|'+(I?I.ln:'')+'|'+(T?T.k+T.st:''),M=this.faces||(this.faces=new Map());
    let F=M.get(key);
    if(F) return F;
    let A=I?I.A:T?T.t.asc/T.t.upm:null,D=I?I.D:T?-T.t.desc/T.t.upm:null;
    /* the ascent and descent the browser lays a FontFace's lines out with, so the baseline lands where the layout puts it */
    if(I) try{const c=this.cv||(this.cv=document.createElement('canvas').getContext('2d'));c.font=`100px "${I.ln}"`;const m=c.measureText(pfShow(I,'H'));if(m.fontBoundingBoxAscent>0&&m.fontBoundingBoxDescent>=0){A=m.fontBoundingBoxAscent/100;D=m.fontBoundingBoxDescent/100;}}catch(e){}
    F={label:I?I.label:TWINS[tk].name,css:`${I?`"${I.ln}", `:''}${tk?TWINS[tk].css+', ':''}${fb.css}`,A:A??fb.A,D:D??fb.D};
    M.set(key,F);
    return F;
  },
  twinOf(o){const k=o?.pf?o.tw||this.of(o)?.tw:o?.tw;return k?Twin.get(k,!!o.bold,!!o.italic):null;},
  /* Width in a PDF font and its twin; std(g) for the clusters neither font has in full (a whole cluster, never part of one); null when the object has neither */
  width(o,str,std){
    const I=this.use(o),T=this.twinOf(o);
    if(!I&&!T) return null;
    const tot=s=>txRuns(s,o.size,I,T,std).reduce((a,r)=>a+r.w,0);
    if(GFAST.test(str)) return tot(str);
    /* by unit (v1.4.1): text units in the fonts' widths, pictures and gaps as typed (what the screen draws and the file's picture holds) */
    let w=0;
    for(const u of picUnits(str,hasFor(I,T))) w+=u.k==='text'?tot(u.s):Measure.raw(u.d,o);
    return w;
  },
  /* A text object takes the PDF's font when the font has nearly all of its characters, or when the twin fills the gaps;
     a Calibri or Cambria that can't be used (not embedded) gets its twin */
  adopt(o,src,ln,page){
    const I=src!=null&&ln?this.load(src,ln,page):null;
    delete o.pf;delete o.tw;
    if(I&&(I.tw||pfCover(I,o.text||'')>=0.9)){o.pf={src,ln,bn:I.bn};return;}
    let n='';
    try{if(ln&&page?.commonObjs?.has(ln)) n=String(page.commonObjs.get(ln)?.name||'');}catch(e){}
    const k=twinFor(n);
    if(k) o.tw=k;
  }
};
/* The bundled twins (twins.js), each style parsed once and registered as a FontFace named 'Folio Carlito' and so on */
const TWINS={carlito:{name:'Carlito',like:/calibri|carlito/i,css:'"Folio Carlito"'},caladea:{name:'Caladea',like:/cambria|caladea/i,css:'"Folio Caladea"'}};
/* the user's own fonts (fonts.js) come first, then the bundled twins */
const twinFor=n=>{const u=typeof UserFonts!=='undefined'?UserFonts.keyFor(n):null;if(u) return u;for(const [k,t] of Object.entries(TWINS)) if(t.like.test(String(n||''))) return k;return null;};
const Twin={
  faces:new Map(),
  get(k,bold,italic){
    if(!TWINS[k]) return null;
    const st=(bold?'b':'')+(italic?'i':'')||'r',key=k+st;
    if(this.faces.has(key)) return this.faces.get(key);
    let F=null;
    try{
      const U=TWINS[k]?.user&&typeof UserFonts!=='undefined'?UserFonts.bytes(k,st):null,b64=!U&&typeof TWIN_DATA!=='undefined'&&TWIN_DATA[k]?.[st];
      if(U){
        F={k,st,bytes:U.bytes,t:ttfParse(U.bytes),name:U.ps||TWINS[k].name.replace(/\s+/g,'')};
        /* PostScript (CFF) outlines: embedded as CIDFontType0; a CID-keyed font's codes are CIDs, not glyph ids */
        if(U.outline==='cff'||sfTag(U.bytes,0)==='OTTO'){
          F.cff=true;
          /* a CID-keyed font whose CIDs differ from its glyph ids is embedded with an identity charset (codes are glyph ids); if that can't be written, its codes stay CIDs */
          const T=sfTables(U.bytes),cc=cffCids(T['CFF ']);
          if(cc&&cc.some((c,g)=>c!==g)){
            const id=cffIdentity(T['CFF ']);
            if(id&&id!==T['CFF ']){T['CFF ']=id;F.emb=sfBuild(T,0x4F54544F);}
            else{F.cid=cc;F.gid=new Map();cc.forEach((c,g)=>F.gid.set(c,g));}
          }
        }
        try{const ff=new FontFace(TWINS[k].face,U.bytes,{weight:U.st.includes('b')?'700':'400',style:U.st.includes('i')?'italic':'normal'});document.fonts.add(ff);ff.load().catch(()=>{});}catch(e){}
      }else if(b64){
        const bin=atob(b64),bytes=new Uint8Array(bin.length);
        for(let i=0;i<bin.length;i++) bytes[i]=bin.charCodeAt(i);
        F={k,st,bytes,t:ttfParse(bytes),name:TWINS[k].name+({r:'',b:'-Bold',i:'-Italic',bi:'-BoldItalic'})[st]};
        try{const ff=new FontFace('Folio '+TWINS[k].name,bytes,{weight:bold?'700':'400',style:italic?'italic':'normal'});document.fonts.add(ff);ff.load().catch(()=>{});}catch(e){}
      }
    }catch(e){console.warn('Folio: twin font',e);F=null;}
    this.faces.set(key,F);
    return F;
  }
};
const fontChoices=o=>[...(PdfFonts.face(o)?[['pdf',PdfFonts.face(o).label]]:[]),...Object.entries(FONTS).map(([k,f])=>[k,f.label])];
bus.on('reset',()=>PdfFonts.cache.clear());

/* Saving: the file's own font resource for a PDF font, found by its base font name on the page being written. Files
   can hold several subsets under one name (Chrome writes one per part of a page), so the one that has the characters s
   needs is used (pfPick), preferring own, the name of the font of the text operation an edit is written into. */
PageOps.prototype.pdfFont=function(I,s,own){
  const {PDFDict,PDFRef}=PDFLib,ctx=this.w.doc.context,res=pLook(ctx,this.pg.node.get(pNm('Resources')),PDFDict),F=res&&pLook(ctx,res.get(pNm('Font')),PDFDict),C=[];
  for(const [k,r] of F?F.entries():[]){const d=pLook(ctx,r,PDFDict);if(d&&r instanceof PDFRef&&pName(d.get(pNm('BaseFont')))===I.bn) C.push({r,T:this.w.toUni(r,d),own:own!=null&&k.decodeText()===String(own)});}
  const i=pfPick(I,s,C);
  return i<0?null:this.res('f',C[i].r,()=>this.R.font(C[i].r));
};
/* A font's ToUnicode mappings (tuParse), read once per file; null when it has none */
PdfWriter.prototype.toUni=function(r,d){
  const M=this.tus||(this.tus=new Map());
  if(M.has(r.tag)) return M.get(r.tag);
  let T=null;
  try{
    const {PDFRawStream,decodePDFRawStream}=PDFLib,st=pLook(this.doc.context,d.get(pNm('ToUnicode')));
    if(st instanceof PDFRawStream) T=tuParse(latin1(decodePDFRawStream(st).decode()));
    else if(st?.getContents) T=tuParse(latin1(st.getContents()));
  }catch(e){T=null;}
  if(T&&!T.size) T=null;
  M.set(r.tag,T);
  return T;
};
/* One run of a line: PDF-font codes, twin glyph ids (2 bytes), standard-font text, a picture (the codes of a Type3 pool, v1.4.1) or a gap (a standard-font
   space: the next run has its own Tm). c: {I, pr (PDF font resource), T, f (standard font), fs, st}. With c.st ({cur}) a Tf that repeats the font in
   force is left out; without it every run writes its Tf. */
PageOps.prototype.runShow=function(r,c){
  const tf=nm=>{const op=`${nm} ${nf(c.fs)} Tf`;if(c.st){if(c.st.cur===op) return '';c.st.cur=op;}return op+' ';};
  if(r.k==='own') return `${tf(c.pr)}<${[...r.s].map(ch=>c.I.map.get(ch).c.toString(16).padStart(c.I.two?4:2,'0')).join('')}> Tj\n`;
  if(r.k==='twin'){
    const E=this.w.twinFont(c.T),nm=this.res('f',E.ref,()=>this.R.font(E.ref));
    let hx='';
    for(const ch of r.s){const g=c.T.t.map.get(ch.codePointAt(0)),code=c.T.cid?c.T.cid[g]??g:g;E.used.set(code,ch);hx+=code.toString(16).padStart(4,'0');}
    return `${tf(nm)}<${hx}> Tj\n`;
  }
  if(r.k==='pic'){
    let s='',pool=null;
    for(const g of r.gl){
      if(g.ref!==pool){/* a unit's glyphs share a pool; a Tf per pool if they ever don't */
        if(pool!==null) s+='> Tj ';
        const nm=this.res('f',g.ref,()=>this.R.font(g.ref));
        /* a picture that starts with a mark is glued to the text before it by PDF.js unless a font change comes first (Q4c) */
        let sw='';
        if(g.markLed&&pool===null&&c.st&&c.st.cur===`${nm} ${nf(c.fs)} Tf`){sw=`${this.font(c.f)} ${nf(c.fs)} Tf `;c.st.cur=null;}
        s+=sw+tf(nm)+'<';pool=g.ref;
      }
      s+=g.code.toString(16).padStart(2,'0');
    }
    return s+'> Tj\n';
  }
  if(r.k==='gap'){
    r.out=' ';
    /* an inline edit has no Tm to place the next run by: the space is shown with a TJ offset that makes its advance the gap's width */
    if(c.rel) return `${tf(this.font(c.f))}[${c.f.encodeText(' ').toString()} ${nf((c.f.widthOfTextAtSize(' ',c.fs)-r.w)/c.fs*1000)}] TJ\n`;
    return `${tf(this.font(c.f))}${c.f.encodeText(' ').toString()} Tj\n`;
  }
  const t=this.w.clean(c.f,r.s);
  r.out=t;/* what was written, so inline's advance is the PDF's */
  return t?`${tf(this.font(c.f))}${c.f.encodeText(t).toString()} Tj\n`:'';
};
/* An edit written into the text operation it replaces, so viewers read (and copy) it with its line: the new characters
   in the operation's size and spacing, switching fonts as needed and leaving the operation's font as it was. rec from csText. */
PageOps.prototype.inline=async function(o,rec){
  /* a picture can't be invisible or stroked: the edit is written as a separate object then */
  if(rec.tr) return null;
  const I0=PdfFonts.use(o),pr=I0&&this.pdfFont(I0,o.text,rec.fn),I=pr?I0:null,T=PdfFonts.twinOf(o),f=await this.w.font(o),fs=rec.fs,th=rec.th,tc=rec.tc||0,tw=rec.tw||0;
  const M=await mixedRuns(String(o.text||''),{w:this.w,o,f,size:fs,I,T,kern:'none'}),c={I,pr,T,f,fs,st:{cur:null},rel:true};
  let ops='',adv=0;
  for(const r of M.runs){
    const t=this.runShow(r,c);
    if(!t) continue;
    ops+=t;
    /* a run's advance: its width plus Tc per code (a picture's tail included) and Tw for each one-byte space */
    const n=r.k==='pic'?r.gl.length:r.k==='gap'?1:[...(r.k==='std'?r.out||'':r.s)].length,sp=r.k==='gap'||r.k==='std'?[...(r.k==='std'?r.out||'':' ')].filter(ch=>ch===' ').length:r.k==='own'&&!I.two?[...r.s].filter(ch=>ch===' ').length:0;
    adv+=(r.w+tc*n+tw*sp)*th;
  }
  return {ops:ops+`${csName(rec.fn)} ${nf(fs)} Tf`,adv};
};
/* The twins a saved file uses: Type0 fonts (Identity-H, glyph ids as codes) with the twin's TrueType file, the widths and a
   ToUnicode map of the glyphs used, so their text copies */
PdfWriter.prototype.twinFont=function(T){
  const k=T.k+T.st,M=this.twins||(this.twins=new Map());
  if(!M.has(k)) M.set(k,{T,ref:this.doc.context.nextRef(),used:new Map()});
  return M.get(k);
};
PdfWriter.prototype.twinsDone=function(){
  const {PDFString}=PDFLib,ctx=this.doc.context,u16=s=>[...s].map(ch=>{const c=ch.codePointAt(0);return c>0xffff?[0xd800+((c-0x10000)>>10),0xdc00+((c-0x10000)&1023)]:[c];}).flat().map(n=>n.toString(16).padStart(4,'0')).join('');
  for(const E of this.twins?.values()||[]){
    const t=E.T.t,k=1000/t.upm,G=[...E.used.keys()].sort((a,b)=>a-b),W=[];
    for(const g of G) W.push(g,[Math.round(t.adv[E.T.gid?E.T.gid.get(g)??g:g]*k)]);
    const ff=ctx.register(ctx.flateStream(E.T.emb||E.T.bytes,E.T.cff?{Subtype:'OpenType'}:{Length1:E.T.bytes.length}));
    const fd=ctx.register(ctx.obj({Type:'FontDescriptor',FontName:E.T.name,Flags:32+(E.T.st.includes('i')?64:0),FontBBox:t.bbox.map(v=>Math.round(v*k)),ItalicAngle:t.ital,
      Ascent:Math.round(t.asc*k),Descent:Math.round(t.desc*k),CapHeight:Math.round(t.cap*k),StemV:E.T.st.includes('b')?120:80,[E.T.cff?'FontFile3':'FontFile2']:ff}));
    const cid=ctx.register(ctx.obj({Type:'Font',Subtype:E.T.cff?'CIDFontType0':'CIDFontType2',BaseFont:E.T.name,CIDSystemInfo:{Registry:PDFString.of('Adobe'),Ordering:PDFString.of('Identity'),Supplement:0},FontDescriptor:fd,DW:1000,W,...(E.T.cff?{}:{CIDToGIDMap:'Identity'})}));
    let cm='/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n/CMapName /Adobe-Identity-UCS def\n/CMapType 2 def\n1 begincodespacerange\n<0000> <FFFF>\nendcodespacerange\n';
    for(let i=0;i<G.length;i+=100){const B=G.slice(i,i+100);cm+=`${B.length} beginbfchar\n`+B.map(g=>`<${g.toString(16).padStart(4,'0')}> <${u16(E.used.get(g))}>`).join('\n')+'\nendbfchar\n';}
    cm+='endcmap\nCMapName currentdict /CMap defineresource pop\nend\nend\n';
    ctx.assign(E.ref,ctx.obj({Type:'Font',Subtype:'Type0',BaseFont:E.T.name,Encoding:'Identity-H',DescendantFonts:[cid],ToUnicode:ctx.register(ctx.flateStream(cm))}));
  }
};
