/* Keyboard fixes from the v0.9.1 "easy life" audit — each check was a real
 * bug before the fix:
 *  - Esc on a window often did nothing (a re-render swapped the window's
 *    key listener mid-keypress), and it also threw away the run being
 *    drawn behind the window.
 *  - Ctrl+Z behind an open window undid a measurement you couldn't see.
 *  - Esc lost text just typed in the proposal.
 *  - Ctrl+Z after reopening a project toggled the same item on and off.
 *  - Space never pressed a focused button; Caps Lock broke letter keys;
 *    clicking a tick box switched every shortcut off; Esc didn't discard a
 *    Quick Area room.
 * Usage: node keys-fixes-app.mjs [--url=http://localhost:5199/]
 */
import { chromium } from 'playwright-core';
import { openPdf, reopenProject, skipDoubleCheck } from './helpers.mjs';

const EXE = (await import('./chrome.mjs')).chromePath();
const URL = process.argv.find((a) => a.startsWith('--url='))?.slice(6) ?? 'http://localhost:5199/';
const PDF = 'C:/Users/Nicholas/Desktop/coding/paint-takeoff/friend-examples/2 Drawings - Architectural.pdf';
const fails = [];
const check = (n, ok, d = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? `  (${d})` : ''}`);
  if (!ok) fails.push(n);
};

const browser = await chromium.launch({ executablePath: EXE });
const page = await (await browser.newContext({ viewport: { width: 1500, height: 950 } })).newPage();
const pageErrors = [];
page.on('pageerror', (e) => pageErrors.push(e.message));
page.on('dialog', (d) => d.accept());
await page.goto(URL, { waitUntil: 'networkidle' });
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: 'networkidle' });

const sleep = (ms) => page.waitForTimeout(ms);
const press = async (k, ms = 300) => { await page.keyboard.press(k); await sleep(ms); };
const backdrops = () => page.locator('.modal-backdrop').count();
const fp = async () => page.evaluate(() => Object.keys(localStorage).find((k) => k.startsWith('pt:v1:scale:'))?.split(':')[3]);
const n5 = async () => page.evaluate((f) => (JSON.parse(localStorage.getItem(`pt:v1:measure:${f}:5`) ?? '[]')).length, await fp());
const drawing = async () => /total so far/.test((await page.locator('.step-bar').textContent().catch(() => '')) ?? '');
const mode = async () => ((await page.locator('.tb-group .big-tool.active').allTextContents()).join(',') || 'none').trim();
const clickAt = async (fx, fy) => { const b = await page.locator('.pdf-canvas').boundingBox(); await page.mouse.click(b.x + b.width * fx, b.y + b.height * fy); };
const dblAt = async (fx, fy) => { const b = await page.locator('.pdf-canvas').boundingBox(); await page.mouse.dblclick(b.x + b.width * fx, b.y + b.height * fy); };
const blurAll = () => page.evaluate(() => (document.activeElement)?.blur?.());

// ---------- page 5 at 1:75 with three walls ----------
await openPdf(page, PDF);
await page.fill('.page-input', '5');
await page.locator('.page-input').blur();
await sleep(900);
await page.selectOption('.preset-select', '1:75');
await page.waitForSelector('.modal');
await skipDoubleCheck(page);
await page.locator('.step-bar button', { hasText: 'No thanks' }).click().catch(() => {});
await sleep(300);
await blurAll();
await press('w');
for (const y of [0.6, 0.65, 0.75]) {
  await clickAt(0.12, y);
  await dblAt(0.3, y);
  await sleep(300);
}
check('setup: three walls on page 5', (await n5()) === 3, String(await n5()));

// ---------- Esc closes each window, every time, and keeps the run ----------
const windows = [
  ['q', '.quote-modal', 'the quote'],
  ['?', '.shortcuts-modal', 'the shortcut list'],
  ['h', '.history-modal', 'History'],
];
for (const [key, sel, name] of windows) {
  let closed = 0;
  let kept = 0;
  for (let i = 0; i < 4; i++) {
    await clickAt(0.12, 0.85 - i * 0.02);
    await clickAt(0.3, 0.85 - i * 0.02);
    await sleep(200);
    await press(key, 350);
    const opened = (await page.locator(sel).count()) === 1;
    await press('Escape', 300);
    if (opened && (await page.locator(sel).count()) === 0) closed++;
    if (await drawing()) kept++;
    await press('Escape'); // now cancel the run itself
  }
  check(`Esc closes ${name} (4 of 4 tries)`, closed === 4, `${closed}/4`);
  check(`…and keeps the half-drawn run behind it`, kept === 4, `${kept}/4`);
}
await press('v');

// Price book: Esc, and Ctrl+Z behind it does nothing
await page.getByRole('button', { name: 'Price book' }).click();
await page.waitForSelector('.pricebook-modal');
await blurAll();
const before = await n5();
await press('Control+z', 400);
check('Ctrl+Z behind the Price book leaves the plan alone', (await n5()) === before, `${before}→${await n5()}`);
await page.locator('.pricebook-modal input[type=checkbox], .pricebook-modal select').first().focus().catch(() => {});
await press('Control+z', 400);
check('…also with a control in the Price book focused', (await n5()) === before, `${before}→${await n5()}`);
check('…and the browser doesn\'t un-type the page number behind it', (await page.inputValue('.page-input')) === '5', await page.inputValue('.page-input'));
await press('Escape', 400);
check('Esc closes the Price book', (await page.locator('.pricebook-modal').count()) === 0);

// Space presses a focused button
await press('?', 350);
await page.locator('.shortcuts-modal').getByRole('button', { name: 'Got it' }).focus();
await press('Space', 350);
check('Space presses the focused "Got it" button', (await page.locator('.shortcuts-modal').count()) === 0);

// Caps Lock: upper-case letters still work; Shift+C still measures ceilings
await blurAll();
await press('W');
check('Caps Lock W measures walls', (await mode()) === 'Measure', await mode());
await press('v');
await press('C');
check('Caps Lock C is Set Scale', (await mode()) === 'Set Scale', await mode());
await press('Escape');
await press('v');
await press('Shift+C');
check('Shift+C measures ceilings', (await page.locator('.kind-picker button.active').first().textContent()) === 'Ceiling');

// A tick box doesn't switch the shortcuts off
await press('w');
await page.locator('.both-sides input[type=checkbox], label.both-sides').first().click();
await sleep(200);
await press('t');
check('after clicking "Both sides", T still switches to trim', (await page.locator('.kind-picker button.active').first().textContent()) === 'Trim');
await press('w');
await page.locator('.both-sides input[type=checkbox], label.both-sides').first().click();
await press('Escape');
await press('v');

// Esc keeps proposal text typed just before it
await press('q', 400);
await page.getByRole('button', { name: 'Client proposal' }).click();
await page.waitForSelector('.prop-intro');
const intro = page.locator('.prop-intro');
await intro.click();
await page.keyboard.press('End');
await page.keyboard.type(' ZZTEST');
await press('Escape', 400);
await press('Escape', 400); // and the quote under it
await blurAll();
await press('q', 400);
await page.getByRole('button', { name: 'Client proposal' }).click();
await page.waitForSelector('.prop-intro');
check('Esc keeps text just typed in the proposal', /ZZTEST/.test((await page.locator('.prop-intro').textContent()) ?? ''));
for (let i = 0; i < 3 && (await backdrops()); i++) await press('Escape', 300);
check('Esc closes the proposal, then the quote', (await backdrops()) === 0, `${await backdrops()} open`);

// Quick Area: Esc throws the room away
await blurAll();
await press('a', 300);
await clickAt(0.375, 0.267); // the hobby room
await page.waitForSelector('.qa-card', { timeout: 15000 }).catch(() => {});
const qaUp = (await page.locator('.qa-card').count()) === 1;
await blurAll();
await press('Escape', 400);
check('Esc throws away the Quick Area room', qaUp && (await page.locator('.qa-card').count()) === 0, `card up ${qaUp}`);
await press('v');

// ---------- Ctrl+Z after reopening steps back, Ctrl+Y forward ----------
await page.reload({ waitUntil: 'networkidle' });
await reopenProject(page);
if ((await page.inputValue('.page-input')) !== '5') {
  await page.fill('.page-input', '5');
  await page.locator('.page-input').blur();
  await sleep(800);
}
await blurAll();
const c0 = await n5();
await press('Control+z', 400);
check('Ctrl+Z after reopening takes off the newest', (await n5()) === c0 - 1, `${c0}→${await n5()}`);
await press('Control+y', 400);
check('…Ctrl+Y puts it back', (await n5()) === c0, String(await n5()));
await press('Control+z', 400);
await press('Control+z', 400);
check('…two more Ctrl+Z step back twice (no toggling)', (await n5()) === c0 - 2, `${await n5()} (expected ${c0 - 2})`);
await press('Control+y', 400);
await press('Control+y', 400);
check('…two Ctrl+Y bring both back', (await n5()) === c0, String(await n5()));

check('no page errors', pageErrors.length === 0, pageErrors.join(' | '));
await browser.close();
console.log(fails.length ? `\nFAILED (${fails.length})` : '\nALL PASS');
process.exit(fails.length ? 1 : 0);
