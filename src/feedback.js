
/* ===== Stage 8 part 2: feedback =====
   "Send feedback" (the home page's pane, the shortcut sheet) and "Report this" (on Folio's error messages, and on the
   message an uncaught error in Folio's own code brings up) open one form: a kind (a problem or an idea), what happened,
   optional steps and email, and an opt-in for technical details (Folio's build, the browser, system and window, the
   last few errors). "Show what's sent" shows the report in full, exactly as it would go; documents never go with it.
   The report goes to Folio's own server (server/feedback.js, a Node service on the same origin) when the page has one;
   otherwise, or when sending fails, it is copied or downloaded. An unsent report is kept as a draft (folio:fbDraft). */
Object.assign(ICONS,{feedback:'<path d="M4.5 5.5h15v10h-8.25L7 19v-3.5H4.5z"/><path d="M8.5 9.25h7M8.5 12.25h4.5"/>'});
/* Folio's version as reports name it: each version's branch sets it before merging (roadmap.md) */
const FOLIO_BUILD='v1.8.1';

/* ===== Feedback report (pure, unit-tested) ===== */
const FB_LIM={text:5000,steps:3000,email:200,errors:5,frames:6};
const fbClip=(s,n)=>{s=String(s??'').replace(/\r\n?/g,'\n').trim();return s.length>n?s.slice(0,n-1)+'…':s;};
const fbEmailOk=s=>!s||(s.length<=FB_LIM.email&&/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s));
function fbBrowser(ua){
  ua=String(ua||'');
  for(const [re,n] of [[/Edg(?:e|A|iOS)?\/(\d+)/,'Edge'],[/OPR\/(\d+)/,'Opera'],[/SamsungBrowser\/(\d+)/,'Samsung Internet'],[/(?:Firefox|FxiOS)\/(\d+)/,'Firefox'],
    [/(?:CriOS|Chrome)\/(\d+)/,'Chrome'],[/Version\/(\d+)(?:\.\d+)*.*Safari\//,'Safari']]){
    const m=ua.match(re);
    if(m) return n+' '+m[1];
  }
  return 'unknown';
}
function fbSystem(ua){
  ua=String(ua||'');
  return /Windows/.test(ua)?'Windows':/Android/.test(ua)?'Android':/iPhone|iPad|iPod/.test(ua)?'iOS':/CrOS/.test(ua)?'ChromeOS'
    :/Mac OS X|Macintosh/.test(ua)?'macOS':/Linux|X11/.test(ua)?'Linux':'unknown';
}
/* a stack's frames (Chrome's "at ..." and Firefox's "name@url:line:col"), not its message line */
const fbFrames=st=>String(st||'').split('\n').map(l=>l.trim()).filter(l=>/^at /.test(l)||/^[^\s@]*@\S+:\d+:\d+$/.test(l)).slice(0,FB_LIM.frames).map(l=>l.slice(0,300));
/* an address becomes its last path part and line (index.html:12:34): no host, no query */
function fbUrl(u){
  const lc=(u.match(/(?::\d+){1,2}$/)||[''])[0];
  const path=u.slice(0,u.length-lc.length).replace(/[?#].*$/,'').replace(/^[a-z][a-z0-9+.-]*:\/\/[^\/]*/i,'');
  const seg=path.split('/').filter(Boolean).pop();
  return (seg&&/^[\w.-]+$/.test(seg)?seg:'page')+lc;
}
/* a file name the names list doesn't know: the words before the extension go with it ("Tax Return 2025.pdf", "scan (1).pdf"), except ordinary words that lead into it ("Could not open ...") */
const FB_FILE=/(?:(?![^\s"<>\/\\:]*\.(?:pdf|png|jpe?g|gif|webp|tiff?|bmp|svg|txt|zip|heic|heif|avif|jfif)\b)[^\s"'<>\/\\:][^\s"<>\/\\:]*\s+){0,6}[^\s"'<>\/\\:][^\s"<>\/\\:]*\.(?:pdf|png|jpe?g|gif|webp|tiff?|bmp|svg|txt|zip|heic|heif|avif|jfif)\b/gi;
const FB_LEAD=/^[("“]*(?:a|an|the|file|files|image|images|document|open|opened|opening|read|load|loaded|add|added|save|saved|from|in|on|at|to|for|with|is|not|could|couldn’t|couldn't|can’t|can't|cannot|or|and|but|called|named)$/i;
const fbFile=m=>{const w=m.split(/\s+/);let i=w.length-1;while(i>0&&!FB_LEAD.test(w[i-1])&&!/[!?]$/.test(w[i-1])) i--;return w.slice(0,i).concat('[file]').join(' ');};
/* what a report never carries: the open documents' names, file names, blob and data URLs, addresses */
function fbScrub(s,names=[],fonts=[]){
  s=String(s??'');
  for(const n of names) if(n&&String(n).length>=3) s=s.split(String(n)).join('[document]');
  /* the installed fonts' names Folio showed (Feedback.fonts), in one pass, the longest first: a name inside "[font]" is never replaced again */
  const fl=[...new Set((fonts||[]).map(x=>String(x??'')).filter(x=>x.length>=3))].sort((a,b)=>b.length-a.length);
  if(fl.length) s=s.replace(new RegExp(fl.map(x=>x.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('|'),'g'),'[font]');
  return s.replace(/\b(?:blob|data):[^\s)'"]+/gi,m=>'['+m.slice(0,m.indexOf(':')).toLowerCase()+']')
    .replace(/\b[a-z][a-z0-9+.-]*:\/\/[^\s)'"]+/gi,fbUrl)
    .replace(FB_FILE,fbFile);
}
/* is an error Folio's own: from the page's script (an error event's file), or a stack that starts there */
function fbOwn(src,frames,href){
  const base=String(href||'').split('#')[0];
  if(!base) return false;
  if(src) return String(src).split('#')[0]===base;
  return String((frames||[])[0]||'').includes(base);
}
const fbBenign=m=>/ResizeObserver loop|^Script error\.?$|RenderingCancelled|AbortError|AbortException/i.test(String(m||''));
/* the last few errors: a repeat of the last one counts up; kind 'uncaught', or 'shown' (a message Folio showed) */
function fbErrPush(list,e,max=FB_LIM.errors,names=[],fonts=[]){
  const msg=fbScrub(String(e.msg||'Unknown error').slice(0,2000),names,fonts).slice(0,500),kind=e.kind||'uncaught';
  if(fbBenign(msg)) return null;
  const last=list[list.length-1];
  if(last&&last.msg===msg&&last.kind===kind){last.n++;last.t=e.t;return last;}
  const x={msg,kind,frames:(e.frames||[]).slice(0,FB_LIM.frames),t:e.t,n:1};
  list.push(x);
  while(list.length>max) list.shift();
  return x;
}
const fbTwo=n=>String(n).padStart(2,'0');
const fbClock=t=>{const d=new Date(t);return `${fbTwo(d.getHours())}:${fbTwo(d.getMinutes())}:${fbTwo(d.getSeconds())}`;};
const fbName=t=>{const d=new Date(t);return `folio-feedback-${d.getFullYear()}-${fbTwo(d.getMonth()+1)}-${fbTwo(d.getDate())}.txt`;};
/* technical details from what the browser says (E: ua, w, h, dpr, lang, secure, where, touch, build, errors, names) */
function fbDetails(E){
  const sc=s=>fbScrub(s,E.names||[],E.fonts||[]);
  return {build:E.build,browser:fbBrowser(E.ua),system:fbSystem(E.ua),window:`${E.w}×${E.h} at ${Math.round((E.dpr||1)*100)/100}×`,
    language:E.lang||'unknown',secure:E.secure?'yes':'no',where:E.where,touch:E.touch?'yes':'no',
    errors:(E.errors||[]).map(e=>({at:fbClock(e.t),kind:e.kind,msg:sc(e.msg).slice(0,500),frames:(e.frames||[]).map(s=>sc(s).slice(0,300)),n:e.n||1}))};
}
function fbReport(f,d){
  const kind=f?.kind==='idea'?'idea':'problem';
  const r={kind,text:fbClip(f?.text,FB_LIM.text),steps:kind==='problem'?fbClip(f?.steps,FB_LIM.steps):'',email:fbClip(f?.email,FB_LIM.email)};
  if(d) r.details=d;
  return r;
}
/* the report as text: what the preview shows, and what Copy and Download give */
function fbText(r){
  const L=['Folio feedback: '+(r.kind==='idea'?'an idea':'a problem'),'',r.kind==='idea'?'The idea:':'What happened:',r.text||'(nothing written)'];
  if(r.steps) L.push('','Steps:',r.steps);
  L.push('','Email: '+(r.email||'none given'));
  const d=r.details;
  if(d){
    L.push('','Technical details:');
    for(const [k,v] of [['Folio',d.build],['Browser',d.browser],['System',d.system],['Window',d.window],['Language',d.language],['Secure context',d.secure],['Running in',d.where],['Touch',d.touch]]) if(v) L.push(k+': '+v);
    L.push('Recent errors:'+(d.errors.length?'':' none'));
    d.errors.forEach((e,i)=>{
      L.push(`${i+1}. ${e.at} ${e.kind==='shown'?'Folio showed: ':''}${e.msg}${e.n>1?` (${e.n} times)`:''}`);
      for(const s of e.frames) L.push('   '+s);
    });
  }
  return L.join('\n');
}

/* folio.config.json's feedback part (stage 8 part 3a): where reports go (a path on this server, or http(s)) and who gets them */
function fbConf(j){
  const f=j&&typeof j==='object'?j.feedback:null,u=typeof f?.url==='string'?f.url.trim():'';
  const url=u.length<=500&&/^(?:https?:\/\/[^\s/?#]+\S*|\/\S*|[\w.-][^\s:]*)$/i.test(u)?u:'';
  return {url,contact:typeof f?.contact==='string'?f.contact.trim().slice(0,80):''};
}
/* what Send posts: the report, the hidden field (empty unless a bot filled it) and the seconds the form was open */
const fbPayload=(r,hp,secs)=>({v:1,kind:r.kind,text:r.text,steps:r.steps,email:r.email,details:r.details||null,website:String(hp||''),elapsed:Math.round(secs*10)/10});
/* why a send failed, in words (r: fbSend's answer) */
function fbWhy(r){
  const s=r?.status||0;
  if(s===429) return `Too many reports from here just now. Try again in ${Math.max(1,Math.ceil((r.retry||0)/60))} min, or copy the report.`;
  if(s===413) return 'The report is too long for the feedback server. Copy it or download it instead.';
  if(s===503) return 'The feedback server is busy. Try again later, or copy the report.';
  if(s>=500) return 'The feedback server had a problem. Try again later, or copy the report.';
  if(s>=400) return 'The feedback server didn’t accept the report. Copy it or download it instead.';
  if(r?.error==='timeout') return 'The feedback server didn’t answer. Copy the report or download it instead.';
  return 'The feedback server couldn’t be reached. Copy the report or download it instead.';
}
/* seconds to wait before another send: one every gap seconds */
const fbWait=(last,now,gap=30)=>last?Math.max(0,Math.ceil(gap-(now-last)/1000)):0;

/* ===== Feedback (the form) ===== */
const FbErr={list:[],add(e){return fbErrPush(this.list,{t:Date.now(),...e},undefined,Feedback.names(),[...Feedback.fonts]);}};
async function fbCopy(t){
  try{await navigator.clipboard.writeText(t);return true;}catch(e){}
  try{
    const a=h('textarea',{style:{position:'fixed',left:'-9999px',top:'0'}});
    a.value=t;document.body.append(a);a.select();
    const ok=document.execCommand('copy');a.remove();return ok;
  }catch(e){return false;}
}
/* posts a report; resolves to {ok, status, error, retry} (retry: the server's Retry-After, in seconds) */
async function fbSend(url,body,ms=10000){
  const c=new AbortController(),t=setTimeout(()=>c.abort(),ms);
  try{
    const r=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:c.signal,credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer'});
    let j=null;
    try{j=await r.json();}catch(e){}
    return {ok:r.ok,status:r.status,error:j?.error||'',retry:+(r.headers.get('Retry-After')||0)};
  }catch(e){return {ok:false,status:0,error:e?.name==='AbortError'?'timeout':'network'};}
  finally{clearTimeout(t);}
}
/* folio.config.json beside folio.html names the feedback server; read once at load (missing or unreadable: none) */
const FbConf={url:'',contact:'',ready:null,
  load(){return this.ready||(this.ready=fetch('folio.config.json',{cache:'no-store'}).then(r=>r.ok?r.json():null).catch(()=>null).then(j=>Object.assign(this,fbConf(j))));}
};
const Feedback={
  cur:null,last:0,lastSend:0,
  env(){
    const names=this.names();
    return {ua:navigator.userAgent,w:innerWidth,h:innerHeight,dpr:devicePixelRatio||1,lang:navigator.language,secure:!!window.isSecureContext,
      where:window.claude?'a Claude artifact':location.protocol==='file:'?'a file opened directly':'a web server',
      touch:(navigator.maxTouchPoints||0)>0,build:FOLIO_BUILD+(folioCommit()?' ('+folioCommit()+')':''),errors:FbErr.list,names,fonts:[...this.fonts]};
  },
  /* every document and file name this session has seen (open, renamed, chosen in a picker or dropped), so a report can leave them all out */
  seen:new Set(),
  fonts:new Set(),/* the names of installed fonts the font dialog showed or used (FontMatch.instNames): a report leaves them out */
  names(){
    const add=n=>{if(n) this.seen.add(String(n));};
    try{add(App.docName);}catch(e){}
    try{if(Array.isArray(Docs.list)) for(const e of Docs.list) add(e?.name);}catch(e){}
    try{for(const x of App.sources?.values?.()||[]) add(x?.name);}catch(e){}
    return [...this.seen].sort((a,b)=>b.length-a.length);/* the longest first, so a name holding another is taken out whole */
  },
  /* names a document carries that this session reads without a picker (a kept document opening, the home page's list) */
  note(list){for(const n of list||[]) if(n) this.seen.add(String(n));},
  forget(){try{localStorage.removeItem('folio:fbDraft');}catch(e){}},
  /* o: {kind, shown (the message being reported)} */
  open(o={}){
    if(this.cur){this.cur.focus();return;}
    const D=Prefs.get('fbDraft',null)||{},had=!!(D.text||D.steps||D.email);
    const shown=o.shown?`Folio showed: “${fbScrub(o.shown,this.names(),[...this.fonts])}”`:'';
    const st={kind:o.kind||(D.kind==='idea'?'idea':'problem'),details:!!D.details};
    let sent=false,tm=0;
    const opened=Date.now(),srv=FbConf.url;
    const seg=h('div',{class:'seg fbk-kind',role:'radiogroup','aria-label':'Kind of report'});
    const kb=(k,label)=>h('button',{type:'button',role:'radio','data-k':k,onclick:()=>{st.kind=k;sync();save();}},label);
    seg.append(kb('problem','A problem'),kb('idea','An idea'));
    const lab=h('span',null,'What happened?');
    const ta=h('textarea',{class:'field fbk-text',rows:'5',maxlength:String(FB_LIM.text),'aria-required':'true',oninput:()=>{ta.removeAttribute('aria-invalid');save();}});
    /* an unsent draft is kept, with the message being reported put in front of it */
    ta.value=had?(shown&&!(D.text||'').includes(shown)?shown+'\n\n':'')+(D.text||''):shown?shown+'\n\nWhat I was doing: ':'';
    const steps=h('textarea',{class:'field fbk-steps',rows:'3',maxlength:String(FB_LIM.steps),oninput:()=>save()});
    steps.value=had?D.steps||'':'';
    const stepsF=h('label','fld',h('span',null,'Steps to make it happen (optional)'),steps);
    const em=h('input',{class:'field fbk-email',type:'email',maxlength:String(FB_LIM.email),autocomplete:'email',spellcheck:'false',oninput:()=>{em.removeAttribute('aria-invalid');save();}});
    em.value=had?D.email||'':'';
    const hp=h('input',{class:'fbk-hp',type:'text',name:'website',tabindex:'-1',autocomplete:'off','aria-hidden':'true'});
    const ck=h('input',{type:'checkbox',class:'fbk-det',onchange:()=>{st.details=ck.checked;if(ck.checked) show(true);sync();save();}});
    ck.checked=st.details;
    const pre=h('pre',{class:'fbk-pre',tabindex:'0','aria-label':'The report as it would be sent'});
    pre.hidden=true;
    const tog=h('button',{type:'button',class:'fbk-show','aria-expanded':'false',onclick:()=>show(pre.hidden)},'Show what’s sent');
    const msg=h('p',{class:'fbk-msg',role:'alert'});
    msg.hidden=true;
    const reset=h('button',{type:'button',class:'fbk-reset',onclick:()=>{
      ta.value=steps.value=em.value='';ck.checked=st.details=false;this.forget();back.remove();sync();ta.focus();
    }},'Start over');
    const back=h('p','fbk-back',h('span',null,'Your unsent report is back. '),reset);
    const rep=()=>fbReport({kind:st.kind,text:ta.value,steps:steps.value,email:em.value.trim()},st.details?fbDetails(this.env()):null);
    const build=()=>fbText(rep());
    const show=on=>{
      pre.hidden=!on;tog.setAttribute('aria-expanded',String(on));tog.textContent=on?'Hide what’s sent':'Show what’s sent';
      if(on) pre.textContent=build();
    };
    const sync=()=>{
      for(const b of seg.children) b.setAttribute('aria-checked',String(b.dataset.k===st.kind));
      lab.textContent=st.kind==='idea'?'What’s your idea?':'What happened?';
      stepsF.hidden=st.kind==='idea';
      if(!pre.hidden) pre.textContent=build();
    };
    const keep=()=>{
      const v={kind:st.kind,text:ta.value,steps:steps.value,email:em.value,details:st.details};
      if(v.text.trim()||v.steps.trim()||v.email.trim()) Prefs.set('fbDraft',v);else this.forget();
    };
    const save=()=>{if(!pre.hidden) pre.textContent=build();clearTimeout(tm);tm=setTimeout(keep,250);};
    const say=t=>{msg.textContent=t;msg.hidden=false;};
    const check=()=>{
      msg.hidden=true;
      if(!ta.value.trim()){ta.setAttribute('aria-invalid','true');say(st.kind==='idea'?'Write your idea first.':'Write what happened first.');ta.focus();return false;}
      if(!fbEmailOk(em.value.trim())){em.setAttribute('aria-invalid','true');say('Check the email address, or leave it empty.');em.focus();return false;}
      return true;
    };
    const body=h('div','fbk',...(had?[back]:[]),seg,h('label','fld',lab,ta),stepsF,
      h('label','fld',h('span',null,'Your email (optional, only to reply)'),em),hp,
      h('div','fbk-row',h('label','chk',ck,h('span',null,'Include technical details')),tog),
      ...(o.shown?[h('p','fbk-hint','Recommended: they include the error you just saw.')]:[]),
      pre,msg,
      h('p','fbk-priv','Your documents never leave this device. A report holds what you type, your email if you add one, and technical details only if you tick the box.'),
      h('p','fbk-note',srv?'Reports go to '+(FbConf.contact||'the feedback server this copy of Folio is set up with')+'.':'There’s no feedback server for this copy of Folio yet: copy the report or download it, then pass it on.'));
    this.cur={focus:()=>ta.focus()};
    const send={label:'Send',kind:'primary',value:'send',guard:async()=>{
      if(!check()) return false;
      const w=fbWait(this.lastSend,Date.now());
      if(w){say(`Wait ${w} s before sending another report.`);return false;}
      const btn=send._btn;btn.textContent='Sending…';
      try{
        const left=3.2-(Date.now()-opened)/1000;
        if(left>0) await new Promise(r=>setTimeout(r,left*1000));
        const r=await fbSend(srv,fbPayload(rep(),hp.value,(Date.now()-opened)/1000));
        if(r.ok){sent=true;this.lastSend=Date.now();return true;}
        say(fbWhy(r));return false;
      }finally{btn.textContent='Send';}
    }};
    Dialog.open({title:'Send feedback',body,wide:true,cls:'fbk-dlg',actions:[
      {label:'Cancel',value:null},
      {label:'Download',value:'dl',guard:async()=>{
        if(!check()) return false;
        const ok=await Save.file(new Blob([build()],{type:'text/plain'}),fbName(Date.now()));
        if(ok) sent=true;
        return ok;
      }},
      {label:'Copy report',kind:srv?'':'primary',value:'copy',guard:async()=>{
        if(!check()) return false;
        if(!await fbCopy(build())){say('The report couldn’t be copied here. Download it instead.');return false;}
        sent=true;return true;
      }},...(srv?[send]:[])],
      init:()=>{sync();ta.setSelectionRange(ta.value.length,ta.value.length);}
    }).then(v=>{
      this.cur=null;clearTimeout(tm);
      if(sent){this.forget();toast(v==='send'?'Thanks. Your report was sent.':v==='copy'?'Report copied.':'Report downloaded.');}
      else keep();
    });
  },
  /* an uncaught error: kept for the details; one from Folio's own code brings up a message (at most every 30 s) */
  caught(msg,frames,src){
    msg=String(msg||'').replace(/^Uncaught\s+/,'');
    this.names();
    const x=FbErr.add({msg,frames:frames||[]});
    if(!x||!fbOwn(src,frames,location.href)) return;
    const now=Date.now();
    if(now-this.last<30000) return;
    this.last=now;
    toast('Something went wrong in Folio.',{kind:'err',action:{label:'Report this',run:()=>this.open({kind:'problem',shown:'Something went wrong in Folio. ('+fbScrub(x.msg,this.names(),[...this.fonts]).slice(0,200)+')'})}});
  }
};
Actions.add({id:'feedback',label:'Send feedback',icon:'feedback',run:()=>Feedback.open()});
/* every error message without a button of its own offers Report this (core.js's toast asks), and is kept for the details */
Hooks.seen=list=>Feedback.note(list);
Hooks.errAction=msg=>{
  Feedback.names();/* the names as they are when the message appears (a rename later doesn't free them) */
  FbErr.add({msg:String(msg),kind:'shown'});
  return Feedback.cur?null:{label:'Report this',run:()=>Feedback.open({kind:'problem',shown:String(msg)})};
};
addEventListener('error',e=>{
  if(e.target&&e.target!==window) return;
  Feedback.caught(e.message||e.error?.message,fbFrames(e.error?.stack),e.filename);
});
addEventListener('unhandledrejection',e=>{
  const r=e.reason;
  if(fbBenign(r?.name)) return;
  Feedback.caught(r instanceof Error?`${r.name}: ${r.message}`:String(r?.message||r),fbFrames(r?.stack),'');
});
/* file names chosen in a picker, dropped or pasted: kept for the whole session (Feedback.names) */
for(const ev of ['change','drop','paste']) window.addEventListener(ev,e=>{
  try{for(const f of e.target?.files||e.dataTransfer?.files||e.clipboardData?.files||[]) if(f?.name) Feedback.seen.add(f.name);}catch(x){}
},true);
FbConf.load();
