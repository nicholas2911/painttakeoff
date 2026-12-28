/* No trade shows a price that uses one of our numbers.
 *  - a new person gets no price anywhere until every number the job uses is theirs
 *  - then changing EVERY number of ours that's left, up and down, moves nothing
 */
import fs from 'node:fs';
import { answer, checker, launch, line, newPerson, openSample, room, trade, words } from './fresh.mjs';
import { reopenProject } from './helpers.mjs';

const { check, done } = checker();
const accepted = JSON.parse(fs.readFileSync('accepted-prices.json', 'utf8'));
const TRADES = [
  ['paint', 'Paint', 'pt:v1:pricebook'],
  ['walls', 'Walls & Ceilings', 'pt:v1:walls-pricebook'],
  ['flooring', 'Flooring & Tile', 'pt:v1:flooring-pricebook'],
  ['exterior', 'Exterior', 'pt:v1:exterior-pricebook'],
  ['electrical', 'Electrical', 'pt:v1:electrical-pricebook'],
  ['plumbing', 'Plumbing', 'pt:v1:plumbing-pricebook'],
  ['concrete', 'Concrete & Masonry', 'pt:v1:concrete-pricebook'],
  ['hvac', 'HVAC', 'pt:v1:hvac-pricebook'],
];
const DRAWN = ['exterior', 'electrical', 'plumbing', 'concrete', 'hvac'];
const bar = (page) => words(page, '.totals-bar');
const priceOf = (t) => t.match(/\$[\d,]+/)?.[0] ?? null;

async function one(browser, [id, name, key]) {
  const page = await newPerson(browser, { tools: id === 'paint' ? ['walls'] : [id] });
  await openSample(page);
  await trade(page, name);
  if (DRAWN.includes(id)) await line(page, [9, 10], [9, 21], [24, 21]);
  else await room(page, 12, 18);
  const b0 = await bar(page);
  check(`${name}: measured, and no price from our numbers`, priceOf(b0) === null && /No price yet · \d+ still needed/.test(b0), b0);
  await page.keyboard.press('q');
  await page.locator('.price-questions').waitFor();
  const go = page.locator('.price-questions .go-button');
  check(`${name}: the questions come up instead, and can't be passed`, await go.isDisabled());
  const n = await answer(page, (i, ours) => (ours > 0 ? Math.round(ours * (1.1 + (i % 7) * 0.05) * 100) / 100 : 3 + (i % 4)));
  await go.click();
  await page.waitForTimeout(300);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  const mine = priceOf(await bar(page));
  check(`${name}: ${n} answers, then a price`, mine !== null && mine !== '$0', await bar(page));
  for (const [way, by] of [['up', 1.9], ['down', 1 / 1.9]]) {
    const moved = await page.evaluate(([id, key, by, paths, items]) => {
      const read = (k) => JSON.parse(localStorage.getItem(k) ?? 'null');
      const book = read(key), own = new Set(read(`pt:v1:mine:${id}`) ?? []);
      let n = 0;
      for (const p of paths) {
        if (own.has(p)) continue;
        const at = p.split('.'), last = at.pop();
        const o = at.reduce((x, k) => x?.[k], book);
        if (typeof o?.[last] === 'number') { o[last] = o[last] ? o[last] * by : by; n++; }
      }
      localStorage.setItem(key, JSON.stringify(book));
      const pid = read('pt:v1:projects')[0]?.id;
      const mineItems = new Set(read(`pt:v1:mineitems:${id}:${pid}`) ?? []);
      const jobKey = Object.keys(localStorage).find((k) => k.endsWith(pid) && k.includes(id) && !k.includes('mineitems') && !k.includes('invoice') && read(k)?.[items[0]?.split('/')[0]]);
      if (jobKey) {
        const job = read(jobKey);
        for (const p of items) {
          if (mineItems.has(p)) continue;
          const [list, rid, f] = p.split('/');
          const r = job[list]?.find((x) => x.id === rid);
          if (typeof r?.[f] === 'number') { r[f] = r[f] ? r[f] * by : by; n++; }
        }
        localStorage.setItem(jobKey, JSON.stringify(job));
      }
      return n;
    }, [id, key, by, JSON.parse(accepted[`pt:v1:mine:${id}`]), Object.keys(JSON.parse(accepted[`pt:v1:usualitems:${id}`] ?? '{}'))]);
    await page.reload({ waitUntil: 'networkidle' });
    await reopenProject(page);
    await trade(page, name);
    const now = priceOf(await bar(page));
    check(`${name}: our other ${moved} numbers ${way}, and the price stays ${mine}`, now === mine && moved > 3, `${now}, ${moved} moved`);
  }
  check(`${name}: no errors`, page.errors.length === 0, page.errors.join(' | '));
  await page.context().close();
}

const browser = await launch();
const jobs = [...TRADES];
await Promise.all([1, 2, 3, 4].map(async () => {
  for (let t = jobs.shift(); t; t = jobs.shift()) await one(browser, t).catch((e) => check(`${t[1]}: ran to the end`, false, e.message.slice(0, 300)));
}));
await browser.close();
done();
