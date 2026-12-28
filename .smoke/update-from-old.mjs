/* Updating the installed app: a job made in an older packaged version opens
 * the same in the new one, after signing in once.
 *   node update-from-old.mjs OLD.exe NEW.exe EMPTY_DATA_DIR [--shots]
 * Both run on EMPTY_DATA_DIR, never on the real app's data. */
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { _electron as electron, chromium } from 'playwright-core';
import { openPdf, reopenProject, skipDoubleCheck, useExamples } from './helpers.mjs';

const [OLD, NEW, DATA] = process.argv.slice(2);
if (!DATA || (fs.existsSync(DATA) && fs.readdirSync(DATA).length)) throw new Error('give an empty data folder');
const PDF = 'C:/Users/Nicholas/Desktop/coding/paint-takeoff/friend-examples/2 Drawings - Architectural.pdf';
const errors = [];
const check = (n, ok, d = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? `  (${d})` : ''}`); if (!ok) errors.push(n); };

async function launch(exe) {
  const app = await electron.launch({ executablePath: exe, args: [`--user-data-dir=${DATA}`] });
  const dir = await app.evaluate(({ app }) => app.getPath('userData'));
  if (path.resolve(dir) !== path.resolve(DATA)) { await app.close(); throw new Error(`wrong data folder: ${dir}`); }
  const page = await app.firstWindow();
  page.setDefaultTimeout(20000);
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
  return { app, page };
}
/** The way a person starts it. Playwright's own launch marks the app as
 *  automated, and automated runs skip the sign-in page. */
async function launchPlain(exe) {
  const port = 9377;
  const child = spawn(exe, [`--user-data-dir=${DATA}`, `--remote-debugging-port=${port}`], { stdio: 'ignore' });
  const gone = new Promise((r) => child.once('exit', r));
  let browser = null;
  for (let i = 0; i < 60 && !browser; i++) {
    await new Promise((r) => setTimeout(r, 250));
    browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`).catch(() => null);
  }
  if (!browser) { child.kill(); throw new Error('the app did not start'); }
  const ctx = browser.contexts()[0];
  const page = ctx.pages()[0] ?? (await ctx.waitForEvent('page'));
  page.setDefaultTimeout(20000);
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
  const close = async () => { await page.evaluate(() => window.close()).catch(() => {}); await gone; };
  process.once('exit', () => child.kill());
  return { page, close };
}
const goPage5 = async (page) => { await page.fill('.page-input', '5'); await page.locator('.page-input').blur(); await page.waitForTimeout(1200); };
const snapshot = async (page) => ({
  bar: ((await page.locator('.totals-bar').textContent()) ?? '').replace(/\s+/g, ' ').replace(/[✓\s]*Saved/, ''),
  items: await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('pt:v1:measure:')).map((k) => localStorage.getItem(k)).join()),
});

const typePrices = async (page) => {
  await page.locator('.price-basics').getByRole('button', { name: 'Skip for now' }).click({ timeout: 1500 }).catch(() => {});
  await page.keyboard.press('q');
  await page.locator('.price-questions').waitFor();
  await useExamples(page);
  await page.locator('.price-questions .go-button').click();
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
};

// ---------- the old version: a job ----------
let { app, page } = await launch(OLD);
const oldV = await app.evaluate(({ app }) => app.getVersion());
/** Windows keeps an app's saved work under this name: it must never change,
 *  whatever the app is called on screen. */
const folder = () => app.evaluate(({ app }) => app.getName());
const oldFolder = await folder();
await page.getByRole('button', { name: 'Get started' }).click({ timeout: 2500 }).catch(() => {});
await openPdf(page, PDF);
await goPage5(page);
await page.selectOption('.preset-select', '1:75');
await skipDoubleCheck(page);
await page.getByRole('button', { name: 'Measure', exact: true }).click();
const b = await page.locator('.viewer').boundingBox();
const [cx, cy] = [b.x + b.width / 2, b.y + b.height / 2];
await page.mouse.click(cx - 150, cy);
await page.mouse.click(cx, cy);
await page.mouse.dblclick(cx + 150, cy + 60);
await page.waitForTimeout(800);
// From 0.14.0 the old version needs prices typed in too: they must survive.
if ((await snapshot(page)).bar.includes('No price yet')) {
  await typePrices(page);
  await page.waitForTimeout(500);
}
const before = await snapshot(page);
check(`${oldV}: a wall is measured`, before.items.includes('"kind":"length"'), before.bar);
await app.close();

// ---------- the new version on the same data ----------
let close;
({ page, close } = await launchPlain(NEW));
await page.locator('.welcome, .dash-greeting').first().waitFor();
if ((await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('pt:v1:measure:')).map((k) => localStorage.getItem(k)).join())) !== before.items) throw new Error('not the test data: stopping');
const newV = ((await page.locator('.tb-version').first().textContent()) ?? '').replace('v', '');
await page.locator('.welcome').waitFor();
check(`${newV}: asks to sign in, and says the project is still here`, /project is still here/.test((await page.locator('.welcome').textContent()) ?? ''));
check('…with no way round it', (await page.getByRole('button', { name: /Carry on|Not now/ }).count()) === 0);
await close();
// Signing in for real needs an emailed code, so the rest runs automated.
({ app, page } = await launch(NEW));
await page.locator('.dash-card').first().waitFor();
check('its saved work is looked for in the same place', (await folder()) === oldFolder && oldFolder === 'painttakeoff', `${oldFolder}, ${await folder()}`);
check('the project is on Home', (await page.locator('.dash-card').count()) === 1);
// The same version twice (a build before its number changes) has no news.
if (newV !== oldV) check('what’s new shows', ((await page.locator('.whatsnew').textContent().catch(() => '')) ?? '').includes(newV));
if (process.argv.includes('--shots')) await page.screenshot({ path: path.join(DATA, 'new-home.png') });
await reopenProject(page);
await goPage5(page);
const after = await snapshot(page);
check('same measurements', after.items === before.items);
// From 0.14.0 a price needs the user's own numbers. An update from before
// that asks for the ones never typed in, and gives the same price with them.
const price = (t) => t.match(/\$[\d,]+/)?.[0];
if (after.bar.includes('No price yet')) {
  const sizes = (t) => t.match(/[\d,.]+ sq ft|[\d,.]+ m²/g)?.join();
  check('same sizes, and no price from numbers never typed in', sizes(after.bar) === sizes(before.bar) && !price(after.bar), after.bar);
  await typePrices(page);
  after.bar = (await snapshot(page)).bar;
}
check('same totals', price(after.bar) === price(before.bar) && !!price(before.bar), `${before.bar} → ${after.bar}`);
check('every tool has its tab', (await page.locator('.tool-tabs [role=tab]').count()) === 9);
await page.locator('.tool-tabs').getByRole('tab', { name: 'Electrical', exact: true }).click();
check('a trade tab opens its bar', /^Electrical.*Home run/.test((await page.locator('.trade-bar').textContent()) ?? ''));
await app.close();

({ app, page } = await launch(NEW));
await page.locator('.dash-card').first().waitFor();
check('opened again: the project is still there', (await page.locator('.dash-card').count()) === 1);
await app.close();
console.log('errors:', errors.length ? errors : 'none');
process.exit(errors.length ? 1 : 0);
