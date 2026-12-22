/* ===== Inline LaTeX (v1.9.0): $...$ in text objects and text boxes, typeset by MathJax on screen and drawn as paths in saved files =====
   This file: the pure block (Pandoc's dollar rules, the cache key, ActualText, the SVG whitelist), then the browser part
   (settings in memory, the loader, the cache). The layout, the paint wrapper, editing and the writer join it in later steps. */

/* ===== Math (pure, unit-tested) ===== */
/* MathJax's version, its output (svg), the packages left out, and Folio's own tree format (t1): in every cache key */
const MJ_V='3.2.2/svg/-html-require-noundefined-newcommand-action/t1';
const mathKey=(tex,disp)=>MJ_V+'|'+(disp?'D':'I')+'|'+tex;
/* The ActualText hex of a formula's source (UTF-16BE with the byte order mark), and the operator that opens the span */
function mathActualHex(src){let h='FEFF';const s=String(src);for(let i=0;i<s.length;i++) h+=s.charCodeAt(i).toString(16).toUpperCase().padStart(4,'0');return h;}
const mathActual=src=>'/Span <</ActualText <'+mathActualHex(src)+'>>> BDC\n';

/* Where TeX ends, scanning from `from` (to `lim`): the first unescaped `$` (`$$` for display) outside a {…} group, or a blank
   line (which cancels any formula), else the end. A backslash escapes the next character, so `\$`, `\{` and `\}` count for nothing. */
function mathScan(s,from,disp,lim=s.length){
  let k=from,depth=0;
  while(k<lim){
    const c=s[k];
    if(c==='\\'){k+=s[k+1]==='\n'?1:2;continue;}/* a backslash before a newline escapes nothing that matters, and the newline may start a blank line */
    if(c==='\n'){let m=k+1;while(s[m]===' '||s[m]==='\t'||s[m]==='\r') m++;if(s[m]==='\n') return {k,kind:'blank'};}
    else if(c==='{') depth++;
    else if(c==='}'){if(depth>0) depth--;}
    else if(c==='$'&&depth===0&&(!disp||(s[k+1]==='$'&&k+1<lim))) return {k,kind:'dollar'};
    k++;
  }
  return {k:lim,kind:'end',depth};
}
const mathWs=c=>c===' '||c==='\t'||c==='\n'||c==='\r';
/* A formula that opens at the unescaped `$` at i (display first, then inline), as Pandoc reads it; null when there is none */
function mathOpen(s,i){
  if(s[i+1]==='$'){
    const r=mathScan(s,i+2,true);
    if(r.kind!=='dollar') return null;
    let ta=i+2,tb=r.k;
    while(ta<tb&&mathWs(s[ta])) ta++;
    while(tb>ta&&mathWs(s[tb-1])) tb--;
    return tb>ta?{k:'m',a:i,b:r.k+2,ta,tb,disp:true}:null;
  }
  const nx=s[i+1];
  if(nx===undefined||mathWs(nx)) return null;
  const r=mathScan(s,i+1,false);
  if(r.kind!=='dollar') return null;
  const k=r.k,af=s[k+1];
  if(mathWs(s[k-1])||(af>='0'&&af<='9')) return null;
  return {k:'m',a:i,b:k+1,ta:i+1,tb:k,disp:false};
}
const MATH_MEMO=new Map();
/* The segments of a text in order, covering it: {k:'t',a,b} text, {k:'d',a,b} an escaped dollar (`\$`, shown as `$`),
   {k:'m',a,b,ta,tb,disp} a formula (a..b with its delimiters, the TeX is text.slice(ta,tb)). Memoized for the last 200
   texts: the result is shared, never change it. */
function mathSegs(text){
  text=String(text);
  const hit=MATH_MEMO.get(text);
  if(hit) return hit;
  const n=text.length,out=[];
  let ts=0,i=0;
  const flush=e=>{if(e>ts) out.push({k:'t',a:ts,b:e});};
  while(i<n){
    const c=text[i];
    if(c==='\\'){
      let j=i;while(text[j]==='\\') j++;
      if(text[j]==='$'&&(j-i)%2===1){flush(j-1);out.push({k:'d',a:j-1,b:j+1});i=j+1;ts=i;}
      else i=j;
      continue;
    }
    if(c==='$'){
      const f=mathOpen(text,i);
      if(f){flush(i);out.push(f);i=f.b;ts=i;continue;}
    }
    i++;
  }
  flush(n);
  if(MATH_MEMO.size>=200) MATH_MEMO.delete(MATH_MEMO.keys().next().value);
  MATH_MEMO.set(text,out);
  return out;
}
/* For the preview: when the caret is not inside a formula, the formula being typed, {a,ta,tb:caret,disp}, if the nearest
   `$` before the caret opens one that nothing has ended yet (no closing `$`, no blank line); else null */
function mathOpenAt(text,caret){
  text=String(text);
  const segs=mathSegs(text);
  if(segs.some(s=>s.k==='m'&&s.a<caret&&caret<s.b)) return null;
  const free=c=>segs.some(s=>s.k==='t'&&s.a<=c&&c<s.b);
  let tried=0;
  for(let c=Math.min(caret,text.length)-1;c>=0&&tried<8;c--){
    if(text[c]!=='$'||!free(c)) continue;
    tried++;
    if(text[c-1]==='$'&&free(c-1)&&c-1>=0&&text[c-2]!=='\\') continue;/* the second half of a `$$`: the first decides */
    const disp=text[c+1]==='$'&&c+1<caret;
    const from=c+(disp?2:1);
    if(from>=caret) continue;
    if(!disp&&mathWs(text[c+1])) continue;
    if(mathScan(text,from,disp,caret).kind!=='end') return null;
    let ta=from;while(ta<caret&&mathWs(text[ta])) ta++;
    return {a:c,ta,tb:caret,disp};
  }
  return null;
}
/* [a, b) ranges, each widened to the whole formula or `\$` it touches, merged and sorted */
function mathWiden(text,R){
  const S=mathSegs(text).filter(s=>s.k!=='t');
  const W=R.map(([a,b])=>{
    let lo=a,hi=b;
    for(const s of S) if(a===b?(s.a<a&&a<s.b):(a<s.b&&b>s.a)){lo=Math.min(lo,s.a);hi=Math.max(hi,s.b);}
    return [lo,hi];
  }).sort((x,y)=>x[0]-y[0]||x[1]-y[1]),M=[];
  for(const r of W){const L=M[M.length-1];if(L&&r[0]<=L[1]) L[1]=Math.max(L[1],r[1]);else M.push([...r]);}
  return M;
}

/* The whitelist: MathJax's SVG tree [tag, {attrs}, ...children] is rebuilt from what is known to be safe and drawable, and
   what is left out is listed in `lost`. Names that mean nothing for drawing are dropped without a mention. */
const MJ_TAGS=new Set(['svg','g','path','rect','line','polyline','polygon','ellipse','circle','text']);
const MJ_GEO={svg:['x','y','width','height'],g:[],path:[],rect:['x','y','width','height','rx','ry'],line:['x1','y1','x2','y2'],polyline:[],polygon:[],
  ellipse:['cx','cy','rx','ry'],circle:['cx','cy','r'],text:['x','y']};
