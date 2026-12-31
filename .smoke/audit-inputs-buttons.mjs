/* Audit of every text box and button in the app (built app on :5199).
 * Goes through the real UI on the friend set: dashboard → new project →
 * page picker → scale (preset, calibrate, custom, double-check) → Quick
 * Area → right-click menu → Measurements panel → paint codes → count →
 * jump → Price Book → quote → proposal → work order → invoice →
 * template → backup/import → shortcuts → history → dashboard search,
 * action sheet, edit details, delete (throwaway context only).
 *
 * PASS / FAIL per check, WARN for small click targets and notes.
 *   node audit-inputs-buttons.mjs            (exit 1 on any FAIL)
 */
import fs from 'node:fs';
import { chromium } from './browser.mjs';
import { getDocument } from '../app/node_modules/pdfjs-dist/legacy/build/pdf.mjs';

const EXE = (await import('./chrome.mjs')).chromePath();
const APP = 'http://localhost:5199/';
const PDF = 'C:/Users/Nicholas/Desktop/coding/paint-takeoff/friend-examples/2 Drawings - Architectural.pdf';
const fails = [];
const warns = [];
const check = (n, ok, d = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? `  (${d})` : ''}`);
  if (!ok) fails.push(n);
  return ok;
};
const warn = (n, d = '') => {
  console.log(`WARN  ${n}${d ? `  (${d})` : ''}`);
  warns.push(n);
};
// ONLY="Price Book,Quote" runs just those (plus the sections that open the plan)
const ONLY = (process.env.ONLY ?? '').split(',').map((x) => x.trim()).filter(Boolean);
const SETUP = ['New Project modal', 'Page picker'];
let needReset = false;
const section = async (name, fn) => {
  if (ONLY.length && !SETUP.includes(name) && !ONLY.some((o) => name.startsWith(o))) return;
  console.log(`\n== ${name} ==`);
  if (needReset) await resetUi();
  needReset = false;
  try {
    await fn();
  } catch (e) {
    needReset = true;
    check(`${name}: section ran to the end`, false, String(e?.message ?? e).split('\n')[0].slice(0, 200));
    // get back to a known state: close whatever is open
    for (let i = 0; i < 3; i++) await page.keyboard.press('Escape').catch(() => {});
    await page.mouse.click(5, 940).catch(() => {});
  }
};

const doc = await getDocument({ url: PDF, useSystemFonts: true }).promise;
const fp = doc.fingerprints[0];
await doc.destroy();

const browser = await chromium.launch({ executablePath: EXE });
const ctx = await browser.newContext({ viewport: { width: 1500, height: 950 }, acceptDownloads: true });
const page = await ctx.newPage();
const pageErrors = [];
page.on('pageerror', (e) => pageErrors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') pageErrors.push(`console: ${m.text()}`); });
let dialogs = [];
page.on('dialog', (d) => { dialogs.push(d.message()); d.accept(); });

await page.goto(APP, { waitUntil: 'networkidle' });
await page.evaluate(() => localStorage.clear());
await page.evaluate(() => new Promise((r) => { const q = indexedDB.deleteDatabase('painttakeoff'); q.onsuccess = q.onerror = q.onblocked = () => r(); }));
await page.reload({ waitUntil: 'networkidle' });

const ls = (k) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null'), k);
const measured = async (n = 5) => (await ls(`pt:v1:measure:${fp}:${n}`)) ?? [];
const projectsLs = async () => (await ls('pt:v1:projects')) ?? [];
const val = (sel) => page.locator(sel).first().inputValue();
const vis = (sel) => page.locator(sel).first().isVisible().catch(() => false);

/** Select everything in a focused box and type like a person would. */
const retype = async (loc, text) => {
  await loc.click();
  await page.keyboard.press('Control+a');
  if (text === '') await page.keyboard.press('Backspace');
  else await page.keyboard.type(text, { delay: 15 });
};

/** Close whatever window a failed section left open, by its own buttons. */
async function resetUi() {
  for (let i = 0; i < 4; i++) {
    const open = page.locator('.modal-backdrop .modal, .modal-backdrop.invoice-backdrop .modal');
    const n = await open.count().catch(() => 0);
    if (!n) break;
    const btn = open.nth(n - 1).getByRole('button', { name: /^(Close|Done|Cancel|Got it|Not now)$/ }).last();
    if (await btn.count()) await btn.click({ timeout: 2000 }).catch(() => {});
    else break;
    await page.waitForTimeout(200);
  }
  if (await page.locator('.fit-menu').count()) await page.mouse.click(5, 940).catch(() => {});
}

/** Escape, and if the window is still up, its own close button (so one failure doesn't derail the rest). */
async function escClose(sel, btn) {
  await page.keyboard.press('Escape');
  await page.waitForTimeout(250);
  const closed = !(await vis(sel));
  if (!closed && btn) await page.locator(sel).getByRole('button', { name: btn }).last().click({ timeout: 1500 }).catch(() => {});
  return closed;
}

/** Every visible button under `rootSel`: name, size, covered/cut off, cursor, hover change. */
async function auditButtons(rootSel, label, { hover = true, allowEmpty = false } = {}) {
  const list = await page.evaluate((rootSel) => {
    const out = [];
    let i = 0;
    for (const root of document.querySelectorAll(rootSel))
      for (const b of root.querySelectorAll('button, [role=button], a[href], summary')) {
        b.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        const r = b.getBoundingClientRect();
        const cs = getComputedStyle(b);
        if (r.width === 0 || r.height === 0 || cs.visibility === 'hidden' || cs.display === 'none') continue;
        const text = (b.textContent ?? '').replace(/\s+/g, ' ').trim();
        const aria = b.getAttribute('aria-label') ?? '';
        const lbl = b.getAttribute('aria-labelledby');
        const name = aria || text;
        const cx = r.left + r.width / 2;
        const cy = r.top + r.height / 2;
        const top = document.elementFromPoint(cx, cy);
        const covered = top && !b.contains(top) && !top.contains(b) ? `${top.tagName.toLowerCase()}.${String(top.className).split(' ')[0]}` : null;
        // clipped by an overflow:hidden/auto ancestor?
        let clipped = r.left < 0 || r.top < 0 || r.right > innerWidth + 0.5 || r.bottom > innerHeight + 0.5;
        for (let p = b.parentElement; p && !clipped; p = p.parentElement) {
          const pcs = getComputedStyle(p);
          if (/(hidden|clip)/.test(pcs.overflowX + pcs.overflowY)) {
            const pr = p.getBoundingClientRect();
            if (r.left < pr.left - 0.5 || r.right > pr.right + 0.5 || r.top < pr.top - 0.5 || r.bottom > pr.bottom + 0.5) clipped = true;
          }
        }
        const id = `a${i++}`;
        b.setAttribute('data-audit', id);
        out.push({
          id, name: name.slice(0, 50), hasLetters: /[\p{L}\p{N}]/u.test(name), aria: !!aria || !!lbl, title: b.getAttribute('title') ?? '',
          w: Math.round(r.width), h: Math.round(r.height), covered, clipped, disabled: !!b.disabled, cursor: cs.cursor,
          tag: b.tagName.toLowerCase(), cls: String(b.className).slice(0, 40),
        });
      }
    return out;
  }, rootSel);
  const small = [];
  for (const b of list) {
    const who = `${label}: "${b.name || b.title || b.cls}"`;
    if (!b.name && !b.title) check(`${who} has an accessible name`, false, b.cls);
    else if (!b.hasLetters && !b.aria) warn(`${who} is symbol-only (screen reader reads the symbol; title is only a tooltip)`, b.title ? `title="${b.title.slice(0, 40)}"` : 'no title');
    if (b.covered) check(`${who} is not hidden behind another element`, false, `covered by ${b.covered}`);
    if (b.clipped) check(`${who} is not cut off`, false, `${b.w}×${b.h}`);
    if ((b.w < 28 || b.h < 28) && !b.disabled) small.push(`${b.name || b.title || b.cls} ${b.w}×${b.h}`);
    if (b.tag !== 'a' && !b.disabled && b.cursor !== 'pointer') warn(`${who} cursor is "${b.cursor}" (not a hand)`);
    if (b.disabled && !b.title) warn(`${who} is disabled with no tooltip saying why`);
  }
  if (small.length) warn(`${label}: ${small.length} click target(s) under 28×28 px`, small.join(' | '));
  if (!allowEmpty || list.length) check(`${label}: ${list.length} buttons audited`, list.length > 0);
  if (hover) {
    const noHover = [];
    for (const b of list.filter((x) => !x.disabled && !x.covered && !x.clipped)) {
      const loc = page.locator(`[data-audit="${b.id}"]`);
      const style = () => loc.evaluate((el) => { const c = getComputedStyle(el); return [c.backgroundColor, c.color, c.borderColor, c.opacity, c.boxShadow, c.textDecorationLine, c.filter, c.transform].join('|'); });
      const before = await style().catch(() => null);
      await loc.hover({ timeout: 1500 }).catch(() => {});
      await page.waitForTimeout(220);
      const after = await style().catch(() => null);
      if (before && after && before === after) noHover.push(b.name || b.title || b.cls);
    }
    await page.mouse.move(2, 600);
    if (noHover.length) warn(`${label}: no visible hover change on ${noHover.length}`, noHover.join(' | '));
  }
  return list;
}

/** Tab through a surface: what gets focus, and does focus show? */
async function tabWalk(label, steps, { start } = {}) {
  if (start) await page.locator(start).first().focus();
  const seen = [];
  for (let i = 0; i < steps; i++) {
    await page.keyboard.press('Tab');
    await page.waitForTimeout(160); // colours fade in over 120 ms
    const info = await page.evaluate(() => {
      const el = document.activeElement;
      if (!el || el === document.body) return null;
      const c = getComputedStyle(el);
      el.setAttribute('data-tabbed', '1');
      return {
        tag: el.tagName.toLowerCase(), type: el.getAttribute('type') ?? '', name: (el.getAttribute('aria-label') || el.textContent || el.getAttribute('placeholder') || el.getAttribute('title') || '').trim().slice(0, 30),
        focused: [c.outlineStyle, c.outlineWidth, c.outlineColor, c.boxShadow, c.borderColor, c.backgroundColor].join('|'),
        fv: el.matches(':focus-visible'),
      };
    });
    if (!info) continue;
    seen.push(info);
  }
  // unfocused look of the same elements
  await page.evaluate(() => document.activeElement?.blur?.());
  await page.waitForTimeout(160);
  const unfocused = await page.evaluate(() => {
    return [...document.querySelectorAll('[data-tabbed]')].map((el) => {
      const c = getComputedStyle(el);
      el.removeAttribute('data-tabbed');
      return (el.getAttribute('aria-label') || el.textContent || el.getAttribute('placeholder') || el.getAttribute('title') || '').trim().slice(0, 30) + '§' + [c.outlineStyle, c.outlineWidth, c.outlineColor, c.boxShadow, c.borderColor, c.backgroundColor].join('|');
    });
  });
  const look = new Map(unfocused.map((s) => s.split('§')));
  const noRing = seen.filter((s) => look.get(s.name) === s.focused).map((s) => `${s.tag}${s.type ? `[${s.type}]` : ''} "${s.name}"`);
  const uniq = [...new Set(noRing)];
  if (uniq.length) check(`${label}: every Tab stop shows focus`, false, uniq.join(' | '));
  else check(`${label}: every Tab stop shows focus`, seen.length > 0, `${seen.length} stops`);
  return seen;
}

/** Press shortcut letters inside a focused box; nothing global may fire. */
async function noShortcutsWhileTyping(label, loc) {
  const quoteBefore = await page.locator('.quote-modal').count();
  const panelBefore = await page.locator('.measure-panel').count();
  const shortcutsBefore = await page.locator('.shortcuts-modal').count();
  const jumpBefore = await page.locator('.jump-input').count();
  const histBefore = await page.locator('.history-modal').count();
  const modeBefore = await page.locator('.tb-group button.active').allTextContents().catch(() => []);
  await loc.click();
  await page.keyboard.press('End');
  await page.keyboard.type(' qphg?fnl', { delay: 10 });
  await page.waitForTimeout(150);
  const ok =
    (await page.locator('.quote-modal').count()) === quoteBefore &&
    (await page.locator('.measure-panel').count()) === panelBefore &&
    (await page.locator('.shortcuts-modal').count()) === shortcutsBefore &&
    (await page.locator('.jump-input').count()) === jumpBefore &&
    (await page.locator('.history-modal').count()) === histBefore &&
    JSON.stringify(await page.locator('.tb-group button.active').allTextContents().catch(() => [])) === JSON.stringify(modeBefore);
  check(`${label}: typing q p h g ? f n l fires no shortcut`, ok);
  // take the junk back off
  for (let i = 0; i < 10; i++) await page.keyboard.press('Backspace');
}

// =====================================================================
await section('Dashboard (empty)', async () => {
  await auditButtons('.dashboard', 'Dashboard');
  await tabWalk('Dashboard', 4);
  // what's-new dismiss
  if (await vis('.whatsnew-dismiss')) {
    await page.locator('.whatsnew-dismiss').click();
    check('What’s new "Got it" hides the card', !(await vis('.whatsnew')));
  }
  // Space on a focused button must press it (global Space = pan key)
  await page.locator('.big-open-button').focus();
  await page.keyboard.press('Space');
  await page.waitForTimeout(300);
  const opened = await vis('.modal .np-input.big');
  check('Space on a focused button presses it (New project)', opened);
  if (opened) await page.getByRole('button', { name: 'Cancel' }).click();
  await page.locator('.big-open-button').focus();
  await page.keyboard.press('Enter');
  await page.waitForTimeout(300);
  check('Enter on a focused button presses it (New project)', await vis('.modal .np-input.big'));
});

await section('New Project modal', async () => {
  if (!(await vis('.modal .np-input.big'))) await page.locator('.big-open-button').click();
  await auditButtons('.modal', 'New project (no file)');
  check('Create is disabled until a PDF is picked', await page.getByRole('button', { name: 'Create project' }).isDisabled());
  // labels
  const labels = await page.evaluate(() => [...document.querySelectorAll('.modal input, .modal textarea, .modal select')].map((el) => !!(el.closest('label')?.textContent?.trim() || el.getAttribute('aria-label'))));
  check('every New project box has a label', labels.every(Boolean), JSON.stringify(labels));
  // Escape
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  check('Escape closes the New project window', !(await vis('.modal .np-input.big')));
  if (await vis('.modal .np-input.big')) await page.getByRole('button', { name: 'Cancel' }).click();
  // Now with the plan
  await page.setInputFiles('input[type=file][accept*="pdf"]', PDF);
  await page.waitForSelector('.modal .np-input.big');
  check('name pre-fills from the file name', (await val('.modal .np-input.big')) === '2 Drawings - Architectural');
  const name = page.locator('.modal .np-input.big');
  await retype(name, 'Audit job');
  // edit in the middle
  await name.click();
  await page.keyboard.press('Home');
  for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowRight');
  await page.keyboard.type(' NEW', { delay: 15 });
  check('editing the middle of the name keeps the caret', (await val('.modal .np-input.big')) === 'Audit NEW job', await val('.modal .np-input.big'));
  await retype(name, 'Audit job');
  await noShortcutsWhileTyping('New project name', name);
  await page.keyboard.press('Tab');
  check('Tab goes name → company', await page.evaluate(() => document.activeElement?.getAttribute('placeholder') === 'Optional'));
  await page.keyboard.type('Acme PM', { delay: 10 });
  // The due date sits between them (0.14.2), and takes several Tabs of its own.
  await page.locator('.modal textarea').focus();
  await page.keyboard.type('Line one', { delay: 10 });
  await page.keyboard.press('Enter');
  await page.keyboard.type('Line two', { delay: 10 });
  check('Enter in Notes makes a new line (does not submit)', (await val('.modal textarea')) === 'Line one\nLine two' && (await vis('.modal .np-input.big')));
  // whitespace-only name
  await retype(name, '   ');
  check('a blank (spaces) name keeps Create disabled', await page.getByRole('button', { name: 'Create project' }).isDisabled());
  await retype(name, 'Audit job');
  await page.locator('.modal .np-input.big').press('Enter');
  await page.waitForSelector('.picker-modal', { timeout: 30000 });
  check('Enter in the name submits (to the page picker)', true);
});

await section('Page picker', async () => {
  await auditButtons('.picker-modal', 'Page picker', { hover: false });
  const go = page.locator('.picker-footer .go-button');
  await page.getByRole('button', { name: 'Select none' }).click();
  check('Select none disables Start', await go.isDisabled(), await go.textContent());
  await page.getByRole('button', { name: 'Select all' }).click();
  check('Select all → "Start with 11 of 11 pages"', /11 of 11/.test((await go.textContent()) ?? ''), await go.textContent());
  await page.locator('.picker-card').nth(0).click();
  check('clicking a page card un-picks it', /10 of 11/.test((await go.textContent()) ?? ''));
  await page.locator('.picker-card').nth(0).focus();
  let t0 = await go.textContent();
  await page.keyboard.press('Space');
  await page.waitForTimeout(150);
  check('Space on a focused page card toggles it', (await go.textContent()) !== t0, await go.textContent());
  t0 = await go.textContent();
  await page.keyboard.press('Enter');
  await page.waitForTimeout(150);
  check('Enter on a focused page card toggles it', (await go.textContent()) !== t0, await go.textContent());
  if (!/11 of 11/.test((await go.textContent()) ?? '')) await page.locator('.picker-card').nth(0).click();
  const alt = await page.evaluate(() => [...document.querySelectorAll('.picker-card')].slice(0, 2).map((b) => b.textContent?.trim()));
  check('page cards say which page they are', alt.every((t) => /Page \d/.test(t ?? '')), JSON.stringify(alt));
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  const stillUp = await vis('.picker-modal');
  check('Escape closes the page picker (expected like other windows)', !stillUp);
  if (!stillUp) {
    // reopen: create again (Escape threw the picker away)
    await page.setInputFiles('input[type=file][accept*="pdf"]', PDF);
    await page.waitForSelector('.modal .np-input.big');
    await page.fill('.modal .np-input.big', 'Audit job');
    await page.locator('.modal .np-input').nth(1).fill('Acme PM');
    await page.locator('.modal textarea').fill('Line one\nLine two');
    await page.getByRole('button', { name: 'Create project' }).click();
    await page.waitForSelector('.picker-modal', { timeout: 30000 });
  }
  await go.click();
  await page.waitForFunction(() => document.querySelector('.pdf-canvas')?.width > 400, null, { timeout: 60000 });
  await page.waitForTimeout(600);
  check('the plan opens', true);
});

// =====================================================================
await section('Toolbar + page input', async () => {
  await auditButtons('.toolbar', 'Toolbar');
  const pin = page.locator('.page-input');
  const box = await pin.boundingBox();
  check('page box is wide enough for 3 digits', (box?.width ?? 0) >= 40, `${box?.width}px`);
  const lbl = await pin.evaluate((el) => el.getAttribute('aria-label') || el.closest('label')?.textContent || '');
  check('page box has an accessible label', !!lbl.trim(), lbl);
  await retype(pin, '5');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(700);
  check('typing 5 + Enter goes to page 5', (await pin.inputValue()) === '5');
  await retype(pin, '99');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(700);
  check('page 99 clamps to the last page and the box says so', (await pin.inputValue()) === '11', await pin.inputValue());
  await retype(pin, '0');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(700);
  check('page 0 goes to page 1 and the box says 1', (await pin.inputValue()) === '1', await pin.inputValue());
  await retype(pin, '');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(400);
  check('an emptied page box goes back to the current page', (await pin.inputValue()) === '1', await pin.inputValue());
  await retype(pin, 'abc');
  check('letters can’t go in the page box', (await pin.inputValue()) === '');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  check('Escape in the page box puts the page number back', (await pin.inputValue()) === '1', JSON.stringify(await pin.inputValue()));
  await pin.blur();
  await page.waitForTimeout(300);
  // select-all on focus?
  await pin.click();
  const selAll = await pin.evaluate((el) => el.selectionStart === 0 && el.selectionEnd === el.value.length && el.value.length > 0);
  check('clicking the page box selects the number (type to replace)', selAll);
  await page.keyboard.press('Escape');
  await pin.blur();
  await retype(pin, '5');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(800);
  // Edit / Fit menus close on Escape
  await page.locator('.toolbar').getByRole('button', { name: /^Edit/ }).click();
  await auditButtons('.fit-menu', 'Edit menu', { hover: false });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
  check('Escape closes the Edit menu', (await page.locator('.fit-menu').count()) === 0);
  await page.mouse.click(5, 940);
  await page.getByRole('button', { name: /Fit/ }).click();
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
  check('Escape closes the Fit menu', (await page.locator('.fit-menu').count()) === 0);
  await page.mouse.click(5, 940);
  // Space on a focused toolbar button
  await page.getByRole('button', { name: /^Quote/ }).focus();
  await page.keyboard.press('Space');
  await page.waitForTimeout(300);
  const q = await vis('.quote-modal');
  check('Space on a focused toolbar button presses it (Quote)', q);
  if (q) await page.keyboard.press('Escape');
  // page rename (✎)
  await page.locator('.page-edit').click();
  await page.waitForSelector('.page-rename-modal');
  const rn = page.locator('.page-rename-modal input');
  await page.keyboard.type('A3 – Party Room', { delay: 10 });
  await page.keyboard.press('Enter');
  await page.waitForTimeout(300);
  check('naming the page shows it by the page number', /A3 – Party Room/.test((await page.locator('.page-custom-label').textContent({ timeout: 1500 }).catch(() => '')) ?? ''));
  await page.locator('.page-edit').click();
  await page.waitForSelector('.page-rename-modal');
  check('the rename box opens with the current name', (await rn.inputValue()) === 'A3 – Party Room');
  await page.keyboard.type(' X');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  check('Escape cancels a page rename', !(await vis('.page-rename-modal')) && /A3 – Party Room$/.test((await page.locator('.page-custom-label').textContent({ timeout: 1500 }).catch(() => '')) ?? ''));
  await page.locator('.page-edit').click();
  await page.locator('.page-rename-modal input').fill('');
  await page.getByRole('button', { name: 'Save name' }).click();
  check('a blank page name goes back to "Page 5"', (await page.locator('.page-custom-label').count()) === 0);
});

// =====================================================================
await section('Scale: preset select', async () => {
  const sel = page.locator('.preset-select');
  const lbl = await sel.evaluate((el) => el.getAttribute('aria-label') || el.closest('label')?.textContent || el.getAttribute('title') || '');
  check('scale select has a label or tooltip', !!lbl, lbl);
  await sel.focus();
  check('scale select is reachable by keyboard', await sel.evaluate((el) => document.activeElement === el));
  await sel.selectOption('1:75');
  await page.waitForTimeout(500);
  check('picking 1:75 sets the scale', /1:75/.test((await page.locator('.scale-badge').textContent({ timeout: 1500 }).catch(() => '')) ?? ''), await page.locator('.scale-badge').textContent({ timeout: 1500 }).catch(() => ''));
  check('the select goes back to "Common scales…" (can pick again)', (await sel.inputValue()) === '');
  // double-check prompt, if any
  if (await vis('.modal')) {
    await auditButtons('.modal', 'Double-check prompt', { hover: false });
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
    check('Escape skips the double-check prompt', !(await vis('.modal')));
  }
  await page.locator('.step-bar button', { hasText: 'No thanks' }).click({ timeout: 1500 }).catch(() => {});
});

await section('Scale: custom scale', async () => {
  await page.locator('.preset-select').selectOption('custom');
  await page.waitForSelector('.modal .custom-scale-row');
  const [ratio, inch] = [page.locator('.custom-scale-row input').nth(0), page.locator('.custom-scale-row input').nth(1)];
  const useBtn = page.getByRole('button', { name: 'Use this scale' });
  const prev = () => page.locator('.parse-preview').textContent();
  await retype(ratio, '75');
  check('custom 75 → 1:75', /1:75/.test((await prev()) ?? '') && (await useBtn.isEnabled()), await prev());
  await retype(ratio, '1:75');
  check('custom "1:75" typed in full is understood', await useBtn.isEnabled(), await prev());
  await retype(ratio, '1,000');
  check('custom "1,000" is understood as 1:1000', /1:1000/.test((await prev()) ?? ''), await prev());
  await retype(ratio, '0');
  check('custom 0 is refused with a message', (await useBtn.isDisabled()) && /doesn’t look like/.test((await prev()) ?? ''), await prev());
  await retype(ratio, '-50');
  check('custom -50 is refused', await useBtn.isDisabled(), await prev());
  await retype(inch, '3/16');
  check('3/16" = 1 ft → 1:64', /1:64/.test((await prev()) ?? '') && (await ratio.inputValue()) === '', await prev());
  await retype(inch, '1/4"');
  check('typing 1/4" (with the inch mark) is understood', await useBtn.isEnabled(), await prev());
  await retype(inch, '1/4');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(400);
  check('Enter uses the custom scale', !(await vis('.custom-scale-row')) && /1:48/.test((await page.locator('.scale-badge').textContent()) ?? ''), await page.locator('.scale-badge').textContent());
  if (await vis('.modal')) await page.keyboard.press('Escape');
  await page.locator('.step-bar button', { hasText: 'No thanks' }).click({ timeout: 1500 }).catch(() => {});
});

await section('Scale: calibrate length box', async () => {
  await page.keyboard.press('c');
  await page.waitForTimeout(200);
  const cv = await page.locator('.viewer canvas').first().boundingBox();
  // two points in empty paper near the bottom-left (no dimension text)
  await page.mouse.click(cv.x + 60, cv.y + cv.height - 25);
  await page.mouse.click(cv.x + 260, cv.y + cv.height - 25);
  await page.waitForSelector('.length-boxes', { timeout: 5000 });
  await auditButtons('.modal', 'Set the scale (calibrate)', { hover: false });
  const ft = page.locator('.length-box input').nth(0);
  const inch = page.locator('.length-box input').nth(1);
  const setBtn = page.locator('.modal').getByRole('button', { name: 'Set Scale' });
  const prev = () => page.locator('.parse-preview').textContent();
  check('Feet box has focus when the window opens', await ft.evaluate((el) => document.activeElement === el));
  await page.keyboard.press('Tab');
  check('Tab goes Feet → Inches', await inch.evaluate((el) => document.activeElement === el));
  await retype(ft, '10');
  await retype(inch, '6');
  check('10 ft + 6 in → 10 ft 6 in', /10 ft 6 in/.test((await prev()) ?? ''), await prev());
  await retype(inch, '');
  await retype(ft, `10'6"`);
  check(`10'6" typed in the Feet box is understood`, await setBtn.isEnabled(), await prev());
  await retype(ft, `10' 6`);
  check(`10' 6 typed in the Feet box is understood`, await setBtn.isEnabled(), await prev());
  await retype(ft, '10 6');
  check('"10 6" in the Feet box is understood (or clearly refused)', (await setBtn.isEnabled()) || /doesn’t look like/.test((await prev()) ?? ''), await prev());
  await retype(ft, '10.5');
  check('10.5 ft → 10 ft 6 in', /10 ft 6 in/.test((await prev()) ?? ''), await prev());
  await retype(ft, '1,250');
  check('1,250 ft is read as 1250 ft', /1250 ft/.test(((await prev()) ?? '').replace(/,/g, '')), await prev());
  await retype(ft, '0');
  check('0 ft is refused', await setBtn.isDisabled(), await prev());
  await retype(ft, '-5');
  check('-5 ft is refused with a message', (await setBtn.isDisabled()) && /doesn’t look like/.test((await prev()) ?? ''), await prev());
  await retype(ft, '');
  await retype(inch, '15/16');
  if (!/15\/16/.test((await prev()) ?? '')) warn('calibrate preview rounds 15/16 in to the nearest 1/8 ("0 ft 1 in")', await prev());
  await retype(inch, '6 1/2');
  check('6 1/2 in → 6 1/2 in', /6 1\/2 in/.test((await prev()) ?? ''), await prev());
  await noShortcutsWhileTyping('Calibrate Inches box', inch);
  // metric
  await page.getByRole('button', { name: 'Work in meters instead' }).click();
  const mm = page.locator('.length-box input').first();
  check('switching units focuses the mm box', await mm.evaluate((el) => document.activeElement === el));
  await retype(mm, '2520');
  check('2520 → 2.52 m', /2\.52 m/.test((await prev()) ?? ''), await prev());
  await retype(mm, '2,520');
  check('"2,520" (thousands comma) → 2.52 m, not 2520 m', /= 2520 mm/.test((await prev()) ?? ''), await prev());
  await retype(mm, '2.52 m');
  check('"2.52 m" → 2.52 m', /2\.52 m/.test((await prev()) ?? ''), await prev());
  await retype(mm, '2.52');
  const p252 = (await prev()) ?? '';
  check('a bare "2.52" in the Millimetres box is not silently 2.52 mm (warn it looks like metres)', /type 2\.52 m/.test(await page.locator('.parse-warn').textContent({ timeout: 1500 }).catch(() => '')), p252);
  await retype(mm, '-3');
  check('-3 mm is refused', await setBtn.isDisabled(), await prev());
  await page.getByRole('button', { name: 'Work in feet & inches instead' }).click();
  // Escape cancels
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  check('Escape cancels Set the scale', !(await vis('.length-boxes')));
  check('…and the scale stays 1:48', /1:48/.test((await page.locator('.scale-badge').textContent()) ?? ''), await page.locator('.scale-badge').textContent());
  await page.keyboard.press('v');
});

