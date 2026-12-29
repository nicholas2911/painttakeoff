/* Adding, swapping and taking out PDFs, and moving between projects.
 * Usage: node plans-app.mjs [--url=] */
import { chromium } from './browser.mjs';
import { chromePath } from './chrome.mjs';
import { sheetPdf } from './sheet-pdf.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const URL_ = process.argv.find((a) => a.startsWith('--url='))?.slice(6) ?? 'http://localhost:5199/';
const fails = [];
const check = (n, ok, d = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d !== '' ? `  (${d})` : ''}`); if (!ok) fails.push(n); };
const RED = [1, 0, 0], GREEN = [0, 1, 0], BLUE = [0, 0, 1], PINK = [1, 0, 1], CYAN = [0, 1, 1], YEL = [1, 1, 0];
const file = (name, sheets, id) => ({ name, mimeType: 'application/pdf', buffer: sheetPdf(sheets, id) });
const ARCH = file('Arch.pdf', [{ no: 'A1', color: RED }, { no: 'A2', color: GREEN }, { no: 'A3', color: BLUE }], 'a1');
const ELEC = file('Elec.pdf', [{ no: 'E1', color: PINK }, { no: 'E2', color: CYAN }], 'e1');
const REV = file('Arch rev 2.pdf', [{ no: 'A1', color: YEL }, { no: 'A1.5', color: PINK }, { no: 'A2', color: BLUE, size: [1191, 842] }], 'a1');

const browser = await chromium.launch({ executablePath: chromePath() });
const errs = [];
async function fresh() {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  const p = await ctx.newPage();
  p.setDefaultTimeout(12000);
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(URL_, { waitUntil: 'networkidle' });
  return p;
}
const projects = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('pt:v1:projects') ?? '[]'));
const rows = (p, fp, n) => p.evaluate(([fp, n]) => JSON.parse(localStorage.getItem(`pt:v1:measure:${fp}:${n}`) ?? '[]').length, [fp, n]);
const keysInDb = (p) => p.evaluate(() => new Promise((r) => { const q = indexedDB.open('painttakeoff', 1); q.onsuccess = () => { const k = q.result.transaction('pdfs').objectStore('pdfs').getAllKeys(); k.onsuccess = () => { q.result.close(); r(k.result); }; }; }));
/** The colour the sheet is showing (a corner with nothing drawn on it). */
const colour = (p) => p.evaluate(() => { const c = document.querySelector('.pdf-canvas'); if (!c?.width) return ''; const d = c.getContext('2d').getImageData(Math.round(c.width * 0.05), Math.round(c.height * 0.4), 1, 1).data; return [d[0], d[1], d[2]].map((v) => Math.round(v / 255)).join(); });
const shows = async (p, want, name) => { const ok = await p.waitForFunction((w) => { const c = document.querySelector('.pdf-canvas'); if (!c?.width) return false; const d = c.getContext('2d').getImageData(Math.round(c.width * 0.05), Math.round(c.height * 0.4), 1, 1).data; return [d[0], d[1], d[2]].map((v) => Math.round(v / 255)).join() === w; }, want.join(), { timeout: 6000 }).then(() => true, () => false); check(name, ok, ok ? '' : `shows ${await colour(p)}, want ${want}`); };
const pick = async (p, button, files) => { const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.getByRole('button', { name: button }).first().click()]); await fc.setFiles(files); await p.waitForTimeout(150); };
const go = (p) => p.locator('.picker-footer .go-button').click();
const drop = async (p, files) => { const dt = await p.evaluateHandle((fs_) => { const d = new DataTransfer(); for (const f of fs_) d.items.add(new File([Uint8Array.from(atob(f.b64), (c) => c.charCodeAt(0))], f.name, { type: 'application/pdf' })); return d; }, files.map((f) => ({ name: f.name, b64: f.buffer.toString('base64') }))); await p.dispatchEvent('body', 'drop', { dataTransfer: dt }); };
const page_ = (p) => p.locator('.page-label').textContent();
const goTo = async (p, n) => { await p.fill('.page-input', String(n)); await p.keyboard.press('Enter'); };
async function make(p, files, name) {
  await p.locator('.big-open-button').click();
  await pick(p, 'Pick the plan (PDF or photo)', files);
  if (name) await p.fill('.np-input.big', name);
  await p.getByRole('button', { name: 'Create project' }).click();
  await go(p);
  await p.locator('.toolbar').waitFor();
}
async function wall(p, x = 0) {
  const b = await p.locator('.viewer').boundingBox();
  await p.keyboard.press('m');
  await p.mouse.click(b.x + b.width * 0.4 + x, b.y + b.height * 0.5);
  await p.mouse.click(b.x + b.width * 0.55 + x, b.y + b.height * 0.5);
  await p.keyboard.press('Enter');
  await p.waitForTimeout(200);
}
const setScale = async (p) => { await p.selectOption('.preset-select', '1:100'); await p.waitForTimeout(300); await p.keyboard.press('Escape'); const no = p.getByRole('button', { name: 'No thanks' }); if (await no.count()) await no.click().catch(() => {}); };

// ---------- new project: name, several files, sheet numbers ----------
async function starting() {
  const p = await fresh();
  await p.locator('.big-open-button').click();
  check('an empty New project says what is missing', (await p.locator('.np-needs').textContent()).includes('Pick the plan to go on'));
  await pick(p, 'Pick the plan (PDF or photo)', [ARCH]);
  check('picking the PDF names the project', (await p.inputValue('.np-input.big')) === 'Arch');
  await pick(p, 'Add another file', [ELEC]);
  check('a second PDF joins the first', (await p.locator('.np-file-row').count()) === 2 && (await p.inputValue('.np-input.big')) === 'Arch');
  await p.getByRole('button', { name: 'Take out Arch.pdf' }).click();
  check('taking the first out renames it', (await p.inputValue('.np-input.big')) === 'Elec');
  await p.fill('.np-input.big', 'Smith House');
  await pick(p, 'Add another file', [ARCH]);
  check('a typed name is left alone', (await p.inputValue('.np-input.big')) === 'Smith House');
  await p.getByRole('button', { name: 'Create project' }).click();
  await p.locator('.picker-group').nth(1).waitFor();
  check('pages are listed under each PDF', (await p.locator('.picker-group strong').allTextContents()).join() === 'Elec.pdf,Arch.pdf' && (await p.locator('.picker-card').count()) === 5);
  await p.getByText('Page 4 · A2').waitFor({ timeout: 5000 }).then(() => check('sheet numbers are read off the plan', true), () => check('sheet numbers are read off the plan', false));
  await p.getByRole('button', { name: 'Select none' }).click();
  await p.locator('.picker-card').nth(1).click();
  await p.locator('.picker-card').nth(3).click({ modifiers: ['Shift'] });
  check('Shift-click picks the run between', (await p.locator('.picker-card.selected').count()) === 3);
  await go(p);
  await shows(p, CYAN, 'it opens on the first page picked');
  await p.keyboard.press('ArrowRight');
  await shows(p, RED, 'the next page comes from the other PDF');
  await p.keyboard.press('g');
  await p.locator('.jump-input').fill('a2');
  await p.waitForFunction(() => document.querySelectorAll('.jump-row').length === 1, null, { timeout: 5000 }).catch(() => {});
  await p.keyboard.press('Enter');
  await shows(p, GREEN, 'Go to sheet finds A2 by its number');
  // cancel lets go of it all
  await p.getByRole('button', { name: 'Home', exact: true }).click();
  await p.locator('.big-open-button').click();
  await pick(p, 'Pick the plan (PDF or photo)', [ARCH]);
  await p.getByRole('button', { name: 'Create project' }).click();
  await p.locator('.picker-modal').getByRole('button', { name: 'Cancel' }).click();
  await p.locator('.big-open-button').click();
  check('a cancelled project leaves nothing behind', (await p.locator('.np-file-row').count()) === 0 && (await projects(p)).length === 1 && (await keysInDb(p)).filter((k) => !k.startsWith('thumb')).length === 2);
  await p.context().close();
}

// ---------- add, swap, take out ----------
async function changing() {
  const p = await fresh();
  await make(p, [ARCH]);
  await shows(p, RED, 'one PDF opens');
  await setScale(p);
  await wall(p);
  await p.keyboard.press('ArrowRight');
  await shows(p, GREEN, 'page 2');
  await setScale(p);
  await wall(p);
  await wall(p, 60);
  const was = (await projects(p))[0];
  check('measured on two pages', (await rows(p, was.fingerprint, 1)) === 1 && (await rows(p, was.fingerprint, 2)) === 2);

  // add
  await p.getByRole('button', { name: 'Plans', exact: true }).click();
  check('Plans lists the PDF', (await p.locator('.plans-row').textContent()).includes('Arch.pdf') && (await p.locator('.plans-row').textContent()).includes('3 measured'));
  await pick(p, 'Add PDFs', [ELEC]);
  await p.locator('.picker-modal').waitFor();
  check('only the new pages are offered', (await p.locator('.picker-card').count()) === 2);
  await go(p);
  await shows(p, PINK, 'it goes to the added PDF');
  check('…five pages now', (await page_(p)).includes('of 5'));
  let now = (await projects(p))[0];
  check('the measurements came along', now.fingerprint !== was.fingerprint && (await rows(p, now.fingerprint, 1)) === 1 && (await rows(p, now.fingerprint, 2)) === 2 && (await rows(p, was.fingerprint, 1)) === 0);
  await setScale(p);
  await wall(p);
  check('measuring on the added PDF saves', (await rows(p, now.fingerprint, 4)) === 1);

  // swap in a revised set: A1, a new A1.5, A2 at another size; no A3
  await drop(p, [REV]);
  await p.locator('.modal', { hasText: 'What should happen' }).waitFor();
  await p.selectOption('[aria-label="Newer version of"]', { label: 'Arch.pdf' });
  await p.getByRole('button', { name: 'It’s a newer version' }).click();
  const say = await p.locator('.swap-points').textContent();
  check('it says what lines up', say.includes('2 sheets line up by sheet number') && say.includes('3 measurements stay') && say.includes('1 new sheet') && say.includes('1 sheet isn’t') && say.includes('set the scale again on: Page 2'), say);
  await p.getByRole('button', { name: 'Swap it in' }).click();
  await p.locator('.swap-points').waitFor({ state: 'detached' });
  check('six pages: new ones in their place, A3 kept', (await page_(p)).includes('of 6'));
  await goTo(p, 1); await shows(p, YEL, 'A1 is the new version');
  check('…with its measurement', (await p.locator('.toolbar').textContent()).includes('Measurements (1)'));
  await goTo(p, 2); await shows(p, PINK, 'the new sheet A1.5 sits between');
  await goTo(p, 3); await shows(p, BLUE, 'A2 is the new version');
  check('…with its two', (await p.locator('.toolbar').textContent()).includes('Measurements (2)'));
  await p.keyboard.press('Control+z');
  await p.waitForTimeout(200);
  check('Ctrl+Z still works after a swap', (await p.locator('.toolbar').textContent()).includes('Measurements (1)'));
  await p.keyboard.press('Control+y');

  // everything again after a restart
  await p.reload({ waitUntil: 'networkidle' });
  await p.locator('.dash-card').first().click();
  await shows(p, YEL, 'it reopens the same');
  await goTo(p, 5); await shows(p, PINK, 'the added PDF is still there');
  now = (await projects(p))[0];
  check('swapped-out PDF keeps only its A3', now.files.length === 3 && now.numPages === 6);

  // take out
  await p.getByRole('button', { name: 'Plans', exact: true }).click();
  await p.getByRole('button', { name: 'Take out Elec.pdf' }).click();
  check('it says what goes with it', (await p.locator('.plans-sure').textContent()).includes('the 1 thing measured on it'));
  await p.getByRole('button', { name: 'Take it out' }).click();
  await p.locator('.plans-list').waitFor({ state: 'detached' });
  await p.waitForFunction(() => document.querySelector('.page-label')?.textContent.includes('of 4'));
  now = (await projects(p))[0];
  check('its pages, measurements and file are gone', (await rows(p, now.fingerprint, 4)) === 0 && (await keysInDb(p)).filter((k) => !k.startsWith('thumb')).length === 2);
  check('the others are untouched', (await rows(p, now.fingerprint, 1)) === 1 && (await rows(p, now.fingerprint, 2)) === 2);
  await p.getByRole('button', { name: 'Plans', exact: true }).click();
  await pick(p, 'Add PDFs', [ELEC]);
  await go(p);
  await shows(p, PINK, 'the same PDF can come back');
  check('…with nothing measured', (await p.locator('.toolbar').textContent()).includes('Measurements (0)'));

  // backup with several PDFs, opened on a clean computer
  await p.getByRole('button', { name: 'Home', exact: true }).click();
  const [dl] = await Promise.all([p.waitForEvent('download'), (async () => { await p.locator('.dash-menu').first().click(); await p.getByRole('button', { name: 'Back up' }).click(); })()]);
  const bk = path.join(os.tmpdir(), `pt-plans-${process.pid}.ptproj`);
  await dl.saveAs(bk);
  const saved = JSON.parse(fs.readFileSync(bk, 'utf8'));
  check('a backup with several PDFs is marked for newer apps', saved.version === 2 && saved.more.length === 2);
  const q = await fresh();
  await q.setInputFiles('input[data-testid=import-input]', bk);
  await q.locator('.dash-card').waitFor();
  check('the card has its picture', await q.locator('img.dash-thumb').waitFor({ timeout: 4000 }).then(() => true, () => false));
  await q.locator('.dash-card').click();
  await shows(q, YEL, 'the backup opens elsewhere');
  await goTo(q, 5); await shows(q, PINK, '…with its other PDFs');
  fs.rmSync(bk, { force: true });
  await q.getByRole('button', { name: 'Home', exact: true }).click();
  await q.locator('.dash-delete').click();
  await q.getByRole('button', { name: 'Delete project' }).click();
  await q.waitForTimeout(500);
  const left = await keysInDb(q);
  check('deleting it removes every PDF', left.length === 0, left.join());
  await q.context().close();
  await p.context().close();
}

// ---------- two projects ----------
async function several() {
  const p = await fresh();
  await make(p, [ARCH], 'First');
  await setScale(p);
  await wall(p);
  await p.keyboard.press('Control+z'); // now there is something to redo
  await p.waitForTimeout(150);
  await p.getByRole('button', { name: 'Home', exact: true }).click();
  await p.locator('.big-open-button').click();
  await pick(p, 'Pick the plan (PDF or photo)', [ARCH]);
  await p.fill('.np-input.big', 'Second');
  await p.getByRole('button', { name: 'Create project' }).click();
  check('the same PDF again: it says so', (await p.locator('.picker-notice').textContent()).includes('First'));
  await go(p);
  await p.locator('.toolbar').waitFor();
  check('…and starts fresh, with no scale', (await p.locator('.toolbar').textContent()).includes('Measurements (0)') && new Set((await projects(p)).map((x) => x.fingerprint)).size === 2);
  await shows(p, RED, 'the second project is up');
  await p.keyboard.press('Control+y');
  await p.waitForTimeout(300);
  check('Ctrl+Y doesn’t bring in the other project’s work', (await p.locator('.toolbar').textContent()).includes('Measurements (0)'));
  await p.keyboard.press('Control+o');
  await p.locator('.jump-row').waitFor();
  check('Ctrl+O offers the other project', (await p.locator('.jump-row').textContent()).includes('First'));
  await p.keyboard.press('Enter');
  await p.waitForFunction(() => document.querySelector('.filename')?.textContent.includes('First'));
  check('…and Enter opens it', true);
  await p.locator('.filename').click();
  await p.locator('.jump-row', { hasText: 'Second' }).click();
  await p.waitForFunction(() => document.querySelector('.filename')?.textContent.includes('Second'));
  await p.getByRole('button', { name: 'Home', exact: true }).click();
  check('the last one opened comes first on Home', (await p.locator('.dash-card-name').allTextContents()).join() === 'Second,First');
  await p.locator('.dash-card').first().dblclick();
  await shows(p, RED, 'a double-click opens it once');
  await p.context().close();
}

// ---------- when a save fails ----------
async function failing() {
  const p = await fresh();
  await make(p, [ARCH]);
  await setScale(p);
  await wall(p);
  const before = await p.evaluate(() => JSON.stringify(Object.entries(localStorage).filter(([k]) => /projects$|measure:|scale/.test(k)).sort()));
  await p.evaluate(() => { const put = IDBObjectStore.prototype.put; window.__put = put; IDBObjectStore.prototype.put = function (v, k) { if (String(k).includes(':') && !String(k).startsWith('thumb')) throw new DOMException('full', 'QuotaExceededError'); return put.call(this, v, k); }; });
  await p.getByRole('button', { name: 'Plans', exact: true }).click();
  await pick(p, 'Add PDFs', [ELEC]);
  await go(p);
  await p.getByText('There isn’t enough room to save that').waitFor();
  const same = async () => before === (await p.evaluate(() => JSON.stringify(Object.entries(localStorage).filter(([k]) => /projects$|measure:|scale/.test(k)).sort())));
  check('no room for the PDF: it says so and nothing changes', await same());
  await p.locator('.picker-modal').getByRole('button', { name: 'Cancel' }).click();
  await p.evaluate(() => { IDBObjectStore.prototype.put = window.__put; const set = Storage.prototype.setItem; window.__set = set; Storage.prototype.setItem = function (k, v) { if (k === 'pt:v1:projects') throw new DOMException('full', 'QuotaExceededError'); return set.call(this, k, v); }; });
  await p.getByRole('button', { name: 'Plans', exact: true }).click();
  await pick(p, 'Add PDFs', [ELEC]);
  await go(p);
  await p.waitForTimeout(600);
  check('no room for the list: the same', (await same()) && (await keysInDb(p)).filter((k) => !k.startsWith('thumb')).length === 1);
  await p.evaluate(() => { Storage.prototype.setItem = window.__set; });
  await go(p);
  await shows(p, PINK, 'with room, trying again works');
  await drop(p, [{ name: 'broken.pdf', buffer: Buffer.from('%PDF-1.4 nope') }]);
  await p.getByRole('button', { name: /^Add to/ }).click();
  await p.getByText('That file is damaged').waitFor();
  check('a damaged PDF is refused, the project stays open', (await page_(p)).includes('of 5'));
  await p.context().close();
}

// ---------- a slow page never shows the wrong sheet ----------
async function racing() {
  const p = await fresh();
  await make(p, [ARCH]);
  await shows(p, RED, 'ready');
  for (let i = 0; i < 12; i++) await p.keyboard.press(i % 3 === 2 ? 'ArrowLeft' : 'ArrowRight');
  await shows(p, GREEN, 'fast flipping ends on the right sheet');
  await goTo(p, 1);
  await goTo(p, 2);
  await shows(p, GREEN, 'straight there and on');
  // older projects: the picture moves out of the project list
  await p.getByRole('button', { name: 'Home', exact: true }).click();
  await p.evaluate(() => { const l = JSON.parse(localStorage.getItem('pt:v1:projects')); l[0].thumbDataUrl = 'data:image/gif;base64,R0lGODlhAQABAAAAACw='; delete l[0].files; delete l[0].nextPage; localStorage.setItem('pt:v1:projects', JSON.stringify(l)); });
  await p.reload({ waitUntil: 'networkidle' });
  await p.waitForFunction(() => !JSON.parse(localStorage.getItem('pt:v1:projects'))[0].thumbDataUrl, null, { timeout: 5000 }).catch(() => {});
  check('an older project’s picture is moved, and still shows', !(await projects(p))[0].thumbDataUrl && (await p.locator('img.dash-thumb').getAttribute('src'))?.startsWith('data:image/gif'));
  await p.locator('.dash-card').click();
  await shows(p, RED, '…and it opens');
  await p.context().close();
}

const only = process.argv.find((a) => a.startsWith('--only='))?.slice(7);
const parts = { starting, changing, several, failing, racing };
await Promise.all(Object.entries(parts).filter(([n]) => !only || n === only).map(([n, f]) => f().catch((e) => check(`${n} ran to the end`, false, String(e.message).split('\n').slice(0, 3).join(' ')))));
check('no page errors', !errs.length, errs.join(' | '));
await browser.close();
console.log(fails.length ? `\n${fails.length} FAILED:\n${fails.join('\n')}` : '\nALL PASS');
process.exit(fails.length ? 1 : 0);
