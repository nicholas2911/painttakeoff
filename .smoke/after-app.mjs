/* After the bid: order list, change orders and real cost, in the app.
 *   AFTER_SHOTS=dir node after-app.mjs [deep|all|still] */
import fs from 'node:fs';
import { checker, launch, line, newPerson, openSample, room, trade, words } from './fresh.mjs';
import { fourWeeks, reopenProject } from './helpers.mjs';
import { printText, workbookFrom } from './client-copy.mjs';

const { check, done } = checker();
const rows = JSON.parse(fs.readFileSync('accepted-prices.json', 'utf8'));
const DIR = process.env.AFTER_SHOTS;
const shot = async (page, n) => { if (DIR) { await page.waitForTimeout(300); await page.screenshot({ path: `${DIR}/after-${n}.png` }); } };
const money = (s) => Number((s.match(/([−-]?)\$([\d,]+(?:\.\d\d)?)/) ?? []).slice(1).join('').replace(/,/g, '').replace('−', '-') || NaN);
const cell = async (page, id) => money(await page.locator(`[data-testid=${id}]`).textContent());
const fill = async (box, v) => { await box.fill(String(v)); await box.blur(); };
const more = async (page, win, item) => {
  await win.getByRole('button', { name: 'More ▾' }).click();
  await win.locator('.more-papers .fit-menu button', { hasText: item }).click();
};
const typed = async (box) => Number((await box.inputValue()).replace(/,/g, ''));
const near = (a, b) => Math.abs(a - b) < 0.011;

