/* Copy a job, two sheets side by side, and sheet numbers that can be clicked.
 *   BESIDE_SHOTS=dir node beside-app.mjs */
import fs from 'node:fs';
import { checker, launch, line, newPerson, openSample, trade, words } from './fresh.mjs';
import { openPdf } from './helpers.mjs';
import { sheetPdf } from './sheet-pdf.mjs';

const { check, done } = checker();
const rows = JSON.parse(fs.readFileSync('accepted-prices.json', 'utf8'));
const DIR = process.env.BESIDE_SHOTS;
const shot = async (page, n) => { if (DIR) { await page.waitForTimeout(400); await page.screenshot({ path: `${DIR}/beside-${n}.png` }); } };
const until = (page, f, arg) => page.waitForFunction(f, arg, { timeout: 8000 }).then(() => true, () => false);
/** Where a page is in its own viewer, and how big. */
const lay = (page, i) => page.locator('.viewer').nth(i).evaluate((v) => { const c = v.querySelector('.page-layer').style.transform.match(/-?[\d.]+/g).map(Number); return c.slice(1, 3).map((n) => n.toFixed(1)).join(); });
/** How much is drawn on a viewer's own layer (not the PDF). */
const ink = (page, i) => page.locator('.overlay-canvas').nth(i).evaluate((c) => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let k = 3; k < d.length; k += 4) if (d[k]) n++; return n; });
const drawn = (page, i) => page.locator('.pdf-canvas').nth(i).evaluate((c) => { if (c.width < 50) return 0; const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let k = 0; k < d.length; k += 40) if (d[k] < 120 && d[k + 3]) n++; return n; });

