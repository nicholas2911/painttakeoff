/* Count on a plumber's sheet: the same floor drawn twice, toilets with another
 * pipe on each, and what's counted already isn't counted again.
 *   FIX_SHOTS=dir node count-fixtures-app.mjs */
import fs from 'node:fs';
import { checker, launch, newPerson, trade } from './fresh.mjs';
import { openPdf, skipDoubleCheck } from './helpers.mjs';
const { check, done } = checker();
const [W, H] = [1224, 792];
const poly = (pts) => pts.map(([x, y], i) => `${x.toFixed(2)} ${y.toFixed(2)} ${i ? 'l' : 'm'}`).join(' ') + ' S';
const oval = (x, y, a, b, n = 24) => poly(Array.from({ length: n + 1 }, (_, i) => [x + a * Math.cos((i * 2 * Math.PI) / n), y + b * Math.sin((i * 2 * Math.PI) / n)]));
const box = (x, y, w, h) => poly([[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]]);
const toilet = (x, y) => [box(x - 10, y + 12, 20, 9), oval(x, y, 9, 12), oval(x, y, 6, 9), box(x - 4, y + 13, 8, 3)].join('\n');
const at = [[60, 250], [140, 250], [190, 250], [330, 250]];
const plan = (ox, pipes) => [
  '1.4 w', box(ox + 20, 180, 360, 240), '0.6 w', ...[100, 165, 250].map((x) => poly([[ox + x, 180], [ox + x, 300]])), poly([[ox + 20, 300], [ox + 380, 300]]),
  ...at.map(([x, y]) => toilet(ox + x, y)), '0.9 w', ...pipes.map((l) => poly(l.map(([x, y]) => [ox + x, y]))),
].join('\n');
const content = [
  '0 G',
  plan(60, [[[60, 256], [90, 292]], [[140, 261], [120, 340]], [[190, 245], [230, 230], [230, 330]], [[330, 268], [330, 390], [40, 390]]]),
  plan(700, [[[40, 262], [80, 262]], [[140, 240], [152, 200], [152, 185]], [[182, 292], [196, 240]], [[330, 255], [300, 255], [300, 350]]]),
  // Four round lights with a cross, and one plain circle of the same size.
  ...[[120, 600], [200, 600], [280, 600], [360, 600]].map(([x, y]) => [oval(x, y, 8, 8), poly([[x - 5.6, y - 5.6], [x + 5.6, y + 5.6]]), poly([[x - 5.6, y + 5.6], [x + 5.6, y - 5.6]])].join('\n')),
].join('\n');
const objs = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R 5 0 R] /Count 2 >>', `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << >> /Contents 4 0 R >>`, `<< /Length ${content.length} >>\nstream\n${content}\nendstream`, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << >> /Contents 4 0 R >>`];
let pdf = '%PDF-1.4\n';
const offs = objs.map((o, i) => { const n = pdf.length; pdf += `${i + 1} 0 obj\n${o}\nendobj\n`; return n; });
const x0 = pdf.length;
pdf += `xref\n0 6\n0000000000 65535 f \n${offs.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${x0}\n%%EOF\n`;
fs.writeFileSync('.count-fixtures.pdf', pdf, 'latin1');

