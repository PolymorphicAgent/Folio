
/* ===== Stage 5 part 1: the look (home, color palettes, Chrome's Force Dark) =====
   The logo goes to the home page and keeps the open document: the home page lists it (home.js), and Back (or
   Escape) goes back to it where it was. Palettes recolor the interface on top of light and dark with their own
   attribute (data-palette), so data-theme keeps the values the hosting rules expect; their CSS is made here from
   PALETTES. For Chrome's "Force Dark Mode for Web Contents", head.html declares a dark theme (<meta name="color-scheme">)
   and :root's color-scheme follows the theme shown. */

/* ===== Palettes (pure, unit-tested) ===== */
const PAL_KEYS=['desk','chrome','chrome-2','chrome-3','line','line-2','ink','ink-2','ink-3','accent','accent-2','accent-soft','on-accent'];
/* The top bar and the rail can have colors of their own: inside them the usual tokens are redefined from these */
const BAR_KEYS=['bar','bar-2','bar-3','bar-line','bar-ink','bar-ink-2','bar-ink-3','bar-accent','bar-on-accent'];
const barMap=t=>({chrome:t.bar,'chrome-2':t['bar-2'],'chrome-3':t['bar-3'],line:t['bar-line'],'line-2':t['bar-line'],ink:t['bar-ink'],'ink-2':t['bar-ink-2'],'ink-3':t['bar-ink-3'],accent:t['bar-accent'],'accent-2':t['bar-accent'],'accent-soft':hexA(t['bar-accent'],0.2),'on-accent':t['bar-on-accent']});
const invHex=c=>'#'+String(c).replace('#','').match(/../g).map(x=>(255-parseInt(x,16)).toString(16).padStart(2,'0')).join('');
const hexA=(c,a)=>{const x=String(c).replace('#','');return `rgba(${parseInt(x.slice(0,2),16)},${parseInt(x.slice(2,4),16)},${parseInt(x.slice(4,6),16)},${a})`;};
const PALETTES={
  pencil:{label:'Blue pencil',base:true,/* the tokens in head.html */
    light:{desk:'#E4E7EC',chrome:'#FAFBFC','chrome-2':'#F0F2F5','chrome-3':'#E5E8ED',line:'#D9DDE3','line-2':'#C4CAD3',ink:'#1E2430','ink-2':'#566072','ink-3':'#868FA0',accent:'#2E5BD8','accent-2':'#244BB8','accent-soft':'rgba(46,91,216,.12)','on-accent':'#fff'},
    dark:{desk:'#14171C',chrome:'#1C2027','chrome-2':'#252A33','chrome-3':'#2D333D',line:'#2C323C','line-2':'#3A414D',ink:'#E7EAEF','ink-2':'#A8B0BD','ink-3':'#77808F',accent:'#7B9BFF','accent-2':'#97B0FF','accent-soft':'rgba(123,155,255,.16)','on-accent':'#0E1320'}},
  harbor:{label:'Harbor',
    light:{desk:'#DCE3F0',chrome:'#FFFFFF','chrome-2':'#F1F4FA','chrome-3':'#E3E9F4',line:'#D3DBE8','line-2':'#B9C4D6',ink:'#121A2B','ink-2':'#45536B','ink-3':'#75829A',accent:'#A15F00','accent-2':'#874F00','on-accent':'#FFFFFF','accent-soft':'rgba(161,95,0,.12)'},
    bar:{bar:'#14213D','bar-2':'#1F2F52','bar-3':'#2A3D66','bar-line':'#2A3A5E','bar-ink':'#F2F5FA','bar-ink-2':'#B7C2D9','bar-ink-3':'#8593B0','bar-accent':'#FCA311','bar-on-accent':'#1A1300'},
    dark:{desk:'#0B111E',chrome:'#121A2B','chrome-2':'#1A2438','chrome-3':'#223047',line:'#223047','line-2':'#2F3F5C',ink:'#E8EEF8','ink-2':'#A9B6CE','ink-3':'#7584A0',accent:'#FCA311','accent-2':'#FFB940','on-accent':'#1A1300','accent-soft':'rgba(252,163,17,.16)'},
    darkBar:{bar:'#070C17','bar-2':'#121A2B','bar-3':'#1A2438','bar-line':'#1A2438','bar-ink':'#E8EEF8','bar-ink-2':'#A9B6CE','bar-ink-3':'#7584A0','bar-accent':'#FCA311','bar-on-accent':'#1A1300'}},
  evergreen:{label:'Evergreen',
    light:{desk:'#D8E0CF',chrome:'#FBFAF4','chrome-2':'#F1F0E6','chrome-3':'#E5E5D6',line:'#D8D8C6','line-2':'#BDBEA6',ink:'#1B261C','ink-2':'#4A5A4B','ink-3':'#7A8A7B',accent:'#2E7D32','accent-2':'#256A29','on-accent':'#FFFFFF','accent-soft':'rgba(46,125,50,.12)'},
    bar:{bar:'#1E3A2B','bar-2':'#2A4D3A','bar-3':'#366049','bar-line':'#2E4A3A','bar-ink':'#F1F6EE','bar-ink-2':'#B9CCB9','bar-ink-3':'#8FA78F','bar-accent':'#A3E635','bar-on-accent':'#142600'},
    dark:{desk:'#0E1510',chrome:'#141E17','chrome-2':'#1C2920','chrome-3':'#243328',line:'#213026','line-2':'#2E4234',ink:'#E6EFE4','ink-2':'#A7BBA7','ink-3':'#74897A',accent:'#A3E635','accent-2':'#BEF264','on-accent':'#142600','accent-soft':'rgba(163,230,53,.16)'},
    darkBar:{bar:'#0A120C','bar-2':'#141E17','bar-3':'#1C2920','bar-line':'#1C2920','bar-ink':'#E6EFE4','bar-ink-2':'#A7BBA7','bar-ink-3':'#74897A','bar-accent':'#A3E635','bar-on-accent':'#142600'}},
  lagoon:{label:'Lagoon',
    light:{desk:'#CFE4E6',chrome:'#F7FCFC','chrome-2':'#EAF4F5','chrome-3':'#DCECEE',line:'#CFE0E2','line-2':'#B2CACD',ink:'#0E2A2F','ink-2':'#3E5D63','ink-3':'#6F8D92',accent:'#C2410C','accent-2':'#A3360A','on-accent':'#FFFFFF','accent-soft':'rgba(194,65,12,.12)'},
    bar:{bar:'#0F4C5C','bar-2':'#17606F','bar-3':'#1F7383','bar-line':'#1A5E6D','bar-ink':'#F0FAFB','bar-ink-2':'#B5D9DE','bar-ink-3':'#8BBEC5','bar-accent':'#FF8C69','bar-on-accent':'#2A0D00'},
    dark:{desk:'#071A1E',chrome:'#0C2429','chrome-2':'#123036','chrome-3':'#183C43',line:'#163940','line-2':'#214C54',ink:'#E3F4F6','ink-2':'#A1C4C9','ink-3':'#6E9298',accent:'#FF8C69','accent-2':'#FFA488','on-accent':'#2A0D00','accent-soft':'rgba(255,140,105,.16)'},
    darkBar:{bar:'#05272F','bar-2':'#0C343D','bar-3':'#12414B','bar-line':'#0F3A43','bar-ink':'#E3F4F6','bar-ink-2':'#A1C4C9','bar-ink-3':'#6E9298','bar-accent':'#FF8C69','bar-on-accent':'#2A0D00'}},
  orchid:{label:'Orchid',
    light:{desk:'#E4DDF0',chrome:'#FCFAFF','chrome-2':'#F3EFFA','chrome-3':'#E8E1F4',line:'#DDD5EA','line-2':'#C4B8D9',ink:'#22163A','ink-2':'#57487A','ink-3':'#8677A6',accent:'#B5179E','accent-2':'#960F83','on-accent':'#FFFFFF','accent-soft':'rgba(181,23,158,.12)'},
    bar:{bar:'#3C1A6E','bar-2':'#4B2585','bar-3':'#5A319B','bar-line':'#4A2780','bar-ink':'#F6F1FF','bar-ink-2':'#CDBDEB','bar-ink-3':'#A897CF','bar-accent':'#FF6FD8','bar-on-accent':'#2B0024'},
    dark:{desk:'#120A1F',chrome:'#1A1029','chrome-2':'#241836','chrome-3':'#2E2043',line:'#2B1E3F','line-2':'#3B2B54',ink:'#F1EAFB','ink-2':'#BBA9D8','ink-3':'#8775A6',accent:'#FF6FD8','accent-2':'#FF8FE1','on-accent':'#2B0024','accent-soft':'rgba(255,111,216,.16)'},
    darkBar:{bar:'#1E0B3A','bar-2':'#2A144C','bar-3':'#361D5E','bar-line':'#2E1752','bar-ink':'#F1EAFB','bar-ink-2':'#BBA9D8','bar-ink-3':'#8775A6','bar-accent':'#FF6FD8','bar-on-accent':'#2B0024'}},
  sunset:{label:'Sunset',
    light:{desk:'#F2DDCB',chrome:'#FFFBF6','chrome-2':'#FBF1E7','chrome-3':'#F3E3D4',line:'#EBD7C4','line-2':'#D9BDA3',ink:'#2E1A10','ink-2':'#6A4A38','ink-3':'#9A7864',accent:'#B4381C','accent-2':'#962E17','on-accent':'#FFFFFF','accent-soft':'rgba(180,56,28,.12)'},
    bar:{bar:'#7C2A1D','bar-2':'#93362A','bar-3':'#A84436','bar-line':'#8F3426','bar-ink':'#FFF4EC','bar-ink-2':'#F2C9B5','bar-ink-3':'#D9A48C','bar-accent':'#FFC857','bar-on-accent':'#2A1A00'},
    dark:{desk:'#1A0F0A',chrome:'#24150F','chrome-2':'#2F1D15','chrome-3':'#3A251B',line:'#36231A','line-2':'#4A3123',ink:'#FBEDE4','ink-2':'#D3B3A0','ink-3':'#A08371',accent:'#FFB347','accent-2':'#FFC46B','on-accent':'#2A1600','accent-soft':'rgba(255,179,71,.16)'},
    darkBar:{bar:'#2D0F0A','bar-2':'#3D1710','bar-3':'#4C2016','bar-line':'#3F1A12','bar-ink':'#FBEDE4','bar-ink-2':'#D3B3A0','bar-ink-3':'#A08371','bar-accent':'#FFB347','bar-on-accent':'#2A1600'}},
  library:{label:'Library',
    light:{desk:'#E2D3B6',chrome:'#FBF6EC','chrome-2':'#F3EBDB','chrome-3':'#E9DEC8',line:'#E0D3BB','line-2':'#C9B595',ink:'#2A1E14','ink-2':'#5F4B3A','ink-3':'#8E7864',accent:'#8E1B26','accent-2':'#74151F','on-accent':'#FFFFFF','accent-soft':'rgba(142,27,38,.12)'},
    bar:{bar:'#3B2A20','bar-2':'#4B372B','bar-3':'#5B4436','bar-line':'#4A3629','bar-ink':'#FBF1E4','bar-ink-2':'#D8C4AC','bar-ink-3':'#B39C82','bar-accent':'#E9B872','bar-on-accent':'#2A1A08'},
    dark:{desk:'#15100C',chrome:'#1D1611','chrome-2':'#271E17','chrome-3':'#31261D',line:'#2E241B','line-2':'#3F3226',ink:'#F3E9DC','ink-2':'#C4B19C','ink-3':'#94806C',accent:'#E9B872','accent-2':'#F0C98E','on-accent':'#2A1A08','accent-soft':'rgba(233,184,114,.16)'},
    darkBar:{bar:'#0F0B08','bar-2':'#1D1611','bar-3':'#271E17','bar-line':'#231A13','bar-ink':'#F3E9DC','bar-ink-2':'#C4B19C','bar-ink-3':'#94806C','bar-accent':'#E9B872','bar-on-accent':'#2A1A08'}},
  mono:{label:'Mono',
    light:{desk:'#D4D4D4',chrome:'#FFFFFF','chrome-2':'#F2F2F2','chrome-3':'#E6E6E6',line:'#D0D0D0','line-2':'#A8A8A8',ink:'#000000','ink-2':'#3D3D3D','ink-3':'#6E6E6E',accent:'#D00000','accent-2':'#A80000','on-accent':'#FFFFFF','accent-soft':'rgba(208,0,0,.12)'},
    bar:{bar:'#000000','bar-2':'#1C1C1C','bar-3':'#2E2E2E','bar-line':'#262626','bar-ink':'#FFFFFF','bar-ink-2':'#C8C8C8','bar-ink-3':'#9A9A9A','bar-accent':'#FF3B30','bar-on-accent':'#000000'},
    dark:{desk:'#0A0A0A',chrome:'#141414','chrome-2':'#1F1F1F','chrome-3':'#2A2A2A',line:'#262626','line-2':'#3A3A3A',ink:'#FFFFFF','ink-2':'#C4C4C4','ink-3':'#8C8C8C',accent:'#FF453A','accent-2':'#FF6961','on-accent':'#000000','accent-soft':'rgba(255,69,58,.16)'},
    darkBar:{bar:'#000000','bar-2':'#141414','bar-3':'#1F1F1F','bar-line':'#1F1F1F','bar-ink':'#FFFFFF','bar-ink-2':'#C4C4C4','bar-ink-3':'#8C8C8C','bar-accent':'#FF453A','bar-on-accent':'#000000'}}
};
/* WCAG relative luminance of #rgb or #rrggbb, and the contrast ratio of two colors */
function lumOf(c){
  let x=String(c).trim().replace('#','');
  if(x.length===3) x=[...x].map(d=>d+d).join('');
  const v=[0,2,4].map(i=>parseInt(x.slice(i,i+2),16)/255).map(u=>u<=0.03928?u/12.92:Math.pow((u+0.055)/1.055,2.4));
  return 0.2126*v[0]+0.7152*v[1]+0.0722*v[2];
}
const contrast=(a,b)=>{const p=lumOf(a),q=lumOf(b);return (Math.max(p,q)+0.05)/(Math.min(p,q)+0.05);};
/* The palettes' CSS: light tokens on :root[data-palette], dark ones wherever the dark theme applies (the system's, or
   chosen), and the home page's pane in the bars' colors */
