/**
 * Concrete & Masonry pricing, in two steps:
 *
 *   takeoff()  runs, shapes and counts × their type's section → concrete,
 *              forms, steel, slab layers, block and brick
 *   estimate() quantities + job + price book → material list, labour hours
 *              and the price, by scope
 *
 * Pure functions, so the unit tests can check every number.
 *
 * Rules worth knowing:
 *  - Doors and windows placed on a wall come off its concrete or units, not
 *    off its forms, steel or filled cores: those go on around the hole.
 *  - Forms are the area touching concrete: both faces of a wall, both sides
 *    of a footing, the edge of a slab. Ends aren't counted.
 *  - Bars at a spacing: one more than the spaces. Bars longer than a 20 ft
 *    length overlap by the book's lap. In a slab of any shape, two layers
 *    of bars run 2 × area ÷ spacing + half the perimeter, which is exact
 *    for a rectangle; saw cuts run 2 × area ÷ spacing − half the perimeter.
 *  - Every bar is also a line on the cut list (cuts.ts). Slab bars, and the
 *    bars of a wall face with no length, are listed as whole bars to fit.
 *  - Concrete is ordered to the next quarter, for each scope and mix. The
 *    small-load charge is for each pour: footings with pads, walls, slabs.
 *  - Core fill per ft comes from the block association's table for 6, 8,
 *    10 and 12 in. block (CMHA TEK 04-02A, tables 3 and 5, waste included).
 */
import type { OpeningMeasurement } from '../../measure/measureStore';
import type { ToolPage } from '../types';
import { mat, per, priceScope, round2, totalScopes, up, whole, type LabourLine, type MaterialLine, type Scope as AnyScope, type Totals } from '../shared/lines';
import { countedElsewhere } from '../shared/counts';
import { openingSizeFt } from '../shared/openings';
import { addCut, barsFor, sortCuts, type Cut } from './cuts';
import type { ConcretePriceBook } from './priceBook';
import {
  BARS, BAR_SIZES, choiceIn, padOf, typeIdOf, typeOf,
  type BarSize, type ConcreteJob, type FootingType, type Mix, type PadType, type SlabType, type UnitType, type WallType,
} from './job';

const FT_PER_M = 1 / 0.3048; // exact
const SF_PER_M2 = 1 / 0.09290304; // exact
export const M3_PER_CF = 0.3048 ** 3;
export const M3_PER_YD3 = 27 * M3_PER_CF;
/** Rebar comes in this length, ft. */
export const BAR_FT = 20;

export type Steel = Partial<Record<BarSize, number>>;

interface Row<T> {
  type: T;
  /** How many were traced (pads: how many there are). */
  count: number;
  ft: number;
  /** Before openings, and after. */
  grossSF: number;
  netSF: number;
}
interface PouredRow<T> extends Row<T> {
  /** Concrete in place, m³, no waste. */
  m3: number;
  formSF: number;
  /** Feet of bar by size, overlaps included, no waste. */
  steel: Steel;
  cuts: Cut[];
}
export interface FootingRow extends PouredRow<FootingType> {
  /** Feet of it that came from walls set to stand on it. */
  underFt: number;
}
export interface WallRow extends PouredRow<WallType> {
  anchors: number;
}
export interface SlabRow extends PouredRow<SlabType> {
  jointFt: number;
}
export interface PadRow extends PouredRow<PadType> {
  pages: { pageNum: number; count: number }[];
  typed: number;
  tubeFt: number;
}
export interface UnitRow extends Row<UnitType> {
  /** Units in the wall, no waste. */
  units: number;
  coreFt: number;
  beamFt: number;
  groutM3: number;
  steel: Steel;
  cuts: Cut[];
  openings: number;
  lintelFt: number;
}

export interface Takeoff {
  footings: FootingRow[];
  walls: WallRow[];
  slabs: SlabRow[];
  pads: PadRow[];
  units: UnitRow[];
  /** Counts not linked to a pad or pier, and their symbols. */
  untagged: { counts: number; symbols: number };
  /** Traced, but no type is left for it. */
  untyped: number;
  /** Doors and windows not placed on a wall, on pages with our walls. */
  loose: number;
  /** Footings were traced, and walls add their own too. */
  bothFootings: boolean;
}

/** Bars at a spacing along a length; 0 when there are none. */
export const barsAlong = (ft: number, spacingIn: number) => (spacingIn > 0 && ft > 0 ? Math.floor((ft * 12) / spacingIn + 1e-6) + 1 : 0);

