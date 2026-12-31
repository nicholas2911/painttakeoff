/* The installed app: the Measurements list in a window of its own, beside the
 * second sheet's.
 *   node list-window-packaged.mjs APP.exe EMPTY_DATA_DIR */
import fs from 'node:fs';
import path from 'node:path';
import { _electron as electron } from 'playwright-core';
import { checker, line, openSample, trade } from './fresh.mjs';
const [exe, dir] = process.argv.slice(2);
const { check, done } = checker();
const data = path.resolve(dir, 'data');
fs.mkdirSync(data, { recursive: true });
const errors = [];
const app = await electron.launch({ executablePath: exe, args: [`--user-data-dir=${data}`] });
const page = await app.firstWindow();
page.setDefaultTimeout(12000);
page.on('pageerror', (e) => errors.push(e.message));
await page.waitForSelector('.app');
await page.evaluate((r) => { for (const [k, v] of Object.entries(r)) localStorage.setItem(k, v); }, { ...JSON.parse(fs.readFileSync('accepted-prices.json', 'utf8')), 'pt:v1:tools-on': '["walls"]' });
await page.reload();
await page.waitForSelector('.app');
await openSample(page);
await trade(page, 'Walls & Ceilings').catch(() => {});
await line(page, [9, 10], [9, 21], [24, 21]);
const until = async (f) => { for (let i = 0; i < 40; i++) { if (await Promise.resolve(f()).catch(() => false)) return true; await new Promise((r) => setTimeout(r, 150)); } return false; };
const it = (f, a) => app.evaluate(({ BrowserWindow, screen }, [src, a]) => new Function('w', 'screen', 'a', `return (${src})(w, screen, a)`)(BrowserWindow.getAllWindows().find((x) => /^Measurements ·/.test(x.getTitle())), screen, a), [f.toString(), a]);
const wins = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length);
const out = async (key) => {
  const [w] = await Promise.all([app.waitForEvent('window'), page.keyboard.press(key)]);
  w.on('pageerror', (e) => errors.push(`window: ${e.message}`));
  await w.locator('.side-window').waitFor();
  await page.waitForTimeout(900);
  return w;
};
let list = await out('Shift+P');
const press = (name) => list.getByRole('button', { name, exact: true }).click();
const screens = await app.evaluate(({ screen }) => screen.getAllDisplays().length);
check('Shift+P: the list in its own window', (await list.locator('.mp-row').count()) === 1 && (await page.locator('.measure-panel').count()) === 0);
check('…narrow, movable, not filling the monitor', await it((w) => w.getBounds().width < 600 && w.isMovable() && !w.isMaximized()));
check('…its bar and buttons fit', await list.evaluate(() => document.querySelector('[aria-label="Close this window"]').getBoundingClientRect().right <= innerWidth + 1 && document.documentElement.scrollWidth <= innerWidth));
if (process.env.SHOTS) await list.screenshot({ path: `${process.env.SHOTS}/list-installed.png` });
await press('Minimize');
check('Minimize', await until(() => it((w) => w.isMinimized())));
await it((w) => w.restore());
await until(() => it((w) => !w.isMinimized()));
await press('Full screen');
check('Full screen', await until(() => it((w) => w.isFullScreen())));
await list.getByRole('button', { name: 'Leave full screen' }).waitFor();
await list.keyboard.press('Escape');
check('…Esc leaves it', await until(() => it((w) => !w.isFullScreen())));
if (screens > 1) {
  const been = new Set();
  let fits = true;
  for (let i = 0; i < screens; i++) {
    const at = () => it((w, s) => s.getDisplayMatching(w.getBounds()).id);
    const from = await at();
    await press('Next monitor');
    await until(async () => (await at()) !== from);
    await page.waitForTimeout(500);
    been.add(await at());
    fits &&= await it((w, s) => { const [b, a] = [w.getBounds(), s.getDisplayMatching(w.getBounds()).workArea]; return b.x >= a.x - 12 && b.y >= a.y - 12 && b.x + b.width <= a.x + a.width + 12 && b.y + b.height <= a.y + a.height + 12; });
  }
  check(`Next monitor: goes round all ${screens} and fits each`, been.size === screens && fits);
}
// Both windows at once: each has its own buttons.
const sheet = await out('Shift+B');
await sheet.getByRole('button', { name: 'Full screen', exact: true }).click();
await sheet.getByRole('button', { name: 'Leave full screen' }).waitFor();
check('the second sheet too: full screen there doesn’t touch the list', (await wins()) === 3 && !(await it((w) => w.isFullScreen())) && (await list.getByRole('button', { name: 'Full screen', exact: true }).count()) === 1);
await sheet.keyboard.press('Escape');
await sheet.getByRole('button', { name: 'Full screen', exact: true }).waitFor();
await sheet.getByRole('button', { name: 'Close this window' }).click();
check('closing the sheet leaves the list', await until(async () => (await wins()) === 2) && !list.isClosed());

// A button there that opens something in the main window brings it forward.
await list.getByRole('button', { name: 'Edit…' }).click();
check('Edit… opens in the main window, in front', await until(async () => (await page.locator('.modal').count()) === 1 && app.evaluate(({ BrowserWindow }) => !/^Measurements ·/.test(BrowserWindow.getFocusedWindow()?.getTitle() ?? 'Measurements ·'))));
await page.keyboard.press('Escape');

await it((w) => w.setBounds({ x: 140, y: 110, width: 480, height: 640 }));
await page.waitForTimeout(400);
await press('Close this window');
check('its × closes it, and the app stays', await until(async () => (await wins()) === 1));
await page.keyboard.press('p');
await page.waitForTimeout(300);
list = await out('Shift+P');
check('opened again: where it was left', await it((w) => { const b = w.getNormalBounds(); return Math.abs(b.x - 140) < 3 && Math.abs(b.y - 110) < 3 && Math.abs(b.width - 480) < 3 && Math.abs(b.height - 640) < 3; }));
check('no other window can be opened', await page.evaluate(() => [window.open('https://example.com'), window.open('about:blank', 'constructor'), window.open('about:blank', 'toString')].every((w) => !w)));
const over = app.waitForEvent('close', { timeout: 8000 }).then(() => true, () => false);
await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows().find((x) => !/^Measurements ·/.test(x.getTitle())); setTimeout(() => w.close(), 50); });
check('closing the app closes both', await over);
check('no errors', errors.length === 0, errors.join(' | '));
done();