function paletteCss(P){
  const v=(t,K)=>K.filter(n=>t[n]).map(n=>`--${n}:${t[n]}`).join(';'),BK=Object.keys(barMap({}));
  /* the active tool's chip takes the bars' accent (the inverted pair is for a browser forcing dark pages) */
  const hl=b=>b?`;--hl:${b['bar-accent']};--hl-ink:${b['bar-on-accent']};--hl-inv:${invHex(b['bar-accent'])};--hl-ink-inv:${invHex(b['bar-on-accent'])}`:'';
  let s='';
  for(const [k,p] of Object.entries(P)){
    if(p.base) continue;
    const r=`:root[data-palette="${k}"]`,dk=`@media (prefers-color-scheme:dark){${r}:not([data-theme="light"])`,bars=':is(#top,#rail,#hnav)';
    s+=`${r}{${v(p.light,PAL_KEYS)}${hl(p.bar)}}\n${dk}{${v(p.dark,PAL_KEYS)}${hl(p.darkBar)}}}\n${r}[data-theme="dark"]{${v(p.dark,PAL_KEYS)}${hl(p.darkBar)}}\n`;
    if(p.bar){
      s+=`${r} ${bars}{${v(barMap(p.bar),BK)};color:var(--ink)}\n${dk} ${bars}{${v(barMap(p.darkBar),BK)};color:var(--ink)}}\n${r}[data-theme="dark"] ${bars}{${v(barMap(p.darkBar),BK)};color:var(--ink)}\n${r} #rail .grp[aria-current="true"]{background:var(--accent-soft);color:var(--accent)}\n`;
    }
  }
  return s;
}
/* ===== end of palettes ===== */

