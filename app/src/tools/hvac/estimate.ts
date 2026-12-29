/**
 * HVAC pricing, in two steps:
 *
 *   takeoff()  symbol counts → equipment, diffusers and dampers; runs and
 *              risers → feet of each duct size, its sheet metal and weight,
 *              flex and pipe, with the short pieces at each item
 *   estimate() quantities + job + price book → material list, labour hours
 *              and the price, by scope
 *
 * Pure functions, so the unit tests can check every number.
 *
 * Rules worth knowing:
 *  - Sheet metal duct is priced by the pound: distance around × length =
 *    square feet; the gauge follows from the wider side (or the diameter).
 *  - Fittings add a share to the straight duct's metal, for buying, making,
 *    hanging, sealing and insulating. Scrap is bought but not hung.
 *  - Or the job counts each one: an elbow at every bend and two on a riser,
 *    a branch for each item on metal duct, size changes typed. Each is worth
 *    the book's number of feet of its own duct.
 *  - Lined duct is made bigger by the liner on every side, so the size on
 *    the drawing is the opening the air gets.
 *  - Flex labour goes by the piece: one for each item it connects, one for
 *    each run traced.
 *  - Only counts linked to an item are priced. Others are listed as not
 *    linked yet, unless another trade has them.
 */
import type { ToolPage } from '../types';
import { mat, per, priceScope, round2, totalScopes, up, whole, type LabourLine, type MaterialLine, type Scope as AnyScope, type Totals } from '../shared/lines';
import { countedElsewhere } from '../shared/counts';
import { addFits, bendsOf, fittingLines, jointsIn, noFits, type Fits } from '../shared/fittings';
import { choiceName, isDuct, METAL_CHOICES, type MetalChoice } from './choices';
import type { HvacPriceBook } from './priceBook';
import { countable, itemOf, noDuctFits, ownInsul, ownSize, pipeFor, runKindOf, tagsOf, type DuctFits, type HvacJob, type Insul, type Item, type ItemGroup, type PipeType } from './job';
import { around, bySize, sizeKey, sizeWithUnit, widest, type Size } from './size';

const FT_PER_M = 1 / 0.3048; // exact

/** Galvanized steel, lb per sq ft, thinnest first. */
export const GAUGES = [
  [30, 0.656], [28, 0.781], [26, 0.906], [24, 1.156], [22, 1.406], [20, 1.656], [18, 2.156], [16, 2.656],
] as const;
export type Gauge = (typeof GAUGES)[number][0];
export const lbPerSF = (g: Gauge): number => GAUGES.find(([x]) => x === g)![1];
/** What "one gauge heavier" steps through: 28 is only for houses. */
const STEPS: readonly Gauge[] = GAUGES.map(([g]) => g).filter((g) => g !== 28);

/** Inside a house the code asks for less metal: 0.33 mm (about 30 gauge) up
 *  to 350 mm wide, 0.41 mm (about 28) when wider. NBC/OBC 9.33.6.5. */
const HOUSE_30 = 14;

/** What a duct this size is made of; `heavier` -1 = house duct. */
export function gaugeFor(size: Size, book: HvacPriceBook, heavier = 0): Gauge {
  const wide = widest(size) - 1e-6;
  if (heavier < 0) return wide <= HOUSE_30 ? 30 : 28;
  const { rect, round } = book.gauge;
  const limits: readonly (readonly [Gauge, number])[] = size.length === 1
    ? [[30, round.g30], [26, round.g26], [24, round.g24], [22, round.g22], [20, round.g20]]
    : [[26, rect.g26], [24, rect.g24], [22, rect.g22], [20, rect.g20]];
  const g = limits.find(([, max]) => wide <= max)?.[0] ?? 18;
  return STEPS[Math.min(STEPS.length - 1, STEPS.indexOf(g) + Math.max(0, Math.round(heavier)))];
}

export interface ItemRow {
  item: Item;
  /** Found on the plan, by page, and typed. */
  pages: { pageNum: number; count: number }[];
  typed: number;
  count: number;
}

/** Where a length came from. */
interface Lengths {
  /** Runs traced. */
  runs: number;
  planFt: number;
  /** Added at each item, and typed as risers. */
  addedFt: number;
  riserFt: number;
  /** What to install. */
  ft: number;
}

