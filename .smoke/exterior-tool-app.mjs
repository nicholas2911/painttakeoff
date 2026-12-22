/* Tool Box phase 4, in the app: Exterior on with every other tool (five
 * tabs).
 *  - the step bar: Outside (shared with Paint) and Roof, with hints
 *  - siding is drawn once: Paint paints it, Exterior clads it; roofs and
 *    gables never reach Paint
 *  - pitch and product pickers in the list and right-click menu
 *  - a window placed on a gable comes off the gable, not Paint's walls
 *  - the estimate, This job and rates windows; its own invoice; the
 *    General Contractor's bid picks up the price
 *  - toolbar fit with five tabs, shortcuts, restart, project card
 *   node exterior-tool-app.mjs [--shots] */
import { chromium } from 'playwright-core';
import { getDocument } from '../app/node_modules/pdfjs-dist/legacy/build/pdf.mjs';
import { reopenProject, skipDoubleCheck } from './helpers.mjs';

const EXE = (await import('./chrome.mjs')).chromePath();
const PDF = 'C:/Users/Nicholas/Desktop/coding/paint-takeoff/friend-examples/2 Drawings - Architectural.pdf';
const errors = [];
const check = (n, ok, d = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? `  (${d})` : ''}`); if (!ok) errors.push(n); };
const SHOTS = process.argv.includes('--shots');
const shot = async (name) => { if (SHOTS) { await page.waitForTimeout(500); await page.screenshot({ path: `exterior-${name}.png` }); } };

const doc = await getDocument({ url: PDF, useSystemFonts: true }).promise;
const fp = doc.fingerprints[0];
await doc.destroy();
const KEY = `pt:v1:measure:${fp}:5`;

const browser = await chromium.launch({ executablePath: EXE });
const page = await browser.newPage({ viewport: { width: 1500, height: 950 } });
page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
page.on('dialog', (d) => d.accept());
await page.goto(process.env.PT_URL ?? 'http://localhost:5199/', { waitUntil: 'networkidle' });
await page.evaluate(() => {
  localStorage.clear();
  localStorage.setItem('pt:v1:tools-on', JSON.stringify(['walls', 'flooring', 'gc', 'exterior']));
});
await page.reload({ waitUntil: 'networkidle' });

const ls = (k) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null'), k);
const text = async (sel) => ((await page.locator(sel).first().textContent().catch(() => '')) ?? '').replace(/\s+/g, ' ');
const bar = '.statusbar .totals-bar';
const money = (s) => Number(((s ?? '').match(/\$([\d,]+(?:\.\d\d)?)/)?.[1] ?? 'NaN').replace(/,/g, ''));
const tab = async (name) => { await page.locator('.tool-tabs').getByRole('tab', { name, exact: true }).click(); await page.waitForTimeout(300); };

const yours = await page.locator('.dash-tools .tool-card:not(.tool-card-add) strong').allTextContents();
check('Home: Exterior is one of your tools', yours.join() === 'Paint,Walls & Ceilings,Flooring & Tile,General Contractor,Exterior', yours.join('|'));
const more = await page.locator('.dash-more .tool-more-item strong').allTextContents();
check('…Electrical is next "coming"', more[0] === 'Electrical' && !more.includes('Exterior'), more.join('|'));

// ---------- a project ----------
await page.setInputFiles('input[type=file]', PDF);
await page.waitForSelector('.modal .np-input.big');
await page.fill('.np-input.big', 'Outside Job');
await page.getByRole('button', { name: 'Create project' }).click();
await page.waitForSelector('.picker-modal');
await page.locator('.picker-footer .go-button').click();
await page.waitForFunction(() => document.querySelector('.pdf-canvas')?.width > 400, null, { timeout: 60000 });
const toPage5 = async () => { await page.fill('.page-input', '5'); await page.locator('.page-input').blur(); await page.waitForTimeout(900); };
await toPage5();
await page.selectOption('.preset-select', '1:75');
await page.waitForSelector('.modal');
await skipDoubleCheck(page);
await page.locator('.step-bar button', { hasText: 'No thanks' }).click().catch(() => {});
await page.locator('.unit-toggle button', { hasText: 'ft & in' }).click();

check('five tabs with short names', (await page.locator('.tool-tabs [role=tab]').allTextContents()).join() === 'Paint,Walls,Flooring,GC,Exterior', (await page.locator('.tool-tabs [role=tab]').allTextContents()).join('|'));
const toolbar = () => page.evaluate(() => {
  const tb = document.querySelector('.toolbar');
  const tabs = document.querySelector('.tool-tabs').getBoundingClientRect();
  return { rows: Math.round(tb.getBoundingClientRect().height / 48), h: tb.getBoundingClientRect().height, over: tb.scrollWidth - tb.clientWidth, right: tabs.right };
});
const wideBar = await toolbar();
check('…and the toolbar fits at 1500 px', wideBar.over <= 1 && wideBar.right <= 1500, JSON.stringify(wideBar));

const box = await page.locator('.viewer canvas').first().boundingBox();
const draw = async (...pts) => {
  for (const [x, y] of pts) { await page.mouse.click(box.x + x, box.y + y); await page.waitForTimeout(40); }
  const [x, y] = pts[pts.length - 1];
  await page.mouse.dblclick(box.x + x, box.y + y);
  await page.waitForTimeout(400);
};
const measure = async () => { await page.keyboard.press('m'); await page.waitForTimeout(300); };
const pickKind = (name) => page.locator('.kind-picker button').filter({ hasText: new RegExp(`^${name}$`) }).click();
const stop = async () => { await page.keyboard.press('Escape'); await page.keyboard.press('v'); await page.waitForTimeout(300); };

// ---------- an inside wall and siding on the Paint tab ----------
await measure();
await draw([120, 700], [320, 700]);
await pickKind('Siding');
await draw([120, 640], [420, 640], [420, 560]);
await stop();
const paintPrice = money(await text(bar));
await tab('Walls & Ceilings');
const wallsPrice = money(await text(bar));

// ---------- the Exterior tab ----------
await tab('Exterior');
const sidingOnly = money(await text(bar));
check('the siding Paint measured is priced here too', sidingOnly > 0 && /siding [\d,]+ sq ft/.test(await text(bar)), await text(bar));
await measure();
const kinds = await page.locator('.kind-picker button').allTextContents();
check('step bar: outside work, then the roof', kinds.join() === 'Siding,Siding area,Soffit,Fascia,Gutter,Roof,Eave,Rake,Ridge,Hip,Valley', kinds.join('|'));
check('…under Outside and Roof labels', (await page.locator('.kind-picker-label').allTextContents()).join() === 'Outside,Roof');
await pickKind('Siding area');
check('…with its own hint', /gable or wall face/.test(await text('.step-bar')));
await draw([500, 700], [700, 700], [600, 640]);
await pickKind('Gutter');
await draw([120, 520], [420, 520]);
await pickKind('Roof');
await draw([500, 200], [800, 200], [800, 300], [500, 300]);
await draw([500, 300], [800, 300], [800, 400], [500, 400]);
await pickKind('Eave');
await draw([500, 200], [800, 200]);
await draw([500, 400], [800, 400]);
await pickKind('Ridge');
await draw([500, 300], [800, 300]);
await pickKind('Rake');
await draw([500, 200], [500, 400]);
await shot('drawn');
await stop();
let items = (await ls(KEY)) ?? [];
const of = (p) => items.filter((m) => m.purpose === p);
check('everything was saved as what it is', of('roof').length === 2 && of('eave').length === 2 && of('ridge').length === 1 && of('rake').length === 1 && of('gutter').length === 1 && of('sidingarea').length === 1, items.map((m) => m.purpose ?? m.kind).join());
const eBar = await text(bar);
console.log('  Exterior bar:', eBar);
check('the bar: siding, gutters, roof and a price', /siding /.test(eBar) && /gutters /.test(eBar) && /roof [\d,]+ sq ft/.test(eBar) && money(eBar) > sidingOnly);

await tab('Paint');
check('Paint’s price is unchanged by roofs, gables and gutters', money(await text(bar)) === paintPrice, `${money(await text(bar))} vs ${paintPrice}`);
await tab('Walls & Ceilings');
check('Walls & Ceilings’ too', money(await text(bar)) === wallsPrice);
await tab('Exterior');

// ---------- list: pickers, pitch, true size ----------
if (!(await page.locator('.mp-row').count())) {
  await page.getByRole('button', { name: /^Measurements/ }).first().click();
  await page.waitForTimeout(400);
}
check('the list has Outside and Roof sections', /Outside/.test(await text('.measure-panel')) && (await page.locator('.mp-section-title', { hasText: /^Roof$/ }).count()) === 1);
check('the job bar shows the usual pitch', /5 products · usual pitch 6\/12/.test(await text('.mp-codes')));
const pitch = page.locator('select[aria-label="Pitch for Roof 1"]');
check('a slope starts at the usual pitch, R-1', /\(6\/12\)/.test((await pitch.locator('option').first().textContent()) ?? '') && /\(R-1\)/.test((await page.locator('select[aria-label="Roofing for Roof 1"] option').first().textContent()) ?? ''));
check('a rake takes its pitch from the roof', /From the roof/.test((await page.locator('select[aria-label="Pitch for Rake 1"] option').first().textContent()) ?? ''));
check('eaves and ridges have no pitch', (await page.locator('select[aria-label="Pitch for Eave 1"], select[aria-label="Pitch for Ridge 1"]').count()) === 0);
const slopeSF = async () => Number(((await page.locator('.mp-row', { hasText: 'Roof 1' }).first().locator('.ex-sloped').textContent()) ?? '').match(/[\d,.]+/)?.[0].replace(/,/g, ''));
const planSF = of('roof')[0].areaM2 / 0.09290304;
check('…and shows its size on the slope (× 1.118)', Math.abs((await slopeSF()) - planSF * Math.sqrt(1.25)) < 1, `${await slopeSF()} vs ${planSF}`);
await pitch.selectOption('12');
await page.waitForTimeout(300);
items = (await ls(KEY)) ?? [];
check('12/12 is saved on the slope and makes it bigger (× 1.414)', of('roof')[0].tools?.exterior?.pitch === 12 && Math.abs((await slopeSF()) - planSF * Math.SQRT2) < 1);
check('…and the price goes up', money(await text(bar)) > money(eBar));
const menu = page.locator('.measure-menu');
await page.locator('.mp-row', { hasText: 'Roof 1' }).first().click({ button: 'right' });
await menu.waitFor({ timeout: 3000 }).catch(() => {});
check('right-click: roofing and pitch chips', /Roofing/.test((await menu.textContent()) ?? '') && /Pitch/.test((await menu.textContent()) ?? ''));
await menu.locator('.mm-chips button', { hasText: /^6\/12$/ }).last().click();
await page.waitForTimeout(300);
items = (await ls(KEY)) ?? [];
check('…choosing 6/12 sets it', of('roof')[0].tools?.exterior?.pitch === 6);
await page.locator('.mp-chip', { hasText: /^Roof$/ }).click();
await page.waitForTimeout(200);
check('the Roof filter totals the roof', /Showing the roof only — roof [\d,]+ sq ft/.test(await text('.mp-filter-note')), await text('.mp-filter-note'));
await page.locator('.mp-chip', { hasText: /^All$/ }).click();
await shot('list');

// ---------- a window on the gable ----------
const SQFT = 0.09290304;
items.push({ id: 'win-1', kind: 'opening', label: 'W1', openType: 'window', point: { x: 10, y: 10 }, sfM2: 15 * SQFT, assignedTo: null, createdAt: 3 });
await page.evaluate(([k, v]) => localStorage.setItem(k, JSON.stringify(v)), [KEY, items]);
await page.reload({ waitUntil: 'networkidle' });
await reopenProject(page);
await page.waitForTimeout(300);
check('after a restart the Exterior tab is still showing', /Exterior/.test(await text('.tool-tabs .active')));
await toPage5();
if (!(await page.locator('.mp-row').count())) {
  await page.getByRole('button', { name: /^Measurements/ }).first().click();
  await page.waitForTimeout(400);
}
const winRow = page.locator('.mp-row', { hasText: 'W1' }).first();
const goes = await winRow.locator('select.mp-assign option').allTextContents();
check('a window can come off siding or a siding area, not a roof', goes.includes('Siding 1') && goes.includes('Siding area 1') && !goes.some((x) => /Roof|Eave|Gutter/.test(x)), goes.join('|'));
await page.keyboard.press('q');
const est = page.locator('[aria-label="Exterior estimate"]');
await est.waitFor({ timeout: 3000 }).catch(() => {});
check('Q opens the estimate, which flags the unplaced window', /1 door or window isn’t placed/.test((await est.textContent()) ?? ''));
await page.keyboard.press('Escape');
await tab('Paint');
const paintLoose = money(await text(bar));
check('unplaced, it comes off Paint’s inside walls', paintLoose < paintPrice, `${paintLoose} vs ${paintPrice}`);
await tab('Exterior');
await winRow.locator('select.mp-assign').selectOption({ label: 'Siding area 1' });
await page.waitForTimeout(300);
check('on the gable, the gable’s row shows it off', /−15/.test((await page.locator('.mp-row', { hasText: 'Siding area 1' }).first().textContent()) ?? ''), await page.locator('.mp-row', { hasText: 'Siding area 1' }).first().textContent());
await tab('Paint');
check('…and Paint’s inside walls are whole again', money(await text(bar)) === paintPrice, `${money(await text(bar))} vs ${paintPrice}`);
await tab('Exterior');

// ---------- the estimate ----------
await page.keyboard.press('q');
await est.waitFor({ timeout: 3000 }).catch(() => {});
const estText = async () => ((await est.textContent()) ?? '').replace(/\s+/g, ' ');
const price = async () => money(await page.locator('[data-testid=exterior-price]').textContent());
const e1 = await estText();
check('scopes: siding, gutters, roofing', /Siding[\d,]+ sq ft/.test(e1) && /Gutters[\d,]+ ft, \d+ downspout/.test(e1) && /Roofing[\d.]+ squares/.test(e1));
check('roof slopes with pitch, plan and true size; edges with true length', /Roof 1.*?6\/12/.test(e1) && /Rakes[\d,]+ ft[\d,]+ ft/.test(e1));
check('materials: siding boxes, shingles, starter, drip edge, ice-and-water', /S-1 Vinyl siding.*?200 sq ft each/.test(e1) && /R-1 Architectural shingles, 33.3 sq ft each/.test(e1) && /Starter shingles/.test(e1) && /Drip edge/.test(e1) && /Ice-and-water membrane/.test(e1));
check('says the rates are starting values', /starting rates/.test(e1));
check('no warnings about windows or missing edges now', !/isn’t placed|No eaves|No ridges/.test(e1));
const p1 = await price();
check('its price matches the bar', Math.round(p1) === Math.round(money(await text(bar))), `${p1} vs ${await text(bar)}`);
await shot('estimate');
if (SHOTS) { await est.locator('.invoice-doc').evaluate((el) => { el.scrollTo(0, 900); el.parentElement.scrollTo(0, 900); }); await shot('estimate-2'); }

// ---------- this job ----------
await est.getByRole('button', { name: 'This job…' }).click();
const jobWin = page.locator('.ex-job-modal');
await jobWin.waitFor({ timeout: 3000 }).catch(() => {});
check('This job… opens: three sidings, two roofings', (await jobWin.locator('table[aria-label="Siding products"] tbody tr').count()) === 3 && (await jobWin.locator('table[aria-label="Roofing products"] tbody tr').count()) === 2);
check('…corners read off the plan', /1 on the plan/.test((await jobWin.textContent()) ?? ''));
await shot('job');
const jobFits = await jobWin.evaluate((el) => el.scrollWidth - el.clientWidth);
check('…nothing cut off sideways', jobFits <= 1, String(jobFits));
await jobWin.locator('label', { hasText: 'Old roofing' }).locator('select').selectOption({ label: '1 layer' });
await jobWin.locator('label', { hasText: 'Hang a gutter on every eave traced' }).locator('input').check();
await page.waitForTimeout(200);
const saved = await page.evaluate(() => { const k = Object.keys(localStorage).find((x) => x.startsWith('pt:v1:exterior:')); return k ? JSON.parse(localStorage.getItem(k)) : null; });
check('…saved with the project', saved?.tearOff === 1 && saved?.eaveGutters === true);
await page.keyboard.press('Escape');
await page.waitForTimeout(200);
check('Esc closes This job only', !(await jobWin.isVisible()) && (await est.isVisible()));
const p2 = await price();
check('tear-off and more gutter raise the price', p2 > p1 && /Remove old roofing/.test(await estText()), `${p1} → ${p2}`);
await est.getByRole('button', { name: 'This job…' }).click();
await jobWin.locator('.ex-parts label', { hasText: 'Siding' }).locator('input').uncheck();
await page.keyboard.press('Escape');
await page.waitForTimeout(200);
check('a job without siding says so', /Not in this job: Siding/.test(await estText()) && !/S-1 Vinyl/.test(await estText()) && (await price()) < p2);
await est.getByRole('button', { name: 'This job…' }).click();
await jobWin.locator('.ex-parts label', { hasText: 'Siding' }).locator('input').check();
await page.keyboard.press('Escape');

// ---------- rates ----------
await est.getByRole('button', { name: 'Rates…' }).click();
const rates = page.locator('.ex-rates');
await rates.waitFor({ timeout: 3000 }).catch(() => {});
const labour = rates.locator('label', { hasText: 'Labour rate ($/hr)' }).locator('input');
await labour.fill('90');
await labour.blur();
await page.waitForTimeout(200);
check('Rates… edits are saved for every job', (await ls('pt:v1:exterior-pricebook'))?.labourRate === 90);
await shot('rates');
await rates.getByRole('button', { name: 'Done' }).click();
const p3 = await price();
check('dearer labour raises the estimate', p3 > p2, `${p2} → ${p3}`);

// ---------- invoice, the GC's bid ----------
await est.getByRole('button', { name: 'Create invoice' }).click();
await page.waitForSelector('.invoice-modal', { timeout: 3000 }).catch(() => {});
const inv = await text('.invoice-modal');
check('the invoice takes the scopes', /Roofing/.test(inv) && /Siding/.test(inv) && /Gutters/.test(inv), inv.slice(0, 160));
check('…as Exterior’s own invoice', (await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('pt:v1:invoices:')))).some((k) => k.endsWith(':exterior')));
await page.locator('.invoice-modal').getByRole('button', { name: 'Close', exact: true }).click();
await page.waitForTimeout(300);
await tab('General Contractor');
await page.keyboard.press('q');
const bidRow = page.locator('.gc-sheet table[aria-label="Your trades"] tbody tr', { hasText: 'Exterior' });
await bidRow.waitFor({ timeout: 3000 }).catch(() => {});
check('the General Contractor’s bid has Exterior’s live price', Math.abs(money(await bidRow.textContent()) - p3) < 0.011, `${await bidRow.textContent()} vs ${p3}`);
await page.keyboard.press('Escape');
await page.waitForTimeout(200);

// ---------- shortcuts, small window, dark, card ----------
await page.keyboard.press('?');
await page.waitForSelector('.shortcuts-modal', { timeout: 3000 }).catch(() => {});
check('shortcuts list: Q opens the Exterior estimate', /Open the estimate \(Exterior tab\)/.test(await text('.shortcuts-modal')));
await page.keyboard.press('Escape');
await tab('Exterior');
await page.setViewportSize({ width: 1100, height: 760 });
await page.waitForTimeout(400);
const small = await toolbar();
check('at 1100 px five tabs still fit', small.over <= 1 && small.right <= 1100, JSON.stringify(small));
await measure();
const cut = await page.evaluate(() => [...document.querySelectorAll('.kind-picker button')].filter((b) => { const r = b.getBoundingClientRect(); return r.right > innerWidth || r.width < 8; }).length);
check('…and every step bar button is on screen', cut === 0, `${cut} cut off`);
await shot('small');
await stop();
await page.setViewportSize({ width: 1500, height: 950 });
await page.locator('button[title="Back to your projects"]').first().click().catch(() => {});
await page.waitForSelector('.dash-card', { timeout: 10000 }).catch(() => {});
check('the project card has the roof', /of roof on the plan/.test(await text('.dash-card')), await text('.dash-card'));

await browser.close();
console.log(errors.length ? `\n${errors.length} FAILED:\n${errors.join('\n')}` : '\nALL PASS');
if (errors.length) process.exitCode = 1;
