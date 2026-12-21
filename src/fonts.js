
/* ===== Stage 5 part 4: Add fonts… =====
   The user's own fonts (TrueType or PostScript-outline OpenType files, .ttf and .otf, and the fonts of .ttc and .otc
   collections), picked once and kept in this browser (IndexedDB). They work like the bundled twins, and ahead of them: an edit of PDF text in a font of the same family
   uses the user's font for characters the PDF's own copy lacks (subsets hold only what the document used), and for
   all of them when the PDF's font isn't embedded; on screen as a FontFace, and embedded in saved files by the twins'
   embedder (CFF fonts as CIDFontType0 with FontFile3 /OpenType; a CID-keyed one whose CIDs differ from its glyph ids gets an identity charset in the embedded copy, so the codes are glyph ids). Variable CFF2 fonts, and fonts whose licence forbids
   embedding, are turned away with a reason. */
Object.assign(ICONS,{fonts:'<path d="M3.5 19L8 5h1.6l4.5 14M5.3 13.6h7"/><path d="M15.5 19v-6a2.6 2.6 0 0 1 5.2 0v6M15.5 15.6h5.2"/>'});

/* ===== Font files (pure, unit-tested) ===== */
const sfU16=(b,o)=>(b[o]<<8)|b[o+1],sfU32=(b,o)=>((b[o]<<24)>>>0)+(b[o+1]<<16)+(b[o+2]<<8)+b[o+3];
const sfTag=(b,o)=>String.fromCharCode(b[o],b[o+1],b[o+2],b[o+3]);
/* A font's tables, tag → bytes (off: where its table directory starts, for a font in a collection) */
function sfTables(b,off=0){
  const n=sfU16(b,off+4),T={};
  for(let k=0;k<n;k++){const r=off+12+16*k,o=sfU32(b,r+8),l=sfU32(b,r+12);if(o+l<=b.length) T[sfTag(b,r)]=b.subarray(o,o+l);}
  return T;
}
/* A font file from tables (ver: its signature, 0x00010000 for TrueType, 'OTTO' for CFF), with checksums and head's checkSumAdjustment */
function sfBuild(T,ver=0x00010000){
  const tags=Object.keys(T).sort(),n=tags.length,pad=l=>(l+3)&~3;
  let size=12+16*n;
  for(const t of tags) size+=pad(T[t].length);
  const out=new Uint8Array(size),dv=new DataView(out.buffer);
  let es=0;
  while((1<<(es+1))<=n) es++;
  dv.setUint32(0,ver>>>0);dv.setUint16(4,n);dv.setUint16(6,16<<es);dv.setUint16(8,es);dv.setUint16(10,n*16-(16<<es));
  const sum=(o,l)=>{let s=0;for(let i=0;i<l;i+=4) s=(s+(((out[o+i]<<24)|(out[o+i+1]<<16)|(out[o+i+2]<<8)|out[o+i+3])>>>0))>>>0;return s;};
  let at=12+16*n,head=-1;
  tags.forEach((t,k)=>{
    const d=T[t],r=12+16*k;
    for(let i=0;i<4;i++) out[r+i]=t.charCodeAt(i);
    out.set(d,at);
    if(t==='head'&&d.length>=12){head=at;out.fill(0,at+8,at+12);}
    dv.setUint32(r+4,sum(at,pad(d.length)));dv.setUint32(r+8,at);dv.setUint32(r+12,d.length);
    at+=pad(d.length);
  });
  if(head>=0) dv.setUint32(head+8,(0xB1B0AFBA-sum(0,size))>>>0);
  return out;
}
/* The fonts in a file: the one in a .ttf or .otf, or each of a collection's (.ttc, .otc) as a file of its own */
function sfFonts(b){
  if(sfTag(b,0)!=='ttcf') return [b];
  const out=[];
  for(let i=0;i<sfU32(b,8);i++){const o=sfU32(b,12+4*i);out.push(sfBuild(sfTables(b,o),sfU32(b,o)));}
  return out;
}
/* A PostScript name as Folio keeps it: printable ASCII without spaces (Local Font Access says "Microsoft Himalaya", the font's own name is "MicrosoftHimalaya") */
const sfPs=s=>String(s??'').replace(/[^\x21-\x7e]/g,'');
/* What Folio needs to know of a font: family and style, PostScript name, outlines, and whether it may be embedded (o: where a collection member's table directory starts) */
function sfInfo(b,o=0){
  const T=sfTables(b,o),nm=T.name,os=T['OS/2'],hd=T.head,N={};
  if(nm){
    const so=sfU16(nm,4);
    for(let k=0;k<sfU16(nm,2);k++){
      const r=6+12*k,pid=sfU16(nm,r),eid=sfU16(nm,r+2),lid=sfU16(nm,r+4),id=sfU16(nm,r+6),len=sfU16(nm,r+8),o=so+sfU16(nm,r+10);
      if(o+len>nm.length) continue;
      let s='';
      if(pid===3&&(eid===1||eid===10)){if(lid!==0x409&&N[id]) continue;for(let i=0;i+1<len;i+=2) s+=String.fromCharCode(sfU16(nm,o+i));}
      else if(pid===1&&eid===0){if(N[id]) continue;for(let i=0;i<len;i++) s+=String.fromCharCode(nm[o+i]);}
      else continue;
      N[id]=s;
    }
  }
  const sel=os?.length>63?sfU16(os,62):0,mac=hd?.length>45?sfU16(hd,44):0,fs=os?.length>9?sfU16(os,8):0,wt=os?.length>5?sfU16(os,4):400;
  const bold=!!(sel&0x20)||!!(mac&1)||wt>=600,italic=!!(sel&1)||!!(mac&2);
  /* the legacy family (name 1) groups Regular, Bold and Italic as Windows does; the typographic one (16) can span weights and sizes */
  return {family:N[1]||N[16]||'',typo:N[16]||'',sub:N[2]||N[17]||'',ps:sfPs(N[6]),bold,italic,st:(bold?'b':'')+(italic?'i':'')||'r',
    glyf:!!T.glyf&&!!T.loca,cff:!!T['CFF '],cff2:!!T.CFF2,embed:!(fs&2)||!!(fs&12),bitmap:!!(fs&0x200)};
}
/* The font of that PostScript name from a file's bytes, as a file of its own: the file itself when it is a plain font of that name, the one member of a collection (built alone), else null */
function sfFaceFor(b,ps){
  const want=sfPs(ps);
  if(!want) return null;
  try{
    if(sfTag(b,0)!=='ttcf') return sfInfo(b).ps===want?b:null;
    for(let i=0;i<sfU32(b,8);i++){const o=sfU32(b,12+4*i);if(sfInfo(b,o).ps===want) return sfBuild(sfTables(b,o),sfU32(b,o));}
  }catch(e){}
  return null;
}
/* The probe font (a few hundred bytes): an empty glyph 3 em wide (glyph 1: browsers treat glyph 0 as missing) that cmap format 13 gives to every code point from U+0020 to U+2FFFF. Behind a face in a font list it measures exactly 3 em for a character the face lacks. */
function sfProbe(){
  const w=(n,f)=>{const d=new DataView(new ArrayBuffer(n));f(d);return new Uint8Array(d.buffer);};
  const name=(()=>{
    const ids=[1,2,3,4,5,6],str=['FolioProbe','Regular','FolioProbe','FolioProbe','1.0','FolioProbe'],bytes=str.map(s=>{const o=new Uint8Array(s.length*2);for(let i=0;i<s.length;i++){o[2*i]=0;o[2*i+1]=s.charCodeAt(i);}return o;});
    const total=bytes.reduce((a,x)=>a+x.length,0),out=new Uint8Array(6+12*ids.length+total),dv=new DataView(out.buffer);
    dv.setUint16(2,ids.length);dv.setUint16(4,6+12*ids.length);
    let at=0;
    ids.forEach((id,k)=>{const r=6+12*k;dv.setUint16(r,3);dv.setUint16(r+2,1);dv.setUint16(r+4,0x409);dv.setUint16(r+6,id);dv.setUint16(r+8,bytes[k].length);dv.setUint16(r+10,at);out.set(bytes[k],6+12*ids.length+at);at+=bytes[k].length;});
    return out;
  })();
  const T={
    head:w(54,d=>{d.setUint32(0,0x00010000);d.setUint32(4,0x00010000);d.setUint32(12,0x5F0F3CF5);d.setUint16(18,1000);d.setUint16(46,8);d.setInt16(48,2);}),
    hhea:w(36,d=>{d.setUint32(0,0x00010000);d.setInt16(4,800);d.setInt16(6,-200);d.setUint16(10,3000);d.setInt16(18,1);d.setUint16(34,1);}),
    maxp:w(32,d=>{d.setUint32(0,0x00010000);d.setUint16(4,2);d.setUint16(14,2);}),
    hmtx:w(6,d=>{d.setUint16(0,3000);}),
    loca:w(6,()=>{}),
    glyf:new Uint8Array(4),
    cmap:w(12+16+12,d=>{d.setUint16(2,1);d.setUint16(4,3);d.setUint16(6,10);d.setUint32(8,12);d.setUint16(12,13);d.setUint32(16,16+12);d.setUint32(24,1);d.setUint32(28,0x20);d.setUint32(32,0x2FFFF);d.setUint32(36,1);}),
    name,
    'OS/2':w(78,d=>{d.setUint16(4,400);d.setUint16(6,5);d.setInt16(68,800);d.setInt16(70,-200);d.setUint16(74,800);d.setUint16(76,200);d.setUint16(62,0x40);d.setUint16(64,0x20);d.setUint16(66,0xFFFF);}),
    post:w(32,d=>{d.setUint32(0,0x00030000);d.setInt16(8,-100);d.setInt16(10,50);})
  };
  return sfBuild(T);
}
/* Tables a saved file and the screen don't need: OpenType layout, kerning, hinting caches, bitmaps and signatures */
const SF_DROP=new Set(['GSUB','GPOS','GDEF','BASE','JSTF','MATH','kern','DSIG','hdmx','LTSH','VDMX','PCLT','STAT','meta','morx','feat','trak','EBDT','EBLC','EBSC','CBDT','CBLC','sbix','SVG ']);
function sfTrim(b){const T=sfTables(b);for(const t of Object.keys(T)) if(SF_DROP.has(t)) delete T[t];return sfBuild(T,sfU32(b,0));}
/* A CID-keyed CFF table's CID for each glyph id (from its Top DICT's ROS and its charset); null for a font keyed by glyph
   names, whose glyph ids a PDF uses as CIDs as they are */
