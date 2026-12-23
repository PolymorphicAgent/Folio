
/* ===== Stage 7 part 6a: password protection (user request) =====
   Protect with a password (Export, and the lock by the document's name) sets how downloads are protected: a password to
   open them, and limits on printing, changes and copying under a permissions password. Download, Extract and Split then
   write AES-256 files (revision 6, ISO 32000-2), encrypted here with the browser's own crypto.subtle (pdfEncrypt: every
   string and stream, each object on its own, with the encryption dictionary and a new ID). The choices (App.protect) are
   part of the document, kept and undone like the watermark; the passwords (App.pw) live only in memory (with the undo and
   redo entries, never in a snapshot; a password-only change isn't an undo step), so a document reopened from the library, a
   copy or a backup asks for them again before a download. (The research: the libraries found were young,
   ESM-only or meant replacing pdf-lib, and couldn't be tested here; AES-256 needs only SHA-2 and AES, which every
   browser has.)
   Part 6b: protected PDFs are decrypted in Folio (pdfDecrypt: RC4 40 to 128 bits, AES-128, AES-256), in memory only, so
   pdf-lib can read them and their pages keep their text when saved; a document opened from one keeps its protection on
   downloads, and limits set by the file's author stay until its permissions password is typed.
   After 6b (user request): changing the protection changes Folio's own copy too (Protect.store: the stored file is
   encrypted anew, or decrypted when the protection goes), so a reopened document asks for exactly the password a download
   would, and the password typed to open it is used for downloads; a document that asks for a password shows no thumbnail. */
Object.assign(ICONS,{lock:'<rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8.5 10.5V7.5a3.5 3.5 0 0 1 7 0v3"/>'});

/* ===== PDF encryption (pure, unit-tested) ===== */
/* a password as revision 6 takes it: SASLprep (NFKC here), UTF-8, at most 127 bytes */
const pwBytes=s=>new TextEncoder().encode(String(s||'').normalize('NFKC')).slice(0,127);
/* the permission flags, /P (a signed 32-bit number), as Acrobat maps its choices: print 'high', 'low' or 'none'; changes
   'any' (all but taking pages out), 'comment' (comments, forms, signing), 'fill' (forms and signing), 'pages' (inserting,
   deleting, turning) or 'none'; copy; text for screen readers is always allowed */
function permP(o){
  let p=0xFFFFF0C0|(1<<9);
  if(o.print!=='none') p|=1<<2;
  if(o.print==='high') p|=1<<11;
  p|={any:(1<<3)|(1<<5)|(1<<8)|(1<<10),comment:(1<<5)|(1<<8),fill:1<<8,pages:1<<10,none:0}[o.edit]??0;
  if(o.copy) p|=1<<4;
  return p|0;
}
/* and back */
function permOf(P){
  const b=n=>!!(P&(1<<(n-1))),e=(b(4)?8:0)|(b(6)?32:0)|(b(9)?256:0)|(b(11)?1024:0);
  /* the changes choice whose bits are the largest subset of the file's: never one that allows more than the file does */
  let edit='none',best=-1;
  for(const [c,m] of [['any',1320],['comment',288],['fill',256],['pages',1024],['none',0]]){
    if(m&~e) continue;
    const n=[8,32,256,1024].filter(x=>m&x).length;
    if(n>best){best=n;edit=c;}
  }
  return {print:b(3)?(b(12)?'high':'low'):'none',edit,copy:b(5)};
}
/* the 16 bytes /Perms encrypts: P, then T (the metadata is encrypted too) and adb */
function permsBlock(P,r4){const b=new Uint8Array(16);for(let i=0;i<4;i++) b[i]=(P>>>(8*i))&255;b.fill(255,4,8);b.set([84,97,100,98],8);b.set(r4.slice(0,4),12);return b;}
const pdfHex=b=>Array.from(b,x=>x.toString(16).padStart(2,'0')).join('');
const catB=(...a)=>{const o=new Uint8Array(a.reduce((n,x)=>n+x.length,0));let p=0;for(const x of a){o.set(x,p);p+=x.length;}return o;};
/* AES and SHA-2 through crypto.subtle: CBC with PKCS #7 padding; CBC on whole blocks without it (WebCrypto's padding
   block dropped); one block in ECB (CBC from a zero IV) */
const aesKey=raw=>crypto.subtle.importKey('raw',raw,'AES-CBC',false,['encrypt']);
const aesCbc=async(k,iv,d)=>new Uint8Array(await crypto.subtle.encrypt({name:'AES-CBC',iv},k instanceof Uint8Array?await aesKey(k):k,d));
const aesRaw=async(k,iv,d)=>(await aesCbc(k,iv,d)).slice(0,d.length);
const aesEcb1=async(k,b)=>(await aesCbc(k,new Uint8Array(16),b)).slice(0,16);
const shaN=async(n,b)=>new Uint8Array(await crypto.subtle.digest('SHA-'+n,b));
/* Algorithm 2.B: a password's hash with a salt (and, for the owner, the U string) */
async function hash2B(pw,salt,u=new Uint8Array(0)){
  let K=await shaN(256,catB(pw,salt,u));
  for(let i=0;;i++){
    const one=catB(pw,K,u),K1=new Uint8Array(one.length*64);
    for(let j=0;j<64;j++) K1.set(one,j*one.length);
    const E=await aesRaw(K.slice(0,16),K.slice(16,32),K1);
    let m=0;for(let j=0;j<16;j++) m+=E[j];
    K=await shaN([256,384,512][m%3],E);
    if(i>=63&&E[E.length-1]<=i-31) break;
  }
  return K.slice(0,32);
}
/* the encryption dictionary's strings and the file key, for passwords as bytes and the flags P */
async function r6Keys(user,owner,P,rand=n=>crypto.getRandomValues(new Uint8Array(n))){
  const key=rand(32),uv=rand(8),uk=rand(8),ov=rand(8),ok=rand(8),z=new Uint8Array(16);
  const U=catB(await hash2B(user,uv),uv,uk),UE=await aesRaw(await hash2B(user,uk),z,key);
  const O=catB(await hash2B(owner,ov,U),ov,ok),OE=await aesRaw(await hash2B(owner,ok,U),z,key);
  return {key,U,UE,O,OE,Perms:await aesEcb1(key,permsBlock(P,rand(4)))};
}
/* a string or stream as AES-256 writes it: a random IV, then the data in CBC with padding */
async function aesStr(k,b,iv=crypto.getRandomValues(new Uint8Array(16))){return catB(iv,await aesCbc(k,iv,b));}
/* ===== end of PDF encryption ===== */

