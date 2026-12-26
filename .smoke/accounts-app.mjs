/* Accounts: signing in with an emailed code, the tools on an account, and
 * carrying on without internet. Uses a stand-in server (auth-standin.mjs).
 * Usage: node accounts-app.mjs [--url=http://localhost:5199/] [--shots=DIR]
 */
import { chromium } from 'playwright-core';
import { openPdf } from './helpers.mjs';
import { standin, DAY, ALL_TOOLS } from './auth-standin.mjs';

const EXE = (await import('./chrome.mjs')).chromePath();
const URL_ = process.argv.find((a) => a.startsWith('--url='))?.slice(6) ?? 'http://localhost:5199/';
const PDF = 'C:/Users/Nicholas/Desktop/coding/paint-takeoff/friend-examples/2 Drawings - Architectural.pdf';
const shots = process.argv.find((a) => a.startsWith('--shots='))?.slice(8);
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
page.setDefaultTimeout(12000);
const pageErrors = [];
page.on('pageerror', (e) => pageErrors.push(e.message));
const shot = async (n) => { if (shots) await page.screenshot({ path: `${shots}/acc-${n}.png` }); };
const start = async () => { await page.goto(`${URL_}?welcome`, { waitUntil: 'networkidle' }); await page.locator('.welcome, .dash-greeting').first().waitFor(); };
const text = async (sel) => ((await page.locator(sel).first().textContent({ timeout: 3000 }).catch(() => '')) ?? '');
const signIn = () => page.locator('.welcome').count().then((n) => n === 1);
const home = () => page.waitForSelector('.dash-greeting', { timeout: 8000 });
const btn = (name) => page.getByRole('button', { name, exact: true });
const names = async () => (await page.locator('.dash-tools .tool-card strong').allTextContents()).join();
const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('pt:session') ?? 'null'));
/** Put a pass on the computer as if signed in `days` ago. */
const have = async (email, days, opt = {}) => {
  const s = await srv.session(email, { signedAt: Date.now() - days * DAY, ...opt });
  await page.evaluate((v) => localStorage.setItem('pt:session', JSON.stringify(v)), { access: opt.access ?? s.access_token, refresh: opt.refresh === undefined ? s.refresh_token : opt.refresh });
  return s;
};
const clear = async () => { await page.evaluate(() => localStorage.clear()); srv.mode = 'ok'; srv.calls.length = 0; };

// ---------- signing in ----------
await start();
await clear();
await start();
check('a new computer starts on the sign-in page', await signIn());
const wayRound = () => page.getByRole('button', { name: /Carry on|Not now|Skip/ }).count();
check('…with no way round it', (await wayRound()) === 0);
await shot('email');
await page.keyboard.press('Enter');
check('no email: it asks for one', /Type your email/.test(await text('.welcome-ask')));
await page.getByLabel('Email').fill('not an email');
await page.keyboard.press('Enter');
check('a wrong email is caught before anything is sent', /doesn’t look right/.test(await text('.welcome-ask')) && srv.calls.length === 0);
await page.getByLabel('Email').fill(' sam@example.com ');
await page.getByLabel('Your name').fill('Sam Test');
await page.getByLabel(/^Company/).fill('Test Trades Ltd');
await page.keyboard.press('Enter');
await page.getByLabel('Code').waitFor();
check('the code is sent to the typed address', srv.calls[0]?.path === '/otp' && srv.calls[0].body.email === 'sam@example.com' && srv.calls[0].body.data.company === 'Test Trades Ltd');
check('…typing starts in Code', await page.evaluate(() => document.activeElement?.autocomplete === 'one-time-code'));
check('…another can’t be asked for right away', await page.getByRole('button', { name: /Send a new code in/ }).isDisabled());
await shot('code');
await page.keyboard.type('12');
await page.keyboard.press('Enter');
check('a short code is caught', /all numbers/.test(await text('.welcome-ask')) && srv.calls.length === 1);
await page.getByLabel('Code').fill('999999');
await page.keyboard.press('Enter');
await page.getByText('isn’t right').waitFor();
check('a wrong code says so and stays put', await signIn());
await shot('wrong-code');
await btn('Change the email').click();
check('Change the email goes back with it filled in', (await page.getByLabel('Email').inputValue()).trim() === 'sam@example.com');
await btn('Email me a code').click();
await page.getByLabel('Code').fill('1234 5678');
await page.keyboard.press('Enter');
await home();
check('the right code signs in, spaces and all', /Sam Test · Test Trades Ltd/.test(await text('.dash-account')), await text('.dash-account'));
check('…and the company goes on the business details', (await page.evaluate(() => JSON.parse(localStorage.getItem('pt:v1:business')).name)) === 'Test Trades Ltd');
check('…with every tool', (await page.locator('.dash-tools .tool-card').count()) === 9, await names());
await shot('home');

