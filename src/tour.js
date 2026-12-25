
/* ===== Stage 7 part 4: the tour =====
   A tutorial document, one page per group of tools, written by pdf-lib in the page: real text in the standard fonts, real
   form fields, a sticky note, a picture, an upside-down page and a tilted scan drawn on a canvas. It's opened like any PDF
   and kept in the library like any document (its id in Prefs tourId). The home page's Take a tour tile opens it (making
   it the first time); Reset tour in its menus brings a fresh copy. On a first visit (Prefs tourSeen) a doodled arrow
   points at the tile (user request). */
/* ===== Tour text (pure, unit-tested) ===== */
/* lines no wider than max, by a measure of a string's width; a word longer than a line gets one of its own */
function wrapLines(text,measure,max){
  const out=[];
  for(const para of String(text).split('\n')){
    let line='';
    for(const w of para.split(/\s+/).filter(Boolean)){
      const t=line?line+' '+w:w;
      if(!line||measure(t)<=max) line=t;
      else{out.push(line);line=w;}
    }
    out.push(line);
  }
  return out;
}
/* what the standard fonts (WinAnsi) can write */
const tourText=s=>String(s).replace(/[^\x20-\x7e\xa0-\xff\u2018\u2019\u201c\u201d\u2022\u2013\u2014\u2026]/g,'');
const TOUR_PAGES=[
  {t:'Welcome to Folio',i:'Folio edits, signs and organizes PDFs right in your browser, and it’s completely free: no account, no subscription, no ads. Your files never leave this device.',cover:true},
  {t:'View',c:'move around, zoom and find words',i:'Move around the document, zoom in and out, and find words.',p:'view',s:[
    'Scroll, or press Page Down and Page Up, to go from page to page. The sidebar on the left shows every page: click one to jump there.',
    'Hold Ctrl and turn the mouse wheel to zoom where the pointer is. Fit width, Fit page and Actual size are in the strip above the page.',
    'Press Ctrl+F and search for pelican. Folio finds every one in this tour, on several pages; press Enter to go from one to the next.',
    'Press H for the Hand tool and drag the page around, then V to go back to Select.',
    'Choose Properties in the strip to see this document’s title, author and page size.']},
  {t:'Annotate',c:'highlights, notes, shapes, stamps and measuring',i:'Mark up a page. Comments are saved as real PDF annotations, so other PDF apps show them too.',p:'annotate',s:[
    'Choose Highlight and drag across the sentence below. Underline and Strikethrough work the same way.',
    'Choose Note (N), click beside the sentence and write something. Replies go in the note’s pop-up.',
    'Choose Rectangle (R) and draw around the star, or Arrow (A) to point at it. Rectangle, Ellipse, Line and Arrow share a button; the small arrow beside it lists the others.',
    'Draw a rectangle over the sentence, pick a light Fill (yellow) in the bar above it, then press Ctrl+Shift+[ (Send to back): it goes behind the text and becomes part of the page.',
    'Choose Pen (P) and scribble beside the star. Click the Pen again, or press P again, to change its color, thickness and opacity; Rectangle, Line, Arrow and Highlight open their options the same way.',
    'Press E for the Eraser and rub out part of your scribble. In its options, Whole stroke removes a stroke in one touch, and [ and ] change its size. It erases Chrome’s and Opera’s pen ink too.',
    'Press M for Stamp and place an Approved stamp anywhere on the page.',
    'Open the Comments panel: it lists the comments you added, and the note this page came with.',
    'Choose Distance (D) and measure something: ends snap to lines and corners (hold Ctrl to place freely). For the scale, open the small arrow beside Distance, choose Scale, then Draw a known length on the 10 m line.',
    'In Select, click your measurement and drag a corner dot (Shift keeps 45 degrees); in Properties, Set the scale from this measurement.']},
  {t:'Edit',c:'change the text and pictures on the page',i:'Change the text and pictures that make up the page itself.',p:'edit',s:[
    'Choose Edit text (E), click the sentence with the typo below, and fix it: editer should be editor.',
    'Choose Add text (T), click anywhere and write something new. Find (Ctrl+F) finds the text you add and the words of your edits, but not the text an edit replaced.',
    'Type an emoji in your text (on Windows press the Windows key and the period): it’s kept, looking the same, when you download.',
    'Folio matches the font of the line you edit. To see the five closest fonts, choose More fonts… in the Font menu while editing. Where the browser allows it, Search installed fonts… compares the fonts on your computer too.',
    'Press Escape to finish the text, then V for Select and Ctrl+C. Point somewhere else on the page and press Ctrl+V: the copy lands at the pointer. Ctrl+Shift+V puts a copy right over the original instead.',
    'Choose Add text (T) again, type $x^2$ and press Escape: Folio typesets it as math. The first formula loads MathJax.',
    'Choose Whiteout (W) and drag over the DRAFT label to hide it.',
    'Choose Edit image, then move, resize or rotate the picture. Crop it from the panel on the right.',
    'With the picture taken out by Edit image, choose Add text (T), write BEHIND on it, press Escape, then V for Select. Now press Ctrl+Shift+[ (Send to back) to slide the text behind the picture. Ctrl+Shift+] brings it forward again.',
    'Add a watermark, or a header and footer with page numbers, from the strip above the page.']},
  {t:'Sign',c:'fill in forms and sign them',i:'Fill in forms and sign them. Your signatures are kept on this device for next time.',p:'sign',s:[
    'Click the Name field and type your name, then press Tab to move to the next field. An emoji or any script typed into a field is kept as it looks when you download.',
    'Tick the box, and choose a color from the list.',
    'Choose Signature: draw it, type it, or upload a picture of it. Then click the signature line to place it.',
    'Choose Date to place today’s date, or a check mark or a cross for paper forms.']},
  {t:'Forms',c:'make forms that others can fill in',i:'Turn any page into a form people can fill in, in Folio or any PDF app.',p:'forms',s:[
    'Choose Text field (T) and drag a box over the line after Company.',
    'Add a Checkbox (C) on the square by Send me updates, and a Dropdown (D) after Size.',
    'With a field selected, name it, mark it required or give it a default in the panel on the right.',
    'Press Fill in to try your form, then download it: the fields keep working in other PDF apps.']},
  {t:'Organize',c:'reorder, rotate, insert and split pages',i:'Put pages in order, turn them the right way up, and add or remove them.',p:'organize',s:[
    'Open Organize to see every page at once. The slider makes the thumbnails bigger or smaller.',
    'The next page is upside down. Click it and press R twice to turn it the right way up.',
    'Drag a page to move it. Select several with Shift or Ctrl and drag them together.',
    'Select a page and press Ctrl+C, then Ctrl+V: the copy lands after it. To send pages to another open document, right-click them and choose Copy to document…',
    'Insert blank pages, another PDF or images. Extract makes a new PDF of the pages you select; Split cuts the document into parts.']},
  {t:'Turn me the right way up',flip:true},
  {t:'Redact',c:'remove private information for good',i:'Remove private information for good. A black box on top isn’t enough: redaction deletes the text and pictures underneath.',p:'redact',s:[
    'Choose Mark text and drag over the card number below.',
    'Choose Mark area and drag a box around the whole signature.',
    'Press Ctrl+F, type the whole number beside Phone, brackets included, then choose Mark it for redaction. Only what you search for is marked, not the rest of a number.',
    'Choose Apply redactions. When you download the document, the text and pictures you marked are gone from the file, not just hidden.',
    'Remove hidden info clears the document’s properties and other things people might not notice.']},
  {t:'OCR',c:'turn scans into text',i:'Turn a scan into text you can select, copy and search.',p:'ocr',s:[
    'The letter below is a picture: try selecting its words. You can’t, yet.',
    'Open OCR, choose Recognize text and leave This page picked, then choose Recognize. The first time, Folio downloads the English language data.',
    'Now select and copy the words, or press Ctrl+F: the pelican in the letter can be found too.',
    'Straighten pages levels scans that went in at an angle, like this one. Check doubtful words shows the words OCR wasn’t sure of.']},
  {t:'Export',c:'download, export, and find your work again',i:'Take your work out of Folio, and find it again later.',p:'export',s:[
    'Press Ctrl+E to download this document as a PDF, with everything you changed in it. Downloads are free, and nothing is added to them.',
    'The arrow beside Download PDF in Export opens Download options: shrink the pictures to make the file smaller, and check its size first (Ctrl+Shift+E).',
    'Download options can also flatten pages to images: each page of the downloaded file becomes one picture.',
    'In Export, save pages as PNG or JPEG pictures, the text as a .txt file, or every picture as a zip.',
    'Click the Folio logo for the home page. Everything you open is kept in this browser; pin what you use often.',
    'Open Settings (Ctrl+,) to choose how long documents are kept, the colors, your name for comments and more.',
    'Press ? at any time for the keyboard shortcuts.']}
];
/* ===== end of tour text ===== */
/* a picture drawn on a canvas, as PNG or JPEG bytes */
async function tourCanvas(cw,ch,draw,type,q){
  const c=document.createElement('canvas');c.width=cw;c.height=ch;
  draw(c.getContext('2d'),cw,ch);
  const b=await new Promise(r=>c.toBlob(r,type,q));
  return new Uint8Array(await b.arrayBuffer());
}
const tourPicture=()=>tourCanvas(400,250,(g,w,hh)=>{
  const sky=g.createLinearGradient(0,0,0,hh);sky.addColorStop(0,'#CFE0FF');sky.addColorStop(1,'#F4F8FF');g.fillStyle=sky;g.fillRect(0,0,w,hh);
  g.fillStyle='#F5B83D';g.beginPath();g.arc(300,72,34,0,Math.PI*2);g.fill();
  g.fillStyle='#4BA66A';g.beginPath();g.moveTo(0,190);g.quadraticCurveTo(120,110,240,180);g.quadraticCurveTo(320,222,400,168);g.lineTo(400,250);g.lineTo(0,250);g.fill();
  g.fillStyle='#2F7F4A';g.beginPath();g.moveTo(0,222);g.quadraticCurveTo(170,168,400,232);g.lineTo(400,250);g.lineTo(0,250);g.fill();
},'image/png');
const tourScan=()=>tourCanvas(1275,900,(g,w,hh)=>{
  g.fillStyle='#F6F4EE';g.fillRect(0,0,w,hh);
  let s=7;const rnd=()=>(s=(s*16807)%2147483647)/2147483647;
  for(let i=0;i<2600;i++){g.fillStyle=`rgba(80,70,50,${(rnd()*0.12).toFixed(3)})`;g.fillRect(rnd()*w,rnd()*hh,1+rnd()*2,1+rnd()*2);}
  g.save();g.translate(w/2,hh/2);g.rotate(2.5*Math.PI/180);g.translate(-w/2,-hh/2);
  g.fillStyle='#1E1E1E';g.font='34px Georgia, "Times New Roman", serif';
  ['Hello from the scanner!','','This letter went through a scanner at a slight angle.','Folio can read it: OCR turns the picture into words','you can select, copy and search.','','Somewhere in this letter there is a pelican.','Once the text is recognized, press Ctrl+F to find it.','Then try Straighten pages to level the scan.','','Best wishes,','The Folio tour'].forEach((t,i)=>g.fillText(t,110,120+i*58));
  g.restore();
},'image/jpeg',0.86);
/* the Redact page's practice signature: a picture, so a box over it takes it out of the file (lines the page draws are only hidden). In points, the
   curve's own bounds plus its stroke (x from -1 to 113, y from 1.25 to 23.45, y down), five pixels to the point */
