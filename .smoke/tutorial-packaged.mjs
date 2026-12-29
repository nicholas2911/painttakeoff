/* The installed app opens the tutorial's sample house, offline from its own
 * files.   node tutorial-packaged.mjs APP.exe EMPTY_DATA_DIR [PICTURE.png] */
import { _electron as electron } from 'playwright-core';
import { checker } from './fresh.mjs';
const [exe, dir, picture] = process.argv.slice(2);
const { check, done } = checker();
const app = await electron.launch({ executablePath: exe, args: [`--user-data-dir=${dir}`] });
const page = await app.firstWindow();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
page.setDefaultTimeout(20000);
await page.getByRole('button', { name: 'Start the tour' }).click();
await page.locator('.tour-card').waitFor();
await page.waitForFunction(() => document.querySelector('.pdf-canvas')?.width > 400);
await page.waitForTimeout(500);
check('the tour opens on the sample house', /Sample house/.test((await page.locator('.titlebar').textContent()) ?? ''));
if (picture) await page.screenshot({ path: picture });
let n = 0;
for (; (await page.locator('.tour-card').count()) && n < 20; n++) { await page.locator('.tour-next').click(); await page.waitForTimeout(200); }
check('all 13 parts', n === 13, String(n));
await app.close();
const again = await electron.launch({ executablePath: exe, args: [`--user-data-dir=${dir}`] });
const p2 = await again.firstWindow();
await p2.locator('.dash-card').first().click();
await p2.waitForFunction(() => document.querySelector('.pdf-canvas')?.width > 400);
check('the sample house opens again after a restart', true);
await again.close();
check('no errors', errors.length === 0, errors.join(' | '));
done();
