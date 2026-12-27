#!/usr/bin/env node
/* Folio and its feedback service (stage 8 parts 3a and 3b): one file, no dependencies (Node's own http, fs, zlib,
   crypto and fetch). The public port (PORT, 8080) serves Folio from SITE_DIR (folio.html at /, and a folio.config.json
   that points Folio's form here), takes reports (POST /api/feedback) and answers GET /health. With FEEDBACK_PROXY_KEY it
   also takes Master Procrastinator's reports, handed on by that app's own server (POST /api/feedback/mp). The panel's port
   (PANEL_PORT, 8081) lists the reports to search, sort, page through, mark done or delete: keep it on the LAN, behind
   PANEL_KEY; with Master Procrastinator's reports it names each report's app and shows one app's alone. Reports are kept
   one JSON line each in DATA_DIR/reports.jsonl; nothing else is written (no request logs), and addresses stay in memory,
   for the rate limits (LOG_CLIENTS=1 adds the address of each of Folio's own reports to the log, to check the proxy
   settings). Settings are environment variables (config below; docs/hosting.md
   lists them, and deploy/ has the Docker files). */
'use strict';
const http=require('http'),fs=require('fs'),path=require('path'),crypto=require('crypto'),zlib=require('zlib'),net=require('net');

const num=(v,d)=>{const n=Number(v);return v!==undefined&&v!==''&&Number.isFinite(n)?n:d;};
const yes=(v,d)=>v===undefined||v===''?d:!/^(0|no|false|off)$/i.test(String(v).trim());
/* the panel's key: none (the panel is open), the placeholder from .env.example (refused), a short one (warned about), or fine */
function keyState(k){
  k=String(k||'').trim();
  return !k?'none':k.toLowerCase()==='change-me'?'placeholder':k.length<16?'short':'ok';
}
/* TRUSTED_PROXIES: addresses and ranges (10.0.0.0/8, fc00::/7) whose word about who is really asking is believed; by default
   loopback and Docker's usual bridge range (172.16.0.0/12), where a tunnel on the same host arrives from; "none" trusts no one.
   The LAN is left out on purpose: Docker's published ports keep a LAN machine's own address, and it must not be able to claim
   another one in a header to dodge the limits. bad lists entries that weren't addresses */
const DEFAULT_PROXIES='127.0.0.0/8,::1,172.16.0.0/12';
function parseNets(s){
  const list=new net.BlockList(),bad=[];
  const txt=String(s||'').trim()||DEFAULT_PROXIES;
  if(/^none$/i.test(txt)) return {list,bad};
  for(const it of txt.split(',').map(x=>x.trim()).filter(Boolean)){
    const [a,p]=it.split('/'),fam=net.isIPv4(a)?'ipv4':net.isIPv6(a)?'ipv6':null,max=fam==='ipv4'?32:128;
    if(!fam||(p!==undefined&&!(/^\d{1,3}$/.test(p)&&+p<=max))){bad.push(it);continue;}
    if(p===undefined) list.addAddress(a,fam);else list.addSubnet(a,+p,fam);
  }
  return {list,bad};
}
const DEFAULT_NETS=parseNets('').list;
/* an address as text with IPv4-in-IPv6 (::ffff:1.2.3.4) made plain IPv4 */
function normAddr(a){
  a=String(a||'').trim().split('%')[0];
  const m=/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(a);
  return m?m[1]:a;
}
const isTrusted=(a,list)=>{a=normAddr(a);return net.isIP(a)>0&&list.check(a,net.isIPv6(a)?'ipv6':'ipv4');};
/* an address's eight IPv6 groups */
function v6groups(a){
  if(a.includes('.')){const i=a.lastIndexOf(':'),v=a.slice(i+1).split('.').map(Number);a=a.slice(0,i+1)+((v[0]<<8)|v[1]).toString(16)+':'+((v[2]<<8)|v[3]).toString(16);}
  const [h,t]=a.split('::'),H=h?h.split(':'):[],T=t?t.split(':'):[];
  return [...H,...(t===undefined?[]:Array(Math.max(0,8-H.length-T.length)).fill('0')),...T].map(x=>x.padStart(4,'0').toLowerCase());
}
/* what the rate limits count an address as: IPv4 itself, an IPv6 address by its /64 (one household or host has a whole /64) */
function limitKey(a){
  a=normAddr(a);
  return net.isIPv6(a)?v6groups(a).slice(0,4).join(':')+'::/64':a;
}
/* the client in a header's list of addresses: walking in from the right, past the proxies we trust (each one adds the address
   it saw), the first address that isn't one; an entry a client wrote itself, out at the left, only counts when all those to its right are ours */
function fromList(v,list){
  const a=String(v).split(',').map(s=>normAddr(s)).filter(s=>net.isIP(s));
  for(let i=a.length-1;i>=0;i--) if(!isTrusted(a[i],list)) return a[i];
  return a.length?a[a.length-1]:null;
}
/* FEEDBACK_PROXY_KEY: what Master Procrastinator's server proves itself with. Its route (POST /api/feedback/mp) is on only for
   a key of this shape, so an unset or empty one can never be matched */
const PROXY_KEY=/^[A-Za-z0-9_-]{32,256}$/;
/* what that server's form and server count as too fast, whatever MIN_SECONDS says here: a higher one would drop reports, without
   a word, that the sender was told had passed */
const MP_MIN_SECONDS=3;
/* how long its reports are kept, any and once done, whatever KEEP_DAYS and KEEP_DONE_DAYS say: its users are told this */
const MP_KEEP_DAYS=365,MP_KEEP_DONE_DAYS=30;
function config(env=process.env){
  const proxyKey=String(env.FEEDBACK_PROXY_KEY||''),proxyOk=PROXY_KEY.test(proxyKey);
  const topic=String(env.NTFY_TOPIC||'').trim(),nets=parseNets(env.TRUSTED_PROXIES),panelKey=String(env.PANEL_KEY||'');
  return {
    port:num(env.PORT,8080),panelPort:num(env.PANEL_PORT,8081),host:env.BIND_HOST||'0.0.0.0',panelHost:env.PANEL_BIND_HOST||'0.0.0.0',
    dataDir:env.DATA_DIR||'/app/data',siteDir:env.SITE_DIR||'',contact:String(env.CONTACT||'').trim().slice(0,80),
    origins:String(env.ALLOW_ORIGINS||'').split(',').map(s=>s.trim().replace(/\/+$/,'')).filter(Boolean),
    trustProxy:Math.max(0,Math.floor(num(env.TRUST_PROXY,0))),ipHeader:String(env.CLIENT_IP_HEADER||'').trim().toLowerCase(),
    trusted:nets.list,trustedBad:nets.bad,logClients:yes(env.LOG_CLIENTS,false),
    rateMax:num(env.RATE_MAX,5),rateMinutes:num(env.RATE_MINUTES,10),dayMax:num(env.DAY_MAX,20),hourMax:num(env.HOUR_MAX,100),
    minSeconds:num(env.MIN_SECONDS,3),maxBytes:num(env.MAX_BYTES,65536),maxReports:num(env.MAX_REPORTS,5000),
    keepDays:num(env.KEEP_DAYS,365),keepDoneDays:num(env.KEEP_DONE_DAYS,30),
    ntfyUrl:env.NTFY_URL||(topic?String(env.NTFY_SERVER||'https://ntfy.sh').trim().replace(/\/+$/,'')+'/'+encodeURIComponent(topic):''),
    ntfyToken:env.NTFY_TOKEN||'',ntfyClick:env.NTFY_CLICK||'',ntfyText:yes(env.NTFY_FIRST_LINE,true),
    panelKey,panelRefused:keyState(panelKey)==='placeholder',
    proxyKey:proxyOk?proxyKey:'',proxyKeyBad:!!proxyKey&&!proxyOk
  };
}

