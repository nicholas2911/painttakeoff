/* The beta's sign-in page, the tools on Home and the Tools page.
 *  - Sign-in keeps what was typed and doesn't come back until Sign out
 *    (accounts-app.mjs covers the rest of it). Automated browsers skip it
 *    unless the address has ?welcome.
 *  - Every tool is on; the Tools page hides the ones you don't use.
 * Usage: node toolbox-shell-app.mjs [--url=http://localhost:5199/] [--shots=DIR]
 */
import { chromium } from 'playwright-core';
import { openPdf } from './helpers.mjs';
import { standin } from './auth-standin.mjs';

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
const srv = await standin();
await srv.install(ctx);
const page = await ctx.newPage();
const pageErrors = [];
page.on('pageerror', (e) => pageErrors.push(e.message));
await page.goto(URL, { waitUntil: 'networkidle' });
await page.evaluate(() => localStorage.clear());
const withWelcome = URL.includes('?') ? `${URL}&welcome` : `${URL}?welcome`;

const shots = process.argv.find((a) => a.startsWith('--shots='))?.slice(8);
const shot = async (n) => { if (shots) await page.screenshot({ path: `${shots}/${n}.png` }); };
const ALL = 'Paint,Walls & Ceilings,Flooring & Tile,General Contractor,Exterior,Electrical,Plumbing,Concrete & Masonry,HVAC';
const store = (k) => page.evaluate((k) => localStorage.getItem(k), k);
const signInShown = async () => (await page.locator('.welcome').count()) === 1;
const start = () => page.goto(withWelcome, { waitUntil: 'networkidle' });
/** The page is filled in: ask for the code and type it. */
const signIn = async () => {
  await page.getByRole('button', { name: 'Email me a code' }).click();
  await page.getByLabel('Code').fill(srv.code);
  await page.keyboard.press('Enter');
};
const wide = (sel) => page.evaluate((s) => { const e = document.querySelector(s); return e ? e.scrollWidth - e.clientWidth : -1; }, sel);

// ---------- sign in ----------
await start();
check('a new computer starts on the sign-in page', await signInShown());
check('…with every tool marked on', (await page.locator('.welcome-chip.on').allTextContents()).join() === ALL);
check('…no password box', (await page.locator('.welcome input[type=password]').count()) === 0);
check('…typing starts in Email', await page.evaluate(() => document.activeElement?.type === 'email'));
await shot('signin');
await page.keyboard.press('Enter');
check('nothing typed: it asks for an email', (await signInShown()) && /Type your email/.test((await page.locator('.welcome').textContent()) ?? ''));
await page.getByLabel('Email').fill('sam@example.com');
await page.getByLabel('Your name').fill('  Sam Test ');
await page.getByLabel(/^Company/).fill('Test Trades Ltd');
await signIn();
await page.waitForSelector('.dash-greeting');
check('the emailed code signs in', !(await signInShown()));
check('Home says who is signed in', /Sam Test · Test Trades Ltd/.test((await page.locator('.dash-account').textContent()) ?? ''), await page.locator('.dash-account').textContent());
check('the company goes on the business details', JSON.parse((await store('pt:v1:business')) ?? '{}').name === 'Test Trades Ltd');
await shot('home-empty');
await start();
check('a restart stays signed in', !(await signInShown()) && /Sam Test/.test((await page.locator('.dash-account').textContent()) ?? ''));

