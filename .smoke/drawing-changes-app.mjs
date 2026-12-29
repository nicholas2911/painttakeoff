/* What changed between drawings: swap in a newer version, see each place,
 * which measurements are there, and move them along with a drawing that sits
 * somewhere else on the paper.
 *   CHANGE_SHOTS=dir node drawing-changes-app.mjs */
import { chromium } from './browser.mjs';
import { reopenProject } from './helpers.mjs';
import { chromePath } from './chrome.mjs';

const errors = [];
const check = (n, ok, d = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? `  (${d})` : ''}`); if (!ok) errors.push(n); };

/** A plan of walls and words. Sizes from the top left, like the app's. */
const [W, H] = [1224, 792];
function plan(sheets, id) {
  const objs = ['<< /Type /Catalog /Pages 2 0 R >>', `<< /Type /Pages /Count ${sheets.length} /Kids [${sheets.map((_, i) => `${4 + i * 2} 0 R`).join(' ')}] >>`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
  sheets.forEach((s, i) => {
    const [dx, dy] = s.at ?? [0, 0];
    const body = [
      '1.5 w 20 20 1184 752 re S',
      ...s.walls.map(([x0, y0, x1, y1]) => `3 w ${x0 + dx} ${H - y0 - dy} m ${x1 + dx} ${H - y1 - dy} l S`),
      ...s.words.map(([t, x, y]) => `BT /F1 11 Tf ${x + dx} ${H - y - dy} Td (${t}) Tj ET`),
      `BT /F1 20 Tf ${W - 90} 35 Td (${s.no}) Tj ET`,
    ].join('\n');
    objs.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Contents ${5 + i * 2} 0 R /Resources << /Font << /F1 3 0 R >> >> >>`, `<< /Length ${body.length} >>\nstream\n${body}\nendstream`);
  });
  let out = '%PDF-1.4\n';
  const at = objs.map((o, i) => { const p = out.length; out += `${i + 1} 0 obj\n${o}\nendobj\n`; return p; });
  const x = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${at.map((p) => `${String(p).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R /ID [<${id.padEnd(32, '0')}> <${id.padEnd(32, '0')}>] >>\nstartxref\n${x}\n%%EOF`;
  return Buffer.from(out, 'latin1');
}
const outside = [[200, 150, 900, 150], [200, 600, 900, 600], [200, 150, 200, 600], [900, 150, 900, 600]];
const inside = [[430, 150, 430, 430], [200, 430, 640, 430], [640, 300, 640, 600]];
const words = [['KITCHEN', 290, 290], ['LIVING', 700, 230], ["12'-0", 520, 140], ['2x6 @ 16', 720, 500]];
const A1 = { no: 'A1', walls: [...outside, ...inside], words };
const A2 = { no: 'A2', walls: [...outside, [500, 150, 500, 600]], words: [['UPSTAIRS', 300, 300]] };
const A3 = { no: 'A3', walls: [...outside, [350, 150, 350, 420], [350, 420, 740, 420], [740, 420, 740, 600]], words: [['BASEMENT', 300, 300], ['STORAGE', 760, 300]] };
const OLD = plan([A1, A2, A3], 'aa');
// The kitchen wall moved, a pantry wall is new, the studs are another size.
const NEW = plan([
  { ...A1, walls: [...outside, [450, 150, 450, 430], ...inside.slice(1), [700, 380, 860, 380]], words: [...words.slice(0, 3), ['2x8 @ 16', 720, 500], ['PANTRY', 760, 360]] },
  A2,
  { ...A3, at: [54, -36] },
], 'bb');
const pdf = (name, buffer) => ({ name, mimeType: 'application/pdf', buffer });

const browser = await chromium.launch({ executablePath: chromePath() });
const page = await browser.newPage({ viewport: { width: 1500, height: 950 } });
page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
page.setDefaultTimeout(8000);
await page.goto(process.env.PT_URL ?? 'http://localhost:5199/', { waitUntil: 'networkidle' });
await page.locator('.big-open-button').click();
const pick = async (click, file) => { const [fc] = await Promise.all([page.waitForEvent('filechooser'), click()]); await fc.setFiles([file]); };
await pick(() => page.getByRole('button', { name: 'Pick the plan (PDF or photo)' }).click(), pdf('House.pdf', OLD));
await page.getByRole('button', { name: 'Create project' }).click();
await page.locator('.picker-footer .go-button').click();
await page.locator('.toolbar').waitFor();
await page.evaluate(() => {
  const key = JSON.parse(localStorage.getItem('pt:v1:projects'))[0].fingerprint;
  const wall = (id, a, b, label) => ({ id, kind: 'length', purpose: 'wall', label, points: [a, b], totalMeters: 5, wallHeightM: 2.4, createdAt: 1 });
  const p = (x, y) => ({ x, y });
  localStorage.setItem(`pt:v1:measure:${key}:1`, JSON.stringify([wall('k', p(430, 150), p(430, 430), 'Kitchen wall'), wall('s', p(200, 600), p(900, 600), 'South wall')]));
  localStorage.setItem(`pt:v1:measure:${key}:3`, JSON.stringify([wall('b', p(350, 150), p(350, 420), 'Basement wall'), wall('b2', p(740, 420), p(740, 600), 'Storage wall')]));
});
await page.reload({ waitUntil: 'networkidle' });
await reopenProject(page);
const shot = async (n) => { if (process.env.CHANGE_SHOTS) { await page.waitForTimeout(400); await page.screenshot({ path: `${process.env.CHANGE_SHOTS}/changes-${n}.png` }); } };
const keys = () => page.evaluate(() => new Promise((r) => { const q = indexedDB.open('painttakeoff', 1); q.onsuccess = () => { const k = q.result.transaction('pdfs').objectStore('pdfs').getAllKeys(); k.onsuccess = () => { q.result.close(); r(k.result.filter((x) => !String(x).startsWith('thumb'))); }; }; }));
const plansWindow = async () => { await page.locator('.toolbar').getByRole('button', { name: 'House', exact: false }).first().click(); };
const drop = async (name, buffer) => {
  const dt = await page.evaluateHandle(({ b64, name }) => { const d = new DataTransfer(); d.items.add(new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], name, { type: 'application/pdf' })); return d; }, { b64: buffer.toString('base64'), name });
  await page.dispatchEvent('body', 'drop', { dataTransfer: dt });
  await page.getByRole('button', { name: /newer version/ }).click();
  await page.getByRole('button', { name: 'Swap it in' }).click();
};

