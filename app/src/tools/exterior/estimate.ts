/**
 * Exterior pricing, in two steps:
 *
 *   takeoff()  siding runs and wall faces, roof slopes, roof edges, gutters
 *              → true sizes (pitch, true lengths, corners, openings off)
 *   estimate() quantities + job + price book → material list, labour hours
 *              and the price, by scope
 *
 * Pure functions, so the unit tests can check every number.
 *
 * Rules worth knowing:
 *  - Only doors and windows placed on a siding run or wall face come off
 *    it, and get trim around them.
 *  - A roof slope is its size on the plan × √(1 + (pitch/12)²). Rakes grow
 *    the same way; hips and valleys by √(1 + pitch²/288); eaves and ridges
 *    are level.
 *  - A roof edge takes the pitch (and product) of the slope it touches, the
 *    steeper one where two meet; the job's pitch when none is near.
 *  - Ice-and-water: whole 3 ft courses up from the eave until they pass the
 *    wall by the job's rule, plus one course along each valley.
 *  - A roof typed off a report is taken as it is: its areas and lengths are
 *    already the true ones.
 *  - Corner pieces are counted per corner: a 12 ft wall takes two 10 ft
 *    posts. Everything else sold by length is ordered on the total.
 */
import type { Measurement, OpeningMeasurement } from '../../measure/measureStore';
import type { ToolPage } from '../types';
import type { ExteriorPriceBook } from './priceBook';
import {
  pitchTagOf,
  productFor,
  productIdOf,
  productUseOf,
  type ExteriorJob,
  type ExteriorProduct,
  type JobPart,
  type RoofKind,
  type SidingKind,
} from './job';
import { mat, per, priceScope, round2, totalScopes, up, whole, type LabourLine, type MaterialLine, type Scope as AnyScope, type Totals } from '../shared/lines';
import { openingSizeFt } from '../shared/openings';
import { cornersOf, distanceTo, hipFactor, legsOf, slopeFactor, slopingSidesFt } from './geometry';

const FT_PER_M = 1 / 0.3048; // exact
const SF_PER_M2 = 1 / 0.09290304; // exact

export const squares = (sf: number) => (Math.ceil(sf / 10 - 1e-6) / 10).toFixed(1);

export interface SidingRow {
  id: string;
  label: string;
  pageNum: number;
  part?: string;
  place: 'wall' | 'face';
  product: ExteriorProduct;
  grossSF: number;
  openingsSF: number;
  netSF: number;
}

export interface RoofRow {
  id: string;
  label: string;
  pageNum: number;
  part?: string;
  product: ExteriorProduct;
  pitch: number;
  /** 0 when it was typed off a report. */
  planSF: number;
  roofSF: number;
  typed?: boolean;
}

export const EDGE_KINDS = ['eave', 'rake', 'ridge', 'hip', 'valley'] as const;
export type EdgeKind = (typeof EDGE_KINDS)[number];

interface SidingQty {
  netSF: number;
  /** Bottom of the wall (siding runs), ft. */
  starterFt: number;
  aroundFt: number;
  outside: CornerQty;
  inside: CornerQty;
}
export interface CornerQty {
  count: number;
  ft: number;
  /** Stock lengths, counted per corner. */
  pieces: number;
}

export interface Takeoff {
  siding: SidingRow[];
  roofs: RoofRow[];
  /** By siding kind (its trims differ). */
  sidingQty: Partial<Record<SidingKind, SidingQty>>;
  /** True roof edge lengths by roofing kind, ft. */
  edges: Partial<Record<RoofKind, Record<EdgeKind, number>>>;
  /** All edges as traced, and their true length, for the edge table. */
  edgeFt: Record<EdgeKind, { plan: number; real: number }>;
  /** Ice-and-water, sq ft before overlaps. */
  iceSF: number;
  soffitFt: number;
  fasciaFt: number;
  gutters: { runs: number; ft: number; /** On eaves, by the job's tick. */ eaveFt: number; corners: number; ends: number; spouts: number };
  /** Doors and windows on pages with siding that come off the whole page. */
  loose: number;
  /** Areas left out because no product fits. */
  unpriced: number;
}

