"use strict";
/* ===== Utilities ===== */
const $=(s,r=document)=>r.querySelector(s), $$=(s,r=document)=>Array.from(r.querySelectorAll(s));
function h(tag,a,...kids){
  const el=document.createElement(tag);
  if(typeof a==='string') el.className=a;
  else if(a) for(const k in a){
    const v=a[k];
    if(v==null||v===false) continue;
    if(k==='class') el.className=v;
    else if(k==='text') el.textContent=v;
    else if(k==='html') el.innerHTML=v;
    else if(k==='style'&&typeof v==='object') Object.assign(el.style,v);
    else if(k.startsWith('on')&&typeof v==='function') el.addEventListener(k.slice(2),v);
    else el.setAttribute(k,v===true?'':v);
  }
  for(const c of kids.flat(9)) if(c!=null&&c!==false) el.append(c.nodeType?c:document.createTextNode(String(c)));
  return el;
}
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
let uidN=0;
const uid=(p='x')=>p+Date.now().toString(36).slice(-4)+(uidN++).toString(36)+Math.random().toString(36).slice(2,5);
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const debounce=(fn,ms)=>{let t;return(...a)=>{clearTimeout(t);t=setTimeout(()=>fn(...a),ms);};};
const isMac=/Mac|iPhone|iPad|iPod/.test(navigator.platform||navigator.userAgent);
const MOD=isMac?'⌘':'Ctrl+',MODK=isMac?'⌘':'Ctrl';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const zpx=v=>`calc(var(--z) * ${Math.round(v*1000)/1000}px)`;
const plural=(n,w)=>`${n} ${w}${n===1?'':'s'}`;
const baseName=n=>String(n||'').replace(/\.[^.]+$/,'');
function fmtBytes(n){if(n<1024) return n+' B';if(n<1048576) return (n/1024).toFixed(n<10240?1:0)+' KB';return (n/1048576).toFixed(1)+' MB';}
function latin1(b){let s='';for(let i=0;i<b.length;i++) s+=String.fromCharCode(b[i]);return s;}
const CANCEL={cancel:true};
const isCancel=e=>e===CANCEL;

/* ===== Graphemes (pure, unit-tested) =====
   What the user sees as one character (a joined emoji, a flag, a keycap, a letter with its marks, a surrogate pair) is one
   cluster. Offsets stay UTF-16 everywhere: these only say where the cluster boundaries are. Results are read-only. */
/* Text made only of these is one cluster per UTF-16 unit (no joiner, mark, regional indicator or Hangul among them): U+0000 to U+02FF
   except CR, and the punctuation WinAnsi has above that. It never reaches Intl.Segmenter. */
const GFAST=/^[\0-\x0C\x0E-\u02FF\u2013\u2014\u2018-\u201A\u201C-\u201E\u2020-\u2022\u2026\u2030\u2039\u203A\u20AC\u2122]*$/;
/* The fallback where Intl.Segmenter is missing: close, not exact (docs/notes/text-and-fonts.md lists the differences) */
function graphemesRx(s){
  return String(s??'').match(/\r\n|(?:\p{RI}\p{RI}|[^])(?:[\p{M}\p{Emoji_Modifier}\uFE00-\uFE0F\u200C\u{E0020}-\u{E007F}\u{E0100}-\u{E01EF}]|\u200D\p{Extended_Pictographic}?)*/gu)||[];
}
function graphemes(s){
  s=String(s??'');
  const g=graphemes;
  if(s===g.ls) return g.la;
  let a;
  if(GFAST.test(s)) a=Object.freeze(s.split(''));
  else{
    a=g.cache.get(s);
    if(!a){
      if(g.seg===undefined) g.seg=typeof Intl!=='undefined'&&Intl.Segmenter?new Intl.Segmenter(undefined,{granularity:'grapheme'}):false;
      a=Object.freeze(g.seg?Array.from(g.seg.segment(s),x=>x.segment):graphemesRx(s));
      if(s.length<=2000){
        if(g.cache.size>=2000||g.units>200000){g.cache.clear();g.units=0;}
        g.cache.set(s,a);g.units+=s.length;
      }
    }
  }
  g.ls=s;g.la=a;
  return a;
}
graphemes.seg=undefined;graphemes.cache=new Map();graphemes.units=0;graphemes.ls=undefined;graphemes.la=undefined;
/* Test hook: graphemes.force(true) makes the fallback run; the returned function puts the Segmenter back */
graphemes.force=function(off){
  const g=graphemes,clear=()=>{g.cache.clear();g.units=0;g.ls=undefined;g.la=undefined;};
  g.seg=off?false:undefined;clear();
  return ()=>{g.seg=undefined;clear();};
};
/* The boundary offsets [0,…,s.length] */
function graphemeBounds(s){
  const a=graphemes(s),b=[0];
  let n=0;
  for(const x of a) b.push(n+=x.length);
  return b;
}
/* The largest boundary <= i, from the window s.slice(0,i+16) only (a boundary at or below i depends on what comes before it and the next code point) */
function graphemeSnap(s,i){
  s=String(s??'');
  i=Math.min(s.length,Math.max(0,Math.trunc(i)||0));
  if(i===0||i===s.length) return i;
  const w=s.slice(0,i+16);
  if(GFAST.test(w)) return i;
  const b=graphemeBounds(w);
  let lo=0,hi=b.length-1;
  while(lo<hi){const m=(lo+hi+1)>>1;if(b[m]<=i) lo=m;else hi=m-1;}
  return b[lo];
}
/* The first n units of s, never cutting a cluster */
const graphemeClip=(s,n)=>{s=String(s??'');return s.slice(0,graphemeSnap(s,n));};
/* ===== end of graphemes ===== */

