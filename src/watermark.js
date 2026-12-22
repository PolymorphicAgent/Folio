
/* ===== Stage 5 part 2: watermarks =====
   A document setting (App.wm), like the header and footer: text or an image in the middle of the pages it applies to,
   at an angle and see-through. "Behind the content" multiplies with the page, on screen and in saved files, so it sits
   under the page's ink and still shows where a page paints a white background over the whole sheet (as Chrome's
   printed pages do); "Above the content" lies over it. Saved files mark it as a watermark artifact, so text extraction
   and screen readers can tell it from the page's own text. */
Object.assign(ICONS,{wm:'<path d="M12 3.5c3.2 4.2 5.5 7.2 5.5 10.2a5.5 5.5 0 0 1-11 0c0-3 2.3-6 5.5-10.2z"/><path d="M9.4 14.2a2.7 2.7 0 0 0 2.6 2.7"/>'});

/* ===== Watermark geometry (pure, unit-tested) ===== */
/* The size that makes a line w1 wide (per point of size) span most of a W×H page along its angle (degrees) */
function wmFit(w1,W,H,deg){
  const a=deg*Math.PI/180,c=Math.abs(Math.cos(a)),s=Math.abs(Math.sin(a)),I=Infinity;
  const chord=Math.min(c>1e-6?W/c:I,s>1e-6?H/s:I),perp=Math.min(s>1e-6?W/s:I,c>1e-6?H/c:I);
  return Math.max(6,Math.min(0.72*chord/Math.max(w1,1e-6),0.45*perp/1.2,600));
}
/* A line centred on (cx, cy) in PDF space, at deg anticlockwise: the text matrix its baseline starts with. w: its width,
   sz: size, A, D: the font's ascent and descent in em (the middle of the line box, as on screen) */
function wmTm(cx,cy,deg,w,sz,A,D){
  const a=deg*Math.PI/180,c=Math.cos(a),s=Math.sin(a),up=(A-D)/2*sz;
  return [c,s,-s,c,cx-c*w/2+s*up,cy-s*w/2-c*up];
}
/* ===== end of watermark geometry ===== */

