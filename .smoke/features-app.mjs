/* In-app checks for the research-round features (built app on :5199).
 * Seeds the friend set's page 5 with known measurements (same as quote.mjs). */
import { chromium } from 'playwright-core';
import { getDocument } from '../app/node_modules/pdfjs-dist/legacy/build/pdf.mjs';
import fs from 'node:fs';
import { chromePath } from './chrome.mjs';

const APP = 'http://localhost:5199/';
const PDF = 'C:/Users/Nicholas/Desktop/coding/paint-takeoff/friend-examples/2 Drawings - Architectural.pdf';
const SHOTS = process.argv.includes('--shots');

const errors = [];
const check = (name, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
  if (!ok) errors.push(`check failed: ${name}`);
};

const PPU = 37.79527559055118; // 1:75
const SQFT = 10.7639;
const doc = await getDocument({ data: new Uint8Array(fs.readFileSync(PDF)), verbosity: 0 }).promise;
const fp = doc.fingerprints[0];
await doc.destroy();
const seed = {
  [`pt:v1:scale:${fp}:5`]: { pointsPerMeter: PPU, verified: true, method: 'preset', axisCheckPassed: true, timestamp: 1 },
  [`pt:v1:measure:${fp}:5`]: [
    { id: 'w1', kind: 'length', purpose: 'wall', label: 'Wall 1', points: [{ x: 0, y: 0 }, { x: 378, y: 0 }], totalMeters: 378 / PPU, wallHeightM: 8 * 0.3048, createdAt: 1 },
    { id: 'c1', kind: 'ceiling', label: 'Ceiling 1', points: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }], areaM2: 10000 / (PPU * PPU), perimeterM: 400 / PPU, createdAt: 2 },
    { id: 't1', kind: 'length', purpose: 'trim', label: 'Trim 1', points: [{ x: 0, y: 0 }, { x: 61, y: 0 }], totalMeters: 61 / PPU, createdAt: 3 },
    { id: 'd1', kind: 'opening', label: 'D1', openType: 'door', point: { x: 50, y: 50 }, sfM2: 21 / SQFT, assignedTo: null, createdAt: 4 },
  ],
  'pt:v1:business': { name: 'Smith Painting Ltd.', address: '12 Main St, Halifax NS', phone: '902-555-0100', email: 'office@smith.example', taxNumber: '123456789 RT0001', province: 'NS' },
};

const browser = await chromium.launch({ executablePath: chromePath() });
const page = await browser.newPage({ viewport: { width: 1500, height: 950 } });
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
await page.goto(APP, { waitUntil: 'networkidle' });
await page.evaluate((seed) => {
  localStorage.clear();
  for (const [k, v] of Object.entries(seed)) localStorage.setItem(k, JSON.stringify(v));
}, seed);
await page.reload({ waitUntil: 'networkidle' });
await page.setInputFiles('input[type=file]', PDF);
await page.locator('.modal .np-input.big').fill('Harbour Office');
await page.locator('.modal input').nth(1).fill('Acme Property Mgmt');
await page.getByRole('button', { name: 'Create project' }).click();
await page.locator('.picker-modal').waitFor();
await page.locator('.picker-footer .go-button').click();
await page.waitForFunction(() => document.querySelector('.pdf-canvas')?.width > 400, null, { timeout: 60000 });
await page.fill('.page-input', '5');
await page.locator('.page-input').blur();
await page.waitForTimeout(800);

// ---------- invoice: your business, bill to, province taxes ----------
await page.getByRole('button', { name: 'Quote' }).click();
await page.locator('.quote-modal').waitFor();
await page.getByRole('button', { name: 'Create invoice' }).click();
await page.locator('.invoice-modal').waitFor();
const inv = (await page.locator('.invoice-doc').textContent()) ?? '';
check('invoice FROM is your business, not the client', inv.includes('Smith Painting Ltd.'));
check('invoice shows your GST/HST number', inv.includes('123456789 RT0001'));
check('invoice shows your address and contact', inv.includes('12 Main St, Halifax NS') && inv.includes('902-555-0100'));
check('client appears under Bill to', /Bill to\s*Acme Property Mgmt/.test(inv), inv.slice(inv.indexOf('Bill to'), inv.indexOf('Bill to') + 40));
check('Nova Scotia → HST 14%', /HST\s*14\s*%/.test(inv));
if (SHOTS) await page.screenshot({ path: '__feat-invoice.png' });
await page.getByRole('button', { name: 'Close' }).click();