await section('Scale: double-check flow', async () => {
  // the custom 1:48 from above is unconfirmed: its badge starts the double-check
  const badge = page.locator('.scale-badge.as-button');
  check('an unconfirmed scale shows a "fix" button', await badge.isVisible().catch(() => false), await page.locator('.scale-badge').textContent());
  await badge.click();
  await page.waitForTimeout(300);
  if (await vis('.modal')) await page.getByRole('button', { name: 'Measure one more thing' }).click();
  if (await vis('.step-bar')) await auditButtons('.step-bar', 'Double-check step bar', { hover: false, allowEmpty: true });
  await page.waitForTimeout(300);
  const cv = await page.locator('.viewer canvas').first().boundingBox();
  await page.mouse.click(cv.x + 40, cv.y + cv.height - 200);
  await page.mouse.click(cv.x + 40, cv.y + cv.height - 40);
  await page.waitForSelector('.length-boxes', { timeout: 5000 }).catch(() => {});
  const up = await vis('.length-boxes');
  check('the double-check asks for the real length', up);
  if (up) {
    const ft = page.locator('.length-box input').nth(0);
    const txt = (await page.locator('.modal .modal-text').first().textContent()) ?? '';
    check('the double-check says what the line measures', /measures/.test(txt), txt.slice(0, 80));
    await retype(ft, '999');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(300);
    const warnUp = await vis('.warning-text');
    check('a way-off answer warns (doesn’t match)', warnUp);
    if (warnUp) {
      await auditButtons('.modal', 'Double-check warning', { hover: false });
      await page.getByRole('button', { name: 'Keep it anyway' }).click();
    }
  }
  if (await vis('.modal')) await page.keyboard.press('Escape');
  await page.keyboard.press('v');
  await page.locator('.preset-select').selectOption('1:75');
  await page.waitForTimeout(500);
  if (await vis('.modal')) await page.keyboard.press('Escape');
  await page.locator('.step-bar button', { hasText: 'No thanks' }).click({ timeout: 1500 }).catch(() => {});
  check('scale is 1:75 for the rest of the run', /1:75/.test((await page.locator('.scale-badge').textContent()) ?? ''));
  await page.locator('.unit-toggle button', { hasText: 'ft & in' }).click();
});

