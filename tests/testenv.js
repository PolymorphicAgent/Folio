/* Where the test tools live, shared by the Node runners (testenv.py has the same rules for Python): the virtual
   environment and the fonts are the main checkout's (git rev-parse --git-common-dir), also from a worktree.
   FOLIO_PY, FOLIO_FONTS, FOLIO_PDFJS_DIR, FOLIO_PDFJS3_DIR, FOLIO_PDFJS, FOLIO_BROWSER, FOLIO_FIREFOX, FOLIO_PORT and FOLIO_TIMEOUT override. */
'use strict';
const fs=require('fs'),path=require('path'),{execFileSync}=require('child_process');
const HERE=__dirname,ROOT=path.dirname(HERE);
function commonRoot(){
  try{const g=execFileSync('git',['rev-parse','--path-format=absolute','--git-common-dir'],{cwd:ROOT,stdio:['ignore','pipe','ignore']}).toString().trim();
    return path.basename(g)==='.git'?path.dirname(g):ROOT;}catch(e){return ROOT;}
}
function venvPython(){
  const base=path.join(commonRoot(),'tests','.venv');
  for(const p of [path.join(base,'Scripts','python.exe'),path.join(base,'bin','python')]) if(fs.existsSync(p)) return p;
  return null;
}
const PY=process.env.FOLIO_PY||venvPython()||(process.platform==='win32'?'python':'python3');
const FONTS=process.env.FOLIO_FONTS||path.join(commonRoot(),'tests','.cache','fonts');
const PDFJS_DIR=process.env.FOLIO_PDFJS_DIR||path.join(HERE,'node_modules','pdfjs-dist');
/* the full Chromium build for the forced-dark section: FOLIO_CHROMIUM, else the copy setup.py makes for the pinned Playwright's
   revision in tests/.cache/chrome/chromium-<rev> (on Windows Playwright's own copy under AppData will not start from Node here:
   SxS error, spawn UNKNOWN) */
const chromiumRev=()=>{try{return JSON.parse(fs.readFileSync(path.join(HERE,'node_modules','playwright-core','browsers.json'),'utf8')).browsers.find(b=>b.name==='chromium').revision;}catch(e){return null;}};
const CHROME=process.env.FOLIO_CHROMIUM||(()=>{const r=chromiumRev();if(!r) return null;const d=path.join(commonRoot(),'tests','.cache','chrome','chromium-'+r,'chrome-win64','chrome.exe');return fs.existsSync(d)?d:null;})();
const PDFJS3_DIR=process.env.FOLIO_PDFJS3_DIR||path.join(HERE,'node_modules','pdfjs-dist-3');/* pdfjs-dist 3.11.174: the build Folio loads from cdnjs */
const PDFJS_MODE=process.env.FOLIO_PDFJS||'3';/* '3' (the default): the real PDF.js 3.11 build; '5': the PDF.js 5 stand-in */
const BROWSER=process.env.FOLIO_BROWSER||'chromium';/* 'chromium' (the default), 'firefox' or 'webkit': the same suite, not a gate; what is Chromium-specific skips (docs/testing.md) */
/* Firefox: like Chromium, Playwright's own copy under AppData will not start from Node on Windows (spawn UNKNOWN), so a copy is used:
   FOLIO_FIREFOX, else tests/.cache/firefox/firefox-<rev>/firefox/firefox.exe (setup.py makes it); null means Playwright's own */
const browserRev=n=>{try{return JSON.parse(fs.readFileSync(path.join(HERE,'node_modules','playwright-core','browsers.json'),'utf8')).browsers.find(b=>b.name===n).revision;}catch(e){return null;}};
const FIREFOX=process.env.FOLIO_FIREFOX||(()=>{const r=browserRev('firefox');if(!r) return null;const d=path.join(commonRoot(),'tests','.cache','firefox','firefox-'+r,'firefox','firefox.exe');return fs.existsSync(d)?d:null;})();
const font=n=>path.join(FONTS,n).split(path.sep).join('/');
/* the environment child processes get: Python in UTF-8 mode, and the paths above */
const childEnv=()=>({...process.env,PYTHONUTF8:'1',FOLIO_PY:PY,FOLIO_FONTS:FONTS,FOLIO_PDFJS_DIR:PDFJS_DIR,FOLIO_PDFJS3_DIR:PDFJS3_DIR,FOLIO_PDFJS:PDFJS_MODE,FOLIO_BROWSER:BROWSER});
/* run Python without a shell: py(['script.py','arg']) gives the output as a string */
const py=(args,opt={})=>String(execFileSync(PY,args,{env:childEnv(),stdio:['ignore','pipe','pipe'],maxBuffer:1<<28,...opt})||'');
module.exports={CHROME,FIREFOX,HERE,ROOT,PY,FONTS,PDFJS_DIR,PDFJS3_DIR,PDFJS_MODE,BROWSER,font,commonRoot,childEnv,py};
