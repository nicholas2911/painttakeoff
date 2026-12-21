/* Tool Box phase 3, in the app: Walls & Ceilings switched on next to Paint.
 *  - tool tabs (Paint · Walls & Ceilings) only when two tools are on
 *  - a wall measured once is priced by both tools
 *  - the tab decides the toolbar button, Q, the totals bar and the step bar
 *  - wall types on list rows and in the right-click menu (Paint's data kept)
 *  - the estimate, wall types and rates windows; Esc closes the top one
 *  - the invoice from the estimate; shortcuts list; Home; tab kept on restart
 *   node walls-app.mjs [--shots] */
import { chromium } from 'playwright-core';
import { getDocument } from '../app/node_modules/pdfjs-dist/legacy/build/pdf.mjs';
import { reopenProject, skipDoubleCheck } from './helpers.mjs';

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
await page.evaluate(() => {
  localStorage.clear();
  localStorage.setItem('pt:v1:tools-on', JSON.stringify(['walls']));
});
await page.reload({ waitUntil: 'networkidle' });

const ls = (k) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null'), k);
const text = async (sel) => ((await page.locator(sel).first().textContent().catch(() => '')) ?? '').replace(/\s+/g, ' ');
const bar = '.statusbar .totals-bar';
const money = (s) => Number((s.match(/\$([\d,]+(?:\.\d\d)?)/)?.[1] ?? 'NaN').replace(/,/g, ''));

// ---------- Home with two tools ----------
const yours = await page.locator('.dash-tools .tool-card:not(.tool-card-add) strong').allTextContents();
check('Home: your tools are Paint and Walls & Ceilings', yours.join() === 'Paint,Walls & Ceilings', yours.join('|'));
const more = await page.locator('.dash-more .tool-more-item strong').allTextContents();
check('…and Walls & Ceilings is no longer "coming"', !more.includes('Walls & Ceilings') && more[0] === 'Flooring & Tile', more.join('|'));

// ---------- a project ----------
await page.setInputFiles('input[type=file]', PDF);
await page.waitForSelector('.modal .np-input.big');
await page.fill('.np-input.big', 'Walls Job');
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

const tabs = page.locator('.tool-tabs [role=tab]');
check('two tools on: the tool tabs show', (await tabs.allTextContents()).join() === 'Paint,Walls & Ceilings');
check('…Paint first and active', (await page.locator('.tool-tabs .active').textContent()) === 'Paint');
check('…the toolbar button says Quote', (await page.locator('.tb-label', { hasText: /^Quote$/ }).count()) === 1);

// ---------- one wall, measured on the Paint tab ----------
await page.keyboard.press('m');
await page.waitForTimeout(300);
const kinds = await page.locator('.kind-picker button').allTextContents();
check('Paint tab: the step bar has Paint\'s choices', kinds.includes('Trim') && kinds.includes('Siding'), kinds.join('|'));
const box = await page.locator('.viewer canvas').first().boundingBox();
await page.mouse.click(box.x + 120, box.y + box.height - 60);
await page.mouse.click(box.x + 420, box.y + box.height - 60);
await page.mouse.dblclick(box.x + 420, box.y + box.height - 60);
await page.waitForTimeout(500);
await page.keyboard.press('Escape');
await page.keyboard.press('v');
await page.waitForTimeout(300);
let items = (await ls(`pt:v1:measure:${fp}:5`)) ?? [];
const wall = items.find((m) => m.kind === 'length');
check('a wall was drawn', !!wall && (wall.purpose ?? 'wall') === 'wall', String(items.length));
const paintBar = await text(bar);
console.log('  Paint bar:', paintBar);
check('Paint tab bar: walls and a price', /walls [\d,]+ sq ft/.test(paintBar) && /≈ \$[\d,]+/.test(paintBar));
const paintPrice = money(paintBar);

// ---------- the Walls & Ceilings tab ----------
await tabs.filter({ hasText: 'Walls & Ceilings' }).click();
await page.waitForTimeout(300);
check('Walls tab is active', (await page.locator('.tool-tabs .active').textContent()) === 'Walls & Ceilings');
check('…and remembered', (await page.evaluate(() => localStorage.getItem('pt:v1:tool-tab'))) === 'walls');
check('…the toolbar button says Estimate', (await page.locator('.tb-label', { hasText: /^Estimate$/ }).count()) === 1);
const wallsBar = await text(bar);
console.log('  Walls bar:', wallsBar);
check('…the bar counts sheets and studs for the same wall', /walls [\d,]+ sq ft/.test(wallsBar) && /\d+ sheets?/.test(wallsBar) && /\d+ studs?/.test(wallsBar));
check('…with its own price', money(wallsBar) > 0 && money(wallsBar) !== paintPrice, `${money(wallsBar)} vs ${paintPrice}`);
await page.keyboard.press('m');
await page.waitForTimeout(300);
const wkinds = await page.locator('.kind-picker button').allTextContents();
check('…the step bar has Wall and Ceiling only', wkinds.join() === 'Wall,Ceiling', wkinds.join('|'));
await page.keyboard.press('Escape');
await page.keyboard.press('v');
await page.waitForTimeout(200);

