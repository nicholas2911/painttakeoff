/* Layout audit at many screen sizes: overflow, off-screen elements, modals
 * taller than the window, overlapping/clipped toolbar items, tiny text,
 * truncated text without a tooltip, menus off-screen, viewer too small.
 *   node audit-screens.mjs [--only=1366x768] [--shots=<dir>] [--jobs=3]
 * Prints PASS/FAIL lines; exits non-zero when anything FAILs. */
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';
import { skipDoubleCheck } from './helpers.mjs';

const EXE = (await import('./chrome.mjs')).chromePath();
const PDF = 'C:/Users/Nicholas/Desktop/coding/paint-takeoff/friend-examples/2 Drawings - Architectural.pdf';
const arg = (k) => process.argv.find((a) => a.startsWith(`--${k}=`))?.split('=').slice(1).join('=');
const URL = arg('url') ?? 'http://localhost:5199/';
const SHOTS = arg('shots') ?? path.join(process.env.LOCALAPPDATA ?? '', 'Temp/claude/s/429305342967/scratchpad/audit-screens');
const JOBS = Number(arg('jobs') ?? 3);
fs.mkdirSync(SHOTS, { recursive: true });

const SIZES = [
  [800, 600, 1],
  [1024, 640, 1],
  [1280, 720, 1],
  [1366, 768, 1],
  [1440, 900, 1],
  [1536, 864, 1.25],
  [1280, 720, 1.5],
  [1920, 1080, 1],
  [2560, 1440, 1],
  [3440, 1440, 1],
  [900, 1000, 1],
].filter(([w, h, d]) => !arg('only') || arg('only').split(',').includes(`${w}x${h}${d !== 1 ? `@${d}` : ''}`));

