/**
 * Electrical pricing, in two steps:
 *
 *   takeoff()  symbol counts → devices; runs → feet of each wire, with the
 *              drops the plan doesn't show; home runs → breakers
 *   estimate() quantities + job + price book → material list, labour hours
 *              and the price, by scope
 *
 * Pure functions, so the unit tests can check every number.
 *
 * Rules worth knowing:
 *  - Only counts tagged with a device are priced. Others are listed as
 *    not linked yet.
 *  - Wiring runs above the ceiling (job.aboveFt). Each cable entering a
 *    device adds the height from there down to it, plus slack in the box.
 *  - A home run adds one drop to the panel plus slack; a feeder two; a
 *    low-voltage run one, at its rack.
 *  - A wire with an average length per device uses that and nothing else:
 *    its traced runs and drops add no cable (breakers still count).
 *  - Circuits sharing a home run line: cable is one cable each; pipe is one
 *    pipe with a set of wires per circuit and one shared ground.
 *  - Slack is wire only: pipe gets the drops, not the slack.
 */
import type { ToolPage } from '../types';
import { mat, per, priceScope, round2, totalScopes, up, whole, type LabourLine, type MaterialLine, type Scope as AnyScope, type Totals } from '../shared/lines';
import { countedElsewhere } from '../shared/counts';
import type { ElectricalPriceBook } from './priceBook';
import {
  breakerOf, circuitsOf, deviceOf, dropWireOf, tagsOf, wireOf, wireUseOf,
  type BoxKind, type Breaker, type Device, type ElectricalJob, type SystemId, type WireType,
} from './job';

const FT_PER_M = 1 / 0.3048; // exact

export interface DeviceRow {
  device: Device;
  /** Found on the plan, by page, and typed. */
  pages: { pageNum: number; count: number }[];
  typed: number;
  count: number;
}

export interface WireRow {
  wire: WireType;
  /** Lengths traced, and how many. */
  runs: number;
  planFt: number;
  /** Added: drops to devices and panels, and slack. */
  addedFt: number;
  /** Devices fed by it, and the drops they need. */
  devices: number;
  /** What to install: cable or pipe, and loose wire in the pipe. */
  ft: number;
  pullFt: number;
}

export interface BreakerRow {
  breaker: Breaker;
  /** On home runs, on feeders, and typed. */
  branch: number;
  feeder: number;
  typed: number;
}

export interface Takeoff {
  devices: DeviceRow[];
  wires: WireRow[];
  breakers: BreakerRow[];
  /** Panel spaces the breakers take. */
  spaces: number;
  /** Home runs traced, by circuit. */
  circuits: number;
  /** Counts not tagged with a device, and their symbols. */
  untagged: { counts: number; symbols: number };
  /** Runs with no wire type left for them. */
  unwired: number;
}

