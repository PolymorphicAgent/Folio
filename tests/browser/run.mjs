/* Browser suite runner: npm run browser (or node tests/browser/run.mjs), after bash build.sh.
   Builds the test page and PDFs into a temporary folder (page.py), serves it from this process on a free port,
   runs smoke.js with a timeout, and removes the folder afterwards, also after a failure or a Ctrl+C.
   FOLIO_PART=1|2|3 runs one third of smoke.js (cut in memory, for quick loops; each part adds its own no-page-errors
   check). FOLIO_TIMEOUT (seconds, default 3000; on a timeout the whole process tree is killed and the exit code is 124),
   FOLIO_PORT (the page server's port; smoke.js takes the ones after it, otherwise free ports are asked of the system), FOLIO_PY, FOLIO_FONTS,
   FOLIO_TRACE (with firefox or webkit: 1 prints each section's name as it starts, to find a hang; 2 also every page call), FOLIO_BROWSER (chromium, the default, firefox or webkit; smoke.js reads it), FOLIO_PDFJS (3, the default: the real PDF.js 3.11.174 build; 5: the PDF.js 5 stand-in; the mode is printed first), FOLIO_PDFJS_DIR, FOLIO_PDFJS3_DIR, SHOTS=1 (screenshots into SHOTS_DIR, default tests/.cache/shots of the main checkout, kept after the run), SMOKE=other.js (another script
   from this folder against the same page). */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import {spawn, spawnSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const E = require('../testenv.js');
const {free} = require('../ports.js');

const TYPES = {'.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.css': 'text/css',
  '.pdf': 'application/pdf', '.png': 'image/png', '.jpg': 'image/jpeg', '.zip': 'application/zip', '.gz': 'application/octet-stream',
  '.traineddata': 'application/octet-stream', '.otf': 'font/otf', '.ttf': 'font/ttf', '.woff2': 'font/woff2'};

/* the files of the test folder over HTTP, with explicit content types (never the registry's guess) */
function serve(dir, port) {
  const srv = http.createServer((q, r) => {
    let rel;
    try { rel = decodeURIComponent(new URL(q.url, 'http://x').pathname); } catch(e) { r.writeHead(400).end(); return; }
    const f = path.resolve(dir, '.' + rel);
    if(f !== dir && !f.startsWith(dir + path.sep)) { r.writeHead(403).end(); return; }
    fs.readFile(f, (err, data) => {
      if(err) { r.writeHead(404).end('not found'); return; }
      r.writeHead(200, {'Content-Type': TYPES[path.extname(f).toLowerCase()] || 'application/octet-stream', 'Content-Length': data.length, 'Cache-Control': 'no-store'});
      r.end(q.method === 'HEAD' ? undefined : data);
    });
  });
  return new Promise((res, rej) => { srv.on('error', rej); srv.listen(port, '127.0.0.1', () => res(srv)); });
}

/* kills a process and everything it started (feedback.js too): taskkill /T on Windows, the process group elsewhere */
function killTree(child) {
  if(!child || !child.pid) return;
  const gone = child.exitCode !== null || child.signalCode !== null;
  try {
    // Windows reuses PIDs: once the child has exited, taskkill could hit an unrelated tree. The POSIX group kill still catches a stray feedback.js.
    if(process.platform === 'win32') { if(!gone) spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], {stdio: 'ignore'}); }
    else process.kill(-child.pid, 'SIGKILL');
  } catch(e) { try { child.kill(); } catch(e2) {} }
}

/* smoke.js in thirds: head | the first third; head + saving to OCR; head + the saving helpers + OCR to the end */
function cutPart(src, n) {
  const L = src.split('\n');
  const find = t => { const i = L.findIndex(l => l.includes(t)); if(i < 0) throw new Error('smoke.js has no "' + t + '" any more: update FOLIO_PART in run.mjs'); return i; };
  const h = find('@@part-head-end') + 1, b = find('Saving PDFs'), k = find('Stage 6 part 1: OCR'), e = find("ok('no page errors'");
  const head = L.slice(0, h), tail = L.slice(e);
  const parts = [L.slice(0, b).concat(tail), head.concat(L.slice(b, k), tail), head.concat(L.slice(b, b + 4), L.slice(k, e), tail)];
  return parts[n - 1].join('\n');
}

/* Firefox and WebKit (FOLIO_BROWSER): a first run must go on after a section crashes, so each section (the lines between two
   "/* ----- " headers) runs in its own try block, a crash counts as a failure named after the section, and the sections' top-level
   const and let become var, so a later section still sees (possibly undefined) what an earlier one declared. A crash can cascade into
   the sections after it: the first FAIL or CRASH line of a run is the one to read. Chromium runs the script as it is. */