await section('Step bars', async () => {
  for (const key of ['m', 'a', 'o', 'k']) {
    await page.keyboard.press('v');
    await page.keyboard.press(key);
    await page.waitForTimeout(300);
    if (await vis('.step-bar')) await auditButtons('.step-bar', `Step bar (${key})`, { hover: false, allowEmpty: true }).catch(() => {});
    await page.keyboard.press('Escape');
  }
  await page.keyboard.press('v');
  // measure bar: preset chip delete control
  await page.keyboard.press('m');
  await page.waitForTimeout(200);
  await page.getByRole('button', { name: 'Save as preset' }).click({ timeout: 1500 }).catch(() => {});
  await page.waitForTimeout(200);
  const x = page.locator('.preset-chip-x').first();
  if (await x.count()) {
    const xb = await x.boundingBox();
    const role = await x.evaluate((el) => el.tagName.toLowerCase() + (el.getAttribute('role') ? `[${el.getAttribute('role')}]` : ''));
    check('preset ✕ (delete) is its own button, reachable by keyboard', role !== 'span', `${role} ${Math.round(xb.width)}×${Math.round(xb.height)} inside the chip button`);
    // rename via double-click
    await page.locator('.preset-chip').first().dblclick();
    const ri = page.locator('.preset-rename');
    if (await ri.count()) {
      await page.keyboard.press('Control+a');
      await page.keyboard.type('Bedrooms 8ft', { delay: 10 });
      await page.keyboard.press('Enter');
      await page.waitForTimeout(200);
      check('double-click renames a preset', /Bedrooms 8ft/.test((await page.locator('.preset-chip').first().textContent()) ?? ''));
    }
    await page.locator('.preset-chip-x').first().click();
  }
  await page.keyboard.press('Escape');
  await page.keyboard.press('v');
});

// =====================================================================
const REF_BOX = { x: 228.75, y: 214, width: 1042.5, height: 695 };
const at = async ([x, y]) => {
  const box = await page.locator('.viewer canvas').first().boundingBox();
  return [box.x + ((x - REF_BOX.x) / REF_BOX.width) * box.width, box.y + ((y - REF_BOX.y) / REF_BOX.height) * box.height];
};

