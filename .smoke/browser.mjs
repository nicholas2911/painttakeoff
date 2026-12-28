/* playwright-core's chromium for tests that check the maths: every page starts
 * as someone who has already accepted all the starting prices, so totals show.
 * Tests of the empty prices themselves (own-prices-*.mjs) import
 * playwright-core directly. A test's own localStorage.clear() + reload is
 * covered too: the rows are put back on every load when they're missing. */
import { chromium as real } from 'playwright-core';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';

const rows = JSON.parse(fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'accepted-prices.json'), 'utf8'));
/** Runs in the page before the app does. */
const seed = (all) => {
  try {
    for (const [k, v] of Object.entries(all)) if (localStorage.getItem(k) === null) localStorage.setItem(k, v);
  } catch { /* a page without storage */ }
};
export const acceptPrices = (target) => target.addInitScript(seed, rows);

export const chromium = {
  ...real,
  executablePath: () => real.executablePath(),
  connectOverCDP: (...a) => real.connectOverCDP(...a),
  launchPersistentContext: async (...a) => {
    const c = await real.launchPersistentContext(...a);
    await acceptPrices(c);
    return c;
  },
  launch: async (...a) => {
    const b = await real.launch(...a);
    const newPage = b.newPage.bind(b);
    const newContext = b.newContext.bind(b);
    b.newPage = async (...x) => { const p = await newPage(...x); await acceptPrices(p); return p; };
    b.newContext = async (...x) => { const c = await newContext(...x); await acceptPrices(c); return c; };
    return b;
  },
};