export interface DuctRow extends Lengths {
  kind: MetalChoice;
  size: Size;
  insul: Insul;
  gauge: Gauge;
  /** Its straight duct: sheet metal, sq ft and lb, fittings not in it. */
  sf: number;
  lb: number;
  /** One foot of it. */
  sfFt: number;
  lbFt: number;
  /** Fittings the plan shows. */
  fits: DuctFits;
}

export interface FlexRow extends Lengths {
  /** Inches across. */
  dia: number;
  /** Pieces to hang: runs, risers and items connected. */
  pieces: number;
}

export interface PipeRow extends Lengths {
  pipe: PipeType;
  fits: Fits;
}

export const ductKey = (r: Pick<DuctRow, 'kind' | 'size' | 'insul'>): string => `${r.kind}|${r.insul}|${sizeKey(r.size)}`;

export interface Takeoff {
  items: ItemRow[];
  ducts: DuctRow[];
  flex: FlexRow[];
  pipes: PipeRow[];
  /** Counts not linked to an item, and their symbols. */
  untagged: { counts: number; symbols: number };
  /** Duct runs still at the job's usual size. */
  unsized: number;
  /** Pipe runs with no pipe type left for them. */
  unpiped: number;
}

const none = (): Lengths => ({ runs: 0, planFt: 0, addedFt: 0, riserFt: 0, ft: 0 });
type Source = 'planFt' | 'addedFt' | 'riserFt';

