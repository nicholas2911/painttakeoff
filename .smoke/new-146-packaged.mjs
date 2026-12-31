/* 0.14.6 in the built app: supplier costs, and rooms the app can or can't
 * check against the plan, both still there after a restart.
 *   node new-146-packaged.mjs APP.exe DIR   (run printed-area-app.mjs first: it makes the plan) */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { _electron as electron } from 'playwright-core';
import { checker } from './fresh.mjs';
import { openPdf, skipDoubleCheck } from './helpers.mjs';

const [exe, dir] = process.argv.slice(2);
const { check, done } = checker();
const errors = [];
const start = async () => {
  const app = await electron.launch({ executablePath: exe, args: [`--user-data-dir=${dir}`] });
  const page = await app.firstWindow();
  page.setDefaultTimeout(12000);
  page.on('pageerror', (e) => errors.push(e.message));
  await page.waitForSelector('.app');
  return { app, page };
};
let { app, page } = await start();
check('it is 0.14.6', (await app.evaluate(({ app }) => app.getVersion())) === '0.14.6');
const rows = { ...JSON.parse(fs.readFileSync('accepted-prices.json', 'utf8')), 'pt:v1:tools-on': '["electrical"]' };
await page.evaluate((r) => { for (const [k, v] of Object.entries(r)) localStorage.setItem(k, v); }, rows);
await page.reload();
await page.waitForSelector('.app');

// ---- suppliers ----
const home = page.locator('.suppliers-page');
const toSuppliers = async (p) => { await p.getByRole('button', { name: 'Supplier prices' }).click(); await p.locator('.suppliers-page').waitFor(); };
await toSuppliers(page);
const card = page.locator('.supplier-card');
for (const name of ['North Supply', 'South Supply']) {
  await home.getByRole('button', { name: '+ Add a supplier' }).click();
  await card.getByLabel('Name').fill(name);
  await card.getByRole('button', { name: 'Add', exact: true }).click();
  await card.waitFor({ state: 'detached' });
}
await home.getByRole('tab', { name: 'Electrical' }).click();
const first = home.locator('table.supplier-compare tr[data-path]').first();
const yours = await first.locator('.supplier-yours').textContent();
for (const [n, v] of [[1, '3.4'], [2, '3.1']]) { const i = first.locator('td').nth(n).locator('input').first(); await i.fill(v); await i.press('Enter'); await page.waitForTimeout(150); }
check('a cost typed in doesn’t change your price', (await first.locator('.supplier-yours').textContent()) === yours);
check('the lowest one is marked', /Lowest/.test(await first.locator('td').nth(2).textContent()) && !/Lowest/.test(await first.locator('td').nth(1).textContent()));
await page.screenshot({ path: path.join(dir, 'suppliers.png') });
await home.getByRole('button', { name: /Home/ }).click();

// ---- rooms ----
await openPdf(page, path.join(os.tmpdir(), 'pt-printed-area.pdf'));
await page.selectOption('.preset-select', '1:100');
await page.waitForSelector('.modal');
await skipDoubleCheck(page);
await page.getByRole('button', { name: 'Quick Area', exact: true }).click();
await page.waitForTimeout(400);
const M = 72 / 0.0254 / 100;
const c = await page.locator('.pdf-canvas').first().boundingBox();
const room = async (x, yUp) => { await page.mouse.click(c.x + (x / 842) * c.width, c.y + ((595 - yUp) / 595) * c.height); await page.locator('.qa-card').waitFor({ timeout: 40000 }); await page.waitForTimeout(1200); };
await room(200 + 3.2 * M, 420 + 0.6 * M);
check('no size printed: it says it can’t check the room', (await page.getByTestId('qa-nosize').count()) === 1);
await page.getByRole('button', { name: 'Keep this room' }).click();
await page.waitForTimeout(400);
// LAB first: it shows that this sheet's sizes go to the wall centres.
await room(470 + 3.2 * M, 200 + 0.8 * M);
check('a room that fits says so', /✓/.test(await page.locator('.qa-printed').textContent()));
await page.getByRole('button', { name: 'Cancel' }).click();
const staff = 470 + 4 * M + 0.4 * M + 40;
await room(staff + 2.4 * M, 200 + 0.8 * M);
check('a room that doesn’t fit its printed size says so', /Plan says/.test(await page.locator('.qa-printed').textContent()));
await page.getByRole('button', { name: 'Keep this room' }).click();
const bar = (p) => p.locator('.totals-bar').getByRole('button', { name: /2 rooms to check/ });
await bar(page).waitFor().catch(() => {});
check('kept: both rooms are marked to check', (await bar(page).count()) === 1);
await page.screenshot({ path: path.join(dir, 'to-check.png') });
await page.waitForTimeout(1200);
await app.close();

({ app, page } = await start());
// Signed out in this test copy: get past the sign-in page by opening a saved job.
const saved = await page.evaluate(() => ({ rooms: Object.keys(localStorage).filter((k) => k.startsWith('pt:v1:measure:')).map((k) => localStorage.getItem(k)).join(''), suppliers: localStorage.getItem('pt:v1:suppliers') ?? '' }));
check('after a restart: the marks are still there', (saved.rooms.match(/"check":/g) ?? []).length === 2);
check('…and the suppliers and their costs', /North Supply/.test(saved.suppliers) && /South Supply/.test(saved.suppliers) && /3\.4/.test(saved.suppliers));
await app.close();
check('no errors', errors.length === 0, errors.join(' | '));
done();
