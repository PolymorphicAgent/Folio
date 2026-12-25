
/* ===== Stage 4 part 4: form fields in saved PDFs =====
   The PDF's own fields keep their form and get the values typed into them. Fields on pages from other files and on
   repeated pages join the saved file's form (a field of another file with a taken name is renamed name_2). Fields made
   in Folio become real fields. Appearances are drawn as Folio shows them, so every viewer agrees. */

/* ===== Field appearance math (pure, unit-tested) ===== */
const cmykRgb=(c,m,y,k)=>[1-Math.min(1,c+k),1-Math.min(1,m+k),1-Math.min(1,y+k)];
/* Color components (gray, RGB or CMYK) as RGB, or null for none */
function compsRgb(a){a=(a||[]).map(Number);return a.length===1?[a[0],a[0],a[0]]:a.length===3?a:a.length===4?cmykRgb(...a):null;}
/* A default appearance string (DA): font resource name, size (0 = auto) and text color */
function parseDA(da){
  const s=String(da||''),f=s.match(/\/([^\s\/<>\[\]()]+)\s+(-?[\d.]+)\s+Tf/),N='(-?[\\d.]+)\\s+';
  const out={font:f?f[1]:'Helv',size:f?Math.max(0,+f[2]||0):0,color:[0,0,0]};
  let m;
  if((m=s.match(new RegExp(N+N+N+N+'k\\b')))) out.color=cmykRgb(+m[1],+m[2],+m[3],+m[4]);
  else if((m=s.match(new RegExp(N+N+N+'rg\\b')))) out.color=[+m[1],+m[2],+m[3]];
  else if((m=s.match(new RegExp(N+'g\\b')))) out.color=[+m[1],+m[1],+m[1]];
  return out;
}
/* The standard family nearest a field's font, from its resource and base font names (as on screen, ffam) */
function fieldFamily(...names){
  const s=names.filter(Boolean).join(' ');
  return /cour|mono/i.test(s)?'mono':/sans|helv|arial/i.test(s)?'sans':/tiro|times|serif|roman|georgia|garamond|cambria|minion/i.test(s)?'serif':'sans';
}
/* An appearance's /Matrix for a widget turned r degrees counterclockwise (MK /R): its w×h box lands at the origin */
function apMatrix(r,w,h){
  const a=((Math.round((r||0)/90)%4)+4)%4,c=[1,0,-1,0][a],s=[0,1,0,-1][a],xs=[0,c*w,-s*h,c*w-s*h],ys=[0,s*w,c*h,s*w+c*h];
  return [c,s,-s,c,-Math.min(...xs)+0,-Math.min(...ys)+0];
}
/* A field object's widget: its rotation in quarter turns as MK /R (counterclockwise) and its Rect in PDF space */
function widgetBox(o,view){
  const q=((Math.round((o.rot||0)/90)%4)+4)%4,cx=o.x+o.w/2,cy=o.y+o.h/2,W=q%2?o.h:o.w,H=q%2?o.w:o.h;
  return {R:(4-q)%4*90,rect:[cx-W/2+view[0],view[3]-cy-H/2,cx+W/2+view[0],view[3]-cy+H/2]};
}
/* Font size for a value: the field's own, or for auto (0) as large as fits, up to 12 pt (as on screen, fieldSize). w1 = the value's width at size 1 */
function apSize(size,multi,w,h,w1){
  if(size>0) return size;
  if(multi) return Math.min(10,Math.max(4,h*0.4));
  let z=Math.min(12,Math.max(4,h*0.72));
  if(w1>0&&w1*z>w-4) z=Math.max(4,(w-4)/w1);
  return z;
}
/* The lines of a multi-line value that fit width: breaks at spaces, and anywhere inside words too long for a line */
function wrapField(text,width,wOf){
  const out=[];
  for(const para of String(text??'').split(/\r\n|\r|\n/)){
    let line='';
    const put=tk=>{
      if(line&&wOf((line+tk).trimEnd())>width){out.push(line.trimEnd());line='';}
      if(!line&&wOf(tk.trimEnd())>width){for(const ch of graphemes(tk)){if(line&&wOf((line+ch).trimEnd())>width){out.push(line);line='';}line+=ch;}return;}
      line+=tk;
    };
    const tks=[];
    if(GFAST.test(para)) for(const tk of para.match(/\S+\s*|\s+/g)||[]) tks.push(tk);
    else{/* a token that starts inside a cluster (a space and its mark or skin tone) stays with the one before */
      const B=new Set(graphemeBounds(para)),rx=/\S+\s*|\s+/g;
      let m;
      while((m=rx.exec(para))){if(tks.length&&!B.has(m.index)) tks[tks.length-1]+=m[0];else tks.push(m[0]);}
    }
    for(const tk of tks) put(tk);
    out.push(line.trimEnd());
  }
  return out;
}
/* Baseline below the middle of a 1.15 line box, per em (Arimo, Tinos and Cousine, the fonts on screen) */
const FIELD_BASE={sans:0.345,serif:0.338,mono:0.267};
/* Where a value's lines go in a w×h field (y up, baselines): padding 2 and line height 1.15 as on screen. One line is
   centered vertically, several start at the top, and comb fields put one character in each cell. wOf(s) = width at size 1.
   o: {w, h, bw (drawn border), size, align (0 left, 1 center, 2 right), multi, comb, max, fam} */
