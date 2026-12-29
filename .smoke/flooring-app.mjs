/* Tool Box phase 4, in the app: Flooring & Tile on next to Paint and
 * Walls & Ceilings (three tabs).
 *  - the Flooring tab's step bar: Floor and Tile wall, with its own hint
 *  - floors and tile walls are drawn once and priced only by Flooring:
 *    Paint's and Walls' prices don't move, and their rows get no pickers
 *  - finish codes on list rows and in the right-click menu
 *  - a Quick Area room counts as a floor (default finish), its door takes
 *    base off and adds a transition
 *  - the estimate, floor finishes and rates windows; its own invoice
 *  - shortcuts list, toolbar fit with three tabs, tab kept on restart
 *   node flooring-app.mjs [--shots] */
import { checkClientCopy } from './client-copy.mjs';
import fs from 'node:fs';
import { chromium } from './browser.mjs';
import { getDocument } from '../app/node_modules/pdfjs-dist/legacy/build/pdf.mjs';
import { reopenProject, skipDoubleCheck } from './helpers.mjs';
import { answer } from './fresh.mjs';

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
await page.goto(process.env.PT_URL ?? 'http://localhost:5199/', { waitUntil: 'networkidle' });
await page.evaluate((accepted) => {
  localStorage.clear();
  localStorage.setItem('pt:v1:tools-on', JSON.stringify(['walls', 'flooring']));
  // One price still missing, asked for once there are carpet stairs.
  localStorage.setItem('pt:v1:mine:flooring', JSON.stringify(accepted.filter((x) => x !== 'stairs.softPerHr')));
}, JSON.parse(JSON.parse(fs.readFileSync('accepted-prices.json', 'utf8'))['pt:v1:mine:flooring']));
await page.reload({ waitUntil: 'networkidle' });

const KEY = `pt:v1:measure:${fp}:5`;
const ls = (k) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null'), k);
const text = async (sel) => ((await page.locator(sel).first().textContent().catch(() => '')) ?? '').replace(/\s+/g, ' ');
const bar = '.statusbar .totals-bar';
const money = (s) => Number((s.match(/\$([\d,]+(?:\.\d\d)?)/)?.[1] ?? 'NaN').replace(/,/g, ''));
const tabs = page.locator('.tool-tabs [role=tab]');
const tab = async (name) => {
  await tabs.filter({ hasText: name }).click();
  await page.waitForTimeout(300);
};

// ---------- Home with three tools ----------
const yours = await page.locator('.dash-tools .tool-card:not(.tool-card-add) strong').allTextContents();
check('Home: your tools are Paint, Walls & Ceilings and Flooring & Tile', yours.join() === 'Paint,Walls & Ceilings,Flooring & Tile', yours.join('|'));
check('…and the tools left out are offered as hidden', /\d hidden/.test((await page.locator('.tool-card-add').textContent()) ?? ''));

// ---------- a project ----------
await page.setInputFiles('input[type=file]', PDF);
await page.waitForSelector('.modal .np-input.big');
await page.fill('.np-input.big', 'Floors Job');
await page.getByRole('button', { name: 'Create project' }).click();
await page.waitForSelector('.picker-modal');
await page.locator('.picker-footer .go-button').click();
await page.waitForFunction(() => document.querySelector('.pdf-canvas')?.width > 400, null, { timeout: 60000 });
await page.fill('.page-input', '5');
await page.locator('.page-input').blur();
await page.waitForTimeout(900);
await page.selectOption('.preset-select', '1:75');
await page.waitForSelector('.modal');
await skipDoubleCheck(page);
await page.locator('.step-bar button', { hasText: 'No thanks' }).click().catch(() => {});
await page.locator('.unit-toggle button', { hasText: 'ft & in' }).click();

check('three tools on: three tabs', (await tabs.allTextContents()).join() === 'Paint,Walls & Ceilings,Flooring & Tile');

// ---------- a wall on the Paint tab, for the other tools' prices ----------
const box = await page.locator('.viewer canvas').first().boundingBox();
const at = (x, y) => [box.x + x, box.y + y];
await page.keyboard.press('m');
await page.waitForTimeout(300);
await page.mouse.click(...at(120, box.height - 60));
await page.mouse.click(...at(420, box.height - 60));
await page.mouse.dblclick(...at(420, box.height - 60));
await page.waitForTimeout(500);
await page.keyboard.press('Escape');
await page.keyboard.press('v');
await page.waitForTimeout(300);
const paintPrice = money(await text(bar));
await tab('Walls & Ceilings');
const wallsPrice = money(await text(bar));
check('Paint and Walls price the wall', paintPrice > 0 && wallsPrice > 0, `${paintPrice} ${wallsPrice}`);

