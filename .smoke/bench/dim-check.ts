/* Does the dimension-string scale check (app/src/pdf/dimensionCheck.ts) find
 * each page's TRUE scale? Same truth as scale-check.ts: the written ratio
 * corrected by the page's room evidence (median over 3+ rooms), snapped to a
 * standard scale. Run: node bench/dim-check.mjs [--verbose] */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { pageDimTexts, pageSegments, measureDimensions, scaleFromDimensions } from '../../app/src/pdf/dimensionCheck';

const CORPUS = path.resolve(process.cwd(), '../sample-plans/corpus');
const legacy = pathToFileURL(path.resolve(process.cwd(), '../app/node_modules/pdfjs-dist/legacy/build/pdf.mjs')).href;
const { getDocument } = await import(/* @vite-ignore */ legacy);
const results = JSON.parse(fs.readFileSync(path.join(CORPUS, 'bench-results-v083.json'), 'utf8'));
const STANDARD = [16, 20, 24, 25, 32, 40, 48, 50, 64, 75, 96, 100, 125, 128, 150, 192, 200, 250, 384, 500, 1000];
const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[(xs.length / 2) | 0];
const VERBOSE = process.argv.includes('--verbose');
const PPM1 = 72 / 0.0254; // points per metre at 1:1

const pages = new Map<string, { file: string; page: number; ratio: number; ks: number[] }>();
for (const r of results) {
  if (!r.ok || String(r.scaleSource).startsWith('snapped')) continue;
  const key = `${r.file}|${r.page}`;
  if (!pages.has(key)) pages.set(key, { file: r.file, page: r.page, ratio: r.ratio, ks: [] });
  pages.get(key)!.ks.push(Math.sqrt(r.floorAreaM2 / r.truthM2));
}
let right = 0, wrong = 0, none = 0, unsure = 0;
const docs = new Map<string, any>();
for (const p of pages.values()) {
  if (p.ks.length < 3) continue;
  const k = median(p.ks);
  if (k < 0.3 || k > 3.5) { unsure++; continue; }
  const want = p.ratio / k;
  const truth = STANDARD.reduce((b, s) => (Math.abs(s - want) < Math.abs(b - want) ? s : b));
  if (Math.abs(truth - want) / want > 0.15) { unsure++; continue; }
  if (!docs.has(p.file)) docs.set(p.file, await getDocument({ data: new Uint8Array(fs.readFileSync(path.join(CORPUS, p.file))), verbosity: 0, isEvalSupported: false }).promise);
  const page = await docs.get(p.file).getPage(p.page);
  const t0 = performance.now();
  const [texts, segs] = await Promise.all([pageDimTexts(page), pageSegments(page)]);
  const ms = measureDimensions(texts, segs);
  const check = scaleFromDimensions(ms);
  const dt = performance.now() - t0;
  const found = check ? PPM1 / check.pointsPerMeter : null;
  const verdict = !check ? 'no verdict' : Math.abs(found! - truth) / truth <= 0.04 ? 'RIGHT' : 'WRONG';
  if (verdict === 'RIGHT') right++; else if (verdict === 'WRONG') wrong++; else none++;
  console.log(`${verdict.padEnd(11)} ${p.file} p${p.page}: true 1:${truth} · dims say ${found ? `1:${found.toFixed(1)} (${check!.agree}/${check!.measured} agree)` : '—'} · ${texts.length} dim texts, ${ms.length} paired, ${segs.length} segs, ${dt.toFixed(0)} ms`);
  if (VERBOSE) {
    const bins = new Map<number, Set<number>>();
    ms.forEach((m, i) => m.spans.forEach((sp) => { const r = Math.round(Math.log(PPM1 * m.dim.meters / sp) / Math.log(1.02)); for (const b of [r - 1, r, r + 1]) { if (!bins.has(b)) bins.set(b, new Set()); bins.get(b)!.add(i); } }));
    console.log('     top: ' + [...bins].sort((a, b) => b[1].size - a[1].size).slice(0, 6).map(([b, v]) => `1:${Math.pow(1.02, b).toFixed(0)}×${v.size}`).join('  '));
  }
  if (VERBOSE) for (const m of ms.slice(0, 12)) console.log(`     "${m.dim.text}" ${m.dim.dir} → ${m.spans.map((s) => (PPM1 * m.dim.meters / s).toFixed(0)).join(" / ")}`);
}
console.log(`\nright ${right} · wrong ${wrong} · no verdict ${none} · true scale unclear ${unsure}`);
