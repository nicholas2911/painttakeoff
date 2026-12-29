/**
 * Flooring & Tile pricing, in two steps:
 *
 *   takeoff()  the project's rooms, drawn floors, tile walls and doorways
 *              → one row per area (its finish code, size, base, roll fill)
 *              and totals per finish code
 *   estimate() quantities + price book → material list, labour hours and
 *              the price, by scope (prep, hard flooring, tile, carpet,
 *              sheet vinyl, base, transitions)
 *
 * It reads the same rooms Paint uses and never changes them. Pure
 * functions, so the unit tests can check every number.
 *
 * Rules worth knowing:
 *  - An untagged room or floor counts as the first floor finish; an
 *    untagged tile wall as the first wall finish. "None" leaves it out.
 *  - Boxed flooring and tile: area × (1 + waste for the pattern), rounded
 *    up to whole cartons.
 *  - Carpet and sheet vinyl: each area is laid as strips off the roll. The
 *    area is treated as the rectangle with its area and perimeter (exact
 *    for rectangles); strips run whichever way uses less roll. Each strip
 *    gets a trim allowance and is cut to the whole foot.
 *  - Base runs the room's perimeter less its doorways (doors and sliders
 *    placed in the room). Drawn floors have no placed doors: their whole
 *    perimeter counts.
 *  - Stairs are typed. Their treads and risers add to the finish they get
 *    (cartons, or strips off the roll as wide as the stair); the work on
 *    them is by the step, and hard finishes get an edge on each.
 *  - Transitions: one per door or slider on a page that has flooring.
 */
import type { OpeningMeasurement } from '../../measure/measureStore';
import type { ToolPage } from '../types';
import type { FlooringPriceBook } from './priceBook';
import { stairQty, type Stair, type StairQty } from './stairs';
import {
  BASE_NAMES,
  floorCodeFor,
  floorCodeIdOf,
  floorPlaceOf,
  isRolled,
  PATTERN_NAMES,
  TILE_SIZE_NAMES,
  UNDERLAY_NAMES,
  type BaseKind,
  type FloorCode,
} from './floorCodes';

const FT_PER_M = 1 / 0.3048; // exact
const SF_PER_M2 = 1 / 0.09290304; // exact

/** Round up to whole pieces, ignoring the tiny error metres ↔ feet leaves. */
const up = (x: number) => Math.ceil(x - 1e-6);
const round2 = (x: number) => Math.round(x * 100) / 100;
const whole = (x: number) => Math.round(x).toLocaleString('en-CA');

/** How a carpet or sheet vinyl area is laid off the roll. */
export interface RollFill {
  /** The way the strips run, and across them, ft. */
  lengthFt: number;
  widthFt: number;
  strips: number;
  /** Each strip, trim included, to the whole foot. */
  stripFt: number;
  /** Roll used: strips × strip length, ft. */
  linearFt: number;
  seams: number;
  seamFt: number;
}

/** Lay an area as strips off a roll, whichever way uses less. */
export function rollFill(areaSF: number, perimeterFt: number, rollFt: number, trimIn: number): RollFill | null {
  if (areaSF <= 0 || rollFt <= 0) return null;
  // The rectangle with this area and perimeter (a square when the shape is
  // rounder than a square can be).
  const s = perimeterFt / 2;
  const d = Math.max(0, s * s - 4 * areaSF);
  const long = Math.max((s + Math.sqrt(d)) / 2, Math.sqrt(areaSF));
  const short = areaSF / long;
  const lay = (along: number, across: number): RollFill => {
    const strips = up(across / rollFt);
    const stripFt = up(along + trimIn / 12);
    return {
      lengthFt: along,
      widthFt: across,
      strips,
      stripFt,
      linearFt: strips * stripFt,
      seams: strips - 1,
      seamFt: (strips - 1) * along,
    };
  };
  const a = lay(long, short);
  const b = lay(short, long);
  if (b.linearFt < a.linearFt) return b;
  if (b.linearFt === a.linearFt && b.seams < a.seams) return b;
  return a;
}

