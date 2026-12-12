/* Printed documents (invoice + client proposal) through the print stylesheet:
 * the PDF has the document's text, no editing controls, and a long
 * proposal flows onto a second page instead of being clipped.
 * Built app on :5199.  node print-docs.mjs */
import { chromium } from 'playwright-core';
import { chromePath } from './chrome.mjs';
import { getDocument } from '../app/node_modules/pdfjs-dist/legacy/build/pdf.mjs';

const PDF = 'C:/Users/Nicholas/Desktop/coding/paint-takeoff/friend-examples/2 Drawings - Architectural.pdf';
const errors = [];
const check = (n, ok, d = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? `  (${d})` : ''}`); if (!ok) errors.push(n); };

const browser = await chromium.launch({ executablePath: chromePath() });
const page = await browser.newPage({ viewport: { width: 1300, height: 900 } });
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
await page.goto('http://localhost:5199/', { waitUntil: 'networkidle' });
await page.evaluate(() => {
  localStorage.clear();
  localStorage.setItem('pt:v1:business', JSON.stringify({ name: 'Smith Painting Ltd.', address: '12 Main St', phone: '', email: '', taxNumber: '', province: 'ON' }));
});
await page.reload({ waitUntil: 'networkidle' });
await page.setInputFiles('input[type=file]', PDF);
await page.locator('.modal .np-input.big').fill('Print Test');
await page.getByRole('button', { name: 'Create project' }).click();
await page.locator('.picker-modal').waitFor();
await page.locator('.picker-footer .go-button').click();
await page.waitForFunction(() => document.querySelector('.pdf-canvas')?.width > 400, null, { timeout: 60000 });

/** Print the page as the app would and return [pageCount, text]. */
async function printText() {
  await page.emulateMedia({ media: 'print' });
  const pdf = await page.pdf({ format: 'Letter', printBackground: true, margin: { top: 0, bottom: 0, left: 0, right: 0 } });
  await page.emulateMedia({ media: 'screen' });
  const doc = await getDocument({ data: new Uint8Array(pdf), verbosity: 0 }).promise;
  let text = '';
  for (let p = 1; p <= doc.numPages; p++) text += ' ' + (await (await doc.getPage(p)).getTextContent()).items.map((i) => i.str).join(' ');
  const n = doc.numPages;
  await doc.destroy();
  return [n, text.replace(/\s+/g, ' ')];
}

// ---- invoice ----
await page.getByRole('button', { name: 'Quote' }).click();
await page.locator('.quote-modal').waitFor();
await page.getByRole('button', { name: 'Create invoice' }).click();
await page.locator('.invoice-doc').waitFor();
// No wait for the fade-in: the print stylesheet must not depend on it.
let [n, text] = await printText();
check('invoice PDF has the document (business, invoice number)', text.includes('Smith Painting Ltd.') && text.includes('INV-'), text.slice(0, 80));
check('invoice PDF has no editing controls', !text.includes('+ Add') && !text.includes('your logo'));
check('invoice is one page', n === 1, `${n}`);
await page.locator('.invoice-modal').getByRole('button', { name: 'Close', exact: true }).click();

// ---- long proposal ----
await page.getByRole('button', { name: 'Quote' }).click();
await page.getByRole('button', { name: 'Client proposal' }).click();
await page.locator('.proposal-doc').waitFor();
for (let i = 0; i < 25; i++) await page.getByRole('button', { name: '+ Add a line' }).click();
[n, text] = await printText();
check('long proposal flows onto a second page', n >= 2, `${n} pages`);
check('…with the terms and the signature block printed', text.includes('valid for 30 days') && text.includes('Accepted by'));
check('proposal PDF has no editing controls', !text.includes('+ Add') && !text.includes('Show prices for changes'));

await browser.close();
console.log('errors:', errors.length ? errors : 'none');
process.exit(errors.length ? 1 : 0);