// ---------- in-page layout probe ----------
/* Runs in the page. Returns a list of problems for the current screen. */
function probe(opts) {
  const W = window.innerWidth;
  const H = window.innerHeight;
  const out = [];
  const desc = (el) => {
    if (!el) return '?';
    const cls = typeof el.className === 'string' && el.className.trim() ? '.' + el.className.trim().split(/\s+/).join('.') : '';
    const txt = (el.innerText ?? el.value ?? '').trim().replace(/\s+/g, ' ').slice(0, 30);
    return `${el.tagName.toLowerCase()}${cls}${txt ? ` "${txt}"` : ''}`;
  };
  const vis = (el) => {
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return false;
    const cs = getComputedStyle(el);
    return cs.visibility !== 'hidden' && cs.display !== 'none' && Number(cs.opacity) > 0.01;
  };
  const clips = (el) => {
    const cs = getComputedStyle(el);
    return /(hidden|auto|scroll|clip)/.test(cs.overflowX + cs.overflowY);
  };
  const scrolls = (el) => {
    const cs = getComputedStyle(el);
    return /(auto|scroll)/.test(cs.overflowY) && el.scrollHeight > el.clientHeight + 1;
  };
  const clipAncestor = (el) => {
    for (let p = el.parentElement; p && p !== document.body && p !== document.documentElement; p = p.parentElement) {
      if (p.id === 'root') break;
      if (clips(p)) return p;
    }
    return null;
  };

  // 1. page overflow
  const de = document.documentElement;
  if (de.scrollWidth > W + 1) out.push({ kind: 'page-overflow-x', detail: `scrollWidth ${de.scrollWidth} > ${W}` });
  if (document.body.scrollWidth > W + 1) out.push({ kind: 'page-overflow-x', detail: `body scrollWidth ${document.body.scrollWidth} > ${W}` });

  // 2. elements outside the viewport (not inside a clipping/scrolling ancestor)
  const all = [...document.querySelectorAll('body *')].filter((el) => !(el instanceof SVGElement && el.tagName !== 'svg') && vis(el));
  const reported = new Set();
  for (const el of all) {
    if (opts.skipOff && el.closest(opts.skipOff)) continue;
    const r = el.getBoundingClientRect();
    const off = r.right > W + 1 || r.bottom > H + 1 || r.left < -1 || r.top < -1;
    if (!off) continue;
    if (clipAncestor(el)) continue;
    let p = el.parentElement;
    let dup = false;
    for (; p; p = p.parentElement) if (reported.has(p)) { dup = true; break; }
    if (dup) continue;
    reported.add(el);
    out.push({ kind: 'offscreen', detail: `${desc(el)} [${Math.round(r.left)},${Math.round(r.top)} → ${Math.round(r.right)},${Math.round(r.bottom)}] vs ${W}×${H}` });
  }

  // 3. modals: taller/wider than the window, buttons unreachable
  for (const m of document.querySelectorAll('.modal, .qa-card, .measure-menu, .fit-menu, .jump-sheet, .jump-input')) {
    if (!vis(m)) continue;
    const r = m.getBoundingClientRect();
    if (r.height > H + 1 || r.bottom > H + 1 || r.top < -1) {
      out.push({ kind: 'modal-too-tall', detail: `${desc(m).slice(0, 60)} h=${Math.round(r.height)} top=${Math.round(r.top)} bottom=${Math.round(r.bottom)} vs H=${H}; internal scroll=${scrolls(m)}` });
    }
    if (r.width > W + 1 || r.right > W + 1 || r.left < -1) out.push({ kind: 'modal-too-wide', detail: `${desc(m).slice(0, 60)} w=${Math.round(r.width)} vs W=${W}` });
    for (const b of m.querySelectorAll('button, input, select, textarea')) {
      if (!vis(b)) continue;
      const br = b.getBoundingClientRect();
      const inView = br.top >= -1 && br.bottom <= H + 1 && br.left >= -1 && br.right <= W + 1;
      if (inView) continue;
      // reachable if a scrolling ancestor (itself on-screen) contains it
      let ok = false;
      for (let p = b.parentElement; p && p !== document.body; p = p.parentElement) {
        if (scrolls(p) || (/(auto|scroll)/.test(getComputedStyle(p).overflowX) && p.scrollWidth > p.clientWidth)) {
          const pr = p.getBoundingClientRect();
          if (pr.top >= -1 && pr.bottom <= H + 1) { ok = true; break; }
        }
      }
      if (!ok) out.push({ kind: 'unreachable-control', detail: `${desc(b)} in ${desc(m).slice(0, 30)} at y=${Math.round(br.top)}-${Math.round(br.bottom)} (H=${H})` });
    }
  }

  // 3b. modal action buttons (Close / Save) not visible until you scroll
  for (const m of document.querySelectorAll('.modal')) {
    if (!vis(m)) continue;
    const acts = m.querySelector(':scope > .modal-actions');
    if (!acts) continue;
    const ar = acts.getBoundingClientRect();
    const mr = m.getBoundingClientRect();
    if (ar.bottom > Math.min(mr.bottom, H) + 1) out.push({ kind: 'actions-need-scroll', detail: `${desc(m).slice(0, 40)}: buttons at y=${Math.round(ar.top)} below the fold (modal bottom ${Math.round(mr.bottom)}, H=${H}); sticky=${getComputedStyle(acts).position === 'sticky'}` });
  }

  // 4. overlapping siblings in bars
  for (const sel of opts.overlapIn ?? []) {
    for (const bar of document.querySelectorAll(sel)) {
      if (!vis(bar)) continue;
      const items = [...bar.querySelectorAll('button, select, input, .scale-badge, .page-label, .filename, .zoom-pct, .unit-toggle, .step-bar-title, .step-bar-text, .totals-bar, .saved-ind, span')]
        .filter((e) => vis(e) && !e.closest('.fit-menu') && e.children.length < 6);
      // only leaf-ish, non-nested pairs
      for (let i = 0; i < items.length; i++)
        for (let j = i + 1; j < items.length; j++) {
          const a = items[i], b = items[j];
          if (a.contains(b) || b.contains(a)) continue;
          const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
          const ix = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left);
          const iy = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top);
          if (ix > 2 && iy > 2) out.push({ kind: 'overlap', detail: `${sel}: ${desc(a)} ⨯ ${desc(b)} (${Math.round(ix)}×${Math.round(iy)})` });
        }
    }
  }

  // 5. truncated text without a tooltip; tiny text
  const tiny = new Map();
  for (const el of all) {
    const hasText = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
    if (!hasText) continue;
    const cs = getComputedStyle(el);
    const fs = parseFloat(cs.fontSize);
    if (fs < 11 && !el.closest('.pdf-canvas, canvas, .overlay svg')) {
      const key = `${desc(el).replace(/ ".*$/, '')} ${fs}px`;
      if (!tiny.has(key)) tiny.set(key, desc(el));
    }
    if (el.scrollWidth > el.clientWidth + 1 && /(hidden|clip)/.test(cs.overflowX) && el.clientWidth > 0) {
      const titled = el.closest('[title]') || el.getAttribute('aria-label');
      out.push({ kind: titled ? 'truncated(has-title)' : 'truncated-no-title', detail: `${desc(el)} (${el.scrollWidth} > ${el.clientWidth})` });
    }
  }
  for (const [k] of tiny) out.push({ kind: 'tiny-text', detail: k });

  // 6. text spilling out of a fixed-size box (nowrap overflow without clipping)
  for (const el of all) {
    if (el.closest('.viewer, svg')) continue;
    const cs = getComputedStyle(el);
    if (cs.whiteSpace !== 'nowrap' || clips(el)) continue;
    const pr = el.parentElement?.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    if (!pr || !el.parentElement || !clips(el.parentElement)) continue;
    if (r.right > pr.right + 1) out.push({ kind: 'clipped-by-parent', detail: `${desc(el)} right=${Math.round(r.right)} > parent ${desc(el.parentElement).slice(0, 40)} right=${Math.round(pr.right)}` });
  }
  return out;
}