/** Overlap of two bars, ft. */
export const lapFt = (size: BarSize, lapDia: number) => (BARS[size].mm * lapDia) / 304.8;

/** Bar to buy for one straight length, overlaps included. */
export function barFt(ft: number, size: BarSize, lapDia: number): number {
  if (ft <= BAR_FT) return Math.max(0, ft);
  // A lap can't eat a whole bar.
  const lap = Math.min(lapFt(size, lapDia), BAR_FT / 2);
  return ft + (up((ft - lap) / (BAR_FT - lap)) - 1) * lap;
}

/** Core fill, cu ft per ft: up one core, and along one filled row. */
const CORES: readonly (readonly [thick: number, core: number, beam: number])[] = [
  [6, 0.171, 0.244], [8, 0.241, 0.33], [10, 0.313, 0.37], [12, 0.393, 0.413],
];
export function coreCF(thickIn: number): { core: number; beam: number } {
  const at = CORES.reduce((best, r) => (Math.abs(r[0] - thickIn) < Math.abs(best[0] - thickIn) ? r : best));
  return { core: at[1], beam: at[2] };
}

const addSteel = (to: Steel, size: BarSize, ft: number) => {
  if (ft > 0) to[size] = (to[size] ?? 0) + ft;
};

export function takeoff(pages: readonly ToolPage[], job: ConcreteJob, book: Pick<ConcretePriceBook, 'lapDia' | 'dowelFt'>): Takeoff {
  const footings = new Map<string, FootingRow>();
  const walls = new Map<string, WallRow>();
  const slabs = new Map<string, SlabRow>();
  const pads = new Map<string, PadRow>();
  const units = new Map<string, UnitRow>();
  const t: Takeoff = {
    footings: [], walls: [], slabs: [], pads: [], units: [],
    untagged: { counts: 0, symbols: 0 }, untyped: 0, loose: 0, bothFootings: false,
  };
  const rowOf = <T extends { id: string }, R extends { type: T }>(map: Map<string, R>, type: T, more: Omit<R, keyof Row<T>>): R => {
    const had = map.get(type.id);
    if (had) return had;
    const row = { type, count: 0, ft: 0, grossSF: 0, netSF: 0, ...more } as unknown as R;
    map.set(type.id, row);
    return row;
  };
  const poured = () => ({ m3: 0, formSF: 0, steel: {} as Steel, cuts: [] as Cut[] });
  /** `n` bars this long; one longer than a 20 ft length is several, lapped.
   *  `laps` false: the overlaps are on the cut list but not in the feet
   *  priced (pads and cross bars, which are hardly ever that long). */
  const bars = (row: { type: { code: string }; steel: Steel; cuts: Cut[] }, size: BarSize, n: number, ft: number, what: string, laps = true) => {
    if (n <= 0 || ft <= 0) return;
    const total = barFt(ft, size, book.lapDia);
    addSteel(row.steel, size, n * (laps ? total : ft));
    const cut = (inches: number, k: number) => addCut(row.cuts, { size, where: `${row.type.code} ${what}`, inches, n: k });
    const whole20 = up(total / BAR_FT) - 1;
    cut(BAR_FT * 12, n * whole20);
    cut(up((total - whole20 * BAR_FT) * 12), n);
  };
  /** Bar known only by its total length. */
  const loose = (row: { type: { code: string }; steel: Steel; cuts: Cut[] }, size: BarSize, ft: number, what: string) => {
    addSteel(row.steel, size, ft);
    addCut(row.cuts, { size, where: `${row.type.code} ${what}`, inches: 0, n: ft / BAR_FT });
  };
  let traced = false;
  let under = false;

  const lay = (type: FootingType, ft: number, wall: boolean) => {
    if (ft <= 0) return;
    const row = rowOf<FootingType, FootingRow>(footings, type, { ...poured(), underFt: 0 });
    row.count++;
    row.ft += ft;
    if (wall) row.underFt += ft;
    row.m3 += ft * (type.widthIn / 12) * (type.depthIn / 12) * M3_PER_CF;
    if (type.forms) row.formSF += (2 * ft * type.depthIn) / 12;
    bars(row, type.bar, type.bars, ft, 'along');
    // Short bars stop 3 in. from each side.
    bars(row, type.bar, barsAlong(ft, type.crossIn), (type.widthIn - 6) / 12, 'across', false);
    bars(row, type.bar, barsAlong(ft, type.dowelIn), book.dowelFt, 'dowels', false);
  };
  /** The footing a wall type stands on. */
  const standOn = (id: string, ft: number) => {
    const type = id ? job.footings.find((f) => f.id === id) : undefined;
    if (!type) return;
    under = true;
    lay(type, ft, true);
  };
  const padUp = (type: PadType, n: number): PadRow => {
    const row = rowOf<PadType, PadRow>(pads, type, { ...poured(), pages: [], typed: 0, tubeFt: 0 });
    const round = type.shape === 'round';
    const [l, w, h] = [type.lengthIn / 12, (round ? type.lengthIn : type.widthIn) / 12, type.heightIn / 12];
    const around = round ? Math.PI * l : 2 * (l + w);
    row.count += n;
    row.m3 += n * (round ? (Math.PI / 4) * l * l : l * w) * h * M3_PER_CF;
    if (type.forms === 'form') row.formSF += n * around * h;
    if (type.forms === 'tube') row.tubeFt += n * h;
    // A tie goes round 2 in. inside the face, plus 8 in. of hooks.
    const tie = Math.max(0, around - (round ? (Math.PI * 4) / 12 : 16 / 12)) + 8 / 12;
    bars(row, type.bar, n * type.eachWay, l - 0.5, 'flat', false);
    bars(row, type.bar, n * type.eachWay, w - 0.5, 'flat', false);
    bars(row, type.bar, n * type.upright, h, 'upright');
    if (type.upright > 0) bars(row, type.bar, n * barsAlong(h, type.tieIn), tie, 'ties, before bending', false);
    return row;
  };

  for (const pg of pages) {
    const openings = pg.items.filter((o): o is OpeningMeasurement => o.kind === 'opening');
    let ourWalls = false;

    for (const m of pg.items) {
      if (m.kind === 'count') {
        const type = padOf(m, job.pads);
        if (!type) {
          if (typeIdOf(m) !== 'none' && !countedElsewhere(m, 'concrete')) {
            t.untagged.counts++;
            t.untagged.symbols += m.points.length;
          }
          continue;
        }
        const n = m.points.length;
        const row = padUp(type, n);
        const at = row.pages.find((p) => p.pageNum === pg.pageNum);
        if (at) at.count += n;
        else row.pages.push({ pageNum: pg.pageNum, count: n });
        continue;
      }
      const c = choiceIn(m);
      if (!c || typeIdOf(m) === 'none') continue;
      const runFt = m.kind === 'length' ? m.totalMeters * FT_PER_M : 0;
      const highFt = m.kind === 'length' ? (m.wallHeightM ?? pg.defaultHeightM) * FT_PER_M : 0;
      const shapeSF = m.kind === 'ceiling' ? m.areaM2 * SF_PER_M2 : m.kind === 'area' ? m.floorAreaM2 * SF_PER_M2 : 0;
      const roundFt = m.kind === 'ceiling' || m.kind === 'area' ? m.perimeterM * FT_PER_M : 0;

      if (c === 'footing') {
        const type = typeOf(m, c, job);
        if (!type) t.untyped++;
        else {
          traced = true;
          lay(type, runFt, false);
        }
        continue;
      }
      if (c === 'slab') {
        const type = typeOf(m, c, job);
        if (!type) {
          t.untyped++;
          continue;
        }
        if (shapeSF <= 0) continue;
        const row = rowOf<SlabType, SlabRow>(slabs, type, { ...poured(), jointFt: 0 });
        row.count++;
        row.ft += roundFt;
        row.grossSF += shapeSF;
        row.netSF += shapeSF;
        row.m3 += shapeSF * (type.thickIn / 12) * M3_PER_CF;
        if (type.edge) row.formSF += (roundFt * type.thickIn) / 12;
        if (type.reinf === 'bars' && type.barIn > 0) {
          const lap = Math.min(lapFt(type.bar, book.lapDia), BAR_FT / 2);
          // One bar crosses most small slabs; big ones overlap every length.
          const laps = Math.sqrt(shapeSF) > BAR_FT ? BAR_FT / (BAR_FT - lap) : 1;
          loose(row, type.bar, ((2 * shapeSF * 12) / type.barIn + roundFt / 2) * laps, 'both ways');
        }
        if (type.jointFt > 0) {
          // Cuts across and along, for the rectangle with this area and edge.
          const half = roundFt / 2;
          const gap = Math.sqrt(Math.max(0, half * half - 4 * shapeSF));
          const long = Math.max((half + gap) / 2, Math.sqrt(shapeSF));
          const wide = shapeSF / long;
          row.jointFt += Math.max(0, shapeSF / type.jointFt - wide) + Math.max(0, shapeSF / type.jointFt - long);
        }
        continue;
      }

      // Walls: concrete, block and brick.
      const grossSF = m.kind === 'length' ? runFt * highFt : shapeSF;
      const type: WallType | UnitType | null = typeOf(m, c, job);
      if (!type) {
        t.untyped++;
        continue;
      }
      if (grossSF <= 0) continue;
      ourWalls = true;
      const on = openings.filter((o) => o.assignedTo === m.id && o.sfM2 > 0);
      const netSF = Math.max(0, grossSF - (pg.deduct ? on.reduce((s, o) => s + o.sfM2 * SF_PER_M2, 0) : 0));
      const size = (row: Row<unknown>) => {
        row.count++;
        row.ft += runFt;
        row.grossSF += grossSF;
        row.netSF += netSF;
      };

      if ('vertIn' in type) {
        const row = rowOf<WallType, WallRow>(walls, type, { ...poured(), anchors: 0 });
        size(row);
        row.m3 += netSF * (type.thickIn / 12) * M3_PER_CF;
        row.formSF += 2 * grossSF;
        bars(row, type.bar, type.mats * barsAlong(runFt, type.vertIn), highFt, 'upright');
        bars(row, type.bar, type.mats * barsAlong(highFt, type.horizIn), runFt, 'level');
        row.anchors += barsAlong(runFt, type.anchorFt * 12);
        standOn(type.footing, runFt);
      } else if ('perSqFt' in type) {
        const row = rowOf<UnitType, UnitRow>(units, type, { units: 0, coreFt: 0, beamFt: 0, groutM3: 0, steel: {}, cuts: [], openings: 0, lintelFt: 0 });
        size(row);
        row.units += netSF * type.perSqFt;
        if (type.kind === 'block') {
          // A face has no length, so its cores go by area and it has no rows.
          const coreFt = type.coreIn <= 0 ? 0 : m.kind === 'length' ? barsAlong(runFt, type.coreIn) * highFt : (grossSF * 12) / type.coreIn;
          const beamFt = type.beams * runFt;
          const { core, beam } = coreCF(type.thickIn);
          row.coreFt += coreFt;
          row.beamFt += beamFt;
          row.groutM3 += (coreFt * core + beamFt * beam) * M3_PER_CF;
          if (m.kind === 'length' && coreFt > 0) bars(row, type.bar, barsAlong(runFt, type.coreIn), highFt, 'upright');
          else if (coreFt > 0) loose(row, type.bar, coreFt, 'upright');
          bars(row, type.bar, 2 * type.beams, runFt, 'level');
        }
        row.openings += on.length;
        // 8 in. of bearing at each end.
        row.lintelFt += on.reduce((s, o) => s + openingSizeFt(o).w + 16 / 12, 0);
        standOn(type.footing, runFt);
      }
    }
    if (ourWalls) t.loose += openings.filter((o) => !o.assignedTo).length;
  }
  for (const p of job.pads) if (p.extra > 0) padUp(p, p.extra).typed += p.extra;

  // In the job's own order.
  const inOrder = <T extends { id: string }, R>(list: readonly T[], map: Map<string, R>): R[] => list.flatMap((x) => map.get(x.id) ?? []);
  t.footings = inOrder(job.footings, footings);
  t.walls = inOrder(job.walls, walls);
  t.slabs = inOrder(job.slabs, slabs);
  t.pads = inOrder(job.pads, pads);
  t.units = inOrder(job.units, units);
  t.bothFootings = traced && under;
  return t;
}

