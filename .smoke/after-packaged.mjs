/* The installed app: the pages for after the bid save as PDF and Excel under
 * their own names, a job copies, the second sheet opens, and all of it is
 * still there after a restart. Saves into its own folder, not Downloads (and
 * answers the “where to save” window, which would wait for a person).
 *   node after-packaged.mjs APP.exe EMPTY_DATA_DIR */
import fs from 'node:fs';
import path from 'node:path';
import { _electron as electron } from 'playwright-core';
import { checker, line, openSample, trade } from './fresh.mjs';
const { getDocument } = await import('../app/node_modules/pdfjs-dist/legacy/build/pdf.mjs');
const [exe, dir] = process.argv.slice(2);
const { check, done } = checker();
const out = path.resolve(dir, 'saved');
fs.mkdirSync(out, { recursive: true });
const errors = [];
async function start() {
  const app = await electron.launch({ executablePath: exe, args: [`--user-data-dir=${path.resolve(dir, 'data')}`] });
  await app.evaluate(({ app: a, session }, to) => { a.setPath('downloads', to); session.defaultSession.on('will-download', (_e, item) => item.setSavePath(`${to}/${item.getFilename()}`)); }, out);
  // The “where to save” window for PDFs, answered here: `pick` is a folder, or null to cancel.
  await app.evaluate(({ dialog }, to) => { globalThis.pick = to; globalThis.offered = []; dialog.showSaveDialog = async (_w, o) => { globalThis.offered.push(o.defaultPath); return globalThis.pick ? { canceled: false, filePath: `${globalThis.pick}/${o.defaultPath.split(/[\\/]/).pop()}` } : { canceled: true, filePath: '' }; }; }, out);
  const page = await app.firstWindow();
  page.setDefaultTimeout(12000);
  page.on('pageerror', (e) => errors.push(e.message));
  await page.waitForSelector('.app');
  return { app, page };
}
const until = async (f) => { for (let i = 0; i < 50; i++) { if (f()) return true; await new Promise((r) => setTimeout(r, 200)); } return false; };
const has = (re) => fs.readdirSync(out).find((f) => re.test(f));
const read = async (f) => {
  const doc = await getDocument({ data: new Uint8Array(fs.readFileSync(path.join(out, f))), verbosity: 0 }).promise;
  let t = '';
  for (let n = 1; n <= doc.numPages; n++) t += (await (await doc.getPage(n)).getTextContent()).items.map((i) => i.str).join(' ');
  return t.replace(/\s+/g, ' ');
};
const fill = async (box, v) => { await box.fill(String(v)); await box.blur(); };

