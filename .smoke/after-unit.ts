/** Change orders, real cost and order lists: the maths, on numbers worked by hand. */
import { agreedBefore, approvedTotal, changePrice, readChanges, waitingTotal, withChangeStatus, type Change, type Changes } from '../app/src/tools/shared/changeOrders';
import { agreedPrice } from '../app/src/bids';
import { orderItemsOf } from '../app/src/tools/paint/materials';
import { comparedWith, costResult, freshCost, lessons, planOf, readRealCost, type CostPlan, type RealCost } from '../app/src/tools/shared/jobCost';
import { ordered, orderFrom, readOrder, itemKey } from '../app/src/tools/shared/orderList';
import { mat, priceScope, totalScopes } from '../app/src/tools/shared/lines';
import { costPlanOf } from '../app/src/tools/paint/costPlan';
import { computeQuote, NO_TOTALS, priceAddOns } from '../app/src/tools/paint/quote';
import { ONTARIO_DEFAULTS } from '../app/src/tools/paint/priceBook';

let bad = 0;
const check = (n: string, ok: boolean, d: unknown = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${ok ? '' : `  (${JSON.stringify(d)})`}`); if (!ok) bad++; };
const near = (a: number, b: number) => Math.abs(a - b) < 0.005;

// ---- change orders ----
const line = (price: number | null, off = false) => ({ id: Math.random().toString(36), text: 'x', qty: '', price, ...(off ? { off: true as const } : {}) });
const ch = (no: number, status: Change['status'], lines: Change['lines'], rest: Partial<Change> = {}): Change => ({ id: `c${no}`, no, date: '2027-01-02', status, why: '', lines, ...rest });
const all: Changes = { base: 10000, next: 5, list: [ch(1, 'yes', [line(500.1), line(200.2, true)], { answeredOn: 200, cost: 180 }), ch(2, 'no', [line(999)], { answeredOn: 150 }), ch(3, 'yes', [line(100)], { answeredOn: 100 }), ch(4, 'sent', [line(50), line(null)])] };
check('a change adds what it adds, less what it takes off', near(changePrice(all.list[0]), 299.9));
check('only approved ones count', near(approvedTotal(all), 399.9) && near(waitingTotal(all), 50));
check('before change 1: number 3, approved first', near(agreedBefore(all, all.list[0]), 100), agreedBefore(all, all.list[0]));
check('before change 3: nothing', agreedBefore(all, all.list[2]) === 0);
check('before one still waiting: both', near(agreedBefore(all, all.list[3]), 399.9));
check('approved keeps its day, back to work drops it', withChangeStatus(all.list[0], 'yes', 999).answeredOn === 200 && withChangeStatus(all.list[0], 'draft', 999).answeredOn === undefined);
const flat = (x: unknown): string => JSON.stringify(x, (_, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort()) : v));
check('saved and read back the same', flat(readChanges(JSON.stringify(all))) === flat(all));
check('a damaged row is not trusted', readChanges('{"base":"x"}') === null && readChanges('nope') === null && readChanges('{"base":1,"list":[{"id":"a","no":7,"lines":[{"id":"l","price":"9"}]}]}')!.next === 8);

// ---- real cost ----
const scopes = [
  priceScope('a', 'Board', '', [mat('Board', 10, 'sheets', 20), mat('Dump fees, old siding', 1, 'squares', 30)], [{ task: 't', qty: 1, unit: '', rate: 1, hours: 8, cost: 400 }], 0.25)!,
  priceScope('b', 'Tape', '', [mat('Board', 5, 'sheets', 22), mat('Pipe: fittings and joints', 1, 'lot', 15), mat('Permit and inspection', 1, 'lot', 100)], [{ task: 't', qty: 1, unit: '', rate: 1, hours: 2, cost: 100 }], 0.25)!,
];
const t = totalScopes(scopes);
const plan = planOf(scopes, t)!;
check('the plan is the estimate’s own cost', near(plan.lines.reduce((s, l) => s + l.cost, 0), t.cost) && plan.price === t.price && plan.lines[1].hours === 10, plan);
// ---- found by a second pair of eyes ----
const bid = (o: object) => ({ status: 'won', ...o }) as Parameters<typeof agreedPrice>[0];
check('only the contractor’s bid was sent: it’s not the painter’s price', agreedPrice(bid({ trades: { gc: 100000 } }), 'paint') === null && agreedPrice(bid({ trades: { gc: 100000 } }), 'gc') === 100000);
check('a price typed on Your bids is the agreed one, for the only trade sent', agreedPrice(bid({ amount: 4500, trades: { paint: 4800 } }), 'paint') === 4500);
check('…but two trades can’t be told apart: each keeps its own', agreedPrice(bid({ amount: 9000, trades: { paint: 4800, walls: 5000 } }), 'paint') === 4800);
check('…and with a contractor’s bid it’s theirs', agreedPrice(bid({ amount: 90000, trades: { gc: 100000, paint: 4800 } }), 'gc') === 90000 && agreedPrice(bid({ amount: 90000, trades: { gc: 100000, paint: 4800 } }), 'paint') === 4800);
{
  const half: RealCost = { ...freshCost(plan, 1), typed: { materials: 400 }, split: true, hours: { 'labour/a': 5 } };
  const h = costResult(half, null, plan.price);
  check('hours on one of two: still to fill in, and no lesson about them', h.missing.join() === 'hours on Tape' && h.rows[1].partly === true && !/The work took/.test(lessons(half, h).join(' ')), h.missing);
  check('…unless the labour was typed as money', costResult({ ...half, typed: { materials: 400, labour: 500 } }, null, 1).missing.length === 0);
  const one = planOf([scopes[0]], totalScopes([scopes[0]]))!;
  let n = 0;
  const both: RealCost = { ...half, hours: { 'labour/a': 5, 'labour/b': 3 } };
  const was = costResult(both, null, 1).real;
  const now = comparedWith(both, one, 2, () => `n${n++}`);
  check('work gone from the price: its hours stay, as a bill, and the total too', now.bills.length === 1 && now.bills[0].what === 'Tape: 3 hours' && near(now.bills[0].amount!, 150) && near(costResult(now, null, 1).real, was), now);
  const paid = comparedWith({ ...both, typed: { materials: 400, labour: 700 } }, one, 2, () => 'x');
  check('…without counting them twice when the labour was typed as money', paid.bills[0].amount === null && near(costResult(paid, null, 1).real, 1100), paid);
  const none: CostPlan = { price: 10, lines: [{ id: 'materials', name: 'Materials', cost: 5 }] };
  const gone = comparedWith({ ...both, split: false, hours: { labour: 4 } }, none, 2, () => 'x');
  check('…or when all the labour is gone', near(gone.bills[0].amount!, 200) && near(costResult(gone, null, 1).real, 600), gone);
}
{
  const p1 = { label: 'P1', product: 'Eggshell', colour: 'White', sheen: '', surfaces: 'walls', gallons: 1, pails: 0, cans: 1 } as Parameters<typeof orderItemsOf>[0][number];
  const [a] = orderItemsOf([p1]);
  const [b] = orderItemsOf([{ ...p1, cans: 2, surfaces: 'walls + ceilings' }]);
  check('one can or two: the same line of the order list', itemKey(a) === itemKey(b) && a.unit === b.unit, [a, b]);
}

const r: RealCost = freshCost(plan, 1);
let c = costResult(r, null, plan.price);
check('nothing typed: nothing said', c.real === 0 && c.missing.join() === 'Materials,Labour');
r.hours = { labour: 12 };
c = costResult(r, null, plan.price);
check('hours × what an hour was priced at', near(c.rows[1].real!, 600), c.rows[1]);
r.split = true;
r.hours = { 'labour/a': 9, 'labour/b': 2.5 };
c = costResult(r, null, plan.price);
check('split by work adds up', c.rows[1].hours === 11.5 && near(c.rows[1].real!, 575));
r.typed = { labour: 640 };
r.bills = [
  { id: '1', date: '', who: '', what: '', line: 'materials', amount: 300.55, tax: 39.07 }, { id: '2', date: '', who: '', what: '', line: 'materials', amount: 200, tax: null },
  { id: '3', date: '', who: '', what: '', line: 'labour', amount: 60, tax: null }, { id: '4', date: '', who: '', what: '', line: 'gone', amount: 45, tax: null }, { id: '5', date: '', who: '', what: '', line: 'materials', amount: null, tax: null },
];
c = costResult(r, all, 1000);
// Materials 500.55, labour 640 + 60, other 45; priced: 455 + 500 + 180 of changes.
check('typed over, bills added, tax left out', near(c.real, 1245.55) && near(c.planned, t.cost + 180), c);
check('a bill for a line that’s gone still counts', near(c.rows.find((x) => x.id === 'other')!.real!, 45));
check('charged: the price with its approved changes', near(c.charged, 1399.9) && near(c.left, 1399.9 - 1245.55) && c.changesNoCost === 1, c);
check('not missing: approved changes', c.missing.length === 0);
r.charged = 1300;
check('…or what was typed', near(costResult(r, all, 1000).left, 1300 - 1245.55));
const says = lessons(r, c).join(' ');
check('it says what ran over, in words', /took 15% more than priced: 11.5 hours against 10.0/.test(says) && /Tape took 25% more/.test(says) && /Materials cost 10% more/.test(says) && /weren’t in the price at all/.test(says), says);
check('a real 0 is an answer', costResult({ ...freshCost(plan, 1), typed: { materials: 0 }, hours: { labour: 0 } }, null, 1).missing.length === 0);
check('saved and read back the same', JSON.stringify(costResult(readRealCost(JSON.stringify(r))!, all, 1000)) === JSON.stringify(costResult(r, all, 1000)));
check('a damaged row is not trusted', readRealCost('{}') === null && readRealCost('{"plan":{"price":1,"lines":[{"id":"m","cost":"x"}]},"typed":{"m":"3"}}')!.plan.lines.length === 0);

// ---- Paint's plan: every cost but overhead, once ----
const pb = { ...ONTARIO_DEFAULTS, overheadPct: 0.1, sundriesPct: 0.05, doorsFrames: true, heavyPrep: true };
const totals = { ...NO_TOTALS, netWallM2: 100, wallsGrossM2: 100, ceilingM2: 40, trimM: 30, doorCount: 3, windowCount: 2 };
for (const [name, book] of [['detailed', pb], ['simple', { ...pb, wallPricingMode: 'simple' as const }]] as const) {
  const q = computeQuote(totals, book);
  const adds = priceAddOns([{ id: 'x', source: 'flat', label: 'Lift', qty: 250 }], book);
  const p = costPlanOf(q, adds, book) as CostPlan;
  const sum = p.lines.reduce((s, l) => s + l.cost, 0);
  check(`Paint, ${name}: the lines are the quote’s cost, less overhead`, Math.abs(sum - (q.totalCost - q.overheadCost + adds.cost)) < 0.03 && near(p.price, Math.round((q.totalPrice + adds.price) * 100) / 100), [sum, q.totalCost - q.overheadCost + adds.cost]);
}

// ---- order list ----
const items = orderFrom(scopes.flatMap((s) => s.materials));
check('the same board at two prices is one line; fees and permits are off', items.length === 2 && items[0].qty === 15 && /fittings/.test(items[1].item), items);
check('no price anywhere in it', !/cost|price/i.test(JSON.stringify(items)));
const o = { ...readOrder(null), off: [itemKey(items[1])], qty: { [itemKey(items[0])]: 18 }, extra: [{ id: 'e', item: ' Tarps ', qty: 2, unit: 'pcs' }, { id: 'f', item: '', qty: 3, unit: '' }] };
check('left off, changed and added', JSON.stringify(ordered(items, o)) === JSON.stringify([{ item: 'Board', qty: 18, unit: 'sheets' }, { item: 'Tarps', qty: 2, unit: 'pcs' }]), ordered(items, o));
check('a damaged row starts empty', JSON.stringify(readOrder('[1')) === JSON.stringify(readOrder(null)));
if (bad) process.exitCode = 1;
console.log(bad ? `\n${bad} FAILED` : '\nall passed');