/** Whether a drawn shape fills less than 95% of the box around it, turned
 *  to its longest side. */
export function oddShape(points: readonly { x: number; y: number }[]): boolean {
  if (points.length < 3) return false;
  let area = 0;
  let side = { len: 0, x: 1, y: 0 };
  points.forEach((p, i) => {
    const q = points[(i + 1) % points.length];
    area += (p.x * q.y - q.x * p.y) / 2;
    const len = Math.hypot(q.x - p.x, q.y - p.y);
    if (len > side.len) side = { len, x: (q.x - p.x) / len, y: (q.y - p.y) / len };
  });
  const along = points.map((p) => p.x * side.x + p.y * side.y);
  const across = points.map((p) => p.y * side.x - p.x * side.y);
  const box = (Math.max(...along) - Math.min(...along)) * (Math.max(...across) - Math.min(...across));
  return box > 0 && Math.abs(area) / box < 0.95;
}

export interface FloorArea {
  id: string;
  label: string;
  pageNum: number;
  part?: string;
  place: 'room' | 'floor' | 'wall';
  code: FloorCode;
  areaSF: number;
  /** Perimeter less doorways, ft (floors only; base and tack strip). */
  edgeFt: number;
  doorways: number;
  roll: RollFill | null;
  /** Drawn with a corner missing or angled walls: its strips don't lay out
   *  as one rectangle. */
  odd: boolean;
}

export interface FloorCodeQty {
  code: FloorCode;
  count: number;
  floorSF: number;
  wallSF: number;
  /** Treads and risers. */
  stairSF: number;
  edgeFt: number;
  /** Roll used (carpet, sheet vinyl), ft. */
  linearFt: number;
  seamFt: number;
}

export interface Takeoff {
  /** Every priced area, in page order. */
  areas: FloorArea[];
  /** Per finish code, in the project's order. */
  codes: FloorCodeQty[];
  stairs: StairQty[];
  transitions: number;
  /** Areas left out because no finish fits (no codes of that use). */
  unpriced: number;
}

export function takeoff(pages: readonly ToolPage[], codes: FloorCode[], book: FlooringPriceBook, stairs: readonly Stair[] = []): Takeoff {
  const areas: FloorArea[] = [];
  let transitions = 0;
  let unpriced = 0;
  for (const pg of pages) {
    let floored = false;
    const openings = pg.items.filter((o): o is OpeningMeasurement => o.kind === 'opening');
    for (const m of pg.items) {
      const place = floorPlaceOf(m);
      if (!place) continue;
      const code = floorCodeFor(m, codes);
      if (!code) {
        if (floorCodeIdOf(m) !== 'none') unpriced++;
        continue;
      }
      let areaSF = 0;
      let perimFt = 0;
      if (m.kind === 'area') {
        areaSF = m.floorAreaM2 * SF_PER_M2;
        perimFt = m.perimeterM * FT_PER_M;
      } else if (m.kind === 'ceiling') {
        areaSF = m.areaM2 * SF_PER_M2;
        perimFt = m.perimeterM * FT_PER_M;
      } else if (m.kind === 'length') {
        areaSF = m.totalMeters * (m.wallHeightM ?? pg.defaultHeightM) * SF_PER_M2;
        // Doors and windows placed on a tile wall come off it.
        if (pg.deduct) areaSF -= openings.filter((o) => o.assignedTo === m.id).reduce((s, o) => s + o.sfM2 * SF_PER_M2, 0);
      }
      if (areaSF <= 0) continue;
      const doors = place === 'room' ? openings.filter((o) => o.assignedTo === m.id && o.openType !== 'window') : [];
      const doorFt = doors.reduce((s, o) => s + (o.openType === 'slider' ? book.sliderWidthIn : book.doorWidthIn) / 12, 0);
      const edgeFt = place === 'wall' ? 0 : Math.max(0, perimFt - doorFt);
      if (place !== 'wall') floored = true;
      areas.push({
        id: m.id,
        label: m.label,
        pageNum: pg.pageNum,
        part: pg.part,
        place,
        code,
        areaSF,
        edgeFt,
        doorways: doors.length,
        roll: place !== 'wall' && isRolled(code.kind) ? rollFill(areaSF, perimFt, code.rollFt, book.rollTrimIn) : null,
        odd: m.kind === 'ceiling' && oddShape(m.points),
      });
    }
    if (floored) transitions += openings.filter((o) => o.openType !== 'window').length;
  }

  const byCode = new Map<string, FloorCodeQty>();
  const codeQ = (code: FloorCode): FloorCodeQty => {
    let q = byCode.get(code.id);
    if (!q) byCode.set(code.id, (q = { code, count: 0, floorSF: 0, wallSF: 0, stairSF: 0, edgeFt: 0, linearFt: 0, seamFt: 0 }));
    return q;
  };
  for (const a of areas) {
    const q = codeQ(a.code);
    q.count++;
    if (a.place === 'wall') q.wallSF += a.areaSF;
    else q.floorSF += a.areaSF;
    q.edgeFt += a.edgeFt;
    q.linearFt += a.roll?.linearFt ?? 0;
    q.seamFt += a.roll?.seamFt ?? 0;
  }
  const steps = stairs.flatMap((s) => stairQty(s, codes, book.rollTrimIn) ?? []);
  for (const s of steps) {
    const q = codeQ(s.code);
    q.stairSF += s.sf;
    q.linearFt += s.linearFt;
  }
  const order = (id: string) => codes.findIndex((c) => c.id === id);
  return {
    areas,
    codes: [...byCode.values()].sort((a, b) => order(a.code.id) - order(b.code.id)),
    stairs: steps,
    transitions,
    unpriced,
  };
}