export function takeoff(pages: readonly ToolPage[], job: ElectricalJob, book: ElectricalPriceBook, defaultHeightM = 2.4384): Takeoff {
  const devices = new Map<string, DeviceRow>();
  const wires = new Map<string, WireRow>();
  const breakers = new Map<string, BreakerRow>();
  const t: Takeoff = { devices: [], wires: [], breakers: [], spaces: 0, circuits: 0, untagged: { counts: 0, symbols: 0 }, unwired: 0 };

  const wireRow = (wire: WireType): WireRow => {
    const had = wires.get(wire.id);
    if (had) return had;
    const row: WireRow = { wire, runs: 0, planFt: 0, addedFt: 0, devices: 0, ft: 0, pullFt: 0 };
    wires.set(wire.id, row);
    return row;
  };
  const deviceRow = (device: Device): DeviceRow => {
    const had = devices.get(device.id);
    if (had) return had;
    const row: DeviceRow = { device, pages: [], typed: 0, count: 0 };
    devices.set(device.id, row);
    return row;
  };
  const breakerRow = (breaker: Breaker): BreakerRow => {
    const had = breakers.get(breaker.id);
    if (had) return had;
    const row: BreakerRow = { breaker, branch: 0, feeder: 0, typed: 0 };
    breakers.set(breaker.id, row);
    return row;
  };

  /** Wiring to `n` devices in rooms this high. */
  const feed = (d: Device, n: number, ceilingFt: number) => {
    if (d.drops === 0 || n <= 0) return;
    const wire = dropWireOf(d, job.wires);
    if (!wire) return;
    const row = wireRow(wire);
    row.devices += n;
    if (wire.avgFt !== null) {
      row.ft += n * wire.avgFt;
      if (wire.kind === 'pipe') row.pullFt += n * wire.avgFt * wire.wires;
      return;
    }
    const top = ceilingFt + job.aboveFt;
    const down = Math.max(0, top - (d.mountIn === null ? ceilingFt : d.mountIn / 12)) * d.drops * n;
    const slack = book.boxSlackFt * d.drops * n;
    row.addedFt += down + slack;
    if (wire.kind === 'pipe') {
      row.ft += down;
      row.pullFt += (down + slack) * wire.wires;
    } else row.ft += down + slack;
  };

  for (const pg of pages) {
    const ceilingFt = pg.defaultHeightM * FT_PER_M;
    for (const m of pg.items) {
      if (m.kind === 'count') {
        const d = deviceOf(m, job.devices);
        if (!d) {
          if (tagsOf(m).device !== 'none' && !countedElsewhere(m, 'electrical')) {
            t.untagged.counts++;
            t.untagged.symbols += m.points.length;
          }
          continue;
        }
        const row = deviceRow(d);
        const n = m.points.length;
        const at = row.pages.find((p) => p.pageNum === pg.pageNum);
        if (at) at.count += n;
        else row.pages.push({ pageNum: pg.pageNum, count: n });
        row.count += n;
        feed(d, n, ceilingFt);
        continue;
      }
      const use = wireUseOf(m);
      if (!use || m.kind !== 'length') continue;
      const wire = wireOf(m, job.wires);
      if (!wire) {
        if (tagsOf(m).wire !== 'none') t.unwired++;
        continue;
      }
      const row = wireRow(wire);
      const circuits = circuitsOf(m);
      const plan = m.totalMeters * FT_PER_M;
      row.runs++;
      row.planFt += plan;
      if (m.purpose === 'homerun') t.circuits += circuits;
      const breaker = breakerOf(m, wire, job.breakers);
      if (breaker) breakerRow(breaker)[m.purpose === 'feeder' ? 'feeder' : 'branch'] += circuits;
      if (wire.avgFt !== null) continue;
      const ends = m.purpose === 'feeder' ? 2 : m.purpose === 'circuit' ? 0 : 1;
      const down = ends * Math.max(0, ceilingFt + job.aboveFt - job.panelFt);
      const slack = ends * book.panelSlackFt;
      if (wire.kind === 'pipe') {
        row.addedFt += down + slack;
        row.ft += plan + down;
        row.pullFt += (plan + down + slack) * ((wire.wires - 1) * circuits + 1);
      } else {
        row.addedFt += (down + slack) * circuits + plan * (circuits - 1);
        row.ft += (plan + down + slack) * circuits;
      }
    }
  }

  const ceilingFt = (pages[0]?.defaultHeightM ?? defaultHeightM) * FT_PER_M;
  for (const d of job.devices) {
    if (d.extra <= 0) continue;
    const row = deviceRow(d);
    row.typed += d.extra;
    row.count += d.extra;
    feed(d, d.extra, ceilingFt);
  }
  for (const b of job.breakers) if (b.extra > 0) breakerRow(b).typed += b.extra;

  // In the job's own order.
  t.devices = job.devices.flatMap((d) => devices.get(d.id) ?? []);
  t.wires = job.wires.flatMap((w) => wires.get(w.id) ?? []);
  t.breakers = job.breakers.flatMap((b) => breakers.get(b.id) ?? []);
  t.spaces = t.breakers.reduce((s, b) => s + (b.branch + b.feeder + b.typed) * b.breaker.poles, 0);
  return t;
}

// ---------------------------------------------------------------------------

export type ScopeId = SystemId | 'wiring' | 'fees';
export type Scope = AnyScope<ScopeId>;

export interface Estimate extends Totals {
  scopes: Scope[];
  /** For the totals bar. */
  deviceCount: number;
  wireFt: number;
}

const BOX_NAMES: Record<Exclude<BoxKind, 'none'>, string> = {
  device: 'Device box, single', double: 'Device box, double', ceiling: 'Ceiling box', ring: 'Low-voltage ring',
};
const nameOf = (x: { code: string; name: string }) => `${x.code}${x.name ? ` ${x.name}` : ''}`;
const plural = (n: number, one: string) => `${whole(n)} ${one}${n === 1 ? '' : 's'}`;

