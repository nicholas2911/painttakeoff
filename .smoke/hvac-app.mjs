/* Tool Box phase 4, in the app: HVAC on with every other tool, on a
 * generated three-sheet plan.
 *  - with every tool on, Home and Tools have nothing left to announce
 *  - Count: find a diffuser on every sheet, link it; a count that is
 *    Electrical's isn't asked about here
 *  - Supply, Return, Exhaust, Flex, Refrigerant, Heating water, Condensate;
 *    each duct run's size, typed or picked, in inches or millimetres
 *  - hookups, usual sizes, insulation, risers in This job
 *  - the estimate and its warnings, rates, its own invoice, the GC's bid
 *  - nine tabs fit, restart, project card
 *   node hvac-app.mjs [--shots] */
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { openPdf, reopenProject, skipDoubleCheck } from './helpers.mjs';
import { H, SYMBOL_A as DIFFUSERS, SYMBOL_B as LIGHTS, W, writeSymbolPlan } from './symbol-plan.mjs';

const EXE = (await import('./chrome.mjs')).chromePath();
const errors = [];
const check = (n, ok, d = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? `  (${d})` : ''}`); if (!ok) errors.push(n); };
const SHOTS = process.argv.includes('--shots');
const shot = async (name) => { if (SHOTS) { await page.waitForTimeout(500); await page.screenshot({ path: `hvac-${name}.png` }); } };

const PDF = path.join(os.tmpdir(), 'pt-hvac.pdf');
writeSymbolPlan(PDF, 'MECHANICAL PLAN');

const browser = await chromium.launch({ executablePath: EXE });
const page = await browser.newPage({ viewport: { width: 1500, height: 950 } });
page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
page.on('dialog', (d) => d.accept());
page.setDefaultTimeout(8000);
await page.goto(process.env.PT_URL ?? 'http://localhost:5199/', { waitUntil: 'networkidle' });
await page.evaluate(() => {
  localStorage.clear();
  localStorage.setItem('pt:v1:tools-on', JSON.stringify(['walls', 'flooring', 'gc', 'exterior', 'electrical', 'plumbing', 'concrete', 'hvac']));
});
await page.reload({ waitUntil: 'networkidle' });

const text = async (sel) => ((await page.locator(sel).first().textContent().catch(() => '')) ?? '').replace(/\s+/g, ' ');
const bar = '.statusbar .totals-bar';
const money = (s) => Number(((s ?? '').match(/\$([\d,]+(?:\.\d\d)?)/)?.[1] ?? 'NaN').replace(/,/g, ''));
const tab = async (name) => { await page.locator('.tool-tabs').getByRole('tab', { name, exact: true }).click(); await page.waitForTimeout(300); };
const saved = () => page.evaluate(() => {
  const out = {};
  for (const k of Object.keys(localStorage)) if (k.startsWith('pt:v1:measure:')) out[k.split(':').pop()] = JSON.parse(localStorage.getItem(k));
  return out;
});
const jobRow = () => page.evaluate(() => { const k = Object.keys(localStorage).find((x) => x.startsWith('pt:v1:hvac:')); return k ? JSON.parse(localStorage.getItem(k)) : null; });

check('HVAC is one of your tools', (await page.locator('.dash-tools .tool-card:not(.tool-card-add) strong').allTextContents()).at(-1) === 'HVAC');
check('every tool on: Home announces nothing more', (await page.locator('.tool-more-item, .tool-card-add').count()) === 0 && (await text('.dash-more-link')) === 'See your tools' && !/All 0/.test(await text('body')), await text('.dash-more'));
await shot('home');
await page.locator('.dash-more-link').click();
await page.locator('.tools-page').waitFor();
check('…nor does the Tools page', (await page.locator('.tools-page .tool-more-item').count()) === 0 && !/Coming to the Tool Box|on the way/.test(await text('.tools-page')));
await shot('tools');
await page.getByRole('button', { name: '← Home' }).click();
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
check('nine tabs, and the toolbar fits at 1500 px', (await page.locator('.tool-tabs [role=tab]').count()) === 9 && wide.over <= 1 && wide.right <= 1500, JSON.stringify(wide));

const at = async (x, yUp) => { const b = await page.locator('.pdf-canvas').first().boundingBox(); return [b.x + (x / W) * b.width, b.y + ((H - yUp) / H) * b.height]; };
const boxAround = async ([x, y], r) => {
  const a = await at(x - r, y + r), b = await at(x + r, y - r);
  await page.mouse.move(...a);
  await page.mouse.down();
  await page.mouse.move((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, { steps: 4 });
  await page.mouse.move(...b, { steps: 4 });
  await page.mouse.up();
  await page.locator('.count-total').waitFor({ timeout: 30000 });
  await page.waitForFunction(() => !document.querySelector('.count-card')?.textContent?.includes('Counting…'), null, { timeout: 30000 });
};

// ---------- diffusers ----------
await tab('HVAC');
await page.getByRole('button', { name: 'Count', exact: true }).click();
await page.locator('.count-card').waitFor();
await page.waitForTimeout(400);
await boxAround(DIFFUSERS[0][0], 13);
await page.getByRole('button', { name: 'Find it on the other 2 sheets' }).click();
await page.locator('.toast', { hasText: /Found \d+ more|None on/ }).waitFor({ timeout: 60000 }).catch(() => {});
const picker = page.locator('.count-card select[aria-label^="Item for"]');
check('the card asks for an item', (await picker.count()) === 1 && /Pick what this symbol is/.test(await text('.count-card')));
await picker.selectOption({ label: 'SD — Ceiling diffuser, 24 × 24' });
await page.waitForTimeout(250);
let s = await saved();
check('found on sheet 2 too, and both take the item', s[1][0].points.length === 6 && s[2]?.[0]?.points.length === 4 && s[2][0].tools?.hvac?.item === 'hv-sd' && s[2][0].label === 'Ceiling diffuser, 24 × 24');
check('the job has all 10', /Job:.*HVAC items 10/.test(await text(bar)), await text(bar));
await page.keyboard.press('Escape');
await boxAround(LIGHTS[0][0], 11);
await page.keyboard.press('Escape');
await page.keyboard.press('v');
if (!(await page.locator('.measure-panel').count())) await page.getByRole('button', { name: /^Measurements/ }).first().click();
await page.waitForSelector('.measure-panel');
check('the job bar asks about the other count', /20 items · duct in inches · 1 to link/.test(await text('.mp-codes')), await text('.mp-codes'));
await tab('Electrical');
check('Electrical asks about that one only, not the diffusers', /· 1 to link/.test(await text('.mp-codes')), await text('.mp-codes'));
await page.locator('.mp-row', { hasText: '× 3' }).first().locator('select.el-device').selectOption({ label: 'L — Ceiling light' });
await page.waitForTimeout(200);
const wiredBar = await text(bar);
await tab('HVAC');
check('…linked there, HVAC stops asking', !/to link/.test(await text('.mp-codes')), await text('.mp-codes'));

// ---------- duct and pipe ----------
const draw = async (...pts) => {
  for (const p of pts) { await page.mouse.click(...(await at(...p))); await page.waitForTimeout(250); }
  await page.mouse.dblclick(...(await at(...pts[pts.length - 1])));
  await page.waitForTimeout(400);
};
const pickKind = (name) => page.locator('.kind-picker button').filter({ hasText: new RegExp(`^${name}$`) }).click();
await page.locator('.mp-close').click();
await page.keyboard.press('m');
await page.waitForTimeout(400);
const kinds = await page.locator('.kind-picker button').allTextContents();
check('step bar: four kinds of duct, three of pipe', kinds.join() === 'Supply duct,Return duct,Exhaust or fresh air,Flex duct,Refrigerant,Heating or chilled water,Condensate', kinds.join('|'));
const stepBar = await page.locator('.step-bar').evaluate((el) => ({ over: el.scrollWidth - el.clientWidth, h: el.getBoundingClientRect().height }));
check('…and the step bar isn’t cut off', stepBar.over <= 1, JSON.stringify(stepBar));
let y = 270;
for (const [name, x2] of [['Supply duct', 360], ['Return duct', 200], ['Exhaust or fresh air', 240], ['Flex duct', 180], ['Refrigerant', 330], ['Heating or chilled water', 300], ['Condensate', 180]]) {
  await pickKind(name);
  await draw([120, y], [x2, y]);
  y -= 28;
}
await shot('drawn');
await page.keyboard.press('Escape');
await page.keyboard.press('v');
s = await saved();
check('saved as what they are', s[1].filter((m) => m.kind === 'length').map((m) => m.purpose).join() === 'supplyduct,returnduct,exhaustduct,flexduct,lineset,heatpipe,condensate', s[1].map((m) => m.purpose ?? m.kind).join());
await page.getByRole('button', { name: /^Measurements/ }).first().click();
await page.waitForSelector('.measure-panel');
check('it says how many runs have no size yet', /4 without a size/.test(await text('.mp-codes')), await text('.mp-codes'));
const sizeBox = (l) => page.locator(`input[aria-label="Size of ${l}"]`);
const run = async (purpose) => (await saved())[1].find((m) => m.purpose === purpose);
const typeIn = async (loc, v) => { await loc.fill(v); await loc.blur(); await page.waitForTimeout(150); };
check('an empty box shows the usual size', (await sizeBox('Supply duct 1').getAttribute('placeholder')) === '(16 × 8)' && (await sizeBox('Flex duct 1').getAttribute('placeholder')) === '(8 ø)');
const was = money(await text(bar));
await typeIn(sizeBox('Supply duct 1'), '24x12');
check('24x12 is saved, shown and priced', (await run('supplyduct')).tools.hvac.size.join() === '24,12' && (await sizeBox('Supply duct 1').inputValue()) === '24 × 12' && money(await text(bar)) > was);
await typeIn(sizeBox('Return duct 1'), '600x300');
check('600x300 in inches is marked, not saved', (await sizeBox('Return duct 1').getAttribute('aria-invalid')) === 'true' && !(await run('returnduct')).tools?.hvac && /type mm after it/.test((await sizeBox('Return duct 1').getAttribute('title')) ?? ''));
await typeIn(sizeBox('Return duct 1'), '600x300mm');
check('…with mm after it, it’s 23.62 × 11.81 in.', (await sizeBox('Return duct 1').inputValue()) === '23.62 × 11.81' && Math.abs((await run('returnduct')).tools.hvac.size[0] - 23.622) < 0.001, await sizeBox('Return duct 1').inputValue());
await typeIn(sizeBox('Flex duct 1'), '12x8');
check('flex can only be round', (await sizeBox('Flex duct 1').getAttribute('aria-invalid')) === 'true' && !(await run('flexduct')).tools?.hvac);
await sizeBox('Flex duct 1').focus();
await page.keyboard.press('Escape');
check('Esc in the box puts back what was there', (await sizeBox('Flex duct 1').inputValue()) === '' && (await page.locator('.measure-panel').count()) === 1);
await typeIn(sizeBox('Flex duct 1'), '8"');
await page.locator('select[aria-label="Insulation on Supply duct 1"]').selectOption('wrap');
await page.locator('select[aria-label="Lines in Heating or chilled water 1"]').selectOption('both');
await page.locator('select[aria-label="Pipe for Heating or chilled water 1"]').selectOption({ label: 'H-2 ¾ in. copper, type L' });
await page.waitForTimeout(200);
check('wrap, supply + return and the pipe are saved', (await run('supplyduct')).tools.hvac.insul === 'wrap' && (await run('heatpipe')).tools.hvac.pair === true && (await run('heatpipe')).tools.hvac.pipe === 'hv-h2');
const cut = await page.locator('.measure-panel input.hv-size').evaluateAll((els) => els.filter((e) => e.scrollWidth > e.clientWidth).map((e) => e.value));
check('long sizes show whole in the list', !cut.length, cut.join('|'));
const listFit = await page.locator('.measure-panel').evaluate((el) => el.scrollWidth - el.clientWidth);
check('the list isn’t cut off', listFit <= 1, listFit);
await page.locator('.mp-row', { hasText: 'Exhaust or fresh air 1' }).first().click({ button: 'right' });
const menu = page.locator('.measure-menu');
await menu.waitFor({ timeout: 3000 }).catch(() => {});
await shot('menu');
await menu.locator('.mm-chips button', { hasText: /^8 ø$/ }).click();
await page.waitForTimeout(200);
check('right-click: a size already on the job', (await run('exhaustduct')).tools?.hvac?.size?.join() === '8');
check('every run has its size now', !/without a size/.test(await text('.mp-codes')), await text('.mp-codes'));
await page.locator('.mp-chip', { hasText: /^Duct$/ }).click();
check('the Duct filter totals it', /Showing duct only — duct [\d,]+'/.test(await text('.mp-filter-note')), await text('.mp-filter-note'));
await page.locator('.mp-chip', { hasText: /^HVAC pipe$/ }).click();
check('…and the pipe filter', /Showing HVAC pipe only — pipe [\d,]+'/.test(await text('.mp-filter-note')), await text('.mp-filter-note'));
await page.locator('.mp-chip', { hasText: /^All$/ }).click();
await shot('list');
await tab('Electrical');
check('Electrical’s price is untouched', (await text(bar)) === wiredBar, `${await text(bar)} vs ${wiredBar}`);
await tab('HVAC');

// ---------- the estimate ----------
await page.keyboard.press('q');
const est = page.locator('[aria-label="HVAC estimate"]');
await est.waitFor({ timeout: 3000 }).catch(() => {});
const estText = async () => ((await est.textContent()) ?? '').replace(/\s+/g, ' ');
const price = async () => money(await page.locator('[data-testid=hvac-price]').textContent());
const e1 = await estText();
check('diffusers by sheet', /SDCeiling diffuser, 24 × 24Diffusers & grilles.*?: 6, .*?: 410/.test(e1), e1.match(/SDCeiling.{0,90}/)?.[0]);
check('its scopes', ['Diffusers & grilles10 pieces', 'Sheet metal duct', 'Flex duct', 'Duct insulation', 'HVAC pipe'].every((x) => e1.includes(x)));
// 240 pt at 1:100 is 27.78 ft: × 6 sq ft = 166.7, × 1.156 = 192.7 lb.
check('duct by size: gauge, metal and weight', /Supply duct, 24 × 12 in\.Wrapped2428 ft——167 sq ft193 lb/.test(e1), e1.match(/Supply duct, 24.{0,60}/)?.[0]);
check('ten short flexes with the traced one', /Flex duct, 8 in\. round7 ft60 ft—67 ft/.test(e1), e1.match(/Flex duct, 8.{0,40}/)?.[0]);
check('it says what to check and what isn’t in', /check both against the drawings and the specification/.test(e1) && /Testing and balancing isn’t in this price/.test(e1) && /No furnace, air handler/.test(e1));
const p1 = await price();
check('its price matches the bar', Math.round(p1) === Math.round(money(await text(bar))), `${p1} vs ${await text(bar)}`);
const docFit = await est.locator('.invoice-doc').evaluate((el) => el.scrollWidth - el.clientWidth);
check('no table is wider than the page', docFit <= 1, docFit);
await shot('estimate');
if (SHOTS) for (const [i, top] of [[2, 700], [3, 1500]]) { await est.locator('.invoice-doc').evaluate((el, t) => { el.scrollTo(0, t); el.parentElement.scrollTo(0, t); }, top); await shot(`estimate-${i}`); }

// ---------- this job ----------
await est.getByRole('button', { name: 'This job…' }).click();
const jobWin = page.locator('.pl-job-modal');
await jobWin.waitFor({ timeout: 3000 }).catch(() => {});
await jobWin.getByRole('button', { name: '+ Add riser' }).click();
const fit = await jobWin.evaluate((el) => ({ modal: el.scrollWidth - el.clientWidth, tables: [...el.querySelectorAll('.job-scroll, .pb-group')].map((x) => x.scrollWidth - x.clientWidth) }));
check('This job… fits, nothing cut off sideways', fit.modal <= 1 && fit.tables.every((x) => x <= 1), JSON.stringify(fit));
// A menu or box squeezed by its table doesn't show its value. Names and
// pipes may run on: they have their own row to read.
const findSqueezed = () => jobWin.locator('select, table input:not([type=checkbox]), .pb-field input').evaluateAll((els) => {
  const c = document.createElement('canvas').getContext('2d');
  return els
    .filter((e) => !/^(Name|Pipe|Riser pipe|Working conditions)$/.test(e.ariaLabel) && !/^Usual pipe/.test(e.ariaLabel))
    .filter((e) => {
      const st = getComputedStyle(e);
      c.font = st.font;
      if (e.tagName === 'SELECT') return c.measureText(e.selectedOptions[0].text).width + 27 > e.clientWidth;
      const inside = e.getBoundingClientRect().width - ['paddingLeft', 'paddingRight', 'borderLeftWidth', 'borderRightWidth'].reduce((sum, k) => sum + parseFloat(st[k]), 0);
      return c.measureText(e.value || e.placeholder).width > inside + 0.5;
    })
    .map((e) => `${e.closest('table')?.ariaLabel ?? 'grid'}: ${e.ariaLabel}`);
});
const squeezed = await findSqueezed();
check('every menu and number shows its value', !squeezed.length, [...new Set(squeezed)].join('|'));
const priceBox = jobWin.locator('table[aria-label="Items"] input[aria-label="Price"]').first();
await priceBox.evaluate((e) => { e.style.width = '40px'; });
check('…and a box made too narrow is caught', (await findSqueezed()).join() === 'Items: Price', (await findSqueezed()).join('|'));
await priceBox.evaluate((e) => { e.style.width = ''; });
await shot('job');
if (SHOTS) for (const [i, top] of [[2, 700], [3, 1300], [4, 99999]]) { await jobWin.evaluate((el, t) => { for (const x of [el, ...el.querySelectorAll('*')]) if (x.scrollHeight > x.clientHeight + 40 && getComputedStyle(x).overflowY !== 'visible') x.scrollTo(0, t); }, top); await shot(`job-${i}`); }
const rowOf = async (table, code) => {
  const rows = jobWin.locator(`table[aria-label="${table}"] tbody tr`);
  const i = await rows.locator('input[aria-label="Code"]').evaluateAll((els, n) => els.findIndex((e) => e.value === n), code);
  return rows.nth(i);
};
await typeIn((await rowOf('Items', 'RTU')).getByLabel('Add', { exact: true }), '1');
await typeIn((await rowOf('Items', 'RTU')).getByLabel('Price', { exact: true }), '14,500');
let j = await jobRow();
check('“14,500” means fourteen thousand five hundred', j.items.find((x) => x.code === 'RTU').price === 14500);
const hook = jobWin.locator('table[aria-label="Hookups"] tbody tr', { hasText: 'Ceiling diffuser' });
await typeIn(hook.getByLabel('Connection size'), '10');
await typeIn(hook.getByLabel('Length each'), '8');
await typeIn(jobWin.getByLabel('Riser size'), '24x12');
await typeIn(jobWin.getByLabel('Riser height'), '14');
await typeIn(jobWin.getByLabel('Usual size: Return duct'), '30x10');
await typeIn(jobWin.getByLabel('Usual size: Supply duct'), '');
await jobWin.getByLabel('Insulation: Return duct').selectOption('liner');
await jobWin.getByLabel('Metal thickness').selectOption('1');
await jobWin.getByLabel('Testing and balancing').selectOption('in');
await typeIn(jobWin.getByLabel('Crane and lifts'), '900');
j = await jobRow();
const sd = j.items.find((x) => x.code === 'SD');
check('everything typed is saved', j.items.find((x) => x.code === 'RTU').extra === 1 && sd.connIn === 10 && sd.connFt === 8 && j.risers[0].size.join() === '24,12' && j.risers[0].ft === 14 && j.usualSize.returnduct.join() === '30,10' && j.insul.returnduct === 'liner' && j.heavier === 1 && j.balance && j.crane === 900);
check('a usual size can’t be emptied', j.usualSize.supplyduct.join() === '16,8' && (await jobWin.getByLabel('Usual size: Supply duct').inputValue()) === '16 × 8', await jobWin.getByLabel('Usual size: Supply duct').inputValue());
await jobWin.getByLabel('Duct sizes in').selectOption('mm');
check('in millimetres: same duct, shown in mm', (await jobWin.getByLabel('Usual size: Return duct').inputValue()) === '762 × 254' && (await jobWin.getByLabel('Riser size').inputValue()) === '610 × 305');
await typeIn(jobWin.getByLabel('Usual size: Return duct'), '800x250');
check('…and typed in mm', Math.abs((await jobRow()).usualSize.returnduct[0] - 800 / 25.4) < 1e-9);
await page.keyboard.press('Escape');
await page.waitForTimeout(200);
const e2 = await estText();
check('Esc closes This job only; the estimate follows, in mm', (await est.isVisible()) && /Supply duct, 610 × 305 mm/.test(e2) && /Return duct, 600 × 300 mmLined/.test(e2) && /RTURooftop unit/.test(e2) && !/No furnace/.test(e2) && /Testing and balancing, Crane and lifts/.test(e2) && !/balancing isn’t/.test(e2), e2.match(/Return duct, .{0,40}/)?.[0]);
const p2 = await price();
check('dearer, and still the bar’s price', p2 > p1 && Math.round(p2) === Math.round(money(await text(bar))), `${p1} → ${p2}`);
await est.getByRole('button', { name: 'Rates…' }).click();
const rates = page.locator('.hv-rates');
await rates.waitFor({ timeout: 3000 }).catch(() => {});
await shot('rates');
await typeIn(rates.locator('label', { hasText: 'Labour rate ($/hr)' }).locator('input'), '110');
await rates.getByRole('button', { name: 'Done' }).click();
const p3 = await price();
check('Rates… saves for every job and raises the price', (await page.evaluate(() => JSON.parse(localStorage.getItem('pt:v1:hvac-pricebook')).labourRate)) === 110 && p3 > p2, `${p2} → ${p3}`);

// ---------- invoice, the GC's bid ----------
await est.getByRole('button', { name: 'Create invoice' }).click();
await page.waitForSelector('.invoice-modal', { timeout: 3000 }).catch(() => {});
const inv = await text('.invoice-modal');
check('the invoice takes the scopes, as HVAC’s own', /Sheet metal duct/.test(inv) && /Equipment/.test(inv) && (await page.evaluate(() => Object.keys(localStorage).some((k) => k.startsWith('pt:v1:invoices:') && k.endsWith(':hvac')))));
await page.locator('.invoice-modal').getByRole('button', { name: 'Close', exact: true }).click();
await page.waitForTimeout(300);
await tab('General Contractor');
await page.keyboard.press('q');
const bid = page.locator('.gc-sheet table[aria-label="Your trades"] tbody tr', { hasText: 'HVAC' });
await bid.waitFor({ timeout: 3000 }).catch(() => {});
check('the General Contractor’s bid has the live price', Math.abs(money(await bid.textContent()) - p3) < 0.011, `${await bid.textContent()} vs ${p3}`);
await page.keyboard.press('Escape');
await page.waitForTimeout(200);

// ---------- shortcuts, small window, restart, card ----------
await page.keyboard.press('?');
await page.waitForSelector('.shortcuts-modal', { timeout: 3000 }).catch(() => {});
check('shortcuts list: Q opens the HVAC estimate', /Open the estimate \(HVAC tab\)/.test(await text('.shortcuts-modal')));
await page.keyboard.press('Escape');
await tab('HVAC');
await page.setViewportSize({ width: 1100, height: 760 });
await page.waitForTimeout(400);
const small = await toolbar();
check('at 1100 px nine tabs still fit', small.over <= 1 && small.right <= 1100, JSON.stringify(small));
await shot('small');
await page.setViewportSize({ width: 1500, height: 950 });
await page.reload({ waitUntil: 'networkidle' });
await reopenProject(page);
await page.waitForTimeout(500);
check('after a restart: same tab, same price', /HVAC/.test(await text('.tool-tabs .active')) && Math.round(p3) === Math.round(money(await text(bar))), await text(bar));
await page.locator('button[title="Back to your projects"]').first().click().catch(() => {});
await page.waitForSelector('.dash-card', { timeout: 10000 }).catch(() => {});
check('the project card counts the items', /10 HVAC items/.test(await text('.dash-card')), await text('.dash-card'));

await browser.close();
console.log(errors.length ? `\n${errors.length} FAILED:\n${errors.join('\n')}` : '\nALL PASS');
if (errors.length) process.exitCode = 1;