/* ===== Events, prefs, hooks ===== */
const bus={m:{},on(n,f){(this.m[n]||=[]).push(f);},emit(n,d){for(const f of this.m[n]||[]){try{f(d);}catch(e){console.error(e);}}}};
const Prefs={
  get(k,d){try{const v=localStorage.getItem('folio:'+k);return v==null?d:JSON.parse(v);}catch(e){return d;}},
  set(k,v){try{localStorage.setItem('folio:'+k,JSON.stringify(v));return true;}catch(e){return false;}}
};
const Hooks={};
const Boot=[];

/* ===== Icons ===== */
const ICONS={
  logo:'<path d="M6 2.75h8.5l4.5 4.5v14H6z"/><path d="M14.5 2.75v4.5H19"/><path class="hlp" d="M8.75 12.5h7.5"/><path d="M9.25 12.5h6.5M9.25 16.5h4.5"/>',
  open:'<path d="M3.5 6.5A1.5 1.5 0 0 1 5 5h4.2l2 2.2H19a1.5 1.5 0 0 1 1.5 1.5v8.8A1.5 1.5 0 0 1 19 19H5a1.5 1.5 0 0 1-1.5-1.5z"/>',
  save:'<path d="M12 4v10.5M7.5 10l4.5 4.5 4.5-4.5M5 19.5h14"/>',
  chevL:'<path d="M14.5 6l-6 6 6 6"/>',chevR:'<path d="M9.5 6l6 6-6 6"/>',chevD:'<path d="M6 9.5l6 6 6-6"/>',
  plus:'<path d="M12 5v14M5 12h14"/>',minus:'<path d="M5 12h14"/>',
  fitW:'<path d="M4 5v14M20 5v14M7.5 12h9M10 9.5 7.5 12l2.5 2.5M14 9.5l2.5 2.5-2.5 2.5"/>',
  fitP:'<path d="M4 9V5.5A1.5 1.5 0 0 1 5.5 4H9M15 4h3.5A1.5 1.5 0 0 1 20 5.5V9M20 15v3.5a1.5 1.5 0 0 1-1.5 1.5H15M9 20H5.5A1.5 1.5 0 0 1 4 18.5V15"/>',
  actual:'<rect x="3.5" y="5" width="17" height="14" rx="1.5"/><path d="M7.5 10l1.5-1v6.5M15 10l1.5-1v6.5M12 10.5v.01M12 14.5v.01"/>',
  sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M4.6 4.6 6 6M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4"/>',
  moon:'<path d="M19.5 14.6A8 8 0 0 1 9.4 4.5a8 8 0 1 0 10.1 10.1z"/>',
  auto:'<circle cx="12" cy="12" r="8"/><path d="M12 4a8 8 0 0 1 0 16z" fill="currentColor"/>',
  sideL:'<rect x="3.5" y="4.5" width="17" height="15" rx="2"/><path d="M9.5 4.5v15"/>',
  sideR:'<rect x="3.5" y="4.5" width="17" height="15" rx="2"/><path d="M14.5 4.5v15"/>',
  x:'<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>',check:'<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  eye:'<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>',
  comment:'<path d="M4.5 5.5h15V16H10l-4.5 3.5V16h-1z"/>',
  annotate:'<path d="M4.5 5.5h15V16H10l-4.5 3.5V16h-1z"/><path d="M8 11.4c1-1.45 1.9-1.45 2.7 0s1.75 1.45 2.7 0 1.75-1.45 2.6 0"/>',
  textcur:'<path d="M4.5 6V4.5h10V6M9.5 4.5v10M7.5 14.5h4"/><path d="M14 11.5l5.5 4-2.4.6 1.5 2.9-1.5.8-1.5-2.9-2.2 1.6z"/>',
  eraser:'<path d="M9.4 19.5H20M5.1 14.9 14.7 5.3a1.7 1.7 0 0 1 2.4 0l2.2 2.2a1.7 1.7 0 0 1 0 2.4L10.4 18.8a1.7 1.7 0 0 1-1.2.5H7.4a1.7 1.7 0 0 1-1.2-.5L5.1 17.7a1.7 1.7 0 0 1 0-2.8z"/><path d="M9.5 10.5l5.3 5.3"/>',
  pen:'<path d="M4.5 19.5l.9-4.1L15.8 5a1.6 1.6 0 0 1 2.3 0l.9.9a1.6 1.6 0 0 1 0 2.3L8.6 18.6z"/><path d="M14 6.8l3.2 3.2"/>',
  sign:'<path d="M3.5 16.5c2.2-.5 3.6-7.5 5.6-7.5 1.9 0 .2 7.3 2.2 7.3 1.5 0 2-3.6 3.6-3.6 1.3 0 1 2.6 2.6 2.6.8 0 1.5-.5 3-.8"/><path d="M3.5 20.5h17"/>',
  forms:'<rect x="3.5" y="4.5" width="17" height="6" rx="1.5"/><rect x="3.5" y="14" width="5.5" height="5.5" rx="1.2"/><path d="M12 16.75h8.5"/>',
  grid:'<rect x="4" y="4" width="6.5" height="6.5" rx="1.2"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.2"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.2"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.2"/>',
  redact:'<rect x="3.5" y="9.5" width="17" height="5" rx="1" fill="currentColor"/><path d="M3.5 5.5h11M3.5 18.5h14"/>',
  export:'<path d="M12 14.5v-11M8 7.5l4-4 4 4"/><path d="M5.5 12.5v6A1.5 1.5 0 0 0 7 20h10a1.5 1.5 0 0 0 1.5-1.5v-6"/>',
  select:'<path d="M6.5 3.5v15l4-3.8 2.6 5.6 2.4-1.1-2.6-5.5h5.4z"/>',
  hand:'<path d="M8.5 12V5.75a1.25 1.25 0 0 1 2.5 0V11M11 10.5V4.25a1.25 1.25 0 0 1 2.5 0V11M13.5 10.75v-5a1.25 1.25 0 0 1 2.5 0V12M16 9.25a1.25 1.25 0 0 1 2.5 0v5.25a6 6 0 0 1-6 6h-.7a5.6 5.6 0 0 1-4.3-2l-3.1-3.8a1.4 1.4 0 0 1 2.1-1.8L8.5 15"/>',
  zoom:'<circle cx="10.5" cy="10.5" r="6.5"/><path d="M20 20l-4.8-4.8M10.5 7.75v5.5M7.75 10.5h5.5"/>',
  pages:'<rect x="7.5" y="3.5" width="12" height="14" rx="1.5"/><path d="M4.5 7v11.5a2 2 0 0 0 2 2H15"/>',
  bookmark:'<path d="M6.5 3.5h11v17l-5.5-4-5.5 4z"/>',
  info:'<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5.5M12 7.75v.01"/>',
  image:'<rect x="3.5" y="4.5" width="17" height="15" rx="2"/><circle cx="9" cy="10" r="1.8"/><path d="M20.5 15.5l-4.8-4.8-9.7 8.8"/>',
  filePlus:'<path d="M6 2.75h8.5l4.5 4.5v14H6z"/><path d="M14.5 2.75v4.5H19M12.5 11v6M9.5 14h6"/>'
};
const icon=(n,c='i')=>`<svg class="${c}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n]||''}</svg>`;