export function takeoff(pages: readonly ToolPage[], job: HvacJob, book: HvacPriceBook): Takeoff {
  const items = new Map<string, ItemRow>();
  const ducts = new Map<string, DuctRow>();
  const flex = new Map<string, FlexRow>();
  const pipes = new Map<string, PipeRow>();
  const t: Takeoff = { items: [], ducts: [], flex: [], pipes: [], untagged: { counts: 0, symbols: 0 }, unsized: 0, unpiped: 0 };

  const row = <R>(map: Map<string, R>, key: string, make: () => R): R => {
    let r = map.get(key);
    if (!r) map.set(key, (r = make()));
    return r;
  };
  const itemRow = (item: Item) => row<ItemRow>(items, item.id, () => ({ item, pages: [], typed: 0, count: 0 }));
  const lay = (r: Lengths, from: Source, ft: number) => {
    if (from === 'planFt') r.runs++;
    r[from] += ft;
    r.ft += ft;
  };

  const layDuct = (kind: MetalChoice, size: Size, insul: Insul, from: Source, ft: number, elbows: number, branches = 0) => {
    // Right on the duct: no duct of its own, but still a branch to cut in.
    if (ft <= 0 && !(branches > 0 && job.fittingsBy === 'count')) return;
    const made = insul === 'liner' ? size.map((x) => x + 2 * book.insulation.linerIn) : size;
    const gauge = gaugeFor(made, book, job.heavier);
    const r = row<DuctRow>(ducts, ductKey({ kind, size, insul }), () => ({ ...none(), kind, size, insul, gauge, sf: 0, lb: 0, sfFt: around(made) / 12, lbFt: (around(made) / 12) * lbPerSF(gauge), fits: noDuctFits() }));
    const sf = (around(made) / 12) * ft;
    if (ft > 0) lay(r, from, ft);
    r.sf += sf;
    r.lb += sf * lbPerSF(gauge);
    r.fits.elbow += elbows;
    r.fits.branch += branches;
  };
  /** Flex is round: one typed as 12 × 8 is taken by its wider side. */
  const layFlex = (size: Size, from: Source, ft: number, pieces: number) => {
    if (ft <= 0) return;
    const dia = widest(size);
    const r = row<FlexRow>(flex, sizeKey([dia]), () => ({ ...none(), dia, pieces: 0 }));
    lay(r, from, ft);
    r.pieces += pieces;
  };
  /** `n` pieces of pipe this long, with the fittings on one. */
  const layPipe = (pipe: PipeType, from: Source, n: number, each: number, elbows: number, tees = 0) => {
    if (n * each <= 0) return;
    const r = row<PipeRow>(pipes, pipe.id, () => ({ ...none(), pipe, fits: noFits() }));
    lay(r, from, n * each);
    if (countable(pipe)) addFits(r.fits, n * elbows, n * tees, n * jointsIn(each, pipe.stockFt));
  };

  /** The duct and pipe that `n` of an item bring with them. */
  const hookUp = (x: Item, n: number) => {
    const size: Size = [x.connIn];
    if (x.connect === 'flexduct') layFlex(size, 'addedFt', x.connFt * n, n);
    else if (x.connect !== 'none' && x.connIn > 0) layDuct(x.connect, size, job.insul[x.connect], 'addedFt', x.connFt * n, 0, n);
    const pipe = job.pipes.find((p) => p.id === x.pipe);
    if (pipe) layPipe(pipe, 'addedFt', n, x.pipeFt, 1, pipe.use === 'heatpipe' ? 1 : 0);
  };

  for (const pg of pages)
    for (const m of pg.items) {
      if (m.kind === 'count') {
        const x = itemOf(m, job.items);
        if (!x) {
          if (tagsOf(m).item !== 'none' && !countedElsewhere(m, 'hvac')) {
            t.untagged.counts++;
            t.untagged.symbols += m.points.length;
          }
          continue;
        }
        const r = itemRow(x);
        const n = m.points.length;
        const at = r.pages.find((p) => p.pageNum === pg.pageNum);
        if (at) at.count += n;
        else r.pages.push({ pageNum: pg.pageNum, count: n });
        r.count += n;
        hookUp(x, n);
        continue;
      }
      const kind = runKindOf(m);
      const tags = tagsOf(m);
      if (!kind || m.kind !== 'length' || tags.out) continue;
      const ft = m.totalMeters * FT_PER_M;
      if (isDuct(kind)) {
        const own = ownSize(m);
        const size = own ?? job.usualSize[kind];
        if (!own) t.unsized++;
        if (kind === 'flexduct') layFlex(size, 'planFt', ft, 1);
        else layDuct(kind, size, ownInsul(m) ?? job.insul[kind], 'planFt', ft, bendsOf(m.points));
        continue;
      }
      const pipe = pipeFor(kind, tags.pipe, job);
      if (!pipe) {
        t.unpiped++;
        continue;
      }
      const lines = kind === 'heatpipe' && tags.pair ? 2 : 1;
      layPipe(pipe, 'planFt', lines, ft, bendsOf(m.points));
    }

  for (const x of job.items) {
    if (x.extra <= 0) continue;
    const r = itemRow(x);
    r.typed += x.extra;
    r.count += x.extra;
    hookUp(x, x.extra);
  }
  for (const r of job.risers) {
    const ft = r.ft * r.qty;
    if (isDuct(r.kind)) {
      const size = r.size ?? job.usualSize[r.kind];
      if (r.kind === 'flexduct') layFlex(size, 'riserFt', ft, r.qty);
      else layDuct(r.kind, size, job.insul[r.kind], 'riserFt', ft, 2 * r.qty);
    } else {
      const pipe = pipeFor(r.kind, r.pipe, job);
      if (pipe) layPipe(pipe, 'riserFt', r.qty, r.ft, 2);
    }
  }

  // Items and pipe in the job's own order; duct by kind, small to large.
  t.items = job.items.flatMap((x) => items.get(x.id) ?? []);
  t.ducts = [...ducts.values()].sort((a, b) => METAL_CHOICES.indexOf(a.kind) - METAL_CHOICES.indexOf(b.kind) || bySize(a.size, b.size) || a.insul.localeCompare(b.insul));
  t.flex = [...flex.values()].sort((a, b) => a.dia - b.dia);
  t.pipes = job.pipes.flatMap((p) => pipes.get(p.id) ?? []);
  return t;
}

// ---------------------------------------------------------------------------

export type ScopeId = ItemGroup | 'duct' | 'flex' | 'insulation' | 'pipe' | 'fees';
export type Scope = AnyScope<ScopeId>;

/** One shape and gauge of sheet metal, for the shop or the supplier. */
export interface MetalRow {
  shape: 'rect' | 'round';
  gauge: Gauge;
  /** Hung on site, fittings included; and to buy, with scrap. */
  sf: number;
  lb: number;
  orderLb: number;
}

export interface Estimate extends Totals {
  scopes: Scope[];
  metal: MetalRow[];
  /** For the totals bar. */
  itemCount: number;
  /** Sheet metal and flex. */
  ductFt: number;
  pipeFt: number;
}