function fieldLines(t,o,wOf){
  t=String(t??'');
  const pad=Math.max(2,(o.bw||0)+1),comb=o.comb&&o.max>0&&!o.multi,z=apSize(o.size||0,o.multi,o.w,o.h,o.multi||comb?0:wOf(t));
  const b=FIELD_BASE[o.fam]??FIELD_BASE.sans,lh=1.15*z,out=[],al=o.align===1?0.5:o.align===2?1:0,xOf=s=>{const tw=wOf(s)*z;return o.align===1?(o.w-tw)/2:o.align===2?o.w-pad-tw:pad;};
  if(comb){const cell=o.w/o.max,y=o.h/2-b*z;graphemes(t).slice(0,o.max).forEach((ch,i)=>out.push({s:ch,x:i*cell+(cell-wOf(ch)*z)/2,y,lw:wOf(ch)*z,a:0.5}));}
  else if(o.multi) wrapField(t,o.w-2*pad,s=>wOf(s)*z).forEach((s,i)=>out.push({s,x:xOf(s),y:o.h-pad-lh/2-b*z-i*lh,lw:wOf(s)*z,a:al}));
  else out.push({s:t,x:xOf(t),y:o.h/2-b*z,lw:wOf(t)*z,a:al});
  return {size:z,lines:out};
}
/* Where a line goes when it is written w wide instead of the l.lw it was laid out with: center and right keep their anchor (l.a: 0 left, 0.5 center, 1 right) */
function fieldX(l,w){return !l.a?l.x:l.x+(l.lw-w)*l.a;}
/* ===== end of field appearance math ===== */

/* Form trees: a field's inherited entries, its full name, and the terminal fields under a node */
const fDict=(ctx,r)=>pLook(ctx,r,PDFLib.PDFDict);
function fInh(ctx,d,k){for(let i=0;d&&i<32;i++){const v=d.get(pNm(k));if(v!==undefined) return ctx.lookup(v);d=fDict(ctx,d.get(pNm('Parent')));}return undefined;}
function fName(ctx,d){const L=[];for(let i=0;d&&i<32;i++){const t=d.get(pNm('T'));if(t!==undefined) L.unshift(pTxt(ctx.lookup(t)));d=fDict(ctx,d.get(pNm('Parent')));}return L.join('.');}
/* [{name, d (the field), ref, w (its widgets' refs)}]; a field without kids is merged with its one widget */
function fTerms(ctx,r,pre='',out=[],depth=0){
  const d=fDict(ctx,r);
  if(!d||depth>30) return out;
  const t=d.get(pNm('T')),name=t!==undefined?(pre?pre+'.':'')+pTxt(ctx.lookup(t)):pre;
  const kids=pLook(ctx,d.get(pNm('Kids')),PDFLib.PDFArray)?.asArray()||[],sub=kids.filter(k=>fDict(ctx,k)?.has(pNm('T')));
  for(const k of sub) fTerms(ctx,k,name,out,depth+1);
  const w=kids.filter(k=>!sub.includes(k));
  if(w.length||!kids.length) out.push({name,d,ref:r,w:kids.length?w:[r]});
  return out;
}
/* Entries that belong to a field rather than to its widget */
const FIELD_KEYS=['FT','Parent','T','TU','TM','Ff','V','DV','Opt','TI','I','MaxLen','Lock','SV','DS','RV'];
const fCol=c=>c.map(nf).join(' ');
/* A terminal field's widgets */
const fWidgets=(ctx,E)=>{const K=pLook(ctx,E.d.get(pNm('Kids')),PDFLib.PDFArray);return K?K.asArray().filter(k=>!fDict(ctx,k)?.has(pNm('T'))):[E.ref];};
function addAnnot(ctx,pg,r){let a=pLook(ctx,pg.node.get(pNm('Annots')),PDFLib.PDFArray);if(!a){a=ctx.obj([]);pg.node.set(pNm('Annots'),a);}a.push(r);}

