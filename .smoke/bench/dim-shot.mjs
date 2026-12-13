/* Render crops around paired dimensions (red = text centre, blue = the
 * line offset, green tick marks = candidate spans centred on the text).
 *   node bench/dim-shot.mjs <file> <page> <dims.json> <outdir> [n] */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
const here = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(here, '../..');
const [file, pg, dimsFile, outDir, nArg] = process.argv.slice(2);
const dims = JSON.parse(fs.readFileSync(dimsFile, 'utf8')).slice(0, +(nArg ?? 8));
const EXE = (await import('../chrome.mjs')).chromePath();
const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  const map = { '/pdf.mjs': 'app/node_modules/pdfjs-dist/build/pdf.mjs', '/pdf.worker.mjs': 'app/node_modules/pdfjs-dist/build/pdf.worker.min.mjs' };
  if (u.pathname === '/') { res.writeHead(200, { 'Content-Type': 'text/html' }); return res.end('<!doctype html><meta charset="utf-8">'); }
  const f = map[u.pathname] ? path.join(ROOT, map[u.pathname]) : u.pathname === '/doc.pdf' ? path.resolve(ROOT, 'sample-plans/corpus', file) : null;
  if (!f) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': f.endsWith('.pdf') ? 'application/pdf' : 'text/javascript' });
  fs.createReadStream(f).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const browser = await chromium.launch({ executablePath: EXE });
const page = await browser.newPage();
await page.goto(`http://127.0.0.1:${server.address().port}/`);
fs.mkdirSync(outDir, { recursive: true });
const shots = await page.evaluate(async ([pg, dims]) => {
  const pdfjs = await import('/pdf.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = '/pdf.worker.mjs';
  const doc = await pdfjs.getDocument('/doc.pdf').promise;
  const p = await doc.getPage(pg);
  const S = 4;
  const out = [];
  for (const d of dims) {
    const span = Math.max(...d.spans);
    const half = Math.max(span * 0.7, 40);
    const x0 = d.cx - half, y0 = d.cy - half;
    const c = document.createElement('canvas');
    c.width = Math.round(half * 2 * S); c.height = Math.round(half * 2 * S);
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
    const vp = p.getViewport({ scale: S, offsetX: -x0 * S, offsetY: -y0 * S });
    await p.render({ canvasContext: ctx, viewport: vp }).promise;
    const X = (x) => (x - x0) * S, Y = (y) => (y - y0) * S;
    ctx.fillStyle = 'red'; ctx.beginPath(); ctx.arc(X(d.cx), Y(d.cy), 6, 0, 7); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,255,0.5)'; ctx.lineWidth = 2; ctx.beginPath();
    if (d.dir === 'h') { ctx.moveTo(0, Y(d.at)); ctx.lineTo(c.width, Y(d.at)); } else { ctx.moveTo(X(d.at), 0); ctx.lineTo(X(d.at), c.height); }
    ctx.stroke();
    out.push({ text: d.text, spans: d.spans.map((s) => +s.toFixed(1)), png: c.toDataURL('image/png') });
  }
  return out;
}, [+pg, dims]);
shots.forEach((s, i) => fs.writeFileSync(path.join(outDir, `${i}.png`), Buffer.from(s.png.split(',')[1], 'base64')));
console.log(shots.map((s, i) => `${i}: "${s.text}" spans ${s.spans.join(', ')}`).join('\n'));
await browser.close(); server.close();
