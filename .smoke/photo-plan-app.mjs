/* A photo or picture of a drawing opened as a plan.
 *   node photo-plan-app.mjs [--url=] */
import { chromium } from './browser.mjs';
import { chromePath } from './chrome.mjs';
import { reopenProject } from './helpers.mjs';
const URL_ = process.argv.find((a) => a.startsWith('--url='))?.slice(6) ?? 'http://localhost:5199/';
const fails = [];
const check = (n, ok, d = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d !== '' ? `  (${d})` : ''}`); if (!ok) fails.push(n); };
const browser = await chromium.launch({ executablePath: chromePath() });
const p = await browser.newPage({ viewport: { width: 1440, height: 900 } });
p.setDefaultTimeout(12000);
const errs = [];
p.on('pageerror', (e) => errs.push(e.message));
await p.goto(URL_, { waitUntil: 'networkidle' });
/** A drawing on see-through paper: red at the left, a blue line across. */
const picture = (type, w, h) => p.evaluate(async ([type, w, h]) => {
  const c = Object.assign(document.createElement('canvas'), { width: w, height: h });
  const g = c.getContext('2d');
  g.fillStyle = '#f00'; g.fillRect(0, 0, w * 0.2, h);
  g.fillStyle = '#00f'; g.fillRect(w * 0.3, h * 0.5 - 6, w * 0.4, 12);
  const b = await new Promise((r) => c.toBlob(r, type));
  return btoa([...new Uint8Array(await b.arrayBuffer())].map((x) => String.fromCharCode(x)).join(''));
}, [type, w, h]);
const file = async (name, type, w, h) => ({ name, mimeType: type, buffer: Buffer.from(await picture(type, w, h), 'base64') });
const pick = async (button, files) => { const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.getByRole('button', { name: button }).first().click()]); await fc.setFiles(files); };
const toast = async (re) => p.waitForFunction((s) => new RegExp(s).test(document.body.innerText), re.source, { timeout: 5000 }).then(() => true, () => false);
const at = (fx, fy) => p.evaluate(([fx, fy]) => { const c = document.querySelector('.pdf-canvas'); if (!c?.width) return ''; return [...c.getContext('2d').getImageData(Math.round(c.width * fx), Math.round(c.height * fy), 1, 1).data].slice(0, 3).map((v) => Math.round(v / 255)).join(); }, [fx, fy]);

await p.locator('.big-open-button').click();
await pick('Pick the plan (PDF or photo)', [{ name: 'IMG_1.heic', mimeType: 'image/heic', buffer: Buffer.from('not a picture') }]);
check('an iPhone photo it can’t read: says what to do', await toast(/iPhone photo in a format/));
check('…and nothing is added', (await p.locator('.np-file-row').count()) === 0);
await pick('Pick the plan (PDF or photo)', [await file('Washroom drains.png', 'image/png', 2000, 1250)]);
check('says a photo has no scale', await toast(/A photo has no scale/));
check('the picture names the project', (await p.inputValue('.np-input.big')) === 'Washroom drains');
await pick('Add another file', [await file('page 2.jpg', 'image/jpeg', 900, 1400)]);
await p.locator('.np-file-row').nth(1).waitFor();
check('a second picture joins it', (await p.locator('.np-file-row').count()) === 2);
await p.getByRole('button', { name: 'Create project' }).click();
await p.locator('.picker-footer .go-button').click();
await p.locator('.toolbar').waitFor();
const drawn = await p.waitForFunction(() => { const c = document.querySelector('.pdf-canvas'); if (!c?.width) return false; const d = c.getContext('2d').getImageData(Math.round(c.width * 0.05), Math.round(c.height * 0.5), 1, 1).data; return d[0] > 200 && d[1] < 60; }).then(() => true, () => false);
check('it opens like a plan, see-through parts white', drawn && (await at(0.5, 0.5)) === '0,0,1' && (await at(0.5, 0.2)) === '1,1,1', `${await at(0.05, 0.5)} ${await at(0.5, 0.5)} ${await at(0.5, 0.2)}`);
const shape = await p.evaluate(() => { const c = document.querySelector('.pdf-canvas'); return c.width / c.height; });
check('…its shape kept', Math.abs(shape - 1.6) < 0.01, shape.toFixed(3));
check('two pages', /2/.test(await p.locator('.page-label').textContent()));
await p.waitForTimeout(800);
await p.reload({ waitUntil: 'networkidle' });
await reopenProject(p).catch(() => {});
check('it’s still there after closing the app', await p.waitForFunction(() => { const c = document.querySelector('.pdf-canvas'); if (!c?.width) return false; const d = c.getContext('2d').getImageData(Math.round(c.width * 0.05), Math.round(c.height * 0.5), 1, 1).data; return d[0] > 200 && d[1] < 60; }).then(() => true, () => false));
check('no page errors', errs.length === 0, errs.join(' | '));
await browser.close();
console.log(fails.length ? `\n${fails.length} FAILED` : '\nALL PASS');
process.exitCode = fails.length ? 1 : 0;
