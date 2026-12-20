/* Old projects still open, and price exactly the same.
 *
 * Seeds a browser with data saved the way older versions saved it (shapes
 * taken from the git tags: v0.5 had no project list; v0.7 added projects;
 * v0.8.8 added paint codes, counts, quote settings, add-ons, proposal and
 * work-order notes; v0.9 added both sides, outside work, sundries/overhead and
 * Good/Better/Best). Each one is opened in today's app and must:
 *   - open with no errors and keep every measurement,
 *   - show the totals bar and a quote,
 *   - match the totals and quote price recorded in old-projects.golden.json.
 * The golden file is the safety net for the Tool Box rebuild: moving Paint
 * into its own tool must not change one number.
 *
 *   node old-projects-app.mjs            check against the golden file
 *   node old-projects-app.mjs --update   (re)record the golden file
 */
import { chromium } from 'playwright-core';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { getDocument } from '../app/node_modules/pdfjs-dist/legacy/build/pdf.mjs';
import { openPdf, reopenProject } from './helpers.mjs';

const EXE = (await import('./chrome.mjs')).chromePath();
const PDF = 'C:/Users/Nicholas/Desktop/coding/paint-takeoff/sample-plans/residential-permit-chicago-townhouse.pdf';
const GOLDEN = new URL('./old-projects.golden.json', import.meta.url);
const UPDATE = process.argv.includes('--update');

