/* Tool Box phase 4, in the app: Electrical on with every other tool, on a
 * generated three-sheet plan (receptacles and lights; none on sheet 3).
 *  - Count: box one receptacle, find it on the other sheets, link it to a
 *    device; the other tabs still offer doors and windows
 *  - Circuit, Home run, Feeder, Low voltage; wire, breaker, circuits
 *  - counts and wiring never reach the other tools' prices
 *  - the estimate, This job and rates windows; its own invoice; the
 *    General Contractor's bid picks up the price
 *  - six tabs fit, shortcuts, restart, project card
 *   node electrical-app.mjs [--shots] */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { openPdf, reopenProject, skipDoubleCheck } from './helpers.mjs';

const EXE = (await import('./chrome.mjs')).chromePath();
const errors = [];
const check = (n, ok, d = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? `  (${d})` : ''}`); if (!ok) errors.push(n); };
const SHOTS = process.argv.includes('--shots');
const shot = async (name) => { if (SHOTS) { await page.waitForTimeout(500); await page.screenshot({ path: `electrical-${name}.png` }); } };

// ---------- a hand-written plan, three sheets ----------
const W = 842, H = 595, K = 0.5523;
const circle = (x, y, r) =>
  `${x + r} ${y} m ${x + r} ${y + r * K} ${x + r * K} ${y + r} ${x} ${y + r} c ${x - r * K} ${y + r} ${x - r} ${y + r * K} ${x - r} ${y} c ` +
  `${x - r} ${y - r * K} ${x - r * K} ${y - r} ${x} ${y - r} c ${x + r * K} ${y - r} ${x + r} ${y - r * K} ${x + r} ${y} c S`;
const plug = ([x, y]) => `${circle(x, y, 7)}\n${x - 2.5} ${y - 11} m ${x - 2.5} ${y + 11} l S\n${x + 2.5} ${y - 11} m ${x + 2.5} ${y + 11} l S`;
const light = ([x, y]) => `${circle(x, y, 8)}\n${x - 5.6} ${y - 5.6} m ${x + 5.6} ${y + 5.6} l S\n${x - 5.6} ${y + 5.6} m ${x + 5.6} ${y - 5.6} l S`;
const label = (x, y, s) => `BT /F1 8 Tf ${x} ${y} Td (${s}) Tj ET`;
const PLUGS = [[[120, 480], [240, 480], [360, 480], [120, 330], [520, 480], [640, 330]], [[150, 440], [300, 440], [450, 200], [600, 200]], []];
const LIGHTS = [[[200, 400], [320, 400], [560, 400]], [[220, 330], [500, 330]], [[300, 300]]];
const sheet = (i) => ['0 0 0 RG 3 w', '60 60 722 470 re S', '420 60 m 420 530 l S', '0.8 w', ...PLUGS[i].map(plug), ...LIGHTS[i].map(light), label(W - 200, 30, `E-${i + 1} POWER PLAN  1:100`)].join('\n');
const objs = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [4 0 R 6 0 R 8 0 R] /Count 3 >>', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
for (let i = 0; i < 3; i++) {
  const c = sheet(i);
  objs.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 3 0 R >> >> /Contents ${5 + 2 * i} 0 R >>`, `<< /Length ${c.length} >>\nstream\n${c}\nendstream`);
}
let pdf = '%PDF-1.4\n';
const offs = [];
objs.forEach((o, i) => { offs.push(pdf.length); pdf += `${i + 1} 0 obj\n${o}\nendobj\n`; });
const xref = pdf.length;
pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offs.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
const PDF = path.join(os.tmpdir(), 'pt-electrical.pdf');
fs.writeFileSync(PDF, pdf, 'latin1');

const browser = await chromium.launch({ executablePath: EXE });
const page = await browser.newPage({ viewport: { width: 1500, height: 950 } });
page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
page.on('dialog', (d) => d.accept());
await page.goto(process.env.PT_URL ?? 'http://localhost:5199/', { waitUntil: 'networkidle' });
await page.evaluate(() => {
  localStorage.clear();
  localStorage.setItem('pt:v1:tools-on', JSON.stringify(['walls', 'flooring', 'gc', 'exterior', 'electrical']));
});
await page.reload({ waitUntil: 'networkidle' });