// ---------------------------------------------------------------------------

export type ScopeId = 'footings' | 'walls' | 'slabs' | 'pads' | 'block' | 'brick' | 'costs';
export type Scope = AnyScope<ScopeId>;

/** One scope's concrete of one mix. */
export interface Order {
  scope: string;
  pour: 'footings and pads' | 'walls' | 'slabs';
  mix: Mix;
  /** In place, and to order, m³ (to the next quarter of the unit used). */
  m3: number;
  orderM3: number;
}

export interface Estimate extends Totals {
  scopes: Scope[];
  orders: Order[];
  /** Pours that pay a small-load charge. */
  small: { pour: string; m3: number; fee: number }[];
  /** All steel, by size: feet before waste, and weight. */
  steel: { size: BarSize; ft: number; kg: number; /** 20 ft lengths ordered, and what the cut list takes. */ order: number; cut: number }[];
  cuts: Cut[];
  /** For the totals bar: concrete in place, and masonry. */
  concreteM3: number;
  masonrySF: number;
}

const nameOf = (x: { code: string; name: string }) => `${x.code}${x.name ? ` ${x.name}` : ''}`;
const plural = (n: number, one: string) => `${whole(n)} ${one}${n === 1 ? '' : 's'}`;
const quarter = (x: number) => Math.ceil(x * 4 - 1e-6) / 4;
const kgOf = (size: BarSize, ft: number) => (ft / FT_PER_M) * BARS[size].kgM;
const sum = <T,>(list: readonly T[], f: (x: T) => number) => list.reduce((s, x) => s + f(x), 0);

