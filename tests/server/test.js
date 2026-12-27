/* Folio's feedback service (server/feedback.js): its own functions, then the real service on spare ports, serving a
   stand-in folio.html, with a stand-in for ntfy. Run: node tests/server/test.js (a few seconds; nothing beyond 127.0.0.1). */
'use strict';
const path=require('path'),fs=require('fs'),crypto=require('crypto'),os=require('os'),http=require('http'),net=require('net'),zlib=require('zlib'),{spawn}=require('child_process'),{isDeepStrictEqual}=require('util');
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
  {/* the rows Master Procrastinator's repository holds byte for byte as well, each over this service's own validate() */
   const rows=require('./report-vectors.json'),wrong=rows.filter(r=>!isDeepStrictEqual(S.validate(r.input,C),r.expected)).map(r=>r.name);
   ok('report-vectors.json, shared with Master Procrastinator: validate() answers every row as it says',rows.length===23&&!wrong.length,[rows.length,wrong]);}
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
   ok('the panel’s view from its address: defaults left out of links, nonsense ignored',S.qs(VW(''))===''&&JSON.stringify(VW(''))===JSON.stringify({show:'open',app:'all',q:'',sort:'new',per:10,page:1})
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
  {const R=path.resolve('/srv/site');
   ok('the site’s files: / is folio.html; nothing outside the folder, hidden, or badly encoded',S.sitePath(R,'/')===path.join(R,'folio.html')&&S.sitePath(R,'/a/b.txt')===path.join(R,'a','b.txt')
     &&S.sitePath(R,'/../etc/passwd')===null&&S.sitePath(R,'/.env')===null&&S.sitePath(R,'/%2e%2e/x')===null&&S.sitePath(R,'/..%2f..%2fetc')===null&&S.sitePath(R,'/%E0%A4%A')===null&&S.sitePath(R,'/a\\..\\b')===null);}

  /* ===== the panel by app (Master Procrastinator's reports beside Folio's) ===== */
  {const VW=s=>S.viewOf(new URLSearchParams(s));
   ok('the view’s app: all (left out of links), folio or mp; anything else is all',VW('app=mp').app==='mp'&&VW('app=folio').app==='folio'&&['','app=all','app=evil','app=constructor','app=MP'].every(q=>VW(q).app==='all'&&S.qs(VW(q))==='')
     &&S.qs(VW('app=mp'))==='?app=mp'&&S.qs(VW('page=2&app=folio&show=all&q=a'))==='?show=all&app=folio&q=a&page=2');}
  /* Folio alone: the page's bytes are those of the panel before it knew of another app (made with a75e784's server/feedback.js
     over these reports and views; the clock strings, which follow the time zone, are masked) */
  const fill=Array.from({length:12},(_,k)=>({id:'f'+k,at:`2026-10-0${1+k%9}T10:00:0${k%10}Z`,done:null,kind:k%2?'idea':'problem',text:'Filler '+k,steps:'',email:'',details:null}));
  const alone=[{id:'a1',at:'2026-10-12T10:00:00Z',done:null,kind:'problem',text:'Zoom <b> jumps',steps:'Click.',email:'a@b.co',details:{build:'v2.0.0 (abc1234)',browser:'Firefox 143',errors:[{at:'09:00:00',kind:'shown',msg:'Oops',frames:['at f'],n:2}]}},
    {id:'a2',at:'2026-10-11T10:00:00Z',done:'2026-10-12T09:00:00Z',kind:'idea',text:'Dark pages',steps:'',email:'',details:null},...fill];
  const panel=(list,q)=>S.listPage(list,S.viewOf(new URLSearchParams(q)),'N',true);
  {const views=['','show=all&sort=ideas&page=2','show=done','q=folio&show=all','q=nothing','app=evil&show=all&per=25'];
   const out=views.map(q=>panel(alone,q).replace(/\d{4}-\d\d-\d\d \d\d:\d\d/g,'T')).join('\n');
   ok('with no Master Procrastinator report and no app chosen the panel’s pages are byte for byte as before: no app row, no names',
     crypto.createHash('sha256').update(out).digest('hex')==='2c94a20be41e63fd8afe42bc3acb972e785295240c7fad999cc658e4a31ea334',out.length);
   const chosen=panel(alone,'app=folio&show=all'),none=panel(alone,'app=mp&show=all');
   ok('an app chosen shows the app row and names each report, with no Master Procrastinator report too',chosen.includes('>All apps</a>')&&chosen.includes('<span>Folio</span>')&&none.includes('>All apps</a>')&&/No reports yet\./.test(none),[chosen.length,none.length]);}
  {const D=864e5,t0=Date.parse('2026-10-01T12:00:00Z'),mk=(i,app,text,x={})=>({id:'r'+i,at:new Date(t0+i*D).toISOString(),done:null,...(app?{app}:{}),kind:'problem',text,steps:'',email:'',details:null,...x});
   const det={build:'1.9.1 (ffff)',browser:'Firefox 143',errors:[{at:'09:00:00',kind:'shown',msg:'Oops',frames:[],n:1}]};
   const L=[mk(1,'','Folio one',{details:det}),mk(2,'mp','Calendar jumps',{details:det}),mk(3,'mp','Sort order',{kind:'idea'}),mk(4,'','Folio two',{done:'2026-10-09T00:00:00Z'}),mk(5,'mp','Done mp',{done:'2026-10-09T00:00:00Z'}),
     ...Array.from({length:12},(_,k)=>mk(10+k,'mp','Filler '+k))];
   const VW=s=>S.viewOf(new URLSearchParams(s)),sel=s=>S.select(L,VW(s)),ids=s=>s.rows.map(r=>r.id).join();
   const all=sel('show=all&per=25'),fo=sel('app=folio&show=all'),mp=sel('app=mp&show=all&per=25'),p2=sel('app=mp&page=2'),q=sel('app=mp&q=calendar'),nm=sel('q=procrastinator&show=all&per=25'),
     fn=sel('q=folio&show=all'),srt=sel('app=mp&sort=ideas&show=all'),other=sel('app=folio&q=calendar&show=all'),done=sel('app=mp&show=done');
   ok('the list filters by app, with search, sort and pages; the search finds the app’s name; Folio’s reports are those without one',all.total===17&&fo.total===2&&ids(fo)==='r4,r1'&&mp.total===15&&p2.total===14&&p2.pages===2&&p2.rows.length===4
     &&ids(q)==='r2'&&nm.total===15&&ids(fn)==='r4,r1'&&srt.rows[0].id==='r3'&&other.total===0&&ids(done)==='r5',[all.total,fo.total,mp.total,p2.total,ids(q),nm.total,ids(fn),srt.rows[0].id,ids(done)]);
   const h=panel(L,'app=mp'),ha=panel(L,''),hf=panel(L,'app=folio&show=all&q=one'),card=(h.match(/<article[\s\S]*?<\/article>/g)||[]);
   ok('the tabs’ counts are the chosen app’s',h.includes('>Open (14)</a>')&&h.includes('>Done (1)</a>')&&ha.includes('>Open (15)</a>')&&ha.includes('>Done (2)</a>')&&hf.includes('>Open (1)</a>')&&hf.includes('>Done (1)</a>'),[h.match(/Open \(\d+\)|Done \(\d+\)/g),ha.match(/Open \(\d+\)|Done \(\d+\)/g),hf.match(/Open \(\d+\)|Done \(\d+\)/g)]);
   const row=(x,c)=>new RegExp(`<a href="/[^"]*"${c?' aria-current="page"':''}>${x}</a>`);
   ok('a second row of links, All apps, Folio and Master Procrastinator, the chosen one marked, and the app’s name on each card',
     /<nav class="tabs apps" aria-label="App">/.test(h)&&h.includes('.apps a{white-space:nowrap}')&&row('Master Procrastinator',true).test(h)&&row('All apps',false).test(h)&&row('All apps',true).test(ha)&&row('Folio',false).test(ha)
     &&h.includes('<a href="/">All apps</a>')&&ha.includes('<a href="/?app=folio">Folio</a>')&&card.length===10&&card.every(c=>c.includes('<span>Master Procrastinator</span>'))&&panel(L,'app=folio&show=all').split('<span>Folio</span>').length===3,[card.length,h.slice(h.indexOf('<nav'),h.indexOf('<form'))]);
   const nx=panel(L,'app=mp&show=all'),pf=(x,k)=>x.includes(`<input type="hidden" name="app" value="${k}">`);
   ok('every link and form keeps the app: the status tabs, the search, the page size, the page links, and Done, Reopen and Delete’s way back',
     nx.includes('<a href="/?app=mp">Open (14)</a>')&&nx.includes('<a href="/?show=done&app=mp">Done (1)</a>')&&nx.includes('href="/?show=all&app=mp&page=2"')&&(nx.match(/name="app" value="mp"/g)||[]).length===2&&pf(nx,'mp')&&!pf(ha,'all')&&!/name="app"/.test(ha)
     &&nx.includes('name="back" value="show=all&amp;app=mp"'),nx.match(/href="[^"]*"/g));
   const txt=r=>S.detailsText(r.details,r.app);
   ok('details name the build, and what was shown, by the report’s own app',txt(L[1]).startsWith('Master Procrastinator: 1.9.1 (ffff)')&&txt(L[1]).includes('Master Procrastinator showed: Oops')&&txt(L[0]).startsWith('Folio: 1.9.1 (ffff)')&&txt(L[0]).includes('Folio showed: Oops')
     &&panel(L,'q=calendar').includes('Master Procrastinator: 1.9.1 (ffff)')&&panel(L,'app=folio&show=all').includes('Folio: 1.9.1 (ffff)'),[txt(L[1]),txt(L[0])]);
   const bad='<img src=x onerror="a()">',evil=mk(30,'mp',bad,{steps:bad,email:bad,details:{build:bad,browser:bad,errors:[{at:bad,kind:'shown',msg:bad,frames:[bad],n:1}]}});
   const hv=panel([evil],'app=mp');
   ok('hostile text in a Master Procrastinator report is escaped everywhere it shows',!hv.includes('<img')&&hv.split('&lt;img').length>=8,hv.split('&lt;img').length);}

  /* the templates in deploy/: Folio must start without the other app, so nothing of it may be live in them */
  {const dep=n=>fs.readFileSync(path.join(__dirname,'..','..','deploy',n),'utf8'),yml=dep('docker-compose.folio.yml'),ex=dep('.env.example');
   const live=s=>s.split('\n').filter(l=>!/^\s*(#|$)/.test(l));
   const set=S.config(Object.fromEntries(live(ex).map(l=>[l.slice(0,l.indexOf('=')),l.slice(l.indexOf('=')+1)])));
   ok('the templates as copied take no Master Procrastinator report and need no other network: the key and both mp-feedback places are commented out',
     !live(yml).join('\n').includes('mp-feedback')&&/^# FEEDBACK_PROXY_KEY=$/m.test(ex)&&set.proxyKey===''&&!set.proxyKeyBad,[live(yml),set.proxyKey,set.proxyKeyBad]);
   const on=yml.replace(/^( *)# (- mp-feedback|mp-feedback:| {2}external: true)$/gm,'$1$2');
   ok('uncommented, the service joins mp-feedback beside default, and the network is one another compose file made',
     /\n    networks:\n      - default\n(      #.*\n)*      - mp-feedback\n/.test(on)&&/\nnetworks:\n  default:\n    driver: bridge\n  mp-feedback:\n    external: true\n$/.test(on),on.slice(-400));}

  /* the real service */
  const [P1,P2,P3]=await require('../ports').free(3);
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fbsrv-')),site=fs.mkdtempSync(path.join(os.tmpdir(),'fbsite-')),got=[];
  const page='<!doctype html><title>Folio</title>'+'<p>Folio, a stand-in page.</p>'.repeat(300);
  fs.writeFileSync(path.join(site,'folio.html'),page);fs.writeFileSync(path.join(site,'.env'),'SECRET=1');
  const nt=http.createServer((q,r)=>{let b='';q.on('data',d=>b+=d);q.on('end',()=>{got.push({url:q.url,h:q.headers,b});r.end('{}');});}).listen(P3,'127.0.0.1');
  const env={...process.env,PORT:String(P1),PANEL_PORT:String(P2),BIND_HOST:'127.0.0.1',PANEL_BIND_HOST:'127.0.0.1',DATA_DIR:dir,SITE_DIR:site,CONTACT:'Peter',ALLOW_ORIGINS:'http://folio.test',TRUST_PROXY:'1',RATE_MAX:'3',
    NTFY_SERVER:'http://127.0.0.1:'+P3,NTFY_TOPIC:'folio_feedback_alerts',NTFY_CLICK:`http://lan:${P2}/`,PANEL_KEY:'pw',FEEDBACK_PROXY_KEY:''};
  let srv=null,out='';
  const up=async()=>{
    srv=spawn(process.execPath,[FILE],{env,stdio:['ignore','pipe','pipe']});srv.stdout.on('data',d=>out+=d);srv.stderr.on('data',d=>out+=d);
    for(let i=0;i<100;i++){try{if((await call('GET',`http://127.0.0.1:${P1}/health`)).status===200) return;}catch(e){}await sleep(50);}
    throw new Error('the service didn’t start: '+out);
  };
  const down=()=>new Promise(r=>{srv.once('exit',r);srv.kill('SIGTERM');});
  process.on('exit',()=>{try{srv?.kill();}catch(e){}});
  await up();
  const W='http://127.0.0.1:'+P1,P=W+'/api/feedback',PN='http://127.0.0.1:'+P2,bearer={Authorization:'Bearer pw'},xf=a=>({'X-Forwarded-For':a}),form={'Content-Type':'application/x-www-form-urlencoded'};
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
    &&got[0].h.click===`http://lan:${P2}/`&&got[0].b==='It broke.'&&!/me@x\.org/.test(JSON.stringify(got[0])),got);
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
  /* ===== v1.1.2: server and Docker hardening ===== */
  /* who is asking: the proxies' word is believed only from TRUSTED_PROXIES */
  {const CF=S.config({CLIENT_IP_HEADER:'cf-connecting-ip'}),Wh=(h,ip,c=CF)=>S.who(Q(h,ip),c),cf=v=>({'cf-connecting-ip':v});
   ok('CLIENT_IP_HEADER is believed from a trusted proxy (loopback and Docker’s 172.16.0.0/12 by default), not from the LAN or anyone else',Wh(cf('5.5.5.5'),'172.18.0.1')==='5.5.5.5'&&Wh(cf('5.5.5.5'),'127.0.0.1')==='5.5.5.5'
     &&Wh(cf('5.5.5.5'),'::1')==='5.5.5.5'&&Wh(cf('5.5.5.5'),'192.168.1.9')==='192.168.1.9'&&Wh(cf('5.5.5.5'),'10.0.0.2')==='10.0.0.2'&&Wh(cf('5.5.5.5'),'8.8.8.8')==='8.8.8.8'&&Wh(cf('5.5.5.5'),'172.32.0.1')==='172.32.0.1',
     [Wh(cf('5.5.5.5'),'8.8.8.8'),Wh(cf('5.5.5.5'),'172.32.0.1')]);
   ok('in a list the leftmost entry is never simply believed: the first one from the right that isn’t a trusted proxy counts; junk falls back to the socket',Wh(cf('1.1.1.1, 2.2.2.2'),'172.18.0.2')==='2.2.2.2'
     &&Wh(cf('1.1.1.1, 172.18.0.9'),'172.18.0.2')==='1.1.1.1'&&Wh(cf('abc'),'172.18.0.2')==='172.18.0.2'&&Wh(cf('1.1.1.1, abc'),'172.18.0.2')==='1.1.1.1'&&Wh({},'172.18.0.2')==='172.18.0.2');
   const T=S.config({CLIENT_IP_HEADER:'cf-connecting-ip',TRUSTED_PROXIES:'203.0.113.0/24, 2001:db8:77::/48'});
   ok('TRUSTED_PROXIES replaces the defaults (addresses and ranges, IPv4 and IPv6); none trusts no one; a bad entry is named and ignored',Wh(cf('5.5.5.5'),'203.0.113.7',T)==='5.5.5.5'&&Wh(cf('5.5.5.5'),'172.18.0.1',T)==='172.18.0.1'
     &&Wh(cf('5.5.5.5'),'2001:db8:77:1::9',T)==='5.5.5.5'&&Wh(cf('5.5.5.5'),'127.0.0.1',S.config({CLIENT_IP_HEADER:'cf-connecting-ip',TRUSTED_PROXIES:'none'}))==='127.0.0.1'
     &&JSON.stringify(S.config({TRUSTED_PROXIES:'10.0.0.0/8, bogus, 1.2.3.4/40'}).trustedBad)==='["bogus","1.2.3.4/40"]'&&S.config({TRUSTED_PROXIES:'10.0.0.0/8, bogus'}).trusted.check('10.1.1.1','ipv4')
     &&S.isTrusted('::ffff:172.18.0.1',C.trusted)&&!S.isTrusted('not an address',C.trusted));
   const X=S.config({TRUST_PROXY:'1'});
   ok('TRUST_PROXY (a count of proxies) also counts only when the socket is a trusted proxy',Wh({'x-forwarded-for':'9.9.9.9, 5.6.7.8'},'172.18.0.2',X)==='5.6.7.8'&&Wh({'x-forwarded-for':'9.9.9.9, 5.6.7.8'},'8.8.8.8',X)==='8.8.8.8');
   ok('IPv6 addresses are limited per /64, IPv4-in-IPv6 is plain IPv4',S.limitKey('2001:db8:1:2:aaaa::1')===S.limitKey('2001:DB8:1:2:bbbb:0:0:9')&&S.limitKey('2001:db8:1:2::1')!==S.limitKey('2001:db8:1:3::1')
     &&S.limitKey('2001:db8:1:2::1')==='2001:0db8:0001:0002::/64'&&S.limitKey('::ffff:1.2.3.4')==='1.2.3.4'&&S.limitKey('1.2.3.4')==='1.2.3.4'&&S.limitKey('::1')==='0000:0000:0000:0000::/64'
     &&Wh(cf('2001:db8:1:2:aaaa::1'),'172.18.0.2')===Wh(cf('2001:db8:1:2:cccc::7'),'172.18.0.2')&&Wh({},'::ffff:8.8.4.4')==='8.8.4.4',[S.limitKey('2001:db8:1:2::1')]);}
  /* the panel's key, sessions, HTTPS */
  ok('the panel’s key: none, the placeholder (refused), a short one (warned about), or fine; the placeholder switches the panel off in the settings',S.keyState('')==='none'&&S.keyState('change-me')==='placeholder'&&S.keyState(' Change-Me ')==='placeholder'
    &&S.keyState('pw')==='short'&&S.keyState('0123456789abcde')==='short'&&S.keyState('0123456789abcdef')==='ok'&&S.config({PANEL_KEY:'change-me'}).panelRefused===true&&S.config({PANEL_KEY:'pw'}).panelRefused===false&&C.panelRefused===false);
  {const SS=new S.Sessions(1),a=SS.create(1000),b=SS.create(1000);
   ok('sessions: random tokens the server remembers; one ends at its expiry or when revoked, not the others',a!==b&&a.length>=40&&SS.has(a,2000)&&SS.has(b,2000)&&SS.revoke(a)&&!SS.has(a,2000)&&SS.has(b,2000)&&!SS.has(b,1000+864e5)&&!SS.has('nope'));}
  ok('the cookie is Secure for HTTPS: a trusted proxy’s X-Forwarded-Proto, or the socket itself; not a stranger’s header',S.isHttps({headers:{'x-forwarded-proto':'https'},socket:{remoteAddress:'172.18.0.1'}},C)
    &&!S.isHttps({headers:{'x-forwarded-proto':'https'},socket:{remoteAddress:'8.8.8.8'}},C)&&!S.isHttps({headers:{},socket:{remoteAddress:'172.18.0.1'}},C)&&S.isHttps({headers:{},socket:{remoteAddress:'8.8.8.8',encrypted:true}},C)
    &&!S.isHttps({headers:{'x-forwarded-proto':'http'},socket:{remoteAddress:'172.18.0.1'}},C));
  ok('when the store is full, the oldest report marked done goes first (none done: -1)',S.oldestDone([{at:'2026-01-03',done:'x'},{at:'2026-01-01',done:null},{at:'2026-01-02',done:'y'}])===2&&S.oldestDone([{at:'2026-01-01',done:null}])===-1&&S.oldestDone([])===-1);
  /* the store: a half-written last line, unreadable lines */
  {const d=fs.mkdtempSync(path.join(os.tmpdir(),'fbstore-')),rp=x=>JSON.stringify({id:x,at:'2026-10-01T00:00:00Z',kind:'idea',text:x,done:null}),f=path.join(d,'reports.jsonl'),bf=path.join(d,'reports.bad.jsonl');
   fs.writeFileSync(f,rp('a')+'\n'+rp('b')+'\n'+rp('c').slice(0,30));
   const s1=new S.Store(d).load();
   ok('a half-written last line is moved to reports.bad.jsonl, not kept in reports.jsonl or lost',s1.list.map(r=>r.id).join()==='a,b'&&s1.bad===1&&fs.readFileSync(bf,'utf8')===rp('c').slice(0,30)+'\n'
     &&fs.readFileSync(f,'utf8')===rp('a')+'\n'+rp('b')+'\n');
   s1.add(JSON.parse(rp('d')));
   const s2=new S.Store(d).load();
   ok('after the repair a new report starts its own line, and nothing is unreadable the next time',s2.list.map(r=>r.id).join()==='a,b,d'&&s2.bad===0&&fs.readFileSync(f,'utf8').split('\n').filter(Boolean).every(l=>JSON.parse(l).id));
   fs.writeFileSync(f,rp('a')+'\n{"nope\n[1]\n'+rp('b')+'\n{"id":3}\n');
   const s3=new S.Store(d).load();s3.save();
   ok('unreadable lines in the middle (and entries with no id) go to reports.bad.jsonl, and the save that follows keeps the rest',s3.list.map(r=>r.id).join()==='a,b'&&s3.bad===3&&fs.readFileSync(bf,'utf8').split('\n').filter(Boolean).length===4
     &&fs.readFileSync(f,'utf8').split('\n').filter(Boolean).length===2);
   fs.writeFileSync(f,rp('a'));
   const s4=new S.Store(d).load();s4.add(JSON.parse(rp('b')));
   ok('a complete last line missing its newline is kept, and the next report doesn’t glue to it',new S.Store(d).load().list.map(r=>r.id).join()==='a,b'&&!fs.existsSync(path.join(d,'none')));
   fs.rmSync(d,{recursive:true,force:true});}
  /* readBody always settles */
  {const sv=http.createServer((q,r)=>{S.readBody(q,100).then(()=>r.end('ok'),e=>{rs.push(e.code);r.end(String(e.code));});}),rs=[];
   await new Promise(r=>sv.listen(0,'127.0.0.1',r));
   const pt=sv.address().port;
   const ab=await new Promise(res=>{const q=http.request({method:'POST',hostname:'127.0.0.1',port:pt,path:'/',headers:{'Content-Length':'50'}});q.on('error',()=>{});q.write('abc');setTimeout(()=>{q.destroy();res();},100);});
   await sleep(200);
   const big=await call('POST','http://127.0.0.1:'+pt+'/',{},'x'.repeat(20000)).catch(()=>({t:'reset'})),fine=await call('POST','http://127.0.0.1:'+pt+'/',{},'{}');
   ok('readBody always settles: a connection that breaks mid-body (400), a body too large (413), and a normal one',rs[0]===400&&rs.includes(413)&&fine.t==='ok',[rs,big.t,fine.t]);
   sv.close();}
  /* on the running service */
  {const SA=W,PNL=PN,okp={'Sec-Fetch-Site':'same-origin'};
   const fr=await call('GET',SA+'/'),fr2=await call('GET',SA+'/nothing-here');
   ok('the served page can’t be framed',fr.h['x-frame-options']==='DENY'&&/frame-ancestors 'none'/.test(fr.h['content-security-policy']||'')&&fr2.status===404&&fr2.h['x-frame-options']==='DENY',[fr.h['x-frame-options'],fr.h['content-security-policy']]);
   const sa=await call('POST',PNL+'/login',{...form,...xf('3.1.1.1')},'key=pw'),sb=await call('POST',PNL+'/login',{...form,...xf('3.1.1.1'),'X-Forwarded-Proto':'https'},'key=pw');
   const ca=(sa.h['set-cookie']||[])[0]||'',cb=(sb.h['set-cookie']||[])[0]||'',ja=ca.split(';')[0],jb=cb.split(';')[0];
   ok('a sign-in gives a random token (not derived from the key); the cookie is Secure only when the request came over HTTPS',/^fbk=[\w-]{40,}/.test(ca)&&ja!==jb&&!/Secure/.test(ca)&&/; Secure/.test(cb)&&ja!=='fbk=pw',[ca,cb]);
   const o1=await call('GET',PNL+'/api/reports',{Cookie:ja}),lo2=await call('POST',PNL+'/logout',{Cookie:ja,...okp}),o2=await call('GET',PNL+'/api/reports',{Cookie:ja}),o3=await call('GET',PNL+'/api/reports',{Cookie:jb});
   ok('Sign out revokes that session on the server (the old cookie stops working at once), another session goes on',o1.status===200&&lo2.status===303&&o2.status===401&&o3.status===200,[o1.status,lo2.status,o2.status,o3.status]);
   const old=crypto.createHmac('sha256','pw').update('folio feedback panel').digest('base64url');
   const fake=await call('GET',PNL+'/api/reports',{Cookie:'fbk=pw'}),fake2=await call('GET',PNL+'/api/reports',{Cookie:'fbk='+old});
   ok('the cookie can’t be made from the key (the key itself, or the old derived token)',fake.status===401&&fake2.status===401,[fake.status,fake2.status]);
   ok('a short PANEL_KEY is warned about in the log',/shorter than 16/.test(out)&&!/from socket/.test(out),[out.slice(0,300)]);}
  /* other instances of the service on the same ports: the main one steps aside, and comes back at the end */
  await down();
  const X=async(extra)=>{
    const dd=fs.mkdtempSync(path.join(os.tmpdir(),'fbx-')),o={t:''};
    const p=spawn(process.execPath,[FILE],{env:{...env,DATA_DIR:dd,TRUST_PROXY:'0',...extra},stdio:['ignore','pipe','pipe']});
    p.stdout.on('data',d=>o.t+=d);p.stderr.on('data',d=>o.t+=d);
    for(let i=0;i<100;i++){try{if((await call('GET',W+'/health')).status===200) break;}catch(e){}await sleep(50);}
    return {o,dd,stop:()=>new Promise(r=>{p.once('exit',r);p.kill('SIGTERM');}).then(()=>fs.rmSync(dd,{recursive:true,force:true}))};
  };
  {const x=await X({PANEL_KEY:'change-me'});
   const a=await call('GET',PN+'/'),b=await call('POST',PN+'/login',form,'key=change-me'),c2=await call('GET',PN+'/api/reports',{Authorization:'Bearer change-me'}),f=await call('GET',W+'/');
   ok('the placeholder key switches the panel off (it says so), while Folio itself is still served',a.status===503&&b.status===503&&c2.status===503&&!b.h['set-cookie']&&/placeholder/.test(a.t)&&f.status===200&&/OFF/.test(x.o.t),[a.status,b.status,c2.status,f.status,x.o.t.slice(0,200)]);
   await x.stop();}
  {const x=await X({PANEL_KEY:'a-long-enough-panel-key',CLIENT_IP_HEADER:'cf-connecting-ip',LOG_CLIENTS:'1',RATE_MAX:'1'});
   const cfh=v=>({'cf-connecting-ip':v}),r1=await call('POST',P,cfh('5.5.5.5'),good),r2=await call('POST',P,cfh('5.5.5.6'),good),r3=await call('POST',P,cfh('5.5.5.5'),good);
   await sleep(100);
   ok('behind a trusted proxy each address in CLIENT_IP_HEADER has its own limit',r1.status===201&&r2.status===201&&r3.status===429,[r1.status,r2.status,r3.status]);
   ok('LOG_CLIENTS=1 logs each report’s socket address and the address used; a long key isn’t warned about',/report \S+ \(problem\) from socket 127\.0\.0\.1, counted as 5\.5\.5\.5/.test(x.o.t)&&/counted as 5\.5\.5\.6/.test(x.o.t)&&!/shorter than 16/.test(x.o.t),[x.o.t.slice(0,400)]);
   await x.stop();}
  {const x=await X({PANEL_KEY:'a-long-enough-panel-key',CLIENT_IP_HEADER:'cf-connecting-ip',TRUSTED_PROXIES:'10.0.0.0/8,bogus',RATE_MAX:'1'});
   const cfh=v=>({'cf-connecting-ip':v}),r1=await call('POST',P,cfh('5.5.5.5'),good),r2=await call('POST',P,cfh('5.5.5.6'),good);
   await sleep(100);
   ok('from a socket that isn’t trusted the header is ignored: spoofed addresses share the socket’s limit; no address is logged without LOG_CLIENTS; a bad entry is named',r1.status===201&&r2.status===429&&!/from socket/.test(x.o.t)&&/bogus/.test(x.o.t),[r1.status,r2.status,x.o.t.slice(0,300)]);
   await x.stop();}
  {const x=await X({PANEL_KEY:'a-long-enough-panel-key',MAX_REPORTS:'2',RATE_MAX:'50',DAY_MAX:'50'}),A={Authorization:'Bearer a-long-enough-panel-key'};
   got.length=0;
   const a=await call('POST',P,{},{...good,text:'one'}),b=await call('POST',P,{},{...good,text:'two'}),c3=await call('POST',P,{},{...good,text:'three'});
   await sleep(300);
   const n1=got.filter(g=>g.h.title==='Folio: the store is full');
   ok('a full store refuses a report (503 full) when none is done, and ntfy says the store is full',a.status===201&&b.status===201&&c3.status===503&&c3.j?.error==='full'&&n1.length===1&&/none is marked done/.test(n1[0].b),[a.status,b.status,c3.status,got.map(g=>g.h.title)]);
   await call('POST',PN+`/r/${a.j.id}/done`,{...A,'Sec-Fetch-Site':'same-origin'});
   const d=await call('POST',P,{},{...good,text:'four'});
   await sleep(200);
   const list=(await call('GET',PN+'/api/reports',A)).j.map(r=>r.text);
   const n2=got.filter(g=>g.h.title==='Folio: the store is full');
   ok('when full, the oldest done report goes to make room (the others stay); a removal and a refusal are each told separately',d.status===201&&list.join()==='four,two'&&n2.length===2&&/none is marked done/.test(n2[0].b)&&/oldest done one was removed/.test(n2[1].b),[d.status,list,n2.map(g=>g.b)]);
   await call('POST',P,{},{...good,text:'five'});await sleep(200);
   ok('another refusal within the hour sends no third notice',got.filter(g=>g.h.title==='Folio: the store is full').length===2);
   await x.stop();}
  {const K='a-long-enough-panel-key',x=await X({PANEL_KEY:K,CLIENT_IP_HEADER:'cf-connecting-ip',TRUST_PROXY:'1'}),kb={Authorization:'Bearer '+K};
   const st=[];
   for(let i=0;i<11;i++) st.push(await call('GET',PN+'/api/reports',{Authorization:'Bearer wrong'+i,'cf-connecting-ip':'4.4.4.'+i,'X-Forwarded-For':'6.6.6.'+i}));
   ok('wrong Bearer keys count against the sign-in limit by the connection’s own address (10 in ten minutes), whatever the proxy headers say; the 11th gets 429 with Retry-After',
     st.slice(0,10).every(r=>r.status===401)&&st[10].status===429&&+st[10].h['retry-after']>0,st.map(r=>r.status));
   const rk=await call('GET',PN+'/api/reports',{...kb,'cf-connecting-ip':'4.4.9.9'});
   ok('a locked-out address is refused even with the right key',rk.status===429&&+rk.h['retry-after']>0,[rk.status]);
   const lg=[];for(let i=0;i<11;i++) lg.push((await call('POST',PN+'/login',{...form,'cf-connecting-ip':'5.5.5.'+i,'X-Forwarded-For':'7.7.7.'+i},'key=nope')).status);
   ok('the sign-in page’s limit holds too, with rotated headers',lg.every(c=>c===429),lg);
   await x.stop();}
  {const K='a-long-enough-panel-key',x=await X({PANEL_KEY:K,CLIENT_IP_HEADER:'cf-connecting-ip',TRUST_PROXY:'1'}),kb={Authorization:'Bearer '+K};
   const sess=(await call('POST',PN+'/login',form,'key='+K)).h['set-cookie']?.[0]?.split(';')[0]||'';
   const r=[];for(let i=0;i<5;i++) r.push((await call('GET',PN+'/api/reports',kb)).status);
   const w=[];for(let i=0;i<9;i++) w.push((await call('GET',PN+'/api/reports',{Authorization:'Bearer wrong'+i,'cf-connecting-ip':'4.4.4.'+i})).status);
   const w10=await call('GET',PN+'/api/reports',{Authorization:'Bearer wrong10'}),rs=await call('GET',PN+'/api/reports',{Cookie:sess});
   ok('right Bearer keys aren’t counted; a session made before the lockout still gets in (the sign-in itself counted once)',/^fbk=/.test(sess)&&r.every(c=>c===200)&&w.every(c=>c===401)&&w10.status===429&&rs.status===200,[sess,r,w,w10.status,rs.status]);
   await x.stop();}
  {const L=new S.Limiter({...C,rateMax:2,rateMinutes:10,dayMax:50,hourMax:50}),t=1e9;
   const b=[];for(let i=0;i<50;i++) b.push(L.blocked('a',t).ok);
   const h1=L.hit('a',t),h2=L.hit('a',t+1),bl=L.blocked('a',t+2),h3=L.hit('a',t+2);
   ok('Limiter.blocked records nothing, and once limited reports what hit() does',b.every(Boolean)&&h1.ok&&h2.ok&&!bl.ok&&!h3.ok&&bl.why===h3.why&&bl.retry===h3.retry&&L.blocked('other',t+2).ok,[bl,h3]);
   const L2=new S.Limiter({...C,rateMax:9,rateMinutes:10,dayMax:50,hourMax:1});L2.hit('a',t);
   ok('blocked reports the global hour cap like hit()',JSON.stringify(L2.blocked('b',t+5))===JSON.stringify(L2.hit('b',t+5))&&L2.blocked('b',t+5).why==='busy');
   ok('the panel’s limit key is the socket’s own address, headers aside',S.sockKey(Q({'x-forwarded-for':'1.2.3.4','cf-connecting-ip':'5.6.7.8'},'172.18.0.2'))==='172.18.0.2');}
  {const d=fs.mkdtempSync(path.join(os.tmpdir(),'fbro-')),f=path.join(d,'reports.jsonl');
   fs.writeFileSync(f,'');
   const a=S.unwritable(d);
   fs.chmodSync(f,0o444);
   const b=S.unwritable(d);
   ok('unwritable names the first reports file that exists and can’t be written (none: null)',a===null&&(process.getuid?.()===0||b===f),[a,b]);
   if(process.getuid?.()!==0){
     const x=await new Promise(r=>{const p=spawn(process.execPath,[FILE],{env:{...env,DATA_DIR:d,PORT:'0',PANEL_PORT:'0'},stdio:['ignore','pipe','pipe']});let o='',t=setTimeout(()=>{p.kill();r({code:'timeout',o});},5000);
       p.stdout.on('data',c=>o+=c);p.stderr.on('data',c=>o+=c);p.on('exit',code=>{clearTimeout(t);r({code,o});});});
     ok('start exits with a message naming a reports file that can’t be written, with the chown to fix it',typeof x.code==='number'&&x.code!==0&&/reports\.jsonl/.test(x.o)&&x.o.includes(process.getuid?`chown -R ${process.getuid()}:${process.getgid()}`:'chown'),[x.code,x.o]);
   }
   fs.chmodSync(f,0o644);fs.rmSync(d,{recursive:true,force:true});}
  /* ===== Master Procrastinator's reports: POST /api/feedback/mp ===== */
  const KEY=crypto.randomBytes(32).toString('base64url'),MPU=P+'/mp',PK='a-long-enough-panel-key';
  /* what Master Procrastinator's server sends, with a word to look for in every text */
  const mpBody=(x={})=>({v:1,kind:'problem',text:'CANARY first line\nCANARY second',steps:'CANARY steps',email:'canary@example.org',
    details:{build:'CANARY build',errors:[{at:'09:00:00',kind:'uncaught',msg:'CANARY message',frames:['CANARY frame'],n:1}]},website:'',elapsed:5,app:'mp',...x});
  const via=(addr,key=KEY)=>({'X-MP-Proxy-Key':key,...(addr==null?{}:{'X-MP-Client-Address':addr})});
  const lines=d=>{let s='';try{s=fs.readFileSync(path.join(d,'reports.jsonl'),'utf8');}catch(e){}return s.split('\n').filter(Boolean).map(l=>JSON.parse(l));};
  /* a request that says 1000 bytes are coming and sends six: what comes back, and whether the service closed the connection */
  const half=(method,headers)=>new Promise(res=>{
    let t='';const s=net.connect(P1,'127.0.0.1'),done=closed=>{clearTimeout(timer);s.destroy();res({t,closed});},timer=setTimeout(()=>done(false),1500);
    s.on('data',d=>t+=d);s.on('error',()=>{});s.on('close',()=>done(true));
    s.on('connect',()=>s.write(`${method} /api/feedback/mp HTTP/1.1\r\nHost: x\r\nContent-Type: application/json\r\nContent-Length: 1000\r\n`
      +Object.entries(headers).map(([k,v])=>`${k}: ${v}\r\n`).join('')+'\r\n{"v":1'));
  });
  {const res=[];
   for(const [what,val,bad] of [['unset',undefined,false],['empty','',false],['31 characters','k'.repeat(31),true],['257 characters','k'.repeat(257),true],
       ['a space','k'.repeat(20)+' '+'k'.repeat(20),true],['a dollar sign','k'.repeat(20)+'$'+'k'.repeat(20),true],['quotes','"'+'k'.repeat(40)+'"',true]]){
     const x=await X({PANEL_KEY:PK,FEEDBACK_PROXY_KEY:val});
     /* sent as the header too: a key of the wrong shape, an empty one included, must never be matched */
     const a=await call('POST',MPU,via('5.5.5.5',val||''),mpBody()),b=await call('POST',MPU,{},mpBody()),n=await call('POST',W+'/api/nothing',{},mpBody());
     const g=await call('GET',MPU),gn=await call('GET',W+'/api/nothing');
     const same=[a,b].every(r=>r.status===404&&r.t===n.t&&r.h['content-type']===n.h['content-type'])&&n.status===404&&g.status===404&&g.t===gn.t;
     const said=/FEEDBACK_PROXY_KEY is not 32 to 256 letters, digits, - or _/.test(x.o.t);
     if(!same||said!==bad||(val&&x.o.t.includes(val))||/Master Procrastinator/.test(x.o.t)||lines(x.dd).length) res.push([what,a.status,b.status,g.status,x.o.t.slice(0,300)]);
     await x.stop();
   }
   ok('without a key of the right shape the route isn’t there (unset, empty, short, long, a space, a $, quotes): answered as any unknown path, and the start says why for a bad one, never the value',!res.length,res);}
  {got.length=0;
   const x=await X({PANEL_KEY:PK,FEEDBACK_PROXY_KEY:KEY,RATE_MAX:'50'});
   const wrong=KEY.slice(0,-1)+(KEY.endsWith('A')?'B':'A'),Or={Origin:'http://folio.test'};
   const no=[await call('POST',MPU,{...Or,...via('5.5.5.5',wrong)},mpBody()),await call('POST',MPU,{...Or,'X-MP-Client-Address':'5.5.5.5'},mpBody()),
     await call('POST',MPU,{...Or,...via('5.5.5.5',[KEY,KEY])},mpBody()),await call('POST',MPU,via('5.5.5.5',''),mpBody())];
   const open=await half('POST',{'X-MP-Proxy-Key':wrong});
   await sleep(150);
   ok('a wrong, missing, doubled or empty key is refused (403), nothing is kept, ntfy isn’t told, and no CORS header is sent',no.every(r=>r.status===403&&r.j?.error==='key'&&r.h.connection==='close'&&!Object.keys(r.h).some(k=>k.startsWith('access-control')))
     &&!lines(x.dd).length&&!got.length,[no.map(r=>[r.status,r.h]),lines(x.dd),got.length]);
   ok('a refused request’s body is never waited for: the answer comes while it is still being sent, and the connection is closed',open.closed&&/^HTTP\/1\.1 403 /.test(open.t),open);
   ok('refusals are logged once an hour at most, in the README’s words, without the key that was sent',
     (x.o.t.match(/^refused a request for Master Procrastinator's reports: no key, or a wrong one$/gm)||[]).length===1&&!x.o.t.includes(wrong)&&!x.o.t.includes(KEY),x.o.t);
   const m=[];for(const method of ['GET','OPTIONS','PUT','DELETE']) m.push(await call(method,MPU,{...Or,...via('5.5.5.5'),'Access-Control-Request-Method':'POST'}));
   const mh=await half('PUT',via('5.5.5.5'));
   ok('any method but POST is a 405 with Allow: POST and no CORS header, the right key or not',m.every(r=>r.status===405&&r.h.allow==='POST'&&!Object.keys(r.h).some(k=>k.startsWith('access-control')))
     &&mh.closed&&/^HTTP\/1\.1 405 /.test(mh.t),[m.map(r=>[r.status,r.h]),mh]);
   const r=await call('POST',MPU,{...Or,...via('5.5.5.5')},mpBody()),f=await call('POST',P,{},mpBody({text:'from Folio’s form'}));
   await sleep(150);
   const L=lines(x.dd);
   ok('with the key the report is kept as Master Procrastinator’s, in the order id, at, done, app, then the report; answered 201 with its id, without CORS',r.status===201&&r.j?.ok&&r.j.id===L[0]?.id&&L[0].app==='mp'&&L[0].text.startsWith('CANARY')
     &&Object.keys(L[0]).join()==='id,at,done,app,kind,text,steps,email,details'&&!Object.keys(r.h).some(k=>k.startsWith('access-control'))&&!JSON.stringify(L[0]).includes('5.5.5.5'),[r.status,r.j,r.h,L[0]]);
   ok('app in a body on /api/feedback is ignored: the report is Folio’s own',f.status===201&&L.length===2&&!('app' in L[1])&&Object.keys(L[1]).join()==='id,at,done,kind,text,steps,email,details',[f.status,L[1]]);
   const e=[await call('POST',MPU,via('5.5.5.5'),mpBody({kind:'x'})),await call('POST',MPU,via('5.5.5.5'),'{nope'),await call('POST',MPU,via('5.5.5.5'),mpBody({text:'x'.repeat(70000)})),
     await call('POST',MPU,via('5.5.5.5'),mpBody({website:'filled'}))];
   ok('past the key, Folio’s own path: a bad report 400, broken JSON 400, too large 413, a bot’s answered as if kept and dropped',e.map(q=>q.status).join()==='400,400,413,201'&&e[0].j.error==='kind'&&!e[3].j.id&&lines(x.dd).length===2,e.map(q=>[q.status,q.j]));
   await x.stop();}
  {const x=await X({PANEL_KEY:PK,FEEDBACK_PROXY_KEY:KEY,RATE_MAX:'2',CLIENT_IP_HEADER:'cf-connecting-ip',TRUST_PROXY:'1'});
   const go=async(addr,h={})=>(await call('POST',MPU,{...via(addr),...h},mpBody())).status;
   for(let i=0;i<3;i++) await call('POST',MPU,via('5.5.5.9','x'.repeat(43)),mpBody());
   const a=[await go('5.5.5.9'),await go('5.5.5.5'),await go('5.5.5.5'),await go('5.5.5.5',{'cf-connecting-ip':'8.8.8.8','X-Forwarded-For':'9.9.9.9'}),await go('5.5.5.6')];
   const r=await call('POST',MPU,via('5.5.5.5'),mpBody());
   ok('each forwarded address has its own limit (429 with Retry-After); the header counts for nothing without the key, and cf-connecting-ip and X-Forwarded-For change nothing',a.join()==='201,201,201,429,201'
     &&r.status===429&&r.j?.error==='rate'&&+r.h['retry-after']>0,[a,r.status,r.h]);
   const b=[await go('2001:db8:1:2:aaaa::1'),await go('2001:db8:1:2::'),await go('2001:DB8:1:2:ffff::9'),await go('2001:db8:1:3::1'),await go('::ffff:5.5.5.7'),await go('5.5.5.7'),await go('5.5.5.7')];
   ok('an IPv6 address is counted by its /64, IPv4-in-IPv6 as IPv4',b.join()==='201,201,429,201,201,201,429',b);
   const u=[await go('junk'),await go(undefined),await go('1.2.3.4, 5.6.7.8'),await go(undefined,{'cf-connecting-ip':'8.8.4.4'}),await go(undefined,{'X-Forwarded-For':'9.9.4.4'}),await go('5.5.5.8')];
   ok('junk, two addresses and no address share one limit, whatever the other headers say',u.join()==='201,201,429,429,429,201',u);
   const fo=[];for(let i=1;i<=3;i++) fo.push((await call('POST',P,{'X-MP-Client-Address':'6.6.6.'+i,'X-MP-Proxy-Key':KEY},good)).status);
   ok('on /api/feedback the forwarded address is ignored: the socket’s own limit holds',fo.join()==='201,201,429',fo);
   await x.stop();}
  {const run=async first=>{
     const x=await X({PANEL_KEY:PK,FEEDBACK_PROXY_KEY:KEY,HOUR_MAX:'2',RATE_MAX:'50'});
     const mp=i=>call('POST',MPU,via('5.5.6.'+i),mpBody()),fo=()=>call('POST',P,{},good),out=[];
     for(let i=0;i<3;i++) out.push(await (first==='mp'?mp(i):fo()));
     out.push(await (first==='mp'?fo():mp(9)));
     await x.stop();return out;
   };
   const a=await run('mp'),b=await run('folio');
   ok('each app has its own hour: one that is full (503 busy, with Retry-After) leaves the other free',[a,b].every(o=>o.map(r=>r.status).join()==='201,201,503,201'&&o[2].j?.error==='busy'&&+o[2].h['retry-after']>0),[a.map(r=>r.status),b.map(r=>r.status)]);}
  {got.length=0;
   const x=await X({PANEL_KEY:PK,FEEDBACK_PROXY_KEY:KEY,NTFY_FIRST_LINE:'yes',LOG_CLIENTS:'1',CLIENT_IP_HEADER:'cf-connecting-ip'});
   const a=await call('POST',MPU,via('5.5.7.1'),mpBody()),b=await call('POST',MPU,via('5.5.7.1'),mpBody({kind:'idea'}));
   await sleep(200);
   const mine=got.slice();
   ok('ntfy hears of a Master Procrastinator report by its kind alone, the first line setting or not: no word of the text, the email or the details goes to it',a.status===201&&b.status===201&&mine.length===2
     &&mine.map(g=>g.h.title+'|'+g.b+'|'+g.h.tags).sort().join()==='Master Procrastinator: a problem|Open the feedback panel to read it.|bug,Master Procrastinator: an idea|Open the feedback panel to read it.|bulb'
     &&!/canary/i.test(JSON.stringify(mine)),mine);
   await call('POST',P,{'cf-connecting-ip':'5.5.7.2'},good);
   await sleep(150);
   ok('LOG_CLIENTS=1 logs the address of Folio’s reports only, never of a Master Procrastinator report; no key is in the output',x.o.t.includes(`report ${a.j.id} (problem)\n`)&&x.o.t.includes(`report ${b.j.id} (idea)\n`)
     &&/from socket 127\.0\.0\.1, counted as 5\.5\.7\.2/.test(x.o.t)&&!/5\.5\.7\.1/.test(x.o.t)&&!x.o.t.includes(KEY)&&!/canary/i.test(x.o.t),x.o.t);
   ok('the start line says the route is on, and what it does with the reports',x.o.t.includes("ntfy on; Master Procrastinator's reports on (alerts name only the kind; kept 365 days, 30 once done)\n"),x.o.t.slice(0,400));
   await x.stop();}
  {const x=await X({PANEL_KEY:PK,FEEDBACK_PROXY_KEY:KEY,MIN_SECONDS:'10'});
   const a=await call('POST',MPU,via('5.5.8.1'),mpBody({elapsed:4})),b=await call('POST',P,{},{...good,elapsed:4}),c4=await call('POST',MPU,via('5.5.8.1'),mpBody({elapsed:2}));
   await x.stop();
   const y=await X({PANEL_KEY:PK,FEEDBACK_PROXY_KEY:KEY,MIN_SECONDS:'0'});
   const d=await call('POST',MPU,via('5.5.8.1'),mpBody({elapsed:2})),e=await call('POST',P,{},{...good,elapsed:2});
   await y.stop();
   ok('a Master Procrastinator report counts as too fast under 3 seconds, whatever MIN_SECONDS says; Folio’s go by the setting',!!a.j?.id&&b.status===201&&!b.j.id&&c4.status===201&&!c4.j.id&&!d.j.id&&!!e.j?.id,[a.j,b.j,c4.j,d.j,e.j]);}
  {const x=await X({PANEL_KEY:PK,FEEDBACK_PROXY_KEY:KEY,RATE_MAX:'50'}),B={Authorization:'Bearer '+PK},same={...B,...form,'Sec-Fetch-Site':'same-origin'};
   const id=(await call('POST',MPU,via('5.5.10.1'),mpBody())).j.id,back='back='+encodeURIComponent('show=all&app=mp&per=25');
   const api=(await call('GET',PN+'/api/reports',B)).j;
   const d=await call('POST',PN+`/r/${id}/done`,same,back),u=await call('POST',PN+`/r/${id}/undone`,same,back),g=await call('POST',PN+`/r/${id}/delete`,same,back);
   const after=(await call('GET',PN+'/?app=mp&show=all',B)).t;
   ok('over HTTP: /api/reports names the app, and Done, Reopen and Delete go back to the same app’s view',api?.length===1&&api[0].app==='mp'&&[d,u,g].every(r=>r.status===303&&r.h.location==='/?show=all&app=mp&per=25')&&/No reports yet\./.test(after),[api,[d,u,g].map(r=>[r.status,r.h.location])]);
   await x.stop();}
  {const D=864e5,now=Date.parse('2026-10-12T12:00:00Z'),iso=d=>new Date(now-d*D).toISOString();
   const L=[{id:'m366',app:'mp',at:iso(366),done:null},{id:'m364',app:'mp',at:iso(364),done:null},{id:'md31',app:'mp',at:iso(40),done:iso(31)},{id:'md29',app:'mp',at:iso(40),done:iso(29)},
     {id:'f366',at:iso(366),done:null},{id:'f40',at:iso(40),done:iso(31)}],res=[];
   for(const [days,folio] of [['0',['f366','f40']],['1',[]],['9999',['f366','f40']]]) for(const done of ['9999','1']){
     const got2=S.retain(L,now,S.config({KEEP_DAYS:days,KEEP_DONE_DAYS:done})).map(r=>r.id).join(),want=['m364','md29',...folio.filter(id=>done==='9999'||id!=='f40')].join();
     if(got2!==want) res.push([days,done,got2,want]);
   }
   ok('Master Procrastinator’s reports are kept 365 days, 30 once done, whatever KEEP_DAYS and KEEP_DONE_DAYS say; Folio’s go by them',!res.length,res);}
  /* ===== the data folder's other files, and an append that fails half-way ===== */
  {const D=864e5,iso=d=>new Date(Date.now()-d*D).toISOString();
   const cut=(id,at,app=true)=>`{"id":"${id}","at":"${at}","done":null,`+(app?'"app":"mp",':'')+'"kind":"problem","text":"cut';
   const mpOld=cut('old',iso(366)),mpNew=cut('new',iso(10)),mpNoAt='{"id":"none","app":"mp","kind":"problem","text":"cut',mpBadAt=cut('bad','no date'),
     folio=cut('folio',iso(999),false),quoting=JSON.stringify({id:'q',at:iso(999),done:null,kind:'idea',text:'"app":"mp","at":"2000-01-01"'}).slice(0,-2),
     /* a Folio line cut inside a character */
     half=Buffer.concat([Buffer.from(cut('half','2020-01-01T00:00:00Z',false)+' caf'),Buffer.from([0xc3])]);
   const file=(...l)=>Buffer.concat(l.flatMap(x=>[Buffer.from(x),Buffer.from('\n')]));
   const before=file(mpOld,folio,mpNew,quoting,mpNoAt,half,mpBadAt),after=file(folio,mpNew,quoting,half);
   const d=fs.mkdtempSync(path.join(os.tmpdir(),'fbbad-')),bf=path.join(d,'reports.bad.jsonl'),st=new S.Store(d);
   const none=st.trimBad();
   fs.writeFileSync(bf,before);
   const gone=st.trimBad(),left=fs.readFileSync(bf);
   const long=new Date('2020-01-01T00:00:00Z');fs.utimesSync(bf,long,long);
   const again=st.trimBad();
   ok('a year on, an unreadable line of Master Procrastinator’s goes (at once without a readable date); younger ones and every Folio line stay byte for byte, one that quotes app mp too',
     none===0&&gone===3&&left.equals(after),[none,gone,left.toString('latin1')]);
   ok('with nothing to remove reports.bad.jsonl isn’t written',again===0&&fs.statSync(bf).mtimeMs===long.getTime()&&!fs.existsSync(bf+'.tmp'),[again,fs.statSync(bf).mtime]);
   fs.rmSync(d,{recursive:true,force:true});

   /* the service itself, at its start and at a sweep (its six-hour timer, caught here and run by hand), with the route on and off */
   const res=[];
   for(const route of [KEY,'']){
     const dd=fs.mkdtempSync(path.join(os.tmpdir(),'fbsweep-')),f=path.join(dd,'reports.jsonl'),b=path.join(dd,'reports.bad.jsonl');
     const rec=(id,x)=>JSON.stringify({id,at:iso(400),done:null,...x,kind:'idea',text:id,steps:'',email:'',details:null})+'\n';
     fs.writeFileSync(f,rec('mine',{app:'mp'})+rec('folios'));fs.writeFileSync(b,before);
     fs.writeFileSync(f+'.tmp',rec('mine',{app:'mp'}));fs.writeFileSync(b+'.tmp',before);
     let tick=null,svc=null;const real=global.setInterval,log=console.log,said=[],quiet=fn=>{console.log=(...a)=>said.push(a.join(' '));try{return fn();}finally{console.log=log;}};
     global.setInterval=fn=>{tick=fn;return {unref(){}};};
     try{svc=quiet(()=>S.start(S.config({PORT:'0',PANEL_PORT:'0',BIND_HOST:'127.0.0.1',PANEL_BIND_HOST:'127.0.0.1',DATA_DIR:dd,KEEP_DAYS:'0',FEEDBACK_PROXY_KEY:route})));}
     finally{global.setInterval=real;}
     await Promise.all([svc.pub,svc.pan].map(s=>s.listening?null:new Promise(r=>s.once('listening',r))));
     const start={bad:fs.readFileSync(b).equals(after),ids:svc.store.list.map(r=>r.id).join(),kept:lines(dd).map(r=>r.id).join(),tmp:fs.existsSync(f+'.tmp')||fs.existsSync(b+'.tmp')};
     const young=cut('young',iso(1));
     fs.appendFileSync(b,cut('later',iso(400))+'\n'+young+'\n');
     quiet(tick);
     const swept=fs.readFileSync(b).equals(Buffer.concat([after,file(young)]));
     /* a rewrite that fails is said, and nothing else happens */
     fs.appendFileSync(b,cut('stuck',iso(400))+'\n');
     const ren=fs.renameSync;let threw='';
     fs.renameSync=()=>{throw new Error('no room');};
     try{quiet(tick);}catch(e){threw=e.message;}finally{fs.renameSync=ren;}
     const failed=!threw&&said.some(l=>/reports\.bad\.jsonl couldn’t be trimmed: no room/.test(l))&&fs.readFileSync(b,'latin1').includes('"stuck"');
     /* by the route: an append cut half-way is answered 500, and the next report is there after a restart */
     let sent=null;
     if(route){
       const at='http://127.0.0.1:'+svc.pub.address().port+'/api/feedback',add=fs.appendFileSync;
       fs.appendFileSync=(to,data)=>{add(to,String(data).slice(0,100));throw new Error('no room');};
       let a;console.log=()=>{};
       try{a=await call('POST',at+'/mp',via('5.5.9.1'),mpBody());}finally{fs.appendFileSync=add;console.log=log;}
       console.log=()=>{};
       let c5;try{c5=await call('POST',at,{},{...good,text:'after the cut'});}finally{console.log=log;}
       const back=new S.Store(dd).load();
       sent={a:a.status,c:c5.status,texts:back.list.map(r=>r.text),bad:back.bad,whole:back.list.some(r=>r.id===c5.j?.id)};
     }
     for(const s of [svc.pub,svc.pan]){s.closeAllConnections();s.close();}
     res.push({start,swept,failed,sent});
     fs.rmSync(dd,{recursive:true,force:true});
   }
   ok('at the start and at each sweep, the route on or off: old unreadable lines of Master Procrastinator’s go, its reports go after a year though KEEP_DAYS is 0, and a leftover .tmp goes',
     res.every(r=>r.start.bad&&r.start.ids==='folios'&&r.start.kept==='folios'&&!r.start.tmp&&r.swept),res);
   ok('a rewrite of reports.bad.jsonl that fails is logged, and the service goes on',res.every(r=>r.failed),res);
   /* reports.jsonl itself: a sweep whose save fails, and a Delete in the panel whose save fails, are written by a later sweep */
   {const dd=fs.mkdtempSync(path.join(os.tmpdir(),'fbdirty-')),f=path.join(dd,'reports.jsonl');
     const rec=(id,age)=>({id,at:iso(age),done:null,app:'mp',kind:'idea',text:'text of '+id,steps:'',email:'',details:null});
     let tick=null,svc=null;const real=global.setInterval,log=console.log,said=[],quiet=fn=>{console.log=(...a)=>said.push(a.join(' '));try{return fn();}finally{console.log=log;}};
     global.setInterval=fn=>{tick=fn;return {unref(){}};};
     try{svc=quiet(()=>S.start(S.config({PORT:'0',PANEL_PORT:'0',BIND_HOST:'127.0.0.1',PANEL_BIND_HOST:'127.0.0.1',DATA_DIR:dd,PANEL_KEY:PK})));}
     finally{global.setInterval=real;}
     await Promise.all([svc.pub,svc.pan].map(s=>s.listening?null:new Promise(r=>s.once('listening',r))));
     const held=id=>fs.readFileSync(f,'utf8').includes('text of '+id),ren=fs.renameSync,fail=()=>{fs.renameSync=()=>{throw new Error('no room');};};
     for(const r of [rec('expired',400),rec('deleted',1),rec('young',1)]) svc.store.add(r);
     said.length=0;fail();
     try{quiet(tick);quiet(tick);}finally{fs.renameSync=ren;}
     const failing={said:said.slice(),held:held('expired'),ids:svc.store.list.map(r=>r.id).join()};
     said.length=0;quiet(tick);
     const retried={said:said.slice(),held:held('expired'),kept:lines(dd).map(r=>r.id).join()};
     const long=new Date('2020-01-01T00:00:00Z');fs.utimesSync(f,long,long);
     quiet(tick);
     const untouched=fs.statSync(f).mtimeMs===long.getTime();
     ok('a sweep that can’t save says so and reports nothing as dropped; the next one writes the expired report out of the file, and then no more',
       failing.held&&failing.ids==='deleted,young'&&failing.said.length===2&&failing.said.every(l=>l==='the reports couldn’t be saved: no room')
       &&!retried.held&&retried.kept==='deleted,young'&&!retried.said.some(l=>/couldn’t/.test(l))&&untouched,[failing,retried,untouched]);
     fail();console.log=()=>{};
     try{await call('POST','http://127.0.0.1:'+svc.pan.address().port+'/r/deleted/delete',{Authorization:'Bearer '+PK,'Sec-Fetch-Site':'same-origin'},'');}
     finally{fs.renameSync=ren;console.log=log;}
     const stayed=held('deleted');
     quiet(tick);
     ok('a report deleted in the panel while the file couldn’t be written is gone from it at the next sweep',stayed&&!held('deleted')&&held('young'),[stayed,fs.readFileSync(f,'utf8')]);
     for(const s of [svc.pub,svc.pan]){s.closeAllConnections();s.close();}
     fs.rmSync(dd,{recursive:true,force:true});}
   ok('after an append that failed half-way the next report is kept on a line of its own, and is there after a restart',res[0].sent.a===500&&res[0].sent.c===201&&res[0].sent.whole&&res[0].sent.bad===1
     &&res[0].sent.texts.join()==='folios,after the cut',res[0].sent);}
  {const d=fs.mkdtempSync(path.join(os.tmpdir(),'fbtorn-')),f=path.join(d,'reports.jsonl'),bf=path.join(d,'reports.bad.jsonl');
   const rec=id=>({id,at:'2026-10-01T00:00:00Z',done:null,kind:'idea',text:id}),line=id=>JSON.stringify(rec(id))+'\n';
   const s=new S.Store(d).load(),add=fs.appendFileSync,fails=r=>{fs.appendFileSync=(to,data)=>{add(to,data.slice(0,20));throw new Error('no room');};try{s.add(r);return false;}catch(e){return true;}finally{fs.appendFileSync=add;}};
   s.add(rec('a'));
   const t1=fails(rec('b'));s.add(rec('c'));s.add(rec('d'));
   const x=fs.readFileSync(f,'utf8'),ids=s.list.map(r=>r.id).join();
   const t2=fails(rec('e'));s.save();s.add(rec('f'));
   const y=fs.readFileSync(f,'utf8');
   ok('a failed append keeps nothing; the next append, and only that one, starts a new line, and a save leaves nothing to start after',t1&&t2&&ids==='a,c,d'
     &&x===line('a')+line('b').slice(0,20)+'\n'+line('c')+line('d')&&y===line('a')+line('c')+line('d')+line('f'),[x,y]);
   /* a copy left without the file it was to replace is kept: it's all there is */
   fs.rmSync(f);fs.writeFileSync(f+'.tmp',line('t'));new S.Store(d).load();
   const alone=fs.existsSync(f+'.tmp');
   fs.writeFileSync(f,line('a'));new S.Store(d).load();
   ok('load removes a leftover reports.jsonl.tmp once reports.jsonl was read, not before',alone&&!fs.existsSync(f+'.tmp'),[alone]);
   fs.writeFileSync(bf,'cut in the other file');fs.writeFileSync(f,line('a')+'{"cut\n');new S.Store(d).load();
   ok('a line moved to reports.bad.jsonl starts its own line there',fs.readFileSync(bf,'utf8')==='cut in the other file\n{"cut\n',fs.readFileSync(bf,'utf8'));
   fs.writeFileSync(bf+'.tmp','a copy');new S.Store(d).load();
   ok('load removes a leftover reports.bad.jsonl.tmp too, when there is nothing to trim',!fs.existsSync(bf+'.tmp')&&fs.existsSync(bf));
   fs.rmSync(d,{recursive:true,force:true});}
  await up();
  await down();nt.close();fs.rmSync(dir,{recursive:true,force:true});fs.rmSync(site,{recursive:true,force:true});
  console.log(`${pass} passed, ${fail} failed`);process.exit(fail?1:0);
})().catch(e=>{console.error('CRASH',e);process.exit(1);});
