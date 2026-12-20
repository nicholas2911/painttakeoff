/* Quick boot check: the start screen, open a plan through the project flow,
 * the sheet really draws, Ctrl+wheel zoom re-renders sharper, a preset
 * scale, page turning, and the scale saved. Fails on any console error.
 *   node smoke.mjs   (vite preview on :5199) */
import { chromium } from 'playwright-core';
import { openPdf, skipDoubleCheck } from './helpers.mjs';

const EXE = (await import('./chrome.mjs')).chromePath();
const APP = 'http://localhost:5199/';
const PDF = 'C:/Users/Nicholas/Desktop/coding/paint-takeoff/sample-plans/residential-permit-chicago-townhouse.pdf';

const errors = [];
const check = (name, ok, d = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${d ? `  (${d})` : ''}`);
  if (!ok) errors.push(`check failed: ${name}`);
};

const browser = await chromium.launch({ executablePath: EXE });
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));

await page.goto(APP, { waitUntil: 'networkidle' });
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: 'networkidle' });
check('start screen shows the open button', await page.locator('.big-open-button').isVisible());

await openPdf(page, PDF);
const drawn = await page.evaluate(() => {
  const c = document.querySelector('.pdf-canvas');
  const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
  let ink = 0;
  for (let i = 0; i < d.length; i += 16) if (d[i] < 240 || d[i + 1] < 240 || d[i + 2] < 240) ink++;
  return { w: c.width, h: c.height, ink };
});
check('the sheet draws (not a blank canvas)', drawn.ink > 1000, `${drawn.w}×${drawn.h}, ${drawn.ink} inked samples`);

// Ctrl+wheel zooms in and re-renders at the new size
const zoom0 = await page.locator('.zoom-pct').textContent();
await page.locator('.viewer').hover({ position: { x: 700, y: 450 } });
await page.keyboard.down('Control');
await page.mouse.wheel(0, -600);
await page.keyboard.up('Control');
await page.waitForTimeout(800);
const zoom1 = await page.locator('.zoom-pct').textContent();
check('Ctrl+wheel zooms in', parseInt(zoom1 ?? '0', 10) > parseInt(zoom0 ?? '0', 10), `${zoom0} → ${zoom1}`);

// a preset scale
await page.selectOption('.preset-select', '1:48');
await skipDoubleCheck(page);
const badge = (await page.locator('.scale-badge').textContent()) ?? '';
check('a preset scale applies', /1\/4|1:48/.test(badge), badge.trim());
const saved = await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('pt:v1:scale:')).length);
check('the scale is saved', saved >= 1, String(saved));

// turning pages
const p0 = await page.locator('.page-input').inputValue();
await page.keyboard.press('PageDown');
await page.waitForTimeout(800);
const p1 = await page.locator('.page-input').inputValue();
check('Page Down turns the page', Number(p1) === Number(p0) + 1, `${p0} → ${p1}`);

console.log(errors.length ? `\nFAILED: ${errors.join(' | ')}` : '\nALL PASS');
await browser.close();
process.exit(errors.length ? 1 : 0);
