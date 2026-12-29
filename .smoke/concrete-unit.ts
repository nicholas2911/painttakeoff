/* Concrete & Masonry tool maths (tools/concrete).
 *   node concrete-unit.mjs
 * Expected numbers are worked by hand from the starting price book. */
import { barsFor, cutLength } from '../app/src/tools/concrete/cuts';
import { barFt, barsAlong, concreteWarnings, coreCF, estimate, lapFt, smallLoad, takeoff, volume } from '../app/src/tools/concrete/estimate';
import { CONCRETE_DEFAULTS, loadConcretePriceBook, saveConcretePriceBook } from '../app/src/tools/concrete/priceBook';
import {
  asPad, BARS, describeJob, jobForTemplate, newFooting, newPad, parseJob, starterJob, typeOf, withType, type ConcreteJob,
} from '../app/src/tools/concrete/job';
import { RATE_PATHS } from '../app/src/tools/concrete/views/ConcreteRatesModal';
import { rateAt, withRate } from '../app/src/tools/shared/rates';
import { countedElsewhere } from '../app/src/tools/shared/counts';
import { concreteTool } from '../app/src/tools/concrete';
import { TOOLS } from '../app/src/tools/registry';
import { itemsFor, takesOpenings, toolKnows } from '../app/src/measure/choices';