// ---------- no internet ----------
for (const mode of ['offline', 'down', 'wifi']) {
  srv.mode = mode;
  await have('sam@example.com', 20);
  const was = await saved();
  await start();
  check(`${mode}: a 20-day-old pass still opens the app`, !(await signIn()) && (await page.locator('.dash-tools .tool-card').count()) === 9);
  check(`${mode}: the pass is kept, nothing nags`, (await saved())?.refresh === was.refresh && (await page.locator('.account-notice').count()) === 0);
}
srv.mode = 'offline';
await have('sam@example.com', 25);
await start();
check('five days left: Home says to get online, with the date', /Connect to the internet before \w+ \d+/.test(await text('.account-notice')), await text('.account-notice'));
await shot('five-days');
await have('sam@example.com', 31);
await start();
check('over 30 days: it asks to get online', (await signIn()) && /been a while/.test(await text('.welcome-card')));
await shot('stale');
await btn('Try again').click();
await page.getByText('Can’t reach').waitFor();
srv.mode = 'ok';
await btn('Try again').click();
await home();
check('…and Try again signs in without a code', !(await signIn()));
await have('sam@example.com', 31);
await start();
await home();
check('over 30 days but online: straight in', !(await signIn()));

// ---------- renewing ----------
await have('sam@example.com', 2);
srv.calls.length = 0;
let was = await saved();
await start();
await page.waitForTimeout(400);
check('online: the pass is renewed quietly', (await saved()).refresh !== was.refresh && srv.calls.filter((c) => c.path.startsWith('/token')).length === 1);
srv.calls.length = 0;
await start();
await page.waitForTimeout(400);
check('…but not on every start', !srv.calls.some((c) => c.path.startsWith('/token')));
await have('sam@example.com', 24, { refresh: 'gone' });
srv.calls.length = 0;
await start();
await page.locator('.account-notice').waitFor();
check('a sign-in the server ended keeps working until its date', !(await signIn()) && /Sign in again before/.test(await text('.account-notice')), await text('.account-notice'));
await page.locator('.account-notice').getByRole('button', { name: 'Sign in' }).click();
check('…with a way to sign in, or go back', (await signIn()) && (await btn('Not now').count()) === 1);
await btn('Not now').click();
await home();

// ---------- tools on the account ----------
srv.members['ely@example.com'] = { tools: ['electrical', 'plumbing'], ends: null, name: 'Ely', company: '' };
await clear();
await start();
await page.getByLabel('Email').fill('ely@example.com');
await page.keyboard.press('Enter');
await page.getByLabel('Code').fill(srv.code);
await page.keyboard.press('Enter');
await home();
await page.waitForFunction(() => document.querySelectorAll('.dash-tools .tool-card').length === 2);
check('two tools on the account: only those two', (await names()) === 'Electrical,Plumbing', await names());
check('…the name comes from the account', /Ely/.test(await text('.dash-account')));
await openPdf(page, PDF);
await page.getByRole('button', { name: 'Skip this' }).click({ timeout: 5000 }).catch(() => {});
check('a plan opens without Paint', (await page.locator('.tool-tabs [role=tab]').allTextContents()).join() === 'Electrical,Plumbing', (await page.locator('.tool-tabs [role=tab]').allTextContents()).join());
await shot('two-tools-plan');
await page.getByRole('button', { name: 'Home' }).first().click();
await page.waitForSelector('.dash-card');
await btn('Choose your tools').click();
check('the Tools page marks the rest as not on the account', (await page.getByText('Not on your account').count()) === 7 && (await page.locator('.tools-page input[type=checkbox]').count()) === 1);
await shot('tools-page');
await page.getByLabel('Show Plumbing').uncheck();
await btn('Restart to use the change').click();
await home();
check('one tool left works on its own', (await names()).startsWith('Electrical,More tools'), await names());
await reopen();
async function reopen() {
  await page.locator('.dash-card').first().click();
  await btn('Open project').click();
  await page.waitForFunction(() => document.querySelector('.pdf-canvas')?.width > 400);
}
check('…its plan opens too', (await page.locator('.trade-bar, .toolbar').count()) > 0);
await page.getByRole('button', { name: 'Home' }).first().click();

srv.members['ely@example.com'].tools = ['electrical', 'plumbing', 'hvac'];
await have('ely@example.com', 2);
// The saved pass must be the old list.
srv.members['ely@example.com'].tools = ['electrical', 'plumbing'];
await have('ely@example.com', 2);
srv.members['ely@example.com'].tools = ['electrical', 'plumbing', 'hvac'];
await start();
await page.locator('.account-notice').waitFor();
check('a tool added online: Home offers a restart', /tools changed/.test(await text('.account-notice')));
await shot('tools-changed');
await btn('Restart to use the change').click();
await page.waitForFunction(() => [...document.querySelectorAll('.dash-tools strong')].some((e) => e.textContent === 'HVAC'));
check('…and it shows, even though another was hidden', (await names()) === 'Electrical,HVAC,More tools', await names());