function cffCids(c){
  if(!c||c.length<4) return null;
  const u16=o=>(c[o]<<8)|c[o+1];
  const index=o=>{
    const n=u16(o);
    if(!n) return {n,off:[],end:o+2};
    const os=c[o+2],rd=q=>{let v=0;for(let i=0;i<os;i++) v=v*256+c[q+i];return v;},d=o+3+(n+1)*os-1,off=[];
    for(let i=0;i<=n;i++) off.push(d+rd(o+3+i*os));
    return {n,off,end:off[n]};
  };
  const top=index(index(c[2]).end);
  if(!top.n) return null;
  let p=top.off[0];
  const e=top.off[1],ops=[],D={};
  while(p<e){
    const b0=c[p];
    if(b0<=21){let k=b0;p++;if(b0===12){k=1200+c[p];p++;}D[k]=ops.splice(0);continue;}
    if(b0===28){ops.push((u16(p+1)<<16)>>16);p+=3;}
    else if(b0===29){ops.push((c[p+1]<<24)|(c[p+2]<<16)|(c[p+3]<<8)|c[p+4]);p+=5;}
    else if(b0===30){p++;while(p<e){const x=c[p++];if((x&15)===15||(x>>4)===15) break;}ops.push(0);}
    else if(b0>=32&&b0<=246){ops.push(b0-139);p++;}
    else if(b0>=247&&b0<=250){ops.push((b0-247)*256+c[p+1]+108);p+=2;}
    else if(b0>=251&&b0<=254){ops.push(-(b0-251)*256-c[p+1]-108);p+=2;}
    else p++;
  }
  if(!D[1230]||D[15]==null||D[17]==null) return null;/* no ROS: keyed by glyph names */
  const n=index(D[17][0]).n,cs=D[15][0],f=c[cs],cid=new Uint32Array(n);
  let q=cs+1,g=1;
  if(f===0) for(;g<n;g++,q+=2) cid[g]=u16(q);
  else if(f===1||f===2){while(g<n&&q+3<=c.length){const first=u16(q),left=f===1?c[q+2]:u16(q+2);q+=f===1?3:4;for(let i=0;i<=left&&g<n;i++) cid[g++]=first+i;}}
  else return null;
  return cid;
}
/* A family's key for matching: lower case, letters and digits only, MT and PS endings dropped */
const sfKey=s=>String(s||'').toLowerCase().replace(/[^a-z0-9]/g,'').replace(/(psmt|mt|ps)$/,'');
/* The readers and writers of CFF tables that cffToCID and cffIdentity share: INDEX, DICT, and byte joining */
function cffKit(c){
  const u16=o=>(c[o]<<8)|c[o+1];
  const idx=o=>{
    const n=u16(o);
    if(!n) return {n,o,end:o+2,off:[],items:[]};
    const os=c[o+2],rd=q=>{let v=0;for(let i=0;i<os;i++) v=v*256+c[q+i];return v;},d=o+3+(n+1)*os-1,off=[];
    for(let i=0;i<=n;i++) off.push(d+rd(o+3+i*os));
    return {n,o,end:off[n],off,items:off.slice(0,-1).map((s,i)=>c.subarray(s,off[i+1]))};
  };
  /* a DICT's entries: operator (two-byte ones as 1200 + the second byte), its raw bytes and integer operands */
  const dict=(s,e)=>{
    const out=[];
    let p=s,st=s,vals=[];
    while(p<e){
      const b0=c[p];
      if(b0<=21){let op=b0;p++;if(b0===12){op=1200+c[p];p++;}out.push({op,raw:c.subarray(st,p),vals});vals=[];st=p;continue;}
      if(b0===28){vals.push((u16(p+1)<<16)>>16);p+=3;}
      else if(b0===29){vals.push((c[p+1]<<24)|(c[p+2]<<16)|(c[p+3]<<8)|c[p+4]);p+=5;}
      else if(b0===30){p++;while(p<e){const x=c[p++];if((x&15)===15||(x>>4)===15) break;}vals.push(NaN);}
      else if(b0>=32&&b0<=246){vals.push(b0-139);p++;}
      else if(b0>=247&&b0<=250){vals.push((b0-247)*256+c[p+1]+108);p+=2;}
      else if(b0>=251&&b0<=254){vals.push(-(b0-251)*256-c[p+1]-108);p+=2;}
      else p++;
    }
    return out;
  };
  const writeIdx=items=>{
    if(!items.length) return new Uint8Array([0,0]);
    const tot=items.reduce((a,x)=>a+x.length,0)+1,os=tot<256?1:tot<65536?2:tot<16777216?3:4,out=new Uint8Array(3+(items.length+1)*os+tot-1);
    out[0]=items.length>>8;out[1]=items.length&255;out[2]=os;
    let o=1,p=3;
    const put=v=>{for(let i=os-1;i>=0;i--) out[p++]=(v>>>(8*i))&255;};
    put(o);for(const x of items){o+=x.length;put(o);}
    for(const x of items){out.set(x,p);p+=x.length;}
    return out;
  };
  const cat=(...A)=>{const n=A.reduce((a,x)=>a+x.length,0),out=new Uint8Array(n);let p=0;for(const x of A){out.set(x,p);p+=x.length;}return out;};
  return {u16,idx,dict,writeIdx,cat};
}
/* A CFF keyed by glyph names rewritten as CID-keyed, each glyph's CID its glyph id (Adobe-Identity-0): the PDF spec has
   viewers use a name-keyed font's glyph ids as CIDs, but pdfium (Chrome's viewer) looks CIDs up through the charset, so
   only a CID-keyed font draws the same everywhere. The Top DICT gets ROS, CIDCount, FDArray and FDSelect, its Private
   DICT moves into the one Font DICT (with its Subrs after it), and the charset becomes the identity; CharStrings and
   global subroutines are copied as they are. A CID-keyed font comes back unchanged; null when it can't be read. */
