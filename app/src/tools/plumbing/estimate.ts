/**
 * Plumbing pricing, in two steps:
 *
 *   takeoff()  symbol counts → fixtures; runs and risers → feet of each
 *              pipe, with the ups and downs at each fixture
 *   estimate() quantities + job + price book → material list, labour hours
 *              and the price, by scope
 *
 * Pure functions, so the unit tests can check every number.
 *
 * Rules worth knowing:
 *  - Only counts linked to a fixture are priced. Others are listed as not
 *    linked yet, unless another trade has them.
 *  - Pipe runs job.gapFt above the ceiling or below the floor. A drain
 *    drops from the fixture to below the floor; its vent rises from the
 *    same point to above the ceiling. Water and gas come from above or
 *    below, as the job says; hot and cold are a pipe each.
 *  - A pipe with an average length per hookup uses that and nothing else:
 *    its traced runs and the pipe at fixtures add none. Risers are typed on
 *    purpose, so they always count.
 *  - A cold run marked "Cold + hot" is two pipes of the same size.
 *  - Fittings are a share of the pipe's cost, or counted one by one when the
 *    job says so (shared/fittings.ts). Labour is by the foot either way.
 *  - Counting them, a traced run that ends on another of its own kind adds a
 *    wye to a drain, a tee to anything else (shared/joins.ts).
 *  - Under-slab pipe gets no hangers; it gets digging (when it's ours) and
 *    bedding.
 */
import type { ToolPage } from '../types';
import { mat, per, priceScope, round2, totalScopes, up, whole, type LabourLine, type MaterialLine, type Scope as AnyScope, type Totals } from '../shared/lines';
import { countedElsewhere } from '../shared/counts';
import { addFits, bendsOf, fittingLines, jointsIn, noFits, type Fits } from '../shared/fittings';
import { joinsOf, type Traced } from '../shared/joins';
import type { PlumbingChoice } from './choices';
import type { PlumbingPriceBook } from './priceBook';
import {
  drainPipeOf, fixtureOf, pipeFor, runKindOf, tagsOf,
  type Fixture, type FixtureGroup, type PipeType, type PipeUse, type PlumbingJob,
} from './job';

const FT_PER_M = 1 / 0.3048; // exact

export interface FixtureRow {
  fixture: Fixture;
  /** Found on the plan, by page, and typed. */
  pages: { pageNum: number; count: number }[];
  typed: number;
  count: number;
}

export interface PipeRow {
  pipe: PipeType;
  /** Runs traced, and their length (cold + hot counts twice). */
  runs: number;
  planFt: number;
  /** Added at fixtures, and typed as risers. */
  addedFt: number;
  riserFt: number;
  /** Fixture connections on it. */
  hookups: number;
  /** What to install, and how much of it carries cold and hot water. */
  ft: number;
  coldFt: number;
  hotFt: number;
  /** Fittings the plan shows. */
  fits: Fits;
}

export interface Takeoff {
  fixtures: FixtureRow[];
  pipes: PipeRow[];
  /** Counts not linked to a fixture, and their symbols. */
  untagged: { counts: number; symbols: number };
  /** Runs with no pipe type left for them. */
  unpiped: number;
}

