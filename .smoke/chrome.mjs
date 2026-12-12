/* Path to the newest installed Playwright headless Chromium. Playwright
 * updates replace the versioned folder (…-1228 → …-1255), which broke every
 * test that hardcoded it. Override with PT_CHROME if needed. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export function chromePath() {
  if (process.env.PT_CHROME) return process.env.PT_CHROME;
  const root = path.join(process.env.LOCALAPPDATA ?? path.join(os.homedir(), 'AppData/Local'), 'ms-playwright');
  const builds = fs
    .readdirSync(root)
    .filter((d) => /^chromium_headless_shell-\d+$/.test(d))
    .sort((a, b) => parseInt(b.split('-')[1], 10) - parseInt(a.split('-')[1], 10));
  for (const b of builds) {
    for (const sub of ['chrome-headless-shell-win64/chrome-headless-shell.exe', 'chrome-win/headless_shell.exe', 'chrome-win/chrome.exe']) {
      const exe = path.join(root, b, sub);
      if (fs.existsSync(exe)) return exe;
    }
  }
  throw new Error(`No Playwright headless Chromium under ${root} — run: npx playwright install chromium-headless-shell`);
}
