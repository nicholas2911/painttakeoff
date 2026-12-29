/* The client's copy of a trade's estimate, printed: the prices and nothing
 * of ours. Used by every trade's own test, with its estimate open. */
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { getDocument } from '../app/node_modules/pdfjs-dist/legacy/build/pdf.mjs';

/** Print the page as the app would: [pages, text]. */
export async function printText(page) {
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

const XLSX = createRequire(import.meta.url)('../app/node_modules/xlsx');

/** The workbook a button downloads: sheet name -> rows. */
export async function workbookFrom(page, button) {
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 10000 }), button.click()]);
  const wb = XLSX.read(fs.readFileSync(await dl.path()));
  return { file: dl.suggestedFilename(), sheets: Object.fromEntries(wb.SheetNames.map((n) => [n, XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1 })])) };
}

const cents = (s) => Math.round(Number(s.replace(/[$,]/g, '')) * 100);
const amounts = (s) => (s.match(/\$[\d,]+\.\d\d\b/g) ?? []).map(cents);

export async function checkClientCopy({ page, est, trade, id, check }) {
  const price = cents(await page.locator(`[data-testid=${id}-price]`).textContent());
  const scopes = await est.locator('table[aria-label="Price by scope"] tbody tr').evaluateAll((rows) => rows.map((r) => [...r.cells].map((c) => c.textContent)));
  const secret = await est.locator('table[aria-label="Price by scope"] tfoot tr').evaluateAll((rows) => rows.slice(0, 2).map((r) => r.lastElementChild.textContent));
  const [, mine] = await printText(page);
  check('your copy says on paper that it isn’t for the client', /My copy: shows my costs and markup/.test(mine) && /Markup/.test(mine));

  if (process.env.COPY_SHOTS) { await est.evaluate((d) => { d.scrollTop = 0; d.querySelector('.invoice-doc').scrollTop = 0; }); await page.waitForTimeout(300); await page.screenshot({ path: `${process.env.COPY_SHOTS}/${id}-mine.png` }); }
  await est.getByRole('button', { name: 'Client copy…' }).click();
  const copy = page.locator(`[aria-label="${trade} client copy"]`);
  await copy.waitFor({ timeout: 3000 });
  if (process.env.COPY_SHOTS) { await page.waitForTimeout(400); await page.screenshot({ path: `${process.env.COPY_SHOTS}/${id}-client.png` }); }
  const [, text] = await printText(page);
  check('the client copy has no cost, markup, labour, hours or supplier list', !/markup|labour|\bcosts?\b(?! costs)|\bhr\b|hours|material|per hour|my copy|\bEach\b/i.test(text.replace(/other costs/gi, '')), text.match(/.{30}(markup|labour|\bcosts?\b|\bhr\b|hours|material|my copy).{20}/i)?.[0]);
  check('…every scope with its price', scopes.length > 0 && scopes.every((s) => text.includes(s[0].replace(/\s+/g, ' ')) && text.includes(s[4])), `${scopes.length} scopes`);
  const lines = await copy.locator('table[aria-label="The work"] tbody tr').evaluateAll((rows) => rows.map((r) => r.lastElementChild.textContent));
  const sum = lines.reduce((t, x) => t + cents(x), 0);
  check('…its lines add up to the estimate’s price', sum === price, `${sum / 100} vs ${price / 100}`);
  const total = cents(await copy.locator(`[data-testid=${id}-client-total]`).textContent());
  const tax = Math.round(price * 0.13);
  check('…and the total adds Ontario’s 13%', Math.abs(total - price - tax) <= 1, `${price / 100} → ${total / 100}`);
  const allowed = new Set([...lines.map(cents), price, total, total - price]);
  check('…with no other amount on it', amounts(text).every((a) => allowed.has(a)), amounts(text).filter((a) => !allowed.has(a)).join(', '));
  if (cents(secret[1]) > 0) check('…and no markup amount', !text.includes(secret[1]) || allowed.has(cents(secret[1])), secret[1]);

  await copy.getByLabel('Show each price').uncheck();
  await copy.getByLabel('Add sales tax').uncheck();
  const [, plain] = await printText(page);
  check('both ticks off: one price, before tax', amounts(plain).length === 1 && amounts(plain)[0] === price && /Total \(before tax\)/.test(plain), amounts(plain).join(', '));
  check('no buttons or ticks on paper', !/Show each price|Add sales tax|The job is in|Add your logo|Add your business name|Only you see this|Back to my copy/.test(plain));

  await copy.getByLabel('Show each price').check();
  await copy.getByLabel(/Make it a full proposal/).check();
  await copy.getByRole('button', { name: '+ Add an option' }).click();
  await copy.getByLabel('Option amount').fill('450');
  await copy.getByLabel('Option amount').blur();
  await copy.getByLabel('Terms', { exact: true }).fill('Pay on completion, thanks.');
  await copy.getByLabel('Terms', { exact: true }).blur();
  if (process.env.COPY_SHOTS) { await page.waitForTimeout(300); await page.screenshot({ path: `${process.env.COPY_SHOTS}/${id}-proposal.png` }); }
  const [, full] = await printText(page);
  check('ticked as a proposal: a letter, what’s not included, options, terms, a place to sign', ['P R O P O S A L', 'Add $', 'Thank you for the opportunity', 'Work not listed above', 'Option: describe it here', 'Pay on completion, thanks.', 'Accepted by (client)'].every((s) => full.toLowerCase().includes(s.toLowerCase())), full.slice(0, 260) + ' … ' + full.slice(-420));
  check('…still with no cost, markup or buttons', !/markup|\+ Add|my copy|material|Make it a full/i.test(full.replace('labour and materials', '')), full.match(/.{20}(markup|\+ Add|my copy|material|Make it a full).{10}/i)?.[0]);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  await est.getByRole('button', { name: 'Client copy…' }).click();
  check('…and it’s kept for next time', (await copy.getByLabel(/Make it a full proposal/).isChecked()) && !(await copy.getByLabel('Add sales tax').isChecked()) && /Pay on completion/.test(await copy.textContent()));
  await copy.getByLabel(/Make it a full proposal/).uncheck();

  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  check('Esc goes back to your copy', (await copy.count()) === 0 && (await est.isVisible()));

  // ---- the crew's sheet ----
  const hours = await est.locator('table[aria-label="Labour"] tbody tr').evaluateAll((rows) => rows.reduce((t, r) => t + Number(r.cells[3].textContent), 0));
  const first = (t) => t.evaluateAll((rows) => rows.map((r) => r.cells[0].textContent));
  const items = await first(est.locator('table[aria-label="Material list"] tbody tr'));
  await est.getByRole('button', { name: 'Crew sheet…' }).click();
  const crew = page.locator(`[aria-label="${trade} crew sheet"]`);
  await crew.waitFor({ timeout: 3000 });
  await crew.getByLabel('Notes for the crew').fill('Park at the back.');
  await crew.getByLabel('Notes for the crew').blur();
  if (process.env.COPY_SHOTS) { await page.waitForTimeout(300); await page.screenshot({ path: `${process.env.COPY_SHOTS}/${id}-crew.png` }); }
  const [, sheet] = await printText(page);
  check('the crew sheet has no money on it', !/\$|\bcosts?:|markup/i.test(sheet) && /Park at the back/.test(sheet), sheet.match(/.{20}\$.{10}/)?.[0]);
  const planned = Number((await crew.locator('table[aria-label="What to do"] tfoot td').last().textContent()) ?? 'NaN');
  const bring = await crew.locator('table[aria-label="What to bring"] tbody tr').evaluateAll((rows) => rows.map((r) => [r.cells[0].textContent.replace(/^☐ /, ''), r.cells[1].textContent]));
  const left = items.filter((x) => !bring.some((r) => r.includes(x)));
  // Costs, not things: they have no place on a list of what to bring.
  const NOT_BROUGHT = /permit|inspection|testing|concrete pump|dump fees|small-load|delivery|rental|crane|scaffold|slack|winter handling|other costs/i;
  check('…the hours and what to bring match your copy', Math.abs(planned - hours) < 0.11 * 10 && left.every((x) => NOT_BROUGHT.test(x)) && bring.length + left.length === items.length && !bring.some((r) => NOT_BROUGHT.test(r.join(' '))), `${planned} vs ${hours.toFixed(1)}; ${bring.length} of ${items.length}, without: ${left.join(', ') || 'nothing'}`);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);

  // ---- Excel ----
  const { file, sheets } = await workbookFrom(page, est.getByRole('button', { name: 'Excel', exact: true }));
  const totals = sheets.Estimate.find((r) => r[0] === 'Total before tax');
  check('Excel has the estimate, materials, labour and measurements', ['Estimate', 'Materials', 'Labour', 'Measurements'].every((n) => sheets[n]) && file.includes(id) && file.endsWith('.xlsx'), file);
  check('…its price is the estimate’s', Math.round(totals.at(-1) * 100) === price, `${totals.at(-1)}`);
  const add = (rows, col) => Math.round(rows.slice(1).filter((r) => r[0] && r[0] !== 'Total').reduce((t, r) => t + (r[col] ?? 0), 0) * 100);
  check('…its materials and labour add up to its costs', Math.abs(add(sheets.Materials, 4) - Math.round(totals[2] * 100)) <= 1 && Math.abs(add(sheets.Labour, 6) - Math.round(totals[3] * 100)) <= 1, `${add(sheets.Materials, 4) / 100} / ${totals[2]}, ${add(sheets.Labour, 6) / 100} / ${totals[3]}`);
  check('…and it lists what was measured', sheets.Measurements.length > 1 && sheets.Measurements.slice(1).every((r) => r[0] && r[1] && r[2]), `${sheets.Measurements.length - 1} rows`);
}