/* ===== Toasts ===== */
function toast(msg,o={}){
  if(o.kind==='err'&&!o.action&&Hooks.errAction) o={...o,action:Hooks.errAction(msg),ms:o.ms||9000};
  const t=h('div',{class:'toast'+(o.kind?' '+o.kind:''),role:o.kind==='err'?'alert':'status'},h('span',null,msg));
  let done=false;
  const close=()=>{if(done) return;done=true;t.classList.add('out');setTimeout(()=>t.remove(),200);};
  if(o.action) t.append(h('button',{type:'button',onclick:()=>{close();o.action.run();}},o.action.label));
  $('#toasts').append(t);
  setTimeout(close,o.ms||(o.kind==='err'?6500:3400));
  return close;
}

/* ===== Dialogs (no native alert/confirm/prompt); stackable ===== */
const Dialog={
  stack:[],
  open({title,body,actions=[{label:'OK',value:true,kind:'primary'}],wide=false,cls='',sticky=false,init}){
    return new Promise(resolve=>{
      /* a menu or popover left open would sit above the dialog (z-index) and share its Escape: close them first, the focus back on the menu's button */
      const mc=Menu.cur;Menu.close();
      if(mc&&mc.at instanceof Element&&mc.at.isConnected&&document.activeElement===document.body) mc.at.focus();
      /* the same for a popover that holds the focus: its anchor takes it back */
      const pa=[ToolOpts?.cur,Pop.cur].find(c=>c&&c.el.contains(document.activeElement))?.anchor;
      ToolOpts?.close();if(!Dialog.stack.length) Pop.close();
      if(pa instanceof Element&&pa.isConnected&&document.activeElement===document.body) pa.focus();
      const me={busy:false,prev:document.activeElement};
      const back=h('div','dlg-back');
      const box=h('div',{class:'dlg'+(wide?' wide':'')+(cls?' '+cls:''),role:'dialog','aria-modal':'true','aria-label':title});
      const foot=h('footer');
      let done=false;
      const val=a=>typeof a.value==='function'?a.value():a.value;
      const close=v=>{
        if(done) return;
        done=true;back.remove();document.removeEventListener('keydown',onKey,true);
        const i=Dialog.stack.indexOf(me),top=i===Dialog.stack.length-1;
        if(i>=0) Dialog.stack.splice(i,1);
        /* A dialog that closes under another (a flattening Download finishing beneath a dialog opened meanwhile) leaves the focus where it is and hands its return address to the dialog above, whose own is usually gone by now, or is the page itself (body) */
        if(top){if(me.prev?.isConnected) me.prev.focus?.();}
        else{const up=Dialog.stack[i];if(up&&(!up.prev?.isConnected||up.prev===document.body)) up.prev=me.prev;}
        resolve(v);
      };
      const run=async a=>{
        if(a._btn?.disabled||me.busy) return;
        if(a.guard){
          me.busy=true;
          let ok=false;
          try{ok=await a.guard();}finally{me.busy=false;}
          if(!ok) return;
        }
        close(val(a));
      };
      for(const a of actions){
        const b=h('button',{type:'button',class:'btn '+(a.kind||''),disabled:a.disabled||null},a.label);
        b.addEventListener('click',()=>run(a));
        a._btn=b;foot.append(b);
      }
      const onKey=e=>{
        if(Dialog.stack[Dialog.stack.length-1]!==me||Menu.cur) return;
        /* the browser's own Save page as, Open and Print stay shut while a dialog is on top; Folio's actions don't run either */
        if((e.ctrlKey||e.metaKey)&&!e.altKey&&['s','o','p','e'].includes(String(e.key).toLowerCase())) e.preventDefault();
        if(e.key==='Escape'){e.preventDefault();e.stopPropagation();if(!me.busy) close(null);}
        else if(e.key==='Enter'&&!e.isComposing&&!/TEXTAREA|BUTTON|SELECT/.test(e.target.tagName)&&!e.target.closest?.('[role="listitem"]')){
          const p=actions.find(a=>a.kind==='primary');
          if(p){e.preventDefault();run(p);}
        }else if(e.key==='Tab'){
          const f=$$('button:not(:disabled),input:not(:disabled):not([hidden]),select:not(:disabled),textarea,[tabindex="0"]',box).filter(x=>x.offsetParent!==null);
          if(!f.length) return;
          const i=f.indexOf(document.activeElement);
          if(i<0){e.preventDefault();f[e.shiftKey?f.length-1:0].focus();}/* the focus is behind the dialog */
          else if(e.shiftKey&&i<=0){e.preventDefault();f[f.length-1].focus();}
          else if(!e.shiftKey&&i===f.length-1){e.preventDefault();f[0].focus();}
        }
      };
      document.addEventListener('keydown',onKey,true);
      if(!sticky) back.addEventListener('pointerdown',e=>{if(e.target===back&&!me.busy) close(null);});
      const b=h('div','body');
      if(body!=null) b.append(typeof body==='string'?h('p',{style:{margin:0}},body):body);
      box.append(h('header',null,title),b,foot);
      back.append(box);
      document.body.append(back);
      Dialog.stack.push(me);
      init?.(box,close);
      /* the first control that can take the focus: an input inside a hidden row (Print's page range) can't, and a failed focus() would leave it on the page behind */
      const vis=x=>!x.disabled&&x.offsetParent!==null;
      ([...box.querySelectorAll('[autofocus]')].find(vis)||[...box.querySelectorAll('input:not([hidden]),select,textarea')].find(vis)||[...foot.querySelectorAll('.primary')].find(vis)||[...foot.querySelectorAll('button')].find(vis))?.focus();
    });
  },
  confirm(title,text,ok='OK',kind='primary'){return this.open({title,body:text,actions:[{label:'Cancel',value:false},{label:ok,value:true,kind}]});},
  prompt({title,label,value='',type='text',ok='OK'}){
    const inp=h('input',{class:'field',type,value,autocomplete:type==='password'?'off':null});
    return this.open({title,body:h('label','fld',h('span',null,label),inp),actions:[{label:'Cancel',value:null},{label:ok,kind:'primary',value:()=>inp.value}]});
  }
};