// ---------- wall type on the list row, then in the menu ----------
if (!(await page.locator('.mp-row').count())) {
  await page.getByRole('button', { name: /^Measurements/ }).first().click();
  await page.waitForTimeout(400);
}
check('the list shows the types bar', /3 wall types, 2 ceiling types/.test(await text('.mp-codes')));
const typeSel = page.locator(`select[aria-label="Wall type for ${wall?.label}"]`);
check('the wall row has a wall type picker, showing the default (A)', (await typeSel.count()) === 1 && /\(A\)/.test((await typeSel.locator('option').first().textContent()) ?? ''));
await typeSel.selectOption({ label: 'B' });
await page.waitForTimeout(300);
items = (await ls(`pt:v1:measure:${fp}:5`)) ?? [];
check('…picking B tags the wall (m.tools.walls.type)', items.find((m) => m.id === wall?.id)?.tools?.walls?.type === 'wt-b');
const menu = page.locator('.measure-menu');
await page.locator('.mp-row', { hasText: wall?.label ?? '@@' }).first().click({ button: 'right' });
await menu.waitFor({ timeout: 3000 }).catch(() => {});
check('right-click menu has wall type chips', /Wall type/.test((await menu.textContent()) ?? ''));
await menu.locator('.mm-chips button', { hasText: /^C$/ }).click();
await page.waitForTimeout(300);
items = (await ls(`pt:v1:measure:${fp}:5`)) ?? [];
check('…choosing C from the menu retags it', items.find((m) => m.id === wall?.id)?.tools?.walls?.type === 'wt-c');

// ---------- the estimate ----------
await page.keyboard.press('q');
const est = page.locator('[aria-label="Walls and Ceilings estimate"]');
await est.waitFor({ timeout: 3000 }).catch(() => {});
check('Q on the Walls tab opens the estimate', await est.isVisible());
const estText = ((await est.textContent()) ?? '').replace(/\s+/g, ' ');
check('…it lists steel studs and Type X board for type C', /3⅝ in\. steel stud/.test(estText) && /⅝ in\. Type X board/.test(estText));
check('…and sound batts', /Sound batts/.test(estText));
check('…and says the rates are starting values', /starting rates/.test(estText));
const estPrice = money((await page.locator('[data-testid=walls-price]').textContent()) ?? '');
const barNow = money(await text(bar));
check('…its price matches the bar', Math.round(estPrice) === Math.round(barNow), `${estPrice} vs ${barNow}`);
if (SHOTS) {
  await page.waitForTimeout(600);
  await page.screenshot({ path: 'walls-estimate.png' });
  const theme = await page.evaluate(() => document.documentElement.getAttribute('data-theme'));
  await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
  await page.waitForTimeout(200);
  await page.screenshot({ path: 'walls-estimate-dark.png' });
  await page.evaluate((t) => (t ? document.documentElement.setAttribute('data-theme', t) : document.documentElement.removeAttribute('data-theme')), theme);
}

await est.getByRole('button', { name: 'Wall types…' }).click();
const typesWin = page.locator('.walltypes-modal');
await typesWin.waitFor({ timeout: 3000 }).catch(() => {});
check('Wall types… opens the schedule', await typesWin.isVisible());
check('…it shows C used once', /1 used/.test((await typesWin.textContent()) ?? ''));
await typesWin.locator('table[aria-label="Wall types"] tbody tr').nth(2).locator('input[aria-label=Name]').fill('Corridor, 1 hr');
await page.waitForTimeout(200);
const saved = await page.evaluate(() => {
  const k = Object.keys(localStorage).find((x) => x.startsWith('pt:v1:walltypes:'));
  return k ? JSON.parse(localStorage.getItem(k)) : null;
});
check('…edits save to the project', saved?.walls?.[2]?.name === 'Corridor, 1 hr');
if (SHOTS) { await page.waitForTimeout(600); await page.screenshot({ path: 'walls-types.png' }); }
await page.keyboard.press('Escape');
await page.waitForTimeout(200);
check('Esc closes the types window only', !(await typesWin.isVisible()) && (await est.isVisible()));

await est.getByRole('button', { name: 'Rates…' }).click();
const rates = page.locator('.walls-pricebook');
await rates.waitFor({ timeout: 3000 }).catch(() => {});
check('Rates… opens the Walls & Ceilings rates', await rates.isVisible() && /starting values/.test((await rates.textContent()) ?? ''));
const labour = rates.locator('label', { hasText: 'Labour rate ($/hr)' }).locator('input');
await labour.fill('90');
await labour.blur();
await page.waitForTimeout(200);
check('…saved for every job', (await ls('pt:v1:walls-pricebook'))?.labourRate === 90);
if (SHOTS) { await page.waitForTimeout(600); await page.screenshot({ path: 'walls-rates.png' }); }
await rates.getByRole('button', { name: 'Done' }).click();
await page.waitForTimeout(200);
const estPrice2 = money((await page.locator('[data-testid=walls-price]').textContent()) ?? '');
check('a higher labour rate raises the estimate', estPrice2 > estPrice, `${estPrice} → ${estPrice2}`);