/** Pitch and product for one piece of a roof edge: the slopes it touches
 *  (within 2 ft, and as near as the nearest give or take 6 in.). */
function slopeAt(m: Measurement, leg: ReturnType<typeof legsOf>[number], planes: Plane[], job: ExteriorJob): { pitch: number; plane: Plane | null } {
  const at = planes.map((p) => distanceTo(p.points, leg.mid));
  const reach = Math.min(leg.perFt * 2, Math.min(...at) + leg.perFt / 2);
  const near = planes.filter((_, i) => at[i] <= reach);
  // Where two slopes meet, the steeper one that's being roofed.
  const plane = near.sort((a, b) => Number(!!b.product) - Number(!!a.product) || b.pitch - a.pitch)[0] ?? null;
  return { pitch: pitchTagOf(m) ?? plane?.pitch ?? job.pitch, plane };
}

interface Plane {
  points: { x: number; y: number }[];
  pitch: number;
  product: ExteriorProduct | null;
}

/** How far up the slope ice-and-water goes, in 3 ft courses. */
export function iceCourses(job: ExteriorJob, pitch: number): number {
  if (job.iceRule === 'none') return 0;
  const past = job.iceRule === 'us' ? 24 : 12;
  const slope = (job.overhangIn + job.wallIn + past) * slopeFactor(pitch);
  return up(Math.max(36, slope) / 36);
}

/** Feet of trim around an opening of this size: a window all round, a door
 *  or slider on three sides. */
export function aroundFt(o: Pick<OpeningMeasurement, 'openType' | 'sfM2'>): number {
  const { w, h } = openingSizeFt(o);
  return 2 * h + (o.openType === 'window' ? 2 : 1) * w;
}