const MJ_IGN=/^(data-(?!variant$).*|class|id|style|role|aria-.*|focusable|xmlns(:.*)?|pointer-events|title|braketbar)$/;
const MJ_NUMRX=/^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?(px)?$/i;
const mjNum=v=>{
  if(typeof v==='string'&&MJ_NUMRX.test(v.trim())) v=parseFloat(v);
  return typeof v==='number'&&isFinite(v)&&Math.abs(v)<=1e6?v:undefined;
};
const mjNums=(v,min,max)=>{
  const a=Array.isArray(v)?v:typeof v==='string'&&/^[-+0-9.eE,\s]*$/.test(v)?v.trim().split(/[\s,]+/).filter(Boolean).map(Number):null;
  return a&&a.length>=min&&a.length<=max&&a.every(n=>typeof n==='number'&&isFinite(n)&&Math.abs(n)<=1e6)?a:null;
};
const MJ_TRN={translate:[1,2],scale:[1,2],rotate:[1,3],matrix:[6,6]};
/* a transform list of translate, scale, rotate and matrix with numbers, as given; null when anything else */
function mjTransform(v){
  if(typeof v!=='string'||v.length>2000) return null;
  const s=v.trim(),re=/\s*(translate|scale|rotate|matrix)\(([^()]*)\)\s*,?/y;
  let p=0;
  while(p<s.length){
    re.lastIndex=p;
    const m=re.exec(s);
    if(!m) return null;
    const n=mjNums(m[2],MJ_TRN[m[1]][0],MJ_TRN[m[1]][1]);
    if(!n||(m[1]==='rotate'&&n.length===2)) return null;
    p=re.lastIndex;
  }
  return s;
}
function mjColor(v){
  if(typeof v!=='string') return undefined;
  const t=v.trim();
  if(/^currentcolor$/i.test(t)) return 'currentColor';
  if(t==='none') return 'none';
  if(/^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(t)) return t.toLowerCase();
  if(/^rgba?\(\s*[\d.]+%?\s*[, ]\s*[\d.]+%?\s*[, ]\s*[\d.]+%?\s*([,/]\s*[\d.]+%?\s*)?\)$/i.test(t)) return t;
  return undefined;
}
function mjViewBox(v){const n=mjNums(v,4,4);return n?n.join(' '):undefined;}
const MJ_PAR=/^(none|x(Min|Mid|Max)Y(Min|Mid|Max))(\s+(meet|slice))?$/;
/* one attribute of an element: the cleaned value, or undefined when it is not allowed */
function mjAttr(tag,k,v){
  if(MJ_GEO[tag].includes(k)) return mjNum(v);
  switch(k){
    case 'transform': return mjTransform(v)??undefined;
    case 'fill': case 'stroke': return mjColor(v);
    case 'stroke-width': return mjNum(v);
    case 'stroke-linecap': return ['butt','round','square'].includes(v)?v:undefined;
    case 'stroke-linejoin': return ['miter','round','bevel'].includes(v)?v:undefined;
    case 'stroke-dasharray': {if(v==='none') return 'none';const n=mjNums(typeof v==='number'?[v]:v,1,16);return n?n.join(','):undefined;}
    case 'd': return tag==='path'&&typeof v==='string'&&v.length<=2e6&&/^[MLHVCSQTAZmlhvcsqtaz0-9.eE+\-,\s]*$/.test(v)?v:undefined;
    case 'points': {if(tag!=='polyline'&&tag!=='polygon') return undefined;const n=mjNums(v,0,1e5);return n&&n.length%2===0?n.join(' '):undefined;}
    case 'viewBox': return tag==='svg'?mjViewBox(v):undefined;
    case 'preserveAspectRatio': return tag==='svg'&&typeof v==='string'&&MJ_PAR.test(v.trim())?v.trim():undefined;
    case 'font-size': return tag==='text'?mjNum(v):undefined;
    case 'font-family': return tag==='text'?(['serif','sans-serif','monospace','cursive','fantasy'].includes(String(v).trim())?String(v).trim():'serif'):undefined;
    case 'font-weight': return tag==='text'&&(['normal','bold','bolder','lighter'].includes(String(v))||/^[1-9]00$/.test(String(v)))?String(v):undefined;
    case 'font-style': return tag==='text'&&['normal','italic','oblique'].includes(String(v))?String(v):undefined;
    case 'data-variant': return tag==='text'&&typeof v==='string'&&/^[\w-]{1,40}$/.test(v)?v:undefined;
  }
  return undefined;
}
/* The whitelisted copy of a MathJax tree: {t, lost}. t is null when the root isn't an svg or the tree is past the limits
   (depth 64, 50,000 nodes). lost lists what was dropped (a tag's name, or '@' and an attribute's name), without the ignorable. */
function mjClean(tree){
  const lost=new Set();
  let nodes=0,over=false;
  const walk=(n,depth)=>{
    if(over) return null;
    if(++nodes>50000||depth>64){over=true;return null;}
    if(!Array.isArray(n)||typeof n[0]!=='string'){lost.add('node');return null;}
    const tag=n[0],at=n[1]&&typeof n[1]==='object'&&!Array.isArray(n[1])?n[1]:{};
    if(tag==='title') return null;
    if(!MJ_TAGS.has(tag)){lost.add(tag);return null;}
    const out={};
    for(const k of Object.keys(at)){
      if(depth===0&&tag==='svg'&&(k==='width'||k==='height')) continue;
      const v=mjAttr(tag,k,at[k]);
      if(v!==undefined) out[k]=v;
      else if(!MJ_IGN.test(k)) lost.add('@'+k);
    }
    const kids=[];
    for(let i=2;i<n.length;i++){
      const c=n[i];
      if(typeof c==='string'){
        if(tag==='text'){if(c.length>1000) lost.add('#text');else kids.push(c);}
        else if(c.trim()) lost.add('#text');
      }else{const w=walk(c,depth+1);if(w) kids.push(w);}
    }
    return [tag,out,...kids];
  };
  const t=Array.isArray(tree)&&tree[0]==='svg'?walk(tree,0):null;
  if(!Array.isArray(tree)||tree[0]!=='svg') lost.add('root');
  if(over) lost.add('limits');
  return {t:over?null:t,lost:[...lost]};
}
/* A cleaned MathJax tree (mjClean's t) as PDF content: {ops, texts, box, bad}. The root svg's units are viewBox units with the
   baseline at y=0 and the frame is y down like the svg, so the base matrix is [k,0,0,k,x,y] (k = size/1000) with no flip. Points go
   through the whole matrix in JS (svgPathOps' matrix), never a cm. ops is wrapped in q…Q (colors, widths and dashes stay inside),
   a fill is `f` (non-zero winding), a stroke `S`, both `B`; `W n` clips each nested svg. text elements are not drawn here but listed as
   {s,x,y,fs,bold,italic,fam,fill} in frame units. box is [x0,y0,x1,y1] of everything drawn, or null. Anything unreadable gives
   bad:true with nothing else, so the caller falls back; no operator is ever partial and no number NaN. */
