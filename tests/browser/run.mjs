/* Browser suite runner: npm run browser (or node tests/browser/run.mjs), after bash build.sh.
   Builds the test page and PDFs into a temporary folder (page.py), serves it from this process on a free port,
   runs smoke.js with a timeout, and removes the folder afterwards, also after a failure or a Ctrl+C.
   FOLIO_PART=1|2|3 runs one third of smoke.js (cut in memory, for quick loops; each part adds its own no-page-errors
   check). FOLIO_TIMEOUT (seconds, default 1200; on a timeout the whole process tree is killed and the exit code is 124),
   FOLIO_PORT (the page server's port; smoke.js takes the ones after it, otherwise free ports are asked of the system), FOLIO_PY, FOLIO_FONTS,
   FOLIO_PDFJS (3, the default: the real PDF.js 3.11.174 build; 5: the PDF.js 5 stand-in; the mode is printed first), FOLIO_PDFJS_DIR, FOLIO_PDFJS3_DIR, SHOTS=1 (screenshots into SHOTS_DIR, default tests/.cache/shots of the main checkout, kept after the run), SMOKE=other.js (another script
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

async function main() {
  const t0 = Date.now();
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
    if(part) {
      if(!['1', '2', '3'].includes(part)) { console.error('FOLIO_PART is 1, 2 or 3'); return 2; }
      const f = path.join(D, 'smoke-part.js');
      fs.writeFileSync(f, cutPart(fs.readFileSync(script, 'utf8'), +part).split('__dirname').join(JSON.stringify(here)));
      script = f;
      console.log('running part', part, 'of smoke.js');
    }
    const secs = +(process.env.FOLIO_TIMEOUT || 1200);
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