async function copyAndClean(b) {
  const page = await newPerson(b, { tools: ['walls'], rows });
  await openSample(page);
  await trade(page, 'Walls & Ceilings').catch(() => {});
  await line(page, [9, 10], [9, 21], [24, 21]);

  // ---- the clean copy ----
  const wide = (await page.locator('.viewer').first().boundingBox()).width;
  await page.keyboard.press('b');
  const pane = page.getByRole('region', { name: 'Second sheet' });
  await pane.waitFor();
  await page.waitForTimeout(700);
  const [l, r] = [await page.locator('.viewer').nth(0).boundingBox(), await page.locator('.viewer').nth(1).boundingBox()];
  check('B: two halves, side by side', Math.abs(l.width - r.width) <= 4 && l.width < wide * 0.55 && r.x > l.x + l.width - 2 && Math.abs(l.y - r.y) < 1, JSON.stringify([wide, l, r]));
  check('the same drawing on both', (await drawn(page, 0)) > 200 && Math.abs((await drawn(page, 0)) - (await drawn(page, 1))) < 0.1 * (await drawn(page, 0)), `${await drawn(page, 0)} ${await drawn(page, 1)}`);
  check('…with my lines on mine and nothing on the other', (await ink(page, 0)) > 200 && (await ink(page, 1)) === 0, `${await ink(page, 0)} ${await ink(page, 1)}`);
  check('…at the same place, and all of it in view', (await lay(page, 0)) === (await lay(page, 1)));
  const c = await page.locator('.pdf-canvas').first().boundingBox();
  check('the whole sheet still fits its half', c.x >= l.x - 1 && c.x + c.width <= l.x + l.width + 1, JSON.stringify(c));
  const fitted = await lay(page, 0);
  await page.mouse.move(r.x + 200, r.y + 300);
  await page.keyboard.down('Shift');
  await page.mouse.wheel(0, -500);
  await page.keyboard.up('Shift');
  await page.waitForTimeout(600);
  const zoomed = await lay(page, 0);
  check('zoom over the clean one: both move together', zoomed === (await lay(page, 1)) && zoomed !== fitted);
  await page.mouse.move(r.x + 200, r.y + 300);
  await page.mouse.down();
  await page.mouse.move(r.x + 260, r.y + 340, { steps: 4 });
  await page.mouse.up();
  await page.waitForTimeout(400);
  check('drag the clean one: so does mine', (await lay(page, 0)) !== zoomed && (await lay(page, 0)) === (await lay(page, 1)));
  const dot = await page.locator('.side-dot').boundingBox();
  check('a ring shows the same spot on the other', dot && Math.abs(dot.x + dot.width / 2 - (l.x + 260)) < 2 && Math.abs(dot.y + dot.height / 2 - (l.y + 340)) < 2, JSON.stringify(dot));
  await shot(page, 'clean');
  const before = await words(page, '.totals-bar');
  await page.getByRole('button', { name: 'Measure', exact: true }).click();
  await page.mouse.click(r.x + 150, r.y + 200);
  await page.mouse.click(r.x + 250, r.y + 200);
  await page.waitForTimeout(300);
  check('clicks on the clean one measure nothing', (await words(page, '.totals-bar')) === before && (await ink(page, 1)) === 0);
  await page.keyboard.press('Escape');
  await page.keyboard.press('v');
  await page.keyboard.press('f');
  await page.waitForTimeout(400);
  await line(page, [30, 10], [30, 21]);
  check('measuring on mine works beside it', (await words(page, '.totals-bar')) !== before && (await ink(page, 1)) === 0);
  await page.keyboard.press('b');
  await page.waitForTimeout(500);
  check('B again: the plan has all the room back', (await pane.count()) === 0 && Math.abs((await page.locator('.viewer').boundingBox()).width - wide) < 1);

  // ---- copy the job ----
  const total = await words(page, '.totals-bar');
  await page.keyboard.press('q');
  const est = page.locator('[aria-label="Walls & Ceilings estimate"]');
  await est.getByRole('button', { name: 'More ▾' }).click();
  await page.locator('.more-papers .fit-menu button', { hasText: 'Real cost' }).click();
  await page.getByLabel('Real cost of Materials').fill('500');
  await page.getByLabel('Real cost of Materials').blur();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await page.reload({ waitUntil: 'networkidle' });
  await page.locator('.dash-card').first().click({ button: 'right' });
  await page.getByRole('button', { name: 'Copy this job' }).click();
  check('Copy this job makes another', await until(page, () => document.querySelectorAll('.dash-card').length === 2) && /sample-house \(copy\)/.test(await page.locator('.dash-card').first().textContent()), await page.locator('.dash-card').first().textContent());
  const kept = await page.evaluate(() => {
    const ps = JSON.parse(localStorage.getItem('pt:v1:projects'));
    const of = (p) => Object.keys(localStorage).filter((k) => k.split(':').some((x) => x === p.id || x === p.fingerprint)).map((k) => k.split(':')[2]).sort();
    return { ids: new Set(ps.map((p) => p.id)).size, prints: new Set(ps.map((p) => p.fingerprint)).size, copy: of(ps[0]), first: of(ps[1]), bid: ps[0].bid ?? null, thumb: 0 };
  });
  check('…with its own measurements, and not how the first one went', kept.ids === 2 && kept.prints === 2 && kept.copy.includes('measure') && kept.first.includes('realcost') && !kept.copy.includes('realcost') && kept.bid === null, JSON.stringify(kept));
  await page.locator('.dash-card').first().click();
  await page.waitForFunction(() => document.querySelector('.pdf-canvas')?.width > 400);
  await page.waitForTimeout(500);
  await trade(page, 'Walls & Ceilings').catch(() => {});
  check('it opens with the same measurements and the same price', (await words(page, '.totals-bar')) === total, `${await words(page, '.totals-bar')} / ${total}`);
  await line(page, [40, 10], [40, 21]);
  check('…and changing it', (await words(page, '.totals-bar')) !== total);
  await page.reload({ waitUntil: 'networkidle' });
  await page.locator('.dash-card', { hasNotText: '(copy)' }).click();
  await page.waitForFunction(() => document.querySelector('.pdf-canvas')?.width > 400);
  await page.waitForTimeout(500);
  check('…leaves the first one alone', (await words(page, '.totals-bar')) === total);
  await page.reload({ waitUntil: 'networkidle' });
  await page.locator('.dash-card', { hasText: '(copy)' }).click({ button: 'right' });
  await page.getByRole('button', { name: 'Copy this job' }).click();
  check('a copy of a copy is “(copy 2)”', await until(page, () => [...document.querySelectorAll('.dash-card')].some((c) => /\(copy 2\)/.test(c.textContent))));
  return page;
}