const MJ_BAD={};
const mjMul=(A,B)=>[A[0]*B[0]+A[2]*B[1],A[1]*B[0]+A[3]*B[1],A[0]*B[2]+A[2]*B[3],A[1]*B[2]+A[3]*B[3],A[0]*B[4]+A[2]*B[5]+A[4],A[1]*B[4]+A[3]*B[5]+A[5]];
function mjMatrix(s){
  let M=[1,0,0,1,0,0];
  if(s===undefined) return M;
  if(typeof s!=='string') throw MJ_BAD;
  const t=s.trim(),re=/\s*(translate|scale|rotate|matrix)\(([^()]*)\)\s*,?/y;
  let p=0;
  while(p<t.length){
    re.lastIndex=p;
    const m=re.exec(t);
    if(!m) throw MJ_BAD;
    const a=m[2].trim().split(/[\s,]+/).filter(Boolean).map(Number),n=a.length;
    if(!n||a.some(v=>!isFinite(v))) throw MJ_BAD;
    let T;
    if(m[1]==='translate'&&n<=2) T=[1,0,0,1,a[0],a[1]||0];
    else if(m[1]==='scale'&&n<=2) T=[a[0],0,0,n>1?a[1]:a[0],0,0];
    else if(m[1]==='matrix'&&n===6) T=a;
    else if(m[1]==='rotate'&&(n===1||n===3)){
      const r=a[0]*Math.PI/180,c=Math.cos(r),s2=Math.sin(r),cx=a[1]||0,cy=a[2]||0;
      T=[c,s2,-s2,c,cx-c*cx+s2*cy,cy-s2*cx-c*cy];
    }else throw MJ_BAD;
    M=mjMul(M,T);
    p=re.lastIndex;
  }
  return M;
}
function mathOps(tree,k,x,y,col){
  const fail={ops:'',texts:[],box:null,bad:true};
  if(!Array.isArray(tree)||tree[0]!=='svg'||![k,x,y].every(Number.isFinite)) return fail;
  let body='',texts=[],bx0=Infinity,by0=Infinity,bx1=-Infinity,by1=-Infinity,cur={};
  const num=(v,d)=>{if(v===undefined) return d;if(typeof v!=='number'||!isFinite(v)) throw MJ_BAD;return v;};
  const grow=(px,py)=>{if(px<bx0) bx0=px;if(px>bx1) bx1=px;if(py<by0) by0=py;if(py>by1) by1=py;};
  const paintOf=c=>{const v=c==='currentColor'?col:c;return v&&rgbOf(v)?v:null;};
  const draw=(d,M,P,canFill)=>{
    const sc=Math.sqrt(Math.abs(M[0]*M[3]-M[1]*M[2])),fc=canFill&&P.f!=='none'?paintOf(P.f):null,sk=P.s!=='none'&&P.w*sc>0&&!(fc&&P.w<5)?paintOf(P.s):null;/* MathJax's 3-unit outline on a filled glyph is left out of the file: pdfium draws a stroke under one pixel as a whole-pixel hairline, so formulas came out a third heavier than on screen */
    if(!fc&&!sk) return;
    const path=svgPathOps(d,1,0,0,M);
    if(!path) return;
    let st='';
    if(fc&&cur.f!==fc){st+=pdfFill(fc);cur.f=fc;}
    if(sk){
      if(cur.s!==sk){st+=pdfStroke(sk);cur.s=sk;}
      const w=nf(P.w*sc);if(cur.w!==w){st+=w+' w\n';cur.w=w;}
      const cj=Math.max(0,['butt','round','square'].indexOf(P.cap))+' J '+Math.max(0,['miter','round','bevel'].indexOf(P.join))+' j\n';
      if(cur.cj!==cj){st+=cj;cur.cj=cj;}
      let ds=[];
      if(P.dash&&P.dash!=='none') ds=P.dash.split(/[\s,]+/).map(v=>Number(v)*sc);
      if(ds.some(v=>!isFinite(v)||v<0)||ds.reduce((a,b)=>a+b,0)<=0) ds=[];
      const dk='['+ds.map(nf).join(' ')+'] 0 d\n';
      if(cur.d!==dk){st+=dk;cur.d=dk;}
    }
    body+=st+path+(fc&&sk?'B':fc?'f':'S')+'\n';
    for(const line of path.split('\n')){const v=line.match(/-?\d[\d.]*(?:e-?\d+)?/g);if(v) for(let i=0;i+1<v.length;i+=2) grow(+v[i],+v[i+1]);}
  };
  const arcRect=(x0,y0,w,h,rx,ry)=>rx>0&&ry>0?`M${x0+rx} ${y0}H${x0+w-rx}A${rx} ${ry} 0 0 1 ${x0+w} ${y0+ry}V${y0+h-ry}A${rx} ${ry} 0 0 1 ${x0+w-rx} ${y0+h}H${x0+rx}A${rx} ${ry} 0 0 1 ${x0} ${y0+h-ry}V${y0+ry}A${rx} ${ry} 0 0 1 ${x0+rx} ${y0}Z`:`M${x0} ${y0}H${x0+w}V${y0+h}H${x0}Z`;
  const walk=(n,M,P,root)=>{
    if(!Array.isArray(n)||typeof n[0]!=='string') throw MJ_BAD;
    const tag=n[0],at=n[1]&&typeof n[1]==='object'&&!Array.isArray(n[1])?n[1]:{};
    const Q={f:at.fill??P.f,s:at.stroke??P.s,w:num(at['stroke-width'],P.w),cap:at['stroke-linecap']??P.cap,join:at['stroke-linejoin']??P.join,dash:at['stroke-dasharray']??P.dash};
    let Mx=mjMatrix(at.transform);Mx=mjMul(M,Mx);
    const kids=()=>{for(let i=2;i<n.length;i++) if(typeof n[i]!=='string') walk(n[i],Mx,Q,false);};
    switch(tag){
      case 'g': kids();break;
      case 'svg': {
        if(root){kids();break;}
        const sx=num(at.x,0),sy=num(at.y,0),w=num(at.width,undefined),h=num(at.height,undefined);
        let N=mjMul(Mx,[1,0,0,1,sx,sy]);
        if(w!==undefined&&h!==undefined){
          if(w<=0||h<=0) break;
          const c0={...cur};
          body+='q\n'+svgPathOps(arcRect(sx,sy,w,h,0,0),1,0,0,Mx)+'W n\n';
          if(at.viewBox!==undefined){
            const vb=String(at.viewBox).trim().split(/[\s,]+/).map(Number);
            if(vb.length!==4||vb.some(v=>!isFinite(v))||vb[2]<=0||vb[3]<=0) throw MJ_BAD;
            const par=String(at.preserveAspectRatio||'xMidYMid meet').trim().split(/\s+/),al=par[0];
            let kx=w/vb[2],ky=h/vb[3],ax=0,ay=0;
            if(al!=='none'){
              const s=par[1]==='slice'?Math.max(kx,ky):Math.min(kx,ky);
              kx=ky=s;
              const mx=/x(Min|Mid|Max)/.exec(al),my=/Y(Min|Mid|Max)/.exec(al);
              ax=mx&&mx[1]==='Mid'?(w-vb[2]*s)/2:mx&&mx[1]==='Max'?w-vb[2]*s:0;
              ay=my&&my[1]==='Mid'?(h-vb[3]*s)/2:my&&my[1]==='Max'?h-vb[3]*s:0;
            }
            N=mjMul(mjMul(mjMul(N,[1,0,0,1,ax,ay]),[kx,0,0,ky,0,0]),[1,0,0,1,-vb[0],-vb[1]]);
          }
          const save=Mx;Mx=N;kids();Mx=save;
          body+='Q\n';cur=c0;
        }else{const save=Mx;Mx=N;kids();Mx=save;}
        break;
      }
      case 'path': if(typeof at.d!=='string') throw MJ_BAD;draw(at.d,Mx,Q,true);break;
      case 'rect': {
        const x0=num(at.x,0),y0=num(at.y,0),w=num(at.width,0),h=num(at.height,0);
        if(w<=0||h<=0) break;
        let rx=num(at.rx,undefined),ry=num(at.ry,undefined);
        if(rx===undefined) rx=ry;if(ry===undefined) ry=rx;
        rx=Math.min(Math.max(rx||0,0),w/2);ry=Math.min(Math.max(ry||0,0),h/2);
        draw(arcRect(x0,y0,w,h,rx,ry),Mx,Q,true);break;
      }
      case 'ellipse': case 'circle': {
        const cx=num(at.cx,0),cy=num(at.cy,0),rx=tag==='circle'?num(at.r,0):num(at.rx,0),ry=tag==='circle'?rx:num(at.ry,0);
        if(rx<=0||ry<=0) break;
        draw(`M${cx+rx} ${cy}A${rx} ${ry} 0 1 0 ${cx-rx} ${cy}A${rx} ${ry} 0 1 0 ${cx+rx} ${cy}Z`,Mx,Q,true);break;
      }
      case 'line': draw(`M${num(at.x1,0)} ${num(at.y1,0)}L${num(at.x2,0)} ${num(at.y2,0)}`,Mx,Q,false);break;
      case 'polyline': case 'polygon': {
        const v=String(at.points||'').trim().split(/[\s,]+/).filter(Boolean).map(Number);
        if(v.length<4||v.length%2||v.some(q=>!isFinite(q))) break;
        let d='M'+v[0]+' '+v[1];for(let i=2;i<v.length;i+=2) d+='L'+v[i]+' '+v[i+1];
        draw(d+(tag==='polygon'?'Z':''),Mx,Q,true);break;
      }
      case 'title': break;
      case 'text': {
        const s=n.slice(2).filter(c=>typeof c==='string').join('');
        const fc=Q.f==='none'?null:paintOf(Q.f);
        if(!s||!fc) break;
        const px=Mx[0]*num(at.x,0)+Mx[2]*num(at.y,0)+Mx[4],py=Mx[1]*num(at.x,0)+Mx[3]*num(at.y,0)+Mx[5],fs=num(at['font-size'],1000)*Math.abs(Mx[3]);
        if(!(fs>0)||!isFinite(px+py)) throw MJ_BAD;
        const v=String(at['data-variant']||''),wt=String(at['font-weight']||''),stl=String(at['font-style']||'');
        texts.push({s,x:px,y:py,fs,bold:/bold/.test(v)||wt==='bold'||wt==='bolder'||+wt>=600,italic:/italic/.test(v)||stl==='italic'||stl==='oblique',
          fam:/monospace/.test(v)?'monospace':/sans-serif/.test(v)?'sans-serif':at['font-family']||'serif',fill:fc});
        const wd=[...s].length*fs*0.5;
        grow(px,py-fs*0.8);grow(px+wd,py+fs*0.2);
        break;
      }
      default: throw MJ_BAD;
    }
  };
  try{
    walk(tree,[k,0,0,k,x,y],{f:'currentColor',s:'currentColor',w:0,cap:'butt',join:'miter',dash:'none'},true);
  }catch(e){if(e===MJ_BAD) return fail;throw e;}
  const ops=body?'q\n'+body+'Q\n':'';
  if(/NaN|Infinity/.test(ops)||texts.some(t=>!isFinite(t.x+t.y+t.fs))) return fail;
  return {ops,texts,box:bx0<=bx1?[bx0,by0,bx1,by1]:null,bad:false};
}
/* The layout of a text with formulas (pure): lines as slices of the text, and per line its visible segments, its extra space above and
   below (a tall or deep formula), its box top y and height hs. segs are mathSegs(text); M is {w(s), box(seg)->{entry,state}, am}.
   A paragraph without a formula or a `\$` is wrapped by wrapPara, so it matches the plain layout; the others wrap in units: words
   (tokens), a `\$` and a formula, which never breaks. A display formula has its own line, centered, in every state. */