// ---------------------------------------------------------------------------

export interface MaterialLine {
  item: string;
  qty: number;
  unit: string;
  unitCost: number;
  cost: number;
}

export interface LabourLine {
  task: string;
  qty: number;
  unit: string;
  /** Units per hour. */
  rate: number;
  hours: number;
  cost: number;
}

export type ScopeId = 'prep' | 'plank' | 'tile' | 'carpet' | 'sheet' | 'stairs' | 'base' | 'transitions';

export interface Scope {
  id: ScopeId;
  name: string;
  /** What it covers, in words, for the invoice. */
  qty: string;
  materials: MaterialLine[];
  labour: LabourLine[];
  materialCost: number;
  labourHours: number;
  labourCost: number;
  cost: number;
  /** cost × (1 + markup), to the cent. The estimate's price is their sum. */
  price: number;
}

export interface Estimate {
  scopes: Scope[];
  materialCost: number;
  labourHours: number;
  labourCost: number;
  cost: number;
  markupAmount: number;
  price: number;
  /** For the totals bar. */
  floorSF: number;
  wallSF: number;
  baseFt: number;
}

function mat(item: string, qty: number, unit: string, unitCost: number): MaterialLine {
  return { item, qty, unit, unitCost, cost: round2(qty * unitCost) };
}

function lab(task: string, qty: number, unit: string, rate: number, labourRate: number): LabourLine {
  const hours = rate > 0 ? qty / rate : 0;
  return { task, qty, unit, rate, hours, cost: round2(hours * labourRate) };
}

const codeName = (c: FloorCode) => `${c.code}${c.name ? ` ${c.name}` : ''}`;
const sfOf = (q: FloorCodeQty) => q.floorSF + q.wallSF;
/** What has to be bought: the stairs too. */
const buySF = (q: FloorCodeQty) => sfOf(q) + q.stairSF;
const BASES: Exclude<BaseKind, 'none'>[] = ['cove', 'wood', 'tile'];

