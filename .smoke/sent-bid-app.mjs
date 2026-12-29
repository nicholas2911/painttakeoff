/* A bid marked as sent keeps the prices it went out with, per trade: new
 * usual prices change every other job but not it, its own rates window
 * changes only it, and "Not sent" brings it back to today's prices. The
 * General Contractor's bid holds every trade's.
 *   node sent-bid-app.mjs */
import os from 'node:os';
import path from 'node:path';
import { chromium } from './browser.mjs';
import { openPdf, reopenProject, skipDoubleCheck } from './helpers.mjs';
import { H, W, writeSymbolPlan } from './symbol-plan.mjs';

const errors = [];
const check = (n, ok, d = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? `  (${d})` : ''}`); if (!ok) errors.push(n); };
const PDF = path.join(os.tmpdir(), 'pt-sent.pdf');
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
  localStorage.setItem(`pt:v1:measure:${key}:1`, JSON.stringify([
    { id: 'w1', kind: 'length', purpose: 'wall', label: 'North wall', points: [{ x: W * 0.1, y: H * 0.5 }, { x: W * 0.4, y: H * 0.5 }], totalMeters: 12, wallHeightM: 2.4, createdAt: 1 },
  ]));
}, { W, H });

const money = (s) => Number(((s ?? '').match(/\$([\d,]+(?:\.\d\d)?)/)?.[1] ?? 'NaN').replace(/,/g, ''));
const ls = (k) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null'), k);
const tab = async (name) => { await page.locator('.tool-tabs').getByRole('tab', { name, exact: true }).click(); await page.waitForTimeout(300); };
const est = page.locator('[aria-label="Walls & Ceilings estimate"]');
const copy = page.locator('[aria-label="Walls & Ceilings client copy"]');
const estPrice = async () => money(await page.locator('[data-testid=walls-price]').textContent());
const open = async () => { await page.reload({ waitUntil: 'networkidle' }); await reopenProject(page); await tab('Walls & Ceilings'); await page.keyboard.press('q'); await est.waitFor({ timeout: 5000 }); };
/** The usual labour rate changes, as if from another job. */
const usualRate = (v) => page.evaluate((v) => { const b = JSON.parse(localStorage.getItem('pt:v1:walls-pricebook') ?? 'null'); localStorage.setItem('pt:v1:walls-pricebook', JSON.stringify({ ...b, labourRate: v })); }, v);

await open();
await est.getByRole('button', { name: 'Rates…' }).click();
const rates = page.locator('.walls-pricebook');
const labour = rates.locator('label', { hasText: 'Labour rate ($/hr)' }).locator('input');
await labour.fill('60'); await labour.press('Tab');
check('before it’s sent, the rates are the usual ones', !(await rates.textContent()).includes('has gone out') && /supplier’s price file/.test(await rates.textContent()));
await rates.getByRole('button', { name: 'Done' }).click();
const p0 = await estPrice();
check('the wall has a price', p0 > 0, String(p0));
await est.getByRole('button', { name: 'Client copy…' }).click();
await copy.getByRole('button', { name: 'Mark as sent' }).click();
const project = async () => (await ls('pt:v1:projects'))[0];
const bid = (await project()).bid;
check('marked as sent, with the day and the price before tax', bid?.status === 'sent' && Math.abs(bid.trades?.walls - p0) < 0.01 && Date.now() - bid.sentOn < 60000, JSON.stringify(bid));
check('…and the button says so', /Sent \w+ ?\w*/.test(await copy.locator('.sent-note').textContent()), await copy.locator('.sent-note').textContent());
const id = (await project()).id;
check('only the trade that went out is held', !!(await ls(`pt:v1:held:walls:${id}`)) && !(await ls(`pt:v1:held:flooring:${id}`)) && !(await ls(`pt:v1:held:paint:${id}`)));

await usualRate(95);
await open();
check('the usual rate goes up: the sent bid’s price stays', (await estPrice()) === p0, `${await estPrice()} vs ${p0}`);
await est.getByRole('button', { name: 'Rates…' }).click();
check('its rates window says these are the bid’s own', /has gone out/.test(await rates.textContent()) && (await labour.inputValue()).includes('60'), await labour.inputValue());
await labour.fill('70'); await labour.press('Tab');
await rates.getByRole('button', { name: 'Done' }).click();
const p1 = await estPrice();
check('a change there changes this bid only', p1 > p0 && (await ls('pt:v1:walls-pricebook')).labourRate === 95 && (await ls(`pt:v1:held:walls:${id}`)).book.labourRate === 70, `${p0} → ${p1}`);
await est.getByRole('button', { name: 'Client copy…' }).click();
check('the client copy says the price is different from what was sent', /Sent at \$[\d,.]+, different now/.test(await copy.locator('.sent-note').textContent()));
await copy.getByRole('button', { name: 'Mark as sent again' }).click();
check('…and it can be sent again', Math.abs((await project()).bid.trades.walls - p1) < 0.01 && !/different/.test(await copy.locator('.sent-note').textContent()));
await copy.getByRole('button', { name: 'Not sent' }).click();
await page.keyboard.press('Escape');
await page.waitForTimeout(300);
const p2 = await estPrice();
check('“Not sent”: back to today’s usual prices at once', p2 > p1 && (await project()).bid.status === 'working' && (await ls(`pt:v1:held:walls:${id}`)) === null, `${p1} → ${p2}`);
await page.keyboard.press('Escape');

// The General Contractor's bid has every trade's price in it.
await tab('General Contractor');
await page.keyboard.press('q');
const weeks = page.locator('.gc-sheet').getByLabel('Job length (weeks)', { exact: true });
await weeks.fill('4');
await weeks.blur();
await page.getByRole('button', { name: 'Client bid…' }).click();
const client = page.locator('[aria-label="Client bid"]');
await client.getByRole('button', { name: 'Mark as sent' }).click();
const gc = (await project()).bid.trades.gc;
check('the General Contractor’s bid holds every trade', !!(await ls(`pt:v1:held:walls:${id}`)) && !!(await ls(`pt:v1:held:gc:${id}`)) && !!(await ls(`pt:v1:held:paint:${id}`)), String(gc));
const before = await page.locator('[data-testid=client-price]').textContent();
await usualRate(140);
await page.reload({ waitUntil: 'networkidle' });
await reopenProject(page);
await tab('General Contractor');
await page.keyboard.press('q');
await page.getByRole('button', { name: 'Client bid…' }).click();
check('…so its price stays too', gc > 0 && (await page.locator('[data-testid=client-price]').textContent()) === before, before);

console.log(errors.length ? `\n${errors.length} FAILED:\n` + errors.join('\n') : '\nALL PASS');
await browser.close();
process.exit(errors.length ? 1 : 0);