// ---------- the Flooring tab ----------
await tab('Flooring & Tile');
check('Flooring tab is active and remembered', (await page.evaluate(() => localStorage.getItem('pt:v1:tool-tab'))) === 'flooring');
check('…the toolbar button says Estimate', (await page.locator('.tb-main-label', { hasText: /^Estimate$/ }).count()) === 1);
check('…the wall adds nothing to its bar', !/\$/.test(await text(bar)) || money(await text(bar)) === 0, await text(bar));
await page.keyboard.press('m');
await page.waitForTimeout(300);
const fkinds = await page.locator('.kind-picker button').allTextContents();
check('…the step bar has Floor and Tile wall', fkinds.join() === 'Floor,Tile wall', fkinds.join('|'));
check('…under a Flooring label', (await text('.kind-picker-label')) === 'Flooring');
check('…Floor is picked (the Paint tab\'s Wall isn\'t a Flooring choice)', (await text('.kind-picker button.active')) === 'Floor');
check('…with Flooring\'s own hint', /Quick Area count as floors too/.test(await text('.step-bar')));

// a floor: four corners
await page.mouse.click(...at(500, 200));
await page.mouse.click(...at(700, 200));
await page.mouse.click(...at(700, 360));
await page.mouse.dblclick(...at(500, 360));
await page.waitForTimeout(500);
// a tile wall
await page.locator('.kind-picker button', { hasText: 'Tile wall' }).click();
await page.mouse.click(...at(500, 420));
await page.mouse.click(...at(620, 420));
await page.mouse.dblclick(...at(620, 420));
await page.waitForTimeout(500);
await page.keyboard.press('Escape');
await page.keyboard.press('v');
await page.waitForTimeout(300);
let items = (await ls(KEY)) ?? [];
const floor = items.find((m) => m.kind === 'ceiling' && m.purpose === 'floor');
const tw = items.find((m) => m.kind === 'length' && m.purpose === 'tilewall');
check('a floor was drawn (a shape, purpose floor)', !!floor && floor.label === 'Floor 1', JSON.stringify(floor?.label));
check('a tile wall was drawn (a run with a height)', !!tw && tw.label === 'Tile wall 1' && tw.wallHeightM > 0);
const fBar = await text(bar);
console.log('  Flooring bar:', fBar);
check('Flooring bar: floors, tile walls, base and a price', /floors [\d,]+ sq ft/.test(fBar) && /tile walls [\d,]+ sq ft/.test(fBar) && /base /.test(fBar) && money(fBar) > 0);

// ---------- the other tools don't price them ----------
await tab('Paint');
check('Paint\'s price is unchanged by floors and tile walls', money(await text(bar)) === paintPrice, `${money(await text(bar))} vs ${paintPrice}`);
if (!(await page.locator('.mp-row').count())) {
  await page.getByRole('button', { name: /^Measurements/ }).first().click();
  await page.waitForTimeout(400);
}
check('…the floor shows in the list under Flooring', /Flooring/.test(await text('.measure-panel')) && (await page.locator('.mp-row', { hasText: 'Floor 1' }).count()) === 1);
check('…with no paint code picker on it', (await page.locator('select[aria-label="Paint code for Floor 1"]').count()) === 0);
check('…nor a Walls or Flooring picker (those are on their own tabs)', (await page.locator('select[aria-label="Wall type for Floor 1"], select[aria-label="Floor finish for Floor 1"]').count()) === 0);
await tab('Walls & Ceilings');
check('Walls & Ceilings\' price is unchanged too', money(await text(bar)) === wallsPrice, `${money(await text(bar))} vs ${wallsPrice}`);
await page.keyboard.press('m');
await page.waitForTimeout(300);
check('…its step bar falls back to Wall', (await text('.kind-picker button.active')) === 'Wall');
await page.keyboard.press('Escape');
await page.keyboard.press('v');

