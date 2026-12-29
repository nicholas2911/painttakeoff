/* The small upgrades per trade, on the sample house:
 *  - Exterior: a roof typed off a report, no plan of it needed
 *  - Plumbing and HVAC: each fitting counted instead of a share
 *  - Concrete: the rebar cut list, on the crew sheet too
 *  - General Contractor: the sheet that asks a sub for a quote */
import fs from 'node:fs';
import { checker, launch, line, newPerson, openSample, room, trade, words } from './fresh.mjs';
import { reopenProject } from './helpers.mjs';

const { check, done } = checker();
const rows = JSON.parse(fs.readFileSync('accepted-prices.json', 'utf8'));
const DIR = process.env.UPGRADE_SHOTS;
const shot = async (page, name, at) => {
  if (!DIR) return;
  if (at) await page.locator(at).first().evaluate((e) => e.scrollIntoView({ block: 'center' }));
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${DIR}/up-${name}.png` });
};
const money = (s) => Number((s.match(/\$([\d,]+(?:\.\d\d)?)/)?.[1] ?? 'NaN').replace(/,/g, ''));
const fill = async (box, v) => { await box.fill(String(v)); await box.blur(); };
const start = async (b, tool, name) => {
  const page = await newPerson(b, { tools: [tool], rows });
  await openSample(page);
  await trade(page, name);
  return page;
};
const estimateOf = async (page, name) => {
  await page.keyboard.press('q');
  const est = page.locator(`[aria-label="${name} estimate"]`);
  await est.waitFor();
  return est;
};
const L = [[9, 10], [9, 21], [24, 21]];

async function exterior(b) {
  const page = await start(b, 'exterior', 'Exterior');
  const est = await estimateOf(page, 'Exterior');
  check('Exterior, nothing traced: it says a report can be typed', /Type the sizes from a roof report/.test(await words(page, '[aria-label="Exterior estimate"]')));
  await est.getByRole('button', { name: 'This job…' }).click();
  const job = page.locator('.ex-job-modal');
  await job.getByRole('button', { name: '+ Type sizes from a report' }).click();
  await fill(job.getByLabel('Report area'), '2,400');
  await fill(job.getByLabel('Report pitch'), 6);
  for (const [k, v] of [['Eaves (ft)', 120], ['Rakes (ft)', 90], ['Ridges (ft)', 60], ['Valleys (ft)', 24]]) await fill(job.locator('.ex-report-edges label', { hasText: k }).locator('input'), v);
  await shot(page, 'exterior-job', '.ex-report');
  await job.getByRole('button', { name: 'Done' }).click();
  const t = await words(page, '[aria-label="Exterior estimate"]');
  check('…24 squares are priced, with the edges', /24\.0 squares/.test(t) && /From a report/.test(t) && /Eaves—120 ft/.test(t) && money(await words(page, '[data-testid=exterior-price]')) > 1000, t.slice(0, 400));
  check('…no warning that eaves or rakes are missing', !/No eaves traced|No rakes traced|No ridges/.test(t));
  await shot(page, 'exterior-estimate', '[aria-label="Roof edges"]');
  await page.keyboard.press('Escape');
  const bar = await words(page, '.totals-bar');
  check('…it’s in the job, not on this page', /Job:.*roof 2,400 sq ft/.test(bar) && !/Page 1:[^J]*roof/.test(bar), bar);
  await page.reload({ waitUntil: 'networkidle' });
  await reopenProject(page);
  await trade(page, 'Exterior');
  await page.waitForTimeout(400);
  check('…and still there after a restart', /roof 2,400 sq ft/.test(await words(page, '.totals-bar')));
  return page;
}

async function pipes(b, tool, name, dialog) {
  const page = await start(b, tool, name);
  await line(page, ...L);
  const before = await words(page, '.totals-bar');
  const est = await estimateOf(page, name);
  await est.getByRole('button', { name: 'This job…' }).click();
  const job = page.getByRole('dialog', { name: dialog });
  await job.getByLabel('Fittings', { exact: true }).last().selectOption('count');
  const table = job.locator(tool === 'hvac' ? '[aria-label="Duct fittings"]' : '[aria-label="Fittings"].fit-table');
  await table.waitFor();
  check(`${name}: the one bend traced is one elbow`, (await table.locator('tbody tr').first().locator('.fit-n').first().textContent()) === '1');
  const more = table.getByLabel(/^More elbows/i).first();
  await fill(more, 3);
  check('…three more typed show as +3', (await more.inputValue()) === '+3');
  await fill(more, 'x');
  check('…a typo goes back', (await more.inputValue()) === '+3');
  await shot(page, `${tool}-job`, '.fit-table');
  await job.getByRole('button', { name: 'Done' }).click();
  const t = await words(page, `[aria-label="${name} estimate"]`);
  if (tool === 'hvac') check('…the estimate says 4 elbows', /4 elbows, 0 branches and 0 size changes/.test(t), t.slice(-600));
  else check('…4 elbows in the material list, no share', /elbows ?4 pcs/i.test(t.replace(/\s+/g, ' ')) && !/fittings and joints/.test(t), t.match(/P-1.{0,200}/g)?.join(' | '));
  await page.keyboard.press('Escape');
  check('…the price moved', (await words(page, '.totals-bar')) !== before);
  return page;
}

async function concrete(b) {
  const page = await start(b, 'concrete', 'Concrete & Masonry');
  await line(page, ...L);
  const est = await estimateOf(page, 'Concrete & Masonry');
  const list = est.locator('[aria-label="Rebar cut list"]');
  check('Concrete: the cut list says size, place, length and pieces', /15MF-1 along20′\d/.test(await words(page, '[aria-label="Rebar cut list"] tbody')), await words(page, '[aria-label="Rebar cut list"] tbody'));
  await shot(page, 'concrete', '[aria-label="Rebar cut list"]');
  check('…there once', (await list.count()) === 1);
  await est.getByRole('button', { name: 'Crew sheet…' }).click();
  const crew = page.locator('[aria-label="Concrete & Masonry crew sheet"]');
  await crew.waitFor();
  check('…and on the crew sheet, with no money', (await crew.locator('[aria-label="Rebar cut list"]').count()) === 1 && !/\$/.test((await crew.textContent()) ?? ''));
  return page;
}

async function gc(b) {
  const page = await start(b, 'gc', 'General Contractor');
  await room(page, 12, 18);
  await page.keyboard.press('q');
  const work = page.getByRole('button', { name: 'Quotes for Flooring & tile', exact: true });
  await work.click();
  await page.getByLabel('Company, quote 1').fill('Other Floors Ltd');
  await page.getByLabel('Quote from Other Floors Ltd').fill('7777');
  await page.getByLabel('Quote from Other Floors Ltd').blur();
  await page.getByRole('button', { name: 'Ask for a quote…' }).click();
  const ask = page.getByRole('dialog', { name: 'Ask for a quote: Flooring & tile' });
  await ask.waitFor();
  let t = ((await ask.textContent()) ?? '').replace(/\s+/g, ' ');
  check('GC: the sheet has the work and our floor area', /QUOTE REQUEST/i.test(t) && /Floor area[\d,]+ sq ft/.test(t) && /Around rooms\d+ ft/.test(t), t.slice(0, 500));
  check('…never another sub’s name or price, or our budget', !/Other Floors|7,?777|budget/i.test(t));
  await ask.getByRole('textbox', { name: 'To' }).fill('Best Floors Inc');
  await ask.getByRole('textbox', { name: 'Please answer by' }).fill('Friday, January 15');
  await ask.getByRole('textbox', { name: 'Please answer by' }).blur();
  await ask.locator('.ask-show label', { hasText: 'around rooms' }).locator('input').uncheck();
  t = ((await ask.locator('[aria-label="Our quantities"]').textContent()) ?? '');
  check('…a quantity can be left out', !/Around/.test(t) && /Floor/.test(t));
  await shot(page, 'gc-ask');
  await page.emulateMedia({ media: 'print' });
  const printed = await page.evaluate(() => ['.ask-show', '.prop-add', '.modal-actions'].map((s) => { const e = document.querySelector(`[aria-label^="Ask for a quote"] ${s}`); return e ? getComputedStyle(e).display : 'none'; }));
  check('…the ticks and buttons don’t print', printed.every((d) => d === 'none'), printed.join());
  if (DIR) await page.pdf({ path: `${DIR}/up-gc-ask.pdf`, format: 'Letter', printBackground: true });
  await page.emulateMedia({ media: null });
  await page.keyboard.press('Escape');
  check('Esc goes back to the bid', !(await ask.isVisible()) && (await work.isVisible()));
  await page.reload({ waitUntil: 'networkidle' });
  await reopenProject(page);
  await trade(page, 'General Contractor');
  await page.keyboard.press('q');
  await work.click();
  await page.getByRole('button', { name: 'Ask for a quote…' }).click();
  check('…what was typed is still there after a restart', /Best Floors Inc/.test((await ask.textContent()) ?? '') && /January 15/.test((await ask.textContent()) ?? ''));
  return page;
}

const b = await launch();
const parts = { exterior: () => exterior(b), plumbing: () => pipes(b, 'plumbing', 'Plumbing', 'This plumbing job'), hvac: () => pipes(b, 'hvac', 'HVAC', 'This HVAC job'), concrete: () => concrete(b), gc: () => gc(b) };
await Promise.all(Object.entries(parts).map(async ([k, f]) => {
  try {
    const page = await f();
    check(`${k}: no errors`, page.errors.length === 0, page.errors.join(' | '));
  } catch (e) {
    check(`${k} ran to the end`, false, String(e.message).slice(0, 500));
  }
}));
await b.close();
done();
