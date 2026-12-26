/* Money maths found wrong in the December 2026 audit, so it stays fixed.
 *   node math-audit-unit.mjs
 * Expected numbers are worked by hand. */
import { parseNumber } from '../app/src/components/NumberBox';
import { parseLengthToMeters } from '../app/src/measure/units';
import { itemsFor } from '../app/src/measure/choices';
import { PROVINCES, taxNumberLines, taxRowsFor } from '../app/src/invoice/business';
import { invoiceMath, ratePct, taxOn } from '../app/src/invoice/invoiceModel';
import { computeGroups, computeQuote, pageTotals } from '../app/src/tools/paint/quote';
import { ONTARIO_DEFAULTS } from '../app/src/tools/paint/priceBook';
import { priceOptions } from '../app/src/tools/paint/options';
import { paintOrder } from '../app/src/tools/paint/materials';
import { scopeLines, unitPrices } from '../app/src/tools/paint/proposal';
import { workOrder } from '../app/src/tools/paint/workOrder';
import { withPaintCode } from '../app/src/tools/paint/paintCodes';
import { openingSizeFt } from '../app/src/tools/shared/openings';
import { priceEach, qtyText, rateText } from '../app/src/tools/shared/lines';
import * as walls from '../app/src/tools/walls/estimate';
import { WALLS_DEFAULTS } from '../app/src/tools/walls/priceBook';
import { starterTypes } from '../app/src/tools/walls/wallTypes';
import { wallsTool } from '../app/src/tools/walls';
import { paintTool } from '../app/src/tools/paint';
import * as floor from '../app/src/tools/flooring/estimate';
import { FLOORING_DEFAULTS } from '../app/src/tools/flooring/priceBook';
import { starterCodes, withFloorCode } from '../app/src/tools/flooring/floorCodes';
import { priceBid, quantities } from '../app/src/tools/gc/price';
import { GC_DEFAULTS } from '../app/src/tools/gc/priceBook';
import { newSub, starterBid } from '../app/src/tools/gc/bid';
import * as ext from '../app/src/tools/exterior/estimate';
import { EXTERIOR_DEFAULTS } from '../app/src/tools/exterior/priceBook';
import { starterJob as exteriorJob, withExterior } from '../app/src/tools/exterior/job';
import * as conc from '../app/src/tools/concrete/estimate';
import { CONCRETE_DEFAULTS } from '../app/src/tools/concrete/priceBook';
import { kindRates, newUnit, starterJob as concreteJob, withType } from '../app/src/tools/concrete/job';
import * as elec from '../app/src/tools/electrical/estimate';
import { ELECTRICAL_DEFAULTS } from '../app/src/tools/electrical/priceBook';
import { starterJob as electricalJob, withElectrical } from '../app/src/tools/electrical/job';
import * as hvac from '../app/src/tools/hvac/estimate';
import { HVAC_DEFAULTS } from '../app/src/tools/hvac/priceBook';
import { starterJob as hvacJob, withHvac } from '../app/src/tools/hvac/job';

