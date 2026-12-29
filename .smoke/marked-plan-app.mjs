/* The marked-up plan, in the app: Edit > Save marked-up plan… saves a PDF
 * whose sheets are the drawing with the measurements coloured in where they
 * were drawn (also on a sheet turned by the user), a key underneath, and no
 * prices. Read back with pdf.js and checked pixel by pixel.
 *   MARKED_SHOTS=dir node marked-plan-app.mjs   (saves the sheets as PNG) */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from './browser.mjs';
import { openPdf, reopenProject, skipDoubleCheck } from './helpers.mjs';
import { H, SYMBOL_A as PLUGS, W, writeSymbolPlan } from './symbol-plan.mjs';

const errors = [];
const check = (n, ok, d = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? `  (${d})` : ''}`); if (!ok) errors.push(n); };
const PDF = path.join(os.tmpdir(), 'pt-marked.pdf');
writeSymbolPlan(PDF, 'POWER PLAN');
const browser = await chromium.launch({ executablePath: (await import('./chrome.mjs')).chromePath() });
const page = await browser.newPage({ viewport: { width: 1500, height: 950 } });
page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
page.on('dialog', (d) => d.accept());
await page.goto(process.env.PT_URL ?? 'http://localhost:5199/', { waitUntil: 'networkidle' });
await page.evaluate(() => { localStorage.clear(); localStorage.setItem('pt:v1:tools-on', JSON.stringify(['walls', 'electrical'])); });
await page.reload({ waitUntil: 'networkidle' });
await openPdf(page, PDF);
await page.selectOption('.preset-select', '1:100');
await page.waitForSelector('.modal');
await skipDoubleCheck(page);
await page.waitForTimeout(600);

const openWindow = async () => {
  await page.getByRole('button', { name: 'Edit ▾' }).click();
  await page.getByRole('button', { name: 'Save marked-up plan…' }).click();
  await page.locator('.marked-modal').waitFor({ timeout: 3000 });
};
await openWindow();
check('with nothing measured it says so, and can’t save', /Nothing is measured yet/.test(await page.locator('.marked-modal').textContent()) && (await page.locator('.marked-modal').getByRole('button', { name: 'Save as PDF' }).isDisabled()));
await page.keyboard.press('Escape');
await page.waitForTimeout(200);
check('Esc closes it', (await page.locator('.marked-modal').count()) === 0);

// One of everything on sheet 1; a wall and a count on sheet 2, turned 90°.
const plugs = PLUGS.map((s) => s.map(([x, y]) => ({ x, y: H - y })));
await page.evaluate(({ W, H, plugs }) => {
  const fp = Object.keys(localStorage).find((k) => k.startsWith('pt:v1:scale')) ?? '';
  const projects = JSON.parse(localStorage.getItem('pt:v1:projects'));
  const key = projects[0].fingerprint;
  const c = document.createElement('canvas');
  c.width = 400; c.height = Math.round((400 * H) / W);
  const x = c.getContext('2d');
  x.fillStyle = 'rgba(13,138,79,0.35)';
  x.fillRect(0.6 * c.width, 0.6 * c.height, 0.2 * c.width, 0.2 * c.height);
  const at = Date.now();
  const wall = { id: 'w1', kind: 'length', purpose: 'wall', label: 'North wall', points: [{ x: W * 0.1, y: H * 0.5 }, { x: W * 0.4, y: H * 0.5 }], totalMeters: 6, wallHeightM: 2.4, createdAt: at };
  localStorage.setItem(`pt:v1:measure:${key}:1`, JSON.stringify([
    wall,
    { id: 'c1', kind: 'ceiling', label: 'Ceiling 1', points: [{ x: W * 0.1, y: H * 0.6 }, { x: W * 0.3, y: H * 0.6 }, { x: W * 0.3, y: H * 0.8 }, { x: W * 0.1, y: H * 0.8 }], areaM2: 20, perimeterM: 18, createdAt: at },
    { id: 'a1', kind: 'area', label: 'Kitchen', floorAreaM2: 15, perimeterM: 16, wallHeightM: 2.4, wallAreaM2: 38, cutouts: [], maskDataUrl: c.toDataURL(), maskRect: { qx: 0, qy: 0, qw: W, qh: H }, createdAt: at },
    { id: 'o1', kind: 'opening', label: 'D1', openType: 'door', point: { x: W * 0.2, y: H * 0.5 }, sfM2: 1.95, assignedTo: 'w1', createdAt: at },
    { id: 'n1', kind: 'count', label: 'Duplex receptacle', points: plugs[0], countAs: 'none', createdAt: at },
    { id: 'e1', kind: 'length', purpose: 'circuit', label: 'Circuit 1', points: [{ x: W * 0.5, y: H * 0.9 }, { x: W * 0.9, y: H * 0.9 }], totalMeters: 9, createdAt: at },
  ]));
  localStorage.setItem(`pt:v1:measure:${key}:2`, JSON.stringify([{ ...wall, id: 'w2', label: 'Upstairs wall' }, { id: 'n2', kind: 'count', label: 'Duplex receptacle', points: plugs[1], countAs: 'none', createdAt: at },
    // A room kept as a picture of only its own part of the sheet.
    { id: 'a2', kind: 'area', label: 'Bedroom', floorAreaM2: 15, perimeterM: 16, wallHeightM: 2.4, wallAreaM2: 38, cutouts: [], maskDataUrl: (() => { const t = document.createElement('canvas'); t.width = 80; t.height = 40; const g = t.getContext('2d'); g.fillStyle = 'rgba(13,138,79,0.35)'; g.fillRect(0, 0, 80, 40); return t.toDataURL(); })(), maskRect: { qx: 0.7 * W, qy: 0.1 * H, qw: 0.2 * W, qh: 0.1 * H }, createdAt: at }]));
  localStorage.setItem(`pt:v1:pageprops:${key}`, JSON.stringify({ 2: { rotate: 90, label: 'Second floor' } }));
  return fp;
}, { W, H, plugs });
await page.reload({ waitUntil: 'networkidle' });
await reopenProject(page);
await page.waitForTimeout(800);

/** Save, and draw the PDF's sheets back in the browser's own pdf.js-free way:
 *  each is one JPEG, so pull those out. */
const save = async () => {
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.locator('.marked-modal').getByRole('button', { name: 'Save as PDF' }).click()]);
  const bytes = fs.readFileSync(await dl.path());
  const { getDocument } = await import('../app/node_modules/pdfjs-dist/legacy/build/pdf.mjs');
  const doc = await getDocument({ data: new Uint8Array(bytes), verbosity: 0 }).promise;
  const sheets = [];
  for (let i = 1; i <= doc.numPages; i++) { const v = (await doc.getPage(i)).getViewport({ scale: 1 }); sheets.push({ w: v.width, h: v.height }); }
  await doc.destroy();
  let at = 0;
  for (const s of sheets) {
    const head = bytes.indexOf('/Subtype /Image', at);
    const from = bytes.indexOf('stream\n', head) + 7;
    const len = Number(/\/Length (\d+)/.exec(bytes.subarray(head, from).toString('latin1'))[1]);
    s.jpeg = bytes.subarray(from, from + len);
    at = from + len;
  }
  return { file: dl.suggestedFilename(), size: bytes.length, sheets };
};
/** Colours of a sheet at spots given as shares of the drawing (0–1). */
const colours = (s, drawingH, spots) => page.evaluate(async ({ b64, share, spots }) => {
  const img = new Image();
  img.src = `data:image/jpeg;base64,${b64}`;
  await img.decode();
  const c = document.createElement('canvas');
  c.width = img.naturalWidth; c.height = img.naturalHeight;
  const x = c.getContext('2d');
  x.drawImage(img, 0, 0);
  return spots.map(([sx, sy]) => [...x.getImageData(Math.round(sx * c.width), Math.round(sy * c.height * share), 1, 1).data.slice(0, 3)]);
}, { b64: s.jpeg.toString('base64'), share: drawingH / s.h, spots });
const near = (a, hex) => { const b = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)); return a.every((v, i) => Math.abs(v - b[i]) < 45); };

await openWindow();
const win = page.locator('.marked-modal');
check('both measured sheets are listed and ticked', (await win.locator('.marked-pages input:checked').count()) === 2 && /Second floor/.test(await win.textContent()), (await win.locator('.marked-pages').textContent()).replace(/\s+/g, ' '));
if (process.env.MARKED_SHOTS) await page.screenshot({ path: `${process.env.MARKED_SHOTS}/marked-window.png` });
const all = await save();
check('saves a PDF named after the project', /marked-up-plan\.pdf$/.test(all.file), `${all.file}, ${Math.round(all.size / 1024)} KB`);
check('…a page per sheet, the drawing’s size plus the key', all.sheets.length === 2 && Math.abs(all.sheets[0].w - W) < 1 && all.sheets[0].h > H && all.sheets[0].h < H * 1.2, JSON.stringify(all.sheets.map(({ w, h }) => [w, h])));
check('…the turned sheet is saved turned', Math.abs(all.sheets[1].w - H) < 1 && all.sheets[1].h > W);
check('the window closes when it’s saved', (await win.count()) === 0);
const [wallC, ceilC, roomC, plugC, wireC, blank] = await colours(all.sheets[0], H, [[0.12, 0.5], [0.12, 0.62], [0.62, 0.62], [plugs[0][0].x / W, plugs[0][0].y / H], [0.55, 0.9], [0.95, 0.55]]);
check('the wall is blue where it was drawn', near(wallC, '#1a66cc'), `${wallC}`);
check('the ceiling and room are tinted', ceilC[1] < 235 && ceilC[1] < ceilC[0] && roomC[0] < roomC[1], `${ceilC} / ${roomC}`);
check('the count marks its symbol, the circuit its run; empty paper stays white', Math.min(...plugC) < 160 && Math.min(...wireC) < 200 && Math.min(...blank) > 245, `${plugC} / ${wireC} / ${blank}`);
// 90° clockwise: page point (x, y) is shown at (H − y, x).
const [turnedWall, notWall] = await colours(all.sheets[1], W, [[(H - H * 0.5) / H, (W * 0.12) / W], [0.12, 0.5]]);
check('…and on the turned sheet it turned with the drawing', near(turnedWall, '#1a66cc') && !near(notWall, '#1a66cc'), `${turnedWall} / ${notWall}`);
{
  const t = (x, y) => [(H - H * y) / H, x];
  const [room, beside, opposite] = await colours(all.sheets[1], W, [t(0.72, 0.12), t(0.66, 0.12), t(0.28, 0.88)]);
  const green = (c) => c[1] - c[0] > 25;
  check('…a room’s colour too, on the room itself', green(room) && !green(beside) && !green(opposite), `${room} / ${beside} / ${opposite}`);
}
if (process.env.MARKED_SHOTS) all.sheets.forEach((s, i) => fs.writeFileSync(`${process.env.MARKED_SHOTS}/marked-${i + 1}.jpg`, s.jpeg));

// Only one trade's, only one sheet.
await openWindow();
await win.getByLabel('What to show').selectOption({ label: 'only what Electrical prices' });
await win.locator('.marked-pages input').nth(1).uncheck();
const elec = await save();
const [noWall, circuit] = await colours(elec.sheets[0], H, [[0.12, 0.5], [0.55, 0.9]]);
check('“only what Electrical prices”: the circuit stays, the wall goes', elec.sheets.length === 1 && !near(noWall, '#1a66cc') && Math.min(...circuit) < 200, `${noWall} / ${circuit}`);
if (process.env.MARKED_SHOTS) { fs.writeFileSync(`${process.env.MARKED_SHOTS}/marked-electrical.jpg`, elec.sheets[0].jpeg); }

console.log(errors.length ? `\n${errors.length} FAILED:\n` + errors.join('\n') : '\nALL PASS');
await browser.close();
process.exit(errors.length ? 1 : 0);