const Palette={
  set(k){
    if(!PALETTES[k]) k='pencil';
    App.palette=k;
    const r=document.documentElement;
    if(PALETTES[k].base) r.removeAttribute('data-palette');else r.setAttribute('data-palette',k);
    Prefs.set('palette',k);
  }
};
/* The CSS goes in right away, before the first paint */
document.head.append(h('style',{id:'palettes',text:paletteCss(PALETTES)}));
Palette.set(Prefs.get('palette','pencil'));
const darkShown=()=>{const t=document.documentElement.dataset.theme;return t==='dark'||(t!=='light'&&matchMedia('(prefers-color-scheme: dark)').matches);};
/* The theme button's menu: light or dark, then the palettes, each with a swatch of its colors as they'd show now */
Theme.menu=function(btn){
  const md=darkShown()?'dark':'light';
  Menu.open(btn,[...(FD.on?[{head:'Your browser darkens pages, so Folio shows its dark theme'}]:[]),...[['system','Match system'],['light','Light'],['dark','Dark']].map(([m,l])=>({label:l,checked:App.theme===m,run:()=>this.set(m)})),'-',{head:'Colors'},
    ...Object.entries(PALETTES).map(([k,p])=>({label:p.label,checked:App.palette===k,swatch:[(md==='dark'?p.darkBar:p.bar)?.bar||p[md].chrome,p[md].accent],run:()=>Palette.set(k)}))]);
};
/* Menu items may also be a heading ({head}) or carry a swatch (two colors) */
{
  const open0=Menu.open;
  Menu.open=function(at,items){
    const r=open0.call(this,at,items.map(it=>it&&it.head?{label:it.head,disabled:true,_head:true}:it));
    const m=this.cur?.m;
    if(m){
      const bs=$$('button',m);
      items.forEach((it,i)=>{
        const b=bs[i-items.slice(0,i).filter(x=>x==='-').length];
        if(!b||!it||it==='-') return;
        if(it.head){const d=h('div',{class:'mh',role:'presentation'},it.head);b.replaceWith(d);}
        else if(it.swatch){const s=h('span','sw');s.style.background=`linear-gradient(135deg,${it.swatch[0]} 50%,${it.swatch[1]} 50%)`;b.querySelector('.ck')?.after(s);}
      });
    }
    return r;
  };
}