async function deep(b) {
  const page = await newPerson(b, { tools: ['walls'], rows });
  await openSample(page);
  await trade(page, 'Walls & Ceilings').catch(() => {});
  await line(page, [9, 10], [9, 21], [24, 21]);
  await page.keyboard.press('q');
  const est = page.locator('[aria-label="Walls & Ceilings estimate"]');
  await est.waitFor();
  const price = await cell(page, 'walls-price');
  const mats = await est.locator('table[aria-label="Material list"] tbody tr').evaluateAll((r) => r.map((x) => [x.cells[0].textContent, x.cells[1].textContent]));

  // ---- order list ----
  await more(page, est, 'Order list');
  const list = page.locator('[aria-label="Walls & Ceilings order list"]');
  await list.waitFor();
  check('one window at a time: the estimate is put away', (await est.count()) === 0);
  const items = await list.locator('table[aria-label="Order list"] tbody tr').evaluateAll((r) => r.map((x) => [x.cells[1].textContent, x.querySelector('.paper-box').value]));
  check('every material is on it, with its amount', items.length === mats.length && items.every(([n, q], i) => n === mats[i][0] && Number(q) === parseFloat(mats[i][1].replace(/,/g, ''))), JSON.stringify([items, mats]));
  await list.getByLabel('Supplier', { exact: true }).fill('Example Drywall Supply');
  await list.getByLabel('Deliver to').fill('12 Sample Street');
  await list.getByLabel('Needed by').fill('2027-01-15');
  await list.getByLabel(`Order ${items[0][0]}`).uncheck();
  await fill(list.getByLabel(`How many: ${items[1][0]}`), 77);
  await list.getByRole('button', { name: '+ Add an item' }).click();
  await list.getByLabel('Another item').fill('Drop sheets');
  await fill(list.getByLabel('How many of it'), 3);
  await list.getByLabel('Its unit').fill('pcs');
  await list.getByLabel('Leave room for the supplier').check();
  await shot(page, 'order');
  let [, text] = await printText(page);
  check('on paper: what’s wanted, for whom, by when', /O R D E R L I S T/.test(text) && /January 15, 2027/.test(text) && text.includes(items[1][0]) && /Drop sheets/.test(text) && /price each/i.test(text), text.slice(0, 500));
  check('…not what was unticked, and no price at all', !text.includes(items[0][0]) && !/\$/.test(text) && !/markup|labour/i.test(text), text);
  let x = await workbookFrom(page, list.getByRole('button', { name: 'Excel' }));
  const listed = x.sheets['Order list'].filter((r) => typeof r[1] === 'number');
  check('Excel has the same list and no price', listed.length === items.length && listed[0][1] === 77 && listed.at(-1)[0] === 'Drop sheets' && !/\$/.test(JSON.stringify(x.sheets)), JSON.stringify(x.sheets));
  await page.keyboard.press('Escape');
  await est.waitFor();
  check('Esc goes back to my copy', await est.isVisible());

  // ---- change orders ----
  await more(page, est, 'Change orders');
  const changes = page.locator('[aria-label="Walls & Ceilings change orders"]');
  await changes.waitFor();
  check('it starts from the job’s price', near(await cell(page, 'changes-now'), price));
  await changes.getByRole('button', { name: '+ New change order' }).click();
  const one = page.locator('[aria-label="Change order 1"]');
  await one.waitFor();
  check('nothing to send until it’s written and priced', await one.getByRole('button', { name: 'Save as PDF' }).isDisabled() && await one.getByRole('button', { name: 'Mark as sent' }).isDisabled());
  await one.getByLabel('Work 1').fill('Frame a closet');
  await fill(one.getByLabel('Price 1'), '1,200');
  await one.getByRole('button', { name: '+ Add a line' }).click();
  await one.getByLabel('Work 2').fill('No bulkhead');
  await one.getByLabel('Add or take off 2').selectOption('off');
  await fill(one.getByLabel('Price 2'), 200);
  await fill(one.getByLabel('What it should cost you'), 640);
  await fill(one.getByLabel('Days it adds'), 2);
  check('it adds up: this change and the new price', near(await cell(page, 'change-this'), 1000) && near(await cell(page, 'change-new'), price + 1000) && near(await cell(page, 'change-total'), (price + 1000) * 1.13), `${await cell(page, 'change-total')}`);
  await shot(page, 'change');
  [, text] = await printText(page);
  check('on paper: the work, the prices and a place to sign', /C H A N G E O R D E R/.test(text) && /No\. 1/.test(text) && /Frame a closet/.test(text) && /\+\$1,200\.00/.test(text) && /−\$200\.00/.test(text) && /Adds 2 days/.test(text) && /Approved by \(client\)/.test(text), text);
  check('…and never what it costs you', !/640|Only you see|should cost/.test(text), text);
  await one.getByRole('button', { name: 'Mark as sent' }).click();
  await one.getByRole('button', { name: 'All changes' }).click();
  check('waiting isn’t in the price yet', near(await cell(page, 'changes-now'), price) && /Waiting for an answer: \+\$1,000\.00/.test(await changes.textContent()));
  await changes.getByRole('button', { name: /Frame a closet/ }).click();
  await one.getByRole('button', { name: 'They approved it' }).click();
  check('approved: it’s locked as it was signed', (await one.getByLabel('Work 1').count()) === 0 && /Approved on/.test(await one.textContent()));
  await page.keyboard.press('Escape');
  await changes.waitFor();
  check('Esc goes back to the list, now in the price', near(await cell(page, 'changes-now'), price + 1000));
  await shot(page, 'changes');
  await changes.getByRole('button', { name: 'Back to my copy' }).click();
  await est.waitFor();
  check('my copy keeps the job’s own price', near(await cell(page, 'walls-price'), price));

  // ---- on the invoice ----
  await est.getByRole('button', { name: 'Create invoice' }).click();
  await page.locator('.inv-totals').waitFor();
  check('the approved change is on the invoice', /Change order 1: Frame a closet, No bulkhead/.test(await page.locator('.invoice-doc').textContent()) && near(money((await page.locator('.inv-total-row').first().textContent())), price + 1000), await page.locator('.inv-total-row').first().textContent());
  check('…and it isn’t called out of date', (await page.locator('.invoice-stale').count()) === 0);
  await page.keyboard.press('Escape');
  await page.keyboard.press('q');
  await more(page, est, 'Change orders');
  await changes.getByRole('button', { name: '+ New change order' }).click();
  const two = page.locator('[aria-label="Change order 2"]');
  await two.getByLabel('Work 1').fill('Extra shelf');
  await fill(two.getByLabel('Price 1'), 150);
  await two.getByLabel('Where it stands').selectOption('yes');
  check('the second one adds itself to the first', near(await cell(page, 'change-new'), price + 1150) && /Changes approved before this one/.test(await two.textContent()));
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await est.getByRole('button', { name: 'Create invoice' }).click();
  await page.locator('.invoice-stale').waitFor();
  await page.locator('.invoice-stale button').click();
  check('a later one: “Update from quote” adds it, once', near(money(await page.locator('.inv-total-row').first().textContent()), price + 1150) && (await page.locator('.invoice-doc').textContent()).split('Change order 1').length === 2 && (await page.locator('.invoice-stale').count()) === 0);
  await page.keyboard.press('Escape');

  // ---- real cost ----
  await page.keyboard.press('q');
  await more(page, est, 'Real cost');
  const real = page.locator('[aria-label="Walls & Ceilings real cost"]');
  await real.waitFor();
  check('nothing is filled in for you', (await real.getByLabel('Real cost of Materials').inputValue()) === '' && (await real.locator('[data-testid=real-total]').textContent()) === '–' && await real.getByRole('button', { name: 'Excel' }).isDisabled());
  const planned = await real.locator('.cost-table tbody tr').evaluateAll((r) => r.map((x) => [x.cells[0].textContent, x.cells[1].textContent]));
  await fill(real.getByLabel('Real cost of Materials'), 500);
  check('half filled in: it says what’s missing, and gives no profit', /Still to fill in: Labour/.test(await real.textContent()) && (await real.locator('[data-testid=real-left]').textContent()) === '–');
  await fill(real.getByLabel('Hours worked'), 30);
  const rate = money(planned.find(([n]) => /Labour, cost/.test(n))[1]) / parseFloat(planned.find(([n]) => /hours/.test(n))[1]);
  const labour = Number((await real.getByLabel('Real cost of Labour').inputValue()).replace(/,/g, ''));
  check('hours are worked out at the job’s own hourly cost', Math.abs(labour / 30 - rate) < 1, `${labour} at ${rate}`);
  check('charged: the price and both changes', near(await typed(real.getByLabel('What you charged')), price + 1150));
  check('left over is charged less cost', near(await cell(page, 'real-left'), price + 1150 - 500 - labour), await real.locator('[data-testid=real-left]').textContent());
  await fill(real.getByLabel('Real cost of Labour'), 1000);
  check('typed over: paid something else', near(await cell(page, 'real-total'), 1500));
  await real.getByRole('button', { name: '+ Add a bill or receipt' }).click();
  await real.getByLabel('Bill 1 paid to').fill('Example Drywall Supply');
  await real.getByLabel('Bill 1 for').fill('More board');
  await fill(real.getByLabel('Bill 1 before tax'), 120.5);
  check('the total typed before is there as a bill, nothing lost', (await real.locator('.cost-bills tbody tr').count()) === 2 && near(await cell(page, 'real-total'), 1620.5), await real.locator('[data-testid=real-total]').textContent());
  await fill(real.getByLabel('Tax on bill 2'), 15.67);
  check('the tax is kept but isn’t a cost', near(await cell(page, 'real-total'), 1620.5) && /\$15\.67/.test(await real.locator('.cost-bills tfoot').textContent()));
  await real.getByLabel('Notes to remember').fill('Order more board');
  await real.getByLabel('Notes to remember').blur();
  await shot(page, 'real');
  [, text] = await printText(page);
  check('on paper: priced, real and the bills', /R E A L C O S T/.test(text) && /Not for the client/.test(text) && /\$1,620\.50/.test(text) && /\$2,\d{3}\.\d\d \$2,\d{3}\.\d\d as priced/.test(text) && /30 hr/.test(text) && /\$120\.50 \$15\.67/.test(text) && /More board/.test(text) && /Order more board/.test(text) && !/Add a bill|Type 0/.test(text), text);
  x = await workbookFrom(page, real.getByRole('button', { name: 'Excel' }));
  const sheet = x.sheets['Real cost'];
  check('Excel: the comparison, the hours and every bill', near(sheet.find((r) => r[0] === 'What it cost')[2], 1620.5) && x.sheets.Hours.length > 1 && x.sheets.Bills.some((r) => r[1] === 'Example Drywall Supply' && r[4] === 120.5 && r[5] === 15.67), JSON.stringify(x.sheets));
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');

  // ---- a changed job, a restart, and the bids page ----
  await line(page, [30, 10], [30, 21]);
  await page.keyboard.press('q');
  await more(page, est, 'Real cost');
  check('the job changed since: the priced side stays, and says so', /is priced differently now/.test(await real.textContent()) && near(money((await real.locator('.cost-table tbody tr').first().locator('td').nth(1).textContent())), money(planned[0][1])));
  await real.getByRole('button', { name: 'Compare with today’s price' }).click();
  check('…or follows today’s when asked', !/is priced differently now/.test(await real.textContent()) && near(await cell(page, 'real-total'), 1620.5));
  await page.reload({ waitUntil: 'networkidle' });
  await page.locator('.dash-bids').click();
  await page.getByLabel(/^Where .* stands$/).first().selectOption('won');
  check('the bids page: the changes beside the price', /\+\$1,150\.00 in approved changes/.test(await page.locator('table[aria-label="Won"]').textContent()));
  const fin = page.locator('table[aria-label="What they really cost"]');
  check('…and how the job came out', /\$1,620\.50/.test(await fin.textContent()), await fin.textContent().catch(() => 'none'));
  await shot(page, 'bids');
  x = await workbookFrom(page, page.getByRole('button', { name: 'All of them in Excel' }));
  check('…every finished job in one Excel file', x.sheets['Finished jobs'].some((r) => r[5] === 1620.5), JSON.stringify(x.sheets));
  await page.locator('.bid-real').click();
  await real.waitFor();
  check('“Real cost…” on a won job opens it', near(await cell(page, 'real-total'), 1620.5) && await real.getByRole('button', { name: 'Close' }).isVisible());
  await page.keyboard.press('Escape');
  check('…and Esc leaves the plan', (await page.locator('.modal-backdrop').count()) === 0);
  return page;
}

