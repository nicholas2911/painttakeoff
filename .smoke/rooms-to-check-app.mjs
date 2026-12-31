/* Quick Area rooms nobody has checked, all the way to the price: a room with
 * no printed size and one that doesn't measure the way its sheet does stay
 * marked; every trade that prices rooms says so on its price, the others
 * don't, and nothing about it prints on the client's copy.
 *   node rooms-to-check-app.mjs [--shots dir] */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from './browser.mjs';
import { openPdf, skipDoubleCheck } from './helpers.mjs';

const errors = [];
const check = (n, ok, d = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? `  (${d})` : ''}`); if (!ok) errors.push(n); };
const shots = process.argv.includes('--shots') ? process.argv[process.argv.indexOf('--shots') + 1] : null;

// OFFICE and STORE are printed to the inside faces. LAB is printed 17.6 m²:
// right to the wall centres, but 9% more than its 16 m² inside. HALL has none.
const W = 842, H = 595, M = 72 / 0.0254 / 100;
const office = { x: 200, y: 200, w: 4 * M, h: 5 * M };
const store = { x: 200 + 4 * M + 4, y: 200, w: 3 * M, h: 5 * M };
const lab = { x: 500, y: 200, w: 4 * M, h: 4 * M };
const hall = { x: 200, y: 420, w: 4 * M, h: 3 * M };
const re = (r, g) => `${(r.x - g).toFixed(2)} ${(r.y - g).toFixed(2)} ${(r.w + 2 * g).toFixed(2)} ${(r.h + 2 * g).toFixed(2)} re S`;
const text = (r, dy, s) => `BT /F1 7 Tf ${(r.x + 25).toFixed(2)} ${(r.y + r.h / 2 + dy).toFixed(2)} Td (${s}) Tj ET`;
const content = ['4 w 0 0 0 RG', re(office, 2), re(store, 2), re(hall, 2), '1 w', re(lab, 0), re(lab, 0.2 * M),
  text(office, 4, 'OFFICE'), text(office, -6, '20.0 m2'), text(store, 4, 'STORE'), text(store, -6, '15.0 m2'),
  text(lab, 4, 'LAB'), text(lab, -6, '17.6 m2'), text(hall, 4, 'HALL'), 'BT /F1 8 Tf 680 40 Td (GROUND FLOOR PLAN  1:100) Tj ET'].join('\n');
const objs = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
  `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>`,
  `<< /Length ${content.length} >>\nstream\n${content}\nendstream`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
let pdf = '%PDF-1.4\n';
const offs = objs.map((o, i) => { const at = pdf.length; pdf += `${i + 1} 0 obj\n${o}\nendobj\n`; return at; });
const xref = pdf.length;
pdf += `xref\n0 6\n0000000000 65535 f \n${offs.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
const PDF = path.join(os.tmpdir(), 'pt-rooms-to-check.pdf');
fs.writeFileSync(PDF, pdf, 'latin1');

const browser = await chromium.launch({ executablePath: (await import('./chrome.mjs')).chromePath() });
const page = await browser.newPage({ viewport: { width: 1500, height: 950 } });
page.setDefaultTimeout(15000);
page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
await page.goto('http://localhost:5199/', { waitUntil: 'networkidle' });
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: 'networkidle' });
await openPdf(page, PDF);
await page.selectOption('.preset-select', '1:100');
await page.waitForSelector('.modal');
await skipDoubleCheck(page);
await page.getByRole('button', { name: 'Quick Area', exact: true }).click();
await page.waitForTimeout(400);

const keep = page.getByRole('button', { name: 'Keep this room' });
const room = async (r, note) => {
  const c = await page.locator('.pdf-canvas').first().boundingBox();
  await page.mouse.click(c.x + ((r.x + r.w * 0.85) / W) * c.width, c.y + ((H - r.y - r.h * 0.15) / H) * c.height);
  await page.locator('.qa-card').waitFor({ timeout: 40000 });
  const el = page.locator(note);
  await el.waitFor();
  return (await el.textContent()) ?? '';
};
const bar = page.locator('.totals-bar').getByRole('button', { name: /to check/ });