export function takeoff(pages: readonly ToolPage[], job: PlumbingJob, defaultHeightM = 2.4384): Takeoff {
  const fixtures = new Map<string, FixtureRow>();
  const pipes = new Map<string, PipeRow>();
  const t: Takeoff = { fixtures: [], pipes: [], untagged: { counts: 0, symbols: 0 }, unpiped: 0 };

  const fixtureRow = (fixture: Fixture): FixtureRow => {
    const had = fixtures.get(fixture.id);
    if (had) return had;
    const row: FixtureRow = { fixture, pages: [], typed: 0, count: 0 };
    fixtures.set(fixture.id, row);
    return row;
  };
  const pipeRow = (pipe: PipeType): PipeRow => {
    const had = pipes.get(pipe.id);
    if (had) return had;
    const row: PipeRow = { pipe, runs: 0, planFt: 0, addedFt: 0, riserFt: 0, hookups: 0, ft: 0, coldFt: 0, hotFt: 0, fits: noFits() };
    pipes.set(pipe.id, row);
    return row;
  };
  const lay = (row: PipeRow, kind: PlumbingChoice, ft: number) => {
    row.ft += ft;
    if (kind === 'coldwater') row.coldFt += ft;
    if (kind === 'hotwater') row.hotFt += ft;
  };

  /** Pipe up and down to `n` fixtures in rooms this high. */
  const hookUp = (f: Fixture, n: number, ceilingFt: number) => {
    const connect = (kind: PlumbingChoice, pipe: PipeType | null, ft: number) => {
      if (!pipe) return;
      const row = pipeRow(pipe);
      row.hookups += n;
      const each = pipe.avgFt ?? ft;
      if (pipe.avgFt === null) row.addedFt += each * n;
      lay(row, kind, each * n);
      addFits(row.fits, n, n, n * jointsIn(each, pipe.stockFt));
    };
    const top = ceilingFt + job.gapFt;
    const at = f.waterIn / 12;
    const supply = job.waterFrom === 'above' ? Math.max(0, top - at) : at + job.gapFt;
    if (f.water === 'cold' || f.water === 'both') connect('coldwater', pipeFor('coldwater', f.waterPipe, job), supply);
    if (f.water === 'hot' || f.water === 'both') connect('hotwater', pipeFor('hotwater', f.waterPipe, job), supply);
    if (f.gas !== 'none') connect('gaspipe', pipeFor('gaspipe', f.gas, job), supply);
    if (f.drain !== 'none') connect('drain', drainPipeOf(f, job), f.drainIn / 12 + job.gapFt);
    if (f.vent !== 'none') connect('vent', pipeFor('vent', f.vent, job), Math.max(0, top - f.drainIn / 12));
  };

  for (const pg of pages) {
    const traced: Traced<{ row: PipeRow; wye: boolean }>[] = [];
    const ceilingFt = pg.defaultHeightM * FT_PER_M;
    for (const m of pg.items) {
      if (m.kind === 'count') {
        const f = fixtureOf(m, job.fixtures);
        if (!f) {
          if (tagsOf(m).fixture !== 'none' && !countedElsewhere(m, 'plumbing')) {
            t.untagged.counts++;
            t.untagged.symbols += m.points.length;
          }
          continue;
        }
        const row = fixtureRow(f);
        const n = m.points.length;
        const at = row.pages.find((p) => p.pageNum === pg.pageNum);
        if (at) at.count += n;
        else row.pages.push({ pageNum: pg.pageNum, count: n });
        row.count += n;
        hookUp(f, n, ceilingFt);
        continue;
      }
      const kind = runKindOf(m);
      if (!kind || m.kind !== 'length') continue;
      const tags = tagsOf(m);
      const pipe = pipeFor(kind, tags.pipe, job);
      if (!pipe) {
        if (tags.pipe !== 'none') t.unpiped++;
        continue;
      }
      const row = pipeRow(pipe);
      const plan = m.totalMeters * FT_PER_M;
      row.runs++;
      for (const k of kind === 'coldwater' && tags.hot ? (['coldwater', 'hotwater'] as const) : [kind]) {
        row.planFt += plan;
        if (pipe.avgFt !== null) continue;
        lay(row, k, plan);
        addFits(row.fits, bendsOf(m.points), 0, jointsIn(plan, pipe.stockFt));
        const wye = k === 'drain' || k === 'underslab';
        traced.push({ system: wye ? 'drain' : k, points: m.points, meters: m.totalMeters, on: { row, wye } });
      }
    }
    if (job.joins)
      for (const { row, wye } of joinsOf(traced)) {
        if (wye) row.fits.wye = (row.fits.wye ?? 0) + 1;
        else addFits(row.fits, 0, 1, 0);
      }
  }

  const ceilingFt = (pages[0]?.defaultHeightM ?? defaultHeightM) * FT_PER_M;
  for (const f of job.fixtures) {
    if (f.extra <= 0) continue;
    const row = fixtureRow(f);
    row.typed += f.extra;
    row.count += f.extra;
    hookUp(f, f.extra, ceilingFt);
  }
  for (const r of job.risers) {
    const pipe = pipeFor(r.kind, r.pipe, job);
    const ft = r.ft * r.qty;
    if (!pipe || ft <= 0) continue;
    const row = pipeRow(pipe);
    row.riserFt += ft;
    lay(row, r.kind, ft);
    addFits(row.fits, 2 * r.qty, 0, r.qty * jointsIn(r.ft, pipe.stockFt));
  }

  // In the job's own order.
  t.fixtures = job.fixtures.flatMap((f) => fixtures.get(f.id) ?? []);
  t.pipes = job.pipes.flatMap((p) => pipes.get(p.id) ?? []);
  return t;
}

// ---------------------------------------------------------------------------

export type ScopeId = FixtureGroup | PipeUse | 'fees';
export type Scope = AnyScope<ScopeId>;

