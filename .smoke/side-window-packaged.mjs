/* The installed app: the second sheet opens in a window of its own, stays in
 * step, comes back where it was left, and closes with the app. Nothing else can
 * open a window.
 *   node side-window-packaged.mjs APP.exe EMPTY_DATA_DIR
 *   (or: node side-window-packaged.mjs dev EMPTY_DATA_DIR, with the test server) */
import fs from 'node:fs';
import path from 'node:path';
import { _electron as electron } from 'playwright-core';
import { checker, line, openSample, trade } from './fresh.mjs';
const [exe, dir] = process.argv.slice(2);
const { check, done } = checker();
const data = path.resolve(dir, 'data');
fs.mkdirSync(data, { recursive: true });
const errors = [];
const APP = path.resolve(import.meta.dirname, '../app');
async function start() {
  const app = await electron.launch(
    exe === 'dev'
      ? { executablePath: path.join(APP, 'node_modules/electron/dist/electron.exe'), args: [APP, `--user-data-dir=${data}`], env: { ...process.env, VITE_DEV_SERVER_URL: 'http://localhost:5199' } }
      : { executablePath: exe, args: [`--user-data-dir=${data}`] },
  );
  const page = await app.firstWindow();
  page.setDefaultTimeout(12000);
  page.on('pageerror', (e) => errors.push(e.message));
  await page.waitForSelector('.app');
  return { app, page };
}
const wins = (app) => app.evaluate(({ BrowserWindow, screen }) => BrowserWindow.getAllWindows().map((w) => ({ title: w.getTitle(), b: w.getNormalBounds(), full: w.isMaximized(), menu: w.isMenuBarVisible(), movable: w.isMovable(), monitor: screen.getDisplayMatching(w.getBounds()).id })));
const rows = { ...JSON.parse(fs.readFileSync('accepted-prices.json', 'utf8')), 'pt:v1:tools-on': '["walls"]' };
const until = async (f) => { for (let i = 0; i < 40; i++) { if (await f()) return true; await new Promise((r) => setTimeout(r, 150)); } return false; };

let { app, page } = await start();
await page.evaluate((r) => { for (const [k, v] of Object.entries(r)) localStorage.setItem(k, v); }, rows);
await page.reload();
await page.waitForSelector('.app');
await openSample(page);
await trade(page, 'Walls & Ceilings').catch(() => {});
await line(page, [9, 10], [9, 21], [24, 21]);
const out = async () => {
  const [w] = await Promise.all([app.waitForEvent('window'), page.keyboard.press('Shift+B')]);
  w.on('pageerror', (e) => errors.push(`second window: ${e.message}`));
  await w.locator('.viewer').waitFor();
  await page.waitForTimeout(1200);
  return w;
};
let side = await out();
let all = await wins(app);
const screens = await app.evaluate(({ screen }) => screen.getAllDisplays().length);
const mine = () => all.find((x) => /second sheet/.test(x.title));
const main = () => all.find((x) => !/second sheet/.test(x.title));
check('a second window, with its own name', all.length === 2 && !!mine(), JSON.stringify(all));
check(`…${screens > 1 ? 'on the other monitor, filling it' : 'on the one monitor there is'}`, screens > 1 ? mine().monitor !== main().monitor && mine().full : true, JSON.stringify({ screens, all }));
check('…it can be moved, and has no menu', mine().movable && !mine().menu);
const drawn = (p) => p.locator('.pdf-canvas').first().evaluate((c) => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let k = 0; k < d.length; k += 40) if (d[k] < 120 && d[k + 3]) n++; return n; });
const ink = (p) => p.locator('.overlay-canvas').first().evaluate((c) => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let k = 3; k < d.length; k += 4) if (d[k]) n++; return n; });
check('the sheet is drawn in it, with nothing of mine on it', (await drawn(side)) > 200 && (await ink(side)) === 0 && (await ink(page)) > 200, `${await drawn(side)} ${await ink(side)}`);
check('it looks like the app', (await side.evaluate(() => getComputedStyle(document.querySelector('.side-bar')).position)) === 'absolute');
if (process.env.SHOTS) await side.screenshot({ path: `${process.env.SHOTS}/side-window.png` });

