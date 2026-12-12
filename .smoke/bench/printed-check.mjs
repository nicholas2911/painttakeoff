/* Does Quick Area find the room's own printed area? For each benchmark
 * label (the click lands on it), fill the room with the app's engine and run
 * the app's printed-area lookup. "Right" = it found a label with the same
 * area as the one clicked.  node bench/printed-check.mjs [--max 120] */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { chromium } from 'playwright-core';
import { chromePath } from '../chrome.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(here, '../..');
const CORPUS = path.join(ROOT, 'sample-plans/corpus');
const ONLY = process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1] : null;
const MAX = parseInt(process.argv[process.argv.indexOf('--max') + 1] || '120', 10) || 120;
const POINTS_PER_METER = 72 / 0.0254;

const bundle = path.join(here, '.harness.bundle.js');
execFileSync(process.execPath, [path.join(ROOT, 'app/node_modules/esbuild/bin/esbuild'), path.join(here, 'harness.ts'), '--bundle', '--format=esm', '--platform=browser', '--log-level=warning', `--outfile=${bundle}`], { stdio: 'inherit' });

const results = JSON.parse(fs.readFileSync(path.join(CORPUS, 'bench-results-current.json'), 'utf8'));
// Spread across files: up to 12 filled labels per file.
const perFile = new Map();
const cases = results.filter((r) => {
  if (!r.ok || (ONLY && !r.file.startsWith(ONLY))) return false;
  const n = perFile.get(r.file) ?? 0;
  if (n >= 12) return false;
  perFile.set(r.file, n + 1);
  return true;
}).slice(0, MAX);

const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  const send = (type, file) => { res.writeHead(200, { 'Content-Type': type }); fs.createReadStream(file).pipe(res); };
  if (u.pathname === '/') { res.writeHead(200, { 'Content-Type': 'text/html' }); return res.end('<!doctype html><script type="module" src="/harness.js"></script>'); }
  if (u.pathname === '/harness.js') return send('text/javascript', bundle);
  if (u.pathname === '/pdf.worker.mjs') return send('text/javascript', path.join(ROOT, 'app/node_modules/pdfjs-dist/build/pdf.worker.min.mjs'));
  if (u.pathname.startsWith('/pdf/')) return send('application/pdf', path.join(CORPUS, path.basename(decodeURIComponent(u.pathname))));
  res.writeHead(404); res.end();
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const browser = await chromium.launch({ executablePath: chromePath() });
const page = await browser.newPage();
await page.goto(`http://127.0.0.1:${server.address().port}/`);
await page.waitForFunction(() => window.benchReady === true);

let right = 0, other = 0, none = 0;
const leak = { good: 0, goodFlag: 0, bad: 0, badFlag: 0 };
const misses = [];
for (const c of cases) {
  const r = await page.evaluate(([u, p, pts, ppm]) => window.bench.printedCheck(u, p, pts, ppm), [`/pdf/${encodeURIComponent(c.file)}`, c.page, c.points, POINTS_PER_METER / c.ratio]);
  const fillOk = Math.abs(c.floorAreaM2 / c.truthM2 - 1) <= 0.25;
  if (r.hit) { if (fillOk) { leak.good++; if (r.hit.rooms > 1 && c.floorAreaM2 > 1.1 * r.hit.m2) leak.goodFlag++; } else { leak.bad++; if (r.hit.rooms > 1 && c.floorAreaM2 > 1.1 * r.hit.m2) leak.badFlag++; } }
  if (!r.hit) { none++; if (misses.length < 40) misses.push(`none: ${c.file} p${c.page} "${c.label}" fill/truth ${(c.floorAreaM2 / c.truthM2).toFixed(2)} · ${r.dbg.slice(0, 60)}`); }
  else if (Math.abs(r.hit.m2 - c.truthM2) / c.truthM2 < 0.005) right++;
  else { other++; if (misses.length < 40) misses.push(`other: ${c.file} p${c.page} clicked "${c.label}" found "${r.hit.text}"`); }
}
await browser.close();
server.close();
console.log(`${cases.length} filled rooms · found its own printed area ${right} · found a different label ${other} · none ${none}`);
console.log(`leak flag (2+ printed areas in fill): fires on ${leak.badFlag}/${leak.bad} bad fills (>25% off) · false alarm on ${leak.goodFlag}/${leak.good} good fills`);
misses.forEach((m) => console.log('  ' + m));