export interface Estimate extends Totals {
  scopes: Scope[];
  /** Hours by stage, the way the crew is sent. */
  stages: { underground: number; rough: number; finish: number };
  /** For the totals bar. */
  fixtureCount: number;
  pipeFt: number;
}

const nameOf = (x: { code: string; name: string }) => `${x.code}${x.name ? ` ${x.name}` : ''}`;
const plural = (n: number, one: string) => `${whole(n)} ${one}${n === 1 ? '' : 's'}`;

export function estimate(t: Takeoff, job: PlumbingJob, book: PlumbingPriceBook): Estimate {
  const slow = job.condition === 'normal' ? 1 : job.condition === 'difficult' ? per(book.slow.difficult) : per(book.slow.hard);
  const lab = (task: string, qty: number, unit: string, usual: number): LabourLine => {
    const rate = usual / slow;
    const hours = rate > 0 ? qty / rate : 0;
    return { task, qty, unit, rate, hours, cost: round2(hours * book.labourRate) };
  };
  const each = (hours: number) => (hours > 0 ? 1 / hours : 0);

  const scopes: Scope[] = [];
  const add = (id: ScopeId, name: string, qty: string, m: MaterialLine[], l: LabourLine[]) => {
    const s = priceScope(id, name, qty, m, l, book.markup);
    if (s) scopes.push(s);
  };

  const finish: LabourLine[] = [];
  for (const [id, name, one] of [['fixture', 'Fixtures', 'fixture'], ['outlet', 'Drains & outlets', 'outlet'], ['equipment', 'Equipment', 'unit']] as const) {
    const rows = t.fixtures.filter((r) => r.fixture.group === id);
    const set = rows.map((r) => lab(`Set and connect ${nameOf(r.fixture)}`, r.count, 'pcs', each(r.fixture.finishHours)));
    finish.push(...set);
    add(id, name, plural(rows.reduce((s, r) => s + r.count, 0), one), [
      ...rows.filter((r) => !r.fixture.supplied).map((r) => mat(nameOf(r.fixture), r.count, 'pcs', r.fixture.price)),
      ...rows.map((r) => mat(`${nameOf(r.fixture)}: stops, trap and small parts`, r.count, 'sets', r.fixture.parts)),
    ], [...rows.map((r) => lab(`Rough in ${nameOf(r.fixture)}`, r.count, 'pcs', each(r.fixture.roughHours))), ...set]);
  }

  const pipeWork = (use: PipeUse): { ft: number; m: MaterialLine[]; l: LabourLine[] } => {
    const rows = t.pipes.filter((r) => r.pipe.use === use && r.ft > 0);
    const m: MaterialLine[] = [];
    const l: LabourLine[] = [];
    for (const { pipe, ft, fits } of rows) {
      const need = ft * (1 + book.waste);
      const line = pipe.stockFt > 0
        ? mat(`${nameOf(pipe)}, ${pipe.stockFt} ft`, up(need / pipe.stockFt), 'pcs', round2(pipe.price * pipe.stockFt))
        : mat(nameOf(pipe), up(need), 'ft', pipe.price);
      m.push(line, ...(job.fittingsBy === 'count' ? fittingLines(nameOf(pipe), pipe, fits) : [mat(`${nameOf(pipe)}: fittings and joints`, 1, 'lot', round2(line.cost * pipe.fittings))]));
      l.push(lab(`Run ${nameOf(pipe)}`, ft, 'ft', pipe.ftHr));
    }
    return { ft: rows.reduce((s, r) => s + r.ft, 0), m, l };
  };
  const feet = (ft: number) => (ft >= 0.5 ? `${whole(ft)} ft` : '');
  const hangers = (name: string, ft: number, every: number, cost: number) => mat(name, up(ft / per(every)), 'pcs', cost);

  const water = pipeWork('water');
  const wrapped = job.insulate === 'none' ? 0 : t.pipes.reduce((s, r) => s + r.hotFt + (job.insulate === 'both' ? r.coldFt : 0), 0);
  add('water', 'Water pipe', feet(water.ft), [
    ...water.m,
    hangers('Water pipe clamps', water.ft, book.hangers.waterFt, book.hangers.water),
    mat('Pipe insulation', up(wrapped * (1 + book.waste)), 'ft', book.insulation),
  ], [...water.l, lab('Insulate water pipe', wrapped, 'ft', book.insulationFtHr)]);

  const dwv = pipeWork('dwv');
  add('dwv', 'Drain & vent pipe', feet(dwv.ft), [...dwv.m, hangers('Drain and vent hangers', dwv.ft, book.hangers.dwvFt, book.hangers.dwv)], dwv.l);

  const buried = pipeWork('buried');
  const underSlab = [...buried.l, ...(job.dig ? [lab('Dig and backfill', buried.ft, 'ft', book.trenchFtHr)] : [])];
  add('buried', 'Under-slab drains', feet(buried.ft), [...buried.m, mat('Bedding', up(buried.ft), 'ft', book.beddingPerFt)], underSlab);

  const gas = pipeWork('gas');
  add('gas', 'Gas pipe', feet(gas.ft), [...gas.m, hangers('Gas pipe hangers', gas.ft, book.hangers.gasFt, book.hangers.gas)], gas.l);

  // Tests and fees go with work: none on a job with nothing in it.
  const pipeFt = water.ft + dwv.ft + buried.ft + gas.ft;
  if (scopes.length)
    add('fees', 'Tests, permit and other costs',
      [pipeFt > 0 && book.testHours > 0 ? 'Tests' : '', job.permit > 0 ? 'Permit and inspection' : '', job.other > 0 ? 'Other costs' : ''].filter(Boolean).join(', '),
      [mat('Permit and inspection', job.permit > 0 ? 1 : 0, 'lot', job.permit), mat('Other job costs', job.other > 0 ? 1 : 0, 'lot', job.other)],
      [lab('Fill, test and inspections', pipeFt > 0 ? 1 : 0, 'job', each(book.testHours))]);

  const totals = totalScopes(scopes);
  const hours = (l: LabourLine[]) => l.reduce((s, x) => s + x.hours, 0);
  const underground = hours(underSlab);
  return {
    scopes,
    ...totals,
    stages: { underground, rough: Math.max(0, totals.labourHours - underground - hours(finish)), finish: hours(finish) },
    fixtureCount: t.fixtures.reduce((s, r) => s + r.count, 0),
    pipeFt,
  };
}