function mathLayout(o,segs,maxW,M){
  const text=String(o.text||''),size=o.size,pad=o.pad??2,lh=lhOf(o),wc=new Map();
  const Wd=s=>{let v=wc.get(s);if(v===undefined){v=M.w(s);wc.set(s,v);}return v;};
  /* paragraphs: split at a newline outside every formula */
  const paras=[];let cp={a:0,items:[]};
  for(const s of segs){
    if(s.k!=='t'){cp.items.push(s);continue;}
    let p=s.a;
    for(let i=s.a;i<=s.b;i++){
      if(i!==s.b&&text[i]!=='\n') continue;
      if(i>p) cp.items.push({k:'t',a:p,b:i});
      if(i<s.b){cp.b=i;paras.push(cp);cp={a:i+1,items:[]};}
      p=i+1;
    }
  }
  cp.b=text.length;paras.push(cp);
  const forms=new Map();/* a formula's state: 'ok', 'err', 'wait' or 'off' */
  const form=s=>{
    let f=forms.get(s.a);
    if(f) return f;
    const b=M.box(s)||{entry:null,state:'wait'};
    let st=b.state,e=b.entry||null;
    if(st==='ok'&&!(e&&[e.w,e.a,e.d].every(v=>typeof v==='number'&&isFinite(v))&&e.w>=0)){st='err';e={err:'Folio can’t draw part of this formula.'};}
    const src=text.slice(s.a,s.b);
    f={k:'m',a:s.a,b:s.b,st,e,src,tex:text.slice(s.ta,s.tb),disp:!!s.disp};
    if(st!=='ok') f.s=src.replace(/[\n\t]/g,' ');
    f.w=st==='ok'?e.w*size:Wd(f.s);
    forms.set(s.a,f);
    return f;
  };
  const build=at=>{
    const out=[];
    for(const q of at){
      const l=out[out.length-1];
      if(q.k==='t'){if(l&&l.k==='t'&&l.b===q.a){l.b=q.b;l.s+=q.s;}else out.push({k:'t',a:q.a,b:q.b,s:q.s});}
      else if(q.k==='d') out.push({k:'d',a:q.a,b:q.b,s:'$'});
      else out.push({...q.f});
    }
    const z=out[out.length-1];
    if(z&&z.k==='t'){const t=z.s.replace(/\s+$/,'');z.b=z.a+t.length;z.s=t;if(!t) out.pop();}
    let x=0;
    for(const g of out){g.x=x;g.w=g.k==='m'?g.w:Wd(g.s);x+=g.w;}
    return {segs:out,width:x};
  };
  const fits=at=>build(at).width<=maxW+0.01;
  const L={lines:[],starts:[],widths:[],segs:[],al:[]};
  const emit=(at,disp)=>{
    const a=at[0].a,b=at[at.length-1].b;
    let k0=0;
    if(disp) while(k0<at.length-1&&at[k0].k==='t'&&!at[k0].s.trim()) k0++;/* an indent before a display formula is in the line's range but takes no width */
    const B=build(at.slice(k0));
    L.lines.push(text.slice(a,b));L.starts.push(a);L.widths.push(B.width);L.segs.push(B.segs);L.al.push(disp?'center':null);
  };
  const tAt=(a,s)=>({k:'t',a,b:a+s.length,s,brk:true});
  for(const para of paras){
    if(!para.items.some(q=>q.k!=='t')){
      let off=para.a;
      for(const l of wrapPara(text.slice(para.a,para.b),o,maxW)){
        const t=l.replace(/\s+$/,'');
        L.lines.push(l);L.starts.push(off);
        const w=Wd(t);
        L.widths.push(w);L.segs.push(t?[{k:'t',a:off,b:off+t.length,s:t,x:0,w}]:[]);L.al.push(null);
        off+=l.length;
      }
      continue;
    }
    const atoms=[];
    para.items.forEach((it,ii)=>{
      if(it.k==='t'){
        const tk=tokens(text.slice(it.a,it.b)),nx=para.items[ii+1];let p=it.a;
        tk.forEach((t,ti)=>{
          atoms.push({k:'t',a:p,b:p+t.length,s:t,brk:ti<tk.length-1||!nx||/[ \t]$/.test(t)});
          p+=t.length;
        });
      }else if(it.k==='d') atoms.push({k:'d',a:it.a,b:it.b,s:'$',brk:false});
      else atoms.push({k:'m',a:it.a,b:it.b,f:form(it),brk:false});
    });
    const chunks=[];let c=[];
    const close=()=>{if(c.length){chunks.push({at:c});c=[];}};
    for(let i=0;i<atoms.length;i++){
      const at=atoms[i];
      if(at.k==='m'&&at.f.disp){
        close();
        let d=[at];
        if(chunks.length&&chunks.every(ch=>ch.at.every(q=>q.k==='t'&&!q.s.trim()))){d=chunks.flatMap(ch=>ch.at).concat(d);chunks.length=0;}/* the paragraph's indent joins the display line */
        while(atoms[i+1]&&atoms[i+1].k==='t'&&/^[ \t]+$/.test(atoms[i+1].s)) d.push(atoms[++i]);/* spaces after it stay on its line */
        chunks.push({at:d,disp:true});
        continue;
      }
      c.push(at);
      if(at.brk) close();
    }
    close();
    let cur=[];
    const flush=()=>{if(cur.length){emit(cur,false);cur=[];}};
    const place=ch=>{
      if(ch.disp){flush();emit(ch.at,true);return;}
      if(cur.length){
        if(fits(cur.concat(ch.at))){cur.push(...ch.at);return;}
        flush();
      }
      if(fits(ch.at)){cur=ch.at.slice();return;}
      if(ch.at.length>1){for(const q of ch.at) place({at:[q]});return;}
      const q=ch.at[0];
      if(q.k!=='t'){cur=[q];return;}/* a formula or a `\$` never breaks: it overflows */
      let piece='',pa=q.a;
      for(const g of graphemes(q.s)){
        if(piece&&!fits([tAt(pa,piece+g)])){emit([tAt(pa,piece)],false);pa+=piece.length;piece=g;}else piece+=g;
      }
      cur=[tAt(pa,piece)];
    };
    for(const ch of chunks) place(ch);
    flush();
  }
  const {A,D}=M.am,b0=(lh-(A+D)*size)/2+A*size,n=L.lines.length;
  L.ex=[];L.eb=[];L.hs=[];L.y=[];
  let y=pad;
  for(let i=0;i<n;i++){
    let up=0,dn=0;
    for(const g of L.segs[i]) if(g.k==='m'&&g.st==='ok'){up=Math.max(up,g.e.a*size);dn=Math.max(dn,g.e.d*size);}
    const ex=Math.max(0,up-b0),eb=Math.max(0,dn-(lh-b0));
    L.ex.push(ex);L.eb.push(eb);L.hs.push(ex+lh+eb);L.y.push(y);y+=ex+lh+eb;
  }
  L.lh=lh;L.pad=pad;
  L.W=Math.max(size*0.6,...L.widths)+2*pad;L.H=y+pad;
  return L;
}
/* The left edge of a math line (pure): where the box's alignment puts a line of width wd. A line wider than the box's inner width
   is start-aligned, as a browser does, so it never starts left of the padding; display lines are centered. */
function mathLineX(o,L,i,wd){
  const al=L.al[i]||o.align||'left',sp=o.w-2*L.pad-wd;
  return sp<=0?L.pad:al==='center'?L.pad+sp/2:al==='right'?L.pad+sp:L.pad;
}
/* ===== end of math ===== */

/* ===== Settings in memory, the editor's source object, mathFor ===== */
/* Typeset math (default on) and Typeset $…$ in new text (default on): read once, because layoutText asks on every call */
const MathPrefs={
  on:Prefs.get('mathOn',true)!==false,
  newOn:Prefs.get('mathNew',true)!==false,
  /* a changed setting: written, kept, announced; "Typeset math" also refits every text of the open document */
  set(k,v){
    Prefs.set(k,v);
    if(k==='mathOn'){const was=this.on;this.on=!!v;if(was!==this.on) mathRefitAll();}
    else if(k==='mathNew') this.newOn=!!v;
    bus.emit('prefs',k);
  },
  /* after a backup came back: the same values read again, without writing */
  reread(){
    const on=Prefs.get('mathOn',true)!==false;
    this.newOn=Prefs.get('mathNew',true)!==false;
    if(on!==this.on){this.on=on;mathRefitAll();}
    bus.emit('prefs','mathOn');
  }
};
/* the text object whose source is being edited: mathFor is false for it, so the textarea and the painted lines match */
const MathEdit={src:null};
/* The one test everything uses: this text object is laid out and drawn as math. Only text with a formula or a `\$` takes the
   math path, so prices like "Total $5" keep the old one. */
function mathFor(o){
  return o.type==='text'&&o.math===true&&!o.patch&&MathPrefs.on&&o!==MathEdit.src&&typeof o.text==='string'&&o.text.includes('$')
    &&mathSegs(o.text).some(s=>s.k!=='t');
}
/* text objects with a formula, or `\$`, of the open document */
function mathObjs(){
  const out=[];
  for(const p of App.pages) for(const o of p.objs) if(o.type==='text'&&o.math===true&&!o.patch&&typeof o.text==='string'&&o.text.includes('$')) out.push([p,o]);
  return out;
}
function mathRefitAll(){try{refitAll();}catch(e){}}
/* Refit math objects without a History step or a change mark (as for a font arriving): every one, or those `want` says */
function refitMath(want){
  try{
    if(!App.pages.length) return;
    const pg=new Set();
    for(const [p,o] of mathObjs()) if(!want||want(o)){fitText(o);pg.add(p);}
    for(const p of pg) Viewer.refresh(p);
    if(pg.size){if(TextEdit.on) TextEdit.style();Overlay.update();}
  }catch(e){}
}
bus.on('doc',()=>{refitMath();MathCache.restand();});
bus.on('restore',()=>refitMath());
bus.on('reset',()=>{MathEdit.src=null;try{MathPrev.unlisten();}catch(e){}});
{const ap0=Backup.applyPrefs;Backup.applyPrefs=function(){const r=ap0.apply(this,arguments);try{MathPrefs.reread();}catch(e){}return r;};}