const nameOf = (x: { code: string; name: string }) => `${x.code}${x.name ? ` ${x.name}` : ''}`;
const plural = (n: number, one: string) => `${whole(n)} ${one}${n === 1 ? '' : 's'}`;
const sum = <T>(rows: readonly T[], f: (r: T) => number) => rows.reduce((s, r) => s + f(r), 0);
export const SHAPE = { rect: 'Rectangular', round: 'Round' } as const;

/** A size's fittings: counted, plus what was typed. */
export function ductFitsOf(r: DuctRow, job: HvacJob): DuctFits {
  const more = job.ductMore[ductKey(r)] ?? noDuctFits();
  return { elbow: Math.max(0, r.fits.elbow + more.elbow), branch: Math.max(0, r.fits.branch + more.branch), change: Math.max(0, r.fits.change + more.change) };
}

/** Straight duct with its fittings: square feet and pounds. */
function withFittings(r: DuctRow, job: HvacJob, book: HvacPriceBook): { sf: number; lb: number } {
  if (job.fittingsBy !== 'count') return { sf: r.sf * (1 + job.fittings), lb: r.lb * (1 + job.fittings) };
  const n = ductFitsOf(r, job);
  const ft = n.elbow * book.duct.elbowFt + n.branch * book.duct.branchFt + n.change * book.duct.changeFt;
  return { sf: r.sf + ft * r.sfFt, lb: r.lb + ft * r.lbFt };
}

/** The duct's metal by shape and gauge, thinnest first. */
export function metalOf(t: Takeoff, job: HvacJob, book: HvacPriceBook): MetalRow[] {
  const out: MetalRow[] = [];
  for (const shape of ['rect', 'round'] as const)
    for (const [gauge] of GAUGES) {
      const rows = t.ducts.filter((r) => r.gauge === gauge && (r.size.length === 1) === (shape === 'round'));
      if (!rows.length) continue;
      const lb = sum(rows, (r) => withFittings(r, job, book).lb);
      out.push({ shape, gauge, sf: sum(rows, (r) => withFittings(r, job, book).sf), lb, orderLb: up(lb * (1 + book.duct.scrap)) });
    }
  return out;
}