Object.assign(PdfWriter.prototype,{
  /* The saved file's AcroForm and its Fields array, made when needed */
  acroForm(){
    const {PDFDict,PDFArray}=PDFLib,ctx=this.doc.context,cat=this.doc.catalog;
    let af=pLook(ctx,cat.get(pNm('AcroForm')),PDFDict);
    if(!af){af=ctx.obj({Fields:[]});cat.set(pNm('AcroForm'),ctx.register(af));}
    let F=pLook(ctx,af.get(pNm('Fields')),PDFArray);
    if(!F){F=ctx.obj([]);af.set(pNm('Fields'),F);}
    return {af,F};
  },
  async std(k){let f=this.fonts.get(k);if(!f){f=await this.doc.embedFont(k);this.fonts.set(k,f);}return f;},
  /* The form's own fonts (DR), for viewers that redraw fields as they're filled in */
  async formFonts(){
    const {PDFDict}=PDFLib,ctx=this.doc.context,{af}=this.acroForm();
    let dr=pLook(ctx,af.get(pNm('DR')),PDFDict);if(!dr){dr=ctx.obj({});af.set(pNm('DR'),dr);}
    let F=pLook(ctx,dr.get(pNm('Font')),PDFDict);if(!F){F=ctx.obj({});dr.set(pNm('Font'),F);}
    for(const [n,b] of [['Helv','Helvetica'],['TiRo','Times-Roman'],['Cour','Courier'],['ZaDb','ZapfDingbats']]) if(!F.has(pNm(n))) F.set(pNm(n),(await this.std(b)).ref);
    if(!af.has(pNm('DA'))) af.set(pNm('DA'),PDFLib.PDFString.of('/Helv 0 Tf 0 g'));
    return F;
  },
  /* Every saved page's widgets belong to fields of the saved form. Pages copied from other files bring their field
     trees, which join the form (renamed name_2… when a name is taken). Each page's fields are its own: a duplicated
     page keys its values 'source:name@fdup' and its fields get new names, so copies don't share values.
     this.fk: 'source:name' (+ '@fdup') → {name, d (the terminal field), ref}. */
  async joinFields(plan,base,docs){
    const {PDFDict,PDFArray,PDFHexString,PDFObjectCopier}=PDFLib,ctx=this.doc.context,byKey=this.fk=new Map(),names=new Set(),orig=new Map(),claim=new Map(),drDone=new Set(),mapped=new Set();
    /* a field tree from another file: its GoTos (page numbers, by destsToIdx) mean that file's pages, so they go to the copies, or are dropped when that page isn't saved */
    const own=(r,src,depth)=>{
      const f=pLook(ctx,r,PDFDict);
      if(!f||depth>30||mapped.has(f)) return;
      mapped.add(f);
      eachActionOf(ctx,f,goToFixer(ctx,{num:n=>this.outRef(src+':'+n),ref:r=>this.keep.has(r.tag)?r:null,names:null}));
      for(const k of pLook(ctx,f.get(pNm('Kids')),PDFArray)?.asArray()||[]) own(k,src,depth+1);
    };
    const af0=pLook(ctx,this.doc.catalog.get(pNm('AcroForm')),PDFDict);
    if(af0&&base) for(const r of pLook(ctx,af0.get(pNm('Fields')),PDFArray)?.asArray()||[]) for(const f of fTerms(ctx,r)){orig.set(f.d,f);names.add(f.name);}
    /* the other file's form fonts, so its fields' DA names resolve */
    const dr=async id=>{
      if(drDone.has(id)) return;
      drDone.add(id);
      const sd=docs.get(id),sc=sd?.context,saf=sd&&pLook(sc,sd.catalog.get(pNm('AcroForm')),PDFDict),sF=saf&&pLook(sc,pLook(sc,saf.get(pNm('DR')),PDFDict)?.get(pNm('Font')),PDFDict);
      if(!sF||!PDFObjectCopier) return;
      const F=await this.formFonts(),cp=PDFObjectCopier.for(sc,ctx);
      for(const [k,v] of sF.entries()) if(!F.has(k)) F.set(k,cp.copy(v));
    };
    for(const s of plan){
      if(s.kind!=='base'&&s.kind!=='copy'&&s.kind!=='repeat') continue;
      const sfx=s.p.fdup?'@'+s.p.fdup:'';
      for(const wr of pLook(ctx,s.pg.node.get(pNm('Annots')),PDFArray)?.asArray()||[]){
        const W=fDict(ctx,wr);
        if(!W||pName(W.get(pNm('Subtype')))!=='Widget') continue;
        const T=W.has(pNm('T'))?W:fDict(ctx,W.get(pNm('Parent')));
        if(!T) continue;
        if(!orig.has(T)&&s.kind!=='base'){
          /* a field tree that came with this page: its root joins the form, renamed if its names are taken */
          let rr=W.has(pNm('T'))?wr:W.get(pNm('Parent')),R=T;
          for(let i=0;i<32&&R?.has(pNm('Parent'));i++){rr=R.get(pNm('Parent'));R=fDict(ctx,rr);}
          if(!R?.has(pNm('T'))) continue;
          const T0=pTxt(ctx.lookup(R.get(pNm('T')))),terms=fTerms(ctx,rr);
          let pre=T0;
          for(let n=2;terms.some(f=>names.has(pre+f.name.slice(T0.length)));n++) pre=`${T0}_${n}`;
          if(pre!==T0) R.set(pNm('T'),PDFHexString.fromText(pre));
          this.acroForm().F.push(rr);
          own(rr,s.p.src,0);
          await dr(s.p.src);
          for(const f of terms){orig.set(f.d,f);names.add(pre+f.name.slice(T0.length));}
        }
        const f0=orig.get(T);
        if(!f0) continue;/* a widget whose field isn't in the form */
        const K=s.p.src+':'+f0.name+sfx,E=byKey.get(K);
        if(E){if(E.d!==T) this.adopt(E,wr,W);continue;}
        if(!claim.has(T)){claim.set(T,K);byKey.set(K,{name:fName(ctx,T),d:T,ref:f0.ref});continue;}
        /* the field belongs to another copy of this page already: this widget gets a field of its own */
        const D=this.detach(T,wr,W,dupName(fName(ctx,T),names));
        if(D){names.add(D.name);claim.set(D.d,K);byKey.set(K,D);}
      }
    }
  },
  /* A widget joins field E as one more of its widgets (a field merged with its only widget is split in two first) */
  adopt(E,wr,W){
    const {PDFArray}=PDFLib,ctx=this.doc.context,t=E.d,F=this.acroForm().F;
    if(!pLook(ctx,t.get(pNm('Kids')),PDFArray)){
      const P=ctx.obj({}),pr=ctx.register(P);
      for(const k of FIELD_KEYS){const v=t.get(pNm(k));if(v!==undefined){P.set(pNm(k),v);t.delete(pNm(k));}}
      for(const k of ['DA','Q']){const v=t.get(pNm(k));if(v!==undefined) P.set(pNm(k),v);}
      const up=fDict(ctx,P.get(pNm('Parent'))),arr=up?pLook(ctx,up.get(pNm('Kids')),PDFArray):F,i=arr?arr.asArray().findIndex(x=>x===E.ref):-1;
      if(i>=0) arr.set(i,pr);else F.push(pr);
      t.set(pNm('Parent'),pr);P.set(pNm('Kids'),ctx.obj([E.ref]));
      E.d=P;E.ref=pr;
    }
    const j=F.asArray().findIndex(x=>x===wr);if(j>=0) F.remove(j);/* it was a field of its own at the top */
    for(const k of FIELD_KEYS) W.delete(pNm(k));
    W.set(pNm('Parent'),E.ref);
    pLook(ctx,E.d.get(pNm('Kids')),PDFArray).push(wr);
  },
  /* A widget leaves field T for a new field of its own, named nm, with T's settings and value */
  detach(T,wr,W,nm){
    if(W===T) return null;
    const {PDFArray,PDFHexString}=PDFLib,ctx=this.doc.context,D=ctx.obj({});
    for(const k of FIELD_KEYS){if(k==='Parent'||k==='T') continue;const v=fInh(ctx,T,k);if(v!==undefined) D.set(pNm(k),v);}
    for(const k of ['DA','Q']) if(!W.has(pNm(k))){const v=fInh(ctx,T,k);if(v!==undefined) D.set(pNm(k),v);}
    D.set(pNm('T'),PDFHexString.fromText(nm));
    const ref=ctx.register(D),K=pLook(ctx,T.get(pNm('Kids')),PDFArray),i=K?K.asArray().findIndex(x=>x===wr):-1;
    if(i>=0) K.remove(i);
    D.set(pNm('Kids'),ctx.obj([wr]));W.set(pNm('Parent'),ref);
    this.acroForm().F.push(ref);
    return {name:nm,d:D,ref};
  },
  /* Values typed into the PDF's own fields (App.fields) */
  async fillFields(){
    let n=0;
    for(const [k,v] of Object.entries(App.fields||{})){const E=this.fk?.get(k);if(E){await this.setValue(E,v);n++;}}
    /* a hybrid XFA form would show its own copy of the data in Acrobat, not these values */
    if(n){const af=pLook(this.doc.context,this.doc.catalog.get(pNm('AcroForm')),PDFLib.PDFDict);if(af?.has(pNm('XFA'))){af.delete(pNm('XFA'));this.doc.catalog.delete(pNm('NeedsRendering'));}}
  },
  async setValue(E,v){
    const {PDFArray,PDFName,PDFHexString,PDFDict}=PDFLib,ctx=this.doc.context,d=E.d,ft=pName(fInh(ctx,d,'FT')),ff=fInh(ctx,d,'Ff')?.asNumber?.()||0,H=x=>PDFHexString.fromText(String(x));
    if(ft==='Btn'){
      if(ff&65536) return;/* push button */
      const on=String(v||'Off');
      d.set(pNm('V'),PDFName.of(on));
      for(const wr of fWidgets(ctx,E)){const W=fDict(ctx,wr),N=W&&pLook(ctx,pLook(ctx,W.get(pNm('AP')),PDFDict)?.get(pNm('N')),PDFDict);if(W) W.set(pNm('AS'),PDFName.of(N?.has(PDFName.of(on))?on:'Off'));}
      return;
    }
    if(ft==='Tx') d.set(pNm('V'),H(v??''));
    else if(ft==='Ch'){
      const L=[].concat(v??[]).map(String),opts=this.chOpts(d),I=L.map(x=>opts.findIndex(o=>o.v===x)).filter(i=>i>=0).sort((a,b)=>a-b);
      if(!L.length) d.delete(pNm('V'));else d.set(pNm('V'),L.length===1?H(L[0]):ctx.obj(L.map(H)));
      if(I.length&&(!(ff&131072)||ff&2097152)) d.set(pNm('I'),ctx.obj(I));else d.delete(pNm('I'));
    }else return;
    for(const wr of fWidgets(ctx,E)) await this.fieldAP(wr,d);
  },
  /* A choice field's options: [{v (export value), l (shown)}] */
  chOpts(d){
    const {PDFArray}=PDFLib,ctx=this.doc.context,a=fInh(ctx,d,'Opt');
    return (a instanceof PDFArray?a.asArray():[]).map(x=>{x=ctx.lookup(x);if(x instanceof PDFArray){const v=pTxt(ctx.lookup(x.get(0)));return {v,l:x.size()>1?pTxt(ctx.lookup(x.get(1))):v};}const s=pTxt(x);return {v:s,l:s};});
  },
  /* A text or choice widget of the PDF's own form, drawn for its new value */
  async fieldAP(wr,T){
    const {PDFDict,PDFArray}=PDFLib,ctx=this.doc.context,W=fDict(ctx,wr);
    if(!W||pName(W.get(pNm('Subtype')))!=='Widget') return;
    const N=x=>{x=ctx.lookup(x);return x?.asNumber?x.asNumber():0;},A=x=>pLook(ctx,x,PDFArray)?.asArray().map(N)||[],r=A(W.get(pNm('Rect')));
    if(r.length<4) return;
    const af=pLook(ctx,this.doc.catalog.get(pNm('AcroForm')),PDFDict),mk=pLook(ctx,W.get(pNm('MK')),PDFDict),bs=pLook(ctx,W.get(pNm('BS')),PDFDict);
    const R=((Math.round(N(mk?.get(pNm('R')))/90)*90%360)+360)%360,rw=Math.abs(r[2]-r[0]),rh=Math.abs(r[3]-r[1]),daO=fInh(ctx,W,'DA')??ctx.lookup(af?.get(pNm('DA'))),da=parseDA(daO?pTxt(daO):'');
    const fd=pLook(ctx,pLook(ctx,pLook(ctx,af?.get(pNm('DR')),PDFDict)?.get(pNm('Font')),PDFDict)?.get(pNm(da.font)),PDFDict);
    const ft=pName(fInh(ctx,T,'FT')),ff=N(fInh(ctx,T,'Ff')),V=fInh(ctx,T,'V');
    const p={w:R%180?rh:rw,h:R%180?rw:rh,R,bg:compsRgb(A(mk?.get(pNm('BG')))),bd:compsRgb(A(mk?.get(pNm('BC')))),bw:bs?.has(pNm('W'))?N(bs.get(pNm('W'))):A(W.get(pNm('Border')))[2]??1,
      bst:pName(bs?.get(pNm('S'))),dash:A(bs?.get(pNm('D'))),fam:fieldFamily(da.font,pName(fd?.get(pNm('BaseFont')))),size:da.size,color:da.color,
      align:N(fInh(ctx,W,'Q')??af?.get(pNm('Q'))),multi:ft==='Tx'&&!!(ff&4096),comb:ft==='Tx'&&!!(ff&16777216),max:N(fInh(ctx,T,'MaxLen'))};
    if(ft==='Ch'){
      const opts=this.chOpts(T),vals=(V instanceof PDFArray?V.asArray():V!=null?[V]:[]).map(x=>pTxt(ctx.lookup(x)));
      if(ff&131072) p.text=vals.length?opts.find(o=>o.v===vals[0])?.l??vals[0]:'';
      else p.list={items:opts.map(o=>o.l),sel:new Set(vals.map(x=>opts.findIndex(o=>o.v===x))),top:N(fInh(ctx,T,'TI'))};
    }else p.text=V!=null?pTxt(V):'';
    this.picOldAP(wr);/* the old appearance's pictures, before it goes (F8) */
    W.set(pNm('AP'),ctx.obj({N:await this.apText(p)}));
  },
  /* Background and border of a w×h widget (inside its box, as on screen) */
  apBox(p){
    const {w,h}=p,k=p.bd?p.bw||0:0;
    let s='';
    if(p.round){
      if(p.bg) s+=`${fCol(p.bg)} rg ${ellipseOps(w/2,h/2,w/2,h/2)}f\n`;
      if(k) s+=`${fCol(p.bd)} RG ${nf(k)} w ${ellipseOps(w/2,h/2,(w-k)/2,(h-k)/2)}S\n`;
      return s;
    }
    if(p.bg) s+=`${fCol(p.bg)} rg 0 0 ${nf(w)} ${nf(h)} re f\n`;
    if(k) s+=`${fCol(p.bd)} RG ${nf(k)} w ${p.dash?.length?`[${p.dash.map(nf).join(' ')}] 0 d `:''}`+(p.bst==='U'?`0 ${nf(k/2)} m ${nf(w)} ${nf(k/2)} l S\n`:`${nf(k/2)} ${nf(k/2)} ${nf(w-k)} ${nf(h-k)} re S\n`);
    return s;
  },
  apForm(s,p,fonts){
    const ctx=this.doc.context;
    return ctx.register(ctx.flateStream(s,{Type:'XObject',Subtype:'Form',BBox:[0,0,+nf(p.w),+nf(p.h)],Matrix:apMatrix(p.R,p.w,p.h).map(v=>+nf(v)),Resources:fonts?{Font:fonts}:{}}));
  },
  /* A text, dropdown or list widget: box, then the value between /Tx BMC and EMC (where viewers put their own when editing). The value goes through the
     picture pipeline (v1.4.2): a line of plain WinAnsi text is written as it always was (one Tj in /F0); a line with emoji or other scripts is cut into
     runs (mixedRuns), the pictures being Type3 pool fonts listed in the appearance's own /Resources (F1, F2…), never in the form's /DR. */
  async apText(p){
    const f=await this.font({font:p.fam}),k=p.bd?p.bw||0:0,style={font:p.fam,bold:false,italic:false,kern:'auto'},has=hasFor(null,null);
    const FR=new FormRes(),g=new PageOps(this,null,FR);
    FR.d.Font={F0:f.ref};g.names.set('f'+f.ref.tag,'/F0');
    /* one line: plain text as before; otherwise runs at size z, placed by their real width (fit: shrink a line that would pass the clip) */
    const show=async(s,x,y,z,lw,a,st,tf,o)=>{
      o=o||{};
      if(s==='') return o.row?`1 0 0 1 ${nf(x)} ${nf(y)} Tm <> Tj\n`:'';
      const us=picUnits(s,has);
      if(!us.length) return '';
      if(us.length===1&&us[0].k==='text'&&us[0].s===s){
        const t=this.clean(f,s);
        if(!t&&!o.row) return '';
        let r='';
        if(st.cur!==tf){r+=tf+'\n';st.cur=tf;}
        return r+`1 0 0 1 ${nf(x)} ${nf(y)} Tm ${f.encodeText(t).toString()} Tj\n`;
      }
      const n0=this.notes.chars;
      let M=await mixedRuns(s,{w:this,o:style,f,size:z,kern:'auto',I:null,T:null});
      if(o.fit>0&&M.w>o.fit){const z2=Math.max(4,z*o.fit/M.w);if(z2<z){z=z2;this.notes.chars=n0;M=await mixedRuns(s,{w:this,o:style,f,size:z,kern:'auto',I:null,T:null});y=o.yOf(z);}}
      const x0=fieldX({x,lw,a},M.w);
      return g.runLine(M.runs,{f,fs:z,I:null,pr:null,T:null,st},dx=>`1 0 0 1 ${nf(x0+dx)} ${nf(y)} Tm `);
    };
    let body='';
    if(p.list){
      const z=p.size>0?p.size:12,lh=1.15*z,b=FIELD_BASE[p.fam]??FIELD_BASE.sans;
      await preload(p.list.items,style,null,null);
      const tf=`/F0 ${nf(z)} Tf`,st={cur:tf};
      let hl='',tx='',y=p.h-2;
      for(let i=p.list.top||0;i<p.list.items.length&&y>0;i++,y-=lh){
        if(p.list.sel.has(i)) hl+=`0.6 0.75 0.86 rg ${nf(k)} ${nf(y-lh)} ${nf(p.w-2*k)} ${nf(lh)} re f\n`;
        tx+=await show(String(p.list.items[i]??''),2+k,y-lh/2-b*z,z,0,0,st,tf,{row:true});
      }
      body=hl+(tx?`BT /F0 ${nf(z)} Tf ${fCol(p.color)} rg\n${tx}ET\n`:'');
    }else{
      const t=p.multi?String(p.text??'').replace(/\r\n|\r/g,'\n'):String(p.text??'').replace(/[\r\n]+/g,' ');
      await preload(t.split('\n'),style,null,null);
      const memo=new Map(),wOf=s=>{let w=memo.get(s);if(w===undefined){w=mixedWidth(s,style,x=>f.widthOfTextAtSize(x,1));memo.set(s,w);}return w;};
      const L=fieldLines(t,{...p,bw:k},wOf),tf=`/F0 ${nf(L.size)} Tf`,st={cur:tf},b=FIELD_BASE[p.fam]??FIELD_BASE.sans,single=!p.multi&&!(p.comb&&p.max>0);
      let tx='';
      for(const l of L.lines){
        if(!l.s) continue;
        const o=single&&!(p.size>0)?{fit:p.w-4,yOf:z=>p.h/2-b*z}:null;
        tx+=await show(l.s,l.x,l.y,L.size,l.lw,l.a,st,tf,o);
      }
      if(tx) body=`BT /F0 ${nf(L.size)} Tf ${fCol(p.color)} rg\n${tx}ET\n`;
    }
    return this.apForm(`${this.apBox(p)}/Tx BMC\nq ${nf(k)} ${nf(k)} ${nf(p.w-2*k)} ${nf(p.h-2*k)} re W n\n${body}Q\nEMC\n`,p,FR.d.Font);
  },
  /* A checkbox or radio button: its on and off appearances (the mark as on screen: inside 84% of the box) */
  apButton(p,on){
    const off=this.apBox(p),m=Math.min(p.w,p.h)*0.84/24,cx=p.w/2,cy=p.h/2,c=fCol(p.color);
    const mark=p.round?`${c} rg ${ellipseOps(cx,cy,6*m,6*m)}f\n`:`q ${nf(m)} 0 0 ${nf(-m)} ${nf(cx-12*m)} ${nf(cy+12*m)} cm ${c} RG 3 w 1 J 1 j 5 12.5 m 9.5 17 l 19 7.5 l S Q\n`;
    return {[on]:this.apForm(off+mark,p),Off:this.apForm(off,p)};
  },
  /* The field dict for a full name, under existing or new parent fields (a name with dots is a hierarchy) */
  fieldNode(name){
    const {PDFArray,PDFHexString}=PDFLib,ctx=this.doc.context,parts=name.split('.').map(x=>x||'_');
    let kids=this.acroForm().F,up=null;
    for(let i=0;i<parts.length;i++){
      const last=i===parts.length-1;
      let r=last?null:kids.asArray().find(x=>{const d=fDict(ctx,x),t=d?.get(pNm('T')),K=d&&pLook(ctx,d.get(pNm('Kids')),PDFArray);return t&&K&&pTxt(ctx.lookup(t))===parts[i]&&(!K.size()||fDict(ctx,K.get(0))?.has(pNm('T')));});
      if(!r){const d=ctx.obj({T:PDFHexString.fromText(parts[i])});if(!last) d.set(pNm('Kids'),ctx.obj([]));if(up) d.set(pNm('Parent'),up);r=ctx.register(d);kids.push(r);}
      if(last) return {ref:r,d:fDict(ctx,r)};
      up=r;kids=pLook(ctx,fDict(ctx,r).get(pNm('Kids')),PDFArray);
    }
  },
  /* Fields made in Folio become real fields; objects with the same name are one field with a widget each */
  async newFields(plan){
    const groups=new Map();
    for(const s of plan) for(const o of s.p.objs) if(o.type==='field'&&o.name){if(!groups.has(o.name)) groups.set(o.name,[]);groups.get(o.name).push({s,o});}
    if(!groups.size) return;
    const {PDFName,PDFHexString,PDFString}=PDFLib,ctx=this.doc.context,H=t=>PDFHexString.fromText(String(t??'')),fx=v=>+nf(v);
    await this.formFonts();
    /* the saved form's own names (its pruned, joined fields): a group never takes a name the form already holds, or the file would have two fields with one name */
    const held=new Set();
    for(const r of this.acroForm().F.asArray()) for(const t of fTerms(ctx,r)) held.add(t.name);
    const ahead=new Set([...groups.keys()]);
    for(const [name0,L] of groups){
      let name=name0;
      if(held.has(name)){name=dupName(name0,new Set([...held,...ahead]));ahead.add(name);}
      held.add(name);
      const o0=L[0].o,k=o0.kind,{ref:Tr,d:T}=this.fieldNode(name),val=fv(o0);
      const ft=k==='text'||k==='multi'?'Tx':k==='check'||k==='radio'?'Btn':k==='choice'?'Ch':'Sig';
      const ff=(o0.ro?1:0)|(o0.req?2:0)|(k==='multi'?4096:0)|(k==='radio'?49152:0)|(k==='choice'?131072:0);
      T.set(pNm('FT'),PDFName.of(ft));
      if(ff) T.set(pNm('Ff'),ctx.obj(ff));
      if(o0.tip) T.set(pNm('TU'),H(o0.tip));
      if(ft==='Tx'){if(val!=='') T.set(pNm('V'),H(val));if(o0.max>0) T.set(pNm('MaxLen'),ctx.obj(o0.max|0));}
      else if(ft==='Btn') T.set(pNm('V'),PDFName.of(val||'Off'));
      else if(ft==='Ch'){T.set(pNm('Opt'),ctx.obj((o0.opts||[]).map(H)));if(val!=='') T.set(pNm('V'),H(val));}
      const kids=ctx.obj([]);
      T.set(pNm('Kids'),kids);
      for(const {s,o} of L){
        const {R,rect}=widgetBox(o,s.p.view),color=rgbOf(o.color||'#000000')||[0,0,0],signed=ft==='Sig'&&s.p.objs.some(x=>x.sig&&Math.abs(x.x+x.w/2-(o.x+o.w/2))<o.w/2&&Math.abs(x.y+x.h/2-(o.y+o.h/2))<o.h/2);
        const p={w:o.w,h:o.h,R,bg:signed?null:rgbOf(o.bg),bd:rgbOf(o.bd),bw:1,fam:o.font||'sans',size:o.size||0,color,align:o.align||0,multi:k==='multi',max:o.max|0,round:k==='radio'};
        const W={Type:'Annot',Subtype:'Widget',Rect:rect.map(fx),F:4,P:s.pg.ref,Parent:Tr,MK:{},BS:{W:p.bd?1:0,S:'S'}};
        if(R) W.MK.R=R;
        if(p.bd) W.MK.BC=p.bd.map(fx);
        if(p.bg) W.MK.BG=p.bg.map(fx);
        if(ft==='Btn'){
          const on=o.on||'Yes';
          Object.assign(W,{DA:PDFString.of(`/ZaDb 0 Tf ${fCol(color)} rg`),AS:PDFName.of(fv(o)===on?on:'Off'),AP:{N:this.apButton(p,on)}});
          W.MK.CA=PDFString.of(k==='radio'?'l':'4');
        }else if(ft==='Sig') W.AP={N:this.apForm(this.apBox(p),p)};
        else{
          Object.assign(W,{DA:PDFString.of(`/${FFONT[o.font||'sans']} ${nf(o.size||0)} Tf ${fCol(color)} rg`),Q:o.align||0});
          W.AP={N:await this.apText({...p,text:fv(o)})};
        }
        const wr=ctx.register(ctx.obj(W));
        kids.push(wr);addAnnot(ctx,s.pg,wr);
      }
      if(ft==='Tx'||ft==='Ch') T.set(pNm('DA'),PDFString.of(`/${FFONT[o0.font||'sans']} ${nf(o0.size||0)} Tf ${fCol(rgbOf(o0.color||'#000000')||[0,0,0])} rg`));
    }
  }
});