/* ===== Menus ===== */
const Menu={
  cur:null,
  open(at,items){
    this.close();
    const m=h('div',{class:'menu',role:'menu'});
    for(const it of items){
      if(it==='-'){m.append(h('hr'));continue;}
      const radio=it.checked!=null;
      const lead=radio?`<span class="ck">${it.checked?icon('check','i s'):''}</span>`:it.icon?icon(it.icon,'i s'):'';
      const b=h('button',{type:'button',role:radio?'menuitemradio':'menuitem','aria-checked':radio?String(!!it.checked):null,disabled:it.disabled||null,
        html:lead+`<span>${esc(it.label)}</span>`+(it.kbd?`<span class="kbd">${esc(it.kbd)}</span>`:'')});
      b.addEventListener('click',e=>{
        /* a strip menu's choice made with the keyboard keeps the focus in the strip (the closing menu would drop it to body);
           a mouse click (detail 1) leaves it as it was. The target is focused before run(), so a dialog opened by the choice gives the focus back to it */
        const keep=e.detail===0&&at instanceof Element&&!!at.closest('#strip')&&m.contains(document.activeElement);
        const back=()=>{
          const s=document.getElementById('strip'),t=at.isConnected&&!at.closest('.ovf')?at:s?.querySelector('.more');
          if(t) t.focus();
          if(s&&document.activeElement!==t){s.tabIndex=-1;s.focus();}
        };
        /* any other menu: a keyboard choice puts the focus on the anchor before run() (a dialog opened by the choice returns it there) and again after, if it fell to the page */
        const keepAt=!keep&&e.detail===0&&at instanceof Element&&m.contains(document.activeElement);
        this.close();
        if(keep) back();
        else if(keepAt&&at.isConnected) at.focus();
        it.run?.();
        if(keep){
          const ae=document.activeElement;
          if(!ae||ae===document.body||(ae.closest&&ae.closest('#strip .ovf'))) back();
        }else if(keepAt&&at.isConnected&&(!document.activeElement||document.activeElement===document.body)) at.focus();
      });
      m.append(b);
    }
    document.body.append(m);
    const mw=m.offsetWidth,mh=m.offsetHeight,vw=innerWidth,vh=innerHeight;
    let x,y;
    if(at instanceof Element){const r=at.getBoundingClientRect();x=r.left;y=r.bottom+4;if(y+mh>vh-8) y=Math.max(8,r.top-mh-4);}
    else{x=at.x;y=at.y;if(y+mh>vh-8) y=Math.max(8,vh-mh-8);}
    m.style.left=clamp(x,8,Math.max(8,vw-mw-8))+'px';
    m.style.top=y+'px';
    const onKey=e=>{
      if(e.key==='Escape'){e.preventDefault();e.stopPropagation();this.close();if(at instanceof Element) at.focus();}
      else if(e.key==='ArrowDown'||e.key==='ArrowUp'){
        e.preventDefault();
        const bs=$$('button:not(:disabled)',m),i=bs.indexOf(document.activeElement);
        bs[(i+(e.key==='ArrowDown'?1:-1)+bs.length)%bs.length]?.focus();
      }else if(e.key==='Tab'){e.preventDefault();this.close();if(at instanceof Element&&at.isConnected) at.focus();}
    };
    const onDown=e=>{if(!m.contains(e.target)&&!(at instanceof Element&&at.contains(e.target))) this.close();};
    document.addEventListener('keydown',onKey,true);
    setTimeout(()=>{if(this.cur?.m===m) document.addEventListener('pointerdown',onDown,true);},0);
    this.cur={m,at,off:()=>{document.removeEventListener('keydown',onKey,true);document.removeEventListener('pointerdown',onDown,true);}};
    (m.querySelector('[aria-checked="true"]')||m.querySelector('button:not(:disabled)'))?.focus();
  },
  close(){if(this.cur){this.cur.off();this.cur.m.remove();this.cur=null;}}
};

