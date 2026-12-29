/* The client's copy of a trade's estimate, printed: the prices and nothing
 * of ours. Used by every trade's own test, with its estimate open. */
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
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  check('Esc goes back to your copy', (await copy.count()) === 0 && (await est.isVisible()));
}
