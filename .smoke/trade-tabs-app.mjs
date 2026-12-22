/* Clicking a trade does something you can see.
 *  - a tab opens that trade's bar: its choices, and how to start
 *  - a choice goes straight to measuring it; Count symbols to counting
 *  - with no scale yet, the same "set the scale" answer as Measure
 *  - browsing the tabs never draws, never changes a measurement
 *  - the estimate button keeps its name at every width, and nothing runs off
 *  - a trade's card on Home starts a project in that trade
 *   node trade-tabs-app.mjs [--shots] */
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { openPdf, reopenProject, skipDoubleCheck } from './helpers.mjs';
import { writeSymbolPlan } from './symbol-plan.mjs';

const EXE = (await import('./chrome.mjs')).chromePath();
const errors = [];
const check = (n, ok, d = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? `  (${d})` : ''}`); if (!ok) errors.push(n); };
const SHOTS = process.argv.includes('--shots');
const shot = async (name) => { if (SHOTS) { await page.waitForTimeout(400); await page.screenshot({ path: `${process.env.SHOT_DIR ?? '.'}/tradetabs-${name}.png` }); } };

const PDF = path.join(os.tmpdir(), 'pt-trade-tabs.pdf');
writeSymbolPlan(PDF, 'FLOOR PLAN');
const browser = await chromium.launch({ executablePath: EXE });
const page = await browser.newPage({ viewport: { width: 1500, height: 950 } });
page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
page.on('dialog', (d) => d.accept());
page.setDefaultTimeout(8000);
await page.goto(process.env.PT_URL ?? 'http://localhost:5199/', { waitUntil: 'networkidle' });
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: 'networkidle' });

const TRADES = [
  ['Paint', 'Trim'], ['Walls & Ceilings', 'Ceiling'], ['Flooring & Tile', 'Tile wall'],
  ['General Contractor', 'Cabinets'], ['Exterior', 'Gutter'], ['Electrical', 'Home run'],
  ['Plumbing', 'Hot water'], ['Concrete & Masonry', 'Footing'], ['HVAC', 'Supply duct'],
];
const text = async (sel) => ((await page.locator(sel).first().textContent().catch(() => '')) ?? '').replace(/\s+/g, ' ').trim();
const tab = async (name) => { await page.locator('.tool-tabs').getByRole('tab', { name, exact: true }).click(); await page.waitForTimeout(200); };
const mode = () => text('.big-tool.active');
const bar = page.locator('.trade-bar');
const measured = () => page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('pt:v1:measure:')).map((k) => localStorage.getItem(k)).join());

// ---- Home cards
const card = (name) => page.locator('.dash-tools .tool-card', { has: page.locator('strong', { hasText: new RegExp(`^${name}$`) }) });
check('Paint is the trade plans open in', /Plans open in this trade/.test((await card('Paint').textContent()) ?? ''));
await shot('home');
await card('Plumbing').click();
check('a trade card starts a project', (await text('.modal-title')) === 'New project');
check('…and says which trade', /Opens in Plumbing/.test(await text('.np-trade')), await text('.np-trade'));
await shot('new-project');
await page.getByRole('button', { name: 'Cancel' }).click();
check('cancelled: Home marks Plumbing', /Plans open in this trade/.test((await card('Plumbing').textContent()) ?? '') && !/Plans open/.test((await card('Paint').textContent()) ?? ''));

// ---- no scale yet
await openPdf(page, PDF);
check('the plan opens on Plumbing', (await text('.tool-tabs .active')) === 'Plumbing');
await tab('Electrical');
check('no scale: the trade bar shows as well as the scale step', (await bar.count()) === 1 && /Set the scale/.test(await text('.step-bar')), await text('.step-bar'));
await bar.getByRole('button', { name: 'Circuit', exact: true }).click();
check('no scale: a choice asks for the scale first', /Set the scale first/.test(await text('.measure-hint')) && (await mode()) === 'Move Around');
await shot('no-scale');
await page.getByRole('button', { name: 'Not now' }).click();

// ---- with a scale
await page.selectOption('.preset-select', '1:100');
await page.waitForSelector('.modal');
await skipDoubleCheck(page);
await page.locator('.step-bar button', { hasText: 'No thanks' }).click({ timeout: 1500 }).catch(() => {});
const before = await measured();
const seen = new Set();
for (const [name, choice] of TRADES) {
  await tab(name);
  const words = ((await bar.textContent().catch(() => '')) ?? '').replace(/\s+/g, ' ');
  seen.add(words);
  check(`${name}: its bar names it and offers ${choice}`, words.startsWith(name) && (await bar.getByRole('button', { name: choice, exact: true }).count()) === 1, words);
}
check('nine trades, nine different bars', seen.size === 9);
check('looking through them stays in Move Around and changes nothing', (await mode()) === 'Move Around' && (await measured()) === before);
check('one bar at a time', (await page.locator('.step-bar').count()) === 1);
await tab('Electrical');
await shot('electrical');

await bar.getByRole('button', { name: 'Home run', exact: true }).click();
check('Home run goes straight to measuring home runs', (await mode()) === 'Measure' && (await text('.kind-picker button.active')) === 'Home run' && /Electrical · Measuring/.test(await text('.step-bar-title')), await text('.step-bar'));
await tab('Plumbing');
check('while measuring, another tab swaps the choices', /Plumbing · Measuring/.test(await text('.step-bar-title')) && (await text('.kind-picker button.active')) === 'Cold water');
await page.keyboard.press('v');
await page.waitForTimeout(200);
check('back in Move Around, the trade bar is there', (await mode()) === 'Move Around' && /^Plumbing/.test(await text('.trade-bar')));
await bar.getByRole('button', { name: 'Count symbols' }).click();
check('Count symbols starts counting', (await mode()) === 'Count' && /Plumbing · Count/.test(await text('.step-bar-title')));
await page.getByRole('button', { name: 'Move Around' }).click();
await page.getByRole('button', { name: 'Close this bar' }).click();
check('closing it brings the usual tip back', (await bar.count()) === 0 && /Click your trade/.test(await text('.step-bar')), await text('.step-bar'));
await tab('Plumbing');
check('clicking the same tab brings it back', (await bar.count()) === 1);

// ---- the estimate button, and the fit
const label = () => page.evaluate(() => { const r = document.querySelector('.tb-main-label').getBoundingClientRect(); return { text: document.querySelector('.tb-main-label').textContent, w: Math.round(r.width) }; });
for (const [name, want] of [['Paint', 'Quote'], ['General Contractor', 'Bid'], ['HVAC', 'Estimate']]) {
  await tab(name);
  const l = await label();
  check(`${name}: the button says ${want}`, l.text === want && l.w > 15, JSON.stringify(l));
}
for (const [w, h] of [[1920, 1000], [1366, 768], [1280, 720], [1024, 700]]) {
  await page.setViewportSize({ width: w, height: h });
  await page.waitForTimeout(200);
  let worst = null;
  for (const [name] of TRADES) {
    await tab(name);
    const f = await page.evaluate(() => {
      const right = Math.max(...[...document.querySelectorAll('.toolbar button, .trade-bar button')].map((b) => b.getBoundingClientRect().right));
      return { right: Math.round(right), bar: Math.round(document.querySelector('.trade-bar').getBoundingClientRect().height), tools: Math.round(document.querySelector('.toolbar').getBoundingClientRect().height), plan: Math.round(document.querySelector('.viewer-wrap').getBoundingClientRect().height) };
    });
    if (!worst || f.plan < worst.plan || f.right > w) worst = { ...f, name };
  }
  check(`${w}×${h}: every trade fits, with room for the plan`, worst.right <= w && worst.plan >= h * 0.6, JSON.stringify(worst));
  if (w === 1366) { await tab('Exterior'); await shot('1366'); }
}
await page.setViewportSize({ width: 1500, height: 950 });

// ---- a restart
await tab('Electrical');
await page.reload({ waitUntil: 'networkidle' });
await reopenProject(page);
await page.waitForTimeout(500);
check('after a restart: same trade, its bar showing', (await text('.tool-tabs .active')) === 'Electrical' && /^Electrical/.test(await text('.trade-bar')));

// ---- Paint only: none of this
await page.evaluate(() => localStorage.setItem('pt:v1:tools-on', '["paint"]'));
await page.reload({ waitUntil: 'networkidle' });
await reopenProject(page);
await page.waitForTimeout(500);
check('Paint only: no tabs, no trade bar, the usual tip', (await page.locator('.tool-tabs, .trade-bar').count()) === 0 && /Use Measure for lengths/.test(await text('.step-bar')), await text('.step-bar'));

await browser.close();
console.log(errors.length ? `\n${errors.length} problem(s):\n${errors.join('\n')}` : '\nALL PASS');
process.exit(errors.length ? 1 : 0);
