/* Folio's feedback service (server/feedback.js): its own functions, then the real service on spare ports, serving a
   stand-in folio.html, with a stand-in for ntfy. Run: node tests/server/test.js (a few seconds; nothing beyond 127.0.0.1). */
'use strict';
const path=require('path'),fs=require('fs'),os=require('os'),http=require('http'),zlib=require('zlib'),{spawn}=require('child_process');
const FILE=path.join(__dirname,'..','..','server','feedback.js'),S=require(FILE);
let pass=0,fail=0;
const ok=(n,c,g)=>{if(c) pass++;else{fail++;console.log('FAIL',n,g===undefined?'':JSON.stringify(g));}};
/* a request with the path exactly as written (no normalizing), giving {status, h, raw, t, j} */
const call=(method,url,headers={},body=null)=>new Promise((res,rej)=>{
  const m=/^http:\/\/([^/:]+):(\d+)(\/.*)?$/.exec(url),b=body==null?null:typeof body==='string'?body:JSON.stringify(body);
  const q=http.request({method,hostname:m[1],port:m[2],path:m[3]||'/',headers:{...(b!=null?{'Content-Type':'application/json','Content-Length':Buffer.byteLength(b)}:{}),...headers}},r=>{
    const parts=[];r.on('data',d=>parts.push(d));
    r.on('end',()=>{const raw=Buffer.concat(parts),t=raw.toString('utf8');let j=null;try{j=JSON.parse(t);}catch(e){}res({status:r.statusCode,h:r.headers,raw,t,j});});
  });
  q.on('error',rej);if(b!=null) q.write(b);q.end();
});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
  const C=S.config({});
  ok('the reporter’s address: the socket’s, or the one the nearest trusted proxy saw (entries a client adds in front don’t count)',
    S.clientAddr('1.2.3.4','9.9.9.9',0)==='1.2.3.4'&&S.clientAddr('10.0.0.2','9.9.9.9, 5.6.7.8',1)==='5.6.7.8'&&S.clientAddr('10.0.0.2','5.6.7.8, 10.0.0.3',2)==='5.6.7.8'&&S.clientAddr('10.0.0.2','',1)==='10.0.0.2');
  const Q=(h,ip)=>({headers:h,socket:{remoteAddress:ip}});
  ok('the address the limits go by: CLIENT_IP_HEADER when it’s sent (Cloudflare’s cf-connecting-ip), else the socket’s',S.who(Q({'cf-connecting-ip':'5.5.5.5'},'172.18.0.2'),{ipHeader:'cf-connecting-ip',trustProxy:0})==='5.5.5.5'
    &&S.who(Q({},'172.18.0.2'),{ipHeader:'cf-connecting-ip',trustProxy:0})==='172.18.0.2'&&S.who(Q({'cf-connecting-ip':'5.5.5.5'},'172.18.0.2'),{ipHeader:'',trustProxy:0})==='172.18.0.2');
  {const L=new S.Limiter({...C,rateMax:2,rateMinutes:10,dayMax:3,hourMax:4}),t=1e9,w=10*60e3;
   const a=[L.hit('a',t),L.hit('a',t+1),L.hit('a',t+2),L.hit('a',t+w+5),L.hit('a',t+w+6),L.hit('b',t+w+7),L.hit('c',t+w+8)];
   ok('the rate limit: per address in a window and in a day, and for everyone in an hour, each with a retry time',
     a[0].ok&&a[1].ok&&!a[2].ok&&a[2].why==='rate'&&a[2].retry===600&&a[3].ok&&!a[4].ok&&a[4].why==='rate'&&a[5].ok&&!a[6].ok&&a[6].why==='busy'&&a[6].retry>0,a);}
  const good={v:1,kind:'problem',text:' It broke. ',steps:'Click.',email:'a@b.co',website:'',elapsed:5,
    details:{build:'stage 8 part 3b',browser:'Chrome 141',extra:'gone',errors:[{at:'09:00:00',kind:'uncaught',msg:'E',frames:['at f (a.html:1:2)'],n:2}]}};
  const V=b=>S.validate(b,C),g=V(good);
  ok('a report is checked and kept to the fields Folio sends',g.report?.text==='It broke.'&&g.report.steps==='Click.'&&g.report.details.browser==='Chrome 141'&&g.report.details.errors[0].n===2
    &&!('extra' in g.report.details)&&!('website' in g.report)&&!('elapsed' in g.report)&&!('v' in g.report),g);
  ok('a bot’s report is dropped quietly: the hidden field filled in, or sent too soon after the form opened (or with no time)',V({...good,website:'http://spam'}).drop==='honeypot'&&V({...good,elapsed:1}).drop==='too-fast'&&V({...good,elapsed:undefined}).drop==='too-fast');
  ok('a bad report is refused, with the reason',V({...good,kind:'rant'}).error==='kind'&&V({...good,text:'  '}).error==='text'&&V({...good,text:'x'.repeat(5001)}).error==='text-too-long'
    &&V({...good,email:'nope'}).error==='email'&&V({...good,details:{errors:'x'}}).error==='details'&&V({...good,details:{browser:'x'.repeat(201)}}).error==='details'&&V(null).error==='not-a-report'&&V([1]).error==='not-a-report');
  ok('an idea keeps no steps; no details is fine',V({...good,kind:'idea'}).report.steps===''&&V({...good,details:null}).report.details===null);
  ok('ntfy gets the kind and the first line (or only the kind), never the email or the details',JSON.stringify(S.notice({kind:'problem',text:'\nFirst line\nsecond',email:'a@b.co'}))===JSON.stringify({title:'Folio: a problem',body:'First line',tags:'bug'})
    &&S.notice({kind:'idea',text:'x'.repeat(300)}).body.length===200&&S.notice({kind:'idea',text:'y'}).tags==='bulb'&&S.notice({kind:'problem',text:'Secret'},false).body==='Open the feedback panel to read it.');
  ok('settings: ntfy from a server and a topic (ntfy.sh unless said), or NTFY_URL; the first line can be left out; the bind addresses',
    S.config({NTFY_SERVER:'https://ntfy.example/',NTFY_TOPIC:'folio_feedback_alerts'}).ntfyUrl==='https://ntfy.example/folio_feedback_alerts'&&S.config({NTFY_TOPIC:'t'}).ntfyUrl==='https://ntfy.sh/t'
    &&S.config({NTFY_URL:'http://x/y',NTFY_TOPIC:'t'}).ntfyUrl==='http://x/y'&&C.ntfyUrl===''&&S.config({NTFY_FIRST_LINE:'no'}).ntfyText===false&&C.ntfyText===true
    &&S.config({BIND_HOST:'127.0.0.1',PANEL_BIND_HOST:'192.168.1.5'}).panelHost==='192.168.1.5'&&C.host==='0.0.0.0'&&C.dataDir==='/app/data');
  {const D=864e5,now=Date.parse('2026-10-12T12:00:00Z'),iso=d=>new Date(now-d*D).toISOString();
   const L=[{id:'a',at:iso(400),done:null},{id:'b',at:iso(40),done:iso(31)},{id:'c',at:iso(10),done:iso(2)},{id:'d',at:iso(1),done:null}];
   ok('old reports go: done ones KEEP_DONE_DAYS after they were marked done, any after KEEP_DAYS',S.retain(L,now,C).map(r=>r.id).join()==='c,d');}
  ok('CORS: only the origins allowed, or any with *',S.cors('http://a:1',{origins:['http://a:1']})==='http://a:1'&&S.cors('http://b',{origins:['http://a:1']})===null&&S.cors('http://b',{origins:['*']})==='*'&&S.cors(undefined,{origins:['*']})===null);
  {const one=[{id:'x',at:'2026-10-12T10:00:00Z',kind:'idea',text:'<script>alert(1)</script>',steps:'',email:'',details:null,done:null}],VW=s=>S.viewOf(new URLSearchParams(s));
   ok('the panel escapes what reporters wrote, and the search it was given',S.esc('<b a="1">&\'')==='&lt;b a=&quot;1&quot;&gt;&amp;&#39;'&&S.listPage(one,VW(''),'N',true).includes('&lt;script&gt;alert(1)&lt;/script&gt;')
     &&S.listPage(one,VW('q=%3Cb%3E'),'N',true).includes('value="&lt;b&gt;"'));}
  {const SS=new S.Sessions(),tk=SS.create();
   ok('the panel’s key: a signed-in session’s cookie or the key itself (Bearer); with no key set, open',S.authed({},'')&&S.authed({cookie:'a=1; fbk='+tk},'k',SS)&&!S.authed({cookie:'fbk=nope'},'k',SS)&&!S.authed({cookie:'fbk='+tk},'k')&&S.authed({authorization:'Bearer k'},'k',SS)&&!S.authed({authorization:'Bearer x'},'k',SS)&&!S.authed({},'k',SS));}
  {const VW=s=>S.viewOf(new URLSearchParams(s));
   ok('the panel’s view from its address: defaults left out of links, nonsense ignored',S.qs(VW(''))===''&&JSON.stringify(VW(''))===JSON.stringify({show:'open',q:'',sort:'new',per:10,page:1})
     &&S.qs(VW('show=done&q=zoom%20in&sort=ideas&per=25&page=3'))==='?show=done&q=zoom+in&sort=ideas&per=25&page=3'&&S.qs(VW('show=evil&sort=constructor&per=7&page=-2'))===''&&VW('page=abc').page===1);}
  {const D=864e5,t0=Date.parse('2026-10-01T12:00:00Z'),mk=(i,kind,text,x={})=>({id:'r'+i,at:new Date(t0+i*D).toISOString(),done:null,kind,text,steps:'',email:'',details:null,...x});
   const L=[mk(1,'problem','Zoom jumps'),mk(2,'idea','Dark pages'),mk(3,'problem','Crash on save',{email:'ann@example.org'}),mk(4,'idea','More fonts',{done:'2026-10-09T00:00:00Z'}),
     mk(5,'problem','Pinch zoom stutters',{details:{browser:'Firefox 143',errors:[]}}),...Array.from({length:20},(_,k)=>mk(10+k,'problem','Filler '+k))];
   const VW=s=>S.viewOf(new URLSearchParams(s)),ids=s=>s.rows.map(r=>r.id).join(),sel=s=>S.select(L,VW(s));
   const a=sel(''),b=sel('q=zoom'),c=sel('q=firefox'),d=sel('q=ann@example'),e=sel('q=%22pinch%20zoom%22'),f=sel('sort=old&per=25'),g2=sel('sort=ideas'),h=sel('show=done'),i=sel('per=10&page=9');
   ok('the panel’s list: open ones newest first, a page at a time; search in every field, every word, "quoted" ones together; the sorts; done ones apart; a page past the end shows the last',
     a.total===24&&a.rows.length===10&&a.rows[0].id==='r29'&&a.pages===3&&a.from===1&&a.to===10&&ids(b)==='r5,r1'&&ids(c)==='r5'&&ids(d)==='r3'&&ids(e)==='r5'
     &&f.rows[0].id==='r1'&&f.rows.length===24&&g2.rows[0].id==='r2'&&g2.rows[1].kind==='problem'&&ids(h)==='r4'&&i.page===3&&i.from===21&&i.to===24&&i.rows.length===4,[a.total,ids(b),ids(c),ids(d),ids(e),g2.rows[0].id,i.page]);}
  ok('page buttons: all of them up to 7, otherwise the ends and the current one’s neighbours, with gaps',JSON.stringify(S.pageLinks(1,3))==='[1,2,3]'&&JSON.stringify(S.pageLinks(5,10))==='[1,0,4,5,6,0,10]'
    &&JSON.stringify(S.pageLinks(1,10))==='[1,2,0,10]'&&JSON.stringify(S.pageLinks(10,10))==='[1,0,9,10]'&&JSON.stringify(S.pageLinks(2,8))==='[1,2,3,0,8]');
  {const R='/srv/site';
   ok('the site’s files: / is folio.html; nothing outside the folder, hidden, or badly encoded',S.sitePath(R,'/')===path.join(R,'folio.html')&&S.sitePath(R,'/a/b.txt')===path.join(R,'a','b.txt')
     &&S.sitePath(R,'/../etc/passwd')===null&&S.sitePath(R,'/.env')===null&&S.sitePath(R,'/%2e%2e/x')===null&&S.sitePath(R,'/..%2f..%2fetc')===null&&S.sitePath(R,'/%E0%A4%A')===null&&S.sitePath(R,'/a\\..\\b')===null);}

  /* the real service */
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fbsrv-')),site=fs.mkdtempSync(path.join(os.tmpdir(),'fbsite-')),got=[];
  const page='<!doctype html><title>Folio</title>'+'<p>Folio, a stand-in page.</p>'.repeat(300);
  fs.writeFileSync(path.join(site,'folio.html'),page);fs.writeFileSync(path.join(site,'.env'),'SECRET=1');
  const nt=http.createServer((q,r)=>{let b='';q.on('data',d=>b+=d);q.on('end',()=>{got.push({url:q.url,h:q.headers,b});r.end('{}');});}).listen(18768,'127.0.0.1');
  const env={...process.env,PORT:'18766',PANEL_PORT:'18767',BIND_HOST:'127.0.0.1',PANEL_BIND_HOST:'127.0.0.1',DATA_DIR:dir,SITE_DIR:site,CONTACT:'Peter',ALLOW_ORIGINS:'http://folio.test',TRUST_PROXY:'1',RATE_MAX:'3',
    NTFY_SERVER:'http://127.0.0.1:18768',NTFY_TOPIC:'folio_feedback_alerts',NTFY_CLICK:'http://lan:18767/',PANEL_KEY:'pw'};
  let srv=null,out='';
  const up=async()=>{
    srv=spawn(process.execPath,[FILE],{env,stdio:['ignore','pipe','pipe']});srv.stdout.on('data',d=>out+=d);srv.stderr.on('data',d=>out+=d);
    for(let i=0;i<100;i++){try{if((await call('GET','http://127.0.0.1:18766/health')).status===200) return;}catch(e){}await sleep(50);}
    throw new Error('the service didn’t start: '+out);
  };
  const down=()=>new Promise(r=>{srv.once('exit',r);srv.kill('SIGTERM');});
  process.on('exit',()=>{try{srv?.kill();}catch(e){}});
  await up();
  const W='http://127.0.0.1:18766',P=W+'/api/feedback',PN='http://127.0.0.1:18767',bearer={Authorization:'Bearer pw'},xf=a=>({'X-Forwarded-For':a}),form={'Content-Type':'application/x-www-form-urlencoded'};
  const pre=await call('OPTIONS',P,{Origin:'http://folio.test','Access-Control-Request-Method':'POST','Access-Control-Request-Headers':'content-type'});
  const pre2=await call('OPTIONS',P,{Origin:'http://evil.test','Access-Control-Request-Method':'POST'});
  ok('a preflight from an allowed origin is answered; another origin gets no CORS headers',pre.status===204&&pre.h['access-control-allow-origin']==='http://folio.test'&&/POST/.test(pre.h['access-control-allow-methods']||'')
    &&pre2.status===204&&!pre2.h['access-control-allow-origin'],[pre.status,pre.h,pre2.h]);
  const r1=await call('POST',P,{Origin:'http://folio.test',...xf('7.7.7.7')},{...good,email:'me@x.org'});
  await sleep(200);
  const raw=()=>fs.readFileSync(path.join(dir,'reports.jsonl'),'utf8'),rows=()=>raw().trim().split('\n').filter(Boolean).map(l=>JSON.parse(l));
  const L1=rows();
  ok('a report is kept as one JSON line and answered 201 with its id, with CORS for that origin; no address is kept',r1.status===201&&r1.j?.ok&&r1.j.id&&L1.length===1&&L1[0].id===r1.j.id&&L1[0].text==='It broke.'
    &&L1[0].email==='me@x.org'&&r1.h['access-control-allow-origin']==='http://folio.test'&&/Retry-After/.test(r1.h['access-control-expose-headers']||'')&&!/7\.7\.7\.7/.test(raw()),[r1.status,r1.j,L1]);
  ok('ntfy hears of it on the topic: the kind as the title, the first line, the panel to open; not the email',got.length===1&&got[0].url==='/folio_feedback_alerts'&&got[0].h.title==='Folio: a problem'&&got[0].h.tags==='bug'
    &&got[0].h.click==='http://lan:18767/'&&got[0].b==='It broke.'&&!/me@x\.org/.test(JSON.stringify(got[0])),got);
  const r2=await call('POST',P,xf('7.7.7.8'),{...good,website:'x'}),r3=await call('POST',P,xf('7.7.7.9'),{...good,elapsed:0});
  await sleep(100);
  ok('bots’ reports are answered as if kept, and dropped',r2.status===201&&r3.status===201&&rows().length===1&&got.length===1,[r2.status,r3.status]);
  const bad=[await call('POST',P,xf('8.0.0.1'),{...good,kind:'x'}),await call('POST',P,xf('8.0.0.2'),'{nope'),await call('POST',P,xf('8.0.0.3'),{...good,text:'x'.repeat(70000)}),await call('GET',P),await call('POST',W+'/nothing',{},'x')];
  ok('bad requests: a wrong kind and broken JSON (400), too large (413), a GET to the API (405), elsewhere (404)',bad.map(r=>r.status).join()==='400,400,413,405,404',bad.map(r=>r.status));
  const rl=[];for(let i=0;i<3;i++) rl.push((await call('POST',P,xf('9.9.9.9'),{...good,kind:'idea'})).status);
  const r4=await call('POST',P,xf('1.1.1.1, 9.9.9.9'),good),r5=await call('POST',P,xf('9.9.9.10'),good);
  ok('the rate limit goes by the address the proxy saw (one added in front doesn’t help), with Retry-After',rl.join()==='201,201,201'&&r4.status===429&&+r4.h['retry-after']>0&&r4.j?.error==='rate'&&r5.status===201,[rl,r4.status,r5.status]);
  const g1=await call('GET',W+'/'),g2=await call('GET',W+'/',{'Accept-Encoding':'gzip, br'}),g3=await call('GET',W+'/folio.html',{'If-None-Match':g1.h.etag||'-'}),g4=await call('HEAD',W+'/');
  const g5=await call('GET',W+'/folio.config.json'),g6=await call('GET',W+'/.env'),g7=await call('GET',W+'/%2e%2e/%2e%2e/etc/passwd'),g8=await call('GET',W+'/..%2f..%2fetc%2fpasswd');
  ok('Folio itself from the site folder: folio.html at /, gzipped when asked, 304 when unchanged, HEAD without a body; folio.config.json points the form here; hidden files and paths outside stay hidden',
    g1.status===200&&/^text\/html/.test(g1.h['content-type']||'')&&g1.t===page&&!!g1.h.etag&&g2.h['content-encoding']==='gzip'&&zlib.gunzipSync(g2.raw).toString()===page&&g3.status===304&&g4.status===200&&g4.raw.length===0
    &&g5.j?.feedback?.url==='api/feedback'&&g5.j.feedback.contact==='Peter'&&g6.status===404&&g7.status===404&&g8.status===404,[g1.status,g2.h['content-encoding'],g3.status,g4.status,g5.j,g6.status,g7.status,g8.status]);
  const l1=await call('GET',PN+'/'),l2=await call('GET',PN+'/login'),l3=await call('POST',PN+'/login',form,'key=wrong'),l4=await call('POST',PN+'/login',form,'key=pw');
  const ck=(l4.h['set-cookie']||[])[0]||'',cookie={Cookie:ck.split(';')[0]};
  const l5=await call('GET',PN+'/',cookie),l6=await call('GET',PN+'/api/reports'),la=(await call('GET',PN+'/api/reports',bearer)).j;
  ok('the panel: without its key, the sign-in page; a wrong key is refused; the right one gives a cookie (HttpOnly, SameSite=Strict) that opens the list; the API takes the key too',
    l1.status===303&&l1.h.location==='/login'&&l2.status===200&&/name="key"/.test(l2.t)&&l3.status===303&&l3.h.location==='/login?bad=1'&&l4.status===303&&l4.h.location==='/'
    &&/HttpOnly/.test(ck)&&/SameSite=Strict/.test(ck)&&l5.status===200&&/Open \(5\)/.test(l5.t)&&l6.status===401&&la?.length===5&&la[la.length-1].id===r1.j.id,[l1.status,l3.h.location,ck,l5.status,l6.status,la?.length]);
  const v1=(await call('GET',PN+'/?sort=old',cookie)).t,v2=(await call('GET',PN+'/?q=me%40x.org',cookie)).t;
  ok('the list’s views over HTTP: oldest first, and a search for an email address',v1.indexOf('<p class="t">It broke.</p>')>0&&v1.indexOf('<p class="t">It broke.</p>')<v1.indexOf('</article>')&&/Showing 1–1 of 1/.test(v2)&&/me@x\.org/.test(v2),[v2.slice(-400)]);
  const x1=await call('POST',PN+`/r/${r1.j.id}/done`,{...cookie,'Sec-Fetch-Site':'cross-site'});
  const x3=await call('POST',PN+`/r/${r1.j.id}/done`,{...cookie,Origin:'http://evil.test'});
  const x2=await call('POST',PN+`/r/${r1.j.id}/done`,{...cookie,...form,'Sec-Fetch-Site':'same-origin'},'back='+encodeURIComponent('show=all&per=25&page=2&sort=evil'));
  const after=(await call('GET',PN+'/api/reports',bearer)).j;
  ok('changes must come from the panel itself (cross-site ones are refused), then return to the same view, cleaned',x1.status===403&&x3.status===403&&x2.status===303&&x2.h.location==='/?show=all&per=25&page=2'&&!!after.find(r=>r.id===r1.j.id)?.done,[x1.status,x2.status,x2.h.location,x3.status]);
  const lo=await call('POST',PN+'/logout',{...cookie,'Sec-Fetch-Site':'same-origin'}),lc=(lo.h['set-cookie']||[])[0]||'';
  ok('Sign out clears the cookie',lo.status===303&&lo.h.location==='/login'&&/^fbk=;/.test(lc)&&/Max-Age=0/.test(lc),[lo.status,lc]);
  const gone=after[0].id;
  await call('POST',PN+`/r/${gone}/delete`,{...bearer,'Sec-Fetch-Site':'same-origin'});
  await down();await up();
  const back=(await call('GET',PN+'/api/reports',bearer)).j;
  ok('changes are saved: after a restart the deleted report is gone and the done one still done',back?.length===4&&!back.some(r=>r.id===gone)&&!!back.find(r=>r.id===r1.j.id)?.done,[back?.length]);
  await down();nt.close();fs.rmSync(dir,{recursive:true,force:true});fs.rmSync(site,{recursive:true,force:true});
  console.log(`${pass} passed, ${fail} failed`);process.exit(fail?1:0);
})().catch(e=>{console.error('CRASH',e);process.exit(1);});