let { app, page } = await start();
const rows = { ...JSON.parse(fs.readFileSync('accepted-prices.json', 'utf8')), 'pt:v1:tools-on': '["walls"]' };
await page.evaluate((r) => { for (const [k, v] of Object.entries(r)) localStorage.setItem(k, v); }, rows);
await page.reload();
await page.waitForSelector('.app');
await openSample(page);
await trade(page, 'Walls & Ceilings').catch(() => {});
await line(page, [9, 10], [9, 21], [24, 21]);
await page.keyboard.press('b');
await page.getByRole('region', { name: 'Second sheet' }).waitFor();
await page.waitForTimeout(800);
check('B: the clean copy is beside the plan', (await page.locator('.viewer').count()) === 2);
await page.keyboard.press('b');
await page.keyboard.press('q');
const est = page.locator('[aria-label="Walls & Ceilings estimate"]');
const more = async (item) => { await est.getByRole('button', { name: 'More ▾' }).click(); await est.locator('.more-papers .fit-menu button', { hasText: item }).click(); };
const pdf = async (win, re, words, what) => {
  const was = new Set(fs.readdirSync(out));
  await win.getByRole('button', { name: 'Save as PDF' }).click();
  await until(() => fs.readdirSync(out).some((f) => !was.has(f)));
  await page.waitForTimeout(300);
  const f = fs.readdirSync(out).find((x) => !was.has(x)) ?? '';
  const text = f ? await read(f) : '';
  check(`${what}: a PDF with its own name and its own words`, re.test(f) && words.every((w) => text.includes(w)), `${f}: ${text.slice(0, 300)}`);
};
await more('Order list');
const list = page.locator('[aria-label="Walls & Ceilings order list"]');
await list.getByLabel('Supplier', { exact: true }).fill('Example Drywall Supply');
await pdf(list, /order.*\.pdf$/i, ['Example Drywall Supply'], 'order list');
await page.keyboard.press('Escape');
await more('Change orders');
await page.getByRole('button', { name: '+ New change order' }).click();
const one = page.locator('[aria-label="Change order 1"]');
await one.getByLabel('Work 1').fill('Frame a closet');
await fill(one.getByLabel('Price 1'), 1200);
await pdf(one, /change.*\.pdf$/i, ['Frame a closet', '1,200.00'], 'change order');
await page.keyboard.press('Escape');
await page.keyboard.press('Escape');
await more('Real cost');
const real = page.locator('[aria-label="Walls & Ceilings real cost"]');
await fill(real.getByLabel('Real cost of Materials'), 543.21);
await fill(real.getByLabel('Hours worked'), 9);
await pdf(real, /cost.*\.pdf$/i, ['543.21', 'My copy'], 'real cost');
// ---- the user picks where ----
const pickFolder = (to) => app.evaluate((_, x) => { globalThis.pick = x; globalThis.offered = []; }, to);
const offered = () => app.evaluate(() => globalThis.offered);
const other = path.join(out, 'My jobs');
fs.mkdirSync(other);
await pickFolder(other);
await real.getByRole('button', { name: 'Save as PDF' }).click();
check('a folder of my own: it goes there', await until(() => fs.readdirSync(other).length === 1));
await page.locator('.toast', { hasText: 'My jobs' }).waitFor();
await pickFolder(null);
await page.waitForTimeout(4500); // the last message goes away
const had = fs.readdirSync(other).length + fs.readdirSync(out).length;
await real.getByRole('button', { name: 'Save as PDF' }).click();
await page.waitForTimeout(1200);
check('the next one starts in the same folder', (await offered()).length === 1 && (await offered())[0].startsWith(other), String(await offered()));
check('cancel: nothing saved, and nothing said about it', fs.readdirSync(other).length + fs.readdirSync(out).length === had && !/saved to|Couldn/.test((await page.locator('.toast').allTextContents()).join()), (await page.locator('.toast').allTextContents()).join());
await pickFolder(path.join(out, 'not there'));
await real.getByRole('button', { name: 'Save as PDF' }).click();
await page.locator('.toast', { hasText: 'Couldn’t save the PDF' }).waitFor();
check('a place it can’t write to: it says so', true);
await pickFolder(out);
await real.getByRole('button', { name: 'Excel' }).click();
check('…and an Excel file', await until(() => has(/cost.*\.xlsx$/i)), fs.readdirSync(out).join());
// ---- an invoice, cancelled and then saved ----
await page.keyboard.press('Escape');
await est.getByRole('button', { name: 'Create invoice' }).click();
await page.locator('.inv-totals').waitFor();
const used = () => page.evaluate(() => JSON.stringify(Object.entries(localStorage).filter(([k]) => /invoice-?(no|number|counter|seq)|business/i.test(k)).sort()));
const before = await used();
await pickFolder(null);
await page.getByRole('button', { name: 'Save as PDF' }).click();
await page.waitForTimeout(1000);
const no = async () => (await page.locator('.invoice-doc').innerText()) + (await page.locator('.invoice-doc input').evaluateAll((x) => x.map((i) => i.value).join(' ')));
check('cancel an invoice: no file, and it keeps its number', !has(/-invoice-/i) && (await used()) === before && /INV-0001/.test(await no()));
await pickFolder(out);
await page.getByRole('button', { name: 'Save as PDF' }).click();
check('…then save it: the same number', (await until(() => has(/-invoice-INV-0001\.pdf$/i))) && (await used()) === before, fs.readdirSync(out).join());
await page.waitForTimeout(1500); // written to disk
await app.close();

({ app, page } = await start());
await page.locator('.dash-card').first().click({ button: 'right' });
await page.getByRole('button', { name: 'Copy this job' }).click();
await page.locator('.dash-card', { hasText: '(copy)' }).waitFor();
check('after a restart: the job copies', (await page.locator('.dash-card').count()) === 2);
await page.locator('.dash-bids').click();
const table = page.locator('table[aria-label="What they really cost"]');
await table.waitFor();
check('…its real cost is still there, once', (await table.locator('tbody tr').count()) === 1);
await app.close();
check('no errors', !errors.length, errors.join(' | '));
done();
