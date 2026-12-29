/* Tool Box phase 4, in the app: Concrete & Masonry on with every other
 * tool, on a generated three-sheet plan.
 *  - Footing, Concrete wall, Slab, Block or brick wall, Masonry face; a
 *    type and a height for each
 *  - pads counted and linked; a door on a block wall
 *  - This job's schedules, the estimate, rates, its own invoice, the GC's
 *    bid; other trades' prices don't move
 *  - eight tabs fit, restart, project card
 *   node concrete-app.mjs [--shots] */
import { checkClientCopy } from './client-copy.mjs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from './browser.mjs';
import { openPdf, reopenProject, skipDoubleCheck } from './helpers.mjs';
import { H, SYMBOL_A as PADS, W, writeSymbolPlan } from './symbol-plan.mjs';

const EXE = (await import('./chrome.mjs')).chromePath();
const errors = [];
const check = (n, ok, d = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? `  (${d})` : ''}`); if (!ok) errors.push(n); };
const SHOTS = process.argv.includes('--shots');
const shot = async (name) => { if (SHOTS) { await page.waitForTimeout(500); await page.screenshot({ path: `concrete-${name}.png` }); } };

const PDF = path.join(os.tmpdir(), 'pt-concrete.pdf');
writeSymbolPlan(PDF, 'FOUNDATION PLAN');

const browser = await chromium.launch({ executablePath: EXE });
const page = await browser.newPage({ viewport: { width: 1500, height: 950 } });
page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
page.on('dialog', (d) => d.accept());
page.setDefaultTimeout(8000);
await page.goto(process.env.PT_URL ?? 'http://localhost:5199/', { waitUntil: 'networkidle' });
await page.evaluate(() => {
  localStorage.clear();
  localStorage.setItem('pt:v1:tools-on', JSON.stringify(['walls', 'flooring', 'gc', 'exterior', 'electrical', 'plumbing', 'concrete']));
});
await page.reload({ waitUntil: 'networkidle' });

const text = async (sel) => ((await page.locator(sel).first().textContent().catch(() => '')) ?? '').replace(/\s+/g, ' ');
const bar = '.statusbar .totals-bar';
const money = (s) => Number(((s ?? '').match(/\$([\d,]+(?:\.\d\d)?)/)?.[1] ?? 'NaN').replace(/,/g, ''));
const tab = async (name) => { await page.locator('.tool-tabs').getByRole('tab', { name, exact: true }).click(); await page.waitForTimeout(300); };
const saved = async () => (await page.evaluate(() => {
  const k = Object.keys(localStorage).find((x) => x.startsWith('pt:v1:measure:') && x.endsWith(':1'));
  return JSON.parse(localStorage.getItem(k) ?? '[]');
}));
const jobRow = () => page.evaluate(() => { const k = Object.keys(localStorage).find((x) => x.startsWith('pt:v1:concrete:')); return k ? JSON.parse(localStorage.getItem(k)) : null; });

check('Concrete & Masonry is one of your tools', (await page.locator('.dash-tools .tool-card:not(.tool-card-add) strong').allTextContents()).at(-1) === 'Concrete & Masonry');
await openPdf(page, PDF);
await page.selectOption('.preset-select', '1:100');
await page.waitForSelector('.modal');
await skipDoubleCheck(page);
await page.locator('.step-bar button', { hasText: 'No thanks' }).click({ timeout: 1500 }).catch(() => {});
await page.locator('.unit-toggle button', { hasText: 'ft & in' }).click();
const toolbar = () => page.evaluate(() => {
  const tb = document.querySelector('.toolbar');
  return { h: tb.getBoundingClientRect().height, over: tb.scrollWidth - tb.clientWidth, right: document.querySelector('.tool-tabs').getBoundingClientRect().right };
});
const wide = await toolbar();
check('eight tabs, and the toolbar fits at 1500 px', (await page.locator('.tool-tabs [role=tab]').count()) === 8 && wide.over <= 1 && wide.right <= 1500, JSON.stringify(wide));

const at = async (x, yUp) => { const b = await page.locator('.pdf-canvas').first().boundingBox(); return [b.x + (x / W) * b.width, b.y + ((H - yUp) / H) * b.height]; };
const draw = async (...pts) => {
  for (const p of pts) { await page.mouse.click(...(await at(...p))); await page.waitForTimeout(250); }
  await page.mouse.dblclick(...(await at(...pts[pts.length - 1])));
  await page.waitForTimeout(400);
};
const pickKind = (name) => page.locator('.kind-picker button').filter({ hasText: new RegExp(`^${name}$`) }).click();

// An inside wall for the other trades, before anything else.
await page.keyboard.press('m');
await page.waitForTimeout(300);
await draw([120, 300], [300, 300]);
await page.keyboard.press('Escape');
const paintBar = await text(bar);

// ---------- tracing ----------
await tab('Concrete & Masonry');
await page.keyboard.press('v');
await page.keyboard.press('m');
await page.waitForTimeout(400);
const kinds = await page.locator('.kind-picker button').allTextContents();
check('step bar: concrete, then masonry', kinds.join() === 'Footing,Concrete wall,Slab,Block or brick wall,Masonry face', kinds.join('|'));
check('…under their labels', (await page.locator('.kind-picker-label').allTextContents()).join() === 'Concrete,Masonry');
await pickKind('Footing');
await draw([120, 270], [360, 270]);
await pickKind('Concrete wall');
await draw([120, 245], [360, 245]);
await pickKind('Slab');
await draw([120, 220], [240, 220], [240, 170], [120, 170]);
await pickKind('Block or brick wall');
await draw([120, 145], [330, 145]);
await pickKind('Masonry face');
await draw([270, 220], [360, 220], [360, 170], [270, 170]);
await shot('drawn');
await page.keyboard.press('Escape');
await page.keyboard.press('v');
let s = await saved();
check('saved as what they are', s.slice(1).map((m) => m.purpose).join() === 'footing,concwall,slab,masonwall,masonface', s.map((m) => m.purpose ?? m.kind).join());
check('the bar: concrete, masonry and a price', /concrete [\d.,]+ m³/.test(await text(bar)) && /masonry [\d,]+ sq ft/.test(await text(bar)) && money(await text(bar)) > 0, await text(bar));

// ---------- pads ----------
await page.getByRole('button', { name: 'Count', exact: true }).click();
await page.locator('.count-card').waitFor();
await page.waitForTimeout(400);
{
  const [x, y] = PADS[0][0];
  const a = await at(x - 13, y + 13), b = await at(x + 13, y - 13);
  await page.mouse.move(...a);
  await page.mouse.down();
  await page.mouse.move((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, { steps: 4 });
  await page.mouse.move(...b, { steps: 4 });
  await page.mouse.up();
  await page.locator('.count-total').waitFor({ timeout: 30000 });
  await page.waitForFunction(() => !document.querySelector('.count-card')?.textContent?.includes('Counting…'), null, { timeout: 30000 });
}
const picker = page.locator('.count-card select[aria-label^="Pad or pier for"]');
check('the card asks for a pad or pier', (await picker.count()) === 1 && /Pick what this symbol is/.test(await text('.count-card')));
await picker.selectOption({ label: 'P-1 — Pad footing, 36 × 36 × 12' });
await page.waitForTimeout(250);
s = await saved();
const pads = s.find((m) => m.kind === 'count');
check('6 pads, linked and named', pads.points.length === 6 && pads.tools?.concrete?.type === 'cm-p1' && pads.label === 'Pad footing, 36 × 36 × 12', pads.label);
await page.keyboard.press('Escape');
await page.keyboard.press('v');

// ---------- the list ----------
if (!(await page.locator('.measure-panel').count())) await page.getByRole('button', { name: /^Measurements/ }).first().click();
await page.waitForSelector('.measure-panel');
check('the job bar', /11 concrete types · 6 masonry/.test(await text('.mp-codes')) && !/to link/.test(await text('.mp-codes')), await text('.mp-codes'));
const sel = (l) => page.locator(`select[aria-label="${l}"]`);
const first = async (l) => (await sel(l).locator('option').first().textContent()) ?? '';
const names = Object.fromEntries(s.filter((m) => m.purpose).map((m) => [m.purpose, m.label]));
check('each starts on the usual type for its kind', /\(F-1\)/.test(await first(`Footing type for ${names.footing}`)) && /\(W-1\)/.test(await first(`Wall type for ${names.concwall}`)) && /\(S-1\)/.test(await first(`Slab type for ${names.slab}`)) && /\(M-1\)/.test(await first(`Masonry type for ${names.masonwall}`)) && /\(B-1\)/.test(await first(`Masonry type for ${names.masonface}`)), JSON.stringify(names));
const was = money(await text(bar));
await sel(`Wall type for ${names.concwall}`).selectOption('cm-w2');
await page.waitForTimeout(250);
s = await saved();
check('a thicker, reinforced wall is saved and costs more', s.find((m) => m.purpose === 'concwall').tools?.concrete?.type === 'cm-w2' && money(await text(bar)) > was);
const menu = page.locator('.measure-menu');
await page.locator('.mp-row', { hasText: names.slab }).first().click({ button: 'right' });
await menu.waitFor({ timeout: 3000 }).catch(() => {});
await menu.locator('.mm-chips button', { hasText: /^S-2$/ }).click();
await page.waitForTimeout(200);
check('right-click: type chips', (await saved()).find((m) => m.purpose === 'slab').tools?.concrete?.type === 'cm-s2');
await page.locator('.mp-chip', { hasText: /^Masonry$/ }).click();
check('the Masonry filter totals it alone', /Showing masonry only — masonry [\d,]+ sq ft$/.test(await text('.mp-filter-note')), await text('.mp-filter-note'));
await page.locator('.mp-chip', { hasText: /^All$/ }).click();
await shot('list');
await tab('Paint');
check('Paint’s price is untouched', (await text(bar)) === paintBar, `${await text(bar)} vs ${paintBar}`);
await tab('Concrete & Masonry');

// ---------- a door on the block wall, a room as a slab ----------
const SQFT = 0.09290304;
s = await saved();
const block = s.find((m) => m.purpose === 'masonwall');
s.push({ id: 'door-1', kind: 'opening', label: 'D1', openType: 'door', point: { x: 10, y: 10 }, sfM2: 21 * SQFT, assignedTo: null, createdAt: 3 });
s.push({ id: 'room-1', kind: 'area', label: 'Cold room', floorAreaM2: 100 * SQFT, perimeterM: 40 * 0.3048, wallHeightM: 2.4384, wallAreaM2: 320 * SQFT, cutouts: [], createdAt: 4 });
await page.evaluate((v) => localStorage.setItem(Object.keys(localStorage).find((x) => x.startsWith('pt:v1:measure:') && x.endsWith(':1')), JSON.stringify(v)), s);
await page.reload({ waitUntil: 'networkidle' });
await reopenProject(page);
await page.waitForTimeout(500);
if (!(await page.locator('.mp-row').count())) await page.getByRole('button', { name: /^Measurements/ }).first().click();
await page.waitForSelector('.mp-row');
const door = page.locator('.mp-row', { hasText: 'D1' }).first();
const goes = await door.locator('select.mp-assign option').allTextContents();
check('a door goes on walls and faces, not a slab or footing', [names.concwall, names.masonwall, names.masonface].every((x) => goes.includes(x)) && !goes.includes(names.slab) && !goes.includes(names.footing), goes.join('|'));
const before = money(await text(bar));
await sel('Slab type for Cold room').selectOption({ label: 'S-1 Basement slab' });
await page.waitForTimeout(250);
check('a filled room is a slab once you say so', money(await text(bar)) > before && (await saved()).find((m) => m.id === 'room-1').tools?.concrete?.type === 'cm-s1');

// ---------- the estimate ----------
await page.keyboard.press('q');
const est = page.locator('[aria-label="Concrete & Masonry estimate"]');
await est.waitFor({ timeout: 3000 }).catch(() => {});
const estText = async () => ((await est.textContent()) ?? '').replace(/\s+/g, ' ');
const price = async () => money(await page.locator('[data-testid=concrete-price]').textContent());
check('Q opens it; it flags the unplaced door', /One door or window isn’t placed on a wall/.test(await estText()));
await page.keyboard.press('Escape');
await door.locator('select.mp-assign').selectOption({ label: names.masonwall });
await page.waitForTimeout(250);
await page.keyboard.press('q');
await est.waitFor({ timeout: 3000 }).catch(() => {});
const e1 = await estText();
check('placed: it comes off the block and gets a lintel', !/isn’t placed on a wall/.test(e1) && /−21 sq ft/.test(e1) && /Steel lintels/.test(e1) && block.id === (await saved()).find((m) => m.id === 'door-1').assignedTo);
check('every scope', ['Footings', 'Pads, piers and columns', 'Concrete walls', 'Slabs', 'Block walls', 'Brick and stone', 'Delivery, pump and other costs'].every((x) => e1.includes(x)));
check('concrete, orders, rebar and masonry tables', (await est.locator('table').evaluateAll((ts) => ts.map((t) => t.getAttribute('aria-label')))).join() === 'Price by scope,Concrete,Concrete to order,Rebar,Rebar cut list,Masonry,Material list,Labour');
check('it says what isn’t in it, and to check the drawings', /Digging, backfill and hauling aren’t in this price\./.test(e1) && /Check them against the structural drawings/.test(e1));
check('pads by sheet', /P-1 Pad footing.*?: 6\)/.test(e1), e1.match(/P-1 Pad.{0,60}/)?.[0]);
const p1 = await price();
check('its price matches the bar', Math.round(p1) === Math.round(money(await text(bar))), `${p1} vs ${await text(bar)}`);
const docFit = await est.locator('.invoice-doc').evaluate((el) => el.scrollWidth - el.clientWidth);
check('nothing runs off the page', docFit <= 1, docFit);
await shot('estimate');
if (SHOTS) for (const [i, top] of [[2, 650], [3, 1300]]) { await est.locator('.invoice-doc').evaluate((el, t) => { el.scrollTo(0, t); el.parentElement.scrollTo(0, t); }, top); await shot(`estimate-${i}`); }

// ---------- this job ----------
await est.getByRole('button', { name: 'This job…' }).click();
const jobWin = page.locator('.pl-job-modal');
await jobWin.waitFor({ timeout: 3000 }).catch(() => {});
const fit = await jobWin.evaluate((el) => ({ modal: el.scrollWidth - el.clientWidth, tables: [...el.querySelectorAll('.job-scroll, .pb-group')].map((x) => x.scrollWidth - x.clientWidth) }));
check('This job… fits, nothing cut off sideways', fit.modal <= 1 && fit.tables.every((x) => x <= 1), JSON.stringify(fit));
// A menu squeezed by its table shows an arrow and no value.
const squeezed = await jobWin.locator('.cm-table select').evaluateAll((els) => {
  const c = document.createElement('canvas').getContext('2d');
  return els.filter((e) => { c.font = getComputedStyle(e).font; return c.measureText(e.selectedOptions[0].text).width + 27 > e.clientWidth; }).map((e) => `${e.closest('table').ariaLabel}: ${e.ariaLabel} ${e.clientWidth}`);
});
check('every menu shows its value', !squeezed.length, [...new Set(squeezed)].join('|'));
check('1.125 block to a sq ft, not 1.13', (await jobWin.locator('input[aria-label="Per sq ft"]').first().inputValue()) === '1.125');
await shot('job');
if (SHOTS) for (const [i, top] of [[2, 650], [3, 99999]]) { await jobWin.evaluate((el, t) => { for (const x of [el, ...el.querySelectorAll('*')]) if (x.scrollHeight > x.clientHeight + 40 && getComputedStyle(x).overflowY !== 'visible') x.scrollTo(0, t); }, top); await shot(`job-${i}`); }
const rowOf = async (table, code) => {
  const rows = jobWin.locator(`table[aria-label="${table}"] tbody tr`);
  const i = await rows.locator('input[aria-label="Code"]').evaluateAll((els, n) => els.findIndex((e) => e.value === n), code);
  return rows.nth(i);
};
const typeIn = async (loc, v) => { await loc.fill(v); await loc.blur(); await page.waitForTimeout(150); };
await typeIn((await rowOf('Footings', 'F-1')).getByLabel('Width'), '24');
await (await rowOf('Concrete walls', 'W-2')).getByLabel('Layers').selectOption('2');
await (await rowOf('Slabs', 'S-2')).getByLabel('Steel').selectOption('bars');
await typeIn((await rowOf('Slabs', 'S-2')).getByLabel('Bar spacing'), '16');
await (await rowOf('Slabs', 'S-2')).getByLabel('Foam').check();
await typeIn((await rowOf('Pads', 'P-2')).getByLabel('Add', { exact: true }), '3');
await typeIn((await rowOf('Masonry', 'M-1')).getByLabel('Price'), '5.10');
await typeIn((await rowOf('Mixes', 'C-1')).getByLabel('Price'), '1,250');
await jobWin.getByLabel('Winter concrete').selectOption('yes');
await jobWin.getByLabel('Usual type: Footing').selectOption({ label: 'GB-1 Grade beam, 10 × 24' });
await typeIn(jobWin.getByLabel('Pump visits'), '1');
await jobWin.getByRole('button', { name: '+ Add footing' }).click();
let j = await jobRow();
check('everything typed is saved', j.footings[0].widthIn === 24 && j.walls[1].mats === 2 && j.slabs[1].reinf === 'bars' && j.slabs[1].barIn === 16 && j.slabs[1].foam && j.pads[1].extra === 3 && j.units[0].price === 5.1 && j.winter && j.usual.footing === 'cm-gb' && j.pumpVisits === 1 && j.footings[3]?.code === 'F-4');
check('“1,250” means twelve hundred and fifty', j.mixes[0].price === 1250, j.mixes[0].price);
// A tube only makes sense round.
await (await rowOf('Pads', 'P-2')).getByLabel('Shape').selectOption('rect');
check('a square pier can’t stay in a tube', (await jobRow()).pads[1].forms === 'form');
await (await rowOf('Pads', 'P-2')).getByLabel('Shape').selectOption('round');
await page.keyboard.press('Escape');
await page.waitForTimeout(200);
const e2 = await estText();
check('Esc closes This job only; the estimate follows', (await est.isVisible()) && /GB-1 Grade beam/.test(e2) && /added: 3/.test(e2) && /Winter handling/.test(e2) && /Concrete pump/.test(e2) && /Foam under slabs/.test(e2) && /10M/.test(e2));
const p2 = await price();
await est.getByRole('button', { name: 'Rates…' }).click();
const rates = page.locator('.cm-rates');
await rates.waitFor({ timeout: 3000 }).catch(() => {});
await typeIn(rates.locator('label', { hasText: 'Concrete crew ($/hr per worker)' }).locator('input'), '95');
await shot('rates');
await rates.getByRole('button', { name: 'Done' }).click();
const p3 = await price();
check('Rates… saves for every job and raises the price', (await page.evaluate(() => JSON.parse(localStorage.getItem('pt:v1:concrete-pricebook')).labourRate)) === 95 && p3 > p2, `${p2} → ${p3}`);

// ---------- invoice, the GC's bid ----------
await checkClientCopy({ page, est, trade: 'Concrete & Masonry', id: 'concrete', check });
await est.getByRole('button', { name: 'Create invoice' }).click();
await page.waitForSelector('.invoice-modal', { timeout: 3000 }).catch(() => {});
const inv = await text('.invoice-modal');
check('the invoice takes the scopes, as its own', /Concrete walls/.test(inv) && /Block walls/.test(inv) && (await page.evaluate(() => Object.keys(localStorage).some((k) => k.startsWith('pt:v1:invoices:') && k.endsWith(':concrete')))));
await page.locator('.invoice-modal').getByRole('button', { name: 'Close', exact: true }).click();
await page.waitForTimeout(300);
await tab('General Contractor');
await page.keyboard.press('q');
const bid = page.locator('.gc-sheet table[aria-label="Your trades"] tbody tr', { hasText: 'Concrete & Masonry' });
await bid.waitFor({ timeout: 3000 }).catch(() => {});
check('the General Contractor’s bid has the live price', Math.abs(money(await bid.textContent()) - p3) < 0.011, `${await bid.textContent()} vs ${p3}`);
await page.keyboard.press('Escape');
await page.waitForTimeout(200);

// ---------- shortcuts, small window, restart, card ----------
await page.keyboard.press('?');
await page.waitForSelector('.shortcuts-modal', { timeout: 3000 }).catch(() => {});
check('shortcuts list: Q opens the estimate', /Open the estimate \(Concrete/.test(await text('.shortcuts-modal')));
await page.keyboard.press('Escape');
await tab('Concrete & Masonry');
await page.setViewportSize({ width: 1100, height: 760 });
await page.waitForTimeout(400);
const small = await toolbar();
check('at 1100 px eight tabs still fit', small.over <= 1 && small.right <= 1100, JSON.stringify(small));
await shot('small');
await page.setViewportSize({ width: 1500, height: 950 });
await page.reload({ waitUntil: 'networkidle' });
await reopenProject(page);
await page.waitForTimeout(500);
check('after a restart: same tab, same price', /Concrete/.test(await text('.tool-tabs .active')) && Math.round(p3) === Math.round(money(await text(bar))), await text(bar));
await page.locator('button[title="Back to your projects"]').first().click().catch(() => {});
await page.waitForSelector('.dash-card', { timeout: 10000 }).catch(() => {});
check('the project card says how much slab and wall', /sq ft of slab, [\d,]+ sq ft of concrete and masonry walls/.test(await text('.dash-card')), await text('.dash-card'));

await browser.close();
console.log(errors.length ? `\n${errors.length} FAILED:\n${errors.join('\n')}` : '\nALL PASS');
if (errors.length) process.exitCode = 1;
