/* Report a problem: what is sent, and that nothing written is ever lost.
 * Uses the stand-in server (auth-standin.mjs).
 * Usage: node reports-app.mjs [--url=http://localhost:5199/] [--shots=DIR]
 */
import { chromium } from 'playwright-core';
import { openPdf } from './helpers.mjs';
import { standin, DAY } from './auth-standin.mjs';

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
const ctx = await browser.newContext({ viewport: { width: 900, height: 600 } });
const srv = await standin();
srv.members['sam@example.com'] = { tools: ['paint', 'walls'], ends: null, name: 'Sam Test' };
await srv.install(ctx);
// The title bar only shows in the installed app: give the page its window buttons.
await ctx.addInitScript(() => {
  const no = () => {};
  window.painttakeoff = {
    openDiscord: (u) => (window.__opened = u),
    onOpenPdfPath: no, readPdf: async () => new Uint8Array(),
    windowControls: { minimize: no, toggleMaximize: no, close: no, isMaximized: async () => false, onMaximizeChange: no },
    updates: { onState: (cb) => cb({ phase: 'available', version: '9.9.9' }), download: no, restart: no, checkNow: async () => ({ ok: true }) },
  };
});
const page = await ctx.newPage();
page.setDefaultTimeout(12000);
const pageErrors = [];
page.on('pageerror', (e) => pageErrors.push(e.message));
const shot = async (n) => { if (shots) await page.screenshot({ path: `${shots}/rep-${n}.png` }); };
const start = async () => { await page.goto(`${URL_}?welcome`, { waitUntil: 'networkidle' }); await page.locator('.welcome, .dash-greeting').first().waitFor(); };
const have = async (email, days) => {
  const s = await srv.session(email, { signedAt: Date.now() - days * DAY });
  await page.evaluate((v) => localStorage.setItem('pt:session', JSON.stringify(v)), { access: s.access_token, refresh: s.refresh_token });
};
const box = () => page.locator('.report-backdrop');
const waiting = () => page.evaluate(() => JSON.parse(localStorage.getItem('pt:reports') ?? '[]'));
const open = () => page.locator('.tb-report').click();
const write = async (msg) => { await open(); await box().locator('textarea').fill(msg); await box().getByRole('button', { name: 'Send', exact: true }).click(); await box().getByRole('status').waitFor(); return box().getByRole('status').innerText(); };
const done = () => box().getByRole('button', { name: 'Done' }).click();
const settle = async (f) => { for (let i = 0; i < 40; i++) { if (await f()) return true; await page.waitForTimeout(100); } return false; };

await start();
check('the sign-in page has no report button', (await page.locator('.tb-report').count()) === 0);
await have('sam@example.com', 0);
await start();
check('signed in: it’s in the title bar', (await page.locator('.tb-report').count()) === 1);
const fits = await page.evaluate(() => {
  const r = [...document.querySelectorAll('.titlebar > *')].map((e) => e.getBoundingClientRect());
  return r.every((x) => x.right <= innerWidth + 0.5) && r.every((x, i) => i === 0 || x.left >= r[i - 1].right - 0.5) && document.querySelector('.tb-report').getBoundingClientRect().height < 32;
});
check('…and fits the smallest window, with an update waiting', fits);
await shot('home');

// ---------- writing one ----------
await open();
check('typing starts in the box', await page.evaluate(() => document.activeElement?.tagName === 'TEXTAREA'));
check('nothing written: Send is off', await box().getByRole('button', { name: 'Send', exact: true }).isDisabled());
await page.waitForTimeout(250);
await shot('form');
await page.keyboard.type('Half a thou?');
await page.keyboard.press('Escape');
check('Esc closes it', (await box().count()) === 0);
await open();
check('…and what was typed is still there', (await box().locator('textarea').inputValue()) === 'Half a thou?');
await box().getByRole('button', { name: 'Numbers look wrong' }).click();
await box().locator('textarea').fill('  Line one\nLine two <b>&  ');
await box().getByRole('button', { name: 'Send', exact: true }).click();
await box().getByRole('status').waitFor();
check('sent: it gives the report number', /report number 1\./.test(await box().getByRole('status').innerText()));
await shot('sent');
const one = srv.reports[0];
check('it says who, what, which version and trade', one.from === 'sam@example.com' && one.kind === 'numbers' && one.message === 'Line one\nLine two <b>&' && /^\d+\.\d+\.\d+$/.test(one.version) && one.trade === 'Paint' && one.place === 'Home', JSON.stringify(one));
check('…and nothing else', Object.keys(one).sort().join() === 'detail,from,id,key,kind,message,place,trade,version', Object.keys(one).join());
check('nothing is left waiting', (await waiting()).length === 0);
await done();
await open();
check('the next one starts empty', (await box().locator('textarea').inputValue()) === '');
await page.keyboard.press('Escape');

// ---------- when it can't be sent ----------
srv.mode = 'offline';
check('no internet: says it’s saved', /not online.*saved here/s.test(await write('Written on site')));
await shot('offline');
await done();
await write('And another');
await done();
check('…and it is', (await waiting()).length === 2 && srv.reports.length === 1);
await start();
check('…still there after closing the app', (await waiting()).length === 2);
srv.mode = 'ok';
await page.evaluate(() => window.dispatchEvent(new Event('online')));
check('back online: they go by themselves, in order', (await settle(() => srv.reports.length === 3)) && srv.reports[1].message === 'Written on site' && srv.reports[2].message === 'And another');
check('…and none are left', await settle(async () => (await waiting()).length === 0));