/* Segmented control */
function seg(opts,val,onChange){
  const g=h('div',{class:'seg',role:'radiogroup'});
  for(const [v,label] of opts){
    const b=h('button',{type:'button',role:'radio','aria-checked':String(v===val)},label);
    b.addEventListener('click',()=>{for(const x of g.children) x.setAttribute('aria-checked',String(x===b));onChange(v);});
    g.append(b);
  }
  return g;
}

/* Busy indicator */
const Busy={n:0,
  start(label){this.n++;$('#app').classList.add('busy');status(label||'');},
  end(){if(--this.n<=0){this.n=0;$('#app').classList.remove('busy');status('');}}
};
function status(t){const s=$('#status');if(s) s.textContent=t;}

/* ===== State ===== */
const CSSU=96/72, ZMIN=0.1*CSSU, ZMAX=8*CSSU;
const MOBILE=matchMedia('(pointer:coarse)').matches;
const MAXPX=MOBILE?9e6:16e6, BUDGET=MOBILE?28e6:64e6;
const App={
  sources:new Map(), pages:[], assets:new Map(),
  docName:'Untitled.pdf', primary:null,
  z:CSSU, zoomMode:'auto', cur:0,
  tool:'select', group:'view', sideTab:'pages', theme:'system',
  dirty:false, space:false
};
function markDirty(){App.dirty=true;bus.emit('dirty');}