function cffToCID(c){
  const {u16,idx,dict,writeIdx,cat}=cffKit(c);
  try{
    const hs=c[2],nameI=idx(hs),topI=idx(nameI.end),strI=idx(topI.end),gsI=idx(strI.end);
    if(topI.n!==1) return null;
    const T=dict(topI.off[0],topI.off[1]),get=op=>T.find(x=>x.op===op);
    if(get(1230)) return c;
    const cs=get(17),pv=get(18);
    if(!cs||!pv||pv.vals.length<2) return null;
    const csI=idx(cs.vals[0]),n=csI.n,pOff=pv.vals[1],P=dict(pOff,pOff+pv.vals[0]),sub=P.find(x=>x.op===19),subI=sub?idx(pOff+sub.vals[0]):null;
    const enc=s=>Uint8Array.from(s,ch=>ch.charCodeAt(0)),strs=[...strI.items,enc('Adobe'),enc('Identity')],sA=391+strs.length-2,sI=sA+1;
    const i5=v=>[29,(v>>>24)&255,(v>>>16)&255,(v>>>8)&255,v&255];
    const keep=T.filter(x=>![15,16,17,18,1230,1234,1236,1237].includes(x.op)).flatMap(x=>[...x.raw]);
    const top=f=>writeIdx([Uint8Array.from([...i5(sA),...i5(sI),...i5(0),12,30,...keep,...i5(n),12,34,...i5(f.charset),15,...i5(f.cs),17,...i5(f.fda),12,36,...i5(f.fds),12,37])]);
    const priv=Uint8Array.from([...P.filter(x=>x.op!==19).flatMap(x=>[...x.raw]),...(subI?[...i5(0),19]:[])]),pLen=priv.length;
    if(subI) priv.set(i5(pLen),pLen-6);/* Subrs right after the Private DICT */
    const fda=po=>writeIdx([Uint8Array.from([...i5(pLen),...i5(po),18])]);
    const charset=Uint8Array.from(n>1?[2,0,1,((n-2)>>8)&255,(n-2)&255]:[0]),fds=Uint8Array.from([3,0,1,0,0,0,(n>>8)&255,n&255]);
    const head=c.subarray(0,hs),names=c.subarray(nameI.o,nameI.end),strB=writeIdx(strs),gs=c.subarray(gsI.o,gsI.end),chars=c.subarray(csI.o,csI.end),subs=subI?c.subarray(subI.o,subI.end):new Uint8Array(0);
    const f={charset:0,fds:0,cs:0,fda:0};
    let at=head.length+names.length+top(f).length+strB.length+gs.length;
    f.charset=at;at+=charset.length;f.fds=at;at+=fds.length;f.cs=at;at+=chars.length;f.fda=at;at+=fda(0).length;
    return cat(head,names,top(f),strB,gs,charset,fds,chars,fda(at),priv,subs);
  }catch(e){return null;}
}
/* A CID-keyed CFF whose charset isn't the identity (a glyph's CID differs from its glyph id: a subset of a big font)
   rewritten with the identity charset, so a saved file's codes can be glyph ids and every viewer, pdfium included,
   finds the same glyphs whatever it does with the charset. FDSelect (indexed by glyph id), CharStrings, the subroutines
   and the Font DICTs' other entries (FontMatrix among them) are copied; the file is laid out anew (Top DICT, strings,
   global subroutines, charset, FDSelect, CharStrings, FDArray, then each Private DICT with its subroutines) with every
   offset rewritten; the ROS becomes Adobe-Identity-0 and CIDCount the glyph count, as the CIDs are glyph ids now. An identity charset comes back unchanged; null when the font can't be read. */