export function estimate(t: Takeoff, job: HvacJob, book: HvacPriceBook): Estimate {
  const slow = job.condition === 'normal' ? 1 : job.condition === 'difficult' ? per(book.slow.difficult) : per(book.slow.hard);
  /** Shop work isn't slowed by the site. */
  const lab = (task: string, qty: number, unit: string, usual: number, onSite = true): LabourLine => {
    const rate = onSite ? usual / slow : usual;
    const hours = rate > 0 ? qty / rate : 0;
    return { task, qty, unit, rate, hours, cost: round2(hours * book.labourRate) };
  };
  const each = (hours: number) => (hours > 0 ? 1 / hours : 0);
  const feet = (ft: number) => (ft >= 0.5 ? `${whole(ft)} ft` : '');
  const hangers = (name: string, ft: number, every: number, cost: number) => mat(name, up(ft / per(every)), 'pcs', cost);

  const scopes: Scope[] = [];
  const add = (id: ScopeId, name: string, qty: string, m: MaterialLine[], l: LabourLine[]) => {
    const s = priceScope(id, name, qty, m, l, book.markup);
    if (s) scopes.push(s);
  };

  for (const [id, name, one] of [['equipment', 'Equipment', 'unit'], ['outlet', 'Diffusers & grilles', 'piece'], ['control', 'Dampers & controls', 'piece']] as const) {
    const rows = t.items.filter((r) => r.item.group === id);
    add(id, name, plural(sum(rows, (r) => r.count), one), [
      ...rows.filter((r) => !r.item.supplied).map((r) => mat(nameOf(r.item), r.count, 'pcs', r.item.price)),
      ...rows.map((r) => mat(`${nameOf(r.item)}: small parts`, r.count, 'sets', r.item.parts)),
    ], rows.map((r) => lab(`Set and connect ${nameOf(r.item)}`, r.count, 'pcs', each(r.item.hours))));
  }

  const metal = metalOf(t, job, book);
  const metalFt = sum(t.ducts, (r) => r.ft);
  const metalSF = sum(metal, (r) => r.sf);
  const shop = job.make === 'shop';
  const shapes = (['rect', 'round'] as const).map((shape) => ({ shape, lb: sum(metal.filter((r) => r.shape === shape), (r) => r.lb) }));
  add('duct', 'Sheet metal duct', [feet(metalFt), `${whole(sum(metal, (r) => r.lb))} lb`].filter(Boolean).join(', '), [
    ...metal.map((r) => shop
      ? mat(`Galvanized steel sheet, ${r.gauge} ga`, r.orderLb, 'lb', book.duct.sheet)
      : mat(`${SHAPE[r.shape]} duct and fittings, ${r.gauge} ga`, r.orderLb, 'lb', book.duct[r.shape])),
    hangers('Duct hangers', metalFt, book.hangers.ductFt, book.hangers.duct),
    mat('Duct sealer, screws and tape', up(metalSF), 'sq ft', book.duct.sealer),
  ], [
    ...(shop ? [lab('Make duct in the shop', sum(shapes, (s) => s.lb), 'lb', book.duct.makeLbHr, false)] : []),
    ...shapes.map((s) => lab(`Hang ${SHAPE[s.shape].toLowerCase()} duct`, s.lb, 'lb', s.shape === 'rect' ? book.duct.rectLbHr : book.duct.roundLbHr)),
  ]);

  const flexFt = sum(t.flex, (r) => r.ft);
  add('flex', 'Flex duct', feet(flexFt), [
    ...t.flex.map((r) => mat(`Flex duct, insulated, ${sizeWithUnit([r.dia], job.sizeUnit)}`, up(r.ft * (1 + book.flex.waste)), 'ft', round2(book.flex.perIn * r.dia))),
    hangers('Flex duct straps', flexFt, book.hangers.flexFt, book.hangers.flex),
  ], [lab('Run and connect flex duct', sum(t.flex, (r) => r.pieces), 'pcs', each(book.flex.hours))]);

  const covered = (insul: Insul) => sum(t.ducts.filter((r) => r.insul === insul), (r) => withFittings(r, job, book).sf);
  const wrap = covered('wrap'), liner = covered('liner');
  add('insulation', 'Duct insulation', wrap + liner >= 0.5 ? `${whole(wrap + liner)} sq ft` : '', [
    mat('Duct wrap', up(wrap * (1 + book.insulation.waste)), 'sq ft', book.insulation.wrap),
    mat('Duct liner', up(liner * (1 + book.insulation.waste)), 'sq ft', book.insulation.liner),
  ], [
    lab('Wrap duct', wrap, 'sq ft', book.insulation.wrapSfHr),
    lab('Line duct', liner, 'sq ft', book.insulation.linerSfHr, !shop),
  ]);

  const pipeFt = sum(t.pipes, (r) => r.ft);
  const water = job.insulatePipe ? sum(t.pipes.filter((r) => r.pipe.use === 'heatpipe'), (r) => r.ft) : 0;
  add('pipe', 'HVAC pipe', feet(pipeFt), [
    ...t.pipes.flatMap(({ pipe, ft, fits }) => {
      const need = ft * (1 + book.pipeWaste);
      const line = pipe.stockFt > 0
        ? mat(`${nameOf(pipe)}, ${pipe.stockFt} ft`, up(need / pipe.stockFt), 'pcs', round2(pipe.price * pipe.stockFt))
        : mat(nameOf(pipe), up(need), 'ft', pipe.price);
      if (job.fittingsBy === 'count' && countable(pipe)) return [line, ...fittingLines(nameOf(pipe), pipe, fits)];
      return [line, mat(`${nameOf(pipe)}: fittings and joints`, 1, 'lot', round2(line.cost * pipe.fittings))];
    }),
    hangers('Pipe hangers', pipeFt, book.hangers.pipeFt, book.hangers.pipe),
    mat('Pipe insulation', up(water * (1 + book.insulation.waste)), 'ft', book.insulation.pipe),
  ], [
    ...t.pipes.map((r) => lab(`Run ${nameOf(r.pipe)}`, r.ft, 'ft', r.pipe.ftHr)),
    lab('Insulate pipe', water, 'ft', book.insulation.pipeFtHr),
  ]);

  // Balancing and fees go with work: none on a job with nothing in it.
  if (scopes.length) {
    const outlets = job.balance ? sum(t.items.filter((r) => r.item.group === 'outlet'), (r) => r.count) : 0;
    const lot = (name: string, cost: number) => mat(name, cost > 0 ? 1 : 0, 'lot', cost);
    const lines = [mat('Testing and balancing', outlets, 'pcs', book.balance), lot('Crane and lifts', job.crane), lot('Permit and inspection', job.permit), lot('Other job costs', job.other)];
    add('fees', 'Balancing, permit and other costs', lines.filter((l) => l.cost > 0).map((l) => l.item).join(', '), lines, []);
  }

  return {
    scopes,
    ...totalScopes(scopes),
    metal,
    itemCount: sum(t.items, (r) => r.count),
    ductFt: metalFt + flexFt,
    pipeFt,
  };
}

