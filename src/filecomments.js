
/* ===== Stage 4 part 3 follow-ups: the file's own comments (hover, find in the list, delete), your name, a favicon that follows the theme ===== */

/* Deleted file comments are App.clean.gone = [{id, src, si, rect (PDF space; null for replies)}], so History undoes them */
function goneKey(p){
  const g=App.clean?.gone;
  if(!g?.length||p?.src==null) return '';
  const ids=g.filter(x=>x.src===p.src&&x.si===p.si).map(x=>x.id);
  return ids.length?'|gone:'+ids.join(','):'';
}
/* PDF.js leaves exactly the deleted comments out of the page render, so other comments overlapping them stay:
   their annotationStorage entries say noView (PDF.js 4 and later; earlier builds read hidden), and paintPage renders
   in ENABLE_STORAGE mode while any are deleted. True when this page's file has deleted comments. */
const GoneSet=new WeakMap();
function hideGone(p){
  const src=p?.src==null?null:App.sources.get(p.src),S=src?.pdf?.annotationStorage;
  if(!S) return false;
  const pre=src.id+':',want=new Set((App.clean?.gone||[]).filter(x=>x.src===src.id).map(x=>x.id.slice(pre.length))),had=GoneSet.get(src.pdf)||new Set();
  for(const k of had) if(!want.has(k)){if(S.remove) S.remove(k);else S.setValue(k,{noView:undefined,hidden:undefined});}
  for(const k of want) if(!had.has(k)) S.setValue(k,{noView:true,hidden:true});
  GoneSet.set(src.pdf,want);
  return want.size>0;
}
{
  const by0=FileCm.byPage;
  FileCm.byPage=function(){
    const m=by0.call(this),g=new Set((App.clean?.gone||[]).map(x=>x.id));
    if(g.size) for(const [k,L] of m) if(Array.isArray(L)) m.set(k,L.filter(e=>!g.has(e.id)));
    return m;
  };
}
Object.assign(FileCm,{
  /* Take file comments (and their replies) out, without an undo step of their own: the caller pushes History first. Returns how many entries were added to App.clean.gone (replies included). */
  drop(ids){
    const gone=App.clean?.gone||[],have=new Set(gone.map(x=>x.id)),add=[];
    for(const id of ids){
      const e=this.list.find(x=>x.id===id);
      if(!e||have.has(id)) continue;
      have.add(id);add.push({id:e.id,src:e.src,si:e.si,rect:e.rect});
      for(const r of e.kids||e.re||[]) if(!have.has(r.id)){have.add(r.id);add.push({id:r.id,src:r.src,si:r.si,rect:null});}
    }
    if(!add.length) return 0;
    App.clean.gone=[...gone,...add];
    markDirty();FcTip.hide();FileCm.repaint();CmList.render();
    return add.length;
  },
  del(id){
    const e=this.list.find(x=>x.id===id);
    if(!e) return;
    History.push('Delete comment');
    this.drop([id]);
    toast('Comment deleted',{action:{label:'Undo',run:()=>History.undoNow()}});
  },
  /* Re-render every view whose page key changed (a delete, or an undo) */
  repaint(){
    for(const V of [Viewer.views,Thumbs.views,Org.views]) for(const v of V.values()) if(v.alive&&(v.hk||'')!==hidKey(v.p)) Render.want(v);
  },
  /* Open the Comments panel at this comment */
  reveal(id){
    if(!$('#app').classList.contains('side-on')) Layout.side(true);
    setSideTab('comments');CmList.render();
    requestAnimationFrame(()=>{
      const box=CmList.box,it=box?.querySelector(`.cm-it[data-x="${CSS.escape(id)}"]`);
      if(!it) return;
      for(const b of box.querySelectorAll('.cm-it.ext.sel')) b.classList.remove('sel');
      it.classList.add('sel','flash');it.scrollIntoView({block:'nearest'});it.focus({preventScroll:true});
      setTimeout(()=>it.classList.remove('flash'),1300);
    });
  }
});
bus.on('restore',()=>FileCm.repaint());
bus.on('doc',()=>setTimeout(()=>{if(!FileCm.state&&App.sources.size) FileCm.load();},1200));/* so hovering works before the panel opens */