let fails = 0;
const check = (name: string, ok: boolean, d: unknown = '') => {
  if (!ok) fails++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${d !== '' ? `  (${d})` : ''}`);
};
const near = (a: number, b: number, tol = 0.01) => Math.abs(a - b) <= tol;
const M = 0.3048, SF = 0.09290304;
let n = 0;
const run = (purpose: string, ft: number, highFt?: number, extra: object = {}): any => ({
  id: `m${++n}`, kind: 'length', purpose, label: `${purpose} ${n}`, points: [{ x: 0, y: 0 }, { x: ft, y: 0 }], totalMeters: ft * M,
  ...(highFt ? { wallHeightM: highFt * M } : {}), createdAt: 1, ...extra,
});
const room = (l: number, w: number, extra: object = {}): any => ({
  id: `r${++n}`, kind: 'area', label: `Room ${n}`, floorAreaM2: l * w * SF, perimeterM: 2 * (l + w) * M, wallHeightM: 8 * M,
  wallAreaM2: 2 * (l + w) * 8 * SF, cutouts: [], createdAt: 1, ...extra,
});
const poly = (purpose: string | undefined, c: [number, number][], extra: object = {}): any => {
  let a = 0, p = 0;
  c.forEach((q, i) => { const r = c[(i + 1) % c.length]; a += (q[0] * r[1] - r[0] * q[1]) / 2; p += Math.hypot(r[0] - q[0], r[1] - q[1]); });
  return { id: `s${++n}`, kind: 'ceiling', ...(purpose ? { purpose } : {}), label: `${purpose} ${n}`, points: c.map(([x, y]) => ({ x, y })), areaM2: Math.abs(a) * SF, perimeterM: p * M, createdAt: 1, ...extra };
};
const rect = (purpose: string | undefined, l: number, w: number, extra: object = {}) => poly(purpose, [[0, 0], [l, 0], [l, w], [0, w]], extra);
const opening = (openType: string, sf: number, on: string | null): any => ({ id: `o${++n}`, kind: 'opening', label: `O${n}`, openType, point: { x: 0, y: 0 }, sfM2: sf * SF, assignedTo: on, createdAt: 1 });
const count = (k: number, extra: object = {}): any => ({ id: `c${++n}`, kind: 'count', label: `Count ${n}`, points: Array.from({ length: k }, (_, i) => ({ x: i, y: 0 })), countAs: 'none', createdAt: 1, ...extra });
const page = (items: any[], deduct = true, highFt = 8): any => ({ pageNum: 1, items, defaultHeightM: highFt * M, deduct });

// ---------- typing numbers ----------
const reads = (t: string, want: number) => (Number.isNaN(want) ? Number.isNaN(parseNumber(t)) : near(parseNumber(t), want, 1e-9));
check('commas: thousands before three digits, a decimal before one or two', ([['1,200', 1200], ['$12,345.67', 12345.67], ['1,234,567', 1234567], ['0,45', 0.45], ['1,5', 1.5], ['12,5%', 12.5], ['32,50', 32.5], ['1 234,50', 1234.5], ['0,125', 0.125], ['-2,5', -2.5]] as [string, number][]).every(([t, w]) => reads(t, w)));
check('…and a mix nobody can read isn’t a number', ['1.234,50', '12,34,56', '1,2000', '1,,2', 'abc'].every((t) => reads(t, NaN)));
const m = (t: string, u: 'metric' | 'imperial') => parseLengthToMeters(t, u) ?? NaN;
check('heights: 2,4 is 2.4 m, 2,400 mm is 2.4 m, 8,5 ft is 8.5 ft', near(m('2,4', 'metric'), 2.4, 1e-9) && near(m('2,4 m', 'imperial'), 2.4, 1e-9) && near(m('2,400 mm', 'metric'), 2.4, 1e-9) && near(m("8,5'", 'imperial'), 8.5 * M, 1e-9) && near(m("1,200'", 'imperial'), 1200 * M, 1e-9));
check('…5\',6" and 5 ft, 6 in are five foot six', near(m("5',6\"", 'imperial'), 5.5 * M, 1e-9) && near(m('5 ft, 6 in', 'imperial'), 5.5 * M, 1e-9) && near(m("5'-6\"", 'imperial'), 5.5 * M, 1e-9));
check('…and a number starting with a comma isn’t guessed at', reads(',45', NaN));

// ---------- tax ----------
const inv = (lines: number[], province: any, tool = '', extra: object = {}): any => ({ lines: lines.map((amount) => ({ description: '', qty: '', amount })), taxRows: taxRowsFor(province, tool), subtotalOverride: null, totalOverride: null, ...extra });
const WANT: Record<string, number> = { ON: 11300, NS: 11400, NB: 11500, NL: 11500, PE: 11500, QC: 11497.5, SK: 11100, BC: 10500, MB: 10500, AB: 10500, YT: 10500, NT: 10500, NU: 10500 };
for (const [p, name] of PROVINCES) check(`$10,000 in ${name}`, invoiceMath(inv([10000], p)).total === WANT[p], invoiceMath(inv([10000], p)).total);
check('Manitoba: electrical, plumbing and heating work is charged the 7%, painting isn’t', ['electrical', 'plumbing', 'hvac'].every((t) => invoiceMath(inv([10000], 'MB', t)).total === 11200) && ['paint', 'walls', 'gc', 'concrete'].every((t) => invoiceMath(inv([10000], 'MB', t)).total === 10500));
let off = 0;
for (const [p] of PROVINCES)
  for (let c = 1; c < 40000; c += 1) {
    const rows = taxRowsFor(p).filter((r) => r.on);
    const want = c + rows.reduce((s, r) => s + Number((BigInt(c) * BigInt(Math.round(r.rate * 100000)) * 2n + 100000n) / 200000n), 0);
    if (Math.round(invoiceMath(inv([c / 100], p)).total * 100) !== want) off++;
  }
check('every total to $400 in every province is right to the cent', off === 0, `${off} off`);
check('Quebec’s rate prints whole', ratePct(0.09975) === '9.975%' && ratePct(0.13) === '13%');
check('a credit is taxed the other way', taxOn(-500, 0.13) === -65 && invoiceMath(inv([2000, -500], 'ON')).total === 1695);
const paid = invoiceMath(inv([1000], 'ON', '', { paid: 300 }));
check('a deposit comes off after tax', paid.total === 1130 && paid.balance === 830);
check('both tax numbers print, where the province has its own', taxNumberLines({ taxNumber: '1', provTaxNumber: '2', province: 'QC' }).join('|') === 'GST/HST no. 1|QST no. 2' && taxNumberLines({ taxNumber: '1', provTaxNumber: '2', province: 'ON' }).length === 1);

// ---------- Paint ----------
const pb = structuredClone(ONTARIO_DEFAULTS);
const sfOf = (m2: number) => m2 / SF;
const both = run('wall', 200, 9, { sides: 2 });
const doors = Array.from({ length: 12 }, () => opening('door', 21, both.id));
const bothPage = page([both, ...doors]);
const bothTotals = pageTotals(bothPage.items, bothPage.defaultHeightM, true);
check('a door on a wall painted both sides comes off both faces: 3,600 − 504', near(sfOf(bothTotals.netWallM2), 3096, 0.1), sfOf(bothTotals.netWallM2).toFixed(1));
const total = (g: { totalPrice: number }[]) => g.reduce((s, x) => s + x.totalPrice, 0);
check('…and the rooms still add up to the quote', near(total(computeGroups([bothPage], pb, 'room', String, [])), computeQuote(bothTotals, pb).totalPrice));
const code = { id: 'p1', code: 'PT-1', product: '', colour: '', sheen: '' } as any;
const coded = withPaintCode(run('wall', 225, 8), 'p1');
const codedPage = page([coded, ...Array.from({ length: 12 }, () => opening('door', 21, null))]);
const codedTotals = pageTotals(codedPage.items, codedPage.defaultHeightM, true);
const groups = computeGroups([codedPage], pb, 'code', String, [code]);
check('doors not placed on a wall still come off the paint code: 1,800 − 252', near(groups.find((g) => g.id === 'code-p1')!.walls.qty, 1548, 0.1), groups.map((g) => `${g.title} ${g.walls.qty.toFixed(0)}`).join(', '));
check('…the proposal says so, the total holds and the paint order matches', scopeLines(computeQuote(codedTotals, pb), pb, groups, []).some((l) => /1,548 SF/.test(l)) && near(total(groups), computeQuote(codedTotals, pb).totalPrice) && near(paintOrder(groups, [code], pb).reduce((s, l) => s + l.gallons, 0), computeQuote(codedTotals, pb).totalGallons, 0.001));
const simple = { ...pb, wallPricingMode: 'simple' as const, simpleWallRate: 4, overheadPct: 0.1 };
const plain = pageTotals([run('wall', 312.5, 8)], 8 * M, true);
check('a Simple rate is all-in: 2,500 sq ft at $4 is $10,000 with overhead on', near(computeQuote(plain, simple).totalPrice, 10000), computeQuote(plain, simple).totalPrice.toFixed(2));
check('…Good, Better and Best can’t differ there', new Set(priceOptions(plain, simple, [], [{ id: 'a', name: 'a', paintGrade: 'contractor', coats: 1, note: '' }, { id: 'b', name: 'b', paintGrade: 'premium', coats: 3, note: '' }] as any).map((o) => o.price.toFixed(2))).size === 1);
check('…and the crew still gets its hours', near(workOrder([page([run('wall', 312.5, 8)])], simple, String, []).total.hours, computeQuote(plain, pb).totalHours, 0.01));
const loaded = { ...pb, sundriesPct: 0.1, overheadPct: 0.15 };
const extra1000 = computeQuote({ ...plain, netWallM2: plain.netWallM2 + 1000 * SF }, loaded).totalPrice - computeQuote(plain, loaded).totalPrice;
check('an extra 1,000 sq ft costs what it would in the quote', near(unitPrices(loaded)[0].price * 1000, extra1000, 0.05), `${(unitPrices(loaded)[0].price * 1000).toFixed(2)} vs ${extra1000.toFixed(2)}`);

// ---------- a room whose walls are drawn too ----------
const types = starterTypes();
const r = room(20, 15);
const own = run('wall', 70, 8);
const wbook = structuredClone(WALLS_DEFAULTS);
const faces = (items: any[]) => walls.takeoff([page(itemsFor(wallsTool, items))], types, wbook).walls.reduce((s, q) => s + q.faceSF, 0);
check('room and its walls: 560 sq ft twice until the room’s are switched off', near(faces([r, own]), 1120, 0.1) && near(faces([{ ...r, wallsOff: true }, own]), 560, 0.1));
const bare = itemsFor(paintTool, [{ ...r, wallsOff: true }, own, opening('door', 21, r.id)]);
check('…Paint and the bid follow, and the floor stays', near(sfOf(pageTotals(bare, 8 * M, true).netWallM2), 560, 0.1) && near(quantities([page(bare)]).walls, 560, 0.1) && near(quantities([page(bare)]).floor, 300, 0.1));

// ---------- Walls & Ceilings ----------
const w20 = run('wall', 20, 8);
const studs = (deduct: boolean, min: number) => {
  const q = walls.takeoff([page([w20, opening('door', 21, w20.id)], deduct)], types, { ...wbook, minDeductSF: min }).walls[0];
  return Object.values(q.studs).reduce((s, x) => s + (x ?? 0), 0);
};
check('two studs beside a door, whatever is taken off the board: 16 + 2', studs(true, 0) === 18 && studs(true, 32) === 18 && studs(false, 0) === 18, [studs(true, 0), studs(true, 32), studs(false, 0)].join());

// ---------- Flooring & Tile ----------
const codes = starterCodes();
const id = (c: string) => codes.find((x) => x.code === c)!.id;
const fbook = structuredClone(FLOORING_DEFAULTS);
const tiled = run('tilewall', 15, 8);
const tileSF = (deduct: boolean) => floor.takeoff([page([tiled, opening('window', 15, tiled.id)], deduct)], codes, fbook).areas[0].areaSF;
check('a window comes off a tile wall: 120 − 15', near(tileSF(true), 105, 0.1) && near(tileSF(false), 120, 0.1));
const L: [number, number][] = [[0, 0], [20, 0], [20, 12], [12, 12], [12, 20], [0, 20]];
const odd = (shape: any) => floor.takeoff([page([withFloorCode(shape, id('CPT-1'))])], codes, fbook).areas[0]?.odd;
check('an L-shaped carpet is flagged, a plain (or turned) rectangle isn’t', odd(poly('floor', L)) === true && odd(rect('floor', 20, 15)) === false && odd(poly('floor', [[0, 0], [12, 16], [4, 22], [-8, 6]])) === false);

// ---------- General Contractor ----------
const gone = run('demowall', 10, 8);
check('a door comes off a wall to remove: 80 − 21', near(quantities([page([gone, opening('door', 21, gone.id)])]).demowall, 59, 0.1));
const trades = [{ id: 'paint', name: 'Paint', price: 5000, parts: () => [] }] as any;
const q0 = quantities([page([])]);
const bid = starterBid(['paint'] as any);
const withSub = (phase: string) => priceBid({ ...bid, lines: [...bid.lines, { ...newSub(), name: 'Painting', phase, budget: 4800 } as any] }, q0, trades, GC_DEFAULTS).twice;
const paintPhase = priceBid(bid, q0, trades, GC_DEFAULTS).lines.find((l) => l.id === 'trade:paint')!.phase;
check('a painting sub typed in next to the Paint tool asks “counted twice?”', withSub(paintPhase).includes('Painting') && withSub('other').length === 0, paintPhase);

// ---------- openings ----------
const size = (t: any, sf: number) => { const s = openingSizeFt({ openType: t, sfM2: sf * SF }); return `${s.w.toFixed(1)}x${s.h.toFixed(1)}`; };
check('a big door is wide, not tall', size('door', 21) === '3.0x7.0' && size('door', 112) === '16.0x7.0' && size('slider', 40) === '6.0x6.7' && size('window', 15) === '3.0x5.0', [size('door', 112), size('slider', 80)].join());

// ---------- Exterior ----------
const ejob = exteriorJob(), ebook = structuredClone(EXTERIOR_DEFAULTS);
const roof = () => withExterior(rect('roof', 50, 14), { pitch: 6 });
const warn = (items: any[], p: object = {}) => ext.roofWarnings(ext.takeoff([page(items)], { ...ejob, ...p }, ebook)).join(' | ');
check('gutters traced and ticked: asks', /counted twice/.test(warn([run('eave', 50), run('gutter', 50)], { eaveGutters: true })) && !/twice/.test(warn([run('eave', 50)], { eaveGutters: true })) && !/twice/.test(warn([run('gutter', 50)], { eaveGutters: true })));
check('four walls traced one by one: says the corners are missing', /corner posts/.test(warn([44, 26, 44, 26].map((ft) => run('siding', ft, 18)))) && !/corner posts/.test(warn([run('siding', 44, 18)])));
check('a gable roof with no rakes: says so', /No rakes/.test(warn([roof(), run('eave', 50)])) && !/No rakes/.test(warn([roof(), run('eave', 50), run('rake', 14)])) && !/No rakes/.test(warn([roof(), run('eave', 50), run('hip', 14)])));
const ice = ext.takeoff([page([roof(), run('valley', 10)])], { ...ejob, iceRule: 'none' as const }, ebook).iceSF;
check('“None at the eaves” keeps the valley’s membrane', ice > 30, ice.toFixed(1));

// ---------- Concrete & Masonry ----------
const cjob = concreteJob(), cbook = structuredClone(CONCRETE_DEFAULTS);
const cuts = (l: number, w: number) => conc.takeoff([page([withType(rect('slab', l, w), cjob.slabs.find((s) => s.code === 'S-3')!.id)])], cjob, cbook).slabs[0].jointFt;
check('a 60 × 4 walk is cut across every 8 ft', near(cuts(60, 4), 26, 0.5) && near(cuts(100, 4), 46, 0.5), `${cuts(60, 4).toFixed(1)}, ${cuts(100, 4).toFixed(1)}`);
const brick = { ...newUnit(cjob.units), price: 1.1, ...kindRates('brick') };
const bj = { ...cjob, units: [...cjob.units, brick] };
const bt = conc.takeoff([page([withType(run('masonwall', 125, 8), brick.id)])], bj, cbook).units[0];
check('a block type switched to Brick is brick: 1,000 sq ft is 6,750', near(bt.units, 6750, 1) && brick.tieSqFt > 0 && brick.perBag === 41 && brick.price === 1.1, bt.units);

// ---------- Electrical ----------
const ej = electricalJob(), elb = structuredClone(ELECTRICAL_DEFAULTS);
const pipeWire = ej.wires.find((w) => w.code === 'W-6')!;
const rec = ej.devices.find((d) => d.system !== 'low' && d.system !== 'gear' && d.drops > 0 && !d.wire)!;
const circuit = (wire?: string) => withElectrical(run('circuit', 200), wire ? { wire } : {});
const eWarn = (items: any[], j = ej) => elec.electricalWarnings(elec.takeoff([page(items)], j, elb), j).join(' | ');
const recs = withElectrical(count(20), { device: rec.id });
check('circuits in pipe, drops left on cable: says so', eWarn([recs, circuit(pipeWire.id)]).includes('W-6') && /Drop wire/.test(eWarn([recs, circuit(pipeWire.id)])) && !/Drop wire/.test(eWarn([recs, circuit()])));
const free = { ...ej, breakers: ej.breakers.map((b) => ({ ...b, price: 0 })) };
check('a breaker with no price is named', /Breaker .*no price/.test(eWarn([recs, withElectrical(run('homerun', 40), {})], free)) && !/Breaker/.test(eWarn([recs, withElectrical(run('homerun', 40), {})])));

// ---------- HVAC ----------
const hj = hvacJob(), hb = structuredClone(HVAC_DEFAULTS);
const duct = (size: number[], tag: object = {}) => withHvac(run('supplyduct', 50), { size, ...tag } as any);
const hWarn = (size: number[], j: any = hj) => hvac.hvacWarnings(hvac.takeoff([page([duct(size)])], j, hb), j).join(' | ');
check('100 typed as inches, and 24x12 typed as millimetres, are both questioned', /over 8 ft/.test(hWarn([100])) && /under 3 in/.test(hWarn([24 / 25.4, 12 / 25.4], { ...hj, sizeUnit: 'mm' })) && !/over 8|under 3/.test(hWarn([24, 12]) + hWarn([4])));
const lining = (make: string) => {
  const j: any = { ...hj, make, condition: 'hard' };
  return hvac.estimate(hvac.takeoff([page([duct([24, 12], { insul: 'liner' })])], j, hb), j, hb).scopes.flatMap((s) => s.labour).find((l) => l.task === 'Line duct')!.hours;
};
check('lining duct in your own shop isn’t slowed by the site', near(lining('shop') * hb.slow.hard, lining('buy'), 0.01) && lining('buy') > lining('shop'), `${lining('shop').toFixed(2)} h, ${lining('buy').toFixed(2)} h`);

// ---------- printed small numbers ----------
check('small amounts keep their decimals', qtyText(0.29) === '0.29' && qtyText(1200.4) === '1,200' && qtyText(3) === '3' && rateText(0.1) === '0.10' && priceEach(0.184) === '$0.184' && priceEach(12.5) === '$12.50');

console.log(fails ? `\n${fails} FAILED` : '\nALL PASS');
process.exit(fails ? 1 : 0);
