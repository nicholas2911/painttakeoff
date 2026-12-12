/* Symbol counting on a real sheet: node bench/sym-check.mjs <pdf> <page> <x> <y> <w> <h> [threshold] [out.png] [crop x y w h]
 * (box in page points; writes a PNG with the hits circled). */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { chromium } from 'playwright-core';
import { chromePath } from '../chrome.mjs';
const here = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(here, '../..');
const [pdf, pg, x, y, w, h, thr, out = path.join(here, '__sym.png'), cx, cy, cw, ch] = process.argv.slice(2);
const bundle = path.join(here, '.harness.bundle.js');
execFileSync(process.execPath, [path.join(ROOT, 'app/node_modules/esbuild/bin/esbuild'), path.join(here, 'harness.ts'), '--bundle', '--format=esm', '--platform=browser', '--log-level=warning', `--outfile=${bundle}`], { stdio: 'inherit' });
const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  const send = (type, file) => { res.writeHead(200, { 'Content-Type': type }); fs.createReadStream(file).pipe(res); };
  if (u.pathname === '/') { res.writeHead(200, { 'Content-Type': 'text/html' }); return res.end('<!doctype html><script type="module" src="/harness.js"></script>'); }
  if (u.pathname === '/harness.js') return send('text/javascript', bundle);
  if (u.pathname === '/pdf.worker.mjs') return send('text/javascript', path.join(ROOT, 'app/node_modules/pdfjs-dist/build/pdf.worker.min.mjs'));
  if (u.pathname === '/doc.pdf') return send('application/pdf', pdf);
  res.writeHead(404); res.end();
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const browser = await chromium.launch({ executablePath: chromePath() });
const page = await browser.newPage();
await page.goto(`http://127.0.0.1:${server.address().port}/`);
await page.waitForFunction(() => window.benchReady === true);
const crop = cx ? { x: +cx, y: +cy, w: +cw, h: +ch } : undefined;
const r = await page.evaluate(([p, b, t, c]) => window.bench.symbolCount('/doc.pdf', p, b, t, c), [+pg, { x: +x, y: +y, w: +w, h: +h }, thr ? +thr : undefined, crop]);
fs.writeFileSync(out, Buffer.from(r.png.split(',')[1], 'base64'));
console.log(`${r.n} matches in ${r.ms.toFixed(0)} ms (raster ${r.scale.toFixed(3)} px/pt) scores: ${r.scores.join(' ')}`);
await browser.close(); server.close();