await est.getByRole('button', { name: 'Create invoice' }).click();
await page.waitForSelector('.invoice-modal', { timeout: 3000 }).catch(() => {});
const inv = ((await page.locator('.invoice-modal').first().textContent()) ?? '').replace(/\s+/g, ' ');
check('the invoice takes the estimate\'s scopes', /Framing/.test(inv) && /Drywall board/.test(inv) && /Taping and finishing/.test(inv), inv.slice(0, 160));
await page.locator('.invoice-modal').getByRole('button', { name: 'Close', exact: true }).click();
await page.waitForTimeout(300);

// ---------- back to Paint: its numbers didn't move ----------
await tabs.filter({ hasText: 'Paint' }).click();
await page.waitForTimeout(300);
check('Paint tab again: Quote button back', (await page.locator('.tb-label', { hasText: /^Quote$/ }).count()) === 1);
check('…the paint price is unchanged by wall types', money(await text(bar)) === paintPrice, `${money(await text(bar))} vs ${paintPrice}`);
check('…Paint\'s list rows have no wall type picker', (await typeSel.count()) === 0);
await page.keyboard.press('q');
await page.waitForSelector('.quote-modal', { timeout: 3000 }).catch(() => {});
check('Q on the Paint tab opens the paint quote', await page.locator('.quote-modal').isVisible());
// Each tool has its own invoice: Paint's isn't the Walls one made above.
await page.locator('.quote-modal').getByRole('button', { name: 'Create invoice' }).click();
await page.waitForSelector('.invoice-modal', { timeout: 3000 }).catch(() => {});
const pinv = ((await page.locator('.invoice-modal').first().textContent()) ?? '').replace(/\s+/g, ' ');
check('Paint\'s invoice has paint lines, not the Walls one', /Walls — prep & paint/.test(pinv) && !/Framing/.test(pinv), pinv.slice(0, 160));
const invKeys = await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('pt:v1:invoices:')).map((k) => k.split(':').length));
check('…both invoices are kept for the project', invKeys.sort().join() === '4,5', invKeys.join());
await page.locator('.invoice-modal').getByRole('button', { name: 'Close', exact: true }).click();
await page.waitForTimeout(300);

// ---------- shortcuts list ----------
await page.keyboard.press('?');
await page.waitForSelector('.shortcuts-modal', { timeout: 3000 }).catch(() => {});
const sc = ((await page.locator('.shortcuts-modal').textContent()) ?? '').replace(/\s+/g, ' ');
check('shortcuts list: Q per tab', /Open the quote \(Paint tab\)/.test(sc) && /Open the estimate \(Walls & Ceilings tab\)/.test(sc));
await page.keyboard.press('Escape');

// ---------- small window: the toolbar still fits ----------
await page.setViewportSize({ width: 1100, height: 760 });
await page.waitForTimeout(400);
const fits = await page.evaluate(() => {
  const tb = document.querySelector('.toolbar');
  const tabs = document.querySelector('.tool-tabs')?.getBoundingClientRect();
  return { scroll: tb ? tb.scrollWidth - tb.clientWidth : -1, tabsRight: tabs?.right ?? 0, width: innerWidth };
});
check('at 1100 px the toolbar fits with the tabs', fits.scroll <= 1 && fits.tabsRight <= fits.width, JSON.stringify(fits));
if (SHOTS) await page.screenshot({ path: 'walls-toolbar-1100.png', clip: { x: 0, y: 0, width: 1100, height: 120 } });
await page.setViewportSize({ width: 1500, height: 950 });

// ---------- restart: the tab is kept ----------
await page.reload({ waitUntil: 'networkidle' });
await reopenProject(page);
await tabs.first().waitFor({ timeout: 5000 }).catch(() => {});
await tabs.filter({ hasText: 'Walls & Ceilings' }).click();
await page.reload({ waitUntil: 'networkidle' });
await reopenProject(page);
await page.waitForTimeout(300);
check('after a restart the Walls tab is still the one showing', (await page.locator('.tool-tabs .active').textContent().catch(() => '')) === 'Walls & Ceilings');
await page.locator('button[title="Back to your projects"]').first().click().catch(() => {});
await page.waitForSelector('.dash-card', { timeout: 10000 }).catch(() => {});
const card = await text('.dash-card');
check('the project card has both tools\' lines', /net walls/.test(card) && /of wall/.test(card), card);

// ---------- Paint only again: no tabs ----------
await page.evaluate(() => localStorage.setItem('pt:v1:tools-on', '[]'));
await page.reload({ waitUntil: 'networkidle' });
await reopenProject(page);
check('with Paint only, no tool tabs', (await page.locator('.tool-tabs').count()) === 0);
check('…and the Paint quote is unchanged', money(await text(bar)) === paintPrice);

await browser.close();
console.log(errors.length ? `\n${errors.length} FAILED:\n${errors.join('\n')}` : '\nALL PASS');
if (errors.length) process.exitCode = 1;