/* ===== Home: the logo goes to the home page, keeping the open document ===== */
const Home={
  on:false,at:null,
  /* keys that still work at home (docs.js adds its own) */
  keys:['mod+o','mod+s','mod+,','shift+?','?'],
  show(o){
    if(!App.pages.length||this.on) return;
    const d=$('#desk');
    this.at={x:d.scrollLeft,y:d.scrollTop,title:document.title};
    Mode.cur?.commit?.();
    Sel.clear();SelBar?.hide?.();CmPop?.close?.();Menu.close?.();/* nothing selected behind the home page (user report) */
    this.on=true;
    $('#app').classList.add('home');
    this.card();
    document.title='Folio';
    bus.emit('home',true);
    /* a home-page Download that flattens can end under a dialog opened meanwhile (v1.8.1): that dialog keeps the focus */
    if(!Dialog.stack.length&&!o?.keepFocus) $('#hnav .hn-back')?.focus({preventScroll:true});
  },
  hide(){
    if(!this.on) return;
    this.on=false;
    $('#app').classList.remove('home');
    const a=this.at,d=$('#desk');
    /* back where it was: right away, then again once the page views are laid out and rendering settles */
    if(a){document.title=a.title;const put=()=>{if(!this.on){d.scrollLeft=a.x;d.scrollTop=a.y;}};put();requestAnimationFrame(()=>{put();setTimeout(put,250);});}
    bus.emit('home',false);
  },
  /* home.js fills these in: the documents, the greeting and Back, Escape in the search */
  card(){},chrome(){},esc(){return false;},own(){}
};
Object.assign(ICONS,{home:'<path d="M4 11.5L12 5l8 6.5"/><path d="M6.5 10v9h11v-9"/>'});
if(!ICONS.file) ICONS.file='<path d="M7 3.5h7l4 4v13H7z"/><path d="M14 3.5v4h4"/>';
Actions.add({id:'home',label:'Home',icon:'home',run:()=>Home.on?Home.hide():Home.show()});
bus.on('doc',()=>Home.hide());
bus.on('reset',()=>{Home.on=false;$('#app').classList.remove('home');});
Boot.push(()=>{
  const b=$('#b-home');
  if(b) b.addEventListener('click',()=>Home.on?Home.hide():Home.show());
  /* at home, keys don't reach the hidden document: Escape goes back, Ctrl+O and Ctrl+S still work */
  window.addEventListener('keydown',e=>{
    if(!Home.on||Dialog.stack.length||Menu.cur) return;
    if(e.key==='Escape'){e.preventDefault();e.stopPropagation();if(!Home.esc(e)) Home.hide();return;}
    if(Home.keys.includes(comboKey(e))) return;
    Home.own(e);/* keys the tab row handles itself (docs.js) */
    e.stopPropagation();
  },true);
});