// ---------- one size ----------
async function runSize([w, h, dpr]) {
  const tag = `${w}x${h}${dpr !== 1 ? `@${dpr}` : ''}`;
  const lines = [];
  const fails = [];
  const findings = [];
  const check = (n, ok, d = '') => {
    lines.push(`${ok ? 'PASS' : 'FAIL'}  [${tag}] ${n}${d ? `  (${d})` : ''}`);
    if (!ok) fails.push(`${tag} ${n}`);
  };
  const browser = await chromium.launch({ executablePath: EXE });
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => findings.push({ screen: 'js', kind: 'pageerror', detail: e.message }));
  page.on('dialog', (d) => d.accept());
  const shot = async (name) => page.screenshot({ path: path.join(SHOTS, `${tag}_${name}.png`) }).catch(() => {});
  // Ignore known-fine kinds in the pass/fail gate; still report them.
  const GATE = new Set(['page-overflow-x', 'offscreen', 'modal-too-tall', 'modal-too-wide', 'unreachable-control', 'overlap', 'truncated-no-title', 'clipped-by-parent']);
  const audit = async (screen, extra = {}) => {
    const probs = await page.evaluate(probe, { overlapIn: ['.toolbar', '.step-bar', '.statusbar', '.modal-actions', '.dash-header', '.picker-footer'], ...extra });
    for (const p of probs) findings.push({ screen, ...p });
    const gating = probs.filter((p) => GATE.has(p.kind));
    check(`${screen}: layout clean`, gating.length === 0, gating.slice(0, 4).map((p) => `${p.kind}: ${p.detail}`).join(' | '));
    await shot(screen);
  };
  const ls = (k) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null'), k);
  const closeBtn = async () => {
    const b = page.locator('.modal-actions button', { hasText: /^(Close|Cancel|Got it|Done)$/ }).last();
    if (await b.count()) await b.click({ timeout: 3000 }).catch(() => page.keyboard.press('Escape'));
    else await page.keyboard.press('Escape');
    await page.waitForTimeout(250);
  };
  const metrics = {};

  try {
    await page.goto(URL, { waitUntil: 'networkidle' });
    await page.evaluate(async () => {
      localStorage.clear();
      await new Promise((r) => { const q = indexedDB.deleteDatabase('painttakeoff'); q.onsuccess = q.onerror = q.onblocked = () => r(); });
    });
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForTimeout(300);
    await audit('dashboard-empty');

    // New Project modal
    await page.setInputFiles('input[type=file]', PDF);
    await page.waitForSelector('.modal .np-input.big', { timeout: 15000 });
    await page.fill('.np-input.big', 'Audit Screens Project With A Fairly Long Name For Truncation');
    await page.waitForTimeout(200);
    await audit('new-project');
    await page.getByRole('button', { name: 'Create project' }).click();
    await page.waitForSelector('.picker-modal', { timeout: 30000 });
    await page.waitForTimeout(1500);
    await audit('page-picker');
    await page.locator('.picker-footer .go-button').click();
    await page.waitForFunction(() => document.querySelector('.pdf-canvas')?.width > 150, null, { timeout: 60000 });
    await page.fill('.page-input', '5');
    await page.locator('.page-input').blur();
    await page.waitForTimeout(1000);

    // toolbar geometry
    const tb = await page.evaluate(() => {
      const t = document.querySelector('.toolbar').getBoundingClientRect();
      const tops = [...document.querySelectorAll('.toolbar > .tb-group')].map((g) => g.getBoundingClientRect()).filter((r) => r.height > 0).map((r) => r.top + r.height / 2).sort((a, b) => a - b);
      const groups = tops.reduce((rows, y) => (rows.length && y - rows[rows.length - 1] < 18 ? rows : [...rows, y]), []);
      const v = document.querySelector('.viewer')?.getBoundingClientRect();
      return { h: Math.round(t.height), rows: new Set(groups).size, viewer: v ? [Math.round(v.width), Math.round(v.height)] : null };
    });
    metrics.toolbar = tb;
    await audit('viewer-noscale');

    // scale
    await page.selectOption('.preset-select', '1:75');
    await page.waitForSelector('.modal', { timeout: 5000 }).catch(() => {});
    await page.waitForTimeout(400);
    if (await page.locator('.modal').count()) await audit('scale-doublecheck-modal');
    await skipDoubleCheck(page);
    await page.waitForTimeout(300);
    if (await page.locator('.step-bar').count()) await audit('stepbar-after-scale');
    await page.locator('.step-bar button', { hasText: 'No thanks' }).click({ timeout: 1500 }).catch(() => {});
    await page.locator('.unit-toggle button', { hasText: 'ft & in' }).click({ timeout: 1500 }).catch(() => {});
    await page.waitForTimeout(300);
    metrics.toolbarScaled = await page.evaluate(() => {
      const t = document.querySelector('.toolbar').getBoundingClientRect();
      const tops = [...document.querySelectorAll('.toolbar > .tb-group')].map((g) => g.getBoundingClientRect()).filter((r) => r.height > 0).map((r) => r.top + r.height / 2).sort((a, b) => a - b);
      const groups = tops.reduce((rows, y) => (rows.length && y - rows[rows.length - 1] < 18 ? rows : [...rows, y]), []);
      const v = document.querySelector('.viewer')?.getBoundingClientRect();
      return { h: Math.round(t.height), rows: new Set(groups).size, viewer: v ? [Math.round(v.width), Math.round(v.height)] : null };
    });
    await audit('viewer-scaled');

    // calibrate step bar
    await page.keyboard.press('c');
    await page.waitForTimeout(300);
    await audit('stepbar-setscale');
    await page.keyboard.press('Escape');
    await page.keyboard.press('v');
    // measure step bar
    await page.keyboard.press('m');
    await page.waitForTimeout(300);
    await audit('stepbar-measure');
    await page.keyboard.press('Escape');
    await page.keyboard.press('v');
    await page.waitForTimeout(200);

    // Quick Area room
    const REF_BOX = { x: 228.75, y: 214, width: 1042.5, height: 695 };
    await page.keyboard.press('f');
    await page.waitForTimeout(500);
    const box = await page.locator('.viewer canvas').first().boundingBox();
    const at = ([x, y]) => [box.x + ((x - REF_BOX.x) / REF_BOX.width) * box.width, box.y + ((y - REF_BOX.y) / REF_BOX.height) * box.height];
    await page.keyboard.press('a');
    await page.waitForTimeout(300);
    await audit('stepbar-quickarea');
    await page.mouse.click(...at([620, 400]));
    const gotCard = await page.waitForSelector('.qa-card', { timeout: 15000 }).then(() => true).catch(() => false);
    await page.waitForTimeout(400);
    if (gotCard) await audit('quickarea-card');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(500);
    await page.keyboard.press('v');
    const fp = await page.evaluate(() => Object.keys(localStorage).find((k) => k.startsWith('pt:v1:measure:'))?.split(':')[3]);
    const rooms = fp ? (await ls(`pt:v1:measure:${fp}:5`)) ?? [] : [];
    check('a room was kept (data for the rest)', rooms.length >= 1, String(rooms.length));

    // panel open / closed
    const panelVis = () => page.locator('.measure-panel').isVisible().catch(() => false);
    if (!(await panelVis())) { await page.keyboard.press('p'); await page.waitForTimeout(400); }
    metrics.panel = await page.evaluate(() => {
      const p = document.querySelector('.measure-panel')?.getBoundingClientRect();
      const l = document.querySelector('.mp-list');
      const v = document.querySelector('.viewer')?.getBoundingClientRect();
      return {
        panel: p ? [Math.round(p.width), Math.round(p.height)] : null,
        list: l ? { h: l.clientHeight, sh: l.scrollHeight, oy: getComputedStyle(l).overflowY, top: Math.round(l.getBoundingClientRect().top) } : null,
        viewer: v ? [Math.round(v.width), Math.round(v.height)] : null,
      };
    });
    await audit('viewer-panel-open');
    check('viewer still usable with the panel open (≥ 400×300)', (metrics.panel.viewer?.[0] ?? 0) >= 400 && (metrics.panel.viewer?.[1] ?? 0) >= 300, JSON.stringify(metrics.panel.viewer));
    check('Measurements list has room to show rows (≥ 120px)', (metrics.panel.list?.h ?? 0) >= 120, JSON.stringify(metrics.panel.list));
    await page.keyboard.press('p');
    await page.waitForTimeout(400);
    await audit('viewer-panel-closed');
    await page.keyboard.press('p');
    await page.waitForTimeout(300);

    // Edit / Fit menus
    await page.locator('.toolbar').getByRole('button', { name: /^Edit/ }).click();
    await page.waitForTimeout(200);
    await audit('menu-edit');
    await page.keyboard.press('Escape');
    await page.mouse.click(2, h - 2);
    await page.getByRole('button', { name: /Fit ▾/ }).click();
    await page.waitForTimeout(200);
    await audit('menu-fit');
    await page.mouse.click(2, h - 2);
    await page.waitForTimeout(200);

    // right-click measure menu near each edge: zoom into the room so it
    // fills the viewer, then right-click near the viewer's corners
    const menu = page.locator('.measure-menu');
    await page.keyboard.press('f');
    await page.waitForTimeout(500);
    const box3 = await page.locator('.viewer canvas').first().boundingBox();
    const at3 = ([x, y]) => [box3.x + ((x - REF_BOX.x) / REF_BOX.width) * box3.width, box3.y + ((y - REF_BOX.y) / REF_BOX.height) * box3.height];
    await page.mouse.click(...at3([620, 400]), { button: 'right' });
    await menu.waitFor({ timeout: 3000 }).catch(() => {});
    if (await menu.count()) {
      await audit('measure-menu-center');
      await menu.getByRole('menuitem', { name: 'Zoom to it' }).click({ timeout: 1500 }).catch(() => {});
      await page.waitForTimeout(600);
      for (let i = 0; i < 6; i++) { await page.keyboard.press('+'); await page.waitForTimeout(250); }
      const vr = await page.locator('.viewer').boundingBox();
      const corners = {
        'top-left': [vr.x + 14, vr.y + 14],
        'top-right': [vr.x + vr.width - 14, vr.y + 14],
        'bottom-left': [vr.x + 14, vr.y + vr.height - 14],
        'bottom-right': [vr.x + vr.width - 14, vr.y + vr.height - 14],
        'right-mid': [vr.x + vr.width - 14, vr.y + vr.height / 2],
        'bottom-mid': [vr.x + vr.width / 2, vr.y + vr.height - 14],
      };
      const missed = [];
      for (const [name, pt] of Object.entries(corners)) {
        await page.mouse.click(...pt, { button: 'right' });
        await menu.waitFor({ timeout: 1200 }).catch(() => {});
        if (await menu.count()) {
          await audit(`measure-menu-${name}`);
          await page.keyboard.press('Escape');
          await page.waitForTimeout(150);
          if (await menu.count()) await page.mouse.click(vr.x + vr.width / 2, vr.y + vr.height / 2);
        } else missed.push(name);
      }
      if (missed.length) findings.push({ screen: 'measure-menu', kind: 'note', detail: `no room under ${missed.join(', ')} after zoom (menu not opened there)` });
      await page.keyboard.press('f');
      await page.waitForTimeout(500);
    } else check('right-click on the room opens the menu', false);
    // list-row menu (right side of the screen)
    const row = page.locator('.mp-row').first();
    if (await row.count()) {
      const rb = await row.boundingBox();
      await page.mouse.click(rb.x + rb.width - 10, rb.y + rb.height - 4, { button: 'right' });
      await menu.waitFor({ timeout: 2000 }).catch(() => {});
      if (await menu.count()) await audit('measure-menu-panel-row');
      await page.keyboard.press('Escape');
      await page.waitForTimeout(150);
    }

    // Paint codes (from the panel)
    const codesBtn = page.locator('.mp-codes-button');
    if (await codesBtn.count()) {
      await codesBtn.click();
      await page.waitForSelector('.paintcodes-modal', { timeout: 3000 }).catch(() => {});
      await audit('paint-codes');
      // a real finish schedule: 12 codes
      const addBtn = page.locator('.paintcodes-modal .modal-actions button').first();
      for (let i = 0; i < 12; i++) await addBtn.click({ timeout: 1500 }).catch(() => {});
      await page.waitForTimeout(200);
      await audit('paint-codes-12');
      await page.locator('.paintcodes-modal .modal-actions .go-button').click({ timeout: 2000 }).catch(() => page.keyboard.press('Escape'));
      await page.waitForTimeout(250);
    }

    // Quote and its children
    await page.keyboard.press('q');
    await page.waitForSelector('.quote-modal', { timeout: 5000 }).catch(() => {});
    await page.waitForTimeout(300);
    await audit('quote');
    metrics.quote = await page.evaluate(() => {
      const m = document.querySelector('.quote-modal');
      if (!m) return null;
      const r = m.getBoundingClientRect();
      return { h: Math.round(r.height), w: Math.round(r.width), scroll: m.scrollHeight > m.clientHeight, oy: getComputedStyle(m).overflowY };
    });
    // Good/Better/Best expanded makes it tallest
    await page.locator('.quote-tiers input[type=checkbox]').check().catch(() => {});
    await page.waitForTimeout(300);
    await audit('quote-options-on');
    await page.getByRole('button', { name: 'Work order' }).click({ timeout: 1500 }).catch(() => {});
    await page.waitForTimeout(500);
    await audit('work-order');
    await closeBtn();
    await page.keyboard.press('q');
    await page.waitForTimeout(400);
    await page.getByRole('button', { name: 'Client proposal' }).click({ timeout: 1500 }).catch(() => {});
    await page.waitForTimeout(500);
    await audit('proposal');
    await closeBtn();
    await page.keyboard.press('q');
    await page.waitForTimeout(400);
    await page.getByRole('button', { name: 'Create invoice' }).click({ timeout: 1500 }).catch(() => {});
    await page.waitForTimeout(500);
    await audit('invoice');
    await closeBtn();

    // Price book
    await page.locator('.toolbar button[title^="Your rates"]').click();
    await page.waitForSelector('.pricebook-modal', { timeout: 3000 }).catch(() => {});
    await page.waitForTimeout(200);
    await audit('price-book');
    await closeBtn();

    // Template modal
    await page.locator('.toolbar').getByRole('button', { name: /^Edit/ }).click();
    await page.locator('.fit-menu button', { hasText: 'Save as job template' }).click({ timeout: 1500 }).catch(() => {});
    await page.waitForTimeout(300);
    await audit('template-modal');
    await closeBtn();

    // Shortcuts / jump / history
    await page.locator('.viewer').click({ position: { x: 5, y: 5 } }).catch(() => {});
    await page.keyboard.press('?');
    await page.waitForTimeout(300);
    await audit('shortcuts');
    await closeBtn();
    await page.keyboard.press('g');
    await page.waitForSelector('.jump-input', { timeout: 3000 }).catch(() => {});
    await audit('jump-to-sheet');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
    await page.keyboard.press('h');
    await page.waitForTimeout(300);
    await audit('history');
    await closeBtn();

    // statusbar / totals with data
    metrics.status = await page.evaluate(() => {
      const s = document.querySelector('.statusbar');
      const t = document.querySelector('.totals-bar');
      return s ? { h: Math.round(s.getBoundingClientRect().height), sw: s.scrollWidth, cw: s.clientWidth, totalsW: t ? [t.scrollWidth, t.clientWidth] : null } : null;
    });

    // dashboard with a project + What's new
    await page.getByRole('button', { name: 'Home' }).click();
    await page.waitForSelector('.dash-card', { timeout: 15000 });
    await page.waitForTimeout(300);
    await audit('dashboard-project');
    await page.locator('.dash-menu').first().click();
    await page.waitForTimeout(300);
    await audit('card-action-sheet');
    await page.keyboard.press('Escape');
    await page.mouse.click(3, 3);
    await page.evaluate(() => localStorage.setItem('pt:v1:last-seen-version', '0.0.1'));
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForTimeout(500);
    const wn = await page.locator('.dash-whatsnew, [class*=whatsnew], [class*=whats-new]').count();
    check("What's new card shows", wn > 0);
    await audit('dashboard-whatsnew');
  } catch (e) {
    check('flow completed', false, e.message.split('\n')[0]);
    await shot('error');
  }
  await browser.close();
  return { tag, lines, fails, findings, metrics };
}

// ---------- run ----------
const results = [];
const queue = [...SIZES];
await Promise.all(
  Array.from({ length: JOBS }, async () => {
    while (queue.length) {
      const s = queue.shift();
      const r = await runSize(s);
      results.push(r);
      for (const l of r.lines) console.log(l);
    }
  }),
);
const order = SIZES.map(([w, h, d]) => `${w}x${h}${d !== 1 ? `@${d}` : ''}`);
results.sort((a, b) => order.indexOf(a.tag) - order.indexOf(b.tag));
const report = results.map((r) => ({ tag: r.tag, metrics: r.metrics, findings: r.findings }));
fs.writeFileSync(path.join(SHOTS, 'findings.json'), JSON.stringify(report, null, 2));
console.log('\n---- metrics ----');
for (const r of results) console.log(r.tag, JSON.stringify(r.metrics));
const fails = results.flatMap((r) => r.fails);
console.log(fails.length ? `\nFAILED ${fails.length}: see ${path.join(SHOTS, 'findings.json')}` : '\nALL PASS');
process.exitCode = fails.length ? 1 : 0;