/* ===== The parts tests/server/test.js checks on their own ===== */
/* who's asking: the socket's address, or with TRUST_PROXY proxies in front, the address the nearest of them saw
   (X-Forwarded-For grows to the right, so entries a client sends itself come first and don't count) */
function clientAddr(remote,xff,trust){
  if(!trust) return String(remote||'');
  const hops=String(xff||'').split(',').map(s=>s.trim()).filter(Boolean);
  return hops.length>=trust?hops[hops.length-trust]:String(remote||'');
}
/* the address the rate limits go by (limitKey): the socket's, unless it's one of TRUSTED_PROXIES, and then CLIENT_IP_HEADER when
   it's set and sent (cf-connecting-ip behind Cloudflare), else clientAddr; a header from anywhere else is ignored */
function who(q,c){
  const sock=normAddr(q.socket?.remoteAddress),list=c.trusted||DEFAULT_NETS;
  if(!isTrusted(sock,list)) return limitKey(sock);
  const v=c.ipHeader?q.headers[c.ipHeader]:'';
  let a=typeof v==='string'&&v.trim()?fromList(v,list):null;
  if(!a){const x=normAddr(clientAddr(sock,q.headers['x-forwarded-for'],c.trustProxy));a=net.isIP(x)?x:sock;}
  return limitKey(a);
}
/* the panel's sign-in limit goes by the connection's own address only: nothing proxies the panel, so no header is believed there */
const sockKey=q=>limitKey(q.socket?.remoteAddress);
/* at most rateMax hits in rateMinutes and dayMax a day from one address, and hourMax an hour from everyone */
class Limiter{
  constructor(c){this.c=c;this.m=new Map();this.all=[];}
  /* what hit() would answer, without recording anything */
  blocked(key,now=Date.now()){
    const c=this.c,w=c.rateMinutes*60e3,day=864e5;
    const a=(this.m.get(key)||[]).filter(t=>now-t<day),recent=a.filter(t=>now-t<w);
    if(recent.length>=c.rateMax) return {ok:false,why:'rate',retry:Math.ceil((w-(now-recent[0]))/1000)};
    if(a.length>=c.dayMax) return {ok:false,why:'rate',retry:Math.ceil((day-(now-a[0]))/1000)};
    const all=this.all.filter(t=>now-t<36e5);
    if(all.length>=c.hourMax) return {ok:false,why:'busy',retry:Math.ceil((36e5-(now-all[0]))/1000)};
    return {ok:true};
  }
  hit(key,now=Date.now()){
    const t=this.blocked(key,now);
    if(!t.ok) return t;
    this.all=this.all.filter(x=>now-x<36e5);
    const a=(this.m.get(key)||[]).filter(x=>now-x<864e5);
    a.push(now);this.m.set(key,a);this.all.push(now);
    return {ok:true};
  }
  sweep(now=Date.now()){
    for(const [k,a] of this.m){const b=a.filter(t=>now-t<864e5);if(b.length) this.m.set(k,b);else this.m.delete(k);}
  }
}
const LIM={text:5000,steps:3000,email:200,field:200,errors:5,msg:500,frames:6,frame:300};
const str=(v,n)=>typeof v==='string'&&v.length<=n;
const EMAIL=/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
/* a report from Folio's form (fbPayload), checked and cut down to the fields it sends; drop: a bot's, answered as if kept */
function validate(b,c){
  if(!b||typeof b!=='object'||Array.isArray(b)) return {error:'not-a-report'};
  if(typeof b.website==='string'&&b.website.trim()) return {drop:'honeypot'};
  if(!(Number(b.elapsed)>=c.minSeconds)) return {drop:'too-fast'};
  const kind=b.kind==='idea'||b.kind==='problem'?b.kind:null;
  if(!kind) return {error:'kind'};
  const text=typeof b.text==='string'?b.text.trim():'';
  if(!text) return {error:'text'};
  if(text.length>LIM.text) return {error:'text-too-long'};
  const steps=kind==='problem'&&typeof b.steps==='string'?b.steps.trim():'';
  if(steps.length>LIM.steps) return {error:'steps-too-long'};
  const email=typeof b.email==='string'?b.email.trim():'';
  if(email&&(email.length>LIM.email||!EMAIL.test(email))) return {error:'email'};
  let details=null;
  if(b.details!=null){
    const d=b.details;
    if(typeof d!=='object'||Array.isArray(d)) return {error:'details'};
    details={};
    for(const k of ['build','browser','system','window','language','secure','where','touch']){
      if(d[k]==null) continue;
      if(!str(d[k],LIM.field)) return {error:'details'};
      details[k]=d[k];
    }
    const E=d.errors==null?[]:d.errors;
    if(!Array.isArray(E)||E.length>LIM.errors) return {error:'details'};
    details.errors=[];
    for(const e of E){
      const fr=e?.frames==null?[]:e.frames;
      if(!e||typeof e!=='object'||!str(e.msg,LIM.msg)||(e.at!=null&&!str(e.at,20))||!Array.isArray(fr)||fr.length>LIM.frames||!fr.every(x=>str(x,LIM.frame))) return {error:'details'};
      details.errors.push({at:e.at||'',kind:e.kind==='shown'?'shown':'uncaught',msg:e.msg,frames:fr,n:Math.max(1,Math.min(1e6,Math.floor(Number(e.n)||1)))});
    }
  }
  return {report:{kind,text,steps,email,details}};
}
/* what ntfy is told: the kind, and the first line unless NTFY_FIRST_LINE is no; never the email or the details. Of a Master
   Procrastinator report only the kind, whatever that setting says */
