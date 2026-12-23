/* Looking for updates in the packaged app: with no internet the corner must
 * not stay on "Checking…", and with internet it says where things stand.
 *   node update-check.mjs APP.exe
 * APP.exe is from `electron-builder --dir`, on a throwaway profile. That build
 * lacks resources/app-update.yml (the installer has it), so this adds it.
 * Never clicks the update button: nothing is downloaded. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { _electron } from 'playwright-core';

const exe = process.argv[2];
if (!exe) throw new Error('give the packaged PaintTakeoff.exe');
const yml = path.join(path.dirname(exe), 'resources', 'app-update.yml');
if (!fs.existsSync(yml)) fs.writeFileSync(yml, 'owner: nicholas2911\nrepo: painttakeoff\nprovider: github\nupdaterCacheDirName: painttakeoff-updater\n');
const errors = [];
const check = (n, ok, d = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? `  (${d})` : ''}`); if (!ok) errors.push(n); };

async function run(offline) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'pt-update-'));
  // A proxy nobody answers: every request fails, as with no internet.
  const app = await _electron.launch({ executablePath: exe, args: [`--user-data-dir=${profile}`, ...(offline ? ['--proxy-server=127.0.0.1:9'] : [])] });
  const page = await app.firstWindow();
  const log = () => fs.readFileSync(path.join(profile, 'painttakeoff-updater.log'), 'utf8');
  const want = offline ? /update check failed/ : /update available|no update available/;
  for (let i = 0; i < 60 && !want.test(log()); i++) await page.waitForTimeout(250);
  await page.waitForTimeout(1000);
  const corner = async () => (await page.locator('.update-btn').allTextContents()).join();
  const first = await corner();
  let toast = '';
  if (offline) {
    await page.locator('.tb-version').first().click();
    await page.locator('.toast', { hasText: /couldn.t check/i }).waitFor({ timeout: 10000 }).catch(() => {});
    toast = (await page.locator('.toast').allTextContents()).join(' ');
  }
  const got = { ended: want.test(log()), first, toast, after: await corner() };
  await app.close();
  fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
  return got;
}
const [off, on] = await Promise.all([run(true), run(false)]);
check('no internet: the check failed, as meant', off.ended);
check('no internet: the corner is empty, not “Checking…”', off.first === '', off.first);
check('no internet: clicking the version says it couldn’t check', /couldn.t check/i.test(off.toast) && off.after === '', off.toast);
check('internet: says latest version or new update', on.ended && /Latest version|New update/.test(on.first), on.first);
console.log('errors:', errors.length ? errors : 'none');
process.exit(errors.length ? 1 : 0);