function cffIdentity(c){
  const {u16,idx,dict,writeIdx,cat}=cffKit(c);
  try{
    const hs=c[2],nameI=idx(hs),topI=idx(nameI.end),strI=idx(topI.end),gsI=idx(strI.end);
    if(topI.n!==1) return null;
    const T=dict(topI.off[0],topI.off[1]),get=op=>T.find(x=>x.op===op);
    if(!get(1230)) return null;
    const cs=get(17),fda=get(1236),fds=get(1237),chs=get(15);
    if(!cs||!fda||!fds||!chs||chs.vals[0]<=2) return null;
    const csI=idx(cs.vals[0]),n=csI.n,fa=idx(fda.vals[0]),fo=fds.vals[0];
    const ident=cffCids(c);
    if(!ident||ident.every((v,g)=>v===g)) return c;
    let fdsB;
    if(c[fo]===0) fdsB=c.subarray(fo,fo+1+n);
    else if(c[fo]===3) fdsB=c.subarray(fo,fo+5+3*u16(fo+1));
    else return null;
    const i5=v=>[29,(v>>>24)&255,(v>>>16)&255,(v>>>8)&255,v&255];
    const charset=Uint8Array.from(n>1?[2,0,1,((n-2)>>8)&255,(n-2)&255]:[0]);
    /* the CIDs are glyph ids now, so the ROS says Adobe-Identity-0 (as cffToCID writes it) and CIDCount is the glyph count */
    const enc=s=>Uint8Array.from(s,ch=>ch.charCodeAt(0)),strs=[...strI.items,enc('Adobe'),enc('Identity')],sA=391+strI.n,sI=sA+1;
    const top=f=>writeIdx([Uint8Array.from(T.flatMap(x=>x.op===1230?[...i5(sA),...i5(sI),...i5(0),12,30]:x.op===1234?[...i5(n),12,34]:x.op===15?[...i5(f.charset),15]:x.op===17?[...i5(f.cs),17]:x.op===1236?[...i5(f.fda),12,36]:x.op===1237?[...i5(f.fds),12,37]:[...x.raw]))]);
    /* each Font DICT's Private DICT, with the subroutines it points to, as one block */
    const blocks=[],fds0=[];
    for(let i=0;i<fa.n;i++){
      const D=dict(fa.off[i],fa.off[i+1]),pv=D.find(x=>x.op===18);
      if(!pv||pv.vals.length<2) return null;
      const size=pv.vals[0],po=pv.vals[1],P=dict(po,po+size),sub=P.find(x=>x.op===19);
      let end=po+size;
      if(sub){if(sub.vals[0]<0) return null;end=Math.max(end,idx(po+sub.vals[0]).end);}
      blocks.push(c.subarray(po,end));fds0.push({D,size});
    }
    const fdaB=offs=>writeIdx(fds0.map((f,i)=>Uint8Array.from([...f.D.filter(x=>x.op!==18).flatMap(x=>[...x.raw]),...i5(f.size),...i5(offs[i]),18])));
    const head=c.subarray(0,hs),names=c.subarray(nameI.o,nameI.end),strB=writeIdx(strs),gs=c.subarray(gsI.o,gsI.end),chars=c.subarray(csI.o,csI.end);
    const f={charset:0,fds:0,cs:0,fda:0};
    let at=head.length+names.length+top(f).length+strB.length+gs.length;
    f.charset=at;at+=charset.length;f.fds=at;at+=fdsB.length;f.cs=at;at+=chars.length;f.fda=at;at+=fdaB(blocks.map(()=>0)).length;
    const offs=blocks.map(b=>{const o=at;at+=b.length;return o;});
    return cat(head,names,top(f),strB,gs,charset,fdsB,chars,fdaB(offs),...blocks);
  }catch(e){return null;}
}
/* What a font answers to: its family's key (it groups the styles), other names it goes by, and its PostScript name's key */
function fontKeys(I){
  const key=sfKey(I.family),keys=[...new Set([key,sfKey(I.typo),sfKey(String(I.ps||'').replace(/-.*$/,''))].filter(Boolean))];
  return {key,keys,psk:sfKey(I.ps)};
}
/* The font a PDF base font name means, among fonts [{key, keys, psk}]: its PostScript name exactly, else its family,
   a font's own family before its other names; returns the family key, or null */
function pdfMatch(bn,fonts){
  const b=String(bn||'').replace(/^[A-Z]{6}\+/,''),ps=sfKey(b.replace(/,/g,'-')),k=pdfFam(b).key;
  return (fonts.find(f=>f.psk&&f.psk===ps)||fonts.find(f=>f.key===k)||fonts.find(f=>(f.keys||[]).includes(k)))?.key||null;
}
/* A PDF base font name's family key and style: ABCDEF+Calibri,Bold, Consolas-BoldItalic, TimesNewRomanPS-BoldMT */
function pdfFam(bn){
  let s=String(bn||'').replace(/^[A-Z]{6}\+/,'');
  const m=s.match(/^(.*?)[,-]([A-Za-z]+)$/),st=m&&/bold|italic|oblique|black|heavy|semibold|demi/i.test(m[2])?m[2]:'';
  if(st) s=m[1];
  return {key:sfKey(s),bold:/bold|black|heavy|semibold|demi/i.test(st),italic:/italic|oblique/i.test(st)};
}
/* ===== end of font files ===== */