/** What to check before sending. */
export function plumbingWarnings(t: Takeoff, job: PlumbingJob): string[] {
  const out: string[] = [];
  const { counts, symbols } = t.untagged;
  const isAre = (n: number, one: string, many: string) => (n === 1 ? one : many);
  if (counts)
    out.push(`${plural(counts, 'count')} (${plural(symbols, 'symbol')}) ${isAre(counts, 'isn’t', 'aren’t')} linked to a fixture, so ${isAre(counts, 'it isn’t', 'they aren’t')} priced. Pick the fixture in the Measurements list, or “Not plumbing”.`);
  if (t.unpiped) out.push(`${plural(t.unpiped, 'run')} left out: no pipe of that kind in This job…`);
  const noPrice = [
    ...t.fixtures.filter((r) => r.fixture.price <= 0 && !r.fixture.supplied).map((r) => r.fixture.code),
    ...t.pipes.filter((r) => r.pipe.price <= 0 && r.ft > 0).map((r) => r.pipe.code),
  ];
  if (noPrice.length) out.push(`${noPrice.join(', ')} ${isAre(noPrice.length, 'has', 'have')} no price yet: set it in This job…`);
  const noHours = t.fixtures.filter((r) => r.fixture.roughHours + r.fixture.finishHours <= 0).map((r) => r.fixture.code);
  if (noHours.length) out.push(`${noHours.join(', ')} ${isAre(noHours.length, 'has', 'have')} no labour hours: set them in This job…`);

  const untraced = t.pipes.filter((r) => r.hookups > 0 && r.runs === 0 && r.riserFt === 0 && r.pipe.avgFt === null).map((r) => r.pipe.code);
  if (untraced.length)
    out.push(`No ${untraced.join(', ')} runs traced: only the pipe up and down at the fixtures is priced. Trace the runs, or set an average length per hookup in This job…`);
  for (const r of t.pipes.filter((x) => x.runs > 0 && x.pipe.avgFt !== null))
    out.push(`${r.pipe.code} is priced at ${r.pipe.avgFt} ft per hookup, so its ${plural(r.runs, 'traced run')} add${r.runs === 1 ? 's' : ''} no pipe.`);

  const heats = (f: Fixture) => f.group === 'equipment' && f.water !== 'none';
  if (t.pipes.some((r) => r.hotFt > 0) && job.fixtures.some(heats) && !t.fixtures.some((r) => heats(r.fixture)))
    out.push('No water heater in this price. If the job needs one, count it or type it in This job…');
  return out;
}
