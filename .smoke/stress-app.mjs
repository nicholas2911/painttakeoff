/* Heavy use: many projects on Home, and thousands of measurements on a sheet.
 * Prints times and fails when something is slow enough to feel.
 * Usage: node stress-app.mjs [--url=] */
import { chromium } from 'playwright-core';
import { chromePath } from './chrome.mjs';
import { openPdf } from './helpers.mjs';
const URL_ = process.argv.find((a) => a.startsWith('--url='))?.slice(6) ?? 'http://localhost:5199/';
const PDF = 'C:/Users/Nicholas/Desktop/coding/paint-takeoff/sample-plans/corpus/habitat-plan-1101.pdf';
const fails = [];
const check = (n, ok, d = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? `  (${d})` : ''}`); if (!ok) fails.push(n); };
const b = await chromium.launch({ executablePath: chromePath() });
const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
p.setDefaultTimeout(30000);
const errs = []; p.on('pageerror', (e) => errs.push(e.message));
await p.addInitScript(() => { window.__worst = 0; new PerformanceObserver((l) => l.getEntries().forEach((e) => (window.__worst = Math.max(window.__worst, e.duration)))).observe({ entryTypes: ['longtask'] }); });
const worst = async (fn) => { await p.evaluate(() => (window.__worst = 0)); const t = performance.now(); await fn(); await p.waitForTimeout(120); return [Math.round(performance.now() - t - 120), await p.evaluate(() => Math.round(window.__worst))]; };
await p.goto(URL_, { waitUntil: 'networkidle' });
await p.evaluate(() => localStorage.clear()); await p.reload({ waitUntil: 'networkidle' });
await openPdf(p, PDF);
await p.selectOption('.preset-select', '1:100'); await p.waitForTimeout(500); await p.keyboard.press('Escape');
const made = await p.evaluate(() => JSON.parse(localStorage.getItem('pt:v1:projects'))[0]);

// ---------- a sheet with thousands of lines ----------
for (const n of [500, 3000]) {
  await p.evaluate(([fp, n]) => {
    const items = Array.from({ length: n }, (_, i) => ({ id: `m${i}`, kind: 'length', name: `Wall ${i + 1}`, points: [{ x: 40 + (i % 60) * 12, y: 40 + Math.floor(i / 60) * 11 }, { x: 50 + (i % 60) * 12, y: 40 + Math.floor(i / 60) * 11 }], createdAt: i }));
    localStorage.setItem(`pt:v1:measure:${fp}:1`, JSON.stringify(items)); localStorage.setItem('pt:v1:panel-open', '1');
  }, [made.fingerprint, n]);
  await p.reload({ waitUntil: 'networkidle' });
  const open = await worst(async () => { await p.locator('.dash-card').first().click(); await p.getByRole('button', { name: 'Open project' }).click({ timeout: 1500 }).catch(() => {}); await p.waitForFunction(() => document.querySelector('.pdf-canvas')?.width > 400); });
  await p.waitForTimeout(800);
  const box = await p.locator('.viewer').boundingBox();
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  const frames = async (fn) => { await p.evaluate(() => { window.__f = []; let last = performance.now(); window.__run = true; const t = (x) => { window.__f.push(x - last); last = x; if (window.__run) requestAnimationFrame(t); }; requestAnimationFrame(t); }); await fn(); const f = await p.evaluate(() => { window.__run = false; return window.__f.slice(2); }); f.sort((a, c) => a - c); return Math.round(f[Math.floor(f.length * 0.95)] ?? 0); };
  const pan = await frames(async () => { await p.mouse.move(cx, cy); await p.mouse.down(); for (let i = 0; i < 30; i++) await p.mouse.move(cx + i * 6, cy + i * 3); await p.mouse.up(); });
  const zoom = await frames(async () => { await p.keyboard.down('Shift'); for (let i = 0; i < 12; i++) { await p.mouse.wheel(0, i % 2 ? 120 : -120); await p.waitForTimeout(30); } await p.keyboard.up('Shift'); });
  await p.keyboard.press('m'); await p.waitForTimeout(200);
  const draw = await worst(async () => { await p.mouse.click(cx, cy); await p.mouse.click(cx + 80, cy); await p.keyboard.press('Enter'); });
  await p.keyboard.press('Escape');
  const undo = await worst(() => p.keyboard.press('Control+z'));
  const quote = await worst(async () => { await p.getByRole('button', { name: 'Quote' }).click(); await p.locator('.quote-modal').waitFor(); });
  await p.keyboard.press('Escape');
  console.log(`${n} walls: open ${open}, pan p95 ${pan} ms, zoom p95 ${zoom} ms, draw ${draw}, undo ${undo}, quote ${quote}`);
  check(`${n} walls: moving the plan stays smooth`, pan <= (n > 1000 ? 80 : 34), `${pan} ms a frame`);
  check(`${n} walls: drawing one more doesn’t stall`, draw[1] <= (n > 1000 ? 500 : 150), `${draw[1]} ms`);
  await p.getByRole('button', { name: 'Home' }).first().click(); await p.locator('.dash-card').first().waitFor();
}

// ---------- lots of projects ----------
let fit = 0;
for (const n of [50, 150, 300]) {
  const got = await p.evaluate(([made, n]) => {
    localStorage.clear();
    const list = Array.from({ length: n }, (_, i) => ({ ...made, id: `p${i}`, fingerprint: `f${i}`, name: `Project ${i}`, modifiedAt: Date.now() - i * 1e6 }));
    try {
      for (let i = 0; i < n; i++) localStorage.setItem(`pt:v1:measure:f${i}:1`, JSON.stringify(Array.from({ length: 40 }, (_, k) => ({ id: `m${k}`, kind: 'length', name: `Wall ${k}`, points: [{ x: 1.123456789 * k, y: 2 }, { x: 100.987654321, y: 3.123456789 * k }], createdAt: k }))));
      localStorage.setItem('pt:v1:projects', JSON.stringify(list));
      return true;
    } catch { return false; }
  }, [made, n]);
  if (!got) { check(`${n} projects fit on this computer`, false, `storage full; ${fit} fit`); break; }
  fit = n;
  const home = await worst(async () => { await p.reload({ waitUntil: 'load' }); await p.locator('.dash-card').first().waitFor(); });
  console.log(`${n} projects: Home in ${home[0]} ms, longest stall ${home[1]} ms`);
  check(`${n} projects: Home opens quickly`, home[0] < 2000, `${home[0]} ms`);
}
check('no page errors', !errs.length, errs.join('|'));
await b.close();
console.log(fails.length ? `\n${fails.length} FAILED:\n${fails.join('\n')}` : '\nALL PASS');
process.exit(fails.length ? 1 : 0);