const pickMany=accept=>new Promise(res=>{
  const i=h('input',{type:'file',accept,multiple:true});i.style.display='none';document.body.append(i);
  const end=f=>{res(f);i.remove();};
  i.addEventListener('change',()=>end([...i.files]));i.addEventListener('cancel',()=>end([]));
  i.click();
});
const UserFonts={
  list:[],/* {id, key, family, st, ps, name (the file's), size, bytes} */
  db:null,
  open(){
    if(this.db) return Promise.resolve(this.db);
    return new Promise((res,rej)=>{
      const r=indexedDB.open('folio-fonts',1);
      r.onupgradeneeded=()=>r.result.createObjectStore('fonts',{keyPath:'id'});
      r.onsuccess=()=>{const d=this.db=r.result;d.onversionchange=()=>{d.close();this.db=null;};res(d);};r.onerror=()=>rej(r.error);
    });
  },
  async tx(mode,fn){
    try{const db=await this.open();return await new Promise((res,rej)=>{const t=db.transaction('fonts',mode),s=t.objectStore('fonts'),r=fn(s);t.oncomplete=()=>res(r?.result);t.onerror=()=>rej(t.error);t.onabort=()=>rej(t.error||new Error('aborted'));});}
    catch(e){console.warn('Folio: fonts',e);return null;}
  },
  async load(){
    const all=await this.tx('readonly',s=>s.getAll());
    if(!all?.length) return;
    /* keys as this version makes them; a record that can't be read is skipped, not allowed to stop the others (audit C2-6) */
    this.list=all.map(x=>{try{const bytes=new Uint8Array(x.bytes),I=sfInfo(bytes);return {...x,...fontKeys(I),family:I.family||x.family,outline:x.outline||(I.glyf?'glyf':'cff'),bytes};}catch(e){console.warn('Folio: a stored font is unreadable',x?.name,e);return null;}}).filter(Boolean);
    if(!this.list.length) return;
    this.changed();
  },
  put(x){const b=x.bytes;return this.tx('readwrite',s=>s.put({...x,bytes:b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength)}));},
  del(id){return this.tx('readwrite',s=>s.delete(id));},
  keyFor(bn){const k=pdfMatch(bn,this.list);return k?'u:'+k:null;},
  /* the file for a style: that style, else the nearest one there is */
  bytes(k,st){
    const F=this.list.filter(x=>'u:'+x.key===k);
    return F.find(x=>x.st===st)||F.find(x=>x.st===(st.includes('b')?'b':'r'))||F.find(x=>x.st===(st.includes('i')?'i':'r'))||F.find(x=>x.st==='r')||F[0]||null;
  },
  /* the twins' tables follow the list, and what's shown is laid out again */
  changed(){
    for(const k of Object.keys(TWINS)) if(TWINS[k].user) delete TWINS[k];
    for(const x of this.list) TWINS['u:'+x.key]={name:x.family,like:/$^/,css:`"Folio U ${x.family}"`,face:`Folio U ${x.family}`,user:true};
    for(const k of [...Twin.faces.keys()]) if(k.startsWith('u:')) Twin.faces.delete(k);
    for(const I of PdfFonts.cache.values()) I.tw=twinFor(I.bn);
    PdfFonts.faces?.clear();
    Measure.reset();
    for(const v of Viewer.views.values()) try{syncObjs(v);}catch(e){console.warn('Folio: could not repaint after the font list changed',e);}
  },
  async add(files,opt){
    let n=0;
    const bad=[],big=[],kept=[],added=[];/* kept: the files that couldn't be kept in this browser */
    for(const f of files){
      try{
        const all=sfFonts(new Uint8Array(await f.arrayBuffer())),pick=all.length>1?await this.pickFrom(f.name,all):all.map((_,i)=>i);
        for(const b of pick.map(i=>all[i])){
          const I=sfInfo(b),nm=I.family||f.name;
          if(I.cff2&&!I.glyf){bad.push(`${nm} is a variable PostScript font (CFF2), which Folio can’t use yet`);continue;}
          if(!I.glyf&&!I.cff){bad.push(`${nm} has no outlines Folio can use`);continue;}
          if(!I.embed||I.bitmap){bad.push(`${nm}’s licence doesn’t allow embedding`);continue;}
          const K=fontKeys(I),key=K.key;
          if(!key) continue;
          let bytes=sfTrim(b);
          if(!I.glyf){const T=sfTables(bytes),cc=T['CFF ']&&cffToCID(T['CFF ']);if(cc&&cc!==T['CFF ']){T['CFF ']=cc;bytes=sfBuild(T,0x4F54544F);}}/* name-keyed CFF: CID-keyed, so every viewer draws it the same */
          const old=this.list.find(x=>x.key===key&&x.st===I.st),x={id:old?.id||uid('f'),...K,family:I.family,st:I.st,ps:I.ps,name:f.name,size:bytes.length,outline:I.glyf?'glyf':'cff',bytes};
          if(bytes.length>4e6) big.push(`${I.family} ${({r:'Regular',b:'Bold',i:'Italic',bi:'Bold italic'})[I.st]} (${fmtBytes(bytes.length)})`);
          this.list=[...this.list.filter(y=>y!==old),x];
          if(await this.put(x)===null) kept.push(f.name);
          added.push(x);n++;
        }
      }catch(e){bad.push(`${f.name} isn’t a font Folio can read`);}
    }
    if(n) this.changed();
    if(opt?.quiet) return {added,bad,kept:!kept.length};/* the caller says what happened (the font dialog's installed rows) */
    toast([n?`${plural(n,'font')} added.`:'',...bad.map(t=>t+'.'),kept.length?`Couldn’t keep ${[...new Set(kept)].join(', ')} in this browser: ${kept.length>1?'they work':'it works'} only until you reload.`:'',big.length?`Large: ${big.join(', ')}. Saved PDFs that use ${big.length>1?'them':'it'} include all of ${big.length>1?'them':'it'}.`:''].filter(Boolean).join(' ')||'No fonts added.',bad.length||kept.length?{kind:'err'}:undefined);
    return {added,bad,kept:!kept.length};
  },
  /* a collection's fonts to add (they can be many, and big: CJK collections share one large outline table) */
  async pickFrom(name,fonts){
    const I=fonts.map(b=>sfInfo(b)),boxes=I.map(()=>h('input',{type:'checkbox',checked:true}));
    const rows=I.map((x,i)=>h('label','uf-pick',boxes[i],h('span','uf-n',h('b',null,x.family||`Font ${i+1}`),h('small',null,[x.sub||({r:'Regular',b:'Bold',i:'Italic',bi:'Bold italic'})[x.st],fmtBytes(fonts[i].length),x.glyf?'':'PostScript outlines'].filter(Boolean).join(' · ')))));
    const v=await Dialog.open({title:`Fonts in ${name}`,body:h('div','uf-dlg uf-pickl',h('p','uf-lede','This file holds several fonts. Add the ones you want.'),...rows),actions:[{label:'Cancel',value:null},{label:'Add',kind:'primary',value:'on'}]});
    return v==='on'?boxes.map((b,i)=>b.checked?i:-1).filter(i=>i>=0):[];
  },
  async dialog(){
    const list=h('div','uf-list');
    const draw=()=>{
      list.textContent='';
      const fams=new Map();
      for(const x of this.list){if(!fams.has(x.key)) fams.set(x.key,[]);fams.get(x.key).push(x);}
      if(!fams.size) list.append(h('p','uf-empty','No fonts added yet.'));
      let i=-1;
      for(const [k,F] of fams){
        const at=++i;
        F.sort((a,b)=>['r','b','i','bi'].indexOf(a.st)-['r','b','i','bi'].indexOf(b.st));
        const styles=F.map(x=>({r:'Regular',b:'Bold',i:'Italic',bi:'Bold italic'})[x.st]).join(', '),size=F.reduce((a,x)=>a+(x.size||x.bytes.length),0);
        list.append(h('div','uf-row',h('div','uf-n',h('b',{style:{fontFamily:`"Folio U ${F[0].family}", var(--font)`}},F[0].family),h('small',null,`${styles} · ${fmtBytes(size)}`)),
          h('button',{type:'button',class:'btn sm','aria-label':'Remove '+F[0].family,onclick:async()=>{for(const x of F) await this.del(x.id);this.list=this.list.filter(x=>x.key!==k);this.changed();draw();const bs=[...list.querySelectorAll('.uf-row button')];(bs[Math.min(at,bs.length-1)]||add).focus();}},'Remove')));
      }
    };
    draw();this._redraw=draw;
    const add=h('button',{type:'button',class:'btn primary-t',onclick:async()=>{const fs=await pickMany('.ttf,.ttc,.otf,.otc');if(fs.length){await this.add(fs);draw();}}},'Add fonts…');
    const body=h('div','uf-dlg',
      h('p','uf-lede','Fonts you add stay in this browser. When you edit PDF text in one of their families, Folio uses them for the characters the PDF’s own copy of the font lacks, on screen and in saved files.'),
      list,h('div','uf-acts',add),
      h('p','uf-note','On Windows, your fonts are in C:\\Windows\\Fonts. Saved PDFs include the fonts their edits use, so share them only where those fonts’ licences allow it.'));
    await Dialog.open({title:'Fonts',body,actions:[{label:'Done',kind:'primary',value:null}]});
  }
};
Actions.add({id:'fonts',label:'Fonts',icon:'fonts',compact:true,run:()=>UserFonts.dialog()});
group('edit').items.push('fonts');
Boot.push(()=>{UserFonts.load();});

