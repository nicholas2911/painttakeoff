/* Floors and units that repeat: "× 24" must price exactly like measuring it
 * 24 times, in every trade; and the split must add up to the cent.
 *   node areas-unit.mjs */
import { areaPrices, floorOf, NO_AREAS, ownFloor, partsOf, readAreas, repeated, rowsOnce, timesOf, unitOf, type Areas } from '../app/src/areas';
import type { Measurement } from '../app/src/measure/measureStore';
import type { ToolPage } from '../app/src/tools/types';
import * as walls from '../app/src/tools/walls/estimate';
import { WALLS_DEFAULTS } from '../app/src/tools/walls/priceBook';
import { starterTypes } from '../app/src/tools/walls/wallTypes';
import * as electrical from '../app/src/tools/electrical/estimate';
import { ELECTRICAL_DEFAULTS } from '../app/src/tools/electrical/priceBook';
import { starterJob as elJob } from '../app/src/tools/electrical/job';
import * as plumbing from '../app/src/tools/plumbing/estimate';
import { PLUMBING_DEFAULTS } from '../app/src/tools/plumbing/priceBook';
import { starterJob as plJob } from '../app/src/tools/plumbing/job';
import * as hvac from '../app/src/tools/hvac/estimate';
import { HVAC_DEFAULTS } from '../app/src/tools/hvac/priceBook';
import { starterJob as hvJob } from '../app/src/tools/hvac/job';
import * as concrete from '../app/src/tools/concrete/estimate';
import { CONCRETE_DEFAULTS } from '../app/src/tools/concrete/priceBook';
import { starterJob as coJob } from '../app/src/tools/concrete/job';
import * as exterior from '../app/src/tools/exterior/estimate';
import { EXTERIOR_DEFAULTS } from '../app/src/tools/exterior/priceBook';
import { starterJob as exJob } from '../app/src/tools/exterior/job';
import * as flooring from '../app/src/tools/flooring/estimate';
import { FLOORING_DEFAULTS } from '../app/src/tools/flooring/priceBook';
import { starterCodes } from '../app/src/tools/flooring/floorCodes';
import { addTotals, computeGroups, computeQuote, NO_TOTALS, pageTotals } from '../app/src/tools/paint/quote';
import { ONTARIO_DEFAULTS } from '../app/src/tools/paint/priceBook';
import { workOrder } from '../app/src/tools/paint/workOrder';
import { priceBid, quantities } from '../app/src/tools/gc/price';
import { GC_DEFAULTS } from '../app/src/tools/gc/priceBook';
import { starterBid } from '../app/src/tools/gc/bid';

