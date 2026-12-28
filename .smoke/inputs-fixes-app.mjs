/* Text-box fixes from the v0.9.1 "easy life" audit — each was a real bug:
 *  - Price Book / Quick Area number boxes couldn't be emptied, so typing
 *    65.5 over 55 saved 5565.5, and 312.5 turned into 313 mid-typing.
 *  - "1,200" was read as 1 (parseFloat stops at the comma).
 *  - The quote's % box set 0% on junk.
 *  - The invoice saved its grey stand-in text ("Client name") as real data,
 *    and a blanked field became a 0×0 span you could never click again.
 * Usage: node inputs-fixes-app.mjs [--url=http://localhost:5199/]
 */
import { chromium } from './browser.mjs';
import { openPdf, skipDoubleCheck, useExamples } from './helpers.mjs';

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
const blurAll = () => page.evaluate(() => (document.activeElement)?.blur?.());
const clickAt = async (fx, fy) => { const b = await page.locator('.pdf-canvas').boundingBox(); await page.mouse.click(b.x + b.width * fx, b.y + b.height * fy); };
const dblAt = async (fx, fy) => { const b = await page.locator('.pdf-canvas').boundingBox(); await page.mouse.dblclick(b.x + b.width * fx, b.y + b.height * fy); };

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

// ---------- Price Book ----------
const openPb = async () => {
  await page.getByRole('button', { name: 'Price book' }).click();
  await page.waitForSelector('.pricebook-modal');
};
const pbBox = (label) => page.locator('.pricebook-modal label.pb-field', { hasText: label }).locator('input');
await openPb();
const labour = pbBox('Loaded labour rate');
await labour.click();
await sleep(100);
await page.keyboard.press('Control+a');
await page.keyboard.press('Delete');
check('labour rate box can be emptied while typing', (await labour.inputValue()) === '', JSON.stringify(await labour.inputValue()));
await page.keyboard.type('65.5');
check('typing 65.5 over the old rate shows 65.5', (await labour.inputValue()) === '65.5', await labour.inputValue());
await page.keyboard.press('Tab');
await labour.click();
await sleep(150);
await page.keyboard.type('70'); // clicking selects the number, so this replaces it
check('clicking selects the number, so typing replaces it', (await labour.inputValue()) === '70', await labour.inputValue());
await page.keyboard.press('Control+a');
await page.keyboard.press('Delete');
await blurAll();
check('an emptied box goes back to the saved rate on leaving', (await labour.inputValue()) === '70', await labour.inputValue());
const smooth = pbBox('Smooth (SF/gal)');
await smooth.click();
await page.keyboard.press('Control+a');
await page.keyboard.type('1,200');
await blurAll();
check('"1,200" is read as 1200', (await smooth.inputValue()) === '1200', await smooth.inputValue());
await smooth.click();
await page.keyboard.press('Control+a');
await page.keyboard.type('0');
await blurAll();
check('0 is refused where the quote divides by it', (await smooth.inputValue()) === '1200', await smooth.inputValue());
const markup = pbBox('Markup on cost');
await markup.click();
await page.keyboard.press('Control+a');
await page.keyboard.type('12.5');
await blurAll();
check('markup 12.5% stays 12.5', (await markup.inputValue()) === '12.5', await markup.inputValue());
// A busy computer: the select-on-click comes late, in the middle of typing.
// It used to wipe what was typed so far (12.5 was saved as 5).
await page.evaluate(() => {
  window.realRaf = [window.requestAnimationFrame, window.cancelAnimationFrame];
  window.requestAnimationFrame = (f) => setTimeout(() => f(performance.now()), 120);
  window.cancelAnimationFrame = (id) => clearTimeout(id);
});
for (const [typed, ctrlA] of [['37.5', false], ['12.5', true]]) {
  await markup.click();
  if (ctrlA) await page.keyboard.press('Control+a');
  await page.keyboard.type(typed, { delay: 45 });
  await sleep(200);
  await blurAll();
  check(`typing ${typed} right after clicking, on a busy computer`, (await markup.inputValue()) === typed, await markup.inputValue());
}
await page.evaluate(() => { [window.requestAnimationFrame, window.cancelAnimationFrame] = window.realRaf; });
await page.keyboard.press('Escape');
await sleep(300);
await page.reload({ waitUntil: 'networkidle' });
await page.locator('.dash-card').first().click();
await page.waitForFunction(() => document.querySelector('.pdf-canvas')?.width > 400, null, { timeout: 60000 });
await sleep(500);
await openPb();
check('after a reload: labour 70, smooth 1200, markup 12.5',
  (await pbBox('Loaded labour rate').inputValue()) === '70' && (await pbBox('Smooth (SF/gal)').inputValue()) === '1200' && (await pbBox('Markup on cost').inputValue()) === '12.5',
  `${await pbBox('Loaded labour rate').inputValue()} / ${await pbBox('Smooth (SF/gal)').inputValue()} / ${await pbBox('Markup on cost').inputValue()}`);
