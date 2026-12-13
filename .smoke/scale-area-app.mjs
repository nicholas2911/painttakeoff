/* Drawings at their own scale, end to end on a generated A3 sheet: a plan
 * at 1:100 (12 × 8 m, dimensioned) and beside it DETAIL A at 1:20 (a
 * 1500 × 1000 mm object, dimensioned 600 | 400 | 500, overall 1500), each
 * with its scale note underneath.
 *  - 1:100 is confirmed by the plan's dimensions (the detail's are outvoted).
 *  - "Box a drawing at another scale…", drag around the detail: the card
 *    reads "1:20" from the note under it and its dimensions agree.
 *  - Save. A line measured inside the detail uses 1:20 (600 mm → 0.6 m);
 *    one on the plan still uses 1:100 (4000 mm → 4 m). The box survives a
 *    reload and a change of the main scale.
 *   node scale-area-app.mjs */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { openPdf, reopenProject } from './helpers.mjs';

const EXE = (await import('./chrome.mjs')).chromePath();
const errors = [];
const check = (n, ok, d = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? `  (${d})` : ''}`); if (!ok) errors.push(n); };

// ---------- the sheet (PDF y is bottom-up) ----------
const W = 1191, H = 842;
const PPM = (ratio) => 72 / 0.0254 / ratio;
const ops = ['0.6 w 0 0 0 RG'];
const line = (x0, y0, x1, y1) => ops.push(`${x0.toFixed(2)} ${y0.toFixed(2)} m ${x1.toFixed(2)} ${y1.toFixed(2)} l S`);
const text = (s, x, y, size = 8) => ops.push(`BT /F1 ${size} Tf 1 0 0 1 ${x.toFixed(2)} ${y.toFixed(2)} Tm (${s}) Tj ET`);
const width = (s, size = 8) => s.length * size * 0.556;
/** A drawing: w × h metre outline at (ox, oy), chained dimensions below. */
function drawing(ox, oy, wM, hM, ratio, chain, title) {
  const M = PPM(ratio);
  ops.push(`2 w ${ox} ${oy} ${(wM * M).toFixed(2)} ${(hM * M).toFixed(2)} re S 0.6 w`);
  for (const [y, marks] of [[oy - 30, chain], [oy - 55, [0, wM]]]) {
    line(ox + marks[0] * M - 3, y, ox + marks[marks.length - 1] * M + 3, y);
    for (const m of marks) {
      const x = ox + m * M;
      line(x, oy - 4, x, y - 4);
      line(x - 2.5, y - 2.5, x + 2.5, y + 2.5);
    }
    for (let i = 1; i < marks.length; i++) {
      const s = String(Math.round((marks[i] - marks[i - 1]) * 1000));
      text(s, ox + ((marks[i] + marks[i - 1]) / 2) * M - width(s) / 2, y + 2);
    }
  }
  text(title, ox, oy - 80, 10);
}
const plan = { x: 120, y: 300, ratio: 100 };
const detail = { x: 760, y: 360, ratio: 20 };
drawing(plan.x, plan.y, 12, 8, 100, [0, 4, 7, 12], 'GROUND FLOOR PLAN   SCALE 1:100');
drawing(detail.x, detail.y, 1.5, 1.0, 20, [0, 0.6, 1.0, 1.5], 'DETAIL A   SCALE 1:20');
const content = ops.join('\n');
const objs = [
  '<< /Type /Catalog /Pages 2 0 R >>',
  '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
  `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>`,
  `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
  '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
];
let pdf = '%PDF-1.4\n';
const offs = [];
objs.forEach((o, i) => { offs.push(pdf.length); pdf += `${i + 1} 0 obj\n${o}\nendobj\n`; });
const xref = pdf.length;
pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offs.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
pdf += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
const PDF = path.join(os.tmpdir(), 'pt-scale-area.pdf');
fs.writeFileSync(PDF, pdf, 'latin1');

// ---------- drive the app ----------
const browser = await chromium.launch({ executablePath: EXE });
const page = await browser.newPage({ viewport: { width: 1500, height: 950 } });
page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
await page.goto('http://localhost:5199/', { waitUntil: 'networkidle' });
await page.evaluate(() => { localStorage.clear(); localStorage.setItem('pt:v1:units', 'metric'); });
await page.reload({ waitUntil: 'networkidle' });
await openPdf(page, PDF);
const layer = async () => page.locator('.pdf-canvas').first().boundingBox();
const toScreen = async (x, yUp) => { const l = await layer(); return [l.x + (x / W) * l.width, l.y + ((H - yUp) / H) * l.height]; };

