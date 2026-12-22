/* Tool Box phase 2: the welcome screen, the tools on Home and the Tools
 * page (with its hidden developer switches).
 *  - The welcome shows at every launch in the real app; automated browsers
 *    skip it unless the address has ?welcome.
 *  - Home lists "Your tools" (Paint) and some of the coming trades.
 *  - The Tools page lists every trade; five clicks on the version number
 *    show the developer switches.
 * Usage: node toolbox-shell-app.mjs [--url=http://localhost:5199/]
 */
import { chromium } from 'playwright-core';
import { openPdf } from './helpers.mjs';

const EXE = (await import('./chrome.mjs')).chromePath();
const URL = process.argv.find((a) => a.startsWith('--url='))?.slice(6) ?? 'http://localhost:5199/';
const PDF = 'C:/Users/Nicholas/Desktop/coding/paint-takeoff/friend-examples/2 Drawings - Architectural.pdf';
const fails = [];
const check = (n, ok, d = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? `  (${d})` : ''}`);
  if (!ok) fails.push(n);
};

const browser = await chromium.launch({ executablePath: EXE });
const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 } });
const page = await ctx.newPage();
const pageErrors = [];
page.on('pageerror', (e) => pageErrors.push(e.message));
await page.goto(URL, { waitUntil: 'networkidle' });
await page.evaluate(() => localStorage.clear());
const withWelcome = URL.includes('?') ? `${URL}&welcome` : `${URL}?welcome`;

// ---------- welcome ----------
await page.goto(withWelcome, { waitUntil: 'networkidle' });
check('the welcome screen shows at launch', await page.locator('.welcome').isVisible());
check('…with the pitch', (await page.locator('.welcome-pitch h1').textContent()) === 'Measure the plans once. Price your trade.');
const chips = await page.locator('.welcome-chip').allTextContents();
check('…and every planned trade, Paint marked on', chips[0] === 'Paint' && chips.length === 10 && (await page.locator('.welcome-chip.on').allTextContents()).join() === 'Paint', chips.join('|'));
check('…Get started has the focus', await page.evaluate(() => document.activeElement?.classList.contains('welcome-start')));
check('…and says Welcome with no projects yet', (await page.locator('.welcome-card h2').textContent()) === 'Welcome');
await page.keyboard.press('Enter');
await page.waitForTimeout(300);
check('Enter on Get started goes Home', (await page.locator('.welcome').count()) === 0 && (await page.locator('.dashboard .dash-greeting').isVisible()));

// A plan dropped on the welcome screen opens; Home comes next, not the welcome.
await page.goto(withWelcome, { waitUntil: 'networkidle' });
await openPdf(page, PDF);
await page.getByRole('button', { name: 'Skip this' }).click({ timeout: 5000 }).catch(() => {});
await page.locator('.titlebar button, .toolbar button').filter({ hasText: /^Home$/ }).first().click().catch(async () => {
  await page.getByRole('button', { name: 'Home' }).first().click();
});
await page.waitForSelector('.dash-greeting', { timeout: 15000 });
check('a plan opened from the welcome leads back to Home, not the welcome', (await page.locator('.welcome').count()) === 0);
check('…where its project card is', (await page.locator('.dash-card').count()) === 1);
check('…and Welcome back counts it next launch', await (async () => {
  await page.goto(withWelcome, { waitUntil: 'networkidle' });
  return /1 project on this computer/.test((await page.locator('.welcome-card').textContent()) ?? '') && (await page.locator('.welcome-card h2').textContent()) === 'Welcome back';
})());
await page.evaluate(() => localStorage.clear());

await page.goto(URL, { waitUntil: 'networkidle' });
check('automated runs skip the welcome', (await page.locator('.welcome').count()) === 0 && (await page.locator('.dash-greeting').isVisible()));

// ---------- Home ----------
const yours = page.locator('section.dash-tools');
check('Home lists Your tools: Paint', (await yours.locator('.tool-card:not(.tool-card-add) strong').allTextContents()).join() === 'Paint');
check('…on this computer, with what it does', /On this computer/.test((await yours.locator('.tool-card').first().textContent()) ?? '') && /Quotes, proposals and work orders/.test((await yours.textContent()) ?? ''));
const more = await page.locator('section.dash-more .tool-more-item strong').allTextContents();
check('Home shows four coming tools', more.join() === 'Walls & Ceilings,Flooring & Tile,General Contractor,Exterior', more.join('|'));
check('…and a link to all eight', (await page.locator('.dash-more-link').textContent()) === 'All 8 coming tools');

// ---------- Tools page ----------
await yours.locator('.tool-card-add').click();
await page.waitForSelector('.tools-page');
check('More tools opens the Tools page', (await page.locator('.tools-page .dash-greeting').textContent()) === 'Tools');
check('…Paint is on and included', /On · included/.test((await page.locator('.tools-page .tool-card').first().textContent()) ?? ''));
check('…eight trades are coming', (await page.locator('.tools-page .tool-more-item').count()) === 8);
check('…no developer switches by default', (await page.locator('[data-testid=tools-dev]').count()) === 0);
const version = page.locator('.tools-version');
for (let i = 0; i < 4; i++) await version.click();
check('…four clicks on the version do nothing', (await page.locator('[data-testid=tools-dev]').count()) === 0);
await version.click();
check('…the fifth shows the developer switches', await page.locator('[data-testid=tools-dev]').isVisible());
check('…which list the built tools', /Built so far: Paint, Walls & Ceilings, Flooring & Tile, General Contractor, Exterior, Electrical, Plumbing, Concrete & Masonry, HVAC/.test((await page.locator('[data-testid=tools-dev]').textContent()) ?? ''));
check('…and stay on after a restart', await page.evaluate(() => localStorage.getItem('pt:v1:dev-tools') === '1'));
await page.getByRole('button', { name: 'Hide developer switches' }).click();
check('Hide turns them off again', (await page.locator('[data-testid=tools-dev]').count()) === 0 && (await page.evaluate(() => localStorage.getItem('pt:v1:dev-tools'))) === null);
await page.keyboard.press('Escape');
await page.waitForTimeout(200);
check('Esc on the Tools page goes back Home', (await page.locator('.tools-page').count()) === 0 && (await page.locator('section.dash-tools').isVisible()));
await page.locator('.dash-more-link').click();
await page.getByRole('button', { name: '← Home' }).click();
check('← Home goes back too', (await page.locator('section.dash-tools').isVisible()));

// ---------- small screens ----------
await page.setViewportSize({ width: 800, height: 600 });
await page.goto(withWelcome, { waitUntil: 'networkidle' });
const wide = (sel) => page.evaluate((s) => { const e = document.querySelector(s); return e ? e.scrollWidth - e.clientWidth : -1; }, sel);
check('welcome fits 800×600 without sideways scrolling', (await wide('.welcome')) === 0, String(await wide('.welcome')));
check('…and Get started is reachable', await page.locator('.welcome-start').isVisible());
await page.locator('.welcome-start').click();
await page.locator('.dash-more-link').click();
check('Tools page fits 800×600 without sideways scrolling', (await wide('.tools-page')) === 0, String(await wide('.tools-page')));

// ---------- dark theme ----------
await page.setViewportSize({ width: 1400, height: 900 });
await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
await page.goto(withWelcome, { waitUntil: 'networkidle' });
await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
const contrast = await page.evaluate(() => {
  const b = getComputedStyle(document.querySelector('.welcome-brand'));
  return b.backgroundColor !== b.color;
});
check('dark theme: the welcome brand panel keeps readable text', contrast);

check('no page errors', pageErrors.length === 0, pageErrors.join(' | '));
await browser.close();
console.log(fails.length ? `\nFAILED (${fails.length})` : '\nALL PASS');
process.exit(fails.length ? 1 : 0);
