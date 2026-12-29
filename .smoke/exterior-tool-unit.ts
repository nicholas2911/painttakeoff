/* Exterior tool maths (tools/exterior): siding, soffit, gutters, roofing.
 * (exterior-unit.ts is Paint's outside work.)
 *   node exterior-tool-unit.mjs
 * Expected numbers are worked by hand from the starting price book. */
import { aroundFt, estimate, iceCourses, roofWarnings, steepness, takeoff } from '../app/src/tools/exterior/estimate';
import { cornersOf, distanceTo, hipFactor, legsOf, slopeFactor, slopingSidesFt } from '../app/src/tools/exterior/geometry';
import { EXTERIOR_DEFAULTS, loadExteriorPriceBook, saveExteriorPriceBook } from '../app/src/tools/exterior/priceBook';
import { describeJob, jobForTemplate, parseJob, starterJob, withExterior, type ExteriorJob } from '../app/src/tools/exterior/job';
import { RATE_PATHS } from '../app/src/tools/exterior/views/ExteriorRatesModal';
import { rateAt, withRate } from '../app/src/tools/shared/rates';
import { exteriorTool } from '../app/src/tools/exterior';
import { paintTool } from '../app/src/tools/paint';
import { wallsTool } from '../app/src/tools/walls';
import { gcTool } from '../app/src/tools/gc';
import { TOOLS, setActiveTool, setToolsInUse } from '../app/src/tools/registry';
import { itemsFor, listSections, takesOpenings, toolKnows } from '../app/src/measure/choices';
import { pageTotals } from '../app/src/tools/paint/quote';
import { quantities } from '../app/src/tools/gc/price';
import { takeoff as wallsTakeoff } from '../app/src/tools/walls/estimate';
import { WALLS_DEFAULTS } from '../app/src/tools/walls/priceBook';
import { starterTypes } from '../app/src/tools/walls/wallTypes';

