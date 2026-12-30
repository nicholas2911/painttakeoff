/* Windows over windows, and the cards beside the plan: what's opened last is
 * on top, Tab stays in it, Esc closes only it, and Close is always in sight.
 *   WINDOW_SHOTS=dir node windows-app.mjs */
import { chromium } from './browser.mjs';
import { chromePath } from './chrome.mjs';
import { reopenProject } from './helpers.mjs';

const errors = [];
const check = (n, ok, d = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? `  (${d})` : ''}`); if (!ok) errors.push(n); };
const [W, H] = [1224, 792];
/** Sheets full of words, so the lists are long. `more` adds a few walls. */
function plan(sheets, more, id) {
  const objs = ['<< /Type /Catalog /Pages 2 0 R >>', `<< /Type /Pages /Count ${sheets} /Kids [${Array.from({ length: sheets }, (_, i) => `${4 + i * 2} 0 R`).join(' ')}] >>`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
  for (let i = 0; i < sheets; i++) {
    const body = ['2 w 100 100 1000 600 re S', ...Array.from({ length: 24 }, (_, k) => `BT /F1 10 Tf ${140 + (k % 4) * 230} ${640 - Math.floor(k / 4) * 85} Td (ROOM ${i + 1}${String(k).padStart(2, '0')}) Tj ET`),
      ...(more ? Array.from({ length: 14 }, (_, k) => `3 w ${130 + (k % 7) * 140} ${k < 7 ? 610 : 270} m ${200 + (k % 7) * 140} ${k < 7 ? 610 : 270} l S`) : [])].join('\n');
    objs.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Contents ${5 + i * 2} 0 R /Resources << /Font << /F1 3 0 R >> >> >>`, `<< /Length ${body.length} >>\nstream\n${body}\nendstream`);
  }
  let out = '%PDF-1.4\n';
  const at = objs.map((o, i) => { const p = out.length; out += `${i + 1} 0 obj\n${o}\nendobj\n`; return p; });
  const x = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${at.map((p) => `${String(p).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R /ID [<${id.padEnd(32, '0')}> <${id.padEnd(32, '0')}>] >>\nstartxref\n${x}\n%%EOF`;
  return Buffer.from(out, 'latin1');
}
const pdf = (name, buffer) => ({ name, mimeType: 'application/pdf', buffer });
const browser = await chromium.launch({ executablePath: chromePath() });
const page = await browser.newPage({ viewport: { width: 1300, height: 700 } });
page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
page.setDefaultTimeout(8000);
await page.goto(process.env.PT_URL ?? 'http://localhost:5199/', { waitUntil: 'networkidle' });
await page.evaluate(() => { localStorage.clear(); localStorage.setItem('pt:v1:tools-on', JSON.stringify(['walls', 'hvac'])); });
await page.reload({ waitUntil: 'networkidle' });
await page.locator('.big-open-button').click();
const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: 'Pick the plan PDF' }).click()]);
await fc.setFiles([pdf('Rooms.pdf', plan(6, false, 'aa'))]);
await page.getByRole('button', { name: 'Create project' }).click();
await page.locator('.picker-footer .go-button').click();
await page.locator('.toolbar').waitFor();
await page.evaluate(() => {
  const key = JSON.parse(localStorage.getItem('pt:v1:projects'))[0].fingerprint;
  localStorage.setItem(`pt:v1:measure:${key}:1`, JSON.stringify([{ id: 'w', kind: 'length', purpose: 'wall', label: 'Wall 1', points: [{ x: 100, y: 100 }, { x: 700, y: 100 }], totalMeters: 20, wallHeightM: 2.4, createdAt: 1 }]));
});
await page.reload({ waitUntil: 'networkidle' });
await reopenProject(page);
const settle = (ms = 200) => page.waitForTimeout(ms);
const shot = async (n) => { if (process.env.WINDOW_SHOTS) { await settle(350); await page.screenshot({ path: `${process.env.WINDOW_SHOTS}/windows-${n}.png` }); } };
/** Is this what a click in its middle would land on? */
const onTop = (sel) => page.locator(sel).evaluate((e) => { const r = e.getBoundingClientRect(); const at = document.elementFromPoint((r.left + r.right) / 2, (Math.max(0, r.top) + Math.min(innerHeight, r.bottom)) / 2); return e.contains(at); });
const tabsStay = async (sel, n = 60) => { for (let i = 0; i < n; i++) { await page.keyboard.press(i > n / 2 ? 'Shift+Tab' : 'Tab'); if (!(await page.evaluate((s) => !!document.activeElement?.closest(s), sel))) return `left it after ${i + 1}`; } return ''; };