/* FOLIO_TRACE=2: every call on a page prints its name and first argument, so the last lines show where a hang is (the pages of b.newPage and b.newContext too) */
const TRACE_CALLS = `{const wrapT=p=>{for(const k of ['click','dblclick','hover','fill','evaluate','waitForFunction','waitForSelector','waitForEvent','goto','reload','screenshot','waitForTimeout','$','$$','$eval','$$eval']){const f=p[k];if(!f) continue;p[k]=function(...a){console.log('call',k,String(a[0]).replace(/\\s+/g,' ').slice(0,110));return f.apply(this,a);};}return p;};
wrapT(pg);const npT=b.newPage.bind(b);b.newPage=async(...a)=>wrapT(await npT(...a));
const ncT=b.newContext.bind(b);b.newContext=async(...a)=>{const c=await ncT(...a);const cpT=c.newPage.bind(c);c.newPage=async(...x)=>wrapT(await cpT(...x));return c;};}`;

/* WebKit (Playwright's Windows build) fails to store a Blob in IndexedDB (a request error; plain objects and Uint8Arrays are fine), so Folio's
   library writes fail and anything that parks or flushes a document (opening another one, a blank one) never finishes. A first run turns
   Save documents automatically off in every page (the pref 'folio:autosave'), so the sections that do not depend on the library can run;
   the library sections (stage 7) fail on WebKit here and are listed as such in docs/testing.md. Safari itself is the user's to test. */
const NO_AUTOSAVE = `{const initT=${JSON.stringify("try{if(localStorage.getItem('folio:autosave')===null) localStorage.setItem('folio:autosave','false');}catch(e){}")};
const offT=async p=>{await p.addInitScript(initT);return p;};
await pg.evaluate(()=>{try{localStorage.setItem('folio:autosave','false');}catch(e){}});await offT(pg);
const npA=b.newPage.bind(b);b.newPage=async(...a)=>offT(await npA(...a));
const ncA=b.newContext.bind(b);b.newContext=async(...a)=>{const c=await ncA(...a);await c.addInitScript(initT);return c;};}`;

function catchSections(src) {
  const L = src.split('\n');
  const h = L.findIndex(l => l.includes('@@part-head-end')) + 1, e = L.findIndex(l => l.includes("ok('no page errors'"));
  if(h <= 0 || e < 0) throw new Error('smoke.js has no @@part-head-end or no page errors check any more: update catchSections in run.mjs');
  const mid = L.slice(h, e).map(l => /^  (const|let) /.test(l) ? l.replace(/^  (const|let) /, '  var ') : l);
  const out = [];
  if(E.BROWSER === 'webkit') out.push(NO_AUTOSAVE);
  if(process.env.FOLIO_TRACE === '2') out.push(TRACE_CALLS);
  /* FOLIO_SKIP: section names (or parts of them) separated by |, left out of a run (on WebKit in addition to its default list below; FOLIO_SKIP=none runs all): a section that hangs a page call for good (WebKit's
     Eraser and Stage 7 part 3 here) would otherwise hold the run until its time limit */
  /* WebKit's default list (Playwright's Windows build cannot store a Blob in IndexedDB, so what needs the library hangs or fails: all of Stage 7 and the sections after part 6b that read its library records, the Eraser's step C, Math kept for offline use, the page clipboard's step 3 with its Lib.setAuto(true), and wave 1's group H2, whose home page lists the library's documents): FOLIO_SKIP adds to it, FOLIO_SKIP=none runs everything */
  const WEBKIT_SKIP = ['Stage 7', 'v1.2.2 step C', 'Math kept for offline use', 'Page clipboard (v1.5.1), step 3', 'After stage 7 part 6b', 'Post-merge check', 'v1.9.1 wave 1, group H2'];
  const envSkip = (process.env.FOLIO_SKIP || '').split('|').filter(Boolean);
  const skips = envSkip.includes('none') ? [] : envSkip.concat(E.BROWSER === 'webkit' ? WEBKIT_SKIP : []);
  const skipped = n => skips.some(x => n.includes(x));
  let name = 'the first section (comment tools)', skipping = false;
  out.push('try{');
  for(const l of mid) {
    if(/^  \/\* ----- .*\*\/\s*$/.test(l)) {
      if(skipping) out.push('}');
      out.push("}catch(e){fail++;console.log('CRASH in section: '+" + JSON.stringify(name) + "+' - '+String(e&&e.message||e).split('\\n')[0].slice(0,200));}");
      out.push('try{');
      name = l.replace(/^\s*\/\*\s*-+\s*/, '').replace(/\s*-*\s*\*\/\s*$/, '').slice(0, 90);
      if(process.env.FOLIO_TRACE) out.push('console.log(' + JSON.stringify('section: ' + name) + ');');
      skipping = skipped(name);
      if(skipping) out.push("console.log('SKIPPED section (FOLIO_SKIP): '+" + JSON.stringify(name) + ");skips.push('section skipped by FOLIO_SKIP: '+" + JSON.stringify(name.slice(0, 60)) + ");if(false){");
    }
    out.push(l);
  }
  if(skipping) out.push('}');
  out.push("}catch(e){fail++;console.log('CRASH in section: '+" + JSON.stringify(name) + "+' - '+String(e&&e.message||e).split('\\n')[0].slice(0,200));}");
  return L.slice(0, h).concat(out, L.slice(e)).join('\n');
}