/** The small-load charge for one order, $. */
export function smallLoad(m3: number, small: ConcretePriceBook['small']): number {
  if (m3 <= 0 || m3 >= small.under) return 0;
  return Math.min(small.max, small.per * Math.ceil(small.under - Math.floor(m3 + 1e-6)));
}

export const mixOf = (id: string, job: ConcreteJob): Mix | null => job.mixes.find((x) => x.id === id) ?? job.mixes[0] ?? null;

/** "5.2 m³" or "6.8 cu yd". */
export function volume(m3: number, job: Pick<ConcreteJob, 'volume'>): string {
  const x = job.volume === 'm3' ? m3 : m3 / M3_PER_YD3;
  return `${x.toLocaleString('en-CA', { maximumFractionDigits: x < 100 ? 2 : 0 })} ${job.volume === 'm3' ? 'm³' : 'cu yd'}`;
}

export function estimate(t: Takeoff, job: ConcreteJob, book: ConcretePriceBook): Estimate {
  const slow = job.condition === 'normal' ? 1 : job.condition === 'difficult' ? per(book.slow.difficult) : per(book.slow.hard);
  const crew = (hourly: number) => (task: string, qty: number, unit: string, usual: number): LabourLine => {
    const rate = usual / slow;
    const hours = rate > 0 ? qty / rate : 0;
    return { task, qty, unit, rate, hours, cost: round2(hours * hourly) };
  };
  const lab = crew(book.labourRate);
  const mason = crew(book.masonRate);
  const inUnit = job.volume === 'm3' ? 1 : M3_PER_YD3;
  const unitName = job.volume === 'm3' ? 'm³' : 'cu yd';

  const scopes: Scope[] = [];
  const orders: Order[] = [];
  const steelFt: Steel = {};
  const ordered: Steel = {};
  const add = (id: ScopeId, name: string, qty: string, m: MaterialLine[], l: LabourLine[]) => {
    const s = priceScope(id, name, qty, m, l, book.markup);
    if (s) scopes.push(s);
  };

  /** Concrete for a scope, by mix, and placing it. */
  const pour = (scope: string, of: Order['pour'], rows: readonly { type: { mix: string }; m3: number }[], waste: number, m3Hr: number): { m: MaterialLine[]; l: LabourLine[] } => {
    const m: MaterialLine[] = [];
    let all = 0;
    for (const mix of job.mixes) {
      const m3 = sum(rows.filter((r) => mixOf(r.type.mix, job) === mix), (r) => r.m3);
      if (m3 <= 0) continue;
      const qty = quarter((m3 * (1 + waste)) / inUnit);
      orders.push({ scope, pour: of, mix, m3, orderM3: qty * inUnit });
      all += qty;
      m.push(mat(`Concrete ${nameOf(mix)}`, qty, unitName, round2(mix.price * inUnit)));
    }
    if (job.winter) m.push(mat('Winter handling on concrete', all, unitName, round2(book.winterPerM3 * inUnit)));
    return { m, l: [lab(`Place concrete: ${scope.toLowerCase()}`, sum(rows, (r) => r.m3) / inUnit, unitName, m3Hr / inUnit)] };
  };
  /** Rebar for a scope, in 20 ft lengths, and tying it. */
  const steel = (where: string, rows: readonly { steel: Steel }[], tie = lab): { m: MaterialLine[]; l: LabourLine[] } => {
    const m: MaterialLine[] = [];
    let kg = 0;
    for (const size of BAR_SIZES) {
      const ft = sum(rows, (r) => r.steel[size] ?? 0);
      if (ft <= 0) continue;
      addSteel(steelFt, size, ft);
      kg += kgOf(size, ft);
      const lengths = up((ft * (1 + book.waste.steel)) / BAR_FT);
      ordered[size] = (ordered[size] ?? 0) + lengths;
      m.push(mat(`Rebar ${size}, ${BAR_FT} ft`, lengths, 'pcs', round2(kgOf(size, BAR_FT) * book.steelKg)));
    }
    return { m, l: [tie(`Place rebar: ${where}`, kg, 'kg', book.steelKgHr)] };
  };
  const forms = (where: string, sf: number, sfHr: number): { m: MaterialLine[]; l: LabourLine[] } => ({
    m: [mat('Forms, ties and oil', Math.round(sf), 'sq ft', book.form)],
    l: [lab(`Form and strip: ${where}`, sf, 'sq ft', sfHr)],
  });
  const merge = (...parts: { m: MaterialLine[]; l: LabourLine[] }[]) => [parts.flatMap((p) => p.m), parts.flatMap((p) => p.l)] as const;
  const feet = (ft: number) => (ft >= 0.5 ? `${whole(ft)} ft` : '');
  const say = (...parts: string[]) => parts.filter(Boolean).join(', ');
  const m3Of = (rows: readonly { m3: number }[]) => volume(sum(rows, (r) => r.m3), job);

  if (t.footings.length)
    add('footings', 'Footings', say(feet(sum(t.footings, (r) => r.ft)), m3Of(t.footings)), ...merge(
      forms('footings', sum(t.footings, (r) => r.formSF), book.formSfHr.footing),
      steel('footings', t.footings),
      pour('Footings', 'footings and pads', t.footings, book.waste.footing, book.placeM3Hr.footing),
    ));

  if (t.pads.length)
    add('pads', 'Pads, piers and columns', say(plural(sum(t.pads, (r) => r.count), 'pc'), m3Of(t.pads)), ...merge(
      forms('pads and columns', sum(t.pads, (r) => r.formSF), book.formSfHr.pad),
      {
        m: t.pads.map((r) => mat(`Form tube, ${r.type.lengthIn} in.`, up(r.tubeFt), 'ft', round2(book.tube * r.type.lengthIn))),
        l: [lab('Set form tubes', sum(t.pads, (r) => r.tubeFt), 'ft', book.tubeFtHr)],
      },
      steel('pads and columns', t.pads),
      pour('Pads and piers', 'footings and pads', t.pads, book.waste.pad, book.placeM3Hr.pad),
    ));

  if (t.walls.length) {
    const dampSF = sum(t.walls.filter((r) => r.type.damp), (r) => r.netSF);
    const anchors = sum(t.walls, (r) => r.anchors);
    add('walls', 'Concrete walls', say(`${whole(sum(t.walls, (r) => r.netSF))} sq ft`, m3Of(t.walls)), ...merge(
      forms('walls', sum(t.walls, (r) => r.formSF), book.formSfHr.wall),
      steel('walls', t.walls),
      pour('Walls', 'walls', t.walls, book.waste.wall, book.placeM3Hr.wall),
      {
        m: [mat('Dampproofing', up(dampSF * (1 + book.waste.sheet)), 'sq ft', book.damp), mat('Anchor bolts', anchors, 'pcs', book.anchor)],
        l: [lab('Dampproof walls', dampSF, 'sq ft', book.dampSfHr), lab('Set anchor bolts', anchors, 'pcs', book.anchorHr)],
      },
    ));
  }

  if (t.slabs.length) {
    const sf = (has: (s: SlabType) => boolean) => sum(t.slabs.filter((r) => has(r.type)), (r) => r.netSF);
    const sheet = (item: string, area: number, cost: number) => mat(item, up(area * (1 + book.waste.sheet)), 'sq ft', cost);
    const gravel = sum(t.slabs, (r) => ((r.netSF * r.type.gravelIn) / 12) * M3_PER_CF);
    const gravelOrder = quarter((gravel * 1.1) / inUnit);
    const joints = sum(t.slabs, (r) => r.jointFt);
    const [mesh, vapour, foam] = [sf((s) => s.reinf === 'mesh'), sf((s) => s.vapour), sf((s) => s.foam)];
    add('slabs', 'Slabs', say(`${whole(sf(() => true))} sq ft`, m3Of(t.slabs)), ...merge(
      {
        m: [mat('Gravel under slabs', gravelOrder, unitName, round2(book.gravelM3 * inUnit))],
        l: [lab('Spread and pack gravel', gravel / inUnit, unitName, book.gravelM3Hr / inUnit)],
      },
      {
        m: [sheet('Foam under slabs', foam, book.foam), sheet('Vapour barrier', vapour, book.vapour), sheet('Wire mesh', mesh, book.mesh)],
        l: [lab('Lay foam', foam, 'sq ft', book.foamSfHr), lab('Lay vapour barrier', vapour, 'sq ft', book.vapourSfHr), lab('Lay wire mesh', mesh, 'sq ft', book.meshSfHr)],
      },
      forms('slab edges', sum(t.slabs, (r) => r.formSF), book.formSfHr.footing),
      steel('slabs', t.slabs),
      pour('Slabs', 'slabs', t.slabs, book.waste.slab, book.placeM3Hr.slab),
      {
        m: [mat('Curing compound', Math.round(sf((s) => s.finish !== 'none')), 'sq ft', book.cure), mat('Saw cutting', up(joints), 'ft', book.joint)],
        l: [
          ...(['trowel', 'broom', 'float'] as const).map((f) => lab(`${f === 'trowel' ? 'Trowel' : f === 'broom' ? 'Broom' : 'Float'} finish and cure`, sf((s) => s.finish === f), 'sq ft', book.finishSfHr[f])),
          lab('Saw cut slabs', joints, 'ft', book.jointFtHr),
        ],
      },
    ));
  }

  for (const [kind, name] of [['block', 'Block walls'], ['brick', 'Brick and stone']] as const) {
    const rows = t.units.filter((r) => r.type.kind === kind);
    if (!rows.length) continue;
    const buy = rows.map((r) => ({ r, n: up(r.units * (1 + book.waste.units)) }));
    const grout = sum(rows, (r) => r.groutM3);
    const wire = sum(rows.filter((r) => kind === 'block' && r.type.wireIn > 0), (r) => (r.netSF * 12) / r.type.wireIn);
    const ties = sum(rows.filter((r) => kind === 'brick' && r.type.tieSqFt > 0), (r) => up(r.netSF / r.type.tieSqFt));
    const base = kind === 'brick' ? sum(rows, (r) => r.ft) : 0;
    const lintels = job.lintels ? sum(rows, (r) => r.openings) : 0;
    add(kind, name, say(`${whole(sum(rows, (r) => r.netSF))} sq ft`, `${whole(sum(rows, (r) => r.units))} ${kind === 'block' ? 'block' : 'units'}`), ...merge(
      {
        m: [
          ...buy.map(({ r, n }) => mat(nameOf(r.type), n, 'pcs', r.type.price)),
          mat('Mortar, 30 kg bag', up(sum(buy, ({ r, n }) => n / per(r.type.perBag))), 'bags', book.mortarBag),
          mat('Joint wire', up(wire * (1 + book.waste.sheet)), 'ft', book.wire),
          mat('Wall ties', ties, 'pcs', book.tie),
          mat('Flashing and weep holes', up(base * (1 + book.waste.sheet)), 'ft', book.flashing),
          mat('Steel lintels', lintels ? up(sum(rows, (r) => r.lintelFt)) : 0, 'ft', book.lintelFt),
          mat('Core fill', quarter(grout / inUnit), unitName, round2(book.groutM3 * inUnit)),
        ],
        l: [
          ...rows.map((r) => mason(`Lay ${nameOf(r.type)}`, r.units, 'pcs', r.type.perHour)),
          mason('Flashing and weep holes', base, 'ft', book.flashingFtHr),
          mason('Set lintels', lintels, 'pcs', book.lintelHr),
          mason('Fill cores', grout / inUnit, unitName, book.groutM3Hr / inUnit),
        ],
      },
      steel(name.toLowerCase(), rows, mason),
    ));
  }

  const small = (['footings and pads', 'walls', 'slabs'] as const).flatMap((p) =>
    job.mixes.flatMap((mix) => {
      const m3 = sum(orders.filter((o) => o.pour === p && o.mix === mix), (o) => o.orderM3);
      const fee = smallLoad(m3, book.small);
      return fee > 0 ? [{ pour: p, m3, fee }] : [];
    }),
  );
  // Fees go with work: none on a job with nothing in it.
  if (scopes.length) {
    const lot = (name: string, cost: number) => mat(name, cost > 0 ? 1 : 0, 'lot', cost);
    const pumps = orders.length ? job.pumpVisits : 0;
    add('costs', 'Delivery, pump and other costs',
      say(small.length ? 'Small loads' : '', pumps > 0 && book.pumpVisit > 0 ? plural(pumps, 'pump visit') : '', job.scaffold > 0 ? 'Scaffold' : '', job.permit > 0 ? 'Permit' : '', job.other > 0 ? 'Other costs' : ''),
      [
        ...small.map((s) => lot(`Small-load charge: ${s.pour}`, s.fee)),
        mat('Concrete pump', pumps, 'visits', book.pumpVisit),
        lot('Scaffold and lifts', job.scaffold), lot('Permit and inspection', job.permit), lot('Other job costs', job.other),
      ], []);
  }

  const cuts = sortCuts([...t.footings, ...t.pads, ...t.walls, ...t.slabs, ...t.units].flatMap((r) => r.cuts));
  return {
    scopes,
    ...totalScopes(scopes),
    orders,
    small,
    steel: BAR_SIZES.flatMap((size) => (steelFt[size] ? [{ size, ft: steelFt[size]!, kg: kgOf(size, steelFt[size]!), order: ordered[size] ?? 0, cut: barsFor(cuts, size, BAR_FT * 12) }] : [])),
    cuts,
    concreteM3: sum([...t.footings, ...t.walls, ...t.slabs, ...t.pads], (r) => r.m3),
    masonrySF: sum(t.units, (r) => r.netSF),
  };
}