const NAMES = [['paint', 'Paint'], ['walls', 'Walls & Ceilings'], ['flooring', 'Flooring & Tile'], ['exterior', 'Exterior'], ['electrical', 'Electrical'], ['plumbing', 'Plumbing'], ['concrete', 'Concrete & Masonry'], ['hvac', 'HVAC']];
/** Never sent, no changes: the priced side must hold still by itself. And
 *  what one trade was sent at is never another's. */
async function still(b) {
  const page = await newPerson(b, { tools: ['walls', 'flooring'], rows });
  await openSample(page);
  await trade(page, 'Walls & Ceilings').catch(() => {});
  await line(page, [9, 10], [9, 21], [24, 21]);
  await page.keyboard.press('q');
  const est = page.locator('[aria-label="Walls & Ceilings estimate"]');
  await est.waitFor();
  const price = await cell(page, 'walls-price');
  await more(page, est, 'Real cost');
  const real = page.locator('[aria-label="Walls & Ceilings real cost"]');
  await fill(real.getByLabel('Real cost of Materials'), 500);
  await fill(real.getByLabel('Hours worked'), 9);
  const left = await cell(page, 'real-left');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await line(page, [30, 10], [30, 21]);
  await page.keyboard.press('q');
  check('the job costs more now', (await cell(page, 'walls-price')) > price + 1);
  await more(page, est, 'Real cost');
  check('the real cost still compares with the first price', near(await typed(real.getByLabel('What you charged')), price) && near(await cell(page, 'real-left'), left), `${price} ${left}`);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await page.evaluate(() => {
    const ps = JSON.parse(localStorage.getItem('pt:v1:projects'));
    ps[0].bid = { status: 'won', trades: { flooring: 99999 }, sentOn: 1, answeredOn: Date.now() };
    localStorage.setItem('pt:v1:projects', JSON.stringify(ps));
  });
  await page.reload({ waitUntil: 'networkidle' });
  await page.locator('.dash-bids').click();
  const fin = page.locator('table[aria-label="What they really cost"]');
  check('Your bids says the same, whatever another trade was sent at', near(money(await fin.locator('tbody tr td').nth(4).textContent()), left), await fin.textContent());

  // An approved change put into other words, at the same price.
  await page.evaluate(() => {
    const id = JSON.parse(localStorage.getItem('pt:v1:projects'))[0].id;
    localStorage.setItem(`pt:v1:changeorders:walls:${id}`, JSON.stringify({ base: 1000, next: 2, list: [{ id: 'c1', no: 1, date: '2027-01-02', status: 'yes', why: '', lines: [{ id: 'l', text: 'Shelf', qty: '', price: 90 }] }] }));
  });
  await page.reload({ waitUntil: 'networkidle' });
  await reopenProject(page);
  await trade(page, 'Walls & Ceilings');
  await page.keyboard.press('q');
  await est.getByRole('button', { name: 'Create invoice' }).click();
  await page.locator('.inv-totals').waitFor();
  const fresh = await page.locator('.invoice-stale').count();
  await page.keyboard.press('Escape');
  await page.evaluate(() => { const k = Object.keys(localStorage).find((x) => x.startsWith('pt:v1:changeorders:walls:')); localStorage.setItem(k, localStorage.getItem(k).replace('Shelf', 'Two shelves')); });
  await page.keyboard.press('q');
  await est.getByRole('button', { name: 'Create invoice' }).click();
  await page.locator('.inv-totals').waitFor();
  check('a change in other words at the same price: the invoice says it’s behind', fresh === 0 && (await page.locator('.invoice-stale').count()) === 1, `${fresh}`);
  await page.keyboard.press('Escape');

  // No room for a copy: said once, and not left hanging.
  await page.goto(page.url(), { waitUntil: 'networkidle' });
  await page.evaluate(() => { let n = 4_000_000; let i = 0; while (n > 20) { try { localStorage.setItem(`fill:${i}`, 'x'.repeat(n)); i++; } catch { n = Math.floor(n / 2); } } });
  const cards = await page.locator('.dash-card').count();
  await page.locator('.dash-card').first().click({ button: 'right' });
  await page.getByRole('button', { name: 'Copy this job' }).click();
  await page.locator('.toast', { hasText: 'enough room to copy' }).waitFor();
  const left2 = await page.evaluate(() => { const ids = JSON.parse(localStorage.getItem('pt:v1:projects')).map((p) => [p.id, p.fingerprint]).flat(); for (const k of Object.keys(localStorage)) if (k.startsWith('fill:')) localStorage.removeItem(k); return Object.keys(localStorage).filter((k) => /^pt:v1:(measure|scale):/.test(k) && !k.split(':').some((x) => ids.includes(x))); });
  check('no room to copy: it says so, and leaves nothing behind', left2.length === 0 && (await page.locator('.dash-card').count()) === cards, left2.join());
  await page.locator('.dash-card').first().click();
  await page.waitForFunction(() => document.querySelector('.pdf-canvas')?.width > 400);
  await line(page, [40, 10], [40, 21]);
  check('…and once there’s room, no “not saved” is left', !/not saved/i.test(await words(page, 'body')));
  return page;
}