/** What to check before sending. */
export function hvacWarnings(t: Takeoff, job: HvacJob): string[] {
  const out: string[] = [];
  const { counts, symbols } = t.untagged;
  const one = <T>(n: number, single: T, many: T) => (n === 1 ? single : many);
  if (counts)
    out.push(`${plural(counts, 'count')} (${plural(symbols, 'symbol')}) ${one(counts, 'isn’t', 'aren’t')} linked to an item, so ${one(counts, 'it isn’t', 'they aren’t')} priced. Pick the item in the Measurements list, or “Not HVAC”.`);
  if (t.unsized)
    out.push(`${plural(t.unsized, 'duct run')} ${one(t.unsized, 'has', 'have')} no size typed, so ${one(t.unsized, 'it uses', 'they use')} this job’s usual size. Type ${one(t.unsized, 'its size', 'each size')} from the drawing in the Measurements list.`);
  if (t.unpiped) out.push(`${plural(t.unpiped, 'pipe run')} left out: no pipe of that kind in This job…`);

  // 600 typed as inches, on a job whose drawings are in millimetres.
  const huge = [...t.ducts.map((r) => r.size), ...t.flex.map((r) => [r.dia] as Size)].filter((s) => widest(s) >= 100);
  if (huge.length) out.push(`${huge.map((s) => sizeWithUnit(s, job.sizeUnit)).join(', ')}: that’s over 8 ft wide. If the drawings are in millimetres, say so in This job…, then type the size again.`);
  // 24x12 typed as inches, on a job set to millimetres.
  const tiny = [...t.ducts.map((r) => r.size), ...t.flex.map((r) => [r.dia] as Size)].filter((s) => Math.min(...s) < 2.5);
  if (tiny.length) out.push(`${tiny.map((s) => sizeWithUnit(s, job.sizeUnit)).join(', ')}: that’s under 3 in. If the drawings are in inches, say so in This job…, then type the size again.`);

  if (job.heavier === 0 && t.ducts.length && t.items.some((r) => /furnace/i.test(r.item.name)))
    out.push('There’s a furnace on this job, so it may be a house. House duct is thinner and costs less: if it is one, pick “House duct” for Metal thickness in This job…');

  const noPrice = [
    ...t.items.filter((r) => r.item.price <= 0 && !r.item.supplied).map((r) => r.item.code),
    ...t.pipes.filter((r) => r.pipe.price <= 0).map((r) => r.pipe.code),
  ];
  if (noPrice.length) out.push(`${noPrice.join(', ')} ${one(noPrice.length, 'has', 'have')} no price yet: set it in This job…`);
  const noHours = t.items.filter((r) => r.item.hours <= 0).map((r) => r.item.code);
  if (noHours.length) out.push(`${noHours.join(', ')} ${one(noHours.length, 'has', 'have')} no labour hours: set them in This job…`);

  const outlets = t.items.some((r) => r.item.group === 'outlet');
  if (outlets && ![...t.ducts, ...t.flex].some((r) => r.runs > 0 || r.riserFt > 0))
    out.push('No duct traced: only the short piece at each diffuser and grille is priced. Trace the duct with Measure.');
  if ((outlets || t.ducts.length > 0) && !t.items.some((r) => r.item.group === 'equipment'))
    out.push('No furnace, air handler or other equipment in this price. If the job needs one, count it or type it in This job…');
  return out;
}

/** "Supply duct, 24 × 12 in." */
export const ductName = (r: Pick<DuctRow, 'kind' | 'size'>, job: HvacJob): string => `${choiceName(r.kind)}, ${sizeWithUnit(r.size, job.sizeUnit)}`;