check('OFFICE fits', (await room(office, '.qa-printed')).includes('✓'));
await keep.click();
check('STORE fits', (await room(store, '.qa-printed')).includes('✓'));
await keep.click();
await page.waitForTimeout(400);
check('two rooms that fit: nothing to check', (await bar.count()) === 0);
const labText = await room(lab, '.qa-printed');
check('LAB fits another way to measure, but not this sheet’s: no ✓', !labText.includes('✓') && labText.includes('Plan says'), labText);
await keep.click();
await bar.waitFor();
check('…and it says why', labText.includes('looks short'));
check('…kept, it is marked', (await bar.textContent()).includes('1 room to check'));
await room(hall, '[data-testid="qa-nosize"]');
await keep.click();
await page.waitForTimeout(400);
check('HALL has no size: marked too', (await bar.textContent()).includes('2 rooms to check'));

// ---------- every trade's price ----------
const note = page.getByTestId('rooms-to-check');
const says = async () => (await note.count()) === 1 && /2 Quick Area rooms haven’t been checked/.test((await note.textContent()) ?? '');
const tab = (name) => page.locator('.tool-tabs [role=tab]', { hasText: name });
const open = async (trade, button) => {
  await tab(trade).click();
  await page.getByRole('button', { name: button, exact: true }).first().click();
  await page.locator('.modal').first().waitFor();
  await page.waitForTimeout(400);
};
const close = async () => {
  for (let i = 0; i < 4 && (await page.locator('.modal').count()); i++) { await page.keyboard.press('Escape'); await page.waitForTimeout(250); }
};
for (const [trade, button, there] of [['Walls', 'Estimate', true], ['Flooring', 'Estimate', true], ['Concrete', 'Estimate', true], ['GC', 'Bid', true], ['Electrical', 'Estimate', false], ['Plumbing', 'Estimate', false], ['HVAC', 'Estimate', false], ['Exterior', 'Estimate', false], ['Paint', 'Quote', true]]) {
  await open(trade, button);
  check(`${trade}: ${there ? 'its price says two rooms aren’t checked' : 'prices no rooms, so it says nothing'}`, there ? await says() : (await note.count()) === 0);
  if (shots && (trade === 'Paint' || trade === 'Flooring')) await page.screenshot({ path: path.join(shots, `price-${trade}.png`) });
  if (trade !== 'Paint') await close();
}
// ---------- the client's copy ----------
await page.getByRole('button', { name: 'Client proposal' }).click();
await page.locator('.proposal-doc').waitFor();
check('the proposal shows it on screen', await says());
await page.waitForTimeout(300);
if (shots) await page.screenshot({ path: path.join(shots, 'proposal.png') });
await page.emulateMedia({ media: 'print' });
check('…but it never prints', (await page.locator('.proposal-doc').isVisible()) && !(await note.isVisible()));
await page.emulateMedia({ media: null });
await close();

// ---------- checked ----------
if (!(await page.locator('.measure-panel').count())) await bar.click();
const marks = page.locator('.mp-check');
check('both are in the list', (await marks.count()) === 2);
await marks.first().getByRole('button').click();
await page.waitForTimeout(300);
check('one checked: one left', (await bar.textContent()).includes('1 room to check'));
await marks.first().getByRole('button').click();
await page.waitForTimeout(300);
check('both checked: nothing left', (await bar.count()) === 0 && (await marks.count()) === 0);
await page.getByRole('button', { name: 'Quote', exact: true }).first().click();
await page.locator('.quote-modal').waitFor();
check('…and the quote says nothing', (await note.count()) === 0);

await browser.close();
console.log('errors:', errors.length ? errors : 'none');
process.exit(errors.length ? 1 : 0);
