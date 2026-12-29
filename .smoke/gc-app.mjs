/* Tool Box phase 4, in the app: General Contractor on with Paint, Walls &
 * Ceilings and Flooring & Tile (four tabs).
 *  - own-work choices (wall to remove, area to strip, cabinets), priced by
 *    no other tool
 *  - the bid worksheet: live trade prices, sub quotes compared, site costs,
 *    allowances, options, markup or margin
 *  - a wall drawn or a rate changed on another tab moves the bid
 *  - the client bid shows no costs or sub names; its totals; its invoice
 *  - saved per project; templates leave sub quotes behind
 *   node gc-app.mjs [--shots] */
import { chromium } from './browser.mjs';
import { printText, workbookFrom } from './client-copy.mjs';
import { getDocument } from '../app/node_modules/pdfjs-dist/legacy/build/pdf.mjs';
import { fourWeeks, reopenProject, skipDoubleCheck } from './helpers.mjs';

const EXE = (await import('./chrome.mjs')).chromePath();
const PDF = 'C:/Users/Nicholas/Desktop/coding/paint-takeoff/friend-examples/2 Drawings - Architectural.pdf';
const errors = [];
const check = (n, ok, d = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? `  (${d})` : ''}`); if (!ok) errors.push(n); };
const SHOTS = process.argv.includes('--shots');
const shot = async (name, o = {}) => { if (SHOTS) { await page.waitForTimeout(500); await page.screenshot({ path: `gc-${name}.png`, ...o }); } };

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
  localStorage.setItem('pt:v1:tools-on', JSON.stringify(['walls', 'flooring', 'gc']));
});
await page.reload({ waitUntil: 'networkidle' });

const KEY = `pt:v1:measure:${fp}:5`;
const ls = (k) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null'), k);
const text = async (sel) => ((await page.locator(sel).first().textContent().catch(() => '')) ?? '').replace(/\s+/g, ' ');
const bar = '.statusbar .totals-bar';
const money = (s) => Number(((s ?? '').match(/\$([\d,]+(?:\.\d\d)?)/)?.[1] ?? 'NaN').replace(/,/g, ''));
const tabs = page.locator('.tool-tabs [role=tab]');
const tab = async (name) => { await page.locator('.tool-tabs').getByRole('tab', { name, exact: true }).click(); await page.waitForTimeout(300); };
const near = (a, b, tol = 0.011) => Math.abs(a - b) <= tol;

const yours = await page.locator('.dash-tools .tool-card:not(.tool-card-add) strong').allTextContents();
check('Home: General Contractor is one of your tools', yours.join() === 'Paint,Walls & Ceilings,Flooring & Tile,General Contractor', yours.join('|'));

// ---------- a project ----------
await page.setInputFiles('input[type=file]', PDF);
await page.waitForSelector('.modal .np-input.big');
await page.fill('.np-input.big', 'Bid Job');
await page.getByRole('button', { name: 'Create project' }).click();
await page.waitForSelector('.picker-modal');
await page.locator('.picker-footer .go-button').click();
await page.waitForFunction(() => document.querySelector('.pdf-canvas')?.width > 400, null, { timeout: 60000 });
const toPage5 = async () => {
  await page.fill('.page-input', '5');
  await page.locator('.page-input').blur();
  await page.waitForTimeout(900);
};
await toPage5();
await page.selectOption('.preset-select', '1:75');
await page.waitForSelector('.modal');
await skipDoubleCheck(page);
await page.locator('.step-bar button', { hasText: 'No thanks' }).click().catch(() => {});
await page.locator('.unit-toggle button', { hasText: 'ft & in' }).click();
check('four tools on: four tabs, with short names', (await tabs.allTextContents()).join() === 'Paint,Walls,Flooring,GC');
check('…so the toolbar stays on two rows', (await page.locator('.toolbar').evaluate((el) => el.clientHeight)) < 110, String(await page.locator('.toolbar').evaluate((el) => el.clientHeight)));

const box = await page.locator('.viewer canvas').first().boundingBox();
const at = (x, y) => [box.x + x, box.y + y];
const draw = async (...pts) => {
  for (const p of pts.slice(0, -1)) await page.mouse.click(...at(...p));
  await page.mouse.dblclick(...at(...pts.at(-1)));
  await page.waitForTimeout(500);
};
const stop = async () => { await page.keyboard.press('Escape'); await page.keyboard.press('v'); await page.waitForTimeout(300); };

// ---------- a wall, on the Paint tab ----------
await page.keyboard.press('m');
await page.waitForTimeout(300);
await draw([120, box.height - 60], [420, box.height - 60]);
await stop();
const paintPrice = money(await text(bar));
await tab('Walls & Ceilings');
const wallsPrice = money(await text(bar));

// ---------- own work on the General Contractor tab ----------
await fourWeeks(page);
check('the toolbar button says Bid', (await page.locator('.tb-main-label', { hasText: /^Bid$/ }).count()) === 1);
const barPrice0 = money(await text(bar));
check('the bid holds both trades already', barPrice0 > paintPrice + wallsPrice, `${barPrice0} vs ${paintPrice} + ${wallsPrice}`);
await page.keyboard.press('m');
await page.waitForTimeout(300);
const kinds = await page.locator('.kind-picker button').allTextContents();
check('step bar: Wall, Ceiling, Floor and own work', kinds.join() === 'Wall,Ceiling,Floor,Wall to remove,Area to strip,Cabinets', kinds.join('|'));
await page.locator('.kind-picker button', { hasText: 'Wall to remove' }).click();
check('…with its own hint', /never painted or boarded/.test(await text('.step-bar')));
await draw([500, 420], [620, 420]);
await page.locator('.kind-picker button', { hasText: 'Area to strip' }).click();
await draw([500, 200], [700, 200], [700, 360], [500, 360]);
await page.locator('.kind-picker button', { hasText: 'Cabinets' }).click();
await draw([760, 420], [900, 420]);
await stop();
const items = (await ls(KEY)) ?? [];
const demo = items.find((m) => m.purpose === 'demowall');
const cab = items.find((m) => m.purpose === 'cabinets');
check('a wall to remove (with a height), a strip area and cabinets (no height)', demo?.wallHeightM > 0 && !!items.find((m) => m.kind === 'ceiling' && m.purpose === 'strip') && !!cab && cab.wallHeightM === undefined);
const gBar = await text(bar);
console.log('  GC bar:', gBar);
check('the bar counts them', /walls to remove [\d,]+ sq ft/.test(gBar) && /to strip [\d,]+ sq ft/.test(gBar) && /cabinets /.test(gBar) && money(gBar) > barPrice0);
if (!(await page.locator('.mp-row').count())) {
  await page.getByRole('button', { name: /^Measurements/ }).first().click();
  await page.waitForTimeout(400);
}
check('the list has an Own work section', /Own work/i.test(await text('.measure-panel')) && (await page.locator('.mp-row', { hasText: 'Cabinets 1' }).count()) === 1);
check('…cabinets shown as a length', /cabinets · priced per length/.test(await page.locator('.mp-row', { hasText: 'Cabinets 1' }).textContent()));
await shot('list');
await tab('Paint');
check('Paint’s price is unchanged by own work', money(await text(bar)) === paintPrice);
await tab('Walls & Ceilings');
check('Walls & Ceilings’ too', money(await text(bar)) === wallsPrice);
await tab('General Contractor');

// ---------- the worksheet ----------
await page.keyboard.press('q');
const sheet = page.locator('.gc-sheet');
await sheet.waitFor({ timeout: 3000 }).catch(() => {});
check('Q opens the bid', await sheet.isVisible());
const bidPrice = async () => money(await page.locator('[data-testid=gc-price]').textContent());
const row = (t, name) => sheet.locator(`table[aria-label="${t}"] tbody tr`, { hasText: name });
const paintRow = await row('Your trades', 'Paint').textContent();
check('your trades: live prices, flooring waiting', Math.round(money(paintRow)) === paintPrice && /nothing measured yet/.test(await row('Your trades', 'Flooring & Tile').textContent()), paintRow);
check('warns about the subs with no price', /Plumbing, Electrical, Heating & cooling/.test(await text('[data-testid=gc-noprice]')));
check('nothing is missing, so it says nothing is', (await sheet.locator('[data-testid=gc-needs]').count()) === 0);
const p0 = await bidPrice();
check('…its price matches the bar', Math.round(p0) === Math.round(money(await text(bar))), `${p0}`);
await shot('sheet');

// a trade out and back in
const paintTick = sheet.getByLabel('Paint in the bid', { exact: true });
await paintTick.uncheck();
const p1 = await bidPrice();
check('unticking Paint takes out its price, no more', Math.abs(p0 - p1 - paintPrice) <= 0.51, `${p0} → ${p1}`);
await paintTick.check();
check('…and back', near(await bidPrice(), p0));

// sub quotes side by side
await sheet.getByLabel('Quotes for Electrical', { exact: true }).click();
const fill = async (label, v) => { const f = sheet.getByLabel(label, { exact: true }); await f.fill(v); await f.blur(); await page.waitForTimeout(80); };
await fill('Company, quote 1', 'Sparks');
await fill('Quote from Sparks', '9,000');
check('a quote goes straight into the bid', (await bidPrice()) > p0 + 9000);
await fill('Left out by Sparks', 'permit');
await fill('We add for Sparks', '1500');
await sheet.getByRole('button', { name: '+ Add quote' }).click();
await fill('Company, quote 2', 'Volt');
await fill('Quote from Volt', '10000');
const elec = row('Subcontractors', '').filter({ has: page.locator('[aria-label="Quotes for Electrical"]') }).first();
check('the lowest is by like-for-like total: Volt, not Sparks', /\$10,000\.00/.test(await elec.textContent()) && (await sheet.getByLabel('Use Volt', { exact: true }).isChecked()), (await elec.textContent()).slice(0, 80));
await sheet.getByLabel('Use Sparks', { exact: true }).check();
check('picking Sparks carries 10,500', /\$10,500\.00/.test(await elec.textContent()));
await shot('quotes');
await sheet.getByRole('button', { name: 'Use the lowest' }).click();
check('…Use the lowest goes back', /\$10,000\.00/.test(await elec.textContent()));
await fill('Budget for Plumbing', '6000');
check('a budget stands in until a quote comes', !/Plumbing/.test(await text('[data-testid=gc-noprice]')));
await sheet.getByLabel('Delete Heating & cooling', { exact: true }).click();
check('…every sub priced or deleted: no warning', (await page.locator('[data-testid=gc-noprice]').count()) === 0);

// job length, a rate for this job, an allowance, an option
const p2 = await bidPrice();
await fill('Job length (weeks)', '5');
// (1500 + 60) × 1.05 × 1.1 × 1.1
check('one more week adds its supervision and toilet, marked up', near((await bidPrice()) - p2, 1560 * 1.05 * 1.21, 0.05), String((await bidPrice()) - p2));
await fill('Rate for Remove walls', '10');
check('a rate can change for this job only', (await sheet.getByRole('button', { name: 'use $4.00' }).count()) === 1);
await sheet.getByRole('button', { name: 'use $4.00' }).click();
check('…and go back to the usual', (await sheet.getByLabel('Rate for Remove walls', { exact: true }).inputValue()) === '4');
await sheet.getByRole('button', { name: '+ Add an allowance' }).click();
await fill('Allowance for', 'Light fixtures');
await fill('Amount for Light fixtures', '2000');
await sheet.getByRole('button', { name: '+ Add own work' }).click();
await sheet.locator('table[aria-label="Own work and site costs"] tbody tr').last().getByLabel('Work', { exact: true }).fill('Heated floor');
await fill('Rate for Heated floor', '1000');
const p3 = await bidPrice();
await sheet.getByLabel('Heated floor is an option', { exact: true }).check();
check('making a line an option takes it out of the price', near(p3 - (await bidPrice()), 1270.5, 0.02), String(p3 - (await bidPrice())));

// margin
await sheet.getByLabel('Profit worked as').selectOption('margin');
await fill('Profit (%)', '20');
check('profit can be a margin of the price', /Use my usual markup/.test((await sheet.textContent()) ?? ''));
const markupBase = async () => { const t = await sheet.locator('table[aria-label="The price"]').textContent(); return t; };
await markupBase();
await sheet.getByRole('button', { name: 'Use my usual markup' }).click();
check('…and back to the usual', (await sheet.getByLabel('Profit (%)', { exact: true }).inputValue()) === '10');
await sheet.locator('.gc-totals').scrollIntoViewIfNeeded();
await shot('sheet-2');

// ---------- the client's bid ----------
const p4 = await bidPrice();
await sheet.getByRole('button', { name: 'Client bid…' }).click();
const client = page.locator('[aria-label="Client bid"]');
await client.waitFor({ timeout: 3000 }).catch(() => {});
const ct = ((await client.textContent()) ?? '').replace(/\s+/g, ' ');
check('the client bid has the same price', near(money(await page.locator('[data-testid=client-price]').textContent()), p4));
check('…phases add up to it', near((await client.locator('table[aria-label="The work"] tbody td.inv-right').allTextContents()).reduce((s, x) => s + money(x), 0), p4));
check('…HST and a total', /HST \(13%\)/.test(ct) && near(money(await page.locator('[data-testid=client-total]').textContent()), p4 + Math.round(p4 * 13) / 100, 0.02));
check('…allowance and option listed', /Light fixtures\$2,000\.00/.test(ct) && /Heated floor.*Add \$1,270\.50/.test(ct));
check('…the allowance costs what it says', /Light fixtures \(allowance\)\$2,000\.00/.test(ct));
check('…each trade says what it covers', /Walls — prep & paint/.test(ct) && /PaintingWalls/.test(ct) && /Framing/.test(ct), ct.slice(200, 700));
check('…no sub names, costs or markup', !/Sparks|Volt|Contingency|Overhead|Profit|margin/i.test(ct));
await shot('client');
await client.getByLabel('Show each phase’s price').uncheck();
check('phase prices can be hidden', (await client.locator('table[aria-label="The work"] td.inv-right').count()) === 0);
await client.getByLabel('Show each phase’s price').check();
await client.getByLabel('The owner pays no sales tax').check();
check('a tax-free owner: total is the price', near(money(await page.locator('[data-testid=client-total]').textContent()), p4));
await client.getByLabel('The owner pays no sales tax').uncheck();
await client.getByRole('textbox', { name: 'Not included' }).fill('Landscaping');
// print view: only the client's bid
await page.emulateMedia({ media: 'print' });
check('printing shows the client bid, never the worksheet', (await client.isVisible()) && !(await sheet.isVisible()));
await page.emulateMedia({ media: null });
await page.keyboard.press('Escape');
await page.waitForTimeout(200);
check('Esc closes the client bid only', !(await client.isVisible()) && (await sheet.isVisible()));

// ---------- rates ----------
await sheet.getByRole('button', { name: 'Rates…' }).click();
const rates = page.locator('.gc-pricebook');
await rates.waitFor({ timeout: 3000 }).catch(() => {});
await shot('rates');
const oh = rates.locator('label', { hasText: 'Overhead (%)' }).locator('input');
await oh.fill('15');
await oh.blur();
check('rates are saved for every job', near((await ls('pt:v1:gc-pricebook'))?.overhead, 0.15, 1e-9));
await rates.getByRole('button', { name: 'Done' }).click();
const p5 = await bidPrice();
check('…and move this bid', p5 > p4, `${p4} → ${p5}`);

// ---------- invoice ----------
{
  const { file, sheets } = await workbookFrom(page, sheet.getByRole('button', { name: 'Excel', exact: true }));
  const last = sheets.Bid.find((r) => r[0] === 'Bid before tax');
  const lines = sheets.Bid.slice(4, sheets.Bid.findIndex((r, n) => n > 4 && !r.length));
  check('Excel has the bid, its lines adding up to it', /gc-bid/.test(file) && lines.length > 0 && Math.abs(lines.reduce((t, r) => t + r[5], 0) - last[5]) < 0.01, `${lines.length} lines, ${last[5]}`);
  check('…and the sub quotes side by side', sheets['Sub quotes']?.length > 1 && sheets['Sub quotes'].slice(1).some((r) => r[6] === 'yes'));
  await sheet.getByRole('button', { name: 'Crew sheet…' }).click();
  const crew = page.locator('[aria-label="General Contractor crew sheet"]');
  await crew.waitFor({ timeout: 3000 });
  const [, words] = await printText(page);
  check('the crew sheet has our own work and no money', !/\$/.test(words) && (await crew.locator('table[aria-label="What to do"] tbody tr').count()) > 0, words.slice(0, 160));
  await crew.getByRole('button', { name: 'Back to the bid' }).click();
}
await sheet.getByRole('button', { name: 'Create invoice' }).click();
await page.waitForSelector('.invoice-modal', { timeout: 3000 }).catch(() => {});
const inv = ((await page.locator('.invoice-modal').first().textContent()) ?? '').replace(/\s+/g, ' ');
const invKey = await page.evaluate(() => Object.keys(localStorage).find((k) => k.startsWith('pt:v1:invoices:') && k.endsWith(':gc')));
const invSum = ((await ls(invKey ?? 'x'))?.lines ?? []).reduce((s, l) => s + l.amount, 0);
check('its own invoice, one line per phase, adding up to the bid', !!invKey && /General conditions/.test(inv + JSON.stringify(await ls(invKey ?? 'x'))) && near(invSum, p5), `${invSum} vs ${p5}`);
await page.locator('.invoice-modal').getByRole('button', { name: 'Close', exact: true }).click();
await page.waitForTimeout(300);

// ---------- another tab moves the bid ----------
const before = money(await text(bar));
await tab('Paint');
await page.keyboard.press('m');
await page.waitForTimeout(300);
await draw([120, box.height - 120], [420, box.height - 120]);
await stop();
await tab('General Contractor');
check('a wall drawn on the Paint tab raises the bid', money(await text(bar)) > before, `${before} → ${money(await text(bar))}`);

// ---------- a template, then a restart ----------
const bidKey = await page.evaluate(() => Object.keys(localStorage).find((k) => k.startsWith('pt:v1:gcbid:')));
check('the bid is saved with the project', JSON.stringify(await ls(bidKey)).includes('Sparks'));
await page.getByRole('button', { name: /^Edit/ }).first().click().catch(() => {});
await page.getByText(/template/i).first().click({ timeout: 3000 }).catch(() => {});
await page.locator('.modal .np-input.big').fill('Reno').catch(() => {});
await page.keyboard.press('Enter');
await page.waitForTimeout(300);
const tpl = JSON.stringify((await ls('pt:v1:templates')) ?? []);
check('a job template keeps the lines but no sub’s price', tpl.includes('gcbid') && tpl.includes('Light fixtures') && !/Sparks|Volt/.test(tpl), tpl.slice(0, 80));
await page.keyboard.press('Escape');
const priceBefore = money(await text(bar));
await page.reload({ waitUntil: 'networkidle' });
await reopenProject(page);
await page.waitForTimeout(300);
await toPage5();
check('after a restart: same tab, same price', (await page.locator('.tool-tabs .active').textContent().catch(() => '')) === 'GC' && money(await text(bar)) === priceBefore, `${priceBefore} vs ${money(await text(bar))}`);

// ---------- shortcuts, small window ----------
await page.keyboard.press('?');
await page.waitForSelector('.shortcuts-modal', { timeout: 3000 }).catch(() => {});
check('shortcuts list: Q opens the bid', /Open the bid \(General Contractor tab\)/.test(await text('.shortcuts-modal')));
await page.keyboard.press('Escape');
await page.setViewportSize({ width: 1100, height: 760 });
await page.waitForTimeout(400);
const fits = await page.evaluate(() => {
  const tb = document.querySelector('.toolbar');
  const t = document.querySelector('.tool-tabs')?.getBoundingClientRect();
  return { scroll: tb ? tb.scrollWidth - tb.clientWidth : -1, tabsRight: t?.right ?? 0, width: innerWidth, h: tb?.clientHeight };
});
check('at 1100 px the toolbar fits with four tabs', fits.scroll <= 1 && fits.tabsRight <= fits.width, JSON.stringify(fits));
await shot('toolbar-1100', { clip: { x: 0, y: 0, width: 1100, height: 190 } });
await page.keyboard.press('q');
await page.waitForTimeout(300);
const over = await sheet.evaluate((el) => el.scrollWidth - el.clientWidth);
check('…and the worksheet has no sideways scroll', over <= 1, String(over));
await shot('sheet-1100');
await page.keyboard.press('Escape');
await page.setViewportSize({ width: 1500, height: 950 });

await page.locator('button[title="Back to your projects"]').first().click().catch(() => {});
await page.waitForSelector('.dash-card', { timeout: 10000 }).catch(() => {});
check('the project card says what comes out', /sq ft to tear out/.test(await text('.dash-card')), await text('.dash-card'));

// ---------- General Contractor off: nothing of it shows ----------
await page.evaluate(() => { localStorage.setItem('pt:v1:tools-on', '[]'); });
await page.reload({ waitUntil: 'networkidle' });
await reopenProject(page);
check('with only Paint on there are no tabs and Paint works as before', (await tabs.count()) === 0 && money(await text(bar)) > paintPrice);

await browser.close();
console.log(errors.length ? `\n${errors.length} FAILED:\n${errors.join('\n')}` : '\nALL PASS');
if (errors.length) process.exitCode = 1;