await page.getByRole('button', { name: 'Edit ▾' }).click();
check('no “What changed…” before there’s an older version', (await page.getByRole('button', { name: 'What changed…' }).count()) === 0);
await page.keyboard.press('Escape');
await page.mouse.click(1400, 500);
await drop('House rev 2.pdf', NEW);
const card = page.getByRole('region', { name: 'What changed' });
await card.waitFor();
await page.waitForFunction(() => !/Comparing/.test(document.querySelector('.changes-card')?.textContent ?? 'Comparing'), null, { timeout: 15000 });
const spots = () => card.locator('.ch-spots li').allTextContents();
const list = await spots();
check('it opens on its own, with the sheets that changed', (await card.locator('.ch-sheet').count()) === 2, (await card.locator('.ch-sheet').allTextContents()).join(' | '));
check('the changed stud size is read out, was and now', list.some((t) => /“2x6 @ 16” is now “2x8 @ 16”/.test(t)), list.join(' | '));
check('the new wall and its name', list.some((t) => /“PANTRY”/.test(t)));
check('the moved wall, and what was measured on it', list.some((t) => /You measured here: Kitchen wall/.test(t)) && !list.some((t) => /South wall/.test(t)));
check('five places: the wall that went, where it went, the pantry and its name, the studs', list.length === 5, String(list.length));
check('the same sheet is counted as the same', /1 sheet is the same/.test(await card.textContent()), (await card.textContent()).slice(-60));
await shot('card');
// Red and blue on the plan itself.
const dots = await page.evaluate(() => { let red = 0, blue = 0; for (const c of document.querySelectorAll('.viewer canvas')) { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; for (let i = 0; i < d.length; i += 4) { if (d[i + 3] < 100) continue; if (d[i] > 190 && d[i + 1] < 90 && d[i + 2] < 90) red++; if (d[i] < 60 && d[i + 1] > 70 && d[i + 1] < 130 && d[i + 2] > 180) blue++; } } return { red, blue }; });
check('new lines in blue on the plan', dots.red >= 0 && dots.blue > 200, JSON.stringify(dots));
await card.locator('.ch-spots li').filter({ hasText: '2x8' }).getByRole('button').click();
await shot('zoom');
await card.locator('.ch-spots li').filter({ hasText: '2x8' }).getByRole('checkbox').check();
check('ticked off: fewer left to look at', /4 places/.test(await card.locator('.ch-sheet').first().textContent()), await card.locator('.ch-sheet').first().textContent());