const browser = await launch();
const page = await newPerson(browser);
await openPdf(page, '.count-fixtures.pdf');
await page.selectOption('.preset-select', '1:48');
await skipDoubleCheck(page);
await trade(page, 'Plumbing');
const card = page.locator('.count-card');
const total = async () => { await page.waitForFunction(() => /\d+ found/.test(document.querySelector('.count-total')?.textContent ?? ''), null, { timeout: 30000 }); return parseInt(await page.locator('.count-total').textContent(), 10); };
const drag = async (x, y, r) => {
  const c = await page.locator('.pdf-canvas').first().boundingBox();
  const p = (a, b) => [c.x + (a / W) * c.width, c.y + ((H - b) / H) * c.height];
  await page.mouse.move(...p(x - r, y + r)); await page.mouse.down(); await page.mouse.move(...p(x, y), { steps: 4 }); await page.mouse.move(...p(x + r, y - r), { steps: 4 }); await page.mouse.up();
  await page.waitForTimeout(300);
  return total();
};
const start = async () => { await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); await page.keyboard.press('v'); await page.getByRole('button', { name: 'Count', exact: true }).click(); await card.waitFor(); };
await start();
const n = await drag(120, 254, 24);
check('every toilet is found, whatever pipe is on it', n === 8, `${n}`);
check('…and it says the floor is on the sheet twice', /same floor more than once/.test(await card.textContent()));
if (process.env.FIX_SHOTS) await page.screenshot({ path: `${process.env.FIX_SHOTS}/count-twice.png` });
await page.getByRole('button', { name: 'Only this drawing (4)' }).click();
await page.waitForTimeout(300);
check('Only this drawing: four are left', (await total()) === 4, `${await total()}`);
check('…and it stops asking', !/same floor more than once/.test(await card.textContent()));
const wide = await card.evaluate((e) => [e.scrollWidth, e.clientWidth, ...[...e.querySelectorAll('button')].filter((b) => b.scrollWidth > b.clientWidth + 1).map((b) => b.textContent)]);
check('nothing on the card is cut off', wide[0] <= wide[1] && wide.length === 2, String(wide));
await page.locator('.count-card select').first().selectOption({ index: 1 }).catch(() => {});

// The same place, counted as something else, isn't counted a second time.
await start();
const lights = await drag(120, 600, 12);
check('four lights', lights === 4, `${lights}`);
await page.keyboard.press('Control+z');
await page.waitForTimeout(300);
const c = await page.locator('.pdf-canvas').first().boundingBox();
await start();
await drag(200, 600, 12);
await page.getByRole('button', { name: 'Keep only the one I boxed' }).click();
await page.waitForTimeout(300);
await start();
const rest = await drag(120, 600, 12);
check('one that is counted already is left out', rest === 3, `${rest}`);
check('…and the card says so', /Left out 1 already counted/.test(await card.textContent()), (await card.textContent()).slice(0, 200));
await start();
const same = await drag(200, 600, 12);
check('boxing one that is counted already counts them all', same === 4, `${same}`);

// The other sheets: what's counted there as something else stays out too.
await page.keyboard.press('Escape');
await page.keyboard.press('Escape');
const goPage = async (n) => { await page.locator('.page-input').fill(String(n)); await page.keyboard.press('Enter'); await page.waitForTimeout(1200); };
const counts = (n) => page.evaluate((n) => { for (const k of Object.keys(localStorage)) if (k.startsWith('pt:v1:measure:') && k.endsWith(`:${n}`)) return JSON.parse(localStorage.getItem(k)).filter((m) => m.kind === 'count').map((m) => m.points.length); return []; }, n);
// Sheet 1: only the lights, counted once.
for (let i = 0; i < 12 && (await counts(1)).length; i++) { await page.keyboard.press('Control+z'); await page.waitForTimeout(150); }
await goPage(2);
await page.selectOption('.preset-select', '1:48').catch(() => {});
await skipDoubleCheck(page).catch(() => {});
await start();
await drag(200, 600, 12);
await page.getByRole('button', { name: 'Keep only the one I boxed' }).click();
await page.waitForTimeout(300);
check('sheet 2: one light counted by itself', String(await counts(2)) === '1', String(await counts(2)));
await page.keyboard.press('Escape');
await page.keyboard.press('Escape');
await goPage(1);
await start();
check('sheet 1: its four lights', (await drag(120, 600, 12)) === 4, String(await counts(1)));
await page.getByRole('button', { name: /^Find it on the other/ }).click();
const said = await page.locator('.toast', { hasText: /on the other sheets|Found \d/ }).textContent({ timeout: 20000 });
check('the other sheet: three more, not the one counted already', /Found 3 more/.test(said) && /Left out 1 already counted/.test(said) && String(await counts(2)) === '1,3', `${said} ${await counts(2)}`);
check('no errors', page.errors.length === 0, page.errors.join(' | '));
await browser.close();
fs.rmSync('.count-fixtures.pdf', { force: true });
done();
