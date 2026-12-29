/* Your logo and business on every page: added from the box on a page, cut
 * to size, the same on the next page, saved, printed, taken off again.
 *   node paperwork-app.mjs [--shots] */
import { chromium } from './browser.mjs';
import { chromePath } from './chrome.mjs';
import { printText } from './client-copy.mjs';
import { reopenProject } from './helpers.mjs';

const PDF = 'C:/Users/Nicholas/Desktop/coding/paint-takeoff/friend-examples/2 Drawings - Architectural.pdf';
const SHOTS = process.argv.includes('--shots');
const errors = [];
const check = (n, ok, d = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? `  (${d})` : ''}`); if (!ok) errors.push(n); };

const browser = await chromium.launch({ executablePath: chromePath() });
const page = await browser.newPage({ viewport: { width: 1300, height: 900 } });
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
await page.goto(process.env.PT_URL ?? 'http://localhost:5199/', { waitUntil: 'networkidle' });
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: 'networkidle' });
const shot = async (n) => { if (SHOTS) { await page.waitForTimeout(400); await page.screenshot({ path: `paperwork-${n}.png` }); } };

/** A made-up logo, drawn with a wide empty border. */
const picture = async (kind, w = 1200, h = 900) => Buffer.from((await page.evaluate(([kind, w, h]) => {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d');
  if (kind !== 'clear') { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); }
  if (kind === 'photo') { const d = g.createImageData(w, h); for (let i = 0; i < d.data.length; i++) d.data[i] = i % 4 === 3 ? 255 : (Math.imul(i, 2654435761) >>> 24) % 200; g.putImageData(d, 0, 0); }
  if (kind !== 'white' && kind !== 'photo') { g.fillStyle = '#b3541e'; g.fillRect(w / 4, h / 3, w / 2, h / 6); }
  return c.toDataURL('image/png').split(',')[1];
}, [kind, w, h])), 'base64');
const biz = page.getByRole('dialog', { name: 'Your business' });
const give = async (name, mimeType, buffer) => { await biz.locator('input[type=file]').setInputFiles({ name, mimeType, buffer }); await page.waitForTimeout(500); };
const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('pt:v1:business') ?? '{}'));

await page.setInputFiles('input[type=file]', PDF);
await page.locator('.modal .np-input.big').fill('Paper Test');
await page.getByRole('button', { name: 'Create project' }).click();
await page.locator('.picker-footer .go-button').click();
await page.waitForFunction(() => document.querySelector('.pdf-canvas')?.width > 400, null, { timeout: 60000 });

// ---- from the invoice ----
await page.getByRole('button', { name: 'Quote' }).click();
await page.getByRole('button', { name: 'Create invoice' }).click();
await page.locator('.invoice-doc').waitFor();
let [, text] = await printText(page);
check('with no logo, the box to add one doesn’t print', !/Add your logo/.test(text));
await page.locator('.invoice-doc').getByRole('button', { name: 'Add your logo' }).click();
await biz.waitFor();
check('the invoice’s logo box opens Your business', await biz.isVisible());
await give('notes.png', 'image/png', Buffer.from('not a picture'));
check('a file that isn’t a picture is refused, in words', /isn’t a picture/.test(await biz.getByRole('alert').textContent()) && !(await saved()).logo);
await give('white.png', 'image/png', await picture('white'));
check('an all-white logo is refused, in words', /white/.test(await biz.getByRole('alert').textContent()) && !(await saved()).logo);
await give('logo.png', 'image/png', await picture('logo'));
let b = await saved();
const size = await page.evaluate(async (src) => { const i = new Image(); i.src = src; await i.decode(); return [i.naturalWidth, i.naturalHeight]; }, b.logo);
check('a logo is saved, its white border cut off', b.logo?.startsWith('data:image/png') && Math.abs(size[0] / size[1] - 4) < 0.1, size.join(' × '));
check('…and the error is gone', (await biz.getByRole('alert').count()) === 0);
await biz.getByLabel('Business name').fill('Smith Contracting Ltd.');
await biz.getByLabel('Phone').fill('416-555-0100');
b = await saved();
check('typing after keeps the logo', b.name === 'Smith Contracting Ltd.' && b.phone === '416-555-0100' && !!b.logo);
await shot('business');
await page.keyboard.press('Escape');
await page.waitForTimeout(200);
check('Esc closes Your business only', (await biz.count()) === 0 && (await page.locator('.invoice-doc').isVisible()));
const logoOn = (sel) => page.locator(`${sel} .inv-logo img`).evaluate((i) => ({ ok: i.complete && i.naturalWidth > 0, w: i.clientWidth, h: i.clientHeight })).catch(() => ({ ok: false }));
let l = await logoOn('.invoice-doc');
check('the invoice shows it, in proportion', l.ok && l.w <= 190 && l.h <= 72 && Math.abs(l.w / l.h - 4) < 0.15, JSON.stringify(l));
check('…and the name and phone just typed', /Smith Contracting Ltd\..*416-555-0100/.test(await page.locator('.invoice-doc .inv-header').textContent()));
await page.emulateMedia({ media: 'print' });
check('…on paper too', await page.locator('.invoice-doc .inv-logo img').isVisible());
await page.emulateMedia({ media: 'screen' });
await shot('invoice');
await page.locator('.invoice-modal').getByRole('button', { name: 'Close', exact: true }).click();

// ---- a name typed on the invoice by hand stays ----
await page.getByRole('button', { name: 'Quote' }).click();
await page.getByRole('button', { name: 'Create invoice' }).click();
await page.locator('.inv-company').click();
await page.keyboard.press('Control+A');
await page.keyboard.type('Smith & Sons');
await page.keyboard.press('Enter');
await page.locator('.invoice-doc .inv-logo').click();
await biz.getByLabel('Phone').fill('416-555-0199');
await biz.getByRole('button', { name: 'Done' }).click();
const top = async () => (await page.locator('.invoice-doc .inv-header').textContent()) + (await page.locator('.invoice-doc .inv-header input[type=text]').evaluateAll((x) => x.map((i) => i.value).join()));
check('a name typed on the invoice stays; the phone still follows', /Smith & Sons/.test(await top()) && /0199/.test(await top()), (await top()).slice(0, 90));
await page.locator('.invoice-doc .inv-logo').click();
await biz.getByLabel('Phone').fill('416-555-0100');
await biz.getByRole('button', { name: 'Done' }).click();
await page.locator('.invoice-modal').getByRole('button', { name: 'Close', exact: true }).click();

// ---- the proposal ----
await page.getByRole('button', { name: 'Quote' }).click();
await page.getByRole('button', { name: 'Client proposal' }).click();
await page.locator('.proposal-doc').waitFor();
check('the proposal has it, with the name', (await logoOn('.proposal-doc')).ok && /Smith Contracting Ltd\..*416-555-0100/.test(await page.locator('.proposal-doc .inv-header').textContent()));
await shot('proposal');
await page.keyboard.press('Escape');
await page.waitForTimeout(200);


// ---- after a restart ----
await page.reload({ waitUntil: 'networkidle' });
await reopenProject(page, 'Paper Test');
await page.getByRole('button', { name: 'Quote' }).click();
await page.getByRole('button', { name: 'Client proposal' }).click();
await page.locator('.proposal-doc').waitFor();
check('after a restart it’s still there', (await logoOn('.proposal-doc')).ok);

// ---- a photo, a see-through logo, a drawing, and off again ----
await page.locator('.proposal-doc .inv-logo').click();
await biz.waitFor();
await give('photo.png', 'image/png', await picture('photo', 1600, 1200));
b = await saved();
check('a big photo is made small enough to save', b.logo.length <= 400_000, `${Math.round(b.logo.length / 1000)} KB, ${b.logo.slice(5, 15)}`);
await give('clear.png', 'image/png', await picture('clear'));
check('a see-through logo stays see-through', (await saved()).logo.startsWith('data:image/png'));
await give('logo.svg', 'image/svg+xml', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 50"><rect x="10" y="10" width="160" height="30" fill="#1f5b41"/></svg>'));
check('an SVG works', (await saved()).logo.startsWith('data:image/png') && (await biz.getByRole('alert').count()) === 0);
await biz.getByRole('button', { name: 'Remove logo' }).click();
b = await saved();
check('Remove logo takes only the logo', b.logo === '' && b.name === 'Smith Contracting Ltd.');
await biz.getByRole('button', { name: 'Done' }).click();
check('the box to add one is back', await page.locator('.proposal-doc').getByRole('button', { name: 'Add your logo' }).isVisible());

await browser.close();
console.log('errors:', errors.length ? errors : 'none');
process.exit(errors.length ? 1 : 0);
