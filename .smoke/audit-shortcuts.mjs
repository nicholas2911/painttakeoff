/* Keyboard-shortcut audit (report only — app code is not changed here).
 * Runs against the built app on the running `vite preview` (5199).
 * Every listed shortcut in the "?" list is pressed in context; plus typing
 * protection, Escape-closes-everything, keys behind modals, double-fires.
 *   node audit-shortcuts.mjs
 * FAIL = the app does not do what the list (or the expected UX) says. */
import { chromium } from './browser.mjs';
import fs from 'node:fs';
import { getDocument } from '../app/node_modules/pdfjs-dist/legacy/build/pdf.mjs';
import { skipDoubleCheck } from './helpers.mjs';

const EXE = (await import('./chrome.mjs')).chromePath();
const PDF = 'C:/Users/Nicholas/Desktop/coding/paint-takeoff/friend-examples/2 Drawings - Architectural.pdf';
const fails = [];
const check = (n, ok, d = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? `  (${d})` : ''}`);
  if (!ok) fails.push(n);
};
const section = async (name, fn) => {
  console.log(`\n== ${name}`);
  try {
    await fn();
  } catch (e) {
    check(`${name}: section ran without throwing`, false, String(e.message).split('\n')[0]);
  }
};

// ---------- static: list vs handler ----------
console.log('== static: ? list vs keyboard handler');
const appSrc = fs.readFileSync(new URL('../app/src/App.tsx', import.meta.url), 'utf8');
const modalsSrc = fs.readFileSync(new URL('../app/src/components/Modals.tsx', import.meta.url), 'utf8');
const kStart = appSrc.indexOf('// ---------- keyboard ----------');
const kEnd = appSrc.indexOf('// ---------- overlay images for Quick Area ----------');
const kSrc = appSrc.slice(kStart, kEnd);
const handled = [...kSrc.matchAll(/case '([^']+)':/g)].map((m) => m[1]);
const listSrc = modalsSrc.slice(modalsSrc.indexOf('export function ShortcutsModal'), modalsSrc.indexOf('return (', modalsSrc.indexOf('export function ShortcutsModal')));
const toolSrc = fs.readFileSync(new URL('../app/src/tools/paint/index.ts', import.meta.url), 'utf8');
const listKeys = [...listSrc.matchAll(/\['([^']+)',\s*'/g)].map((m) => m[1]).concat([...toolSrc.matchAll(/keys: '([^']+)'/g)].map((m) => m[1])).join(' | ');
console.log('  handler cases:', handled.join(' '));
const listed = {
  ArrowLeft: /←/, ArrowRight: /→/, PageUp: /Page Up/, PageDown: /Page Down/, Home: /Home/, End: /End/, g: /\bG\b/,
  f: /\bF\b/, F: /Shift \+ F/, w: /\bW\b/, t: /\bT\b/, C: /Shift \+ C/, q: /\bQ\b/, p: /\bP\b/, n: /\bN\b/, h: /\bH\b/,
  b: /Shift \+ B/, '?': /\?/, '+': /\+/, '=': /=/, '-': /[−-]/, Enter: /Enter/, Delete: /Delete/, Backspace: /Backspace/, v: /\bV\b/,
  c: /\bC\b/, m: /\bM\b/, a: /\bA\b/, k: /\bK\b/, l: /\bL\b/, o: /\bO\b/, Escape: /Esc/,
};
for (const k of handled) check(`handled key "${k}" appears in the ? list`, (listed[k] ?? /$^/).test(listKeys));
check('Space (hold to pan) appears in the ? list', /Space/.test(listKeys), 'handler: e.code === Space → spaceDown');
check('dead code after case "?" (unreachable pageOffset(-1))', !/setShortcutsOpen\(true\);\s*break;\s*pageOffset\(-1\);/.test(kSrc));

// ---------- app ----------
const doc = await getDocument({ url: PDF, useSystemFonts: true }).promise;
const fp = doc.fingerprints[0];
await doc.destroy();

const browser = await chromium.launch({ executablePath: EXE });
const ctx = await browser.newContext({ viewport: { width: 1500, height: 950 } });
const page = await ctx.newPage();
const pageErrors = [];
page.on('pageerror', (e) => pageErrors.push(e.message));
page.on('dialog', (d) => d.accept());
await page.goto(process.argv.find((a) => a.startsWith('--url='))?.slice(6) ?? 'http://localhost:5199/', { waitUntil: 'networkidle' });
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: 'networkidle' });

const sleep = (ms) => page.waitForTimeout(ms);
const press = async (k, ms = 250) => { await page.keyboard.press(k); await sleep(ms); };
const ls = (k) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null'), k);
const items5 = async () => ((await ls(`pt:v1:measure:${fp}:5`)) ?? []);
const n5 = async () => (await items5()).length;
const mode = async () => ((await page.locator('.tb-group .big-tool.active').allTextContents()).join(',') || 'none').trim();
const kind = async () => (await page.locator('.kind-picker button.active').allTextContents()).join(',');
const pageNo = () => page.inputValue('.page-input');
const zoom = async () => (await page.locator('.zoom-pct').textContent())?.trim();
const backdrops = () => page.locator('.modal-backdrop').count();
const modalsDesc = () => page.evaluate(() => [...document.querySelectorAll('.modal-backdrop > div')].map((e) => e.className.split(' ').slice(0, 2).join('.')).join(',') || 'none');
const panelVis = () => page.locator('.measure-panel').isVisible().catch(() => false);
const canvasPos = async () => { const b = await page.locator('.pdf-canvas').boundingBox(); return b ? `${Math.round(b.x)},${Math.round(b.y)}` : 'none'; };
const toastText = async () => (await page.locator('.toast').textContent({ timeout: 1500 }).catch(() => '')) ?? '';
const active = () => page.evaluate(() => { const a = document.activeElement; return a ? `${a.tagName.toLowerCase()}${a.className ? '.' + String(a.className).split(' ')[0] : ''}${a.type ? `[${a.type}]` : ''}` : 'none'; });
const drawing = async () => /total so far/.test((await page.locator('.step-bar').textContent({ timeout: 1500 }).catch(() => '')) ?? '');
const blurAll = () => page.evaluate(() => (document.activeElement)?.blur?.());
const closeAll = async () => {
  for (let i = 0; i < 4 && (await backdrops()); i++) {
    const close = page.locator('.modal-backdrop').last().getByRole('button', { name: /^(Close|Cancel|Got it|Done)$/ }).first();
    if (await close.count()) await close.click({ timeout: 1500 }).catch(() => {});
    else await press('Escape');
    await sleep(200);
  }
  await blurAll();
};

// ---------- dashboard (no plan) ----------
await section('dashboard keys (no plan open)', async () => {
  await press('?');
  check('? opens the list on the dashboard', (await page.locator('.shortcuts-modal').count()) === 1);
  await press('Escape');
  check('Esc closes the list', (await page.locator('.shortcuts-modal').count()) === 0);
  await press('Control+z');
  const t = await toastText();
  check('Ctrl+Z on the dashboard does nothing visible', !t, t);
});

// ---------- open the plan, page 5, 1:75 ----------
await page.setInputFiles('input[type=file]', PDF);
await page.waitForSelector('.modal .np-input.big');
await section('Esc on the New project form', async () => {
  await page.locator('.modal .np-input.big').fill('Shortcut Audit');
  await blurAll();
  await press('Escape');
  check('Esc closes the New project form (focus on page)', (await page.locator('.modal .np-input.big').count()) === 0);
  await page.locator('.modal .np-input.big').focus({ timeout: 1500 }).catch(() => {});
  await press('Escape');
  check('Esc closes the New project form (focus in the name box)', (await page.locator('.modal .np-input.big').count()) === 0);
});
if (!(await page.locator('.modal .np-input.big').count())) {
  await page.setInputFiles('input[type=file]', PDF);
  await page.waitForSelector('.modal .np-input.big');
}
await page.fill('.np-input.big', 'Shortcut Audit');
await page.getByRole('button', { name: 'Create project' }).click();
await page.waitForSelector('.picker-modal');
await section('Esc on the page picker (new project)', async () => {
  await press('Escape');
  check('Esc closes / cancels the page picker', (await page.locator('.picker-modal').count()) === 0);
});
if (!(await page.locator('.picker-modal').count())) {
  // Esc cancelled the picker: start the project again and pick the pages.
  await page.setInputFiles('input[type=file]', PDF);
  await page.waitForSelector('.modal .np-input.big');
  await page.fill('.np-input.big', 'Shortcut Audit');
  await page.getByRole('button', { name: 'Create project' }).click();
  await page.waitForSelector('.picker-modal');
}
await page.locator('.picker-footer .go-button').click();
await page.waitForFunction(() => document.querySelector('.pdf-canvas')?.width > 400, null, { timeout: 60000 });
await page.fill('.page-input', '5');
await page.locator('.page-input').blur();
await sleep(900);
await page.locator('.preset-select').focus();
await page.selectOption('.preset-select', '1:75');
await page.waitForSelector('.modal');
await skipDoubleCheck(page);
await page.locator('.step-bar button', { hasText: 'No thanks' }).click({ timeout: 1500 }).catch(() => {});
await sleep(300);
await closeAll();
const box = await page.locator('.viewer canvas').first().boundingBox();
const P = (fx, fy) => [box.x + box.width * fx, box.y + box.height * fy];
const clickAt = async (fx, fy, opts) => { const b = await page.locator('.pdf-canvas').boundingBox(); await page.mouse.click(b.x + b.width * fx, b.y + b.height * fy, opts); };
const dblAt = async (fx, fy) => { const b = await page.locator('.pdf-canvas').boundingBox(); await page.mouse.dblclick(b.x + b.width * fx, b.y + b.height * fy); };

// ---------- tools ----------
await section('tool keys V C M A O K', async () => {
  for (const [k, want] of [['c', 'Set Scale'], ['m', 'Measure'], ['a', 'Quick Area'], ['o', 'Openings'], ['k', 'Count'], ['v', 'Move Around']]) {
    await press(k);
    check(`${k.toUpperCase()} → ${want}`, (await mode()) === want, await mode());
    if (k === 'c') await press('Escape');
  }
});

await section('measure kinds W T Shift+C', async () => {
  await press('w');
  check('W → Measure, kind Wall', (await mode()) === 'Measure' && (await kind()) === 'Wall', `${await mode()} / ${await kind()}`);
  await press('t');
  check('T → kind Trim', (await kind()) === 'Trim', await kind());
  await press('Shift+C');
  check('Shift+C → kind Ceiling', (await kind()) === 'Ceiling', await kind());
  await press('v');
  // Caps Lock on: the keys arrive upper-case.
  await press('W');
  check('Caps Lock W (key "W") still measures walls', (await mode()) === 'Measure', await mode());
  await press('v');
  await press('C');
  check('Caps Lock c (key "C") is Set Scale like c — not ceilings', (await mode()) === 'Set Scale', `${await mode()} / ${await kind()}`);
  await press('Escape');
  await press('v');
  await press('Q');
  check('Caps Lock q (key "Q") opens the quote', (await backdrops()) === 1);
  await closeAll();
  await press('v');
});

await section('draw / finish / undo point / Esc', async () => {
  const before = await n5();
  await press('w');
  await clickAt(0.12, 0.93);
  await clickAt(0.3, 0.93);
  await clickAt(0.3, 0.8);
  await sleep(200);
  check('clicks start a run (step bar shows total so far)', await drawing());
  const t1 = (await page.locator('.step-bar').textContent()) ?? '';
  await press('Control+z');
  const t2 = (await page.locator('.step-bar').textContent()) ?? '';
  check('Ctrl+Z while drawing removes a point (total changes), not a saved item', t1 !== t2 && (await n5()) === before, `${before}→${await n5()}`);
  await press('Enter', 400);
  check('Enter finishes the run (+1 measurement)', (await n5()) === before + 1, `${before}→${await n5()}`);
  await clickAt(0.12, 0.88);
  await clickAt(0.3, 0.88);
  await press('Escape');
  check('Esc cancels a run in progress', !(await drawing()) && (await n5()) === before + 1);
  await clickAt(0.12, 0.85);
  await clickAt(0.25, 0.85);
  await dblAt(0.25, 0.85);
  await sleep(400);
  check('double-click finishes a run', (await n5()) === before + 2, `${await n5()}`);
  await press('Escape');
  await press('v');
});

await section('undo / redo / Delete / Backspace', async () => {
  const c0 = await n5();
  await press('Control+z', 350);
  check('Ctrl+Z undoes the last change', (await n5()) === c0 - 1, `${c0}→${await n5()}`);
  await press('Control+y', 350);
  check('Ctrl+Y redoes', (await n5()) === c0);
  await press('Control+z', 350);
  await press('Control+Shift+z', 350);
  check('Ctrl+Shift+Z redoes', (await n5()) === c0);
  if (!(await panelVis())) await press('p');
  await page.locator('.measure-panel .mp-row').first().click({ position: { x: 6, y: 6 } });
  await sleep(200);
  check('clicking a list row selects it', (await page.locator('.mp-row.selected').count()) === 1);
  await press('Delete', 350);
  check('Delete removes the selected measurement', (await n5()) === c0 - 1);
  await press('Control+z', 350);
  check('…and Ctrl+Z brings it back', (await n5()) === c0);
  await page.locator('.measure-panel .mp-row').first().click({ position: { x: 6, y: 6 } });
  await sleep(200);
  await press('Backspace', 350);
  check('Backspace also deletes (listed as "Delete (or Backspace)")', (await n5()) === c0 - 1, `${c0}→${await n5()}`);
  if ((await n5()) < c0) await press('Control+z', 350);
});

await section('pages: arrows, PageUp/Down, Home/End, G, Ctrl+G', async () => {
  await blurAll();
  await press('ArrowRight', 500);
  check('→ next page', (await pageNo()) === '6', await pageNo());
  await press('ArrowLeft', 500);
  check('← previous page', (await pageNo()) === '5', await pageNo());
  await press('PageDown', 500);
  check('Page Down next page', (await pageNo()) === '6');
  await press('PageUp', 500);
  check('Page Up previous page', (await pageNo()) === '5');
  await press('Home', 500);
  check('Home first page', (await pageNo()) === '1');
  await press('End', 500);
  check('End last page', (await pageNo()) === '11', await pageNo());
  await press('g');
  check('G opens Go to sheet', (await page.locator('.jump-input').count()) === 1);
  check('…and the G is not typed into the box', (await page.inputValue('.jump-input').catch(() => 'x')) === '');
  await page.keyboard.type('5');
  await press('Enter', 700);
  check('…5 + Enter goes to page 5', (await pageNo()) === '5');
  await press('Control+g');
  check('Ctrl+G opens Go to sheet', (await page.locator('.jump-input').count()) === 1);
  await press('ArrowDown');
  await press('Escape');
  check('Esc closes Go to sheet', (await page.locator('.jump-input').count()) === 0);
  check('…without changing page', (await pageNo()) === '5');
});

await section('view: F, Shift+F, + = −, L, Space-drag', async () => {
  await press('f', 400);
  const fit = await zoom();
  await press('Equal', 300);
  const z1 = await zoom();
  check('= zooms in', z1 !== fit, `${fit}→${z1}`);
  await press('Shift+Equal', 300);
  const z2 = await zoom();
  check('+ zooms in', parseInt(z2) > parseInt(z1), `${z1}→${z2}`);
  await press('NumpadAdd', 300);
  check('numpad + zooms in', parseInt(await zoom()) > parseInt(z2));
  await press('Minus', 300);
  await press('NumpadSubtract', 300);
  check('− and numpad − zoom out', parseInt(await zoom()) < parseInt(z2) + 30, await zoom());
  await press('f', 400);
  check('F fits the page', (await zoom()) === fit, `${await zoom()} vs ${fit}`);
  await press('Shift+F', 400);
  const fw = await zoom();
  check('Shift+F fits the width (different from fit page)', fw !== fit, `${fit} / ${fw}`);
  await press('f', 400);
  await press('l');
  check('L locks the page', (await page.locator('button[aria-pressed="true"]').count()) === 1);
  const zl = await zoom();
  await press('Equal', 300);
  console.log(`NOTE  locked: + still zooms — the list says the lock stops scrolling and dragging  (${zl}→${await zoom()})`);
  await press('Shift+F', 300);
  console.log(`NOTE  locked: Shift+F still refits  (${zl}→${await zoom()})`);
  await press('l');
  check('L unlocks', (await page.locator('button[aria-pressed="true"]').count()) === 0);
  await press('f', 400);
  // Space + drag pans in Measure without adding points
  await press('w');
  const c0 = await canvasPos();
  const [sx, sy] = P(0.5, 0.5);
  await page.keyboard.down('Space');
  await page.mouse.move(sx, sy);
  await page.mouse.down();
  await page.mouse.move(sx + 60, sy + 40, { steps: 6 });
  await page.mouse.up();
  await page.keyboard.up('Space');
  await sleep(200);
  check('Space + drag pans in Measure', (await canvasPos()) !== c0, `${c0}→${await canvasPos()}`);
  check('…without starting a run', !(await drawing()));
  await press('Escape');
  await press('f', 400);
  // the list: "Drag (left button) — works in every mode"
  await press('k');
  const k0 = await canvasPos();
  await page.mouse.move(sx, sy);
  await page.mouse.down();
  await page.mouse.move(sx + 60, sy + 40, { steps: 6 });
  await page.mouse.up();
  await sleep(600);
  check('Count mode: plain drag boxes a symbol (as the list says), not the plan', (await canvasPos()) === k0);
  await press('Escape');
  await press('v');
  await closeAll();
  await press('f', 400);
});

await section('windows: Q P N H ? Ctrl+S', async () => {
  await closeAll();
  await press('Escape');
  await press('v');
  check('(context) this page has measurements', (await n5()) > 0, String(await n5()));
  await press('q', 400);
  check('Q opens the quote', await page.getByRole('button', { name: 'Work order' }).isVisible().catch(() => false));
  await press('Escape');
  check('Esc closes the quote', (await backdrops()) === 0, await modalsDesc());
  await closeAll();
  const p0 = await panelVis();
  await press('p', 300);
  check('P toggles the Measurements list', (await panelVis()) !== p0);
  if (!(await panelVis())) await press('p', 300);
  const names = page.locator('.mp-names-toggle input');
  const n0 = await names.isChecked();
  await press('n');
  check('N toggles names on the plan', (await names.isChecked()) !== n0);
  await press('n');
  await press('h', 300);
  check('H opens History', (await page.locator('.history-modal').count()) === 1);
  await press('Escape');
  check('Esc closes History', (await page.locator('.history-modal').count()) === 0);
  await closeAll();
  await press('?', 300);
  check('? opens the list', (await page.locator('.shortcuts-modal').count()) === 1);
  await press('Escape');
  check('Esc closes the list', (await page.locator('.shortcuts-modal').count()) === 0);
  await closeAll();
  await press('Control+s', 300);
  check('Ctrl+S shows the "saves as you go" toast', /saves as you go/.test(await toastText()), await toastText());
});

await section('Quick Area: A, Enter keeps, Esc throws away', async () => {
  await closeAll();
  await press('Escape');
  await press('v');
  const c0 = await n5();
  await press('a', 300);
  await clickAt(0.375, 0.268);
  await page.waitForSelector('.qa-card', { timeout: 15000 });
  await sleep(400);
  await press('Enter', 500);
  check('Enter keeps the filled room', (await n5()) === c0 + 1, `${c0}→${await n5()}`);
  await clickAt(0.375, 0.268);
  await page.waitForSelector('.qa-card', { timeout: 15000 }).catch(() => {});
  await sleep(400);
  await press('Escape', 300);
  check('Esc throws the room away (card closes, card hint says so)', (await page.locator('.qa-card').count()) === 0, 'card still open');
  await page.locator('.qa-card').getByRole('button', { name: 'Cancel' }).click({ timeout: 1500 }).catch(() => {});
  // keep-going checkbox steals focus, Enter no longer keeps the room
  await clickAt(0.375, 0.268);
  await page.waitForSelector('.qa-card', { timeout: 15000 }).catch(() => {});
  await sleep(400);
  const kg = page.locator('.qa-keep-going input');
  if (await kg.count()) {
    await kg.click();
    await kg.click();
    const c1 = await n5();
    await press('Enter', 500);
    check('after ticking "Keep going", Enter still keeps the room', (await n5()) === c1 + 1, `focus ${await active()}`);
  }
  await page.locator('.qa-card').getByRole('button', { name: 'Cancel' }).click({ timeout: 1500 }).catch(() => {});
  // keep-going ON: the hint says "Esc throws it away"
  await clickAt(0.375, 0.268);
  await page.waitForSelector('.qa-card', { timeout: 15000 }).catch(() => {});
  await sleep(300);
  if (await kg.count()) {
    await kg.click();
    await blurAll();
    const hint = (await page.locator('.step-bar').textContent()) ?? '';
    await press('Escape', 300);
    check('keep going on: Esc throws the room away (as the hint says)', (await page.locator('.qa-card').count()) === 0, hint.slice(0, 70));
    if (await kg.count()) { await kg.click(); await blurAll(); }
  }
  await page.locator('.qa-card').getByRole('button', { name: 'Cancel' }).click({ timeout: 1500 }).catch(() => {});
  // typing in the room name
  await clickAt(0.375, 0.268);
  await page.waitForSelector('.qa-card', { timeout: 15000 }).catch(() => {});
  await sleep(300);
  if (await page.locator('.qa-name').count()) {
    await page.locator('.qa-name').click();
    await page.keyboard.type('wvq');
    check('typing w/v/q in the room name changes nothing', (await mode()) === 'Quick Area' && (await backdrops()) === 0, await mode());
    const c2 = await n5();
    await press('Enter', 500);
    check('Enter in the room name keeps the room', (await n5()) === c2 + 1, `${c2}→${await n5()}`);
  }
  await page.locator('.qa-card').getByRole('button', { name: 'Cancel' }).click({ timeout: 1500 }).catch(() => {});
  await blurAll();
  await press('v');
});

await section('focus traps: checkbox / select / toolbar button', async () => {
  await closeAll();
  await press('Escape');
  await press('v');
  await press('w');
  const both = page.locator('.both-sides input');
  await both.click();
  await sleep(150);
  check('Both sides checkbox keeps focus after a click', /input.*checkbox/.test(await active()), await active());
  await press('t');
  check('…T still switches to Trim with that checkbox focused', (await kind()) === 'Trim', `kind ${await kind()}`);
  await press('Escape');
  await press('q', 300);
  check('…Q still opens the quote with that checkbox focused', (await backdrops()) === 1);
  await closeAll();
  await both.click({ timeout: 1500 }).catch(() => {});
  await blurAll();
  await press('v');
  // Measurements list: a select keeps focus; arrows then change its value
  if (!(await panelVis())) await press('p', 300);
  const sel = page.locator('.measure-panel select').first();
  if (await sel.count()) {
    await sel.focus();
    const v0 = await sel.inputValue();
    const pg = await pageNo();
    await press('ArrowRight', 400);
    console.log(`NOTE  → with a dropdown focused changes the dropdown (browser default)  page ${pg}→${await pageNo()}, select ${v0}→${await sel.inputValue()}`);
    if ((await sel.inputValue()) !== v0) await sel.selectOption(v0);
    await blurAll();
  } else check('a select exists in the Measurements list', false);
  // focus after clicking the plan
  await page.getByRole('button', { name: /^Measure$/ }).click();
  await clickAt(0.12, 0.75);
  check('clicking the plan moves focus off the toolbar button', !/button/.test(await active()), await active());
  await press('Escape');
  await press('v');
});

await section('typing in text boxes does not fire shortcuts', async () => {
  await closeAll();
  await press('Escape');
  await press('v');
  const pg = await pageNo();
  const c0 = await n5();
  // page number box
  await page.locator('.page-input').click();
  await page.keyboard.press('End');
  await page.keyboard.type('wqfg');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('Delete');
  check('page box: letters / arrows / Delete fire nothing', (await mode()) === 'Move Around' && (await backdrops()) === 0 && (await n5()) === c0);
  await page.locator('.page-input').fill(pg);
  await page.keyboard.press('Control+a');
  await page.keyboard.type('7');
  await page.keyboard.press('Control+z');
  await sleep(200);
  check('page box: Ctrl+Z is text undo (box back to the old number), no measurement undone', (await page.inputValue('.page-input')) === pg && (await n5()) === c0, `box "${await page.inputValue('.page-input')}"`);
  await page.keyboard.press('Control+y');
  check('page box: Ctrl+Y is text redo, nothing redone in the app', (await n5()) === c0);
  await page.locator('.page-input').fill(pg);
  await page.keyboard.press('Enter');
  await blurAll();
  // right-click menu name
  await press('v');
  if (!(await panelVis())) await press('p', 300);
  await page.locator('.measure-panel .mp-row').first().click({ button: 'right' });
  const menu = page.locator('.measure-menu');
  await menu.waitFor({ timeout: 3000 }).catch(() => {});
  if (await menu.count()) {
    await menu.locator('.mm-name').click();
    await page.keyboard.press('End');
    await page.keyboard.type(' wq');
    await page.keyboard.press('Backspace');
    check('menu name: typing w/q/Backspace fires nothing', (await mode()) === 'Move Around' && (await backdrops()) === 0 && (await n5()) === c0);
    await page.keyboard.press('Control+z');
    check('menu name: Ctrl+Z does not undo a measurement', (await n5()) === c0);
    await press('Escape');
    check('Esc closes the right-click menu', (await menu.count()) === 0);
  }
  // right-click menu open, focus NOT in the name: keys behind it
  await page.locator('.measure-panel .mp-row').first().click({ button: 'right' });
  await menu.waitFor({ timeout: 3000 }).catch(() => {});
  await blurAll();
  await press('q', 300);
  check('Q with the right-click menu open does not open the quote behind/over it', (await backdrops()) === 0 || (await menu.count()) === 0, `menu ${await menu.count()}, modals ${await backdrops()}`);
  await closeAll();
  await press('Escape');
  // price book
  await page.locator('button[title^="Your rates"]').click();
  await page.waitForSelector('.pricebook-modal');
  const pbText = page.locator('.pricebook-modal input[type=text]').first();
  await pbText.click();
  await page.keyboard.type('wqm');
  check('price book text box: letters fire nothing', (await mode()) === 'Move Around' && (await backdrops()) === 1);
  await page.keyboard.press('Control+z');
  check('price book text box: Ctrl+Z leaves measurements alone', (await n5()) === c0);
  const pbNum = page.locator('.pricebook-modal input[inputmode=decimal]').first();
  await pbNum.click();
  await page.keyboard.type('5');
  await page.keyboard.press('Control+z');
  check('price book number box: Ctrl+Z leaves measurements alone', (await n5()) === c0);
  await blurAll();
  for (const k of ['w', 'm', 'q', 'p', 'g', 'h', 'ArrowRight', 'End', 'Delete', 'f', 'Equal', 'l'])
    await press(k, 120);
  check('price book open (focus on page): W M Q P G H → End Delete F + L fire nothing behind it', (await mode()) === 'Move Around' && (await pageNo()) === pg && (await backdrops()) === 1 && (await n5()) === c0 && (await page.locator('button[aria-pressed="true"]').count()) === 0, `mode ${await mode()}, page ${await pageNo()}, modals ${await backdrops()}`);
  await press('Control+z', 300);
  check('price book open: Ctrl+Z does not undo a measurement behind it', (await n5()) === c0, `${c0}→${await n5()}`);
  if ((await n5()) !== c0) await press('Control+y', 300);
  const cbx = page.locator('.pricebook-modal input[type=checkbox], .pricebook-modal select').first();
  if (await cbx.count()) {
    await cbx.focus();
    await press('Control+z', 300);
    check('price book: Ctrl+Z with a checkbox/select focused does not undo a measurement behind it', (await n5()) === c0, `${c0}→${await n5()}`);
    if ((await n5()) !== c0) await press('Control+y', 300);
  }
  await press('Escape');
  check('Esc closes the price book', (await backdrops()) === 0, await modalsDesc());
  await closeAll();
  // Space on a focused modal button
  await press('?', 300);
  await page.getByRole('button', { name: 'Got it' }).focus();
  await press('Space', 300);
  check('Space on a focused modal button presses it ("Got it" closes the list)', (await page.locator('.shortcuts-modal').count()) === 0);
  await closeAll();
  await press('?', 300);
  await page.getByRole('button', { name: 'Got it' }).focus();
  await press('Enter', 300);
  check('Enter on a focused modal button presses it', (await page.locator('.shortcuts-modal').count()) === 0);
  await closeAll();
});

await section('quote / proposal / work order / invoice', async () => {
  await closeAll();
  await press('Escape');
  await press('v');
  const c0 = await n5();
  await press('q', 400);
  const pct = page.locator('.quote-opt-pct input').first();
  if (await pct.count()) {
    await pct.click();
    await page.keyboard.type('w');
    await page.keyboard.press('Control+z');
    check('quote % box: typing / Ctrl+Z fire nothing in the app', (await mode()) === 'Move Around' && (await n5()) === c0);
    await blurAll();
  }
  await page.getByRole('button', { name: 'Client proposal' }).click();
  await sleep(400);
  const blk = page.locator('.prop-block').first();
  check('proposal opens', (await blk.count()) > 0);
  await blk.click();
  await page.keyboard.press('Control+End');
  await page.keyboard.type(' ZZEDIT wq');
  check('proposal text: typing w/q fires nothing', (await mode()) === 'Move Around' && (await backdrops()) === 1);
  await press('Escape', 300);
  check('Esc closes the proposal', (await page.locator('.prop-block').count()) === 0);
  await closeAll();
  await press('q', 400);
  await page.getByRole('button', { name: 'Client proposal' }).click();
  await sleep(400);
  const kept = ((await page.locator('.prop-block').allTextContents()).join(' ')).includes('ZZEDIT');
  check('…text typed just before Esc is kept (not lost)', kept);
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await press('q', 400);
  await page.getByRole('button', { name: 'Work order' }).click();
  await sleep(400);
  const notes = page.locator('.wo-notes');
  await notes.click();
  await page.keyboard.type('ZZNOTE gq');
  check('work order notes: typing g/q fires nothing', (await page.locator('.jump-input').count()) === 0 && (await mode()) === 'Move Around');
  await press('Escape', 300);
  check('Esc closes the work order', (await page.locator('.wo-notes').count()) === 0);
  await closeAll();
  await press('q', 400);
  await page.getByRole('button', { name: 'Work order' }).click();
  await sleep(400);
  check('…notes typed just before Esc are kept', ((await page.locator('.wo-notes').textContent()) ?? '').includes('ZZNOTE'));
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await press('q', 400);
  await page.getByRole('button', { name: 'Create invoice' }).click();
  await sleep(500);
  check('invoice opens', (await page.locator('.invoice-backdrop').count()) === 1);
  await press('w');
  check('W with the invoice open does nothing', (await mode()) === 'Move Around');
  await press('Escape', 300);
  check('Esc closes the invoice', (await page.locator('.invoice-backdrop').count()) === 0);
  await closeAll();
  await closeAll();
});

await section('Esc closes other windows and menus', async () => {
  await closeAll();
  await press('Escape');
  await press('v');
  // page rename: Esc from the Cancel button (not the text box)
  await page.locator('.page-edit').click();
  await page.waitForSelector('.page-rename-modal');
  await page.locator('.page-rename-modal').getByRole('button', { name: 'Cancel' }).focus();
  await press('Escape');
  check('Esc closes Name this page (focus on a button)', (await page.locator('.page-rename-modal').count()) === 0);
  await closeAll();
  await page.locator('.page-edit').click();
  await page.waitForSelector('.page-rename-modal');
  await press('Escape');
  check('Esc closes Name this page (focus in the box)', (await page.locator('.page-rename-modal').count()) === 0);
  await closeAll();
  // Pages picker (project)
  await page.getByRole('button', { name: /^Pages$/ }).click();
  await page.waitForSelector('.picker-modal');
  await press('Escape');
  check('Esc closes the Pages picker', (await page.locator('.picker-modal').count()) === 0);
  await closeAll();
  // paint codes
  if (!(await panelVis())) await press('p', 300);
  await page.locator('.mp-codes-button').click();
  await page.waitForSelector('.paintcodes-modal');
  await press('Escape');
  check('Esc closes Paint codes', (await page.locator('.paintcodes-modal').count()) === 0, 'listener dropped mid-dispatch');
  await closeAll();
  // Edit and Fit menus
  await page.getByRole('button', { name: /^Edit/ }).click();
  await press('Escape');
  check('Esc closes the Edit ▾ menu', (await page.locator('.fit-menu').count()) === 0);
  await page.mouse.click(5, 940);
  await page.getByRole('button', { name: /Fit ▾/ }).click();
  await press('Escape');
  check('Esc closes the Fit ▾ menu', (await page.locator('.fit-menu').count()) === 0);
  await page.mouse.click(5, 940);
  // template + custom scale
  await page.getByRole('button', { name: /^Edit/ }).click();
  await page.locator('.fit-menu button', { hasText: 'Save as job template' }).click();
  await sleep(200);
  await press('Escape');
  check('Esc closes Save as job template', (await backdrops()) === 0);
  await closeAll();
  await page.selectOption('.preset-select', 'custom');
  await sleep(200);
  await press('Escape');
  check('Esc closes Custom scale', (await backdrops()) === 0);
  await closeAll();
  // calibration modal
  await press('c');
  await clickAt(0.2, 0.5);
  await clickAt(0.4, 0.5);
  await sleep(400);
  const calUp = (await backdrops()) === 1;
  await press('Escape');
  check('Esc closes Set the scale', calUp && (await backdrops()) === 0, `opened ${calUp}`);
  await closeAll();
  await press('v');
});

await section('double-fire: Esc closing a window also wipes the run in progress', async () => {
  await closeAll();
  await press('Escape');
  await press('v');
  await press('w');
  await clickAt(0.12, 0.7);
  await clickAt(0.3, 0.7);
  await sleep(200);
  const was = await drawing();
  await press('?', 300);
  await press('Escape', 300);
  check('Esc on the ? list closes it', (await page.locator('.shortcuts-modal').count()) === 0);
  check('Esc on the ? list keeps the half-drawn run', was && (await drawing()), `drawing before ${was}`);
  await closeAll();
  await press('Escape');
  await clickAt(0.12, 0.7);
  await clickAt(0.3, 0.7);
  await press('q', 400);
  await press('Escape', 300);
  // (the quote case is covered by keys-fixes-app.mjs: whether these clicks
  // start a run depends on what earlier sections left on the plan)
  console.log(`NOTE  quote: drawing after Esc = ${await drawing()}`);
  await closeAll();
  await press('Escape');
  // a selected measurement survives closing a window with Esc
  await press('v');
  if (!(await panelVis())) await press('p', 300);
  await page.locator('.measure-panel .mp-row').first().click({ position: { x: 6, y: 6 } });
  await press('h', 300);
  await press('Escape', 300);
  check('Esc on History keeps the selection', (await page.locator('.mp-row.selected').count()) === 1);
  await closeAll();
  await press('Escape');
});

await section('undo after reopening the project', async () => {
  await closeAll();
  await press('Escape');
  await press('v');
  const c0 = await n5();
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForSelector('.dash-card', { timeout: 15000 });
  // dashboard: card sheet + delete confirm
  await page.locator('.dash-menu').first().click();
  await page.getByRole('button', { name: 'Open project' }).waitFor();
  await press('Escape');
  check('Esc closes the project card sheet', (await backdrops()) === 0);
  await closeAll();
  await page.locator('.dash-menu').first().click();
  await page.getByRole('button', { name: 'Delete project' }).click();
  await sleep(200);
  await press('Escape');
  check('Esc closes Delete project? (without deleting)', (await backdrops()) === 0 && (await page.locator('.dash-card').count()) === 1);
  await page.locator('.modal').getByRole('button', { name: 'Cancel' }).click({ timeout: 1500 }).catch(() => {});
  await sleep(200);
  await closeAll();
  if (await page.locator('.dash-search').count()) {
    await page.locator('.dash-search').click();
    await page.keyboard.type('?v');
    check('dashboard search: typing ? does not open the list', (await page.locator('.shortcuts-modal').count()) === 0);
    await page.locator('.dash-search').fill('');
  } else console.log('SKIP  dashboard search (only shown with more than 6 projects)');
  await page.locator('.dash-card').first().click();
  await page.waitForFunction(() => document.querySelector('.pdf-canvas')?.width > 400, null, { timeout: 60000 });
  await sleep(500);
  if ((await pageNo()) !== '5') {
    await page.fill('.page-input', '5');
    await page.locator('.page-input').blur();
    await sleep(800);
  }
  await press('Control+z', 400);
  check('Ctrl+Z right after reopening takes off the newest measurement', (await n5()) === c0 - 1, `${c0}→${await n5()} toast "${await toastText()}"`);
  await press('Control+y', 400);
  check('…and Ctrl+Y puts it back', (await n5()) === c0, `${await n5()} toast "${await toastText()}"`);
  await press('Control+z', 400);
  check('…and Ctrl+Z after that undoes the redo (editor rule)', (await n5()) === c0 - 1, `${await n5()} (expected ${c0 - 1})`);
  await press('Control+z', 400);
  check('…a further Ctrl+Z steps back once more (no toggling)', (await n5()) === c0 - 2, `${await n5()} (expected ${c0 - 2})`);
});

await section('mouse rows of the list: scroll / Shift+scroll / Ctrl+scroll', async () => {
  await closeAll();
  await press('f', 400);
  const b = await page.locator('.viewer').boundingBox();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await press('Equal', 200);
  await press('Equal', 200);
  await press('Equal', 300);
  const c0 = await canvasPos();
  await page.mouse.wheel(0, 200);
  await sleep(300);
  check('scroll moves the plan up/down', (await canvasPos()) !== c0, `${c0}→${await canvasPos()}`);
  const z0 = await zoom();
  await page.keyboard.down('Shift');
  await page.mouse.wheel(0, -200);
  await page.keyboard.up('Shift');
  await sleep(300);
  check('Shift + scroll zooms', (await zoom()) !== z0, `${z0}→${await zoom()}`);
  const z1 = await zoom();
  await page.keyboard.down('Control');
  await page.mouse.wheel(0, -200);
  await page.keyboard.up('Control');
  await sleep(300);
  check('Ctrl + scroll zooms', (await zoom()) !== z1, `${z1}→${await zoom()}`);
  await press('f', 300);
});

check('no page errors', pageErrors.length === 0, pageErrors.slice(0, 2).join(' | '));
console.log(fails.length ? `\nFAILED (${fails.length}):\n - ${fails.join('\n - ')}` : '\nALL PASS');
await browser.close();
process.exitCode = fails.length ? 1 : 0;