/* ===== PDF decryption (pure, unit-tested) ===== */
const MD5K=Array.from({length:64},(_,i)=>Math.floor(Math.abs(Math.sin(i+1))*4294967296)>>>0),MD5S=[7,12,17,22,5,9,14,20,4,11,16,23,6,10,15,21];
function md5(b){
  const n=b.length,len=(((n+8)>>6)+1)*64,m=new Uint8Array(len),M=new Uint32Array(16),hi=Math.floor(n/536870912);
  m.set(b);m[n]=0x80;
  for(let i=0;i<4;i++){m[len-8+i]=((n*8)>>>(8*i))&255;m[len-4+i]=(hi>>>(8*i))&255;}
  let a0=0x67452301,b0=0xefcdab89,c0=0x98badcfe,d0=0x10325476;
  for(let o=0;o<len;o+=64){
    for(let i=0;i<16;i++) M[i]=m[o+i*4]|m[o+i*4+1]<<8|m[o+i*4+2]<<16|m[o+i*4+3]<<24;
    let A=a0,B=b0,C=c0,D=d0;
    for(let i=0;i<64;i++){
      let F,g;
      if(i<16){F=(B&C)|(~B&D);g=i;}else if(i<32){F=(D&B)|(~D&C);g=(5*i+1)%16;}else if(i<48){F=B^C^D;g=(3*i+5)%16;}else{F=C^(B|~D);g=(7*i)%16;}
      F=(F+A+MD5K[i]+M[g])>>>0;A=D;D=C;C=B;
      const t=MD5S[(i>>4)*4+(i&3)];B=(B+((F<<t)|(F>>>(32-t))))>>>0;
    }
    a0=(a0+A)>>>0;b0=(b0+B)>>>0;c0=(c0+C)>>>0;d0=(d0+D)>>>0;
  }
  const out=new Uint8Array(16);
  [a0,b0,c0,d0].forEach((v,i)=>{for(let j=0;j<4;j++) out[i*4+j]=(v>>>(8*j))&255;});
  return out;
}
function rc4(key,data){
  const S=new Uint8Array(256),out=new Uint8Array(data.length);
  for(let i=0;i<256;i++) S[i]=i;
  for(let i=0,j=0;i<256;i++){j=(j+S[i]+key[i%key.length])&255;const t=S[i];S[i]=S[j];S[j]=t;}
  for(let k=0,i=0,j=0;k<data.length;k++){i=(i+1)&255;j=(j+S[i])&255;const t=S[i];S[i]=S[j];S[j]=t;out[k]=data[k]^S[(S[i]+S[j])&255];}
  return out;
}
const eqB=(a,b)=>a.length===b.length&&a.every((x,i)=>x===b[i]);
/* revisions 2 to 4: passwords in PDFDocEncoding (near enough: each character's low byte), padded to 32 bytes */
const PDF_PAD=new Uint8Array([0x28,0xBF,0x4E,0x5E,0x4E,0x75,0x8A,0x41,0x64,0x00,0x4E,0x56,0xFF,0xFA,0x01,0x08,0x2E,0x2E,0x00,0xB6,0xD0,0x68,0x3E,0x80,0x2F,0x0C,0xA9,0xFE,0x64,0x53,0x69,0x7A]);
const pwLatin=s=>Uint8Array.from(String(s||''),c=>c.charCodeAt(0)&255);
const padPw=p=>{const b=new Uint8Array(32),x=p.slice(0,32);b.set(x);b.set(PDF_PAD.slice(0,32-x.length),x.length);return b;};
/* the password a padded one started as */
const unpad=p=>{for(let n=0;n<=32;n++) if(eqB(p.slice(n),PDF_PAD.slice(0,32-n))) return p.slice(0,n);return p;};
const keyLen=sec=>sec.R===2?5:Math.max(5,Math.min(16,(sec.len||40)>>3));
/* algorithm 2: the file key from a padded user password */
function key2(sec,padded){
  const n=keyLen(sec),P=new Uint8Array(4);
  for(let i=0;i<4;i++) P[i]=(sec.P>>>(8*i))&255;
  let h=md5(catB(padded,sec.O.slice(0,32),P,sec.id0,sec.R>=4&&!sec.encMeta?new Uint8Array([255,255,255,255]):new Uint8Array(0)));
  if(sec.R>=3) for(let i=0;i<50;i++) h=md5(h.slice(0,n));
  return h.slice(0,n);
}
/* algorithms 4 and 5: whether a key opens it (U checked) */
function userOk(sec,key){
  if(sec.R===2) return eqB(rc4(key,PDF_PAD),sec.U.slice(0,32));
  let x=rc4(key,md5(catB(PDF_PAD,sec.id0)));
  for(let i=1;i<=19;i++) x=rc4(key.map(b=>b^i),x);
  return eqB(x,sec.U.slice(0,16));
}
/* algorithm 7: the padded user password, recovered with the owner password */
function ownerToUser(sec,pw){
  let h=md5(padPw(pw));
  if(sec.R>=3) for(let i=0;i<50;i++) h=md5(h);
  const k=h.slice(0,keyLen(sec));
  let x=sec.O.slice(0,32);
  if(sec.R===2) x=rc4(k,x);else for(let i=19;i>=0;i--) x=rc4(k.map(b=>b^i),x);
  return x;
}
/* algorithm 1: an object's own key (RC4 and AES-128) */
const objKey=(key,num,gen,aes)=>md5(catB(key,new Uint8Array([num&255,(num>>8)&255,(num>>16)&255,gen&255,(gen>>8)&255]),aes?new Uint8Array([0x73,0x41,0x6C,0x54]):new Uint8Array(0))).slice(0,Math.min(key.length+5,16));
/* whether /P limits printing, changes or copying; and the limits in words */
const restricts=P=>[3,4,5,6,9,11,12].some(n=>!(P&(1<<(n-1))));
function pwLimits(o){
  const L=[];
  if(o.lock&&o.P!=null){
    /* the author's own flags, as they are */
    const b=n=>!!(o.P&(1<<(n-1)));
    if(!b(3)) L.push('no printing');else if(!b(12)) L.push('printing in low quality only');
    const ed=[[4,'editing'],[6,'comments'],[9,'filling in forms'],[11,'inserting, deleting or turning pages']].filter(([n])=>!b(n)).map(x=>x[1]);
    if(ed.length===4) L.push('no changes');else if(ed.length) L.push('no '+bkList(ed));
    if(!b(5)) L.push('no copying');
    return bkList(L)||'nothing limited';
  }
  if(o.print==='none') L.push('no printing');else if(o.print==='low') L.push('printing in low quality only');
  const e={comment:'only comments, filling in forms and signing',fill:'only filling in forms and signing',pages:'only inserting, deleting and turning pages',none:'no changes'}[o.edit];
  if(e) L.push(e);
  if(!o.copy) L.push('no copying');
  return bkList(L)||'nothing limited';
}
/* AES-CBC decryption: without padding (one more block, made from the last, gives WebCrypto padding it accepts, and goes);
   and a string or stream as AESV2 and AESV3 write it (the IV first), padding that isn't as the spec says left as it is */