export function estimate(t: Takeoff, job: ElectricalJob, book: ElectricalPriceBook): Estimate {
  const slow = job.condition === 'normal' ? 1 : job.condition === 'difficult' ? per(book.slow.difficult) : per(book.slow.hard);
  const lab = (task: string, qty: number, unit: string, usual: number): LabourLine => {
    const rate = usual / slow;
    const hours = rate > 0 ? qty / rate : 0;
    return { task, qty, unit, rate, hours, cost: round2(hours * book.labourRate) };
  };

  const deviceLines = (system: SystemId): { count: number; m: MaterialLine[]; l: LabourLine[] } => {
    const rows = t.devices.filter((r) => r.device.system === system);
    const boxes = (['device', 'double', 'ceiling', 'ring'] as const).map((b) =>
      mat(BOX_NAMES[b], rows.filter((r) => r.device.box === b).reduce((s, r) => s + r.count, 0), 'pcs', book.boxes[b]),
    );
    const count = rows.reduce((s, r) => s + r.count, 0);
    return {
      count,
      m: [
        ...rows.filter((r) => !r.device.supplied).map((r) => mat(nameOf(r.device), r.count, 'pcs', r.device.price)),
        ...boxes,
        mat('Connectors, wire nuts, pigtails and screws', count, 'sets', book.smallParts),
      ],
      l: rows.map((r) => lab(`Install ${nameOf(r.device)}`, r.count, 'pcs', r.device.hours > 0 ? 1 / r.device.hours : 0)),
    };
  };

  const wireLines = (use: WireType['use']): { ft: number; m: MaterialLine[]; l: LabourLine[] } => {
    const rows = t.wires.filter((r) => r.wire.use === use);
    const m: MaterialLine[] = [];
    const l: LabourLine[] = [];
    for (const { wire, ft, pullFt } of rows) {
      if (wire.kind === 'pipe') {
        const stock = per(book.pipeStockFt);
        const pipe = mat(`${nameOf(wire)}: pipe, ${stock} ft`, up((ft * (1 + book.pipeWaste)) / stock), 'pcs', round2(wire.price * stock));
        m.push(
          pipe,
          mat(`${nameOf(wire)}: couplings, connectors and straps`, pipe.qty > 0 ? 1 : 0, 'lot', round2(pipe.cost * book.pipeFittings)),
          mat(`${nameOf(wire)}: wire`, up(pullFt * (1 + book.cableWaste)), 'ft', wire.wirePrice),
        );
        l.push(lab(`Run ${nameOf(wire)}`, ft, 'ft', wire.ftHr), lab(`Pull wire in ${nameOf(wire)}`, pullFt, 'ft', book.pullFtHr));
      } else {
        m.push(mat(nameOf(wire), up(ft * (1 + book.cableWaste)), 'ft', wire.price));
        l.push(lab(`Run ${nameOf(wire)}`, ft, 'ft', wire.ftHr));
      }
    }
    const cable = rows.filter((r) => r.wire.kind === 'cable').reduce((s, r) => s + r.ft, 0);
    m.push(mat('Staples and cable straps', up(cable), 'ft', book.cableFixPerFt));
    return { ft: rows.reduce((s, r) => s + r.ft, 0), m, l };
  };

  const breakerLines = (n: (r: BreakerRow) => number) => ({
    count: t.breakers.reduce((s, r) => s + n(r), 0),
    m: t.breakers.map((r) => mat(`Breaker, ${r.breaker.name}`, n(r), 'pcs', r.breaker.price)),
  });

  const scopes: Scope[] = [];
  const add = (id: ScopeId, name: string, qty: string, m: MaterialLine[], l: LabourLine[]) => {
    const s = priceScope(id, name, qty, m, l, book.markup);
    if (s) scopes.push(s);
  };

  for (const [id, name] of [['power', 'Power'], ['lighting', 'Lighting'], ['safety', 'Alarms & exits']] as const) {
    const d = deviceLines(id);
    add(id, name, plural(d.count, 'device'), d.m, d.l);
  }

  const branch = wireLines('branch');
  const onRuns = breakerLines((r) => r.branch + r.typed);
  add('wiring', 'Circuit wiring', [branch.ft >= 0.5 ? `${whole(branch.ft)} ft` : '', onRuns.count ? plural(onRuns.count, 'breaker') : ''].filter(Boolean).join(', '),
    [...branch.m, ...onRuns.m], [...branch.l, lab('Install breakers and land circuits', onRuns.count, 'pcs', book.breakersHr)]);

  const low = deviceLines('low');
  const lowWire = wireLines('low');
  add('low', 'Data & low voltage', [low.count ? plural(low.count, 'device') : '', lowWire.ft >= 0.5 ? `${whole(lowWire.ft)} ft` : ''].filter(Boolean).join(', '),
    [...low.m, ...lowWire.m], [...low.l, ...lowWire.l]);

  const gear = deviceLines('gear');
  const feeders = wireLines('feeder');
  const onFeeders = breakerLines((r) => r.feeder);
  add('gear', 'Panels & feeders', [gear.count ? plural(gear.count, 'panel') : '', feeders.ft >= 0.5 ? `${whole(feeders.ft)} ft of feeder` : ''].filter(Boolean).join(', '),
    [...gear.m, ...feeders.m, ...onFeeders.m], [...gear.l, ...feeders.l, lab('Install feeder breakers', onFeeders.count, 'pcs', book.breakersHr)]);

  // Fees go with work: none on a job with nothing in it.
  if (scopes.length)
    add('fees', 'Permit and other costs', [job.permit > 0 ? 'Permit and inspection' : '', job.other > 0 ? 'Other costs' : ''].filter(Boolean).join(', '),
      [mat('Permit and inspection', job.permit > 0 ? 1 : 0, 'lot', job.permit), mat('Other job costs', job.other > 0 ? 1 : 0, 'lot', job.other)], []);

  return {
    scopes,
    ...totalScopes(scopes),
    deviceCount: t.devices.reduce((s, r) => s + r.count, 0),
    wireFt: branch.ft + lowWire.ft + feeders.ft,
  };
}

