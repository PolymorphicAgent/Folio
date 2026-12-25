
/* ===== Stage 5 part 3: the shortcut sheet =====
   Every keyboard shortcut in one dialog, opened with ? or the top bar's keyboard button: the tools of each group (a
   tool's key works while its group is open), then keys for the document, selections, text, Organize, forms and the home
   page. A row whose keys aren't bound in this build is left out (Keys.m knows), and the search box filters the rows. */
Object.assign(ICONS,{keys:'<rect x="2.5" y="6" width="19" height="12" rx="2"/><path d="M6.5 10h1M10 10h1M13.5 10h1M17 10h1M8 14h8"/>'});
const Help={
  /* [title, [[label, [keys shown], combos that must be bound (null: handled elsewhere)]]] */
  sections(){
    const M=k=>MOD+k,bound=c=>!c||c.some(x=>Keys.m.has(x)),U=s=>String(s).toUpperCase();
    const out=[],uni=['select','hand'].filter(x=>Tools.m[x]?.key);
    /* Select and Hand work in every group but Organize, so they're listed once */
    if(uni.length) out.push(['All groups except Organize',uni.map(x=>[Tools.m[x].label,[U(Tools.m[x].key)],null])]);
    for(const g of Groups){
      const T=groupTools(g).filter(x=>typeof x==='string'&&Tools.m[x]&&!uni.includes(x)).map(x=>Tools.m[x]).filter(t=>t.key);
      if(T.length) out.push([`${g.label} tools`,T.map(t=>[t.label,[U(t.key)],null])]);
    }
    const S=[
      ['Document',[['Open a file',[M('O')],['mod+o']],['Save in this browser',[M('S')],['mod+s']],['Download PDF',[M('E')],['mod+e']],['Download options',[M('Shift+E')],['mod+shift+e']],['Settings',[M(',')],['mod+,']],['Undo',[M('Z')],['mod+z']],['Redo',[M('Shift+Z'),M('Y')],['mod+shift+z','mod+y']],
        ['Find',[M('F')],['mod+f']],['Next and previous match',['Enter','Shift+Enter','F3','Shift+F3',M('G'),M('Shift+G')],['f3','mod+g']],['Zoom in and out',[M('+'),M('−')],['mod+=','mod+-']],['Fit the page',[M('0')],['mod+0']],
        ['Actual size',[M('1')],['mod+1']],['Zoom at the pointer',[M('wheel')],null],['Open the options of the tool in use (pen, shapes, highlight)',['Its key again'],null],['Thicker or thinner pen, larger or smaller eraser',[']','['],null],['Next and previous object on the page (while the focus is free)',['Tab','Shift+Tab'],['tab','shift+tab']],['First and last page',['Home','End'],['home','end']],['Previous and next page (nothing selected)',['Left','Right'],['arrowleft','arrowright']],['Pan while held',['Space'],null],['Keyboard shortcuts',['?'],['shift+?','?']]]],
      ['Selection',[['Delete',['Delete','Backspace'],['delete','backspace']],['Copy, cut, paste (pastes at the pointer)',[M('C'),M('X'),M('V')],null],['Paste in place',[M('Shift+V')],['mod+shift+v']],['Duplicate',[M('D')],['mod+d']],
        ['Select everything on the page',[M('A')],['mod+a']],['Nudge (Shift: 10 points)',['Arrows','Shift+Arrows'],['arrowleft','shift+arrowleft']],['Edit the text',['Enter','F2'],['enter','f2']],
        ['Bring forward, send backward',[M(']'),M('[')],['mod+]','mod+[']],['Bring to front, send to back',[KB.front,KB.back],['mod+shift+]','mod+shift+[']],['Deselect, cancel',['Escape'],['escape']]]],
      ['Text',[['Bold, italic',[M('B'),M('I')],['mod+b','mod+i']],['Finish editing',['Escape',M('Enter')],null],['Add a bookmark (nothing selected)',[M('B')],['mod+b']]]],
      ['Organize',[['Rotate right, left',['R','Shift+R'],null],['Duplicate pages',[M('D')],null],['Copy, cut, paste pages (also in the page sidebar)',[M('C'),M('X'),M('V')],null],['Delete pages',['Delete'],null],['Move pages',[M('Arrows')],null],['Open the page',['Enter'],null]]],
      ['Measure',[['Finish a perimeter or an area',['Enter','Double-click'],null],['Take back the last corner',['Backspace'],null],['Keep a side, a corner you drag or a point level, upright or at 45°',['Shift'],null],['Snap off while measuring or dragging',[MODK],null],['Add a corner to a selected measurement',['Double-click an edge'],null],['Remove the selected corner',['Delete'],null],['Keep a label on its line while dragging it',['Shift'],null],['Stop measuring',['Escape'],null]]],
      ['Forms and Fill & Sign',[['Next and previous field',['Tab','Shift+Tab'],null],['Leave the field',['Escape'],null]]],
      ['Documents and tabs',[['Next and previous document',[M('Alt+Right'),M('Alt+Left')],['mod+alt+arrowright','mod+alt+arrowleft']],['Move the tab right, left',[M('Alt+Shift+Right'),M('Alt+Shift+Left')],['mod+alt+shift+arrowright','mod+alt+shift+arrowleft']],['Close a tab',['Middle-click'],null],['Between tabs, when one has the focus',['Arrows','Home','End'],null]]],
      ['Home',[['Back to the document, or clear the search',['Escape'],null],['Move between documents in the list',['↑','↓','Home','End'],null],['Remove a kept document from this browser',['Delete'],null]]]
    ];
    const seen=new Set(S.flatMap(([,r])=>r.flatMap(x=>x[1])));
    for(const [t,rows] of S) out.push([t,rows.filter(r=>bound(r[2]))]);
    const more=Object.values(Actions.m).filter(a=>a.kbd&&a.label&&!seen.has(a.kbd)&&!/^org-/.test(a.id)).map(a=>[a.label,[a.kbd],null]);
    if(more.length) out.push(['More',more]);
    return out.filter(([,r])=>r.length);
  },
  open(){
    if(Dialog.stack.length) return;
    const q=h('input',{class:'field ks-q',type:'search',placeholder:'Search shortcuts','aria-label':'Search shortcuts',spellcheck:'false',autocomplete:'off'}),list=h('div','ks-cols');
    for(const [title,rows] of this.sections()){
      const sec=h('section','ks-sec',h('h3',null,title));
      for(const [label,keys] of rows) sec.append(h('div','ks-row',h('span','ks-l',label),h('span','ks-k',...keys.flatMap((k,i)=>[...(i?[h('span','ks-or','or')]:[]),h('kbd',null,k)]))));
      list.append(sec);
    }
    q.addEventListener('input',()=>{
      const t=q.value.trim().toLowerCase();
      for(const sec of list.children){
        const head=sec.firstChild.textContent.toLowerCase().includes(t);
        let any=false;
        for(const r of sec.querySelectorAll('.ks-row')){const on=!t||head||r.textContent.toLowerCase().includes(t);r.hidden=!on;any=any||on;}
        sec.hidden=!any;
      }
    });
    Dialog.open({title:'Keyboard shortcuts',body:h('div','ks',q,h('div','ks-scroll',list)),actions:[{label:'Send feedback',kind:'ghost ks-fbk',value:'fb'},{label:'Close',kind:'primary',value:null}],init:()=>q.focus()}).then(v=>{if(v==='fb') Feedback.open();});
  }
};
Actions.add({id:'keys',label:'Keyboard shortcuts',icon:'keys',kbd:'?',run:()=>Help.open()});
Keys.bind(['shift+?','?'],()=>{Help.open();});