/** What to check before sending. */
export function concreteWarnings(t: Takeoff, job: ConcreteJob): string[] {
  const out: string[] = [];
  const isAre = (n: number, one: string, many: string) => (n === 1 ? one : many);
  const { counts, symbols } = t.untagged;
  if (counts)
    out.push(`${plural(counts, 'count')} (${plural(symbols, 'symbol')}) ${isAre(counts, 'isn’t', 'aren’t')} linked to a pad or pier, so ${isAre(counts, 'it isn’t', 'they aren’t')} priced. Pick one in the Measurements list, or “Not concrete”.`);
  if (t.untyped) out.push(`${plural(t.untyped, 'measurement')} left out: no type of that kind in This job…`);
  if (t.loose)
    out.push(t.loose === 1
      ? 'One door or window isn’t placed on a wall, so nothing comes off for it. Click the wall to place it.'
      : `${whole(t.loose)} doors and windows aren’t placed on a wall, so nothing comes off for them. Click a wall to place one on it.`);
  if (t.bothFootings) out.push('Some footings are traced and some come from the walls standing on them. Check that none is counted twice.');
  const poured = [...t.footings, ...t.walls, ...t.slabs, ...t.pads];
  if (poured.length && !job.mixes.length) out.push('No concrete mix in This job…, so the concrete isn’t priced.');
  const used = new Set(poured.map((r) => mixOf(r.type.mix, job)));
  const noPrice = [
    ...job.mixes.filter((x) => used.has(x) && x.price <= 0).map((x) => x.code),
    ...t.units.filter((r) => r.type.price <= 0).map((r) => r.type.code),
  ];
  if (noPrice.length) out.push(`${noPrice.join(', ')} ${isAre(noPrice.length, 'has', 'have')} no price yet: set it in This job…`);
  const noSize = [
    ...t.footings.filter((r) => r.type.widthIn * r.type.depthIn <= 0), ...t.walls.filter((r) => r.type.thickIn <= 0),
    ...t.slabs.filter((r) => r.type.thickIn <= 0), ...t.pads.filter((r) => r.m3 <= 0),
  ].map((r) => r.type.code);
  if (noSize.length) out.push(`${noSize.join(', ')} ${isAre(noSize.length, 'has', 'have')} a size of 0, so no concrete: set it in This job…`);
  const noBars = t.slabs.filter((r) => r.type.reinf === 'bars' && r.type.barIn <= 0).map((r) => r.type.code);
  if (noBars.length) out.push(`${noBars.join(', ')} ${isAre(noBars.length, 'has', 'have')} rebar but no spacing: set it in This job…`);
  return out;
}