/* ===== Loading MathJax ===== */
const MATHJAX_URLS=['https://cdnjs.cloudflare.com/ajax/libs/mathjax/3.2.2/es5/tex-svg-full.js','https://cdn.jsdelivr.net/npm/mathjax@3.2.2/es5/tex-svg-full.js'];
/* a promise that fails after ms (and lets go of its timer when p settles first) */
function mjRace(p,ms){
  let t;
  return Promise.race([p,new Promise((_,rej)=>{t=setTimeout(()=>rej(new Error('timeout')),ms);})]).finally(()=>clearTimeout(t));
}
/* MathJax is fetched only when a formula needs it (MathCache.need), as text with an abort, and run once from a blob: script.
   Each address gets 20 s for the fetch and startup together, and startup at least 5 s. A second copy of MathJax breaks it for
   the page (it throws, and typesetting hangs), so once a copy has run the second address is never tried, and a total failure can
   take about 45 s. A copy that ran but isn't ready keeps math off until its startup finishes, which turns math back on (no second
   toast). A failure is remembered for 30 s (`win`): the formulas show as typed, then they ask again (not after a copy has run). */
const MathJaxLoad={
  p:null,failAt:0,win:30000,ms:20000,timer:0,toasted:false,dead:false,cfg:false,
  ready(){const M=window.MathJax;return !!M&&typeof M.tex2svgPromise==='function';},
  /* true while formulas show as typed because MathJax can't be had now */
  off(){return !this.ready()&&(this.dead||(this.failAt>0&&Date.now()-this.failAt<this.win));},
  get(){
    if(this.ready()) return Promise.resolve(window.MathJax);
    if(this.off()) return Promise.reject(new Error('off'));
    if(!this.p) this.p=this.load().then(m=>{this.toasted=false;MathCache.restand();return m;},e=>{this.fail();throw e;});
    return this.p;
  },
  async load(){
    if(!this.cfg&&!(window.MathJax&&window.MathJax.version)){
      window.MathJax={startup:{typeset:false},svg:{fontCache:'none'},options:{enableMenu:false},tex:{packages:{'[-]':['html','require','noundefined','newcommand','action']}}};
      this.cfg=true;
    }
    for(const url of MATHJAX_URLS){
      if(window.MathJax&&window.MathJax.version) break;/* a copy has run: never a second one */
      const t0=Date.now(),ac=new AbortController(),tm=setTimeout(()=>ac.abort(),this.ms);
      let text;
      try{
        const r=await fetch(url,{signal:ac.signal,credentials:'omit'});
        if(!r.ok) throw new Error('http');
        text=await r.text();
      }catch(e){continue;}finally{clearTimeout(tm);}
      /* a blob: script, not inline text: an error inside inline code would carry the page's own file name */
      const u=URL.createObjectURL(new Blob([text],{type:'text/javascript'}));
      try{
        await new Promise((ok,bad)=>{const s=document.createElement('script');s.src=u;s.onload=()=>{s.remove();ok();};s.onerror=()=>{s.remove();bad(new Error('script'));};document.head.append(s);});
      }catch(e){continue;}finally{URL.revokeObjectURL(u);}
      const sp=Promise.resolve(window.MathJax.startup.promise);
      try{await mjRace(sp,Math.max(5000,this.ms-(Date.now()-t0)));}catch(e){
        /* startup finishing after the wait gave up: math comes back (no second toast) */
        sp.then(()=>{if(this.ready()&&(this.dead||this.failAt)){this.dead=false;this.failAt=0;this.p=null;MathCache.refitMissing();MathCache.restand();}},()=>{});
      }
      if(this.ready()) return window.MathJax;
      break;
    }
    if(window.MathJax&&window.MathJax.version) this.dead=true;
    throw new Error('unavailable');
  },
  fail(){
    this.p=null;this.failAt=Date.now();
    MathCache.drop();
    MathCache.refitMissing();
    if(!this.toasted){this.toasted=true;try{toast('Math couldn’t be loaded, so formulas show as typed.');}catch(e){}}
    clearTimeout(this.timer);
    if(!this.dead) this.timer=setTimeout(()=>{this.timer=0;MathCache.refitMissing();},this.win);
  }
};

/* ===== Typesetting and the cache ===== */
/* MathJax's own stylesheet isn't in Folio's page, so what its rules say for the elements it draws is written into the tree
   (fill, stroke and the stroke's width, dashes and caps), read from MathJax.svgStylesheet() once */
let MJ_RULES=null,mjCx=null,mjPx=null;
function mjRules(){
  if(MJ_RULES) return MJ_RULES;
  let txt='';
  try{txt=window.MathJax.svgStylesheet().textContent||'';}catch(e){}
  const rules=[],keep=/^(fill|stroke|stroke-width|stroke-dasharray|stroke-linecap|stroke-linejoin)$/;
  for(const m of txt.matchAll(/([^{}]+)\{([^{}]*)\}/g)){
    const decl={};let n=0;
    for(const d of m[2].split(';')){const i=d.indexOf(':');if(i<0) continue;const k=d.slice(0,i).trim();if(keep.test(k)){decl[k]=d.slice(i+1).trim();n++;}}
    if(n) rules.push({sels:m[1].split(',').map(s=>s.trim()).filter(Boolean),decl});
  }
  if(txt) MJ_RULES=rules;
  return rules;
}
const mjVal=s=>{const t=String(s).trim();return MJ_NUMRX.test(t)?parseFloat(t):t;};
/* a paint as 'currentColor', 'none', '#rrggbb' or 'rgba(r, g, b, a)': the browser's own reading through a canvas, with two
   sentinels to tell an invalid color from one that equals the sentinel; transparent becomes 'none', an invalid one currentColor */
function mjPaint(c){
  if(typeof c!=='string') return 'currentColor';
  const t=c.trim();
  if(/^currentcolor$/i.test(t)) return 'currentColor';
  if(t==='none') return 'none';
  try{
    const x=mjCx||(mjCx=document.createElement('canvas').getContext('2d'));
    x.fillStyle='#010203';x.fillStyle=t;let v=x.fillStyle;
    if(v==='#010203'){x.fillStyle='#040506';x.fillStyle=t;v=x.fillStyle;if(v==='#040506') return 'currentColor';}
    if(!/^#[0-9a-f]{6}$/i.test(v)&&!/^rgba\(/.test(v)){/* a form like color(srgb …) or oklch(…): its pixel */
      const y=mjPx||(mjPx=(()=>{const cv=document.createElement('canvas');cv.width=cv.height=1;return cv.getContext('2d',{willReadFrequently:true});})());
      y.clearRect(0,0,1,1);y.fillStyle=v;y.fillRect(0,0,1,1);
      const d=y.getImageData(0,0,1,1).data;
      v=d[3]===255?'#'+[d[0],d[1],d[2]].map(n=>n.toString(16).padStart(2,'0')).join(''):`rgba(${d[0]}, ${d[1]}, ${d[2]}, ${+(d[3]/255).toFixed(3)})`;
    }
    const m=/^rgba\(\s*[\d.]+\s*,\s*[\d.]+\s*,\s*[\d.]+\s*,\s*([\d.]+)\s*\)$/.exec(v);
    if(m&&parseFloat(m[1])===0) return 'none';
    return v.toLowerCase();
  }catch(e){return 'currentColor';}
}
/* MathJax's SVG element as the raw tree [tag, {attrs}, ...children] (a text element's content as its one string child):
   numbers as numbers, MathJax's stylesheet and inline style resolved into attributes, colors read by the browser */
function mjTree(svg){
  const rules=mjRules(),PROPS=['fill','stroke','stroke-width','stroke-dasharray','stroke-linecap','stroke-linejoin'];
  const one=(el,depth)=>{
    const at={};
    for(const a of el.attributes) at[a.name]=mjVal(a.value);
    for(const r of rules){
      let hit=false;
      for(const s of r.sels){try{if(el.matches(s)){hit=true;break;}}catch(e){}}
      if(hit) for(const k in r.decl) at[k]=mjVal(r.decl[k]);
    }
    const st=el.getAttribute('style');
    if(st) for(const d of st.split(';')){const i=d.indexOf(':');if(i<0) continue;const k=d.slice(0,i).trim();if(PROPS.includes(k)) at[k]=mjVal(d.slice(i+1));}
    for(const k of ['fill','stroke']) if(k in at) at[k]=mjPaint(String(at[k]));
    if('viewBox' in at) at.viewBox=el.getAttribute('viewBox');
    const tag=el.localName,out=[tag,at];
    if(tag==='text') out.push(el.textContent);
    else if(depth<200) for(const c of el.children) out.push(one(c,depth+1));
    return out;
  };
  return one(svg,0);
}
function mjTimeout(){return {err:'Folio couldn’t typeset this formula.',tr:1};}
/* The cache of typeset formulas, by mathKey: {w,a,d,t} (width, height above and depth below the baseline in em, and the cleaned
   tree), {err} (a TeX error or a formula Folio can't draw: kept), or {err,tr:1} (MathJax threw or didn't answer: this session
   only). Not on App, not in History: a formula is typeset again when it's missing. */