const TOUR_SIGN={d:'M0 20 C 10 0, 18 34, 30 14 S 44 2, 52 20 C 58 30, 66 4, 80 12 S 100 26, 112 8',x:-1,y:1.25,w:114,h:22.2};
const tourSignature=()=>tourCanvas(TOUR_SIGN.w*5,TOUR_SIGN.h*5,g=>{
  g.scale(5,5);g.translate(-TOUR_SIGN.x,-TOUR_SIGN.y);g.strokeStyle='rgb(26,38,107)';g.lineWidth=1.6;g.stroke(new Path2D(TOUR_SIGN.d));
},'image/png');
/* the Annotate page's practice box height; the scale line sits 14 pt above the box's bottom edge, and smoke.js's ER_BOXGAP (14+9) assumes that gap when it checks the box ends above the footer */
const TOUR_ANNO_BOX=170;
/* the practice box under a page's steps */
function tourBox(c,bh,label='Practice'){
  const {pg,C,F,M,W}=c,top=c.y,x=M,w=W-2*M;
  pg.drawRectangle({x,y:top-bh,width:w,height:bh,color:C.soft,borderColor:C.line,borderWidth:1});
  if(label) pg.drawText(label,{x:x+14,y:top-22,size:9,font:F.b,color:C.acc});
  c.y=top-bh-14;
  return {x,top,w,h:bh};
}
const starPath=(R,r)=>Array.from({length:10},(_,i)=>{const a=-Math.PI/2+i*Math.PI/5,d=i%2?r:R;return `${i?'L':'M'}${(R+d*Math.cos(a)).toFixed(1)} ${(R+d*Math.sin(a)).toFixed(1)}`;}).join(' ')+' Z';
const TOUR_PRACTICE={
  view(c){const b=tourBox(c,84);c.pg.drawText('Here is a pelican. More are hiding further on, one of them in a scan.',{x:b.x+14,y:b.top-52,size:13,font:c.F.r,color:c.C.ink});},
  annotate(c){
    const {pg,F,C,L}=c,b=tourBox(c,TOUR_ANNO_BOX),x=b.x+14;
    pg.drawText('Highlight this sentence: the quick brown fox jumps over the lazy dog.',{x,y:b.top-50,size:12,font:F.r,color:C.ink});
    pg.drawSvgPath(starPath(26,11),{x:x+36,y:b.top-70,color:L.rgb(.96,.73,.18),borderColor:L.rgb(.78,.53,.04),borderWidth:1});
    const ly=b.top-(TOUR_ANNO_BOX-14);/* the line sits 14 pt above the box's bottom edge */
    pg.drawLine({start:{x,y:ly},end:{x:x+240,y:ly},thickness:1.5,color:C.ink});
    for(const e of [x,x+240]) pg.drawLine({start:{x:e,y:ly-6},end:{x:e,y:ly+6},thickness:1.5,color:C.ink});
    pg.drawText('10 m',{x:x+108,y:ly+9,size:10,font:F.b,color:C.ink2});
    const ctx=c.doc.context,r=[b.x+b.w-40,b.top-46,b.x+b.w-20,b.top-26];
    /* an appearance stream, drawn as Folio draws its own saved notes (save.js): PDF.js shows a note without one only in its annotation layer, which Folio doesn't use */
    const k=(r[2]-r[0])/NOTE,ap=ctx.register(ctx.flateStream(`q
${nf(k)} 0 0 ${nf(-k)} ${nf(r[0])} ${nf(r[3])} cm
${pdfFill('#FFD133')}${svgPathOps(NOTE_D[0])}f
q 0.45 G 0.9 w 1 j
${svgPathOps(NOTE_D[0])}S Q
q 0.35 G 1.1 w 1 J
${svgPathOps(NOTE_D[1])}S Q
Q
`,{Type:'XObject',Subtype:'Form',BBox:r}));
    const note=ctx.obj({Type:'Annot',Subtype:'Text',Rect:r,AP:{N:ap},Contents:L.PDFHexString.fromText('Notes like this one came with the file. The Comments panel lists them, and you can delete them there.'),T:L.PDFHexString.fromText('Folio'),Name:'Comment',C:[1,.82,.2],F:4,M:L.PDFString.fromDate(new Date())});
    pg.node.addAnnot(ctx.register(note));
  },
  edit(c){
    const {pg,F,C}=c,b=tourBox(c,200),x=b.x+14;
    pg.drawText('Folio is a friendly PDF editer.',{x,y:b.top-52,size:14,font:F.r,color:C.ink});
    pg.drawRectangle({x,y:b.top-100,width:78,height:26,borderColor:C.red,borderWidth:1.5});
    pg.drawText('DRAFT',{x:x+16,y:b.top-92,size:13,font:F.b,color:C.red});
    pg.drawImage(c.imgs.pic,{x:x+268,y:b.top-188,width:200,height:125});
  },
  sign(c){
    const {pg,F,C,form}=c,b=tourBox(c,232),x=b.x+14,lx=x+110,fx={borderColor:C.line,borderWidth:1,backgroundColor:C.white};
    const row=(label,yy)=>pg.drawText(label,{x,y:yy+6,size:11,font:F.r,color:C.ink2});
    let yy=b.top-62;
    row('Name',yy);form.createTextField('tour.name').addToPage(pg,{x:lx,y:yy,width:230,height:22,...fx});
    yy-=34;row('Email',yy);form.createTextField('tour.email').addToPage(pg,{x:lx,y:yy,width:230,height:22,...fx});
    yy-=34;row('Favorite color',yy);const dd=form.createDropdown('tour.color');dd.addOptions(['Blue','Green','Orange','Purple']);dd.addToPage(pg,{x:lx,y:yy,width:140,height:22,...fx});
    yy-=32;form.createCheckBox('tour.agree').addToPage(pg,{x,y:yy+2,width:14,height:14,borderColor:C.ink2,borderWidth:1,backgroundColor:C.white});
    pg.drawText('I’ll try everything on this page',{x:x+22,y:yy+5,size:11,font:F.r,color:C.ink});
    yy-=44;
    pg.drawLine({start:{x,y:yy},end:{x:x+220,y:yy},thickness:1,color:C.ink2});pg.drawText('Signature',{x,y:yy-14,size:9,font:F.r,color:C.ink3});
    pg.drawLine({start:{x:x+260,y:yy},end:{x:x+400,y:yy},thickness:1,color:C.ink2});pg.drawText('Date',{x:x+260,y:yy-14,size:9,font:F.r,color:C.ink3});
  },
  forms(c){
    const {pg,F,C}=c,b=tourBox(c,170),x=b.x+14;let yy=b.top-62;
    pg.drawText('Company',{x,y:yy+6,size:11,font:F.r,color:C.ink2});pg.drawLine({start:{x:x+110,y:yy+2},end:{x:x+340,y:yy+2},thickness:1,color:C.ink3});
    yy-=36;pg.drawRectangle({x,y:yy+2,width:13,height:13,borderColor:C.ink2,borderWidth:1});pg.drawText('Send me updates',{x:x+22,y:yy+5,size:11,font:F.r,color:C.ink});
    yy-=36;pg.drawText('Size',{x,y:yy+6,size:11,font:F.r,color:C.ink2});pg.drawLine({start:{x:x+110,y:yy+2},end:{x:x+250,y:yy+2},thickness:1,color:C.ink3});
    pg.drawText('Small, Medium or Large',{x:x+260,y:yy+6,size:9,font:F.i,color:C.ink3});
  },
  organize(c){
    const {pg,F,C}=c,b=tourBox(c,124),x=b.x+14;
    pg.drawText('Pages can be dragged in the sidebar too, without opening Organize.',{x,y:b.top-50,size:11,font:F.r,color:C.ink});
    [1,2,3].forEach((k,i)=>{const px=x+i*52;pg.drawRectangle({x:px,y:b.top-112,width:38,height:48,color:C.white,borderColor:C.line,borderWidth:1});pg.drawText(String(k),{x:px+15,y:b.top-93,size:12,font:F.b,color:i===2?C.acc:C.ink2});});
  },
  redact(c){
    const {pg,F,C}=c,b=tourBox(c,196),x=b.x+14;let yy=b.top-52;
    for(const [k,v] of [['Account holder','Jordan Avery'],['Card number','4000 1234 5678 9010'],['Phone','(555) 014-2297'],['Office','(555) 018-6630']]){pg.drawText(k,{x,y:yy,size:11,font:F.r,color:C.ink2});pg.drawText(v,{x:x+120,y:yy,size:11,font:F.b,color:C.ink});yy-=24;}
    pg.drawImage(c.imgs.sign,{x:x+120+TOUR_SIGN.x,y:yy-2-TOUR_SIGN.y-TOUR_SIGN.h,width:TOUR_SIGN.w,height:TOUR_SIGN.h});
    pg.drawText('Signature',{x,y:yy-18,size:11,font:F.r,color:C.ink2});
  },
  ocr(c){const im=c.imgs.scan,w=c.W-2*c.M,hh=w*im.height/im.width,top=c.y-4;c.pg.drawImage(im,{x:c.M,y:top-hh,width:w,height:hh});c.y=top-hh;},
  export(c){const b=tourBox(c,84,'');c.pg.drawText('That’s the tour. Enjoy Folio: it’s free, always.',{x:b.x+16,y:b.top-50,size:18,font:c.F.b,color:c.C.acc});}
};
const Tour={
  name:'Folio tour.pdf',
  async build(){
    const L=await pdfLib(),{PDFDocument,StandardFonts,rgb,degrees}=L;
    const doc=await PDFDocument.create(),form=doc.getForm();
    doc.setTitle('Folio tour');doc.setAuthor('Folio');doc.setSubject('A tour of Folio, one page per group of tools');doc.setCreator('Folio');doc.setProducer('Folio');
    const F={r:await doc.embedFont(StandardFonts.Helvetica),b:await doc.embedFont(StandardFonts.HelveticaBold),i:await doc.embedFont(StandardFonts.HelveticaOblique)};
    const C={ink:rgb(.118,.141,.188),ink2:rgb(.337,.376,.447),ink3:rgb(.53,.56,.62),acc:rgb(.18,.357,.847),line:rgb(.84,.86,.89),soft:rgb(.953,.961,.976),red:rgb(.76,.22,.18),white:rgb(1,1,1)};
    const W=612,H=792,M=56,N=TOUR_PAGES.length;
    const imgs={pic:await doc.embedPng(await tourPicture()),scan:await doc.embedJpg(await tourScan()),sign:await doc.embedPng(await tourSignature())};
    for(let n=0;n<N;n++){
      const P=TOUR_PAGES[n],pg=doc.addPage([W,H]),c={doc,pg,F,C,M,W,H,form,imgs,L,y:H-M};
      const T=(s,o={})=>{const f=F[o.f||'r'],sz=o.size||11,lh=o.lh||sz*1.45,x=o.x??M,max=o.max??(W-M-x);for(const l of wrapLines(tourText(s),t=>f.widthOfTextAtSize(t,sz),max)){pg.drawText(l,{x,y:c.y-sz,size:sz,font:f,color:o.color||C.ink});c.y-=lh;}c.y-=o.after??0;};
      const mid=(s,yy,f,sz,col)=>{s=tourText(s);pg.drawText(s,{x:(W-F[f].widthOfTextAtSize(s,sz))/2,y:yy,size:sz,font:F[f],color:col});};
      pg.drawRectangle({x:0,y:H-6,width:W,height:6,color:C.acc});
      pg.drawText('Folio tour',{x:M,y:30,size:8,font:F.b,color:C.ink3});
      pg.drawText(String(n+1),{x:W-M-F.r.widthOfTextAtSize(String(n+1),8),y:30,size:8,font:F.r,color:C.ink3});
      if(P.flip){
        pg.setRotation(degrees(180));
        mid(P.t,H/2+40,'b',30,C.ink);mid('Open Organize, click this page and press R twice.',H/2,'r',13,C.ink2);mid('Here is another pelican.',H/2-28,'i',13,C.ink2);
        continue;
      }
      T(`Folio tour  ·  ${n+1} of ${N}`,{size:9,color:C.acc,f:'b',after:12});
      T(P.t,{size:26,f:'b',lh:32,after:4});
      T(P.i,{size:12,color:C.ink2,after:18});
      if(P.cover){
        const top=c.y,bh=74;
        pg.drawRectangle({x:M,y:top-bh,width:W-2*M,height:bh,color:rgb(.914,.937,.992),borderColor:C.acc,borderWidth:1});
        c.y=top-14;T('Completely free',{x:M+16,size:13,f:'b',color:C.acc,after:2});
        T('Every tool in this tour is free to use: no trial, no sign-up, no ads, and no limits on how many documents you open or download. Nothing is ever added to your files.',{x:M+16,max:W-2*M-32});
        c.y=top-bh-20;
        T('How this tour works',{size:13,f:'b',after:4});
        T('Each page covers one group of tools from the rail on the left, with a few things to try right on the page. This copy of the tour is yours to change. To start over, go to the home page (click the Folio logo) and choose Reset tour in this document’s menu.',{after:16});
        T('On these pages',{size:13,f:'b',after:6});
        TOUR_PAGES.forEach((q,k)=>{if(!q.c) return;pg.drawText(String(k+1),{x:M,y:c.y-11,size:11,font:F.b,color:C.acc});T(`${q.t}: ${q.c}`,{x:M+24,after:2});});
        c.y-=14;
        T('Good to know',{size:13,f:'b',after:6});
        for(const s of ['Press ? at any time for the keyboard shortcuts.','Folio keeps what you open in this browser as you work, so it’s on the home page when you come back.','Everything happens on this device: nothing you open is uploaded.']){pg.drawText('•',{x:M+4,y:c.y-11,size:11,font:F.r,color:C.acc});T(s,{x:M+20,after:3});}
      }
      if(P.s){
        T('Try it',{size:12,f:'b',after:6});
        P.s.forEach((s,k)=>{pg.drawText(String(k+1),{x:M,y:c.y-11,size:11,font:F.b,color:C.acc});T(s,{x:M+20,after:5});});
        c.y-=10;
      }
      if(P.p) TOUR_PRACTICE[P.p](c);
    }
    form.updateFieldAppearances(F.r);
    return await doc.save();
  },
  /* the tour as it is (opened, or brought to the front), or a new one */
  async open(){
    const id=Prefs.get('tourId','');
    let rec=null;
    if(id){try{rec=await LibDB.tx(['docs'],'readonly',S=>S.docs.get(id));}catch(e){}}
    if(id&&(rec||Docs.has(id))) return Lib.open(id);
    return this.fresh();
  },
  async fresh(){
    let bytes;
    Busy.start('Making the tour');
    try{bytes=await this.build();}catch(e){toast('The tour couldn’t be made: '+(e?.message||e),{kind:'err'});return false;}
    finally{Busy.end();}
    const ok=await openPdf(new File([bytes],this.name,{type:'application/pdf'}));
    if(ok&&App.docName===this.name) Prefs.set('tourId',App.docId);
    return ok;
  },
  async reset(){
    if(!(await Dialog.confirm('Reset the tour?','The tour goes back to a fresh copy, and what you changed in it is lost.','Reset tour'))) return;
    const id=Prefs.get('tourId','');
    if(id&&Docs.has(id)){await Docs.close(id,true);if(Docs.has(id)) return;}
    try{if(id) await Lib.remove(id);}catch(e){}
    Prefs.set('tourId','');
    await this.fresh();
  },
  /* Reset tour, in the tour's own menus */
  items(id){return id&&id===Prefs.get('tourId','')?[{label:'Reset tour',icon:'undo',run:()=>this.reset()}]:[];}
};
Actions.add({id:'tour',label:'Take a tour',run:()=>Tour.open()});
/* the doodle shows until something is opened */
bus.on('doc',()=>{if(App.pages.length&&!Prefs.get('tourSeen',false)) Prefs.set('tourSeen',true);});
{const c0=Home.chrome;Home.chrome=function(){c0.call(this);$('#welcome')?.classList.toggle('tour-new',!Prefs.get('tourSeen',false));};}
