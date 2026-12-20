/* Outside work: siding, fascia, soffit, decks (measure/exterior.ts, quote).
 *   node exterior-unit.mjs */
import { computeGroups, computeQuote, pageTotals } from '../app/src/tools/paint/quote';
import { ONTARIO_DEFAULTS } from '../app/src/tools/paint/priceBook';
import { workOrder } from '../app/src/tools/paint/workOrder';

let fails = 0;
const check = (name: string, ok: boolean, d = '') => {
  if (!ok) fails++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${d ? `  (${d})` : ''}`);
};
const near = (a: number, b: number, tol = 0.01) => Math.abs(a - b) <= tol;
const SF = 10.7639;
const LF = 3.28084;

const len = (id: string, purpose: string, m: number, h?: number) => ({
  id, kind: 'length', purpose, label: id, points: [], totalMeters: m, ...(h ? { wallHeightM: h } : {}), createdAt: 1,
});
const inside = [len('w1', 'wall', 10, 2.5), { id: 'c1', kind: 'ceiling', label: 'c1', points: [], areaM2: 20, perimeterM: 18, createdAt: 1 }];
const outside = [
  len('s1', 'siding', 12, 5),
  len('f1', 'fascia', 30),
  len('o1', 'soffit', 30),
  { id: 'd1', kind: 'ceiling', purpose: 'deck', label: 'd1', points: [], areaM2: 15, perimeterM: 16, createdAt: 1 },
  // a window on the siding, and one on the page
  { id: 'op1', kind: 'opening', label: 'W1', openType: 'window', point: { x: 0, y: 0 }, sfM2: 1.5, assignedTo: 's1', createdAt: 1 },
  { id: 'op2', kind: 'opening', label: 'W2', openType: 'window', point: { x: 0, y: 0 }, sfM2: 1.2, assignedTo: null, createdAt: 1 },
];
const items = [...inside, ...outside] as never[];
const t = pageTotals(items, 2.5, true);
const tIn = pageTotals(inside as never[], 2.5, true);

check('siding = length × height − its own window', near(t.exterior.sidingM2, 12 * 5 - 1.5), t.exterior.sidingM2.toFixed(2));
check('fascia and soffit by length', t.exterior.fasciaM === 30 && t.exterior.soffitM === 30);
check('deck by area, not a ceiling', t.exterior.deckM2 === 15 && t.ceilingM2 === 20);
check('inside walls only lose the page window, not the siding one', near(t.netWallM2, tIn.netWallM2 - 1.2), `${t.netWallM2.toFixed(2)}`);

const pb = { ...ONTARIO_DEFAULTS, overheadPct: 0.1 };
const q = computeQuote(t, pb);
const qIn = computeQuote(tIn, pb);
const extCost = (12 * 5 - 1.5) * SF * pb.sidingRate + 30 * LF * (pb.fasciaRate + pb.soffitRate) + 15 * SF * pb.deckRate;
check('outside cost at the Price Book rates', near(q.exterior.cost, extCost), `${q.exterior.cost.toFixed(2)} vs ${extCost.toFixed(2)}`);
check('…marked up', near(q.exterior.price, extCost * (1 + pb.margin)));
check('the quote total includes it', q.totalPrice > qIn.totalPrice + q.exterior.price - 0.01);
check('inside $/floor sanity check ignores outside work', q.cross.pricePerWallSF !== null && Math.abs(q.cross.pricePerWallSF! - computeQuote({ ...t, exterior: { sidingM2: 0, fasciaM: 0, soffitM: 0, deckM2: 0 } }, pb).cross.pricePerWallSF!) < 0.02);

const pages = [{ pageNum: 1, items, defaultHeightM: 2.5, deduct: true }];
for (const g of ['room', 'page', 'project', 'code'] as const) {
  const sum = computeGroups(pages as never, pb, g, undefined, []).reduce((s, x) => s + x.totalPrice, 0);
  check(`per-${g} groups add to the total`, near(sum, q.totalPrice), `${sum.toFixed(2)} vs ${q.totalPrice.toFixed(2)}`);
}
const rooms = computeGroups(pages as never, pb, 'room');
check('the siding run is its own line', near(rooms.find((g) => g.id === 's1')!.exterior.sidingM2, 58.5));

const wo = workOrder(pages as never, pb, (n) => `Page ${n}`, []);
const kinds = wo.sheets[0].rows.map((r) => r.kind);
check('work order names outside rows', ['Siding', 'Fascia', 'Soffit', 'Deck'].every((k) => kinds.includes(k)), kinds.join(','));

// old data has no purpose on ceilings and walls
const old = pageTotals([{ id: 'c', kind: 'ceiling', label: 'c', points: [], areaM2: 9, perimeterM: 12, createdAt: 1 }] as never[], 2.5, true);
check('older ceilings stay ceilings', old.ceilingM2 === 9 && old.exterior.deckM2 === 0);

console.log(fails ? `\n${fails} FAIL` : '\nall pass');
process.exitCode = fails ? 1 : 0;