const MathCache={
  seq:0,map:new Map(),ld:new Map(),prev:new Map(),queue:[],queued:new Map(),running:false,landed:new Set(),landedPrev:false,lt:0,
  /* the entry for a formula; preview lookups see the preview entries too, other lookups promote one into the main map; an entry
     of the document in front, kept with it (a stand-in: `ld`; an older MathJax_V's with the same tree format too), stands in until
     MathJax's own lands. A transient failure (in the map or the preview entries) never hides a stand-in, and is never promoted over
     one. Never another document's stand-in. */
  get(tex,disp,o){
    const k=mathKey(tex,disp);
    let e=this.map.get(k);
    if(e&&!e.tr) return e;/* a transient failure never hides a stand-in */
    const pe=this.prev.get(k);
    if(pe&&(!pe.tr||!this.standin(tex,disp))){/* a transient preview entry too: it wins only when there is no stand-in */
      if(o&&o.preview){this.prev.delete(k);this.prev.set(k,pe);}
      else{this.prev.delete(k);this.map.set(k,pe);}
      return pe;
    }
    return this.standin(tex,disp)||e||null;
  },
  standin(tex,disp){
    const L=this.ld.get(App.docId);
    return L?(L.cur.get(mathKey(tex,disp))||L.old.get((disp?'D':'I')+'|'+tex)||null):null;
  },
  /* queue a formula that has no entry; the queue typesets one at a time */
  need(tex,disp,o){
    const pv=!!(o&&o.preview),k=mathKey(tex,disp);
    if(this.map.has(k)||(pv&&this.prev.has(k))) return;
    if(this.standin(tex,disp)&&!MathJaxLoad.ready()) return;/* a kept entry stands: MathJax isn't loaded just for that */
    const q=this.queued.get(k);
    if(q){if(!pv) q.preview=false;return;}
    const it={k,tex,disp,preview:pv};
    this.queue.push(it);this.queued.set(k,it);
    this.pump();
  },
  async pump(){
    if(this.running) return;
    this.running=true;
    try{
      while(this.queue.length){
        const it=this.queue.shift();
        let mj;
        try{mj=await MathJaxLoad.get();}catch(e){this.queued.delete(it.k);this.drop();break;}
        let ent;
        try{
          mj.texReset();
          ent=this.make(await mjRace(mj.tex2svgPromise(it.tex,{display:it.disp}),10000));
        }catch(e){ent=mjTimeout();}
        this.queued.delete(it.k);
        ent.id=++this.seq;
        this.put(it.k,ent,it.preview);
        await new Promise(r=>setTimeout(r,0));/* a macrotask between formulas: input and frames go on */
      }
    }catch(e){}
    finally{this.running=false;}
  },
  put(k,ent,preview){
    if(preview){
      this.prev.delete(k);this.prev.set(k,ent);
      while(this.prev.size>40) this.prev.delete(this.prev.keys().next().value);
      this.landedPrev=true;
    }else{this.map.set(k,ent);this.landed.add(k);}
    this.land();
  },
  /* an entry from MathJax's container node */
  make(node){
    const bad={err:'Folio can’t draw part of this formula.'};
    const svg=node&&node.querySelector&&node.querySelector('svg');
    if(!svg) return bad;
    const me=svg.querySelector('[data-mml-node="merror"]');
    if(me) return {err:String(me.getAttribute('data-mjx-error')||me.getAttribute('title')||'This formula has an error.').slice(0,500)};
    const c=mjClean(mjTree(svg));
    if(!c.t||c.lost.length) return bad;
    const vb=String(c.t[1].viewBox||'').split(' ').map(Number);
    if(vb.length!==4||!vb.every(isFinite)) return bad;
    const w=vb[2]/1000,a=-vb[1]/1000,d=(vb[3]+vb[1])/1000;
    if(![w,a,d].every(isFinite)||w<0) return bad;
    return {w,a,d,t:c.t};
  },
  /* entries land in batches: the objects that use them are laid out again, as a font arriving does (no History step, no change mark) */
  land(){
    if(this.lt) return;
    this.lt=setTimeout(()=>{
      this.lt=0;
      const L=this.landed,pv=this.landedPrev;
      this.landed=new Set();this.landedPrev=false;
      try{
        const uses=o=>mathSegs(o.text).some(s=>{if(s.k!=='m') return false;const k=mathKey(o.text.slice(s.ta,s.tb),s.disp);return L.has(k)&&!(this.map.get(k)||{}).tr;});
        if(L.size) refitMath(o=>mathSegs(o.text).some(s=>s.k==='m'&&L.has(mathKey(o.text.slice(s.ta,s.tb),s.disp))));
        else if(pv) Overlay.update();
        /* a kept document keeps what just landed: a library save without a change mark (with autosave off nothing, or the chip would turn to Save) */
        if(L.size&&Lib.on()&&Lib.inLib&&mathObjs().some(([p,o])=>uses(o))){Lib.ver++;Lib.schedule();}
      }catch(e){}
    },30);
  },
  /* MathJax is ready: the formulas of the document in front that show a kept entry are typeset again */
  restand(){
    if(!(MathPrefs.on&&MathJaxLoad.ready())) return;
    for(const [p,o] of mathObjs()) for(const s of mathSegs(o.text)) if(s.k==='m'){
      const t=o.text.slice(s.ta,s.tb),k=mathKey(t,s.disp);
      if(!this.map.has(k)&&(!this.prev.has(k)||this.prev.get(k).tr)&&this.standin(t,s.disp)) this.need(t,s.disp);
    }
  },
  /* a failed load: nothing is waiting for MathJax any more */
  drop(){this.queue.length=0;this.queued.clear();},
  /* objects with a formula that has no entry are laid out again (they show as typed, or ask again) */
  refitMissing(){refitMath(o=>mathSegs(o.text).some(s=>s.k==='m'&&!this.get(o.text.slice(s.ta,s.tb),s.disp)));},
  /* what a document keeps for offline use (M18): the entries of the formulas in its text objects, by key; entries of an older MathJax_V keep
     their own key. Never a transient entry or one that only the preview made. null without any. */
  kept(){
    const out={};
    for(const [p,o] of mathObjs()) for(const s of mathSegs(o.text)){
      if(s.k!=='m') continue;
      const tex=o.text.slice(s.ta,s.tb),dm=s.disp?'D':'I';
      let e=this.map.get(mathKey(tex,s.disp)),key=mathKey(tex,s.disp);
      if(!e||e.tr){const sd=this.standin(tex,s.disp);if(sd){e=sd;key=(sd.v||MJ_V)+'|'+dm+'|'+tex;}}
      if(!e||e.tr||key in out) continue;
      out[key]=typeof e.err==='string'?{err:e.err}:{w:e.w,a:e.a,d:e.d,t:e.t};
    }
    return Object.keys(out).length?out:null;
  },
  /* the entries of a library state (untrusted: a backup can come from anywhere): each is checked on its own and skipped when wrong */
  load(m,docId){
    if(!docId) return;
    this.ld.delete(docId);
    if(!m||typeof m!=='object'||Array.isArray(m)) return;
    const cur=new Map(),old=new Map();
    let n=0;
    for(const k of Object.keys(m)){
      if(++n>5000) break;
      try{
        const km=/^([^|]{1,200})\|([DI])\|/.exec(k),e=m[k];
        if(!km||k.length>20000||!/\/t1$/.test(km[1])||!e||typeof e!=='object') continue;
        let ent;
        if(typeof e.err==='string'){if(e.err.length>500||e.tr) continue;ent={err:e.err};}
        else{
          const {w,a,d}=e;
          if(![w,a,d].every(v=>typeof v==='number'&&isFinite(v))||w<0||w>1000||Math.abs(a)>1000||Math.abs(d)>1000||!Array.isArray(e.t)) continue;
          const c=mjClean(e.t);
          if(!c.t||c.lost.length) continue;
          ent={w,a,d,t:c.t};
        }
        ent.id=++this.seq;ent.ld=true;
        if(km[1]===MJ_V) cur.set(k,ent);
        else{ent.v=km[1];old.set(km[2]+'|'+k.slice(km[0].length),ent);}
      }catch(x){}
    }
    this.ld.set(docId,{cur,old});
  },
  /* a document closed for good: its stand-ins go */
  forget(docId){this.ld.delete(docId);}
};

/* the typeset formulas a document keeps for offline use go into its library state (state.math), also when it is saved while parked
   (Docs.saveParked lends App.pages), duplicated or backed up; Lib.open reads them back through MathCache.load */
{
  const pk0=Lib.pack;
  Lib.pack=function(){
    const P=pk0.apply(this,arguments);
    try{const m=MathCache.kept();if(m){P.state.math=m;P.size+=JSON.stringify(m).length;}}catch(e){}
    return P;
  };
}

/* ===== The controls and the screen (v1.9.0 step 2b) ===== */
/* New text takes the flag (Add text, Text box, plain-text paste, the Date tool), while "Typeset $…$ in new text" is on */
{const mk0=mkText;mkText=function(...a){const o=mk0.apply(this,a);if(MathPrefs.newOn) o.math=true;return o;};}
/* Settings › Math, directly after Documents */
Settings.more.unshift(({sec,note,tog})=>sec('Math',
  tog('Typeset math',MathPrefs.on,v=>MathPrefs.set('mathOn',v)),
  tog('Typeset $…$ in new text',MathPrefs.newOn,v=>MathPrefs.set('mathNew',v)),
  note('With math off, formulas show and save as you typed them. Text made before keeps its own setting: switch it in the text panel.')));
