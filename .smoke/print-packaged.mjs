/* The installed app's own PDF printing: margins on every page. Saves nothing.
 * Usage: node print-packaged.mjs APP.exe EMPTY_DIR */
import { _electron as electron } from 'playwright-core';
const { getDocument } = await import('../app/node_modules/pdfjs-dist/legacy/build/pdf.mjs');
const [exe, dir] = process.argv.slice(2);
const app = await electron.launch({ executablePath: exe, args: [`--user-data-dir=${dir}`] });
const page = await app.firstWindow();
await page.waitForSelector('.app');
await page.evaluate(() => { const d = document.createElement('div'); d.className = 'invoice-backdrop'; d.innerHTML = `<div class="invoice-modal"><div class="invoice-doc"><table>${Array.from({ length: 120 }, (_, i) => `<tr><td>Row ${i + 1}</td></tr>`).join('')}</table></div></div>`; document.querySelector('.app').append(d); });
// the same options as print-pdf in electron/main.cjs
const b64 = await app.evaluate(async ({ BrowserWindow }) => (await BrowserWindow.getAllWindows()[0].webContents.printToPDF({ pageSize: 'Letter', printBackground: true, margins: { marginType: 'none' } })).toString('base64'));
await app.close();
const doc = await getDocument({ data: new Uint8Array(Buffer.from(b64, 'base64')), verbosity: 0 }).promise;
let bad = 0, rows = 0;
for (let n = 1; n <= doc.numPages; n++) {
  const pg = await doc.getPage(n);
  const ys = (await pg.getTextContent()).items.filter((i) => i.str.trim()).map((i) => pg.view[3] - i.transform[5]);
  rows += ys.length;
  const top = Math.min(...ys), bottom = pg.view[3] - Math.max(...ys);
  if (top < 36 || bottom < 30) { bad++; console.log(`page ${n}: ${top.toFixed(0)} from the top, ${bottom.toFixed(0)} from the bottom`); }
}
const ok = doc.numPages > 1 && !bad && rows >= 120;
console.log(`${ok ? 'PASS' : 'FAIL'}  every printed page has margins (${doc.numPages} pages, ${rows} rows)`);
process.exit(ok ? 0 : 1);
