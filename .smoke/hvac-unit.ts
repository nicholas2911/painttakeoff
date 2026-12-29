/* HVAC tool maths (tools/hvac).
 *   node hvac-unit.mjs
 * Expected numbers are worked by hand from the starting price book. */
import { estimate, gaugeFor, hvacWarnings, takeoff } from '../app/src/tools/hvac/estimate';
import { HVAC_DEFAULTS, loadHvacPriceBook, saveHvacPriceBook } from '../app/src/tools/hvac/priceBook';
import { asItem, describeJob, jobForTemplate, newItem, newPipe, parseJob, pipeFor, starterJob, withHvac, type HvacJob } from '../app/src/tools/hvac/job';
import { parseSize, sizeKey, sizeText, sizeWithUnit } from '../app/src/tools/hvac/size';
import { RATE_PATHS } from '../app/src/tools/hvac/views/HvacRatesModal';
import { rateAt, withRate } from '../app/src/tools/shared/rates';
import { countedElsewhere } from '../app/src/tools/shared/counts';
import { hvacTool } from '../app/src/tools/hvac';
import { catalogue } from '../app/src/tools/catalogue';
import { TOOLS } from '../app/src/tools/registry';
import { itemsFor, takesOpenings, toolKnows } from '../app/src/measure/choices';