const errors = [];
const check = (n, ok, d = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? `  (${d})` : ''}`); if (!ok) errors.push(n); };

const doc = await getDocument({ url: PDF, useSystemFonts: true }).promise;
const FP = doc.fingerprints[0];
const NUM_PAGES = doc.numPages;
await doc.destroy();
const PDF_B64 = readFileSync(PDF).toString('base64');

// ---------- geometry: page 1 at 1:75 (PDF points) ----------
const PPM = (72 / 0.0254) / 75; // points per metre at 1:75
const O = { x: 150, y: 150 };
const P = (mx, my) => ({ x: O.x + mx * PPM, y: O.y + my * PPM });
const T0 = 1_700_000_000_000;
const SQFT = 0.09290304;

const scale = { pointsPerMeter: PPM, verified: true, method: 'preset', axisCheckPassed: true, timestamp: T0 };

/** The v0.5 measurement set: walls (with and without a purpose and height),
 *  trim, a drawn ceiling, a Quick Area room, a door on a wall, a page window. */
function v05Items() {
  return [
    { id: 'w1', kind: 'length', purpose: 'wall', label: 'Wall 1', points: [P(0, 0), P(10, 0), P(10, 6)], totalMeters: 16, wallHeightM: 2.7, createdAt: T0 + 1 },
    { id: 'w2', kind: 'length', label: 'Wall 2', points: [P(0, 0), P(0, 6)], totalMeters: 6, createdAt: T0 + 2 },
    { id: 't1', kind: 'length', purpose: 'trim', label: 'Trim 1', points: [P(0, 6), P(10, 6)], totalMeters: 10, createdAt: T0 + 3 },
    { id: 'c1', kind: 'ceiling', label: 'Ceiling 1', points: [P(0, 0), P(10, 0), P(10, 6), P(0, 6)], areaM2: 60, perimeterM: 32, createdAt: T0 + 4 },
    { id: 'r1', kind: 'area', label: 'Room 1', floorAreaM2: 24, perimeterM: 20, wallHeightM: 2.6, wallAreaM2: 52, cutouts: [], createdAt: T0 + 5 },
    { id: 'd1', kind: 'opening', label: 'D1', openType: 'door', point: P(5, 0), sfM2: 21 * SQFT, assignedTo: 'w1', createdAt: T0 + 6 },
    { id: 'o1', kind: 'opening', label: 'W1', openType: 'window', point: P(0, 3), sfM2: 15 * SQFT, assignedTo: null, createdAt: T0 + 7 },
  ];
}

/** v0.5's price book: the old shape, with the owner's own edits. */
const PB_V05 = {
  labourRate: 60,
  production: { cutRoll: 200, rollOnly: 350, spray: 900, textured: 110 },
  wallMethod: 'cutRoll', secondCoatFactor: 0.7, prepShare: 0.3,
  coverage: { smooth: 375, textured: 275, primer: 325 }, coverageChoice: 'smooth',
  paintPrice: { contractor: 34, mid: 60, premium: 100 }, paintGrade: 'mid',
  coats: 2, wasteRolled: 0.1, wasteSprayed: 0.2,
  heavyPrep: false, heavyPrepAdder: 1.5, highCeiling: false, highCeilingAdder: 0.3,
  trimRate: 2.75, margin: 0.35,
};

const base = {
  'pt:v1:units': 'imperial',
  'pt:v1:default-height-m': String(8 * 0.3048),
  'pt:v1:pricebook': JSON.stringify(PB_V05),
  [`pt:v1:scale:${FP}:1`]: JSON.stringify(scale),
  [`pt:v1:pagesettings:${FP}:1`]: JSON.stringify({ deduct: true }),
};
const project = (id, name) => ({ id, name, company: 'Old Co', notes: '', fingerprint: FP, pages: [0], numPages: NUM_PAGES, createdAt: T0, modifiedAt: T0 });

const SCENARIOS = [
  {
    name: 'v0.5 (no project list yet)',
    projectId: null,
    storage: { ...base, [`pt:v1:measure:${FP}:1`]: JSON.stringify(v05Items()) },
  },
  {
    name: 'v0.7 (projects)',
    projectId: 'p07',
    storage: {
      ...base,
      'pt:v1:projects': JSON.stringify([project('p07', 'Old 0.7 job')]),
      [`pt:v1:measure:${FP}:1`]: JSON.stringify(v05Items()),
    },
  },
  {
    name: 'v0.8.8 (codes, counts, quote settings, add-ons, proposal)',
    projectId: 'p088',
    storage: (() => {
      const items = v05Items();
      items[0].paintCode = 'pc1';
      items[4].paintCode = 'pc2';
      items.push({ id: 'n1', kind: 'count', label: 'Doors', points: [P(1, 1), P(2, 1), P(3, 1)], countAs: 'door', createdAt: T0 + 8 });
      return {
        ...base,
        'pt:v1:projects': JSON.stringify([project('p088', 'Old 0.8.8 job')]),
        [`pt:v1:measure:${FP}:1`]: JSON.stringify(items),
        [`pt:v1:pageprops:${FP}`]: JSON.stringify({ 1: { label: 'Main floor' } }),
        'pt:v1:paintcodes:p088': JSON.stringify([
          { id: 'pc1', code: 'PT-1', product: 'Regal Select', colour: 'Chantilly Lace', sheen: 'Eggshell' },
          { id: 'pc2', code: 'PT-2', product: 'Ultra Spec', colour: 'Hale Navy', sheen: 'Matte' },
        ]),
        'pt:v1:quoteoverrides:p088': JSON.stringify({ coats: 3 }),
        'pt:v1:addons:p088': JSON.stringify([
          { id: 'a1', label: 'Caulking', source: 'flat', qty: 250 },
          { id: 'a2', label: 'Extra labour', source: 'labourHours', qty: 6 },
        ]),
        'pt:v1:proposal:p088': JSON.stringify({ intro: 'Thanks for the chance to quote.', extraInclusions: ['Move furniture'], exclusions: ['Exterior'], alternates: [{ id: 'alt1', text: 'Accent wall', amount: 180 }], terms: 'Net 30', showUnitPrices: true }),
        'pt:v1:workorder-notes:p088': 'Back door is locked; key with the super.',
      };
    })(),
  },
  {
    name: 'v0.9 (both sides, outside work, sundries, options)',
    projectId: 'p090',
    storage: (() => {
      const items = v05Items();
      items[1].sides = 2;
      items.push({ id: 's1', kind: 'length', purpose: 'siding', label: 'Siding 1', points: [P(0, 8), P(12, 8)], totalMeters: 12, wallHeightM: 5, createdAt: T0 + 9 });
      items.push({ id: 'f1', kind: 'length', purpose: 'fascia', label: 'Fascia 1', points: [P(0, 9), P(12, 9)], totalMeters: 12, createdAt: T0 + 10 });
      items.push({ id: 'k1', kind: 'ceiling', purpose: 'deck', label: 'Deck 1', points: [P(12, 0), P(16, 0), P(16, 3), P(12, 3)], areaM2: 12, perimeterM: 14, createdAt: T0 + 11 });
      items.push({ id: 'o2', kind: 'opening', label: 'W2', openType: 'window', point: P(6, 8), sfM2: 15 * SQFT, assignedTo: 's1', createdAt: T0 + 12 });
      return {
        ...base,
        'pt:v1:pricebook': JSON.stringify({ ...PB_V05, sundriesPct: 0.05, overheadPct: 0.1, sidingRate: 1.8 }),
        'pt:v1:projects': JSON.stringify([project('p090', 'Old 0.9 job')]),
        [`pt:v1:measure:${FP}:1`]: JSON.stringify(items),
        'pt:v1:quoteextras:p090': JSON.stringify({
          optionsOn: true,
          options: [
            { id: 'good', name: 'Good', paintGrade: 'contractor', coats: 1, note: 'One coat' },
            { id: 'better', name: 'Better', paintGrade: 'mid', coats: 2, note: 'Two coats' },
            { id: 'best', name: 'Best', paintGrade: 'premium', coats: 2, note: 'Premium paint' },
          ],
        }),
      };
    })(),
  },
];

// ---------- run ----------
const golden = existsSync(GOLDEN) ? JSON.parse(readFileSync(GOLDEN, 'utf8')) : {};
const results = {};
const browser = await chromium.launch({ executablePath: EXE });

for (const sc of SCENARIOS) {
  console.log(`\n== ${sc.name}`);
  const ctx = await browser.newContext({ viewport: { width: 1500, height: 950 } });
  const page = await ctx.newPage();
  const errs = [];
  page.on('console', (m) => { if (m.type() === 'error') errs.push(`console: ${m.text()}`); });
  page.on('pageerror', (e) => errs.push(`pageerror: ${e.message}`));
  page.on('dialog', (d) => d.accept());
  await page.goto('http://localhost:5199/', { waitUntil: 'networkidle' });
  await page.evaluate(async ({ storage, projectId, b64 }) => {
    localStorage.clear();
    for (const [k, v] of Object.entries(storage)) localStorage.setItem(k, v);
    if (projectId) {
      const bin = atob(b64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      await new Promise((res, rej) => {
        const req = indexedDB.open('painttakeoff', 1);
        req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains('pdfs')) req.result.createObjectStore('pdfs'); };
        req.onsuccess = () => {
          const tx = req.result.transaction('pdfs', 'readwrite');
          tx.objectStore('pdfs').put(bytes.buffer, projectId);
          tx.oncomplete = () => { req.result.close(); res(); };
          tx.onerror = () => rej(tx.error);
        };
        req.onerror = () => rej(req.error);
      });
    }
  }, { storage: sc.storage, projectId: sc.projectId, b64: PDF_B64 });
  await page.reload({ waitUntil: 'networkidle' });

  const measureKey = `pt:v1:measure:${FP}:1`;
  const before = JSON.parse(sc.storage[measureKey]);
  if (sc.projectId) await reopenProject(page);
  else await openPdf(page, PDF);
  // land on page 1
  await page.fill('.page-input', '1');
  await page.locator('.page-input').blur();
  await page.waitForTimeout(1200);

  const after = await page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? '[]'), measureKey);
  check('every measurement kept', after.length === before.length && before.every((m) => after.some((a) => a.id === m.id)), `${after.length}/${before.length}`);
  check('old fields left as they were', before.every((m) => {
    const a = after.find((x) => x.id === m.id);
    return a && Object.entries(m).every(([k, v]) => JSON.stringify(a[k]) === JSON.stringify(v));
  }));

  // Paint codes saved the old way (m.paintCode) still show on their rows
  // (v0.9.1 moved them to m.tools.paint on load).
  const coded = before.filter((m) => m.paintCode).length;
  if (coded) {
    if (!(await page.locator('.measure-panel').isVisible().catch(() => false))) {
      await page.keyboard.press('p');
      await page.waitForTimeout(300);
    }
    const shown = await page.locator('.measure-panel select.mp-code.set').count();
    check('old paint codes still show on their rows', shown === coded, `${shown}/${coded}`);
  }

  const bar = ((await page.locator('.statusbar .totals-bar').textContent()) ?? '').replace(/\s+/g, ' ').trim();
  check('totals bar shows the job', /walls [\d,]+ sq ft/.test(bar), bar);

  await page.locator('.totals-bar .tb-price').click();
  await page.waitForSelector('.quote-total strong', { timeout: 15000 });
  const quoteTotal = ((await page.locator('.quote-total strong').first().textContent()) ?? '').trim();
  const ledger = ((await page.locator('.quote-total').first().textContent()) ?? '').replace(/\s+/g, ' ').trim();
  check('quote has a price', /\$[\d,]+/.test(quoteTotal) && quoteTotal !== '$0', quoteTotal);
  const money = (t) => parseFloat(String(t ?? '').replace(/[$,]/g, ''));
  const barPrice = (bar.match(/\$[\d,.]+/g) ?? []).pop();
  check('totals bar price = quote total (to the dollar)', Math.abs(money(barPrice) - money(quoteTotal)) < 1, `${barPrice} vs ${quoteTotal}`);

  results[sc.name] = { bar, quoteTotal, ledger };
  if (!UPDATE) {
    const g = golden[sc.name];
    if (!g) check('golden recorded', false, 'run with --update first');
    else {
      check('totals bar matches golden', g.bar === bar, g.bar === bar ? '' : `was "${g.bar}"`);
      check('quote total matches golden', g.quoteTotal === quoteTotal, `${quoteTotal}${g.quoteTotal === quoteTotal ? '' : ` was ${g.quoteTotal}`}`);
      check('quote ledger matches golden', g.ledger === ledger, g.ledger === ledger ? '' : `was "${g.ledger}"`);
    }
  }
  console.log(`  bar:   ${bar}\n  quote: ${quoteTotal}`);

  // Deleting the project leaves nothing of it behind (every tool's rows).
  const pid = await page.evaluate(() => JSON.parse(localStorage.getItem('pt:v1:projects') ?? '[]')[0]?.id);
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForSelector('.dash-card', { timeout: 15000 });
  await page.locator('.dash-card').first().click();
  await page.getByRole('button', { name: 'Delete project' }).first().click();
  await page.locator('.modal').getByRole('button', { name: 'Delete project' }).click();
  await page.waitForTimeout(600);
  const left = await page.evaluate(({ pid, fp }) => {
    const out = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k !== 'pt:v1:projects' && k.split(':').some((p) => p === pid || p === fp)) out.push(k);
    }
    return out;
  }, { pid, fp: FP });
  check('deleting the project removes all its rows', pid && left.length === 0, left.join(', '));

  check('no page errors', errs.length === 0, errs.slice(0, 3).join(' | '));
  await ctx.close();
}
await browser.close();

if (UPDATE) {
  writeFileSync(GOLDEN, JSON.stringify(results, null, 2) + '\n');
  console.log(`\nrecorded ${Object.keys(results).length} projects in old-projects.golden.json`);
}
console.log(`\nerrors: ${errors.length ? errors.join('; ') : 'none'}`);
process.exit(errors.length ? 1 : 0);