const aesKD=raw=>crypto.subtle.importKey('raw',raw,'AES-CBC',false,['encrypt','decrypt']);
async function aesDecRaw(raw,iv,c){
  const k=raw instanceof Uint8Array?await aesKD(raw):raw,x=c.slice(c.length-16).map(v=>v^16);
  const ext=new Uint8Array(await crypto.subtle.encrypt({name:'AES-CBC',iv:new Uint8Array(16)},k,x)).slice(0,16);
  return new Uint8Array(await crypto.subtle.decrypt({name:'AES-CBC',iv},k,catB(c,ext)));
}
async function aesDec(raw,b){
  if(b.length<32) return new Uint8Array(0);
  const iv=b.slice(0,16),c=b.slice(16,16+(((b.length-16)>>4)<<4)),k=await aesKD(raw);
  try{return new Uint8Array(await crypto.subtle.decrypt({name:'AES-CBC',iv},k,c));}
  catch(e){const p=await aesDecRaw(k,iv,c),n=p[p.length-1];return n>=1&&n<=16&&p.slice(p.length-n).every(v=>v===n)?p.slice(0,p.length-n):p;}
}
/* the file key and whose password it is (the owner's first, so a password that's both gives full rights): {key, auth, user
   (the user password, when the owner's recovers it)}, or null */
async function secKey(sec,pw,ownerOnly=false){
  if(sec.R<=4){
    const pb=pwLatin(pw),up=ownerToUser(sec,pb);
    let k=key2(sec,up);
    if(userOk(sec,k)) return {key:k,auth:'owner',user:new TextDecoder('latin1').decode(unpad(up))};
    if(ownerOnly) return null;
    k=key2(sec,padPw(pb));
    return userOk(sec,k)?{key:k,auth:'user'}:null;
  }
  const p=pwBytes(pw),U=sec.U.slice(0,48),O=sec.O.slice(0,48),z=new Uint8Array(16);
  const H=sec.R===5?(a,s,u=new Uint8Array(0))=>shaN(256,catB(a,s,u)):hash2B;
  if(eqB(await H(p,O.slice(32,40),U),O.slice(0,32))){const key=await aesDecRaw(await H(p,O.slice(40,48),U),z,sec.OE.slice(0,32));return !ownerOnly&&eqB(await H(p,U.slice(32,40)),U.slice(0,32))?{key,auth:'owner',user:String(pw||'')}:{key,auth:'owner'};}
  if(ownerOnly) return null;
  if(eqB(await H(p,U.slice(32,40)),U.slice(0,32))) return {key:await aesDecRaw(await H(p,U.slice(40,48)),z,sec.UE.slice(0,32)),auth:'user'};
  return null;
}
/* a file's security as JSON (kept with the document, so locked limits can still be unlocked once Folio's copy is encrypted anew), and back */
const hexB=t=>new Uint8Array((String(t||'').match(/../g)||[]).map(x=>parseInt(x,16)));
const SEC_B=['O','U','OE','UE','id0'];
const secOut=s=>({V:s.V,R:s.R,P:s.P,len:s.len,encMeta:s.encMeta,...Object.fromEntries(SEC_B.map(k=>[k,pdfHex(s[k]||new Uint8Array(0))]))});
const secIn=c=>({...c,...Object.fromEntries(SEC_B.map(k=>[k,hexB(c[k])]))});
/* ===== end of PDF decryption ===== */

/* A saved PDF, encrypted: pw {user, owner}, st App.protect; or with copy ({key, sec}, a decrypted AES-256 file's), that
   file's own encryption reused, so the same passwords open it without Folio knowing them (user report after printing) */