/* Hovering a file comment shows its text; clicking it finds it in the list. Hit-tested on the desk, so selecting text still works. */
const FcTip={
  el:null,cur:null,t:0,hideT:0,raf:0,
  init(){
    this.el=h('div',{class:'fc-tip',role:'tooltip',hidden:true});
    this.el.addEventListener('pointerenter',()=>clearTimeout(this.hideT));
    this.el.addEventListener('pointerleave',()=>this.later());
    document.body.append(this.el);
    const d=$('#desk');
    d.addEventListener('pointermove',e=>{
      if(e.pointerType==='touch'||e.buttons){this.hide();return;}
      if(!this.raf) this.raf=requestAnimationFrame(()=>{this.raf=0;this.move(e);});
    });
    d.addEventListener('pointerleave',()=>this.later());
    d.addEventListener('pointerdown',()=>this.hide());
    d.addEventListener('scroll',()=>this.hide(),{passive:true});
    d.addEventListener('click',e=>this.click(e));
  },
  usable(e){return (App.tool==='select'||App.tool==='hand')&&!e.target.closest?.('.ob,.pf,button,a,input,textarea,select')&&!Dialog.stack.length;},
  at(e){
    const v=e.target.closest?.('.pw')?._v;
    if(!(v instanceof PageView)) return null;
    const L=FileCm.byPage().get(v.p.id);
    if(!L?.length) return null;
    const n=clientToNative(v,e.clientX,e.clientY),V=v.p.view;
    for(let i=L.length-1;i>=0;i--){const r=L[i].rect;if(r&&n.x>=r[0]-V[0]&&n.x<=r[2]-V[0]&&n.y>=V[3]-r[3]&&n.y<=V[3]-r[1]) return L[i];}
    return null;
  },
  move(e){
    if(!FileCm.state&&App.sources.size) FileCm.load();
    const hit=this.usable(e)?this.at(e):null,show=hit&&(hit.txt||hit.re?.length)?hit:null;
    $('#desk').classList.toggle('fc-hover',!!hit);
    if(show===this.cur) return;
    clearTimeout(this.t);
    if(!show){this.later();return;}
    this.cur=show;clearTimeout(this.hideT);
    const x=e.clientX,y=e.clientY;
    this.t=setTimeout(()=>this.open(show,x,y),this.el.hidden?350:0);
  },
  open(c,x,y){
    const el=this.el;
    el.textContent='';
    const hd=e=>h('div','fc-hd',h('b',null,e.by||'Unknown author'),e.at?h('span',{title:fmtFull(e.at)},fmtWhen(e.at)):null);
    el.append(...[hd(c),
      c.txt?h('div','fc-tx',c.txt):null,
      c.re?.length?h('div',{class:'fc-res','aria-label':c.re.length===1?'1 reply':`${c.re.length} replies`},...c.re.map(r=>h('div','fc-r',hd(r),h('div','fc-tx',r.txt)))):null,
      h('div','fc-ac',h('button',{type:'button',class:'btn sm',onclick:()=>{this.hide();FileCm.reveal(c.id);}},'Show in list'),
        h('button',{type:'button',class:'btn sm',onclick:()=>FileCm.del(c.id)},'Delete'))].filter(Boolean));/* DOM append turns null into "null" */
    el.hidden=false;
    const W=el.offsetWidth,H=el.offsetHeight;
    let L=x+14,T=y+16;
    if(L+W>innerWidth-8) L=Math.max(8,x-W-14);
    if(T+H>innerHeight-8) T=Math.max(8,y-H-16);
    el.style.left=L+'px';el.style.top=T+'px';
  },
  later(){clearTimeout(this.t);clearTimeout(this.hideT);this.hideT=setTimeout(()=>this.hide(),300);},
  hide(){clearTimeout(this.t);clearTimeout(this.hideT);if(this.el) this.el.hidden=true;this.cur=null;},
  click(e){
    if(!this.usable(e)||!getSelection().isCollapsed) return;
    const c=this.at(e);
    if(c){this.hide();FileCm.reveal(c.id);}
  }
};
Boot.push(()=>FcTip.init());
/* In the Comments panel: right-click or Delete on a comment from the file */
document.addEventListener('contextmenu',e=>{
  const it=e.target.closest?.('.cm-it.ext');
  if(!it) return;
  e.preventDefault();
  Menu.open({x:e.clientX,y:e.clientY},[{label:'Go to comment',run:()=>CmList.go(it)},{label:'Delete comment',icon:'trash',run:()=>{it.focus({preventScroll:true});FileCm.del(it.dataset.x);}}]);
});
document.addEventListener('keydown',e=>{
  const it=e.target.closest?.('.cm-it.ext');
  if(!it||(e.key!=='Delete'&&e.key!=='Backspace')||e.ctrlKey||e.metaKey||e.altKey) return;
  e.preventDefault();FileCm.del(it.dataset.x);
},true);

