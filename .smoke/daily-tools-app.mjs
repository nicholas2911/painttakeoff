/* v0.9 everyday tools, in the app (friend set, page 5 at 1:75):
 *  - running totals bar (this page + job + $)
 *   node daily-tools-app.mjs */
import { chromium } from 'playwright-core';
import { getDocument } from '../app/node_modules/pdfjs-dist/legacy/build/pdf.mjs';
import { skipDoubleCheck } from './helpers.mjs';

const EXE = (await import('./chrome.mjs')).chromePath();
const PDF = 'C:/Users/Nicholas/Desktop/coding/paint-takeoff/friend-examples/2 Drawings - Architectural.pdf';
const errors = [];
const check = (n, ok, d = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? `  (${d})` : ''}`); if (!ok) errors.push(n); };
const SHOTS = process.argv.includes('--shots');

const doc = await getDocument({ url: PDF, useSystemFonts: true }).promise;
const fp = doc.fingerprints[0];
await doc.destroy();

const browser = await chromium.launch({ executablePath: EXE });
const page = await browser.newPage({ viewport: { width: 1500, height: 950 } });
page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
page.on('dialog', (d) => d.accept());
await page.goto('http://localhost:5199/', { waitUntil: 'networkidle' });
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: 'networkidle' });
await page.setInputFiles('input[type=file]', PDF);
await page.waitForSelector('.modal .np-input.big');
await page.fill('.np-input.big', 'Daily Tools');
await page.getByRole('button', { name: 'Create project' }).click();
await page.waitForSelector('.picker-modal');
await page.locator('.picker-footer .go-button').click();
await page.waitForFunction(() => document.querySelector('.pdf-canvas')?.width > 400, null, { timeout: 60000 });
const gotoPage = async (n) => {
  await page.fill('.page-input', String(n));
  await page.locator('.page-input').blur();
  await page.waitForTimeout(900);
};
await gotoPage(5);
const ls = (k) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null'), k);
const bar = page.locator('.statusbar .totals-bar');

check('totals bar says nothing measured yet', /Nothing measured yet/.test((await bar.textContent()) ?? ''));

await page.selectOption('.preset-select', '1:75');
await page.waitForSelector('.modal');
await skipDoubleCheck(page);
await page.locator('.step-bar button', { hasText: 'No thanks' }).click().catch(() => {});
await page.locator('.unit-toggle button', { hasText: 'ft & in' }).click();

// one Quick Area room (the hobby room)
const REF_BOX = { x: 228.75, y: 214, width: 1042.5, height: 695 };
const box = await page.locator('.viewer canvas').first().boundingBox();
const at = ([x, y]) => [box.x + ((x - REF_BOX.x) / REF_BOX.width) * box.width, box.y + ((y - REF_BOX.y) / REF_BOX.height) * box.height];
await page.keyboard.press('a');
await page.waitForTimeout(300);
await page.mouse.click(...at([620, 400]));
await page.waitForSelector('.qa-card', { timeout: 15000 });
await page.waitForTimeout(400);
await page.keyboard.press('Enter');
await page.waitForTimeout(500);
const rooms = (await ls(`pt:v1:measure:${fp}:5`)) ?? [];
check('a room was kept', rooms.length === 1, String(rooms.length));
const room = rooms[0];
if (room) {
  const ratio = room.perimeterM / (4 * Math.sqrt(room.floorAreaM2));
  check('hobby room perimeter is sane for its area (≤ 1.35× a square room)', ratio <= 1.35, `${(room.perimeterM * 3.28084).toFixed(0)} ft around, ${(room.floorAreaM2 * 10.7639).toFixed(0)} sq ft, ${ratio.toFixed(2)}×`);
}

const barText = (await bar.textContent()) ?? '';
console.log('  bar:', barText);
check('totals bar shows this page', /Page 5:.*walls [\d,]+ sq ft/.test(barText));
check('totals bar shows the job', /Job:.*walls [\d,]+ sq ft/.test(barText));
check('totals bar shows a price', /≈ \$[\d,]+/.test(barText));
await page.locator('.totals-bar .tb-price').click();
check('the price opens the quote', await page.locator('.quote-modal, .quote-view, .invoice-modal').first().isVisible().catch(() => false));
await page.getByRole('button', { name: 'Close', exact: true }).click();
await page.waitForTimeout(300);
if (SHOTS) await page.screenshot({ path: 'totals-bar.png', clip: { x: 0, y: 900, width: 1500, height: 50 } });

// ---------- right-click menu ----------
const menu = page.locator('.measure-menu');
await page.keyboard.press('v');
await page.waitForTimeout(200);
await page.mouse.click(...at([620, 400]), { button: 'right' });
await menu.waitFor({ timeout: 3000 }).catch(() => {});
check('right-click on a room opens its menu', (await menu.count()) === 1 && /Room/.test((await menu.textContent()) ?? ''));
await menu.locator('.mm-name').fill('Hobby room');
await menu.locator('.mm-name').press('Enter');
await page.waitForTimeout(300);
check('…rename from the menu', ((await ls(`pt:v1:measure:${fp}:5`)) ?? [])[0]?.label === 'Hobby room');
check('…and the menu closes', (await menu.count()) === 0);
const view0 = await page.locator('.zoom-label, .zoom-pct').first().textContent().catch(() => '');
await page.mouse.click(...at([620, 400]), { button: 'right' });
await menu.getByRole('menuitem', { name: 'Zoom to it' }).click();
await page.waitForTimeout(600);
const view1 = await page.locator('.zoom-label, .zoom-pct').first().textContent().catch(() => '');
check('Zoom to it changes the zoom', view0 !== view1, `${view0} → ${view1}`);
await page.locator('.tb-group button[title*="Fit"], button:has-text("Fit")').first().click().catch(() => {});
await page.waitForTimeout(600);

// a wall run → trim from the menu, then delete from the list's menu
await page.keyboard.press('m');
await page.waitForTimeout(300);
const box2 = await page.locator('.viewer canvas').first().boundingBox();
await page.mouse.click(box2.x + 120, box2.y + box2.height - 60);
await page.mouse.click(box2.x + 320, box2.y + box2.height - 60);
await page.mouse.dblclick(box2.x + 320, box2.y + box2.height - 60);
await page.waitForTimeout(500);
await page.keyboard.press('Escape');
await page.keyboard.press('v');
await page.waitForTimeout(300);
let items = (await ls(`pt:v1:measure:${fp}:5`)) ?? [];
const wall = items.find((m) => m.kind === 'length');
check('a wall run was drawn', !!wall, String(items.length));
await page.mouse.click(box2.x + 220, box2.y + box2.height - 60, { button: 'right' });
await menu.waitFor({ timeout: 3000 }).catch(() => {});
await menu.getByRole('menuitem', { name: /as trim/ }).click().catch(() => {});
await page.waitForTimeout(300);
items = (await ls(`pt:v1:measure:${fp}:5`)) ?? [];
check('…switched to trim from the menu', items.find((m) => m.id === wall?.id)?.purpose === 'trim');
const row = page.locator('.mp-row', { hasText: wall?.label ?? '@@' }).first();
if (!(await row.count())) {
  await page.getByRole('button', { name: /^Measurements/ }).first().click();
  await page.waitForTimeout(400);
}
if (await row.count()) {
  await row.click({ button: 'right' });
  await menu.waitFor({ timeout: 3000 }).catch(() => {});
  await menu.getByRole('menuitem', { name: 'Delete' }).click();
  await page.waitForTimeout(300);
  items = (await ls(`pt:v1:measure:${fp}:5`)) ?? [];
  check('…deleted from the list row menu', !items.some((m) => m.id === wall?.id));
} else check('the wall shows in the Measurements list', false);

console.log(errors.length ? `\nFAILED: ${errors.join(' | ')}` : '\nALL PASS');
await browser.close();
process.exitCode = errors.length ? 1 : 0;