// ---------- price book: markup ↔ margin linked ----------
await page.getByTitle('Your rates — labour, paint, markup').click();
await page.locator('.pricebook-modal').waitFor();
const markup = page.locator('.pb-field', { hasText: 'Markup on cost' }).locator('input');
const margin = page.locator('.pb-field', { hasText: 'profit margin' }).locator('input');
check('default 30% markup shows a 23.08% margin', (await margin.inputValue()) === '23.08', await margin.inputValue());
check('untouched rates are labelled as starter rates', await page.locator('.pb-starter').isVisible());
await margin.fill('30');
await margin.blur();
check('typing a 30% margin sets a 42.86% markup', (await markup.inputValue()) === '42.86', await markup.inputValue());
check('the starter label goes once a rate is your own', (await page.locator('.pb-starter').count()) === 0);
await page.getByRole('button', { name: 'Done' }).click();
await page.getByRole('button', { name: 'Quote' }).click();
await page.locator('.quote-modal').waitFor();
const profit = (await page.locator('.quote-profit').textContent()) ?? '';
check('quote shows the real profit margin (30.0%)', profit.includes('30.0% margin'), profit);
await page.getByRole('button', { name: 'Close' }).click();

// ---------- paint codes ----------
await page.getByRole('button', { name: /Measurements/ }).click();
await page.locator('.mp-codes-button').click(); // Add…
await page.locator('.paintcodes-modal').waitFor();
await page.getByRole('button', { name: '+ Add paint code' }).click();
await page.getByRole('button', { name: '+ Add paint code' }).click();
const rows = page.locator('.pc-table tbody tr');
check('two codes added as PT-1, PT-2', (await rows.nth(0).locator('.pc-code').inputValue()) === 'PT-1' && (await rows.nth(1).locator('.pc-code').inputValue()) === 'PT-2');
await rows.nth(0).getByLabel('Product').fill('Regal Select');
await rows.nth(0).getByLabel('Colour').fill('Chantilly Lace');
await rows.nth(1).getByLabel('Sheen').selectOption('Semi-gloss');
if (SHOTS) await page.locator('.paintcodes-modal').screenshot({ path: '__feat-codes-modal.png' });
await page.locator('.paintcodes-modal').getByRole('button', { name: 'Done' }).click();
await page.getByLabel('Paint code for Wall 1').selectOption({ label: 'PT-1' });
await page.getByLabel('Paint code for Trim 1').selectOption({ label: 'PT-2' });
// The right-click menu offers the same codes (Paint supplies them).
await page.locator('.measure-panel .mp-row').filter({ has: page.getByLabel('Paint code for Wall 1') }).click({ button: 'right' });
const mm = page.locator('.measure-menu');
await mm.waitFor();
check('right-click menu shows Paint code chips with PT-1 on', (await mm.locator('.mm-chips button.on', { hasText: 'PT-1' }).count()) === 1);
await mm.getByRole('button', { name: 'PT-2', exact: true }).click();
check('…picking PT-2 there retags the row', (await page.getByLabel('Paint code for Wall 1').locator('option:checked').textContent()) === 'PT-2');
await page.getByLabel('Paint code for Wall 1').selectOption({ label: 'PT-1' });
if (SHOTS) await page.locator('.measure-panel').screenshot({ path: '__feat-codes-panel.png' });
await page.getByRole('button', { name: 'Quote' }).click();
await page.locator('.quote-modal').waitFor();
await page.getByRole('tab', { name: 'Per paint code' }).click();
const qtext = (await page.locator('.quote-modal').textContent()) ?? '';
check('quote per paint code lists PT-1 with its product and colour', qtext.includes('PT-1 · Regal Select · Chantilly Lace · Eggshell'));
check('…PT-2 with its sheen, and No paint code for the ceiling', qtext.includes('PT-2 · Semi-gloss') && qtext.includes('No paint code'));
await page.getByRole('tab', { name: 'Whole project' }).click();
await page.getByRole('button', { name: 'Close' }).click();
const codesSaved = await page.evaluate(() => Object.keys(localStorage).some((k) => k.startsWith('pt:v1:paintcodes:') && localStorage.getItem(k).includes('Regal Select')));
check('codes saved with the project', codesSaved);