/* Right-clicking one of the file's own comments offers what its hover card does, rather than the page's menu (or the
   browser's, over text); Folio's own objects there come first */
Boot.push(()=>{
  $('#desk').addEventListener('contextmenu',e=>{
    if(!App.pages.length||App.tool!=='select'||e.target.closest('input,textarea,select,#selo .so-box,.ly-objs .ob')) return;
    const c=FcTip.at(e);
    if(!c) return;
    e.preventDefault();e.stopPropagation();
    FcTip.hide?.();
    Menu.open({x:e.clientX,y:e.clientY},[{label:'Show in comments',run:()=>FileCm.reveal(c.id)},{label:'Delete comment',icon:'trash',run:()=>FileCm.del(c.id)}]);
  },true);
});

/* ===== Stage 5 part 4 follow-ups: More fonts… (the font chooser) =====
   Every font a text object can use, one row per family with its styles: the font detected in the PDF (kept when another
   is chosen, so it can come back), the user's fonts, the bundled twins and the standard families. Favourites come first,
   then recently used ones (or A to Z), and a search box filters them. A user font or twin is applied as the object's
   tw (shown, measured and saved in it); a standard family as its font. Fonts can be added, or dropped, here too. */
Object.assign(ICONS,{star:'<path d="M12 4.2l2.4 4.9 5.4.8-3.9 3.8.9 5.4L12 16.6l-4.8 2.5.9-5.4-3.9-3.8 5.4-.8z"/>'});

/* ===== Font chooser order (pure, unit-tested) ===== */
/* Families [{id, name, group?}] in the chooser's order: favourites first; then, by recent use, the recently used
   (newest first) and the rest by group and A to Z; or else everything A to Z */
const FONT_GROUPS=['This PDF','Your fonts','Built in'];
function fontOrder(F,mru,fav,mode){
  const fv=new Set(fav),ri=id=>{const i=mru.indexOf(id);return i<0?1e9:i;},az=(a,b)=>a.name.localeCompare(b.name),gi=f=>{const i=FONT_GROUPS.indexOf(f.group);return i<0?9:i;};
  const by=mode==='recent'?(a,b)=>ri(a.id)-ri(b.id)||gi(a)-gi(b)||az(a,b):az;
  return [...F.filter(f=>fv.has(f.id)).sort(by),...F.filter(f=>!fv.has(f.id)).sort(by)];
}
const mruPush=(L,id,n=12)=>[id,...(L||[]).filter(x=>x!==id)].slice(0,n);
/* ===== end of font chooser order ===== */