// Put somewhere by hand; the main one minimised: it still draws.
await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows().find((x) => /second sheet/.test(x.getTitle())); w.unmaximize(); w.setBounds({ x: 120, y: 90, width: 820, height: 610 }); });
await page.waitForTimeout(700);
await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((x) => !/second sheet/.test(x.getTitle())).minimize());
await page.waitForTimeout(400);
const spot = () => side.locator('.page-layer').evaluate((e) => e.style.transform);
const box = await side.locator('.viewer').boundingBox();
const before = await spot();
await side.mouse.move(box.width / 2, box.height / 2);
await side.keyboard.down('Shift');
await side.mouse.wheel(0, -500);
await side.keyboard.up('Shift');
await side.waitForTimeout(900);
const sharp = await side.locator('.pdf-canvas').evaluate((c) => { const k = Number(c.parentElement.style.transform.match(/scale\(([\d.]+)\)/)?.[1] ?? 1); return Math.abs(k - 1) < 0.02; });
check('the app minimised: the second window still zooms, and sharpens', (await spot()) !== before && sharp, `${before} → ${await spot()}`);
await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().forEach((w) => w.isMinimized() && w.restore()));
await page.waitForTimeout(300);

// Nothing else opens a window, from either one.
const other = await page.evaluate(() => [window.open('https://example.com'), window.open('about:blank', 'x'), window.open('https://example.com', 'second-sheet-2')].every((w) => !w));
const fromSide = await side.evaluate(() => !window.open('https://example.com'));
check('no other window can be opened', other && fromSide && (await wins(app)).length === 2, JSON.stringify([other, fromSide]));
check('…and the second one can’t be sent anywhere', await side.evaluate(() => { location.href = 'https://example.com'; return new Promise((r) => setTimeout(() => r(location.href), 600)); }).then((u) => u === 'about:blank', () => false));

const keep = (await wins(app)).find((x) => /second sheet/.test(x.title)).b;
await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((x) => /second sheet/.test(x.getTitle())).close());
check('closed with its ×: the app stays, with one sheet', await until(async () => (await wins(app)).length === 1 && (await page.locator('.side-dot').count()) === 0));
side = await out();
all = await wins(app);
check('opened again: where it was left', ['x', 'y', 'width', 'height'].every((k) => Math.abs(mine().b[k] - keep[k]) <= 2) && !mine().full, JSON.stringify([keep, mine()]));
await page.reload();
await page.waitForSelector('.app');
check('the app starts over: the second window goes', await until(async () => (await wins(app)).length === 1));
await page.locator('.dash-card').first().click();
await page.waitForFunction(() => document.querySelector('.pdf-canvas')?.width > 400);
await page.waitForTimeout(600);
side = await out();
const over = app.waitForEvent('close', { timeout: 8000 }).then(() => true, () => false);
await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows().find((x) => !/second sheet/.test(x.getTitle())); setTimeout(() => w.close(), 50); });
check('closing the app closes both, and it’s not left running', await over);

// A monitor that's gone.
fs.writeFileSync(path.join(data, 'second-window.json'), JSON.stringify({ x: 99000, y: 99000, width: 800, height: 600, full: false }));
({ app, page } = await start());
await page.locator('.dash-card').first().click();
await page.waitForFunction(() => document.querySelector('.pdf-canvas')?.width > 400);
await page.waitForTimeout(600);
side = await out();
all = await wins(app);
check('its monitor was unplugged: it opens where it can be seen', mine().b.x < 20000 && mine().b.y < 20000, JSON.stringify(mine()));
check('no errors', errors.length === 0, errors.join(' | '));
await app.close().catch(() => {});
done();
