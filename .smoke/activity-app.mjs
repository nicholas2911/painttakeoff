/* The owner's Activity page: who gets the link, what the numbers count, and
 * that nothing it shows is kept on the computer. Uses the stand-in server;
 * the real rules are in supabase/owner.sql (owner-test.sql checks those).
 * Usage: node activity-app.mjs [--url=http://localhost:5199/] [--shots=DIR]
 */
import { chromium } from './browser.mjs';
import { standin, DAY, ALL_TOOLS } from './auth-standin.mjs';

const EXE = (await import('./chrome.mjs')).chromePath();
const URL_ = process.argv.find((a) => a.startsWith('--url='))?.slice(6) ?? 'http://localhost:5199/';
const shots = process.argv.find((a) => a.startsWith('--shots='))?.slice(8);
const fails = [];
const check = (n, ok, d = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? `  (${d})` : ''}`);
  if (!ok) fails.push(n);
};
const browser = await chromium.launch({ executablePath: EXE });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 } });
const srv = await standin();
srv.members['own@example.com'] = { tools: ALL_TOOLS, ends: null, name: 'Olive Owner' };
srv.members['sam@example.com'] = { tools: ['paint'], ends: null, name: 'Sam Test' };
srv.owner = 'own@example.com';
await srv.install(ctx);
const page = await ctx.newPage();
page.setDefaultTimeout(12000);
const pageErrors = [];
page.on('pageerror', (e) => pageErrors.push(e.message));
const shot = async (n) => { if (shots) await page.screenshot({ path: `${shots}/act-${n}.png` }); };
const start = async () => { await page.goto(`${URL_}?welcome`, { waitUntil: 'networkidle' }); await page.locator('.welcome, .dash-greeting').first().waitFor(); await page.waitForTimeout(300); };
const be = async (email) => {
  await page.goto(`${URL_}?welcome`);
  const s = await srv.session(email);
  await page.evaluate((v) => { localStorage.clear(); localStorage.setItem('pt:session', JSON.stringify(v)); }, { access: s.access_token, refresh: s.refresh_token });
  await start();
};
const link = () => page.locator('.dash-account').getByRole('button', { name: 'Activity', exact: true });
const calls = (p) => srv.calls.filter((c) => c.path === `/rpc/${p}`).length;
const at = (days) => new Date(Date.now() - days * DAY).toISOString();
const who = (id, o) => ({ id, name: '', company: '', email: `${id}@example.com`, joined: at(60), used: at(0), ends: null, discord: '', invited: true, owner: false, tools: ALL_TOOLS, ...o });
const report = (id, o) => ({ id, member: 'sam', kind: 'broken', message: `Message ${id}`, trade: 'Paint', place: 'Home', version: '0.12.1', sent: at(1), status: 'new', open: true, ...o });
srv.activity = { latest: '0.12.1', people: [], waiting: [], reports: [] };

// ---------- who gets it ----------
await start();
check('signed out: nothing asks about owners', calls('am_owner') === 0 && (await link().count()) === 0);
await be('sam@example.com');
check('a tester gets no link', calls('am_owner') === 1 && (await link().count()) === 0);
check('…and their app never asks for the list', calls('owner_activity') === 0);
await be('own@example.com');
await link().waitFor();
check('the owner does', true);

// ---------- nothing yet ----------
await link().click();
await page.locator('.activity-tiles').waitFor();
const tiles = async () => Object.fromEntries(await page.locator('.activity-tile').evaluateAll((e) => e.map((x) => [x.querySelector('dt').textContent, +x.querySelector('dd').textContent])));
check('no testers: every number is 0', Object.values(await tiles()).join() === '0,0,0,0');
check('…and it says there are no reports', (await page.getByText('No reports yet.').count()) === 1);
await shot('empty');

// ---------- with people ----------
const far = new Date(Date.now() - 2 * DAY).toLocaleDateString('en-CA');
srv.activity = {
  latest: '0.12.1',
  people: [
    who('own', { name: 'Olive Owner', owner: true }),
    who('gone', { name: 'Gone Guy', invited: false, used: at(0) }),
    who('sam', { name: 'Sam Test', company: 'Test Painting Ltd', used: at(1), tools: ['paint', 'walls'], discord: 'sammy' }),
    who('six', { name: 'Six Days', used: at(6) }),
    who('week', { name: 'Week Ago', used: at(7) }),
    who('old', { name: 'Long Gone', used: at(45) }),
    who('ended', { name: 'Ended Eve', ends: far }),
    who('bare', { name: 'No Tools', tools: [] }),
    who('noname', { email: 'a.very.long.email.address.for.checking.the.table@some-long-company-name.example.com', used: at(3) }),
  ],
  waiting: [{ email: 'new@example.com', invited: new Date().toLocaleDateString('en-CA') }, { email: 'slow@example.com', invited: far }],
  reports: [
    report(5, { kind: 'numbers', message: 'Line one\nLine two <b>not bold</b>' }),
    report(4, { status: 'fixing' }),
    report(3, { status: 'fixed', open: false }),
    report(2, { status: 'closed', open: false }),
    report(1, { member: 'deleted', kind: 'idea', open: false, status: 'no' }),
  ],
};
await page.getByRole('button', { name: 'Refresh' }).click();
await page.getByText('Sam Test').first().waitFor();
const t = await tiles();
check('testers: only people who can use it, not the owner', t['Testers signed in'] === 5, JSON.stringify(t));
check('used in 7 days: today to 6 days ago', t['Used it in the last 7 days'] === 3);
check('waiting and open reports', t['Invited, not signed in yet'] === 2 && t['Open reports'] === 2);
const row = (n) => page.locator('.activity-table tbody tr', { hasText: n });
check('a row says who, tools, Discord and when', /Sam Test.*sam@example\.com.*Test Painting Ltd.*Paint, Walls & Ceilings.*sammy.*Yesterday/s.test(await row('Sam Test').innerText()), (await row('Sam Test').innerText()).replace(/\s+/g, ' '));
check('every tool reads All', /\bAll\b/.test(await row('Six Days').innerText()));
for (const n of ['Gone Guy', 'Ended Eve', 'No Tools']) check(`${n}: marked No access`, /No access/.test(await row(n).innerText()));
const order = await page.locator('.activity-table tbody tr').allInnerTexts();
check('people without access come last', order.slice(-3).every((x) => /No access/.test(x)) && !order.slice(0, -3).some((x) => /No access/.test(x)));
check('reports: the open ones, as written', (await page.locator('.activity-report').count()) === 2 && (await page.locator('.activity-report p').first().innerText()) === 'Line one\nLine two <b>not bold</b>');
check('…with who sent it and where', /Sam Test · Paint · Home · version 0\.12\.1/.test(await page.locator('.activity-report').first().innerText()));
await shot('light');
await page.getByLabel('Show closed ones too').check();
const texts = await page.locator('.activity-report').allInnerTexts();
check('closed ones on request, each labelled', texts.length === 5 && /Being fixed/.test(texts[1]) && /Fixed/.test(texts[2]) && /Closed/.test(texts[3]));
await page.setViewportSize({ width: 900, height: 600 });
check('…with short names on one line', await row('Sam Test').locator('td').nth(3).evaluate((e) => { const r = document.createRange(); r.selectNodeContents(e); return r.getClientRects().length === 1; }));
check('fits the smallest window', await page.evaluate(() => { const d = document.querySelector('.activity-page'); return d.scrollWidth <= d.clientWidth; }));
await shot('small');
await page.evaluate(() => { document.documentElement.dataset.theme = 'dark'; document.querySelector('.activity-page').scrollTo(0, 0); });
await page.setViewportSize({ width: 1280, height: 860 });
await shot('dark');

// ---------- inviting ----------
await page.evaluate(() => { document.documentElement.dataset.theme = 'light'; });
const mailbox = page.getByLabel('Their email');
const about = page.getByLabel('Name and trade');
const send = page.getByRole('button', { name: 'Send invite' });
const said = async () => (await page.locator('.activity-said').innerText()).trim();
const invites = () => srv.calls.filter((c) => c.path === '/rpc/owner_invite').map((c) => c.body);
const today = new Date().toLocaleDateString('en-CA');
srv.invite = ({ job, address, about: note }) => {
  const w = srv.activity.waiting;
  const had = w.find((x) => x.email === address);
  if (job === 'add') {
    if (srv.activity.people.some((x) => x.email === address)) return 'member';
    if (had) return 'listed';
    w.unshift({ email: address, invited: today, note, welcome: '' });
    return 'added';
  }
  if (!had) return 'gone';
  if (job === 'remove') { srv.activity.waiting = w.filter((x) => x !== had); return 'removed'; }
  if (had.welcome === '') return 'soon';
  had.welcome = '';
  return 'again';
};
check('an older server says nothing about emails, and offers no resend', !/email/i.test((await page.locator('.activity-waiting li').first().innerText()).replace('new@example.com', '')) && (await page.getByRole('button', { name: /Send the welcome email/ }).count()) === 0);
await send.click();
check('nothing typed: asks for an email', /Type their email/.test(await said()));
for (const bad of ['kim', 'kim@', 'kim@site', 'kim @x.ca', 'a@x.ca, b@x.ca', 'kim@x..', 'kim@x.c']) { await mailbox.fill(bad); await mailbox.press('Enter'); check(`“${bad}” is caught`, /doesn’t look right/.test(await said())); }
check('…and none of them reached the server', invites().length === 0);
await mailbox.fill('  Kim.Tester@Example.com ');
await about.fill('Kim, painter');
await mailbox.press('Enter');
await page.getByText('is on the list').waitFor();
check('a good one is sent once, tidied, with the note', invites().length === 1 && invites()[0].address === 'kim.tester@example.com' && invites()[0].about === 'Kim, painter' && invites()[0].job === 'add', JSON.stringify(invites()));
const w = (n) => page.locator('.activity-waiting li', { hasText: n });
check('…it says so, clears the boxes, and is ready for the next', /welcome email is on its way/.test(await said()) && (await mailbox.inputValue()) === '' && (await about.inputValue()) === '' && (await mailbox.evaluate((e) => e === document.activeElement)));
check('…and they are in the list, with their email on its way', /Kim, painter · Invited today · Sending the welcome email/.test(await w('kim.tester').innerText()) && (await tiles())['Invited, not signed in yet'] === 3, (await w('kim.tester').innerText()).replace(/\s+/g, ' '));
await shot('invite');
srv.activity.waiting[0].welcome = 'sent 2026-12-28';
await w('kim.tester').getByText('Welcome email sent').waitFor({ timeout: 9000 });
check('it finds out by itself that the email went', true);
check('…and the message is still there', /on its way/.test(await said()));
const asks = calls('owner_activity');
await page.waitForTimeout(6000);
check('…then stops asking', calls('owner_activity') === asks);
await mailbox.fill('KIM.tester@example.com');
await send.click();
await page.getByText('already on the list').waitFor();
check('the same person twice: says so and keeps what was typed', (await mailbox.inputValue()) === 'KIM.tester@example.com' && (await page.locator('.activity-waiting li').count()) === 3);
await mailbox.fill('sam@example.com');
await send.click();
await page.getByText('is already a tester').waitFor();
check('someone who is already testing: says so', true);
await page.getByRole('button', { name: 'Send the welcome email to kim.tester@example.com again' }).click();
await page.getByText('to kim.tester@example.com again').waitFor();
check('send again asks for just that one', invites().at(-1).job === 'again' && invites().at(-1).address === 'kim.tester@example.com');
srv.activity.waiting[0].welcome = 'failed: validation_failed';
await w('kim.tester').getByText('couldn’t be sent').waitFor({ timeout: 9000 });
check('a failed email says what to do', /Check the address/.test(await w('kim.tester').innerText()));
await page.setViewportSize({ width: 900, height: 600 });
const n2 = invites().length;
await page.getByRole('button', { name: 'Remove kim.tester@example.com' }).click();
check('remove asks first', /won’t be able to sign in/.test(await w('kim.tester').innerText()) && invites().length === n2);
check('…and it all fits the smallest window', await page.evaluate(() => { const d = document.querySelector('.activity-page'); return d.scrollWidth <= d.clientWidth && [...document.querySelectorAll('.activity-invite, .activity-waiting li')].every((e) => e.scrollWidth <= e.clientWidth); }));
await w('kim.tester').scrollIntoViewIfNeeded();
await shot('invite-small');
await page.getByRole('button', { name: 'Keep' }).click();
check('…keep changes nothing', invites().length === n2 && (await w('kim.tester').count()) === 1);
await page.getByRole('button', { name: 'Remove kim.tester@example.com' }).click();
await w('kim.tester').getByRole('button', { name: 'Remove', exact: true }).click();
await page.getByText('is off the list').waitFor();
check('…remove takes off only them', (await w('kim.tester').count()) === 0 && (await page.locator('.activity-waiting li').count()) === 2);
srv.mode = 'offline';
await mailbox.fill('zed@example.com');
await send.click();
await page.getByText('No answer from the server').waitFor();
check('no internet: says so and keeps what was typed', (await mailbox.inputValue()) === 'zed@example.com');
srv.mode = 'ok';
await mailbox.fill('');
await page.setViewportSize({ width: 1280, height: 860 });

// ---------- when it can't load ----------
srv.mode = 'offline';
await page.getByRole('button', { name: 'Refresh' }).click();
await page.getByRole('alert').waitFor();
check('no internet: says so and keeps what was there', /Check your internet/.test(await page.getByRole('alert').innerText()) && (await row('Sam Test').count()) === 1);
srv.mode = 'ok';
srv.owner = '';
await page.getByRole('button', { name: 'Refresh' }).click();
await page.getByText('isn’t open to your account').waitFor();
check('no longer an owner: refused, and the list goes', (await page.locator('.activity-table').count()) === 0);
const kept = await page.evaluate(() => JSON.stringify(Object.entries(localStorage)));
check('nobody’s details are kept on the computer', !/sam@example|Sam Test|Message 4|new@example|kim|zed@/i.test(kept));
await page.keyboard.press('Escape');
await page.locator('.dash-account').waitFor();
check('Esc goes back Home, and the link is gone', (await link().count()) === 0);
check('no page errors', pageErrors.length === 0, pageErrors.join(' | '));

await browser.close();
console.log(fails.length ? `\n${fails.length} FAILED:\n${fails.join('\n')}` : '\nALL PASS');
process.exit(fails.length ? 1 : 0);
