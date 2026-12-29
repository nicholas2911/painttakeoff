// The sample house priced in every trade with our example prices (the grey
// "e.g." ones), to hold against what real businesses charge.
//   node ts-run.mjs market-check.ts        node ts-run.mjs market-check.ts lines
import * as walls from '../app/src/tools/walls/estimate';
import { WALLS_DEFAULTS } from '../app/src/tools/walls/priceBook';
import { starterTypes } from '../app/src/tools/walls/wallTypes';
import * as electrical from '../app/src/tools/electrical/estimate';
import { ELECTRICAL_DEFAULTS } from '../app/src/tools/electrical/priceBook';
import * as elJob from '../app/src/tools/electrical/job';
import * as plumbing from '../app/src/tools/plumbing/estimate';
import { PLUMBING_DEFAULTS } from '../app/src/tools/plumbing/priceBook';
import * as plJob from '../app/src/tools/plumbing/job';
import * as hvac from '../app/src/tools/hvac/estimate';
import { HVAC_DEFAULTS } from '../app/src/tools/hvac/priceBook';
import * as hvJob from '../app/src/tools/hvac/job';
import * as concrete from '../app/src/tools/concrete/estimate';
import { CONCRETE_DEFAULTS } from '../app/src/tools/concrete/priceBook';
import * as coJob from '../app/src/tools/concrete/job';
import * as exterior from '../app/src/tools/exterior/estimate';
import { EXTERIOR_DEFAULTS } from '../app/src/tools/exterior/priceBook';
import * as exJob from '../app/src/tools/exterior/job';
import * as flooring from '../app/src/tools/flooring/estimate';
import { FLOORING_DEFAULTS } from '../app/src/tools/flooring/priceBook';
import { starterCodes } from '../app/src/tools/flooring/floorCodes';
import { addTotals, computeQuote, NO_TOTALS, pageTotals } from '../app/src/tools/paint/quote';
import { ONTARIO_DEFAULTS } from '../app/src/tools/paint/priceBook';
import { priceBid, quantities } from '../app/src/tools/gc/price';
import { GC_DEFAULTS } from '../app/src/tools/gc/priceBook';
import { newAllowance, starterBid } from '../app/src/tools/gc/bid';
import * as house from './sample-house';

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const lines = process.argv.includes('lines');
const $ = (x: number) => `$${Math.round(x).toLocaleString('en-CA')}`;
const show = (name: string, e: Any, extra = '') => {
  console.log(`\n## ${name}: ${$(e.price)}  (materials ${$(e.materialCost)}, labour ${e.labourHours.toFixed(1)} h ${$(e.labourCost)}) ${extra}`);
  for (const s of e.scopes) {
    console.log(`   ${s.name}: ${$(s.price)}  [${s.qty}]  ${s.labourHours.toFixed(1)} h`);
    if (lines) {
      for (const m of s.materials) console.log(`        ${m.item ?? m.name}  ${+(m.qty).toFixed(1)} ${m.unit}  ${$(m.cost)}`);
      for (const l of s.labour) console.log(`        · ${l.task}  ${+(l.qty).toFixed(1)} ${l.unit}  ${l.hours.toFixed(1)} h`);
    }
  }
};
const byCode = (list: readonly Any[]) => (c: string) => { const x = list.find((y) => y.code === c); if (!x) throw new Error(`no ${c}`); return x.id as string; };

const paintTotals = house.paintPages().map((p: Any) => pageTotals(p.items, p.defaultHeightM, p.deduct)).reduce(addTotals, NO_TOTALS);
for (const [what, over] of [['repaint, 2 coats', {}], ['new drywall, primer + 2 coats', { coats: 3 }]] as const) {
  const q = computeQuote(paintTotals, { ...ONTARIO_DEFAULTS, doorsFrames: true, ...over });
  const sf = (m2: number) => Math.round(m2 * 10.7639);
  console.log(`\n## Paint (${what}): ${$(q.totalPrice)}  ${q.totalHours.toFixed(1)} h, ${q.totalGallons.toFixed(1)} gal`);
  console.log(`   walls ${Math.round(q.netWallSF)} sf ${$(q.walls.price)}; ceilings ${sf(paintTotals.ceilingM2)} sf ${$(q.ceilings.price)}; base ${Math.round(paintTotals.trimM * 3.28084)} ft ${$(q.trim.price)}; ${paintTotals.doorCount} doors ${paintTotals.windowCount} windows ${$(q.items.price)}; floor ${sf(paintTotals.floorM2)} sf`);
  if (lines) console.log(q.warnings);
}

const types = starterTypes();
const wt = walls.takeoff(house.wallPages('wt-b', 'wt-a'), types, WALLS_DEFAULTS);
show('Walls & Ceilings', walls.estimate(wt, WALLS_DEFAULTS));
if (lines) console.log(JSON.stringify(wt.walls.map((x: Any) => [x.type.name, x.runFt, x.faceSF, x.boardSF, x.insulSF])));

const codes = starterCodes();
const fp = house.floorPages({ plank: 'fc-lvp', tile: 'fc-t1', wall: 'fc-t2' });
show('Flooring & Tile', flooring.estimate(flooring.takeoff(fp, codes, FLOORING_DEFAULTS), FLOORING_DEFAULTS));

const ex = exJob.starterJob();
show('Exterior', exterior.estimate(exterior.takeoff(house.exteriorPages(), ex, EXTERIOR_DEFAULTS), ex, EXTERIOR_DEFAULTS));

const el = { ...elJob.starterJob(), permit: 253 };
show('Electrical', electrical.estimate(electrical.takeoff(house.electricalPages(byCode(el.devices), byCode(el.wires)), el, ELECTRICAL_DEFAULTS, 2.44), el, ELECTRICAL_DEFAULTS));