/* Your name: shown atop the Comments panel; changing it re-signs comments made under the old name (undoable) */
Author.ask=async function(){
  const old=Author.get(),v=await Dialog.prompt({title:'Your name',label:'New comments and replies are signed with this name.',value:Prefs.get('author',''),ok:'Save'});
  if(v==null) return;
  Prefs.set('author',v.replace(/\s+/g,' ').trim().slice(0,80));
  const now=Author.get(),mine=[];
  if(now!==old) for(const p of App.pages) for(const o of p.objs) if(o.ann){if(o.ann.by===old) mine.push(o.ann);for(const r of o.ann.re||[]) if(r.by===old) mine.push(r);}
  if(mine.length){History.push('Change your name');for(const a of mine) a.by=now;markDirty();}
  CmList.render();
  toast(mine.length?`Comments are now signed ${now}. ${plural(mine.length,'earlier comment')} updated.`:`Comments are now signed ${now}`);
};
{
  const r0=CmList.render;
  CmList.render=function(...a){
    /* re-rendering replaces the rows: keep the focused and selected comment from the file */
    const act=document.activeElement?.closest?.('.cm-it'),inList=!!act&&!!this.box?.contains(act);
    const f=act?.dataset.x,sel=[...(this.box?.querySelectorAll('.cm-it.ext.sel')||[])].map(b=>b.dataset.x);
    const fo=inList?act.dataset.o:null,fi=inList?[...this.box.querySelectorAll('.cm-it')].indexOf(act):-1;
    const out=r0.apply(this,a),b=this.box;
    if(b){
      for(const x of sel) b.querySelector(`.cm-it[data-x="${CSS.escape(x)}"]`)?.classList.add('sel');
      /* focus stays in the list: the same row, else the row now at its place, else the search field */
      if(inList){
        const rows=b.querySelectorAll('.cm-it');
        const same=f?b.querySelector(`.cm-it[data-x="${CSS.escape(f)}"]`):fo?b.querySelector(`.cm-it[data-o="${CSS.escape(fo)}"]`):null;
        const to=same||(rows.length?rows[Math.min(Math.max(fi,0),rows.length-1)]:this.el?.querySelector('input'));
        to?.focus({preventScroll:true});
      }
    }
    if(b&&!b.querySelector('.cm-me-row')) b.prepend(h('div','cm-me-row',h('span',null,'Signed as'),h('button',{type:'button',class:'cm-name',title:'Change your name',onclick:()=>Author.ask()},Author.get())));
    return out;
  };
}

/* The favicon (for standalone use) follows the theme */
const favSvg=(dark,acc)=>'data:image/svg+xml,'+encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><path d="M8 3h11l7 7v19H8z" fill="${dark?'#1C2027':'#FAFBFC'}" stroke="${dark?'#E6E9EF':'#1E2430'}" stroke-width="2" stroke-linejoin="round"/><path d="M19 3v7h7" fill="none" stroke="${dark?'#E6E9EF':'#1E2430'}" stroke-width="2" stroke-linejoin="round"/><path d="M12 17h10" stroke="#F5D547" stroke-width="4" stroke-linecap="round"/><path d="M12 23h7" stroke="${acc||(dark?'#7EA2FF':'#2E5BD8')}" stroke-width="2" stroke-linecap="round"/></svg>`);
function syncFavicon(){
  const t=document.documentElement.dataset.theme,dark=t==='dark'||(t!=='light'&&matchMedia('(prefers-color-scheme: dark)').matches),l=$('link[rel="icon"]');
  const acc=(getComputedStyle(document.documentElement).getPropertyValue('--accent')||'').trim(),k=dark+'|'+acc;/* the accent line follows the palette */
  if(l&&l._dark!==k){l._dark=k;l.href=favSvg(dark,/^#[0-9a-f]{3,8}$/i.test(acc)?acc:null);}
}
Boot.push(()=>{
  syncFavicon();
  new MutationObserver(syncFavicon).observe(document.documentElement,{attributes:true,attributeFilter:['data-theme','data-palette']});
  matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change',syncFavicon);
});