// ---------- finish codes on rows and in the menu ----------
await tab('Flooring & Tile');
check('the list shows the finishes bar', /5 floor finishes/.test(await text('.mp-codes')));
const fSel = page.locator('select[aria-label="Floor finish for Floor 1"]');
const tSel = page.locator('select[aria-label="Floor finish for Tile wall 1"]');
check('the floor row has a finish picker showing the default (LVP-1)', (await fSel.count()) === 1 && /\(LVP-1\)/.test((await fSel.locator('option').first().textContent()) ?? ''));
const tOpts = await tSel.locator('option').allTextContents();
check('the tile wall offers wall tile only (T-2) and None', tOpts.join() === '(T-2),T-2,None', tOpts.join('|'));
await fSel.selectOption({ label: 'CPT-1' });
await page.waitForTimeout(300);
items = (await ls(KEY)) ?? [];
check('…picking CPT-1 tags the floor (m.tools.flooring.code)', items.find((m) => m.id === floor?.id)?.tools?.flooring?.code === 'fc-cpt');
const menu = page.locator('.measure-menu');
await page.locator('.mp-row', { hasText: 'Floor 1' }).first().click({ button: 'right' });
await menu.waitFor({ timeout: 3000 }).catch(() => {});
check('right-click menu has floor finish chips', /Floor finish/.test((await menu.textContent()) ?? ''));
await menu.locator('.mm-chips button', { hasText: /^T-1$/ }).click();
await page.waitForTimeout(300);
items = (await ls(KEY)) ?? [];
check('…choosing T-1 retags it', items.find((m) => m.id === floor?.id)?.tools?.flooring?.code === 'fc-t1');
if (SHOTS) { await page.keyboard.press('Escape'); await page.locator('.viewer canvas').first().click({ position: { x: 60, y: 60 } }).catch(() => {}); await page.waitForTimeout(400); await page.screenshot({ path: 'flooring-list.png' }); }

// ---------- a Quick Area room with a door (seeded), then a restart ----------
items = (await ls(KEY)) ?? [];
const SQFT = 0.09290304;
items.push(
  { id: 'room-1', kind: 'area', label: 'Bedroom', floorAreaM2: 180 * SQFT, perimeterM: 54 * 0.3048, wallHeightM: 8 * 0.3048, wallAreaM2: 54 * 8 * SQFT, cutouts: [], createdAt: 2 },
  { id: 'room-2', kind: 'area', label: 'Family room', floorAreaM2: 320 * SQFT, perimeterM: 72 * 0.3048, wallHeightM: 8 * 0.3048, wallAreaM2: 72 * 8 * SQFT, cutouts: [], tools: { flooring: { code: 'fc-cpt' } }, createdAt: 2.5 },
  { id: 'door-1', kind: 'opening', label: 'D1', openType: 'door', point: { x: 10, y: 10 }, sfM2: 21 * SQFT, assignedTo: 'room-1', createdAt: 3 },
);
await page.evaluate(([k, v]) => localStorage.setItem(k, JSON.stringify(v)), [KEY, items]);
await page.reload({ waitUntil: 'networkidle' });
await reopenProject(page);
await page.waitForTimeout(300);
check('after a restart the Flooring tab is still showing', (await page.locator('.tool-tabs .active').textContent().catch(() => '')) === 'Flooring & Tile');
await page.fill('.page-input', '5');
await page.locator('.page-input').blur();
await page.waitForTimeout(900);
if (!(await page.locator('.mp-row').count())) {
  await page.getByRole('button', { name: /^Measurements/ }).first().click();
  await page.waitForTimeout(400);
}
check('the room gets a finish picker (default LVP-1)', /\(LVP-1\)/.test((await page.locator('select[aria-label="Floor finish for Bedroom"] option').first().textContent({ timeout: 3000 }).catch(() => '')) ?? ''), (await text('.measure-panel')).slice(0, 300));