App.wm=null;
{
  const snap0=History.snap,rest0=History.restore;
  History.snap=label=>({...snap0(label),wm:JSON.stringify(App.wm)});
  History.restore=s=>{App.wm=s.wm?JSON.parse(s.wm):null;rest0(s);WM.all();};
}
const WM_COLORS=[['#666666','Gray'],['#C62828','Red'],['#1F4FBF','Blue'],['#000000','Black']];
const pickOne=accept=>new Promise(res=>{
  const i=h('input',{type:'file',accept});i.style.display='none';document.body.append(i);
  const end=f=>{res(f);i.remove();};
  i.addEventListener('change',()=>end(i.files[0]||null));i.addEventListener('cancel',()=>end(null));
  i.click();
});
const WM={
  on(i){const w=App.wm;return !!w&&i>=0&&hfPages(w.pages,App.pages.length).includes(i);},
  fam(w){if(w.tw){Twin.get(w.tw,!!w.bold,false);return fontOf({type:'text',font:w.font||'sans',tw:w.tw,bold:!!w.bold});}return FONTS[w.font]||FONTS.sans;},
  /* in points, on the page as shown: the size given, or one that fits the page */
  textSize(w,p){
    if(+w.size>0) return +w.size;
    const d=dispSize(p),w1=Measure.w(w.text||'',{type:'text',font:w.font||'sans',tw:w.tw,bold:!!w.bold,size:1});
    return wmFit(w1,d.w,d.h,+w.rot||0);
  },
  imgBox(w,p){
    const a=App.assets.get(w.asset);
    if(!a) return null;
    const d=dispSize(p),W=d.w*clamp(+w.scale||0.5,0.05,1),r=(a.h||a.rh||1)/(a.w||a.rw||1);
    return {a,w:W,h:W*r};
  },
  paint(v){
    if(!(v instanceof FrameView)||!v.alive) return;
    const p=v.p,i=App.pages.indexOf(p),w=App.wm;
    let el=v.layers.wm;
    if(!this.on(i)){if(el){el.remove();delete v.layers.wm;}return;}
    el=v.layer('wm');el.textContent='';el.className='ly ly-wm'+(w.mode==='above'?'':' behind');
    const d=dispSize(p),n=dispToNative(p,d.w/2,d.h/2),turn=-(+w.rot||0)-rotOf(p);
    const at={left:zpx(n.x),top:zpx(n.y),transform:`translate(-50%,-50%) rotate(${turn}deg)`,opacity:String(clamp(+w.opacity||0.25,0.02,1))};
    if(w.kind==='image'){
      const B=this.imgBox(w,p);
      if(B) el.append(h('img',{class:'wm-i',src:B.a.url,alt:'',draggable:'false',style:{...at,width:zpx(B.w),height:zpx(B.h)}}));
    }else{
      const F=this.fam(w),sz=this.textSize(w,p);
      el.append(h('div',{class:'wm-t',style:{...at,fontFamily:F.css,fontWeight:w.bold?'700':'400',fontSize:zpx(sz),lineHeight:zpx(sz*1.2),color:w.color||'#666666'}},w.text||''));
    }
  },
  all(){for(const v of allViews()) this.paint(v);},
  async dialog(){
    if(!App.pages.length) return;
    const st={kind:'text',text:'DRAFT',font:'sans',bold:true,size:0,color:'#666666',scale:0.5,opacity:0.25,rot:45,mode:'behind',pages:'',...(App.wm||{})};
    /* stage 7 part 4's fix (user request): More fonts… for the watermark too */
    const fname=h('span','wm-fn');
    const fshow=()=>{fname.textContent=st.tw?'Font: '+(FontPick.families({type:'text'}).find(f=>f.id===st.tw)?.name||'your font'):'';};
    const fseg=seg([['sans','Sans'],['serif','Serif'],['mono','Mono']],st.font||'sans',v=>{st.font=v;delete st.tw;fshow();});
    const fmore=h('button',{type:'button',class:'btn sm',onclick:()=>FontPick.open([{type:'text',font:st.font||'sans',tw:st.tw,bold:!!st.bold}],App.pages[App.cur],id=>{Prefs.set('fontMRU',mruPush(Prefs.get('fontMRU',[]),id));if(id.startsWith('std:')){st.font=id.slice(4);delete st.tw;}else st.tw=id;fshow();})},'More fonts…');
    fshow();
    const fld=(a)=>h('input',{class:'field',...a});
    const text=fld({value:st.text||'','aria-label':'Watermark text',spellcheck:'false'});
    const size=fld({type:'number',min:'6',max:'400',value:st.size>0?String(st.size):'',placeholder:'Auto',style:{width:'84px'},'aria-label':'Size'});
    const rot=fld({type:'number',min:'-180',max:'180',value:String(st.rot??45),style:{width:'76px'},'aria-label':'Angle in degrees'});
    const opv=h('span','wm-op',Math.round(st.opacity*100)+'%'),op=h('input',{type:'range',min:'5',max:'100',value:String(Math.round(st.opacity*100)),'aria-label':'Opacity'});
    op.addEventListener('input',()=>{opv.textContent=op.value+'%';});
    const scale=fld({type:'number',min:'5',max:'100',value:String(Math.round((st.scale||0.5)*100)),style:{width:'76px'},'aria-label':'Width as a percent of the page'});
    const pages=fld({value:st.pages||'',placeholder:'All pages, or like 1-3, 5','aria-label':'Pages'});
    const nm=h('span','wm-img',App.assets.get(st.asset)?.name||'No image chosen');
    const pick=h('button',{type:'button',class:'btn sm',onclick:async()=>{
      const f=await pickOne('image/*');
      if(!f) return;
      try{const a=await Img.load(f);if(!App.assets.has(a.id)){if(typeof Img.adopt==='function') Img.adopt(a);if(!App.assets.has(a.id)) App.assets.set(a.id,a);}st.asset=a.id;nm.textContent=a.name||f.name;}
      catch(e){toast(e?.message||'That image could not be opened.');}
    }},'Choose image…');
    const tRows=h('div','wm-rows',h('div','op-row',h('span','lab','Text'),text),
      h('div','op-row',h('span','lab','Font'),fseg,seg([['b','Bold'],['n','Regular']],st.bold?'b':'n',v=>{st.bold=v==='b';})),
      h('div','op-row',h('span','lab',''),fmore,fname),
      h('div','op-row',h('span','lab','Size'),size,h('span','lab wm-hint','points, or empty to fit the page')),
      h('div','op-row',h('span','lab','Color'),seg(WM_COLORS,st.color||'#666666',v=>{st.color=v;})));
    const iRows=h('div','wm-rows',h('div','op-row',h('span','lab','Image'),pick,nm),h('div','op-row',h('span','lab','Width'),scale,h('span','lab','% of the page')));
    const show=()=>{tRows.hidden=st.kind==='image';iRows.hidden=st.kind!=='image';};
    const body=h('div','hf-dlg wm-dlg',
      h('div','op-row',h('span','lab','Kind'),seg([['text','Text'],['image','Image']],st.kind,v=>{st.kind=v;if(v==='image'&&!App.wm&&rot.value==='45') rot.value='0';show();})),
      tRows,iRows,
      h('div','op-row',h('span','lab','Angle'),rot,h('span','lab','Opacity'),op,opv),
      h('div','op-row',h('span','lab','Place'),seg([['behind','Behind the content'],['above','Above the content']],st.mode==='above'?'above':'behind',v=>{st.mode=v;})),
      h('div','op-row',h('span','lab','Pages'),pages));
    show();
    const v=await Dialog.open({title:'Watermark',body,actions:[{label:'Cancel',value:null},...(App.wm?[{label:'Remove',value:'off',cls:'danger'}]:[]),{label:'Apply',kind:'primary',value:'on'}],init:()=>text.focus()});
    if(!v) return;
    if(v==='on'&&st.kind==='image'&&!App.assets.get(st.asset)){toast('Choose an image for the watermark.');return;}
    if(v==='on'&&st.kind==='text'&&!text.value.trim()){toast('Type the watermark’s text.');return;}
    History.push(v==='off'?'Remove watermark':'Watermark');
    App.wm=v==='off'?null:{kind:st.kind==='image'?'image':'text',text:text.value.replace(/\s+/g,' ').trim(),font:st.font||'sans',tw:st.tw||undefined,bold:!!st.bold,size:clamp(parseFloat(size.value)||0,0,400),
      color:st.color||'#666666',asset:st.kind==='image'?st.asset:null,scale:clamp((parseFloat(scale.value)||50)/100,0.05,1),opacity:clamp((parseFloat(op.value)||25)/100,0.05,1),
      rot:clamp(parseFloat(rot.value)||0,-180,180),mode:st.mode==='above'?'above':'behind',pages:pages.value.trim()};
    markDirty();this.all();
    toast(App.wm?'Watermark applied':'Watermark removed',{action:{label:'Undo',run:()=>History.undoNow()}});
  }
};
Actions.add({id:'wm',label:'Watermark',icon:'wm',compact:true,on:()=>App.pages.length>0,run:()=>WM.dialog()});
group('edit').items.push('wm');
{
  const r0=PageView.prototype.render;
  PageView.prototype.render=async function(...a){const r=await r0.apply(this,a);WM.paint(this);return r;};
}
bus.on('pages',()=>WM.all());bus.on('reset',()=>{App.wm=null;});
/* Saving: the Behind watermark goes at the bottom of the back zone, an Above one after the front zone (the writer calls wmBehind and wmAbove) */
PdfWriter.prototype.wmOps=async function(pg,p,g,mode){
  const w=App.wm,v=p.view,d=dispSize(p),n=dispToNative(p,d.w/2,d.h/2),deg=(+w.rot||0)+rotOf(p),cx=n.x+v[0],cy=v[3]-n.y;
  const bm=mode==='above'?null:'Multiply',op=clamp(+w.opacity||0.25,0.02,1),txt0=(w.text||'').trim();
  /* text with pictures, gaps or characters that aren't drawn goes the text-object route, whose group carries the opacity and the blend itself (v1.4.1) */
  /* text under an applied redaction is left out of the page (a clip would hide it but keep its text): its rotated box, as paint places it */
  if(w.kind!=='image'&&txt0){
    const MQ=redOut(p);
    if(MQ.length){
      const sz=WM.textSize(w,p),tw=Measure.w(txt0,{type:'text',font:w.font||'sans',tw:w.tw,bold:!!w.bold,size:1})*sz+sz*0.2,hh=sz*1.2,T=(-(+w.rot||0)-rotOf(p))*Math.PI/180,ct=Math.cos(T),st=Math.sin(T);
      const q=[];
      for(const [sx,sy] of [[-1,-1],[1,-1],[-1,1],[1,1]]){const a=sx*tw/2,b=sy*hh/2;q.push(n.x+a*ct-b*st,n.y+a*st+b*ct);}
      if(MQ.some(m=>quadsHit(q,m))) return;
    }
  }
  let picR=false;
  if(w.kind!=='image'&&txt0){
    const us=picUnits(txt0,hasFor(null,PdfFonts.twinOf({font:w.font||'sans',tw:w.tw,bold:!!w.bold})));
    picR=!(us.length===1&&us[0].k==='text'&&us[0].s===txt0);
  }
  let s='q\n/Artifact <</Type /Pagination /Subtype /Watermark>> BDC\n'+(picR?'':g.alpha(op,bm));
  if(w.kind==='image'){
    const B=WM.imgBox(w,p);
    if(!B) return;
    /* drawn as an image object would be (crop, flips and the photo's EXIF orientation), centred and turned */
    const o={type:'image',asset:B.a.id,x:n.x-B.w/2,y:n.y-B.h/2,w:B.w,h:B.h,rot:(((-(+w.rot||0)-rotOf(p))%360)+360)%360};
    const g2=new PageOps(this,pg,g.R);g2.names=g.names;await g2.image(o,v);s+=g2.s;
  }else if(w.tw||picR){
    /* a twin or one of the user's fonts, or text with pictures: written as a text object would be, so its glyphs are embedded (stage 7 part 4, v1.4.1) */
    const txt=txt0;
    if(!txt) return;
    const st={type:'text',font:w.font||'sans',tw:w.tw,bold:!!w.bold,size:1,kern:'auto'},sz=WM.textSize(w,p);
    let tw;
    if(picR){/* the pictures' fonts are loaded first; the width is the line's as the writer will write it */
      const f=await this.font({font:w.font||'sans',bold:!!w.bold});
      await preload([txt],st,null,PdfFonts.twinOf(st));
      tw=mixedWidth(txt,st,t=>f.widthOfTextAtSize(t,1))*sz;
    }else tw=Measure.w(txt,st)*sz;
    const hh=sz*1.25;
    const o={id:'wm',type:'text',kern:'auto',text:txt,font:w.font||'sans',tw:w.tw,bold:!!w.bold,size:sz,color:w.color||'#666666',x:n.x-tw/2-2,y:n.y-hh/2,w:tw+4+sz*0.2,h:hh,rot:(((-(+w.rot||0)-rotOf(p))%360)+360)%360};
    if(picR) o.opacity=op;
    const g2=new PageOps(this,pg,g.R);g2.names=g.names;g2._bm=picR?bm:null;await g2.text(o,v);s+=g2.s;
  }else{
    const f=await this.font({font:w.font||'sans',bold:!!w.bold}),sz=WM.textSize(w,p),t=this.clean(f,w.text||'');
    if(!t) return;
    const F=WM.fam(w),M=wmTm(cx,cy,deg,f.widthOfTextAtSize(t,sz),sz,F.A,F.D);
    s+='BT\n'+pdfFill(w.color||'#666666')+`${g.font(f)} ${nf(sz)} Tf\n${M.map(nf).join(' ')} Tm ${f.encodeText(t).toString()} Tj\nET\n`;
  }
  g.s+=s+'EMC\nQ\n';
};
/* A Behind watermark goes at the bottom of the back zone, into the PageOps it is given (writer.drawBelow, or inPlace inside the content) */
PdfWriter.prototype.wmBehind=async function(pg,p,g){
  if(App.wm?.mode==='above'||!this.wmOk(App.pages.indexOf(p))) return;
  await this.wmOps(pg,p,g,'behind');
};
PdfWriter.prototype.wmAbove=async function(pg,p){
  if(App.wm?.mode!=='above'||!this.wmOk(App.pages.indexOf(p))) return;
  const g=new PageOps(this,pg);
  await this.wmOps(pg,p,g,'above');g.done();
};
PdfWriter.prototype.wmOk=function(i){return WM.on(i);};
/* A browser forcing dark pages (look.js): watermark text the browser would lighten is painted inverted, then inverted back */
{
  const wp=WM.paint;
  WM.paint=function(v){
    wp.call(this,v);
    const w=App.wm,e=v?.layers?.wm?.firstChild;
    if(!w||!e||w.kind==='image') return;
    const c=w.color||'#666666',on=FD.on&&fdFg(c);
    e.classList.toggle('fdx',on);if(on) e.style.color=fdInv(c);
  };
}
/* After stage 7 part 4 (user report): the watermark, and the header and footer, show in the sidebar's thumbnails and
   Organize's grid as on the pages (WM.all and HF.all paint every view; these paint views as they're built or refreshed),
   and the home page's thumbnails get the watermark drawn in (WM.drawOn, from Lib.makeThumb) */
{
  const deco=v=>{HF.paint(v);WM.paint(v);};
  const tb0=Thumbs.build,tr0=Thumbs.refresh,ob0=Org.build,vr0=Viewer.refresh;
  Thumbs.build=function(...a){const r=tb0.apply(this,a);for(const v of this.views.values()) deco(v);return r;};
  Thumbs.refresh=function(p){const r=tr0.call(this,p),v=this.views.get(p.id);if(v) deco(v);return r;};
  Org.build=function(...a){const r=ob0.apply(this,a);if(this.on) for(const v of this.views.values()) deco(v);return r;};
  Viewer.refresh=function(p){const r=vr0.call(this,p),v=Org.on&&Org.views.get(p.id);if(v) deco(v);return r;};
}
/* The watermark on a picture of the page as shown: ocrShown's canvas t (the unturned drawing W×H at S pixels a point,
   turned by R). Not in ocrShown itself, which OCR reads. */
