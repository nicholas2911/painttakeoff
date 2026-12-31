/* Quick Area on closed rooms, drawn every way a plan draws them. Each case is
 * a sheet with six rooms of a size we know; the click must bring back that
 * room and no other.
 * Out of reach, and only counted: closets and baths with a gap for a door,
 * rooms a few pixels wide, and an X across a room whose walls are one line.
 *   node closed-rooms-app.mjs [--show=<words>] [--all] */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { chromium } from './browser.mjs';
import { chromePath } from './chrome.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const arg = (n) => process.argv.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3);
const [W, H] = [1224, 792];
const f = (n) => n.toFixed(2);

/** One wall face or solid, in points. */
const line = (x0, y0, x1, y1, w = 0.5, g = 0) => `${f(w)} w ${g} G ${f(x0)} ${f(y0)} m ${f(x1)} ${f(y1)} l S`;
const solid = (x0, y0, x1, y1, g = 0) => `${g} g ${f(x0)} ${f(y0)} ${f(x1 - x0)} ${f(y1 - y0)} re f`;

/** How walls are drawn: `t` thick (m), `h`/`v` = one straight piece of wall. */
const STYLES = {
  'thin line': { t: 0, draw: (r) => [line(r.cx0, r.cy0, r.cx1, r.cy1, 0.5)] },
  'thick line': { t: 0, draw: (r) => [line(r.cx0, r.cy0, r.cx1, r.cy1, 2.5)] },
  'grey line': { t: 0, draw: (r) => [line(r.cx0, r.cy0, r.cx1, r.cy1, 0.35, 0.6)] },
  'two lines': { t: 0.12, draw: outline(0.5, 0) },
  'two faint lines': { t: 0.12, draw: outline(0.25, 0.65) },
  'thick wall, two lines': { t: 0.3, draw: outline(0.5, 0) },
  'solid black': { t: 0.12, draw: (r) => [solid(r.x0, r.y0, r.x1, r.y1, 0)] },
  'solid grey': { t: 0.15, draw: (r) => [solid(r.x0, r.y0, r.x1, r.y1, 0.75), ...outline(0.35, 0.2)(r)] },
  'pale solid, no edge': { t: 0.15, draw: (r) => [solid(r.x0, r.y0, r.x1, r.y1, 0.8)] },
};
function outline(w, g) {
  return (r) => (r.horiz ? [line(r.x0, r.y0, r.x1, r.y0, w, g), line(r.x0, r.y1, r.x1, r.y1, w, g)] : [line(r.x0, r.y0, r.x0, r.y1, w, g), line(r.x1, r.y0, r.x1, r.y1, w, g)]);
}
const DOORS = ['none', 'shut', 'swing', 'gap'];
const SIZES = { closet: [1, 1.2], bath: [1.6, 2.4], bedroom: [3.2, 3.6], living: [6, 5], hall: [16, 9] };