/* ===== Stage 5 part 2: browsers that force dark pages (Chrome's flag, Opera's "Force dark pages") =====
   Such a browser repaints pages itself, darkening light backgrounds and lightening dark text. Folio's light theme
   declares color-scheme: only light (on :root and in the meta tag), which blocks that in browsers that honor it. A
   browser that darkens pages anyway shows it: every element's used color scheme turns dark, so light-dark() takes its
   dark side even under only light. Then Folio shows its own dark theme, which such a browser leaves alone, and paints
   the items on its pages so their colors come out exact (the wrappers below). */
const FD={
  on:false,el:null,ready:false,
  check(){
    if(!document.body) return;
    let el=this.el;
    if(!el){el=this.el=h('div');el.style.cssText='position:fixed;left:-99px;top:0;width:1px;height:1px;pointer-events:none;color-scheme:only light;color:light-dark(rgb(1, 2, 3),rgb(4, 5, 6));background-color:Canvas';document.body.append(el);}
    const cs=getComputedStyle(el),bg=(cs.backgroundColor.match(/\d+/g)||[255,255,255]).map(Number);
    const on=cs.color==='rgb(4, 5, 6)'||(bg[0]+bg[1]+bg[2]<240*3&&bg[0]<128);
    if(on===this.on) return;
    this.on=on;
    if(this.ready){Theme.set(App.theme||'system');FDX.all();}/* before boot, boot's own Theme.set applies it */
  },
  apply(){
    const r=document.documentElement;
    if(this.on) r.setAttribute('data-theme','dark');/* the browser darkens pages whatever they declare: Folio's own dark theme */
    r.classList.toggle('fd',this.on);r.classList.toggle('fd-d',this.on);
    /* light declares only light, which blocks forced dark in browsers that honor it; dark declares dark */
    const m=$('meta[name="color-scheme"]');
    if(m) m.content=darkShown()?'dark':'only light';
  }
};
{
  const set0=Theme.set;
  Theme.set=function(m){set0.call(this,m);FD.apply();};
}
FD.check();
Boot.push(()=>{
  FD.ready=true;FD.check();
  const again=()=>FD.check();
  window.addEventListener('focus',again);document.addEventListener('visibilitychange',again);
  matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change',()=>{FD.check();FD.apply();});
});
/* Items on pages, exactly: a color the browser would change (a light fill, dark text) is painted inverted and its
   element inverted back (.fdx), and the browser leaves the inverted color alone. Its thresholds are on brightness
   0–255: it darkens fills brighter than about 205 and lightens text darker than 150. Text between 105 and 150 can't be
   kept exactly either way. */
