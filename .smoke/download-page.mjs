/* The website: pictures open over the page and every way back works, on a
 * computer and a phone; nothing runs off the side. */
import { chromium } from 'playwright-core';
import http from 'node:http';
import fs from 'node:fs';
import { chromePath } from './chrome.mjs';
const OUT = process.argv[2];
const types = { html: 'text/html', webp: 'image/webp', svg: 'image/svg+xml', png: 'image/png' };
const server = http.createServer((q, r) => {
  const n = q.url.split('?')[0].slice(1) || 'index.html';
  const f = new URL('../download-page/' + n, import.meta.url);
  if (n.includes('..') || !fs.existsSync(f)) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'Content-Type': types[n.split('.').pop()] ?? 'text/plain' });
  r.end(fs.readFileSync(f));
}).listen(0);
const home = `http://localhost:${server.address().port}/`;
let bad = 0;
const check = (n, ok, x = '') => { if (!ok) bad++; console.log(ok ? 'PASS ' : 'FAIL ', n, x); };
const b = await chromium.launch({ executablePath: chromePath() });
for (const [name, width, height, touch] of [['computer', 1280, 800, false], ['narrow', 850, 900, false], ['phone', 390, 780, true]]) {
  const ctx = await b.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch, colorScheme: name === 'narrow' ? 'dark' : 'light' });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.route('https://api.github.com/**', (r) => r.abort());
  await p.goto(home);
  const shots = p.locator('.shot');
  const n = await shots.count();
  check(`${name}: four pictures`, n === 4, n);
  const open = () => p.locator('#big').evaluate((d) => d.open);
  const ways = [
    ['Close', () => p.locator('#big-close').click()],
    ['Back button', () => p.goBack()],
    ['Esc', () => p.keyboard.press('Escape')],
    ['click beside it', () => p.locator('.big .bar').click({ position: { x: 5, y: 5 } })],
  ];
  for (let i = 0; i < n; i++) {
    await shots.nth(i).scrollIntoViewIfNeeded();
    const y = await p.evaluate(() => scrollY);
    await shots.nth(i).click();
    await p.waitForFunction(() => { const m = document.querySelector('#big img'); return m.complete && m.naturalWidth > 0; });
    const opened = await open();
    const btn = await p.locator('#big-close').boundingBox();
    if (OUT && i === 1) await p.screenshot({ path: `${OUT}/site-${name}-open.png` });
    await ways[i][1]();
    await p.waitForTimeout(200);
    const after = await p.evaluate(() => scrollY);
    check(`${name}: picture ${i + 1} opens, and ${ways[i][0]} returns to the same spot`,
      opened && !(await open()) && p.url() === home && Math.abs(after - y) < 3 && btn.x >= 0 && btn.x + btn.width <= width && btn.y >= 0,
      `${y} -> ${after}`);
  }
  await shots.nth(0).click(); await p.waitForTimeout(150); await p.reload(); await p.waitForTimeout(150);
  check(`${name}: reloading with one open shows the page`, !(await open()) && await p.locator('h1').isVisible());
  check(`${name}: nothing off the side`, await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  check(`${name}: no errors`, errors.length === 0, errors.join('; '));
  if (OUT) for (const [k, s] of [['trades', '.trades'], ['step3', '.how .row:last-child'], ['notes', '.notes']]) await p.locator(s).screenshot({ path: `${OUT}/site-${name}-${k}.png` });
  await ctx.close();
}
await b.close(); server.close();
console.log(bad ? `${bad} FAILED` : 'ALL PASS');
process.exit(bad ? 1 : 0);
