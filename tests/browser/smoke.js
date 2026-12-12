/* Comment tools and existing edit flows, end to end. Add checks for each new part. */
const path=require('path'),fs=require('fs'),os=require('os');
const E=require(path.join(__dirname,'..','testenv'));
const PW=require(path.join(E.HERE,'node_modules','playwright')),{chromium}=PW;
/* the browser under test (FOLIO_BROWSER: chromium, the default, firefox or webkit); what needs Chromium (page.pdf(), forced dark, the clipboard grant) checks CHROMIUM and is named in the final 'skipped:' line when it doesn't run */
const BN=E.BROWSER,CHROMIUM=BN==='chromium';
/* Python without a shell (S-infra-36): PYX([script or '-c', code, args...]) gives the output as a string */
const PYX=(a,o)=>E.py(a,o);
/* screenshots only with SHOTS=1, into SHOTS_DIR (default tests/.cache/shots in the main checkout) (S-infra-39) */
const SHOTS_DIR=process.env.SHOTS_DIR||path.join(E.commonRoot(),'tests','.cache','shots');/* survives the run; git-ignored */
if(process.env.SHOTS) console.log('screenshots go to',SHOTS_DIR);
const SHOT=async(pg,name,o={})=>{if(!process.env.SHOTS) return;fs.mkdirSync(SHOTS_DIR,{recursive:true});await pg.screenshot({path:path.join(SHOTS_DIR,name),...o});};
const HP=process.env.FOLIO_HTTP_PORT||'8765';
let pass=0,fail=0,known=0;const skips=[];/* sections that could not run here, named in the final line */
const KNOWN=JSON.parse(fs.readFileSync(path.join(__dirname,'..','known-failures.json'),'utf8'));
/* the PDF.js the page runs: '3' is the real 3.11.174 build, '5' the stand-in (FOLIO_PDFJS); a check that differs between them says why next to it */
const PDFJS3=E.PDFJS_MODE==='3';
const near=(a,b,t=1e-3)=>Math.abs(a-b)<=t;
/* a check listed in known-failures.json is reported as known; if it passes, the list is stale and that fails */
const ok=(n,c,g)=>{if(Object.prototype.hasOwnProperty.call(KNOWN,n)){if(c){fail++;console.log('FAIL (listed in known-failures.json as '+KNOWN[n]+', but passes now: remove it)',n);}else{known++;console.log('KNOWN',KNOWN[n],n);}return;}
  if(c) pass++;else{fail++;console.log('FAIL',n,g===undefined?'':JSON.stringify(g));}};
(async()=>{
  const b=await PW[BN].launch(BN==='firefox'&&E.FIREFOX?{executablePath:E.FIREFOX}:{}),pg=await b.newPage({viewport:{width:1400,height:900}}),errs=[];
  pg.on('pageerror',e=>errs.push(e.message));
  const ev=(f,a)=>pg.evaluate(f,a),wait=ms=>pg.waitForTimeout(ms),K=k=>pg.keyboard.press(k);
  /* a tool of the strip by id: its own button, or its split button's menu (Shapes, Measure) */
  const SPLIT_LABEL={rect:'Rectangle',ellipse:'Ellipse',line:'Line',arrow:'Arrow',mdist:'Distance',mperim:'Perimeter',marea:'Area',mscale:'Scale'};
  const pickTool=async(pp,id)=>{const own=await pp.$(`#strip [data-tool="${id}"]`);if(own){await own.click();return;}
    await pp.click(`#strip .split[data-members~="${id}"] .arrow`);await pp.click(`.menu button:has(>span:text-is("${SPLIT_LABEL[id]}"))`);};
  await pg.goto('http://127.0.0.1:'+HP+'/index.html');await pg.waitForFunction(()=>window.__f);
  /* @@part-head-end (run.mjs cuts FOLIO_PART runs here: keep the lines above as the shared head) */
  const [fc]=await Promise.all([pg.waitForEvent('filechooser'),pg.click('#hmain .tile[data-act="open"]')]);
  await fc.setFiles(path.join(process.argv[2],'test.pdf'));
  await pg.waitForFunction(()=>__f.App.pages.length===2);
  await pg.waitForFunction(()=>document.querySelector('#pages .pw .textLayer span'),null,{timeout:15000});
  await pg.click('#desk',{position:{x:5,y:5}});await K('Control+0');await wait(600);
  const pr=await ev(()=>{const r=__f.Viewer.views.get(__f.App.pages[0].id).wrap.getBoundingClientRect();return {l:r.left,t:r.top,w:r.width,h:r.height};});
  const at=(fx,fy)=>[pr.l+pr.w*fx,pr.t+pr.h*fy];
  const line=t=>ev(async t=>{const p=__f.App.pages[0],m=await __f.TextModel.get(p),r=__f.Viewer.views.get(p.id).wrap.getBoundingClientRect(),z=__f.App.z,l=m.lines.find(l=>l.text.startsWith(t));
    return {x0:r.left+l.ux0*z,x1:r.left+l.ux1*z,y:r.top+(l.uy-0.3*l.size)*z};},t);
  const drag=async(a,c,steps=8)=>{await pg.mouse.move(...a);await pg.mouse.down();await pg.mouse.move(...c,{steps});await pg.mouse.up();await wait(120);};
  const objs=()=>ev(()=>__f.App.pages[0].objs.map(o=>({type:o.type,kind:o.kind,sel:o.sel,q:o.q?.length,txt:o.ann?.txt,re:o.ann?.re?.length,paths:o.paths?.length,a1:o.a1,bd:o.bd})));
  const last=async()=>(await objs()).at(-1);

  /* the mode is real: the page runs the PDF.js build the run asked for, with Folio's own loader (3.11.174 in mode 3) */
  const PJV=await ev(()=>({v:pdfjsLib.version,w:pdfjsLib.GlobalWorkerOptions.workerSrc}));
  ok('the page runs the PDF.js build of the run’s mode (3.11.174 with its own worker file in mode 3, 5.x in mode 5)',PDFJS3?PJV.v==='3.11.174'&&/pdf\.worker\.min\.js$/.test(PJV.w):/^5\./.test(PJV.v),PJV);
  /* ...and a real background worker runs: PDF.js falls back to a main-thread fake worker without a word when new Worker fails (a wrong MIME type, a bad address) */
  const PJW=await ev(()=>__f.pdfWorker().promise.then(()=>__f.pdfWorker().port instanceof Worker));
  /* the public port is the Worker on the real path and a LoopbackPort on the fake-worker path, in both builds (3.11's _webWorker is a private field in PDF.js 5, so it says nothing there) */
  ok('PDF.js runs its worker in the background, not the main-thread fallback (the worker file is served and starts)',PJW===true&&(!PDFJS3||PJV.w==='./pdf.worker.min.js'),[PJW,PJV.w]);
  await pg.click('#rail [data-group="comment"]');
  ok('comment tools in the strip (Shapes and Measure are split buttons)',(await pg.$$eval('#strip [data-tool]',b=>b.length))===12);
  const L2=await line('Revenue grew');
  await pg.click('#strip [data-tool="highlight"]');
  await drag([L2.x0+(L2.x1-L2.x0)*0.13,L2.y],[L2.x0+(L2.x1-L2.x0)*0.4,L2.y]);
  let o=await last();ok('highlight snaps to characters',o.kind==='hl'&&/^grew twelve/.test(o.sel)&&o.q===1,o);
  await K('u');await drag([L2.x0+1,L2.y],[L2.x0+(L2.x1-L2.x0)*0.5,L2.y+21]);
  o=await last();ok('underline across two lines',o.kind==='ul'&&o.q===2,o);
  await K('k');await drag(at(0.6,0.6),at(0.75,0.65),5);
  o=await last();ok('area highlight off text',o.kind==='hl'&&o.q===1&&o.sel==='',o);
  await K('n');await pg.mouse.click(...at(0.8,0.3));
  ok('new note opens its comment',await ev(()=>!!__f.CmPop.cur&&document.activeElement===__f.CmPop.cur.ta));
  await pg.keyboard.type('Check this paragraph.');await K('Escape');
  o=(await objs()).find(x=>x.type==='note');ok('note keeps its text',o?.txt==='Check this paragraph.',o);
  const n0=(await objs()).length,u0=await ev(()=>__f.History.undo.length);
  await K('n');await pg.mouse.click(...at(0.85,0.5));await pg.mouse.click(...at(0.3,0.85));await wait(100);
  ok('empty new note disappears with its undo step',(await objs()).length===n0&&await ev(()=>__f.History.undo.length)===u0);
  await K('r');await drag(at(0.2,0.45),at(0.4,0.55),6);
  ok('rectangle selected with its style bar',await ev(()=>__f.Sel.objs()[0]?.shape==='rect'&&!!document.querySelector('#selo .so-bar [aria-label="Border color"]')));
  await pickTool(pg,'arrow');await drag(at(0.2,0.7),at(0.45,0.62),6);
  ok('arrow shows only its endpoint handles',await ev(()=>[...document.querySelectorAll('#selo .so-h')].filter(h=>!h.hidden).map(h=>h.dataset.h).join()==='e,w'));
  const E0=await ev(()=>__f.lineEnds(__f.Sel.objs()[0]).map(e=>[Math.round(e.x),Math.round(e.y)]));
  const eh=await ev(()=>{const r=document.querySelector('#selo .so-h[data-h="e"]').getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2];});
  await drag(eh,[eh[0]+40,eh[1]+60],5);
  const E1=await ev(()=>__f.lineEnds(__f.Sel.objs()[0]).map(e=>[Math.round(e.x),Math.round(e.y)]));
  ok('dragging the end handle moves only that end',E1[0]+''===E0[0]+''&&E1[1]+''!==E0[1]+'',[E0,E1]);
  await pg.click('#strip [data-tool="pen"]');
  for(const dy of [0,0.03]){const s=at(0.55,0.72+dy);await pg.mouse.move(...s);await pg.mouse.down();for(let i=1;i<=20;i++) await pg.mouse.move(s[0]+i*6,s[1]+Math.sin(i/3)*12);await pg.mouse.up();}
  o=(await objs()).filter(x=>x.type==='ink');ok('quick pen strokes join one drawing',o.length===1&&o[0].paths===2,o);
  await pg.click('#strip [data-tool="textbox"]');await pg.mouse.click(...at(0.6,0.85));await pg.keyboard.type('Reviewed by finance.');await K('Escape');
  o=(await objs()).find(x=>x.type==='text');ok('text box comment',o?.bd&&o.txt===''&&o.type==='text',o);
  await ev(()=>{__f.Layout.side(true);__f.setSideTab('comments');});
  await pg.waitForFunction(()=>__f.FileCm.state==='done',null,{timeout:10000});await wait(250);
  const items=await pg.$$eval('#tp-comments .cm-it',L=>L.map(x=>x.textContent));
  ok('comments list, including the file’s own note',items.length===9&&items.some(t=>t.includes('Please double-check')),items);
  await pg.click('#tp-comments .cm-it[data-o] >> nth=0');await wait(200);
  ok('clicking a listed comment selects it and opens it',await ev(()=>!!__f.CmPop.cur&&__f.Sel.ids.has(__f.CmPop.cur.o.id)));
  await ev(()=>{const n=__f.App.pages[0].objs.find(o=>o.type==='note');__f.CmPop.open(n,__f.App.pages[0]);});
  await pg.click('.cm-pop .cm-rin');await pg.keyboard.type('Agreed, fixing now.');await K('Enter');
  ok('reply saved',(await objs()).find(x=>x.type==='note')?.re===1);
  await wait(250);
  ok('the Comments panel shows the reply',await ev(()=>{const n=__f.App.pages[0].objs.find(o=>o.type==='note'),r=document.querySelector(`#tp-comments .cm-it[data-o="${n.id}"] .cm-r`);return !!r&&/Agreed, fixing now/.test(r.textContent)&&!/1 reply/.test(r.closest('.cm-it').textContent);}));
  await K('Escape');
  const L1=await line('Next quarter');
  await pg.click('#strip [data-tool="select"]');await drag([L1.x0+(L1.x1-L1.x0)*0.08,L1.y],[L1.x0+(L1.x1-L1.x0)*0.42,L1.y]);
  ok('quick bar over selected text',await ev(()=>!!__f.SelBar.el&&!__f.SelBar.el.hidden));
  await pg.click('.selbar [aria-label="Strikethrough"]');await wait(150);
  o=await last();ok('strikethrough from the text selection',o.kind==='so'&&/quarter we plan/.test(o.sel)&&await ev(()=>getSelection().isCollapsed),o);
  const hq=await ev(()=>{const p=__f.App.pages[0],h=p.objs.find(o=>o.kind==='hl'&&!o.sel),q=__f.Viewer.views.get(p.id).omap.get(h.id).querySelector('.q').getBoundingClientRect();return [q.left+4,q.top+q.height/2];});
  await pg.mouse.click(...hq);await wait(150);
  ok('selected highlight outlines its lines',await ev(()=>__f.Sel.objs()[0]?.kind==='hl'&&document.querySelectorAll('#selo .so-q').length===1));
  await pg.mouse.dblclick(...hq);await wait(150);await pg.keyboard.type('Confirm.');
  const dc=await ev(()=>({cur:__f.CmPop.cur?.o.kind,txt:__f.CmPop.cur?.o.ann.txt,act:document.activeElement?.className,tool:__f.App.tool,sel:__f.Sel.objs().map(o=>o.kind)}));
  ok('double-click opens the comment, typing goes into it',dc.txt==='Confirm.',dc);
  await K('Escape');const n1=(await objs()).length;await K('Delete');
  ok('Delete removes the selected comment',(await objs()).length===n1-1);
  await K('Control+z');ok('undo brings it back',(await objs()).length===n1);

  /* ----- Images already in the PDF ----- */
  const p2=await b.newPage({viewport:{width:1400,height:900}});
  p2.on('pageerror',e=>errs.push(e.message));
  const e2=(f,a)=>p2.evaluate(f,a);
  await p2.goto('http://127.0.0.1:'+HP+'/index.html');await p2.waitForFunction(()=>window.__f);
  const [fc2]=await Promise.all([p2.waitForEvent('filechooser'),p2.click('#hmain .tile[data-act="open"]')]);
  await fc2.setFiles(path.join(process.argv[2],'images.pdf'));
  await p2.waitForFunction(()=>__f.App.pages.length===1);
  await p2.click('#desk',{position:{x:5,y:5}});await p2.keyboard.press('Control+0');await p2.waitForTimeout(700);
  /* page point -> screen; pixel of the page canvas (or the "over" canvas) at a page point */
  const scr=(x,y)=>e2(([x,y])=>{const v=__f.Viewer.views.get(__f.App.pages[0].id),r=v.wrap.getBoundingClientRect(),z=__f.App.z;return [r.left+x*z,r.top+y*z];},[x,y]);
  const px=(x,y,over)=>e2(([x,y,over])=>{const v=__f.Viewer.views.get(__f.App.pages[0].id),c=over?v.layers.over?.firstChild:v.canvas;if(!c) return null;return [...c.getContext('2d').getImageData(Math.round(x*v.rs),Math.round(y*v.rs),1,1).data];},[x,y,!!over]);
  const settled=()=>p2.waitForFunction(()=>{const p=__f.App.pages[0],v=__f.Viewer.views.get(p.id);return v.canvas&&(v.hk||'')===__f.hidKey(p)&&!__f.Render.busy;},null,{timeout:10000}).then(()=>p2.waitForTimeout(150))
    .catch(async e=>{console.log('UNSETTLED',JSON.stringify(await e2(()=>{const p=__f.App.pages[0],v=__f.Viewer.views.get(p.id);return {hk:v.hk,want:__f.hidKey(p),busy:__f.Render.busy,q:__f.Render.q.size,canvas:!!v.canvas,visible:v.visible,needs:v.needs(),until:__f.Render.until-performance.now()};})));throw e;});
  const white=c=>c&&c[0]>235&&c[1]>235&&c[2]>235;
  await settled();
  ok('photo visible before editing',!white(await px(180,240)),await px(180,240));
  await p2.click('#rail [data-group="edit"]');await p2.keyboard.press('m');
  await p2.mouse.move(...await scr(180,240));await p2.waitForTimeout(250);
  ok('Edit image outlines the image under the pointer',await e2(()=>!document.querySelector('.ie-hov').hidden));
  await p2.mouse.click(...await scr(180,240));
  await p2.waitForFunction(()=>__f.Sel.objs()[0]?.from,null,{timeout:10000});await settled();
  const im=await e2(()=>{const o=__f.Sel.objs()[0],a=__f.App.assets.get(o.asset);return {x:o.x,y:o.y,w:o.w,h:o.h,rot:o.rot,tool:__f.App.tool,hid:__f.App.pages[0].hid?.length,note:a?.note,px:[a?.w,a?.h]};});
  ok('image becomes an object in its exact place',near(im.x,72,0.5)&&near(im.y,195,0.5)&&near(im.w,216,0.5)&&near(im.h,135,0.5)&&im.rot===0&&im.hid===1&&im.tool==='select'&&/Taken from the PDF/.test(im.note)&&im.px.join()==='160,100',im);
  ok('original left out of the page image',white(await px(180,240)),await px(180,240));
  const capA=await e2(()=>{const v=__f.Viewer.views.get(__f.App.pages[0].id),c=v.layers.over?.firstChild;if(!c) return -1;const s=v.rs,d=c.getContext('2d').getImageData(Math.round(84*s),Math.round(310*s),Math.round(200*s),Math.round(14*s)).data;let a=0;for(let i=3;i<d.length;i+=4) a=Math.max(a,d[i]);return a;});
  ok('caption printed over the photo stays above it',capA>200,capA);
  const at0=await scr(180,240);
  await p2.mouse.move(...at0);await p2.mouse.down();await p2.mouse.move(at0[0]+300,at0[1],{steps:6});await p2.mouse.up();await p2.waitForTimeout(150);
  const mv=await e2(()=>({x:__f.Sel.objs()[0]?.x,undo:__f.History.undo.map(s=>s.label).join('|'),sel:__f.Sel.ids.size,tool:__f.App.tool}));
  ok('moved image leaves its old spot empty',mv.x>200&&white(await px(180,240)),[mv,await px(180,240)]);
  await p2.keyboard.press('Control+z');await p2.keyboard.press('Control+z');await settled();
  ok('undo puts the original back',await e2(()=>!__f.App.pages[0].hid&&!__f.App.pages[0].objs.length)&&!white(await px(180,240)),await px(180,240));
  await p2.keyboard.press('Control+y');await settled();
  ok('redo takes it out again',await e2(()=>__f.App.pages[0].hid?.length===1)&&white(await px(180,240)));
  await p2.keyboard.press('Escape');await p2.keyboard.press('v');
  const rc=await scr(380+60*Math.cos(Math.PI/6)-40*Math.sin(Math.PI/6),792-300-(60*Math.sin(Math.PI/6)+40*Math.cos(Math.PI/6)));
  await p2.mouse.dblclick(...rc);
  await p2.waitForFunction(()=>__f.Sel.objs()[0]?.from&&__f.App.pages[0].hid?.length===2,null,{timeout:10000}).catch(()=>{});
  const ro=await e2(()=>{const o=__f.Sel.objs()[0];return o&&{rot:o.rot,w:o.w,h:o.h,flipV:!!o.flipV};});
  ok('double-click edits a rotated image, keeping its angle',ro&&near(ro.rot,330,0.1)&&near(ro.w,120,0.5)&&near(ro.h,80,0.5)&&!ro.flipV,ro);
  await e2(()=>{const p=__f.App.pages[0],o=__f.Sel.objs()[0];__f.Render.want(__f.Viewer.views.get(p.id));__f.restoreImage(o,p);});await settled();
  ok('restore original image',await e2(()=>__f.App.pages[0].hid?.length===1&&__f.App.pages[0].objs.length===1));
  await p2.keyboard.press('e');await p2.mouse.click(...rc);await p2.waitForTimeout(250);
  ok('Edit text on an image offers Edit image',await e2(()=>[...document.querySelectorAll('.toast')].some(t=>/an image, not text/.test(t.textContent))));
  /* Copy and download an image straight from the PDF (right-click with Select) */
  await p2.keyboard.press('Escape');await p2.keyboard.press('v');await p2.waitForTimeout(100);
  await p2.mouse.click(...rc,{button:'right'});await p2.waitForTimeout(150);
  const mi=await p2.$$eval('.menu [role="menuitem"]',L=>L.map(x=>x.textContent.trim()));
  ok('right-click on a PDF image offers copy and download',['Edit this image','Copy image','Download image'].every(t=>mi.some(x=>x.startsWith(t))),mi);
  const [dl]=await Promise.all([p2.waitForEvent('download',{timeout:10000}),p2.click('.menu [role="menuitem"]:has-text("Download image")')]);
  ok('download a PDF image',/page 1 image 2\.(png|jpg)$/.test(dl.suggestedFilename()),dl.suggestedFilename());
  if(CHROMIUM) await p2.context().grantPermissions(['clipboard-read','clipboard-write']);/* Firefox and WebKit have no such permissions */
  await p2.mouse.click(...rc,{button:'right'});await p2.waitForTimeout(150);
  await p2.click('.menu [role="menuitem"]:has-text("Copy image")');await p2.waitForTimeout(900);
  ok('copy a PDF image to the clipboard',await e2(async()=>{try{const it=await navigator.clipboard.read();return it.some(i=>i.types.includes('image/png'));}catch(e){return 'err '+e.message;}}),await e2(async()=>{try{return (await navigator.clipboard.read()).map(i=>i.types)}catch(e){return e.message;}}));
  await e2(()=>{const p=__f.App.pages[0];__f.Sel.set(p.id,[p.objs.find(o=>o.type==='image').id]);});await p2.waitForTimeout(150);
  ok('image properties offer Copy and Download',await e2(()=>['Copy','Download'].every(t=>[...document.querySelectorAll('#insp button')].some(b=>b.textContent.trim()===t))));

  /* ----- Paste at the pointer, step 1 (v1.5.0): group placement, menus at the click, the home page and Organize guards ----- */
  {
    const pP=await b.newPage({viewport:{width:1400,height:900}});
    pP.on('pageerror',e=>errs.push(e.message));
    const eP=(f,a)=>pP.evaluate(f,a),wP=ms=>pP.waitForTimeout(ms);
    await pP.goto('http://127.0.0.1:'+HP+'/index.html');await pP.waitForFunction(()=>window.__f);
    const [fcP]=await Promise.all([pP.waitForEvent('filechooser'),pP.click('#hmain .tile[data-act="open"]')]);
    await fcP.setFiles(path.join(process.argv[2],'pages.pdf'));
    await pP.waitForFunction(()=>__f.App.pages.length>=2);
    await pP.click('#desk',{position:{x:5,y:5}});await pP.keyboard.press('Control+0');await wP(700);
    /* the group: two shapes and a highlight on page 1 */
    const ppSeed=()=>eP(()=>{const f=__f,p=f.App.pages[0];p.objs=p.objs.filter(o=>!/^pp_/.test(o.id));
      p.objs.push({id:'pp_a',type:'shape',shape:'rect',fill:'#22aa55',x:60,y:80,w:90,h:50,rot:0},{id:'pp_b',type:'shape',shape:'rect',fill:'#aa2255',x:200,y:300,w:60,h:60,rot:30},
        {id:'pp_h',type:'markup',kind:'hl',color:'#ffe14d',rot:0,x:300,y:120,w:80,h:12,q:[[0,0,80,0,0,12,80,12]],sel:'x',ann:f.mkAnn()});
      f.objsChanged(p);f.Sel.set(p.id,['pp_a','pp_b','pp_h']);});
    const ppCopy=async()=>{await ppSeed();await eP(()=>document.querySelector('#desk').focus());await pP.keyboard.press('Control+c');await wP(200);};
    /* a client point for a native point of page i, with the page scrolled in; moved down until no text-layer span is under it */
    const ppPt=(i,x,y)=>eP(async([i,x,y])=>{const f=__f;f.goToPage(i);await new Promise(r=>setTimeout(r,500));
      const v=f.viewOf(f.App.pages[i]);for(let k=0;k<40;k++){const c=f.nativeToClient(v,x,y+k*4),el=document.elementFromPoint(c.x,c.y);if(el&&!el.closest('.textLayer span,.ob,#selo')){const rx=Math.round(c.x),ry=Math.round(c.y),n=f.clientToNative(v,rx,ry);return {cx:rx,cy:ry,x:n.x,y:n.y};}}
      return null;},[i,x,y]);
    const ppPaste=async()=>{await pP.click('.menu button:has(>span:text-is("Paste"))');await wP(300);};
    const ppState=pi=>eP(pi=>{const f=__f,p=f.App.pages[pi],o=f.Sel.objs(),U=o.length?f.unionAABB(o):null;return {sel:f.Sel.page===p.id,n:o.length,cx:U&&U.x+U.w/2,cy:U&&U.y+U.h/2,ids:o.map(x=>x.id),rots:o.map(x=>x.rot),hist:f.History.undo.length,fin:o.every(x=>[x.x,x.y,x.w,x.h].every(Number.isFinite)),inside:o.every(x=>{const a=f.unionAABB([x]),c=f.cropOf(p);return a.x>=c.x-1e-6&&a.y>=c.y-1e-6&&a.x+a.w<=c.x+c.w+1e-6&&a.y+a.h<=c.y+c.h+1e-6;})};},pi);
    await ppCopy();
    const old=await eP(()=>{const U=__f.unionAABB(__f.Clip.items);return {x:U.x+U.w/2,y:U.y+U.h/2};});
    /* S-clip-22: right-click a blank spot of page 2, Paste: the group lands at the click */
    const q1=await ppPt(1,400,420);
    await pP.mouse.click(q1.cx,q1.cy,{button:'right'});await wP(200);await ppPaste();
    const s1=await ppState(1);
    ok('right-click page › Paste lands the group centred on the click (S-clip-22)',s1.sel&&s1.n===3&&near(s1.cx,q1.x,0.5)&&near(s1.cy,q1.y,0.5)&&Math.hypot(s1.cx-old.x,s1.cy-old.y)>50,[s1,q1,old]);
    /* right-click one of the pasted objects, Paste: lands at that click */
    const q2=await eP(()=>{const f=__f,p=f.App.pages[1],o=p.objs.find(x=>x.id===f.Sel.ids.values().next().value),v=f.viewOf(p),a=f.unionAABB([o]);const c=f.nativeToClient(v,a.x+a.w/2,a.y+a.h/2);return {x:Math.round(c.x),y:Math.round(c.y)};});
    await pP.mouse.click(q2.x,q2.y,{button:'right'});await wP(200);await ppPaste();
    const s2=await ppState(1);
    const want2=await eP(([x,y])=>{const c=__f.clientToNative(__f.viewOf(__f.App.pages[1]),x,y);return c;},[q2.x,q2.y]);
    ok('right-click an object › Paste lands the group at that click',s2.n===3&&near(s2.cx,want2.x,0.5)&&near(s2.cy,want2.y,0.5),[s2,want2]);
    /* the selection bar's More actions › Paste: no point, so the visible middle; every member finite and inside the crop */
    const h0=(await ppState(1)).hist;
    await pP.click('.so-bar [aria-label="More actions"]');await wP(200);await ppPaste();
    const s3=await ppState(1);
    ok('More actions › Paste puts the group on the page with finite, inside coordinates',s3.n===3&&s3.fin&&s3.inside&&s3.hist===h0+1,s3);
    /* a group near the right edge keeps its layout; Duplicate of it too */
    await ppCopy();
    const edge=await eP(()=>{const f=__f,p=f.App.pages[1],c=f.cropOf(p);f.pasteObjs(p,{x:c.x+c.w-20,y:c.y+300});const o=f.Sel.objs(),I=o.map(x=>f.unionAABB([x])),U=f.unionAABB(o);
      const c0=f.Clip.items.map(x=>f.unionAABB([x])),U0=f.unionAABB(f.Clip.items);
      const same=I.every((a,i)=>Math.abs((a.x-U.x)-(c0[i].x-U0.x))<1e-6&&Math.abs((a.y-U.y)-(c0[i].y-U0.y))<1e-6);
      const ins=U.x>=c.x-1e-6&&U.x+U.w<=c.x+c.w+1e-6;
      f.duplicateSel();const o2=f.Sel.objs(),U2=f.unionAABB(o2),I2=o2.map(x=>f.unionAABB([x])),same2=I2.every((a,i)=>Math.abs((a.x-U2.x)-(I[i].x-U.x))<1e-6);
      return {same,ins,same2,ins2:U2.x+U2.w<=c.x+c.w+1e-6};});
    ok('a group pasted at the right edge stays inside the crop as one block, and Duplicate keeps its layout there',edge.same&&edge.ins&&edge.same2&&edge.ins2,edge);
    /* turned page: the shapes turn with it, the highlight keeps rot 0 and its on-screen offset */
    await eP(()=>{const p=__f.App.pages[1];p.rot=90;__f.Viewer.build();});await wP(600);
    await ppCopy();
    const q4=await ppPt(1,300,300);
    const bef=await eP(()=>__f.Clip.items.map(o=>({id:o.id,x:o.x+o.w/2,y:o.y+o.h/2})));
    await pP.mouse.click(q4.cx,q4.cy,{button:'right'});await wP(200);await ppPaste();
    const s4=await eP(()=>{const f=__f,p=f.App.pages[1],v=f.viewOf(p),o=f.Sel.objs(),U=f.unionAABB(o);
      const sc=o.map(x=>f.nativeToClient(v,x.x+x.w/2,x.y+x.h/2));return {rots:Object.fromEntries(o.map(x=>[x.type==='markup'?'h':x.fill,x.rot])),cx:U.x+U.w/2,cy:U.y+U.h/2,sc,n:o.length};});
    const sc0=await eP(bef=>{const f=__f,v=f.viewOf(f.App.pages[0]);return bef.map(b=>f.nativeToClient(v,b.x,b.y));},bef);
    const d0=[sc0[1].x-sc0[0].x,sc0[1].y-sc0[0].y],d1=[s4.sc[1].x-s4.sc[0].x,s4.sc[1].y-s4.sc[0].y];/* page 1 is upright: the on-screen offsets match */
    const vecOk=[1,2].every(i=>near(s4.sc[i].x-s4.sc[0].x,sc0[i].x-sc0[0].x,0.5)&&near(s4.sc[i].y-s4.sc[0].y,sc0[i].y-sc0[0].y,0.5));
    ok('a group pasted onto a page turned 90: shapes turn by -90, the highlight keeps rot 0, offsets keep their look on screen',s4.n===3&&near(s4.rots['#22aa55'],270)&&near(s4.rots['#aa2255'],300)&&s4.rots.h===0&&vecOk&&near(s4.cx,q4.x,0.5)&&near(s4.cy,q4.y,0.5),[s4,d0,d1,q4]);
    const nt=await eP(()=>[...Object.keys(__f.ObjTypes).filter(k=>__f.ObjTypes[k].noRotate)].sort());
    ok('the rot-0 list of turnGroup equals the types marked noRotate',JSON.stringify(nt)===JSON.stringify(['link','markup','measure','note']),nt);
    /* on a turned page, two pastes at one spot: the second is down and to the right on screen; Duplicate too */
    const st=await eP(()=>{const f=__f,p=f.App.pages[1],v=f.viewOf(p),pt={x:300,y:300},cl=()=>{const o=f.Sel.objs().find(x=>x.fill==='#22aa55'),r=v.pg?.querySelector?.(`.ob[data-oid="${o.id}"]`)||document.querySelector(`.ob[data-oid="${o.id}"]`).getBoundingClientRect();return r.getBoundingClientRect?r.getBoundingClientRect():r;};
      f.Clip.last=null;f.pasteObjs(p,pt);const a=cl(),ar={l:a.left,t:a.top};f.pasteObjs(p,pt);const c=cl();const dp={l:c.left,t:c.top};f.duplicateSel();const d=cl();
      return {dx1:dp.l-ar.l,dy1:dp.t-ar.t,dx2:d.left-dp.l,dy2:d.top-dp.t};});
    ok('on a page turned 90, the second paste at one spot and a Duplicate step down and to the right on screen',st.dx1>1&&st.dy1>1&&st.dx2>1&&st.dy2>1,st);
    await eP(()=>{const p=__f.App.pages[1];p.rot=0;__f.Viewer.build();});await wP(500);
    /* placeMany: one image, then the same spot twice */
    const pm=await eP(async()=>{const f=__f,fi=__fi,p=f.App.pages[1],bl=await (await fetch('tilt.png')).blob(),a=await f.Img.load(new File([bl],'tilt.png',{type:'image/png'}));
      const at={p,x:300,y:300};fi.placeMany([a],at);const o1=f.Sel.objs()[0],u1=f.unionAABB([o1]);fi.placeMany([a],at);const o2=f.Sel.objs()[0],u2=f.unionAABB([o2]);
      return {same:Math.abs(u1.x-u2.x)<1e-6&&Math.abs(u1.y-u2.y)<1e-6,cx:u1.x+u1.w/2,cy:u1.y+u1.h/2};});
    ok('placeMany called twice with one point puts both images at the same spot',pm.same&&near(pm.cx,300,0.5)&&near(pm.cy,300,0.5),pm);
    /* placeMany at the right edge and the bottom-right corner: one group clamp, the 16 pt stagger kept, all inside the crop */
    const pmE=await eP(async()=>{const f=__f,fi=__fi,p=f.App.pages[1],c=f.cropOf(p),bl=await (await fetch('tilt.png')).blob(),a=await f.Img.load(new File([bl],'tilt.png',{type:'image/png'}));
      const run=pt=>{const n0=p.objs.length;fi.placeMany([a,a,a],{p,...pt});const o=f.Sel.objs(),I=o.map(x=>f.unionAABB([x]));
        const res={n:o.length,ins:I.every(u=>u.x>=c.x-1e-6&&u.y>=c.y-1e-6&&u.x+u.w<=c.x+c.w+1e-6&&u.y+u.h<=c.y+c.h+1e-6),
          step:I.length===3&&[1,2].every(i=>Math.abs(I[i].x-I[i-1].x-16)<1e-6&&Math.abs(I[i].y-I[i-1].y-16)<1e-6),w:I[0]?.w,h:I[0]?.h};
        p.objs=p.objs.slice(0,n0);return res;};
      return {edge:run({x:c.x+c.w-10,y:c.y+300}),corner:run({x:c.x+c.w-10,y:c.y+c.h-10}),cw:c.w,ch:c.h};});
    ok('placeMany at the right edge and the bottom-right corner keeps the images inside the crop with the 16 pt stagger',pmE.edge.n===3&&pmE.edge.ins&&pmE.edge.step&&pmE.corner.n===3&&pmE.corner.ins&&pmE.corner.step&&pmE.edge.w<pmE.cw&&pmE.edge.h<pmE.ch,pmE);
    await eP(()=>{__f.Sel.clear?.();__f.Viewer.refresh(__f.App.pages[1]);});
    /* guards: Organize and the home page: Ctrl+V pastes nothing (S-clip-21) */
    await ppCopy();
    await eP(()=>{const t=__f.Clip.stamp;navigator.clipboard.writeText(t).catch(()=>{});});
    const snap=()=>eP(()=>({h:__f.History.undo.length,n:__f.App.pages.map(p=>p.objs.length)}));
    const sendPaste=()=>eP(()=>{const dt=new DataTransfer();dt.setData('text/plain',__f.Clip.stamp);document.dispatchEvent(new ClipboardEvent('paste',{clipboardData:dt,bubbles:true,cancelable:true}));});
    const g0=await snap();await sendPaste();await wP(300);const g1=await snap();
    ok('the paste listener pastes (control for the guard checks)',g1.h===g0.h+1&&g1.n.reduce((a,c)=>a+c)>g0.n.reduce((a,c)=>a+c),[g0,g1]);
    await eP(()=>__f.Org.show());
    await wP(500);const orgOn=await eP(()=>__f.Org.on),o0=await snap();await sendPaste();await wP(300);const o1=await snap();
    ok('Ctrl+V while Organize shows pastes nothing (S-clip-21)',orgOn&&JSON.stringify(o0)===JSON.stringify(o1),[orgOn,o0,o1]);
    await eP(()=>__f.Org.hide());await wP(400);
    await eP(()=>__f.Home.show());await wP(400);
    const homeOn=await eP(()=>__f.Home.on),h0s=await snap();await sendPaste();await wP(300);const h1s=await snap();
    ok('Ctrl+V on the home page, with a document open behind it, pastes nothing (S-clip-21)',homeOn&&JSON.stringify(h0s)===JSON.stringify(h1s),[homeOn,h0s,h1s]);
    await eP(()=>__f.Home.hide());await wP(300);
    await pP.close();
  }

  /* ----- Paste at the pointer, step 2 (v1.5.0): the pointer tracker, Ctrl+V at the pointer, Ctrl+Shift+V in place ----- */
  {
    const pqOpen=async(w=1400)=>{
      const pg=await b.newPage({viewport:{width:w,height:900}});
      pg.on('pageerror',e=>errs.push(e.message));
      await pg.goto('http://127.0.0.1:'+HP+'/index.html');await pg.waitForFunction(()=>window.__f);
      const [fc]=await Promise.all([pg.waitForEvent('filechooser'),pg.click('#hmain .tile[data-act="open"]')]);
      await fc.setFiles(path.join(process.argv[2],'pages.pdf'));
      await pg.waitForFunction(()=>__f.App.pages.length>=2);
      await pg.click('#desk',{position:{x:5,y:5}});await pg.keyboard.press('Control+0');await pg.waitForTimeout(700);
      return pg;
    };
    const pQ=await pqOpen();
    if(CHROMIUM) await pQ.context().grantPermissions(['clipboard-read','clipboard-write']);
    const eQ=(f,a)=>pQ.evaluate(f,a),wQ=ms=>pQ.waitForTimeout(ms);
    const pqSeed=()=>eQ(()=>{const f=__f,p=f.App.pages[0];p.objs=p.objs.filter(o=>!/^pq_/.test(o.id));
      p.objs.push({id:'pq_a',type:'shape',shape:'rect',fill:'#22aa55',x:60,y:80,w:90,h:50,rot:0},{id:'pq_b',type:'shape',shape:'rect',fill:'#aa2255',x:200,y:300,w:60,h:60,rot:30},
        {id:'pq_h',type:'markup',kind:'hl',color:'#ffe14d',rot:0,x:300,y:120,w:80,h:12,q:[[0,0,80,0,0,12,80,12]],sel:'x',ann:f.mkAnn()});
      f.objsChanged(p);f.Sel.set(p.id,['pq_a','pq_b','pq_h']);});
    const pqFocus=()=>eQ(()=>document.querySelector('#desk').focus());
    const pqCopy=async()=>{await pqSeed();await pqFocus();await pQ.keyboard.press('Control+c');await wQ(250);};
    /* a client point on page i (scrolled in): the middle of its visible part plus (dx,dy) px, whole pixels, and the native point under it */
    const pqAt=(i,dx,dy)=>eQ(async([i,dx,dy])=>{const f=__f;f.goToPage(i);await new Promise(r=>setTimeout(r,500));
      const v=f.viewOf(f.App.pages[i]),r=v.wrap.getBoundingClientRect(),d=document.querySelector('#desk').getBoundingClientRect();
      const cx=Math.round((Math.max(r.left,d.left)+Math.min(r.right,d.right))/2+dx),cy=Math.round((Math.max(r.top,d.top)+Math.min(r.bottom,d.bottom))/2+dy),n=f.clientToNative(v,cx,cy);
      return {cx,cy,x:n.x,y:n.y};},[i,dx,dy]);
    const pqMove=async(i,dx=0,dy=0)=>{const q=await pqAt(i,dx,dy);await pQ.mouse.move(q.cx,q.cy);return q;};
    const pqState=pi=>eQ(pi=>{const f=__f,p=f.App.pages[pi],o=f.Sel.objs(),U=o.length?f.unionAABB(o):null,c=f.cropOf(p);
      return {sel:f.Sel.page===p.id,n:o.length,cx:U&&U.x+U.w/2,cy:U&&U.y+U.h/2,hist:f.History.undo.length,ids:o.map(x=>x.id),
        inside:!U||(U.x>=c.x-1e-6&&U.y>=c.y-1e-6&&U.x+U.w<=c.x+c.w+1e-6&&U.y+U.h<=c.y+c.h+1e-6)};},pi);
    const pqKey=async k=>{await pqFocus();await pQ.keyboard.press(k);await wQ(300);};
    /* a synthetic Ctrl+Shift+V keydown and, in the same evaluate (so the 100 ms fallback can't run between), a paste event; text 'STAMP' is Folio's stamp, a string is that text, null an empty paste */
    const pqSynth=o=>eQ(o=>{const d=document.querySelector('#desk');d.focus();
      const k=new KeyboardEvent('keydown',{key:'V',ctrlKey:true,shiftKey:true,bubbles:true,cancelable:true,repeat:!!o.repeat});d.dispatchEvent(k);
      if(o.paste){const dt=new DataTransfer();if(o.text!=null) dt.setData('text/plain',o.text==='STAMP'?__f.Clip.stamp:o.text);document.dispatchEvent(new ClipboardEvent('paste',{clipboardData:dt,bubbles:true,cancelable:true}));}
      return k.defaultPrevented;},o);
    const pqPasteEv=text=>eQ(text=>{const dt=new DataTransfer();if(text!=null) dt.setData('text/plain',text==='STAMP'?__f.Clip.stamp:text);document.dispatchEvent(new ClipboardEvent('paste',{clipboardData:dt,bubbles:true,cancelable:true}));},text);
    const pqSnap=()=>eQ(()=>({h:__f.History.undo.length,n:__f.App.pages.map(p=>p.objs.length),ids:__f.App.pages.map(p=>p.objs.map(o=>o.id).join())}));
    const pqCenterOk=(s,q,t=0.5)=>near(s.cx,q.x,t)&&near(s.cy,q.y,t);

    /* at the pointer, at two zooms; again without moving steps by 12 pt; moved, no step */
    for(const z of [0.5,2]){
      await eQ(z=>__f.setZoom(z),z);await wQ(500);
      await pqCopy();
      const m1=await pqMove(1,-Math.round(120*z),Math.round(60*z));/* well away from the page's visible middle (viewCenter), which Ctrl+V uses without an anchor */
      await pqKey('Control+v');
      const a1=await pqState(1);
      ok(`Ctrl+V pastes the group at the pointer at ${z*100}% zoom`,a1.sel&&a1.n===3&&pqCenterOk(a1,m1),[a1,m1]);
      await pqKey('Control+v');
      const a2=await pqState(1);
      ok(`Ctrl+V again without moving steps by 12 pt at ${z*100}% zoom`,a2.hist===a1.hist+1&&near(a2.cx,m1.x+12,0.5)&&near(a2.cy,m1.y+12,0.5),[a2,m1]);
      const m2=await pqMove(1,-Math.round(120*z)+30,Math.round(60*z));/* 30 px from m1 */
      await pqKey('Control+v');
      const a3=await pqState(1);
      ok(`Ctrl+V after the pointer moved 30 px takes no step at ${z*100}% zoom`,a3.hist===a2.hist+1&&pqCenterOk(a3,m2),[a3,m2]);
    }
    await eQ(()=>__f.setZoom(1));await wQ(400);
    /* a page turned 90, and a cropped page */
    await eQ(()=>{const p=__f.App.pages[1];p.rot=90;__f.Viewer.build();});await wQ(600);
    await pqCopy();
    const mT=await pqMove(1);await pqKey('Control+v');
    const aT=await pqState(1);
    ok('Ctrl+V on a page turned 90 puts the group at the pointer, inside the crop',aT.sel&&aT.n===3&&aT.inside&&pqCenterOk(aT,mT),[aT,mT]);
    await SHOT(pQ,'shot-paste-turned-page.png');
    await eQ(()=>{const p=__f.App.pages[1];p.rot=0;p.crop={x:20,y:20,w:p.w-40,h:p.h-40};__f.Viewer.build();});await wQ(600);
    await pqCopy();
    const mC=await pqMove(1);await pqKey('Control+v');
    const aC=await pqState(1);
    ok('Ctrl+V on a cropped page puts the group at the pointer, inside the crop',aC.sel&&aC.n===3&&aC.inside&&pqCenterOk(aC,mC),[aC,mC]);
    const mC2=await pqMove(1,-250,-300);await pqKey('Control+v');
    const aC2=await pqState(1);
    ok('Ctrl+V near the corner of a cropped page stays inside the crop',aC2.n===3&&aC2.inside,aC2);
    await eQ(()=>{const p=__f.App.pages[1];delete p.crop;__f.Viewer.build();});await wQ(600);

    /* off the pages: the visible middle of the current page */
    await pqCopy();
    const offCheck=async(name,place)=>{
      await pqSeed();await pqFocus();await pQ.keyboard.press('Control+c');await wQ(200);
      await eQ(()=>__f.goToPage(1));await wQ(500);
      await place();
      const exp=await eQ(()=>{const f=__f,p=f.App.pages[f.App.cur];return {id:p.id,...f.viewCenter(p)};});
      await pqKey('Control+v');
      const s=await eQ(()=>{const f=__f,o=f.Sel.objs(),U=f.unionAABB(o);return {page:f.Sel.page,n:o.length,cx:U.x+U.w/2,cy:U.y+U.h/2};});
      ok(name,s.page===exp.id&&s.n===3&&near(s.cx,exp.x,0.5)&&near(s.cy,exp.y,0.5),[s,exp]);
    };
    await offCheck('Ctrl+V with the pointer over the sidebar pastes on the visible middle of the current page',async()=>{const r=await eQ(()=>{const d=document.querySelector('#side').getBoundingClientRect();return {x:d.left+d.width/2,y:d.top+60};});await pQ.mouse.move(r.x,r.y);});
    await offCheck('Ctrl+V with the pointer over the top bar pastes on the visible middle of the current page',async()=>{await pQ.mouse.move(700,10);});
    await offCheck('Ctrl+V with the pointer over the selection bar pastes on the visible middle of the current page',async()=>{
      await eQ(()=>{const f=__f,p=f.App.pages[1];f.Sel.set(p.id,[p.objs.at(-1).id]);});await wQ(300);
      const r=await eQ(()=>{const d=document.querySelector('.so-bar').getBoundingClientRect();return {x:d.left+d.width/2,y:d.top+d.height/2};});await pQ.mouse.move(r.x,r.y);
      await wQ(100);
      const under=await eQ(()=>!!document.elementFromPoint(__f.PastePtr.x,__f.PastePtr.y)?.closest('.so-bar'));
      ok('the selection-bar check has the pointer on the bar when Ctrl+V comes',under);});
    const barNull=await eQ(()=>{const f=__f;f.Sel.set(f.App.pages[1].id,[f.App.pages[1].objs.at(-1).id]);return new Promise(r=>setTimeout(()=>{const d=document.querySelector('.so-bar').getBoundingClientRect();f.PastePtr.x=d.left+d.width/2;f.PastePtr.y=d.top+d.height/2;r(f.pasteAnchor());},300));});
    ok('the selection bar over a page gives no paste anchor',barNull===null,barNull&&barNull.p.id);
    const popNull=await eQ(()=>{const f=__f,d=document.querySelector('#desk').getBoundingClientRect(),el=document.createElement('div');el.className='cm-pop';el.style.cssText=`position:fixed;left:${d.left+300}px;top:${d.top+200}px;width:200px;height:100px;z-index:50`;document.querySelector('#desk').append(el);
      f.PastePtr.x=d.left+350;f.PastePtr.y=d.top+250;const a=f.pasteAnchor();el.remove();const b=f.pasteAnchor();return {a,b:!!b};});
    ok('a comment pop-up over a page gives no paste anchor, and the page does once it is gone',popNull.a===null&&popNull.b,popNull);
    /* the page gutter in a wide window */
    await pQ.setViewportSize({width:2400,height:900});await wQ(700);
    const gut=await eQ(()=>{const f=__f,v=f.viewOf(f.App.pages[1]);f.goToPage(1);const r=v.wrap.getBoundingClientRect(),d=document.querySelector('#desk').getBoundingClientRect();
      f.PastePtr.x=(d.left+r.left)/2;f.PastePtr.y=d.top+300;return {a:f.pasteAnchor(),gap:r.left-d.left};});
    ok('the gutter beside a page in a 2400 px window gives no paste anchor',gut.gap>40&&gut.a===null,gut);
    await pQ.setViewportSize({width:1400,height:900});await wQ(700);
    /* touch forgets the point; a pen over page 2 is tracked */
    const tp=await eQ(async()=>{const f=__f;f.goToPage(1);await new Promise(r=>setTimeout(r,400));const v=f.viewOf(f.App.pages[1]),r=v.wrap.getBoundingClientRect(),x=r.left+r.width/2,y=Math.max(r.top,0)+200;
      const mk=(t,ty,xx,yy)=>document.body.dispatchEvent(new PointerEvent(t,{pointerType:ty,clientX:xx,clientY:yy,buttons:0,bubbles:true,pointerId:7}));
      mk('pointermove','pen',x,y);const pen=f.pasteAnchor();mk('pointerdown','touch',x,y);const touch=f.pasteAnchor(),px=f.PastePtr.x;return {pen:pen&&pen.p.id===f.App.pages[1].id,touch,px};});
    ok('a pen over a page is tracked, and a touch press clears the point',tp.pen&&tp.touch===null&&tp.px===null,tp);

    /* from other programs (Chromium only): a picture, then text, then a stale stamp */
    if(CHROMIUM){
      await eQ(async()=>{const c=document.createElement('canvas');c.width=c.height=100;const g=c.getContext('2d');g.fillStyle='#c33';g.fillRect(0,0,100,100);
        const bl=await new Promise(r=>c.toBlob(r,'image/png'));await navigator.clipboard.write([new ClipboardItem({'image/png':bl})]);});
      const mI=await pqMove(1,40,10);const h0=(await pqState(1)).hist;
      await pqKey('Control+v');await wQ(500);
      const im=await eQ(()=>{const f=__f,o=f.Sel.objs()[0],U=o&&f.unionAABB([o]);return {t:o&&o.type,cx:U&&U.x+U.w/2,cy:U&&U.y+U.h/2,page:f.Sel.page===f.App.pages[1].id,h:f.History.undo.length};});
      ok('Ctrl+V with a picture from another program puts it at the pointer',im.t==='image'&&im.page&&near(im.cx,mI.x,0.5)&&near(im.cy,mI.y,0.5)&&im.h===h0+1,[im,mI]);
      await pqKey('Control+v');await wQ(300);
      const im2=await eQ(()=>{const f=__f,o=f.Sel.objs()[0],U=f.unionAABB([o]);return {cx:U.x+U.w/2,cy:U.y+U.h/2};});
      ok('a second picture paste at the same spot steps by 12 pt',near(im2.cx,mI.x+12,0.5)&&near(im2.cy,mI.y+12,0.5),[im2,mI]);
      await eQ(()=>navigator.clipboard.writeText('Hello from elsewhere'));
      const mX=await pqMove(1,-60,60);const h1=(await pqState(1)).hist;
      await pqKey('Control+v');await wQ(300);
      const tx=await eQ(()=>{const f=__f,o=f.Sel.objs()[0];return o&&{t:o.type,text:o.text,x:o.x,y:o.y,rot:o.rot,h:f.History.undo.length};});
      ok('Ctrl+V with text from another program starts the first line at the pointer',tx&&tx.t==='text'&&tx.text==='Hello from elsewhere'&&tx.x<=mX.x+0.5&&tx.x>=mX.x-20&&tx.y<=mX.y+0.5&&tx.y>=mX.y-30&&tx.h===h1+1,[tx,mX]);
      await eQ(()=>navigator.clipboard.writeText('folio:objects:c_old'));
      const s0=await pqSnap();await pqKey('Control+v');await wQ(300);const s1=await pqSnap();
      ok('Ctrl+V with a stale Folio stamp on the clipboard pastes nothing',JSON.stringify(s0)===JSON.stringify(s1),[s0,s1]);
    }else skips.push('Paste at the pointer: clipboard checks (Chromium only)');

    /* Ctrl+Shift+V */
    for(const z of [0.5,2]){
      await eQ(z=>__f.setZoom(z),z);await wQ(500);
      await pqCopy();
      const hh=(await pqState(0)).hist,src=await eQ(()=>__f.Clip.items.map(o=>[o.x,o.y]));
      await eQ(()=>__f.goToPage(1));await wQ(300);
      const pd=await pqSynth({paste:true,text:'STAMP'});await wQ(400);
      const sa=await eQ(()=>({o:__f.Sel.objs().map(o=>[o.x,o.y]),page:__f.Sel.page===__f.App.pages[0].id,h:__f.History.undo.length}));
      ok(`Ctrl+Shift+V pastes the group in place on its page at ${z*100}% zoom, as one undo step`,pd===false&&sa.page&&sa.o.length===3&&sa.o.every((q,i)=>near(q[0],src[i][0],1e-6)&&near(q[1],src[i][1],1e-6))&&sa.h===hh+1,[sa,src,pd,hh]);
    }
    await eQ(()=>__f.setZoom(1));await wQ(400);
    /* only the keydown: the fallback pastes in place, once */
    await pqCopy();
    {
      const h=(await pqState(0)).hist;await eQ(()=>__f.goToPage(1));await wQ(300);
      await pqSynth({});await wQ(400);
      const s=await pqState(0);
      ok('Ctrl+Shift+V with no paste event pastes in place after the short wait, once',s.sel&&s.n===3&&s.hist===h+1,[s,h]);
      /* c: a late paste event is swallowed */
      await pqSynth({});await wQ(300);const hA=(await pqState(0)).hist;await pqPasteEv('STAMP');await wQ(300);
      ok('a paste event after the fallback has pasted is swallowed (still one step)',(await pqState(0)).hist===hA,hA);
      /* a new key press ends the swallow: after the fallback, a separate Ctrl+V pastes */
      await pqSynth({});await wQ(300);const hB=(await pqState(0)).hist;
      await eQ(()=>{const d=document.querySelector('#desk');d.focus();d.dispatchEvent(new KeyboardEvent('keydown',{key:'v',ctrlKey:true,bubbles:true,cancelable:true}));
        const dt=new DataTransfer();dt.setData('text/plain',__f.Clip.stamp);document.dispatchEvent(new ClipboardEvent('paste',{clipboardData:dt,bubbles:true,cancelable:true}));});
      await wQ(300);
      ok('a Ctrl+V right after the fallback paste is not swallowed',(await pqState(0)).hist===hB+1,hB);
      /* the keydown arms nothing for a later Ctrl+V once the swallow window has passed */
      await wQ(1100);
    }
    /* d: a real Control+Shift+V after a real Control+c */
    await pqCopy();
    {
      const h=(await pqState(0)).hist;await pqMove(1);
      await pqFocus();await pQ.keyboard.press('Control+Shift+V');await wQ(600);
      const s=await pqState(0);
      ok('a real Control+Shift+V after Control+c makes exactly one undo step',s.hist===h+1,[s.hist,h]);
    }
    /* g: a held key's repeats are cancelled; a first press is not */
    {
      const g=await eQ(()=>{const d=document.querySelector('#desk');d.focus();
        const k1=new KeyboardEvent('keydown',{key:'V',ctrlKey:true,shiftKey:true,bubbles:true,cancelable:true});d.dispatchEvent(k1);
        const k2=new KeyboardEvent('keydown',{key:'V',ctrlKey:true,shiftKey:true,bubbles:true,cancelable:true,repeat:true});d.dispatchEvent(k2);
        __f.PasteMark.st=null;clearTimeout(__f.PasteMark.timer);
        return {first:k1.defaultPrevented,rep:k2.defaultPrevented};});
      ok('Ctrl+Shift+V is never cancelled on a first press, and always on a repeat',g.first===false&&g.rep===true,g);
    }
    /* f: the source page gone; another document */
    await pqCopy();
    {
      await eQ(()=>{__f.Clip.page='gone_page';__f.goToPage(1);});await wQ(400);
      const src=await eQ(()=>__f.Clip.items.map(o=>[o.x,o.y]));
      await pqSynth({paste:true,text:'STAMP'});await wQ(400);
      const s=await eQ(()=>({o:__f.Sel.objs().map(o=>[o.x,o.y]),page:__f.Sel.page===__f.App.pages[__f.App.cur].id}));
      ok('Ctrl+Shift+V with the source page gone pastes on the current page at the copied coordinates',s.page&&s.o.length===3&&s.o.every((q,i)=>near(q[0],src[i][0],1e-6)&&near(q[1],src[i][1],1e-6)),[s,src]);
      await eQ(()=>{__f.Clip.doc='other_doc';});
      await pqSynth({paste:true,text:'STAMP'});await wQ(400);
      const s2=await eQ(()=>({o:__f.Sel.objs().map(o=>[o.x,o.y]),page:__f.Sel.page===__f.App.pages[__f.App.cur].id}));
      ok('Ctrl+Shift+V of a copy from another document lands on the current page at the copied coordinates',s2.page&&s2.o.length===3&&s2.o.every((q,i)=>near(q[0],src[i][0],1e-6)&&near(q[1],src[i][1],1e-6)),[s2,src]);
    }
    /* h: in place onto a page scrolled off screen */
    await pqCopy();
    {
      await eQ(()=>__f.goToPage(1));await wQ(500);
      const off=await eQ(()=>{const f=__f,v=f.viewOf(f.App.pages[0]),r=v.wrap.getBoundingClientRect(),d=document.querySelector('#desk').getBoundingClientRect();return r.bottom<d.top||r.top>d.bottom;});
      await pqSynth({paste:true,text:'STAMP'});await wQ(800);
      const vis=await eQ(()=>{const f=__f,v=f.viewOf(f.App.pages[0]),U=f.unionAABB(f.Sel.objs()),a=f.nativeToClient(v,U.x,U.y),b=f.nativeToClient(v,U.x+U.w,U.y+U.h),d=document.querySelector('#desk').getBoundingClientRect();
        return Math.max(a.x,b.x)>d.left&&Math.min(a.x,b.x)<d.right&&Math.max(a.y,b.y)>d.top&&Math.min(a.y,b.y)<d.bottom;});
      ok('Ctrl+Shift+V onto a page scrolled off screen brings the pasted objects into view',off&&vis,[off,vis]);
    }
    /* a group holding a highlight pastes as one block: after a paste at the pointer, far from where it was copied, every member keeps its offset from the group's corner */
    await pqCopy();
    {
      const mB=await pqMove(1,60,100);await pqKey('Control+v');
      const bl=await eQ(()=>{const f=__f,o=f.Sel.objs(),U=f.unionAABB(o),src=f.unionAABB(f.Clip.items);
        const off=(L,u)=>L.map(x=>{const a=f.unionAABB([x]);return [a.x-u.x,a.y-u.y];});
        return {n:o.length,hl:o.some(x=>x.type==='markup'),w:U.w,h:U.h,w0:src.w,h0:src.h,cx:U.x+U.w/2,cy:U.y+U.h/2,a:off(o,U),b:off(f.Clip.items,src)};});
      ok('a group holding a highlight pastes as one block at the pointer, every member at its copied offset',bl.n===3&&bl.hl&&near(bl.w,bl.w0,1e-6)&&near(bl.h,bl.h0,1e-6)&&bl.a.every((q,i)=>near(q[0],bl.b[i][0],0.01)&&near(q[1],bl.b[i][1],0.01))&&Math.hypot(bl.cx-mB.x,bl.cy-mB.y)<1,[bl,mB]);
    }
    /* P1: in place scrolls by the corners on screen, whatever the page's turn, in each axis that needs it */
    {
      const pqIP=async(rot,z,spot)=>{
        await eQ(async([rot,z])=>{const f=__f,p=f.App.pages[1];p.rot=rot;f.Viewer.build();await new Promise(r=>setTimeout(r,500));f.setZoom(z);await new Promise(r=>setTimeout(r,600));f.goToPage(1);await new Promise(r=>setTimeout(r,500));
          document.querySelector('#desk').scrollLeft=0;await new Promise(r=>setTimeout(r,200));},[rot,z]);
        const pre=await eQ(async spot=>{const f=__f,p=f.App.pages[1],v=f.viewOf(p),r=v.wrap.getBoundingClientRect(),d=document.querySelector('#desk').getBoundingClientRect();
          const cx=spot==='right'?r.right-100:(Math.max(r.left,d.left)+Math.min(r.right,d.right))/2,cy=spot==='right'?(Math.max(r.top,d.top)+Math.min(r.bottom,d.bottom))/2:r.bottom-60;
          const n=f.clientToNative(v,cx,cy);
          window.__pqBefore=new Set(p.objs.map(o=>o.id));
          p.objs.push({id:'pq_i1',type:'shape',shape:'rect',fill:'#22aa55',x:n.x-30,y:n.y-20,w:60,h:40,rot:0},{id:'pq_i2',type:'shape',shape:'rect',fill:'#aa2255',x:n.x-10,y:n.y-5,w:50,h:30,rot:0});
          f.objsChanged(p);f.Sel.set(p.id,['pq_i1','pq_i2']);return {cx,cy,dl:d.left,dr:d.right};},spot);
        await pqFocus();await pQ.keyboard.press('Control+c');await wQ(250);
        const st0=await eQ(spot=>{if(spot!=='right') document.querySelector('#desk').scrollTop=0;return document.querySelector('#desk').scrollLeft;},spot);await wQ(400);
        const info=()=>eQ(()=>{const f=__f,v=f.viewOf(f.App.pages[1]),U=f.unionAABB(f.Sel.objs()),d=document.querySelector('#desk').getBoundingClientRect(),xs=[],ys=[];
          for(const [x,y] of [[U.x,U.y],[U.x+U.w,U.y],[U.x,U.y+U.h],[U.x+U.w,U.y+U.h]]){const c=f.nativeToClient(v,x,y);xs.push(c.x);ys.push(c.y);}
          return {l:Math.min(...xs),r:Math.max(...xs),t:Math.min(...ys),b:Math.max(...ys),dl:d.left,dr:d.right,dt:d.top,db:d.bottom,sl:document.querySelector('#desk').scrollLeft,wide:document.querySelector('#desk').scrollWidth>document.querySelector('#desk').clientWidth+1};});
        const before=await info();
        await pqSynth({paste:true,text:'STAMP'});await wQ(800);
        const after=await info();
        await eQ(()=>{const f=__f,p=f.App.pages[1];p.objs=p.objs.filter(o=>window.__pqBefore.has(o.id)&&!/^pq_i/.test(o.id));p.rot=0;f.Sel.set(p.id,[]);f.objsChanged(p);f.Viewer.build();});await wQ(500);
        await eQ(()=>__f.setZoom(1));await wQ(500);
        return {pre,before,after,st0};
      };
      const inside=a=>a.l>=a.dl-1&&a.r<=a.dr+1&&a.t>=a.dt-1&&a.b<=a.db+1;
      const r1=await pqIP(180,1.5,'bottom');
      ok('Ctrl+Shift+V onto a page turned 180 that is off screen brings the pasted objects into view, their top near the desk top',r1.before.t>=r1.before.db||r1.before.b<=r1.before.dt?inside(r1.after)&&Math.abs(r1.after.t-r1.after.dt)<=40:false,r1);
      const r2=await pqIP(90,2,'bottom');
      ok('Ctrl+Shift+V onto a page turned 90 that is taller than the desk, objects low on it, brings them into view',(r2.before.t>=r2.before.db||r2.before.b<=r2.before.dt)&&inside(r2.after),r2);
      const r3=await pqIP(0,4,'right');
      ok('Ctrl+Shift+V onto objects off screen sideways on a zoomed page scrolls sideways to them',r3.before.wide&&(r3.before.l>=r3.before.dr||r3.before.r<=r3.before.dl)&&r3.after.sl!==r3.before.sl&&inside(r3.after),r3);
    }
    /* left alone: a field with focus, an open text edit, Organize, a dialog */
    await pqCopy();
    {
      const same=async(name,act)=>{const s0=await pqSnap();await act();await wQ(450);const s1=await pqSnap();ok(name,JSON.stringify(s0)===JSON.stringify(s1),[s0,s1]);};
      await same('Ctrl+Shift+V with the page number field focused adds no object',async()=>{await pQ.click('#pg-in');await pQ.keyboard.press('Control+Shift+V');});
      await eQ(()=>document.activeElement.blur());
      await eQ(()=>{const f=__f,fi=__fi,p=f.App.pages[0],o=fi.mkText(p,'hello',true);p.objs.push(o);f.objsChanged(p);fi.TextEdit.start(o,p,{caret:0});});await wQ(250);
      await same('Ctrl+Shift+V keydown and a paste event during a text edit change no object and no history',async()=>{
        await eQ(()=>{const t=document.activeElement,k=new KeyboardEvent('keydown',{key:'V',ctrlKey:true,shiftKey:true,bubbles:true,cancelable:true});t.dispatchEvent(k);
          const dt=new DataTransfer();dt.setData('text/plain',__f.Clip.stamp);t.dispatchEvent(new ClipboardEvent('paste',{clipboardData:dt,bubbles:true,cancelable:true}));});});
      await eQ(()=>__fi.TextEdit.done());await wQ(200);
      await same('Ctrl+Shift+V while Organize shows changes nothing',async()=>{await eQ(()=>__f.Org.show());await wQ(500);await pqSynth({paste:true,text:'STAMP'});await wQ(100);await eQ(()=>__f.Org.hide());await wQ(400);});
      await same('Ctrl+Shift+V while the home page shows changes nothing',async()=>{await eQ(()=>__f.Home.show());await wQ(400);await pqSynth({paste:true,text:'STAMP'});await wQ(100);await eQ(()=>__f.Home.hide());await wQ(300);});
      await same('Ctrl+Shift+V while a dialog is open changes nothing',async()=>{
        await eQ(()=>{__f.Dialog.open({title:'Test',body:document.createTextNode('x')});});await wQ(400);
        await eQ(()=>{const k=new KeyboardEvent('keydown',{key:'V',ctrlKey:true,shiftKey:true,bubbles:true,cancelable:true});document.body.dispatchEvent(k);const dt=new DataTransfer();dt.setData('text/plain',__f.Clip.stamp);document.dispatchEvent(new ClipboardEvent('paste',{clipboardData:dt,bubbles:true,cancelable:true}));});
        await eQ(()=>{while(__f.Dialog.stack.length){document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));break;}});await wQ(300);});
    }
    if(CHROMIUM){
      /* e: the paste event with an empty text reads the clipboard: a picture lands at the pointer, not Folio's stale copy */
      await pqCopy();
      await eQ(async()=>{const c=document.createElement('canvas');c.width=c.height=80;const g=c.getContext('2d');g.fillStyle='#36c';g.fillRect(0,0,80,80);
        const bl=await new Promise(r=>c.toBlob(r,'image/png'));await navigator.clipboard.write([new ClipboardItem({'image/png':bl})]);});
      const mE=await pqMove(1,20,-40);const hE=(await pqState(1)).hist;
      await pqSynth({paste:true,text:null});await wQ(800);
      const e1=await eQ(()=>{const f=__f,o=f.Sel.objs()[0],U=o&&f.unionAABB([o]);return {t:o&&o.type,n:f.Sel.objs().length,cx:U&&U.x+U.w/2,cy:U&&U.y+U.h/2,h:f.History.undo.length};});
      ok('Ctrl+Shift+V with an empty paste text reads the clipboard: the picture lands at the pointer, not the stale Folio copy',e1.t==='image'&&e1.n===1&&near(e1.cx,mE.x,0.5)&&near(e1.cy,mE.y,0.5)&&e1.h===hE+1,[e1,mE]);
      /* b: the keydown alone, with a picture on the clipboard and permission: the timer places it at the pointer */
      const mB=await pqMove(1,-30,30);const hB=(await pqState(1)).hist;
      await pqSynth({});await wQ(900);
      const e2=await eQ(()=>{const f=__f,o=f.Sel.objs()[0],U=o&&f.unionAABB([o]);return {t:o&&o.type,cx:U&&U.x+U.w/2,cy:U&&U.y+U.h/2,h:f.History.undo.length};});
      ok('the Ctrl+Shift+V fallback with a picture on the clipboard places it at the pointer',e2.t==='image'&&near(e2.cx,mB.x,0.5)&&near(e2.cy,mB.y,0.5)&&e2.h===hB+1,[e2,mB]);
    }else skips.push('Paste at the pointer: Ctrl+Shift+V clipboard checks (Chromium only)');
    await pQ.close();
    /* without clipboard permission: an empty paste text asks, is refused, says so and pastes nothing */
    {
      const pN=await pqOpen();
      const eN=(f,a)=>pN.evaluate(f,a);
      await eN(()=>{const f=__f,p=f.App.pages[0];p.objs.push({id:'pn_a',type:'shape',shape:'rect',fill:'#22aa55',x:60,y:80,w:90,h:50,rot:0});f.objsChanged(p);f.Sel.set(p.id,['pn_a']);f.copySel();});
      const n0=await eN(()=>({h:__f.History.undo.length,n:__f.App.pages.map(p=>p.objs.length)}));
      await eN(()=>{const d=document.querySelector('#desk');d.focus();d.dispatchEvent(new KeyboardEvent('keydown',{key:'V',ctrlKey:true,shiftKey:true,bubbles:true,cancelable:true}));
        document.dispatchEvent(new ClipboardEvent('paste',{clipboardData:new DataTransfer(),bubbles:true,cancelable:true}));});
      await pN.waitForTimeout(900);
      const n1=await eN(()=>({h:__f.History.undo.length,n:__f.App.pages.map(p=>p.objs.length),toast:[...document.querySelectorAll('#toasts .toast')].map(t=>t.textContent)}));
      ok('Ctrl+Shift+V with an empty paste text and no clipboard permission says so and pastes nothing',n1.h===n0.h&&JSON.stringify(n1.n)===JSON.stringify(n0.n)&&n1.toast.some(t=>/Press (Ctrl\+|⌘)V to paste a picture\./.test(t)),[n0,n1]);
      await pN.close();
    }
  }

  /* ----- Paste at the pointer, step 3 (v1.5.0): the shortcut sheet and the tour's Edit step ----- */
  {
    const pxp=await b.newPage({viewport:{width:1400,height:900}});pxp.on('pageerror',e=>errs.push(e.message));
    await pxp.route('**/pdf-lib.min.js',r=>r.fulfill({path:path.join(E.HERE,'node_modules','pdf-lib','dist','pdf-lib.min.js'),contentType:'text/javascript'}));
    await pxp.goto('http://127.0.0.1:'+HP+'/index.html');await pxp.waitForFunction(()=>window.__f);
    const pxHs=await pxp.evaluate(()=>__f.Help.sections().flatMap(([t,r])=>r));
    const pxA=pxHs.find(x=>/^Copy, cut, paste/.test(x[0])),pxB=pxHs.find(x=>x[0]==='Paste in place');
    ok('the shortcut sheet lists Copy, cut, paste (at the pointer) and Paste in place with Ctrl+Shift+V (v1.5.0)',!!pxA&&/pointer/.test(pxA[0])&&pxA[1].length===3&&!!pxB&&pxB[1].length===1&&/Shift\+V/.test(pxB[1][0]),[pxA,pxB]);
    await pxp.keyboard.press('?');await pxp.waitForSelector('.ks');await pxp.waitForTimeout(500);
    const pxDlg=await pxp.evaluate(()=>[...document.querySelectorAll('.ks-row')].map(r=>r.textContent).filter(t=>/paste/i.test(t)));
    ok('the open sheet shows the paste rows (Selection, Paste in place, and Organize’s pages row)',pxDlg.length===3,pxDlg);
    await pxp.fill('.ks-q','paste');await pxp.waitForTimeout(200);
    await SHOT(pxp,'shot-shortcuts-paste.png');
    await pxp.setViewportSize({width:2400,height:900});await pxp.waitForTimeout(500);await SHOT(pxp,'shot-shortcuts-paste-wide.png');
    await pxp.setViewportSize({width:1400,height:900});await pxp.keyboard.press('Escape');await pxp.waitForTimeout(300);
    /* the tour's Edit step, followed literally on the tour document: T, click, type, Escape, V, Ctrl+C, point elsewhere, Ctrl+V, Ctrl+Shift+V */
    await pxp.evaluate(()=>{__f.Tour.fresh();});
    await pxp.waitForFunction(()=>__f.App.docName==='Folio tour.pdf'&&__f.App.pages.length===11&&!!__f.Viewer.views.get(__f.App.pages[0].id)?.canvas,null,{timeout:30000});
    const pxStep=(fs.readFileSync(path.join(__dirname,'..','..','src','tour.js'),'utf8').split(String.fromCharCode(10)).find(l=>/Ctrl\+Shift\+V puts a copy/.test(l))||'');
    await pxp.evaluate(()=>__f.goToPage(3));await pxp.waitForFunction(()=>!!__f.Viewer.views.get(__f.App.pages[3].id)?.canvas,null,{timeout:15000});await pxp.waitForTimeout(900);
    const pxPt=(x,y)=>pxp.evaluate(([x,y])=>{const f=__f,v=f.viewOf(f.App.pages[3]),r=v.wrap.getBoundingClientRect(),z=f.App.z;return [Math.round(r.left+x*z),Math.round(r.top+y*z)];},[x,y]);
    const pxRect=await pxp.evaluate(()=>{const f=__f,p=f.App.pages[3],c=f.cropOf(p);return {x:c.x,y:c.y,w:c.w,h:c.h,top:f.viewOf(p).wrap.getBoundingClientRect().top};});
    const pxIn=await pxp.evaluate(()=>{const f=__f,p=f.App.pages[3],r=f.viewOf(p).wrap.getBoundingClientRect(),d=document.querySelector('#desk').getBoundingClientRect();return r.top<d.top||r.bottom>d.bottom;});
    await pxp.evaluate(()=>__f.setGroup('edit'));await pxp.waitForTimeout(150);await pxp.keyboard.press('t');await pxp.waitForTimeout(150);
    const pxA1=await pxp.evaluate(()=>{const f=__f,v=f.viewOf(f.App.pages[3]),r=v.wrap.getBoundingClientRect(),d=document.querySelector('#desk').getBoundingClientRect(),z=f.App.z;
      const y=Math.max(r.top,d.top)+(Math.min(r.bottom,d.bottom)-Math.max(r.top,d.top))*0.8;return [Math.round(r.left+60*z),Math.round(y)];});
    await pxp.mouse.click(pxA1[0],pxA1[1]);await pxp.waitForSelector('textarea',{timeout:5000});await pxp.keyboard.type('Hello');await pxp.keyboard.press('Escape');await pxp.waitForTimeout(200);await pxp.keyboard.press('v');await pxp.waitForTimeout(150);
    const pxTx=()=>pxp.evaluate(()=>{const f=__f,p=f.App.pages[3];return p.objs.filter(o=>o.type==='text'&&!o.from).map(o=>({id:o.id,x:o.x,y:o.y,w:o.w,h:o.h,t:o.text||''}));});
    const px0=await pxTx();
    const pxDbg=await pxp.evaluate(()=>({sel:__f.Sel.objs().length,tool:__f.App.tool,ae:document.activeElement.tagName+'#'+document.activeElement.id}));
    await pxp.keyboard.press('Control+c');await pxp.waitForTimeout(250);
    const pxA2=[pxA1[0]+300,pxA1[1]-250];await pxp.mouse.move(pxA2[0],pxA2[1]);await pxp.waitForTimeout(100);
    const pxN=await pxp.evaluate(([cx,cy])=>{const f=__f,n=f.clientToNative(f.viewOf(f.App.pages[3]),cx,cy);return {x:n.x,y:n.y};},pxA2);
    await pxp.keyboard.press('Control+v');await pxp.waitForTimeout(400);
    const px1=await pxTx();
    await pxp.keyboard.press('Control+Shift+v');await pxp.waitForTimeout(500);
    const px2=await pxTx();
    const pxCen=o=>o?{x:o.x+o.w/2,y:o.y+o.h/2}:null;
    const pxO=px0[0],pxP=px1.find(o=>!px0.some(q=>q.id===o.id)),pxQ=px2.find(o=>!px1.some(q=>q.id===o.id));
    ok('the tour’s paste step works as written on the Edit page: Ctrl+V lands the copy at the pointer, Ctrl+Shift+V puts another over the original, no stray v in the text',
      /Escape/.test(pxStep)&&/V for Select/.test(pxStep)&&/Ctrl\+C/.test(pxStep)&&px0.length===1&&px0[0].t==='Hello'&&px1.length===2&&!!pxP&&px1.every(o=>o.t==='Hello')&&!!pxCen(pxP)&&near(pxCen(pxP).x,pxN.x,pxP.w/2+2)&&near(pxCen(pxP).y,pxN.y,pxP.h/2+2)&&!(near(pxP.x,pxO.x,1)&&near(pxP.y,pxO.y,1))&&px2.length===3&&!!pxQ&&near(pxQ.x,pxO.x,0.5)&&near(pxQ.y,pxO.y,0.5)&&px2.every(o=>o.t==='Hello'),[pxStep,px0,px1,px2,pxN,pxIn,pxDbg,await pxp.evaluate(()=>[!!__f.Clip.items,__f.Clip.items&&__f.Clip.items.length])]);
    await pxp.evaluate(()=>{__f.Sel.clear();});await pxp.mouse.move(5,5);await pxp.waitForTimeout(200);
    await SHOT(pxp,'shot-tour-edit-paste.png');
    await pxp.close({runBeforeUnload:false}).catch(()=>{});
  }

  /* ----- Fill & Sign ----- */
  const p3=await b.newPage({viewport:{width:1400,height:900}});
  p3.on('pageerror',e=>errs.push(e.message));
  const e3=(f,a)=>p3.evaluate(f,a);
  await p3.goto('http://127.0.0.1:'+HP+'/index.html');await p3.waitForFunction(()=>window.__f);
  const [fc3]=await Promise.all([p3.waitForEvent('filechooser'),p3.click('#hmain .tile[data-act="open"]')]);
  await fc3.setFiles(path.join(process.argv[2],'form.pdf'));
  await p3.waitForFunction(()=>__f.App.pages.length===1);
  await p3.click('#desk',{position:{x:5,y:5}});await p3.keyboard.press('Control+0');
  await p3.waitForFunction(()=>document.querySelectorAll('.ly-fields .pf').length>=7,null,{timeout:10000});
  ok('field overlays line up with the fields',await e3(()=>{const v=__f.Viewer.views.get(__f.App.pages[0].id),w=v.wrap.getBoundingClientRect(),z=__f.App.z;
    return [...document.querySelectorAll('.ly-fields .pf')].every(e=>{const r=e.getBoundingClientRect(),f=e._f;return Math.abs(r.left-w.left-f.x*z)<1.5&&Math.abs(r.top-w.top-f.y*z)<1.5&&Math.abs(r.width-f.w*z)<1.5;});}));
  ok('form detected with a hint',await e3(()=>[...document.querySelectorAll('.toast')].some(t=>/form you can fill in/.test(t.textContent))));
  const fld=n=>e3(n=>{const el=[...document.querySelectorAll('.ly-fields .pf')].find(e=>e._f.name===n&&(!e._f.on||true));const r=el.getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2];},n);
  const val=n=>e3(n=>{const k=Object.keys(__f.App.fields).find(k=>k.endsWith(':'+n));return k?__f.App.fields[k]:undefined;},n);
  await p3.mouse.click(...await fld('name'));await p3.waitForTimeout(100);
  ok('clicking a text field opens it for typing',await e3(()=>document.activeElement?.classList.contains('pf-in')));
  await p3.keyboard.type('Ada Lovelace');await p3.keyboard.press('Tab');
  ok('typed value kept; Tab moves to the next field',await val('name')==='Ada Lovelace'&&await e3(()=>document.activeElement?.closest('.pf')?._f.name==='city'),[await val('name'),await e3(()=>document.activeElement?.closest('.pf')?._f.name)]);
  await p3.keyboard.press('Control+a');await p3.keyboard.type('Lyon');await p3.keyboard.press('Escape');await p3.waitForTimeout(100);
  ok('Escape leaves a field unchanged',await val('city')===undefined);
  await p3.mouse.click(...await fld('city'));await p3.keyboard.press('Control+a');await p3.keyboard.type('Lyon');await p3.keyboard.press('Enter');await p3.waitForTimeout(100);
  ok('changed pre-filled field shows the new value on top',await val('city')==='Lyon'&&await e3(()=>{const el=[...document.querySelectorAll('.pf')].find(e=>e._f.name==='city');const fv=el.querySelector('.pf-v');return fv?.textContent==='Lyon'&&fv.style.background!=='';}));
  await p3.mouse.click(...await fld('agree'));await p3.waitForTimeout(80);
  ok('checkbox ticks',(await val('agree'))&&(await val('agree'))!=='Off'&&await e3(()=>!!document.querySelector('.pf.pf-check .pf-v svg')),await val('agree'));
  const radios=await e3(()=>[...document.querySelectorAll('.pf.pf-radio')].map(e=>{const r=e.getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2,e._f.on];}));
  await p3.mouse.click(radios[1][0],radios[1][1]);await p3.waitForTimeout(80);
  const r1=await val('plan');
  await p3.mouse.click(radios[0][0],radios[0][1]);await p3.waitForTimeout(80);
  ok('radio buttons pick one value',r1===radios[1][2]&&await val('plan')===radios[0][2],[r1,await val('plan'),radios.map(r=>r[2])]);
  await p3.mouse.click(...await fld('country'));await p3.waitForTimeout(100);
  await p3.selectOption('.pf.pf-choice select','Japan');await p3.waitForTimeout(100);
  ok('dropdown choice',await val('country')==='Japan',await val('country'));
  await p3.keyboard.press('Escape');await p3.click('#desk',{position:{x:5,y:5}});
  await p3.keyboard.press('Control+z');await p3.waitForTimeout(250);
  ok('undo a field change',await val('country')===undefined&&await val('plan')===radios[0][2],[await val('country'),await val('plan')]);
  await e3(()=>__f.setGroup('sign'));await p3.waitForTimeout(150);
  ok('Sign group tools',(await p3.$$eval('#strip [data-tool]',b=>b.map(x=>x.dataset.tool).join()))==='select,hand,addtext,date,check,cross,dot,sign,initials'&&await e3(()=>document.body.dataset.group==='sign'));
  const P3=await e3(()=>{const r=__f.Viewer.views.get(__f.App.pages[0].id).wrap.getBoundingClientRect();return {l:r.left,t:r.top,w:r.width,h:r.height};});
  const at3=(fx,fy)=>[P3.l+P3.w*fx,P3.t+P3.h*fy];
  await p3.keyboard.press('d');await p3.mouse.click(...at3(0.6,0.15));await p3.waitForTimeout(100);
  ok('Date adds today’s date',await e3(()=>{const o=__f.Sel.objs()[0];return o?.type==='text'&&o.text.includes(String(new Date().getFullYear()));}));
  await p3.keyboard.press('Escape');await p3.keyboard.press('c');await p3.mouse.click(...at3(0.6,0.25));await p3.mouse.click(...at3(0.65,0.25));
  ok('check marks, tool stays on',await e3(()=>__f.App.pages[0].objs.filter(o=>o.type==='mark'&&o.kind==='check').length===2&&__f.App.tool==='check'));
  await p3.keyboard.press('s');await p3.waitForSelector('.sig-pad',{timeout:5000});await p3.waitForTimeout(150);
  const pad=await e3(()=>{const r=document.querySelector('.sig-pad').getBoundingClientRect();return [r.left,r.top,r.width,r.height];});
  await p3.mouse.move(pad[0]+40,pad[1]+100);await p3.mouse.down();
  for(let i=1;i<=24;i++) await p3.mouse.move(pad[0]+40+i*12,pad[1]+100-Math.sin(i/2)*30);
  await p3.mouse.up();
  await p3.click('.dlg footer .btn.primary');await p3.waitForTimeout(300);
  ok('drawn signature ready to place',await e3(()=>!!__f.Sign.a&&__f.Sigs.list('sig').length===1));
  await p3.mouse.move(...at3(0.6,0.5));await p3.mouse.click(...at3(0.6,0.5));await p3.waitForTimeout(150);
  ok('signature placed and selected',await e3(()=>{const o=__f.Sel.objs()[0];return o?.type==='image'&&o.sig==='sig'&&__f.App.tool==='select'&&o.h>30&&o.h<45;}),await e3(()=>__f.Sel.objs()[0]));
  await p3.keyboard.press('s');await p3.waitForTimeout(200);
  ok('saved signature offered next time',await e3(()=>document.querySelectorAll('.sig-pick .sig-use').length===1));
  await p3.click('.sig-pick .sig-use');await p3.mouse.click(...at3(0.6,0.62));await p3.waitForTimeout(100);
  ok('saved signature placed again',await e3(()=>__f.App.pages[0].objs.filter(o=>o.sig==='sig').length===2));

  /* ----- Find and Redact ----- */
  const p4=await b.newPage({viewport:{width:1400,height:900}});
  p4.on('pageerror',e=>errs.push(e.message));
  const e4=(f,a)=>p4.evaluate(f,a),K4=k=>p4.keyboard.press(k);
  await p4.goto('http://127.0.0.1:'+HP+'/index.html');await p4.waitForFunction(()=>window.__f);
  const [fc4]=await Promise.all([p4.waitForEvent('filechooser'),p4.click('#hmain .tile[data-act="open"]')]);
  await fc4.setFiles(path.join(process.argv[2],'test.pdf'));
  await p4.waitForFunction(()=>__f.App.pages.length===2);
  await p4.waitForFunction(()=>document.querySelector('#pages .pw .textLayer span'),null,{timeout:15000});
  await p4.click('#desk',{position:{x:5,y:5}});await K4('Control+0');await p4.waitForTimeout(500);
  const findDone=()=>p4.waitForFunction(()=>!__f.Find.busy,null,{timeout:10000}).then(()=>p4.waitForTimeout(120));
  await K4('Control+f');await p4.waitForTimeout(100);
  ok('Ctrl+F opens the find bar',await e4(()=>!__f.Find.el.hidden&&document.activeElement===__f.Find.inp));
  await p4.keyboard.type('the');await p4.waitForTimeout(300);await findDone();
  ok('finds every match, case-insensitive',await e4(()=>__f.Find.hits.length)===5&&await e4(()=>document.querySelectorAll('.ly-find polygon').length)===5,await e4(()=>__f.Find.hits.map(x=>x.text)));
  ok('first match is current',await e4(()=>__f.Find.cur===0&&document.querySelectorAll('.ly-find polygon.cur').length===1&&/1 of 5/.test(__f.Find.count.textContent)));
  await K4('Enter');await K4('Enter');await K4('Shift+Enter');
  ok('Enter and Shift+Enter move between matches',await e4(()=>__f.Find.cur===1&&/2 of 5/.test(__f.Find.count.textContent)));
  await p4.click('.findbar .fb-t[title="Match case"]');await findDone();
  ok('match case',await e4(()=>__f.Find.hits.length)===4);
  await p4.click('.findbar .fb-t[title="Match case"]');await p4.fill('.findbar .field','he');await p4.click('.findbar .fb-t[title="Whole words only"]');await findDone();
  ok('whole words only',await e4(()=>__f.Find.hits.length)===0&&await e4(()=>/No results/.test(__f.Find.count.textContent)));
  await p4.click('.findbar .fb-t[title="Whole words only"]');
  await K4('Escape');
  ok('Esc closes the find bar and clears highlights',await e4(()=>__f.Find.el.hidden&&!document.querySelector('.ly-find')));
  await e4(()=>__f.setGroup('redact'));await p4.waitForTimeout(150);
  ok('Redact group',(await p4.$$eval('#strip [data-tool],#strip [data-act]',b=>b.map(x=>x.dataset.tool||x.dataset.act).join()))==='select,hand,redtext,redarea,findred,applyred,hiddeninfo');
  const L4=await e4(async()=>{const p=__f.App.pages[0],m=await __f.TextModel.get(p),r=__f.Viewer.views.get(p.id).wrap.getBoundingClientRect(),z=__f.App.z,l=m.lines.find(l=>l.text.startsWith('Revenue grew'));return {x0:r.left+l.ux0*z,x1:r.left+l.ux1*z,y:r.top+(l.uy-0.3*l.size)*z,l:r.left,t:r.top,w:r.width,h:r.height};});
  await K4('t');
  await p4.mouse.move(L4.x0+(L4.x1-L4.x0)*0.13,L4.y);await p4.mouse.down();await p4.mouse.move(L4.x0+(L4.x1-L4.x0)*0.4,L4.y,{steps:8});await p4.mouse.up();await p4.waitForTimeout(100);
  ok('Mark text snaps to the characters',await e4(()=>{const o=__f.App.pages[0].objs.at(-1);return o?.type==='redact'&&/^grew twelve/.test(o.txt)&&o.q.length===1;}),await e4(()=>__f.App.pages[0].objs.at(-1)));
  await K4('a');
  await p4.mouse.move(L4.l+L4.w*0.6,L4.t+L4.h*0.6);await p4.mouse.down();await p4.mouse.move(L4.l+L4.w*0.8,L4.t+L4.h*0.7,{steps:5});await p4.mouse.up();await p4.waitForTimeout(100);
  const area=await e4(()=>{const o=__f.App.pages[0].objs.at(-1);return o?.type==='redact'&&!o.q&&{x:o.x+o.w/2,y:o.y+o.h/2};});
  ok('Mark area',!!area,area);
  await p4.click('#strip [data-act="findred"]');await p4.keyboard.type('quick');await p4.waitForTimeout(300);await findDone();
  ok('find offers Mark for redaction',await e4(()=>!__f.Find.markBtn.hidden&&/Mark it for redaction/.test(__f.Find.markBtn.textContent)));
  await p4.click('.findbar .btn.danger');await p4.waitForTimeout(100);
  ok('search results marked',await e4(()=>__f.App.pages[0].objs.filter(o=>o.type==='redact').length===3));
  await K4('Escape');
  await p4.click('#strip [data-act="applyred"]');await p4.waitForSelector('.dlg footer .btn.danger');
  await p4.click('.dlg footer .btn.danger');
  await p4.waitForFunction(()=>__f.App.pages[0].objs.filter(o=>o.type==='redbox').length===3,null,{timeout:20000});await p4.waitForTimeout(700);
  const rp=await e4(()=>{const p=__f.App.pages[0],v=__f.Viewer.views.get(p.id),el=v?.pg.querySelector('.ob-redbox polygon');return {src:p.src!=null,boxes:p.objs.filter(o=>o.type==='redbox').length,marks:p.objs.filter(o=>o.type==='redact').length,imgs:p.objs.filter(o=>o.type==='image').length,fill:el&&getComputedStyle(el).fill,shown:v?.pg.querySelectorAll('.ob-redbox').length};});
  ok('applying keeps the page as it is: the marks become black boxes',rp.src&&rp.boxes===3&&!rp.marks&&!rp.imgs&&rp.fill==='rgb(0, 0, 0)'&&rp.shown===3,rp);
  ok('text under the boxes can’t be selected',await e4(()=>{const v=__f.Viewer.views.get(__f.App.pages[0].id);const S=[...(v.layers.text?.querySelectorAll('span')||[])].filter(s=>/grew twelve/.test(s.textContent));return S.length>0&&S.every(s=>s.classList.contains('red-x')&&getComputedStyle(s).display==='none');}));
  await K4('Control+f');await p4.fill('.findbar .field','quick');await p4.waitForTimeout(300);await findDone();
  ok('redacted text can no longer be found',await e4(()=>__f.Find.hits.length===0));
  await p4.fill('.findbar .field','Second page');await p4.waitForTimeout(300);await findDone();
  ok('other pages are still searchable',await e4(()=>__f.Find.hits.length===1&&__f.App.pages.indexOf(__f.Find.hits[0].p)===1));
  await K4('Escape');await K4('Control+z');await p4.waitForTimeout(300);
  ok('undo brings the page and the marks back',await e4(()=>__f.App.pages[0].src!=null&&__f.App.pages[0].objs.filter(o=>o.type==='redact').length===3));
  await e4(()=>{__f.App.meta.title='Secret plan';__f.App.meta.author='Jane';});
  await p4.click('#strip [data-act="hiddeninfo"]');await p4.waitForSelector('.hid-list',{timeout:10000});
  ok('hidden information listed',await e4(()=>[...document.querySelectorAll('.hid-row')].filter(r=>!r.querySelector('input').disabled).length>=2));
  await p4.click('.dlg footer .btn.danger');await p4.waitForTimeout(150);
  ok('hidden information removed',await e4(()=>!__f.App.meta.title&&!__f.App.meta.author&&__f.App.clean.meta===true&&__f.App.clean.annots===true));

  /* ----- Creating form fields, filling them, stamps ----- */
  const p5=await b.newPage({viewport:{width:1400,height:900}});
  p5.on('pageerror',e=>errs.push(e.message));
  const e5=(f,a)=>p5.evaluate(f,a),K5=k=>p5.keyboard.press(k);
  await p5.goto('http://127.0.0.1:'+HP+'/index.html');await p5.waitForFunction(()=>window.__f);
  const [fc5]=await Promise.all([p5.waitForEvent('filechooser'),p5.click('#hmain .tile[data-act="open"]')]);
  await fc5.setFiles(path.join(process.argv[2],'test.pdf'));
  await p5.waitForFunction(()=>__f.App.pages.length===2);
  await p5.click('#desk',{position:{x:5,y:5}});await K5('Control+0');await p5.waitForTimeout(500);
  const P5=await e5(()=>{const r=__f.Viewer.views.get(__f.App.pages[0].id).wrap.getBoundingClientRect();return {l:r.left,t:r.top,w:r.width,h:r.height};});
  const at5=(fx,fy)=>[P5.l+P5.w*fx,P5.t+P5.h*fy];
  const fields=()=>e5(()=>__f.App.pages[0].objs.filter(o=>o.type==='field').map(o=>({kind:o.kind,name:o.name,on:o.on,value:o.value})));
  await e5(()=>__f.setGroup('forms'));await p5.waitForTimeout(100);
  ok('Forms group tools',(await p5.$$eval('#strip [data-tool],#strip [data-act]',b=>b.map(x=>x.dataset.tool||x.dataset.act).join()))==='select,hand,ftext,fmulti,fcheck,fradio,fchoice,fsig,finit,formpreview');
  await K5('t');await p5.mouse.click(...at5(0.15,0.45));await p5.waitForTimeout(150);
  ok('text field created with a name, then selected',await e5(()=>{const o=__f.Sel.objs()[0];return o?.type==='field'&&o.kind==='text'&&o.name==='Text1'&&__f.App.tool==='select';}));
  ok('name tag shows while building the form',await e5(()=>getComputedStyle(document.querySelector('#pages .ob-field .ff-name')).display!=='none'));
  const nm=await p5.$('#insp .ff-row input');await nm.fill('Full name');await nm.press('Enter');await p5.waitForTimeout(100);
  ok('rename in properties',(await fields())[0].name==='Full name');
  await K5('c');await p5.mouse.click(...at5(0.15,0.52));await p5.mouse.click(...at5(0.2,0.52));
  await K5('r');for(const fx of [0.15,0.2,0.25]) await p5.mouse.click(...at5(fx,0.58));
  await K5('d');await p5.mouse.click(...at5(0.15,0.64));await p5.waitForTimeout(100);
  await K5('i');await p5.mouse.click(...at5(0.5,0.64));await p5.waitForTimeout(100);
  ok('initials field created',await e5(()=>{const o=__f.Sel.objs()[0];return o?.type==='field'&&o.kind==='init'&&o.name==='Initials1';}));
  let F=await fields();
  ok('checkboxes, a radio group and a dropdown',F.filter(f=>f.kind==='check').map(f=>f.name).join()==='Check1,Check2'&&F.filter(f=>f.kind==='radio').map(f=>f.name+'/'+f.on).join()==='Group1/Choice1,Group1/Choice2,Group1/Choice3'&&F.some(f=>f.kind==='choice'&&f.name==='Dropdown1'),F);
  await p5.click('#strip [data-act="formpreview"]');await p5.waitForTimeout(150);
  ok('Fill in switches to Fill & Sign and hides the name tags',await e5(()=>__f.App.group==='sign'&&getComputedStyle(document.querySelector('#pages .ob-field .ff-name')).display==='none'));
  const fel=(kind,i=0)=>e5(([k,i])=>{const o=__f.App.pages[0].objs.filter(o=>o.type==='field'&&o.kind===k)[i],r=__f.Viewer.views.get(__f.App.pages[0].id).omap.get(o.id).getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2];},[kind,i]);
  await p5.mouse.click(...await fel('text'));await p5.waitForTimeout(80);
  ok('click opens your text field for typing',await e5(()=>document.activeElement?.classList.contains('pf-in')));
  await p5.keyboard.type('Ada Lovelace');await K5('Enter');await p5.waitForTimeout(80);
  await p5.mouse.click(...await fel('check',1));await p5.mouse.click(...await fel('radio',1));await p5.waitForTimeout(80);
  await p5.mouse.click(...await fel('choice'));await p5.waitForTimeout(80);
  await p5.selectOption('.ob-field .pf-in','Option 2');await p5.waitForTimeout(100);
  F=await fields();
  ok('your form fills in',F.find(f=>f.kind==='text').value==='Ada Lovelace'&&F.filter(f=>f.kind==='check').map(f=>f.value||'Off').join()==='Off,Yes'&&F.filter(f=>f.kind==='radio').every(f=>f.value==='Choice2')&&F.find(f=>f.kind==='choice').value==='Option 2',F);
  ok('filling doesn’t select or move fields',await e5(()=>!__f.Sel.ids.size));
  await p5.click('#desk',{position:{x:5,y:5}});await K5('Control+z');await p5.waitForTimeout(150);
  ok('undo a filled value',(await fields()).find(f=>f.kind==='choice').value==='',await fields());
  await p5.mouse.click(...await fel('init'));await p5.waitForSelector('.sig-dlg',{timeout:5000});
  await p5.click('.dlg .seg button:has-text("Type")');await p5.fill('.sig-name','AL');await p5.click('.dlg footer .btn.primary');await p5.waitForTimeout(300);
  ok('initials fitted into the initials field',await e5(()=>{const p=__f.App.pages[0],f=p.objs.find(o=>o.type==='field'&&o.kind==='init'),o=p.objs.find(o=>o.sig==='init');
    return !!o&&o.w<=f.w&&o.h<=f.h&&Math.abs(o.x+o.w/2-(f.x+f.w/2))<0.5&&Math.abs(o.y+o.h/2-(f.y+f.h/2))<0.5&&!__f.Viewer.views.get(p.id).omap.get(f.id).querySelector('.ff-sig');}),await e5(()=>__f.App.pages[0].objs.filter(o=>o.sig||o.kind==='init').map(o=>[o.kind||o.sig,o.x,o.y,o.w,o.h])));
  /* Stamps */
  await e5(()=>__f.setGroup('comment'));await K5('m');await p5.waitForSelector('.stamp-pick .st-it',{timeout:5000});
  ok('stamp picker shows the presets',await e5(()=>document.querySelectorAll('.stamp-pick .st-it').length===8));
  await p5.click('.stamp-pick .st-it[title="Approved"]');await p5.mouse.move(...at5(0.6,0.5));await p5.mouse.click(...at5(0.6,0.5));await p5.waitForTimeout(150);
  ok('stamp placed with your name and the date',await e5(()=>{const o=__f.Sel.objs()[0];return o?.type==='stamp'&&o.text==='APPROVED'&&/Guest, /.test(o.sub)&&!!o.ann&&o.h===46;}),await e5(()=>__f.Sel.objs()[0]));
  await K5('m');await p5.waitForSelector('.stamp-pick');await p5.click('.stamp-pick .btn:has-text("Custom text")');await p5.waitForSelector('.dlg input');
  await p5.keyboard.type('PAID');await K5('Enter');await p5.waitForTimeout(100);await p5.mouse.click(...at5(0.6,0.7));await p5.waitForTimeout(150);
  ok('custom text stamp',await e5(()=>__f.Sel.objs()[0]?.text==='PAID'));
  const w0=await e5(()=>__f.Sel.objs()[0].w),st=await p5.$('#insp .ff-row input');await st.fill('PAID IN FULL');await st.press('Enter');await p5.waitForTimeout(100);
  ok('editing stamp text updates it and keeps it wide enough',await e5(w=>{const o=__f.Sel.objs()[0];return o.text==='PAID IN FULL'&&o.w>=w;},w0));
  await e5(()=>{__f.Layout.side(true);__f.setSideTab('comments');});await p5.waitForTimeout(400);
  ok('stamps appear in the comments list',await e5(()=>[...document.querySelectorAll('#tp-comments .cm-it')].filter(i=>/APPROVED|PAID IN FULL/.test(i.textContent)).length===2));
  /* ----- Organize, sidebar reordering, image resizing, Annotate ----- */
  const p6=await b.newPage({viewport:{width:1400,height:900}});
  p6.on('pageerror',e=>errs.push(e.message));
  const e6=(f,a)=>p6.evaluate(f,a),K6=k=>p6.keyboard.press(k),w6=ms=>p6.waitForTimeout(ms);
  await p6.goto('http://127.0.0.1:'+HP+'/index.html');await p6.waitForFunction(()=>window.__f);
  const [fc6]=await Promise.all([p6.waitForEvent('filechooser'),p6.click('#hmain .tile[data-act="open"]')]);
  await fc6.setFiles(path.join(process.argv[2],'pages.pdf'));
  await p6.waitForFunction(()=>__f.App.pages.length===6);
  ok('the Comment group is now called Annotate',(await p6.textContent('#rail [data-group="comment"]')).trim()==='Annotate');
  const order=()=>e6(()=>__f.App.pages.map(p=>p.src?p.si+1:'b').join(''));
  await e6(()=>__f.Layout.side(true));await w6(400);
  const tb=i=>e6(i=>{const r=document.querySelectorAll('#thumbs .thumb')[i].getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2,r.height];},i);
  const dragTo=async(a,c,first)=>{await p6.mouse.move(a[0],a[1]);await p6.mouse.down();await p6.mouse.move(a[0]+first[0],a[1]+first[1],{steps:3});await p6.mouse.move(c[0],c[1],{steps:8});await w6(80);};
  let T0=await tb(0),T2=await tb(2);
  await dragTo(T0,[T2[0],T2[1]+T2[2]*0.3],[0,20]);
  ok('sidebar drag shows the drop line',await e6(()=>getComputedStyle(document.querySelector('#thumbs .th-mark')).display==='block'));
  await p6.mouse.up();await w6(250);
  ok('drag a sidebar page to reorder',(await order())==='231456',await order());
  await K6('Control+z');await w6(250);
  ok('undo the move',(await order())==='123456',await order());
  T0=await tb(0);T2=await tb(2);
  await p6.mouse.click(T0[0],T0[1]);await p6.keyboard.down('Control');await p6.mouse.click(T2[0],T2[1]);await p6.keyboard.up('Control');await w6(80);
  ok('Ctrl+click selects several sidebar pages',await e6(()=>__f.PageSel.ids.size===2&&document.querySelectorAll('#thumbs .thumb.sel').length===2));
  const T1=await tb(1);
  await dragTo(T2,[T1[0],T1[1]+T1[2]*0.25],[0,-20]);await p6.mouse.up();await w6(250);
  ok('selected sidebar pages move together',(await order())==='213456',await order());
  await p6.click('#rail [data-group="organize"]');await w6(400);
  ok('Organize shows the page grid in place of the pages and sidebar',await e6(()=>document.querySelectorAll('#org .og-card').length===6&&getComputedStyle(document.querySelector('#side')).display==='none'&&getComputedStyle(document.querySelector('#desk')).visibility==='hidden'));
  ok('Organize strip (with Recognize text, stage 6)',(await p6.$$eval('#strip [data-act],#strip [data-tool]',b=>b.map(x=>x.dataset.act||x.dataset.tool).join()))==='org-insert,org-rotl,org-rotr,org-dup,org-del,org-select,extract,split,ocr');
  ok('grid thumbnails render',await p6.waitForFunction(()=>[...__f.Org.views.values()].every(v=>v.canvas),null,{timeout:10000}).then(()=>true,()=>false));
  const card=i=>e6(i=>{const r=document.querySelectorAll('#org .og-card')[i].getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2,r.width];},i);
  let C=await card(1);await p6.mouse.click(C[0],C[1]);
  C=await card(3);await p6.keyboard.down('Shift');await p6.mouse.click(C[0],C[1]);await p6.keyboard.up('Shift');await w6(80);
  ok('Shift+click selects a range',await e6(()=>__f.PageSel.ids.size===3&&document.querySelectorAll('#org .og-card.sel').length===3)&&(await p6.textContent('#strip .og-count'))==='3 of 6 selected');
  await K6('r');await w6(150);
  ok('R rotates the selected pages',await e6(()=>__f.App.pages.filter(p=>p.rot===90).map(p=>p.si+1).join()==='1,3,4'),await e6(()=>__f.App.pages.map(p=>p.rot)));
  await K6('Control+d');await w6(250);
  ok('Ctrl+D duplicates the selection after it',(await order())==='213413456',await order());
  ok('the copies are selected and have their own ids',await e6(()=>{const P=__f.App.pages,s=__f.PageSel.list().map(p=>P.indexOf(p));return s.join()==='4,5,6'&&new Set(P.map(p=>p.id)).size===9&&P[4].rot===90;}));
  await K6('Delete');await w6(250);
  ok('Delete removes the selected pages',(await order())==='213456'&&await e6(()=>document.querySelectorAll('#org .og-card').length===6),await order());
  const G0=await card(0),G1=await card(1);
  await dragTo(G0,[G1[0]+G1[2]*0.3,G1[1]],[20,0]);
  ok('grid drag shows the drop line',await e6(()=>getComputedStyle(document.querySelector('#org .og-mark')).display==='block'));
  await p6.mouse.up();await w6(250);
  ok('drag a page in the grid to reorder',(await order())==='123456',await order());
  C=await card(0);await p6.mouse.click(C[0],C[1]);await K6('Control+ArrowRight');await w6(200);
  ok('Ctrl+Arrow moves the selected page',(await order())==='213456'&&await e6(()=>document.activeElement?.classList.contains('og-card')),await order());
  await K6('Control+z');await w6(250);
  ok('undo while organizing keeps the keyboard in the grid',(await order())==='123456'&&await e6(()=>document.activeElement?.classList.contains('og-card')),await order());
  C=await card(5);await p6.mouse.click(C[0],C[1]);
  await p6.click('#strip [data-act="org-insert"]');await p6.click('.menu button:has-text("Blank page")');await w6(250);
  ok('insert a blank page after the selection, shaped like it',await e6(()=>{const p=__f.App.pages[6];return __f.App.pages.length===7&&p.src===null&&p.w===612&&p.h===792&&__f.PageSel.has(p.id);}));
  C=await card(0);await p6.mouse.click(C[0],C[1]);
  await p6.click('#strip [data-act="org-insert"]');
  const [fc7]=await Promise.all([p6.waitForEvent('filechooser'),p6.click('.menu button:has-text("PDF or images")')]);
  await fc7.setFiles(path.join(process.argv[2],'test.pdf'));
  await p6.waitForFunction(()=>__f.App.pages.length===9,null,{timeout:10000}).catch(()=>{});await w6(200);
  ok('insert a PDF after the selected page',await e6(()=>{const P=__f.App.pages;return P.length===9&&P[1].src!==P[0].src&&P[2].src===P[1].src&&__f.PageSel.ids.size===2&&document.querySelectorAll('#org .og-card').length===9;}));
  ok('notes stay upright when their page rotates',await e6(()=>{const p=__f.App.pages[0];p.objs.push({id:'n1',type:'note',x:10,y:10,w:20,h:20,rot:0,ann:{by:'t',at:0,txt:''}});__f.Pages.rotate([p],90);
    const R=((p.rot0||0)+p.rot)%360;return p.objs.find(o=>o.id==='n1').rot===(R?360-R:0);}));
  C=await card(3);await p6.mouse.dblclick(C[0],C[1]);await w6(400);
  ok('double-click opens the page where you came from',await e6(()=>__f.App.group==='view'&&__f.App.cur===3&&!document.querySelector('#app').classList.contains('organizing')));
  const T3=await tb(3);await p6.mouse.click(T3[0],T3[1],{button:'right'});await w6(100);
  ok('right-click a sidebar page for page actions',await e6(()=>[...document.querySelectorAll('.menu button')].some(b=>b.textContent.includes('Insert blank page after'))));
  /* an object dragged onto a page with another rotation keeps its place and look on screen (C1-4) */
  await e6(()=>{const f=__f,p=f.App.pages[3],q=f.App.pages[4];f.Pages.rotate([q],90);f.History.push('Add box');p.objs.push({id:'xr1',type:'shape',shape:'rect',stroke:'#1F5FD6',sw:3,fill:'#9DB8F0',x:60,y:60,w:300,h:300,rot:0});f.objsChanged(p);f.Sel.set(p.id,['xr1']);f.setZoom(0.4);f.goToPage(3);});await w6(1200);
  const xr=await e6(()=>{const f=__f,v=f.Viewer.views.get(f.App.pages[3].id),w=f.Viewer.views.get(f.App.pages[4].id),a=f.nativeToClient(v,110,330),r=w.wrap.getBoundingClientRect();return {a:[a.x,a.y],b:[r.left+r.width/2,r.top+r.height/2]};});
  await p6.mouse.move(...xr.a);await p6.mouse.down();await p6.mouse.move(xr.a[0]+10,xr.a[1]+30,{steps:3});await p6.keyboard.down('Control');await p6.mouse.move(...xr.b,{steps:60});await p6.mouse.up();await p6.keyboard.up('Control');await w6(250);
  const xr2=await e6(([bx,by])=>{const f=__f,q=f.App.pages[4],o=q.objs.find(o=>o.id==='xr1');if(!o) return {where:'gone'};const c=f.nativeToClient(f.Viewer.views.get(q.id),o.x+o.w/2,o.y+o.h/2),R=((q.rot0||0)+q.rot)%360;return {dx:c.x-bx,dy:c.y-by,look:((o.rot||0)+R)%360,R};},xr.b);
  ok('an object dragged onto a turned page keeps its place and look (C1-4)',!!xr2&&Math.abs(xr2.dx-40)<8&&Math.abs(xr2.dy+48)<8&&xr2.look===0,[xr,xr2]);
  /* a measurement dragged onto a turned page keeps rot 0: its writer and label drag don't read rot (V6) */
  await e6(()=>{const f=__f,p=f.App.pages[3];const o=__fi.MeasureT.make(p,'dist',[100,100,260,100]);window.__xm=o.id;f.Sel.set(p.id,[o.id]);f.goToPage(3);});await w6(500);
  const xm=await e6(()=>{const f=__f,p=f.App.pages[3],o=p.objs.find(o=>o.id===window.__xm),v=f.Viewer.views.get(p.id),w=f.Viewer.views.get(f.App.pages[4].id),a=f.nativeToClient(v,o.x+o.w/2,o.y+o.h/2),r=w.wrap.getBoundingClientRect();return {a:[a.x,a.y],b:[r.left+r.width/2,r.top+r.height/2]};});
  await p6.mouse.move(...xm.a);await p6.mouse.down();await p6.mouse.move(xm.a[0]+10,xm.a[1]+30,{steps:3});await p6.keyboard.down('Control');await p6.mouse.move(...xm.b,{steps:60});await p6.mouse.up();await p6.keyboard.up('Control');await w6(250);
  const xm2=await e6(()=>{const q=__f.App.pages[4],o=q.objs.find(o=>o.id===window.__xm);return o&&{rot:o.rot||0,pts:o.pts.join()};});
  ok('a measurement dragged onto a turned page keeps rot 0 (V6)',!!xm2&&xm2.rot===0&&xm2.pts==='6,6,166,6',xm2);
  await e6(()=>{const f=__f,q=f.App.pages[4];q.objs=q.objs.filter(o=>o.id!==window.__xm);f.objsChanged(q);f.Sel.clear();});
  await e6(()=>{const f=__f,q=f.App.pages[4];q.objs=q.objs.filter(o=>o.id!=='xr1');f.objsChanged(q);f.Pages.rotate([q],270);f.setZoom(1);f.goToPage(3);});await w6(300);
  await K6('Escape');
  await e6(async()=>{const c=document.createElement('canvas');c.width=200;c.height=100;c.getContext('2d').fillRect(0,0,200,100);
    const bl=await new Promise(r=>c.toBlob(r,'image/png')),a=await __f.Img.load(new File([bl],'t.png',{type:'image/png'})),p=__f.App.pages[__f.App.cur];
    __f.History.push('Add image');p.objs.push({id:'im1',type:'image',asset:__f.Img.adopt(a),x:100,y:100,w:200,h:100,rot:0});__f.objsChanged(p);__f.Sel.set(p.id,['im1']);});
  await w6(250);
  const hd=k=>e6(k=>{const r=document.querySelector(`#selo .so-h[data-h="${k}"]`).getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2];},k);
  const size=()=>e6(()=>{const o=__f.Sel.objs()[0];return [o.w,o.h];});
  let H6=await hd('e');await dragTo(H6,[H6[0]+60,H6[1]],[10,0]);await p6.mouse.up();await w6(120);
  const S1=await size();ok('dragging an image edge stretches it',S1[0]>230&&Math.abs(S1[1]-100)<0.5,S1);
  H6=await hd('se');await dragTo(H6,[H6[0]+50,H6[1]+10],[10,2]);await p6.mouse.up();await w6(120);
  const S2=await size();ok('dragging an image corner keeps its proportions',S2[0]>S1[0]+5&&Math.abs(S2[0]/S2[1]-S1[0]/S1[1])<0.01,[S1,S2]);
  /* ----- v1.2.0 step A: split buttons (Shapes, Measure) and the Annotate layout ----- */
  {
    const pS=await b.newPage({viewport:{width:1500,height:900}});pS.on('pageerror',e=>errs.push(e.message));
    const eS=(f,a)=>pS.evaluate(f,a),wS=ms=>pS.waitForTimeout(ms);
    const openS=async()=>{await pS.goto('http://127.0.0.1:'+HP+'/index.html');await pS.waitForFunction(()=>window.__f);
      const [fcS]=await Promise.all([pS.waitForEvent('filechooser'),pS.click('#hmain .tile[data-act="open"]')]);await fcS.setFiles(path.join(process.argv[2],'test.pdf'));
      await pS.waitForFunction(()=>__f.App.pages.length===2);await pS.click('#rail [data-group="comment"]');await wS(300);};
    const mainS=id=>eS(id=>{const m=document.querySelector(`#strip .split[data-split="${id}"] .main`);return {tool:m.dataset.tool,pressed:m.getAttribute('aria-pressed'),lit:m.parentElement.classList.contains('on'),lbl:m.textContent};},id);
    const menuS=async id=>{await pS.click(`#strip .split[data-split="${id}"] .arrow`);await wS(250);
      return eS(()=>[...document.querySelectorAll('.menu>*')].map(x=>x.tagName==='HR'?'-':x.children[1].textContent+(x.querySelector('.kbd')?' '+x.querySelector('.kbd').textContent:'')+(x.getAttribute('aria-checked')==='true'?' *':'')));};
    await openS();
    const ordS=await eS(()=>[...document.querySelectorAll('#strip>.tool[data-tool],#strip>.split,#strip>.sep')].map(x=>x.classList.contains('sep')?'|':x.dataset.split||x.dataset.tool).join());
    ok('Annotate strip: Select, Hand | Note, Stamp, Highlight, Underline, Strikethrough | Pen, Eraser | Text box, Shapes, Measure',ordS==='select,hand,|,note,stamp,highlight,underline,strike,|,pen,eraser,|,textbox,shapes,measure',ordS);
    ok('the shortcut helper flattens the split members into the group’s tools',await eS(()=>__f.groupTools(__f.Groups.find(g=>g.id==='comment')).join())==='note,stamp,highlight,underline,strike,pen,eraser,textbox,rect,ellipse,line,arrow,mdist,mperim,marea,mscale');
    const m0S=await mainS('shapes'),m1S=await mainS('measure');
    ok('split buttons start on their first member, not lit',m0S.tool==='rect'&&m0S.pressed==='false'&&!m0S.lit&&m1S.tool==='mdist'&&/Distance/.test(m1S.lbl),[m0S,m1S]);
    const shS=await menuS('shapes');
    ok('the Shapes menu lists its members with their keys',shS.join()==='Rectangle R,Ellipse O,Line L,Arrow A',shS);
    await SHOT(pS,'shot-split-shapes-menu.png',{clip:{x:0,y:40,width:1500,height:330}});
    await pS.click('.menu button:has(>span:text-is("Line"))');await wS(150);
    const lnS=await mainS('shapes');
    ok('choosing Line from the menu makes it the tool and the main part, lit',await eS(()=>__f.App.tool)==='line'&&lnS.tool==='line'&&lnS.pressed==='true'&&lnS.lit&&/Line/.test(lnS.lbl),lnS);
    ok('the arrow reopens the menu with Line checked',(await menuS('shapes')).join()==='Rectangle R,Ellipse O,Line L *,Arrow A','a tick means the tool in use');
    await pS.keyboard.press('Escape');await wS(100);
    await pS.click('#desk',{position:{x:5,y:5}});
    await pS.keyboard.press('r');await wS(80);const kR=await mainS('shapes');
    await pS.keyboard.press('a');await wS(80);const kA=await mainS('shapes');
    await pS.keyboard.press('l');await wS(80);const kL=await mainS('shapes');
    await pS.keyboard.press('d');await wS(80);const kD=await mainS('measure'),kDs=await mainS('shapes');
    ok('the main part follows R, then A, then L, then D (Measure lights, Shapes stays on Line, unlit)',kR.tool==='rect'&&kR.pressed==='true'&&kA.tool==='arrow'&&kL.tool==='line'&&kD.tool==='mdist'&&kD.pressed==='true'&&kDs.tool==='line'&&kDs.pressed==='false'&&!kDs.lit,[kR,kA,kL,kD,kDs]);
    await eS(()=>__f.setTool('ellipse'));await wS(80);const sE=await mainS('shapes');
    ok('setTool from code moves the main part too',sE.tool==='ellipse'&&sE.pressed==='true'&&/Ellipse/.test(sE.lbl),sE);
    await pS.keyboard.press('v');await wS(80);const sV=await mainS('shapes');
    ok('Select leaves the main part on the last member, unlit',sV.tool==='ellipse'&&sV.pressed==='false'&&!sV.lit&&await eS(()=>__f.App.tool)==='select',sV);
    const shV=await menuS('shapes');await pS.keyboard.press('Escape');await wS(100);
    ok('with Select in use no member is ticked, though the main part shows Ellipse',shV.join()==='Rectangle R,Ellipse O,Line L,Arrow A',shV);
    const msS=await menuS('measure');
    ok('the Measure menu: Distance, Perimeter, Area, a separator, Scale, nothing ticked while Select is in use',msS.join()==='Distance D,Perimeter,Area,-,Scale',msS);
    {const exS=()=>eS(()=>document.querySelector('#strip .split[data-split="measure"] .arrow').getAttribute('aria-expanded'));
      ok('the arrow says aria-expanded true while its menu is open',await exS()==='true');
      await pS.keyboard.press('Escape');await wS(100);
      ok('Escape closes the menu, returns the focus to the arrow and the arrow says aria-expanded false',await exS()==='false'&&await eS(()=>document.activeElement===document.querySelector('#strip .split[data-split="measure"] .arrow')),await eS(()=>document.activeElement.outerHTML.slice(0,80)));
      await pS.keyboard.press('Enter');await wS(150);
      ok('Enter on the arrow opens the menu again',await pS.$('.menu')!==null);
      await pS.click('#strip .split[data-split="measure"] .main');await wS(150);
      ok('a click on the main part closes the menu and makes its member the tool',await pS.$('.menu')===null&&await eS(()=>__f.App.tool)==='mdist'&&await exS()==='false');
      await eS(()=>__f.setTool('select'));await wS(80);}
    /* a tool key pressed while a split's menu is open closes it, the arrow keeps the focus */
    {await eS(()=>{__f.setTool('select');document.querySelector('#strip .split[data-split="shapes"] .arrow').focus();});await wS(80);
      await pS.keyboard.press('Enter');await wS(250);
      const bdO=await pS.$('.menu')!==null;
      await pS.keyboard.press('o');await wS(250);
      const bdS=await eS(()=>{const ar=document.querySelector('#strip .split[data-split="shapes"] .arrow');return {menu:!!document.querySelector('.menu'),tool:__f.App.tool,ex:ar.getAttribute('aria-expanded'),onArrow:document.activeElement===ar};});
      ok('a tool key pressed with a split’s menu open closes it: Ellipse is the tool, the arrow has the focus and says aria-expanded false',bdO&&!bdS.menu&&bdS.tool==='ellipse'&&bdS.ex==='false'&&bdS.onArrow,bdS);
      await eS(()=>__f.setTool('select'));await wS(80);}
    await menuS('measure');
    await SHOT(pS,'shot-split-measure-menu.png',{clip:{x:0,y:40,width:1500,height:330}});
    await pS.click('.menu button:has(>span:text-is("Perimeter"))');await wS(120);
    const pmS=await mainS('measure');
    ok('Perimeter from the menu is the tool and the main part',await eS(()=>__f.App.tool)==='mperim'&&pmS.tool==='mperim'&&pmS.pressed==='true',pmS);
    await pS.click('#strip .split[data-split="measure"] .arrow');await wS(150);await pS.click('.menu button:has(>span:text-is("Scale"))');await pS.waitForSelector('.dlg');await wS(200);
    const scS=await mainS('measure');
    ok('Scale from the menu opens its dialog and never becomes the main part',scS.tool==='mperim'&&await eS(()=>__f.App.tool)==='mperim'&&await pS.$('.dlg footer .btn.primary')!==null,scS);
    await pS.keyboard.press('Escape');await wS(200);
    await pS.click('#strip .split[data-split="shapes"] .main');await wS(100);
    ok('clicking the main part picks its member',await eS(()=>__f.App.tool)==='ellipse');
    ok('the last members used are kept in Prefs',await eS(()=>[__f.Prefs.get('split-shapes'),__f.Prefs.get('split-measure')].join())==='ellipse,mperim');
    await openS();
    const rlS=[await mainS('shapes'),await mainS('measure')];
    ok('after a reload the split buttons are on their last members',rlS[0].tool==='ellipse'&&rlS[1].tool==='mperim'&&rlS[0].pressed==='false',rlS);
    await pS.click('#desk',{position:{x:5,y:5}});await pS.keyboard.press('Shift+Slash');await pS.waitForSelector('.dlg .ks');await wS(250);
    const ksS=await eS(()=>{const s=[...document.querySelectorAll('.ks-sec')].find(x=>x.querySelector('h3')?.textContent==='Annotate tools');return s?[...s.querySelectorAll('.ks-row')].map(r=>r.querySelector('.ks-l').textContent+':'+r.querySelector('kbd').textContent).join():'';});
    ok('the shortcut sheet has a row for a tool’s key pressed again',await eS(()=>__f.Help.sections().flatMap(([t,r])=>r).some(x=>/options of the tool in use/.test(x[0])&&x[1][0]==='Its key again')));
    ok('the shortcut sheet still lists every Annotate tool key',['Note:N','Stamp:M','Highlight:K','Underline:U','Pen:P','Text box:X','Rectangle:R','Ellipse:O','Line:L','Arrow:A','Distance:D'].every(x=>ksS.includes(x)),ksS);
    await pS.keyboard.press('Escape');
    await pS.close();
  }
  /* ----- v1.2.0 step B: fitting the strip (the Pen pinned, More's separators and split buttons) and the top bar ----- */
  {
    const pB=await b.newPage({viewport:{width:1500,height:900}});pB.on('pageerror',e=>errs.push(e.message));
    const eB=(f,a)=>pB.evaluate(f,a),wB=ms=>pB.waitForTimeout(ms);
    await pB.goto('http://127.0.0.1:'+HP+'/index.html');await pB.waitForFunction(()=>window.__f);
    const [fcB]=await Promise.all([pB.waitForEvent('filechooser'),pB.click('#hmain .tile[data-act="open"]')]);await fcB.setFiles(path.join(process.argv[2],'test.pdf'));
    await pB.waitForFunction(()=>__f.App.pages.length===2);await pB.click('#rail [data-group="comment"]');await wB(300);
    const stripB=()=>eB(()=>{const s=document.querySelector('#strip'),sr=s.getBoundingClientRect(),pen=s.querySelector('[data-tool="pen"]'),pr=pen.getBoundingClientRect(),era=s.querySelector('[data-tool="eraser"]'),er=era.getBoundingClientRect();
      const hid=[...s.querySelectorAll(':scope>.ovf')].filter(x=>!x.classList.contains('sep')).map(x=>x.dataset.split||x.dataset.tool||x.dataset.act);
      const cmpB=[...s.querySelectorAll('.tool.cmp,.split .main.cmp')].filter(x=>!x.classList.contains('ovf')&&!x.closest('.ovf')).map(x=>({id:x.dataset.tool||x.dataset.act,tc:x.classList.contains('tc'),lbl:getComputedStyle(x.querySelector('.lbl')).display!=='none'}));
      return {cmpB,fit:s.scrollWidth<=s.clientWidth+1,more:!!s.querySelector(':scope>.more'),hid,penShown:!pen.classList.contains('ovf')&&pr.width>0&&pr.left>=sr.left-1&&pr.right<=sr.right+1,eraserShown:!era.classList.contains('ovf')&&er.width>0&&er.left>=sr.left-1&&er.right<=sr.right+1,
        seq:[...s.children].filter(x=>!x.classList.contains('ovf')&&!x.classList.contains('more')&&!x.classList.contains('note')).map(x=>x.classList.contains('sep')?'s':x===pen?'p':x===era?'e':'i').join('')};});
    const moreB=async()=>{await pB.click('#strip .more');await wB(250);
      const r=await eB(()=>[...document.querySelectorAll('.menu>*')].map(x=>x.tagName==='HR'?'-':x.querySelector('span:not(.ck):not(.kbd)').textContent));
      await pB.keyboard.press('Escape');await wB(80);return r;};
    const sepsOk=m=>m[0]!=='-'&&m[m.length-1]!=='-'&&!m.some((x,i)=>x==='-'&&m[i-1]==='-');
    const resB={};
    for(const w of [2560,1920,1440,1280,1101,1024,900,768,700,390]){
      await pB.setViewportSize({width:w,height:900});await wB(450);
      const st=await stripB();let menu=null;
      if(st.more) menu=await moreB();
      resB[w]={...st,menu};
      if(w===1280||w===1101||w===1024) await SHOT(pB,`shot-strip-annotate-${w}.png`,{clip:{x:0,y:0,width:w,height:130}});
      if(w===2560||w===390){await SHOT(pB,`shot-strip-${w}.png`,{clip:{x:0,y:0,width:w,height:130}});
        if(w===390&&st.more){await pB.click('#strip .more');await wB(250);await SHOT(pB,'shot-strip-390-more.png');await pB.keyboard.press('Escape');}}
    }
    {await pB.setViewportSize({width:390,height:900});await wB(450);
      const ckB=async()=>{await pB.click('#strip .more');await wB(250);
        const r=await eB(()=>({ex:document.querySelector('#strip .more').getAttribute('aria-expanded'),ck:[...document.querySelectorAll('.menu [aria-checked="true"]')].map(x=>x.querySelector('span:not(.ck):not(.kbd)').textContent)}));
        return r;};
      await eB(()=>__f.setTool('select'));await wB(80);
      const c0B=await ckB();await pB.keyboard.press('Escape');await wB(100);
      const hasLineB=await eB(()=>!!document.querySelector('#strip .split[data-split="shapes"].ovf'));
      if(hasLineB){
        await pB.click('#strip .more');await wB(250);await pB.click('.menu button:has(>span:text-is("Line"))');await wB(150);
        const c1B=await ckB();await pB.keyboard.press('Escape');await wB(100);
        const exB=await eB(()=>document.querySelector('#strip .more').getAttribute('aria-expanded'));
        ok('More ticks only the tool in use: nothing with Select, only Line after choosing Line (no tick on Rectangle or Distance)',c0B.ck.length===0&&c1B.ck.join()==='Line'&&c0B.ex==='true'&&c1B.ex==='true'&&exB==='false',[c0B,c1B,exB]);
        await eB(()=>__f.setTool('select'));await wB(80);
      }else ok('More ticks only the tool in use (Shapes was not hidden at 390 px)',false,c0B);}
    /* a tool key pressed while More's menu is open closes it; with Rectangle the split's main part, L makes Line it, the strip
       re-fits and More is replaced: the new More (not the old node) has the focus and says aria-expanded false (BE1) */
    {await eB(()=>{__f.setTool('rect');__f.setTool('select');document.querySelector('#strip .more').focus();});await wB(150);
      const bdPre=await eB(()=>{document.querySelector('#strip .more').dataset.bdOld='1';return document.querySelector('#strip .split[data-split="shapes"] .main,#strip [data-tool="rect"]')?.dataset.tool||'hidden';});
      await pB.keyboard.press('Enter');await wB(250);
      const bdOpen=await pB.$('.menu')!==null;
      await pB.keyboard.press('l');await wB(300);
      const bdn=await eB(()=>{const m=document.querySelector('#strip .more'),a=document.activeElement;return {menu:!!document.querySelector('.menu'),tool:__f.App.tool,ex:m?.getAttribute('aria-expanded'),onMore:a===m,fresh:!!m&&!m.dataset.bdOld,split:__f.Prefs.get('split-shapes',null),body:a===document.body};});
      ok('a tool key pressed with More open (Shapes shows Rectangle, L picks Line) closes the menu, and the rebuilt More has aria-expanded false and the focus',bdOpen&&!bdn.menu&&bdn.tool==='line'&&bdn.split==='line'&&bdn.ex==='false'&&bdn.onMore&&bdn.fresh,[bdPre,bdn]);
      await eB(()=>__f.setTool('select'));await wB(80);}
    /* a choice made with the keyboard in More's menu leaves the focus in the strip (BEN3) */
    {await eB(()=>{__f.setTool('select');document.querySelector('#strip .more').focus();});await wB(100);
      await pB.keyboard.press('Enter');await wB(250);
      for(let i=0;i<40;i++){if(await eB(()=>document.activeElement.textContent.trim().startsWith('Line'))) break;await pB.keyboard.press('ArrowDown');}
      await pB.keyboard.press('Enter');await wB(300);
      const bn3=await eB(()=>{const a=document.activeElement;return {menu:!!document.querySelector('.menu'),tool:__f.App.tool,inStrip:!!a?.closest('#strip')||a?.id==='strip',more:a===document.querySelector('#strip .more'),body:a===document.body};});
      ok('a keyboard choice in More (Line) makes the tool and keeps the focus in the strip, not on the page body',!bn3.menu&&bn3.tool==='line'&&bn3.inStrip&&!bn3.body,bn3);
      await eB(()=>__f.setTool('select'));await wB(80);}
    /* a tool key that changes a hidden split's main part re-fits the strip and rebuilds More: the focus it had stays on the live More (BGN2) */
    {await pB.setViewportSize({width:390,height:900});await wB(450);
      await eB(()=>{__f.setTool('rect');__f.setTool('select');const m=document.querySelector('#strip .more');m.dataset.bgOld='1';m.focus();});await wB(100);
      await pB.keyboard.press('o');await wB(350);
      const bgn2=await eB(()=>{const m=document.querySelector('#strip .more'),a=document.activeElement;return {tool:__f.App.tool,split:__f.Prefs.get('split-shapes',null),fresh:!!m&&!m.dataset.bgOld,onMore:a===m,body:a===document.body};});
      ok('a tool key (O: Ellipse) that changes a hidden split main part re-fits the strip and the focus is on the new More, not body',bgn2.tool==='ellipse'&&bgn2.split==='ellipse'&&bgn2.fresh&&bgn2.onMore,bgn2);
      await eB(()=>__f.setTool('select'));await wB(80);}
    /* the split's arrow menu shed into More while it is open (BEN2): the focus goes to More, not body */
    {let wLast=0,wShed=0;
      for(let w=1500;w>=500;w-=20){await pB.setViewportSize({width:w,height:900});await wB(200);
        const shown=await eB(()=>{const sp=document.querySelector('#strip .split[data-split="shapes"]');return !!sp&&!sp.classList.contains('ovf');});
        if(shown) wLast=w;else if(wLast){wShed=w;break;}}
      let bn2=null;
      if(wLast&&wShed){
        await pB.setViewportSize({width:wLast,height:900});await wB(300);
        await eB(()=>{__f.setTool('select');document.querySelector('#strip .split[data-split="shapes"] .arrow').focus();});
        await pB.keyboard.press('Enter');await wB(200);
        const open0=await pB.$('.menu')!==null;
        await pB.setViewportSize({width:wShed,height:900});await wB(500);
        bn2=await eB(()=>{const a=document.activeElement;return {menu:!!document.querySelector('.menu'),onMore:a===document.querySelector('#strip .more'),inStrip:!!a?.closest('#strip')||a?.id==='strip',body:a===document.body};});
        bn2.open0=open0;
      }
      ok('a split’s arrow menu open while the window narrows until the split goes into More: no menu is left and the focus is on More, never on the page body',!!bn2&&bn2.open0&&!bn2.menu&&bn2.inStrip&&!bn2.body&&bn2.onMore,[wLast,wShed,bn2]);
      await pB.setViewportSize({width:1500,height:900});await wB(400);await eB(()=>__f.setTool('select'));}
    /* a keyboard choice in a split's arrow menu leaves the focus on the arrow (BEN3) */
    {await eB(()=>{__f.setTool('select');document.querySelector('#strip .split[data-split="shapes"] .arrow').focus();});await wB(100);
      await pB.keyboard.press('Enter');await wB(250);
      for(let i=0;i<20;i++){if(await eB(()=>document.activeElement.textContent.trim().startsWith('Ellipse'))) break;await pB.keyboard.press('ArrowDown');}
      await pB.keyboard.press('Enter');await wB(250);
      const bn3b=await eB(()=>{const a=document.activeElement;return {menu:!!document.querySelector('.menu'),tool:__f.App.tool,arrow:!!a?.matches('#strip .split[data-split="shapes"] .arrow'),body:a===document.body};});
      ok('a keyboard choice in the Shapes arrow menu (Ellipse) makes the tool and leaves the focus on the arrow, not the page body',!bn3b.menu&&bn3b.tool==='ellipse'&&bn3b.arrow&&!bn3b.body,bn3b);
      await eB(()=>__f.setTool('select'));await wB(80);}
    /* a choice made with the mouse leaves the focus alone: Space pans afterwards instead of reopening the menu (BF1) */
    {await eB(()=>__f.setTool('select'));await wB(80);
      await pB.click('#strip .split[data-split="shapes"] .arrow');await wB(200);
      await pB.click('.menu button:has(>span:text-is("Ellipse"))');await wB(250);
      await pB.keyboard.press('Space');await wB(250);
      const bf1a=await eB(()=>{const a=document.activeElement;return {tool:__f.App.tool,menu:!!document.querySelector('.menu'),arrow:!!a?.matches('#strip .split[data-split="shapes"] .arrow'),body:a===document.body};});
      ok('a mouse choice in the Shapes arrow menu (Ellipse) makes the tool, doesn’t put the focus on the arrow, and Space opens no menu',bf1a.tool==='ellipse'&&!bf1a.menu&&!bf1a.arrow,bf1a);
      await eB(()=>__f.setTool('select'));await wB(80);
      await pB.setViewportSize({width:390,height:900});await wB(400);
      await pB.click('#strip .more');await wB(200);
      await pB.click('.menu button:has(>span:text-is("Line"))');await wB(250);
      await pB.keyboard.press('Space');await wB(250);
      const bf1b=await eB(()=>{const a=document.activeElement;return {tool:__f.App.tool,menu:!!document.querySelector('.menu'),more:a===document.querySelector('#strip .more')};});
      ok('a mouse choice of Line in More (390 px) makes the tool, doesn’t put the focus on More, and Space opens no menu',bf1b.tool==='line'&&!bf1b.menu&&!bf1b.more,bf1b);
      await pB.setViewportSize({width:1500,height:900});await wB(400);await eB(()=>__f.setTool('select'));await wB(80);}
    /* a dialog a strip menu's keyboard choice opens gives the focus back to the arrow, and to More, when it closes (BF2) */
    {await eB(()=>{__f.setTool('select');document.querySelector('#strip .split[data-split="measure"] .arrow').focus();});await wB(100);
      await pB.keyboard.press('Enter');await wB(250);
      for(let i=0;i<20;i++){if(await eB(()=>document.activeElement.textContent.trim().startsWith('Scale'))) break;await pB.keyboard.press('ArrowDown');}
      await pB.keyboard.press('Enter');await pB.waitForSelector('.dlg');await wB(300);
      const bf2o=await eB(()=>!!document.activeElement?.closest('.dlg'));
      await pB.keyboard.press('Escape');await wB(400);
      const bf2=await eB(()=>{const a=document.activeElement;return {dlg:!!document.querySelector('.dlg'),arrow:!!a?.matches('#strip .split[data-split="measure"] .arrow'),body:a===document.body};});
      ok('Scale chosen from the Measure arrow with the keyboard: the dialog has the focus, and Escape gives it back to the arrow',bf2o&&!bf2.dlg&&bf2.arrow&&!bf2.body,[bf2o,bf2]);
      await pB.setViewportSize({width:390,height:900});await wB(400);
      await eB(()=>{__f.setTool('select');document.querySelector('#strip .more').focus();});await wB(100);
      await pB.keyboard.press('Enter');await wB(250);
      for(let i=0;i<40;i++){if(await eB(()=>document.activeElement.textContent.trim().startsWith('Scale'))) break;await pB.keyboard.press('ArrowDown');}
      await pB.keyboard.press('Enter');await pB.waitForSelector('.dlg');await wB(300);
      await pB.keyboard.press('Escape');await wB(400);
      const bf2b=await eB(()=>{const a=document.activeElement;return {dlg:!!document.querySelector('.dlg'),more:a===document.querySelector('#strip .more'),body:a===document.body};});
      ok('Scale chosen from More (390 px) with the keyboard: Escape in the dialog gives the focus back to More',!bf2b.dlg&&bf2b.more&&!bf2b.body,bf2b);
      await pB.setViewportSize({width:1500,height:900});await wB(400);await eB(()=>__f.setTool('select'));await wB(80);}
    /* a strip menu open while the group changes under it (Ctrl+F in Organize) is closed, and the focus isn't body (BEN1) */
    {await pB.click('#rail [data-group="organize"]');await wB(400);
      await eB(()=>document.querySelector('#strip [data-act="org-select"]').focus());
      await pB.keyboard.press('Enter');await wB(250);
      const bn1o=await pB.$('.menu')!==null;
      await pB.keyboard.press('Control+f');await wB(400);
      const bn1=await eB(()=>{const a=document.activeElement;return {menu:!!document.querySelector('.menu'),body:a===document.body,tag:a?.tagName,group:__f.App.group};});
      ok('in Organize a strip menu open at Ctrl+F is closed with the group change, and the focus isn’t on the page body',bn1o&&!bn1.menu&&!bn1.body&&bn1.group!=='organize',bn1);
      await pB.keyboard.press('Escape');await wB(150);
      /* the renderStrip restorer itself (BFN1): the group changes under an open menu with no find bar to take the focus */
      await pB.click('#rail [data-group="organize"]');await wB(400);
      await eB(()=>document.querySelector('#strip [data-act="org-select"]').focus());
      await pB.keyboard.press('Enter');await wB(250);
      const bfn1o=await pB.$('.menu')!==null;
      await eB(()=>__f.setGroup('view'));await wB(300);
      const bfn1=await eB(()=>{const a=document.activeElement;return {menu:!!document.querySelector('.menu'),body:a===document.body,inStrip:!!a?.closest('#strip')||a?.id==='strip',group:__f.App.group};});
      ok('a strip menu open while the group changes (setGroup, no find bar): the menu is closed and the focus stays in the strip, not on the page body',bfn1o&&!bfn1.menu&&bfn1.inStrip&&!bfn1.body,bfn1);
      await pB.keyboard.press('Escape');await wB(150);
      await pB.click('#rail [data-group="comment"]');await wB(300);}
    ok('Annotate at 2560, 1920, 1440, 1280, 1024, 768 and 390 px: no strip overflow, the Pen and the Eraser always shown (never in More)',Object.values(resB).every(r=>r.fit&&r.penShown&&r.eraserShown&&!(r.menu||[]).includes('Pen')&&!(r.menu||[]).includes('Eraser')),resB);
    ok('a wide window shows the whole strip; a narrow one has More holding the rest (in order, from the end)',!resB[2560].more&&!resB[1920].more&&resB[390].more&&resB[390].hid.length>=5&&!resB[390].hid.includes('pen')&&!resB[390].hid.includes('eraser')&&resB[390].hid.includes('measure'),resB[390]);
    ok('Annotate at 1440 px: every label shows (the Pen, the Eraser, the Shapes and Measure split buttons) and there is no More; at 1280 px there is no More either and the Eraser alone has lost its label (M7: it goes first)',!resB[1440].more&&resB[1440].cmpB.length>=4&&resB[1440].cmpB.every(c=>c.lbl&&!c.tc)&&!resB[1280].more&&resB[1280].cmpB.every(c=>c.id==='eraser'?(!c.lbl&&c.tc):(c.lbl&&!c.tc)),[1440,1280].map(w=>[w,resB[w].more,resB[w].cmpB]));
    ok('where More exists the shed gives labels back: Annotate at 900 and 390 px shows the Pen label (BG1), and 390 px not the Eraser’s',[900,390].every(w=>{const r=resB[w],pen=r.cmpB.find(c=>c.id==='pen');return r.more&&pen&&pen.lbl&&!pen.tc;})&&(()=>{const e=resB[390].cmpB.find(c=>c.id==='eraser');return e&&e.tc&&!e.lbl;})(),[900,390].map(w=>[w,resB[w].cmpB.map(c=>c.id+(c.tc?'-':'+')).join(' ')]));
    ok('compact items lose their labels in M7’s order, the Eraser first, then the others from the end, the Pen last: an item without its label has none after it (the Pen and the Eraser apart), the Eraser keeps its label only when all others do, the Pen is compact only when all others are',Object.values(resB).every(r=>{const pen=r.cmpB.find(c=>c.id==='pen'),era=r.cmpB.find(c=>c.id==='eraser'),o=r.cmpB.filter(c=>c.id!=='pen'&&c.id!=='eraser');return o.every((c,i)=>!c.tc||o.slice(i+1).every(d=>d.tc))&&(!era.tc||true)&&(era.tc||o.every(c=>!c.tc))&&(!pen.tc||(era.tc&&o.every(c=>c.tc)))&&r.cmpB.every(c=>c.lbl===!c.tc);})&&Object.values(resB).some(r=>r.cmpB.find(c=>c.id==='eraser').tc&&r.cmpB.filter(c=>c.id!=='eraser').every(c=>!c.tc)),Object.fromEntries(Object.entries(resB).map(([w,r])=>[w,r.cmpB.map(c=>c.id+(c.tc?'-':'+')).join(' ')])));
    ok('More never has a separator first, last or doubled, and nor does the strip itself',Object.values(resB).every(r=>(!r.menu||sepsOk(r.menu))&&!/^s|s$|ss/.test(r.seq)),resB);
    ok('a separator always stands before the pinned Pen and after the Eraser while a tool follows: they never run straight into Underline, Strikethrough or Text box',Object.values(resB).every(r=>!/ip|ei|pi|ie/.test(r.seq)&&r.seq.includes('pe')),Object.fromEntries(Object.entries(resB).map(([w,r])=>[w,r.seq])));
    ok('More keeps the groups’ separators: members of a hidden split button come in a run between separators, Scale included',Object.values(resB).some(r=>r.menu&&r.menu.includes('Distance')&&r.menu.includes('Scale')&&r.menu[r.menu.indexOf('Rectangle')-1]==='-'&&r.menu[r.menu.indexOf('Distance')-1]==='-'&&r.menu[r.menu.indexOf('Distance')+3]==='-'),Object.values(resB).map(r=>r.menu));
    ok('More has a separator where a group ended (the Pen sits between the groups)',Object.values(resB).some(r=>r.menu&&r.menu.includes('Strikethrough')&&r.menu.includes('Text box')&&!r.menu.includes('Pen')&&r.menu.indexOf('Text box')-r.menu.indexOf('Strikethrough')===2&&r.menu[r.menu.indexOf('Strikethrough')+1]==='-'),Object.values(resB).map(r=>r.menu));
    /* a pinned item holds even if nothing else would fit: shed from the end skips it */
    const pinB=await eB(()=>[__f.Tools.get('pen').pin,document.querySelector('#strip [data-tool="pen"]').classList.contains('pin'),__f.Tools.get('eraser').pin,document.querySelector('#strip [data-tool="eraser"]').classList.contains('pin'),document.querySelector('#strip [data-tool="eraser"]').classList.contains('last')&&!document.querySelector('#strip [data-tool="pen"]').classList.contains('last')]);
    ok('the Pen and the Eraser are pinned (pin on the tool, class pin on its button; the Eraser also marked last)',pinB[0]===true&&pinB[1]===true&&pinB[2]===true&&pinB[3]===true&&pinB[4]===true,pinB);
    /* the top bar */
    const topB=async(w,cls)=>{await pB.setViewportSize({width:w,height:900});await wB(300);return eB(c=>{
      /* the busiest top bar: the lock and the library chip showing */
      for(const id of ['pw-st','lib-st']){const e=document.getElementById(id);if(e) e.hidden=false;}
      const lc=document.getElementById('lib-st');if(lc) lc.className='lib-st '+c;const lt=document.querySelector('#lib-st .lib-tx');if(lt) lt.textContent={ok:'Saved',busy:'Saving…',err:'Not saved',save:'Save'}[c];
      document.getElementById('pg-of').textContent='of 12';document.getElementById('pg-in').value='3';
      const els=[...document.querySelectorAll('#top button,#top .zoomer,#top .pager,#top input')].filter(e=>e.offsetParent).map(e=>[e.dataset.act||e.id||e.className,e.getBoundingClientRect(),e]);
      const bad=[];for(let i=0;i<els.length;i++)for(let j=i+1;j<els.length;j++){const A=els[i][1],B=els[j][1];
        if(A.left<B.right-0.5&&B.left<A.right-0.5&&A.top<B.bottom&&B.top<A.bottom&&!els[i][2].contains(els[j][2])&&!els[j][2].contains(els[i][2])) bad.push([els[i][0],els[j][0],Math.round(A.left)+'-'+Math.round(A.right),Math.round(B.left)+'-'+Math.round(B.right)]);}
      const z=document.querySelector('.zoomer').getBoundingClientRect(),o=a=>{const e=document.querySelector(a);if(!e||!e.offsetParent) return false;const r=e.getBoundingClientRect();return z.left<r.right&&r.left<z.right&&z.top<r.bottom&&r.top<z.bottom;};
      const cs=getComputedStyle(document.getElementById('lib-st')),pad=[cs.paddingLeft,cs.paddingRight,cs.marginLeft].join(' ');
      const pr=document.querySelector('#top .t-c').getBoundingClientRect(),tr=document.getElementById('top').getBoundingClientRect();
      const rd=document.querySelector('#top [data-act="redo"]'),fc=[...document.querySelectorAll('#top .t-c>*')].find(e=>e.offsetParent),gap=rd&&fc?Math.round((fc.getBoundingClientRect().left-rd.getBoundingClientRect().right)*10)/10:null;
      return {gap,bad,pad,mid:Math.round(((pr.left+pr.right)-(tr.left+tr.right))/2*10)/10,zoom:!!document.querySelector('.zoomer')?.offsetParent,chip:!!document.getElementById('lib-st')?.offsetParent,zoomHitsSettings:o('#top [data-act="settings"]'),zoomHitsKeys:o('#top [data-act="keys"]'),sw:document.documentElement.scrollWidth,w:innerWidth};},cls||'ok');};
    const tb={};for(const w of [3440,1920,1280,1140,1120,1101,1100,1060,1040,1020,1001,1000,900,860,800,760,600,390,375,360,320]) tb[w]=await topB(w);
    ok('the top bar with a document open: from 3440 down to 360 px no button runs under another (only a box and its own children overlap) or under the zoom box, and the page doesn’t scroll sideways',Object.entries(tb).every(([w,r])=>(w==='320'||r.bad.length===0)&&!r.zoomHitsSettings&&!r.zoomHitsKeys&&r.sw<=r.w),tb);
    /* 360 px is the narrowest supported width (decisions.md): at 320 px the page box and Redo overlap, so 320 only has to stay inside the window */
    ok('the centre group (page number and zoom) stays in the middle of the bar in wide windows (3440, 1920 and 1280 px: within 2 px)',[3440,1920,1280].every(w=>Math.abs(tb[w].mid)<=2),[3440,1920,1280].map(w=>[w,tb[w].mid]));
    const tcB={};for(const w of [1060,1040,1020,1001,480,401,400,390,375,360,320]) for(const c of ['err','save','busy','ok']) tcB[w+c]=await topB(w,c);
    ok('with the lock and each library chip state (Saved, Saving, Not saved, Save) from 1060 to 360 px nothing overlaps, and nothing scrolls sideways down to 320 px',Object.entries(tcB).every(([k,r])=>(parseInt(k)===320||r.bad.length===0)&&r.sw<=r.w),Object.fromEntries(Object.entries(tcB).filter(([k,r])=>(parseInt(k)!==320&&r.bad.length)||r.sw>r.w)));
    ok('at 480 px and narrower the library chip shows in its save and error states and hides in its quiet and busy ones',Object.entries(tcB).filter(([k])=>parseInt(k)<=480).every(([k,r])=>r.chip===/save$|err$/.test(k)),Object.fromEntries(Object.entries(tcB).filter(([k])=>parseInt(k)<=480).map(([k,r])=>[k,r.chip])));
    ok('at 1040 px and narrower the library chip takes its compact padding (5 px each side, a 2 px margin); at 1060 px and wider the wide one (6 px left, 8 px right, 6 px margin)',Object.entries({...tb,...tcB}).every(([k,r])=>r.pad===(parseInt(k)<=1040?'5px 5px 2px':'6px 8px 6px')),Object.fromEntries(Object.entries({...tb,...tcB}).map(([k,r])=>[k,r.pad])));
    ok('at 400 px and narrower the zoom box is hidden in every chip state (pinch and Ctrl+wheel still zoom); at 401 px it shows in the Saved and Saving states',['400','390','375','360','320'].every(w=>['ok','busy','err','save'].every(c=>tcB[w+c].zoom===false))&&tcB['401ok'].zoom&&tcB['401busy'].zoom,Object.fromEntries(Object.entries(tcB).map(([k,r])=>[k,r.zoom])));
    ok('from 400 down to 360 px Redo keeps at least 4 px to the page box in every chip state, at 360 px at least 11 (Undo and Redo lose their 4 px margin at 400 px and narrower), and from 401 up at least 2',Object.entries(tcB).filter(([k])=>parseInt(k)>=360&&parseInt(k)<=480).every(([k,r])=>r.gap!==null&&r.gap>=(parseInt(k)===360?11:parseInt(k)<=400?4:2)),Object.fromEntries(Object.entries(tcB).map(([k,r])=>[k,r.gap])));
    await pB.setViewportSize({width:900,height:700});await wB(300);
    await SHOT(pB,'shot-topbar-900.png',{clip:{x:0,y:0,width:900,height:130}});
    await pB.setViewportSize({width:1500,height:900});await wB(300);
    const edB=await eB(()=>({edit:document.querySelector('#rail [data-group="edit"] svg').innerHTML,pen:document.querySelector('#strip [data-tool="pen"] svg').innerHTML,ann:document.querySelector('#rail [data-group="comment"] svg').innerHTML,ico:__f.Groups.find(g=>g.id==='edit').icon}));
    ok('the Edit group’s rail icon is its own (no longer the pencil of the Pen or Annotate)',edB.edit!==edB.pen&&edB.edit!==edB.ann&&edB.ico==='textcur'&&!/l\.9-4\.1L15\.8 5/.test(edB.edit),edB);
    await pB.setViewportSize({width:1280,height:900});await pB.click('#rail [data-group="edit"]');await wB(500);
    const edL=await eB(()=>{const s=document.querySelector('#strip');return {fit:s.scrollWidth<=s.clientWidth+1,more:!!s.querySelector(':scope>.more'),cmpB:[...s.querySelectorAll('.tool.cmp,.split .main.cmp')].filter(x=>!x.closest('.ovf')).map(x=>({id:x.dataset.tool||x.dataset.act,tc:x.classList.contains('tc'),lbl:getComputedStyle(x.querySelector('.lbl')).display!=='none'}))};});await SHOT(pB,'shot-strip-edit-1280.png',{clip:{x:0,y:0,width:1280,height:130}});
    ok('Edit at 1280 px: the compact tools keep their labels where they fit (the first ones do; the last ones are icons only, in a run from the end) and nothing goes into More',edL.fit&&!edL.more&&edL.cmpB.length>=5&&!edL.cmpB[0].tc&&edL.cmpB.some(c=>c.tc)&&edL.cmpB.every((c,i)=>!c.tc||edL.cmpB.slice(i).every(d=>d.tc)),edL);
    /* the give-back pass also returns other compact items' labels once More exists (its second half, after the Pen): Export at 900 px */
    await pB.setViewportSize({width:900,height:900});await pB.click('#rail [data-group="export"]');await wB(500);
    const exG=await eB(()=>{const s=document.querySelector('#strip');return {fit:s.scrollWidth<=s.clientWidth+1,more:!!s.querySelector(':scope>.more'),cmpB:[...s.querySelectorAll('.tool.cmp,.split .main.cmp')].filter(x=>!x.closest('.ovf')).map(x=>({id:x.dataset.tool||x.dataset.act,tc:x.classList.contains('tc'),lbl:getComputedStyle(x.querySelector('.lbl')).display!=='none'}))};});
    ok('where More exists the shed gives labels back to other compact items too: Export at 900 px has More and Password labelled (BG1)',exG.fit&&exG.more&&exG.cmpB.some(c=>c.id==='protect'&&c.lbl&&!c.tc),exG);
    await pB.close();
  }
  /* ----- v1.2.0 step C: disabled buttons (the strip follows each action's on()) ----- */
  {
    const pC=await b.newPage({viewport:{width:1500,height:900}});pC.on('pageerror',e=>errs.push(e.message));
    const eC=(f,a)=>pC.evaluate(f,a),wC=ms=>pC.waitForTimeout(ms);
    await pC.goto('http://127.0.0.1:'+HP+'/index.html');await pC.waitForFunction(()=>window.__f);
    const [fcC]=await Promise.all([pC.waitForEvent('filechooser'),pC.click('#hmain .tile[data-act="open"]')]);await fcC.setFiles(path.join(process.argv[2],'test.pdf'));
    await pC.waitForFunction(()=>__f.App.pages.length===2);await wC(300);
    const dis=sel=>eC(s=>{const b=document.querySelector(s);return b?b.disabled:null;},sel);
    await pC.click('#rail [data-group="edit"]');await wC(200);
    ok('Remove crop is disabled on an uncropped document',await dis('#strip [data-act="uncrop"]')===true);
    await SHOT(pC,'shot-strip-disabled-edit.png',{clip:{x:0,y:40,width:1500,height:90}});
    await eC(()=>{const p=__f.App.pages[0];__f.Pages.begin('Crop page');p.crop={x:20,y:20,w:200,h:200};__f.Pages.done(p.id);});await wC(300);
    ok('Remove crop is enabled once the page is cropped',await dis('#strip [data-act="uncrop"]')===false);
    await pC.click('#strip [data-act="uncrop"]');await wC(300);
    ok('Remove crop is disabled again after Remove crop',await dis('#strip [data-act="uncrop"]')===true&&await eC(()=>!__f.App.pages[0].crop));
    await pC.click('#top [data-act="undo"]');await wC(300);
    ok('Undo of Remove crop enables it again',await dis('#strip [data-act="uncrop"]')===false);
    await pC.click('#top [data-act="undo"]');await wC(300);
    ok('Undo of the crop disables Remove crop',await dis('#strip [data-act="uncrop"]')===true);
    await pC.click('#top [data-act="redo"]');await wC(300);
    ok('Redo of the crop enables it',await dis('#strip [data-act="uncrop"]')===false);
    await eC(()=>__f.setGroup('organize'));await wC(300);
    await eC(()=>__f.setGroup('edit'));await wC(200);
    ok('Organize leaves a hidden one-page selection behind (so the next check tests the page in view)',await eC(()=>__f.PageSel.ids.size===1));
    ok('Remove crop follows the current page (page 2 is not cropped)',await eC(()=>{__f.goToPage(1);return null;})===null&&(await wC(300),await dis('#strip [data-act="uncrop"]'))===true,await eC(()=>({cur:__f.App.cur,sel:[...__f.PageSel.ids].length,crop:__f.App.pages.map(p=>!!p.crop),dis:[...document.querySelectorAll('#strip [data-act]')].map(b=>b.dataset.act+':'+b.disabled).join()})));
    await eC(()=>__f.goToPage(0));await wC(300);
    ok('Remove crop is enabled again on the cropped page',await dis('#strip [data-act="uncrop"]')===false);
    /* the real path, with a hidden one-page selection: a sidebar click selects page 1, then the Crop tool crops page 2 */
    {
      const cdrag=async i=>{await eC(n=>__f.goToPage(n),i);await wC(400);const r=await eC(n=>{const v=__f.Viewer.views.get(__f.App.pages[n].id),b=v.pg.getBoundingClientRect();return [b.left,b.top,b.width,b.height];},i);
        await pC.mouse.move(r[0]+r[2]*0.2,r[1]+r[3]*0.2);await pC.mouse.down();await pC.mouse.move(r[0]+r[2]*0.7,r[1]+r[3]*0.7,{steps:6});await pC.mouse.up();await wC(400);};
      await eC(()=>{const p=__f.App.pages[0];p.crop=null;__f.PageSel.clear();__f.Viewer.build();});await wC(400);
      await pC.click('#thumbs .thumb >> nth=0');await wC(200);
      ok('a sidebar click selects one page, which the sidebar does not mark',await eC(()=>__f.PageSel.ids.size===1&&!document.querySelector('#thumbs .thumb.sel')));
      await eC(()=>__f.setTool('crop'));await cdrag(1);
      ok('Remove crop is enabled after cropping the page in view, with page 1 selected out of sight',await eC(()=>!!__f.App.pages[1].crop&&!__f.App.pages[0].crop)&&await dis('#strip [data-act="uncrop"]')===false,await eC(()=>({cur:__f.App.cur,sel:__f.PageSel.ids.size,dis:document.querySelector('#strip [data-act="uncrop"]')?.disabled})));
      /* the reverse: crop page 1, move to the uncropped page 2: disabled, and a forced click changes nothing */
      await eC(()=>{__f.setTool('select');__f.App.pages[1].crop=null;__f.Viewer.build();});await wC(300);
      await eC(()=>__f.setTool('crop'));await cdrag(0);
      await eC(()=>{__f.setTool('select');__f.goToPage(1);});await wC(400);
      const u1=await eC(()=>__f.History.undo.length);
      ok('Remove crop is disabled on an uncropped page while the selected page 1 is cropped',await eC(()=>!!__f.App.pages[0].crop&&!__f.App.pages[1].crop)&&await dis('#strip [data-act="uncrop"]')===true);
      await eC(()=>document.querySelector('#strip [data-act="uncrop"]').click());await pC.keyboard.press('Escape');await wC(200);
      ok('a forced click of the disabled Remove crop changes nothing off screen',await eC(()=>!!__f.App.pages[0].crop)&&await eC(()=>__f.History.undo.length)===u1);
      await eC(()=>{__f.App.pages[1].crop=null;__f.PageSel.clear();__f.goToPage(0);__f.Viewer.build();});await wC(300);
    }
    /* focus: a focused Remove crop that disables hands the focus on */
    {
      await eC(()=>{__f.App.pages[0].crop={x:20,y:20,w:200,h:200};__f.Viewer.build();__f.goToPage(0);});await wC(400);
      await eC(()=>document.querySelector('#strip [data-act="uncrop"]').focus());
      ok('Remove crop has the focus before it is used',await eC(()=>document.activeElement?.dataset?.act==='uncrop'));
      await pC.keyboard.press('Enter');await wC(400);
      ok('Remove crop removed the crop and disabled itself, and the focus stayed in the strip',await eC(()=>!__f.App.pages[0].crop&&document.querySelector('#strip [data-act="uncrop"]').disabled&&!!document.activeElement?.closest('#strip')&&document.activeElement!==document.body),await eC(()=>document.activeElement?.outerHTML.slice(0,80)));
      await eC(()=>{__f.App.pages[0].crop={x:20,y:20,w:200,h:200};__f.Viewer.build();});await wC(300);
    }
    /* the same where Header & footer is in More but Remove crop is still shown: the focus goes to More, never to body */
    {let bdW=0;
      for(let w=1500;w>=500&&!bdW;w-=20){await pC.setViewportSize({width:w,height:900});await wC(250);
        if(await eC(()=>{const u=document.querySelector('#strip [data-act="uncrop"]'),n=document.querySelector('#strip [data-act="hf"]');return !!u&&!!n&&!u.classList.contains('ovf')&&n.classList.contains('ovf');})) bdW=w;}
      ok('a width exists where Header & footer is in More while Remove crop is shown',bdW>0,bdW);
      if(bdW){
        await eC(()=>{__f.App.pages[0].crop={x:20,y:20,w:200,h:200};__f.Viewer.build();__f.goToPage(0);});await wC(400);
        await eC(()=>document.querySelector('#strip [data-act="uncrop"]').focus());
        await pC.keyboard.press('Enter');await wC(400);
        const bdf=await eC(()=>{const a=document.activeElement;return {gone:!__f.App.pages[0].crop,off:document.querySelector('#strip [data-act="uncrop"]').disabled,inStrip:!!a?.closest('#strip'),body:a===document.body,ovf:!!a?.closest('.ovf'),dis:!!a?.disabled,vis:a?.getClientRects().length>0,more:a?.classList.contains('more')};});
        ok('at that width Remove crop hands the focus to a shown, enabled strip button (More), not to body',bdf.gone&&bdf.off&&bdf.inStrip&&!bdf.body&&!bdf.ovf&&!bdf.dis&&bdf.vis&&bdf.more,bdf);
        await eC(()=>{__f.App.pages[0].crop={x:20,y:20,w:200,h:200};__f.Viewer.build();});await wC(300);
      }
      await pC.setViewportSize({width:1500,height:900});await wC(300);}
    /* a disabled button's click does nothing, with no error */
    await eC(()=>{__f.goToPage(1);});await wC(300);
    const e0=errs.length,u0c=await eC(()=>__f.History.undo.length);
    await pC.click('#strip [data-act="uncrop"]',{force:true,timeout:1500}).catch(()=>{});await wC(150);
    ok('a disabled button’s click does nothing and shows no error',await eC(()=>__f.History.undo.length)===u0c&&errs.length===e0);
    /* Organize's own rule combines with on(): selection needed */
    await pC.click('#rail [data-group="organize"]');await eC(()=>__f.PageSel.clear());await wC(300);
    ok('Organize: rotate is disabled with no selection and enabled with one',await dis('#strip [data-act="org-rotl"]')===true&&(await eC(()=>{__f.PageSel.set([__f.App.pages[0].id],__f.App.pages[0].id);return null;}),await dis('#strip [data-act="org-rotl"]'))===false);
    await eC(()=>__f.PageSel.clear());await wC(100);
    ok('Organize: rotate is disabled again when the selection is cleared',await dis('#strip [data-act="org-rotl"]')===true);
    /* Split needs two pages */
    await pC.click('#rail [data-group="export"]');await wC(200);
    ok('Split is enabled with two pages',await dis('#strip [data-act="split"]')===false);
    await eC(()=>{__f.History.push('Delete page');__f.App.pages.splice(1,1);__f.Viewer.build();});await wC(300);
    ok('Split is disabled with one page',await dis('#strip [data-act="split"]')===true);
    /* in More, a narrow strip */
    await pC.click('#rail [data-group="edit"]');await pC.setViewportSize({width:600,height:900});await wC(500);
    await eC(()=>{__f.PageSel.clear();__f.goToPage(0);});await wC(300);
    const hasMore=await pC.$('#strip .more');
    if(hasMore){
      const mi=async()=>{await pC.click('#strip .more');await wC(250);const r=await eC(()=>[...document.querySelectorAll('.menu button')].map(x=>[x.textContent,x.disabled]));await pC.keyboard.press('Escape');await wC(80);return r;};
      let items=await mi();let rc=items.find(x=>/Remove crop/.test(x[0]));
      if(rc) ok('More: Remove crop is an enabled menu item while the page is cropped',rc[1]===false,[items,await eC(()=>({cur:__f.App.cur,n:__f.App.pages.length,sel:__f.PageSel.ids.size,crop:__f.App.pages.map(p=>!!p.crop)}))]);
      await eC(()=>{const p=__f.App.pages[0];p.crop=null;__f.Viewer.build();});await wC(300);
      items=await mi();rc=items.find(x=>/Remove crop/.test(x[0]));
      if(rc) ok('More: Remove crop is a disabled menu item on an uncropped page',rc[1]===true,items);
      else skips.push('step C: Remove crop not in More at 600 px');
    }
    await pC.close();
  }
  /* ----- v1.2.0 review round 2, group B: page actions act on the page in view after Organize, and Page images say 'This page' truly ----- */
  {
    const pD=await b.newPage({viewport:{width:1500,height:900}});pD.on('pageerror',e=>errs.push(e.message));
    const eD=(f,a)=>pD.evaluate(f,a),wD=ms=>pD.waitForTimeout(ms);
    await pD.goto('http://127.0.0.1:'+HP+'/index.html');await pD.waitForFunction(()=>window.__f);
    const [fcD]=await Promise.all([pD.waitForEvent('filechooser'),pD.click('#hmain .tile[data-act="open"]')]);await fcD.setFiles(path.join(process.argv[2],'pages.pdf'));
    await pD.waitForFunction(()=>__f.App.pages.length===6);await wD(400);
    const disD=()=>eD(()=>document.querySelector('#strip [data-act="uncrop"]')?.disabled);
    /* leave Organize with a lone selection that is not the page in view, through the rail */
    for(const [crop,want] of [[0,true],[2,false]]){
      await eD(n=>{const P=__f.App.pages;for(const p of P) p.crop=null;P[n].crop={x:20,y:20,w:200,h:200};__f.PageSel.clear();__f.Viewer.build();__f.goToPage(0);},crop);await wD(400);
      await pD.click('#rail [data-group="organize"]');await wD(400);
      await pD.click('#org .og-card >> nth=2');await pD.click('#org .og-card >> nth=0',{modifiers:['Control']});await pD.click('#org .og-card >> nth=2',{modifiers:['Control']});await wD(200);
      const st=await eD(()=>({sel:[...__f.PageSel.ids].map(id=>__f.App.pages.findIndex(p=>p.id===id)),cur:__f.App.cur}));
      await pD.click('#rail [data-group="edit"]');await wD(500);
      ok(`leaving Organize with page 1 selected and page 3 in view: Remove crop follows the page in view (only page ${crop+1} cropped)`,st.sel.join()==='0'&&st.cur===2&&await disD()===want,[st,await disD()]);
    }
    await eD(()=>{for(const p of __f.App.pages) p.crop=null;__f.PageSel.clear();__f.Viewer.build();__f.goToPage(0);});await wD(400);
    /* Page images: This page is the page in view, not a hidden selection */
    await pD.click('#thumbs .thumb >> nth=0');await wD(200);
    await eD(()=>__f.goToPage(3));await wD(500);
    ok('a sidebar click selects page 1 out of sight while page 4 is in view',await eD(()=>__f.PageSel.ids.size===1&&__f.App.cur===3&&!document.querySelector('#thumbs .thumb.sel')));
    await pD.click('#rail [data-group="export"]');await wD(300);
    await pD.click('#strip [data-act="pageimgs"]');await pD.waitForSelector('.dlg');
    await pD.click('.dlg .seg button:has-text("This page")');
    const [dlD]=await Promise.all([pD.waitForEvent('download',{timeout:30000}),pD.click('.dlg footer .btn.primary')]);
    ok('Page images: "This page" saves the page in view, not the hidden selection',/page 4\.(png|jpg)$/.test(dlD.suggestedFilename()),dlD.suggestedFilename());
    await pD.close();
  }
  /* ----- v1.2.1 step A: the options popover (Pen, shapes, lines, Highlight) ----- */
  {
    const pT=await b.newPage({viewport:{width:1500,height:900}});pT.on('pageerror',e=>errs.push(e.message));
    const eT=(f,a)=>pT.evaluate(f,a),wT=ms=>pT.waitForTimeout(ms);
    const openT=async()=>{await pT.goto('http://127.0.0.1:'+HP+'/index.html');await pT.waitForFunction(()=>window.__f);
      const [fcT]=await Promise.all([pT.waitForEvent('filechooser'),pT.click('#hmain .tile[data-act="open"]')]);await fcT.setFiles(path.join(process.argv[2],'test.pdf'));
      await pT.waitForFunction(()=>__f.App.pages.length===2);await pT.click('#rail [data-group="comment"]');await wT(300);};
    await openT();
    await eT(()=>localStorage.removeItem('folio:cmStyle'));await openT();
    const popT=()=>eT(()=>{const e=document.querySelector('.pop.to-pop');if(!e) return null;const r=e.getBoundingClientRect();return {l:r.left,t:r.top,r:r.right,b:r.bottom,tool:e.querySelector('.to-box').dataset.tool,title:e.querySelector('.to-title').textContent};});
    const toolT=()=>eT(()=>__f.App.tool);
    const rngT=(k,v)=>eT(([k,v])=>{const r=document.querySelector(`.to-pop input[data-key="${k}"]`);r.value=v;r.dispatchEvent(new Event('input',{bubbles:true}));},[k,v]);
    const stT=k=>eT(k=>__f.CmStyle.get(k),k);
    const penT='#strip [data-tool="pen"]';
    /* clicking the active Pen opens its options, again closes them */
    await pT.click(penT);await wT(120);
    ok('the first click on the Pen only chooses it',await toolT()==='pen'&&!await popT());
    await pT.click(penT);await wT(150);
    const o1T=await popT();
    ok('clicking the active Pen opens its options under it',!!o1T&&o1T.title==='Pen'&&o1T.t>0,o1T);
    await pT.click(penT);await wT(150);
    ok('clicking the Pen again closes them, the tool stays',!await popT()&&await toolT()==='pen');
    /* the key: P, then P again */
    await eT(()=>__f.setTool('select'));await pT.keyboard.press('p');await wT(100);
    ok('the Pen key chooses the Pen without options',await toolT()==='pen'&&!await popT());
    await pT.keyboard.press('p');await wT(150);
    ok('the Pen key again opens the options',!!await popT());
    ok('the focus is on the chosen swatch (one ring, not two)',await eT(()=>document.activeElement?.matches('.to-pop .sw.on')&&document.activeElement.dataset.c===__f.CmStyle.get('ink').color.toLowerCase()));
    /* the preview is a canvas whose stroke has the ink color (forced dark never recolors a canvas) */
    const pixT=()=>eT(()=>{const cv=document.querySelector('.to-prev canvas'),k=cv.width/224,d=cv.getContext('2d').getImageData(Math.round(14*k),Math.round(40*k),1,1).data;return [d[0],d[1],d[2],cv.tagName];});
    const pxT=await pixT();
    ok('the preview is a canvas, and the ink color is on it',pxT[3]==='CANVAS'&&pxT[0]>170&&pxT[1]<80&&pxT[2]<80,pxT);
    /* a zoom change redraws the preview's thickness */
    const zwT=()=>eT(()=>({w:+document.querySelector('.to-prev canvas').dataset.w,sw:__f.CmStyle.get('ink').sw,z:__f.App.z}));
    const zw0T=await zwT();await eT(z=>__f.setZoom(z),zw0T.z>1.5?1:2.4);await wT(250);
    const zw1T=await zwT();
    ok('the preview follows a zoom change',zw1T.z!==zw0T.z&&Math.abs(zw1T.w-Math.min(36,zw1T.sw*zw1T.z))<0.02&&Math.abs(zw0T.w-zw1T.w)>0.05,[zw0T,zw1T]);
    await eT(z=>__f.setZoom(z),zw0T.z);await wT(250);
    ok('Pen: five swatch columns',await eT(()=>getComputedStyle(document.querySelector('.to-pop .sw-grid')).gridTemplateColumns.split(' ').length)===5);
    await pT.keyboard.press('p');await wT(150);
    ok('the Pen key once more closes them (from inside the popover too)',!await popT()&&await toolT()==='pen');
    /* the key from a slider (the global handler skips inputs: only the popover's own handler can close them) */
    await pT.click(penT);await wT(150);
    await eT(()=>document.querySelector('.to-pop input[data-key="sw"]').focus());await pT.keyboard.press('p');await wT(150);
    ok('the Pen key pressed on the thickness slider closes the options, the Pen stays and has the focus',!await popT()&&await toolT()==='pen'&&await eT(()=>document.activeElement?.dataset.tool==='pen'));
    /* Escape: closes, the tool stays, focus back on the Pen button */
    await pT.click(penT);await wT(150);
    await pT.keyboard.press('Escape');await wT(150);
    ok('Escape closes the options, the Pen stays and has the focus',!await popT()&&await toolT()==='pen'&&await eT(()=>document.activeElement?.dataset.tool==='pen'));
    /* a press outside closes; another tool closes */
    await pT.click(penT);await wT(150);
    await pT.mouse.click(750,500);await wT(150);
    ok('a press outside closes the options',!await popT()&&await toolT()==='pen');
    await pT.click(penT);await wT(150);
    await pT.click('#strip [data-tool="highlight"]');await wT(150);
    ok('choosing another tool closes the options',!await popT()&&await toolT()==='highlight');
    /* the tool key with the focus inside the popover (no outside press), a group switch and a document switch each close them */
    await pT.click(penT);await wT(100);await pT.click(penT);await wT(150);
    await eT(()=>document.querySelector('.to-pop .sw').focus());await pT.keyboard.press('k');await wT(150);
    ok('another tool’s key pressed inside the options closes them',!await popT()&&await toolT()==='highlight');
    await pT.click(penT);await wT(100);await pT.click(penT);await wT(150);
    await eT(()=>__f.setGroup('edit'));await wT(150);
    ok('switching the tool group closes the options',!await popT());
    await eT(()=>__f.setGroup('comment'));await wT(150);
    await eT(()=>__f.setTool('pen'));await wT(100);
    const docT=await eT(()=>__f.App.docId);
    await pT.click(penT);await wT(150);
    const opD=!!await popT();
    const blkT=await eT(async()=>{await __f.newBlank();return __f.App.docId;});await wT(600);
    ok('switching to another document closes the options',opD&&await eT(d=>__f.App.docId!==d,docT)&&!await popT());
    await eT(async i=>{await __f.Docs.activate(i);},docT);await wT(500);
    await eT(async i=>{await __f.Docs.close(i);},blkT);await wT(500);
    await eT(()=>__f.setTool('highlight'));await wT(100);
    /* a swatch leaves the popover open and colors the next stroke; sliders change it */
    await pT.click(penT);await wT(100);await pT.click(penT);await wT(150);
    await SHOT(pT,'shot-toolopts-pen-1500.png',{clip:{x:0,y:0,width:1500,height:560}});
    const dT=async()=>{await eT(()=>__f.goToPage(0));await wT(150);
      const r=await eT(()=>{const v=__f.Viewer.views.get(__f.App.pages[0].id).wrap.getBoundingClientRect();return [v.left,v.top,v.width,v.height];});
      await pT.mouse.move(r[0]+r[2]*0.7,r[1]+r[3]*0.5);await pT.mouse.down();await pT.mouse.move(r[0]+r[2]*0.8,r[1]+r[3]*0.55,{steps:6});await pT.mouse.up();await wT(150);};
    await pT.click('.to-pop .sw[data-c="#1f5fd6"]');await wT(100);
    ok('a swatch leaves the options open and marks itself',!!await popT()&&await eT(()=>document.querySelector('.to-pop .sw.on')?.dataset.c)==='#1f5fd6'&&(await stT('ink')).color==='#1F5FD6');
    await rngT('sw',6.5);await rngT('opacity',40);await wT(100);
    const pvT=await eT(()=>({w:+document.querySelector('.to-prev canvas').dataset.w,op:document.querySelector('.to-prev canvas').dataset.op,stroke:document.querySelector('.to-prev canvas').dataset.col,z:__f.App.z,out:[...document.querySelectorAll('.to-out')].map(x=>x.textContent)}));
    ok('the preview follows the controls (color, thickness at the zoom, opacity)',pvT.stroke==='#1F5FD6'&&Math.abs(pvT.w-Math.min(36,6.5*pvT.z))<0.02&&pvT.op==='0.4'&&pvT.out.join()==='6.5 pt,40%',pvT);
    const nT=await eT(()=>__f.App.pages[0].objs.length);
    await dT();
    const inkT=await eT(()=>__f.App.pages[0].objs.filter(o=>o.type==='ink').pop());
    ok('the next stroke takes the color, thickness and opacity; the press on the page closed the options',!!inkT&&inkT.color==='#1F5FD6'&&inkT.sw===6.5&&inkT.opacity===0.4&&!await popT()&&(await eT(()=>__f.App.pages[0].objs.length))===nT+1,inkT);
    /* a preset sets the thickness; nothing already drawn changes */
    await pT.click(penT);await wT(150);await pT.click('.to-pop .to-pre button[data-v="16"]');await wT(80);
    ok('a preset sets the thickness',(await stT('ink')).sw===16&&await eT(()=>document.querySelector('.to-pop .to-pre button[aria-pressed="true"]').dataset.v)==='16');
    ok('the drawing made before keeps its own style',await eT(()=>__f.App.pages[0].objs.filter(o=>o.type==='ink').pop().sw)===6.5);
    await pT.keyboard.press('Escape');await wT(100);
    /* the shapes: the Shapes main part anchors the options; the arrow keeps the menu */
    await eT(()=>__f.setTool('rect'));await wT(100);
    const mainRT=await eT(()=>{const r=document.querySelector('#strip .split[data-split="shapes"] .main').getBoundingClientRect();return [r.left,r.bottom];});
    await pT.click('#strip .split[data-split="shapes"] .main');await wT(150);
    const o2T=await popT();
    ok('with Rectangle in use, the Shapes main part opens the shape options under it',!!o2T&&o2T.title==='Shapes'&&o2T.tool==='rect'&&Math.abs(o2T.l-mainRT[0])<3&&o2T.t>=mainRT[1],[o2T,mainRT]);
    await pT.keyboard.press('Escape');await wT(100);
    /* Pop.open's own focus rule: the first enabled control, skipping a disabled first one */
    const pfT=await eT(()=>{const a=document.querySelector('#strip [data-tool="pen"]'),b1=document.createElement('button'),b2=document.createElement('button');b1.disabled=true;b1.textContent='one';b2.textContent='two';b2.id='popfocus2';
      __fi.Pop.open(a,[b1,b2]);const r=document.activeElement===b2;__fi.Pop.close();return r;});
    ok('Pop focuses the first enabled control when the first one is disabled',pfT===true);
    await pT.keyboard.press('r');await wT(150);
    ok('with no fill, the Shapes options take the focus (on a swatch)',!!await popT()&&await eT(()=>!!document.activeElement?.closest('.to-pop')&&!document.activeElement.disabled));
    ok('Shapes: outline and fill rows have six columns',await eT(()=>[...document.querySelectorAll('.to-pop .sw-grid')].map(g=>getComputedStyle(g).gridTemplateColumns.split(' ').length).join())==='6,6');
    await pT.click('.to-pop [data-key="fill"] .sw.none');await wT(80);
    ok('with no fill, the outline cannot be None',await eT(()=>document.querySelector('.to-pop [data-key="stroke"] .sw.none').disabled)&&(await stT('shape')).fill===null);
    await pT.click('.to-pop [data-key="fill"] .sw[data-c="#f2c200"]');await wT(80);
    ok('with a fill, the outline can be None again',await eT(()=>!document.querySelector('.to-pop [data-key="stroke"] .sw.none').disabled));
    await rngT('opacity',50);await rngT('sw',4);await wT(100);
    /* the preview is drawn at 1:1 (its box is the canvas's size at every popover width), faded as one object, and keeps its frame above the canvas */
    const szT=await eT(()=>{const cv=document.querySelector('.to-prev canvas'),r=cv.getBoundingClientRect(),d=window.devicePixelRatio||1;return {w:r.width,h:r.height,cw:cv.width/d,ch:cv.height/d};});
    ok('the preview canvas is shown at its own size (224 x 56), not stretched',Math.abs(szT.w-szT.cw)<0.5&&Math.abs(szT.h-szT.ch)<0.5&&Math.abs(szT.w-224)<0.5,szT);
    await rngT('sw',8);await wT(100);
    const fdT=await eT(()=>{const cv=document.querySelector('.to-prev canvas'),k=cv.width/224,w=+cv.dataset.w,g=cv.getContext('2d'),
      px=x=>[...g.getImageData(Math.round(x*k),Math.round(29*k),1,1).data];return {w,inn:px(40+w/4),out:px(40-w/4)};});
    ok('a faded outline over a fill is one color in both halves (faded as one object)',fdT.w>=4&&fdT.inn.every((v,i)=>Math.abs(v-fdT.out[i])<=2)&&fdT.inn[3]===255,fdT);
    ok('the preview box is exactly the canvas (no white of the box shows beside it)',await eT(()=>{const a=document.querySelector('.to-prev').getBoundingClientRect(),b=document.querySelector('.to-prev canvas').getBoundingClientRect();return ['left','top','width','height'].every(k=>Math.abs(a[k]-b[k])<0.5);}));
    /* the frame: a thin stroke keeps the sample away from the edge; the first pixel columns of the middle row (the frame may land on column 0 or 1) can only be dark from the frame (about 209) */
    await rngT('sw',1);await wT(100);
    const frT=await pT.locator('.to-prev').screenshot();
    const edT=await eT(async b=>{const bm=await createImageBitmap(new Blob([new Uint8Array(b)])),c=document.createElement('canvas');c.width=bm.width;c.height=bm.height;const g=c.getContext('2d');g.drawImage(bm,0,0);const y=Math.floor(bm.height/2);return [0,1,2,3].map(x=>g.getImageData(x,y,1,1).data[0]);},[...frT]);
    ok('the preview box keeps its 1 px frame (read at the box edge, away from the sample)',Math.min(edT[0],edT[1],edT[2])>=195&&Math.min(edT[0],edT[1],edT[2])<=222&&edT[3]>=250,edT);
    await rngT('sw',4);await wT(60);
    await SHOT(pT,'shot-toolopts-shapes-1500.png',{clip:{x:0,y:0,width:1500,height:700}});
    await pT.keyboard.press('Escape');await wT(100);
    await pT.click('#strip .split[data-split="shapes"] .arrow');await wT(200);
    ok('the Shapes arrow still opens the members menu',await eT(()=>!!document.querySelector('.menu')&&!document.querySelector('.pop.to-pop')));
    await pT.keyboard.press('Escape');await wT(100);
    await eT(()=>__f.goToPage(0));await wT(150);
    const rT=await eT(()=>{const r=__f.Viewer.views.get(__f.App.pages[0].id).wrap.getBoundingClientRect();return [r.left,r.top,r.width,r.height];});
    await pT.mouse.move(rT[0]+rT[2]*0.2,rT[1]+rT[3]*0.7);await pT.mouse.down();await pT.mouse.move(rT[0]+rT[2]*0.5,rT[1]+rT[3]*0.85,{steps:6});await pT.mouse.up();await wT(150);
    const shT=await eT(()=>__f.App.pages[0].objs.filter(o=>o.type==='shape').pop());
    ok('the next shape takes the outline, fill, thickness and opacity',!!shT&&shT.fill==='#F2C200'&&shT.sw===4&&shT.opacity===0.5&&shT.stroke==='#C62828',shT);
    /* lines and the arrow share one style; Highlight has its own colors and no thickness */
    await eT(()=>__f.setTool('arrow'));await wT(100);
    await pT.click('#strip .split[data-split="shapes"] .main');await wT(150);
    const o3T=await popT();
    ok('the arrow opens the line options (color, thickness, opacity)',!!o3T&&o3T.title==='Arrow'&&await eT(()=>document.querySelectorAll('.to-pop [data-key]').length)===3,o3T);
    await pT.keyboard.press('Escape');await wT(100);
    await pT.click('#strip [data-tool="highlight"]');await wT(100);await pT.click('#strip [data-tool="highlight"]');await wT(150);
    const hlT=await eT(()=>({sw:[...document.querySelectorAll('.to-pop .sw:not(.none)')].map(x=>x.dataset.c).join(),rng:[...document.querySelectorAll('.to-pop input[type=range]')].map(x=>x.dataset.key).join(),pal:__f.HLP.map(c=>c.toLowerCase()).join()}));
    ok('Highlight offers its own colors and an opacity, no thickness',hlT.sw===hlT.pal&&hlT.rng==='opacity',hlT);
    ok('Highlight: its six colors in one row',await eT(()=>getComputedStyle(document.querySelector('.to-pop .sw-grid')).gridTemplateColumns.split(' ').length)===6);
    await pT.keyboard.press('Escape');await wT(100);
    /* the values survive a reload */
    await openT();
    const rsT=[await stT('ink'),await stT('shape')];
    ok('the pen and shape styles survive a reload',rsT[0].color==='#1F5FD6'&&rsT[0].sw===16&&rsT[0].opacity===0.4&&rsT[1].fill==='#F2C200'&&rsT[1].opacity===0.5&&rsT[1].sw===4,rsT);
    /* 2560 px screenshot */
    await pT.setViewportSize({width:2560,height:1000});await wT(400);
    await eT(()=>__f.setTool('pen'));await wT(100);await pT.click(penT);await wT(250);
    await SHOT(pT,'shot-toolopts-pen-2560.png',{clip:{x:0,y:0,width:2560,height:600}});
    await pT.keyboard.press('Escape');await wT(100);
    /* 1280 px and dark screenshots of the Pen's options */
    await pT.setViewportSize({width:1280,height:900});await wT(400);
    await eT(()=>__f.setTool('pen'));await wT(100);await pT.click(penT);await wT(250);
    await SHOT(pT,'shot-toolopts-pen-1280.png',{clip:{x:0,y:0,width:1280,height:560}});
    await pT.keyboard.press('Escape');await wT(100);
    /* the shared Pop placement: a text box's color from the text bar opens below its button, with no height cap */
    await eT(()=>{__f.setTool('select');const p=__f.App.pages[0],t=__fi.mkText(p,'Pop',true);t.y=500;__f.History.push('Add text');p.objs.push(t);__f.objsChanged(p);__f.goToPage(0);__f.Sel.set(p.id,[t.id]);window.__popT=t.id;});await wT(300);
    /* scroll until the button sits in the lower half of the window with room for the popover below it, so a rule that flips up on "more room above" shows */
    await eT(async()=>{const d=document.querySelector('#desk'),b=()=>document.querySelector('.sb[title="Text color"]'),tick=()=>new Promise(r=>setTimeout(r,120));
      for(let i=0;i<3&&b();i++){d.scrollTop+=b().getBoundingClientRect().top-innerHeight*0.5;await tick();}});
    await pT.click('.sb[title="Text color"]').catch(()=>{});await wT(200);
    const cpT=await eT(()=>{const e=document.querySelector('.pop:not(.to-pop)'),b=document.querySelector('.sb[title="Text color"]');if(!e||!b) return null;const br=b.getBoundingClientRect();return {top:e.getBoundingClientRect().top,bb:br.bottom,mh:e.style.maxHeight,vh:innerHeight,above:br.top-14,below:innerHeight-14-br.bottom,hh:e.getBoundingClientRect().height};});
    ok('the button sits where there is more room above than below, and the popover fits below',!!cpT&&cpT.above>cpT.below&&cpT.hh<=cpT.below,cpT);
    ok('the text bar’s color popover opens below its button with no height cap',!!cpT&&cpT.top>=cpT.bb&&cpT.mh==='',cpT);
    await pT.keyboard.press('Escape');await wT(100);
    await eT(()=>{const p=__f.App.pages[0];p.objs=p.objs.filter(o=>o.id!==window.__popT);__f.objsChanged(p);__f.Sel.clear?.();__f.History.undoNow?.();});await wT(100);
    /* a short window: the tall Shapes options stay below their anchor and scroll */
    await pT.setViewportSize({width:1280,height:600});await wT(400);
    await eT(()=>__f.setTool('rect'));await wT(100);
    await pT.click('#strip .split[data-split="shapes"] .main');await wT(250);
    const shortT=await eT(()=>{const e=document.querySelector('.pop.to-pop'),a=document.querySelector('#strip .split[data-split="shapes"] .main');if(!e) return null;const r=e.getBoundingClientRect();return {top:r.top,bottom:r.bottom,ab:a.getBoundingClientRect().bottom,sh:e.scrollHeight,ch:e.clientHeight,vh:innerHeight};});
    ok('in a 600 px tall window the Shapes options stay below their anchor and scroll',!!shortT&&shortT.top>=shortT.ab&&shortT.bottom<=shortT.vh&&shortT.sh>shortT.ch,shortT);
    /* a resize closes them (the Shapes split is shed into More when the window narrows) */
    await pT.setViewportSize({width:700,height:600});await wT(500);
    ok('narrowing the window closes the options; none is left behind',!await popT()&&await eT(()=>!!document.querySelector('#strip .split[data-split="shapes"].ovf')));
    await pT.setViewportSize({width:1280,height:900});await wT(400);
    await eT(()=>__f.setTool('pen'));await wT(100);
    await eT(()=>__f.Theme.set('dark'));await wT(300);await pT.click(penT);await wT(250);
    ok('in dark the options are open and the preview is drawn',!!await popT()&&await eT(()=>!!document.querySelector('.to-prev canvas')));
    ok('the Pen stays lit while the pointer is on it after clicking it again',await eT(()=>{const b=document.querySelector('#strip [data-tool="pen"]'),t=document.createElement('i');t.style.background='var(--hl)';document.body.append(t);const lit=getComputedStyle(t).backgroundColor;t.remove();return b.matches(':hover')&&getComputedStyle(b).backgroundColor===lit;}));
    await SHOT(pT,'shot-toolopts-pen-dark.png',{clip:{x:0,y:0,width:1280,height:560}});
    await pT.keyboard.press('Escape');await wT(100);
    await eT(()=>__f.Theme.set('light'));await wT(200);
    /* 390 px: Line hidden in More opens its options anchored to More when its key is pressed again */
    await pT.setViewportSize({width:390,height:900});await wT(500);
    ok('at 390 px the Shapes split is in More',await eT(()=>!!document.querySelector('#strip .split[data-split="shapes"].ovf')));
    await eT(()=>__f.setTool('select'));await pT.keyboard.press('l');await wT(100);
    ok('the Line key chooses Line',await toolT()==='line'&&!await popT());
    await pT.keyboard.press('l');await wT(200);
    const o4T=await popT(),mrT=await eT(()=>{const r=document.querySelector('#strip>.more').getBoundingClientRect();return [r.left,r.bottom];});
    ok('a tool hidden in More opens its options anchored to More',!!o4T&&o4T.title==='Line'&&o4T.t>=mrT[1]-1,[o4T,mrT]);
    /* More's menu opening closes them, mouse or keyboard; choosing Line in the menu then opens them once, and again closes them */
    const itLine=()=>pT.locator('.menu button').filter({hasText:/^Line/}).first();
    await pT.click('#strip>.more');await wT(200);
    ok('a click on More closes the options anchored to More and opens its menu',!await popT()&&await eT(()=>!!document.querySelector('.menu')));
    await itLine().click();await wT(250);
    ok('choosing Line in More with the mouse opens its options once',!!await popT()&&await eT(()=>document.querySelectorAll('.pop.to-pop').length)===1);
    await pT.locator('#strip>.more').focus();await pT.keyboard.press('Enter');await wT(200);
    ok('Enter on More closes the options anchored to More and opens its menu',!await popT()&&await eT(()=>!!document.querySelector('.menu')));
    await itLine().focus();await pT.keyboard.press('Enter');await wT(250);
    ok('choosing Line in More with the keyboard opens its options once',!!await popT()&&await eT(()=>document.querySelectorAll('.pop.to-pop').length)===1);
    await pT.keyboard.press('l');await wT(200);
    ok('the Line key pressed again closes the options',!await popT());
    await pT.keyboard.press('l');await wT(200);
    await pT.keyboard.press('Escape');await wT(100);
    await pT.close();
  }
  /* ----- v1.2.1 step B: the Pen's color dot, the ring, strokes inside the page, joining ----- */
  {
    const pK=await b.newPage({viewport:{width:1500,height:900}});pK.on('pageerror',e=>errs.push(e.message));
    await pK.route('**/pdf-lib.min.js',r=>r.fulfill({path:path.join(E.HERE,'node_modules','pdf-lib','dist','pdf-lib.min.js'),contentType:'text/javascript'}));
    const eK=(f,a)=>pK.evaluate(f,a),wK=ms=>pK.waitForTimeout(ms);
    const openK=async()=>{await pK.goto('http://127.0.0.1:'+HP+'/index.html');await pK.waitForFunction(()=>window.__f);
      const [fcK]=await Promise.all([pK.waitForEvent('filechooser'),pK.click('#hmain .tile[data-act="open"]')]);await fcK.setFiles(path.join(process.argv[2],'test.pdf'));
      await pK.waitForFunction(()=>__f.App.pages.length===2);await pK.click('#rail [data-group="comment"]');await wK(300);};
    await openK();await eK(()=>localStorage.removeItem('folio:cmStyle'));await openK();
    const penK='#strip [data-tool="pen"]';
    const dotK=()=>eK(()=>{const b=document.querySelector('#strip [data-tool="pen"]'),c=getComputedStyle(b,'::after');return {bg:c.backgroundColor,pos:c.position,w:c.width,bw:c.borderTopWidth,btn:b.offsetWidth};});
    /* the dot follows the color */
    await eK(()=>__f.CmStyle.save('ink',{color:'#2e7d32'}));/* not the default red, which is also the CSS fallback */
    await eK(()=>__f.setTool('pen'));await wK(100);
    const d0K=await dotK();
    await pK.click(penK);await wK(150);await pK.click('.to-pop .sw[data-c="#1f5fd6"]');await wK(100);
    const d1K=await dotK();
    ok('the Pen button shows its color as an outlined dot, and a swatch repaints it',d0K.bg==='rgb(46, 125, 50)'&&d1K.bg==='rgb(31, 95, 214)'&&d1K.pos==='absolute'&&d1K.bw!=='0px'&&d1K.btn===d0K.btn,[d0K,d1K]);
    await eK(()=>__f.CmStyle.save('ink',{color:'#2e7d32'}));await wK(60);
    ok('the dot follows a color set in code (the cmstyle event)',(await dotK()).bg==='rgb(46, 125, 50)');
    await eK(()=>__f.CmStyle.save('ink',{color:'#1f5fd6'}));await wK(60);
    /* a real strip rebuild (a group switch) makes a new Pen button; only the renderStrip wrapper can paint its dot */
    await eK(()=>{__f.setGroup('edit');__f.setGroup('comment');__f.setTool('pen');});await wK(200);
    const rbK=await eK(()=>({pc:document.querySelector('#strip [data-tool="pen"]').style.getPropertyValue('--pc')}));
    ok('the dot survives a rebuild of the strip',(await dotK()).bg==='rgb(31, 95, 214)'&&rbK.pc!=='',rbK);
    /* dark theme, Pen lit: the dot's outline follows the button's text color (dark on the yellow), not the light ink */
    const bdK=await eK(()=>{const t0=__f.App.theme;__f.Theme.set('dark');__f.setTool('pen');const b=document.querySelector('#strip [data-tool="pen"]'),c=getComputedStyle(b,'::after');
      const r={on:b.getAttribute('aria-pressed'),bd:c.borderTopColor,fg:getComputedStyle(b).color};__f.Theme.set(t0||'system');return r;});
    ok('dark theme, Pen lit: the dot has an outline in the button text color, not the light ink',bdK.on==='true'&&bdK.bd===bdK.fg&&bdK.bd!=='rgb(231, 234, 239)',bdK);
    await eK(()=>{__f.Prefs.set('cmStyle',{ink:{color:'#0000ff'}});__f.Backup.applyPrefs();});await wK(60);
    ok('a restore of settings repaints the Pen dot (the cmstyle event)',(await dotK()).bg==='rgb(0, 0, 255)');
    await eK(()=>__f.CmStyle.save('ink',{color:'#1f5fd6'}));await wK(60);
    await pK.keyboard.press('Escape');await wK(100);
    await eK(()=>__f.CmStyle.save('ink',{sw:8,opacity:1}));
    await SHOT(pK,'shot-pen-dot-1500.png',{clip:{x:0,y:0,width:1500,height:130}});
    /* the ring */
    await eK(()=>{__f.setTool('pen');__f.setZoom(1);__f.goToPage(0);});await wK(400);
    const pgK=()=>eK(()=>{const v=__f.Viewer.views.get(__f.App.pages[0].id),r=v.wrap.getBoundingClientRect();return {l:r.left,t:r.top,w:r.width,h:r.height,z:v.zoom()};});
    const ringK=()=>eK(()=>{const e=document.querySelector('.pen-ring');if(!e||e.hidden||getComputedStyle(e).display==='none') return null;const r=e.getBoundingClientRect();return {d:r.width,cx:r.left+r.width/2,cy:r.top+r.height/2,pe:getComputedStyle(e).pointerEvents};});
    let rgK=await pgK();
    const hx=()=>rgK.l+rgK.w*0.3,hy=()=>Math.max(rgK.t+60,200);
    await pK.mouse.move(rgK.l+rgK.w*0.5,rgK.t+rgK.h*0.4);await wK(80);
    let r1K=await ringK();
    ok('the ring under the pointer has the stroke width times the page scale, and takes no pointer events',!!r1K&&Math.abs(r1K.d-8*rgK.z)<0.1&&Math.abs(r1K.cx-(rgK.l+rgK.w*0.5))<0.6&&r1K.pe==='none',[r1K,rgK]);
    await SHOT(pK,'shot-pen-ring-1500.png',{clip:{x:Math.round(rgK.l+rgK.w*0.5-120),y:Math.round(rgK.t+rgK.h*0.4-90),width:240,height:180}});
    await eK(()=>__f.setZoom(2));await wK(500);
    rgK=await pgK();r1K=await ringK();
    ok('the ring sits below dialogs, popovers and the scrim',await eK(()=>{const zi=q=>+getComputedStyle(document.querySelector(q)).zIndex||Infinity,z=zi('.pen-ring'),pp=document.createElement('div');pp.className='pop';document.body.append(pp);const zp=+getComputedStyle(pp).zIndex;pp.remove();
      return z>0&&z<zi('#toasts')&&z<zi('#scrim')&&z<zp&&z<zi('#side')&&z<zi('#insp');}));
    /* a scroll under a still pointer: once the page has moved away from the pointer the ring hides (no pointer event is involved) */
    const scK=await eK(async()=>{const d=document.querySelector('#desk'),e=document.querySelector('.pen-ring'),tick=()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
      const r=e.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2,onPage=()=>!!document.elementFromPoint(x,y)?.closest?.('#pages .pw');
      const before=!e.hidden;let st=0;
      for(let i=0;i<200&&onPage();i++){d.scrollTop+=25;st++;await tick();}
      await tick();const res={before,off:!onPage(),hidden:e.hidden,steps:st};d.scrollTop=0;await tick();return res;});
    ok('the ring hides when a scroll moves the page from under a still pointer',scK.before&&scK.off&&scK.hidden,scK);
    await pK.mouse.move(rgK.l+rgK.w*0.5+1,rgK.t+rgK.h*0.4+1);await wK(100);
    ok('the ring follows a zoom change',!!r1K&&Math.abs(r1K.d-8*rgK.z)<0.1&&rgK.z>1.5,[r1K,rgK]);
    await eK(()=>__f.CmStyle.save('ink',{sw:0.5}));await wK(60);
    r1K=await ringK();
    ok('a thin pen keeps a small minimum ring',!!r1K&&r1K.d>=5.9,r1K);
    await eK(()=>__f.CmStyle.save('ink',{sw:8}));await wK(60);
    await pK.mouse.move(5,5);await wK(80);
    ok('no ring off the pages',await ringK()===null);
    await pK.mouse.move(hx(),hy());await wK(80);
    ok('the ring is back over a page',!!await ringK());
    await eK(()=>__f.setTool('highlight'));await wK(60);
    ok('no ring with another tool',await ringK()===null);
    await eK(()=>__f.setTool('pen'));await pK.mouse.move(hx()+3,hy()+3);await wK(80);
    ok('the ring is back with the Pen',!!await ringK());
    await eK(()=>{__f.App.pinching=true;});await pK.mouse.move(hx()+6,hy()+6);await wK(60);
    ok('no ring during a pinch',await ringK()===null);
    await eK(()=>{__f.App.pinching=false;});
    await eK(([x,y])=>{document.elementFromPoint(x,y).dispatchEvent(new PointerEvent('pointermove',{bubbles:true,pointerType:'touch',pointerId:9,isPrimary:true,clientX:x,clientY:y}));},[hx(),hy()]);await wK(60);
    ok('no ring for touch',await ringK()===null);
    await pK.mouse.move(hx(),hy());await wK(80);
    ok('a mouse after a touch shows it again',!!await ringK());
    await eK(()=>document.documentElement.dispatchEvent(new PointerEvent('pointerleave',{pointerType:'mouse',pointerId:1})));await wK(60);
    ok('the ring hides when the pointer leaves the window',await ringK()===null);
    await eK(([x,y])=>{document.elementFromPoint(x,y).dispatchEvent(new PointerEvent('pointermove',{bubbles:true,pointerType:'pen',pointerId:7,isPrimary:true,clientX:x,clientY:y}));},[hx(),hy()]);await wK(60);
    ok('a stylus hovering shows the ring',!!await ringK());
    /* strokes stay inside the page */
    await eK(()=>{__f.setZoom(1);__f.goToPage(0);});await wK(400);
    const strokeK=async(fr,to)=>{const r=await pgK();await pK.mouse.move(r.l+r.w*fr[0],r.t+r.h*fr[1]);await pK.mouse.down();
      await pK.mouse.move(r.l+r.w*to[0],r.t+r.h*to[1],{steps:8});await pK.mouse.up();await wK(150);};
    const boxK=pi=>eK(async pi=>{const p=__f.App.pages[pi],o=p.objs.filter(x=>x.type==='ink').pop(),c=p.crop||{x:0,y:0,w:p.w,h:p.h};
      const r=await __f.Out.build(__f.App.pages,'t'),L=window.PDFLib,d=await L.PDFDocument.load(r.bytes),pg=d.getPage(pi);
      let rect=null;const an=pg.node.Annots();for(let i=0;an&&i<an.size();i++){const o2=an.lookup(i);if(o2.get(L.PDFName.of('Subtype'))?.toString()==='/Ink') rect=o2.get(L.PDFName.of('Rect')).asArray().map(n=>n.asNumber());}
      const cb=pg.getCropBox();return {o:{x:o.x,y:o.y,w:o.w,h:o.h,sw:o.sw},c,rect,cb:[cb.x,cb.y,cb.x+cb.width,cb.y+cb.height]};},pi);
    await eK(()=>__f.CmStyle.save('ink',{sw:10,color:'#c62828',opacity:1}));
    await strokeK([0.5,0.5],[1.25,0.5]);await strokeK([0.5,0.5],[0.5,-0.2]);
    let bxK=await boxK(0);const m0=5;
    const inK=(o,c,m)=>o.x>=c.x-m-0.01&&o.y>=c.y-m-0.01&&o.x+o.w<=c.x+c.w+m+0.01&&o.y+o.h<=c.y+c.h+m+0.01;
    /* the writer pads an ink /Rect by inkPad, which is 0 for a stroke just drawn (setInk's box already holds max(1, sw/2)), so the saved Rect stays within the crop plus max(1, sw/2) */
    const rcK=(r,c,m)=>!!r&&r[0]>=c[0]-m-0.6&&r[2]<=c[2]+m+0.6&&r[1]>=c[1]-m-0.6&&r[3]<=c[3]+m+0.6;
    ok('a stroke dragged past the page edge stays within the crop plus half its width (its box)',inK(bxK.o,bxK.c,m0),bxK);
    ok('and so does the saved /Rect',rcK(bxK.rect,bxK.cb,m0),bxK);
    ok('the stroke reaches the edge it was dragged to',bxK.o.y<=bxK.c.y+0.5||bxK.o.x+bxK.o.w>=bxK.c.x+bxK.c.w-0.5,bxK);
    /* a cropped page */
    await eK(()=>{const p=__f.App.pages[1];p.crop={x:60,y:80,w:240,h:260};__f.Viewer.build();__f.goToPage(1);});await wK(500);
    const r2K=await eK(()=>{const r=__f.Viewer.views.get(__f.App.pages[1].id).wrap.getBoundingClientRect();return [r.left,r.top,r.width,r.height];});
    await pK.mouse.move(r2K[0]+r2K[2]*0.5,r2K[1]+r2K[3]*0.5);await pK.mouse.down();await pK.mouse.move(r2K[0]+r2K[2]+80,r2K[1]-60,{steps:8});await pK.mouse.up();await wK(150);
    bxK=await boxK(1);
    ok('on a cropped page the stroke stays within the crop box plus half its width, and so does the saved /Rect',inK(bxK.o,bxK.c,m0)&&rcK(bxK.rect,bxK.cb,m0),bxK);
    /* a rotated ink: its saved /Rect holds the rotated drawing (the box of its corners) */
    await eK(()=>{__f.App.pages[1].crop=null;__f.Viewer.build();__f.goToPage(0);});await wK(500);
    const rotK=await eK(async()=>{const p=__f.App.pages[0],o=p.objs.filter(x=>x.type==='ink').pop();o.rot=30;
      const r=await __f.Out.build(__f.App.pages,'t'),L=window.PDFLib,d=await L.PDFDocument.load(r.bytes),an=d.getPage(0).node.Annots();let rect=null;
      for(let i=0;an&&i<an.size();i++){const o2=an.lookup(i);if(o2.get(L.PDFName.of('Subtype'))?.toString()==='/Ink') rect=o2.get(L.PDFName.of('Rect')).asArray().map(n=>n.asNumber());}
      const a=30*Math.PI/180,w=Math.abs(o.w*Math.cos(a))+Math.abs(o.h*Math.sin(a)),h=Math.abs(o.w*Math.sin(a))+Math.abs(o.h*Math.cos(a));o.rot=0;
      return {rect,w,h,rw:rect&&rect[2]-rect[0],rh:rect&&rect[3]-rect[1]};});
    ok('a rotated ink saves a /Rect that holds the rotated drawing',!!rotK.rect&&rotK.rw>=rotK.w-0.6&&rotK.rh>=rotK.h-0.6,rotK);
    /* joining: the same style joins, a changed opacity or thickness starts a new drawing */
    await eK(()=>{__f.App.pages[1].crop=null;__f.Viewer.build();__f.goToPage(0);});await wK(500);
    const cntK=()=>eK(()=>__f.App.pages[0].objs.filter(o=>o.type==='ink').length);
    const n0K=await cntK();
    await strokeK([0.2,0.3],[0.3,0.3]);await strokeK([0.2,0.35],[0.3,0.35]);
    ok('two quick strokes of the same style form one drawing',await cntK()===n0K+1);
    await eK(()=>__f.CmStyle.save('ink',{opacity:0.5}));
    await strokeK([0.2,0.4],[0.3,0.4]);
    ok('a changed opacity starts a new drawing',await cntK()===n0K+2);
    await strokeK([0.2,0.45],[0.3,0.45]);
    ok('and the next stroke of that opacity joins it',await cntK()===n0K+2);
    await eK(()=>__f.CmStyle.save('ink',{sw:4}));
    await strokeK([0.2,0.5],[0.3,0.5]);
    ok('a changed thickness starts a new drawing',await cntK()===n0K+3);
    await pK.close();
  }
  /* ----- v1.2.1 step C: stylus only ----- */
  {
    const pS=await b.newPage({viewport:{width:1500,height:900}});pS.on('pageerror',e=>errs.push(e.message));
    await pS.route('**/pdf-lib.min.js',r=>r.fulfill({path:path.join(E.HERE,'node_modules','pdf-lib','dist','pdf-lib.min.js'),contentType:'text/javascript'}));
    const eS=(f,a)=>pS.evaluate(f,a),wS=ms=>pS.waitForTimeout(ms);
    const openS=async()=>{await pS.goto('http://127.0.0.1:'+HP+'/index.html');await pS.waitForFunction(()=>window.__f);
      const [fcS]=await Promise.all([pS.waitForEvent('filechooser'),pS.click('#hmain .tile[data-act="open"]')]);await fcS.setFiles(path.join(process.argv[2],'test.pdf'));
      await pS.waitForFunction(()=>__f.App.pages.length===2);await pS.click('#rail [data-group="comment"]');await wS(300);};
    await openS();await eS(()=>{localStorage.removeItem('folio:cmStyle');localStorage.removeItem('folio:stylusOnly');});await openS();
    await eS(()=>{__f.setTool('pen');__f.setZoom(1.5);__f.goToPage(0);});await wS(500);
    const inkS=()=>eS(()=>__f.App.pages[0].objs.filter(o=>o.type==='ink').length);
    const deskS=()=>eS(()=>{const d=document.querySelector('#desk');return [d.scrollLeft,d.scrollTop];});
    /* dispatched pointers: kind is touch, pen or mouse; id keeps pointers apart */
    const ptrS=(kind,id,type,x,y,prim)=>eS(([kind,id,type,x,y,prim])=>{const t=document.elementFromPoint(x,y);
      t.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,pointerType:kind,pointerId:id,isPrimary:prim!==false,button:type==='pointermove'?-1:0,buttons:type==='pointerup'?0:1,clientX:x,clientY:y}));},[kind,id,type,x,y,prim]);
    const dragS=async(kind,id,x,y,dy)=>{await ptrS(kind,id,'pointerdown',x,y);for(let i=1;i<=6;i++){await ptrS(kind,id,'pointermove',x,y+dy*i/6);await wS(20);}await ptrS(kind,id,'pointerup',x,y+dy);await wS(150);};
    const rgS=()=>eS(()=>{const r=__f.Viewer.views.get(__f.App.pages[0].id).wrap.getBoundingClientRect();return {l:r.left,t:r.top,w:r.width,h:r.height};});
    const stSw=()=>pS.locator('.to-pop input[type=checkbox][aria-label="Draw with a stylus only"]');
    const setRow=()=>eS(()=>{const l=[...document.querySelectorAll('.set-dlg label.chk')].find(x=>/stylus only/.test(x.textContent));return l?l.querySelector('input').checked:null;});
    let gS=await rgS();const sx=Math.round(gS.l+gS.w*0.4),sy=300;
    /* off: a finger draws (today) */
    let n0S=await inkS();
    await dragS('touch',11,sx,sy,-120);
    ok('stylus only is off by default and a finger draws',await inkS()===n0S+1);
    await eS(()=>__f.CmStyle.save('ink',{sw:4}));
    await pS.click('#strip [data-tool="pen"]');await wS(200);
    ok('the Pen options have the stylus switch, off',await stSw().count()===1&&!(await stSw().isChecked()));
    await SHOT(pS,'shot-pen-stylus-1500.png');
    await stSw().check();await wS(100);
    ok('the switch saves the setting and the status line says what draws',await eS(()=>__f.Prefs.get('stylusOnly')===true&&/finger scrolls/.test(document.body.textContent)));
    await pS.keyboard.press('Escape');await wS(100);
    await eS(()=>{document.querySelector('#desk').scrollTop=200;});await wS(150);
    n0S=await inkS();let d0S=await deskS();
    await dragS('touch',12,sx,500,-120);
    let d1S=await deskS();
    ok('stylus only: a finger drag adds no ink',await inkS()===n0S,[n0S,await inkS()]);
    ok('stylus only: a finger drag scrolls the desk',d1S[1]>d0S[1]+60,[d0S,d1S]);
    await dragS('pen',13,sx,500,60);
    ok('stylus only: a stylus drag draws',await inkS()===n0S+1);
    await eS(()=>{__f.Pen.last=null;});
    await dragS('mouse',14,sx+40,500,60);
    ok('stylus only: a mouse drag draws',await inkS()===n0S+2);
    /* a touch during a stylus stroke does nothing */
    await eS(()=>{__f.Pen.last=null;});
    d0S=await deskS();n0S=await inkS();
    await ptrS('pen',15,'pointerdown',sx,500);await ptrS('pen',15,'pointermove',sx+20,510);
    await dragS('touch',16,sx+80,500,-100);
    await ptrS('pen',15,'pointermove',sx+40,520);await ptrS('pen',15,'pointerup',sx+40,520);await wS(150);
    d1S=await deskS();
    ok('stylus only: a touch during a stylus stroke neither scrolls nor adds ink',d1S[1]===d0S[1]&&await inkS()===n0S+1,[d0S,d1S,n0S,await inkS()]);
    /* a palm that lifts and lands again during a stylus stroke is still ignored (the flag follows the pen's own pointer) */
    await eS(()=>{__f.Pen.last=null;});
    d0S=await deskS();n0S=await inkS();
    await ptrS('pen',31,'pointerdown',sx,500);await ptrS('pen',31,'pointermove',sx+20,510);
    await ptrS('touch',32,'pointerdown',sx+80,500);await ptrS('touch',32,'pointerup',sx+80,500);
    await ptrS('touch',33,'pointerdown',sx+90,500);await ptrS('touch',33,'pointermove',sx+90,440);await ptrS('touch',33,'pointermove',sx+90,380);await ptrS('touch',33,'pointerup',sx+90,380);
    await ptrS('pen',31,'pointermove',sx+40,520);
    const stK1=await eS(()=>__f.Pen.stylus);
    await ptrS('pen',31,'pointerup',sx+40,520);await wS(150);
    d1S=await deskS();
    ok('stylus only: a palm that lifts and lands again during a stylus stroke neither scrolls nor adds ink, and the flag clears when the pen lifts',stK1===true&&!(await eS(()=>__f.Pen.stylus))&&d1S[1]===d0S[1]&&await inkS()===n0S+1,[stK1,d0S,d1S,n0S,await inkS()]);
    /* a finger pan already running ends when the stylus lands, and the stroke follows the pen */
    await eS(()=>{__f.Pen.last=null;});
    n0S=await inkS();
    await ptrS('touch',41,'pointerdown',sx,520);await ptrS('touch',41,'pointermove',sx,480);await wS(30);
    await ptrS('pen',42,'pointerdown',sx+80,500);await ptrS('pen',42,'pointermove',sx+100,510);
    d0S=await deskS();
    await ptrS('touch',41,'pointermove',sx,380);await ptrS('pen',42,'pointermove',sx+120,520);await wS(30);
    d1S=await deskS();
    await ptrS('pen',42,'pointerup',sx+120,520);await ptrS('touch',41,'pointerup',sx,380);await wS(150);
    const inkB=await eS(()=>{const o=__f.App.pages[0].objs.filter(x=>x.type==='ink').pop();return {h:o.h,w:o.w};});
    ok('stylus only: a stylus landing ends a finger pan already running, and the stroke follows the pen',d1S[1]===d0S[1]&&await inkS()===n0S+1&&inkB.h<40&&inkB.w<60,[d0S,d1S,inkB]);
    /* a second finger ends the pan */
    d0S=await deskS();
    await ptrS('touch',21,'pointerdown',sx,500);await ptrS('touch',21,'pointermove',sx,460);
    await ptrS('touch',22,'pointerdown',sx+60,500,false);
    await ptrS('touch',21,'pointermove',sx,380);await ptrS('touch',21,'pointerup',sx,380);await ptrS('touch',22,'pointerup',sx+60,500,false);await wS(150);
    d1S=await deskS();
    ok('stylus only: a second finger ends the pan',d1S[1]>=d0S[1]+30&&d1S[1]<d0S[1]+80,[d0S,d1S]);
    /* Settings agrees; it survives a reload */
    await eS(()=>{__f.Settings.open();});await wS(500);
    ok('the Settings toggle shows the Pen\'s setting (on)',await setRow()===true);
    await eS(()=>{const l=[...document.querySelectorAll('.set-dlg label.chk')].find(x=>/stylus only/.test(x.textContent));l.querySelector('input').click();});await wS(100);
    ok('turning it off in Settings is saved',await eS(()=>__f.Prefs.get('stylusOnly')===false));
    await eS(()=>{const l=[...document.querySelectorAll('.set-dlg label.chk')].find(x=>/stylus only/.test(x.textContent));l.scrollIntoView();});await wS(200);
    await SHOT(pS,'shot-settings-drawing-1500.png');
    await eS(()=>{__f.Settings.close?.();});await wS(400);
    await pS.click('#strip [data-tool="pen"]');await wS(200);
    ok('the Pen\'s switch follows Settings (off)',!(await stSw().isChecked()));
    await stSw().check();await wS(100);await pS.keyboard.press('Escape');
    await openS();
    ok('the setting survives a reload',await eS(()=>__f.Prefs.get('stylusOnly')===true));
    await eS(()=>{__f.setTool('pen');});await wS(100);
    await pS.click('#strip [data-tool="pen"]');await wS(200);
    ok('and the Pen\'s switch shows it',await stSw().isChecked());
    await eS(()=>localStorage.removeItem('folio:stylusOnly'));
    await pS.close();
  }
  /* ----- v1.2.2 groundwork: the ink paint sees moved points, FileCm.load is one shared run, FileCm.drop, Pen.last after undo, tool options without a preview ----- */
  {
    const pA=await b.newPage({viewport:{width:1500,height:900}});pA.on('pageerror',e=>errs.push(e.message));
    const eA=(f,a)=>pA.evaluate(f,a),wA=ms=>pA.waitForTimeout(ms);
    await pA.goto('http://127.0.0.1:'+HP+'/index.html');await pA.waitForFunction(()=>window.__f);
    await eA(()=>{localStorage.removeItem('folio:cmStyle');localStorage.removeItem('folio:stylusOnly');});
    await pA.reload();await pA.waitForFunction(()=>window.__f);
    const [fcA]=await Promise.all([pA.waitForEvent('filechooser'),pA.click('#hmain .tile[data-act="open"]')]);await fcA.setFiles(path.join(process.argv[2],'test.pdf'));
    await pA.waitForFunction(()=>__f.App.pages.length===2);await pA.click('#rail [data-group="comment"]');await wA(300);
    await eA(()=>{__f.setZoom(1.5);__f.goToPage(0);});await wA(400);
    /* A1: an interior point moves with every count, the last point and the box unchanged */
    const inkA=await eA(()=>{const f=__f,p=f.App.pages[0],v=f.Viewer.views.get(p.id),o={id:'ia1',type:'ink',color:'#c62828',sw:2,paths:[],x:0,y:0,w:1,h:1,rot:0,ann:{by:'T',at:1,txt:''}};
      f.History.push('Test ink');p.objs.push(o);f.setInk(o,[[10,10,50,40,90,10,130,40,170,10]]);f.syncObjs(v);
      const dOf=()=>[...v.pg.querySelector('.ob[data-oid="ia1"]').querySelectorAll('path')].pop().getAttribute('d');
      const d0=dOf(),b0=[o.x,o.y,o.w,o.h];
      f.setInk(o,[[10,10,50,20,90,10,130,40,170,10]]);f.paintObj(v,o);
      const d1=dOf();return {same:JSON.stringify(b0)===JSON.stringify([o.x,o.y,o.w,o.h]),changed:d0!==d1};});
    ok('the ink paint repaints when only an interior point moved (same counts, last point and box)',inkA.same&&inkA.changed,inkA);
    /* A2: two calls during loading wait on the same run */
    const lA=await eA(async()=>{const f=__f,F=f.FileCm;F.reset();const a=F.load(),c=F.load();const s0=F.state;
      const ra=await a.then(()=>F.state),rc=await c.then(()=>F.state);return {s0,ra,rc,same:a===c,n:F.list.length};});
    ok('FileCm.load: two calls during loading both resolve after the list is loaded',lA.s0==='loading'&&lA.ra==='done'&&lA.rc==='done'&&lA.same&&lA.n===1,lA);
    const lB=await eA(async()=>{const F=__f.FileCm;F.reset();const a=F.load();F.reset();await a;return {state:F.state,pr:F.pr};});
    ok('FileCm.load: a run abandoned by a reset resolves and leaves nothing loaded',lB.state===''&&lB.pr===null,lB);
    /* v1.2.2 B4: every file comment keeps a compact geometry for the eraser, and never the annotation itself */
    const gB=await eA(async()=>{const F=__f.FileCm;F.reset();await F.load();return F.list.map(e=>({id:e.id,sub:e.sub,k:e.g&&e.g.k,hasA:'a' in e}));});
    ok('FileCm entries carry sub and a geometry, and never the annotation itself',gB.length>0&&gB.every(e=>e.sub&&e.k&&!e.hasA),gB);
    /* the hidden-information dialog waits for a load already running */
    const hA=await eA(async()=>{const f=__f,F=f.FileCm,src=[...f.App.sources.values()][0],g0=src.pdf.getPage.bind(src.pdf);
      src.pdf.getPage=async n=>{await new Promise(r=>setTimeout(r,400));return g0(n);};
      F.reset();F.load();f.hiddenInfo();
      await new Promise(r=>{const t=setInterval(()=>{if(document.querySelector('.hid-row')){clearInterval(t);r();}},20);});
      src.pdf.getPage=g0;
      return [...document.querySelectorAll('.hid-row')].map(r=>r.textContent);});
    ok('Remove hidden information counts the file’s comments although the list was still loading',hA.some(t=>/Comments already in the file/.test(t)&&/1 comment/.test(t)),hA);
    await eA(()=>{[...document.querySelectorAll('.dlg button, .dialog button')].find(x=>/Cancel/.test(x.textContent))?.click();});await wA(300);
    /* A3: drop adds comments and replies once, without a step of its own */
    const dA=await eA(async()=>{const f=__f,F=f.FileCm;F.reset();await F.load();
      const e=F.list[0],fake={id:e.src+':fake',src:e.src,si:0,rect:[10,10,20,20],kids:[{id:e.src+':fk1',src:e.src,si:0,rect:null},{id:e.src+':fk2',src:e.src,si:0,rect:null}],re:[]};
      F.list.push(fake);
      f.History.push('Test drop');const u1=f.History.undo.length;
      const n1=F.drop([e.id,'nope',fake.id]),g1=(f.App.clean.gone||[]).map(x=>x.id),n2=F.drop([e.id,fake.id]),u2=f.History.undo.length;
      f.History.undoNow();const g2=(f.App.clean.gone||[]).length;F.list.pop();
      return {n1,g1,n2,steps:u2-u1,g2};});
    ok('FileCm.drop adds the comments and their replies once, adds nothing twice, and pushes no step; undo brings them back',dA.n1===4&&dA.g1.length===4&&dA.n2===0&&dA.steps===0&&dA.g2===0,dA);
    ok('Delete comment still takes the comment and its undo works',await eA(()=>{const f=__f,F=f.FileCm,e=F.list[0];F.del(e.id);const a=(f.App.clean.gone||[]).length;f.History.undoNow();return a===1&&!(f.App.clean.gone||[]).length;}));
    /* A4: Pen.last is cleared by undo, so a stroke never joins a drawing undo just changed */
    await eA(()=>{const p=__f.App.pages[0];__f.History.push('x');p.objs=p.objs.filter(o=>o.id!=='ia1');__f.setTool('pen');});await wA(200);
    const gA=await eA(()=>{const r=__f.Viewer.views.get(__f.App.pages[0].id).wrap.getBoundingClientRect();return {l:r.left,t:r.top,w:r.width};});
    const sxA=Math.round(gA.l+gA.w*0.4);
    const ptrA=(type,x,y)=>eA(([type,x,y])=>{document.elementFromPoint(x,y).dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,pointerType:'mouse',pointerId:1,isPrimary:true,button:type==='pointermove'?-1:0,buttons:type==='pointerup'?0:1,clientX:x,clientY:y}));},[type,x,y]);
    const strokeA=async y=>{await ptrA('pointerdown',sxA,y);await ptrA('pointermove',sxA+20,y+5);await ptrA('pointermove',sxA+40,y+10);await ptrA('pointerup',sxA+40,y+10);};
    const inksA=()=>eA(()=>__f.App.pages[0].objs.filter(o=>o.type==='ink').map(o=>[o.id,o.paths.length]));
    await strokeA(500);await strokeA(540);
    const j0=await inksA();
    await eA(()=>__f.History.undoNow());
    const j1=await inksA();
    await strokeA(580);
    const j2=await inksA();
    ok('two quick strokes join one drawing',j0.length===1&&j0[0][1]===2,j0);
    ok('undo brings back the drawing with one stroke, same id',j1.length===1&&j1[0][1]===1&&j1[0][0]===j0[0][0],j1);
    ok('a stroke right after an undo starts a new drawing; the first keeps its one stroke',j2.length===2&&j2[0][0]===j0[0][0]&&j2[0][1]===1,j2);
    /* A5: options without a preview, a note under a choice, a refresh on cmstyle */
    const oA=await eA(()=>{const f=__f,st={n:5,m:'a'};
      f.ToolOpts.add('zz',{title:'Zed',read:()=>({...st}),write:p=>Object.assign(st,p),controls:[
        {type:'range',key:'n',label:'Amount',min:1,max:9,step:1,presets:[2,4]},
        {type:'choice',key:'m',label:'Mode',options:[['a','A'],['b','B']],note:'A note under the buttons.'}]});
      f.ToolOpts.open('zz',document.querySelector('#strip [data-tool="pen"]'));
      const el=document.querySelector('.pop.to-pop'),grp=el.querySelector('.to-choice'),note=el.querySelector('.to-note'),r=el.querySelector('input[type=range]');
      const res={prev:!!el.querySelector('.to-prev'),cv:!!el.querySelector('canvas'),note:note?.textContent,desc:grp.getAttribute('aria-describedby')===note?.id&&!!note?.id,
        inSec:note?.parentElement===grp.parentElement&&grp.nextElementSibling===note,focus:el.contains(document.activeElement)&&document.activeElement===el.querySelector('button:not(:disabled),input:not(:disabled)'),range:r.value};
      f.ToolOpts.close();return res;});
    ok('options with no sample have no preview, a note under the choice (described by it) and the focus on the first control',!oA.prev&&!oA.cv&&oA.note==='A note under the buttons.'&&oA.desc&&oA.inSec&&oA.focus&&oA.range==='5',oA);
    const cA=await eA(()=>{const f=__f;f.CmStyle.save('ink',{sw:2});f.ToolOpts.open('pen',document.querySelector('#strip [data-tool="pen"]'));
      const has=!!document.querySelector('.pop.to-pop .to-prev canvas'),rng=()=>document.querySelector('.pop.to-pop input[data-key="sw"]').value;
      const a=rng();f.CmStyle.save('ink',{sw:7});const b2=rng();f.ToolOpts.close();return {has,a,b2};});
    ok('the Pen’s options keep their preview, and an open popover follows its style’s change (the [ and ] keys later)',cA.has&&cA.a==='2'&&cA.b2==='7',cA);
    await eA(()=>__f.CmStyle.save('ink',{sw:2}));
    await pA.close();
  }
  /* ----- v1.2.3: a drawing holds still while strokes join it ----- */
  {
    const pJ=await b.newPage({viewport:{width:1500,height:1000}});pJ.on('pageerror',e=>errs.push(e.message));
    await pJ.route('**/pdf-lib.min.js',r=>r.fulfill({path:path.join(E.HERE,'node_modules','pdf-lib','dist','pdf-lib.min.js'),contentType:'text/javascript'}));
    const eJ=(f,a)=>pJ.evaluate(f,a),wJ=ms=>pJ.waitForTimeout(ms);
    await pJ.goto('http://127.0.0.1:'+HP+'/index.html');await pJ.waitForFunction(()=>window.__f);
    await eJ(()=>{localStorage.removeItem('folio:cmStyle');localStorage.removeItem('folio:stylusOnly');});
    await pJ.reload();await pJ.waitForFunction(()=>window.__f);
    const [fcJ]=await Promise.all([pJ.waitForEvent('filechooser'),pJ.click('#hmain .tile[data-act="open"]')]);await fcJ.setFiles(path.join(process.argv[2],'test.pdf'));
    await pJ.waitForFunction(()=>__f.App.pages.length===2);await pJ.click('#rail [data-group="comment"]');await wJ(300);
    const frJ=()=>eJ(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
    const clJ=(x,y)=>eJ(([x,y])=>{const f=__f,p=f.App.pages[0];return f.nativeToClient(f.Viewer.views.get(p.id),x,y);},[x,y]);
    const mvJ=async(x,y,n)=>{const c=await clJ(x,y);await pJ.mouse.move(c.x,c.y,{steps:n||1});};
    /* the dark-ink centroid (device px) of a clip given in native points: a pixel weighs by how red it is, so the page's own text doesn't count */
    const ctJ=async(box,nm)=>{
      const a=await clJ(box[0],box[1]),z=await eJ(()=>__f.App.z),f=path.join(process.argv[2],'fix-pen-jitter-'+nm+'.png');
      await pJ.screenshot({path:f,clip:{x:a.x,y:a.y,width:(box[2]-box[0])*z,height:(box[3]-box[1])*z}});
      return JSON.parse(PYX(['-c','import sys,json;from PIL import Image\nim=Image.open(sys.argv[1]).convert("RGB");w,h=im.size;px=im.load();s=sx=sy=0.0\nfor y in range(h):\n for x in range(w):\n  r,g,bb=px[x,y];v=max(0,r-(g+bb)/2)\n  s+=v;sx+=v*x;sy+=v*y\nprint(json.dumps([sx/s,sy/s,s] if s else None))',f]).toString());
    };
    const resetJ=()=>eJ(()=>{const f=__f,p=f.App.pages[0];p.objs=[];f.History.clear();f.CmStyle.save('eraser',{size:10,mode:'partial'});f.setZoom(1);f.goToPage(0);document.querySelector('#desk').scrollTop=0;f.syncObjs(f.Viewer.views.get(p.id));});
    const boxJ=()=>eJ(()=>{const o=__f.App.pages[0].objs.find(o=>o.type==='ink');return o&&{x:o.x,y:o.y,w:o.w,h:o.h,n:o.paths.length};});
    const stJ=()=>eJ(()=>{const f=__f,p=f.App.pages[0],o=p.objs.find(o=>o.type==='ink'),el=f.Viewer.views.get(p.id).omap.get(o.id),s=el._svg,r4=v=>Math.round(v*1000)/1000;
      return {vb:s.getAttribute('viewBox'),want:`${-r4(o.x)} ${-r4(o.y)} ${p.w} ${p.h}`,l:s.style.left,t:s.style.top,wl:`calc(var(--z) * ${-r4(o.x)}px)`,wt:`calc(var(--z) * ${-r4(o.y)}px)`,el_l:el.style.left,el_t:el.style.top};});
    const dragJ=async(pts,box,nm,probe)=>{/* centroids at each point of pts (native), the button held; probe (in the page) is run at each sample too and its results kept in dragJ.probes */
      const out=[];dragJ.probes=[];
      for(let i=0;i<pts.length;i++){await mvJ(pts[i][0],pts[i][1],3);await frJ();out.push(await ctJ(box,nm+i));if(probe) dragJ.probes.push(await eJ(probe));}
      return out;
    };
    /* the largest difference of any colour channel of any pixel between two clips saved by ctJ */
    const dfJ=(ref,nms)=>{const F=n=>path.join(process.argv[2],'fix-pen-jitter-'+n+'.png');return JSON.parse(PYX(['-c','import sys,json;from PIL import Image,ImageChops\nA=Image.open(sys.argv[1]).convert("RGB")\nprint(json.dumps([max(e[1] for e in ImageChops.difference(A,Image.open(f).convert("RGB")).getextrema()) for f in sys.argv[2:]]))',F(ref),...nms.map(F)]).toString());};
    /* what must not change mid-stroke: the drawing's visible path, its viewBox and its paths (the same array) */
    const frzJ=()=>{const f=__f,p=f.App.pages[0],o=p.objs.find(o=>o.type==='ink'),s=f.Viewer.views.get(p.id).omap.get(o.id)._svg;return JSON.stringify([s.querySelectorAll('path')[1].getAttribute('d'),s.getAttribute('viewBox'),o.paths,o.x,o.y,o.w,o.h]);};
    const maxDJ=(c0,cs)=>Math.max(...cs.map(c=>Math.hypot(c[0]-c0[0],c[1]-c0[1])));
    const fmJ=cs=>cs.map(c=>c&&[+c[0].toFixed(3),+c[1].toFixed(3)]);
    /* (a) the jitter: a stroke joined to a smiley, drawn from its centre toward the bottom left */
    await resetJ();await eJ(()=>{__f.setTool('pen');});await wJ(150);
    const circJ=[];for(let i=0;i<=40;i++){const t=i/40*Math.PI*2;circJ.push([306+60*Math.cos(t),300+60*Math.sin(t)]);}
    const strokeJ=async P=>{const c0=await clJ(P[0][0],P[0][1]);await pJ.mouse.move(c0.x,c0.y);await pJ.mouse.down();for(const q of P.slice(1)){const c=await clJ(q[0],q[1]);await pJ.mouse.move(c.x,c.y);}await pJ.mouse.up();};
    await strokeJ(circJ);await strokeJ([[286,285],[286,288],[286,292]]);await strokeJ([[326,285],[326,288],[326,292]]);
    const boxA=[200,258,420,283];
    const jc0=await ctJ(boxA,'a-before'),jb0=await boxJ();
    const jd=await clJ(306,300);await pJ.mouse.move(jd.x,jd.y);await eJ(()=>{__f.Pen.last.t=performance.now();});await pJ.mouse.down();
    const jpath=[0.36,0.4,0.47,0.52,0.6,0.66,0.73,0.81,0.9,1].map(t=>[306-156*t-(t*37%1)*0.6,300+350*t]);/* the path's left edge moves left by uneven fractions of a pixel, but since the live stroke the drawing must not change mid-stroke; the box moves only at the release */
    const jfz0=await eJ(frzJ),jcs=await dragJ(jpath,boxA,'a-mid',frzJ),jfz=dragJ.probes;
    const jdf=dfJ('a-before',jpath.map((_,i)=>'a-mid'+i));
    await pJ.mouse.up();await wJ(150);
    const jb1=await boxJ(),jst=await stJ();/* after the release: the box is not touched mid-stroke */
    ok('v1.2.3: the stroke joined the drawing (strokes added to one drawing) and the drag moved its left edge by 30 points or more',jb0&&jb1&&jb0.n===3&&jb1.n===4&&jb0.x-jb1.x>=30,[jb0,jb1]);
    /* under PDF.js 3.11 the ink's anti-aliased edge pixels (the lightest ones, at most 16 levels) change once the live stroke's path is added although the SVG's geometry doesn't (stJ, frzJ are the same): the centroid moves 0.09 px, not the 0.05 px PDF.js 5's page stays within */
    ok('v1.2.3: while a stroke joins a drawing, the drawing’s upper half stays put on screen (no pixel of the clip changes by more than 20 levels, every centroid within 0.05 px, 0.12 px in mode 3, of the one before the stroke)',jc0&&jcs.every(Boolean)&&maxDJ(jc0,jcs)<=(PDFJS3?0.12:0.05)&&Math.max(...jdf)<=20,[jc0,fmJ(jcs),jcs.every(Boolean)&&maxDJ(jc0,jcs),jdf]);
    ok('v1.2.3: while a stroke joins a drawing, its visible path’s d, the SVG’s viewBox and o.paths (and the box) don’t change until the release',jfz.length===10&&jfz.every(x=>x===jfz0),[jfz0,jfz.filter(x=>x!==jfz0).length]);
    ok('v1.2.3: the ink’s SVG is anchored at the page’s origin: viewBox -X -Y W H, and left and top the negation of the element’s',jst.vb===jst.want&&jst.l===jst.wl&&jst.t===jst.wt&&jst.el_l===jst.wl.replace('* -','* ')&&jst.el_t===jst.wt.replace('* -','* '),jst);
    /* (b) the eraser: rubbing away a long stroke's left end moves the box's left edge right, and the short stroke near the right end stays put */
    await resetJ();
    await eJ(()=>{const f=__f,p=f.App.pages[0],o={id:'ej1',type:'ink',color:'#c62828',sw:2,paths:[],x:0,y:0,w:1,h:1,rot:0,ann:{by:'T',at:1,txt:''}};p.objs.push(o);f.setInk(o,[[100,500,200,500,300,500,400,500,500,500],[470,420,476,440,482,460]]);f.syncObjs(f.Viewer.views.get(p.id));f.setTool('eraser');});await wJ(150);
    const boxB=[455,410,497,470];
    const ec0=await ctJ(boxB,'b-before'),eb0=await boxJ();
    const e0=await clJ(100,500);await pJ.mouse.move(e0.x,e0.y);await pJ.mouse.down();
    const epts=[[112.3,500],[131.1,500],[149.6,500],[171.4,500],[188.2,500],[213.9,500],[240.3,500],[262.7,500],[283.1,500],[301.4,500]];
    const ecs=await dragJ(epts,boxB,'b-mid');
    const eb1=await boxJ();await pJ.mouse.up();await wJ(150);
    ok('v1.2.3: the Eraser cut the long stroke and moved the drawing’s left edge right by 30 points or more',eb0&&eb1&&eb1.x-eb0.x>=30,[eb0,eb1]);
    ok('v1.2.3: while the Eraser rubs a drawing’s left end away, its other stroke stays put on screen (within 0.15 px)',ec0&&ecs.every(Boolean)&&maxDJ(ec0,ecs)<=0.15,[ec0,fmJ(ecs),ecs.every(Boolean)&&maxDJ(ec0,ecs)]);
    /* (c) placement: the visible stroke sits where the model says (a guard: the old structure passed too) */
    await resetJ();
    const plc=await eJ(async()=>{
      const f=__f,res=[],p0=f.App.pages[0],tick=ms=>new Promise(r=>setTimeout(r,ms));
      const mk=(p,id,P,mod)=>{const o={id,type:'ink',color:'#c62828',sw:4,paths:[],x:0,y:0,w:1,h:1,rot:0,ann:{by:'T',at:1,txt:''}};p.objs.push(o);f.setInk(o,P);f.History.push('x');if(mod) mod(o);f.objsChanged(p);return o;};
      const chk=(name,p,o)=>{
        const v=f.Viewer.views.get(p.id),el=v.omap.get(o.id),vis=el._svg.querySelectorAll('path')[1].getBoundingClientRect(),z=v.zoom();
        /* the browser's rectangle of a turned path is that of its turned box (the box of the points, in the drawing's own frame), so compare with that */
        const us=o.paths.flatMap(P=>P.map((q,i)=>i%2?o.y+q*o.h:o.x+q*o.w)),ux=us.filter((_,i)=>i%2===0),uy=us.filter((_,i)=>i%2),cx=o.x+o.w/2,cy=o.y+o.h/2,a=(o.rot||0)*Math.PI/180,cs=[];
        for(const X of [Math.min(...ux),Math.max(...ux)]) for(const Y of [Math.min(...uy),Math.max(...uy)]){const dx=X-cx,dy=Y-cy;cs.push(f.nativeToClient(v,cx+dx*Math.cos(a)-dy*Math.sin(a),cy+dx*Math.sin(a)+dy*Math.cos(a)));}
        const L=Math.min(...cs.map(c=>c.x)),R=Math.max(...cs.map(c=>c.x)),T=Math.min(...cs.map(c=>c.y)),B=Math.max(...cs.map(c=>c.y)),hw=o.sw/2*z;
        const d=w=>Math.max(Math.abs(vis.left-(L-w)),Math.abs(vis.right-(R+w)),Math.abs(vis.top-(T-w)),Math.abs(vis.bottom-(B+w)));
        res.push([name,z,Math.min(d(0),d(hw)),vis.width>0]);
      };
      for(const z of [1,2]){
        f.setZoom(z);f.goToPage(0);await tick(300);p0.objs=[];
        chk('fractional',p0,mk(p0,'c1',[[100.37,120.61,260.83,200.29],[110.2,300.5,200.9,330.1]]));
        chk('resized unevenly',p0,mk(p0,'c2',[[100.37,420.61,260.83,500.29],[110.2,540.5,200.9,570.1]],o=>{o.w*=1.7;o.h*=0.6;}));
        chk('turned 30 degrees',p0,mk(p0,'c3',[[300.3,120.6,400.8,200.2],[310.2,300.5,380.9,330.1]],o=>{o.rot=30;}));
      }
      f.setZoom(1);
      const P=f.blankPage(2000,3000);f.Pages.begin('Insert blank page');f.App.pages.splice(2,0,P);f.Pages.done(P.id);
      await tick(600);
      for(const z of [1,2]){f.setZoom(z);f.goToPage(2);await tick(400);P.objs=[];
        const d=mk(P,'c4',[[1700.4,2600.7,1950.3,2950.9],[1800.2,2700.5,1900.7,2900.1]]);
        f.Viewer.views.get(P.id).wrap.scrollIntoView({block:'end'});await tick(300);chk('far corner of a 2000 by 3000 page',P,d);}
      f.setZoom(1);f.Pages.remove([P]);await tick(500);
      return res;
    });
    ok('v1.2.3: a drawing’s visible stroke sits where the model says (fractional position, resized unevenly, turned, two zooms, the far corner of a big page), within 1 px',plc.length===8&&plc.every(r=>r[2]<=1&&r[3]),plc);
    /* (d) the stroke still takes the pointer: in Select the stroke's own path is under the pointer, a click on it selects the drawing, and the empty part of the page-sized SVG doesn't */
    await resetJ();
    await eJ(()=>{const f=__f,p=f.App.pages[0],o={id:'ej2',type:'ink',color:'#c62828',sw:3,paths:[],x:0,y:0,w:1,h:1,rot:0,ann:{by:'T',at:1,txt:''}};p.objs.push(o);f.setInk(o,[[150,640,350,640]]);f.syncObjs(f.Viewer.views.get(p.id));f.setTool('select');f.Sel.clear?.();});await wJ(150);
    const hitJ=await eJ(()=>{const f=__f,v=f.Viewer.views.get(f.App.pages[0].id),a=f.nativeToClient(v,250,640),b=f.nativeToClient(v,250,700),c=f.nativeToClient(v,100,500);
      return {on:document.elementFromPoint(a.x,a.y)?.getAttribute('class'),off:document.elementFromPoint(b.x,b.y)?.closest('.cmsvg')!=null,away:document.elementFromPoint(c.x,c.y)?.closest('.cmsvg')!=null};});
    const hc=await clJ(250,640);await pJ.mouse.click(hc.x,hc.y);await wJ(150);
    ok('v1.2.3: in Select the drawing’s stroke is under the pointer and a click on it selects the drawing; the SVG’s empty area takes nothing',hitJ.on==='hit'&&!hitJ.off&&!hitJ.away&&await eJ(()=>__f.Sel.ids.has('ej2')),hitJ);
    /* (e) the live path: the stroke being drawn is one extra path in the drawing's SVG, where the pointer went; gone after the release (or Escape) */
    await resetJ();await eJ(()=>{__f.CmStyle.save('ink',{color:'#C62828',sw:4,opacity:1});__f.setTool('pen');});await wJ(150);
    await strokeJ(circJ);
    const liveJ=()=>eJ(()=>{const f=__f,p=f.App.pages[0],o=p.objs.find(o=>o.type==='ink'),s=f.Viewer.views.get(p.id).omap.get(o.id)._svg,P=[...s.querySelectorAll('path')],l=P[P.length-1],r=l.getBoundingClientRect();
      return {n:P.length,np:o.paths.length,stroke:l.getAttribute('stroke'),sw:l.getAttribute('stroke-width'),d:l.getAttribute('d'),own:P.length>2&&!l.classList.contains('hit')&&l.getAttribute('stroke')!=='transparent',box:[r.left,r.top,r.right,r.bottom],z:f.App.z,undo:f.History.undo.length};});
    const lv0=await liveJ();
    await eJ(()=>{__f.Pen.last.t=performance.now();});
    const lpts=[[306,300],[330,330],[350,370],[360,420],[380,470]];
    const lc=await Promise.all(lpts.map(q=>clJ(q[0],q[1])));
    await pJ.mouse.move(lc[0].x,lc[0].y);await pJ.mouse.down();
    for(const c of lc.slice(1)) await pJ.mouse.move(c.x,c.y,{steps:4});
    await frJ();
    const lv1=await liveJ(),lhw=2*lv1.z;
    const lbx=[Math.min(...lc.map(c=>c.x)),Math.min(...lc.map(c=>c.y)),Math.max(...lc.map(c=>c.x)),Math.max(...lc.map(c=>c.y))];
    const lcl=w=>Math.max(...lbx.map((v,i)=>Math.abs(lv1.box[i]-(v+(i<2?-w:w)))));
    await pJ.mouse.up();await wJ(150);
    const lv2=await liveJ();
    ok('v1.2.3: while a joined stroke is drawn there is exactly one extra path in the drawing’s SVG, with the drawing’s color and width, where the pointer went (within 1 px); after the release it is gone and the drawing has one more path',lv0.n===2&&lv1.n===3&&lv1.own&&lv1.stroke==='#C62828'&&lv1.sw==='4'&&lv1.np===lv0.np&&Math.min(lcl(0),lcl(lhw))<=1&&lv2.n===2&&lv2.np===lv0.np+1,[lv0.n,lv1,lbx,lcl(0),lcl(lhw),lv2.n,lv2.np]);
    /* Escape mid-stroke: the live path goes, the drawing and the undo stack are as before */
    await eJ(()=>{__f.Pen.last.t=performance.now();});
    const es0=await liveJ(),esj0=await eJ(()=>JSON.stringify(__f.App.pages[0].objs.find(o=>o.type==='ink').paths));
    await pJ.mouse.move(lc[0].x,lc[0].y);await pJ.mouse.down();await pJ.mouse.move(lc[2].x,lc[2].y,{steps:4});await frJ();
    const es1=await liveJ();
    await pJ.keyboard.press('Escape');await frJ();await pJ.mouse.up();await wJ(150);
    const es2=await liveJ(),esj2=await eJ(()=>JSON.stringify(__f.App.pages[0].objs.find(o=>o.type==='ink').paths));
    ok('v1.2.3: Escape in the middle of a joined stroke removes the live path and leaves the drawing and the undo stack as before',es1.n===es0.n+1&&es2.n===es0.n&&es2.np===es0.np&&es2.undo===es0.undo&&esj2===esj0,[es0.n,es1.n,es2.n,es0.np,es2.np,es0.undo,es2.undo,esj2===esj0]);
    /* a new drawing's first press shows a dot at once, before any move */
    await resetJ();await eJ(()=>{__f.Pen.last=null;});
    const ld=await clJ(200,160);await pJ.mouse.move(ld.x,ld.y);await pJ.mouse.down();
    const dot=await liveJ();
    await pJ.mouse.up();await wJ(150);
    ok('v1.2.3: the first press of a new drawing shows a dot at once (the live path exists with its point, before any move)',dot.n===3&&dot.own&&/^M[-\d.]+ [-\d.]+h0\.01$/.test(dot.d)&&dot.box[2]>=dot.box[0],dot);
    /* (f) opacity: at 0.5 the element's opacity groups the live path with the drawing, so a crossing looks the same mid-stroke as after the release (and the same as one stroke alone) */
    await resetJ();await eJ(()=>{__f.CmStyle.save('ink',{color:'#C62828',sw:10,opacity:0.5});__f.setTool('pen');});await wJ(150);
    const avJ=async(box,nm)=>{
      const a=await clJ(box[0],box[1]),z=await eJ(()=>__f.App.z),f=path.join(process.argv[2],'fix-pen-jitter-'+nm+'.png');
      await pJ.screenshot({path:f,clip:{x:a.x,y:a.y,width:(box[2]-box[0])*z,height:(box[3]-box[1])*z}});
      return JSON.parse(PYX(['-c','import sys,json;from PIL import Image\nim=Image.open(sys.argv[1]).convert("RGB");w,h=im.size;px=im.load();n=w*h\nprint(json.dumps([sum(px[x,y][c] for x in range(w) for y in range(h))/n for c in range(3)]))',f]).toString());
    };
    await strokeJ([[200,300],[300,300],[400,300]]);
    await eJ(()=>{__f.Pen.last.t=performance.now();});
    const fa=await clJ(300,250);await pJ.mouse.move(fa.x,fa.y);await pJ.mouse.down();
    for(const y of [270,300,330,350]){const c=await clJ(300,y);await pJ.mouse.move(c.x,c.y,{steps:3});}
    await frJ();
    const crossJ=[298,298,302,302],aloneJ=[250,298,254,302];
    const op1=await avJ(crossJ,'f-mid'),op1a=await avJ(aloneJ,'f-alone-mid'),opn=await eJ(()=>__f.App.pages[0].objs.find(o=>o.type==='ink').paths.length);
    await pJ.mouse.up();await wJ(150);
    const op2=await avJ(crossJ,'f-end'),op2a=await avJ(aloneJ,'f-alone-end'),opn2=await eJ(()=>__f.App.pages[0].objs.find(o=>o.type==='ink').paths.length);
    const dOp=(a,b)=>Math.max(...a.map((v,i)=>Math.abs(v-b[i])));
    ok('v1.2.3: at opacity 0.5 a joined stroke crossing an old one looks the same at the crossing mid-stroke as after the release, and the same as one stroke alone (the element’s opacity groups the paths)',opn===1&&opn2===2&&dOp(op1,op2)<=6&&dOp(op1,op1a)<=6&&dOp(op2,op2a)<=6&&op1a[1]>100&&op1a[1]<200,[op1,op2,op1a,op2a,opn,opn2]);
    await pJ.close();
  }

  /* ----- v1.2.2 step C: the Eraser (Folio's own comments) ----- */
  {
    const pE=await b.newPage({viewport:{width:1500,height:1000}});pE.on('pageerror',e=>errs.push(e.message));
    await pE.route('**/pdf-lib.min.js',r=>r.fulfill({path:path.join(E.HERE,'node_modules','pdf-lib','dist','pdf-lib.min.js'),contentType:'text/javascript'}));
    const eE=(f,a)=>pE.evaluate(f,a),wE=ms=>pE.waitForTimeout(ms);
    await pE.goto('http://127.0.0.1:'+HP+'/index.html');await pE.waitForFunction(()=>window.__f);
    await eE(()=>{localStorage.removeItem('folio:cmStyle');localStorage.removeItem('folio:stylusOnly');});
    await pE.reload();await pE.waitForFunction(()=>window.__f);
    const [fcE]=await Promise.all([pE.waitForEvent('filechooser'),pE.click('#hmain .tile[data-act="open"]')]);await fcE.setFiles(path.join(process.argv[2],'test.pdf'));
    await pE.waitForFunction(()=>__f.App.pages.length===2);await pE.click('#rail [data-group="comment"]');await wE(300);
    await eE(()=>{__f.setZoom(1);__f.goToPage(0);});await wE(500);
    ok('C1: the Eraser is a strip tool of the Annotate group right after the Pen, pinned, with its key E',await eE(()=>{const t=__f.Tools.get('eraser'),g=__f.groupTools(__f.Groups.find(g=>g.id==='comment'));return t&&t.key==='e'&&t.pin===true&&g[g.indexOf('pen')+1]==='eraser';}));
    ok('C1: CmStyle holds the Eraser’s size and mode, from the defaults',await eE(()=>{const s=__f.CmStyle.get('eraser');return s.size===10&&s.mode==='partial';}));
    /* the page's objects: reset, History cleared, then add what a check needs. Coordinates are native page points. */
    const resetE=()=>eE(()=>{const f=__f,p=f.App.pages[0];p.objs=[];f.History.clear();f.CmStyle.save('eraser',{size:10,mode:'partial'});f.setTool('eraser');if(f.App.z!==1) f.setZoom(1);document.querySelector('#desk').scrollTop=0;f.syncObjs(f.Viewer.views.get(p.id));}).then(()=>wE(250));
    const addE=spec=>eE(spec=>{const f=__f,p=f.App.pages[0],v=f.Viewer.views.get(p.id),A=()=>({by:'T',at:1,txt:''});let o;
      if(spec.k==='ink'){o={id:spec.id,type:'ink',color:'#c62828',sw:2,paths:[],x:0,y:0,w:1,h:1,rot:0,ann:A()};p.objs.push(o);f.setInk(o,spec.P);}
      else if(spec.k==='shape'){o={id:spec.id,type:'shape',shape:spec.shape||'rect',stroke:'#c62828',sw:2,fill:spec.fill||null,x:spec.x,y:spec.y,w:spec.w,h:spec.h,rot:spec.rot||0,ann:A()};p.objs.push(o);}
      else if(spec.k==='line'){const [ax,ay,bx,by]=spec.L,len=Math.hypot(bx-ax,by-ay);o={id:spec.id,type:'line',color:'#c62828',sw:2,w:len,h:2,rot:Math.atan2(by-ay,bx-ax)*180/Math.PI,x:(ax+bx)/2-len/2,y:(ay+by)/2-1,a0:spec.a0,a1:spec.a1,ann:A()};p.objs.push(o);}
      else if(spec.k==='hl'){o={id:spec.id,type:'markup',kind:'hl',color:'#FFE45E',x:spec.x,y:spec.y,w:spec.w,h:14,rot:0,q:[[0,0,spec.w,0,0,14,spec.w,14]],sel:'x',ann:A()};p.objs.push(o);}
      else if(spec.k==='note'){o={id:spec.id,type:'note',color:'#FFD43B',x:spec.x,y:spec.y,w:20,h:20,rot:0,ann:{...A(),re:[{id:'r1',by:'T',at:2,txt:'a'},{id:'r2',by:'T',at:3,txt:'b'}]}};p.objs.push(o);}
      else if(spec.k==='text'){o=__fi.mkText(p,'Hello');Object.assign(o,{id:spec.id,x:spec.x,y:spec.y,w:120,h:40,pad:4,bg:'#FFFFFF',bd:'#C62828',bw:1,ann:A()});p.objs.push(o);}
      else if(spec.k==='stamp'){o={id:spec.id,type:'stamp',kind:'text',text:'DRAFT',color:'#c62828',x:spec.x,y:spec.y,w:100,h:40,rot:0,ann:A()};p.objs.push(o);}
      else if(spec.k==='measure'){o={id:spec.id,type:'measure',kind:'dist',x:spec.x,y:spec.y,w:112,h:12,rot:0,color:'#D32F2F',sw:1.5,pts:[6,6,106,6],ann:A()};p.objs.push(o);}
      if(spec.locked) o.locked=true;
      f.syncObjs(v);},spec);
    const idsE=()=>eE(()=>__f.App.pages[0].objs.map(o=>o.id).join());
    const stepsE=()=>eE(()=>__f.History.undo.length);
    /* dispatched pointers at native page points (kind: mouse, pen or touch) */
    const ptrE=(kind,id,type,px,py,o={})=>eE(([kind,id,type,px,py,o])=>{const f=__f,p=f.App.pages[0],v=f.Viewer.views.get(p.id),c=f.nativeToClient(v,px,py),t=document.elementFromPoint(c.x,c.y);
      const dn=type==='pointerdown';if(!t) throw new Error('no element at '+JSON.stringify([px,py,c,innerWidth,innerHeight,document.querySelector('#desk').scrollTop,f.App.z]));
      t.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,pointerType:kind,pointerId:id,isPrimary:o.prim!==false,button:type==='pointermove'?-1:dn?(o.button||0):0,buttons:type==='pointerup'?0:(o.buttons==null?1:o.buttons),clientX:c.x,clientY:c.y}));},[kind,id,type,px,py,o]);
    const rubE=async(kind,id,pts,o)=>{await ptrE(kind,id,'pointerdown',pts[0][0],pts[0][1],o);for(const q of pts.slice(1)){await ptrE(kind,id,'pointermove',q[0],q[1],o);await wE(15);}await ptrE(kind,id,'pointerup',pts.at(-1)[0],pts.at(-1)[1],o);await wE(120);};
    const downE=(kind,id,pt,o)=>ptrE(kind,id,'pointerdown',pt[0],pt[1],o);
    const pathsE=()=>eE(()=>JSON.stringify(__f.App.pages[0].objs.filter(o=>o.type==='ink').map(o=>[o.id,o.paths,o.x,o.y,o.w,o.h])));
    const undoE=async()=>{await eE(()=>__f.History.undoNow());await wE(150);};
    /* Partial: cuts a stroke in two, one undo step, undo brings it back exactly */
    await resetE();
    await addE({k:'ink',id:'i1',P:[[100,100,150,100,200,100,250,100,300,100],[100,140,300,140]]});
    const inkBefore=await pathsE(),s0=await stepsE();
    await rubE('mouse',1,[[200,88],[200,100],[200,112]]);
    const cut=await eE(()=>{const o=__f.App.pages[0].objs[0];return {n:o.paths.length,lens:o.paths.map(P=>P.length)};});
    ok('Eraser, partial: rubbing a stroke cuts it in two and leaves the other stroke alone, in one undo step',cut.n===3&&await stepsE()===s0+1&&await eE(()=>__f.History.undo.at(-1).label)==='Erase',[cut,s0]);
    await undoE();
    ok('undo brings the cut drawing back exactly',await pathsE()===inkBefore&&await stepsE()===s0);
    /* Whole stroke mode */
    await eE(()=>__f.CmStyle.save('eraser',{mode:'whole'}));
    await rubE('mouse',1,[[200,88],[200,100],[200,112]]);
    ok('Eraser, whole stroke: one stroke of a two-stroke drawing goes whole, the other stays',await eE(()=>{const o=__f.App.pages[0].objs[0];return o.paths.length===1;}));
    await undoE();
    await eE(()=>__f.CmStyle.save('eraser',{mode:'partial'}));
    /* the other kinds are erased whole and come back with one undo */
    const kinds=[['shape',{k:'shape',id:'k1',x:300,y:300,w:80,h:50,fill:'#ffff00'},[340,325]],['filled ellipse',{k:'shape',id:'k1',shape:'ellipse',x:300,y:300,w:80,h:50,fill:'#ffff00'},[340,325]],
      ['highlight',{k:'hl',id:'k1',x:300,y:400,w:100},[350,407]],['note with replies',{k:'note',id:'k1',x:450,y:100},[460,110]],['text box',{k:'text',id:'k1',x:300,y:500},[360,520]],
      ['stamp',{k:'stamp',id:'k1',x:300,y:600},[350,620]],['measurement',{k:'measure',id:'k1',x:300,y:700},[350,706]],['line',{k:'line',id:'k1',L:[100,500,250,600]},[175,550]]];
    for(const [nm,spec,pt] of kinds){
      await resetE();await addE(spec);const sA=await stepsE();
      await rubE('mouse',1,[[pt[0]-3,pt[1]],[pt[0]+3,pt[1]]]);
      const gone=await idsE()==='',sB=await stepsE();
      await undoE();
      ok('Eraser: a '+nm+' is erased, and comes back with one undo',gone&&sB===sA+1&&await idsE()==='k1'&&await stepsE()===sA,[gone,sA,sB]);
    }
    /* an unfilled rectangle stays when rubbed in its middle, goes at its outline */
    await resetE();await addE({k:'shape',id:'u1',x:300,y:300,w:120,h:90});
    await rubE('mouse',1,[[352,340],[368,350]]);
    ok('an unfilled rectangle rubbed in its middle stays, and no undo step was added',await idsE()==='u1'&&await stepsE()===0);
    await rubE('mouse',1,[[300,330],[300,350]]);
    ok('an unfilled rectangle rubbed on its outline goes',await idsE()==='');
    await resetE();await addE({k:'shape',id:'u2',shape:'ellipse',x:300,y:300,w:120,h:90});
    await rubE('mouse',1,[[352,340],[368,350]]);
    const ell0=await idsE()==='u2';
    await rubE('mouse',1,[[300,345],[300,355]]);
    ok('an unfilled ellipse stays when rubbed in the middle and goes at its outline',ell0&&await idsE()==='');
    /* a diagonal line: its bounding box's empty corner stays, the line itself goes */
    await resetE();await addE({k:'line',id:'l1',L:[100,500,250,600]});
    await rubE('mouse',1,[[100,596],[112,596]]);
    const corner=await idsE()==='l1';
    await rubE('mouse',1,[[170,547],[180,553]]);
    ok('a diagonal line rubbed in its box’s empty corner stays, and goes when rubbed on the line',corner&&await idsE()==='');
    /* review round 1 (EA1): a drawing thickened after it was drawn is erased at its visible edge, outside the box it was stored with */
    await resetE();await addE({k:'ink',id:'w1',P:[[100,100,200,100,300,100]]});
    await eE(()=>{__f.App.pages[0].objs[0].sw=14;__f.CmStyle.save('eraser',{size:4});});
    await rubE('mouse',1,[[200,110],[201,110]]);
    ok('EA1: a drawing set thicker after drawing is cut at its visible edge, outside its stored box',await eE(()=>__f.App.pages[0].objs[0].paths.length)===2);
    /* EA2: an arrow's head is hit where it is drawn, not in the empty space past its tip */
    await resetE();await addE({k:'line',id:'ar',L:[100,500,250,500],a1:'closed'});
    await eE(()=>__f.CmStyle.save('eraser',{size:2}));
    /* the tip is at x=250 (sw 2: head 10 long, 4.5 half-wide). 9.5 pt past it is inside the old disc's reach (R+10) and clearly outside the head's (R+1, miter R+2.4) */
    await rubE('mouse',1,[[259.5,500],[260,500]]);
    const arPast=await idsE()==='ar';
    /* with R=1 the body reaches only 2 pt from its centre line; (242,503.5) is 3.5 pt off the line and just inside the triangle (its edge is at y=503.6 there), so only the head can hit it */
    await eE(()=>__f.CmStyle.save('eraser',{size:1}));
    await rubE('mouse',1,[[242,503.5],[243,503.5]]);
    ok('EA2: a rub 9.5 pt past an arrow tip leaves the arrow, a rub on its head (off the line) erases it',arPast&&await idsE()==='');
    /* EAN3: [ and ] during a drag change what is erased from the next sample on */
    await resetE();await addE({k:'shape',id:'dz',x:300,y:300,w:80,h:50,fill:'#ffff00'});
    await downE('mouse',1,[340,250]);await ptrE('mouse',1,'pointermove',340,260);await wE(60);
    const dzFar=await idsE()==='dz';
    for(let i=0;i<5;i++) await pE.keyboard.press(']');
    await ptrE('mouse',1,'pointermove',340,271);await wE(60);
    const dzNear=await idsE()==='';
    await ptrE('mouse',1,'pointerup',340,271);await wE(120);
    ok('EAN3: ] mid-drag grows the reach to the ring: a sample only the larger circle reaches erases',dzFar&&dzNear);
    /* locked comments stay; the flash shows once */
    await resetE();await addE({k:'shape',id:'lk',x:300,y:300,w:80,h:50,fill:'#ffff00',locked:true});await addE({k:'shape',id:'lk2',x:300,y:360,w:80,h:50,fill:'#ffff00',locked:true});
    await eE(()=>{window.__n=0;const o=document.querySelector('#status'),mo=new MutationObserver(()=>{if(/locked/.test(o.textContent)) window.__n++;});mo.observe(o,{childList:true,characterData:true,subtree:true});window.__mo=mo;});
    await rubE('mouse',1,[[340,325],[340,350],[340,385]]);
    const flashN=await eE(()=>{window.__mo.disconnect();return [window.__n,document.querySelector('#status').textContent];});
    ok('locked comments stay, with one flash for the whole drag',await idsE()==='lk,lk2'&&await stepsE()===0&&flashN[0]===1&&/locked/.test(flashN[1]),flashN);
    /* Escape puts everything back; a drag over nothing adds no step */
    await resetE();await addE({k:'shape',id:'e1',x:300,y:300,w:80,h:50,fill:'#ffff00'});await addE({k:'ink',id:'e2',P:[[100,100,200,100,300,100]]});
    const eb=await pathsE();
    await downE('mouse',1,[340,325]);await ptrE('mouse',1,'pointermove',340,330);await ptrE('mouse',1,'pointermove',200,100);await wE(60);
    const mid=await eE(()=>__f.App.pages[0].objs.map(o=>o.id+(o.paths?o.paths.length:'')).join()),midSteps=await stepsE();
    await pE.keyboard.press('Escape');await wE(150);
    ok('Escape mid-drag puts everything back and leaves no undo step',mid==='e22'&&midSteps===1&&await idsE()==='e1,e2'&&await stepsE()===0&&await pathsE()===eb,[mid,midSteps]);
    await rubE('mouse',1,[[500,600],[520,620]]);
    ok('a drag that touches nothing adds no undo step',await stepsE()===0&&await idsE()==='e1,e2');
    /* one drag at a time */
    await resetE();await addE({k:'shape',id:'a1',x:300,y:300,w:80,h:50,fill:'#ffff00'});await addE({k:'shape',id:'a2',x:300,y:400,w:80,h:50,fill:'#ffff00'});
    await downE('mouse',1,[340,325]);
    await downE('touch',2,[340,425],{prim:false});await ptrE('touch',2,'pointermove',340,430,{prim:false});await ptrE('touch',2,'pointerup',340,430,{prim:false});
    await ptrE('mouse',1,'pointerup',340,325);await wE(120);
    ok('a second finger’s pointerdown does not start a second drag',await idsE()==='a2'&&await stepsE()===1);
    for(const only of [false,true]){
      await resetE();await eE(on=>__f.Prefs.set('stylusOnly',on),only);
      await addE({k:'shape',id:'a1',x:300,y:300,w:80,h:50,fill:'#ffff00'});await addE({k:'shape',id:'a2',x:300,y:400,w:80,h:50,fill:'#ffff00'});
      await downE('pen',1,[340,325]);await ptrE('pen',1,'pointermove',342,326);
      await downE('touch',2,[340,425],{prim:true});await ptrE('touch',2,'pointermove',340,430);await ptrE('touch',2,'pointerup',340,430);
      await ptrE('pen',1,'pointerup',342,326);await wE(120);
      ok('a stylus erase with a palm landing (isPrimary true) is one drag and one undo step, stylus only '+(only?'on':'off'),await idsE()==='a2'&&await stepsE()===1,[await idsE(),await stepsE()]);
    }
    /* stylus only: a finger pans and erases nothing */
    await resetE();await eE(()=>__f.Prefs.set('stylusOnly',true));
    await addE({k:'shape',id:'a1',x:300,y:300,w:80,h:50,fill:'#ffff00'});
    const dsk=()=>eE(()=>document.querySelector('#desk').scrollTop);
    await eE(()=>{document.querySelector('#desk').scrollTop=200;});await wE(100);
    const t0=await dsk();
    await ptrE('touch',3,'pointerdown',340,325);await eE(()=>{});
    await eE(()=>{const f=__f,v=f.Viewer.views.get(f.App.pages[0].id),c=f.nativeToClient(v,340,325);for(const dy of [-30,-60,-100]) document.elementFromPoint(c.x,c.y).dispatchEvent(new PointerEvent('pointermove',{bubbles:true,cancelable:true,pointerType:'touch',pointerId:3,isPrimary:true,button:-1,buttons:1,clientX:c.x,clientY:c.y+dy}));});
    await wE(60);await ptrE('touch',3,'pointerup',340,325);await wE(100);
    ok('stylus only: a finger drag in the Eraser pans the page and erases nothing',await idsE()==='a1'&&await stepsE()===0&&Math.abs(await dsk()-t0)>20,[t0,await dsk()]);
    await eE(()=>{__f.Prefs.set('stylusOnly',false);document.querySelector('#desk').scrollTop=0;});await wE(150);
    /* a real document switch during a drag ends the drag without undoing: the parked document keeps the erase made so far (M16) */
    await resetE();await addE({k:'shape',id:'a1',x:300,y:300,w:80,h:50,fill:'#ffff00'});await addE({k:'shape',id:'a2',x:300,y:400,w:80,h:50,fill:'#ffff00'});
    const docSw=await eE(()=>__f.App.docId);
    await downE('mouse',1,[340,325]);await ptrE('mouse',1,'pointermove',342,326);await wE(50);
    await eE(async()=>{await __f.newBlank();});await wE(700);
    const sw0=await eE(()=>[!!__f.Drag.cur,__f.History.undo.length,__f.App.pages[0].objs.length,!!__f.Eraser.cur]);
    await addE({k:'shape',id:'nb1',x:300,y:400,w:80,h:50,fill:'#ffff00'});/* the new document has a shape under the drag's path */
    /* pointer 1 is nominally still down: a fresh rub with pointer 2 must erase it (without the reset handler Eraser.cur and Drag.cur stay set and the press is eaten) */
    await downE('mouse',2,[340,420]);await ptrE('mouse',2,'pointermove',342,426);await wE(60);await ptrE('mouse',2,'pointerup',342,426);await wE(100);
    const sw1=await eE(()=>[__f.History.undo.length,__f.App.pages[0].objs.length,__f.History.undo.at(-1)?.label]);
    await eE(()=>__f.History.undoNow());await wE(100);
    sw1.push(await idsE());
    await ptrE('mouse',1,'pointerup',340,425);await wE(50);
    const blkSw=await eE(()=>__f.App.docId);
    await eE(async i=>{await __f.Docs.activate(i);},docSw);await wE(700);
    const sw2=await eE(()=>({ids:__f.App.pages[0].objs.map(o=>o.id).join(),top:__f.History.undo.at(-1)?.label,n:__f.History.undo.length}));
    await eE(()=>__f.History.undoNow());await wE(150);
    const sw3=await idsE();
    await eE(async i=>{await __f.Docs.close(i);},blkSw);await wE(500);
    ok('a real document switch mid-drag ends the drag; a fresh rub in the new document erases its shape in one step and undo restores it; switching back shows the erase so far, and one undo restores it',!sw0[0]&&!sw0[3]&&sw1[0]===1&&sw1[1]===0&&sw1[2]==='Erase'&&sw1[3]==='nb1'&&sw2.ids==='a2'&&sw2.top==='Erase'&&sw2.n===1&&sw3==='a1,a2',[sw0,sw1,sw2,sw3]);
    /* the ring's diameter is twice the radius times the zoom; the options and the keys */
    await resetE();await eE(()=>{__f.CmStyle.save('eraser',{size:20});});
    await pE.mouse.move(600,400);await pE.mouse.move(604,404);await wE(100);
    const ringD=await eE(()=>({d:+__f.PenRing.el.dataset.d,z:__f.Viewer.views.get(__f.App.pages[0].id).zoom(),shown:!__f.PenRing.el.hidden}));
    ok('the ring is the Eraser’s diameter, 2*R*zoom',ringD.shown&&Math.abs(ringD.d-40*ringD.z)<0.05,ringD);
    await SHOT(pE,'shot-eraser-ring-20-1500.png');
    await eE(()=>__f.CmStyle.save('eraser',{size:2}));await wE(50);
    await SHOT(pE,'shot-eraser-ring-2-1500.png');
    ok('the ring follows a changed size (at least 6 px)',await eE(()=>{const z=__f.Viewer.views.get(__f.App.pages[0].id).zoom();return Math.abs(+__f.PenRing.el.dataset.d-Math.max(6,4*z))<0.05;}));
    await eE(()=>__f.CmStyle.save('eraser',{size:10}));
    await pE.click('#strip [data-tool="eraser"]');await wE(250);
    const opt1=await eE(()=>{const el=document.querySelector('.pop.to-pop');return el?{title:el.querySelector('.to-title').textContent,prev:!!el.querySelector('.to-prev'),note:el.querySelector('.to-note')?.textContent,sw:!!el.querySelector('input[type=checkbox][aria-label="Erase with a stylus only"]'),modes:[...el.querySelectorAll('.to-choice button')].map(x=>x.textContent).join()}:null;});
    ok('clicking the active Eraser opens its options: size, mode with a note, stylus switch, no preview',opt1&&opt1.title==='Eraser'&&!opt1.prev&&/erased whole/.test(opt1.note)&&opt1.sw&&opt1.modes==='Partial,Whole stroke',opt1);
    await SHOT(pE,'shot-eraser-options-1500.png');
    await pE.locator('.to-pop .to-choice button[data-v="whole"]').click();await wE(80);
    await pE.locator('.to-pop .to-pre button[data-v="32"]').click();await wE(80);
    ok('the options write the size and the mode',await eE(()=>{const s=__f.CmStyle.get('eraser');return s.size===32&&s.mode==='whole';}));
    await pE.keyboard.press('Escape');await wE(120);
    /* screenshots: the options at 2560 px and dark, the strip with the Pen and the Eraser at 3440, 1280, 900 and 390 px */
    if(process.env.SHOTS){
      for(const [w,dark] of [[2560,false],[1280,false],[1280,true]]){
        await pE.setViewportSize({width:w,height:1000});await eE(d=>__f.Theme.set(d?'dark':'light'),dark);await wE(500);
        await pE.click('#strip [data-tool="eraser"]');await wE(450);
        /* a very wide window: the strip is left-aligned, so take the whole top strip down to the popover's bottom (the Eraser's button and its popover both in the shot) */
        const popB=await eE(()=>Math.ceil(document.querySelector('.pop.to-pop')?.getBoundingClientRect().bottom||520));
        await SHOT(pE,`shot-eraser-options-${w}${dark?'-dark':''}.png`,{clip:w>=2000?{x:0,y:0,width:w,height:Math.min(900,popB+40)}:{x:Math.max(0,w-760),y:0,width:Math.min(w,760),height:560}});await pE.keyboard.press('Escape');await wE(150);
      }
      await eE(()=>__f.Theme.set('light'));
      for(const w of [3440,1280,900,390]){await pE.setViewportSize({width:w,height:1000});await wE(500);await SHOT(pE,`shot-strip-pen-eraser-${w}.png`,{clip:{x:0,y:0,width:w,height:130}});}
      await pE.setViewportSize({width:1500,height:1000});await wE(400);
    }
    await pE.click('#desk',{position:{x:3,y:3}});await pE.keyboard.press('p');await wE(80);await pE.keyboard.press('e');await wE(100);
    ok('E chooses the Eraser',await eE(()=>__f.App.tool==='eraser'));
    await pE.keyboard.press('e');await wE(200);
    ok('E again opens its options',await eE(()=>__f.ToolOpts.isOpen('eraser')));
    await pE.keyboard.press('e');await wE(150);
    ok('and E in them closes them',await eE(()=>!__f.ToolOpts.isOpen()));
    /* the saved size and mode drive the next drag: a 32 pt radius reaches a shape 25 pt away; whole mode takes the whole stroke */
    await resetE();await eE(()=>__f.CmStyle.save('eraser',{size:32,mode:'whole'}));
    await addE({k:'shape',id:'n1',x:300,y:300,w:40,h:20,fill:'#ffff00'});await addE({k:'ink',id:'n2',P:[[100,100,200,100,300,100],[100,200,300,200]]});
    await rubE('mouse',1,[[270,310],[272,310]]);await rubE('mouse',1,[[200,90],[200,100]]);
    ok('the saved size reaches 25 pt away, and Whole stroke takes the stroke whole',await eE(()=>{const o=__f.App.pages[0].objs;return o.length===1&&o[0].id==='n2'&&o[0].paths.length===1;}));
    /* ----- v1.2.2 step E: [ and ], and the stylus's eraser end ----- */
    const EN={button:5,buttons:32};
    const inkNE=()=>eE(()=>__f.App.pages[0].objs.filter(o=>o.type==='ink').length);
    const toolE=()=>eE(()=>__f.App.tool);
    const keyE=(key,o={})=>eE(([key,o])=>{const ev=new KeyboardEvent('keydown',{key:key,bubbles:true,cancelable:true,...o});document.body.dispatchEvent(ev);return ev.defaultPrevented;},[key,o]);
    const inkSwE=()=>eE(()=>__f.CmStyle.get('ink').sw),erSzE=()=>eE(()=>__f.CmStyle.get('eraser').size);
    const cutE=()=>eE(()=>{const o=__f.App.pages[0].objs.find(o=>o.id==='e1');return o?o.paths.length:0;});
    const ink3=()=>addE({k:'ink',id:'e1',P:[[100,100,150,100,200,100,250,100,300,100]]});
    /* the eraser end erases in the Pen: the ink is cut, no ink is added, the tool is still the Pen */
    await resetE();await eE(()=>{__f.setTool('pen');__f.Pen.last=null;});await ink3();
    await rubE('pen',2,[[200,88],[200,100],[200,112]],EN);
    ok('E2: the eraser end erases in the Pen: the drawing is cut, no ink added, the tool is still the Pen',await cutE()===2&&await inkNE()===1&&await toolE()==='pen');
    ok('E2: the ring is released after the eraser end lifts',await eE(()=>__f.PenRing.forced===null));
    /* during the drag the ring shows the eraser's size */
    await ptrE('pen',2,'pointerdown',100,300,EN);await ptrE('pen',2,'pointermove',104,300,EN);await wE(60);
    const ringE=await eE(()=>({f:__f.PenRing.forced,d:+(__f.PenRing.el?__f.PenRing.el.dataset.d:0),hidden:__f.PenRing.el?__f.PenRing.el.hidden:null}));
    ok('E2: the ring shows the Eraser size (20 pt at zoom 1) during the eraser end drag',ringE.f==='eraser'&&Math.abs(ringE.d-20)<0.5&&ringE.hidden===false,ringE);
    await SHOT(pE,'shot-eraser-end-ring-1500.png',{clip:{x:300,y:250,width:400,height:200}});
    await ptrE('pen',2,'pointerup',104,300,EN);await wE(100);
    /* in Select: nothing selected; over a selected shape it goes */
    await resetE();await eE(()=>__f.setTool('select'));await ink3();await addE({k:'shape',id:'s1',x:300,y:300,w:80,h:50,fill:'#ffff00'});
    await rubE('pen',2,[[200,88],[200,100],[200,112]],EN);
    ok('E2: the eraser end erases in Select and selects nothing',await cutE()===2&&await eE(()=>__f.Sel.ids.size===0)&&await toolE()==='select');
    await eE(()=>__f.Sel.set(__f.App.pages[0].id,['s1']));await wE(100);
    await rubE('pen',2,[[340,320],[340,330]],EN);
    ok('E2: over a shape that is selected in Select, it is erased',!(await idsE()).includes('s1'),await idsE());
    /* the pen tip in Select still selects */
    await resetE();await eE(()=>__f.setTool('select'));await addE({k:'shape',id:'s1',x:300,y:300,w:80,h:50,fill:'#ffff00'});
    await rubE('pen',3,[[340,325],[340,325]]);
    ok('E2: the pen tip still selects in Select',await eE(()=>__f.Sel.ids.has('s1'))&&await idsE()==='s1');
    /* in Hand: no pan */
    await resetE();await eE(()=>__f.setTool('hand'));await addE({k:'ink',id:'e1',P:[[100,700,150,700,200,700,250,700,300,700]]});
    await eE(()=>{document.querySelector('#desk').scrollTop=300;});await wE(150);
    const pan0=await eE(()=>document.querySelector('#desk').scrollTop);
    await rubE('pen',2,[[200,712],[200,700],[200,688]],EN);
    ok('E2: the eraser end erases in Hand, with no pan (the desk was scrolled and the drag went up)',pan0>100&&await cutE()===2&&await eE(()=>document.querySelector('#desk').scrollTop)===pan0&&await toolE()==='hand',[pan0]);
    /* the pen tip in the Pen still draws */
    await resetE();await eE(()=>{__f.setTool('pen');__f.Pen.last=null;});
    await rubE('pen',4,[[100,500],[140,520],[180,500]]);
    ok('E2: the pen tip still draws in the Pen',await inkNE()===1);
    /* M12: draw, erase part, draw again within 1.5 s: a new drawing */
    await resetE();await eE(()=>{__f.setTool('pen');__f.Pen.last=null;__f.CmStyle.save('ink',{sw:2,color:'#C62828',opacity:1});});
    await ptrE('pen',4,'pointerdown',100,600,{});await ptrE('pen',4,'pointermove',150,600,{});await ptrE('pen',4,'pointermove',200,600,{});await ptrE('pen',4,'pointerup',200,600,{});
    await rubE('pen',5,[[150,590],[150,600],[150,610]],EN);
    await ptrE('pen',6,'pointerdown',100,650,{});await ptrE('pen',6,'pointermove',150,650,{});await ptrE('pen',6,'pointermove',200,650,{});await ptrE('pen',6,'pointerup',200,650,{});await wE(100);
    ok('E2: a stroke drawn right after an erase starts a new drawing, not joined to the cut one',await inkNE()===2,await inkNE());
    /* another group: nothing happens */
    await resetE();await eE(()=>__f.setTool('select'));await ink3();
    await pE.click('#rail [data-group="edit"]');await wE(250);
    await eE(()=>__f.setTool('select'));
    await rubE('pen',2,[[200,88],[200,100],[200,112]],EN);
    ok('E2: in another group the eraser end does nothing',await cutE()===1);
    await pE.click('#rail [data-group="comment"]');await wE(250);
    /* a touch during the eraser end drag adds nothing */
    await resetE();await eE(()=>__f.setTool('pen'));await ink3();
    await ptrE('pen',7,'pointerdown',200,100,EN);
    const n7=await inkNE();await ptrE('touch',8,'pointerdown',300,300,{});await ptrE('touch',8,'pointerup',300,300,{});
    await ptrE('pen',7,'pointerup',200,100,EN);await wE(100);
    ok('E2: a touch during the eraser end drag adds nothing',await inkNE()===n7);
    /* EC3: in the Rectangle tool, a touch during the eraser end drag draws no shape and adds no undo step */
    await resetE();await eE(()=>__f.setTool('rect'));await addE({k:'shape',id:'ec3',x:300,y:300,w:80,h:50,fill:'#ffff00'});
    await ptrE('pen',9,'pointerdown',340,325,EN);await ptrE('pen',9,'pointermove',342,326,{buttons:32});await wE(50);
    await ptrE('touch',10,'pointerdown',500,500,{});await ptrE('touch',10,'pointermove',540,540,{});await wE(30);await ptrE('touch',10,'pointerup',540,540,{});
    await ptrE('pen',9,'pointerup',342,326,EN);await wE(120);
    ok('EC3: a touch during the eraser end drag in the Rectangle tool draws no shape and adds no undo step',await idsE()===''&&await stepsE()===1,[await idsE(),await stepsE()]);
    /* ECN1: the ring returns when the window loses focus during an eraser end drag */
    await resetE();await eE(()=>__f.setTool('select'));await ink3();
    await ptrE('pen',11,'pointerdown',200,100,EN);
    const forced1=await eE(()=>__f.PenRing.forced);
    await eE(()=>window.dispatchEvent(new Event('blur')));await wE(50);
    ok('ECN1: the eraser end sets the ring, and a blur clears it',forced1==='eraser'&&await eE(()=>__f.PenRing.forced===null),forced1);
    await ptrE('pen',11,'pointerup',200,100,EN);await wE(100);
    /* EFN4: an element losing focus mid-drag leaves the ring alone; a window blur clears it; a press in a typing field goes to the field */
    await resetE();await eE(()=>__f.setTool('select'));await ink3();
    await ptrE('pen',11,'pointerdown',200,100,EN);
    await eE(()=>{const i=document.createElement('input');document.body.append(i);i.focus();i.blur();i.remove();});await wE(50);
    const forcedEl=await eE(()=>__f.PenRing.forced);
    await eE(()=>window.dispatchEvent(new Event('blur')));await wE(50);
    ok('EFN4: an element losing focus during an eraser end drag leaves the ring on the eraser; a window blur clears it',forcedEl==='eraser'&&await eE(()=>__f.PenRing.forced===null),forcedEl);
    await ptrE('pen',11,'pointerup',200,100,EN);await wE(100);
    await resetE();await eE(()=>__f.setTool('select'));await ink3();
    const taE=await eE(()=>{const f=__f,p=f.App.pages[0],v=f.Viewer.views.get(p.id),c=f.nativeToClient(v,200,100),ta=document.createElement('textarea');
      v.pg.append(ta);ta.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,cancelable:true,pointerType:'pen',pointerId:15,isPrimary:true,button:5,buttons:32,clientX:c.x,clientY:c.y}));
      const r={cur:!!f.Eraser.cur,drag:!!f.Drag.cur,forced:f.PenRing.forced};ta.remove();return r;});
    ok('EFN4: an eraser end press in a typing field erases nothing and starts no drag',!taE.cur&&!taE.drag&&!taE.forced&&await idsE()==='e1'&&await stepsE()===0,taE);
    /* EF2: a touch on a measurement's label during an eraser end drag in Select doesn't move the label */
    await resetE();await eE(()=>__f.setTool('select'));await ink3();await addE({k:'measure',id:'ef2m',x:300,y:700});
    const ef2lab=()=>eE(()=>JSON.stringify(__f.App.pages[0].objs.find(o=>o.id==='ef2m')?.lab||null));
    const ef2l0=await ef2lab();
    await ptrE('pen',16,'pointerdown',200,100,EN);
    const ef2r=await eE(()=>{const g=document.querySelector('.ob-ms .mlab');if(!g) return null;const r=g.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2,mk=(t,px,py)=>(document.elementFromPoint(px,py)||g).dispatchEvent(new PointerEvent(t,{bubbles:true,cancelable:true,pointerType:'touch',pointerId:17,isPrimary:true,button:t==='pointermove'?-1:0,buttons:t==='pointerup'?0:1,clientX:px,clientY:py}));
      mk('pointerdown',x,y);mk('pointermove',x+30,y+20);mk('pointermove',x+60,y+40);mk('pointerup',x+60,y+40);return true;});
    await ptrE('pen',16,'pointerup',200,100,EN);await wE(100);
    ok('EF2: a touch on a measurement label during an eraser end drag in Select moves nothing and adds no undo step',ef2r===true&&await ef2lab()===ef2l0&&await stepsE()===1&&await idsE()==='e1,ef2m',[ef2r,ef2l0,await ef2lab(),await stepsE()]);
    /* EFN5: a throw while a drag starts leaves no stuck Eraser.cur, so a later press on the desk still works */
    await resetE();await eE(()=>__f.setTool('select'));await addE({k:'note',id:'efn5',x:300,y:300});
    const errN5=errs.length;
    await eE(()=>{const T=__f.ObjTypes.note,e0=T.erase;T.erase=function(){T.erase=e0;throw new Error('efn5 boom');};});
    await ptrE('pen',18,'pointerdown',310,310,EN);await wE(50);
    const stuck5=await eE(()=>[!!__f.Eraser.cur,!!__f.Drag.cur]);
    await ptrE('pen',18,'pointerup',310,310,EN);await wE(50);
    const got5=errs.splice(errN5);
    await ptrE('mouse',1,'pointerdown',310,310);await ptrE('mouse',1,'pointerup',310,310);await wE(100);
    ok('EFN5: a throw while an erase starts leaves no stuck Eraser.cur, and a later press selects as usual',got5.length===1&&/efn5 boom/.test(got5[0])&&!stuck5[0]&&!stuck5[1]&&await eE(()=>__f.Sel.ids.has('efn5')),[got5,stuck5]);
    /* EG2: a throw in the first rub after an object was already hit leaves no 'Erase' step and the objects in place */
    await resetE();await eE(()=>__f.setTool('select'));await addE({k:'shape',id:'eg2s',x:300,y:300,w:80,h:50,fill:'#ffff00'});await addE({k:'note',id:'eg2n',x:310,y:310});
    const errG2=errs.length;
    await eE(()=>{const T=__f.ObjTypes.note,e0=T.erase;T.erase=function(){T.erase=e0;throw new Error('eg2 boom');};});
    await ptrE('pen',19,'pointerdown',320,320,EN);await wE(50);
    const eg2=await eE(()=>[!!__f.Eraser.cur,__f.History.undo.length,__f.App.pages[0].objs.map(o=>o.id).join()]);
    await ptrE('pen',19,'pointerup',320,320,EN);await wE(50);
    const gotG2=errs.splice(errG2);
    ok('EG2: a throw in the first rub after an object was hit leaves no Erase step and keeps the objects',gotG2.length===1&&/eg2 boom/.test(gotG2[0])&&!eg2[0]&&eg2[1]===0&&eg2[2]==='eg2s,eg2n',[gotG2,eg2]);
    /* EG1: a throw in the last frame (a rAF pending at release) leaves no stuck Eraser.cur, so a later press on the desk still works */
    await resetE();await eE(()=>__f.setTool('select'));await addE({k:'note',id:'eg1n',x:300,y:300});await addE({k:'shape',id:'eg1s',x:300,y:500,w:80,h:50,fill:'#ffff00'});
    const errG1=errs.length;
    await eE(()=>{const f=__f,p=f.App.pages[0],v=f.Viewer.views.get(p.id),L0=v.layer;
      const fire=(t,px,py)=>{const c=f.nativeToClient(v,px,py);document.elementFromPoint(c.x,c.y).dispatchEvent(new PointerEvent(t,{bubbles:true,cancelable:true,pointerType:'pen',pointerId:20,isPrimary:true,button:t==='pointerdown'?5:-1,buttons:t==='pointerup'?0:32,clientX:c.x,clientY:c.y}));};
      fire('pointerdown',310,310);fire('pointermove',320,330);
      v.layer=function(){v.layer=L0;throw new Error('eg1 boom');};
      fire('pointerup',320,330);});
    await wE(100);
    const stuckG1=await eE(()=>[!!__f.Eraser.cur,!!__f.Drag.cur]);
    errs.splice(errG1);
    await eE(()=>__f.History.clear());
    ok('EG1: a throw in the last frame of an erase leaves no stuck Eraser.cur',!stuckG1[0]&&!stuckG1[1],stuckG1);
    /* EC2: the eraser end on a note's popup erases nothing, leaves the popup open and the tool unchanged */
    await resetE();await eE(()=>__f.setTool('select'));await addE({k:'note',id:'ec2n',x:300,y:300});
    await eE(()=>{const p=__f.App.pages[0];__f.CmPop.open(p.objs.find(o=>o.id==='ec2n'),p);});await wE(300);
    const hd=await eE(()=>{const f=__f,p=f.App.pages[0],v=f.Viewer.views.get(p.id),r=document.querySelector('.cm-pop .cm-ph').getBoundingClientRect(),n=f.clientToNative(v,r.left+r.width/2,r.top+r.height/2);return {cx:r.left+r.width/2,cy:r.top+r.height/2,nx:n.x,ny:n.y};});
    await addE({k:'shape',id:'ec2s',x:hd.nx-40,y:hd.ny-25,w:80,h:50,fill:'#ffff00'});
    await eE(h=>{const t=document.querySelector('.cm-pop .cm-ph'),mk=(type,x,y)=>t.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,pointerType:'pen',pointerId:12,isPrimary:true,button:type==='pointerdown'?5:type==='pointermove'?-1:0,buttons:type==='pointerup'?0:32,clientX:x,clientY:y}));mk('pointerdown',h.cx,h.cy);mk('pointermove',h.cx+3,h.cy);mk('pointerup',h.cx+3,h.cy);},hd);await wE(150);
    ok('EC2: the eraser end on a note’s popup erases nothing beneath it, leaves it open and the tool unchanged',await idsE()==='ec2n,ec2s'&&await eE(()=>!!document.querySelector('.cm-pop'))&&await toolE()==='select'&&await stepsE()===0,[await idsE(),await stepsE()]);
    await eE(()=>__f.CmPop.close());
    /* EC1: a cancelled erase after autosave kept the half-erased state: Escape must leave the library with the restored one */
    await resetE();await addE({k:'shape',id:'ec1',x:300,y:300,w:80,h:50,fill:'#ffff00'});
    const kept=()=>eE(async()=>{const st=await __f.LibDB.tx(['states'],'readonly',S=>S.states.get(__f.App.docId));return !!st&&st.snap.pages.some(j=>j.includes('"ec1"'));});
    const settle=()=>pE.waitForFunction(()=>__f.Lib.ver===__f.Lib.saved&&!__f.Lib.busy&&!__f.Lib.t,null,{timeout:12000}).catch(()=>{});
    await eE(()=>__f.markDirty());await settle();
    const keptBefore=await kept();
    await downE('mouse',1,[340,325]);await ptrE('mouse',1,'pointermove',342,326);await wE(50);
    await eE(()=>{__f.Lib.save();});await settle();
    const keptMid=await kept();
    await pE.keyboard.press('Escape');await wE(150);
    const back1=await idsE();
    await settle();await wE(300);await settle();
    ok('EC1: Escape after autosave kept the half-erased state leaves the restored state in the library',keptBefore&&!keptMid&&back1==='ec1'&&await kept(),[keptBefore,keptMid,back1]);
    await ptrE('mouse',1,'pointerup',342,326);await wE(100);
    /* the keys */
    await eE(()=>{__f.setTool('pen');__f.CmStyle.save('ink',{sw:2});});
    await keyE(']');ok('E1: ] thickens the Pen one rung',await inkSwE()===3);
    await keyE('[');await keyE('[');ok('E1: [ thins it',await inkSwE()===1.5);
    await eE(()=>__f.CmStyle.save('ink',{sw:2.5}));await keyE(']');ok('E1: from between two rungs, the next rung up',await inkSwE()===3);
    await eE(()=>__f.CmStyle.save('ink',{sw:24}));const pv=await keyE(']');ok('E1: at the top of the Pen ladder it stays',await inkSwE()===24&&pv===true);
    await eE(()=>__f.CmStyle.save('ink',{sw:0.5}));await keyE('[');ok('E1: and at the bottom',await inkSwE()===0.5);
    await eE(()=>__f.CmStyle.save('ink',{sw:2}));
    await keyE(']',{altKey:true});ok('E1: ] with Alt alone works',await inkSwE()===3);
    await keyE(']',{altKey:true,ctrlKey:true});ok('E1: ] with Ctrl+Alt (AltGr) works',await inkSwE()===4);
    const pc=await keyE(']',{ctrlKey:true});ok('E1: Ctrl alone does nothing',await inkSwE()===4&&pc===false);
    await keyE(']',{metaKey:true});ok('E1: Cmd does nothing',await inkSwE()===4);
    await eE(()=>{__f.setTool('eraser');__f.CmStyle.save('eraser',{size:10});});
    await keyE(']');ok('E1: ] enlarges the Eraser along its ladder',await erSzE()===12);
    await eE(()=>__f.CmStyle.save('eraser',{size:7}));await keyE('[');ok('E1: [ from between rungs goes to the next one down',await erSzE()===6);
    await eE(()=>__f.CmStyle.save('eraser',{size:60}));await keyE(']');ok('E1: the Eraser stops at 60',await erSzE()===60);
    await eE(()=>__f.CmStyle.save('eraser',{size:2}));await keyE('[');ok('E1: and at 2',await erSzE()===2);
    await eE(()=>{__f.setTool('select');});const pn=await keyE(']');ok('E1: a tool without a size leaves the keys alone',pn===false&&await erSzE()===2);
    /* typing in a text field */
    await eE(()=>{__f.setTool('pen');__f.CmStyle.save('ink',{sw:2});const i=document.createElement('input');i.type='text';i.id='tmp-ti';document.body.append(i);i.focus();});
    const tp=await eE(()=>{const ev=new KeyboardEvent('keydown',{key:']',bubbles:true,cancelable:true});document.querySelector('#tmp-ti').dispatchEvent(ev);return ev.defaultPrevented;});
    ok('E1: typing ] in a text field does nothing',tp===false&&await inkSwE()===2);
    await eE(()=>document.querySelector('#tmp-ti').remove());
    /* with the Eraser's options open and a slider focused, ] changes the stored size and the slider */
    await eE(()=>{__f.setTool('eraser');__f.CmStyle.save('eraser',{size:10});});
    await pE.click('#strip [data-tool="eraser"]');await wE(300);
    ok('E1: the options are open',await eE(()=>__f.ToolOpts.isOpen('eraser')));
    await eE(()=>document.querySelector('.to-pop input[type=range]').focus());
    await pE.keyboard.press(']');await wE(150);
    ok('E1: with the options open and the slider focused, ] changes the size and the slider',await erSzE()===12&&await eE(()=>+document.querySelector('.to-pop input[type=range]').value)===12,[await erSzE()]);
    await pE.keyboard.press('Escape');await wE(120);
    /* v1.3.1: a comment sent behind is page content, so the Eraser leaves it alone (a real comment ink is erased first, so "left alone" is told from "eraser broken") */
    await resetE();
    await addE({k:'ink',id:'ec1',P:[[100,100,150,100,200,100,250,100,300,100]]});
    await addE({k:'ink',id:'ef1',P:[[100,200,150,200,200,200,250,200,300,200]]});
    await addE({k:'shape',id:'ef2',x:300,y:300,w:80,h:50,fill:'#ffff00'});
    await eE(()=>{const f=__f,p=f.App.pages[0];f.Sel.set(p.id,['ef1','ef2']);f.arrange('back');f.Sel.clear();f.setTool('eraser');});await wE(250);
    ok('the flat ink and shape of the Eraser check were made through the real Arrange path (flat, no ann)',await eE(()=>['ef1','ef2'].every(id=>{const o=__f.App.pages[0].objs.find(x=>x.id===id);return o.flat===true&&!('ann' in o);})));
    const flJsE=()=>eE(()=>JSON.stringify(['ef1','ef2'].map(id=>__f.App.pages[0].objs.find(x=>x.id===id))));
    const ec0=await eE(()=>JSON.stringify(__f.App.pages[0].objs.find(x=>x.id==='ec1').paths));
    await rubE('mouse',1,[[200,88],[200,100],[200,112]]);
    ok('Eraser control: a real comment ink is rubbed and cut',await eE(c=>JSON.stringify(__f.App.pages[0].objs.find(x=>x.id==='ec1')?.paths)!==c,ec0));
    const flE0=await flJsE(),stE0=await stepsE();
    await rubE('mouse',1,[[200,188],[200,200],[200,212]]);
    await rubE('mouse',1,[[340,288],[340,325],[340,360]]);
    await eE(()=>__f.CmStyle.save('eraser',{mode:'whole'}));
    await rubE('mouse',1,[[100,188],[200,200],[300,212]]);
    await rubE('mouse',1,[[300,325],[340,325],[380,325]]);
    ok('Eraser: rubbing across a flat ink and a flat shape (partly and wholly) changes neither, and adds no undo step',await flJsE()===flE0&&await stepsE()===stE0,[stE0,await stepsE()]);
    /* a saved size survives a reload */
    await eE(()=>__f.CmStyle.save('eraser',{size:23}));await pE.reload();await pE.waitForFunction(()=>window.__f);
    ok('a saved Eraser size survives a reload',await eE(()=>__f.CmStyle.get('eraser').size===23));
    await eE(()=>{localStorage.removeItem('folio:cmStyle');localStorage.removeItem('folio:stylusOnly');});
    await pE.close();
  }
  /* ----- Flat items (v1.3.1): annotate items sent behind become page content and keep their look; screen only here (A11) ----- */
  {const pF=await b.newPage({viewport:{width:2200,height:1000}});pF.on('pageerror',e=>errs.push('flat items: '+e.message));
   const eF=(f,a)=>pF.evaluate(f,a),wF=ms=>pF.waitForTimeout(ms);
   await pF.goto('http://127.0.0.1:'+HP+'/index.html');await pF.waitForFunction(()=>window.__f);
   const [fcF]=await Promise.all([pF.waitForEvent('filechooser'),pF.click('#hmain .tile[data-act="open"]')]);
   await fcF.setFiles(path.join(process.argv[2],'test.pdf'));await pF.waitForFunction(()=>__f.App.pages.length===2&&!!document.querySelector('#pages .pw canvas'));
   const pxF='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
   await eF(u=>{const f=__f,pg=f.App.pages[0],B={rot:0};f.App.assets.set('fas',{url:u});
     pg.objs.push({id:'f_rect',type:'shape',shape:'rect',x:40,y:60,w:120,h:60,stroke:'#C00000',sw:3,fill:'#FFE0E0',flat:true,...B},
      {id:'f_ell',type:'shape',shape:'ellipse',x:200,y:60,w:120,h:60,stroke:'#1F5FD6',sw:3,dash:true,flat:true,...B},
      {id:'f_box',type:'text',text:'Boxed',font:'sans',size:16,color:'#000000',align:'left',lh:1.2,pad:2,bd:'#C00000',bw:2,bg:'#FFFBCC',x:360,y:60,w:120,h:40,flat:true,...B},
      {id:'f_line',type:'line',color:'#C00000',sw:3,x:40,y:180,w:150,h:40,flat:true,...B},
      {id:'f_arrow',type:'line',color:'#1F5FD6',sw:3,a1:'open',x:220,y:180,w:150,h:40,flat:true,...B},
      {id:'f_ink',type:'ink',color:'#008800',sw:4,paths:[[0,0.5,0.5,0,1,0.5]],x:400,y:180,w:120,h:50,flat:true,...B},
      {id:'f_tst',type:'stamp',kind:'text',text:'DRAFT',color:'#C62828',x:40,y:280,w:120,h:40,flat:true,...B},
      {id:'f_ist',type:'stamp',kind:'image',asset:'fas',x:200,y:280,w:60,h:60,flat:true,...B},
      {id:'c_rect',type:'shape',shape:'rect',x:300,y:280,w:120,h:60,stroke:'#C00000',sw:3,fill:'#FFE0E0',ann:{by:'Me',at:1,txt:''},...B});
     f.objsChanged(pg);f.setTool('select');},pxF);
   await wF(400);
   const barOf=()=>eF(()=>[...document.querySelectorAll('.so-bar button,.so-bar select')].map(x=>x.getAttribute('aria-label')||x.title||x.textContent));
   const ids=['f_rect','f_ell','f_box','f_line','f_arrow','f_ink','f_tst','f_ist'];
   for(const id of ids){
     await eF(i=>{const f=__f,p=f.App.pages[0];f.Sel.set(p.id,[i]);},id);await wF(150);
     const r=await eF(i=>{const f=__f,o=f.App.pages[0].objs.find(x=>x.id===i),el=document.querySelector('.ob[data-oid="'+i+'"]');
       return {look:f.cmLook(o),cls:el?[...el.classList].join(' '):null,heads:[...document.querySelectorAll('#insp-body h2')].map(h=>h.textContent)};},id);
     r.bar=await barOf();
     const t=id.replace('f_','');
     ok('flat '+t+': a comment look, no cm class, its zone class, no Comment section or button',r.look&&r.cls&&!/\bcm\b/.test(r.cls)&&/\bz-front\b/.test(r.cls)&&!r.heads.includes('Comment')&&!r.bar.some(x=>/^Comment$|^Open/.test(x)),JSON.stringify(r));
     if(id!=='f_ist'&&id!=='f_tst'&&id!=='f_box') ok('flat '+t+': the Inspector has Style',r.heads.includes('Style'),JSON.stringify(r.heads));
     const want={f_rect:['Border color','Fill color','Line width'],f_ell:['Border color','Fill color','Line width'],f_line:['Color','Line width'],f_arrow:['Color','Line width'],f_ink:['Color','Line width'],f_tst:['Color']}[id];
     if(want) ok('flat '+t+': the quick bar has '+want.join(', '),want.every(w=>r.bar.includes(w)),JSON.stringify(r.bar));
     await pF.keyboard.press('Enter');await wF(120);
     ok('flat '+t+': Enter opens no popover',!await eF(()=>!!__f.CmPop.cur));
     await eF(i=>{document.querySelector('.ob[data-oid="'+i+'"]').dispatchEvent(new MouseEvent('dblclick',{bubbles:true}));},id);await wF(120);
     ok('flat '+t+': double-click opens no popover',!await eF(()=>!!__f.CmPop.cur));
     await eF(()=>__f.CmPop.close?.());
   }
   ok('a flat text box reads text box; flat and comment shapes both paint SVG',await eF(()=>{const f=__f;return f.ObjTypes.text.label(f.App.pages[0].objs.find(o=>o.id==='f_box'))==='text box'&&!!document.querySelector('.ob[data-oid="f_rect"] svg')&&!!document.querySelector('.ob[data-oid="c_rect"] svg');}));
   ok('a comment shape keeps its cm class and its Comment section',await eF(()=>{const f=__f,p=f.App.pages[0];f.Sel.set(p.id,['c_rect']);return /\bcm\b/.test(document.querySelector('.ob[data-oid="c_rect"]').className)&&[...document.querySelectorAll('#insp-body h2')].some(h=>h.textContent==='Comment');}));
   /* a back-zone flat item keeps z-back and no cm (the cm class would lift it to z-index 11) */
   await eF(()=>{const f=__f,p=f.App.pages[0],o=p.objs.find(x=>x.id==='f_ink');o.z='back';f.objsChanged(p);});await wF(200);
   ok('a flat ink with z back gets z-back and not cm',await eF(()=>{const c=document.querySelector('.ob[data-oid="f_ink"]').className;return /\bz-back\b/.test(c)&&!/\bcm\b/.test(c);}));
   await eF(()=>{const f=__f,p=f.App.pages[0];delete p.objs.find(x=>x.id==='f_ink').z;f.objsChanged(p);});
   /* the quick bar rebuilds when an item turns into page content (its key has the ann state) */
   await eF(()=>{const f=__f,p=f.App.pages[0];f.Sel.set(p.id,['c_rect']);});await wF(150);
   const bar1=await barOf();
   await eF(()=>{const f=__f,p=f.App.pages[0],o=p.objs.find(x=>x.id==='c_rect');delete o.ann;o.flat=true;f.objsChanged(p);});await wF(250);
   const bar2=await barOf();
   ok('the quick bar loses its Comment button once the item is page content',bar1.includes('Comment')&&!bar2.includes('Comment'),JSON.stringify([bar1,bar2]));
   /* the pen does not join a flat drawing within 1.5 s */
   await eF(()=>{__f.setTool('pen');window.__pn0=__f.App.pages[0].objs.filter(o=>o.type==='ink').length;});
   const pgBox=await eF(()=>{const r=document.querySelector('#pages .pw canvas').getBoundingClientRect();return {x:r.x,y:r.y};});
   const stroke=async(x,y)=>{await pF.mouse.move(x,y);await pF.mouse.down();await pF.mouse.move(x+40,y+10,{steps:4});await pF.mouse.up();};
   await stroke(pgBox.x+300,pgBox.y+500);
   await eF(()=>{const o=__f.App.pages[0].objs.filter(x=>x.type==='ink'&&x.ann).at(-1);delete o.ann;o.flat=true;});
   await stroke(pgBox.x+300,pgBox.y+520);
   const inks=await eF(()=>__f.App.pages[0].objs.filter(o=>o.type==='ink').map(o=>({ann:!!o.ann,flat:!!o.flat,n:o.paths.length})));
   const pn0=await eF(()=>window.__pn0);
   ok('the Pen starts a new drawing after a flat one (no joining within 1.5 s)',inks.length===pn0+2&&inks.at(-1).ann&&inks.at(-2).flat&&!inks.at(-2).ann&&inks.at(-2).n===1,JSON.stringify(inks));
   await eF(()=>__f.setTool('select'));
   /* screenshot, wide window */
   await eF(()=>{const f=__f,p=f.App.pages[0];f.Sel.set(p.id,['f_rect']);});await wF(300);
   await SHOT(pF,'flat-shape-wide.png');
   await pF.close();}
  /* ----- Grapheme clusters (v1.4.0): a text object's wrapping, caret and cuts keep an emoji family, a flag and a keycap whole ----- */
  {const pGr=await b.newPage({viewport:{width:1400,height:900}});pGr.on('pageerror',e=>errs.push('graphemes: '+e.message));
   const eGr=(f,a)=>pGr.evaluate(f,a),wGr=ms=>pGr.waitForTimeout(ms);
   await pGr.goto('http://127.0.0.1:'+HP+'/index.html');await pGr.waitForFunction(()=>window.__f&&window.__fg);
   const [fcGr]=await Promise.all([pGr.waitForEvent('filechooser'),pGr.click('#hmain .tile[data-act="open"]')]);
   await fcGr.setFiles(path.join(process.argv[2],'test.pdf'));await pGr.waitForFunction(()=>__f.App.pages.length===2&&!!document.querySelector('#pages .pw canvas'));
   const GR_FAM='\u{1F468}\u200D\u{1F469}\u200D\u{1F467}\u200D\u{1F466}',GR_LONE=/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;
   const grEmoji=await eGr(fam=>{const f=__f,o={font:'sans',size:20,bold:false,italic:false},one=f.Measure.w(fam,o),two=f.Measure.w('\u{1F468}\u{1F469}',o);return {one,two};},GR_FAM);
   const grOk=grEmoji.one<=26&&grEmoji.two>26;/* this machine's fonts draw the family as one glyph that fits a 26 pt box, and two separate emoji wider */
   /* a double click on a text object or a text box gives the editor the keyboard (review round 3, F1): real input only, and whatever the emoji fonts, on an object of its own that goes away after */
   await eGr(()=>{const f=__f,p=f.App.pages[0],o=__fi.mkText(p,'abc',false);Object.assign(o,{size:20,pad:2,w:300,x:100,y:120,font:'sans'});o.h=f.layoutText(o).H;f.History.push('Add text');p.objs.push(o);f.objsChanged(p);window.__grF1=o.id;});
   for(const [nm,ann] of [['a text object',false],['an Annotate text box',true]]){
    await eGr(([t,ann])=>{const f=__f,p=f.App.pages[0],o=p.objs.find(x=>x.id===window.__grF1);o.text='abc';o.w=300;o.auto=false;if(ann){o.ann=f.mkAnn();o.bg='#FFFFFF';o.bd='#000000';o.bw=1;}else{delete o.ann;}__fg.fitText(o);f.objsChanged(p);f.setTool('select');f.goToPage(0);f.Sel.clear?.();},[nm,ann]);await wGr(300);
    const dd=await eGr(()=>{const f=__f,p=f.App.pages[0],o=p.objs.find(x=>x.id===window.__grF1),v=f.Viewer.views.get(p.id),r=v.wrap.getBoundingClientRect(),z=f.App.z,L=f.layoutText(o);
     return {x:r.left+(o.x+L.pad+f.Measure.w('a',o)+f.Measure.w('b',o)/2)*z,y:r.top+(o.y+L.pad+o.size*0.6)*z};});
    await pGr.mouse.dblclick(dd.x,dd.y);await wGr(300);
    await pGr.keyboard.press('End');await pGr.keyboard.press('q');await pGr.keyboard.press('h');await wGr(100);
    const dk=await eGr(()=>{const S=__fi.TextEdit.on,r=S?{text:S.o.text,focus:document.activeElement===S.ta,tool:__f.App.tool}:null;if(S) __fi.TextEdit.done();return r;});
    ok('a real double click on '+nm+' gives the editor the keyboard: typed letters land in the text and are not tool keys',!!dk&&dk.focus&&dk.text==='abcqh'&&dk.tool==='select',dk);
   }
   await eGr(()=>{const f=__f,p=f.App.pages[0],i=p.objs.findIndex(x=>x.id===window.__grF1);if(i>=0){f.History.push('Delete');p.objs.splice(i,1);f.objsChanged(p);}f.Sel.clear?.();});await wGr(200);
   if(!grOk){skips.push('graphemes browser checks (no emoji font that joins the family here)');console.log('SKIP graphemes browser checks',JSON.stringify(grEmoji));}
   else{
    const mk=async(text,w=30)=>eGr(([t,w])=>{const f=__f,p=f.App.pages[0],o=__fi.mkText(p,t,false);Object.assign(o,{size:20,pad:2,w,x:100,y:120,font:'sans'});o.h=f.layoutText(o).H;f.History.push('Add text');p.objs.push(o);f.objsChanged(p);window.__grO=o.id;return o.id;},[text,w]);
    const grLines=()=>eGr(()=>{const o=__f.App.pages[0].objs.find(x=>x.id===window.__grO),L=__f.layoutText(o),B=new Set(__fg.graphemeBounds(o.text)),ends=L.starts.map((s,i)=>s+L.lines[i].length);
      return {text:o.text,n:L.lines.length,starts:L.starts,ends,okS:L.starts.every(s=>B.has(s)),okE:ends.every(e=>B.has(e)),join:L.lines.join('')===o.text||L.lines.join('').replace(/\s+/g,'')===o.text.replace(/\s+/g,'')};});
    await mk('');
    await eGr(()=>{const p=__f.App.pages[0],o=p.objs.find(x=>x.id===window.__grO);__fi.TextEdit.start(o,p,{isNew:true,noHistory:true,caret:0});});
    await pGr.keyboard.insertText(GR_FAM+'\u{1F1E9}\u{1F1EA}1\uFE0F\u20E3');await wGr(150);
    const g1=await grLines();
    ok('typed emoji wrap in a narrow text box only between clusters (every line start and end is a cluster boundary)',g1.n>=3&&g1.okS&&g1.okE&&g1.join,g1);
    await eGr(()=>__fi.TextEdit.done());
    /* the caret: start snaps, and the live caretAt only answers cluster boundaries */
    await eGr(()=>{const f=__f,p=f.App.pages[0],o=p.objs.find(x=>x.id===window.__grO);o.text='\u{1F600}x';o.w=200;o.auto=false;__fg.fitText(o);f.objsChanged(p);__fi.TextEdit.start(o,p,{caret:1});});
    const c1=await eGr(()=>{const t=__fi.TextEdit.on.ta,r={s:t.selectionStart};__fi.TextEdit.done();return r;});
    ok('starting an edit with the caret inside an emoji puts it before the emoji',c1.s===0,c1);
    await eGr(fam=>{const f=__f,p=f.App.pages[0],o=p.objs.find(x=>x.id===window.__grO);o.text=fam+'x';o.w=300;__fg.fitText(o);__fi.TextEdit.start(o,p,{caret:5});},GR_FAM);
    const c2=await eGr(()=>{const t=__fi.TextEdit.on.ta,r={s:t.selectionStart};__fi.TextEdit.done();return r;});
    ok('a caret inside a family goes to a boundary of it',c2.s===0||c2.s===11,c2);
    const sw=await eGr(()=>{const f=__f,p=f.App.pages[0],o=p.objs.find(x=>x.id===window.__grO);o.text='a\u{1F600}b';o.w=300;__fg.fitText(o);const L=f.layoutText(o),B=__fg.graphemeBounds(o.text),r=new Set();
      for(let x=-5;x<=60;x++) r.add(__fg.caretAt(o,{x:o.x+L.pad+x,y:o.y+L.pad+8}));return {r:[...r].sort((a,c)=>a-c),B};});
    ok('the live caretAt answers only cluster boundaries across the line, and reaches both sides of the emoji',sw.r.every(i=>sw.B.includes(i))&&sw.r.includes(1)&&sw.r.includes(3),sw);
    /* a double click in the middle of the emoji, then typing a letter */
    await eGr(()=>{const f=__f,p=f.App.pages[0],o=p.objs.find(x=>x.id===window.__grO);o.text='a\u{1F600}b';__fg.fitText(o);f.objsChanged(p);f.setTool('select');f.goToPage(0);f.Sel.clear?.();});await wGr(300);
    const dc=await eGr(()=>{const f=__f,p=f.App.pages[0],o=p.objs.find(x=>x.id===window.__grO),v=f.Viewer.views.get(p.id),r=v.wrap.getBoundingClientRect(),z=f.App.z,L=f.layoutText(o),m=f.Measure,a=m.w('a',o),e=m.w('\u{1F600}',o);
      return {x:r.left+(o.x+L.pad+a+e/2)*z,y:r.top+(o.y+L.pad+o.size*0.6)*z};});
    await pGr.mouse.dblclick(dc.x,dc.y);await wGr(300);
    const dc1=await eGr(()=>{const S=__fi.TextEdit.on;if(!S) return null;const o=S.o;return {s:S.ta.selectionStart,e:S.ta.selectionEnd,B:__fg.graphemeBounds(o.text)};});
    ok('a double click in the middle of an emoji starts an edit with the caret on a cluster boundary',!!dc1&&dc1.B.includes(dc1.s)&&dc1.B.includes(dc1.e),dc1);
    if(dc1){await pGr.keyboard.press('Home');await pGr.keyboard.press('ArrowRight');await pGr.keyboard.press('ArrowRight');await pGr.keyboard.type('q');await wGr(100);}
    const ty=await eGr(()=>{const S=__fi.TextEdit.on,t=S?S.o.text:null;if(S) __fi.TextEdit.done();return t;});
    ok('typing a letter next to an emoji leaves no lone surrogate',ty!==null&&!GR_LONE.test(ty)&&/q/.test(ty),ty);
    /* a pasted text cut at 20,000 characters does not split a trailing emoji */
    const pt=await eGr(()=>{const f=__f,t='a'.repeat(19999)+'\u{1F600}'+'tail',p=f.App.pages[f.App.cur],n0=p.objs.length;
      const ret=__fi.pasteText({clipboardData:{getData:()=>t},preventDefault(){}});const o=p.objs[p.objs.length-1];return {ret,added:p.objs.length-n0,len:o.text.length,last:o.text.charCodeAt(o.text.length-1)};});
    ok('a paste cut at 20,000 characters ends at a cluster boundary (no half emoji)',pt.added===1&&pt.len===19999&&pt.last===97,pt);
   }
   /* per keystroke (G18): laying out 5,000 characters after each typed letter, for a plain object and a twin one, curly quotes and dashes alone and with an emoji family on every line. Measured on this machine before step 2 (the head of step 1): plain 0.4 ms, twin 1.5 ms; after step 2: plain 0.4, twin 2.6 to 2.9; with the GFAST fast path in txRuns, pfShow and pfWidth (review round 1, PX1): plain 0.5 / 0.5, twin 1.7 / 2.1 (curly / emoji). The bound is loose (25 ms: far more than three times those) and only catches a layout that costs per keystroke what a render does. */
   const tmGr=await eGr(()=>{
    const f=__f,out={},curly='\u201CThe quick\u201D \u2013 it\u2019s \u2018fine\u2019, said Tom\u2026 and \u2014 so on. ',fam='\u{1F468}\u200D\u{1F469}\u200D\u{1F467}\u200D\u{1F466}';
    const mk=(n,s)=>{let t='';while(t.length<n) t+=s;return t.slice(0,n);};
    const run=(name,text,extra)=>{
     const o={type:'text',text,size:12,pad:2,w:520,font:'sans',lh:1.2,...extra};
     f.layoutText(o);const ts=[];
     for(let i=0;i<31;i++){o.text+='abcdefghij'[i%10];const t0=performance.now();f.layoutText(o);ts.push(performance.now()-t0);}
     ts.shift();ts.sort((a,b)=>a-b);out[name]=Math.round(ts[ts.length>>1]*10)/10;
    };
    run('plain',mk(5000,curly));run('plain emoji',mk(5000,curly.repeat(2)+fam+' \n'));
    run('twin',mk(5000,curly),{tw:'carlito'});run('twin emoji',mk(5000,curly.repeat(2)+fam+' \n'),{tw:'carlito'});
    return out;});
   console.log('keystroke layout, median ms:',JSON.stringify(tmGr));
   ok('typing in 5,000 characters of curly quotes, dashes and emoji lays out in well under a frame, for a plain and a twin object',Object.values(tmGr).every(v=>v<25),tmGr);
   await pGr.close();}
  /* ----- Saving PDFs, Extract and Split (the saved files are checked with pikepdf and pdfium) ----- */
  const D7=process.argv[2],PL=path.join(E.HERE,'node_modules','pdf-lib','dist','pdf-lib.min.js');
  const facts=(f,q)=>{try{return JSON.parse(PYX([`${path.join(__dirname,'check_pdf.py')}`,`${f}`,`${JSON.stringify(q||{})}`],{stdio:['ignore','pipe','pipe']}).toString());}
    catch(e){console.log('check_pdf failed:',(e.stderr||'').toString().split('\n').slice(-6).join('\n'));return {annx:[[],[],[]],px:[],text:[],files:[],rot:[],crop:[],outline:[],info:{},found:[],annots:[]};}};
  const p7=await b.newPage({viewport:{width:1400,height:900}});
  p7.on('pageerror',e=>errs.push(e.message));
  await p7.route('**/pdf-lib.min.js',r=>r.fulfill({path:PL,contentType:'text/javascript'}));
  const e7=(f,a)=>p7.evaluate(f,a),w7=ms=>p7.waitForTimeout(ms);
  await p7.goto('http://127.0.0.1:'+HP+'/index.html');await p7.waitForFunction(()=>window.__f);
  const [fc8]=await Promise.all([p7.waitForEvent('filechooser'),p7.click('#hmain .tile[data-act="open"]')]);
  await fc8.setFiles(path.join(D7,'pages.pdf'));await p7.waitForFunction(()=>__f.App.pages.length===6);
  await e7(()=>__f.Pages.pick(1));await p7.setInputFiles('#f-open',path.join(D7,'test.pdf'));
  await p7.waitForFunction(()=>__f.App.pages.length===8,null,{timeout:10000});
  const setup=await e7(async()=>{
    const f=__f,P=f.App.pages;/* P1 T1 T2 P2 P3 P4 P5 P6 */
    f.Pages.remove([P[3]]);f.Pages.rotate([f.App.pages[3]],90);f.Pages.duplicate([f.App.pages[5]]);f.Pages.insertBlank(f.App.pages.length);
    const Q=f.App.pages,p1=Q[0];/* P1 T1 T2 P3 P4 P5 P5 P6 blank */
    Q[7].crop={x:72,y:72,w:300,h:400};
    Q[1].hid=[{q:[0,0,1,0,0,1,1,1],id:'none'}];
    const mk=async(fill,name)=>{const c=document.createElement('canvas');c.width=40;c.height=20;const x=c.getContext('2d');x.fillStyle=fill;x.fillRect(0,0,40,20);
      const bl=await new Promise(r=>c.toBlob(r,'image/png'));return f.Img.adopt(await f.Img.load(new File([bl],name,{type:'image/png'})));};
    const red=await mk('#ff0000','red.png'),blue=await mk('#0000ff','blue.png'),jb=await (await fetch('./orient6.jpg')).blob(),o6=f.Img.adopt(await f.Img.load(new File([jb],'orient6.jpg',{type:'image/jpeg'})));
    f.History.push('Test objects');
    p1.objs.push({id:'t1',type:'shape',shape:'rect',fill:'#ffffff',whiteout:true,x:60,y:80,w:230,h:70,rot:0},
      {id:'t2',type:'text',text:'Hello Folio',font:'sans',size:24,color:'#c00000',align:'left',lh:1.2,pad:2,auto:true,x:72,y:300,w:150,h:30,rot:0},
      {id:'t3',type:'image',asset:red,x:300,y:200,w:100,h:60,rot:0,opacity:0.5},{id:'t4',type:'image',asset:blue,x:100,y:420,w:200,h:100,rot:90},
      {id:'t5',type:'image',asset:o6,x:400,y:420,w:100,h:200,rot:0},{id:'t6',type:'mark',kind:'check',color:'#00a000',x:450,y:300,w:30,h:30,rot:0},
      {id:'t7',type:'note',color:'#f5d547',x:500,y:100,w:20,h:20,rot:0,ann:{by:'T',at:1,txt:'later'}});
    f.objsChanged(p1);
    f.App.outline=[{id:'b1',title:'Start',page:p1.id,y:100,url:null,bold:false,italic:false,color:null,open:true,kids:[{id:'b2',title:'Review',page:Q[1].id,y:null,url:null,bold:true,italic:false,color:null,open:false,kids:[]}]},
      {id:'b3',title:'Gone',page:'nope',y:null,url:null,bold:false,italic:false,color:null,open:false,kids:[]}];
    f.App.meta.title='Folio test';
    return {n:Q.length,orient:f.App.assets.get(o6).orient,kind:f.App.assets.get(o6).kind};
  });
  ok('test document for saving',setup.n===9&&setup.orient===6&&setup.kind==='jpeg',setup);
  const [dl7]=await Promise.all([p7.waitForEvent('download',{timeout:30000}),p7.click('#top [data-act="save"]')]);
  const f7=path.join(D7,'saved.pdf');await dl7.saveAs(f7);await w7(200);
  ok('Save downloads the PDF under its name and clears unsaved changes',dl7.suggestedFilename()==='pages.pdf'&&await e7(()=>!__f.App.dirty),dl7.suggestedFilename());
  const t7=await e7(()=>[...document.querySelectorAll('.toast')].map(t=>t.textContent).join(' | '));
  ok('saving says what isn’t in the file yet',/saved as a picture/.test(t7)&&!/comments/.test(t7),t7);
  const F7=facts(f7,{find:['Page 2'],px:[[0,75,90,225,140],[5,75,90,225,140],[0,310,210,390,250],[0,170,400,230,540],[0,105,425,140,440],[0,420,430,480,500],[0,420,540,480,610],[0,452,302,478,328],[1,72,72,300,95]]});
  ok('saved pages in the new order',F7.n===9&&/Hello Folio/.test(F7.text[0])&&/Second page text/.test(F7.text[2])&&['Page 3','Page 4','Page 5','Page 5','Page 6'].every((t,i)=>F7.text[3+i].includes(t))&&!F7.text[8].trim(),F7.text);
  ok('a deleted page is really gone from the file',!F7.found.includes('Page 2'),F7.found);
  /* a drawing whose width was raised (through the bar) or that was shrunk keeps its whole stroke in the saved file: the ink's /Rect grows by what its stroke needs */
  {
    const pI=await b.newPage({viewport:{width:1400,height:900}});
    pI.on('pageerror',e=>errs.push(e.message));
    await pI.route('**/pdf-lib.min.js',r=>r.fulfill({path:PL,contentType:'text/javascript'}));
    await pI.goto('http://127.0.0.1:'+HP+'/index.html');await pI.waitForFunction(()=>window.__f);
    const [fcI]=await Promise.all([pI.waitForEvent('filechooser'),pI.click('#hmain .tile[data-act="open"]')]);
    await fcI.setFiles(path.join(D7,'pages.pdf'));await pI.waitForFunction(()=>__f.App.pages.length===6);await pI.waitForTimeout(500);
    await pI.evaluate(()=>{const p=__f.App.pages[0];__f.History.push('Add ink');p.objs.push({id:'inkw1',type:'ink',color:'#c62828',sw:2,paths:[[0.0098,0.5,0.9902,0.5]],x:199,y:649,w:102,h:2,rot:0,ann:{by:'T',at:Date.now(),txt:'',re:[]}});
      __f.objsChanged(p);__f.Sel.set(p.id,['inkw1']);});
    await pI.waitForSelector('select[aria-label="Line width"]');
    await pI.selectOption('select[aria-label="Line width"]','12');await pI.waitForTimeout(200);
    const inkI=async n=>{const r=await pI.evaluate(async()=>{const o=__f.App.pages[0].objs.find(x=>x.id==='inkw1'),ph=__f.App.pages[0].h;
      const b=(await __f.Out.build(__f.App.pages,'t')).bytes,L=window.PDFLib,d=await L.PDFDocument.load(b),an=d.getPage(0).node.Annots();let rect=null;
      for(let i=0;an&&i<an.size();i++){const o2=an.lookup(i);if(o2.get(L.PDFName.of('Subtype'))?.toString()==='/Ink') rect=o2.get(L.PDFName.of('Rect')).asArray().map(n=>n.asNumber());}
      let s='';for(let i=0;i<b.length;i+=8192) s+=String.fromCharCode(...b.subarray(i,i+8192));
      const xs=o.paths[0].filter((v,i)=>i%2===0).map(v=>o.x+v*o.w),ys=o.paths[0].filter((v,i)=>i%2).map(v=>o.y+v*o.h),sw=o.sw;
      return {rect,need:[Math.min(...xs)-sw/2,ph-(Math.max(...ys)+sw/2),Math.max(...xs)+sw/2,ph-(Math.min(...ys)-sw/2)],sw,b64:btoa(s)};});
      const f=path.join(D7,'ink'+n+'.pdf');fs.writeFileSync(f,Buffer.from(r.b64,'base64'));return {...r,b64:undefined,f};};
    const rcI=r=>!!r.rect&&r.rect[0]<=r.need[0]+0.02&&r.rect[1]<=r.need[1]+0.02&&r.rect[2]>=r.need[2]-0.02&&r.rect[3]>=r.need[3]-0.02;
    const iw=await inkI(1);
    ok('a drawing widened to 12 pt saves a /Rect that holds its whole stroke',iw.sw===12&&rcI(iw),iw);
    const FI=facts(iw.f,{px:[[0,302,648,305,652]]});
    ok('and its round end cap is drawn whole in the saved file',FI.px[0]&&FI.px[0][1]>150&&FI.px[0][2]<90,FI.px);
    await pI.evaluate(()=>{const o=__f.App.pages[0].objs.find(x=>x.id==='inkw1');o.sw=6;o.h=o.h/3;o.w=o.w/2;});
    const is=await inkI(2);
    ok('a drawing shrunk after it was drawn saves a /Rect that holds its stroke',rcI(is),is);
    await pI.close();
  }
  ok('rotation and crop',F7.rot.join()==='0,0,0,90,0,0,0,0,0'&&F7.crop[7].join()==='72,320,372,720',[F7.rot,F7.crop[7]]);
  ok('bookmarks follow the new page order',JSON.stringify(F7.outline)==='[[0,"Start",0],[1,"Review",1]]',F7.outline);
  ok('document properties',F7.info.Title==='Folio test'&&F7.info.Producer==='Folio',F7.info);
  const [wo,ctl,rd,bin,bout,top6,bot6,chk,ras]=F7.px;
  ok('whiteout covers text',wo[0]>240&&ctl[0]<100,[wo,ctl]);
  ok('image at 50% opacity',rd[1]>240&&rd[2]>100&&rd[2]<160&&rd[3]>100&&rd[3]<160,rd);
  ok('rotated image',bin[3]>200&&bin[1]<60&&bout[0]>240,[bin,bout]);
  ok('phone photo saved upright (EXIF orientation)',top6[1]>180&&top6[3]<80&&bot6[3]>180&&bot6[1]<80,[top6,bot6]);
  ok('check mark',chk[0]<200,chk);
  ok('a page with images taken out is saved as a picture, keeping its own comments',!/Quarterly/.test(F7.text[1])&&ras[0]<100&&F7.annots[1].includes('/Text')&&F7.pok,[F7.text[1],ras,F7.annots[1],F7.pok]);
  await e7(()=>{const P=__f.App.pages;__f.PageSel.set([P[2].id,P[3].id]);__f.Out.extract();});await p7.waitForSelector('.dlg');
  const [dl8]=await Promise.all([p7.waitForEvent('download',{timeout:30000}),p7.click('.dlg footer .btn.primary')]);
  const f8=path.join(D7,'extract.pdf');await dl8.saveAs(f8);const F8=facts(f8);
  ok('Extract saves the selected pages as a new PDF',F8.n===2&&/Second page text/.test(F8.text[0])&&/Page 3/.test(F8.text[1])&&F8.rot[1]===90&&dl8.suggestedFilename()==='pages pages 3-4.pdf'&&await e7(()=>__f.App.pages.length===9),[F8.n,F8.text,dl8.suggestedFilename()]);
  await w7(300);await e7(()=>{__f.PageSel.clear();__f.Out.split();});await p7.waitForSelector('.dlg input[type="number"]');
  await p7.fill('.dlg input[type="number"]','4');await w7(80);
  ok('Split previews its files',/Makes 3 files/.test(await p7.textContent('.dlg .op-note')),await p7.textContent('.dlg .op-note'));
  const [dl9]=await Promise.all([p7.waitForEvent('download',{timeout:30000}),p7.click('.dlg footer .btn.primary')]);
  const f9=path.join(D7,'split.zip');await dl9.saveAs(f9);const F9=facts(f9);
  ok('Split makes a zip of PDFs',!F9.bad&&F9.files.map(x=>x[1]).join()==='4,4,1'&&F9.files[0][0]==='pages pages 1-4.pdf'&&dl9.suggestedFilename()==='pages split.zip',F9);
  /* ----- Comments in saved PDFs: annotations with their own appearances ----- */
  const p8=await b.newPage({viewport:{width:1400,height:900}});
  p8.on('pageerror',e=>errs.push(e.message));
  await p8.route('**/pdf-lib.min.js',r=>r.fulfill({path:PL,contentType:'text/javascript'}));
  const e8=(f,a)=>p8.evaluate(f,a);
  await p8.goto('http://127.0.0.1:'+HP+'/index.html');await p8.waitForFunction(()=>window.__f);
  ok('favicon for standalone use',await e8(()=>!!document.querySelector('link[rel="icon"]')?.href.startsWith('data:image/svg+xml')));
  const [fc9]=await Promise.all([p8.waitForEvent('filechooser'),p8.click('#hmain .tile[data-act="open"]')]);
  await fc9.setFiles(path.join(D7,'pages.pdf'));await p8.waitForFunction(()=>__f.App.pages.length===6);
  await e8(()=>{
    const f=__f,p=f.App.pages[0],A=(txt,re)=>({by:'Ann',at:Date.UTC(2026,9,8,12),txt,...(re?{re}:{})}),Q=[[0,0,200,0,0,20,200,20]];
    f.History.push('Comments');
    p.objs.push({id:'c1',type:'note',color:'#FFD43B',x:400,y:60,w:20,h:20,rot:0,ann:A('Check this',[{id:'r1',by:'Bo',at:Date.UTC(2026,9,8,13),txt:'Done'}])},
      {id:'c2',type:'markup',kind:'hl',color:'#FFE45E',x:72,y:200,w:200,h:20,rot:0,q:Q,sel:'',fixed:true,ann:A('')},
      {id:'c3',type:'markup',kind:'ul',color:'#1F5FD6',x:72,y:240,w:200,h:20,rot:0,q:Q,sel:'',fixed:true,ann:A('')},
      {id:'c4',type:'markup',kind:'so',color:'#C62828',x:72,y:280,w:200,h:20,rot:0,q:Q,sel:'',fixed:true,ann:A('')},
      {id:'c5',type:'line',color:'#C62828',sw:2,a1:'closed',x:320,y:199,w:200,h:2,rot:0,ann:A('An arrow')},
      {id:'c6',type:'ink',color:'#C62828',sw:2,x:320,y:240,w:200,h:60,rot:0,paths:[[0,0.5,0.25,0,0.5,0.5,0.75,1,1,0.5]],ann:A('')},
      {id:'c7',type:'shape',shape:'rect',stroke:'#C62828',sw:2,fill:null,dash:true,x:72,y:340,w:120,h:60,rot:0,ann:A('Box')},
      {id:'c8',type:'shape',shape:'ellipse',stroke:'#1F5FD6',sw:2,fill:'#FFFFFF',x:220,y:340,w:120,h:60,rot:0,ann:A('')},
      {id:'c9',type:'text',text:'Box note',font:'sans',size:14,color:'#000000',align:'left',lh:1.2,pad:4,bg:'#FFFFFF',bd:'#C62828',bw:1,auto:true,x:360,y:340,w:120,h:30,rot:0,ann:A('')},
      {id:'c10',type:'stamp',kind:'text',text:'APPROVED',color:'#1F7A3A',x:72,y:440,w:160,h:44,rot:0,ann:A('')});
    f.objsChanged(p);
    const p2=f.App.pages[1];
    p2.objs.push({id:'c12',type:'shape',shape:'rect',stroke:'#1F5FD6',sw:3,fill:null,x:100,y:200,w:300,h:200,rot:0,ann:A('Outer box')},
      {id:'c13',type:'note',color:'#FFD43B',x:240,y:280,w:20,h:20,rot:0,ann:A('Inside the box')},
      {id:'c14',type:'text',text:'Serif note',font:'serif',size:14,color:'#000000',align:'left',lh:1.2,pad:4,auto:true,x:100,y:500,w:120,h:30,rot:0,ann:A('')},
      {id:'c15',type:'text',text:'Mono note',font:'mono',size:14,color:'#000000',align:'left',lh:1.2,pad:4,auto:true,x:100,y:550,w:120,h:30,rot:0,ann:A('')});
    f.objsChanged(p2);
    const p3=f.App.pages[2];f.Pages.rotate([p3],90);
    p3.objs.push({id:'c11',type:'note',color:'#FFD43B',x:100,y:100,w:20,h:20,rot:270,ann:A('Upright')});f.objsChanged(p3);
  });
  const [dl10]=await Promise.all([p8.waitForEvent('download',{timeout:30000}),p8.click('#top [data-act="save"]')]);
  const f10=path.join(D7,'comments.pdf');await dl10.saveAs(f10);await p8.waitForTimeout(200);
  const t8=await e8(()=>[...document.querySelectorAll('.toast')].map(t=>t.textContent).join(' | '));
  ok('comments save with no warning',!/comments|form fields/.test(t8)&&/Saved/.test(t8),t8);
  const F10=facts(f10,{px:[[0,80,205,260,215],[0,80,256,260,259],[0,80,290,260,292],[0,330,199,500,201],[0,320,240,520,300],[0,72,340,192,400],[0,100,360,160,380],[0,365,345,450,365],[0,72,440,232,484],[0,404,66,416,72]]});
  const A0=F10.annx[0];
  ok('every kind of comment becomes an annotation with an appearance',A0.map(a=>a.s).join()==='/Text,/Text,/Highlight,/Underline,/StrikeOut,/Line,/Ink,/Square,/Circle,/FreeText,/Stamp'&&A0.every(a=>a.ap),A0.map(a=>a.s));
  ok('authors, comment text and replies',A0[0].t==='Ann'&&A0[0].c==='Check this'&&A0[1].irt===0&&A0[1].t==='Bo'&&A0[1].c==='Done'&&A0[9].c==='Box note',[A0[0],A0[1],A0[9]]);
  ok('highlight quads, ink strokes and line endings',A0[2].q===8&&A0[6].ink===1&&A0[5].le.join()==='/None,/ClosedArrow',[A0[2].q,A0[6].ink,A0[5].le]);
  const [hl8,ul8,so8,ln8,ik8,sq8,in8,tb8,st8,nt8]=F10.px;
  ok('saved comments look as they do in Folio',hl8[1]>230&&hl8[2]>200&&hl8[3]<150&&ul8[3]>ul8[1]&&ul8[0]<170&&so8[1]>so8[2]&&so8[0]<170&&ln8[1]>ln8[2]&&ik8[0]<150&&sq8[0]<150&&in8[0]>240&&tb8[0]<100&&st8[2]>st8[1]&&nt8[1]>200&&nt8[3]<120,F10.px);
  const DA10=JSON.parse(PYX([`-c`,`import sys,json,pikepdf;P=pikepdf.open(sys.argv[1]);print(json.dumps([str(a.DA) for a in P.pages[1].get('/Annots',[]) if a.get('/Subtype')=='/FreeText']))`,f10]).toString());
  ok('a text-box comment names its own font in /DA (Times for serif, Courier for mono)',DA10.some(d=>/^\/TiRo /.test(d))&&DA10.some(d=>/^\/Cour /.test(d)),DA10);
  ok('a note on a turned page is saved with it',F10.annx[2].length===1&&F10.annx[2][0].c==='Upright'&&F10.rot[2]===90,F10.annx[2]);
  await e8(()=>{__f.goToPage(2,{y:700});});await p8.waitForTimeout(300);
  ok('a destination with a y offset opens a page turned 90 degrees at its top (C1-3)',await e8(()=>{const f=__f,v=f.Viewer.views.get(f.App.pages[2].id);return f.App.pages[2].rot===90&&Math.abs(document.querySelector('#desk').scrollTop-(v.wrap.offsetTop-14))<2;}),await e8(()=>[document.querySelector('#desk').scrollTop,__f.Viewer.views.get(__f.App.pages[2].id).wrap.offsetTop]));
  const [fc11]=await Promise.all([p8.waitForEvent('filechooser'),p8.click('#top [data-act="open"]')]);
  await fc11.setFiles(f10);await p8.waitForFunction(()=>__f.App.docName==='comments.pdf'&&__f.App.pages.length===6,null,{timeout:10000}).catch(()=>{});
  await e8(()=>{__f.Layout.side(true);__f.setSideTab('comments');});
  ok('Folio reads the saved comments back as the file’s own',await p8.waitForFunction(()=>__f.FileCm.list.length>=10,null,{timeout:10000}).then(()=>true,()=>false),await e8(()=>[__f.App.docName,__f.FileCm.list.length]));
  const gk8=await e8(()=>__f.FileCm.list.map(e=>[e.sub,e.g&&e.g.k]));
  ok('comments.pdf’s file comments have a geometry: the ink one is ink, the highlight quads, the square a rect',gk8.length>=10&&gk8.every(x=>x[1])&&gk8.some(x=>x[0]==='Ink'&&x[1]==='ink')&&gk8.some(x=>x[0]==='Highlight'&&x[1]==='quads')&&gk8.some(x=>x[0]==='Square'&&x[1]==='rect'),gk8);
  /* ----- The file's own comments: hover, find in the list, delete; your name; the favicon follows the theme ----- */
  await e8(()=>{__f.goToPage(0);});await p8.waitForTimeout(500);
  const np=await e8(()=>{const f=__f,e=f.FileCm.list.find(x=>x.txt==='Check this'),p=f.App.pages[0],v=f.Viewer.views.get(p.id),r=v.wrap.getBoundingClientRect(),V=p.view;
    return {id:e.id,x:r.left+((e.rect[0]+e.rect[2])/2-V[0])*f.App.z,y:r.top+(V[3]-(e.rect[1]+e.rect[3])/2)*f.App.z};});
  const notePx=()=>e8(()=>{const f=__f,p=f.App.pages[0],v=f.Viewer.views.get(p.id),e=f.FileCm.list.find(x=>x.txt==='Check this'),V=p.view,s=v.canvas.width/p.w;
    const d=v.canvas.getContext('2d').getImageData(Math.round(((e.rect[0]+e.rect[2])/2-V[0])*s),Math.round((V[3]-e.rect[3]+13)*s),1,1).data;return [d[0],d[1],d[2]];});
  await p8.mouse.move(np.x-40,np.y-40);await p8.mouse.move(np.x,np.y,{steps:4});await p8.waitForTimeout(700);
  ok('hovering a comment from the file shows its text and its reply',await e8(()=>{const t=document.querySelector('.fc-tip'),r=t?.querySelector('.fc-r');return !!t&&!t.hidden&&/Check this/.test(t.textContent)&&/Ann/.test(t.textContent)&&!!r&&/Bo/.test(r.textContent)&&/Done/.test(r.textContent)&&!/null/.test(t.textContent);}),await e8(()=>document.querySelector('.fc-tip')?.textContent));
  ok('the Comments panel shows the replies of the file’s comments',await e8(id=>{const r=document.querySelector(`.cm-it[data-x="${id}"] .cm-r`);return !!r&&/Bo/.test(r.textContent)&&/Done/.test(r.textContent);},np.id));
  await p8.mouse.click(np.x,np.y);await p8.waitForTimeout(400);
  ok('clicking it finds it in the Comments panel',await e8(id=>{const it=document.querySelector(`.cm-it[data-x="${id}"]`);return !!it&&it.classList.contains('sel')&&document.activeElement===it;},np.id));
  const before=await notePx();
  await p8.keyboard.press('Delete');await p8.waitForTimeout(1200);
  const after=await notePx();
  ok('Delete removes it from the list and the page',await e8(id=>!document.querySelector(`.cm-it[data-x="${id}"]`)&&(__f.App.clean.gone||[]).length===2,np.id)&&before[2]<120&&after[2]>230,[before,after]);
  const [dl11]=await Promise.all([p8.waitForEvent('download',{timeout:30000}),p8.click('#top [data-act="save"]')]);
  const f11=path.join(D7,'deleted.pdf');await dl11.saveAs(f11);const F11=facts(f11);
  ok('the deleted comment and its reply are gone from the saved file',F11.annx[0].map(a=>a.s).join()==='/Highlight,/Underline,/StrikeOut,/Line,/Ink,/Square,/Circle,/FreeText,/Stamp',F11.annx[0].map(a=>a.s));
  await p8.keyboard.press('Control+z');await p8.waitForTimeout(1200);
  ok('undo brings it back, on the page too',await e8(id=>!(__f.App.clean.gone||[]).length&&!!document.querySelector(`.cm-it[data-x="${id}"]`),np.id)&&(await notePx())[2]<120);
  const settled8=pi=>p8.waitForFunction(pi=>{const f=__f,p=f.App.pages[pi],v=f.Viewer.views.get(p.id);return !!v?.canvas&&!v.task&&(v.hk||'')===f.hidKey(p);},pi,{timeout:10000}).catch(()=>{});
  const pxOn=(pi,nx,ny)=>e8(([pi,nx,ny])=>{const f=__f,p=f.App.pages[pi],v=f.Viewer.views.get(p.id),s=v.canvas.width/p.w,d=v.canvas.getContext('2d').getImageData(Math.round(nx*s),Math.round(ny*s),1,1).data;return [d[0],d[1],d[2]];},[pi,nx,ny]);
  await e8(()=>{__f.goToPage(1);});await p8.waitForTimeout(400);await settled8(1);
  const ov8=await e8(()=>{const f=__f,p=f.App.pages[1],L=f.FileCm.byPage().get(p.id)||[],bx=L.find(x=>x.txt==='Outer box'),nt=L.find(x=>x.txt==='Inside the box');
    return bx&&nt?{box:bx.id,nx:(nt.rect[0]+nt.rect[2])/2-p.view[0],ny:p.view[3]-nt.rect[3]+13}:null;});
  const nb8=await pxOn(1,ov8.nx,ov8.ny),bb8=await pxOn(1,101.5,300);
  await e8(id=>{__f.FileCm.del(id);},ov8.box);await p8.waitForTimeout(150);await settled8(1);
  const na8=await pxOn(1,ov8.nx,ov8.ny),ba8=await pxOn(1,101.5,300);
  ok('deleting a comment from the file leaves the comments it overlaps',nb8[2]<120&&bb8[2]>bb8[0]+60&&na8[2]<120&&na8[0]>200&&ba8.every(c=>c>235),[nb8,bb8,na8,ba8]);
  await p8.keyboard.press('Control+z');await p8.waitForTimeout(150);await settled8(1);
  const bu8=await pxOn(1,101.5,300);
  ok('undo draws the box again',!(await e8(()=>(__f.App.clean.gone||[]).length))&&bu8[2]>bu8[0]+60,bu8);
  await e8(()=>{const f=__f,p=f.App.pages[1];f.History.push('Note');p.objs.push({id:'g1',type:'note',color:'#FFD43B',x:50,y:50,w:20,h:20,rot:0,ann:{by:'Guest',at:Date.now(),txt:'mine'}});f.objsChanged(p);f.Author.ask();});
  await p8.waitForSelector('.dlg input');await p8.fill('.dlg input','Dana');await p8.click('.dlg footer .btn.primary');await p8.waitForTimeout(300);
  ok('your name is easy to find, and renaming signs your earlier comments',await e8(()=>__f.Author.get()==='Dana'&&document.querySelector('.cm-me-row .cm-name')?.textContent==='Dana'&&__f.App.pages[1].objs.find(o=>o.id==='g1').ann.by==='Dana'));
  ok('the favicon follows the theme',await e8(async()=>{const l=document.querySelector('link[rel="icon"]'),de=document.documentElement,w=()=>new Promise(r=>setTimeout(r,60));
    de.dataset.theme='dark';await w();const d=l.href.includes('%231C2027');de.dataset.theme='light';await w();return d&&l.href.includes('%23FAFBFC');}));
  /* ----- v1.2.2 step D: the Eraser rubs out the file's own comments ----- */
  {
    const pF=await b.newPage({viewport:{width:1400,height:1000}});pF.on('pageerror',e=>errs.push(e.message));
    await pF.route('**/pdf-lib.min.js',r=>r.fulfill({path:PL,contentType:'text/javascript'}));
    const eF=(f,a)=>pF.evaluate(f,a),wF=ms=>pF.waitForTimeout(ms);
    await pF.goto('http://127.0.0.1:'+HP+'/index.html');await pF.waitForFunction(()=>window.__f);
    const [fcF]=await Promise.all([pF.waitForEvent('filechooser'),pF.click('#hmain .tile[data-act="open"]')]);await fcF.setFiles(path.join(D7,'comments.pdf'));
    await pF.waitForFunction(()=>__f.App.docName==='comments.pdf'&&__f.FileCm.list.length>=10,null,{timeout:15000});
    await pF.click('#rail [data-group="comment"]');await wF(300);
    await eF(()=>{__f.setZoom(1);__f.goToPage(0);__f.setTool('eraser');});await wF(500);
    const ptrF=(type,px,py)=>eF(([type,px,py])=>{const f=__f,p=f.App.pages[0],v=f.Viewer.views.get(p.id),c=f.nativeToClient(v,px,py),t=document.elementFromPoint(c.x,c.y);
      if(!t) throw new Error('no element at '+JSON.stringify([px,py,c]));
      t.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,pointerType:'mouse',pointerId:1,isPrimary:true,button:type==='pointermove'?-1:0,buttons:type==='pointerup'?0:1,clientX:c.x,clientY:c.y}));},[type,px,py]);
    const rubF=async(pts,hold)=>{await ptrF('pointerdown',pts[0][0],pts[0][1]);for(const q of pts.slice(1)){await ptrF('pointermove',q[0],q[1]);await wF(15);}if(hold) return;await ptrF('pointerup',pts.at(-1)[0],pts.at(-1)[1]);await wF(150);};
    const goneF=()=>eF(()=>(__f.App.clean.gone||[]).map(g=>g.id).join());
    const goneN=()=>eF(()=>(__f.App.clean.gone||[]).length);
    const subsF=()=>eF(()=>{const g=new Set((__f.App.clean.gone||[]).map(x=>x.id));return __f.FileCm.list.filter(e=>g.has(e.id)).map(e=>e.sub).sort().join();});
    const outF=()=>eF(()=>document.querySelectorAll('.er-fc').length);
    const stepF=()=>eF(()=>__f.History.undo.length);
    /* the outline shows while rubbing, nothing goes until release, the note's reply goes with it */
    const s0F=await stepF();
    await rubF([[400,70],[412,72]],true);await wF(100);
    const duringF=[await outF(),await goneF()];
    ok('D: a file comment touched by the Eraser is outlined while the drag runs, and not yet dropped',duringF[0]===1&&duringF[1]==='',duringF);
    await SHOT(pF,'shot-eraser-fc-outline-1400.png');
    await ptrF('pointerup',412,72);await wF(200);
    ok('D: on release the note and its reply are dropped, the outline is gone, one undo step',await goneN()===2&&await outF()===0&&await stepF()===s0F+1&&await eF(()=>__f.History.undo.at(-1).label)==='Erase',[await goneF(),await stepF()]);
    await rubF([[160,210],[180,210]]);await rubF([[130,370],[135,372]]);await rubF([[320,270],[330,274]]);
    ok('D: the highlight, the square and the ink are erased too',await subsF()==='Highlight,Ink,Square,Text',await subsF());
    /* the saved file lacks them */
    const [dlF]=await Promise.all([pF.waitForEvent('download',{timeout:30000}),pF.click('#top [data-act="save"]')]);
    const fF=path.join(D7,'erased-fc.pdf');await dlF.saveAs(fF);const FF=facts(fF);
    ok('D: the saved file lacks the erased comments (facts annx)',FF.annx[0].map(a=>a.s).join()==='/Underline,/StrikeOut,/Line,/Circle,/FreeText,/Stamp',FF.annx[0].map(a=>a.s));
    /* a drag over a Folio shape and a file comment: one undo step, undo brings both back */
    await eF(()=>{const f=__f,p=f.App.pages[0];f.History.push('Shape');p.objs.push({id:'sF1',type:'shape',shape:'rect',stroke:'#c62828',sw:2,fill:'#ffff00',x:400,y:500,w:100,h:60,rot:0,ann:{by:'T',at:1,txt:''}});f.objsChanged(p);});await wF(200);
    const g1F=await goneN(),s1F=await stepF();
    await rubF([[200,462],[420,530]]);
    const both=await eF(()=>({shape:__f.App.pages[0].objs.some(o=>o.id==='sF1'),gone:(__f.App.clean.gone||[]).length}));
    ok('D: a drag over a Folio shape and a file comment is one undo step',!both.shape&&both.gone>g1F&&await stepF()===s1F+1,[both,g1F,s1F]);
    await eF(()=>__f.History.undoNow());await wF(200);
    ok('D: undo brings back the shape and the file comment together',await eF(()=>__f.App.pages[0].objs.some(o=>o.id==='sF1'))&&await goneN()===g1F);
    /* Escape drops nothing */
    const s2F=await stepF();
    await rubF([[420,355],[430,357]],true);await wF(100);const o1F=await outF();
    await pF.keyboard.press('Escape');await wF(100);await ptrF('pointerup',430,357).catch(()=>{});await wF(150);
    ok('D: Escape mid-drag drops nothing and removes the outline',o1F===1&&await outF()===0&&await goneN()===g1F&&await stepF()===s2F,[o1F,await outF(),await stepF(),s2F]);
    /* Remove hidden information on: nothing to erase */
    await eF(()=>{__f.App.clean.annots=true;});
    await rubF([[420,355],[430,357]]);
    ok('D: with Remove hidden information on, the file’s comments are not erased',await goneN()===g1F&&await stepF()===s2F);
    await eF(()=>{__f.App.clean.annots=false;});
    /* review round, EBN4: Remove hidden information doesn't count the comments already erased or deleted */
    const hidB=await eF(async()=>{const f=__f,g=new Set((f.App.clean.gone||[]).map(x=>x.id)),want=f.FileCm.list.filter(e=>!g.has(e.id)).length;
      f.hiddenInfo();await new Promise(r=>{const t=setInterval(()=>{if(document.querySelector('.hid-row')){clearInterval(t);r();}},20);});
      const row=[...document.querySelectorAll('.hid-row')].map(r=>r.textContent).find(t=>/Comments already in the file/.test(t))||'';
      [...document.querySelectorAll('.dlg button')].find(x=>/Cancel/.test(x.textContent))?.click();
      return {want,all:f.FileCm.list.length,row};});
    ok('EBN4: Remove hidden information counts only the file’s comments still there',hidB.want<hidB.all&&hidB.row.includes(hidB.want+' comment'),hidB);
    await wF(300);
    /* EB1: a copy of a page erases the file's comments too, and they go from every copy */
    const ptrC=(type,pi,px,py)=>eF(([type,pi,px,py])=>{const f=__f,p=f.App.pages[pi],v=f.Viewer.views.get(p.id),c=f.nativeToClient(v,px,py),t=document.elementFromPoint(c.x,c.y);
      if(!t) throw new Error('no element at '+JSON.stringify([pi,px,py,c]));
      t.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,pointerType:'mouse',pointerId:1,isPrimary:true,button:type==='pointermove'?-1:0,buttons:type==='pointerup'?0:1,clientX:c.x,clientY:c.y}));},[type,pi,px,py]);
    const rubC=async(pi,pts,hold)=>{await eF(i=>__f.goToPage(i),pi);await wF(500);await ptrC('pointerdown',pi,pts[0][0],pts[0][1]);for(const q of pts.slice(1)){await ptrC('pointermove',pi,q[0],q[1]);await wF(15);}if(hold) return;await ptrC('pointerup',pi,pts.at(-1)[0],pts.at(-1)[1]);await wF(200);};
    const g2F=await goneN(),n2F=await eF(()=>__f.App.pages.length);
    await eF(()=>__f.Pages.duplicate([__f.App.pages[0]]));await wF(700);
    await rubC(1,[[420,355],[430,357]],true);await wF(100);
    const dupB=[await outF(),await goneN()];
    await ptrC('pointerup',1,430,357);await wF(250);
    ok('EB1: on a copy of the page a file comment is outlined, then dropped on release',dupB[0]===1&&dupB[1]===g2F&&await goneN()>g2F&&await eF(()=>__f.App.pages.length)===n2F+1,[dupB,g2F,await goneN()]);
    await eF(()=>{__f.History.undoNow();__f.History.undoNow();});await wF(400);
    ok('EB1: undo brings the comment back and removes the copy',await goneN()===g2F&&await eF(()=>__f.App.pages.length)===n2F);
    /* EBN1: far from every file comment, nothing is touched */
    await rubC(0,[[30,600],[90,600]]);
    ok('EBN1: a rub far from the file’s comments touches none',await goneN()===g2F&&await stepF()===s2F);
    /* EBN3: a list still loading. (a) a drag running when it arrives tests the path so far */
    const slowB=ms=>eF(ms=>{const F=__f.FileCm,l0=F.load.bind(F);F.reset();F.load=()=>new Promise(r=>setTimeout(r,ms)).then(()=>{F.load=l0;return l0();});},ms);
    await slowB(700);
    await rubC(0,[[420,355],[430,357]],true);await wF(150);
    const early=await outF();await wF(1000);
    const late=await outF();
    await ptrC('pointerup',0,430,357);await wF(250);
    ok('EBN3: a drag still running when the list arrives outlines what its path touched, and drops it on release',early===0&&late===1&&await goneN()>g2F,[early,late,await goneN(),g2F]);
    await eF(()=>__f.History.undoNow());await wF(300);
    /* (b) released before it arrives: nothing dropped, and a toast says so */
    await slowB(500);
    await rubC(0,[[420,355],[430,357]]);await wF(900);
    ok('EBN3: a drag released before the list arrives drops nothing and says so',await goneN()===g2F&&await eF(()=>[...document.querySelectorAll('.toast')].some(t=>/still loading/.test(t.textContent))));
    /* EF1: a cancelled drag (Escape) says nothing when the list arrives; a drag released and followed at once by a second rub doesn't toast mid-rub */
    const clrT=()=>eF(()=>document.querySelectorAll('.toast').forEach(t=>t.remove()));
    const stillT=()=>eF(()=>[...document.querySelectorAll('.toast')].some(t=>/still loading/.test(t.textContent)));
    await wF(800);await clrT();await slowB(500);
    await rubC(0,[[420,355],[430,357]],true);await wF(100);
    await eF(()=>window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true})));await wF(1000);
    ok('EF1: a drag cancelled with Escape before the list arrives shows no toast',!await stillT()&&await goneN()===g2F&&await outF()===0);
    await eF(()=>__f.FileCm.load());await clrT();await slowB(500);
    await rubC(0,[[420,355],[430,357]]);
    await ptrC('pointerdown',0,420,355);await ptrC('pointermove',0,430,357);await wF(1200);
    const midRub=await stillT();
    await ptrC('pointerup',0,430,357);await wF(300);
    ok('EF1: a drag released and followed at once by a second rub shows no toast during the second',!midRub,midRub);
    await eF(()=>__f.History.undoNow());await wF(300);await clrT();
    await eF(()=>__f.FileCm.load());
    /* EG3: two quick rubs, both released before the list arrives, show one toast */
    await clrT();const g3F=await goneN();await eF(()=>{const F=__f.FileCm,l0=F.load.bind(F);F.reset();let pr=null;F.load=()=>pr||(pr=new Promise(r=>setTimeout(r,3000)).then(()=>{F.load=l0;return l0();}));});/* one slow load both rubs wait on, long enough that both are released first */
    await rubC(0,[[420,355],[430,357]]);await rubC(0,[[420,355],[430,357]]);await wF(2500);
    const lateN=await eF(()=>[...document.querySelectorAll('.toast')].filter(t=>/still loading/.test(t.textContent)).length);
    ok('EG3: two rubs released before the list arrives show one still-loading toast',lateN===1&&await goneN()===g3F,[lateN,g3F,await goneN(),g2F]);
    await clrT();await eF(()=>__f.FileCm.load());
    await pF.close();
    /* RR3: a record from before v1.3.2 (thumbV 2) whose page 1 has deleted file comments is drawn again when opened; one with nothing to redraw is left alone */
    {
      const pTv=await b.newPage({viewport:{width:1400,height:1000}});pTv.on('pageerror',e=>errs.push(e.message));
      await pTv.route('**/pdf-lib.min.js',r=>r.fulfill({path:PL,contentType:'text/javascript'}));
      const eTv=(f,a)=>pTv.evaluate(f,a);
      await pTv.goto('http://127.0.0.1:'+HP+'/index.html');await pTv.waitForFunction(()=>window.__f);
      const [fcTv]=await Promise.all([pTv.waitForEvent('filechooser'),pTv.click('#hmain .tile[data-act="open"]')]);await fcTv.setFiles(path.join(D7,'comments.pdf'));
      await pTv.waitForFunction(()=>__f.App.docName==='comments.pdf'&&__f.FileCm.list.length>=10,null,{timeout:15000});
      const savedTv=()=>pTv.waitForFunction(()=>__f.Lib.ver===__f.Lib.saved&&!__f.Lib.busy&&!__f.Lib.t&&__f.Lib.st==='saved',null,{timeout:12000}).catch(()=>{});
      const oldTv=()=>eTv(async()=>{const f=__f,id=f.App.docId;await f.Docs.close(id);
        const c=document.createElement('canvas');c.width=150;c.height=194;const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,150,194);const bl=await new Promise(r=>c.toBlob(r,'image/jpeg',0.8));
        await f.LibDB.tx(['docs'],'readwrite',S=>{const r=S.docs.get(id);r.onsuccess=()=>{S.docs.put({...r.result,thumb:bl,thumbV:2});};return r;});
        return {id,len:bl.size};});
      const recTv=id=>eTv(async id=>{const e=(await __f.Lib.list()).find(d=>d.id===id);return {v:e?.thumbV,len:e?.thumb?.size||0};},id);
      await savedTv();
      const ctl=await oldTv();
      await eTv(id=>{__f.Lib.open(id);},ctl.id);
      await pTv.waitForFunction(id=>__f.App.docId===id&&__f.App.pages.length>0,ctl.id,{timeout:15000});await pTv.waitForTimeout(2500);
      const ctlR=await recTv(ctl.id);
      ok('RR3 control: a thumbV 2 record with no watermark and no deleted comment on page 1 is left alone when opened',ctlR.v===2&&ctlR.len===ctl.len,[ctl,ctlR]);
      await eTv(()=>{const f=__f,e=f.FileCm.list.find(x=>x.si===0&&x.src===f.App.pages[0].src&&x.rect);f.History.push('Delete comment');f.FileCm.drop([e.id]);});
      await savedTv();
      const gk=await eTv(()=>(__f.App.clean.gone||[]).filter(g=>g.src===__f.App.pages[0].src&&g.si===__f.App.pages[0].si).length);
      const old=await oldTv();
      await eTv(id=>{__f.Lib.open(id);},old.id);
      let rTv={v:2,len:old.len};for(let i=0;i<25&&rTv.v!==3;i++){await pTv.waitForTimeout(300);rTv=await recTv(old.id);}
      ok('RR3: a thumbV 2 record whose page 1 has deleted file comments is drawn again when opened (thumbV 3, not the stand-in)',!!gk&&rTv.v===3&&rTv.len!==old.len,[gk,old,rTv]);
      await pTv.close();
    }
    /* a document of its own: a polygon, a polyline, a squiggly, a diagonal line and a two-list ink */
    const pG=await b.newPage({viewport:{width:1400,height:1000}});pG.on('pageerror',e=>errs.push(e.message));
    await pG.route('**/pdf-lib.min.js',r=>r.fulfill({path:PL,contentType:'text/javascript'}));
    const eG=(f,a)=>pG.evaluate(f,a),wG=ms=>pG.waitForTimeout(ms);
    await pG.goto('http://127.0.0.1:'+HP+'/index.html');await pG.waitForFunction(()=>window.__f);
    const [fcG]=await Promise.all([pG.waitForEvent('filechooser'),pG.click('#hmain .tile[data-act="open"]')]);await fcG.setFiles(path.join(process.argv[2],'erase-fc.pdf'));
    await pG.waitForFunction(()=>__f.App.pages.length===1&&__f.FileCm.list.length>=5,null,{timeout:15000}).catch(()=>{});
    await pG.click('#rail [data-group="comment"]');await wG(300);
    await eG(()=>{__f.setZoom(1);__f.goToPage(0);__f.setTool('eraser');});await wG(500);
    const kinG=await eG(()=>__f.FileCm.list.map(e=>e.sub+':'+(e.g&&e.g.k)).sort().join());
    ok('D: erase-fc.pdf’s comments have the geometry kinds the eraser needs',kinG==='Ink:ink,Line:rect,PolyLine:poly,Polygon:poly,Squiggly:quads',kinG);
    const oneG=(type,q)=>eG(([type,q])=>{const f=__f,p=f.App.pages[0],v=f.Viewer.views.get(p.id),c=f.nativeToClient(v,q[0],q[1]),t=document.elementFromPoint(c.x,c.y);
      t.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,pointerType:'mouse',pointerId:1,isPrimary:true,button:type==='pointermove'?-1:0,buttons:type==='pointerup'?0:1,clientX:c.x,clientY:c.y}));},[type,q]);
    const rubG=async pts=>{await oneG('pointerdown',pts[0]);for(const q of pts.slice(1)){await oneG('pointermove',q);await wG(15);}await oneG('pointerup',pts.at(-1));await wG(150);};
    const subsG=()=>eG(()=>{const g=new Set((__f.App.clean.gone||[]).map(x=>x.id));return __f.FileCm.list.filter(e=>g.has(e.id)).map(e=>e.sub).sort().join();});
    /* the empty insides stay: the polygon's, the polyline's corner, the ink's gap */
    await rubG([[145,163],[155,167]]);await rubG([[298,112],[304,114]]);await rubG([[145,492],[155,494]]);
    ok('D: the empty inside of a polygon, a polyline’s empty corner and the gap between an ink’s lists are not erased',await subsG()==='',await subsG());
    await rubG([[140,192],[160,192]]);
    ok('D: touching a polygon’s drawn line erases it',await subsG()==='Polygon',await subsG());
    await rubG([[340,192],[360,192]]);await rubG([[160,285],[180,285]]);await rubG([[140,542],[160,542]]);
    ok('D: a polyline, a squiggly and the second list of an ink are erased by touching their drawn lines',await subsG()==='Ink,PolyLine,Polygon,Squiggly',await subsG());
    await rubG([[330,302],[334,303]]);
    ok('D: a diagonal line from a file is erased anywhere in its box (the known gap)',await subsG()==='Ink,Line,PolyLine,Polygon,Squiggly',await subsG());
    await pG.close();
  }
  /* ----- Chrome's PDF ink (v1.3.2): the scan of crink.pdf in the PDF.js build under test, and App.clean.ink ----- */
  {
    const pCi=await b.newPage({viewport:{width:1400,height:1000}});pCi.on('pageerror',e=>errs.push(e.message));
    await pCi.route('**/pdf-lib.min.js',r=>r.fulfill({path:PL,contentType:'text/javascript'}));
    const eCi=(f,a)=>pCi.evaluate(f,a),crCi=JSON.parse(fs.readFileSync(path.join(process.argv[2],'crink.json'),'utf8'));
    await pCi.goto('http://127.0.0.1:'+HP+'/index.html');await pCi.waitForFunction(()=>window.__f);
    const [fcCi]=await Promise.all([pCi.waitForEvent('filechooser'),pCi.click('#hmain .tile[data-act="open"]')]);await fcCi.setFiles(path.join(process.argv[2],'crink.pdf'));
    await pCi.waitForFunction(()=>__f.App.pages.length===2&&!!__f.Viewer.views.get(__f.App.pages[0].id)?.canvas,null,{timeout:15000});
    const scCi=await eCi(async()=>{const f=__f,out=[];for(const p of f.App.pages) out.push((await f.CrInk.load(p)).map(s=>({k:s.k,n:s.n,p0:s.p0,b:s.b,pts:s.P.length})));return out;});
    const nearCi=(a,b2)=>Math.abs(a-b2)<0.05;
    ok('CI1: crink.pdf has three Chrome strokes on page 1 (the unmarked polygon and the marked curve are left out) and one on page 2',scCi[0].length===3&&scCi[1].length===1,scCi.map(l=>l.length));
    ok('CI2: each stroke has its point count, first point (after the cm for S2) and a box that holds its probe point',
      [['S0',scCi[0][0]],['S1',scCi[0][1]],['S2',scCi[0][2]],['S3',scCi[1][0]]].every(([nm,s])=>{const m=crCi[nm];return s.n===m.n&&s.pts===2*m.n&&nearCi(s.p0[0],m.p0[0])&&nearCi(s.p0[1],m.p0[1])&&m.probe[0]>s.b[0]&&m.probe[0]<s.b[2]&&m.probe[1]>s.b[1]&&m.probe[1]<s.b[3];}),scCi);
    ok('CI3: the loader caches (a second load is the same list) and peek returns it',await eCi(async()=>{const f=__f,p=f.App.pages[0];return (await f.CrInk.load(p))===(await f.CrInk.load(p))&&f.CrInk.peek(p)?.length===3;}));
    const keyCi=await eCi(()=>{const f=__f,[p,q]=f.App.pages,k0=f.hidKey(p);f.History.push('Erase');const n=f.CrInk.take(p,f.CrInk.peek(p).slice(1,2)),k1=f.hidKey(p),again=f.CrInk.take(p,f.CrInk.peek(p).slice(1,2));
      const o={n,again,k0,k1,kq:f.hidKey(q),ink:JSON.stringify(f.App.clean.ink)};f.History.undoNow();o.undone=f.hidKey(p)===k0&&!(f.App.clean.ink||[]).length;return o;});
    ok('CI4: taking a stroke out changes the page key (not another page’s), is recorded once, and undo brings it back',keyCi.n===1&&keyCi.again===0&&keyCi.k0!==keyCi.k1&&/\|ink:1$/.test(keyCi.k1)&&keyCi.kq===''&&keyCi.undone&&JSON.parse(keyCi.ink)[0].n===48,keyCi);
    /* ----- the Eraser removes Chrome's strokes (C4 to C6): pixels on screen, undo, copies, thumbnails, the stylus's eraser end ----- */
    await eCi(()=>{__f.setZoom(1);__f.goToPage(0);});await pCi.click('#rail [data-group="comment"]');await pCi.waitForTimeout(300);
    await eCi(()=>{__f.setZoom(1);__f.goToPage(0);__f.setTool('eraser');});await pCi.waitForTimeout(600);
    /* PDF point -> the native point on page pi; pixel of the page's canvas at a PDF point (the view is rendered at v.rs) */
    const pxCi=(pi,pt,view)=>eCi(([pi,pt,view])=>{const f=__f,p=f.App.pages[pi],v=(view==='thumb'?f.Thumbs.views:view==='org'?f.Org.views:f.Viewer.views).get(p.id),c=v?.canvas;if(!c) return null;
      const vb=p.view,s=c.width/p.w;return [...c.getContext('2d').getImageData(Math.round((pt[0]-vb[0])*s),Math.round((vb[3]-pt[1])*s),1,1).data];},[pi,pt,view||'main']);
    const whiteCi=q=>!!q&&q[0]>245&&q[1]>245&&q[2]>245,inkCi=q=>!!q&&!whiteCi(q);
    const ptrCi=(type,pi,pt,pen)=>eCi(([type,pi,pt,pen])=>{const f=__f,p=f.App.pages[pi],v=f.Viewer.views.get(p.id),vb=p.view,c=f.nativeToClient(v,pt[0]-vb[0],vb[3]-pt[1]),t=document.elementFromPoint(c.x,c.y);
      if(!t) throw new Error('no element at '+JSON.stringify([pi,pt,c]));
      t.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,pointerType:pen?'pen':'mouse',pointerId:pen?31:1,isPrimary:true,button:pen?(type==='pointerdown'?5:-1):(type==='pointermove'?-1:0),buttons:type==='pointerup'?0:pen?32:1,clientX:c.x,clientY:c.y}));},[type,pi,pt,pen]);
    const rubCi=async(pi,pts,hold,pen)=>{await eCi(i=>__f.goToPage(i),pi);await pCi.waitForTimeout(500);await ptrCi('pointerdown',pi,pts[0],pen);for(const q of pts.slice(1)){await ptrCi('pointermove',pi,q,pen);await pCi.waitForTimeout(15);}if(hold) return;await ptrCi('pointerup',pi,pts.at(-1),pen);await pCi.waitForTimeout(200);};
    const acrossCi=(pt,d=18)=>[[pt[0]-d,pt[1]],[pt[0],pt[1]],[pt[0]+d,pt[1]]];
    const settleCi=async(pi,pt,wantWhite,view)=>{for(let i=0;i<40;i++){const q=await pxCi(pi,pt,view);if(whiteCi(q)===wantWhite) return q;await pCi.waitForTimeout(150);}return pxCi(pi,pt,view);};
    const stepsCi=()=>eCi(()=>__f.History.undo.length);
    const P1=['S0','S1','S2','D1','D2'].map(k=>crCi[k].probe);
    ok('CE1: before any erase every drawing of page 1 has its pixel (the highlighter pale, the rest solid)',(await Promise.all(P1.map(q=>pxCi(0,q)))).every(inkCi)&&inkCi(await pxCi(1,crCi.S3.probe)));
    await eCi(()=>__f.CmStyle.save('eraser',{size:6,mode:'partial'}));
    const u0Ci=await stepsCi();
    await rubCi(0,acrossCi(crCi.S1.probe),true);
    const outCi=await eCi(()=>document.querySelectorAll('.er-fc').length);
    await SHOT(pCi,'shot-crink-outline.png');
    await ptrCi('pointerup',0,[crCi.S1.probe[0]+18,crCi.S1.probe[1]]);await pCi.waitForTimeout(200);
    ok('CE2: rubbing across a Chrome stroke shows one dashed outline during the drag and none after it',outCi===1&&await eCi(()=>document.querySelectorAll('.er-fc').length)===0,outCi);
    const s1Ci=await settleCi(0,crCi.S1.probe,true);
    const othersCi=await Promise.all(['S0','S2','D1','D2'].map(k=>pxCi(0,crCi[k].probe)));
    ok('CE3: afterwards the stroke’s pixel is the page’s, the other strokes and both decoys keep theirs, in one Erase step (partial mode erased it whole)',whiteCi(s1Ci)&&othersCi.every(inkCi)&&await stepsCi()===u0Ci+1&&await eCi(()=>__f.History.undo.at(-1).label)==='Erase'&&await eCi(()=>__f.App.clean.ink.length)===1,[s1Ci,othersCi]);
    await eCi(()=>__f.History.undoNow());
    const backCi=await settleCi(0,crCi.S1.probe,false);
    await eCi(()=>__f.History.redoNow());
    const againCi=await settleCi(0,crCi.S1.probe,true);
    ok('CE4: undo brings the stroke back on screen and redo removes it again',inkCi(backCi)&&whiteCi(againCi),[backCi,againCi]);
    const u1Ci=await stepsCi();
    await rubCi(0,acrossCi(crCi.D1.probe,14));await rubCi(0,acrossCi(crCi.D2.probe,14));await pCi.waitForTimeout(400);
    ok('CE5: rubbing across the unmarked polygon and the marked curve changes nothing and adds no undo step',await stepsCi()===u1Ci&&inkCi(await pxCi(0,crCi.D1.probe))&&inkCi(await pxCi(0,crCi.D2.probe)));
    /* thumbnails (the sidebar's and the grid's) and a copy of the page lose the stroke too */
    await eCi(()=>__f.Pages.duplicate([__f.App.pages[0]]));await pCi.waitForTimeout(900);
    const dupCi=await eCi(()=>__f.App.pages.length);
    const dupPx=await settleCi(1,crCi.S1.probe,true);
    ok('CE6: a duplicate of the page lacks the removed stroke too, and keeps the others',dupCi===3&&whiteCi(dupPx)&&inkCi(await pxCi(1,crCi.S0.probe))&&inkCi(await pxCi(1,crCi.S2.probe)),dupPx);
    await eCi(()=>{__f.Layout.side(true);});await pCi.waitForTimeout(800);
    const thCi=await eCi(()=>{const f=__f,out=[];for(const p of f.App.pages){const v=f.Thumbs.views.get(p.id);out.push(!!v?.canvas);}return out;});
    const thPx=thCi[0]?await settleCi(0,crCi.S1.probe,true,'thumb'):null;
    ok('CE7: the sidebar’s thumbnail of the page leaves the stroke out and keeps the others',thCi[0]&&whiteCi(thPx)&&inkCi(await pxCi(0,crCi.S0.probe,'thumb')),[thCi,thPx]);
    await pCi.click('#rail [data-group="organize"]');await pCi.waitForTimeout(1500);
    const orgOn=await eCi(()=>!!__f.Org.on);
    const orgPx=orgOn?await settleCi(0,crCi.S1.probe,true,'org'):null;
    ok('CE8: Organize’s grid leaves the stroke out too',orgOn&&whiteCi(orgPx)&&inkCi(await pxCi(0,crCi.S0.probe,'org')),[orgOn,orgPx]);
    await pCi.click('#rail [data-group="comment"]');await pCi.waitForTimeout(500);await eCi(()=>__f.setTool('eraser'));
    /* the whole mode, page 2 (crop and rotation), the stylus's eraser end */
    await eCi(()=>__f.CmStyle.save('eraser',{size:6,mode:'whole'}));
    await rubCi(2,acrossCi(crCi.S3.probe,10));
    const s3Ci=await settleCi(2,crCi.S3.probe,true);
    ok('CE9: on the cropped, turned page the stroke is erased too (whole mode)',whiteCi(s3Ci),s3Ci);
    const u2Ci=await stepsCi();
    await rubCi(0,acrossCi(crCi.S2.probe,12),false,true);
    const s2Ci=await settleCi(0,crCi.S2.probe,true);
    ok('CE10: the stylus’s eraser end removes a stroke drawn under a cm, in one step',whiteCi(s2Ci)&&await stepsCi()===u2Ci+1&&inkCi(await pxCi(0,crCi.S0.probe)),s2Ci);
    ok('CE11: the document is dirty and App.clean.ink names the source page of every removed stroke',await eCi(()=>{const f=__f;return f.App.clean.ink.length===3&&f.App.clean.ink.every(x=>x.src!=null&&x.si>=0)&&f.hidKey(f.App.pages[0])===f.hidKey(f.App.pages[1]);}));
    /* PDF.js 3.11 builds a path on the context (beginPath, moveTo, lineTo, closePath) and paints it with fill(), which the stand-in never does: drive the gate that way */
    const g311=await eCi(()=>{const f=__f,p=f.App.pages[0],s=1,c=document.createElement('canvas');c.width=612;c.height=792;const x=c.getContext('2d');
      const rm0=f.CrInk.removed;f.CrInk.removed=()=>[{n:4,p0:[100,100],b:[100,100,200,150],src:p.src,si:p.si,k:0}];
      const st=f.crGate(x,p,s);x.setTransform(1,0,0,-1,0,792);
      const sq=(x0,dx)=>{x.beginPath();x.moveTo(x0,100);x.lineTo(x0+dx,100);x.lineTo(x0+dx,150);x.lineTo(x0,150);x.closePath();};
      x.fillStyle='#000';sq(100,100);x.fill();sq(300,100);x.fill();sq(100,100);x.fill('evenodd');
      const d=(a,b)=>x.getImageData(a,792-b,1,1).data[3],gone=d(150,125);
      x.beginPath();x.moveTo(100,100);x.lineTo(200,100);x.lineTo(200,150);x.bezierCurveTo(180,150,120,150,100,150);x.fill();
      f.CrInk.removed=rm0;
      return {hits:st.hits,gone,other:d(350,125),curve:d(150,125)};});
    ok('CE14: the gate for PDF.js 3.11’s calls (beginPath, moveTo, lineTo, closePath, fill) skips the matching path and nothing else, a curve included',g311.hits===2&&g311.gone===0&&g311.other===255&&g311.curve===255,g311);
    /* the list still loading: a drag held until it arrives is replayed (outline, then gone); one released before it says so and removes nothing */
    const slowCi=ms=>eCi(ms=>{const C=__f.CrInk,l0=C.load.bind(C);C.hold.clear();C.load=p=>{const r=l0(p);return new Promise(res=>setTimeout(()=>{C.load=l0;res(r);},ms));};},ms);
    await slowCi(900);const u3Ci=await stepsCi();
    await rubCi(0,acrossCi(crCi.S0.probe,12),true);await pCi.waitForTimeout(1400);
    const lateOut=await eCi(()=>document.querySelectorAll('.er-fc').length);
    await ptrCi('pointerup',0,[crCi.S0.probe[0]+12,crCi.S0.probe[1]]);await pCi.waitForTimeout(200);
    const s0Ci=await settleCi(0,crCi.S0.probe,true);
    ok('CE12: a drag held while the list loads is replayed when it arrives (outline during, stroke gone after, one step)',lateOut===1&&whiteCi(s0Ci)&&await stepsCi()===u3Ci+1,[lateOut,s0Ci]);
    await eCi(()=>{document.querySelectorAll('.toast').forEach(t=>t.remove());__f.History.undoNow();});await settleCi(0,crCi.S0.probe,false);
    await slowCi(900);const u4Ci=await stepsCi();
    await rubCi(0,acrossCi(crCi.S0.probe,12));await pCi.waitForTimeout(1500);
    ok('CE13: a drag released before the list arrives removes nothing and says to rub again',await stepsCi()===u4Ci&&inkCi(await pxCi(0,crCi.S0.probe))&&await eCi(()=>[...document.querySelectorAll('.toast')].some(t=>/still loading/.test(t.textContent))));
    ok('CE13b: the late-list toast is the one sentence for comments and ink',await eCi(()=>[...document.querySelectorAll('.toast')].some(t=>t.textContent==='Rub again: the page was still loading.')));
    /* the home page's thumbnail follows erased ink: the library redraws it when page 1's removed strokes change (R2) */
    const libCi=()=>pCi.waitForFunction(()=>__f.Lib.ver===__f.Lib.saved&&!__f.Lib.busy&&!__f.Lib.t,null,{timeout:12000}).catch(()=>{});
    await eCi(()=>{document.querySelectorAll('.toast').forEach(t=>t.remove());__f.markDirty();});await libCi();
    const libThCi=()=>eCi(async()=>{const e=await __f.LibDB.tx(['docs'],'readonly',S=>S.docs.get(__f.App.docId));return {k:__f.Lib.thumbKey,len:e?.thumb?.size||0};});
    const lt0Ci=await libThCi();
    await eCi(()=>{const f=__f,p=f.App.pages[0];f.History.push('Erase');f.CrInk.take(p,f.CrInk.peek(p).slice(0,1));});await libCi();
    const lt1Ci=await libThCi();
    await eCi(()=>__f.History.undoNow());await libCi();
    const lt2Ci=await libThCi();
    ok('CE16: erasing a Chrome stroke on page 1 redraws the library thumbnail, and undo redraws it again',!!lt0Ci.k&&lt1Ci.k!==lt0Ci.k&&lt2Ci.k===lt0Ci.k&&lt1Ci.len>0,[lt0Ci,lt1Ci,lt2Ci]);
    await pCi.close();
  }
  /* ----- Saving after erasing Chrome's ink (C7, C8): the strokes' paths leave the content and the file ----- */
  {
    const pCs=await b.newPage({viewport:{width:1400,height:1000}});pCs.on('pageerror',e=>errs.push(e.message));
    await pCs.route('**/pdf-lib.min.js',r=>r.fulfill({path:PL,contentType:'text/javascript'}));
    const eCs=(f,a)=>pCs.evaluate(f,a),crCs=JSON.parse(fs.readFileSync(path.join(D7,'crink.json'),'utf8')),srcCs=path.join(D7,'crink.pdf');
    const openCs=async(file,np=2)=>{await pCs.goto('http://127.0.0.1:'+HP+'/index.html');await pCs.waitForFunction(()=>window.__f);
      const [fc]=await Promise.all([pCs.waitForEvent('filechooser'),pCs.click('#hmain .tile[data-act="open"]')]);await fc.setFiles(file);
      await pCs.waitForFunction(n=>__f.App.pages.length===n&&!!__f.Viewer.views.get(__f.App.pages[0].id)?.canvas,np,{timeout:15000});await eCs(()=>Promise.all(__f.App.pages.map(p=>__f.CrInk.load(p))));};
    const saveCs=async(name)=>{const [dl]=await Promise.all([pCs.waitForEvent('download',{timeout:30000}),pCs.click('#top [data-act="save"]')]);const f=path.join(D7,name);await dl.saveAs(f);await pCs.waitForTimeout(300);return f;};
    const ptTxt=pt=>`${pt[0].toFixed(2)} ${pt[1].toFixed(2)} m`,tl=(pt,pg)=>[pg,pt[0]-2,792-pt[1]-2,pt[0]+2,792-pt[1]+2];
    const pxs=['S0','S1','S2','D1','D2'].map(k=>tl(crCs[k].probe,0)).concat([tl(crCs.S3.probe,1)]);/* pages 1 and 2 are unrotated for pdfium's px only on page 1: page 2 is checked by its stroke list */
    const orig=facts(srcCs,{ink:1,cs:1,find:[ptTxt(crCs.S1.p0)],px:pxs.slice(0,5)});
    ok('CS0: crink.pdf as made: three strokes on page 1, one on page 2, every probe has ink',orig.ink[0].length===3&&orig.ink[1].length===1&&orig.px.every(r=>r[0]<250),[orig.ink,orig.px]);
    /* nothing erased: the content is exactly the file's own */
    await openCs(srcCs);
    const f0=await saveCs('crink-same.pdf'),F0=facts(f0,{cs:1,ink:1});
    ok('CS1: a save with nothing erased keeps the decoded content identical (pdf-lib only wraps it in a q and a Q stream)',JSON.stringify(F0.cs.map(l=>l.filter(x=>x!=='q\n'&&x!=='Q\n')))===JSON.stringify(orig.cs)&&F0.ink[0].length===3,[orig.cs.map(l=>l.map(x=>x.length)),F0.cs.map(l=>l.map(x=>x.length)),F0.cs[0]?.[0]?.slice(0,160)]);
    /* S1 erased on page 1, S3 on page 2; also a duplicate of page 1 (a copy that must lose it too) */
    await eCs(()=>{const f=__f,[a,c]=f.App.pages;f.History.push('Erase');f.CrInk.take(a,f.CrInk.peek(a).filter(s=>s.k===1));f.CrInk.take(c,f.CrInk.peek(c));f.Pages.duplicate([a]);});
    await pCs.waitForTimeout(500);
    const f1=await saveCs('crink-erased.pdf'),F1=facts(f1,{cs:1,ink:1,find:[ptTxt(crCs.S1.p0),ptTxt(crCs.S0.p0),ptTxt(crCs.S3.p0)],px:pxs.slice(0,5)});
    const toastCs=await eCs(()=>[...document.querySelectorAll('.toast')].map(t=>t.textContent).join(' | '));
    const nearCs=(a,b2)=>Math.abs(a[0]-b2[0])<0.05&&Math.abs(a[1]-b2[1])<0.05;
    ok('CS2: page 1 keeps S0, S2 (under its cm) and loses S1; page 2 loses S3; the copy of page 1 lost S1 too',F1.n===3&&F1.ink[0].length===2&&nearCs(F1.ink[0][0][1],crCs.S0.p0)&&nearCs(F1.ink[0][1][1],crCs.S2.p0)&&F1.ink[2].length===0&&F1.ink[1].length===2,F1.ink);
    ok('CS3: S1’s and S3’s coordinates are in no stream of the file (the old content stream is gone), S0’s still are',!F1.found.includes(ptTxt(crCs.S1.p0))&&!F1.found.includes(ptTxt(crCs.S3.p0))&&F1.found.includes(ptTxt(crCs.S0.p0)),F1.found);
    ok('CS4: pdfium’s render has no ink at S1’s pixel and keeps the others (S0, S2, D1, D2); the text stays text; no picture, no note',F1.px[1][0]>=250&&[0,2,3,4].every(i=>F1.px[i][0]<250)&&/Ink as Chrome saves it/.test(F1.text[0])&&F1.images===0&&!/picture/.test(toastCs),[F1.px,toastCs]);
    const tokCs=(t,o)=>t.split(/\s+/).filter(x=>x===o).length;
    ok('CS5: the saved page’s content is the original with only S1’s path taken out (its m, 47 l, h and f; the marks, q, Q, colors and gs stay)',(()=>{const o=orig.cs[0].join('\n'),n=F1.cs[0].join('\n'),d=x=>tokCs(o,x)-tokCs(n,x);
      return d('m')===1&&d('l')===crCs.S1.n-1&&d('h')===1&&d('f')===1&&tokCs(n,'EMC')===tokCs(o,'EMC')&&tokCs(n,'BMC')===tokCs(o,'BMC')&&tokCs(n,'rg')===tokCs(o,'rg')&&n.includes('/GS1 gs');})(),F1.cs[0].join('').slice(0,300));
    /* the saved file reopened: S1 is absent, and what Folio kept is still Chrome ink that can be erased */
    await openCs(f1,3);
    const re=await eCs(async()=>{const f=__f,l=await f.CrInk.load(f.App.pages[0]);return {n:l.length,p:l.map(s=>s.p0)};});
    ok('CS6: reopened in Folio the saved page has two Chrome strokes (S1 absent)',re.n===2&&Math.abs(re.p[0][0]-crCs.S0.p0[0])<0.05,re);
    await eCs(()=>{const f=__f,p=f.App.pages[0];f.History.push('Erase');f.CrInk.take(p,f.CrInk.peek(p).slice(0,1));});
    const f2=await saveCs('crink-erased2.pdf'),F2=facts(f2,{ink:1,find:[ptTxt(crCs.S0.p0)]});
    ok('CS7: erasing S0 from the saved file works the same: S2 stays on that page, and the saved copy of the page (another source page) keeps both',F2.ink[0].length===1&&nearCs(F2.ink[0][0][1],crCs.S2.p0)&&F2.ink[1].length===2&&F2.ink[2].length===0,F2.ink);
    /* a page whose strokes can't be found in the content is saved as a picture, and the stroke is gone from the picture. The real inPlace runs: the
       removed entry's k names a stroke that isn't there (one past the last), so csDropInk says no inside it; n, p0 and b still match S1, so the picture's render
       (through the gate) leaves it out. Without `if(!drop) return null;` in streams.js this save throws or keeps the stroke. */
    await openCs(srcCs);
    await eCs(()=>{const f=__f,p=f.App.pages[0];f.History.push('Erase');f.CrInk.take(p,f.CrInk.peek(p).filter(s=>s.k===1));f.App.clean.ink[0].k=f.CrInk.peek(p).length;});
    const f3=await saveCs('crink-picture.pdf'),F3=facts(f3,{px:pxs.slice(0,5).map(r=>[0,...r.slice(1)])});
    const toast3=await eCs(()=>[...document.querySelectorAll('.toast')].map(t=>t.textContent).join(' | '));
    ok('CS8: when the stroke can’t be found in the content the page is saved as a picture, the note says so and S1 is not in it',F3.images>=1&&/saved as a picture/.test(toast3)&&F3.px[1][0]>=250&&[0,2,3,4].every(i=>F3.px[i][0]<250),[F3.images,toast3,F3.px]);
    await pCs.close();
  }
  /* ----- The user's real files (v1.3.2, S1): the word "Test" in Opera's PDF pen (Chrome's ink) and in Edge's (standard Ink annotations with Popups) ----- */
  {
    const pSa=await b.newPage({viewport:{width:1400,height:1000}});pSa.on('pageerror',e=>errs.push(e.message));
    await pSa.route('**/pdf-lib.min.js',r=>r.fulfill({path:PL,contentType:'text/javascript'}));
    const eSa=(f,a)=>pSa.evaluate(f,a),SAMP=path.join(__dirname,'samples');
    const openSa=async(file)=>{await pSa.goto('http://127.0.0.1:'+HP+'/index.html');await pSa.waitForFunction(()=>window.__f);
      const [fc]=await Promise.all([pSa.waitForEvent('filechooser'),pSa.click('#hmain .tile[data-act="open"]')]);await fc.setFiles(file);
      await pSa.waitForFunction(()=>__f.App.pages.length===1&&!!__f.Viewer.views.get(__f.App.pages[0].id)?.canvas,null,{timeout:15000});
      await pSa.click('#rail [data-group="comment"]');await pSa.waitForTimeout(300);
      await eSa(()=>{__f.setZoom(1);__f.goToPage(0);__f.setTool('eraser');__f.CmStyle.save('eraser',{size:4,mode:'partial'});});await pSa.waitForTimeout(800);};
    const saveSa=async(name)=>{const [dl]=await Promise.all([pSa.waitForEvent('download',{timeout:30000}),pSa.click('#top [data-act="save"]')]);const f=path.join(D7,name);await dl.saveAs(f);await pSa.waitForTimeout(300);return f;};
    const pxSa=pt=>eSa(pt=>{const f=__f,p=f.App.pages[0],c=f.Viewer.views.get(p.id)?.canvas;if(!c) return null;const vb=p.view,s=c.width/p.w;
      return [...c.getContext('2d').getImageData(Math.round((pt[0]-vb[0])*s),Math.round((vb[3]-pt[1])*s),1,1).data];},pt);
    const whiteSa=q=>!!q&&q[0]>245&&q[1]>245&&q[2]>245,inkSa=q=>!!q&&!whiteSa(q);
    const ptrSa=(type,pt)=>eSa(([type,pt])=>{const f=__f,p=f.App.pages[0],v=f.Viewer.views.get(p.id),vb=p.view,c=f.nativeToClient(v,pt[0]-vb[0],vb[3]-pt[1]),t=document.elementFromPoint(c.x,c.y);
      t.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,pointerType:'mouse',pointerId:1,isPrimary:true,button:type==='pointermove'?-1:0,buttons:type==='pointerup'?0:1,clientX:c.x,clientY:c.y}));},[type,pt]);
    const rubSa=async(pts)=>{await ptrSa('pointerdown',pts[0]);for(const q of pts.slice(1)){await ptrSa('pointermove',q);await pSa.waitForTimeout(15);}await ptrSa('pointerup',pts.at(-1));await pSa.waitForTimeout(300);};
    const settleSa=async(pt,wantWhite)=>{for(let i=0;i<40;i++){const q=await pxSa(pt);if(whiteSa(q)===wantWhite) return q;await pSa.waitForTimeout(150);}return pxSa(pt);};
    const stepsSa=()=>eSa(()=>__f.History.undo.length);
    /* a point inside each stroke (the widest stretch of its middle line, or of the line y when given), from the scan's outlines */
    const probesSa=(y)=>eSa(async y=>{const f=__f,l=await f.CrInk.load(f.App.pages[0]);return l.map(s=>{const P=s.P,yy=y!=null&&s.b[1]<y&&y<s.b[3]?y:(s.b[1]+s.b[3])/2;let best=null;
      const xs=[];for(let i=0;i<P.length;i+=2){const j=(i+2)%P.length,x0=P[i],y0=P[i+1],x1=P[j],y1=P[j+1];if((y0<=yy)!==(y1<=yy)) xs.push(x0+(yy-y0)/(y1-y0)*(x1-x0));}
      xs.sort((a,c)=>a-c);for(let i=0;i+1<xs.length;i+=2) if(!best||xs[i+1]-xs[i]>best[1]-best[0]) best=[xs[i],xs[i+1]];
      return {k:s.k,n:s.n,p0:s.p0,b:s.b,pt:best?[(best[0]+best[1])/2,yy]:null,w:best?best[1]-best[0]:0};});},y);
    /* Opera */
    const opSrc=path.join(SAMP,'opera-ink.pdf');
    const opOrig=facts(opSrc,{ink:1,find:['132.7226 672.05505 m','133.1846 708.26245 l']});
    ok('SA0: opera-ink.pdf as the user made it: six Chrome strokes on its page, and the stem’s coordinates are in the content',opOrig.ink[0].length===6&&opOrig.found.length===2,[opOrig.ink,opOrig.found]);
    await openSa(opSrc);
    const prOp=await probesSa(698);
    const stemOp=prOp.find(s=>s.b[2]-s.b[0]<6&&s.b[3]-s.b[1]>40&&s.b[0]<135&&s.b[2]>130);
    ok('SA1: the scan finds six strokes of Opera’s pen on the page, each with a point inside it, and the T’s stem among them',prOp.length===6&&prOp.every(s=>s.pt&&s.w>0.5)&&!!stemOp&&Math.abs(stemOp.p0[0]-132.72)<0.05&&Math.abs(stemOp.p0[1]-672.06)<0.05,prOp.map(s=>[s.k,s.n,s.b,s.pt,s.w]));
    const othersOp=prOp.filter(s=>s!==stemOp).slice(0,2);
    ok('SA2: before the rub the stem’s pixel and two other strokes’ pixels are inked',inkSa(await pxSa(stemOp.pt))&&(await Promise.all(othersOp.map(s=>pxSa(s.pt)))).every(inkSa));
    const u0Sa=await stepsSa();
    await rubSa([[126,698],[132,698],[139,698]]);
    const stemPx=await settleSa(stemOp.pt,true),othPx=await Promise.all(othersOp.map(s=>pxSa(s.pt)));
    ok('SA3: a short rub across the stem takes that stroke only: its pixel is the page’s, two others keep theirs, one Erase step, one removed entry',whiteSa(stemPx)&&othPx.every(inkSa)&&await stepsSa()===u0Sa+1&&await eSa(()=>__f.History.undo.at(-1).label)==='Erase'&&await eSa(()=>__f.App.clean.ink.length)===1,[stemPx,othPx]);
    const fOp=await saveSa('sample-opera-erased.pdf'),FOp=facts(fOp,{ink:1,find:['132.7226 672.05505 m','133.1846 708.26245 l']});
    ok('SA4: saved, the page has five Chrome strokes, not six, and the removed stroke’s coordinates are in no stream',FOp.ink[0].length===5&&FOp.found.length===0&&FOp.images===0,[FOp.ink[0].length,FOp.found,FOp.images]);
    await openSa(fOp);
    const reOp=await probesSa();
    ok('SA5: reopened in Folio the saved file has five strokes, and the Eraser takes the T’s bar, one more',reOp.length===5&&await (async()=>{
      const t=reOp.reduce((a,s)=>s.b[0]<a.b[0]?s:a),u=await stepsSa();await rubSa([[t.pt[0]-5,t.pt[1]],[t.pt[0],t.pt[1]],[t.pt[0]+5,t.pt[1]]]);
      const px=await settleSa(t.pt,true);return whiteSa(px)&&await stepsSa()===u+1&&await eSa(()=>__f.App.clean.ink.length)===1;})(),reOp.map(s=>[s.k,s.b]));
    /* Edge */
    const edSrc=path.join(SAMP,'edge-ink.pdf'),edOrig=facts(edSrc,{pop:1});
    ok('SA6: edge-ink.pdf as the user made it: six Ink annotations and six Popups, none orphaned or dangling',JSON.stringify(edOrig.pop[0])===JSON.stringify({ink:6,popup:6,orphan:0,dangling:0}),edOrig.pop);
    await openSa(edSrc);
    const g0Sa=await eSa(()=>(__f.App.clean.gone||[]).length),uE0=await stepsSa();
    await rubSa([[146,700],[153,700],[160,700]]);
    ok('SA7: a short rub across the first Ink takes that annotation only: one Erase step, one comment gone',await stepsSa()===uE0+1&&await eSa(()=>__f.History.undo.at(-1).label)==='Erase'&&await eSa(()=>__f.App.clean.gone.filter(x=>x.rect).map(x=>x.rect[0].toFixed(1)).join())==='152.0',[uE0,await stepsSa(),await eSa(()=>__f.App.clean.gone)]);
    const fEd=await saveSa('sample-edge-erased.pdf'),FEd=facts(fEd,{pop:1});
    ok('SA8: saved, five Ink and five Popup annotations remain, no Popup lacks its Ink and no Ink points to a missing Popup',JSON.stringify(FEd.pop[0])===JSON.stringify({ink:5,popup:5,orphan:0,dangling:0}),FEd.pop);
    await pSa.close();
  }
  /* ----- Form fields in saved PDFs: the PDF's own values, another copy of the form, fields made in Folio, split parts ----- */
  for(const c of b.contexts()) await c.close().catch(()=>{});/* earlier sections are done: free the browser */
  const p9=await b.newPage({viewport:{width:1400,height:900}});
  p9.on('pageerror',e=>errs.push(e.message));
  await p9.route('**/pdf-lib.min.js',r=>r.fulfill({path:PL,contentType:'text/javascript'}));
  const e9=(f,a)=>p9.evaluate(f,a);
  await p9.goto('http://127.0.0.1:'+HP+'/index.html');await p9.waitForFunction(()=>window.__f);
  const [fc12]=await Promise.all([p9.waitForEvent('filechooser'),p9.click('#hmain .tile[data-act="open"]')]);
  await fc12.setFiles(path.join(D7,'form.pdf'));await p9.waitForFunction(()=>__f.App.pages.length===1);
  await e9(async()=>{const b=await (await fetch('form.pdf')).arrayBuffer();await __f.insertPdf(new File([b],'form.pdf',{type:'application/pdf'}),1);});
  await p9.waitForFunction(()=>__f.App.pages.length===2);
  await e9(()=>{
    const f=__f,[a,c]=f.App.pages,F=(id,kind,name,x,y,w,h,more)=>({id,type:'field',kind,name,x,y,w,h,rot:0,bd:'#6B7A99',color:'#000000',...more});
    f.History.push('Fill and add fields');
    Object.assign(f.App.fields,{[a.src+':name']:'Ada Lovelace',[a.src+':agree']:'Yes',[a.src+':plan']:'pro',[a.src+':country']:'Japan',[a.src+':notes']:'Line one\nLine two',[c.src+':name']:'Grace Hopper'});
    a.objs.push(F('f1','text','Text1',330,130,200,22,{value:'Hello field'}),F('f2','multi','Multi1',330,170,200,50,{value:'First line\nSecond line',font:'serif',color:'#1F5FD6'}),
      F('f3','check','Check1',330,240,14,14,{on:'Yes',value:'Yes'}),F('f4','radio','Group1',330,270,14,14,{on:'Choice1',value:'Choice2'}),F('f5','radio','Group1',360,270,14,14,{on:'Choice2',value:'Choice2'}),
      F('f6','choice','Dropdown1',330,300,150,22,{opts:['Red','Green'],value:'Green'}),F('f7','sig','Signature1',330,340,180,40,{bg:'#EEF2FF'}),F('f8','init','Initials1',330,400,60,30,{tip:'Your initials',req:true}));
    f.objsChanged(a);
    f.Pages.rotate([c],90);c.objs.push(F('f9','text','Turned1',300,500,160,22,{value:'Upright',rot:270}));f.objsChanged(c);
  });
  /* Save PDF lists required fields that are empty first */
  const saveAnyway=async pp=>{const d=pp.waitForEvent('download',{timeout:30000});await pp.click('#top [data-act="save"]');await pp.click('.dlg footer button:has-text("Save anyway")',{timeout:8000});return d;};
  await p9.click('#top [data-act="save"]');await p9.waitForSelector('.dlg');
  const rq12=await e9(()=>document.querySelector('.dlg')?.textContent||'');
  ok('saving warns about required fields that are empty',/3 required fields are empty/.test(rq12)&&/Your initials \(page 1\)/.test(rq12)&&/I agree \(page 2\)/.test(rq12)&&/plan \(page 2\)/i.test(rq12),rq12);
  await p9.click('.dlg footer .btn.primary');await p9.waitForTimeout(500);
  ok('“Go to the first” shows it in Fill & Sign',await e9(()=>__f.App.group==='sign'&&!!document.querySelector('.cm-flash')&&!document.querySelector('.dlg')));
  /* signing into a sig field made in Forms on a page turned 90 degrees fits the signature to the upright box (C3-5) */
  await e9(()=>{const f=__f,c=f.App.pages[1];f.Sigs.add({kind:'sig',url:'data:image/png;base64,iVBORw0KGgo=',w:120,h:40});
    c.objs.push({id:'f10',type:'field',kind:'sig',name:'SigTurned',x:200,y:300,w:180,h:40,rot:270,bd:'#6B7A99',color:'#000000'});f.objsChanged(c);f.setTool('select');f.goToPage(1);});
  await p9.waitForTimeout(500);
  await e9(()=>document.querySelector('#pages .ob-field[data-oid="f10"]').dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,button:0,pointerType:'mouse'})));await p9.click('.sig-pick .sig-use',{timeout:8000});await p9.waitForTimeout(300);
  const sg9=await e9(()=>{const o=__f.App.pages[1].objs.find(o=>o.sig==='sig');return o&&{w:o.w,h:o.h,rot:o.rot};});
  ok('a signature put into a Forms field on a turned page fits the field as shown (C3-5)',!!sg9&&Math.abs(sg9.w-108)<1&&Math.abs(sg9.h-36)<1,sg9);
  /* a field made on an upright page and then turned with it shows swapped: the signature fits it as shown (V7) */
  await e9(()=>{const f=__f,c=f.App.pages[1];c.objs=c.objs.filter(o=>o.id!=='f10'&&!o.sig);c.objs.push({id:'f11',type:'field',kind:'sig',name:'SigUpright',x:200,y:300,w:180,h:40,rot:0,bd:'#6B7A99',color:'#000000'});f.objsChanged(c);f.goToPage(1);});
  await p9.waitForTimeout(500);
  await e9(()=>document.querySelector('#pages .ob-field[data-oid="f11"]').dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,button:0,pointerType:'mouse'})));await p9.click('.sig-pick .sig-use',{timeout:8000});await p9.waitForTimeout(300);
  const sg9b=await e9(()=>{const o=__f.App.pages[1].objs.find(o=>o.sig==='sig');return o&&{w:o.w,h:o.h};});
  ok('a signature put into a Forms field made before its page was turned fits the field as shown (V7)',!!sg9b&&Math.abs(sg9b.w-36)<1&&Math.abs(sg9b.h-12)<1,sg9b);
  await e9(()=>{const f=__f,c=f.App.pages[1];c.objs=c.objs.filter(o=>o.id!=='f11'&&!o.sig);c.objs.push({id:'f10',type:'field',kind:'sig',name:'SigTurned',x:200,y:300,w:180,h:40,rot:270,bd:'#6B7A99',color:'#000000'});f.objsChanged(c);f.goToPage(1);});
  await p9.waitForTimeout(300);
  const gp9=await e9(()=>{const f=__f,r=f.Viewer.views.get(f.App.pages[1].id).wrap.getBoundingClientRect();f.setTool('ftext');return [r.left+r.width/2,r.top+r.height/2];});
  await p9.mouse.move(gp9[0]-30,gp9[1]-30);await p9.mouse.move(...gp9,{steps:3});await p9.waitForTimeout(150);
  const gh9=await e9(()=>{const f=__f,c=f.App.pages[1],g=document.querySelector('.form-ghost'),b=g&&g.getBoundingClientRect();f.setTool('select');return b&&{w:b.width/f.App.z,h:b.height/f.App.z,rot:((c.rot0||0)+c.rot)%360};});
  ok('on a turned page the form tool’s preview has the shape of the field it makes (C3-6)',!!gh9&&gh9.rot===90&&Math.abs(gh9.w-180)<1.5&&Math.abs(gh9.h-22)<1.5,gh9);
  await e9(()=>{const f=__f,c=f.App.pages[1];c.objs=c.objs.filter(o=>o.id!=='f10'&&!o.sig);f.objsChanged(c);f.History.drop();f.Sigs.remove('data:image/png;base64,iVBORw0KGgo=');f.setTool('select');f.goToPage(0);});
  const dl12=await saveAnyway(p9);
  const f12=path.join(D7,'fields.pdf');await dl12.saveAs(f12);await p9.waitForTimeout(200);
  const t12=await e9(()=>[...document.querySelectorAll('.toast')].map(t=>t.textContent).join(' | '));
  ok('saving a form: no warning about form fields',/Saved/.test(t12)&&!/form fields/.test(t12),t12);
  const F12=facts(f12,{forms:true,px:[[0,76,133,280,147],[0,334,134,520,148],[0,332,242,342,252],[0,334,345,505,375]]}),FD=Object.fromEntries((F12.fields||[]).map(x=>[x.name,x]));
  ok('the PDF’s own fields are saved with what was typed in',FD.name?.v==='Ada Lovelace'&&FD.agree?.v==='/Yes'&&FD.agree.w[0].as==='/Yes'&&FD.plan?.v==='/pro'&&FD.plan.w.map(w=>w.as).join()==='/Off,/pro'&&FD.country?.v==='Japan'&&FD.notes?.v==='Line one\nLine two'&&FD.city?.v==='Paris',(F12.fields||[]).map(x=>[x.name,x.v,x.w.map(w=>w.as)]));
  ok('fields made in Folio are real form fields',FD.Text1?.ft==='/Tx'&&FD.Text1.v==='Hello field'&&FD.Multi1?.ff===4096&&FD.Check1?.v==='/Yes'&&FD.Check1.w[0].as==='/Yes'&&FD.Group1?.v==='/Choice2'&&FD.Group1.w.map(w=>w.as).join()==='/Off,/Choice2'&&FD.Group1.ff===49152&&FD.Dropdown1?.ft==='/Ch'&&FD.Dropdown1.v==='Green'&&FD.Signature1?.ft==='/Sig'&&FD.Initials1?.ft==='/Sig'&&FD.Initials1.ff===2&&[FD.Text1,FD.Check1,FD.Signature1].every(x=>x.w[0].ap&&x.w[0].pg===0),[FD.Text1,FD.Group1,FD.Initials1]);
  ok('fields from another copy of the form join it, renamed',FD.name_2?.v==='Grace Hopper'&&FD.city_2?.v==='Paris'&&FD.name_2.w[0].pg===1&&FD.plan_2?.w.length===2,Object.keys(FD));
  ok('a field on a turned page stays upright',FD.Turned1?.w[0].mkr===90&&F12.rot[1]===90&&FD.Turned1.w[0].pg===1,FD.Turned1);
  const [pn12,pt12,pc12,ps12]=F12.px;
  ok('saved fields show their values',pn12?.[0]<110&&pt12?.[0]<110&&pc12?.[0]<110&&ps12?.[3]>ps12?.[1]+8,F12.px);
  const [fc13]=await Promise.all([p9.waitForEvent('filechooser'),p9.click('#top [data-act="open"]')]);
  await fc13.setFiles(f12);await p9.waitForFunction(()=>__f.App.docName==='fields.pdf'&&__f.App.pages.length===2,null,{timeout:10000}).catch(()=>{});
  const rb12=await e9(async()=>{const L=[];for(const p of __f.App.pages) L.push(...((await __f.FieldModel.get(p))?.fields||[]));return Object.fromEntries(L.map(f=>[f.name,f.orig]));});
  ok('Folio reads the saved fields back',rb12.name==='Ada Lovelace'&&rb12.Text1==='Hello field'&&rb12.Group1==='Choice2'&&rb12.Dropdown1==='Green'&&rb12.name_2==='Grace Hopper'&&rb12.Turned1==='Upright',rb12);
  await e9(()=>{__f.Out.split();});await p9.waitForSelector('.dlg input[type="number"]');await p9.waitForTimeout(100);
  const [dl14]=await Promise.all([p9.waitForEvent('download',{timeout:30000}),p9.click('.dlg footer .btn.primary')]);
  const f14=path.join(D7,'fsplit.zip');await dl14.saveAs(f14);const F14=facts(f14);
  ok('split parts keep their form fields',!F14.bad&&F14.files?.length===2&&F14.files.every(x=>x[2]>=6),F14);
  /* ----- A duplicated page's fields are its own; the PDF's own fields move and edit in Forms ----- */
  for(const c of b.contexts()) await c.close().catch(()=>{});/* earlier sections are done: free the browser */
  const p10=await b.newPage({viewport:{width:1400,height:900}});
  p10.on('pageerror',e=>errs.push(e.message));
  await p10.route('**/pdf-lib.min.js',r=>r.fulfill({path:PL,contentType:'text/javascript'}));
  const e10=(f,a)=>p10.evaluate(f,a);
  await p10.goto('http://127.0.0.1:'+HP+'/index.html');await p10.waitForFunction(()=>window.__f);
  const [fc15]=await Promise.all([p10.waitForEvent('filechooser'),p10.click('#hmain .tile[data-act="open"]')]);
  await fc15.setFiles(path.join(D7,'form.pdf'));await p10.waitForFunction(()=>__f.App.pages.length===1);
  await e10(()=>{const f=__f,p=f.App.pages[0];f.History.push('Fill');f.App.fields[p.src+':name']='Ada';
    p.objs.push({id:'g1',type:'field',kind:'text',name:'Text1',value:'Mine',x:330,y:130,w:200,h:22,rot:0,bd:'#6B7A99',color:'#000000'});f.objsChanged(p);f.Pages.duplicate([p]);});
  await p10.waitForFunction(()=>__f.App.pages.length===2);
  const dup10=await e10(async()=>{const f=__f,[a,c]=f.App.pages,m=await f.FieldModel.get(c);f.Fields.set(c,m.fields.find(x=>x.name==='name'),'Bob');
    return {fdup:!!c.fdup&&!a.fdup,names:c.objs.filter(o=>o.type==='field').map(o=>o.name).join(),a:f.App.fields[a.src+':name'],c:f.App.fields[c.src+':name@'+c.fdup]};});
  ok('a duplicated page’s fields are its own',dup10.fdup&&dup10.names==='Text1_2'&&dup10.a==='Ada'&&dup10.c==='Bob',dup10);
  const dl15=await saveAnyway(p10);
  const f15=path.join(D7,'dup.pdf');await dl15.saveAs(f15);const F15=facts(f15),FD15=Object.fromEntries((F15.fields||[]).map(x=>[x.name,x]));
  ok('saved, the copy’s fields have names and values of their own',FD15.name?.v==='Ada'&&FD15.name.w[0].pg===0&&FD15.name_2?.v==='Bob'&&FD15.name_2.w[0].pg===1&&FD15.Text1?.v==='Mine'&&FD15.Text1_2?.v==='Mine'&&FD15.Text1_2.w[0].pg===1&&FD15.plan_2?.w.length===2,(F15.fields||[]).map(x=>[x.name,x.v,x.w.map(w=>w.pg)]));
  const [fc16]=await Promise.all([p10.waitForEvent('filechooser'),p10.click('#top [data-act="open"]')]);
  await fc16.setFiles(f15);await p10.waitForFunction(()=>__f.App.docName==='dup.pdf'&&__f.App.pages.length===2,null,{timeout:10000}).catch(()=>{});
  await p10.click('#rail [data-group="forms"]');await p10.click('#strip [data-tool="select"]').catch(()=>{});
  await p10.waitForFunction(()=>{const v=__f.Viewer.views.get(__f.App.pages[0].id);return !!v?.layers.fields?.querySelector('.pf[data-name="Text1"]')&&__f.App.pages.every(p=>__f.FieldModel.peek(p));},null,{timeout:10000}).catch(()=>{});
  const tb10=await e10(()=>{const v=__f.Viewer.views.get(__f.App.pages[0].id),r=v.layers.fields.querySelector('.pf[data-name="Text1"]').getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2,z:__f.App.z};});
  await p10.mouse.move(tb10.x,tb10.y);await p10.mouse.down();await p10.mouse.move(tb10.x+40,tb10.y+30,{steps:6});await p10.mouse.up();await p10.waitForTimeout(900);
  const tk10=await e10(()=>{const f=__f,p=f.App.pages[0],o=p.objs.find(x=>x.type==='field'&&x.name==='Text1'),v=f.Viewer.views.get(p.id);
    return {o:o&&{kind:o.kind,value:o.value,x:o.x,bd:o.bd},sel:!!o&&f.Sel.ids.has(o.id),gone:(f.App.clean.gone||[]).filter(g=>g.field).length,pf:!!v.layers.fields?.querySelector('.pf[data-name="Text1"]'),
      panel:[...document.querySelectorAll('input')].some(i=>i.value==='Text1')};});
  ok('in Forms, a field of the PDF moves and edits like your own',tk10.o?.kind==='text'&&tk10.o.value==='Mine'&&Math.abs(tk10.o.x-(330+40/tb10.z))<1.5&&tk10.sel&&tk10.gone===1&&!tk10.pf&&tk10.panel,[tk10,tb10]);
  await p10.keyboard.press('Control+z');await p10.waitForTimeout(300);await p10.keyboard.press('Control+z');await p10.waitForTimeout(800);/* the move, then taking the field */
  ok('undo puts the PDF’s own field back',await e10(()=>{const v=__f.Viewer.views.get(__f.App.pages[0].id);return !__f.App.pages[0].objs.some(x=>x.type==='field')&&!(__f.App.clean.gone||[]).length&&!!v.layers.fields?.querySelector('.pf[data-name="Text1"]');}));
  await p10.keyboard.press('Control+Shift+z');await p10.waitForTimeout(300);await p10.keyboard.press('Control+Shift+z');await p10.waitForTimeout(600);
  const dl16=await saveAnyway(p10);
  const f16=path.join(D7,'moved.pdf');await dl16.saveAs(f16);const F16=facts(f16),T16=(F16.fields||[]).filter(x=>x.name==='Text1');
  ok('saved, the moved field is in the file once, where it was moved to',T16.length===1&&T16[0].v==='Mine'&&T16[0].w.length===1&&Math.abs(T16[0].w[0].r[0]-(330+40/tb10.z))<1.5&&(F16.fields||[]).some(x=>x.name==='Text1_2'),(F16.fields||[]).map(x=>[x.name,x.v,x.w.map(w=>w.r)]));
  /* ----- Pages with images taken out keep their own content (the content-stream parser) ----- */
  for(const c of b.contexts()) await c.close().catch(()=>{});/* earlier sections are done: free the browser */
  const p11=await b.newPage({viewport:{width:1400,height:900}});
  p11.on('pageerror',e=>errs.push(e.message));
  await p11.route('**/pdf-lib.min.js',r=>r.fulfill({path:PL,contentType:'text/javascript'}));
  const e11=(f,a)=>p11.evaluate(f,a);
  await p11.goto('http://127.0.0.1:'+HP+'/index.html');await p11.waitForFunction(()=>window.__f);
  const [fc17]=await Promise.all([p11.waitForEvent('filechooser'),p11.click('#hmain .tile[data-act="open"]')]);
  await fc17.setFiles(path.join(D7,'images.pdf'));await p11.waitForFunction(()=>__f.App.pages.length===1&&!!__f.Viewer.views.get(__f.App.pages[0].id)?.canvas,null,{timeout:10000});
  const tk11=await e11(async()=>{const f=__f,p=f.App.pages[0],v=f.Viewer.views.get(p.id);
    await f.ImgEdit.at({v,p,x:180,y:260},true);await f.ImgEdit.at({v,p,x:412,y:427},true);
    const photo=p.objs.find(o=>o.type==='image'&&Math.abs(o.w-216)<1),rot=p.objs.find(o=>o.type==='image'&&o!==photo);
    if(photo&&rot){f.History.push('Move and delete');photo.x+=60;p.objs=p.objs.filter(o=>o!==rot);f.objsChanged(p);}
    const el=photo&&v.pg.querySelector(`.ob[data-oid="${photo.id}"]`);
    return {hid:p.hid?.length,n:p.objs.filter(o=>o.type==='image').length,photo:!!photo,rot:!!rot,moved:!!el?.classList.contains('moved'),z:el&&getComputedStyle(el).zIndex};});
  ok('both images taken out of the PDF',tk11.hid===2&&tk11.n===1&&tk11.photo&&tk11.rot,tk11);
  ok('a moved image comes to the front on screen (above the page content after it)',tk11.moved&&tk11.z==='9',tk11);
  {/* ZD1: a taken-out image in place comes to the front on its first move (drag), not at the drop; ZD2: a back text box being edited shows over the images; both put back as they were */
    const zd0=await e11(()=>{const f=__f,p=f.App.pages[0],v=f.Viewer.views.get(p.id),ph=p.objs.find(o=>o.type==='image'&&o.from);window.__zdn=f.History.undo.length;f.History.push('Back in place');ph.x-=60;f.objsChanged(p);
      const el=v.pg.querySelector(`.ob[data-oid="${ph.id}"]`),r=el.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2,z:getComputedStyle(el).zIndex,cls:el.className,id:ph.id,ox:ph.x};});
    await p11.click('#strip [data-tool="select"]').catch(()=>{});
    await p11.mouse.move(zd0.x,zd0.y);await p11.mouse.down();await p11.mouse.move(zd0.x+12,zd0.y+8,{steps:4});await p11.waitForTimeout(150);
    const zd1=await e11(id=>{const el=__f.Viewer.views.get(__f.App.pages[0].id).pg.querySelector(`.ob[data-oid="${id}"]`),o=__f.App.pages[0].objs.find(x=>x.id===id);return {z:getComputedStyle(el).zIndex,cls:el.className,x:o.x,y:o.y};},zd0.id);
    await p11.mouse.up();await p11.waitForTimeout(200);
    const zd1b=await e11(id=>{const f=__f,p=f.App.pages[0],o=p.objs.find(x=>x.id===id),el=__f.Viewer.views.get(__f.App.pages[0].id).pg.querySelector(`.ob[data-oid="${id}"]`);return {z:getComputedStyle(el).zIndex,moved:o.x};},zd0.id);
    ok('a taken-out image dragged from its place comes to the front on the first move (z 9 during the drag, as after the drop)',zd0.z==='5'&&/z-in/.test(zd0.cls)&&zd1.z==='9'&&zd1b.z==='9',[zd0,zd1,zd1b]);
    await e11(()=>{while(__f.History.undo.length>window.__zdn+1) __f.History.undoNow();});await p11.waitForTimeout(500);/* the drag undone: the photo is in its place again */
    const zd2=await e11(async id=>{const f=__f,p=f.App.pages[0],v=f.Viewer.views.get(p.id),ph=p.objs.find(o=>o.id===id);
      f.History.push('Back text');
      const t={id:'zd2t',type:'text',text:'Behind the photo',font:'sans',size:18,color:'#c00000',align:'left',lh:1.2,pad:2,auto:false,x:ph.x+20,y:ph.y+20,w:140,h:40,rot:0,z:'back'};
      p.objs.push(t);
      /* a front-zone object (a shape, as a moved picture is) over the box: the edited box must still be on top */
      p.objs.push({id:'zd2f',type:'shape',shape:'rect',stroke:'#1F5FD6',sw:2,fill:'#9DB8F0',x:t.x-5,y:t.y-5,w:t.w+10,h:t.h+10,rot:0});
      f.objsChanged(p);f.Sel.set(p.id,[t.id],{quiet:true});
      const pre=getComputedStyle(v.pg.querySelector(`.ob[data-oid="zd2t"]`)).zIndex;
      f.TextEdit.start(t,p);
      const el=v.pg.querySelector('.ob[data-oid="zd2t"]'),ta=el.querySelector('textarea'),r=ta.getBoundingClientRect(),hit=document.elementsFromPoint(r.left+r.width/2,r.top+r.height/2).find(e=>!e.closest('.so-box,#selo'));/* the selection box is Folio's own overlay: the first thing under it */
      const res={hit:hit===ta||ta.contains(hit),hn:hit&&(hit.tagName+'.'+hit.className+'#'+hit.id),fz:getComputedStyle(v.pg.querySelector('.ob[data-oid="zd2f"]')).zIndex,pre,z:getComputedStyle(el).zIndex,blend:getComputedStyle(el).mixBlendMode,imgz:getComputedStyle(v.pg.querySelector(`.ob[data-oid="${id}"]`)).zIndex};
      f.TextEdit.done();await new Promise(r=>setTimeout(r,100));
      res.post=getComputedStyle(v.pg.querySelector('.ob[data-oid="zd2t"]')).zIndex;
      p.objs=p.objs.filter(x=>x.id!=='zd2t'&&x.id!=='zd2f');f.objsChanged(p);
      return res;},zd0.id);
    ok('a text box sent to the back shows over the in-place image and over a front-zone object while it is edited (z 11, not multiplied, above the image at 5 and the front zone at 9, its textarea is what a click at its centre hits) and goes back to its zone after',zd2.pre==='3'&&zd2.z==='11'&&zd2.blend==='normal'&&zd2.imgz==='5'&&zd2.fz==='9'&&zd2.hit===true&&zd2.post==='3',zd2);
    await e11(()=>{while(__f.History.undo.length>window.__zdn) __f.History.undoNow();});/* back to the state before this block */
  }
  const [dl17]=await Promise.all([p11.waitForEvent('download',{timeout:30000}),p11.click('#top [data-act="save"]')]);
  const f17=path.join(D7,'imgs.pdf');await dl17.saveAs(f17);await p11.waitForTimeout(200);
  const t17=await e11(()=>[...document.querySelectorAll('.toast')].map(t=>t.textContent).join(' | '));
  const F17=facts(f17,{px:[[0,300,210,340,240],[0,80,200,125,240],[0,140,312,280,322],[0,402,417,422,437]]});
  ok('a page with images taken out keeps its own content: its text stays text',/A page with two images/.test(F17.text?.[0])&&/Caption printed over the photo/.test(F17.text?.[0])&&!/picture/.test(t17),[F17.text?.[0],t17]);
  const [nw17,old17,cap17,del17]=F17.px||[];
  ok('the moved photo is drawn where it went, in front of the page content (its caption, printed at the old place, now under it), and the deleted image is gone',nw17?.[0]<130&&old17?.[0]>240&&cap17?.[4]<200&&cap17?.[0]<130&&del17?.[0]>240&&F17.images===1,[F17.px,F17.images]);
  await e11(()=>{__f.History.undoNow();});await p11.waitForTimeout(300);
  const mv11=await e11(()=>{const f=__f,p=f.App.pages[0],photo=p.objs.find(o=>o.type==='image'&&Math.abs(o.w-216)<1);if(!photo) return null;f.History.push('Move');photo.x=380;photo.y=340;f.objsChanged(p);return p.objs.filter(o=>o.type==='image').length;});
  const [dl17b]=await Promise.all([p11.waitForEvent('download',{timeout:30000}),p11.click('#top [data-act="save"]')]);
  const f17b=path.join(D7,'imgs-front.pdf');await dl17b.saveAs(f17b);const F17b=facts(f17b,{px:[[0,407,422,417,432]]});
  ok('saved: a photo moved over an image the page draws after it stays in front (as on screen)',mv11===2&&F17b.px?.[0]?.[1]>150&&F17b.px?.[0]?.[2]<130,[mv11,F17b.px]);
  /* ----- One order in the file (v1.3.0): a page saved as a picture keeps a moved image above the content printed after it (S-zorder-10) ----- */
  await e11(()=>{__f.History.undoNow();});await p11.waitForTimeout(300);
  await e11(()=>{const f=__f,p=f.App.pages[0],photo=p.objs.find(o=>o.type==='image'&&Math.abs(o.w-216)<1);f.History.push('Nudge');photo.x+=2;f.objsChanged(p);f.PdfWriter.prototype.inPlace0=f.PdfWriter.prototype.inPlace;f.PdfWriter.prototype.inPlace=async function(){return null;};});
  const [dl17c]=await Promise.all([p11.waitForEvent('download',{timeout:30000}),p11.click('#top [data-act="save"]')]);
  await e11(()=>{__f.PdfWriter.prototype.inPlace=__f.PdfWriter.prototype.inPlace0;});
  const f17c=path.join(D7,'imgs-pic.pdf');await dl17c.saveAs(f17c);const F17c=facts(f17c,{px:[[0,140,312,280,322]]});
  ok('a page saved as a picture keeps a moved image over the content printed after it (the caption stays covered)',F17c.images>=2&&F17c.px?.[0]?.[4]<200&&F17c.px?.[0]?.[0]<130,[F17c.images,F17c.px]);
  /* The picture a page is saved as takes a redaction like any canvas, though paintPage's canvas keeps its gate (viewer.js gateCtx) */
  const rq17=await e11(async()=>{const f=__f,p=f.App.pages[0],S=1,pg=await f.App.sources.get(p.src).pdf.getPage(p.si+1),c0=await f.paintPage(pg,S,{p},p.hid,0),c=f.ungate(c0),x=c.getContext('2d'),at=()=>[...x.getImageData(100,80,1,1).data];
    const before=at();f.fillQuads(x,[[66,72,216,72,66,98,216,98]],S);const after=at(),over=!!c._over;c.width=0;if(c._over) c._over.width=0;return {before,after,over};});
  ok('a redaction is burned into the picture of a page that has images taken out (the picture is a plain canvas, as save.js makes it)',rq17.over&&rq17.after[0]<30&&rq17.after[1]<30,rq17);
  /* The OCR canvas follows the page's order: a moved image covers the text printed after it, and owns the words over it */
  const oc17=await e11(async()=>{const f=__f,p=f.App.pages[0],photo=p.objs.find(o=>o.type==='image'&&Math.abs(o.w-216)<1),r=await f.ocrCanvas(p,0.5),d=r.c.getContext('2d').getImageData(70,156,70,5).data;
    let mx=0;for(let i=0;i<d.length;i+=4) mx=Math.max(mx,(d[i]*299+d[i+1]*587+d[i+2]*114)/1000);
    const own=f.ocrOwn([{a:0,s:10,w:[['x',photo.x+photo.w/2-50,photo.y+photo.h/2,30,100]]}],r.imgs),ph=r.c.getContext('2d').getImageData(91,131,1,1).data;r.c.width=0;
    return {last:r.imgs[r.imgs.length-1]?.id===photo.id,mx,ph:[...ph],own:own[0]?.o===photo.id};});
  ok('the OCR canvas draws a moved taken-out image over the content printed after it, and the image owns the words over it',oc17.last&&oc17.mx<200&&oc17.ph[0]!==255&&oc17.own,oc17);
  /* The OCR canvas shows an applied redaction as black, so recognition can't read what's under it */
  const oc17r=await e11(async()=>{const f=__f,p=f.App.pages[0],rb={id:'rb17o',type:'redbox',x:80,y:60,w:100,h:40,rot:0};p.objs.push(rb);
    try{const r=await f.ocrCanvas(p,1),d=r.c.getContext('2d').getImageData(90,70,80,20).data;let mx=0;for(let i=0;i<d.length;i+=4) mx=Math.max(mx,d[i],d[i+1],d[i+2]);r.c.width=0;return {mx};}
    finally{p.objs.splice(p.objs.indexOf(rb),1);}});
  ok('the OCR canvas is black under an applied redaction box',oc17r.mx<5,oc17r);
  /* A copy of a taken-out image is an added image: no stale order from the original (S-zorder-12) */
  await e11(()=>{__f.History.undoNow();});await p11.waitForTimeout(300);
  const cp17=await e11(()=>{const f=__f,p=f.App.pages[0],photo=p.objs.find(o=>o.type==='image'&&Math.abs(o.w-216)<1);
    f.History.push('Back');photo.z='back';f.objsChanged(p);f.Sel.set(p.id,[photo.id]);f.duplicateSel();
    const c=p.objs[p.objs.length-1],el=c&&document.querySelector(`.ob[data-oid="${c.id}"]`);
    f.History.push('Away');photo.from.p='elsewhere';f.Pages.duplicate([p]);
    const q=f.App.pages[f.App.pages.indexOf(p)+1],o2=q.objs.find(o=>o.type==='image'&&Math.abs(o.w-216)<1);
    return {copy:!!c&&c!==photo,z:c&&c.z,from:!!c?.from,back:!!el?.classList.contains('z-back'),pgz:o2&&o2.z,pgfrom:!!o2?.from};});
  ok('Duplicate of a taken-out image sent back gives a plain copy, and so does copying a page whose image came from another page',cp17.copy&&cp17.z===undefined&&!cp17.from&&!cp17.back&&cp17.pgz===undefined&&!cp17.pgfrom,cp17);
  await e11(()=>{const f=__f,p=f.App.pages[0];for(const o of p.objs) if(o.from&&o.from.p==='elsewhere') o.from.p=p.id;});
  const [dl17d]=await Promise.all([p11.waitForEvent('download',{timeout:30000}),p11.click('#top [data-act="save"]')]);
  const f17d=path.join(D7,'imgs-copy.pdf');await dl17d.saveAs(f17d);const F17d=facts(f17d,{});
  ok('the copy of a taken-out image sent back is saved without a multiply blend',F17d.multiply===0,F17d.multiply);
  /* ----- The original text under text edits leaves the saved file ----- */
  for(const c of b.contexts()) await c.close().catch(()=>{});/* earlier sections are done: free the browser */
  const p12=await b.newPage({viewport:{width:1400,height:900}});
  p12.on('pageerror',e=>errs.push(e.message));
  await p12.route('**/pdf-lib.min.js',r=>r.fulfill({path:PL,contentType:'text/javascript'}));
  const e12=(f,a)=>p12.evaluate(f,a);
  await p12.goto('http://127.0.0.1:'+HP+'/index.html');await p12.waitForFunction(()=>window.__f);
  const [fc19]=await Promise.all([p12.waitForEvent('filechooser'),p12.click('#hmain .tile[data-act="open"]')]);
  await fc19.setFiles(path.join(D7,'test.pdf'));await p12.waitForFunction(()=>__f.App.pages.length===2);
  await e12(()=>{const f=__f,p=f.App.pages[0];f.History.push('Edit text');
    p.objs.unshift({id:'pt1',type:'patch',x:70,y:136,w:450,h:13,rot:0,rects:[[0,0,450,13,'#ffffff']],lines:['l1']},{id:'pt2',type:'patch',x:70,y:166,w:68,h:15,rot:0,rects:[[0,0,68,15,'#ffffff']],lines:['l3']});
    p.objs.push({id:'tx1',type:'text',text:'Sales rose sharply.',font:'sans',size:12,color:'#000000',align:'left',lh:1.2,pad:0,auto:true,x:72,y:136,w:200,h:15,rot:0,patch:'pt1'});
    f.objsChanged(p);});
  const [dl19]=await Promise.all([p12.waitForEvent('download',{timeout:30000}),p12.click('#top [data-act="save"]')]);
  const f19=path.join(D7,'edited.pdf');await dl19.saveAs(f19);await p12.waitForTimeout(200);
  const t19=await e12(()=>[...document.querySelectorAll('.toast')].map(t=>t.textContent).join(' | '));
  const F19=facts(f19,{find:['Revenue grew','Next quarter','Costs stayed'],px:[[0,142,169,200,179]]});
  ok('the original text under a text edit is gone from the saved file',!F19.found?.includes('Revenue grew')&&!F19.found?.includes('Next quarter')&&F19.found?.includes('Costs stayed')&&!/Revenue grew/.test(F19.text?.[0])&&/Sales rose sharply/.test(F19.text?.[0])&&!/stays in the file/.test(t19),[F19.found,F19.text?.[0],t19]);
  ok('the rest of a partly covered line keeps its place',/we plan to expand/.test(F19.text?.[0])&&!/Next quarter/.test(F19.text?.[0])&&F19.px?.[0]?.[0]<110&&/The quick brown fox/.test(F19.text?.[0]),[F19.text?.[0],F19.px]);
  /* ----- One order in the file (v1.3.0): the header and footer, the front zone, an Above watermark and a Behind watermark ----- */
  const pzo=await b.newPage({viewport:{width:1400,height:900}});
  pzo.on('pageerror',e=>errs.push(e.message));
  await pzo.route('**/pdf-lib.min.js',r=>r.fulfill({path:PL,contentType:'text/javascript'}));
  const ezo=(f,a)=>pzo.evaluate(f,a);
  await pzo.goto('http://127.0.0.1:'+HP+'/index.html');await pzo.waitForFunction(()=>window.__f);
  const [fczo]=await Promise.all([pzo.waitForEvent('filechooser'),pzo.click('#hmain .tile[data-act="open"]')]);
  await fczo.setFiles(path.join(D7,'test.pdf'));await pzo.waitForFunction(()=>__f.App.pages.length===2);
  const savezo=async nm=>{const [d]=await Promise.all([pzo.waitForEvent('download',{timeout:30000}),pzo.click('#top [data-act="save"]')]);const f=path.join(D7,nm);await d.saveAs(f);return f;};
  await ezo(async()=>{const f=__f,p=f.App.pages[0],c=document.createElement('canvas');c.width=20;c.height=20;c.getContext('2d').fillRect(0,0,20,20);
    const bl=await new Promise(r=>c.toBlob(r,'image/png')),a=f.Img.adopt(await f.Img.load(new File([bl],'k.png',{type:'image/png'})));
    f.History.push('Order');
    f.App.hf={top:{l:'',c:'',r:''},bot:{l:'',c:'FOOTERZ',r:''},size:10,font:'sans',color:'#ffff00',margin:36,pages:'',start:1,bates:{prefix:'',start:1,digits:6}};
    f.App.wm={kind:'text',text:'ABOVEWM',font:'sans',bold:true,size:0,color:'#C62828',opacity:0.5,rot:45,mode:'above',pages:''};
    p.objs.push({id:'bizo',type:'image',asset:a,x:200,y:715,w:212,h:70,rot:0});
    f.markDirty();f.objsChanged(p);});
  const Fzo=facts(await savezo('order-front.pdf'),{cs:1,px:[[0,250,742,360,760]]}),Czo=(Fzo.cs?.[0]||[]),ixzo=t=>Czo.findIndex(x=>x.includes(t));
  ok('an added image over the footer covers it, as on screen (the header and footer are written below the front zone)',Fzo.px?.[0]?.[4]<40&&ixzo('1 1 0 rg')>=0&&ixzo('1 1 0 rg')<ixzo(' Do'),[Fzo.px,Czo.length,ixzo('1 1 0 rg'),ixzo(' Do')]);
  ok('an Above watermark is written after the front zone and the footer',ixzo('/Watermark')>ixzo(' Do')&&ixzo(' Do')>=0&&ixzo('/Watermark')>ixzo('1 1 0 rg')&&ixzo('1 1 0 rg')>=0,[ixzo('/Watermark'),ixzo(' Do'),ixzo('1 1 0 rg')]);
  await ezo(()=>{const f=__f,p=f.App.pages[0];f.History.push('Order 2');f.App.hf=null;p.objs=[{id:'bszo',type:'shape',shape:'rect',x:60,y:108,w:290,h:44,rot:0,fill:'#0000FF',z:'back'}];
    f.App.wm={kind:'text',text:'BEHINDWM',font:'sans',bold:true,size:0,color:'#C62828',opacity:0.5,rot:45,mode:'behind',pages:''};f.markDirty();f.objsChanged(p);});
  const Fzob=facts(await savezo('order-back.pdf'),{cs:1}),Azo=(Fzob.cs?.[0]||[]).join('\n');
  ok('a Behind watermark is written before the objects sent to the back, which are multiplied; no multiply leaks into the watermark',Azo.indexOf('/Watermark')>=0&&Azo.indexOf('/Watermark')<Azo.indexOf('0 0 1 rg')&&Fzob.multiply>=2,[Azo.indexOf('/Watermark'),Azo.indexOf('0 0 1 rg'),Fzob.multiply]);
  /* ----- One order in the file (v1.3.0): the back zone goes inside the content, under the image taken out in place (the content walk) ----- */
  let cwN=0;
  const cwSave=async(file,arg,after)=>{
    const pg=await b.newPage({viewport:{width:1400,height:900}});
    pg.on('pageerror',e=>errs.push(e.message));
    await pg.route('**/pdf-lib.min.js',r=>r.fulfill({path:PL,contentType:'text/javascript'}));
    await pg.goto('http://127.0.0.1:'+HP+'/index.html');await pg.waitForFunction(()=>window.__f);
    const [fc]=await Promise.all([pg.waitForEvent('filechooser'),pg.click('#hmain .tile[data-act="open"]')]);
    await fc.setFiles(path.join(D7,file));await pg.waitForFunction(()=>__f.App.pages.length>=1&&!!__f.Viewer.views.get(__f.App.pages[0].id)?.canvas,null,{timeout:15000});
    const info=await pg.evaluate(async a=>{const f=__f,p=f.App.pages[0],v=f.Viewer.views.get(p.id);
      for(const [x,y] of a.pts||[]) await f.ImgEdit.at({v,p,x,y},true);
      f.History.push('Prepare');
      for(const s of a.back||[]) p.objs.push({id:s.id,type:'shape',shape:'rect',x:s.x,y:s.y,w:s.w,h:s.h,rot:0,fill:'#0000FF',z:'back'});
      for(const m of a.marks||[]) p.objs.push({id:m.id,type:'redact',x:m.x,y:m.y,w:m.w,h:m.h,rot:0});
      f.objsChanged(p);
      return {hid:p.hid?.length||0,backs:p.objs.filter(o=>o.z==='back').length};},arg);
    if(after) await after(pg);
    const shot=arg.cmp?await scShot(pg,path.join(D7,'cwshot'+(cwN+1)+'.png')):null;
    const [d]=await Promise.all([pg.waitForEvent('download',{timeout:30000}),pg.click('#top [data-act="save"]')]);
    const out=path.join(D7,'cw'+(++cwN)+'-'+file);await d.saveAs(out);await pg.close({runBeforeUnload:false}).catch(()=>{});
    return {out,info,shot};
  };
  const cwApply=async pg=>{await pg.evaluate(()=>{__f.Redact.apply();});await pg.waitForSelector('.dlg footer .btn.danger');await pg.click('.dlg footer .btn.danger');
    await pg.waitForFunction(()=>__f.App.pages[0].objs.some(o=>o.type==='redbox'),null,{timeout:20000});await pg.waitForTimeout(500);};
  const cwBack={pts:[[180,260]],back:[{id:'cwb1',x:80,y:300,w:320,h:70}]};
  const cwPx=[[0,150,300,250,306],[0,150,340,250,360],[0,84,311,280,325]];/* the photo above the caption, below the photo (the back object only), the white caption over the photo */
  for(const nm of ['images.pdf','clipown.pdf','clipouter.pdf','clipsmask.pdf','clipmargin.pdf','clippath.pdf','clipclosed.pdf','layered.pdf']){
    const r=await cwSave(nm,cwBack),F=facts(r.out,{cs:1,px:cwPx}),C=(F.cs?.[0]||[]),all=C.join('\n'),[A,B,Cp]=F.px||[];
    ok('an object sent back goes under the photo taken out in place, and over the page\u2019s own white (' + nm + '): the photo shows over it, the object shows past the photo, and the caption stays on top',
      r.info.hid===1&&A?.[2]>35&&A?.[2]<90&&B?.[1]<60&&B?.[3]>200&&Cp?.[4]>235,[r.info,F.px]);
    ok('the back zone is one block inside the page\u2019s own content stream, opened with a reset graphic state (' + nm + ')',C.length===1&&all.includes(' gs\n1 w 0 J 0 j 10 M [] 0 d 0 Tc 0 Tw 100 Tz 0 TL 0 Ts 0 Tr\n')&&all.indexOf('0 0 1 rg')>=0&&all.indexOf('0 0 1 rg')<all.indexOf(' Do')&&F.resetgs>=1&&F.multiply>=1,[C.length,all.indexOf('0 0 1 rg'),all.indexOf(' Do'),F.resetgs,F.multiply]);
  }
  /* the block's inverse is exact: a full-page image's scale is undone (a back object in the far corner lands where the screen has it) */
  {const r=await cwSave('bigbg.pdf',{pts:[[180,260]],back:[{id:'cwbg1',x:500,y:20,w:90,h:70}]}),F=facts(r.out,{px:[[0,560,30,585,70]]}),Z=F.px?.[0];
   ok('a back object in the far corner after a full-page image’s own scale lands where it was drawn, multiplied over the green (the inverse is written exactly)',r.info.hid===1&&Z?.[1]<10&&Z?.[2]<10&&Z?.[3]<80,[r.info,F.px]);}
  /* the page's own unbalanced q and Q don't reach what Folio writes: the stream is balanced and the mark still black */
  for(const [lab,file] of [['a stray Q','stray.pdf'],['two q’s never closed','excess.pdf']]){
    const r=await cwSave(file,{pts:[[180,260]],marks:[{id:'cwmb1',x:90,y:112,w:120,h:70}]},cwApply),F=facts(r.out,{cs:1,px:[[0,100,120,200,170]]}),C=(F.cs?.[0]||[]).join(String.fromCharCode(10));
    const nq=(C.match(/(^|\s)q(?=\s|$)/g)||[]).length,nQ=(C.match(/(^|\s)Q(?=\s|$)/g)||[]).length;let dp=0,neg=false;for(const m of C.matchAll(/(^|\s)(q|Q)(?=\s|$)/g)){dp+=m[2]==='q'?1:-1;if(dp<0) neg=true;}
    ok('the page’s own content with '+lab+', a photo taken out and a mark applied: the saved stream is balanced and the mark is black',r.info.hid===1&&nq===nQ&&!neg&&F.px?.[0]?.[4]<30,[r.info,nq,nQ,neg,F.px]);
  }
  /* a stray Q right where the back block goes (the block is put in front of that Q): the Q is still dropped, the stream balanced */
  {const r=await cwSave('strayfirst.pdf',{pts:[[180,260]],back:[{id:'cwsb1',x:100,y:260,w:60,h:40}],marks:[{id:'cwsm1',x:200,y:280,w:60,h:30}]},cwApply),F=facts(r.out,{cs:1,px:[[0,110,270,150,290]]}),C=(F.cs?.[0]||[]).join(String.fromCharCode(10));
   let dp=0,neg=false,nq=0;for(const m of C.matchAll(/(^|\s)(q|Q)(?=\s|$)/g)){dp+=m[2]==='q'?1:-1;nq+=m[2]==='q'?1:0;if(dp<0) neg=true;}
   ok('a stray Q at the back block’s own insertion point is dropped too: the stream is balanced and the back object shows',r.info.hid===1&&dp===0&&!neg&&nq>0&&F.px?.[0]?.[3]>200&&F.px?.[0]?.[1]<60,[r.info,dp,neg,F.px]);}
  /* an object sent back, then Apply redactions: a mark wholly over one image takes it out while the photo stays in place and the back object stays under it; the touching back object goes */
  const cwR1=await cwSave('images.pdf',{pts:[[180,260],[412,427]],back:[{id:'cwb1',x:80,y:300,w:200,h:40},{id:'cwb2',x:300,y:400,w:100,h:40}],marks:[{id:'cwm1',x:330,y:350,w:170,h:150}]},cwApply);
  const cwF1=facts(cwR1.out,{cs:1,find:['Caption printed'],px:[[0,150,300,250,306],[0,150,332,250,338],[0,350,370,470,480]]}),cwA1=(cwF1.cs?.[0]||[]).join('\n');
  ok('a back object touching an applied redaction is deleted, one that does not stays under the photo kept in place, and nothing shows inside the mark',cwR1.info.hid===2&&cwA1.split('0 0 1 rg').length===2&&cwF1.px?.[0]?.[2]>35&&cwF1.px?.[0]?.[2]<90&&cwF1.px?.[1]?.[1]<60&&cwF1.px?.[1]?.[3]>200&&cwF1.px?.[2]?.[4]<30,[cwR1.info,cwA1.split('0 0 1 rg').length,cwF1.px]);
  /* the page Folio redacted, opened again with an object sent back: the redaction's clip doesn't swallow it */
  const cwR2=await cwSave(path.basename(cwR1.out),cwBack);
  const cwF2=facts(cwR2.out,{px:[[0,150,300,250,306],[0,150,340,250,360],[0,84,311,280,325],[0,350,370,470,480]]});
  ok('a file Folio redacted earlier, opened again: an object sent back still shows (under the photo, over the white), and the mark is still black',cwR2.info.hid===1&&cwF2.px?.[0]?.[2]>35&&cwF2.px?.[0]?.[2]<90&&cwF2.px?.[1]?.[1]<60&&cwF2.px?.[1]?.[3]>200&&cwF2.px?.[3]?.[4]<30,[cwR2.info,cwF2.px]);
  /* a page saved as a picture (an image partly under a mark can't be cut out): the touching back object is deleted, the other one stays, nothing shows inside the mark */
  const cwR3=await cwSave('images.pdf',{back:[{id:'cwb1',x:200,y:300,w:100,h:40},{id:'cwb2',x:80,y:600,w:200,h:40}],marks:[{id:'cwm1',x:150,y:250,w:300,h:150}]},cwApply);
  const cwF3=facts(cwR3.out,{cs:1,px:[[0,150,610,250,630],[0,200,300,400,380]]});
  ok('a page saved as a picture: a back object touching the mark is deleted, one away from it stays, and the mark is black',(cwF3.cs?.[0]||[]).join('\n').split('0 0 1 rg').length===2&&cwF3.px?.[0]?.[1]<60&&cwF3.px?.[0]?.[3]>200&&cwF3.px?.[1]?.[4]<30&&cwF3.images>=1,[cwF3.px,cwF3.images]);
  /* S-redact-2 end to end: an image taken out (so the picture's canvas is gated) and a mark partly over another image (so the page is saved as a picture): the burn reaches the picture's own pixels, read from the file's /Image, not from a render that also has the vector box */
  {const r=await cwSave('images.pdf',{pts:[[412,427]],marks:[{id:'cwpm1',x:150,y:250,w:300,h:150}]},cwApply),F=facts(r.out,{pic:[[0,160,260,440,390]]}),M=F.pic?.[0];
   ok('a page with an image taken out, saved as a picture because of a mark: the picture in the file is black inside the mark (the burn is not dropped by the gate)',r.info.hid===1&&!!M&&M[0]<30&&M[1]<30&&M[2]<30,[r.info,F.pic,F.images]);}
  /* S-redact-3: an image wholly under an applied mark, none taken out: its pixels leave the file, not only its Do */
  {const r=await cwSave('images.pdf',{marks:[{id:'cwim1',x:330,y:350,w:170,h:150}]},cwApply),F=facts(r.out,{px:[[0,350,370,470,480]]}),F0=facts(path.join(D7,'images.pdf'));
   ok('an image wholly under an applied mark, with none taken out, is gone from the saved file (one image stream fewer) and the mark is black',r.info.hid===0&&F0.images>=2&&F.images===F0.images-1&&F.px?.[0]?.[4]<30,[r.info,F0.images,F.images,F.px]);}
  /* v1.3.2 review R1: the Eraser's scan (CrInk.load) must not clean up the shared page: Edit image still reads the page's images afterwards */
  {const pgR1=await b.newPage({viewport:{width:1400,height:900}});pgR1.on('pageerror',e=>errs.push(e.message));
   await pgR1.route('**/pdf-lib.min.js',r=>r.fulfill({path:PL,contentType:'text/javascript'}));
   await pgR1.goto('http://127.0.0.1:'+HP+'/index.html');await pgR1.waitForFunction(()=>window.__f);
   const [fcR1]=await Promise.all([pgR1.waitForEvent('filechooser'),pgR1.click('#hmain .tile[data-act="open"]')]);
   await fcR1.setFiles(path.join(D7,'images.pdf'));await pgR1.waitForFunction(()=>__f.App.pages.length>=1&&!!__f.Viewer.views.get(__f.App.pages[0].id)?.canvas,null,{timeout:15000});
   const r1=await pgR1.evaluate(async()=>{const f=__f,fi=__fi,p=f.App.pages[0],m=await f.ImgModel.get(p),g=m?.imgs?.[0];if(!g) return {noImage:true};
     await f.CrInk.load(p);
     return Promise.race([fi.ImgOut.pdfFile(p,g,m).then(x=>!!x&&x.blob.size>0),new Promise(r=>setTimeout(()=>r('timeout'),2500))]);});
   ok('CE15: after the Eraser scanned the page, the page’s images can still be read (Edit image, Copy image)',r1===true,r1);
   await pgR1.close({runBeforeUnload:false}).catch(()=>{});}
  /* S-redact-7: an image partly under an applied mark can't be taken out, copied or downloaded: the menu, the toast and the shared functions refuse, and the saved file has no unredacted copy */
  {let g7=null;
   const r=await cwSave('images.pdf',{marks:[{id:'cwrm7',x:150,y:250,w:300,h:150}]},async pg=>{
     await cwApply(pg);
     g7=await pg.evaluate(async()=>{
       const f=__f,fi=__fi,p=f.App.pages[0],v=f.Viewer.views.get(p.id),m=await f.ImgModel.get(p),hit={v,p,x:180,y:260},g=fi.imgAt(m,hit,p),o={g:!!g};
       const labels=h=>{const L=[];fi.Hooks.pageMenu(L,h);return L.map(x=>x.label).filter(Boolean);};
       const tx=()=>[...document.querySelectorAll('.toast')].map(t=>t.textContent).join('|');
       o.menu=labels(hit);
       {const L=[];fi.Hooks.pageMenu(L,hit);o.sepOk=L.length>2&&L[0]!=='-'&&L[L.length-1]!=='-'&&!L.some((x,i)=>x==='-'&&L[i-1]==='-');}
       const xs=g.q.filter((_,i)=>i%2===0),ys=g.q.filter((_,i)=>i%2===1),out={v,p,x:Math.max(...xs)-2,y:Math.min(...ys)+2};
       o.outIn=fi.imgAt(m,out,p)===g;o.menuOut=o.outIn?labels(out):null;
       o.take=await f.ImgEdit.take(p,g,m);o.hid=(p.hid||[]).length;o.toast=tx();
       o.pdf=await fi.ImgOut.pdfFile(p,g,m);
       const free=f.App.pages[0].objs.filter(x=>x.type==='image').length;o.imgs=free;
       return o;});
   });
   const F=facts(r.out,{pic:[[0,160,260,440,390]]}),F0=facts(path.join(D7,'images.pdf')),M=F.pic?.[0];
   ok('a redacted image: Edit this image, Copy image and Download image are left out of the page menu, taking it out refuses with a toast, and the shared download function refuses',g7?.g&&g7.menu.length>0&&!g7.menu.some(x=>/Edit this image|Copy image|Download image/.test(x))&&g7.outIn&&!g7.menuOut.some(x=>/Edit this image|Copy image|Download image/.test(x))&&g7.hid===0&&/That image was redacted/.test(g7.toast)&&g7.pdf===null,[g7]);
   ok('a redacted image: the page menu has no two separators in a row and none at either end',g7?.sepOk===true,g7?.sepOk);
   ok('after those refusals the saved page is a picture black inside the mark, not the image with its pixels',r.info.hid===0&&!!M&&M[0]<30&&M[1]<30&&M[2]<30&&F.images<F0.images,[r.info,F.pic,F.images,F0.images]);}
  /* an image taken out, then replaced by another picture (a new asset): the original's stream leaves the file with its name (the prune is by dropped names) */
  {const F0=facts(path.join(D7,'images.pdf')),r=await cwSave('images.pdf',{pts:[[180,260]]},async pg=>{await pg.evaluate(()=>{const f=__f,p=f.App.pages[0],o=p.objs.find(x=>x.type==='image'&&x.from),a=f.App.assets.get(o.asset),b={...a,id:'a_cwrep',hash:undefined};f.History.push('Replace');f.App.assets.set(b.id,b);o.asset=b.id;f.objsChanged(p);});}),F=facts(r.out,{});
   ok('an image taken out and replaced by another picture: the original is gone from the saved file (the replacement takes its place, one stream for the two)',r.info.hid===1&&F.images===F0.images,[r.info,F0.images,F.images]);}
  /* two overlapping images taken out, in either order, keep the order of the page's content */
  for(const [lab,pts] of [['the first image first',[[100,310],[350,200]]],['the second image first',[[350,200],[100,310]]]]){
    const r=await cwSave('overlap.pdf',{pts}),F=facts(r.out,{px:[[0,220,220,270,260],[0,80,300,120,320]]});
    ok('two overlapping images taken out in place ('+lab+') keep the content order: the second still covers the first',r.info.hid===2&&F.px?.[0]?.[2]>150&&F.px?.[0]?.[1]<100&&F.px?.[1]?.[1]>150&&F.px?.[1]?.[2]<100,[r.info,F.px]);
  }
  /* ----- Screen against file (v1.3.0): the page as the screen shows it and as pdfium draws the saved file, the mean colour of boxes (points) ----- */
  const scShot=async(pg,file)=>{
    await pg.keyboard.press('Control+0');
    await pg.addStyleTag({content:'#selo,.ly-find,.ly-ocr{visibility:hidden!important}'});
    await pg.evaluate(()=>{document.querySelector('#pages>.pw').scrollIntoView({block:'start'});});
    await pg.waitForTimeout(900);
    await (await pg.$('#pages>.pw')).screenshot({path:file});
    if(process.env.SHOTS){fs.mkdirSync(SHOTS_DIR,{recursive:true});fs.copyFileSync(file,path.join(SHOTS_DIR,'screen-'+path.basename(file)));}
    return file;
  };
  const scRun=async(file,arg,after,boxes)=>{
    const r=await cwSave(file,{...arg,cmp:1},after);
    const F=facts(r.out,{cmp:{png:r.shot,boxes}}),C=F.cmp||[];
    return {r,F,C,max:Math.max(0,...C.map(([a,c])=>Math.max(...a.map((v,i)=>Math.abs(v-c[i])))))};
  };
  const scOk=(lab,o,extra)=>ok(lab+': the screen and the saved file agree (box colours within 45)',o.C.length>0&&o.max<45&&(extra===undefined||extra),[o.max,o.C,extra]);
  for(const nm of ['images.pdf','clipown.pdf','clipouter.pdf','clipsmask.pdf']){
    /* the caption box is left out for clipsmask: the PDF.js stand-in and pdfium treat the soft mask still in force over the caption differently */
    const o=await scRun(nm,cwBack,null,[[150,300,250,306],[150,340,250,360],...(nm==='clipsmask.pdf'?[]:[[84,311,280,325]])]);
    scOk('an object sent back behind the photo taken out in place, text printed on the photo ('+nm+')',o);
  }
  for(const [lab,pts] of [['the first image first',[[100,310],[350,200]]],['the second image first',[[350,200],[100,310]]]]){
    const o=await scRun('overlap.pdf',{pts},null,[[220,220,270,260],[80,300,120,320]]);
    scOk('two overlapping images taken out in place ('+lab+')',o);
  }
  {/* the known difference (status.md): content the PDF paints between two images left in place is on the over canvas, so on screen it is above both; the file keeps it between them (the second image covers it) */
    const o=await scRun('between.pdf',{pts:[[100,310],[350,200]]},null,[[225,238,255,266],[80,205,120,225],[350,170,400,200]]),[kz,ka,kb]=o.C;
    ok('the known difference: a fill between two images taken out in place shows above both on screen and under the second image in the saved file; the parts outside the overlap agree',
      o.C.length===3&&kz[0][2]>150&&kz[0][0]<100&&kz[1][1]>150&&kz[1][2]<100&&kz[1][0]<100&&ka[0][0]>150&&ka[1][0]>150&&kb[0][1]>150&&kb[1][1]>150,[o.C]);
  }
  {/* an older document (images taken out without from.n): the order is the list's until ImgModel loads, then the content's */
    let d3a=null;
    await cwSave('overlap.pdf',{pts:[[100,310],[350,200]]},async pg=>{d3a=await pg.evaluate(async()=>{const f=__f,p=f.App.pages[0],v=f.Viewer.views.get(p.id),im=p.objs.filter(o=>o.type==='image'&&o.from);
      const dom=()=>[...v.layer('objs').children].filter(e=>im.some(o=>o.id===e.dataset.oid)).map(e=>e.dataset.oid);
      const want=im.slice().sort((a,b)=>a.from.n-b.from.n).map(o=>o.id),list=im.map(o=>o.id);
      for(const o of im) delete o.from.n;
      f.ImgModel.cache.clear();f.objsChanged(p);const before=dom();
      await f.ImgModel.get(p);const after=dom();
      return {list,want,before,after};});});
    ok('an older document’s taken-out images, which have no stored content order, take the content’s order on screen once the page’s images load',
      d3a&&d3a.want.join()!==d3a.list.join()&&d3a.before.join()===d3a.list.join()&&d3a.after.join()===d3a.want.join(),d3a);
  }
  {/* ZH2: a page with one in-place image and no from.n has no order to load: syncObjs starts no load for it */
    let d3c=null;
    await cwSave('overlap.pdf',{pts:[[100,310],[350,200]]},async pg=>{d3c=await pg.evaluate(async()=>{const f=__f,p=f.App.pages[0],im=p.objs.filter(o=>o.type==='image'&&o.from);
      p.objs=p.objs.filter(o=>!(o.type==='image'&&o.from)||o===im[0]);
      for(const o of im) delete o.from.n;
      f.ImgModel.cache.clear();f.ImgModel.busy.clear();f.ImgModel.failed?.clear();let gets=0;const g0=f.ImgModel.get;f.ImgModel.get=function(q){gets++;return g0.call(this,q);};
      f.objsChanged(p);await new Promise(r=>setTimeout(r,500));f.ImgModel.get=g0;return {n:im.length,gets};});});
    ok('a page with a single in-place image and no stored content order starts no load of its images (the order can’t change)',d3c&&d3c.n>=2&&d3c.gets===0,d3c);
  }
  {/* ZD3: an older document shows the content's order on screen by itself (syncObjs starts the load), without Edit or a save */
    let d3b=null;
    await cwSave('overlap.pdf',{pts:[[100,310],[350,200]]},async pg=>{d3b=await pg.evaluate(async()=>{const f=__f,p=f.App.pages[0],v=f.Viewer.views.get(p.id),im=p.objs.filter(o=>o.type==='image'&&o.from);
      const dom=()=>[...v.layer('objs').children].filter(e=>im.some(o=>o.id===e.dataset.oid)).map(e=>e.dataset.oid);
      const want=im.slice().sort((a,b)=>a.from.n-b.from.n).map(o=>o.id),list=im.map(o=>o.id);
      for(const o of im) delete o.from.n;
      f.ImgModel.cache.clear();f.ImgModel.busy.clear();f.ImgModel.failed?.clear();let gets=0;const g0=f.ImgModel.get;f.ImgModel.get=function(q){gets++;return g0.call(this,q);};f.objsChanged(p);const before=dom(),bySync=gets;
      for(let i=0;i<60&&dom().join()!==want.join();i++) await new Promise(r=>setTimeout(r,100));
      f.ImgModel.get=g0;return {list,want,before,after:dom(),bySync};});});
    ok('an older document’s taken-out images take the content’s order on screen on their own, with no Edit group and no save',
      d3b&&d3b.bySync>=1&&d3b.want.join()!==d3b.list.join()&&d3b.before.join()===d3b.list.join()&&d3b.after.join()===d3b.want.join(),d3b);
  }
  {/* ZD4: a save loads the page's images only for objects without a stored content order */
    let d4=null;
    await cwSave('overlap.pdf',{pts:[[100,310],[350,200]]},async pg=>{d4=await pg.evaluate(async()=>{const f=__f,p=f.App.pages[0],im=p.objs.filter(o=>o.type==='image'&&o.from),zones=()=>f.PdfWriter.prototype.zones.call({},null,p,null);
      const ids=Z=>Z.inPlace.filter(o=>o.from).map(o=>o.id),want=im.slice().sort((a,b)=>a.from.n-b.from.n).map(o=>o.id);
      let gets=0;const g0=f.ImgModel.get;f.ImgModel.get=function(q){gets++;return g0.call(this,q);};
      f.ImgModel.cache.clear();f.ImgModel.busy.clear();
      const z1=ids(await zones()),withN={gets,cached:f.ImgModel.cache.size,order:z1};
      for(const o of im) delete o.from.n;
      const z2=ids(await zones());
      f.ImgModel.get=g0;
      return {want,withN,stripped:{gets,order:z2}};});});
    ok('a save loads no page images when every taken-out image carries its content order, and still gets the order right when one does not',
      d4&&d4.withN.gets===0&&d4.withN.cached===0&&d4.withN.order.join()===d4.want.join()&&d4.stripped.gets===1&&d4.stripped.order.join()===d4.want.join(),d4);
  }
  {/* an object between two moved images: list order is the order on screen and in the file */
    const o=await scRun('overlap.pdf',{pts:[[100,310],[350,200]]},async pg=>{await pg.evaluate(()=>{const f=__f,p=f.App.pages[0],im=p.objs.filter(o=>o.type==='image'&&o.from);f.History.push('Between');for(const i of im) i.x+=1;
      p.objs.splice(p.objs.indexOf(im[1]),0,{id:'scmid',type:'shape',shape:'rect',x:150,y:215,w:150,h:115,rot:0,fill:'#00C800'});f.objsChanged(p);});},[[225,225,265,255],[80,300,120,320],[160,300,200,325]]);
    scOk('an object between two moved images',o);
  }
  {/* a page saved as a picture, a moved image over the content printed after it */
    const o=await scRun('images.pdf',{pts:[[180,260]]},async pg=>{await pg.evaluate(()=>{const f=__f,p=f.App.pages[0],ph=p.objs.find(o=>o.type==='image'&&Math.abs(o.w-216)<1);f.History.push('Nudge');ph.x+=2;f.objsChanged(p);f.PdfWriter.prototype.inPlace=async function(){return null;};});},[[140,312,280,322],[84,311,280,325]]);
    scOk('a page saved as a picture with a moved image over later content',o);
  }
  {/* the header and footer, a front object over it, and an Above watermark */
    const o=await scRun('test.pdf',{},async pg=>{await pg.evaluate(async()=>{const f=__f,p=f.App.pages[0],c=document.createElement('canvas');c.width=20;c.height=20;c.getContext('2d').fillRect(0,0,20,20);
      const bl=await new Promise(r=>c.toBlob(r,'image/png')),a=f.Img.adopt(await f.Img.load(new File([bl],'k.png',{type:'image/png'})));f.History.push('Order');
      f.App.hf={top:{l:'',c:'',r:''},bot:{l:'',c:'FOOTERZ',r:''},size:10,font:'sans',color:'#ff0000',margin:36,pages:'',start:1,bates:{prefix:'',start:1,digits:6}};
      f.App.wm={kind:'text',text:'ABOVEWM',font:'sans',bold:true,size:0,color:'#C62828',opacity:0.5,rot:45,mode:'above',pages:''};
      p.objs.push({id:'scimg',type:'image',asset:a,x:200,y:715,w:212,h:70,rot:0});f.markDirty();f.objsChanged(p);f.HF.all();f.WM.all();});},[[250,742,360,760],[260,380,340,430],[60,60,100,100]]);
    scOk('an object over the footer and an Above watermark',o);
  }
  {/* v1.2.3: pen drawings, plain and turned (the page-anchored SVG on screen against the Ink appearance in the file) */
    const o=await scRun('test.pdf',{},async pg=>{await pg.evaluate(()=>{const f=__f,p=f.App.pages[0];f.History.push('Pen drawings');
      const mk=(id,color,rot,pts)=>{const d={id,type:'ink',color,sw:10,paths:[],x:0,y:0,w:1,h:1,rot,ann:{by:'T',at:1,txt:''}};p.objs.push(d);f.setInk(d,[pts]);d.rot=rot;};
      mk('scpen1','#00A000',0,[100,450,300,450]);mk('scpen2','#8000C0',30,[400,480,400,600]);f.markDirty();f.objsChanged(p);});},[[180,447,220,453],[377,572,383,578],[397,577,403,583],[497,297,503,303]]);
    /* the turned box (the point 40 pt below the centre, turned 30 degrees) must show the purple on screen and in the file; the control box, where the unturned stroke would be, is blank in both */
    const scT=o.C.length===4&&o.C[1][0][0]<=173&&o.C[1][0][1]<=45&&o.C[1][0][2]>=147&&o.C[2][0].every(v=>v>=230)&&o.C[1][1][0]<=173&&o.C[1][1][2]>=147&&o.C[2][1].every(v=>v>=230);
    scOk('a plain and a turned pen drawing',o,scT);
  }
  {/* a Behind watermark under a back object */
    const o=await scRun('test.pdf',{},async pg=>{await pg.evaluate(()=>{const f=__f,p=f.App.pages[0];f.History.push('Order 2');p.objs.push({id:'scbk',type:'shape',shape:'rect',x:60,y:108,w:290,h:44,rot:0,fill:'#0000FF',z:'back'});
      f.App.wm={kind:'text',text:'BEHINDWM',font:'sans',bold:true,size:0,color:'#C62828',opacity:0.5,rot:45,mode:'behind',pages:''};f.markDirty();f.objsChanged(p);f.WM.all();});},[[60,108,350,152],[260,380,340,430]]);
    scOk('a Behind watermark and an object sent to the back',o);
  }
  {/* an object sent back, then Apply redactions: in place, and as a picture */
    const o1=await scRun('images.pdf',{pts:[[180,260],[412,427]],back:[{id:'cwb1',x:80,y:300,w:200,h:40},{id:'cwb2',x:300,y:400,w:100,h:40}],marks:[{id:'cwm1',x:330,y:350,w:170,h:150}]},cwApply,[[150,300,250,306],[150,332,250,338],[350,370,470,480]]);
    scOk('an object sent back, then Apply redactions (in place)',o1);
    const o2=await scRun('images.pdf',{back:[{id:'cwb1',x:200,y:300,w:100,h:40},{id:'cwb2',x:80,y:600,w:200,h:40}],marks:[{id:'cwm1',x:150,y:250,w:300,h:150}]},cwApply,[[150,610,250,630],[200,300,400,380]]);
    scOk('an object sent back, then Apply redactions (saved as a picture)',o2);
  }
  {/* clicking: a back object that no image covers is selected; where an in-place image covers it, the image is */
    let pick={};
    await cwSave('images.pdf',cwBack,async pg=>{
      const at=async(x,y)=>{await pg.evaluate(()=>{__f.Sel.set(null,[]);});await pg.waitForTimeout(150);const c=await pg.evaluate(([x,y])=>{const f=__f,p=f.App.pages[0],r=f.Viewer.views.get(p.id).wrap.getBoundingClientRect(),z=f.App.z;return [r.left+x*z,r.top+y*z];},[x,y]);
        await pg.mouse.click(c[0],c[1]);await pg.waitForTimeout(250);return pg.evaluate(()=>{const f=__f,o=f.Sel.objs()[0];return o&&(o.id==='cwb1'?'back':o.type+(o.from?'-from':''));});};
      await pg.evaluate(()=>{__f.setTool('select');__f.Sel.set(null,[]);});
      pick.free=await at(100,350);pick.over=await at(200,312);
      pick.dbg=await pg.evaluate(()=>{const f=__f,p=f.App.pages[0],v=f.Viewer.views.get(p.id),r=v.wrap.getBoundingClientRect(),z=f.App.z;return {els:document.elementsFromPoint(r.left+200*z,r.top+312*z).slice(0,6).map(e=>e.className+'/'+getComputedStyle(e).zIndex),layers:[...v.pg.children].map(e=>e.className+'/'+getComputedStyle(e).zIndex+'/'+e.children.length),objs:p.objs.map(o=>o.id+':'+o.type+':'+(o.z||'')+':'+[...(v.omap.get(o.id)?.classList||[])].join('.')),hid:p.hid?.length,over:!!v.pg.querySelector('.ly-over canvas')};});
      if(process.env.SHOTS){/* a back object and a front object around the photo kept in place (screenshots, a very wide window too) */
        await pg.evaluate(()=>{const f=__f,p=f.App.pages[0];f.Sel.set(null,[]);f.History.push('Front');p.objs.push({id:'scfr',type:'shape',shape:'rect',x:200,y:250,w:150,h:90,rot:0,fill:'#00C800',opacity:0.8});f.objsChanged(p);});
        await pg.waitForTimeout(600);await SHOT(pg,'shot-stacking.png');await pg.setViewportSize({width:2600,height:900});await pg.waitForTimeout(900);await SHOT(pg,'shot-stacking-wide.png');}
    });
    ok('Select: a back-zone object not under an image is selected; where an in-place image covers it, the image is',pick.free==='back'&&pick.over==='image-from',pick);
  }
  /* ----- Arrange (v1.3.0): one order per page, commands that change nothing change nothing ----- */
  {/* S-zorder-8: a shape over a taken-out image, Ctrl+[ twice: the second does nothing (no undo step, no redo cleared, not dirty) and says so */
    let arS={};
    await cwSave('images.pdf',{pts:[[180,260]]},async pg=>{
      arS=await pg.evaluate(async()=>{
        const f=__f,wait=ms=>new Promise(r=>setTimeout(r,ms)),p0=f.App.pages[0];f.History.push('Add shape');p0.objs.push({id:'arsh',type:'shape',shape:'rect',x:200,y:270,w:80,h:30,rot:0,fill:'#00AA00'});f.objsChanged(p0);
        f.setTool('select');f.Sel.set(p0.id,['arsh']);
        const toasts=()=>[...document.querySelectorAll('.toast')].map(t=>t.textContent).join(' | '),o=()=>f.App.pages[0].objs.find(x=>x.id==='arsh');
        document.querySelectorAll('.toast').forEach(t=>t.remove());
        f.arrange('backward');await wait(100);
        const first={z:o().z,t:toasts(),u:f.History.undo.length};
        f.History.push('Probe');f.History.undoNow();await wait(100);/* leaves one redo entry */
        f.Sel.set(f.App.pages[0].id,['arsh']);f.App.dirty=false;document.querySelectorAll('.toast').forEach(t=>t.remove());
        const before={u:f.History.undo.length,r:f.History.redo.length,d:f.App.dirty,z:o().z,order:f.App.pages[0].objs.map(x=>x.id).join()};
        f.arrange('backward');await wait(100);
        const after={u:f.History.undo.length,r:f.History.redo.length,d:f.App.dirty,z:o().z,order:f.App.pages[0].objs.map(x=>x.id).join(),t:toasts()};
        f.arrange('back');await wait(100);
        return {first,before,after,afterBack:{u:f.History.undo.length,d:f.App.dirty,t:toasts()}};
      });
    });
    ok('Arrange that changes nothing (a second Send backward on an object already at the back) leaves the undo and redo stacks, the document’s dirty flag and the order alone, and says so',
      arS.first.z==='back'&&/Behind the page/.test(arS.first.t)&&arS.before.r===1&&arS.after.u===arS.before.u&&arS.after.r===1&&arS.after.d===false&&arS.after.order===arS.before.order&&arS.after.z==='back'&&/Already at the back/.test(arS.after.t)
      &&arS.afterBack.u===arS.before.u&&arS.afterBack.d===false&&/Already at the back/.test(arS.afterBack.t),arS);
  }
  {/* v1.3.1: Arrange among comments and past them: the plan, the toast, the dialog, undo, the file's order, and what leaves a flat item alone */
    const pCb=await b.newPage({viewport:{width:1600,height:1000}});pCb.on('pageerror',e=>errs.push('comments behind: '+e.message));
    await pCb.route('**/pdf-lib.min.js',r=>r.fulfill({path:PL,contentType:'text/javascript'}));
    const eCb=(f,a)=>pCb.evaluate(f,a),wCb=ms=>pCb.waitForTimeout(ms);
    await pCb.goto('http://127.0.0.1:'+HP+'/index.html');await pCb.waitForFunction(()=>window.__f);
    const [fcCb]=await Promise.all([pCb.waitForEvent('filechooser'),pCb.click('#hmain .tile[data-act="open"]')]);
    await fcCb.setFiles(path.join(D7,'test.pdf'));await pCb.waitForFunction(()=>__f.App.pages.length===2&&!!document.querySelector('#pages .pw canvas'));
    await eCb(()=>{
      window.__mk=(id,x,y,ann)=>({id,type:'shape',shape:'rect',x,y,w:70,h:40,stroke:'#C00000',sw:2,fill:'#FFE0E0',rot:0,ann});
      window.__cms=(id,txt,re)=>({by:'Me',at:7,txt,re:re||[]});
      window.__set=(list,sel)=>{const f=__f,p=f.App.pages[0];f.setTool('select');f.History.clear();f.Sel.clear();p.objs=list;f.objsChanged(p);f.Sel.set(p.id,sel||[]);f.App.dirty=false;document.querySelectorAll('.toast').forEach(t=>t.remove());};
      window.__st=id=>{const f=__f,p=f.App.pages[0],o=p.objs.find(x=>x.id===id),el=document.querySelector('.ob[data-oid="'+id+'"]');
        return {has:!!o,flat:o?.flat===true,ann:o?'ann' in o:null,z:o?.z,cls:el?el.className:'',order:p.objs.map(x=>x.id).join(),u:f.History.undo.length,r:f.History.redo.length,lab:f.History.undo.at(-1)?.label,dirty:f.App.dirty,
          t:[...document.querySelectorAll('.toast')].map(t=>t.textContent).join(' | '),tundo:!![...document.querySelectorAll('.toast button')].find(x=>/Undo/.test(x.textContent)),dlg:!!document.querySelector('.dlg')};};
      window.__btn=t=>{const x=[...document.querySelectorAll('.dlg button')].find(y=>y.textContent===t);x?.click();return !!x;};
    });
    const stCb=id=>eCb(i=>__st(i),id),jsCb=()=>eCb(()=>JSON.stringify(__f.App.pages[0].objs));
    /* Send backward on a comment shape with no text and no replies: page content at once, one undo step, a toast with Undo */
    await eCb(()=>{const m=__mk;__set([{id:'fr',type:'shape',shape:'rect',x:300,y:60,w:70,h:40,rot:0,fill:'#EEEEEE'},m('cb',40,60,__cms('cb','',[])),m('cc',140,60,__cms('cc','',[]))],['cb']);});
    const cb0=await jsCb(),cbS0=await stCb('cb');
    await eCb(()=>__f.arrange('backward'));await wCb(150);
    const cb1=await stCb('cb');
    ok('Send backward on a comment shape with no text or replies: it becomes page content (flat, no ann), in one undo step, a toast with Undo, no dialog',
      cb1.flat&&cb1.ann===false&&/z-front/.test(cb1.cls)&&!/\bcm\b/.test(cb1.cls)&&cb1.u===cbS0.u+1&&cb1.lab==='Send backward'&&/Now part of the page: other PDF apps won’t list it as a comment\./.test(cb1.t)&&cb1.tundo&&!cb1.dlg&&cb1.order==='cb,fr,cc'&&cb1.dirty,[cbS0,cb1]);
    await eCb(()=>__f.History.undoNow());await wCb(150);
    const cb2=await stCb('cb');
    ok('Undo makes it a comment again: ann (text, replies, author, date) and the order exactly as before',await jsCb()===cb0&&cb2.ann===true&&cb2.flat===false&&/\bcm\b/.test(cb2.cls)&&cb2.u===cbS0.u,[cb2]);
    await eCb(()=>__f.History.redoNow());await wCb(150);
    const cb3=await stCb('cb');
    ok('Redo makes it page content again',cb3.flat&&cb3.ann===false&&cb3.order==='cb,fr,cc',cb3);
    /* Send to back: the back zone */
    await eCb(()=>{__set([__mk('cb',40,60,__cms('cb','',[])),__mk('cc',140,60,__cms('cc','',[]))],['cc']);});
    await eCb(()=>__f.arrange('back'));await wCb(150);
    const cb4=await stCb('cc');
    ok('Send to back on a comment shape: page content in the back zone (z back, z-back class, no cm), one step labelled Send to back',cb4.flat&&cb4.ann===false&&cb4.z==='back'&&/z-back/.test(cb4.cls)&&!/\bcm\b/.test(cb4.cls)&&cb4.u===1&&cb4.lab==='Send to back'&&cb4.tundo,cb4);
    await eCb(()=>__f.History.undoNow());await wCb(150);
    ok('Undo brings the back-zone item back as a comment with no z',await eCb(()=>{const o=__f.App.pages[0].objs.find(x=>x.id==='cc');return !!o.ann&&!o.flat&&o.z===undefined;}));
    /* the dialog: a comment with text and one reply */
    const dlgSet=()=>eCb(()=>{const f=__f;__set([{id:'fr',type:'shape',shape:'rect',x:300,y:60,w:70,h:40,rot:0,fill:'#EEEEEE'},__mk('cd',40,60,__cms('cd','x',[{id:'r1',by:'T',at:2,txt:'reply'}])),__mk('ce',140,60,__cms('ce','',[]))],['cd']);});
    await dlgSet();const d0=await jsCb(),dS0=await stCb('cd');
    await eCb(()=>__f.arrange('backward'));await pCb.waitForSelector('.dlg');await wCb(450);
    const dlgT=await eCb(()=>({title:document.querySelector('.dlg h2,.dlg .dlg-t,.dlg header')?.textContent||'',text:document.querySelector('.dlg').textContent,btns:[...document.querySelectorAll('.dlg button')].map(x=>x.textContent),u:__f.History.undo.length}));
    ok('the dialog asks first when a comment with text and a reply would become page content: its title, the counts, the command’s name as the button, no undo step yet',/Make it part of the page\?/.test(dlgT.text)&&/Its comment and 1 reply will be deleted\./.test(dlgT.text)&&dlgT.btns.includes('Send backward')&&dlgT.btns.includes('Cancel')&&dlgT.u===dS0.u,dlgT);
    await SHOT(pCb,'arrange-dialog-flatten.png');
    await eCb(()=>__f.arrange('back'));await wCb(100);
    ok('a second Arrange while the dialog is open does nothing (one dialog, nothing changed)',(await eCb(()=>document.querySelectorAll('.dlg').length))===1&&(await jsCb())===d0&&(await stCb('cd')).u===dS0.u);
    await eCb(()=>__btn('Cancel'));await wCb(450);
    ok('Cancel leaves everything as it was and adds no undo step',(await jsCb())===d0&&(await stCb('cd')).u===dS0.u&&!(await stCb('cd')).dlg);
    await eCb(()=>__f.arrange('backward'));await pCb.waitForSelector('.dlg');await wCb(450);await pCb.keyboard.press('Escape');await wCb(450);
    ok('Escape leaves everything as it was and adds no undo step',(await jsCb())===d0&&(await stCb('cd')).u===dS0.u&&!(await stCb('cd')).dlg);
    /* confirming: a popover open on the item is closed, one undo step */
    await eCb(()=>{const f=__f,p=f.App.pages[0];f.CmPop.open(p.objs.find(x=>x.id==='cd'),p);});await wCb(200);
    const popOpen=await eCb(()=>!!__f.CmPop.cur);
    await eCb(()=>__f.arrange('backward'));await pCb.waitForSelector('.dlg');await wCb(450);
    await eCb(()=>__btn('Send backward'));await wCb(300);
    const d1=await stCb('cd');
    ok('confirming makes it page content in one undo step and closes the popover open on it',popOpen&&d1.flat&&d1.ann===false&&d1.u===dS0.u+1&&d1.lab==='Send backward'&&!d1.dlg&&!await eCb(()=>!!__f.CmPop.cur)&&/Now part of the page/.test(d1.t),[popOpen,d1]);
    await eCb(()=>__f.History.undoNow());await wCb(150);
    ok('undo brings its comment text and reply back',await eCb(()=>{const o=__f.App.pages[0].objs.find(x=>x.id==='cd');return o.ann.txt==='x'&&o.ann.re.length===1&&o.ann.re[0].txt==='reply'&&o.ann.by==='Me'&&o.ann.at===7&&!o.flat;}));
    /* several items: the counts are totals, the title and button are plural-neutral */
    await eCb(()=>{__set([{id:'fr',type:'shape',shape:'rect',x:300,y:60,w:70,h:40,rot:0,fill:'#EEEEEE'},__mk('cd',40,60,__cms('cd','x',[{id:'r1',by:'T',at:2,txt:'a'},{id:'r2',by:'T',at:3,txt:'b'}])),__mk('ce',140,60,__cms('ce','y',[]))],['cd','ce']);});
    await eCb(()=>__f.arrange('back'));await pCb.waitForSelector('.dlg');await wCb(450);
    const dm=await eCb(()=>document.querySelector('.dlg').textContent);
    ok('the dialog for several items says Make them part of the page and counts the totals',/Make them part of the page\?/.test(dm)&&/2 comments and 2 replies will be deleted\./.test(dm),dm);
    await eCb(()=>__btn('Cancel'));await wCb(450);
    /* two items become page content, only one has comment text: the title is plural, the body gives totals */
    await eCb(()=>{__set([{id:'fr',type:'shape',shape:'rect',x:300,y:60,w:70,h:40,rot:0,fill:'#EEEEEE'},__mk('cd',40,60,__cms('cd','x',[])),__mk('ce',140,60,__cms('ce','',[]))],['cd','ce']);});
    await eCb(()=>__f.arrange('back'));await pCb.waitForSelector('.dlg');await wCb(450);
    const dmx=await eCb(()=>document.querySelector('.dlg').textContent);
    ok('the dialog for two items with one comment says Make them part of the page and gives the total, not Its comment',/Make them part of the page\?/.test(dmx)&&/1 comment will be deleted\./.test(dmx)&&!/Its comment/.test(dmx),dmx);
    await eCb(()=>__btn('Cancel'));await wCb(450);
    /* a text box asks nothing, and a shape with only a blank text and an empty replies list asks nothing (above) */
    await eCb(()=>{const f=__f,p=f.App.pages[0],t=__fi.mkText(p,'Hello');Object.assign(t,{id:'ct',x:40,y:200,w:120,h:40,ann:__cms('ct','')});__set([{id:'fr',type:'shape',shape:'rect',x:300,y:60,w:70,h:40,rot:0,fill:'#EEEEEE'},t],['ct']);});
    await eCb(()=>__f.arrange('backward'));await wCb(200);
    const ct1=await stCb('ct');
    ok('a comment text box becomes page content without asking: its text stays',ct1.flat&&ct1.ann===false&&!ct1.dlg&&await eCb(()=>__f.App.pages[0].objs.find(x=>x.id==='ct').type==='text'),ct1);
    /* the toast's Undo while the dialog is open: the confirm then changes nothing */
    await eCb(()=>{__set([{id:'fr',type:'shape',shape:'rect',x:300,y:60,w:70,h:40,rot:0,fill:'#EEEEEE'},__mk('cb',40,60,__cms('cb','',[])),__mk('cd',140,60,__cms('cd','x',[{id:'r1',by:'T',at:2,txt:'a'}]))],['cb']);});
    await eCb(()=>__f.arrange('backward'));await wCb(150);
    const tu0=await stCb('cb');
    await eCb(()=>{const f=__f,p=f.App.pages[0];f.Sel.set(p.id,['cd']);});
    await eCb(()=>__f.arrange('backward'));await pCb.waitForSelector('.dlg');await wCb(450);
    await eCb(()=>{[...document.querySelectorAll('.toast button')].find(x=>/Undo/.test(x.textContent))?.click();});await wCb(250);
    const tu1=await jsCb();
    await eCb(()=>__btn('Send backward'));await wCb(300);
    const tu2=await stCb('cd');
    ok('the toast’s Undo clicked while the dialog is open undoes the first change, and confirming then adds no undo step and changes nothing',tu0.flat&&tu2.u===0&&(await jsCb())===tu1&&await eCb(()=>__f.App.pages[0].objs.filter(o=>o.ann).length)===2&&!tu2.dlg,[tu0,tu2]);
    /* refusals: a note, a highlight and a measurement stay comments: no undo step, not dirty, the toast says so */
    for(const [nm,mk] of [['note',()=>({id:'xn',type:'note',color:'#FFD43B',x:40,y:200,w:20,h:20,rot:0,ann:__cms('xn','n')})],['highlight',()=>({id:'xn',type:'markup',kind:'hl',color:'#FFE45E',x:40,y:200,w:100,h:14,rot:0,q:[[0,0,100,0,0,14,100,14]],sel:'x',ann:__cms('xn','h')})],['measurement',()=>__fi.MeasureT.make(__f.App.pages[0],'dist',[40,200,140,200])]]){
      const rf=await eCb(([mk,nm])=>{const f=__f,p=f.App.pages[0],o=eval('('+mk+')')();if(!p.objs.includes(o)) p.objs.push(o);const id=o.id;
        __set([{id:'fr',type:'shape',shape:'rect',x:300,y:60,w:70,h:40,rot:0,fill:'#EEEEEE'},o,__mk('cz',140,60,__cms('cz','z'))],[id]);
        f.arrange('back');return id;},[mk.toString(),nm]);
      await wCb(150);
      const s=await eCb(()=>({u:__f.History.undo.length,dirty:__f.App.dirty,t:[...document.querySelectorAll('.toast')].map(t=>t.textContent).join(' | '),dlg:!!document.querySelector('.dlg'),ann:__f.App.pages[0].objs.filter(o=>o.ann).length}));
      ok('Send to back on a '+nm+' at the bottom of the comments: it stays a comment, no undo step, the document not changed, the toast says so',s.u===0&&!s.dirty&&s.t==='Notes, highlights and measurements stay comments.'&&!s.dlg&&s.ann===2,[nm,s]);}
    /* the file follows the screen: Bring forward on the bottom of three comment shapes and a measurement */
    const cbN0=(facts(path.join(D7,'test.pdf')).annx?.[0]||[]).length;
    const cbR=await cwSave('test.pdf',{},async pg=>{await pg.evaluate(()=>{const f=__f,p=f.App.pages[0],A=t=>({by:'Me',at:1,re:[],txt:t});f.History.push('Order');
      p.objs.push({id:'ro1',type:'shape',shape:'rect',x:40,y:360,w:80,h:50,stroke:'#C00000',sw:2,rot:0,ann:A('A1')},{id:'ro2',type:'shape',shape:'ellipse',x:140,y:360,w:80,h:50,stroke:'#1F5FD6',sw:2,rot:0,ann:A('A2')});
      const m=__fi.MeasureT.make(p,'dist',[260,380,380,380]);m.ann.re=[{id:'ro_r',by:'Me',txt:'reply',at:2}];
      p.objs.push({id:'ro3',type:'shape',shape:'rect',x:420,y:360,w:80,h:50,stroke:'#C00000',sw:2,rot:0,ann:A('A3')});f.markDirty();f.objsChanged(p);
        f.Sel.set(p.id,['ro1']);f.arrange('forward');});});
    const cbF=facts(cbR.out,{}),cbA=(cbF.annx?.[0]||[]).slice(cbN0).filter(a=>a.irt==null);
    ok('Bring forward among comments reorders them in the saved file too (annotations in list order, replies skipped): A2, A1, the measurement, A3',cbA.map(a=>a.s==='/Square'||a.s==='/Circle'?a.c:a.s).join()==='A2,A1,/Line,A3',cbA);
    /* what leaves a flat item alone: made through the real path */
    await eCb(()=>{const f=__f,p=f.App.pages[0];
      const ink={id:'ai',type:'ink',color:'#C62828',sw:2,paths:[],x:0,y:0,w:1,h:1,rot:0,ann:__cms('ai','')};
      __set([{id:'fr',type:'shape',shape:'rect',x:300,y:60,w:70,h:40,rot:0,fill:'#EEEEEE'},__mk('as',40,60,__cms('as','')),ink,__mk('ak',140,120,__cms('ak','keep'))],[]);
      p.objs.find(o=>o.id==='ai').paths=[[100,200,200,220,300,200]];f.setInk(p.objs.find(o=>o.id==='ai'),[[100,200,200,220,300,200]]);f.objsChanged(p);
      f.Sel.set(p.id,['as']);f.arrange('back');
      f.Sel.set(p.id,['ai']);f.arrange('backward');
      f.Sel.clear();f.setSideTab('comments');f.CmList.render();});
    await wCb(400);
    const ab=await eCb(()=>{const f=__f,p=f.App.pages[0],g=id=>p.objs.find(o=>o.id===id);return {as:!('ann' in g('as'))&&g('as').flat===true,ai:!('ann' in g('ai'))&&g('ai').flat===true,ak:!!g('ak').ann,
      panel:['as','ai','ak'].map(id=>!!document.querySelector('#tp-comments .cm-it[data-o="'+id+'"]')).join()};});
    ok('items made page content through the real path have no ann and are flat; the Comments panel lists the comment only',ab.as&&ab.ai&&ab.ak&&ab.panel==='false,false,true',ab);
    const flatJs=()=>eCb(()=>JSON.stringify(['as','ai'].map(id=>__f.App.pages[0].objs.find(o=>o.id===id))));
    const fl0=await flatJs();
    await eCb(()=>{__f.CmList.deleteAll();});await pCb.waitForSelector('.dlg');await wCb(450);
    const da=await eCb(()=>document.querySelector('.dlg').textContent);
    await eCb(()=>__btn('Delete'));await wCb(300);
    ok('Delete all comments counts only the real comment, deletes it, and leaves the page-content items alone',/1 comment you added/.test(da)&&await eCb(()=>!__f.App.pages[0].objs.some(o=>o.id==='ak'))&&(await flatJs())===fl0,da);
    await eCb(()=>__f.History.undoNow());await wCb(200);
    await eCb(()=>{__f.hiddenInfo();});await pCb.waitForSelector('.hid-row');await wCb(400);
    const hi=await eCb(()=>[...document.querySelectorAll('.hid-row')].map(r=>r.textContent));
    await eCb(()=>{const rows=[...document.querySelectorAll('.hid-row')];rows.forEach(r=>{const c=r.querySelector('input');if(c&&!/Comments you added/.test(r.textContent)&&c.checked) c.click();});__btn('Remove');});await wCb(300);
    ok('Remove hidden information counts only the real comment as “Comments you added” and keeps the page-content items',hi.some(t=>/Comments you added/.test(t)&&/1 comment/.test(t))&&await eCb(()=>!__f.App.pages[0].objs.some(o=>o.id==='ak'))&&(await flatJs())===fl0,hi);
    await eCb(()=>__f.History.undoNow());await wCb(200);
    await eCb(()=>{__f.Prefs.set('author','Old');__f.App.pages[0].objs.find(o=>o.id==='ak').ann.by='Old';__f.Author.ask();});await pCb.waitForSelector('.dlg input');
    await pCb.fill('.dlg input','Newname');await pCb.click('.dlg footer .btn.primary');await wCb(300);
    ok('the author re-sign changes only comments: the real comment is signed with the new name, the page-content items are untouched',await eCb(()=>__f.App.pages[0].objs.find(o=>o.id==='ak').ann.by==='Newname')&&(await flatJs())===fl0);
    await pCb.close({runBeforeUnload:false}).catch(()=>{});
  }
  {/* Bring forward on an image in place: toast, over the caption on screen and in the file; Send backward returns it; the keyboard shortcuts and the Inspector */
    let arI={};
    const arR=await cwSave('images.pdf',{pts:[[180,260]]},async pg=>{
      arI=await pg.evaluate(async()=>{
        const f=__f,wait=ms=>new Promise(r=>setTimeout(r,ms)),p=f.App.pages[0],o=p.objs.find(x=>x.type==='image'&&x.from);
        f.setTool('select');f.Sel.set(p.id,[o.id]);await wait(200);
        const btns=[...document.querySelectorAll('.objp button span')].map(s=>s.textContent);
        const ex=[...document.querySelectorAll('.objp section')].find(s=>s.querySelector('h2')?.textContent==='Original')?.querySelector('.op-note')?.textContent||'';
        const top=()=>{const v=f.Viewer.views.get(f.App.pages[0].id),r=v.wrap.getBoundingClientRect(),z=f.App.z,el=document.elementsFromPoint(r.left+200*z,r.top+316*z).find(e=>e.classList.contains('ob'));return el?.dataset.oid===o.id;};
        const inPlace={top:top(),cls:v0(o.id)};
        function v0(id){const e=f.Viewer.views.get(f.App.pages[0].id).pg.querySelector(`.ob[data-oid="${id}"]`);return e.className;}
        document.querySelectorAll('.toast').forEach(t=>t.remove());
        return {btns,ex,inPlace};
      });
      await pg.keyboard.press('Control+]');await pg.waitForTimeout(400);
      const fw=await pg.evaluate(()=>{const f=__f,p=f.App.pages[0],o=p.objs.find(x=>x.type==='image'&&x.from),v=f.Viewer.views.get(p.id),r=v.wrap.getBoundingClientRect(),z=f.App.z,el=document.elementsFromPoint(r.left+200*z,r.top+316*z).find(e=>e.classList.contains('ob'));
        return {z:o.z,top:el?.dataset.oid===o.id,cls:v.pg.querySelector(`.ob[data-oid="${o.id}"]`).className,t:[...document.querySelectorAll('.toast')].map(t=>t.textContent).join(' | '),ex:[...document.querySelectorAll('.objp section')].find(s=>s.querySelector('h2')?.textContent==='Original')?.querySelector('.op-note')?.textContent||''};});
      arI.fw=fw;
      if(process.env.SHOTS){await pg.evaluate(()=>{[...document.querySelectorAll('.objp section h2')].find(h=>h.textContent==='Arrange')?.scrollIntoView({block:'center'});});await pg.waitForTimeout(200);await SHOT(pg,'shot-arrange-inspector.png');await pg.setViewportSize({width:2600,height:900});await pg.waitForTimeout(900);await SHOT(pg,'shot-arrange-inspector-wide.png');await pg.setViewportSize({width:1400,height:900});await pg.waitForTimeout(600);}
      await pg.evaluate(()=>{const f=__f,p=f.App.pages[0],o=p.objs.find(x=>x.type==='image'&&x.from);f.Sel.set(p.id,[o.id]);document.querySelectorAll('.toast').forEach(t=>t.remove());});
      await pg.keyboard.press('Control+[');await pg.waitForTimeout(400);
      arI.bk=await pg.evaluate(()=>{const f=__f,p=f.App.pages[0],o=p.objs.find(x=>x.type==='image'&&x.from),v=f.Viewer.views.get(p.id);return {z:o.z,cls:v.pg.querySelector(`.ob[data-oid="${o.id}"]`).className,t:[...document.querySelectorAll('.toast')].map(t=>t.textContent).join(' | '),dirty:f.App.dirty};});
      await pg.keyboard.press('Control+]');await pg.waitForTimeout(300);
    });
    const arF=facts(arR.out,{px:[[0,140,312,280,322]]});
    ok('Bring forward on an image taken out in place: the toast says the text no longer covers it, it is over the caption on screen and in the saved file (before: in place, under it)',
      /z-in/.test(arI.inPlace.cls)&&arI.fw.z==='front'&&/z-front/.test(arI.fw.cls)&&/no longer covers it/.test(arI.fw.t)&&arF.px?.[0]?.[4]<200,[arI,arF.px]);
    ok('Send backward on that image returns it to its place (no z kept) under the caption, with a message',arI.bk.z===undefined&&/z-in/.test(arI.bk.cls)&&/Back in its place/.test(arI.bk.t),arI.bk);
    ok('the Inspector shows four Arrange buttons, and the image’s note says what its place means (in place: text stays on top, in front: it no longer covers it)',
      ['Bring to front','Bring forward','Send backward','Send to back'].every((t,i)=>arI.btns.slice(arI.btns.indexOf('Bring to front'))[i]===t)&&/stays on top/.test(arI.ex)&&/no longer covers it/.test(arI.fw.ex),[arI.btns,arI.ex,arI.fw.ex]);
  }
  {/* the shortcut sheet lists the Shift combinations */
    const ps=await b.newPage({viewport:{width:1400,height:900}});ps.on('pageerror',e=>errs.push(e.message));
    await ps.route('**/pdf-lib.min.js',r=>r.fulfill({path:PL,contentType:'text/javascript'}));
    await ps.goto('http://127.0.0.1:'+HP+'/index.html');await ps.waitForFunction(()=>window.__f);
    await ps.evaluate(()=>__f.Help.open());await ps.waitForSelector('.dlg');await ps.waitForTimeout(500);
    const hs=await ps.evaluate(()=>document.querySelector('.dlg').textContent);
    ok('the shortcut sheet lists Bring to front and Send to back with their Shift combinations',/Bring to front, send to back/.test(hs)&&/Shift\+\]/.test(hs)&&/Shift\+\[/.test(hs),hs.slice(hs.indexOf('Bring forward')-20,hs.indexOf('Bring forward')+200));
    await ps.close({runBeforeUnload:false}).catch(()=>{});
  }
  {/* the tour's Arrange step, followed literally: Add text (T), click the picture, write BEHIND, Escape, V, Ctrl+Shift+[ (the text goes to the back zone), Ctrl+Shift+] (front again) */
    const tsp=await b.newPage({viewport:{width:1400,height:900}});tsp.on('pageerror',e=>errs.push(e.message));
    await tsp.route('**/pdf-lib.min.js',r=>r.fulfill({path:PL,contentType:'text/javascript'}));
    await tsp.goto('http://127.0.0.1:'+HP+'/index.html');await tsp.waitForFunction(()=>window.__f);
    const [tsf]=await Promise.all([tsp.waitForEvent('filechooser'),tsp.click('#hmain .tile[data-act="open"]')]);
    await tsf.setFiles(path.join(D7,'images.pdf'));await tsp.waitForFunction(()=>__f.App.pages.length>=1&&!!__f.Viewer.views.get(__f.App.pages[0].id)?.canvas,null,{timeout:15000});
    await tsp.evaluate(async()=>{const f=__f,p=f.App.pages[0];await f.ImgEdit.at({v:f.Viewer.views.get(p.id),p,x:180,y:260},true);f.History.push('Prepare');f.setGroup('edit');f.setTool('select');f.Sel.clear();});
    const tsStep=(fs.readFileSync(path.join(__dirname,'..','..','src','tour.js'),'utf8').split(String.fromCharCode(10)).find(l=>/write BEHIND on it/.test(l))||'');
    await tsp.keyboard.press('t');await tsp.waitForTimeout(150);
    const tsAt=await tsp.evaluate(()=>{const f=__f,r=f.Viewer.views.get(f.App.pages[0].id).wrap.getBoundingClientRect(),z=f.App.z;return [r.left+180*z,r.top+260*z];});
    await tsp.mouse.click(tsAt[0],tsAt[1]);await tsp.waitForSelector('textarea',{timeout:5000});await tsp.keyboard.type('BEHIND');await tsp.keyboard.press('Escape');await tsp.waitForTimeout(150);
    await tsp.keyboard.press('v');await tsp.waitForTimeout(150);
    const tsState=()=>tsp.evaluate(()=>{const f=__f,p=f.App.pages[0],o=p.objs.find(x=>x.type==='text'&&/BEHIND/.test(x.text||x.runs?.map?.(r=>r.t||r.text).join('')||JSON.stringify(x)));return {tool:f.App.tool,has:!!o,z:o?.z,sel:o?f.Sel.ids.has(o.id):false,cls:o?(f.Viewer.views.get(p.id).pg.querySelector('.ob[data-oid="'+(o&&o.id)+'"]')?.className||''):''};});
    const ts0=await tsState();
    await tsp.keyboard.press('Control+Shift+[');await tsp.waitForTimeout(300);
    const ts1=await tsState();
    await tsp.keyboard.press('Control+Shift+]');await tsp.waitForTimeout(300);
    const ts2=await tsState();
    ok('the tour’s Arrange step works as written: after Escape and V the text is selected, Ctrl+Shift+[ sends it to the back zone and Ctrl+Shift+] brings it forward again',
      /Escape/.test(tsStep)&&/V for Select/.test(tsStep)&&ts0.has&&ts0.tool==='select'&&ts0.sel&&ts1.z==='back'&&/z-back/.test(ts1.cls)&&ts2.z!=='back'&&!/z-back/.test(ts2.cls),[tsStep,ts0,ts1,ts2]);
    await tsp.close({runBeforeUnload:false}).catch(()=>{});
  }
  {/* the tour's Send to back step, followed on the tour's own Annotate page: R, draw a rectangle over the sentence, the quick bar's Fill (yellow, as the step says), Ctrl+Shift+[ (no V: the shape stays selected after drawing) */
    const tfp=await b.newPage({viewport:{width:1400,height:900}});tfp.on('pageerror',e=>errs.push(e.message));
    await tfp.route('**/pdf-lib.min.js',r=>r.fulfill({path:PL,contentType:'text/javascript'}));
    await tfp.goto('http://127.0.0.1:'+HP+'/index.html');await tfp.waitForFunction(()=>window.__f);
    await tfp.evaluate(()=>{__f.Tour.fresh();});
    await tfp.waitForFunction(()=>__f.App.docName==='Folio tour.pdf'&&__f.App.pages.length===11&&!!__f.Viewer.views.get(__f.App.pages[0].id)?.canvas,null,{timeout:30000});
    const tfStep=(fs.readFileSync(path.join(__dirname,'..','..','src','tour.js'),'utf8').split(String.fromCharCode(10)).find(l=>/Send to back/.test(l)&&/Fill/.test(l)&&/Ctrl\+Shift\+\[/.test(l))||'');
    await tfp.evaluate(()=>__f.goToPage(2));await tfp.waitForFunction(()=>!!__f.Viewer.views.get(__f.App.pages[2].id)?.canvas,null,{timeout:15000});await tfp.waitForTimeout(900);
    /* the sentence's place on the tour's page, from its text layer (page points from the top-left) */
    const tfSn=await tfp.evaluate(async()=>{const f=__f,p=f.App.pages[2],pg=await [...f.App.sources.values()][0].pdf.getPage(3),it=(await pg.getTextContent()).items.find(i=>/Highlight this sentence/.test(i.str));
      return it?{x:it.transform[4]-p.view[0],y:p.view[3]-it.transform[5],w:it.width}:null;});
    await tfp.evaluate(y=>{const f=__f,w=f.Viewer.views.get(f.App.pages[2].id).wrap;let e=w.parentElement;while(e&&!(e.scrollHeight>e.clientHeight+5&&/auto|scroll/.test(getComputedStyle(e).overflowY))) e=e.parentElement;
      if(e) e.scrollTop+=w.getBoundingClientRect().top+y*f.App.z-e.getBoundingClientRect().top-e.clientHeight*0.4;},tfSn?tfSn.y:0);await tfp.waitForTimeout(500);
    const tfAt=(x,y)=>tfp.evaluate(([x,y])=>{const f=__f,r=f.Viewer.views.get(f.App.pages[2].id).wrap.getBoundingClientRect(),z=f.App.z;return [r.left+x*z,r.top+y*z];},[x,y]);
    const [tfa,tfb]=tfSn?[await tfAt(tfSn.x-4,tfSn.y-15),await tfAt(tfSn.x+tfSn.w+4,tfSn.y+6)]:[[0,0],[0,0]];
    await tfp.evaluate(()=>__f.setGroup('comment'));await tfp.waitForTimeout(150);await tfp.keyboard.press('r');await tfp.waitForTimeout(150);
    await tfp.mouse.move(tfa[0],tfa[1]);await tfp.mouse.down();await tfp.mouse.move((tfa[0]+tfb[0])/2,(tfa[1]+tfb[1])/2,{steps:4});await tfp.mouse.move(tfb[0],tfb[1],{steps:4});await tfp.mouse.up();await tfp.waitForTimeout(250);
    const tfAnn=await tfp.evaluate(()=>{const o=__f.Sel.objs()[0];return o?{shape:o.shape,ann:!!o.ann,tool:__f.App.tool,page:__f.App.pages.indexOf(__f.Sel.p)}:null;});
    await tfp.click('.so-bar [aria-label="Fill color"]',{timeout:4000}).catch(()=>{});
    const tfY=await tfp.evaluate(()=>{const s=[...document.querySelectorAll('.sw-grid .sw:not(.none)')].find(x=>{const c=(x.getAttribute('data-c')||'').replace('#','');if(c.length!==6) return false;const r=parseInt(c.slice(0,2),16),g=parseInt(c.slice(2,4),16),b=parseInt(c.slice(4,6),16);return r>200&&g>150&&b<100;});if(!s) return null;s.click();return s.getAttribute('data-c');});
    await tfp.waitForTimeout(200);
    const tfFill=await tfp.evaluate(()=>__f.Sel.objs()[0]?.fill);
    await tfp.keyboard.press('Control+Shift+[');await tfp.waitForTimeout(500);
    const tfO=await tfp.evaluate(()=>{const f=__f,p=f.App.pages[2],o=f.Sel.objs()[0]||p.objs.find(x=>x.type==='shape');return {flat:o?.flat===true,z:o?.z,ann:'ann' in (o||{}),fill:o?.fill,cls:f.Viewer.views.get(p.id).pg.querySelector('.ob[data-oid="'+(o&&o.id)+'"]')?.className||'',toast:[...document.querySelectorAll('.toast')].map(t=>t.textContent).join(' | ')};});
    /* the sentence is still readable through the multiplied rectangle: dark pixels in a screenshot of its box */
    const tfClip=tfSn?{x:tfa[0]+4,y:tfa[1]+2,width:tfb[0]-tfa[0]-8,height:tfb[1]-tfa[1]-4}:null;
    const tfDark=tfClip?await (async()=>{await tfp.mouse.move(5,5);await tfp.waitForTimeout(200);const buf=await tfp.screenshot({clip:tfClip});
      return tfp.evaluate(async b64=>{const im=new Image();im.src='data:image/png;base64,'+b64;await im.decode();const c=document.createElement('canvas');c.width=im.width;c.height=im.height;const x=c.getContext('2d');x.drawImage(im,0,0);
        const d=x.getImageData(0,0,c.width,c.height).data;let dark=0,yel=0;for(let i=0;i<d.length;i+=4){if(d[i]+d[i+1]+d[i+2]<240)dark++;if(d[i]>200&&d[i+1]>150&&d[i+2]<190)yel++;}return {dark,yel,n:d.length/4};},buf.toString('base64'));})():null;
    ok('the tour’s Send to back step works as written on the tour’s own Annotate page: a rectangle drawn over the sentence, given the yellow Fill in the quick bar, goes to the back zone as page content and the sentence stays readable',/part of the page/.test(tfStep)&&!!tfSn&&tfAnn&&tfAnn.shape==='rect'&&tfAnn.ann&&tfAnn.tool==='select'&&tfAnn.page===2&&!!tfY&&String(tfFill).toLowerCase()===tfY&&tfO.flat&&tfO.z==='back'&&!tfO.ann&&tfO.fill===tfFill&&/z-back/.test(tfO.cls)&&!/cm/.test(tfO.cls)&&/Now part of the page/.test(tfO.toast)&&!!tfDark&&tfDark.dark>tfDark.n*0.01&&tfDark.yel>tfDark.n*0.2,[tfStep,tfSn,tfAnn,tfY,tfFill,tfO,tfDark]);
    if(process.env.SHOTS){await tfp.setViewportSize({width:2600,height:900});await tfp.waitForTimeout(900);await SHOT(tfp,'shot-tour-send-back-wide.png');}
    await tfp.close({runBeforeUnload:false}).catch(()=>{});
  }
  {/* the screen and the file agree after a sequence that crosses the zones: a shape sent backward (front -> back zone), the photo brought forward (in place -> front), the shape brought forward again */
    const arSeq=async(pg,steps)=>{for(const [id,m] of steps){await pg.evaluate(([id,m])=>{const f=__f,p=f.App.pages[0],o=id==='photo'?p.objs.find(x=>x.type==='image'&&x.from):p.objs.find(x=>x.id===id);f.Sel.set(p.id,[o.id]);f.arrange(m);},[id,m]);await pg.waitForTimeout(150);}};
    const arAdd=async pg=>{await pg.evaluate(()=>{const f=__f,p=f.App.pages[0];f.History.push('Add');p.objs.push({id:'arq',type:'shape',shape:'rect',x:80,y:300,w:320,h:70,rot:0,fill:'#0000FF'});f.objsChanged(p);});};
    const bx=[[150,300,250,306],[150,340,250,360],[84,311,280,325],[140,312,280,322]];
    const o1=await scRun('images.pdf',{pts:[[180,260]]},async pg=>{await arAdd(pg);await arSeq(pg,[['arq','backward'],['photo','forward']]);},bx);
    scOk('Arrange: a shape sent backward behind the photo, then the photo brought forward over the caption',o1);
    const o2=await scRun('images.pdf',{pts:[[180,260]]},async pg=>{await arAdd(pg);await arSeq(pg,[['arq','backward'],['photo','forward'],['arq','forward']]);},bx);
    scOk('Arrange: then the shape brought forward again (back zone to the bottom of the front zone, under the photo)',o2);
    const o3=await scRun('images.pdf',{pts:[[180,260]]},async pg=>{await arAdd(pg);await arSeq(pg,[['photo','front'],['arq','back'],['photo','back'],['arq','front']]);},bx);
    scOk('Arrange: photo to the front, shape to the back, photo back in place, shape to the front',o3);
  }
  await pzo.close({runBeforeUnload:false}).catch(()=>{});
  /* ----- Flat items in the saved file (v1.3.1): a comment sent behind is page content, drawn the comment way, and not an annotation ----- */
  {
    const B0={rot:0},fiAdd=(pg,list)=>pg.evaluate(a=>{const f=__f,p=f.App.pages[0];f.History.push('Flat items');for(const o of a) p.objs.push(o);f.markDirty();f.objsChanged(p);},list);
    /* each kind with a color of its own (0 or 1 channels, so the operator text is known) */
    const fiK=(z,dy)=>[
      {id:'fk_rect',type:'shape',shape:'rect',x:40,y:360+dy,w:80,h:50,fill:'#FF0000',flat:true,z,...B0},
      {id:'fk_ell',type:'shape',shape:'ellipse',x:140,y:360+dy,w:80,h:50,fill:'#00FF00',flat:true,z,...B0},
      {id:'fk_box',type:'text',text:'',font:'sans',size:14,color:'#000000',align:'left',lh:1.2,pad:2,bg:'#FFFF00',x:240,y:360+dy,w:100,h:50,flat:true,z,...B0},
      {id:'fk_line',type:'line',color:'#FF00FF',sw:8,x:40,y:430+dy,w:120,h:20,flat:true,z,...B0},
      {id:'fk_arrow',type:'line',color:'#00FFFF',sw:8,a1:'open',x:200,y:430+dy,w:120,h:20,flat:true,z,...B0},
      {id:'fk_ink',type:'ink',color:'#0000FF',sw:8,paths:[[0,0.5,1,0.5]],x:360,y:560+dy,w:120,h:20,flat:true,z,...B0},
      {id:'fk_tst',type:'stamp',kind:'text',text:'DRAFT',color:'#800000',x:40,y:480+dy,w:140,h:50,flat:true,z,...B0}].map(o=>{if(!z) delete o.z;return o;});
    const fiBoxes=dy=>[[50,370+dy,110,400+dy],[160,375+dy,200,395+dy],[250,364+dy,330,376+dy],[60,437+dy,140,443+dy],[210,437+dy,280,443+dy],[380,567+dy,460,573+dy]].map(b=>[0,...b]);/* pdfium: [min lum, R, G, B] per box */
    const fiWant=[[200,0,0],[0,200,0],[200,200,0],[200,0,200],[0,200,200],[0,0,200]];/* a channel at 200 or more, or 60 or less */
    const fiHit=(px,want)=>!!px&&want.every((w,i)=>{const v=px[1+i];return w>=200?v>=200:v<=60;});
    /* the front zone: one comment and the flat items; the annotations are the comment's only */
    const fiF0=facts(path.join(D7,'test.pdf')),fiN0=(fiF0.annx?.[0]||[]).length;
    const fiR=await cwSave('test.pdf',{},async pg=>{
      const asset=await pg.evaluate(async()=>{const f=__f,c=document.createElement('canvas');c.width=20;c.height=20;const x=c.getContext('2d');x.fillStyle='#00FFFF';x.fillRect(0,0,20,20);
        const bl=await new Promise(r=>c.toBlob(r,'image/png'));return f.Img.adopt(await f.Img.load(new File([bl],'fi.png',{type:'image/png'})));});
      await fiAdd(pg,[...fiK(null,0),{id:'fk_ist',type:'stamp',kind:'image',asset,x:220,y:480,w:60,h:60,flat:true,rot:0},
        {id:'fk_cm',type:'shape',shape:'rect',x:420,y:480,w:60,h:50,stroke:'#0000FF',sw:3,fill:'#0000FF',ann:{by:'Me',at:1,txt:'a comment',re:[]},rot:0}]);
    });
    const fiF=facts(fiR.out,{px:[...fiBoxes(0),[0,40,480,180,530],[0,230,490,270,530],[0,430,490,470,520]]}),fiS=(fiF.annx?.[0]||[]).slice(fiN0).map(a=>a.s);
    ok('the front zone: a comment and one flat item of each kind save only the comment as an annotation',fiS.join()==='/Square',fiS);
    ok('each flat item is in the saved file with its own color (pdfium)',fiWant.every((w,i)=>fiHit(fiF.px[i],w))&&fiF.px[6]?.[0]<130&&fiF.px[7]?.[1]<60&&fiF.px[7]?.[2]>200&&fiF.px[7]?.[3]>200&&fiF.px[8]?.[1]<60,fiF.px);
    /* the back zone, in place: inside the page's content, multiplied, before the photo */
    const fiB=await cwSave('images.pdf',{pts:[[180,260]]},async pg=>{await fiAdd(pg,[...fiK('back',0),{id:'fk_over',type:'shape',shape:'rect',x:80,y:300,w:120,h:40,fill:'#FF0000',flat:true,z:'back',rot:0}]);});
    const fiBF=facts(fiB.out,{cs:1,px:[...fiBoxes(0),[0,40,480,180,530],[0,150,300,250,306],[0,100,333,180,338]]}),fiBC=(fiBF.cs?.[0]||[]),fiBa=fiBC.join('\n'),fiDo=fiBa.lastIndexOf(' Do');
    ok('back zone: the flat items are multiplied and written before the photo (their color operators come before its Do)',fiBF.multiply>=1&&fiDo>0&&['1 0 0 rg','0 1 0 rg','1 1 0 rg','1 0 1 RG','0 1 1 RG','0 0 1 RG'].every(op=>fiBa.indexOf(op)>=0&&fiBa.indexOf(op)<fiDo)&&/0\.50\d* 0 0 RG/.test(fiBa.slice(0,fiDo)),[fiBF.multiply,fiDo,fiBC.length]);
    ok('back zone: each flat item shows over the white page, the stamp too, and the one under the photo does not cover it',fiWant.every((w,i)=>fiHit(fiBF.px[i],w))&&fiBF.px[6]?.[0]<130&&fiBF.px[7]?.[2]>35&&fiBF.px[7]?.[2]<90&&fiBF.px[8]?.[1]>200&&fiBF.px[8]?.[2]<60,fiBF.px);
    /* a page saved as a picture: a see-through back item goes over the picture (drawBelow) */
    const fiP=await cwSave('images.pdf',{marks:[{id:'fkm1',x:150,y:250,w:300,h:150}]},async pg=>{await fiAdd(pg,[{id:'fk_pic',type:'shape',shape:'rect',x:80,y:600,w:200,h:40,fill:'#FF0000',opacity:0.5,flat:true,z:'back',rot:0}]);await cwApply(pg);});
    const fiPF=facts(fiP.out,{cs:1,gsbm:1,px:[[0,150,610,250,630]]}),fiPx=fiPF.px?.[0]||[],fiP0=facts(path.join(D7,'images.pdf')),fiPa=(fiPF.cs?.[0]||[]).join(String.fromCharCode(10)),fiPd=fiPa.indexOf(' Do'),fiPr=fiPa.indexOf('1 0 0 rg'),fiPg=[...fiPa.slice(Math.max(fiPd,0),Math.max(fiPr,0)).matchAll(/\/(\S+) gs/g)].pop(),fiPm=fiPg?(fiPF.gsbm?.[0]||{})['/'+fiPg[1]]:null;
    ok('a page saved as a picture: a see-through flat back item is drawn over the picture, half red',fiPF.images>=1&&fiPx[1]>230&&fiPx[2]>90&&fiPx[2]<170&&fiPx[3]>90&&fiPx[3]<170,[fiPF.images,fiPx]);
    ok('a page saved as a picture: it really is a picture (the original images are gone, one image is drawn), and between its Do and the flat item’s color a gs operator sets a Multiply state',fiPF.images<fiP0.images&&fiPd>0&&fiPa.indexOf(' Do',fiPd+1)<0&&fiPr>fiPd&&fiPm==='/Multiply',[fiPF.images,fiP0.images,fiPd,fiPr,fiPg&&fiPg[1],fiPm]);
    /* a page whose only addition is a flat ink: a new content stream, no /Ink annotation */
    const fiI=await cwSave('test.pdf',{},async pg=>{await fiAdd(pg,[fiK(null,0).find(o=>o.id==='fk_ink')]);});
    const fiIF=facts(fiI.out,{cs:1,px:[[0,380,567,460,573]]}),fiI0=facts(path.join(D7,'test.pdf'),{cs:1});
    ok('a flat ink alone saves as a new content stream with its pixels and no /Ink annotation',(fiIF.cs?.[0]||[]).length>(fiI0.cs?.[0]||[]).length&&/0 0 1 RG/.test((fiIF.cs?.[0]||[]).slice(-1)[0]||'')&&fiHit(fiIF.px[0],[0,0,200])&&!(fiIF.annx?.[0]||[]).some(a=>a.s==='/Ink'),[(fiIF.cs?.[0]||[]).length,(fiI0.cs?.[0]||[]).length,fiIF.px]);
    /* the screen and the file */
    const fiSc=[
      {id:'sk_ell',type:'shape',shape:'ellipse',x:40,y:330,w:120,h:60,stroke:'#1F5FD6',sw:4,dash:true,fill:'#FFF2CC',flat:true,rot:0},
      {id:'sk_box',type:'text',text:'Hello box',font:'sans',size:14,color:'#000000',align:'left',lh:1.2,pad:2,bd:'#C00000',bw:3,bg:'#FFFBCC',x:200,y:330,w:140,h:50,flat:true,rot:0},
      {id:'sk_line',type:'line',color:'#1B7F3B',sw:4,a0:'closed',a1:'open',x:380,y:330,w:160,h:30,flat:true,rot:0},
      {id:'sk_ink',type:'ink',color:'#7B1FA2',sw:5,paths:[[0,0.8,0.3,0.1,0.6,0.9,1,0.2]],x:40,y:430,w:140,h:60,flat:true,rot:0},
      {id:'sk_tst',type:'stamp',kind:'text',text:'APPROVED',color:'#2E7D32',x:220,y:430,w:160,h:50,flat:true,rot:0},
      {id:'sk_arr',type:'line',color:'#0000FF',sw:4,a1:'open',x:420,y:440,w:140,h:30,flat:true,rot:30},
      {id:'sk_tsr',type:'stamp',kind:'text',text:'RECEIVED',color:'#C62828',x:60,y:560,w:160,h:50,flat:true,rot:30},
      {id:'sk_fill',type:'shape',shape:'rect',x:280,y:560,w:100,h:60,fill:'#D32F2F',opacity:0.5,flat:true,rot:0},
      {id:'sk_lo',type:'line',color:'#1565C0',sw:8,x:420,y:570,w:140,h:30,opacity:0.5,flat:true,rot:0}];
    const fiBx=[[40,330,160,390],[200,330,340,380],[380,330,540,360],[40,430,180,490],[220,430,380,480],[425,420,555,490],[50,530,230,620],[280,560,380,620],[420,570,560,600]],
      fiNm=['a dashed ellipse','a text box with a border','a line with arrowheads','a pen drawing','a text stamp','an arrow turned 30 degrees','a text stamp turned 30 degrees','a see-through fill-only shape','a see-through line'];
    /* small boxes where only the right drawing paints (a whole-object box's mean hardly moves if the turn, the dash or a head is lost): ink 1 = the file must show ink there, 0 = it must be blank */
    const fiSm=[
      ['the turned arrow’s upper end (a level arrow never reaches it)',[430,420,450,432],1],
      ['where a level arrow would run (the turned one is clear of it)',[500,449,520,459],0],
      ['the turned stamp’s bottom border, lower right (a level stamp is above it)',[176,633,184,641],1],
      ['where a level stamp’s bottom border would run (the turned one is clear of it)',[62,602,105,612],0],
      ['two periods of the dashed ellipse’s top (gaps, not a solid line)',[85,330,115,334],1],
      ['the closed arrowhead at the line’s start',[379,335,398,355],1],
      ['the open arrowhead at the line’s end',[522,335,541,355],1]];
    const fiBx2=[...fiBx,...fiSm.map(q=>q[1])],fiO=await scRun('test.pdf',{},async pg=>{await fiAdd(pg,fiSc);},fiBx2);
    fiBx.forEach((_,i)=>ok('a flat item, the screen and the saved file agree: '+fiNm[i],!!fiO.C[i]&&Math.max(...fiO.C[i][0].map((v,k)=>Math.abs(v-fiO.C[i][1][k])))<45,fiO.C[i]));
    fiSm.forEach(([nm,,ink],i)=>{const c=fiO.C[fiBx.length+i],f=c&&c[1];ok('a flat item, the screen and the saved file agree in a small box: '+nm,!!c&&Math.max(...c[0].map((v,k)=>Math.abs(v-f[k])))<45&&(ink?Math.min(...f)<215:Math.min(...f)>235),c);});
    /* a measurement listed between two shapes keeps its place in the file, and its reply follows it */
    const fiM=await cwSave('test.pdf',{},async pg=>{await pg.evaluate(()=>{const f=__f,p=f.App.pages[0],A={by:'Me',at:1,re:[]};f.History.push('Order');
      p.objs.push({id:'fm_a',type:'shape',shape:'rect',x:40,y:360,w:80,h:50,stroke:'#C00000',sw:2,ann:{...A,txt:'first'},rot:0});
      const m=__fi.MeasureT.make(p,'dist',[200,380,320,380]);m.ann.re=[{id:'fm_r',by:'Me',txt:'reply',at:2}];
      p.objs.push({id:'fm_b',type:'shape',shape:'ellipse',x:360,y:360,w:80,h:50,stroke:'#1F5FD6',sw:2,ann:{...A,txt:'second'},rot:0});f.markDirty();f.objsChanged(p);});});
    const fiMF=facts(fiM.out,{}),fiMA=(fiMF.annx?.[0]||[]).slice(fiN0),fiMi=fiMA.findIndex(a=>a.s==='/Line');
    ok('a measurement listed between two shapes is saved between them, and its reply follows it',fiMA.map(a=>a.s).join()==='/Square,/Line,/Text,/Circle'&&fiMA[2].irt===fiN0+fiMi,fiMA);
  }
  /* ----- Text edit interaction fixes (C2-4, C2-9, C2-10, C2-11) ----- */
  await e12(()=>{__f.History.undo.length=0;__f.setTool('edittext');});
  const tl12=await e12(async()=>{const f=__f,p=f.App.pages[0],m=await f.TextModel.get(p),l=m.lines.find(l=>/Costs stayed/.test(l.text));
    const r=f.Viewer.views.get(p.id).wrap.getBoundingClientRect(),z=f.App.z,hx=l.ux0+6,hy=l.uy-0.3*l.size;
    f.History.push('Edit text');
    p.objs.unshift({id:'pzz',type:'patch',x:hx+100-150,y:hy-7,w:300,h:14,rot:90,rects:[[0,0,300,14,'#ffffff']],lines:['zz']});
    p.objs.push({id:'txzz',type:'text',text:'Margin stamp',font:'sans',size:12,color:'#000000',align:'left',lh:1.2,pad:0,auto:true,x:hx+100-40,y:hy-8,w:80,h:16,rot:90,patch:'pzz'});
    f.objsChanged(p);return {x:r.left+hx*z,y:r.top+hy*z};});
  await p12.mouse.click(tl12.x,tl12.y);
  await p12.waitForFunction(()=>__fi.TextEdit.on,null,{timeout:5000}).catch(()=>{});
  const c24=await e12(()=>{const S=__fi.TextEdit.on;return S?{id:S.o.id,text:S.o.text}:null;});
  ok('a press on an unedited line beside a turned edit’s box (not on its rotated cover) edits that line, not the turned text (C2-4)',!!c24&&c24.id!=='txzz'&&/Costs stayed/.test(c24.text),c24);
  const h24=await e12(()=>{const f=__f,n0=f.History.undo.length,btn=[...document.querySelectorAll('#insp button,.inspector button,aside button')].find(b=>b.textContent.trim()==='Wrap'&&b.offsetParent);
    if(btn) btn.click();/* the Inspector's real Width control, mid-edit */
    const n1=f.History.undo.length,top=f.History.undo[n1-1]?.label,below=f.History.undo[n1-2]?.label;__fi.TextEdit.done();
    const u=f.History.undo;return {btn:!!btn,n0,n1,n:u.length,top:u[u.length-1]?.label,below:u[u.length-2]?.label,topBefore:top,belowBefore:below};});
  ok('ending an unchanged edit leaves the history entry the Inspector’s Width control pushed meanwhile, with the edit’s entry below it (C2-9)',h24.btn&&h24.top==='Change text width'&&h24.below==='Edit text'&&h24.n===h24.n0+1,h24);
  const b24=await e12(()=>{const f=__f,p=f.App.pages[0];p.objs=p.objs.filter(o=>o.id!=='pzz'&&o.id!=='txzz'&&!o.patch);return true;});
  const n24=await e12(()=>{const f=__f,H=f.History,p=f.App.pages[f.App.cur],n0=H.undo.length,c0=p.objs.length;
    const t=__fi.mkText(p,'',true);H.push('Add text');p.objs.push(t);f.Viewer.refresh(p);__fi.TextEdit.start(t,p,{isNew:true,noHistory:true,caret:0});
    const btn=[...document.querySelectorAll('#insp button,.inspector button,aside button')].find(b=>b.textContent.trim()==='Wrap'&&b.offsetParent);
    if(btn) btn.click();/* the Inspector's real Width control, before any typing */
    const mid=H.undo.length;__fi.TextEdit.done();
    const labels=H.undo.slice(n0).map(s=>s.label),redo=H.redo.length;
    const pp=f.App.pages[f.App.cur];return {btn:!!btn,mid:mid-n0,labels,redo,top:H.undo.at(-1)?.label,empties:pp.objs.filter(o=>o.type==='text'&&!String(o.text||'').trim()).length,dn:pp.objs.length-c0};});
  ok('closing a new text box empty after an Inspector Width change leaves neither entry, and undo brings back no empty box (W2)',n24.btn&&n24.mid===2&&n24.labels.length===0&&n24.empties===0&&n24.dn===0,n24);
  const pt24=await e12(()=>{const f=__f,t='a\n'.repeat(400000)+'tail';let thrown=null;const n0=f.App.pages[0].objs.length;
    let ret=null;try{ret=__fi.pasteText({clipboardData:{getData:()=>t},preventDefault(){}});}catch(e){thrown=String(e.stack).slice(0,500);}
    const o=f.App.pages[0].objs[f.App.pages[0].objs.length-1];
    return {thrown,ret,cur:f.App.cur,added:f.App.pages[0].objs.length-n0,len:o.text?.length,toast:[...document.querySelectorAll('.toast')].some(x=>/first 20,000/.test(x.textContent))};});
  ok('pasting a huge text works, keeps 20,000 characters and says so (C2-10)',!pt24.thrown&&pt24.added===1&&pt24.len===20000&&pt24.toast,pt24);
  const m24=await e12(async()=>{const f=__f,p=f.App.pages[1],src=f.App.sources.get(p.src),g=src.pdf.getPage;let calls=0,thrown=null,r1,r2;
    const k=f.TextModel.key(p),tc=__fi.TextCache.get(k);f.TextModel.cache.delete(k);__fi.TextCache.delete(k);/* the text layer's copy would make a retry succeed (VN3) */src.pdf.getPage=()=>{calls++;return Promise.reject(new Error('bad page'));};
    try{r1=await f.TextModel.get(p);r2=await f.TextModel.get(p);}catch(e){thrown=String(e);}
    if(tc) __fi.TextCache.set(k,tc);src.pdf.getPage=g;f.TextModel.failed?.clear();return {thrown,r1,r2,calls};});
  ok('a page whose text cannot be read gives no model, once, instead of a rejection (C2-11)',!m24.thrown&&m24.r1===null&&m24.r2===null&&m24.calls===1,m24);
  const v24=await Promise.race([e12(async()=>{const f=__f,p=f.App.pages[1],src=f.App.sources.get(p.src),g=src.pdf.getPage,k=f.TextModel.key(p);
    const tc=__fi.TextCache.get(k);__fi.TextCache.delete(k);f.TextModel.cache.delete(k);f.TextModel.failed.clear();src.pdf.getPage=()=>Promise.reject(new Error('bad page'));
    f.setTool('edittext');const r=f.Viewer.views.get(p.id).wrap.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+Math.min(r.height/2,300);
    const ev={clientX:x,clientY:y,target:document.body};__fi.TeHover.move(ev);
    await new Promise(r=>requestAnimationFrame(()=>r()));
    await new Promise(r=>setTimeout(r,200));/* a loop on the microtask queue never gets here */
    const hidden=__fi.TeHover.el.hidden,failedNow=f.TextModel.failed.has(k);
    src.pdf.getPage=g;f.TextModel.failed.clear();if(tc) __fi.TextCache.set(k,tc);
    /* a page that failed in an earlier load of its source is retried (VN3) */
    f.TextModel.failed.set(k,{});const m=await f.TextModel.get(p);f.TextModel.cache.delete(k);f.TextModel.failed.clear();f.setTool('select');
    return {alive:true,hidden,failedNow,retried:!!m};}),new Promise(r=>setTimeout(()=>r({alive:false,hung:true}),8000))]);/* raced here: a page stuck in a loop would hold evaluate for good */
  if(v24.hung){await p12.close({runBeforeUnload:false}).catch(()=>{});}
  ok('hovering Edit text over a page whose text cannot be read does not hang, and a page that becomes readable is retried (V9, VN3)',v24.alive&&v24.hidden&&v24.failedNow&&v24.retried,v24);
  const w24=await e12(async()=>{const f=__f,p=f.App.pages[1],src=f.App.sources.get(p.src),g=src.pdf.getPage,k=f.TextModel.key(p),k0=p.src+':'+p.si,tc0=__fi.TextCache.get(k0);let calls=0;
    __fi.TextCache.set(k0,tc0||{items:[],styles:{}});/* its text is cached (TextCache), and the page still cannot load: one try, not one per hover frame (WN2) */
    const cached=__fi.TextCache.has(k0);
    f.TextModel.cache.delete(k);f.TextModel.failed.clear();
    src.pdf.getPage=()=>{calls++;return Promise.reject(new Error('bad page'));};
    const r1=await f.TextModel.get(p),r2=await f.TextModel.get(p),r3=await f.TextModel.get(p);
    src.pdf.getPage=g;const failed=f.TextModel.failed.has(k);
    /* the text layer reads the page again: the failure is forgotten */
    const view=f.Viewer.views.get(p.id);let retry=null;
    if(view){const page=await src.pdf.getPage(p.si+1);view.textDone=false;await view.text(page);retry=!f.TextModel.failed.has(k);}
    f.TextModel.failed.clear();f.TextModel.cache.delete(k);if(tc0) __fi.TextCache.set(k0,tc0);else __fi.TextCache.delete(k0);
    return {calls,cached,failed,retry,none:r1===null&&r2===null&&r3===null};});
  ok('a page that keeps failing to load is tried once even when its text is cached (WN2)',w24.calls===1&&w24.cached&&w24.failed&&w24.none,w24);
  ok('a page whose text layer renders again is no longer marked as failed (XN1)',w24.retry===true,w24);
  /* ----- Editing a line close to another doesn't cut the other one (on screen and in the saved file) ----- */
  for(const c of b.contexts()) await c.close().catch(()=>{});/* earlier sections are done: free the browser */
  const p13=await b.newPage({viewport:{width:1400,height:900}});
  p13.on('pageerror',e=>errs.push(e.message));
  await p13.route('**/pdf-lib.min.js',r=>r.fulfill({path:PL,contentType:'text/javascript'}));
  const e13=(f,a)=>p13.evaluate(f,a);
  await p13.goto('http://127.0.0.1:'+HP+'/index.html');await p13.waitForFunction(()=>window.__f);
  const [fc20]=await Promise.all([p13.waitForEvent('filechooser'),p13.click('#hmain .tile[data-act="open"]')]);
  await fc20.setFiles(path.join(D7,'tight.pdf'));
  await p13.waitForFunction(()=>__f.App.pages.length===1&&!!document.querySelector('#pages .pw .textLayer span'),null,{timeout:15000});
  await p13.click('#desk',{position:{x:5,y:5}});await p13.keyboard.press('Control+0');await p13.waitForTimeout(600);
  const hp13=await e13(async()=>{const p=__f.App.pages[0],m=await __f.TextModel.get(p),r=__f.Viewer.views.get(p.id).wrap.getBoundingClientRect(),z=__f.App.z,l=m.lines.find(l=>l.text.startsWith('Phasors'));return l&&{x:r.left+(l.ux0+20)*z,y:r.top+(l.uy-0.3*l.size)*z};});
  await p13.click('#rail [data-group="edit"]');await p13.keyboard.press('e');
  await p13.mouse.click(hp13.x,hp13.y);await p13.waitForTimeout(500);
  await p13.keyboard.press('Control+a');await p13.keyboard.type('Phaesors');await p13.keyboard.press('Escape');await p13.waitForTimeout(1500);
  const st13=await e13(()=>{const f=__f,p=f.App.pages[0],v=f.Viewer.views.get(p.id),pt=p.objs.find(o=>o.type==='patch'),tx=p.objs.find(o=>o.type==='text'),el=pt&&v.pg.querySelector(`.ob[data-oid="${pt.id}"]`),s=v.canvas.width/p.w,ctx=v.canvas.getContext('2d');
    const dark=(x0,y0,x1,y1)=>{const d=ctx.getImageData(Math.round(x0*s),Math.round(y0*s),Math.max(1,Math.round((x1-x0)*s)),Math.max(1,Math.round((y1-y0)*s))).data;let n=0;for(let i=0;i<d.length;i+=4) if(d[i]<140) n++;return n;};
    return {base:pt?.base?.length,see:!!el?.classList.contains('see'),el:!!el,text:tx?.text,old:dark(110,104,118,115),kept:dark(72,104,85,115),up:dark(140,100.6,153,102.6)};});
  ok('editing a line next to another leaves the other whole: the edited line’s own glyphs are left out and its cover is see-through',st13.base===1&&st13.el&&st13.see&&st13.text==='esors'&&st13.old<4&&st13.kept>20&&st13.up>0,st13);/* "Pha" stays the PDF's own; the inserted letter makes the rest of the line new */
  const [dl20]=await Promise.all([p13.waitForEvent('download',{timeout:30000}),p13.click('#top [data-act="save"]')]);
  const f20=path.join(D7,'tight-edited.pdf');await dl20.saveAs(f20);
  const F20=facts(f20,{find:['Phasors'],px:[[0,140,100.6,153,102.6]]});
  ok('saved, the edited line’s old text is gone and the line above is whole',!F20.found?.includes('Phasors')&&/Examples of typography/.test(F20.text?.[0])&&/Pha/.test(F20.text?.[0])&&/esors/.test(F20.text?.[0])&&F20.px?.[0]?.[0]<160,[F20.found,F20.text?.[0],F20.px]);
  /* ----- True redaction: what's under the marks leaves the saved file, the rest of the page stays text ----- */
  for(const c of b.contexts()) await c.close().catch(()=>{});/* earlier sections are done: free the browser */
  const p14=await b.newPage({viewport:{width:1400,height:900}});
  p14.on('pageerror',e=>errs.push(e.message));
  await p14.route('**/pdf-lib.min.js',r=>r.fulfill({path:PL,contentType:'text/javascript'}));
  const e14=(f,a)=>p14.evaluate(f,a);
  await p14.goto('http://127.0.0.1:'+HP+'/index.html');await p14.waitForFunction(()=>window.__f);
  const [fc21]=await Promise.all([p14.waitForEvent('filechooser'),p14.click('#hmain .tile[data-act="open"]')]);
  await fc21.setFiles(path.join(D7,'test.pdf'));await p14.waitForFunction(()=>__f.App.pages.length===2);
  await e14(()=>{const f=__f,p=f.App.pages[0];f.History.push('Mark');p.objs.push({id:'rd1',type:'redact',x:70,y:136,w:160,h:13,rot:0},{id:'rd2',type:'redact',x:395,y:115,w:30,h:30,rot:0});f.objsChanged(p);f.Redact.apply();});
  await p14.waitForSelector('.dlg footer .btn.danger');await p14.click('.dlg footer .btn.danger');
  await p14.waitForFunction(()=>__f.App.pages[0].objs.filter(o=>o.type==='redbox').length===2,null,{timeout:20000});await p14.waitForTimeout(500);
  const rs14=await e14(()=>({gone:(__f.App.clean.gone||[]).length,src:__f.App.pages[0].src!=null}));
  ok('applying redactions keeps the page and leaves out the file’s note under a mark',rs14.src&&rs14.gone>=1,rs14);
  const [dl21]=await Promise.all([p14.waitForEvent('download',{timeout:30000}),p14.click('#top [data-act="save"]')]);
  const f21=path.join(D7,'redacted.pdf');await dl21.saveAs(f21);await p14.waitForTimeout(200);
  const F21=facts(f21,{find:['Revenue grew','Costs stayed'],px:[[0,75,138,225,148],[0,236,139,280,148]]});
  ok('saved with true redaction: the marked text is gone, the rest of the page is still text',!F21.found?.includes('Revenue grew')&&F21.found?.includes('Costs stayed')&&!/Revenue grew/.test(F21.text?.[0])&&/compared with the same/.test(F21.text?.[0])&&/The quick brown fox/.test(F21.text?.[0])&&F21.images===0,[F21.found,F21.text?.[0],F21.images]);
  ok('the marks are black boxes, the rest of the line keeps its place, and the note under a mark is gone',F21.px?.[0]?.[0]<30&&F21.px?.[0]?.[1]<40&&F21.px?.[1]?.[0]<110&&!(F21.annots?.[0]||[]).includes('/Text'),[F21.px,F21.annots?.[0]]);
  /* ----- A page whose content can't be read still loses what a redaction covers (S-redact-1: it is saved as a picture) ----- */
  const p14u=await b.newPage({viewport:{width:1400,height:900}});
  p14u.on('pageerror',e=>errs.push(e.message));
  await p14u.route('**/pdf-lib.min.js',r=>r.fulfill({path:PL,contentType:'text/javascript'}));
  await p14u.goto('http://127.0.0.1:'+HP+'/index.html');await p14u.waitForFunction(()=>window.__f);
  const [fcu]=await Promise.all([p14u.waitForEvent('filechooser'),p14u.click('#hmain .tile[data-act="open"]')]);
  await fcu.setFiles(path.join(D7,'unreadable.pdf'));await p14u.waitForFunction(()=>__f.App.pages.length===1,null,{timeout:15000});
  await p14u.evaluate(()=>{const f=__f,p=f.App.pages[0];f.History.push('Mark');p.objs.push({id:'rdu',type:'redact',x:66,y:72,w:150,h:26,rot:0});f.objsChanged(p);f.Redact.apply();});
  await p14u.waitForSelector('.dlg footer .btn.danger');await p14u.click('.dlg footer .btn.danger');
  await p14u.waitForFunction(()=>__f.App.pages[0].objs.filter(o=>o.type==='redbox').length===1,null,{timeout:20000});await p14u.waitForTimeout(500);
  const [dlu]=await Promise.all([p14u.waitForEvent('download',{timeout:30000}),p14u.click('#top [data-act="save"]')]);
  const fu=path.join(D7,'unreadable-saved.pdf');await dlu.saveAs(fu);await p14u.waitForTimeout(200);
  const Fu=facts(fu,{find:['SECRETCODE4711'],px:[[0,70,76,200,96]]});
  ok('a redacted page whose content can’t be read is saved as a picture: the covered text is gone from the file',!Fu.found?.includes('SECRETCODE4711')&&!/SECRETCODE4711/.test(Fu.text?.[0])&&Fu.images>=1&&Fu.px?.[0]?.[0]<30,[Fu.found,Fu.text?.[0],Fu.images,Fu.px]);
  await p14u.close();
  /* ----- A text edit keeps the rest of its line: the words it doesn't change keep their colors and bold ----- */
  for(const c of b.contexts()) await c.close().catch(()=>{});
  const p15=await b.newPage({viewport:{width:1400,height:900}});
  p15.on('pageerror',e=>errs.push(e.message));
  await p15.route('**/pdf-lib.min.js',r=>r.fulfill({path:PL,contentType:'text/javascript'}));
  const e15=(f,a)=>p15.evaluate(f,a);
  await p15.goto('http://127.0.0.1:'+HP+'/index.html');await p15.waitForFunction(()=>window.__f);
  const [fc22]=await Promise.all([p15.waitForEvent('filechooser'),p15.click('#hmain .tile[data-act="open"]')]);
  await fc22.setFiles(path.join(D7,'code.pdf'));
  await p15.waitForFunction(()=>__f.App.pages.length===1&&!!document.querySelector('#pages .pw .textLayer span'),null,{timeout:15000});
  await p15.click('#desk',{position:{x:5,y:5}});await p15.keyboard.press('Control+0');await p15.waitForTimeout(600);
  const cp15=await e15(async()=>{const p=__f.App.pages[0],m=await __f.TextModel.get(p),r=__f.Viewer.views.get(p.id).wrap.getBoundingClientRect(),z=__f.App.z,l=m.lines.find(l=>/numpy/.test(l.text));return l&&{x:r.left+(l.ux0+70)*z,y:r.top+(l.uy-0.3*l.size)*z,text:l.text};});
  await p15.click('#rail [data-group="edit"]');await p15.keyboard.press('e');
  await p15.mouse.click(cp15.x,cp15.y);await p15.waitForTimeout(500);
  await p15.keyboard.press('Control+a');await p15.keyboard.type('import numpz as np');await p15.keyboard.press('Escape');await p15.waitForTimeout(1500);
  const kp15=await e15(()=>{const f=__f,p=f.App.pages[0],pt=p.objs.find(o=>o.type==='patch'),tx=p.objs.find(o=>o.type==='text'),v=f.Viewer.views.get(p.id),s=v.canvas.width/p.w,ctx=v.canvas.getContext('2d');
    const d=ctx.getImageData(Math.round(72*s),Math.round(88*s),Math.round(44*s),Math.round(14*s)).data;let g=0;for(let i=0;i<d.length;i+=4) if(d[i+1]>90&&d[i]<70&&d[i+2]<70) g++;
    return {text:tx?.text,color:tx?.color,bold:!!tx?.bold,count:pt?.base?.[0]?.[5],w:pt&&Math.round(pt.w),see:!!(pt&&v.pg.querySelector(`.ob[data-oid="${pt.id}"]`)?.classList.contains('see')),green:g};});
  ok('an edit keeps the rest of its line: only the changed letter is replaced, the keywords stay green and bold',kp15.text==='z'&&kp15.color==='#000000'&&!kp15.bold&&kp15.count===1&&kp15.w<12&&kp15.see&&kp15.green>20,kp15);
  const [dl22]=await Promise.all([p15.waitForEvent('download',{timeout:30000}),p15.click('#top [data-act="save"]')]);
  const f22=path.join(D7,'code-edited.pdf');await dl22.saveAs(f22);const F22=facts(f22,{find:['import','numpy']});
  ok('saved, the line keeps its own words and only the changed letter is new',F22.found?.includes('import')&&!F22.found?.includes('numpy')&&/import/.test(F22.text?.[0])&&/nump/.test(F22.text?.[0])&&/z/.test(F22.text?.[0])&&!/numpy/.test(F22.text?.[0]),[F22.found,F22.text?.[0]]);
  /* ----- More export: page images, the text, and every image ----- */
  for(const c of b.contexts()) await c.close().catch(()=>{});
  const p16=await b.newPage({viewport:{width:1400,height:900}});
  p16.on('pageerror',e=>errs.push(e.message));
  await p16.route('**/pdf-lib.min.js',r=>r.fulfill({path:PL,contentType:'text/javascript'}));
  const e16=(f,a)=>p16.evaluate(f,a);
  await p16.goto('http://127.0.0.1:'+HP+'/index.html');await p16.waitForFunction(()=>window.__f);
  const [fc23]=await Promise.all([p16.waitForEvent('filechooser'),p16.click('#hmain .tile[data-act="open"]')]);
  await fc23.setFiles(path.join(D7,'test.pdf'));await p16.waitForFunction(()=>__f.App.pages.length===2);
  await p16.click('#rail [data-group="export"]');
  ok('Export group',(await p16.$$eval('#strip [data-act]',b=>b.map(x=>x.dataset.act).join()))==='save,print,protect,extract,split,pageimgs,exptext,allimgs',await p16.$$eval('#strip [data-act]',b=>b.map(x=>x.dataset.act).join()));
  await p16.click('#strip [data-act="pageimgs"]');await p16.waitForSelector('.dlg');await p16.click('.dlg button:has-text("72 dpi")');
  const [dl23]=await Promise.all([p16.waitForEvent('download',{timeout:30000}),p16.click('.dlg footer .btn.primary')]);
  const f23=path.join(D7,'pageimgs.zip');await dl23.saveAs(f23);const F23=facts(f23);
  ok('pages saved as images: a zip of PNGs',!F23.bad&&F23.files?.map(x=>x.join(':')).join()==='test page 1.png:612:792,test page 2.png:612:792'&&dl23.suggestedFilename()==='test pages.zip',[F23,dl23.suggestedFilename()]);
  const [dl24]=await Promise.all([p16.waitForEvent('download',{timeout:30000}),p16.click('#strip [data-act="exptext"]')]);
  const f24=path.join(D7,'text.txt');await dl24.saveAs(f24);const T24=require('fs').readFileSync(f24,'utf8');
  ok('the text saved as a .txt file',/Quarterly review/.test(T24)&&/Revenue grew twelve percent/.test(T24)&&/Second page text\./.test(T24)&&dl24.suggestedFilename()==='test.txt',T24.slice(0,240));
  const [fc25]=await Promise.all([p16.waitForEvent('filechooser'),p16.click('#top [data-act="open"]')]);
  await fc25.setFiles(path.join(D7,'images.pdf'));await p16.waitForFunction(()=>__f.App.docName==='images.pdf',null,{timeout:10000}).catch(()=>{});
  const [dl25]=await Promise.all([p16.waitForEvent('download',{timeout:30000}),p16.click('#strip [data-act="allimgs"]')]);
  const f25=path.join(D7,'imgs.zip');await dl25.saveAs(f25);const F25=facts(f25);
  ok('every image in the document saved in a zip',!F25.bad&&F25.files?.length===2&&F25.files.map(x=>x[1]+'x'+x[2]).sort().join()==='120x80,160x100'&&dl25.suggestedFilename()==='images images.zip',[F25,dl25.suggestedFilename()]);
  /* ----- An edit keeps the PDF's own font: shown with it, saved with the file's own font resource ----- */
  for(const c of b.contexts()) await c.close().catch(()=>{});
  const p17=await b.newPage({viewport:{width:1400,height:900}});
  p17.on('pageerror',e=>errs.push(e.message));
  await p17.route('**/pdf-lib.min.js',r=>r.fulfill({path:PL,contentType:'text/javascript'}));
  const e17=(f,a)=>p17.evaluate(f,a);
  await p17.goto('http://127.0.0.1:'+HP+'/index.html');await p17.waitForFunction(()=>window.__f);
  const [fc26]=await Promise.all([p17.waitForEvent('filechooser'),p17.click('#hmain .tile[data-act="open"]')]);
  await fc26.setFiles(path.join(D7,'font.pdf'));
  await p17.waitForFunction(()=>__f.App.pages.length===1&&!!document.querySelector('#pages .pw .textLayer span'),null,{timeout:15000});
  await p17.click('#desk',{position:{x:5,y:5}});await p17.keyboard.press('Control+0');await p17.waitForTimeout(600);
  const fp17=await e17(async()=>{const p=__f.App.pages[0],m=await __f.TextModel.get(p),r=__f.Viewer.views.get(p.id).wrap.getBoundingClientRect(),z=__f.App.z,l=m.lines.find(l=>/figures/.test(l.text));return l&&{x:r.left+(l.ux0+40)*z,y:r.top+(l.uy-0.3*l.size)*z};});
  await p17.click('#rail [data-group="edit"]');await p17.keyboard.press('e');
  await p17.mouse.click(fp17.x,fp17.y);await p17.waitForTimeout(500);
  await p17.keyboard.press('Control+a');await p17.keyboard.type('Quarterly figures 2045 €');/* € isn't in the file's subset font: the twin has it */await p17.keyboard.press('Escape');await p17.waitForTimeout(1500);
  const pf17=await e17(()=>{const f=__f,p=f.App.pages[0],tx=p.objs.find(o=>o.type==='text'),v=f.Viewer.views.get(p.id),el=tx&&v.pg.querySelector(`.ob[data-oid="${tx.id}"] .tx`);return {text:tx?.text,pf:tx?.pf?.bn,fam:el?.style.fontFamily,shown:el?.textContent};});
  ok('an edit keeps the PDF’s own font, and the full twin for a character the subset lacks, on screen',pf17.text==='45 €'&&/Carlito/.test(pf17.pf||'')&&/^"?g_/.test(pf17.fam||'')&&/Folio Carlito/.test(pf17.fam||''),pf17);
  const [dl26]=await Promise.all([p17.waitForEvent('download',{timeout:30000}),p17.click('#top [data-act="save"]')]);
  const f26=path.join(D7,'font-edited.pdf');await dl26.saveAs(f26);
  const F26=facts(f26),F0f=facts(path.join(D7,'font.pdf')),fset=F=>JSON.stringify([...new Set(F?.fonts?.[0]||[])].sort());
  const ord26=await e17(async()=>{const d=await (await fetch('font-edited.pdf')).arrayBuffer(),doc=await pdfjsLib.getDocument({data:d}).promise,tc=await (await doc.getPage(1)).getTextContent();return tc.items.map(i=>i.str).join('');});
  ok('saved: the edit is written into its line (read in order, so it copies), in the file’s own font plus the embedded twin',/Quarterly figures 2045 €\s*Second line here/.test(ord26)&&/Quarterly figures 2045 €/.test(F26.text?.[0])&&fset(F26)===JSON.stringify([...new Set([...(F0f.fonts?.[0]||[]),'/Carlito'])].sort()),[ord26,F26.text?.[0],F26.fonts?.[0]]);
  /* a record-only run for a left-out redacted page adds none of its glyphs to the twin fonts the extracted page shares (v1.1.6) */
  const TWx=await e17(async()=>{const f=__f,P=f.App.pages;f.History.push('Mark');P[0].objs.push({id:'rbtw',type:'redbox',rot:0,x:5,y:5,w:20,h:20});f.objsChanged(P[0]);
    f.Pages.duplicate([P[0]]);const Q=f.App.pages,t1=Q[0].objs.find(o=>o.type==='text');t1.text='45 ¥';/* a yen sign: the file's subset font lacks it, the twin has it */
    Q[1].objs=Q[1].objs.filter(o=>o.type!=='redbox');
    const r=await f.Out.build([Q[1]],'Extracting');return [...r.bytes];});
  fs.writeFileSync(path.join(D7,'twin-extract.pdf'),Buffer.from(TWx));
  const TWi=JSON.parse(PYX(['-c','import pikepdf,json;d=pikepdf.open(r"'+path.join(D7,'twin-extract.pdf')+'");u="".join(o.ToUnicode.read_bytes().decode("latin1") for o in d.objects if isinstance(o,pikepdf.Dictionary) and "/ToUnicode" in o).upper();print(json.dumps({"euro":"20AC" in u,"cyr":"00A5" in u,"n":len(u)}))'],{stdio:['ignore','pipe','pipe']}).toString());
  ok('Extract keeps a twin font’s glyphs of the extracted page only: a letter used by an edit on a left-out redacted page isn’t listed',TWi.euro&&!TWi.cyr,TWi);
  /* ----- Size and color changed in the same Edit text session are saved (C2-3) ----- */
  const [fc26b]=await Promise.all([p17.waitForEvent('filechooser'),p17.click('#top [data-act="open"]')]);
  await fc26b.setFiles(path.join(D7,'font.pdf'));
  await p17.waitForFunction(()=>__f.App.pages.length===1&&!!document.querySelector('#pages .pw .textLayer span'),null,{timeout:15000});await p17.waitForTimeout(800);
  const fp17b=await e17(async()=>{const p=__f.App.pages[0],m=await __f.TextModel.get(p),r=__f.Viewer.views.get(p.id).wrap.getBoundingClientRect(),z=__f.App.z,l=m.lines.find(l=>/figures/.test(l.text));return l&&{x:r.left+(l.ux0+40)*z,y:r.top+(l.uy-0.3*l.size)*z,uy:l.uy,size:l.size};});
  await p17.keyboard.press('e');await p17.mouse.click(fp17b.x,fp17b.y);await p17.waitForTimeout(500);
  await p17.keyboard.press('Control+a');await p17.keyboard.type('Quarterly numbers');
  await e17(()=>{const f=__f,p=f.App.pages[0],o=p.objs.find(o=>o.type==='text');f.setTextProp([o],p,'size',o.size+10,'bar');f.setTextProp([o],p,'color','#ff0000','bar');});
  await p17.keyboard.press('Escape');await p17.waitForTimeout(1500);
  const [dl26b]=await Promise.all([p17.waitForEvent('download',{timeout:30000}),p17.click('#top [data-act="save"]')]);
  const f26b=path.join(D7,'font-restyled.pdf');await dl26b.saveAs(f26b);
  const F26b=facts(f26b,{ops:1,px:[[0,40,Math.max(0,fp17b.uy-fp17b.size-12),400,fp17b.uy+4]]});
  const ops26b=(F26b.ops?.[0]||[]),sz26b=ops26b.filter(o=>o[0]==='Tf').map(o=>o[1][0]),px26b=F26b.px?.[0]||[];
  ok('saved: size and color changed during an Edit text session are in the file, not the original line’s',/Quarterly numbers/.test(F26b.text?.[0]||'')&&sz26b.some(s=>Math.abs(s-(fp17b.size+10))<0.6)&&ops26b.some(o=>o[0]==='rg'&&o[1][0]>0.99&&o[1][1]<0.01&&o[1][2]<0.01)&&px26b[0]>50&&px26b[1]>px26b[2]+8,[F26b.text?.[0],sz26b,ops26b,px26b,fp17b.size]);
  /* ----- A document opened from a file keeps its PDF fonts across a switch to another document and back (C2-2) ----- */
  const [fc26c]=await Promise.all([p17.waitForEvent('filechooser'),p17.click('#top [data-act="open"]')]);
  await fc26c.setFiles(path.join(D7,'font.pdf'));
  await p17.waitForFunction(()=>__f.App.pages.length===1&&!!document.querySelector('#pages .pw .textLayer span'),null,{timeout:15000});await p17.waitForTimeout(800);
  const fp17c=await e17(async()=>{const p=__f.App.pages[0],m=await __f.TextModel.get(p),r=__f.Viewer.views.get(p.id).wrap.getBoundingClientRect(),z=__f.App.z,l=m.lines.find(l=>/figures/.test(l.text));return l&&{x:r.left+(l.ux0+40)*z,y:r.top+(l.uy-0.3*l.size)*z};});
  await p17.keyboard.press('e');await p17.mouse.click(fp17c.x,fp17c.y);await p17.waitForTimeout(500);
  await p17.keyboard.press('Control+a');await p17.keyboard.type('Quarterly figures 2046');await p17.keyboard.press('Escape');await p17.waitForTimeout(1200);
  const id26c=await e17(()=>{const f=__f;return {me:f.App.docId||f.Docs.list.find(d=>!d.parked)?.id,fromLib:!!f.App.fromLib,pf:!!f.PdfFonts.of(f.App.pages[0].objs.find(o=>o.type==='text'))};});
  const other26c=await e17(()=>{const d=__f.Docs.list.find(d=>d.parked);return d&&d.id;});
  const me26c=await e17(()=>__f.Docs.list.find(d=>!d.parked).id);
  await e17(i=>__f.Docs.activate(i),other26c);await p17.waitForFunction(i=>!__f.Docs.list.find(d=>d.id===i)?.parked,other26c,{timeout:15000});await p17.waitForTimeout(600);
  await e17(i=>__f.Docs.activate(i),me26c);await p17.waitForFunction(i=>!__f.Docs.list.find(d=>d.id===i)?.parked&&!!document.querySelector('#pages .pw .textLayer span'),me26c,{timeout:15000});await p17.waitForTimeout(1200);
  const back26c=await e17(()=>{const f=__f,o=f.App.pages[0].objs.find(o=>o.type==='text');return {pf:!!f.PdfFonts.of(o),fam:f.fontOf(o)?.css||f.fontOf(o)?.label||null,fromLib:!!f.App.fromLib};});
  const [dl26r]=await Promise.all([p17.waitForEvent('download',{timeout:30000}),p17.click('#top [data-act="save"]')]);
  const f26r=path.join(D7,'font-switched.pdf');await dl26r.saveAs(f26r);const F26r=facts(f26r);
  ok('a PDF font of an edit comes back after switching documents and back, on screen and in the saved file',id26c.pf&&!id26c.fromLib&&back26c.pf&&!back26c.fromLib&&(F0f.fonts?.[0]||[]).every(n=>(F26r.fonts?.[0]||[]).includes(n))&&(F26r.fonts?.[0]||[]).filter(n=>/Carlito/.test(n)).length>=2,[id26c,back26c,F26r.fonts?.[0],F0f.fonts?.[0]]);
  /* ----- A font chosen in More fonts during an Edit text session counts as a change (AC2); a background set after it, and a legacy edit (AC3) ----- */
  const [fc26e]=await Promise.all([p17.waitForEvent('filechooser'),p17.click('#top [data-act="open"]')]);
  await fc26e.setFiles(path.join(D7,'font.pdf'));
  await p17.waitForFunction(()=>__f.App.pages.length===1&&!!document.querySelector('#pages .pw .textLayer span'),null,{timeout:15000});await p17.waitForTimeout(800);
  const at26e=re=>e17(async re=>{const p=__f.App.pages[0],m=await __f.TextModel.get(p),r=__f.Viewer.views.get(p.id).wrap.getBoundingClientRect(),z=__f.App.z,l=m.lines.find(l=>new RegExp(re).test(l.text));return l&&{x:r.left+(l.ux0+40)*z,y:r.top+(l.uy-0.3*l.size)*z,uy:l.uy,size:l.size};},re);
  const pos26e=await at26e('figures');
  await p17.keyboard.press('e');await p17.mouse.click(pos26e.x,pos26e.y);await p17.waitForTimeout(500);
  await e17(()=>{const f=__f;f.FontPick.apply([f.TextEdit.on.o],f.App.pages[0],'caladea',null);});
  await p17.keyboard.press('Control+a');await p17.keyboard.type('Quarterly numbers 2024');await p17.keyboard.press('Escape');await p17.waitForTimeout(1200);
  const a26e=await e17(()=>{const o=__f.App.pages[0].objs.find(o=>o.type==='text'&&/numbers/.test(o.text));return o&&{text:o.text,tw:o.tw,pf:!!o.pf,inl:!!o.inl};});
  const pos26f=await at26e('Second'),u26e=await e17(()=>__f.History.undo.length);
  await p17.keyboard.press('e');await p17.mouse.click(pos26f.x,pos26f.y);await p17.waitForTimeout(500);
  await e17(()=>{const f=__f;f.FontPick.apply([f.TextEdit.on.o],f.App.pages[0],'caladea',null);});
  await p17.keyboard.press('Escape');await p17.waitForTimeout(800);
  const b26e=await e17(u=>{const o=__f.App.pages[0].objs.find(o=>o.type==='text'&&/Second/.test(o.text));return {tw:o?.tw,undo:__f.History.undo.length-u};},u26e);
  const [dl26e]=await Promise.all([p17.waitForEvent('download',{timeout:30000}),p17.click('#top [data-act="save"]')]);
  const f26e=path.join(D7,'font-chosen.pdf');await dl26e.saveAs(f26e);const F26e=facts(f26e);
  ok('a font chosen in More fonts during an Edit text session is kept: a changed word is saved in it with the whole line, and picking one without typing is not reverted',a26e?.text==='Quarterly numbers 2024'&&a26e.tw==='caladea'&&!a26e.pf&&!a26e.inl&&b26e.tw==='caladea'&&b26e.undo===1&&(F26e.fonts?.[0]||[]).some(n=>/Caladea/.test(n)),[a26e,b26e,F26e.fonts?.[0]]);
  /* a background set in the Inspector after the session is in the saved file: the edit isn't written into the line */
  const [fc26g]=await Promise.all([p17.waitForEvent('filechooser'),p17.click('#top [data-act="open"]')]);
  await fc26g.setFiles(path.join(D7,'font.pdf'));
  await p17.waitForFunction(()=>__f.App.pages.length===1&&!!document.querySelector('#pages .pw .textLayer span'),null,{timeout:15000});await p17.waitForTimeout(800);
  const pos26g=await at26e('figures');
  await p17.keyboard.press('e');await p17.mouse.click(pos26g.x,pos26g.y);await p17.waitForTimeout(500);
  await p17.keyboard.press('Control+a');await p17.keyboard.type('Totally different words');await p17.keyboard.press('Escape');await p17.waitForTimeout(1000);
  const gbg26=await e17(()=>{const f=__f,p=f.App.pages[0],o=p.objs.find(o=>o.type==='text'),had=!!o.inl;f.setTextProp([o],p,'bg','#ffff00','bar');return {had,key:o.inl===f.inlKey(o)};});
  const [dl26g]=await Promise.all([p17.waitForEvent('download',{timeout:30000}),p17.click('#top [data-act="save"]')]);
  const f26g=path.join(D7,'font-bg.pdf');await dl26g.saveAs(f26g);
  const F26g=facts(f26g,{px:[[0,72,Math.max(0,pos26g.uy-pos26g.size),140,pos26g.uy]]}),px26g=F26g.px?.[0]||[];
  ok('a background set in the Inspector after a text edit is in the saved file, not lost to the inline write',gbg26.had&&!gbg26.key&&/Totally different/.test(F26g.text?.[0]||'')&&px26g[1]>200&&px26g[3]<px26g[1]-60,[gbg26,px26g,F26g.text?.[0]]);
  /* an edit from before v1.1.4 (inl and inlA, no inlS) keeps its inline write through a session that changes nothing (L26b), and through one that changes only the text, after a reopen gave its font a new loaded name too (L26c, L26d) */
  const L26=await e17(()=>{const f=__f,p=f.App.pages[0],o=p.objs.find(o=>o.type==='text');f.setTextProp([o],p,'bg','',null);delete o.bg;o.inl=f.inlKey(o);o.inlA=[o.x,o.y];delete o.inlS;f.TextEdit.start(o,p,{});return {key:o.inl};});
  await p17.keyboard.press('Escape');await p17.waitForTimeout(500);
  const L26b=await e17(k=>{const f=__f,o=f.App.pages[0].objs.find(o=>o.type==='text');return {kept:o.inl===k&&o.inl===f.inlKey(o)};},L26.key);
  ok('an edit from before the style was recorded keeps its inline write through a session that changes nothing',L26b.kept,[L26,L26b]);
  /* ... and through a session that changes only the text (AG2), also after a reopen gave its font a new loaded name (AG1: the key is carried across the rebind) */
  const L26c=await e17(async()=>{const f=__f,p=f.App.pages[0],o=p.objs.find(o=>o.type==='text'),ln0=o.pf?.ln;o.pf={...o.pf,ln:'g_d99_f1'};o.inl=f.inlKey(o);o.inlA=[o.x,o.y];delete o.inlS;/* as a reopened document has it */const r=await f.Lib.refontPage(p);return {ln0,ln:o.pf?.ln,r,keyed:o.inl===f.inlKey(o)};});
  ok('a reopened document’s edit keeps its inline key when its font gets a new loaded name',L26c.r&&L26c.ln!=='g_d99_f1'&&L26c.keyed,L26c);
  await e17(()=>{const f=__f,p=f.App.pages[0],o=p.objs.find(o=>o.type==='text');f.TextEdit.start(o,p,{});});
  await p17.keyboard.press('End');await p17.keyboard.type('s');await p17.keyboard.press('Escape');await p17.waitForTimeout(800);
  const L26d=await e17(()=>{const f=__f,o=f.App.pages[0].objs.find(o=>o.type==='text');return {kept:o.inl===f.inlKey(o)&&o.inlS===f.styleKey(o),text:o.text};});
  ok('a legacy edit that was still inlinable keeps its inline write through a session that changes only the text',L26d.kept&&/ss$/.test(L26d.text),L26d);
  /* a key that v1.1.3 left out of step with a rebound font (it differs from the key only in the loaded name) is carried across the rebind too (AI1) */
  const L26e=await e17(async()=>{const f=__f,p=f.App.pages[0],o=p.objs.find(o=>o.type==='text');o.pf={...o.pf,ln:'g_d97_f1'};o.inl=f.inlKey(o);o.inlA=[o.x,o.y];delete o.inlS;o.pf={...o.pf,ln:'g_d99_f1'};const r=await f.Lib.refontPage(p);return {r,keyed:o.inl===f.inlKey(o)};});
  await e17(()=>{const f=__f,p=f.App.pages[0],o=p.objs.find(o=>o.type==='text');f.TextEdit.start(o,p,{});});
  await p17.keyboard.press('End');await p17.keyboard.type('s');await p17.keyboard.press('Escape');await p17.waitForTimeout(800);
  const L26f=await e17(()=>{const f=__f,o=f.App.pages[0].objs.find(o=>o.type==='text');return {kept:o.inl===f.inlKey(o)&&o.inlS===f.styleKey(o),text:o.text};});
  ok('a legacy edit whose key differs only in the font’s old loaded name keeps its inline write through the rebind and a text-only session',L26e.r&&L26e.keyed&&L26f.kept&&/sss$/.test(L26f.text),[L26e,L26f]);
  await e17(()=>{const f=__f,p=f.App.pages[0],o=p.objs.find(o=>o.type==='text');o.pf={...o.pf,ln:'g_d98_f1'};o.inl=f.inlKey(o);});/* the saved file's writer rebinds the font first, as after a reopen: the key is deliberately the one a reopened document has, with the old name, so only refontPage's carry keeps the edit inline */
  const [dlAG1]=await Promise.all([p17.waitForEvent('download',{timeout:30000}),p17.click('#top [data-act="save"]')]);
  const fAG1=path.join(D7,'font-reopened.pdf');await dlAG1.saveAs(fAG1);
  const FAG1=facts(fAG1);
  ok('saved after a reopen: the edit is still written into its line, read in order',/Totally different wordsss\s*Second line here/.test(FAG1.text?.[0]||''),[FAG1.text?.[0]]);
  /* a legacy edit restyled in one session isn't written back inline by a later session that changes only the text (AF1); picking the font a line has is no change (AFN1) */
  const [fc26h]=await Promise.all([p17.waitForEvent('filechooser'),p17.click('#top [data-act="open"]')]);
  await fc26h.setFiles(path.join(D7,'font.pdf'));
  await p17.waitForFunction(()=>__f.App.pages.length===1&&!!document.querySelector('#pages .pw .textLayer span'),null,{timeout:15000});await p17.waitForTimeout(800);
  const pos26h=await at26e('figures'),u26h=await e17(()=>__f.History.undo.length);
  await p17.keyboard.press('e');await p17.mouse.click(pos26h.x,pos26h.y);await p17.waitForTimeout(500);
  await e17(()=>{const f=__f,S=f.TextEdit.on;f.FontPick.apply([S.o],f.App.pages[0],'pdf',null);});
  await p17.keyboard.press('Escape');await p17.waitForTimeout(800);
  const n26h=await e17(u=>({undo:__f.History.undo.length-u,objs:__f.App.pages[0].objs.length}),u26h);
  ok('picking the font a PDF line already has, then leaving without typing, reverts the session',n26h.undo===0&&n26h.objs===0,n26h);
  /* picking another font and then the line's own again is no restyle either (AGN1) */
  await p17.keyboard.press('e');await p17.mouse.click(pos26h.x,pos26h.y);await p17.waitForTimeout(500);
  await e17(()=>{const f=__f,S=f.TextEdit.on,p=f.App.pages[0];f.FontPick.apply([S.o],p,'carlito',null);f.FontPick.apply([S.o],p,'pdf',null);return S.fontSet;});
  await p17.keyboard.press('Escape');await p17.waitForTimeout(800);
  const m26h=await e17(u=>({undo:__f.History.undo.length-u,objs:__f.App.pages[0].objs.length}),u26h);
  ok('picking another font and then the line’s own again, then leaving without typing, reverts the session',m26h.undo===0&&m26h.objs===0,m26h);
  /* the bar's Font menu counts as a font pick too (AI3): Sans, then the line's own font, then leaving reverts */
  await p17.keyboard.press('e');await p17.mouse.click(pos26h.x,pos26h.y);await p17.waitForTimeout(500);
  const fam26j=await e17(()=>{const f=__f,S=f.TextEdit.on,p=f.App.pages[0],fam=S.o.font;f.setTextProp([S.o],p,'font','sans','bar');f.FontPick.apply([S.o],p,'pdf',null);return {fam,fontSet:S.fontSet};});
  await p17.keyboard.press('Escape');await p17.waitForTimeout(800);
  const m26j=await e17(u=>({undo:__f.History.undo.length-u,objs:__f.App.pages[0].objs.length}),u26h);
  ok('picking Sans in the bar and then the line’s own font, then leaving without typing, reverts the session',m26j.undo===0&&m26j.objs===0&&!fam26j.fontSet,[fam26j,m26j]);
  /* ... and Sans alone, in a sans line, is a font change that is kept and saved as a normal text object */
  await p17.keyboard.press('e');await p17.mouse.click(pos26h.x,pos26h.y);await p17.waitForTimeout(500);
  await e17(()=>{const f=__f,S=f.TextEdit.on;f.setTextProp([S.o],f.App.pages[0],'font','sans','bar');});
  await p17.keyboard.press('Escape');await p17.waitForTimeout(800);
  const k26j=await e17(u=>{const o=__f.App.pages[0].objs.find(o=>o.type==='text');return {undo:__f.History.undo.length-u,has:!!o,font:o?.font,pf:!!o?.pf,inl:!!o?.inl};},u26h);
  ok('picking only Sans in the bar on a sans PDF line is kept: one undo entry, a normal text object, not written into the line',k26j.undo===1&&k26j.has&&k26j.font==='sans'&&!k26j.pf&&!k26j.inl,k26j);
  await e17(()=>__f.History.undoNow());await p17.waitForTimeout(500);
  const z26j=await e17(u=>({undo:__f.History.undo.length-u,objs:__f.App.pages[0].objs.length}),u26h);
  ok('that session can be undone back to the untouched line',z26j.undo===0&&z26j.objs===0,z26j);
  await p17.keyboard.press('e');await p17.mouse.click(pos26h.x,pos26h.y);await p17.waitForTimeout(500);
  await p17.keyboard.press('Control+a');await p17.keyboard.type('Quarterly numbers');await p17.keyboard.press('Escape');await p17.waitForTimeout(1000);
  const L26h=await e17(()=>{const f=__f,p=f.App.pages[0],o=p.objs.find(o=>o.type==='text');const r={size:o.size,had:!!o.inl,inlA:!!o.inlA};delete o.inlS;o.inl=f.inlKey(o);o.inlA=[o.x,o.y];/* as saved before v1.1.4 */return r;});
  await e17(()=>{const f=__f,p=f.App.pages[0],o=p.objs.find(o=>o.type==='text');f.TextEdit.start(o,p,{});f.setTextProp([o],p,'size',o.size+10,'bar');});
  await p17.keyboard.press('Escape');await p17.waitForTimeout(600);
  const s1h=await e17(()=>{const o=__f.App.pages[0].objs.find(o=>o.type==='text');return {inl:!!o.inl,inlS:o.inlS,size:o.size};});
  await e17(()=>{const f=__f,p=f.App.pages[0],o=p.objs.find(o=>o.type==='text');f.TextEdit.start(o,p,{});});
  await p17.keyboard.press('End');await p17.keyboard.type('s');await p17.keyboard.press('Escape');await p17.waitForTimeout(800);
  const s2h=await e17(()=>{const o=__f.App.pages[0].objs.find(o=>o.type==='text');return {inl:!!o.inl,inlS:o.inlS,text:o.text,size:o.size};});
  const [dl26h]=await Promise.all([p17.waitForEvent('download',{timeout:30000}),p17.click('#top [data-act="save"]')]);
  const f26h=path.join(D7,'font-legacy.pdf');await dl26h.saveAs(f26h);
  const F26h=facts(f26h,{ops:1}),sz26h=(F26h.ops?.[0]||[]).filter(o=>o[0]==='Tf').map(o=>o[1][0]);
  ok('a legacy edit restyled in one session stays restyled through a later session that changes only the text: not written back inline, saved at the new size',L26h.had&&!s1h.inl&&!s2h.inl&&/numberss$/.test(s2h.text)&&sz26h.some(z=>Math.abs(z-(L26h.size+10))<0.6)&&/numberss/.test(F26h.text?.[0]||''),[L26h,s1h,s2h,sz26h,F26h.text?.[0]]);
  /* the same when the size is changed in the Inspector, outside a session */
  const L26i=await e17(()=>{const f=__f,p=f.App.pages[0],o=p.objs.find(o=>o.type==='text');o.size-=10;delete o.inlS;o.inl=f.inlKey(o);o.inlA=[o.x,o.y];f.TextEdit.start(o,p,{});return {size:o.size};});
  await p17.keyboard.press('Escape');await p17.waitForTimeout(500);
  await e17(()=>{const f=__f,p=f.App.pages[0],o=p.objs.find(o=>o.type==='text');f.setTextProp([o],p,'size',o.size+10,'bar');f.TextEdit.start(o,p,{});});
  await p17.keyboard.press('End');await p17.keyboard.type('t');await p17.keyboard.press('Escape');await p17.waitForTimeout(800);
  const s3h=await e17(()=>{const o=__f.App.pages[0].objs.find(o=>o.type==='text');return {inl:!!o.inl,text:o.text};});
  ok('a legacy edit resized in the Inspector between sessions isn’t written back inline by the next text-only session',!s3h.inl&&/numbersst$/.test(s3h.text),[L26i,s3h]);
  /* ----- A narrowed inline edit keeps the spaces around the changed word (AH1): the line's characters sit where the PDF's font puts them, and the write never takes a space outside the changed span ----- */
  const [fc26w]=await Promise.all([p17.waitForEvent('filechooser'),p17.click('#top [data-act="open"]')]);
  await fc26w.setFiles(path.join(D7,'garden.pdf'));
  await p17.waitForFunction(()=>__f.App.pages.length===1&&!!document.querySelector('#pages .pw .textLayer span'),null,{timeout:15000});await p17.waitForTimeout(800);
  const at26w=re=>e17(async re=>{const p=__f.App.pages[0],m=await __f.TextModel.get(p),r=__f.Viewer.views.get(p.id).wrap.getBoundingClientRect(),z=__f.App.z,l=m.lines.find(l=>new RegExp(re).test(l.text));return l&&{x:r.left+(l.ux0+40)*z,y:r.top+(l.uy-0.3*l.size)*z,text:l.text};},re);
  const ed26w=async(re,text)=>{const q=await at26w(re);await p17.keyboard.press('e');await p17.mouse.click(q.x,q.y);await p17.waitForTimeout(500);await p17.keyboard.press('Control+a');await p17.keyboard.type(text);await p17.keyboard.press('Escape');await p17.waitForTimeout(900);return q.text;};
  await ed26w('tomatoes','The tomatoes did well this year, the peas less so.');
  const o26w=await e17(()=>{const f=__f,p=f.App.pages[0],o=p.objs.find(o=>o.type==='text'&&/^peas/.test(o.text)),I=o&&f.PdfFonts.of(o);return o&&I&&{x:o.x,inl:!!o.inl&&o.inl===f.inlKey(o),text:o.text};});
  await ed26w('Next meeting','Last meeting: the first Tuesday of the month.');
  await ed26w('Lilli','Lilli will fill all hills  and  peas less so.');
  await ed26w('meeting ends','The meeting ends at noon later');
  const C0w=facts(path.join(D7,'garden.pdf'),{chars:1}).chars?.[0]||[],T0w=C0w.map(c=>c[0]).join(''),b0w=C0w[T0w.indexOf('beans')-1]?.[3];/* the space before it ends where 'b' starts */
  const [dl26w]=await Promise.all([p17.waitForEvent('download',{timeout:30000}),p17.click('#top [data-act="save"]')]);
  const f26w=path.join(D7,'garden-saved.pdf');await dl26w.saveAs(f26w);const F26w=facts(f26w,{chars:1}),C26w=F26w.chars?.[0]||[];
  const gap26w=(s1,s2)=>{/* the gap between the end of the first occurrence of word s1 and the start of the next s2 */const t=C26w.map(c=>c[0]).join(''),k=t.indexOf(s1),j=k<0?-1:t.indexOf(s2,k+s1.length);return j<0?null:C26w[j][1]-C26w[k+s1.length-1][3];};
  const sp26w=0.318*12;
  ok('a narrowed inline edit sits where the PDF font puts the word it narrows to, and the saved file keeps the space before it',o26w&&o26w.inl&&b0w!=null&&Math.abs(o26w.x-b0w)<0.5&&(gap26w('the','peas')??0)>=0.8*sp26w,[o26w,b0w,gap26w('the','peas'),(F26w.text?.[0]||'').slice(0,60)]);
  ok('a changed word at the start of a line and one at the end are saved whole, with the line’s other words',/Last meeting: the first Tuesday of the month\./.test((F26w.text?.[0]||'').replace(/\s+/g,' '))&&/The meeting ends at noon later/.test((F26w.text?.[0]||'').replace(/\s+/g,' ')),F26w.text?.[0]);
  ok('a word changed right after two spaces keeps both, and the two before the next word: the gaps are two spaces wide',(gap26w('hills','and')??0)>=0.8*2*sp26w&&(gap26w('and','peas')??0)>=0.8*2*sp26w,[gap26w('hills','and'),gap26w('and','peas'),F26w.text?.[0]]);
  /* ----- The pick keeps every replaced glyph and no outside space (AJ1, AJ2) ----- */
  /* AJ1: a line with word spacing (Tw 2): lineRefine spreads the spacing over all glyphs, so its estimate of the first replaced glyph is off by about 1.1 pt, more than 0.08 em but less than the 0.15 em reach the cover's own glyphs keep. 'did' is picked and replaced, the cover's counts match the pick (spaces aren't counted), and the editor and the saved file agree. */
  const [fc26x]=await Promise.all([p17.waitForEvent('filechooser'),p17.click('#top [data-act="open"]')]);
  await fc26x.setFiles(path.join(D7,'gardentw.pdf'));
  await p17.waitForFunction(()=>__f.App.pages.length===1&&!!document.querySelector('#pages .pw .textLayer span'),null,{timeout:15000});await p17.waitForTimeout(800);
  await ed26w('tomatoes','The tomatoes grew well this year, the beans less so.');
  const g26x=await e17(()=>{const f=__f,p=f.App.pages[0],pt=p.objs.find(o=>o.type==='patch'&&o.base?.length),c=f.Viewer.views.get(p.id).canvas,n=pt&&c?._covers?.get(pt.id);return pt&&{cc:pt.base.reduce((k,b)=>k+(b[5]||0),0),n:n?n.size:0,see:!!document.querySelector('.ob[data-oid="'+pt.id+'"]')?.classList.contains('see')};});
  const [dl26x]=await Promise.all([p17.waitForEvent('download',{timeout:30000}),p17.click('#top [data-act="save"]')]);
  const f26x=path.join(D7,'gardentw-saved.pdf');await dl26x.saveAs(f26x);const T26x=(facts(f26x).text?.[0]||'').replace(/\s+/g,' ');
  ok('a replaced first glyph that the font-width estimate misses by more than 0.08 em is still replaced, on screen and in the saved file',/The tomatoes grew well this year, the beans less so\./.test(T26x)&&!/dgrew/.test(T26x)&&g26x&&g26x.cc>0&&g26x.n===g26x.cc&&g26x.see,[g26x,T26x]);
  /* AJ2: the same line with the estimate from lineChars alone (lineRefine marked done before the edit closes, as for a run it can't refine), which puts 'beans' about 2.2 pt left of the font's position: the space before it is within the 0.15 em reach but is no part of the replaced span, so the pick leaves it by its character. Without that rejection the new word starts at the space and the saved gap is 0. */
  const [fc26y]=await Promise.all([p17.waitForEvent('filechooser'),p17.click('#top [data-act="open"]')]);
  await fc26y.setFiles(path.join(D7,'garden.pdf'));
  await p17.waitForFunction(()=>__f.App.pages.length===1&&!!document.querySelector('#pages .pw .textLayer span'),null,{timeout:15000});await p17.waitForTimeout(800);
  const q26y=await at26w('tomatoes');
  await p17.keyboard.press('e');await p17.mouse.click(q26y.x,q26y.y);await p17.waitForTimeout(500);
  const rf26y=await e17(()=>{const f=__f,S=f.TextEdit.on,I=S&&f.EditKeep.get(S.o);if(I) I.C.rf=true;return !!I;});
  await p17.keyboard.press('Control+a');await p17.keyboard.type('The tomatoes did well this year, the peas less so.');await p17.keyboard.press('Escape');await p17.waitForTimeout(900);
  const o26y=await e17(()=>{const f=__f,p=f.App.pages[0],o=p.objs.find(o=>o.type==='text'&&/^peas/.test(o.text));return o&&{inl:!!o.inl&&o.inl===f.inlKey(o)};});
  const [dl26y]=await Promise.all([p17.waitForEvent('download',{timeout:30000}),p17.click('#top [data-act="save"]')]);
  const f26y=path.join(D7,'garden-fallback-saved.pdf');await dl26y.saveAs(f26y);const F26y=facts(f26y,{chars:1}),C26y=F26y.chars?.[0]||[],t26y=C26y.map(c=>c[0]).join(''),k26y=t26y.indexOf('the peas'),g26y=k26y<0?null:C26y[k26y+4][1]-C26y[k26y+2][3];
  ok('with the line’s characters estimated, not refined, the space before a replaced word is not picked with it',rf26y&&o26y&&o26y.inl&&g26y!=null&&g26y>=0.8*sp26w,[rf26y,o26y,g26y,(F26y.text?.[0]||'').slice(0,60)]);
  /* ----- Grapheme clusters in the PDF's own text (v1.4.0): an edit never keeps half a cluster, and the saved text has no lone mark or surrogate ----- */
  {const LONE=/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;
   const [fc26g]=await Promise.all([p17.waitForEvent('filechooser'),p17.click('#top [data-act="open"]')]);
   await fc26g.setFiles(path.join(D7,'garden.pdf'));
   await p17.waitForFunction(()=>__f.App.pages.length===1&&!!document.querySelector('#pages .pw .textLayer span'),null,{timeout:15000});await p17.waitForTimeout(800);
   await ed26w('tomatoes','The tomatoes did we\u0301ll this year, the beans less so.');
   const o26g=await e17(()=>{const f=__f,p=f.App.pages[0],pt=p.objs.find(o=>o.type==='patch'&&o.base?.length),o=pt&&p.objs.find(x=>x.type==='text'&&x.patch===pt.id);return o&&{text:o.text,cc:pt.base.reduce((k,b)=>k+(b[5]||0),0),w:o.w};});
   const [dl26g]=await Promise.all([p17.waitForEvent('download',{timeout:30000}),p17.click('#top [data-act="save"]')]);
   const f26g=path.join(D7,'garden-cluster-saved.pdf');await dl26g.saveAs(f26g);const F26g=facts(f26g,{chars:1}),C26g=F26g.chars?.[0]||[],t26g=C26g.map(c=>c[0]).join(''),j26g=t26g.indexOf('ll this year');
   ok('a decomposed é typed into "well" is one edit of just the e glyph: the new object holds e + U+0301 (never a lone mark), the cover counts one glyph, and "ll this year" stays as the PDF\u2019s own glyphs',!!o26g&&o26g.text==='e\u0301'&&o26g.text.length===2&&o26g.cc===1&&j26g>0&&!/^\p{M}/u.test(o26g.text),[o26g,t26g.slice(0,40)]);
   ok('the saved file has no lone combining mark',C26g.length>20&&!C26g.some(c=>/^\p{M}$/u.test(c[0])),C26g.map(c=>c[0]).join(''));
   ok('after a decomposed é typed into "well", the "l" starts at or after the right edge of the box before it, and pdfium reads "wéll" with the NFC é',j26g>0&&C26g[j26g][1]>=C26g[j26g-1][3]-0.3&&/did w\u00E9ll this year/.test(t26g),[j26g,C26g.slice(Math.max(0,j26g-3),j26g+1),t26g.slice(0,40)]);
   /* Find and Redact over a cluster in the PDF's own text (X3): PDF.js 3.11 keeps e + U+0301 as two units, so a match 'we' ends inside the é */
   const [fc26c]=await Promise.all([p17.waitForEvent('filechooser'),p17.click('#top [data-act="open"]')]);
   await fc26c.setFiles(path.join(D7,'cafe.pdf'));
   await p17.waitForFunction(()=>__f.App.pages.length===1&&!!document.querySelector('#pages .pw .textLayer span'),null,{timeout:15000});await p17.waitForTimeout(800);
   const fd26c=async q=>{await e17(q=>{const F=__f.Find;F.open();F.inp.value=q;F.run();},q);await p17.waitForFunction(()=>!__f.Find.busy,null,{timeout:10000});return e17(()=>__f.Find.hits.map(h=>({t:h.text,q:h.quads})));};
   const hw26c=await fd26c('we'),hl26c=await fd26c('ll');
   ok('Find: a match that ends inside a decomposed é covers the whole é (its quad ends where the next "l" starts)',hw26c.length===1&&hl26c.length===1&&Math.abs(hw26c[0].q[0][2]-hl26c[0].q[0][0])<0.5,[hw26c,hl26c]);
   /* that end edge is the é's end by pfx's design (a cluster's whole width sits on its first unit), so it can't show quadsOf's snapping; the start edge can (review round 2): a match from the é's mark ('́ll') must start where 'w' ends */
   const hm26c=await fd26c('́ll'),hv26c=await fd26c('w');
   ok('Find: a match that starts inside a decomposed é covers the whole é (its quad starts where "w" ends)',hm26c.length===1&&hv26c.length===1&&Math.abs(hm26c[0].q[0][0]-hv26c[0].q[0][2])<0.5,[hm26c,hv26c]);
   await fd26c('́ll');await e17(()=>{const f=__f;f.Redact.markHits();f.Find.close();f.Redact.apply();});
   await p17.waitForSelector('.dlg footer .btn.danger');await p17.click('.dlg footer .btn.danger');
   await p17.waitForFunction(()=>__f.App.pages[0].objs.some(o=>o.type==='redbox'),null,{timeout:20000});await p17.waitForTimeout(500);
   const [dl26c]=await Promise.all([p17.waitForEvent('download',{timeout:30000}),p17.click('#top [data-act="save"]')]);
   const f26c=path.join(D7,'cafe-redacted.pdf');await dl26c.saveAs(f26c);const C26c=facts(f26c,{chars:1}).chars?.[0]||[],t26c=C26c.map(c=>c[0]).join('');
   const w26c=t26c.indexOf('w'),mid26c=w26c<0?'':t26c.slice(w26c+1,t26c.lastIndexOf('done'));/* the model's widths can cost a neighbour, so only the w, the tail and what lies between are asserted */
   ok('Redact of that match takes the whole é with it: the "w" stays, no lone e or mark is left after it, only the untouched "Café" keeps its mark, and the text ends in "done"',C26c.length>5&&C26c.filter(c=>/^\p{M}$/u.test(c[0])).length===1&&w26c>0&&!/[é]/.test(mid26c)&&/done$/.test(t26c),t26c+' | '+C26c.filter(c=>/^\p{M}$/u.test(c[0])).length);
   const [fc26k]=await Promise.all([p17.waitForEvent('filechooser'),p17.click('#top [data-act="open"]')]);
   await fc26k.setFiles(path.join(D7,'garden.pdf'));
   await p17.waitForFunction(()=>__f.App.pages.length===1&&!!document.querySelector('#pages .pw .textLayer span'),null,{timeout:15000});await p17.waitForTimeout(800);
   await ed26w('tomatoes','The tomatoes did we\u{1F600}ll this year, the beans less so.');
   const o26k=await e17(()=>{const p=__f.App.pages[0];return p.objs.filter(o=>o.type==='text').map(o=>o.text);});
   const [dl26k]=await Promise.all([p17.waitForEvent('download',{timeout:30000}),p17.click('#top [data-act="save"]')]);
   const f26k=path.join(D7,'garden-emoji-saved.pdf');await dl26k.saveAs(f26k);const T26k=facts(f26k).text?.[0]||'';
   ok('an emoji typed mid-word leaves no lone surrogate in the edit or in the saved text, and the rest of the line is kept',o26k.length>=1&&!o26k.some(t=>LONE.test(t))&&!LONE.test(T26k)&&/this year, the beans less so/.test(T26k.replace(/\s+/g,' ')),[o26k,T26k.slice(0,80)]);
   /* the panel's warning for an object in the PDF's own font lists only what the font lacks (G17): the emoji typed mid-word */
   const uo26=await e17(()=>__f.App.pages[0].objs.filter(o=>o.type==='text').map(o=>({t:o.text,pf:!!o.pf,u:__fg.unsavableOf(o)})));
   ok('an edit in the PDF\u2019s own font lists just the character that font lacks (the emoji), as one entry',uo26.some(x=>x.pf&&x.u.length===1&&x.u[0]==='\u{1F600}')&&uo26.every(x=>x.u.every(c=>c==='\u{1F600}')),uo26);
   /* the writer's "?" per cluster (C3), the panel's warning (C2), and the notes in Download, Print, page images and Text (C4 to C6) */
   const [fc26m]=await Promise.all([p17.waitForEvent('filechooser'),p17.click('#top [data-act="open"]')]);
   await fc26m.setFiles(path.join(D7,'test.pdf'));
   await p17.waitForFunction(()=>__f.App.pages.length>=1&&!!document.querySelector('#pages .pw'),null,{timeout:15000});await p17.waitForTimeout(500);
   const FAMX='\u{1F468}\u200D\u{1F469}\u200D\u{1F467}',mk26m=(text,tw)=>e17(([text,tw])=>{const f=__f,p=f.App.pages[0],o=__fi.mkText(p,text,false);Object.assign(o,{size:18,w:300,x:60,y:400,font:'sans'});if(tw) o.tw=tw;o.h=f.layoutText(o).H;f.History.push('Add text');p.objs.push(o);f.objsChanged(p);f.Sel.set(p.id,[o.id]);return o.id;},[text,tw]);
   const clr26m=()=>e17(()=>{const p=__f.App.pages[0];__f.History.push('Remove');p.objs=p.objs.filter(o=>o.type!=='text');__f.objsChanged(p);document.querySelectorAll('.toast').forEach(t=>t.remove());});
   const warn26m=()=>e17(()=>({w:document.querySelector('.ppi.low')?.textContent||'',n:__fg.unsavableOf(__f.App.pages[0].objs.find(o=>o.type==='text'))}));
   const wide26=async n=>{if(!process.env.SHOTS) return;const vp=p17.viewportSize();await p17.setViewportSize({width:2400,height:vp.height});await p17.waitForTimeout(700);await SHOT(p17,n);await p17.setViewportSize(vp);await p17.waitForTimeout(500);};/* a very wide window too (D4) */
   await mk26m('x'+FAMX+' \u0141 x');await p17.waitForTimeout(400);
   const wa26=await warn26m();
   const sc26=()=>e17(()=>document.querySelector('.ppi.low')?.scrollIntoView({block:'center'}));/* the panel scrolls: show its warning line, not the cut-off bottom */
   await sc26();await p17.waitForTimeout(200);
   await SHOT(p17,'s-grapheme-warning.png');
   if(process.env.SHOTS){const vp26=p17.viewportSize();await p17.setViewportSize({width:2400,height:vp26.height});await p17.waitForTimeout(700);await sc26();await p17.waitForTimeout(200);await SHOT(p17,'s-grapheme-warning-wide.png');await p17.setViewportSize(vp26);await p17.waitForTimeout(500);}
   const [dl26m]=await Promise.all([p17.waitForEvent('download',{timeout:30000}),p17.click('#top [data-act="save"]')]);
   const f26m=path.join(D7,'cluster-q.pdf');await dl26m.saveAs(f26m);const T26m=(facts(f26m).text?.[0]||'').replace(/\s+/g,' '),ts26m=await e17(()=>[...document.querySelectorAll('.toast')].map(t=>t.textContent).join(' | '));
   ok('a family and an \u0141 in a standard font: the panel lists 2 entries (the family once), the toast says 2 characters became "?", and the file reads "? ? x"',wa26.n.length===2&&wa26.n[0]===FAMX&&/\u0141/.test(wa26.w)&&!/\u200D/.test(wa26.w.replace(FAMX,''))&&/2 characters the standard fonts can\u2019t show became \u201C\?\u201D/.test(ts26m)&&/x\? \? x/.test(T26m),[wa26,ts26m,T26m]);
   await clr26m();
   await mk26m('x'+FAMX+' \u0141 x','carlito');await p17.waitForTimeout(400);
   const wb26=await warn26m();
   const [dl26n]=await Promise.all([p17.waitForEvent('download',{timeout:30000}),p17.click('#top [data-act="save"]')]);
   const f26n=path.join(D7,'cluster-twin.pdf');await dl26n.saveAs(f26n);const T26n=(facts(f26n).text?.[0]||'').replace(/\s+/g,' '),ts26n=await e17(()=>[...document.querySelectorAll('.toast')].map(t=>t.textContent).join(' | '));
   ok('the same text in a twin: the panel lists only the family, the saved file keeps the \u0141, and the Save toast count equals the panel\u2019s entries',wb26.n.length===1&&wb26.n[0]===FAMX&&!/\u0141/.test(wb26.w)&&/1 character the standard fonts can\u2019t show became/.test(ts26n)&&/x\? \u0141 x/.test(T26n),[wb26,ts26n,T26n]);
   await clr26m();
   await mk26m('x'+FAMX+' y');
   await e17(()=>{window.__prN=0;window.print=()=>{window.__prN++;};});
   await e17(()=>__f.Print.run(__f.App.pages,72));
   const pn26=await e17(()=>({n:window.__prN,t:[...document.querySelectorAll('.toast')].map(t=>t.textContent).join(' | ')}));
   await SHOT(p17,'s-grapheme-print-toast.png');await wide26('s-grapheme-print-toast-wide.png');
   await e17(()=>window.dispatchEvent(new Event('afterprint')));await clr26m();
   await mk26m('plain text only');
   await e17(()=>__f.Print.run(__f.App.pages,72));
   const pp26=await e17(()=>[...document.querySelectorAll('.toast')].map(t=>t.textContent).join(' | '));
   await e17(()=>window.dispatchEvent(new Event('afterprint')));
   ok('Print says how many characters print as "?" only when there were some',pn26.n===1&&/1 character the standard fonts can\u2019t show prints as \u201C\?\u201D/.test(pn26.t)&&!/prints? as/.test(pp26),[pn26,pp26]);
   await clr26m();await mk26m('x'+FAMX+' \u0141 y');/* two clusters: the verb agrees (review round 2) */
   await e17(()=>__f.Print.run(__f.App.pages,72));
   const pt26=await e17(()=>[...document.querySelectorAll('.toast')].map(t=>t.textContent).join(' | '));
   await e17(()=>window.dispatchEvent(new Event('afterprint')));
   ok('Print with two characters that print as "?" says "2 characters \u2026 print as"',/2 characters the standard fonts can\u2019t show print as \u201C\?\u201D/.test(pt26)&&!/prints as/.test(pt26),pt26);
   await clr26m();await mk26m('x'+FAMX+' y');
   await e17(()=>{window.__svB=[];window.__svF=__fg.Save.file;__fg.Save.file=async(b,n)=>{window.__svB.push([b,n]);return true;};});
   await e17(()=>{__fg.Exp.pageImages();});
   await p17.waitForSelector('.dlg footer .btn.primary');await p17.waitForTimeout(400);await p17.click('.dlg footer .btn.primary');
   await p17.waitForFunction(()=>window.__svB.length&&[...document.querySelectorAll('.toast')].some(t=>/saved as/.test(t.textContent)),null,{timeout:60000});
   const pi26=await e17(()=>[...document.querySelectorAll('.toast')].map(t=>t.textContent).join(' | '));
   await SHOT(p17,'s-grapheme-pageimg-toast.png');
   await wide26('s-grapheme-pageimg-toast-wide.png');
   await e17(()=>{document.querySelectorAll('.toast').forEach(t=>t.remove());window.__svB=[];return __fg.Exp.text();});
   await p17.waitForFunction(()=>window.__svB.length,null,{timeout:60000});await p17.waitForTimeout(300);
   const tx26=await e17(async()=>({t:await window.__svB[0][0].text(),toast:[...document.querySelectorAll('.toast')].map(t=>t.textContent).join(' | ')}));
   ok('page images and Text export add the "?" note to their toast, and the .txt holds the "?"',/1 character the standard fonts can\u2019t show became \u201C\?\u201D/.test(pi26)&&/x\? y/.test(tx26.t.replace(/\s+/g,' '))&&/became \u201C\?\u201D/.test(tx26.toast),[pi26,tx26]);
   /* N5: a text edit whose original text stays in the file: Text export names it in its toast, as the Download does */
   await e17(()=>{const p=__f.App.pages[0];__f.History.push('Edit text');p.objs.unshift({id:'ptU26',type:'patch',x:60,y:700,w:100,h:14,rot:0,rects:[[0,0,100,14,'#ffffff']],lines:['lzz26']});__f.objsChanged(p);document.querySelectorAll('.toast').forEach(t=>t.remove());window.__svB=[];return __fg.Exp.text();});
   await p17.waitForFunction(()=>window.__svB.length,null,{timeout:60000});await p17.waitForTimeout(300);
   const un26=await e17(()=>[...document.querySelectorAll('.toast')].map(t=>t.textContent).join(' | '));
   await e17(()=>{const p=__f.App.pages[0];__f.History.push('Remove');p.objs=p.objs.filter(o=>o.id!=='ptU26');__f.objsChanged(p);});
   ok('Text export names the original text of a text edit that stays in the file, as the Download does',/the original text under one text edit stays in the file/.test(un26),un26);
   await e17(()=>{__fg.Save.file=window.__svF;});await clr26m();
   /* inline's advance is the text it wrote (G6): the written characters are read back from the operation and summed with the widths and spacing inline uses; Tc counts once per written character and Tw on written spaces */
   const adv=await e17(async()=>{
    const f=__f,out={};
    for(const [name,text] of [['plain','ab c'],['tab','a\tb'],['family','x\u{1F468}\u200D\u{1F469}\u200D\u{1F467}\u200D\u{1F466}y'],['decomposed','e\u0301 e']]){
     const w=new f.PdfWriter('t');w.doc=await PDFLib.PDFDocument.create();const pg=w.doc.addPage(),g=new __fg.PageOps(w,pg),o={type:'text',text,font:'sans',size:10};
     const rec={fn:'F1',fs:10,tc:1,tw:2,th:1},r=await g.inline(o,rec),hex=[...r.ops.matchAll(/<([0-9A-Fa-f]*)>\s*Tj/g)].map(m=>m[1]).join(''),ch=[];
     for(let i=0;i+1<hex.length;i+=2) ch.push(String.fromCharCode(parseInt(hex.slice(i,i+2),16)));
     let exp=0;for(const c of ch) exp+=(f.Measure.w(c,{...o,size:1})*10+1+(c===' '?2:0));
     out[name]={adv:r.adv,exp,written:ch.join('')};
    }
    return out;});
   ok('PageOps.inline advances by what it wrote: Tc once per written character, Tw on written spaces (a tab is written as a space)',Object.values(adv).every(v=>Math.abs(v.adv-v.exp)<1e-6)&&adv.tab.written==='a b'&&adv.family.written==='x?y'&&adv.decomposed.written==='é e',adv);
   ok('inline writes a family as one "?" with one Tc, and a decomposed e + U+0301 as the NFC é with one Tc',adv.family.written.length===3&&Math.abs(adv.family.adv-(adv.family.exp))<1e-6&&adv.decomposed.written.length===3,adv);
  }
  /* ----- Ligature glyphs in the counts (AK2) ----- */
  const [fc26l]=await Promise.all([p17.waitForEvent('filechooser'),p17.click('#top [data-act="open"]')]);
  await fc26l.setFiles(path.join(D7,'ligs.pdf'));
  await p17.waitForFunction(()=>__f.App.pages.length===1&&!!document.querySelector('#pages .pw .textLayer span'),null,{timeout:15000});await p17.waitForTimeout(800);
  await ed26w('first','The best official report was late.');
  await ed26w('tidy','Every desk is tidy now!');
  const l26l=await e17(()=>{const f=__f,p=f.App.pages[0];return p.objs.filter(o=>o.type==='patch'&&o.base?.length).map(pt=>{const o=p.objs.find(x=>x.type==='text'&&x.patch===pt.id);return {cc:pt.base.reduce((k,b)=>k+(b[5]||0),0),see:!!document.querySelector('.ob[data-oid="'+pt.id+'"]')?.classList.contains('see'),inl:!!(o&&o.inl),text:o&&o.text};});});
  const [dl26l]=await Promise.all([p17.waitForEvent('download',{timeout:30000}),p17.click('#top [data-act="save"]')]);
  const f26l=path.join(D7,'ligs-saved.pdf');await dl26l.saveAs(f26l);const T26l=(facts(f26l).text?.[0]||'').replace(/\s+/g,' ');
  const ord26l=await e17(async()=>{const rd=async u=>{const d=await (await fetch(u)).arrayBuffer(),pg=await (await pdfjsLib.getDocument({data:d}).promise).getPage(1);return {t:(await pg.getTextContent()).items.map(i=>i.str).join(' ').replace(/\s+/g,' '),bt:(await pg.getOperatorList()).fnArray.filter(f=>f===pdfjsLib.OPS.beginText).length};},s=await rd('ligs-saved.pdf'),o=await rd('ligs.pdf');return {t:s.t,bt:s.bt,bt0:o.bt};});
  /* (read in order: an edit written as a separate object comes after the lines of the original content, so the first line's edit is found before the second's only when it was written inline; the second line is the last of the content, so for its edit the count of text objects (beginText) must stay the original's: a separately drawn object adds its own) */
  ok('lines with ligature glyphs are fully counted: a narrowed edit and a whole-line edit both go see-through and are written inline',l26l.length===2&&l26l.every(x=>x.see&&x.inl)&&/The best official report was late\./.test(T26l)&&/Every desk is tidy now!/.test(T26l)&&/The best official report was late\.\s*Every desk is tidy now!/.test(ord26l.t)&&ord26l.bt===ord26l.bt0&&ord26l.bt0>0,[l26l,T26l,ord26l]);
  /* ----- A cover saved by an earlier version counts spaces as before (AL3) ----- */
  const [fc26o]=await Promise.all([p17.waitForEvent('filechooser'),p17.click('#top [data-act="open"]')]);
  await fc26o.setFiles(path.join(D7,'ligs.pdf'));
  await p17.waitForFunction(()=>__f.App.pages.length===1&&!!document.querySelector('#pages .pw .textLayer span'),null,{timeout:15000});await p17.waitForTimeout(800);
  await ed26w('first','Every desk is tidy now!');
  const g26o=await e17(()=>{const f=__f,p=f.App.pages[0],pt=p.objs.find(o=>o.type==='patch'&&o.base?.length);if(!pt) return null;const had=pt.gm===1;delete pt.gm;pt.base[0][5]=30;/* the non-space characters of 'The first official report was late.', as v1.1.3 stored */f.markDirty();f.Viewer.refresh(p);return {had,n:pt.base[0].length};});
  await p17.waitForTimeout(1200);
  const [dl26o]=await Promise.all([p17.waitForEvent('download',{timeout:30000}),p17.click('#top [data-act="save"]')]);
  const f26o=path.join(D7,'ligs-old-saved.pdf');await dl26o.saveAs(f26o);const F26o=facts(f26o,{ops:1}),T26o=(F26o.text?.[0]||'').replace(/\s+/g,' '),w26o=(F26o.ops?.[0]||[]).some(o=>o[0]==='rg'&&o[1].length===3&&o[1].every(v=>v>0.99));/* a white cover drawn */
  const o26o=await e17(()=>{const p=__f.App.pages[0],pt=p.objs.find(o=>o.type==='patch'&&o.base?.length),o=pt&&p.objs.find(x=>x.type==='text'&&x.patch===pt.id);return {inl:!!o?.inl,gm:pt?.gm};});
  const ord26o=await e17(async()=>{const d=await (await fetch('ligs-old-saved.pdf')).arrayBuffer(),doc=await pdfjsLib.getDocument({data:d}).promise,tc=await (await doc.getPage(1)).getTextContent();return tc.items.map(i=>i.str).join('|');});
  /* no white cover in the file (bump) and written into its line, read in order, before the second line (P.n): each of the two branches of the unmarked count fails it alone (the screen's, textGate, below: ligs.pdf's spaces aren't drawn on screen, so only a direct call reaches it) */
  ok('a cover made before v1.1.4 (no gm mark, its count the non-space characters) is still skipped and written inline: its spaces count as they did',g26o&&g26o.had&&o26o.inl&&!w26o&&o26o.gm===undefined&&/Every desk is tidy now!\s*\|?\s*The o/.test(ord26o.replace(/\|/g,' ').replace(/\s+/g,' '))&&/Every desk is tidy now!/.test(T26o),[g26o,o26o,w26o,ord26o,T26o]);
  /* the on-screen count (textGate): a whitespace glyph on the baseline counts for a cover without gm, not for one with it */
  const tg26o=await e17(()=>{const run=gm=>{const calls=[],ctx={getTransform:()=>({a:1,b:0,c:0,d:1,e:0,f:0}),fillText:(...a)=>calls.push(a),strokeText(){},fill(){},stroke(){},drawImage(){}},cnt=new Map(),cov={id:'c1',base:[[0,0,100,0,12,5,0.15,0.15,0,0]]};if(gm) cov.gm=1;__f.textGate(ctx,[cov],1,cnt);ctx.fillText('a',10,0);ctx.fillText(' ',20,0);return {n:cnt.get('c1')?.size||0,drawn:calls.length};};return {old:run(false),now:run(true)};});
  ok('the screen counts a space glyph for a cover made before v1.1.4 and not for one with the gm mark',tg26o.old.n===2&&tg26o.now.n===1&&tg26o.old.drawn===0&&tg26o.now.drawn===0,tg26o);
  /* ----- A missed edge glyph keeps the cover (AK4) ----- */
  const [fc26m]=await Promise.all([p17.waitForEvent('filechooser'),p17.click('#top [data-act="open"]')]);
  await fc26m.setFiles(path.join(D7,'gardentw.pdf'));
  await p17.waitForFunction(()=>__f.App.pages.length===1&&!!document.querySelector('#pages .pw .textLayer span'),null,{timeout:15000});await p17.waitForTimeout(800);
  await ed26w('tomatoes','The tomatoes grew well this year, the beans less so.');
  const m26m=await e17(()=>{const f=__f,p=f.App.pages[0],pt=p.objs.find(o=>o.type==='patch'&&o.base?.length);if(!pt) return null;const o=p.objs.find(x=>x.type==='text'&&x.patch===pt.id);for(const b of pt.base){b[0]+=3.6;b[2]+=3.6;}return {inl:!!o?.inl,base:pt.base,txt:o.text};});/* the first replaced glyph now lies 0.3 em before the cover's start */
  const [dl26m]=await Promise.all([p17.waitForEvent('download',{timeout:30000}),p17.click('#top [data-act="save"]')]);
  const f26m=path.join(D7,'gardentw-miss-saved.pdf');await dl26m.saveAs(f26m);const F26m=facts(f26m,{ops:1}),T26m=(F26m.text?.[0]||'').replace(/\s+/g,' ');
  const w26m=/* (the old 'd' stays in the text layer under the white cover) */(F26m.ops?.[0]||[]).some(o=>o[0]==='rg'&&o[1].length===3&&o[1].every(v=>v>0.99));
  ok('a replaced glyph the pick misses keeps the cover and blocks the inline write: the new word is not written inline beside the old letter',m26m&&m26m.inl&&w26m&&/grew well this year/.test(T26m),[m26m,w26m,T26m]);
  /* ----- Edits on pages that haven't rendered since a switch back still get their PDF font when saving (AC1) ----- */
  const [fc26d]=await Promise.all([p17.waitForEvent('filechooser'),p17.click('#top [data-act="open"]')]);
  await fc26d.setFiles(path.join(D7,'font3.pdf'));
  await p17.waitForFunction(()=>__f.App.pages.length===3&&!!document.querySelector('#pages .pw .textLayer span'),null,{timeout:15000});await p17.waitForTimeout(800);
  await e17(()=>{__f.goToPage(2);});await p17.waitForFunction(()=>!!__f.Viewer.views.get(__f.App.pages[2].id)?.canvas&&!!__f.Viewer.views.get(__f.App.pages[2].id).pg.querySelector('.textLayer span'),null,{timeout:15000});await p17.waitForTimeout(600);
  const fp17d=await e17(async()=>{const p=__f.App.pages[2],m=await __f.TextModel.get(p),r=__f.Viewer.views.get(p.id).wrap.getBoundingClientRect(),z=__f.App.z,l=m.lines.find(l=>/quarterly/.test(l.text));return l&&{x:r.left+(l.ux0+40)*z,y:r.top+(l.uy-0.3*l.size)*z};});
  await p17.keyboard.press('e');await p17.mouse.click(fp17d.x,fp17d.y);await p17.waitForTimeout(500);
  await p17.keyboard.press('Control+a');await p17.keyboard.type('Page 3 quarterly figures 2046');await p17.keyboard.press('Escape');await p17.waitForTimeout(1200);
  await e17(()=>{__f.goToPage(0);});await p17.waitForTimeout(600);
  const me26d=await e17(()=>__f.Docs.list.find(d=>!d.parked).id),other26d=await e17(()=>__f.Docs.list.find(d=>d.parked).id);
  /* Docs.activate's refontAll would bind the fonts in the background: with it stubbed, only the writer's own call (the PdfWriter.build wrapper) can (AFN2) */
  await e17(()=>{__f.__refontAll0=__f.Lib.refontAll;__f.Lib.refontAll=async()=>{};});
  await e17(i=>__f.Docs.activate(i),other26d);await p17.waitForFunction(i=>!__f.Docs.list.find(d=>d.id===i)?.parked,other26d,{timeout:15000});await p17.waitForTimeout(600);
  await e17(i=>__f.Docs.activate(i),me26d);await p17.waitForFunction(i=>!__f.Docs.list.find(d=>d.id===i)?.parked&&!!document.querySelector('#pages .pw .textLayer span'),me26d,{timeout:15000});
  await e17(()=>{__f.Lib.refontAll=__f.__refontAll0;delete __f.__refontAll0;});
  const back26d=await e17(()=>{const f=__f,p=f.App.pages[2];return {unbound:f.Lib.unbound(p).length,drawn:!!f.Viewer.views.get(p.id)?.pg?.querySelector('.textLayer span'),cur:f.App.cur};});
  const [dl26d]=await Promise.all([p17.waitForEvent('download',{timeout:30000}),p17.click('#top [data-act="save"]')]);
  const f26d=path.join(D7,'font-offscreen.pdf');await dl26d.saveAs(f26d);const F26d=facts(f26d),F0g=facts(path.join(D7,'font3.pdf'));
  ok('an edit on a page that has not rendered since switching back is saved in the PDF’s own font, bound by the writer itself',!back26d.drawn&&back26d.unbound>0&&/2046/.test(F26d.text?.[2]||'')&&(F0g.fonts?.[2]||[]).every(n=>(F26d.fonts?.[2]||[]).includes(n))&&(F26d.fonts?.[2]||[]).filter(n=>/Carlito/.test(n)).length>=2,[back26d,F26d.fonts?.[2],F0g.fonts?.[2],F26d.text?.[2]]);
  /* ----- The writer: Folio's drawing is balanced against the page's own content; URLs; actions to deleted pages (C3-3, C3-7, S-chars-16, C3-9) ----- */
  for(const c of b.contexts()) await c.close().catch(()=>{});
  const pAu=await b.newPage({viewport:{width:1300,height:900}});pAu.on('pageerror',e=>errs.push(e.message));
  await pAu.route('**/pdf-lib.min.js',r=>r.fulfill({path:PL,contentType:'text/javascript'}));
  const eAu=(f,a)=>pAu.evaluate(f,a);
  await pAu.goto('http://127.0.0.1:'+HP+'/index.html');await pAu.waitForFunction(()=>window.__f);
  const openAu=async(f,n)=>{await eAu(()=>{__f.App.dirty=false;});const [fc]=await Promise.all([pAu.waitForEvent('filechooser'),pAu.click('#hmain .tile[data-act="open"], #top [data-act="open"]')]);await fc.setFiles(f);await pAu.waitForFunction(n=>__f.App.pages.length===n&&!!__f.Viewer.views.get(__f.App.pages[0].id)?.canvas,n,{timeout:15000});await pAu.waitForTimeout(500);};
  const saveAu=async f=>{const [dl]=await Promise.all([pAu.waitForEvent('download',{timeout:30000}),pAu.click('#top [data-act="save"]')]);await dl.saveAs(f);};
  await openAu(path.join(D7,'unbalanced.pdf'),1);
  await eAu(()=>{const f=__f,p=f.App.pages[0];f.History.push('Test objects');
    p.objs.push({id:'ub1',type:'shape',shape:'rect',fill:'#00A000',x:300,y:200,w:100,h:50,rot:0},
      {id:'ub2',type:'text',text:'Blue words',font:'sans',size:24,color:'#0000FF',align:'left',lh:1.2,pad:2,auto:true,x:72,y:300,w:200,h:30,rot:0},
      {id:'ub3',type:'link',x:72,y:100,w:100,h:30,rot:0,url:'https://example.com/a(b\\c/ü?q=ä'});
    f.App.outline=[{id:'ubb1',title:'Web',page:p.id,y:null,url:'https://example.com/(x'+String.fromCharCode(92)+'y/é',bold:false,italic:false,color:null,open:false,kids:[]}];
    f.objsChanged(p);});
  await saveAu(path.join(D7,'unbalanced-saved.pdf'));
  const FAu=facts(path.join(D7,'unbalanced-saved.pdf'),{px:[[0,310,210,390,240],[0,72,300,272,330]]});
  let BAu={};try{BAu=JSON.parse(PYX([`-c`,`import sys,json,pikepdf;P=pikepdf.open(sys.argv[1]);d=0;m=0;neg=False
for op in pikepdf.parse_content_stream(P.pages[0]):
  o=str(op.operator)
  if o=='q': d+=1
  elif o=='Q':
    d-=1
    if d<0: neg=True
L=[a['/A']['/URI'] for a in P.pages[0].Annots if a.get('/Subtype')=='/Link']
O=P.Root.Outlines.First.A.URI
print(json.dumps({'depth':d,'neg':neg,'link':[bytes(u).decode('latin-1') for u in L],'bm':bytes(O).decode('latin-1'),'str':[type(u).__name__ for u in L]}))`,path.join(D7,'unbalanced-saved.pdf')]).toString());}catch(e){console.log('balance check failed',String(e.stderr||e).slice(-300));}
  ok('saved: a link’s and a bookmark’s web address is ASCII (percent-encoded) with no escaping to break, and pikepdf opens the file',BAu.link?.length===1&&BAu.link[0]==='https://example.com/a(b/c/%C3%BC?q=%C3%A4'&&BAu.bm==='https://example.com/(x/y/%C3%A9',BAu);
  ok('saved: shapes and text added to a page whose own content leaves a q, a cm and a fill set are drawn where Folio put them, and the content stays balanced against the page’s own extra q (pdf-lib wraps it itself)',BAu.depth===1&&!BAu.neg&&FAu.px?.[0]?.[2]>120&&FAu.px[0][1]<60&&FAu.px[0][3]<60&&FAu.px?.[1]?.[0]<120,[BAu,FAu.px]);
  const GOPY=`import sys,json,pikepdf;P=pikepdf.open(sys.argv[1]);pi=int(sys.argv[2]) if len(sys.argv)>2 else 0
def idx(A):
  try: return [i for i,p in enumerate(P.pages) if p.obj.objgen==A.D[0].objgen][0]
  except Exception: return None
def sm(A): return None if A is None else [str(A.S),idx(A),'/Next' in A]
o={}
for a in P.pages[pi].get('/Annots',[]):
  if a.get('/Subtype')=='/Widget':
    o[str(a.T)]={'A':sm(a.get('/A')),'AA':{str(k):sm(v) for k,v in a['/AA'].items()} if '/AA' in a else None}
def pix(o):
  try: return [i for i,p in enumerate(P.pages) if p.obj.objgen==o.objgen][0]
  except Exception: return None
def ch(A):
  r=[]
  while A is not None and len(r)<6:
    r.append([str(A.S),idx(A) if str(A.S)=='/GoTo' else None]);A=A.get('/Next')
  return r
LK=[{'dest':pix(a.Dest[0]) if '/Dest' in a else None,'chain':ch(a.get('/A'))} for a in P.pages[pi].get('/Annots',[]) if a.get('/Subtype')=='/Link']
oa=P.Root.get('/OpenAction');OA=ch(oa) if isinstance(oa,pikepdf.Dictionary) and '/S' in oa else None
pa=P.pages[pi].get('/AA');AF=P.Root.get('/AcroForm')
print(json.dumps({'links':LK,'oa':OA,'w':o,'n':len(P.pages),'ann':[str(a.get('/Subtype')) for a in P.pages[pi].get('/Annots',[])],'pageAA':None if pa is None else {str(k):sm(v) for k,v in pa.items()},'co':[str(x.T) for x in AF.get('/CO',[])] if AF is not None else None,'fields':[str(x.T) for x in AF.Fields] if AF is not None else None}))`;
  const goInfo=f=>{try{return JSON.parse(PYX(['-c',GOPY,f]).toString());}catch(e){console.log('goto check failed',String(e.stderr||e).slice(-300));return {};}};
  await openAu(path.join(D7,'gotos.pdf'),3);
  await eAu(()=>{const f=__f,P=f.App.pages;f.Pages.remove([P[2]]);});
  await saveAu(path.join(D7,'gotos-saved.pdf'));
  const FGo=facts(path.join(D7,'gotos-saved.pdf'),{find:['MARKER-PAGE-THREE','Page two']}),BGo=goInfo(path.join(D7,'gotos-saved.pdf'));
  const to2=['/GoTo',1,false];
  ok('deleting a page: a button’s GoTo to it is dropped and none of its content stays in the file; a GoTo to a kept page is remapped',BGo.n===2&&BGo.w?.toThree?.A===null&&BGo.w?.toTwo?.A?.join()===to2.join()&&!FGo.found?.includes('MARKER-PAGE-THREE')&&FGo.found?.includes('Page two')&&BGo.links?.length===2&&BGo.links.every(l=>l.dest===null),[BGo,FGo.found]);
  ok('deleting a page: a Link’s /Next GoTo to it (after a URI, or after a GoTo to a kept page) and the /OpenAction’s /Next are dropped, the first actions stay',JSON.stringify(BGo.links?.map(l=>l.chain))==='[[["/URI",null]],[["/GoTo",0]]]'&&JSON.stringify(BGo.oa)==='[["/URI",null]]',[BGo.links,BGo.oa]);
  ok('deleting a page: a dropped action’s /Next chain takes its place, a kept action loses only a /Next to the page, triggers and the page’s own actions go the same way',BGo.w?.chain?.A?.join()===to2.join()&&BGo.w?.keepNext?.A?.join()===to2.join()&&BGo.w?.aa?.A===null&&Object.keys(BGo.w?.aa?.AA||{}).join()==='/D'&&BGo.w.aa.AA['/D'].join()===to2.join()&&Object.keys(BGo.pageAA||{}).join()==='/C',BGo);
  ok('deleting a page: a calculated field on it leaves the field list and the calculation order, so its page isn’t kept through the widget',BGo.fields?.includes('toTwo')&&!BGo.fields.includes('calc')&&BGo.co?.join()==='toTwo',[BGo.fields,BGo.co]);
  await openAu(path.join(D7,'filler4.pdf'),4);
  await eAu(async()=>{const b=await (await fetch('gotos.pdf')).arrayBuffer();await __f.insertPdf(new File([b],'gotos.pdf',{type:'application/pdf'}),1);});
  await pAu.waitForFunction(()=>__f.App.pages.length===7,null,{timeout:15000});
  await saveAu(path.join(D7,'gotos-inserted.pdf'));
  const BGi1=(()=>{try{return JSON.parse(PYX(['-c',GOPY,path.join(D7,'gotos-inserted.pdf'),'1']).toString());}catch(e){return {};}})();
  ok('pages inserted from another file (the longer file is the base, so these are copies): a button points at the copy of its page, and the copied page’s own actions are remapped too',BGi1.w?.toTwo?.A?.[1]===2&&BGi1.w?.toThree?.A?.[1]===3&&BGi1.w?.chain?.A?.[1]===3&&BGi1.w?.chain?.A?.[2]===true&&BGi1.pageAA?.['/O']?.[1]===3&&BGi1.pageAA?.['/C']?.[1]===2&&BGi1.w?.aa?.AA?.['/U']?.[1]===3,BGi1);
  ok('pages inserted from another file: a Link’s /Next GoTo points at the copy of its page (no orphan source page), and the first file’s /OpenAction chain isn’t carried',JSON.stringify(BGi1.links?.map(l=>l.dest))==='[3,null,1]'&&JSON.stringify(BGi1.links?.[1]?.chain)==='[["/URI",null],["/GoTo",3]]'&&BGi1.n===7&&BGi1.oa===null,BGi1);
  /* action chains: each action is visited once, and a long chain is walked to its tail */
  const EA=await eAu(async()=>{const f=__f;await f.pdfLib();const L=PDFLib,ctx=(await L.PDFDocument.create()).context,N=k=>L.PDFName.of(k),pg=ctx.register(ctx.obj({Type:N('Page')}));
    const goto=()=>ctx.register(ctx.obj({S:N('GoTo'),D:[pg,N('Fit')]}));
    const fix=f.goToFixer(ctx,{num:()=>null,ref:()=>null,names:null});let calls=0;const fn=A=>{calls++;return fix(A);};
    /* a /Next array of 10 refs back to its own action */
    const self=ctx.register(ctx.obj({S:N('URI')})),arr=ctx.obj(Array(10).fill(self));ctx.lookup(self).set(N('Next'),arr);
    const h1=ctx.obj({A:self}),t0=performance.now();f.eachAction(ctx,h1,'A',fn);const selfMs=performance.now()-t0,selfCalls=calls;
    /* a chain of 20: 19 URIs ending in a GoTo to a page that isn't there */
    let nx=goto();for(let i=0;i<19;i++){nx=ctx.register(ctx.obj({S:N('URI'),Next:nx}));}
    const h2=ctx.obj({A:nx});f.eachAction(ctx,h2,'A',fix);let len=0,c=ctx.lookup(h2.get(N('A')));while(c){len++;const n=c.get(N('Next'));c=n?ctx.lookup(n):null;}
    /* a GoTo shared by two places: a's /Next array and b's /Next */
    const g=goto(),b=ctx.register(ctx.obj({S:N('URI'),Next:g})),a=ctx.register(ctx.obj({S:N('URI'),Next:ctx.obj([g,b])}));
    const h3=ctx.obj({A:a});f.eachAction(ctx,h3,'A',fix);const A3=ctx.lookup(h3.get(N('A'))),nxA=A3.get(N('Next')),inA=nxA?ctx.lookup(nxA).asArray().length:0;
    /* a DAG of 20 levels of dropped GoTos, each listing the level below twice, ending in one URI: one entry comes out, not a million */
    let lv=ctx.register(ctx.obj({S:N('URI')}));const uri=lv;for(let i=0;i<20;i++) lv=ctx.register(ctx.obj({S:N('GoTo'),Next:[lv,lv]}));
    const h4=ctx.obj({A:lv}),t1=performance.now();let dagErr='';try{f.eachAction(ctx,h4,'A',fix);}catch(e){dagErr=String(e);}
    const dagMs=performance.now()-t1,dA=h4.get(N('A')),dagOk=dA===uri&&!ctx.lookup(uri).get(N('Next'));
    return {selfMs,selfCalls,len,inA,bGone:!ctx.lookup(b).get(N('Next')),dagMs,dagOk,dagErr};});
  ok('action chains: a /Next array pointing back at its own action is visited once and fast; a chain of 20 is walked to its tail (its GoTo to a missing page is dropped); a shared dropped GoTo is dropped everywhere',EA.selfMs<500&&EA.selfCalls===1&&EA.len===19&&EA.inA===1&&EA.bGone,EA);
  ok('action chains: a DAG of 20 levels of dropped GoTos (each listing the level below twice) leaves its one URI, fast',EA.dagMs<1000&&EA.dagOk&&!EA.dagErr,EA);
  /* Split: a field's /AA GoTo to a page outside the part doesn't bring that page along */
  await openAu(path.join(D7,'splitf.pdf'),3);
  const SF=await eAu(async()=>{const f=__f,s=await f.Out.build(f.App.pages,'Saving'),q=await f.Out.parts(s.bytes,[[0,0]]);return [...q[0].data];});
  fs.writeFileSync(path.join(D7,'splitf-part.pdf'),Buffer.from(SF));
  const FSf=facts(path.join(D7,'splitf-part.pdf'),{find:['SPLITF-MARKER-ONE','SPLITF-MARKER-THREE']});
  ok('Split: a parent field’s /AA GoTo to a page outside the part is dropped, so that page’s content isn’t carried into the part',FSf.found?.includes('SPLITF-MARKER-ONE')&&!FSf.found.includes('SPLITF-MARKER-THREE'),FSf.found);
  const SFi=(()=>{try{return JSON.parse(PYX(['-c',`import sys,json,pikepdf;P=pikepdf.open(sys.argv[1])
o={}
for f in P.Root.AcroForm.Fields:
  a=f.get('/AA');u=a.get('/U') if a is not None else None
  o[str(f.T)]=None if u is None else [i for i,p in enumerate(P.pages) if p.obj.objgen==u.D[0].objgen][0]
print(json.dumps(o))`,path.join(D7,'splitf-part.pdf')]).toString());}catch(e){return {};}})();
  ok('Split: a parent field’s /AA GoTo to a page inside the part stays and points at the part’s page',SFi.grp2===0&&SFi.grp===null,SFi);
  /* a numeric /OpenAction and a dropped GoTo shared by /A and a trigger */
  const ACPY=`import sys,json,pikepdf;P=pikepdf.open(sys.argv[1])
oa=P.Root.get('/OpenAction');o=None
if oa is not None and '/D' in oa:
  try: o=[i for i,p in enumerate(P.pages) if p.obj.objgen==oa.D[0].objgen][0]
  except Exception: o=-1
w=[a for a in P.pages[0].Annots if a.get('/T')=='shared'][0] if '/Annots' in P.pages[0] else None
def nx(A):
  n=A.get('/Next') if A is not None else None
  return None if n is None else ([str(x.get('/S')) for x in n] if isinstance(n,pikepdf.Array) else [str(n.get('/S'))])
A=w.get('/A') if w is not None else None;U=w['/AA'].get('/U') if w is not None and '/AA' in w else None
print(json.dumps({'oa':o,'hasOA':oa is not None,'A':None if A is None else str(A.S),'Anext':nx(A),'U':None if U is None else str(U.S),'Unext':nx(U)}))`;
  const acInfo=f=>{try{return JSON.parse(PYX(['-c',ACPY,f]).toString());}catch(e){console.log('acts check failed',String(e.stderr||e).slice(-300));return {};}};
  await openAu(path.join(D7,'acts.pdf'),2);
  await saveAu(path.join(D7,'acts-saved.pdf'));
  const AC1=acInfo(path.join(D7,'acts-saved.pdf'));
  await openAu(path.join(D7,'acts-saved.pdf'),2);
  await saveAu(path.join(D7,'acts-saved2.pdf'));
  const AC2=acInfo(path.join(D7,'acts-saved2.pdf'));
  ok('saved unedited: an /OpenAction GoTo whose /D starts with a page number is kept and points at that page',AC1.oa===1,AC1);
  ok('a dropped GoTo shared by /A and a trigger: the surviving URI action gets the Named action as its /Next once (for /A and the trigger), and saving the saved file doesn’t grow it',AC1.A==='/URI'&&JSON.stringify(AC1.Anext)==='["/Named"]'&&AC1.U==='/URI'&&JSON.stringify(AC1.Unext)===JSON.stringify(AC1.Anext)&&JSON.stringify(AC2.Anext)===JSON.stringify(AC1.Anext),[AC1,AC2]);
  await openAu(path.join(D7,'acts.pdf'),2);
  await eAu(()=>{const f=__f,P=f.App.pages;f.Pages.remove([P[1]]);});
  await saveAu(path.join(D7,'acts-del.pdf'));
  const AC3=acInfo(path.join(D7,'acts-del.pdf'));
  ok('deleting page 2: the numeric /OpenAction to it is dropped',AC3.hasOA===false,AC3);
  /* a plain-array numeric /OpenAction follows its page (remapped, or dropped with it) */
  const OAPY=`import sys,json,pikepdf;P=pikepdf.open(sys.argv[1])
oa=P.Root.get('/OpenAction');o=None
if oa is not None:
  try: o=[i for i,p in enumerate(P.pages) if p.obj.objgen==oa[0].objgen][0]
  except Exception: o=-1
print(json.dumps({'oa':o,'hasOA':oa is not None}))`;
  const oaInfo=f=>{try{return JSON.parse(PYX(['-c',OAPY,f]).toString());}catch(e){console.log('openaction check failed',String(e.stderr||e).slice(-300));return {};}};
  await openAu(path.join(D7,'plain3.pdf'),3);
  await saveAu(path.join(D7,'plain3-saved.pdf'));
  const OA1=oaInfo(path.join(D7,'plain3-saved.pdf'));
  await openAu(path.join(D7,'plain3.pdf'),3);
  await eAu(()=>{const f=__f,P=f.App.pages;f.Pages.remove([P[1]]);});
  await saveAu(path.join(D7,'plain3-del.pdf'));
  const OA2=oaInfo(path.join(D7,'plain3-del.pdf'));
  await openAu(path.join(D7,'plain3.pdf'),3);
  await eAu(()=>{const f=__f,P=f.App.pages;f.History.push('Move');f.App.pages=[P[1],P[0],P[2]];f.markDirty();});
  await saveAu(path.join(D7,'plain3-moved.pdf'));
  const OA3=oaInfo(path.join(D7,'plain3-moved.pdf')),OA3t=facts(path.join(D7,'plain3-moved.pdf'),{find:['PLAIN3-TWO']});
  ok('a plain-array /OpenAction [1 /Fit]: unedited it opens at page 2 (by reference); with page 2 deleted it is dropped; with page 2 moved first it follows that page',OA1.oa===1&&OA2.hasOA===false&&OA3.oa===0,[OA1,OA2,OA3,OA3t.found]);
  /* an inserted form's parent field keeps its GoTo, on the form's own page (not the base page with the same number) */
  const INSPY=`import sys,json,pikepdf;P=pikepdf.open(sys.argv[1])
o={}
for f in P.Root.AcroForm.Fields:
  a=f.get('/AA');u=a.get('/U') if a is not None else None
  t=None if u is None else u.D[0]
  o[str(f.T)]=None if t is None else [i for i,p in enumerate(P.pages) if p.obj.objgen==t.objgen][0]
print(json.dumps(o))`;
  const insInfo=f=>{try{return JSON.parse(PYX(['-c',INSPY,f]).toString());}catch(e){console.log('insert gotos check failed',String(e.stderr||e).slice(-300));return {};}};
  for(const [nm,drop] of [['both',null],['first',1]]){
    await openAu(path.join(D7,'plain3.pdf'),3);
    await eAu(async()=>{const b=await (await fetch('insform.pdf')).arrayBuffer();await __f.insertPdf(new File([b],'insform.pdf',{type:'application/pdf'}),1);});
    await eAu(()=>{const f=__f;if(f.App.pages.length!==5) throw new Error('pages '+f.App.pages.length);});
    if(drop!=null) await eAu(()=>{const f=__f;f.Pages.remove([f.App.pages[2]]);});
    await saveAu(path.join(D7,'insform-'+nm+'.pdf'));
  }
  const IN1=insInfo(path.join(D7,'insform-both.pdf')),IN2=insInfo(path.join(D7,'insform-first.pdf'));
  ok('an inserted form’s parent field: its GoTo to the form’s page 2 points at that inserted page (not at the base’s page 2), and is dropped when only the form’s page 1 is saved',IN1.insgrp===2&&IN2.insgrp===null,[IN1,IN2]);
  /* ----- article threads: pages left out of the file don't stay through a bead ----- */
  await openAu(path.join(D7,'threads.pdf'),3);
  await eAu(()=>{const f=__f,P=f.App.pages;f.Pages.remove([P[2]]);});
  await saveAu(path.join(D7,'threads-saved.pdf'));
  const FTh=facts(path.join(D7,'threads-saved.pdf'),{find:['THREAD-MARKER-ONE','THREAD-MARKER-TWO','THREAD-MARKER-THREE']});
  await openAu(path.join(D7,'threads.pdf'),3);
  const TX=await eAu(async()=>{const f=__f,r=await f.Out.build([f.App.pages[0]],'Extracting'),s=await f.Out.build(f.App.pages,'Saving'),q=await f.Out.parts(s.bytes,[[0,0]]);return {ex:[...r.bytes],part:[...q[0].data]};});
  fs.writeFileSync(path.join(D7,'threads-extract.pdf'),Buffer.from(TX.ex));fs.writeFileSync(path.join(D7,'threads-part.pdf'),Buffer.from(TX.part));
  const FTx=facts(path.join(D7,'threads-extract.pdf'),{find:['THREAD-MARKER-TWO','THREAD-MARKER-THREE']}),FTp=facts(path.join(D7,'threads-part.pdf'),{find:['THREAD-MARKER-TWO','THREAD-MARKER-THREE']});
  ok('deleting a page of an article thread: its content isn’t kept through a bead; Extract and Split don’t carry the thread’s other pages along',!FTh.found?.includes('THREAD-MARKER-THREE')&&FTh.found?.includes('THREAD-MARKER-TWO')&&!FTx.found?.length&&!FTp.found?.length,[FTh.found,FTx.found,FTp.found]);
  /* ----- a page with an image taken out of the PDF and another partly under a redaction is saved as a picture, not an error ----- */
  await openAu(path.join(D7,'images.pdf'),1);
  await eAu(async()=>{const f=__f,p=f.App.pages[0],v=f.Viewer.views.get(p.id);
    await f.ImgEdit.at({v,p,x:180,y:260},true);
    f.History.push('Delete photo');p.objs=p.objs.filter(o=>!(o.type==='image'&&Math.abs(o.w-216)<1));
    p.objs.push({id:'rb9',type:'redbox',x:395,y:415,w:40,h:30,rot:0});f.objsChanged(p);});
  await saveAu(path.join(D7,'pictured-saved.pdf'));
  const FPi=facts(path.join(D7,'pictured-saved.pdf'));
  ok('saving a page with a PDF image taken out and another partly under a redaction saves it as a picture',fs.existsSync(path.join(D7,'pictured-saved.pdf'))&&FPi.images>=1&&!/A page with two images/.test(FPi.text?.[0]||''),[FPi.images,FPi.text]);
  /* ----- a picture wholly under a redaction leaves the saved file, though nothing was taken out of the page (v1.1.6) ----- */
  const rbImg=async(f,n,marks)=>{await openAu(path.join(D7,f),n);await eAu(m=>{const x=__f,P=x.App.pages;x.History.push('Mark');m.forEach(([i,o])=>{P[i].objs.push({id:'rbi'+i,type:'redbox',rot:0,...o});x.objsChanged(P[i]);});},marks);};
  const PH={x:60,y:185,w:240,h:155};
  await rbImg('images.pdf',1,[[0,PH]]);await saveAu(path.join(D7,'redimg-two.pdf'));
  const FRi2=facts(path.join(D7,'redimg-two.pdf'));
  const RIsz=f=>JSON.parse(PYX(['-c','import pikepdf,json;d=pikepdf.open(r"'+path.join(D7,f)+'");print(json.dumps([[[int(i.Width),int(i.Height)] for i in p.images.values()] for p in d.pages]))'],{stdio:['ignore','pipe','pipe']}).toString());
  const RIt=RIsz('redimg-two.pdf');
  ok('a picture wholly under a redaction leaves the saved file; the page stays text and its other picture (the 120x80 graphic) stays',FRi2.images===1&&/A page with two images/.test(FRi2.text?.[0]||'')&&JSON.stringify(RIt)==='[[[120,80]]]',[FRi2.images,FRi2.text,RIt]);
  await rbImg('sharedimg.pdf',2,[[0,PH],[1,PH]]);await saveAu(path.join(D7,'redimg-all.pdf'));
  const FRiA=facts(path.join(D7,'redimg-all.pdf'));
  ok('a page whose only picture is under a redaction keeps no picture in the file',FRiA.images===0,[FRiA.images]);
  await rbImg('sharedimg.pdf',2,[[0,PH]]);await saveAu(path.join(D7,'redimg-one.pdf'));
  const FRi1=facts(path.join(D7,'redimg-one.pdf'));
  const RIs=JSON.parse(PYX(['-c','import pikepdf,json;d=pikepdf.open(r"'+path.join(D7,'redimg-one.pdf')+'");print(json.dumps([len(list(p.images.keys())) for p in d.pages]))'],{stdio:['ignore','pipe','pipe']}).toString());
  ok('a picture shared by two pages and wholly under a redaction on one stays on the other',FRi1.images===1&&RIs[0]===0&&RIs[1]===1,[FRi1.images,RIs]);
  /* a form XObject without /Resources draws with the page's: its picture stays when another is dropped */
  await rbImg('formimg.pdf',1,[[0,PH]]);await saveAu(path.join(D7,'redimg-form.pdf'));
  const RIf=JSON.parse(PYX(['-c','import pikepdf,json;d=pikepdf.open(r"'+path.join(D7,'redimg-form.pdf')+'");p=d.pages[0];x=p.Resources.XObject;print(json.dumps({"names":sorted(str(k) for k in x.keys()),"sizes":sorted(int(v.Width) for v in x.values() if v.Subtype=="/Image"),"draws":p.Contents.read_bytes().decode("latin1") if not isinstance(p.Contents,pikepdf.Array) else "".join(c.read_bytes().decode("latin1") for c in p.Contents)}))'],{stdio:['ignore','pipe','pipe']}).toString());
  ok('a picture drawn only by a form XObject without its own resources stays when another picture on the page is wholly under a redaction',RIf.names.includes('/ImLogo')&&RIf.names.includes('/Fm0')&&!RIf.names.includes('/ImPhoto')&&RIf.sizes.join()==='20'&&/\/Fm0 Do/.test(RIf.draws),[RIf.names,RIf.sizes]);
  /* a form XObject without /Resources draws the very picture the page's own Do (under a mark) draws: the name stays for the form */
  await rbImg('formsame.pdf',1,[[0,PH]]);await saveAu(path.join(D7,'redimg-formsame.pdf'));
  const RIfs=JSON.parse(PYX(['-c','import pikepdf,json;d=pikepdf.open(r"'+path.join(D7,'redimg-formsame.pdf')+'");p=d.pages[0];x=p.Resources.XObject;print(json.dumps({"names":sorted(str(k) for k in x.keys()),"form":x.Fm0.read_bytes().decode("latin1"),"page":p.Contents.read_bytes().decode("latin1") if not isinstance(p.Contents,pikepdf.Array) else "".join(c.read_bytes().decode("latin1") for c in p.Contents)}))'],{stdio:['ignore','pipe','pipe']}).toString());
  ok('a picture the page draws under a mark and a form XObject without its own resources draws too stays listed for the form (the page’s own draw is gone)',RIfs.names.includes('/ImPhoto')&&RIfs.names.includes('/Fm0')&&/\/ImPhoto Do/.test(RIfs.form)&&!/\/ImPhoto Do/.test(RIfs.page),RIfs);
  /* a picture a mark took out leaves pages and forms that share its resource dictionary but don't draw it (v1.1.6) */
  const RIinfo=f=>JSON.parse(PYX(['-c',`import pikepdf,json
d=pikepdf.open(r"${path.join(D7,f)}")
def txt(p):
    c=p.Contents
    return "".join(x.read_bytes().decode("latin1") for x in (c if isinstance(c,pikepdf.Array) else [c]))
o={"pages":[{"names":sorted(str(k) for k in p.Resources.XObject.keys()) if "/XObject" in p.Resources else [],"draws":txt(p)} for p in d.pages],
"all":sorted(int(x.Width) for x in d.objects if isinstance(x,pikepdf.Stream) and x.get("/Subtype")=="/Image"),"forms":[]}
for p in d.pages:
    if "/XObject" in p.Resources:
        for k,v in p.Resources.XObject.items():
            if v.get("/Subtype")=="/Form": o["forms"].append({"names":sorted(str(x) for x in v.Resources.XObject.keys()) if "/Resources" in v and "/XObject" in v.Resources else [],"draws":v.read_bytes().decode("latin1")})
print(json.dumps(o))`],{stdio:['ignore','pipe','pipe']}).toString());
  for(const [fx,lab] of [['sharedres.pdf','share one /Resources dictionary'],['inheritres.pdf','inherit /Resources from the page tree']]){
    await rbImg(fx,2,[[0,PH]]);const on=fx.replace('.pdf','');await saveAu(path.join(D7,'redimg-'+on+'.pdf'));
    const R=RIinfo('redimg-'+on+'.pdf');
    ok('a picture wholly under a redaction leaves the file when two pages '+lab+' and the other page does not draw it; that page keeps its own picture',R.all.join()==='20'&&R.pages.length===2&&!R.pages[0].names.includes('/ImSecret')&&!R.pages[1].names.includes('/ImSecret')&&R.pages[1].names.includes('/ImOther')&&/\/ImOther Do/.test(R.pages[1].draws),[fx,R.all,R.pages.map(x=>x.names)]);
  }
  await rbImg('formres.pdf',1,[[0,PH]]);await saveAu(path.join(D7,'redimg-formres.pdf'));
  const RIfr=RIinfo('redimg-formres.pdf');
  ok('a picture wholly under a redaction leaves the file when a form XObject uses the page’s own /Resources dictionary; the form keeps the picture it draws',RIfr.all.join()==='20'&&!RIfr.pages[0].names.includes('/ImSecret')&&RIfr.forms.length===1&&!RIfr.forms[0].names.includes('/ImSecret')&&RIfr.forms[0].names.includes('/ImOther')&&/\/ImOther Do/.test(RIfr.forms[0].draws),[RIfr.all,RIfr.pages[0].names,RIfr.forms]);
  /* a page saved as a picture (a second picture only partly under the mark) still drops its picture from a page that shares its resources (v1.1.6) */
  await rbImg('partres.pdf',2,[[0,PH]]);await saveAu(path.join(D7,'redimg-partres.pdf'));
  const RIpa=RIinfo('redimg-partres.pdf');
  ok('a page saved as a picture (a second picture is only partly under the mark) leaves no picture of its own in the file; the page that shares its resources keeps its own picture',RIpa.all.includes(20)&&!RIpa.all.includes(8)&&!RIpa.all.includes(30)&&RIpa.pages[1].names.includes('/ImOther')&&!RIpa.pages[1].names.includes('/ImSecret')&&!RIpa.pages[1].names.includes('/ImPart')&&/\/ImOther Do/.test(RIpa.pages[1].draws),[RIpa.all,RIpa.pages.map(x=>x.names)]);
  /* a form listed but not drawn (its page was deleted) that draws the picture loses it too */
  await rbImg('undrawnres.pdf',2,[[0,PH]]);await eAu(()=>{const f=__f;f.Pages.remove([f.App.pages[1]]);});await saveAu(path.join(D7,'redimg-undrawnres.pdf'));
  const RIud=RIinfo('redimg-undrawnres.pdf');
  ok('a picture wholly under a redaction leaves the file when the shared resources list a form that draws it and no saved page draws that form',RIud.pages.length===1&&!RIud.all.includes(8)&&!RIud.pages[0].names.includes('/ImSecret')&&!RIud.pages[0].names.includes('/Fm0'),[RIud.all,RIud.pages.map(x=>x.names)]);
  /* a picture drawn through a form on a page saved as a picture leaves pages that share the resources and list that form (v1.1.6) */
  await rbImg('formpicres.pdf',2,[[0,PH]]);await saveAu(path.join(D7,'redimg-formpic.pdf'));
  const RIfp=RIinfo('redimg-formpic.pdf');
  ok('a picture drawn through a form on a page saved as a picture leaves the file; the page that shares its resources keeps its own picture and lists no form',!RIfp.all.includes(7)&&RIfp.all.includes(20)&&!RIfp.pages[1].names.includes('/Fm1')&&RIfp.pages[1].names.includes('/ImOther'),[RIfp.all,RIfp.pages.map(x=>x.names)]);
  /* a duplicated page carries its own copy of the shared picture: that goes too, the picture it draws stays */
  await rbImg('sharedres.pdf',2,[[0,PH]]);await eAu(()=>{const f=__f;f.Pages.duplicate([f.App.pages[1]]);});
  await saveAu(path.join(D7,'redimg-dup.pdf'));
  const RIdp=RIinfo('redimg-dup.pdf');
  ok('a duplicated page’s own copy of a picture under a redaction leaves the file; the duplicate still draws its other picture',RIdp.pages.length===3&&!RIdp.all.includes(8)&&RIdp.all.includes(20)&&RIdp.pages.slice(1).every(x=>x.names.includes('/ImOther')&&!x.names.includes('/ImSecret')&&/\/ImOther Do/.test(x.draws)),[RIdp.all,RIdp.pages.map(x=>x.names)]);
  /* Extract of pages that leave the redacted one out */
  for(const fx of ['sharedres.pdf','inheritres.pdf']){
    await rbImg(fx,2,[[0,PH]]);
    const EX=await eAu(async()=>{const f=__f,r=await f.Out.build([f.App.pages[1]],'Extracting');return [...r.bytes];});
    const en='redimg-ex-'+fx.replace('.pdf','')+'.pdf';fs.writeFileSync(path.join(D7,en),Buffer.from(EX));
    const REx=RIinfo(en);
    ok('Extract of a page that shares resources with a redacted page keeps no picture of the redaction ('+fx+'); the page keeps its own picture',REx.pages.length===1&&!REx.all.includes(8)&&REx.all.includes(20)&&!REx.pages[0].names.includes('/ImSecret')&&/\/ImOther Do/.test(REx.pages[0].draws),[REx.all,REx.pages.map(x=>x.names)]);
  }
  /* a redacted page's thumbnail and private copy leave the file */
  await rbImg('thumbpg.pdf',1,[[0,PH]]);await saveAu(path.join(D7,'redimg-thumb.pdf'));
  const RIth=JSON.parse(PYX(['-c','import pikepdf,json;d=pikepdf.open(r"'+path.join(D7,'redimg-thumb.pdf')+'");p=d.pages[0];print(json.dumps({"keys":sorted(str(k) for k in p.obj.keys()),"all":sorted(int(x.Width) for x in d.objects if isinstance(x,pikepdf.Stream) and x.get("/Subtype")=="/Image")}))'],{stdio:['ignore','pipe','pipe']}).toString());
  ok('a redacted page keeps no /Thumb or /PieceInfo, nor the thumbnail’s picture',!RIth.keys.includes('/Thumb')&&!RIth.keys.includes('/PieceInfo')&&!RIth.all.includes(9)&&!RIth.all.includes(8),RIth);
  /* a redacted page whose own content can't be decoded is saved as a picture: what is under the mark isn't kept */
  await openAu(path.join(D7,'badflate.pdf'),1);
  const BFpre=await eAu(()=>__f.TextModel.get(__f.App.pages[0]).then(m=>m?m.lines.map(l=>l.text).join(' '):null));
  await eAu(()=>{const x=__f,P=x.App.pages;x.History.push('Mark');P[0].objs.push({id:'rbbf',type:'redbox',rot:0,x:60,y:80,w:300,h:40});x.objsChanged(P[0]);});
  await saveAu(path.join(D7,'redbad.pdf'));
  const FRbd=facts(path.join(D7,'redbad.pdf'),{find:['BADFLATE-SECRET']});
  /* PDF.js 3.11 rejects the cut-short deflate stream ("Bad encoding in flate stream"; a real difference, production shows that page blank), so it has no text model of the page: only PDF.js 5 reads the text before the save. The /Fl check below keeps the "text shows" half in both modes */
  ok('a redacted page whose content can’t be decoded is saved as a picture, with nothing of its text left under the mark',(PDFJS3?BFpre===null:/BADFLATE-SECRET/.test(BFpre))&&FRbd.images>=1&&!FRbd.found?.includes('BADFLATE-SECRET'),[BFpre,FRbd.images,FRbd.found]);
  /* the same with a stream both PDF.js builds read and pdf-lib can't decode (filter /Fl): the text shows before the save, and nothing of it is left after */
  await openAu(path.join(D7,'shortfl.pdf'),1);
  const SFpre=await eAu(()=>__f.TextModel.get(__f.App.pages[0]).then(m=>m?m.lines.map(l=>l.text).join(' '):null));
  await eAu(()=>{const x=__f,P=x.App.pages;x.History.push('Mark');P[0].objs.push({id:'rbsf',type:'redbox',rot:0,x:60,y:80,w:300,h:40});x.objsChanged(P[0]);});
  await saveAu(path.join(D7,'redfl.pdf'));
  const FRfl=facts(path.join(D7,'redfl.pdf'),{find:['BADFLATE-SECRET']});
  ok('a redacted page with an /Fl content stream (PDF.js shows its text, pdf-lib can’t decode it) is saved as a picture, with nothing of its text left under the mark',/BADFLATE-SECRET/.test(SFpre)&&FRfl.images>=1&&!FRfl.found?.includes('BADFLATE-SECRET'),[SFpre,FRfl.images,FRfl.found]);
  /* Extract when a redacted page comes from a source pdf-lib can't open: that page is saved as a picture and has nothing to record (v1.1.6) */
  await rbImg('sharedres.pdf',2,[[0,PH]]);
  const UNx=await eAu(async()=>{const f=__f,s=f.App.sources.get(f.App.pages[0].src);s.bytes=new Uint8Array([1,2,3,4]);try{const r=await f.Out.build([f.App.pages[1]],'Extracting');return {n:r.bytes.length};}catch(e){return {err:String(e)};}});
  ok('Extract of another page works when a redacted page comes from a source pdf-lib can’t open',UNx.n>100&&!UNx.err,UNx);
  /* a record-only run (a left-out redacted page) draws no back zone: nothing of it reaches the writer (v1.3.0, with v1.1.6's record) */
  await openAu(path.join(D7,'images.pdf'),1);
  const RBk=await eAu(async()=>{const f=__f,p=f.App.pages[0],v=f.Viewer.views.get(p.id),W=f.PdfWriter.prototype,w0=W.wmBehind,calls=[];
    await f.ImgEdit.at({v,p,x:180,y:260},true);
    f.History.push('Record only');
    p.objs.push({id:'rkbk1',type:'shape',shape:'rect',x:80,y:300,w:200,h:40,rot:0,fill:'#0000FF',z:'back'},{id:'rkmk1',type:'redbox',rot:0,x:330,y:350,w:170,h:150});
    f.objsChanged(p);
    f.Pages.duplicate([p]);
    const Q=f.App.pages,left=Q[0].id;
    Q[1].objs=Q[1].objs.filter(o=>o.type!=='redbox'&&o.z!=='back');
    W.wmBehind=function(pg,q,g){calls.push(q.id);return w0?w0.call(this,pg,q,g):undefined;};
    try{
      const r=await f.Out.build([Q[1]],'Extracting');
      const leftOnly=calls.filter(i=>i===left).length;calls.length=0;
      await f.Out.build([Q[0]],'Saving');
      return {n:r.bytes.length,leftOnly,whole:calls.filter(i=>i===left).length,hid:Q[0].hid?.length||0};
    }finally{if(w0) W.wmBehind=w0;else delete W.wmBehind;}});
  ok('a record-only run for a left-out redacted page draws no back zone (Extract); the same page saved draws it',RBk.hid===1&&RBk.leftOnly===0&&RBk.whole>=1&&RBk.n>100,RBk);
  /* ----- Fonts drawn as paths (PDF.js does that when it can't load a font): an edit's glyphs are still left out ----- */
  for(const c of b.contexts()) await c.close().catch(()=>{});
  const p18=await b.newPage({viewport:{width:1400,height:900}});
  p18.on('pageerror',e=>errs.push(e.message));
  const e18=(f,a)=>p18.evaluate(f,a);
  await p18.goto('http://127.0.0.1:'+HP+'/index.html');await p18.waitForFunction(()=>window.__f);await e18(()=>{window.__folioPathFonts=true;});
  const [fc27]=await Promise.all([p18.waitForEvent('filechooser'),p18.click('#hmain .tile[data-act="open"]')]);
  await fc27.setFiles(path.join(D7,'tight.pdf'));
  await p18.waitForFunction(()=>__f.App.pages.length===1&&!!document.querySelector('#pages .pw .textLayer span'),null,{timeout:15000});
  await p18.click('#desk',{position:{x:5,y:5}});await p18.keyboard.press('Control+0');await p18.waitForTimeout(600);
  const hp18=await e18(async()=>{const p=__f.App.pages[0],m=await __f.TextModel.get(p),r=__f.Viewer.views.get(p.id).wrap.getBoundingClientRect(),z=__f.App.z,l=m.lines.find(l=>l.text.startsWith('Phasors'));return l&&{x:r.left+(l.ux0+20)*z,y:r.top+(l.uy-0.3*l.size)*z};});
  await p18.click('#rail [data-group="edit"]');await p18.keyboard.press('e');
  await p18.mouse.click(hp18.x,hp18.y);await p18.waitForTimeout(500);
  await p18.keyboard.press('Control+a');await p18.keyboard.type('Phasers');await p18.keyboard.press('Escape');await p18.waitForTimeout(1500);
  const st18=await e18(()=>{const f=__f,p=f.App.pages[0],v=f.Viewer.views.get(p.id),pt=p.objs.find(o=>o.type==='patch'),el=pt&&v.pg.querySelector(`.ob[data-oid="${pt.id}"]`),s=v.canvas.width/p.w,ctx=v.canvas.getContext('2d');
    const dark=(x0,y0,x1,y1)=>{const d=ctx.getImageData(Math.round(x0*s),Math.round(y0*s),Math.max(1,Math.round((x1-x0)*s)),Math.max(1,Math.round((y1-y0)*s))).data;let n=0;for(let i=0;i<d.length;i+=4) if(d[i]<140) n++;return n;};
    return {see:!!el?.classList.contains('see'),text:p.objs.find(o=>o.type==='text')?.text,old:dark(120,104,130,115),kept:dark(72,104,85,115),up:dark(140,100.6,153,102.6)};});
  ok('with fonts drawn as paths, an edit’s own glyphs are still left out and its cover is see-through',st18.see&&st18.text==='e'&&st18.old<4&&st18.kept>20&&st18.up>0,st18);
  /* ----- Page tools: header and footer, links, crop page ----- */
  for(const c of b.contexts()) await c.close().catch(()=>{});
  const p19=await b.newPage({viewport:{width:1400,height:900}});
  p19.on('pageerror',e=>errs.push(e.message));
  await p19.route('**/pdf-lib.min.js',r=>r.fulfill({path:PL,contentType:'text/javascript'}));
  const e19=(f,a)=>p19.evaluate(f,a);
  await p19.goto('http://127.0.0.1:'+HP+'/index.html');await p19.waitForFunction(()=>window.__f);
  const [fc28]=await Promise.all([p19.waitForEvent('filechooser'),p19.click('#hmain .tile[data-act="open"]')]);
  await fc28.setFiles(path.join(D7,'test.pdf'));await p19.waitForFunction(()=>__f.App.pages.length===2);
  await p19.click('#desk',{position:{x:5,y:5}});await p19.keyboard.press('Control+0');await p19.waitForTimeout(500);
  await p19.click('#rail [data-group="edit"]');
  ok('page tools in the Edit group',(await p19.$$eval('#strip [data-tool],#strip [data-act]',b=>b.map(x=>x.dataset.tool||x.dataset.act).join())).endsWith('link,crop,uncrop,hf,wm,fonts'),await p19.$$eval('#strip [data-tool],#strip [data-act]',b=>b.map(x=>x.dataset.tool||x.dataset.act).join()));
  await p19.click('#strip [data-act="hf"]');await p19.waitForSelector('.dlg .hf-grid');
  await p19.fill('.dlg input[aria-label="Footer center"]','Page {page} of {pages}');await p19.fill('.dlg input[aria-label="Header right"]','{bates}');
  await p19.fill('.dlg input[aria-label="Bates prefix"]','ABC');await p19.fill('.dlg input[aria-label="Bates digits"]','4');
  await p19.click('.dlg footer .btn.primary');await p19.waitForTimeout(400);
  ok('header and footer drawn on the pages',await e19(()=>{const v=__f.Viewer.views.get(__f.App.pages[0].id),T=[...(v.layers.hf?.querySelectorAll('.hf-t')||[])].map(x=>x.textContent);return T.includes('Page 1 of 2')&&T.includes('ABC0001');}),await e19(()=>[...(__f.Viewer.views.get(__f.App.pages[0].id).layers.hf?.querySelectorAll('.hf-t')||[])].map(x=>x.textContent)));
  const pr19=await e19(()=>{const v=__f.Viewer.views.get(__f.App.pages[0].id),r=v.wrap.getBoundingClientRect();return {l:r.left,t:r.top,z:__f.App.z};});
  const at19=(x,y)=>[pr19.l+x*pr19.z,pr19.t+y*pr19.z];
  await p19.keyboard.press('l');
  await p19.mouse.move(...at19(70,70));await p19.mouse.down();await p19.mouse.move(...at19(250,95),{steps:5});await p19.mouse.up();
  await p19.waitForSelector('.dlg input[type="url"]');await p19.fill('.dlg input[type="url"]','example.com');await p19.click('.dlg footer .btn.primary');await p19.waitForTimeout(200);
  await p19.keyboard.press('l');
  await p19.mouse.move(...at19(70,125));await p19.mouse.down();await p19.mouse.move(...at19(300,140),{steps:5});await p19.mouse.up();
  await p19.waitForSelector('.dlg input[type="url"]');await p19.click('.dlg button:has-text("A page here")');await p19.fill('.dlg input[type="number"]','2');await p19.click('.dlg footer .btn.primary');await p19.waitForTimeout(200);
  const ln19=await e19(()=>__f.App.pages[0].objs.filter(o=>o.type==='link').map(o=>o.url||('page'+__f.App.pages.findIndex(p=>p.id===o.page))));
  ok('links made with the Link tool: a web address and a page',ln19.join()==='https://example.com,page1',ln19);
  await p19.keyboard.press('l');
  await p19.mouse.move(...at19(70,200));await p19.mouse.down();await p19.mouse.move(...at19(200,240),{steps:4});
  const zb19a=await e19(()=>document.querySelectorAll('.zbox').length);
  await e19(()=>document.dispatchEvent(new PointerEvent('pointercancel',{bubbles:true,pointerId:1})));
  await p19.mouse.move(...at19(220,260),{steps:2});await p19.mouse.up();await p19.waitForTimeout(250);
  const zb19b=await e19(()=>({zbox:document.querySelectorAll('.zbox').length,dlg:document.querySelectorAll('.dlg').length}));
  ok('a cancelled rubber-band drag (pointercancel) removes its box and makes no link',zb19a===1&&zb19b.zbox===0&&zb19b.dlg===0,[zb19a,zb19b]);
  /* a pinch in Link: the second finger starts nothing, the pinch cancels the box, and lifting a finger makes no link (V2) */
  await p19.keyboard.press('l');
  const pz19=await e19(([a,b])=>{const mk=(t,id,x,y,pr)=>new PointerEvent(t,{bubbles:true,cancelable:true,button:0,buttons:1,pointerId:id,isPrimary:pr,pointerType:'touch',clientX:x,clientY:y});
    const tg=document.elementFromPoint(a[0],a[1]),n0=document.querySelectorAll('.zbox').length;
    tg.dispatchEvent(mk('pointerdown',7,a[0],a[1],true));tg.dispatchEvent(mk('pointerdown',8,b[0],b[1],false));
    const n1=document.querySelectorAll('.zbox').length;__fi.bus.emit('pinch');const n2=document.querySelectorAll('.zbox').length;
    document.dispatchEvent(mk('pointermove',7,b[0]+40,b[1]+40,true));document.dispatchEvent(mk('pointerup',7,b[0]+40,b[1]+40,true));document.dispatchEvent(mk('pointerup',8,a[0],a[1],false));
    return {n0,n1,n2,dlg:document.querySelectorAll('.dlg').length};},[at19(70,300),at19(220,360)]);
  await p19.waitForTimeout(250);
  ok('a second finger starts no box, a pinch cancels the Link box, and lifting a finger makes no link',pz19.n0===0&&pz19.n1===1&&pz19.n2===0&&pz19.dlg===0,pz19);
  /* an up from a stray pointer leaves the box and makes nothing; Escape cancels the box; the same in Crop (WN3) */
  const sp19=async(key,at)=>{
    await p19.keyboard.press(key);
    const r=await e19(([a,b,k])=>{const mk=(t,id,x,y,pr)=>new PointerEvent(t,{bubbles:true,cancelable:true,button:0,buttons:1,pointerId:id,isPrimary:pr,pointerType:'mouse',clientX:x,clientY:y});
      const tg=document.elementFromPoint(a[0],a[1]),pg=__f.App.pages[0],c0=JSON.stringify(pg.crop||null),nl=pg.objs.length;
      tg.dispatchEvent(mk('pointerdown',7,a[0],a[1],true));document.dispatchEvent(mk('pointermove',7,a[0]+60,a[1]+40,true));
      document.dispatchEvent(mk('pointerup',9,b[0],b[1],false));
      const n1=document.querySelectorAll('.zbox').length,d1=document.querySelectorAll('.dlg').length;
      document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));
      const n2=document.querySelectorAll('.zbox').length;
      document.dispatchEvent(mk('pointerup',7,a[0]+60,a[1]+40,true));
      return {n1,d1,n2,dlg:document.querySelectorAll('.dlg').length,crop:JSON.stringify(pg.crop||null)===c0,objs:pg.objs.length===nl};},[at(70,300),at(400,500),key]);
    await p19.waitForTimeout(250);return r;
  };
  const sl19=await sp19('l',at19);
  ok('Link: an up from a stray pointer leaves the box, Escape cancels it, and no link is made',sl19.n1===1&&sl19.d1===0&&sl19.n2===0&&sl19.dlg===0&&sl19.objs,sl19);
  const sc19=await sp19('c',at19);
  ok('Crop: an up from a stray pointer leaves the box, Escape cancels it, and no crop is made',sc19.n1===1&&sc19.d1===0&&sc19.n2===0&&sc19.dlg===0&&sc19.crop,sc19);
  await p19.keyboard.press('v');
  const rd19=await e19(()=>{const H=__f.History;H.clear();H.push('A1');H.push('A2');H.undoNow();const r0=H.redo.length;H.push('A3');const r1=H.redo.length;H.revert();const r2=H.redo.length;H.push('A4');H.drop();return {r0,r1,r2,r3:H.redo.length,u:H.undo.length};});
  ok('History.revert and History.drop give the redo stack back (the API)',rd19.r0===1&&rd19.r1===0&&rd19.r2===1&&rd19.r3===1&&rd19.u===1,rd19);
  const rc19=await e19(async()=>{const F=__fi,A=__f.App,H=__f.History,px='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
    const R={},n0=A.pages[A.cur].objs.length;
    F.placeMany([{w:40,h:40,hash:'rc19',url:px,name:'t.png'}],{p:A.pages[A.cur],x:50,y:300});
    const imgId=A.pages[A.cur].objs.filter(x=>x.type==='image').at(-1).id;
    const again=()=>{H.push('R1');H.undoNow();__f.Sel.set(A.pages[A.cur].id,[imgId]);return A.pages[A.cur].objs.find(x=>x.id===imgId);};
    const labels=()=>H.undo.map(s=>s.label).join();
    let o=again(),u0=H.undo.length;
    F.Crop.start();F.Crop.done();R.unchanged={redo:H.redo.length,du:H.undo.length-u0};
    o=again();u0=H.undo.length;F.Crop.start();F.Crop.cancel();R.cancelled={redo:H.redo.length,du:H.undo.length-u0};
    o=again();u0=H.undo.length;F.Crop.start();F.flipSel('h');F.Crop.done();o=A.pages[A.cur].objs.find(x=>x.id===imgId);
    R.flipEnter={top:H.undo.at(-1).label,crop:labels().includes('Crop image'),du:H.undo.length-u0,flip:!!o.flipH};
    H.undoNow();o=A.pages[A.cur].objs.find(x=>x.id===imgId);R.flipEnter.undone=!o.flipH;
    o=again();u0=H.undo.length;F.Crop.start();F.flipSel('h');F.Crop.cancel();o=A.pages[A.cur].objs.find(x=>x.id===imgId);
    R.flipEsc={top:H.undo.at(-1).label,crop:labels().includes('Crop image'),du:H.undo.length-u0,flip:!!o.flipH,crop2:!!o.crop};
    H.undoNow();o=A.pages[A.cur].objs.find(x=>x.id===imgId);R.flipEsc.undone=!o.flipH;
    const p=A.pages[A.cur],t=F.mkText(p,'hi',true);H.push('Add text');p.objs.push(t);__f.Viewer.refresh(p);
    H.push('R2');H.undoNow();const t2=A.pages[A.cur].objs.find(x=>x.id===t.id);
    F.TextEdit.start(t2,A.pages[A.cur],{caret:0});const ru=H.redo.length;F.TextEdit.done();R.text={before:ru,redo:H.redo.length};
    H.clear();A.pages[A.cur].objs=A.pages[A.cur].objs.filter(x=>x.id!==imgId&&x.id!==t.id);__f.Viewer.refresh(A.pages[A.cur]);__f.Sel.clear?.();
    R.n=A.pages[A.cur].objs.length-n0;return R;});
  ok('an unchanged or cancelled Crop and an unchanged text edit leave Redo alone (C1-5, real paths)',rc19.unchanged.redo===1&&rc19.unchanged.du===0&&rc19.cancelled.redo===1&&rc19.cancelled.du===0&&rc19.text.redo===1,rc19);
  ok('an Inspector change during Crop stays undoable after Enter or Esc, and only the Crop step goes',rc19.flipEnter.top==='Flip horizontally'&&!rc19.flipEnter.crop&&rc19.flipEnter.du===1&&rc19.flipEnter.flip&&rc19.flipEnter.undone&&rc19.flipEsc.top==='Flip horizontally'&&!rc19.flipEsc.crop&&rc19.flipEsc.du===1&&rc19.flipEsc.flip&&rc19.flipEsc.undone&&!rc19.flipEsc.crop2,rc19);
  const wc19=await e19(()=>{const F=__fi,A=__f.App,H=__f.History,px='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
    F.placeMany([{w:40,h:40,hash:'wc19',url:px,name:'t.png'}],{p:A.pages[A.cur],x:50,y:300});
    const imgId=A.pages[A.cur].objs.filter(x=>x.type==='image').at(-1).id,get=()=>A.pages[A.cur].objs.find(x=>x.id===imgId);
    __f.Sel.set(A.pages[A.cur].id,[imgId]);
    const R={};F.Crop.start();const S=F.Crop.on;S.fw=S.FW/2;F.Crop.apply();/* a handle drag's effect */
    F.flipSel('h');R.after={crop:!!get().crop,on:!!F.Crop.on,top:H.undo.at(-1).label,below:H.undo.at(-2).label,flip:!!get().flipH};
    F.Crop.cancel();R.esc={crop:!!get()?.crop};
    H.undoNow();R.u1={flip:!!get()?.flipH,crop:!!get()?.crop};
    H.undoNow();R.u2={flip:!!get()?.flipH,crop:!!get()?.crop};
    H.clear();A.pages[A.cur].objs=A.pages[A.cur].objs.filter(x=>x.id!==imgId);__f.Viewer.refresh(A.pages[A.cur]);__f.Sel.clear?.();return R;});
  ok('an Inspector change during a moved Crop applies the crop first: flip on top of Crop image, and undo brings back no cancelled crop (W1)',wc19.after.crop&&!wc19.after.on&&wc19.after.top==='Flip horizontally'&&wc19.after.below==='Crop image'&&wc19.after.flip&&wc19.esc.crop&&!wc19.u1.flip&&wc19.u1.crop&&!wc19.u2.crop,wc19);
  const kp19=await e19(()=>{const F=__fi,A=__f.App,H=__f.History,px='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
    F.placeMany([{w:40,h:40,hash:'kp19',url:px,name:'t.png'}],{p:A.pages[A.cur],x:50,y:300});
    const imgId=A.pages[A.cur].objs.filter(x=>x.type==='image').at(-1).id,get=()=>A.pages[A.cur].objs.find(x=>x.id===imgId);
    __f.Sel.set(A.pages[A.cur].id,[imgId]);
    F.Crop.start();const S=F.Crop.on;S.fw=S.FW/2;F.Crop.apply();
    const rng=document.querySelector('#insp-body input[type=range][aria-label="Opacity"]');
    rng.value='60';rng.dispatchEvent(new Event('input',{bubbles:true}));
    const first={op:get().opacity,val:rng.value};/* the first input applies, and the slider isn't reset to the old value (Y1) */
    const same=document.querySelector('#insp-body input[type=range][aria-label="Opacity"]')===rng;
    rng.value='30';rng.dispatchEvent(new Event('input',{bubbles:true}));
    window.__kp19={imgId,same,first,op:get().opacity,crop:!!get().crop,on:!!F.Crop.on};
    F.Crop.start();const S2=F.Crop.on;S2.fw=S2.FW/3;F.Crop.apply();/* a second crop, for the size field */
    const w=[...document.querySelectorAll('#insp-body input.nf')].find(i=>i.getAttribute('aria-label')==='Width');w.focus();
    window.__kp19.x0=get().x;window.__kp19.y0=get().y;window.__kp19.w0=get().w;window.__kp19.n0=H.undo.length;
    return window.__kp19;});
  await p19.keyboard.press('ArrowUp');await p19.keyboard.press('ArrowUp');
  const kq19=await e19(()=>{const F=__fi,A=__f.App,H=__f.History,K=window.__kp19,o=A.pages[A.cur].objs.find(x=>x.id===K.imgId),ae=document.activeElement;
    const R={inField:!!ae&&ae.getAttribute('aria-label')==='Width'&&ae.isConnected,dw:o.w-K.w0,moved:o.x!==K.x0||o.y!==K.y0,nudges:H.undo.slice(K.n0).filter(s=>s.label==='Nudge').length};
    ae.blur();return new Promise(r=>setTimeout(()=>{R.reset=!!document.querySelector('#insp-body')?.textContent.includes('Reset crop');
      H.clear();A.pages[A.cur].objs=A.pages[A.cur].objs.filter(x=>x.id!==K.imgId);__f.Viewer.refresh(A.pages[A.cur]);__f.Sel.clear?.();delete window.__kp19;r(R);},100));});
  ok('during a moved Crop an opacity drag keeps going on the same slider and applies the crop once, and the first input applies too (X1, Y1)',kp19.same&&kp19.first.op===0.6&&kp19.first.val==='60'&&kp19.op===0.3&&kp19.crop&&!kp19.on,kp19);
  ok('during a moved Crop, ArrowUp in the Width field keeps focus and nudges nothing (X1)',kq19.inField&&kq19.dw>0&&kq19.nudges===0&&kq19.reset,kq19);
  const yp19=await e19(async()=>{const F=__fi,A=__f.App,H=__f.History,px='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',wait=ms=>new Promise(r=>setTimeout(r,ms));
    F.placeMany([{w:40,h:40,hash:'yp19',url:px,name:'t.png'}],{p:A.pages[A.cur],x:50,y:300});
    const imgId=A.pages[A.cur].objs.filter(x=>x.type==='image').at(-1).id,get=()=>A.pages[A.cur].objs.find(x=>x.id===imgId);
    __f.Sel.set(A.pages[A.cur].id,[imgId]);
    if(document.activeElement) document.activeElement.blur();
    F.Crop.start();const S=F.Crop.on;S.fw=S.FW/2;F.Crop.apply();
    const q=()=>document.querySelector('#insp-body input[type=range][aria-label="Opacity"]'),rng=q(),R={};
    const pe=t=>new PointerEvent(t,{bubbles:true,composed:true,pointerId:7,pointerType:'mouse',buttons:t==='pointerup'?0:1});
    rng.dispatchEvent(pe('pointerdown'));/* a press that gives the slider no focus (Safari, touch) */
    R.focusOut=!document.querySelector('#insp-body').contains(document.activeElement);
    rng.value='60';rng.dispatchEvent(new Event('input',{bubbles:true}));
    await wait(50);await wait(50);
    R.same1=q()===rng&&rng.isConnected;R.op1=get().opacity;
    rng.value='40';rng.dispatchEvent(new Event('input',{bubbles:true}));
    await wait(50);
    R.same2=q()===rng&&rng.isConnected;R.op2=get().opacity;
    rng.dispatchEvent(pe('pointerup'));
    await wait(80);
    R.after={gone:!rng.isConnected,reset:!!document.querySelector('#insp-body')?.textContent.includes('Reset crop')};
    H.clear();A.pages[A.cur].objs=A.pages[A.cur].objs.filter(x=>x.id!==imgId);__f.Viewer.refresh(A.pages[A.cur]);__f.Sel.clear?.();return R;});
  ok('during a moved Crop a slider held by a pointer that took no focus stays in place until the pointer is released (Y2)',yp19.focusOut&&yp19.same1&&yp19.op1===0.6&&yp19.same2&&yp19.op2===0.4&&yp19.after.gone&&yp19.after.reset,yp19);
  const ym19=await e19(async()=>{const F=__fi,A=__f.App,H=__f.History,px='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',wait=ms=>new Promise(r=>setTimeout(r,ms));
    const body=()=>document.querySelector('#insp-body'),btn=l=>[...body().querySelectorAll('button')].find(b=>b.getAttribute('aria-label')===l||b.textContent.trim()===l),
      fld=l=>[...body().querySelectorAll('input.nf')].find(i=>i.getAttribute('aria-label')===l);
    const key=(el,k)=>{el.focus();el.dispatchEvent(new KeyboardEvent('keydown',{key:k,bubbles:true,cancelable:true}));};
    const typed=(l,v)=>()=>{const el=fld(l);el.focus();el.value=v;key(el,'Enter');return el;},up=l=>()=>{const el=fld(l);key(el,'ArrowUp');return el;},
      click=l=>()=>{btn(l).click();},snap=o=>o?JSON.stringify([o.x,o.y,o.w,o.h,o.rot,o.opacity,o.flipH,o.flipV,o.locked,o.z]):'gone';
    const C=[['Lock',click('Lock'),'Lock'],
      ['X typed',typed('X','100pt'),'Move'],['Y typed',typed('Y','100pt'),'Move'],['Width typed',typed('Width','30pt'),'Resize'],['Height typed',typed('Height','20pt'),'Resize'],['Rotation typed',typed('Rotation','30'),'Rotate'],
      ['X up',up('X'),'Move'],['Y up',up('Y'),'Move'],['Width up',up('Width'),'Resize'],['Height up',up('Height'),'Resize'],['Rotation up',up('Rotation'),'Rotate'],
      ['Rotate left',click('Rotate 90° left'),'Rotate left'],['Rotate right',click('Rotate 90° right'),'Rotate right'],
      ['Opacity',()=>{const r=body().querySelector('input[type=range][aria-label="Opacity"]');r.value='50';r.dispatchEvent(new Event('input',{bubbles:true}));return r;},'Change opacity'],
      ['Flip horizontal',click('Flip horizontal'),'Flip horizontally'],['Flip vertical',click('Flip vertical'),'Flip vertically'],
      ['Align left',click('Align left'),'Align to page'],['Align centers horizontally',click('Align centers horizontally'),'Align to page'],['Align right',click('Align right'),'Align to page'],
      ['Align top',click('Align top'),'Align to page'],['Align centers vertically',click('Align centers vertically'),'Align to page'],['Align bottom',click('Align bottom'),'Align to page'],
      ['Send backward',click('Send backward'),'Send backward'],['Send to back',click('Send to back'),'Send to back'],['Delete',click('Delete'),'Delete image']];
    const N=[['Keep proportions',click('Keep proportions')],['Crop',click('Crop')]];
    const errs=[],onerr=e=>errs.push(String(e.message));window.addEventListener('error',onerr);
    const mk=async(i)=>{F.placeMany([{w:40,h:40,hash:'ym19'+i,url:px,name:'t.png'}],{p:A.pages[A.cur],x:50,y:300});
      const id=A.pages[A.cur].objs.filter(x=>x.type==='image').at(-1).id;__f.Sel.set(A.pages[A.cur].id,[id]);
      if(document.activeElement) document.activeElement.blur();
      F.Crop.start();const S=F.Crop.on;S.fw=S.FW/2;F.Crop.apply();await wait(30);return id;};
    const get=id=>A.pages[A.cur].objs.find(x=>x.id===id),clean=id=>{H.clear();A.pages[A.cur].objs=A.pages[A.cur].objs.filter(x=>x.id!==id);__f.Viewer.refresh(A.pages[A.cur]);__f.Sel.clear?.();};
    const bad=[],keep0=F.ObjPanel.keep;let i=0;
    for(const [name,act,label] of C){
      const id=await mk(i++),b0=snap(get(id)),n0=H.undo.length;let el=null;
      try{el=act();}catch(e){bad.push(name+': threw '+e.message);}
      const o=get(id),top=H.undo.at(-1)?.label||'',below=H.undo.at(-2)?.label,fieldy=el&&el.tagName==='INPUT'&&el.type!=='range';
      const why=[];
      if(F.Crop.on) why.push('crop still on');
      if(name!=='Delete'&&!(o?.crop&&Math.abs(o.crop.w-0.5)<1e-6)) why.push('crop lost');
      if(!(top===label||(label==='Delete image'&&top.startsWith('Delete')))) why.push('top '+top);
      if(below!=='Crop image') why.push('below '+below);
      if(H.undo.length!==n0+1) why.push('entries '+(H.undo.length-n0));
      if(snap(o)===b0) why.push('no change');
      if(el&&el.tagName==='INPUT'&&(!el.isConnected||(fieldy&&document.activeElement!==el))) why.push('element lost');
      await wait(80);
      if(fieldy&&(!el.isConnected||document.activeElement!==el)) why.push('element lost later');
      if(document.activeElement&&document.activeElement!==document.body) document.activeElement.blur();
      await wait(80);
      if(name!=='Delete'&&!body().textContent.includes('Reset crop')) why.push('no Reset crop');
      if(name!=='Delete'){H.undoNow();if(!get(id)?.crop||snap(get(id))!==b0) why.push('undo 1');H.undoNow();if(get(id)?.crop) why.push('undo 2');}
      else{H.undoNow();if(!get(id)?.crop) why.push('undo 1');H.undoNow();if(get(id)?.crop) why.push('undo 2');}
      if(why.length) bad.push(name+': '+why.join(', '));
      clean(id);
    }
    for(const [name,act] of N){
      const id=await mk(i++),n0=H.undo.length;try{act();}catch(e){bad.push(name+': threw '+e.message);}
      if(name==='Keep proportions') act();/* back to where it was */
      const why=[];
      if(!F.Crop.on) why.push('crop ended');
      if(H.undo.length!==n0) why.push('entries '+(H.undo.length-n0));
      F.Crop.done();await wait(80);
      if(!(get(id)?.crop&&Math.abs(get(id).crop.w-0.5)<1e-6)) why.push('crop lost');
      if(!body().textContent.includes('Reset crop')) why.push('no Reset crop');
      if(why.length) bad.push(name+': '+why.join(', '));
      clean(id);
    }
    window.removeEventListener('error',onerr);
    return {bad,errs,keep:F.ObjPanel.keep===keep0,n:C.length+N.length};});
  ok('during a moved Crop every control of the image Inspector applies the crop first and then its own change, in place (Y3)',ym19.bad.length===0&&ym19.errs.length===0&&ym19.keep&&ym19.n===27,ym19);
  const zsc19=await e19(()=>{const d=document.querySelector('#desk');return [d.scrollLeft,d.scrollTop];});
  /* Z1: a real press on the page during a moved Crop applies it (Crop's Mode down() must stay a method) */
  await p19.keyboard.press('v');
  const zset19=async(two)=>e19(async(two)=>{const F=__fi,A=__f.App,H=__f.History,px='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
    H.clear();const p=A.pages[0];window.__zcur=A.cur;A.cur=0;
    F.placeMany([{w:40,h:40,hash:'zc19',url:px,name:'t.png'}],{p,x:50,y:300});
    const id=p.objs.filter(x=>x.type==='image').at(-1).id;let id2=null;
    if(two){F.placeMany([{w:40,h:40,hash:'zd19',url:px,name:'u.png'}],{p,x:250,y:300});id2=p.objs.filter(x=>x.type==='image').at(-1).id;}
    __f.Sel.set(p.id,[id]);
    F.Crop.start();const S=F.Crop.on;S.fw=S.FW/2;F.Crop.apply();
    const v=__f.Viewer.views.get(p.id),r=v.wrap.getBoundingClientRect();
    let c2=null;if(id2){const q=v.omap?.get(id2)?.getBoundingClientRect();if(q) c2=[q.left+q.width/2,q.top+q.height/2];}
    return {id,id2,l:r.left,t:r.top,z:A.z,on:!!F.Crop.on,c2};},two);
  const zres19=()=>e19(({id,id2})=>{const A=__f.App,H=__f.History,p=A.pages[0],o=p.objs.find(x=>x.id===id),F=__fi;
    const R={on:!!F.Crop.on,crop:!!o.crop,top:H.undo.at(-1)?.label,sel:[...__f.Sel.ids],id2};
    H.clear();p.objs=p.objs.filter(x=>x.id!==id&&x.id!==id2);__f.Viewer.refresh(p);__f.Sel.clear?.();A.cur=window.__zcur;return R;},{id:zA19.id,id2:zA19.id2});
  let zA19=await zset19(false);const ze0=errs.length;
  await p19.mouse.click(zA19.l+300*zA19.z,zA19.t+720*zA19.z);await p19.waitForTimeout(150);
  const zr19=await zres19();
  ok('a real click on the page during a moved image Crop applies the crop and throws nothing (Z1)',zA19.on&&!zr19.on&&zr19.crop&&zr19.top==='Crop image'&&errs.length===ze0,{zA19,zr19,errs:errs.slice(ze0)});
  zA19=await zset19(true);const ze1=errs.length;
  /* the second image's own center (a press outside the crop applies it and is consumed: the selection stays the cropped image, as on main) */
  await p19.mouse.click(zA19.c2[0],zA19.c2[1]);await p19.waitForTimeout(150);
  const zr19b=await zres19();
  ok('a real click on another object during a moved image Crop applies the crop, throws nothing and is consumed: the cropped image stays selected (Z1)',!!zA19.c2&&zA19.on&&!zr19b.on&&zr19b.crop&&zr19b.top==='Crop image'&&errs.length===ze1&&zr19b.sel.length===1&&zr19b.sel[0]===zA19.id,{zA19,zr19b,errs:errs.slice(ze1)});
  /* Z2: toolbar Undo during an unchanged Crop or text edit keeps the redo entry of the step undone */
  const zu19=await e19(()=>{const F=__fi,A=__f.App,H=__f.History,px='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
    const R={},P=()=>A.pages[0],cur0=A.cur;A.cur=0;
    F.placeMany([{w:40,h:40,hash:'zu19',url:px,name:'t.png'}],{p:P(),x:50,y:300});
    const id=P().objs.filter(x=>x.type==='image').at(-1).id,sel=()=>__f.Sel.set(P().id,[id]);
    const lab=a=>a.map(s=>s.label).join();
    H.clear();H.push('ZA');H.push('ZB');H.undoNow();sel();F.Crop.start();
    let err=null;try{__fi.Actions.run('undo');}catch(e){err=String(e);}
    R.crop={err,redo:lab(H.redo),undo:lab(H.undo),on:!!F.Crop.on};
    try{H.redoNow();}catch(e){R.crop.err2=String(e);}
    R.crop.after={redo:lab(H.redo),undo:lab(H.undo)};
    H.clear();sel();F.Crop.start();
    err=null;try{__fi.Actions.run('undo');}catch(e){err=String(e);}
    R.only={err,on:!!F.Crop.on,u:H.undo.length,r:H.redo.length};
    const mk=()=>{const t=F.mkText(P(),'hi',true);P().objs.push(t);__f.Viewer.refresh(P());return t;};
    const edit=(pdf,only)=>{/* an unchanged edit, then toolbar Undo: a new box (drop path) or an edit of a PDF line (revert path) */
      H.clear();if(!only){H.push('ZA');H.push('ZB');H.undoNow();}
      let t;if(pdf){H.push('Edit text');t=mk();F.TextEdit.start(t,P(),{noHistory:true,fromPdf:true,caret:0});}
      else{t=mk();F.TextEdit.start(t,P(),{caret:0});}
      let e=null;try{__fi.Actions.run('undo');}catch(x){e=String(x);}
      const r={err:e,on:!!F.TextEdit.on,redo:lab(H.redo),undo:lab(H.undo),started:true};
      H.clear();P().objs=P().objs.filter(x=>x.id!==t.id&&x.type!=='patch');__f.Viewer.refresh(P());return r;};
    R.text=edit(false,false);R.textOnly=edit(false,true);R.pdf=edit(true,false);R.pdfOnly=edit(true,true);
    H.clear();P().objs=P().objs.filter(x=>x.id!==id);__f.Viewer.refresh(P());__f.Sel.clear?.();A.cur=cur0;
    return R;});
  ok('toolbar Undo during an unchanged Crop closes it and keeps both redo entries; Redo restores the step undone (Z2)',!zu19.crop.err&&!zu19.crop.on&&zu19.crop.redo==='ZB,ZA'&&zu19.crop.after.undo==='ZA'&&zu19.crop.after.redo==='ZB',zu19);
  ok('toolbar Undo during an unchanged Crop that is the only undo entry throws nothing (Z2)',!zu19.only.err&&!zu19.only.on&&zu19.only.u===0,zu19);
  ok('toolbar Undo during an unchanged text edit closes it and keeps the redo entries (Z2)',!zu19.text.err&&!zu19.text.on&&zu19.text.redo==='ZB,ZA'&&zu19.text.undo==='',zu19);
  ok('toolbar Undo during an unchanged edit of a PDF line (the revert path) keeps the redo entries in order (Z2)',!zu19.pdf.err&&!zu19.pdf.on&&zu19.pdf.redo==='ZB,ZA'&&zu19.pdf.undo==='',zu19);
  ok('toolbar Undo during an unchanged text edit that is the only undo entry throws nothing, new box or PDF line (Z2)',!zu19.textOnly.err&&!zu19.textOnly.on&&zu19.textOnly.undo===''&&!zu19.pdfOnly.err&&!zu19.pdfOnly.on&&zu19.pdfOnly.undo==='',zu19);
  await e19(([x,y])=>{const d=document.querySelector('#desk');d.scrollLeft=x;d.scrollTop=y;},zsc19);
  const nt19=await e19(()=>{const A=__f.App,H=__f.History,n0=A.pages[A.cur].objs.length;
    H.clear();H.push('N1');H.push('N2');H.undoNow();const r0=H.redo.length,p=A.pages[A.cur];
    __fi.Tools.get('note').down({button:0,target:document.body,preventDefault(){}},{p,x:300,y:400});
    const added=p.objs.length-n0,r1=H.redo.length;__f.CmPop.close();
    const r={r0,added,r1,gone:A.pages[A.cur].objs.length-n0,redo:H.redo.length};
    H.clear();return r;});
  ok('closing an empty new note gives Redo back and removes the note',nt19.r0===1&&nt19.added===1&&nt19.r1===0&&nt19.gone===0&&nt19.redo===1,nt19);
  /* AA2: undo while a new note's popup is open with its text typed and deleted: the restore decides, the popup changes no history */
  for(const how of ['key','toolbar']){
    await e19(()=>{const A=__f.App,H=__f.History;H.clear();H.push('NA');H.undoNow();/* the restore replaces the page objects */const p=A.pages[A.cur];window.__nn0=p.objs.length;
      __fi.Tools.get('note').down({button:0,target:document.body,preventDefault(){}},{p,x:300,y:400});});
    await p19.waitForFunction(()=>__f.CmPop.cur,null,{timeout:3000}).catch(()=>{});
    await e19(()=>__f.CmPop.cur?.ta.focus());
    await p19.keyboard.type('a');await p19.keyboard.press('Backspace');
    await e19(()=>{document.querySelector('#desk').focus();});
    const ne0=errs.length;
    if(how==='key') await p19.keyboard.press('Control+z');else await p19.click('#top [data-act="undo"]');
    await p19.waitForTimeout(150);
    const na19=await e19(()=>{const A=__f.App,H=__f.History,lab=a=>a.map(s=>s.label).join(),r={undo:lab(H.undo),redo:lab(H.redo),n:A.pages[A.cur].objs.length-window.__nn0,pop:!!__f.CmPop.cur};
      __f.History.undoNow();r.after={undo:lab(H.undo),n:A.pages[A.cur].objs.length-window.__nn0};H.clear();return r;});
    ok('undo with a new note’s popup open (text typed and deleted) leaves Add note on Undo, the edit on Redo and the note, which one more Undo removes ('+how+') (AA2, AB1)',na19.undo==='Add note'&&na19.redo==='Edit comment'&&na19.n===1&&!na19.pop&&na19.after.undo===''&&na19.after.n===0&&errs.length===ne0,na19);
    await e19(()=>{const A=__f.App;const p=A.pages[A.cur];p.objs=p.objs.filter(o=>o.type!=='note');__f.Viewer.refresh(p);__f.Sel.clear?.();});
  }
  /* AB1: a real click on toolbar Undo with an empty new note's popup open undoes one step, not two */
  await e19(()=>{const A=__f.App,H=__f.History;H.clear();H.push('MV');const p=A.pages[A.cur];window.__nn0=p.objs.length;
    __fi.Tools.get('note').down({button:0,target:document.body,preventDefault(){}},{p,x:300,y:400});});
  await p19.waitForFunction(()=>__f.CmPop.cur,null,{timeout:3000}).catch(()=>{});
  await p19.click('#top [data-act="undo"]');await p19.waitForTimeout(150);
  const ab19=await e19(()=>{const A=__f.App,H=__f.History,lab=a=>a.map(s=>s.label).join(),r={undo:lab(H.undo),redo:lab(H.redo),n:A.pages[A.cur].objs.length-window.__nn0,pop:!!__f.CmPop.cur};H.clear();return r;});
  ok('a real click on toolbar Undo with an empty new note open undoes only the note (AB1)',ab19.undo==='MV'&&ab19.redo==='Add note'&&ab19.n===0&&!ab19.pop,ab19);
  /* AD1/AD2: a real click on a toast's Undo with an empty new note's popup open undoes the deletion the toast named, not the note */
  await e19(()=>{const A=__f.App,H=__f.History,p=A.pages[A.cur];H.clear();const t=__fi.mkText(p,'AD toast',true);H.push('Add text');p.objs.push(t);__f.Viewer.refresh(p);
    window.__ad0=p.objs.length;window.__adId=t.id;__f.Sel.set(p.id,[t.id]);document.querySelectorAll('.toast').forEach(t=>t.remove());document.activeElement?.blur?.();});
  await p19.keyboard.press('Delete');
  await p19.waitForFunction(()=>[...document.querySelectorAll('.toast button')].some(b=>b.textContent==='Undo'),null,{timeout:3000}).catch(()=>{});
  await e19(()=>{const A=__f.App,p=A.pages[A.cur];__f.Sel.clear?.();__fi.Tools.get('note').down({button:0,target:document.body,preventDefault(){}},{p,x:300,y:400});});
  await p19.waitForFunction(()=>__f.CmPop.cur,null,{timeout:3000}).catch(()=>{});
  const ad0=errs.length,adb=await p19.locator('.toast button',{hasText:'Undo'}).last().boundingBox();
  if(adb) await p19.mouse.click(adb.x+adb.width/2,adb.y+adb.height/2);
  await p19.waitForTimeout(250);
  const ad19=await e19(()=>{const A=__f.App,H=__f.History,lab=a=>a.map(s=>s.label).join(),p=A.pages[A.cur],r={found:true,undo:lab(H.undo),redo:lab(H.redo),back:p.objs.some(o=>o.id===window.__adId),notes:p.objs.filter(o=>o.type==='note').length,pop:!!__f.CmPop.cur};
    p.objs=p.objs.filter(o=>o.id!==window.__adId);__f.Viewer.refresh(p);H.clear();return r;});
  ok('a real click on a toast’s Undo with an empty new note open undoes the deletion it named: the note is dropped, the object is back, Redo holds the deletion (AD1, AD2)',!!adb&&ad19.back&&ad19.notes===0&&!ad19.pop&&ad19.undo==='Add text'&&/^Delete/.test(ad19.redo)&&errs.length===ad0,ad19);
  /* AE2: Enter on a toast's Undo with an empty new note's popup open undoes the deletion the toast named, not the note */
  await e19(()=>{const A=__f.App,H=__f.History,p=A.pages[A.cur];H.clear();const t=__fi.mkText(p,'AE toast',true);H.push('Add text');p.objs.push(t);__f.Viewer.refresh(p);
    window.__ae0=p.objs.length;window.__aeId=t.id;__f.Sel.set(p.id,[t.id]);document.querySelectorAll('.toast').forEach(t=>t.remove());document.activeElement?.blur?.();});
  await p19.keyboard.press('Delete');
  await p19.waitForFunction(()=>[...document.querySelectorAll('.toast button')].some(b=>b.textContent==='Undo'),null,{timeout:3000}).catch(()=>{});
  await e19(()=>{const A=__f.App,p=A.pages[A.cur];__f.Sel.clear?.();__fi.Tools.get('note').down({button:0,target:document.body,preventDefault(){}},{p,x:300,y:400});});
  await p19.waitForFunction(()=>__f.CmPop.cur,null,{timeout:3000}).catch(()=>{});
  const ae0=errs.length,aeb=await p19.locator('.toast button',{hasText:'Undo'}).last().boundingBox();
  if(aeb){await e19(()=>{[...document.querySelectorAll('.toast button')].filter(b=>b.textContent==='Undo').pop().focus();});await p19.keyboard.press('Enter');}
  await p19.waitForTimeout(250);
  const ae19=await e19(()=>{const A=__f.App,H=__f.History,lab=a=>a.map(s=>s.label).join(),p=A.pages[A.cur],r={found:true,undo:lab(H.undo),redo:lab(H.redo),back:p.objs.some(o=>o.id===window.__aeId),notes:p.objs.filter(o=>o.type==='note').length,pop:!!__f.CmPop.cur};
    p.objs=p.objs.filter(o=>o.id!==window.__aeId);__f.Viewer.refresh(p);H.clear();return r;});
  ok('Enter on a focused toast’s Undo with an empty new note open undoes the deletion it named: the note is dropped, the object is back, Redo holds the deletion (AE2)',!!aeb&&ae19.back&&ae19.notes===0&&!ae19.pop&&ae19.undo==='Add text'&&/^Delete/.test(ae19.redo)&&errs.length===ae0,ae19);
  /* AB2: an image dropped on a page lands on it though an Undo replaced the page objects while it decoded; a gone page frees the images */
  const dr19=await e19(async()=>{const A=__f.App,H=__f.History,I=__f.Img,F=__fi;
    const px='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
    const mkf=n=>{const b=Uint8Array.from(atob(px),c=>c.charCodeAt(0));return new File([b],n,{type:'image/png'});};
    const pt=()=>{const r=__f.Viewer.views.get(A.pages[A.cur].id).wrap.getBoundingClientRect();return {clientX:r.left+r.width/2,clientY:r.top+r.height/2};};
    const cnt=()=>A.pages[A.cur].objs.filter(o=>o.type==='image').length,R={};
    H.clear();let n0=cnt();
    F.Hooks.drop([mkf('ab2a.png')],pt());H.push('QQ');H.undoNow();
    for(let i=0;i<40&&cnt()===n0;i++) await new Promise(r=>setTimeout(r,50));
    R.placed=cnt()-n0;if(R.placed) H.undoNow();H.clear();
    const d0=I.discard,freed=[];I.discard=a=>{freed.push(1);return d0.call(I,a);};
    const pg=A.pages[A.cur];n0=cnt();
    F.Hooks.drop([mkf('ab2b.png')],pt());const ci=A.cur;A.pages.splice(ci,1,Object.assign({},pg,{id:'ab2-gone'}));/* the dropped-on page is gone */
    await new Promise(r=>setTimeout(r,800));A.pages.splice(ci,1,pg);I.discard=d0;
    R.goneAdded=cnt()-n0;R.freed=freed.length;H.clear();return R;});
  ok('an image dropped on a page lands on it though an Undo replaced the page while it decoded (AB2)',dr19.placed===1,dr19);
  ok('an image dropped on a page that has since gone is not placed and its asset is freed (AB2)',dr19.goneAdded===0&&dr19.freed===1,dr19);
  const ob19=await e19(async()=>{const F=__fi,A=__f.App,id0=A.pages[0].id,load0=F.Outline.load,n0=A.outline.length;
    F.Outline.load=async()=>[{id:'bz1',title:'Chapter',page:id0,y:null,url:null,bold:false,italic:false,color:null,open:false,kids:[]}];
    const mk=pids=>{const src={id:'zz'+pids.join(),name:'x.pdf',pids};A.sources.set(src.id,src);return src;};
    F.bus.emit('inserted',{src:mk(['gone-page'])});await new Promise(r=>setTimeout(r,50));const n1=A.outline.length;
    F.bus.emit('inserted',{src:mk(['gone-page',id0])});await new Promise(r=>setTimeout(r,50));const n2=A.outline.length;
    F.Outline.load=load0;A.outline.length=n0;A.sources.delete('zzgone-page');A.sources.delete('zzgone-page,'+id0);return {n0,n1,n2};});
  ok('an undone insert gets no bookmark group when its outline finishes loading late',ob19.n1===ob19.n0&&ob19.n2===ob19.n0+1,ob19);
  const pi19=await e19(()=>{const A=__f.App,cur=A.pages[A.cur],ghost={...cur,id:'gone-page',objs:[]},nb=cur.objs.length;
    const px='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
    __fi.placeMany([{w:40,h:40,hash:'pi19',url:px,name:'t.png'}],{p:ghost,x:50,y:50});
    const r={onCur:cur.objs.length-nb,onGhost:ghost.objs.length};__f.History.undoNow();return r;});
  ok('an image placed on a page that has since gone lands on the current page instead',pi19.onCur===1&&pi19.onGhost===0,pi19);
  await e19(()=>{__f.goToPage(1);});await p19.waitForTimeout(500);
  const pr19b=await e19(()=>{const v=__f.Viewer.views.get(__f.App.pages[1].id),r=v.wrap.getBoundingClientRect();return {l:r.left,t:r.top,z:__f.App.z};});
  await p19.keyboard.press('c');
  await p19.mouse.move(pr19b.l+50*pr19b.z,pr19b.t+40*pr19b.z);await p19.mouse.down();await p19.mouse.move(pr19b.l+400*pr19b.z,pr19b.t+300*pr19b.z,{steps:6});await p19.mouse.up();await p19.waitForTimeout(400);
  const cr19=await e19(()=>__f.App.pages[1].crop&&Object.values(__f.App.pages[1].crop).map(v=>Math.round(v)));
  ok('Crop page keeps the box you drag',!!cr19&&Math.abs(cr19[0]-50)<3&&Math.abs(cr19[1]-40)<3&&Math.abs(cr19[2]-350)<4&&Math.abs(cr19[3]-260)<4,cr19);
  const [dl28]=await Promise.all([p19.waitForEvent('download',{timeout:30000}),p19.click('#top [data-act="save"]')]);
  const f28=path.join(D7,'pagetools.pdf');await dl28.saveAs(f28);const F28=facts(f28),L28=(F28.annx?.[0]||[]).filter(a=>a.s==='/Link');
  ok('saved: links work (a web address, a page), the crop is the crop box, headers and footers are text',L28.some(a=>a.uri==='https://example.com/')&&L28.some(a=>a.dest===1)&&/Page 1 of 2/.test(F28.text?.[0])&&/ABC0001/.test(F28.text?.[0])&&/Page 2 of 2/.test(F28.text?.[1])&&/ABC0002/.test(F28.text?.[1])&&F28.crop?.[1]&&Math.abs(F28.crop[1][0]-50)<3&&Math.abs(F28.crop[1][3]-(792-40))<3,[L28,F28.text,F28.crop]);
  /* ----- An edit in a PDF printed by Chrome: the PDF's own font (Identity-H), the subset that has the letter, on its line ----- */
  for(const c of b.contexts()) await c.close().catch(()=>{});
  /* the printed page names DejaVu fonts, which Windows lacks: embed the fetched ones so Chromium prints them, as on the Linux container */
  const FF20=[['DejaVu Sans','DejaVuSans.ttf',400],['DejaVu Sans Mono','DejaVuSansMono.ttf',400],['DejaVu Sans Mono','DejaVuSansMono-Bold.ttf',700]].map(([n,f,w])=>fs.existsSync(E.font(f))?`@font-face{font-family:'${n}';font-weight:${w};src:url(data:font/ttf;base64,${fs.readFileSync(E.font(f)).toString('base64')})}`:'').join('');
  const NB20=`<!doctype html><html><head><meta charset="utf-8"><style>${FF20}body{margin:40px;font-family:'DejaVu Sans',sans-serif}.cell{display:flex;gap:8px}.prompt{font:13px/17px 'DejaVu Sans Mono',monospace;color:#307fc1;width:60px;text-align:right;padding-top:5px}.ed{flex:1;background:#f5f5f5;border:1px solid #e0e0e0;padding:4px 6px}pre{margin:0;font:13px/17px 'DejaVu Sans Mono',monospace;color:#212121}.c1{color:#408080;font-style:italic}.k{color:#008000;font-weight:bold}</style></head><body><div class="cell"><div class="prompt">[ ]:</div><div class="ed"><pre><span class="c1"># import required libraries</span>
<span class="k">import</span> numpy <span class="k">as</span> np
<span class="k">import</span> scipy.signal <span class="k">as</span> sig</pre></div></div></body></html>`;
  if(!CHROMIUM) skips.push('An edit in a PDF printed by Chrome (Chromium only, page.pdf)');else{
  {const pn=await b.newPage();await pn.setContent(NB20);await pn.evaluate(()=>document.fonts.ready);require('fs').writeFileSync(path.join(D7,'nb.pdf'),await pn.pdf({format:'Letter',printBackground:true}));await pn.close();}
  require('fs').writeFileSync(path.join(D7,'nchk.py'),`import sys,json,pypdfium2 as pdfium,pikepdf
f=sys.argv[1];d=pdfium.PdfDocument(f);pg=d[0];tp=pg.get_textpage();t=tp.get_text_range();i=t.find('sinnal');out={'text':t}
if i>=0:
  sc=4;im=pg.render(scale=sc).to_pil().convert('L');H=pg.get_height()
  def ink(k):
    l,bt,r,tt=tp.get_charbox(k);c=im.crop((int(l*sc),int((H-tt)*sc),int(r*sc)+1,int((H-bt)*sc)+1));return sum(1 for v in c.getdata() if v<128)
  out['ink']=[ink(i+2),ink(i+3)]
P=pikepdf.open(f);out['fonts']=[str(v.get('/BaseFont')) for v in P.pages[0].Resources.Font.values()]
print(json.dumps(out))`);
  const p20=await b.newPage({viewport:{width:1400,height:900}});p20.on('pageerror',e=>errs.push(e.message));
  await p20.route('**/pdf-lib.min.js',r=>r.fulfill({path:PL,contentType:'text/javascript'}));
  const e20=(f,a)=>p20.evaluate(f,a);
  await p20.goto('http://127.0.0.1:'+HP+'/index.html');await p20.waitForFunction(()=>window.__f);
  const [fc30]=await Promise.all([p20.waitForEvent('filechooser'),p20.click('#hmain .tile[data-act="open"]')]);
  await fc30.setFiles(path.join(D7,'nb.pdf'));
  await p20.waitForFunction(()=>__f.App.pages.length===1&&!!document.querySelector('#pages .pw .textLayer span'),null,{timeout:15000});
  await p20.click('#desk',{position:{x:5,y:5}});await p20.keyboard.press('Control+0');await p20.waitForTimeout(700);
  const cp20=await e20(async()=>{const p=__f.App.pages[0],m=await __f.TextModel.get(p),r=__f.Viewer.views.get(p.id).wrap.getBoundingClientRect(),z=__f.App.z,l=m.lines.find(l=>/signal/.test(l.text));return l&&{x:r.left+(l.ux0+60)*z,y:r.top+(l.uy-0.3*l.size)*z,uy:l.uy};});
  await p20.click('#rail [data-group="edit"]');await p20.keyboard.press('e');
  await p20.mouse.click(cp20.x,cp20.y);await p20.waitForTimeout(500);
  await p20.keyboard.press('Control+a');await p20.keyboard.type('import scipy.sinnal as sig');await p20.keyboard.press('Escape');await p20.waitForTimeout(1500);
  const st20=await e20(()=>{const f=__f,p=f.App.pages[0],tx=p.objs.find(o=>o.type==='text'),v=f.Viewer.views.get(p.id),el=tx&&v.pg.querySelector(`.ob[data-oid="${tx.id}"] .tx`);return {text:tx?.text,pf:tx?.pf?.bn,ln:tx?.pf?.ln,fam:el?.style.fontFamily};});
  ok('an edit in a PDF printed by Chrome keeps the PDF’s own font (Identity-H)',st20.text==='n'&&/DejaVuSansMono$/.test(st20.pf||'')&&!!st20.ln&&(st20.fam||'').replace(/"/g,'').startsWith(st20.ln),st20);
  const base20=async z=>{await e20(z=>__f.setZoom(z),z);await p20.waitForTimeout(700);return e20(uy=>{const f=__f,p=f.App.pages[0],tx=p.objs.find(o=>o.type==='text'),v=f.Viewer.views.get(p.id),W=v.wrap.getBoundingClientRect(),ln=v.pg.querySelector(`.ob[data-oid="${tx.id}"] .ln`),s=document.createElement('span');s.style.cssText='display:inline-block;width:0;height:0;vertical-align:baseline';ln.append(s);const y=s.getBoundingClientRect().top;s.remove();return Math.round(Math.abs(y-(W.top+uy*f.App.z))*1000)/1000;},cp20.uy);};
  const be20=[await base20(1),await base20(2.5),await base20(0.8)];
  ok('the edit sits on its line at any zoom (within 0.15 px)',be20.every(d=>d<0.15),be20);
  await e20(()=>__f.setZoom(1));await p20.waitForTimeout(300);
  const [dl30]=await Promise.all([p20.waitForEvent('download',{timeout:30000}),p20.click('#top [data-act="save"]')]);
  const f30=path.join(D7,'nb-edited.pdf');await dl30.saveAs(f30);
  let n30={};try{n30=JSON.parse(PYX([`${path.join(D7,'nchk.py')}`,`${f30}`]).toString());}catch(e){console.log('nchk failed',String(e.stderr||e).slice(-300));}
  ok('saved: the new letter is in its line and drawn like its neighbour, from the subset that has it (not Courier)',/scipy\.sinnal/.test(n30.text||'')&&!!n30.ink&&n30.ink[0]>20&&Math.abs(n30.ink[0]-n30.ink[1])<=0.25*n30.ink[1]&&!(n30.fonts||[]).some(x=>/Courier/.test(x)),n30);
  }
  /* ----- Stage 5 part 1: the logo goes home and keeps the document; palettes; the color-scheme declarations ----- */
  for(const c of b.contexts()) await c.close().catch(()=>{});
  const p21=await b.newPage({viewport:{width:1400,height:900}});p21.on('pageerror',e=>errs.push(e.message));
  const e21=(f,a)=>p21.evaluate(f,a),cls21=()=>e21(()=>document.querySelector('#app').classList.contains('home'));
  await p21.goto('http://127.0.0.1:'+HP+'/index.html');await p21.waitForFunction(()=>window.__f);
  await p21.waitForSelector('#hdocs .hd-empty',{timeout:4000}).catch(()=>{});
  const em21=await e21(()=>({empty:document.querySelector('#hdocs .hd-empty')?.textContent||'',back:document.querySelector('#hnav .hn-back').hidden,tiles:[...document.querySelectorAll('#hmain .tile .tl-lab')].map(t=>t.textContent)}));
  ok('a first visit: the tiles, no Back button, and the documents area inviting you to start',/No documents yet/.test(em21.empty)&&em21.back&&JSON.stringify(em21.tiles)==='["Open a file","Blank document","Images to PDF","Take a tour"]',em21);
  const [fc31]=await Promise.all([p21.waitForEvent('filechooser'),p21.click('#hmain .tile[data-act="open"]')]);
  await fc31.setFiles(path.join(D7,'test.pdf'));await p21.waitForFunction(()=>__f.App.pages.length===2);
  await p21.click('#desk',{position:{x:5,y:5}});await p21.keyboard.press('Control+0');await p21.waitForTimeout(400);
  await e21(()=>__f.goToPage(1));await p21.waitForTimeout(600);
  const sc21=await e21(()=>document.querySelector('#desk').scrollTop);
  await p21.click('#b-home');await p21.waitForSelector('#hdocs .hd-row.front',{timeout:5000}).catch(()=>{});
  const h21=await e21(()=>({home:document.querySelector('#app').classList.contains('home'),welcome:getComputedStyle(document.querySelector('#welcome')).display,pages:getComputedStyle(document.querySelector('#pages')).display,card:document.querySelector('#hdocs [data-g="open"] .hd-row.front')?.textContent,back:document.querySelector('#hnav .hn-back:not([hidden])')?.title,n:__f.App.pages.length,rail:getComputedStyle(document.querySelector('#rail')).display}));
  ok('the logo goes to the home page and keeps the document, listed under Open now, with Back at the top of the pane',h21.home&&h21.welcome==='grid'&&h21.pages==='none'&&/test\.pdf/.test(h21.card||'')&&/2 pages/.test(h21.card||'')&&/Current/.test(h21.card||'')&&/Back to test\.pdf/.test(h21.back||'')&&h21.n===2&&h21.rail==='none',h21);
  const t21=await e21(()=>document.querySelector('#desk').dataset.tool);
  await p21.keyboard.press('h');await p21.waitForTimeout(100);
  const k21=await e21(()=>({tool:document.querySelector('#desk').dataset.tool,n:__f.App.pages.length}));
  ok('at home, keys don’t reach the hidden document',k21.tool===t21&&k21.n===2&&await cls21(),[t21,k21]);
  await p21.keyboard.press('Escape');await p21.waitForTimeout(700);
  const b21=await e21(()=>({pages:getComputedStyle(document.querySelector('#pages')).display,top:document.querySelector('#desk').scrollTop,title:document.title}));
  ok('Escape goes back to the document where it was',!(await cls21())&&b21.pages!=='none'&&Math.abs(b21.top-sc21)<4&&/test\.pdf/.test(b21.title),[sc21,b21]);
  await p21.click('#b-home');await p21.waitForTimeout(200);await p21.click('#hnav .hn-back');await p21.waitForTimeout(300);
  ok('Back goes back too',!(await cls21()));
  await p21.click('#b-theme');await p21.waitForSelector('.menu');
  const m21=await e21(()=>({head:document.querySelector('.menu .mh')?.textContent,items:[...document.querySelectorAll('.menu button')].map(b=>b.textContent.trim()),sw:document.querySelectorAll('.menu .sw').length}));
  ok('the theme menu lists the palettes, each with a swatch',m21.head==='Colors'&&['Blue pencil','Harbor','Evergreen','Lagoon','Orchid','Sunset','Library','Mono'].every(n=>m21.items.includes(n))&&m21.sw===8&&m21.items.includes('Dark'),m21);
  await p21.click('.menu button:has-text("Evergreen")');await p21.waitForTimeout(150);
  const tok21=()=>e21(()=>({pal:document.documentElement.dataset.palette||'',acc:getComputedStyle(document.documentElement).getPropertyValue('--accent').trim(),cs:getComputedStyle(document.documentElement).colorScheme,pref:localStorage.getItem('folio:palette'),chip:getComputedStyle(document.querySelector('.tool[aria-pressed="true"]')||document.body).backgroundColor,top:getComputedStyle(document.querySelector('#top')).backgroundColor,fd:document.documentElement.classList.contains('fd'),meta:document.querySelector('meta[name="color-scheme"]')?.content}));
  const c21a=await tok21();
  await p21.click('#b-theme');await p21.click('.menu button:has-text("Dark")');await p21.waitForTimeout(150);
  const c21b=await tok21();
  await p21.reload();await p21.waitForFunction(()=>window.__f);const c21c=await tok21();
  ok('a palette recolors light and dark, its bars too, and is remembered (no forced dark here)',c21a.pal==='evergreen'&&c21a.acc==='#2E7D32'&&c21a.pref==='"evergreen"'&&c21a.top==='rgb(30, 58, 43)'&&c21b.acc==='#A3E635'&&c21b.top==='rgb(10, 18, 12)'&&c21c.pal==='evergreen'&&c21c.acc==='#A3E635'&&!c21a.fd&&c21a.chip==='rgb(163, 230, 53)',[c21a,c21b,c21c]);
  ok('light declares only light (blocking forced dark where honored), dark declares dark, in the meta tag and on :root',c21a.meta==='only light'&&/only/.test(c21a.cs)&&/light/.test(c21a.cs)&&c21b.meta==='dark'&&c21b.cs==='dark',[c21a.meta,c21a.cs,c21b.meta,c21b.cs]);
  await p21.click('#b-theme');await p21.click('.menu button:has-text("Blue pencil")');await p21.click('#b-theme');await p21.click('.menu button:has-text("Match system")');await p21.waitForTimeout(100);
  const c21d=await tok21();
  ok('Blue pencil is the default and clears the palette, and the active tool is the yellow highlighter again',c21d.pal===''&&c21d.pref==='"pencil"'&&c21d.chip==='rgb(245, 213, 71)',c21d);
  /* ----- Stage 5 part 2: watermarks (text behind the content, an image above it), on screen and in saved files ----- */
  for(const c of b.contexts()) await c.close().catch(()=>{});
  require('fs').writeFileSync(path.join(D7,'wchk.py'),`import sys,json,pikepdf,pypdfium2 as pdfium
f=sys.argv[1];P=pikepdf.open(f);out={'pages':[]}
for pg in P.pages:
  c=pg.Contents;data=b''.join(x.read_bytes() for x in c) if isinstance(c,pikepdf.Array) else c.read_bytes()
  out['pages'].append({'wm':b'/Watermark' in data,'draft':b'DRAFT' in data or b'<' in data and b'/Watermark' in data,'imgs':len(list(pg.images.keys()))})
d=pdfium.PdfDocument(f);im=d[0].render(scale=1).to_pil().convert('RGB');out['mid']=im.getpixel((306,396));out['corner']=im.getpixel((20,20))
print(json.dumps(out))`);
  const p22=await b.newPage({viewport:{width:1400,height:900}});p22.on('pageerror',e=>errs.push(e.message));
  await p22.route('**/pdf-lib.min.js',r=>r.fulfill({path:PL,contentType:'text/javascript'}));
  const e22=(f,a)=>p22.evaluate(f,a);
  await p22.goto('http://127.0.0.1:'+HP+'/index.html');await p22.waitForFunction(()=>window.__f);
  const [fc32]=await Promise.all([p22.waitForEvent('filechooser'),p22.click('#hmain .tile[data-act="open"]')]);
  await fc32.setFiles(path.join(D7,'test.pdf'));await p22.waitForFunction(()=>__f.App.pages.length===2);
  await p22.click('#rail [data-group="edit"]');await p22.click('#strip [data-act="wm"]');await p22.waitForSelector('.dlg');
  const d22=await e22(()=>({text:document.querySelector('.dlg input.field')?.value,segs:[...document.querySelectorAll('.dlg .seg')].length}));
  const L22=await e22(()=>{const i=document.querySelector('.dlg input[aria-label="Size"]'),l=i?.previousElementSibling,r=i?.getBoundingClientRect(),q=l?.getBoundingClientRect();return {w:r&&Math.round(r.width),dy:r&&q?Math.round(Math.abs((r.top+r.height/2)-(q.top+q.height/2))):99,lab:l?.textContent};});
  ok('the watermark dialog: Size sits beside its number box, which keeps its width',L22.lab==='Size'&&L22.w<110&&L22.dy<8,L22);
  await p22.click('.dlg footer .btn.primary');await p22.waitForTimeout(500);
  const w22=await e22(()=>({wm:__f.App.wm,n:document.querySelectorAll('#pages .ly-wm.behind .wm-t').length,t:document.querySelector('#pages .ly-wm .wm-t')?.textContent}));
  ok('Watermark: DRAFT by default, behind the content, on every page',d22.text==='DRAFT'&&w22.wm?.mode==='behind'&&w22.wm?.rot===45&&w22.n===2&&w22.t==='DRAFT',[d22,w22]);
  const [dl33]=await Promise.all([p22.waitForEvent('download',{timeout:30000}),p22.click('#top [data-act="save"]')]);
  const f33=path.join(D7,'wm.pdf');await dl33.saveAs(f33);let W33={};try{W33=JSON.parse(PYX([`${path.join(D7,'wchk.py')}`,`${f33}`]).toString());}catch(e){console.log('wchk failed',String(e.stderr||e).slice(-300));}
  ok('saved: a watermark artifact on both pages, tinting the middle of the page, the corner still white',W33.pages?.length===2&&W33.pages.every(x=>x.wm)&&W33.mid&&W33.mid[0]<250&&W33.mid[0]>120&&W33.corner?.every(v=>v>=250),W33);
  await p22.click('#strip [data-act="wm"]');await p22.waitForSelector('.dlg');await p22.click('.dlg button:has-text("Image")');
  const [fc34]=await Promise.all([p22.waitForEvent('filechooser'),p22.click('.dlg button:has-text("Choose image")')]);await fc34.setFiles(path.join(D7,'orient6.jpg'));await p22.waitForTimeout(400);
  await p22.click('.dlg button:has-text("Above the content")');await p22.click('.dlg footer .btn.primary');await p22.waitForTimeout(500);
  const i22=await e22(()=>({k:__f.App.wm?.kind,mode:__f.App.wm?.mode,img:document.querySelectorAll('#pages .ly-wm:not(.behind) img').length}));
  const [dl35]=await Promise.all([p22.waitForEvent('download',{timeout:30000}),p22.click('#top [data-act="save"]')]);
  const f35=path.join(D7,'wm2.pdf');await dl35.saveAs(f35);let W35={};try{W35=JSON.parse(PYX([`${path.join(D7,'wchk.py')}`,`${f35}`]).toString());}catch(e){}
  ok('an image watermark above the content, saved as an image on each page',i22.k==='image'&&i22.mode==='above'&&i22.img===2&&W35.pages?.every(x=>x.wm&&x.imgs>=1),[i22,W35]);
  await p22.keyboard.press('Control+z');await p22.waitForTimeout(300);
  const u22=await e22(()=>({k:__f.App.wm?.kind,n:document.querySelectorAll('#pages .ly-wm').length}));
  await p22.keyboard.press('Control+z');await p22.waitForTimeout(300);
  const u22b=await e22(()=>({wm:__f.App.wm,n:document.querySelectorAll('#pages .ly-wm').length}));
  ok('undo goes back to the text watermark, then to none',u22.k==='text'&&u22.n===2&&u22b.wm===null&&u22b.n===0,[u22,u22b]);
  /* ----- Stage 5 part 3: the shortcut sheet ----- */
  await p22.click('#desk',{position:{x:5,y:5}});await p22.keyboard.press('Shift+Slash');await p22.waitForSelector('.dlg .ks',{timeout:5000}).catch(()=>{});
  const k23=await e22(()=>{const d=document.querySelector('.dlg');const rows=[...document.querySelectorAll('.ks-row')].map(r=>r.textContent);return {title:d?.querySelector('h2,.title,header')?.textContent||d?.textContent.slice(0,40),n:rows.length,undo:rows.some(r=>/^Undo/.test(r)),tool:rows.some(r=>/^Edit text/.test(r)&&/E$/.test(r)),secs:[...document.querySelectorAll('.ks-sec h3')].map(x=>x.textContent)};});
  ok('? opens the shortcut sheet: every group’s tools with their keys, and the document’s keys',/Keyboard shortcuts/.test(k23.title||'')&&k23.n>30&&k23.undo&&k23.tool&&k23.secs.includes('Edit tools')&&k23.secs.includes('Document'),k23);
  await p22.keyboard.type('zoom');await p22.waitForTimeout(150);
  const k23b=await e22(()=>[...document.querySelectorAll('.ks-row')].filter(r=>!r.hidden&&!r.closest('.ks-sec[hidden]')).map(r=>r.textContent));
  ok('the sheet’s search keeps only matching shortcuts',k23b.length>=3&&k23b.every(t=>/zoom/i.test(t)),k23b);
  await p22.keyboard.press('Escape');await p22.waitForTimeout(150);
  const k23c=await e22(()=>!!document.querySelector('.dlg .ks'));
  await p22.click('#top [data-act="keys"]');await p22.waitForTimeout(200);
  const k23d=await e22(()=>!!document.querySelector('.dlg .ks'));await p22.keyboard.press('Escape');
  ok('Escape closes it, and the top bar’s keyboard button opens it',!k23c&&k23d,[k23c,k23d]);
  /* ----- Stage 5 part 2: a browser forcing dark pages (Chrome's real flag, full Chromium build): detected, compensated ----- */
  for(const c of b.contexts()) await c.close().catch(()=>{});
  let bF=null;if(!CHROMIUM) skips.push('forced dark (Chromium only)');else try{bF=await chromium.launch({...(E.CHROME?{executablePath:E.CHROME}:{channel:'chromium'}),args:['--enable-features=WebContentsForceDark']});}catch(e){skips.push('forced dark (no full Chromium)');console.log('force-dark checks skipped: no full Chromium build',String(e).slice(0,120));}
  if(bF){
    const shot=async(pF,nm,sel)=>{const f=path.join(D7,nm+'.png');await pF.screenshot({path:f});const pts=await pF.evaluate(S=>S.map(s=>{const e=typeof s==='string'?document.querySelector(s):null,r=e?e.getBoundingClientRect():null;return r?[Math.round(r.left+r.width/2),Math.round(r.top+r.height/2)]:s;}),sel);
      return JSON.parse(PYX([`-c`,`import sys,json;from PIL import Image;im=Image.open(sys.argv[1]).convert('RGB');print(json.dumps([im.getpixel(tuple(p)) for p in json.loads(sys.argv[2])]))`,`${f}`,`${JSON.stringify(pts)}`]).toString());};
    const run=async th=>{
      const cF=await bF.newContext({viewport:{width:1100,height:760},colorScheme:null}),pF=await cF.newPage();pF.on('pageerror',e=>errs.push('force dark: '+e.message));
      await pF.goto('http://127.0.0.1:'+HP+'/index.html');await pF.waitForFunction(()=>window.__f);
      await pF.evaluate(t=>localStorage.setItem('folio:theme',JSON.stringify(t)),th);await pF.reload();await pF.waitForFunction(()=>window.__f);
      const [fcF]=await Promise.all([pF.waitForEvent('filechooser'),pF.click('#hmain .tile[data-act="open"]')]);
      await fcF.setFiles(path.join(process.argv[2],'test.pdf'));await pF.waitForFunction(()=>__f.App.pages.length===2&&!!document.querySelector('#pages .pw canvas'));
      await pF.evaluate(()=>{const f=__f,pg=f.App.pages[0];pg.objs.push({id:'fw',type:'shape',shape:'rect',x:300,y:290,w:140,h:50,rot:0,fill:'#FFFFFF',whiteout:true},{id:'fr',type:'shape',shape:'rect',x:300,y:220,w:140,h:50,rot:0,fill:'#C00000'},
        {id:'fk',type:'shape',shape:'rect',x:100,y:300,w:120,h:40,rot:0,fill:'#000000'},{id:'fz',type:'shape',shape:'rect',x:60,y:395,w:480,h:15,rot:0,fill:'#00C800',z:'back'},{id:'fh',type:'markup',kind:'hl',color:'#FFD54F',sel:'x',q:[[0,0,120,0,0,40,120,40]],fixed:true,x:100,y:430,w:120,h:40,rot:0,ann:{by:'Me',at:Date.now(),txt:''}});f.App.wm={kind:'text',text:'BEHIND',font:'sans',bold:true,size:110,color:'#C62828',opacity:0.5,rot:0,mode:'behind',pages:''};f.objsChanged(pg);f.WM.all();});
      await pF.waitForTimeout(900);
      const st=await pF.evaluate(()=>({cls:document.documentElement.className,theme:document.documentElement.dataset.theme||''}));
      const tp=await pF.evaluate(()=>{const r=document.querySelector('#top .t-r').getBoundingClientRect();return [Math.round(r.left-14),Math.round(r.top+6)];});/* the top bar's own background (the middle of its right group can be an icon) */
      /* two rows of points across the page's centre, where the big BEHIND letters stand: one row over the green back shape (multiplied over a letter's stem, plain green between letters), one row over the watermark alone */
      const rows=await pF.evaluate(()=>{const f=__f,p=f.App.pages[0],r=f.Viewer.views.get(p.id).pg.getBoundingClientRect(),s=r.width/p.w,xs=[];for(let x=70;x<=540;x+=5) xs.push(x);
        return [372,402].map(y=>xs.map(x=>[Math.round(r.left+x*s),Math.round(r.top+y*s)]));});
      const px=await shot(pF,'fd-'+th,[tp,'.ob[data-oid="fw"]','.ob[data-oid="fr"]','.ob[data-oid="fk"]','.ob[data-oid="fh"]',[0,0],...rows[0],...rows[1]]);
      const n=rows[0].length,wmRow=px.slice(6,6+n),zRow=px.slice(6+n);
      await cF.close();return {st,px:px.slice(0,6),wmRow,zRow};
    };
    const L=await run('light'),Dk=await run('dark'),Sy=await run('system');
    /* Chromium 141 darkened pages even where they declared only light (the case Folio detects: Opera's Force dark pages does too);
       newer builds (159 here) honor it. Probe the build once: where it honors it, the same two checks expect no darkening instead. */
    const honors=await (async()=>{const c=await bF.newContext({colorScheme:null}),q=await c.newPage();await q.setContent('<body>x');
      const r=await q.evaluate(()=>{const el=document.createElement('div');el.style.cssText='color-scheme:only light;color:light-dark(rgb(1, 2, 3),rgb(4, 5, 6));background-color:Canvas';document.body.append(el);return getComputedStyle(el).color;});await c.close();return r==='rgb(1, 2, 3)';})();
    if(honors) console.log('forced dark: this Chromium honors only light, so the full-Chromium section expects no darkening (Opera-style forcing is not exercised by it; the emulated section covers the app side)');
    const lum=c=>(c[0]*299+c[1]*587+c[2]*114)/1000,white=c=>c.every(v=>v>=245),yel=c=>c[0]>200&&c[1]>160&&c[2]<140;
    if(honors) ok('a Chromium that honors only light, with the flag on, is not taken for one that darkens pages: no forced-dark classes under Light, and Dark still shows its own dark theme',!/\bfd\b/.test(L.st.cls)&&L.st.theme==='light'&&!/\bfd\b/.test(Sy.st.cls)&&!/\bfd\b/.test(Dk.st.cls)&&Dk.st.theme==='dark',[L.st,Dk.st,Sy.st]);
    else ok('a browser that darkens pages despite only light is detected: Folio shows its own dark theme, chosen Light included',/\bfd\b/.test(L.st.cls)&&/fd-d/.test(L.st.cls)&&L.st.theme==='dark'&&/fd-d/.test(Dk.st.cls)&&/fd-d/.test(Sy.st.cls)&&Sy.st.theme==='dark',[L.st,Dk.st,Sy.st]);
    ok(honors?'forced dark flag on, Light chosen, in a Chromium that honors only light: the light interface, page items exact (whiteout white, red red, black black, yellow highlight)':'forced dark, Light chosen: the dark interface, page items exact (whiteout white, red red, black black, yellow highlight)',(honors?lum(L.px[0])>200:lum(L.px[0])<60)&&white(L.px[1])&&L.px[2][0]>170&&L.px[2][1]<40&&L.px[2][2]<40&&lum(L.px[3])<30&&yel(L.px[4]),L.px);
    ok('forced dark, Dark: page items keep their exact colors (whiteout white, red red, black black, yellow highlight)',lum(Dk.px[0])<60&&white(Dk.px[1])&&Dk.px[2][0]>170&&Dk.px[2][1]<40&&Dk.px[2][2]<40&&lum(Dk.px[3])<30&&yel(Dk.px[4]),Dk.px);
    /* in this Chromium (it honors only light) nothing is forced, so this proves the colors stay as painted: the Behind watermark's letters stay red, and a green shape sent to the back is multiplied over a letter (darker green) and plain green elsewhere, under Light and Dark. */
    const wmRed=r=>r.filter(c=>c[0]>200&&c[0]-c[1]>40&&Math.abs(c[1]-c[2])<15).length,zMul=r=>r.filter(c=>c[0]<60&&c[2]<60&&c[1]>60&&c[1]<150).length,zPlain=r=>r.filter(c=>c[0]<60&&c[2]<60&&c[1]>170).length;
    ok('forced dark: the Behind watermark keeps its red and a colored shape sent to the back is multiplied over it (z table, multiply), under Light and Dark',[L,Dk].every(T=>wmRed(T.wmRow)>=3&&zMul(T.zRow)>=3&&zPlain(T.zRow)>=3),[L,Dk].map(T=>[wmRed(T.wmRow),zMul(T.zRow),zPlain(T.zRow)]));
    await bF.close();
  }
  /* ----- Forced dark, emulated (every build, in the default headless shell): a browser that darkens pages makes Folio show its own
     dark theme under Light and paint its page items with inverted inline colors (FDX), which the browser's own inversion turns
     back into the exact ones. The checks above prove that in a real forcing build only where one exists (Chromium 141 did, 159
     honors only light); here the detection is set by hand (FD.on) and the DOM and inline styles are checked, not pixels. ----- */
  for(const c of b.contexts()) await c.close().catch(()=>{});
  {const pE=await b.newPage({viewport:{width:1100,height:760}});pE.on('pageerror',e=>errs.push('emulated force dark: '+e.message));
   await pE.goto('http://127.0.0.1:'+HP+'/index.html');await pE.waitForFunction(()=>window.__f);
   await pE.evaluate(()=>localStorage.setItem('folio:theme',JSON.stringify('light')));await pE.reload();await pE.waitForFunction(()=>window.__f);
   const [fcE]=await Promise.all([pE.waitForEvent('filechooser'),pE.click('#hmain .tile[data-act="open"]')]);
   await fcE.setFiles(path.join(D7,'test.pdf'));await pE.waitForFunction(()=>__f.App.pages.length===2&&!!document.querySelector('#pages .pw canvas'));
   const preE=await pE.evaluate(()=>({theme:document.documentElement.dataset.theme||'',cls:document.documentElement.className}));
   await pE.evaluate(()=>{const f=__f,pg=f.App.pages[0];pg.objs.push({id:'fw',type:'shape',shape:'rect',x:300,y:290,w:140,h:50,rot:0,fill:'#FFFFFF',whiteout:true},{id:'fr',type:'shape',shape:'rect',x:300,y:360,w:140,h:50,rot:0,fill:'#C00000'},
     {id:'fk',type:'shape',shape:'rect',x:100,y:300,w:120,h:40,rot:0,fill:'#000000'},{id:'fh',type:'markup',kind:'hl',color:'#FFD54F',sel:'x',q:[[0,0,120,0,0,40,120,40]],fixed:true,x:100,y:430,w:120,h:40,rot:0,ann:{by:'Me',at:Date.now(),txt:''}});f.objsChanged(pg);
     f.FD.on=true;f.Theme.set(f.App.theme||'system');f.FD.apply();f.FDX.all();f.objsChanged(pg);});
   await pE.evaluate(()=>{const pg=__f.App.pages[0],B={type:'shape',shape:'rect',x:300,y:480,w:140,h:50,rot:0,fill:'#FFFFFF',stroke:'#1F5FD6',sw:2};pg.objs.push({id:'ffl',...B,flat:true},{id:'fcm',...B,y:550,ann:{by:'Me',at:1,txt:''}});__f.objsChanged(pg);});
   await pE.waitForTimeout(500);
   const eE=await pE.evaluate(()=>{const r=document.documentElement,o=id=>document.querySelector('.ob[data-oid="'+id+'"]'),q=id=>{const e=o(id);return e?{fdx:e.classList.contains('fdx'),bg:e.style.background,bd:e.style.borderColor}:null;};
     const h=o('fh');return {theme:r.dataset.theme,cls:r.className,meta:document.querySelector('meta[name="color-scheme"]')?.content,fw:q('fw'),fr:q('fr'),fk:q('fk'),hl:{fdx:!!h&&h.classList.contains('fdx'),boxes:h?h.querySelectorAll('.fd-q i').length:0,fill:h?.querySelector('.fd-q i')?.style.background||''}};});
   ok('emulated forced dark, Light chosen: Folio shows its own dark theme (data-theme dark, the fd and fd-d classes), not the light one it had',preE.theme==='light'&&!/fd-d/.test(preE.cls)&&eE.theme==='dark'&&/\bfd\b/.test(eE.cls)&&/fd-d/.test(eE.cls)&&eE.meta==='dark',[preE,eE.theme,eE.cls,eE.meta]);
   {const fx=await pE.evaluate(()=>['ffl','fcm'].map(id=>{const e=document.querySelector('.ob[data-oid="'+id+'"]');return {fdx:e.classList.contains('fdx'),bg:e.style.background};}));
    ok('emulated forced dark: a flat white shape draws like its comment twin (no fdx, no inline background)',fx.every(x=>!x.fdx&&!x.bg),JSON.stringify(fx));}
   ok('emulated forced dark: the whiteout and the highlight carry inverted inline colors (the fdx class; the highlight as boxes cut to shape), red and black shapes keep theirs untouched',eE.fw?.fdx&&eE.fw.bg==='rgb(0, 0, 0)'&&eE.fr&&!eE.fr.fdx&&eE.fr.bg==='rgb(192, 0, 0)'&&eE.fk&&!eE.fk.fdx&&eE.fk.bg==='rgb(0, 0, 0)'&&eE.hl.fdx&&eE.hl.boxes===1&&eE.hl.fill==='rgb(0, 42, 176)',[eE.fw,eE.fr,eE.fk,eE.hl]);
   const pvE=await pE.evaluate(()=>{const f=__f;f.CmStyle.save('ink',{color:'#1f5fd6',sw:6,opacity:1});f.ToolOpts.open('pen',document.querySelector('#top')||document.body);
     const cv=document.querySelector('.to-prev canvas'),k=cv.width/224,d=cv.getContext('2d').getImageData(Math.round(14*k),Math.round(40*k),1,1).data,w=cv.getContext('2d').getImageData(2,2,1,1).data;
     const ra=document.querySelector('.to-prev').getBoundingClientRect(),rb=cv.getBoundingClientRect();
     return {fd:document.documentElement.classList.contains('fd'),px:[d[0],d[1],d[2]],bg:[w[0],w[1],w[2]],same:['left','top','width','height'].every(q=>Math.abs(ra[q]-rb[q])<0.5)};});
   ok('emulated forced dark: the options preview is a canvas filling its box (no div background shows), white, and the stroke keeps its exact color',pvE.fd&&pvE.px[0]<60&&pvE.px[1]>70&&pvE.px[1]<120&&pvE.px[2]>190&&pvE.bg.every(v=>v>250)&&pvE.same,pvE);
   const dtE=await pE.evaluate(async()=>{const f=__f;f.Pop?.close?.();document.querySelector('#rail [data-group="comment"]')?.click();await new Promise(r=>setTimeout(r,300));f.CmStyle.save('ink',{color:'#1f5fd6',sw:6,opacity:1});f.setTool('pen');
     const b=document.querySelector('#strip [data-tool="pen"]'),c=getComputedStyle(b,'::after');return {pc:b.style.getPropertyValue('--pc'),inv:b.style.getPropertyValue('--pc-inv'),bg:c.backgroundColor,on:b.getAttribute('aria-pressed')};});
   ok('emulated forced dark: the lit Pen dot carries the inverse color (the button inverts it back)',dtE.on==='true'&&dtE.pc==='#1f5fd6'&&dtE.inv==='#e0a029'&&dtE.bg==='rgb(224, 160, 41)',dtE);
   {/* v1.2.3 (g): under the emulated forced dark the joined stroke's pixels, mid-stroke and after the release, have the same color */
     const cE=(x,y)=>pE.evaluate(([x,y])=>{const f=__f;return f.nativeToClient(f.Viewer.views.get(f.App.pages[0].id),x,y);},[x,y]);
     const stE=()=>pE.evaluate(()=>{const f=__f,p=f.App.pages[0],o=p.objs.find(o=>o.type==='ink'),P=[...f.Viewer.views.get(p.id).omap.get(o.id)._svg.querySelectorAll('path')],l=P[P.length-1];return {n:P.length,live:getComputedStyle(l).stroke,vis:getComputedStyle(P[1]).stroke,w:getComputedStyle(l).strokeWidth};});
     await pE.evaluate(()=>{__f.Viewer.views.get(__f.App.pages[0].id).wrap.scrollIntoView({block:'start'});__f.CmStyle.save('ink',{color:'#1f5fd6',sw:6,opacity:1});__f.setTool('pen');});await pE.waitForTimeout(300);
     const q=await Promise.all([[150,120],[300,120],[200,90],[200,200]].map(a=>cE(a[0],a[1])));
     await pE.mouse.move(q[0].x,q[0].y);await pE.mouse.down();await pE.mouse.move(q[1].x,q[1].y,{steps:4});await pE.mouse.up();await pE.waitForTimeout(200);
     await pE.evaluate(()=>{__f.Pen.last.t=performance.now();});
     await pE.mouse.move(q[2].x,q[2].y);await pE.mouse.down();await pE.mouse.move(q[3].x,q[3].y,{steps:4});await pE.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
     const avE=async nm=>{const a=await cE(198,150),z=await pE.evaluate(()=>__f.App.z),f=path.join(process.argv[2],'fix-pen-jitter-g-'+nm+'.png');
       await pE.screenshot({path:f,clip:{x:a.x,y:a.y,width:4*z,height:20*z}});
       return JSON.parse(PYX(['-c','import sys,json;from PIL import Image\nim=Image.open(sys.argv[1]).convert("RGB");w,h=im.size;px=im.load();n=w*h\nprint(json.dumps([sum(px[x,y][c] for x in range(w) for y in range(h))/n for c in range(3)]))',f]).toString());};
     const gl=await stE(),gpm=await avE('mid');await pE.mouse.up();await pE.waitForTimeout(200);const gf=await stE(),gpe=await avE('end');
     ok('emulated forced dark: the pixels of a joined stroke are the same mid-stroke and after the release (and the computed color and width match)',gl.n===3&&gf.n===2&&gl.live===gl.vis&&gl.live===gf.vis&&/^rgb\(/.test(gl.live)&&gl.w==='6px'&&gpm.every((v,i)=>Math.abs(v-gpe[i])<=6)&&gpm[2]-gpm[0]>=60&&gpm[0]<120,[gl,gf,gpm,gpe]);}
   await pE.close();}
  /* ----- Stage 5 part 3b's response: images Folio saved, taken out again (a watermark image; a moved photo) ----- */
  for(const c of b.contexts()) await c.close().catch(()=>{});
  const p24=await b.newPage({viewport:{width:1300,height:900}});p24.on('pageerror',e=>errs.push(e.message));
  await p24.route('**/pdf-lib.min.js',r=>r.fulfill({path:PL,contentType:'text/javascript'}));
  const e24=(f,a)=>p24.evaluate(f,a);
  await p24.goto('http://127.0.0.1:'+HP+'/index.html');await p24.waitForFunction(()=>window.__f);
  const open24=async f=>{await e24(()=>{__f.App.dirty=false;});const [fc]=await Promise.all([p24.waitForEvent('filechooser'),p24.click('#hmain .tile[data-act="open"], #top [data-act="open"]')]);await fc.setFiles(f);await p24.waitForFunction(n=>__f.App.docName===n&&!!__f.Viewer.views.get(__f.App.pages[0].id)?.canvas,path.basename(f),{timeout:15000});await p24.waitForTimeout(700);};
  const save24=async f=>{const [dl]=await Promise.all([p24.waitForEvent('download',{timeout:30000}),p24.click('#top [data-act="save"]')]);await dl.saveAs(f);};
  const take24=(x,y)=>e24(async([x,y])=>{const f=__f,pg=f.App.pages[0],v=f.Viewer.views.get(pg.id);await f.ImgEdit.at({v,p:pg,x,y},true);await new Promise(r=>setTimeout(r,800));const o=pg.objs.find(o=>o.type==='image'&&o.from);return {o:o&&{opacity:o.opacity,blend:o.blend,patch:o.from.patch||null},patches:pg.objs.filter(o=>o.type==='patch').length};},[x,y]);
  await open24(path.join(D7,'test.pdf'));
  await p24.click('#rail [data-group="edit"]');await p24.click('#strip [data-act="wm"]');await p24.waitForSelector('.dlg');await p24.click('.dlg button:has-text("Image")');
  const [fc38]=await Promise.all([p24.waitForEvent('filechooser'),p24.click('.dlg button:has-text("Choose image")')]);await fc38.setFiles(path.join(D7,'orient6.jpg'));await p24.waitForTimeout(300);
  await p24.click('.dlg footer .btn.primary');await p24.waitForTimeout(300);
  await save24(path.join(D7,'wm-img.pdf'));await open24(path.join(D7,'wm-img.pdf'));
  const t24=await take24(306,396);
  ok('a saved watermark image, taken out again: left out of the page (no cover hiding what is under it), opacity and multiply kept',t24.o&&t24.o.patch===null&&t24.patches===0&&t24.o.opacity===0.25&&t24.o.blend==='multiply',t24);
  await open24(path.join(D7,'images.pdf'));await take24(180,260);
  await e24(()=>{const f=__f,pg=f.App.pages[0],o=pg.objs.find(o=>o.type==='image'&&o.from);f.History.push('Move');o.x=60;o.y=60;f.objsChanged(pg);});
  await save24(path.join(D7,'moved-again.pdf'));await open24(path.join(D7,'moved-again.pdf'));
  const t24b=await take24(150,120);
  await e24(()=>{const f=__f,pg=f.App.pages[0],o=pg.objs.find(o=>o.type==='image'&&o.from);if(o){f.History.push('Move');o.x=300;o.y=500;f.objsChanged(pg);}});await p24.waitForTimeout(1200);
  const d24=await e24(()=>{const f=__f,pg=f.App.pages[0],v=f.Viewer.views.get(pg.id),c=v.canvas,s=c.width/pg.w,d=c.getContext('2d').getImageData(Math.round(72*s),Math.round(80*s),Math.round(160*s),Math.round(14*s)).data;let n=0;for(let i=0;i<d.length;i+=4) if(d[i]<100) n++;return n;});
  ok('a moved photo saved, opened again and moved once more: the text it covered shows again',t24b.o&&t24b.o.patch===null&&t24b.patches===0&&d24>100,[t24b,d24]);
  /* ----- Stage 5 part 3b: Measure (distance, perimeter, area, the scale), on screen and in saved files ----- */
  for(const c of b.contexts()) await c.close().catch(()=>{});
  const p25=await b.newPage({viewport:{width:1300,height:900}});p25.on('pageerror',e=>errs.push(e.message));
  await p25.route('**/pdf-lib.min.js',r=>r.fulfill({path:PL,contentType:'text/javascript'}));
  const e25=(f,a)=>p25.evaluate(f,a);
  await p25.goto('http://127.0.0.1:'+HP+'/index.html');await p25.waitForFunction(()=>window.__f);
  const [fc39]=await Promise.all([p25.waitForEvent('filechooser'),p25.click('#hmain .tile[data-act="open"]')]);await fc39.setFiles(path.join(D7,'test.pdf'));
  await p25.waitForFunction(()=>__f.App.pages.length===2&&!!document.querySelector('#pages .pw canvas'));
  await p25.click('#desk',{position:{x:5,y:5}});await p25.keyboard.press('Control+0');await p25.waitForTimeout(500);
  const C25=(x,y)=>e25(([x,y])=>{const f=__f,pg=f.App.pages[0],r=f.Viewer.views.get(pg.id).wrap.getBoundingClientRect(),z=f.App.z;return [r.left+x*z,r.top+y*z];},[x,y]);
  const vals25=()=>e25(()=>__f.App.pages[0].objs.filter(o=>o.type==='measure').map(o=>o.kind+' '+__f.mText(o.kind,o.pts,__f.App.mscale)));
  const labs25=()=>e25(()=>[...document.querySelectorAll('#pages .ob-ms text')].map(t=>t.textContent));
  await p25.click('#rail [data-group="comment"]');await p25.keyboard.press('d');
  {const [a,b1]=await C25(100,300),[c,d]=await C25(244,300);await p25.mouse.move(a,b1);await p25.mouse.down();await p25.mouse.move((a+c)/2,b1+3,{steps:4});await p25.keyboard.down('Shift');await p25.mouse.move(c,d+6,{steps:3});await p25.mouse.up();await p25.keyboard.up('Shift');}
  await p25.waitForTimeout(200);
  const m25=await vals25();
  ok('Distance (D): drag measures it, Shift keeps it level, in inches by default',m25.length===1&&m25[0]==='dist 2.00 in',m25);
  await pickTool(p25,'mscale');await p25.waitForSelector('.dlg');await p25.fill('.dlg input[aria-label="Length it stands for"]','10');await p25.selectOption('.dlg select[aria-label="Unit it stands for"]','ft');
  const sw25=await e25(()=>Math.round(document.querySelector('.dlg select').getBoundingClientRect().width));
  await p25.click('.dlg footer .btn.primary');await p25.waitForTimeout(300);
  const l25=await labs25();
  ok('the scale relabels every measurement (1 in = 10 ft), and its menus keep their width',l25.includes('20.00 ft')&&sw25<120,[l25,sw25]);
  await p25.keyboard.press('v');await p25.waitForTimeout(100);
  {const r=await e25(()=>{const b=document.querySelector('#pages .ob-ms .mlab rect').getBoundingClientRect();return [b.left+b.width/2,b.top+b.height/2];});
   await p25.mouse.move(r[0],r[1]);await p25.mouse.down();await p25.mouse.move(r[0]+20,r[1]-20,{steps:3});await p25.mouse.move(r[0]+30,r[1]-45,{steps:3});await p25.mouse.up();await p25.waitForTimeout(200);}
  const lb25=await e25(()=>{const o=__f.App.pages[0].objs.find(o=>o.type==='measure');return {lab:o?.lab,lead:!!document.querySelector('#pages .ob-ms line[stroke-dasharray]'),pts:o?.pts?.join()};});
  ok('a measurement’s label moves on its own, with a dashed leader back to the line',!!lb25.lab&&lb25.lab[1]<-20&&lb25.lab[0]>10&&lb25.lead,lb25);
  const bx25=await e25(()=>{__f.Sel.clear();const o=__fi.MeasureT.make(__f.App.pages[0],'dist',[100,600,300,700]);
    const el=document.querySelector(`#pages .ob-ms[data-oid="${o.id}"]`),r=el.getBoundingClientRect();let boxHit=0,n=0;
    for(let i=1;i<10;i++)for(let j=1;j<10;j++){const t=document.elementFromPoint(r.left+r.width*i/10,r.top+r.height*j/10);n++;if(t===el) boxHit++;}
    __f.History.undoNow();return {boxHit,n,w:Math.round(r.width),h:Math.round(r.height)};});
  ok('a measurement’s padded box does not catch clicks in Select (only its line, label and fill do)',bx25.n===81&&bx25.boxHit===0,bx25);
  {const o=await e25(()=>{__f.Sel.clear();const pg=__f.App.pages[0],o=__fi.MeasureT.make(pg,'dist',[100,600,300,700]),el=document.querySelector(`#pages .ob-ms[data-oid="${o.id}"]`),r=el.getBoundingClientRect(),
      at=[r.left+r.width/2,r.top+r.height/2],t=document.elementFromPoint(...at),lab=el.querySelector('.mlab rect'),lr=lab.getBoundingClientRect(),tl=document.elementFromPoint(lr.left+lr.width/2,lr.top+lr.height/2);
      const a=__fi.MeasureT.make(pg,'area',[100,100,300,100,200,250]),ae=document.querySelector(`#pages .ob-ms[data-oid="${a.id}"]`),ar=ae.getBoundingClientRect(),ta=document.elementFromPoint(ar.left+ar.width/2,ar.top+ar.height*0.6);
      return {id:o.id,line:!!t&&t.classList.contains('hit')&&el.contains(t),lab:!!tl&&el.contains(tl)&&tl!==el,area:!!ta&&ae.contains(ta)&&ta!==ae,at};});
   await p25.mouse.click(...o.at);await p25.waitForTimeout(150);
   const sel=await e25(id=>{const s=[...__f.Sel.ids].includes(id);__f.Sel.clear();__f.History.undoNow();__f.History.undoNow();return s;},o.id);
   ok('in Select, a measurement still takes clicks on its line, label and area fill',o.line&&o.lab&&o.area&&sel,[o,sel]);}
  await pickTool(p25,'mperim');
  for(const [x,y] of [[100,400],[244,400],[244,472]]){const [a,b1]=await C25(x,y);await p25.mouse.click(a,b1);await p25.waitForTimeout(100);}
  {const [a,b1]=await C25(244,472);await p25.mouse.click(a,b1);}await p25.waitForTimeout(250);
  await pickTool(p25,'marea');
  for(const [x,y] of [[320,300],[464,300],[464,444]]){const [a,b1]=await C25(x,y);await p25.mouse.click(a,b1);await p25.waitForTimeout(100);}
  await p25.keyboard.press('Enter');await p25.waitForTimeout(250);
  for(const [x,y] of [[320,520],[400,520],[400,600]]){const [a,b1]=await C25(x,y);await p25.mouse.click(a,b1);await p25.waitForTimeout(100);}
  await p25.keyboard.press('Backspace');await p25.keyboard.press('Escape');await p25.waitForTimeout(250);
  const m25b=await vals25(),live25=await e25(()=>document.querySelectorAll('#pages .ly-mlive').length);
  ok('Perimeter (double-click finishes) and Area (Enter finishes); Backspace and Escape leave an unfinished one out',m25b.join()==='dist 20.00 ft,perim 30.00 ft,area 200.00 ft\u00b2'&&live25===0,[m25b,live25]);
  await e25(()=>{const o=__f.App.pages[0].objs.find(o=>o.type==='measure'&&o.kind==='perim');o.ann.re=[{id:'mrp1',by:'Tester',txt:'check this',at:Date.now()}];});/* a reply: it must follow its measurement in the file */
  const [dl40]=await Promise.all([p25.waitForEvent('download',{timeout:30000}),p25.click('#top [data-act="save"]')]);
  const f40=path.join(D7,'measures.pdf');await dl40.saveAs(f40);
  await e25(()=>{delete __f.App.pages[0].objs.find(o=>o.type==='measure'&&o.kind==='perim').ann.re;});
  let A40=[];try{A40=JSON.parse(PYX([`-c`,`import pikepdf,json,sys;P=pikepdf.open(sys.argv[1]);A=list(P.pages[0].Annots);og=[a.objgen for a in A];print(json.dumps([[str(a.Subtype),str(a.get('/IT','')),str(a.get('/Contents','')),str(a.Measure.R) if '/Measure' in a else '',('/AP' in a and '/N' in a.AP and len(a.AP.N.read_bytes())>20),len(a.get('/L',[])),len(a.get('/Vertices',[])),[round(float(x)) for x in a.Rect],og.index(a.IRT.objgen) if '/IRT' in a and a.IRT.objgen in og else None,str(a.get('/T',''))] for a in A]))`,`${f40}`]).toString());}catch(e){}
  const has40=(s,it,t)=>A40.some(a=>a[0]===s&&a[1]===it&&a[2]===t&&a[3]==='1 in = 10 ft');
  ok('saved as Line, PolyLine and Polygon annotations with their values and the scale',has40('/Line','/LineDimension','20.00 ft')&&has40('/PolyLine','/PolyLineDimension','30.00 ft')&&has40('/Polygon','/PolygonDimension','200.00 ft\u00b2'),A40);
  {const M40=A40.filter(a=>a[1]),L40=M40.find(a=>a[0]==='/Line'),P40=M40.find(a=>a[0]==='/PolyLine'),G40=M40.find(a=>a[0]==='/Polygon'),ip=A40.indexOf(P40),rep=A40[ip+1];
   ok('each saved measurement has an appearance, a /Line of 4 numbers, 3 vertices (6 numbers) for the PolyLine and the Polygon, and a rectangle',M40.length===3&&M40.every(a=>a[4]&&a[7].every(Number.isFinite)&&a[7][2]>a[7][0]&&a[7][3]>a[7][1])&&L40[5]===4&&P40[6]===6&&G40[6]===6,A40);
   ok('a measurement’s reply is saved right after it, in reply to it',!!rep&&rep[0]==='/Text'&&rep[2]==='check this'&&rep[8]===ip&&A40.filter(a=>a[8]!=null).length===1,A40);
   let X40={};try{X40=JSON.parse(PYX([`-c`,`import sys,json,pypdfium2 as pd;im=pd.PdfDocument(sys.argv[1])[0].render(scale=1).to_pil().convert('RGB');red=lambda x0,x1,y0,y1:sum(1 for x in range(x0,x1) for y in range(y0,y1) if (lambda c:c[0]>150 and c[1]<110 and c[2]<110)(im.getpixel((x,y))));print(json.dumps({'dist':red(100,244,297,304),'perim':red(110,240,397,404),'area':red(320,464,297,304)}))`,`${f40}`]).toString());}catch(e){}
   ok('pdfium draws each measurement’s line in the saved file (its appearance resources survive)',X40.dist>100&&X40.perim>100&&X40.area>100,X40);}
  await e25(()=>{for(let i=0;i<4;i++) __f.History.undoNow();});await p25.waitForTimeout(300);
  const u25=await labs25();
  ok('undo takes back the area, the perimeter, the label’s move, then the scale',u25.join()==='2.00 in',u25);
  await p25.click('#desk',{position:{x:5,y:5}});await p25.keyboard.press('Shift+Slash');await p25.waitForSelector('.dlg .ks');await p25.waitForTimeout(150);
  const k25=await e25(()=>{const s=document.querySelector('.ks-scroll');return {x:s.scrollWidth-s.clientWidth,y:s.scrollHeight>s.clientHeight,ms:[...document.querySelectorAll('.ks-sec h3')].some(h=>h.textContent==='Measure'),d:[...document.querySelectorAll('.ks-row')].some(r=>/^Distance/.test(r.textContent)&&/D$/.test(r.textContent))};});
  await p25.keyboard.press('Escape');
  const sb25=await e25(()=>{const s=getComputedStyle(document.querySelector('#desk'));return [s.scrollbarWidth,s.scrollbarColor];});
  ok('the shortcut sheet scrolls only up and down and lists Measure; scrollbars follow the theme',k25.x<=1&&k25.y&&k25.ms&&k25.d&&sb25[0]==='thin'&&sb25[1]!=='auto',[k25,sb25]);
  /* ----- v1.6.0 step 1a: the one refit and legacy measurements (a turned box, a box wider than its points) ----- */
  {const pM=await b.newPage({viewport:{width:1300,height:900}});pM.on('pageerror',e=>errs.push(e.message));
   await pM.route('**/pdf-lib.min.js',r=>r.fulfill({path:PL,contentType:'text/javascript'}));
   const eM=(f,a)=>pM.evaluate(f,a);
   await pM.goto('http://127.0.0.1:'+HP+'/index.html');await pM.waitForFunction(()=>window.__f&&window.__fm);
   const [fcM]=await Promise.all([pM.waitForEvent('filechooser'),pM.click('#hmain .tile[data-act="open"]')]);await fcM.setFiles(path.join(D7,'test.pdf'));
   await pM.waitForFunction(()=>__f.App.pages.length===2&&!!document.querySelector('#pages .pw canvas'));
   await pM.click('#desk',{position:{x:5,y:5}});await pM.keyboard.press('Control+0');await pM.waitForTimeout(500);
   /* the screen positions of a measurement's points (the SVG's own transform includes any turn of the box) */
   const scrM=id=>eM(id=>{const el=document.querySelector(`#pages .ob-ms[data-oid="${id}"]`),s=el.querySelector('svg'),m=s.getScreenCTM(),o=__f.App.pages[0].objs.find(x=>x.id===id),r=[];
     for(let i=0;i+1<o.pts.length;i+=2){const q=new DOMPoint(o.pts[i],o.pts[i+1]).matrixTransform(m);r.push(q.x,q.y);}
     const lb=el.querySelector('.mlab rect').getBoundingClientRect();return {r,lab:[lb.left+lb.width/2,lb.top+lb.height/2]};},id);
   /* the label's default place now clears a slanted line by its size (step 5a), so a turned measurement's label may sit a few px off where it was shown: the check allows 10 */
   const closeM=(a,c,t=0.5)=>a.length===c.length&&a.every((v,i)=>Math.abs(v-c[i])<=t);
   const idM=await eM(()=>{const f=__f,p=f.App.pages[0],o=__fi.MeasureT.make(p,'dist',[100,200,260,200]);o.lab=[0,-25];o.rot=30;o.w=o.w+40;f.objsChanged(p);return o.id;});
   await pM.waitForTimeout(150);const seenM=await scrM(idM);
   await eM(id=>{const f=__f,o=f.App.pages[0].objs.find(x=>x.id===id);f.History.push('Move');o.x+=20;f.objsChanged(f.App.pages[0]);},idM);
   await eM(()=>__f.History.undoNow());await pM.waitForTimeout(150);
   const afM=await eM(id=>{const f=__f,p=f.App.pages[0],o=p.objs.find(x=>x.id===id),P=__fm.mAbs(o);return {rot:o.rot,P,lab:o.lab,v3:p.view[3],box:[o.x,o.y,o.w,o.h],pts:o.pts};},idM),backM=await scrM(idM);
   ok('a turned measurement is refitted as it looked after an undo: rot 0, the corners and the label where the screen showed them',afM.rot===0&&closeM(backM.r,seenM.r)&&closeM(backM.lab,seenM.lab,10),[seenM,backM,afM]);
   await eM(()=>{const f=__f,p=f.App.pages[0];f.Sel.clear();});
   const fM=path.join(D7,'refit.pdf'),[dlM]=await Promise.all([pM.waitForEvent('download',{timeout:30000}),pM.click('#top [data-act="save"]')]);await dlM.saveAs(fM);
   const FM=facts(fM,{apn:true}),aM=FM.annx[0].find(a=>a.s==='/Line'),expM=afM.P.map((v,i)=>i%2?afM.v3-v:v+0);
   ok('the saved /L is the turned points, and the facts carry /IT, /Rect, /F, /Measure C and F and the appearance stream',!!aM&&closeM(aM.l,expM,0.02)&&aM.it==='/LineDimension'&&aM.r.length===4&&aM.f===4&&aM.mc?.X?.[0]?.[2]==='/D'&&aM.mc.X[0][0]>0&&typeof aM.apn==='string'&&aM.apn.includes(' l'),[aM,expM]);
   /* a box wider than its points, never turned: a plain refit, nothing moves on screen */
   const id2M=await eM(()=>{const f=__f,p=f.App.pages[0],o=__fi.MeasureT.make(p,'perim',[100,300,200,300,200,400]);f.objsChanged(p);return o.id;});
   await pM.waitForTimeout(150);const seen2M=await scrM(id2M);
   await eM(id=>{const f=__f,p=f.App.pages[0],o=p.objs.find(x=>x.id===id);o.w+=60;o.h+=30;f.History.push('Move');o.x+=5;f.objsChanged(p);},id2M);
   await eM(()=>__f.History.undoNow());await pM.waitForTimeout(150);
   const bk2M=await scrM(id2M),bx2M=await eM(id=>{const o=__f.App.pages[0].objs.find(x=>x.id===id);return [o.x,o.y,o.w,o.h,o.pts.join()];},id2M);
   ok('a box wider than its points is refitted on undo: padded by 6 around the points, with no change on screen',closeM(bk2M.r,seen2M.r)&&bx2M[2]===112&&bx2M[3]===112&&bx2M[4]==='6,6,106,6,106,106',[bx2M,seen2M,bk2M]);
   await pM.close();}
  /* ----- v1.6.0 step 1b: drags, touch and stylus (Distance and the label drag on Drag.track, touch corners on release, the guards) ----- */
  {const pN=await b.newPage({viewport:{width:1300,height:900}});pN.on('pageerror',e=>errs.push(e.message));
   await pN.route('**/pdf-lib.min.js',r=>r.fulfill({path:PL,contentType:'text/javascript'}));
   const eN=(f,a)=>pN.evaluate(f,a);
   await pN.goto('http://127.0.0.1:'+HP+'/index.html');await pN.waitForFunction(()=>window.__f&&window.__fm);
   const [fcN]=await Promise.all([pN.waitForEvent('filechooser'),pN.click('#hmain .tile[data-act="open"]')]);await fcN.setFiles(path.join(D7,'test.pdf'));
   await pN.waitForFunction(()=>__f.App.pages.length===2&&!!document.querySelector('#pages .pw canvas'));
   await pN.click('#desk',{position:{x:5,y:5}});await pN.keyboard.press('Control+0');await pN.waitForTimeout(500);
   /* page units to client, and dispatched pointer events of any type (each press has its own id and ends with its own pointerup) */
   await eN(()=>{window.__cN=(x,y)=>{const r=__f.Viewer.views.get(__f.App.pages[0].id).wrap.getBoundingClientRect(),z=__f.App.z;return [r.left+x*z,r.top+y*z];};
     window.__fN=(t,x,y,o={})=>{const [cx,cy]=__cN(x,y),el=document.elementFromPoint(cx,cy)||document.body;el.dispatchEvent(new PointerEvent(t,{bubbles:true,cancelable:true,button:o.button??0,buttons:t==='pointerup'||t==='pointercancel'?0:1,pointerId:o.id??7,isPrimary:o.pr!==false,pointerType:o.type||'mouse',clientX:cx,clientY:cy,shiftKey:!!o.shift}));};
     window.__sN=()=>{const T=__fi.MeasureT.st;if(__fi.MeasureT.dr) __fi.MeasureT.drawNow();/* a paint is one frame later: flush it */return {st:!!T,n:T?T.P.length:-1,live:document.querySelectorAll('#pages .ly-mlive').length,ms:__f.App.pages[0].objs.filter(o=>o.type==='measure').length,drag:!!__f.Drag.cur};};});
   await pN.click('#rail [data-group="comment"]');await pN.keyboard.press('d');await pN.waitForTimeout(100);
   /* Distance: a press, then each way a drag can end badly leaves no drawing, no measurement and no drag behind */
   const cancelN={};
   for(const how of ['pointercancel','Escape','blur']){
     const mid=await eN(()=>{__fN('pointerdown',100,500);__fN('pointermove',200,500);return __sN();});
     if(how==='pointercancel') await eN(()=>__fN('pointercancel',200,500));
     else if(how==='Escape') await pN.keyboard.press('Escape');
     else await eN(()=>window.dispatchEvent(new Event('blur')));
     await pN.waitForTimeout(60);
     await eN(()=>__fN('pointermove',250,520));await pN.waitForTimeout(60);
     cancelN[how]={mid,after:await eN(()=>({...__sN(),tool:__f.App.tool}))};
   }
   ok('Distance: a press then pointercancel, Escape or the window losing focus leaves no live drawing, no measurement and no drag, and the tool stays',['pointercancel','Escape','blur'].every(k=>{const c=cancelN[k];return c.mid.st&&c.mid.live===1&&c.mid.drag&&!c.after.st&&c.after.live===0&&c.after.ms===0&&!c.after.drag&&c.after.tool==='mdist';}),cancelN);
   const okN=await eN(()=>{__fN('pointerdown',100,500);__fN('pointermove',172,500);__fN('pointerup',172,500);return __sN();});
   ok('Distance: a drag that ends normally still adds one measurement and leaves no drag behind',okN.ms===1&&!okN.st&&!okN.drag,okN);
   await eN(()=>__f.History.undoNow());
   /* Perimeter: the guards, then a finger */
   await pickTool(pN,'mperim');await pN.waitForTimeout(100);
   const gN=await eN(()=>{const r={};
     __fN('pointerdown',100,300,{button:2,id:11});r.mouse2=__sN();__fN('pointerup',100,300,{button:2,id:11});
     __fN('pointerdown',100,300,{button:2,id:12,type:'pen'});r.pen2=__sN();__fN('pointerup',100,300,{button:2,id:12,type:'pen'});
     __fN('pointerdown',100,300,{id:13,pr:false});r.second=__sN();__fN('pointerup',100,300,{id:13,pr:false});
     return r;});
   ok('Perimeter: a right click, a pen’s barrel button and a second finger place nothing',['mouse2','pen2','second'].every(k=>!gN[k].st&&gN[k].live===0),gN);
   const tN=await eN(()=>{const r={};
     __fN('pointerdown',100,300,{id:21,type:'touch'});__fN('pointermove',110,305,{id:21,type:'touch'});r.held=__sN();
     __fN('pointerup',110,305,{id:21,type:'touch'});r.lifted=__sN();
     /* a second press, then a pinch: nothing is placed, and no preview is left */
     __fN('pointerdown',200,300,{id:22,type:'touch'});__fN('pointermove',210,300,{id:22,type:'touch'});r.held2=__sN();
     __f.App.pinching=true;__fi.bus.emit('pinch');r.pinched=__sN();__fN('pointerup',210,300,{id:22,type:'touch'});r.after=__sN();
     __f.App.pinching=false;
     __fN('pointerdown',200,300,{id:23,type:'touch'});__fN('pointermove',200,300,{id:23,type:'touch'});__fN('pointercancel',200,300,{id:23,type:'touch'});r.cancelled=__sN();
     return r;});
   ok('Perimeter, a finger: the corner follows it and is placed where it lifts; a pinch or a cancel places nothing',tN.held.n===0&&tN.held.live===1&&tN.held.drag&&tN.lifted.n===2&&!tN.lifted.drag&&tN.held2.n===2&&tN.held2.live===1&&tN.pinched.n===2&&tN.pinched.live===1&&!tN.pinched.drag&&tN.after.n===2&&tN.cancelled.n===2&&!tN.cancelled.drag,tN);
   await pN.keyboard.press('Escape');
   /* a double tap finishes it and does not also zoom; the same two taps in Select do zoom (so the check can fail) */
   const dtN=await eN(()=>{const z0=__f.App.z,tap=(x,y,id)=>{__fN('pointerdown',x,y,{id,type:'touch'});__fN('pointerup',x,y,{id,type:'touch'});};
     tap(100,300,31);tap(200,300,32);tap(200,400,33);const m0=__sN().ms;tap(204,402,34);const a=__sN();return {z0,z1:__f.App.z,m0,a,pts:__f.App.pages[0].objs.filter(o=>o.type==='measure').map(o=>o.pts.length)};});
   const zsN=await eN(()=>{__f.setTool('select');const z0=__f.App.z;__fN('pointerdown',300,300,{id:41,type:'touch'});__fN('pointerup',300,300,{id:41,type:'touch'});__fN('pointerdown',300,300,{id:42,type:'touch'});__fN('pointerup',300,300,{id:42,type:'touch'});return {z0,z1:__f.App.z};});
   ok('Perimeter, a double tap on the last corner finishes it (3 corners) without zooming the page; in Select the same taps zoom',dtN.m0===0&&dtN.a.ms===1&&!dtN.a.st&&dtN.pts[0]===6&&Math.abs(dtN.z1-dtN.z0)<1e-9&&Math.abs(zsN.z1-zsN.z0)>1e-6,[dtN,zsN]);
   /* touch-action on the pages while a measuring tool is chosen */
   const taN=await eN(()=>{const r={},ta=()=>getComputedStyle(document.querySelector('#pages>.pw')).touchAction;for(const t of ['mdist','mperim','marea','select']){__f.setTool(t);r[t]=ta();}return r;});
   ok('the pages hold still under a finger with Distance, Perimeter or Area (touch-action none), and not in Select',taN.mdist==='none'&&taN.mperim==='none'&&taN.marea==='none'&&taN.select!=='none',taN);
   /* the label drag: cancelled, it is restored with no undo step; a touch does not start it */
   const lN=await eN(async()=>{const f=__f,p=f.App.pages[0],o=__fi.MeasureT.make(p,'dist',[100,150,300,150]);f.setTool('select');f.Sel.clear();await new Promise(r=>setTimeout(r,150));
     document.querySelector(`#pages .ob-ms[data-oid="${o.id}"]`).scrollIntoView({block:'center'});await new Promise(r=>setTimeout(r,150));
     const g=document.querySelector(`#pages .ob-ms[data-oid="${o.id}"] .mlab rect`).getBoundingClientRect(),cx=g.left+g.width/2,cy=g.top+g.height/2,ev=(t,x,y,ty='mouse',id=51)=>(document.elementFromPoint(x,y)||document.body).dispatchEvent(new PointerEvent(t,{bubbles:true,cancelable:true,button:0,buttons:1,pointerId:id,isPrimary:true,pointerType:ty,clientX:x,clientY:y})),
       get=()=>f.App.pages[0].objs.find(x=>x.id===o.id),u0=f.History.undo.length,r={};
     ev('pointerdown',cx,cy,'touch',50);ev('pointermove',cx+30,cy-40,'touch',50);r.touch={lab:get().lab,u:f.History.undo.length-u0};ev('pointerup',cx+30,cy-40,'touch',50);
     ev('pointerdown',cx,cy);ev('pointermove',cx+20,cy-20);ev('pointermove',cx+30,cy-45);r.moved={lab:get().lab,u:f.History.undo.length-u0,drag:!!f.Drag.cur};
     window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));
     r.cancelled={lab:get().lab,u:f.History.undo.length-u0,drag:!!f.Drag.cur,sel:[...f.Sel.ids].includes(o.id)};
     ev('pointerdown',cx,cy);ev('pointermove',cx+20,cy-20);ev('pointermove',cx+30,cy-45);ev('pointerup',cx+30,cy-45);r.done={lab:get().lab,u:f.History.undo.length-u0,drag:!!f.Drag.cur};
     return r;});
   ok('the label drag: a touch does not start it; cancelled with Escape it is restored with no undo step; finished it is one step',!lN.touch.lab&&lN.touch.u===0&&lN.moved.lab&&lN.moved.lab[1]<-20&&lN.moved.drag&&!lN.cancelled.lab&&lN.cancelled.u===0&&!lN.cancelled.drag&&lN.done.lab&&lN.done.lab[1]<-20&&lN.done.u===1&&!lN.done.drag,lN);
   await pN.close();}
  /* ----- v1.6.0 step 1c: a known length from Perimeter or Area (C2-5), a group resize (S-measure-25), the /Measure factors (C2-8), the comment in Contents ----- */
  {const pO=await b.newPage({viewport:{width:1300,height:900}});pO.on('pageerror',e=>errs.push(e.message));
   await pO.route('**/pdf-lib.min.js',r=>r.fulfill({path:PL,contentType:'text/javascript'}));
   const eO=(f,a)=>pO.evaluate(f,a);
   await pO.goto('http://127.0.0.1:'+HP+'/index.html');await pO.waitForFunction(()=>window.__f&&window.__fm);
   const [fcO]=await Promise.all([pO.waitForEvent('filechooser'),pO.click('#hmain .tile[data-act="open"]')]);await fcO.setFiles(path.join(D7,'test.pdf'));
   await pO.waitForFunction(()=>__f.App.pages.length===2&&!!document.querySelector('#pages .pw canvas'));
   await pO.click('#desk',{position:{x:5,y:5}});await pO.keyboard.press('Control+0');await pO.waitForTimeout(500);
   await eO(()=>{window.__cO=(x,y)=>{const r=__f.Viewer.views.get(__f.App.pages[0].id).wrap.getBoundingClientRect(),z=__f.App.z;return [r.left+x*z,r.top+y*z];};
     window.__fO=(t,x,y,id)=>{const [cx,cy]=__cO(x,y),el=document.elementFromPoint(cx,cy)||document.body;el.dispatchEvent(new PointerEvent(t,{bubbles:true,cancelable:true,button:0,buttons:t==='pointerup'?0:1,pointerId:id,isPrimary:true,pointerType:'mouse',clientX:cx,clientY:cy}));};});
   /* C2-5: from Perimeter and from Area, Scale's Draw a known length keeps the length request through the tool change */
   const calO={};await pO.click('#rail [data-group="comment"]');
   for(const t of ['mperim','marea']){
     await pickTool(pO,t);await pO.waitForTimeout(100);
     await eO(()=>{__fi.MeasureT.dialog();});await pO.waitForSelector('.dlg');await pO.click('.dlg footer button:has-text("Draw a known length")');await pO.waitForTimeout(250);
     const st=await eO(()=>({tool:__f.App.tool,cal:!!__fi.MeasureT.cal}));
     await eO(()=>{__fO('pointerdown',100,500,61);__fO('pointermove',172,500,61);__fO('pointerup',172,500,61);});
     await pO.waitForSelector('.dlg input[aria-label="The line’s real length"]',{timeout:5000}).catch(()=>{});
     await pO.fill('.dlg input[aria-label="The line’s real length"]','5');await pO.selectOption('.dlg select[aria-label="Its unit"]','cm');await pO.click('.dlg footer .btn.primary');await pO.waitForTimeout(250);
     calO[t]={st,after:await eO(()=>({sc:__f.App.mscale,ms:__f.App.pages[0].objs.filter(o=>o.type==='measure').length,cal:!!__fi.MeasureT.cal}))};
     await eO(()=>__f.History.undoNow());
   }
   ok('Scale, Draw a known length from Perimeter or Area: the drag asks for the length, sets the scale and adds no measurement',['mperim','marea'].every(t=>calO[t].st.tool==='mdist'&&calO[t].st.cal&&calO[t].after.ms===0&&!calO[t].after.cal&&calO[t].after.sc.ru==='cm'&&Math.abs(calO[t].after.sc.rv-5)<1e-6),calO);
   /* S-measure-25: a group resize of a measurement and a rectangle scales its points, label and box */
   const gO=await eO(async()=>{const f=__f,p=f.App.pages[0],m=__fi.MeasureT.make(p,'dist',[100,200,300,200]);m.lab=[0,-20];m.ann.txt='check the width';
     p.objs.push({id:'rO1',type:'shape',shape:'rect',x:100,y:260,w:200,h:80,rot:0,fill:'#FF2020'});f.objsChanged(p);f.setTool('select');f.Sel.set(p.id,[m.id,'rO1']);
     await new Promise(r=>setTimeout(r,200));return {id:m.id,P:__fm.mAbs(m),lab:m.lab};});
   const hO=await pO.evaluate(()=>{const r=document.querySelector('#selo .so-h[data-h="se"]').getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2];});
   await pO.mouse.move(hO[0],hO[1]);await pO.mouse.down();await pO.mouse.move(hO[0]+60,hO[1]+60,{steps:6});await pO.mouse.up();await pO.waitForTimeout(200);
   const g2O=await eO(id=>{const m=__f.App.pages[0].objs.find(o=>o.id===id),P=__fm.mAbs(m),R=__fm.mRefit(P);return {P,lab:m.lab,box:[m.x,m.y,m.w,m.h],R:[R.x,R.y,R.w,R.h],rot:m.rot};},gO.id);
   const sO=(g2O.P[2]-g2O.P[0])/(gO.P[2]-gO.P[0]);
   ok('a group resize scales a measurement: its points and label by the same factor, the box fits the points, no turn',sO>1.05&&Math.abs((g2O.P[3]-g2O.P[1]))<0.02&&Math.abs(g2O.lab[1]-(-20*sO))<0.02&&g2O.box.every((v,i)=>Math.abs(v-g2O.R[i])<0.02)&&g2O.rot===0,[gO,g2O,sO]);
   /* C2-8 and the comment: the saved factors, /L, and Contents with the comment */
   await eO(()=>{const p=__f.App.pages[0];__fi.MeasureT.make(p,'area',[100,420,200,420,200,500]);__f.Sel.clear();});
   const fO=path.join(D7,'known-len.pdf'),[dlO]=await Promise.all([pO.waitForEvent('download',{timeout:30000}),pO.click('#top [data-act="save"]')]);await dlO.saveAs(fO);
   const FO=facts(fO,{}),aO=FO.annx[0].find(a=>a.s==='/Line'),arO=FO.annx[0].find(a=>a.s==='/Polygon'),v3O=await eO(()=>__f.App.pages[0].view[3]);
   ok('the saved /Measure factors keep full precision (1 in = 1 in: X is 1/72, A is 1/72 squared)',!!aO&&!!arO&&Math.abs(aO.mc.X[0][0]-1/72)<1e-9&&Math.abs(arO.mc.A[0][0]-1/5184)<1e-11&&arO.mc.A[0][0]>1.9e-4,[aO?.mc,arO?.mc]);
   ok('the saved /L is the scaled points, and /Contents holds the measurement then the comment',!!aO&&Math.abs(aO.l[0]-g2O.P[0])<0.02&&Math.abs(aO.l[2]-g2O.P[2])<0.02&&Math.abs(aO.l[1]-(v3O-g2O.P[1]))<0.02&&/^[^\n]+ in\ncheck the width$/.test(aO.c.replace(/\r/g,'')),[aO?.l,aO?.c]);
   await pO.close();}
  /* ----- v1.6.0 step 2a: corner dots, the label grip and the corner drag (B1 to B3) ----- */
  {const pQ=await b.newPage({viewport:{width:1300,height:900}});pQ.on('pageerror',e=>errs.push(e.message));
   await pQ.route('**/pdf-lib.min.js',r=>r.fulfill({path:PL,contentType:'text/javascript'}));
   const eQ=(f,a)=>pQ.evaluate(f,a);
   await pQ.goto('http://127.0.0.1:'+HP+'/index.html');await pQ.waitForFunction(()=>window.__f&&window.__fm);
   const [fcQ]=await Promise.all([pQ.waitForEvent('filechooser'),pQ.click('#hmain .tile[data-act="open"]')]);await fcQ.setFiles(path.join(D7,'test.pdf'));
   await pQ.waitForFunction(()=>__f.App.pages.length===2&&!!document.querySelector('#pages .pw canvas'));
   await pQ.click('#desk',{position:{x:5,y:5}});await pQ.keyboard.press('Control+0');await pQ.waitForTimeout(500);
   /* a measurement made, selected in Select and scrolled to the middle of the desk; the dots' and the grip's centres on screen */
   const selQ=async(kind,P,extra)=>{const id=await eQ(async([kind,P,extra])=>{const f=__f,p=f.App.pages[0],o=__fi.MeasureT.make(p,kind,P);if(extra) Object.assign(o,extra);f.objsChanged(p);f.setTool('select');f.Sel.set(p.id,[o.id]);
       await new Promise(r=>setTimeout(r,200));document.querySelector(`#pages .ob-ms[data-oid="${o.id}"]`).scrollIntoView({block:'center'});await new Promise(r=>setTimeout(r,250));return o.id;},[kind,P,extra]);return id;};
   const domQ=()=>eQ(()=>{const c=r=>{const b=r.getBoundingClientRect();return [b.left+b.width/2,b.top+b.height/2];},d=[...document.querySelectorAll('#selo .so-outl .so-md')];
     return {dots:d.map(c),grip:document.querySelector('#selo .so-outl .so-ml')?c(document.querySelector('#selo .so-outl .so-ml')):null,kids:document.querySelector('#selo .so-outl').children.length,all:document.querySelector('#selo .so-outl').querySelectorAll('*').length,so:document.querySelectorAll('#selo .so-outl .so-o,#selo .so-outl .so-q').length,
       ta:{dot:d[0]?getComputedStyle(d[0]).touchAction:null,grip:document.querySelector('#selo .so-ml')?getComputedStyle(document.querySelector('#selo .so-ml')).touchAction:null},on:document.querySelectorAll('#selo .so-md.on').length};});
   const getQ=id=>eQ(id=>{const o=__f.App.pages[0].objs.find(x=>x.id===id);return {P:__fm.mAbs(o),lab:o.lab,box:[o.x,o.y,o.w,o.h],u:__f.History.undo.length,rot:o.rot};},id);
   /* a corner drag with Shift: on the 45° line from the other corner, the label updates live, the dot is the same node, undo restores, Escape reverts without a step */
   const idQ=await selQ('dist',[100,300,260,300]);let dq=await domQ();
   ok('a selected distance shows a dot on each corner and a grip over its label; both hold touch-action none',dq.dots.length===2&&!!dq.grip&&dq.kids===1&&dq.all===4&&dq.ta.dot==='none'&&dq.ta.grip==='none',dq);
   const q0=await getQ(idQ);await eQ(()=>{window.__dotQ=document.querySelectorAll('#selo .so-md')[1];});
   await pQ.mouse.move(dq.dots[1][0],dq.dots[1][1]);await pQ.keyboard.down('Shift');await pQ.mouse.down();const dsQ=dq.dots[1][0]-dq.dots[0][0];await pQ.mouse.move(dq.dots[1][0]-dsQ/4,dq.dots[1][1]+dsQ/2,{steps:4});await pQ.mouse.move(dq.dots[0][0]+dsQ*0.95,dq.dots[0][1]+dsQ*1.1,{steps:4});
   const mid=await eQ(id=>{const o=__f.App.pages[0].objs.find(x=>x.id===id),t=document.querySelector(`#pages .ob-ms[data-oid="${id}"] .mlab text`)?.textContent;return {t,want:__fm.mText('dist',__fm.mAbs(o),__f.App.mscale),same:document.querySelectorAll('#selo .so-md')[1]===window.__dotQ&&window.__dotQ.isConnected,P:__fm.mAbs(o),u:__f.History.undo.length};},idQ);
   await pQ.mouse.up();await pQ.keyboard.up('Shift');await pQ.waitForTimeout(150);
   const q1=await getQ(idQ),dxq=q1.P[2]-q1.P[0],dyq=q1.P[3]-q1.P[1];
   ok('dragging a corner with Shift: it lies on the 45\u00b0 line from the other corner, the label shows the live value, the dot stays the same node, one undo step',q1.P[0]===100&&q1.P[1]===300&&Math.abs(Math.abs(dxq)-Math.abs(dyq))<0.02&&Math.abs(dxq)>30&&mid.t===mid.want&&mid.t!==''&&mid.same&&mid.u===q0.u+1&&q1.u===q0.u+1&&q1.rot===0&&q1.box.every((v,i)=>Math.abs(v-[q1.P[0]-6,q1.P[1]-6,Math.abs(dxq)+12,Math.abs(dyq)+12][i])<0.02||i<2),[mid,q0,q1]);
   await eQ(()=>__f.History.undoNow());await pQ.waitForTimeout(150);
   const q2=await getQ(idQ);
   ok('undo puts the corner back where it was',q2.P.join()===q0.P.join()&&q2.u===q0.u,[q0,q2]);
   await eQ(id=>{__f.Sel.set(__f.App.pages[0].id,[id]);},idQ);await pQ.waitForTimeout(200);dq=await domQ();
   await pQ.mouse.move(dq.dots[1][0],dq.dots[1][1]);await pQ.mouse.down();await pQ.mouse.move(dq.dots[1][0]+40,dq.dots[1][1]+40,{steps:5});
   const mid2=await getQ(idQ);await pQ.keyboard.press('Escape');await pQ.mouse.up();await pQ.waitForTimeout(200);const q3=await getQ(idQ);
   ok('Escape in the middle of a corner drag puts the measurement back and leaves no undo step',mid2.P[2]>q0.P[2]+20&&q3.P.join()===q0.P.join()&&q3.u===q0.u&&!(await eQ(()=>!!__f.Drag.cur)),[q0,mid2,q3]);
   /* a click on a dot selects the corner (no change to the measurement, no step) */
   dq=await domQ();await pQ.mouse.click(dq.dots[0][0],dq.dots[0][1]);await pQ.waitForTimeout(150);
   const cq=await eQ(()=>({sc:__fi.MeasureT.selCorner(),on:document.querySelectorAll('#selo .so-md.on').length}));const q4=await getQ(idQ);
   ok('a click on a dot selects that corner (shown filled) and changes nothing',cq.sc&&cq.sc.i===0&&cq.on===1&&q4.P.join()===q0.P.join()&&q4.u===q0.u,[cq,q4]);
   /* the label grip drags the label: one step; the measurement itself stays */
   dq=await domQ();const l0=q4.lab;
   await pQ.mouse.move(dq.grip[0],dq.grip[1]);await pQ.mouse.down();await pQ.mouse.move(dq.grip[0]+20,dq.grip[1]-30,{steps:5});await pQ.mouse.up();await pQ.waitForTimeout(150);
   const q5=await getQ(idQ);
   ok('the label grip drags the label (one undo step) and the measurement stays where it is',!l0&&q5.lab&&q5.lab[1]<-20&&q5.u===q4.u+1&&q5.P.join()===q0.P.join(),[l0,q5]);
   /* the outline after other selections: only the dots and the grip, whatever was drawn in between */
   const outQ=await eQ(async()=>{const f=__f,p=f.App.pages[0],r={},w=ms=>new Promise(x=>setTimeout(x,ms)),shape={id:'rQ1',type:'shape',shape:'rect',x:300,y:100,w:80,h:40,rot:0,fill:'#2040FF'};p.objs.push(shape);f.objsChanged(p);
     const probe=()=>{const c=document.querySelector('#selo .so-outl');return {kids:c.children.length,dots:c.querySelectorAll('.so-md').length,grip:c.querySelectorAll('.so-ml').length,so:c.querySelectorAll('.so-o,.so-q').length};},id=document.querySelector('#pages .ob-ms').dataset.oid;
     f.Sel.set(p.id,[id]);await w(150);r.a=probe();f.Sel.set(p.id,['rQ1']);await w(150);r.rect=probe();f.Sel.set(p.id,[id]);await w(150);r.b=probe();
     f.Sel.set(p.id,[id,'rQ1']);await w(150);r.multi=probe();f.Sel.set(p.id,[id]);await w(150);r.c=probe();
     f.Sel.set(p.id,['rQ1']);f.Sel.clear();p.objs=p.objs.filter(o=>o.id!=='rQ1');f.objsChanged(p);return r;});
   ok('the outline after other selections (a rectangle, a multi-selection) holds exactly the dots and the grip',['a','b','c'].every(k=>outQ[k].kids===1&&outQ[k].dots===2&&outQ[k].grip===1&&outQ[k].so===0)&&outQ.rect.dots===0&&outQ.multi.dots===0&&outQ.multi.so>=1,outQ);
   /* a closed perimeter shows n-1 dots and keeps closed when its first corner moves (its closing point goes with it) */
   const idC=await selQ('perim',[100,300,200,300,200,380,100,300]);dq=await domQ();
   await pQ.mouse.move(dq.dots[0][0],dq.dots[0][1]);await pQ.mouse.down();await pQ.mouse.move(dq.dots[0][0]-25,dq.dots[0][1]+15,{steps:5});await pQ.mouse.up();await pQ.waitForTimeout(150);
   const cC=await getQ(idC),nC=cC.P.length;
   ok('a closed perimeter shows one dot for its first and last point; dragging corner 0 moves both and keeps it closed',dq.dots.length===3&&nC===8&&cC.P[0]!==100&&cC.P[0]===cC.P[6]&&cC.P[1]===cC.P[7]&&Math.abs(cC.P[2]-200)<0.01,[dq.dots.length,cC]);
   /* a corner dragged, then saved: /L equals the points (the page's view offset, y flipped) */
   await eQ(()=>__f.Sel.clear());
   const idS=await selQ('area',[80,420,200,430,170,520]);dq=await domQ();await SHOT(pQ,'shot-measure-corners-area.png');
   await pQ.mouse.move(dq.dots[2][0],dq.dots[2][1]);await pQ.mouse.down();await pQ.mouse.move(dq.dots[2][0]+30,dq.dots[2][1]+20,{steps:5});await pQ.mouse.up();await pQ.waitForTimeout(150);
   const sS=await getQ(idS),v3S=await eQ(()=>[__f.App.pages[0].view[0],__f.App.pages[0].view[3]]);await eQ(()=>__f.Sel.clear());
   const fS=path.join(D7,'corner-drag.pdf'),[dlS]=await Promise.all([pQ.waitForEvent('download',{timeout:30000}),pQ.click('#top [data-act="save"]')]);await dlS.saveAs(fS);
   const FS=facts(fS,{}),aS=FS.annx[0].find(a=>a.s==='/Polygon'),expS=sS.P.map((v,i)=>i%2?v3S[1]-v:v+v3S[0]);
   ok('a saved measurement after a corner drag: /Vertices are the dragged points',!!aS&&aS.v.length===6&&aS.v.every((v,i)=>Math.abs(v-expS[i])<0.02)&&sS.P[4]>190,[aS?.v,expS]);
   await pQ.close();}
  /* ----- v1.6.0 step 2b: a double-click adds a corner, Delete removes one (B4, B5) ----- */
  {const pR=await b.newPage({viewport:{width:1300,height:900}});pR.on('pageerror',e=>errs.push(e.message));
   await pR.route('**/pdf-lib.min.js',r=>r.fulfill({path:PL,contentType:'text/javascript'}));
   const eR=(f,a)=>pR.evaluate(f,a);
   await pR.goto('http://127.0.0.1:'+HP+'/index.html');await pR.waitForFunction(()=>window.__f&&window.__fm);
   const [fcR]=await Promise.all([pR.waitForEvent('filechooser'),pR.click('#hmain .tile[data-act="open"]')]);await fcR.setFiles(path.join(D7,'test.pdf'));
   await pR.waitForFunction(()=>__f.App.pages.length===2&&!!document.querySelector('#pages .pw canvas'));
   await pR.click('#desk',{position:{x:5,y:5}});await pR.keyboard.press('Control+0');await pR.waitForTimeout(500);
   const selR=async(kind,P,extra)=>eR(async([kind,P,extra])=>{const f=__f,p=f.App.pages[0],o=__fi.MeasureT.make(p,kind,P);if(extra) Object.assign(o,extra);f.objsChanged(p);f.setTool('select');f.Sel.set(p.id,[o.id]);
       await new Promise(r=>setTimeout(r,200));document.querySelector(`#pages .ob-ms[data-oid="${o.id}"]`).scrollIntoView({block:'center'});await new Promise(r=>setTimeout(r,250));return o.id;},[kind,P,extra]);
   const domR=()=>eR(()=>{const c=r=>{const b=r.getBoundingClientRect();return [b.left+b.width/2,b.top+b.height/2];};return {dots:[...document.querySelectorAll('#selo .so-outl .so-md')].map(c),on:document.querySelectorAll('#selo .so-md.on').length,bar:[...document.querySelectorAll('#selo .so-bar button')].map(x=>x.getAttribute('aria-label'))};});
   const getR=id=>eR(id=>{const o=__f.App.pages[0].objs.find(x=>x.id===id);return o?{P:__fm.mAbs(o),u:__f.History.undo.length,n:__f.App.pages[0].objs.length,pop:!!document.querySelector('.cm-pop'),st:document.querySelector('#status').textContent,sel:[...__f.Sel.ids].join()}:null;},id);
   /* a real double-click on a side's midpoint adds a corner there; a wobble of several px on the second press leaves every corner where it was */
   const idR=await selR('perim',[100,300,200,300,200,380]);let dR=await domR();const r0=await getR(idR);
   const mx=(dR.dots[0][0]+dR.dots[1][0])/2,my=(dR.dots[0][1]+dR.dots[1][1])/2;
   await pR.mouse.move(mx,my);await pR.mouse.down();await pR.mouse.up();await pR.mouse.move(mx+1,my+1);await pR.mouse.down({clickCount:2});await pR.mouse.move(mx+3,my+9,{steps:4});await pR.mouse.up({clickCount:2});await pR.waitForTimeout(300);
   let r1=await getR(idR);
   ok('a double-click on a perimeter\u2019s side adds a corner there, with the others unmoved even after a wobble, as one undo step; no comment pop-up',r1.P.length===8&&r1.P[0]===100&&r1.P[1]===300&&r1.P[6]===200&&r1.P[7]===380&&r1.P[4]===200&&Math.abs(r1.P[3]-300)<0.01&&Math.abs(r1.P[2]-150)<4&&r1.u===r0.u+1&&!r1.pop,[r0,r1]);
   /* a double-click on a dot adds nothing and opens nothing */
   dR=await domR();await pR.mouse.dblclick(dR.dots[1][0],dR.dots[1][1]);await pR.waitForTimeout(300);const r2=await getR(idR);
   ok('a double-click on a corner dot adds no corner and opens no comment',r2.P.join()===r1.P.join()&&r2.u===r1.u&&!r2.pop,[r1,r2]);
   /* a click on a dot, then Delete: the corner goes (one step), and the bar offers the same button */
   await pR.mouse.click(dR.dots[1][0],dR.dots[1][1]);await pR.waitForTimeout(200);dR=await domR();
   ok('a selected corner shows a Remove corner button on the bar',dR.on===1&&dR.bar.includes('Remove corner'),dR);
   await pR.keyboard.press('Delete');await pR.waitForTimeout(250);const r3=await getR(idR);dR=await domR();
   ok('Delete removes the selected corner (one undo step) and leaves the measurement selected',r3&&r3.P.length===6&&r3.P.join()===[100,300,200,300,200,380].join()&&r3.u===r1.u+1&&r3.sel===idR&&dR.on===0&&!dR.bar.includes('Remove corner'),[r3,dR]);
   /* at 2 corners Delete leaves it and says why; the bar's button does the same as Delete */
   await pR.mouse.click(dR.dots[0][0],dR.dots[0][1]);await pR.waitForTimeout(150);dR=await domR();
   await pR.click('#selo .so-bar [aria-label="Remove corner"]');await pR.waitForTimeout(250);const r4=await getR(idR);dR=await domR();
   await pR.mouse.click(dR.dots[0][0],dR.dots[0][1]);await pR.waitForTimeout(150);await pR.keyboard.press('Delete');await pR.waitForTimeout(250);const r5=await getR(idR);
   ok('the bar\u2019s Remove corner works like Delete; at the minimum of 2 corners Delete leaves it and flashes',r4.P.length===4&&r4.u===r3.u+1&&r5&&r5.P.join()===r4.P.join()&&r5.u===r4.u&&/at least 2 corners/.test(r5.st),[r4,r5]);
   /* with no corner selected Delete deletes the measurement; Escape clears a selected corner first */
   dR=await domR();await pR.mouse.click(dR.dots[0][0],dR.dots[0][1]);await pR.waitForTimeout(150);await pR.keyboard.press('Escape');await pR.waitForTimeout(150);
   const r6=await getR(idR),d6=await domR();await pR.keyboard.press('Delete');await pR.waitForTimeout(250);const r7=await getR(idR);
   ok('Escape clears the selected corner first and keeps the measurement; Delete with no corner selected deletes it',d6.on===0&&r6&&r6.sel===idR&&r7===null,[d6,r6,r7]);
   /* a selected corner, then Lock, then Delete: nothing is removed and the lock flash shows */
   const idL=await selR('perim',[100,300,200,300,200,380,100,380]);dR=await domR();await pR.mouse.click(dR.dots[1][0],dR.dots[1][1]);await pR.waitForTimeout(150);
   await eR(id=>{const p=__f.App.pages[0];p.objs.find(x=>x.id===id).locked=true;__f.objsChanged(p);},idL);await pR.waitForTimeout(150);await pR.keyboard.press('Delete');await pR.waitForTimeout(250);const r8=await getR(idL);
   ok('a corner selected, then Lock, then Delete: the corner count is unchanged and the lock message shows',r8&&r8.P.length===8&&/locked/.test(r8.st),r8);
   /* a double-click away from every side opens the comment; so does one on a distance */
   const idD=await selR('dist',[100,500,260,500]);dR=await domR();const r9=await getR(idD);
   await pR.mouse.dblclick((dR.dots[0][0]+dR.dots[1][0])/2,dR.dots[0][1]);await pR.waitForTimeout(300);const r10=await getR(idD);
   ok('a double-click on a distance opens its comment',r10.pop&&r10.P.join()===r9.P.join()&&r10.u===r9.u,[r9,r10]);
   await pR.keyboard.press('Escape');
   const idA=await selR('area',[80,620,200,630,170,720]);dR=await domR();const a0=await getR(idA);
   await pR.mouse.dblclick(dR.dots[0][0]+(dR.dots[2][0]-dR.dots[0][0])*0.3+60,dR.dots[0][1]+(dR.dots[2][1]-dR.dots[0][1])*0.3+20);await pR.waitForTimeout(300);const a1=await getR(idA);
   ok('a double-click inside an area, away from its sides, opens the comment and adds no corner',a1.pop&&a1.P.length===a0.P.length&&a1.u===a0.u,[a0,a1]);
   await pR.keyboard.press('Escape');
   /* a closed perimeter: n-1 dots, a corner inserted on its closing side, and removing corner 0 closes it again on the new first point */
   const idK=await selR('perim',[100,300,200,300,200,380,100,380,100,300]);dR=await domR();
   await pR.mouse.dblclick((dR.dots[3][0]+dR.dots[0][0])/2,(dR.dots[3][1]+dR.dots[0][1])/2);await pR.waitForTimeout(300);const k1=await getR(idK);
   dR=await domR();await pR.mouse.click(dR.dots[0][0],dR.dots[0][1]);await pR.waitForTimeout(150);await pR.keyboard.press('Delete');await pR.waitForTimeout(250);const k2=await getR(idK);
   ok('a closed perimeter: a double-click on its closing side adds a corner, and removing corner 0 closes it again on the new first point',k1.P.length===12&&k1.P[0]===k1.P[10]&&Math.abs(k1.P[8]-100)<0.01&&Math.abs(k1.P[9]-340)<4&&k2.P.length===10&&k2.P[0]===k2.P[8]&&k2.P[1]===k2.P[9]&&k2.P[0]===200&&k2.P[1]===300,[k1,k2]);
   /* a double tap on a selected measurement doesn't zoom the page (the dots and the box keep the tap) */
   const zT=await eR(()=>{const d=document.querySelector('#desk'),so=document.querySelector('#selo .so-box'),r=so.getBoundingClientRect(),z0=__f.App.z,mk=(t,x,y)=>new PointerEvent(t,{pointerType:'touch',isPrimary:true,pointerId:7,bubbles:true,clientX:x,clientY:y});
     const x=r.left+r.width/2,y=r.top+r.height/2;d.dispatchEvent(new PointerEvent('pointerdown',{pointerType:'touch',isPrimary:false,pointerId:8,button:2,bubbles:true,clientX:x,clientY:y}));/* a touch press that reached the desk just before and stamps its tap timer (the selection box stops its own presses; the Select tool ignores button 2) */
     for(let i=0;i<2;i++){so.dispatchEvent(mk('pointerdown',x,y));so.dispatchEvent(mk('pointerup',x,y));}
     return new Promise(res=>setTimeout(()=>res([z0,__f.App.z]),300));});
   ok('a double tap on a selected measurement doesn\u2019t zoom the page',zT[0]===zT[1],zT);
   await pR.close();}
  /* ----- v1.6.0 step 2c: the Inspector and the scale from a measurement (B6, B7) ----- */
  {const pS=await b.newPage({viewport:{width:1300,height:900}});pS.on('pageerror',e=>errs.push(e.message));
   await pS.route('**/pdf-lib.min.js',r=>r.fulfill({path:PL,contentType:'text/javascript'}));
   const eS=(f,a)=>pS.evaluate(f,a);
   await pS.goto('http://127.0.0.1:'+HP+'/index.html');await pS.waitForFunction(()=>window.__f&&window.__fm);
   const [fcS]=await Promise.all([pS.waitForEvent('filechooser'),pS.click('#hmain .tile[data-act="open"]')]);await fcS.setFiles(path.join(D7,'test.pdf'));
   await pS.waitForFunction(()=>__f.App.pages.length===2&&!!document.querySelector('#pages .pw canvas'));
   await pS.click('#desk',{position:{x:5,y:5}});await pS.keyboard.press('Control+0');await pS.waitForTimeout(500);
   const selS=async(kind,P,pi=0)=>eS(async([kind,P,pi])=>{const f=__f,p=f.App.pages[pi],o=__fi.MeasureT.make(p,kind,P);f.objsChanged(p);f.setTool('select');f.Sel.set(p.id,[o.id]);
       await new Promise(r=>setTimeout(r,200));document.querySelector(`#pages .ob-ms[data-oid="${o.id}"]`).scrollIntoView({block:'center'});await new Promise(r=>setTimeout(r,250));return o.id;},[kind,P,pi]);
   const inpS=()=>eS(()=>[...document.querySelectorAll('#insp-body input.nf')].map(i=>[i.getAttribute('aria-label'),i.value]));
   const typeS=async(l,v)=>{const i=pS.locator(`#insp-body input.nf[aria-label="${l}"]`);await i.click();await i.fill(v);await pS.keyboard.press('Enter');await pS.waitForTimeout(150);};
   const getS=id=>eS(id=>{const f=__f;let o;for(const p of f.App.pages){o=p.objs.find(x=>x.id===id);if(o) break;}return {P:__fm.mAbs(o),box:[o.x,o.y,o.w,o.h],rot:o.rot,u:f.History.undo.length,sc:{...f.App.mscale}};},id);
   const dlgS=async(val,unit)=>{await pS.waitForSelector('.dlg .ms-dlg');await pS.waitForTimeout(350);await pS.fill('.dlg input[type=number]',String(val));await pS.selectOption('.dlg select',unit);await pS.click('.dlg footer .btn.primary');await pS.waitForTimeout(300);};
   /* S-measure-24: a measurement's Inspector has X, Y and (for a distance) Length, and no Width, Height or Rotation */
   await eS(()=>__fi.MeasureT.setScale({pv:1,pu:'in',rv:10,ru:'ft'},'Scale'));
   const idD=await selS('dist',[100,300,172,300]);let iS=await inpS();
   ok('the Inspector for a distance has X, Y and Length, and no Width, Height or Rotation (S-measure-24)',iS.map(a=>a[0]).join()==='X,Y,Length'&&iS[2][1]==='10',iS);
   await SHOT(pS,'shot-measure-inspector-dist.png');
   /* Length: 12 ft at 1 in = 10 ft is 1.2 in, the first point stays; an untouched field changes nothing */
   let g0=await getS(idD);await typeS('Length','12 ft');let g1=await getS(idD);
   ok('typing 12 ft as a distance’s Length makes the line 1.2 in long and keeps its first point',g1.P[0]===100&&g1.P[1]===300&&Math.abs(g1.P[2]-186.4)<0.02&&Math.abs(g1.P[3]-300)<0.02&&g1.rot===0&&g1.u===g0.u+1,[g0,g1]);
   const lenOld=(await inpS())[2][1];await typeS('Length',lenOld);const g1b=await getS(idD);
   ok('pressing Enter in an untouched Length field leaves the line as it was',g1b.u===g1.u&&g1b.P.join()===g1.P.join()&&lenOld==='12',[lenOld,g1b]);
   await typeS('Length','0');await typeS('Length','abc');const g1c=await getS(idD);
   ok('a zero or unreadable length is refused',g1c.P.join()===g1.P.join()&&g1c.u===g1.u,g1c);
   await eS(()=>__f.History.undoNow());await pS.waitForTimeout(150);
   const gU=await getS(idD);ok('undo puts the length back',gU.P.join()===g0.P.join(),[g0,gU]);
   /* an irregular length shows trimmed to 4 decimals; Enter in the untouched field must not round the line to what it shows */
   await eS(id=>{const f=__f,p=f.App.pages[0],o=p.objs.find(x=>x.id===id);__fi.MeasureT.refit(o,[100,300,171.3,300]);f.objsChanged(p);f.Sel.set(p.id,[id]);},idD);await pS.waitForTimeout(250);
   const r0=await getS(idD),rShown=(await inpS())[2][1];await typeS('Length',rShown);const r1=await getS(idD);
   ok('Enter in an untouched Length that shows a rounded value leaves the line exactly as it was',r1.u===r0.u&&r1.P.join()===r0.P.join()&&/^9\.9028$/.test(rShown),[rShown,r0,r1]);
   /* improvement C: a 2 in distance answered 5 cm gives 1 in = 2.5 cm; undo returns the scale and the Inspector shows it */
   await eS(id=>{const f=__f,p=f.App.pages[0],o=p.objs.find(x=>x.id===id);__fi.MeasureT.refit(o,[100,300,244,300]);f.objsChanged(p);f.Sel.set(p.id,[id]);},idD);await pS.waitForTimeout(250);
   const c0=await getS(idD);await pS.click('#insp-body button:has-text("Set the scale from this measurement")');await dlgS(5,'cm');const c1=await getS(idD);iS=await inpS();
   ok('Set the scale from a 2 in distance answered 5 cm gives 1 in = 2.5 cm, one undo step, and the Inspector shows 5 cm',Math.abs(c1.sc.rv-2.5)<1e-6&&c1.sc.ru==='cm'&&c1.sc.pu==='in'&&c1.sc.pv===1&&c1.u===c0.u+1&&iS[2][1]==='5',[c0.sc,c1.sc,iS]);
   await eS(()=>__f.History.undoNow());await pS.waitForTimeout(250);const c2=await getS(idD);iS=await inpS();
   ok('undoing a scale from a measurement returns the old scale, and the Inspector shows the old length',c2.sc.rv===10&&c2.sc.ru==='ft'&&iS[2][1]==='20'&&c2.P.join()===c0.P.join(),[c2.sc,iS]);
   /* an area: its Inspector shows area and perimeter; answering in m² follows the square root */
   const idA=await selS('area',[100,100,244,100,244,244,100,244]);
   const aS=await eS(()=>[...document.querySelectorAll('#insp-body dl.kv')].map(d=>d.textContent).join('|'));
   ok('the Inspector for an area shows its area and perimeter (read-only) and no Length field',/Area/.test(aS)&&/Perimeter/.test(aS)&&/400\.00 ft²/.test(aS)&&(await inpS()).map(a=>a[0]).join()==='X,Y',aS);
   await SHOT(pS,'shot-measure-inspector-area.png');
   await pS.setViewportSize({width:2560,height:900});await pS.waitForTimeout(500);await SHOT(pS,'shot-measure-inspector-area-wide.png');await pS.setViewportSize({width:1300,height:900});await pS.waitForTimeout(400);
   await pS.click('#insp-body button:has-text("Set the scale from this measurement")');await dlgS(16,'m');const a1=await getS(idA);
   ok('Set the scale from a 2 in square answered 16 m² gives 1 in = 2 m (the square root)',Math.abs(a1.sc.rv-2)<1e-6&&a1.sc.ru==='m'&&a1.sc.pu==='in',a1.sc);
   /* X and Y on a turned, cropped page: X moves the first point right on screen */
   await eS(()=>{const p=__f.App.pages[1];p.rot=90;p.crop={x:30,y:20,w:p.w-80,h:p.h-60};__f.Viewer.build();});await pS.waitForTimeout(700);
   const idT=await selS('dist',[100,200,220,260],1),dotS=()=>eS(()=>{const r=document.querySelector('#selo .so-md').getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2];});
   const t0=await eS(id=>{const p=__f.App.pages[1],o=p.objs.find(x=>x.id===id);return __fm.toDisp(p,o.x+o.pts[0],o.y+o.pts[1]);},idT),d0=await dotS();
   await typeS('X',(t0.x+20)+'pt');
   const t1=await eS(id=>{const p=__f.App.pages[1],o=p.objs.find(x=>x.id===id);return {...__fm.toDisp(p,o.x+o.pts[0],o.y+o.pts[1]),z:__f.App.z};},idT),d1=await dotS();
   ok('on a turned, cropped page, typing X moves the first point right by that amount, on screen too',Math.abs(t1.x-t0.x-20)<0.02&&Math.abs(t1.y-t0.y)<0.02&&Math.abs(d1[0]-d0[0]-20*t1.z)<1.5&&Math.abs(d1[1]-d0[1])<1.5,[t0,t1,d0,d1]);
   await pS.close();}
  /* ----- v1.6.0 step 3a: snapping, the picker, the targets and their cache, the models loaded on demand (C1 to C3) ----- */
  {const pT=await b.newPage({viewport:{width:1300,height:900}});pT.on('pageerror',e=>errs.push(e.message));
   await pT.route('**/pdf-lib.min.js',r=>r.fulfill({path:PL,contentType:'text/javascript'}));
   const eT=(f,a)=>pT.evaluate(f,a),wT=ms=>pT.waitForTimeout(ms);
   await pT.goto('http://127.0.0.1:'+HP+'/index.html');await pT.waitForFunction(()=>window.__f&&window.__fm);
   const [fcT]=await Promise.all([pT.waitForEvent('filechooser'),pT.click('#hmain .tile[data-act="open"]')]);await fcT.setFiles(path.join(D7,'test.pdf'));
   await pT.waitForFunction(()=>__f.App.pages.length===2&&!!document.querySelector('#pages .pw canvas'));
   await pT.click('#desk',{position:{x:5,y:5}});await pT.keyboard.press('Control+0');await wT(500);
   /* targets: a measurement's corner, a turned rectangle's true corner; the client point of a native one */
   await eT(()=>{const f=__f,p=f.App.pages[0];__fi.MeasureT.make(p,'dist',[200,160,360,160]);
     p.objs.push({id:'rT1',type:'shape',shape:'rect',x:300,y:220,w:100,h:50,rot:30,fill:'#2040FF'});f.objsChanged(p);f.setTool('mdist');f.goToPage(0);});await wT(400);
   const clT=async(x,y,pi=0)=>eT(([x,y,pi])=>{const f=__f,c=f.nativeToClient(f.viewOf(f.App.pages[pi]),x,y);return [c.x,c.y];},[x,y,pi]);
   const rcT=await eT(()=>{const c=Math.cos(Math.PI/6),s=Math.sin(Math.PI/6),dx=-50,dy=-25;return [350+dx*c-dy*s,245+dx*s+dy*c];});/* the turned rectangle's top-left corner */
   const ringT=async()=>{await wT(120);return eT(()=>{const r=document.querySelector('.snap-ring');if(!r||r.hidden) return null;const q=r.getBoundingClientRect();return {c:[q.left+q.width/2,q.top+q.height/2],kind:r.dataset.kind,seg:!!document.querySelector('.ly-msnap .snap-seg')};});};
   /* a drag of Distance from a free spot, moved to (cx,cy) and read: the ring */
   const dragT=async(to,mods=[],shot)=>{const fr=[to[0]+30,to[1]+60];await pT.mouse.move(fr[0],fr[1]);for(const m of mods) await pT.keyboard.down(m);await pT.mouse.down();await pT.mouse.move(to[0]-40,to[1]-20,{steps:3});await pT.mouse.move(to[0],to[1],{steps:2});const r=await ringT();if(shot) await SHOT(pT,shot);
     await pT.keyboard.press('Escape');await pT.mouse.up();for(const m of mods) await pT.keyboard.up(m);return r;};
   const sd=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
   const rings={};
   for(const z of [0.5,1,2]){
     await eT(z=>{__f.setZoom(z);__f.goToPage(0);},z);await wT(600);
     for(const [nm,t] of [['measurement',[200,160]],['turned',rcT]]){
       const c=await clT(t[0],t[1]),r5=await dragT([c[0]-3.5,c[1]-3.5],[],z===1&&nm==='turned'?'shot-measure-snap-ring.png':undefined),r9=await dragT([c[0]-6.7,c[1]-6.7]);
       rings[nm+z]=[r5&&sd(r5.c,c)<1.5,r9===null];
     }
   }
   ok('the ring shows at another measurement\u2019s corner and at a turned shape\u2019s true corner 5 px away, and is hidden 9 px away, at three zooms',Object.values(rings).every(a=>a[0]&&a[1]),rings);
   await eT(()=>{__f.setZoom(1);__f.goToPage(0);});await wT(600);
   /* a side: the ring on the nearest point of a measurement's side, the side highlighted */
   const cm=await clT(280,160),rs=await dragT([cm[0]+1,cm[1]+4],[],'shot-measure-snap-segment.png');
   ok('near a measurement\u2019s side (no corner close) the ring sits on the side and the side is highlighted',!!rs&&rs.kind==='edge'&&rs.seg&&sd(rs.c,cm)<1.5,[rs,cm]);
   /* drawing from a target starts exactly there; Ctrl gives the raw point */
   const drawT=async(from,to,mods=[])=>{await pT.mouse.move(from[0],from[1]);for(const m of mods) await pT.keyboard.down(m);await pT.mouse.down();await pT.mouse.move(to[0],to[1],{steps:4});await pT.mouse.up();for(const m of mods) await pT.keyboard.up(m);await wT(150);
     return eT(()=>{const o=__f.App.pages[0].objs.at(-1);return {n:__f.App.pages[0].objs.length,P:__fm.mAbs(o),id:o.id};});};
   const nT0=await eT(()=>__f.App.pages[0].objs.length),tc=await clT(200,160),fp=[tc[0]+4,tc[1]+3];
   const dr=await drawT(fp,[tc[0]+4,tc[1]+150]);
   ok('a Distance pressed 5 px from a corner starts exactly at that corner',dr.n===nT0+1&&Math.abs(dr.P[0]-200)<0.01&&Math.abs(dr.P[1]-160)<0.01,dr);
   await eT(id=>{const p=__f.App.pages[0];p.objs=p.objs.filter(o=>o.id!==id);__f.objsChanged(p);},dr.id);
   const raw=await eT(([x,y])=>{const f=__f,q=f.clientToNative(f.viewOf(f.App.pages[0]),x,y);return [q.x,q.y];},fp),dc=await drawT(fp,[tc[0]+4,tc[1]+150],['Control']);
   ok('with Ctrl held the same press places the raw point',Math.abs(dc.P[0]-raw[0])<0.05&&Math.abs(dc.P[1]-raw[1])<0.05&&Math.abs(dc.P[0]-200)>1,[dc,raw]);
   await eT(id=>{const p=__f.App.pages[0];p.objs=p.objs.filter(o=>o.id!==id);__f.objsChanged(p);},dc.id);
   /* Shift: the point slides along the 45° ray onto a target on it */
   const pk=(q,ev)=>eT(([q,ev])=>{const f=__f,p=f.App.pages[0];const M=__fi.MeasureT,e=ev.e||{};M.mods={shift:!!e.shiftKey,ctrl:!!e.ctrlKey,meta:!!e.metaKey};try{return M.pick(f.viewOf(p),p,q,{pointerType:'mouse'},ev.opt);}finally{M.mods={shift:false,ctrl:false,meta:false};}},[q,ev]);
   const pS1=await pk([365,163],{e:{shiftKey:true},opt:{ref:[200,160]}}),pS2=await pk([365,163],{e:{},opt:{ref:[200,160]}}),pS3=await pk([361,163],{e:{shiftKey:true,ctrlKey:true},opt:{ref:[200,160]}});
   ok('with Shift a point 3 px off the ray snaps onto the measurement\u2019s end on it; without Shift it snaps to the end as well, and Shift with Ctrl only holds the ray',Math.abs(pS1[0]-360)<0.01&&Math.abs(pS1[1]-160)<0.01&&Math.abs(pS2[0]-360)<0.01&&Math.abs(pS3[0]-361)<0.01&&Math.abs(pS3[1]-160)<0.01,[pS1,pS2,pS3]);
   /* the cache: a deleted measurement's corner stops snapping, a pasted copy snaps, an object pushed without any event is seen (the length guard) */
   const idm=await eT(()=>__f.App.pages[0].objs.find(o=>o.type==='measure').id);
   const cK=await eT(async id=>{const f=__f,p=f.App.pages[0],M=__fi.MeasureT,o=p.objs.find(x=>x.id===id),at=()=>M.pick(f.viewOf(p),p,[203,162],{pointerType:'mouse'}),r={};
     r.a=at();const copy=JSON.parse(JSON.stringify(o));p.objs=p.objs.filter(x=>x.id!==id);f.objsChanged(p);r.b=at();
     copy.id='mT9';p.objs.push(copy);f.objsChanged(p);r.c=at();
     p.objs.push({id:'rT2',type:'shape',shape:'rect',x:500,y:500,w:40,h:40,rot:0});r.d=M.pick(f.viewOf(p),p,[503,502],{pointerType:'mouse'});
     p.objs=p.objs.filter(x=>x.id!=='rT2');f.objsChanged(p);return r;},idm);
   ok('the cache follows changes: a deleted measurement\u2019s corner no longer snaps, a pasted copy does, and an object added with no event is seen',Math.abs(cK.a[0]-200)<0.01&&Math.abs(cK.b[0]-203)<0.01&&Math.abs(cK.c[0]-200)<0.01&&Math.abs(cK.d[0]-500)<0.01&&Math.abs(cK.d[1]-500)<0.01,cK);
   /* an object moved in place (the same objects array) is seen after the event that says so */
   const cM=await eT(([c])=>{const f=__f,p=f.App.pages[0],M=__fi.MeasureT,o=p.objs.find(x=>x.id==='rT1'),at=q=>M.pick(f.viewOf(p),p,q,{pointerType:'mouse'}),r={};
     r.a=at([c[0]+3,c[1]+2]);o.x+=200;f.objsChanged(p);r.b=at([c[0]+3,c[1]+2]);r.c=at([c[0]+203,c[1]+2]);o.x-=200;f.objsChanged(p);r.d=at([c[0]+3,c[1]+2]);return r;},[rcT]);
   ok('an object moved in place stops snapping at its old corner and snaps at the new one after objsChanged',Math.abs(cM.a[0]-rcT[0])<0.01&&Math.abs(cM.b[0]-(rcT[0]+3))<0.01&&Math.abs(cM.c[0]-(rcT[0]+200))<0.01&&Math.abs(cM.c[1]-rcT[1])<0.01&&Math.abs(cM.d[0]-rcT[0])<0.01,[cM,rcT]);
   /* drags in Select: a distance's end dragged 3 px off its own line doesn't snap back; a corner snaps to the crop corner; a text baseline's end snaps */
   const selT=async(kind,P)=>eT(async([kind,P])=>{const f=__f,p=f.App.pages[0],o=__fi.MeasureT.make(p,kind,P);f.setTool('select');f.Sel.set(p.id,[o.id]);await new Promise(r=>setTimeout(r,250));return o.id;},[kind,P]);
   const dotsT=()=>eT(()=>[...document.querySelectorAll('#selo .so-outl .so-md')].map(d=>{const r=d.getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2];}));
   const dragDot=async(i,to)=>{const d=(await dotsT())[i];await pT.mouse.move(d[0],d[1]);await pT.mouse.down();await pT.mouse.move((d[0]+to[0])/2,(d[1]+to[1])/2,{steps:3});await pT.mouse.move(to[0],to[1],{steps:3});await pT.mouse.up();await wT(150);};
   const ptsT=id=>eT(id=>{const o=__f.App.pages[0].objs.find(x=>x.id===id);return __fm.mAbs(o);},id);
   const idD=await selT('dist',[100,500,260,500]),eD=await clT(260,500);await dragDot(1,[eD[0],eD[1]+3]);const PD=await ptsT(idD);
   ok('a distance\u2019s end dragged 3 px off its own line doesn\u2019t snap back onto the line',Math.abs(PD[2]-260)<0.05&&Math.abs(PD[3]-503)<0.05&&PD[0]===100&&PD[1]===500,PD);
   const idA=await selT('area',[40,40,120,40,80,100]),c0=await clT(0,0);await dragDot(0,[c0[0]+3,c0[1]+3]);const PA=await ptsT(idA);
   ok('a corner dragged to 4 px from the page\u2019s corner snaps to the crop corner',Math.abs(PA[0])<0.01&&Math.abs(PA[1])<0.01&&PA[2]===120,PA);
   const tl=await eT(async()=>{const f=__f,p=f.App.pages[0],m=await __fm.TextModel.get(p),l=m.lines[0],r=Math.PI*(l.ang||0)/180,x=l.ux1*Math.cos(r)-l.uy*Math.sin(r),y=l.ux1*Math.sin(r)+l.uy*Math.cos(r);__fi.MeasureT.dropCands(p);return {x,y,ang:l.ang||0};});
   const idL=await selT('dist',[300,560,460,560]),ct=await clT(tl.x,tl.y);await dragDot(1,[ct[0]+4,ct[1]-3]);const PL2=await ptsT(idL);
   ok('a corner dragged to 5 px from the end of a text line\u2019s baseline snaps to it',tl.ang===0&&Math.abs(PL2[2]-tl.x)<0.01&&Math.abs(PL2[3]-tl.y)<0.01&&Math.abs(PL2[0]-300)<0.01,[PL2,tl]);
   /* a turned page: the ring on the target and the snapped point on it in native coordinates */
   await eT(()=>{__f.Sel.clear();const p=__f.App.pages[0];p.rot=90;__f.Viewer.build();});await wT(700);await eT(()=>{__f.setTool('mdist');__f.goToPage(0);});await wT(500);
   const tt=await clT(360,160),rt=await dragT([tt[0]+4,tt[1]+2]),pt90=await eT(()=>{const f=__f,p=f.App.pages[0],q=f.clientToNative(f.viewOf(p),0,0);return __fi.MeasureT.pick(f.viewOf(p),p,[361.5,158.5],{pointerType:'mouse'});});
   ok('on a page turned 90 degrees the ring sits on the target and the snapped point is the target in native coordinates',!!rt&&sd(rt.c,tt)<1.5&&Math.abs(pt90[0]-360)<0.01&&Math.abs(pt90[1]-160)<0.01,[rt,tt,pt90]);
   await eT(()=>{const p=__f.App.pages[0];p.rot=0;__f.Viewer.build();});await wT(500);
   await pT.close();}
  /* the models are loaded when a Measure tool first needs them: an image's corner snaps once its page's images are read */
  {const pU=await b.newPage({viewport:{width:1300,height:900}});pU.on('pageerror',e=>errs.push(e.message));
   await pU.route('**/pdf-lib.min.js',r=>r.fulfill({path:PL,contentType:'text/javascript'}));
   const eU=(f,a)=>pU.evaluate(f,a),wU=ms=>pU.waitForTimeout(ms);
   await pU.goto('http://127.0.0.1:'+HP+'/index.html');await pU.waitForFunction(()=>window.__f&&window.__fm);
   const [fcU]=await Promise.all([pU.waitForEvent('filechooser'),pU.click('#hmain .tile[data-act="open"]')]);await fcU.setFiles(path.join(D7,'images.pdf'));
   await pU.waitForFunction(()=>__f.App.pages.length===1&&!!document.querySelector('#pages .pw canvas'));
   await pU.click('#desk',{position:{x:5,y:5}});await pU.keyboard.press('Control+0');await wU(500);
   const R=await eU(async()=>{const f=__f,p=f.App.pages[0],M=__fi.MeasureT;__fm.ImgModel.cache.clear();M.dropCands();f.setTool('mdist');
     const v=f.viewOf(p),first=__fm.ImgModel.peek(p),pre=M.cands(p);
     await new Promise(r=>setTimeout(r,1200));const im=__fm.ImgModel.peek(p),q=im.imgs[0].q,at=M.pick(v,p,[q[0]+3,q[1]+2],{pointerType:'mouse'});
     return {first,loaded:!!im,q,at,again:M.cands(p)!==pre,fail:[...M.failedModels]};});
   ok('a page\u2019s images are loaded on the first pick and snap after they arrive: an image corner 3 px off snaps exactly',!R.first&&R.loaded&&R.again&&Math.abs(R.at[0]-R.q[0])<0.01&&Math.abs(R.at[1]-R.q[1])<0.01&&R.fail.length===0,R);
   const rf=await eU(async()=>{const f=__f,p=f.App.pages[0],M=__fi.MeasureT;M.failedModels.clear();const k='t'+__fm.TextModel.key(p),orig=__fm.TextModel.get;__fm.TextModel.cache.clear();let n=0;__fm.TextModel.get=async()=>{n++;return null;};
     M.dropCands();M.cands(p);await new Promise(r=>setTimeout(r,200));M.dropCands();M.cands(p);await new Promise(r=>setTimeout(r,200));__fm.TextModel.get=orig;return {n,failed:M.failedModels.has(k)};});
   ok('a model whose load failed is remembered and not asked for again',rf.n===1&&rf.failed,rf);
   await pU.close();}
  /* ----- v1.6.0 step 3b: closing on the first corner, hover, the replay, one frame a paint, the warm-ups (C4 to C8) ----- */
  {const pV=await b.newPage({viewport:{width:1300,height:900}});pV.on('pageerror',e=>errs.push(e.message));
   await pV.route('**/pdf-lib.min.js',r=>r.fulfill({path:PL,contentType:'text/javascript'}));
   const eV=(f,a)=>pV.evaluate(f,a),wV=ms=>pV.waitForTimeout(ms);
   await pV.goto('http://127.0.0.1:'+HP+'/index.html');await pV.waitForFunction(()=>window.__f&&window.__fm);
   const [fcV]=await Promise.all([pV.waitForEvent('filechooser'),pV.click('#hmain .tile[data-act="open"]')]);await fcV.setFiles(path.join(D7,'test.pdf'));
   await pV.waitForFunction(()=>__f.App.pages.length===2&&!!document.querySelector('#pages .pw canvas'));
   await pV.click('#desk',{position:{x:5,y:5}});await pV.keyboard.press('Control+0');await wV(500);
   await eV(()=>{const f=__f,p=f.App.pages[0];__fi.MeasureT.make(p,'dist',[200,160,360,160]);f.setTool('mdist');f.goToPage(0);});await wV(400);
   const clV=async(x,y)=>eV(([x,y])=>{const f=__f,c=f.nativeToClient(f.viewOf(f.App.pages[0]),x,y);return [c.x,c.y];},[x,y]);
   const ringV=async()=>{await wV(120);return eV(()=>{const r=document.querySelector('.snap-ring');if(!r||r.hidden) return null;const q=r.getBoundingClientRect();return [q.left+q.width/2,q.top+q.height/2];});};
   const sdV=(a,b2)=>Math.hypot(a[0]-b2[0],a[1]-b2[1]);
   const stV=()=>eV(()=>{const S=__fi.MeasureT.st;return S?{n:S.P.length,cur:S.cur}:null;});
   const lastV=()=>eV(()=>{const p=__f.App.pages[0],o=p.objs.at(-1);return {n:p.objs.length,P:o?__fm.mAbs(o):null,kind:o?.kind};});
   /* hover: before any click the ring shows near a target, and goes when the pointer is further, over a toolbar, or Ctrl is held */
   const c1=await clV(200,160);
   await pV.mouse.move(c1[0]-3.5,c1[1]-3.5);const h1=await ringV();
   await pV.mouse.move(c1[0]-6.7,c1[1]-6.7);const h2=await ringV();
   await pV.mouse.move(c1[0]-3.5,c1[1]-3.5);await ringV();
   await pV.keyboard.down('Control');const h3=await ringV();await pV.keyboard.up('Control');const h4=await ringV();
   await pV.mouse.move(600,5);const h5=await ringV();
   ok('hover with Distance chosen: the ring shows 5 px from another measurement\u2019s corner before any click, not 9 px away; Ctrl hides it with the mouse still and releasing Ctrl brings it back; it goes when the pointer leaves the desk',!!h1&&sdV(h1,c1)<1.5&&h2===null&&h3===null&&!!h4&&sdV(h4,c1)<1.5&&h5===null,[h1,h2,h3,h4,h5,c1]);
   /* the zoom: a still pointer is picked again after it (the corner is now further than the threshold in screen px) */
   await pV.mouse.move(c1[0]-3.5,c1[1]-3.5);await ringV();
   await eV(([x,y])=>{__f.setZoom(__f.App.z*2,{at:{x,y}});},[c1[0]-3.5,c1[1]-3.5]);const hz=await ringV();
   await eV(()=>{__f.setZoom(__f.App.z/2);__f.goToPage(0);});await wV(500);
   ok('after a zoom the ring is picked again for the still pointer (it was 5 px away, now 10)',hz===null,hz);
   /* the scroll with the mouse still re-picks: the page moves under the pointer */
   const c1b=await clV(200,160);await pV.mouse.move(c1b[0]-3.5,c1b[1]-3.5);const hs0=await ringV();
   await pV.mouse.wheel(0,60);await wV(250);const hs1=await ringV();await pV.mouse.wheel(0,-60);await wV(250);
   ok('a wheel scroll with the mouse still hides the ring when the target has moved away',!!hs0&&hs1===null,[hs0,hs1]);
   /* Shift pressed in a Distance drag with the mouse still holds the point on its 45° ray, and a scroll after it keeps it there */
   const a0=await clV(200,480);await pV.mouse.move(a0[0],a0[1]);await pV.mouse.down();await pV.mouse.move(a0[0]+60,a0[1]+30,{steps:4});
   const d0=await stV();await pV.keyboard.down('Shift');await wV(200);const d1=await stV();
   await pV.mouse.wheel(0,24);await wV(250);const d2=await stV();
   await pV.keyboard.up('Shift');await pV.keyboard.press('Escape');await pV.mouse.up();await eV(()=>{__f.goToPage(0);});await wV(300);
   const onRay=(S,s0)=>{const dx=S.cur[0]-s0[0],dy=S.cur[1]-s0[1];return Math.abs(Math.abs(dx)-Math.abs(dy))<0.05||Math.abs(dx)<0.05||Math.abs(dy)<0.05;};
   ok('Shift pressed in a Distance drag with the mouse still puts the point on its 45\u00b0 ray, and a scroll afterwards keeps it there (live modifiers)',!onRay(d0,[200,480])&&onRay(d1,[200,480])&&onRay(d2,[200,480]),[d0,d1,d2]);
   /* closing on the first corner */
   await eV(()=>{const p=__f.App.pages[0];p.objs=p.objs.filter(o=>o.kind!=='perim'&&o.kind!=='area');__f.objsChanged(p);__f.setTool('marea');__f.goToPage(0);});await wV(300);
   const A=await clV(100,500),B=await clV(200,500),C=await clV(200,600),Af=[A[0]+3,A[1]+2];
   const clk=async c=>{await pV.mouse.click(c[0],c[1]);await wV(120);};
   await clk(A);await clk(B);await pV.mouse.move(Af[0],Af[1]);const rg2=await ringV();await clk(Af);const s2=await stV();
   ok('with only 2 corners placed no ring shows at the first corner and a click there places an ordinary third point',rg2===null&&s2&&s2.n===6,[rg2,s2]);
   await pV.keyboard.press('Escape');await wV(100);
   await clk(A);await clk(B);await clk(C);await wV(500);
   await pV.mouse.move(C[0],C[1]);await clk(C);const s3=await stV();
   await pV.mouse.move(Af[0],Af[1]);const rg3=await ringV();const n0=(await lastV()).n;await clk(Af);const L3=await lastV();
   ok('an Area: a slow click on its last corner adds no point; with 3 corners the ring shows at the first one and a click there finishes it with no duplicate point',s3&&s3.n===6&&!!rg3&&sdV(rg3,A)<1.5&&L3.n===n0+1&&L3.kind==='area'&&L3.P.length===6&&Math.abs(L3.P[0]-100)<0.01&&Math.abs(L3.P[1]-500)<0.01,[s3,rg3,L3]);
   await eV(()=>{__f.setTool('mperim');});await wV(200);
   await clk(A);await clk(B);await clk(C);await clk(Af);await wV(200);const L4=await lastV(),cl4=await eV(()=>__fm.mClosed('perim',__fm.mAbs(__f.App.pages[0].objs.at(-1))));
   ok('a Perimeter closed on its first corner ends with its first point and is closed',L4.kind==='perim'&&L4.P.length===8&&Math.abs(L4.P[6]-100)<0.01&&Math.abs(L4.P[7]-500)<0.01&&cl4===true,[L4,cl4]);
   /* one paint a frame */
   const fr=await eV(async()=>{const M=__fi.MeasureT;let n=0;const d0=M.drawNow;M.drawNow=function(){n++;return d0.apply(this,arguments);};M.draw();M.draw();M.draw();const sync=n;await new Promise(r=>setTimeout(r,100));M.drawNow=d0;return {sync,n};});
   ok('MeasureT.draw paints once a frame however often it is asked',fr.sync===0&&fr.n===1,fr);
   await pV.close();}
  /* the warm-up: choosing a Measure tool, or selecting a measurement, reads the visible pages' images and text before the first pick */
  {const pW=await b.newPage({viewport:{width:1300,height:900}});pW.on('pageerror',e=>errs.push(e.message));
   await pW.route('**/pdf-lib.min.js',r=>r.fulfill({path:PL,contentType:'text/javascript'}));
   const eW=(f,a)=>pW.evaluate(f,a),wW=ms=>pW.waitForTimeout(ms);
   await pW.goto('http://127.0.0.1:'+HP+'/index.html');await pW.waitForFunction(()=>window.__f&&window.__fm);
   const [fcW]=await Promise.all([pW.waitForEvent('filechooser'),pW.click('#hmain .tile[data-act="open"]')]);await fcW.setFiles(path.join(D7,'images.pdf'));
   await pW.waitForFunction(()=>__f.App.pages.length===1&&!!document.querySelector('#pages .pw canvas'));
   await pW.click('#desk',{position:{x:5,y:5}});await pW.keyboard.press('Control+0');await wW(600);
   const w1=await eW(async()=>{const f=__f,p=f.App.pages[0];__fm.ImgModel.cache.clear();__fm.TextModel.cache.clear();__fi.MeasureT.dropCands();const a=!__fm.ImgModel.peek(p);f.setTool('mdist');await new Promise(r=>setTimeout(r,1200));return {a,img:!!__fm.ImgModel.peek(p),txt:!!__fm.TextModel.peek(p)};});
   const w2=await eW(async()=>{const f=__f,p=f.App.pages[0],M=__fi.MeasureT,o=M.make(p,'dist',[50,50,150,50]);f.setTool('select');__fm.ImgModel.cache.clear();__fm.TextModel.cache.clear();M.dropCands();M.failedModels.clear();const a=!__fm.ImgModel.peek(p);f.Sel.set(p.id,[o.id]);await new Promise(r=>setTimeout(r,1200));return {a,img:!!__fm.ImgModel.peek(p),txt:!!__fm.TextModel.peek(p)};});
   ok('choosing a Measure tool, and selecting a measurement, load the visible pages\u2019 images and text ahead of the first pick',w1.a&&w1.img&&w1.txt&&w2.a&&w2.img&&w2.txt,[w1,w2]);
   await pW.close();}
  /* ----- v1.6.0 step 4b: PathModel, the lines of a page's own content (D3) ----- */
  {const pX=await b.newPage({viewport:{width:1300,height:900}});pX.on('pageerror',e=>errs.push(e.message));
   await pX.route('**/pdf-lib.min.js',r=>r.fulfill({path:PL,contentType:'text/javascript'}));
   const eX=(f,a)=>pX.evaluate(f,a);
   await pX.goto('http://127.0.0.1:'+HP+'/index.html');await pX.waitForFunction(()=>window.__f&&window.__fm);
   const [fcX]=await Promise.all([pX.waitForEvent('filechooser'),pX.click('#hmain .tile[data-act="open"]')]);await fcX.setFiles(path.join(D7,'crink.pdf'));
   await pX.waitForFunction(()=>__f.App.pages.length===2&&!!document.querySelector('#pages .pw canvas'));
   /* crink.pdf page 1: four filled polygons of 40, 48, 30 and 5 corners (the second at ca 0.4, the third under a cm) and a shape with a curve;
      page 2 has a CropBox, so its points are relative to the crop */
   const xa=await eX(async()=>{const f=__f,M=__fm.PathModel,p=f.App.pages[0],pre=[!M.peek(p),!M.has(p)];
     const m=await M.get(p),near=(x,y)=>{const r=__fm.gridNear(m.grid,x,y,0.5);return r.pts.some((v,i)=>i%2===0&&Math.abs(v-x)<0.01&&Math.abs(r.pts[i+1]-y)<0.01);};
     return {pre,n:m.n,trunc:m.trunc,v:[near(80,138),near(90,338),near(400,192)],same:M.peek(p)===m,slice:M.stats.maxSlice,far:__fm.gridNear(m.grid,5,5,3).segs.length};});
   ok('PathModel: nothing before the load; crink.pdf page 1 has its polygons\u2019 sides and curve (128 to 142 segments), the vertices sit where the file puts them (a cm and a ca too), peek returns the model',xa.pre.every(Boolean)&&xa.n>=128&&xa.n<=142&&!xa.trunc&&xa.v.every(Boolean)&&xa.same&&xa.far===0,xa);
   ok('PathModel: a walk and a grid build run in slices well under 50 ms',xa.slice<50,xa.slice);
   const xb=await eX(async()=>{const f=__f,M=__fm.PathModel,p=f.App.pages[1],m=await M.get(p),r=__fm.gridNear(m.grid,64,352,0.5);
     return {n:m.n,v:r.pts.some((v,i)=>i%2===0&&Math.abs(v-64)<0.01&&Math.abs(r.pts[i+1]-352)<0.01)};});
   ok('PathModel: a cropped page\u2019s points are relative to its CropBox (the first corner of its polygon at 64,352)',xb.n>=40&&xb.v,xb);
   const xc=await eX(async()=>{const f=__f,M=__fm.PathModel,p0=f.App.pages[0],p1=f.App.pages[1];M.map.clear();M.max=1;await M.get(p0);await M.get(p1);const a=!M.peek(p0)&&!!M.peek(p1)&&M.map.size===1;M.max=12;M.map.clear();
     const g0=M.gen,pr=M.get(p1);__fi.bus.emit('reset');const m=await pr;
     return {a,reset:M.gen===g0+1&&M.map.size===0&&m===null&&!M.peek(p1)};});
   ok('PathModel: at most max pages are kept (the oldest goes), and a build that outlives a reset writes nothing',xc.a&&xc.reset,xc);
   await pX.close();}
  /* ----- v1.6.0 step 4c: the PDF's own lines in snapping (D4 to D6) ----- */
  {const pL=await b.newPage({viewport:{width:1300,height:900}});pL.on('pageerror',e=>errs.push(e.message));
   await pL.route('**/pdf-lib.min.js',r=>r.fulfill({path:PL,contentType:'text/javascript'}));
   const eL=(f,a)=>pL.evaluate(f,a),wL=ms=>pL.waitForTimeout(ms),LJ=JSON.parse(fs.readFileSync(path.join(D7,'lines.json'),'utf8'));
   await pL.goto('http://127.0.0.1:'+HP+'/index.html');await pL.waitForFunction(()=>window.__f&&window.__fm);
   const [fcL]=await Promise.all([pL.waitForEvent('filechooser'),pL.click('#hmain .tile[data-act="open"]')]);await fcL.setFiles(path.join(D7,'lines.pdf'));
   await pL.waitForFunction(()=>__f.App.pages.length===10&&!!document.querySelector('#pages .pw canvas'));
   await pL.click('#desk',{position:{x:5,y:5}});await pL.keyboard.press('Control+0');await wL(500);
   /* the model: the vertices where the file puts them, what must not snap is absent */
   const ma=await eL(async([J])=>{const f=__f,M=__fm.PathModel,p=f.App.pages[0],m=await M.get(p);
     const at=(x,y,r=0.3)=>__fm.gridNear(m.grid,x,y,r),hasV=([x,y])=>{const r=at(x,y);return r.pts.some((v,i)=>i%2===0&&Math.abs(v-x)<0.01&&Math.abs(r.pts[i+1]-y)<0.01);};
     const miss=[];for(const [k,L] of Object.entries(J.nat)) for(const q of L) if(!hasV(q)) miss.push(k+q);
     const absent={};for(const [k,L] of Object.entries(J.absent)) absent[k]=L.filter(q=>at(q[0],q[1],1.5).segs.length>0).length;
     const mid=at(J.curveMid[0],J.curveMid[1]);
     return {n:m.n,trunc:m.trunc,miss,absent,midSeg:mid.segs.length>0,midPt:mid.pts.length};},[LJ.p1]);
   ok('PathModel on lines.pdf: every line end, rectangle and triangle corner, curve end, form, cm, text-object and CA 0 fill point is where the file puts it; the clipped rectangle, the hidden layer, the CA 0 stroke and the image add nothing; a curve\u2019s middle is a side, not a vertex',ma.miss.length===0&&Object.values(ma.absent).every(v=>v===0)&&ma.midSeg&&ma.midPt===0&&ma.n>=60&&ma.n<=110&&!ma.trunc,ma);
   /* the shown ring: hover a mouse near a point or a side */
   await eL(()=>{const f=__f;f.setTool('mdist');f.setZoom(1);f.goToPage(0);});await wL(700);
   await pL.waitForFunction(()=>!!__fm.PathModel.peek(__f.App.pages[0]));
   const clL=async(x,y,pi=0)=>eL(([x,y,pi])=>{const f=__f,c=f.nativeToClient(f.viewOf(f.App.pages[pi]),x,y);return [c.x,c.y];},[x,y,pi]);
   const hovL=async(to,pi=0)=>{await pL.mouse.move(to[0]+60,to[1]+60);await pL.mouse.move(to[0],to[1],{steps:3});await wL(180);
     return eL(()=>{const r=document.querySelector('.snap-ring');if(!r||r.hidden) return null;const q=r.getBoundingClientRect();return {c:[q.left+q.width/2,q.top+q.height/2],kind:r.dataset.kind};});};
   const dL=(a,b2)=>Math.hypot(a[0]-b2[0],a[1]-b2[1]);
   const ringAt=async(nat,off,pi=0)=>{const c=await clL(nat[0],nat[1],pi),r=await hovL([c[0]+off[0],c[1]+off[1]],pi);return {r,c,ok:!!r&&dL(r.c,c)<1.5};};
   const N1=LJ.p1.nat,rings={};
   rings.lineEnd=await ringAt(N1.A[0],[3,-3]);
   rings.doubled=await ringAt(N1.B[1],[-3,3]);
   rings.curveEnd=await ringAt(N1.E[1],[3,3]);
   rings.vcurve=await ringAt(N1.F[1],[-3,-3]);
   rings.form=await ringAt(N1.I[0],[3,3]);
   rings.cm=await ringAt(N1.J[1],[-3,3]);
   rings.text=await ringAt(N1.K[0],[3,-3]);
   rings.after=await ringAt(N1.Lafter[1],[3,3]);
   rings.fillCA0=await ringAt(N1.M[2],[3,3]);
   rings.tri=await ringAt(N1.D[2],[0,-4]);
   const side=await clL((N1.C[0][0]+N1.C[1][0])/2,N1.C[0][1]);const rs=await hovL([side[0],side[1]+4]);
   rings.side={r:rs,ok:!!rs&&rs.kind==='edge'&&dL(rs.c,side)<1.5};
   await SHOT(pL,'shot-measure-snap-pdf-line.png');
   const gone={};
   for(const [k,q] of [['clip',LJ.p1.absent.clip[0]],['hidden',LJ.p1.absent.hidden[1]],['ca0',LJ.p1.absent.ca0[1]]]){const c=await clL(q[0],q[1]);gone[k]=await hovL([c[0]+2,c[1]+2])===null;}
   ok('hovering Distance within 7 px of a line end, a doubled moveTo, a curve end (c, v and y), a point in a form, a cm block, a text object, a CA 0 fill, a triangle corner or a rectangle side shows the ring on it',Object.values(rings).every(v=>v.ok),rings);
   ok('the clipped rectangle\u2019s corner, the hidden layer\u2019s line and a CA 0 stroke show no ring',Object.values(gone).every(Boolean),gone);
   /* a Distance drawn from one end to the other equals the line's ends (0.01 pt); a curve's end */
   const drawL=async(a,b2,pi=0)=>{const A=await clL(a[0],a[1],pi),B=await clL(b2[0],b2[1],pi);await pL.mouse.move(A[0]+3,A[1]-3);await pL.mouse.down();await pL.mouse.move((A[0]+B[0])/2,(A[1]+B[1])/2,{steps:3});await pL.mouse.move(B[0]-3,B[1]+3,{steps:3});await pL.mouse.up();await wL(200);
     return eL(pi=>{const p=__f.App.pages[pi],o=p.objs.at(-1);return {t:o.type,P:__fm.mAbs(o)};},pi);};
   const d1=await drawL(N1.A[0],N1.A[1]),d2=await drawL(N1.E[0],N1.E[1]);
   const eq=(d,a,b2)=>d.t==='measure'&&Math.abs(d.P[0]-a[0])<0.01&&Math.abs(d.P[1]-a[1])<0.01&&Math.abs(d.P[2]-b2[0])<0.01&&Math.abs(d.P[3]-b2[1])<0.01;
   ok('a Distance drawn from one end of a stroked line to the other, and from one end of a curve to the other, equals the ends within 0.01',eq(d1,N1.A[0],N1.A[1])&&eq(d2,N1.E[0],N1.E[1]),[d1,d2]);
   /* the turned page with a CropBox */
   await eL(()=>{__f.goToPage(1);});await wL(700);
   await pL.waitForFunction(()=>!!__fm.PathModel.peek(__f.App.pages[1]));
   const N2=LJ.p2.nat,r2={};
   r2.end=await ringAt(N2.line[0],[3,3],1);r2.corner=await ringAt(N2.rect[2],[-3,3],1);
   const sc=await clL((N2.rect[0][0]+N2.rect[1][0])/2,N2.rect[0][1],1),s0=await clL(N2.rect[0][0],N2.rect[0][1],1),s1=await clL(N2.rect[1][0],N2.rect[1][1],1);const rs2=await hovL([sc[0]+3,sc[1]+4],1);
   const onSeg=q=>{const ex=s1[0]-s0[0],ey=s1[1]-s0[1],u=Math.max(0,Math.min(1,((q[0]-s0[0])*ex+(q[1]-s0[1])*ey)/(ex*ex+ey*ey)));return Math.hypot(s0[0]+ex*u-q[0],s0[1]+ey*u-q[1]);};
   r2.side={r:rs2,ok:!!rs2&&rs2.kind==='edge'&&onSeg(rs2.c)<1.5};
   ok('on the turned, cropped page the ring shows at a line end, at a rectangle\u2019s corner and on its side',Object.values(r2).every(v=>v.ok),r2);
   const d3=await drawL(N2.line[0],N2.line[1],1);
   ok('a Distance drawn along the line on the turned, cropped page equals its ends within 0.01',eq(d3,N2.line[0],N2.line[1]),d3);
   /* a duplicated page, one copy cropped: the uncropped copy still snaps to a line outside that crop */
   const dq=await eL(async([zz])=>{const f=__f,p0=f.App.pages[0],M=__fm.PathModel,mc=__fi.MeasureT;f.Pages.duplicate([p0]);const pa=f.App.pages[1];
     pa.crop={x:60,y:0,w:p0.w-60,h:p0.h};await M.get(p0);
     const has=p=>{const L=mc.cands(p,null,null,{x:zz[0],y:zz[1],r:7});return L.some(s=>s.pts.some((v,i)=>i%2===0&&Math.abs(v-zz[0])<0.01&&Math.abs(s.pts[i+1]-zz[1])<0.01));};
     const r={orig:has(p0),cropped:has(pa),sameModel:M.peek(p0)===M.peek(pa)};f.Pages.remove([pa],{quiet:true});return r;},[LJ.p1.nat.Z[0]]);
   ok('the lines page duplicated and one copy cropped: the uncropped copy still has the line end outside that crop as a target, the cropped one does not, and they share one model',dq.orig&&!dq.cropped&&dq.sameModel,dq);
   /* the shared OPS table: every stand-in key has the same value in this PDF.js */
   const so=JSON.parse(fs.readFileSync(path.join(E.HERE,'ops-standin.json'),'utf8')),ops=await eL(()=>({...pdfjsLib.OPS}));
   const bad=Object.entries(so).filter(([k,v])=>ops[k]!==v);
   ok('every key of tests/ops-standin.json has the same value in the PDF.js build under test',bad.length===0&&Object.keys(so).length>30,bad);
   /* the warm-up: at most 6 pages' lines are read ahead (the page nearest the current one first), one at a time */
   const wm=await eL(async()=>{const f=__f,M=__fm.PathModel,mc=__fi.MeasureT;f.setTool('select');f.setZoom(0.1,{mode:'custom',keep:false});f.goToPage(0);await new Promise(r=>setTimeout(r,900));M.map.clear();mc.failedModels.clear();mc.loading.clear();
     const vis=[...f.Viewer.views.values()].filter(v=>v.visible).length;
     f.setTool('mdist');const t0=performance.now();
     while((mc.pq.length||mc.pqRun||mc.loading.size)&&performance.now()-t0<90000) await new Promise(r=>setTimeout(r,100));
     return {vis,n:M.map.size,cur:M.has(f.App.pages[f.App.cur]),pages:f.App.pages.length,ms:Math.round(performance.now()-t0)};});
   ok('with more than 6 pages in view, choosing Distance reads the lines of at most 6 of them, the current page\u2019s among them',wm.vis>6&&wm.n<=6&&wm.n>=1&&wm.cur,wm);
   /* speed: the dense pages (about 50k segments, and one path of 50k lines) build in slices */
   const sp=await eL(async()=>{const f=__f,M=__fm.PathModel,r={};f.setTool('select');f.setZoom(1);
     for(const [k,i] of [['dense',2],['onepath',3]]){f.goToPage(i);await new Promise(x=>setTimeout(x,1500));M.map.clear();M.stats.maxSlice=0;const t0=performance.now(),m=await M.get(f.App.pages[i]);r[k]={n:m?.n,ms:Math.round(performance.now()-t0),slice:Math.round(M.stats.maxSlice),trunc:m?.trunc};}
     return r;});
   ok('the dense page (50k segments) and the page with one 50k-line path are read in under 20000 ms, in slices of under 50 ms',sp.dense.n>=40000&&sp.onepath.n>=40000&&sp.dense.ms<20000&&sp.onepath.ms<20000&&sp.dense.slice<50&&sp.onepath.slice<50,sp);
   await pL.close();}
  /* ----- v1.6.0 step 5a: the label stands upright on turned pages, on screen and in the file; where it goes by size and turn (E1 to E3, E5) ----- */
  {const pT=await b.newPage({viewport:{width:1300,height:900}});pT.on('pageerror',e=>errs.push(e.message));
   await pT.route('**/pdf-lib.min.js',r=>r.fulfill({path:PL,contentType:'text/javascript'}));
   const eT=(f,a)=>pT.evaluate(f,a);
   await pT.goto('http://127.0.0.1:'+HP+'/index.html');await pT.waitForFunction(()=>window.__f&&window.__fm);
   const [fcT]=await Promise.all([pT.waitForEvent('filechooser'),pT.click('#hmain .tile[data-act="open"]')]);await fcT.setFiles(path.join(D7,'test.pdf'));
   await pT.waitForFunction(()=>__f.App.pages.length===2&&!!document.querySelector('#pages .pw canvas'));
   await pT.click('#desk',{position:{x:5,y:5}});await pT.keyboard.press('Control+0');await pT.waitForTimeout(500);
   const saveT=async nm=>{const fT=path.join(D7,nm),[dT]=await Promise.all([pT.waitForEvent('download',{timeout:30000}),pT.click('#top [data-act="save"]')]);await dT.saveAs(fT);return facts(fT,{apn:true,chars:true,flatchars:true});};
   /* the label's own characters: those pdfium finds only after flattening the annotations, as one box [x0,y0,x1,y1] in the file's space */
   const labT=(F,i)=>{const a=F.chars[i].map(c=>c.join()),L=F.flatchars[i].filter(c=>c[0].trim()&&!a.includes(c.join()));if(!L.length) return null;
     return [Math.min(...L.map(c=>c[1])),Math.min(...L.map(c=>c[2])),Math.max(...L.map(c=>c[3])),Math.max(...L.map(c=>c[4]))];};
   const idT0=await eT(()=>{const f=__f,p=f.App.pages[0],o=__fi.MeasureT.make(p,'dist',[100,200,260,200]);f.objsChanged(p);return o.id;});
   const F0=await saveT('lab0.pdf'),u0=labT(F0,0),a0=F0.annx[0].find(a=>a.s==='/Line'),H0=await eT(()=>__f.App.pages[0].h);
   ok('an unturned page keeps its label where it always was: above the middle of the line, wider than tall, with no turn in the appearance',!!u0&&!!a0&&Math.abs((u0[0]+u0[2])/2-180)<1.5&&Math.abs((u0[1]+u0[3])/2-(H0-190))<3&&u0[2]-u0[0]>u0[3]-u0[1]&&!/ cm\b/.test(a0.apn),[u0,a0&&a0.apn,H0]);
   /* the turned pages: a distance and a perimeter on one turned a quarter, a distance on one turned three quarters */
   const idsT=await eT(()=>{const f=__f,p0=f.App.pages[0],p1=f.App.pages[1],M=__fi.MeasureT;f.Pages.rotate([p0],90);f.Pages.rotate([p1],270);
     const a=M.make(p0,'perim',[100,300,200,300,200,400]),b=M.make(p1,'dist',[100,200,260,200]);f.objsChanged(p0);f.objsChanged(p1);return {d:a0id(p0),a:a.id,b:b.id};
     function a0id(p){return p.objs.find(o=>o.kind==='dist').id;}});
   await pT.waitForTimeout(300);
   /* where the label is on screen, as the page's own coordinates in the file (y up): R 90 turns native (x,y) to display (H-y,x), R 270 to (y,W-x) */
   const scrT=async(i,id)=>eT(([i,id])=>{const f=__f,p=f.App.pages[i],R=f.rotOf(p);f.goToPage(i);return new Promise(r=>setTimeout(()=>{
     const el=document.querySelector(`#pages .ob-ms[data-oid="${id}"]`),pw=el.closest('.pw'),pr=pw.getBoundingClientRect(),lr=el.querySelector('.mlab rect').getBoundingClientRect(),
       z=pr.width/(R%180?p.h:p.w),dx=(lr.left+lr.width/2-pr.left)/z,dy=(lr.top+lr.height/2-pr.top)/z;
     r({R,w:lr.width/z,h:lr.height/z,file:R===90?[dy,dx]:[p.w-dy,p.h-dx],dsp:[pr.width/z,pr.height/z]});},400));},[i,id]);
   const s90=await scrT(0,idsT.a),s90d=await scrT(0,idsT.d),s270=await scrT(1,idsT.b);
   await SHOT(pT,'measure-label-upright-turned.png');
   ok('on a page turned 90 or 270 the label on screen is upright: wider than tall',[s90,s90d,s270].every(s=>s.w>s.h+4),[s90,s90d,s270]);
   const F1=await saveT('lab1.pdf'),ub=[labT(F1,0),labT(F1,1)];
   const aT=F1.annx[0].filter(a=>a.s==='/Line'||a.s==='/PolyLine'),bT=F1.annx[1].find(a=>a.s==='/Line');
   const cx=u=>(u[0]+u[2])/2,cy=u=>(u[1]+u[3])/2;
   ok('the saved page 1 (turned 90) has a perimeter and a distance, each with a quarter-turn cm before the text',aT.length===2&&aT.every(a=>/ 0 1 -1 0 [-\d.]+ [-\d.]+ cm[\s\S]*BT/.test(a.apn)),aT.map(a=>a.apn));
   ok('the saved page 2 (turned 270) has the opposite turn in its appearance',!!bT&&/ 0 -1 1 0 [-\d.]+ [-\d.]+ cm[\s\S]*BT/.test(bT.apn),bT&&bT.apn);
   /* page 1's two labels: each character goes to the label nearer to it, and a label's union box (not one glyph) is taller than wide in the file */
   const lab1=F1.flatchars[0].filter(c=>c[0].trim()&&!F1.chars[0].map(x=>x.join()).includes(c.join())),grp=[[],[]];
   for(const c of lab1){const m=[(c[1]+c[3])/2,(c[2]+c[4])/2],d=[s90.file,s90d.file].map(q=>Math.hypot(q[0]-m[0],q[1]-m[1]));grp[d[0]<=d[1]?0:1].push(c);}
   const uni=g=>g.length?[Math.min(...g.map(c=>c[1])),Math.min(...g.map(c=>c[2])),Math.max(...g.map(c=>c[3])),Math.max(...g.map(c=>c[4]))]:null;
   const U1=grp.map(uni),near1=(u,s)=>!!u&&Math.abs(cx(u)-s.file[0])<4&&Math.abs(cy(u)-s.file[1])<4;
   const inRect=(u,r)=>!!u&&!!r&&u[0]>=r[0]-0.5&&u[1]>=r[1]-0.5&&u[2]<=r[2]+0.5&&u[3]<=r[3]+0.5;
   ok('page 1 (turned 90): each label\u2019s characters, taken together, are taller than wide in the file and stand where the screen showed the label',U1.every(u=>!!u&&u[3]-u[1]>u[2]-u[0])&&near1(U1[0],s90)&&near1(U1[1],s90d),[U1,s90.file,s90d.file]);
   ok('page 1: each label lies inside the /Rect of its own measurement',lab1.length>0&&U1.every(u=>aT.some(a=>inRect(u,a.r))),[U1,aT.map(a=>a.r)]);
   ok('page 2 (turned 270): its label is taller than wide in the file, where the screen showed it, inside the annotation\u2019s /Rect',!!ub[1]&&ub[1][3]-ub[1][1]>ub[1][2]-ub[1][0]&&near1(ub[1],s270)&&inRect(ub[1],bT&&bT.r),[ub[1],s270,bT&&bT.r]);
   ok('page 1: every label character lies inside the /Rect of one of its two measurements',lab1.every(c=>aT.some(a=>inRect([c[1],c[2],c[3],c[4]],a.r))),[lab1.length,aT.map(a=>a.r)]);
   /* the eraser's label rect swaps its sides with the page's turn: a rub along the label's long side lands on a turned page */
   const er=await eT(([id])=>{const f=__f,p=f.App.pages[1],o=p.objs.find(x=>x.id===id),m=__fm,P=m.mAbs(o),t=m.mText(o.kind,P,f.App.mscale),w=m.Measure.w(t,{font:'sans',size:9})+8,B=m.mLabelBox(o.kind,P,o.lab,w,14,f.rotOf(p)),T=f.ObjTypes.measure,
       cx=B.x+B.w/2,cy=B.y+B.h/2,at=(dy,pp)=>!!T.erase(o,{x0:cx,y0:cy+dy,x1:cx,y1:cy+dy},0.2,pp);
     return {w,along:at(w/2-3,p),beyond:at(w/2+4,p),old:at(w/2-3,null)};},[idsT.b]);
   ok('the eraser\u2019s label rectangle is the upright label turned with the page (long side along the page\u2019s y at 270, short across)',er.along&&!er.beyond,er);
   await pT.close();}
  /* ----- Stage 5 part 4's response: arrange past the page's content, the strip's More menu, right-clicking a file comment ----- */
  for(const c of b.contexts()) await c.close().catch(()=>{});
  const p26=await b.newPage({viewport:{width:1300,height:900}});p26.on('pageerror',e=>errs.push(e.message));
  await p26.route('**/pdf-lib.min.js',r=>r.fulfill({path:PL,contentType:'text/javascript'}));
  const e26=(f,a)=>p26.evaluate(f,a);
  await p26.goto('http://127.0.0.1:'+HP+'/index.html');await p26.waitForFunction(()=>window.__f);
  const open26=async f=>{await e26(()=>{__f.App.dirty=false;});const [fc]=await Promise.all([p26.waitForEvent('filechooser'),p26.click('#hmain .tile[data-act="open"], #top [data-act="open"]')]);await fc.setFiles(f);await p26.waitForFunction(n=>__f.App.docName===n&&!!__f.Viewer.views.get(__f.App.pages[0].id)?.canvas,path.basename(f),{timeout:15000});await p26.waitForTimeout(600);};
  const save26=async f=>{const [dl]=await Promise.all([p26.waitForEvent('download',{timeout:30000}),p26.click('#top [data-act="save"]')]);await dl.saveAs(f);};
  await open26(path.join(D7,'images.pdf'));
  const a26=await e26(async()=>{const f=__f,p=f.App.pages[0],v=f.Viewer.views.get(p.id);await f.ImgEdit.at({v,p,x:180,y:260},true);const o=p.objs.find(o=>o.type==='image'&&o.from);f.Sel.set(p.id,[o.id]);f.arrange('front');
    const el=()=>v.pg.querySelector(`.ob[data-oid="${o.id}"]`),r={z:o.z,front:el().classList.contains('moved')};return r;});
  const [dl41]=await Promise.all([p26.waitForEvent('download',{timeout:30000}),p26.click('#top [data-act="save"]')]);const f41=path.join(D7,'front.pdf');await dl41.saveAs(f41);const F41=facts(f41,{px:[[0,140,312,280,322]]});
  const a26b=await e26(()=>{const f=__f,p=f.App.pages[0],o=p.objs.find(o=>o.type==='image'&&o.from);f.Sel.set(p.id,[o.id]);f.arrange('back');return {z:o.z,front:f.Viewer.views.get(p.id).pg.querySelector(`.ob[data-oid="${o.id}"]`).classList.contains('moved')};});
  ok('Arrange, an image taken from the PDF: Bring to front puts it over the text printed on it (on screen and saved), Send to back returns it to its place',a26.z==='front'&&a26.front&&F41.px?.[0]?.[4]<200&&a26b.z===undefined&&!a26b.front,[a26,F41.px,a26b]);
  /* a round-trip drag (ZHN3): a taken-out image kept in its own place (z 'back'), dragged onto the next page and back, is still z 'back' (Drag.move's restoreBack) */
  {await e26(()=>{const f=__f;f.Pages.insertBlank(1);});await p26.waitForFunction(()=>__f.App.pages.length===2&&!!__f.Viewer.views.get(__f.App.pages[1].id),null,{timeout:10000});
   await e26(()=>{const f=__f;f.setZoom(0.45,{mode:'custom',keep:false});});await p26.waitForTimeout(500);
   await e26(()=>{const f=__f,p=f.App.pages[0];f.History.push('Back image');const o=p.objs.find(o=>o.type==='image'&&o.from);o.z='back';o.x+=2;f.objsChanged(p);f.setGroup('edit');f.setTool('select');f.Sel.set(p.id,[o.id]);});
   await p26.waitForTimeout(300);
   const pts26=await e26(()=>{const f=__f,p=f.App.pages[0],o=p.objs.find(o=>o.type==='image'&&o.from),v=f.Viewer.views.get(p.id),w=f.Viewer.views.get(f.App.pages[1].id);v.pg.scrollIntoView({block:'start'});
     const r=v.pg.querySelector(`.ob[data-oid="${o.id}"]`).getBoundingClientRect(),s=w.wrap.getBoundingClientRect(),q=v.wrap.getBoundingClientRect();
     return {a:[r.left+r.width/2,r.top+r.height/2],on2:[s.left+s.width/2,s.top+s.height/2],vis:s.top>0&&s.bottom<innerHeight+400&&q.top>-1};});
   await p26.mouse.move(...pts26.a);await p26.mouse.down();await p26.mouse.move(pts26.a[0]+10,pts26.a[1]+10,{steps:3});
   await p26.mouse.move(...pts26.on2,{steps:8});
   const mid26=await e26(()=>__f.Sel.page===__f.App.pages[1].id);
   await p26.mouse.move(...pts26.a,{steps:8});await p26.mouse.up();await p26.waitForTimeout(250);
   const rt26=await e26(()=>{const f=__f,p=f.App.pages[0],o=p.objs.find(o=>o.type==='image'&&o.from),el=o&&f.Viewer.views.get(p.id).pg.querySelector(`.ob[data-oid="${o.id}"]`);
     return {has:!!o,z:o&&o.z,cls:el?[...el.classList].join(' '):'',keys:o?Object.keys(o).sort().join(','):'',n2:f.App.pages[1].objs.length};});
   ok('a taken-out image kept in its own place, dragged onto the next page and back to its own, is still in its place (z back, class z-in)',mid26&&rt26.has&&rt26.z==='back'&&/z-in/.test(rt26.cls)&&!/z-front/.test(rt26.cls)&&rt26.n2===0&&!/(^|,)backIds(,|$)/.test(rt26.keys),[mid26,rt26,pts26]);
   await e26(()=>{const f=__f;f.setZoom(f.fitZ?f.fitZ('auto'):1,{mode:'auto',keep:false});});}
  await open26(path.join(D7,'test.pdf'));
  const b26=await e26(()=>{const f=__f,p=f.App.pages[0];const o={id:'red26',type:'shape',shape:'rect',x:60,y:108,w:290,h:44,rot:0,fill:'#FF2020'};p.objs.push(o);f.objsChanged(p);f.Sel.set(p.id,['red26']);f.arrange('back');
    const el=f.Viewer.views.get(p.id).pg.querySelector('.ob[data-oid="red26"]');return {z:o.z,cls:el.classList.contains('z-back'),mb:getComputedStyle(el).mixBlendMode};});
  await save26(path.join(D7,'behind.pdf'));
  let B26={};try{B26=JSON.parse(PYX([`-c`,`import sys,json,pypdfium2 as pd;im=pd.PdfDocument(sys.argv[1])[0].render(scale=1).to_pil().convert('RGB');P=[im.getpixel((x,y)) for x in range(72,330) for y in range(118,137)];print(json.dumps({'dark':sum(1 for r,g,b in P if r<90 and g<90),'red':sum(1 for r,g,b in P if r>200 and g<90 and b<90)}))`,`${path.join(D7,'behind.pdf')}`]).toString());}catch(e){}
  ok('Arrange, an added shape: Send to back puts it behind the page’s text (multiplied under its ink), on screen and saved',b26.z==='back'&&b26.cls&&b26.mb==='multiply'&&B26.dark>60&&B26.red>500,[b26,B26]);
  await e26(()=>__f.FileCm.load());await p26.waitForTimeout(500);
  const nc=await e26(()=>{const f=__f,p=f.App.pages[0],r=f.Viewer.views.get(p.id).wrap.getBoundingClientRect(),z=f.App.z;return [r.left+410*z,r.top+130*z];});
  await p26.mouse.click(nc[0],nc[1],{button:'right'});await p26.waitForTimeout(250);
  const mi26=await p26.$$eval('.menu button',bs=>bs.map(b=>b.textContent.trim()));
  if(mi26.some(t=>/^Delete comment/.test(t))) await p26.click('.menu button:has-text("Delete comment")');await p26.waitForTimeout(250);
  const g26=await e26(()=>__f.App.clean?.gone?.length||0);
  ok('right-clicking one of the file’s comments offers Show in comments and Delete comment (not the page’s menu), and deleting works',mi26.length===2&&/^Show in comments/.test(mi26[0])&&/^Delete comment/.test(mi26[1])&&g26===1,[mi26,g26]);
  await p26.setViewportSize({width:820,height:900});await p26.click('#rail [data-group="comment"]');await p26.waitForTimeout(400);
  const s26=await e26(()=>{const s=document.querySelector('#strip');return {more:!!s.querySelector('.more'),hid:[...s.querySelectorAll('.ovf')].map(b=>b.dataset.tool||b.dataset.act||b.dataset.members||b.className).join(),fits:s.scrollWidth<=s.clientWidth+1};});
  await p26.click('#strip .more');await p26.waitForTimeout(200);
  const m26=await p26.$$eval('.menu button',bs=>bs.map(b=>b.textContent.trim()));
  await p26.click('.menu button:has-text("Area")');await p26.waitForTimeout(150);
  const s26b=await e26(()=>({tool:__f.App.tool,on:document.querySelector('#strip .more')?.getAttribute('aria-pressed')}));
  ok('a strip too narrow for its tools puts the rest in a More menu, which shows the tool in use',s26.more&&s26.fits&&/marea/.test(s26.hid)&&m26.some(t=>/^Area/.test(t))&&s26b.tool==='marea'&&s26b.on==='true',[s26,m26,s26b]);
  await p26.setViewportSize({width:1300,height:900});
  /* ----- Stage 5 part 4: Add fonts… (DejaVu Sans Mono stands in for the user's Consolas) ----- */
  await open26(path.join(D7,CHROMIUM?'nb.pdf':'test.pdf'));
  await p26.click('#rail [data-group="edit"]');await p26.click('#strip [data-act="fonts"]');await p26.waitForSelector('.dlg .uf-dlg');
  const [fc43]=await Promise.all([p26.waitForEvent('filechooser'),p26.click('.dlg button:has-text("Add fonts")')]);await fc43.setFiles(E.font('DejaVuSansMono.ttf'));
  await p26.waitForFunction(()=>document.querySelectorAll('.dlg .uf-row').length===1,null,{timeout:10000}).catch(()=>{});
  const u26=await e26(()=>({rows:[...document.querySelectorAll('.dlg .uf-row')].map(r=>r.textContent),n:__f.UserFonts.list.length}));
  await p26.click('.dlg footer .btn.primary');await p26.waitForTimeout(200);
  ok('Fonts: a TrueType file added from the computer is listed with its styles and size',u26.n===1&&/DejaVu Sans Mono/.test(u26.rows[0]||'')&&/Regular/.test(u26.rows[0]||''),u26);
  /* C2-1: an object in a user font that is no longer loaded paints, measures and saves in its standard family, and gets the font back when it returns */
  const rm26=await e26(async()=>{const f=__f,p=f.App.pages[0],uf=f.UserFonts.list.slice(),key='u:'+uf[0].key,pg=()=>f.Viewer.views.get(p.id).pg;
    const a={id:'rf1',type:'text',x:60,y:100,w:300,h:40,rot:0,text:'Removed font',font:'serif',size:24,color:'#000000',auto:true,tw:key},b={id:'rf2',type:'text',x:60,y:160,w:300,h:40,rot:0,text:'After it',font:'sans',size:24,color:'#000000',auto:true};
    p.objs.push(a,b);f.objsChanged(p);
    const fam=id=>pg().querySelector(`.ob[data-oid="${id}"] .tx`)?.style.fontFamily||'',w1=f.Measure.w('Removed font',a),withF=fam('rf1');
    f.UserFonts.list=[];f.UserFonts.changed();let err=null;
    try{f.objsChanged(p);}catch(e){err=String(e);}
    const gone={err,a:fam('rf1'),b:fam('rf2'),keep:a.tw===key,face:f.PdfFonts.face(a),cur:f.FontPick.cur(a),w:f.Measure.w('Removed font',a)};
    window.__rf26={uf,key};
    return {withF,w1,gone};});
  await save26(path.join(D7,'removed-font.pdf'));
  let RF26={};try{RF26=JSON.parse(PYX([`-c`,`import sys,json,pikepdf,pypdfium2 as pd;P=pikepdf.open(sys.argv[1]);f=[str(v.get('/BaseFont')) for v in P.pages[0].Resources.Font.values()];t=pd.PdfDocument(sys.argv[1])[0].get_textpage().get_text_range();print(json.dumps({'fonts':f,'text':t}))`,`${path.join(D7,'removed-font.pdf')}`]).toString());}catch(e){console.log('removed-font check failed',String(e.stderr||e).slice(-300));}
  const rb26=await e26(()=>{const f=__f,p=f.App.pages[0],{uf,key}=window.__rf26,a=p.objs.find(o=>o.id==='rf1'),q=id=>f.Viewer.views.get(p.id).pg.querySelector(`.ob[data-oid="${id}"] .tx`);
    f.UserFonts.list=uf;f.UserFonts.changed();
    const fam=q('rf1')?.style.fontFamily||'';
    /* one object's failing paint leaves the page's other objects painted */
    const T=f.ObjTypes.text,p0=T.paint,w=console.warn;let warned=0;console.warn=()=>{warned++;};
    T.paint=function(o,el,v){if(o.id==='rf1') throw new Error('boom');return p0.apply(this,arguments);};
    const b=p.objs.find(o=>o.id==='rf2');b.text='Painted after';let err=null;
    try{f.objsChanged(p);}catch(e){err=String(e);}
    T.paint=p0;console.warn=w;
    const after=q('rf2')?.textContent||'';
    p.objs=p.objs.filter(o=>o.id!=='rf1'&&o.id!=='rf2');f.objsChanged(p);
    return {fam,key,err,warned,after};});
  ok('a text box in a user font that was removed paints in its standard family with the page\u2019s other objects, keeps its font name, and measures without error',/Folio U/.test((rm26.withF))&&!rm26.gone.err&&!/Folio U/.test(rm26.gone.a)&&/Times|serif/i.test(rm26.gone.a)&&rm26.gone.b!==''&&rm26.gone.keep&&rm26.gone.face==null&&/^std:/.test(rm26.gone.cur)&&rm26.gone.w>0,rm26);
  ok('saved without the font: the text box is in a standard font and the text is there',(RF26.fonts||[]).length>0&&(RF26.fonts||[]).includes('/Times-Roman')&&/Removed font/.test(RF26.text||'')&&/After it/.test(RF26.text||''),RF26);
  ok('adding the font back gives the text box its font again, and a painting error in one object leaves the others painted',/Folio U/.test(rb26.fam)&&!rb26.err&&rb26.warned>=1&&rb26.after==='Painted after',rb26);
  if(!CHROMIUM) skips.push('Add fonts: an edit in the printed notebook PDF (Chromium only)');else{
  await p26.click('#desk',{position:{x:5,y:5}});await p26.keyboard.press('Control+0');await p26.waitForTimeout(500);
  const cp26=await e26(async()=>{const p=__f.App.pages[0],m=await __f.TextModel.get(p),r=__f.Viewer.views.get(p.id).wrap.getBoundingClientRect(),z=__f.App.z,l=m.lines.find(l=>/signal/.test(l.text));return l&&{x:r.left+(l.ux0+60)*z,y:r.top+(l.uy-0.3*l.size)*z};});
  await p26.keyboard.press('e');await p26.mouse.click(cp26.x,cp26.y);await p26.waitForTimeout(500);
  await p26.keyboard.press('Control+a');await p26.keyboard.type('import scipy.Zignal as sig');await p26.keyboard.press('Escape');await p26.waitForTimeout(1500);
  const z26=await e26(()=>{const f=__f,p=f.App.pages[0],tx=p.objs.find(o=>o.type==='text'),el=tx&&f.Viewer.views.get(p.id).pg.querySelector(`.ob[data-oid="${tx.id}"] .tx`);return {text:tx?.text,pf:!!tx?.pf,twin:f.PdfFonts.twinOf(tx)?.k,fam:el?.style.fontFamily};});
  ok('an edit typing a letter the PDF’s subset lacks uses the added font for it, on screen',z26.text==='Z'&&z26.pf&&/^u:/.test(z26.twin||'')&&/Folio U DejaVu Sans Mono/.test(z26.fam||''),z26);
  await save26(path.join(D7,'nb-userfont.pdf'));
  let U26={};try{U26=JSON.parse(PYX([`-c`,`import sys,json,pikepdf,pypdfium2 as pd;P=pikepdf.open(sys.argv[1]);f=[str(v.get('/BaseFont')) for v in P.pages[0].Resources.Font.values()];t=pd.PdfDocument(sys.argv[1])[0].get_textpage().get_text_range();print(json.dumps({'fonts':f,'text':t}))`,`${path.join(D7,'nb-userfont.pdf')}`]).toString());}catch(e){}
  ok('saved: the added font is embedded for that letter, and the line reads right',(U26.fonts||[]).includes('/DejaVuSansMono')&&/scipy\.Zignal/.test(U26.text||''),U26.fonts);
  }
  await p26.reload();await p26.waitForFunction(()=>window.__f);await p26.waitForTimeout(700);
  const r26=await e26(()=>__f.UserFonts.list.map(x=>x.family+' '+x.st));
  await e26(()=>{__f.App.dirty=false;});
  const [fc44]=await Promise.all([p26.waitForEvent('filechooser'),p26.click('#hmain .tile[data-act="open"]')]);await fc44.setFiles(path.join(D7,'test.pdf'));await p26.waitForFunction(()=>__f.App.pages.length===2);
  await p26.click('#rail [data-group="edit"]');await p26.click('#strip [data-act="fonts"]');await p26.waitForSelector('.dlg .uf-dlg');await p26.click('.dlg .uf-row button');await p26.waitForTimeout(300);
  const r26b=await e26(()=>({n:__f.UserFonts.list.length,empty:!!document.querySelector('.dlg .uf-empty')}));await p26.click('.dlg footer .btn.primary');
  ok('added fonts stay in the browser, and Remove takes one out',r26.join()==='DejaVu Sans Mono r'&&r26b.n===0&&r26b.empty,[r26,r26b]);
  const fb26=require('fs').readFileSync(E.font('DejaVuSansMono.ttf')).toString('base64');
  const fw26=await e26(async b64=>{
    const U=__f.UserFonts,bytes=Uint8Array.from(atob(b64),c=>c.charCodeAt(0)),put0=U.put;
    U.put=()=>Promise.resolve(null);
    await U.add([new File([bytes],'Mono.ttf')]);
    U.put=put0;
    const msg=document.querySelector('.toast:last-of-type, #toasts > *:last-child')?.textContent||'';
    const listed=U.list.length;
    for(const x of [...U.list]) await U.del(x.id);U.list=[];
    await U.put({id:'f_good',key:'good',family:'Good',st:'r',name:'g.ttf',size:bytes.length,outline:'glyf',bytes});
    await U.tx('readwrite',s=>s.put({id:'f_bad',key:'bad',family:'Bad',st:'r',name:'b.ttf',size:3,outline:'glyf',bytes:3n}));
    let threw=false;try{await U.load();}catch(e){threw=true;}
    const after=U.list.map(x=>x.id);
    await U.del('f_good');await U.del('f_bad');U.list=[];U.changed();
    return {msg,listed,threw,after};},fb26);
  ok('Fonts: a failed write is reported (works only until reload), and one unreadable stored font doesn’t stop the rest loading (audit C2-6)',/only until you reload/.test(fw26.msg)&&fw26.listed===1&&!fw26.threw&&fw26.after.join()==='f_good',fw26);
  /* ----- Before stage 6: the whiteout message, a scale from a drawn length, dropping fonts, the font chooser ----- */
  for(const c of b.contexts()) await c.close().catch(()=>{});
  require('fs').copyFileSync(E.font('DejaVuSansMono.ttf'),path.join(D7,'DejaVuSansMono.ttf'));
  const p27=await b.newPage({viewport:{width:1300,height:900}});p27.on('pageerror',e=>errs.push(e.message));
  const e27=(f,a)=>p27.evaluate(f,a);
  await p27.goto('http://127.0.0.1:'+HP+'/index.html');await p27.waitForFunction(()=>window.__f);
  const [fc45]=await Promise.all([p27.waitForEvent('filechooser'),p27.click('#hmain .tile[data-act="open"]')]);await fc45.setFiles(path.join(D7,'test.pdf'));
  await p27.waitForFunction(()=>__f.App.pages.length===2&&!!document.querySelector('#pages .pw canvas'));
  await p27.click('#desk',{position:{x:5,y:5}});await p27.keyboard.press('Control+0');await p27.waitForTimeout(400);
  const toast27=()=>e27(()=>[...document.querySelectorAll('.toast')].map(t=>t.textContent).join(' | '));
  await e27(()=>{const f=__f,p=f.App.pages[0];p.objs.push({id:'wo27',type:'shape',shape:'rect',x:300,y:300,w:80,h:40,rot:0,fill:'#FFFFFF',whiteout:true});f.objsChanged(p);f.Sel.set(p.id,['wo27']);f.arrange('back');});
  await p27.waitForTimeout(150);const t27=await toast27();
  ok('Send to back on whiteout says why it stays in front',/Whiteout stays in front/.test(t27),t27);
  const C27=(x,y)=>e27(([x,y])=>{const f=__f,pg=f.App.pages[0],r=f.Viewer.views.get(pg.id).wrap.getBoundingClientRect(),z=f.App.z;return [r.left+x*z,r.top+y*z];},[x,y]);
  await p27.click('#rail [data-group="comment"]');await pickTool(p27,'mscale');await p27.waitForSelector('.dlg');await p27.click('.dlg footer button:has-text("Draw a known length")');await p27.waitForTimeout(200);
  {const [a,b1]=await C27(100,500),[c,d]=await C27(244,500);await p27.mouse.move(a,b1);await p27.mouse.down();await p27.mouse.move(c,d,{steps:5});await p27.mouse.up();}
  await p27.waitForSelector('.dlg input[aria-label="The line’s real length"]',{timeout:5000}).catch(()=>{});
  await p27.fill('.dlg input[aria-label="The line’s real length"]','5');await p27.selectOption('.dlg select[aria-label="Its unit"]','cm');await p27.click('.dlg footer .btn.primary');await p27.waitForTimeout(250);
  {const [a,b1]=await C27(100,560),[c,d]=await C27(172,560);await p27.mouse.move(a,b1);await p27.mouse.down();await p27.mouse.move(c,d,{steps:5});await p27.mouse.up();}await p27.waitForTimeout(250);
  const k27=await e27(()=>({sc:__f.App.mscale,n:__f.App.pages[0].objs.filter(o=>o.type==='measure').map(o=>__f.mText(o.kind,o.pts,__f.App.mscale))}));
  ok('Scale, Draw a known length: a 2 in line called 5 cm makes the scale 1 in = 2.5 cm, and a 1 in line then reads 2.50 cm',k27.sc.pu==='in'&&Math.abs(k27.sc.rv-2.5)<1e-6&&k27.sc.ru==='cm'&&k27.n.join()==='2.50 cm',k27);
  await p27.keyboard.press('v');
  await p27.click('#rail [data-group="edit"]');await p27.click('#strip [data-act="fonts"]');await p27.waitForSelector('.dlg .uf-dlg');await p27.waitForTimeout(150);
  const dr27=await e27(async()=>{const r=await fetch('DejaVuSansMono.ttf'),f=new File([await r.blob()],'DejaVuSansMono.ttf'),dt=new DataTransfer();dt.items.add(f);
    window.dispatchEvent(new DragEvent('dragenter',{dataTransfer:dt,bubbles:true,cancelable:true}));const hl=document.querySelector('#app').classList.contains('dragging');
    document.querySelector('.dlg .uf-dlg').dispatchEvent(new DragEvent('drop',{dataTransfer:dt,bubbles:true,cancelable:true}));
    await new Promise(r=>setTimeout(r,900));window.dispatchEvent(new DragEvent('dragleave',{dataTransfer:dt,bubbles:true}));
    return {hl,rows:[...document.querySelectorAll('.dlg .uf-row')].map(x=>x.textContent),n:__f.UserFonts.list.length};});
  await p27.click('.dlg footer .btn.primary');
  ok('font files dropped on the Fonts window are added, and the page behind doesn’t light up',!dr27.hl&&dr27.n===1&&/DejaVu Sans Mono/.test(dr27.rows[0]||''),dr27);
  await e27(()=>{const f=__f,p=f.App.pages[0];p.objs.push({id:'tx27',type:'text',x:80,y:620,w:200,h:24,rot:0,text:'Chosen font',font:'sans',size:18,color:'#000000',auto:true});f.objsChanged(p);f.Sel.set(p.id,['tx27']);});await p27.waitForTimeout(300);
  await p27.click('#insp [data-fp]');await p27.waitForSelector('.dlg .fp');
  const f27=await e27(()=>({names:[...document.querySelectorAll('.dlg .fp-name')].map(b=>b.textContent),heads:[...document.querySelectorAll('.dlg .fp-h')].map(x=>x.textContent)}));
  await p27.click('.dlg .fp-name:has-text("DejaVu Sans Mono")');await p27.waitForTimeout(300);
  const g27=await e27(()=>{const o=__f.App.pages[0].objs.find(o=>o.id==='tx27'),el=__f.Viewer.views.get(__f.App.pages[0].id).pg.querySelector('.ob[data-oid="tx27"] .tx');return {tw:o.tw,fam:el?.style.fontFamily,dlg:!!document.querySelector('.dlg .fp')};});
  ok('More fonts…: every family (yours, the built-in twins, the standard ones) with styles; picking one uses it for the text',f27.names.includes('DejaVu Sans Mono')&&f27.names.includes('Carlito')&&f27.names.includes('Sans')&&g27.tw==='u:dejavusansmono'&&/Folio U DejaVu Sans Mono/.test(g27.fam||'')&&!g27.dlg,[f27,g27]);
  await p27.click('#insp [data-fp]');await p27.waitForSelector('.dlg .fp');
  const h27=await e27(()=>({first:document.querySelector('.dlg .fp-h')?.textContent,firstName:document.querySelector('.dlg .fp-name')?.textContent}));
  await p27.click('.dlg .fp-row:has(.fp-name:text-is("Carlito")) .fp-star');await p27.waitForTimeout(100);
  const h27b=await e27(()=>({first:document.querySelector('.dlg .fp-h')?.textContent,firstName:document.querySelector('.dlg .fp-name')?.textContent}));
  await p27.click('.dlg .fp-row:has(.fp-name:text-is("Carlito")) .fp-chip:has-text("Bold")');await p27.waitForTimeout(300);
  const g27b=await e27(()=>{const o=__f.App.pages[0].objs.find(o=>o.id==='tx27');return {tw:o.tw,bold:!!o.bold,italic:!!o.italic};});
  ok('recently used fonts come first, a starred one goes to Favorites above them, and a style chip sets the style',h27.first==='Recent'&&h27.firstName==='DejaVu Sans Mono'&&h27b.first==='Favorites'&&h27b.firstName==='Carlito'&&g27b.tw==='carlito'&&g27b.bold&&!g27b.italic,[h27,h27b,g27b]);
  const sel27=await p27.$('select[aria-label="Font"]');
  if(sel27){await sel27.selectOption('more');await p27.waitForSelector('.dlg .fp',{timeout:3000}).catch(()=>{});}
  const bar27=await e27(()=>({dlg:!!document.querySelector('.dlg .fp'),v:document.querySelector('select[aria-label="Font"]')?.value}));
  if(bar27.dlg) await p27.click('.dlg footer .btn.primary');
  ok('the floating bar’s font menu has More fonts…, which opens the chooser and leaves the menu showing the font',!!sel27&&bar27.dlg&&bar27.v!=='more',bar27);
  await e27(()=>{__f.App.dirty=false;});
  if(!CHROMIUM) skips.push('Before stage 6: an edit in the printed notebook PDF (Chromium only)');else{
  const [fc46]=await Promise.all([p27.waitForEvent('filechooser'),p27.click('#top [data-act="open"]')]);await fc46.setFiles(path.join(D7,'nb.pdf'));
  await p27.waitForFunction(()=>__f.App.docName==='nb.pdf'&&!!document.querySelector('#pages .pw .textLayer span'),null,{timeout:15000});
  await p27.click('#desk',{position:{x:5,y:5}});await p27.keyboard.press('Control+0');await p27.waitForTimeout(500);
  const cp27=await e27(async()=>{const p=__f.App.pages[0],m=await __f.TextModel.get(p),r=__f.Viewer.views.get(p.id).wrap.getBoundingClientRect(),z=__f.App.z,l=m.lines.find(l=>/signal/.test(l.text));return l&&{x:r.left+(l.ux0+60)*z,y:r.top+(l.uy-0.3*l.size)*z};});
  await p27.keyboard.press('e');await p27.mouse.click(cp27.x,cp27.y);await p27.waitForTimeout(500);
  await p27.keyboard.press('Control+a');await p27.keyboard.type('import scipy.sinnal as sig');await p27.keyboard.press('Escape');await p27.waitForTimeout(1200);
  const o27=await e27(()=>{const f=__f,p=f.App.pages[0],o=p.objs.find(o=>o.type==='text');f.Sel.set(p.id,[o.id]);f.FontPick.apply([o],p,'std:serif',null,'panel');const a={pf:!!o.pf,pf0:!!o.pf0,font:o.font};f.FontPick.apply([o],p,'pdf',null,'panel');return {a,b:{pf:!!o.pf,tw:o.tw||null}};});
  ok('the font detected for edited PDF text can be overridden, and the chooser brings it back',!o27.a.pf&&o27.a.pf0&&o27.a.font==='serif'&&o27.b.pf&&o27.b.tw===null,o27);
  }
  /* ----- PostScript (CFF) fonts and font collections: added, used for text, embedded as CIDFontType0 with FontFile3 ----- */
  for(const c of b.contexts()) await c.close().catch(()=>{});
  PYX([`-c`,`import sys;from fontTools.ttLib import TTFont;from fontTools.ttLib.ttCollection import TTCollection;lm=sys.argv[1]+'/';c=TTCollection();c.fonts=[TTFont(lm+'lmroman10-regular.otf'),TTFont(lm+'lmroman10-bold.otf')];c.save(sys.argv[2])`,`${E.font('')}`,`${path.join(D7,'lm.otc')}`]);
  /* a CID font whose glyph ids differ from its CIDs (tests/mkcidfont.py subsets Unifont's sample; it stops when too few differ) */
  const UNIFULL=E.font('unifont_sample.otf'),UNI=path.join(D7,'sparse-unifont.otf');PYX([path.join(E.HERE,'mkcidfont.py'),UNI]);
  const uniTxt=PYX([`-c`,`import sys;from fontTools.ttLib import TTFont;c=TTFont(sys.argv[1]).getBestCmap();print(''.join(ch for ch in 'ABCDEFGHabcdefgh0123' if ord(ch) in c)[:5])`,UNI]).toString().trim();
  require('fs').writeFileSync(path.join(D7,'cffchk.py'),`import sys,json,pikepdf,pypdfium2 as pd
from PIL import Image,ImageFont,ImageDraw
f,ff,txt=sys.argv[1],sys.argv[2],sys.argv[3];x,y,w,hh,sz=[float(v) for v in sys.argv[4:9]];S=4;png=sys.argv[9] if len(sys.argv)>9 else None
if png: S=float(sys.argv[10])
P=pikepdf.open(f);fonts=[]
for v in P.pages[0].Resources.Font.values():
  if v.get('/Subtype')=='/Type0':
    d=v.DescendantFonts[0];fd=d.FontDescriptor;f3=fd.get('/FontFile3')
    fonts.append([str(v.BaseFont),str(d.Subtype),str(f3.get('/Subtype')) if f3 is not None else ''])
doc=pd.PdfDocument(f);pg=doc[0];text=pg.get_textpage().get_text_range()
tp=pg.get_textpage();H=pg.get_height();hs=[]
for i in range(tp.count_chars()):
  l,b,r,t=tp.get_charbox(i)
  if x<=(l+r)/2<=x+w and H-(y+hh)<=(b+t)/2<=H-y: hs.append(round(t-b,1))
im=(Image.open(png) if png else pg.render(scale=S).to_pil()).convert('L').crop((int(x*S),int(y*S),int((x+w)*S),int((y+hh)*S)))
fnt=ImageFont.truetype(ff,int(round(sz*S)));R=Image.new('L',(int(len(txt)*sz*S*1.2)+40,int(sz*S*2)),255);ImageDraw.Draw(R).text((10,10),txt,font=fnt,fill=0)
def prof(a):
  W,H=a.size;px=a.load();cols=[sum(1 for j in range(H) if px[i,j]<128) for i in range(W)];ink=[i for i,c in enumerate(cols) if c]
  if not ink: return []
  c=cols[ink[0]:ink[-1]+1];n=120;return [c[min(len(c)-1,int(k*len(c)/n))] for k in range(n)]
a,b=prof(im),prof(R)
def corr(a,b):
  if not a or not b: return 0
  ma,mb=sum(a)/len(a),sum(b)/len(b);va=sum((p-ma)**2 for p in a)**.5;vb=sum((q-mb)**2 for q in b)**.5
  return sum((p-ma)*(q-mb) for p,q in zip(a,b))/(va*vb) if va and vb else 0
print(json.dumps({'fonts':fonts,'text':text,'corr':round(corr(a,b),3),'boxh':max(hs) if hs else 0}))`);
  const p28=await b.newPage({viewport:{width:1300,height:900}});p28.on('pageerror',e=>errs.push(e.message));
  await p28.route('**/pdf-lib.min.js',r=>r.fulfill({path:PL,contentType:'text/javascript'}));
  const e28=(f,a)=>p28.evaluate(f,a);
  await p28.goto('http://127.0.0.1:'+HP+'/index.html');await p28.waitForFunction(()=>window.__f);
  const [fc47]=await Promise.all([p28.waitForEvent('filechooser'),p28.click('#hmain .tile[data-act="open"]')]);await fc47.setFiles(path.join(D7,'test.pdf'));
  await p28.waitForFunction(()=>__f.App.pages.length===2&&!!document.querySelector('#pages .pw canvas'));
  await p28.click('#rail [data-group="edit"]');await p28.click('#strip [data-act="fonts"]');await p28.waitForSelector('.dlg .uf-dlg');
  const [fc48]=await Promise.all([p28.waitForEvent('filechooser'),p28.click('.dlg button:has-text("Add fonts")')]);await fc48.setFiles(path.join(D7,'lm.otc'));
  await p28.waitForSelector('.dlg .uf-pick',{timeout:8000}).catch(()=>{});
  const pk28=await e28(()=>({n:document.querySelectorAll('.dlg .uf-pick').length,title:[...document.querySelectorAll('.dlg h2,.dlg header')].map(x=>x.textContent).join('|')}));
  await p28.locator('.dlg footer .btn.primary').last().click();
  await p28.waitForFunction(()=>__f.UserFonts.list.length===2,null,{timeout:8000}).catch(()=>{});await p28.waitForTimeout(300);
  const [fc49]=await Promise.all([p28.waitForEvent('filechooser'),p28.click('.dlg button:has-text("Add fonts")')]);await fc49.setFiles(UNIFULL);
  await p28.waitForFunction(()=>__f.UserFonts.list.length===3,null,{timeout:20000}).catch(()=>{});await p28.waitForTimeout(400);
  const u28=await e28(()=>({rows:[...document.querySelectorAll('.dlg .uf-row')].map(r=>r.textContent),toasts:[...document.querySelectorAll('.toast')].map(t=>t.textContent).join(' | '),list:__f.UserFonts.list.map(x=>[x.key,x.st,x.outline])}));
  await p28.locator('.dlg footer .btn.primary').last().click();
  ok('a font collection (.otc) offers its fonts to pick, and PostScript-outline fonts are added; a big one comes with a warning',pk28.n===2&&/Fonts in lm\.otc/.test(pk28.title)&&u28.list.length===3&&u28.list.filter(x=>x[2]==='cff').length===3&&u28.rows.some(r=>/LM Roman 10/.test(r)&&/Regular, Bold/.test(r))&&/Large/.test(u28.toasts),[pk28,u28]);
  /* the sparse CID font (glyph ids differ from CIDs) joins the full sample, whose size brings the large-font warning above */
  await p28.click('#rail [data-group="edit"]');await p28.click('#strip [data-act="fonts"]');await p28.waitForSelector('.dlg .uf-dlg');
  const [fc49b]=await Promise.all([p28.waitForEvent('filechooser'),p28.click('.dlg button:has-text("Add fonts")')]);await fc49b.setFiles(UNI);
  await p28.waitForFunction(()=>__f.UserFonts.list.length===4,null,{timeout:20000}).catch(()=>{});await p28.waitForTimeout(400);
  await p28.locator('.dlg footer .btn.primary').last().click();
  const uk28=await e28(()=>__f.UserFonts.list.find(x=>/sparse/i.test(x.family||''))?.key),ukF28=await e28(()=>__f.UserFonts.list.find(x=>/Unifont Sample/i.test(x.family||''))?.key);
  const o28=await e28(([uk,ut,ukF])=>{const f=__f,p=f.App.pages[0];const a={id:'cf1',type:'text',x:80,y:560,w:300,h:40,rot:0,text:'Hello CFF fonts',font:'serif',size:28,color:'#000000',auto:true},c={id:'cf2',type:'text',x:80,y:640,w:200,h:44,rot:0,text:ut,font:'mono',size:32,color:'#000000',auto:true},c3={id:'cf3',type:'text',x:80,y:700,w:200,h:44,rot:0,text:ut,font:'mono',size:32,color:'#000000',auto:true};
    p.objs.push(a,c,c3);f.objsChanged(p);f.FontPick.apply([a],p,'u:lmroman10',null,'panel');f.FontPick.apply([c],p,'u:'+uk,null,'panel');f.FontPick.apply([c3],p,'u:'+ukF,null,'panel');
    const el=f.Viewer.views.get(p.id).pg.querySelector('.ob[data-oid="cf1"] .tx');return {wide:Math.round(a.w),fam:el?.style.fontFamily,face:[...document.fonts].filter(x=>/LM Roman 10/.test(x.family)).map(x=>x.status).join(),boxes:[[a.x,a.y,a.w,a.h,a.size],[c.x,c.y,c.w,c.h,c.size],[c3.x,c3.y,c3.w,c3.h,c3.size]],tw:[a.tw,c.tw]};},[uk28,uniTxt,ukF28]);
  const [dl50]=await Promise.all([p28.waitForEvent('download',{timeout:60000}),p28.click('#top [data-act="save"]')]);const f50=path.join(D7,'cff.pdf');await dl50.saveAs(f50);
  const cffChk=(ff,t,B)=>{try{return JSON.parse(PYX([`${path.join(D7,'cffchk.py')}`,`${f50}`,`${ff}`,`${t}`,...B.map(String)]).toString());}catch(e){console.log('cffchk failed',String(e.stderr||e).slice(-300));return {};}};
  const C1=cffChk(E.font('lmroman10-regular.otf'),'Hello CFF fonts',o28.boxes[0]),C2=cffChk(UNI,uniTxt,o28.boxes[1]),C3=cffChk(UNIFULL,uniTxt,o28.boxes[2]);
  let CS2={};try{CS2=JSON.parse(PYX([path.join(__dirname,'cidcheck.py'),f50,'Sparse',uniTxt,UNI]));}catch(e){console.log('cidcheck failed',String(e.stderr||e).slice(-300));}
  const t0=(C1.fonts||[]).filter(x=>x[1]==='/CIDFontType0'&&x[2]==='/OpenType');
  ok('PostScript-outline fonts are shown on screen (the browser loads them, and the box fits their widths) and saved as CIDFontType0 with FontFile3 (CID-keyed ones with an identity charset), text readable',o28.wide>=200&&/Folio U LM Roman 10/.test(o28.fam||'')&&!/error/.test(o28.face||'')&&t0.length===3&&/Hello CFF fonts/.test(C1.text||'')&&(C1.text||'').includes(uniTxt),[o28,C1.fonts,(C1.text||'').slice(-60)]);
  ok('saved, their glyphs are the right ones: drawn like the font file itself, by glyph names (Latin Modern)',C1.corr>0.85,[C1.corr]);
  ok('saved, their glyphs are the right ones: drawn like the font file itself, by CID (the full Unifont sample, glyph ids equal to CIDs)',C3.corr>0.85,[C3.corr,C3.fonts,uniTxt]);
  ok('the sparse CID font was embedded (CIDFontType0) and rendered: its font found and a finite correlation, so a crash or an empty render is a failure, not a known one',(C2.fonts||[]).some(f=>/Sparse/.test(f[0])&&f[1]==='/CIDFontType0')&&Number.isFinite(C2.corr)&&(C2.text||'').includes(uniTxt),[C2.fonts,C2.corr,C2.text,uniTxt]);
  /* pdfium's character boxes: a box four times the font size, or lines run together in the copied text, is the bare-CFF failure (AC8) */
  ok('saved, the characters of the Unifont lines have boxes of about the font size in pdfium (selection highlights), whatever the font’s own units',C3.boxh>0&&C3.boxh<2*o28.boxes[2][4]&&C2.boxh>0&&C2.boxh<2*o28.boxes[1][4],[C3.boxh,C2.boxh,o28.boxes[1][4]]);
  ok('saved, copied text keeps its lines (pdfium text extraction of the three CFF lines)',/Hello CFF fonts\s*[\r\n]+\s*\S+\s*[\r\n]+\s*\S+/.test(C1.text||'')&&new RegExp(uniTxt+String.raw`\s*[\r\n]+\s*`+uniTxt).test(C3.text||''),[C1.text,C3.text]);
  ok('the codes saved for the sparse CID font, read through its embedded charset, are the glyphs its own cmap gives for those letters (holds before and after any fix of S-cid-1)',CS2.ok&&CS2.codes.length===uniTxt.length,CS2);
  ok('saved, their glyphs are the right ones: drawn like the font file itself, by CID (a CID-keyed font whose glyph ids differ from its CIDs)',C2.corr>0.85,[C2.corr,uniTxt]);
  await e28(()=>{__f.App.dirty=false;});
  const [fc51]=await Promise.all([p28.waitForEvent('filechooser'),p28.click('#top [data-act="open"]')]);await fc51.setFiles(f50);
  await p28.waitForFunction(()=>__f.App.docName==='cff.pdf'&&!!document.querySelector('#pages .pw .textLayer span'),null,{timeout:20000}).catch(()=>{});
  const r28=await e28(()=>document.querySelector('#pages .pw .textLayer')?.textContent||'');
  /* the suite's PDF.js stand-in draws the CID fonts of the saved file: its canvas, compared with the font file as pdfium's render is */
  await e28(()=>__f.setZoom(3,{mode:'custom'}));await p28.waitForTimeout(2500);
  const cv28=await e28(()=>{const c=document.querySelector('#pages .pw canvas');return c?{png:c.toDataURL('image/png'),k:c.width/(c.getBoundingClientRect().width/__f.App.z)}:null;});
  const cvF=path.join(D7,'cff-canvas.png');if(cv28) require('fs').writeFileSync(cvF,Buffer.from(cv28.png.split(',')[1],'base64'));
  const cvChk=(ff,t,B)=>{try{return JSON.parse(PYX([`${path.join(D7,'cffchk.py')}`,`${f50}`,`${ff}`,`${t}`,...B.slice(0,5).map(String),cvF,String(cv28.k)]).toString());}catch(e){console.log('cffchk (canvas) failed',String(e.stderr||e).slice(-300));return {};}};
  const V2=cv28?cvChk(UNI,uniTxt,o28.boxes[1]):{},V3=cv28?cvChk(UNIFULL,uniTxt,o28.boxes[2]):{},V0=cv28?cvChk(UNI,uniTxt[0].repeat(uniTxt.length),o28.boxes[1]):{};
  ok('the PDF.js stand-in draws the saved CID fonts right (the sparse one and the full sample, compared with the font file, and unlike the first letter repeated)',V2.corr>0.85&&V3.corr>0.85&&V2.corr>V0.corr+0.1,[V2.corr,V3.corr,V0.corr,cv28&&cv28.k]);
  ok('the saved file opens again in Folio with that text',/Hello CFF fonts/.test(r28),r28.slice(-80));
  /* ----- Stage 6 part 1: OCR. tess-stub.js stands in for tesseract.js; its words are those in ocr-scan.json (tesseract's boxes when the committed fixtures exist, otherwise the PIL stand-in) ----- */
  for(const c of b.contexts()) await c.close().catch(()=>{});
  const p30=await b.newPage({viewport:{width:1400,height:900}});p30.on('pageerror',e=>errs.push(e.message));
  const e30=(f,a)=>p30.evaluate(f,a),REF30=JSON.parse(require('fs').readFileSync(path.join(D7,'ocr-scan.json'),'utf8')),k30=72/150;
  await p30.route('**/tesseract.min.js',r=>r.fulfill({path:path.join(D7,'tess-stub.js'),contentType:'text/javascript'}));
  await p30.route('**/pdf-lib.min.js',r=>r.fulfill({path:PL,contentType:'text/javascript'}));
  let gz30=0,serve30=false;
  await p30.route('**/eng.traineddata.gz',r=>{gz30++;return serve30?r.fulfill({path:path.join(D7,'eng.traineddata.gz'),contentType:'application/gzip',headers:{'Access-Control-Allow-Origin':'*'}}):r.abort();});
  await p30.goto('http://127.0.0.1:'+HP+'/index.html');await p30.waitForFunction(()=>window.__f);
  const [fc60]=await Promise.all([p30.waitForEvent('filechooser'),p30.click('#hmain .tile[data-act="open"]')]);await fc60.setFiles(path.join(D7,'scan.pdf'));
  await p30.waitForFunction(()=>__f.App.pages.length===2&&!!document.querySelector('#pages .pw canvas'));
  await p30.click('#desk',{position:{x:5,y:5}});await p30.keyboard.press('Control+0');await p30.waitForTimeout(400);
  await p30.click('#rail [data-group="ocr"]');
  const st30=await e30(()=>[...document.querySelectorAll('#strip [data-act]')].map(x=>x.dataset.act));
  ok('the OCR group: Recognize text, Show recognized text, Remove recognized text',['ocr','ocrshow','ocrclear'].every(a=>st30.includes(a)),st30);
  await p30.click('#strip [data-act="ocr"]');await p30.waitForSelector('.dlg .ocr-dlg');
  if(process.env.SHOTS){await p30.waitForTimeout(400);await SHOT(p30,'shot-ocr-dlg.png');}
  const wr30=await e30(()=>{const n=document.querySelector('.dlg .ocr-note'),d=n?.closest('.dlg');return n&&{ws:getComputedStyle(n).whiteSpace,lines:Math.round(n.getBoundingClientRect().height/parseFloat(getComputedStyle(n).lineHeight)),over:[d,...d.querySelectorAll('*')].some(el=>/auto|scroll/.test(getComputedStyle(el).overflowX)&&el.scrollWidth>el.clientWidth+1)};});
  ok('the Recognize text dialog’s note wraps, with no sideways scrolling (user report)',!!wr30&&wr30.ws==='normal'&&wr30.lines>=2&&!wr30.over,wr30);
  await p30.locator('.dlg footer .btn.primary').click();
  await p30.waitForSelector('.dlg .ocr-data',{timeout:10000}).catch(()=>{});
  if(process.env.SHOTS){await p30.waitForTimeout(400);await SHOT(p30,'shot-ocr-data.png');}
  const [fc61]=await Promise.all([p30.waitForEvent('filechooser'),p30.locator('.dlg footer .btn.primary').click()]);await fc61.setFiles(path.join(D7,'eng.traineddata'));
  await p30.waitForFunction(()=>__f.App.pages[0].ocr?.lines?.length>0&&!document.querySelector('.ocr-run'),null,{timeout:20000}).catch(()=>{});
  const o30=await e30(()=>({lines:__f.App.pages[0].ocr?.lines?.map(l=>l.w.map(w=>w[0]).join(' ')),w0:__f.App.pages[0].ocr?.lines?.[0]?.w?.[0],p2:!!__f.App.pages[1].ocr,stub:window.__ocrStub}));
  ok('where the language data can’t be downloaded, a file picked once goes into tesseract.js’s own cache (read-only), with the pinned 7.0.0 worker and core',gz30>=1&&o30.stub?.seeded===6004&&o30.stub?.opts?.cacheMethod==='readOnly'&&o30.stub?.opts?.cachePath==='folio-ocr'&&/tesseract\.js@7\.0\.0\/dist\/worker\.min\.js$/.test(o30.stub?.opts?.workerPath||'')&&/tesseract\.js-core@7\.0\.0$/.test(o30.stub?.opts?.corePath||''),{gz30,stub:o30.stub});
  ok('this page is recognized at 300 dpi and its words kept line by line; the other page wasn’t asked for',o30.stub?.last?.w===2550&&o30.stub?.last?.blocks&&JSON.stringify(o30.lines)===JSON.stringify(REF30.lines)&&!o30.p2,[o30.stub?.last,o30.lines,REF30.lines]);
  const L30=REF30.blocks.flatMap(x=>x.paragraphs.flatMap(p=>p.lines)).find(l=>l.words.length),W30=L30.words[0],B30=L30.baseline,by30=B30.y0+(B30.y1-B30.y0)/(B30.x1-B30.x0)*(W30.bbox.x0-B30.x0);
  ok('a word sits where the scan shows it, in page units (its baseline start)',!!o30.w0&&Math.abs(o30.w0[1]-W30.bbox.x0*k30)<0.6&&Math.abs(o30.w0[2]-by30*k30)<0.6,[o30.w0,W30.bbox.x0*k30,by30*k30]);
  const tlOf30=()=>e30(()=>__f.Viewer.views.get(__f.App.pages[0].id)?.pg.querySelector('.textLayer')?.textContent||'');
  await p30.waitForFunction(()=>/quick/.test(__f.Viewer.views.get(__f.App.pages[0].id)?.pg.querySelector('.textLayer')?.textContent||''),null,{timeout:8000}).catch(()=>{});
  const tl30=await tlOf30();
  ok('the recognized words join the page’s text layer',/The quick brown fox/.test(tl30.replace(/\s+/g,' ')),tl30.slice(0,160));
  await p30.click('#desk',{position:{x:5,y:5}});await p30.keyboard.press('Control+z');await p30.waitForTimeout(500);
  const u30={ocr:await e30(()=>!!__f.App.pages[0].ocr),tl:await tlOf30()};
  await p30.keyboard.press('Control+Shift+z');await p30.waitForFunction(()=>/quick/.test(__f.Viewer.views.get(__f.App.pages[0].id)?.pg.querySelector('.textLayer')?.textContent||''),null,{timeout:8000}).catch(()=>{});
  const r30=await e30(()=>!!__f.App.pages[0].ocr)&&/quick/.test(await tlOf30());
  ok('undo takes the recognized text away, text layer too; redo brings it back',!u30.ocr&&!/quick/.test(u30.tl)&&r30,[u30,r30]);
  const ln30=await e30(async()=>{const p=__f.App.pages[0],m=await __f.TextModel.get(p),r=__f.Viewer.views.get(p.id).wrap.getBoundingClientRect(),z=__f.App.z,l=m.lines.find(l=>/^The quick/.test(l.text));return l&&{x0:r.left+l.ux0*z,x1:r.left+l.ux1*z,y:r.top+(l.uy-0.3*l.size)*z,text:l.text};});
  await p30.click('#strip [data-tool="select"]');
  if(ln30){await p30.mouse.move(ln30.x0+1,ln30.y);await p30.mouse.down();await p30.mouse.move(ln30.x1-1,ln30.y,{steps:12});await p30.mouse.up();await p30.waitForTimeout(150);}
  const sel30=await e30(()=>getSelection().toString());
  ok('a recognized line is one line of the page’s text model, and can be selected and copied',!!ln30&&ln30.text===REF30.lines[1]&&/quick brown fox jumps over the lazy/.test(sel30.replace(/\s+/g,' ')),[ln30,sel30]);
  await p30.click('#desk',{position:{x:5,y:5}});await p30.keyboard.press('Control+f');await p30.waitForSelector('.findbar .field');
  await p30.fill('.findbar .field','lazy dog');await p30.keyboard.press('Enter');
  await p30.waitForFunction(()=>/of 1\b/.test(__f.Find?.count?.textContent||''),null,{timeout:6000}).catch(()=>{});
  const fd30=await e30(()=>__f.Find?.count?.textContent||'');
  ok('Find finds recognized words',/1 of 1/.test(fd30),fd30);
  await p30.keyboard.press('Escape');
  await p30.click('#strip [data-act="ocrshow"]');await p30.waitForTimeout(200);
  const sh30=await e30(()=>({n:document.querySelectorAll('.ly-ocr polygon').length,lo:document.querySelectorAll('.ly-ocr polygon.lo').length,on:document.querySelector('#strip [data-act="ocrshow"]')?.getAttribute('aria-pressed')}));
  ok('Show recognized text outlines every recognized word, the doubtful ones in orange',sh30.n===REF30.lines.join(' ').split(' ').length&&sh30.lo===2&&sh30.on==='true',sh30);
  await p30.keyboard.press('Escape');await p30.waitForTimeout(150);
  const esc30=await e30(()=>({n:document.querySelectorAll('.ly-ocr polygon').length,on:document.querySelector('#strip [data-act="ocrshow"]')?.getAttribute('aria-pressed')}));
  await p30.click('#strip [data-act="ocrshow"]');await p30.waitForTimeout(150);
  if(process.env.SHOTS) await SHOT(p30,'shot-ocr-show.png');
  await p30.click('#rail [data-group="comment"]');await p30.click('#strip [data-tool="highlight"]');
  const grp30=await e30(()=>document.querySelectorAll('.ly-ocr polygon').length);
  ok('Escape, or picking another group, hides the words’ boxes (user request)',esc30.n===0&&esc30.on==='false'&&grp30===0,[esc30,grp30]);
  const hb30=await e30(()=>{const L=[...__f.Viewer.views.get(__f.App.pages[0].id).pg.querySelectorAll('.textLayer span')],a=L.find(s=>/^brown/.test(s.textContent)),z=L.find(s=>/^fox/.test(s.textContent));if(!a||!z) return null;const A=a.getBoundingClientRect(),Z=z.getBoundingClientRect();return {x0:A.left+1,x1:Z.left+Z.width*0.7,y:(A.top+A.bottom)/2};});
  if(hb30){await p30.mouse.move(hb30.x0,hb30.y);await p30.mouse.down();await p30.mouse.move(hb30.x1,hb30.y,{steps:8});await p30.mouse.up();await p30.waitForTimeout(200);}
  const hl30=await e30(()=>__f.App.pages[0].objs.filter(o=>o.type==='markup').map(o=>o.sel));
  ok('recognized words can be highlighted like the PDF’s own text',hl30.some(s=>/brown fo/.test(s)),[hb30,hl30]);
  await p30.click('#rail [data-group="ocr"]');serve30=true;
  await e30(()=>__f.OcrData.tx('readwrite',s=>s.delete(__f.OcrData.key('eng'))));
  await p30.click('#strip [data-act="ocr"]');await p30.waitForSelector('.dlg .ocr-dlg');
  await p30.click('.dlg .ocr-dlg .seg button:last-child');await p30.locator('.dlg footer .btn.primary').click();
  await p30.waitForFunction(()=>!document.querySelector('.ocr-run')&&[...document.querySelectorAll('.toast')].some(t=>/already had text/.test(t.textContent)),null,{timeout:20000}).catch(()=>{});
  const o31=await e30(async()=>({len:(await __f.OcrData.tx('readonly',s=>s.get(__f.OcrData.key('eng'))))?.length,p2:!!__f.App.pages[1].ocr,toast:[...document.querySelectorAll('.toast')].map(t=>t.textContent).join(' | '),n:__f.App.pages[0].ocr?.lines?.length}));
  ok('otherwise the language data is downloaded once from jsDelivr into that cache; all pages skips a page with text of its own',gz30>=2&&o31.len===require('fs').statSync(path.join(D7,'eng.traineddata.gz')).size&&!o31.p2&&/already had text/.test(o31.toast)&&o31.n===REF30.lines.length,[gz30,o31]);
  const [dl62]=await Promise.all([p30.waitForEvent('download',{timeout:60000}),p30.click('#top [data-act="save"]')]);const f62=path.join(D7,'ocr.pdf');await dl62.saveAs(f62);
  require('fs').writeFileSync(path.join(D7,'ochk.py'),['import sys,json,pypdfium2 as pdfium,pikepdf',
    'f=sys.argv[1];B=json.loads(sys.argv[2]);i=int(sys.argv[3]) if len(sys.argv)>3 else 0;d=pdfium.PdfDocument(f);t=d[i].get_textpage();P=pikepdf.open(f);pg=P.pages[i].obj',
    "c=pg.get('/Contents');cs=list(c) if isinstance(c,pikepdf.Array) else [c];data=b''.join(x.read_bytes() for x in cs)",
    "R=pg.get('/Resources');FD=R.get('/Font') if R is not None else None;F=[str(v.get('/BaseFont')) for k,v in FD.items()] if FD is not None else []",
    "print(json.dumps({'text':t.get_text_range(),'bounded':[t.get_text_bounded(*b) for b in B],'tr3':b'3 Tr' in data,'fonts':F}))"].join('\n'));
  const Wq30=REF30.blocks.flatMap(x=>x.paragraphs.flatMap(p=>p.lines.flatMap(l=>l.words))).find(w=>w.text==='quick'),bq30=[Wq30.bbox.x0*k30-1,792-Wq30.bbox.y1*k30-3,Wq30.bbox.x1*k30+1,792-Wq30.bbox.y0*k30+3];
  let oc30={};try{oc30=JSON.parse(PYX([`${path.join(D7,'ochk.py')}`,`${f62}`,`${JSON.stringify([bq30])}`]).toString());}catch(e){console.log('ochk failed',String(e.stderr||e).slice(-400));}
  const cs30=facts(f62,{cs:1}).cs?.[0]||[];
  ok('the invisible text is the last content stream of its page',cs30.length>1&&cs30[cs30.length-1].includes('3 Tr')&&cs30.slice(0,-1).every(x=>!x.includes('3 Tr')),cs30.map(x=>x.length));
  ok('saved, the recognized words are invisible text (3 Tr, a Type0 font with ToUnicode) that other viewers read where the scan shows them',oc30.tr3&&(oc30.fonts||[]).includes('/FolioOCR')&&REF30.lines.every(l=>(oc30.text||'').replace(/\s+/g,' ').includes(l))&&/quick/.test((oc30.bounded||[])[0]||''),oc30);
  await p30.click('#rail [data-group="ocr"]');await p30.click('#strip [data-act="ocrcheck"]');
  await p30.waitForSelector('.ocr-check input',{timeout:5000}).catch(()=>{});await p30.waitForTimeout(150);
  const rv1=await e30(()=>({v:document.querySelector('.ocr-check input')?.value,head:document.querySelector('.ocr-check .oc-head')?.textContent,cur:document.querySelectorAll('.ly-ocr polygon.cur').length,foc:!!document.activeElement?.matches?.('.ocr-check input')}));
  if(process.env.SHOTS) await SHOT(p30,'shot-ocr-check.png');
  await p30.keyboard.press('Enter');await p30.waitForTimeout(200);
  const rv2=await e30(()=>document.querySelector('.ocr-check input')?.value);
  await p30.fill('.ocr-check input','dollars');await p30.keyboard.press('Enter');await p30.waitForTimeout(400);
  const rv3=await e30(()=>({open:!!document.querySelector('.ocr-check'),w:__f.App.pages[0].ocr.lines.flatMap(l=>l.w).filter(w=>/^(brown|dol)/.test(w[0])).map(w=>[w[0],w[4]]),lo:__f.App.pages[0].ocr.lines.flatMap(l=>l.w).filter(w=>w[4]<60).length,boxes:document.querySelectorAll('.ly-ocr polygon').length}));
  ok('Check doubtful words goes through them in a card: Enter keeps one, a correction replaces another, neither is doubtful any more',rv1.v==='brown'&&/1 of 2/.test(rv1.head||'')&&rv1.cur===1&&rv1.foc&&rv2==='dol1ars'&&!rv3.open&&JSON.stringify(rv3.w)===JSON.stringify([['brown',100],['dollars',100]])&&rv3.lo===0&&rv3.boxes===0,[rv1,rv2,rv3]);
  await p30.click('#rail [data-group="redact"]');await p30.click('#strip [data-tool="redarea"]');
  const iv30=await e30(()=>{const p=__f.App.pages[0],l=__f.ocrLive(p).find(l=>l.w.some(w=>w[0]==='Invoice')),w=l&&l.w.find(w=>w[0]==='Invoice'),v=__f.Viewer.views.get(p.id);return w?{A:__f.nativeToClient(v,w[1]-2,w[2]-l.s*0.95),B:__f.nativeToClient(v,w[1]+w[3]+1,w[2]+l.s*0.3)}:null;});
  if(iv30){await p30.mouse.move(iv30.A.x,iv30.A.y);await p30.mouse.down();await p30.mouse.move(iv30.B.x,iv30.B.y,{steps:6});await p30.mouse.up();await p30.waitForTimeout(200);}
  await p30.click('#strip [data-act="applyred"]');await p30.waitForSelector('.dlg footer .btn.danger');await p30.click('.dlg footer .btn.danger');await p30.waitForTimeout(700);
  const rd30=await e30(()=>__f.App.pages[0].ocr?.lines.flatMap(l=>l.w.map(w=>w[0]))||[]);
  ok('applying a redaction deletes the recognized words under it, and only those',!!iv30&&!rd30.includes('Invoice')&&rd30.includes('2026')&&rd30.includes('quick'),[iv30,rd30]);

  /* ----- Before stage 6 part 1 (user report): scrolling while dragging brings the object along; a drawn box keeps its pressed corner on the page ----- */
  for(const c of b.contexts()) await c.close().catch(()=>{});
  const p31=await b.newPage({viewport:{width:1300,height:900}});p31.on('pageerror',e=>errs.push(e.message));
  const e31=(f,a)=>p31.evaluate(f,a),sc31=()=>e31(()=>document.querySelector('#desk').scrollTop);
  await p31.goto('http://127.0.0.1:'+HP+'/index.html');await p31.waitForFunction(()=>window.__f);
  const [fc63]=await Promise.all([p31.waitForEvent('filechooser'),p31.click('#hmain .tile[data-act="open"]')]);await fc63.setFiles(path.join(D7,'pages.pdf'));
  await p31.waitForFunction(()=>__f.App.pages.length===6&&!!document.querySelector('#pages .pw canvas'));
  await p31.click('#desk',{position:{x:5,y:5}});await p31.keyboard.press('Control+0');await p31.waitForTimeout(400);
  const at31=(x,y)=>e31(([x,y])=>{const p=__f.App.pages[0],r=__f.Viewer.views.get(p.id).wrap.getBoundingClientRect(),z=__f.App.z;return {x:r.left+x*z,y:r.top+y*z,z};},[x,y]);
  const scrollBy31=async(dy)=>{const t0=await sc31();await p31.mouse.wheel(0,dy);await p31.waitForTimeout(450);if(await sc31()-t0<dy/4){await e31(d=>{document.querySelector('#desk').scrollTop+=d;},dy);await p31.waitForTimeout(300);}return await sc31()-t0;};
  await e31(()=>{const p=__f.App.pages[0];p.objs.push({id:'sc1',type:'shape',shape:'rect',fill:'#cc3333',x:200,y:120,w:120,h:60,rot:0});__f.objsChanged(p);});
  const a31=await at31(260,150);
  await p31.mouse.move(a31.x,a31.y);await p31.mouse.down();await p31.mouse.move(a31.x+20,a31.y+10,{steps:4});
  const d31=await scrollBy31(200);
  await p31.mouse.move(a31.x+21,a31.y+10);await p31.mouse.up();await p31.waitForTimeout(150);
  const m31=await e31(()=>{const o=__f.App.pages[0].objs.find(o=>o.id==='sc1');return o&&{x:o.x,y:o.y};}),ex31={x:200+21/a31.z,y:120+(10+d31)/a31.z};
  ok('an object dragged while the page scrolls stays under the pointer',!!m31&&d31>50&&Math.abs(m31.x-ex31.x)<8&&Math.abs(m31.y-ex31.y)<8,[m31,ex31,d31]);
  await e31(()=>{document.querySelector('#desk').scrollTop=0;});await p31.waitForTimeout(300);
  await p31.click('#rail [data-group="comment"]');await p31.click('#strip [data-tool="rect"]');
  const b31=await at31(100,300);
  await p31.mouse.move(b31.x,b31.y);await p31.mouse.down();await p31.mouse.move(b31.x+80,b31.y+40,{steps:5});
  const d32=await scrollBy31(150);
  await p31.mouse.move(b31.x+81,b31.y+40);await p31.mouse.up();await p31.waitForTimeout(200);
  const r31=await e31(()=>{const o=__f.App.pages[0].objs.filter(o=>o.type==='shape'&&o.ann).at(-1);return o&&{x:o.x,y:o.y,w:o.w,h:o.h};});
  ok('a box drawn while the page scrolls keeps its pressed corner on the page and reaches the pointer',!!r31&&d32>40&&Math.abs(r31.x-100)<1.5&&Math.abs(r31.y-300)<1.5&&Math.abs(r31.h-(40+d32)/b31.z)<2,[r31,d32]);
  /* ----- Stage 6 part 2: a page made from an image is recognized; its words lie above the image and follow it ----- */
  for(const c of b.contexts()) await c.close().catch(()=>{});
  const p32=await b.newPage({viewport:{width:1400,height:900}});p32.on('pageerror',e=>errs.push(e.message));
  const e32=(f,a)=>p32.evaluate(f,a),otx32=()=>e32(()=>__f.Viewer.views.get(__f.App.pages[1].id)?.pg.querySelector('.ly-otext')?.textContent||'');
  await p32.route('**/tesseract.min.js',r=>r.fulfill({path:path.join(D7,'tess-stub.js'),contentType:'text/javascript'}));
  await p32.route('**/pdf-lib.min.js',r=>r.fulfill({path:PL,contentType:'text/javascript'}));
  await p32.route('**/eng.traineddata.gz',r=>r.fulfill({path:path.join(D7,'eng.traineddata.gz'),contentType:'application/gzip',headers:{'Access-Control-Allow-Origin':'*'}}));
  await p32.goto('http://127.0.0.1:'+HP+'/index.html');await p32.waitForFunction(()=>window.__f);
  const [fc65]=await Promise.all([p32.waitForEvent('filechooser'),p32.click('#hmain .tile[data-act="open"]')]);await fc65.setFiles(path.join(D7,'pages.pdf'));
  await p32.waitForFunction(()=>__f.App.pages.length===6&&!!document.querySelector('#pages .pw canvas'));
  await e32(async()=>{const f=__f,bl=await (await fetch('scan.png')).blob(),a=f.Img.adopt(await f.Img.load(new File([bl],'scan.png',{type:'image/png'})));
    f.Pages.begin('Add a page');const p=f.blankPage(612,792);p.objs.push({id:'im1',type:'image',asset:a,x:0,y:0,w:612,h:792,rot:0});f.App.pages.splice(1,0,p);f.Pages.done(p.id);});
  await p32.waitForTimeout(400);await p32.click('#desk',{position:{x:5,y:5}});await p32.keyboard.press('Control+0');await p32.waitForTimeout(400);
  await p32.click('#rail [data-group="ocr"]');await p32.click('#strip [data-act="ocr"]');await p32.waitForSelector('.dlg .ocr-dlg');await p32.locator('.dlg footer .btn.primary').click();
  await p32.waitForFunction(()=>__f.App.pages[1].ocr?.lines?.length>0&&!document.querySelector('.ocr-run'),null,{timeout:20000}).catch(()=>{});
  const o32=await e32(()=>{const p=__f.App.pages[1];return {cur:__f.App.cur,lines:p.ocr?.lines?.map(l=>[l.o,l.w.map(w=>w[0]).join(' ')]),g:!!p.ocr?.g?.im1,w:window.__ocrStub?.last?.w,w0:__f.ocrLive(p)[0]?.w[0]};});
  ok('a page made from an image is recognized, its words kept with the image',o32.cur===1&&o32.w===2550&&o32.g&&JSON.stringify(o32.lines?.map(x=>x[1]))===JSON.stringify(REF30.lines)&&(o32.lines||[]).every(x=>x[0]==='im1'),o32);
  await p32.waitForFunction(()=>/quick/.test(__f.Viewer.views.get(__f.App.pages[1].id)?.pg.querySelector('.ly-otext')?.textContent||''),null,{timeout:8000}).catch(()=>{});
  const ln32=await e32(async()=>{const p=__f.App.pages[1],m=await __f.TextModel.get(p),r=__f.Viewer.views.get(p.id).wrap.getBoundingClientRect(),z=__f.App.z,l=m?.lines.find(l=>/^The quick/.test(l.text));return l&&{x0:r.left+l.ux0*z,x1:r.left+l.ux1*z,y:r.top+(l.uy-0.3*l.size)*z};});
  await p32.click('#strip [data-tool="select"]');
  if(ln32){await p32.mouse.move(ln32.x0+1,ln32.y);await p32.mouse.down();await p32.mouse.move(ln32.x1-1,ln32.y,{steps:12});await p32.mouse.up();await p32.waitForTimeout(150);}
  const s32=await e32(()=>({sel:getSelection().toString(),objs:__f.Sel.ids.size}));
  ok('its words lie above the image: they can be selected there without picking up the image',/quick brown fox jumps over the lazy/.test(s32.sel.replace(/\s+/g,' '))&&s32.objs===0&&/quick/.test(await otx32()),[ln32,s32]);
  await p32.click('#desk',{position:{x:5,y:5}});await p32.keyboard.press('Control+f');await p32.waitForSelector('.findbar .field');
  await p32.fill('.findbar .field','lazy dog');await p32.keyboard.press('Enter');
  await p32.waitForFunction(()=>/of 1\b/.test(__f.Find?.count?.textContent||''),null,{timeout:6000}).catch(()=>{});
  const fd32=await e32(()=>__f.Find?.count?.textContent||'');await p32.keyboard.press('Escape');
  await e32(()=>{const p=__f.App.pages[1],o=p.objs.find(o=>o.id==='im1');__f.History.push('Move image');o.x+=36;o.y+=24;o.w*=0.9;o.h*=0.9;__f.objsChanged(p);});
  await p32.waitForTimeout(700);
  const m32=await e32(()=>({w0:__f.ocrLive(__f.App.pages[1])[0]?.w[0],ot:__f.Viewer.views.get(__f.App.pages[1].id)?.pg.querySelector('.ly-otext')?.textContent||''}));
  const mv32=!!m32.w0&&!!o32.w0&&Math.abs(m32.w0[1]-(36+0.9*o32.w0[1]))<0.05&&Math.abs(m32.w0[2]-(24+0.9*o32.w0[2]))<0.05&&Math.abs(m32.w0[3]-0.9*o32.w0[3])<0.05;
  ok('Find finds them; moving and resizing the image brings its words along',/1 of 1/.test(fd32)&&mv32&&/quick/.test(m32.ot),[fd32,m32,o32.w0]);
  const [dl66]=await Promise.all([p32.waitForEvent('download',{timeout:60000}),p32.click('#top [data-act="save"]')]);const f66=path.join(D7,'ocr-img.pdf');await dl66.saveAs(f66);
  const lq32=await e32(()=>{const l=__f.ocrLive(__f.App.pages[1]).find(l=>l.w.some(w=>w[0]==='quick')),w=l.w.find(w=>w[0]==='quick');return [w[1]-1,792-(w[2]+l.s*0.3),w[1]+w[3]+1,792-(w[2]-l.s*0.9)];});
  let oc32={};try{oc32=JSON.parse(PYX([`${path.join(D7,'ochk.py')}`,`${f66}`,`${JSON.stringify([lq32])}`,`1`]).toString());}catch(e){console.log('ochk failed',String(e.stderr||e).slice(-400));}
  ok('saved, the moved image’s words are invisible text where the image now shows them',oc32.tr3&&/quick/.test((oc32.bounded||[])[0]||'')&&REF30.lines.every(l=>(oc32.text||'').replace(/\s+/g,' ').includes(l)),[lq32,oc32]);
  const bk32=await e32(async()=>{const f=__f,p=f.App.pages[1],c=document.createElement('canvas');c.width=20;c.height=20;c.getContext('2d').fillRect(0,0,20,20);
    const bl=await new Promise(r=>c.toBlob(r,'image/png')),a=f.Img.adopt(await f.Img.load(new File([bl],'k.png',{type:'image/png'})));
    p.objs.push({id:'bk32',type:'image',asset:a,x:0,y:0,w:612,h:792,rot:0,z:'back'});
    const r=await f.ocrCanvas(p,0.25),d=r.c.getContext('2d').getImageData(0,0,r.c.width,r.c.height).data;let s=0;for(let i=0;i<d.length;i+=4) s+=d[i];
    const ids=r.imgs.map(o=>o.id),mean=s/(d.length/4);r.c.width=0;p.objs=p.objs.filter(o=>o.id!=='bk32');return {ids,mean};});
  ok('an image sent to the back, listed after a page image, no longer hides the page from OCR: it is drawn under it and the page image owns the words',JSON.stringify(bk32.ids)===JSON.stringify(['bk32','im1'])&&bk32.mean>150,bk32);
  await e32(()=>{const p=__f.App.pages[1];__f.History.push('Delete image');p.objs=p.objs.filter(o=>o.id!=='im1');__f.objsChanged(p);});await p32.waitForTimeout(600);
  const gn32=await e32(async()=>({live:__f.ocrLive(__f.App.pages[1]).length,ot:__f.Viewer.views.get(__f.App.pages[1].id)?.pg.querySelector('.ly-otext')?.textContent||'',m:!!(await __f.TextModel.get(__f.App.pages[1]))}));
  ok("deleting the image takes its words with it",gn32.live===0&&!/quick/.test(gn32.ot)&&!gn32.m,gn32);
  /* ----- Stage 6 part 3: straightening tilted scans (tilt.pdf: scan.png turned 2.5° clockwise, then a page of text) ----- */
  for(const c of b.contexts()) await c.close().catch(()=>{});
  const p33=await b.newPage({viewport:{width:1400,height:900}});p33.on('pageerror',e=>errs.push(e.message));
  const e33=(f,a)=>p33.evaluate(f,a),toast33=()=>e33(()=>[...document.querySelectorAll('.toast')].map(t=>t.textContent).join(' | '));
  const straighten33=async(all)=>{await p33.click('#strip [data-act="ocrstraight"]');await p33.waitForSelector('.dlg .ocr-dlg');if(all) await p33.click('.dlg .ocr-dlg .seg button:last-child');await p33.locator('.dlg footer .btn.primary').click();await p33.waitForTimeout(1200);};
  await p33.route('**/tesseract.min.js',r=>r.fulfill({path:path.join(D7,'tess-stub.js'),contentType:'text/javascript'}));
  await p33.route('**/pdf-lib.min.js',r=>r.fulfill({path:PL,contentType:'text/javascript'}));
  await p33.route('**/eng.traineddata.gz',r=>r.fulfill({path:path.join(D7,'eng.traineddata.gz'),contentType:'application/gzip',headers:{'Access-Control-Allow-Origin':'*'}}));
  await p33.goto('http://127.0.0.1:'+HP+'/index.html');await p33.waitForFunction(()=>window.__f);
  const [fc67]=await Promise.all([p33.waitForEvent('filechooser'),p33.click('#hmain .tile[data-act="open"]')]);await fc67.setFiles(path.join(D7,'tilt.pdf'));
  await p33.waitForFunction(()=>__f.App.pages.length===2&&!!document.querySelector('#pages .pw canvas'));
  await p33.click('#desk',{position:{x:5,y:5}});await p33.keyboard.press('Control+0');await p33.waitForTimeout(400);
  await p33.click('#rail [data-group="ocr"]');
  await straighten33(false);
  await p33.waitForFunction(()=>__f.App.pages[0].objs.some(o=>o.type==='image'),null,{timeout:15000}).catch(()=>{});
  const a33=await e33(()=>{const p=__f.App.pages[0],o=p.objs.find(o=>o.type==='image');return {rot:o?.rot,from:!!o?.from,hid:(p.hid||[]).length,sel:__f.Sel.ids.size};}),ta33=await toast33();
  ok('Straighten pages takes a tilted scan’s image out and turns it level (measured at about 2.5°)',a33.from&&a33.hid===1&&Math.abs(a33.rot+2.5)<0.25&&a33.sel===0&&/Straightened the page by 2\.[3-7]°/.test(ta33),[a33,ta33]);
  await straighten33(false);
  const b33={rot:await e33(()=>__f.App.pages[0].objs.find(o=>o.type==='image')?.rot),t:await toast33()};
  await straighten33(true);
  const b33b=await toast33();
  await p33.click('#desk',{position:{x:5,y:5}});await p33.keyboard.press('Control+z');await p33.waitForTimeout(500);
  const c33=await e33(()=>({img:__f.App.pages[0].objs.some(o=>o.type==='image'),hid:(__f.App.pages[0].hid||[]).length}));
  ok('measured again it’s straight, a page with text of its own is left, and undo puts the scan back as it was',Math.abs(b33.rot-a33.rot)<0.01&&/already straight/.test(b33.t)&&/No page needed straightening; 1 has text of its own/.test(b33b)&&!c33.img&&c33.hid===0,[b33,b33b,c33]);
  /* S-redact-4: a scan under a redaction mark isn't straightened (the copy would carry what the mark hides); saved, the picture is black there */
  await e33(()=>{const f=__f,p=f.App.pages[0];f.History.push('Mark');p.objs.push({id:'rb33',type:'redbox',x:100,y:100,w:200,h:100,rot:0});f.objsChanged(p);});
  await straighten33(false);
  const h33=await e33(()=>{const p=__f.App.pages[0];return {img:p.objs.some(o=>o.type==='image'),hid:(p.hid||[]).length};}),ht33=await toast33();
  const [dlr33]=await Promise.all([p33.waitForEvent('download',{timeout:30000}),p33.click('#top [data-act="save"]')]);
  const hfr33=path.join(D7,'tilt-red.pdf');await dlr33.saveAs(hfr33);const hFr33=facts(hfr33,{pic:[[0,110,110,290,190]]});
  await p33.click('#desk',{position:{x:5,y:5}});await p33.keyboard.press('Control+z');await p33.waitForTimeout(400);
  const hu33=await e33(()=>__f.App.pages[0].objs.some(o=>o.type==='redbox'));
  ok('Straighten leaves a scan under a redaction mark alone and says why, and saved the page picture is black under the mark',!h33.img&&h33.hid===0&&/Pages with redactions aren’t straightened/.test(ht33)&&hFr33.pic?.[0]&&hFr33.pic[0][0]<30&&hFr33.pic[0][1]<30&&hFr33.pic[0][2]<30&&!hu33,[h33,ht33,hFr33.pic,hu33]);
  await p33.click('#strip [data-act="ocr"]');await p33.waitForSelector('.dlg .ocr-dlg');
  const sb33=await p33.locator('.dlg .ocr-dlg label.chk',{hasText:'Straighten'}).locator('input').isChecked();
  await p33.locator('.dlg .ocr-dlg label.chk',{hasText:'Straighten'}).locator('input').uncheck();await p33.locator('.dlg footer .btn.primary').click();
  await p33.waitForFunction(()=>__f.App.pages[0].ocr?.lines?.length>0&&!document.querySelector('.ocr-run'),null,{timeout:20000}).catch(()=>{});
  const d33=await e33(()=>({own:!!__f.App.pages[0].ocr?.lines?.every(l=>!l.o),n:__f.App.pages[0].ocr?.lines?.length,img:__f.App.pages[0].objs.some(o=>o.type==='image')}));
  await straighten33(false);
  await p33.waitForFunction(()=>__f.App.pages[0].objs.some(o=>o.type==='image'),null,{timeout:15000}).catch(()=>{});await p33.waitForTimeout(300);
  const d33b=await e33(()=>{const p=__f.App.pages[0],o=p.objs.find(o=>o.type==='image'),L=__f.ocrLive(p);return {all:!!o&&p.ocr.lines.every(l=>l.o===o.id),a:L.map(l=>l.a),n:L.length};});
  ok('words recognized before straightening are given to the scan and turn with it',sb33&&d33.own&&!d33.img&&d33.n>0&&d33b.all&&d33b.n===d33.n&&d33b.a.every(a=>Math.abs(a+2.5)<0.3),[sb33,d33,d33b]);
  await e33(async()=>{const f=__f,bl=await (await fetch('tilt.png')).blob(),a=f.Img.adopt(await f.Img.load(new File([bl],'tilt.png',{type:'image/png'})));f.Pages.begin('Add a page');const p=f.blankPage(612,792);p.objs.push({id:'im2',type:'image',asset:a,x:0,y:0,w:612,h:792,rot:0});f.App.pages.push(p);f.Pages.done(p.id);});
  await p33.waitForTimeout(400);
  await p33.click('#strip [data-act="ocr"]');await p33.waitForSelector('.dlg .ocr-dlg');
  const ck33=await p33.locator('.dlg .ocr-dlg label.chk',{hasText:'Straighten'}).locator('input').isChecked();
  await p33.locator('.dlg .ocr-dlg label.chk',{hasText:'Straighten'}).locator('input').check();await p33.locator('.dlg footer .btn.primary').click();
  await p33.waitForFunction(()=>!document.querySelector('.ocr-run')&&[...document.querySelectorAll('.toast')].some(t=>/^Straightened 1 page; recognized/.test(t.textContent)),null,{timeout:20000}).catch(()=>{});
  const g33=await e33(()=>{const p=__f.App.pages.at(-1),o=p.objs.find(o=>o.id==='im2');return {cur:__f.App.cur,rot:o?.rot,own:!!p.ocr?.lines?.every(l=>l.o==='im2'),n:p.ocr?.lines?.length,t:[...document.querySelectorAll('.toast')].map(t=>t.textContent).join(' | ')};});
  ok('Recognize text straightens a tilted page made from an image first (the choice is remembered), then reads it',ck33===false&&g33.cur===2&&Math.abs(g33.rot+2.5)<0.25&&g33.own&&g33.n===REF30.lines.length&&/Straightened 1 page; recognized \d+ words\./.test(g33.t),[ck33,g33]);
  /* ----- Stage 7 part 1: documents kept in this browser (IndexedDB; a reload keeps them in this context) ----- */
  for(const c of b.contexts()) await c.close().catch(()=>{});
  const p34=await b.newPage({viewport:{width:1400,height:900}});p34.on('pageerror',e=>errs.push(e.message));
  const e34=(f,a)=>p34.evaluate(f,a),st34=()=>e34(()=>({st:__f.Lib.st,ver:__f.Lib.ver,saved:__f.Lib.saved,chip:document.querySelector('#lib-st')?.textContent||'',dirty:__f.App.dirty}));
  const saved34=()=>p34.waitForFunction(()=>__f.Lib.st==='saved'&&__f.Lib.ver===__f.Lib.saved&&!__f.Lib.busy,null,{timeout:12000}).catch(()=>{});
  await p34.route('**/pdf-lib.min.js',r=>r.fulfill({path:PL,contentType:'text/javascript'}));
  await p34.goto('http://127.0.0.1:'+HP+'/index.html');await p34.waitForFunction(()=>window.__f);
  const top34=await e34(()=>({set:!!document.querySelector('#top [data-act="settings"] svg'),dl:document.querySelector('#top [data-act="save"]')?.textContent.trim(),tip:document.querySelector('#top [data-act="save"]')?.title}));
  const [fc69]=await Promise.all([p34.waitForEvent('filechooser'),p34.click('#hmain .tile[data-act="open"]')]);await fc69.setFiles(path.join(D7,'font.pdf'));
  await p34.waitForFunction(()=>__f.App.pages.length>0&&!!document.querySelector('#pages .pw canvas'));
  await saved34();
  const l34=await e34(async()=>(await __f.Lib.list()).map(d=>({name:d.name,pages:d.pages,thumb:d.thumb?.size||0})));
  ok('an opened document is kept in this browser right away; Download (Ctrl+E) replaces Save; Settings sits by the shortcuts; the status says Saved',top34.set&&top34.dl==='Download'&&/E\)$/.test(top34.tip||'')&&l34.length===1&&l34[0].name==='font.pdf'&&l34[0].thumb>500&&/Saved/.test((await st34()).chip),[top34,l34,await st34()]);
  /* an edit in the PDF's own font, a shape, an image, the title and the zoom */
  await p34.click('#rail [data-group="edit"]');await p34.click('#strip [data-tool="edittext"]');
  const tl34=await e34(async()=>{const p=__f.App.pages[0],m=await __f.TextModel.get(p),r=__f.Viewer.views.get(p.id).wrap.getBoundingClientRect(),z=__f.App.z,l=m.lines.find(l=>l.text.length>8);return l&&{x:r.left+(l.ux0+6)*z,y:r.top+(l.uy-0.3*l.size)*z,text:l.text};});
  if(tl34){await p34.mouse.click(tl34.x,tl34.y);await p34.waitForTimeout(500);await p34.keyboard.type('Q');await p34.waitForTimeout(150);await p34.click('#desk',{position:{x:5,y:5}});await p34.waitForTimeout(400);}
  await e34(async()=>{const f=__f,p=f.App.pages[0];f.History.push('Test');p.objs.push({id:'ls1',type:'shape',shape:'rect',fill:'#cc3333',x:100,y:420,w:120,h:60,rot:0});
    const bl=await (await fetch('tilt.png')).blob(),a=f.Img.adopt(await f.Img.load(new File([bl],'tilt.png',{type:'image/png'})));
    p.objs.push({id:'li1',type:'image',asset:a,x:300,y:420,w:120,h:155,rot:0});f.App.meta.title='Kept in this browser';f.objsChanged(p);});
  await p34.keyboard.press('Control+=');await p34.waitForTimeout(1300);
  await saved34();
  const pf34=await e34(()=>{const o=__f.App.pages[0].objs.find(o=>o.pf);return o?{id:o.id,ln:o.pf.ln,bn:o.pf.bn}:null;}),z34=await e34(()=>__f.App.z),n34=await e34(()=>__f.App.pages.length);
  await p34.reload();await p34.waitForFunction(()=>window.__f);
  await p34.waitForSelector('#hdocs [data-g="recent"] .hd-open',{timeout:8000}).catch(()=>{});
  const r34=await e34(()=>[...document.querySelectorAll('#hdocs [data-g="recent"] .hd-tx b')].map(b=>b.textContent));
  if(process.env.SHOTS) await SHOT(p34,'shot-recent.png');
  await p34.click('#hdocs [data-g="recent"] .hd-open');
  await p34.waitForFunction(()=>__f.App.pages.length>0&&!!document.querySelector('#pages .pw canvas'),null,{timeout:15000});
  await p34.waitForTimeout(1500);
  const o34=await e34(i=>{const p=__f.App.pages[0],im=p.objs.find(o=>o.id==='li1'),pe=i&&p.objs.find(o=>o.id===i);return {n:__f.App.pages.length,shape:!!p.objs.find(o=>o.id==='ls1'),img:!!im&&!!__f.App.assets.get(im.asset)?.url,title:__f.App.meta.title,undo:__f.History.undo.length,dirty:__f.App.dirty,z:__f.App.z,name:__f.App.docName,font:!!pe&&!!__f.PdfFonts.of(pe),chip:document.querySelector('#lib-st')?.textContent||''};},pf34?.id);
  ok('after a reload the home page lists it, and opening it brings back its pages, objects, image, properties and zoom; the undo history starts fresh',JSON.stringify(r34)==='["font.pdf"]'&&o34.n===n34&&o34.shape&&o34.img&&o34.title==='Kept in this browser'&&o34.undo===0&&!o34.dirty&&Math.abs(o34.z-z34)<0.01&&o34.name==='font.pdf'&&/Saved/.test(o34.chip),[r34,o34,z34]);
  ok('an edit in the PDF’s own font finds that font again when reopened (PDF.js names fonts anew)',!!pf34?.bn&&o34.font,[tl34,pf34,o34.font]);
  await p34.click('#top [data-act="settings"]');await p34.waitForSelector('.dlg .set-dlg');
  if(process.env.SHOTS){await p34.waitForTimeout(300);await SHOT(p34,'shot-settings.png');}
  await p34.locator('.dlg .set-dlg label.chk',{hasText:'Save documents automatically'}).locator('input').uncheck();
  await p34.locator('.dlg footer .btn.primary').click();
  await e34(()=>{const p=__f.App.pages[0];__f.History.push('Move');p.objs.find(o=>o.id==='ls1').x+=20;__f.objsChanged(p);});
  await p34.waitForTimeout(2300);
  const u34=await st34();
  await p34.click('#desk',{position:{x:5,y:5}});await p34.keyboard.press('Control+s');await p34.waitForTimeout(1000);
  const v34=await st34(),still34=await e34(()=>__f.App.docName);
  ok('with autosave off a change waits (the status offers Save), and Ctrl+S saves it (closing asks first: see the multi-document section)',u34.chip==='Save'&&u34.dirty&&still34==='font.pdf'&&v34.chip==='Saved'&&!v34.dirty,[u34,v34]);
  const [dl70]=await Promise.all([p34.waitForEvent('download',{timeout:30000}),p34.keyboard.press('Control+e')]);
  await e34(()=>__f.Lib.setAuto(true));await e34(()=>__f.newBlank());await saved34();
  await e34(async()=>{const e=__f.Docs.list.find(x=>x.name==='font.pdf');if(e) await __f.Docs.close(e.id);});await p34.waitForTimeout(400);/* open documents aren't in Recent */
  await e34(()=>__f.Home.show());await p34.waitForSelector('#hdocs [data-g="recent"] .hd-more',{timeout:5000}).catch(()=>{});
  const be34=await e34(()=>[...document.querySelectorAll('#hdocs [data-g="recent"] .hd-tx b')].map(b=>b.textContent));
  await p34.click('#hdocs [data-g="recent"] .hd-more');await p34.click('.menu button:has-text("Remove from this browser")');await p34.waitForSelector('.dlg footer .btn.danger');await p34.click('.dlg footer .btn.danger');await p34.waitForTimeout(600);
  const af34=await e34(async()=>({list:[...document.querySelectorAll('#hdocs [data-g="recent"] .hd-tx b')].map(b=>b.textContent),lib:(await __f.Lib.list()).map(d=>d.name)}));
  ok('Ctrl+E downloads; a document can be removed from this browser on the home page',dl70.suggestedFilename()==='font.pdf'&&JSON.stringify(be34)==='["font.pdf"]'&&af34.list.length===0&&JSON.stringify(af34.lib)==='["Untitled.pdf"]',[dl70.suggestedFilename(),be34,af34]);
  /* ----- Stage 7 part 2a: several documents open at once; then the fixes after part 1 (user reports) ----- */
  for(const c of b.contexts()) await c.close().catch(()=>{});
  const p35=await b.newPage({viewport:{width:1400,height:900}});p35.on('pageerror',e=>errs.push(e.message));
  const e35=(f,a)=>p35.evaluate(f,a);
  const tabs35=()=>e35(()=>({on:document.querySelector('#app').classList.contains('tabs-on'),tabs:[...document.querySelectorAll('#tabs .dtab')].map(t=>(t.classList.contains('on')?'*':'')+t.querySelector('.dt-name span').textContent),name:__f.App.docName,open:__f.Docs.list.length}));
  const open35=async(f,sel)=>{const [fc]=await Promise.all([p35.waitForEvent('filechooser'),p35.click(sel||'#top [data-act="open"]')]);await fc.setFiles(path.join(D7,f));await p35.waitForFunction(n=>__f.App.docName===n&&__f.App.pages.length>0&&!!document.querySelector('#pages .pw canvas'),f,{timeout:15000});await p35.waitForTimeout(300);};
  await p35.route('**/pdf-lib.min.js',r=>r.fulfill({path:PL,contentType:'text/javascript'}));
  await p35.goto('http://127.0.0.1:'+HP+'/index.html');await p35.waitForFunction(()=>window.__f);
  await open35('test.pdf','#hmain .tile[data-act="open"]');
  const t1=await tabs35();
  await e35(()=>{const p=__f.App.pages[0];__f.History.push('Add a box');p.objs.push({id:'m1',type:'shape',shape:'rect',fill:'#cc3333',x:100,y:100,w:80,h:40,rot:0});__f.objsChanged(p);});
  await open35('pages.pdf');
  const t2=await tabs35(),b2=await e35(()=>({m1:__f.App.pages.some(p=>p.objs.some(o=>o.id==='m1')),n:__f.App.pages.length,undo:__f.History.undo.length}));
  ok('opening a second PDF keeps the first open: a row of tabs shows both, the new one in front, with its own pages and undo',!t1.on&&t2.on&&JSON.stringify(t2.tabs)==='["test.pdf","*pages.pdf"]'&&!b2.m1&&b2.n===6&&b2.undo===0,[t1,t2,b2]);
  await e35(()=>{const p=__f.App.pages[0];__f.History.push('Add a box');p.objs.push({id:'m2',type:'shape',shape:'rect',fill:'#3333cc',x:150,y:150,w:80,h:40,rot:0});__f.objsChanged(p);});
  await p35.click('#desk',{position:{x:5,y:5}});await p35.keyboard.press('Control+=');await p35.waitForTimeout(300);
  const z35=await e35(()=>__f.App.z);
  if(process.env.SHOTS) await SHOT(p35,'shot-tabs.png');
  await p35.click('#tabs .dtab:not(.on) .dt-name');await p35.waitForFunction(()=>__f.App.docName==='test.pdf'&&!!document.querySelector('#pages .pw canvas'),null,{timeout:10000});await p35.waitForTimeout(300);
  const a35=await e35(()=>({m1:__f.App.pages[0].objs.some(o=>o.id==='m1'),m2:__f.App.pages.some(p=>p.objs.some(o=>o.id==='m2')),n:__f.App.pages.length,undo:__f.History.undo.length}));
  await p35.click('#desk',{position:{x:5,y:5}});await p35.keyboard.press('Control+z');await p35.waitForTimeout(300);
  const u35=await e35(()=>__f.App.pages[0].objs.some(o=>o.id==='m1'));
  await p35.keyboard.press('Control+Shift+z');await p35.waitForTimeout(300);
  const r35=await e35(()=>__f.App.pages[0].objs.some(o=>o.id==='m1'));
  ok('switching tabs brings a document back as it was, with its own undo history',a35.m1&&!a35.m2&&a35.n===2&&a35.undo>=1&&!u35&&r35,[a35,u35,r35]);
  await p35.click('#tabs .dtab:not(.on) .dt-name');await p35.waitForFunction(()=>__f.App.docName==='pages.pdf',null,{timeout:10000});await p35.waitForTimeout(400);
  const c35=await e35(()=>({m2:__f.App.pages[0].objs.some(o=>o.id==='m2'),z:__f.App.z}));
  await p35.waitForFunction(()=>__f.Lib.st==='saved'&&__f.Lib.ver===__f.Lib.saved,null,{timeout:10000}).catch(()=>{});
  const l35=await e35(async()=>(await __f.Lib.list()).map(d=>d.name).sort());
  ok('and back again: its objects and zoom; each document is kept in the library on its own',c35.m2&&Math.abs(c35.z-z35)<0.01&&JSON.stringify(l35)==='["pages.pdf","test.pdf"]',[c35,z35,l35]);
  await e35(async()=>{__f.Home.show();await __f.Recent.render();});await p35.waitForSelector('#hdocs [data-g="open"] .hd-row');
  if(process.env.SHOTS){await p35.waitForTimeout(200);await SHOT(p35,'shot-home-open.png');}
  const h35=await e35(()=>[...document.querySelectorAll('#hdocs [data-g="open"] .hd-tx b')].map(b=>b.textContent));
  await p35.click('#hdocs [data-g="open"] .hd-open');
  await p35.waitForFunction(()=>__f.App.docName==='test.pdf'&&!__f.Home.on,null,{timeout:10000}).catch(()=>{});
  const hs35=await e35(()=>({name:__f.App.docName,home:__f.Home.on}));
  await p35.click('#tabs .dtab.on .dt-x');await p35.waitForTimeout(700);
  const x35=await tabs35();
  ok('the home page lists the open documents and switches to one; closing a tab brings up the next, and one document has no tab row',JSON.stringify(h35)==='["test.pdf","pages.pdf"]'&&hs35.name==='test.pdf'&&!hs35.home&&!x35.on&&x35.name==='pages.pdf'&&x35.open===1,[h35,hs35,x35]);
  await e35(()=>__f.Lib.setAuto(false));
  await e35(()=>{const p=__f.App.pages[0];__f.History.push('Move');p.objs.find(o=>o.id==='m2').x+=10;__f.objsChanged(p);});
  await e35(async()=>{__f.Home.show();await __f.Recent.render();});await p35.click('#hdocs [data-g="open"] .hd-x');await p35.waitForSelector('.dlg footer .btn.danger',{timeout:4000}).catch(()=>{});
  const q35=await e35(()=>document.querySelector('.dlg')?.textContent||'');
  await p35.click('.dlg footer .btn:not(.danger):not(.primary)').catch(()=>{});await p35.waitForTimeout(300);
  const k35=await e35(()=>({name:__f.App.docName,open:__f.Docs.list.length}));
  ok('with autosave off, closing a document with unsaved changes asks first (Download offered too: user request), and Cancel keeps it',/haven’t saved/.test(q35)&&/Don’t save/.test(q35)&&/Download/.test(q35)&&k35.name==='pages.pdf'&&k35.open===1,[q35,k35]);
  await e35(()=>{__f.Lib.setAuto(true);__f.Home.hide();});await p35.waitForTimeout(200);
  await e35(()=>{const p=__f.App.pages[0];__f.Sel.set(p.id,['m2']);});await p35.waitForTimeout(200);
  const s36a=await e35(()=>!!document.querySelector('#selo .so-box'));
  await e35(()=>__f.Home.show());await p35.waitForTimeout(200);
  const s36b=await e35(()=>({ids:__f.Sel.ids.size,box:!!document.querySelector('#selo .so-box')&&getComputedStyle(document.querySelector('#selo')).display!=='none'}));
  await p35.keyboard.press('Control+,');await p35.waitForSelector('.dlg .set-dlg',{timeout:3000}).catch(()=>{});
  const s36d=await e35(()=>{const i=document.querySelector('.dlg .set-dlg label.chk input');if(!i) return null;const cs=getComputedStyle(i),r=i.getBoundingClientRect(),t=i.nextElementSibling.getBoundingClientRect();return {ap:cs.appearance,w:r.width,mid:Math.abs((r.top+r.bottom)/2-(t.top+t.bottom)/2)};});
  if(process.env.SHOTS){await p35.waitForTimeout(250);await SHOT(p35,'shot-chk.png');}
  await p35.keyboard.press('Escape');await p35.waitForTimeout(200);
  ok('going home clears the selection, Ctrl+, opens Settings there, and dialog checkboxes are styled and centered on their text (user reports)',s36a&&s36b.ids===0&&!s36b.box&&!!s36d&&s36d.ap==="none"&&Math.abs(s36d.w-16)<0.6&&s36d.mid<2,[s36a,s36b,s36d]);
  await e35(()=>__f.Home.hide());
  await open35('font.pdf');
  await p35.click('#rail [data-group="edit"]');await p35.click('#strip [data-tool="edittext"]');
  const L36=await e35(async()=>{const p=__f.App.pages[0],m=await __f.TextModel.get(p),r=__f.Viewer.views.get(p.id).wrap.getBoundingClientRect(),z=__f.App.z,l=m.lines[0];return {x:r.left+(l.ux0+30)*z,y:r.top+(l.uy-0.3*l.size)*z,x2:r.left+(l.ux1-6)*z};});
  await p35.mouse.click(L36.x,L36.y);await p35.waitForTimeout(500);await p35.keyboard.type('Z');await p35.keyboard.press('Escape');await p35.waitForTimeout(400);
  const e36a=await e35(()=>!!document.querySelector('.tx-edit'));
  await p35.mouse.click(L36.x2,L36.y);await p35.waitForTimeout(500);
  const e36b=await e35(()=>!!document.querySelector('.tx-edit')),t36=await tabs35();
  await p35.keyboard.press('Escape');
  ok('an edited line can be edited again by pressing anywhere on it, beside its new text too (user report)',!e36a&&e36b&&t36.on&&t36.open===2,[e36a,e36b,t36]);
  /* an edit in the middle of a line, finished with Done, keeps the line's unchanged start as the PDF's glyphs: pressing them edits the whole line */
  const L37=await e35(async()=>{const p=__f.App.pages[0],m=await __f.TextModel.get(p),r=__f.Viewer.views.get(p.id).wrap.getBoundingClientRect(),z=__f.App.z,l=m.lines.find(l=>l.uy>m.lines[0].uy+5);return l&&{text:l.text,xm:r.left+(l.ux0+(l.ux1-l.ux0)*0.6)*z,xs:r.left+(l.ux0+3)*z,y:r.top+(l.uy-0.3*l.size)*z};});
  if(L37){await p35.mouse.click(L37.xm,L37.y);await p35.waitForTimeout(500);await p35.keyboard.type('XY');await p35.click('[title^="Done editing"]').catch(()=>{});await p35.waitForTimeout(500);}
  const k37=await e35(()=>__f.App.pages[0].objs.filter(o=>o.type==='patch').map(o=>Math.round(o.w)));
  if(L37){await p35.mouse.click(L37.xs,L37.y);await p35.waitForTimeout(500);}
  const r37=await e35(()=>({editing:!!document.querySelector('.tx-edit'),texts:__f.App.pages[0].objs.filter(o=>o.type==='text').map(o=>o.text)}));
  await p35.keyboard.press('Escape');await p35.waitForTimeout(200);
  ok('after Done, the unchanged start of an edited line can be pressed and edited: the whole line becomes the edit (user report)',!!L37&&r37.editing&&r37.texts.some(t=>t.startsWith(L37.text.split(' ')[0])&&/XY/.test(t)),[L37,k37,r37]);
  /* a dialog taller than the window scrolls inside it (user report: Settings in a small window) */
  await p35.setViewportSize({width:900,height:460});await p35.waitForTimeout(200);
  await p35.keyboard.press('Control+,');await p35.waitForSelector('.dlg .set-dlg',{timeout:3000}).catch(()=>{});await p35.waitForTimeout(250);
  const d37=await e35(()=>{const d=document.querySelector('.dlg'),b=d?.querySelector('.body'),r=d?.getBoundingClientRect(),f=d?.querySelector('footer')?.getBoundingClientRect();return d&&{bottom:Math.round(r.bottom),top:Math.round(r.top),foot:Math.round(f.bottom),vh:innerHeight,scroll:b.scrollHeight>b.clientHeight+2,canScroll:/auto|scroll/.test(getComputedStyle(b).overflowY)};});
  await p35.keyboard.press('Escape');await p35.setViewportSize({width:1400,height:900});await p35.waitForTimeout(200);
  ok('in a small window a tall dialog fits it and scrolls inside, its buttons in view (user report)',!!d37&&d37.top>=0&&d37.bottom<=d37.vh&&d37.foot<=d37.vh&&d37.scroll&&d37.canScroll,d37);
  /* ----- Stage 7 part 2b: the home page, like Word's start screen (user request) ----- */
  const names38=g=>e35(g=>[...document.querySelectorAll(`#hdocs [data-g="${g}"] .hd-tx b`)].map(b=>b.textContent),g);
  const more38=n=>e35(n=>{const r=[...document.querySelectorAll('#hdocs .hd-row[data-doc]')].find(r=>r.querySelector('.hd-tx b').textContent===n);r?.querySelector('.hd-more').click();return !!r;},n);
  const ask38=async v=>{await p35.waitForSelector('.dlg input.field',{timeout:4000});await p35.fill('.dlg input.field',v);await p35.keyboard.press('Enter');await p35.waitForTimeout(500);};
  const has38=n=>p35.waitForFunction(n=>[...document.querySelectorAll('#hdocs .hd-tx b')].some(b=>b.textContent===n),n,{timeout:6000}).catch(()=>{});
  await e35(()=>__f.Prefs.set('author','Peter'));
  await e35(async()=>{__f.Home.show();await __f.Recent.render();});
  const w38=await e35(()=>{const r=s=>{const q=document.querySelector(s).getBoundingClientRect();return {l:q.left,r:q.right,b:q.bottom,w:q.width};};
    return {welcome:r('#welcome'),nav:r('#hnav'),docs:r('#hdocs'),vw:innerWidth,vh:innerHeight,hello:document.querySelector('#hello').textContent,bg:getComputedStyle(document.querySelector('#hnav')).backgroundColor,
      cols:[...document.querySelectorAll('#hdocs .hd-head .hd-sort')].filter(b=>b.offsetParent).map(b=>b.textContent),
      open:[...document.querySelectorAll('#hdocs [data-g="open"] .hd-tx b')].map(b=>b.textContent),recent:[...document.querySelectorAll('#hdocs [data-g="recent"] .hd-tx b')].map(b=>b.textContent)};});
  ok('the home page fills the window under the tabs: the pane, a greeting with your name, and a table of every document as wide as the page',Math.abs(w38.welcome.l)<1&&Math.abs(w38.welcome.r-w38.vw)<1&&Math.abs(w38.welcome.b-w38.vh)<1&&w38.nav.w>=180&&w38.nav.w<=240&&w38.docs.w>w38.vw-w38.nav.w-100&&/^Good (morning|afternoon|evening), Peter$/.test(w38.hello)&&w38.bg==='rgb(36, 75, 184)'&&w38.cols.join()==='Name,Pages,Size,Edited,Opened'&&JSON.stringify(w38.open)==='["pages.pdf","font.pdf"]'&&JSON.stringify(w38.recent)==='["test.pdf"]',w38);
  if(process.env.SHOTS) await SHOT(p35,'shot-home2b.png');
  await more38('test.pdf');await p35.click('.menu button:has-text("Duplicate")');await has38('test (copy).pdf');
  const d38=await names38('recent');
  await more38('test (copy).pdf');await p35.click('.menu button:has-text("Rename")');await ask38('Alpha');await has38('Alpha.pdf');
  const r38=await e35(async()=>{const L=await __f.Lib.list(),d=L.find(x=>x.name==='Alpha.pdf'),st=d&&await __f.LibDB.tx(['states'],'readonly',S=>S.states.get(d.id));return {names:L.map(x=>x.name).sort(),state:st?.docName,pages:d?.pages};});
  ok('a document in Recent is duplicated and renamed from its ⋯ menu (its record and its state)',d38.includes('test (copy).pdf')&&d38.includes('test.pdf')&&r38.state==='Alpha.pdf'&&r38.pages===2&&JSON.stringify(r38.names)==='["Alpha.pdf","font.pdf","pages.pdf","test.pdf"]',[d38,r38]);
  await p35.click('#hdocs .hd-head .c-name');await p35.waitForTimeout(200);const s38a=await names38('recent');
  await p35.click('#hdocs .hd-head .c-name');await p35.waitForTimeout(200);const s38b=await names38('recent');
  const s38p=await e35(()=>__f.Prefs.get('homeSort'));await e35(()=>__f.Prefs.set('homeSort',null));
  ok('pressing a column sorts by it, pressing it again reverses it, and the order is remembered',JSON.stringify(s38a)==='["Alpha.pdf","test.pdf"]'&&JSON.stringify(s38b)==='["test.pdf","Alpha.pdf"]'&&s38p?.k==='name'&&s38p?.d===-1,[s38a,s38b,s38p]);
  await p35.fill('#hfind input','alp');await p35.waitForTimeout(450);
  const q38=await e35(()=>({open:document.querySelectorAll('#hdocs [data-g="open"] .hd-row').length,recent:[...document.querySelectorAll('#hdocs [data-g="recent"] .hd-tx b')].map(b=>b.textContent)}));
  await p35.press('#hfind input','Escape');await p35.waitForTimeout(450);
  const q38b=await e35(()=>({v:document.querySelector('#hfind input').value,home:__f.Home.on,rows:document.querySelectorAll('#hdocs .hd-row[data-doc]').length}));
  ok('the search keeps the documents whose names match, and Escape clears it without leaving the home page',q38.open===0&&JSON.stringify(q38.recent)==='["Alpha.pdf"]'&&q38b.v===''&&q38b.home&&q38b.rows===4,[q38,q38b]);
  await more38('font.pdf');await p35.click('.menu button:has-text("Rename")');await ask38('Renamed');
  const n38=await e35(async()=>({name:__f.App.docName,tab:document.querySelector('#tabs .dtab.on .dt-name span')?.textContent,lib:(await __f.Lib.list()).map(d=>d.name).includes('Renamed.pdf'),row:[...document.querySelectorAll('#hdocs [data-g="open"] .hd-tx b')].map(b=>b.textContent)}));
  ok('an open document is renamed from its row’s menu: the document, its tab, its row and its record in this browser',n38.name==='Renamed.pdf'&&n38.tab==='Renamed.pdf'&&n38.lib&&n38.row.includes('Renamed.pdf'),n38);
  await more38('pages.pdf');await p35.click('.menu button:has-text("Duplicate")');
  await p35.waitForFunction(()=>__f.App.docName==='pages (copy).pdf'&&!!document.querySelector('#pages .pw canvas'),null,{timeout:15000}).catch(()=>{});await p35.waitForTimeout(400);
  const c38=await tabs35(),m38=await e35(()=>({m2:__f.App.pages.some(p=>p.objs.some(o=>o.id==='m2')),n:__f.App.pages.length,home:__f.Home.on}));
  ok('Duplicate on an open document opens a copy of it as it is now, in a tab just after it',JSON.stringify(c38.tabs)==='["pages.pdf","*pages (copy).pdf","Renamed.pdf"]'&&m38.m2&&m38.n===6&&!m38.home,[c38,m38]);
  await e35(async()=>{__f.Home.show();await __f.Recent.render();});
  await more38('pages (copy).pdf');await p35.click('.menu button:has-text("Close other tabs")');await p35.waitForTimeout(1200);
  const o38=await e35(async()=>{await __f.Recent.render();return {open:__f.Docs.list.map(e=>e.name),recent:[...document.querySelectorAll('#hdocs [data-g="recent"] .hd-tx b')].map(b=>b.textContent).sort(),home:__f.Home.on};});
  ok('Close other tabs keeps only that document open, and the others stay in Recent',JSON.stringify(o38.open)==='["pages (copy).pdf"]'&&JSON.stringify(o38.recent)==='["Alpha.pdf","Renamed.pdf","pages.pdf","test.pdf"]'&&o38.home,o38);
  await more38('Alpha.pdf');
  const [dl38]=await Promise.all([p35.waitForEvent('download',{timeout:30000}),p35.click('.menu button:has-text("Download")')]);
  await p35.waitForFunction(()=>__f.Home.on&&__f.Docs.list.length===1&&__f.App.docName==='pages (copy).pdf',null,{timeout:10000}).catch(()=>{});
  const dd38=await e35(()=>({open:__f.Docs.list.map(e=>e.name),home:__f.Home.on,name:__f.App.docName}));
  ok('Download in a Recent document’s menu downloads it and comes back to the home page, leaving nothing new open',dl38.suggestedFilename()==='Alpha.pdf'&&JSON.stringify(dd38.open)==='["pages (copy).pdf"]'&&dd38.home&&dd38.name==='pages (copy).pdf',[dl38.suggestedFilename(),dd38]);
  await p35.setViewportSize({width:700,height:800});await p35.waitForTimeout(300);
  const nw38=await e35(()=>{const n=document.querySelector('#hnav').getBoundingClientRect(),vis=s=>!!document.querySelector(s)?.offsetParent;return {nh:n.height,nw:n.width,vw:innerWidth,opened:vis('#hdocs .hd-head .c-opened'),pages:vis('#hdocs .hd-head .c-pages'),keys:vis('#hnav [data-act="keys"]')};});
  await p35.setViewportSize({width:1400,height:900});await p35.waitForTimeout(200);
  ok('in a narrow window the pane becomes a row along the top and the table drops the columns it has no room for',nw38.nh<60&&Math.abs(nw38.nw-nw38.vw)<1&&!nw38.opened&&nw38.pages&&!nw38.keys,nw38);
  /* ----- Stage 7 part 2b, second half: the tab row like a browser's ----- */
  await open35('test.pdf');await open35('images.pdf');
  const tb39=await e35(()=>[...document.querySelectorAll('#tabs .dtab')].map(t=>{const r=t.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};}));
  await p35.mouse.move(tb39[0].x,tb39[0].y);await p35.mouse.down();await p35.mouse.move(tb39[0].x+40,tb39[0].y,{steps:4});
  const md39=await e35(()=>!!document.querySelector('#tabs .dtab.drag'));
  await p35.mouse.move(tb39[2].x+10,tb39[0].y,{steps:8});await p35.mouse.up();await p35.waitForTimeout(400);
  const dr39=await tabs35();
  ok('dragging a tab moves it among the others (they slide aside) without switching to it',md39&&JSON.stringify(dr39.tabs)==='["test.pdf","*images.pdf","pages (copy).pdf"]'&&dr39.name==='images.pdf',[md39,dr39]);
  await p35.click('#tabs .dtab:first-child .dt-name',{button:'middle'});await p35.waitForTimeout(600);
  const mc39=await tabs35();
  ok('middle-clicking a tab closes it',JSON.stringify(mc39.tabs)==='["*images.pdf","pages (copy).pdf"]',mc39);
  await p35.click('#tabs .dtab:nth-child(2) .dt-name',{button:'right'});await p35.waitForSelector('.menu');
  const mn39=await e35(()=>[...document.querySelectorAll('.menu button')].map(b=>(b.disabled?'-':'')+b.textContent.trim()));
  await p35.click('.menu button:has-text("Show on the home page")');await p35.waitForTimeout(800);
  const sh39=await e35(()=>({home:__f.Home.on,flash:document.querySelector('#hdocs .hd-row.flash .hd-tx b')?.textContent}));
  ok('right-clicking a tab gives its menu, and Show on the home page goes there and points the document out',JSON.stringify(mn39)==='["Rename…","Duplicate","Download","Pin to the top","Show on the home page","Close","Close other tabs","-Close tabs to the right"]'&&sh39.home&&sh39.flash==='pages (copy).pdf',[mn39,sh39]);
  await p35.keyboard.press('Escape');await p35.waitForTimeout(400);await p35.click('#desk',{position:{x:5,y:5}}).catch(()=>{});
  await p35.keyboard.press('Control+Alt+ArrowRight');await p35.waitForFunction(()=>__f.App.docName==='pages (copy).pdf',null,{timeout:8000}).catch(()=>{});
  const k39a=await e35(()=>__f.App.docName);
  await p35.keyboard.press('Control+Alt+ArrowRight');await p35.waitForFunction(()=>__f.App.docName==='images.pdf',null,{timeout:8000}).catch(()=>{});
  const k39b=await e35(()=>__f.App.docName);
  await p35.keyboard.press('Control+Alt+Shift+ArrowRight');await p35.waitForTimeout(300);
  const k39c=await tabs35();
  ok('Ctrl+Alt+Right goes to the next document, round to the first, and with Shift the tab moves (the user’s keys)',k39a==='pages (copy).pdf'&&k39b==='images.pdf'&&JSON.stringify(k39c.tabs)==='["pages (copy).pdf","*images.pdf"]',[k39a,k39b,k39c]);
  await e35(()=>document.querySelector('#tabs .dtab.on .dt-name').focus());await p35.keyboard.press('ArrowLeft');
  const fk39=await e35(()=>{const L=[...document.querySelectorAll('#tabs .dt-name')];return {i:L.indexOf(document.activeElement),on:L.indexOf(document.querySelector('#tabs .dtab.on .dt-name')),name:__f.App.docName};});
  await p35.keyboard.press('End');const fk39b=await e35(()=>[...document.querySelectorAll('#tabs .dt-name')].indexOf(document.activeElement));
  ok('arrow keys, Home and End move between the tabs while one has the focus, and don’t reach the document',fk39.i===fk39.on-1&&fk39b===1&&fk39.name==='images.pdf',[fk39,fk39b]);
  await p35.setViewportSize({width:900,height:700});
  await e35(async()=>{for(let i=0;i<8;i++) await __f.newBlank();});await p35.waitForTimeout(700);
  const ov39=await e35(()=>{const b=document.querySelector('#tabs'),s=b.querySelector('.dt-strip'),on=s.querySelector('.dtab.on').getBoundingClientRect(),sr=s.getBoundingClientRect();return {ovf:b.classList.contains('ovf'),n:s.children.length,sl:s.scrollLeft,max:s.scrollWidth-s.clientWidth,inView:on.left>=sr.left-1&&on.right<=sr.right+1,btn:getComputedStyle(b.querySelector('.dt-l')).display,rDis:b.querySelector('.dt-r').disabled};});
  await p35.click('#tabs .dt-l');await p35.waitForTimeout(700);
  const sl39=await e35(()=>document.querySelector('#tabs .dt-strip').scrollLeft);
  const sb39=await e35(()=>{const r=document.querySelector('#tabs .dt-strip').getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};});
  await p35.mouse.move(sb39.x,sb39.y);await p35.mouse.wheel(0,300);await p35.waitForTimeout(300);
  const sw39=await e35(()=>document.querySelector('#tabs .dt-strip').scrollLeft);
  await p35.click('#tabs .dt-all');await p35.waitForSelector('.menu');
  const al39=await e35(()=>({n:document.querySelectorAll('.menu button').length,ck:document.querySelectorAll('.menu button[aria-checked="true"]').length}));
  await p35.keyboard.press('Escape');await p35.setViewportSize({width:1400,height:900});await p35.waitForTimeout(200);
  ok('tabs that don’t fit scroll: the active one in view, buttons at the ends, the wheel, and a menu of every open document',ov39.ovf&&ov39.n===10&&ov39.max>0&&ov39.sl>0&&ov39.inView&&ov39.btn!=='none'&&ov39.rDis&&sl39<ov39.sl&&sw39>sl39&&al39.n===10&&al39.ck===1,[ov39,sl39,sw39,al39]);
  const hs39=await e35(()=>__f.Help.sections().flatMap(([t,r])=>r.map(x=>x[0])));
  ok('the shortcut sheet lists the tab keys, and Ctrl+S and Ctrl+E as they are now',hs39.includes('Next and previous document')&&hs39.includes('Move the tab right, left')&&hs39.includes('Save in this browser')&&hs39.includes('Download PDF'),hs39.filter(x=>/document|tab|Save|Download/i.test(x)));
  /* ----- Stage 7 part 2c: copying between documents; documents unused for a while are unloaded ----- */
  const cp40=await e35(async()=>{const f=__f,p=f.App.pages[0],bl=await (await fetch('tilt.png')).blob(),a=f.Img.adopt(await f.Img.load(new File([bl],'tilt.png',{type:'image/png'})));
    f.History.push('Test');p.objs.push({id:'ci1',type:'image',asset:a,x:60,y:80,w:120,h:155,rot:0},{id:'cs1',type:'shape',shape:'rect',fill:'#22aa55',x:220,y:80,w:90,h:50,rot:0});f.objsChanged(p);if(f.App.tool!=='select') f.setTool('select');/* the line before leaves Edit text on; copying objects needs the Select tool */f.Sel.set(p.id,['ci1','cs1']);return {a,doc:f.App.docId};});
  await e35(()=>document.querySelector('#desk').focus());await p35.keyboard.press('Control+c');await p35.waitForTimeout(150);
  const to40=await e35(()=>__f.Docs.list.find(x=>x.name==='pages (copy).pdf').id);
  await e35(i=>__f.Docs.activate(i),to40);await p35.waitForFunction(i=>__f.App.docId===i&&!!document.querySelector('#pages .pw canvas'),to40,{timeout:10000}).catch(()=>{});
  await e35(()=>document.querySelector('#desk').focus());await p35.keyboard.press('Control+v');await p35.waitForTimeout(400);
  const pa40=await e35(a=>{const p=__f.App.pages[__f.App.cur],im=p.objs.find(o=>o.type==='image'&&o.asset===a),sh=p.objs.find(o=>o.type==='shape'&&o.fill==='#22aa55');return {im:!!im,url:/^blob:/.test(__f.App.assets.get(a)?.url||''),sh:!!sh,doc:__f.App.docName};},cp40.a);
  await p35.waitForFunction(()=>__f.Lib.st==='saved'&&__f.Lib.ver===__f.Lib.saved&&!__f.Lib.busy,null,{timeout:12000}).catch(()=>{});
  const ks40=await e35(a=>[...__f.Lib.stored].some(k=>k===__f.App.docId+'/a/'+a),cp40.a);
  ok('objects copied in one document paste into another, their image coming along and kept with it in this browser',pa40.im&&pa40.url&&pa40.sh&&pa40.doc==='pages (copy).pdf'&&ks40,[pa40,ks40]);
  await e35(()=>__f.Prefs.set('unloadAfter',0.0001));await p35.waitForTimeout(50);await e35(()=>__f.Docs.sweep());await p35.waitForTimeout(200);
  const un40=await e35(()=>({cold:__f.Docs.list.filter(e=>e.parked?.unloaded).length,parked:__f.Docs.list.filter(e=>e.parked).length,freed:__f.Docs.list.filter(e=>e.parked?.unloaded).every(e=>!e.parked.sources),tabs:document.querySelectorAll('#tabs .dtab.cold').length,front:__f.App.docName}));
  await e35(i=>__f.Docs.activate(i),cp40.doc);await p35.waitForFunction(i=>__f.App.docId===i&&!!document.querySelector('#pages .pw canvas'),cp40.doc,{timeout:15000}).catch(()=>{});await p35.waitForTimeout(300);
  const rl40=await e35(i=>{const p=__f.App.pages[0],e=__f.Docs.list.find(x=>x.id===i);return {objs:['ci1','cs1'].every(id=>p.objs.some(o=>o.id===id)),url:/^blob:/.test(__f.App.assets.get(p.objs.find(o=>o.id==='ci1')?.asset)?.url||''),undo:__f.History.undo.length,parked:!!e?.parked,open:__f.Docs.list.length,tab:document.querySelector('#tabs .dtab.on')?.classList.contains('cold')};},cp40.doc);
  ok('documents unused for a while are unloaded once saved, and come back from this browser as they were when opened again',un40.cold===9&&un40.parked===9&&un40.freed&&un40.tabs===9&&un40.front==='pages (copy).pdf'&&rl40.objs&&rl40.url&&rl40.undo===0&&!rl40.parked&&rl40.open===10&&!rl40.tab,[un40,rl40]);
  await e35(()=>__f.Lib.setAuto(false));
  await e35(()=>{const p=__f.App.pages[0];__f.History.push('Move');p.objs.find(o=>o.id==='cs1').x+=15;__f.objsChanged(p);});
  await e35(i=>__f.Docs.activate(i),to40);await p35.waitForFunction(i=>__f.App.docId===i,to40,{timeout:15000}).catch(()=>{});await p35.waitForTimeout(300);
  await e35(()=>__f.Docs.sweep());
  const dt40=await e35(i=>{const e=__f.Docs.list.find(x=>x.id===i);return {parked:!!e?.parked,cold:!!e?.parked?.unloaded,dirty:!!e?.parked?.dirty};},cp40.doc);
  await e35(()=>{__f.Prefs.set('unloadAfter',10);__f.Lib.setAuto(true);});
  await p35.keyboard.press('Control+,');await p35.waitForSelector('.dlg .set-dlg',{timeout:3000}).catch(()=>{});await p35.waitForTimeout(250);
  const se40=await e35(()=>document.querySelector('.dlg select[aria-label="Unload documents after"]')?.value);
  await SHOT(p35,'s-2c.png');
  await p35.keyboard.press('Escape');
  ok('a document with unsaved changes stays loaded, and Settings has the time after which to unload',dt40.parked&&!dt40.cold&&dt40.dirty&&se40==='10',[dt40,se40]);
  /* ----- Stage 7 part 3: the rest of the home page; the fixes after 2c (user reports) ----- */
  for(const c of b.contexts()) await c.close().catch(()=>{});
  const p41=await b.newPage({viewport:{width:1400,height:900}});p41.on('pageerror',e=>errs.push(e.message));
  const e41=(f,a)=>p41.evaluate(f,a);
  const open41=async f=>{const [fc]=await Promise.all([p41.waitForEvent('filechooser'),p41.click('#top [data-act="open"]')]);await fc.setFiles(path.join(D7,f));await p41.waitForFunction(n=>__f.App.docName===n&&__f.App.pages.length>0&&!!document.querySelector('#pages .pw canvas'),f,{timeout:15000});await p41.waitForTimeout(300);};
  await p41.goto('http://127.0.0.1:'+HP+'/index.html');await p41.waitForFunction(()=>window.__f);
  await open41('test.pdf');await open41('pages.pdf');
  await p41.keyboard.press('Control+,');await p41.waitForSelector('.dlg.set .set-dlg',{timeout:3000}).catch(()=>{});await p41.waitForTimeout(400);
  const sw41=await e41(()=>{const d=document.querySelector('.dlg.set'),S=[...d.querySelectorAll('.set-sec')].map(s=>Math.round(s.getBoundingClientRect().left));return {w:Math.round(d.getBoundingClientRect().width),cols:new Set(S).size,stor:d.querySelector('.set-stor')?.textContent||'',keep:d.querySelector('select[aria-label="Keep documents for"]')?.value};});
  await SHOT(p41,'s-set.png');
  await p41.keyboard.press('Escape');
  ok('Settings grows with the window, its sections in two columns when there’s room (user report), with how long documents are kept and the space used',Math.abs(sw41.w-812)<2&&sw41.cols===2&&/ of .+%/.test(sw41.stor)&&sw41.keep==='90',sw41);
  await e41(()=>__f.Lib.setAuto(false));
  await e41(()=>{const p=__f.App.pages[0];__f.History.push('Add');p.objs.push({id:'bg1',type:'shape',shape:'rect',fill:'#aa3366',x:90,y:90,w:60,h:40,rot:0});__f.objsChanged(p);});
  await p41.click('#tabs .dtab:not(.on) .dt-name');await p41.waitForFunction(()=>__f.App.docName==='test.pdf'&&!!document.querySelector('#pages .pw canvas'),null,{timeout:10000});await p41.waitForTimeout(300);
  await e41(()=>{const p=__f.App.pages[0];__f.History.push('Add');p.objs.push({id:'bg2',type:'shape',shape:'rect',fill:'#3366aa',x:90,y:90,w:60,h:40,rot:0});__f.objsChanged(p);});
  const bf41=await e41(()=>document.querySelectorAll('#tabs .dt-dot').length);
  await p41.keyboard.press('Control+,');await p41.waitForSelector('.dlg .set-dlg');
  await p41.locator('.dlg .set-dlg label.chk',{hasText:'Save documents automatically'}).locator('input').check();
  await p41.locator('.dlg footer .btn.primary').click();await p41.waitForTimeout(2500);
  const af41=await e41(async()=>{const e=__f.Docs.list.find(x=>x.name==='pages.pdf'),st=await __f.LibDB.tx(['states'],'readonly',S=>S.states.get(e.id));return {dots:document.querySelectorAll('#tabs .dt-dot').length,parked:!!e.parked,dirty:!!e.parked?.dirty,saved:e.parked?.lib.ver===e.parked?.lib.saved,inState:!!st&&st.snap.pages.some(j=>j.includes('"bg1"')),front:__f.Lib.ver===__f.Lib.saved};});
  ok('turning autosave on saves the documents in the background too, not just the one in front (user report)',bf41===2&&af41.dots===0&&af41.parked&&!af41.dirty&&af41.saved&&af41.inState&&af41.front,[bf41,af41]);
  /* tabs, parking and saving (audit C4-1, C4-9, C4-2, C1-2): a third document, then clicks that race, a save that throws, a save that fails */
  const ids41=await e41(async()=>{await __f.newBlank();await new Promise(r=>setTimeout(r,500));const L=__f.Docs.list;return {x:L.find(e=>e.name==='test.pdf').id,y:L.find(e=>e.name==='pages.pdf').id,z:L.find(e=>e.name==='Untitled.pdf').id};});
  const sw41b=await e41(async I=>{await Promise.all([__f.Docs.activate(I.y),__f.Docs.activate(I.x)]);await new Promise(r=>setTimeout(r,300));const D=__f.Docs;
    return {front:__f.App.docId===I.y,open:D.list.filter(e=>!e.parked).map(e=>e.id).join()===I.y,rest:[I.x,I.z].every(i=>(D.entry(i).parked?.pages?.length||0)>0)};},ids41);
  ok('two quick clicks on tabs switch once: the first one wins and no tab is left empty (audit C4-1)',sw41b.front&&sw41b.open&&sw41b.rest,sw41b);
  const lo41=await e41(async I=>{const D=__f.Docs,real=__f.Out.save;let saves=0;__f.Out.save=async function(){saves++;};
    const front0=__f.App.docId;let a,d,b,onx,back,dl,back2;
    try{D.sw=true;try{a=await __f.Lib.open(I.x);await __f.Recent.download({id:I.x,name:'x'});d=saves;}finally{D.sw=false;}
      b=await __f.Lib.open(I.x);onx=__f.App.docId===I.x;await D.activate(I.y);await new Promise(r=>setTimeout(r,300));back=__f.App.docId===I.y;
      /* with the switch done, Home's Download on the background tab saves it once and brings the tab in front back */
      await __f.Recent.download({id:I.x,name:'x'});await new Promise(r=>setTimeout(r,300));dl=saves-d;back2=__f.App.docId===I.y;}
    finally{__f.Home.hide();__f.Out.save=real;}
    return {a,d,b,onx,front0:front0===I.y,back,dl,back2};},ids41);
  ok('Lib.open answers false while a tab switch is running, so Home’s Download saves nothing; with the switch done it opens the tab, and Download saves it once (audit review V2)',lo41.a===false&&lo41.d===0&&lo41.b===true&&lo41.onx&&lo41.front0&&lo41.back&&lo41.dl===1&&lo41.back2,lo41);
  const rc41=await e41(async I=>{const D=__f.Docs,p=__f.App.pages[0];
    __f.History.push('Add');p.objs.push({id:'rc1',type:'shape',shape:'rect',fill:'#aa3366',x:90,y:90,w:60,h:40,rot:0});__f.objsChanged(p);/* a save is pending */
    const n=D.list.length,a=D.activate(I.x),c=__f.newBlank();/* a tab switch waiting for the save, and a new blank document opened behind it */
    await Promise.all([a,c]);await new Promise(r=>setTimeout(r,400));
    const open=D.list.filter(e=>!e.parked).map(e=>e.id),r={n:D.list.length-n,front:__f.App.docId===I.x,open:open.join()===I.x,pages:__f.App.pages.length>0};
    await D.activate(I.y);await new Promise(r=>setTimeout(r,300));return r;},ids41);
  ok('opening something while a tab switch waits for a save cancels: the document the switch brought in stays whole, no dead tab (audit C4-1, review)',rc41.n===0&&rc41.front&&rc41.open&&rc41.pages,rc41);
  const pk41=await e41(async I=>{const D=__f.Docs,L=__f.Lib;
    for(const i of [I.x,I.z]){const st=D.entry(i).parked;st.dirty=true;st.lib.ver+=1;}
    const real=L.pack;let n=0;L.pack=function(){if(!n++) throw new Error('pack failed');return real.apply(this,arguments);};
    let thrown=null;try{await D.saveAll();}catch(x){thrown=String(x);}finally{L.pack=real;}
    const S=[I.x,I.z].map(i=>D.entry(i).parked.lib);
    return {thrown,errs:S.filter(l=>l.st==='error').length,saved:S.filter(l=>l.saved===l.ver).length};},ids41);
  ok('a document that throws while it is packed does not stop Save all: the rest are still saved (audit C4-9)',pk41.thrown===null&&pk41.errs===1&&pk41.saved===1,pk41);
  await e41(()=>__f.Docs.saveAll());
  const cl41=await e41(async I=>{const D=__f.Docs,st=D.entry(I.z).parked;st.dirty=true;st.lib.ver+=1;
    const real=__f.LibDB.tx;__f.LibDB.tx=()=>Promise.reject(new Error('disk full'));
    const pc=D.close(I.z);await new Promise(r=>setTimeout(r,600));
    const r={kept:D.has(I.z),front:__f.App.docId===I.z,dlg:/couldn’t be saved/.test(document.querySelector('.dlg')?.textContent||'')};
    window.__pc41=[pc,real];return r;},ids41);
  await p41.keyboard.press('Escape');
  await e41(async()=>{const [pc,real]=window.__pc41;await pc;__f.LibDB.tx=real;});
  ok('closing a background tab whose save fails asks instead of discarding the document (audit C4-2)',cl41.kept&&cl41.front&&cl41.dlg,cl41);
  await p41.waitForFunction(()=>__f.Lib.ver===__f.Lib.saved,null,{timeout:12000}).catch(()=>{});
  const bk41go=async which=>{
    const a=await e41(async I=>{const D=__f.Docs;await D.activate(I.x);const st=D.entry(I.y).parked;st.dirty=true;st.lib.ver+=1;
      window.__ac41=[];const a0=D._activate;window.__ao41=a0;D._activate=function(id){window.__ac41.push(id);return a0.apply(this,arguments);};
      const real=__f.LibDB.tx;__f.LibDB.tx=()=>Promise.reject(new Error('disk full'));
      window.__pb41=[D.close(I.y),real];await new Promise(r=>setTimeout(r,600));return {ask:D.entry(I.y)&&!D.entry(I.y).parked&&!!document.querySelector('.dlg')};},ids41);
    await e41(()=>{__f.LibDB.tx=window.__pb41[1];});
    await p41.click('.dlg button:has-text("'+which+'")');
    await e41(()=>window.__pb41[0]);await p41.waitForTimeout(300);
    const b=await e41(I=>{const D=__f.Docs;D._activate=window.__ao41;return {gone:!D.has(I.y),front:__f.App.docId===I.x,open:D.list.filter(e=>!e.parked).length,acts:window.__ac41.join()};},ids41);
    return [a,b];};
  const [bk41c,bk41d]=await bk41go('Cancel');
  ok('cancelling the close of a background tab that had to ask goes back to the document the user was in, and the tab stays (audit review S2)',bk41c.ask&&!bk41d.gone&&bk41d.front&&bk41d.open===1,[bk41c,bk41d]);
  const [bk41,bk41b]=await bk41go('Don’t save');
  ok('closing a background tab that had to ask goes back to the document the user was in (audit review)',bk41.ask&&bk41b.gone&&bk41b.front&&bk41b.open===1,[bk41,bk41b]);
  ok('... without bringing the closed tab’s neighbour to the front on the way (audit review S2)',bk41b.acts===ids41.y+','+ids41.x,bk41b);
  await e41(async I=>{await __f.Docs.close(I.z);await __f.Lib.remove(I.z);},ids41);await p41.waitForTimeout(300);
  const png41={name:'dot.png',mimeType:'image/png',buffer:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==','base64')};
  await p41.waitForFunction(()=>__f.Lib.ver===__f.Lib.saved&&!__f.App.dirty,null,{timeout:12000}).catch(()=>{});
  const n41=await e41(()=>__f.Docs.list.length),clean41=await e41(()=>!__f.App.dirty&&__f.Lib.ver===__f.Lib.saved);
  await p41.setInputFiles('#f-open',png41);await p41.click('.dlg button:has-text("Open as new document")');await p41.waitForSelector('.dlg button:has-text("Create PDF")');await p41.waitForFunction(()=>![...document.querySelectorAll('.dlg button')].find(x=>x.textContent.trim()==='Create PDF')?.disabled).catch(()=>{});/* in the page, so plain DOM: :has-text is Playwright's own */
  await p41.click('.dlg button:has-text("Create PDF")');await p41.waitForFunction(()=>__f.App.docName==='dot.pdf',null,{timeout:10000}).catch(()=>{});await p41.waitForTimeout(500);
  const im41=await e41(()=>({n:__f.Docs.list.length,open:__f.Docs.list.filter(e=>!e.parked).length,name:__f.App.docName}));
  ok('creating a PDF from images over a clean document parks it: no ghost tab (audit C1-2)',clean41&&im41.n===n41+1&&im41.open===1&&im41.name==='dot.pdf',[clean41,n41,im41]);
  const rm41=await e41(async()=>{
    const L=__f.Lib,id=__f.App.docId,keys=async()=>(await __f.LibDB.tx(['files'],'readonly',S=>S.files.getAllKeys(IDBKeyRange.bound(id+'/',id+'/￿'))))||[];
    await L.save();const before=(await keys()).length;
    await L.remove(id);const gone=(await keys()).length;
    L.changed();await L.save();const after=(await keys()).length;
    return {before,gone,after,rec:!!(await L.list()).find(d=>d.id===id)};});
  ok('saving a document that another browser tab removed writes its files again, so it can be opened (audit C4-4)',rm41.before>0&&rm41.gone===0&&rm41.after===rm41.before&&rm41.rec,rm41);
  await e41(async()=>{const id=__f.App.docId;await __f.Docs.close(id);await __f.Lib.remove(id);});await p41.waitForTimeout(300);
  await e41(async()=>{const e=__f.Docs.list.find(x=>x.name==='pages.pdf');if(e) await __f.Docs.close(e.id);});await p41.waitForTimeout(400);
  await e41(async()=>{__f.Home.show();await __f.Recent.render();});
  const more41=n=>e41(n=>{const r=[...document.querySelectorAll('#hdocs .hd-row[data-doc]')].find(r=>r.querySelector('.hd-tx b').textContent===n);r?.querySelector('.hd-more').click();return !!r;},n);
  await more41('pages.pdf');await p41.click('.menu button:has-text("Pin to the top")');await p41.waitForTimeout(600);
  const pn41=await e41(async()=>({pinned:[...document.querySelectorAll('#hdocs [data-g="pinned"] .hd-tx b')].map(b=>b.textContent),rec:(await __f.Lib.list()).find(d=>d.name==='pages.pdf')?.pinned,btn:!!document.querySelector('#hdocs [data-g="pinned"] .hd-pin.on')}));
  await p41.click('#hdocs [data-g="pinned"] .hd-open');await p41.waitForFunction(()=>__f.App.docName==='pages.pdf'&&!!document.querySelector('#pages .pw canvas'),null,{timeout:10000});
  await e41(()=>{const p=__f.App.pages[0];__f.History.push('Move');p.objs.find(o=>o.id==='bg1').x+=20;__f.objsChanged(p);});
  await p41.waitForFunction(()=>__f.Lib.st==='saved'&&__f.Lib.ver===__f.Lib.saved&&!__f.Lib.busy,null,{timeout:12000}).catch(()=>{});
  const ps41=await e41(async()=>(await __f.Lib.list()).find(d=>d.name==='pages.pdf')?.pinned);
  ok('a document is pinned from its menu: it lists under Pinned with its pin lit, and stays pinned when saved again',JSON.stringify(pn41.pinned)==='["pages.pdf"]'&&pn41.rec===true&&pn41.btn&&ps41===true,[pn41,ps41]);
  const rt41=await e41(async()=>{const f=__f,D=864e5,now=Date.now(),src=(await f.Lib.list()).find(d=>d.name==='test.pdf'),ids=[];
    for(const n of ['Old 1.pdf','Old 2.pdf','Old 3.pdf']) ids.push(await f.Lib.copy(src.id,n));
    const ages=[25,29.6,40];
    await f.LibDB.tx(['docs'],'readwrite',S=>ids.map((id,i)=>{const r=S.docs.get(id);r.onsuccess=()=>S.docs.put({...r.result,opened:now-ages[i]*D,edited:now-ages[i]*D});return r;}));
    f.Prefs.set('keepDays',30);f.Prefs.set('keepFrom',0);
    f.Home.show();await f.Recent.render();
    const w=n=>{const r=[...document.querySelectorAll('#hdocs .hd-row[data-doc]')].find(r=>r.querySelector('.hd-tx b').textContent===n);return r&&{cls:r.className,warn:r.querySelector('.hd-warn')?.textContent||''};};
    const before={o1:w('Old 1.pdf'),o2:w('Old 2.pdf')},n=await f.Lib.purge();
    return {before,n,after:(await f.Lib.list()).map(d=>d.name).sort()};});
  if(process.env.SHOTS) await SHOT(p41,'shot-keep.png');
  ok('documents near their removal date get colored warnings, and ones unused too long leave this browser, pinned and open ones staying',/w-soon/.test(rt41.before.o1?.cls||'')&&/Removed in 5 days/.test(rt41.before.o1?.warn||'')&&/w-now/.test(rt41.before.o2?.cls||'')&&/within a day/.test(rt41.before.o2?.warn||'')&&rt41.n===1&&!rt41.after.includes('Old 3.pdf')&&rt41.after.includes('Old 1.pdf')&&rt41.after.includes('pages.pdf')&&rt41.after.includes('test.pdf'),rt41);
  await e41(async()=>{__f.Prefs.set('keepDays',90);__f.Prefs.set('keepFrom',Date.now());__f.Home.show();await __f.Recent.render();document.querySelector('#hdocs .hd-open').focus();});
  await p41.keyboard.press('ArrowDown');const k41a=await e41(()=>[...document.querySelectorAll('#hdocs .hd-open')].indexOf(document.activeElement));
  await p41.keyboard.press('End');const k41b=await e41(()=>({i:[...document.querySelectorAll('#hdocs .hd-open')].indexOf(document.activeElement),n:document.querySelectorAll('#hdocs .hd-open').length,g:document.activeElement?.closest('.hd-grp')?.dataset.g}));
  await p41.keyboard.press('Delete');await p41.waitForSelector('.dlg',{timeout:3000}).catch(()=>{});
  const k41c=await e41(()=>document.querySelector('.dlg')?.textContent||'');
  await p41.keyboard.press('Escape');await p41.waitForTimeout(200);
  const ft41=await e41(()=>({foot:document.querySelector('#hdocs .hd-foot')?.textContent||'',left:document.querySelectorAll('#hdocs .hd-row[data-doc]').length}));
  ok('the list works from the keyboard: arrows, Home and End move between documents, Delete asks before removing one; a line under it tells the space used',k41a===1&&k41b.i===k41b.n-1&&k41b.g==='recent'&&/Remove from this browser\?/.test(k41c)&&/kept in this browser/.test(ft41.foot)&&ft41.left===k41b.n,[k41a,k41b,k41c.slice(0,60),ft41]);
  /* ----- Stage 7 part 4: the tour; the nitpicks after part 3 (user reports) ----- */
  for(const c of b.contexts()) await c.close().catch(()=>{});
  const p42=await b.newPage({viewport:{width:1600,height:900}});p42.on('pageerror',e=>errs.push(e.message));
  await p42.route('**/pdf-lib.min.js',r=>r.fulfill({path:PL,contentType:'text/javascript'}));
  const e42=(f,a)=>p42.evaluate(f,a);
  await p42.goto('http://127.0.0.1:'+HP+'/index.html');await p42.waitForFunction(()=>window.__f);await p42.waitForTimeout(2200);
  const fv42=await e42(()=>{const t=document.querySelector('.t-tour'),hint=document.querySelector('.tour-hint'),tr=t.getBoundingClientRect(),hr=hint.getBoundingClientRect();return {hint:getComputedStyle(hint).display!=='none',right:hr.left>=tr.right-2&&hr.left-tr.right<90,label:t.textContent};});
  await SHOT(p42,'s-tour-home.png');
  await p42.click('.t-tour');
  await p42.waitForFunction(()=>__f.App.docName==='Folio tour.pdf'&&!!document.querySelector('#pages .pw canvas'),null,{timeout:20000}).catch(()=>{});await p42.waitForTimeout(500);
  const tr42=await e42(async()=>{const s=[...__f.App.sources.values()][0],pdf=s.pdf,txt=async n=>(await (await pdf.getPage(n)).getTextContent()).items.map(i=>i.str).join(' ');
    const an5=await (await pdf.getPage(5)).getAnnotations(),an3=await (await pdf.getPage(3)).getAnnotations();
    return {n:__f.App.pages.length,t1:/Welcome to Folio/.test(await txt(1)),t2:/pelican/.test(await txt(2)),widgets:an5.filter(a=>a.subtype==='Widget').map(a=>a.fieldName).sort(),note:an3.some(a=>a.subtype==='Text'),rot8:(await pdf.getPage(8)).rotate,tourId:__f.Prefs.get('tourId',''),docId:__f.App.docId,seen:__f.Prefs.get('tourSeen',false)};});
  ok('on a first visit a doodled arrow points at Take a tour, which opens an 11-page tour: real text, form fields, a note, an upside-down page (user request)',fv42.hint&&fv42.right&&/Take a tour/.test(fv42.label)&&tr42.n===11&&tr42.t1&&tr42.t2&&JSON.stringify(tr42.widgets)==='["tour.agree","tour.color","tour.email","tour.name"]'&&tr42.note&&tr42.rot8===180&&tr42.tourId===tr42.docId&&tr42.seen,[fv42,tr42]);
  for(const n of [1,3,10]){await e42(n=>__f.goToPage(n),n-1);await p42.waitForTimeout(700);await SHOT(p42,`s-tour-p${n}.png`);}
  /* the practice box ends 51 pt under the '10 m' label: tourBox(c,214) ends at b.top-214 and the label is drawn at ly+9 with ly=b.top-172 (src/tour.js, TOUR_PRACTICE.annotate); the footer text sits at y=30, size 8, so its top is 38 */
  const ER_BOXGAP=214-172+9;
  const ta42=await e42(async()=>{const it=(await (await [...__f.App.sources.values()][0].pdf.getPage(3)).getTextContent()).items.filter(i=>i.str.trim()),y=re=>{const m=it.find(i=>re.test(i.str));return m?m.transform[5]:null;};
    return {eraser:it.map(i=>i.str).join(' ').replace(/\s+/g,' ').includes('Press E for the Eraser'),step:y(/Press E for the Eraser/),pen:y(/Choose Pen/),stamp:y(/Press M for Stamp/),practice:y(/Highlight this sentence/),scale:y(/^10 m$/),low:Math.min(...it.filter(i=>!/^(Folio tour|3)$/.test(i.str)).map(i=>i.transform[5]))};});
  /* EB3: the tour's own note is drawn on its page (it has an appearance stream) */
  await e42(()=>__f.goToPage(2));await p42.waitForTimeout(900);
  const nd42=await e42(()=>{const f=__f,n=f.FileCm.list.find(e=>e.sub==='Text'),p=f.App.pages[2],v=f.Viewer.views.get(p.id),cv=v&&v.canvas;
    if(!n||!cv) return {n:!!n,cv:!!cv};
    const vb=p.view,r=n.rect,a=f.nativeToClient(v,(r[0]+r[2])/2-vb[0]-6,vb[3]-(r[1]+r[3])/2-3),b=cv.getBoundingClientRect(),
      px=cv.getContext('2d').getImageData(Math.round((a.x-b.left)/b.width*cv.width),Math.round((a.y-b.top)/b.height*cv.height),1,1).data;
    return {rgb:[px[0],px[1],px[2]]};});
  ok('the tour’s note is drawn on its page in the note’s yellow (it has an appearance stream)',!!nd42.rgb&&nd42.rgb[0]>220&&nd42.rgb[1]>170&&nd42.rgb[1]<230&&nd42.rgb[2]<110,nd42);
  ok('the tour’s Annotate page has a step for the Eraser after the Pen’s, in order, and its practice area still ends above the footer (v1.2.2)',ta42.eraser&&ta42.pen>ta42.step&&ta42.step>ta42.stamp&&ta42.stamp>ta42.practice&&ta42.scale-ER_BOXGAP>38+8&&ta42.low>45,ta42);
  await e42(()=>{const p=__f.App.pages[0];__f.History.push('Add');p.objs.push({id:'tz1',type:'shape',shape:'rect',fill:'#aa3366',x:80,y:80,w:50,h:30,rot:0});__f.objsChanged(p);});
  await p42.waitForFunction(()=>__f.Lib.st==='saved'&&__f.Lib.ver===__f.Lib.saved&&!__f.Lib.busy,null,{timeout:12000}).catch(()=>{});
  const old42=await e42(()=>__f.App.docId);
  await e42(async()=>{__f.Home.show();await __f.Recent.render();});
  await e42(()=>{const r=[...document.querySelectorAll('#hdocs .hd-row[data-doc]')].find(r=>r.querySelector('.hd-tx b').textContent==='Folio tour.pdf');r.querySelector('.hd-more').click();});
  await p42.click('.menu button:has-text("Reset tour")');await p42.waitForSelector('.dlg footer .btn.primary');await p42.click('.dlg footer .btn.primary');
  await p42.waitForFunction(o=>__f.App.docName==='Folio tour.pdf'&&__f.App.docId!==o&&!!document.querySelector('#pages .pw canvas'),old42,{timeout:20000}).catch(()=>{});await p42.waitForTimeout(600);
  const rs42=await e42(async o=>({fresh:!__f.App.pages[0].objs.some(x=>x.id==='tz1'),id:__f.Prefs.get('tourId','')===__f.App.docId,oldGone:!(await __f.Lib.list()).some(d=>d.id===o),one:__f.Docs.list.filter(e=>e.name==='Folio tour.pdf').length}),old42);
  ok('Reset tour, in the tour’s own menu, brings a fresh copy in its place',rs42.fresh&&rs42.id&&rs42.oldGone&&rs42.one===1,rs42);
  await p42.keyboard.press('Control+,');await p42.waitForSelector('.dlg.set .pal-pick');await p42.waitForTimeout(600);
  const sp42a=await e42(()=>({sw:!!document.querySelector('.pal-pick .sw'),bar:document.querySelector('.set-stor .stbar-b')?.getAttribute('role'),txt:document.querySelector('.set-stor .stbar-t')?.textContent||'',app:getComputedStyle(document.querySelector('.dlg select.field')).appearance}));
  await p42.click('.pal-pick');await p42.waitForSelector('.menu');
  const sp42b=await e42(()=>document.querySelectorAll('.menu .sw').length);
  await SHOT(p42,'s-pal.png');
  await p42.click('.menu button:has-text("Harbor")');await p42.waitForTimeout(200);
  const sp42c=await e42(()=>({pal:document.documentElement.dataset.palette,label:document.querySelector('.pal-pick').textContent}));
  await p42.keyboard.press('Escape');await p42.waitForTimeout(200);
  await e42(()=>{__f.Palette.set('pencil');__f.Theme.set('dark');});
  const cs42=await e42(()=>{const s=document.createElement('select');s.className='field';document.body.append(s);const v=getComputedStyle(s).colorScheme;s.remove();return v;});
  await e42(()=>__f.Theme.set('light'));
  await e42(async()=>{__f.Home.show();await __f.Recent.render();});
  const hf42=await e42(()=>({bar:!!document.querySelector('#hdocs .hd-foot .stbar-b[role="progressbar"]'),txt:document.querySelector('#hdocs .hd-foot .stbar-t')?.textContent||''}));
  ok('Settings picks palettes by their swatches, storage shows as a bar with its share there and on the home page, and dropdowns draw their own arrow (user reports)',sp42a.sw&&sp42a.bar==='progressbar'&&/%/.test(sp42a.txt)&&sp42a.app==='none'&&sp42b===8&&sp42c.pal==='harbor'&&/Harbor/.test(sp42c.label)&&cs42==='dark'&&hf42.bar&&/%/.test(hf42.txt),[sp42a,sp42b,sp42c,cs42,hf42]);
  /* ----- After part 4 (user reports): dropdown arrows, the watermark's font, the Forms placement ghost ----- */
  const dd43=await e42(()=>{const sup=!!(window.CSS?.supports?.('selector(:open)')),s=document.createElement('select');s.className='field';s.append(new Option('a'),new Option('b'));document.body.append(s);
    let on=true,off=true;
    if(!sup){s.dispatchEvent(new MouseEvent('mousedown',{bubbles:true}));on=s.classList.contains('is-open');s.dispatchEvent(new Event('change',{bubbles:true}));off=!s.classList.contains('is-open');}
    s.remove();
    const rules=[...document.styleSheets].flatMap(x=>{try{return [...x.cssRules];}catch(e){return [];}}).map(r=>r.selectorText||'').filter(t=>/select\.field(:open|\.is-open)/.test(t)).length;
    return {sup,on,off,rules};});
  await p42.keyboard.press('Control+,');await p42.waitForSelector('.dlg.set .pal-pick');await p42.click('.pal-pick');await p42.waitForSelector('.menu');
  const pe43a=await e42(()=>document.querySelector('.pal-pick').getAttribute('aria-expanded'));
  await p42.click('.menu button:has-text("Blue pencil")');await p42.waitForTimeout(200);
  const pe43b=await e42(()=>document.querySelector('.pal-pick').getAttribute('aria-expanded'));
  await p42.keyboard.press('Escape');await p42.waitForTimeout(200);
  ok('dropdowns’ arrows turn up while their list is open, the palette picker’s too (user nitpick)',dd43.rules>=1&&dd43.on&&dd43.off&&pe43a==='true'&&pe43b==='false',[dd43,pe43a,pe43b]);
  await e42(()=>__f.Home.hide());await e42(()=>__f.setGroup('edit'));await p42.waitForTimeout(300);
  await p42.locator('button:visible',{hasText:'Watermark'}).first().click();await p42.waitForSelector('.dlg button:has-text("More fonts")',{timeout:4000});
  await p42.click('.dlg button:has-text("More fonts")');await p42.waitForSelector('.fp-list',{timeout:4000});
  await p42.locator('.fp-list').getByText('Carlito',{exact:true}).first().click();await p42.waitForTimeout(300);
  const wf43=await e42(()=>document.querySelector('.dlg .wm-fn')?.textContent||'');
  await SHOT(p42,'s-wm.png');
  await p42.click('.dlg footer .btn.primary');await p42.waitForTimeout(600);
  const wv43=await e42(()=>({tw:__f.App.wm?.tw,css:getComputedStyle(document.querySelector('#pages .wm-t')||document.body).fontFamily}));
  const [dl43]=await Promise.all([p42.waitForEvent('download',{timeout:30000}),p42.keyboard.press('Control+e')]);
  const PDFL=require(PL),pd43=await PDFL.PDFDocument.load(require('fs').readFileSync(await dl43.path())),bf43=[];
  for(const pg of pd43.getPages()){const F=pg.node.Resources()?.lookup(PDFL.PDFName.of('Font'));if(F) for(const [,v] of F.entries()){const fd=pd43.context.lookup(v);bf43.push(String(fd.get(PDFL.PDFName.of('BaseFont'))));}}
  ok('the watermark’s font can come from More fonts…, and the downloaded PDF has it (user request)',/Carlito/.test(wf43)&&wv43.tw==='carlito'&&/Folio Carlito/.test(wv43.css)&&bf43.some(n=>/Carlito/.test(n)),[wf43,wv43,[...new Set(bf43)]]);
  await e42(()=>__f.setGroup('forms'));await p42.waitForTimeout(200);await p42.keyboard.press('t');await p42.waitForTimeout(150);
  const pr43=await e42(()=>{const r=document.querySelectorAll('#pages .pw')[__f.App.cur].getBoundingClientRect();return {x:Math.round(r.left+r.width/2),y:Math.round(r.top+Math.min(r.height,600)/3)};});
  await p42.mouse.move(pr43.x,pr43.y);await p42.mouse.move(pr43.x+5,pr43.y+5);await p42.waitForTimeout(120);
  const gh43=await e42(()=>{const g=document.querySelector('.form-ghost'),r=g?.getBoundingClientRect();return g&&{shown:getComputedStyle(g).display!=='none',x:Math.round(r.left),y:Math.round(r.top),w:Math.round(r.width),label:g.textContent};});
  await SHOT(p42,'s-ghost.png');
  await p42.mouse.move(4,300,{steps:3});await p42.waitForTimeout(120);
  const gh43b=await e42(()=>getComputedStyle(document.querySelector('.form-ghost')).display);
  await p42.keyboard.press('Escape');
  ok('with a field tool, a see-through field follows the pointer where a click would put it (user request)',!!gh43?.shown&&Math.abs(gh43.x-(pr43.x+5))<3&&Math.abs(gh43.y-(pr43.y+5))<3&&gh43.w>20&&/Text field/.test(gh43.label)&&gh43b==='none',[pr43,gh43,gh43b]);
  /* ----- Stage 7 part 5a: watermarks in thumbnails (user report); backing everything up to one file ----- */
  for(const c of b.contexts()) await c.close().catch(()=>{});
  const p50=await b.newPage({viewport:{width:1500,height:900}});p50.on('pageerror',e=>errs.push(e.message));
  const e50=(f,a)=>p50.evaluate(f,a);
  await p50.goto('http://127.0.0.1:'+HP+'/index.html');await p50.waitForFunction(()=>window.__f);
  const [fc50]=await Promise.all([p50.waitForEvent('filechooser'),p50.click('#hmain .tile[data-act="open"]')]);
  await fc50.setFiles(path.join(D7,'pages.pdf'));
  await p50.waitForFunction(()=>__f.App.pages.length===6&&!!document.querySelector('#pages .pw canvas'),null,{timeout:15000});
  await e50(()=>{const f=__f;f.History.push('Watermark');
    f.App.wm={kind:'text',text:'DRAFT',font:'sans',bold:true,size:0,color:'#C62828',opacity:0.6,rot:45,mode:'behind',pages:''};
    f.App.hf={top:{l:'',c:'Quarterly',r:''},bot:{l:'',c:'',r:''},size:10,font:'sans',margin:36,pages:'',start:1,bates:{prefix:'',start:1,digits:6}};
    f.markDirty();f.WM.all();f.HF.all();});
  await p50.waitForTimeout(600);
  const th50=await e50(()=>({wm:[...document.querySelectorAll('#thumbs .ly-wm .wm-t')].map(e=>e.textContent),hf:document.querySelectorAll('#thumbs .ly-hf .hf-t').length,pg:document.querySelectorAll('#pages .ly-wm .wm-t').length}));
  await SHOT(p50,'s-wm-thumbs.png');
  await e50(()=>__f.setGroup('organize'));await p50.waitForTimeout(900);
  const og50=await e50(()=>document.querySelectorAll('#org .ly-wm .wm-t').length);
  await SHOT(p50,'s-wm-org.png');
  await e50(()=>__f.setGroup('view'));await p50.waitForTimeout(300);
  ok('the watermark and the header show in the sidebar’s thumbnails and Organize’s grid, not only on the pages (user report)',th50.wm.length===6&&th50.wm.every(t=>t==='DRAFT')&&th50.hf===6&&th50.pg>=1&&og50===6,[th50,og50]);
  await p50.waitForFunction(()=>__f.Lib.st==='saved'&&__f.Lib.ver===__f.Lib.saved&&!__f.Lib.busy,null,{timeout:12000}).catch(()=>{});
  const red50=()=>e50(async()=>{const t=(await __f.Lib.list())[0]?.thumb;if(!t) return -1;const m=await createImageBitmap(t),c=document.createElement('canvas');c.width=m.width;c.height=m.height;const x=c.getContext('2d');x.drawImage(m,0,0);const d=x.getImageData(0,0,c.width,c.height).data;let n=0;for(let i=0;i<d.length;i+=4) if(d[i]-d[i+1]>50&&d[i]-d[i+2]>50) n++;return n;});
  const rd50=await red50(),id50=await e50(()=>__f.App.docId);
  await e50(async id=>{await __f.Docs.close(id);
    const c=document.createElement('canvas');c.width=150;c.height=194;const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,150,194);const bl=await new Promise(r=>c.toBlob(r,'image/jpeg',0.8));
    await __f.LibDB.tx(['docs'],'readwrite',S=>{const r=S.docs.get(id);r.onsuccess=()=>{const o={...r.result,thumb:bl};delete o.thumbV;S.docs.put(o);};return r;});},id50);
  const rd50b=await red50();
  await e50(id=>{__f.Lib.open(id);},id50);
  let rd50c=0;for(let i=0;i<25&&rd50c<30;i++){await p50.waitForTimeout(300);rd50c=await red50();}
  const tv50=await e50(async id=>(await __f.Lib.list()).find(d=>d.id===id)?.thumbV,id50);
  ok('the home page’s thumbnail has the watermark too, and one made before this fix is drawn again when its document opens',rd50>30&&rd50b===0&&rd50c>30&&tv50===3,[rd50,rd50b,rd50c,tv50]);
  await e50(()=>{__f.UserFonts.dialog();});await p50.waitForSelector('.dlg .uf-dlg');
  const [fc5a]=await Promise.all([p50.waitForEvent('filechooser'),p50.click('.dlg button:has-text("Add fonts")')]);await fc5a.setFiles(E.font('DejaVuSansMono.ttf'));
  await p50.waitForFunction(()=>__f.UserFonts.list.length===1,null,{timeout:10000}).catch(()=>{});
  await p50.click('.dlg footer .btn.primary');await p50.waitForTimeout(200);
  await e50(async id=>{__f.Prefs.set('author','Ada Lovelace');__f.Sigs.add({kind:'sig',url:'data:image/png;base64,iVBORw0KGgo=',w:120,h:40});
    await __f.OcrData.put('eng',new Uint8Array([0x1f,0x8b,8,0,1,2,3,4,5,6]));await __f.Lib.pin(id,true);},id50);
  await p50.keyboard.press('Control+,');await p50.waitForSelector('.dlg.set button:has-text("Back up everything")');
  const st50=await e50(()=>document.querySelector('.dlg.set .bk-last')?.textContent||'');
  await SHOT(p50,'s-set-backup.png');
  await p50.click('.dlg.set button:has-text("Back up everything")');await p50.waitForSelector('.dlg.bk .bk-part');await p50.waitForTimeout(200);
  const bd50=await e50(()=>[...document.querySelectorAll('.dlg.bk .bk-part')].map(r=>[r.querySelector('b').textContent,r.querySelector('small').textContent,r.querySelector('input').checked]));
  await SHOT(p50,'s-backup.png');
  await p50.click('.dlg.bk .bk-part:has-text("Text recognition") input');
  const [dl5a]=await Promise.all([p50.waitForEvent('download',{timeout:30000}),p50.click('.dlg.bk footer .btn.primary')]);
  const z50=path.join(D7,'backup.zip');await dl5a.saveAs(z50);await p50.waitForTimeout(400);
  const af50=await e50(()=>({toast:[...document.querySelectorAll('.toast')].map(t=>t.textContent).join(' | '),at:__f.Prefs.get('backupAt',0),last:document.querySelector('.dlg.set .bk-last')?.textContent||'',bk:!!document.querySelector('.dlg.bk')}));
  require('fs').writeFileSync(path.join(D7,'bkchk.py'),`import zipfile,json,sys
z=zipfile.ZipFile(sys.argv[1]);m=json.loads(z.read('manifest.json'));d=m['documents'][0];st=json.loads(z.read(d['state']));s=json.loads(z.read('settings.json'))
print(json.dumps({'first':z.namelist()[:2],'bad':z.testzip(),'stored':all(i.compress_type==0 for i in z.infolist()),'v':m['v'],'kind':m['folio'],'n':len(m['documents']),'name':d['name'],'pinned':d.get('pinned'),
 'files':[[f['key'][:2],f['type'],z.read(f['path'])[:5].decode('latin1')] for f in d['files']],'thumb':z.read(d['thumb'])[:3].hex(),'wm':json.loads(st['snap']['wm'])['text'],
 'author':s.get('author'),'sigs':len(s.get('sigs',[])),'fonts':[[f['family'],f['path'][-4:],z.read(f['path'])[:4].hex()] for f in m['fonts']],'ocr':[[o['lang'],o['path']] for o in m['ocr']],'readme':z.read('README.txt').decode('utf-8')[:30]}))
`);
  const zf50=JSON.parse(PYX([`${path.join(D7,'bkchk.py')}`,`${z50}`]).toString());
  ok('Back up everything makes one zip: a manifest, the pinned document with its PDF, state and thumbnail, the font, the settings with the signature, and the language ticked, uncompressed and intact',
    /^Folio backup \d{4}-\d\d-\d\d\.zip$/.test(dl5a.suggestedFilename())&&zf50.first.join()==='manifest.json,README.txt'&&zf50.bad===null&&zf50.stored&&zf50.v===1&&zf50.kind==='backup'&&zf50.n===1&&zf50.name==='pages.pdf'&&zf50.pinned===true&&zf50.files.some(f=>f[0]==='s/'&&f[1]==='application/pdf'&&f[2]==='%PDF-')&&zf50.thumb==='ffd8ff'&&zf50.wm==='DRAFT'&&zf50.author==='Ada Lovelace'&&zf50.sigs===1&&zf50.fonts.length===1&&/DejaVu Sans Mono/.test(zf50.fonts[0][0])&&zf50.fonts[0][1]==='.ttf'&&zf50.fonts[0][2]==='00010000'&&JSON.stringify(zf50.ocr)==='[["eng","ocr/eng.traineddata.gz"]]'&&/backup of Folio/.test(zf50.readme),[dl5a.suggestedFilename(),zf50]);
  ok('the dialog shows what goes in (the languages unticked: Folio can download them again), Settings says when the last backup was, and a toast names the file',
    bd50.length===4&&/^1 document, /.test(bd50[0][1])&&bd50[0][2]&&/DejaVu Sans Mono/.test(bd50[1][1])&&/1 signature/.test(bd50[2][1])&&/English/.test(bd50[3][1])&&!bd50[3][2]&&/Not backed up/.test(st50)&&!af50.bk&&af50.at>0&&/just now/.test(af50.last)&&/Backed up to Folio backup/.test(af50.toast),[bd50,st50,af50]);
  await p50.keyboard.press('Escape');
  /* ----- Stage 7 part 5b: restoring a backup; the tour comes back as the tour (user request); Organize, then Home (user report) ----- */
  await p50.route('**/pdf-lib.min.js',r=>r.fulfill({path:PL,contentType:'text/javascript'}));
  await e50(()=>{__f.Tour.fresh();});
  await p50.waitForFunction(()=>__f.App.docName==='Folio tour.pdf'&&__f.Prefs.get('tourId','')===__f.App.docId,null,{timeout:20000}).catch(()=>{});
  await p50.waitForFunction(()=>__f.Lib.st==='saved'&&__f.Lib.ver===__f.Lib.saved&&!__f.Lib.busy,null,{timeout:12000}).catch(()=>{});
  await e50(async()=>{__f.Palette.set('harbor');const g=new Uint8Array(1500);g[0]=0x1f;g[1]=0x8b;await __f.OcrData.put('eng',g);});
  await p50.keyboard.press('Control+,');await p50.waitForSelector('.dlg.set button:has-text("Back up everything")');
  await p50.click('.dlg.set button:has-text("Back up everything")');await p50.waitForSelector('.dlg.bk .bk-part');
  await p50.click('.dlg.bk .bk-part:has-text("Text recognition") input');
  const [dl51]=await Promise.all([p50.waitForEvent('download',{timeout:30000}),p50.click('.dlg.bk footer .btn.primary')]);
  const z51=path.join(D7,'backup2.zip');await dl51.saveAs(z51);
  const ids51=await e50(async()=>(await __f.Lib.list()).map(d=>d.id).sort());
  for(const c of b.contexts()) await c.close().catch(()=>{});
  const p52=await b.newPage({viewport:{width:1500,height:900}});p52.on('pageerror',e=>errs.push(e.message));
  const e52=(f,a)=>p52.evaluate(f,a),saved52=()=>p52.waitForFunction(()=>__f.Lib.st==='saved'&&__f.Lib.ver===__f.Lib.saved&&!__f.Lib.busy,null,{timeout:12000}).catch(()=>{});
  await p52.goto('http://127.0.0.1:'+HP+'/index.html');await p52.waitForFunction(()=>window.__f);await p52.waitForTimeout(300);
  const emp52=await e52(()=>!!document.querySelector('.hd-empty .hd-e-bk button'));
  const [fc52]=await Promise.all([p52.waitForEvent('filechooser'),p52.click('#hmain .tile[data-act="open"]')]);
  await fc52.setFiles(path.join(D7,'test.pdf'));
  await p52.waitForFunction(()=>__f.App.pages.length===2&&!!document.querySelector('#pages .pw canvas'),null,{timeout:15000});
  await e52(()=>__f.Prefs.set('author','Local Person'));
  await e52(()=>__f.setGroup('organize'));await p52.waitForTimeout(500);
  await p52.click('#b-home');await p52.waitForTimeout(400);
  const oh52=await e52(()=>{const t=document.querySelector('#hmain .tile[data-act="open"]'),r=t.getBoundingClientRect(),el=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return {vis:getComputedStyle(document.querySelector('#welcome')).visibility,hit:!!el&&t.contains(el),home:__f.Home.on};});
  await SHOT(p52,'s-org-home.png');
  await e52(()=>__f.Home.hide());await e52(()=>__f.setGroup('view'));await p52.waitForTimeout(200);
  ok('going home from Organize shows the home page, not a blank desk (user report)',oh52.vis==='visible'&&oh52.hit&&oh52.home,oh52);
  await saved52();
  const loc52=await e52(()=>__f.App.docId);
  const pick52=async()=>{await p52.keyboard.press('Control+,');await p52.waitForSelector('.dlg.set button:has-text("Restore from a backup")');
    const [fc]=await Promise.all([p52.waitForEvent('filechooser'),p52.click('.dlg.set button:has-text("Restore from a backup")')]);
    await fc.setFiles(z51);await p52.waitForSelector('.dlg.rs .bk-doc');await p52.waitForTimeout(200);};
  const seen52=()=>e52(()=>({made:document.querySelector('.dlg.rs .rs-made')?.textContent||'',parts:[...document.querySelectorAll('.dlg.rs .bk-part')].map(r=>[r.querySelector('b').textContent,r.querySelector('small').textContent,r.querySelector('input').checked]),
    docs:[...document.querySelectorAll('.dlg.rs .bk-doc')].map(r=>[r.querySelector('.bk-dn').textContent,r.querySelector('small').textContent,r.querySelector('input').checked]),set:!!document.querySelector('.dlg.set'),btn:document.querySelector('.dlg.rs footer .btn:last-child').textContent,warn:document.querySelector('.dlg.rs .bk-warn:not([hidden])')?.textContent||'',note:document.querySelector('.dlg.rs .bk-mode .set-note')?.textContent||''}));
  const done52=async()=>{await p52.click('.dlg.rs footer .btn:last-child');await p52.waitForFunction(()=>!document.querySelector('.dlg.rs'),null,{timeout:20000}).catch(()=>{});await p52.waitForTimeout(600);};
  await pick52();const pv52=await seen52();
  await SHOT(p52,'s-restore.png');
  await done52();
  const r52=await e52(async a=>{const L=await __f.Lib.list(),pg=L.find(d=>d.name==='pages.pdf'),t=L.find(d=>d.name==='Folio tour.pdf');
    return {n:L.length,ids:L.map(d=>d.id).sort(),local:L.some(d=>d.id===a),pinned:!!pg?.pinned,thumb:!!pg?.thumb,tour:!!t&&__f.Prefs.get('tourId','')===t.id,
      fonts:__f.UserFonts.list.map(f=>f.family),author:__f.Prefs.get('author',''),sigs:__f.Sigs.all().length,ocr:await __f.OcrData.has('eng'),pal:document.documentElement.dataset.palette||'',
      keep:Date.now()-(+__f.Prefs.get('keepFrom',0)||0)<60000,home:__f.Home.on,open:__f.App.docId===a,toast:[...document.querySelectorAll('.toast')].map(t=>t.textContent).join(' | ')};},loc52);
  await e52(async()=>{await __f.Recent.render();});
  await e52(()=>{const r=[...document.querySelectorAll('#hdocs .hd-row[data-doc]')].find(r=>r.querySelector('.hd-tx b').textContent==='Folio tour.pdf');r.querySelector('.hd-more').click();});
  await p52.waitForSelector('.menu');
  const rt52=await e52(()=>[...document.querySelectorAll('.menu button')].some(b=>/Reset tour/.test(b.textContent)));
  await p52.keyboard.press('Escape');
  ok('Restore from a backup shows what’s inside (from Settings, which closes; an empty home page offers it too), then adds it: documents kept pinned with thumbnails, the font, settings applied at once, the signature, the language',
    emp52&&!pv52.set&&/backup2\.zip, made /.test(pv52.made)&&pv52.parts.length===4&&/^2 documents, /.test(pv52.parts[0][1])&&pv52.parts.every(p=>p[2])&&/DejaVu Sans Mono/.test(pv52.parts[1][1])&&/1 signature/.test(pv52.parts[2][1])&&/English/.test(pv52.parts[3][1])&&pv52.docs.length===2&&pv52.docs.every(d=>/^Not in this browser, edited /.test(d[1])&&d[2])&&pv52.btn==='Restore'&&!pv52.warn
    &&r52.n===3&&ids51.every(i=>r52.ids.includes(i))&&r52.local&&r52.pinned&&r52.thumb&&r52.fonts.includes('DejaVu Sans Mono')&&r52.author==='Ada Lovelace'&&r52.sigs===1&&r52.ocr&&r52.pal==='harbor'&&r52.keep&&r52.home&&r52.open&&/Restored 2 documents, 1 font, the settings and 1 language/.test(r52.toast),[emp52,pv52,r52]);
  ok('the restored tour is the tour again, with Reset tour in its menu (user request)',r52.tour&&rt52,[r52.tour,rt52]);
  const pid52=await e52(async()=>(await __f.Lib.list()).find(d=>d.name==='pages.pdf').id);
  await e52(id=>{__f.Lib.open(id);},pid52);
  await p52.waitForFunction(()=>__f.App.pages.length===6&&__f.App.docName==='pages.pdf',null,{timeout:15000}).catch(()=>{});
  const wm52=await e52(()=>__f.App.wm?.text||'');
  await e52(()=>{const p=__f.App.pages[0];__f.History.push('Add');p.objs.push({id:'rz1',type:'shape',shape:'rect',fill:'#3366aa',x:60,y:60,w:40,h:30,rot:0});__f.objsChanged(p);});
  await saved52();
  await pick52();const pv53=await seen52();await done52();
  const r53=await e52(async id=>({mem:__f.App.pages[0].objs.some(o=>o.id==='rz1'),kept:JSON.stringify(await __f.LibDB.tx(['states'],'readonly',S=>S.states.get(id))).includes('rz1'),front:__f.App.docName}),pid52);
  ok('restoring again keeps what’s newer here: the backup’s older copy and the same tour start unticked, and the open document stays as it is',wm52==='DRAFT'&&pv53.docs.some(d=>d[0]==='pages.pdf'&&/^Older than the copy here/.test(d[1])&&!d[2])&&pv53.docs.some(d=>d[0]==='Folio tour.pdf'&&/^The same as the copy here/.test(d[1])&&!d[2])&&/already here/.test(pv53.parts[1][1])&&r53.mem&&r53.kept,[wm52,pv53.docs,pv53.parts[1],r53]);
  await pick52();
  await p52.click('.dlg.rs button:has-text("Replace what")');await p52.waitForTimeout(150);
  const pv54=await seen52();
  await SHOT(p52,'s-restore-replace.png');
  await done52();
  const r54=await e52(async a=>{const L=await __f.Lib.list(),pg=L.find(d=>d.name==='pages.pdf');return {n:L.length,local:L.some(d=>d.id===a),open:__f.Docs.list.length,edit:!!pg&&JSON.stringify(await __f.LibDB.tx(['states'],'readonly',S=>S.states.get(pg.id))).includes('rz1'),tour:__f.Prefs.get('tourId','')===L.find(d=>d.name==='Folio tour.pdf')?.id};},loc52);
  ok('Replace what’s here says what goes, closes the open documents, and leaves exactly the backup’s documents',pv54.btn==='Replace and restore'&&/The 3 documents and 1 font kept here now are removed once the backup is read/.test(pv54.note)&&/2 open documents are closed first/.test(pv54.warn)&&pv54.docs.every(d=>d[2]&&/^edited /.test(d[1]))&&r54.n===2&&!r54.local&&r54.open===0&&!r54.edit&&r54.tour,[pv54,r54]);
  const r55=await e52(async()=>{const L=await __f.Lib.list(),bad={M:{documents:[{id:L[0].id,name:'Unreadable',state:'s.json',files:[]},{id:'zz-other',name:'Other',state:'t.json',files:[]}],fonts:[]},tour:null,has:()=>false,get:async()=>{throw new Error('the file is damaged');}};
    const R=await __f.Backup.apply(bad,{replace:true,docsPart:true,docs:[{id:L[0].id},{id:'zz-other'}],fonts:false,settings:false,langs:false},L),after=await __f.Lib.list();return {before:L.length,after:after.length,bad:R.bad.length,docs:R.docs,kept:R.keptHere};});
  ok('Replace reads the backup before removing anything: when a document can’t be read, no document here is removed, whatever its id (audit C4-3, R2)',r55.before===2&&r55.after===2&&r55.bad===2&&r55.docs===0&&r55.kept,r55);
  const r55f=await e52(async()=>{const f=__f.UserFonts.list[0],n0=__f.UserFonts.list.length;if(!f) return {n0};
    const {bytes,...meta}=f,bad={M:{documents:[],fonts:[{...meta,id:'zz-font',path:'fonts/x.ttf'}]},tour:null,has:()=>false,get:async()=>{throw new Error('the file is damaged');}};
    const R=await __f.Backup.apply(bad,{replace:true,docsPart:false,docs:[],fonts:true,settings:false,langs:false},[]);
    return {n0,n1:__f.UserFonts.list.length,same:__f.UserFonts.list.some(x=>x.id===f.id),bad:R.bad.length,kept:R.keptHere};});
  ok('Replace with fonts reads every font before clearing: a font that can’t be read leaves the fonts here (R3)',r55f.n0>=1&&r55f.n1===r55f.n0&&r55f.same&&r55f.bad===1&&r55f.kept,r55f);
  const r55x=await e52(async()=>{const enc=new TextEncoder(),L=await __f.Lib.list(),f=__f.UserFonts.list[0];if(!f) return {nofont:true};
    const {bytes,...meta}=f,out={};
    /* a damaged font, every document read: the documents here stay (S4) */
    const a={M:{documents:[{id:'zz-s4a',name:'Fine',state:'s.json',files:[]}],fonts:[{...meta,id:'zz-s4f',path:'fonts/bad.ttf'}]},tour:null,has:()=>false,get:async p=>{if(/^fonts/.test(p)) throw new Error('the font is damaged');return enc.encode('{}');}};
    const Ra=await __f.Backup.apply(a,{replace:true,docsPart:true,docs:[{id:'zz-s4a'}],fonts:true,settings:false,langs:false},L),La=await __f.Lib.list();
    out.a={kept:L.every(d=>La.some(x=>x.id===d.id)),flag:Ra.keptHere,n:La.length-L.length};
    await __f.LibDB.tx(['docs','states','files'],'readwrite',S=>{S.docs.delete('zz-s4a');S.states.delete('zz-s4a');});
    /* a damaged document, the fonts read: the fonts here stay (S4) */
    const b={M:{documents:[{id:'zz-s4b',name:'Broken',state:'bad.json',files:[]}],fonts:[{...meta,id:'zz-s4g',key:'zz-s4-key',path:'fonts/ok.ttf'}]},tour:null,has:()=>false,get:async p=>{if(/^fonts/.test(p)) return bytes;throw new Error('the document is damaged');}};
    const Rb=await __f.Backup.apply(b,{replace:true,docsPart:true,docs:[{id:'zz-s4b'}],fonts:true,settings:false,langs:false},L);
    out.b={local:__f.UserFonts.list.some(x=>x.id===f.id),flag:Rb.keptHere,got:Rb.fonts};
    await __f.UserFonts.tx('readwrite',s=>s.delete('zz-s4g'));await __f.UserFonts.load();
    /* one font damaged, one under another id with a local font's family and style: one record of that style afterwards (S6) */
    const c={M:{documents:[],fonts:[{...meta,id:'zz-s6g',path:'fonts/ok.ttf'},{...meta,id:'zz-s6b',key:'zz-s6-key',path:'fonts/bad.ttf'}]},tour:null,has:()=>false,get:async p=>{if(/bad/.test(p)) throw new Error('the font is damaged');return bytes;}};
    const Rc=await __f.Backup.apply(c,{replace:true,docsPart:false,docs:[],fonts:true,settings:false,langs:false},[]);
    out.c={same:__f.UserFonts.list.filter(x=>x.key===f.key&&x.st===f.st).length,id:__f.UserFonts.list.some(x=>x.id==='zz-s6g'),gone:!__f.UserFonts.list.some(x=>x.id===f.id),bad:Rc.bad.length};
    return out;});
  ok('Replace is one rule for the whole restore: a damaged font keeps the documents here, a damaged document keeps the fonts here, and a font that came back leaves no twin (S4, S6)',!r55x.nofont&&r55x.a.kept&&r55x.a.flag&&r55x.a.n===1&&r55x.b.local&&r55x.b.flag&&r55x.b.got===1&&r55x.c.same===1&&r55x.c.id&&r55x.c.gone&&r55x.c.bad===1,r55x);
  const r55note=await e52(async()=>{/* the result dialog as the user sees it, for a restore that left something out and kept what is here */
    const P=__f.Backup.result({docs:1,fonts:0,settings:false,langs:0,bad:['Broken (the document is damaged)'],keptHere:true});
    await new Promise(r=>setTimeout(r,300));
    const d=document.querySelector('.dlg'),o={bad:[...d.querySelectorAll('.bk-bad li')].map(x=>x.textContent),notes:[...d.querySelectorAll('.set-note')].map(x=>x.textContent)};
    d.querySelector('footer .btn:last-child').click();await P;return o;});
  ok('the note after a damaged restore names documents and fonts, not everything here (T3)',r55note.bad.length===1&&r55note.notes.length===2&&/document/.test(r55note.notes[1])&&/font/.test(r55note.notes[1])&&/removed/.test(r55note.notes[1])&&!/^Nothing was removed/.test(r55note.notes[1]),r55note);
  const r55n=await e52(async()=>{const enc=new TextEncoder(),L=await __f.Lib.list(),ok1={M:{documents:[{id:'work/1',name:'Slash',state:'s.json',files:[]},{id:5,name:'Number',state:'s.json',files:[]}],fonts:[]},tour:null,has:()=>false,get:async()=>enc.encode('{}')};
    const R=await __f.Backup.apply(ok1,{replace:true,docsPart:true,docs:[{id:'work/1'},{id:5}],fonts:false,settings:false,langs:false},L),after=(await __f.Lib.list()).map(d=>d.id);
    await __f.LibDB.tx(['docs','states','files'],'readwrite',S=>{for(const k of ['work/1',5]){S.docs.delete(k);S.states.delete(k);}});
    return {docs:R.docs,after,left:(await __f.Lib.list()).length};});
  ok('Replace keeps a restored document whose id has a slash or is a number (NC1)',r55n.docs===2&&r55n.after.length===2&&r55n.after.includes('work/1')&&r55n.after.includes(5)&&r55n.left===0,r55n);
  PYX([`-c`,`import zipfile,sys;s=zipfile.ZipFile(sys.argv[1]);d=zipfile.ZipFile(sys.argv[2],'w',zipfile.ZIP_DEFLATED);[d.writestr('Folio backup/'+n,s.read(n)) for n in s.namelist()];d.close()`,`${z51}`,`${path.join(D7,'rezip.zip')}`]);
  const rz52=await e52(async()=>{const f=new File([await (await fetch('rezip.zip')).blob()],'rezip.zip'),B=await __f.Backup.read(f),d=B.M.documents[0],st=JSON.parse(new TextDecoder().decode(await B.get(d.state)));
    const msg=async x=>{try{await __f.Backup.read(x);return 'read';}catch(e){return e.message;}};
    return {n:B.M.documents.length,pages:st.snap.pages.length,tour:!!B.tour,notBk:await msg(new File([__f.zipStore([{name:'notes.txt',data:new TextEncoder().encode('hi')}])],'x.zip')),notZip:await msg(new File([new Uint8Array(100)],'y.zip'))};});
  ok('a backup unzipped and zipped again (compressed, in a folder) still reads; a zip without Folio’s manifest, or a file that isn’t a zip, is refused with a message',rz52.n===2&&rz52.pages>0&&rz52.tour&&/isn’t a Folio backup/.test(rz52.notBk)&&/isn’t a zip/.test(rz52.notZip),rz52);
  /* ----- Stage 7 part 6a: password protection; deleting all data (user request) ----- */
  for(const c of b.contexts()) await c.close().catch(()=>{});
  const p60=await b.newPage({viewport:{width:1500,height:900}});p60.on('pageerror',e=>errs.push(e.message));
  await p60.route('**/pdf-lib.min.js',r=>r.fulfill({path:PL,contentType:'text/javascript'}));
  const e60=(f,a)=>p60.evaluate(f,a);
  await p60.goto('http://127.0.0.1:'+HP+'/index.html');await p60.waitForFunction(()=>window.__f);
  const [fc6a]=await Promise.all([p60.waitForEvent('filechooser'),p60.click('#hmain .tile[data-act="open"]')]);
  await fc6a.setFiles(path.join(D7,'test.pdf'));
  await p60.waitForFunction(()=>__f.App.pages.length===2&&!!document.querySelector('#pages .pw canvas'),null,{timeout:15000});
  await e60(()=>__f.setGroup('export'));await p60.waitForTimeout(200);
  await p60.click('#strip [data-act="protect"]');await p60.waitForSelector('.dlg.pw');
  await p60.fill('.dlg.pw input[aria-label="Password"]','Open sesame 1');await p60.fill('.dlg.pw input[aria-label="Password again"]','Open sesame 2');
  await p60.click('.dlg.pw .pw-t-res input');
  await p60.fill('.dlg.pw input[aria-label="Permissions password"]','Owner pw 2');
  await p60.click('.dlg.pw button:has-text("Low quality only")');await p60.selectOption('.dlg.pw select','comment');await p60.click('.dlg.pw .pw-copy input');
  await SHOT(p60,'s-pw.png');
  await p60.click('.dlg.pw footer .btn.primary');await p60.waitForTimeout(200);
  const mm60=await e60(()=>({open:!!document.querySelector('.dlg.pw'),toast:[...document.querySelectorAll('.toast')].map(t=>t.textContent).join(' | ')}));
  await p60.fill('.dlg.pw input[aria-label="Password again"]','Open sesame 1');
  await p60.click('.dlg.pw footer .btn.primary');await p60.waitForTimeout(200);
  const st60=await e60(()=>({prot:__f.App.protect,pw:!!__f.App.pw,chip:!document.querySelector('#pw-st').hidden}));
  await p60.waitForFunction(()=>__f.Lib.st==='saved'&&__f.Lib.ver===__f.Lib.saved&&!__f.Lib.busy,null,{timeout:12000}).catch(()=>{});
  const lb60=await e60(async()=>{const s=await __f.LibDB.tx(['states'],'readonly',S=>S.states.get(__f.App.docId));return {kept:/"restrict":true/.test(s?.snap?.protect||''),leak:/Open sesame|Owner pw/.test(JSON.stringify(s))};});
  const [dl60]=await Promise.all([p60.waitForEvent('download',{timeout:30000}),p60.keyboard.press('Control+e')]);
  const f60=path.join(D7,'protected.pdf');await dl60.saveAs(f60);
  require('fs').writeFileSync(path.join(D7,'pwchk.py'),`import pikepdf,pypdfium2 as pdfium,json,sys
f=sys.argv[1];o={}
try:
  pikepdf.open(f);o['nopw']='opened'
except pikepdf.PasswordError:
  o['nopw']='refused'
q=pikepdf.open(f,password=sys.argv[2]);e=q.encryption;a=q.allow
o.update({'R':e.R,'V':e.V,'P':e.P,'user':q.user_password_matched,'owner':q.owner_password_matched,'check':q.check_pdf_syntax(),'allow':{k:bool(getattr(a,k)) for k in ['print_lowres','print_highres','modify_annotation','modify_form','modify_assembly','modify_other','extract','accessibility']}})
if len(sys.argv)>3:
  o['owner2']=pikepdf.open(f,password=sys.argv[3]).owner_password_matched
d=pdfium.PdfDocument(f,password=sys.argv[2]);o['n']=len(d);o['text']=d[0].get_textpage().get_text_range()[:40]
print(json.dumps(o))
`);
  const pw60=JSON.parse(PYX([`${path.join(D7,'pwchk.py')}`,`${f60}`,`Open sesame 1`,`Owner pw 2`]).toString());
  const pj60=await e60(async()=>{const d=new Uint8Array(await (await fetch('protected.pdf')).arrayBuffer());let no='opened';try{await pdfjsLib.getDocument({data:d.slice()}).promise;}catch(e){no=e?.name||'error';}
    const doc=await pdfjsLib.getDocument({data:d.slice(),password:'Open sesame 1'}).promise,t=(await (await doc.getPage(1)).getTextContent()).items.map(i=>i.str).join(' ');return {no,n:doc.numPages,t:/Quarterly review/.test(t)};});
  ok('Protect with a password: mismatched passwords are refused; then the download is AES-256 (qpdf finds no problems): no password, no file; the open password gives the limits (low-quality printing, comments and forms, no copying), the permissions password everything; pdfium and PDF.js read the text',
    mm60.open&&/don’t match/.test(mm60.toast)&&st60.prot?.open&&st60.prot?.restrict&&st60.pw&&st60.chip&&pw60.nopw==='refused'&&pw60.R===6&&pw60.V===5&&pw60.user&&!pw60.owner&&pw60.owner2&&pw60.check.length===0
    &&JSON.stringify(pw60.allow)==='{"print_lowres":true,"print_highres":false,"modify_annotation":true,"modify_form":true,"modify_assembly":false,"modify_other":false,"extract":false,"accessibility":true}'&&pw60.n===2&&/Quarterly review/.test(pw60.text)&&pj60.no==='PasswordException'&&pj60.n===2&&pj60.t,[mm60,st60,pw60,pj60]);
  ok('the choices are kept with the document, the passwords never are',lb60.kept&&!lb60.leak,lb60);
  await e60(()=>{__f.Out.extract([__f.App.pages[1]]);});await p60.waitForSelector('.dlg footer .btn.primary');
  const [dl6a]=await Promise.all([p60.waitForEvent('download',{timeout:30000}),p60.click('.dlg footer .btn.primary')]);
  const f62q=path.join(D7,'extract.pdf');await dl6a.saveAs(f62q);
  const pw62=JSON.parse(PYX([`${path.join(D7,'pwchk.py')}`,`${f62q}`,`Open sesame 1`]).toString());
  await e60(()=>{__f.App.pw=null;});
  await p60.keyboard.press('Control+e');await p60.waitForSelector('.dlg.pw .bk-warn');
  const ag60=await e60(()=>({title:document.querySelector('.dlg.pw header').textContent,res:document.querySelector('.dlg.pw .pw-t-res input').checked,print:document.querySelector('.dlg.pw .seg [aria-checked="true"]')?.textContent}));
  await p60.keyboard.press('Escape');await p60.waitForTimeout(200);
  await p60.click('#pw-st');await p60.waitForSelector('.dlg.pw');
  await p60.click('.dlg.pw footer button:has-text("Remove protection")');await p60.waitForTimeout(200);
  const rm60=await e60(()=>({prot:__f.App.protect,hidden:document.querySelector('#pw-st').hidden}));
  const [dl61]=await Promise.all([p60.waitForEvent('download',{timeout:30000}),p60.keyboard.press('Control+e')]);
  const f61=path.join(D7,'open.pdf');await dl61.saveAs(f61);
  const op61=PYX([`-c`,`import pikepdf,sys;q=pikepdf.open(sys.argv[1]);print(q.is_encrypted)`,`${f61}`]).toString().trim();
  ok('extracted pages are protected too; after reopening, a download asks for the passwords again with the choices kept; Remove protection makes plain files again',pw62.nopw==='refused'&&pw62.n===1&&ag60.title==='Type the passwords again'&&ag60.res&&ag60.print==='Low quality only'&&rm60.prot===null&&rm60.hidden&&op61==='False',[pw62,ag60,rm60,op61]);
  await e60(async()=>{__f.Prefs.set('author','Wipe Me');const g=new Uint8Array(1500);g[0]=0x1f;g[1]=0x8b;await __f.OcrData.put('eng',g);});
  await p60.keyboard.press('Control+,');await p60.waitForSelector('.dlg.set button:has-text("Delete all data")');
  await p60.click('.dlg.set button:has-text("Delete all data")');await p60.waitForSelector('.dlg.wipe input');await p60.waitForTimeout(150);
  const wp60=await e60(()=>({dis:document.querySelector('.dlg.wipe footer .btn.danger').disabled,text:document.querySelector('.dlg.wipe .body').textContent,set:!!document.querySelector('.dlg.set')}));
  await SHOT(p60,'s-wipe.png');
  await p60.fill('.dlg.wipe input','delete all my folio data');
  const wp60b=await e60(()=>document.querySelector('.dlg.wipe footer .btn.danger').disabled);
  await p60.fill('.dlg.wipe input','');await p60.type('.dlg.wipe input','Delete all my Folio data');
  const wp60c=await e60(()=>document.querySelector('.dlg.wipe footer .btn.danger').disabled);
  await Promise.all([p60.waitForEvent('load',{timeout:20000}),p60.click('.dlg.wipe footer .btn.danger')]);
  await p60.waitForFunction(()=>window.__f);await p60.waitForTimeout(900);
  const af60=await e60(async()=>({docs:(await __f.Lib.list()).length,author:__f.Prefs.get('author',''),ocr:await __f.OcrData.has('eng'),keys:Object.keys(localStorage).filter(k=>k.startsWith('folio:')),toast:[...document.querySelectorAll('.toast')].map(t=>t.textContent).join(' | ')}));
  ok('Delete all data (user request): Settings closes, the dialog says what goes, and only the sentence typed exactly (capitals count) deletes every document, setting and language, starting afresh',
    wp60.dis&&!wp60.set&&/1 document/.test(wp60.text)&&/English language data/.test(wp60.text)&&wp60b&&!wp60c&&af60.docs===0&&af60.author===''&&!af60.ocr&&!af60.keys.includes('folio:author')&&/was deleted/.test(af60.toast),[wp60,wp60b,wp60c,af60]);
  /* ----- Stage 7 part 6b: protected PDFs read properly, their protection kept ----- */
  PYX([`-c`,`
import pikepdf,sys
d=sys.argv[1];g=pikepdf.ObjectStreamMode.generate
for n,R,aes,u,o,al,om in [('prot2',2,False,'u1','o1',dict(extract=False),pikepdf.ObjectStreamMode.preserve),('prot4',4,True,'u1','o1',dict(extract=False),g),('prot6',6,True,'u1','o1',dict(print_highres=False),g),('lim6',6,True,'','o2',dict(extract=False,modify_other=False,modify_assembly=False),g)]:
  p=pikepdf.open(d+'/test.pdf');p.save(d+'/'+n+'.pdf',encryption=pikepdf.Encryption(user=u,owner=o,R=R,aes=aes,metadata=R>=4,allow=pikepdf.Permissions(**al)),object_stream_mode=om)
`,`${D7}`]);
  for(const c of b.contexts()) await c.close().catch(()=>{});
  const p65=await b.newPage({viewport:{width:1500,height:900}});p65.on('pageerror',e=>errs.push(e.message));
  await p65.route('**/pdf-lib.min.js',r=>r.fulfill({path:PL,contentType:'text/javascript'}));
  const e65=(f,a)=>p65.evaluate(f,a);
  await p65.goto('http://127.0.0.1:'+HP+'/index.html');await p65.waitForFunction(()=>window.__f);
  const dl65=async name=>{const [d]=await Promise.all([p65.waitForEvent('download',{timeout:30000}),p65.keyboard.press('Control+e')]);const f=path.join(D7,name);await d.saveAs(f);await p65.waitForTimeout(150);return f;};
  const chk65=(f,pw,pw2)=>JSON.parse(PYX([`${path.join(D7,'pwchk.py')}`,`${f}`,`${pw}`,...(pw2?[pw2]:[])]).toString());
  const R65={};
  for(const [f,pw] of [['prot2.pdf','u1'],['prot4.pdf','u1'],['prot6.pdf','u1']]){
    const [fc]=await Promise.all([p65.waitForEvent('filechooser'),p65.click('#hmain .tile[data-act="open"]')]);await fc.setFiles(path.join(D7,f));
    await p65.waitForSelector('.dlg input[type="password"]',{timeout:10000});await p65.fill('.dlg input[type="password"]',pw);await p65.click('.dlg footer .btn.primary');
    await p65.waitForFunction(n=>__f.App.docName===n&&__f.App.pages.length===2,f,{timeout:15000});
    await p65.waitForFunction(()=>{const s=__f.App.sources.get(__f.App.primary);return !!s?.decd&&!!__f.App.pw;},null,{timeout:15000}).catch(()=>{});
    const st=await e65(()=>{const s=__f.App.sources.get(__f.App.primary);return {prot:__f.App.protect,auth:s.decd?.auth,err:String(s.decd?.err||''),R:s.decd?.sec?.R,chip:!document.querySelector('#pw-st').hidden};});
    const out=await dl65('out-'+f);
    const toast=await e65(()=>[...document.querySelectorAll('.toast')].map(t=>t.textContent).join(' | '));
    let o1='refused';try{PYX([`-c`,`import pikepdf,sys;pikepdf.open(sys.argv[1],password='o1')`,`${out}`],{stdio:'ignore'});o1='opened';}catch(e){}
    R65[f]={st,c:chk65(out,'u1'),o1,pict:/as a picture/.test(toast)};
    await e65(()=>__f.Home.show());await p65.waitForTimeout(150);
  }
  const ok65=Object.entries(R65).every(([f,r])=>r.st.auth==='user'&&r.st.prot?.open&&r.st.prot?.restrict&&r.st.prot?.lock&&r.st.chip&&r.c.nopw==='refused'&&r.c.R===6&&r.c.user&&!r.c.owner&&r.c.check.length===0&&/Quarterly review/.test(r.c.text)&&r.c.n===2&&r.o1===(f==='prot6.pdf'?'opened':'refused')&&!r.pict);
  ok('protected PDFs (RC4 40-bit, AES-128 and AES-256, with object streams) are decrypted in Folio: downloads keep their text instead of becoming pictures, and keep the open password and the author’s limits, now in AES-256 (an AES-256 file keeps its author’s permissions password too)',
    ok65&&R65['prot2.pdf'].st.R===2&&R65['prot4.pdf'].st.R===4&&R65['prot6.pdf'].st.R===6&&!R65['prot2.pdf'].c.allow.extract&&!R65['prot4.pdf'].c.allow.extract&&R65['prot6.pdf'].c.allow.print_lowres&&!R65['prot6.pdf'].c.allow.print_highres&&R65['prot6.pdf'].c.allow.extract,R65);
  const [fc66]=await Promise.all([p65.waitForEvent('filechooser'),p65.click('#hmain .tile[data-act="open"]')]);await fc66.setFiles(path.join(D7,'prot4.pdf'));
  await p65.waitForSelector('.dlg input[type="password"]',{timeout:10000});await p65.fill('.dlg input[type="password"]','o1');await p65.click('.dlg footer .btn.primary');
  await p65.waitForFunction(()=>__f.App.pages.length===2&&!!__f.App.pw,null,{timeout:15000}).catch(()=>{});
  const ow66=await e65(()=>({prot:__f.App.protect,pw:__f.App.pw}));
  const f66q=await dl65('owner-prot4.pdf'),c66=chk65(f66q,'u1','o1');
  ok('opened with its permissions password, a protected PDF is fully yours: the limits unlock, and downloads keep both passwords (the open one recovered from it)',ow66.prot&&!ow66.prot.lock&&ow66.pw?.user==='u1'&&ow66.pw?.owner==='o1'&&c66.user&&c66.owner2&&!c66.allow.extract&&/Quarterly review/.test(c66.text),[ow66,c66]);
  await e65(()=>__f.Home.show());await p65.waitForTimeout(150);
  const [fc67q]=await Promise.all([p65.waitForEvent('filechooser'),p65.click('#hmain .tile[data-act="open"]')]);await fc67q.setFiles(path.join(D7,'lim6.pdf'));
  await p65.waitForFunction(()=>__f.App.docName==='lim6.pdf'&&__f.App.pages.length===2,null,{timeout:15000});
  await p65.waitForFunction(()=>!!__f.App.sources.get(__f.App.primary)?.decd,null,{timeout:15000}).catch(()=>{});
  const f67=await dl65('lim-out.pdf'),c67=chk65(f67,'');
  await p65.click('#pw-st');await p65.waitForSelector('.dlg.pw .pw-lock');
  const lk67=await e65(()=>({note:document.querySelector('.dlg.pw .pw-lock .set-note').textContent,res:document.querySelector('.dlg.pw .pw-t-res input').disabled,rm:document.querySelector('.dlg.pw footer button.danger')?.hidden}));
  await SHOT(p65,'s-pw-lock.png');
  await p65.fill('.dlg.pw .pw-lock input','wrong');await p65.click('.dlg.pw .pw-lock button');await p65.waitForTimeout(400);
  const lk67b=await e65(()=>({lock:!document.querySelector('.dlg.pw .pw-lock').hidden,toast:[...document.querySelectorAll('.toast')].map(t=>t.textContent).join(' | ')}));
  await p65.fill('.dlg.pw .pw-lock input','o2');await p65.click('.dlg.pw .pw-lock button');await p65.waitForTimeout(500);
  const lk67c=await e65(()=>({lock:!document.querySelector('.dlg.pw .pw-lock').hidden,rm:document.querySelector('.dlg.pw footer button.danger')?.hidden,res:document.querySelector('.dlg.pw .pw-t-res input').disabled}));
  await p65.click('.dlg.pw footer button:has-text("Remove protection")');await p65.waitForTimeout(200);
  const f68=await dl65('lim-plain.pdf');
  const pl68=PYX([`-c`,`import pikepdf,sys;q=pikepdf.open(sys.argv[1]);print(q.is_encrypted)`,`${f68}`]).toString().trim();
  ok('a file only limited by its author opens without a password and downloads keep its limits; Protect shows them locked, refuses a wrong permissions password, and after the right one they can be removed',
    c67.nopw==='opened'&&!c67.allow.extract&&!c67.allow.modify_assembly&&!c67.allow.modify_other&&/Quarterly review/.test(c67.text)&&/no copying/.test(lk67.note)&&lk67.res&&lk67.rm&&lk67b.lock&&/isn’t the file’s permissions password/.test(lk67b.toast)&&!lk67c.lock&&!lk67c.rm&&!lk67c.res&&pl68==='False',[c67,lk67,lk67b,lk67c,pl68]);
  /* ----- After stage 7 part 6b (user request): Folio's own copy follows the protection; printing (user request, before stage 8) ----- */
  PYX([`-c`,`
import pikepdf,sys
d=sys.argv[1]
p=pikepdf.open(d+'/test.pdf');p.save(d+'/open7.pdf',encryption=pikepdf.Encryption(user='u7',owner='u7',R=6,aes=True))
p=pikepdf.open(d+'/test.pdf');p.save(d+'/noprint.pdf',encryption=pikepdf.Encryption(user='',owner='o9',R=6,aes=True,allow=pikepdf.Permissions(print_lowres=False,print_highres=False)))
`,`${D7}`]);
  for(const c of b.contexts()) await c.close().catch(()=>{});
  const p70=await b.newPage({viewport:{width:1500,height:900}});p70.on('pageerror',e=>errs.push(e.message));
  await p70.route('**/pdf-lib.min.js',r=>r.fulfill({path:PL,contentType:'text/javascript'}));
  const e70=(f,a)=>p70.evaluate(f,a),saved70=()=>p70.waitForFunction(()=>__f.Lib.st==='saved'&&__f.Lib.ver===__f.Lib.saved&&!__f.Lib.busy,null,{timeout:15000}).catch(()=>{});
  const tile70=async(f,pw)=>{const [fc]=await Promise.all([p70.waitForEvent('filechooser'),p70.click('#hmain .tile[data-act="open"]')]);await fc.setFiles(path.join(D7,f));
    if(pw){await p70.waitForSelector('.dlg input[type="password"]',{timeout:10000});await p70.fill('.dlg input[type="password"]',pw);await p70.click('.dlg footer .btn.primary');}
    await p70.waitForFunction(n=>__f.App.docName===n&&__f.App.pages.length>0&&!!document.querySelector('#pages .pw canvas'),f,{timeout:15000});};
  const reopen70=async(name,pw)=>{await p70.reload();await p70.waitForFunction(()=>window.__f);await e70(async()=>{await __f.Recent.render();});
    await e70(n=>{[...document.querySelectorAll('#hdocs .hd-row[data-doc]')].find(r=>r.querySelector('.hd-tx b').textContent===n).querySelector('.hd-open').click();},name);
    let asked=false;
    try{await p70.waitForSelector('.dlg input[type="password"]',{timeout:2500});asked=true;}catch(e){}
    if(asked&&pw){await p70.fill('.dlg input[type="password"]',pw);await p70.click('.dlg footer .btn.primary');}
    await p70.waitForFunction(n=>__f.App.docName===n&&__f.App.pages.length>0,name,{timeout:15000}).catch(()=>{});
    return asked;};
  await p70.goto('http://127.0.0.1:'+HP+'/index.html');await p70.waitForFunction(()=>window.__f);
  await tile70('open7.pdf','u7');
  await p70.waitForFunction(()=>!!__f.App.pw,null,{timeout:15000}).catch(()=>{});
  await saved70();
  const lk70=await e70(async()=>(await __f.Lib.list()).find(d=>d.name==='open7.pdf'));
  await p70.click('#pw-st');await p70.waitForSelector('.dlg.pw');
  await p70.click('.dlg.pw footer button:has-text("Remove protection")');
  await p70.waitForFunction(()=>!__f.App.protect&&!document.getElementById('app').classList.contains('busy'),null,{timeout:15000}).catch(()=>{});await saved70();
  const asked70=await reopen70('open7.pdf','u7');
  const rm70=await e70(async()=>{const s=__f.App.sources.get(__f.App.primary),r=(await __f.Lib.list()).find(d=>d.name==='open7.pdf');return {enc:s.encrypted,prot:__f.App.protect,thumb:!!r?.thumb,locked:!!r?.locked};});
  ok('removing the protection removes it from Folio’s copy too: reopened, it asks for no password, and its thumbnail is back (user request)',lk70?.locked&&!lk70?.thumb&&!asked70&&rm70.enc===false&&rm70.prot===null&&rm70.thumb&&!rm70.locked,[lk70&&{locked:lk70.locked,thumb:!!lk70.thumb},asked70,rm70]);
  await e70(()=>__f.Home.show());await p70.waitForTimeout(150);
  await tile70('test.pdf',null);
  await p70.click('#rail [data-group="export"]');await p70.click('#strip [data-act="protect"]');await p70.waitForSelector('.dlg.pw');
  await p70.fill('.dlg.pw input[aria-label="Password"]','New pw 9');await p70.fill('.dlg.pw input[aria-label="Password again"]','New pw 9');
  await p70.click('.dlg.pw footer .btn.primary');
  await p70.waitForFunction(()=>!!__f.App.protect&&!document.getElementById('app').classList.contains('busy')&&__f.App.sources.get(__f.App.primary).encrypted,null,{timeout:15000}).catch(()=>{});await saved70();
  const encIn75=()=>e70(async()=>{const k=`${__f.App.docId}/s/${__f.App.primary}`,v=await __f.LibDB.tx(['files'],'readonly',S=>S.files.get(k)),u=v instanceof Blob?new Uint8Array(await v.arrayBuffer()):new Uint8Array(v||[]);return {mem:__f.App.sources.get(__f.App.primary).encrypted,stored:new TextDecoder('latin1').decode(u).includes('/Encrypt')};});
  const enc75=await encIn75();
  await e70(()=>__f.History.undoNow());
  await p70.waitForFunction(()=>!__f.App.protect&&!document.getElementById('app').classList.contains('busy')&&!__f.App.sources.get(__f.App.primary).encrypted,null,{timeout:15000}).catch(()=>{});await saved70();
  const und75=await encIn75();
  await e70(()=>__f.History.redoNow());
  await p70.waitForFunction(()=>!!__f.App.protect&&!document.getElementById('app').classList.contains('busy')&&__f.App.sources.get(__f.App.primary).encrypted,null,{timeout:15000}).catch(()=>{});await saved70();
  const red75=await encIn75();
  ok('undo and redo of a password change update Folio’s stored copy too (audit C4-5)',enc75.mem&&enc75.stored&&!und75.mem&&!und75.stored&&red75.mem&&red75.stored,[enc75,und75,red75]);
  const idle75=()=>p70.waitForFunction(()=>!document.getElementById('app').classList.contains('busy'),null,{timeout:15000}).catch(()=>{});
  await e70(()=>{__f.History.undoNow();__f.History.redoNow();__f.History.undoNow();});/* a redo and an undo in quick succession (audit R5) */
  await p70.waitForTimeout(600);await idle75();await p70.waitForTimeout(600);await idle75();await saved70();
  const race75=await encIn75();
  ok('a quick redo then undo of a password change leaves Folio’s stored copy matching the document (R5)',race75.mem===false&&race75.stored===false&&(await e70(()=>!__f.App.protect)),race75);
  await e70(()=>__f.History.redoNow());
  await p70.waitForFunction(()=>!!__f.App.protect&&!document.getElementById('app').classList.contains('busy')&&__f.App.sources.get(__f.App.primary).encrypted,null,{timeout:15000}).catch(()=>{});await saved70();
  await p70.click('#rail [data-group="export"]');await p70.click('#strip [data-act="protect"]');await p70.waitForSelector('.dlg.pw');
  const pre75=await e70(()=>({pw:!!__f.App.pw}));
  await p70.click('.dlg.pw footer button:has-text("Remove protection")');
  await p70.waitForFunction(()=>!__f.App.protect&&!document.getElementById('app').classList.contains('busy')&&!__f.App.sources.get(__f.App.primary).encrypted,null,{timeout:15000}).catch(()=>{});await saved70();
  const gone75=await encIn75();
  await p70.click('#rail [data-group="export"]');await p70.click('#strip [data-act="protect"]');await p70.waitForSelector('.dlg.pw');
  const pre75b=await e70(()=>({u:[...document.querySelectorAll('.dlg.pw input[type="password"]')].map(i=>i.value),pw:!!__f.App.pw}));/* SN3: a removed password isn't filled in again */
  await p70.click('.dlg.pw footer button:has-text("Cancel")');await p70.waitForFunction(()=>!document.querySelector('.dlg.pw'),null,{timeout:5000}).catch(()=>{});
  ok('the Protect dialog after Remove protection doesn’t fill in the removed password (SN3)',pre75b.pw&&pre75b.u.length>=2&&pre75b.u.every(v=>v===''),pre75b);
  await e70(()=>__f.History.undoNow());
  await p70.waitForFunction(()=>!!__f.App.protect&&!document.getElementById('app').classList.contains('busy')&&__f.App.sources.get(__f.App.primary).encrypted,null,{timeout:15000}).catch(()=>{});await saved70();
  const back75=await encIn75();
  ok('undoing Remove protection encrypts Folio’s stored copy again (R6)',pre75.pw&&!gone75.mem&&!gone75.stored&&back75.mem&&back75.stored,[pre75,gone75,back75]);
  const lim75=await e70(async()=>{const pw0=__f.App.pw.user;__f.History.push('Change password');__f.App.protect={open:false,restrict:true,print:'high',edit:'any',copy:true};__f.App.pw={user:'',owner:'Own pw 5'};await __f.Protect.store();__f.markDirty();
    __f.History.undoNow();await new Promise(r=>setTimeout(r,300));await __f.Protect.q;
    const s=__f.App.sources.get(__f.App.primary);return {pw0,user:__f.App.pw.user,open:!!__f.App.protect?.open,enc:s.encrypted,pass:s.password};});
  await idle75();await saved70();
  const miss75=await e70(()=>{const keep=__f.App.pw;__f.App.pw={user:''};const m=__f.Protect.missing();__f.App.pw=keep;return m;});
  ok('undoing a change to limits only brings the open password back, and an empty open password counts as missing (S5)',lim75.open&&lim75.user===lim75.pw0&&lim75.pw0==='New pw 9'&&lim75.enc&&lim75.pass==='New pw 9'&&miss75,[lim75,miss75]);
  const t1c=await e70(async()=>{/* T1/T2: the passwords live with the undo entries, not in snapshots */
    const H=__f.History,keepU=[...H.undo],keepR=[...H.redo],pwA=__f.App.pw,wait=()=>new Promise(r=>setTimeout(r,300));
    H.push('Edit T1');__f.App.pw={...pwA,user:'T1 pw b'};await __f.Protect.store();/* a password-only change: no undo step */
    H.undoNow();await wait();await __f.Protect.q;
    const s=__f.App.sources.get(__f.App.primary),r1={user:__f.App.pw.user,pass:s.password};
    __f.App.pw={...pwA,user:'T1 typed'};H.push('Edit T1b');__f.App.pw={...pwA,user:'T1 typed 2'};H.undoNow();const r3=__f.App.pw.user;
    H.undo=keepU;H.redo=keepR;H.ui();__f.App.pw=pwA;await __f.Protect.store();await wait();await __f.Protect.q;
    return {r1,r3};});
  await idle75();await saved70();
  ok('undoing an unrelated edit keeps a changed password (T1)',t1c.r1.user==='T1 pw b'&&t1c.r1.pass==='T1 pw b'&&t1c.r3==='T1 typed 2',t1c);
  await e70(()=>{const L=__f.Lib,real=__f.LibDB.tx;let first=true;window.__sv76=real;
    __f.LibDB.tx=async function(){if(first&&arguments[1]==='readwrite'&&arguments[0].includes('files')){first=false;__f.History.undoNow();await new Promise(r=>setTimeout(r,400));}/* the password is undone once the save has packed the encrypted bytes, before it writes them */return real.apply(this,arguments);};
    L.stored.delete(`${__f.App.docId}/s/${__f.App.primary}`);L.changed();L.save();});
  await p70.waitForFunction(()=>!__f.App.protect&&!__f.App.sources.get(__f.App.primary).encrypted,null,{timeout:15000}).catch(()=>{});
  await p70.waitForFunction(()=>__f.Lib.ver===__f.Lib.saved&&__f.Lib.st==='saved',null,{timeout:15000}).catch(()=>{});await p70.waitForTimeout(600);
  await p70.waitForFunction(()=>__f.Lib.ver===__f.Lib.saved&&__f.Lib.st==='saved',null,{timeout:15000}).catch(()=>{});
  await e70(()=>{__f.LibDB.tx=window.__sv76;});
  const mid76=await encIn75();
  await e70(()=>__f.History.redoNow());
  await p70.waitForFunction(()=>!!__f.App.protect&&!document.getElementById('app').classList.contains('busy')&&__f.App.sources.get(__f.App.primary).encrypted,null,{timeout:15000}).catch(()=>{});await saved70();
  const back76=await encIn75();
  ok('undoing a password while a save is in flight does not leave the old bytes stored (audit review R4)',!mid76.mem&&!mid76.stored&&back76.mem&&back76.stored,[mid76,back76]);
  const asked71=await reopen70('test.pdf','New pw 9');
  await p70.waitForFunction(()=>!!__f.App.pw,null,{timeout:15000}).catch(()=>{});
  const st71=await e70(()=>({pw:__f.App.pw?.user,prot:!!__f.App.protect?.open}));
  const [dl71]=await Promise.all([p70.waitForEvent('download',{timeout:30000}),p70.keyboard.press('Control+e')]);
  const f71=path.join(D7,'reopened.pdf');await dl71.saveAs(f71);
  const c71=JSON.parse(PYX([`${path.join(D7,'pwchk.py')}`,`${f71}`,`New pw 9`]).toString());
  ok('setting a password reaches Folio’s copy too: reopened, it asks for that password, which then serves downloads without asking again',asked71&&st71.pw==='New pw 9'&&st71.prot&&c71.nopw==='refused'&&c71.user&&/Quarterly review/.test(c71.text),[asked71,st71,c71]);
  await p70.click('#pw-st');await p70.waitForSelector('.dlg.pw');
  await p70.click('.dlg.pw .pw-t-res input');await p70.fill('.dlg.pw input[aria-label="Permissions password"]','Perm 8');
  await p70.click('.dlg.pw button:has-text("Low quality only")');await p70.click('.dlg.pw footer .btn.primary');
  await p70.waitForFunction(()=>__f.App.protect?.restrict&&!document.getElementById('app').classList.contains('busy'),null,{timeout:15000}).catch(()=>{});await saved70();
  await p70.reload();await p70.waitForFunction(()=>window.__f);await e70(async()=>{await __f.Recent.render();});
  await e70(()=>{[...document.querySelectorAll('#hdocs .hd-row[data-doc]')].find(r=>r.querySelector('.hd-tx b').textContent==='test.pdf').querySelector('.hd-more').click();});
  await p70.waitForSelector('.menu');
  const dlP73=p70.waitForEvent('download',{timeout:30000});
  await p70.click('.menu button:has-text("Download")');
  await p70.waitForSelector('.dlg input[type="password"]',{timeout:10000});await p70.fill('.dlg input[type="password"]','New pw 9');await p70.click('.dlg footer .btn.primary');
  const dl73=await dlP73,f73=path.join(D7,'home-dl.pdf');await dl73.saveAs(f73);
  const pwd73=await e70(()=>!!document.querySelector('.dlg.pw'));
  const c73=JSON.parse(PYX([`${path.join(D7,'pwchk.py')}`,`${f73}`,`New pw 9`,`Perm 8`]).toString());
  ok('Download from the home page’s ⋯ menu on a protected document asks only for its password, then downloads it with the same passwords and limits (user report)',!pwd73&&c73.nopw==='refused'&&c73.user&&c73.owner2&&c73.allow.print_lowres&&!c73.allow.print_highres&&/Quarterly review/.test(c73.text),[pwd73,c73]);
  /* T2: a document with limits only, stored and reopened from the library, asks for the permissions password again */
  await e70(()=>__f.Home.show());await p70.waitForTimeout(150);
  await tile70('form.pdf',null);
  await p70.click('#rail [data-group="export"]');await p70.click('#strip [data-act="protect"]');await p70.waitForSelector('.dlg.pw');
  await p70.click('.dlg.pw .pw-t-open input');await p70.click('.dlg.pw .pw-t-res input');await p70.fill('.dlg.pw input[aria-label="Permissions password"]','Owner T2 secret');
  await p70.click('.dlg.pw footer .btn.primary');
  await p70.waitForFunction(()=>__f.App.protect?.restrict&&!document.getElementById('app').classList.contains('busy'),null,{timeout:15000}).catch(()=>{});await saved70();
  const t2a=await e70(async()=>{const id=__f.App.docId,rec=JSON.stringify(await __f.LibDB.tx(['states'],'readonly',S=>S.states.get(id))),had=__f.App.pw?.owner;
    await __f.Docs.close(id);return {id,had,stored:rec.includes('Owner T2 secret')};});
  await e70(id=>__f.Lib.open(id),t2a.id);
  await p70.waitForFunction(id=>__f.App.docId===id&&__f.App.pages.length>0,t2a.id,{timeout:15000}).catch(()=>{});await idle75();
  const t2b=await e70(()=>({owner:__f.App.pw?.owner||null,restrict:!!__f.App.protect?.restrict}));
  await p70.click('#pw-st');await p70.waitForSelector('.dlg.pw');
  const t2c=await e70(()=>[...document.querySelectorAll('.dlg.pw input[type="password"]')].map(i=>i.value));
  await p70.click('.dlg.pw footer button:has-text("Cancel")');await p70.waitForFunction(()=>!document.querySelector('.dlg.pw'),null,{timeout:5000}).catch(()=>{});
  ok('a document stored and reopened from the library brings no password back: the stored state holds none, the permissions password is asked for again and its field is empty (T2)',t2a.had==='Owner T2 secret'&&!t2a.stored&&t2b.restrict&&t2b.owner!=='Owner T2 secret'&&t2c.every(v=>v===''),[t2a,t2b,t2c]);
  await e70(async id=>{await __f.Docs.close(id);await __f.Lib.remove(id);await __f.Recent.render();__f.Home.show();},t2a.id);
  /* ----- Post-merge check (v1.1.5 with v1.1.3): an unchanged edit ended by the toolbar Undo must not lose the redo entry's password ----- */
  await e70(()=>__f.Home.show());await p70.waitForTimeout(150);
  await tile70('test.pdf',null);
  await e70(()=>__f.History.push('PM edit A'));/* an earlier entry below the password's, for the 'below' variant */
  await p70.click('#rail [data-group="export"]');await p70.click('#strip [data-act="protect"]');await p70.waitForSelector('.dlg.pw');
  await p70.fill('.dlg.pw input[aria-label="Password"]','PM pw 1');await p70.fill('.dlg.pw input[aria-label="Password again"]','PM pw 1');
  await p70.click('.dlg.pw footer .btn.primary');
  await p70.waitForFunction(()=>!!__f.App.protect&&!document.getElementById('app').classList.contains('busy')&&__f.App.sources.get(__f.App.primary).encrypted,null,{timeout:15000}).catch(()=>{});await saved70();
  const pmDoc=await e70(()=>__f.App.docId),pmRes=[];
  for(const pmHow of ['below','actions','click']){
    await e70(()=>__f.History.undoNow());
    await p70.waitForFunction(()=>!__f.App.protect&&!document.getElementById('app').classList.contains('busy')&&!__f.App.sources.get(__f.App.primary).encrypted,null,{timeout:15000}).catch(()=>{});await saved70();
    await e70(()=>__f.setTool('edittext'));
    const pmPos=await e70(async()=>{const f=__f,p=f.App.pages[0],m=await f.TextModel.get(p),l=m.lines.find(l=>/Costs stayed/.test(l.text)),r=f.Viewer.views.get(p.id).wrap.getBoundingClientRect(),z=f.App.z;
      return {x:r.left+(l.ux0+6)*z,y:r.top+(l.uy-0.3*l.size)*z};});
    await p70.mouse.click(pmPos.x,pmPos.y);
    await p70.waitForFunction(()=>!!__fi.TextEdit.on,null,{timeout:5000}).catch(()=>{});
    const pmOn=await e70(()=>({on:!!__fi.TextEdit.on,undo:__f.History.undo.length,redo:__f.History.redo.length}));
    if(pmHow!=='click') await e70(()=>__fi.Actions.run('undo'));
    else{const bb=await p70.locator('#top [data-act="undo"]').boundingBox();await p70.mouse.click(bb.x+bb.width/2,bb.y+bb.height/2);}
    await p70.waitForTimeout(300);await idle75();
    const pmMid=await e70(()=>({on:!!__fi.TextEdit.on,undo:__f.History.undo.length,redo:__f.History.redo.length}));
    await e70(()=>__fi.Actions.run('redo'));
    if(pmHow==='below'){await p70.waitForTimeout(200);await e70(()=>__fi.Actions.run('redo'));}/* the entry under the password's comes back first, then the password */
    await p70.waitForFunction(()=>!!__f.App.protect&&!document.getElementById('app').classList.contains('busy')&&__f.App.sources.get(__f.App.primary).encrypted,null,{timeout:15000}).catch(()=>{});await saved70();
    const pmEnc=await encIn75(),pmPw=await e70(()=>({user:__f.App.pw?.user,pass:__f.App.sources.get(__f.App.primary).password}));
    const pmEnd=await e70(()=>({undo:__f.History.undo.length,redo:__f.History.redo.length}));
    if(pmHow==='below') await e70(()=>{__f.History.undo.splice(0,1);__f.History.ui();});/* later variants have nothing under the password's entry */
    pmRes.push({how:pmHow,pmOn,pmMid,pmEnd,pmEnc,pmPw});
  }
  ok('an unchanged Edit text ended by the toolbar Undo (nothing left to undo) keeps the undone password on the redo entry: after Redo the password is back and Folio’s stored copy is encrypted (v1.1.3 review U1 with v1.1.5)',
    pmRes.every(r=>r.pmOn.on&&r.pmMid.redo===(r.how==='below'?2:1)&&r.pmEnd.undo===(r.how==='below'?2:1)&&r.pmEnd.redo===0&&r.pmPw.user==='PM pw 1'&&r.pmPw.pass==='PM pw 1'&&r.pmEnc.mem&&r.pmEnc.stored),pmRes);
  await e70(async id=>{await __f.Docs.close(id);await __f.Lib.remove(id);await __f.Recent.render();__f.Home.show();},pmDoc);
  await p70.waitForTimeout(150);
  await tile70('pages.pdf',null);
  await e70(()=>{__f.App.wm={kind:'text',text:'COPY',font:'sans',bold:true,size:0,color:'#C62828',opacity:0.5,rot:45,mode:'behind',pages:''};__f.markDirty();__f.WM.all();});
  await e70(()=>{window.__pr=null;window.print=()=>{const L=[...document.querySelectorAll('#print-pages img')];window.__pr={n:L.length,pages:L.map(i=>i.parentElement.style.page),css:document.getElementById('print-css')?.textContent||'',on:document.body.classList.contains('printing'),loaded:L.every(i=>i.complete&&i.naturalWidth>0)};};});
  await p70.keyboard.press('Control+p');await p70.waitForSelector('.dlg.print');
  const pd70=await e70(()=>({segs:[...document.querySelectorAll('.dlg.print .seg button')].map(b=>b.textContent),q:document.querySelector('.dlg.print .seg button[aria-checked="true"]')?.textContent}));
  await SHOT(p70,'s-print.png');
  await p70.click('.dlg.print footer .btn.primary');
  await p70.waitForFunction(()=>window.__pr,null,{timeout:60000}).catch(()=>{});
  const pr70=await e70(()=>window.__pr);
  let sz70=null;if(!CHROMIUM) skips.push('Print: the printed PDF and the browser’s own print (Chromium only, page.pdf)');else{const pdf70=await p70.pdf({preferCSSPageSize:true});require('fs').writeFileSync(path.join(D7,'printed.pdf'),pdf70);
  sz70=JSON.parse(PYX([`-c`,`import pikepdf,json,sys;q=pikepdf.open(sys.argv[1]);print(json.dumps([[round(float(p.mediabox[2])-float(p.mediabox[0])),round(float(p.mediabox[3])-float(p.mediabox[1])),len(list(p.images))] for p in q.pages]))`,`${path.join(D7,'printed.pdf')}`]).toString());}
  await e70(()=>window.dispatchEvent(new Event('afterprint')));await p70.waitForTimeout(150);
  const gone70=await e70(()=>!document.getElementById('print-pages')&&!document.getElementById('print-css')&&!document.body.classList.contains('printing'));
  let tx70='';if(CHROMIUM){const own70=await p70.pdf();require('fs').writeFileSync(path.join(D7,'own.pdf'),own70);
  tx70=PYX([`-c`,`import pypdfium2 as p,sys;d=p.PdfDocument(sys.argv[1]);print(d[0].get_textpage().get_text_range())`,`${path.join(D7,'own.pdf')}`]).toString();}
  ok('Print (Ctrl+P) prints the pages as they’d download, each at its own size (the landscape page landscape), then cleans up; the browser’s own print prints a note pointing to it',
    pd70.segs.includes('All 6 pages')&&pd70.segs.includes('Page 1')&&pr70?.n===6&&pr70.on&&pr70.loaded&&pr70.pages[3]==='fp7920x6120'&&/@page fp7920x6120\{size:792pt 612pt/.test(pr70.css)&&(!CHROMIUM||(sz70.length===6&&sz70[3][0]===792&&sz70[3][1]===612&&sz70[0][0]===612&&sz70[0][1]===792&&sz70.every(x=>x[2]===1)))&&gone70&&(!CHROMIUM||/usePrintinFolio/.test(tx70.replace(/\s+/g,''))),[pd70,pr70,sz70,gone70,tx70.slice(0,90)]);
  await e70(()=>{window.__pr=null;});
  await p70.keyboard.press('Control+p');await p70.waitForSelector('.dlg.print');
  await p70.click('.dlg.print .seg button:text-is("Pages")');await p70.fill('.dlg.print .pr-range input','2, 4');
  await p70.click('.dlg.print footer .btn.primary');await p70.waitForFunction(()=>window.__pr,null,{timeout:60000}).catch(()=>{});
  const pr71=await e70(()=>window.__pr);await e70(()=>window.dispatchEvent(new Event('afterprint')));
  await e70(()=>__f.Home.show());await p70.waitForTimeout(150);
  await tile70('noprint.pdf',null);
  await p70.waitForFunction(()=>__f.App.protect?.lock,null,{timeout:10000}).catch(()=>{});
  await p70.keyboard.press('Control+p');await p70.waitForSelector('.dlg.print');
  const np72=await e70(()=>({text:document.querySelector('.dlg.print .body').textContent,btns:[...document.querySelectorAll('.dlg.print footer .btn')].map(b=>b.textContent)}));
  await p70.keyboard.press('Escape');
  ok('Print takes a page range; a file whose author doesn’t allow printing says so and offers Password instead',pr71?.n===2&&pr71.pages[1]==='fp7920x6120'&&/doesn’t allow printing/.test(np72.text)&&np72.btns.join()==='Close,Password…',[pr71,np72]);
  /* ----- Stage 8 part 2: feedback (the home pane, the shortcut sheet, Report this, the preview, Copy, Download, the draft) ----- */
  for(const c of b.contexts()) await c.close();
  const p80=await b.newPage({viewport:{width:1400,height:900}});
  p80.on('pageerror',e=>errs.push(e.message));
  const e80=(f,a)=>p80.evaluate(f,a);
  const SH80=async(n,sel)=>{if(!process.env.SHOTS) return;await p80.waitForTimeout(260);try{if(sel) await SHOT(p80.locator(sel).last(),`fb-${n}.png`);else await SHOT(p80,`fb-${n}.png`);}catch(e){console.log('shot',n,e.message);}};
  const fbd80=()=>e80(()=>{const d=document.querySelector('.dlg.fbk-dlg');if(!d) return null;const q=s=>d.querySelector(s);
    return {title:q('header').textContent,kind:q('.fbk-kind [aria-checked="true"]')?.dataset.k,btns:[...d.querySelectorAll('footer .btn')].map(x=>x.textContent),
      text:q('.fbk-text').value,steps:q('.fbk-steps').value,email:q('.fbk-email').value,stepsOn:!q('.fbk-steps').closest('.fld').hidden,lab:q('.fbk-text').closest('.fld').firstChild.textContent,
      det:q('.fbk-det').checked,pre:q('.fbk-pre').hidden?null:q('.fbk-pre').textContent,msg:q('.fbk-msg').hidden?'':q('.fbk-msg').textContent,
      back:!!q('.fbk-back .fbk-reset'),hint:q('.fbk-hint')?.textContent||'',inv:[...d.querySelectorAll('[aria-invalid="true"]')].map(x=>x.className),
      focus:!!document.activeElement?.classList.contains('fbk-text')};});
  await p80.goto('http://127.0.0.1:'+HP+'/index.html');await p80.waitForFunction(()=>window.__f);
  await p80.waitForSelector('.hn[data-act="feedback"]');await SH80('pane');
  await p80.click('.hn[data-act="feedback"]');await p80.waitForSelector('.dlg.fbk-dlg');
  const d81=await fbd80();
  ok('Send feedback in the home page’s pane opens the form: a problem, steps shown, details off, the preview hidden, the text focused',
    d81?.title==='Send feedback'&&d81.kind==='problem'&&d81.btns.join('|')==='Cancel|Download|Copy report'&&d81.stepsOn&&!d81.det&&d81.pre===null&&d81.focus&&!d81.back,d81);
  await p80.click('.dlg.fbk-dlg footer .btn.primary');const v82a=await fbd80();
  await p80.fill('.fbk-text','The zoom jumps when I pinch.');await p80.fill('.fbk-email','not an email');
  await p80.click('.dlg.fbk-dlg footer .btn.primary');const v82b=await fbd80();
  ok('the form asks for the text first, then a real email address (or none), and stays open',
    /Write what happened/.test(v82a?.msg)&&v82a.inv.join()==='field fbk-text'&&/email address/.test(v82b?.msg)&&v82b.inv.join()==='field fbk-email',[v82a?.msg,v82a?.inv,v82b?.msg,v82b?.inv]);
  await p80.fill('.fbk-email','me@example.com');await p80.fill('.fbk-steps','Pinch with two fingers.');
  await p80.keyboard.press('Escape');await p80.waitForTimeout(80);
  const dr83=await e80(()=>__f.Prefs.get('fbDraft',null));
  await p80.click('.hn[data-act="keys"]');await p80.waitForSelector('.dlg footer .ks-fbk');await SH80('keys','.dlg');
  await p80.click('.dlg footer .ks-fbk');await p80.waitForSelector('.dlg.fbk-dlg');
  const d83=await fbd80(),n83=await e80(()=>document.querySelectorAll('.dlg').length);
  ok('closing keeps a draft; the shortcut sheet’s Send feedback brings it back, with Start over',
    dr83?.text==='The zoom jumps when I pinch.'&&dr83.email==='me@example.com'&&d83?.text===dr83.text&&d83.steps==='Pinch with two fingers.'&&d83.email==='me@example.com'&&d83.back&&n83===1,[dr83,d83,n83]);
  await p80.click('.fbk-kind [data-k="idea"]');const k84=await fbd80();await p80.click('.fbk-kind [data-k="problem"]');
  ok('An idea asks for the idea and leaves the steps out',k84?.kind==='idea'&&k84.lab==='What’s your idea?'&&!k84.stepsOn,k84);
  await p80.click('.fbk-show');const pv85a=(await fbd80())?.pre;
  await p80.click('.fbk-det');const pv85b=(await fbd80())?.pre;const tp85=await e80(()=>navigator.maxTouchPoints>0);/* the test machine's own touch hardware */await SH80('form','.dlg.fbk-dlg');
  ok('the preview shows the report as it would go; technical details only once ticked (build, browser, system, window; no errors yet)',
    pv85a==='Folio feedback: a problem\n\nWhat happened:\nThe zoom jumps when I pinch.\n\nSteps:\nPinch with two fingers.\n\nEmail: me@example.com'
    &&/\n\nTechnical details:\nFolio: (?:v\d+\.\d+\.\d+|stage \d+ part \w+)\nBrowser: Chrome \d+\nSystem: (?:Linux|Windows|macOS)\nWindow: 1400×900 at 1×\nLanguage: \S+\nSecure context: yes\nRunning in: a web server\nTouch: (?:yes|no)\nRecent errors: none$/.test(pv85b||'')&&(pv85b||'').includes('\nTouch: '+(tp85?'yes':'no')+'\n')&&(pv85b||'').includes('System: '+({win32:'Windows',darwin:'macOS',linux:'Linux'}[process.platform])+'\n'),[pv85a,pv85b]);
  await e80(()=>{window.__clip80=null;Object.defineProperty(navigator.clipboard,'writeText',{configurable:true,value:t=>{window.__clip80=t;return Promise.resolve();}});});
  await p80.click('.dlg.fbk-dlg footer .btn.primary');await p80.waitForFunction(()=>!document.querySelector('.dlg.fbk-dlg'));
  const c86=await e80(()=>({clip:window.__clip80,draft:__f.Prefs.get('fbDraft',null),toast:[...document.querySelectorAll('#toasts .toast')].map(t=>t.textContent).join('|')}));
  ok('Copy report copies exactly the preview, closes the form, forgets the draft and says so',c86.clip===pv85b&&c86.draft===null&&/Report copied\./.test(c86.toast),c86);
  await e80(()=>{__f.toast('The images couldn’t be made. fb-test.',{kind:'err'});});
  await p80.waitForSelector('#toasts .toast.err button');await SH80('toast','#toasts .toast.err');
  const t87=await e80(()=>document.querySelector('#toasts .toast.err button').textContent);
  await p80.click('#toasts .toast.err button');await p80.waitForSelector('.dlg.fbk-dlg');const d87=await fbd80();
  ok('an error message offers Report this, which opens the form about that message',t87==='Report this'&&d87?.text==='Folio showed: “The images couldn’t be made. fb-test.”\n\nWhat I was doing: '&&/Recommended/.test(d87.hint)&&d87.kind==='problem'&&!d87.back&&!d87.det,[t87,d87]);
  await e80(()=>{setTimeout(()=>{throw new Error('fb-test one at blob:http://127.0.0.1:'+location.port+'/abc and secret.pdf');},0);});await p80.waitForTimeout(120);
  await e80(()=>{__f.Feedback.caught('TypeError: fb-test two',['at x (http://127.0.0.1:'+location.port+'/index.html?q=1:12:34)'],location.href);});
  await p80.click('.fbk-det');const d88=await fbd80(),t88=await e80(()=>[...document.querySelectorAll('#toasts .toast.err')].map(t=>t.textContent));
  ok('errors are kept for the details with their frames; blob URLs, file names and addresses are left out; an uncaught one in Folio’s code brings up Something went wrong with Report this',
    /\nRecent errors:\n1\. \d\d:\d\d:\d\d Folio showed: The images couldn’t be made\. fb-test\.\n2\. \d\d:\d\d:\d\d Error: fb-test one at \[blob\] and \[file\]\n(?: {3}.*\n)*3\. \d\d:\d\d:\d\d TypeError: fb-test two\n {3}at x \(index\.html:12:34\)$/.test(d88?.pre||'')
    &&!/127\.0\.0\.1|secret\.pdf/.test(d88.pre)&&t88.some(t=>t==='Something went wrong in Folio.Report this'),[d88?.pre,t88]);
  /* C4-6 and C4-7: Report this keeps an old draft but puts the message first; names the session has seen, and spaced file names, stay out of the message and details */
  await p80.keyboard.press('Escape');await p80.waitForTimeout(80);
  await e80(()=>{__f.Prefs.set('fbDraft',{kind:'problem',text:'My old draft.',steps:'',email:'',details:false});
    const i=document.createElement('input');i.type='file';const dt=new DataTransfer();dt.items.add(new File(['x'],'my secret scan.pdf'));i.files=dt.files;document.body.append(i);i.dispatchEvent(new Event('change',{bubbles:true}));i.remove();
    __f.toast('my secret scan.pdf couldn’t be opened. Tax Return 2025.pdf too.',{kind:'err'});});
  await p80.waitForSelector('#toasts .toast.err button');await p80.click('#toasts .toast.err:last-child button');await p80.waitForSelector('.dlg.fbk-dlg');
  const d88b=await fbd80();await p80.click('.fbk-det');const d88c=await fbd80();
  ok('Report this over an old draft puts the message first and keeps the draft; the message and details leave out file names',
    d88b?.text==='Folio showed: “[document] couldn’t [file] too.”\n\nMy old draft.'&&d88b.back&&!/secret|Tax Return/.test(d88b.text)&&!/secret|Tax Return/.test(d88c?.pre||''),[d88b?.text,d88c?.pre]);
  /* R7, R8: the open document's name (no picker involved) and the names of kept documents the session reads are left out too */
  await p80.keyboard.press('Escape');await p80.waitForTimeout(80);
  await e80(()=>{__f.Prefs.set('fbDraft',null);window.__dn80=__f.App.docName;__f.App.docName='jane doe medical';
    __f.toast('jane doe medical couldn’t be saved.',{kind:'err'});});
  await p80.waitForSelector('#toasts .toast.err button');await p80.click('#toasts .toast.err:last-child button');await p80.waitForSelector('.dlg.fbk-dlg');
  const d88d=await fbd80();await p80.click('.fbk-det');const d88e=await fbd80();
  await p80.keyboard.press('Escape');await p80.waitForTimeout(80);
  const k88=await e80(async()=>{__f.App.docName=window.__dn80;const l0=__f.Lib.list;__f.Lib.list=async()=>[{id:'fb-k80',name:'kept zed quux notes',edited:1,created:1,opened:1,pages:1}];
    try{await __f.Recent.render();}finally{__f.Lib.list=l0;}
    const r=__f.Feedback.names().includes('kept zed quux notes');__f.Recent.L=null;try{await __f.Recent.render();}catch(e){}return r;});
  ok('a document opened or renamed without a picker, and the kept documents the home page lists, are left out of Report this and the details',
    d88d?.text==='Folio showed: “[document] couldn’t be saved.”\n\nWhat I was doing: '&&!/jane doe/.test(d88d.text)&&!/jane doe/.test(d88e?.pre||'')&&k88===true,[d88d?.text,d88e?.pre,k88]);
  await e80(()=>{__f.Prefs.set('fbDraft',null);});
  const s3k=await e80(async()=>{const L=__f.LibDB,id='fb-s3',nm='vexo plim scan';
    await L.tx(['docs','states'],'readwrite',S=>{S.docs.put({id,name:'renamed vexo',edited:1,created:1,opened:1,pages:1});S.states.put({docName:'renamed vexo',sources:[{id:'s1',name:nm}],assets:[],snap:{pages:[]}},id);});
    __f.Feedback.seen.delete(nm);__f.Feedback.seen.delete('renamed vexo');
    let opened=null;try{opened=await Promise.race([__f.Lib.open(id),new Promise(r=>setTimeout(()=>r('timeout'),4000))]);}catch(e){opened=String(e);}
    const r={opened,noted:__f.Feedback.names().includes(nm),scrubbed:__f.fbScrub(nm+' is missing from this browser’s copy.',__f.Feedback.names())};
    await L.tx(['docs','states'],'readwrite',S=>{S.docs.delete(id);S.states.delete(id);});
    for(const t of document.querySelectorAll('#toasts .toast')) t.remove();return r;});
  ok('opening a kept document notes its source names (so a report leaves them out), even after a rename and without an extension (audit review S3)',s3k.opened===false&&s3k.noted&&!/vexo/.test(s3k.scrubbed),s3k);
  for(let i=errs.length-1;i>=0;i--) if(/fb-test/.test(errs[i])) errs.splice(i,1);
  await p80.click('.hn[data-act="feedback"]');await p80.waitForSelector('.dlg.fbk-dlg');
  await p80.fill('.fbk-text','Download check.');
  await p80.click('.fbk-show');const want89=(await fbd80())?.pre;
  const [dl89]=await Promise.all([p80.waitForEvent('download'),p80.click('.dlg.fbk-dlg footer .btn:text-is("Download")')]);
  const got89=require('fs').readFileSync(await dl89.path(),'utf8');
  await p80.waitForFunction(()=>!document.querySelector('.dlg.fbk-dlg'));const dr89=await e80(()=>__f.Prefs.get('fbDraft',null));
  ok('Download gives the same report as a .txt file and forgets the draft',!!want89&&got89===want89&&/^folio-feedback-\d{4}-\d\d-\d\d\.txt$/.test(dl89.suggestedFilename())&&dr89===null,[dl89.suggestedFilename(),(want89||'').slice(0,60),got89.slice(0,60),dr89]);
  /* ----- Stage 8 parts 3a and 3b: Send, to the real feedback service (server/feedback.js) with a stand-in for ntfy, and its panel ----- */
  for(const c of b.contexts()) await c.close();
  const fs90=require('fs'),os90=require('os'),http90=require('http'),spawn90=require('child_process').spawn;
  const dir90=fs90.mkdtempSync(path.join(process.argv[2]||os90.tmpdir(),'fbsrv-'))/* under the runner's temporary folder, which it removes even after a crash */,nt90=[],now90=Date.now(),pad90=i=>String(i).padStart(2,'0');
  fs90.writeFileSync(path.join(dir90,'reports.jsonl'),Array.from({length:27},(_,k)=>JSON.stringify({id:'seed'+pad90(k+1),at:new Date(now90-(27-k)*864e5).toISOString(),done:null,
    kind:(k+1)%3===0?'idea':'problem',text:'Seeded report '+pad90(k+1)+((k+1)%5===0?' about zooming':''),steps:'',email:k+1===4?'reporter4@example.org':'',details:null})+'\n').join(''));
  const ntfy90=http90.createServer((q,r)=>{let x='';q.on('data',d=>x+=d);q.on('end',()=>{nt90.push({u:q.url,h:q.headers,b:x});r.end('{}');});});
  ntfy90.on('error',e=>{console.log('FAIL the ntfy stand-in failed:',e.message);process.exit(1);});
  await new Promise(res=>ntfy90.listen(0,'127.0.0.1',res));const PN=ntfy90.address().port;/* port 0: the system picks, and it is read back */
  const [PS,PP]=await require(path.join(__dirname,'..','ports')).free(2);/* taken here, not minutes ahead */
  const srv90=spawn90(process.execPath,[path.join(__dirname,'..','..','server','feedback.js')],{stdio:['ignore','ignore','pipe'],env:{...process.env,PORT:String(PS),PANEL_PORT:String(PP),BIND_HOST:'127.0.0.1',PANEL_BIND_HOST:'127.0.0.1',
    DATA_DIR:dir90,ALLOW_ORIGINS:'http://127.0.0.1:'+HP+'',RATE_MAX:'1',NTFY_SERVER:'http://127.0.0.1:'+PN+'',NTFY_TOPIC:'folio_feedback_alerts',PANEL_KEY:'k-test'}});
  let err90='';srv90.stderr.on('data',d=>{err90+=d;});srv90.on('exit',c=>{if(c) console.log('feedback.js exited with',c,err90.slice(-400));});
  process.on('exit',()=>{try{srv90.kill();}catch(e){}});
  const api90=u=>fetch('http://127.0.0.1:'+PP+''+u,{headers:{Authorization:'Bearer k-test'}}).then(r=>r.json(),()=>null);
  for(let i=0;i<100&&!(await fetch('http://127.0.0.1:'+PS+'/health').then(r=>r.ok,()=>false));i++) await new Promise(r=>setTimeout(r,50));
  if(!(await fetch('http://127.0.0.1:'+PS+'/health').then(r=>r.ok,()=>false))){console.log('FAIL the feedback service did not start:',err90.slice(-400));process.exit(1);}
  const p90=await b.newPage({viewport:{width:1400,height:900}});
  p90.on('pageerror',e=>errs.push(e.message));
  const e90=(f,a)=>p90.evaluate(f,a);
  await p90.route('**/folio.config.json',r=>r.fulfill({contentType:'application/json',body:JSON.stringify({feedback:{url:'http://127.0.0.1:'+PS+'/api/feedback',contact:'the test server'}})}));
  await p90.goto('http://127.0.0.1:'+HP+'/index.html');await p90.waitForFunction(()=>window.__f&&__f.FbConf.url,null,{timeout:10000}).catch(()=>{});
  await p90.click('.hn[data-act="feedback"]');await p90.waitForSelector('.dlg.fbk-dlg');
  const d91=await e90(()=>{const d=document.querySelector('.dlg.fbk-dlg'),hp=d.querySelector('.fbk-hp');
    return {btns:[...d.querySelectorAll('footer .btn')].map(x=>x.textContent),prim:d.querySelector('footer .btn.primary')?.textContent,note:d.querySelector('.fbk-note')?.textContent,hp:!!hp&&hp.value===''&&hp.tabIndex===-1&&hp.getAttribute('aria-hidden')==='true'};});
  ok('with a feedback server named in folio.config.json, Send is the main button, Copy and Download stay, and the form says where reports go',
    d91.btns.join('|')==='Cancel|Download|Copy report|Send'&&d91.prim==='Send'&&d91.note==='Reports go to the test server.'&&d91.hp,d91);
  await p90.fill('.fbk-text','Sent for real.\nSecond line.');await p90.fill('.fbk-email','me@example.com');await p90.click('.fbk-det');
  await p90.click('.dlg.fbk-dlg footer .btn.primary');
  await p90.waitForFunction(()=>!document.querySelector('.dlg.fbk-dlg'),null,{timeout:15000}).catch(()=>{});await p90.waitForTimeout(250);
  const s92=await e90(()=>({open:!!document.querySelector('.dlg.fbk-dlg'),toast:[...document.querySelectorAll('#toasts .toast')].map(t=>t.textContent).join('|'),draft:__f.Prefs.get('fbDraft',null)}));
  const l92=await api90('/api/reports');
  ok('Send posts the report; the service keeps it (with its details, not the hidden field or the time) and tells ntfy, on its topic, the kind and first line only',
    !s92.open&&/Thanks\. Your report was sent\./.test(s92.toast)&&s92.draft===null&&l92?.length===28&&l92[0].text==='Sent for real.\nSecond line.'&&l92[0].email==='me@example.com'&&l92[0].kind==='problem'
    &&/^(?:v\d+\.\d+\.\d+|stage \d+ part \w+)$/.test(l92[0].details?.build||'')&&/^Chrome \d+$/.test(l92[0].details?.browser||'')&&!('website' in l92[0])&&!('elapsed' in l92[0])
    &&nt90.length===1&&nt90[0].u==='/folio_feedback_alerts'&&nt90[0].h.title==='Folio: a problem'&&nt90[0].b==='Sent for real.'&&!/me@example/.test(JSON.stringify(nt90)),[s92,l92?.length,l92?.[0],nt90]);
  const a93=await b.newPage({viewport:{width:1000,height:900}});
  await a93.goto('http://127.0.0.1:'+PP+'/');
  const g93=await a93.evaluate(()=>({key:!!document.querySelector('form[action="/login"] input[name="key"]'),url:location.pathname}));
  if(process.env.SHOTS) await SHOT(a93,'fb-login.png');
  await a93.fill('input[name="key"]','wrong');await Promise.all([a93.waitForNavigation(),a93.click('form[action="/login"] button')]);
  const bad93=await a93.evaluate(()=>document.querySelector('.bad')?.textContent||'');
  await a93.fill('input[name="key"]','k-test');await Promise.all([a93.waitForNavigation(),a93.click('form[action="/login"] button')]);
  const pv93=()=>a93.evaluate(()=>({nav:document.querySelector('nav.tabs')?.textContent||'',cards:[...document.querySelectorAll('article.r')].map(x=>x.querySelector('.t').textContent),
    kinds:[...document.querySelectorAll('article.r header b')].map(x=>x.textContent),count:document.querySelector('.count')?.textContent||'',
    pages:[...document.querySelectorAll('.pages a,.pages span')].map(x=>x.textContent),per:document.querySelector('select[name="per"]')?.value}));
  const h93=await pv93();
  if(process.env.SHOTS) await SHOT(a93,'fb-admin.png',{fullPage:true});
  ok('the panel asks for its key (a wrong one is refused), then lists the newest first, ten a page, with page buttons',g93.key&&g93.url==='/login'&&/didn’t work/.test(bad93)
    &&/Open \(28\)/.test(h93.nav)&&h93.cards.length===10&&h93.cards[0]==='Sent for real.\nSecond line.'&&h93.count==='Showing 1–10 of 28'&&h93.per==='10'&&h93.pages.join('|')==='1|2|3|Next ›',[g93,bad93,h93]);
  await Promise.all([a93.waitForNavigation(),a93.click('article.r form.done-f button')]);
  const h94=await pv93(),l94=await api90('/api/reports');
  ok('Done marks it done and comes back to the same view',/Open \(27\)/.test(h94.nav)&&/Done \(1\)/.test(h94.nav)&&h94.cards[0]==='Seeded report 27'&&h94.count==='Showing 1–10 of 27'&&!!l94?.[0]?.done,[h94.nav,h94.cards[0],h94.count]);
  await a93.fill('input[name="q"]','zooming');await Promise.all([a93.waitForNavigation(),a93.press('input[name="q"]','Enter')]);
  const h95=await pv93();
  await a93.fill('input[name="q"]','reporter4@');await Promise.all([a93.waitForNavigation(),a93.press('input[name="q"]','Enter')]);
  const h95b=await pv93();
  ok('search looks through every field (the text, the email), and the page buttons go when everything fits',
    h95.cards.join('|')==='Seeded report 25 about zooming|Seeded report 20 about zooming|Seeded report 15 about zooming|Seeded report 10 about zooming|Seeded report 05 about zooming'
    &&h95.count==='Showing 1–5 of 5'&&h95.pages.length===0&&h95b.cards.join('|')==='Seeded report 04',[h95,h95b.cards]);
  await a93.fill('input[name="q"]','');await Promise.all([a93.waitForNavigation(),a93.press('input[name="q"]','Enter')]);
  await Promise.all([a93.waitForNavigation(),a93.selectOption('select[name="sort"]','old')]);
  const h96=await pv93();
  await Promise.all([a93.waitForNavigation(),a93.selectOption('select[name="sort"]','ideas')]);
  const h96b=await pv93();
  ok('sorting: oldest first, and ideas first (the newest first among them)',h96.cards[0]==='Seeded report 01'&&h96b.cards[0]==='Seeded report 27'&&h96b.kinds.slice(0,9).every(k=>k==='An idea')&&h96b.kinds[9]==='A problem',[h96.cards[0],h96b.kinds]);
  await Promise.all([a93.waitForNavigation(),a93.selectOption('select[name="per"]','25')]);
  const h97=await pv93();
  await Promise.all([a93.waitForNavigation(),a93.click('.pages a:text-is("2")')]);
  const h97b=await pv93();
  if(process.env.SHOTS){await a93.evaluate(()=>scrollTo(0,document.body.scrollHeight));await SHOT(a93,'fb-admin2.png');}
  ok('the dropdown at the bottom shows 25 a page, and the page buttons go to the rest',h97.cards.length===25&&h97.per==='25'&&h97.count==='Showing 1–25 of 27'&&h97.pages.join('|')==='1|2|Next ›'
    &&h97b.cards.length===2&&h97b.count==='Showing 26–27 of 27'&&h97b.pages.join('|')==='‹ Previous|1|2',[h97.count,h97.pages,h97b.count,h97b.pages]);
  await e90(()=>{__f.Feedback.lastSend=0;});
  await p90.click('.hn[data-act="feedback"]');await p90.waitForSelector('.dlg.fbk-dlg');
  await p90.fill('.fbk-text','A second one.');await p90.click('.dlg.fbk-dlg footer .btn.primary');
  await p90.waitForFunction(()=>{const m=document.querySelector('.fbk-msg');return m&&!m.hidden;},null,{timeout:15000}).catch(()=>{});
  const m94=await e90(()=>({open:!!document.querySelector('.dlg.fbk-dlg'),msg:document.querySelector('.fbk-msg')?.textContent}));
  ok('a refusal from the service (too many) is said in words, and the form stays open to copy the report instead',m94.open&&/^Too many reports from here just now\. Try again in \d+ min, or copy the report\.$/.test(m94.msg||''),m94);
  await new Promise(r=>{srv90.once('exit',r);srv90.kill('SIGTERM');});
  await e90(()=>{__f.Feedback.lastSend=0;document.querySelector('.fbk-msg').hidden=true;});
  await p90.click('.dlg.fbk-dlg footer .btn.primary');
  await p90.waitForFunction(()=>{const m=document.querySelector('.fbk-msg');return m&&!m.hidden;},null,{timeout:15000}).catch(()=>{});
  const m95=await e90(()=>({open:!!document.querySelector('.dlg.fbk-dlg'),msg:document.querySelector('.fbk-msg')?.textContent,draft:__f.Prefs.get('fbDraft',null)?.text}));
  await p90.keyboard.press('Escape');ntfy90.close();fs90.rmSync(dir90,{recursive:true,force:true});
  ok('with the service down, the form says it couldn’t be reached and keeps the draft',m95.open&&m95.msg==='The feedback server couldn’t be reached. Copy the report or download it instead.'&&m95.draft==='A second one.',m95);
  /* ----- Page clipboard (v1.5.1), step 1: the field names follow an inserted PDF (S-clip-23); a page stamp is never text ----- */
  for(const c of b.contexts()) await c.close().catch(()=>{});
  const pPc=await b.newPage({viewport:{width:1400,height:900}});
  pPc.on('pageerror',e=>errs.push(e.message));
  await pPc.route('**/pdf-lib.min.js',r=>r.fulfill({path:PL,contentType:'text/javascript'}));
  const ePc=(f,a)=>pPc.evaluate(f,a);
  await pPc.goto('http://127.0.0.1:'+HP+'/index.html');await pPc.waitForFunction(()=>window.__f);
  const [fcPc]=await Promise.all([pPc.waitForEvent('filechooser'),pPc.click('#hmain .tile[data-act="open"]')]);
  await fcPc.setFiles(path.join(D7,'pages.pdf'));await pPc.waitForFunction(()=>__f.App.pages.length===6);
  await pPc.waitForTimeout(500);
  const pcA=await ePc(async()=>{await (__f.FormNames.q||Promise.resolve());return {pdf:[...__f.FormNames.pdf],ids:[...__f.FormNames.ids.keys()],n:__f.fieldNames().size};});
  await ePc(async()=>{const b=await (await fetch('form.pdf')).arrayBuffer();await __f.insertPdf(new File([b],'form.pdf',{type:'application/pdf'}),1);});
  await pPc.waitForFunction(()=>__f.App.pages.length===7);
  const pcB=await ePc(async()=>{await (__f.FormNames.q||Promise.resolve());await new Promise(r=>setTimeout(r,300));await __f.FormNames.q;const F=__f.FormNames,src=__f.App.pages[1].src;return {pdf:[...F.pdf],ids:[...F.ids.get('name')||[]],src,names:[...__f.fieldNames()]};});
  ok('Insert PDF refreshes the field names (S-clip-23)',pcA.pdf.length===0&&pcB.pdf.includes('name')&&pcB.names.includes('name')&&pcB.ids.length>0&&pcB.ids.every(x=>x.startsWith(pcB.src+':')),[pcA,pcB]);
  const pcC=await ePc(async()=>{const n=__f.App.pages.reduce((k,p)=>k+p.objs.length,0);
    const dt=new DataTransfer();dt.setData('text/plain','folio:pages:x');
    document.querySelector('#desk').dispatchEvent(new ClipboardEvent('paste',{clipboardData:dt,bubbles:true,cancelable:true}));
    await new Promise(r=>setTimeout(r,500));
    return {n,m:__f.App.pages.reduce((k,p)=>k+p.objs.length,0),text:__f.App.pages.some(p=>p.objs.some(o=>o.type==='text'&&/folio:pages/.test(o.text||'')))};});
  ok('a pasted page stamp never becomes a text box',pcC.n===pcC.m&&!pcC.text,pcC);
  /* ----- Page clipboard (v1.5.1), step 2: copy, cut and paste within one document (Organize, the sidebar, the page menu) ----- */
  {
  for(const c of b.contexts()) await c.close().catch(()=>{});
  const pcOpen=async(file,n)=>{
    const q=await b.newPage({viewport:{width:1400,height:900}});
    q.on('pageerror',e=>errs.push(e.message));
    await q.route('**/pdf-lib.min.js',r=>r.fulfill({path:PL,contentType:'text/javascript'}));
    await q.goto('http://127.0.0.1:'+HP+'/index.html');await q.waitForFunction(()=>window.__f);
    const [fcq]=await Promise.all([q.waitForEvent('filechooser'),q.click('#hmain .tile[data-act="open"]')]);
    await fcq.setFiles(path.join(D7,file));await q.waitForFunction(k=>__f.App.pages.length===k,n);
    await q.waitForTimeout(400);
    return q;
  };
  const pcFocus=(q,ids)=>q.evaluate(ids=>{const f=__f;if(!f.Org.on) f.setGroup('organize');f.PageSel.set(ids.map(i=>typeof i==='number'?f.App.pages[i].id:i),null);const v=f.Org.views.get(f.PageSel.list()[0].id);f.Org.focus(v);},ids);
  /* a copy is done when its stamp has changed and the capture is no longer pending (never a fixed sleep) */
  const pcCopy=async(q,key)=>{const old=await q.evaluate(()=>__f.PageClip.stamp);await q.keyboard.press(key||'Control+c');return q.waitForFunction(s=>!__f.PageClip.pend&&!!__f.PageClip.stamp&&__f.PageClip.stamp!==s,old,{timeout:10000}).then(()=>true,()=>false);};
  /* 1: Ctrl+C then Ctrl+V at once in Organize */
  const q1=await pcOpen('pages.pdf',6);
  await q1.evaluate(()=>{__f.setGroup('organize');});await q1.waitForTimeout(400);
  await pcFocus(q1,[1,2]);
  const h1=await q1.evaluate(()=>__f.History.undo.length);
  await q1.keyboard.press('Control+c');
  await q1.evaluate(()=>{const f=__f;f.PageSel.set([f.App.pages[5].id],f.App.pages[5].id);f.Org.focus(f.Org.views.get(f.App.pages[5].id));});
  await q1.keyboard.press('Control+v');
  await q1.waitForFunction(()=>__f.App.pages.length===8,null,{timeout:5000}).catch(()=>{});
  const r1=await q1.evaluate(()=>({n:__f.App.pages.length,h:__f.History.undo.length,sel:__f.PageSel.list().map(p=>__f.App.pages.indexOf(p)),si:__f.App.pages.map(p=>p.si),lbl:__f.History.undo.at(-1)?.label,stamp:!!__f.PageClip.stamp}));
  ok('Organize: Ctrl+C then Ctrl+V pastes the pages after the selection as one undo step, selected',r1.n===8&&r1.h===h1+1&&r1.si.join()==='0,1,2,3,4,5,1,2'&&r1.sel.join()==='6,7'&&r1.stamp,r1);
  await q1.keyboard.press('Control+z');await q1.waitForTimeout(200);
  ok('Ctrl+Z takes the pasted pages out again',(await q1.evaluate(()=>__f.App.pages.length))===6);
  /* cut, undo, then paste: copies with new ids */
  await pcFocus(q1,[0]);
  const id0=await q1.evaluate(()=>__f.App.pages[0].id);
  const hx0=await q1.evaluate(()=>__f.History.undo.length);
  await q1.keyboard.press('Control+x');
  await q1.waitForFunction(()=>__f.App.pages.length===5,null,{timeout:5000}).catch(()=>{});
  const hx1=await q1.evaluate(()=>[__f.App.pages.length,__f.History.undo.length,__f.History.undo.at(-1).label]);
  ok('Ctrl+X cuts the page out as one step',hx1[0]===5&&hx1[1]===hx0+1&&hx1[2]==='Delete page',hx1);
  await q1.keyboard.press('Control+z');await q1.waitForTimeout(250);
  await q1.keyboard.press('Control+v');
  await q1.waitForFunction(()=>__f.App.pages.length===7,null,{timeout:5000}).catch(()=>{});
  const r2=await q1.evaluate(()=>({n:__f.App.pages.length,ids:__f.App.pages.map(p=>p.id)}));
  ok('cut, undo, then Ctrl+V pastes a copy with a new id',r2.n===7&&r2.ids.filter(i=>i===id0).length===1&&r2.ids[1]!==id0);
  await q1.keyboard.press('Control+z');await q1.waitForTimeout(200);
  /* the move: cut a page, paste it back with its id */
  await q1.evaluate(()=>{const f=__f,[p0,p1,p2]=f.App.pages;p0.objs.push({id:'lk1',type:'link',x:50,y:50,w:80,h:30,rot:0,page:p2.id});f.App.outline=[{id:'bk1',title:'Third',page:p2.id,y:null,url:null,bold:false,italic:false,color:null,open:false,kids:[]}];f.objsChanged(p0);});
  await pcFocus(q1,[2]);
  const id2=await q1.evaluate(()=>__f.App.pages[2].id);
  await q1.keyboard.press('Control+x');
  await q1.waitForFunction(()=>__f.App.pages.length===5,null,{timeout:5000}).catch(()=>{});
  await pcFocus(q1,[0]);
  await q1.keyboard.press('Control+v');
  await q1.waitForFunction(()=>__f.App.pages.length===6,null,{timeout:5000}).catch(()=>{});
  const r3=await q1.evaluate(id2=>({idx:__f.App.pages.findIndex(p=>p.id===id2),link:__f.App.pages[0].objs.find(o=>o.id==='lk1')?.page===id2,bm:__f.App.outline[0].page===id2,n:__f.App.pages.length}),id2);
  ok('cut and paste back is a move: the page returns with its id, so its link and bookmark work again',r3.idx===1&&r3.link&&r3.bm&&r3.n===6,r3);
  await q1.keyboard.press('Control+v');
  await q1.waitForFunction(()=>__f.App.pages.length===7,null,{timeout:5000}).catch(()=>{});
  const r4=await q1.evaluate(id2=>({n:__f.App.pages.length,same:__f.App.pages.filter(p=>p.id===id2).length,ids:new Set(__f.App.pages.map(p=>p.id)).size}),id2);
  ok('a second Ctrl+V pastes a copy with a new id',r4.n===7&&r4.same===1&&r4.ids===7,r4);
  await q1.keyboard.press('Control+z');await q1.waitForTimeout(200);
  /* refusals leave the clip alone */
  const q1b=await pcOpen('pages.pdf',6);
  await q1b.evaluate(()=>{__f.setGroup('organize');});await q1b.waitForTimeout(300);
  await pcFocus(q1b,[0,1,2,3,4,5]);
  const s0=await q1b.evaluate(()=>({h:__f.History.undo.length,n:__f.App.pages.length,st:__f.PageClip.stamp}));
  await q1b.keyboard.press('Control+x');await q1b.waitForTimeout(500);
  const s1=await q1b.evaluate(()=>({h:__f.History.undo.length,n:__f.App.pages.length,st:__f.PageClip.stamp,pend:!!__f.PageClip.pend,t:[...document.querySelectorAll('.toast')].map(t=>t.textContent).join('|')}));
  ok('cutting every page is refused: nothing changes and nothing is held',s1.h===s0.h&&s1.n===6&&!s1.st&&!s1.pend&&/at least one page/.test(s1.t),s1);
  await pcFocus(q1b,[0]);ok('the page copy committed',await pcCopy(q1b));
  const st1=await q1b.evaluate(()=>__f.PageClip.stamp);
  await pcFocus(q1b,[0,1,2,3,4,5]);await q1b.keyboard.press('Control+x');await q1b.waitForTimeout(300);
  ok('after a copy, a refused cut leaves that copy pasteable',!!st1&&(await q1b.evaluate(()=>__f.PageClip.stamp))===st1&&(await q1b.evaluate(()=>__f.App.pages.length))===6);
  /* the desk: a page copy never pastes as an object, and S-clip-21's rule holds */
  await q1b.evaluate(()=>{__f.setGroup('view');});await q1b.waitForTimeout(300);
  await q1b.evaluate(()=>{document.querySelector('#desk').focus();});
  const d1=await q1b.evaluate(()=>__f.App.pages.reduce((k,p)=>k+p.objs.length,0));
  await q1b.keyboard.press('Control+v');await q1b.waitForTimeout(400);
  ok('after a page copy the desk’s Ctrl+V changes nothing',(await q1b.evaluate(()=>[__f.App.pages.length,__f.App.pages.reduce((k,p)=>k+p.objs.length,0)])).join()===[6,d1].join());
  /* an object copy disarms the page paste (the page menu's Copy with its write refused sets PageClip.loose) */
  await q1b.evaluate(()=>{navigator.clipboard.writeText=()=>Promise.reject(new Error('no'));});
  await q1b.evaluate(()=>{__f.setGroup('organize');});await q1b.waitForTimeout(300);
  await pcFocus(q1b,[1]);
  await q1b.evaluate(()=>{__f.PageClip.menuCopy([__f.App.pages[1]]);});await q1b.waitForTimeout(300);
  const lo1=await q1b.evaluate(()=>__f.PageClip.loose);
  await q1b.evaluate(()=>{const f=__f,p=f.App.pages[0];p.objs.push({id:'ob1',type:'rect',x:20,y:20,w:50,h:40,rot:0,bd:'#000000',bw:1,fill:null});f.Sel.set(p.id,['ob1']);f.copySel();});
  const lo2=await q1b.evaluate(()=>__f.PageClip.loose);
  await pcFocus(q1b,[0]);await q1b.keyboard.press('Control+v');await q1b.waitForTimeout(400);
  ok('an object copy disarms the page paste',lo1===true&&lo2===false&&(await q1b.evaluate(()=>__f.App.pages.length))===6,[lo1,lo2]);
  await q1b.evaluate(()=>{__f.PageClip.loose=true;});
  await q1b.keyboard.press('Control+v');await q1b.waitForFunction(()=>__f.App.pages.length===7,null,{timeout:4000}).catch(()=>{});
  ok('with the stamp unwritable (loose), Ctrl+V in Organize pastes the pages held',(await q1b.evaluate(()=>__f.App.pages.length))===7);
  /* the page menu */
  const mn=async sel=>{await q1b.click(sel,{button:'right'});await q1b.waitForSelector('.menu');return q1b.evaluate(()=>[...document.querySelectorAll('.menu button')].map(b=>({t:b.textContent.replace(/\s+/g,' ').trim(),d:b.disabled})));};
  const m1=await mn('#org .og-card >> nth=0');
  ok('the Organize page menu lists Copy, Cut and Paste after Duplicate',/^Duplicate page/.test(m1.find(x=>/^Duplicate/.test(x.t))?.t||'')&&m1.findIndex(x=>/^Copy page/.test(x.t))===m1.findIndex(x=>/^Duplicate/.test(x.t))+1&&m1.some(x=>/^Cut page/.test(x.t)&&!x.d)&&m1.some(x=>/^Paste/.test(x.t)&&!x.d),m1);
  if(process.env.SHOTS){await q1b.waitForTimeout(300);await SHOT(q1b,'pageclip-menu-org.png');}
  await q1b.keyboard.press('Escape');
  await pcFocus(q1b,[0,1,2,3,4,5,6]);
  const m2=await mn('#org .og-card >> nth=0');
  ok('Cut is disabled when every page is selected',m2.some(x=>/^Cut/.test(x.t)&&x.d),m2);
  await q1b.keyboard.press('Escape');
  /* the sidebar */
  await q1b.evaluate(()=>{__f.setGroup('view');__f.PageSel.clear();});await q1b.waitForTimeout(400);
  await q1b.click('#thumbs .thumb >> nth=1');
  const n0=await q1b.evaluate(()=>__f.App.pages.length);
  await q1b.keyboard.press('Control+c');await q1b.keyboard.press('Control+v');
  await q1b.waitForFunction(n=>__f.App.pages.length===n+1,n0,{timeout:5000}).catch(()=>{});
  const sd1=await q1b.evaluate(()=>({n:__f.App.pages.length,si:__f.App.pages.map(p=>p.si).join(),foc:!!document.activeElement?.closest('#thumbs .thumb')}));
  ok('sidebar: click a thumb, Ctrl+C, Ctrl+V: the copy lands after that page and the focus stays on a thumb',sd1.n===n0+1&&sd1.si.split(',')[1]===sd1.si.split(',')[2]&&sd1.foc,sd1);
  await q1b.keyboard.press('Control+v');await q1b.waitForFunction(n=>__f.App.pages.length===n+2,n0,{timeout:5000}).catch(()=>{});
  ok('a second Ctrl+V in the sidebar pastes again',(await q1b.evaluate(()=>__f.App.pages.length))===n0+2);
  await q1b.evaluate(()=>{const b=[...document.querySelectorAll('#thumbs .thumb')][4];b.focus();});
  const pg4=await q1b.evaluate(()=>__f.App.pages[4].id);
  await q1b.keyboard.press('Control+v');await q1b.waitForFunction(n=>__f.App.pages.length===n+3,n0,{timeout:5000}).catch(()=>{});
  const sd2=await q1b.evaluate(id=>({i:__f.App.pages.findIndex(p=>p.id===id),sel:__f.PageSel.list().map(p=>__f.App.pages.indexOf(p)).join()}),pg4);
  ok('a Tab or arrow to another thumb makes it the place: the pages land after the focused thumb and become the selection',sd2.i===4&&sd2.sel==='5',sd2);
  /* text selected on the page, then a thumb clicked: pages are copied, not the text */
  await q1b.waitForSelector('.textLayer span',{timeout:8000});
  const pre1=await q1b.evaluate(()=>{const s=document.querySelector('.textLayer span');const r=document.createRange();r.selectNodeContents(s);getSelection().removeAllRanges();getSelection().addRange(r);return !getSelection().isCollapsed;});
  await q1b.click('#thumbs .thumb >> nth=0');
  const sel1=pre1&&await q1b.evaluate(()=>getSelection().isCollapsed);
  await pcCopy(q1b).catch(()=>{});await q1b.keyboard.press('Control+v');
  await q1b.waitForFunction(n=>__f.App.pages.length===n+4,n0,{timeout:5000}).catch(()=>{});
  ok('text selected earlier does not turn Ctrl+C on a thumb into a text copy',sel1&&(await q1b.evaluate(()=>__f.App.pages.length))===n0+4,sel1);
  /* a picture or other text pasted with a thumb focused still lands on the page, not as pages */
  await q1b.evaluate(()=>{__f.PageClip.loose=false;});
  const pa1=await q1b.evaluate(()=>{const f=__f,n=f.App.pages.length,o=f.App.pages.map(p=>p.objs.length);const dt=new DataTransfer();dt.setData('text/plain','some words');document.activeElement.dispatchEvent(new ClipboardEvent('paste',{clipboardData:dt,bubbles:true,cancelable:true}));return {n,o};});
  await q1b.waitForTimeout(600);
  const pa2=await q1b.evaluate(o=>{const f=__f;const d=f.App.pages.map((p,i)=>p.objs.length-o[i]);const pg=f.App.pages[d.findIndex(x=>x>0)];return {n:f.App.pages.length,d,txt:pg?pg.objs.filter(x=>x.type==='text').map(x=>x.text):null,lbl:f.History.undo.at(-1)?.label};},pa1.o);
  ok('a text paste with a thumb focused lands on the page as text, not as pages',pa2.n===pa1.n&&pa2.d.reduce((a,b)=>a+b,0)===1&&pa2.txt&&pa2.txt.includes('some words')&&pa2.lbl==='Paste text',[pa1,pa2]);
  /* the positive control: the real stamp as the clipboard text adds pages and no text object */
  const pa3=await q1b.evaluate(()=>({st:__f.PageClip.stamp}));
  await q1b.evaluate(st=>{const dt=new DataTransfer();dt.setData('text/plain',st);document.activeElement.dispatchEvent(new ClipboardEvent('paste',{clipboardData:dt,bubbles:true,cancelable:true}));},pa3.st);
  await q1b.waitForFunction(n=>__f.App.pages.length>n,pa1.n,{timeout:5000}).catch(()=>{});
  ok('the same paste with the page stamp adds pages and no text object',pa3.st&&(await q1b.evaluate(()=>__f.App.pages.length))>pa1.n&&!(await q1b.evaluate(()=>__f.App.pages.some(p=>p.objs.some(o=>/folio:pages/.test(o.text||''))))),[pa3.st,pa1.n]);
  if(process.env.SHOTS){await SHOT(q1b,'pageclip-sidebar-1400.png');await q1b.setViewportSize({width:2400,height:1100});await q1b.waitForTimeout(400);await SHOT(q1b,'pageclip-sidebar-2400.png');await q1b.setViewportSize({width:1400,height:900});}
  await q1b.click('#thumbs .thumb >> nth=0',{button:'right'});await q1b.waitForSelector('.menu');
  const m3=await q1b.evaluate(()=>[...document.querySelectorAll('.menu button')].map(b=>b.textContent.replace(/\s+/g,' ').trim()));
  ok('the sidebar page menu lists Copy, Cut and Paste',m3.some(t=>/^Copy page/.test(t))&&m3.some(t=>/^Cut page/.test(t))&&m3.some(t=>/^Paste/.test(t)),m3);
  await q1b.keyboard.press('Escape');
  /* review round 1, group A: a paste waits for the capture it named, the page menu's Cut writes the stamp, a paste works from its own clip */
  {
  const rcq=await pcOpen('pages.pdf',6);
  const rcPaste=t=>rcq.evaluate(t=>{const dt=new DataTransfer();dt.setData('text/plain',t);return !document.dispatchEvent(new ClipboardEvent('paste',{clipboardData:dt,bubbles:true,cancelable:true}));},t);
  const rcN=()=>rcq.evaluate(()=>__f.App.pages.length);
  await rcq.evaluate(()=>{__f.setGroup('organize');});await rcq.waitForTimeout(300);
  /* R1: the capture a paste waited for was stopped: the older clip is not pasted */
  await pcFocus(rcq,[1]);ok('the page copy committed',await pcCopy(rcq));
  const rcSt0=await rcq.evaluate(()=>__f.PageClip.stamp);
  const rcSt1=await rcq.evaluate(()=>{
    const f=__f,o=f.FieldModel.get;window.__rcFm=o;
    const g=new Promise(r=>{window.__rcGate=r;});
    f.FieldModel.get=async function(){await g;return o.apply(this,arguments);};
    return f.PageClip.copy([f.App.pages[2]]).stamp;
  });
  await rcq.evaluate(()=>document.querySelectorAll('.toast').forEach(t=>t.remove()));
  await rcPaste(rcSt1);
  await rcq.evaluate(()=>{__f.PageClip.gen++;window.__rcGate();});/* a newer copy bumps gen: the capture stops */
  await rcq.waitForTimeout(500);
  await rcq.evaluate(()=>{__f.FieldModel.get=window.__rcFm;});
  ok('a paste that waited for a capture that stopped pastes nothing, not the older clip',!!rcSt0&&(await rcN())===6&&(await rcq.evaluate(()=>__f.PageClip.stamp))===rcSt0&&(await rcq.evaluate(()=>[...document.querySelectorAll('.toast')].filter(t=>/Copying stopped/.test(t.textContent)).length))===1);
  /* R3: a copy committed during a paste does not change what that paste puts in */
  await pcFocus(rcq,[1]);
  const rcId=await rcq.evaluate(()=>__f.App.pages[1].id);
  await rcq.evaluate(async()=>{await __f.PageClip.cutPages([__f.App.pages[1]]);});
  await rcq.evaluate(()=>{const f=__f;f.FormNames.q=new Promise(r=>{window.__rcGate2=r;});window.__rcPp=f.PageClip.paste();});
  await rcq.waitForTimeout(150);
  await rcq.evaluate(async()=>{const r=__f.PageClip.copy([__f.App.pages[0]]);await r.done;});
  await rcq.evaluate(()=>{__f.FormNames.q=Promise.resolve();window.__rcGate2();});
  const rcIds=await rcq.evaluate(()=>window.__rcPp);
  ok('a copy committed during a paste does not change that paste: the cut page still returns as itself',Array.isArray(rcIds)&&rcIds[0]===rcId&&(await rcN())===6,[rcIds,rcId]);
  /* R2: the page menu's Cut writes the stamp, so Ctrl+V puts the page back (written, and refused: the loose path) */
  for(const [mode,tag] of [['res','written'],['rej','refused']]){
    await rcq.evaluate(m=>{window.__rcW=null;navigator.clipboard.writeText=t=>{if(m==='rej') return Promise.reject(new Error('no'));window.__rcW=t;return Promise.resolve();};},mode);
    const id=await rcq.evaluate(()=>__f.App.pages[2].id);
    await rcq.evaluate(async()=>{await __f.PageClip.cutPages([__f.App.pages[2]]);});
    await rcq.waitForTimeout(100);
    const w=await rcq.evaluate(()=>window.__rcW);
    const n5=await rcN();
    await rcPaste(w||'');
    await rcq.waitForFunction(()=>__f.App.pages.length===6,null,{timeout:3000}).catch(()=>{});
    ok('the page menu’s Cut, stamp '+tag+': Ctrl+V puts the page back with its id',n5===5&&(mode==='rej'||w===(await rcq.evaluate(()=>__f.PageClip.stamp)))&&(await rcq.evaluate(id=>__f.App.pages.some(p=>p.id===id),id)),[n5,w]);
  }
  /* A-nits: a keyboard copy clears loose; a cut that cannot remove its pages says it was a copy */
  await rcq.evaluate(()=>{__f.PageClip.loose=true;});
  await pcFocus(rcq,[0]);ok('the page copy committed',await pcCopy(rcq));
  ok('a keyboard page copy that writes its stamp clears loose',(await rcq.evaluate(()=>__f.PageClip.loose))===false);
  await pcFocus(rcq,[1]);
  await rcq.evaluate(()=>{const f=__f;window.__rcCut=f.PageClip.cutPages([f.App.pages[1]]);f.App.pages.splice(1,1);});/* the pages change before the capture ends */
  await rcq.evaluate(()=>window.__rcCut);
  ok('a cut that could not take its pages out says they were copied',await rcq.evaluate(()=>[...document.querySelectorAll('.toast')].some(t=>/copied, not cut/.test(t.textContent))));
  await rcq.close();
  }
  /* review round 2, group A (P1-P4): a paste that waited keeps to its own document, one rule for which copy it asks for, exact toast counts */
  {
  const pwq=await pcOpen('pages.pdf',6);
  const pwE=(fn,a)=>pwq.evaluate(fn,a);
  const [pwFc]=await Promise.all([pwq.waitForEvent('filechooser'),pwq.click('#top [data-act="open"]')]);
  await pwFc.setFiles(path.join(D7,'form.pdf'));
  await pwq.waitForFunction(()=>__f.App.docName==='form.pdf'&&__f.App.pages.length===1&&!!document.querySelector('#pages .pw canvas'),null,{timeout:20000});await pwq.waitForTimeout(400);
  const pwGo=async n=>{
    await pwE(async n=>{const e=__f.Docs.list.find(x=>(x.id===__f.App.docId?__f.App.docName:x.name)===n);await __f.Docs.activate(e.id);},n);
    await pwq.waitForFunction(n=>__f.App.docName===n&&!__f.Docs.entry()?.parked&&__f.App.pages.length>0,n,{timeout:20000});await pwq.waitForTimeout(400);
  };
  const pwHold=()=>pwE(()=>{const f=__f,o=f.FieldModel.get,mine=new Set(f.App.pages.map(p=>p.id));window.__pwFm=o;const g=new Promise(r=>{window.__pwGate=r;});f.FieldModel.get=async function(p){if(mine.has(p.id)) await g;return o.apply(this,arguments);};});
  const pwFree=()=>pwE(()=>{__f.FieldModel.get=window.__pwFm;window.__pwGate();});
  const pwPaste=t=>pwE(t=>{const dt=new DataTransfer();dt.setData('text/plain',t);return !document.dispatchEvent(new ClipboardEvent('paste',{clipboardData:dt,bubbles:true,cancelable:true}));},t);
  const pwClear=()=>pwE(()=>document.querySelectorAll('.toast').forEach(t=>t.remove()));
  const pwToasts=()=>pwE(()=>[...document.querySelectorAll('.toast')].map(t=>t.textContent.replace(/\s+/g,' ').trim()));
  const pwIdle=()=>pwq.waitForFunction(()=>!__f.PageClip.pend,null,{timeout:10000});
  const pwMenuPaste=async()=>{await pwE(()=>{__f.setGroup('edit');});await pwq.waitForTimeout(300);await pwq.click('#thumbs .thumb >> nth=0',{button:'right'});await pwq.waitForSelector('.menu');await pwq.click('.menu button:has-text("Paste")');};
  const pwFocusA=()=>pwE(()=>{const f=__f;if(!f.Org.on) f.setGroup('organize');f.PageSel.set([f.App.pages[0].id],null);f.Org.focus(f.Org.views.get(f.App.pages[0].id));});
  const pwSt=()=>pwE(()=>({n:__f.App.pages.length,h:__f.History.undo.length}));
  await pwGo('pages.pdf');await pwE(()=>{__f.setGroup('organize');});await pwq.waitForTimeout(300);
  const pwA0=await pwSt();
  await pwGo('form.pdf');await pwE(()=>{__f.setGroup('organize');});await pwq.waitForTimeout(300);
  const pwB0=await pwSt();
  /* P1: copy in A with the capture held, paste in B (the event, then the page menu's Paste), A comes back, the capture ends */
  for(const via of ['the paste event','the page menu’s Paste']){
    await pwGo('pages.pdf');
    const st=await pwHold().then(()=>pwE(()=>__f.PageClip.copy([__f.App.pages[1]]).stamp));
    await pwGo('form.pdf');await pwClear();
    if(via==='the paste event') await pwPaste(st);else await pwMenuPaste();
    await pwq.waitForTimeout(200);
    await pwGo('pages.pdf');
    await pwFree();await pwIdle();await pwq.waitForTimeout(500);
    const a=await pwSt(),t=(await pwToasts()).filter(x=>/stopped/.test(x));
    await pwGo('form.pdf');const pwB=await pwSt();
    ok('a paste asked in B that waited for A’s capture does not land in A or B ('+via+'): one toast, "Pasting stopped"',a.n===pwA0.n&&a.h===pwA0.h&&pwB.n===pwB0.n&&pwB.h===pwB0.h&&t.length===1&&/^Pasting stopped/.test(t[0]),[a,pwB,pwA0,pwB0,t]);
    await pwE(()=>{__f.PageClip.stamp=null;__f.PageClip.pages=null;});
  }
  /* (b) the capture itself stops while B is in front: its own toast, the paste says nothing more. An older clip is held, and B is in Organize, so the paste event reaches paste() */
  await pwGo('pages.pdf');
  await pwE(()=>{navigator.clipboard.writeText=()=>Promise.resolve();__f.PageClip.stamp=null;__f.PageClip.pages=null;__f.PageClip.loose=false;});await pwFocusA();
  ok('the page copy committed',await pcCopy(pwq));
  const pwOldB=await pwE(()=>__f.PageClip.stamp);
  const pwSt1=await pwHold().then(()=>pwE(()=>__f.PageClip.copy([__f.App.pages[1]]).stamp));
  await pwGo('form.pdf');await pwE(()=>{__f.setGroup('organize');});await pwq.waitForTimeout(300);await pwClear();
  const pwTook=await pwPaste(pwSt1);await pwq.waitForTimeout(200);
  await pwFree();await pwIdle();await pwq.waitForTimeout(500);
  {const pwB=await pwSt(),t=(await pwToasts()).filter(x=>/stopped/.test(x));
  ok('a capture that stops while B is in front, an older clip held: the page paste took the event, no pages are added, and one toast, the capture’s own',pwTook===true&&!!pwOldB&&pwOldB!==pwSt1&&pwB.n===pwB0.n&&pwB.h===pwB0.h&&t.length===1&&/^Copying stopped: another document/.test(t[0]),[pwTook,pwB,t]);}
  /* (b2) the paste starts in A, A's capture stops because B comes to the front: the paste is quiet, the capture's toast is the only one */
  await pwGo('pages.pdf');
  const pwA2=await pwSt();
  await pwHold().then(()=>pwE(()=>__f.PageClip.copy([__f.App.pages[1]])));
  await pwMenuPaste();await pwq.waitForTimeout(200);
  await pwGo('form.pdf');await pwClear();
  await pwFree();await pwIdle();await pwq.waitForTimeout(500);
  {const pwB=await pwSt(),t=(await pwToasts()).filter(x=>/stopped/.test(x));
  await pwGo('pages.pdf');const a=await pwSt();
  ok('a paste asked in A whose capture stops when B comes to the front: nothing is added in A or B, and one toast',a.n===pwA2.n&&a.h===pwA2.h&&pwB.n===pwB0.n&&pwB.h===pwB0.h&&t.length===1&&/^Copying stopped: another document/.test(t[0]),[a,pwA2,pwB,t]);}
  /* (c) a refused clipboard write (loose) does not make the paste take an older clip */
  await pwGo('pages.pdf');
  await pwE(()=>{navigator.clipboard.writeText=()=>Promise.reject(new Error('no'));});
  await pwE(()=>{__f.PageClip.stamp=null;});await pwFocusA();
  ok('the page copy committed',await pcCopy(pwq));
  const pwOld=await pwE(()=>__f.PageClip.stamp);
  await pwHold();
  await pwE(()=>{__f.PageClip.menuCopy([__f.App.pages[2]]);});
  const pwLoose=await pwE(()=>__f.PageClip.loose);
  await pwGo('form.pdf');await pwClear();
  await pwMenuPaste();await pwq.waitForTimeout(200);
  await pwFree();await pwIdle();await pwq.waitForTimeout(500);
  {const pwB=await pwSt(),t=(await pwToasts()).filter(x=>/stopped/.test(x));
  ok('a loose paste in B while A’s capture is held pastes neither the new nor the older clip: one toast',pwLoose===true&&!!pwOld&&pwB.n===pwB0.n&&pwB.h===pwB0.h&&t.length===1,[pwLoose,pwB,t]);}
  /* (d) the clipboard still holds the first stamp while the newer copy's write is pending: the paste takes the newer copy, with no false toast */
  await pwGo('pages.pdf');await pwFocusA();
  await pwE(()=>{__f.PageClip.stamp=null;});
  await pwE(()=>{navigator.clipboard.writeText=()=>Promise.resolve();});
  ok('the page copy committed',await pcCopy(pwq));
  const pwS1=await pwE(()=>__f.PageClip.stamp),pwA1=await pwSt();
  await pwE(()=>{navigator.clipboard.writeText=()=>new Promise(r=>{window.__pwW=r;});});
  await pwHold();
  const pwS2=await pwE(()=>{const f=__f,r=f.PageClip.copy([f.App.pages[2]]);f.PageClip.writeStamp(r.stamp);return r.stamp;});
  await pwClear();await pwPaste(pwS1);await pwq.waitForTimeout(200);
  await pwE(()=>{window.__pwW();});await pwq.waitForTimeout(100);/* the write resolves first: loose is false when the capture commits */
  await pwFree();await pwIdle();
  await pwq.waitForFunction(n=>__f.App.pages.length===n+1,pwA1.n,{timeout:5000}).catch(()=>{});await pwq.waitForTimeout(150);/* state first; the settle is for the no-toast part */
  {const a=await pwSt(),t=(await pwToasts()).filter(x=>/stopped/.test(x));
  ok('Ctrl+V with the older stamp on the clipboard while a newer copy commits: the newer copy is pasted, no toast',pwS1!==pwS2&&a.n===pwA1.n+1&&t.length===0,[a,pwA1,t]);}
  /* Q1: nothing held, the capture stopped without a toast of its own: the paste says so, once */
  await pwGo('pages.pdf');await pwFocusA();
  await pwE(()=>{const P=__f.PageClip;P.stamp=null;P.pages=null;P.loose=false;});
  const pwQ1a=await pwSt();
  const pwQ1s=await pwHold().then(()=>pwE(()=>__f.PageClip.copy([__f.App.pages[1]]).stamp));
  await pwClear();await pwPaste(pwQ1s);await pwq.waitForTimeout(200);
  await pwE(()=>{__f.PageClip.gen++;});/* a newer copy: the capture stops */
  await pwFree();await pwIdle();await pwq.waitForTimeout(500);
  {const a=await pwSt(),t=(await pwToasts()).filter(x=>/Copying stopped/.test(x));
  ok('a paste that waited for a capture that stopped, with no older clip held, says "Copying stopped" once and adds nothing',a.n===pwQ1a.n&&a.h===pwQ1a.h&&t.length===1&&!(await pwE(()=>__f.PageClip.stamp)),[a,pwQ1a,t]);}
  /* Q2: an older stamp's write resolving does not clear loose while a newer copy is the clipboard's owner */
  await pwE(()=>{window.__q2W=[];navigator.clipboard.writeText=()=>new Promise(r=>{window.__q2W.push(r);});});
  await pwE(()=>{const f=__f,P=f.PageClip;P.menuCopy([f.App.pages[0]]);});
  const pwQ2s1=await pwE(()=>{const P=__f.PageClip;return P.pend?.stamp||P.stamp;});
  await pwE(()=>{const f=__f,P=f.PageClip;P.menuCopy([f.App.pages[2]]);});
  await pwIdle();
  const pwQ2s2=await pwE(()=>__f.PageClip.stamp);
  await pwE(()=>{window.__q2W[0]();});await pwq.waitForTimeout(150);
  const pwQ2loose=await pwE(()=>__f.PageClip.loose),pwQ2n=(await pwSt()).n;
  const pwQ2id=await pwE(()=>__f.App.pages[2].id);
  await pwE(()=>{const f=__f;f.setGroup('organize');f.PageSel.set([f.App.pages[0].id],null);f.Org.focus(f.Org.views.get(f.App.pages[0].id));});
  await pwPaste(pwQ2s1);
  await pwq.waitForFunction(n=>__f.App.pages.length===n+1,pwQ2n,{timeout:5000}).catch(()=>{});
  const pwQ2=await pwE(id=>{const P=__f.App.pages,c=P[1];return {n:P.length,txt:c&&c.objs.length,same:!!c&&c.src===P.find(p=>p.id===id)?.src&&c.si===P.find(p=>p.id===id)?.si,si:c?.si,want:P.find(p=>p.id===id)?.si};},pwQ2id);
  ok('an older stamp’s write resolving leaves loose set while a newer copy is pending, and Ctrl+V with the older stamp pastes the newer copy',pwQ2s1!==pwQ2s2&&pwQ2loose===true&&pwQ2.n===pwQ2n+1&&pwQ2.same,[pwQ2loose,pwQ2]);
  await pwE(()=>{window.__q2W.forEach(r=>r());navigator.clipboard.writeText=()=>Promise.resolve();});
  await pwE(()=>{navigator.clipboard.writeText=()=>Promise.resolve();});
  /* Round 4: a menu copy whose capture failed before its write resolved: that write is the newest copy's and clears loose, so a
     later paste of something else takes no older clip */
  await pwFocusA();
  const r4Old=await pwE(()=>__f.PageClip.stamp),r4n0=await pwSt();
  await pwE(()=>{const f=__f;window.__r4W=[];navigator.clipboard.writeText=()=>new Promise(r=>{window.__r4W.push(r);});window.__r4Fm=f.FieldModel.get;f.FieldModel.get=()=>Promise.reject(new Error('round 4: the capture fails'));});
  const r4s=await pwE(()=>{const f=__f,P=f.PageClip;P.menuCopy([f.App.pages[1]]);return P.last;});
  await pwIdle();
  const r4Mid=await pwE(()=>({loose:__f.PageClip.loose,stamp:__f.PageClip.stamp}));
  await pwE(()=>{__f.FieldModel.get=window.__r4Fm;window.__r4W.forEach(r=>r());});await pwq.waitForTimeout(150);
  const r4Loose=await pwE(()=>__f.PageClip.loose);
  await pwFocusA();await pwClear();
  const r4Took=await pwPaste('Some text copied in another app');
  await pwq.waitForTimeout(400);
  {const a=await pwSt();
  ok('a menu copy whose capture failed before its write resolved: the write clears loose, and a later paste of other text pastes no older clip',!!r4Old&&r4s!==r4Old&&r4Mid.loose===true&&r4Mid.stamp===r4Old&&r4Loose===false&&r4Took===false&&a.n===r4n0.n&&a.h===r4n0.h,[r4Old,r4s,r4Mid,r4Loose,r4Took,a,r4n0]);}
  /* Round 5: the newest copy's write refused and its capture failed: loose stays set but asks for nothing once that capture stopped,
     so a paste of something else takes no older clip, and the older clip still pastes for its own stamp */
  await pwFocusA();
  const r5Old=await pwE(()=>__f.PageClip.stamp),r5n0=await pwSt();
  await pwE(()=>{const f=__f;navigator.clipboard.writeText=()=>Promise.reject(new Error('round 5: the write is refused'));window.__r5Fm=f.FieldModel.get;f.FieldModel.get=()=>Promise.reject(new Error('round 5: the capture fails'));});
  const r5s=await pwE(()=>{const f=__f,P=f.PageClip;P.menuCopy([f.App.pages[1]]);return P.last;});
  await pwIdle();await pwq.waitForTimeout(100);
  const r5Mid=await pwE(()=>({loose:__f.PageClip.loose,stamp:__f.PageClip.stamp,pend:!!__f.PageClip.pend}));
  await pwE(()=>{__f.FieldModel.get=window.__r5Fm;});
  await pwFocusA();await pwClear();
  const r5Other=await pwPaste('Some text copied in another app');
  await pwq.waitForTimeout(400);
  const r5a=await pwSt();
  const r5Own=await pwPaste(r5Old);
  await pwq.waitForFunction(n=>__f.App.pages.length===n+1,r5n0.n,{timeout:5000}).catch(()=>{});
  const r5b=await pwSt();
  ok('a menu copy whose write was refused and whose capture failed: loose stays set but asks for nothing, a paste of other text adds nothing, and the older clip still pastes for its own stamp',
    !!r5Old&&r5s!==r5Old&&r5Mid.loose===true&&r5Mid.stamp===r5Old&&!r5Mid.pend&&r5Other===false&&r5a.n===r5n0.n&&r5a.h===r5n0.h&&r5Own===true&&r5b.n===r5n0.n+1,[r5Old,r5s,r5Mid,r5Other,r5a,r5Own,r5b,r5n0]);
  await pwE(()=>{navigator.clipboard.writeText=()=>Promise.resolve();});
  await pwq.close();
  /* P4: a cut whose other pages are gone ends as a copy with one toast */
  {
  const cutCopyPg=await pcOpen('pages.pdf',6);
  await cutCopyPg.evaluate(()=>{const f=__f;f.Pages.remove(f.App.pages.slice(3),{quiet:true});});
  await cutCopyPg.waitForFunction(()=>__f.App.pages.length===3);
  await pcFocus(cutCopyPg,[0,1]);
  await cutCopyPg.evaluate(()=>{const f=__f,o=f.FieldModel.get,mine=new Set(f.App.pages.map(p=>p.id));window.__cutCopyFm=o;const g=new Promise(r=>{window.__cutCopyGate=r;});f.FieldModel.get=async function(p){if(mine.has(p.id)) await g;return o.apply(this,arguments);};});
  await cutCopyPg.keyboard.press('Control+x');
  await cutCopyPg.evaluate(()=>{const f=__f;f.Pages.remove([f.App.pages[2]],{quiet:true});document.querySelectorAll('.toast').forEach(t=>t.remove());});
  await cutCopyPg.evaluate(()=>{__f.FieldModel.get=window.__cutCopyFm;window.__cutCopyGate();});
  await cutCopyPg.waitForFunction(()=>!__f.PageClip.pend,null,{timeout:10000});await cutCopyPg.waitForTimeout(400);
  const cutCopyR=await cutCopyPg.evaluate(()=>({n:__f.App.pages.length,held:!!__f.PageClip.stamp,t:[...document.querySelectorAll('.toast')].map(t=>t.textContent.replace(/\s+/g,' ').trim())}));
  ok('a cut that ends as a copy because its other pages went: one toast, the pages stay, the clip is held',cutCopyR.n===2&&cutCopyR.held&&cutCopyR.t.length===1&&/copied, not cut/.test(cutCopyR.t[0]),cutCopyR);
  await cutCopyPg.close();
  }
  }
  /* within one document: typed values, shared names, links */
  const q2=await pcOpen('form.pdf',1);
  await q2.evaluate(async()=>{
    const f=__f;f.Pages.duplicate([f.App.pages[0]]);f.Pages.insertBlank(2);
    const [p1,p2,p3]=f.App.pages;
    f.App.fields[p1.src+':name']='Alice';
    const F=(id,x)=>({id,type:'field',kind:'text',name:'Text1',x,y:300,w:100,h:20,rot:0,bd:'#6B7A99',color:'#000000'});
    p1.objs.push(F('fa',20),{id:'la',type:'link',x:20,y:400,w:50,h:20,rot:0,page:p2.id},{id:'lb',type:'link',x:80,y:400,w:50,h:20,rot:0,page:p3.id});
    p2.objs.push(F('fb',20));
    f.objsChanged(p1);f.objsChanged(p2);
    f.setGroup('organize');
  });
  await q2.waitForTimeout(500);
  await pcFocus(q2,[0,1]);
  await q2.keyboard.press('Control+c');await q2.keyboard.press('Control+v');
  await q2.waitForFunction(()=>__f.App.pages.length===5,null,{timeout:6000}).catch(()=>{});
  const w1=await q2.evaluate(()=>{const f=__f,[a,b2,c1,c2,e]=f.App.pages,s=a.src;
    const nm=p=>p.objs.filter(o=>o.type==='field').map(o=>o.name).join();
    return {n:f.App.pages.length,ns:[a.fdup||'',c1.fdup||''],orig:f.App.fields[s+':name'],pasted:f.App.fields[s+':name@'+c1.fdup],names:[nm(a),nm(b2),nm(c1),nm(c2)],
      l1:c1.objs.find(o=>o.type==='link'&&o.page===c2.id)?1:0,l3:c1.objs.find(o=>o.type==='link'&&o.page===e.id)?1:0,shared:c1.fdup===c2.fdup,fresh:c1.fdup&&c1.fdup!==a.fdup&&c1.fdup!==b2.fdup};});
  ok('paste within a document: typed values travel under a new namespace, a name shared by two pages is renamed once for both, links follow the copies',w1.n===5&&w1.orig==='Alice'&&w1.pasted==='Alice'&&w1.names.join('|')==='Text1|Text1|Text1_2|Text1_2'&&w1.l1===1&&w1.l3===1&&w1.fresh&&!w1.shared,w1);
  /* the move rejoins a kept name and takes its current value; a value typed since the cut stays */
  const idB2=await q2.evaluate(()=>{const f=__f,b=f.App.pages[1],k=b.src+':';f.App.fields[k+'name@'+b.fdup]='Typed before';f.App.fields[k+'city@'+b.fdup]='City before';return b.id;});
  await q2.evaluate(()=>{const f=__f;f.PageSel.set([f.App.pages[1].id],f.App.pages[1].id);f.Org.focus(f.Org.views.get(f.App.pages[1].id));});
  await q2.keyboard.press('Control+x');
  await q2.waitForFunction(()=>__f.App.pages.length===4,null,{timeout:5000}).catch(()=>{});
  /* since the cut: one of the cut page's typed values changed, the other reset (deleted); a kept name's field changed; a new field */
  await q2.evaluate(id=>{const f=__f,s=f.App.pages[0].src,X=f.PageClip.pages.find(p=>p.id===id).fdup;f.App.fields[s+':name@'+X]='Typed after';delete f.App.fields[s+':city@'+X];
    const o=f.App.pages[0].objs.find(x=>x.name==='Text1');o.value='kept value';
    const p=f.App.pages[0];p.objs.push({id:'fnew',type:'field',kind:'text',name:'Newly',x:20,y:340,w:100,h:20,rot:0,bd:'#6B7A99',color:'#000000'});f.objsChanged(p);},idB2);
  await q2.evaluate(()=>{const f=__f;f.Org.focus(f.Org.views.get(f.App.pages[0].id));});
  await q2.keyboard.press('Control+v');
  await q2.waitForFunction(()=>__f.App.pages.length===5,null,{timeout:5000}).catch(()=>{});
  const w2=await q2.evaluate(id=>{const f=__f,s=f.App.pages[0].src,b2=f.App.pages.find(p=>p.id===id),X=b2.fdup;return {n:f.App.pages.length,v:f.App.fields[s+':name@'+X],hasCity:(s+':city@'+X) in f.App.fields,ns:X,value:b2.objs.find(o=>o.type==='field')?.value,nm:b2.objs.filter(o=>o.type==='field').map(o=>o.name).join()};},idB2);
  ok('the put-back keeps a value changed since the cut (a reset one stays reset, the clip’s own are not written back), and a kept name rejoins its field’s current value',w2.n===5&&!!w2.ns&&w2.v==='Typed after'&&w2.hasCity===false&&w2.value==='kept value'&&w2.nm==='Text1',w2);
  /* a name made after the cut that the cut page has: the put-back field gets a name used nowhere else and keeps its own value */
  await q2.evaluate(()=>{const f=__f,F=(id,n,v)=>({id,type:'field',kind:'text',name:n,x:20,y:360,w:100,h:20,rot:0,bd:'#6B7A99',color:'#000000',value:v}),[a,,,,e]=f.App.pages;
    a.objs.push(F('zk','Zed_2','Other'));f.objsChanged(a);e.objs.push(F('zm','Zed','Mine'));f.objsChanged(e);});
  const idE=await q2.evaluate(()=>__f.App.pages[4].id);
  await q2.evaluate(id=>{const f=__f;f.PageSel.set([id],id);f.Org.focus(f.Org.views.get(id));},idE);
  await q2.keyboard.press('Control+x');
  await q2.waitForFunction(()=>__f.App.pages.length===4,null,{timeout:5000}).catch(()=>{});
  await q2.evaluate(()=>{const f=__f,a=f.App.pages[0];a.objs.push({id:'zn',type:'field',kind:'text',name:'Zed',x:20,y:390,w:100,h:20,rot:0,bd:'#6B7A99',color:'#000000',value:'Newer'});f.objsChanged(a);});
  await q2.evaluate(()=>{const f=__f;f.Org.focus(f.Org.views.get(f.App.pages[0].id));});
  await q2.keyboard.press('Control+v');
  await q2.waitForFunction(()=>__f.App.pages.length===5,null,{timeout:5000}).catch(()=>{});
  const zedPut=await q2.evaluate(id=>{const f=__f,fl=f.App.pages.flatMap(p=>p.objs.filter(o=>o.type==='field')),back=f.App.pages.find(p=>p.id===id)?.objs.find(o=>o.type==='field');
    return {n:f.App.pages.length,back:back&&{name:back.name,value:back.value},others:Object.fromEntries(fl.filter(o=>o!==back).map(o=>[o.id,o.name+'='+o.value]))};},idE);
  ok('the put-back of a field whose name was taken after the cut: a name used nowhere else (not a kept page’s), its own value, the others untouched',zedPut.n===5&&zedPut.back?.value==='Mine'&&!['Zed','Zed_2'].includes(zedPut.back?.name)&&zedPut.others.zk==='Zed_2=Other'&&zedPut.others.zn==='Zed=Newer',zedPut);
  /* P6: a name freed and used again after the cut is another field's: the put-back doesn't rejoin it or take its value */
  await q2.evaluate(()=>{const f=__f,F=(id,n,v)=>({id,type:'field',kind:'text',name:n,x:20,y:420,w:100,h:20,rot:0,bd:'#6B7A99',color:'#000000',value:v}),P=f.App.pages;
    P[2].objs.push(F('sh1','Shr','Kept'));f.objsChanged(P[2]);P[4].objs.push(F('sh2','Shr','Cut'));f.objsChanged(P[4]);});
  await q2.evaluate(id=>{const f=__f;f.PageSel.set([id],id);f.Org.focus(f.Org.views.get(id));},idE);
  await q2.keyboard.press('Control+x');
  await q2.waitForFunction(()=>__f.App.pages.length===4,null,{timeout:5000}).catch(()=>{});
  await q2.evaluate(()=>{const f=__f,P=f.App.pages,F={id:'sh3',type:'field',kind:'text',name:'Shr',x:20,y:450,w:100,h:20,rot:0,bd:'#6B7A99',color:'#000000',value:'B'};
    P[2].objs=P[2].objs.filter(o=>o.id!=='sh1');f.objsChanged(P[2]);P[3].objs.push(F);f.objsChanged(P[3]);});
  await q2.evaluate(()=>{const f=__f;f.Org.focus(f.Org.views.get(f.App.pages[0].id));});
  await q2.keyboard.press('Control+v');
  await q2.waitForFunction(()=>__f.App.pages.length===5,null,{timeout:5000}).catch(()=>{});
  const w4=await q2.evaluate(id=>{const f=__f,fl=f.App.pages.flatMap(p=>p.objs.filter(o=>o.type==='field')),back=f.App.pages.find(p=>p.id===id)?.objs.find(o=>o.id==='sh2'),other=fl.find(o=>o.id==='sh3');
    return {n:f.App.pages.length,back:back&&{name:back.name,value:back.value},other:other&&{name:other.name,value:other.value}};},idE);
  ok('the put-back rejoins only a field that held its name at the cut: a name freed and used again is another field’s, and the pasted field keeps its own value',w4.n===5&&w4.back?.value==='Cut'&&w4.back.name!=='Shr'&&w4.other?.name==='Shr'&&w4.other.value==='B',w4);
  /* restricted documents refuse Copy and Cut */
  if(fs.existsSync(path.join(D7,'lim6.pdf'))){
    const q3=await pcOpen('lim6.pdf',2);
    await q3.evaluate(()=>{__f.setGroup('organize');});await q3.waitForTimeout(300);
    await pcFocus(q3,[0]);await q3.keyboard.press('Control+c');await q3.waitForTimeout(400);
    const lm=await q3.evaluate(()=>({st:__f.PageClip.stamp,pend:!!__f.PageClip.pend,t:[...document.querySelectorAll('.toast')].map(t=>t.textContent).join('|')}));
    ok('a document limited by its author refuses Copy until it is unlocked, and holds nothing',!lm.st&&!lm.pend&&/author limited this document/.test(lm.t)&&/Password/.test(lm.t),lm);
    /* the page menu leaves Cut enabled (the lock is the only reason), so it reaches the Password toast */
    await q3.evaluate(()=>{document.querySelectorAll('.toast').forEach(t=>t.remove());});
    const lmm=await q3.evaluate(()=>{const f=__f,L=f.Pages.menu(),c=L.find(x=>x&&/^Cut page/.test(x.label||''));const off=c?!!c.disabled:null;if(c) c.run();return {off};});
    await q3.waitForTimeout(400);
    Object.assign(lmm,await q3.evaluate(()=>({st:__f.PageClip.stamp,pend:!!__f.PageClip.pend,n:__f.App.pages.length})));/* read after the wait: a cut that went through would show here */
    /* Copy to document… and Move to document… are enabled only with a second document open; their refusal is the same code path (PageClip.copy), so it isn't opened here */
    ok('the page menu’s Cut on a limited document is enabled and ends in the Password toast, nothing cut',lmm.off===false&&!lmm.st&&!lmm.pend&&lmm.n===2&&(await q3.evaluate(()=>[...document.querySelectorAll('.toast')].some(t=>/author limited this document/.test(t.textContent)))),lmm);
    const q4=await b.newPage({viewport:{width:1400,height:900}});
    q4.on('pageerror',e=>errs.push(e.message));
    await q4.route('**/pdf-lib.min.js',r=>r.fulfill({path:PL,contentType:'text/javascript'}));
    await q4.goto('http://127.0.0.1:'+HP+'/index.html');await q4.waitForFunction(()=>window.__f);
    const [fc4]=await Promise.all([q4.waitForEvent('filechooser'),q4.click('#hmain .tile[data-act="open"]')]);await fc4.setFiles(path.join(D7,'prot6.pdf'));
    await q4.waitForSelector('.dlg input[type="password"]',{timeout:10000});await q4.fill('.dlg input[type="password"]','u1');await q4.click('.dlg footer .btn.primary');
    await q4.waitForFunction(()=>__f.App.docName==='prot6.pdf'&&__f.App.pages.length===2,null,{timeout:15000});
    await q4.evaluate(()=>{__f.setGroup('organize');});await q4.waitForTimeout(400);
    await pcFocus(q4,[0]);await q4.keyboard.press('Control+x');await q4.waitForTimeout(500);
    const lm2=await q4.evaluate(()=>({st:__f.PageClip.stamp,n:__f.App.pages.length,lock:!!__f.App.protect?.lock}));
    ok('a protected PDF opened with its open password is still locked: Cut is refused too',lm2.lock&&!lm2.st&&lm2.n===2,lm2);
  }
  }
  /* ----- Page clipboard (v1.5.1), step 3: into another document, Copy to document… and Move to document… ----- */
  {
  const pcCopy3=async(q,key)=>{const old=await q.evaluate(()=>__f.PageClip.stamp);await q.keyboard.press(key||'Control+c');return q.waitForFunction(s=>!__f.PageClip.pend&&!!__f.PageClip.stamp&&__f.PageClip.stamp!==s,old,{timeout:10000}).then(()=>true,()=>false);};
  for(const c of b.contexts()) await c.close().catch(()=>{});
  require('fs').writeFileSync(path.join(D7,'mkclip.py'),`import sys,os
d,t=sys.argv[1],sys.argv[2]
sys.path.insert(0,t)
import testenv
from reportlab.pdfgen import canvas
from reportlab.lib.pagesizes import letter
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
pdfmetrics.registerFont(TTFont('Carlito',testenv.font('Carlito-Regular.ttf')))
W,H=letter
c=canvas.Canvas(d+'/clipA.pdf',pagesize=letter);f=c.acroForm
c.setFont('Carlito',16);c.drawString(72,H-100,'Alpha line one')
f.textfield(name='Name',tooltip='Name',x=72,y=H-150,width=200,height=20,fontSize=12,borderWidth=1,forceBorder=True)
f.radio(name='Choice',tooltip='Choice',value='yes',selected=False,x=72,y=H-200,size=16,buttonStyle='circle',forceBorder=True)
f.radio(name='Choice',tooltip='Choice',value='no',selected=False,x=140,y=H-200,size=16,buttonStyle='circle',forceBorder=True)
c.textAnnotation('First note',Rect=(400,H-140,420,H-120),relative=0)
c.textAnnotation('Second note',Rect=(400,H-200,420,H-180),relative=0)
c.textAnnotation('Third note',Rect=(400,H-260,420,H-240),relative=0)
c.showPage()
c.setFont('Carlito',16);c.drawString(72,H-100,'Beta line two');c.showPage()
c.setFont('Helvetica',12);c.drawString(72,H-100,'Gamma plain');c.save()
c=canvas.Canvas(d+'/clipB.pdf',pagesize=letter);f=c.acroForm
for i in range(6):
    c.setFont('Helvetica',12);c.drawString(72,H-100,'Bee page %d'%(i+1))
    if i==0: f.textfield(name='Name',tooltip='Name',x=72,y=H-150,width=200,height=20,fontSize=12,borderWidth=1,forceBorder=True)
    c.showPage()
c.save()
`);
  PYX([`${path.join(D7,'mkclip.py')}`,`${D7}`,`${path.join(__dirname,'..')}`]);
  const q3=await b.newPage({viewport:{width:1400,height:900}});
  q3.on('pageerror',e=>errs.push(e.message));
  await q3.route('**/pdf-lib.min.js',r=>r.fulfill({path:PL,contentType:'text/javascript'}));
  const e3=(f,a)=>q3.evaluate(f,a),w3=ms=>q3.waitForTimeout(ms);
  await q3.goto('http://127.0.0.1:'+HP+'/index.html');await q3.waitForFunction(()=>window.__f);
  const open3=async(f,first,pw)=>{
    const [fc]=await Promise.all([q3.waitForEvent('filechooser'),q3.click(first?'#hmain .tile[data-act="open"]':'#top [data-act="open"]')]);
    await fc.setFiles(path.join(D7,f));
    if(pw){await q3.waitForSelector('.dlg input[type="password"]',{timeout:10000});await q3.fill('.dlg input[type="password"]',pw);await q3.click('.dlg footer .btn.primary');}
    await q3.waitForFunction(n=>__f.App.docName===n&&__f.App.pages.length>0&&!!document.querySelector('#pages .pw canvas'),f,{timeout:20000});await w3(400);
  };
  const go3=async n=>{
    await e3(async n=>{const e=__f.Docs.list.find(x=>(x.id===__f.App.docId?__f.App.docName:x.name)===n);await __f.Docs.activate(e.id);},n);
    await q3.waitForFunction(n=>__f.App.docName===n&&!__f.Docs.entry()?.parked&&__f.App.pages.length>0,n,{timeout:20000});await w3(500);
  };
  const id3=n=>e3(n=>(__f.Docs.list.find(x=>(x.id===__f.App.docId?__f.App.docName:x.name)===n)||{}).id,n);
  const foc3=(ids)=>e3(ids=>{const f=__f;if(!f.Org.on) f.setGroup('organize');f.PageSel.set(ids.map(i=>typeof i==='number'?f.App.pages[i].id:i),null);const v=f.Org.views.get(f.PageSel.list()[0].id);f.Org.focus(v);},ids);
  const dl3=async name=>{const dp=q3.waitForEvent('download',{timeout:30000});await q3.keyboard.press('Control+e');const sa=q3.locator('.dlg footer button:has-text("Save anyway")');await sa.click({timeout:4000}).catch(()=>{});const d=await dp;const f=path.join(D7,name);await d.saveAs(f);await w3(150);return f;};
  const toasts3=()=>e3(()=>[...document.querySelectorAll('.toast')].map(t=>t.textContent.replace(/\s+/g,' ').trim()));
  /* B first, with its own scale; then A, in front */
  await open3('clipB.pdf',true);
  await e3(()=>{__f.History.push('Scale');__f.App.mscale={pv:1,pu:'in',rv:10,ru:'ft',prec:2};__f.Lib.setAuto(true);});
  await open3('clipA.pdf');
  const A3=await id3('clipA.pdf'),B3=await id3('clipB.pdf');
  await e3(()=>__f.setGroup('edit'));
  /* in A: an edit in the PDF's own font, a typed value, one note deleted, links, a measurement */
  await q3.click('#desk',{position:{x:5,y:5}});await q3.keyboard.press('Control+0');await w3(600);
  await q3.waitForFunction(()=>!!document.querySelector('#pages .pw .textLayer span'),null,{timeout:10000});
  const fp3=await e3(async()=>{const p=__f.App.pages[0],m=await __f.TextModel.get(p),r=__f.Viewer.views.get(p.id).wrap.getBoundingClientRect(),z=__f.App.z,l=m.lines.find(l=>/Alpha/.test(l.text));return l&&{x:r.left+(l.ux0+40)*z,y:r.top+(l.uy-0.3*l.size)*z};});
  await q3.click('#rail [data-group="edit"]');await q3.keyboard.press('e');
  await q3.mouse.click(fp3.x,fp3.y);await w3(500);
  await q3.keyboard.press('Control+a');await q3.keyboard.type('Alpha edited');await q3.keyboard.press('Escape');await w3(1200);
  const setA3=await e3(async()=>{
    const f=__f,[p0,p1,p2]=f.App.pages;
    f.History.push('Typed');f.App.fields={...f.App.fields,[p0.src+':Name']:'Zed'};
    await f.FileCm.load();
    const n1=f.FileCm.list.find(x=>x.txt==='First note');f.FileCm.del(n1.id);
    f.History.push('Links');
    p0.objs.push({id:'lk2',type:'link',x:20,y:600,w:50,h:20,rot:0,page:p1.id},{id:'lk3',type:'link',x:80,y:600,w:50,h:20,rot:0,page:p2.id});
    p1.objs.push({id:'ms1',type:'measure',kind:'dist',x:50,y:300,w:150,h:40,rot:0,pts:[0,20,144,20],color:'#D32F2F'});
    f.objsChanged(p0);f.objsChanged(p1);
    const tx=p0.objs.find(o=>o.type==='text');
    return {src:p0.src,pf:tx?.pf?.bn,text:tx?.text,ed:tx?.id,gone:(f.App.clean.gone||[]).length};
  });
  ok('step 3 set-up: an edit in the PDF’s own font, a typed value and a deleted note in A',!!setA3.pf&&/edited/.test(setA3.text||'')&&setA3.gone===1,setA3);
  const hA0=await e3(()=>__f.History.undo.length);
  /* copy pages 1 and 2 of A, paste twice into B */
  await foc3([0,1]);ok('the page copy committed',await pcCopy3(q3));
  await go3('clipB.pdf');
  const bs0=await e3(()=>({n:__f.App.pages.length,u:__f.History.undo.length,src:__f.App.sources.size}));
  await foc3([5]);
  await q3.keyboard.press('Control+v');
  await q3.waitForFunction(()=>__f.App.pages.length===8,null,{timeout:20000}).catch(()=>{});await w3(600);
  const b1=await e3(()=>({n:__f.App.pages.length,u:__f.History.undo.length,src:__f.App.sources.size,sel:__f.PageSel.list().map(p=>__f.App.pages.indexOf(p)),lbl:__f.History.undo.at(-1)?.label,toast:[...document.querySelectorAll('.toast')].map(t=>t.textContent).join('|')}));
  await q3.keyboard.press('Control+v');
  await q3.waitForFunction(()=>__f.App.pages.length===10,null,{timeout:20000}).catch(()=>{});await w3(600);
  const b2=await e3(()=>{
    const f=__f,P=f.App.pages,ns=P[6].src;
    return {n:P.length,u:f.History.undo.length,src:f.App.sources.size,
      same:P[6].src===P[8].src&&P[6].src!==P[0].src&&!f.App.sources.get(ns).encrypted,
      v6:f.App.fields[P[6].src+':Name'],v8:f.App.fields[P[8].src+':Name'+(P[8].fdup?'@'+P[8].fdup:'')],fd6:!!P[6].fdup,fd8:!!P[8].fdup,own:f.App.fields[P[0].src+':Name'],
      gone:(f.App.clean.gone||[]).filter(x=>x.src===ns).map(x=>x.id),ownGone:(f.App.clean.gone||[]).filter(x=>x.src===P[0].src).length,
      clip:f.App.sources.get(ns).clipFrom,names:[...f.FormNames.pdf]};
  });
  ok('Ctrl+V pastes pages of another document: the PDF comes along once, one undo step for each paste, A untouched',bs0.n===6&&b1.n===8&&b1.src===bs0.src+1&&b1.u===bs0.u+1&&b1.lbl==='Paste 2 pages'&&b1.sel.join()==='6,7'&&/A link to a page of the other document was left out/.test(b1.toast)&&b2.n===10&&b2.u===bs0.u+2&&b2.src===bs0.src+1&&b2.same,[bs0,b1,b2]);
  ok('the typed value comes along (the second paste under a new namespace), B’s own field is untouched, the field names are known',b2.v6==='Zed'&&b2.v8==='Zed'&&!b2.fd6&&b2.fd8&&b2.own===undefined&&b2.names.includes('Choice')&&b2.names.includes('Name'),b2);
  ok('the deleted note stays deleted on the pasted pages, B’s own comments are unchanged, the source remembers where it came from',b2.gone.length===1&&b2.ownGone===0&&/^[^:]+:/.test(b2.clip||''),[b2.gone,b2.ownGone,b2.clip]);
  const x3=await e3(async()=>{
    const f=__f,P=f.App.pages,src=P[6].src;
    await f.FileCm.load();
    const second=f.FileCm.list.find(x=>x.src===src&&x.txt==='Second note'),first=f.FileCm.list.find(x=>x.src===src&&x.txt==='First note');
    const ed=P[6].objs.find(o=>o.type==='text');
    let ok=false;for(let i=0;i<40&&!ok;i++){ok=!!(ed&&f.PdfFonts.of(ed));if(!ok) await new Promise(r=>setTimeout(r,250));}
    const links=P[6].objs.filter(o=>o.type==='link').map(o=>o.page);
    return {gone:(f.App.clean.gone||[]).some(x=>x.id===first?.id),notGone:!(f.App.clean.gone||[]).some(x=>x.id===second?.id),fontOk:ok,links,toLink:P[7].id,
      ms:P[7].objs.some(o=>o.type==='measure'),toast:[...document.querySelectorAll('.toast')].map(t=>t.textContent).join('|')};
  });
  ok('the pasted edit finds the PDF’s own font again; a link between copied pages follows the copy, one to a page left behind is dropped with a note',x3.gone&&x3.notGone&&x3.fontOk&&x3.links.length===1&&x3.links[0]===x3.toLink,x3);
  await e3(async()=>{__f.setGroup('edit');__f.goToPage(7);});await w3(900);
  const ms3=await e3(()=>document.querySelector('.ob-ms')?.textContent||'');
  ok('a pasted measurement shows the destination’s scale',/20(\.00)? ft/.test(ms3),ms3);
  /* B's download */
  const fB3=await dl3('clipB-out.pdf'),FB=facts(fB3,{});
  const names3=FB.fields.map(x=>x.name),zed3=FB.fields.filter(x=>x.v==='Zed').length;
  ok('B’s download: 10 pages, field names unique, the pasted values and the edit’s font kept, no deleted note on the pasted pages, a link only between the copied pages, pdfium reads the text',
    FB.n===10&&new Set(names3).size===names3.length&&zed3>=2&&FB.fonts[6].some(n=>/Carlito/.test(n))&&FB.annots[6].filter(s=>s==='/Text').length===2&&FB.annots[8].filter(s=>s==='/Text').length===2&&FB.annx[0].every(a=>a.s!=='/Text')&&FB.annx[6].some(a=>a.dest===7)&&!FB.annx[6].some(a=>a.dest===2)&&/edited/.test(FB.text[6])&&/Beta line two/.test(FB.text[7]),
    [FB.n,names3,zed3,FB.fonts[6],FB.annots[6],FB.annots[8],FB.annx[6].map(a=>a.dest),FB.text[6]]);
  /* undo in B removes the paste, A kept its own history */
  await foc3([0]);await q3.keyboard.press('Control+z');await w3(300);
  ok('Ctrl+Z in B takes the last paste out; A’s history was never touched',(await e3(()=>__f.App.pages.length))===8&&(await (async()=>{await go3('clipA.pdf');return e3(()=>__f.History.undo.length);})())===hA0);
  /* Duplicate: the same source ids */
  await e3(async id=>{await __f.Docs.duplicate(id);},A3);await q3.waitForFunction(()=>/copy/.test(__f.App.docName)&&__f.App.pages.length===3,null,{timeout:20000});await w3(600);
  const D3=await e3(()=>__f.App.docName);
  await go3('clipA.pdf');
  await foc3([0]);ok('the page copy committed',await pcCopy3(q3));
  await go3(D3);
  const dsrc0=await e3(()=>__f.App.sources.size);
  await foc3([2]);await q3.keyboard.press('Control+v');await q3.waitForFunction(()=>__f.App.pages.length===4,null,{timeout:20000}).catch(()=>{});await w3(500);
  const dsrc1=await e3(()=>({n:__f.App.sources.size,pages:__f.App.pages.length}));
  ok('equal records: a paste into a duplicate of the document reuses the source it already has',dsrc1.n===dsrc0&&dsrc1.pages===4,[dsrc0,dsrc1]);
  await go3('clipA.pdf');
  await e3(async()=>{await __f.FileCm.load();const n=__f.FileCm.list.find(x=>x.txt==='Second note');__f.FileCm.del(n.id);});
  await foc3([0]);ok('the page copy committed',await pcCopy3(q3));
  await go3(D3);
  await e3(()=>__f.FileCm.load());
  await foc3([3]);await q3.keyboard.press('Control+v');await q3.waitForFunction(()=>__f.App.pages.length===5,null,{timeout:20000}).catch(()=>{});await w3(600);
  const dd3=await e3(()=>{const f=__f,P=f.App.pages,g=f.App.clean.gone||[];return {n:f.App.sources.size,own:g.filter(x=>x.src===P[0].src).length,pasted:g.filter(x=>x.src===P[4].src).length,diff:P[4].src!==P[0].src,src:P[4].src};});
  const fcl3=await e3(async s=>{await __f.FileCm.load();return __f.FileCm.list.some(x=>x.src===s);},dd3.src);
  ok('a paste that brings a new source refreshes the file comments list when it was already loaded',fcl3);
  ok('different records: the pasted page lacks the note deleted in A only, the duplicate’s own page keeps it (a new source)',dd3.n===dsrc0+1&&dd3.diff&&dd3.own===1&&dd3.pasted===2,dd3);
  /* the reverse: a note deleted in a duplicate only (A still has it) stays on the pasted page, and the duplicate keeps its own record */
  await go3('clipA.pdf');
  await e3(async id=>{await __f.Docs.duplicate(id);},A3);await q3.waitForFunction(()=>/copy/.test(__f.App.docName)&&__f.App.pages.length===3,null,{timeout:20000});await w3(600);
  const D4=await e3(()=>__f.App.docName);
  const th3=await e3(async()=>{await __f.FileCm.load();const n=__f.FileCm.list.find(x=>x.src===__f.App.pages[0].src&&x.txt==='Third note');__f.FileCm.del(n.id);return {a:String(n.id).slice(n.src.length+1)};});
  await go3('clipA.pdf');
  await foc3([0]);ok('the page copy committed',await pcCopy3(q3));
  await go3(D4);
  const rsrc0=await e3(()=>__f.App.sources.size);
  await foc3([2]);await q3.keyboard.press('Control+v');await q3.waitForFunction(()=>__f.App.pages.length===4,null,{timeout:20000}).catch(()=>{});await w3(600);
  const rev13=await e3(async a=>{await __f.FileCm.load();const f=__f,P=f.App.pages,own=P[0].src,ps=P[3].src,g=f.App.clean.gone||[];const has=(s)=>g.some(x=>x.src===s&&String(x.id).slice(s.length+1)===a);return {n:f.App.sources.size,pages:P.length,diff:ps!==own,ownGone:g.filter(x=>x.src===own).length,pastedGone:g.filter(x=>x.src===ps).length,ownHas:has(own),pastedHas:has(ps),third:__f.FileCm.list.some(x=>x.src===ps&&x.txt==='Third note')};},th3.a);
  ok('the reverse case: a note deleted only in the duplicate stays on the pasted page (a new source, no record for it), and the duplicate keeps its own record',rev13.pages===4&&rev13.diff&&rev13.n===rsrc0+1&&rev13.ownGone===3&&rev13.ownHas&&rev13.pastedGone===2&&!rev13.pastedHas&&rev13.third,[rsrc0,rev13]);
  /* Move to document… and Copy to document… from the page menu */
  await go3('clipA.pdf');
  await foc3([2]);
  const hA1=await e3(()=>__f.History.undo.length);
  await q3.click('#org .og-card >> nth=2',{button:'right'});await w3(300);
  const m1=await e3(()=>[...document.querySelectorAll('.menu button')].map(x=>x.textContent.replace(/\s+/g,' ').trim()+(x.disabled?' (off)':'')));
  await q3.click('.menu button:has-text("Move to document")');await w3(400);
  const m2=await e3(()=>[...document.querySelectorAll('.menu button')].map(x=>x.textContent.replace(/\s+/g,' ').trim()));
  if(process.env.SHOTS){await w3(250);await SHOT(q3,'pageclip-sendto-1400.png');await q3.setViewportSize({width:2400,height:1100});await w3(400);await SHOT(q3,'pageclip-sendto-2400.png');await q3.setViewportSize({width:1400,height:900});await w3(300);}
  ok('the page menu offers Copy to document… and Move to document…, the second menu lists the other open documents',m1.some(t=>/^Copy to document/.test(t))&&m1.some(t=>/^Move to document/.test(t))&&m2.length===3&&m2.some(t=>/^clipB\.pdf/.test(t))&&!m2.some(t=>/^clipA\.pdf/.test(t)),[m1,m2]);
  await q3.click('.menu button:has-text("clipB.pdf")');
  await q3.waitForFunction(()=>__f.App.docName==='clipA.pdf'&&__f.App.pages.length===2&&!__f.Docs.sw,null,{timeout:30000}).catch(()=>{});await w3(800);
  const mv3=await e3(()=>({n:__f.App.pages.length,u:__f.History.undo.length,toast:[...document.querySelectorAll('.toast')].map(t=>t.textContent).join('|')}));
  ok('Move to document…: the page leaves A (one step) and a toast says where it went',mv3.n===2&&mv3.u===hA1+1&&/Moved 1 page to clipB\.pdf/.test(mv3.toast),mv3);
  await e3(async()=>{__f.History.undoNow();});await w3(400);
  const mvu=await e3(()=>__f.App.pages.length);
  await go3('clipB.pdf');
  const mvb=await e3(()=>({n:__f.App.pages.length,u:__f.History.undo.length,sel:__f.PageSel.list().length}));
  ok('undo in A brings the page back there only; B keeps its copy as one step of its own',mvu===3&&mvb.n===9&&mvb.u>=3,[mvu,mvb]);
  await e3(()=>__f.History.undoNow());await w3(400);
  ok('undo in B takes the copy out',(await e3(()=>__f.App.pages.length))===8);
  /* Move of every page is refused, nothing is pasted */
  await go3('clipA.pdf');
  const all3=await e3(()=>{const f=__f;f.PageSel.set(f.App.pages.map(p=>p.id),null);return {n:f.App.pages.length,u:f.History.undo.length};});
  const rb3=await e3(async()=>{await __f.PageClip.sendTo(__f.Docs.list.find(x=>x.name==='clipB.pdf').id,true,__f.App.pages.slice());return {n:__f.App.pages.length,toast:[...document.querySelectorAll('.toast')].map(t=>t.textContent).join('|'),front:__f.App.docName};});
  await go3('clipB.pdf');
  ok('Move of every page is refused: nothing is pasted, nothing is taken out',rb3.n===3&&rb3.front==='clipA.pdf'&&/at least one page/.test(rb3.toast)&&(await e3(()=>__f.App.pages.length))===8,[rb3]);
  /* Copy to document… leaves the clipboard alone */
  await go3('clipA.pdf');
  const st3=await e3(()=>__f.PageClip.stamp);
  await e3(async()=>{await __f.PageClip.sendTo(__f.Docs.list.find(x=>x.name==='clipB.pdf').id,false,[__f.App.pages[2]]);});await w3(800);
  const cp3=await e3(()=>({stamp:__f.PageClip.stamp,front:__f.App.docName,n:__f.App.pages.length,toast:[...document.querySelectorAll('.toast')].map(t=>t.textContent).join('|')}));
  await go3('clipB.pdf');
  ok('Copy to document…: B gains the page, A is back in front and unchanged, the held clip stays',cp3.stamp===st3&&cp3.front==='clipA.pdf'&&cp3.n===3&&/Copied 1 page to clipB\.pdf/.test(cp3.toast)&&(await e3(()=>__f.App.pages.length))===9,[st3,cp3]);
  /* an unloaded destination */
  await go3('clipA.pdf');
  await e3(()=>{__f.Lib.setAuto(true);__f.Prefs.set('unloadAfter',0.0001);});await w3(300);await e3(()=>__f.Docs.sweep());await w3(800);
  const cold3=await e3(()=>__f.Docs.list.filter(e=>e.parked?.unloaded).map(e=>e.name));
  const sendCold3=async()=>{await e3(async()=>{await __f.PageClip.sendTo(__f.Docs.list.find(x=>x.name==='clipB.pdf').id,false,[__f.App.pages[1]]);});await w3(1500);};
  await sendCold3();
  const cc1=await e3(()=>({front:__f.App.docName}));
  await go3('clipB.pdf');
  const cs1=await e3(()=>({n:__f.App.pages.length,src:__f.App.sources.size}));
  await go3('clipA.pdf');
  await e3(()=>__f.Docs.sweep());await w3(800);
  const cold3b=await e3(()=>__f.Docs.list.filter(e=>e.parked?.unloaded).map(e=>e.name));
  await sendCold3();
  await e3(()=>{__f.Prefs.set('unloadAfter',10);});
  await go3('clipB.pdf');
  const cs2=await e3(()=>({n:__f.App.pages.length,src:__f.App.sources.size}));
  ok('an unloaded document takes pages too and comes back from the library; sent again after being unloaded, it reuses the source the first copy brought',cold3.includes('clipB.pdf')&&cold3b.includes('clipB.pdf')&&cc1.front==='clipA.pdf'&&cs1.n===10&&cs2.n===11&&cs2.src===cs1.src,[cold3,cold3b,cc1,cs1,cs2]);
  await e3(()=>{__f.Lib.setAuto(false);});
  await q3.close();
  /* a protected document opened with its password (not locked) goes into an unprotected one without its encryption */
  const q4=await b.newPage({viewport:{width:1400,height:900}});
  q4.on('pageerror',e=>errs.push(e.message));
  await q4.route('**/pdf-lib.min.js',r=>r.fulfill({path:PL,contentType:'text/javascript'}));
  await q4.goto('http://127.0.0.1:'+HP+'/index.html');await q4.waitForFunction(()=>window.__f);
  const op4=async(f,first,pw)=>{const [fc]=await Promise.all([q4.waitForEvent('filechooser'),q4.click(first?'#hmain .tile[data-act="open"]':'#top [data-act="open"]')]);await fc.setFiles(path.join(D7,f));if(pw){await q4.waitForSelector('.dlg input[type="password"]',{timeout:10000});await q4.fill('.dlg input[type="password"]',pw);await q4.click('.dlg footer .btn.primary');}await q4.waitForFunction(n=>__f.App.docName===n&&__f.App.pages.length>0,f,{timeout:20000});await q4.waitForTimeout(500);};
  await op4('pages.pdf',true);await op4('open7.pdf',false,'u7');
  await q4.evaluate(()=>{const f=__f;f.setGroup('organize');f.PageSel.set([f.App.pages[0].id],null);f.Org.focus(f.Org.views.get(f.App.pages[0].id));});
  ok('the page copy committed',await pcCopy3(q4));
  const dc4=await q4.evaluate(()=>{window.__dc=0;const o=__f.Decrypt.of;__f.Decrypt.of=function(){window.__dc++;return o.apply(this,arguments);};return __f.App.pages.length;});
  await q4.keyboard.press('Control+v');await q4.waitForFunction(()=>__f.App.pages.length===3,null,{timeout:15000}).catch(()=>{});await q4.waitForTimeout(500);
  const in4=await q4.evaluate(()=>({n:__f.App.pages.length,src:__f.App.sources.size,dc:window.__dc}));
  ok('a paste within a protected document needs no decrypting and adds no source',dc4===2&&in4.n===3&&in4.src===1&&in4.dc===0,[dc4,in4]);
  await q4.evaluate(async()=>{const f=__f,e=f.Docs.list.find(x=>x.name==='pages.pdf');await f.Docs.activate(e.id);});
  await q4.waitForFunction(()=>__f.App.docName==='pages.pdf',null,{timeout:15000});await q4.waitForTimeout(500);
  await q4.evaluate(()=>{const f=__f;f.setGroup('organize');f.PageSel.set([f.App.pages[5].id],null);f.Org.focus(f.Org.views.get(f.App.pages[5].id));});
  await q4.keyboard.press('Control+v');await q4.waitForFunction(()=>__f.App.pages.length===7,null,{timeout:20000}).catch(()=>{});await q4.waitForTimeout(600);
  const fo4=await q4.evaluate(()=>{const s=[...__f.App.sources.values()].find(x=>x.name==='open7.pdf');return {n:__f.App.pages.length,enc:s?.encrypted,has:!!s,dc:window.__dc};});
  const fP4=await (async()=>{const dp=q4.waitForEvent('download',{timeout:30000});await q4.keyboard.press('Control+e');await q4.locator('.dlg footer button:has-text("Save anyway")').click({timeout:3000}).catch(()=>{});const d=await dp;const f=path.join(D7,'open7-into.pdf');await d.saveAs(f);return f;})();
  const pc4=JSON.parse(PYX([`-c`,`import pikepdf,pypdfium2 as pdfium,json,sys
f=sys.argv[1];q=pikepdf.open(f);d=pdfium.PdfDocument(f)
print(json.dumps({'nopw':'opened','enc':q.is_encrypted,'n':len(d),'text':d[6].get_textpage().get_text_range()[:60]}))`,`${fP4}`]).toString().trim());
  ok('pages of a protected document land in an unprotected one: the new source isn’t encrypted, the download isn’t either and has the page’s text',fo4.n===7&&fo4.has&&fo4.enc===false&&fo4.dc===1&&pc4.nopw==='opened'&&!pc4.enc&&pc4.n===7&&/Quarterly review/.test(pc4.text),[fo4,pc4]);
  await q4.close();
  }
  /* ----- review round 1, group C: between documents (R7, R8, R9) and what a download writes (R10) ----- */
  {
  for(const c of b.contexts()) await c.close().catch(()=>{});
  require('fs').writeFileSync(path.join(D7,'mkclipc.py'),`import sys,os
d,t=sys.argv[1],sys.argv[2]
sys.path.insert(0,t)
import pikepdf
from pikepdf import Name,Dictionary,Array,String
from reportlab.pdfgen import canvas
from reportlab.lib.pagesizes import letter
W,H=letter
def mk(fn,pages,field=None):
    c=canvas.Canvas(d+'/'+fn,pagesize=letter);f=c.acroForm
    for i in range(pages):
        c.setFont('Helvetica',12);c.drawString(72,H-100,fn+' page %d'%(i+1))
        if i==0 and field:
            for j,nm in enumerate(field.split(',')): f.textfield(name=nm,tooltip=nm,x=72,y=H-150-40*j,width=200,height=20,fontSize=12,borderWidth=1,forceBorder=True)
        c.showPage()
    c.save()
mk('cA.pdf',2,'Hello');mk('cB.pdf',1);mk('cC.pdf',1,'Hello');mk('cD.pdf',1);mk('cE.pdf',1);mk('cF.pdf',1);mk('cG.pdf',1,'Hello,Hello_2');mk('cH.pdf',1,'Hello');mk('cI.pdf',2,'Hello');mk('cJ.pdf',2,'Hello')
p=pikepdf.open(d+'/cA.pdf',allow_overwriting_input=True)
p.attachments['a.txt']=b'from A'
p.docinfo['/Title']='Title from A'
p.docinfo['/Author']='Author from A'
p.Root.Names.JavaScript=p.make_indirect(Dictionary(Names=Array([String('j'),Dictionary(S=Name.JavaScript,JS=String('app.alert(1)'))])))
pg=p.pages[0]
hid=p.make_indirect(Dictionary(Type=Name.Annot,Subtype=Name.Text,Rect=Array([400,600,420,620]),Contents=String('Hidden note'),F=2))
pg.Annots.append(hid)
pg.Annots.append(p.make_indirect(Dictionary(Type=Name.Annot,Subtype=Name.Text,Rect=Array([430,600,450,620]),Contents=String('NoView note'),F=32)))
p.save(d+'/cA.pdf')
q=pikepdf.open(d+'/cB.pdf',allow_overwriting_input=True)
q.attachments['b.txt']=b'from B'
q.save(d+'/cB.pdf')
`);
  PYX([`${path.join(D7,'mkclipc.py')}`,`${D7}`,`${path.join(__dirname,'..')}`]);
  const q5=await b.newPage({viewport:{width:1400,height:900}});
  q5.on('pageerror',e=>errs.push(e.message));
  await q5.route('**/pdf-lib.min.js',r=>r.fulfill({path:PL,contentType:'text/javascript'}));
  const e5=(f,a)=>q5.evaluate(f,a),w5=ms=>q5.waitForTimeout(ms);
  await q5.goto('http://127.0.0.1:'+HP+'/index.html');await q5.waitForFunction(()=>window.__f);
  const open5=async(f,first)=>{
    const [fc]=await Promise.all([q5.waitForEvent('filechooser'),q5.click(first?'#hmain .tile[data-act="open"]':'#top [data-act="open"]')]);
    await fc.setFiles(path.join(D7,f));
    await q5.waitForFunction(n=>__f.App.docName===n&&__f.App.pages.length>0&&!!document.querySelector('#pages .pw canvas'),f,{timeout:20000});await w5(400);
  };
  const go5=async n=>{
    await e5(async n=>{const e=__f.Docs.list.find(x=>(x.id===__f.App.docId?__f.App.docName:x.name)===n);await __f.Docs.activate(e.id);},n);
    await q5.waitForFunction(n=>__f.App.docName===n&&!__f.Docs.entry()?.parked&&__f.App.pages.length>0,n,{timeout:20000});await w5(500);
  };
  const id5=n=>e5(n=>(__f.Docs.list.find(x=>(x.id===__f.App.docId?__f.App.docName:x.name)===n)||{}).id,n);
  const dl5=async name=>{const dp=q5.waitForEvent('download',{timeout:30000});await q5.keyboard.press('Control+e');const sa=q5.locator('.dlg footer button:has-text("Save anyway")');await sa.click({timeout:4000}).catch(()=>{});const d=await dp;const f=path.join(D7,name);await d.saveAs(f);await w5(150);return f;};
  const send5=async(to,ix)=>{await e5(async a=>{await __f.PageClip.sendTo(__f.Docs.list.find(x=>x.name===a.to).id,false,a.ix.map(i=>__f.App.pages[i]));},{to,ix});await w5(1200);};
  const inf5=f=>JSON.parse(PYX([`-c`,`import pikepdf,json,sys
q=pikepdf.open(sys.argv[1]);N=q.Root.get('/Names')
print(json.dumps({'n':len(q.pages),'att':sorted(q.attachments.keys()),'js':bool(N is not None and '/JavaScript' in N),
 'info':{str(k):str(v) for k,v in q.docinfo.items()},'annots':[len(p.get('/Annots',[]) or []) for p in q.pages],'fields':sorted(str(x.get('/T')) for x in (q.Root.AcroForm.Fields if '/AcroForm' in q.Root else []))}))`,`${f}`]).toString().trim());
  await open5('cB.pdf',true);await open5('cA.pdf');
  await e5(()=>__f.setGroup('organize'));
  /* R10: two pasted pages outnumber B's one: B's file keeps B's attachment and takes none of A's */
  await send5('cB.pdf',[0,1]);
  await go5('cB.pdf');
  const f10=await dl5('cB-r10.pdf'),i10=inf5(f10);
  ok('a download with more pasted pages than its own keeps its own attachments and takes no attachment or script of the other document',i10.n===3&&i10.att.join()==='b.txt'&&!i10.js,i10);
  /* R8: what Remove hidden information took out of A, Hidden and NoView annotations too, stays out of the page pasted into a fresh document */
  await e5(()=>{__f.setGroup('edit');});await open5('cF.pdf');await go5('cA.pdf');
  await e5(()=>{__f.setGroup('organize');__f.App.clean={...(__f.App.clean||{}),annots:true};});
  await send5('cF.pdf',[0]);
  await e5(()=>{const c={...__f.App.clean};delete c.annots;__f.App.clean=c;});
  await go5('cF.pdf');
  const f8=await dl5('cF-r8.pdf'),i8=inf5(f8);
  ok('Hidden and NoView annotations A’s Remove hidden information took out stay out of the page pasted into another document',i8.n===2&&i8.annots.join()==='0,1'/* the field's widget only */&&i8.fields.length===1,i8);
  /* R10, the pasted base: a blank document holding only a pasted page */
  await go5('cA.pdf');
  await e5(async()=>{await __f.newBlank();});
  await q5.waitForFunction(()=>__f.App.docName==='Untitled.pdf'&&!__f.Docs.sw,null,{timeout:20000}).catch(()=>{});await w5(500);
  await go5('cA.pdf');
  await send5('Untitled.pdf',[0]);
  await go5('Untitled.pdf');
  const f10b=await dl5('blank-r10.pdf'),i10b=inf5(f10b);
  ok('a document holding only a pasted page: the download has none of the other document’s attachments or scripts',i10b.n===2&&i10b.att.length===0&&!i10b.js,i10b);
  /* P8: the same download has Folio's Producer and dates, and nothing of A's Info */
  ok('a document holding only a pasted page: the download has Producer Folio and a creation date, and none of the other document’s Title or Author',i10b.info['/Producer']==='Folio'&&!!i10b.info['/CreationDate']&&!!i10b.info['/ModDate']&&!/from A/.test(JSON.stringify(i10b.info)),i10b.info);
  /* R9: a taken-over PDF field keeps its name in a document that doesn't use it, and is renamed in one that does */
  await go5('cA.pdf');
  const tk9=await e5(async()=>{
    const f=__f,p=f.App.pages[0],m=await f.FieldModel.get(p);
    f.setGroup('forms');
    __fi.Hooks.pdfField({clientX:0,clientY:0},p,m.fields[0]);
    for(let i=0;i<60&&!(f.App.clean.gone||[]).some(g=>g.field);i++) await new Promise(r=>setTimeout(r,100));
    return {objs:p.objs.filter(o=>o.type==='field').map(o=>o.name),gone:(f.App.clean.gone||[]).filter(g=>g.field).length};
  });
  await e5(()=>{__f.setGroup('edit');});
  await open5('cD.pdf');await open5('cC.pdf');
  await go5('cA.pdf');
  await e5(()=>{__f.setGroup('organize');});
  await send5('cD.pdf',[0]);await send5('cC.pdf',[0]);
  await go5('cD.pdf');
  const n9d=await e5(async()=>{await __f.FormNames.q;return {names:__f.App.pages.flatMap(p=>p.objs.filter(o=>o.type==='field').map(o=>o.name)),live:__f.FormNames.live('Hello')};});
  await go5('cC.pdf');
  const n9c=await e5(()=>({names:__f.App.pages.flatMap(p=>p.objs.filter(o=>o.type==='field').map(o=>o.name))}));
  ok('set-up for R9: the PDF field was taken over in A',tk9.objs.includes('Hello')&&tk9.gone===1,tk9);
  ok('a taken-over PDF field pasted into a document that doesn’t use its name keeps the name',n9d.names.join()==='Hello'&&!n9d.live,n9d);
  ok('pasted into a document that has a field of that name, it is renamed',n9c.names.length===1&&n9c.names[0]!=='Hello'&&/^Hello/.test(n9c.names[0]),n9c);
  /* P5: a renamed pasted field avoids the fresh source's own live PDF field names (Hello_2 here) */
  await e5(()=>{__f.setGroup('edit');});await open5('cG.pdf');await open5('cH.pdf');
  await go5('cG.pdf');
  const tk5=await e5(async()=>{
    const f=__f,p=f.App.pages[0],m=await f.FieldModel.get(p);
    f.setGroup('forms');
    const now0=__fi.FormTake.now;__fi.FormTake.now=()=>{__fi.FormTake.now=now0;return null;};/* not the quick path (the first call only), which starts a drag from the event */
    __fi.Hooks.pdfField({clientX:0,clientY:0},p,m.fields.find(x=>x.name==='Hello'));
    for(let i=0;i<60&&!(f.App.clean.gone||[]).some(g=>g.field);i++) await new Promise(r=>setTimeout(r,100));
    __fi.FormTake.now=now0;
    return {objs:p.objs.filter(o=>o.type==='field').map(o=>o.name),gone:(f.App.clean.gone||[]).filter(g=>g.field).length};
  });
  await e5(()=>{__f.setGroup('organize');});
  await send5('cH.pdf',[0]);
  await go5('cH.pdf');
  const p5Names=await e5(async()=>{await __f.FormNames.q;const o=__f.App.pages.flatMap(p=>p.objs.filter(o=>o.type==='field'));return {names:o.map(x=>x.name),live:o[0]&&__f.FormNames.live(o[0].name)};});
  ok('set-up for P5: Hello was taken over in G, whose Hello_2 stays a PDF field',tk5.objs.join()==='Hello'&&tk5.gone===1,tk5);
  ok('a renamed pasted field avoids the PDF field names of its own source: Hello_3, not the live Hello_2',p5Names.names.length===1&&p5Names.names[0]==='Hello_3'&&!p5Names.live,p5Names);
  /* Q3: the put-back's kept rule through a taken-over PDF name: kept while a field that held it at the cut still holds it, or while no field object holds it */
  await e5(()=>{__f.setGroup('edit');});await open5('cI.pdf');await open5('cJ.pdf');
  const q3Take=()=>e5(async()=>{
    const f=__f,p=f.App.pages[0],m=await f.FieldModel.get(p);
    f.setGroup('forms');
    const now0=__fi.FormTake.now;__fi.FormTake.now=()=>{__fi.FormTake.now=now0;return null;};
    __fi.Hooks.pdfField({clientX:0,clientY:0},p,m.fields.find(x=>x.name==='Hello'));
    for(let i=0;i<60&&!(f.App.clean.gone||[]).some(g=>g.field);i++) await new Promise(r=>setTimeout(r,100));
    __fi.FormTake.now=now0;
    const o=p.objs.find(x=>x.type==='field'&&x.name==='Hello');if(o) o.value='Mine';
    f.setGroup('organize');
    return {has:!!o,live:f.FormNames.live('Hello'),pdf:f.FormNames.pdf.has('Hello')};
  });
  /* (a) a newcomer takes the name after the cut */
  await go5('cI.pdf');
  const q3a0=await q3Take();
  const q3a=await e5(async()=>{
    const f=__f;
    const cutId=f.App.pages[0].id;
    await f.PageClip.cutPages([f.App.pages[0]]);
    const p=f.App.pages[0];p.objs.push({id:'q3n',type:'field',kind:'text',name:'Hello',x:20,y:360,w:100,h:20,rot:0,bd:'#6B7A99',color:'#000000',value:'B'});f.objsChanged(p);
    await f.PageClip.paste();
    const back=f.App.pages.find(x=>x.id===cutId),bo=back?.objs.find(o=>o.type==='field'),no=f.App.pages.flatMap(x=>x.objs).find(o=>o.id==='q3n');
    return {n:f.App.pages.length,back:bo&&{name:bo.name,value:bo.value},other:no&&{name:no.name,value:no.value}};
  });
  ok('set-up for Q3: the PDF field Hello was taken over and is still a PDF name',q3a0.has&&!q3a0.live&&q3a0.pdf,q3a0);
  ok('a taken-over PDF name that a new field took after the cut is that field’s: the put-back is renamed and keeps its own value',q3a.n===2&&q3a.back?.name!=='Hello'&&q3a.back?.value==='Mine'&&q3a.other?.name==='Hello'&&q3a.other.value==='B',q3a);
  /* (b) the other holders are gone: the put-back keeps its name and value */
  await go5('cJ.pdf');
  const q3b0=await q3Take();
  const q3b=await e5(async()=>{
    const f=__f,p2=f.App.pages[1];
    p2.objs.push({id:'q3m',type:'field',kind:'text',name:'Hello',x:20,y:360,w:100,h:20,rot:0,bd:'#6B7A99',color:'#000000',value:'Mine'});f.objsChanged(p2);
    const cutId=f.App.pages[0].id;
    await f.PageClip.cutPages([f.App.pages[0]]);
    const q=f.App.pages[0];q.objs=q.objs.filter(o=>o.id!=='q3m');f.objsChanged(q);
    await f.PageClip.paste();
    const back=f.App.pages.find(x=>x.id===cutId),bo=back?.objs.find(o=>o.type==='field');
    return {n:f.App.pages.length,back:bo&&{name:bo.name,value:bo.value}};
  });
  ok('a taken-over name whose other holders were deleted after the cut keeps its name and value on the put-back',q3b0.has&&q3b.n===2&&q3b.back?.name==='Hello'&&q3b.back?.value==='Mine',[q3b0,q3b]);
  /* R7: a paste that stops while its source is loading takes the source out of the destination's own sources */
  await e5(()=>{__f.setGroup('edit');});await open5('cE.pdf');
  await go5('cA.pdf');
  await e5(()=>{const f=__f;f.setGroup('organize');f.PageClip.copy([f.App.pages[1]]);});
  await q5.waitForFunction(()=>__f.PageClip.stamp&&!__f.PageClip.pend,null,{timeout:6000}).catch(()=>{});
  await go5('cE.pdf');
  const s7=await e5(()=>__f.App.sources.size);
  await e5(()=>{const f=__f;f.FormNames.q=new Promise(r=>{window.__g7=r;});window.__p7=f.PageClip.paste();});
  await q5.waitForFunction(n=>__f.App.sources.size===n+1,s7,{timeout:15000}).catch(()=>{});
  await go5('cA.pdf');
  await e5(()=>{__f.FormNames.q=Promise.resolve();window.__g7();});await w5(500);
  await go5('cE.pdf');
  const mid7=await e5(()=>({src:__f.App.sources.size,n:__f.App.pages.length,dead:[...__f.App.sources.values()].some(s=>s.dead)}));
  await e5(()=>{__f.setGroup('organize');return __f.PageClip.paste();});await w5(1500);
  const end7=await e5(async()=>{
    const f=__f,P=f.App.pages,s=f.App.sources.get(P.at(-1).src);
    let page=null;try{page=await s.pdf.getPage(1);}catch(e){}
    return {n:P.length,src:f.App.sources.size,page:!!page};
  });
  ok('a foreign paste that stopped after loading its source leaves no source behind, and the next paste of the same pages gets a working one',mid7.src===s7&&mid7.n===end7.n-1&&end7.page&&end7.src===s7+1,[s7,mid7,end7]);
  await q5.close();
  }
  /* ----- Page clipboard (v1.5.1), step 4: the shortcut sheet row and the tour's Organize step ----- */
  {
    const pdp=await b.newPage({viewport:{width:1400,height:900}});pdp.on('pageerror',e=>errs.push(e.message));
    await pdp.route('**/pdf-lib.min.js',r=>r.fulfill({path:PL,contentType:'text/javascript'}));
    await pdp.goto('http://127.0.0.1:'+HP+'/index.html');await pdp.waitForFunction(()=>window.__f);
    const pdRows=await pdp.evaluate(()=>__f.Help.sections().find(([t])=>t==='Organize')[1].map(r=>[r[0],r[1].length]));
    ok('the shortcut sheet’s Organize section has a row for copying, cutting and pasting pages with three keys',pdRows.some(r=>/^Copy, cut, paste pages/.test(r[0])&&r[1]===3),pdRows);
    await pdp.keyboard.press('?');await pdp.waitForSelector('.ks');await pdp.waitForTimeout(500);
    await pdp.fill('.ks-q','paste');await pdp.waitForTimeout(250);
    const pdShown=await pdp.evaluate(()=>[...document.querySelectorAll('.ks-row')].map(r=>r.textContent).filter(t=>/paste/i.test(t)));
    ok('searching the sheet for paste finds the pages row among its rows',pdShown.length===3&&pdShown.some(t=>/paste pages/.test(t)),pdShown);
    await SHOT(pdp,'pageclip-sheet-paste.png');
    await pdp.setViewportSize({width:2400,height:900});await pdp.waitForTimeout(500);await SHOT(pdp,'pageclip-sheet-paste-2400.png');
    await pdp.setViewportSize({width:1400,height:900});await pdp.keyboard.press('Escape');await pdp.waitForTimeout(300);
    /* the tour's Organize step, followed literally: select a page, Ctrl+C, Ctrl+V */
    await pdp.evaluate(()=>{__f.Tour.fresh();});
    await pdp.waitForFunction(()=>__f.App.docName==='Folio tour.pdf'&&__f.App.pages.length===11&&!!__f.Viewer.views.get(__f.App.pages[0].id)?.canvas,null,{timeout:30000});
    const pdStep=(fs.readFileSync(path.join(__dirname,'..','..','src','tour.js'),'utf8').split(String.fromCharCode(10)).find(l=>/Select a page and press Ctrl\+C/.test(l))||'');
    await pdp.evaluate(()=>{const f=__f;f.setGroup('organize');});await pdp.waitForTimeout(600);
    await pdp.evaluate(()=>{const f=__f,p=f.App.pages[8];f.PageSel.set([p.id],p.id);f.Org.focus(f.Org.views.get(p.id));});
    const pdN0=await pdp.evaluate(()=>({n:__f.App.pages.length,h:__f.History.undo.length,id:__f.App.pages[8].id}));
    await pdp.keyboard.press('Control+c');await pdp.waitForTimeout(300);await pdp.keyboard.press('Control+v');
    await pdp.waitForFunction(()=>__f.App.pages.length===12,null,{timeout:8000}).catch(()=>{});
    const pdN1=await pdp.evaluate(()=>({n:__f.App.pages.length,h:__f.History.undo.length,ids:__f.App.pages.map(p=>p.id)}));
    ok('the tour’s Organize step works as written: Ctrl+C then Ctrl+V adds one page right after the selected one, as one undo step',/Ctrl\+V: the copy lands after it/.test(pdStep)&&/Copy to document/.test(pdStep)&&pdN1.n===pdN0.n+1&&pdN1.h===pdN0.h+1&&pdN1.ids[8]===pdN0.id&&pdN1.ids[9]!==pdN0.id,[pdStep,pdN0,pdN1]);
    await pdp.keyboard.press('Control+z');await pdp.waitForTimeout(300);
    await pdp.evaluate(()=>{const f=__f;f.setGroup('edit');f.goToPage(6);});await pdp.waitForTimeout(1200);
    await SHOT(pdp,'pageclip-tour-organize.png');
    await pdp.setViewportSize({width:2400,height:1000});await pdp.waitForTimeout(700);await SHOT(pdp,'pageclip-tour-organize-2400.png');
    await pdp.close({runBeforeUnload:false}).catch(()=>{});
  }

  ok('no page errors',!errs.length,errs);
  console.log(`${pass} passed, ${fail} failed`+(known?`, ${known} known`:'')+(skips.length?'; skipped: '+skips.join(', '):''));
  await b.close();process.exit(fail?1:0);
})().catch(e=>{console.error('CRASH',e);process.exit(1);});