const fdRGB=c=>{const m=String(c||'').trim().match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);if(!m) return null;let x=m[1];if(x.length===3) x=[...x].map(d=>d+d).join('');const v=[0,2,4].map(i=>parseInt(x.slice(i,i+2),16));return {v,y:(v[0]*299+v[1]*587+v[2]*114)/1000};};
const fdInv=c=>{const q=fdRGB(c);return q?'#'+q.v.map(n=>(255-n).toString(16).padStart(2,'0')).join(''):c;};
PenDot.inv=fdInv;{const ap0=FD.apply;FD.apply=function(...a){const r=ap0.apply(this,a);PenDot.paint();return r;};}/* the Pen's dot follows forced dark turning on or off */
const fdFg=c=>{const q=fdRGB(c);return !!q&&q.y<128;};
const fdBg=c=>{const q=fdRGB(c);return !!q&&q.y>150;};
const FDX={
  all(){
    for(const v of Viewer.views.values()) try{syncObjs(v);}catch(e){}
    try{HF.all();}catch(e){}
    try{WM.all();}catch(e){}
  }
};
{
  const T=ObjTypes.text,p0=T.paint;
  T.paint=function(o,el,v){
    p0.call(this,o,el,v);
    const tx=el.firstChild,c=o.color||'#000';
    if(!tx) return;
    const on=FD.on&&fdFg(c);
    tx.classList.toggle('fdx',on);
    if(on){tx.style.color=fdInv(c);if(o.bg) tx.style.background=fdInv(o.bg);}
  };
  const S=ObjTypes.shape,s0=S.paint;
  S.paint=function(o,el,v){
    s0.call(this,o,el,v);
    const on=FD.on&&!cmLook(o)&&fdBg(o.fill);/* whiteout and plain shapes; comment shapes and flat ones (sent behind) draw in SVG */
    el.classList.toggle('fdx',on);
    if(on){el.style.background=fdInv(o.fill);if(o.stroke) el.style.borderColor=fdInv(o.stroke);}
  };
  const P=ObjTypes.patch,q0=P.paint;
  P.paint=function(o,el,v){
    q0.call(this,o,el,v);
    [...el.children].forEach((i,k)=>{const c=(o.rects||[])[k]?.[4]||'#fff',on=FD.on&&fdBg(c);i.classList.toggle('fdx',on);if(on) i.style.background=fdInv(c);});
  };
  const M=ObjTypes.markup,m0=M.paint;
  /* the browser recolors SVG fills its own way, so under it a highlight's quads are boxes cut to shape (clip-path),
     whose fill it treats like any background; the SVG stays, invisible, for clicking */
  M.paint=function(o,el,v){
    m0.call(this,o,el,v);
    const c=o.color||CM_DEF.hl.color,on=FD.on&&o.kind==='hl'&&fdBg(c),svg=el.querySelector('svg');
    el.classList.toggle('fdx',on);
    let box=el.querySelector('.fd-q');
    if(!on){if(box) box.remove();if(svg) svg.style.opacity='';return;}
    if(svg) svg.style.opacity='0';
    if(!box){box=h('div','fd-q');el.prepend(box);}
    const k=[c,o.w,o.h,JSON.stringify(o.q)].join('|');
    if(box._k===k) return;
    box._k=k;box.textContent='';
    const W=o.w||1,H=o.h||1,P=(x,y)=>`${(x/W*100).toFixed(3)}% ${(y/H*100).toFixed(3)}%`;
    for(const q of o.q||[]) box.append(h('i',{style:{background:fdInv(c),clipPath:`polygon(${P(q[0],q[1])}, ${P(q[2],q[3])}, ${P(q[6],q[7])}, ${P(q[4],q[5])})`}}));
  };
  const hp=HF.paint;
  HF.paint=function(v){
    hp.call(this,v);
    const c=App.hf?.color||'#000',on=FD.on&&fdFg(c);
    for(const e of v?.layers?.hf?.children||[]){e.classList.toggle('fdx',on);if(on) e.style.color=fdInv(c);}
  };
  const ts=TextEdit.style;
  if(typeof ts==='function') TextEdit.style=function(...a){
    const r=ts.apply(this,a),S=this.on,c=S?.o?.color||'#000',on=FD.on&&fdFg(c);
    if(S?.ta){S.ta.classList.toggle('fdx',on);if(on) S.ta.style.color=fdInv(c);}
    return r;
  };
}

