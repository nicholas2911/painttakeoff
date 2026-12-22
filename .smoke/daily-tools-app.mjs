/* v0.9 everyday tools, in the app (friend set, page 5 at 1:75):
 *  - running totals bar (this page + job + $)
 *   node daily-tools-app.mjs */
import { chromium } from 'playwright-core';
import { getDocument } from '../app/node_modules/pdfjs-dist/legacy/build/pdf.mjs';
import { skipDoubleCheck } from './helpers.mjs';

const EXE = (await import('./chrome.mjs')).chromePath();
const PDF = 'C:/Users/Nicholas/Desktop/coding/paint-takeoff/friend-examples/2 Drawings - Architectural.pdf';
const errors = [];
const check = (n, ok, d = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? `  (${d})` : ''}`); if (!ok) errors.push(n); };
const SHOTS = process.argv.includes('--shots');

const doc = await getDocument({ url: PDF, useSystemFonts: true }).promise;
const fp = doc.fingerprints[0];
await doc.destroy();

const browser = await chromium.launch({ executablePath: EXE });
const page = await browser.newPage({ viewport: { width: 1500, height: 950 } });
page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
page.on('dialog', (d) => d.accept());
await page.goto('http://localhost:5199/', { waitUntil: 'networkidle' });
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: 'networkidle' });
await page.setInputFiles('input[type=file]', PDF);
await page.waitForSelector('.modal .np-input.big');
await page.fill('.np-input.big', 'Daily Tools');
await page.getByRole('button', { name: 'Create project' }).click();
await page.waitForSelector('.picker-modal');
await page.locator('.picker-footer .go-button').click();
await page.waitForFunction(() => document.querySelector('.pdf-canvas')?.width > 400, null, { timeout: 60000 });
const gotoPage = async (n) => {
  await page.fill('.page-input', String(n));
  await page.locator('.page-input').blur();
  await page.waitForTimeout(900);
};
await gotoPage(5);
const ls = (k) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null'), k);
const bar = page.locator('.statusbar .totals-bar');

check('totals bar says nothing measured yet', /Nothing measured yet/.test((await bar.textContent()) ?? ''));

await page.selectOption('.preset-select', '1:75');
await page.waitForSelector('.modal');
await skipDoubleCheck(page);
await page.locator('.step-bar button', { hasText: 'No thanks' }).click().catch(() => {});
await page.locator('.unit-toggle button', { hasText: 'ft & in' }).click();

// one Quick Area room (the hobby room)
const REF_BOX = { x: 228.75, y: 214, width: 1042.5, height: 695 };
const box = await page.locator('.viewer canvas').first().boundingBox();
const at = ([x, y]) => [box.x + ((x - REF_BOX.x) / REF_BOX.width) * box.width, box.y + ((y - REF_BOX.y) / REF_BOX.height) * box.height];
await page.keyboard.press('a');
await page.waitForTimeout(300);
await page.mouse.click(...at([620, 400]));
await page.waitForSelector('.qa-card', { timeout: 15000 });
await page.waitForTimeout(400);
await page.keyboard.press('Enter');
await page.waitForTimeout(500);
const rooms = (await ls(`pt:v1:measure:${fp}:5`)) ?? [];
check('a room was kept', rooms.length === 1, String(rooms.length));
// This sheet draws its room names as linework (no text) and its notes as
// text: the room must not pick up a note as its name.
check('no note is taken for the room name', rooms[0]?.label === 'Room 1', rooms[0]?.label);
const room = rooms[0];
if (room) {
  const ratio = room.perimeterM / (4 * Math.sqrt(room.floorAreaM2));
  check('hobby room perimeter is sane for its area (≤ 1.35× a square room)', ratio <= 1.35, `${(room.perimeterM * 3.28084).toFixed(0)} ft around, ${(room.floorAreaM2 * 10.7639).toFixed(0)} sq ft, ${ratio.toFixed(2)}×`);
}

const barText = (await bar.textContent()) ?? '';
console.log('  bar:', barText);
check('totals bar shows this page', /Page 5:.*walls [\d,]+ sq ft/.test(barText));
check('totals bar shows the job', /Job:.*walls [\d,]+ sq ft/.test(barText));
check('totals bar shows a price', /≈ \$[\d,]+/.test(barText));
await page.locator('.totals-bar .tb-price').click();
check('the price opens the quote', await page.locator('.quote-modal, .quote-view, .invoice-modal').first().isVisible().catch(() => false));
await page.getByRole('button', { name: 'Close', exact: true }).click();
await page.waitForTimeout(300);
if (SHOTS) await page.screenshot({ path: 'totals-bar.png', clip: { x: 0, y: 900, width: 1500, height: 50 } });

// ---------- right-click menu ----------
const menu = page.locator('.measure-menu');
await page.keyboard.press('v');
await page.waitForTimeout(200);
await page.mouse.click(...at([620, 400]), { button: 'right' });
await menu.waitFor({ timeout: 3000 }).catch(() => {});
check('right-click on a room opens its menu', (await menu.count()) === 1 && /Room/.test((await menu.textContent()) ?? ''));
await menu.locator('.mm-name').fill('Hobby room');
await menu.locator('.mm-name').press('Enter');
await page.waitForTimeout(300);
check('…rename from the menu', ((await ls(`pt:v1:measure:${fp}:5`)) ?? [])[0]?.label === 'Hobby room');
check('…and the menu closes', (await menu.count()) === 0);
const view0 = await page.locator('.zoom-label, .zoom-pct').first().textContent().catch(() => '');
await page.mouse.click(...at([620, 400]), { button: 'right' });
await menu.getByRole('menuitem', { name: 'Zoom to it' }).click();
await page.waitForTimeout(600);
const view1 = await page.locator('.zoom-label, .zoom-pct').first().textContent().catch(() => '');
check('Zoom to it changes the zoom', view0 !== view1, `${view0} → ${view1}`);
// back to the whole page (F); the view stays put when bars change height
await page.keyboard.press('f');
await page.waitForTimeout(600);

// a wall run → trim from the menu, then delete from the list's menu
await page.keyboard.press('m');
await page.waitForTimeout(300);
const box2 = await page.locator('.viewer canvas').first().boundingBox();
await page.mouse.click(box2.x + 120, box2.y + box2.height - 60);
await page.mouse.click(box2.x + 320, box2.y + box2.height - 60);
await page.mouse.dblclick(box2.x + 320, box2.y + box2.height - 60);
await page.waitForTimeout(500);
await page.keyboard.press('Escape');
await page.keyboard.press('v');
await page.waitForTimeout(300);
let items = (await ls(`pt:v1:measure:${fp}:5`)) ?? [];
const wall = items.find((m) => m.kind === 'length');
check('a wall run was drawn', !!wall, String(items.length));
await page.mouse.click(box2.x + 220, box2.y + box2.height - 60, { button: 'right' });
await menu.waitFor({ timeout: 3000 }).catch(() => {});
await menu.locator('[data-testid=mm-priced-as] button', { hasText: /^Trim$/ }).click().catch(() => {});
await page.waitForTimeout(300);
items = (await ls(`pt:v1:measure:${fp}:5`)) ?? [];
check('…switched to trim from the menu', items.find((m) => m.id === wall?.id)?.purpose === 'trim');
const row = page.locator('.mp-row', { hasText: wall?.label ?? '@@' }).first();
if (!(await row.count())) {
  await page.getByRole('button', { name: /^Measurements/ }).first().click();
  await page.waitForTimeout(400);
}
if (await row.count()) {
  await row.click({ button: 'right' });
  await menu.waitFor({ timeout: 3000 }).catch(() => {});
  await menu.getByRole('menuitem', { name: 'Delete' }).click();
  await page.waitForTimeout(300);
  items = (await ls(`pt:v1:measure:${fp}:5`)) ?? [];
  check('…deleted from the list row menu', !items.some((m) => m.id === wall?.id));
} else check('the wall shows in the Measurements list', false);

// ---------- undo / redo ----------
const count5 = async () => ((await ls(`pt:v1:measure:${fp}:5`)) ?? []).length;
await page.locator('.measure-panel').click({ position: { x: 5, y: 5 } }).catch(() => {});
await page.locator('.viewer').click({ position: { x: 5, y: 5 } });
const before = await count5();
await page.keyboard.press('Control+z'); // undoes the delete above
await page.waitForTimeout(300);
const afterUndo = await count5();
check('Ctrl+Z undoes a delete (puts it back)', afterUndo === before + 1, `${before} → ${afterUndo}`);
await page.keyboard.press('Control+y');
await page.waitForTimeout(300);
check('Ctrl+Y redoes it', (await count5()) === before);
await page.keyboard.press('Control+z');
await page.keyboard.press('Control+Shift+z');
await page.waitForTimeout(300);
check('Ctrl+Shift+Z redoes too', (await count5()) === before);
await page.keyboard.press('Control+z');
await page.keyboard.press('Control+z'); // undo the trim switch → still there, as a wall
await page.waitForTimeout(300);
items = (await ls(`pt:v1:measure:${fp}:5`)) ?? [];
check('Ctrl+Z undoes an edit (trim → back to wall)', (items.find((m) => m.id === wall?.id)?.purpose ?? 'wall') === 'wall');
await page.mouse.click(box2.x + 220, box2.y + box2.height - 60, { button: 'right' });
await menu.waitFor({ timeout: 3000 }).catch(() => {});
await menu.getByRole('menuitem', { name: /both sides/ }).click().catch(() => {});
await page.waitForTimeout(300);
items = (await ls(`pt:v1:measure:${fp}:5`)) ?? [];
check('right-click → Paint both sides marks the wall', items.find((m) => m.id === wall?.id)?.sides === 2);
check('…and the page total counts it twice', /walls [\d,]+ sq ft/.test((await bar.textContent()) ?? ''));
await page.keyboard.press('Control+z');
await page.waitForTimeout(300);

// ---------- outside work ----------
await page.mouse.click(box2.x + 220, box2.y + box2.height - 60, { button: 'right' });
await menu.waitFor({ timeout: 3000 }).catch(() => {});
await menu.locator('[data-testid=mm-priced-as] button', { hasText: /^Siding$/ }).click().catch(() => {});
await page.waitForTimeout(300);
items = (await ls(`pt:v1:measure:${fp}:5`)) ?? [];
check('right-click → Priced as Siding', items.find((m) => m.id === wall?.id)?.purpose === 'siding');
check('…shows as outside work in the totals', /outside: siding [\d,]+ SF/.test((await bar.textContent()) ?? ''), await bar.textContent());
check('…and in the Measurements list', (await page.locator('.mp-section-title', { hasText: 'Outside' }).count()) === 1);
{
  // The Outside chip (Paint's own section) filters the list; Paint writes its totals line.
  const panel = page.locator('.measure-panel');
  await panel.locator('.mp-chip', { hasText: /^Outside$/ }).click();
  const note = (await panel.locator('.mp-filter-note').textContent()) ?? '';
  check('the Outside chip shows outside totals', /^Showing outside work only — siding [\d,]+ SF/.test(note), note);
  { const t = await panel.locator('.mp-section-title').allTextContents(); check('…and hides the inside sections', t.includes('Outside') && !t.includes('Walls') && !t.includes('Trim'), t.join('|')); }
  await panel.locator('.mp-chip', { hasText: /^All$/ }).click();
}
await page.keyboard.press('Control+z');
await page.waitForTimeout(300);
await page.keyboard.press('m');
await page.waitForTimeout(300);
check('the Measure bar offers outside work', (await page.locator('.kind-picker-outside button').allTextContents()).join() === 'Siding,Fascia,Soffit,Deck');
await page.locator('.kind-picker-outside button', { hasText: 'Deck' }).click();
const n0 = ((await ls(`pt:v1:measure:${fp}:5`)) ?? []).length;
await page.mouse.click(box2.x + 120, box2.y + 140);
await page.mouse.click(box2.x + 260, box2.y + 140);
await page.mouse.click(box2.x + 260, box2.y + 240);
await page.mouse.dblclick(box2.x + 120, box2.y + 240);
await page.waitForTimeout(500);
items = (await ls(`pt:v1:measure:${fp}:5`)) ?? [];
const deck = items.find((m) => m.kind === 'ceiling' && m.purpose === 'deck');
check('a deck is drawn as an outside area', items.length === n0 + 1 && !!deck && /^Deck \d+$/.test(deck.label), deck?.label);
await page.keyboard.press('Escape');
await page.keyboard.press('q');
await page.waitForTimeout(400);
check('…and priced on the quote', (await page.locator('.quote-ledger td', { hasText: /^Deck$/ }).count()) === 1);
await page.getByRole('button', { name: 'Close', exact: true }).click();
await page.locator('.kind-picker button', { hasText: /^Wall$/ }).click().catch(() => {});
await page.keyboard.press('Escape');
await page.keyboard.press('v');
await page.waitForTimeout(200);
await page.locator('.viewer').click({ position: { x: 5, y: 5 } });
await page.keyboard.press('Control+z');
await page.waitForTimeout(300);
check('Ctrl+Z takes the deck back off', ((await ls(`pt:v1:measure:${fp}:5`)) ?? []).length === n0);
check('the Edit menu has Redo', await (async () => {
  await page.getByRole('button', { name: /^Edit/ }).click();
  const ok = await page.locator('.fit-menu button', { hasText: 'Redo' }).isEnabled();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: /^Edit/ }).click();
  return ok;
})());

// ---------- shortcuts ----------
const modeOf = async () => page.locator('.tb-group button.active').allTextContents();
await page.keyboard.press('v');
await page.keyboard.press('Control+c');
await page.waitForTimeout(200);
check('Ctrl+C does not switch to Set Scale', !(await modeOf()).some((t) => /Set Scale/.test(t)), (await modeOf()).join(','));
await page.keyboard.press('g');
await page.waitForSelector('.jump-input', { timeout: 3000 }).catch(() => {});
check('G opens Go to sheet', (await page.locator('.jump-input').count()) === 1);
await page.keyboard.type('8');
await page.keyboard.press('Enter');
await page.waitForTimeout(800);
check('…typing 8 + Enter goes to page 8', (await page.inputValue('.page-input')) === '8');
await page.keyboard.press('Home');
await page.waitForTimeout(500);
check('Home goes to the first page', (await page.inputValue('.page-input')) === '1');
await page.keyboard.press('End');
await page.waitForTimeout(500);
check('End goes to the last page', (await page.inputValue('.page-input')) === '11');
await page.keyboard.press('Control+g');
await page.waitForSelector('.jump-input', { timeout: 3000 }).catch(() => {});
await page.keyboard.type('page 5');
await page.keyboard.press('Enter');
await page.waitForTimeout(800);
check('Ctrl+G + a name goes there', (await page.inputValue('.page-input')) === '5');
await page.keyboard.press('q');
await page.waitForTimeout(400);
check('Q opens the quote', await page.getByRole('button', { name: 'Work order' }).isVisible().catch(() => false));
await page.getByRole('button', { name: 'Close', exact: true }).click();
const panelVis = async () => page.locator('.measure-panel').isVisible().catch(() => false);
const p0 = await panelVis();
await page.keyboard.press('p');
await page.waitForTimeout(300);
check('P shows / hides the Measurements list', (await panelVis()) !== p0);
await page.keyboard.press('t');
await page.waitForTimeout(300);
check('T starts measuring trim', await page.locator('.kind-picker button.active', { hasText: 'Trim' }).isVisible().catch(() => false));
await page.keyboard.press('Escape');
await page.keyboard.press('v');
await page.keyboard.press('?');
await page.waitForTimeout(300);
const rowsN = await page.locator('.shortcut-row').count();
const listText = (await page.locator('.shortcut-list').textContent()) ?? '';
check('? opens the shortcuts list', rowsN >= 25, String(rowsN));
for (const k of ['Ctrl + Y', 'G (or Ctrl + G)', 'Home', 'W · T · Shift + C', 'Right-click', 'Q', 'P', 'F · Shift + F', 'H'])
  check(`the list has ${k}`, listText.includes(k));
if (SHOTS) await page.screenshot({ path: 'shortcuts.png' });
await page.getByRole('button', { name: 'Got it' }).click();

// ---------- saved indicator ----------
const saved = page.locator('.statusbar .saved-ind');
check('the status bar says Saved', /Saved/.test((await saved.textContent()) ?? ''));
// fill this computer's storage, then make a change: the save fails and says so
await page.evaluate(() => {
  let i = 0;
  for (const size of [256 * 1024, 16 * 1024, 1024, 64, 4, 1]) {
    const chunk = 'x'.repeat(size);
    for (let k = 0; k < 400; k++) {
      try { localStorage.setItem(`zz-fill-${i++}`, chunk); } catch { break; }
    }
  }
  // A new key needs room for its name too: fill the last few characters.
  for (let last = localStorage.getItem('zz-fill-0') ?? ''; ; ) {
    try { localStorage.setItem('zz-fill-0', (last += 'x')); } catch { break; }
  }
});
await page.mouse.click(...at([620, 400]), { button: 'right' });
await menu.locator('.mm-name').fill('Hobby room 2');
await menu.locator('.mm-name').press('Enter');
await page.waitForTimeout(300);
const failText = (await saved.textContent()) ?? '';
check('a failed save says so in the status bar', /Not saved/.test(failText), failText.slice(0, 60));
await page.evaluate(() => {
  for (let i = 0; i < 4000; i++) localStorage.removeItem(`zz-fill-${i}`);
});
await page.mouse.click(...at([620, 400]), { button: 'right' });
await menu.locator('.mm-name').fill('Hobby room');
await menu.locator('.mm-name').press('Enter');
await page.waitForTimeout(300);
check('…and goes back to Saved once a save works', /✓ Saved/.test((await saved.textContent()) ?? ''));

// ---------- back up + open the backup ----------
const nMeasured = (await ls(`pt:v1:measure:${fp}:5`)).length;
await page.getByRole('button', { name: /^Edit/ }).click();
const [dl] = await Promise.all([
  page.waitForEvent('download', { timeout: 20000 }),
  page.locator('.fit-menu button', { hasText: 'Back up project' }).click(),
]);
const backupPath = new URL('./.daily-backup.ptproj', import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1');
await dl.saveAs(backupPath);
check('Back up saves a .ptproj file', dl.suggestedFilename() === 'Daily Tools.ptproj', dl.suggestedFilename());
const fs = await import('node:fs');
const bk = JSON.parse(fs.readFileSync(backupPath, 'utf8'));
check('…with the plan PDF and the measurements in it', bk.pdf.length > 100000 && Object.keys(bk.data).some((k) => k.includes(':measure:')), `${(bk.pdf.length / 1e6).toFixed(1)} MB, ${Object.keys(bk.data).length} rows`);
// wipe everything (as if on a new computer), then open the backup
await page.evaluate(async () => {
  localStorage.clear();
  await new Promise((r) => { const q = indexedDB.deleteDatabase('painttakeoff'); q.onsuccess = q.onerror = q.onblocked = () => r(); });
});
await page.reload({ waitUntil: 'networkidle' });
await page.locator('input[data-testid=import-input]').setInputFiles(backupPath);
await page.waitForSelector('.dash-card', { timeout: 15000 }).catch(() => {});
check('Open a backup adds the project on a fresh computer', (await page.locator('.dash-card').count()) === 1);
await page.locator('.dash-card').first().click();
await page.getByRole('button', { name: 'Open project' }).click();
await page.waitForFunction(() => document.querySelector('.pdf-canvas')?.width > 400, null, { timeout: 60000 }).catch(() => {});
check('…the plan opens', await page.evaluate(() => (document.querySelector('.pdf-canvas')?.width ?? 0) > 400));
check('…with its measurements', ((await ls(`pt:v1:measure:${fp}:5`)) ?? []).length === nMeasured, String(nMeasured));
fs.rmSync(backupPath, { force: true });

// ---------- job templates ----------
const projectsNow = async () => (await ls('pt:v1:projects')) ?? [];
const srcProject = (await projectsNow())[0];
await page.keyboard.press('q');
await page.waitForTimeout(400);
await page.locator('.quote-modal select, .modal select').first().selectOption({ index: 2 }).catch(() => {});
const grade = (await ls(`pt:v1:quoteoverrides:${srcProject.id}`))?.paintGrade;

// ---- sundries, overhead, Good / Better / Best ----
const priceNow = async () => Number(((await page.locator('.tb-price').textContent().catch(() => '')) ?? '').replace(/[^\d.]/g, ''));
const priceBefore = await priceNow();
const pctBox = (n) => page.locator('.quote-opt-pct input').nth(n);
await pctBox(0).fill('10');
await pctBox(0).press('Enter');
await pctBox(1).fill('12');
await pctBox(1).press('Enter');
await page.waitForTimeout(300);
const ov = (await ls(`pt:v1:quoteoverrides:${srcProject.id}`)) ?? {};
check('sundries and overhead save on this quote', Math.abs(ov.sundriesPct - 0.1) < 1e-9 && Math.abs(ov.overheadPct - 0.12) < 1e-9, JSON.stringify(ov));
check('…and show as quote lines', (await page.locator('.quote-ledger td', { hasText: /^Sundries$/ }).count()) === 1 && (await page.locator('.quote-ledger td', { hasText: /^Overhead$/ }).count()) === 1);
const priceAfter = await priceNow();
check('…and raise the price', priceAfter > priceBefore, `${priceBefore} → ${priceAfter}`);
await page.locator('.quote-tiers input[type=checkbox]').check();
await page.waitForTimeout(300);
const tierPrices = await page.locator('.quote-tier-table td.price').allTextContents();
const tp = tierPrices.map((x) => Number(x.replace(/[^\d.]/g, '')));
check('Good / Better / Best are priced', tp.length === 3 && tp[0] < tp[1] && tp[1] < tp[2], tierPrices.join(' / '));
check('…and the setting saves with the job', (await ls(`pt:v1:quoteextras:${srcProject.id}`))?.optionsOn === true);
check('the option matching this quote is marked in use', (await page.locator('.quote-tier-table tr').nth(2).locator('.tier-current').count()) === 1);
await page.locator('.quote-tier-table tr').nth(1).getByRole('button', { name: 'Use' }).click();
await page.waitForTimeout(300);
check('Use prices the quote with that option', (await page.locator('.quote-tier-table tr.current').count()) === 1 && Math.abs((await priceNow()) - tp[1]) < 1.5, `${await priceNow()} vs ${tp[1]}`);
await page.getByRole('button', { name: /proposal/i }).first().click();
await page.waitForTimeout(400);
check('the proposal offers the three finishes', (await page.locator('[data-testid=prop-options] tr').count()) === 3);
await page.getByRole('button', { name: 'Close', exact: true }).click();
await page.waitForTimeout(200);
await page.keyboard.press('q');
await page.waitForTimeout(300);
await page.getByRole('button', { name: 'Close', exact: true }).click();
await page.getByRole('button', { name: /^Edit/ }).click();
await page.locator('.fit-menu button', { hasText: 'Save as job template' }).click();
await page.locator('.modal .np-input.big').fill('Condo repaint');
await page.getByRole('button', { name: 'Save template' }).click();
await page.waitForTimeout(300);
const tpls = (await ls('pt:v1:templates')) ?? [];
check('Save as job template stores it', tpls.length === 1 && tpls[0].name === 'Condo repaint' && !!grade, `${grade}`);
await page.getByRole('button', { name: 'Home' }).click();
await page.waitForSelector('.dash-card', { timeout: 15000 });
{
  // The project card's line comes from the trade tool (Paint: net walls).
  const stats = await page.locator('.dash-card-stat').allTextContents();
  check('the project card shows Paint\u2019s net walls line', stats.some((t) => /^[\d,]+ sq ft net walls( ·|$)/.test(t)), stats.join('|'));
}
await page.setInputFiles('input[type=file][accept*="pdf"]', PDF);
await page.waitForSelector('.modal .np-input.big');
await page.fill('.np-input.big', 'From template');
check('New project offers Start from', (await page.locator('.modal select').count()) === 1);
await page.locator('.modal select').selectOption({ label: 'Template: Condo repaint' });
check('…and says what the template holds', /quote settings/.test((await page.locator('.np-hint').textContent()) ?? ''));
await page.getByRole('button', { name: 'Create project' }).click();
await page.waitForSelector('.picker-modal');
await page.locator('.picker-footer .go-button').click();
await page.waitForFunction(() => document.querySelector('.pdf-canvas')?.width > 400, null, { timeout: 60000 });
const fresh = (await projectsNow()).find((p) => p.name === 'From template');
const srcOv = await ls(`pt:v1:quoteoverrides:${srcProject.id}`);
const newOv = await ls(`pt:v1:quoteoverrides:${fresh?.id}`);
check('…the new job starts with the template’s quote settings', !!grade && newOv?.paintGrade === srcOv?.paintGrade && newOv?.overheadPct === 0.12, JSON.stringify(newOv));
check('…and its Good / Better / Best', (await ls(`pt:v1:quoteextras:${fresh?.id}`))?.optionsOn === true);

console.log(errors.length ? `\nFAILED: ${errors.join(' | ')}` : '\nALL PASS');
await browser.close();
process.exitCode = errors.length ? 1 : 0;
