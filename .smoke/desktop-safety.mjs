/* The desktop app itself, on a throwaway profile: a save survives the app
 * being killed, and a crashed page opens again.
 *   node desktop-safety.mjs            (needs the preview server on 5199)
 *   node desktop-safety.mjs APP.exe    (a packaged app, no server needed) */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { _electron } from 'playwright-core';

const APP = path.resolve(import.meta.dirname, '..', 'app');
const packaged = process.argv[2];
const exe = packaged ?? createRequire(path.join(APP, 'package.json'))('electron');
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'pt-profile-'));
const errors = [];
const check = (n, ok, d = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? `  (${d})` : ''}`); if (!ok) errors.push(n); };
const open = async () => {
  const app = await _electron.launch({ executablePath: exe, args: [...(packaged ? [] : [APP]), `--user-data-dir=${profile}`], env: packaged ? process.env : { ...process.env, VITE_DEV_SERVER_URL: 'http://localhost:5199/' } });
  const page = await app.firstWindow();
  await page.waitForLoadState('networkidle');
  return { app, page };
};
const kill = (app) => { try { execFileSync('taskkill', ['/PID', String(app.process().pid), '/T', '/F'], { stdio: 'ignore' }); } catch { /* gone */ } };

let { app, page } = await open();
check('runs on the throwaway profile', (await app.evaluate(({ app }) => app.getPath('userData'))).startsWith(profile));
// Many saves first: Chromium then waits longer and longer to write them.
await page.evaluate(async () => { for (let i = 0; i < 40; i++) { localStorage.setItem('pt:v1:measure:test:1', JSON.stringify({ i, pad: 'x'.repeat(200000) })); await new Promise((r) => setTimeout(r, 50)); } localStorage.setItem('pt:v1:measure:test:2', '["last"]'); });
await page.waitForTimeout(1800);
kill(app);
await new Promise((r) => setTimeout(r, 800));
({ app, page } = await open());
const got = await page.evaluate(() => [JSON.parse(localStorage.getItem('pt:v1:measure:test:1') ?? '{}').i, localStorage.getItem('pt:v1:measure:test:2')]);
check('saves made 2 seconds before the app was killed are there', got[0] === 39 && got[1] === '["last"]', JSON.stringify(got));

await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.forcefullyCrashRenderer());
await new Promise((r) => setTimeout(r, 2500));
const back = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.executeJavaScript('document.getElementById("root").childElementCount'));
check('a crashed page opens again', back > 0, `${back}`);
kill(app);
await new Promise((r) => setTimeout(r, 500));
fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
console.log('errors:', errors.length ? errors : 'none');
process.exit(errors.length ? 1 : 0);