bus.on('restore',()=>{MathEdit.src=null;try{MathPrev.unlisten();}catch(e){}});

const MX_ERR='#d93025';
const mxFd=(c,fdx)=>fdx&&c&&c!=='none'&&!/^currentcolor$/i.test(c)?fdInv(c):c;
/* the cleaned tree as an svg element: createElementNS and setAttribute of what mjClean kept, never the raw MathJax node.
   Explicit colors go through fdInv under forced dark (the browser's filter turns them back); currentColor and none stay. */
function mathSvg(e,fdx){
  const NS='http://www.w3.org/2000/svg';
  const one=(n,root)=>{
    const tag=n[0];
    if(!MJ_TAGS.has(tag)) return null;
    const el=document.createElementNS(NS,tag),at=n[1]||{};
    for(const k in at){
      if(!/^[a-zA-Z][a-zA-Z-]*$/.test(k)) continue;
      if(root&&(k==='width'||k==='height'||k==='x'||k==='y'||k==='style')) continue;
      let v=at[k];
      if(typeof v==='number'&&!isFinite(v)) continue;
      if(k==='fill'||k==='stroke') v=mxFd(String(v),fdx);
      el.setAttribute(k,String(v));
    }
    if(tag==='text'){el.textContent=typeof n[2]==='string'?n[2]:'';return el;}
    for(let i=2;i<n.length;i++){if(Array.isArray(n[i])){const c=one(n[i],false);if(c) el.append(c);}}
    return el;
  };
  return one(e.t,true);
}
/* the object's lines from a math layout: text, typeset formulas (an svg on a zero-height inline box, so the line's baseline is the formula's),
   and formulas that wait, failed or are off, as their shown string */
function mathBuild(o,tx,L,fdx){
  const I=PdfFonts.use(o);
  tx.textContent='';
  L.segs.forEach((segs,i)=>{
    const ln=h('div','ln');
    if(L.ex[i]) ln.style.paddingTop=zpx(L.ex[i]);
    if(L.eb[i]) ln.style.paddingBottom=zpx(L.eb[i]);
    if(L.al[i]==='center') ln.style.textAlign='center';
    for(const g of segs){
      if(g.k==='t'||g.k==='d'){const s=g.k==='d'?'$':g.s;ln.append(document.createTextNode(I?pfShow(I,s):s));}
      else if(g.st==='ok'){
        const sv=mathSvg(g.e,fdx);
        if(!sv){ln.append(h('span','mx-err',g.src));continue;}
        const k=o.size,w=g.e.w*k,a=g.e.a*k,d=g.e.d*k,sp=h('span','mx');
        sp.style.width=zpx(w);
        sv.style.cssText=`position:absolute;left:0;bottom:calc(-1 * ${zpx(d)});width:${zpx(w)};height:${zpx(a+d)};overflow:visible`;
        sv.setAttribute('aria-hidden','true');
        sp.append(sv);ln.append(sp);
      }else{
        const sp=h('span',g.st==='wait'?'mx-wait':g.st==='err'?'mx-err':'mx-off');
        sp.textContent=g.s;
        if(g.st==='err'){sp.title=String(g.e&&g.e.err||'');if(fdx) sp.style.color=fdInv(MX_ERR);}
        else if(g.st==='off') sp.title='Math couldn’t be loaded';
        ln.append(sp);
      }
    }
    if(!ln.firstChild) ln.append(document.createTextNode('\u200b'));
    tx.append(ln);
  });
}
/* the paint wrapper: outermost, so text.js's paint (and comments.js's and look.js's wrappers) stay as they were */
{
  const p0=ObjTypes.text.paint;
  ObjTypes.text.paint=function(o,el,v){
    const tx=el.firstChild;
    try{if(tx&&tx._mk&&!(mathFor(o)&&layoutText(o).y)){tx._mk=null;tx._k=null;}}catch(e){}/* back to plain lines (an edit began, math went off) */
    const r=p0.call(this,o,el,v);
    try{
      if(tx&&mathFor(o)){
        const L=layoutText(o);
        if(L.y){
          const fdx=tx.classList.contains('fdx'),k=tx._k+'|'+L.m+'|'+(fdx?1:0);
          if(tx._mk!==k){tx._mk=k;mathBuild(o,tx,L,fdx);}
        }
      }
    }catch(e){}
    return r;
  };
}
/* editing: the textarea, the box and the painted lines all show the source while an object with math is edited */
{
  const st0=TextEdit.start,dn0=TextEdit.done;
  TextEdit.start=function(o,p,opt){
    let was=false;
    try{was=mathFor(o);}catch(e){}
    const r=st0.apply(this,arguments);
    try{
      if(this.on&&this.on.o===o&&o.math===true){
        MathEdit.src=o;
        if(was){fitText(o);paintObj(viewOf(p),o);this.style();}
        MathPrev.listen(this.on);
      }
    }catch(e){}
    return r;
  };
  TextEdit.done=function(){
    const S=this.on;
    try{MathPrev.unlisten();}catch(e){}
    try{
      if(S&&S.o===MathEdit.src){
        const o=S.o;MathEdit.src=null;
        const O=JSON.parse(S.orig);
        const same=JSON.stringify({...o,x:O.x,y:O.y,w:O.w,h:O.h})===S.orig;
        if(same){o.x=O.x;o.y=O.y;o.w=O.w;o.h=O.h;}
        else fitText(o);
        paintObj(viewOf(S.p),o);
        if(same) S.orig=JSON.stringify(o);/* a refit by a formula that landed during the edit is no change */
      }
    }catch(e){}
    return dn0.apply(this,arguments);
  };
}
/* The preview (M9): while the caret is inside a formula of the text being edited, or after an opener with TeX typed so far, the formula
   shows typeset in a small popover under the box (or the bar), through the cache's preview entries. It never loads MathJax for
   "$5 and $10": the TeX so far must not start with a digit and must hold one of \ ^ _ { }. */
const MathPrev={
  un:null,
  /* what the caret is in: {tex,disp} or null */
  at(text,caret){
    const sg=mathSegs(text);
    for(const s of sg) if(s.k==='m'&&s.a<caret&&caret<s.b){const tex=text.slice(s.ta,s.tb);return tex.trim()?{tex,disp:!!s.disp}:null;}
    const op=mathOpenAt(text,caret);
    if(!op) return null;
    const tex=text.slice(op.ta,op.tb);
    if(!tex.trim()||/^\d/.test(tex)||!/[\\^_{}]/.test(tex)) return null;
    return {tex,disp:!!op.disp};
  },
  /* keyup, pointerup and selectionchange move the caret without an input event */
  listen(S){
    this.unlisten();
    const ta=S.ta,go=debounce(()=>{if(TextEdit.on===S) Overlay.update();},80),sc=()=>{if(document.activeElement===ta) go();};
    ta.addEventListener('keyup',go);ta.addEventListener('pointerup',go);document.addEventListener('selectionchange',sc);
    this.un=()=>{ta.removeEventListener('keyup',go);ta.removeEventListener('pointerup',go);document.removeEventListener('selectionchange',sc);};
  },
  unlisten(){if(this.un){const f=this.un;this.un=null;f();}Overlay.outl?.querySelectorAll('.mx-prev').forEach(e=>e.remove());},
  draw(S){
    const o=S.o,ta=S.ta;
    if(!o.math||!MathPrefs.on||o.patch) return;
    const hit=this.at(ta.value,ta.selectionEnd);
    if(!hit) return;
    let e=MathCache.get(hit.tex,hit.disp,{preview:true}),off=false;
    if(!e){if(MathJaxLoad.off()) off=true;else MathCache.need(hit.tex,hit.disp,{preview:true});}
    else if(e.ld) MathCache.need(hit.tex,hit.disp,{preview:true});
    const d=$('#desk'),z=App.z,box=h('div','mx-prev');
    if(e&&e.err){box.classList.add('mx-prev-err');box.textContent=e.err;}
    else if(e){
      const fs=Math.max(14,o.size*z),k=Math.min(1,d.clientWidth*.9/Math.max(1,e.w*fs)),w=e.w*fs*k,hh=(e.a+e.d)*fs*k,sv=mathSvg(e,false);
      if(!sv){box.classList.add('mx-prev-err');box.textContent='Folio can’t draw part of this formula.';}
      else{
        const sp=h('div','mx-prev-f');sp.style.cssText=`width:${w}px;height:${hh}px`;
        sv.style.cssText=`display:block;width:${w}px;height:${hh}px;overflow:visible`;sv.setAttribute('aria-hidden','true');sp.append(sv);box.append(sp);
      }
    }else{box.classList.add('mx-prev-note');box.textContent=off||MathJaxLoad.off()?'Math couldn’t be loaded':'Typesetting…';}
    box.style.visibility='hidden';box.style.maxWidth=Math.max(120,d.clientWidth*.9)+'px';
    Overlay.outl.append(box);
    /* placed from the bar's real position, and kept inside the visible desk */
    const c=deskPt(viewOf(S.p),o.x+o.w/2,o.y+o.h/2),W=o.w*z,H=o.h*z,ang=(rotOf(S.p)+(o.rot||0))*D2R;
    const hw=(Math.abs(W*Math.cos(ang))+Math.abs(H*Math.sin(ang)))/2,hh2=(Math.abs(W*Math.sin(ang))+Math.abs(H*Math.cos(ang)))/2;
    const bar=Overlay.bar,bt=parseFloat(bar.style.top),bh=bar.offsetHeight,barOk=!bar.hidden&&isFinite(bt),barBelow=barOk&&bt>=c.y;
    const pw=box.offsetWidth,ph=box.offsetHeight,top0=d.scrollTop+6,bot0=d.scrollTop+d.clientHeight-6;
    let y=barBelow?bt+bh+6:c.y+hh2+6;
    if(y+ph>bot0) y=barOk&&!barBelow?bt-6-ph:c.y-hh2-6-ph;
    y=clamp(y,top0,Math.max(top0,bot0-ph));
    const x=clamp(c.x-pw/2,d.scrollLeft+6,Math.max(d.scrollLeft+6,d.scrollLeft+d.clientWidth-pw-6));
    box.style.left=x+'px';box.style.top=y+'px';box.style.visibility='';
  }
};
{
  const dr0=TextEdit.draw;
  TextEdit.draw=function(v){
    dr0.apply(this,arguments);
    try{if(this.on) MathPrev.draw(this.on);}catch(e){}
  };
}
/* the text panel: a Math switch for text with a formula, and the picture note from what is really shown */
{
  const t0=ObjTypes.text.panel;
  ObjTypes.text.panel=(o,p,lk)=>{
    const res=t0(o,p,lk);
    try{
      if(o.patch||!mathSegs(String(o.text||'')).some(s=>s.k!=='t')) return res;
      const sec=res.matches&&res.matches('.sec')?res:res.querySelector('.sec');
      if(!sec) return res;
      if(mathFor(o)){/* typeset formulas are paths, not pictures */
        const L=layoutText(o),shown=L.segs.map(ss=>ss.map(g=>g.k==='t'?g.s:g.k==='d'?'$':g.st==='ok'?'':g.s).join('')).join('\n');
        sec.querySelector('.ppi')?.remove();
        const pics=picturesOf(shown,hasFor(PdfFonts.use(o),PdfFonts.twinOf(o)));
        if(pics.length) sec.append(h('p','ppi',h('span',{html:icon('info','i s')}),h('span',null,`These characters (${pics.slice(0,5).join(' ')}) are saved as pictures: they look the same, and the text can still be searched and copied.`)));
      }
      const on=o.math===true,label='Typeset $…$ as math';
      const b=h('button',{type:'button',class:'ib sm mx-sw','aria-pressed':String(on),title:label,'aria-label':label,disabled:lk||TextEdit.on?.o===o||null},label);
      b.addEventListener('click',()=>{
        History.push(on?'Show math source':'Typeset math');
        if(on) delete o.math;else o.math=true;
        fitText(o);objsChanged(p);Inspector.render();
      });
      sec.append(h('div','op-row',h('span','lab','Math'),b));
    }catch(e){}
    return res;
  };
}