export function takeoff(pages: readonly ToolPage[], job: ExteriorJob, book: ExteriorPriceBook): Takeoff {
  const t: Takeoff = {
    siding: [],
    roofs: [],
    sidingQty: {},
    edges: {},
    edgeFt: {
      eave: { plan: 0, real: 0 }, rake: { plan: 0, real: 0 }, ridge: { plan: 0, real: 0 }, hip: { plan: 0, real: 0 }, valley: { plan: 0, real: 0 },
    },
    iceSF: 0,
    soffitFt: 0,
    fasciaFt: 0,
    gutters: { runs: 0, ft: 0, eaveFt: 0, corners: 0, ends: 0, spouts: 0 },
    loose: 0,
    unpriced: 0,
  };
  const noCorners = (): CornerQty => ({ count: 0, ft: 0, pieces: 0 });
  const stock = per(book.stockFt);
  let sidingFt = 0;
  let sidingHeightFt = 0;

  const gutter = (m: Measurement & { kind: 'length' }, onEave = false) => {
    const ft = m.totalMeters * FT_PER_M;
    if (ft <= 0) return;
    const c = cornersOf(m.points, ft);
    hang(ft, c.outside + c.inside, c.closed ? 0 : 2, onEave);
  };
  const hang = (ft: number, corners: number, ends: number, onEave: boolean) => {
    t.gutters.runs++;
    t.gutters.ft += ft;
    if (onEave) t.gutters.eaveFt += ft;
    t.gutters.corners += corners;
    t.gutters.ends += ends;
    t.gutters.spouts += Math.max(1, up(ft / per(book.gutterFtPerSpout)));
  };

  for (const pg of pages) {
    const openings = pg.items.filter((o): o is OpeningMeasurement => o.kind === 'opening');
    const planes: Plane[] = pg.items.flatMap((m) =>
      m.kind === 'ceiling' && m.purpose === 'roof'
        ? [{ points: m.points, pitch: pitchTagOf(m) ?? job.pitch, product: productFor(m, job.products) }]
        : [],
    );
    let hasSiding = false;

    for (const m of pg.items) {
      const use = productUseOf(m);
      const product = use ? productFor(m, job.products) : null;
      if (use && !product) {
        if (productIdOf(m) !== 'none' && job.parts[use]) t.unpriced++;
        continue;
      }

      if (use === 'siding' && product) {
        if (!job.parts.siding) continue;
        const ft = m.kind === 'length' ? m.totalMeters * FT_PER_M : 0;
        const h = m.kind === 'length' ? (m.wallHeightM ?? pg.defaultHeightM) * FT_PER_M : 0;
        const grossSF = m.kind === 'length' ? ft * h : m.kind === 'ceiling' ? m.areaM2 * SF_PER_M2 : 0;
        if (grossSF <= 0) continue;
        hasSiding = true;
        const on = openings.filter((o) => o.assignedTo === m.id);
        const openingsSF = pg.deduct ? on.reduce((s, o) => s + o.sfM2 * SF_PER_M2, 0) : 0;
        const netSF = Math.max(0, grossSF - openingsSF);
        t.siding.push({
          id: m.id, label: m.label, pageNum: pg.pageNum, part: pg.part, place: m.kind === 'length' ? 'wall' : 'face', product, grossSF, openingsSF, netSF,
        });
        const q = (t.sidingQty[product.kind as SidingKind] ??= {
          netSF: 0, starterFt: 0, aroundFt: 0, outside: noCorners(), inside: noCorners(),
        });
        q.netSF += netSF;
        q.aroundFt += on.reduce((s, o) => s + aroundFt(o), 0);
        if (m.kind === 'length') {
          sidingFt += ft;
          sidingHeightFt += ft * h;
          q.starterFt += ft;
          const c = cornersOf(m.points, ft);
          for (const [side, n] of [['outside', c.outside], ['inside', c.inside]] as const) {
            q[side].count += n;
            q[side].ft += n * h;
            q[side].pieces += n * up(h / stock);
          }
        } else if (m.kind === 'ceiling') q.aroundFt += slopingSidesFt(m.points, m.perimeterM * FT_PER_M);
      } else if (use === 'roof' && product && m.kind === 'ceiling') {
        if (!job.parts.roof) continue;
        const pitch = pitchTagOf(m) ?? job.pitch;
        const planSF = m.areaM2 * SF_PER_M2;
        if (planSF > 0) t.roofs.push({ id: m.id, label: m.label, pageNum: pg.pageNum, part: pg.part, product, pitch, planSF, roofSF: planSF * slopeFactor(pitch) });
      } else if (m.kind === 'length') {
        const ft = m.totalMeters * FT_PER_M;
        const p = m.purpose ?? 'wall';
        if (p === 'soffit' && job.parts.soffit) t.soffitFt += ft;
        else if (p === 'fascia' && job.parts.soffit) t.fasciaFt += ft;
        else if (p === 'gutter' && job.parts.gutters) gutter(m);
        else if ((EDGE_KINDS as readonly string[]).includes(p)) {
          const kind = p as EdgeKind;
          if (kind === 'eave' && job.eaveGutters && job.parts.gutters) gutter(m, true);
          if (!job.parts.roof) continue;
          for (const leg of legsOf(m.points, ft)) {
            const { pitch, plane } = slopeAt(m, leg, planes, job);
            // An edge of a slope marked None isn't being roofed either.
            if (plane && !plane.product) continue;
            const real = leg.ft * (kind === 'rake' ? slopeFactor(pitch) : kind === 'hip' || kind === 'valley' ? hipFactor(pitch) : 1);
            const roofing = (plane?.product?.kind ?? job.products.find((x) => x.use === 'roof')?.kind ?? 'shingle') as RoofKind;
            const e = (t.edges[roofing] ??= { eave: 0, rake: 0, ridge: 0, hip: 0, valley: 0 });
            e[kind] += real;
            t.edgeFt[kind].plan += leg.ft;
            t.edgeFt[kind].real += real;
            if (kind === 'eave') t.iceSF += leg.ft * 3 * iceCourses(job, pitch);
            if (kind === 'valley') t.iceSF += real * 3;
          }
        }
      }
    }
    if (hasSiding) t.loose += openings.filter((o) => !o.assignedTo).length;
  }

  // A roof typed off a report.
  const typed = job.report.roofs.flatMap((r) => {
    const fits = job.products.filter((p) => p.use === 'roof');
    const product = fits.find((p) => p.id === r.product) ?? fits[0];
    if (r.sf <= 0 || !job.parts.roof) return [];
    if (!product) {
      t.unpriced++;
      return [];
    }
    return [{ id: r.id, label: r.name || 'Roof', pageNum: 0, product, pitch: r.pitch, planSF: 0, roofSF: r.sf, typed: true }];
  });
  t.roofs.push(...typed);
  if (typed.length) {
    // The report gives edges for the whole roof: they go with its biggest part.
    const main = typed.reduce((a, b) => (b.roofSF > a.roofSF ? b : a));
    const e = (t.edges[main.product.kind as RoofKind] ??= { eave: 0, rake: 0, ridge: 0, hip: 0, valley: 0 });
    for (const k of EDGE_KINDS) {
      e[k] += job.report[k];
      t.edgeFt[k].real += job.report[k];
    }
    t.iceSF += job.report.eave * 3 * iceCourses(job, main.pitch) + job.report.valley * 3;
    if (job.eaveGutters && job.parts.gutters && job.report.eave > 0) hang(job.report.eave, 0, 2, true);
  }

  // Never more membrane than roof.
  t.iceSF = Math.min(t.iceSF, t.roofs.reduce((s, r) => s + r.roofSF, 0));
  if (t.gutters.ft > 0 && job.downspouts !== null) t.gutters.spouts = job.downspouts;

  // Corners typed for this house replace the plan's, on the siding there is
  // most of, at the average wall height.
  const kinds = Object.entries(t.sidingQty) as [SidingKind, SidingQty][];
  if (kinds.length) {
    const main = kinds.reduce((a, b) => (b[1].netSF > a[1].netSF ? b : a))[1];
    const h = sidingFt > 0 ? sidingHeightFt / sidingFt : stock;
    for (const [side, typed] of [['outside', job.outsideCorners], ['inside', job.insideCorners]] as const) {
      if (typed === null) continue;
      for (const [, q] of kinds) q[side] = noCorners();
      main[side] = { count: typed, ft: typed * h, pieces: typed * up(h / stock) };
    }
  }
  return t;
}

