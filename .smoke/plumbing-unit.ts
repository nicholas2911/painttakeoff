/* Plumbing tool maths (tools/plumbing).
 *   node plumbing-unit.mjs
 * Expected numbers are worked by hand from the starting price book. */
import { estimate, plumbingWarnings, takeoff } from '../app/src/tools/plumbing/estimate';
import { loadPlumbingPriceBook, PLUMBING_DEFAULTS, savePlumbingPriceBook } from '../app/src/tools/plumbing/priceBook';
import {
  asFixture, describeJob, jobForTemplate, newFixture, newPipe, parseJob, pipeFor, starterJob, withPlumbing, type PlumbingJob,
} from '../app/src/tools/plumbing/job';
import { RATE_PATHS } from '../app/src/tools/plumbing/views/PlumbingRatesModal';
import { rateAt, withRate } from '../app/src/tools/shared/rates';
import { bendsOf, jointsIn } from '../app/src/tools/shared/fittings';
import { countedElsewhere } from '../app/src/tools/shared/counts';
import { plumbingTool } from '../app/src/tools/plumbing';
import { takeoff as elTakeoff } from '../app/src/tools/electrical/estimate';
import { ELECTRICAL_DEFAULTS } from '../app/src/tools/electrical/priceBook';
import { starterJob as elJob } from '../app/src/tools/electrical/job';
import { TOOLS } from '../app/src/tools/registry';
import { itemsFor, toolKnows } from '../app/src/measure/choices';