/** A sheet of 3 x 2 rooms, w by h metres inside, walls shared. */
function sheet({ style, door, size, ratio, names, extra }) {
  const s = STYLES[style];
  const k = 72 / 0.0254 / ratio;
  const [w, h] = SIZES[size].map((n) => n * k);
  const t = s.t * k;
  const out = [];
  const [gw, gh] = [3 * w + 4 * t, 2 * h + 3 * t];
  if (gw > W - 60 || gh > H - 60) return null;
  const [ox, oy] = [(W - gw) / 2, (H - gh) / 2];
  const X = [0, 1, 2, 3].map((i) => ox + i * (w + t)); // left edge of each wall
  const Y = [0, 1, 2].map((i) => oy + i * (h + t));
  const wall = (x0, y0, x1, y1, horiz) =>
    out.push(...s.draw({ x0, y0, x1, y1, horiz, cx0: horiz ? x0 : (x0 + x1) / 2, cx1: horiz ? x1 : (x0 + x1) / 2, cy0: horiz ? (y0 + y1) / 2 : y0, cy1: horiz ? (y0 + y1) / 2 : y1 }));
  const dw = Math.min(0.8 * k, w * 0.7);
  for (const [j, y] of Y.entries())
    for (let i = 0; i < 3; i++) {
      const [a, b] = [X[i] + t, X[i + 1]];
      if (j !== 1 || door === 'none') {
        wall(a - (i === 0 ? t : 0), y, b + t, y + t, true);
        continue;
      }
      // The middle wall has a door to each pair of rooms.
      const d0 = a + (w - dw) / 3;
      const d1 = d0 + dw;
      wall(a - (i === 0 ? t : 0), y, d0, y + t, true);
      wall(d1, y, b + t, y + t, true);
      if (t) out.push(line(d0, y, d0, y + t), line(d1, y, d1, y + t));
      if (door === 'shut') out.push(line(d0, y + t / 2, d1, y + t / 2, 0.5), ...(t ? [line(d0, y + t / 2 + 0.04 * k, d1, y + t / 2 + 0.04 * k, 0.5)] : []));
      if (door === 'swing') {
        const c = dw * 0.5523;
        out.push(line(d0, y + t, d0, y + t + dw, 0.5), `0.35 w ${f(d0)} ${f(y + t + dw)} m ${f(d0 + c)} ${f(y + t + dw)} ${f(d1)} ${f(y + t + c)} ${f(d1)} ${f(y + t)} c S`);
      }
    }
  for (const x of X) for (let j = 0; j < 2; j++) wall(x, Y[j] + (j ? t : 0), x + t, Y[j + 1] + t, false);
  if (names)
    for (let i = 0; i < 3; i++)
      for (let j = 0; j < 2; j++) out.push(`0 g BT /F1 ${f(Math.max(4, Math.min(9, w / 8)))} Tf ${f(X[i] + t + w * 0.2)} ${f(Y[j] + t + h * 0.75)} Td (${['BEDROOM', 'KITCHEN', 'OFFICE', 'STORAGE', 'BATH', 'LIVING'][i + j * 3]}) Tj ET`);
  // The room clicked: bottom row, middle.
  const r = { x: X[1] + t, y: Y[0] + t, w, h };
  if (extra === 'dimension') out.push(line(r.x, r.y + h * 0.3, r.x + w, r.y + h * 0.3, 0.25), `0 g BT /F1 6 Tf ${f(r.x + w / 2)} ${f(r.y + h * 0.3 + 1)} Td (${Math.round(w / k * 1000)}) Tj ET`);
  if (extra === 'cross') out.push(line(r.x, r.y, r.x + w, r.y + h, 0.25), line(r.x, r.y + h, r.x + w, r.y, 0.25));
  if (extra === 'tiles') for (let q = 0.3 * k; q < Math.max(w, h); q += 0.3 * k) out.push(...(q < w ? [line(r.x + q, r.y, r.x + q, r.y + h, 0.15, 0.5)] : []), ...(q < h ? [line(r.x, r.y + q, r.x + w, r.y + q, 0.15, 0.5)] : []));
  const ink = s.t ? 0 : { 'thick line': 2.5 }[style] ?? 0.5;
  return { body: out.join('\n'), room: { x: r.x, y: H - r.y - h, w, h }, ppm: k, truth: (w - ink) * (h - ink) / k / k };
}

/** One room that fills most of the sheet, inside the sheet's own frame. */
function big(share) {
  const k = 72 / 0.0254 / 100;
  const [w, h, t] = [W * share, H * share, 0.2 * k];
  const [x, y] = [(W - w) / 2, (H - h) / 2];
  const box = (d) => [line(x - d, y - d, x + w + d, y - d), line(x - d, y + h + d, x + w + d, y + h + d), line(x - d, y - d, x - d, y + h + d), line(x + w + d, y - d, x + w + d, y + h + d)];
  return { body: [...box(0), ...box(t), `1 w ${f(18)} ${f(18)} ${f(W - 36)} ${f(H - 36)} re S`].join('\n'), room: { x, y, w, h }, ppm: k, truth: (w * h) / k / k };
}