const FONT_STY={r:'Regular',b:'Bold',i:'Italic',bi:'Bold italic'};
const isFontFile=f=>/\.(ttf|ttc|otf|otc)$/i.test(f?.name||'');
/* Font files dropped on el (a dialog) are added; the page behind doesn't take them */
function fontDrop(el,after){
  if(!el||el._fdrop) return;
  el._fdrop=true;
  const files=e=>[...(e.dataTransfer?.types||[])].includes('Files');
  el.addEventListener('dragover',e=>{if(!files(e)) return;e.preventDefault();e.stopPropagation();e.dataTransfer.dropEffect='copy';el.classList.add('fdrop');});
  el.addEventListener('dragleave',e=>{if(!el.contains(e.relatedTarget)) el.classList.remove('fdrop');});
  el.addEventListener('drop',async e=>{
    if(!files(e)) return;
    e.preventDefault();e.stopPropagation();el.classList.remove('fdrop');
    const F=[...e.dataTransfer.files].filter(isFontFile);
    if(!F.length){toast('Drop font files here: .ttf, .otf, .ttc or .otc.');return;}
    await UserFonts.add(F);after?.();
  });
}
/* Font files dropped on the page are added as fonts too */
Drops.push(files=>{const F=files.filter(isFontFile);if(!F.length||F.length!==files.length) return false;UserFonts.add(F);return true;});
{
  const d0=UserFonts.dialog;
  UserFonts.dialog=function(){
    const r=d0.call(this);
    requestAnimationFrame(()=>{const b=$('.dlg .uf-dlg');if(b) fontDrop(b.closest('.dlg')||b,()=>this._redraw?.());});
    return r;
  };
}
const FontPick={
  cur(o){return o.pf?'pdf':o.tw&&TWINS[o.tw]?o.tw:'std:'+(o.font||'sans');},
  families(o){
    const F=[],pf=o.pf||o.pf0;
    if(pf){const I=PdfFonts.cache.get(pf.src+'|'+pf.ln);F.push({id:'pdf',name:I?.label||String(pf.bn||'PDF font').replace(/^[A-Z]{6}\+/,''),group:'This PDF',st:[],css:I?`"${I.ln}"`:null,note:'Detected in the PDF'});}
    const by=new Map();
    for(const x of UserFonts.list){if(!by.has(x.key)) by.set(x.key,{id:'u:'+x.key,name:x.family,group:'Your fonts',st:[],css:`"Folio U ${x.family}"`});by.get(x.key).st.push(x.st);}
    for(const f of by.values()){f.st.sort((a,b)=>['r','b','i','bi'].indexOf(a)-['r','b','i','bi'].indexOf(b));F.push(f);}
    for(const [k,t] of Object.entries(TWINS)) if(!t.user) F.push({id:k,name:t.name,group:'Built in',st:['r','b','i','bi'],css:t.css,note:k==='carlito'?'Spaced like Calibri':k==='caladea'?'Spaced like Cambria':''});
    const std={sans:'Helvetica in saved files',serif:'Times in saved files',mono:'Courier in saved files'};
    for(const [k,f] of Object.entries(FONTS)) F.push({id:'std:'+k,name:f.label,group:'Built in',st:['r','b','i','bi'],css:f.css,note:std[k]||''});
    return F;
  },
  apply(list,p,id,st,from){
    const S=TextEdit.on;
    if(!S) History.push('Change font');
    const fk=fontKey,k0=S&&fk(S.o);
    for(const o of list){
      if(o.locked||o.type!=='text') continue;
      const fm=o.fm||!!o.pf;/* a match's fill-in twin stays when the PDF's font comes back */
      if(o.pf) o.pf0=o.pf;
      if(o.pfk){o.fk=1;delete o.fm;}/* a hand choice: a closest match never overrides it (fontmatch.js) */
      if(id==='pdf'){if(o.pf0){const keepTw=fm&&o.tw&&!PdfFonts.cache.get(o.pf0.src+'|'+o.pf0.ln)?.tw;o.pf=o.pf0;if(!keepTw) delete o.tw;}}
      else if(id.startsWith('std:')){delete o.pf;delete o.tw;o.font=id.slice(4);}
      else{delete o.pf;o.tw=id;}
      if(st){if(st.includes('b')) o.bold=true;else delete o.bold;if(st.includes('i')) o.italic=true;else delete o.italic;}
      fitText(o);
    }
    Prefs.set('fontMRU',mruPush(Prefs.get('fontMRU',[]),id));
    objsChanged(p);
    if(S){S.fk0??=k0;S.fontSet=fk(S.o)!==S.fk0;/* the font differs from the session's starting one: counts as a style change (streams.js, text.js) */TextEdit.style();S.ta?.focus({preventScroll:true});}
  },
  open(list,p,from){
    list=(list||[]).filter(o=>o?.type==='text');
    if(!list.length||!p) return;
    const o=list[0],cur=this.cur(o);
    for(const s of $$('select[aria-label="Font"]')) s.value=PdfFonts.face(o)?'pdf':o.font||'sans';/* the bar's menu shows the font again, not "More fonts…" */
    for(const x of UserFonts.list) Twin.get('u:'+x.key,x.st.includes('b'),x.st.includes('i'));/* their faces, for the previews */
    for(const k of Object.keys(TWINS)) if(!TWINS[k].user) Twin.get(k,false,false);
    let mode=Prefs.get('fontSort','recent');
    const q=h('input',{class:'field fp-q',type:'search',placeholder:'Search fonts','aria-label':'Search fonts',autocomplete:'off',spellcheck:'false'}),box=h('div','fp-list');
    let done=null;
    const pick=(id,st)=>{if(typeof from==='function') from(id,st);else this.apply(list,p,id,st,from);done?.();};/* from: a callback for choices that aren't text objects' (the watermark) */
    const draw=()=>{
      const fav=Prefs.get('fontFav',[]),mru=Prefs.get('fontMRU',[]),t=q.value.trim().toLowerCase();
      const F=fontOrder(this.families(o).filter(f=>!t||f.name.toLowerCase().includes(t)),mru,fav,mode);
      box.textContent='';
      let last='';
      for(const f of F){
        const fv=fav.includes(f.id),sec=fv?'Favorites':mode!=='recent'?'All fonts':mru.includes(f.id)?'Recent':f.group;
        if(sec!==last){box.append(h('div','fp-h',sec));last=sec;}
        const ff=f.css?f.css+', var(--font)':'';
        box.append(h('div','fp-row'+(f.id===cur?' cur':''),
          h('button',{type:'button',class:'fp-star'+(fv?' on':''),'aria-pressed':String(fv),'aria-label':(fv?'Remove from favorites: ':'Add to favorites: ')+f.name,title:fv?'Remove from favorites':'Add to favorites',html:icon('star','i s'),
            onclick:()=>{const L=Prefs.get('fontFav',[]);Prefs.set('fontFav',L.includes(f.id)?L.filter(x=>x!==f.id):[...L,f.id]);draw();}}),
          h('div','fp-main',h('button',{type:'button',class:'fp-name',style:ff?{fontFamily:ff}:null,title:'Use '+f.name,onclick:()=>pick(f.id,null)},f.name),f.note?h('small',null,f.note):null),
          h('div','fp-st',...f.st.map(st=>h('button',{type:'button',class:'fp-chip',title:`${f.name} ${FONT_STY[st]}`,style:{fontFamily:ff,fontWeight:st.includes('b')?'700':'400',fontStyle:st.includes('i')?'italic':'normal'},onclick:()=>pick(f.id,st)},FONT_STY[st])))));
      }
      if(!F.length) box.append(h('p','fp-empty','No fonts match.'));
    };
    q.addEventListener('input',draw);
    /* The Closest match group (fontmatch.js): the five fonts that look most like the PDF's own, for one edit */
    const fmBox=h('div','fp-fm');
    let fmAll=false,fmSt=null,closed=false,picking=false,stopped=false;
    /* the group's search of installed fonts: {phase:'idle'|'asking'|'searching'|'done', n, of, line, rows (installed rows), left, looked}. fmDraw draws all of it; progress only rewrites progEl's text. */
    const ins={phase:'idle',n:0,of:0,line:'',rows:null,left:0,looked:false};
    const progEl=h('span','fp-fmp'),fmCk=()=>App.docId+'|'+o.pfk;
    const progText=()=>{progEl.textContent=ins.phase==='asking'?'Waiting for the browser…':`Comparing installed fonts… ${ins.n} of ${ins.of}`;};
    const fmShow=rows=>{for(const r of rows) FontMatch.instShown.add(r.inst.ff);};
    /* the faces of rows the group no longer shows (a newer search, or none) are let go; those of `keep` stay */
    const fmRelease=(old,keep)=>{const gone=(old||[]).map(r=>r.inst.ff).filter(f=>!(keep||[]).some(r=>r.inst.ff===f));for(const f of gone) FontMatch.instShown.delete(f);FontMatch.instDrop(gone);};
    const fmLine=e=>{
      const t=e.n<e.of?`Compared ${e.n} of ${e.of} installed fonts.`:`Compared ${e.of} installed fonts.`;
      return t+(e.left?` ${e.left} that can’t be embedded ${e.left>1?'were':'was'} left out.`:'');
    };
    const fmHad=()=>fmBox.contains(document.activeElement);
    const fmSearch=async()=>{
      const res=fmSt?.res;
      if(picking||closed||!res?.P?.length||(ins.phase!=='idle'&&ins.phase!=='done')) return;
      const had=fmHad(),back=ins.rows?'done':'idle',prev=ins.line;
      ins.phase='asking';ins.line='';stopped=false;fmDraw();progText();
      if(had) fmBox.querySelector('.fp-stop')?.focus();
      const fail=t=>{const was=fmHad();ins.phase=back;ins.line=t;fmDraw();if(was) fmBox.querySelector('.fp-again,.fp-find')?.focus();};/* the redraw drops the focused Stop button */
      /* Stop while the browser is still answering is a cancel: what was shown stays, whatever the answer */
      const cancel=()=>{ins.phase=back;ins.line=prev;fmDraw();if(had||fmHad()) fmBox.querySelector('.fp-again,.fp-find')?.focus();};
      const g0=FontMatch.gen;
      let list=null,bad=false;
      try{list=await window.queryLocalFonts();}catch(e){bad=true;}
      if(closed||!fmBox.isConnected){ins.phase=back;ins.line=prev;return;}
      if(stopped) return cancel();
      if(bad) return fail('Folio wasn’t allowed to see the fonts on this computer.');
      if(!list||!list.length){
        let st='granted';
        try{st=(await navigator.permissions.query({name:'local-fonts'})).state;}catch(e){st='error';}
        if(closed||!fmBox.isConnected){ins.phase=back;ins.line=prev;return;}
        if(stopped) return cancel();
        return fail(st==='granted'||st==='error'?'No installed fonts were listed.':'Folio wasn’t allowed to see the fonts on this computer.');
      }
      const L=fmInstList(list,UserFonts.list.map(x=>x.ps));
      ins.phase='searching';ins.n=0;ins.of=L.length;fmDraw();progText();
      if(had) fmBox.querySelector('.fp-stop')?.focus();
      const out=await FontMatch.searchInstalled(res,L,{step:({n,of})=>{ins.n=n;ins.of=of;progText();},stop:()=>stopped,live:()=>!closed&&fmBox.isConnected});
      if(closed) return;
      const wasIn=fmHad()||had;
      if(!out&&FontMatch.gen===g0&&fmBox.isConnected) return fail('The search couldn’t finish.');/* a probe face or the search itself failed: what was shown stays */
      if(!out||!FontMatch.instKeep(fmCk(),out)){fmRelease(ins.rows);ins.phase='idle';ins.rows=null;ins.line='';fmDraw();if(wasIn) fmBox.querySelector('.fp-find')?.focus();return;}
      const old=ins.rows;
      ins.rows=out.rows;ins.left=out.left;ins.phase='done';ins.line=fmLine(out);
      fmShow(out.rows);fmRelease(old,out.rows);fmDraw();
      if(wasIn) fmBox.querySelector('.fp-again')?.focus();
    };
    const fmPickInst=async(m)=>{
      if(picking) return;
      picking=true;fmDraw();
      let ok=false;
      try{ok=await FontMatch.pickInstalled(p,o,m,fmAll,()=>!closed);}
      finally{picking=false;if(!closed&&!ok) fmDraw();}/* a throw is a bug and still reaches Feedback.caught; only the flag is let go */
      if(ok&&!closed) done?.();
    };
    const fmDraw=()=>{
      fmBox.textContent='';
      if(!fmSt) return;
      const res=fmSt.res;
      fmBox.append(h('div','fp-h','Closest match'));
      if(!res){fmBox.append(h('p','fp-empty','Finding the closest fonts…'));return;}
      if(!ins.looked){/* a search made earlier in this session for this font */
        ins.looked=true;
        const e=FontMatch.inst.get(fmCk());
        if(e){ins.rows=e.rows;ins.left=e.left;ins.phase='done';ins.line=fmLine(e);fmShow(e.rows);}
      }
      const rows=ins.rows?.length?fmRank([...(res.rows||[]),...ins.rows],5).rows:(res.rows||[]);
      if(!rows.length) fmBox.append(h('p','fp-empty','No close match found'));
      const txt=FontMatch.previewText(o,p,res),dis=picking?{disabled:true}:{};
      for(const m of rows){
        const inst=m.inst,nm=inst?inst.full:FontMatch.name(m.c,m.b,m.i),word=fmWord(m.score),w=m.b?'700':'400',it=m.i?'italic':'normal';
        const prev=h('span','fp-pv',txt);
        let cur=false,ttl='Use '+nm,onclick;
        if(inst){
          FontMatch.instNames([m]);
          prev.style.fontFamily=`"${inst.face}", var(--font)`;/* loaded by the search at 400 normal */
          ttl=`Use ${nm} (adds it to Your fonts)`;
          onclick=()=>fmPickInst(m);
        }else{
          const css=FontMatch.css(m.c);
          prev.style.fontStyle=it;prev.style.fontWeight=w;
          /* the face loads before the preview uses it, so bold and italic are the font's own, not synthesized */
          Promise.resolve(document.fonts.load(`${it} ${w} 16px ${css}`,txt)).catch(()=>{}).then(()=>{prev.style.fontFamily=css+', var(--font)';});
          cur=FontMatch.isCur(o,m);
          onclick=()=>{if(picking) return;FontMatch.pick(p,o,m,fmAll);done?.();};
        }
        fmBox.append(h('div','fp-row fp-fmr'+(cur?' cur':''),
          h('div','fp-main',h('button',{type:'button',class:'fp-name',title:ttl,onclick,...dis},nm,inst?h('small','fp-tag','installed'):null),prev),
          h('div','fp-pc',h('b',null,fmPct(m.score)+'%'),word?' '+word:'')));
      }
      if(rows.length) fmBox.append(h('label','chk fp-all',h('input',{type:'checkbox',checked:fmAll,onchange:e=>{fmAll=e.target.checked;}}),'Use for all text in this font'));
      /* the search of the computer's own fonts: Chromium only, on a secure page, and only with samples to compare */
      if(typeof window.queryLocalFonts==='function'&&window.isSecureContext&&res.P?.length>0){
        const ph=ins.phase;
        if(ph==='asking'||ph==='searching'){
          fmBox.append(h('div','fp-fmi',progEl,h('button',{type:'button',class:'btn sm fp-stop',onclick:()=>{stopped=true;},...dis},'Stop')));
          progText();
        }else{
          fmBox.append(h('div','fp-fmi',h('button',{type:'button',class:'btn sm '+(ph==='done'?'fp-again':'fp-find'),onclick:fmSearch,...dis},ph==='done'?'Search again':'Search installed fonts…'),ins.line?h('span','fp-fml',ins.line):null));
        }
      }
    };
    if(typeof from!=='function'&&list.length===1&&typeof FontMatch!=='undefined'){
      Promise.resolve(FontMatch.state(o,p)).then(st=>{
        if(!st||!fmBox.isConnected) return;
        const show=(st,n)=>{
          fmSt=st;fmDraw();/* a run still going: the group says so, and fills in when it ends */
          if(!st.res) st.run.done.then(async r=>{
            if(!fmBox.isConnected) return;
            if(!r&&n<3){/* the run was dropped (the user's fonts changed): ask again, there is a fresh run or a result */
              const st2=await FontMatch.state(o,p);
              if(!fmBox.isConnected) return;
              if(st2){show(st2,n+1);return;}
            }
            fmSt={res:r||{rows:[]}};fmDraw();
          });
        };
        show(st,0);
      });
    }
    const add=h('button',{type:'button',class:'btn sm',onclick:async()=>{const fs=await pickMany('.ttf,.ttc,.otf,.otc');if(fs.length){await UserFonts.add(fs);draw();}}},'Add fonts…');
    const body=h('div','fp',h('div','fp-top',q,seg([['recent','Recent'],['az','A–Z']],mode,v=>{mode=v;Prefs.set('fontSort',v);draw();})),fmBox,box,
      h('div','fp-foot',add,h('small',null,'Or drop font files here.')));
    draw();
    const D=Dialog.open({title:'Fonts for this text',body,actions:[{label:'Done',kind:'primary',value:null}],init:()=>{q.focus();fontDrop(body.closest('.dlg')||body,draw);}});
    done=()=>body.closest('.dlg')?.querySelector('footer .btn.primary')?.click();
    Promise.resolve(D).then(()=>{closed=true;stopped=true;fmRelease(ins.rows);});/* the faces the rows showed are let go (the session's cache keeps its own) */
    return D;
  }
};