// Reset needs a second click
const reset = page.getByRole('button', { name: /Clear all my prices/ });
await reset.click();
check('Reset asks first (rates unchanged after one click)', (await pbBox('Loaded labour rate').inputValue()) === '70');
await page.getByRole('button', { name: /Click again/ }).click();
check('…and empties the box on the second click', (await pbBox('Loaded labour rate').inputValue()) === '' && (await pbBox('Loaded labour rate').getAttribute('placeholder')) === 'e.g. 55', await pbBox('Loaded labour rate').inputValue());
await useExamples(page);
check('…Use takes the example', (await pbBox('Loaded labour rate').inputValue()) === '55');
await page.keyboard.press('Escape');
await sleep(300);
if ((await page.inputValue('.page-input')) !== '5') {
  await page.fill('.page-input', '5');
  await page.locator('.page-input').blur();
  await sleep(800);
}
await blurAll();

// ---------- Quick Area ----------
await page.keyboard.press('a');
await sleep(300);
await clickAt(0.375, 0.267); // the hobby room
await page.waitForSelector('.qa-card', { timeout: 15000 });
await sleep(400);
const floor = page.locator('.qa-card input.qa-num').first();
await floor.click();
await sleep(150);
await page.keyboard.type('312.5');
check('Quick Area floor area: 312.5 stays 312.5 while typing', (await floor.inputValue()) === '312.5', await floor.inputValue());
await page.keyboard.press('Control+a');
await page.keyboard.type('-50');
await blurAll();
check('…a negative area is refused', (await floor.inputValue()) === '313', await floor.inputValue());
await page.locator('.qa-card').getByRole('button', { name: 'Cancel' }).click();
await page.keyboard.press('v');

// ---------- Quote % box ----------
// one wall so the quote has lines
await page.keyboard.press('w');
await clickAt(0.12, 0.7);
await dblAt(0.3, 0.7);
await sleep(300);
await page.keyboard.press('v');
await page.keyboard.press('q');
await page.waitForSelector('.quote-modal');
const pct = page.locator('.quote-modal .pct-input input').first();
if (await pct.count()) {
  const v0 = await pct.inputValue();
  await pct.fill('abc');
  await blurAll();
  check('quote % box: junk keeps the old value', (await pct.inputValue()) === v0, `${v0}→${await pct.inputValue()}`);
} else console.log('SKIP  quote % box not shown');

// ---------- Invoice stand-in text ----------
await page.getByRole('button', { name: 'Create invoice' }).click();
await page.waitForSelector('.invoice-modal');
const company = page.locator('.inv-company').first();
const companyEmpty = /inv-placeholder/.test((await company.getAttribute('class')) ?? '');
if (companyEmpty) {
  check('an empty company name shows a clickable stand-in', ((await company.boundingBox())?.width ?? 0) > 20);
  await company.click();
  await sleep(150);
  await blurAll();
  await sleep(150);
  check('clicking the stand-in and leaving saves nothing', /inv-placeholder/.test((await page.locator('.inv-company').first().getAttribute('class')) ?? ''));
} else console.log('SKIP  company name is filled in (from the Price Book)');
const bill = page.locator('.inv-billto-name').first();
await bill.click();
await sleep(100);
await page.keyboard.press('Control+a');
await page.keyboard.press('Delete');
await blurAll();
await sleep(150);
const billSpan = page.locator('.inv-billto-name').first();
check('a blanked Bill to is still clickable (not 0×0)', ((await billSpan.boundingBox())?.width ?? 0) > 20);
await billSpan.click();
await sleep(100);
await blurAll();
await sleep(150);
check('…and its stand-in "Client name" is not saved', /inv-placeholder/.test((await page.locator('.inv-billto-name').first().getAttribute('class')) ?? ''));

check('no page errors', pageErrors.length === 0, pageErrors.join(' | '));
await browser.close();
console.log(fails.length ? `\nFAILED (${fails.length})` : '\nALL PASS');
process.exit(fails.length ? 1 : 0);