// ---------- access ended ----------
srv.members['ely@example.com'].ends = '2026-01-31';
srv.members['ely@example.com'].tools = [];
await have('ely@example.com', 0);
await start();
check('access ended: says so, and the project is still here', /access has ended/.test(await text('.welcome-card')) && /project is still here/.test(await text('.welcome-card')));
check('…with no way round it', (await wayRound()) === 0);
await shot('ended');
await btn('Use a different email').click();
check('…nor from a different email', (await wayRound()) === 0);
await start();
srv.members['ely@example.com'] = { tools: ['electrical'], ends: null, name: 'Ely' };
await btn('Check again').click();
await home();
check('given back: Check again lets them in', !(await signIn()));

// ---------- a pass can't be faked ----------
srv.mode = 'offline';
const good = await srv.token('ely@example.com');
const [h, b, g] = good.split('.');
const more = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(b, 'base64url')), app_tools: ALL_TOOLS })).toString('base64url');
const none = Buffer.from(JSON.stringify({ alg: 'none' })).toString('base64url');
for (const [what, access] of [
  ['tools added by hand', `${h}.${more}.${g}`],
  ['signed by someone else', await srv.token('ely@example.com', { badKey: true })],
  ['no signature', `${none}.${more}.`],
  ['from another server', await srv.token('ely@example.com', { claims: { iss: 'https://elsewhere.example/auth/v1' } })],
  ['rubbish', 'abc'],
]) {
  await page.evaluate(() => localStorage.removeItem('pt:v1:account'));
  await have('ely@example.com', 0, { access });
  await start();
  check(`${what}: not accepted`, await signIn());
}
await page.evaluate(() => localStorage.setItem('pt:session', '{broken'));
await start();
check('a damaged sign-in just asks again', await signIn());

// ---------- by invitation ----------
await clear();
srv.invites = ['asked@example.com'];
await start();
await page.getByLabel('Email').fill('stranger@example.com');
await page.keyboard.press('Enter');
await page.locator('.welcome-ask').waitFor();
check('not invited: says so, and how to get in', /invite list.*ask whoever sent you the app/.test(await text('.welcome-ask')), await text('.welcome-ask'));
check('…no code page, no way round it', (await page.getByLabel('Code').count()) === 0 && (await wayRound()) === 0);
await shot('not-invited');
await page.getByLabel('Email').fill('asked@example.com');
await page.keyboard.press('Enter');
await page.getByLabel('Code').fill(srv.code);
await page.keyboard.press('Enter');
await home();
check('invited: gets a code and signs in', !(await signIn()));
srv.invites = null;

// ---------- when sign-in itself is broken ----------
for (const [mode, say] of [['offline', /Can’t reach/], ['down', /problem right now|Can’t reach/], ['wifi', /Can’t reach/], ['busy', /Too many codes/], ['nolist', /can’t be sent to this address yet/]]) {
  await clear();
  srv.mode = mode;
  await start();
  await page.getByLabel('Email').fill('new@example.com');
  await page.keyboard.press('Enter');
  await page.locator('.welcome-ask').waitFor();
  check(`${mode}: says what happened, and doesn’t let a stranger in`, say.test(await text('.welcome-ask')) && (await wayRound()) === 0, await text('.welcome-ask'));
}
await shot('nolist');

// ---------- people from before accounts ----------
await clear();
await page.evaluate(() => localStorage.setItem('pt:v1:account', JSON.stringify({ email: 'old@example.com', name: 'Old Hand', company: 'Old Co' })));
await start();
check('typed details from before: asked to sign in, email filled in', (await signIn()) && (await page.getByLabel('Email').inputValue()) === 'old@example.com', await page.getByLabel('Email').inputValue());
check('…with no way round it', (await wayRound()) === 0);
await btn('Email me a code').click();
await page.getByLabel('Code').fill(srv.code);
await page.keyboard.press('Enter');
await home();
await btn('Sign out').click();
check('Sign out clears the pass and goes to the sign-in page', (await signIn()) && (await saved()) === null);
await page.waitForTimeout(200);
check('…and tells the server', srv.calls.some((c) => c.path.startsWith('/logout')));

// ---------- a backup never carries a sign-in ----------
check('the sign-in is saved outside the project data', await page.evaluate(() => !Object.keys(localStorage).some((k) => k.startsWith('pt:v1:') && /refresh|eyJ/.test(localStorage.getItem(k)))));

// ---------- small and dark ----------
await clear();
await page.evaluate(() => localStorage.setItem('pt:v1:theme', 'dark'));
await page.setViewportSize({ width: 800, height: 600 });
await start();
await page.getByLabel('Email').fill('a-rather-long-email-address-for-a-person@a-long-company-name.example.com');
await page.keyboard.press('Enter');
await page.getByLabel('Code').waitFor();
check('the code page fits 800×600', await page.evaluate(() => { const e = document.querySelector('.welcome'); const c = document.querySelector('.welcome-card'); return e.scrollWidth <= e.clientWidth && c.scrollWidth <= c.clientWidth; }));
await page.locator('.welcome-card').scrollIntoViewIfNeeded();
await shot('code-dark-small');

check('no page errors', pageErrors.length === 0, pageErrors.join(' | '));
await browser.close();
console.log(fails.length ? `\nFAILED (${fails.length})` : '\nALL PASS');
process.exit(fails.length ? 1 : 0);
