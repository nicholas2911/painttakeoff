/* Work isn't lost, and the app doesn't go blank:
 *  - junk in any row it saves: Home, the project and every tab still open
 *  - a damaged project list comes back from its spare
 *  - one damaged measurement (or page) doesn't take the others with it, and
 *    is put aside
 *  - a full storage says so; a backup that doesn't fit changes nothing
 *  - a big job stays quick, and a room's picture small
 *  - a crash shows a way back, not a white window
 *   node safe-saves-app.mjs */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { openPdf, skipDoubleCheck } from './helpers.mjs';
import { writeSymbolPlan } from './symbol-plan.mjs';

const errors = [];
const check = (n, ok, d = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? `  (${d})` : ''}`); if (!ok) errors.push(n); };
const URL_ = process.env.PT_URL ?? 'http://localhost:5199/';
const PDF = path.join(os.tmpdir(), 'pt-safe-saves.pdf');
writeSymbolPlan(PDF, 'POWER PLAN');
const browser = await chromium.launch({ executablePath: (await import('./chrome.mjs')).chromePath() });

/** A window of its own with the plan open and its scale set. */
async function start() {
  const ctx = await browser.newContext({ viewport: { width: 1500, height: 950 }, acceptDownloads: true });
  const page = await ctx.newPage();
  page.setDefaultTimeout(8000);
  page.crashed = [];
  page.on('pageerror', (e) => page.crashed.push(e.message));
  page.on('dialog', (d) => d.accept());
  await page.goto(URL_, { waitUntil: 'networkidle' });
  await page.evaluate(() => localStorage.setItem('pt:v1:tools-on', JSON.stringify(['walls', 'flooring', 'gc', 'exterior', 'electrical', 'plumbing', 'concrete', 'hvac'])));
  await page.reload({ waitUntil: 'networkidle' });
  await openPdf(page, PDF);
  await page.selectOption('.preset-select', '1:100');
  await skipDoubleCheck(page);
  const ids = await page.evaluate(() => { const p = JSON.parse(localStorage.getItem('pt:v1:projects'))[0]; return { fp: p.fingerprint, id: p.id }; });
  return { ctx, page, ...ids };
}
const wall = (i, extra = {}) => ({ id: `w${i}`, kind: 'length', purpose: 'wall', label: `Wall ${i}`, points: [{ x: 100 + (i % 40) * 15, y: 100 + Math.floor(i / 40) * 10 }, { x: 110 + (i % 40) * 15, y: 100 + Math.floor(i / 40) * 10 }], totalMeters: 3, wallHeightM: 2.44, createdAt: 1, ...extra });
const set = (page, k, v) => page.evaluate(([k, v]) => localStorage.setItem(k, v), [k, typeof v === 'string' ? v : JSON.stringify(v)]);
const get = (page, k) => page.evaluate((k) => localStorage.getItem(k), k);
const blank = (page) => page.evaluate(() => !document.getElementById('root').childElementCount || !!document.querySelector('.crash-screen'));
async function reopen(page) {
  await page.reload({ waitUntil: 'networkidle' });
  if (await blank(page)) return false;
  await page.locator('.dash-card').first().click();
  return page.waitForFunction(() => document.querySelector('.pdf-canvas')?.width > 400, null, { timeout: 12000 }).then(() => true, () => false);
}
const rows = async (page) => { await page.waitForTimeout(300); if (!(await page.locator('.measure-panel').count())) await page.getByRole('button', { name: /Measurements/ }).click(); return page.locator('.mp-row').count(); };

// ---- junk in every kind of row ----
const OWN = ['addons', 'concrete', 'electrical', 'exterior', 'floorcodes', 'gcbid', 'hvac', 'invoices', 'paintcodes', 'plumbing', 'proposal', 'quoteextras', 'quoteoverrides', 'walltypes', 'workorder-notes'];
const PAGE = ['measure', 'scratch', 'scale', 'pageprops', 'pagesettings'];
const ALONE = ['account', 'account-last', 'both-sides', 'business', 'concrete-pricebook', 'default-height-m', 'electrical-pricebook', 'exterior-pricebook', 'flooring-pricebook', 'gc-pricebook', 'hvac-pricebook', 'invoice-counter', 'last-seen-version', 'opening-sizes', 'panel-open', 'plumbing-pricebook', 'presets', 'pricebook', 'projects', 'qa-keep-going', 'rename-tip-seen', 'scratch-opacity', 'templates', 'theme', 'tool-tab', 'tools-on', 'units', 'walls-pricebook'];
const JUNK = ['{"cut":[1,', 'null', '[]', '{}', '7', '"x"', '[null]', '[{}]', '{"items":null,"rates":null,"lines":null,"areas":null,"list":[null]}'];
const opened = new Set();
async function junk(list) {
  const { ctx, page, fp, id } = await start();
  const base = await page.evaluate(() => ({ ...localStorage }));
  for (const v of list) {
    const tryRows = async (names) => {
      await page.evaluate(([base, names, v, fp, id]) => {
        localStorage.clear();
        for (const [k, x] of Object.entries(base)) localStorage.setItem(k, x);
        for (const n of names) {
          const [kind, name] = n.split('/');
          localStorage.setItem(kind === 'own' ? `pt:v1:${name}:${id}` : kind === 'page' ? `pt:v1:${name}:${fp}:1` : `pt:v1:${name}`, v);
        }
      }, [base, names, v, fp, id]);
      page.crashed.length = 0;
      if (!(await reopen(page))) return page.crashed[0] ?? 'did not open';
      for (const t of await page.locator('.tool-tabs [role=tab]').all()) {
        await t.click({ timeout: 3000 }).catch(() => {});
        await page.waitForTimeout(40);
        if (await blank(page)) return page.crashed[0];
        // …with its job window, prices and quote.
        for (const b of [/^(This job|Job)\b/, /^(Quote|Estimate|Bid|Rates|Price book|Pricing)\b/i, /^(Invoice|Proposal|Work order)/i]) {
          const btn = page.getByRole('button', { name: b }).first();
          if (!(await btn.isVisible().catch(() => false))) continue;
          await btn.click({ timeout: 1000 }).catch(() => {});
          await page.waitForTimeout(60);
          opened.add(((await btn.textContent().catch(() => '')) ?? '').trim().slice(0, 20));
          if (await blank(page)) return `${await t.textContent().catch(() => '')} ${b}: ${page.crashed[0]}`;
          await page.keyboard.press('Escape');
        }
      }
      return (await blank(page)) ? page.crashed[0] : null;
    };
    // (An empty project list is a list like any other.)
    const all = [...OWN.map((n) => `own/${n}`), ...PAGE.map((n) => `page/${n}`), ...ALONE.filter((n) => v !== '[]' || n !== 'projects').map((n) => `one/${n}`)];
    // Together first; when that breaks, look for which.
    const guilty = [];
    const hunt = async (l) => {
      const e = await tryRows(l);
      if (!e) return;
      if (l.length === 1) return void guilty.push(`${l[0]}: ${e.slice(0, 160)}`);
      await hunt(l.slice(0, l.length >> 1));
      await hunt(l.slice(l.length >> 1));
    };
    await hunt(all);
    check(`every row saying ${v.slice(0, 24)} still opens`, !guilty.length, guilty.join(' | '));
  }
  await ctx.close();
}

// ---- the project list ----
async function list() {
  const { ctx, page, fp } = await start();
  await set(page, 'pt:v1:projects', (await get(page, 'pt:v1:projects')).slice(0, 200));
  check('a damaged project list comes back', await reopen(page));
  check('…and is mended', JSON.parse(await get(page, 'pt:v1:projects'))[0]?.fingerprint === fp);
  await ctx.close();
}

// ---- damaged measurements ----
async function measurements() {
  const { ctx, page, fp } = await start();
  const key = (n) => `pt:v1:measure:${fp}:${n}`;
  const bad = [wall(1, { points: undefined }), null, wall(2, { points: [{ x: null, y: 3 }, null] }), { id: 'c', kind: 'count', label: 'C', createdAt: 1 }, { id: 'o', kind: 'opening', label: 'D1', openType: 'door', sfM2: 2, assignedTo: null, createdAt: 1 }, { id: 'a', kind: 'area', label: 'A', createdAt: 1 }];
  await set(page, key(1), [...bad, wall(5), wall(6)]);
  await set(page, key(2), '[{"id":"w1","kind":"len');
  await set(page, key(3), [wall(9)]);
  check('damaged measurements don’t stop the project from opening', (await reopen(page)) && !(await blank(page)), page.crashed[0]);
  const n = await rows(page);
  check('…the good ones on that page are there', n === 2, `${n}`);
  await page.fill('.page-input', '3');
  await page.locator('.page-input').blur();
  await page.waitForTimeout(700);
  check('…and on the page after a damaged one', (await rows(page)) === 1);
  check('…what was damaged is put aside', !!(await get(page, `pt:v1:damaged:${fp}:1:measure`)) && !!(await get(page, `pt:v1:damaged:${fp}:2:measure`)));
  await ctx.close();
}

// ---- storage full, and a backup that doesn't fit ----
async function full() {
  const { ctx, page, fp, id } = await start();
  const file = path.join(os.tmpdir(), 'pt-safe-saves.ptproj');
  const data = { [`pt:v1:measure:${fp}:1`]: JSON.stringify([wall(1), wall(2), wall(3)]), [`pt:v1:proposal:${id}`]: '{}', [`pt:v1:measure:${fp}:2`]: JSON.stringify(Array.from({ length: 3000 }, (_, i) => wall(i))) };
  const project = JSON.parse(await get(page, 'pt:v1:projects'))[0];
  fs.writeFileSync(file, JSON.stringify({ format: 'painttakeoff-project', version: 1, exportedAt: 1, project, pdf: fs.readFileSync(PDF).toString('base64'), data }));
  await set(page, `pt:v1:measure:${fp}:1`, [wall(77)]);
  await page.evaluate(() => { let n = 1 << 20; let k = 0; while (n >= 64) try { localStorage.setItem(`filler${k++}`, 'x'.repeat(n)); } catch { n >>= 1; } localStorage.removeItem('filler0'); localStorage.setItem('filler0', 'x'.repeat((1 << 20) - 60000)); });
  await page.reload({ waitUntil: 'networkidle' });
  const before = await page.evaluate(() => JSON.stringify(Object.entries(localStorage).filter(([k]) => /measure|projects|proposal/.test(k)).sort()));
  await page.setInputFiles('input[accept*=".ptproj"]', file);
  await page.getByText('There isn’t enough room to open that backup').waitFor({ timeout: 8000 }).then(() => check('a backup that doesn’t fit says so', true), () => check('a backup that doesn’t fit says so', false));
  const after = await page.evaluate(() => JSON.stringify(Object.entries(localStorage).filter(([k]) => /measure|projects|proposal/.test(k)).sort()));
  check('…and changes nothing', before === after);
  await page.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.startsWith('filler')) localStorage.removeItem(k); });
  await page.setInputFiles('input[accept*=".ptproj"]', file);
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('pt:v1:projects')).length === 2, null, { timeout: 8000 }).catch(() => {});
  const list = JSON.parse(await get(page, 'pt:v1:projects'));
  const came = list.find((p) => p.id !== id);
  check('with room it opens', list.length === 2 && JSON.parse(await get(page, `pt:v1:measure:${came?.fingerprint}:1`))?.length === 3);
  check('…and the project already here keeps its own measurements', came?.fingerprint !== fp && JSON.parse(await get(page, `pt:v1:measure:${fp}:1`)).length === 1);
  await ctx.close();
}

// ---- a big job, and what a room takes ----
async function big() {
  const { ctx, page, fp } = await start();
  await page.getByRole('button', { name: 'Quick Area' }).click();
  await page.waitForTimeout(400);
  const box = await page.locator('.viewer canvas').first().boundingBox();
  await page.mouse.click(box.x + box.width * 0.25, box.y + box.height * 0.6);
  await page.waitForSelector('.qa-card', { timeout: 20000 });
  await page.locator('.qa-card').getByRole('button', { name: /Save|Accept|Keep|Done/i }).first().click();
  await page.waitForTimeout(300);
  const room = JSON.parse(await get(page, `pt:v1:measure:${fp}:1`))?.find((m) => m.kind === 'area');
  check('a room’s picture is of the room, not of the page', !!room && room.maskRect.qw < 842 * 0.7 && room.maskDataUrl.length < 4000, room && `${Math.round(room.maskRect.qw)} points wide, ${room.maskDataUrl.length} characters`);
  for (let p = 1; p <= 3; p++) await set(page, `pt:v1:measure:${fp}:${p}`, Array.from({ length: 1500 }, (_, i) => wall(p * 10000 + i)));
  const t0 = Date.now();
  await reopen(page);
  const t = Date.now() - t0;
  check('4,500 walls open quickly', t < 6000, `${t} ms`);
  check('…and are all there', (await rows(page)) >= 1500);
  await ctx.close();
}

// ---- a crash ----
async function crash() {
  const { ctx, page } = await start();
  await page.evaluate(() => { Number.prototype.toFixed = () => { throw new Error('made to fail'); }; });
  await page.evaluate(() => [...document.querySelectorAll('.unit-toggle button')].forEach((b) => b.click()));
  await page.waitForSelector('.crash-screen').catch(() => {});
  check('a crash shows what to do', (await page.locator('.crash-screen').count()) === 1 && (await page.locator('.crash-screen').textContent()).includes('made to fail'));
  await page.getByRole('button', { name: 'Start again' }).click();
  await page.waitForSelector('.dash-card');
  check('…and Start again goes back to the projects', !(await blank(page)));
  await ctx.close();
}

// ---- plans that can't be opened ----
async function refused() {
  const { ctx, page } = await start();
  await page.reload({ waitUntil: 'networkidle' });
  const half = path.join(os.tmpdir(), 'pt-half.pdf');
  fs.writeFileSync(half, fs.readFileSync(PDF).subarray(0, 60));
  await page.setInputFiles('input[type=file]', half);
  await page.getByRole('button', { name: 'Create project' }).click();
  const says = await page.getByText('didn’t download all the way').waitFor({ timeout: 5000 }).then(() => true, () => false);
  check('half a PDF says what is wrong', says && !(await blank(page)));
  await ctx.close();
}

await Promise.all([crash(), refused(), ...JUNK.map((v) => junk([v])), list(), measurements(), full(), big()].map((p) => p.catch((e) => check('ran to the end', false, e.message.slice(0, 300)))));
await browser.close();
check('job, price and quote windows were opened too', opened.size >= 3, [...opened].join(', '));
console.log('errors:', errors.length ? errors : 'none');
process.exit(errors.length ? 1 : 0);