srv.rest = 'lost';
check('the answer gets lost: it’s kept', /saved here/.test(await write('Heard twice?')));
await done();
srv.rest = 'ok';
await start();
check('…sent again, but filed once', (await settle(async () => (await waiting()).length === 0)) && srv.reports.filter((r) => r.message === 'Heard twice?').length === 1);

for (const [rest, what] of [['missing', 'the server isn’t ready'], ['full', 'too many today']]) {
  srv.rest = rest;
  check(`${what}: it’s kept, and says so`, /couldn’t be sent just now.*saved here/s.test(await write(`Kept ${rest}`)) && (await waiting()).length === 1);
  await done();
  srv.rest = 'ok';
  await start();
  check('…and goes later', await settle(() => srv.reports.some((r) => r.message === `Kept ${rest}`)));
}

// ---------- the pass ----------
await page.evaluate(() => localStorage.removeItem('pt:session'));
await have('sam@example.com', 3);
srv.mode = 'offline';
await start();
srv.mode = 'ok';
check('a pass from days ago is renewed first', /report number/.test(await write('Old pass')));
await done();

srv.mode = 'offline';
await write('From Sam');
await done();
srv.mode = 'ok';
await have('kim@example.com', 0);
await start();
await page.waitForTimeout(800);
check('someone else signing in doesn’t send Sam’s', !srv.reports.some((r) => r.message === 'From Sam') && (await waiting()).length === 1);
await have('sam@example.com', 0);
await start();
check('…it goes when Sam is back, as Sam', (await settle(() => srv.reports.some((r) => r.message === 'From Sam'))) && srv.reports.find((r) => r.message === 'From Sam').from === 'sam@example.com');

// ---------- over a plan ----------
await openPdf(page, PDF);
await page.locator('.toolbar').waitFor();
await open();
await page.keyboard.type('wtcmav?');
check('over a plan, typing stays in the box', (await box().locator('textarea').inputValue()) === 'wtcmav?' && (await page.locator('.modal-backdrop').count()) === 1);
await box().getByRole('button', { name: 'Send', exact: true }).click();
await box().getByRole('status').waitFor();
const p = srv.reports.at(-1);
check('…it says a plan was open, not which one', p.place === 'a plan open' && !/Architectural|\.pdf/i.test(JSON.stringify(p)), JSON.stringify(p));
await done();
check('no page errors', pageErrors.length === 0, pageErrors.join(' | '));

// ---------- Discord ----------
await page.evaluate(() => localStorage.clear());
await have('sam@example.com', 0);
await start();
await page.waitForTimeout(400);
const account = page.locator('.dash-account');
check('Discord not set up on our side: nothing about it shows', (await account.getByText(/Discord/).count()) === 0);
srv.discord = { ready: true, name: '' };
await start();
await account.getByRole('button', { name: 'Connect Discord' }).waitFor();
await shot('discord-home');
check('after a report it’s offered, as a choice', /report number/.test(await write('With Discord on')) && (await box().getByRole('button', { name: 'Connect Discord' }).count()) === 1 && /we’ll email you/.test(await box().innerText()));
await shot('discord-offer');
await box().getByRole('button', { name: 'Connect Discord' }).click();
await box().getByText('Finish in your browser').waitFor();
check('Connect opens Discord’s own page in the browser', (await page.evaluate(() => window.__opened)) === 'https://discord.com/oauth2/authorize?state=abc');
srv.discord.name = 'sammy';
await box().getByText('private ticket on Discord').waitFor();
check('…and it notices by itself when that’s done', true);
await done();
await start();
await account.getByText('Discord: sammy').waitFor();
check('Home says who is connected', true);
await account.getByRole('button', { name: 'Disconnect' }).click();
await account.getByRole('button', { name: 'Connect Discord' }).waitFor();
check('Disconnect undoes it', srv.discord.name === '');
srv.mode = 'offline';
await account.getByRole('button', { name: 'Connect Discord' }).click();
check('no internet: it says so', /Check your internet/.test(await account.getByRole('alert').innerText()));
srv.mode = 'ok';
srv.discord = null;
check('no page errors with Discord', pageErrors.length === 0, pageErrors.join(' | '));

// ---------- the app stopped ----------
// Break Home on purpose, on its way to the browser.
await ctx.route('**/assets/App-*.js', async (route) => {
  const r = await route.fetch();
  const js = (await r.text()).replace('"aria-label":"Your tools",', '"aria-label":(()=>{throw new Error("test crash")})(),');
  await route.fulfill({ response: r, body: js });
});
await page.goto(`${URL_}?welcome`, { waitUntil: 'networkidle' });
const crash = page.locator('.crash-screen');
if (await crash.count()) {
  await crash.getByRole('button', { name: 'Send it to us' }).click();
  await shot('crash');
  await crash.getByRole('button', { name: 'Send', exact: true }).click();
  await crash.getByRole('status').waitFor();
  const c = srv.reports.at(-1);
  check('the app stopped: one click sends the error', c.detail === 'test crash' && c.message === 'The app stopped.', JSON.stringify(c));
} else check('the crash screen shows (test set-up)', false);

await browser.close();
console.log(fails.length ? `\n${fails.length} FAILED:\n${fails.join('\n')}` : '\nALL PASS');
process.exit(fails.length ? 1 : 0);
