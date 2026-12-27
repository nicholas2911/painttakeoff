/* How long the everyday steps take, on real plans from small to huge.
 * Usage: node bench-open.mjs [--url=] [--set=small|big] [--json=FILE] */
import { chromium } from 'playwright-core';
import { chromePath } from './chrome.mjs';
import { existsSync, writeFileSync, statSync } from 'node:fs';
const arg = (n, d) => process.argv.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3) ?? d;
const URL_ = arg('url', 'http://localhost:5199/');
const R = 'C:/Users/Nicholas/Desktop/coding/paint-takeoff/';
const SETS = {
  small: ['friend-examples/2 Drawings - Architectural.pdf', 'sample-plans/corpus/habitat-plan-1101.pdf', 'sample-plans/commercial-ag-science-missouri-bid-set.pdf', 'sample-plans/residential-habitat-page-street-cd-set.pdf'],
  big: ['sample-plans/commercial-school-bid-set-princeton.pdf', 'sample-plans/corpus/amg-shields-brawley-add2.pdf', 'sample-plans/corpus/east-providence-cc-drawings.pdf', 'sample-plans/corpus/canada-ez899-drawings.pdf', 'sample-plans/residential-scan-radford-ideal-homes-1909.pdf'],
};
const files = arg('file') ? [arg('file')] : SETS[arg('set', 'small')];
const out = [];
for (const f of files) {
  const file = existsSync(f) ? f : R + f;
  if (!existsSync(file)) { console.log('missing', f); continue; }
  const b = await chromium.launch({ executablePath: chromePath(), args: ['--js-flags=--expose-gc'] });
  const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  p.setDefaultTimeout(120000);
  const row = { file: f.split('/').pop().slice(0, 34), MB: +(statSync(file).size / 1e6).toFixed(1) };
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.addInitScript(() => {
    window.__long = 0; window.__worst = 0;
    new PerformanceObserver((l) => l.getEntries().forEach((e) => { window.__long += e.duration; window.__worst = Math.max(window.__worst, e.duration); })).observe({ entryTypes: ['longtask'] });
  });
  const T = async (name, fn) => { await p.evaluate(() => { window.__long = 0; window.__worst = 0; }); const t = performance.now(); await fn(); row[name] = Math.round(performance.now() - t); await p.waitForTimeout(60); const w = await p.evaluate(() => Math.round(window.__worst)); if (w > 150) row[name + '_stall'] = w; };
  const painted = () => p.waitForFunction(() => { const c = document.querySelector('.pdf-canvas'); return c && c.width > 400 && !document.querySelector('.viewer-rendering, .rendering'); });
  try {
    await T('start', async () => { await p.goto(URL_, { waitUntil: 'load' }); await p.locator('.dash-greeting').waitFor(); });
    await p.setInputFiles('input[type=file]', file);
    await p.locator('.np-input.big').waitFor();
    await T('read', async () => { await p.getByRole('button', { name: 'Create project' }).click(); await p.locator('.picker-modal').waitFor(); });
    row.pages = await p.locator('.picker-card').count();
    await T('thumbs', () => p.waitForFunction(() => { const i = [...document.querySelectorAll('.picker-card img')].slice(0, 6); return i.length && i.every((x) => x.src); }));
    await T('create', async () => { await p.locator('.picker-footer .go-button').click(); await painted(); });
    await p.waitForTimeout(1500);
    // flips: the time until the picture has changed and settled
    const pic = () => p.evaluate(() => { const c = document.querySelector('.pdf-canvas'); const g = c.getContext('2d'); const d = g.getImageData(0, 0, c.width, c.height).data; let h = 0; for (let i = 0; i < d.length; i += 4096 + 4) h = (h * 31 + d[i] + d[i + 1]) | 0; return `${c.width}x${c.height}:${h}`; });
    const flip = async (key) => { const was = await pic(); const t = performance.now(); await p.keyboard.press(key); while ((await pic()) === was && performance.now() - t < 20000) await p.waitForTimeout(15); return Math.round(performance.now() - t); };
    if (row.pages > 2) { row.next = await flip('PageDown'); row.next2 = await flip('PageDown'); await p.waitForTimeout(800); row.back = await flip('PageUp'); }
    await T('home', async () => { await p.getByRole('button', { name: /Home/ }).first().click(); await p.locator('.dash-card').first().waitFor(); });
    await T('reopen', async () => { await p.locator('.dash-card').first().click(); if (await p.locator('.action-sheet').count()) await p.getByRole('button', { name: 'Open project' }).click(); /* 0.12.2 and before */ await painted(); });
    const cdp = await p.context().newCDPSession(p); await cdp.send('HeapProfiler.collectGarbage');
    row.heapMB = await p.evaluate(() => Math.round(performance.memory.usedJSHeapSize / 1e6));
    row.listKB = await p.evaluate(() => Math.round(localStorage.getItem('pt:v1:projects').length / 1000));
  } catch (e) { row.failed = e.message.split('\n')[0].slice(0, 140); row.toast = await p.locator('.toast').innerText().catch(() => ''); }
  if (errs.length) row.errors = errs.join('|').slice(0, 200);
  out.push(row); console.log(JSON.stringify(row));
  await b.close();
}
if (arg('json')) writeFileSync(arg('json'), JSON.stringify(out, null, 1));
