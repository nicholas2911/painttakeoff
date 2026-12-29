/* Supplier price files, in the app: pick a file, name the supplier, match
 * their items to yours, see old and new prices, accept. The next file goes
 * straight to the prices. Nothing changes before it's accepted, and a job
 * with its own price keeps it.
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
page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
const URL = process.env.PT_URL ?? 'http://localhost:5199/';
await page.goto(URL, { waitUntil: 'networkidle' });
const TOOLS = ['walls', 'flooring', 'gc', 'exterior', 'electrical', 'plumbing', 'concrete', 'hvac'];
/** Two other jobs: one with the usual wire price, one with its own. */
await page.evaluate((TOOLS) => {
  localStorage.clear();
  localStorage.setItem('pt:v1:tools-on', JSON.stringify(TOOLS));
}, TOOLS);
await page.reload({ waitUntil: 'networkidle' });
const ls = (k) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null'), k);
const shot = async (n) => { if (process.env.SUP_SHOTS) { await page.waitForTimeout(300); await page.screenshot({ path: `${process.env.SUP_SHOTS}/supplier-${n}.png` }); } };

await page.getByRole('button', { name: 'Supplier prices' }).click();
const win = page.locator('.supplier-modal');
await win.waitFor();
const pick = async (button, file) => { const [fc] = await Promise.all([page.waitForEvent('filechooser'), win.getByRole('button', { name: button }).click()]); await fc.setFiles(file); };
await pick('Pick a price file…', { name: 'list.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF') });
await win.getByRole('alert').waitFor();
check('a PDF says to ask for Excel or CSV', /PDF.*Excel or CSV/.test(await win.getByRole('alert').textContent()));
await pick('Pick a price file…', jan);
await win.locator('.supplier-preview').waitFor();
const roles = await win.locator('.supplier-preview select').evaluateAll((s) => s.map((x) => x.value));
check('the columns are found, with your net price', roles.join() === 'code,name,unit,,price', roles.join());
check('…and the items counted', /406 items/.test(await win.textContent()));
await shot('columns');
const next = win.getByRole('button', { name: 'Next: match your items' });
check('it needs the supplier’s name', await next.isDisabled());
await win.getByPlaceholder(/supply house/).fill('Smith Supply');
await next.click();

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
const row = (p) => win.locator(`.supplier-match[data-path="${p}"]`);
const wire = row('wires/el-w1/price');
check('14/2 NMD90 is matched to the 150 m roll: 492.13 ft in one, 20 cents a foot', /NMD90 14\/2 WHITE/.test(await wire.textContent()) && /\$0\.2 per ft/.test(await wire.textContent()) && (await wire.getByLabel(/How many in one/).inputValue()) === '492.13', (await wire.textContent()).slice(0, 160));
check('…but doesn’t count until it’s ticked', !(await wire.getByRole('checkbox').isChecked()) && (await win.getByRole('button', { name: 'See the prices' }).isDisabled()));
await wire.getByRole('checkbox').check();
await row('devices/el-r/price').getByRole('checkbox').check();
check('the receptacle was suggested', /RECEPTACLE DUPLEX/.test(await row('devices/el-r/price').textContent()));
// Found by hand.
const box = row('boxes.device');
await box.getByRole('button', { name: /Pick another|Find it/ }).click();
await box.getByPlaceholder(/few words/).fill('box single');
await box.locator('.supplier-find button').first().click();
check('an item picked by hand is ticked', (await box.getByRole('checkbox').isChecked()) && /DEVICE BOX SINGLE/.test(await box.textContent()));
await shot('match');
check('nothing has changed yet', (await ls('pt:v1:usualitems:electrical')) === null && (await ls('pt:v1:electrical-pricebook')) === null, JSON.stringify([await ls('pt:v1:usualitems:electrical'), await ls('pt:v1:electrical-pricebook')]).slice(0, 300));
await win.getByRole('button', { name: /See the prices \(3 matched\)/ }).click();
const table = win.locator('table[aria-label="Price changes"]');
check('three new prices to accept', (await table.locator('tbody tr').count()) === 3 && /none yet/.test(await table.textContent()));
await win.getByRole('button', { name: 'Use these 3 prices' }).click();
await page.waitForTimeout(200);
const usual = await ls('pt:v1:usualitems:electrical');
check('accepted: the wire, the receptacle and the box', usual?.['wires/el-w1/price'] === 0.2 && usual?.['devices/el-r/price'] === 1.89 && (await ls('pt:v1:electrical-pricebook'))?.boxes.device === 2.25 && (await ls('pt:v1:mine:electrical'))?.includes('boxes.device'), JSON.stringify(usual));

// Two jobs: one bought at the usual price, one with a price of its own.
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
await page.getByRole('button', { name: 'Supplier prices' }).click();
check('the supplier is remembered', /Smith Supply/.test(await win.textContent()) && /3 items matched/.test(await win.textContent()), (await win.locator('.supplier-row').textContent()));
await shot('list');
await pick('New price file…', feb);
await table.waitFor();
check('the next file goes straight to old and new', /\$0\.2\b/.test(await table.textContent()) && /\$0\.2134/.test(await table.textContent()) && /\+6\.7%/.test(await table.textContent()), await table.textContent());
check('a price ten times higher is flagged and not ticked', (await table.locator('.supplier-odd input:checked').count()) === 0 && (await table.locator('.supplier-odd').count()) === 1);
check('an item that’s gone from the file is named', /Not in this file.*Single box/.test(await win.textContent()));
await shot('review');
await win.getByRole('button', { name: 'Use this price' }).click();
await page.waitForTimeout(200);
const price = async (id) => (await ls(`pt:v1:electrical:${id}`)).wires[0].price;
check('the job at the usual price follows; the special one and the sent one don’t', (await price('usual')) === 0.2134 && (await price('special')) === 0.33 && (await price('sent')) === 0.2, `${await price('usual')} ${await price('special')} ${await price('sent')}`);
check('the unticked price stayed', (await ls('pt:v1:usualitems:electrical'))['devices/el-r/price'] === 1.89);
await win.getByRole('button', { name: 'Remove' }).click();
await win.getByRole('button', { name: 'Remove? Click again' }).click();
check('a supplier can be forgotten; the prices stay', (await ls('pt:v1:suppliers')).length === 0 && (await ls('pt:v1:usualitems:electrical'))['wires/el-w1/price'] === 0.2134);
await page.keyboard.press('Escape');
await page.waitForTimeout(200);
check('Esc closes it', (await win.count()) === 0);

console.log(errors.length ? `\n${errors.length} FAILED:\n` + errors.join('\n') : '\nALL PASS');
await browser.close();
process.exit(errors.length ? 1 : 0);