/** Where words 60 points in and up are on these small sheets, on screen. */
const onSheet = async (page, x, y, i = 0) => {
  const c = await page.locator('.pdf-canvas').nth(i).boundingBox();
  return [c.x + (x / 842) * c.width, c.y + ((595 - y) / 595) * c.height];
};
async function links(b) {
  const page = await newPerson(b, { tools: ['walls'], rows, size: { width: 1400, height: 875 } });
  fs.writeFileSync('.beside.pdf', sheetPdf([
    { no: 'A1', text: 'SEE A2 AND A3 AND A9' },
    { no: 'A2', text: 'SEE A1' },
    { text: 'DETAIL' },
    { text: 'SEE A3' },
  ], 'be51de'));
  await openPdf(page, '.beside.pdf');
  await page.waitForTimeout(1500);
  const at = async () => Number(await page.locator('.page-input').inputValue());
  // Helvetica 12: "SEE " is 27 points, "A2" 15; then " AND " 32.
  const A2 = [60 + 34, 64];
  const cursor = () => page.locator('.overlay-canvas').first().evaluate((e) => getComputedStyle(e).cursor);
  check('sheet numbers are underlined', (await ink(page, 0)) > 20, String(await ink(page, 0)));
  await shot(page, 'links');
  await page.mouse.move(...(await onSheet(page, ...A2)));
  await page.waitForTimeout(200);
  check('over one: a hand, and where it goes', (await cursor()) === 'pointer' && (await page.locator('.overlay-canvas').first().getAttribute('title')) === 'Go to sheet A2', await cursor());
  await page.mouse.click(...(await onSheet(page, ...A2)));
  await page.waitForTimeout(600);
  check('a click goes to that sheet', (await at()) === 2, String(await at()));
  await shot(page, 'back');
  await page.getByRole('button', { name: /^← Back to/ }).click();
  await page.waitForTimeout(600);
  check('…and Back comes back', (await at()) === 1 && (await page.locator('.back-chip').count()) === 0);

  const A3 = [60 + 27 + 15 + 32 + 8, 64];
  await page.mouse.click(...(await onSheet(page, ...A3)));
  const ask = page.locator('.modal', { hasText: 'Is this sheet A3?' });
  await ask.waitFor();
  check('a counted one asks first, and says from where', (await at()) === 1 && /can’t read the number/.test(await ask.textContent()) && /Counting from A2/.test(await ask.textContent()), await ask.textContent().catch(() => ''));
  await shot(page, 'ask');
  await page.keyboard.press('Escape');
  check('Esc: stays put', (await at()) === 1 && (await ask.count()) === 0);
  await page.mouse.click(...(await onSheet(page, ...A3)));
  await ask.getByRole('button', { name: 'Take me there' }).click();
  await page.waitForTimeout(600);
  check('“Take me there” goes to the third sheet', (await at()) === 3);
  await page.getByRole('button', { name: 'See both' }).click();
  await page.waitForTimeout(900);
  check('“See both”: back on the first, the detail beside it', (await at()) === 1 && (await page.locator('.viewer').count()) === 2 && (await page.getByLabel('Sheet beside the plan').inputValue()) === '3' && (await lay(page, 1)) !== '');
  await shot(page, 'both');
  const mine = await lay(page, 0);
  const r = await page.locator('.viewer').nth(1).boundingBox();
  await page.mouse.move(r.x + 200, r.y + 300);
  await page.keyboard.down('Shift');
  await page.mouse.wheel(0, -400);
  await page.keyboard.up('Shift');
  await page.waitForTimeout(300);
  check('another sheet moves by itself', (await lay(page, 0)) === mine);
  await page.getByLabel('Sheet beside the plan').selectOption('4');
  await page.waitForTimeout(700);
  check('its list picks any other sheet', (await drawn(page, 1)) > 20);
  await page.getByRole('button', { name: 'Close the second sheet' }).click();

  // The app counted wrong: A3 is really the last one.
  await page.waitForTimeout(500);
  await page.mouse.click(...(await onSheet(page, ...A3)));
  await ask.getByRole('button', { name: 'Pick the right sheet' }).click();
  const pick = page.locator('.modal', { hasText: 'Which one is A3?' });
  await pick.locator('.jump-row').nth(3).click();
  await page.waitForTimeout(600);
  check('“Pick the right sheet” goes there', (await at()) === 4);
  await page.getByRole('button', { name: /^← Back to/ }).click();
  await page.waitForTimeout(700);
  await page.mouse.click(...(await onSheet(page, ...A3)));
  await page.waitForTimeout(600);
  check('…and remembers: no question the next time', (await at()) === 4 && (await page.locator('.modal').count()) === 0);
  await page.getByRole('button', { name: 'Not A3?' }).click();
  await pick.waitFor();
  await page.waitForTimeout(600);
  check('…and can be picked again: back where the number is, with the list open', (await at()) === 1);
  await pick.locator('.jump-row').nth(2).click();
  await page.waitForTimeout(600);
  check('…this time the third', (await at()) === 3);
  await page.getByRole('button', { name: /^← Back to/ }).click();
  await page.waitForTimeout(700);
  await page.mouse.click(...(await onSheet(page, ...A3)));
  await page.waitForTimeout(600);
  check('…and that’s what it remembers now', (await at()) === 3 && (await page.locator('.modal').count()) === 0);
  await page.keyboard.press('Home');
  await page.waitForTimeout(700);
  check('A9 isn’t in these plans: no link', await (async () => { await page.mouse.click(...(await onSheet(page, 60 + 27 + 15 + 32 + 15 + 32 + 8, 64))); await page.waitForTimeout(300); return (await at()) === 1 && (await page.locator('.modal').count()) === 0; })());
  await page.getByRole('button', { name: 'Measure', exact: true }).click();
  check('while measuring they’re off', (await cursor()) !== 'pointer');
  await page.keyboard.press('Escape');
  await page.keyboard.press('v');
  fs.rmSync('.beside.pdf');

  // ---- nothing to read ----
  fs.writeFileSync('.beside-none.pdf', sheetPdf([{ text: 'SEE A2' }, { text: 'SEE A1' }, {}], 'be51df'));
  await page.goto(page.url(), { waitUntil: 'networkidle' });
  await openPdf(page, '.beside-none.pdf');
  await page.waitForTimeout(1500);
  check('no numbers anywhere: no links and no trouble', (await ink(page, 0)) === 0);
  await page.keyboard.press('g');
  await page.waitForTimeout(500);
  check('…and nothing made up in Go to sheet', (await page.locator('.jump-no').count()) === 0);
  await page.keyboard.press('Escape');
  await page.locator('button[title^="Name this page"]').click();
  await page.locator('.page-rename-modal input').fill('A1');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(500);
  await page.keyboard.press('g');
  await page.locator('.jump-no').first().waitFor();
  check('name one “A1”: the rest are counted from it', (await page.locator('.jump-no').allTextContents()).map((t) => t.trim()).join() === 'A2?,A3?', (await page.locator('.jump-no').allTextContents()).join());
  await shot(page, 'jump');
  await page.keyboard.type('a3');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(500);
  check('…and typing A3 goes to the third, and says it was counted', (await at()) === 3 && /should be A3, counted/.test(await words(page, '.toast')), await words(page, '.toast'));

  // ---- the sheet beside it is taken out of the job ----
  const pane = page.getByRole('region', { name: 'Second sheet' });
  const show = async (n) => {
    if (!(await pane.count())) await page.keyboard.press('b');
    await page.getByLabel('Sheet beside the plan').selectOption(String(n));
    await page.waitForTimeout(500);
  };
  await page.keyboard.press('Home');
  await page.waitForTimeout(500);
  await show(3);
  await page.getByRole('button', { name: 'Pages', exact: true }).click();
  await page.locator('.picker-card').nth(2).click();
  await page.locator('.picker-footer .go-button').click();
  await page.locator('.picker-modal').waitFor({ state: 'detached' });
  await page.waitForTimeout(500);
  check('its page is unticked: the second sheet closes, the plan stays', (await pane.count()) === 0 && (await at()) === 1 && (await drawn(page, 0)) > 20);
  fs.writeFileSync('.beside-two.pdf', sheetPdf([{ text: 'ANOTHER PLAN' }], 'be51e0'));
  await page.getByRole('button', { name: 'Plans', exact: true }).click();
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: 'Add PDFs' }).click()]);
  await chooser.setFiles('.beside-two.pdf');
  await page.locator('.picker-footer .go-button').click();
  await page.waitForFunction(() => document.querySelector('.page-label')?.textContent.includes('of 3'));
  await page.keyboard.press('Home');
  await page.waitForTimeout(500);
  await page.keyboard.press('b');
  await pane.waitFor();
  const last = await page.getByLabel('Sheet beside the plan').locator('option').last().getAttribute('value');
  await show(last);
  check('a sheet from another PDF shows beside this one', (await drawn(page, 1)) > 20);
  await page.getByRole('button', { name: 'Plans', exact: true }).click();
  await page.getByRole('button', { name: /^Take out .*two/ }).click();
  await page.getByRole('button', { name: 'Take it out' }).click();
  await page.waitForFunction(() => document.querySelector('.page-label')?.textContent.includes('of 2'));
  await page.waitForTimeout(500);
  check('that PDF is taken out: the same', (await pane.count()) === 0 && (await at()) === 1 && (await drawn(page, 0)) > 20);
  fs.rmSync('.beside-two.pdf');
  fs.rmSync('.beside-none.pdf');
  return page;
}
const only = process.argv[2];
const b = await launch();
const pages = await Promise.all([only !== 'links' && copyAndClean(b), only !== 'copy' && links(b)].filter(Boolean).map((p) => p.catch((e) => { check('it ran to the end', false, e.stack); })));
for (const p of pages) if (p) check('no errors on the page', p.errors.length === 0, p.errors.join(' | '));
await b.close();
done();