await page.selectOption('.preset-select', '1:100');
await page.locator('.toast', { hasText: 'Scale confirmed' }).waitFor({ timeout: 20000 }).catch(() => {});
check('1:100 confirmed by the plan\'s dimensions', ((await page.locator('.scale-badge').textContent()) ?? '').includes('Scale is set'), await page.locator('.scale-badge').textContent());
check('no warning while the detail is unboxed', !((await page.locator('.step-bar').textContent()) ?? '').includes('Check the scale'));

// box the detail (outline + its dimensions + its title)
await page.selectOption('.preset-select', 'area');
await page.locator('.scale-area-card').waitFor({ timeout: 5000 });
const [ax, ay] = await toScreen(detail.x - 15, detail.y + 1.0 * PPM(20) + 15);
const [bx, by] = await toScreen(detail.x + 1.5 * PPM(20) + 15, detail.y - 65);
await page.mouse.move(ax, ay);
await page.mouse.down();
await page.mouse.move((ax + bx) / 2, (ay + by) / 2, { steps: 4 });
await page.mouse.move(bx, by, { steps: 4 });
await page.mouse.up();
await page.locator('.scale-area-card .qa-printed', { hasText: 'This drawing says' }).waitFor({ timeout: 10000 }).catch(() => {});
const card = (await page.locator('.scale-area-card').textContent()) ?? '';
console.log('  card:', card.replace(/\s+/g, ' ').slice(0, 200));
check('card reads the note under the box (1:20)', card.includes('This drawing says') && card.includes('1:20'), card);
check('scale picker pre-set to 1:20', (await page.getByLabel('Drawing scale', { exact: true }).inputValue()) === '20');
check("the detail's dimensions agree", card.includes('dimensions in this box agree'), card);
await page.getByRole('button', { name: 'Save drawing scale' }).click();
await page.waitForTimeout(300);
check('box listed in the card', ((await page.locator('.scale-area-card').textContent()) ?? '').includes('Drawing 1: 1:20'));
await page.getByRole('button', { name: 'Done' }).click();

// measure inside the detail (600 mm) and on the plan (4000 mm)
async function measureLine(x0, y0, x1, y1) {
  const [p, q] = [await toScreen(x0, y0), await toScreen(x1, y1)];
  await page.mouse.click(p[0], p[1]);
  await page.waitForTimeout(150);
  await page.mouse.dblclick(q[0], q[1]);
  await page.waitForTimeout(400);
}
await page.getByRole('button', { name: 'Measure', exact: true }).click();
await page.waitForTimeout(200);
await measureLine(detail.x, detail.y + 40, detail.x + 0.6 * PPM(20), detail.y + 40);
await measureLine(plan.x, plan.y + 100, plan.x + 4 * PPM(100), plan.y + 100);
await page.keyboard.press('Escape');
const lens = await page.evaluate(() => {
  const out = [];
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k.startsWith('pt:v1:measure:')) for (const m of JSON.parse(localStorage.getItem(k))) if (m.kind === 'length') out.push(m.totalMeters);
  }
  return out;
});
console.log('  measured:', lens.map((m) => m.toFixed(3)).join(', '));
check('line inside the detail uses 1:20 (0.6 m)', lens.some((m) => Math.abs(m / 0.6 - 1) < 0.06), lens.join(','));
check('line on the plan uses 1:100 (4 m)', lens.some((m) => Math.abs(m / 4 - 1) < 0.06), lens.join(','));

// survives reload, and a change of the main scale
await page.reload({ waitUntil: 'networkidle' });
await reopenProject(page);
const saved = await page.evaluate(() => {
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k.startsWith('pt:v1:scale:')) return JSON.parse(localStorage.getItem(k));
  }
  return null;
});
check('box saved with the page scale', saved?.areas?.length === 1 && saved.areas[0].label === '1:20', JSON.stringify(saved?.areas));
await page.selectOption('.preset-select', '1:50');
await page.waitForTimeout(500);
await page.getByRole('button', { name: 'Skip this' }).click().catch(() => {});
const after = await page.evaluate(() => {
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k.startsWith('pt:v1:scale:')) return JSON.parse(localStorage.getItem(k));
  }
  return null;
});
check('changing the main scale keeps the box', after?.areas?.length === 1, JSON.stringify(after));
if (process.argv.includes('--shots')) await page.screenshot({ path: path.join(path.dirname(new URL(import.meta.url).pathname.slice(1)), '__scale-area.png') });

await browser.close();
console.log('errors:', errors.length ? errors : 'none');
process.exit(errors.length ? 1 : 0);