function pdf(bodies) {
  const objs = ['<< /Type /Catalog /Pages 2 0 R >>', `<< /Type /Pages /Count ${bodies.length} /Kids [${bodies.map((_, i) => `${4 + i * 2} 0 R`).join(' ')}] >>`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
  bodies.forEach((b, i) => objs.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Contents ${5 + i * 2} 0 R /Resources << /Font << /F1 3 0 R >> >> >>`, `<< /Length ${b.length} >>\nstream\n${b}\nendstream`));
  let out = '%PDF-1.4\n';
  const at = objs.map((o, i) => { const p = out.length; out += `${i + 1} 0 obj\n${o}\nendobj\n`; return p; });
  const x = out.length;
  return Buffer.from(out + `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${at.map((p) => `${String(p).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF`, 'latin1');
}

const cases = [];
const add = (o) => { const c = { names: false, extra: '', ...o }; const s = sheet(c); if (s) cases.push({ ...c, ...s, label: [c.style, c.size, `door ${c.door}`, `1:${c.ratio}`, c.names && 'named', c.extra].filter(Boolean).join(', ') }); };
for (const style of Object.keys(STYLES)) for (const door of DOORS) for (const size of Object.keys(SIZES)) for (const ratio of [50, 100, 200]) add({ style, door, size, ratio, names: cases.length % 2 === 1 });
for (const style of ['thin line', 'two lines', 'solid black']) for (const extra of ['dimension', 'cross', 'tiles']) for (const size of ['bath', 'bedroom', 'living']) for (const ratio of [50, 100]) add({ style, extra, size, ratio, door: 'swing', names: true });

for (const share of [0.6, 0.75, 0.82, 0.88]) cases.push({ style: 'one room', size: 'sheet', door: 'none', ratio: 100, names: false, extra: '', label: `one room, ${share} of the sheet`, ...big(share) });

const bundle = path.join(import.meta.dirname, 'bench/.harness.bundle.js');
execFileSync(process.execPath, [path.join(ROOT, 'app/node_modules/esbuild/bin/esbuild'), path.join(import.meta.dirname, 'bench/harness.ts'), '--bundle', '--format=esm', '--platform=browser', '--log-level=warning', `--outfile=${bundle}`], { stdio: 'inherit' });
const bytes = pdf(cases.map((c) => c.body));
if (process.env.PDF_OUT) fs.writeFileSync(process.env.PDF_OUT, pdf(cases.filter((c) => (arg('show') ?? '').split(',').every((w) => c.label.includes(w.trim()))).map((c) => c.body)));
const server = http.createServer((q, r) => {
  const send = (type, b) => { r.writeHead(200, { 'Content-Type': type }); r.end(b); };
  if (q.url === '/') return send('text/html', '<!doctype html><meta charset="utf-8"><script type="module" src="/h.js"></script>');
  if (q.url === '/h.js') return send('text/javascript', fs.readFileSync(bundle));
  if (q.url === '/pdf.worker.mjs') return send('text/javascript', fs.readFileSync(path.join(ROOT, 'app/node_modules/pdfjs-dist/build/pdf.worker.min.mjs')));
  if (q.url === '/p.pdf') return send('application/pdf', bytes);
  r.writeHead(404); r.end();
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const b = await chromium.launch({ executablePath: chromePath() });
const SPOTS = [[0.5, 0.5], [0.15, 0.2], [0.8, 0.85]];
const show = arg('show');
const next = cases.map((c, i) => [c, i]).filter(([c]) => !show || show.split(',').every((w) => c.label.includes(w.trim())));
const bad = [];
const small = (c) => c.size === 'closet' || c.size === 'bath';
const hard = (c) => (small(c) && (c.door === 'gap' || (c.style === 'thick line' && c.ratio === 200))) || c.size === 'closet' || (c.style === 'thin line' && c.extra === 'cross');
let n = 0;
await Promise.all(Array.from({ length: 6 }, async () => {
  const p = await b.newPage();
  await p.goto(`http://127.0.0.1:${server.address().port}/`);
  await p.waitForFunction(() => window.benchReady === true);
  for (let j; (j = next.shift()); ) {
    const [c, i] = j;
    for (const [u, v] of SPOTS) {
      n++;
      const at = { x: c.room.x + c.room.w * u, y: c.room.y + c.room.h * v };
      const r = await p.evaluate(([pg, at, ppm, img]) => window.bench.measure('/p.pdf', pg, [at], ppm, img), [i + 1, at, c.ppm, !!process.env.SHOTS]);
      const off = r.ok ? r.floorAreaM2 / c.truth - 1 : null;
      const per = r.ok ? r.perimeterM / ((2 * (c.room.w + c.room.h)) / c.ppm) - 1 : null;
      const okay = r.ok && Math.abs(off) <= 0.12 && Math.abs(per) <= 0.1;
      if (!okay) bad.push({ ...c, body: '', at: `${u},${v}`, off, per });
      if (process.env.SHOTS && process.env.WALLS && !okay)
        for (const lone of [true, false]) {
          const u8 = await p.evaluate(([pg, ppm, lone, W, H]) => window.bench.wallsOnly('/p.pdf', pg, ppm, 1600 / W, { x: 0, y: 0, w: W, h: H }, lone).catch((e) => null), [i + 1, c.ppm, lone, W, H]);
          if (u8) fs.writeFileSync(path.join(process.env.SHOTS, `${c.label.replace(/[^\w]+/g, '-')}-${u}-walls-${lone ? 'all' : 'open'}.png`), Buffer.from(u8.split(',')[1], 'base64'));
        }
      if (process.env.SHOTS && !okay) fs.writeFileSync(path.join(process.env.SHOTS, `${c.label.replace(/[^\w]+/g, '-')}-${u}.png`), Buffer.from(r.png.split(',')[1], 'base64'));
    }
  }
}));
await b.close();
server.close();
const pc = (x) => (x === null ? 'no room' : `${x > 0 ? '+' : ''}${(x * 100).toFixed(0)}%`);
const missed = bad.filter((c) => !hard(c));
console.log(`${missed.length ? 'FAIL' : 'PASS'}  Quick Area finds closed rooms: ${n - bad.length} of ${n} clicks right (${cases.length} sheets), ${bad.length - missed.length} misses among the hard ones, ${missed.length} among the rest`);
for (const key of ['style', 'size', 'door', 'ratio', 'names', 'extra']) {
  const of = {};
  for (const x of bad) of[x[key]] = (of[x[key]] ?? 0) + 1;
  console.log(`  wrong by ${key}:`, JSON.stringify(of));
}
for (const x of (show || process.argv.includes('--all') ? bad : missed).sort((p, q) => (p.label < q.label ? -1 : 1))) console.log(`FAIL  ${x.label} @${x.at}: area ${pc(x.off)}, perimeter ${pc(x.per)}`);
process.exitCode = missed.length ? 1 : 0;