// ---------- the estimate ----------
await page.keyboard.press('q');
const est = page.locator('[aria-label="Flooring & Tile estimate"]');
await est.waitFor({ timeout: 3000 }).catch(() => {});
check('Q on the Flooring tab opens the estimate', await est.isVisible());
const estText = ((await est.textContent()) ?? '').replace(/\s+/g, ' ');
check('…the finish schedule lists the room, floor and tile wall', /Bedroom room/.test(estText) && /Floor 1 floor/.test(estText) && /Tile wall 1 tile wall/.test(estText));
check('…scopes: hard flooring, tile, base, transitions', /Hard flooring/.test(estText) && /Tile/.test(estText) && /Base/.test(estText) && /Transitions/.test(estText));
check('…materials: LVP cartons, T-1 tile, thinset, grout, wood base, a transition strip', /LVP-1 Luxury vinyl plank, 20 sq ft carton/.test(estText) && /T-1 /.test(estText) && /Thinset/.test(estText) && /Grout/.test(estText) && /Wood base, 16 ft length/.test(estText) && /Transition strip/.test(estText));
check('…the room\'s base is 51 ft (54 less a 3 ft door)', /Bedroom room.*?51 ft/.test(estText));
const estPrice = money((await page.locator('[data-testid=flooring-price]').textContent()) ?? '');
check('…its price matches the bar', Math.round(estPrice) === Math.round(money(await text(bar))), `${estPrice} vs ${money(await text(bar))}`);
if (SHOTS) {
  await page.waitForTimeout(600);
  await page.screenshot({ path: 'flooring-estimate.png' });
  await est.locator('.invoice-doc').evaluate((el) => el.scrollTo(0, 600));
  await page.waitForTimeout(300);
  await page.screenshot({ path: 'flooring-estimate-2.png' });
}