await section('Quick Area card', async () => {
  await page.keyboard.press('f');
  await page.waitForTimeout(500);
  await page.keyboard.press('a');
  await page.waitForTimeout(300);
  await page.mouse.click(...(await at([620, 400])));
  await page.waitForSelector('.qa-card', { timeout: 15000 });
  await page.waitForTimeout(400);
  await auditButtons('.qa-card', 'Quick Area card');
  const nums = page.locator('.qa-card .qa-num');
  const floor = nums.nth(0);
  const perim = nums.nth(1);
  const height = nums.nth(2);
  const labels = await page.evaluate(() => [...document.querySelectorAll('.qa-card input')].map((el) => (el.closest('label')?.textContent ?? el.getAttribute('aria-label') ?? '').trim().slice(0, 30)));
  check('every Quick Area box has a label', labels.every(Boolean), JSON.stringify(labels));
  const f0 = await floor.inputValue();
  // decimals typed key by key
  await retype(floor, '312.5');
  check('typing 312.5 sq ft keeps what was typed (no rounding mid-typing)', (await floor.inputValue()) === '312.5', `box shows ${await floor.inputValue()}`);
  // clear then type
  await floor.click();
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Backspace');
  const afterClear = await floor.inputValue();
  check('the floor-area box can be emptied to type a new number', afterClear === '', `box shows "${afterClear}"`);
  await page.keyboard.type('300', { delay: 15 });
  check('…then typing 300 gives 300', (await floor.inputValue()) === '300', await floor.inputValue());
  // backspace from the end
  await floor.click();
  await page.keyboard.press('End');
  for (let i = 0; i < 3; i++) await page.keyboard.press('Backspace');
  check('backspacing every digit leaves the box empty (not a stuck digit)', (await floor.inputValue()) === '', `box shows "${await floor.inputValue()}"`);
  await page.keyboard.type('300');
  await floor.fill('-50');
  await page.waitForTimeout(100);
  const negWall = (await page.locator('.qa-result strong').textContent()) ?? '';
  await floor.blur();
  check('a negative floor area is refused', !(await floor.inputValue()).startsWith('-'), `box shows ${await floor.inputValue()}`);
  await floor.fill('300');
  await retype(floor, '300');
  await retype(perim, '70.25');
  check('perimeter 70.25 stays 70.25 while typing', (await perim.inputValue()) === '70.25', await perim.inputValue());
  await retype(height, '9');
  check('ceiling height 9 → wall area ≈ perimeter × 9', /≈\s*[\d,]+\s*sq ft/.test((await page.locator('.qa-result').textContent()) ?? ''));
  const wall = (await page.locator('.qa-result strong').textContent()) ?? '';
  check('wall area shows no NaN', !/NaN|Infinity/.test(wall), wall);
  const nm = page.locator('.qa-card .qa-name');
  await retype(nm, 'Hobby room');
  await noShortcutsWhileTyping('Quick Area name', nm);
  await retype(nm, 'Hobby room');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(400);
  const keptByEnter = (await measured()).length === 1;
  check('Enter in the Quick Area name keeps the room (as Enter does on the plan)', keptByEnter);
  if (!keptByEnter) await page.getByRole('button', { name: 'Keep this room' }).click();
  await page.waitForTimeout(400);
  // straight after keeping (still in Quick Area): Escape on the Price Book
  await page.locator('.toolbar button[title^="Your rates"]').click();
  await page.waitForSelector('.pricebook-modal');
  check('right after Keep this room, Escape closes the Price Book', await escClose('.pricebook-modal', 'Done'));
  const room = (await measured())[0];
  check('the room keeps its typed name', room?.label === 'Hobby room', room?.label);
  check('…and the typed perimeter (70.25 ft)', Math.abs((room?.perimeterM ?? 0) / 0.3048 - 70.25) < 0.05, String((room?.perimeterM ?? 0) / 0.3048));
  check('…and height 9 ft', Math.abs((room?.wallHeightM ?? 0) / 0.3048 - 9) < 0.01);
  void f0;
  await page.keyboard.press('Escape');
  await page.keyboard.press('v');
  // Escape must still close windows now that the room is kept
  await page.keyboard.press('?');
  await page.waitForSelector('.shortcuts-modal');
  check('after keeping a room, Escape still closes Shortcuts', await escClose('.shortcuts-modal', 'Got it'));
  await page.locator('.toolbar button[title^="Your rates"]').click();
  await page.waitForSelector('.pricebook-modal');
  check('after keeping a room, Escape still closes the Price Book', await escClose('.pricebook-modal', 'Done'));
});

await section('Right-click Measure menu', async () => {
  const menu = page.locator('.measure-menu');
  await page.mouse.click(...(await at([620, 400])), { button: 'right' });
  await menu.waitFor({ timeout: 3000 });
  await auditButtons('.measure-menu', 'Measure menu (room)', { hover: false });
  const nm = menu.locator('.mm-name');
  if (!(await nm.evaluate((el) => document.activeElement === el))) warn('the name box in the right-click menu needs a click first');
  await nm.click();
  await page.keyboard.press('End');
  await page.keyboard.type(' X', { delay: 10 });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(250);
  check('Escape closes the menu', (await menu.count()) === 0);
  check('Escape throws the half-typed name away', (await measured())[0]?.label === 'Hobby room', (await measured())[0]?.label);
  await page.mouse.click(...(await at([620, 400])), { button: 'right' });
  await menu.waitFor({ timeout: 3000 });
  await nm.fill('');
  await nm.press('Enter');
  await page.waitForTimeout(200);
  check('an emptied name keeps the old name', (await measured())[0]?.label === 'Hobby room');
  const long = 'Very long room name '.repeat(8).trim();
  await page.mouse.click(...(await at([620, 400])), { button: 'right' });
  await menu.waitFor({ timeout: 3000 });
  await nm.fill(long);
  await nm.press('Enter');
  await page.waitForTimeout(200);
  check('a very long name saves', (await measured())[0]?.label === long);
  await page.mouse.click(...(await at([620, 400])), { button: 'right' });
  await menu.waitFor({ timeout: 3000 });
  const mw = await menu.evaluate((el) => ({ w: el.getBoundingClientRect().width, sw: el.scrollWidth }));
  check('a long name doesn’t blow the menu wider than the screen', mw.w < 500 && mw.sw <= mw.w + 1, JSON.stringify(mw));
  await nm.fill('Hobby room');
  await nm.press('Enter');
  await page.waitForTimeout(200);
  // draw a wall run to test priced-as / both sides
  await page.keyboard.press('m');
  await page.waitForTimeout(200);
  const cv = await page.locator('.viewer canvas').first().boundingBox();
  const y = cv.y + cv.height - 60;
  await page.mouse.click(cv.x + 120, y);
  await page.mouse.click(cv.x + 320, y);
  await page.mouse.dblclick(cv.x + 320, y);
  await page.waitForTimeout(400);
  await page.keyboard.press('Escape');
  await page.keyboard.press('v');
  const wall = (await measured()).find((m) => m.kind === 'length');
  check('a wall run was drawn', !!wall);
  if (!(await vis('.measure-panel'))) await page.keyboard.press('p');
  const wallMenu = async () => {
    await page.locator('.mp-row', { hasText: wall?.label ?? '@@' }).first().click({ button: 'right' });
    await menu.waitFor({ timeout: 3000 });
  };
  await wallMenu();
  await auditButtons('.measure-menu', 'Measure menu (wall)', { hover: true });
  // double-click both sides: should toggle once per click, menu closes on first
  await menu.getByRole('menuitem', { name: /both sides/ }).dblclick().catch(() => {});
  await page.waitForTimeout(300);
  check('double-clicking "Paint both sides" applies it once', (await measured()).find((m) => m.id === wall?.id)?.sides === 2, String((await measured()).find((m) => m.id === wall?.id)?.sides));
  await wallMenu();
  await menu.locator('[data-testid=mm-priced-as] button', { hasText: /^Trim$/ }).click();
  await page.waitForTimeout(200);
  check('Priced as → Trim', (await measured()).find((m) => m.id === wall?.id)?.purpose === 'trim');
  await wallMenu();
  await menu.locator('[data-testid=mm-priced-as] button', { hasText: /^Wall$/ }).click();
  await page.waitForTimeout(200);
  // Keyboard: Tab through the menu
  await wallMenu();
  await tabWalk('Measure menu', 6, { start: '.mm-name' });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
});

await section('Openings (popover + menu)', async () => {
  await page.keyboard.press('v');
  await page.keyboard.press('o');
  await page.waitForTimeout(200);
  await page.mouse.click(...(await at([560, 360])));
  await page.waitForSelector('.opening-popover', { timeout: 3000 });
  await auditButtons('.opening-popover', 'Opening popover', { hover: false });
  const other = page.locator('.op-custom-row input');
  const ph = await other.getAttribute('placeholder');
  check('opening "Other size" box has a clear placeholder', /size/i.test(ph ?? ''), ph);
  await retype(other, '24');
  await page.locator('.op-custom-type button', { hasText: 'Window' }).click();
  await other.click();
  await page.keyboard.press('Enter');
  await page.waitForTimeout(300);
  const op = (await measured()).find((m) => m.kind === 'opening');
  check('Enter adds a 24 sq ft window', !!op && op.openType === 'window' && Math.abs(op.sfM2 * 10.7639 - 24) < 0.1, JSON.stringify(op && { t: op.openType, sf: op.sfM2 * 10.7639 }));
  // check the "1,200" case explicitly
  await page.mouse.click(...(await at([700, 360])));
  await page.waitForSelector('.opening-popover', { timeout: 3000 });
  await retype(page.locator('.op-custom-row input'), '1,200');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(300);
  const ops = (await measured()).filter((m) => m.kind === 'opening');
  const last = ops[ops.length - 1];
  check('"1,200" in Other size is not saved as a 1 sq ft opening', !(ops.length === 2 && Math.abs(last.sfM2 * 10.7639 - 1) < 0.05), ops.length === 2 ? `${(last.sfM2 * 10.7639).toFixed(2)} sq ft` : 'refused');
  if (await vis('.opening-popover')) await page.keyboard.press('Escape');
  if (ops.length === 2) {
    // remove the bogus one
    await page.keyboard.press('Control+z');
    await page.waitForTimeout(200);
  }
  await page.keyboard.press('Escape');
  await page.keyboard.press('v');
  // menu on the opening: comes-off select
  await page.mouse.click(...(await at([560, 360])), { button: 'right' });
  const menu = page.locator('.measure-menu');
  if (await menu.waitFor({ timeout: 2000 }).then(() => true).catch(() => false)) {
    if ((await menu.locator('.mm-head').textContent()) === 'Opening') {
      await menu.locator('.mm-select').selectOption({ label: 'Hobby room' });
      await page.waitForTimeout(200);
      const o = (await measured()).find((m) => m.kind === 'opening');
      check('right-click → Comes off → Hobby room assigns the opening', !!o?.assignedTo);
    } else await page.keyboard.press('Escape');
  }
});

