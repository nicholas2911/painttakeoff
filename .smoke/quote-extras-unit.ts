/* Sundries, overhead and Good / Better / Best (quote/quote.ts, quote/options.ts).
 *   node quote-extras-unit.mjs */
import { computeGroups, computeQuote, pageTotals } from '../app/src/tools/paint/quote';
import { ONTARIO_DEFAULTS } from '../app/src/tools/paint/priceBook';
import { DEFAULT_OPTIONS, priceOptions } from '../app/src/tools/paint/options';

let fails = 0;
const check = (name: string, ok: boolean, d = '') => {
  if (!ok) fails++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${d ? `  (${d})` : ''}`);
};
const near = (a: number, b: number, tol = 0.01) => Math.abs(a - b) <= tol;

const wall = (id: string, m: number) => ({ id, kind: 'length' as const, purpose: 'wall' as const, label: id, points: [], totalMeters: m, wallHeightM: 2.5, createdAt: 1 });
const ceil = { id: 'c', kind: 'ceiling' as const, label: 'c', points: [], areaM2: 20, perimeterM: 18, createdAt: 1 };
const items = [wall('a', 12), wall('b', 8), ceil];
const t = pageTotals(items as never, 2.5, true);

const base = ONTARIO_DEFAULTS;
const q0 = computeQuote(t, base);
check('off by default: no sundries or overhead', q0.sundriesCost === 0 && q0.overheadCost === 0);

const pb = { ...base, sundriesPct: 0.1, overheadPct: 0.12 };
const q = computeQuote(t, pb);
const paint = q.walls.materialCost + q.ceilings.materialCost;
check('sundries = 10% of the paint', near(q.sundriesCost, paint * 0.1), `${q.sundriesCost.toFixed(2)} vs ${(paint * 0.1).toFixed(2)}`);
check('overhead = 12% of cost incl. sundries', near(q.overheadCost, (q0.totalCost + q.sundriesCost) * 0.12));
check('cost adds both', near(q.totalCost, q0.totalCost + q.sundriesCost + q.overheadCost));
check('price marks both up', near(q.totalPrice, q0.totalPrice + (q.sundriesCost + q.overheadCost) * (1 + pb.margin)));

for (const g of ['room', 'page', 'project'] as const) {
  const groups = computeGroups([{ pageNum: 1, items: items as never, defaultHeightM: 2.5, deduct: true }], pb, g);
  const sum = groups.reduce((s, x) => s + x.totalPrice, 0);
  check(`per-${g} groups still add to the total`, near(sum, q.totalPrice), `${sum.toFixed(2)} vs ${q.totalPrice.toFixed(2)}`);
}

const rows = priceOptions(t, base, [], DEFAULT_OPTIONS);
check('three options', rows.length === 3);
check('Good < Better < Best', rows[0].price < rows[1].price && rows[1].price < rows[2].price, rows.map((r) => r.price.toFixed(0)).join(' < '));
check('the option matching the quote is marked in use', rows.filter((r) => r.current).map((r) => r.option.id).join() === '', 'contractor × 2 is none of them');
const better = priceOptions(t, { ...base, paintGrade: 'mid', coats: 2 }, [], DEFAULT_OPTIONS);
check('Better marked in use when the quote is mid × 2', better.find((r) => r.current)?.option.id === 'better');
check('the in-use option equals the quote', near(better[1].price, computeQuote(t, { ...base, paintGrade: 'mid', coats: 2 }).totalPrice));

console.log(fails ? `\n${fails} FAIL` : '\nall pass');
process.exitCode = fails ? 1 : 0;