/* ===== Page geometry =====
   Objects and layers use unrotated page units (points) with a top-left origin.
   Display rotation and crop are applied with CSS on the page frame. */
const rotOf=p=>(((p.rot0||0)+(p.rot||0))%360+360)%360;
const cropOf=p=>p.crop||{x:0,y:0,w:p.w,h:p.h};
function dispSize(p){const c=cropOf(p);return rotOf(p)%180?{w:c.h,h:c.w}:{w:c.w,h:c.h};}
function setGeom(el,p){
  const c=cropOf(p),d=dispSize(p),s=el.style;
  s.setProperty('--pw',p.w);s.setProperty('--ph',p.h);
  s.setProperty('--cx',c.x);s.setProperty('--cy',c.y);s.setProperty('--cw',c.w);s.setProperty('--ch',c.h);
  s.setProperty('--dw',d.w);s.setProperty('--dh',d.h);s.setProperty('--rot',rotOf(p)+'deg');
}
function rotVec(x,y,deg){const r=deg*Math.PI/180,c=Math.cos(r),s=Math.sin(r);return [x*c-y*s,x*s+y*c];}
function clientToNative(v,cx,cy){
  const p=v.p,c=cropOf(p),r=v.wrap.getBoundingClientRect(),z=v.zoom();
  const [ux,uy]=rotVec(cx-(r.left+r.width/2),cy-(r.top+r.height/2),-rotOf(p));
  return {x:c.x+c.w/2+ux/z,y:c.y+c.h/2+uy/z};
}
function nativeToClient(v,x,y){
  const p=v.p,c=cropOf(p),r=v.wrap.getBoundingClientRect(),z=v.zoom();
  const [rx,ry]=rotVec((x-c.x-c.w/2)*z,(y-c.y-c.h/2)*z,rotOf(p));
  return {x:r.left+r.width/2+rx,y:r.top+r.height/2+ry};
}
/* A pressed point of a page, in client coordinates as the page sits now: drags that anchor a corner where the press was use it, so the corner stays on the page when the desk scrolls mid-drag */
function pinAt(v,e){const P=clientToNative(v,e.clientX,e.clientY);return ()=>nativeToClient(v,P.x,P.y);}
/* Scrolling during a drag moves the page under a still pointer (user report: a dragged object stayed behind). This runs the drag's move again with the pointer where it last was; returns the function that stops it */
function scrollFollow(e,move){
  let last=e;
  const keep=ev=>{if(ev.pointerId===e.pointerId) last=ev;};
  const sc=()=>{const L=last;move({pointerId:L.pointerId,pointerType:L.pointerType,clientX:L.clientX,clientY:L.clientY,shiftKey:L.shiftKey,ctrlKey:L.ctrlKey,metaKey:L.metaKey,altKey:L.altKey,button:L.button,buttons:L.buttons,target:L.target,type:'pointermove',scrolled:true,preventDefault(){},stopPropagation(){}});};
  window.addEventListener('pointermove',keep,true);window.addEventListener('scroll',sc,true);
  return ()=>{window.removeEventListener('pointermove',keep,true);window.removeEventListener('scroll',sc,true);};
}
function blankPage(w,h){return {id:uid('p'),src:null,si:-1,w,h,view:[0,0,w,h],rot0:0,rot:0,crop:null,objs:[]};}
function defaultPaper(){return /^(en-US|en-CA|es-MX|fil|en-PH)/i.test(navigator.language||'')?'letter':'a4';}
const PAPER={letter:[612,792],a4:[595.28,841.89],legal:[612,1008]};