await page.locator('.tool-tabs').getByRole('tab', { name: 'Walls & Ceilings', exact: true }).click();
await settle();
await page.keyboard.press('q');
const est = page.locator('[aria-label="Walls & Ceilings estimate"]');
await est.waitFor();
check('an estimate: Tab stays in it', (await tabsStay('[aria-label="Walls & Ceilings estimate"]')) === '', await tabsStay('[aria-label="Walls & Ceilings estimate"]'));
await est.getByRole('button', { name: 'Price by floor or unit…' }).click();
await page.locator('.areas-modal').waitFor();
check('Floors and units opens over the estimate', await onTop('.areas-modal'));
check('…and Tab stays in it', (await tabsStay('.areas-modal')) === '');
await shot('areas');
await page.keyboard.press('Escape');
await settle();
check('…Esc closes it, not the estimate', (await page.locator('.areas-modal').count()) === 0 && (await est.count()) === 1);
await est.getByRole('button', { name: /^Rates/ }).first().click();
await page.locator('.pricebook-modal').waitFor();
check('the rates say they’re for every job', /for every job/.test(await page.locator('.pricebook-modal .modal-title').textContent()));
await page.getByRole('button', { name: 'Supplier prices…' }).click();
await page.locator('.supplier-modal').waitFor();
await page.getByRole('button', { name: '+ Add a supplier' }).click();
await page.getByRole('dialog', { name: 'Add a supplier' }).getByLabel('Name').fill('Example Supply');
await page.keyboard.press('Enter');
await page.locator('.supplier-compare').waitFor();
check('Supplier prices opens over the rates', await onTop('.supplier-modal'));
check('…and Tab stays in it', (await tabsStay('.supplier-modal')) === '');
await shot('supplier');
{
  const line = page.locator('.suppliers-window tr[data-path]', { hasText: '½ in. regular' }).first();
  await line.locator('input').fill('15.37');
  await line.locator('input').press('Enter');
  await line.getByRole('button', { name: /^Use/ }).click();
  await settle();
  check('Use inside a plan changes the rate behind it', /\$15\.37.*from Example Supply/.test(await line.locator('.supplier-yours').textContent()) && (await page.locator('.pricebook-modal input').evaluateAll((l) => l.some((i) => i.value === '15.37'))));
}
await page.keyboard.press('Escape');
await settle();
check('…Esc closes it, not the rates', (await page.locator('.supplier-modal').count()) === 0 && (await page.locator('.pricebook-modal').count()) === 1);
await page.keyboard.press('Escape');
await page.keyboard.press('Escape');
await settle();

// The cards beside the plan, in a low window with long lists.
const drop = async (name, buffer) => {
  const dt = await page.evaluateHandle(({ b64, name }) => { const d = new DataTransfer(); d.items.add(new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], name, { type: 'application/pdf' })); return d; }, { b64: buffer.toString('base64'), name });
  await page.dispatchEvent('body', 'drop', { dataTransfer: dt });
  await page.getByRole('button', { name: /newer version/ }).click();
  await page.getByRole('button', { name: 'Swap it in' }).click();
};
await drop('Rooms 2.pdf', plan(6, true, 'bb'));
const changed = page.getByRole('region', { name: 'What changed' });
await changed.waitFor();
await page.waitForFunction(() => !/Comparing/.test(document.querySelector('.changes-card')?.textContent ?? 'Comparing'), null, { timeout: 20000 });
await page.locator('.page-input').focus();
await page.keyboard.press('Control+f');
const find = page.getByRole('search', { name: 'Find words' });
await find.waitFor();
check('Ctrl+F works from the page number box', await find.getByLabel('Words to find').evaluate((e) => e === document.activeElement));
await page.keyboard.type('room');
await page.waitForFunction(() => { const t = document.querySelector('.find-card [role=status]')?.textContent ?? ''; return /144 found/.test(t) && !/still/.test(t); }, null, { timeout: 15000 });
await settle();
await shot('cards');
const [a, b] = [await find.boundingBox(), await changed.boundingBox()];
check('the two cards sit side by side', a.x >= b.x + b.width || b.x >= a.x + a.width || a.y >= b.y + b.height || b.y >= a.y + a.height, JSON.stringify([a, b]));
for (const [name, card] of [['Find words', find], ['What changed', changed]]) {
  const close = card.getByRole('button', { name: 'Close' });
  const inside = async () => { const c = await close.boundingBox(); const v = await page.locator('.viewer').boundingBox(); return c.y + c.height <= v.y + v.height && (await close.evaluate((e) => { const r = e.getBoundingClientRect(); return e.contains(document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2)); })); };
  check(`${name}: Close is in sight under a long list`, await inside());
}
const scrolls = await find.locator('.ch-sheets').evaluate((e) => e.scrollHeight > e.clientHeight + 20);
check('…because the list scrolls on its own', scrolls);
await page.mouse.click(1200, 600);
await page.keyboard.press('Escape');
await settle();
check('after a click on the plan, Esc closes the search', (await find.count()) === 0 && (await changed.count()) === 1);
await page.keyboard.press('Escape');
await settle();
check('…and once more, the changes', (await changed.count()) === 0);

console.log(errors.length ? `\n${errors.length} FAILED:\n` + errors.join('\n') : '\nALL PASS');
await browser.close();
process.exit(errors.length ? 1 : 0);