// ---------- a job, then sign out: nothing is lost ----------
await openPdf(page, PDF);
await page.getByRole('button', { name: 'Skip this' }).click({ timeout: 5000 }).catch(() => {});
check('a project has a tab for every tool', (await page.locator('.tool-tabs [role=tab]').count()) === 9);
check('…and opens on Paint', (await page.locator('.tool-tabs [aria-selected=true]').textContent()) === 'Paint');
await shot('project');
await page.setViewportSize({ width: 1024, height: 700 });
await page.waitForTimeout(300);
check('…which fits a small window', (await wide('.toolbar')) <= 0, String(await wide('.toolbar')));
await shot('project-small');
await page.setViewportSize({ width: 1400, height: 900 });
await page.getByRole('button', { name: 'Home' }).first().click();
await page.waitForSelector('.dash-card');
check('Home puts recent projects above the tools', await page.evaluate(() => document.querySelector('.dash-recent').getBoundingClientRect().top < document.querySelector('.dash-tools').getBoundingClientRect().top));
await shot('home');
await page.getByRole('button', { name: 'Sign out' }).click();
check('Sign out goes to the sign-in page', await signInShown());
check('…which says the project is still here', /project is still here/.test((await page.locator('.welcome').textContent()) ?? ''));
check('…with the last details filled in', (await page.getByLabel('Your name').inputValue()) === 'Sam Test');
await start();
check('…and a restart asks again', await signInShown());
await page.evaluate(() => { const b = JSON.parse(localStorage.getItem('pt:v1:business')); b.name = 'Kept Name Inc'; localStorage.setItem('pt:v1:business', JSON.stringify(b)); });
await start();
await page.getByLabel(/^Company/).fill('Other Co');
await signIn();
await page.waitForSelector('.dash-card');
check('signing in again keeps the project', (await page.locator('.dash-card').count()) === 1);
check('…and leaves business details already typed alone', JSON.parse(await store('pt:v1:business')).name === 'Kept Name Inc');

// Damaged saved data must not lock anyone out.
await page.evaluate(() => { localStorage.setItem('pt:v1:account', '{broken'); localStorage.setItem('pt:session', '{broken'); });
await start();
check('a damaged sign-in just asks again', await signInShown());

// Opening a plan is never held up by the sign-in page.
await page.evaluate(() => localStorage.clear());
await start();
await openPdf(page, PDF);
await page.getByRole('button', { name: 'Skip this' }).click({ timeout: 5000 }).catch(() => {});
await page.getByRole('button', { name: 'Home' }).first().click();
await page.waitForSelector('.dash-card');
check('a plan opened before signing in leads Home, with Sign in on offer', (await page.getByRole('button', { name: 'Sign in' }).count()) === 1);
await page.evaluate(() => localStorage.clear());

// ---------- tools ----------
await page.goto(URL, { waitUntil: 'networkidle' });
check('automated runs skip the sign-in', !(await signInShown()));
const mine = async () => (await page.locator('.dash-tools .tool-card strong').allTextContents()).join();
check('Home lists every tool', (await mine()) === ALL, await mine());
await page.getByRole('button', { name: 'Choose your tools' }).click();
await page.waitForSelector('.tools-page');
await shot('tools');
check('the Tools page has a switch for each but Paint', (await page.locator('.tools-page input[type=checkbox]').count()) === 8);
await page.getByLabel('Show Plumbing').uncheck();
await page.getByLabel('Show HVAC').uncheck();
await page.getByRole('button', { name: 'Restart to use the change' }).click();
await page.waitForSelector('.dash-tools');
check('hidden tools leave Home', (await mine()) === ALL.replace(',Plumbing', '').replace(',HVAC', '') + ',More tools', await mine());
await page.locator('.tool-card-add').click();
await page.getByLabel('Show Plumbing').check();
await page.getByLabel('Show HVAC').check();
check('all shown again goes back to the starting setting', (await store('pt:v1:tools-on')) === null);
await page.keyboard.press('Escape');
check('Esc goes back Home', (await page.locator('.tools-page').count()) === 0);

// ---------- small screen, dark ----------
await page.setViewportSize({ width: 800, height: 600 });
await start();
check('sign-in fits 800×600 without sideways scrolling', (await wide('.welcome')) === 0);
await page.getByLabel('Email').fill('a@example.com');
await signIn();
await page.getByRole('button', { name: 'Choose your tools' }).click();
check('Tools page fits 800×600 too', (await wide('.tools-page')) === 0);
await page.setViewportSize({ width: 1400, height: 900 });
await page.evaluate(() => { localStorage.clear(); localStorage.setItem('pt:v1:theme', 'dark'); });
await start();
await shot('signin-dark');

check('no page errors', pageErrors.length === 0, pageErrors.join(' | '));
await browser.close();
console.log(fails.length ? `\nFAILED (${fails.length})` : '\nALL PASS');
process.exit(fails.length ? 1 : 0);