async function pdfEncrypt(bytes,pw,st,copy=null){
  const {PDFDocument,PDFName,PDFNumber,PDFString,PDFHexString,PDFDict,PDFArray,PDFStream,PDFRawStream,PDFWriter}=PDFLib;
  const doc=await PDFDocument.load(bytes,{updateMetadata:false}),ctx=doc.context;
  const P=copy?copy.sec.P:st.P!=null?st.P:st.restrict?permP(st):-4;
  const K=copy?{key:copy.key,O:copy.sec.O,U:copy.sec.U,OE:copy.sec.OE,UE:copy.sec.UE,Perms:copy.sec.Perms}:await r6Keys(pwBytes(st.open?pw.user:''),pwBytes(st.restrict?pw.owner:pw.user),P);
  const ck=await aesKey(K.key),H=b=>PDFHexString.of(pdfHex(b));
  doc.catalog.set(PDFName.of('Extensions'),ctx.obj({ADBE:{BaseVersion:'1.7',ExtensionLevel:8}}));/* AES-256 as Acrobat X writes it */
  const walk=async o=>{
    if(o instanceof PDFString||o instanceof PDFHexString) return H(await aesStr(ck,o.asBytes()));
    if(o instanceof PDFArray){for(let i=0;i<o.size();i++){const v=o.get(i),n=await walk(v);if(n!==v) o.set(i,n);}}
    else if(o instanceof PDFDict){
      /* a signature's /Contents stays in clear, as pdfDecrypt (and qpdf) leave it */
      const sig=o.has(PDFName.of('ByteRange'))||o.get(PDFName.of('Type'))===PDFName.of('Sig');
      for(const [k,v] of o.entries()){if(sig&&k===PDFName.of('Contents')) continue;const n=await walk(v);if(n!==v) o.set(k,n);}
    }
    return o;
  };
  for(const [ref,o] of ctx.enumerateIndirectObjects()){
    if(o instanceof PDFStream){
      await walk(o.dict);
      const e=await aesStr(ck,o.getContents());
      o.dict.set(PDFName.of('Length'),PDFNumber.of(e.length));
      ctx.assign(ref,PDFRawStream.of(o.dict,e));
    }else await walk(o);
  }
  ctx.trailerInfo.Encrypt=ctx.register(ctx.obj({Filter:'Standard',V:5,R:6,Length:256,P,EncryptMetadata:true,
    CF:{StdCF:{Type:'CryptFilter',CFM:'AESV3',AuthEvent:'DocOpen',Length:32}},StmF:'StdCF',StrF:'StdCF',O:H(K.O),U:H(K.U),OE:H(K.OE),UE:H(K.UE),Perms:H(K.Perms)}));
  const id=H(crypto.getRandomValues(new Uint8Array(16)));
  ctx.trailerInfo.ID=ctx.obj([id,id]);
  return await PDFWriter.forContext(ctx,50).serializeToBuffer();
}
/* A protected PDF's bytes, decrypted (pdf-lib can't): parsed with its object streams held back (they're encrypted whole),
   every string and stream decrypted with its object's key, then the object streams unpacked (a later update of an object
   in the file still wins) and the file written without /Encrypt. {plain, sec, auth, user} */