async function all(b) {
  const page = await newPerson(b, { rows });
  await openSample(page);
  let y = 9;
  for (const [id, name] of NAMES) {
    await trade(page, name);
    if (id === 'flooring') await room(page, 14, 15);
    else await line(page, [9, y], [24, y]);
    y += 1.5;
    await page.keyboard.press('q');
    const win = id === 'paint' ? page.locator('.quote-modal, .modal').first() : page.locator(`[aria-label="${name} estimate"]`);
    await win.waitFor();
    const has = await win.getByRole('button', { name: 'More ▾' }).count();
    if (!has || await win.getByRole('button', { name: 'More ▾' }).isDisabled()) { check(`${name}: More is there`, false, (await win.textContent()).slice(0, 200)); await page.keyboard.press('Escape'); continue; }
    await more(page, win, 'Order list');
    const list = page.locator(`[aria-label="${name} order list"]`);
    await list.waitFor();
    const [, text] = await printText(page);
    const n = await list.locator('table[aria-label="Order list"] tbody tr').count();
    check(`${name}: an order list with things on it and no price`, n > 0 && !/\$/.test(text), `${n}: ${text}`);
    await shot(page, `order-${id}`);
    await page.keyboard.press('Escape');
    await win.waitFor();
    await more(page, win, 'Real cost');
    const real = page.locator(`[aria-label="${name} real cost"]`);
    await real.waitFor();
    const boxes = real.locator('.cost-table tbody .paper-box');
    for (let i = 0; i < await boxes.count(); i++) if (!(await boxes.nth(i).inputValue())) await fill(boxes.nth(i), 10);
    check(`${name}: real cost fills in and gives what’s left`, /\$/.test(await real.locator('[data-testid=real-left]').textContent()), await real.locator('.cost-table').textContent());
    await shot(page, `real-${id}`);
    await page.keyboard.press('Escape');
    await win.waitFor();
    await page.keyboard.press('Escape');
  }
  await trade(page, 'General Contractor');
  await fourWeeks(page);
  await page.keyboard.press('q');
  const bid = page.locator('.gc-sheet');
  const price = await cell(page, 'gc-price');
  await bid.getByRole('button', { name: 'More ▾' }).click();
  check('General Contractor: no order list of its own', (await bid.locator('.more-papers .fit-menu button').allTextContents()).join() === 'Change orders…,Real cost…');
  await page.keyboard.press('Escape');
  check('Esc closes the menu, not the bid', (await bid.count()) === 1 && (await bid.locator('.fit-menu').count()) === 0);
  await more(page, bid, 'Real cost');
  const real = page.locator('[aria-label="General Contractor real cost"]');
  await real.waitFor();
  const lines = await real.locator('.cost-table tbody tr').count();
  check('General Contractor: every trade and line, one by one', lines > 8 && near(await typed(real.getByLabel('What you charged')), price), `${lines}`);
  await shot(page, 'real-gc');
  await page.keyboard.press('Escape');
  await bid.waitFor();
  await more(page, bid, 'Change orders');
  check('…and its change orders start from the bid', near(await cell(page, 'changes-now'), price));
  return page;
}

const only = process.argv[2];
const b = await launch();
const pages = await Promise.all([(!only || only === 'deep') && deep(b), (!only || only === 'all') && all(b), (!only || only === 'still') && still(b)].filter(Boolean).map((p) => p.catch((e) => { check('it ran to the end', false, e.stack); })));
for (const p of pages) if (p) check('no errors on the page', p.errors.length === 0, p.errors.join(' | '));
await b.close();
done();