for (const all of [true, false]) {
  const pl = plJob.starterJob();
  if (!all) pl.fixtures = pl.fixtures.map((f: Any) => ({ ...f, supplied: true }));
  show(all ? 'Plumbing, everything' : 'Plumbing, rough-in and setting only', plumbing.estimate(plumbing.takeoff(house.plumbingPages(byCode(pl.fixtures), byCode(pl.pipes), all), pl, 2.44), pl, PLUMBING_DEFAULTS));
}

const hv = hvJob.starterJob();
show('HVAC', hvac.estimate(hvac.takeoff(house.hvacPages(byCode(hv.items)), hv, HVAC_DEFAULTS), hv, HVAC_DEFAULTS));

const thin = { ...hv, heavier: -1 };
show('HVAC, house duct', hvac.estimate(hvac.takeoff(house.hvacPages(byCode(hv.items)), thin, HVAC_DEFAULTS), thin, HVAC_DEFAULTS));

const co = coJob.starterJob();
const pour = (book: Any) => concrete.estimate(concrete.takeoff(house.concretePages(), co, book), co, book);
show('Concrete & Masonry', pour(CONCRETE_DEFAULTS));

// What a change to a doubtful example would do.
console.log('\n## What if');
for (const f of [6.5, 10, 13, 16, 20]) {
  const e = pour({ ...CONCRETE_DEFAULTS, formSfHr: { ...CONCRETE_DEFAULTS.formSfHr, wall: f } });
  const w = e.scopes.find((s: Any) => /walls/i.test(s.name))!;
  console.log(`   wall forms ${f} sf/h: job ${$(e.price)}, wall $${(w.price / 146).toFixed(0)}/ft, $${(w.price / 1168).toFixed(1)}/sf`);
}
for (const [hang, ceil, fin] of [[4, 3, 100], [2.5, 1.7, 100], [2.5, 1.7, 70], [2, 1.5, 60], [1.5, 1.2, 60]]) {
  const b = { ...WALLS_DEFAULTS, hangWallPerHr: hang, hangCeilingPerHr: ceil, finishSFHr: { ...WALLS_DEFAULTS.finishSFHr, 4: fin } };
  const e = walls.estimate(walls.takeoff(house.wallPages('wt-b', 'wt-a'), types, b), b);
  const d = e.scopes.filter((s: Any) => /board|finish/i.test(s.name)).reduce((s: number, x: Any) => s + x.price, 0);
  console.log(`   drywall ${hang}/${ceil} boards, ${fin} sf/h: job ${$(e.price)}, drywall $${(d / 3773.7).toFixed(2)}/sf`);
}

// The general contractor: our trades, its own site costs, and what no tool prices.
const price = (id: string, name: string, p: number): Any => ({ id, name, price: p, open() {}, parts: () => [], priceFor: () => null });
const all = plJob.starterJob();
const trades = [
  price('paint', 'Paint', computeQuote(paintTotals, { ...ONTARIO_DEFAULTS, doorsFrames: true, coats: 3 }).totalPrice), price('walls', 'Walls', walls.estimate(wt, WALLS_DEFAULTS).price),
  price('flooring', 'Flooring', flooring.estimate(flooring.takeoff(fp, codes, FLOORING_DEFAULTS), FLOORING_DEFAULTS).price), price('exterior', 'Exterior', exterior.estimate(exterior.takeoff(house.exteriorPages(), ex, EXTERIOR_DEFAULTS), ex, EXTERIOR_DEFAULTS).price),
  price('electrical', 'Electrical', electrical.estimate(electrical.takeoff(house.electricalPages(byCode(el.devices), byCode(el.wires)), el, ELECTRICAL_DEFAULTS, 2.44), el, ELECTRICAL_DEFAULTS).price),
  price('plumbing', 'Plumbing', plumbing.estimate(plumbing.takeoff(house.plumbingPages(byCode(all.fixtures), byCode(all.pipes), true), all, 2.44), all, PLUMBING_DEFAULTS).price),
  price('hvac', 'HVAC', hvac.estimate(hvac.takeoff(house.hvacPages(byCode(hv.items)), thin, HVAC_DEFAULTS), thin, HVAC_DEFAULTS).price), price('concrete', 'Concrete', pour(CONCRETE_DEFAULTS).price),
];
const bid = starterBid(trades.map((t) => t.id));
bid.weeks = 24;
// Not priced by any tool, so taken from published prices or assumed.
for (const [name, phase, amount] of [['Digging, hauling, backfill', 'structure', 22000], ['Drainage and waterproofing', 'structure', 6900], ['Lumber framing, floor and roof', 'structure', 50700], ['Windows and doors, supplied (assumed)', 'openings', 12000], ['Cabinets and counters, supplied (assumed)', 'cabinets', 12000]] as const)
  bid.lines.push({ ...newAllowance(), name, phase, amount, markup: true });
const b = priceBid(bid, quantities(house.paintPages().map((p: Any) => ({ ...p, items: p.items.filter((m: Any) => m.openType !== 'slider') }))), trades, GC_DEFAULTS);
console.log(`\n## General Contractor: ${$(b.price)} = ${$(b.price / 1268)}/sf of 1,268; costs ${$(b.cost)}, contingency ${$(b.contingency)}, overhead ${$(b.overhead)}, profit ${$(b.profit)}; overhead + profit = ${((b.overhead + b.profit) / b.cost * 100).toFixed(1)}% of cost`);
for (const l of b.lines) console.log(`   ${l.name}: ${$(l.cost)} ${l.qty}`);
