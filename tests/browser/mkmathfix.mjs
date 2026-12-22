/* Makes tests/math-fixtures.json: the raw trees the page's own mjTree reads from the real MathJax 3.2.2 (from the CDN, as the
   page loads it), for the formulas the unit rows of the SVG whitelist and converter use. Run after bash build.sh:
   node tests/browser/mkmathfix.mjs [out.json]. It serves dist/folio.html itself on 127.0.0.1 and stops that server afterwards.
   Per formula: the raw tree (before mjClean), the svg's outerHTML for reference, and its viewBox. Needs the network (cdnjs). */
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const E = require('../testenv.js');
const {free} = require('../ports.js');
const {chromium} = require(path.join(E.HERE, 'node_modules', 'playwright'));
const OUT = process.argv[2] || path.join(here, '..', 'math-fixtures.json');
const PAGE = path.join(E.ROOT, 'dist', 'folio.html');
if(!fs.existsSync(PAGE)) { console.error('build first: bash build.sh'); process.exit(2); }

const F = [
  ['x2', 'x^2', 0], ['frac', '\\frac{a}{b}', 0], ['sqrt', '\\sqrt{x^2+1}', 0], ['paren', '\\left(\\frac{a}{b}\\right)', 0],
  ['brace', '\\left\\{ \\begin{matrix} a & b \\\\ c & d \\\\ e & f \\end{matrix} \\right.', 0], ['underbrace', '\\underbrace{a+b+c}_{n}', 0],
  ['cancel', '\\cancel{x}', 0], ['cancelto', '\\cancelto{0}{x}', 0], ['boxed', '\\boxed{x}', 0],
  ['circle', '\\enclose{circle}{x}', 0], ['roundedbox', '\\enclose{roundedbox}{x}', 0], ['longdiv', '\\enclose{longdiv}{x}', 0],
  ['bbox', '\\bbox[2px,border:1px solid red]{x}', 0], ['color', '\\color{red}{x}+\\color{#00f}{y}', 0], ['text', '\\text{é}', 0],
  ['xrightarrow', '\\xrightarrow{abc}', 0], ['arrayframe', '\\begin{array}{|c|c|}\\hline a&b\\\\\\hline\\end{array}', 0],
  ['arraydash', '\\begin{array}{c:c}a&b\\end{array}', 0], ['celsius', '\\celsius', 0], ['merror', '\\frac{', 0],
  ['braket', '\\braket{a|b}', 0], ['set', '\\set{x|x>0}', 0],
  ['sum', '\\sum_{i=1}^n i', 1], ['tag', 'x=1 \\tag{1}', 1]
];

const html = fs.readFileSync(PAGE);
const srv = http.createServer((q, r) => { r.writeHead(200, {'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store'}); r.end(html); });
const [port] = await free(1);
await new Promise((res, rej) => { srv.on('error', rej); srv.listen(port, '127.0.0.1', res); });
let b;
try {
  b = await chromium.launch();
  const pg = await b.newPage();
  await pg.goto('http://127.0.0.1:' + port + '/folio.html');
  await pg.waitForFunction(() => typeof MathJaxLoad !== 'undefined' && typeof mjTree === 'function', null, {timeout: 30000});
  const out = await pg.evaluate(async F => {
    const mj = await MathJaxLoad.get(), items = [];
    for(const [id, tex, disp] of F) {
      mj.texReset();
      const node = await mj.tex2svgPromise(tex, {display: !!disp}), svg = node.querySelector('svg');
      items.push({id, tex, disp: !!disp, raw: mjTree(svg), html: svg.outerHTML, viewBox: svg.getAttribute('viewBox'), version: mj.version});
    }
    return items;
  }, F);
  fs.writeFileSync(OUT, '{"mathjax":"' + out[0].version + '","items":[\n' + out.map(i => JSON.stringify({id: i.id, tex: i.tex, disp: i.disp, viewBox: i.viewBox, raw: i.raw, html: i.html})).join(',\n') + '\n]}\n');
  console.log('wrote', OUT, out.length, 'formulas,', fs.statSync(OUT).size, 'bytes');
} finally {
  if(b) await b.close();
  srv.close();
}
