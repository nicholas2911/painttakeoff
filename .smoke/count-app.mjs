/* Count tool, end to end on a generated plan: six circle door tags, three
 * hexagon finish tags with the same text, three light fixtures (circle with an X), walls.
 * Box one circle tag → 6 found (no hexagons, no fixtures); click a marker
 * to remove it, click again to put it back; Stricter / Looser re-run;
 * count as doors → the quote's Doors & frames line carries 6 doors.
 *   node count-app.mjs [--shots] */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from './browser.mjs';
import { openPdf , skipDoubleCheck } from './helpers.mjs';

const EXE = (await import('./chrome.mjs')).chromePath();
const errors = [];
const check = (n, ok, d = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? `  (${d})` : ''}`); if (!ok) errors.push(n); };
const shots = process.argv.includes('--shots');
const here = path.dirname(new URL(import.meta.url).pathname.slice(1));

// ---------- a hand-written PDF ----------
const W = 842, H = 595;
const K = 0.5523;
const circle = (cx, cy, r) =>
  `${cx + r} ${cy} m ${cx + r} ${cy + r * K} ${cx + r * K} ${cy + r} ${cx} ${cy + r} c ` +
  `${cx - r * K} ${cy + r} ${cx - r} ${cy + r * K} ${cx - r} ${cy} c ` +
  `${cx - r} ${cy - r * K} ${cx - r * K} ${cy - r} ${cx} ${cy - r} c ` +
  `${cx + r * K} ${cy - r} ${cx + r} ${cy - r * K} ${cx + r} ${cy} c S`;
const hexagon = (cx, cy, r) => {
  // Stretched, like the finish tags on real sheets (TH-1a).
  const pts = Array.from({ length: 6 }, (_, i) => [cx + 1.6 * r * Math.cos((i * Math.PI) / 3), cy + 0.85 * r * Math.sin((i * Math.PI) / 3)]);
  return `${pts.map(([x, y], i) => `${x.toFixed(2)} ${y.toFixed(2)} ${i ? 'l' : 'm'}`).join(' ')} h S`;
};
const text = (x, y, s, size = 7) => `BT /F1 ${size} Tf ${x.toFixed(2)} ${y.toFixed(2)} Td (${s}) Tj ET`;
const tag = (cx, cy) => `${circle(cx, cy, 8)}\n${text(cx - 4.5, cy - 2.4, 'D1')}`;
const hexTag = (cx, cy) => `${hexagon(cx, cy, 8.5)}\n${text(cx - 4.5, cy - 2.4, 'D1')}`;
const fixture = (cx, cy) => `${circle(cx, cy, 8)}\n${cx - 5.6} ${cy - 5.6} m ${cx + 5.6} ${cy + 5.6} l S\n${cx - 5.6} ${cy + 5.6} m ${cx + 5.6} ${cy - 5.6} l S`;
const tags = [[150, 420], [300, 470], [470, 400], [640, 450], [220, 180], [560, 160]];
const hexes = [[380, 250], [700, 300], [120, 300]];
const fixtures = [[260, 330], [520, 300], [690, 200]];
// The same light with a bar through it (on the emergency circuit, say).
const barred = [[330, 200], [600, 380]];
const content = [
  '0 0 0 RG 3 w',
  '60 60 722 470 re S',
  '420 60 m 420 530 l S',
  '60 290 m 420 290 l S',
  '0.8 w',
  ...tags.map(([x, y]) => tag(x, y)),
  ...hexes.map(([x, y]) => hexTag(x, y)),
  ...fixtures.map(([x, y]) => fixture(x, y)),
  ...barred.map(([x, y]) => `${fixture(x, y)}\n${x - 8} ${y} m ${x + 8} ${y} l S`),
  text(W - 200, 30, 'FLOOR PLAN  1:100', 8),
].join('\n');
const objs = [
  '<< /Type /Catalog /Pages 2 0 R >>',
  '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
  `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>`,
  `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
  '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
];
let pdf = '%PDF-1.4\n';
const offs = [];
objs.forEach((o, i) => { offs.push(pdf.length); pdf += `${i + 1} 0 obj\n${o}\nendobj\n`; });
const xref = pdf.length;
pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offs.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
pdf += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
const PDF = path.join(os.tmpdir(), 'pt-count.pdf');
fs.writeFileSync(PDF, pdf, 'latin1');