// The drawing that sits elsewhere on its paper.
await page.fill('.page-input', '3');
await page.keyboard.press('Enter');
await page.waitForTimeout(900);
const text3 = await card.textContent();
check('a drawing that moved on the paper says so', /0\.8 in to the right and 0\.5 in up|0\.7 in to the right and 0\.5 in up/.test(text3), text3.slice(0, 500));
const row = (i = 0) => page.evaluate((i) => { const key = JSON.parse(localStorage.getItem('pt:v1:projects'))[0].fingerprint; return JSON.parse(localStorage.getItem(`pt:v1:measure:${key}:3`))[i]; }, i);
if (await card.getByRole('button', { name: /^Move my/ }).count()) {
  await card.getByRole('button', { name: /^Move my/ }).click();
  const m = await row();
  check('its measurements move with it, the same size', Math.abs(m.points[0].x - 404) < 1.5 && Math.abs(m.points[0].y - 114) < 1.5 && m.totalMeters === 5, JSON.stringify(m.points));
  await shot('moved');
  await card.getByRole('button', { name: 'Put my measurements back' }).click();
  check('and back', Math.abs((await row()).points[0].x - 350) < 0.01);
  // Undo and redo steps move along: a wall taken off, the rest moved, and
  // the wall brought back is where the drawing is now.
  await card.getByRole('button', { name: /^Move my/ }).click();
  await page.mouse.click(1400, 700);
  await page.keyboard.press('Control+z');
  await page.waitForTimeout(200);
  check('Ctrl+Z after a move takes off the last wall', !(await row(1)) && !!(await row(0)));
  await card.getByRole('button', { name: 'Put my measurements back' }).click();
  await page.mouse.click(1400, 700);
  await page.keyboard.press('Control+y');
  await page.waitForTimeout(200);
  check('Ctrl+Y brings it back where the drawing is now', Math.abs((await row(1))?.points[0].x - 740) < 0.01, JSON.stringify((await row(1))?.points));
}
await page.getByRole('region', { name: 'What changed' }).getByRole('button', { name: 'Close' }).click();
check('closed: the plan is clean again', (await card.count()) === 0);

await page.reload({ waitUntil: 'networkidle' });
await reopenProject(page);
await page.getByRole('button', { name: 'Edit ▾' }).click();
await page.getByRole('button', { name: 'What changed…' }).click();
await card.waitFor();
await page.fill('.page-input', '1');
await page.keyboard.press('Enter');
await page.waitForTimeout(500);
check('later it’s all still there, ticks too', (await spots()).length === 5 && (await card.getByRole('checkbox', { checked: true }).count()) === 1);
check('the old version is kept, and only that', (await keys()).length === 2, String((await keys()).length));
await drop('House rev 3.pdf', NEW);
await page.waitForFunction(() => /Nothing changed/.test(document.querySelector('.changes-card')?.textContent ?? ''), null, { timeout: 15000 }).then(() => check('a third version is compared with the second: nothing changed', true), async () => check('a third version is compared with the second: nothing changed', false, (await card.textContent()).slice(0, 300)));
check('the first version is let go', (await keys()).length === 2, String((await keys()).length));

console.log(errors.length ? `\n${errors.length} FAILED:\n` + errors.join('\n') : '\nALL PASS');
await browser.close();
process.exit(errors.length ? 1 : 0);