function notice(r,text=true){
  const idea=r.kind==='idea',mp=r.app==='mp';
  const first=(String(r.text||'').split('\n').find(l=>l.trim())||'').trim();
  return {title:(mp?'Master Procrastinator: ':'Folio: ')+(idea?'an idea':'a problem'),body:text&&!mp?(first.length>200?first.slice(0,199)+'…':first):'Open the feedback panel to read it.',tags:idea?'bulb':'bug'};
}
/* the reports to keep: done ones for keepDoneDays after they were marked done, any for keepDays; Master Procrastinator's go by
   their own two numbers (above), so they're dropped with its route off as well */
function retain(list,now,c){
  const D=864e5;
  return list.filter(r=>{
    const at=Date.parse(r.at)||0,done=r.done?Date.parse(r.done)||0:0,mp=r.app==='mp',keep=mp?MP_KEEP_DAYS:c.keepDays;
    if(keep>0&&now-at>keep*D) return false;
    if(done&&now-done>(mp?MP_KEEP_DONE_DAYS:c.keepDoneDays)*D) return false;
    return true;
  });
}
/* the report to make room for a new one when the store is full: the oldest of those marked done, or -1 */
function oldestDone(list){
  let k=-1,t=Infinity;
  list.forEach((r,i)=>{if(r.done){const a=Date.parse(r.at)||0;if(a<t){t=a;k=i;}}});
  return k;
}
/* the Access-Control-Allow-Origin for a request's origin, if it's allowed */
function cors(origin,c){
  if(!origin) return null;
  if(c.origins.includes('*')) return '*';
  const o=String(origin).replace(/\/+$/,'');
  return c.origins.includes(o)?o:null;
}
const esc=s=>String(s??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const two=n=>String(n).padStart(2,'0');
const when=iso=>{const d=new Date(iso);return isNaN(d)?'':`${d.getFullYear()}-${two(d.getMonth()+1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}`;};
/* whose a report is, as the panel names it: Master Procrastinator's say so (app: 'mp'), every other one is Folio's own */
const APPS={folio:'Folio',mp:'Master Procrastinator'};
const appOf=r=>r.app==='mp'?'mp':'folio';
/* whether the panel says whose each report is: only when one of another app is kept, or an app is chosen, so that Folio alone
   looks as it did */
const namesApps=(list,v)=>v.app!=='all'||list.some(r=>r.app==='mp');
/* a report's technical details as text, the way its app's preview shows them; app: the report's, which names the build */
function detailsText(d,app){
  const L=[],name=APPS[appOf({app})];
  for(const [k,v] of [[name,'build'],['Browser','browser'],['System','system'],['Window','window'],['Language','language'],['Secure context','secure'],['Running in','where'],['Touch','touch']]) if(d[v]) L.push(k+': '+d[v]);
  const E=d.errors||[];
  L.push('Recent errors:'+(E.length?'':' none'));
  E.forEach((e,i)=>{
    L.push(`${i+1}. ${e.at} ${e.kind==='shown'?name+' showed: ':''}${e.msg}${e.n>1?` (${e.n} times)`:''}`);
    for(const s of e.frames||[]) L.push('   '+s);
  });
  return L.join('\n');
}
const SORTS={new:'Newest first',old:'Oldest first',problems:'Problems first',ideas:'Ideas first'},PERS=[10,25,50];
/* the panel's view from its address: show (open, done, all), app (all, folio, mp), q (the search), sort, per (page size) and page */
function viewOf(sp){
  const g=k=>String(sp.get(k)||'');
  return {show:['open','done','all'].includes(g('show'))?g('show'):'open',app:Object.hasOwn(APPS,g('app'))?g('app'):'all',q:g('q').trim().slice(0,200),sort:Object.hasOwn(SORTS,g('sort'))?g('sort'):'new',
    per:PERS.includes(Number(g('per')))?Number(g('per')):10,page:Math.max(1,Math.floor(Number(g('page')))||1)};
}
/* a view's address, leaving out what's as it would be anyway */
function qs(v){
  const p=new URLSearchParams();
  if(v.show!=='open') p.set('show',v.show);
  if(v.app!=='all') p.set('app',v.app);
  if(v.q) p.set('q',v.q);
  if(v.sort!=='new') p.set('sort',v.sort);
  if(v.per!==10) p.set('per',String(v.per));
  if(v.page>1) p.set('page',String(v.page));
  const s=p.toString();
  return s?'?'+s:'';
}
/* the search's words ("quoted words" stay together), and everything about a report it looks through */
const terms=q=>[...String(q).toLowerCase().matchAll(/"([^"]*)"|(\S+)/g)].map(m=>(m[1]??m[2]).trim()).filter(Boolean);
const hay=(r,named)=>[r.kind==='idea'?'an idea':'a problem',...(named?[APPS[appOf(r)]]:[]),r.text,r.steps,r.email,r.details?detailsText(r.details,r.app):'',when(r.at),r.done?'done '+when(r.done):'',r.id].join('\n').toLowerCase();
/* the reports a view shows: filtered, searched (every word somewhere), sorted, and the page of them */
function select(list,v){
  const T=terms(v.q),named=namesApps(list,v),at=r=>Date.parse(r.at)||0,newest=(a,b)=>at(b)-at(a),first=k=>(a,b)=>(a.kind===k?0:1)-(b.kind===k?0:1)||newest(a,b);
  const rows=list.filter(r=>(v.app==='all'||appOf(r)===v.app)&&(v.show==='all'||(v.show==='done')===!!r.done)&&(!T.length||(s=>T.every(t=>s.includes(t)))(hay(r,named))));
  rows.sort(v.sort==='old'?(a,b)=>at(a)-at(b):v.sort==='problems'?first('problem'):v.sort==='ideas'?first('idea'):newest);
  const total=rows.length,pages=Math.max(1,Math.ceil(total/v.per)),page=Math.min(v.page,pages);
  return {rows:rows.slice((page-1)*v.per,page*v.per),total,pages,page,from:total?(page-1)*v.per+1:0,to:Math.min(total,page*v.per)};
}
/* the page buttons: all of them up to 7, otherwise the first, the last and the current one's neighbours, with gaps (0) */
function pageLinks(page,pages){
  if(pages<=7) return Array.from({length:pages},(_,i)=>i+1);
  const a=[...new Set([1,pages,page-1,page,page+1].filter(n=>n>=1&&n<=pages))].sort((x,y)=>x-y),out=[];
  a.forEach((n,i)=>{if(i&&n-a[i-1]>1) out.push(0);out.push(n);});
  return out;
}
/* a file in the site's folder for a path (/ is folio.html), or null: outside it, hidden (a dot name) or badly encoded */
function sitePath(dir,p){
  let s;
  try{s=decodeURIComponent(p);}catch(e){return null;}
  if(s===''||s==='/') s='/folio.html';
  if(s.includes('\0')||s.includes('\\')||/(^|\/)\./.test(s)) return null;
  const root=path.resolve(dir),f=path.resolve(root,'.'+s);
  return f.startsWith(root+path.sep)?f:null;
}
/* signed-in browsers: a sign-in is given a random token (the cookie) that the server remembers until it expires or Sign out
   revokes it; a restart forgets them all, so everyone signs in again */
class Sessions{
  constructor(days=30){this.m=new Map();this.ms=days*864e5;}
  create(now=Date.now()){const t=crypto.randomBytes(32).toString('base64url');this.m.set(t,now+this.ms);return t;}
  has(t,now=Date.now()){
    const e=this.m.get(t);
    if(e===undefined) return false;
    if(e<=now){this.m.delete(t);return false;}
    return true;
  }
  revoke(t){return this.m.delete(t);}
  sweep(now=Date.now()){for(const [t,e] of this.m) if(e<=now) this.m.delete(t);}
}
const cookieOf=h=>(/(?:^|;\s*)fbk=([^;]+)/.exec(h.cookie||'')||[])[1]?.trim()||'';
/* the panel's key itself, as a script sends it (Authorization: Bearer) */
const bearerOf=h=>(/^Bearer\s+(.+)$/i.exec(h.authorization||'')||[])[1]?.trim()||'';
/* whether a request came over HTTPS: the socket's, or a trusted proxy's X-Forwarded-Proto (the rightmost entry is the nearest proxy's) */
function isHttps(q,c){
  if(q.socket?.encrypted) return true;
  const list=c.trusted||DEFAULT_NETS,p=String(q.headers['x-forwarded-proto']||'').split(',').pop().trim().toLowerCase();
  return p==='https'&&isTrusted(q.socket?.remoteAddress,list);
}
const eq=(a,b)=>crypto.timingSafeEqual(crypto.createHash('sha256').update(String(a)).digest(),crypto.createHash('sha256').update(String(b)).digest());
function authed(h,key,sessions){
  if(!key) return true;
  const t=cookieOf(h);
  if(t&&sessions?.has(t)) return true;
  const b=bearerOf(h);
  return !!b&&eq(b,key);
}
/* a change in the panel must come from its own page: the browser says so (Sec-Fetch-Site), or its Origin is this host */
function sameSite(q){
  const s=q.headers['sec-fetch-site'];
  if(s) return s==='same-origin';
  const o=q.headers.origin;
  if(!o) return true;
  try{return new URL(o).host===q.headers.host;}catch(e){return false;}
}
const CSS=`:root{color-scheme:light dark;--ink:#1d2433;--ink-2:#4b5567;--line:#d8dde6;--bg:#f5f6f9;--card:#fff;--accent:#2457d6;--on-accent:#fff;--danger:#b3261e}
@media (prefers-color-scheme:dark){:root{--ink:#e6e9ef;--ink-2:#a8b0c0;--line:#333b4b;--bg:#13161c;--card:#1b1f28;--accent:#86a8ff;--on-accent:#10131a;--danger:#ff8a80}}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--ink);font:14px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
main{max-width:860px;margin:0 auto;padding:24px 16px 48px}
h1{font-size:20px;margin:0}
a{color:var(--accent)}
.top{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:6px}
.tabs{display:flex;gap:16px;margin:6px 0 12px}
.tabs a[aria-current]{color:var(--ink);font-weight:600;text-decoration:none}
.bar{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.bar input[type=search]{flex:1 1 240px;min-width:0}
input,select,button{font:inherit;color:var(--ink);background:var(--card);border:1px solid var(--line);border-radius:6px}
input,select{padding:5px 9px}
button{padding:4px 12px;cursor:pointer}
button:hover{border-color:var(--ink-2)}
label{color:var(--ink-2)}
.r{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:14px 16px;margin:12px 0}
.r.done{opacity:.72}
.r header{display:flex;flex-wrap:wrap;gap:4px 14px;align-items:baseline;color:var(--ink-2);font-size:12.5px}
.r header b{color:var(--ink);font-size:13.5px}
.t,.s{margin:8px 0 0;white-space:pre-wrap;overflow-wrap:anywhere}
.s{color:var(--ink-2)}
details{margin-top:8px}
summary{cursor:pointer;color:var(--ink-2)}
pre{margin:6px 0 0;padding:8px 10px;border-radius:6px;background:var(--bg);white-space:pre-wrap;overflow-wrap:anywhere;font:12px/1.5 ui-monospace,Menlo,Consolas,monospace}
.acts{display:flex;gap:8px;margin-top:10px}
form{margin:0}
.del{color:var(--danger)}
.empty{color:var(--ink-2);margin:24px 0}
.pager{display:flex;flex-wrap:wrap;gap:10px 18px;align-items:center;margin-top:18px;padding-top:12px;border-top:1px solid var(--line)}
.count{color:var(--ink-2);margin-right:auto}
.pages{display:flex;flex-wrap:wrap;gap:4px}
.pages a,.pages span{min-width:32px;padding:3px 9px;border-radius:6px;text-align:center}
.pages a{border:1px solid var(--line);text-decoration:none}
.pages span[aria-current]{background:var(--accent);color:var(--on-accent);font-weight:600}
.pages .gap{color:var(--ink-2)}
.login{max-width:380px;padding-top:14vh}
.login form{display:flex;flex-direction:column;gap:8px;margin-top:14px}
.bad{color:var(--danger)}`;
/* the app row's own rules, only on a page that has the row: an app's name stays whole, and the row wraps on a narrow window */
const APPS_CSS=`
.apps{flex-wrap:wrap;row-gap:4px}
.apps a{white-space:nowrap}`;
const head=(nonce,title,css='')=>`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${title}</title><style nonce="${nonce}">${CSS}${css}</style></head>`;
/* the panel: tabs (open, done, all) and, with another app's reports, one for each app; search and sort at the top, the reports,
   and at the bottom the page size and page buttons */
function listPage(list,v,nonce,keyed){
  const named=namesApps(list,v),mine=list.filter(r=>v.app==='all'||appOf(r)===v.app),open=mine.filter(r=>!r.done).length,done=mine.length-open;
  const s=select(list,v),cur={...v,page:s.page},back=qs(cur).slice(1),app=v.app==='all'?'':v.app;
  const tab=(k,label)=>`<a href="/${qs({...v,show:k,page:1})}"${k===v.show?' aria-current="page"':''}>${label}</a>`;
  const appTab=(k,label)=>`<a href="/${qs({...v,app:k,page:1})}"${k===v.app?' aria-current="page"':''}>${label}</a>`;
  const hid=o=>Object.entries(o).filter(([,x])=>x!==''&&x!=null).map(([k,x])=>`<input type="hidden" name="${k}" value="${esc(x)}">`).join('');
  const opts=(o,at)=>o.map(([k,l])=>`<option value="${k}"${String(k)===String(at)?' selected':''}>${l}</option>`).join('');
  const card=r=>`<article class="r${r.done?' done':''}"><header><b>${r.kind==='idea'?'An idea':'A problem'}</b>${named?`<span>${APPS[appOf(r)]}</span>`:''}<span>${esc(when(r.at))}</span>`
    +(r.email?`<a href="mailto:${esc(r.email)}">${esc(r.email)}</a>`:'<span>no email</span>')+(r.done?`<span>done ${esc(when(r.done))}</span>`:'')+'</header>'
    +`<p class="t">${esc(r.text)}</p>`+(r.steps?`<p class="s">Steps: ${esc(r.steps)}</p>`:'')
    +(r.details?`<details><summary>Technical details</summary><pre>${esc(detailsText(r.details,r.app))}</pre></details>`:'')
    +`<div class="acts"><form class="done-f" method="post" action="/r/${esc(r.id)}/${r.done?'undone':'done'}">${hid({back})}<button>${r.done?'Reopen':'Done'}</button></form>`
    +`<form class="del-f" method="post" action="/r/${esc(r.id)}/delete">${hid({back})}<button class="del">Delete</button></form></div></article>`;
  const pl=s.total>v.per?pageLinks(s.page,s.pages):[];
  const pages=pl.length?'<nav class="pages" aria-label="Pages">'+(s.page>1?`<a href="/${qs({...cur,page:s.page-1})}">‹ Previous</a>`:'')
    +pl.map(n=>n===0?'<span class="gap">…</span>':n===s.page?`<span aria-current="page">${n}</span>`:`<a href="/${qs({...cur,page:n})}">${n}</a>`).join('')
    +(s.page<s.pages?`<a href="/${qs({...cur,page:s.page+1})}">Next ›</a>`:'')+'</nav>':'';
  const none=v.q?'Nothing matches that search.':v.show==='done'?'Nothing is marked done.':v.show==='all'?'No reports yet.':'No open reports.';
  return head(nonce,'Folio feedback',named?APPS_CSS:'')+'<body><main>'
    +`<header class="top"><h1>Folio feedback</h1>${keyed?'<form method="post" action="/logout"><button>Sign out</button></form>':''}</header>`
    +`<nav class="tabs">${tab('open',`Open (${open})`)}${tab('done',`Done (${done})`)}${tab('all','All')}</nav>`
    +(named?`<nav class="tabs apps" aria-label="App">${appTab('all','All apps')}${Object.entries(APPS).map(([k,l])=>appTab(k,l)).join('')}</nav>`:'')
    +`<form class="bar" method="get" action="/" role="search">${hid({show:v.show==='open'?'':v.show,app,per:v.per===10?'':v.per})}`
    +`<input type="search" name="q" value="${esc(v.q)}" placeholder="Search everything" aria-label="Search everything">`
    +`<label>Sort <select name="sort" data-go>${opts(Object.entries(SORTS),v.sort)}</select></label><button>Search</button></form>`
    +(s.rows.length?s.rows.map(card).join(''):`<p class="empty">${none}</p>`)
    +`<footer class="pager"><form method="get" action="/">${hid({show:v.show==='open'?'':v.show,app,sort:v.sort==='new'?'':v.sort,q:v.q})}`
    +`<label>Show <select name="per" data-go>${opts(PERS.map(n=>[n,String(n)]),v.per)}</select> per page</label><noscript><button>Show</button></noscript></form>`
    +`<span class="count">${s.total?`Showing ${s.from}–${s.to} of ${s.total}`:''}</span>${pages}</footer></main>`
    +`<script nonce="${nonce}">document.addEventListener('change',e=>{if(e.target.matches('select[data-go]')) e.target.form.submit();});`
    +`document.addEventListener('submit',e=>{if(e.target.classList.contains('del-f')&&!confirm('Delete this report?')) e.preventDefault();});</script></body></html>`;
}
function loginPage(nonce,bad){
  return head(nonce,'Folio feedback')+'<body><main class="login"><h1>Folio feedback</h1>'
    +'<form method="post" action="/login"><label for="key">Access key</label><input id="key" type="password" name="key" autocomplete="current-password" autofocus required><button>Open the panel</button></form>'
    +(bad?'<p class="bad" role="alert">That key didn’t work.</p>':'')+'</main></body></html>';
}

/* ===== The service ===== */
class Store{
  constructor(dir){this.dir=dir;this.file=path.join(dir,'reports.jsonl');this.badFile=path.join(dir,'reports.bad.jsonl');this.list=[];this.bad=0;this.torn=false;this.dirty=false;}
  /* reads the reports; lines that can't be read (a write cut short by a crash is usually the last one) go to reports.bad.jsonl
     and out of reports.jsonl, so they're kept and the next save doesn't lose them; a last line missing its newline gets one.
     A .tmp left by a crash is a copy whose rename never came: it goes once the file it was to replace has been read, or it
     would keep reports for ever */
  load(){
    fs.mkdirSync(this.dir,{recursive:true});
    let s='',read=false;
    try{s=fs.readFileSync(this.file,'utf8');read=true;}catch(e){if(e.code!=='ENOENT') throw e;}
    if(read) fs.rmSync(this.file+'.tmp',{force:true});
    if(fs.existsSync(this.badFile)) fs.rmSync(this.badFile+'.tmp',{force:true});
    const bad=[];
    for(const l of s.split('\n')){
      if(!l.trim()) continue;
      try{const r=JSON.parse(l);if(r&&typeof r==='object'&&typeof r.id==='string') this.list.push(r);else bad.push(l);}catch(e){bad.push(l);}
    }
    this.bad=bad.length;
    if(bad.length){
      /* a line cut short in that file too (a full disk) must not take the next one with it */
      let cut=false;
      try{const was=fs.readFileSync(this.badFile,'latin1');cut=!!was&&!was.endsWith('\n');}catch(e){if(e.code!=='ENOENT') throw e;}
      fs.appendFileSync(this.badFile,(cut?'\n':'')+bad.map(l=>l+'\n').join(''));this.save();
    }
    else if(s&&!s.endsWith('\n')) fs.appendFileSync(this.file,'\n');
    return this;
  }
  /* after an append that failed half-way (a full disk) the next one starts its own line: a report answered as kept is kept,
     and never one line with what was cut off */
  add(r){
    try{fs.appendFileSync(this.file,(this.torn?'\n':'')+JSON.stringify(r)+'\n');}
    catch(e){this.torn=true;throw e;}
    this.torn=false;this.list.push(r);
  }
  /* dirty: the file isn't yet what the list says (a save that failed); the sweep tries again, or a report gone from the list
     (too old, or deleted in the panel) would stay on disk for good */
  save(){this.dirty=true;const t=this.file+'.tmp';fs.writeFileSync(t,this.list.map(r=>JSON.stringify(r)+'\n').join(''));fs.renameSync(t,this.file);this.torn=false;this.dirty=false;}
  /* a Master Procrastinator report is kept a year wherever it is: an unreadable line of one goes when it's older, or has no
     date to read (its record's order, id, at, done, app, puts both before anything a reporter wrote). Folio's lines stay byte
     for byte (latin1: a character for a byte), and in their texts a quote is escaped, so they never match. Written only when a
     line goes; gives how many went */
  trimBad(now=Date.now()){
    let s;
    try{s=fs.readFileSync(this.badFile,'latin1');}catch(e){if(e.code==='ENOENT') return 0;throw e;}
    const lines=s.split('\n'),keep=lines.filter(l=>!l.includes('"app":"mp"')||now-Date.parse((/"at":"([^"]*)"/.exec(l)||[])[1])<=MP_KEEP_DAYS*864e5);
    const gone=lines.length-keep.length;
    if(gone){const t=this.badFile+'.tmp';fs.writeFileSync(t,keep.join('\n'),'latin1');fs.renameSync(t,this.badFile);}
    return gone;
  }
}
const TYPES={'.html':'text/html; charset=utf-8','.json':'application/json; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8',
  '.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.ico':'image/x-icon','.txt':'text/plain; charset=utf-8','.webmanifest':'application/manifest+json'};
/* Folio's own files, from SITE_DIR: read again when they change, gzipped once, with an ETag */
class Site{
  constructor(c){this.c=c;this.dir=path.resolve(c.siteDir);this.cache=new Map();}
  file(f){
    let st;
    try{st=fs.statSync(f);}catch(e){return null;}
    if(!st.isFile()) return null;
    const k=this.cache.get(f);
    if(k&&k.m===st.mtimeMs&&k.n===st.size) return k;
    const buf=fs.readFileSync(f),type=TYPES[path.extname(f).toLowerCase()]||'application/octet-stream';
    const x={m:st.mtimeMs,n:st.size,buf,type,etag:'"'+crypto.createHash('sha1').update(buf).digest('base64url')+'"',
      gz:/^text\/|json|javascript|svg|manifest/.test(type)&&buf.length>1024?zlib.gzipSync(buf,{level:9}):null};
    this.cache.set(f,x);
    return x;
  }
  serve(q,res,p){
    const H={'X-Content-Type-Options':'nosniff','Referrer-Policy':'strict-origin-when-cross-origin','Cache-Control':'no-cache','X-Frame-Options':'DENY','Content-Security-Policy':"frame-ancestors 'none'"},bare=q.method==='HEAD';
    if(p==='/folio.config.json'){
      res.writeHead(200,{...H,'Content-Type':'application/json; charset=utf-8'});
      return res.end(bare?undefined:JSON.stringify({feedback:{url:'api/feedback',contact:this.c.contact}}));
    }
    const f=sitePath(this.dir,p),x=f&&this.file(f);
    if(!x){
      res.writeHead(404,{...H,'Content-Type':'text/plain; charset=utf-8'});
      return res.end(bare?undefined:p==='/'?'Folio isn’t here yet: put folio.html in the site folder.':'Not found.');
    }
    const h={...H,'Content-Type':x.type,ETag:x.etag,Vary:'Accept-Encoding'};
    if(q.headers['if-none-match']===x.etag){res.writeHead(304,h);return res.end();}
    const gz=!!x.gz&&/\bgzip\b/.test(q.headers['accept-encoding']||''),body=gz?x.gz:x.buf;
    res.writeHead(200,{...h,'Content-Length':body.length,...(gz?{'Content-Encoding':'gzip'}:{})});
    res.end(bare?undefined:body);
  }
}
/* a request's body as text; it always settles: too large (code 413), or the connection ended or broke first (code 400) */
function readBody(q,max){
  return new Promise((res,rej)=>{
    let n=0,over=false,done=false;
    const parts=[],fin=(f,v)=>{if(!done){done=true;f(v);}};
    q.on('data',d=>{n+=d.length;if(n>max){over=true;parts.length=0;if(n>max*16) q.destroy();}else parts.push(d);});
    q.on('end',()=>over?fin(rej,Object.assign(new Error('too large'),{code:413})):fin(res,Buffer.concat(parts).toString('utf8')));
    q.on('error',e=>fin(rej,Object.assign(e,{code:400})));
    q.on('close',()=>fin(rej,Object.assign(new Error(over?'too large':'connection closed'),{code:over?413:400})));
  });
}
async function notify(c,r){await notifyText(c,notice(r,c.ntfyText));}
async function notifyText(c,n){
  if(!c.ntfyUrl) return;
  const h={Title:n.title,Tags:n.tags};
  if(c.ntfyClick) h.Click=c.ntfyClick;
  if(c.ntfyToken) h.Authorization='Bearer '+c.ntfyToken;
  try{
    const res=await fetch(c.ntfyUrl,{method:'POST',headers:h,body:n.body,signal:AbortSignal.timeout(8000)});
    if(!res.ok) console.log('ntfy answered',res.status);
  }catch(e){console.log('ntfy failed:',e?.message||e);}
}
function publicHandler(c,store,lim,site,mpLim){
  const fullAt={refused:0,removed:0};
  let keyRefusedAt=0;
  /* ntfy hears that the store is full, at most once an hour for each kind (a report refused, the oldest done one removed) */
  const full=(kind,what)=>{
    const now=Date.now();
    if(now-fullAt[kind]<36e5) return;
    fullAt[kind]=now;
    notifyText(c,{title:'Folio: the store is full',body:what,tags:'warning'});
  };
  /* a report's body, from either route, once its sender has passed the limits: checked, kept and answered. app: whose it is (none: Folio's),
     min: the check's least seconds, from: what the log line says of the sender */
  const take=async(q,send,{app,min,from})=>{
    let body;
    try{body=JSON.parse(await readBody(q,c.maxBytes));}
    catch(e){return e.code===413?send(413,{error:'too-large'}):send(400,{error:'bad-json'});}
    const v=validate(body,{...c,minSeconds:min});
    if(v.drop){console.log('dropped a report ('+v.drop+')');return send(201,{ok:true});}
    if(v.error) return send(400,{error:v.error});
    if(store.list.length>=c.maxReports){
      const k=oldestDone(store.list);
      if(k<0){console.log('the store is full ('+c.maxReports+' reports, none done): a report was refused');full('refused','A report was refused: '+c.maxReports+' reports are kept and none is marked done. Mark some done in the panel.');return send(503,{error:'full'});}
      const [gone]=store.list.splice(k,1);
      try{store.save();}catch(e){store.list.splice(k,0,gone);console.log('the reports couldn’t be saved:',e.message);return send(500,{error:'store'});}
      console.log('the store is full ('+c.maxReports+' reports): the oldest done one,',gone.id+', was removed');
      full('removed','The store reached '+c.maxReports+' reports: the oldest done one was removed to make room.');
    }
    /* id, at, done and app come before anything a reporter wrote: a line cut short still says whose it is and how old */
    const r={id:Date.now().toString(36)+'-'+crypto.randomBytes(3).toString('hex'),at:new Date().toISOString(),done:null,...(app?{app}:{}),...v.report};
    try{store.add(r);}catch(e){console.log('a report couldn’t be kept:',e.message);return send(500,{error:'store'});}
    console.log('report',r.id,'('+r.kind+')'+from());
    notify(c,r);
    send(201,{ok:true,id:r.id});
  };
  const refused=(t,send)=>send(t.why==='busy'?503:429,{error:t.why},{'Retry-After':String(t.retry)});
  /* Master Procrastinator's reports, handed on by its own server. No browser calls this, so there are no CORS headers, and
     nothing is looked at before the method and the key: a refused request's body stays unread and its connection is closed.
     No limit on wrong keys: 32 characters can't be guessed, and a limit could be used to lock the real sender out. Only past
     the key is the sender's word on the visitor's address taken, and it is the only thing the limits go by */
  const proxied=(q,res)=>{
    const H={'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
    const send=(code,o,x={})=>{res.writeHead(code,{...H,...x});res.end(JSON.stringify(o));};
    if(q.method!=='POST') return send(405,{error:'method'},{Allow:'POST',Connection:'close'});
    const key=q.headers['x-mp-proxy-key'];
    if(typeof key!=='string'||!eq(key,c.proxyKey)){
      if(Date.now()-keyRefusedAt>=36e5){keyRefusedAt=Date.now();console.log("refused a request for Master Procrastinator's reports: no key, or a wrong one");}
      return send(403,{error:'key'},{Connection:'close'});
    }
    const a=normAddr(q.headers['x-mp-client-address']),t=mpLim.hit(net.isIP(a)?limitKey(a):'unknown');
    if(!t.ok){q.resume();return refused(t,send);}
    return take(q,send,{app:'mp',min:MP_MIN_SECONDS,from:()=>''});
  };
  return async(q,res)=>{
    const u=new URL(q.url,'http://x');
    if(u.pathname==='/api/feedback/mp'&&c.proxyKey) return proxied(q,res);
    if(u.pathname!=='/api/feedback'&&u.pathname!=='/health'){
      if(site&&(q.method==='GET'||q.method==='HEAD')) return site.serve(q,res,u.pathname);
      q.resume();res.writeHead(404,{'Content-Type':'text/plain; charset=utf-8','X-Content-Type-Options':'nosniff'});return res.end('Not found.');
    }
    const allow=cors(q.headers.origin,c);
    const H={'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
    if(allow) Object.assign(H,{'Access-Control-Allow-Origin':allow,'Access-Control-Expose-Headers':'Retry-After',Vary:'Origin'});
    const send=(code,o,x={})=>{res.writeHead(code,{...H,...x});res.end(o==null?undefined:JSON.stringify(o));};
    if(u.pathname==='/health') return send(200,{ok:true});
    if(q.method==='OPTIONS'){
      const x=allow?{'Access-Control-Allow-Methods':'POST','Access-Control-Allow-Headers':'Content-Type','Access-Control-Max-Age':'86400'}:{};
      if(allow&&q.headers['access-control-request-private-network']==='true') x['Access-Control-Allow-Private-Network']='true';
      return send(204,null,x);
    }
    if(q.method!=='POST') return send(405,{error:'method'},{Allow:'POST, OPTIONS'});
    const t=lim.hit(who(q,c));
    if(!t.ok){q.resume();return refused(t,send);}
    return take(q,send,{app:'',min:c.minSeconds,from:()=>c.logClients?' from socket '+(q.socket?.remoteAddress||'?')+', counted as '+who(q,c):''});
  };
}
function panelHandler(c,store,tries,sessions){
  return async(q,res)=>{
    const u=new URL(q.url,'http://x'),nonce=crypto.randomBytes(12).toString('base64'),html='text/html; charset=utf-8',plain='text/plain; charset=utf-8';
    const H={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'same-origin',
      'Content-Security-Policy':`default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'`};
    const end=(code,type,body,x={})=>{res.writeHead(code,{...H,'Content-Type':type,...x});res.end(body);};
    const go=(to,x={})=>end(303,plain,'',{Location:to,...x});
    const form=async()=>new URLSearchParams(await readBody(q,4096).catch(()=>''));
    if(c.panelRefused){q.resume();return end(503,plain,'The panel is off: PANEL_KEY is still the placeholder from .env.example. Set a real key (16 or more characters) in .env and restart.');}
    const secure=isHttps(q,c)?'; Secure':'';
    if(u.pathname==='/login'){
      if(!c.panelKey){q.resume();return go('/');}
      if(q.method==='POST'){
        const t=tries.hit(sockKey(q)),f=await form();
        if(!t.ok) return end(429,plain,'Too many tries. Wait a few minutes.',{'Retry-After':String(t.retry)});
        if(!eq(f.get('key')||'',c.panelKey)) return go('/login?bad=1');
        return go('/',{'Set-Cookie':`fbk=${sessions.create()}; HttpOnly; SameSite=Strict; Path=/; Max-Age=2592000${secure}`});
      }
      q.resume();
      return end(200,html,loginPage(nonce,u.searchParams.has('bad')));
    }
    const hasSession=!!c.panelKey&&!!cookieOf(q.headers)&&sessions.has(cookieOf(q.headers)),bearer=c.panelKey&&!hasSession?bearerOf(q.headers):'';
    const tooMany=t=>{q.resume();return end(429,plain,'Too many tries. Wait a few minutes.',{'Retry-After':String(t.retry)});};
    if(bearer){
      /* a locked-out address is refused before the key is compared (else the right key would be an oracle); a wrong key
         counts like a wrong key typed into the sign-in page, a right one isn't counted */
      const b=tries.blocked(sockKey(q));
      if(!b.ok) return tooMany(b);
      if(!eq(bearer,c.panelKey)){const t=tries.hit(sockKey(q));if(!t.ok) return tooMany(t);}
    }
    if(!authed(q.headers,c.panelKey,sessions)){
      q.resume();
      return q.method==='GET'&&u.pathname==='/'?go('/login'):end(401,plain,'Sign in to the panel first.');
    }
    if(q.method==='GET'&&u.pathname==='/') return end(200,html,listPage(store.list,viewOf(u.searchParams),nonce,!!c.panelKey));
    if(q.method==='GET'&&u.pathname==='/api/reports') return end(200,'application/json; charset=utf-8',JSON.stringify(store.list.slice().reverse()));
    const m=q.method==='POST'&&u.pathname.match(/^\/r\/([\w-]{1,40})\/(done|undone|delete)$/);
    if(m||(q.method==='POST'&&u.pathname==='/logout')){
      const f=await form();
      if(!sameSite(q)) return end(403,plain,'Changes have to come from the panel itself.');
      if(!m){sessions.revoke(cookieOf(q.headers));return go('/login',{'Set-Cookie':'fbk=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0'+secure});}
      const r=store.list.find(x=>x.id===m[1]);
      if(r){
        if(m[2]==='delete') store.list.splice(store.list.indexOf(r),1);
        else r.done=m[2]==='done'?new Date().toISOString():null;
        try{store.save();}catch(e){console.log('the reports couldn’t be saved:',e.message);}
      }
      return go('/'+qs(viewOf(f.has('back')?new URLSearchParams(f.get('back')):u.searchParams)));
    }
    q.resume();end(404,plain,'Not found.');
  };
}
/* a handler's surprise becomes a 500, not a crash */
const safe=f=>(q,res)=>Promise.resolve().then(()=>f(q,res)).catch(e=>{console.log('error:',e?.message||e);try{if(!res.headersSent) res.writeHead(500);res.end();}catch(x){}});
/* the first of the reports files in a folder that exists and can't be written, or null */
function unwritable(dir){
  for(const n of ['reports.jsonl','reports.bad.jsonl','reports.jsonl.tmp']){
    const f=path.join(dir,n);
    try{fs.accessSync(f,fs.constants.W_OK);}catch(e){if(e.code!=='ENOENT') return f;}
  }
  return null;
}
/* the chown that fixes an unwritable data folder, with this process's own ids where there are any */
const chownHint=()=>process.getuid?`chown -R ${process.getuid()}:${process.getgid()}`:'chown';
function start(c=config()){
  try{fs.mkdirSync(c.dataDir,{recursive:true});fs.accessSync(c.dataDir,fs.constants.W_OK);}
  catch(e){console.error(`DATA_DIR (${c.dataDir}) can’t be written by this user (${process.getuid?.()??'?'}): give the folder to that user (${chownHint()}) or mount another one.`);process.exit(1);}
  const bad=unwritable(c.dataDir);
  if(bad){console.error(`${bad} can’t be written by this user (${process.getuid?.()??'?'}): give the data folder to that user, for example ${chownHint()} on it.`);process.exit(1);}
  const store=new Store(c.dataDir).load(),sessions=new Sessions(),lim=new Limiter(c),mpLim=new Limiter(c),tries=new Limiter({...c,rateMax:10,rateMinutes:10,dayMax:200,hourMax:1000}),site=c.siteDir?new Site(c):null;
  const sweep=()=>{
    const n=store.list.length;
    store.list=retain(store.list,Date.now(),c);
    const old=n-store.list.length;
    if(old||store.dirty){
      try{store.save();if(old) console.log('dropped',old,'old report(s)');}
      catch(e){console.log('the reports couldn’t be saved:',e.message);}
    }
    try{const k=store.trimBad();if(k) console.log('dropped',k,'old unreadable line(s) from reports.bad.jsonl');}catch(e){console.log('reports.bad.jsonl couldn’t be trimmed:',e.message);}
    lim.sweep();mpLim.sweep();tries.sweep();sessions.sweep();
  };
  sweep();
  const timer=setInterval(sweep,6*36e5);
  timer.unref();
  const pub=http.createServer(safe(publicHandler(c,store,lim,site,mpLim))),pan=http.createServer(safe(panelHandler(c,store,tries,sessions)));
  for(const s of [pub,pan]){s.requestTimeout=15000;s.headersTimeout=10000;s.keepAliveTimeout=5000;}
  pub.listen(c.port,c.host);pan.listen(c.panelPort,c.panelHost);
  const where=site?(fs.existsSync(path.join(site.dir,'folio.html'))?'serving folio.html from '+site.dir:'waiting for folio.html in '+site.dir):'off';
  console.log(`Folio feedback: site ${where}; reports on port ${c.port}; the panel on ${c.panelPort} (${c.panelKey?'key set':'NO KEY: open to the whole network'}); ${store.list.length} kept`
    +(store.bad?`, ${store.bad} unreadable line(s) moved to reports.bad.jsonl`:'')+(c.ntfyUrl?'; ntfy on':'')
    +(c.proxyKey?`; Master Procrastinator's reports on (alerts name only the kind; kept ${MP_KEEP_DAYS} days, ${MP_KEEP_DONE_DAYS} once done)`:''));
  const ks=keyState(c.panelKey);
  if(ks==='placeholder') console.log('The panel is OFF: PANEL_KEY is the placeholder change-me. Set a real key and restart (Folio itself is being served).');
  else if(ks==='short') console.log('Warning: PANEL_KEY is shorter than 16 characters; a longer one is much harder to guess.');
  if(c.proxyKeyBad) console.log('FEEDBACK_PROXY_KEY is not 32 to 256 letters, digits, - or _');
  if(c.trustedBad.length) console.log('Warning: TRUSTED_PROXIES has entries that are not addresses or ranges (ignored): '+c.trustedBad.join(', '));
  const stop=()=>{clearInterval(timer);pub.close();pan.close();process.exit(0);};
  process.on('SIGTERM',stop);process.on('SIGINT',stop);
  return {pub,pan,store};
}
module.exports={config,keyState,parseNets,isTrusted,limitKey,clientAddr,who,sockKey,unwritable,Limiter,validate,notice,retain,oldestDone,cors,esc,detailsText,viewOf,qs,terms,select,pageLinks,sitePath,Sessions,isHttps,eq,authed,sameSite,listPage,loginPage,Store,Site,readBody,start};
if(require.main===module) start();
