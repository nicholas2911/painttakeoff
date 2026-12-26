/* The bar above the plan can grow a line while you measure. A click that
 * lands right after that, before the next repaint, must still go where the
 * person saw the plan (friend set, page 5 at 1:75).
 *   node plan-still-app.mjs */
import { chromium } from 'playwright-core';
import { getDocument } from '../app/node_modules/pdfjs-dist/legacy/build/pdf.mjs';
import { skipDoubleCheck } from './helpers.mjs';

const EXE = (await import('./chrome.mjs')).chromePath();
const PDF = 'C:/Users/Nicholas/Desktop/coding/paint-takeoff/friend-examples/2 Drawings - Architectural.pdf';
const errors = [];
const check = (n, ok, d = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? `  (${d})` : ''}`); if (!ok) errors.push(n); };

const doc = await getDocument({ url: PDF, useSystemFonts: true }).promise;
const fp = doc.fingerprints[0];
await doc.destroy();

const browser = await chromium.launch({ executablePath: EXE });
const page = await browser.newPage({ viewport: { width: 1500, height: 950 } });
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
page.on('dialog', (d) => d.accept());
await page.goto('http://localhost:5199/', { waitUntil: 'networkidle' });
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: 'networkidle' });
await page.setInputFiles('input[type=file]', PDF);
await page.waitForSelector('.modal .np-input.big');
await page.fill('.np-input.big', 'Plan still');
await page.getByRole('button', { name: 'Create project' }).click();
await page.waitForSelector('.picker-modal');
await page.locator('.picker-footer .go-button').click();
await page.waitForFunction(() => document.querySelector('.pdf-canvas')?.width > 400, null, { timeout: 60000 });
await page.fill('.page-input', '5');
await page.locator('.page-input').blur();
await page.waitForTimeout(900);
await page.selectOption('.preset-select', '1:75');
await page.waitForSelector('.modal');
await skipDoubleCheck(page);
await page.locator('.step-bar button', { hasText: 'No thanks' }).click().catch(() => {});
await page.locator('.unit-toggle button', { hasText: 'ft & in' }).click();
await page.keyboard.press('f');
await page.waitForTimeout(500);
await page.keyboard.press('m');
await page.waitForTimeout(500);

/** Click point 1, then point 2 the moment the bar moves the plan (or after
 *  30 quick turns if it never does), all before the browser can repaint. */
const twoClicks = (dy) => page.evaluate(async (dy) => {
  const el = document.querySelector('.overlay-canvas');
  const top = () => el.getBoundingClientRect().top;
  const r = el.getBoundingClientRect();
  const y = r.bottom - dy;
  const send = (type, x) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1, pointerType: 'mouse', button: type === 'pointermove' ? -1 : 0, buttons: type === 'pointerdown' ? 1 : 0, clientX: x, clientY: y }));
  const click = (x) => { send('pointermove', x); send('pointerdown', x); send('pointerup', x); };
  const turn = () => new Promise((ok) => { const c = new MessageChannel(); c.port1.onmessage = () => ok(); c.port2.postMessage(0); });
  await new Promise((ok) => requestAnimationFrame(() => setTimeout(ok)));
  const t0 = top();
  click(r.left + 120);
  let turns = 0;
  while (top() === t0 && turns < 30) { await turn(); turns++; }
  const moved = top() - t0;
  click(r.left + 320);
  return { moved, turns };
}, dy);

let sawMove = 0;
for (const [i, dy] of [60, 90, 120, 150, 180].entries()) {
  const got = await twoClicks(dy);
  if (got.moved !== 0) sawMove++;
  await page.waitForTimeout(200);
  await page.locator('.overlay-canvas').dispatchEvent('dblclick');
  await page.waitForTimeout(400);
  const walls = (await page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? '[]'), `pt:v1:measure:${fp}:5`)).filter((m) => m.kind === 'length');
  const w = walls[i];
  const off = w ? Math.abs(w.points[0].y - w.points[1].y) : NaN;
  check(`wall ${i + 1}: two clicks at the same height make a level wall`, off < 1, `${w ? off.toFixed(1) : 'no wall'} off, bar moved ${Math.round(got.moved)} px`);
}
check('the bar did move the plan between the clicks', sawMove > 0, `${sawMove} of 5`);

console.log(errors.length ? `\nFAILED: ${errors.length}\n${errors.join('\n')}` : '\nALL PASS');
await browser.close();
process.exit(errors.length ? 1 : 0);