let fails = 0;
const check = (name: string, ok: boolean, d: unknown = '') => {
  if (!ok) fails++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${d !== '' ? `  (${d})` : ''}`);
};
const near = (a: number, b: number, tol = 0.01) => Math.abs(a - b) <= tol;
const M = 0.3048;
const M2 = 0.09290304;
const PT = 2; // page points per foot
const book = structuredClone(EXTERIOR_DEFAULTS);
const job = (p: Partial<ExteriorJob> = {}): ExteriorJob => ({ ...starterJob(), ...p });

type Pt = [number, number];
let n = 0;
const pts = (c: Pt[]) => c.map(([x, y]) => ({ x: x * PT, y: y * PT }));
const len = (c: Pt[]) => c.slice(1).reduce((s, p, i) => s + Math.hypot(p[0] - c[i][0], p[1] - c[i][1]), 0);
/** A run through these corners, feet. */
const run = (purpose: string, c: Pt[], heightFt?: number): any => ({
  id: `m${++n}`, kind: 'length', purpose, label: `${purpose} ${n}`, points: pts(c), totalMeters: len(c) * M,
  ...(heightFt ? { wallHeightM: heightFt * M } : {}), createdAt: 1,
});
const shape = (purpose: string, c: Pt[], tag: { product?: string; pitch?: number } = {}): any => {
  let a = 0;
  c.forEach((p, i) => { const q = c[(i + 1) % c.length]; a += p[0] * q[1] - q[0] * p[1]; });
  const m: any = {
    id: `m${++n}`, kind: 'ceiling', purpose, label: `${purpose} ${n}`, points: pts(c), areaM2: (Math.abs(a) / 2) * M2, perimeterM: len([...c, c[0]]) * M, createdAt: 1,
  };
  return withExterior(m, tag);
};
const opening = (type: 'door' | 'window' | 'slider', sf: number, on: string | null): any => ({
  id: `o${++n}`, kind: 'opening', label: `O${n}`, openType: type, point: { x: 0, y: 0 }, sfM2: sf * M2, assignedTo: on, createdAt: 1,
});
const page = (items: any[], deduct = true) => ({ pageNum: 1, items, defaultHeightM: 8 * M, deduct });
const line = (e: ReturnType<typeof estimate>, re: RegExp) => e.scopes.flatMap((s) => s.materials).find((l) => re.test(l.item));
const work = (e: ReturnType<typeof estimate>, re: RegExp) => e.scopes.flatMap((s) => s.labour).find((l) => re.test(l.task));
const scope = (e: ReturnType<typeof estimate>, id: string) => e.scopes.find((s) => s.id === id);

// ---------- geometry ----------
check('6/12 is 1.118 × the plan, 12/12 is 1.414', near(slopeFactor(6), 1.118, 0.0005) && near(slopeFactor(12), Math.SQRT2, 1e-9));
// A 12/12 hip: 12 in. of common run is √2 ft on the plan and √3 ft on the roof.
check('a hip at 12/12 is √3 ft for √2 ft on the plan', near(Math.SQRT2 * hipFactor(12), Math.sqrt(3), 1e-9));
check('flat changes nothing', slopeFactor(0) === 1 && hipFactor(0) === 1);
const box: Pt[] = [[0, 0], [40, 0], [40, 30], [0, 30], [0, 0]];
const c1 = cornersOf(pts(box), 140);
check('a closed box has 4 outside corners', c1.outside === 4 && c1.inside === 0 && c1.closed, JSON.stringify(c1));
const back = cornersOf(pts([...box].reverse()), 140);
check('…whichever way it is traced', back.outside === 4 && back.inside === 0);
const ell: Pt[] = [[0, 0], [40, 0], [40, 20], [20, 20], [20, 30], [0, 30], [0, 0]];
const c2 = cornersOf(pts(ell), len(ell));
check('an L-shaped house: 5 outside, 1 inside', c2.outside === 5 && c2.inside === 1, JSON.stringify(c2));
const dbl = cornersOf(pts([[0, 0], [40, 0], [40, 30], [40, 30]]), 70);
check('a double-click’s doubled point is no corner', dbl.outside === 1 && dbl.inside === 0 && !dbl.closed);
check('a slight bend is no corner', cornersOf(pts([[0, 0], [20, 0], [40, 2]]), 40).outside === 0);
check('distance to a shape: inside 0, outside to the nearest side', distanceTo(pts([[0, 0], [10, 0], [10, 10], [0, 10]]), { x: 10, y: 10 }) === 0 && near(distanceTo(pts([[0, 0], [10, 0], [10, 10], [0, 10]]), { x: 26, y: 10 }), 6));
check('legs add up to the run', near(legsOf(pts(ell), 140).reduce((s, l) => s + l.ft, 0), 140));
// A gable 24 ft wide, 9 ft high: each rake is 15 ft.
const gable: Pt[] = [[0, 9], [24, 9], [12, 0]];
check('a gable’s sloping sides: 2 × 15 ft', near(slopingSidesFt(pts(gable), 54), 30));

// ---------- a gable roof, 40 × 30 on the plan, 6/12 ----------
const front = shape('roof', [[0, 0], [40, 0], [40, 15], [0, 15]]);
const rear = shape('roof', [[0, 15], [40, 15], [40, 30], [0, 30]]);
const edges = [
  run('eave', [[0, 0], [40, 0]]), run('eave', [[0, 30], [40, 30]]), run('ridge', [[0, 15], [40, 15]]),
  run('rake', [[0, 0], [0, 15], [0, 30]]), run('rake', [[40, 0], [40, 30]]),
];
const roofPage = page([front, rear, ...edges]);
const t1 = takeoff([roofPage], job(), book);
const e1 = estimate(t1, job(), book);
check('roof: 1,200 sq ft on the plan is 1,341.6', near(e1.roofSF, 1341.64), e1.roofSF);
check('eaves and ridge stay as drawn; rakes grow to 67.08 ft', near(t1.edgeFt.eave.real, 80) && near(t1.edgeFt.ridge.real, 40) && near(t1.edgeFt.rake.plan, 60) && near(t1.edgeFt.rake.real, 67.08), JSON.stringify(t1.edgeFt));
check('plain gable: 10% waste → 45 bundles at $41.67', e1.roofWaste === 0.1 && line(e1, /^R-1/)?.qty === 45 && line(e1, /^R-1/)?.unitCost === 41.67, JSON.stringify(line(e1, /^R-1/)));
check('starter 147 ft → 2 bundles; cap 40 ft → 2 bundles', line(e1, /Starter shingles/)?.qty === 2 && line(e1, /Ridge and hip cap/)?.qty === 2);
check('drip edge 147 ft + 5% → 16 lengths', line(e1, /Drip edge/)?.qty === 16);
check('ice-and-water: one 3 ft course on 80 ft = 240 sq ft → 2 rolls', near(t1.iceSF, 240) && line(e1, /Ice-and-water/)?.qty === 2);
check('underlayment on the rest → 2 rolls', line(e1, /underlayment/)?.qty === 2);
check('nails by the square: 13.42', line(e1, /Roofing nails/)?.qty === 13.42);
check('shingles: 1,341.6 ÷ 65 = 20.64 hr', near(work(e1, /^Lay shingles$/)?.hours ?? 0, 20.64), work(e1, /^Lay shingles$/)?.hours);
check('edges: 187.1 ft ÷ 40', near(work(e1, /roof edges/)?.hours ?? 0, 187.08 / 40));
const roofCost = 45 * 41.67 + 2 * 55 + 2 * 68 + 16 * 13 + 2 * 110 + 2 * 145 + 67.1;
check('roofing materials add up by hand', near(scope(e1, 'roof')!.materialCost, roofCost), `${scope(e1, 'roof')!.materialCost} vs ${roofCost}`);
check('price is cost + 25%, scope by scope', near(e1.price, e1.scopes.reduce((s, x) => s + x.price, 0), 0.001) && near(e1.price, e1.cost * 1.25, 0.03));
check('no warnings on a normal roof', roofWarnings(t1).length === 0, roofWarnings(t1).join('|'));

// ---------- pitch: per slope, picked up by its edges ----------
const steepFront = withExterior(front, { pitch: 12 });
const mixed = takeoff([page([steepFront, rear, ...edges])], job(), book);
check('one slope at 12/12: 600×1.414 + 600×1.118', near(estimate(mixed, job(), book).roofSF, 1519.35, 0.02));
// Both rakes run up one slope and down the other; the right one is a single
// line. Give or take the piece at the ridge, which counts as the steeper.
check('…each part of a rake takes its own slope’s pitch', near(mixed.edgeFt.rake.real, 30 * Math.SQRT2 + 30 * slopeFactor(6), 0.6), mixed.edgeFt.rake.real);
const ownRake = withExterior(run('rake', [[0, 0], [0, 15]]), { pitch: 0 });
check('…an edge’s own pitch wins', near(takeoff([page([steepFront, ownRake])], job(), book).edgeFt.rake.real, 15));
const lone = takeoff([page([run('rake', [[0, 0], [0, 15]])])], job({ pitch: 9 }), book);
check('…with no slope near, the job’s pitch', near(lone.edgeFt.rake.real, 15 * slopeFactor(9)));
check('labour slows with pitch: 6 → ×1, 7 → ×1.25, 10 → ×1.6, 13 → ×2', steepness(6, book) === 1 && steepness(7, book) === 1.25 && steepness(10, book) === 1.6 && steepness(13, book) === 2);
const eMixed = estimate(mixed, job(), book);
check('…the steep slope has its own labour line at 65 ÷ 1.6 an hour', near(work(eMixed, /10 to 12\/12/)?.rate ?? 0, 65 / 1.6));

// ---------- hips and valleys ----------
const hipT = takeoff([page([front, rear, run('hip', [[0, 0], [15, 15]]), run('valley', [[40, 0], [25, 15]])])], job(), book);
const hipE = estimate(hipT, job(), book);
check('a hip 21.2 ft on the plan at 6/12 is 22.5 ft', near(hipT.edgeFt.hip.plan, 21.21) && near(hipT.edgeFt.hip.real, 22.5), JSON.stringify(hipT.edgeFt.hip));
check('hips or valleys: 15% waste; typed waste wins', hipE.roofWaste === 0.15 && estimate(hipT, job({ roofWaste: 0.2 }), book).roofWaste === 0.2);
check('a valley gets 3 ft of ice-and-water and valley metal', near(hipT.iceSF, 67.5) && line(hipE, /Valley metal/)?.qty === 3);

// ---------- ice-and-water rules ----------
check('Canada: 12 in. overhang at 6/12 is one course, 24 in. is two', iceCourses(job(), 6) === 1 && iceCourses(job({ overhangIn: 24 }), 6) === 2);
check('US: 24 in. inside the wall takes two', iceCourses(job({ iceRule: 'us' }), 6) === 2);
check('none: no membrane at all', takeoff([roofPage], job({ iceRule: 'none' }), book).iceSF === 0);
check('never more membrane than roof', near(takeoff([page([shape('roof', [[0, 0], [10, 0], [10, 2], [0, 2]], { pitch: 0 }), run('eave', [[0, 0], [10, 0]])])], job(), book).iceSF, 20));

// ---------- metal, tear-off, vents ----------
const metal = takeoff([page([withExterior(front, { product: 'ex-r2' }), withExterior(rear, { product: 'ex-r2' }), ...edges])], job(), book);
const eMetal = estimate(metal, job({ tearOff: 2, vents: 3, boots: 2, stepFlashFt: 12, ridgeVent: true }), book);
check('metal: panels by the sq ft with metal trims, no shingle parts', line(eMetal, /^R-2/)?.unit === 'sq ft' && line(eMetal, /^R-2/)?.qty === 1476 && !!line(eMetal, /Metal ridge/) && !line(eMetal, /Starter shingles|Drip edge|Roofing nails/));
check('two layers off: dump fees on 26.83 squares', line(eMetal, /old roofing/)?.qty === 26.83 && scope(eMetal, 'tearoff')?.name === 'Remove old roofing');
check('vents, boots, step flashing, ridge vent (40 ft → 10)', line(eMetal, /Roof vents/)?.qty === 3 && line(eMetal, /Pipe boots/)?.qty === 2 && line(eMetal, /Step flashing/)?.qty === 12 && line(eMetal, /Ridge vent/)?.qty === 10);
check('vents typed but no roof traced: nothing to price', estimate(takeoff([], job({ vents: 5, stepFlashFt: 20 }), book), job({ vents: 5, stepFlashFt: 20 }), book).price === 0);
const none = takeoff([page([withExterior(front, { product: 'none' }), run('eave', [[0, 0], [40, 0]])])], job(), book);
check('a slope marked None is left out with its eave', none.roofs.length === 0 && none.edgeFt.eave.plan === 0);

// ---------- warnings ----------
const warn = (p: number) => roofWarnings(takeoff([page([withExterior(front, { pitch: p }), rear, ...edges])], job(), book)).join('|');
check('3/12 shingles: low-slope method; 1/12: too flat', /low-slope method/.test(warn(3)) && /too flat/.test(warn(1)) && warn(4) === '');
check('slopes with no edges: says what’s missing', /No eaves/.test(roofWarnings(takeoff([page([front, rear])], job(), book)).join()) && /No ridges/.test(roofWarnings(takeoff([page([front, rear])], job(), book)).join()));

// ---------- siding: a 40 × 30 box, 9 ft walls, a gable ----------
check('trim around: window 16 ft, door 17 ft, slider 19.3 ft', near(aroundFt({ openType: 'window', sfM2: 15 * M2 }), 16) && near(aroundFt({ openType: 'door', sfM2: 21 * M2 }), 17) && near(aroundFt({ openType: 'slider', sfM2: 40 * M2 }), 19.33));
const wall = run('siding', box, 9);
const face = shape('sidingarea', gable);
const sidingItems = [wall, face, opening('window', 15, wall.id), opening('window', 15, face.id), opening('door', 21, wall.id), opening('window', 15, null)];
const t2 = takeoff([page(sidingItems)], job(), book);
const e2 = estimate(t2, job(), book);
check('siding: 1,260 − 36, gable 108 − 15 = 1,317 sq ft', near(e2.sidingSF, 1317), e2.sidingSF);
check('…10% waste in 200 sq ft boxes → 8 at $380', line(e2, /^S-1/)?.qty === 8 && line(e2, /^S-1/)?.unitCost === 380);
check('starter 140 ft + 5% → 15; J-channel 16+16+17+30 = 79 ft → 9', line(e2, /Starter strip/)?.qty === 15 && line(e2, /J-channel/)?.qty === 9, `${line(e2, /J-channel/)?.qty}`);
check('4 corner posts, one length each at 9 ft', line(e2, /Outside corner/)?.qty === 4);
check('…a 12 ft wall takes two each', line(estimate(takeoff([page([run('siding', box, 12)])], job(), book), job(), book), /Outside corner/)?.qty === 8);
check('house wrap 1,317 + 10% → 2 rolls', line(e2, /House wrap/)?.qty === 2);
check('trim labour: 140 + 79 + 36 = 255 ft ÷ 30', near(work(e2, /siding trim/)?.hours ?? 0, 8.5), work(e2, /siding trim/)?.hours);
check('the unplaced window is flagged, not deducted', t2.loose === 1);
check('deductions paused: gross area, trim still counted', near(estimate(takeoff([page(sidingItems, false)], job(), book), job(), book).sidingSF, 1368) && line(estimate(takeoff([page(sidingItems, false)], job(), book), job(), book), /J-channel/)?.qty === 9);
const typed = job({ outsideCorners: 6, insideCorners: 2 });
const eTyped = estimate(takeoff([page(sidingItems)], typed, book), typed, book);
check('typed corners replace the plan’s', line(eTyped, /Outside corner/)?.qty === 6 && line(eTyped, /Inside corner/)?.qty === 2);
const two = job({ storeys: 2, stripSiding: true });
const eTwo = estimate(takeoff([page(sidingItems)], two, book), two, book);
check('2 storeys: labour ÷ 1.15; old siding stripped', near(work(eTwo, /siding panels/)?.rate ?? 0, 45 / 1.15) && scope(eTwo, 'strip')?.name === 'Remove old siding');
const stone = withExterior(shape('sidingarea', [[0, 0], [10, 0], [10, 4], [0, 4]]), { product: 'ex-s3' });
const eStone = estimate(takeoff([page([wall, stone])], job(), book), job(), book);
check('stone beside vinyl: its own boxes and mortar', line(eStone, /^ST-1/)?.qty === 5 && line(eStone, /mortar/)?.qty === 40);
check('None leaves a wall out', takeoff([page([withExterior(wall, { product: 'none' })])], job(), book).siding.length === 0);
check('no siding product at all: counted as left out', takeoff([page([wall])], job({ products: starterJob().products.filter((p) => p.use === 'roof') }), book).unpriced === 1);

// ---------- soffit, fascia, gutters ----------
const g = [run('soffit', [[0, 0], [100, 0]]), run('fascia', [[0, 0], [100, 0]]), run('gutter', [[0, 0], [40, 0], [40, 30]]), run('gutter', box)];
const t3 = takeoff([page(g)], job(), book);
const e3 = estimate(t3, job(), book);
check('soffit 100 ft × 12 in. + 10% → 110 sq ft; channel and fascia 11 lengths', line(e3, /Soffit panels/)?.qty === 110 && line(e3, /Soffit channel/)?.qty === 11 && line(e3, /Fascia/)?.qty === 11);
check('gutters: 210 ft, 5 corners, 2 end caps (the loop has none)', near(t3.gutters.ft, 210) && t3.gutters.corners === 5 && t3.gutters.ends === 2, JSON.stringify(t3.gutters));
check('downspouts: 70 ft → 2, 140 ft → 4', t3.gutters.spouts === 6 && line(e3, /elbows/)?.qty === 18 && line(e3, /^Downspout, /)?.qty === 6);
check('…typed count wins, two lengths each on 2 storeys', line(estimate(takeoff([page(g)], job({ downspouts: 4, storeys: 2 }), book), job({ downspouts: 4, storeys: 2 }), book), /^Downspout, /)?.qty === 8);
check('gutters on every eave, only when ticked', takeoff([roofPage], job({ eaveGutters: true }), book).gutters.ft > 79.9 && t1.gutters.ft === 0);

// ---------- parts of the job ----------
const all = [...sidingItems, ...g, front, rear, ...edges];
const off = job({ parts: { siding: false, soffit: false, gutters: true, roof: false } });
const eOff = estimate(takeoff([page(all)], off, book), off, book);
check('only the parts this job includes are priced', eOff.scopes.map((s) => s.id).join() === 'gutters' && takeoff([page(all)], off, book).loose === 0);
const eAll = estimate(takeoff([page(all)], job(), book), job(), book);
check('all parts: siding, soffit, gutters, roof', eAll.scopes.map((s) => s.id).join() === 'siding,soffit,gutters,roof');
let bad = 0;
for (let i = 0; i < 500; i++) {
  const r = () => 1 + Math.random() * 60;
  const W = r(); const D = r(); const j = job({ pitch: Math.floor(Math.random() * 16), storeys: (1 + (i % 3)) as 1, tearOff: (i % 3) as 0, ridgeVent: i % 2 === 0 });
  const t = takeoff([page([shape('roof', [[0, 0], [W, 0], [W, D], [0, D]]), run('eave', [[0, 0], [W, 0]]), run('hip', [[0, 0], [D, D]]), run('siding', [[0, 0], [W, 0], [W, D]], r()), run('gutter', [[0, 0], [W, 0]])])], j, book);
  const e = estimate(t, j, book);
  const parts = e.scopes.reduce((s, x) => s + Math.round(x.price * 100), 0);
  if (!Number.isFinite(e.price) || Math.round(e.price * 100) !== parts || e.scopes.some((s) => s.materials.some((l) => l.qty <= 0) || !(s.price > 0))) bad++;
}
check('500 random houses: finite, scopes add up to the cent', bad === 0, `${bad} bad`);

// ---------- saving ----------
const store = new Map<string, string>();
(globalThis as any).localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) };
saveExteriorPriceBook(withRate(book, 'steep.to9', 1.4));
check('rates survive saving', loadExteriorPriceBook().steep.to9 === 1.4 && loadExteriorPriceBook().labourRate === 65);
store.set('pt:v1:exterior-pricebook', '{"labourRate":80,"steep":{"to12":"x"}}');
check('…missing or broken rates get starting values', loadExteriorPriceBook().labourRate === 80 && loadExteriorPriceBook().steep.to12 === 1.6);
const leaves = (o: object, p = ''): string[] => Object.entries(o).flatMap(([k, v]) => (typeof v === 'number' ? [p + k] : leaves(v, `${p}${k}.`)));
check('every rate can be edited in Rates, once', leaves(book).sort().join() === [...RATE_PATHS].sort().join(), leaves(book).filter((x) => !RATE_PATHS.includes(x)).join());
check('…and each path reads a number', RATE_PATHS.every((p) => typeof rateAt(book, p) === 'number'));
const kept = parseJob(jobForTemplate(JSON.stringify(job({ pitch: 9, vents: 7, outsideCorners: 8, downspouts: 5, roofWaste: 0.3 }))));
check('a template keeps the pitch, not this house’s counts', kept.pitch === 9 && kept.vents === 0 && kept.outsideCorners === null && kept.downspouts === null && kept.roofWaste === null);
check('…and says what it keeps', describeJob(JSON.stringify(job())) === 'siding and roofing S-1, S-2, ST-1, R-1, R-2');
check('a broken saved job starts fresh', parseJob('{oops').products.length === 5 && parseJob('null').pitch === 6);

// ---------- the tool among the others ----------
check('Exterior is the fifth tool', TOOLS[4] === exteriorTool);
const roofRun = run('ridge', [[0, 0], [10, 0]]);
check('Paint and Exterior share siding; only Exterior prices roofs and gables', toolKnows(paintTool, wall) && toolKnows(exteriorTool, wall) && [front, face, roofRun].every((m) => toolKnows(exteriorTool, m) && ![paintTool, wallsTool, gcTool].some((x) => toolKnows(x, m))));
setToolsInUse([paintTool, exteriorTool]);
setActiveTool('exterior');
check('the list has Outside once, and Roof', listSections().map((s) => s.label).join() === 'Outside,Roof', listSections().map((s) => s.label).join());
check('doors and windows can go on siding and gables, not roofs or fascia', takesOpenings(wall) && takesOpenings(face) && !takesOpenings(front) && !takesOpenings(g[1]));

// A door on siding or a gable must not come off another trade's walls.
const inside = run('wall', [[0, 0], [20, 0]], 8);
const both = [inside, wall, face, opening('window', 15, wall.id), opening('window', 15, face.id)];
const paint = pageTotals(itemsFor(paintTool, both), 8 * M, true);
check('Paint: gable window takes nothing off the inside walls, siding window comes off the siding', near(paint.netWallM2 / M2, 160) && near(paint.exterior.sidingM2 / M2, 1245), `${paint.netWallM2 / M2} ${paint.exterior.sidingM2 / M2}`);
check('…both are still windows to Paint', paint.windowCount === 2);
const wt = wallsTakeoff([page(itemsFor(wallsTool, both))] as any, starterTypes(), WALLS_DEFAULTS);
check('Walls & Ceilings: siding windows take nothing off its walls', wt.walls.reduce((s: number, q: any) => s + q.openingsSF, 0) === 0);
check('General Contractor still counts both windows', quantities([page(itemsFor(gcTool, both))] as any).windows === 2);
check('openings on a tool’s own walls are untouched', itemsFor(paintTool, both).find((m) => m.kind === 'opening' && m.assignedTo === wall.id) === both[3]);

// ---- a roof typed off a report ----
{
  const roofs = [{ id: 'r1', name: 'Main', product: '', pitch: 6, sf: 2000 }, { id: 'r2', name: 'Porch', product: 'ex-r2', pitch: 3, sf: 300 }];
  const report = { roofs, eave: 100, rake: 80, ridge: 50, hip: 0, valley: 20 };
  const j = job({ report });
  const t = takeoff([], j, book);
  check('report: areas are used as they are, no pitch added', t.roofs.map((r) => r.roofSF).join() === '2000,300' && t.roofs.every((r) => r.typed));
  check('…and so are the lengths, on the biggest part’s roofing', t.edges.shingle?.rake === 80 && t.edges.shingle?.eave === 100 && !t.edges.metal);
  // 12 + 6 + 12 = 30 in. up the plan, 33.5 on the slope: one 36 in. course.
  check('…ice: one 3 ft course at the eaves and along the valley', near(t.iceSF, 100 * 3 + 20 * 3), t.iceSF);
  const e = estimate(t, j, book);
  check('…priced: 23 squares, both roofings, starter, cap, drip edge', near(e.roofSF, 2300) && ['R-1', 'R-2', 'Starter', 'Ridge and hip cap', 'Drip edge', 'Valley'].every((w) => e.scopes.some((s) => s.materials.some((m) => m.item.startsWith(w)))));
  // The same roof traced: 2000 sq ft on the slope at 6/12.
  const w = 2000 / slopeFactor(6) / 40;
  const traced = estimate(takeoff([page([shape('roof', [[0, 0], [w, 0], [w, 40], [0, 40]], { pitch: 6 })])] as any, job(), book), job(), book);
  const same = estimate(takeoff([], job({ report: { ...report, roofs: [roofs[0]], eave: 0, rake: 0, ridge: 0, valley: 0 } }), book), job(), book);
  check('…the same roof traced costs the same', near(traced.price, same.price, 0.5), `${traced.price} ${same.price}`);
  check('…no “not traced” warnings', roofWarnings(t).length === 1 && /Porch: under 4\/12/.test(roofWarnings(t)[0] ?? '') || roofWarnings(t).length === 0, roofWarnings(t).join(' | '));
  check('…traced and typed together: a warning', roofWarnings(takeoff([page([shape('roof', [[0, 0], [30, 0], [30, 40], [0, 40]])])] as any, j, book)).some((x) => /aren’t the same roof/.test(x)));
  const g = takeoff([], { ...j, eaveGutters: true }, book);
  check('…gutters on its eaves when ticked', g.gutters.ft === 100 && g.gutters.ends === 2 && roofWarnings(g).some((x) => /one straight run/.test(x)));
  check('…none of it when roofing is off', takeoff([], { ...j, parts: { ...j.parts, roof: false } }, book).roofs.length === 0);
  check('saved, and left out of a template; an old job has none', parseJob(JSON.stringify(j)).report.roofs.length === 2 && parseJob(jobForTemplate(JSON.stringify(j))).report.roofs.length === 0 && parseJob('{"pitch":8}').report.roofs.length === 0);
}

console.log(fails ? `\n${fails} FAILED` : '\nALL PASS');
if (fails) process.exitCode = 1;