const text = async (sel) => ((await page.locator(sel).first().textContent().catch(() => '')) ?? '').replace(/\s+/g, ' ');
const bar = '.statusbar .totals-bar';
const money = (s) => Number(((s ?? '').match(/\$([\d,]+(?:\.\d\d)?)/)?.[1] ?? 'NaN').replace(/,/g, ''));
const tab = async (name) => { await page.locator('.tool-tabs').getByRole('tab', { name, exact: true }).click(); await page.waitForTimeout(300); };
/** Saved measurements by page number. */
const saved = () => page.evaluate(() => {
  const out = {};
  for (const k of Object.keys(localStorage)) if (k.startsWith('pt:v1:measure:')) out[k.split(':').pop()] = JSON.parse(localStorage.getItem(k));
  return out;
});
const jobRow = () => page.evaluate(() => { const k = Object.keys(localStorage).find((x) => x.startsWith('pt:v1:electrical:')); return k ? JSON.parse(localStorage.getItem(k)) : null; });

check('Electrical is one of your tools', (await page.locator('.dash-tools .tool-card:not(.tool-card-add) strong').allTextContents()).at(-1) === 'Electrical');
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
check('six tabs, and the toolbar fits at 1500 px', (await page.locator('.tool-tabs [role=tab]').count()) === 6 && wide.over <= 1 && wide.right <= 1500, JSON.stringify(wide));

// ---------- count on the Electrical tab ----------
await tab('Electrical');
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
await page.getByRole('button', { name: 'Count', exact: true }).click();
await page.locator('.count-card').waitFor();
await page.waitForTimeout(400);
await boxAround(PLUGS[0][0], 13);
check('boxing one receptacle finds all 6 on the sheet', /^6 found/.test(await text('.count-total')), await text('.count-total'));
const picker = page.locator('.count-card select[aria-label^="Device for"]');
check('the card asks for a device, not doors and windows', (await picker.count()) === 1 && (await page.locator('.count-card').getByLabel('Count as').count()) === 0);
await picker.selectOption({ label: 'R — Duplex receptacle' });
await page.waitForTimeout(200);
let s = await saved();
check('picking one links and names the count', s[1][0].tools?.electrical?.device === 'el-r' && s[1][0].label === 'Duplex receptacle', JSON.stringify(s[1][0].tools));
check('…and the bar prices it', /devices 6/.test(await text(bar)) && money(await text(bar)) > 0, await text(bar));
await shot('count');
await page.getByRole('button', { name: 'Find it on the other 2 sheets' }).click();
await page.locator('.toast', { hasText: /Found \d+ more|None on/ }).waitFor({ timeout: 60000 }).catch(() => {});
s = await saved();
check('finds the 4 on sheet 2 and none on sheet 3', s[2]?.length === 1 && s[2][0].points.length === 4 && !(s[3]?.length), `${await text('.toast')} | ${s[2]?.[0]?.points.length} ${s[3]?.length}`);
check('…each on its symbol, linked and named the same', PLUGS[1].every(([x, y]) => s[2][0].points.some((p) => Math.hypot(p.x - x, p.y - (H - y)) < 4)) && s[2][0].label === 'Duplex receptacle' && s[2][0].tools?.electrical?.device === 'el-r');
check('…the toast says where', /Found 4 more: .*\(4\)/.test(await text('.toast')), await text('.toast'));
check('the job has all 10', /Job:.*devices 10/.test(await text(bar)), await text(bar));
await page.getByRole('button', { name: 'Find it on the other 2 sheets' }).click();
await page.waitForFunction(() => !document.querySelector('.count-card [role=status]'), null, { timeout: 60000 });
s = await saved();
check('looking again replaces, never doubles', s[2].length === 1 && s[2][0].points.length === 4);

// Device changed after looking: the other sheet follows, until it's changed itself.
await picker.selectOption({ label: 'GFI — GFCI receptacle' });
await page.waitForTimeout(200);
s = await saved();
check('changing the device carries over to the other sheet', s[2][0].tools?.electrical?.device === 'el-gfi' && s[2][0].label === s[1][0].label && s[2][0].points.length === 4, JSON.stringify(s[2][0].tools));
await picker.selectOption({ label: 'R — Duplex receptacle' });
await page.waitForTimeout(200);

await page.keyboard.press('Escape');
await boxAround(LIGHTS[0][0], 11);
check('lights are their own count', /^3 found/.test(await text('.count-total')), await text('.count-total'));
await page.keyboard.press('Escape');
await page.keyboard.press('v');
await page.waitForTimeout(300);

