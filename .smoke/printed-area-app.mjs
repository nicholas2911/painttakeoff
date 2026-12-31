/* Quick Area × printed room areas, end to end on a generated plan:
 * two walled rooms at 1:100 on A4 landscape — OFFICE (4 × 5 m, label
 * "20.0 m2") and STORE (3 × 5 m, "15.0 m2"), plus a "TOTAL 35 m2" note
 * outside. Click inside OFFICE: the card must show the plan's 20 m², and
 * "Use plan's area" must set the floor to it.
 * Then two double-line-walled rooms whose printed areas are to the WALL
 * CENTRES (0.2 m walls): LAB (4 × 4 m inside, "17.6 m2" = 4.2²) must read as
 * matching to the wall centres, and STAFF (3 × 4 m inside, printed "17.0 m2",
 * no match) must offer "Use plan's area" that takes the walls back off
 * (17.0 − 1.44 = 15.56 m² inside), since LAB taught the sheet's convention.
 *   node printed-area-app.mjs */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from './browser.mjs';
import { openPdf , skipDoubleCheck } from './helpers.mjs';

const EXE = (await import('./chrome.mjs')).chromePath();
const errors = [];
const check = (n, ok, d = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? `  (${d})` : ''}`); if (!ok) errors.push(n); };

// ---------- a tiny hand-written PDF ----------
const W = 842, H = 595;
const PT_PER_M = 72 / 0.0254 / 100; // 1:100
const ox = 200, oy = 200; // inner corner of OFFICE (PDF y is bottom-up)
const office = { x: ox, y: oy, w: 4 * PT_PER_M, h: 5 * PT_PER_M };
const store = { x: ox + office.w + 4, y: oy, w: 3 * PT_PER_M, h: 5 * PT_PER_M };
const WT = 0.2 * PT_PER_M; // double-line wall thickness
const lab = { x: 470, y: 200, w: 4 * PT_PER_M, h: 4 * PT_PER_M };
const staff = { x: lab.x + lab.w + 2 * WT + 40, y: 200, w: 3 * PT_PER_M, h: 4 * PT_PER_M };
const spare = { x: 200, y: 420, w: 4 * PT_PER_M, h: 3 * PT_PER_M }; // no size printed
const dbl = (r) => `${r.x.toFixed(2)} ${r.y.toFixed(2)} ${r.w.toFixed(2)} ${r.h.toFixed(2)} re S ${(r.x - WT).toFixed(2)} ${(r.y - WT).toFixed(2)} ${(r.w + 2 * WT).toFixed(2)} ${(r.h + 2 * WT).toFixed(2)} re S`;
const wall = (r) => `${(r.x - 2).toFixed(2)} ${(r.y - 2).toFixed(2)} ${(r.w + 4).toFixed(2)} ${(r.h + 4).toFixed(2)} re S`;
const text = (x, y, s, size = 7) => `BT /F1 ${size} Tf ${x.toFixed(2)} ${y.toFixed(2)} Td (${s}) Tj ET`;
const content = [
  '4 w 0 0 0 RG',
  wall(office),
  wall(store),
  wall(spare),
  text(spare.x + 30, spare.y + 50, 'SPARE ROOM'),
  text(office.x + 40, office.y + office.h / 2 + 4, 'OFFICE'),
  text(office.x + 40, office.y + office.h / 2 - 6, '20.0 m2'),
  text(store.x + 25, store.y + store.h / 2 + 4, 'STORE'),
  text(store.x + 25, store.y + store.h / 2 - 6, '15.0 m2'),
  text(ox, oy - 40, 'TOTAL FLOOR AREA 35 m2', 8),
  text(W - 160, 40, 'GROUND FLOOR PLAN  1:100', 8),
  '1 w',
  dbl(lab),
  dbl(staff),
  text(lab.x + 30, lab.y + lab.h / 2 + 4, 'LAB'),
  text(lab.x + 30, lab.y + lab.h / 2 - 6, '17.6 m2'),
  text(staff.x + 20, staff.y + staff.h / 2 + 4, 'STAFF'),
  text(staff.x + 20, staff.y + staff.h / 2 - 6, '17.0 m2'),
].join('\n');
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
const PDF = path.join(os.tmpdir(), 'pt-printed-area.pdf');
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
await page.selectOption('.preset-select', '1:100');
await page.waitForSelector('.modal');
await skipDoubleCheck(page);
await page.getByRole('button', { name: 'Quick Area' }).click();
await page.waitForTimeout(400);

const layer = await page.locator('.pdf-canvas').first().boundingBox();
const toScreen = (x, yUp) => [layer.x + (x / W) * layer.width, layer.y + ((H - yUp) / H) * layer.height];
const [cx, cy] = toScreen(office.x + office.w * 0.75, office.y + office.h * 0.25); // clear of the label
await page.mouse.click(cx, cy);
await page.waitForSelector('.qa-card', { timeout: 40000 }).catch(() => {});
if (!(await page.locator('.qa-card').count())) { await page.screenshot({ path: '__printed-area-fail.png' }); console.log('toast:', await page.locator('.toast').textContent().catch(() => '-'), 'click', cx, cy, JSON.stringify(layer)); process.exit(1); }
await page.locator('.qa-printed').waitFor({ timeout: 10000 }).catch(() => {});
const printed = (await page.locator('.qa-printed').textContent().catch(() => '')) ?? '';
const floorIn = page.locator('.qa-row', { hasText: 'Floor area' }).locator('input');
const unit = (await page.locator('.qa-row', { hasText: 'Floor area' }).textContent()) ?? '';
const plan = unit.includes('m²') ? 20 : Math.round(20 * 10.7639);
check('card shows the plan\'s printed area for OFFICE', printed.includes('Plan says') && printed.includes(String(plan)), printed);
check('it is OFFICE\'s label, not STORE\'s or the TOTAL', !printed.includes('161') && !printed.includes('15 m²') && !printed.includes('377'), printed);
const measured = parseFloat(await floorIn.inputValue());
console.log(`  measured ${measured} vs plan ${plan}`);
check('the fill itself is close to the printed area (±8%)', Math.abs(measured / plan - 1) <= 0.08, `${measured}`);
const useBtn = page.getByRole('button', { name: "Use plan's area" });
if (await useBtn.count()) {
  await useBtn.click();
  check("'Use plan's area' sets the floor to the plan's figure", Math.round(parseFloat(await floorIn.inputValue())) === plan, await floorIn.inputValue());
  check('then it reads as matching', ((await page.locator('.qa-printed').textContent()) ?? '').includes('✓'));
} else {
  check('fill matched the plan exactly (no button needed)', printed.includes('✓'), printed);
}
// ---------- wall-centre convention ----------
const isMetric = unit.includes('m²');
const toUi = (m2) => (isMetric ? m2 : m2 * 10.7639);
await page.getByRole('button', { name: 'Cancel' }).click();
await page.waitForTimeout(200);
async function clickRoom(r) {
  const [x, y] = toScreen(r.x + r.w * 0.8, r.y + r.h * 0.2);
  await page.mouse.click(x, y);
  await page.locator('.qa-card').waitFor({ timeout: 40000 });
  await page.locator('.qa-printed').waitFor({ timeout: 10000 }).catch(() => {});
  return (await page.locator('.qa-printed').textContent().catch(() => '')) ?? '';
}
const labText = await clickRoom(lab);
const labFloor = parseFloat(await floorIn.inputValue());
console.log(`  LAB inside ${labFloor} · ${labText}`);
check('LAB: floor area stays the inside faces (16 m²)', Math.abs(labFloor / toUi(16) - 1) <= 0.06, String(labFloor));
check('LAB: printed area matches to the wall centres', labText.includes('wall centres') && labText.includes('✓'), labText);
check('LAB: card lists the wall-centre and outside areas', ((await page.getByTestId('qa-conventions').textContent()) ?? '').includes('wall centres'));
await page.getByRole('button', { name: 'Cancel' }).click();
await page.waitForTimeout(200);
const staffText = await clickRoom(staff);
console.log(`  STAFF ${staffText}`);
check('STAFF: no match, says how far off', staffText.includes('measured') && !staffText.includes('✓'), staffText);
const staffBtn = page.getByRole('button', { name: /Use plan's area/ });
check("STAFF: 'Use plan's area' mentions the inside area", ((await staffBtn.textContent()) ?? '').includes('inside'), await staffBtn.textContent());
await staffBtn.click();
const staffFloor = parseFloat(await floorIn.inputValue());
check('STAFF: plan figure less the walls (≈15.56 m²)', Math.abs(staffFloor / toUi(15.56) - 1) <= 0.04, String(staffFloor));
// The plan's area doesn't fix the walls: they're priced from the distance around.
const around = page.getByTestId('qa-around');
check('STAFF: the walls still go by the blue area, and it says so', (await around.count()) === 1);
const shots = process.argv[process.argv.indexOf('--shots') + 1];
if (process.argv.includes('--shots')) await page.screenshot({ path: path.join(shots, 'check-card.png') });
await page.getByRole('button', { name: 'Keep this room' }).click();
const bar = page.locator('.totals-bar').getByRole('button', { name: /to check/ });
await bar.waitFor({ timeout: 5000 }).catch(() => {});
check('kept anyway: the bar says one room to check', (await bar.count()) === 1 && (await bar.textContent()).includes('1 room to check'));
if (!(await page.locator('.measure-panel').count())) await bar.click();
const mark = page.locator('.mp-check');
await mark.waitFor({ timeout: 5000 }).catch(() => {});
check('…and so does its line in the list', ((await mark.textContent().catch(() => '')) ?? '').includes('The plan says'));
if (process.argv.includes('--shots')) await page.screenshot({ path: path.join(shots, 'check-list.png') });
await page.reload({ waitUntil: 'networkidle' });
const saved = await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('pt:v1:measure:')).map((k) => localStorage.getItem(k)).join(''));
check('…after a restart too', saved.includes('"check":{"planM2":17'));
await page.locator('.dash-card').first().click();
await page.locator('.pdf-canvas').first().waitFor();
await bar.waitFor({ timeout: 8000 }).catch(() => {});
if (!(await mark.count())) await bar.click();
await mark.getByRole('button').click();
await page.waitForTimeout(300);
check('It’s right takes the mark off', (await mark.count()) === 0 && (await bar.count()) === 0);
await page.waitForTimeout(500);
// Typed in, both the floor and the distance around: nothing left to check.
await page.getByRole('button', { name: 'Quick Area', exact: true }).click();
await page.waitForTimeout(800);
const again = await page.locator('.pdf-canvas').first().boundingBox();
Object.assign(layer, again);
await clickRoom(staff);
await staffBtn.click();
const aroundIn = page.locator('.qa-row', { hasText: 'Perimeter' }).locator('input');
await aroundIn.fill('55');
await aroundIn.press('Tab');
check('the distance around typed in: no note', (await around.count()) === 0);
await page.getByRole('button', { name: 'Keep this room' }).click();
await page.waitForTimeout(500);
check('…and nothing to check', (await bar.count()) === 0);
// A room with no size printed in it: the app says it can't check it.
const none = page.getByTestId('qa-nosize');
const [sx, sy] = toScreen(spare.x + spare.w * 0.8, spare.y + spare.h * 0.2);
await page.mouse.click(sx, sy);
await none.waitFor({ timeout: 8000 }).catch(() => {});
check('no size printed: it says it can’t check the room', ((await none.textContent().catch(() => '')) ?? '').includes('can’t check it') && (await page.locator('.qa-printed').count()) === 0);
if (process.argv.includes('--shots')) await page.screenshot({ path: path.join(shots, 'nosize-card.png') });
await page.getByRole('button', { name: 'Keep this room' }).click();
await page.waitForTimeout(400);
await bar.waitFor({ timeout: 5000 }).catch(() => {});
check('…and the room stays marked: one to check', (await bar.count()) === 1 && (await bar.textContent()).includes('1 room to check'));
if (!(await page.locator('.measure-panel').count())) await bar.click();
await mark.waitFor({ timeout: 5000 }).catch(() => {});
check('…its line says it wasn’t checked', ((await mark.textContent().catch(() => '')) ?? '').includes('Not checked'));
if (process.argv.includes('--shots')) await page.screenshot({ path: path.join(shots, 'nosize-list.png') });
await page.locator('.tb-price').first().click();
const onPrice = page.getByTestId('rooms-to-check');
await onPrice.waitFor({ timeout: 5000 }).catch(() => {});
check('…and so does the paint quote', ((await onPrice.textContent().catch(() => '')) ?? '').includes('1 Quick Area room hasn’t been checked'));
if (process.argv.includes('--shots')) await page.screenshot({ path: path.join(shots, 'nosize-quote.png') });
await page.keyboard.press('Escape');
await page.waitForTimeout(300);
await mark.getByRole('button').click();
await page.waitForTimeout(300);
check('It’s right takes that mark off too', (await bar.count()) === 0);
await page.locator('.tb-price').first().click();
await page.locator('.quote-modal').waitFor({ timeout: 5000 }).catch(() => {});
check('…and the note on the quote is gone', (await page.locator('.quote-modal').count()) === 1 && (await onPrice.count()) === 0);
await page.keyboard.press('Escape');
await page.waitForTimeout(300);
await page.getByRole('button', { name: 'Quick Area', exact: true }).click();
await page.waitForTimeout(600);
Object.assign(layer, await page.locator('.pdf-canvas').first().boundingBox());
await clickRoom(office);
check('the next room has a size: that note is gone', (await none.count()) === 0 && (await page.locator('.qa-printed').count()) === 1);
await page.getByRole('button', { name: 'Cancel' }).click();


await browser.close();
console.log('errors:', errors.length ? errors : 'none');
process.exit(errors.length ? 1 : 0);
