/* The packaged app can reach the accounts server and check signatures
 * (both can differ from a browser: app:// address, content policy).
 * Sends nothing about anyone. Usage: node accounts-packaged.mjs APP.exe EMPTY_DIR */
import { _electron } from 'playwright-core';
import { AUTH_URL } from './auth-standin.mjs';
import { readFileSync } from 'node:fs';
const KEY = readFileSync(new URL('../app/src/auth/server.ts', import.meta.url), 'utf8').match(/AUTH_KEY = '([^']+)'/)[1];
const app = await _electron.launch({ executablePath: process.argv[2], args: [`--user-data-dir=${process.argv[3]}`] });
const page = await app.firstWindow();
await page.locator('.welcome, .dash-greeting').first().waitFor({ timeout: 20000 });
const r = await page.evaluate(async ([u, k]) => ({
  at: location.origin,
  subtle: !!crypto.subtle,
  settings: await fetch(`${u}/settings`, { headers: { apikey: k } }).then((x) => x.status, (e) => String(e)),
  badRenew: await fetch(`${u}/token?grant_type=refresh_token`, { method: 'POST', headers: { apikey: k, 'Content-Type': 'application/json' }, body: '{"refresh_token":"abcdefghijkl"}' }).then(async (x) => `${x.status} ${(await x.json()).error_code}`, (e) => String(e)),
  elsewhere: await fetch('https://example.com/').then(() => 'allowed', () => 'blocked'),
}), [AUTH_URL, KEY]);
await app.close();
console.log(r);
const ok = r.subtle && r.settings === 200 && r.badRenew === '400 refresh_token_not_found' && r.elsewhere === 'blocked';
console.log(ok ? 'ALL PASS' : 'FAILED');
process.exit(ok ? 0 : 1);