let fails = 0;
const check = (name: string, ok: boolean, d: unknown = '') => {
  if (!ok) fails++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${d !== '' ? `  (${d})` : ''}`);
};
const near = (a: number, b: number, tol = 0.01) => Math.abs(a - b) <= tol;
const M = 0.3048;
const book = structuredClone(HVAC_DEFAULTS);
const job = (p: Partial<HvacJob> = {}): HvacJob => ({ ...starterJob(), ...p });
const editItem = (j: HvacJob, code: string, p: object): HvacJob => ({ ...j, items: j.items.map((x) => (x.code === code ? { ...x, ...p } : x)) });
const editPipe = (j: HvacJob, code: string, p: object): HvacJob => ({ ...j, pipes: j.pipes.map((x) => (x.code === code ? { ...x, ...p } : x)) });

let n = 0;
const run = (purpose: string, ft: number, tag: object = {}): any =>
  withHvac({ id: `m${++n}`, kind: 'length', purpose, label: `${purpose} ${n}`, points: [{ x: 0, y: 0 }, { x: ft, y: 0 }], totalMeters: ft * M, createdAt: 1 } as any, tag);
const count = (code: string | null, k: number, extra: object = {}): any => {
  const x = starterJob().items.find((i) => i.code === code);
  const m: any = { id: `c${++n}`, kind: 'count', label: `Count ${n}`, points: Array.from({ length: k }, (_, i) => ({ x: i, y: 0 })), countAs: 'none', createdAt: 1, ...extra };
  return x ? withHvac(m, { item: x.id }) : m;
};
const page = (items: any[], pageNum = 1) => ({ pageNum, items, defaultHeightM: 8 * M, deduct: true });
const take = (items: any[], j = job(), b = book) => takeoff([page(items)], j, b);
const price = (items: any[], j = job(), b = book) => estimate(take(items, j, b), j, b);
const scope = (e: ReturnType<typeof estimate>, id: string) => e.scopes.find((s) => s.id === id);
const line = (e: ReturnType<typeof estimate>, re: RegExp) => e.scopes.flatMap((s) => s.materials).find((l) => re.test(l.item));
const work = (e: ReturnType<typeof estimate>, re: RegExp) => e.scopes.flatMap((s) => s.labour).find((l) => re.test(l.task));

// ---------- sizes, the way drawings write them ----------
const reads = (t: string, unit: 'in' | 'mm' = 'in') => { const s = parseSize(t, unit); return s ? sizeText(s, 'in') : null; };
check('rectangular', ['24x12', '24 X 12', '24×12', '24"x12"', '24/12', '24 x 12 in.', '24”×12”'].every((t) => reads(t) === '24 × 12'));
check('round', ['10', '10"', '10ø', 'ø10', '⌀10', '10 round', '10" dia.', '10 in'].every((t) => reads(t) === '10 ø'));
check('halves', reads('12.5x8') === '12.5 × 8');
check('not a size: nothing is guessed', ['', 'x', '24x', '24x12x8', 'abc', '0', '24x0', '-10', '1,200', '9999'].every((t) => parseSize(t, 'in') === null));
check('millimetres, by the job or typed', reads('609.6x304.8', 'mm') === '24 × 12' && reads('254mm') === '10 ø' && reads('10 in', 'mm') === '10 ø');
check('600 × 300 shows as typed', sizeText(parseSize('600x300', 'mm')!, 'mm') === '600 × 300' && sizeWithUnit([10], 'in') === '10 in. round' && sizeWithUnit(parseSize('250', 'mm')!, 'mm') === '250 mm round');
check('one size however it’s typed', sizeKey(parseSize('24"x12"', 'in')!) === sizeKey(parseSize('609.6 x 304.8 mm', 'in')!) && sizeKey([24, 12]) !== sizeKey([12, 24]));

// ---------- gauges ----------
const g = (...s: number[]) => gaugeFor(s, book);
check('rectangular: by its wider side', g(12, 8) === 26 && g(8, 12) === 26 && g(12.5, 8) === 24 && g(30, 10) === 24 && g(31, 10) === 22 && g(54, 20) === 22 && g(84, 20) === 20 && g(85, 20) === 18);
check('round: the published limits', g(6) === 26 && g(19) === 26 && g(20) === 24 && g(29) === 24 && g(39) === 22 && g(49) === 20 && g(50) === 18);
check('30 gauge only when you allow it', gaugeFor([6], withRate(book, 'gauge.round.g30', 8)) === 30 && gaugeFor([9], withRate(book, 'gauge.round.g30', 8)) === 26);
check('heavier by one or two, and no thicker than there is', gaugeFor([12, 8], book, 1) === 24 && gaugeFor([12, 8], book, 2) === 22 && gaugeFor([90, 8], book, 5) === 16);
check('house duct: 30 gauge to 14 in. wide, then 28; round the same', gaugeFor([14, 8], book, -1) === 30 && gaugeFor([16, 8], book, -1) === 28 && gaugeFor([6], book, -1) === 30 && gaugeFor([16], book, -1) === 28);
check('one gauge heavier than 30 is still 26', gaugeFor([6], withRate(book, 'gauge.round.g30', 8), 1) === 26);
check('12 in. typed in millimetres is still 26 ga', gaugeFor(parseSize('304.8x200', 'mm')!, book) === 26);

// ---------- 50 ft of 24 × 12 supply ----------
// 72 in. around = 6 sq ft a ft → 300 sq ft × 1.156 = 346.8 lb; + 30%
// fittings = 450.84 lb and 390 sq ft; + 15% scrap = 518.5 → 519 lb.
// 519 × 4.50 = 2,335.50; hangers 7 × 8 = 56; sealer 390 × 0.08 = 31.20.
// 450.84 / 20 = 22.542 h × 95 = 2,141.49. Cost 4,564.19 × 1.25.
const s24 = { size: [24, 12] };
const t0 = take([run('supplyduct', 50, s24)]);
const e0 = estimate(t0, job(), book);
check('sheet metal and weight', near(t0.ducts[0].sf, 300, 1e-6) && near(t0.ducts[0].lb, 346.8, 1e-6) && t0.ducts[0].gauge === 24);
check('…with fittings, then scrap', e0.metal.length === 1 && near(e0.metal[0].lb, 450.84, 1e-6) && near(e0.metal[0].sf, 390, 1e-6) && e0.metal[0].orderLb === 519);
check('Duct scope to the cent', scope(e0, 'duct')!.materialCost === 2422.7 && scope(e0, 'duct')!.labourCost === 2141.49 && scope(e0, 'duct')!.price === 5705.24, `${scope(e0, 'duct')!.materialCost} ${scope(e0, 'duct')!.labourCost} ${scope(e0, 'duct')!.price}`);
check('the price is the scopes’ sum', e0.scopes.length === 1 && e0.price === 5705.24 && near(e0.price - e0.cost, e0.markupAmount, 0.001) && e0.ductFt > 49.99);
// The same duct made in our own shop: 519 lb of flat steel at 1.70, and 450.84 / 27 h.
const shop = price([run('supplyduct', 50, s24)], job({ make: 'shop' }));
check('made in our shop: steel and shop hours', line(shop, /Galvanized steel sheet, 24 ga/)!.cost === 882.3 && near(work(shop, /Make duct/)!.hours, 450.84 / 27, 1e-6) && !line(shop, /duct and fittings/));
const hardShop = price([run('supplyduct', 50, s24)], job({ make: 'shop', condition: 'hard' }));
check('a hard site slows the hanging, not the shop', near(work(hardShop, /Make duct/)!.hours, 450.84 / 27, 1e-6) && near(work(hardShop, /Hang/)!.hours, 22.542 * 1.5, 1e-6));

// ---------- round, and its own speed ----------
const r10 = price([run('exhaustduct', 40, { size: [10] })]);
const lb10 = ((Math.PI * 10) / 12) * 40 * 0.906 * 1.3;
check('round duct: π × 10 in. around, 26 ga', near(r10.metal[0].lb, lb10, 1e-6) && r10.metal[0].shape === 'round' && near(work(r10, /Hang round/)!.hours, lb10 / 15, 1e-6));

// ---------- insulation ----------
// Wrap 390 × 1.1 = 429 sq ft × 1.10 = 471.90; 390 / 30 = 13 h = 1,235.
const wrapped = price([run('supplyduct', 50, { ...s24, insul: 'wrap' })]);
check('Wrap scope to the cent', scope(wrapped, 'insulation')!.materialCost === 471.9 && scope(wrapped, 'insulation')!.labourCost === 1235 && scope(wrapped, 'insulation')!.price === 2133.63 && scope(wrapped, 'duct')!.price === 5705.24);
const lined = take([run('supplyduct', 12, { ...s24, insul: 'liner' })]);
check('lined duct is made 2 in. bigger each way', near(lined.ducts[0].sf, 80, 1e-6) && sizeText(lined.ducts[0].size, 'in') === '24 × 12');
check('…which can take a heavier gauge', take([run('supplyduct', 12, { size: [30, 12], insul: 'liner' })]).ducts[0].gauge === 22);
const jw = job({ insul: { supplyduct: 'wrap', returnduct: 'none', exhaustduct: 'none' } });
check('a kind’s insulation, and a run’s own', take([run('supplyduct', 9, s24), run('supplyduct', 9, { ...s24, insul: 'none' }), run('returnduct', 9, s24)], jw).ducts.map((r) => `${r.kind} ${r.insul}`).join() === 'supplyduct none,supplyduct wrap,returnduct none');

// ---------- four ceiling diffusers on flex ----------
// 4 × (75 + 20) = 380; 3 h × 95 = 285 → 665 × 1.25 = 831.25.
// 24 ft × 1.12 → 27 ft × 3.60 = 97.20; 5 straps = 10; 2 h = 190 → 297.20 × 1.25.
const td = take([count('SD', 4)]);
const ed = estimate(td, job(), book);
check('Diffusers to the cent', scope(ed, 'outlet')!.price === 831.25, scope(ed, 'outlet')!.price);
check('…and their flex', scope(ed, 'flex')!.materialCost === 107.2 && scope(ed, 'flex')!.price === 371.5 && td.flex[0].pieces === 4 && td.flex[0].runs === 0, scope(ed, 'flex')!.price);
check('a traced flex run is one more piece', work(price([count('SD', 4), run('flexduct', 20)]), /flex/)!.qty === 5);
check('a floor register brings round duct, not flex', near(take([count('SR', 5)]).ducts[0].addedFt, 20) && take([count('SR', 5)]).flex.length === 0);
check('…insulated like its kind', take([count('SR', 5)], jw).ducts[0].insul === 'wrap');
check('others buy it: parts and labour only', price([count('SD', 4)], editItem(job(), 'SD', { supplied: true })).scopes.find((s) => s.id === 'outlet')!.materialCost === 80);
const typed = take([count('T', 1)], editItem(job(), 'RTU', { extra: 2 }));
check('typed ones count too, equipment first', typed.items.map((r) => `${r.item.code} ${r.count}`).join() === 'RTU 2,T 1');

// ---------- pipe ----------
// 25 ft of line set: 27.5 → 28 × 9 = 252; joints 37.80; 5 hangers 12.50;
// 25 / 10 = 2.5 h = 237.50 → 539.80 × 1.25.
const el = price([run('lineset', 25)]);
check('Line set to the cent', scope(el, 'pipe')!.price === 674.75 && near(el.labourHours, 2.5), scope(el, 'pipe')!.price);
check('supply + return is two pipes', near(take([run('heatpipe', 40, { pair: true })]).pipes[0].planFt, 80) && take([run('heatpipe', 40, { pair: true })]).pipes[0].runs === 1 && near(take([run('lineset', 40, { pair: true })]).pipes[0].planFt, 40));
check('a radiator brings its own pipe', near(take([count('RAD', 3)]).pipes[0].addedFt, 18) && take([count('RAD', 3)], editItem(job(), 'RAD', { pipe: 'gone' })).pipes.length === 0);
const ins = price([run('heatpipe', 40), run('lineset', 40)], job({ insulatePipe: true }));
check('insulation goes on heating pipe, not line sets', line(ins, /Pipe insulation/)!.qty === 44 && near(work(ins, /Insulate pipe/)!.qty, 40));
check('pipe: your pick, the usual, or the first that fits', pipeFor('heatpipe', 'hv-h2', job())!.code === 'H-2' && pipeFor('heatpipe', 'hv-l1', job())!.code === 'H-1' && pipeFor('condensate', '', job({ usualPipe: { ...job().usualPipe, condensate: 'gone' } }))!.code === 'C-1');
check('sold in lengths', line(price([run('condensate', 41)]), /10 ft/)!.qty === 5);

// ---------- risers ----------
const jr = job({ risers: [
  { id: 'a', kind: 'supplyduct', size: [24, 12], pipe: '', ft: 12, qty: 2 },
  { id: 'b', kind: 'returnduct', size: null, pipe: '', ft: 10, qty: 1 },
  { id: 'c', kind: 'lineset', size: null, pipe: 'hv-l2', ft: 30, qty: 1 },
  { id: 'd', kind: 'flexduct', size: [6], pipe: '', ft: 5, qty: 3 },
  { id: 'e', kind: 'supplyduct', size: [8], pipe: '', ft: 0, qty: 3 },
] });
const tr = take([run('supplyduct', 50, s24)], jr);
check('risers add to the same size, or the usual one', near(tr.ducts[0].riserFt, 24) && near(tr.ducts[0].ft, 74) && sizeText(tr.ducts[1].size, 'in') === '20 × 8' && tr.ducts.length === 2 && tr.pipes[0].pipe.code === 'L-2' && tr.flex[0].pieces === 3);

// ---------- balancing, fees, conditions ----------
const all = [count('SD', 4), run('supplyduct', 50, s24)];
const plain = price(all);
check('balancing only when it’s in the price', price(all, job({ balance: true })).cost - plain.cost === 300 && scope(plain, 'fees') === undefined);
check('crane, permit and other costs', near(price(all, job({ crane: 800, permit: 200, other: 50 })).cost - plain.cost, 1050, 0.001));
check('…none on an empty job', price([], job({ crane: 800, balance: true })).price === 0);
check('a difficult site is slower, not dearer in materials', near(price(all, job({ condition: 'difficult' })).labourHours, plain.labourHours * 1.25, 1e-6) && price(all, job({ condition: 'difficult' })).materialCost === plain.materialCost);
check('no fittings', near(price([run('supplyduct', 50, s24)], job({ fittings: 0 })).metal[0].lb, 346.8, 1e-6));

// ---------- counts and other trades ----------
const loose = take([count(null, 5), withHvac(count(null, 2), { item: 'none' }), count(null, 3, { countAs: 'door' }), { ...count(null, 4), tools: { electrical: { device: 'el-l' } } }]);
check('only counts nobody has are asked about', loose.untagged.counts === 1 && loose.untagged.symbols === 5);
check('…and a diffuser isn’t asked about elsewhere', countedElsewhere(count('SD', 1), 'electrical') && !countedElsewhere(count('SD', 1), 'hvac'));
const linked = asItem(count(null, 2), 'hv-sd', job().items);
check('linking names the count; your own name stays', linked.label === 'Ceiling diffuser, 24 × 24' && asItem({ ...linked, label: 'Lobby' }, 'hv-rg', job().items).label === 'Lobby');
check('a run left out isn’t priced', take([run('supplyduct', 50, { ...s24, out: true }), run('lineset', 9, { out: true })]).ducts.length === 0 && take([run('supplyduct', 50, { out: true })]).unsized === 0);
check('taking a tag off leaves nothing behind', !('hvac' in withHvac(run('supplyduct', 9, s24), { size: null }).tools));

// ---------- warnings ----------
const warn = (items: any[], j = job()) => hvacWarnings(take(items, j), j).join(' | ');
check('runs without a size: one, and more', /^1 duct run has no size typed, so it uses/.test(warn([run('supplyduct', 9), count('F', 1)])) && /^2 duct runs have no size typed, so they use/.test(warn([run('supplyduct', 9), run('flexduct', 9), count('F', 1)])));
check('600 typed as inches is questioned', /600|that’s over 8 ft wide/.test(warn([run('supplyduct', 9, { size: [150, 100] })])) && parseSize('600x300', 'in') === null);
check('…not when it’s millimetres', !/over 8 ft/.test(warn([run('supplyduct', 9, { size: parseSize('600x300', 'mm') })], job({ sizeUnit: 'mm' }))));
check('diffusers with no duct traced; no equipment', /No duct traced/.test(warn([count('SD', 2)])) && /No furnace, air handler/.test(warn([count('SD', 2)])));
check('unlinked counts, no price, no hours, no pipe', /1 count \(5 symbols\) isn’t linked/.test(warn([count(null, 5)])) && /F has no price/.test(warn([count('F', 1)], editItem(job(), 'F', { price: 0 }))) && /F has no labour hours/.test(warn([count('F', 1)], editItem(job(), 'F', { hours: 0 }))) && /1 pipe run left out/.test(warn([run('lineset', 9)], job({ pipes: [] }))));
const done = [count('F', 1), count('SR', 6), run('supplyduct', 40, s24), run('returnduct', 20, { size: [20, 8] })];
check('a finished job has nothing to say', warn(done, job({ heavier: -1 })) === '', warn(done, job({ heavier: -1 })));
check('a furnace with thick duct: is it a house?', /may be a house/.test(warn(done)) && !/may be a house/.test(warn(done.slice(1))) && !/may be a house/.test(warn(done, job({ heavier: 1 }))));
check('house duct: the same metal is bought and hung, only thinner', (() => {
  const cost = (heavier: number) => { const j = job({ heavier }); const t = take(done, j); return { t, e: estimate(t, j, book) }; };
  const [thick, thin] = [cost(0), cost(-1)];
  const lb = (x: typeof thick) => x.t.ducts.reduce((s, r) => s + r.lb, 0);
  const sf = (x: typeof thick) => x.t.ducts.reduce((s, r) => s + r.sf, 0);
  const bought = (x: typeof thick) => x.e.scopes.flatMap((s) => s.materials).filter((m) => /duct and fittings/.test(m.item)).reduce((s, m) => s + m.qty, 0);
  return near(sf(thick), sf(thin)) && lb(thin) > sf(thin) * 0.656 && lb(thin) < sf(thin) * 0.781 + 0.01 && lb(thin) < lb(thick) && Math.abs(bought(thin) / bought(thick) - lb(thin) / lb(thick)) < 0.01;
})());

// ---------- saving, templates, rates, registry ----------
check('broken saves fall back', parseJob('{').items.length === 20 && parseJob('null').pipes.length === 7 && sizeText(parseJob(JSON.stringify({ usualSize: { supplyduct: [0], returnduct: [30, 10] } })).usualSize.supplyduct, 'in') === '16 × 8' && parseJob(JSON.stringify({ usualSize: { returnduct: [30, 10] } })).usualSize.returnduct[0] === 30);
check('a broken size on a run is ignored', take([run('supplyduct', 9, { size: ['x'] }), run('supplyduct', 9, { size: [-4, 8] })]).unsized === 2);
const tpl = parseJob(jobForTemplate(JSON.stringify({ ...editItem(jr, 'RTU', { extra: 2 }), crane: 9, fittings: 0.4 })));
check('a template keeps the setup, not this building', tpl.items[4].extra === 0 && !tpl.risers.length && tpl.crane === 0 && tpl.fittings === 0.4 && /20 HVAC items/.test(describeJob(JSON.stringify(job())) ?? ''));
check('new ones get free codes', newItem(job().items).code === 'X-21' && newPipe(job().pipes).code === 'P-8' && newItem([]).id !== newItem([]).id);
const leaves = (o: object, p = ''): string[] => Object.entries(o).flatMap(([k, v]) => (typeof v === 'number' ? [p + k] : leaves(v, `${p}${k}.`)));
check('every rate is in the Rates window, once', leaves(HVAC_DEFAULTS).sort().join() === [...RATE_PATHS].sort().join(), leaves(HVAC_DEFAULTS).filter((x) => !RATE_PATHS.includes(x)).join());
const store = new Map<string, string>();
(globalThis as any).localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) };
saveHvacPriceBook(withRate(book, 'gauge.rect.g26', 14));
check('rates are kept', rateAt(loadHvacPriceBook(), 'gauge.rect.g26') === 14 && rateAt(loadHvacPriceBook(), 'gauge.rect.g24') === 30);
check('registered, with choices of its own; every planned trade is built', TOOLS.includes(hvacTool) && TOOLS.every((x) => x === hvacTool || !x.measureChoices.some((c) => hvacTool.measureChoices.some((y) => y.id === c.id))) && catalogue().every((c) => c.built));
check('other trades never see it, and doors don’t go on it', TOOLS.every((x) => x === hvacTool || !toolKnows(x, run('supplyduct', 9))) && itemsFor(hvacTool, [run('wall', 9), run('drain', 9), run('lineset', 9)]).length === 1 && !takesOpenings(run('supplyduct', 9)));
const card = hvacTool.projectCardLine!([{ items: [count('SD', 4), count('F', 1), count(null, 9)], deduct: true }], 8 * M, 'imperial');
check('project card', card === '5 HVAC items', card);

// ---------- random jobs against a one-duct-at-a-time count ----------
let seed = 23;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(rnd() * xs.length)];
const WT: Record<number, number> = { 30: 0.656, 26: 0.906, 24: 1.156, 22: 1.406, 20: 1.656, 18: 2.156, 16: 2.656 };
const LADDER = [30, 26, 24, 22, 20, 18, 16];
let bad = '';
for (let i = 0; i < 500 && !bad; i++) {
  const kinds = ['none', 'none', 'wrap', 'liner'];
  let j = job({
    insul: { supplyduct: pick(kinds), returnduct: pick(kinds), exhaustduct: pick(kinds) } as any,
    fittings: pick([0, 0.2, 0.45]), heavier: pick([0, 0, 1, 2]), make: pick(['buy', 'shop']), condition: pick(['normal', 'difficult', 'hard']),
    insulatePipe: rnd() < 0.4, balance: rnd() < 0.5, crane: pick([0, 900]),
    usualSize: { supplyduct: pick([[16, 8], [10]]), returnduct: [40, 12], exhaustduct: pick([[6], [8, 8]]), flexduct: [7] },
    risers: rnd() < 0.5 ? [{ id: 'r', kind: pick(['supplyduct', 'exhaustduct', 'flexduct', 'heatpipe']), size: pick([null, [12], [60, 24]]), pipe: pick(['', 'hv-h4']), ft: 1 + Math.round(rnd() * 30), qty: pick([1, 2]) }] : [],
  });
  if (rnd() < 0.4) j = editItem(j, pick(j.items).code, { extra: Math.ceil(rnd() * 5), connect: pick(['none', 'flexduct', 'returnduct']), pipe: pick(['none', 'hv-h2', 'gone']), pipeFt: 5 });
  if (rnd() < 0.2) j = editPipe(j, 'H-1', { price: 0 });
  const pages = Array.from({ length: 1 + Math.floor(rnd() * 3) }, (_, p) =>
    page(Array.from({ length: 1 + Math.floor(rnd() * 9) }, () =>
      rnd() < 0.4
        ? count(pick(j.items).code, 1 + Math.floor(rnd() * 12))
        : run(pick(['supplyduct', 'returnduct', 'exhaustduct', 'flexduct', 'lineset', 'heatpipe', 'condensate']), 1 + rnd() * 100, {
            size: pick([null, [24, 12], [12, 24], [10], [9.5], [86, 30], [20]]), insul: pick([null, null, 'none', 'wrap', 'liner']),
            pipe: pick([null, 'hv-h3', 'hv-l2']), pair: rnd() < 0.3, out: rnd() < 0.1,
          }),
    ), p + 1));
  const t = takeoff(pages, j, book);
  const e = estimate(t, j, book);

  const lbs: Record<string, number> = {};
  const flex: Record<string, number> = {};
  const pipes: Record<string, number> = {};
  let covered = 0, pieces = 0, metalFt = 0, things = 0, outlets = 0;
  const duct = (kind: string, size: number[], ft: number, own?: string | null) => {
    if (kind === 'flexduct') { const d = String(Math.max(...size)); flex[d] = (flex[d] ?? 0) + ft; return; }
    const ins = own || (j.insul as any)[kind];
    const [a, b] = size.map((x) => x + (ins === 'liner' ? 2 : 0));
    const wide = Math.max(a, b ?? 0);
    const base = b === undefined ? (wide <= 19 ? 26 : wide <= 29 ? 24 : wide <= 39 ? 22 : wide <= 49 ? 20 : 18) : wide <= 12 ? 26 : wide <= 30 ? 24 : wide <= 54 ? 22 : wide <= 84 ? 20 : 18;
    const ga = LADDER[Math.min(6, LADDER.indexOf(base) + j.heavier)];
    const sf = ((b === undefined ? 3.141592653589793 * a : a + a + b + b) * ft) / 12;
    const key = `${b === undefined ? 'round' : 'rect'} ${ga}`;
    lbs[key] = (lbs[key] ?? 0) + sf * WT[ga];
    if (ins !== 'none') covered += sf;
    metalFt += ft;
  };
  const tube = (id: string, ft: number) => { pipes[id] = (pipes[id] ?? 0) + ft; };
  const thing = (x: any) => {
    things++;
    if (x.group === 'outlet') outlets++;
    if (x.connect !== 'none' && x.connFt > 0) { duct(x.connect, [x.connIn], x.connFt); if (x.connect === 'flexduct') pieces++; }
    if (j.pipes.some((p) => p.id === x.pipe) && x.pipeFt > 0) tube(x.pipe, x.pipeFt);
  };
  const usual: any = { lineset: 'hv-l1', heatpipe: 'hv-h1', condensate: 'hv-c1' };
  const pipeId = (kind: string, id: string) => (j.pipes.some((p) => p.id === id && p.use === kind) ? id : usual[kind]);
  for (const pg of pages)
    for (const m of pg.items) {
      const tag = m.tools?.hvac ?? {};
      if (m.kind === 'count') { m.points.forEach(() => thing(j.items.find((x) => x.id === tag.item))); continue; }
      if (tag.out) continue;
      const ft = m.totalMeters / M;
      if (/duct/.test(m.purpose)) { duct(m.purpose, tag.size ?? (j.usualSize as any)[m.purpose], ft, tag.insul); if (m.purpose === 'flexduct') pieces++; }
      else for (let k = 0; k < (tag.pair && m.purpose === 'heatpipe' ? 2 : 1); k++) tube(pipeId(m.purpose, tag.pipe), ft);
    }
  for (const x of j.items) for (let k = 0; k < x.extra; k++) thing(x);
  for (const r of j.risers) for (let k = 0; k < r.qty; k++) {
    if (/duct/.test(r.kind)) { duct(r.kind, (r.size ?? (j.usualSize as any)[r.kind]) as number[], r.ft); if (r.kind === 'flexduct') pieces++; }
    else tube(pipeId(r.kind, r.pipe), r.ft);
  }

  const say = (what: string, a: number, b: number) => { if (!near(a, b, 1e-6 * Math.max(1, Math.abs(b)))) bad ||= `job ${i}: ${what} ${a} vs ${b}`; };
  const f = 1 + j.fittings;
  for (const k of new Set([...Object.keys(lbs), ...e.metal.map((r) => `${r.shape} ${r.gauge}`)])) say(k, e.metal.find((r) => `${r.shape} ${r.gauge}` === k)?.lb ?? 0, (lbs[k] ?? 0) * f);
  for (const d of new Set([...Object.keys(flex), ...t.flex.map((r) => String(r.dia))])) say(`flex ${d}`, t.flex.find((r) => String(r.dia) === d)?.ft ?? 0, flex[d] ?? 0);
  for (const p of j.pipes) say(p.code, t.pipes.find((r) => r.pipe.id === p.id)?.ft ?? 0, pipes[p.id] ?? 0);
  say('insulation', (work(e, /Wrap duct/)?.qty ?? 0) + (work(e, /Line duct/)?.qty ?? 0), covered * f);
  say('flex pieces', t.flex.reduce((s, r) => s + r.pieces, 0), pieces);
  say('duct ft', e.ductFt, metalFt + Object.values(flex).reduce((s, x) => s + x, 0));
  say('items', e.itemCount, things);
  say('balanced', line(e, /balancing/)?.qty ?? 0, j.balance && e.scopes.length ? outlets : 0);
  if (t.ducts.some((r) => !near(r.planFt + r.addedFt + r.riserFt, r.ft, 1e-6))) bad ||= `job ${i}: parts ≠ total`;
  if (e.metal.some((r) => r.orderLb < r.lb)) bad ||= `job ${i}: too little metal ordered`;
  const cents = (x: number) => Math.round(x * 100);
  if (cents(e.price) !== e.scopes.reduce((s, x) => s + cents(x.price), 0)) bad ||= `job ${i}: price ≠ scopes`;
  if (e.scopes.some((s) => !Number.isFinite(s.price) || s.price <= 0)) bad ||= `job ${i}: a scope with no price`;
}
check('500 random jobs match a one-duct-at-a-time count', !bad, bad);

// ---------- fittings counted one by one ----------
{
  const at = (...c: [number, number][]) => c.map(([x, y]) => ({ x, y }));
  const cj = job({ fittingsBy: 'count' });
  const bent = { ...run('supplyduct', 50, s24), points: at([0, 0], [25, 0], [25, 25]) };
  // 300 sq ft on 50 ft; one elbow is 5 ft of it: 330 sq ft, 381.48 lb.
  const e = price([bent], cj);
  check('duct: one bend is 5 more ft of duct', near(e.metal[0].sf, 330, 1e-6) && near(e.metal[0].lb, 381.48, 1e-6), `${e.metal[0].sf} ${e.metal[0].lb}`);
  const key = 'supplyduct|none|' + sizeKey([24, 12]);
  const more = { ...cj, ductMore: { [key]: { elbow: 1, branch: 2, change: 1 } } };
  // 2 elbows, 2 branches, 1 change: 10 + 6 + 3 = 19 ft.
  check('…with typed ones: 19 ft', near(price([bent], more).metal[0].sf, 300 * (69 / 50), 1e-6));
  check('…fewer than none is none', near(price([bent], { ...cj, ductMore: { [key]: { elbow: -9, branch: 0, change: 0 } } }).metal[0].sf, 300, 1e-6));
  check('a riser has two elbows', near(price([], { ...cj, risers: [{ id: 'r', kind: 'supplyduct', size: [24, 12], pipe: '', ft: 20, qty: 2 }] }).metal[0].sf, (40 + 20) * 6, 1e-6));
  // A register brings 4 ft of 6 in. round, and is a 3 ft branch.
  const sr = price([count('SR', 2)], cj);
  check('an item on metal duct is a branch', near(sr.metal[0].sf, (8 + 6) * (Math.PI * 6 / 12), 1e-6), sr.metal[0].sf);
  const wrapped = price([bent], { ...cj, insul: { ...cj.insul, supplyduct: 'wrap' } });
  check('insulation covers the fittings too', near(work(wrapped, /Wrap duct/)!.qty, 330, 1e-6));
  const hp = { ...run('heatpipe', 30, { pipe: 'hv-h2', pair: true }), points: at([0, 0], [15, 0], [15, 15]) };
  const pj = editPipe(cj, 'H-2', { elbow: 2, tee: 3, coupling: 1 });
  // There and back: 2 elbows and 2 × 2 couplings.
  const pe = price([hp], pj);
  check('heating pipe there and back: 2 elbows, 4 couplings', line(pe, /H-2.*elbows/)!.cost === 4 && line(pe, /H-2.*couplings/)!.cost === 4 && !line(pe, /H-2.*tees/) && !line(pe, /fittings and joints/));
  check('line sets keep their share', !!line(price([run('lineset', 30)], cj), /fittings and joints/));
  const { fittingsBy: _b, ductMore: _d, ...before } = job();
  const old = parseJob(JSON.stringify({ ...before, pipes: before.pipes.map(({ elbow: _e, tee: _t, coupling: _c, more: _m, ...p }) => p) }));
  check('a job saved before this: by share, same price', old.fittingsBy === 'share' && price([run('supplyduct', 50, s24), hp], old).price === price([run('supplyduct', 50, s24), hp]).price);
  check('a template drops what was typed', Object.keys(parseJob(jobForTemplate(JSON.stringify(more))).ductMore).length === 0);
}

console.log(fails ? `\n${fails} FAILED` : '\nALL PASS');
if (fails) process.exitCode = 1;
