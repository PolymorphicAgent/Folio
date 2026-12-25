
/* ===== Stage 4 part 5: content streams =====
   A tokenizer and operation parser for page content (binary strings, one character per byte, so untouched bytes are
   copied exactly), with the transform followed through q, Q and cm. Saving uses it so a page with images taken out of
   the PDF keeps its own content: each image's Do (or inline image) is found by where it lands, then dropped, or drawn
   again in place for the object it became, so it keeps its stacking. */

/* ===== Content streams (pure, unit-tested) ===== */
const CSW=c=>c===0||c===9||c===10||c===12||c===13||c===32;
const CSD=c=>c===40||c===41||c===60||c===62||c===91||c===93||c===123||c===125||c===47||c===37;
/* One token at i: {k: 'v' (value) | 'o' (operator) | '[' | ']' | '<<' | '>>' | 'x' (stray delimiter), v, s, e}, or null at the end.
   Values: numbers, booleans, null, {name}, {str} (bytes as characters; hex: true for <…>) */
function csTok(src,i){
  const n=src.length;
  for(;;){
    while(i<n&&CSW(src.charCodeAt(i))) i++;
    if(i>=n) return null;
    if(src.charCodeAt(i)!==37) break;
    while(i<n&&src.charCodeAt(i)!==10&&src.charCodeAt(i)!==13) i++;
  }
  const s=i,c=src.charCodeAt(i);
  if(c===40){/* a literal string: balanced parentheses, backslash escapes */
    let d=1,out='';i++;
    while(i<n){
      const ch=src[i];
      if(ch==='\\'){
        const x=src[i+1],E={n:'\n',r:'\r',t:'\t',b:'\b',f:'\f'};
        if(x===undefined){i++;break;}
        if(E[x]){out+=E[x];i+=2;}
        else if(x>='0'&&x<='7'){let k=i+1,o='';while(k<i+4&&src[k]>='0'&&src[k]<='7') o+=src[k++];out+=String.fromCharCode(parseInt(o,8)&255);i=k;}
        else if(x==='\r') i+=src[i+2]==='\n'?3:2;
        else if(x==='\n') i+=2;
        else{out+=x;i+=2;}
        continue;
      }
      if(ch==='(') d++;
      else if(ch===')'&&!--d){i++;break;}
      out+=ch;i++;
    }
    return {k:'v',v:{str:out},s,e:i};
  }
  if(c===60&&src.charCodeAt(i+1)===60) return {k:'<<',s,e:i+2};
  if(c===62&&src.charCodeAt(i+1)===62) return {k:'>>',s,e:i+2};
  if(c===60){
    const j=src.indexOf('>',i),hx=src.slice(i+1,j<0?n:j).replace(/[^0-9a-fA-F]/g,'');
    let out='';for(let k=0;k<hx.length;k+=2) out+=String.fromCharCode(parseInt(hx[k]+(hx[k+1]||'0'),16));
    return {k:'v',v:{str:out,hex:true},s,e:j<0?n:j+1};
  }
  if(c===91) return {k:'[',s,e:i+1};
  if(c===93) return {k:']',s,e:i+1};
  if(c===47){
    let k=i+1;while(k<n&&!CSW(src.charCodeAt(k))&&!CSD(src.charCodeAt(k))) k++;
    return {k:'v',v:{name:src.slice(i+1,k).replace(/#([0-9a-fA-F]{2})/g,(_,x)=>String.fromCharCode(parseInt(x,16)))},s,e:k};
  }
  if(CSD(c)) return {k:'x',s,e:i+1};
  let k=i;while(k<n&&!CSW(src.charCodeAt(k))&&!CSD(src.charCodeAt(k))) k++;
  const w=src.slice(i,k);
  if(/^[+-]?(\d+\.?\d*|\.\d+)$/.test(w)) return {k:'v',v:+w,s,e:k};
  if(w==='true'||w==='false') return {k:'v',v:w==='true',s,e:k};
  if(w==='null') return {k:'v',v:null,s,e:k};
  return {k:'o',v:w,s,e:k};
}
function csDict(a){const d={};for(let k=0;k+1<a.length;k+=2) d[a[k]?.name??String(a[k])]=a[k+1];return d;}
/* The operations of a stream: [{op, args, s, e}], s…e spanning the operands and the operator. An inline image is one
   operation, 'BI', with args [its dictionary] and the whole BI … ID … EI block in s…e. */
function csOps(src){
  const ops=[],st=[];
  let args=[],a0=-1,i=0;
  const put=v=>{if(st.length) st[st.length-1].push(v);else args.push(v);};
  for(let t;(t=csTok(src,i));){
    i=t.e;
    if(!st.length&&a0<0) a0=t.s;
    if(t.k==='v') put(t.v);
    else if(t.k==='['||t.k==='<<'){const a=[];a.d=t.k==='<<';st.push(a);}
    else if(t.k===']'||t.k==='>>'){const a=st.pop();if(a) put(a.d?csDict(a):a);}
    else if(t.k==='o'){
      if(st.length){st[st.length-1].push({op:t.v});continue;}
      if(t.v==='BI'){
        const D=[];
        let u;
        while((u=csTok(src,i))&&!(u.k==='o'&&u.v==='ID')){i=u.e;D.push(u.k==='o'?{name:u.v}:u.v);}
        let e=src.length,found=false,ahx=null;
        if(u){/* the data starts one byte after ID and ends at an EI followed by what looks like content again (PDF.js looks about 10 bytes ahead) */
          ahx=/\/(?:F|Filter)\s*\[?\s*\/(AHx|ASCIIHexDecode|A85|ASCII85Decode)(?![^\s\/\[\]<>()%])/.exec(src.slice(a0,u.s));
          const re=/(?:[\0\t\n\f\r ]|>)EI(?=[\0\t\n\f\r ]|$)/g;
          /* an ASCIIHex or ASCII85 image ends at its marker ('>' or '~>'), and its EI may follow with no space */
          let from=u.e;
          if(ahx){const eod=src.indexOf(/^A85|^ASCII85/.test(ahx[1])?'~>':'>',u.e);if(eod>=0) from=eod;}
          re.lastIndex=from;
          for(let m;(m=re.exec(src));){
            if(m[0][0]==='>'&&!ahx) continue;
            if(!/[^\t\n\r\x20-\x7e]/.test(src.slice(m.index+m[0].length,m.index+m[0].length+10))){e=m.index+m[0].length;found=true;break;}
          }
        }
        if(!found) ops.bad=true;
        else if(!ahx){/* PDF.js needs no whitespace before EI (findDefaultInlineStreamEnd): where it ends the image first, the operations after it differ from what a viewer reads, so the stream is bad */
          const pj=/EI(?=[\n\r ])/g;
          pj.lastIndex=u.e;
          for(let m;(m=pj.exec(src));){
            if(m.index+2>=e) break;
            const f=src.slice(m.index+3,m.index+13).replace(/\0(?!\0)/g,'');
            if(!/[^\n\r\x20-\x7f]/.test(f)){ops.bad=true;break;}
          }
        }
        ops.push({op:'BI',args:[csDict(D)],s:a0,e});i=e;
      }else ops.push({op:t.v,args,s:a0,e:t.e});
      args=[];a0=-1;
    }
  }
  return ops;
}
/* Where each image is painted: [{i (operation index), name (XObject name; null for an inline image), C (the transform)}] */
function csImages(ops,isImage){
  const out=[],st=[];
  let C=[1,0,0,1,0,0];
  ops.forEach((o,i)=>{
    if(o.op==='q') st.push(C);
    else if(o.op==='Q'){if(st.length) C=st.pop();}
    else if(o.op==='cm'){if(o.args.length===6&&o.args.every(x=>typeof x==='number')) C=mmul(C,o.args);}
    else if(o.op==='Do'){const nm=o.args[0]?.name;if(nm!=null&&isImage(nm)) out.push({i,name:nm,C});}
    else if(o.op==='BI') out.push({i,name:null,C});
  });
  return out;
}
/* The unit square under C, as an image's corners in page units (top-left, top-right, bottom-left, bottom-right) */
function csQuad(C,view){
  const P=(u,w)=>[C[0]*u+C[2]*w+C[4]-view[0],view[3]-(C[1]*u+C[3]*w+C[5])];
  return [...P(0,1),...P(1,1),...P(0,0),...P(1,0)];
}
function quadNear(a,b){
  if(!a||!b||a.length!==8||b.length!==8) return false;
  const t=Math.max(1,0.012*Math.max(Math.hypot(a[2]-a[0],a[3]-a[1]),Math.hypot(a[4]-a[0],a[5]-a[1])));
  return a.every((x,k)=>Math.abs(x-b[k])<=t);
}
/* A matrix written at full precision (a back block's inverse must undo the transform in force exactly: nf's 4 decimals would
   scale a block after a 612 x 792 image's cm by 2 to 3 %); no exponent notation, which PDF doesn't allow */
function cmExact(M){
  return M.map(v=>{
    const r=+v.toPrecision(12);
    if(!isFinite(r)||r===0) return '0';
    let t=String(r);
    if(/e/i.test(t)) t=r.toFixed(20).replace(/0+$/,'').replace(/\.$/,'');
    return t;
  }).join(' ')+' cm\n';
}
function minv(M){const [a,b,c,d,e,f]=M,D=a*d-b*c;if(!(Math.abs(D)>1e-12)) return null;return [d/D,-b/D,-c/D,a/D,(c*f-d*e)/D,(b*e-a*f)/D];}
/* The stream with some operations replaced: edits = [[operation index, new text]] */
function csReplace(src,ops,edits){
  let out='',at=0;
  for(const [i,txt] of [...edits].sort((x,y)=>ops[x[0]].s-ops[y[0]].s)){const o=ops[i];if(o.s<at) continue;out+=src.slice(at,o.s)+txt;at=o.e;}
  return out+src.slice(at);
}
/* Edits with one more text put in front of operation i's own (its edit, or else its bytes): the same operation can be edited and be the insertion point */
function csWithInsert(src,ops,edits,i,ins){
  const out=[];let hit=false;
  for(const e of edits){if(e[0]===i&&!hit){out.push([i,ins+e[1]]);hit=true;}else out.push(e);}
  if(!hit) out.push([i,ins+src.slice(ops[i].s,ops[i].e)]);
  return out;
}
/* Where the content could take a block of drawing that must land under everything painted after it. For each boundary before
   operation i (and the one after the last): {C (the transform in force), ok, pn (how many painting operations come before it)}.
   ok: not inside a text object or a path, and every clip in force either covers the whole page view
   (a rectangle, an axis-aligned four-point path, or the first subpath of an even-odd clip, which is how Folio cuts out
   redactions; 1 pt tolerance) or is one axis-aligned rectangle (re, or m l l l h) whose part inside the view and inside the margin
   clips already in force takes up at least half of the view (a margin clip: the block is then clipped to it like the page's own
   content; mg says one is in force). oc: the open /OC sequences' ids (each BDC gets its own), as a string: a boundary in an
   optional-content sequence is usable for an image inside that same sequence (the block then lives in the image's own layer). Any other clip (curves, several subpaths, the glyphs of a text object whose
   shown text was in render mode 4 to 7, however Tr is set back before ET) makes the boundaries after it not ok until its Q. */
function csWalk(ops,view){
  const out=[],st=[],W=view[2]-view[0],H=view[3]-view[1],K=[[1.01,1.01],[W-1.01,1.01],[1.01,H-1.01],[W-1.01,H-1.01]];
  let C=[1,0,0,1,0,0],bad=0,bt=false,tr=0,tc=false,pn=0,uid=0,ock='',bx=[0,0,W,H];const mc=[],full=[0,0,W,H];
  let path=null,pend=null;/* path: {n subpaths, first (covers the view), curved, rc (the one rectangle's corners), pl (the first subpath's points)}; pend: 'W' or 'W*' */
  const P=(X,Y)=>[C[0]*X+C[2]*Y+C[4]-view[0],view[3]-(C[1]*X+C[3]*Y+C[5])];
  const covers=(x,y,w,h)=>{
    const q=[...P(x,y),...P(x+w,y),...P(x,y+h),...P(x+w,y+h)];
    return K.every(k=>inQuad(q,{x:k[0],y:k[1]}));
  };
  /* four corners in order (view space) that make an axis-aligned rectangle → its box [x0,y0,x1,y1], else null */
  const box=q=>{
    if(!q||q.length!==4) return null;
    const e=0.01,h=(i,j)=>Math.abs(q[i][1]-q[j][1])<e,v=(i,j)=>Math.abs(q[i][0]-q[j][0])<e;
    if(!((h(0,1)&&v(1,2)&&h(2,3)&&v(3,0))||(v(0,1)&&h(1,2)&&v(2,3)&&h(3,0)))) return null;
    const xs=q.map(p=>p[0]),ys=q.map(p=>p[1]);
    return [Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)];
  };
  const num=a=>a.length>=4&&a.slice(-4).every(x=>typeof x==='number');
  const nums=(a,k)=>a.length>=k&&a.slice(-k).every(x=>typeof x==='number');
  const rectClip=()=>{
    if(!path||path.n!==1||path.curved) return false;
    let q=path.rc;
    if(!q&&path.pl){const l=path.pl;q=l.length===5&&Math.abs(l[4][0]-l[0][0])<0.01&&Math.abs(l[4][1]-l[0][1])<0.01?l.slice(0,4):l;}
    const b=box(q);
    if(!b) return false;
    if(K.every(k=>k[0]>=b[0]&&k[0]<=b[2]&&k[1]>=b[1]&&k[1]<=b[3])) return bx;/* covers the view: nothing changes */
    const n=[Math.max(b[0],bx[0]),Math.max(b[1],bx[1]),Math.min(b[2],bx[2]),Math.min(b[3],bx[3])];
    return n[2]>n[0]&&n[3]>n[1]&&(n[2]-n[0])*(n[3]-n[1])>=0.5*W*H?n:null;
  };
  for(let i=0;i<=ops.length;i++){
    out.push({C,ok:!bt&&!path&&!bad,pn,oc:ock,mg:bx.some((v,k)=>v!==full[k]),bx});
    const o=ops[i];
    if(!o) break;
    const a=o.args;
    switch(o.op){
      case 'q':st.push([C,bad,tr,bx]);break;
      case 'Q':if(st.length) [C,bad,tr,bx]=st.pop();break;
      case 'cm':if(a.length===6&&a.every(x=>typeof x==='number')) C=mmul(C,a);break;
      case 'BT':bt=true;tc=false;break;
      case 'Tr':tr=typeof a[0]==='number'?a[0]:0;break;
      case 'Tj':case 'TJ':case "'":case '"':if(tr>=4) tc=true;if(tr!==3&&tr!==7) pn++;break;/* glyphs in a mode of 4 to 7 add to the clip applied at ET */
      case 'ET':bt=false;if(tc) bad++;tc=false;break;
      case 'sh':case 'Do':case 'BI':pn++;break;
      case 'BMC':mc.push(0);break;
      case 'BDC':{const f=a[0]?.name==='OC';mc.push(f?++uid:0);if(f) ock=mc.filter(Boolean).join(',');break;}
      case 'EMC':if(mc.pop()) ock=mc.filter(Boolean).join(',');break;
      case 're':{
        const r=num(a)&&covers(...a.slice(-4)),[x,y,w,h]=num(a)?a.slice(-4):[0,0,0,0];
        path=path?{...path,n:path.n+1,rc:null,pl:null}:{n:1,first:r,curved:false,rc:num(a)?[P(x,y),P(x+w,y),P(x+w,y+h),P(x,y+h)]:null,pl:null};break;}
      case 'm':path=path?{...path,n:path.n+1,rc:null,pl:null}:{n:1,first:false,curved:false,rc:null,pl:nums(a,2)?[P(a[a.length-2],a[a.length-1])]:null};break;
      case 'l':
        if(path&&path.pl&&!path.closed&&nums(a,2)) path={...path,pl:[...path.pl,P(a[a.length-2],a[a.length-1])]};
        else path=path?{...path,curved:true}:{n:1,first:false,curved:true,rc:null,pl:null};
        break;
      case 'h':if(path) path={...path,closed:true};break;
      case 'c':case 'v':case 'y':path=path?{...path,curved:true}:{n:1,first:false,curved:true,rc:null,pl:null};break;
      case 'W':case 'W*':pend=o.op;break;
      case 'f':case 'F':case 'f*':case 'S':case 's':case 'B':case 'B*':case 'b':case 'b*':pn++;/* falls through */
      case 'n':
        if(pend&&!(path&&path.first&&(pend==='W*'||(path.n===1&&!path.curved)))){const nb=rectClip();if(nb) bx=nb;else bad++;}
        pend=null;path=null;break;
    }
  }
  return out;
}
/* The boundary to put a block before the first image (operation firstI) at, so that it lands under that image and under nothing
   else the page has painted: among the ok boundaries with no painting operation between them and firstI (usually before the
   image's own q and cm, where the transform is the page's) whose open /OC sequences are a prefix of the image's (so the block
   lives in the image's own layer when something was painted there, or outside every layer when nothing was), the one with the
   largest margin-clip box (bx) that contains the box in force at the image, the earliest when areas tie: a boundary with no
   margin clip in force has the whole view and wins, and a margin clip closed before the image is stepped out of even when
   another one stays open. -1 when there is none (every such boundary is cut away by a clip that stays in force, or inside a
   text object or a path), and the writer then puts the block after the content */
function csBackPoint(walk,firstI){
  const f=Math.min(firstI,walk.length-1);
  if(!(f>=0)) return -1;
  const fo=walk[f].oc||'',fb=walk[f].bx,ar=b=>(b[2]-b[0])*(b[3]-b[1]);
  let best=-1,ba=-1;
  for(let i=0;i<=f;i++){
    const w=walk[i];
    if(!w.ok||w.pn!==walk[f].pn||!(!w.oc||w.oc===fo||fo.startsWith(w.oc+','))) continue;
    if(!(w.bx[0]<=fb[0]+0.01&&w.bx[1]<=fb[1]+0.01&&w.bx[2]>=fb[2]-0.01&&w.bx[3]>=fb[3]-0.01)) continue;/* a clip elsewhere on the page, not the one the image sits in */
    const a=ar(w.bx);
    if(a>ba+0.01){best=i;ba=a;}
  }
  return best;
}
/* The most pixels a page saved as a picture because of a redaction may have: the phones' canvas limit, as in export and print */
const rasterCap=(w,h,mobile)=>Math.sqrt((mobile?16e6:25e6)/(w*h));
/* How many ems the glyphs of a run without widths could span along its line: one em a glyph, plus its Tc (and Tw for a one-byte code), and the TJ numbers.
   two: a two-byte font; id2: its encoding is an Identity, UCS2 or UTF16 CMap, which is two bytes a glyph for sure (any other code is read as up to as many glyphs as bytes) */
function csRunEm(rec,two,id2){
  const fs=Math.abs(rec.fs)||12,n=two&&id2?rec.by/2:rec.by;
  return Math.max(1,Math.ceil(n*(1+Math.abs(rec.tc||0)/fs+(two?0:Math.abs(rec.tw||0)/fs))+rec.adj/1000));
}
const csName=n=>'/'+String(n).replace(/[^\x21-\x7e]|[#()<>[\]{}/%]/g,c=>'#'+c.charCodeAt(0).toString(16).padStart(2,'0'));
/* ===== Text in content streams (stage 4 part 5b) =====
   Glyphs are placed as the PDF places them: text state (Tc, Tw, Tz, TL, Tf, Ts) is part of the graphics state, Tm and the
   line matrix live between BT and ET, and each glyph advances by (w0·Tfs + Tc + Tw for a one-byte space)·Th. */
/* Each text operation's pieces: [{i, F, fs, th, start (PDF point), lost (positions unknown after a font without widths), known,
   items: [{s (code bytes), adv (text-space advance), x, y (the glyph's middle, PDF space)} | {n (a TJ number)}]}].
   fontOf(name) → {two (two-byte codes), w(code) (width per unit size)} or null when its widths are unknown. */
function csText(ops,fontOf){
  const out=[],st=[];
  let C=[1,0,0,1,0,0],T={c:0,w:0,h:1,l:0,f:null,fs:0,r:0,tr:0},Tm=null,Tlm=null,lost=false;
  const move=(tx,ty)=>{Tlm=mmul(Tlm,[1,0,0,1,tx,ty]);Tm=Tlm;lost=false;};
  const show=(i,parts)=>{
    const F=T.f!=null?fontOf(T.f):null,M=()=>mmul(mmul(C,Tm),[T.fs*T.h,0,0,T.fs,0,T.r]),m0=M();
    const rec={i,F,M:m0,by:0,adj:0,fs:T.fs,th:T.h,start:[m0[0]*0.25+m0[2]*0.35+m0[4],m0[1]*0.25+m0[3]*0.35+m0[5]],o0:[m0[4],m0[5]],fn:T.f,tc:T.c,tw:T.w,tr:T.tr,lost,known:!!F,items:[]};
    for(const p of parts){
      if(typeof p==='number'){Tm=mmul(Tm,[1,0,0,1,-p/1000*T.fs*T.h,0]);rec.adj+=Math.abs(p);rec.items.push({n:p});continue;}
      const s=p?.str;
      if(s==null) continue;
      if(!F){lost=true;rec.by+=s.length;continue;}
      const step=F.two?2:1;
      for(let k=0;k+step<=s.length;k+=step){
        const b=s.slice(k,k+step),code=step===2?(b.charCodeAt(0)<<8)|b.charCodeAt(1):b.charCodeAt(0),w0=F.w(code),R=M();
        const adv=(w0*T.fs+T.c+(step===1&&code===32?T.w:0))*T.h;
        const G=(u,w)=>[R[0]*u+R[2]*w+R[4],R[1]*u+R[3]*w+R[5]];/* q: the glyph's box (0.85 em up, 0.25 down), PDF space */
        rec.items.push({s:b,ws:F.ws?!!F.ws(code):(step===1&&(code===32||code===160)),adv,x:R[0]*w0/2+R[2]*0.35+R[4],y:R[1]*w0/2+R[3]*0.35+R[5],ox:R[4],oy:R[5],gw:w0*Math.hypot(R[0],R[1]),em:Math.hypot(R[2],R[3]),q:[...G(0,0.85),...G(w0,0.85),...G(0,-0.25),...G(w0,-0.25)]});
        Tm=mmul(Tm,[1,0,0,1,adv,0]);
      }
    }
    out.push(rec);
  };
  ops.forEach((o,i)=>{
    const a=o.args,n=k=>typeof a[k]==='number'?a[k]:0;
    switch(o.op){
      case 'q':st.push({C,T:{...T}});break;
      case 'Q':{const g=st.pop();if(g){C=g.C;T=g.T;}break;}
      case 'cm':if(a.length===6&&a.every(x=>typeof x==='number')) C=mmul(C,a);break;
      case 'BT':Tm=Tlm=[1,0,0,1,0,0];lost=false;break;
      case 'ET':Tm=Tlm=null;break;
      case 'Tc':T.c=n(0);break;
      case 'Tw':T.w=n(0);break;
      case 'Tz':T.h=n(0)/100;break;
      case 'TL':T.l=n(0);break;
      case 'Ts':T.r=n(0);break;
      case 'Tr':T.tr=n(0);break;
      case 'Tf':T.f=a[0]?.name??null;T.fs=n(1);break;
      case 'Td':if(Tlm) move(n(0),n(1));break;
      case 'TD':if(Tlm){T.l=-n(1);move(n(0),n(1));}break;
      case 'Tm':if(Tlm&&a.length>=6){Tm=Tlm=[0,1,2,3,4,5].map(n);lost=false;}break;
      case 'T*':if(Tlm) move(0,-T.l);break;
      case 'Tj':if(Tm) show(i,[a[0]]);break;
      case 'TJ':if(Tm) show(i,Array.isArray(a[0])?a[0]:[]);break;
      case "'":if(Tm){move(0,-T.l);show(i,[a[0]]);}break;
      case '"':if(Tm){T.w=n(0);T.c=n(1);move(0,-T.l);show(i,[a[2]]);}break;
    }
  });
  return out;
}
const csHex=s=>{let h='';for(let k=0;k<s.length;k++) h+=s.charCodeAt(k).toString(16).padStart(2,'0');return '<'+h+'>';};
/* A text operation without the glyphs drop(item) picks, as TJ: each dropped glyph becomes a TJ offset of its advance,
   so the rest of the line keeps its place. null when nothing is dropped. */
function csDropText(o,rec,drop){
  if(rec.lost||!rec.known||!rec.fs||!rec.th) return null;
  const parts=[];
  let run='',gap=0,any=false;
  const flush=()=>{if(run){parts.push(csHex(run));run='';}};
  for(const it of rec.items){
    if(it.n!=null){flush();gap+=it.n;continue;}
    if(drop(it)){any=true;flush();gap-=it.adv/(rec.fs*rec.th)*1000;continue;}
    if(gap){parts.push(nf(gap));gap=0;}
    run+=it.s;
  }
  if(!any) return null;
  flush();
  if(gap) parts.push(nf(gap));
  return csLead(o)+'['+parts.join(' ')+'] TJ';
}
/* What a ' or " operation does besides showing text */
const csLead=o=>o.op==="'"?'T* ':o.op==='"'?`${nf(+o.args[0]||0)} Tw ${nf(+o.args[1]||0)} Tc T* `:'';
/* Whether dropping text operation i whole leaves the rest in place: the next text shown is placed afresh first */
function csSafe(ops,i){
  for(let k=i+1;k<ops.length;k++){const op=ops[k].op;if(op==='Tj'||op==='TJ') return false;if(['Td','TD','Tm','T*',"'",'"','ET','BT'].includes(op)) return true;}
  return true;
}
/* The cover (an Edit text patch: a box with rects in it, turned by rot) that point x, y (page units) falls in, or -1 */
function coverAt(covers,x,y){
  for(let k=0;k<covers.length;k++){
    const c=covers[k],[lx,ly]=rotVec(x-(c.x+c.w/2),y-(c.y+c.h/2),-(c.rot||0)),u=lx+c.w/2,w=ly+c.h/2;
    if((c.rects||[]).some(r=>u>=r[0]&&u<=r[0]+r[2]&&w>=r[1]&&w<=r[1]+r[3])) return k;
  }
  return -1;
}
/* Whether a glyph's origin x, y (page units) sits on one of a cover's baselines, [x0, y0, x1, y1, size, glyphs, reach, start reach, space before, space after]:
   within 0.4 em of the line, between its ends give or take 0.3 em. A whitespace glyph (ws) is left out when it lies before the start while whitespace stands before a span that itself starts with a letter, or past the end likewise (b[8], b[9]). Lines whose boxes overlap have different baselines. */
function onBase(B,x,y,ws){
  for(const b of B||[]){
    const L=Math.hypot(b[2]-b[0],b[3]-b[1]),ux=L>1e-6?(b[2]-b[0])/L:1,uy=L>1e-6?(b[3]-b[1])/L:0;/* a one-glyph baseline has no length: it's level */
    const px=x-b[0],py=y-b[1],u=px*ux+py*uy,d=Math.abs(px*uy-py*ux),s=b[4]||10,e=(b[6]??0.3)*s,e0=(b[7]??b[6]??0.3)*s;/* b[6]: how far past its end, b[7]: past its start (default b[6]), in em */
    if(ws&&((u<0&&b[8])||(u>L&&b[9]))) continue;/* a space the replaced span doesn't include (b[8]: one stands before it, b[9]: after it) */
    if(d<=0.4*s&&u>=-e0&&u<=L+e) return true;
  }
  return false;
}
const coverCount=o=>(o.base||[]).reduce((n,b)=>n+(b[5]||0),0);
/* A cover can be see-through only once every glyph of its lines was left out (paths and Type3 glyphs aren't caught), so nothing of the original shows */
const seeThrough=(o,m)=>!!m&&!!o.base?.length&&gateN(m.get(o.id))>=Math.max(1,coverCount(o));
/* The standard 14 font that a base font name means, or null: Arial is Helvetica's twin and Times New Roman is Times */
function stdFontName(n){
  const s=String(n||'').replace(/^[A-Z]{6}\+/,'').replace(/[\s_-]+/g,''),b=/bold|black|heavy/i.test(s),it=/italic|oblique/i.test(s);
  if(/^(helvetica|arial)/i.test(s)) return 'Helvetica'+(b||it?'-'+(b?'Bold':'')+(it?'Oblique':''):'');
  if(/^times/i.test(s)) return b&&it?'Times-BoldItalic':b?'Times-Bold':it?'Times-Italic':'Times-Roman';
  if(/^courier/i.test(s)) return 'Courier'+(b||it?'-'+(b?'Bold':'')+(it?'Oblique':''):'');
  if(/^symbol/i.test(s)) return 'Symbol';
  if(/^zapfdingbats/i.test(s)) return 'ZapfDingbats';
  return null;
}
/* A WinAnsi code as its character (0x80–0x9F differ from Latin-1) */
const WIN_HI='\u20AC\u0081\u201A\u0192\u201E\u2026\u2020\u2021\u02C6\u2030\u0160\u2039\u0152\u008D\u017D\u008F\u0090\u2018\u2019\u201C\u201D\u2022\u2013\u2014\u02DC\u2122\u0161\u203A\u0153\u009D\u017E\u0178';
const winChar=c=>c>=0x80&&c<=0x9F?WIN_HI[c-0x80]:String.fromCharCode(c);
/* What a one-byte font without ToUnicode says, for the two encodings read as PDF.js reads them: code → its character, or null (a code below 32, a MacRoman code
   above 126, one that /Differences renames); null for every other encoding. diffs: the /Differences array, a number sets the next code and each name takes one */
function encReading(base,diffs){
  const mac=base==='MacRomanEncoding';
  if(!mac&&base!=='WinAnsiEncoding') return null;
  const own=new Set();
  let c=0;
  for(const d of diffs||[]) if(typeof d==='number') c=d;else own.add(c++);
  return code=>code<32||(mac&&code>126)||own.has(code)?null:winChar(code);
}
/* Where an edit changed a line: [a, b] = how many characters (UTF-16 units) at the start and at the end stayed the same.
   Both are snapped down to offsets that are cluster boundaries in the old and in the new text, so a kept start or end never
   cuts a cluster (a letter and the mark typed after it, a family with another member, a flag with another second half). */
function editSpan(t0,t1){
  const n=t0.length,m=t1.length,B0=new Set(graphemeBounds(t0)),B1=new Set(graphemeBounds(t1));
  let a=0;while(a<n&&a<m&&t0[a]===t1[a]) a++;
  while(a>0&&!(B0.has(a)&&B1.has(a))) a--;
  let b=0;while(b<n-a&&b<m-a&&t0[n-1-b]===t1[m-1-b]) b++;
  while(b>0&&!(B0.has(n-b)&&B1.has(m-b))) b--;
  return [a,b];
}
/* A text edit's own glyphs are left out of a render: text whose origin is on one of its baselines, and fills, strokes
   and small images drawn there (fonts PDF.js draws as paths, Type3 glyphs). count gets each cover's glyph origins once. */
function textGate(ctx,covers,s,count){
  const hit=(X,Y,ws)=>{for(const o of covers) if(onBase(o.base,X,Y,ws)) return o;return null;};
  const note=(o,X,Y)=>{if(!count) return;let S=count.get(o.id);if(!S) count.set(o.id,S=new Set());S.add(Math.round(X*2)+','+Math.round(Y*2));};
  for(const k of ['fillText','strokeText']){
    const f=ctx[k];
    ctx[k]=function(t,x,y,...r){const m=this.getTransform(),X=(m.a*x+m.c*y+m.e)/s,Y=(m.b*x+m.d*y+m.f)/s,ws=/^\s+$/.test(t),o=hit(X,Y,ws);if(o){if(!ws||!o.gm) note(o,X,Y);/* (a cover made before v1.1.4, without gm, counts whitespace glyphs as it always did) */return;}return f.call(this,t,x,y,...r);};
  }
  for(const k of ['fill','stroke','drawImage']){
    const f=ctx[k];
    ctx[k]=function(...a){
      if(k==='drawImage'&&a[0]?._tpass) return f.apply(this,a);const m=this.getTransform(),X=m.e/s,Y=m.f/s,o=hit(X,Y);if(o){note(o,X,Y);return;}return f.apply(this,a);};
  }
}
const gateN=n=>n instanceof Set?n.size:(n||0);
/* csDropText that can also put new text where dropped glyphs were: ins(item) → {ops (operators that show it and leave
   the operation's font as it was), adv (its advance, text space)} for the first dropped glyph of an edit; the rest of
   the line keeps its place */
function csSplice(o,rec,drop,ins){
  if(rec.lost||!rec.known||!rec.fs||!rec.th) return null;
  const out=[],u=1000/(rec.fs*rec.th);
  let parts=[],run='',gap=0,any=false;
  const flush=()=>{if(run){parts.push(csHex(run));run='';}};
  const close=()=>{flush();if(gap){parts.push(nf(gap));gap=0;}if(parts.length) out.push('['+parts.join(' ')+'] TJ');parts=[];};
  for(const it of rec.items){
    if(it.n!=null){flush();gap+=it.n;continue;}
    if(drop(it)){
      any=true;flush();
      const I=ins?.(it);
      if(I){close();out.push(I.ops);gap+=I.adv*u;}
      gap-=it.adv*u;
      continue;
    }
    if(gap){parts.push(nf(gap));gap=0;}
    run+=it.s;
  }
  if(!any) return null;
  close();
  return csLead(o)+out.join('\n');
}
/* an inline key with the font's loaded name (the ln element, index 8) blanked, so a font rebind doesn't make a key stale; null when it isn't a key */
function inlKeyNoLn(k){
  try{const i=k.indexOf('|'),a=JSON.parse(i<0?k:k.slice(0,i));if(!Array.isArray(a)) return null;a[8]='';return JSON.stringify(a)+(i<0?'':k.slice(i));}catch(e){return null;}
}
/* How many glyphs a text has at least: its non-whitespace clusters (a letter with its marks, an emoji, a flag count once), less the joins a font may draw as one glyph (1 per ff, fi, fl; 2 per ffi, ffl; st, ft and
   the like count as separate glyphs: PDF.js hands us U+FB05/FB06 as 'ſt'/'st'). A lower bound, so a line with ligatures can still count as fully caught. */
function glyphMin(t){
  t=String(t||'');
  let n=graphemes(t).filter(g=>/\S/.test(g)).length;
  t.replace(/ff[il]/g,()=>{n-=2;return '\x01';}).replace(/ff|fi|fl/g,()=>{n-=1;return '\x01';});
  return Math.max(0,n);
}
/* Which sides of a span (t[a..e)) have an outside space to leave out of the pick: [before, after] as 1 or 0. Only when the span itself starts (ends) with a non-space: a span edged by a space has the outside space a full space away, beyond the reach, and its own edge space must be picked */
function spanSpaces(t,a,e){
  const w=i=>/\s/.test(t[i]||'x');
  return [w(a-1)&&!w(a)?1:0,w(e)&&!w(e-1)?1:0];
}
/* Whether a character code is whitespace: by the font's ToUnicode when it maps the code (T, a Map or null), otherwise code 32 (or 160) of a one-byte font; a two-byte code nothing maps is a letter */
function wsCode(T,two,code){
  if(T&&T.has(code)) return /^\s+$/.test(T.get(code));
  return !two&&(code===32||code===160);
}
/* Redacting pictured text (v1.4.1, Q10): Folio's picture fonts are Type3 fonts named FolioPics<n>. A mark that drops codes of one takes their
   pictures and their text out of the page's own copy of the font, except the codes the page still draws elsewhere. */
const RP_FONT=/^FolioPics\d+$/;
/* The forms an annotation's appearance holds: its /AP's /N, /D and /R, each a stream or a dictionary of state streams */
function apForms(ctx,a){
  const {PDFDict}=PDFLib,ap=pLook(ctx,a?.get(pNm('AP')),PDFDict),out=[];
  if(!ap) return out;
  for(const k of ['N','D','R']){
    const N=ctx.lookup(ap.get(pNm(k)));
    if(!N) continue;
    if(N.dict) out.push(N);
    else if(N instanceof PDFDict) for(const [,q] of N.entries()){const x=ctx.lookup(q);if(x?.dict) out.push(x);}
  }
  return out;
}
/* [{f (font name), c (code), k ('drop' a mark took it out, 'keep' still drawn)}] to Map(font name -> codes to clear): dropped and not kept, ascending */
function rpSets(list){
  const D=new Map(),K=new Map();
  for(const e of list){const M=e.k==='drop'?D:e.k==='keep'?K:null;if(!M) continue;if(!M.has(e.f)) M.set(e.f,new Set());M.get(e.f).add(e.c);}
  const out=new Map();
  for(const [f,S] of D){const a=[...S].filter(c=>!K.get(f)?.has(c)).sort((x,y)=>x-y);if(a.length) out.set(f,a);}
  return out;
}
/* A split picture's head and tail: items (as csText makes them, TJ numbers skipped) -> Map(item -> its partner) for each code of the tail set that follows a code that isn't one; a mark on either takes both */
function rpPairs(items,tails){
  const M=new Map();
  let prev=null;
  for(const it of items){
    if(it.s==null) continue;
    const t=tails.has(it.s.charCodeAt(0));
    if(t&&prev){M.set(prev,it);M.set(it,prev);}
    prev=t?null:it;
  }
  return M;
}
/* A ToUnicode map (Map code -> text) without the codes in clear, as [[code,text]] */
const rpUni=(T,clear)=>{const C=new Set(clear);return [...T].filter(e=>!C.has(e[0]));};
/* The image names a glyph procedure draws, and its advance (the first number of its d0 or d1) */
const rpImgs=t=>[...String(t).matchAll(/\/([^\s\/<>[\]()%]+)\s+Do\b/g)].map(m=>m[1]);
const rpWx=t=>{const m=/^\s*(-?\d*\.?\d+)\s+-?\d*\.?\d+\s+(?:-?\d*\.?\d+\s+){0,4}d[01]\b/.exec(String(t));return m?+m[1]:0;};
/* The characters of a page's text items that Edit text covers: Map(item index k in items -> [[c0, c1], ...], UTF-16 ranges of its str, ascending, merged).
   items are TextModel's (page units from the view's top-left, y down), covers the page's patches, lines the model's lines.
   A patch counts when it has lines (under-patches have none) and rects, by one of three rules:
   - a cover keepLine made (ci: [a, e), indices into its line's text) covers exactly those characters of its line (lineChars' offsets), whatever the fonts' widths;
   - a cover with base covers each glyph whose origin sits on a baseline (onBase, the saver's rule; a right-to-left glyph's origin is its smaller boundary);
   - an older cover without base covers each glyph whose middle (origin, half its advance, 0.35 em up) is in a rect (coverAt).
   Recognized words (font folio-ocr, folio-ocr-o) follow ocrDraw: a whole word is covered when its box's middle is in a patch with lines.
   A grapheme cluster is covered whole or not at all. */
const OCR_FONTS=['folio-ocr','folio-ocr-o'];
function coveredChars(items,covers,lines){
  const out=new Map(),cv=(covers||[]).filter(c=>c?.type==='patch'&&c.lines?.length);
  if(!cv.length||!items?.length) return out;
  const flags=new Map(),ixOf=new Map(items.map((it,k)=>[it,k])),rest=[];
  const mark=(k,c0,c1)=>{let F=flags.get(k);if(!F) flags.set(k,F=new Uint8Array(items[k].str.length));F.fill(1,c0,c1);};
  for(const c of cv){
    const l=c.ci&&c.rects?.length?lines?.find(x=>x.key===c.lines[0]):null,C=l?lineChars({items},l):null;
    if(C){for(let i=Math.max(0,c.ci[0]);i<Math.min(C.length,c.ci[1]);i++){const e=C[i],k=e.it?ixOf.get(e.it):null;if(k!=null&&e.off!=null) mark(k,e.off,e.off+1);}continue;}
    if(c.rects?.length) rest.push(c);
  }
  items.forEach((it,k)=>{
    if(!it.str) return;
    const a=it.ang||0;
    if(OCR_FONTS.includes(it.font)){
      const t=it.str.replace(/\s+$/,''),[x,y]=rotVec(it.ux+it.w*(t.length/it.str.length)/2,it.uy-0.3*it.size,a);/* a word's box runs 0.8 em up and 0.2 down */
      if(cv.some(c=>ocrIn(c,x,y))) mark(k,0,it.str.length);
      return;
    }
    if(!rest.length) return;
    const B=graphemeBounds(it.str);
    for(let q=0;q+1<B.length;q++){
      const ua=uAt(it,B[q]),ub=uAt(it,B[q+1]),lo=Math.min(ua,ub),hi=Math.max(ua,ub),ws=/^\s+$/.test(it.str.slice(B[q],B[q+1]));
      const [ox,oy]=rotVec(lo,it.uy,a),[mx,my]=rotVec((lo+hi)/2,it.uy-0.35*it.size,a);
      if(rest.some(c=>c.base?.length?onBase(c.base,ox,oy,ws):coverAt([c],mx,my)===0)) mark(k,B[q],B[q+1]);
    }
  });
  for(const [k,F] of flags){
    const B=graphemeBounds(items[k].str),R=[];
    for(let q=0;q+1<B.length;q++){
      let on=false;
      for(let u=B[q];u<B[q+1];u++) if(F[u]) on=true;
      if(!on) continue;
      const L=R[R.length-1];
      if(L&&L[1]===B[q]) L[1]=B[q+1];else R.push([B[q],B[q+1]]);
    }
    if(R.length) out.set(k,R);
  }
  return out;
}
/* A BDC operation's text (tag, inline property dictionary, BDC) without some keys of the dictionary: the text of /ActualText,
   /Alt and /E is what a viewer reads in place of the glyphs, so redaction takes it out. null when no key was there. */
function csDictWithout(txt,keys){
  const cuts=[],j=txt.indexOf('<<');
  if(j<0) return null;
  let i=j+2,d=1,key=true,cut=-1;
  const done=e=>{key=true;if(cut>=0){cuts.push([cut,e]);cut=-1;}};
  for(let t;(t=csTok(txt,i));){
    i=t.e;
    if(t.k==='<<'||t.k==='['){d++;continue;}
    if(t.k==='>>'||t.k===']'){d--;if(d<=0) break;if(d===1) done(t.e);continue;}
    if(d!==1||t.k==='x'||t.k==='o') continue;
    if(key){key=false;if(t.v?.name!=null&&keys.includes(t.v.name)) cut=t.s;}
    else done(t.e);
  }
  if(!cuts.length) return null;
  let out='',at=0;
  for(const [a,b] of cuts){out+=txt.slice(at,a);at=b;}
  return out+txt.slice(at);
}
/* ===== end of content streams ===== */

/* Which pictures a page's content draws. streamText reads a stream (null when it can't be read); bareNames collects the Do names
   of the streams that draw with a page's own resources, the form XObjects and Type3 charprocs without /Resources (null when one
   can't be read). inPlace's prune and PdfWriter.dropGone (the sweep after the page loop) share them. */
const streamText=(ctx,x)=>{
  const {PDFRawStream,decodePDFRawStream}=PDFLib;
  /* pdf-lib ignores /DecodeParms when it inflates: a stream with a predictor (or external data) can't be read as it is */
  const {PDFDict,PDFArray}=PDFLib,L=d=>ctx.lookup(d),pred=d=>{d=L(d);return d instanceof PDFDict&&(L(d.get(pNm('Predictor')))?.asNumber?.()??0)>1;};
  if(x?.dict){
    if(x.dict.has(pNm('F'))) return null;
    const dp=L(x.dict.get(pNm('DecodeParms')));
    if(dp instanceof PDFArray?dp.asArray().some(pred):pred(dp)) return null;
  }
  try{return latin1(x instanceof PDFRawStream?decodePDFRawStream(x).decode():x.getUnencodedContents?x.getUnencodedContents():x.getContents());}catch(e){return null;}
};
const bareNames=(ctx,res)=>{
  const {PDFDict}=PDFLib,out=new Set(),bare=[],xo=res&&pLook(ctx,res.get(pNm('XObject')),PDFDict),fonts=res&&pLook(ctx,res.get(pNm('Font')),PDFDict);
  if(xo) for(const [,r] of xo.entries()){const x=ctx.lookup(r);if(pName(x?.dict?.get(pNm('Subtype')))==='Form'&&!x.dict.get(pNm('Resources'))) bare.push(x);}
  if(fonts) for(const [,r] of fonts.entries()){
    const f=pLook(ctx,r,PDFDict);
    if(pName(f?.get(pNm('Subtype')))!=='Type3'||f.get(pNm('Resources'))) continue;
    const cp=pLook(ctx,f.get(pNm('CharProcs')),PDFDict);
    if(cp) for(const [,c] of cp.entries()) bare.push(ctx.lookup(c));
  }
  for(const x of bare){
    const t=streamText(ctx,x);
    if(t==null) return null;
    const O=csOps(t);
    if(O.bad) return null;
    for(const o of O) if(o.op==='Do'&&o.args[0]?.name!=null) out.add(o.args[0].name);
  }
  return out;
};

Object.assign(PdfWriter.prototype,{
  /* Widths of a page font, per unit size: {two, w(code)}; null when they can't be known (vertical or unusual CMaps) */
  fontWidths(fd){
    if(!fd) return null;
    const {PDFArray,PDFDict}=PDFLib,ctx=this.doc.context,N=x=>{x=ctx.lookup(x);return x?.asNumber?x.asNumber():undefined;},A=x=>pLook(ctx,x,PDFArray)?.asArray()||[];
    const sub=pName(fd.get(pNm('Subtype')));
    if(sub==='Type0'){
      if(pName(fd.get(pNm('Encoding')))!=='Identity-H') return null;
      const df=pLook(ctx,A(fd.get(pNm('DescendantFonts')))[0],PDFDict);
      if(!df) return null;
      const dw=N(df.get(pNm('DW')))??1000,W=A(df.get(pNm('W'))),R=[];/* [first, last, width] or [first, [widths]] */
      for(let k=0;k<W.length;){const c=N(W[k]),nx=ctx.lookup(W[k+1]);if(c==null) break;if(nx instanceof PDFArray){R.push([c,nx.asArray().map(N)]);k+=2;}else{R.push([c,N(nx),N(W[k+2])]);k+=3;}}
      const memo=new Map();
      return {two:true,w:code=>{
        if(!memo.has(code)){let w=dw;for(const r of R){if(Array.isArray(r[1])){if(code>=r[0]&&code<r[0]+r[1].length){w=r[1][code-r[0]]??dw;break;}}else if(code>=r[0]&&code<=r[1]){w=r[2]??dw;break;}}memo.set(code,w/1000);}
        return memo.get(code);
      }};
    }
    const first=N(fd.get(pNm('FirstChar')))??0,Ws=A(fd.get(pNm('Widths'))).map(N),desc=pLook(ctx,fd.get(pNm('FontDescriptor')),PDFDict),miss=N(desc?.get(pNm('MissingWidth')))??0;
    const scale=sub==='Type3'?(A(fd.get(pNm('FontMatrix'))).map(N)[0]??0.001):0.001;
    if(Ws.length) return {two:false,w:code=>(Ws[code-first]??miss)*scale};
    const std=stdFontName(pName(fd.get(pNm('BaseFont'))));
    let E=null;
    try{E=std&&PDFLib.StandardFontEmbedder?.for(std);}catch(e){}
    if(!E) return null;
    const memo=new Map();
    return {two:false,w:code=>{if(!memo.has(code)){let w=0.5;try{w=E.widthOfTextAtSize(winChar(code),1);}catch(e){}memo.set(code,w);}return memo.get(code);}};
  },
  /* encReading of a simple (Type1, TrueType or MMType1) font dictionary without /ToUnicode, its encoding given by name or as a /BaseEncoding; else null */
  encDec(d){
    const {PDFArray,PDFDict,PDFName}=PDFLib,ctx=this.doc.context;
    if(d.get(pNm('ToUnicode'))!=null||!/^(Type1|TrueType|MMType1)$/.test(pName(d.get(pNm('Subtype'))))) return null;
    const e=pLook(ctx,d.get(pNm('Encoding')));
    if(e instanceof PDFName) return encReading(pName(e),null);
    if(!(e instanceof PDFDict)) return null;
    const diffs=(pLook(ctx,e.get(pNm('Differences')),PDFArray)?.asArray()||[]).map(x=>{const v=ctx.lookup(x);return v?.asNumber?v.asNumber():pName(v);});
    return encReading(pName(pLook(ctx,e.get(pNm('BaseEncoding')))),diffs);
  },
  /* How a page saved as a picture because of a redaction is drawn when a picture of the page's own (a scan) fills at least half of it: at that picture's
     own pixel size (the larger of a picture and its mask), at most 25 megapixels, as {S (scale), lossy (the picture was DCT or JPX)}; null otherwise, and
     the page is drawn at the usual size */
  async rasterScale(pg,p){
    const {PDFArray,PDFDict}=PDFLib,ctx=this.doc.context,v=p.view,N=x=>ctx.lookup(x)?.asNumber?.()??0;
    try{
      const C=ctx.lookup(pg.node.get(pNm('Contents'))),L=C instanceof PDFArray?C.asArray():C?[C]:[];
      const src=L.map(r=>{const t=streamText(ctx,ctx.lookup(r));if(t==null) throw new Error('unreadable');return t;}).join('\n'),ops=csOps(src);
      if(ops.bad) return null;
      const res=pLook(ctx,pg.node.get(pNm('Resources')),PDFDict),xo=res&&pLook(ctx,res.get(pNm('XObject')),PDFDict);
      if(!xo) return null;
      const dictOf=nm=>{const x=ctx.lookup(xo.get(pNm(nm)));return x?.dict&&pName(x.dict.get(pNm('Subtype')))==='Image'?x.dict:null;};
      let best=null;
      for(const d of csImages(ops,nm=>!!dictOf(nm))){
        if(d.name==null) continue;
        const a=Math.abs(d.C[0]*d.C[3]-d.C[1]*d.C[2]);
        if(a<0.5*p.w*p.h||(best&&a<=best.a)) continue;
        const D=dictOf(d.name),sizes=[D];
        for(const k of ['SMask','Mask']){const m=ctx.lookup(D.get(pNm(k)));if(m?.dict) sizes.push(m.dict);}
        const W=Math.max(...sizes.map(z=>N(z.get(pNm('Width'))))),H=Math.max(...sizes.map(z=>N(z.get(pNm('Height'))))),f=ctx.lookup(D.get(pNm('Filter')));
        const fl=(f instanceof PDFArray?f.asArray().map(x=>pName(ctx.lookup(x))):[pName(f)]).filter(Boolean);
        best={a,S:Math.max(W/Math.hypot(d.C[0],d.C[1]),H/Math.hypot(d.C[2],d.C[3])),lossy:fl.some(x=>/^(DCT|JPX)/.test(x))};
      }
      if(!best||!(best.S>0)) return null;
      return {S:Math.min(best.S,rasterCap(p.w,p.h,MOBILE)),lossy:best.lossy};
    }catch(e){return null;}
  },
  /* A page's own content, rewritten where Folio changed it: each image taken out (found by where its Do or inline image
     lands) is dropped, or drawn again in place for the object it became, so it keeps its stacking; and the original text
     under text-edit covers is removed. Returns the ids of objects and covers drawn in place (drawBelow and drawFront leave them out);
     null when an image taken out can't be found at the top level of the page's content (inside a form XObject, say):
     the page is then saved as a picture. `only` (a record-only run on a copy, whose output is thrown away) writes no inline text edit,
     so it adds no glyph to the writer's twin fonts and draws no back zone. */
  async inPlace(pg,p,only){
    const {PDFArray,PDFDict}=PDFLib,ctx=this.doc.context,v=p.view,hid=p.hid||[];
    const covers=p.objs.filter(o=>o.type==='patch'&&o.lines?.length&&o.rects?.length);
    let src;
    const MQ0=redOut(p).length;
    /* nothing can be taken out of content that can't be read: a page with images taken out or redactions is saved as a picture */
    const unreadable=()=>{
      if(hid.length||MQ0||(!only&&CrInk.removed(p).length)) return null;
      if(covers.length) this.notes.under+=covers.length;
      return new Set();
    };
    try{
      const C=ctx.lookup(pg.node.get(pNm('Contents'))),L=C instanceof PDFArray?C.asArray():C?[C]:[];
      src=L.map(r=>{const t=streamText(ctx,ctx.lookup(r));if(t==null) throw new Error('unreadable');return t;}).join('\n');
    }catch(e){
      console.warn('Folio: can’t read a page’s content',e);
      return unreadable();
    }
    const ops=csOps(src);
    /* an inline image whose end can't be confirmed: what follows it is unknown, so the page counts as unreadable */
    if(ops.bad) return unreadable();
    const res0=pLook(ctx,pg.node.get(pNm('Resources')),PDFDict),xo0=res0&&pLook(ctx,res0.get(pNm('XObject')),PDFDict);
    const isImg=nm=>{const x=xo0&&ctx.lookup(xo0.get(pNm(nm)));return pName(x?.dict?.get(pNm('Subtype')))==='Image';};
    const skip=new Set();
    let edits=[],xo=null,g=null,firstI=Infinity,owned=false,redDrop=false,bareKeep;
    const reuse=new Set();/* names of pictures drawFront draws again from the original */
    /* the names the page's resource-less streams draw: null when one can't be read (looked up once) */
    const bareOf=()=>bareKeep===undefined?(bareKeep=bareNames(ctx,res0)):bareKeep;
    /* this page's own resources, so unused images can go without touching pages that share them (once) */
    const own=()=>{
      if(owned) return;
      owned=true;
      const res=res0?res0.clone(ctx):ctx.obj({});
      xo=xo0?xo0.clone(ctx):null;
      if(xo) res.set(pNm('XObject'),xo);
      pg.node.set(pNm('Resources'),res);
    };
    if(hid.length){
      const draws=csImages(ops,isImg),used=new Set(),hits=[];
      for(const e of hid){
        const k=draws.findIndex((d,j)=>!used.has(j)&&quadNear(csQuad(d.C,v),e.q));
        if(k<0) return null;
        used.add(k);hits.push({e,d:draws[k]});
      }
      own();
      g=new PageOps(this,pg);
      for(const {e,d} of hits){firstI=Math.min(firstI,d.i);
        const o=p.objs.find(x=>x.type==='image'&&x.from&&x.from.p===p.id&&x.from.id===e.id&&quadNear(x.from.q,e.q));
        /* deleted, moved to another page, or moved on this one: the original goes, drawFront puts the object above the content */
        if(!o||fromFront(o)){
          edits.push([d.i,'']);if(o?.from?.patch) skip.add(o.from.patch);
          /* its pixels weren't replaced: drawFront draws the page's own picture again (the original stream, not the screen's re-encoded copy),
             so it stays in the page's resources. A stencil mask takes the colour of its place, so it is drawn from the asset */
          const r=o&&!MQ0&&o.asset===o.from.asset&&d.name!=null?xo0?.get(pNm(d.name)):null,x=r instanceof PDFLib.PDFRef?ctx.lookup(r):null;
          if(x?.dict&&pName(x.dict.get(pNm('Subtype')))==='Image'&&ctx.lookup(x.dict.get(pNm('ImageMask')))?.asBoolean?.()!==true){(this.origImg||=new Map()).set(o.id,{pg,ref:r});reuse.add(d.name);}
          continue;
        }
        const Ci=minv(d.C),same=o.asset===o.from.asset,a=same?null:App.assets.get(o.asset);
        if(!Ci) return null;
        const draw=same?(d.name!=null?csName(d.name)+' Do':src.slice(ops[d.i].s,ops[d.i].e)):a?g.xo((await this.image(a)).ref)+' Do':null;
        if(!draw){edits.push([d.i,'']);continue;}
        edits.push([d.i,'q\n'+cmExact(Ci)+g.imgOps(o,v,draw,same?1:a.orient)+'Q\n']);
        skip.add(o.id);
        if(o.from.patch) skip.add(o.from.patch);
      }
    }
    /* applied redactions (redbox objects): what's under them leaves the file */
    const MK=redOutM(p),MQ=redOut(p),hitsM=q=>MQ.some(m=>quadsHit(q,m));
    let clip='';
    if(MQ.length){
      const used=new Set(edits.map(e=>e[0])),under=q=>MQ.some(m=>[0,2,4,6].every(k=>inQuad(m,{x:q[k],y:q[k+1]})));
      /* an image under a mark goes; one only partly under a mark can't be cut here, so the page is saved as a picture */
      for(const d of csImages(ops,isImg)){
        if(used.has(d.i)) continue;
        const q=csQuad(d.C,v);
        if(!hitsM(q)) continue;
        if(!under(q)) return null;
        own();edits.push([d.i,'']);used.add(d.i);if(d.name!=null) redDrop=true;
      }
      /* nor can a form XObject's content: one touching a mark makes the page a picture too */
      const N=x=>ctx.lookup(x)?.asNumber?.()??0,isForm=nm=>{const x=xo0&&ctx.lookup(xo0.get(pNm(nm)));return pName(x?.dict?.get(pNm('Subtype')))==='Form';};
      for(const d of csImages(ops,isForm)){
        if(d.name==null) continue;
        const x=ctx.lookup(xo0.get(pNm(d.name))),B=(pLook(ctx,x.dict.get(pNm('BBox')),PDFArray)?.asArray()||[]).map(N),Mx=(pLook(ctx,x.dict.get(pNm('Matrix')),PDFArray)?.asArray()||[]).map(N);
        if(B.length<4) return null;
        const C=Mx.length===6?mmul(d.C,Mx):d.C,P=(u,w)=>[C[0]*u+C[2]*w+C[4]-v[0],v[3]-(C[1]*u+C[3]*w+C[5])];
        if(hitsM([...P(B[0],B[3]),...P(B[2],B[3]),...P(B[0],B[1]),...P(B[2],B[1])])) return null;
      }
      /* a page that lost a picture to a mark and has a stream that can't be read (it may draw the picture) is a picture too, decided
         before the covers below count anything for the report */
      if(redDrop&&!bareOf()) return null;
      /* nothing drawn shows inside the marks: an even-odd clip per mark (so overlapping marks stay out too), around everything */
      for(const m of MQ){const P=k=>`${nf(m[k]+v[0])} ${nf(v[3]-m[k+1])}`;clip+=`-100000 -100000 200000 200000 re ${P(0)} m ${P(2)} l ${P(6)} l ${P(4)} l h W* n\n`;}
    }
    /* strokes the Eraser removed from Chrome's ink (crink.js): their paths leave the content; none found, or one that doesn't match: a picture */
    const inkGone=only?[]:CrInk.removed(p);
    if(inkGone.length){
      const drop=csDropInk(ops,inkGone);
      if(!drop) return null;
      const used=new Set(edits.map(e=>e[0]));
      for(const i of drop) if(!used.has(i)) edits.push([i,'']);
    }
    if(covers.length||MQ.length){
      const fonts=pLook(ctx,res0?.get(pNm('Font')),PDFDict),memo=new Map(),cnt=new Map(),bump=(c,n)=>cnt.set(c.id,(cnt.get(c.id)||0)+n);
      const fontOf=nm=>{
        if(!memo.has(nm)){
          const r=fonts?.get(pNm(nm)),d=pLook(ctx,r,PDFDict),F=this.fontWidths(d);
          /* whitespace by the font's ToUnicode when it has one (wsCode); without: code 32 or 160 of a one-byte font (csText) */
          if(F&&r instanceof PDFLib.PDFRef){const T=this.toUni(r,d);if(T){F.ws=code=>wsCode(T,F.two,code);F.T=T;}}
          /* without one, a WinAnsi or MacRoman font still says which characters its codes are (widen only: F.ws depends on F.T) */
          if(F&&!F.two&&!F.T) F.dec=this.encDec(d);
          memo.set(nm,F);
        }
        return memo.get(nm);
      };
      /* a cover's own glyphs: on its lines' baselines (older covers: their middle inside its rects) */
      const pick=(ox,oy,mx,my,ws)=>{for(const c of covers) if(c.base?.length?onBase(c.base,ox-v[0],v[3]-oy,ws):coverAt([c],mx-v[0],v[3]-my)===0) return c;return null;};
      const nq=q=>[q[0]-v[0],v[3]-q[1],q[2]-v[0],v[3]-q[3],q[4]-v[0],v[3]-q[5],q[6]-v[0],v[3]-q[7]];
      const band=MQ.map(m=>{const xs=[m[0],m[2],m[4],m[6]],ys=[m[1],m[3],m[5],m[7]];return [Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)];});
      /* an edit still where its cover is goes into the operation it replaces (when all of the cover's glyphs are in one), so
         viewers read it, and copy it, with its line */
      const tailMemo=new Map(),tailsOf=nm=>{
        if(!tailMemo.has(nm)){
          const S=new Set(),d=pLook(ctx,fonts?.get(pNm(nm)),PDFDict),cp=d&&pLook(ctx,d.get(pNm('CharProcs')),PDFDict);
          if(cp) for(const [k,pr] of cp.entries()){const m=/^g(\d+)$/.exec(k.decodeText()),t=streamText(ctx,ctx.lookup(pr));if(m&&t!=null&&!rpImgs(t).length) S.add(+m[1]);}
          tailMemo.set(nm,S);
        }
        return tailMemo.get(nm);
      };
      /* a glyph is taken out by a mark when the mark covers its centre or a third of it both ways (redGlyphHit). For a mark made from text, the third
         counts only for a glyph on the line the mark was made from (a mark as tall as 1.5 em reaches the line below on tight leading); a glyph off that
         line (another line, or another direction) goes only when the mark covers its middle (redGlyphMid), and only for a mark Find didn't place (a Mark
         text drag: a mark with a line and without fq or an; a mark kept from v1.8.1 or earlier, or pasted on another page, has no line and is judged by
         its shape). Find's marks (ex) don't need it: placed from the glyphs, all their glyphs are within 0.35 em of
         their lines (quadsOf joins no further), and an anchored mark finds its glyphs by their text; and on a sloping line a box can stand 0.35 em off the
         found word, where on tight leading it covers the middle of the next line's letters */
      const glyphMarked=(it,loose,onlyRtl)=>{
        const q=nq(it.q),ox=it.ox-v[0],oy=v[3]-it.oy,dx=it.q[2]-it.q[0],dy=-(it.q[3]-it.q[1]);
        for(let j=0;j<MQ.length;j++){
          if(onlyRtl&&!MK[j].rtl) continue;
          if(MK[j].ln&&!redOnLine(MK[j].ln,ox,oy,dx,dy)){if(!MK[j].ex&&redGlyphMid(q,MQ[j])) return true;continue;}
          if(loose?quadsHit(q,MQ[j]):redGlyphHit(q,MQ[j])) return true;
        }
        return false;
      };
      /* what the glyphs of a run stand for when it can't be known (no widths): the box its glyphs could fill, one em across, in view space; null for a run
         without text. Vertical writing (Identity-V, or a CMap with WMode 1) runs down from its start. */
      const unknownBox=rec=>{
        const d=pLook(ctx,fonts?.get(pNm(rec.fn)),PDFDict),enc=d&&ctx.lookup(d.get(pNm('Encoding'))),t0=d&&pName(d.get(pNm('Subtype')))==='Type0';
        const vert=!!d&&((pName(enc)||'').endsWith('-V')||(enc?.dict?.get&&(ctx.lookup(enc.dict.get(pNm('WMode')))?.asNumber?.()===1)));
        const en=pName(enc)||'',n=csRunEm(rec,t0,/^Identity-[HV]$/.test(en)||/UCS2|UTF16/.test(en)),R=rec.M;
        if(!rec.by) return null;
        const [u0,u1,v0,v1]=vert?[-0.7,0.7,-n-0.1,0.4]:[-0.1,n+0.1,-0.4,1];
        const P=(u,w)=>[R[0]*u+R[2]*w+R[4]-v[0],v[3]-(R[1]*u+R[3]*w+R[5])];
        return [...P(u0,v1),...P(u1,v1),...P(u0,v0),...P(u1,v0)];
      };
      /* a mark made from right-to-left text: the screen's estimate of where a letter sits drifts along a line, so the glyphs it touches are taken out with
         their whole words, found along the line the mark was made from, whichever operations wrote them. A word ends at a space glyph, or where the gap
         from a glyph's own width to the next glyph's origin is over 0.15 em (PDF.js starts a new word at 0.102 em, so a word Find found never spans one).
         A mark that has an anchor (Find's, rtlAnchor) names its own glyphs instead: the occurrence of its text under the item's span, decoded by the font's
         ToUnicode (rtlPick), and only the words holding them are the mark's; any other right-to-left mark takes every word its box touches at all.
         false when a taken word has a glyph whose run's spaces can't be known (a two-byte font without ToUnicode), or an anchored text is found fewer
         times in the line than in the item (or not at all): the page is a picture. */
      const widen=recs=>{
        for(let j=0;j<MQ.length;j++){
          const ln=MK[j].rtl&&MK[j].ln;
          if(!ln) continue;
          const r=ln[0]*Math.PI/180,ux=Math.cos(r),uy=Math.sin(r),G=[];
          for(const rec of recs){
            if(!rec.known) continue;
            for(const it of rec.items){
              if(it.s==null) continue;
              const ox=it.ox-v[0],oy=v[3]-it.oy;
              if(!redOnLine(ln,ox,oy,it.q[2]-it.q[0],-(it.q[3]-it.q[1]))) continue;
              const code=rec.F.two?(it.s.charCodeAt(0)<<8)|it.s.charCodeAt(1):it.s.charCodeAt(0);
              G.push({it,p:ox*ux+oy*uy,gw:it.gw,em:it.em,str:rec.F.T?.get(code)??rec.F.dec?.(code)??null,u:rec.F.two&&!rec.F.ws});
            }
          }
          const an=MK[j].an;
          let own=null;
          if(an&&MK[j].t){
            const B=an.b,e0=B[0]*ux+B[1]*uy,e1=B[2]*ux+B[3]*uy,ix=rtlPick(G,[Math.min(e0,e1),Math.max(e0,e1)],an,MK[j].t,typeof pdfjsLib!=='undefined'?pdfjsLib.normalizeUnicode:null);
            if(!ix) return false;
            own=new Set(ix.map(k=>G[k]));
          }
          G.sort((a,b)=>a.p-b.p);
          const W=[];let cur=[],last=null;
          const end=()=>{if(cur.length) W.push(cur);cur=[];};
          for(const g of G){
            /* dots, rules and hyphens of an anchored mark's line don't join words (a dotted line under a name would take the label beside it, and the
               whole rule with it): only those inside the found text go, with it */
            if(own&&!own.has(g)&&g.str!=null&&/^[._\-\u2010-\u2015\u2026\u00b7]+$/.test(g.str)) continue;
            if(g.it.ws){end();last=null;continue;}
            if(last&&g.p-(last.p+last.it.gw)>0.15*last.it.em) end();
            cur.push(g);last=g;
          }
          end();
          const q0=MQ[j];
          for(const w of W) if(own?w.some(g=>own.has(g)):w.some(g=>quadsHit(nq(g.it.q),q0))){
            if(w.some(g=>g.u)) return false;
            for(const g of w) g.it._rx=true;
          }
        }
        return true;
      };
      const recs=csText(ops,fontOf),inl=new Map(),per=new Map();
      if(!only) for(const c of covers){const x=p.objs.find(y=>{if(y.type!=='text'||y.patch!==c.id||!y.inl||y.inl!==inlKey(y)||/\n/.test(y.text||'')) return false;const turn=normDeg((y.rot||0)-(c.rot||0));return turn===0||!!c.ci&&turn<=0.5;/* as TextEdit.done keys it: a key stored for a turned edit would write it upright */});if(x) inl.set(c.id,x);}
      if(inl.size) for(const rec of recs) if(rec.known&&!rec.lost) for(const it of rec.items) if(it.s!=null){const c=pick(it.ox,it.oy,it.x,it.y,it.ws);if(c&&inl.has(c.id)){const P=per.get(c.id)||{ops:new Set(),n:0};P.ops.add(rec.i);if(!it.ws||!c.gm) P.n++;per.set(c.id,P);}}
      let g2=null;
      if(MQ.length&&!widen(recs)) return null;
      for(const rec of recs){
        const o=ops[rec.i];
        let t=null;
        if(rec.known){
          const pre=new Map(),used=new Set();
          for(const [cid,P] of per) if(P.ops.size===1&&P.ops.has(rec.i)&&rec.fn&&P.n>=Math.max(1,coverCount(covers.find(c=>c.id===cid)))) {const R=await (g2||(g2=new PageOps(this,pg))).inline(inl.get(cid),rec);if(R) pre.set(cid,R);}
          /* a split picture is one glyph: its head and its tail (no picture, 2/1000 em) go together (RV8) */
          const pp=rec.fn!=null&&RP_FONT.test(pName(pLook(ctx,fonts?.get(pNm(rec.fn)),PDFDict)?.get(pNm('Name'))))?rpPairs(rec.items,tailsOf(rec.fn)):new Map(),dec=new Map();
          const base=it=>{
            if(dec.has(it)) return dec.get(it);
            let r=false;
            const c=covers.length?pick(it.ox,it.oy,it.x,it.y,it.ws):null;
            if(c){if(!it.ws||!c.gm) bump(c,1);it._c=c.id;r=true;}
            else if(MQ.length>0&&(it._rx||glyphMarked(it))){it._m=1;r=true;}
            dec.set(it,r);
            return r;
          };
          t=csSplice(o,rec,it=>{
            let r=base(it);
            const q=pp.get(it);
            if(!r&&q&&base(q)){r=true;if(q._m) it._m=1;else it._c=q._c;dec.set(it,true);}
            return r;
          },
            it=>{const k=it._c;if(k&&pre.has(k)&&!used.has(k)){used.add(k);skip.add(inl.get(k).id);return pre.get(k);}return null;});
        }
        else{
          /* text in a font without widths that could reach a mark (same band, starting before its right edge): picture */
          if(MQ.length){
            const sx=rec.o0[0]-v[0],sy=v[3]-rec.o0[1],e=3*Math.abs(rec.fs||12),ub=unknownBox(rec);
            if(rec.lost||band.some(b=>sx<=b[2]+e&&sy>=b[1]-e&&sy<=b[3]+e)||(ub&&hitsM(ub))) return null;
          }
          if(!rec.lost){const c=pick(rec.o0[0],rec.o0[1],...rec.start);if(c&&csSafe(ops,rec.i)){bump(c,o.args.reduce((n,a)=>n+(a?.str?.length||0),0)||1);t=csLead(o).trim();}}
        }
        if(t!=null) edits.push([rec.i,t]);
      }
      /* Folio's picture fonts (Type3, FolioPics<n>): the codes a mark took out leave the page's own copy of the font, with their pictures and text,
         unless the page draws the code elsewhere (rpSets); a font that can't be cloned makes the page a picture */
      if(MQ.length&&recs.some(r=>r.items.some(it=>it._m))){
        const L=[];
        for(const rec of recs) if(rec.known&&rec.fn!=null&&!rec.F.two&&RP_FONT.test(pName(pLook(ctx,fonts?.get(pNm(rec.fn)),PDFDict)?.get(pNm('Name'))))) for(const it of rec.items) if(it.s!=null&&!it._c) L.push({f:rec.fn,c:it.s.charCodeAt(0),k:it._m?'drop':'keep'});
        const S=rpSets(L);
        if(S.size){
          own();
          if(!this.picRedact(pg,fonts,S)) return null;
        }
      }
      /* covers whose text is gone aren't drawn, so lines close by stay whole; ones with nothing found keep their text (form XObjects, unknown fonts) */
      for(const c of covers){const n=cnt.get(c.id)||0;if(!n) this.notes.under++;else if(c.base?.length&&n>=Math.max(1,coverCount(c))) skip.add(c.id);}
    }
    /* a page with applied marks loses the text a viewer reads in place of its glyphs: /ActualText, /Alt and /E of every marked-content
       property list, inline or named in /Properties (the page's own copy of those lists) */
    if(MQ.length){
      const used=new Set(edits.map(e=>e[0])),KEYS=['ActualText','Alt','E'],names=new Set();
      ops.forEach((o,i)=>{
        if(o.op!=='BDC'||used.has(i)) return;
        if(o.args[1]?.name!=null){names.add(o.args[1].name);return;}
        const t=csDictWithout(src.slice(o.s,o.e),KEYS);
        if(t!=null) edits.push([i,t]);
      });
      const props=names.size&&pLook(ctx,res0?.get(pNm('Properties')),PDFDict);
      if(props){
        const bad=[...names].filter(n=>{const d=pLook(ctx,props.get(pNm(n)),PDFDict);return d&&KEYS.some(k=>d.has(pNm(k)));});
        if(bad.length){
          own();
          const P=props.clone(ctx);
          for(const n of bad){const d=pLook(ctx,props.get(pNm(n)),PDFDict).clone(ctx);for(const k of KEYS) d.delete(pNm(k));P.set(pNm(n),d);}
          pg.node.get(pNm('Resources')).set(pNm('Properties'),P);
        }
      }
    }
    /* the back zone goes inside the content, under the first image taken out and above what the page painted before it (csBackPoint);
       where no clean place exists, or the transform there can't be undone (singular), the writer puts it after the content.
       A record-only run (`only`) skips it: it would embed images and glyphs in the writer for a page whose output is thrown away */
    if(g&&!only){
      const W=csWalk(ops,v),pt=csBackPoint(W,firstI),Ci=pt>=0?minv(W[pt].C):null;
      if(Ci){
        const back=stackZones(p.objs,p.id).back.filter(o=>!skip.has(o.id));
        g.s='';
        await this.wmBehind?.(pg,p,g);
        for(const o of back){await g.obj(o,v,'Multiply');skip.add(o.id);}
        if(g.s) edits=csWithInsert(src,ops,edits,pt,'q\n'+cmExact(Ci)+g.res('g',this.gsReset(),()=>g.R.gs(this.gsReset()))+' gs\n1 w 0 J 0 j 10 M [] 0 d 0 Tc 0 Tw 100 Tz 0 TL 0 Ts 0 Tr\n'+g.s+'Q\n');
        g.s='';
        skip.back=true;
      }
    }
    if(!edits.length&&!clip) return skip;
    /* the stream is balanced here, not left to the page: a Q with nothing to close is dropped (viewers ignore it, but it would
       pop the wrapper and the marks' clip), and the page's own unclosed q's are closed with the wrapper's, so no state of the
       page's reaches what Folio draws after it */
    let depth=0;
    for(let i=0;i<ops.length;i++){const op=ops[i].op;if(op==='q') depth++;else if(op==='Q'){
      if(depth){depth--;continue;}
      const e=edits.find(x=>x[0]===i);/* the back block may sit in front of this very Q (csWithInsert put it ahead of the Q's own bytes) */
      if(e) e[1]=e[1].replace(/Q$/,'');else edits.push([i,'']);
    }}
    const out='q\n'+clip+csReplace(src,ops,edits)+'\n'+'Q\n'.repeat(depth+1),B=new Uint8Array(out.length);
    for(let i=0;i<out.length;i++) B[i]=out.charCodeAt(i)&255;
    /* pictures this pass dropped leave the page, so saving drops them (sweepDoc), unless the new stream still draws them or a
       form XObject or Type3 font without /Resources of its own (it uses the page's) does; when one of those can't be read:
       a page that lost a picture to a mark is saved as a picture, any other keeps its pictures */
    if(xo){
      const gone=new Set(edits.map(e=>ops[e[0]]).filter(o=>o.op==='Do'&&o.args[0]?.name!=null).map(o=>o.args[0].name));
      if(gone.size){
        const keep=new Set([...reuse,...csOps(out).filter(o=>o.op==='Do').map(o=>o.args[0]?.name)]),bk=bareOf();
        if(bk){
          for(const n of bk) keep.add(n);
          for(const [k,r] of xo.entries()){const n=k.decodeText();if(gone.has(n)&&!keep.has(n)&&isImg(n)){xo.delete(k);if(r instanceof PDFLib.PDFRef) this.redAdd(r);}}
        }
      }
    }
    pg.node.set(pNm('Contents'),ctx.obj([ctx.register(ctx.flateStream(B))]));
    return skip;
  },
  /* Folio picture fonts and a redaction (Q10): for each font name in S (name -> codes to clear), the page gets its own copy of the Type3 font
     whose cleared codes draw nothing (an empty procedure that keeps the advance), whose pictures are out of its resources and whose ToUnicode lacks
     them. The old font stays for the pages that share it, and sweepDoc drops it (and its pictures) when nothing else does. false when a font can't be
     read or copied: the caller saves the page as a picture. */
  picRedact(pg,fonts,S){
    const {PDFDict,PDFRef}=PDFLib,ctx=this.doc.context;
    try{
      const res=pLook(ctx,pg.node.get(pNm('Resources')),PDFDict),nfonts=fonts.clone(ctx);
      for(const [nm,clear] of S){
        const ref=fonts.get(pNm(nm)),d=pLook(ctx,ref,PDFDict);
        if(!(ref instanceof PDFRef)||!d) return false;
        const nd=this.picBlank(ref,d,clear);
        if(!nd) return false;
        const nref=ctx.register(nd);
        nfonts.set(pNm(nm),nref);
        (this.picOld||(this.picOld=new Set())).add(ref.tag);
        /* the codes cleared, by what the font holds (a copy of it has the same): blankPicFonts clears them in the font itself where no other holder draws them */
        const fp=(this.picCopy||new Map()).get(ref.tag)||this.picFp(d);
        if(fp){(this.picCopy||(this.picCopy=new Map())).set(nref.tag,fp);const M=this.picClr||(this.picClr=new Map());if(!M.has(fp)) M.set(fp,new Set());for(const c of clear) M.get(fp).add(c);}
      }
      res.set(pNm('Font'),nfonts);
      return true;
    }catch(e){console.warn('Folio: a picture font could not be cleared',e);return false;}
  },
  /* A copy of a Folio picture font (dict d, ref) whose codes in clear draw nothing (an empty procedure that keeps the advance), whose pictures
     are out of its resources (unless another glyph draws them) and whose ToUnicode lacks them; null when the font can't be read. */
  picBlank(ref,d,clear){
    const {PDFDict}=PDFLib,ctx=this.doc.context;
    const cp=pLook(ctx,d.get(pNm('CharProcs')),PDFDict),r0=pLook(ctx,d.get(pNm('Resources')),PDFDict),xo0=r0&&pLook(ctx,r0.get(pNm('XObject')),PDFDict);
    if(!cp||!r0||!xo0) return null;
    const nd=d.clone(ctx),ncp=cp.clone(ctx),gone=new Set(),keep=new Set(),C=new Set(clear);
    for(const [k,pr] of cp.entries()){
      const t=streamText(ctx,ctx.lookup(pr));
      if(t==null) return null;
      const m=/^g(\d+)$/.exec(k.decodeText());
      if(m&&C.has(+m[1])){
        for(const n of rpImgs(t)) gone.add(n);
        ncp.set(k,ctx.register(ctx.flateStream(nf(rpWx(t))+' 0 d0\n')));
        C.delete(+m[1]);
      }else for(const n of rpImgs(t)) keep.add(n);
    }
    if(C.size) return null;/* a code without a procedure of Folio's naming */
    const nxo=xo0.clone(ctx);
    for(const n of gone) if(!keep.has(n)) nxo.delete(pNm(n));
    const nr=r0.clone(ctx);nr.set(pNm('XObject'),nxo);
    nd.set(pNm('CharProcs'),ncp);nd.set(pNm('Resources'),nr);
    const T=this.toUni(ref,d);
    if(T) nd.set(pNm('ToUnicode'),ctx.register(ctx.flateStream(cmapText1(rpUni(T,clear)))));
    else if(d.get(pNm('ToUnicode'))) return null;
    return nd;
  },
  /* What a picture font holds that picBlank and blankPicFonts leave as it is, as a key: its name, /FirstChar, /Widths and its procedures' names (null
     when it can't be read). Two copies of one font, and the font after a redaction saved earlier, have one key. ctx: the document the font is in. */
  picFp(d,ctx){
    ctx=ctx||this.doc.context;
    const cp=pLook(ctx,d.get(pNm('CharProcs')),PDFLib.PDFDict),w=pLook(ctx,d.get(pNm('Widths')),PDFLib.PDFArray);
    if(!cp) return null;
    const a=[...cp.keys()].map(k=>k.decodeText()).sort(),ws=w?w.asArray().map(v=>{const n=ctx.lookup(v);return n?.asNumber?n.asNumber():'?';}):[],fc=ctx.lookup(d.get(pNm('FirstChar')));
    return pName(d.get(pNm('Name')))+'|'+(fc?.asNumber?fc.asNumber():'')+'|'+ws.join(' ')+'|'+a.join(',');
  },
  /* Annotations about to leave the file (deleted or redacted comments, fields a field object took over): the codes their appearances draw from Folio
     pool fonts go into picClr, so blankPicFonts takes them out of the shared font unless a saved page still draws them. ctx: the document the
     annotations are in. An appearance that can't be read records nothing (its glyphs stay in the font). */
  picGone(ctx,refs){
    const {form}=this.picWalk(ctx);
    for(const r of refs){
      try{for(const x of apForms(ctx,pLook(ctx,r,PDFLib.PDFDict))) form(x,null);}
      catch(e){console.warn('Folio: a removed annotation could not be read for its picture glyphs',e);}
    }
  },
  /* A re-opened field's old appearance is replaced after blankPicFonts has run (the widget still drew its pictures then): the codes it draws go into a
     map of their own (this.fpClr), and picOldDone clears them from the pool fonts once the new appearances are in place. */
  picOldAP(wr){
    const keep=this.picClr;
    this.picClr=this.fpClr||(this.fpClr=new Map());
    try{this.picGone(this.doc.context,[wr]);}finally{this.picClr=keep;}
  },
  picOldDone(nodes){
    if(!this.fpClr?.size) return;
    const keep=this.picClr;
    this.picClr=this.fpClr;
    try{this.blankPicFonts(nodes);}finally{this.picClr=keep;}
  },
  /* A page that leaves the save (deleted, left out, saved as a picture; RV35, RV36): every code (with a procedure; code 32 has none) of each Folio pool font it lists goes into picClr, a font
     listed by its /Resources (own or inherited), by the forms its /XObject entries list (recursively, through each form's own /Resources), and, with
     annots, by the forms of its annotations' appearances. No content is read. Recording a code nobody drew is safe: blankPicFonts keeps every code a
     saved page, form or appearance still draws (and every code of the fonts a holder it can't read lists), so only glyphs nothing draws go.
     ctx: the document the page is in (default: the output document). */
  picPage(node,ctx,annots){
    const {PDFDict,PDFRef,PDFArray}=PDFLib,R=pNm('Resources'),FN=pNm('Font'),XO=pNm('XObject'),seen=new Set();
    ctx=ctx||this.doc.context;
    const own=ctx===this.doc.context,M=()=>this.picClr||(this.picClr=new Map());
    const res=r=>{
      const fonts=r&&pLook(ctx,r.get(FN),PDFDict);
      if(fonts) for(const [,fr] of fonts.entries()){
        const d=pLook(ctx,fr,PDFDict);
        if(!d||!(fr instanceof PDFRef)||pName(d.get(pNm('Subtype')))!=='Type3'||!RP_FONT.test(pName(d.get(pNm('Name'))))) continue;
        const cp=pLook(ctx,d.get(pNm('CharProcs')),PDFDict);
        if(!cp) continue;
        const fp=(own&&this.picCopy?.get(fr.tag))||this.picFp(d,ctx);
        if(!fp) continue;
        const S=M();
        if(!S.has(fp)) S.set(fp,new Set());
        for(const [k] of cp.entries()){const m=/^g(\d+)$/.exec(k.decodeText());if(m) S.get(fp).add(+m[1]);}/* the codes it has procedures for, code 32 has none */
      }
      const xo=r&&pLook(ctx,r.get(XO),PDFDict);
      if(xo) for(const [,q] of xo.entries()) form(ctx.lookup(q));
    };
    const form=x=>{
      if(pName(x?.dict?.get(pNm('Subtype')))!=='Form'||seen.has(x)) return;
      seen.add(x);
      const fr=pLook(ctx,x.dict.get(R),PDFDict);
      if(fr) res(fr);/* a form without its own /Resources draws with its parent's, which is walked */
    };
    try{
      res(pLook(ctx,node.get(R)||node.getInheritableAttribute?.(R),PDFDict));
      if(annots){const an=pLook(ctx,node.get(pNm('Annots')),PDFArray);if(an) for(const r of an.asArray()) for(const x of apForms(ctx,pLook(ctx,r,PDFDict))) form(x);}
    }catch(e){console.warn('Folio: a page that leaves the save could not be read for its picture glyphs',e);}
  },
  /* The scan picGone uses: scan(resources,text,walkForms) records the pool codes the text draws; form(x,parent) does a form XObject. */
  picWalk(ctx){
    const {PDFDict}=PDFLib,own=ctx===this.doc.context,seen=new Set(),FN=pNm('Font'),R=pNm('Resources'),XO=pNm('XObject');
    const scan=(res,text,walk)=>{
      const fonts=res&&pLook(ctx,res.get(FN),PDFDict),L=new Map();
      if(fonts) for(const [k,r] of fonts.entries()){
        const d=pLook(ctx,r,PDFDict);
        if(!d||!(r instanceof PDFLib.PDFRef)||pName(d.get(pNm('Subtype')))!=='Type3'||!RP_FONT.test(pName(d.get(pNm('Name'))))) continue;
        const fp=(own&&this.picCopy?.get(r.tag))||this.picFp(d,ctx);
        if(fp) L.set(k.decodeText(),fp);
      }
      if(L.size&&text!=null&&!csOps(text).bad) for(const rec of csText(csOps(text),nm=>L.has(nm)?{two:false,w:()=>0,ws:()=>false}:null)){
        const fp=rec.fn!=null?L.get(rec.fn):null;
        if(!fp||rec.lost||!rec.known) continue;
        const M=this.picClr||(this.picClr=new Map());
        if(!M.has(fp)) M.set(fp,new Set());
        for(const it of rec.items) if(it.s!=null) M.get(fp).add(it.s.charCodeAt(0));
      }
      const xo=walk&&res&&pLook(ctx,res.get(XO),PDFDict);
      if(xo) for(const [,r] of xo.entries()) form(ctx.lookup(r),res);
    };
    const form=(x,parent)=>{
      if(pName(x?.dict?.get(pNm('Subtype')))!=='Form'||seen.has(x)) return;
      seen.add(x);
      const fr=pLook(ctx,x.dict.get(R),PDFDict);
      scan(fr||parent,streamText(ctx,x),!!fr);
    };
    return {scan,form};
  },
  /* After the page loop (RV7): a code a mark cleared (this.picClr, by font key) leaves the font itself, with its picture and its text, when no
     saved page, form XObject or annotation appearance that lists the font draws it. Every holder is read with the Tf-aware scan; one that can't
     be read (or a form without resources of its own, which draws with its page's) counts as drawing every code of the fonts it lists, so a
     font such a holder lists is left as it is. */
  blankPicFonts(nodes){
    if(!this.picClr?.size) return;
    const {PDFDict,PDFRef,PDFArray}=PDFLib,ctx=this.doc.context,R=pNm('Resources'),FN=pNm('Font'),XO=pNm('XObject');
    const drawn=new Map(),tg=new Map(),seen=new Set(),fpMemo=new Map();
    const D=tag=>{let x=drawn.get(tag);if(!x){x={all:false,codes:new Set()};drawn.set(tag,x);}return x;};
    const fpOfFont=r=>{
      if(!(r instanceof PDFRef)) return null;
      if(!fpMemo.has(r.tag)){
        let fp=this.picCopy?.get(r.tag)||null;
        if(!fp){const d=pLook(ctx,r,PDFDict);fp=d&&pName(d.get(pNm('Subtype')))==='Type3'&&RP_FONT.test(pName(d.get(pNm('Name'))))?this.picFp(d):null;}
        fpMemo.set(r.tag,fp&&this.picClr.has(fp)?fp:null);
      }
      return fpMemo.get(r.tag);
    };
    /* the pool font objects a resource dictionary lists, by name: name -> ref tag (the object is what draws, not what it holds) */
    const listed=(res,L)=>{
      const fonts=res&&pLook(ctx,res.get(FN),PDFDict);
      if(fonts) for(const [k,r] of fonts.entries()){const fp=fpOfFont(r);if(fp){L.set(k.decodeText(),r.tag);if(!tg.has(fp)) tg.set(fp,new Map());tg.get(fp).set(r.tag,r);}}
    };
    const form=(x,parent)=>{
      if(pName(x?.dict?.get(pNm('Subtype')))!=='Form') return;
      const fr=pLook(ctx,x.dict.get(R),PDFDict);
      if(!fr){/* it draws with its parent's resources: every pool font the parent lists may be drawn whole (the parent's own scan walks the forms) */
        if(parent){const L=new Map();listed(parent,L);for(const t of L.values()) D(t).all=true;}
        return;
      }
      if(seen.has(x)) return;
      seen.add(x);
      scan(fr,streamText(ctx,x));
    };
    const scan=(res,text)=>{
      const L=new Map();
      listed(res,L);
      if(L.size){
        if(text==null||csOps(text).bad) for(const t of L.values()) D(t).all=true;
        else for(const rec of csText(csOps(text),nm=>L.has(nm)?{two:false,w:()=>0,ws:()=>false}:null)){
          const t=rec.fn!=null?L.get(rec.fn):null;
          if(t==null) continue;
          const x=D(t);
          if(rec.lost||!rec.known) x.all=true;
          else for(const it of rec.items) if(it.s!=null) x.codes.add(it.s.charCodeAt(0));
        }
      }
      const xo=res&&pLook(ctx,res.get(XO),PDFDict);
      if(xo) for(const [,r] of xo.entries()) form(ctx.lookup(r),res);
    };
    for(const node of nodes){
      const res0=pLook(ctx,node.get(R)||node.getInheritableAttribute?.(R),PDFDict),C=ctx.lookup(node.get(pNm('Contents'))),L=C instanceof PDFArray?C.asArray():C?[C]:[];
      let t='';
      for(const r of L){const u=streamText(ctx,ctx.lookup(r));if(u==null){t=null;break;}t+=u+'\n';}
      scan(res0,t);
      const an=pLook(ctx,node.get(pNm('Annots')),PDFArray);
      if(an) for(const r of an.asArray()){
        for(const x of apForms(ctx,pLook(ctx,r,PDFDict))) form(x,null);
      }
    }
    for(const [fp,M] of tg){
      for(const [tag,ref] of M){
        const x=drawn.get(tag);
        if(x?.all) continue;
        const d=pLook(ctx,ref,PDFDict),cp=d&&pLook(ctx,d.get(pNm('CharProcs')),PDFDict),has=new Set();
        if(cp) for(const [k] of cp.entries()){const m=/^g(\d+)$/.exec(k.decodeText());if(m) has.add(+m[1]);}
        /* only codes this object has a procedure for: a code none has (32, in the /Widths gap) would make picBlank refuse the whole font */
        const clear=[...this.picClr.get(fp)].filter(c=>has.has(c)&&!x?.codes.has(c)).sort((p,q)=>p-q);
        if(!clear.length) continue;
        const nd=d&&this.picBlank(ref,d,clear);
        if(!nd){console.warn('Folio: a picture font could not be cleared');continue;}
        for(const k of ['CharProcs','Resources','ToUnicode']) if(nd.get(pNm(k))) d.set(pNm(k),nd.get(pNm(k)));
        this.tus?.delete(ref.tag);/* toUni reads the new ToUnicode: the build can clear a font twice */
      }
    }
  },
  /* The picture fonts picRedact replaced (this.picOld, their ref tags) leave every saved page that only lists them (pages sharing one /Resources or
     inheriting it), so the old font, its pictures and its text go with sweepDoc. A page that draws the font (a Tf of its name), or whose content can't
     be read, or that has a form without its own /Resources (it would draw with the page's), keeps the name. */
  dropPicFonts(nodes){
    if(!this.picOld?.size) return;
    const {PDFDict,PDFRef}=PDFLib,ctx=this.doc.context,R=pNm('Resources'),FN=pNm('Font');
    for(const node of nodes){
      const res0=pLook(ctx,node.get(R)||node.getInheritableAttribute?.(R),PDFDict),fonts=res0&&pLook(ctx,res0.get(FN),PDFDict);
      if(!fonts) continue;
      const listed=[...fonts.entries()].filter(([,r])=>r instanceof PDFRef&&this.picOld.has(r.tag)).map(e=>e[0]);
      if(!listed.length) continue;
      const xo=pLook(ctx,res0.get(pNm('XObject')),PDFDict);
      if(xo&&[...xo.entries()].some(([,r])=>{const x=ctx.lookup(r);return pName(x?.dict?.get(pNm('Subtype')))==='Form'&&!x.dict.get(R);})) continue;
      const C=ctx.lookup(node.get(pNm('Contents'))),L=C instanceof PDFLib.PDFArray?C.asArray():C?[C]:[];
      let t='',bad=false;
      for(const r of L){const u=streamText(ctx,ctx.lookup(r));if(u==null){bad=true;break;}t+=u+'\n';}
      const O=bad?null:csOps(t);
      if(bad||O.bad) continue;
      const used=new Set(O.filter(o=>o.op==='Tf').map(o=>o.args[0]?.name));
      const del=listed.filter(k=>!used.has(k.decodeText()));
      if(!del.length) continue;
      const res=res0.clone(ctx),nf2=fonts.clone(ctx);
      for(const k of del) nf2.delete(k);
      res.set(FN,nf2);
      node.set(R,res);
    }
  },
  /* Record a picture or form XObject a redaction took out of a page: its ref's tag, and a fingerprint of its stream (a duplicated page
     carries its own copy of every listed picture, under new refs, that has the same bytes) */
  redAdd(r){
    (this.redGone||(this.redGone=new Set())).add(r.tag);
    const f=this.fpOf(r,true);
    if(f){const S=this.redFp||(this.redFp=new Set());S.add(f[0]);S.add(f[1]);}
  },
  /* [coarse, full] fingerprints of an Image or Form XObject (length, size, filter; then a hash of its stored bytes); the full one is
     only worked out when asked for or when the coarse one matches a recorded picture */
  fpOf(r,all){
    const x=this.doc.context.lookup(r),d=x?.dict,sub=d&&pName(d.get(pNm('Subtype')));
    if(sub!=='Image'&&sub!=='Form') return null;
    let b;
    try{b=x.contents||x.getContents();}catch(e){return null;}
    if(!b) return null;
    const N=k=>{const v=this.doc.context.lookup(d.get(pNm(k)));return v?.asNumber?v.asNumber():v?.toString?.()??'';};
    const c=[sub,b.length,N('Width'),N('Height'),N('Filter')].join('|');
    if(!all&&!this.redFp?.has(c)) return null;
    let h=2166136261;
    for(let i=0;i<b.length;i++) h=Math.imul(h^b[i],16777619);
    return [c,c+'|'+(h>>>0)];
  },
  /* does a ref name a recorded picture or form: by its tag, or by what it holds (a copy of it) */
  isRec(r){
    if(!(r instanceof PDFLib.PDFRef)) return false;
    if(this.redGone.has(r.tag)) return true;
    const m=this.recMemo||(this.recMemo=new Map());
    if(!m.has(r.tag)){const f=this.fpOf(r,false);m.set(r.tag,!!f&&this.redFp.has(f[1]));}
    return m.get(r.tag);
  },
  /* A page saved as a picture lists no pictures any more: its pictures and forms (the refs of its /XObject entries) are recorded for
     dropGone, which keeps any that another saved page or form still draws */
  recordOut(pg){
    this.picPage(pg.node);/* the pool codes of the fonts it lists (RV35) */
    const {PDFDict,PDFRef}=PDFLib,ctx=this.doc.context,res=pLook(ctx,pg.node.get(pNm('Resources')),PDFDict),xo=res&&pLook(ctx,res.get(pNm('XObject')),PDFDict);
    if(!xo) return;
    for(const [,r] of xo.entries()) if(r instanceof PDFRef&&['Image','Form'].includes(pName(ctx.lookup(r)?.dict?.get(pNm('Subtype'))))) this.redAdd(r);
  },
  /* After the page loop: a picture inPlace dropped (this.redGone, the tags of its refs) leaves every saved page and form XObject
     that lists it without drawing it, such as pages that share one /Resources or inherit it from the page tree; sweepDoc then
     drops it from the file. An owner whose content can't be read keeps the name. Only owners that list such a picture are read. */
  dropGone(nodes){
    this.dropPicFonts(nodes);
    this.blankPicFonts(nodes);
    if(!this.redGone?.size) return;
    this.recMemo=new Map();
    const {PDFDict,PDFRef}=PDFLib,ctx=this.doc.context,seen=new Set(),R=pNm('Resources'),X=pNm('XObject');
    /* does a form (through the forms its resources list) list a recorded picture? */
    const memo=new Map(),reaches=x=>{
      if(memo.has(x)) return memo.get(x);
      memo.set(x,false);
      const r0=pLook(ctx,x.dict.get(R),PDFDict),xo=r0&&pLook(ctx,r0.get(X),PDFDict);
      let hit=false;
      if(xo) for(const [,r] of xo.entries()){
        if(this.isRec(r)){hit=true;break;}
        const y=ctx.lookup(r);
        if(pName(y?.dict?.get(pNm('Subtype')))==='Form'&&y.dict.get(R)&&reaches(y)){hit=true;break;}
      }
      memo.set(x,hit);
      return hit;
    };
    const visit=(host,text)=>{
      const res0=pLook(ctx,host.get(R)||host.getInheritableAttribute?.(R),PDFDict),xo0=res0&&pLook(ctx,res0.get(X),PDFDict);
      if(!xo0) return;
      const listed=[],forms=[];
      for(const [k,r] of xo0.entries()){
        const x=ctx.lookup(r),rec=this.isRec(r);
        if(rec) listed.push(k);
        if(pName(x?.dict?.get(pNm('Subtype')))==='Form'&&x.dict.get(R)) forms.push({k,x,hit:rec||reaches(x)});
      }
      /* drawn: the names this owner draws; null when its content can't be read (then it keeps every name and its forms are all visited) */
      let drawn=null;
      if(listed.length||forms.some(f=>f.hit)){
        const t=text(),bk=bareNames(ctx,res0);
        const O=t!=null&&bk?csOps(t):null;
        if(O&&!O.bad){
          drawn=new Set(O.filter(o=>o.op==='Do').map(o=>o.args[0]?.name));
          for(const n of bk) drawn.add(n);
          /* pictures and forms (that reach a recorded picture) listed but not drawn by this owner */
          const del=[...listed,...forms.filter(f=>f.hit).map(f=>f.k)].filter(k=>!drawn.has(k.decodeText()));
          if(del.length){
            const res=res0.clone(ctx),xo=xo0.clone(ctx);
            for(const k of del) xo.delete(k);
            res.set(X,xo);
            host.set(R,res);
          }
        }
      }
      for(const f of forms) if(f.hit&&(!drawn||drawn.has(f.k.decodeText()))&&!seen.has(f.x)){seen.add(f.x);visit(f.x.dict,()=>streamText(ctx,f.x));}
    };
    for(const node of nodes) visit(node,()=>{
      const C=ctx.lookup(node.get(pNm('Contents'))),L=C instanceof PDFLib.PDFArray?C.asArray():C?[C]:[];
      let out='';
      for(const r of L){const t=streamText(ctx,ctx.lookup(r));if(t==null) return null;out+=t+'\n';}
      return out;
    });
  }
});

/* ===== Stage 4 part 5b follow-up: text edits on close lines =====
   A text edit's own glyphs (on its lines' baselines) are left out of the page image as it renders, and the cover turns
   see-through once that worked, so a line whose box overlaps the edited one isn't cut, and the real background shows. */
const coverKey=p=>{let k='';for(const o of p?.objs||[]) if(o.type==='patch'&&o.base) k+='|cv:'+o.id+':'+o.base.map(b=>b.join(',')).join(';');return k;};
FrameView.prototype.seeCovers=function(c){
  for(const o of this.p.objs) if(o.type==='patch'&&o.base){const el=this.pg.querySelector(`.ob[data-oid="${CSS.escape(o.id)}"]`);if(el) el.classList.toggle('see',seeThrough(o,c?._covers));}
};
/* a page re-renders when its text edits change (hidKey includes coverKey) */
{
  const r0=Viewer.refresh;
  Viewer.refresh=function(p,...a){const r=r0.call(this,p,...a);if(p&&(coverKey(p)||(viewOf(p)?.hk||'').includes('|cv:'))) FileCm.repaint();return r;};
}

/* ===== Stage 4 part 5c: true redaction =====
   Applying redactions keeps pages as they are: each mark becomes a redbox (a black box, never selectable), objects
   touching a mark are deleted, and the file's own annotations touching one (comments, links, form fields) are left out
   (App.clean.gone). Find, text selection, Edit text and Edit image skip what's under the boxes. Saving takes it out of
   the file (inPlace: glyphs touching a mark dropped, images under one dropped, everything clipped out of the marks);
   a page where that can't be done is saved as a picture with the boxes burned in. */
const redOut=p=>(p?.objs||[]).filter(o=>o.type==='redbox').flatMap(redQuads);
/* redOut with what each quad knows of the text it was made from: {q, ln (its line: angle, size, a baseline point; null for a mark without a line: one drawn as an
   area (Mark area, or a drag that starts off text), one on a text object's part, or one moved, resized or turned before Apply; a Mark text drag keeps
   its lines; a mark kept from v1.8.1 or earlier, or pasted on another page, has none), rtl, an and t (a right-to-left Find mark's anchor and text, for a
   one-quad mark that still has its line), ex (the mark was placed by Find: from the glyphs, with Find's estimate kept as fq, or anchored by its text,
   an; a mark with a line and without fq or an is a Mark text drag)} */
const redOutM=p=>(p?.objs||[]).filter(o=>o.type==='redbox').flatMap(o=>{const Q=redQuads(o),L=redLines(o),A=Q.length===1&&L[0]&&o.an&&o.txt;return Q.map((q,i)=>({q,ln:L[i],rtl:!!o.rtl,ex:!!(o.fq||o.an),...(A?{an:o.an,t:o.txt}:{})}));});
/* For pictures: the whole text line of every anchored right-to-left mark (its item's two ends along the baseline, a quarter of the size past each; the size
   above the baseline and 0.45 of it below). Its box sits where Find's estimate put it, which can miss the word itself, and a picture has no glyphs to take
   out: the line is burned in too. A page saved in place takes the found glyphs out instead. */
const redOutLines=p=>redOutM(p).filter(m=>m.an&&m.ln).map(({an,ln})=>{
  const r=ln[0]*Math.PI/180,ux=Math.cos(r),uy=Math.sin(r),size=ln[1],B=an.b,e0=B[0]*ux+B[1]*uy,e1=B[2]*ux+B[3]*uy,h=B[0]*uy-B[1]*ux;
  const lo=Math.min(e0,e1)-0.25*size,hi=Math.max(e0,e1)+0.25*size,P=(a,b)=>[a*ux+b*uy,a*uy-b*ux];/* a along the line, b toward the ascenders */
  return [...P(lo,h+size),...P(hi,h+size),...P(lo,h-0.45*size),...P(hi,h-0.45*size)];
});
const redHit=(p,quads)=>{const M=redOut(p);return M.length>0&&quads.some(q=>M.some(m=>quadsHit(q,m)));};
ObjTypes.redbox={
  label:'redaction',noSelect:true,fixed:true,
  make(){return h('div','ob ob-redbox');},
  paint(o,el){
    place(el,o);
    const s=svgIn(el,1,1),k=JSON.stringify(o.q||0);
    if(s._k===k) return;
    s._k=k;
    s.innerHTML=(o.q||FULLQ).map(q=>`<polygon points="${q[0]},${q[1]} ${q[2]},${q[3]} ${q[6]},${q[7]} ${q[4]},${q[5]}"/>`).join('');
  }
};
Object.assign(Redact,{
  async apply(){
    /* Redact.markHits makes the marks only when every page is placed: applying now would leave the found text in */
    if(Find.locked()) return;/* the wait toast, one at a time */
    const {n,pg}=this.count();
    if(!n){toast('Mark text or areas first, with Mark text or Mark area.');return;}
    /* the form fields a mark overlaps for real (2 pt or more both ways) go with it: named before anything is applied */
    const gone0=new Set((App.clean.gone||[]).map(x=>x.id)),fl=[];
    for(const p of App.pages){const marks=p.objs.filter(o=>o.type==='redact');if(!marks.length) continue;for(const a of await this.annsHit(p,marks)) if(a.field&&!gone0.has(a.id)&&!fl.includes(a.name)) fl.push(a.name);}
    const nm=s=>{s=String(s||'(unnamed)');return s.length>40?s.slice(0,39)+'…':s;},fnote=fl.length?` This also removes ${plural(fl.length,'form field')}: ${fl.slice(0,5).map(nm).join(', ')}${fl.length>5?` and ${fl.length-5} more`:''}.`:'';
    const ok=await Dialog.confirm('Apply redactions?',`${plural(n,'marked area')} on ${plural(pg,'page')} will be blacked out. What’s underneath (text, images, comments, links and form fields) is taken out of the file when you save, and the rest of each page stays as it is, text included. The PDF’s own drawings under a mark are hidden but stay in the file. Objects you added that touch a mark are deleted, except text found with Find, which loses only the marked words.${fnote}`,'Apply','danger');
    if(!ok) return;
    Busy.start('Applying redactions');
    let done=0,nfl=0;
    try{
      History.push('Apply redactions');
      for(const p of App.pages){const marks=p.objs.filter(o=>o.type==='redact');if(!marks.length) continue;nfl+=(await this.mark(p,this.cutText(p,marks)))||0;done++;}
    }catch(e){console.warn('redact',e);toast('Redaction couldn’t be applied to every page. Undo and try again.',{kind:'err'});}
    finally{this.cut=null;Busy.end();}
    Sel.clear();markDirty();FileCm.repaint();Viewer.build();requestAnimationFrame(redactAll);
    toast(`Redacted ${plural(done,'page')}${nfl?` and ${plural(nfl,'form field')}`:''}`,{action:{label:'Undo',run:()=>History.undoNow()}});
  },
  /* Marks made from text in an object you added (ot: [object id, a, b, text]) cut those characters out of it and go; the rest are returned.
     A mark whose object, text or place no longer matches is applied like a mark without `ot` (an area, a Mark text drag, a Find mark of the page's own text). All are checked before anything is cut. */
  cutText(p,marks){
    const cuts=new Map(),done=new Set();
    for(const mk of marks){
      const t=mk.ot,o=t&&p.objs.find(x=>x.id===t[0]&&x.type==='text');
      if(!o||!o.text) continue;
      const w=String(t[3]||'');
      let a=t[1];
      if(!w||o.text.slice(a,a+w.length)!==w){
        a=-1;
        for(let i=o.text.indexOf(w);i>=0;i=o.text.indexOf(w,i+1)) if(a<0||Math.abs(i-t[1])<Math.abs(a-t[1])) a=i;
      }
      if(a<0) continue;
      const mq=redQuads(mk);
      if(!textQuads(o,a,a+w.length).some(q=>mq.some(m=>quadsHit(q,m)))) continue;
      if(!cuts.has(o)) cuts.set(o,[]);
      cuts.get(o).push([a,a+w.length]);done.add(mk);
    }
    this.cut=new Set();/* objects cut here: mark leaves them alone, so neither a hand mark nor the PDF's part of the same hit is tested against the reflowed text */
    if(!done.size) return marks;
    const rest=marks.filter(x=>!done.has(x)),RQ=rest.flatMap(redQuads),restHit=q=>RQ.some(m=>quadsHit(q,m));
    for(const [o,R] of cuts){
      /* the characters that stay, where they are now: under another mark (one without `ot`, or one that no longer resolves) the object is deleted here */
      const R2=typeof mathFor==='function'&&mathFor(o)?mathWiden(o.text,R):R;/* a hit inside a formula takes the whole formula (math.js) */
      const sp=cutSpans(o.text,R2),keep=[];let at=0;
      for(const [x,y] of sp){if(x>at) keep.push([at,x]);at=y;}
      if(at<o.text.length) keep.push([at,o.text.length]);
      /* only characters that draw something count: spaces paint nothing, so a mark reaching into one beside a cut word is no reason to keep or lose the box */
      const ink=[];for(const [x,y] of keep) for(const m of o.text.slice(x,y).matchAll(/\S+/g)) ink.push([x+m.index,x+m.index+m[0].length]);
      if(ink.some(([x,y])=>textQuads(o,x,y).map(redInQ).some(restHit))){p.objs=p.objs.filter(x=>x!==o);continue;}/* left whole by another mark: it goes, whatever its stored box says */
      o.text=cutRanges(o.text,R2);
      if(!o.text.trim()) p.objs=p.objs.filter(x=>x!==o);else{fitText(o);this.cut.add(o);}
    }
    p.objs=p.objs.filter(x=>!done.has(x));
    objsChanged(p);
    return rest;
  },
  async mark(p,marks){
    const Q=marks.flatMap(redQuads),hit=q=>Q.some(m=>quadsHit(q,m));
    p.objs=p.objs.filter(o=>['redact','redbox','patch'].includes(o.type)||!(this.cut?.has(o)?false:hit(objQuad(o))))
      .map(o=>o.type==='redact'?{id:uid('o'),type:'redbox',x:o.x,y:o.y,w:o.w,h:o.h,rot:o.rot||0,...(o.q?{q:o.q}:{}),...(o.ln?{ln:o.ln}:{}),...(o.lb?{lb:o.lb}:{}),...(o.fq?{fq:o.fq}:{}),...(o.fl?{fl:o.fl}:{}),...(RTL_RE.test(o.txt||'')?{rtl:1,...(o.an&&o.txt?{an:o.an,txt:o.txt}:{})}:{})}:o);
    if(p.src==null) return 0;
    const G=App.clean.gone=[...(App.clean.gone||[])],have=new Set(G.map(x=>x.id));
    let nfl=0;
    for(const a of await this.annsHit(p,marks)){
      if(have.has(a.id)) continue;
      have.add(a.id);G.push({id:a.id,src:p.src,si:p.si,rect:a.field?null:a.rect,...(a.field?{field:true}:{})});
      if(a.field) nfl++;
    }
    return nfl;
  },
  /* The file's annotations under a page's marks: [{id, rect, field, name}]. A link or comment goes when a mark touches its box; a form field only when a mark
     overlaps its rectangle by 2 pt (or the whole of a smaller one) both ways, so padding that grazes a field leaves it. */
  async annsHit(p,marks){
    if(p.src==null) return [];
    const Q=marks.flatMap(redQuads);
    let anns=[];
    try{anns=await (await App.sources.get(p.src).pdf.getPage(p.si+1)).getAnnotations({intent:'display'});}catch(e){}
    const v=p.view,out=[];
    for(const a of anns){
      if(!a.rect||!a.id) continue;
      const [x1,y1,x2,y2]=a.rect,X0=Math.min(x1,x2)-v[0],X1=Math.max(x1,x2)-v[0],Y0=v[3]-Math.max(y1,y2),Y1=v[3]-Math.min(y1,y2),B=[X0,Y0,X1,Y0,X0,Y1,X1,Y1],fld=a.subtype==='Widget';
      const need=[Math.min(2,X1-X0),Math.min(2,Y1-Y0)];
      if(!Q.some(m=>quadsHit(B,m)&&(!fld||(o=>o[0]>=need[0]-1e-9&&o[1]>=need[1]-1e-9)(quadRectOverlap(m,[X0,Y0,X1,Y1]))))) continue;
      out.push({id:p.src+':'+a.id,rect:a.rect,field:fld,name:a.fieldName});
    }
    return out;
  }
});
/* What's under the boxes can't be selected, edited or taken out of the page */
function redactText(v){
  const M=redOut(v?.p),L=v?.layers?.text;
  if(!L) return;
  for(const sp of L.querySelectorAll('span')){
    let hit=false;
    if(M.length){
      sp.classList.remove('red-x');
      const r=sp.getBoundingClientRect();
      if(r.width){const C=[[r.left,r.top],[r.right,r.top],[r.left,r.bottom],[r.right,r.bottom]].flatMap(([x,y])=>{const n=clientToNative(v,x,y);return [n.x,n.y];});hit=M.some(m=>quadsHit(C,m));}
    }
    sp.classList.toggle('red-x',hit);
  }
}
const redactAll=()=>{for(const v of Viewer.views.values()) redactText(v);};
bus.on('text',v=>redactText(v));
bus.on('restore',()=>requestAnimationFrame(redactAll));
{
  const er0=editRuns;
  editRuns=async function(p,v,runs,click){
    const M=redOut(p);
    if(M.length){
      const lq=l=>{const r=lineRect(l);return [[r.x,r.y],[r.x+r.w,r.y],[r.x,r.y+r.h],[r.x+r.w,r.y+r.h]].flatMap(([x,y])=>rotVec(x,y,l.ang));};
      runs=runs.filter(run=>!run.some(l=>M.some(m=>quadsHit(lq(l),m))));
      if(!runs.length){toast('That text was redacted.');return;}
    }
    return er0.call(this,p,v,runs,click);
  };
  const at0=ImgEdit.at;
  ImgEdit.at=async function(hit,quiet){
    const M=redOut(hit?.p);
    if(M.length){const m=await ImgModel.get(hit.p),g=m&&imgAt(m,hit,hit.p);if(g&&M.some(q=>quadsHit(g.q,q))){if(!quiet) toast('That image was redacted.');return false;}}
    return at0.call(this,hit,quiet);
  };
  /* Every other way to take out, copy or download an image refuses too (the menu and the toast call take directly; the
     copy and the download read the image's pixels), so a redacted image's pixels never leave under a mark (S-redact-7) */
  const take0=ImgEdit.take;
  ImgEdit.take=async function(p,g,m){
    if(g&&redHit(p,[g.q])){toast('That image was redacted.');return;}
    return take0.call(this,p,g,m);
  };
  const pf0=ImgOut.pdfFile;
  ImgOut.pdfFile=async function(p,g,m){
    if(g&&redHit(p,[g.q])) return null;
    return pf0.call(this,p,g,m);
  };
  const redImgAt=hit=>{const m=hit&&ImgModel.peek(hit.p),g=m&&imgAt(m,hit,hit.p);return !!g&&redHit(hit.p,[g.q]);};
  const menu0=Hooks.pageMenu;
  Hooks.pageMenu=(L,hit)=>{
    menu0?.(L,hit);
    if(!redImgAt(hit)) return;
    const gone=['Edit this image','Copy image','Download image'];
    for(let i=L.length-1;i>=0;i--) if(L[i]&&gone.includes(L[i].label)) L.splice(i,1);
    for(let i=L.length-1;i>=0;i--) if(L[i]==='-'&&(i===0||L[i-1]==='-'||i===L.length-1)) L.splice(i,1);
  };
  const hint0=noTextHint;
  noTextHint=p=>{
    const d=lastDown,hit=d&&pageAtPoint(d.x,d.y);
    if(redImgAt(hit)){toast('That image was redacted.');return;}
    hint0(p);
  };
}

/* ===== Stage 4 part 5c follow-ups: a text edit keeps the rest of its line =====
   When an edit of the PDF's text closes, the unchanged start and end of the line stay the PDF's own glyphs (colors,
   fonts and bold kept): the cover shrinks to the characters that changed (tight baseline ends, base[6]) and the text
   object keeps only the new characters, in the font and color of the ones they replace. When the new characters are
   wider or narrower, the rest of the line is replaced too, so nothing overlaps. One-line edits of level text only. */
const EditKeep=new WeakMap();
/* What has to stay the same for an edit to be written into the text it replaces: place, size, style and font */
const inlKey=o=>JSON.stringify([Math.round(o.x*100),Math.round(o.y*100),o.size,o.rot||0,o.font||'',!!o.bold,!!o.italic,o.color||'',o.pf?.ln||'',o.tw||'',o.align||'left',o.patch||'']).concat(inlKeyMore(o));
/* background, opacity and line spacing count only when set, so the key of an edit saved before they did stays the same */
function inlKeyMore(o){const m=[o.bg||'',o.opacity!=null&&o.opacity!==1?o.opacity:'',o.lh&&o.lh!==1.2?o.lh:''];return m.some(x=>x!=='')?'|'+m.join(','):'';}
const LIG_SPLIT={'\uFB00':'ff','\uFB01':'fi','\uFB02':'fl','\uFB03':'ffi','\uFB04':'ffl','\uFB05':'st','\uFB06':'st'};
/* A TextModel line's characters, [{ch, x0, x1, it, off (the unit's offset in it.str)}], built the way its text is; null when they don't match its text */
function lineChars(m,l){
  const [a,b]=String(l.key).split('-').map(Number),lo=Math.min(a,b),hi=Math.max(a,b);
  const its=m.items.filter(it=>it.idx>=lo&&it.idx<=hi&&it.str&&Math.abs(it.uy-l.uy)<0.5*l.size&&it.ux>=l.ux0-0.5&&it.ux<=l.ux1+0.5).sort((p,q)=>p.ux-q.ux);
  if(its.some(it=>it.dir==='rtl')) return null;
  const out=[];
  let end=null;
  for(const it of its){
    if(end!=null&&it.ux-end>0.18*it.size&&!(out.length&&/\s/.test(out[out.length-1].ch))&&!/^\s/.test(it.str)) out.push({ch:' ',x0:end,x1:it.ux,it:null});
    const B=graphemeBounds(it.str);/* every unit of a cluster gets the cluster's x0 and x1, so unkeepAt's centres can't pull them apart */
    for(let q=0;q+1<B.length;q++){
      const cx0=uAt(it,B[q]),cx1=uAt(it,B[q+1]);
      for(let k=B[q];k<B[q+1];k++){
        if(B[q+1]-B[q]>1){out.push({ch:it.str[k],x0:cx0,x1:cx1,it,off:k});continue;}
        const L=LIG_SPLIT[it.str[k]]||it.str[k];
        for(let j=0;j<L.length;j++) out.push({ch:L[j],x0:cx0+(cx1-cx0)*j/L.length,x1:cx0+(cx1-cx0)*(j+1)/L.length,it,off:k});
      }
    }
    end=it.ux+it.w;
  }
  while(out.length&&/\s/.test(out[out.length-1].ch)) out.pop();
  return out.map(c=>c.ch).join('')===l.text?out:null;
}
/* Moves a line's characters to where the PDF's own font puts them: each run's glyph widths (when the font is loaded and
   has all the run's characters) scaled so the run still ends where it did. lineChars' estimate uses a standard family's widths
   and is off by a couple of points mid-line. Done once per line. */
function lineRefine(C,p,m){
  if(C.rf) return;
  C.rf=true;
  const runs=new Map();
  for(const c of C) if(c.it){const L=runs.get(c.it)||[];L.push(c);runs.set(c.it,L);}
  for(const [it,L] of runs){
    const PF=it.font?PdfFonts.load(p.src,it.font,m.page):null;
    if(!PF||it.dir==='rtl'||L.length!==it.str.length||graphemeBounds(it.str).length!==it.str.length+1||[...it.str].some(ch=>LIG_SPLIT[ch])||pfCover(PF,it.str)<1) continue;
    const w=L.map(c=>{const g=PF.map.get(c.ch);return g?g.w:charW(c.ch,it.fam)/100;}),tot=w.reduce((a,b)=>a+b,0);
    if(!(tot>0)) continue;
    let acc=0;
    L.forEach((c,k)=>{c.x0=it.ux+it.w*acc/tot;acc+=w[k];c.x1=it.ux+it.w*acc/tot;});
  }
}
/* ===== Edit colours (pure, unit-tested) =====
   Chromium draws the page with LCD (subpixel) anti-aliasing, so a thin stem has no pixel at the text's true colour: its channels
   reach full coverage in neighbouring pixels. inkColor joins them; editColorAt picks which character's colour an edit takes. */
/* The ink colour of the columns [x0,x1) of an RGBA strip d (W by H) over the page colour around the line, bg ([r,g,b]).
   First what the character sits on. Its flat colours are counted: its columns and 4 px each side, every row, at 16 levels a
   channel, a pixel only when its right neighbour has the same levels (an LCD fringe is one pixel wide). Of those at least a
   quarter as common as the commonest, the commonest that isn't bg (within 24) and that the ink stands out from is the
   background: S, the median of its pixels, is B, and P is the pixel that contrasts most with S (over 60) on the rows where S
   shows. The ink must be darker than S and apart from bg (over 24): a highlight or fill is lighter than the text on it, while
   a stroke wide enough to outnumber what surrounds it is darker than that, so a stroke is never taken for the background. A
   colour less common than bg must also show in the character's inner columns: the first or last letter of a highlighted
   word has page white beside it, a letter beside a highlight doesn't sit on it. Without such a colour, B is bg and P the
   pixel that contrasts most with bg (over 60) in the columns. A P with a row neighbour of its own colour (within 6) is covered
   in full across (a stroke wider than the LCD filter), so its colour is the ink's. Otherwise a window on P's row grows from P
   to each side while the next pixel still contrasts with B (over 12) and doesn't start a flat run of another colour (two
   neighbouring pixels within 6, more than 12 from P's colour), at most 6 pixels a side, inside the strip: whole strokes, and
   not what they sit on. Per channel: sum is its ink over the window (only on P's side of B) and far its largest. top is the
   largest sum, and D the largest far*top/sum over the channels with sum over 20% of top. Every channel with ink is B plus
   D*sum/top, capped at full strength; one without stays B. On a background S the result is never near S (it wouldn't show):
   within half of P's distance from S, it is the pixel that contrasts most with S. A hex colour, or null when nothing
   contrasts. Known limits:
   (1) A stroke thinner than a pixel (text under about 12 px an em: 13 pt text below about 90%) reads lighter than its ink, and on a highlight it can lean to the highlight's hue; when the strongest letter of the word reads within 40 of black, an edit takes that letter's colour (for black text black or a near-black within 40 of it, such as #1f1512 at 50%; for dark navy, green, red or grey the word's darkest reading, which can be one letter misread darker in another hue), so a dark letter of another colour inside a black word (dark grey, a dark teal or dark red initial) takes black; words further from black keep the lighter reading.
   (2) Text lighter than the highlight, fill or box it sits on (light grey on yellow, mid grey on a saturated marker, white on a dark badge only as wide as the words, light text on a highlight on a dark page) comes out wrong, usually darker or in the fill's hue.
   (3) A rule, underline or box edge of another colour inside the line's height can take over when it contrasts with the page more than the text does, whether it touches the text or not.
   (4) A highlight that covers less than about half the line's height is often missed, and text on it reads as a mix of the two.
   (5) A background that changes across the line's height (a gradient) can tint thin text below 100%.
   (6) At very small zooms (about 50%), glyphs are too faint to recover the exact colour. */
function inkColor(d,W,H,x0,x1,bg){
  const at=(x,y)=>(y*W+x)*4,px=k=>[d[k],d[k+1],d[k+2]],dist=(p,q)=>Math.abs(p[0]-q[0])+Math.abs(p[1]-q[1])+Math.abs(p[2]-q[2]);
  const a0=Math.max(0,x0),a1=Math.min(W,x1),n0=Math.max(0,x0-4),n1=Math.min(W,x1+4);
  inkColor.back=bg;/* what the character sits on, read by charColors */
  if(a1<=a0) return null;
  const hex=c=>'#'+c.map(v=>Math.max(0,Math.min(255,Math.round(v))).toString(16).padStart(2,'0')).join('');
  const all=[...Array(H).keys()],lum=c=>0.2126*c[0]+0.7152*c[1]+0.0722*c[2];
  const pick=(B,ys)=>{let r=null,bd=60;for(let x=a0;x<a1;x++) for(const y of ys){const dd=dist(px(at(x,y)),B);if(dd>bd){bd=dd;r={x,y,c:px(at(x,y))};}}return r;};
  const flat=(x,y)=>{const c=px(at(x,y));return (x>0&&dist(px(at(x-1,y)),c)<=6)||(x<W-1&&dist(px(at(x+1,y)),c)<=6);};
  const bins=new Map(),qa=k=>(d[k]>>4)<<8|(d[k+1]>>4)<<4|d[k+2]>>4;
  for(let y=0;y<H;y++) for(let x=n0;x<n1-1;x++){const k=at(x,y),q=qa(k);if(qa(k+4)!==q) continue;let e=bins.get(q);if(!e) bins.set(q,e={k:[],s:[0,0,0],in:0});e.k.push(k);e.s[0]+=d[k];e.s[1]+=d[k+1];e.s[2]+=d[k+2];if(x>a0&&x<a1-1) e.in++;}
  const L=[...bins.values()].sort((p,q)=>q.k.length-p.k.length);
  let B=bg,P=pick(bg,all),S=null,page=false;
  for(const e of L){
    if(e.k.length<0.25*L[0].k.length) break;
    if(dist(e.s.map(v=>v/e.k.length),bg)<=24){page=true;continue;}
    if(page&&e.in<0.15*e.k.length) continue;
    const c=[0,1,2].map(j=>{const v=e.k.map(k=>d[k+j]).sort((p,q)=>p-q);return v[v.length>>1];});
    const ys=all.filter(y=>{for(let x=n0;x<n1;x++) if(dist(px(at(x,y)),c)<=24) return true;return false;}),Q=pick(c,ys);
    if(Q&&dist(Q.c,bg)>24&&lum(c)>lum(Q.c)){S=c;B=c;P=Q;break;}
  }
  inkColor.back=B;
  if(!P) return null;
  let res;
  if(flat(P.x,P.y)) res=P.c;
  else{
    const y=P.y,fl=(x,s)=>{const o=x+s;return o>=0&&o<W&&dist(px(at(x,y)),px(at(o,y)))<=6&&dist(px(at(x,y)),P.c)>12;};
    const sg=[0,1,2].map(c=>Math.sign(P.c[c]-B[c])),sum=[0,0,0],far=[0,0,0],ct=x=>dist(px(at(x,y)),B);
    let lo=P.x,hi=P.x;
    while(P.x-lo<6&&lo>0&&ct(lo-1)>12&&!fl(lo-1,-1)) lo--;
    while(hi-P.x<6&&hi<W-1&&ct(hi+1)>12&&!fl(hi+1,1)) hi++;
    for(let x=lo;x<=hi;x++){const k=at(x,y);for(let c=0;c<3;c++){const e=sg[c]*(d[k+c]-B[c]);if(e>0){sum[c]+=e;if(e>far[c]) far[c]=e;}}}
    const top=Math.max(...sum);
    let D=0;
    for(let c=0;c<3;c++) if(sum[c]>0.2*top) D=Math.max(D,far[c]*top/sum[c]);
    res=[0,1,2].map(c=>{const e=sum[c]>0?Math.min(D*sum[c]/top,sg[c]>0?255-B[c]:B[c]):0;return B[c]+sg[c]*e;});
  }
  if(S){const Q=pick(S,all);if(Q&&dist(res,S)<0.5*dist(Q.c,S)) res=Q.c;}
  return hex(res);
}
/* The colour an edit of the line t0 takes when the span [a, n-b) is replaced (cols: each character's colour or null): the first
   non-space character it replaces, else the nearest before it, else the nearest after. An insertion takes the colour before it.
   Small text near black: a stroke thinner than a pixel is never covered in full, so an l, an i or a full stop reads as a
   lighter, tinted version of its ink (#472737 for an l of 13 pt black Helvetica at 71%). When the text is small (em, the font
   size in canvas pixels, under 12, or up to 14 when each character's own background is known: cols.bgs, what it sits on, which
   the strongest colour and the reading are measured against instead of the page colour) and the strongest colour among the characters of that character's word (the most unlike bg,
   the page colour around the line) is within 40 of black in every channel, a character whose colour is black part of the way
   from bg (each channel 55% to 110% of the way, within 35% of each other) gives that strongest colour: black or a near-black within 40
   of it for black text, the word's own darkest reading (it can be one letter misread darker in another hue) for dark navy,
   green, red or grey text. Words further from black keep each letter's reading. */
function editColorAt(t0,a,b,cols,bg,em){
  const n=t0.length,ok=i=>cols[i]&&!/\s/.test(t0[i]);
  let i=-1;
  for(let j=a;j<n-b&&i<0;j++) if(ok(j)) i=j;
  for(let j=Math.min(a,n)-1;j>=0&&i<0;j--) if(ok(j)) i=j;
  for(let j=Math.max(n-b,0);j<n&&i<0;j++) if(ok(j)) i=j;
  if(i<0) return null;
  return (bg&&(cols.bgs?em<=14:em<12)&&thinBlack(t0,i,cols,bg))||cols[i];
}
/* the strongest colour of the word around character i (a hex string) when character i reads as a lighter version of it, else null */
function thinBlack(t0,i,cols,bg){
  const h=c=>[1,3,5].map(k=>parseInt(c.slice(k,k+2),16));
  let s=i,e=i;
  while(s>0&&!/\s/.test(t0[s-1])) s--;
  while(e<t0.length-1&&!/\s/.test(t0[e+1])) e++;
  const own=j=>cols.bgs?.[j]||bg;/* each letter is measured against what it sits on (a highlight), not the page colour around the line */
  let N=null,nh=null,nd=-1;
  for(let j=s;j<=e;j++) if(cols[j]){const c=h(cols[j]),g=own(j),d=Math.abs(c[0]-g[0])+Math.abs(c[1]-g[1])+Math.abs(c[2]-g[2]);if(d>nd){N=c;nh=cols[j];nd=d;}}
  if(!N||Math.max(...N)>40) return null;
  const C=h(cols[i]),t=[],gi=own(i);
  for(let c=0;c<3;c++){if(gi[c]>=48) t.push((gi[c]-C[c])/gi[c]);else if(C[c]>48) return null;}
  if(!t.length) return null;
  const lo=Math.min(...t),hi=Math.max(...t);
  return lo>=0.55&&hi<=1.1&&hi-lo<=0.35?nh:null;
}
/* ===== end of edit colours ===== */
/* Each character's color, from the page image before the edit hides it (inkColor); null for a space */
function charColors(v,l,C){
  const c=v?.canvas;
  if(!c||!C.length) return null;
  const s=c.width/v.p.w,X0=Math.max(0,Math.floor(C[0].x0*s)-7),X1=Math.min(c.width,Math.ceil(C[C.length-1].x1*s)+7),Y0=Math.max(0,Math.floor((l.uy-l.asc*l.size)*s)),Y1=Math.min(c.height,Math.ceil((l.uy+l.desc*l.size)*s));
  if(X1<=X0||Y1<=Y0) return null;
  charColors.s=s;/* the scale read last: the edit colour rows read it through __fx (a module page can't wrap this function) */
  const W=X1-X0,H=Y1-Y0,d=c.getContext('2d').getImageData(X0,Y0,W,H).data,bg=(sampleLine(v,l).bg.match(/[0-9a-f]{2}/gi)||['ff','ff','ff']).map(x=>parseInt(x,16));
  const back=[],r=C.map(ch=>{if(/\s/.test(ch.ch)){back.push(null);return null;}const c=inkColor(d,W,H,Math.floor(ch.x0*s)-X0,Math.ceil(ch.x1*s)-X0,bg);back.push(inkColor.back);return c;});
  r.bg=bg;r.bgs=back;r.em=l.size*s;
  return r;
}
{
  const er1=editRuns;
  editRuns=async function(p,v,runs,click){
    const pre=[];
    let m=null;
    try{
      m=await TextModel.get(p);
      if(m&&v?.canvas) for(const run of runs){
        const l=run[0];
        if(run.length!==1||Math.abs(normDeg(l.ang||0))>0.5) continue;
        const C=lineChars(m,l),cols=C&&charColors(v,l,C);
        if(cols) pre.push({key:l.key,l,C,cols,m,text:l.text});
      }
    }catch(e){}
    const r=await er1.call(this,p,v,runs,click);
    for(const x of pre){const pt=p.objs.find(o=>o.type==='patch'&&o.lines?.length===1&&o.lines[0]===x.key),o=pt&&p.objs.find(o=>o.type==='text'&&o.patch===pt.id);if(o) EditKeep.set(o,x);}
    /* the edit keeps the PDF's own font when it has the line's characters (pdffonts.js) */
    if(m) for(const run of runs){const keys=run.map(l=>l.key).join(),pt=p.objs.find(o=>o.type==='patch'&&o.lines?.join()===keys),o=pt&&p.objs.find(o=>o.type==='text'&&o.patch===pt.id);if(o) PdfFonts.adopt(o,p.src,run[0].font,m.page);}
    return r;
  };
}
function keepLine(o,p,t0){
  const I=EditKeep.get(o),pt=o.patch&&p.objs.find(x=>x.id===o.patch),t1=o.text||'';
  if(!I||!pt||t1===t0||/\n/.test(t1)||I.text!==t0) return;
  const {l,C,cols,m}=I,n=t0.length;
  lineRefine(C,p,m);
  let [a,b]=editSpan(t0,t1);
  if(!a&&!b) return;/* all of it changed: the whole line stays one edit */
  const at=Math.min(a,n-1),it=C[at].it||C.find(c=>c.it)?.it,fi=it?fontInfo(m.page,{...l,font:it.font,fam:it.fam}):null;
  const st={font:fi?.fam||o.font,size:o.size,bold:!!fi?.bold,italic:!!fi?.italic};
  let mid=t1.slice(a,t1.length-b);
  const PF=PdfFonts.load(p.src,it?.font,m.page),mf=typeof FontMatch!=='undefined'?FontMatch.keepSt(o,it?.font,m.page):null,sw=mf?{...st,...mf}:st;/* the middle's letters the PDF font lacks are measured in the font the closest match will give them (fontmatch.js) */
  const wOf=x=>PF&&!mf?.whole&&pfCover(PF,x)===1?pfWidth(PF,x,o.size,ch=>Measure.w(ch,sw)):Measure.w(x,sw);
  const oldW=n-b>a?C[n-b-1].x1-C[a].x0:0,newW=mid?wOf(mid):0;
  if(b&&Math.abs(newW-oldW)>Math.max(0.5,0.15*l.size)){b=0;mid=t1.slice(a);}
  if(n-b>a){
    const xA=C[a].x0,xB=C[n-b-1].x1,r=lineRect(l),my=0.1*l.size,mx=0.02*l.size,col=pt.rects?.[0]?.[4]||'#ffffff';
    Object.assign(pt,{gm:1,ci:[a,n-b],x:xA-mx,y:r.y-my,w:xB-xA+2*mx,h:r.h+2*my,rot:0,rects:[[0,0,xB-xA+2*mx,r.h+2*my,col]],
      base:[[xA,l.uy,C[n-b-1].x0,l.uy,l.size,glyphMin(t0.slice(a,n-b)),0.15,0.15,...spanSpaces(t0,a,n-b)].map(v=>Math.round(v*100)/100)]});
  }else{p.objs=p.objs.filter(x=>x!==pt);delete o.patch;}/* only added at the end: nothing of the original to hide */
  if(!mid){p.objs=p.objs.filter(x=>x!==o);objsChanged(p);return;}
  Object.assign(o,{text:mid,font:st.font,bold:st.bold||undefined,italic:st.italic||undefined,color:editColorAt(t0,a,b,cols,cols.bg,cols.em)||o.color});
  if(!o.bold) delete o.bold;
  if(!o.italic) delete o.italic;
  if(b) o.kl=1;else delete o.kl;/* the line's end stays the PDF's: a font match must not change this edit's width much (fontmatch.js) */
  PdfFonts.adopt(o,p.src,it?.font,m.page);/* the characters it replaces were in that font */
  const Lt=layoutText(o);
  Object.assign(o,{w:Lt.W,h:Lt.H,x:a<n?C[a].x0:C[n-1].x1,y:l.uy-baselineOf(o,0)});
  objsChanged(p);
}
{
  const d0=TextEdit.done;
  TextEdit.done=function(...a){
    const S=this.on,r=d0.apply(this,a);
    const after=()=>{
      const same=!!(S?.o&&!S.fontSet&&styleKey(S.o)===S.style0);/* before keepLine, which narrows the object to the changed letters */
      if(S?.fromPdf&&S.o&&S.p?.objs.includes(S.o)&&same) keepLine(S.o,S.p,S.text0);
      /* an edit that stays where its cover is gets written into the text it replaces when saving (inPlace) */
      const o=S?.o;
      if(!o||!S.p?.objs.includes(o)||!o.patch||/\n/.test(o.text||'')) return;
      if(!S.fromPdf&&JSON.stringify(o)===S.orig) return;/* nothing changed (the entry may be gone: leave o.inl alone) */
      if(S.fromPdf){o.inlA=[o.x,o.y];o.inlS=same?styleKey(o):null;}/* where it was, and its style if the session kept the PDF's own */
      else if(o.inlA&&o.inlS===undefined){const O=JSON.parse(S.orig);o.inlS=same&&O.inl&&O.inl===inlKey(O)?styleKey(o):null;}/* an edit from before v1.1.4: its style only if it was still inlinable when the session began and the session kept it; null otherwise, so no later session adopts a restyled one */
      /* written into the original operation only while the size, color, font and so on are still the PDF's own */
      const cv=S.p.objs.find(x=>x.id===o.patch),turn=normDeg((o.rot||0)-(cv?.rot||0));/* and not turned since: writing into the operation can't turn it. keepLine levels its cover (ci), so a kept line's own tilt, up to 0.5 degrees, is no turn */
      if(o.inlA&&(turn===0||!!cv?.ci&&turn<=0.5)&&Math.abs(o.x-o.inlA[0])<0.01&&Math.abs(o.y-o.inlA[1])<0.01&&styleKey(o)===o.inlS) o.inl=inlKey(o);
      else delete o.inl;
    };
    if(r&&typeof r.then==='function') r.then(after);else after();
    return r;
  };
}

/* ===== Original text under an edit stays hidden (v1.7.2) =====
   The characters an Edit text cover hides (coveredChars) can't be selected, copied or marked: coverText hides them in the
   text layer (a whole span: cov-x, visibility:hidden and no selection, so it keeps its box; part of one: an <i class="cov-i">
   around them, so the span keeps its own geometry), and coveredOf gives the same ranges to the selection and Find. */
const coverTextKey=p=>{let k=coverKey(p);for(const o of p?.objs||[]) if(o.type==='patch'&&o.lines?.length) k+='|ct:'+o.id+':'+(o.ci||'')+':'+(o.base?'':JSON.stringify([o.x,o.y,o.w,o.h,o.rot||0,o.rects]));return k;};
const COVOF=new WeakMap();
/* Map(item index -> covered ranges) of a page's model, or null when nothing is covered */
function coveredOf(p,m){
  if(!p||!m||!p.objs.some(o=>o.type==='patch'&&o.lines?.length)) return null;
  const k=coverTextKey(p),c=COVOF.get(p);
  if(c&&c.m===m&&c.k===k) return c.v;
  const v=coveredChars(m.items,p.objs.filter(o=>o.type==='patch'),m.lines);
  COVOF.set(p,{m,k,v:v.size?v:null});
  return v.size?v:null;
}
function uncoverText(v){
  for(const L of [v.layers?.text,v.layers?.otext]) if(L){
    for(const sp of L.querySelectorAll('span.cov-x')) sp.classList.remove('cov-x');
    for(const sp of new Set([...L.querySelectorAll('i.cov-i')].map(i=>i.parentNode))){
      for(const i of sp.querySelectorAll(':scope>i.cov-i')) i.replaceWith(...i.childNodes);
      sp.normalize();
    }
  }
}
function coverText(v){
  const p=v?.p;
  if(!p||!v.alive) return;
  uncoverText(v);
  v.ck=coverTextKey(p);
  if(!p.objs.some(o=>o.type==='patch'&&o.lines?.length)) return;
  const run=m=>{
    if(!m||!v.alive||v.p!==p||(v.tk||'')!==TextModel.key(p)) return;
    uncoverText(v);
    const C=coveredOf(p,m);
    if(!C) return;
    const ix=m.byIdx||(m.byIdx=new Map(m.items.map((it,k)=>[it.idx,k])));
    for(const L of [v.layers?.text,v.layers?.otext]) if(L) for(const sp of L.querySelectorAll('span')){
      const k=ix.get(sp._ti),R=k!=null?C.get(k):null,str=k!=null?m.items[k].str:'';
      if(!R||sp.textContent!==str) continue;
      if(R.length===1&&R[0][0]===0&&R[0][1]>=str.length){sp.classList.add('cov-x');continue;}
      sp.textContent='';
      let at=0;
      for(const [a,b] of R){
        if(a>at) sp.append(str.slice(at,a));
        const i=document.createElement('i');i.className='cov-i';i.textContent=str.slice(a,b);sp.append(i);at=b;
      }
      if(at<str.length) sp.append(str.slice(at));
    }
  };
  const m=TextModel.peek(p);
  if(m) run(m);else TextModel.get(p).then(run);
}
const coverAll=()=>{for(const v of Viewer.views.values()) coverText(v);};
bus.on('text',v=>coverText(v));
bus.on('restore',()=>{coverAll();requestAnimationFrame(coverAll);});
bus.on('pages',()=>coverAll());
{
  const r0=Viewer.refresh;
  Viewer.refresh=function(p,...a){const r=r0.call(this,p,...a),v=p&&viewOf(p);if(v&&v.layers?.text&&v.ck!==coverTextKey(p)) coverText(v);return r;};
}