export function estimate(t: Takeoff, book: FlooringPriceBook): Estimate {
  const scopes: Scope[] = [];
  const add = (id: ScopeId, name: string, qty: string, materials: MaterialLine[], labour: LabourLine[]) => {
    const m = materials.filter((l) => l.qty > 0);
    const l = labour.filter((x) => x.hours > 0);
    const materialCost = round2(m.reduce((s, x) => s + x.cost, 0));
    const labourCost = round2(l.reduce((s, x) => s + x.cost, 0));
    const cost = round2(materialCost + labourCost);
    if (cost <= 0) return;
    scopes.push({
      id,
      name,
      qty,
      materials: m,
      labour: l,
      materialCost,
      labourHours: l.reduce((s, x) => s + x.hours, 0),
      labourCost,
      cost,
      price: round2(cost * (1 + book.markup)),
    });
  };
  const R = book.labourRate;
  const of = (k: FloorCode['kind']) => t.codes.filter((q) => q.code.kind === k);
  const cartons = (q: FloorCodeQty) => {
    const ordered = buySF(q) * (1 + book.waste[q.code.pattern]);
    const per = q.code.cartonSF > 0 ? q.code.cartonSF : 1;
    return mat(`${codeName(q.code)}, ${per} sq ft carton`, up(ordered / per), 'cartons', round2(per * q.code.price));
  };

  // ---- prep: patch and level ----
  const prepSF = t.codes.filter((q) => q.code.prep).reduce((s, q) => s + q.floorSF, 0);
  add(
    'prep',
    'Floor prep',
    `${whole(prepSF)} sq ft`,
    [mat('Patch and leveller', up(prepSF / Math.max(1, book.patchSFPerBag)), 'bags', book.patchBagPrice)],
    [lab('Patch and level', prepSF, 'sq ft', book.prepSFHr, R)],
  );

  // ---- boxed flooring (LVP, laminate, wood) ----
  const planks = of('plank');
  const plankSF = planks.reduce((s, q) => s + sfOf(q), 0);
  const foamSF = planks.filter((q) => q.code.underlay === 'foam').reduce((s, q) => s + sfOf(q), 0);
  add(
    'plank',
    'Hard flooring',
    `${whole(planks.reduce((s, q) => s + buySF(q), 0))} sq ft`,
    [
      ...planks.map(cartons),
      mat(`Foam underlay, ${book.foamRollSF} sq ft roll`, up((foamSF * (1 + book.underlayWaste)) / Math.max(1, book.foamRollSF)), 'rolls', book.foamRollPrice),
    ],
    [lab('Install boxed flooring', plankSF, 'sq ft', book.plankSFHr, R)],
  );

  // ---- tile: tile, mortar, grout, backer or membrane ----
  const tiles = of('tile');
  const tileFloorSF = tiles.reduce((s, q) => s + q.floorSF, 0);
  const tileWallSF = tiles.reduce((s, q) => s + q.wallSF, 0);
  const tileStairSF = tiles.reduce((s, q) => s + q.stairSF, 0);
  const mortarBags = up(tiles.reduce((s, q) => s + buySF(q) / Math.max(1, book.mortarSFPerBag[q.code.tileSize]), 0));
  const groutBags = up(tiles.reduce((s, q) => s + buySF(q) / Math.max(1, book.groutSFPerBag[q.code.tileSize]), 0));
  const backerSF = tiles.filter((q) => q.code.underlay === 'backer').reduce((s, q) => s + sfOf(q), 0);
  const membraneSF = tiles.filter((q) => q.code.underlay === 'membrane').reduce((s, q) => s + sfOf(q), 0);
  add(
    'tile',
    'Tile',
    [tileFloorSF >= 0.5 ? `${whole(tileFloorSF)} sq ft floor` : '', tileWallSF >= 0.5 ? `${whole(tileWallSF)} sq ft wall` : '', tileStairSF >= 0.5 ? `${whole(tileStairSF)} sq ft stairs` : '']
      .filter(Boolean)
      .join(', '),
    [
      ...tiles.map(cartons),
      mat('Thinset mortar, 50 lb bag', mortarBags, 'bags', book.mortarBagPrice),
      mat('Grout, 25 lb bag', groutBags, 'bags', book.groutBagPrice),
      mat(`Cement backer board, ${book.backerSheetSF} sq ft sheet`, up((backerSF * (1 + book.underlayWaste)) / Math.max(1, book.backerSheetSF)), 'sheets', book.backerSheetPrice),
      mat('Uncoupling membrane', up(membraneSF * (1 + book.underlayWaste)), 'sq ft', book.membranePerSF),
    ],
    [
      lab('Set floor tile', tileFloorSF, 'sq ft', book.tileFloorSFHr, R),
      lab('Set wall tile', tileWallSF, 'sq ft', book.tileWallSFHr, R),
      lab('Install backer board', backerSF, 'sq ft', book.backerSFHr, R),
      lab('Install membrane', membraneSF, 'sq ft', book.membraneSFHr, R),
    ],
  );

  // ---- carpet: roll, pad, tack strip, seam tape ----
  const carpets = of('carpet');
  const carpetSF = carpets.reduce((s, q) => s + q.floorSF, 0);
  const carpetBuySF = carpets.reduce((s, q) => s + buySF(q), 0);
  // Two strips on every step: at the back of the tread, and under it.
  const stairTack = t.stairs.filter((s) => s.code.kind === 'carpet').reduce((s, x) => s + 2 * x.noseFt, 0);
  const carpetOrderedSY = carpets.reduce((s, q) => s + (q.linearFt * q.code.rollFt) / 9, 0);
  const carpetEdge = carpets.reduce((s, q) => s + q.edgeFt, 0);
  const carpetSeams = carpets.reduce((s, q) => s + q.seamFt, 0);
  add(
    'carpet',
    'Carpet',
    `${whole(carpetBuySF)} sq ft, ${carpetOrderedSY.toFixed(1)} sq yd off the roll`,
    [
      ...carpets.map((q) =>
        mat(`${codeName(q.code)}, ${q.code.rollFt} ft roll`, q.linearFt, 'ft of roll', round2((q.code.rollFt / 9) * q.code.price)),
      ),
      mat('Carpet pad', up((carpetBuySF / 9) * (1 + book.padWaste)), 'sq yd', book.padPerSY),
      mat(`Tack strip, ${book.tackStripFt} ft`, up((carpetEdge + stairTack) / Math.max(1, book.tackStripFt)), 'pcs', book.tackStripPrice),
      mat('Seam tape', up(carpetSeams), 'ft', book.seamTapePerFt),
    ],
    [lab('Install carpet and pad', carpetSF / 9, 'sq yd', book.carpetSYHr, R)],
  );

  // ---- sheet vinyl: roll and adhesive ----
  const sheets = of('sheet');
  const sheetSF = sheets.reduce((s, q) => s + q.floorSF, 0);
  const sheetOrderedSY = sheets.reduce((s, q) => s + (q.linearFt * q.code.rollFt) / 9, 0);
  add(
    'sheet',
    'Sheet vinyl',
    `${whole(sheets.reduce((s, q) => s + buySF(q), 0))} sq ft, ${sheetOrderedSY.toFixed(1)} sq yd off the roll`,
    [
      ...sheets.map((q) =>
        mat(`${codeName(q.code)}, ${q.code.rollFt} ft roll`, q.linearFt, 'ft of roll', round2((q.code.rollFt / 9) * q.code.price)),
      ),
      mat('Sheet vinyl adhesive', up(sheetOrderedSY), 'sq yd', book.sheetAdhesivePerSY),
    ],
    [lab('Install sheet vinyl', sheetSF / 9, 'sq yd', book.sheetSYHr, R)],
  );

  // ---- stairs: the work by the step, and the edges ----
  const soft = t.stairs.filter((s) => isRolled(s.code.kind));
  const hard = t.stairs.filter((s) => !isRolled(s.code.kind));
  const stepsOf = (l: readonly StairQty[]) => l.reduce((s, x) => s + x.steps, 0);
  add(
    'stairs',
    'Stairs',
    `${whole(stepsOf(t.stairs))} steps`,
    [mat('Stair edge', up(hard.reduce((s, x) => s + x.noseFt, 0)), 'ft', book.stairs.nosePerFt)],
    [
      lab('Cover steps, carpet or sheet vinyl', stepsOf(soft), 'steps', book.stairs.softPerHr, R),
      lab('Cover steps, plank or tile', stepsOf(hard), 'steps', book.stairs.hardPerHr, R),
    ],
  );

  // ---- base: perimeter less doorways, in what you can buy ----
  let baseFt = 0;
  const baseMats: MaterialLine[] = [];
  const baseLab: LabourLine[] = [];
  for (const k of BASES) {
    const ft = t.codes.filter((q) => q.code.base === k).reduce((s, q) => s + q.edgeFt, 0);
    if (ft <= 0) continue;
    baseFt += ft;
    const { perFt, stockFt } = book.base[k];
    const stock = Math.max(0.01, stockFt);
    const pieces = up((ft * (1 + book.baseWaste)) / stock);
    const what = k === 'cove' ? `${stock} ft roll` : k === 'wood' ? `${stock} ft length` : stock === 1 ? '1 ft piece' : `${stock} ft piece`;
    baseMats.push(mat(`${BASE_NAMES[k]}, ${what}`, pieces, k === 'cove' ? 'rolls' : 'pcs', round2(stock * perFt)));
    baseLab.push(lab(`Install ${BASE_NAMES[k].toLowerCase()}`, ft, 'ft', book.baseFtHr[k], R));
  }
  add('base', 'Base', `${whole(baseFt)} ft`, baseMats, baseLab);

  // ---- transitions ----
  add(
    'transitions',
    'Transitions',
    `${t.transitions} doorway${t.transitions === 1 ? '' : 's'}`,
    [mat('Transition strip', t.transitions, 'pcs', book.transitionPrice)],
    [lab('Install transitions', t.transitions, 'pcs', book.transitionsPerHr, R)],
  );

  const materialCost = round2(scopes.reduce((s, x) => s + x.materialCost, 0));
  const labourCost = round2(scopes.reduce((s, x) => s + x.labourCost, 0));
  const cost = round2(scopes.reduce((s, x) => s + x.cost, 0));
  const price = round2(scopes.reduce((s, x) => s + x.price, 0));
  return {
    scopes,
    materialCost,
    labourHours: scopes.reduce((s, x) => s + x.labourHours, 0),
    labourCost,
    cost,
    markupAmount: round2(price - cost),
    price,
    floorSF: t.codes.reduce((s, q) => s + q.floorSF, 0),
    wallSF: t.codes.reduce((s, q) => s + q.wallSF, 0),
    baseFt,
  };
}

/** A finish code in words ("Tile, up to 12 in., straight, membrane, tile base"). */
export function describeFloorCode(c: FloorCode): string {
  const parts: string[] = [];
  if (c.kind === 'plank') parts.push(`boxed, ${c.cartonSF} sq ft cartons, ${PATTERN_NAMES[c.pattern].toLowerCase()}`);
  if (c.kind === 'tile')
    parts.push(`tile ${TILE_SIZE_NAMES[c.tileSize].toLowerCase()}, ${c.cartonSF} sq ft cartons, ${PATTERN_NAMES[c.pattern].toLowerCase()}`);
  if (c.kind === 'carpet') parts.push(`carpet, ${c.rollFt} ft roll`);
  if (c.kind === 'sheet') parts.push(`sheet vinyl, ${c.rollFt} ft roll`);
  if (c.underlay !== 'none') parts.push(UNDERLAY_NAMES[c.underlay].toLowerCase());
  if (c.base !== 'none') parts.push(BASE_NAMES[c.base].toLowerCase());
  if (c.prep) parts.push('patch and level');
  return parts.join(', ');
}
