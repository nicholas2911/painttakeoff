/* Tool Box phase 4, in the app: Plumbing on with every other tool, on a
 * generated three-sheet plan.
 *  - Count: find a fixture on every sheet, link it; a count that is
 *    Electrical's isn't asked about here
 *  - Cold (with hot beside it), Hot, Drain, Vent, Under slab, Gas; pipe
 *  - hookups, usual pipe, risers, average per hookup in This job
 *  - the estimate and its warnings, rates, its own invoice, the GC's bid
 *  - seven tabs fit, restart, project card
 *   node plumbing-app.mjs [--shots] */
import { checkClientCopy } from './client-copy.mjs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from './browser.mjs';
import { openPdf, reopenProject, skipDoubleCheck } from './helpers.mjs';
import { H, SYMBOL_A as TOILETS, SYMBOL_B as SINKS, W, writeSymbolPlan } from './symbol-plan.mjs';

const EXE = (await import('./chrome.mjs')).chromePath();
const errors = [];
const check = (n, ok, d = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? `  (${d})` : ''}`); if (!ok) errors.push(n); };
const SHOTS = process.argv.includes('--shots');
const shot = async (name) => { if (SHOTS) { await page.waitForTimeout(500); await page.screenshot({ path: `plumbing-${name}.png` }); } };

const PDF = path.join(os.tmpdir(), 'pt-plumbing.pdf');
writeSymbolPlan(PDF, 'PLUMBING PLAN');

const browser = await chromium.launch({ executablePath: EXE });
const page = await browser.newPage({ viewport: { width: 1500, height: 950 } });
page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
page.on('dialog', (d) => d.accept());
await page.goto(process.env.PT_URL ?? 'http://localhost:5199/', { waitUntil: 'networkidle' });
await page.evaluate(() => {
  localStorage.clear();
  localStorage.setItem('pt:v1:tools-on', JSON.stringify(['walls', 'flooring', 'gc', 'exterior', 'electrical', 'plumbing']));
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
const jobRow = () => page.evaluate(() => { const k = Object.keys(localStorage).find((x) => x.startsWith('pt:v1:plumbing:')); return k ? JSON.parse(localStorage.getItem(k)) : null; });

check('Plumbing is one of your tools', (await page.locator('.dash-tools .tool-card:not(.tool-card-add) strong').allTextContents()).at(-1) === 'Plumbing');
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
check('seven tabs, and the toolbar fits at 1500 px', (await page.locator('.tool-tabs [role=tab]').count()) === 7 && wide.over <= 1 && wide.right <= 1500, JSON.stringify(wide));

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

// ---------- fixtures ----------
await tab('Plumbing');
await page.getByRole('button', { name: 'Count', exact: true }).click();
await page.locator('.count-card').waitFor();
await page.waitForTimeout(400);
await boxAround(TOILETS[0][0], 13);
// Look on the other sheets first, say what it is after.
await page.getByRole('button', { name: 'Find it on the other 2 sheets' }).click();
await page.locator('.toast', { hasText: /Found \d+ more|None on/ }).waitFor({ timeout: 60000 }).catch(() => {});
const picker = page.locator('.count-card select[aria-label^="Fixture for"]');
check('the card asks for a fixture', (await picker.count()) === 1 && /Pick what this symbol is/.test(await text('.count-card')));
await picker.selectOption({ label: 'WC — Toilet' });
await page.waitForTimeout(250);
let s = await saved();
check('found on sheet 2 too, and both take the fixture picked after', s[1][0].points.length === 6 && s[2]?.[0]?.points.length === 4 && s[2][0].tools?.plumbing?.fixture === 'pl-wc' && s[2][0].label === 'Toilet');
check('the job has all 10', /Job:.*fixtures 10/.test(await text(bar)), await text(bar));

// The other symbol is Electrical's.
await page.keyboard.press('Escape');
await boxAround(SINKS[0][0], 11);
await page.keyboard.press('Escape');
await page.keyboard.press('v');
if (!(await page.locator('.measure-panel').count())) await page.getByRole('button', { name: /^Measurements/ }).first().click();
await page.waitForSelector('.measure-panel');
check('the job bar asks about the other count', /15 fixtures · 12 pipe types · 1 to link/.test(await text('.mp-codes')), await text('.mp-codes'));
await tab('Electrical');
check('Electrical asks about that one only, not the toilets', /· 1 to link/.test(await text('.mp-codes')), await text('.mp-codes'));
await page.locator('.mp-row', { hasText: '× 3' }).first().locator('select.el-device').selectOption({ label: 'L — Ceiling light' });
await page.waitForTimeout(200);
const wiredBar = await text(bar);
await tab('Plumbing');
check('…linked there, Plumbing stops asking', !/to link/.test(await text('.mp-codes')), await text('.mp-codes'));

// ---------- pipe ----------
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
check('step bar: six kinds of pipe', kinds.join() === 'Cold water,Hot water,Drain,Vent,Under slab,Gas', kinds.join('|'));
let y = 270;
for (const [name, x2] of [['Cold water', 360], ['Hot water', 200], ['Drain', 240], ['Vent', 300], ['Under slab', 330], ['Gas', 180]]) {
  await pickKind(name);
  await draw([120, y], [x2, y]);
  y -= 32;
}
await shot('drawn');
await page.keyboard.press('Escape');
await page.keyboard.press('v');
s = await saved();
check('saved as what they are', s[1].filter((m) => m.kind === 'length').map((m) => m.purpose).join() === 'coldwater,hotwater,drain,vent,underslab,gaspipe', s[1].map((m) => m.purpose ?? m.kind).join());
await page.getByRole('button', { name: /^Measurements/ }).first().click();
await page.waitForSelector('.measure-panel');
const sel = (l) => page.locator(`select[aria-label="${l}"]`);
const first = async (l) => (await sel(l).locator('option').first().textContent()) ?? '';
check('each run starts on the usual pipe for its kind', /\(P-1\)/.test(await first('Pipe for Cold water 1')) && /\(D-3\)/.test(await first('Pipe for Drain 1')) && /\(D-1\)/.test(await first('Pipe for Vent 1')) && /\(U-2\)/.test(await first('Pipe for Under slab 1')) && /\(G-1\)/.test(await first('Pipe for Gas 1')));
const was = money(await text(bar));
await sel('Lines in Cold water 1').selectOption('both');
await sel('Pipe for Drain 1').selectOption({ label: 'D-4 4 in. ABS' });
await page.waitForTimeout(250);
s = await saved();
check('hot beside it, and a bigger drain, are saved and cost more', s[1].find((m) => m.purpose === 'coldwater').tools?.plumbing?.hot === true && s[1].find((m) => m.purpose === 'drain').tools?.plumbing?.pipe === 'pl-d4' && money(await text(bar)) > was);
await page.locator('.mp-row', { hasText: 'Cold water 1' }).first().click({ button: 'right' });
const menu = page.locator('.measure-menu');
await menu.waitFor({ timeout: 3000 }).catch(() => {});
await menu.locator('.mm-chips button', { hasText: /^P-2$/ }).click();
await page.waitForTimeout(200);
check('right-click: pipe chips', (await saved())[1].find((m) => m.purpose === 'coldwater').tools?.plumbing?.pipe === 'pl-p2');
await page.locator('.mp-chip', { hasText: /^Pipe$/ }).click();
check('the Pipe filter totals it', /Showing pipe only — pipe [\d,]+'/.test(await text('.mp-filter-note')), await text('.mp-filter-note'));
await page.locator('.mp-chip', { hasText: /^All$/ }).click();
await shot('list');
await tab('Electrical');
check('Electrical’s price is untouched by pipe and fixtures', (await text(bar)) === wiredBar, `${await text(bar)} vs ${wiredBar}`);
await tab('Plumbing');

// ---------- the estimate ----------
await page.keyboard.press('q');
const est = page.locator('[aria-label="Plumbing estimate"]');
await est.waitFor({ timeout: 3000 }).catch(() => {});
const estText = async () => ((await est.textContent()) ?? '').replace(/\s+/g, ' ');
const price = async () => money(await page.locator('[data-testid=plumbing-price]').textContent());
const e1 = await estText();
check('fixtures by sheet', /WCToiletFixtures.*?: 6, .*?: 410/.test(e1), e1.match(/WCToilet.{0,60}/)?.[0]);
check('scopes by system', ['Fixtures10 fixtures', 'Water pipe', 'Drain & vent pipe', 'Under-slab drains', 'Gas pipe', 'Tests, permit and other costs'].every((x) => e1.includes(x)));
check('what was added, the stages, and a word on code', /At fixtures/.test(e1) && /Underground[\d.]+ hr/.test(e1) && /Check them, the slopes and the venting against the plumbing code/.test(e1));
check('it asks for the water heater', /No water heater in this price/.test(e1));
const p1 = await price();
check('its price matches the bar', Math.round(p1) === Math.round(money(await text(bar))), `${p1} vs ${await text(bar)}`);
await shot('estimate');
if (SHOTS) { await est.locator('.invoice-doc').evaluate((el) => { el.scrollTo(0, 700); el.parentElement.scrollTo(0, 700); }); await shot('estimate-2'); }

// ---------- this job ----------
await est.getByRole('button', { name: 'This job…' }).click();
const jobWin = page.locator('.pl-job-modal');
await jobWin.waitFor({ timeout: 3000 }).catch(() => {});
await jobWin.getByRole('button', { name: '+ Add riser' }).click();
const fit = await jobWin.evaluate((el) => ({ modal: el.scrollWidth - el.clientWidth, tables: [...el.querySelectorAll('.job-scroll, .pb-group')].map((x) => x.scrollWidth - x.clientWidth) }));
check('This job… fits, nothing cut off sideways', fit.modal <= 1 && fit.tables.every((x) => x <= 1), JSON.stringify(fit));
await shot('job');
if (SHOTS) for (const [i, top] of [[2, 700], [3, 99999]]) { await jobWin.evaluate((el, t) => { for (const x of [el, ...el.querySelectorAll('*')]) if (x.scrollHeight > x.clientHeight + 40 && getComputedStyle(x).overflowY !== 'visible') x.scrollTo(0, t); }, top); await shot(`job-${i}`); }
const rowOf = async (table, label, name) => {
  const rows = jobWin.locator(`table[aria-label="${table}"] tbody tr`);
  const i = await rows.locator(`input[aria-label="${label}"]`).evaluateAll((els, n) => els.findIndex((e) => e.value === n), name);
  return rows.nth(i);
};
const typeIn = async (loc, v) => { await loc.fill(v); await loc.blur(); await page.waitForTimeout(150); };
await typeIn((await rowOf('Fixtures', 'Code', 'WH')).getByLabel('Add', { exact: true }), '1');
await typeIn(jobWin.getByLabel('Riser height'), '18');
await typeIn((await rowOf('Pipe', 'Code', 'P-1')).getByLabel('Average per hookup'), '1,200');
let j = await jobRow();
check('“1,200” means twelve hundred', j.pipes[0].avgFt === 1200, j.pipes[0].avgFt);
await typeIn((await rowOf('Pipe', 'Code', 'P-1')).getByLabel('Average per hookup'), '25');
await typeIn((await rowOf('Pipe', 'Code', 'D-1')).getByLabel('Fittings'), '80');
await jobWin.getByLabel('Usual pipe: Vent').selectOption({ label: 'D-2 2 in. ABS' });
const wc = jobWin.locator('table[aria-label="Hookups"] tbody tr').first();
await wc.getByLabel('Vent').selectOption('none');
await typeIn(jobWin.getByLabel('Permit and inspection'), '250');
j = await jobRow();
check('everything typed is saved', j.fixtures.find((f) => f.id === 'pl-wh').extra === 1 && j.risers[0].ft === 18 && j.pipes[0].avgFt === 25 && Math.abs(j.pipes.find((p) => p.id === 'pl-d1').fittings - 0.8) < 1e-9 && j.usual.vent === 'pl-d2' && j.fixtures[0].vent === 'none' && j.permit === 250);
await page.keyboard.press('Escape');
await page.waitForTimeout(200);
const e2 = await estText();
// 10 toilets' cold + the heater's cold and hot = 12 hookups at 25 ft.
check('Esc closes This job only; the estimate follows', (await est.isVisible()) && !/No water heater/.test(e2) && /12 hookups at 25 ft each/.test(e2) && /18 ft/.test(e2) && /Permit and inspection/.test(e2), e2.match(/\d+ hookups at.{0,12}/)?.[0]);
const p2 = await price();
await est.getByRole('button', { name: 'Rates…' }).click();
const rates = page.locator('.pl-rates');
await rates.waitFor({ timeout: 3000 }).catch(() => {});
await typeIn(rates.locator('label', { hasText: 'Labour rate ($/hr)' }).locator('input'), '110');
await shot('rates');
await rates.getByRole('button', { name: 'Done' }).click();
const p3 = await price();
check('Rates… saves for every job and raises the price', (await page.evaluate(() => JSON.parse(localStorage.getItem('pt:v1:plumbing-pricebook')).labourRate)) === 110 && p3 > p2, `${p2} → ${p3}`);

// ---------- invoice, the GC's bid ----------
await checkClientCopy({ page, est, trade: 'Plumbing', id: 'plumbing', check });
await est.getByRole('button', { name: 'Create invoice' }).click();
await page.waitForSelector('.invoice-modal', { timeout: 3000 }).catch(() => {});
const inv = await text('.invoice-modal');
check('the invoice takes the scopes, as Plumbing’s own', /Drain & vent pipe/.test(inv) && /Under-slab drains/.test(inv) && (await page.evaluate(() => Object.keys(localStorage).some((k) => k.startsWith('pt:v1:invoices:') && k.endsWith(':plumbing')))));
await page.locator('.invoice-modal').getByRole('button', { name: 'Close', exact: true }).click();
await page.waitForTimeout(300);
await tab('GC').catch(() => tab('General Contractor'));
await page.keyboard.press('q');
const bid = page.locator('.gc-sheet table[aria-label="Your trades"] tbody tr', { hasText: 'Plumbing' });
await bid.waitFor({ timeout: 3000 }).catch(() => {});
check('the General Contractor’s bid has the live price', Math.abs(money(await bid.textContent()) - p3) < 0.011, `${await bid.textContent()} vs ${p3}`);
await page.keyboard.press('Escape');
await page.waitForTimeout(200);

// ---------- shortcuts, small window, restart, card ----------
await page.keyboard.press('?');
await page.waitForSelector('.shortcuts-modal', { timeout: 3000 }).catch(() => {});
check('shortcuts list: Q opens the Plumbing estimate', /Open the estimate \(Plumbing tab\)/.test(await text('.shortcuts-modal')));
await page.keyboard.press('Escape');
await tab('Plumbing');
await page.setViewportSize({ width: 1100, height: 760 });
await page.waitForTimeout(400);
const small = await toolbar();
check('at 1100 px seven tabs still fit', small.over <= 1 && small.right <= 1100, JSON.stringify(small));
await shot('small');
await page.setViewportSize({ width: 1500, height: 950 });
await page.reload({ waitUntil: 'networkidle' });
await reopenProject(page);
await page.waitForTimeout(500);
check('after a restart: same tab, same price', /Plumbing/.test(await text('.tool-tabs .active')) && Math.round(p3) === Math.round(money(await text(bar))), await text(bar));
await page.locator('button[title="Back to your projects"]').first().click().catch(() => {});
await page.waitForSelector('.dash-card', { timeout: 10000 }).catch(() => {});
check('the project card counts the fixtures', /10 plumbing fixtures/.test(await text('.dash-card')), await text('.dash-card'));

await browser.close();
console.log(errors.length ? `\n${errors.length} FAILED:\n${errors.join('\n')}` : '\nALL PASS');
if (errors.length) process.exitCode = 1;