/* ===== Strip separators (pure, unit-tested) =====
   stripSeps(t): t lists the strip's children as 'i' (shown), 'h' (hidden in More) or 's' (a separator); the answer says for
   each whether to hide it: none first, last or doubled among the shown items.
   menuSeps(a): More's menu items with '-' wherever a group ended; no '-' first, last or doubled. */
function stripSeps(t){
  const hide=t.map(()=>false);
  let seen=false,last=-1;
  t.forEach((x,i)=>{
    if(x==='i'){seen=true;last=-1;}
    else if(x==='s'){if(!seen||last>=0) hide[i]=true;else last=i;}
  });
  if(last>=0) hide[last]=true;
  return hide;
}
function menuSeps(a){
  const out=[];
  for(const x of a){
    if(x==='-'&&(!out.length||out[out.length-1]==='-')) continue;
    out.push(x);
  }
  if(out[out.length-1]==='-') out.pop();
  return out;
}
/* ===== end of strip separators ===== */

/* ===== Stage 5 part 4: a strip too narrow for its tools: compact tools lose their labels one at a time, the Eraser's first (a pinned tool with `last:true`,
   class `last` on its button), then the others from the end, the Pen last (it and the Eraser are pinned: `pin:true` on the tool, class `pin` on its button);
   then the ones that still don't fit go in a More menu, shed from the end; pinned ones never go (a pinned tool must stay a strip item of its own, not a split's member). The strip is fitted when its own width changes
   (the window's), when it is rebuilt and when a split's main part changes member (side panels don't change its width: they sit
   beside it); the More menu keeps the groups' separators and shows a hidden split button as its members, between
   separators. More shows the highlighter when the tool in use is inside it. */
