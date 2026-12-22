/* Electrical tool maths (tools/electrical), and looking for one sheet's
 * symbol on another (measure/symbolMatch).
 *   node electrical-unit.mjs
 * Expected numbers are worked by hand from the starting price book. */
import { electricalWarnings, estimate, takeoff } from '../app/src/tools/electrical/estimate';
import { ELECTRICAL_DEFAULTS, loadElectricalPriceBook, saveElectricalPriceBook } from '../app/src/tools/electrical/priceBook';
import {
  asDevice, describeJob, dropWireOf, jobForTemplate, newDevice, parseJob, starterJob, withElectrical, type ElectricalJob,
} from '../app/src/tools/electrical/job';
import { RATE_PATHS } from '../app/src/tools/electrical/views/ElectricalRatesModal';
import { rateAt, withRate } from '../app/src/tools/shared/rates';
import { mergeMaterials, mat } from '../app/src/tools/shared/lines';
import { electricalTool } from '../app/src/tools/electrical';
import { TOOLS } from '../app/src/tools/registry';
import { itemsFor, toolKnows } from '../app/src/measure/choices';
import { followCount } from '../app/src/measure/foundCounts';
import { findSymbols } from '../app/src/measure/symbolMatch';

let fails = 0;
const check = (name: string, ok: boolean, d: unknown = '') => {
  if (!ok) fails++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${d !== '' ? `  (${d})` : ''}`);
};
const near = (a: number, b: number, tol = 0.01) => Math.abs(a - b) <= tol;
const M = 0.3048;
const book = structuredClone(ELECTRICAL_DEFAULTS);
const job = (p: Partial<ElectricalJob> = {}): ElectricalJob => ({ ...starterJob(), ...p });
const editDevice = (j: ElectricalJob, code: string, p: object) => ({ ...j, devices: j.devices.map((d) => (d.code === code ? { ...d, ...p } : d)) });
const editWire = (j: ElectricalJob, code: string, p: object) => ({ ...j, wires: j.wires.map((w) => (w.code === code ? { ...w, ...p } : w)) });

let n = 0;
const run = (purpose: string, ft: number, tag: object = {}): any =>
  withElectrical({ id: `m${++n}`, kind: 'length', purpose, label: `${purpose} ${n}`, points: [{ x: 0, y: 0 }, { x: ft, y: 0 }], totalMeters: ft * M, createdAt: 1 } as any, tag);
const count = (code: string | null, k: number, extra: object = {}): any => {
  const d = starterJob().devices.find((x) => x.code === code);
  const m: any = { id: `c${++n}`, kind: 'count', label: `Count ${n}`, points: Array.from({ length: k }, (_, i) => ({ x: i, y: 0 })), countAs: 'none', createdAt: 1, ...extra };
  return d ? withElectrical(m, { device: d.id }) : m;
};
const page = (items: any[], pageNum = 1, ceilingFt = 8) => ({ pageNum, items, defaultHeightM: ceilingFt * M, deduct: true });
const wire = (t: ReturnType<typeof takeoff>, code: string) => t.wires.find((r) => r.wire.code === code);
const scope = (e: ReturnType<typeof estimate>, id: string) => e.scopes.find((s) => s.id === id);
const line = (e: ReturnType<typeof estimate>, re: RegExp) => e.scopes.flatMap((s) => s.materials).find((l) => re.test(l.item));

// ---------- ten receptacles on one circuit, 8 ft ceiling ----------
// Wiring runs at 9 ft. A receptacle at 16 in.: (9 − 1.333) × 2 drops × 10 =
// 153.33 ft, + 1 ft of slack a cable = 20. Circuit 100. Home run 40 + 4 down
// to the panel at 5 ft + 5 slack = 49. Total 322.33 ft of 14/2.
const j0 = job();
const items0 = [count('R', 10), run('circuit', 100), run('homerun', 40)];
const t0 = takeoff([page(items0)], j0, book);
const w1 = wire(t0, 'W-1')!;
check('14/2: 100 + 40 traced, 182.33 added', near(w1.planFt, 140) && near(w1.addedFt, 182.333) && near(w1.ft, 322.333), `${w1.planFt} + ${w1.addedFt}`);
check('one home run = one 15 A breaker, one space', t0.breakers.length === 1 && t0.breakers[0].breaker.name === '15 A' && t0.breakers[0].branch === 1 && t0.spaces === 1);
const e0 = estimate(t0, j0, book);
// Power: 10 × (3 + 3.50 + 1.50) = 80; 4.5 h × 85 = 382.50 → 462.50 × 1.25.
check('Power scope to the cent', scope(e0, 'power')!.materialCost === 80 && scope(e0, 'power')!.labourCost === 382.5 && scope(e0, 'power')!.price === 578.13, scope(e0, 'power')!.price);
// Wiring: 355 ft × 0.75 = 266.25 + 323 × 0.05 = 16.15 + 14 = 296.40;
// 322.333 / 90 h = 304.43, breaker 0.25 h = 21.25 → 622.08 × 1.25.
check('Wiring scope to the cent', scope(e0, 'wiring')!.materialCost === 296.4 && near(scope(e0, 'wiring')!.labourCost, 325.68, 0.001) && scope(e0, 'wiring')!.price === 777.6, `${scope(e0, 'wiring')!.materialCost} ${scope(e0, 'wiring')!.labourCost} ${scope(e0, 'wiring')!.price}`);
check('the price is the scopes’ sum', near(e0.price, 578.13 + 777.6, 0.001) && near(e0.price - e0.cost, e0.markupAmount, 0.001));
check('higher ceilings mean longer drops: 10 ft adds 2 × 20 + 2', near(wire(takeoff([page(items0, 1, 10)], j0, book), 'W-1')!.ft - w1.ft, 42));

// ---------- drops ----------
const drops = (code: string, k = 1, j = j0) => takeoff([page([count(code, k)])], j, book);
check('a ceiling light: 1 ft up to the wiring + 1 ft slack, twice', near(wire(drops('L'), 'W-1')!.ft, 4));
check('a range uses 8/3, one drop', near(wire(drops('RNG'), 'W-4')!.ft, 9 - 0.5 + 1) && !wire(drops('RNG'), 'W-1'));
check('a data outlet uses Cat 6, one drop', near(wire(drops('D'), 'L-1')!.ft, 9 - 16 / 12 + 1));
check('a panel has no drops', drops('PNL').wires.length === 0);
check('mounted above the wiring: no negative drop', near(wire(takeoff([page([count('R', 1)])], editDevice(j0, 'R', { mountIn: 144 }), book), 'W-1')!.ft, 2));
check('a device never drops on feeder cable', dropWireOf({ ...j0.devices[0], wire: 'el-f1' }, j0.wires)?.code === 'W-1');

// ---------- shared home runs, feeders, pipe ----------
const three = takeoff([page([run('homerun', 40, { circuits: 3 })])], j0, book);
check('3 circuits in one line: 3 cables, 3 breakers', near(wire(three, 'W-1')!.ft, 147) && three.breakers[0].branch === 3 && three.circuits === 3);
check('…plan + added is what gets installed', near(wire(three, 'W-1')!.planFt + wire(three, 'W-1')!.addedFt, 147));
const pipe = takeoff([page([run('homerun', 40, { wire: 'el-w6', circuits: 3 })])], j0, book);
check('…in pipe: one pipe, 2 wires a circuit and a shared ground', near(wire(pipe, 'W-6')!.ft, 44) && near(wire(pipe, 'W-6')!.pullFt, 49 * 7), wire(pipe, 'W-6')!.pullFt);
const ep = estimate(pipe, j0, book);
// 44 × 1.05 = 46.2 → 5 lengths × 9.50 = 47.50; fittings 35% = 16.63; 343 × 1.1 = 377.3 → 378 ft × 0.30.
check('…5 lengths, fittings by share, 378 ft of wire', line(ep, /pipe, 10 ft/)!.qty === 5 && line(ep, /couplings/)!.cost === 16.63 && line(ep, /: wire$/)!.qty === 378, JSON.stringify([line(ep, /pipe, 10 ft/)!.qty, line(ep, /couplings/)!.cost, line(ep, /: wire$/)!.qty]));
check('…and no staples for pipe', !line(ep, /Staples/));
const feeder = takeoff([page([run('feeder', 60)])], j0, book);
check('a feeder drops at both ends, on its own 2-pole breaker', near(wire(feeder, 'F-1')!.ft, 60 + 2 * 9) && feeder.breakers[0].feeder === 1 && feeder.spaces === 2);
check('…priced under Panels & feeders', !!scope(estimate(feeder, j0, book), 'gear') && !scope(estimate(feeder, j0, book), 'wiring'));
check('low voltage: one end, no breaker', near(wire(takeoff([page([run('lowvolt', 60)])], j0, book), 'L-1')!.ft, 69) && takeoff([page([run('lowvolt', 60)])], j0, book).breakers.length === 0);
check('“None” leaves a run out; a breaker can be none too', takeoff([page([run('circuit', 50, { wire: 'none' })])], j0, book).wires.length === 0 && takeoff([page([run('homerun', 50, { breaker: 'none' })])], j0, book).breakers.length === 0);
check('a deleted wire falls back to the first that fits', wire(takeoff([page([run('circuit', 50, { wire: 'gone' })])], j0, book), 'W-1')!.runs === 1);
check('no wire left of its kind: counted as left out', takeoff([page([run('feeder', 50)])], { ...j0, wires: j0.wires.filter((w) => w.use !== 'feeder') }, book).unwired === 1);

// ---------- average per device ----------
const avg = editWire(j0, 'W-1', { avgFt: 25 });
const ta = takeoff([page(items0)], avg, book);
check('an average replaces traced lengths and drops', near(wire(ta, 'W-1')!.ft, 250) && ta.breakers[0].branch === 1);
check('…and says the traced runs add no cable', electricalWarnings(ta, avg).some((w) => /25 ft per device, so its 2 traced runs add no cable/.test(w)));

// ---------- counts: tags, typed, sheets ----------
const tu = takeoff([page([count(null, 7), count(null, 2, { countAs: 'door' }), withElectrical(count(null, 5), { device: 'none' })])], j0, book);
check('only a plain, unlinked count asks to be linked', tu.untagged.counts === 1 && tu.untagged.symbols === 7 && electricalWarnings(tu, j0).some((w) => /1 count \(7 symbols\) isn’t linked/.test(w)));
check('…and nothing is priced', estimate(tu, j0, book).price === 0);
const two = takeoff([page([count('R', 4), count('R', 2)], 1), page([count('R', 3)], 2)], editDevice(j0, 'R', { extra: 5 }), book);
check('counts add up by sheet, with typed ones', two.devices[0].count === 14 && JSON.stringify(two.devices[0].pages) === JSON.stringify([{ pageNum: 1, count: 6 }, { pageNum: 2, count: 3 }]) && two.devices[0].typed === 5);
check('typed ones get drops too', wire(two, 'W-1')!.devices === 14);
const renamed = asDevice(count(null, 3), 'el-r', j0.devices);
check('linking names a “Count 3”', renamed.label === 'Duplex receptacle' && renamed.tools?.electrical?.device === 'el-r');
check('…follows a change of device, keeps your own name', asDevice(renamed, 'el-s', j0.devices).label === 'Switch' && asDevice({ ...renamed, label: 'Kitchen plugs' }, 'el-s', j0.devices).label === 'Kitchen plugs');
check('unlinking takes the tag off cleanly', asDevice(renamed, null, j0.devices).tools?.electrical === undefined);
const other = estimate(takeoff([page([count('L', 6)])], editDevice(j0, 'L', { supplied: true }), book), j0, book);
check('bought by others: box, parts and labour only', !line(other, /^L Ceiling light/) && line(other, /Ceiling box/)!.qty === 6 && near(scope(other, 'lighting')!.labourHours, 4.5));

// ---------- conditions, fees, warnings ----------
const hard = estimate(t0, { ...j0, condition: 'hard' }, book);
check('very difficult: hours × 1.5, same materials', near(hard.labourHours, e0.labourHours * 1.5, 1e-6) && hard.materialCost === e0.materialCost);
const fees = estimate(t0, { ...j0, permit: 200, other: 50 }, book);
check('permit and other costs are their own scope', scope(fees, 'fees')!.price === 312.5 && near(fees.price - e0.price, 312.5, 0.001));
check('…but not on a job with nothing in it', estimate(takeoff([], { ...j0, permit: 200 }, book), { ...j0, permit: 200 }, book).price === 0);
const bare = electricalWarnings(takeoff([page([count('R', 10)])], j0, book), j0).join(' | ');
check('devices alone: asks for runs, breakers and a panel', /No W-1 runs traced/.test(bare) && /No breakers/.test(bare) && /No panel/.test(bare), bare);
const whole = [count('R', 10), run('circuit', 100), run('homerun', 40), count('PNL', 1)];
check('a complete job has nothing to check', electricalWarnings(takeoff([page(whole)], j0, book), j0).length === 0);
check('no price, no hours are flagged', electricalWarnings(takeoff([page(whole)], editDevice(j0, 'R', { price: 0, hours: 0 }), book), j0).filter((w) => /^R has no/.test(w)).length === 2);

// ---------- saving, templates, rates ----------
const typed = { ...editDevice(j0, 'R', { extra: 5, price: 4 }), permit: 200, other: 9 };
const tpl = parseJob(jobForTemplate(JSON.stringify(typed)));
check('a template keeps prices, not this building’s numbers', tpl.devices[0].price === 4 && tpl.devices[0].extra === 0 && tpl.permit === 0 && tpl.other === 0);
check('…and says what it holds', describeJob(JSON.stringify(typed)) === '15 electrical devices and their wiring');
check('damaged or empty saves start fresh', parseJob('{oops').devices.length === 15 && parseJob('null').wires.length === 8);
check('a new device gets a free code', newDevice([...j0.devices, { ...j0.devices[0], code: 'E-17' }]).code === 'E-18' && newDevice(j0.devices, 'Pot').name === 'Pot');
const leaves = (o: object, at = ''): string[] => Object.entries(o).flatMap(([k, v]) => (typeof v === 'number' ? [at + k] : leaves(v, `${at}${k}.`)));
check('every rate can be edited', leaves(book).sort().join() === [...RATE_PATHS].sort().join());
const store = new Map<string, string>();
(globalThis as any).localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) };
saveElectricalPriceBook(withRate(book, 'boxes.device', 9));
check('rates are saved and read back', rateAt(loadElectricalPriceBook(), 'boxes.device') === 9 && loadElectricalPriceBook().labourRate === 85);
check('the supplier’s list has one line per item', JSON.stringify(mergeMaterials([mat('Box', 2, 'pcs', 3), mat('Box', 3, 'pcs', 3), mat('Box', 1, 'pcs', 4)]).map((l) => [l.qty, l.cost])) === '[[5,15],[1,4]]');

// ---------- with the other tools ----------
const others = TOOLS.filter((t) => t.id !== 'electrical');
check('no other tool prices wiring', others.every((t) => !toolKnows(t, run('circuit', 10)) && itemsFor(t, [run('homerun', 5), run('feeder', 5), run('lowvolt', 5)]).length === 0));
check('Electrical prices no walls', !toolKnows(electricalTool, { ...run('wall', 10), tools: undefined }));
check('project card counts linked devices', electricalTool.projectCardLine!([{ items: [count('R', 4), count(null, 9)], deduct: true }], 2.4, 'imperial') === '4 electrical devices');

// ---------- random jobs against a second, plain calculation ----------
let seed = 7;
const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
const pick = <T,>(a: readonly T[]) => a[Math.floor(rnd() * a.length)];
let bad = '';
for (let i = 0; i < 500 && !bad; i++) {
  let j = job({ aboveFt: Math.round(rnd() * 4), panelFt: 3 + Math.round(rnd() * 3), condition: pick(['normal', 'difficult', 'hard'] as const), permit: Math.round(rnd() * 300) });
  for (const w of ['W-1', 'L-1', 'W-6']) if (rnd() < 0.2) j = editWire(j, w, { avgFt: Math.round(rnd() * 60) });
  if (rnd() < 0.3) j = editDevice(j, pick(j.devices).code, { extra: Math.ceil(rnd() * 9), wire: 'el-w6' });
  const h = 8 + Math.round(rnd() * 6);
  const pages = Array.from({ length: 1 + Math.floor(rnd() * 3) }, (_, p) =>
    page(Array.from({ length: 1 + Math.floor(rnd() * 8) }, () =>
      rnd() < 0.5
        ? count(pick(j.devices).code, 1 + Math.floor(rnd() * 20))
        : (() => {
            const kind = pick(['circuit', 'homerun', 'feeder', 'lowvolt']);
            return run(kind, 1 + rnd() * 120, { ...(kind === 'homerun' ? { circuits: 1 + Math.floor(rnd() * 3) } : {}), ...(kind === 'circuit' || kind === 'homerun' ? { wire: pick(['', 'el-w2', 'el-w6']) } : {}) });
          })(),
    ), p + 1, h));
  const t = takeoff(pages, j, book);
  const e = estimate(t, j, book);
  // Every drop and run on its own, one cable at a time.
  const ft: Record<string, number> = {};
  const pull: Record<string, number> = {};
  const each = (w: any, down: number, slack: number, sets: number, wires: number) => {
    if (w.kind === 'pipe') { ft[w.code] = (ft[w.code] ?? 0) + down; pull[w.code] = (pull[w.code] ?? 0) + (down + slack) * wires; }
    else ft[w.code] = (ft[w.code] ?? 0) + (down + slack) * sets;
  };
  const one = (d: any) => {
    const w: any = j.wires.find((x) => x.id === d.wire) ?? j.wires.find((x) => x.use === (d.system === 'low' ? 'low' : 'branch'));
    if (!d.drops) return;
    if (w.avgFt !== null) return each(w, w.avgFt, 0, 1, w.wires);
    for (let k = 0; k < d.drops; k++) each(w, Math.max(0, d.mountIn === null ? j.aboveFt : h + j.aboveFt - d.mountIn / 12), 1, 1, w.wires);
  };
  let spaces = 0;
  for (const pg of pages)
    for (const m of pg.items) {
      if (m.kind === 'count') { const d = j.devices.find((x) => x.id === m.tools.electrical.device); m.points.forEach(() => one(d)); continue; }
      const id = m.tools?.electrical?.wire;
      const use = m.purpose === 'feeder' ? 'feeder' : m.purpose === 'lowvolt' ? 'low' : 'branch';
      const w: any = j.wires.find((x) => x.id === id) ?? j.wires.find((x) => x.use === use);
      const c = m.tools?.electrical?.circuits ?? 1;
      if (m.purpose === 'homerun' || m.purpose === 'feeder') spaces += c * j.breakers.find((b) => b.id === w.breaker)!.poles;
      if (w.avgFt !== null) continue;
      const ends = { circuit: 0, homerun: 1, lowvolt: 1, feeder: 2 }[m.purpose as string]!;
      each(w, m.totalMeters / M + ends * Math.max(0, h + j.aboveFt - j.panelFt), ends * 5, c, 2 * c + 1);
    }
  for (const d of j.devices) for (let k = 0; k < d.extra; k++) one(d);
  for (const w of j.wires) {
    const r = wire(t, w.code);
    if (!near(r?.ft ?? 0, ft[w.code] ?? 0, 1e-6) || !near(r?.pullFt ?? 0, pull[w.code] ?? 0, 1e-6)) bad = `job ${i}: ${w.code} ${r?.ft}/${r?.pullFt} vs ${ft[w.code]}/${pull[w.code]}`;
    if (r && w.kind === 'cable' && w.avgFt === null && !near(r.planFt + r.addedFt, r.ft, 1e-6)) bad = `job ${i}: ${w.code} plan + added ≠ installed`;
  }
  if (t.spaces !== spaces) bad = `job ${i}: spaces ${t.spaces} vs ${spaces}`;
  const cents = (x: number) => Math.round(x * 100);
  if (cents(e.price) !== e.scopes.reduce((s, x) => s + cents(x.price), 0)) bad = `job ${i}: price ≠ scopes`;
  if (e.scopes.some((s) => !Number.isFinite(s.price) || s.price <= 0)) bad = `job ${i}: a scope with no price`;
}
check('500 random jobs match a one-cable-at-a-time count', !bad, bad);

// ---------- one sheet's symbol on another ----------
const W = 400, H = 300;
const sheet = (marks: [number, number, 'plus' | 'box'][], w = W, h = H) => {
  const data = new Uint8ClampedArray(w * h * 4).fill(255);
  const ink = (x: number, y: number) => { for (const c of [0, 1, 2]) data[(y * w + x) * 4 + c] = 0; };
  for (const [cx, cy, kind] of marks)
    for (let i = -12; i <= 12; i++)
      for (const o of [0, 1]) {
        if (kind === 'plus') { ink(cx + i, cy + o); ink(cx + o, cy + i); if (i > 0) ink(cx + i, cy + i); }
        else { ink(cx + i, cy - 12 + o); ink(cx + i, cy + 11 + o); ink(cx - 12 + o, cy + i); ink(cx + 11 + o, cy + i); }
      }
  return { data, width: w, height: h };
};
const first = sheet([[60, 60, 'plus'], [200, 100, 'box']]);
const second = sheet([[101, 73, 'plus'], [251, 203, 'plus'], [317, 90, 'plus'], [60, 60, 'box'], [180, 240, 'box']]);
const rect = { x: 44, y: 44, w: 33, h: 33 };
const hits = findSymbols(second, rect, {}, first);
check('finds the 3 copies on the other sheet, not the boxes', hits.length === 3 && [[101, 73], [251, 203], [317, 90]].every(([x, y]) => hits.some((p) => Math.hypot(p.x - x, p.y - y) < 3)), JSON.stringify(hits.map((p) => [p.x, p.y])));
check('…none on a sheet without it, even where the example was', findSymbols(sheet([[60, 60, 'box']]), rect, {}, first).length === 0);
check('…and a smaller sheet is fine', findSymbols(sheet([[40, 40, 'plus']], 90, 80), { x: 188, y: 88, w: 25, h: 25 }, {}, sheet([[200, 100, 'plus']])).length === 1);

// ---------- counts found on other sheets follow the one they came from ----------
const src = count(null, 6, { label: 'Count 1' });
const from = (extra: object = {}) => ({ ...src, id: `f${++n}`, points: [{ x: 9, y: 9 }], foundFrom: src.id, ...extra });
const linked = asDevice(src, 'el-r', j0.devices);
const kept = from({ label: 'Kitchen' });
const moved = followCount({ 1: [src], 2: [from(), run('circuit', 5)], 3: [kept], 4: [count(null, 2)] }, 1, src, linked);
check('found counts take the device and name, keep their own symbols', moved.length === 1 && moved[0][0] === 2 && (moved[0][1][0] as any).tools.electrical.device === 'el-r' && moved[0][1][0].label === 'Duplex receptacle' && (moved[0][1][0] as any).points.length === 1 && moved[0][1].length === 2);
check('…one renamed by hand, and other counts, are left alone', !moved.some(([p]) => p === 3 || p === 4));
check('…and moving a symbol changes nothing elsewhere', followCount({ 2: [from()] }, 1, src, { ...src, points: [] }).length === 0);

console.log(fails ? `\n${fails} FAILED` : '\nALL PASS');
if (fails) process.exitCode = 1;