await est.getByRole('button', { name: 'Floor finishes…' }).click();
const codesWin = page.locator('.floorcodes-modal');
await codesWin.waitFor({ timeout: 3000 }).catch(() => {});
check('Floor finishes… opens the finish schedule', await codesWin.isVisible());
check('…four floor finishes and one wall tile', (await codesWin.locator('table[aria-label="Floor finishes"] tbody tr').count()) === 4 && (await codesWin.locator('table[aria-label="Wall tile"] tbody tr').count()) === 1);
const t1Price = codesWin.locator('table[aria-label="Floor finishes"] tbody tr').nth(1).locator('.wt-inches input').first();
await t1Price.fill('9');
await t1Price.blur();
await page.waitForTimeout(200);
const savedCodes = await page.evaluate(() => {
  const k = Object.keys(localStorage).find((x) => x.startsWith('pt:v1:floorcodes:'));
  return k ? JSON.parse(localStorage.getItem(k)) : null;
});
check('…edits save to the project', savedCodes?.find((c) => c.code === 'T-1')?.price === 9);
if (SHOTS) { await page.waitForTimeout(500); await page.screenshot({ path: 'flooring-codes.png' }); }
await codesWin.getByRole('button', { name: '+ Add stairs' }).click();
const stairRow = codesWin.locator('table[aria-label="Stairs"] tbody tr').first();
await stairRow.getByLabel('Steps', { exact: true }).fill('14');
await stairRow.getByLabel('Flights', { exact: true }).fill('2');
await stairRow.getByLabel('Flights', { exact: true }).blur();
await page.waitForTimeout(200);
const savedStairs = await page.evaluate(() => JSON.parse(localStorage.getItem(Object.keys(localStorage).find((x) => x.startsWith('pt:v1:floorstairs:')) ?? '') ?? 'null'));
check('+ Add stairs: typed steps are saved with the project', savedStairs?.length === 1 && savedStairs[0].steps === 14 && savedStairs[0].qty === 2, JSON.stringify(savedStairs));
if (process.env.FLOOR_SHOTS) { await stairRow.scrollIntoViewIfNeeded(); await page.waitForTimeout(400); await page.screenshot({ path: `${process.env.FLOOR_SHOTS}/floor-stairs-window.png` }); }
await page.keyboard.press('Escape');
await page.waitForTimeout(200);
check('Esc closes the finishes window only, even when the estimate behind it turned into questions', !(await codesWin.isVisible()) && (await page.locator('.price-questions').isVisible()));
check('…which asks for the stairs’ speed and nothing else', (await answer(page, () => 6)) === 1);
await page.locator('.price-questions .go-button').click();
await est.waitFor();
check('the estimate lists the stairs: 28 steps, off the roll', /28/.test(await text('[aria-label="Flooring & Tile estimate"] table[aria-label="Stairs"] tbody tr')) && /ft of the 12 ft roll/.test(await text('[aria-label="Flooring & Tile estimate"] table[aria-label="Stairs"] tbody tr')), await text('[aria-label="Flooring & Tile estimate"] table[aria-label="Stairs"] tbody tr'));
check('…and has a Stairs line in the price', /Stairs.*28 steps/.test((await est.textContent()) ?? ''));
const pics = page.locator('.roll-pictures .roll-card');
check('strips and seams: the carpet room has its picture and cut list', (await pics.count()) === 1 && /1 seam, 16′/.test(await text('.roll-card')) && /Cut \d+ ×/.test(await text('.roll-card')));
if (process.env.FLOOR_SHOTS) {
  await page.locator('.roll-card').scrollIntoViewIfNeeded();
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${process.env.FLOOR_SHOTS}/floor-estimate-stairs.png` });
}
const estPrice2 = money((await page.locator('[data-testid=flooring-price]').textContent()) ?? '');
check('a dearer tile raises the estimate', estPrice2 > estPrice, `${estPrice} → ${estPrice2}`);

await est.getByRole('button', { name: 'Rates…' }).click();
const rates = page.locator('.flooring-pricebook');
await rates.waitFor({ timeout: 3000 }).catch(() => {});
check('Rates… opens the Flooring & Tile rates', (await rates.isVisible()) && /Labour rate/.test((await rates.textContent()) ?? ''));
const labour = rates.locator('label', { hasText: 'Labour rate ($/hr)' }).locator('input');
await labour.fill('90');
await labour.blur();
await page.waitForTimeout(200);
check('…saved for every job', (await ls('pt:v1:flooring-pricebook'))?.labourRate === 90);
if (SHOTS) { await page.waitForTimeout(500); await page.screenshot({ path: 'flooring-rates.png' }); }
await rates.getByRole('button', { name: 'Done' }).click();
await page.waitForTimeout(200);
const estPrice3 = money((await page.locator('[data-testid=flooring-price]').textContent()) ?? '');
check('a higher labour rate raises the estimate', estPrice3 > estPrice2, `${estPrice2} → ${estPrice3}`);

await checkClientCopy({ page, est, trade: 'Flooring & Tile', id: 'flooring', check });
await est.getByRole('button', { name: 'Create invoice' }).click();
await page.waitForSelector('.invoice-modal', { timeout: 3000 }).catch(() => {});
const inv = ((await page.locator('.invoice-modal').first().textContent()) ?? '').replace(/\s+/g, ' ');
check('the invoice takes the estimate\'s scopes', /Hard flooring/.test(inv) && /Tile/.test(inv) && /Base/.test(inv), inv.slice(0, 160));
const invKeys = await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('pt:v1:invoices:')));
check('…kept as Flooring\'s own invoice', invKeys.some((k) => k.endsWith(':flooring')), invKeys.join());
await page.locator('.invoice-modal').getByRole('button', { name: 'Close', exact: true }).click();
await page.waitForTimeout(300);

// ---------- shortcuts list ----------
await page.keyboard.press('?');
await page.waitForSelector('.shortcuts-modal', { timeout: 3000 }).catch(() => {});
const sc = ((await page.locator('.shortcuts-modal').textContent()) ?? '').replace(/\s+/g, ' ');
check('shortcuts list: Q on each tab', /\(Paint tab\)/.test(sc) && /\(Walls & Ceilings tab\)/.test(sc) && /Open the estimate \(Flooring & Tile tab\)/.test(sc));
await page.keyboard.press('Escape');

// ---------- small window: three tabs still fit ----------
await page.setViewportSize({ width: 1100, height: 760 });
await page.waitForTimeout(400);
const fits = await page.evaluate(() => {
  const tb = document.querySelector('.toolbar');
  const t = document.querySelector('.tool-tabs')?.getBoundingClientRect();
  return { scroll: tb ? tb.scrollWidth - tb.clientWidth : -1, tabsRight: t?.right ?? 0, width: innerWidth };
});
check('at 1100 px the toolbar fits with three tabs', fits.scroll <= 1 && fits.tabsRight <= fits.width, JSON.stringify(fits));
if (SHOTS) await page.screenshot({ path: 'flooring-toolbar-1100.png', clip: { x: 0, y: 0, width: 1100, height: 120 } });
await page.setViewportSize({ width: 1500, height: 950 });

// ---------- Home card ----------
await page.locator('button[title="Back to your projects"]').first().click().catch(() => {});
await page.waitForSelector('.dash-card', { timeout: 10000 }).catch(() => {});
const card = await text('.dash-card');
check('the project card has every tool\'s line', /net walls/.test(card) && /of wall/.test(card) && /of floor/.test(card), card);

await browser.close();
console.log(errors.length ? `\n${errors.length} FAILED:\n${errors.join('\n')}` : '\nALL PASS');
if (errors.length) process.exitCode = 1;