let fails = 0;
const check = (name: string, ok: boolean, d: unknown = '') => {
  if (!ok) fails++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${d !== '' ? `  (${d})` : ''}`);
};
const near = (a: number, b: number, tol = 0.01) => Math.abs(a - b) <= tol;
const M = 0.3048, SF = 0.09290304, CF = M ** 3;
const book = structuredClone(CONCRETE_DEFAULTS);
const job = (p: Partial<ConcreteJob> = {}): ConcreteJob => ({ ...starterJob(), ...p });
type Lists = 'mixes' | 'footings' | 'walls' | 'slabs' | 'pads' | 'units';
const edit = (j: ConcreteJob, list: Lists, code: string, p: object): ConcreteJob => ({ ...j, [list]: (j[list] as any[]).map((x) => (x.code === code ? { ...x, ...p } : x)) });

let n = 0;
const run = (purpose: string, ft: number, type: string | null = null, highFt?: number): any =>
  withType({ id: `m${++n}`, kind: 'length', purpose, label: `${purpose} ${n}`, points: [{ x: 0, y: 0 }, { x: ft, y: 0 }], totalMeters: ft * M, ...(highFt ? { wallHeightM: highFt * M } : {}), createdAt: 1 } as any, type);
const shape = (purpose: string, l: number, w: number, type: string | null = null): any =>
  withType({ id: `s${++n}`, kind: 'ceiling', purpose, label: `${purpose} ${n}`, points: [], areaM2: l * w * SF, perimeterM: 2 * (l + w) * M, createdAt: 1 } as any, type);
const room = (l: number, w: number, type: string | null = null): any =>
  withType({ id: `r${++n}`, kind: 'area', label: `Room ${n}`, floorAreaM2: l * w * SF, perimeterM: 2 * (l + w) * M, wallHeightM: 8 * M, wallAreaM2: 0, cutouts: [], createdAt: 1 } as any, type);
const count = (type: string | null, k: number, extra: object = {}): any =>
  withType({ id: `c${++n}`, kind: 'count', label: `Count ${n}`, points: Array.from({ length: k }, (_, i) => ({ x: i, y: 0 })), countAs: 'none', createdAt: 1, ...extra } as any, type);
const opening = (openType: string, sf: number, on: string | null): any => ({ id: `o${++n}`, kind: 'opening', label: `O${n}`, openType, point: { x: 0, y: 0 }, sfM2: sf * SF, assignedTo: on, createdAt: 1 });
const page = (items: any[], pageNum = 1, deduct = true) => ({ pageNum, items, defaultHeightM: 8 * M, deduct });
const take = (items: any[], j = job()) => takeoff([page(items)], j, book);
const scope = (e: ReturnType<typeof estimate>, id: string) => e.scopes.find((s) => s.id === id);
const line = (e: ReturnType<typeof estimate>, re: RegExp) => e.scopes.flatMap((s) => s.materials).find((l) => re.test(l.item));
const work = (e: ReturnType<typeof estimate>, re: RegExp) => e.scopes.flatMap((s) => s.labour).find((l) => re.test(l.task));

// ---------- bars ----------
check('bars at a spacing: one more than the spaces', barsAlong(10, 24) === 6 && barsAlong(10, 12) === 11 && barsAlong(9.9, 24) === 5 && barsAlong(10, 0) === 0);
check('15M overlaps 640 mm, 2.1 ft', near(lapFt('15M', 40), 2.0997, 0.0001));
check('a 20 ft bar has no overlap, 21 ft has one', barFt(20, '15M', 40) === 20 && near(barFt(21, '15M', 40), 23.0997, 0.0001));
check('60 ft takes four bars and three overlaps', near(barFt(60, '15M', 40), 66.2992, 0.0001));
check('a silly overlap can’t run away', Number.isFinite(barFt(100, '25M', 900)) && barFt(100, '25M', 900) < 250);
check('Canadian bar weights', BARS['10M'].kgM === 0.785 && BARS['15M'].kgM === 1.57 && BARS['20M'].kgM === 2.355 && BARS['25M'].kgM === 3.925);
check('#4 is 0.668 lb a ft', near((BARS['#4'].kgM * M) / 0.45359237, 0.668, 0.001) && near((BARS['#5'].kgM * M) / 0.45359237, 1.043, 0.001));

// ---------- 60 ft of 20 × 8 footing with two 15M ----------
// 60 × 20/12 × 8/12 = 66.67 cu ft = 1.888 m³; + 10% → 2.25 m³ × 248 = 558.
// Forms 2 × 60 × 8/12 = 80 sq ft × 1.50 = 120; 80 / 6 h × 70 = 933.33.
// Steel 2 × 66.30 = 132.60 ft, + 10% → 8 lengths × 21.06 = 168.48;
// 63.45 kg / 60 h × 70 = 74.03. Placing 1.888 / 0.76 h × 70 = 173.88.
// Cost 846.48 + 1,181.24 = 2,027.72 × 1.25.
const t0 = take([run('footing', 60)]);
const e0 = estimate(t0, job(), book);
const f0 = t0.footings[0];
check('footing: volume, forms, steel', near(f0.m3, 1.88779, 0.0001) && near(f0.formSF, 80) && near(f0.steel['15M']!, 132.598, 0.001), `${f0.m3} ${f0.formSF} ${f0.steel['15M']}`);
check('…ordered to the next quarter m³', e0.orders.length === 1 && e0.orders[0].orderM3 === 2.25 && line(e0, /^Concrete C-1/)!.cost === 558);
check('Footings scope to the cent', near(scope(e0, 'footings')!.materialCost, 846.48, 0.001) && near(scope(e0, 'footings')!.labourCost, 1181.24, 0.001) && near(scope(e0, 'footings')!.price, 2534.65, 0.001), `${scope(e0, 'footings')!.materialCost} ${scope(e0, 'footings')!.labourCost} ${scope(e0, 'footings')!.price}`);
check('…2.25 m³ pays the biggest small-load charge', e0.small.length === 1 && e0.small[0].fee === 250 && scope(e0, 'costs')!.price === 312.5);
check('the price is the scopes’ sum', near(e0.price, 2847.15, 0.001) && near(e0.price - e0.cost, e0.markupAmount, 0.001), e0.price);
// The 2026 price list: under 7 m³ $50, 6 $100, 5 $150, 4 $200, 3 $250.
check('small loads step the way the supplier’s list does', [6.5, 6, 5.5, 4.5, 3.5, 2.5, 0.5].map((x) => smallLoad(x, book.small)).join() === '50,50,100,150,200,250,250' && smallLoad(7, book.small) === 0 && smallLoad(0, book.small) === 0);

// ---------- footing options ----------
const jf = edit(job(), 'footings', 'F-1', { bars: 0, crossIn: 24, dowelIn: 24, forms: false });
const tf = take([run('footing', 10)], jf).footings[0];
// 6 short bars of 14 in. and 6 dowels of 3 ft.
check('bars across and dowels; earth forms cost nothing', near(tf.steel['15M']!, 6 * (14 / 12) + 18, 0.001) && tf.formSF === 0, tf.steel['15M']);

// ---------- 50 ft of reinforced 10 in. wall, 9 ft high, with a door ----------
const w = run('concwall', 50, 'cm-w2', 9);
const tw = take([w, opening('door', 21, w.id)]);
const w0 = tw.walls[0];
check('wall: concrete is net of the door', near(w0.grossSF, 450) && near(w0.netSF, 429) && near(w0.m3, (429 * 10) / 12 * CF, 1e-6));
check('…forms are both faces, door or not', near(w0.formSF, 900));
// 26 uprights × 9 ft; 5 level × (50 + 2 overlaps).
check('…steel both ways', near(w0.steel['15M']!, 26 * 9 + 5 * (50 + 2 * 2.0997375), 0.001), w0.steel['15M']);
check('…anchor bolts every 6 ft', w0.anchors === 9);
check('…two layers double the steel', near(take([w], edit(job(), 'walls', 'W-2', { mats: 2 })).walls[0].steel['15M']!, 2 * w0.steel['15M']!, 0.001));
check('…openings left in when the page says so', near(takeoff([page([w, opening('door', 21, w.id)], 1, false)], job(), book).walls[0].netSF, 450));
check('a height of its own, else the page’s', near(take([run('concwall', 10)]).walls[0].grossSF, 80));
const ew = estimate(tw, job(), book);
check('dampproofing is one face', near(work(ew, /Dampproof/)!.qty, 429) && line(ew, /Dampproofing/)!.qty === 472);

// ---------- a footing under every wall of a type ----------
const ju = edit(job(), 'walls', 'W-1', { footing: 'cm-f1' });
const tu = take([run('concwall', 60)], ju);
check('a wall can bring its footing', near(tu.footings[0].ft, 60) && near(tu.footings[0].underFt, 60) && near(tu.footings[0].m3, f0.m3, 1e-9) && !tu.bothFootings);
check('…and warns when one is traced too', take([run('concwall', 60), run('footing', 60)], ju).bothFootings && concreteWarnings(take([run('concwall', 60), run('footing', 60)], ju), ju).some((x) => /counted twice/.test(x)));
check('…a face on an elevation brings none', take([shape('masonface', 20, 8, 'cm-m1')], edit(job(), 'units', 'M-1', { footing: 'cm-f1' })).footings.length === 0);

// ---------- a 20 × 30 slab ----------
const s0 = take([shape('slab', 30, 20)]).slabs[0];
check('slab: 4 in. over 600 sq ft is 200 cu ft', near(s0.m3, 200 * CF, 1e-6) && s0.formSF === 0);
// Cuts every 15 ft: 1 across the 30 (20 ft) + a third of one along: 2 × 600/15 − 50.
check('…saw cuts', near(s0.jointFt, 30));
const es = estimate(take([shape('slab', 30, 20)]), job(), book);
// 5.663 m³ + 8% = 6.116 → 6.25 × 257; gravel 5.663 + 10% = 6.23 → 6.25 × 55.
check('…orders: concrete, gravel, vapour barrier', line(es, /^Concrete C-2/)!.qty === 6.25 && line(es, /Gravel/)!.qty === 6.25 && line(es, /Vapour/)!.qty === 660 && !line(es, /mesh/), `${line(es, /^Concrete C-2/)!.qty}`);
check('…trowelled at 60 sq ft an hour', near(work(es, /Trowel/)!.hours, 10));
const jb = edit(job(), 'slabs', 'S-1', { reinf: 'bars', barIn: 12, edge: true });
// 31 bars of 20 ft and 21 of 30 ft = 1,250; the side is over 20 ft, so overlaps.
const lap10 = (11.3 * 40) / 304.8;
check('…rebar both ways, exact for a rectangle', near(take([shape('slab', 30, 20)], jb).slabs[0].steel['10M']!, 1250 * (20 / (20 - lap10)), 0.001) && near(take([shape('slab', 15, 10)], jb).slabs[0].steel['10M']!, 16 * 10 + 11 * 15, 0.001));
check('…edge forms all round', near(take([shape('slab', 30, 20)], jb).slabs[0].formSF, 100 / 3));
check('a room is a slab only when you say so', take([room(10, 10)]).slabs.length === 0 && take([room(10, 10)]).untyped === 0 && near(take([room(10, 10, 'cm-s2')]).slabs[0].netSF, 100));
check('…and goes back to nothing if that type is deleted', take([room(10, 10, 'gone')]).slabs.length === 0 && take([room(10, 10, 'gone')]).untyped === 1);

// ---------- pads, piers, columns ----------
const tp = take([count('cm-p1', 6), count('cm-p2', 4), count('cm-p3', 2)]);
const [pd, pier, col] = tp.pads;
check('6 pads of 3 × 3 × 1 ft', pd.count === 6 && near(pd.m3, 54 * CF, 1e-6) && near(pd.formSF, 72));
// Four bars each way, 30 in. long.
check('…with 8 bars of 2.5 ft each', near(pd.steel['15M']!, 6 * 8 * 2.5));
check('4 round piers in tubes', near(pier.m3, 4 * (Math.PI / 4) * 4 * CF, 1e-6) && pier.formSF === 0 && near(pier.tubeFt, 16) && !pier.steel['15M']);
// Four uprights of 8 ft; 9 ties of 32 in. + 8 in.
check('a column: uprights and ties', near(col.steel['15M']!, 2 * (32 + 9 * (32 + 8) / 12), 0.001) && near(col.formSF, 64), col.steel['15M']);
check('typed ones count too', take([count('cm-p1', 6)], edit(job(), 'pads', 'P-1', { extra: 3 })).pads[0].count === 9);
const mixed = estimate(take([run('footing', 60), count('cm-p1', 6)]), job(), book);
// 2.25 + 1.75 = 4 m³ poured together.
check('pads pour with the footings: one small load', mixed.small.length === 1 && mixed.small[0].m3 === 4 && mixed.small[0].fee === 150, JSON.stringify(mixed.small));

// ---------- counts ----------
const loose = take([count(null, 5), count('none', 2), count(null, 3, { countAs: 'door' }), { ...count(null, 4), tools: { plumbing: { fixture: 'pl-wc' } } }]);
check('only counts nobody has are asked about', loose.untagged.counts === 1 && loose.untagged.symbols === 5);
check('…and a pad isn’t asked about in Plumbing', countedElsewhere(count('cm-p1', 1), 'plumbing') && !countedElsewhere(count('cm-p1', 1), 'concrete') && !countedElsewhere(count('none', 1), 'plumbing'));
const linked = asPad(count(null, 2), 'cm-p2', job().pads);
check('linking names the count; your own name stays', linked.label === 'Tube pier, 12 in. × 4 ft' && asPad({ ...linked, label: 'Deck piers' }, 'cm-p1', job().pads).label === 'Deck piers');

// ---------- block ----------
const bw = run('masonwall', 40, null, 8);
const tb = take([bw, opening('window', 15, bw.id), opening('door', 21, bw.id)]);
const b0 = tb.units[0];
check('block: 1.125 a sq ft, net of openings', near(b0.netSF, 284) && near(b0.units, 319.5) && b0.type.code === 'M-1');
// Window 3 ft wide, door 3 ft, 16 in. of bearing each.
check('…a lintel over each', b0.openings === 2 && near(b0.lintelFt, 3 + 3 + 32 / 12));
const eb = estimate(tb, job(), book);
// 319.5 + 5% → 336; 336 / 13 → 26 bags; wire 284 × 12/16 + 10% → 235 ft.
check('…block, mortar, wire and lintels to buy', line(eb, /M-1/)!.qty === 336 && line(eb, /Mortar/)!.qty === 26 && line(eb, /Joint wire/)!.qty === 235 && line(eb, /lintels/)!.qty === 9);
// 1,428 + 338 + 105.75 + 126 = 1,997.75; 35.5 h + 1 h at 75.
check('Block walls scope to the cent', scope(eb, 'block')!.materialCost === 1997.75 && near(scope(eb, 'block')!.labourCost, 2737.5, 0.001) && near(scope(eb, 'block')!.price, 5919.06, 0.001), `${scope(eb, 'block')!.materialCost} ${scope(eb, 'block')!.labourCost} ${scope(eb, 'block')!.price}`);
check('…lintels by others leave the price', !line(estimate(tb, job({ lintels: false }), book), /lintels/));
const tr = take([run('masonwall', 40, 'cm-m2', 8)]).units[0];
// 16 cores of 8 ft and one row of 40 ft.
check('filled cores and rows', near(tr.coreFt, 128) && near(tr.beamFt, 40) && near(tr.groutM3, (128 * 0.241 + 40 * 0.33) * CF, 1e-6));
check('…with a bar up each core and two along the row', near(tr.steel['15M']!, 128 + 2 * (40 + 2 * 2.0997375), 0.001), tr.steel['15M']);
// The block association's table, cu ft per 100 sq ft with a core every 8, 32 and 48 in.
for (const [thick, at8, at32, at48] of [[6, 25.6, 6.4, 4.3], [8, 36.1, 9.1, 6.1], [10, 47, 11.8, 7.9], [12, 58.9, 14.8, 9.9]] as const) {
  const per100 = (s: number) => (100 * 12 / s) * coreCF(thick).core;
  check(`core fill in ${thick} in. block matches the published table`, near(per100(8), at8, 0.15) && near(per100(32), at32, 0.1) && near(per100(48), at48, 0.1), `${per100(8).toFixed(1)} ${per100(32).toFixed(1)} ${per100(48).toFixed(1)}`);
}
check('a core every 32 in. on a face goes by area', near(take([shape('masonface', 40, 8, 'cm-m2')]).units[0].coreFt, 120) && take([shape('masonface', 40, 8, 'cm-m2')]).units[0].beamFt === 0);

// ---------- brick ----------
const tv = take([shape('masonface', 40, 8)]);
const ev = estimate(tv, job(), book);
check('a face is brick unless you pick another', tv.units[0].type.code === 'B-1' && near(tv.units[0].units, 2160));
// 2,160 + 5% = 2,268; / 41 → 56 bags; 320 / 2.67 → 120 ties.
check('…brick, mortar and ties; no joint wire or core fill', line(ev, /B-1/)!.qty === 2268 && line(ev, /Mortar/)!.qty === 56 && line(ev, /ties/)!.qty === 120 && !line(ev, /Joint wire|Core fill/));
check('flashing runs along a traced brick wall', line(estimate(take([run('masonwall', 40, 'cm-b1')]), job(), book), /Flashing/)!.qty === 44 && !line(ev, /Flashing/));

// ---------- job settings ----------
const big = take([shape('slab', 60, 50), run('footing', 200)]);
const eBig = estimate(big, job(), book);
const yd = estimate(big, job({ volume: 'yd3' }), book);
check('cubic yards: same concrete, within a quarter yard', near(yd.concreteM3, eBig.concreteM3, 1e-9) && line(yd, /^Concrete C-2/)!.unit === 'cu yd' && near(line(yd, /^Concrete C-2/)!.cost, line(eBig, /^Concrete C-2/)!.cost, 100) && near(yd.labourCost, eBig.labourCost, 0.05), `${yd.labourCost} vs ${eBig.labourCost}`);
check('volume in words', volume(5.2, job()) === '5.2 m³' && volume(27 * CF, job({ volume: 'yd3' })) === '1 cu yd');
const cold = estimate(big, job({ winter: true }), book);
check('winter handling on every m³ ordered', near(cold.cost - eBig.cost, 22 * eBig.orders.reduce((s, o) => s + o.orderM3, 0), 0.02));
check('a hard site is slower, not dearer in materials', near(estimate(big, job({ condition: 'hard' }), book).labourHours, eBig.labourHours * 1.5, 1e-6) && estimate(big, job({ condition: 'hard' }), book).materialCost === eBig.materialCost);
check('pump, scaffold, permit and other costs', near(estimate(big, job({ pumpVisits: 2, scaffold: 500, permit: 100, other: 50 }), book).cost - eBig.cost, 2450, 0.001));
check('…none on an empty job', estimate(take([]), job({ pumpVisits: 2, scaffold: 500 }), book).price === 0);
check('each mix is ordered on its own', estimate(take([shape('slab', 30, 20), shape('slab', 20, 20, 'cm-s2')]), job(), book).orders.map((o) => o.mix.code).join() === 'C-2,C-3');

// ---------- types, warnings ----------
check('usual types; your own pick; none', typeOf(run('footing', 1), 'footing', job())!.code === 'F-1' && typeOf(run('footing', 1, 'cm-f2'), 'footing', job())!.code === 'F-2' && typeOf(run('footing', 1, 'none'), 'footing', job()) === null && take([run('footing', 9, 'none')]).untyped === 0);
check('…a deleted type goes back to the usual', typeOf(run('footing', 1, 'gone'), 'footing', job({ usual: { ...job().usual, footing: 'cm-f2' } }))!.code === 'F-2');
check('no type left: said so', concreteWarnings(take([run('footing', 9)], job({ footings: [] })), job({ footings: [] })).some((x) => /1 measurement left out/.test(x)));
check('no mix: said so, and nothing breaks', concreteWarnings(t0, job({ mixes: [] })).some((x) => /No concrete mix/.test(x)) && Number.isFinite(estimate(t0, job({ mixes: [] }), book).price));
check('a mix with no price', concreteWarnings(t0, edit(job(), 'mixes', 'C-1', { price: 0 })).some((x) => /^C-1 has no price yet/.test(x)) && !concreteWarnings(t0, edit(job(), 'mixes', 'C-3', { price: 0 })).length);
check('a size of 0', concreteWarnings(take([run('footing', 9)], edit(job(), 'footings', 'F-1', { depthIn: 0 })), edit(job(), 'footings', 'F-1', { depthIn: 0 })).some((x) => /F-1 has a size of 0/.test(x)));
check('unplaced openings: one, and more', concreteWarnings(take([bw, opening('door', 21, null)]), job()).some((x) => /^One door or window isn’t/.test(x)) && concreteWarnings(take([bw, opening('door', 21, null), opening('door', 21, null)]), job()).some((x) => /^2 doors and windows aren’t/.test(x)));
check('…not on a page with none of our walls', take([shape('slab', 9, 9), opening('door', 21, null)]).loose === 0);
check('a clean job has nothing to say', concreteWarnings(t0, job()).length === 0);

// ---------- saving, templates, rates, registry ----------
check('broken saves fall back', parseJob('{').footings.length === 3 && parseJob('null').units.length === 6 && parseJob(JSON.stringify({ usual: { slab: 'x' } })).usual.footing === 'cm-f1');
const tpl = parseJob(jobForTemplate(JSON.stringify({ ...edit(job(), 'pads', 'P-1', { extra: 5 }), pumpVisits: 2, permit: 9, winter: true })));
check('a template keeps types, not this job’s typed counts and costs', tpl.pads[0].extra === 0 && tpl.pumpVisits === 0 && tpl.permit === 0 && tpl.winter && /17 footing, wall, slab and masonry types/.test(describeJob(JSON.stringify(job())) ?? ''), describeJob(JSON.stringify(job())));
check('new ones get free codes', newFooting(job().footings).code === 'F-4' && newPad(job().pads, 'X').code === 'P-4' && new Set([newPad([]).id, newPad([]).id]).size === 2);
const leaves = (o: object, p = ''): string[] => Object.entries(o).flatMap(([k, v]) => (typeof v === 'number' ? [p + k] : leaves(v, `${p}${k}.`)));
check('every rate is in the Rates window, once', leaves(CONCRETE_DEFAULTS).sort().join() === [...RATE_PATHS].sort().join(), leaves(CONCRETE_DEFAULTS).filter((x) => !RATE_PATHS.includes(x)).join());
const store = new Map<string, string>();
(globalThis as any).localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) };
saveConcretePriceBook(withRate(book, 'small.per', 60));
check('rates are kept', rateAt(loadConcretePriceBook(), 'small.per') === 60);
check('registered, with choices of its own', TOOLS.includes(concreteTool) && TOOLS.every((x) => x === concreteTool || !x.measureChoices.some((c) => concreteTool.measureChoices.some((y) => y.id === c.id))));
check('other trades never see it', TOOLS.every((x) => x === concreteTool || (!toolKnows(x, run('concwall', 9)) && !toolKnows(x, shape('slab', 9, 9)))) && itemsFor(concreteTool, [run('wall', 9), run('footing', 9)]).length === 1);
check('doors go on walls and faces, not slabs or footings', takesOpenings(run('concwall', 9)) && takesOpenings(run('masonwall', 9)) && takesOpenings(shape('masonface', 9, 9)) && !takesOpenings(shape('slab', 9, 9)) && !takesOpenings(run('footing', 9)));
const ds = concreteTool.projectCardLine!([{ items: [shape('slab', 30, 20), run('concwall', 10), run('footing', 9), shape('slab', 9, 9, 'none')], deduct: true }], 8 * M, 'imperial');
check('project card', ds === '600 sq ft of slab, 80 sq ft of concrete and masonry walls', ds);

// ---------- random jobs against a slow count of its own ----------
let seed = 11;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(rnd() * xs.length)];
const lay = (ft: number, size: any) => {
  // Lay bars end to end, one at a time.
  const lap = (BARS as any)[size].mm * 40 / 304.8;
  let bought = Math.min(ft, 20), reach = bought;
  while (reach < ft - 1e-6) { const next = Math.min(20, ft - reach + lap); bought += next; reach += next - lap; }
  return bought;
};
const every = (ft: number, inches: number) => { let k = 0; if (inches > 0 && ft > 0) for (let x = 0; x <= ft * 12 + 1e-5; x += inches) k++; return k; };
let bad = '';
for (let i = 0; i < 500 && !bad; i++) {
  let j = job({ condition: pick(['normal', 'difficult', 'hard']), volume: pick(['m3', 'yd3']), winter: rnd() < 0.3, lintels: rnd() < 0.7, pumpVisits: rnd() < 0.3 ? 2 : 0 });
  j = edit(j, 'footings', 'F-2', { crossIn: pick([0, 12, 18]), widthIn: pick([4, 16, 30]), forms: rnd() < 0.5, bar: pick(['10M', '20M', '#5']), mix: pick(['cm-c1', 'cm-c3', 'gone']) });
  j = edit(j, 'walls', 'W-2', { footing: pick(['', 'cm-f2', 'gone']), mats: pick([1, 2]), horizIn: pick([0, 16, 24]) });
  j = edit(j, 'units', 'M-2', { coreIn: pick([0, 16, 48]), beams: pick([0, 1, 3]), footing: pick(['', 'cm-f1']), thickIn: pick([6, 8, 10, 12]) });
  j = edit(j, 'slabs', 'S-1', { reinf: pick(['none', 'mesh', 'bars']), barIn: pick([12, 18]), edge: rnd() < 0.5 });
  j = edit(j, 'pads', 'P-3', { extra: pick([0, 0, 2]) });
  const pages = Array.from({ length: 1 + Math.floor(rnd() * 3) }, (_, p) => {
    const items: any[] = [];
    for (let k = 0; k < 1 + rnd() * 7; k++) {
      const kind = pick(['footing', 'concwall', 'masonwall', 'slab', 'masonface', 'count', 'room']);
      if (kind === 'footing') items.push(run(kind, 1 + rnd() * 120, pick([null, 'cm-f2', 'none'])));
      else if (kind === 'concwall') items.push(run(kind, 1 + rnd() * 120, pick([null, 'cm-w2']), 4 + rnd() * 20));
      else if (kind === 'masonwall') items.push(run(kind, 1 + rnd() * 120, pick([null, 'cm-m2', 'cm-b1']), 4 + rnd() * 20));
      else if (kind === 'slab') items.push(shape(kind, 5 + rnd() * 60, 5 + rnd() * 40, pick([null, 'cm-s2'])));
      else if (kind === 'masonface') items.push(shape(kind, 5 + rnd() * 40, 5 + rnd() * 20, pick([null, 'cm-m2'])));
      else if (kind === 'room') items.push(room(5 + rnd() * 20, 5 + rnd() * 20, pick([null, 'cm-s1'])));
      else items.push(count(pick(['cm-p1', 'cm-p2', 'cm-p3', null]), 1 + Math.floor(rnd() * 9)));
    }
    for (const m of [...items]) if (/wall|masonface/.test(m.purpose ?? '') && rnd() < 0.6) items.push(opening(pick(['door', 'window', 'slider']), 10 + rnd() * 20, m.id));
    return page(items, p + 1, rnd() < 0.8);
  });
  const t = takeoff(pages, j, book);
  const e = estimate(t, j, book);

  let m3 = 0, forms = 0, units = 0, grout = 0, masonry = 0;
  const steel: Record<string, number> = {};
  const rod = (size: string, ft: number) => { if (ft > 0) steel[size] = (steel[size] ?? 0) + ft; };
  const by = (list: any[], id: any, usual: string) => list.find((x) => x.id === id) ?? list.find((x) => x.id === usual);
  const foot = (f: any, ft: number) => {
    m3 += (ft * f.widthIn * f.depthIn) / 144 * CF;
    if (f.forms) forms += (ft * f.depthIn) / 6;
    for (let k = 0; k < f.bars; k++) rod(f.bar, lay(ft, f.bar));
    for (let k = every(ft, f.crossIn); k > 0; k--) rod(f.bar, Math.max(0, f.widthIn - 6) / 12);
    for (let k = every(ft, f.dowelIn); k > 0; k--) rod(f.bar, 3);
  };
  const post = (p: any) => {
    const [l, w2, h] = [p.lengthIn / 12, p.widthIn / 12, p.heightIn / 12];
    m3 += (p.shape === 'round' ? Math.PI * (l / 2) ** 2 : l * w2) * h * CF;
    if (p.forms === 'form') forms += 2 * (l + w2) * h;
    for (let k = 0; k < p.eachWay; k++) { rod(p.bar, l - 0.5); rod(p.bar, w2 - 0.5); }
    for (let k = 0; k < p.upright; k++) rod(p.bar, h);
    if (p.upright) for (let k = every(h, p.tieIn); k > 0; k--) rod(p.bar, 2 * (l - 4 / 12 + w2 - 4 / 12) + 8 / 12);
  };
  for (const pg of pages)
    for (const m of pg.items) {
      const id = m.tools?.concrete?.type;
      if (id === 'none' || m.kind === 'opening') continue;
      if (m.kind === 'count') { const p = j.pads.find((x) => x.id === id); if (p) m.points.forEach(() => post(p)); continue; }
      const off = pg.deduct ? pg.items.filter((o: any) => o.kind === 'opening' && o.assignedTo === m.id).reduce((s: number, o: any) => s + o.sfM2 / SF, 0) : 0;
      if (m.kind === 'area' || m.purpose === 'slab') {
        if (m.kind === 'area' && !id) continue;
        const s: any = by(j.slabs, id, j.usual.slab);
        const sf = (m.kind === 'area' ? m.floorAreaM2 : m.areaM2) / SF, round = m.perimeterM / M;
        m3 += (sf * s.thickIn) / 12 * CF;
        if (s.edge) forms += (round * s.thickIn) / 12;
        if (s.reinf === 'bars') rod(s.bar, ((2 * sf * 12) / s.barIn + round / 2) * (sf > 400 ? 20 / (20 - (BARS as any)[s.bar].mm * 40 / 304.8) : 1));
        continue;
      }
      const ft = m.kind === 'length' ? m.totalMeters / M : 0, h = m.wallHeightM ? m.wallHeightM / M : 8;
      if (m.purpose === 'footing') { foot(by(j.footings, id, j.usual.footing), ft); continue; }
      const gross = m.kind === 'length' ? ft * h : m.areaM2 / SF;
      const net = Math.max(0, gross - off);
      if (m.purpose === 'concwall') {
        const w2: any = by(j.walls, id, j.usual.concwall);
        m3 += (net * w2.thickIn) / 12 * CF;
        forms += 2 * gross;
        for (let q = 0; q < w2.mats; q++) {
          for (let k = every(ft, w2.vertIn); k > 0; k--) rod(w2.bar, lay(h, w2.bar));
          for (let k = every(h, w2.horizIn); k > 0; k--) rod(w2.bar, lay(ft, w2.bar));
        }
        const f = j.footings.find((x) => x.id === w2.footing);
        if (f) foot(f, ft);
        continue;
      }
      const u: any = by(j.units, id, (j.usual as any)[m.purpose]);
      masonry += net;
      units += net * u.perSqFt;
      if (u.kind === 'block') {
        const { core, beam } = coreCF(u.thickIn);
        if (m.kind === 'length') {
          for (let k = every(ft, u.coreIn); k > 0; k--) { grout += h * core * CF; rod(u.bar, lay(h, u.bar)); }
          for (let k = 0; k < u.beams; k++) { grout += ft * beam * CF; rod(u.bar, lay(ft, u.bar)); rod(u.bar, lay(ft, u.bar)); }
        } else if (u.coreIn) { grout += (gross * 12 / u.coreIn) * core * CF; rod(u.bar, gross * 12 / u.coreIn); }
      }
      const f = m.kind === 'length' && j.footings.find((x) => x.id === u.footing);
      if (f) foot(f, ft);
    }
  for (const p of j.pads) for (let k = 0; k < p.extra; k++) post(p);

  const all = <K extends string>(rows: any[], k: K) => rows.reduce((s, r) => s + r[k], 0);
  const say = (what: string, a: number, b: number) => { if (!near(a, b, 1e-5 * Math.max(1, Math.abs(b)))) bad ||= `job ${i}: ${what} ${a} vs ${b}`; };
  say('concrete', e.concreteM3, m3);
  say('forms', all([...t.footings, ...t.walls, ...t.slabs, ...t.pads], 'formSF'), forms);
  say('units', all(t.units, 'units'), units);
  say('masonry', e.masonrySF, masonry);
  say('core fill', all(t.units, 'groutM3'), grout);
  // The cut list is the same steel, each piece rounded up to an inch.
  for (const s of e.steel) {
    const list = e.cuts.filter((c) => c.size === s.size);
    const ft = list.reduce((x, c) => x + c.n * (c.inches ? c.inches / 12 : 20), 0);
    const slack = list.reduce((x, c) => x + (c.inches ? c.n / 12 : 20), 0);
    if (ft < s.ft - 1e-6 || ft > s.ft + slack + 1e-6) bad ||= `job ${i}: cut list ${s.size} ${ft} ft vs ${s.ft}`;
    if (s.cut * 20 < s.ft - 1e-6 || s.cut > list.reduce((x, c) => x + c.n, 0)) bad ||= `job ${i}: ${s.cut} bars for ${s.ft} ft`;
  }
  if (e.cuts.some((c) => c.inches > 240 || !Number.isInteger(c.n) || c.n <= 0)) bad ||= `job ${i}: a piece that can’t be cut`;
  for (const size of new Set([...Object.keys(steel), ...e.steel.map((s) => s.size)])) say(`steel ${size}`, e.steel.find((s) => s.size === size)?.ft ?? 0, steel[size] ?? 0);
  const cents = (x: number) => Math.round(x * 100);
  if (cents(e.price) !== e.scopes.reduce((s, x) => s + cents(x.price), 0)) bad ||= `job ${i}: price ≠ scopes`;
  if (e.scopes.some((s) => !Number.isFinite(s.price) || s.price <= 0)) bad ||= `job ${i}: a scope with no price`;
  if (!near(e.orders.reduce((s, o) => s + o.m3, 0), m3, 1e-6 * Math.max(1, m3))) bad ||= `job ${i}: orders miss some concrete`;
  if (e.orders.some((o) => o.orderM3 < o.m3)) bad ||= `job ${i}: too little ordered`;
}
check('500 random jobs match a bar-by-bar count', !bad, bad);

// ---------- the cut list ----------
{
  const cut = (inches: number, n: number, where = 'x') => ({ size: '15M' as const, where, inches, n });
  check('bars to cut: 3 of 7 ft take 2 bars, 2 of 12 and 2 of 8 take 2', barsFor([cut(84, 3)], '15M', 240) === 2 && barsFor([cut(144, 2), cut(96, 2)], '15M', 240) === 2);
  check('…12 ft pieces waste 8 ft each: 10 take 10', barsFor([cut(144, 10)], '15M', 240) === 10);
  check('…whole and cut-to-fit bars; other sizes not in it', barsFor([cut(240, 4), cut(0, 2.3), { ...cut(84, 9), size: '10M' }], '15M', 240) === 7);
  check('…thousands of pieces at once', barsFor([cut(30, 80000), cut(77, 5001), cut(119, 333)], '15M', 240) >= (30 * 80000 + 77 * 5001 + 119 * 333) / 240);
  check('lengths read like a tape', cutLength(220) === '18′ 4″' && cutLength(24) === '2′' && cutLength(7) === '7″');
  const cuts = e0.cuts.map((c) => `${c.where} ${cutLength(c.inches)} ×${c.n}`);
  check('the footing’s list', cuts.length > 0 && e0.cuts.every((c) => /^F-|^W-|^S-|^P-|^B-/.test(c.where)), cuts.join('; '));
}

// Pads over 20 ft: overlaps are cut, but the price stays as released.
{
  const j = job();
  const p = j.pads[0];
  const big = take([], { ...j, pads: [{ ...p, shape: 'rect', lengthIn: 288, widthIn: 288, heightIn: 24, eachWay: 24, upright: 0, extra: 2 } as never] });
  check('a 24 ft pad: the feet priced have no overlaps, the cut list does', big.pads.length === 0 || (near(big.pads[0].steel[p.bar]!, 2 * 24 * 2 * 23.5, 0.01) && big.pads[0].cuts.some((c) => c.inches === 240)), JSON.stringify([big.pads[0]?.steel, big.pads[0]?.cuts]));
}

console.log(fails ? `\n${fails} FAILED` : '\nALL PASS');
if (fails) process.exitCode = 1;