/* ===== Objects (render registry; tools arrive in stage 2) ===== */
const ObjTypes={};
function place(el,o){
  const s=el.style;
  s.left=zpx(o.x);s.top=zpx(o.y);s.width=zpx(o.w);s.height=zpx(o.h);
  s.transform=o.rot?`rotate(${o.rot}deg)`:'';
}
function syncObjs(view){
  const map=view.omap||(view.omap=new Map());
  const seen=new Set(),order=new Map(),zc=new Map();
  /* the page's one stacking order (stackZones, pdfimages.js): the DOM runs bottom to top, and the zone class gives the z-index */
  const Z=stackZones(view.p.objs||[],view.p.id,o=>imgN(view.p,o)),rank=new Map();
  for(const [zn,list] of [['z-back',Z.back],['z-in',Z.inPlace],['z-front',Z.front],['z-ann',Z.ann]]) for(const o of list){zc.set(o.id,zn);rank.set(o.id,rank.size);}
  /* an older document's in-place images have no stored content order (it matters with two or more on the page): load the page's images (once) and the screen is re-synced when they're in */
  if(view.p.src!=null&&orderUnknown(view.p.objs,view.p.id)&&!ImgModel.peek(view.p)) ImgModel.want(view.p);
  const objs=(view.p.objs||[]).filter(o=>rank.has(o.id)).sort((a,b)=>rank.get(a.id)-rank.get(b.id));
  for(const o of objs){
    const T=ObjTypes[o.type];
    if(!T) continue;
    let el=map.get(o.id);
    if(!el||el._type!==o.type){el?.remove();el=T.make(o,view);el._type=o.type;el.dataset.oid=o.id;map.set(o.id,el);}
    try{T.paint(o,el,view);}catch(e){console.warn('Folio: could not paint a '+o.type+' object',e);}/* one object's failure leaves the page's others painted */
    /* Folio's own fields and links stay in the front zone on screen (the file draws them as annotations) */
    const zn=zc.get(o.id),own=o.type==='field'||o.type==='link';
    for(const c of ['z-back','z-in','z-front','z-ann']) el.classList.toggle(c,c===(own?'z-front':zn));
    el.classList.toggle('mul',!!blendOf(o));/* multiplied: under the page's ink, or the object's own blend */
    const ly=view.layer(T.layer||'objs');
    if(!order.has(ly)) order.set(ly,[]);
    order.get(ly).push(el);
    seen.add(o.id);
  }
  for(const [id,el] of map) if(!seen.has(id)){el.remove();map.delete(id);}
  for(const [ly,els] of order) els.forEach((el,i)=>{if(ly.children[i]!==el) ly.insertBefore(el,ly.children[i]||null);});
}