// ---------- the list ----------
if (!(await page.locator('.measure-panel').count())) await page.getByRole('button', { name: /^Measurements/ }).first().click();
await page.waitForSelector('.measure-panel');
check('the job bar says one count is still to link', /15 devices · 8 wire types · 1 to link/.test(await text('.mp-codes')), await text('.mp-codes'));
const lightRow = page.locator('.mp-row', { hasText: /Count 2/ }).first();
await lightRow.locator('select.el-device').selectOption({ label: '+ New device…' });
const jobWin = page.locator('.el-job-modal');
await jobWin.waitFor({ timeout: 3000 }).catch(() => {});
check('“+ New device…” opens This job on its name', await page.evaluate(() => document.activeElement?.getAttribute('aria-label') === 'Name' && !!document.activeElement.closest('.el-job-modal')));
await page.keyboard.type('Pendant');
await page.keyboard.press('Escape');
await page.waitForTimeout(200);
s = await saved();
let j = await jobRow();
check('…saved on the project, and the count is linked to it', j?.devices.length === 16 && j.devices[15].name === 'Pendant' && s[1][1].tools?.electrical?.device === j.devices[15].id);
await page.locator('.mp-row', { hasText: '× 3' }).first().locator('select.el-device').selectOption({ label: 'L — Ceiling light' });
await page.waitForTimeout(200);
check('nothing left to link', !/to link/.test(await text('.mp-codes')));
const dots = await page.evaluate(() => [...document.querySelectorAll('.mp-row .mp-dot.count')].map((d) => getComputedStyle(d).backgroundColor));
check('counts are coloured by system', dots.length === 2 && dots[0] !== dots[1], dots.join(' '));

// ---------- other tabs ----------
await tab('Paint');
check('Paint still offers doors and windows for a count', (await page.locator('.mp-count-as').count()) === 2 && (await page.locator('.el-device').count()) === 0);
const paintBefore = await text(bar);
await tab('Electrical');

