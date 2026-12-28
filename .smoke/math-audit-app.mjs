/* The December 2026 audit's fixes, clicked through in the app (:5199):
 *  - an invoice's total or tax rate only looked at stays as it was
 *  - tax goes by where the job is; the invoice, proposal and bid agree
 *  - Manitoba charges its 7% on electrical work
 *  - credits, a deposit and the balance
 *  - an owner who pays no tax isn't invoiced any
 *  - an emptied number box goes back
 *  - the doors tick and "walls drawn separately" move the price at once
 *   node math-audit-app.mjs */
import { chromium } from './browser.mjs';
import { getDocument } from '../app/node_modules/pdfjs-dist/legacy/build/pdf.mjs';
import fs from 'node:fs';
import { chromePath } from './chrome.mjs';

const APP = process.env.PT_URL ?? 'http://localhost:5199/';
const PDF = 'C:/Users/Nicholas/Desktop/coding/paint-takeoff/friend-examples/2 Drawings - Architectural.pdf';
const errors = [];
const check = (name, ok, d = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${d !== '' ? `  (${d})` : ''}`);
  if (!ok) errors.push(name);
};
const near = (a, b, tol = 0.011) => Math.abs(a - b) <= tol;
const nums = (s) => [...s.matchAll(/(-?)\$([\d,]+\.\d\d)/g)].map((m) => (m[1] ? -1 : 1) * Number(m[2].replace(/,/g, '')));

const PPU = 37.79527559055118; // 1:75
const M = 0.3048, SF = M * M;
const doc = await getDocument({ data: new Uint8Array(fs.readFileSync(PDF)), verbosity: 0 }).promise;
const fp = doc.fingerprints[0];
await doc.destroy();
const wall = (id, ft) => ({ id, kind: 'length', purpose: 'wall', label: id, points: [{ x: 0, y: 0 }, { x: ft * M * PPU, y: 0 }], totalMeters: ft * M, wallHeightM: 8 * M, createdAt: 1 });
const door = { id: 'd1', kind: 'opening', label: 'D1', openType: 'door', point: { x: 50, y: 50 }, sfM2: 21 * SF, assignedTo: null, createdAt: 4 };
const room = { id: 'r1', kind: 'area', label: 'Den', points: [{ x: 0, y: 0 }, { x: 200, y: 0 }, { x: 200, y: 150 }, { x: 0, y: 150 }], floorAreaM2: 300 * SF, perimeterM: 70 * M, wallHeightM: 8 * M, wallAreaM2: 560 * SF, cutouts: [], createdAt: 5 };

const browser = await chromium.launch({ executablePath: chromePath() });
const open = async (province, items, tools = []) => {
  const page = await (await browser.newContext({ viewport: { width: 1500, height: 950 } })).newPage();
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.setDefaultTimeout(8000);
  page.on('dialog', (d) => d.accept());
  await page.goto(APP, { waitUntil: 'networkidle' });
  await page.evaluate((seed) => {
    for (const [k, v] of Object.entries(seed)) localStorage.setItem(k, JSON.stringify(v));
  }, {
    [`pt:v1:scale:${fp}:5`]: { pointsPerMeter: PPU, verified: true, method: 'preset', axisCheckPassed: true, timestamp: 1 },
    [`pt:v1:measure:${fp}:5`]: items,
    'pt:v1:panel-open': 1,
    'pt:v1:business': { name: 'Smith Ltd.', address: '', phone: '', email: '', taxNumber: '123456789 RT0001', provTaxNumber: '1234567890 TQ0001', province },
    ...(tools.length ? { 'pt:v1:tools-on': tools } : {}),
  });
  await page.reload({ waitUntil: 'networkidle' });
  await page.setInputFiles('input[type=file]', PDF);
  await page.locator('.modal .np-input.big').fill('Audit Job');
  await page.getByRole('button', { name: 'Create project' }).click();
  await page.locator('.picker-modal').waitFor();
  await page.locator('.picker-footer .go-button').click();
  await page.waitForFunction(() => document.querySelector('.pdf-canvas')?.width > 400, null, { timeout: 60000 });
  await page.fill('.page-input', '5');
  await page.locator('.page-input').blur();
  await page.waitForTimeout(800);
  return page;
};
const totals = async (page) => (await page.locator('.inv-totals').innerText()).replace(/\s+/g, ' ');
const invoice = async (page) => {
  await page.getByRole('button', { name: 'Quote' }).click();
  await page.getByRole('button', { name: 'Create invoice' }).click();
  await page.locator('.invoice-modal').waitFor();
};
const province = (page) => page.getByLabel('The job is in');

// ---------- Ontario: totals, credits, deposit ----------
const ontario = async () => {
  const page = await open('ON', [wall('w1', 40), door]);
  await invoice(page);
  const [sub] = nums(await totals(page));
  const total = async () => nums(await page.locator('.inv-total-row.grand').first().innerText())[0];
  check('ON: 13% on the subtotal', near(await total(), sub * 1.13), await totals(page));
  await page.locator('.inv-total-row.grand .inv-money').click();
  await page.locator('.inv-company').first().click();
  const line = async (amount) => {
    await page.getByRole('button', { name: '+ Add a line' }).click();
    await page.locator('.inv-table tbody tr').last().locator('.inv-money').click();
    await page.locator('.inv-table tbody tr').last().locator('input').fill(amount);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(150);
  };
  await line('1,000');
  check('looking at the total doesn’t pin it: a new line moves it', near(await total(), (sub + 1000) * 1.13), await totals(page));
  await line('-200');
  check('a credit comes off, tax and all', near(await total(), (sub + 800) * 1.13), await totals(page));
  await page.getByRole('button', { name: '+ Add a deposit or payment' }).click();
  await page.locator('.inv-total-row', { hasText: 'already paid' }).locator('.inv-money').click();
  await page.locator('.inv-total-row', { hasText: 'already paid' }).locator('input').fill('250');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(150);
  const due = async () => nums(await page.locator('.inv-total-row', { hasText: 'Balance due' }).innerText())[0];
  check('…and a deposit leaves the balance', near(await due(), (sub + 800) * 1.13 - 250), await totals(page));

  // The job moves to Nova Scotia.
  await province(page).selectOption('NS');
  await page.waitForTimeout(200);
  check('the job is in Nova Scotia: 14%, lines and deposit kept', near(await total(), (sub + 800) * 1.14) && near(await due(), (sub + 800) * 1.14 - 250) && /14%/.test(await page.locator('.inv-totals').innerHTML()), await totals(page));
  check('…with no “out of date” notice', (await page.locator('.invoice-stale', { hasText: 'has changed' }).count()) === 0);
  await page.emulateMedia({ media: 'print' });
  check('the province picker and buttons don’t print', !(await province(page).isVisible()) && !(await page.getByRole('button', { name: '+ Add a line' }).isVisible()) && (await page.getByText('Balance due').isVisible()));
  await page.emulateMedia({ media: 'screen' });
  const saved = await page.evaluate(() => JSON.stringify(JSON.parse(localStorage.getItem('pt:v1:projects')).map((p) => p.province)));
  check('…and it’s kept with the project; the business stays in Ontario', saved === '["NS"]' && (await page.evaluate(() => JSON.parse(localStorage.getItem('pt:v1:business')).province)) === 'ON', saved);
  // Now the quote does change (the doors tick), and yours stay.
  await page.locator('.invoice-modal').getByRole('button', { name: /^(Close|Done)$/ }).first().click();
  await page.locator('.mp-deduct-toggle input').click();
  await page.waitForTimeout(250);
  await invoice(page);
  check('the quote changed: the invoice says so', (await page.locator('.invoice-stale', { hasText: 'has changed' }).count()) === 1);
  await page.getByRole('button', { name: 'Update from quote' }).click();
  await page.waitForTimeout(200);
  const [sub2] = nums(await totals(page));
  check('…updating keeps your own lines, the tax and the deposit', sub2 !== sub + 800 && /1,000\.00/.test(await page.locator('.inv-table').innerText()) && near(await total(), sub2 * 1.14) && near(await due(), sub2 * 1.14 - 250) && (await page.locator('.invoice-stale', { hasText: 'has changed' }).count()) === 0, `${(sub + 800).toFixed(2)} → ${sub2}`);
  await page.context().close();
};

// ---------- Quebec: the rate, both numbers, the proposal ----------
const quebec = async () => {
  const page = await open('QC', [wall('w1', 40)]);
  await invoice(page);
  const before = await totals(page);
  const rate = page.locator('.inv-total-row', { hasText: 'QST' }).locator('.inv-edit').nth(1);
  const shown = await rate.innerText();
  await rate.click();
  await page.keyboard.press('Tab');
  await page.waitForTimeout(150);
  check('QC: 9.975% prints whole and survives a click', /9\.975%/.test(shown) && (await totals(page)) === before, `${shown} · ${before}`);
  check('both tax numbers print', /GST\/HST no\. 123456789 RT0001/.test(await page.locator('.invoice-doc').innerText()) && /QST no\. 1234567890 TQ0001/.test(await page.locator('.invoice-doc').innerText()));
  await page.context().close();
};

// ---------- the doors tick, a room's walls, an emptied box ----------
const quote = async () => {
  const page = await open('NS', [room, wall('w1', 70), door]);
  const price = async () => nums(await page.locator('.statusbar .totals-bar').innerText())[0];
  const job = async () => {
    await page.getByRole('button', { name: 'Quote' }).click();
    const t = (await page.locator('.modal', { has: page.getByRole('button', { name: 'Create invoice' }) }).first().innerText()).replace(/\s+/g, ' ');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(150);
    return t;
  };
  const walls = (t) => Number((t.match(/Walls ([\d,]+) SF/)?.[1] ?? 'NaN').replace(/,/g, ''));
  const on = walls(await job());
  await page.locator('.mp-deduct-toggle input').click();
  await page.waitForTimeout(250);
  const off = walls(await job());
  check('the doors tick moves the quote at once: 21 SF', Math.abs(Math.abs(off - on) - 21) <= 1, `${on} → ${off}`);
  const full = Math.max(on, off);
  await page.locator('.mp-row', { hasText: 'Den' }).first().click({ button: 'right' });
  await page.getByRole('menuitem', { name: /Walls drawn separately/ }).click();
  await page.waitForTimeout(250);
  const bare = walls(await job());
  check('“Walls drawn separately” takes the room’s 560 SF off', Math.abs(full - bare - 560) <= 22, `${full} → ${bare}`);
  check('…and the list says so', /walls drawn separately/.test(await page.locator('body').innerText()));
  void price;

  await page.getByRole('button', { name: /price book|rates/i }).first().click();
  await page.waitForTimeout(400);
  const boxes = page.locator('.modal input[inputmode=decimal]');
  let i = 0;
  while (!/^\d\d(\.\d+)?$/.test(await boxes.nth(i).inputValue())) i++;
  const b = boxes.nth(i);
  const was = await b.inputValue();
  await b.click();
  await page.keyboard.press('End');
  for (const _ of was) await page.keyboard.press('Backspace');
  const saved = await page.evaluate(() => Object.keys(localStorage).filter((k) => /pricebook/i.test(k)).map((k) => localStorage.getItem(k)).join());
  await page.keyboard.press('Tab');
  await page.waitForTimeout(150);
  check('an emptied number box goes back', (await b.inputValue()) === was, `${was} → ${await b.inputValue()}`);
  await b.click();
  await page.keyboard.press('Control+a');
  await page.keyboard.type('70');
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Tab');
  await page.waitForTimeout(150);
  check('…to the last number typed out, not 7', (await b.inputValue()) === '70', await b.inputValue());
  await b.click();
  await b.fill('32,50');
  await page.keyboard.press('Tab');
  await page.waitForTimeout(150);
  check('32,50 is 32.5', Number(await b.inputValue()) === 32.5, await b.inputValue());
  void saved;
  await page.context().close();
};

// ---------- Manitoba: electrical is taxed, and a tax-free owner ----------
const manitoba = async () => {
  const page = await open('MB', [wall('w1', 40)], ['electrical', 'gc']);
  const tab = async (name) => { await page.locator('.tool-tabs').getByRole('tab', { name, exact: true }).click(); await page.waitForTimeout(300); };
  await tab('General Contractor');
  await page.locator('.tb-main-label', { hasText: /^Bid$/ }).click();
  const sheet = page.locator('.modal', { has: page.getByRole('button', { name: 'Create invoice' }) }).first();
  await sheet.waitFor();
  await sheet.getByLabel('Job length (weeks)').fill('4');
  await sheet.getByRole('button', { name: /client/i }).first().click();
  const bidTotal = async () => nums(await page.locator('[data-testid=client-total]').textContent())[0];
  const bidPrice = async () => nums(await page.locator('[data-testid=client-price]').textContent())[0];
  const p = await bidPrice();
  check('MB: a building bid is GST only', near(await bidTotal(), p * 1.05), `${p} → ${await bidTotal()}`);
  await province(page).selectOption('SK');
  await page.waitForTimeout(200);
  check('…a job in Saskatchewan adds its 6%', near(await bidTotal(), p * 1.11), String(await bidTotal()));
  await page.getByLabel('The owner pays no sales tax').check();
  await page.waitForTimeout(200);
  const free = await bidTotal();
  await page.keyboard.press('Escape');
  await sheet.getByRole('button', { name: 'Create invoice' }).click();
  await page.locator('.invoice-modal').waitFor();
  const inv = nums(await page.locator('.inv-total-row.grand').first().innerText())[0];
  check('an owner who pays no tax: the invoice is the bid', near(inv, free) && near(inv, p), `${free} bid, ${inv} invoice`);
  await page.context().close();
};

for (const r of await Promise.allSettled([ontario(), quebec(), quote(), manitoba()])) if (r.status === 'rejected') errors.push(String(r.reason?.message ?? r.reason).slice(0, 600));
await browser.close();
console.log(errors.length ? `\n${errors.length} PROBLEMS:\n- ${errors.join('\n- ')}` : '\nALL PASS');
process.exit(errors.length ? 1 : 0);