// ---------- doors & frames ----------
await page.getByRole('button', { name: 'Quote' }).click();
await page.locator('.quote-modal').waitFor();
const before = (await page.locator('.quote-modal').textContent()) ?? '';
check('no door line until switched on', !before.includes('Doors & frames1 door'));
await page.locator('.quote-opt-check', { hasText: 'Doors & frames' }).locator('input').check();
const row = page.locator('.quote-cat', { hasText: 'Doors & frames' });
await row.waitFor();
const rowText = (await row.textContent()) ?? '';
check('switching on adds the seeded door: 1 door, $115 cost', rowText.includes('1 door') && rowText.includes('$115.00'), rowText);
await page.getByRole('button', { name: 'Create invoice' }).click();
await page.locator('.invoice-modal').waitFor();
check('the saved invoice says the quote changed', await page.locator('.invoice-stale').isVisible());
await page.locator('.invoice-stale').getByRole('button', { name: 'Update from quote' }).click();
const invText = (await page.locator('.invoice-doc').textContent()) ?? '';
check('after updating, the invoice carries a doors & frames line', invText.includes('Doors & frames'));
await page.locator('.invoice-modal').getByRole('button', { name: 'Close', exact: true }).click();
await page.locator('.invoice-modal').waitFor({ state: 'detached' });

// ---------- paint order ----------
await page.getByRole('button', { name: 'Quote' }).click();
await page.locator('.quote-modal').waitFor();
await page.locator('.quote-order-toggle').click();
const orderText = (await page.locator('.quote-order-table').textContent()) ?? '';
check('paint order lists PT-1 Regal Select · Chantilly Lace · Eggshell for walls', orderText.includes('PT-1Regal Select · Chantilly Lace · Eggshellwalls'), orderText.slice(0, 120));
check('…and the untagged ceiling separately', orderText.includes('Ceilings (no paint code)'));
check('trim (PT-2) needs no gallons, so no PT-2 line', !orderText.includes('PT-2'));
if (SHOTS) await page.locator('.quote-order').screenshot({ path: '__feat-order.png' });
await page.getByRole('button', { name: 'Close' }).click();

// ---------- client proposal ----------
await page.getByRole('button', { name: 'Quote' }).click();
await page.locator('.quote-modal').waitFor();
const quotePrice = ((await page.locator('.quote-price').textContent()) ?? '').match(/\$[\d,]+\.\d\d/)?.[0];
await page.getByRole('button', { name: 'Client proposal' }).click();
await page.locator('.proposal-doc').waitFor();
const prop = (await page.locator('.proposal-doc').textContent()) ?? '';
check('proposal: from your business, prepared for the client', prop.includes('Smith Painting Ltd.') && prop.includes('Acme Property Mgmt') && prop.includes('Harbour Office'));
check('proposal scope lists PT-1 walls by paint code', /PT-1 · Regal Select · Chantilly Lace · Eggshell: walls \d/.test(prop), prop.slice(prop.indexOf('included'), prop.indexOf('included') + 160));
check('proposal scope includes the doors and frames line', prop.includes('Doors and frames: 1 door (both sides) and frame'));
check('proposal has the default exclusions', prop.includes('Prefinished or factory-finished doors'));
check('proposal total matches the quote price, plus NS HST', !!quotePrice && prop.includes(quotePrice) && prop.includes('plus HST (14%)'), quotePrice);
check('proposal shows prices for changes', prop.includes('Door (both sides) and frame') && prop.includes('per hour'));
await page.getByRole('button', { name: '+ Add an option' }).click();
await page.getByLabel('Option amount').fill('450');
check('an added option shows as an add, outside the total', ((await page.locator('.prop-table').first().textContent()) ?? '').includes('Add'));
if (SHOTS) await page.locator('.proposal-doc').screenshot({ path: '__feat-proposal.png' });
await page.locator('.proposal-modal').getByRole('button', { name: 'Close', exact: true }).click();
const saved = await page.evaluate(() => Object.keys(localStorage).some((k) => k.startsWith('pt:v1:proposal:') && localStorage.getItem(k).includes('450')));
check('proposal edits are saved with the project', saved);

console.log('errors:', errors.length ? errors : 'none');
await browser.close();
process.exit(errors.length ? 1 : 0);