const StripFit={
  fit(){
    const back=closeStripMenu();
    const hadMore=document.activeElement===$('#strip')?.querySelector(':scope>.more');
    this.layout();
    back();
    /* a re-fit rebuilds More: the focus it had goes to the new one */
    if(hadMore&&(!document.activeElement||document.activeElement===document.body)){
      const s=$('#strip'),m=s?.querySelector(':scope>.more');
      if(m) m.focus();
      else if(s){s.tabIndex=-1;s.focus();}
    }
  },
  layout(){
    const s=$('#strip');
    if(!s) return;
    s.querySelector(':scope>.more')?.remove();
    const kids=[...s.children].filter(k=>k.matches('.tool,.split,.sep,.note'));
    for(const k of kids) k.classList.remove('ovf');
    const cmps=kids.flatMap(k=>k.matches('.tool.cmp')?[k]:k.matches('.split')?[k.querySelector('.main.cmp')].filter(Boolean):[]);
    for(const k of cmps) k.classList.remove('tc');
    if(s.scrollWidth<=s.clientWidth+1) return;
    /* first the compact tools show their icons only, one at a time from the end and the pinned Pen last, then what still
       doesn't fit goes into More */
    const lastK=cmps.filter(k=>k.matches('.last')),pinK=cmps.filter(k=>k.matches('.pin:not(.last)')),freeK=cmps.filter(k=>!k.matches('.pin'));
    for(const k of [...lastK,...freeK.reverse(),...pinK]){
      k.classList.add('tc');
      if(s.scrollWidth<=s.clientWidth+1) return;
    }
    const more=h('button',{type:'button',class:'tool more','aria-haspopup':'menu','aria-label':'More tools',title:'More tools',html:icon('more')+'<span class="lbl">More</span>'});
    s.append(more);
    const pinned=k=>k.matches('.pin');
    /* only tools, splits and notes are shed (measuring with every separator showing is the conservative case) */
    for(let i=kids.length-1;i>=0&&s.scrollWidth>s.clientWidth+1;i--) if(!pinned(kids[i])&&!kids[i].matches('.sep')) kids[i].classList.add('ovf');
    /* then separators that ended up first, last or doubled among the shown items go */
    const hid=stripSeps(kids.map(k=>k.matches('.sep')?'s':k.classList.contains('ovf')?'h':'i'));
    kids.forEach((k,i)=>{if(hid[i]) k.classList.add('ovf');});
    /* the shed freed room: the visible compact tools get their labels back, the Pen first, then from the strip's start, the Eraser last,
       until one doesn't fit (so an item without its label never has a labelled one after it, the Pen and the Eraser apart) */
    const vis=cmps.filter(k=>!k.closest('.ovf')&&k.classList.contains('tc'));
    for(const k of [...vis.filter(k=>k.matches('.pin:not(.last)')),...vis.filter(k=>!k.matches('.pin')),...vis.filter(k=>k.matches('.last'))]){
      k.classList.remove('tc');
      if(s.scrollWidth>s.clientWidth+1){k.classList.add('tc');break;}
    }
    more.addEventListener('click',()=>{
      const items=[];
      for(const k of kids){
        const hidden=k.classList.contains('ovf')&&k.matches('.tool,.split');
        if(!hidden){items.push('-');continue;}
        if(k.matches('.split')){items.push('-',...splitMenu(splitById(k.dataset.split)),'-');continue;}
        const id=k.dataset.tool,t=id&&Tools.get(id),a=!t&&Actions.m[k.dataset.act];
        items.push({label:(t||a)?.label||k.title,...(t?{checked:App.tool===id}:{icon:a?.icon}),kbd:t?.key?t.key.toUpperCase():a?.kbd,disabled:a?actOff(a)||k.disabled:false,run:()=>k.click()});
      }
      Menu.open(more,menuSeps(items));
      menuExpanded(more);
    });
    this.mark();
  },
  mark(){const s=$('#strip'),m=s?.querySelector(':scope>.more');if(m) m.setAttribute('aria-pressed',String(!!s.querySelector('.ovf[aria-pressed="true"],.ovf [aria-pressed="true"]')));}
};
{
  const rs0=renderStrip;
  renderStrip=function(...a){const r=rs0.apply(this,a);StripFit.fit();stripBackRun();return r;};
}
bus.on('tool',()=>StripFit.mark());
Boot.push(()=>{const s=$('#strip');if(s&&window.ResizeObserver) new ResizeObserver(debounce(()=>StripFit.fit(),60)).observe(s);StripFit.fit();});

/* ===== Stage 7 part 4's fix (user nitpick): dropdowns' arrows turn up while their list is open =====
   CSS :open where the browser has it; elsewhere a class kept by hand (opened on press, closed on a choice, Escape, Enter,
   Tab or leaving). Menus can also say when they close (Menu.cur.onClose), for the Settings palette picker's chevron. */
{const mc0=Menu.close.bind(Menu);Menu.close=function(){const c=this.cur;mc0();c?.onClose?.();};}
if(!(window.CSS?.supports?.('selector(:open)'))){
  const off=t=>t?.classList?.remove('is-open');
  document.addEventListener('mousedown',e=>{const s=e.target.closest?.('select.field');for(const x of $$('select.field.is-open')) if(x!==s) off(x);if(s) s.classList.toggle('is-open');},true);
  for(const t of ['change','focusout']) document.addEventListener(t,e=>{if(e.target.matches?.('select.field')) off(e.target);},true);
  document.addEventListener('keydown',e=>{if(e.target.matches?.('select.field')&&/^(Escape|Enter|Tab)$/.test(e.key)) off(e.target);},true);
}