// ---------------------------------------------------------------------------

export type ScopeId = 'strip' | 'siding' | 'soffit' | 'gutters' | 'tearoff' | 'roof';

export type Scope = AnyScope<ScopeId>;

export interface Estimate extends Totals {
  scopes: Scope[];
  /** For the totals bar. */
  sidingSF: number;
  soffitFt: number;
  fasciaFt: number;
  gutterFt: number;
  roofSF: number;
  /** The roofing waste used, and whether it was picked by the shape. */
  roofWaste: number;
}

const PACKS: Record<ExteriorProduct['kind'], string> = {
  vinyl: 'boxes', board: 'packs', stone: 'boxes', shingle: 'bundles', metal: 'packs',
};
const packLine = (p: ExteriorProduct, sf: number): MaterialLine => {
  const pack = per(p.packSF);
  const name = `${p.code}${p.name ? ` ${p.name}` : ''}`;
  const perSF = p.use === 'roof' ? p.price / 100 : p.price;
  return pack === 1
    ? mat(name, up(sf), 'sq ft', round2(perSF))
    : mat(`${name}, ${Math.round(pack * 10) / 10} sq ft each`, up(sf / pack), PACKS[p.kind], round2(pack * perSF));
};

/** How much slower a slope is to work on. */
export function steepness(pitch: number, book: ExteriorPriceBook): number {
  return pitch <= 6 ? 1 : pitch <= 9 ? book.steep.to9 : pitch <= 12 ? book.steep.to12 : book.steep.over12;
}
const STEEP_WORDS = (pitch: number) => (pitch <= 6 ? '' : pitch <= 9 ? ', 7 to 9/12' : pitch <= 12 ? ', 10 to 12/12' : ', over 12/12');