async function pdfDecrypt(bytes,password){
  const {PDFParser,PDFObjectStreamParser,PDFContext,PDFName,PDFDict,PDFArray,PDFString,PDFHexString,PDFStream,PDFRawStream,PDFRef,PDFNumber,PDFBool,PDFWriter}=PDFLib;
  const Pp=PDFParser.prototype,ph0=Pp.parseIndirectObjectHeader,mh0=Pp.matchIndirectObjectHeader,fs0=PDFObjectStreamParser.forStream;
  const parser=PDFParser.forBytesWithOptions(bytes,100,false,false),wt=parser.shouldWaitForTick,held=[],seq=new Map();
  let inM=0,last=null,n=0,ctx;
  /* only this parse is changed: others (a save under way) pass their own parser and tick */
  Pp.matchIndirectObjectHeader=function(...a){if(this!==parser) return mh0.apply(this,a);inM++;try{return mh0.apply(this,a);}finally{inM--;}};
  Pp.parseIndirectObjectHeader=function(...a){const r=ph0.apply(this,a);if(this===parser&&!inM){last=r;seq.set(r.tag,n++);}return r;};
  PDFObjectStreamParser.forStream=(st,w)=>w===wt?{parseIntoContext:async()=>{held.push({ref:last,st,at:n});}}:fs0(st,w);
  try{ctx=await parser.parseDocument();}
  finally{Pp.parseIndirectObjectHeader=ph0;Pp.matchIndirectObjectHeader=mh0;PDFObjectStreamParser.forStream=fs0;}
  const T=ctx.trailerInfo,encRef=T.Encrypt instanceof PDFRef?T.Encrypt:null,E=encRef?ctx.lookup(encRef):T.Encrypt;
  if(!(E instanceof PDFDict)) throw new Error('it has no encryption dictionary');
  const N=k=>PDFName.of(k),g=k=>E.lookup(N(k)),num=(v,d)=>v instanceof PDFNumber?v.asNumber():d,by=v=>v instanceof PDFString||v instanceof PDFHexString?v.asBytes():new Uint8Array(0);
  if(g('Filter')!==N('Standard')) throw new Error('it’s protected with certificates, which Folio can’t open');
  const ids=T.ID instanceof PDFRef?ctx.lookup(T.ID):T.ID,em=g('EncryptMetadata');
  const sec={V:num(g('V'),0),R:num(g('R'),2),P:num(g('P'),-4)|0,len:num(g('Length'),40),O:by(g('O')),U:by(g('U')),OE:by(g('OE')),UE:by(g('UE')),Perms:by(g('Perms')),
    encMeta:!(em instanceof PDFBool&&!em.asBoolean()),id0:ids instanceof PDFArray&&ids.size()?by(ids.lookup(0)):new Uint8Array(0)};
  if(sec.R>6) throw new Error('it uses an encryption newer than Folio knows');
  let stm='RC4',str='RC4';
  if(sec.V>=4){
    const CF=g('CF'),mOf=nm=>{
      const name=nm instanceof PDFName?nm.decodeText():'Identity';
      if(name==='Identity') return 'None';
      const f=CF instanceof PDFDict?CF.lookup(N(name)):null,cfm=f instanceof PDFDict?f.lookup(N('CFM')):null,L=f instanceof PDFDict?num(f.lookup(N('Length')),0):0;
      if(L&&sec.V===4) sec.len=L<40?L*8:L;
      return cfm===N('AESV2')?'AESV2':cfm===N('AESV3')?'AESV3':cfm===N('V2')?'RC4':'None';
    };
    stm=mOf(g('StmF'));str=mOf(g('StrF'));
    if(sec.V===4&&!g('Length')&&sec.len<128) sec.len=128;
  }
  const K=await secKey(sec,password);
  if(!K) throw new Error('the password doesn’t open it');
  const keyOf=(ref,m)=>m==='AESV3'?K.key:objKey(K.key,ref.objectNumber,ref.generationNumber,m==='AESV2');
  const dec=(m,k,b)=>m==='None'?b:m==='RC4'?rc4(k,b):aesDec(k,b);
  const Ty=N('Type'),sig=d=>d.lookup(Ty)===N('Sig')||d.has(N('ByteRange'));
  const walk=async(o,m,k)=>{
    if(o instanceof PDFString||o instanceof PDFHexString) return PDFHexString.of(pdfHex(await dec(m,k,o.asBytes())));
    if(o instanceof PDFArray){for(let i=0;i<o.size();i++){const v=o.get(i),x=await walk(v,m,k);if(x!==v) o.set(i,x);}}
    else if(o instanceof PDFDict){const sg=sig(o);for(const [nm,v] of o.entries()){if(sg&&nm===N('Contents')) continue;const x=await walk(v,m,k);if(x!==v) o.set(nm,x);}}
    return o;
  };
  /* a stream with its own Crypt filter: Identity in practice, so it's left as it is, without the filter */
  const crypt=d=>{
    const f=d.lookup(N('Filter')),C=N('Crypt');
    if(f===C){d.delete(N('Filter'));d.delete(N('DecodeParms'));return true;}
    if(!(f instanceof PDFArray)) return false;
    const L=f.asArray(),i=L.indexOf(C);
    if(i<0) return false;
    const dp=d.lookup(N('DecodeParms'));
    f.remove(i);if(dp instanceof PDFArray&&dp.size()>i) dp.remove(i);
    return true;
  };
  for(const [ref,o] of ctx.enumerateIndirectObjects()){
    if(ref.tag===encRef?.tag||o===E) continue;
    if(o instanceof PDFStream){
      const t=o.dict.lookup(Ty);
      if(t===N('XRef')) continue;
      await walk(o.dict,str,keyOf(ref,str));
      if(t===N('Metadata')&&!sec.encMeta) continue;
      if(crypt(o.dict)) continue;
      const c=await dec(stm,keyOf(ref,stm),o.getContents());
      o.dict.set(N('Length'),PDFNumber.of(c.length));
      ctx.assign(ref,PDFRawStream.of(o.dict,c));
    }else{const x=await walk(o,str,keyOf(ref,str));if(x!==o) ctx.assign(ref,x);}
  }
  for(const hd of held.sort((a,b)=>a.at-b.at)){
    if(!hd.ref) continue;
    const c=await dec(stm,keyOf(hd.ref,stm),hd.st.getContents());
    hd.st.dict.set(N('Length'),PDFNumber.of(c.length));
    ctx.assign=(r,o)=>{const q=seq.get(r.tag);if(q!=null&&q>hd.at) return;PDFContext.prototype.assign.call(ctx,r,o);};
    try{await fs0(PDFRawStream.of(hd.st.dict,c),()=>false).parseIntoContext();}finally{delete ctx.assign;}
  }
  if(encRef) ctx.delete(encRef);
  delete T.Encrypt;
  return {plain:await PDFWriter.forContext(ctx,100).serializeToBuffer(),sec,key:K.key,auth:K.auth,user:K.user};
}
/* each protected source, decrypted once and one at a time (the parse above changes pdf-lib for its own parser while it runs) */
const Decrypt={
  q:Promise.resolve(),
  of(src){
    if(!src?.encrypted) return Promise.resolve(null);
    return src.decP||=(this.q=this.q.then(async()=>{
      try{await pdfLib();src.decd=await pdfDecrypt(src.bytes,src.password||'');}
      catch(e){console.warn('Folio: couldn’t decrypt',src.name,e);src.decd={plain:null,err:e};}
      return src.decd;
    }));
  },
  /* whether a password is the file's permissions (owner) password */
  async ownerOk(src,pw){const c=App.protect?.chk,sec=c?secIn(c):(await this.of(src))?.sec;if(!sec) return false;try{return (await secKey(sec,pw,true))?.auth==='owner';}catch(e){return false;}}
};
const rndPw=()=>pdfHex(crypto.getRandomValues(new Uint8Array(18)));
App.protect=null;App.pw=null;
{
  const snap0=History.snap,rest0=History.restore;
  /* the passwords stay in memory, with the undo and redo entries (never inside a snapshot, so a state saved to the library, a copy
     or a backup can't bring them back): an entry gets the passwords of its moment when it enters a stack, and undo or redo applies
     them only when the step changes the protection. An entry without any (a copy) keeps the current ones. */
  const PW_OF=new WeakMap();
  History.snap=label=>({...snap0(label),protect:JSON.stringify(App.protect)});
  History.restore=s=>{const ch=(s.protect||'null')!==JSON.stringify(App.protect);App.protect=s.protect?JSON.parse(s.protect):null;if(ch&&PW_OF.has(s)) App.pw=PW_OF.get(s);rest0(s);Protect.ui();};
  const push0=History.push;
  History.push=function(...a){const top=this.undo[this.undo.length-1];push0.apply(this,a);const t=this.undo[this.undo.length-1];if(t&&t!==top) PW_OF.set(t,App.pw);};
  /* undo and redo of a password change: Folio's stored copy follows (the passwords stay in memory, also after Remove, so an undone password or an undone removal comes back encrypted) */
  const step0=History.step;
  History.step=function(...a){
    const was=JSON.stringify(App.protect),docId=App.docId,pw=App.pw,to=a[1];
    step0.apply(this,a);
    {const t=to[to.length-1];if(t&&!PW_OF.has(t)) PW_OF.set(t,pw);}
    if(JSON.stringify(App.protect)!==was) Protect.store().then(c=>{if(c&&App.docId===docId) markDirty();});
  };
}
const PW_EDIT=[['any','Any except taking pages out'],['comment','Comments, filling in forms and signing'],['fill','Filling in forms and signing'],['pages','Inserting, deleting and turning pages'],['none','None']];
const Protect={
  secure(){if(globalThis.crypto?.subtle) return true;toast('Passwords need Folio on a secure connection: HTTPS, or localhost.',{kind:'err'});return false;},
  /* the dialog: again when the passwords have to be typed again (after reopening); 'on', 'off' or null. Passwords in memory
     are filled in; limits from the file's author (lock) stay until its permissions password is typed (Unlock) */
  async dialog(again=false){
    if(!App.pages.length||!this.secure()) return null;
    const P0=App.protect||{open:true,restrict:false,print:'high',edit:'any',copy:true},src=App.sources.get(App.primary);
    let lock=!!P0.lock,unlocked=null;
    const pf=(l,v)=>h('input',{type:'password',class:'field',autocomplete:'new-password',spellcheck:'false','aria-label':l,value:v||null});
    const pu=App.protect&&App.pw&&P0.open?App.pw.user:'',po=App.protect&&App.pw&&P0.restrict&&!lock?App.pw.owner:'';
    const u1=pf('Password',pu),u2=pf('Password again',pu),o1=pf('Permissions password',po),lp=pf('The file’s permissions password');
    const tOpen=h('input',{type:'checkbox',checked:P0.open}),tRes=h('input',{type:'checkbox',checked:P0.restrict}),cp=h('input',{type:'checkbox',checked:P0.copy}),show=h('input',{type:'checkbox'});
    let print=P0.print;
    const esel=h('select',{class:'field','aria-label':'Changes allowed'},...PW_EDIT.map(([v,l])=>h('option',{value:v,selected:v===P0.edit},l)));
    const fl=(l,i)=>h('label','fld',h('span',null,l),i);
    const oBox=h('div','pw-sub',fl('Password',u1),fl('Type it again',u2));
    const rBox=h('div','pw-sub',fl('Permissions password',o1),h('p','set-note','Needed to change these limits later. It also opens the document with nothing limited.'),
      h('div','pw-row',h('span','lab','Printing'),seg([['high','Allowed'],['low','Low quality only'],['none','Not allowed']],print,v=>{print=v;})),
      h('div','pw-row',h('span','lab','Changes'),esel),h('label','chk pw-copy',cp,h('span',null,'Allow copying text and images')));
    const ub=h('button',{type:'button',class:'btn'},'Unlock');
    const lBox=h('div','pw-sub pw-lock',h('p','set-note',`The file’s author set these limits: ${pwLimits(P0)}. Downloads keep them.`),
      fl('To change or remove them, type the file’s permissions password',h('div','pw-row',lp,ub)));
    ub.addEventListener('click',async()=>{
      if(!lp.value){lp.focus();return;}
      ub.disabled=true;
      const ok=src?.encrypted&&await Decrypt.ownerOk(src,lp.value);
      ub.disabled=false;
      if(!ok){toast('That isn’t the file’s permissions password.');lp.select();return;}
      lock=false;unlocked=lp.value;o1.value=lp.value;sync();toast('Unlocked: the limits can be changed now.');
    });
    /* Enter in the Unlock field presses Unlock, not the dialog's Protect (ahead of the dialog's own key handler) */
    const lpKey=e=>{if(e.key==='Enter'&&e.target===lp&&!e.isComposing){e.preventDefault();e.stopImmediatePropagation();ub.click();}};
    document.addEventListener('keydown',lpKey,true);
    show.addEventListener('change',()=>{for(const i of [u1,u2,o1,lp]) i.type=show.checked?'text':'password';});
    /* the choices as they stand, and whether they leave the protection as it is (the guard asks too: one password for both is fine then) */
    const mkSt=()=>{
      const st={open:tOpen.checked,restrict:tRes.checked,print:lock?P0.print:print,edit:lock?P0.edit:esel.value,copy:lock?P0.copy:cp.checked};
      if(lock){st.lock=true;if(P0.P!=null) st.P=P0.P;if(P0.chk) st.chk=P0.chk;if(P0.from==='source'&&(!st.open||u1.value===pu)&&st.open===P0.open) st.from='source';}
      /* the file's own flags stay while the three choices still give them (they may be ones none of the choices can say) */
      if(st.restrict&&P0.P!=null){const o=permOf(P0.P);if(!lock&&(st.print===o.print&&st.edit===o.edit&&st.copy===o.copy)) st.P=P0.P;}
      return st;
    };
    const strip=o=>o&&JSON.stringify({...o,from:undefined,chk:undefined});
    const sameOf=st=>strip(st)===strip(App.protect)&&(!st.open||u1.value===pu)&&(!st.restrict||lock||o1.value===po);
    const sameNow=()=>sameOf(mkSt());
    const act={label:'Protect',kind:'primary',value:'on',guard:async()=>{
      const op=tOpen.checked,rs=tRes.checked&&!lock,no=(t,i)=>{toast(t);i.focus();return false;};
      if(op&&!u1.value) return no('Type a password.',u1);
      if(op&&u1.value!==u2.value) return no('The two passwords don’t match.',u2);
      if(rs&&!o1.value) return no('Type a permissions password.',o1);
      if(rs&&op&&o1.value===u1.value&&!sameNow()) return no('Use a different permissions password: the open password would lift the limits.',o1);
      return true;}};
    const rm={label:'Remove protection',value:'off',kind:'danger'};
    const sync=()=>{
      tRes.disabled=lock;if(lock) tRes.checked=true;
      oBox.hidden=!tOpen.checked;rBox.hidden=!tRes.checked||lock;lBox.hidden=!lock;
      if(act._btn) act._btn.disabled=!tOpen.checked&&!tRes.checked;
      if(rm._btn) rm._btn.hidden=lock;
    };
    tOpen.addEventListener('change',sync);tRes.addEventListener('change',sync);
    const body=h('div','pw-dlg',
      again?h('p','bk-warn',`Folio doesn’t keep passwords, so type them again to download ${App.docName} protected.`):null,
      h('label','chk pw-t-open',tOpen,h('span',null,'Require a password to open it')),oBox,
      h('label','chk pw-t-res',tRes,h('span',null,'Limit printing, changes and copying')),rBox,lBox,
      h('label','chk pw-show',show,h('span',null,'Show the passwords')),
      h('p','set-note','Downloads, extracted pages and split files are encrypted with AES-256, which current PDF readers open. Folio doesn’t keep the passwords. Folio’s copy of the file in this browser follows the protection (edits and pictures kept in storage aren’t encrypted). A reopened document asks for them before a download only when Folio can’t reuse the file’s own encryption.'));
    /* the first field to type in (Dialog.open would otherwise focus the first checkbox) */
    (tOpen.checked?u1:lock?lp:o1).setAttribute('autofocus','');
    let v;
    try{v=await Dialog.open({title:again?'Type the passwords again':'Protect with a password',body,cls:'pw',
      actions:[{label:'Cancel',value:null},...(App.protect?[rm]:[]),act],init:sync});}
    finally{document.removeEventListener('keydown',lpKey,true);}
    if(v==='off'){History.push('Remove password');App.protect=null;await this.store();markDirty();this.ui();toast('Protection removed: this document and its downloads open without a password.');return 'off';}
    if(v!=='on') return null;
    const st=mkSt(),same=sameOf(st);
    if(strip(st)!==strip(App.protect)){History.push(App.protect?'Change password':'Password');markDirty();}
    App.protect=st;
    /* nothing changed: the passwords (and the file's own encryption, App.pw.copy) stay as they are */
    if(same&&!again&&App.pw){this.ui();return 'on';}
    App.pw={user:st.open?u1.value:'',owner:st.restrict?(lock?(App.pw?.owner||rndPw()):(unlocked&&!o1.value?unlocked:o1.value)):u1.value};
    this.ui();
    if((!same||again)&&st.from!=='source'&&await this.store()) markDirty();
    const mine=!!App.sources.get(App.primary);/* a document with no PDF of its own (blank, from pictures) keeps no protected copy: only downloads ask */
    if(!again) toast(st.open?(mine?'Password set: this document and its downloads ask for it.':'Password set: downloads ask for it.'):'Limits set: downloads keep them.');
    return 'on';
  },
  /* a document opened from a protected PDF keeps its protection on downloads: the choices now, from what PDF.js reports;
     the passwords once the file is decrypted (adopt) */
  fromSource(){
    const src=App.sources.get(App.primary);
    if(!src?.encrypted||App.protect) return;
    const P=src.P??-4,restrict=restricts(P),open=src.password!=null;
    if(!open&&!restrict) return;
    App.protect={open,restrict,...permOf(P),...(restrict?{lock:true,P}:{}),from:'source'};App.pw=null;
    this.ui();
    Decrypt.of(src).then(()=>this.adopt(src));
  },
  /* the passwords once the primary file is decrypted: the one typed to open it (the user's, or recovered from the owner's
     where the encryption allows); the permissions password when that's what was typed, a random one for limits set by
     the file's author, otherwise asked for before a download */
  adopt(src){
    const D=src?.decd,st=App.protect;
    if(!D?.auth||App.primary!==src.id||!st||App.pw) return;
    const typed=src.password||'',own=D.auth==='owner',user=own?(D.user??null):typed;
    if(st.restrict&&st.P==null&&(st.lock||st.from==='source')){const P=D.sec?.P??src.P;if(P!=null){st.P=P|0;Object.assign(st,permOf(st.P));}}/* a record kept before v1.9.1: the file's own flags, and the choices they give */
    if(own&&st.lock){delete st.lock;delete st.chk;}/* the file's own permissions password: its limits are the user's to change */
    else if(st.lock&&!st.chk&&D.sec) st.chk=secOut(D.sec);
    /* an AES-256 file's own encryption can serve downloads while the protection is unchanged: no password to ask for */
    const copy=D.key&&D.sec?.R===6&&D.sec.encMeta&&D.sec.Perms?.length===16?{key:D.key,sec:D.sec}:null;
    App.pw={user:st.open?user:'',owner:st.restrict?(st.lock&&!copy?rndPw():own?typed:null):(user??typed),copy};
    this.ui();
  },
  /* what a download still needs typed */
  missing(){const st=App.protect,pw=App.pw;return !!st&&(!pw||(!pw.copy&&((st.open&&!pw.user)||(st.restrict&&!st.lock&&!pw.owner))));},
  /* Folio's own copy follows the protection: the primary file stored encrypted with it, or decrypted when there's none
     (other protected files in the document are stored decrypted, so reopening asks for one password); true when a file
     changed, for the library to write again. One at a time, each reading the protection as it starts, so the last
     one queued leaves the copy matching the document; one for a document that is no longer open does nothing */
  store(){
    const d=App.docId;
    return this.q=(this.q||Promise.resolve()).then(()=>App.docId===d?this._store():false);
  },
  async _store(){
    const prim=App.sources.get(App.primary),st=App.protect;
    if(!prim) return false;
    let ch=false;
    Busy.start('Updating this browser’s copy…');
    try{
      await pdfLib();
      for(const s of App.sources.values()) if(s!==prim&&s.encrypted){const D=await Decrypt.of(s);if(D?.plain){this.reSource(s,D.plain,null);ch=true;}}
      const plain=prim.encrypted?(await Decrypt.of(prim))?.plain:prim.bytes;
      if(!plain) return ch;
      if(!st||(!st.open&&!st.restrict)){if(prim.encrypted){this.reSource(prim,plain,null);ch=true;}return ch;}
      if(this.missing()) return ch;
      this.reSource(prim,await pdfEncrypt(plain,App.pw,st,App.pw.copy||null),st.open?App.pw.user:'',plain,st.restrict?'user':'owner');/* with limits, the open password isn't the permissions one */
      return true;
    }catch(e){console.warn('Folio: this browser’s copy keeps its old protection',e);return ch;}
    finally{Busy.end();}
  },
  /* a source's bytes replaced: plain (pw null), or encrypted, with its plain bytes kept for saving and whose password pw is */
  reSource(s,bytes,pw,plain,auth){
    s.bytes=bytes;
    if(pw==null){s.encrypted=false;s.password=null;s.decd=null;s.decP=null;}
    else{s.encrypted=true;s.password=pw||null;s.decd={plain,auth,user:pw};s.decP=Promise.resolve(s.decd);}
    Lib.stored.delete(`${App.docId}/s/${s.id}`);
  },
  /* before a download: the passwords, typed again if they aren't in memory */
  async ready(){
    if(!App.protect) return true;
    if(!this.secure()) return false;
    const src=App.sources.get(App.primary);
    if(!App.pw&&src?.encrypted){Busy.start('Reading the protected file…');try{await Decrypt.of(src);}finally{Busy.end();}this.adopt(src);}
    if(!App.pw&&App.protect.lock&&!App.protect.open) App.pw={user:'',owner:rndPw()};
    if(!this.missing()) return true;
    return !!(await this.dialog(true));
  },
  async seal(bytes){
    if(!App.protect||!App.pw) return bytes;
    Busy.start('Encrypting…');
    try{await pdfLib();return await pdfEncrypt(bytes,App.pw,App.protect,App.pw.copy||null);}finally{Busy.end();}
  },
  /* the lock by the document's name */
  ui(){
    const b=$('#pw-st');
    if(!b) return;
    const on=!!App.protect&&App.pages.length>0;
    b.hidden=!on;
    if(on) b.title=App.pw?(App.protect.open?'Downloads ask for a password':'Downloads limit printing, changes or copying')+'. Click to change.':'Protected: Folio asks for the passwords again before the next download.';
  }
};
/* Download, Extract and Split write protected files; Split protects each part */
{
  const b0=Out.build,p0=Out.parts,fail=e=>{console.error(e);toast('The PDF couldn’t be encrypted: '+(e?.message||e),{kind:'err'});};
  /* the lock was decided for one document: a build of another (a tab switched to meanwhile) must not be downloaded unsealed */
  const moved=o=>{if(o.lockDoc&&o.lockDoc!==App.docId){toast('Switching documents stopped the download.');return true;}return false;};
  Out.build=async function(...a){if(moved(this)) return null;const r=await b0.apply(this,a);if(r&&this.lock==='build'){try{r.bytes=await Protect.seal(r.bytes);}catch(e){fail(e);return null;}}return r;};
  Out.parts=async function(...a){if(moved(this)) return null;const out=await p0.apply(this,a);if(out&&this.lock==='parts'){try{for(const f of out) f.data=await Protect.seal(f.data);}catch(e){fail(e);return null;}}return out;};
  for(const [k,m] of [['save','build'],['extract','build'],['split','parts']]){
    const f0=Out[k];
    /* single-flight: the flag is set before any await, and only the call that set it clears it and the lock (a second Save during
       the first one's reading would otherwise clear the lock while the first build still runs, and download unsealed bytes) */
    Out[k]=async function(...a){
      if(this.busy||this.entering) return;
      this.entering=true;
      try{if(!(await Protect.ready())) return;this.lock=App.protect?m:null;this.lockDoc=App.docId;return await f0.apply(this,a);}
      finally{this.lock=null;this.lockDoc=null;this.entering=false;}
    };
  }
}
Actions.add({id:'protect',label:'Password',icon:'lock',compact:true,on:()=>App.pages.length>0,run:()=>Protect.dialog()});
{const it=group('export').items;it.splice(it.indexOf('save')+1,0,'protect');}
$('#lib-st')?.before(h('button',{id:'pw-st',class:'pw-st',type:'button',hidden:true,'aria-label':'Password protection',onclick:()=>Protect.dialog(),html:icon('lock')}));
bus.on('reset',()=>{App.protect=null;App.pw=null;Protect.ui();});
{
  const o0=PdfWriter.prototype.open;
  PdfWriter.prototype.open=async function(src){
    if(!src?.encrypted) return o0.call(this,src);
    const D=await Decrypt.of(src);
    if(!D?.plain) return null;/* pictures, as before */
    try{return await PDFLib.PDFDocument.load(D.plain,{updateMetadata:false});}catch(e){console.warn('Folio: pdf-lib can’t read the decrypted',src.name,e);return null;}
  };
  const ls0=loadSource;
  loadSource=async function(...a){
    const s=await ls0.apply(this,a);
    if(s?.encrypted){try{const f=await s.pdf.getPermissions();s.P=Array.isArray(f)?f.reduce((p,x)=>p|x,0xFFFFF0C0)|0:-4;}catch(e){s.P=-4;}}
    return s;
  };
  const ao0=afterOpen;
  afterOpen=function(...a){const r=ao0.apply(this,a);try{Protect.fromSource();}catch(e){console.warn(e);}return r;};
}
bus.on('doc',()=>{const s=App.sources.get(App.primary);if(App.protect&&!App.pw&&s?.encrypted) Decrypt.of(s).then(()=>Protect.adopt(s));});
/* a document that asks for a password shows no thumbnail on the home page (its first page would give it away) */
Lib.hideThumb=()=>{
  const s=App.sources.get(App.primary);
  if(s?.encrypted&&s.password!=null) return true;
  if(App.protect?.open&&!s) return true;/* no PDF of its own to encrypt: the first page would give it away */
  /* page 1's file, or any file stored with an open password, would ask for it when reopened */
  for(const x of App.sources.values()) if(x.encrypted&&x.password!=null) return true;
  return false;
};
bus.on('doc',()=>Protect.ui());
