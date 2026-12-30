/* Suppliers and what each one charges: add them, type their costs or load a
 * price file, see them side by side, pick whose to use. A saved cost never
 * changes a price by itself, and a job with its own price keeps it.
 *   SUP_SHOTS=dir node suppliers-app.mjs */
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
// Empty prices: nothing accepted in advance.
import { chromium } from 'playwright-core';

const XLSX = createRequire(import.meta.url)('../app/node_modules/xlsx');
const errors = [];
const check = (n, ok, d = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? `  (${d})` : ''}`); if (!ok) errors.push(n); };
const write = (name, rows) => { const f = path.join(os.tmpdir(), name); const b = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(b, XLSX.utils.aoa_to_sheet(rows), 'Prices'); XLSX.writeFile(b, f); return f; };
const HEAD = ['Item #', 'Description', 'UOM', 'List Price', 'Your Net'];
const jan = write('pt-supplier-1.xlsx', [['Smith Supply'], [], HEAD,
  ['1402', 'NMD90 14/2 WHITE 150M', 'RL', 180, 98.43], ['1202', 'NMD90 12/2 YELLOW 150M', 'RL', 230, 140],
  ['R15', 'RECEPTACLE DUPLEX 15A TR WHITE', 'EA', 3, 1.89], ['BX1', 'DEVICE BOX SINGLE GANG', 'EA', 4, 2.25], ['TH', 'THHN 12 BLACK', 'M', 300, 210],
  ['DRY58', 'GYPSUM BOARD 5/8 TYPE X 4X8', 'EA', 25, 17.4], ...Array.from({ length: 400 }, (_, i) => [`Z${i}`, `MISC PART ${i}`, 'EA', 9, 5 + i / 100])]);
const feb = write('pt-supplier-2.xlsx', [['Smith Supply, February'], [], HEAD,
  ['1402', 'NMD90 14/2 WHITE 150M', 'RL', 190, 105], ['R15', 'RECEPTACLE DUPLEX 15A TR WHITE', 'EA', 3, 18.9], ['NEW', 'SOMETHING NEW', 'EA', 1, 1]]);

const browser = await chromium.launch({ executablePath: (await import('./chrome.mjs')).chromePath() });
const page = await browser.newPage({ viewport: { width: 1400, height: 950 } });
page.setDefaultTimeout(10000);
page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
const URL = process.env.PT_URL ?? 'http://localhost:5199/';
await page.goto(URL, { waitUntil: 'networkidle' });
const TOOLS = ['walls', 'flooring', 'gc', 'exterior', 'electrical', 'plumbing', 'concrete', 'hvac'];
await page.evaluate((TOOLS) => {
  localStorage.clear();
  localStorage.setItem('pt:v1:tools-on', JSON.stringify(TOOLS));
}, TOOLS);
await page.reload({ waitUntil: 'networkidle' });
const ls = (k) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null'), k);
const shot = async (n) => { if (process.env.SUP_SHOTS) { await page.waitForTimeout(400); await page.screenshot({ path: `${process.env.SUP_SHOTS}/supplier-${n}.png` }); } };
const usualOf = async (k) => (await ls('pt:v1:usualitems:electrical'))?.[k];
const suppliers = () => ls('pt:v1:suppliers');

// ---- the page, and adding suppliers ----
const home = page.locator('.suppliers-page');
const openPage = async () => { await page.getByRole('button', { name: 'Supplier prices' }).click(); await home.waitFor(); };
await openPage();
check('Supplier prices is a page of its own, and says what it’s for', /Add the places you buy from/.test(await home.textContent()) && (await home.locator('.supplier-compare').count()) === 0);
await shot('empty');
const card = page.locator('.supplier-card');
const add = async (name, phone = '', notes = '') => {
  await home.getByRole('button', { name: '+ Add a supplier' }).click();
  await card.getByLabel('Name').fill(name);
  await card.getByLabel('Phone').fill(phone);
  await card.getByLabel('Notes').fill(notes);
  await card.getByRole('button', { name: 'Add', exact: true }).click();
  await card.waitFor({ state: 'detached' });
};
await home.getByRole('button', { name: '+ Add a supplier' }).click();
check('a supplier needs a name', await card.getByRole('button', { name: 'Add', exact: true }).isDisabled());
await page.keyboard.press('Escape');
await card.waitFor({ state: 'detached' });
await add('Smith Supply', '555-0100', 'Ask for the contractor desk');
await add('Jones Electric');
const row = (n) => home.locator('.supplier-row', { hasText: n });
check('two suppliers, with a phone number and notes', (await home.locator('.supplier-row').count()) === 2 && /555-0100.*No costs saved yet.*contractor desk/.test(await row('Smith').textContent()), await row('Smith').textContent());
await home.getByRole('button', { name: '+ Add a supplier' }).click();
await card.getByLabel('Name').fill(' smith supply ');
check('the same name twice is refused', (await card.getByRole('button', { name: 'Add', exact: true }).isDisabled()) && /already have/.test(await card.textContent()));
await page.keyboard.press('Escape');

// ---- typing costs ----
const table = home.locator('table.supplier-compare');
await home.getByRole('tab', { name: 'Electrical' }).click();
const line = (p) => table.locator(`tr[data-path="${p}"]`);
const cell = (who, p) => line(p).locator('td').nth(who === 'Smith' ? 1 : 2);
const yours = (p) => line(p).locator('.supplier-yours').textContent();
const type = async (who, p, v) => { const i = cell(who, p).locator('input'); await i.fill(v); await i.press('Enter'); await page.waitForTimeout(80); };
const RECEPT = 'devices/el-r/price';
const WIRE = 'wires/el-w1/price';
await type('Smith', RECEPT, '$2.10');
await type('Jones', RECEPT, '1.95');
check('typed costs are saved', (await suppliers()).map((s) => s.costs[0].price).join() === '2.1,1.95', JSON.stringify(await suppliers()));
check('the lowest is marked, and only that one', /Lowest/.test(await cell('Jones', RECEPT).textContent()) && !/Lowest/.test(await cell('Smith', RECEPT).textContent()));
check('saving a cost changes none of your prices', (await ls('pt:v1:usualitems:electrical')) === null && /None yet/.test(await yours(RECEPT)));
await type('Jones', RECEPT, 'abc');
await type('Jones', RECEPT, '0');
await type('Jones', RECEPT, '-4');
check('letters, zero and a minus are refused; the cost stays', (await suppliers())[1].costs[0].price === 1.95 && (await cell('Jones', RECEPT).locator('input').inputValue()) === '$1.95');
const esc = cell('Jones', RECEPT).locator('input');
await esc.fill('7'); await esc.press('Escape');
check('Esc in a box puts it back', (await suppliers())[1].costs[0].price === 1.95);

// ---- using one ----
await cell('Jones', RECEPT).getByRole('button', { name: /^Use/ }).click();
await page.waitForTimeout(150);
check('Use makes it your price, and says whose it is', (await usualOf(RECEPT)) === 1.95 && /\$1\.95.*from Jones Electric/.test(await yours(RECEPT)) && /✓ Your price/.test(await cell('Jones', RECEPT).textContent()), await yours(RECEPT));
await type('Jones', RECEPT, '2.05');
check('a new cost from them leaves your price until you say so', (await usualOf(RECEPT)) === 1.95 && /from Jones/.test(await yours(RECEPT)) && (await cell('Jones', RECEPT).getByRole('button', { name: /^Use/ }).count()) === 1);
await cell('Smith', RECEPT).getByRole('button', { name: /^Use/ }).click();
await page.waitForTimeout(150);
check('you can switch to another supplier', (await usualOf(RECEPT)) === 2.1 && /from Smith Supply/.test(await yours(RECEPT)));

// ---- by the roll ----
await cell('Jones', WIRE).getByRole('button', { name: /^More/ }).click();
await card.getByLabel(/They charge/).fill('120');
await card.getByLabel(/For how much/).fill('492.13');
check('a roll: the price of a foot is worked out', /\$0\.2438 per ft/.test(await card.textContent()), await card.textContent());
await shot('roll');
await card.getByLabel(/For how much/).press('Enter');
await card.waitFor({ state: 'detached' });
check('…and shown with what the roll costs', /\$0\.2438/.test(await cell('Jones', WIRE).textContent()) && /\$120\.00 for 492\.13 ft/.test(await cell('Jones', WIRE).textContent()), await cell('Jones', WIRE).textContent());

// ---- a price file ----
const pick = async (who, file) => { const [fc] = await Promise.all([page.waitForEvent('filechooser'), row(who).getByRole('button', { name: /price file…/ }).click()]); await fc.setFiles(file); };
await pick('Smith', { name: 'list.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF') });
await home.getByRole('alert').waitFor();
check('a PDF says to ask for Excel or CSV', /PDF.*Excel or CSV/.test(await home.getByRole('alert').textContent()));
await pick('Smith', jan);
const win = page.getByRole('dialog', { name: 'Price file from Smith Supply' });
await win.locator('.supplier-preview').waitFor();
const roles = await win.locator('.supplier-preview select').evaluateAll((s) => s.map((x) => x.value));
check('the columns are found, with your net price', roles.join() === 'code,name,unit,,price', roles.join());
check('…and the items counted; the old warning is gone', /406 items/.test(await win.textContent()) && (await home.getByRole('alert').count()) === 0);
await shot('columns');
await win.getByRole('button', { name: 'Next: match your items' }).click();

// Every trade, and only things a supplier sells.
const offered = {};
for (const t of await win.locator('.supplier-tools [role=tab]').all()) {
  await t.click();
  offered[(await t.textContent()).replace(/ ✓.*/, '')] = await win.locator('.supplier-ours').allTextContents();
}
for (const [t, names] of Object.entries(offered)) process.argv.includes('--list') && console.log(`      ${t}: ${names.join(' | ')}`);
check('eight trades have materials; the General Contractor’s own rates aren’t offered', Object.keys(offered).length === 8 && !offered['General Contractor'], Object.keys(offered).join());
const wrong = Object.values(offered).flat().filter((n) => /hour|labour|markup|waste|permit|\/hr|dump|inspection|slack|\(\$/i.test(n));
check('…no hours, labour or fees among them', wrong.length === 0, wrong.join(' | '));

await win.getByRole('tab', { name: 'Electrical' }).click();
const match = (p) => win.locator(`.supplier-match[data-path="${p}"]`);
const wire = match(WIRE);
check('14/2 NMD90 is matched to the 150 m roll: 492.13 ft in one, 20 cents a foot', /NMD90 14\/2 WHITE/.test(await wire.textContent()) && /\$0\.20 per ft/.test(await wire.textContent()) && (await wire.getByLabel(/How many in one/).inputValue()) === '492.13', (await wire.textContent()).slice(0, 160));
check('…but doesn’t count until it’s ticked', !(await wire.getByRole('checkbox').isChecked()) && (await win.getByRole('button', { name: 'See the prices' }).isDisabled()));
await wire.getByRole('checkbox').check();
await match(RECEPT).getByRole('checkbox').check();
check('the receptacle was suggested', /RECEPTACLE DUPLEX/.test(await match(RECEPT).textContent()));
// Found by hand.
const box = match('boxes.device');
await box.getByRole('button', { name: /Pick another|Find it/ }).click();
await box.getByPlaceholder(/few words/).fill('box single');
await box.locator('.supplier-find button').first().click();
check('an item picked by hand is ticked', (await box.getByRole('checkbox').isChecked()) && /DEVICE BOX SINGLE/.test(await box.textContent()));
await shot('match');
await win.getByRole('button', { name: /See the prices \(3 matched\)/ }).click();
const news = win.locator('table[aria-label="Price changes"]');
check('three new prices to look at, and nothing has changed yet', (await news.locator('tbody tr').count()) === 3 && /none yet/.test(await news.textContent()) && (await usualOf(WIRE)) === undefined && (await suppliers())[0].costs.length === 1);
await win.getByRole('button', { name: 'Save, and use these 3 prices' }).click();
await win.waitFor({ state: 'detached' });
await page.waitForTimeout(200);
check('their costs are saved, and are your prices now', (await suppliers())[0].costs.length === 3 && (await usualOf(WIRE)) === 0.2 && (await usualOf(RECEPT)) === 1.89 && (await ls('pt:v1:electrical-pricebook'))?.boxes.device === 2.25 && (await ls('pt:v1:mine:electrical'))?.includes('boxes.device'), JSON.stringify(await ls('pt:v1:usualitems:electrical')));
check('…with whose they are', /\$0\.20.*from Smith Supply/.test(await yours(WIRE)) && /Lowest/.test(await cell('Smith', WIRE).textContent()) && /from Smith/.test(await yours('boxes.device')), await yours(WIRE));
await shot('compare');

// ---- finding things ----
await home.getByLabel('Only items with a cost').check();
check('only the items with a cost', (await table.locator('tr[data-path]').count()) === 3);
await home.getByLabel('Only items with a cost').uncheck();
await home.getByLabel('Find an item').fill('14/2');
check('an item is found by a word', (await table.locator('tr[data-path]').count()) >= 1 && (await line(WIRE).count()) === 1 && (await line(RECEPT).count()) === 0);
await home.getByLabel('Find an item').fill('');

// Three jobs: one bought at the usual price, one with a price of its own, one sent.
await page.evaluate(() => {
  const job = (price) => ({ devices: [], breakers: [], wires: [{ id: 'el-w1', code: 'W-1', name: '14/2 NMD90', use: 'branch', kind: 'cable', price, wires: 3, wirePrice: 0, ftHr: 90, avgFt: null }] });
  const meta = (id, bid) => ({ id, name: id, company: '', notes: '', fingerprint: `f-${id}`, pages: [0], numPages: 1, createdAt: 1, modifiedAt: 1, ...(bid ? { bid } : {}) });
  localStorage.setItem('pt:v1:projects', JSON.stringify([meta('usual'), meta('special'), meta('sent', { status: 'sent' })]));
  for (const [id, p] of [['usual', 0.2], ['special', 0.33], ['sent', 0.2]]) {
    localStorage.setItem(`pt:v1:electrical:${id}`, JSON.stringify(job(p)));
    localStorage.setItem(`pt:v1:mineitems:electrical:${id}`, JSON.stringify(['wires/el-w1/price']));
  }
  localStorage.setItem('pt:v1:held:electrical:sent', JSON.stringify({ book: {}, mine: [] }));
});
await page.reload({ waitUntil: 'networkidle' });
await openPage();
await home.getByRole('tab', { name: 'Electrical' }).click();
check('it’s all remembered', (await home.locator('.supplier-row').count()) === 2 && /3 costs saved/.test(await row('Smith').textContent()) && /from Smith Supply/.test(await yours(WIRE)));
const price = async (id) => (await ls(`pt:v1:electrical:${id}`)).wires[0].price;
const prices = async () => `${await price('usual')} ${await price('special')} ${await price('sent')}`;
await cell('Jones', WIRE).getByRole('button', { name: /^Use/ }).click();
await page.waitForTimeout(150);
check('Use reaches the job at the usual price, not the special one or the sent one', (await prices()) === '0.2438 0.33 0.2', await prices());

await pick('Smith', feb);
await news.waitFor();
check('the next file goes straight to old and new', /\$0\.2438/.test(await news.textContent()) && /\$0\.2134/.test(await news.textContent()), await news.textContent());
check('a price ten times higher is flagged and not ticked', (await news.locator('.supplier-odd input:checked').count()) === 0 && (await news.locator('.supplier-odd').count()) === 1);
check('a price you get from somebody else isn’t ticked either', /Yours is from Jones Electric/.test(await news.textContent()) && (await news.locator('input:checked').count()) === 0);
check('an item that’s gone from the file is named', /Not in this file.*Single box/.test(await win.textContent()));
await shot('review');
await win.getByRole('button', { name: 'Save their costs' }).click();
await win.waitFor({ state: 'detached' });
await page.waitForTimeout(150);
check('their costs are saved and your prices are not touched', (await usualOf(WIRE)) === 0.2438 && (await usualOf(RECEPT)) === 1.89 && (await prices()) === '0.2438 0.33 0.2' && /\$0\.2134/.test(await cell('Smith', WIRE).textContent()));
check('the item that’s gone keeps its cost', (await suppliers())[0].costs.some((c) => c.path === 'boxes.device' && c.price === 2.25));
check('a cost far from your price is flagged and never called lowest', /Far from your price/.test(await cell('Smith', RECEPT).textContent()) && !/Lowest/.test(await line(RECEPT).textContent()) && /far apart/.test(await yours(RECEPT)), await line(RECEPT).textContent());
await cell('Smith', WIRE).getByRole('button', { name: /^Use/ }).click();
await page.waitForTimeout(150);
check('…then one click uses the new one, in the open jobs too', (await prices()) === '0.2134 0.33 0.2', await prices());

// ---- taking out ----
await type('Jones', RECEPT, '');
check('an emptied box takes the cost out', !(await suppliers())[1].costs.some((c) => c.path === RECEPT));
await cell('Jones', WIRE).getByRole('button', { name: /^More/ }).click();
await card.getByRole('button', { name: 'Take it out' }).click();
check('…and so does “Take it out”', (await suppliers())[1].costs.length === 0 && /No costs saved yet/.test(await row('Jones').textContent()));
await home.getByRole('button', { name: 'Edit Jones Electric' }).click();
await card.getByLabel('Name').fill('Jones & Sons');
await card.getByRole('button', { name: 'Save' }).click();
check('a supplier can be renamed', (await row('Jones & Sons').count()) === 1 && /Jones & Sons/.test(await table.locator('thead').textContent()));
await home.getByRole('button', { name: 'Remove Smith Supply' }).click();
check('removing asks first, and says how many costs go', /Remove with 3 costs\? Click again/.test(await row('Smith').textContent()) && (await suppliers()).length === 2);
await home.getByRole('button', { name: /Click again/ }).click();
check('a supplier can be removed; your prices stay', (await suppliers()).length === 1 && (await usualOf(WIRE)) === 0.2134 && !/from/.test(await yours(WIRE)), await yours(WIRE));

// ---- from before costs were kept, and damaged rows ----
await page.evaluate((WIRE) => {
  const old = { id: 'a', name: 'Old Supply', columns: { code: 0, name: 1, unit: 2, price: 4 }, header: 'item #|description|uom|list price|your net', links: [{ tool: 'electrical', path: WIRE, code: '1402', per: 492.13 }], file: 'x.xlsx', on: 1 };
  const ago = Date.now() - 200 * 86400000;
  localStorage.setItem('pt:v1:suppliers', JSON.stringify([old, null, { id: 'b', name: 'Bad', columns: {}, links: [], costs: [null, { tool: 'electrical', path: WIRE, price: 'x', per: 0, on: ago }, { tool: 'electrical', path: WIRE, price: 0.25, per: 1, on: ago }] }]));
  localStorage.setItem('pt:v1:supplier-used', '[1');
}, WIRE);
await page.reload({ waitUntil: 'networkidle' });
await openPage();
await home.getByRole('tab', { name: 'Electrical' }).click();
check('a supplier from the last version is still there, with its matches', /No costs saved yet/.test(await row('Old Supply').textContent()));
check('damaged costs are left out, and an old one says so', /1 cost saved/.test(await row('Bad').textContent()) && /6 months old/.test(await line(WIRE).textContent()), await line(WIRE).textContent());
await pick('Old Supply', feb);
await page.getByRole('dialog', { name: 'Price file from Old Supply' }).locator('table[aria-label="Price changes"]').or(page.getByText('Every matched price is the same')).waitFor();
check('its matches still work: a new file goes straight to the prices', true);
await page.keyboard.press('Escape');
await page.waitForTimeout(200);
check('Esc closes the file and saves nothing', (await page.getByRole('dialog').count()) === 0 && !(await suppliers())[0].costs?.length);

// ---- every Cancel leaves things as they were; a full computer says so ----
const before = JSON.stringify(await suppliers());
await home.getByRole('button', { name: 'Edit Old Supply' }).click();
await card.getByLabel('Name').fill('Something else');
await card.getByRole('button', { name: 'Cancel' }).click();
await line(WIRE).getByRole('button', { name: 'More: Old Supply, 14/2 NMD90' }).click();
await card.getByLabel(/They charge/).fill('50');
await card.getByRole('button', { name: 'Cancel' }).click();
await home.getByRole('button', { name: 'Remove Old Supply' }).click();
await home.getByLabel('Find an item').click();
check('Cancel, and clicking away from Remove, change nothing', JSON.stringify(await suppliers()) === before && (await card.count()) === 0 && (await home.getByRole('button', { name: 'Remove Old Supply' }).count()) === 1);
await page.evaluate(() => { const was = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (k === 'pt:v1:suppliers') throw new DOMException('full', 'QuotaExceededError'); return was.call(this, k, v); }; });
await line(WIRE).locator('td').nth(1).locator('input').fill('0.3');
await line(WIRE).locator('td').nth(1).locator('input').press('Enter');
await home.getByRole('alert').waitFor();
check('when the storage is full, it says the cost wasn’t saved', /full, so that wasn’t saved/.test(await home.getByRole('alert').textContent()));
await page.reload({ waitUntil: 'networkidle' });

// ---- many suppliers, a small window ----
await page.evaluate((WIRE) => {
  localStorage.setItem('pt:v1:suppliers', JSON.stringify(Array.from({ length: 9 }, (_, i) => ({ id: `s${i}`, name: `Supplier number ${i + 1} with quite a long name`, columns: { code: -1, name: -1, unit: -1, price: -1 }, header: '', links: [], file: '', on: 0, costs: [{ tool: 'electrical', path: WIRE, price: 0.2 + i / 100, per: 1, on: Date.now() }] }))));
}, WIRE);
await page.setViewportSize({ width: 900, height: 600 });
await page.reload({ waitUntil: 'networkidle' });
await openPage();
await home.getByRole('tab', { name: 'Electrical' }).click();
check('nine suppliers in a small window: only the table scrolls sideways', await page.evaluate(() => { const d = document.querySelector('.suppliers-page'); const t = document.querySelector('.supplier-compare-scroll'); return d.scrollWidth <= d.clientWidth + 1 && t.scrollWidth > t.clientWidth; }));
await table.locator('thead th').last().scrollIntoViewIfNeeded();
check('…and the item stays in sight', (await line(WIRE).locator('th').boundingBox()).x < 60);
await shot('many');
await home.getByRole('button', { name: '← Home' }).click();
check('Home goes back', (await page.locator('.dash-hero').count()) === 1);

console.log(errors.length ? `\n${errors.length} FAILED:\n` + errors.join('\n') : '\nALL PASS');
await browser.close();
process.exit(errors.length ? 1 : 0);
