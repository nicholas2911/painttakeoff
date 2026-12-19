/* v0.8.8 work tools, in the app (friend set, page 5 at 1:75):
 *  - a new scale offers itself to the other sheets of the same size
 *  - Quick Area "keep going": the next room's click keeps the last one,
 *    Enter keeps the final one
 *  - Copy to other pages (same scale: same sizes; a page at 1:150: twice
 *    the lengths, four times the areas)
 *  - the crew work order: rooms, colours, paint, no prices
 *   node work-tools-app.mjs */
import { chromium } from 'playwright-core';
import { getDocument } from '../app/node_modules/pdfjs-dist/legacy/build/pdf.mjs';
import { skipDoubleCheck } from './helpers.mjs';

const EXE = (await import('./chrome.mjs')).chromePath();
const PDF = 'C:/Users/Nicholas/Desktop/coding/paint-takeoff/friend-examples/2 Drawings - Architectural.pdf';
const errors = [];
const check = (n, ok, d = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? `  (${d})` : ''}`); if (!ok) errors.push(n); };

const doc = await getDocument({ url: PDF, useSystemFonts: true }).promise;
const fp = doc.fingerprints[0];
const numPages = doc.numPages;
await doc.destroy();
const PPM_150 = 72 / 0.0254 / 150;

const browser = await chromium.launch({ executablePath: EXE });
const page = await browser.newPage({ viewport: { width: 1500, height: 950 } });
page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
await page.goto('http://localhost:5199/', { waitUntil: 'networkidle' });
// page 8 already has its own scale (1:150): it's never offered 1:75, and
// copies onto it follow 1:150
await page.evaluate(({ fp, ppm }) => {
  localStorage.clear();
  localStorage.setItem(`pt:v1:scale:${fp}:8`, JSON.stringify({ pointsPerMeter: ppm, verified: true, method: 'preset', axisCheckPassed: true, timestamp: 1 }));
}, { fp, ppm: PPM_150 });
await page.reload({ waitUntil: 'networkidle' });
await page.setInputFiles('input[type=file]', PDF);
await page.waitForSelector('.modal .np-input.big');
await page.fill('.np-input.big', 'Work Tools');
await page.locator('.np-input').nth(1).fill('Acme Builders');
await page.getByRole('button', { name: 'Create project' }).click();
await page.waitForSelector('.picker-modal');
await page.locator('.picker-footer .go-button').click();
await page.waitForFunction(() => document.querySelector('.pdf-canvas')?.width > 400, null, { timeout: 60000 });
await page.fill('.page-input', '5');
await page.locator('.page-input').blur();
await page.waitForTimeout(1000);
const ls = (k) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null'), k);

// ---------- one scale for the same-size sheets ----------
await page.selectOption('.preset-select', '1:75');
await page.waitForSelector('.modal');
await skipDoubleCheck(page);
const offer = page.locator('.step-bar', { hasText: 'Same scale on the other sheets?' });
await offer.waitFor({ timeout: 20000 }).catch(() => {});
const offerText = (await offer.count()) ? await offer.textContent() : '';
console.log('  offer:', offerText);
check('a new scale is offered to the other sheets', !!offerText);
const nOffered = parseInt(/(\d+) other sheet/.exec(offerText ?? '')?.[1] ?? '0', 10);
await page.getByRole('button', { name: /^Use on \d+ sheet/ }).click();
await page.waitForTimeout(300);
const scaled = [];
for (let p = 1; p <= numPages; p++) {
  const s = await ls(`pt:v1:scale:${fp}:${p}`);
  if (s?.copiedFrom === 5) scaled.push(p);
}
console.log('  sheets given 1:75:', scaled.join(', '));
check('"Use on N sheets" sets them all', scaled.length === nOffered && nOffered > 0, `${scaled.length} of ${nOffered}`);
check('…not the page that had its own scale', !scaled.includes(8) && Math.abs((await ls(`pt:v1:scale:${fp}:8`)).pointsPerMeter - PPM_150) < 1e-6);
check('…and the offer goes away', (await offer.count()) === 0);
check('the offer names the sheets', /\(([^)]+)\)/.test(offerText ?? '') && scaled.every((p) => (offerText ?? '').includes(`Page ${p}`)));
check('copied scales are marked not checked', await (async () => {
  for (const p of scaled) if ((await ls(`pt:v1:scale:${fp}:${p}`)).verified !== false) return false;
  return scaled.length > 0;
})());
check('the scale badge on a copied sheet reads 1:75', await (async () => {
  if (!scaled.length) return false;
  await page.fill('.page-input', String(scaled[0]));
  await page.locator('.page-input').blur();
  await page.waitForTimeout(800);
  const t = await page.locator('.scale-badge').textContent();
  await page.fill('.page-input', '5');
  await page.locator('.page-input').blur();
  await page.waitForTimeout(1000);
  console.log('  badge on a copied sheet:', t);
  // Either still borrowed ("Scale from …") or confirmed by the dimensions
  // written on that sheet.
  return /1:75/.test(t ?? '') && /Scale from .+ check|Scale is set ✓/.test(t ?? '');
})());

// ---------- Quick Area: keep going ----------
await page.locator('.unit-toggle button', { hasText: 'ft & in' }).click();
const REF_BOX = { x: 228.75, y: 214, width: 1042.5, height: 695 };
const box = await page.locator('.viewer canvas').first().boundingBox();
const at = ([x, y]) => [box.x + ((x - REF_BOX.x) / REF_BOX.width) * box.width, box.y + ((y - REF_BOX.y) / REF_BOX.height) * box.height];
const mainCount = async () => ((await ls(`pt:v1:measure:${fp}:5`)) ?? []).length;
await page.keyboard.press('a');
await page.waitForTimeout(300);
await page.mouse.click(...at([620, 400])); // hobby room
await page.waitForSelector('.qa-card', { timeout: 15000 });
await page.waitForTimeout(400);
const keep = page.getByLabel(/Keep going/);
check('keep going is off by default', !(await keep.isChecked()));
await keep.check();
await page.locator('.qa-card input[type=number]').nth(2).fill('9'); // ceiling 9 ft
await page.waitForTimeout(150);
check('nothing kept yet', (await mainCount()) === 0);
await page.mouse.click(...at([735, 330])); // office 3
await page.waitForTimeout(1500);
check('clicking the next room keeps the last one', (await mainCount()) === 1);
const name2 = await page.locator('.qa-name').inputValue();
check('the next room gets the next name', name2 === 'Room 2', name2);
const h2 = await page.locator('.qa-card input[type=number]').nth(2).inputValue();
check('…and the ceiling height you set', parseFloat(h2) === 9, h2);
const inside = at([729, 323]);
await page.mouse.click(...inside); // inside the same room: refills, keeps nothing
await page.waitForTimeout(1200);
check('a click inside the same room keeps nothing', (await mainCount()) === 1);
await page.keyboard.press('Enter');
await page.waitForTimeout(400);
const kept = (await ls(`pt:v1:measure:${fp}:5`)) ?? [];
check('Enter keeps the last room', kept.length === 2 && (await page.locator('.qa-card').count()) === 0, kept.map((m) => m.label).join(', '));
check('kept rooms have the 9 ft ceiling', kept.every((m) => Math.abs(m.wallHeightM - 9 * 0.3048) < 1e-6));
check('keep going is remembered', (await page.evaluate(() => localStorage.getItem('pt:v1:qa-keep-going'))) === '1');
await page.keyboard.press('v');

// ---------- copy to other pages ----------
const target = scaled.find((p) => p !== 5) ?? 6;
await page.getByRole('button', { name: /Measurements/ }).click();
await page.waitForSelector('.measure-panel');
await page.getByRole('button', { name: 'Copy to other pages…' }).click();
await page.waitForSelector('.copy-list');
const rows = page.locator('.copy-row');
check('every other page is listed', (await rows.count()) === numPages - 1, `${await rows.count()}`);
const row8 = rows.filter({ hasText: /1:150/ });
check('page at another scale says sizes follow it', (await row8.count()) === 1);
const goBtn = page.locator('.modal .go-button');
check('copy is off until a page is picked', await goBtn.isDisabled());
await rows.nth(target > 5 ? target - 2 : target - 1).locator('input').check();
await row8.locator('input').check();
check('button counts the pages', /Copy to 2 pages/.test((await goBtn.textContent()) ?? ''));
await goBtn.click();
await page.waitForTimeout(400);
const src = (await ls(`pt:v1:measure:${fp}:5`)) ?? [];
const onT = (await ls(`pt:v1:measure:${fp}:${target}`)) ?? [];
const on8 = (await ls(`pt:v1:measure:${fp}:8`)) ?? [];
check(`copied onto page ${target}`, onT.length === 2 && onT.every((m, i) => m.id !== src[i].id && m.label === src[i].label));
check('same scale: same sizes', onT.every((m, i) => Math.abs(m.floorAreaM2 - src[i].floorAreaM2) < 1e-9));
check('1:150 page: areas ×4, walls ×2', on8.length === 2 && on8.every((m, i) => Math.abs(m.floorAreaM2 / src[i].floorAreaM2 - 4) < 1e-6 && Math.abs(m.perimeterM / src[i].perimeterM - 2) < 1e-6));
check('source page unchanged', src.length === 2);

// ---------- crew work order ----------
await page.getByRole('button', { name: 'Quote' }).click();
await page.waitForSelector('.quote-modal');
await page.getByRole('button', { name: 'Work order' }).click();
const wo = page.locator('.work-order-doc');
await wo.waitFor();
const text = (await wo.textContent()) ?? '';
check('work order opens', text.includes('WORK ORDER') && text.includes('Work Tools') && text.includes('Acme Builders'));
check('lists the rooms by sheet', (await page.locator('.wo-sheet').count()) === 3 && (text.match(/Room 1/g) ?? []).length === 3);
check('no prices on it', !/\$/.test(text));
check('says what paint to bring', text.includes('Paint to bring') && /gal/.test(text));
const notes = page.getByRole('textbox', { name: 'Notes for the crew' });
await notes.click();
await page.keyboard.type('Side door code 4411. Protect the hardwood.');
await page.locator('.inv-title').click();
await page.waitForTimeout(200);
await page.getByRole('button', { name: 'Close' }).click();
await page.getByRole('button', { name: 'Quote' }).click();
await page.getByRole('button', { name: 'Work order' }).click();
await wo.waitFor();
check('crew notes are kept', ((await notes.textContent()) ?? '').includes('Protect the hardwood'));
await page.screenshot({ path: 'work-order.png' });

await browser.close();
console.log(errors.length ? `\n${errors.length} FAILED\n${errors.join('\n')}` : '\nALL PASS');
process.exit(errors.length ? 1 : 0);