let fails = 0;
const check = (name: string, ok: boolean, d: unknown = '') => {
  if (!ok) fails++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${d !== '' ? `  (${d})` : ''}`);
};
const near = (a: number, b: number, tol = 0.01) => Math.abs(a - b) <= tol;
const M = 0.3048;
const book = structuredClone(PLUMBING_DEFAULTS);
const job = (p: Partial<PlumbingJob> = {}): PlumbingJob => ({ ...starterJob(), ...p });
const editFixture = (j: PlumbingJob, code: string, p: object) => ({ ...j, fixtures: j.fixtures.map((f) => (f.code === code ? { ...f, ...p } : f)) });
const editPipe = (j: PlumbingJob, code: string, p: object) => ({ ...j, pipes: j.pipes.map((x) => (x.code === code ? { ...x, ...p } : x)) });

let n = 0;
const run = (purpose: string, ft: number, tag: object = {}): any =>
  withPlumbing({ id: `m${++n}`, kind: 'length', purpose, label: `${purpose} ${n}`, points: [{ x: 0, y: 0 }, { x: ft, y: 0 }], totalMeters: ft * M, createdAt: 1 } as any, tag);
const count = (code: string | null, k: number, extra: object = {}): any => {
  const f = starterJob().fixtures.find((x) => x.code === code);
  const m: any = { id: `c${++n}`, kind: 'count', label: `Count ${n}`, points: Array.from({ length: k }, (_, i) => ({ x: i, y: 0 })), countAs: 'none', createdAt: 1, ...extra };
  return f ? withPlumbing(m, { fixture: f.id }) : m;
};
const page = (items: any[], pageNum = 1, ceilingFt = 8) => ({ pageNum, items, defaultHeightM: ceilingFt * M, deduct: true });
const pipe = (t: ReturnType<typeof takeoff>, code: string) => t.pipes.find((r) => r.pipe.code === code);
const scope = (e: ReturnType<typeof estimate>, id: string) => e.scopes.find((s) => s.id === id);
const line = (e: ReturnType<typeof estimate>, re: RegExp) => e.scopes.flatMap((s) => s.materials).find((l) => re.test(l.item));

// ---------- two bathroom sinks, water from below, 8 ft ceiling ----------
// Each: cold and hot rise 1 ft + 21 in. = 2.75 ft each; the drain drops
// 18 in. + 1 ft = 2.5 ft; the vent rises 9 − 1.5 = 7.5 ft. Drain and vent
// are both D-1. Traced: 30 ft of cold + hot, 12 ft of D-1, 20 ft of vent.
const j0 = job();
const items0 = [count('LAV', 2), run('coldwater', 30, { hot: true }), run('drain', 12, { pipe: 'pl-d1' }), run('vent', 20)];
const t0 = takeoff([page(items0)], j0);
const p1 = pipe(t0, 'P-1')!, d1 = pipe(t0, 'D-1')!;
check('½ in. PEX: 30 ft traced once is 60 ft, + 11 at the sinks', near(p1.planFt, 60) && near(p1.addedFt, 11) && near(p1.ft, 71) && p1.runs === 1 && p1.hookups === 4, `${p1.planFt} + ${p1.addedFt}`);
check('…half of it hot', near(p1.hotFt, 35.5) && near(p1.coldFt, 35.5));
check('1½ in. ABS: 32 ft traced, + 2 × (2.5 + 7.5)', near(d1.planFt, 32) && near(d1.addedFt, 20) && near(d1.ft, 52), `${d1.planFt} + ${d1.addedFt}`);
const e0 = estimate(t0, j0, book);
// Fixtures: 2 × (220 + 45) = 530; 5 h × 90 = 450 → 980 × 1.25.
check('Fixtures scope to the cent', scope(e0, 'fixture')!.materialCost === 530 && scope(e0, 'fixture')!.labourCost === 450 && scope(e0, 'fixture')!.price === 1225, scope(e0, 'fixture')!.price);
// Water: 78.1 → 79 ft × 0.45 = 35.55, fittings 90% = 32.00 (31.995),
// clamps 28.4 → 29 × 0.60 = 17.40 → 84.95; 71 / 45 h × 90 = 142.00.
check('Water scope to the cent', near(scope(e0, 'water')!.materialCost, 84.95, 0.001) && scope(e0, 'water')!.labourCost === 142 && near(scope(e0, 'water')!.price, 283.69, 0.001), `${scope(e0, 'water')!.materialCost} ${scope(e0, 'water')!.labourCost} ${scope(e0, 'water')!.price}`);
// Drain and vent: 57.2 / 12 → 5 lengths × 26.40 = 132, fittings 132,
// hangers 13 × 3 = 39 → 303; 52 / 20 h × 90 = 234 → 537 × 1.25.
check('Drain & vent scope to the cent', scope(e0, 'dwv')!.materialCost === 303 && scope(e0, 'dwv')!.labourCost === 234 && scope(e0, 'dwv')!.price === 671.25, `${scope(e0, 'dwv')!.materialCost} ${scope(e0, 'dwv')!.price}`);
check('…sold in 12 ft lengths; PEX by the foot', line(e0, /ABS, 12 ft/)!.qty === 5 && line(e0, /PEX$/)!.qty === 79 && line(e0, /PEX$/)!.unit === 'ft');
check('tests: 3 h on any job with pipe', scope(e0, 'fees')!.price === 337.5 && scope(e0, 'fees')!.qty === 'Tests');
check('the price is the scopes’ sum', near(e0.price, 1225 + 283.69 + 671.25 + 337.5, 0.001) && near(e0.price - e0.cost, e0.markupAmount, 0.001), e0.price);
check('hours by stage add up', near(e0.stages.finish, 2.5) && e0.stages.underground === 0 && near(e0.stages.rough + e0.stages.finish, e0.labourHours));

// ---------- hookups ----------
const one = (code: string, j = j0, ceiling = 8) => takeoff([page([count(code, 1)], 1, ceiling)], j);
check('water from above: 9 ft − 21 in., each line', near(pipe(one('LAV', job({ waterFrom: 'above' })), 'P-1')!.ft, 2 * (9 - 1.75)));
check('a toilet: cold only, 3 in. drain 1 ft down, vent all the way up', near(pipe(one('WC'), 'P-1')!.ft, 8 / 12 + 1) && near(pipe(one('WC'), 'D-3')!.ft, 1) && near(pipe(one('WC'), 'D-1')!.ft, 9));
check('a higher ceiling only lengthens the vent (water below)', near(pipe(one('WC', j0, 10), 'D-1')!.ft, 11) && near(pipe(one('WC', j0, 10), 'P-1')!.ft, 8 / 12 + 1));
check('a floor drain goes straight into the buried pipe', near(pipe(one('FD'), 'U-1')!.ft, 1) && one('FD').pipes.length === 1);
check('a gas water heater: cold, hot and gas', near(pipe(one('WH'), 'P-1')!.ft, 11) && near(pipe(one('WH'), 'G-1')!.ft, 5.5));
check('a cleanout adds no pipe', one('CO').pipes.length === 0);
check('no negative pipe above a low ceiling', pipe(takeoff([page([count('LAV', 1)], 1, 1)], job({ waterFrom: 'above', gapFt: 0 })), 'P-1')!.ft === 0);
check('a hookup’s own pipe wins over the usual', !!pipe(one('LAV', editFixture(j0, 'LAV', { waterPipe: 'pl-p4' })), 'P-4') && !pipe(one('LAV', editFixture(j0, 'LAV', { waterPipe: 'pl-p4' })), 'P-1'));

// ---------- runs ----------
const u = { ...j0.usual, coldwater: 'pl-p2' };
check('changing the usual pipe moves untagged runs', near(pipe(takeoff([page([run('coldwater', 10), run('coldwater', 5, { pipe: 'pl-p1' })])], job({ usual: u })), 'P-2')!.ft, 10));
check('…a picked pipe of the wrong kind falls back to the usual', pipeFor('drain', 'pl-p1', j0)?.code === 'D-3' && pipeFor('vent', 'gone', j0)?.code === 'D-1');
check('“None” leaves a run out without a question', (() => { const t = takeoff([page([run('drain', 50, { pipe: 'none' })])], j0); return t.pipes.length === 0 && t.unpiped === 0; })());
check('no pipe left of its kind: counted as left out', takeoff([page([run('gaspipe', 50)])], { ...j0, pipes: j0.pipes.filter((p) => p.use !== 'gas') }).unpiped === 1);
check('“hot beside it” only means something on cold runs', near(pipe(takeoff([page([run('hotwater', 10, { hot: true })])], j0), 'P-1')!.ft, 10));

// ---------- under the slab ----------
const slab = takeoff([page([run('underslab', 40)])], j0);
const es = estimate(slab, j0, book);
// 44 / 10 → 5 × 55 = 275, fittings 165, bedding 40 × 3.50 = 140; 40/15 + 40/6 h.
check('under slab: pipe, bedding and digging, no hangers', scope(es, 'buried')!.materialCost === 580 && near(scope(es, 'buried')!.labourHours, 40 / 15 + 40 / 6) && !line(es, /hanger/i), scope(es, 'buried')!.materialCost);
check('…all underground hours', near(es.stages.underground, 40 / 15 + 40 / 6));
const noDig = estimate(slab, job({ dig: false }), book);
check('dug by others: only the pipe hours', near(scope(noDig, 'buried')!.labourHours, 40 / 15) && scope(noDig, 'buried')!.materialCost === 580);

// ---------- risers, average, insulation ----------
const stack = job({ risers: [{ id: 'r1', kind: 'drain', pipe: '', ft: 20, qty: 2 }, { id: 'r2', kind: 'hotwater', pipe: 'pl-p2', ft: 10, qty: 1 }, { id: 'r3', kind: 'vent', pipe: '', ft: 10, qty: 0 }] });
const ts = takeoff([], stack);
check('two 20 ft stacks and a hot riser', near(pipe(ts, 'D-3')!.riserFt, 40) && near(pipe(ts, 'P-2')!.hotFt, 10) && ts.pipes.length === 2);
const avg = editPipe(editPipe(j0, 'P-1', { avgFt: 25 }), 'D-1', { avgFt: 10 });
const ta = takeoff([page(items0)], { ...avg, risers: [{ id: 'r', kind: 'coldwater', pipe: '', ft: 9, qty: 1 }] });
check('an average replaces runs and hookups: 4 × 25, plus the riser', near(pipe(ta, 'P-1')!.ft, 109) && near(pipe(ta, 'D-1')!.ft, 40), `${pipe(ta, 'P-1')!.ft} ${pipe(ta, 'D-1')!.ft}`);
check('…and says the traced runs add none', plumbingWarnings(ta, avg).some((w) => /P-1 is priced at 25 ft per hookup, so its 1 traced run adds no pipe/.test(w)));
check('insulation: hot only, or both', line(estimate(t0, job({ insulate: 'hot' }), book), /insulation/)!.qty === 40 && line(estimate(t0, job({ insulate: 'both' }), book), /insulation/)!.qty === 79 && !line(e0, /insulation/));

// ---------- counts: tags, typed, other trades ----------
const forElectric = count(null, 3, { tools: { electrical: { device: 'el-r' } } });
const tu = takeoff([page([count(null, 7), count(null, 2, { countAs: 'door' }), withPlumbing(count(null, 5), { fixture: 'none' }), forElectric])], j0);
check('only a plain, unlinked count asks: not doors, nor Electrical’s', tu.untagged.counts === 1 && tu.untagged.symbols === 7, JSON.stringify(tu.untagged));
check('…and Electrical doesn’t ask about Plumbing’s', elTakeoff([page([count('WC', 3), count(null, 1)])], elJob(), ELECTRICAL_DEFAULTS).untagged.counts === 1);
check('…“Not electrical” still leaves it open for Plumbing', !countedElsewhere(count(null, 1, { tools: { electrical: { device: 'none' } } }), 'plumbing'));
check('nothing linked, nothing priced', estimate(tu, j0, book).price === 0);
const two = takeoff([page([count('WC', 2)], 1), page([count('WC', 3)], 2)], editFixture(j0, 'WC', { extra: 1 }));
check('counts add up by sheet, with typed ones and their pipe', two.fixtures[0].count === 6 && two.fixtures[0].typed === 1 && near(pipe(two, 'D-1')!.ft, 54));
const linked = asFixture(count(null, 3), 'pl-wc', j0.fixtures);
check('linking names a “Count 3”; your own name stays', linked.label === 'Toilet' && asFixture(linked, 'pl-lav', j0.fixtures).label === 'Bathroom sink and faucet' && asFixture({ ...linked, label: 'Suite 2' }, 'pl-lav', j0.fixtures).label === 'Suite 2');
const byOthers = estimate(two, editFixture(j0, 'WC', { supplied: true }), book);
const rows = takeoff([page([count('WC', 2)])], editFixture(j0, 'WC', { supplied: true }));
check('bought by others: parts, pipe and labour only', scope(estimate(rows, j0, book), 'fixture')!.materialCost === 70 && byOthers.price > 0);

// ---------- conditions, fees, warnings ----------
const hard = estimate(t0, job({ condition: 'hard' }), book);
check('very difficult: hours × 1.5, same materials', near(hard.labourHours, e0.labourHours * 1.5, 1e-6) && hard.materialCost === e0.materialCost);
check('permit joins the tests', scope(estimate(t0, job({ permit: 300 }), book), 'fees')!.price === 712.5);
check('…nothing on an empty job', estimate(takeoff([], job({ permit: 300 })), job({ permit: 300 }), book).price === 0);
const bare = plumbingWarnings(takeoff([page([count('LAV', 2)])], j0), j0).join(' | ');
check('fixtures alone: asks for runs and a water heater', /No P-1, D-1 runs traced/.test(bare) && /No water heater/.test(bare), bare);
const whole = [count('LAV', 2), count('WH', 1), run('coldwater', 30, { hot: true }), run('drain', 12, { pipe: 'pl-d1' }), run('gaspipe', 9)];
check('a complete job has nothing to check', plumbingWarnings(takeoff([page(whole)], j0), j0).length === 0, plumbingWarnings(takeoff([page(whole)], j0), j0).join('|'));
check('…a supplied hookup with no price is fine', !plumbingWarnings(takeoff([page([count('DW', 1)])], j0), j0).some((w) => /no price/.test(w)));

// ---------- saving, templates, rates ----------
const typed = { ...editFixture(stack, 'WC', { extra: 5, price: 400 }), permit: 200, other: 9 };
const tpl = parseJob(jobForTemplate(JSON.stringify(typed)));
check('a template keeps prices, not this building’s numbers', tpl.fixtures[0].price === 400 && tpl.fixtures[0].extra === 0 && tpl.permit === 0 && tpl.other === 0 && tpl.risers.length === 0);
check('…and says what it holds', describeJob(JSON.stringify(typed)) === '18 plumbing fixtures and their pipe');
check('damaged or partial saves are filled in', parseJob('{oops').fixtures.length === 18 && parseJob('null').pipes.length === 13 && parseJob('{"usual":{"drain":"pl-d2"}}').usual.vent === 'pl-d1');
check('new ones get a free code', newFixture([...j0.fixtures, { ...j0.fixtures[0], code: 'F-20' }]).code === 'F-21' && newPipe(j0.pipes).code === 'P-14');
const leaves = (o: object, at = ''): string[] => Object.entries(o).flatMap(([k, v]) => (typeof v === 'number' ? [at + k] : leaves(v, `${at}${k}.`)));
check('every rate can be edited', leaves(book).sort().join() === [...RATE_PATHS].sort().join());
const store = new Map<string, string>();
(globalThis as any).localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) };
savePlumbingPriceBook(withRate(book, 'hangers.dwv', 9));
check('rates are saved and read back', rateAt(loadPlumbingPriceBook(), 'hangers.dwv') === 9 && loadPlumbingPriceBook().labourRate === 90);

// ---------- with the other tools ----------
const pipes = [run('coldwater', 5), run('hotwater', 5), run('drain', 5), run('vent', 5), run('underslab', 5), run('gaspipe', 5)];
check('no other tool prices pipe', TOOLS.filter((t) => t.id !== 'plumbing').every((t) => itemsFor(t, pipes).length === 0));
check('Plumbing prices no walls or wiring', !toolKnows(plumbingTool, run('wall', 10)) && !toolKnows(plumbingTool, run('circuit', 10)));
check('project card counts linked fixtures', plumbingTool.projectCardLine!([{ items: [count('WC', 4), count(null, 9), forElectric], deduct: true }], 2.4, 'imperial') === '4 plumbing fixtures');

// ---------- random jobs against a second, plain calculation ----------
let seed = 11;
const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
const pick = <T,>(a: readonly T[]) => a[Math.floor(rnd() * a.length)];
const USE: Record<string, string> = { coldwater: 'water', hotwater: 'water', drain: 'dwv', vent: 'dwv', underslab: 'buried', gaspipe: 'gas' };
let bad = '';
for (let i = 0; i < 500 && !bad; i++) {
  let j = job({
    gapFt: Math.round(rnd() * 3), waterFrom: pick(['above', 'below'] as const), insulate: pick(['none', 'hot', 'both'] as const), dig: rnd() < 0.5,
    condition: pick(['normal', 'difficult', 'hard'] as const), permit: Math.round(rnd() * 300),
    risers: Array.from({ length: Math.floor(rnd() * 3) }, (_, k) => ({ id: `r${k}`, kind: pick(Object.keys(USE)) as any, pipe: pick(['', 'pl-d2', 'pl-p2']), ft: Math.round(rnd() * 30), qty: Math.floor(rnd() * 3) })),
  });
  for (const p of ['P-1', 'D-1', 'U-2']) if (rnd() < 0.2) j = editPipe(j, p, { avgFt: Math.round(rnd() * 40) });
  if (rnd() < 0.4) j = editFixture(j, pick(j.fixtures).code, { extra: Math.ceil(rnd() * 5), drain: pick(['', 'none', 'pl-d2', 'pl-u2', 'gone']), waterPipe: pick(['', 'pl-p3', 'pl-d1']) });
  const h = 8 + Math.round(rnd() * 6);
  const pages = Array.from({ length: 1 + Math.floor(rnd() * 3) }, (_, p) =>
    page(Array.from({ length: 1 + Math.floor(rnd() * 8) }, () =>
      rnd() < 0.5
        ? count(pick(j.fixtures).code, 1 + Math.floor(rnd() * 12))
        : run(pick(Object.keys(USE)), 1 + rnd() * 100, { pipe: pick(['', '', 'pl-p2', 'pl-d2', 'pl-d4', 'pl-u1', 'none']), hot: rnd() < 0.4 }),
    ), p + 1, h));
  const t = takeoff(pages, j);
  const e = estimate(t, j, book);
  // Every pipe on its own, one at a time.
  const ft: Record<string, number> = {};
  let hot = 0, cold = 0;
  const find = (kind: string, id: string, buriedToo = false): any =>
    id === 'none' ? null : j.pipes.find((p) => p.id === id && (p.use === USE[kind] || (buriedToo && p.use === 'buried'))) ?? j.pipes.find((p) => p.id === (j.usual as any)[kind]);
  const put = (p: any, kind: string, x: number) => { ft[p.code] = (ft[p.code] ?? 0) + x; if (kind === 'hotwater') hot += x; if (kind === 'coldwater') cold += x; };
  const fixture = (f: any) => {
    const end = (kind: string, p: any, x: number) => p && put(p, kind, p.avgFt !== null ? p.avgFt : x);
    const supply = j.waterFrom === 'above' ? h + j.gapFt - f.waterIn / 12 : j.gapFt + f.waterIn / 12;
    if (/cold|both/.test(f.water)) end('coldwater', find('coldwater', f.waterPipe), supply);
    if (/hot|both/.test(f.water)) end('hotwater', find('hotwater', f.waterPipe), supply);
    end('gaspipe', find('gaspipe', f.gas), supply);
    end('drain', find('drain', f.drain, true), j.gapFt + f.drainIn / 12);
    end('vent', find('vent', f.vent), h + j.gapFt - f.drainIn / 12);
  };
  for (const pg of pages)
    for (const m of pg.items) {
      if (m.kind === 'count') { const f = j.fixtures.find((x) => x.id === m.tools.plumbing.fixture); m.points.forEach(() => fixture(f)); continue; }
      const p = find(m.purpose, m.tools?.plumbing?.pipe ?? '');
      if (!p || p.avgFt !== null) continue;
      put(p, m.purpose, m.totalMeters / M);
      if (m.purpose === 'coldwater' && m.tools?.plumbing?.hot) put(p, 'hotwater', m.totalMeters / M);
    }
  for (const f of j.fixtures) for (let k = 0; k < f.extra; k++) fixture(f);
  for (const r of j.risers) for (let k = 0; k < r.qty; k++) put(find(r.kind, r.pipe), r.kind, r.ft);
  for (const p of j.pipes) {
    const r = pipe(t, p.code);
    if (!near(r?.ft ?? 0, ft[p.code] ?? 0, 1e-6)) bad = `job ${i}: ${p.code} ${r?.ft} vs ${ft[p.code]}`;
    if (r && p.avgFt === null && !near(r.planFt + r.addedFt + r.riserFt, r.ft, 1e-6)) bad = `job ${i}: ${p.code} parts ≠ total`;
  }
  const sum = (k: 'hotFt' | 'coldFt') => t.pipes.reduce((s, r) => s + r[k], 0);
  if (!near(sum('hotFt'), hot, 1e-6) || !near(sum('coldFt'), cold, 1e-6)) bad = `job ${i}: hot ${sum('hotFt')} vs ${hot}`;
  const cents = (x: number) => Math.round(x * 100);
  if (cents(e.price) !== e.scopes.reduce((s, x) => s + cents(x.price), 0)) bad = `job ${i}: price ≠ scopes`;
  if (!near(e.stages.underground + e.stages.rough + e.stages.finish, e.labourHours, 1e-6)) bad = `job ${i}: stages ≠ hours`;
  if (e.scopes.some((s) => !Number.isFinite(s.price) || s.price <= 0)) bad = `job ${i}: a scope with no price`;
}
check('500 random jobs match a one-pipe-at-a-time count', !bad, bad);

// ---------- fittings counted one by one ----------
{
  const at = (...c: [number, number][]) => c.map(([x, y]) => ({ x, y }));
  check('bends: corners count, a wobble and a doubled point don’t', bendsOf(at([0, 0], [10, 0], [10, 10], [20, 10])) === 2 && bendsOf(at([0, 0], [10, 0], [20, 1])) === 0 && bendsOf(at([0, 0], [10, 0], [10, 0], [10, 10], [10, 10])) === 1 && bendsOf(at([0, 0], [5, 5], [10, 5])) === 1 && bendsOf(at([0, 0])) === 0);
  check('joints: 12 ft has none, 12.1 one, 36 two; a coil none', [12, 12.1, 36].map((x) => jointsIn(x, 12)).join() === '0,1,2' && jointsIn(500, 0) === 0);
  const bent = (m: any, ...c: [number, number][]) => ({ ...m, points: at(...c) });
  const cj = editPipe(job({ fittingsBy: 'count', risers: [{ id: 'r', kind: 'drain', pipe: 'pl-d1', ft: 30, qty: 2 }] }), 'D-1', { elbow: 3, tee: 4, coupling: 2 });
  // Two sinks: an elbow and a tee each on the drain and on the vent, all
  // D-1 = 4 + 4. A 30 ft run with one bend: + 1 elbow, 2 couplings. Two
  // 30 ft risers: + 4 elbows, 4 couplings. 9 elbows, 4 tees, 6 couplings.
  const items = [count('LAV', 2), bent(run('drain', 30, { pipe: 'pl-d1' }), [0, 0], [15, 0], [15, 15])];
  const t = takeoff([page(items)], cj);
  const d = pipe(t, 'D-1')!;
  check('1½ in. ABS: 9 elbows, 4 tees, 6 couplings', JSON.stringify(d.fits) === JSON.stringify({ elbow: 9, tee: 4, coupling: 6 }), JSON.stringify(d.fits));
  const e = estimate(t, cj, book);
  check('…priced each: 27 + 16 + 12, and no share on top', line(e, /D-1.*elbows/)!.cost === 27 && line(e, /D-1.*tees/)!.cost === 16 && line(e, /D-1.*couplings/)!.cost === 12 && !line(e, /fittings and joints/));
  const more = editPipe(cj, 'D-1', { more: { elbow: 2, tee: -1, coupling: -99 } });
  const em = estimate(takeoff([page(items)], more), more, book);
  check('…typed more and fewer; never below none', line(em, /D-1.*elbows/)!.qty === 11 && line(em, /D-1.*tees/)!.qty === 3 && !line(em, /D-1.*couplings/));
  check('…labour doesn’t move', e.labourCost === estimate(t, { ...cj, fittingsBy: 'share' }, book).labourCost);
  const hot = takeoff([page([bent(run('coldwater', 30, { hot: true }), [0, 0], [15, 0], [15, 15])])], cj);
  check('cold + hot traced once: a bend is two elbows; PEX has no couplings', JSON.stringify(pipe(hot, 'P-1')!.fits) === JSON.stringify({ elbow: 2, tee: 0, coupling: 0 }));
  const avg = editPipe(cj, 'D-1', { avgFt: 15 });
  check('priced by the hookup: traced bends add none', JSON.stringify(pipe(takeoff([page([count('LAV', 1), items[1]])], { ...avg, risers: [] }), 'D-1')!.fits) === JSON.stringify({ elbow: 2, tee: 2, coupling: 2 }));
  // A 60 ft main, one branch in from each side (one an inch short of it),
  // a line that only crosses, and one that carries the main on.
  const pt = (x: number, y: number) => [x, y] as [number, number];
  const d2 = (kind: string, ft: number, ...c: [number, number][]) => bent(run(kind, ft, { pipe: kind === 'coldwater' ? 'pl-p1' : 'pl-u2' }), ...c);
  const main = (kind: string) => [d2(kind, 60, pt(0, 0), pt(60, 0)), d2(kind, 10, pt(20, 10), pt(20, 0)), d2(kind, 10, pt(40, -10), pt(40, -0.08)), d2(kind, 20, pt(30, -10), pt(30, 10)), d2(kind, 15, pt(60, 0), pt(75, 0))];
  const jj = job({ fittingsBy: 'count' });
  check('drains: 2 branches are 2 wyes; crossing and carrying on are none', pipe(takeoff([page(main('underslab'))], jj), 'U-2')!.fits.wye === 2);
  check('…water: 2 tees, no wyes', (() => { const f = pipe(takeoff([page(main('coldwater'))], jj), 'P-1')!.fits; return f.tee === 2 && !f.wye; })());
  check('…a branch into another size is a wye on the bigger line it meets', (() => { const x = main('underslab'); x[1] = withPlumbing(x[1], { pipe: 'pl-u1' }); const got = takeoff([page(x)], jj); return pipe(got, 'U-2')!.fits.wye === 2 && !pipe(got, 'U-1')!.fits.wye; })());
  check('…three ends meeting at a point are one wye', pipe(takeoff([page([d2('underslab', 10, pt(0, 0), pt(10, 0)), d2('underslab', 10, pt(10, 0), pt(20, 0)), d2('underslab', 10, pt(10, 0), pt(10, 10))])], jj), 'U-2')!.fits.wye === 1);
  check('…a drain in the ceiling and one in the ground join; a vent and a drain don’t', (() => { const t2 = takeoff([page([d2('underslab', 60, pt(0, 0), pt(60, 0)), bent(run('drain', 10), pt(20, 10), pt(20, 0)), bent(run('vent', 10), pt(40, 10), pt(40, 0))])], jj); return pipe(t2, 'U-2')!.fits.wye === 1 && !pipe(t2, 'D-1')?.fits.wye; })());
  const ej = estimate(takeoff([page(main('underslab'))], jj), jj, book);
  check('…priced each, the labour not moved', line(ej, /U-2.*wyes/)!.cost === 44 && ej.labourCost === estimate(takeoff([page(main('underslab'))], { ...jj, joins: false }), { ...jj, joins: false }, book).labourCost);
  check('a job saved before wyes: none counted, same price', (() => { const was = { ...jj, joins: undefined, pipes: jj.pipes.map(({ wye: _w, ...p }) => p) }; const o = parseJob(JSON.stringify(was)); const off = { ...jj, joins: false }; return o.joins === false && o.pipes.find((p) => p.code === 'U-2')!.wye === 22 && estimate(takeoff([page(main('underslab'))], o), o, book).price === estimate(takeoff([page(main('underslab'))], off), off, book).price; })());
  const old = JSON.stringify({ ...j0, fittingsBy: undefined, pipes: j0.pipes.map(({ elbow: _e, tee: _t, coupling: _c, more: _m, ...p }) => p) });
  const oldJob = parseJob(old);
  check('a job saved before this: by share, same price', oldJob.fittingsBy === 'share' && estimate(takeoff([page(items0)], oldJob), oldJob, book).price === e0.price);
  check('a template keeps the way of counting, not what was typed', (() => { const x = parseJob(jobForTemplate(JSON.stringify(more))); return x.fittingsBy === 'count' && x.pipes.every((p) => p.more.elbow === 0 && p.more.tee === 0); })());
}

console.log(fails ? `\n${fails} FAILED` : '\nALL PASS');
if (fails) process.exitCode = 1;