async function main() {
  const t0 = Date.now();
  if(!['chromium', 'firefox', 'webkit'].includes(E.BROWSER)) { console.error('FOLIO_BROWSER is chromium, firefox or webkit'); return 2; }
  console.log('Browser:', E.BROWSER + (E.BROWSER === 'chromium' ? '' : ' (a first run: what needs page.pdf() or forced dark mode (Chromium only) skips and is named in the last line, see docs/testing.md)'));
  const built = path.join(E.ROOT, 'dist', 'folio.html');
  if(!fs.existsSync(built)) { console.error('dist/folio.html is missing: run bash build.sh first'); return 2; }
  const D = fs.mkdtempSync(path.join(os.tmpdir(), 'folio-browser-'));
  let srv = null, child = null;
  const cleanup = () => {
    killTree(child);
    try { srv && srv.close(); } catch(e) {}
    try { fs.rmSync(D, {recursive: true, force: true, maxRetries: 5, retryDelay: 200}); } catch(e) { console.error('could not remove', D, e.message); }
  };
  process.on('SIGINT', () => { cleanup(); process.exit(130); });
  process.on('SIGTERM', () => { cleanup(); process.exit(143); });
  try {
    const env = E.childEnv();
    const pg = spawnSync(E.PY, [path.join(here, 'page.py'), D, built], {env, stdio: 'inherit', cwd: here});
    if(pg.status !== 0) { console.error('page.py failed'); return 1; }
    const [hp] = await free(1);
    srv = await serve(D, hp);
    let script = path.join(here, process.env.SMOKE || 'smoke.js');
    const part = process.env.FOLIO_PART;
    if(part && !['1', '2', '3'].includes(part)) { console.error('FOLIO_PART is 1, 2 or 3'); return 2; }
    const wrap = E.BROWSER !== 'chromium' && !process.env.SMOKE;  // another script (SMOKE) is run as it is
    if(part || wrap) {
      let src = fs.readFileSync(script, 'utf8');
      if(part) { src = cutPart(src, +part); console.log('running part', part, 'of smoke.js'); }
      if(wrap) src = catchSections(src);
      const f = path.join(D, 'smoke-part.js');
      fs.writeFileSync(f, src.split('__dirname').join(JSON.stringify(here)));
      script = f;
    }
    const secs = +(process.env.FOLIO_TIMEOUT || 3000);
    const code = await new Promise(res => {
      const cenv = {...env, FOLIO_HTTP_PORT: String(hp)};
      if(process.env.FOLIO_PORT) cenv.FOLIO_PORT = String(hp + 1);  // smoke.js's own ports follow the page server's
      child = spawn(process.execPath, [script, D], {stdio: 'inherit', cwd: here, env: cenv, detached: process.platform !== 'win32'});
      let timedOut = false;
      const timer = setTimeout(() => {
        timedOut = true;
        console.error(`smoke test timed out after ${secs} s`);
        killTree(child);
        setTimeout(() => res(124), 5000);  // in case no exit event comes
      }, secs * 1000);
      child.on('exit', c => { clearTimeout(timer); res(timedOut ? 124 : (c === null ? 1 : c)); });
    });
    console.log(`browser suite: ${((Date.now() - t0) / 1000).toFixed(0)} s, exit ${code}`);
    return code;
  } finally {
    cleanup();
  }
}

main().then(c => process.exit(c), e => { console.error(e); process.exit(1); });
