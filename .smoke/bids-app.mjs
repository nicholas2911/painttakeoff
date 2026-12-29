/* The bids page: due, sent, won, lost.
 *   BID_SHOTS=dir node bids-app.mjs */
import { chromium } from './browser.mjs';
import { chromePath } from './chrome.mjs';
const errors = [];
const check = (n, ok, d = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? `  (${d})` : ''}`); if (!ok) errors.push(n); };
const browser = await chromium.launch({ executablePath: chromePath() });
const page = await browser.newPage({ viewport: { width: 1280, height: 1000 } });
page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
page.setDefaultTimeout(6000);
await page.goto(process.env.PT_URL ?? 'http://localhost:5199/', { waitUntil: 'networkidle' });
const iso = (days) => { const d = new Date(); d.setDate(d.getDate() + days); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const ago = (days) => Date.now() - days * 86400000 - 1000;
await page.evaluate(({ list }) => localStorage.setItem('pt:v1:projects', JSON.stringify(list)), {
  list: [
    { name: 'Maple condos', company: 'Bright Build', bid: { status: 'working', due: iso(2) } },
    { name: 'Smith house', company: '', bid: { status: 'working', due: iso(-3) } },
    { name: 'Old school gym', company: 'City', bid: undefined },
    { name: 'Lakeside clinic', company: 'Dr. Wu', bid: { status: 'sent', sentOn: ago(20), trades: { walls: 41250.5, paint: 8000 } } },
    { name: 'Corner store', company: '', bid: { status: 'won', sentOn: ago(3), answeredOn: Date.now(), amount: 12800 } },
  ].map((p, i) => ({ id: `p${i}`, notes: '', fingerprint: `f${i}`, numPages: 1, pages: [0], createdAt: i, modifiedAt: i, openedAt: i, ...p })),
});
await page.reload({ waitUntil: 'networkidle' });
const strip = page.locator('.dash-bids');
check('Home says what needs doing', /1 late/.test(await strip.textContent()) && /1 due this week/.test(await strip.textContent()) && /1 waiting for an answer/.test(await strip.textContent()) && /1 worth a call/.test(await strip.textContent()) && /1 won this year/.test(await strip.textContent()), await strip.textContent());
const chips = await page.locator('.dash-card').evaluateAll((c) => c.map((x) => `${x.querySelector('.dash-card-name').textContent}: ${x.querySelector('.bid-chip')?.textContent ?? '-'}`));
check('each card shows where it stands', chips.includes('Smith house: 3 days late') && chips.includes('Corner store: Won') && chips.includes('Old school gym: -'), chips.join(' | '));
const shot = async (n) => { if (process.env.BID_SHOTS) await page.screenshot({ path: `${process.env.BID_SHOTS}/bids-${n}.png`, fullPage: true }); };
await shot('home');
await strip.click();
const rows = (title) => page.locator(`table[aria-label="${title}"] tbody tr .bid-name`).allTextContents();
const saved = (name) => page.evaluate((name) => JSON.parse(localStorage.getItem('pt:v1:projects')).find((p) => p.name === name)?.bid, name);
check('working on: the late one first, no date last', (await rows('Working on')).join() === 'Smith house,Maple condos,Old school gym', (await rows('Working on')).join());
const tiles = async () => (await page.locator('.activity-tile').allTextContents()).join(' | ');
check('the numbers on top', /Working on31 late, 1 due this week/.test(await tiles()) && /\$49,251 in all|\$49,250 in all/.test(await tiles()) && /Won this year1\$12,800/.test(await tiles()) && /100%1 of 1/.test(await tiles()), await tiles());
check('waiting 20 days: worth a call', /Sent 20 days ago/.test(await page.locator('table[aria-label="Waiting for an answer"]').textContent()) && /Worth a call/.test(await page.locator('table[aria-label="Waiting for an answer"]').textContent()));
await shot('page');
await page.getByLabel('Where Lakeside clinic stands').selectOption('lost');
check('lost: it moves down, and the share follows', (await rows('Lost')).join() === 'Lakeside clinic' && /50%1 of 2/.test(await tiles()), await tiles());
check('its price is kept', (await saved('Lakeside clinic')).trades.walls === 41250.5 && (await saved('Lakeside clinic')).answeredOn > Date.now() - 60000);
const price = page.getByLabel('Price of Maple condos');
await price.fill('$101,500');
await price.press('Enter');
await page.getByLabel('Where Maple condos stands').selectOption('sent');
check('a price typed by hand counts once it’s sent', /\$101,500 in all/.test(await tiles()), await tiles());
check('a sent bid holds its prices', await page.evaluate(() => Object.keys(localStorage).some((k) => k.startsWith('pt:v1:held:') && k.endsWith(':p0'))));
await page.getByLabel('Where Maple condos stands').selectOption('working');
check('…and back to work lets them go', await page.evaluate(() => !Object.keys(localStorage).some((k) => k.startsWith('pt:v1:held:') && k.endsWith(':p0'))) && (await saved('Maple condos')).amount === 101500);
const bad = page.getByLabel('Price of Maple condos');
await bad.fill('twelve');
await bad.press('Tab');
check('a typo doesn’t become a price', (await saved('Maple condos')).amount === 101500 && (await bad.inputValue()) === '$101,500.00', await bad.inputValue());
await page.getByLabel('When Old school gym is due').fill(iso(0));
check('a due date: due today', /Due today/.test(await page.locator('table[aria-label="Working on"]').textContent()) && (await saved('Old school gym')).due === iso(0));
const note = page.getByLabel('Note on Old school gym');
await note.fill('Call Mike on Thursday');
await note.press('Enter');
check('a note is kept', (await saved('Old school gym')).note === 'Call Mike on Thursday');
await page.getByLabel('Where Smith house stands').selectOption('off');
check('not a bid: off the lists and the numbers', (await rows('Working on')).join() === 'Old school gym,Maple condos' && /Not a bid \(1\)/.test(await page.locator('details').textContent()) && !/late/.test(await tiles()), await tiles());
await page.reload({ waitUntil: 'networkidle' });
check('all kept', /1 due this week|2 due this week/.test(await strip.textContent()) && !/late/.test(await strip.textContent()), await strip.textContent());
// The due date where a project starts, or later.
await page.locator('.dash-card', { hasText: 'Corner store' }).getByRole('button', { name: /More for/ }).click();
await page.getByRole('button', { name: 'Edit details' }).click();
await page.getByLabel('Bid due (optional)').fill(iso(30));
await page.getByRole('button', { name: 'Save changes' }).click();
const c = await saved('Corner store');
check('Edit details sets the date and leaves the rest', c.due === iso(30) && c.status === 'won' && c.amount === 12800, JSON.stringify(c));
console.log(errors.length ? `\n${errors.length} FAILED:\n` + errors.join('\n') : '\nALL PASS');
await browser.close();
process.exit(errors.length ? 1 : 0);