/** What to check before sending. */
export function electricalWarnings(t: Takeoff, job: ElectricalJob): string[] {
  const out: string[] = [];
  const { counts, symbols } = t.untagged;
  if (counts)
    out.push(`${plural(counts, 'count')} (${plural(symbols, 'symbol')}) ${counts === 1 ? 'isn’t' : 'aren’t'} linked to a device, so ${counts === 1 ? 'it isn’t' : 'they aren’t'} priced. Pick the device in the Measurements list, or “Not electrical”.`);
  if (t.unwired) out.push(`${plural(t.unwired, 'run')} left out: no wire of that kind in This job…`);
  const noPrice = [
    ...t.devices.filter((r) => r.device.price <= 0 && !r.device.supplied).map((r) => r.device.code),
    ...t.wires.filter((r) => r.wire.price <= 0 && r.ft > 0).map((r) => r.wire.code),
    ...t.breakers.filter((r) => r.breaker.price <= 0 && r.branch + r.feeder + r.typed > 0).map((r) => `Breaker ${r.breaker.name}`.trim()),
  ];
  if (noPrice.length) out.push(`${noPrice.join(', ')} ${noPrice.length === 1 ? 'has' : 'have'} no price yet: set it in This job…`);
  const noHours = t.devices.filter((r) => r.device.hours <= 0).map((r) => r.device.code);
  if (noHours.length) out.push(`${noHours.join(', ')} ${noHours.length === 1 ? 'has' : 'have'} no labour hours: set them in This job…`);

  // Drops left on "Usual" while the circuits are traced in another wire.
  const traced = t.wires.filter((r) => r.wire.use === 'branch' && r.runs > 0 && r.wire.avgFt === null).sort((a, b) => b.planFt - a.planFt)[0];
  const usual = t.devices.filter((r) => r.device.system !== 'low' && r.device.drops > 0 && !job.wires.some((w) => w.id === r.device.wire));
  const drops = usual.length ? dropWireOf(usual[0].device, job.wires) : null;
  if (traced && drops && traced.wire.id !== drops.id)
    out.push(`${usual.map((r) => r.device.code).join(', ')}: the drops at the devices are priced as ${drops.code}, but most of your circuits are traced in ${traced.wire.code}. If the drops are ${traced.wire.code} too, pick it under Drop wire in This job….`);

  const untraced = t.wires.filter((r) => r.devices > 0 && r.runs === 0 && r.wire.avgFt === null).map((r) => r.wire.code);
  if (untraced.length)
    out.push(`No ${untraced.join(' or ')} runs traced: only the drops at the devices are priced. Trace the wiring, or set an average length per device in This job…`);
  const ignored = t.wires.filter((r) => r.runs > 0 && r.wire.avgFt !== null);
  for (const r of ignored)
    out.push(`${r.wire.code} is priced at ${r.wire.avgFt} ft per device, so its ${plural(r.runs, 'traced run')} add${r.runs === 1 ? 's' : ''} no cable.`);

  const branchWork = t.wires.some((r) => r.wire.use === 'branch' && (r.devices > 0 || r.runs > 0));
  if (branchWork && t.breakers.every((b) => b.branch + b.typed === 0))
    out.push('No breakers in this price. Trace a Home run for each circuit, or type how many breakers in This job…');
  const noPanel = job.devices.some((d) => d.system === 'gear') && !t.devices.some((r) => r.device.system === 'gear');
  if (branchWork && noPanel) out.push('No panel in this price. If the job needs one, count it or type it in This job…');
  return out;
}
