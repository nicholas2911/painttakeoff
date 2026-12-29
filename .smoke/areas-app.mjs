/* Floors and units, in the app: a floor that repeats, a unit boxed on the
 * plan, the price of each, on the client copy, the crew's and Excel.
 *   AREA_SHOTS=dir node areas-app.mjs */
import os from 'node:os';
import path from 'node:path';
import { chromium } from './browser.mjs';
import { printText, workbookFrom } from './client-copy.mjs';
import { openPdf, reopenProject, skipDoubleCheck } from './helpers.mjs';
import { H, W, writeSymbolPlan } from './symbol-plan.mjs';

const errors = [];
const check = (n, ok, d = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? `  (${d})` : ''}`); if (!ok) errors.push(n); };
const PDF = path.join(os.tmpdir(), 'pt-areas.pdf');
writeSymbolPlan(PDF, 'FLOOR PLAN');
const browser = await chromium.launch({ executablePath: (await import('./chrome.mjs')).chromePath() });
const page = await browser.newPage({ viewport: { width: 1500, height: 950 } });
page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
page.on('dialog', (d) => d.accept());
page.setDefaultTimeout(8000);
await page.goto(process.env.PT_URL ?? 'http://localhost:5199/', { waitUntil: 'networkidle' });
await page.evaluate(() => { localStorage.clear(); localStorage.setItem('pt:v1:tools-on', JSON.stringify(['walls', 'flooring', 'gc'])); });
await page.reload({ waitUntil: 'networkidle' });
await openPdf(page, PDF);
await page.selectOption('.preset-select', '1:100');
await page.waitForSelector('.modal');
await skipDoubleCheck(page);
await page.evaluate(({ W, H }) => {
  const key = JSON.parse(localStorage.getItem('pt:v1:projects'))[0].fingerprint;
  const wall = (id, x, m, label) => ({ id, kind: 'length', purpose: 'wall', label, points: [{ x: W * x, y: H * 0.5 }, { x: W * (x + 0.2), y: H * 0.5 }], totalMeters: m, wallHeightM: 2.4, createdAt: 1 });
  const floor = (id, x, m2, label) => ({ id, kind: 'ceiling', purpose: 'floor', label, points: [{ x: W * x, y: H * 0.55 }, { x: W * (x + 0.2), y: H * 0.55 }, { x: W * (x + 0.2), y: H * 0.7 }, { x: W * x, y: H * 0.7 }], areaM2: m2, perimeterM: Math.sqrt(m2) * 4, createdAt: 1 });
  localStorage.setItem(`pt:v1:measure:${key}:1`, JSON.stringify([wall('u1', 0.1, 20, 'Suite wall'), floor('u2', 0.1, 50, 'Suite floor'), wall('h1', 0.6, 10, 'Hall wall'), floor('h2', 0.6, 15, 'Hall floor')]));
  localStorage.setItem(`pt:v1:measure:${key}:2`, JSON.stringify([wall('l1', 0.1, 30, 'Lobby wall')]));
}, { W, H });
await page.reload({ waitUntil: 'networkidle' });
await reopenProject(page);

const money = (s) => Number(((s ?? '').match(/\$([\d,]+(?:\.\d\d)?)/)?.[1] ?? 'NaN').replace(/,/g, ''));
const near = (a, b, t = 0.02) => Math.abs(a - b) <= t;
const tab = async (name) => { await page.locator('.tool-tabs').getByRole('tab', { name, exact: true }).click(); await page.waitForTimeout(250); };
const shot = async (n) => { if (process.env.AREA_SHOTS) { await page.waitForTimeout(350); await page.screenshot({ path: `${process.env.AREA_SHOTS}/areas-${n}.png` }); } };
const win = page.locator('.areas-modal');
const est = page.locator('[aria-label="Walls & Ceilings estimate"]');
const price = async () => { await page.keyboard.press('q'); await est.waitFor(); const p = money(await page.locator('[data-testid=walls-price]').textContent()); await page.keyboard.press('Escape'); await est.waitFor({ state: 'detached' }); return p; };
const openAreas = async () => { await page.getByRole('button', { name: 'Edit ▾' }).click(); await page.getByRole('button', { name: 'Floors and units…' }).click(); await win.waitFor(); };
const rows = (label) => win.locator(`table[aria-label="${label}"] tbody tr`).evaluateAll((r) => r.map((x) => [...x.cells].map((c) => c.textContent)));
const type = async (box, v) => { await box.fill(v); await box.press('Tab'); await page.waitForTimeout(80); };

await tab('Walls & Ceilings');
const p1 = await price();
await openAreas();
check('both sheets are listed, each its own floor', (await win.locator('table[aria-label="Floors"] tbody tr').count()) === 2);
const byFloor0 = await rows('Price by floor');
check('a price by floor with nothing set up', byFloor0.length === 2 && near(byFloor0.reduce((s, r) => s + money(r.at(-1)), 0), p1), JSON.stringify(byFloor0));
const first = win.locator('table[aria-label="Floors"] tbody tr').first();
await type(first.getByLabel(/^Name of the floor/), 'Floors 2 to 10');
await type(first.getByLabel(/^How many floors/), '9');
await type(first.getByLabel(/^Size of/), '12,000');
const byFloor = await rows('Price by floor');
check('9 floors: how many, each, per sq ft and the total', byFloor[0][0] === 'Floors 2 to 10' && byFloor[0][1] === '9' && near(money(byFloor[0][2]) * 9, money(byFloor[0][4]), 0.05) && /\/ sq ft/.test(byFloor[0][3]), JSON.stringify(byFloor));
await win.getByRole('button', { name: '+ Add a unit' }).click();
await type(win.getByLabel('How many of Unit A on a floor'), '12');
check('a new unit says there’s nothing in it yet', /nothing in it yet/.test(await win.textContent()));
await win.getByRole('button', { name: 'Draw a box around it…' }).click();
check('the window gets out of the way to draw', (await win.count()) === 0);
const card = page.getByRole('region', { name: 'Box a unit' });
await card.waitFor();
const b = await page.locator('.pdf-canvas').first().boundingBox();
const at = (x, y) => [b.x + b.width * x, b.y + b.height * y];
await page.mouse.move(...at(0.05, 0.42));
await page.mouse.down();
await page.mouse.move(...at(0.2, 0.6), { steps: 4 });
await page.mouse.move(...at(0.35, 0.74), { steps: 4 });
await page.mouse.up();
await page.waitForTimeout(200);
check('the box takes in the suite’s wall and floor, not the hall', /2 measurements in it/.test(await card.textContent()), await card.textContent());
await shot('box');
await card.getByRole('button', { name: 'Done' }).click();
await win.waitFor();
const units = await rows('Price by unit');
const floors = await rows('Price by floor');
check('12 × 9 = 108 of Unit A, and the rest on its own', units[0][0] === 'Unit A' && units[0][1] === '108' && /Everything else/.test(units.at(-1)[0]), JSON.stringify(units));
await shot('window');
await page.keyboard.press('Escape');
const p2 = await price();
check('the estimate is for the whole building', near(floors.reduce((s, r) => s + money(r.at(-1)), 0), p2) && near(units.reduce((s, r) => s + money(r.at(-1)), 0), p2) && p2 > p1 * 20, `$${p1} → $${p2}`);
check('the bar says so too', /ft|sq/.test(await page.locator('.totals-bar').textContent()) && Math.abs(money(await page.locator('.statusbar').textContent()) - p2) < 1, (await page.locator('.statusbar').textContent()).slice(0, 200));

// On the client copy, only when ticked.
await page.keyboard.press('q');
await est.getByRole('button', { name: 'Client copy…' }).click();
const copy = page.locator('[aria-label="Walls & Ceilings client copy"]');
check('the client copy keeps it to itself until ticked', !/Unit A/.test((await printText(page))[1]));
await copy.getByLabel(/Show the price by floor and unit/).check();
const [, text] = await printText(page);
check('ticked: floors and units with their prices on paper', /Floors 2 to 10/.test(text) && /Unit A 108/.test(text) && !/Show the price/.test(text), text.slice(text.indexOf('Price by'), text.indexOf('Price by') + 260));
await shot('client');
await page.keyboard.press('Escape');
const { sheets } = await workbookFrom(page, est.getByRole('button', { name: 'Excel', exact: true }));
const m = sheets.Measurements;
const suite = m.find((r) => r[1] === 'Suite wall');
check('Excel lists each thing once, with how many times it’s there', m.filter((r) => r[1] === 'Suite wall').length === 1 && suite.at(-1) === 108 && /Unit A/.test(suite[0]), JSON.stringify(suite));
await page.keyboard.press('Escape');

// Flooring's list, and by hand from the right-click menu.
await tab('Flooring & Tile');
await page.keyboard.press('q');
const fl = page.locator('[aria-label="Flooring & Tile estimate"]');
await fl.waitFor();
const sched = await fl.locator('table[aria-label="Finish schedule"] tbody tr').allTextContents();
check('the finish schedule: one row each, × 108 and × 9', sched.length === 2 && /× 108/.test(sched[0] + sched[1]) && /× 9(?!\d)/.test(sched[0] + sched[1]), sched.join(' | '));
await page.keyboard.press('Escape');
await tab('Walls & Ceilings');
if (!(await page.locator('.mp-row').count())) await page.getByRole('button', { name: /^Measurements/ }).first().click();
await page.locator('.mp-row', { hasText: 'Hall wall' }).first().click({ button: 'right' });
await page.getByTestId('mm-unit').getByRole('button', { name: 'Unit A' }).click();
const p3 = await price();
check('put in Unit A by hand, the hall wall counts 108 times', p3 > p2 * 1.2, `$${p2} → $${p3}`);
await page.locator('.mp-row', { hasText: 'Hall wall' }).first().click({ button: 'right' });
await page.getByTestId('mm-unit').getByRole('button', { name: 'By its place' }).click();
check('…and back', near(await price(), p2));

// The General Contractor's price splits too.
await tab('General Contractor');
await page.keyboard.press('q');
const weeks = page.locator('.gc-sheet').getByLabel('Job length (weeks)', { exact: true });
await type(weeks, '8');
const gc = money(await page.locator('[data-testid=gc-price]').textContent());
await page.locator('.gc-sheet').getByRole('button', { name: 'Price by floor or unit…' }).click();
const g = await rows('Price by unit');
check('the contractor’s bid by unit adds up to the bid', near(g.reduce((s, r) => s + money(r.at(-1)), 0), gc), `${JSON.stringify(g)} vs ${gc}`);
// The power plan is the same floor.
const second = win.locator('table[aria-label="Floors"] tbody tr').nth(1);
await second.locator('select').selectOption({ index: 1 });
check('a sheet can be the same floor as another', /counted with it/.test(await second.textContent()) && (await rows('Price by floor')).length === 1);
await page.keyboard.press('Escape');

await page.reload({ waitUntil: 'networkidle' });
await reopenProject(page);
await openAreas();
check('it’s all kept', (await win.getByLabel('How many of Unit A on a floor').inputValue()) === '12' && /counted with it/.test(await win.textContent()));
await win.getByRole('button', { name: 'Remove Unit A' }).click();
check('a unit can be removed', (await win.locator('table[aria-label="Units"]').count()) === 0);

console.log(errors.length ? `\n${errors.length} FAILED:\n` + errors.join('\n') : '\nALL PASS');
await browser.close();
process.exit(errors.length ? 1 : 0);