export function estimate(t: Takeoff, job: ExteriorJob, book: ExteriorPriceBook): Estimate {
  const scopes: Scope[] = [];
  const storey = job.storeys === 1 ? 1 : job.storeys === 2 ? per(book.storey.two) : per(book.storey.three);
  /** A labour line; `slow` divides the crew's usual rate. */
  const lab = (task: string, qty: number, unit: string, usual: number, slow = 1): LabourLine => {
    const rate = usual / (storey * per(slow));
    const hours = rate > 0 ? qty / rate : 0;
    return { task, qty, unit, rate, hours, cost: round2(hours * book.labourRate) };
  };
  const add = (id: ScopeId, name: string, qty: string, materials: MaterialLine[], labour: LabourLine[]) => {
    const s = priceScope(id, name, qty, materials, labour, book.markup);
    if (s) scopes.push(s);
  };
  const stock = per(book.stockFt);
  const lengths = (ft: number) => up((ft * (1 + book.trimWaste)) / stock);
  const piece = `${stock} ft`;
  const byProduct = <R extends { product: ExteriorProduct }>(rows: R[], sf: (r: R) => number) =>
    job.products.map((p) => ({ p, sf: rows.filter((r) => r.product.id === p.id).reduce((s, r) => s + sf(r), 0) })).filter((x) => x.sf > 0);

  // ---- siding ----
  const siding = byProduct(t.siding, (r) => r.netSF);
  const sidingSF = siding.reduce((s, x) => s + x.sf, 0);
  if (job.stripSiding)
    add('strip', 'Remove old siding', `${whole(sidingSF)} sq ft`,
      [mat('Dump fees, old siding', round2(sidingSF / 100), 'squares', book.sidingDumpPerSq)],
      [lab('Strip old siding', sidingSF, 'sq ft', book.stripSFHr)]);

  const wrapSF = siding.filter((x) => x.p.wrap).reduce((s, x) => s + x.sf, 0);
  const stoneSF = siding.filter((x) => x.p.kind === 'stone').reduce((s, x) => s + x.sf, 0);
  const trims: MaterialLine[] = [];
  let trimFt = 0;
  for (const kind of ['vinyl', 'board', 'stone'] as const) {
    const q = t.sidingQty[kind];
    if (!q) continue;
    const r = book.sidingTrim[kind];
    const of = kind === 'vinyl' ? 'siding' : kind === 'board' ? 'board siding' : 'stone';
    trims.push(
      mat(`Starter strip for ${of}, ${piece}`, lengths(q.starterFt), 'pcs', r.starter),
      mat(`${kind === 'vinyl' ? 'J-channel' : kind === 'board' ? 'Trim boards at openings and gables' : 'Edge trim for stone'}, ${piece}`, lengths(q.aroundFt), 'pcs', r.around),
      mat(`${kind === 'vinyl' ? 'Outside corner posts' : kind === 'board' ? 'Outside corner trim' : 'Stone corners'}, ${piece}`, q.outside.pieces, 'pcs', r.outside),
      mat(`${kind === 'vinyl' ? 'Inside corner posts' : kind === 'board' ? 'Inside corner trim' : 'Inside corners for stone'}, ${piece}`, q.inside.pieces, 'pcs', r.inside),
    );
    trimFt += q.starterFt + q.aroundFt + q.outside.ft + q.inside.ft;
  }
  add('siding', 'Siding', `${whole(sidingSF)} sq ft`,
    [
      ...siding.map((x) => packLine(x.p, x.sf * (1 + x.p.waste))),
      ...trims,
      mat(`House wrap, ${whole(book.wrapRollSF)} sq ft roll`, up((wrapSF * (1 + book.membraneWaste)) / per(book.wrapRollSF)), 'rolls', book.wrapRollPrice),
      mat('Lath, scratch coat and mortar', up(stoneSF), 'sq ft', book.stoneBasePerSF),
      mat('Nails, caulking and tape', round2(sidingSF / 100), 'squares', book.sidingFixPerSq),
    ],
    [
      lab('Install house wrap', wrapSF, 'sq ft', book.wrapSFHr),
      ...(['vinyl', 'board', 'stone'] as const).map((k) =>
        lab(`Install ${k === 'vinyl' ? 'siding panels' : k === 'board' ? 'siding boards' : 'stone'}`, siding.filter((x) => x.p.kind === k).reduce((s, x) => s + x.sf, 0), 'sq ft', book.sidingSFHr[k]),
      ),
      lab('Install siding trim and corners', trimFt, 'ft', book.sidingTrimFtHr),
    ]);

  // ---- soffit & fascia ----
  const soffitSF = (t.soffitFt * job.overhangIn) / 12;
  add('soffit', 'Soffit & fascia',
    [t.soffitFt >= 0.5 ? `${whole(t.soffitFt)} ft soffit` : '', t.fasciaFt >= 0.5 ? `${whole(t.fasciaFt)} ft fascia` : ''].filter(Boolean).join(', '),
    [
      mat('Soffit panels', up(soffitSF * (1 + book.soffitWaste)), 'sq ft', book.soffitPerSF),
      mat(`Soffit channel, ${piece}`, lengths(t.soffitFt), 'pcs', book.soffitChannel),
      mat(`Fascia cover, ${piece}`, lengths(t.fasciaFt), 'pcs', book.fascia),
    ],
    [lab('Install soffit', t.soffitFt, 'ft', book.soffitFtHr), lab('Install fascia', t.fasciaFt, 'ft', book.fasciaFtHr)]);

  // ---- gutters ----
  const g = t.gutters;
  add('gutters', 'Gutters', `${whole(g.ft)} ft, ${g.spouts} downspout${g.spouts === 1 ? '' : 's'}`,
    [
      mat('Gutter', up(g.ft * (1 + book.gutterWaste)), 'ft', book.gutterPerFt),
      mat('Gutter hangers', g.ft > 0 ? up(g.ft / per(book.hangerEvery)) + g.runs : 0, 'pcs', book.hanger),
      mat('Gutter corners', g.corners, 'pcs', book.corner),
      mat('End caps', g.ends, 'pcs', book.endCap),
      mat('Downspout outlets', g.spouts, 'pcs', book.outlet),
      mat(`Downspout, ${piece}`, g.spouts * up((job.storeys * book.storeyFt) / stock), 'pcs', book.spoutPipe),
      mat('Downspout elbows', g.spouts * book.elbowsPerSpout, 'pcs', book.elbow),
    ],
    [lab('Hang gutters', g.ft, 'ft', book.gutterFtHr), lab('Install downspouts', g.spouts, 'pcs', book.spoutsPerHr)]);

  // ---- roofing ----
  const roofs = byProduct(t.roofs, (r) => r.roofSF);
  const roofSF = roofs.reduce((s, x) => s + x.sf, 0);
  const E = (k: EdgeKind, kind?: RoofKind) =>
    (kind ? [t.edges[kind]] : Object.values(t.edges)).reduce((s, e) => s + (e?.[k] ?? 0), 0);
  const cutUp = E('hip') + E('valley') > 0;
  const roofWaste = job.roofWaste ?? (cutUp ? book.roofWaste.cutUp : book.roofWaste.simple);
  /** The whole roof's average, for work that isn't split by slope. */
  const slow = roofSF > 0 ? t.roofs.reduce((s, r) => s + r.roofSF * steepness(r.pitch, book), 0) / roofSF : 1;

  if (job.tearOff > 0)
    add('tearoff', 'Remove old roofing', `${squares(roofSF)} squares, ${job.tearOff} layer${job.tearOff === 1 ? '' : 's'}`,
      [mat('Dump fees, old roofing', round2((roofSF * job.tearOff) / 100), 'squares', book.roofDumpPerSq)],
      [lab('Tear off old roofing', roofSF * job.tearOff, 'sq ft', book.tearOffSFHr, slow)]);

  const underSF = Math.max(0, roofSF - t.iceSF);
  const capFt = E('ridge', 'shingle') + E('hip', 'shingle');
  const layLines = (['shingle', 'metal'] as const).flatMap((kind) =>
    [6, 9, 12, 13].map((band) => {
      const sf = t.roofs
        .filter((r) => r.product.kind === kind && (band === 6 ? r.pitch <= 6 : band === 9 ? r.pitch > 6 && r.pitch <= 9 : band === 12 ? r.pitch > 9 && r.pitch <= 12 : r.pitch > 12))
        .reduce((s, r) => s + r.roofSF, 0);
      return lab(`Lay ${kind === 'shingle' ? 'shingles' : 'metal roofing'}${STEEP_WORDS(band)}`, sf, 'sq ft', book.roofSFHr[kind], steepness(band, book));
    }),
  );
  // Vents and flashings go on with the roof: none without one.
  const parts = roofSF > 0 ? job.vents + job.boots : 0;
  const stepFt = roofSF > 0 ? job.stepFlashFt : 0;
  const allEdges = EDGE_KINDS.reduce((s, k) => s + E(k), 0);
  add('roof', 'Roofing', `${squares(roofSF)} squares`,
    [
      ...roofs.map((x) => packLine(x.p, x.sf * (1 + roofWaste))),
      mat(`Starter shingles, ${book.starterBundleFt} ft bundle`, up((E('eave', 'shingle') + E('rake', 'shingle')) / per(book.starterBundleFt)), 'bundles', book.starterBundlePrice),
      mat(`Ridge and hip cap, ${book.capBundleFt} ft bundle`, up(capFt / per(book.capBundleFt)), 'bundles', book.capBundlePrice),
      mat(`Drip edge, ${piece}`, lengths(E('eave', 'shingle') + E('rake', 'shingle')), 'pcs', book.dripEdge),
      mat(`Metal eave and rake trim, ${piece}`, lengths(E('eave', 'metal') + E('rake', 'metal')), 'pcs', book.metalEdge),
      mat(`Metal ridge and hip cap, ${piece}`, lengths(E('ridge', 'metal') + E('hip', 'metal')), 'pcs', book.metalRidge),
      mat(`Valley metal, ${piece}`, lengths(E('valley')), 'pcs', book.valleyMetal),
      mat(`Ridge vent, ${book.ridgeVentFt} ft`, job.ridgeVent ? up(E('ridge') / per(book.ridgeVentFt)) : 0, 'pcs', book.ridgeVentPrice),
      mat(`Ice-and-water membrane, ${book.iceRollSF} sq ft roll`, up((t.iceSF * (1 + book.membraneWaste)) / per(book.iceRollSF)), 'rolls', book.iceRollPrice),
      mat(`Roof underlayment, ${whole(book.underlayRollSF)} sq ft roll`, up((underSF * (1 + book.membraneWaste)) / per(book.underlayRollSF)), 'rolls', book.underlayRollPrice),
      ...(['shingle', 'metal'] as const).map((k) =>
        mat(k === 'shingle' ? 'Roofing nails' : 'Metal roofing screws', round2(roofs.filter((x) => x.p.kind === k).reduce((s, x) => s + x.sf, 0) / 100), 'squares', book.roofFixPerSq[k]),
      ),
      mat('Roof vents', roofSF > 0 ? job.vents : 0, 'pcs', book.vent),
      mat('Pipe boots', roofSF > 0 ? job.boots : 0, 'pcs', book.boot),
      mat('Step flashing', up(stepFt), 'ft', book.stepFlashPerFt),
    ],
    [
      ...layLines,
      lab('Lay membrane and underlayment', roofSF, 'sq ft', book.membraneSFHr, slow),
      lab('Install roof edges, caps and flashing', allEdges + stepFt, 'ft', book.roofTrimFtHr, slow),
      lab('Install vents and boots', parts, 'pcs', book.roofPartsPerHr, slow),
    ]);

  return {
    scopes,
    ...totalScopes(scopes),
    sidingSF,
    soffitFt: t.soffitFt,
    fasciaFt: t.fasciaFt,
    gutterFt: t.gutters.ft,
    roofSF,
    roofWaste,
  };
}