// ---------- drive the app ----------
const browser = await chromium.launch({ executablePath: EXE });
const page = await browser.newPage({ viewport: { width: 1500, height: 950 } });
page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
await page.goto('http://localhost:5199/', { waitUntil: 'networkidle' });
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: 'networkidle' });
await openPdf(page, PDF);
await page.selectOption('.preset-select', '1:100');
await page.waitForSelector('.modal');
await skipDoubleCheck(page);

await page.getByRole('button', { name: 'Count', exact: true }).click();
await page.locator('.count-card').waitFor();
check('Count opens with the how-to card', ((await page.locator('.count-card').textContent()) ?? '').includes('Drag a box around'));

const layer = await page.locator('.pdf-canvas').first().boundingBox();
const toScreen = (x, yUp) => [layer.x + (x / W) * layer.width, layer.y + ((H - yUp) / H) * layer.height];
const drag = async (a, b) => {
  await page.mouse.move(a[0], a[1]);
  await page.mouse.down();
  await page.mouse.move((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, { steps: 4 });
  await page.mouse.move(b[0], b[1], { steps: 4 });
  await page.mouse.up();
};
const total = async () => {
  await page.waitForFunction(() => !document.querySelector('.count-card')?.textContent?.includes('Counting…'), null, { timeout: 30000 });
  const t = (await page.locator('.count-total').textContent().catch(() => '')) ?? '';
  return parseInt(t, 10);
};

// Box the first circle tag.
const [tx, ty] = tags[0];
await drag(toScreen(tx - 13, ty + 13), toScreen(tx + 13, ty - 13));
await page.locator('.count-total').waitFor({ timeout: 30000 });
const n0 = await total();
check('finds all 6 circle door tags — not the hexagons or the light fixtures', n0 === 6, `${n0}`);
const stored = await page.evaluate(() => {
  const k = Object.keys(localStorage).find((k) => k.startsWith('pt:v1:measure:'));
  return k ? JSON.parse(localStorage.getItem(k)) : null;
});
const cm = (Array.isArray(stored) ? stored : []).find((m) => m.kind === 'count');
const near = (p, q) => Math.hypot(p.x - q[0], p.y - (H - q[1])) < 4;
check('each point sits on a tag', !!cm && tags.every((t) => cm.points.some((p) => near(p, t))), cm ? JSON.stringify(cm.points.map((p) => [Math.round(p.x), Math.round(p.y)])) : 'none');
if (shots) await page.screenshot({ path: path.join(here, '__count-found.png') });

// Fix the count by hand.
const [rx, ry] = toScreen(...tags[3]);
await page.mouse.click(rx, ry);
check('clicking a marker removes it', (await total()) === 5);
await page.mouse.click(rx, ry);
check('clicking the missed symbol adds it back', (await total()) === 6);
const [fx, fy] = toScreen(...fixtures[0]);
await page.mouse.click(fx, fy);
check('a click anywhere else adds a hand-placed symbol', (await total()) === 7);
await page.mouse.click(fx, fy);
check('…and clicking it again removes it', (await total()) === 6);

// Stricter / Looser re-run the search.
await page.getByRole('button', { name: 'Stricter' }).click();
const nStrict = await total();
check('Stricter keeps the exact copies', nStrict === 6, `${nStrict}`);
await page.getByRole('button', { name: 'Looser' }).click();
const nBack = await total();
check('Looser re-runs back to the default', nBack === 6, `${nBack}`);
await page.getByRole('button', { name: /Keep just the one I boxed/ }).click();
check('…or keep only the boxed one', (await total()) === 1);
check('……and the button goes', (await page.getByRole('button', { name: /Keep just the one/ }).count()) === 0);
await page.getByRole('button', { name: 'Looser' }).click();
await total();
await page.getByRole('button', { name: 'Stricter' }).click();
check('……and searching again finds them all', (await total()) === 6);

// Name it, count as doors.
await page.getByLabel('Count name').fill('Door tags');
await page.getByLabel('Count name').press('Enter');
await page.getByLabel('Count as').selectOption('door');
check('card warns pricing is off until Doors & frames is on', ((await page.locator('.count-card').textContent()) ?? '').includes('pricing is off'));
await page.getByRole('button', { name: 'Done' }).click();
check('Done leaves Count mode', (await page.locator('.count-card').count()) === 0);

// Panel lists it.
if (!(await page.locator('.measure-panel').count())) await page.getByRole('button', { name: /Measurements/ }).click();
await page.waitForSelector('.measure-panel');
const panelText = (await page.locator('.measure-panel').textContent().catch(() => '')) ?? '';
check('panel lists the count with its total', panelText.includes('Door tags') && panelText.includes('× 6'), panelText.slice(0, 200));
check('panel says what it is priced as', panelText.includes('priced as 6 doors'));
await page.locator('.mp-chip', { hasText: 'Counts' }).click();
check('the Counts filter shows the symbol total', ((await page.locator('.mp-filter-note').textContent().catch(() => '')) ?? '').includes('6 symbols'));
await page.locator('.mp-chip').first().click();

// Quote: Doors & frames carries the 6 counted doors.
await page.getByRole('button', { name: 'Quote' }).click();
await page.locator('.quote-modal').waitFor();
await page.locator('.quote-opt-check', { hasText: 'Doors & frames' }).locator('input').check();
const row = page.locator('.quote-cat', { hasText: 'Doors & frames' });
await row.waitFor();
const rowText = (await row.textContent()) ?? '';
check('quote prices the 6 counted doors', rowText.includes('6 doors'), rowText);
await page.getByRole('button', { name: 'Close' }).click();

// Back in Count, clicking an existing marker selects that count.
await page.getByRole('button', { name: 'Count', exact: true }).click();
await page.locator('.count-card').waitFor();
check('the count stays selected when you come back to Count', ((await page.locator('.count-card').textContent()) ?? '').includes('6 found'));
await page.keyboard.press('Escape');
check('Esc lets go of it', ((await page.locator('.count-card').textContent()) ?? '').includes('Drag a box around'));
const [sx, sy] = toScreen(...tags[1]);
await page.mouse.click(sx, sy);
await page.waitForTimeout(200);
check('clicking a saved marker reopens that count', ((await page.locator('.count-card').textContent()) ?? '').includes('6 found'));
check('…without Stricter/Looser (no search to re-run)', (await page.getByRole('button', { name: 'Stricter' }).count()) === 0);
if (shots) await page.screenshot({ path: path.join(here, '__count-card.png') });

// Nearly the same symbol: not counted, but offered.
await page.getByRole('button', { name: 'Delete count' }).click();
const boxAt = async ([x, y]) => drag(toScreen(x - 13, y + 13), toScreen(x + 13, y - 13));
await boxAt(fixtures[0]);
await page.locator('.count-total').waitFor({ timeout: 30000 });
const plain = await total();
check('a light without the bar counts only its own kind', plain === 3, `${plain}`);
const alike = page.locator('.count-alike');
check('the lights with a bar are offered', (await alike.count()) === 1 && ((await alike.first().textContent()) ?? '').includes('+2'), `${await alike.allTextContents()}`);
await page.waitForFunction(() => { const c = document.querySelector('.count-alike canvas'); return c && c.getContext('2d').getImageData(0, 0, c.width, c.height).data.some((v, i) => i % 4 < 3 && v < 100); }, null, { timeout: 10000 }).catch(() => errors.push('no picture on the look-alike'));
if (shots) await page.screenshot({ path: path.join(here, '__count-alike.png') });
await alike.first().click();
const joined = await total();
check('a click adds them', joined === 5 && (await alike.count()) === 0, `${joined}`);
await page.keyboard.press('Control+z');
await page.waitForTimeout(200);
await page.mouse.click(...toScreen(...fixtures[0])); // undo lets go of it: pick it up again
check('and undo takes them out again, back on offer', (await total()) === 3 && (await alike.count()) === 1, `${await total()}`);

// An empty box finds nothing and says so.
await page.getByRole('button', { name: 'Delete count' }).click();
await drag(toScreen(700, 520), toScreen(740, 480));
await page.locator('.toast', { hasText: 'Nothing to count' }).waitFor({ timeout: 20000 }).catch(() => {});
check('an empty box says there is nothing to count', ((await page.locator('.toast').textContent().catch(() => '')) ?? '').includes('Nothing to count'));

await browser.close();
console.log('errors:', errors.length ? errors : 'none');
process.exit(errors.length ? 1 : 0);