WM.drawOn=async function(t,p,S,R,W,H){
  const w=App.wm;
  if(!this.on(App.pages.indexOf(p))) return;
  const d=dispSize(p),n=dispToNative(p,d.w/2,d.h/2),x0=n.x*S,y0=n.y*S,x=t.getContext('2d');
  const [cx,cy]=R===90?[H-y0,x0]:R===180?[W-x0,H-y0]:R===270?[y0,W-x0]:[x0,y0];
  let draw;
  if(w.kind==='image'){
    const B=this.imgBox(w,p);
    if(!B?.a?.url) return;
    const im=new Image();im.src=B.a.url;await im.decode();/* an <img> keeps a photo's EXIF orientation, as on screen */
    draw=()=>x.drawImage(im,-B.w*S/2,-B.h*S/2,B.w*S,B.h*S);
  }else{
    const txt=w.text||'',F=this.fam(w),sz=this.textSize(w,p)*S,font=`${w.bold?700:400} ${sz}px ${F.css}`;
    if(!txt.trim()) return;
    try{await document.fonts.load(font,txt);}catch(e){}
    draw=()=>{x.font=font;x.fillStyle=w.color||'#666666';x.textAlign='center';x.textBaseline='alphabetic';x.fillText(txt,0,(F.A-F.D)/2*sz);};
  }
  x.save();
  x.globalAlpha=clamp(+w.opacity||0.25,0.02,1);
  if(w.mode!=='above') x.globalCompositeOperation='multiply';/* behind the content, as on screen */
  x.translate(cx,cy);x.rotate(-(+w.rot||0)*Math.PI/180);
  draw();
  x.restore();
};