/** What to check before sending: gutters twice, corners or edges missing,
 *  too flat for shingles. */
export function roofWarnings(t: Takeoff): string[] {
  const out: string[] = [];
  if (t.gutters.eaveFt > 0 && t.roofs.some((r) => r.typed)) out.push('Gutters on the eaves typed from the report are priced as one straight run: their corners and extra end caps aren’t in it.');
  if (t.gutters.eaveFt > 0 && t.gutters.ft - t.gutters.eaveFt > 0.5)
    out.push('Gutters may be counted twice: some are traced with Gutter, and “Hang a gutter on every eave traced” is ticked too. Keep one of them.');
  const walls = t.siding.filter((r) => r.place === 'wall').length;
  const corners = Object.values(t.sidingQty).reduce((s, q) => s + (q ? q.outside.count + q.inside.count : 0), 0);
  if (walls > 1 && corners === 0)
    out.push('No corner posts in this price: each wall was traced on its own. Trace the walls around the house in one run, so its corners are counted.');
  const flat = t.roofs.filter((r) => r.product.kind === 'shingle' && r.pitch < 4);
  const names = (rows: RoofRow[]) => rows.map((r) => r.label).join(', ');
  const tooFlat = flat.filter((r) => r.pitch < 2);
  const low = flat.filter((r) => r.pitch >= 2);
  if (tooFlat.length) out.push(`${names(tooFlat)}: under 2/12 is too flat for shingles. Price a flat-roof system instead.`);
  if (low.length) out.push(`${names(low)}: under 4/12, shingles need the low-slope method (extra underlayment), which isn’t in this price.`);
  if (t.roofs.length) {
    if (t.edgeFt.eave.real <= 0) out.push('No eaves traced: starter, drip edge and ice-and-water are missing from the roofing.');
    if (t.edgeFt.rake.real + t.edgeFt.hip.real <= 0) out.push('No rakes traced (the sloped edges at a gable end): their starter and drip edge are missing from the roofing.');
    const typed = t.roofs.filter((r) => r.typed).length;
    if (typed && typed < t.roofs.length) out.push('This price has a roof typed from a report and roof slopes traced on the plan. Make sure they aren’t the same roof.');
    if (t.roofs.length > 1 && t.edgeFt.ridge.real + t.edgeFt.hip.real <= 0) out.push('No ridges or hips traced: cap shingles are missing from the roofing.');
  }
  return out;
}

/** What belongs to the job but is switched off, in words. */
export function partsOff(job: ExteriorJob, names: readonly (readonly [JobPart, string])[]): string[] {
  return names.filter(([id]) => !job.parts[id]).map(([, n]) => n);
}