let fails = 0;
const check = (n: string, ok: boolean, d = '') => { if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? `  (${d})` : ''}`); };
const H = 2.6;
const run = (id: string, purpose: string, m: number, extra = {}): Measurement =>
  ({ id, kind: 'length', purpose, label: id, points: [{ x: 10, y: 10 }, { x: 10 + m * 3, y: 10 }, { x: 10 + m * 3, y: 10 + m }], totalMeters: m, wallHeightM: H, createdAt: 1, ...extra }) as Measurement;
const shape = (id: string, purpose: string | undefined, m2: number, extra = {}): Measurement =>
  ({ id, kind: 'ceiling', purpose, label: id, points: [{ x: 10, y: 10 }, { x: 60, y: 10 }, { x: 60, y: 50 }, { x: 10, y: 50 }], areaM2: m2, perimeterM: Math.sqrt(m2) * 4.2, createdAt: 1, ...extra }) as Measurement;
const room = (id: string, m2: number): Measurement =>
  ({ id, kind: 'area', label: id, floorAreaM2: m2, perimeterM: Math.sqrt(m2) * 4.1, wallHeightM: H, wallAreaM2: 0, cutouts: [], createdAt: 1 }) as Measurement;
const door = (id: string, on: string | null, type = 'door'): Measurement => ({ id, kind: 'opening', openType: type, label: id, point: { x: 12, y: 12 }, sfM2: 1.95, assignedTo: on, createdAt: 1 }) as Measurement;
const count = (id: string, n: number, tools: object, at = 20): Measurement => ({ id, kind: 'count', label: id, points: Array.from({ length: n }, (_, i) => ({ x: at + i, y: 20 })), countAs: 'none', tools, createdAt: 1 }) as Measurement;

const el = elJob(), pl = plJob(), hv = hvJob(), co = coJob(), ex = exJob(), codes = starterCodes(), types = starterTypes(), pb = ONTARIO_DEFAULTS, bid = { ...starterBid([]), weeks: 6 };
/** An apartment, with something of every trade in it. */
const flat = (k = ''): Measurement[] => {
  const w = run(`w${k}`, 'wall', 11.3, { tools: { paint: { code: 'p1' } } });
  const r = room(`r${k}`, 23.7);
  return [
    w, r, door(`d1${k}`, w.id), door(`d2${k}`, r.id), door(`d3${k}`, null, 'window'),
    run(`t${k}`, 'trim', 9.1), shape(`c${k}`, undefined, 14.2), shape(`f${k}`, 'floor', 17.9), shape(`v${k}`, 'strip', 8.4), run(`tw${k}`, 'tilewall', 3.3),
    run(`s${k}`, 'siding', 13.7), run(`g${k}`, 'gutter', 8.8), run(`so${k}`, 'soffit', 8.8), shape(`ro${k}`, 'roof', 61.5), run(`ea${k}`, 'eave', 12.2), run(`va${k}`, 'valley', 4.4),
    ...['circuit', 'homerun', 'feeder', 'lowvolt', 'coldwater', 'hotwater', 'drain', 'vent', 'gaspipe', 'footing', 'concwall', 'masonwall', 'supplyduct', 'returnduct', 'flexduct', 'exhaustduct', 'lineset', 'demowall', 'cabinets'].map((p, i) => run(`${p}${k}`, p, 4.7 + i * 1.3)),
    shape(`sl${k}`, 'slab', 44.1), shape(`mf${k}`, 'masonface', 12.6),
    count(`q1${k}`, 7, { electrical: { device: el.devices[0].id } }), count(`q2${k}`, 2, { plumbing: { fixture: pl.fixtures[1].id } }),
    count(`q3${k}`, 5, { hvac: { item: hv.items.at(-6)!.id } }), count(`q4${k}`, 3, { concrete: { type: co.pads[0].id } }),
  ];
};
const pg = (n: number, items: Measurement[], part?: string): ToolPage => ({ pageNum: n, items, defaultHeightM: H, deduct: true, ...(part ? { part } : {}) });
const paintOf = (p: readonly ToolPage[]) => computeQuote(p.reduce((a, x) => addTotals(a, pageTotals(x.items, x.defaultHeightM, x.deduct)), NO_TOTALS), pb).totalPrice;
const PRICE: Record<string, (p: readonly ToolPage[]) => number> = {
  Paint: paintOf,
  'Walls & Ceilings': (p) => walls.estimate(walls.takeoff(p, types, WALLS_DEFAULTS), WALLS_DEFAULTS).price,
  'Flooring & Tile': (p) => flooring.estimate(flooring.takeoff(p, codes, FLOORING_DEFAULTS), FLOORING_DEFAULTS).price,
  Exterior: (p) => exterior.estimate(exterior.takeoff(p, ex, EXTERIOR_DEFAULTS), ex, EXTERIOR_DEFAULTS).price,
  Electrical: (p) => electrical.estimate(electrical.takeoff(p, el, ELECTRICAL_DEFAULTS, H), el, ELECTRICAL_DEFAULTS).price,
  Plumbing: (p) => plumbing.estimate(plumbing.takeoff(p, pl, H), pl, PLUMBING_DEFAULTS).price,
  Concrete: (p) => concrete.estimate(concrete.takeoff(p, co, CONCRETE_DEFAULTS), co, CONCRETE_DEFAULTS).price,
  HVAC: (p) => hvac.estimate(hvac.takeoff(p, hv, HVAC_DEFAULTS), hv, HVAC_DEFAULTS).price,
  'General Contractor': (p) => priceBid(bid, quantities(p), [], GC_DEFAULTS).price,
};
const near = (a: number, b: number, tol = 0.02) => Math.abs(a - b) <= tol;
const label = (n: number) => `A-${100 + n}`;
const N = 24;

// ---- × 24 = 24 sheets, each measured on its own ----
const typical = pg(1, flat());
const a24: Areas = { ...NO_AREAS, floors: [{ id: ownFloor(1), name: 'Typical floor', times: N }] };
const parts = partsOf([typical], a24, label);
const long = Array.from({ length: N }, (_, k) => pg(k + 1, flat(`-${k}`)));
for (const [trade, price] of Object.entries(PRICE)) {
  const [x, y, one] = [price(repeated(parts)), price(long), price([typical])];
  check(`${trade}: a floor × ${N} prices like ${N} floors`, near(x, y) && x > one * 2, `$${x.toFixed(2)} vs $${y.toFixed(2)}, one is $${one.toFixed(2)}`);
}

// ---- the split adds up, for every trade ----
const box = (page: number, x: number, id: string) => ({ id, page, x, y: 0, w: 200, h: 200 });
const mixed: Areas = {
  floors: [{ id: ownFloor(1), name: 'Floors 2 to 9', times: 8 }, { id: ownFloor(3), name: 'Ground', times: 1, sf: 1500 }],
  sheets: { 2: ownFloor(1) }, spots: {},
  units: [{ id: 'a', name: 'Unit A', times: 6, sf: 700, boxes: [box(1, 0, 'b1'), box(2, 0, 'b2')] }, { id: 'b', name: 'Unit B', times: 2, boxes: [box(1, 300, 'b3')] }],
};
const move = (items: Measurement[], dx: number) => items.map((m) => ('points' in m ? { ...m, points: m.points.map((p) => ({ x: p.x + dx, y: p.y })) } : 'point' in m ? { ...m, point: { x: m.point.x + dx, y: m.point.y } } : m)) as Measurement[];
const sheets = [
  // Sheet 1: Unit A at the left, Unit B at the right, a hall outside both.
  pg(1, [...flat('-a'), ...move(flat('-b'), 300), ...move([run('hall', 'wall', 20), shape('hallc', undefined, 30)], 600)]),
  pg(2, [count('pow', 9, { electrical: { device: el.devices[0].id } })]),
  pg(3, move(flat('-g'), 600)),
];
const mp = partsOf(sheets, mixed, label);
const show = mp.map((p) => `${p.floor.name}/${p.unit?.name ?? '-'} x${p.times}: ${p.page.items.length}`);
check('sheets split into the hall, Unit A × 48, Unit B × 16, the power plan and the ground floor', mp.map((p) => p.times).join() === '8,48,16,48,1', show.join(' | '));
for (const [trade, price] of Object.entries(PRICE)) {
  const all = Math.round(price(repeated(mp)) * 100) / 100;
  const s = areaPrices(mp, all, price)!;
  const sum = (r: { total: number }[]) => Math.round(r.reduce((t, x) => t + x.total, 0) * 100) / 100;
  check(`${trade}: floors add up to the price, and so do the units with the rest`, sum(s.floors) === all && Math.round((sum(s.units) + s.rest) * 100) / 100 === all, `$${all}: ${s.floors.map((f) => `${f.name} $${f.total}`).join(', ')}; ${s.units.map((u) => `${u.times} × ${u.name} $${u.each}`).join(', ')}; rest $${s.rest}`);
}
const s = areaPrices(mp, 1000, PRICE['Walls & Ceilings'])!;
check('48 of Unit A though two sheets show it, 16 of Unit B', s.units.map((u) => `${u.name} ${u.times}`).join() === 'Unit A 48,Unit B 16', JSON.stringify(s.units));

// ---- what's in a unit ----
const A = mixed;
const items = sheets[0].items;
const wall = items[0];
check('a door goes where its wall goes, not where its mark is', unitOf(A, 1, { ...door('x', wall.id), point: { x: 900, y: 900 } } as Measurement, items) === 'a');
check('picked by hand beats the box; “none” too', unitOf(A, 1, { ...wall, unit: 'b' }, items) === 'b' && unitOf(A, 1, { ...wall, unit: 'none' }, items) === null);
check('a unit that was removed: back to the box', unitOf(A, 1, { ...wall, unit: 'gone' }, items) === 'a');
const across = partsOf([pg(1, [{ ...count('mix', 0, {}), points: [{ x: 5, y: 5 }, { x: 305, y: 5 }, { x: 306, y: 5 }, { x: 900, y: 5 }] } as Measurement])], A, label);
check('one count over the whole sheet splits symbol by symbol', across.map((p) => `${p.unit?.id ?? '-'}:${(p.page.items[0] as { points: unknown[] }).points.length}`).join() === '-:1,a:1,b:2', across.length + '');

// ---- lists show each thing once ----
const rep = repeated(parts);
check('lists get one row with “× 24”', timesOf(rep).length === 1 && timesOf(rep)[0][1] === N && rowsOnce(flooring.takeoff(rep, codes, FLOORING_DEFAULTS).areas).every((r) => r.n === N));
for (const by of ['page', 'room', 'code', 'project'] as const) {
  const g = computeGroups(rep, pb, by, label, []);
  check(`Paint by ${by}: once each, adding up to the quote`, new Set(g.map((x) => x.id)).size === g.length && near(g.reduce((t, x) => t + x.totalPrice, 0), paintOf(rep), 0.5), `${g.length} rows, $${g.reduce((t, x) => t + x.totalPrice, 0).toFixed(2)} vs $${paintOf(rep).toFixed(2)}`);
}
const g2 = computeGroups(repeated(mp), pb, 'code', label, []);
check('Paint by code over floors and units adds up too', near(g2.reduce((t, x) => t + x.totalPrice, 0), paintOf(repeated(mp)), 0.5));
const wo = workOrder(rep, pb, label, []);
const wo24 = workOrder(long, pb, label, []);
check('the work order lists the floor once and its totals are for all of them', wo.sheets.length === 1 && /× 24/.test(wo.sheets[0].label) && near(wo.total.hours, wo24.total.hours, 0.01) && near(wo.total.wallsSF, wo24.total.wallsSF, 0.1), `${wo.sheets[0].label}: ${wo.total.hours.toFixed(1)} hr vs ${wo24.total.hours.toFixed(1)}`);

// ---- nothing set up: nothing changes ----
const plain = partsOf(sheets, NO_AREAS, label);
check('without floors or units the sheets are passed on untouched', plain.length === 3 && plain.every((p, i) => p.page === sheets[i] && p.times === 1));
check('0 leaves a floor out', repeated(partsOf([typical], { ...a24, floors: [{ ...a24.floors[0], times: 0 }] }, label)).length === 0);
const bad = readAreas('{"floors":[{"id":"x","times":1e9}],"units":[{"id":"u","times":"no"}],"sheets":5}');
check('a damaged or huge saved row is made safe', bad.floors[0].times === 150 && bad.units[0].times === 1 && readAreas('{oops').floors.length === 0);

// ---- a tower stays quick ----
const tower: Areas = { ...mixed, floors: [{ id: ownFloor(1), name: 't', times: 40 }] };
const t0 = performance.now();
const tp = partsOf(sheets, tower, label);
const pages = repeated(tp);
for (const price of Object.values(PRICE)) price(pages);
const ms = performance.now() - t0;
check(`40 floors of 8 units, all nine trades`, ms < 1500, `${pages.length} parts, ${Math.round(ms)} ms`);

// ---- found in the big audit of 0.14.2 ----
{
  const a = readAreas(JSON.stringify({ floors: [{ id: ownFloor(2), name: 'Two', times: 18 }], sheets: { 2: ownFloor(1) }, units: [], spots: {} }));
  const f = floorOf(a, 2, (n) => `S${n}`);
  check('the same floor as a sheet nothing was said about: counted with it, not × 18', f.id === ownFloor(1) && f.times === 1 && f.name === 'S1', JSON.stringify(f));
  const u = (id: string, name: string) => ({ id, name, times: 1, boxes: [] });
  const wall = (id: string, unit: string) => ({ id, unit, kind: 'length', purpose: 'wall', label: id, points: [{ x: 0, y: 0 }, { x: 9, y: 0 }], totalMeters: 5, createdAt: 1 }) as unknown as Measurement;
  const pg = { pageNum: 1, items: [wall('a', 'u1'), wall('b', 'u2')], defaultHeightM: 2.4, deduct: true } as unknown as ToolPage;
  const parts = partsOf([pg], { ...NO_AREAS, units: [u('u1', 'Unit B'), u('u2', 'Unit B')] }, () => 'S1');
  check('two units with one name stay apart', new Set(parts.map((p) => p.page.part)).size === 2, parts.map((p) => p.page.part).join());
  const empty = { ...pg, pageNum: 2, items: [] } as ToolPage;
  const split = areaPrices(partsOf([pg, empty], { ...NO_AREAS, units: [u('u1', 'A'), u('u2', 'B')] }, (n) => `S${n}`), 100, (ps) => ps.reduce((s, p) => s + p.items.length, 0));
  check('a floor with nothing for this trade isn’t listed at $0', split!.floors.length === 1 && split!.units.length === 2);
}

console.log(fails ? `\n${fails} FAILED` : '\nALL PASS');
if (fails) process.exitCode = 1;
