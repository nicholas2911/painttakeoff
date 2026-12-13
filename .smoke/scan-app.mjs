/* Scanned sheets are said up front: a generated A4 PDF that is one
 * full-page greyscale picture (200 × 140 px ≈ 17 dpi, a few dark "walls"),
 * no vector lines, no text.
 *  - Before a scale: the step bar says it's a low-resolution scan and how to
 *    set the scale on one anyway.
 *  - After a scale: the measure step says sizes are less exact.
 *  - A normal vector plan (the printed-area test's) gets no such line.
 *   node scan-app.mjs */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { openPdf } from './helpers.mjs';

const EXE = (await import('./chrome.mjs')).chromePath();
const errors = [];
const check = (n, ok, d = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? `  (${d})` : ''}`); if (!ok) errors.push(n); };

const W = 842, H = 595, IW = 200, IH = 140;
const px = Buffer.alloc(IW * IH, 255);
for (let x = 40; x < 160; x++) { px[30 * IW + x] = 0; px[110 * IW + x] = 0; }
for (let y = 30; y <= 110; y++) { px[y * IW + 40] = 0; px[y * IW + 159] = 0; }
const content = `q ${W} 0 0 ${H} 0 0 cm /Im1 Do Q`;
const parts = [
  '<< /Type /Catalog /Pages 2 0 R >>',
  '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
  `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /XObject << /Im1 5 0 R >> >> /Contents 4 0 R >>`,
  `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
  null, // image, binary
];
const chunks = [];
let len = 0;
const push = (s) => { const b = typeof s === 'string' ? Buffer.from(s, 'latin1') : s; chunks.push(b); len += b.length; };
push('%PDF-1.4\n');
const offs = [];
parts.forEach((o, i) => {
  offs.push(len);
  if (o) push(`${i + 1} 0 obj\n${o}\nendobj\n`);
  else {
    push(`${i + 1} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${IW} /Height ${IH} /ColorSpace /DeviceGray /BitsPerComponent 8 /Length ${px.length} >>\nstream\n`);
    push(px);
    push('\nendstream\nendobj\n');
  }
});
const xref = len;
push(`xref\n0 ${parts.length + 1}\n0000000000 65535 f \n${offs.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`);
push(`trailer\n<< /Size ${parts.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
const PDF = path.join(os.tmpdir(), 'pt-scan.pdf');
fs.writeFileSync(PDF, Buffer.concat(chunks));

const browser = await chromium.launch({ executablePath: EXE });
const page = await browser.newPage({ viewport: { width: 1500, height: 950 } });
page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
await page.goto('http://localhost:5199/', { waitUntil: 'networkidle' });
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: 'networkidle' });
await openPdf(page, PDF);
const bar = page.locator('.step-bar');
await page.locator('.step-bar', { hasText: 'scanned picture' }).waitFor({ timeout: 15000 }).catch(() => {});
const before = (await bar.textContent()) ?? '';
console.log('  before:', before.replace(/\s+/g, ' ').slice(0, 200));
check('before a scale: says it is a scan', before.includes('scanned picture'), before);
check('…a low-resolution one, with its dpi', /low-resolution one \(about \d+ dpi\)/.test(before), before);
check('…and how to set the scale anyway', before.includes('longest'), before);

await page.selectOption('.preset-select', '1:100');
await page.getByRole('button', { name: 'Skip this' }).click().catch(() => {});
await page.waitForTimeout(400);
const after = (await bar.textContent()) ?? '';
check('after a scale: measure step says it is a scanned sheet', after.includes('scanned sheet') && after.includes('less exact'), after);

// a vector plan: no scan line
const vec = path.join(os.tmpdir(), 'pt-printed-area.pdf');
if (fs.existsSync(vec)) {
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'networkidle' });
  await openPdf(page, vec);
  await page.waitForTimeout(1500);
  check('vector plan: no scan warning', !((await bar.textContent()) ?? '').includes('scanned'), await bar.textContent());
}

await browser.close();
console.log('errors:', errors.length ? errors : 'none');
process.exit(errors.length ? 1 : 0);