/* ===== Saving (v1.9.0 step 3b) ===== */
/* the union of two boxes [x0,y0,x1,y1] (either may be null), in an object's own frame */
function mathBoxUnion(a,b){return !a?b:!b?a:[Math.min(a[0],b[0]),Math.min(a[1],b[1]),Math.max(a[2],b[2]),Math.max(a[3],b[3])];}
/* an annotation's Rect (page units, edited in place) widened to hold the formulas drawn outside its box; M maps the object's frame to the page */
function mathRect(rect,mb,M){
  const xs=[],ys=[];
  for(const [x,y] of [[mb[0]-1,mb[1]-1],[mb[2]+1,mb[1]-1],[mb[0]-1,mb[3]+1],[mb[2]+1,mb[3]+1]]){xs.push(M[0]*x+M[2]*y+M[4]);ys.push(M[1]*x+M[3]*y+M[5]);}
  const x0=Math.min(...xs),y0=Math.min(...ys),x1=Math.max(...xs),y1=Math.max(...ys);
  if(![x0,y0,x1,y1].every(isFinite)) return;
  rect[0]=Math.min(rect[0],Math.floor(x0*100)/100);rect[1]=Math.min(rect[1],Math.floor(y0*100)/100);
  rect[2]=Math.max(rect[2],Math.ceil(x1*100)/100);rect[3]=Math.max(rect[3],Math.ceil(y1*100)/100);
}
/* One typeset formula in page content (after its object's ET, inside the object's q): the ActualText span holding the invisible run of
   the source (so a reader finds the TeX once), the paths, and the formula's own text (\text and the like). In an appearance stream (this.ap)
   the span and the run are left out: the annotation's /Contents holds the text. d: {g (the layout's segment), r (mathOps), x, y}. */
PageOps.prototype.mathDraw=async function(o,d){
  const {g,r}=d;
  if(r.box) this.mb=mathBoxUnion(this.mb,r.box);
  const span=!this.ap;
  let s='';
  if(span){
    const F=this.w.ocrFont(),src=String(g.src);
    s+=mathActual(src)+`q\nBT\n3 Tr\n${this.font(F)} ${nf(o.size)} Tf\n1 0 0 -1 ${nf(d.x)} ${nf(d.y)} Tm ${nf(ocrTz(g.e.w*o.size,[...src].length,o.size))} Tz <${ocrHex(src,F.codes)}> Tj\nET\nQ\n`;
  }
  s+=r.ops;
  for(const t of r.texts) s+=await this.mathText(o,t);
  return s+(span?'EMC\n':'');
};
/* a formula's text item as text of its size, color and family; characters the standard fonts lack become picture glyphs */
PageOps.prototype.mathText=async function(o,t){
  const style={font:t.fam==='monospace'?'mono':t.fam==='sans-serif'?'sans':'serif',bold:!!t.bold,italic:!!t.italic},f=await this.w.font(style);
  const M=await mixedRuns(t.s,{w:this.w,o:style,f,size:t.fs,I:null,T:null,kern:'none'});
  const ops=this.runLine(M.runs,{f,fs:t.fs,I:null,pr:null,T:null,st:{cur:null}},dx=>`1 0 0 -1 ${nf(t.x+dx)} ${nf(t.y)} Tm `);
  return ops?'BT\n'+pdfFill(rgbOf(t.fill)?t.fill:o.color||'#000')+ops+'ET\n':'';
};
/* one transparency group per object when it has a typeset formula and is drawn under opacity or a blend: overlapping pieces of a stretchy
   delimiter then stay single-layer dark, as on screen (CSS opacity is per element) */
{
  const pg0=PageOps.prototype.picGroupWanted;
  PageOps.prototype.picGroupWanted=function(o){
    if(PicG.off||!(o.opacity<1||this._bm)) return false;
    let L=null;
    try{if(mathFor(o)) L=layoutText(o);}catch(e){}
    if(!L||!L.m) return pg0.call(this,o);
    if(L.segs.some(ss=>ss.some(g=>g.k==='m'&&g.st==='ok'))) return true;
    const has=hasFor(PdfFonts.use(o),PdfFonts.twinOf(o));/* pictures in the text that is really written, not in TeX that is typeset */
    return L.segs.some(ss=>picUnits(ss.map(g=>g.k==='t'?g.s:g.k==='d'?'$':g.s).join('').replace(/\s+$/,''),has).some(u=>u.k==='pic'));
  };
}
/* Before a file is made: an open formula editor is closed (its source would be written as text), and every formula of the pages is
   typeset, or MathJax found unreachable; then the objects are fitted, so their stored boxes match what the screen shows */
async function mathBeforeBuild(pages){
  if(!Array.isArray(pages)||!pages.length) return;
  const E=MathEdit.src;
  if(E&&pages.some(p=>p.objs&&p.objs.includes(E))){try{await TextEdit.done();}catch(e){}}
  const objs=[],need=[];
  for(const p of pages) for(const o of p.objs||[]) if(mathFor(o)) objs.push(o);
  if(!objs.length) return;
  for(const o of objs) for(const s of mathSegs(o.text)) if(s.k==='m'){const tex=o.text.slice(s.ta,s.tb),e=MathCache.get(tex,s.disp);if(!e) need.push([tex,s.disp]);else if(e.ld) MathCache.need(tex,s.disp);}
  if(need.length){
    Busy.start('Typesetting math…');
    try{
      for(const [t,d] of need) MathCache.need(t,d);
      const t0=Date.now(),lim=(MathJaxLoad.ms+5000)*MATHJAX_URLS.length+10000*need.length+5000;/* per address: its wait and the 5 s startup minimum */
      while(need.some(([t,d])=>!MathCache.get(t,d))&&!MathJaxLoad.off()&&Date.now()-t0<lim) await new Promise(r=>setTimeout(r,40));
    }finally{Busy.end();}
  }
  for(const o of objs) fitText(o);
}
{
  const b0=PdfWriter.prototype.build;
  PdfWriter.prototype.build=async function(pages,...a){
    try{await mathBeforeBuild(pages);}catch(e){}
    return b0.call(this,pages,...a);
  };
}