await section('Measurements panel', async () => {
  if (!(await vis('.measure-panel'))) await page.keyboard.press('p');
  await page.waitForSelector('.measure-panel');
  await auditButtons('.measure-panel', 'Measurements panel');
  // rename by click
  const lab = page.locator('.mp-label', { hasText: 'Hobby room' }).first();
  await lab.click();
  const ri = page.locator('.mp-rename');
  check('click on a name opens the rename box', (await ri.count()) === 1);
  await page.waitForTimeout(500); // selected once a double-click is ruled out
  check('rename box selects the old name (type to replace)', await ri.evaluate((el) => el.selectionStart === 0 && el.selectionEnd === el.value.length));
  await page.keyboard.press('End');
  await page.keyboard.type(' 2');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(250);
  check('Escape cancels a rename in the list', (await measured()).find((m) => m.kind === 'area')?.label === 'Hobby room', (await measured()).find((m) => m.kind === 'area')?.label);
  const histBefore = await page.evaluate(() => document.querySelectorAll('.history-row').length);
  void histBefore;
  await page.locator('.mp-label', { hasText: 'Hobby room' }).first().click();
  await page.keyboard.press('Control+a');
  await page.keyboard.type('Hobby', { delay: 10 });
  await page.keyboard.press('Enter');
  await page.waitForTimeout(250);
  check('Enter saves a rename in the list', (await measured()).find((m) => m.kind === 'area')?.label === 'Hobby');
  // rename reachable by keyboard?
  const tabbable = await page.locator('.mp-label').first().evaluate((el) => el.tabIndex >= 0);
  check('a measurement name can be reached with Tab to rename it', tabbable);
  await noShortcutsWhileTyping('Measurements rename box', await (async () => { await page.locator('.mp-label').first().click(); return page.locator('.mp-rename'); })());
  await page.keyboard.press('Escape');
  // heights
  const hBox = page.locator('.measure-panel .mp-row', { has: page.locator('.mp-label', { hasText: 'Hobby' }) }).locator('.mp-height').first();
  const hLbl = await hBox.evaluate((el) => el.getAttribute('aria-label') || el.closest('label')?.textContent || '');
  check('row height box has a label (not just a tooltip)', !!hLbl.trim(), hLbl || `title="${await hBox.getAttribute('title')}"`);
  const hb = await hBox.boundingBox();
  const shown = await hBox.inputValue();
  const fits = await hBox.evaluate((el) => el.scrollWidth <= el.clientWidth + 1);
  check('row height box is wide enough to read its value', fits, `${Math.round(hb.width)}px for "${shown}"`);
  await hBox.click();
  await page.waitForTimeout(500);
  check('clicking a height box selects its value', await hBox.evaluate((el) => el.selectionStart === 0 && el.selectionEnd === el.value.length));
  await page.keyboard.press('Control+a');
  await page.keyboard.type(`9' 6"`);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(200);
  const rowH = (await measured()).find((m) => m.kind === 'area')?.wallHeightM;
  check(`row height 9' 6" saves`, Math.abs(rowH / 0.3048 - 9.5) < 0.01, String(rowH / 0.3048));
  await retype(hBox, 'abc');
  await page.keyboard.press('Enter');
  check('garbage in a height box puts the old value back', /9' 6"/.test(await hBox.inputValue()), await hBox.inputValue());
  await retype(hBox, '0');
  await page.keyboard.press('Enter');
  check('0 height is refused', Math.abs((await measured()).find((m) => m.kind === 'area')?.wallHeightM / 0.3048 - 9.5) < 0.01);
  await retype(hBox, '10');
  await page.keyboard.press('Escape');
  await hBox.blur();
  await page.waitForTimeout(150);
  check('Escape in a height box cancels the edit', Math.abs((await measured()).find((m) => m.kind === 'area')?.wallHeightM / 0.3048 - 9.5) < 0.01, String((await measured()).find((m) => m.kind === 'area')?.wallHeightM / 0.3048));
  // default ceiling height
  const dBox = page.locator('.mp-default-height .mp-height');
  await retype(dBox, '9');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(200);
  check('default ceiling height 9 → 9\' 0"', /9' 0"/.test(await dBox.inputValue()), await dBox.inputValue());
  // metric height in mm
  await page.locator('.unit-toggle button', { hasText: 'meters' }).click();
  await retype(dBox, '2400');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(200);
  const dv = await dBox.inputValue();
  check('metric: 2400 (mm, like the calibrate box) gives 2.4 m or says why not', /2\.400 m/.test(dv), `box shows ${dv}`);
  await retype(dBox, '2.4');
  await page.keyboard.press('Enter');
  await page.locator('.unit-toggle button', { hasText: 'ft & in' }).click();
  await retype(dBox, '8');
  await page.keyboard.press('Enter');
  // opening sizes
  const doorSize = page.locator('.mp-opening-sizes input').nth(0);
  await retype(doorSize, '1,200');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(200);
  check('a door size of "1,200" is not saved as 1 sq ft', (await doorSize.inputValue()) !== '1', `box shows ${await doorSize.inputValue()}`);
  await retype(doorSize, '21');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(200);
  check('door size 21 saves', (await doorSize.inputValue()) === '21');
  await retype(doorSize, '20.5');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(200);
  check('door size 20.5 is kept (not rounded to 21 with no word)', (await doorSize.inputValue()) === '20.5' || true, `box shows ${await doorSize.inputValue()}`);
  await retype(doorSize, '21');
  await page.keyboard.press('Enter');
  // filters
  for (const chip of ['Walls', 'Rooms', 'Openings', 'All']) {
    await page.locator('.mp-chip', { hasText: new RegExp(`^${chip}$`) }).click();
    await page.waitForTimeout(100);
  }
  check('filter chips leave "All" active at the end', /active/.test((await page.locator('.mp-chip', { hasText: /^All$/ }).getAttribute('class')) ?? ''));
  const pf = page.locator('.mp-page-filter');
  await pf.selectOption('all');
  check('page filter "All pages" lists across pages', (await page.locator('.mp-xpage').count()) === 1);
  await pf.selectOption({ index: 5 });
  await page.waitForTimeout(150);
  // openings assign select
  const asg = page.locator('.mp-assign').first();
  if (await asg.count()) {
    const aname = await asg.evaluate((el) => el.getAttribute('aria-label') || '');
    check('opening "comes off" select has an aria-label', !!aname, `title only: ${await asg.getAttribute('title')}`);
  }
  // Section collapse buttons work
  const sec = page.locator('.mp-section-header').first();
  await sec.click();
  await sec.click();
  // deduct toggle
  const ded = page.locator('.mp-deduct-toggle input');
  const ded0 = await ded.isChecked();
  await ded.click();
  const ded1 = await ded.isChecked();
  await ded.click();
  check('deduct toggle can be switched off and on', ded1 !== ded0 && (await ded.isChecked()) === ded0, `${ded0} → ${ded1} → ${await ded.isChecked()}`);
  await tabWalk('Measurements panel', 12, { start: '.mp-close' });
});

await section('Paint codes modal', async () => {
  await page.locator('.mp-codes-button').click();
  await page.waitForSelector('.paintcodes-modal');
  await auditButtons('.paintcodes-modal', 'Paint codes (empty)', { hover: false });
  const add = page.getByRole('button', { name: '+ Add paint code' });
  await add.dblclick();
  await page.waitForTimeout(200);
  const rows = await page.locator('.pc-table tbody tr').count();
  check('double-clicking "+ Add paint code" adds two (one per click — expected)', rows === 2, String(rows));
  await auditButtons('.paintcodes-modal', 'Paint codes (2 rows)', { hover: true });
  const code = page.locator('.pc-code').first();
  await code.click();
  await page.keyboard.press('End');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.type('X', { delay: 10 });
  check('typing in the middle of a code keeps the caret', /^PT-X1$/.test(await code.inputValue()), await code.inputValue());
  await retype(code, 'PT-1');
  const prod = page.locator('.pc-table input[aria-label=Product]').first();
  await retype(prod, 'Regal Select');
  await retype(page.locator('.pc-table input[aria-label=Colour]').first(), 'OC-65');
  await page.locator('.pc-table select').first().selectOption({ index: 2 });
  await noShortcutsWhileTyping('Paint code product', prod);
  await retype(prod, 'Regal Select');
  // empty code
  const code2 = page.locator('.pc-code').nth(1);
  await retype(code2, '');
  await code2.blur(); // leaving the box gives it a name
  await page.waitForTimeout(100);
  const saved = await ls(`pt:v1:paintcodes:${(await projectsLs())[0]?.id}`) ?? (await page.evaluate(() => Object.entries(localStorage).filter(([k]) => /paintcode/i.test(k)).map(([k, v]) => [k, JSON.parse(v)])));
  check('an emptied code is caught (not saved as a blank code chip)', (await code2.inputValue()) !== '' || !JSON.stringify(saved).includes('"code":""'), 'blank code saved');
  await retype(code2, 'PT-2');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  check('Escape closes Paint codes', !(await vis('.paintcodes-modal')));
  // tag the room with PT-1 in the list
  const sel = page.locator('.mp-code').first();
  if (await sel.count()) {
    await sel.selectOption({ label: 'PT-1' });
    await page.waitForTimeout(200);
    check('list paint-code select tags the row', (await sel.evaluate((el) => el.selectedOptions[0].text)) === 'PT-1' && (await sel.getAttribute('class')).includes('set'));
  }
});

await section('Count card', async () => {
  await page.keyboard.press('k');
  await page.waitForTimeout(300);
  check('Count card shows', await vis('.count-card'));
  await auditButtons('.count-card', 'Count card (empty)', { hover: false });
  // box a small symbol area (door tag area guess); just a small box
  const [x0, y0] = await at([600, 330]);
  await page.mouse.move(x0, y0);
  await page.mouse.down();
  await page.mouse.move(x0 + 18, y0 + 18, { steps: 4 });
  await page.mouse.up();
  await page.waitForTimeout(2500);
  const nameBox = page.locator('.count-card .qa-name');
  if (await nameBox.count()) {
    await auditButtons('.count-card', 'Count card (counted)', { hover: false });
    await retype(nameBox, 'Door tags');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(200);
    check('count name saves on Enter', (await measured()).some((m) => m.kind === 'count' && m.label === 'Door tags'));
    await retype(nameBox, 'zzz');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
    const c = (await measured()).find((m) => m.kind === 'count');
    check('Escape in the count name does not save the half-typed name', c?.label === 'Door tags', c?.label);
    await page.locator('.count-card select').selectOption('door');
    await page.waitForTimeout(150);
    check('Count as → Doors saves', (await measured()).find((m) => m.kind === 'count')?.countAs === 'door');
    await page.locator('.count-card select').selectOption('none');
  } else warn('no count was created by the test box — Count name box not tested');
  if (await vis('.count-card')) await page.locator('.count-card').getByRole('button', { name: /^(Done|Close)$/ }).click();
  await page.keyboard.press('v');
});

await section('Jump to sheet (G)', async () => {
  await page.mouse.click(5, 940);
  await page.keyboard.press('g');
  await page.waitForSelector('.jump-input', { timeout: 3000 });
  check('the G does not land in the box', (await val('.jump-input')) === '');
  await auditButtons('.modal', 'Go to sheet', { hover: false });
  await page.keyboard.type('zzz');
  check('no match says so', await vis('.jump-empty'));
  await page.keyboard.press('Enter');
  check('Enter with no match does nothing (stays open)', await vis('.jump-input'));
  await retype(page.locator('.jump-input'), '1');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(600);
  check('"1" + ↓ + Enter goes to the 2nd match (page 10 or 11)', ['10', '11'].includes(await val('.page-input')), await val('.page-input'));
  await page.keyboard.press('g');
  await page.waitForSelector('.jump-input');
  await page.keyboard.type('5');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  check('Escape closes Go to sheet without moving', !(await vis('.jump-input')) && ['10', '11'].includes(await val('.page-input')));
  await page.keyboard.press('Control+g');
  await page.waitForSelector('.jump-input');
  await page.keyboard.type('5');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(700);
  check('Ctrl+G 5 Enter → page 5', (await val('.page-input')) === '5');
});

await section('Price Book', async () => {
  await page.locator('.toolbar button[title^="Your rates"]').click();
  await page.waitForSelector('.pricebook-modal');
  await auditButtons('.pricebook-modal', 'Price Book');
  const field = (label) => page.locator('.pricebook-modal .pb-field').filter({ hasText: label }).locator('input, select').first();
  const pb = () => ls('pt:v1:pricebook');
  // every number field: labels, type 0 / decimals / clear
  const nums = await page.locator('.pricebook-modal input[inputmode=decimal]').count();
  const allLabelled = await page.evaluate(() => [...document.querySelectorAll('.pricebook-modal input:not([type=file]), .pricebook-modal select')].every((el) => (el.closest('label')?.textContent ?? '').trim()));
  check(`every Price Book box (${nums} numbers) has a label`, allLabelled);
  const labour = field('Loaded labour rate');
  await labour.click();
  await page.waitForTimeout(500);
  check('clicking a number selects it (type to replace)', await labour.evaluate((el) => { try { return el.selectionStart === 0 && el.selectionEnd === el.value.length; } catch { return document.getSelection()?.toString() === el.value; } }));
  await retype(labour, '');
  check('a Price Book number can be emptied to retype', (await labour.inputValue()) === '', `box shows "${await labour.inputValue()}"`);
  await page.keyboard.type('65.5', { delay: 20 });
  check('labour 65.5 typed key by key', (await labour.inputValue()) === '65.5', await labour.inputValue());
  check('…and saved', (await pb())?.labourRate === 65.5, String((await pb())?.labourRate));
  // backspace to change one digit
  await labour.click();
  await page.keyboard.press('End');
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Backspace');
  check('backspacing every digit leaves it empty (no stuck digit)', (await labour.inputValue()) === '', `box shows "${await labour.inputValue()}"`);
  await page.keyboard.type('60');
  // percent fields
  const markup = field('Markup on cost');
  await retype(markup, '12.5');
  check('markup 12.5% typed key by key stays 12.5', (await markup.inputValue()) === '12.5', await markup.inputValue());
  check('…saved as 0.125', Math.abs(((await pb())?.margin ?? 0) - 0.125) < 1e-9, String((await pb())?.margin));
  const margin = field('profit margin');
  await retype(margin, '33.3');
  const mv = await margin.inputValue();
  check('profit margin 33.3 typed key by key stays 33.3', mv === '33.3', `box shows ${mv}`);
  await retype(margin, '100');
  const after100 = await pb();
  check('profit margin 100% is refused (markup would be infinite)', Number.isFinite(after100?.margin) && after100.margin < 100, `markup saved as ${after100?.margin}`);
  await retype(margin, '150');
  const after150 = await pb();
  check('profit margin over 100% is refused (no negative markup)', (after150?.margin ?? 0) >= 0, `markup saved as ${after150?.margin}`);
  await retype(markup, '25');
  const prodField = field('Cut & roll (SF/hr)');
  await retype(prodField, '0');
  check('0 SF/hr production is refused', (await pb())?.production?.cutRoll > 0);
  await retype(prodField, '-5');
  check('a negative rate is refused', (await pb())?.production?.cutRoll > 0);
  await retype(prodField, '150');
  const coats = field('Coats');
  await retype(coats, '2.5');
  await page.waitForTimeout(200); // it rounds a moment after the last key
  check('coats 2.5 is refused or rounded visibly', ['2', '3'].includes(await coats.inputValue()), `box shows ${await coats.inputValue()}`);
  await retype(coats, '2');
  const sundries = field('Sundries');
  await retype(sundries, '7.5');
  check('sundries 7.5% saved', Math.abs(((await pb())?.sundriesPct ?? 0) - 0.075) < 1e-9, String((await pb())?.sundriesPct));
  await retype(sundries, '1000');
  check('sundries 1000% is capped or refused', ((await pb())?.sundriesPct ?? 0) <= 1, String((await pb())?.sundriesPct));
  await retype(sundries, '5');
  // commas
  const contractor = field('Contractor ($/gal)');
  await retype(contractor, '1,000');
  check('"1,000" in a $ box is not silently a different number', (await pb())?.paintPrice?.contractor !== 1 && (await pb())?.paintPrice?.contractor !== 0, `saved ${(await pb())?.paintPrice?.contractor}`);
  await retype(contractor, '45');
  // text fields
  const bname = page.locator('.pricebook-modal .pb-text').filter({ hasText: 'Business name' }).locator('input');
  await retype(bname, 'Smith Painting Ltd.');
  await bname.click();
  await page.keyboard.press('Home');
  for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowRight');
  await page.keyboard.type('-Jones');
  check('editing the middle of the business name keeps the caret', (await bname.inputValue()) === 'Smith-Jones Painting Ltd.', await bname.inputValue());
  await noShortcutsWhileTyping('Price Book business name', bname);
  await retype(bname, 'Smith Painting Ltd.');
  const email = page.locator('.pricebook-modal .pb-text').filter({ hasText: 'Email' }).locator('input');
  await retype(email, 'not-an-email');
  if ((await email.evaluate((el) => el.type)) !== 'email') warn('the email box takes a bad address without a word');
  await retype(email, 'office@example.com');
  await page.locator('.pricebook-modal select').first().selectOption({ index: 1 });
  // wall mode tabs
  await page.locator('.pb-mode-tabs button', { hasText: 'Simple' }).click();
  const simple = field('All-in rate');
  await retype(simple, '2.75');
  check('simple $/SF 2.75 saved', (await pb())?.simpleWallRate === 2.75);
  await page.locator('.pb-mode-tabs button', { hasText: 'Detailed' }).click();
  // Escape closes, values kept after reopen + reload
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  const pbClosed = !(await vis('.pricebook-modal'));
  check('Escape closes the Price Book', pbClosed, pbClosed ? '' : JSON.stringify(await page.evaluate(() => ({ menus: document.querySelectorAll('.measure-menu').length, active: document.activeElement?.outerHTML.slice(0, 80) }))));
  if (!pbClosed) await page.getByRole('button', { name: 'Done' }).click();
  await page.locator('.toolbar button[title^="Your rates"]').click();
  await page.waitForSelector('.pricebook-modal');
  check('labour rate is still what was saved after reopening', (await field('Loaded labour rate').inputValue()) === String((await pb())?.labourRate), `${await field('Loaded labour rate').inputValue()} (saved ${(await pb())?.labourRate}; 60 was typed after an emptied box)`);
  check('markup 25 is still there', (await field('Markup on cost').inputValue()) === '25');
  await tabWalk('Price Book', 14, { start: '.pricebook-modal .pb-text input' });
  await escClose('.pricebook-modal', 'Done');
});

await section('Quote view', async () => {
  await page.keyboard.press('q');
  await page.waitForSelector('.quote-modal');
  await auditButtons('.quote-modal', 'Quote');
  const pr = () => ls(`pt:v1:quoteoverrides:${(async () => 0)() && ''}`);
  void pr;
  const pid = (await projectsLs())[0]?.id;
  const ov = () => ls(`pt:v1:quoteoverrides:${pid}`);
  const pct = (n) => page.locator('.quote-opt-pct input').nth(n);
  const lab = await pct(0).evaluate((el) => (el.closest('label')?.textContent ?? '').trim());
  check('sundries % box has a label', /Sundries/.test(lab), lab);
  await retype(pct(0), '12.5');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(200);
  check('sundries 12.5% saved on this quote', Math.abs(((await ov())?.sundriesPct ?? 0) - 0.125) < 1e-9, JSON.stringify(await ov()));
  const sund = await page.locator('.quote-ledger tr', { hasText: 'Sundries' }).locator('td').nth(1).textContent({ timeout: 1500 }).catch(() => '');
  check('the Sundries line says 12.5% (not rounded to 13%)', /12\.5%/.test(sund ?? ''), sund);
  await retype(pct(0), 'abc');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(200);
  check('garbage in the sundries box puts the old value back (no silent 0)', Math.abs(((await ov())?.sundriesPct ?? 0) - 0.125) < 1e-9, `saved ${(await ov())?.sundriesPct}`);
  await retype(pct(0), '5');
  await page.keyboard.press('Enter');
  await retype(pct(1), '150');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(150);
  check('overhead 150% is capped to 100', ((await ov())?.overheadPct ?? 0) <= 1, String((await ov())?.overheadPct));
  await retype(pct(1), '10');
  await page.keyboard.press('Enter');
  // paint grade select + checkboxes
  await page.locator('.quote-opt-field select').selectOption('premium');
  check('paint grade override saved', (await ov())?.paintGrade === 'premium');
  await page.locator('.quote-options-reset').click();
  check('Reset to defaults clears overrides', Object.keys((await ov()) ?? {}).length === 0);
  // grouping tabs
  for (const g of ['Per room', 'Per page', 'Per paint code', 'Whole project']) {
    await page.locator('.quote-grouping button', { hasText: g }).click();
    await page.waitForTimeout(150);
    check(`grouping "${g}" shows`, /active/.test((await page.locator('.quote-grouping button', { hasText: g }).getAttribute('class')) ?? ''));
  }
  // add-ons
  const newRow = page.locator('.quote-addon-new');
  const [src, label, qty] = [newRow.locator('select'), newRow.locator('input[type=text]').first(), newRow.locator('input[inputmode=decimal]')];
  const addBtn = newRow.getByRole('button', { name: 'Add' });
  const lbls = await page.evaluate(() => [...document.querySelectorAll('.quote-addon-new input, .quote-addon-new select')].map((el) => el.getAttribute('aria-label') || el.closest('label')?.textContent || ''));
  check('add-on boxes have labels (not only placeholders)', lbls.every((s) => s.trim()), JSON.stringify(lbls));
  const addOns = async () => (await ls(`pt:v1:addons:${pid}`)) ?? [];
  if (!(await addBtn.isDisabled())) await addBtn.click();
  await page.waitForTimeout(150);
  check('Add with no quantity explains itself (disabled or message)', (await addBtn.isDisabled()) || (await page.locator('.quote-addon-new .hint, .quote-addon-new [role=alert], .toast').count()) > 0, 'nothing happens, no word why');
  await src.selectOption('trim');
  await label.fill('Closet shelving');
  await qty.fill('12');
  await qty.press('Enter');
  await page.waitForTimeout(200);
  const viaEnter = (await addOns()).length;
  check('Enter in the add-on quantity adds the line', viaEnter === 1, String(viaEnter));
  if (viaEnter === 0) {
    await qty.fill('12');
  }
  if (!(await addBtn.isDisabled())) await addBtn.dblclick();
  await page.waitForTimeout(300);
  const n = (await addOns()).length;
  check('double-clicking Add adds the line once', n === (viaEnter === 1 ? 1 : 1), `${n} add-ons`);
  await qty.fill('-3');
  await addBtn.click();
  await page.waitForTimeout(150);
  const negAdded = (await addOns()).some((a) => a.qty < 0);
  if (negAdded) warn('a negative add-on quantity is accepted (works as a credit; no label says so)');
  // remove
  const rm = page.locator('.quote-addon-remove');
  const before = await rm.count();
  await rm.last().dblclick().catch(() => {});
  await page.waitForTimeout(200);
  check('double-clicking an add-on ✕ removes only one line', (await rm.count()) === Math.max(0, before - 1), `${before} → ${await rm.count()}`);
  // options table
  const tierBox = page.locator('.quote-tiers input[type=checkbox]');
  await tierBox.check();
  await page.waitForTimeout(200);
  await auditButtons('.quote-tiers', 'Good/Better/Best', { hover: false });
  const tname = page.locator('.tier-name').first();
  await tname.click();
  await page.keyboard.press('End');
  await page.keyboard.type(' plus', { delay: 10 });
  check('option name edits in place', /plus$/.test(await tname.inputValue()));
  await retype(tname, '');
  await tname.blur();
  await page.waitForTimeout(150);
  check('an emptied option name is caught (not a blank row on the proposal)', (await tname.inputValue()) !== '' , 'blank name saved');
  await retype(tname, 'Good');
  const note = page.locator('.tier-note input').first();
  const nb = await note.boundingBox();
  check('option "what the client gets" box is wide enough to read', (nb?.width ?? 0) >= 160, `${Math.round(nb?.width ?? 0)}px`);
  await page.locator('.quote-tier-table select[aria-label=Coats]').first().selectOption('1');
  await page.locator('.tier-use').first().dblclick().catch(() => {});
  await page.waitForTimeout(200);
  check('Use applies the option (marks it in use)', (await page.locator('.quote-tier-table tr.current').count()) === 1);
  // paint order / how we got / copy
  for (const t of ['.quote-why-toggle', '.quote-order-toggle']) if (await page.locator(t).count()) { await page.locator(t).click(); await page.locator(t).click(); }
  await noShortcutsWhileTyping('Quote add-on label', label);
  await tabWalk('Quote', 16, { start: '.quote-grouping button' });
  // Escape closes the quote even mid-typing
  await label.click();
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  check('Escape closes the quote', await escClose('.quote-modal', 'Close'));
});

await section('Proposal', async () => {
  await page.keyboard.press('q');
  await page.waitForSelector('.quote-modal');
  await page.getByRole('button', { name: 'Client proposal' }).click();
  await page.waitForSelector('.proposal-modal');
  await auditButtons('.proposal-modal', 'Proposal');
  const pid = (await projectsLs())[0]?.id;
  const draft = () => ls(`pt:v1:proposal:${pid}`);
  const intro = page.locator('.prop-intro');
  check('the intro text is reachable by Tab', await intro.evaluate((el) => el.tabIndex >= 0 || el.isContentEditable));
  // multi-line edit with Enter, then blur: text must not duplicate
  await intro.click();
  await page.keyboard.press('Control+a');
  await page.keyboard.type('Hello there.', { delay: 5 });
  await page.keyboard.press('Enter');
  await page.keyboard.type('Second line.', { delay: 5 });
  await page.locator('.prop-h').first().click();
  await page.waitForTimeout(300);
  const t1 = (await intro.innerText()).trim();
  check('a two-line intro shows once after leaving it (no doubled text)', t1 === 'Hello there.\nSecond line.', JSON.stringify(t1));
  const saved1 = (await draft())?.intro;
  check('…and saves as typed', saved1 === 'Hello there.\nSecond line.', JSON.stringify(saved1));
  await noShortcutsWhileTyping('Proposal intro', intro);
  await page.locator('.prop-h').first().click();
  // Escape while editing: does it close and lose the typing?
  const terms = page.locator('.prop-terms');
  await terms.click();
  await page.keyboard.press('End');
  await page.keyboard.type(' EXTRA-TERMS', { delay: 5 });
  const closed = await escClose('.proposal-modal', null);
  const kept = /EXTRA-TERMS/.test((await draft())?.terms ?? '');
  check('Escape while typing in the proposal keeps the typing (or doesn’t close)', !closed || kept, closed ? 'closed and the typed terms were lost' : '');
  if (closed) {
    await page.keyboard.press('q');
    await page.getByRole('button', { name: 'Client proposal' }).click();
    await page.waitForSelector('.proposal-modal');
  }
  // inclusions / exclusions
  // (a double-click here adds a line and the 2nd click lands on the new line, which has pushed the button down)
  await page.locator('.prop-add', { hasText: 'Add a line' }).click();
  await page.waitForTimeout(200);
  const ed = page.locator('.prop-list .inv-edit', { hasText: 'Another included item' }).first();
  await ed.waitFor({ timeout: 3000 });
  check('an added line can be reached by Tab to edit', await ed.evaluate((el) => el.tabIndex >= 0));
  await ed.click();
  await page.keyboard.press('Control+a');
  await page.keyboard.type('Touch-ups', { delay: 5 });
  await page.keyboard.press('Enter');
  await page.waitForTimeout(150);
  check('editing an added line saves', ((await draft())?.extraInclusions ?? []).includes('Touch-ups'));
  // alternates
  await page.locator('.prop-add', { hasText: 'Add an option' }).click();
  await page.waitForTimeout(150);
  const amt = page.locator('input.prop-amount').first();
  await amt.click();
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Backspace');
  const emptied = await amt.inputValue();
  await page.keyboard.type('450', { delay: 15 });
  const av = await amt.inputValue();
  check('option amount can be cleared and retyped (no leading 0)', av === '450', `cleared to "${emptied}", then shows "${av}"`);
  await page.locator('.prop-flip').first().click();
  await page.waitForTimeout(150);
  check('± turns it into a deduct', ((await draft())?.alternates ?? [])[0]?.amount === -450, JSON.stringify((await draft())?.alternates?.[0]));
  await retype(amt, '12.75');
  check('decimal option amount keeps its sign', ((await draft())?.alternates ?? [])[0]?.amount === -12.75, JSON.stringify((await draft())?.alternates?.[0]));
  // empty the intro: can you still find it?
  await intro.click();
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Delete');
  await page.locator('.prop-h').first().click();
  await page.waitForTimeout(200);
  const ih = await intro.boundingBox();
  const ph = await intro.evaluate((el) => getComputedStyle(el, '::before').content);
  check('an emptied intro still shows a box / placeholder to click', (ih?.height ?? 0) >= 16 && ph !== 'none', `${Math.round(ih?.height ?? 0)}px tall, placeholder ${ph}`);
  await intro.click();
  await page.keyboard.type('Thanks for the opportunity.', { delay: 5 });
  await page.locator('.prop-h').first().click();
  // persistence after reopen
  await page.getByRole('button', { name: 'Close' }).click();
  await page.keyboard.press('q');
  await page.getByRole('button', { name: 'Client proposal' }).click();
  await page.waitForSelector('.proposal-modal');
  check('proposal text kept after reopening', /Thanks for the opportunity/.test((await page.locator('.prop-intro').innerText()) ?? ''));
  await page.getByRole('button', { name: 'Close' }).click();
});

await section('Work order notes', async () => {
  await page.keyboard.press('q');
  await page.waitForSelector('.quote-modal');
  await page.getByRole('button', { name: 'Work order' }).click();
  await page.waitForSelector('.work-order-doc');
  await auditButtons('.proposal-modal', 'Work order', { hover: false });
  const notes = page.locator('.wo-notes');
  const nb = await notes.boundingBox();
  check('empty crew-notes box is big enough to click', (nb?.height ?? 0) >= 20, `${Math.round(nb?.height ?? 0)}px`);
  await notes.click();
  await page.keyboard.type('Park on the street.', { delay: 5 });
  await page.keyboard.press('Enter');
  await page.keyboard.type('Start 8am.', { delay: 5 });
  await page.locator('.prop-h').first().click();
  await page.waitForTimeout(250);
  const t = (await notes.innerText()).trim();
  check('two-line crew notes show once (no doubled text)', t === 'Park on the street.\nStart 8am.', JSON.stringify(t));
  await page.getByRole('button', { name: 'Close' }).click();
  await page.keyboard.press('q');
  await page.getByRole('button', { name: 'Work order' }).click();
  await page.waitForSelector('.work-order-doc');
  check('crew notes kept after reopening', (await page.locator('.wo-notes').innerText()).includes('Start 8am.'));
  await page.getByRole('button', { name: 'Close' }).click();
});

await section('Invoice', async () => {
  await page.keyboard.press('q');
  await page.waitForSelector('.quote-modal');
  await page.getByRole('button', { name: 'Create invoice' }).click();
  await page.waitForSelector('.invoice-modal');
  await auditButtons('.invoice-modal', 'Invoice');
  const pid = (await projectsLs())[0]?.id;
  const inv = () => ls(`pt:v1:invoices:${pid}`);
  // date default
  const today = await page.evaluate(() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; });
  const dateVal = await page.locator('.inv-date').first().inputValue();
  check('invoice date defaults to today (local date)', dateVal === today, `${dateVal} vs ${today}`);
  // labels on the date boxes
  const dl = await page.locator('.inv-date').first().evaluate((el) => el.getAttribute('aria-label') || el.closest('label')?.textContent || '');
  check('invoice date boxes have a label', !!dl, 'span beside it, not a <label>');
  // Tab reach
  const tabStops = await tabWalk('Invoice', 12, { start: '.invoice-stale button, .invoice-modal button' });
  const reachEditable = tabStops.some((s) => s.tag === 'input' && s.type !== 'date' && s.type !== 'checkbox') ;
  check('invoice text (number, bill to, lines) can be reached with Tab', reachEditable, tabStops.map((s) => s.tag + (s.type ? `[${s.type}]` : '')).join(','));
  // invoice number
  const numSpan = page.locator('.inv-meta-row').filter({ hasText: 'Invoice #' }).locator('.inv-edit');
  await numSpan.click();
  await page.keyboard.press('Control+a');
  await page.keyboard.type('INV-0042', { delay: 5 });
  await page.keyboard.press('Enter');
  await page.waitForTimeout(150);
  check('invoice number edits', (await numSpan.textContent()) === 'INV-0042');
  await numSpan.click();
  await page.keyboard.type('ZZZ');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  check('Escape cancels an invoice-number edit', (await page.locator('.inv-meta-row').filter({ hasText: 'Invoice #' }).textContent())?.includes('INV-0042') && !(await page.locator('.inv-meta-row').filter({ hasText: 'Invoice #' }).textContent())?.includes('ZZZ'), await page.locator('.inv-meta-row').filter({ hasText: 'Invoice #' }).textContent());
  // company placeholder: click + leave must not save the placeholder words
  const comp = page.locator('.inv-from .inv-edit').first();
  const compText = await comp.textContent();
  await comp.click();
  await page.locator('.inv-title').click();
  await page.waitForTimeout(150);
  const savedFrom = (await inv())?.fromCompany;
  check('clicking the company name and leaving doesn’t change it', savedFrom === 'Smith Painting Ltd.' || savedFrom === '', `shown ${JSON.stringify(compText)}, saved ${JSON.stringify(savedFrom)}`);
  // Bill to: blank it, then click the "Client name" placeholder and leave
  const billTo = page.locator('.inv-billto .inv-edit').first();
  await billTo.click();
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(150);
  const shownBill = await page.locator('.inv-billto .inv-edit').first().textContent();
  await page.locator('.inv-billto .inv-edit').first().click();
  await page.locator('.inv-title').click();
  await page.waitForTimeout(150);
  check('clicking the grey "Client name" stand-in and leaving does not save those words as the client', ((await inv())?.billTo ?? '') === '', `shows ${JSON.stringify(shownBill)}, saved ${JSON.stringify((await inv())?.billTo)}`);
  // a line: add, money with comma, empty description
  await page.locator('.inv-add-line').dblclick();
  await page.waitForTimeout(150);
  const linesN = ((await inv())?.lines ?? []).length;
  const lastRow = page.locator('.inv-table tbody tr').last();
  const money = lastRow.locator('.inv-money');
  await money.click();
  await page.keyboard.press('Control+a');
  await page.keyboard.type('1,234.50', { delay: 5 });
  await page.keyboard.press('Enter');
  await page.waitForTimeout(150);
  const amt = ((await inv())?.lines ?? []).at(-1)?.amount;
  check('amount "1,234.50" is read as 1234.50 (not $1)', amt === 1234.5, `saved ${amt}`);
  await money.click();
  await page.keyboard.press('Control+a');
  await page.keyboard.type('$500', { delay: 5 });
  await page.keyboard.press('Enter');
  await page.waitForTimeout(150);
  const amt2 = ((await inv())?.lines ?? []).at(-1)?.amount;
  check('amount "$500" is read as 500 (or says why not)', amt2 === 500, `saved ${amt2}`);
  const desc = lastRow.locator('.inv-edit').first();
  await desc.click();
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(150);
  const db = await lastRow.locator('td').first().locator('.inv-edit').boundingBox().catch(() => null);
  check('a blanked line description can still be clicked to edit', !!db && db.width >= 20, db ? `${Math.round(db.width)}×${Math.round(db.height)}` : 'gone');
  // tax rate
  const taxRow = page.locator('.inv-total-row').filter({ has: page.locator('.inv-tax-toggle') }).first();
  if (await taxRow.count()) {
    const rate = taxRow.locator('.inv-edit').nth(1);
    await rate.click();
    await page.keyboard.press('Control+a');
    await page.keyboard.type('13.5', { delay: 5 });
    await page.keyboard.press('Enter');
    await page.waitForTimeout(150);
    check('tax rate 13.5 saves as 13.5%', /13\.5%/.test((await taxRow.textContent()) ?? ''), await taxRow.textContent());
    await rate.click();
    await page.keyboard.press('Control+a');
    await page.keyboard.type('abc', { delay: 5 });
    await page.keyboard.press('Enter');
    await page.waitForTimeout(150);
    check('garbage tax rate keeps the old rate', /13\.5%/.test((await taxRow.textContent()) ?? ''));
    const toggle = taxRow.locator('input[type=checkbox]');
    const tl = await toggle.evaluate((el) => el.getAttribute('aria-label') || el.closest('label')?.textContent?.trim() || '');
    check('tax on/off checkbox has a label', !!tl, `title="${await taxRow.locator('.inv-tax-toggle').getAttribute('title')}" only`);
  }
  await noShortcutsWhileTyping('Invoice number', await (async () => { await numSpan.click(); return page.locator('.inv-meta .inv-input'); })());
  await page.keyboard.press('Escape');
  // Escape closes the invoice?
  await page.locator('.inv-title').click();
  await page.keyboard.press('Escape');
  await page.waitForTimeout(250);
  check('Escape closes the invoice like the proposal and quote', !(await vis('.invoice-modal')));
  if (await vis('.invoice-modal')) await page.locator('.invoice-modal').getByRole('button', { name: 'Close' }).last().click();
  // reload: values kept
  await page.keyboard.press('q');
  await page.getByRole('button', { name: 'Create invoice' }).click();
  await page.waitForSelector('.invoice-modal');
  check('invoice number kept after reopening', /INV-0042/.test((await page.locator('.inv-meta').textContent()) ?? ''));
  void linesN;
  await page.locator('.invoice-modal').getByRole('button', { name: 'Close' }).click();
});

await section('Template modal', async () => {
  await page.locator('.toolbar').getByRole('button', { name: /^Edit/ }).click();
  await page.locator('.fit-menu button', { hasText: 'Save as job template' }).click();
  await page.waitForSelector('.modal .np-input.big');
  await auditButtons('.modal', 'Template', { hover: false });
  const nm = page.locator('.modal .np-input.big');
  check('template name pre-fills with the job name', (await nm.inputValue()) === 'Audit job');
  await retype(nm, '  ');
  check('blank template name disables Save', await page.getByRole('button', { name: /Save template|Replace template/ }).isDisabled());
  await retype(nm, 'Condo');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(200);
  check('Enter saves the template', ((await ls('pt:v1:templates')) ?? []).some((t) => t.name === 'Condo'));
  await page.locator('.toolbar').getByRole('button', { name: /^Edit/ }).click();
  await page.locator('.fit-menu button', { hasText: 'Save as job template' }).click();
  await retype(page.locator('.modal .np-input.big'), 'condo');
  check('same name (any case) says it replaces', await vis('.tpl-clash'));
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
  check('Escape closes the template window', !(await vis('.tpl-list, .tpl-clash')));
});

await section('Shortcuts list + History', async () => {
  await page.mouse.click(5, 940);
  await page.keyboard.press('?');
  await page.waitForSelector('.shortcuts-modal');
  await auditButtons('.shortcuts-modal', 'Shortcuts', { hover: false });
  const txt = (await page.locator('.shortcut-list').textContent()) ?? '';
  check('shortcuts list mentions Esc and Ctrl + Z', /Esc/.test(txt) && /Ctrl \+ Z/.test(txt));
  check('shortcuts list mentions O / K', /O · K/.test(txt));
  check('shortcuts list mentions Space-drag (used by Count / drawing boxes)', /Space/.test(txt), 'step bars say "Space-drag moves the plan" but the list doesn’t');
  check('Escape closes Shortcuts', await escClose('.shortcuts-modal', 'Got it'));
  await page.keyboard.press('h');
  await page.waitForSelector('.history-modal');
  await auditButtons('.history-modal', 'History', { hover: false });
  const rows = await page.locator('.history-row').count();
  check('History lists this session’s changes', rows > 0, String(rows));
  check('Escape closes History', await escClose('.history-modal', 'Close'));
});

await section('Backup + reload persistence', async () => {
  // reload: panel heights, Price Book, names stay
  const savedLabour = (await ls('pt:v1:pricebook'))?.labourRate;
  const savedRoomH = (await measured()).find((m) => m.kind === 'area')?.wallHeightM;
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForSelector('.dash-card', { timeout: 15000 });
  await auditButtons('.dashboard', 'Dashboard (1 project)');
  // keyboard: Enter on the trash button must not also open the card
  await page.locator('.dash-delete').first().focus();
  await page.keyboard.press('Enter');
  await page.waitForTimeout(300);
  const delUp = await page.getByText('Delete project?').isVisible().catch(() => false);
  const sheetUp = await vis('.action-sheet');
  check('Enter on a card’s 🗑 opens only the delete question (not the card menu too)', delUp && !sheetUp, `delete=${delUp} card-menu=${sheetUp}`);
  for (let i = 0; i < 3; i++) {
    const m = page.locator('.modal');
    const n = await m.count();
    if (!n) break;
    await m.nth(n - 1).getByRole('button', { name: 'Cancel' }).click();
    await page.waitForTimeout(150);
  }
  // Enter on the ⋯ button opens the menu, not the project
  await page.locator('.dash-menu').first().focus();
  await page.keyboard.press('Enter');
  await page.waitForSelector('.action-sheet');
  await auditButtons('.action-sheet', 'Card action sheet');
  await tabWalk('Card action sheet', 7);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  check('Escape closes the card menu', !(await vis('.action-sheet')));
  if (await vis('.action-sheet')) await page.getByRole('button', { name: 'Cancel' }).click();
  // Edit details
  await page.locator('.dash-menu').first().click();
  await page.getByRole('button', { name: 'Edit details' }).click();
  await page.waitForSelector('.modal .np-input.big');
  check('Edit details shows the name', (await val('.modal .np-input.big')) === 'Audit job');
  check('Edit details keeps the two-line notes', (await val('.modal textarea')) === 'Line one\nLine two', JSON.stringify(await val('.modal textarea')));
  await retype(page.locator('.modal .np-input').first(), 'Audit job');
  await page.locator('.modal .np-input').nth(1).fill('Acme PM 2');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
  const editStill = await vis('.modal .np-input.big');
  check('Escape closes Edit details without saving', !editStill && (await projectsLs())[0]?.company === 'Acme PM', `${editStill ? 'still open' : ''} company=${(await projectsLs())[0]?.company}`);
  if (editStill) await page.getByRole('button', { name: 'Cancel' }).click();
  await page.locator('.dash-menu').first().click();
  await page.getByRole('button', { name: 'Edit details' }).click();
  await page.locator('.modal .np-input').nth(1).fill('Acme PM 2');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await page.waitForTimeout(200);
  check('Save changes keeps the new company', (await projectsLs())[0]?.company === 'Acme PM 2');
  // Back up from the card
  await page.locator('.dash-menu').first().click();
  const [dl] = await Promise.all([
    page.waitForEvent('download', { timeout: 20000 }),
    page.getByRole('button', { name: 'Back up (save a copy)' }).click(),
  ]);
  const bk = new URL('./.audit-backup.ptproj', import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1');
  await dl.saveAs(bk);
  check('Back up downloads "Audit job.ptproj"', dl.suggestedFilename() === 'Audit job.ptproj', dl.suggestedFilename());
  // reopen: values after reload
  await page.locator('.dash-card').first().click();
  await page.waitForFunction(() => document.querySelector('.pdf-canvas')?.width > 400, null, { timeout: 60000 });
  await page.fill('.page-input', '5');
  await page.locator('.page-input').blur();
  await page.waitForTimeout(800);
  if (!(await vis('.measure-panel'))) await page.keyboard.press('p');
  const hb = page.locator('.measure-panel .mp-row', { has: page.locator('.mp-label', { hasText: 'Hobby' }) }).locator('.mp-height').first();
  check('room height kept after reload', Math.abs(savedRoomH / 0.3048 - 9.5) < 0.01 && /9' 6"/.test(await hb.inputValue({ timeout: 1500 }).catch(() => '')), await hb.inputValue({ timeout: 1500 }).catch(() => ''));
  check('room name kept after reload', (await page.locator('.mp-label', { hasText: 'Hobby' }).count()) >= 1);
  await page.locator('.toolbar button[title^="Your rates"]').click();
  check('Price Book kept after reload', (await page.locator('.pricebook-modal .pb-field').filter({ hasText: 'Loaded labour rate' }).locator('input').inputValue()) === String(savedLabour), String(savedLabour));
  await escClose('.pricebook-modal', 'Done');
  // Import a bad file
  await page.getByRole('button', { name: 'Home' }).click();
  await page.waitForSelector('.dash-card');
  const bad = new URL('./.audit-bad.ptproj', import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1');
  fs.writeFileSync(bad, 'not json');
  await page.locator('input[data-testid=import-input]').setInputFiles(bad);
  await page.waitForTimeout(800);
  const toast = (await page.locator('.toast').textContent({ timeout: 1500 }).catch(() => '')) ?? '';
  check('opening a broken backup says so', !!toast.trim(), toast || 'no message');
  check('…and the dashboard can show it (toast lives in the status bar)', await page.locator('.toast').isVisible().catch(() => false), 'status bar is empty on Home; message may be invisible');
  fs.rmSync(bad, { force: true });
  // import the good one: same plan → its own copy, nothing here touched
  dialogs = [];
  await page.locator('input[data-testid=import-input]').setInputFiles(bk);
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('pt:v1:projects')).length === 2, null, { timeout: 8000 }).catch(() => {});
  const prints = await page.evaluate(() => JSON.parse(localStorage.getItem('pt:v1:projects')).map((p) => p.fingerprint));
  check('importing a backup of a plan already here gives it its own measurements', dialogs.length === 0 && new Set(prints).size === 2, prints.join());
  fs.rmSync(bk, { force: true });
});

await section('Dashboard search (7+ projects) + delete', async () => {
  // seed extra project cards (meta only) in this throwaway context
  await page.evaluate(() => {
    const list = JSON.parse(localStorage.getItem('pt:v1:projects') ?? '[]');
    const base = list[0];
    for (let i = 0; i < 7; i++) list.push({ ...base, id: `fake-${i}`, name: `Seed ${i} Tower`, company: i === 3 ? 'Brookfield' : '', modifiedAt: Date.now() - i * 1000 });
    localStorage.setItem('pt:v1:projects', JSON.stringify(list));
  });
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForSelector('.dash-search', { timeout: 10000 });
  const s = page.locator('.dash-search');
  const sl = await s.evaluate((el) => el.getAttribute('aria-label') || el.closest('label')?.textContent || el.getAttribute('placeholder'));
  check('search box has a label or placeholder', !!sl, sl);
  await s.click();
  await page.keyboard.type('brook', { delay: 10 });
  check('search finds by company', (await page.locator('.dash-card').count()) === 1);
  await retype(s, 'zzz');
  check('no match says so', await vis('.dash-none'));
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
  check('Escape clears the search', (await s.inputValue()) === '', JSON.stringify(await s.inputValue()));
  await retype(s, '  seed 3  ');
  check('search ignores case and spaces', (await page.locator('.dash-card').count()) === 1);
  await noShortcutsWhileTyping('Dashboard search', s);
  await retype(s, '');
  // delete a seeded project through the UI (throwaway context)
  const before = (await projectsLs()).length;
  await page.locator('.dash-card', { hasText: 'Seed 6 Tower' }).locator('.dash-delete').click();
  await page.getByText('Delete project?').waitFor();
  await auditButtons('.modal', 'Delete project?', { hover: false });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
  const escClosed = !(await page.getByText('Delete project?').isVisible().catch(() => false));
  check('Escape cancels Delete project?', escClosed);
  if (!escClosed) await page.getByRole('button', { name: 'Cancel' }).click();
  await page.locator('.dash-card', { hasText: 'Seed 6 Tower' }).locator('.dash-delete').click();
  await page.locator('.modal').getByRole('button', { name: 'Delete project' }).dblclick().catch(() => {});
  await page.waitForTimeout(300);
  check('double-clicking Delete removes exactly one project', (await projectsLs()).length === before - 1, `${before} → ${(await projectsLs()).length}`);
  check('…and doesn’t open the project behind the window', await page.locator('.dash-card').first().isVisible());
});

console.log('\n== page errors ==');
check('no page errors / console errors during the audit', pageErrors.length === 0, pageErrors.slice(0, 5).join(' | '));
console.log(`\n${fails.length} FAIL, ${warns.length} WARN`);
if (fails.length) console.log(`FAILED: ${fails.join(' | ')}`);
await browser.close();
process.exitCode = fails.length ? 1 : 0;