/* A split part keeps the form fields on its pages: their trees came along with the pages, so they join a form of its own */
function partFields(full,part,pgs,a,b){
  const {PDFDict,PDFArray,PDFRef,PDFObjectCopier}=PDFLib,ctx=part.context,fa=pLook(full.context,full.catalog.get(pNm('AcroForm')),PDFDict);
  if(!fa) return;
  const roots=new Map(),annots=new Set();
  for(const pg of pgs) for(const r of pLook(ctx,pg.node.get(pNm('Annots')),PDFArray)?.asArray()||[]){
    let d=fDict(ctx,r),rr=r;
    if(!d||pName(d.get(pNm('Subtype')))!=='Widget') continue;
    if(r instanceof PDFRef) annots.add(r.tag);
    if(!d.has(pNm('T'))&&!d.has(pNm('Parent'))) continue;
    for(let i=0;i<32&&d?.has(pNm('Parent'));i++){rr=d.get(pNm('Parent'));d=fDict(ctx,rr);}
    if(d&&rr instanceof PDFRef) roots.set(rr.tag,rr);
  }
  if(!roots.size) return;
  const af=ctx.obj({Fields:[...roots.values()]});
  if(PDFObjectCopier){const cp=PDFObjectCopier.for(full.context,ctx);for(const k of ['DR','DA','Q']){const v=fa.get(pNm(k));if(v!==undefined) af.set(pNm(k),cp.copy(v));}}
  part.catalog.set(pNm('AcroForm'),ctx.register(af));
  const own=new Set(pgs.map(pg=>pg.ref.tag));
  pruneFields(ctx,part.catalog,annots,{},goToFixer(ctx,{num:k=>k>=a&&k<=b?pgs[k-a].ref:null,ref:x=>own.has(x.tag)?x:null,names:null}));/* a field's GoTo to a page outside the part goes (numbered by destsToIdx, so one inside the part stays), or the copier would bring that page along */
}