// ---------- wiring ----------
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
check('step bar: the four kinds of run', kinds.join() === 'Circuit,Home run,Feeder,Low voltage', kinds.join('|'));
check('…with a hint about drops', /drops down to each device are added/.test(await text('.step-bar')));
await draw([120, 200], [360, 200]);
await pickKind('Home run');
await draw([120, 170], [240, 170]);
await pickKind('Feeder');
await draw([120, 140], [200, 140]);
await pickKind('Low voltage');
await draw([120, 110], [300, 110]);
await shot('drawn');
await page.keyboard.press('Escape');
await page.keyboard.press('v');
s = await saved();
check('saved as what they are', s[1].filter((m) => m.kind === 'length').map((m) => m.purpose).join() === 'circuit,homerun,feeder,lowvolt', s[1].map((m) => m.purpose ?? m.kind).join());
await page.getByRole('button', { name: /^Measurements/ }).first().click();
await page.waitForSelector('.measure-panel');
check('the list has a Wiring section', (await page.locator('.mp-section-title', { hasText: /^Wiring$/ }).count()) === 1);
const sel = (l) => page.locator(`select[aria-label="${l}"]`);
check('a home run starts on 14/2 with a 15 A breaker', /\(W-1\) 14\/2/.test((await sel('Wire for Home run 1').locator('option').first().textContent()) ?? '') && (await sel('Breaker for Home run 1').locator('option').first().textContent()) === '(15 A)');
check('a circuit has no breaker; low voltage neither', (await sel('Breaker for Circuit 1').count()) === 0 && (await sel('Breaker for Low voltage 1').count()) === 0);
const priceWas = money(await text(bar));
await sel('Circuits in Home run 1').selectOption('3');
await sel('Wire for Home run 1').selectOption({ label: 'W-2 12/2 NMD90' });
await page.waitForTimeout(300);
s = await saved();
const hr = s[1].find((m) => m.purpose === 'homerun');
check('circuits and wire are saved, and cost more', hr.tools?.electrical?.circuits === 3 && hr.tools?.electrical?.wire === 'el-w2' && money(await text(bar)) > priceWas);
await page.locator('.mp-row', { hasText: 'Home run 1' }).first().click({ button: 'right' });
const menu = page.locator('.measure-menu');
await menu.waitFor({ timeout: 3000 }).catch(() => {});
check('right-click: wire and breaker chips', /Wire/.test((await menu.textContent()) ?? '') && /15 A AFCI/.test((await menu.textContent()) ?? ''));
await menu.locator('.mm-chips button', { hasText: /^15 A AFCI$/ }).click();
await page.waitForTimeout(200);
check('…choosing a breaker saves it', (await saved())[1].find((m) => m.purpose === 'homerun').tools?.electrical?.breaker === 'el-baf');
await page.locator('.mp-row', { hasText: 'Duplex receptacle' }).first().click({ button: 'right' });
await menu.waitFor({ timeout: 3000 }).catch(() => {});
check('right-click on a count: the device, no doors and windows', (await menu.locator('select[aria-label^="Device for"]').count()) === 1 && !/Tally only/.test((await menu.textContent()) ?? ''));
await page.keyboard.press('Escape');
await page.locator('.mp-chip', { hasText: /^Wiring$/ }).click();
check('the Wiring filter totals the wire', /Showing wiring only — wire [\d,]+'/.test(await text('.mp-filter-note')), await text('.mp-filter-note'));
await page.locator('.mp-chip', { hasText: /^All$/ }).click();
await shot('list');
await tab('Paint');
check('Paint’s bar is untouched by wiring and devices', (await text(bar)) === paintBefore, `${await text(bar)} vs ${paintBefore}`);
await tab('Electrical');

// ---------- the estimate ----------
await page.keyboard.press('q');
const est = page.locator('[aria-label="Electrical estimate"]');
await est.waitFor({ timeout: 3000 }).catch(() => {});
const estText = async () => ((await est.textContent()) ?? '').replace(/\s+/g, ' ');
const price = async () => money(await page.locator('[data-testid=electrical-price]').textContent());
const e1 = await estText();
check('devices by sheet', /RDuplex receptaclePower.*?: 6, .*?: 410/.test(e1), e1.match(/RDuplex.{0,60}/)?.[0]);
check('scopes: power, lighting, wiring, low voltage, panels & feeders', /Power10 devices/.test(e1) && /Lighting3 devices/.test(e1) && /Circuit wiring[\d,]+ ft, 3 breakers/.test(e1) && /Data & low voltage[\d,]+ ft/.test(e1) && /Panels & feeders[\d,]+ ft of feeder/.test(e1));
check('wiring shows what was added to the plan’s lengths; breakers their spaces', /Drops and slack/.test(e1) && /Panel spaces needed5/.test(e1), e1.match(/Panel spaces needed\d+/)?.[0]);
check('it asks for the missing panel, and says the rates are starting values', /No panel in this price/.test(e1) && /starting rates/.test(e1));
const p1 = await price();
check('its price matches the bar', Math.round(p1) === Math.round(money(await text(bar))), `${p1} vs ${await text(bar)}`);
await shot('estimate');
if (SHOTS) { await est.locator('.invoice-doc').evaluate((el) => { el.scrollTo(0, 700); el.parentElement.scrollTo(0, 700); }); await shot('estimate-2'); }

await est.getByRole('button', { name: 'This job…' }).click();
await jobWin.waitFor({ timeout: 3000 }).catch(() => {});
const fit = await jobWin.evaluate((el) => ({ modal: el.scrollWidth - el.clientWidth, tables: [...el.querySelectorAll('.el-scroll, .el-breakers')].map((x) => x.scrollWidth - x.clientWidth) }));
check('This job… fits, nothing cut off sideways', fit.modal <= 1 && fit.tables.every((x) => x <= 1), JSON.stringify(fit));
await shot('job');
const rowOf = async (table, name) => {
  const rows = jobWin.locator(`table[aria-label="${table}"] tbody tr`);
  const i = await rows.locator('input[aria-label="Name"]').evaluateAll((els, n) => els.findIndex((e) => e.value === n), name);
  return rows.nth(i);
};
const typeIn = async (loc, v) => { await loc.fill(v); await loc.blur(); await page.waitForTimeout(150); };
await typeIn((await rowOf('Devices', 'Panel, 200 A')).getByLabel('Add', { exact: true }), '1');
const typical = (await rowOf('Wire', '14/2 NMD90')).getByLabel('Average per device');
await typeIn(typical, '25');
await jobWin.getByLabel('Permit and inspection').fill('200');
await jobWin.getByLabel('Permit and inspection').blur();
if (SHOTS) { await jobWin.evaluate((el) => el.scrollTo(0, 9999)); await shot('job-2'); }
j = await jobRow();
check('…a typed panel, an average and the permit are saved', j.devices.find((d) => d.id === 'el-pnl').extra === 1 && j.wires[0].avgFt === 25 && j.permit === 200);
await page.keyboard.press('Escape');
await page.waitForTimeout(200);
const e2 = await estText();
check('Esc closes This job only; the estimate follows', (await est.isVisible()) && !/No panel in this price/.test(e2) && /13 devices at 25 ft each/.test(e2) && /Permit and other costs/.test(e2));
check('…and warns the traced circuit adds no cable now', /W-1 is priced at 25 ft per device, so its 1 traced run adds no cable/.test(e2));
await est.getByRole('button', { name: 'This job…' }).click();
await typeIn((await rowOf('Wire', '14/2 NMD90')).getByLabel('Average per device'), '');
check('emptying the average goes back to tracing', (await jobRow()).wires[0].avgFt === null);
await page.keyboard.press('Escape');
const p2 = await price();

await est.getByRole('button', { name: 'Rates…' }).click();
const rates = page.locator('.el-rates');
await rates.waitFor({ timeout: 3000 }).catch(() => {});
await typeIn(rates.locator('label', { hasText: 'Labour rate ($/hr)' }).locator('input'), '100');
await shot('rates');
await rates.getByRole('button', { name: 'Done' }).click();
const p3 = await price();
check('Rates… saves for every job and raises the price', (await page.evaluate(() => JSON.parse(localStorage.getItem('pt:v1:electrical-pricebook')).labourRate)) === 100 && p3 > p2, `${p2} → ${p3}`);

// ---------- invoice, the GC's bid ----------
await est.getByRole('button', { name: 'Create invoice' }).click();
await page.waitForSelector('.invoice-modal', { timeout: 3000 }).catch(() => {});
const inv = await text('.invoice-modal');
check('the invoice takes the scopes, as Electrical’s own', /Circuit wiring/.test(inv) && /Panels & feeders/.test(inv) && (await page.evaluate(() => Object.keys(localStorage).some((k) => k.startsWith('pt:v1:invoices:') && k.endsWith(':electrical')))));
await page.locator('.invoice-modal').getByRole('button', { name: 'Close', exact: true }).click();
await page.waitForTimeout(300);
await tab('General Contractor');
await page.keyboard.press('q');
const bid = page.locator('.gc-sheet table[aria-label="Your trades"] tbody tr', { hasText: 'Electrical' });
await bid.waitFor({ timeout: 3000 }).catch(() => {});
check('the General Contractor’s bid has the live price', Math.abs(money(await bid.textContent()) - p3) < 0.011, `${await bid.textContent()} vs ${p3}`);
await page.keyboard.press('Escape');
await page.waitForTimeout(200);

// ---------- shortcuts, small window, restart, card ----------
await page.keyboard.press('?');
await page.waitForSelector('.shortcuts-modal', { timeout: 3000 }).catch(() => {});
check('shortcuts list: Q opens the Electrical estimate', /Open the estimate \(Electrical tab\)/.test(await text('.shortcuts-modal')));
await page.keyboard.press('Escape');
await tab('Electrical');
await page.setViewportSize({ width: 1100, height: 760 });
await page.waitForTimeout(400);
const small = await toolbar();
check('at 1100 px six tabs still fit', small.over <= 1 && small.right <= 1100, JSON.stringify(small));
await shot('small');
await page.setViewportSize({ width: 1500, height: 950 });
await page.reload({ waitUntil: 'networkidle' });
await reopenProject(page);
await page.waitForTimeout(500);
check('after a restart: same tab, same price', /Electrical/.test(await text('.tool-tabs .active')) && Math.round(p3) === Math.round(money(await text(bar))), await text(bar));
await page.locator('button[title="Back to your projects"]').first().click().catch(() => {});
await page.waitForSelector('.dash-card', { timeout: 10000 }).catch(() => {});
check('the project card counts the devices', /13 electrical devices/.test(await text('.dash-card')), await text('.dash-card'));

await browser.close();
console.log(errors.length ? `\n${errors.length} FAILED:\n${errors.join('\n')}` : '\nALL PASS');
if (errors.length) process.exitCode = 1;
