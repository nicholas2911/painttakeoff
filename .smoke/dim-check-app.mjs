/* Scale check from the plan's own dimensions, end to end on a generated
 * A3 plan drawn at 1:100: a 12 × 8 m building with a chained dimension
 * string below (4000 | 3000 | 5000, overall 12000) and one on the left
 * (5000 | 3000, overall 8000, vertical text), extension lines and ticks.
 *  - Set 1:50 (wrong): the double-check prompt closes and the step bar says
 *    the dimensions fit 1:100, with a one-click fix.
 *  - Use 1:100: confirmed by the dimensions, no double-check needed.
 *  - Set 1:50 again, "Keep 1:50": the warning goes away and stays away.
 *   node dim-check-app.mjs */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { openPdf } from './helpers.mjs';

const EXE = (await import('./chrome.mjs')).chromePath();
const errors = [];
const check = (n, ok, d = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? `  (${d})` : ''}`); if (!ok) errors.push(n); };

// ---------- the plan (PDF y is bottom-up) ----------
const W = 1191, H = 842;
const M = 72 / 0.0254 / 100; // points per metre at 1:100
const bx = 300, by = 300; // building's bottom-left corner
const ops = ['0.6 w 0 0 0 RG'];
const line = (x0, y0, x1, y1) => ops.push(`${x0.toFixed(2)} ${y0.toFixed(2)} m ${x1.toFixed(2)} ${y1.toFixed(2)} l S`);
const text = (s, x, y, rot = false) =>
  ops.push(`BT /F1 8 Tf ${rot ? `0 1 -1 0 ${x.toFixed(2)} ${y.toFixed(2)} Tm` : `1 0 0 1 ${x.toFixed(2)} ${y.toFixed(2)} Tm`} (${s}) Tj ET`);
// building outline (thick)
ops.push('3 w');
ops.push(`${bx} ${by} ${(12 * M).toFixed(2)} ${(8 * M).toFixed(2)} re S`);
ops.push('0.6 w');
const width = (s) => s.length * 8 * 0.556; // Helvetica digits
// horizontal chains below the building
function hChain(y, marks) {
  line(bx + marks[0] * M - 3, y, bx + marks[marks.length - 1] * M + 3, y);
  for (const m of marks) {
    const x = bx + m * M;
    line(x, by - 4, x, y - 4); // extension line, past the dimension line
    line(x - 2.5, y - 2.5, x + 2.5, y + 2.5); // tick
  }
  for (let i = 1; i < marks.length; i++) {
    const s = String(Math.round((marks[i] - marks[i - 1]) * 1000));
    text(s, bx + ((marks[i] + marks[i - 1]) / 2) * M - width(s) / 2, y + 2);
  }
}
hChain(by - 40, [0, 4, 7, 12]);
hChain(by - 70, [0, 12]);
// vertical chains left of the building (text reads bottom to top)
function vChain(x, marks) {
  line(x, by + marks[0] * M - 3, x, by + marks[marks.length - 1] * M + 3);
  for (const m of marks) {
    const y = by + m * M;
    line(bx - 4, y, x - 4, y);
    line(x - 2.5, y - 2.5, x + 2.5, y + 2.5);
  }
  for (let i = 1; i < marks.length; i++) {
    const s = String(Math.round((marks[i] - marks[i - 1]) * 1000));
    text(s, x - 2, by + ((marks[i] + marks[i - 1]) / 2) * M - width(s) / 2, true);
  }
}
vChain(bx - 40, [0, 5, 8]);
vChain(bx - 70, [0, 8]);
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
const PDF = path.join(os.tmpdir(), 'pt-dim-check.pdf');
fs.writeFileSync(PDF, pdf, 'latin1');

// ---------- drive the app ----------
const browser = await chromium.launch({ executablePath: EXE });
const page = await browser.newPage({ viewport: { width: 1500, height: 950 } });
page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
await page.goto('http://localhost:5199/', { waitUntil: 'networkidle' });
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: 'networkidle' });
await openPdf(page, PDF);

const bar = page.locator('.step-bar');
const badge = page.locator('.scale-badge');

await page.selectOption('.preset-select', '1:50');
await page.locator('.step-bar', { hasText: 'Check the scale' }).waitFor({ timeout: 20000 }).catch(() => {});
const warn = (await bar.textContent()) ?? '';
console.log('  bar:', warn.replace(/\s+/g, ' '));
check('wrong scale: step bar says the dimensions fit 1:100', warn.includes('Check the scale') && warn.includes('1:100'), warn);
check('wrong scale: the double-check prompt was closed', (await page.getByRole('button', { name: 'Skip this' }).count()) === 0);
check('wrong scale: gives an example dimension', /“\d{4,5}” is drawn/.test(warn), warn);

await page.getByRole('button', { name: 'Use 1:100' }).click();
await page.locator('.toast', { hasText: 'Scale confirmed' }).waitFor({ timeout: 20000 }).catch(() => {});
const toast = (await page.locator('.toast').textContent().catch(() => '')) ?? '';
check('fixed: confirmed by the plan\'s dimensions', toast.includes('Scale confirmed') && toast.includes('dimensions'), toast);
check('fixed: badge says the scale is set', ((await badge.textContent()) ?? '').includes('Scale is set'), await badge.textContent());
check('fixed: no double-check prompt', (await page.getByRole('button', { name: 'Skip this' }).count()) === 0);

await page.selectOption('.preset-select', '1:50');
await page.locator('.step-bar', { hasText: 'Check the scale' }).waitFor({ timeout: 20000 }).catch(() => {});
await page.getByRole('button', { name: 'Keep 1:50' }).click();
await page.waitForTimeout(300);
check('kept: warning gone', !((await bar.textContent()) ?? '').includes('Check the scale'), await bar.textContent());
await page.reload({ waitUntil: 'networkidle' });
const { reopenProject } = await import('./helpers.mjs');
await reopenProject(page);
await page.waitForTimeout(1500);
check('kept: still gone after reopening', !((await bar.textContent()) ?? '').includes('Check the scale'), await bar.textContent());

await browser.close();
console.log('errors:', errors.length ? errors : 'none');
process.exit(errors.length ? 1 : 0);
