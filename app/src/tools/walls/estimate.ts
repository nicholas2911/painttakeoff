/**
 * Walls & Ceilings pricing, in two steps:
 *
 *   takeoff()  the project's measured walls, rooms, ceilings and openings
 *              → quantities per wall type and ceiling type
 *   estimate() quantities + price book → material list, labour hours and
 *              the price, by scope (framing, board, finishing, insulation,
 *              acoustic ceilings)
 *
 * It reads the same measurements Paint does and never changes them. Pure
 * functions, so the unit tests can check every number.
 *
 * Rules worth knowing:
 *  - A wall run's board covers each finished face (Both sides = 2) and
 *    each layer; its framing, insulation and plates count once.
 *  - Rooms from Quick Area add board, finishing and insulation (from the
 *    inside of the room) but no framing: two rooms share a wall, so their
 *    perimeters would count it twice. Draw walls to get studs.
 *  - A wall over the price book's height takes more time, all of it: its
 *    framing, board, finishing and insulation are lines of their own.
 *  - Openings come off the wall they're placed on (every face), or are
 *    shared across the page's walls (one face). Each placed opening adds
 *    two jamb studs to a framed wall.
 */
import type { Measurement, OpeningMeasurement } from '../../measure/measureStore';
import { wallSides } from '../../measure/measureStore';
import type { ToolPage } from '../types';
import { SHEET_SF, type WallsPriceBook } from './priceBook';
import {
  BOARD_NAMES,
  ceilingTypeFor,
  isWood,
  STUD_NAMES,
  takesWallType,
  wallTypeFor,
  type BoardId,
  type CeilingType,
  type FinishLevel,
  type StudSize,
  type WallType,
  type WallTypes,
} from './wallTypes';

const FT_PER_M = 3.28084;
const SF_PER_M2 = 10.7639;

/** Usual height, high, very high. */
export type Band = 0 | 1 | 2;
type ByBand = [number, number, number];

export interface WallTypeQty {
  type: WallType;
  runs: number;
  rooms: number;
  /** Framed wall length (wall runs only), ft. */
  runFt: number;
  /** Face area measured (length × height × faces), sq ft. */
  grossSF: number;
  /** Openings taken off, sq ft of face. */
  openingsSF: number;
  /** Finished face area: gross − openings. */
  faceSF: number;
  /** Board, every layer: faceSF × layers. */
  boardSF: number;
  /** Studs by stock length (ft), before waste. */
  studs: Record<number, number>;
  /** Plates (wood: 1 bottom + 2 top) or track (steel: top + bottom), ft. */
  plateFt: number;
  insulSF: number;
  /** The same lengths and areas, by how high their walls are. */
  high: { runFt: ByBand; faceSF: ByBand; insulSF: ByBand };
}

export interface CeilingTypeQty {
  type: CeilingType;
  count: number;
  areaSF: number;
  /** Edge length (wall angle on a grid), ft. */
  edgeFt: number;
}

export interface Takeoff {
  walls: WallTypeQty[];
  ceilings: CeilingTypeQty[];
  /** Walls / ceilings left out because the project has no types. */
  unpricedWalls: number;
  unpricedCeilings: number;
}

/** Studs come in these lengths (ft); taller walls get the next even foot. */
const STOCK = [8, 9, 10, 12, 14, 16];
export function stockLength(heightFt: number): number {
  return STOCK.find((s) => s >= heightFt - 0.01) ?? Math.ceil(heightFt / 2) * 2;
}

/** A run's segment lengths in feet: its points' share of the total. */
function segmentsFt(m: Measurement & { kind: 'length' }): number[] {
  const totalFt = m.totalMeters * FT_PER_M;
  const p = m.points;
  if (p.length < 3) return [totalFt];
  const d: number[] = [];
  for (let i = 1; i < p.length; i++) d.push(Math.hypot(p[i].x - p[i - 1].x, p[i].y - p[i - 1].y));
  const sum = d.reduce((s, x) => s + x, 0);
  return sum > 0 ? d.map((x) => (x / sum) * totalFt) : [totalFt];
}

function fitted(parts: ByBand, total: number): ByBand {
  const over = parts.map((x) => Math.max(0, x)) as ByBand;
  const sum = over.reduce((s, x) => s + x, 0);
  return sum > 0 ? (over.map((x) => (x / sum) * total) as ByBand) : [total, 0, 0];
}

function blankWall(type: WallType): WallTypeQty {
  return { type, runs: 0, rooms: 0, runFt: 0, grossSF: 0, openingsSF: 0, faceSF: 0, boardSF: 0, studs: {}, plateFt: 0, insulSF: 0, high: { runFt: [0, 0, 0], faceSF: [0, 0, 0], insulSF: [0, 0, 0] } };
}

export function takeoff(pages: readonly ToolPage[], types: WallTypes, book: WallsPriceBook): Takeoff {
  const walls = new Map<string, WallTypeQty>();
  const ceilings = new Map<string, CeilingTypeQty>();
  let unpricedWalls = 0;
  let unpricedCeilings = 0;
  const wallQ = (t: WallType) => walls.get(t.id) ?? (walls.set(t.id, blankWall(t)), walls.get(t.id)!);
  const ceilQ = (t: CeilingType) =>
    ceilings.get(t.id) ?? (ceilings.set(t.id, { type: t, count: 0, areaSF: 0, edgeFt: 0 }), ceilings.get(t.id)!);
  const heightFt = (m: Measurement, t: WallType, defaultHeightM: number) =>
    (m.kind === 'length' ? (m.wallHeightM ?? defaultHeightM) : m.kind === 'area' ? m.wallHeightM : 0) * FT_PER_M +
    t.extraHeightIn / 12;

  const bandOf = (h: number): Band => (h > book.high.topFt + 0.01 ? 2 : h > book.high.fromFt + 0.01 ? 1 : 0);

  for (const pg of pages) {
    const byId = new Map(pg.items.map((m) => [m.id, m]));
    /** This page's face area per wall type: unplaced openings are shared by it. */
    const pageFace = new Map<string, { q: WallTypeQty; band: Band; face: number }>();
    const share = (q: WallTypeQty, band: Band, face: number) => {
      const k = `${q.type.id}|${band}`;
      pageFace.set(k, { q, band, face: (pageFace.get(k)?.face ?? 0) + face });
      q.grossSF += face;
      q.high.faceSF[band] += face;
    };

    for (const m of pg.items) {
      if (m.kind === 'length' && (m.purpose ?? 'wall') === 'wall') {
        const t = wallTypeFor(m, types.walls);
        if (!t) {
          unpricedWalls++;
          continue;
        }
        const q = wallQ(t);
        const h = heightFt(m, t, pg.defaultHeightM);
        const L = m.totalMeters * FT_PER_M;
        const band = bandOf(h);
        q.runs++;
        share(q, band, L * h * wallSides(m));
        if (t.framing !== 'none') {
          q.runFt += L;
          q.high.runFt[band] += L;
          const stock = stockLength(h);
          const n = segmentsFt(m).reduce((s, seg) => s + Math.ceil((seg * 12) / t.spacingIn - 1e-6) + 1, 0);
          q.studs[stock] = (q.studs[stock] ?? 0) + n;
          q.plateFt += L * (t.framing === 'wood' ? 3 : 2);
        }
        if (t.insulation !== 'none') q.high.insulSF[band] += L * h;
      } else if (m.kind === 'area') {
        const t = wallTypeFor(m, types.walls);
        if (t) {
          const q = wallQ(t);
          const h = heightFt(m, t, pg.defaultHeightM);
          const face = m.wallHeightM > 0 ? m.perimeterM * FT_PER_M * h : 0;
          if (face > 0) q.rooms++;
          share(q, bandOf(h), face);
          if (t.insulation !== 'none') q.high.insulSF[bandOf(h)] += face;
        } else unpricedWalls++;
        const ct = ceilingTypeFor(m, types.ceilings);
        if (ct) {
          const c = ceilQ(ct);
          c.count++;
          c.areaSF += m.floorAreaM2 * SF_PER_M2;
          c.edgeFt += m.perimeterM * FT_PER_M;
        }
      } else if (m.kind === 'ceiling' && m.purpose !== 'deck') {
        const ct = ceilingTypeFor(m, types.ceilings);
        if (!ct) {
          unpricedCeilings++;
          continue;
        }
        const c = ceilQ(ct);
        c.count++;
        c.areaSF += m.areaM2 * SF_PER_M2;
        c.edgeFt += m.perimeterM * FT_PER_M;
      }
    }

    // Two studs beside every opening placed on a framed wall, whether or
    // not it comes off the board.
    for (const o of pg.items) {
      if (o.kind !== 'opening' || o.sfM2 <= 0) continue;
      const target = o.assignedTo ? byId.get(o.assignedTo) : undefined;
      if (target?.kind !== 'length' || !takesWallType(target)) continue;
      const t = wallTypeFor(target, types.walls);
      if (!t || t.framing === 'none') continue;
      const q = wallQ(t);
      const stock = stockLength(heightFt(target, t, pg.defaultHeightM));
      q.studs[stock] = (q.studs[stock] ?? 0) + 2;
    }

    if (!pg.deduct) continue;
    const pageTotal = [...pageFace.values()].reduce((s, x) => s + x.face, 0);
    for (const o of pg.items.filter((m): m is OpeningMeasurement => m.kind === 'opening')) {
      const sf = o.sfM2 * SF_PER_M2;
      if (sf < book.minDeductSF) continue;
      const target = o.assignedTo ? byId.get(o.assignedTo) : undefined;
      if (target) {
        // Placed on something that isn't a wall (siding…): another trade's.
        if (!takesWallType(target)) continue;
        const t = wallTypeFor(target, types.walls);
        if (!t) continue;
        const q = wallQ(t);
        const faces = target.kind === 'length' ? wallSides(target) : 1;
        const band = bandOf(heightFt(target, t, pg.defaultHeightM));
        q.openingsSF += sf * faces;
        q.high.faceSF[band] -= sf * faces;
        if (t.insulation !== 'none') q.high.insulSF[band] -= sf;
      } else if (pageTotal > 0) {
        for (const { q, band, face } of pageFace.values()) {
          const part = sf * (face / pageTotal);
          q.openingsSF += part;
          q.high.faceSF[band] -= part;
          if (q.type.insulation !== 'none') q.high.insulSF[band] -= part;
        }
      }
    }
  }

  for (const q of walls.values()) {
    q.faceSF = Math.max(0, q.grossSF - q.openingsSF);
    q.boardSF = q.faceSF * q.type.layers;
    q.insulSF = Math.max(0, q.high.insulSF.reduce((s, x) => s + x, 0));
    // The bands add up to the whole, also when an opening is bigger than
    // the wall it was put on.
    q.high.faceSF = fitted(q.high.faceSF, q.faceSF);
    q.high.insulSF = fitted(q.high.insulSF, q.insulSF);
  }
  // In the order of the project's types.
  const order = (id: string, list: { id: string }[]) => list.findIndex((t) => t.id === id);
  return {
    walls: [...walls.values()].sort((a, b) => order(a.type.id, types.walls) - order(b.type.id, types.walls)),
    ceilings: [...ceilings.values()].sort((a, b) => order(a.type.id, types.ceilings) - order(b.type.id, types.ceilings)),
    unpricedWalls,
    unpricedCeilings,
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

export type ScopeId = 'framing' | 'board' | 'finishing' | 'insulation' | 'grid';

export interface Scope {
  id: ScopeId;
  name: string;
  /** What it covers, in words, for the invoice ("2,400 sq ft, 56 sheets"). */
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
  sheets: number;
  studs: number;
}

const round2 = (x: number) => Math.round(x * 100) / 100;
/** Round up to whole pieces, ignoring the tiny error metres ↔ feet leaves
 *  (a 20 ft wall is 20.0000006 ft after the round trip). */
const up = (x: number) => Math.ceil(x - 1e-6);
const whole = (x: number) => Math.round(x).toLocaleString('en-CA');

function mat(item: string, qty: number, unit: string, unitCost: number): MaterialLine {
  return { item, qty, unit, unitCost, cost: round2(qty * unitCost) };
}

function lab(task: string, qty: number, unit: string, rate: number, labourRate: number): LabourLine {
  const hours = rate > 0 ? qty / rate : 0;
  return { task, qty, unit, rate, hours, cost: round2(hours * labourRate) };
}

const STUD_LABEL: Record<StudSize, string> = { '2x4': '2×4', '2x6': '2×6', '358': '3⅝ in. steel', '600': '6 in. steel' };

export function estimate(t: Takeoff, book: WallsPriceBook): Estimate {
  const scopes: Scope[] = [];
  /** One line for walls of the usual height, one for each kind of high. */
  const wallLab = (task: string, qty: (q: WallTypeQty) => ByBand, unit: string, rate: number, of: readonly WallTypeQty[] = t.walls): LabourLine[] =>
    ([[0, '', 0], [1, `, over ${book.high.fromFt} ft high`, book.high.extra], [2, `, over ${book.high.topFt} ft high`, book.high.topExtra]] as const).map(([band, words, extra]) => {
      // High walls that take no longer are one line with the rest.
      const has = (b: Band) => (b === band && (b === 0 || extra > 0)) || (band === 0 && ((b === 1 && !(book.high.extra > 0)) || (b === 2 && !(book.high.topExtra > 0))));
      return lab(task + words, of.reduce((s, q) => s + ([0, 1, 2] as const).reduce<number>((x, b) => x + (has(b) ? qty(q)[b] : 0), 0), 0), unit, rate / (1 + extra), book.labourRate);
    });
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

  // ---- framing: studs by size and length, plates / track ----
  const studs = new Map<string, { size: StudSize; len: number; n: number }>();
  const plates = new Map<StudSize, number>();
  let woodFt = 0;
  let steelFt = 0;
  for (const q of t.walls) {
    if (q.type.framing === 'none') continue;
    const size = q.type.stud;
    for (const [len, n] of Object.entries(q.studs)) {
      const k = `${size}|${len}`;
      const cur = studs.get(k) ?? { size, len: Number(len), n: 0 };
      cur.n += n;
      studs.set(k, cur);
    }
    plates.set(size, (plates.get(size) ?? 0) + q.plateFt);
    if (q.type.framing === 'wood') woodFt += q.runFt;
    else steelFt += q.runFt;
  }
  const studLines = [...studs.values()]
    .sort((a, b) => a.size.localeCompare(b.size) || a.len - b.len)
    .map((s) => mat(`${STUD_LABEL[s.size]} stud, ${s.len} ft`, up(s.n * (1 + book.framingWaste)), 'pcs', s.len * book.studPerFt[s.size]));
  const plateLines = [...plates.entries()].map(([size, ft]) => {
    const piece = isWood(size) ? 16 : 10;
    const what = isWood(size) ? `${STUD_LABEL[size]} plate, ${piece} ft` : `${STUD_LABEL[size]} track, ${piece} ft`;
    return mat(what, up((ft * (1 + book.framingWaste)) / piece), 'pcs', piece * book.studPerFt[size]);
  });
  const studCount = studLines.reduce((s, l) => s + l.qty, 0);
  add('framing', 'Framing', `${whole(woodFt + steelFt)} ft of wall`, [...studLines, ...plateLines], [
    ...wallLab('Frame wood walls', (q) => q.high.runFt, 'ft', book.frameWoodFtHr, t.walls.filter((q) => q.type.framing === 'wood')),
    ...wallLab('Frame steel walls', (q) => q.high.runFt, 'ft', book.frameSteelFtHr, t.walls.filter((q) => q.type.framing === 'steel')),
  ]);

  // ---- board: sheets per board, screws, hanging ----
  const boardSF = new Map<BoardId, number>();
  let wallBoardSF = 0;
  let ceilingBoardSF = 0;
  let screws = 0;
  for (const q of t.walls) {
    boardSF.set(q.type.board, (boardSF.get(q.type.board) ?? 0) + q.boardSF);
    wallBoardSF += q.boardSF;
    screws += q.boardSF * (q.type.framing === 'steel' ? book.screwsPerSFSteel : book.screwsPerSFWood);
  }
  for (const c of t.ceilings) {
    if (c.type.kind !== 'board') continue;
    const sf = c.areaSF * c.type.layers;
    boardSF.set(c.type.board, (boardSF.get(c.type.board) ?? 0) + sf);
    ceilingBoardSF += sf;
    screws += sf * book.screwsPerSFWood;
  }
  const boardLines = [...boardSF.entries()]
    .filter(([, sf]) => sf > 0)
    .map(([id, sf]) => {
      const b = book.boards[id];
      return mat(`${BOARD_NAMES[id]} board, ${b.sheet.replace('x', '×')}`, up((sf * (1 + book.boardWaste)) / SHEET_SF[b.sheet]), 'sheets', b.price);
    });
  const sheets = boardLines.reduce((s, l) => s + l.qty, 0);
  add('board', 'Drywall board', `${whole(wallBoardSF + ceilingBoardSF)} sq ft, ${whole(sheets)} sheets`, [
    ...boardLines,
    mat(`Drywall screws, box of ${whole(book.screwBox)}`, up(screws / book.screwBox), 'boxes', book.screwBoxPrice),
  ], [
    ...wallLab('Hang board on walls', (q) => q.high.faceSF.map((sf) => (sf * q.type.layers) / 48) as ByBand, 'boards (4×12)', book.hangWallPerHr),
    lab('Hang board on ceilings', ceilingBoardSF / 48, 'boards (4×12)', book.hangCeilingPerHr, book.labourRate),
  ]);

  // ---- finishing: tape, mud and bead by finish level ----
  const byLevel = new Map<FinishLevel, number>();
  for (const q of t.walls) byLevel.set(q.type.finish, (byLevel.get(q.type.finish) ?? 0) + q.faceSF);
  for (const c of t.ceilings)
    if (c.type.kind === 'board') byLevel.set(c.type.finish, (byLevel.get(c.type.finish) ?? 0) + c.areaSF);
  let finishedSF = 0;
  let mudGal = 0;
  const finishLabour: LabourLine[] = [];
  for (const [level, sf] of [...byLevel.entries()].sort((a, b) => a[0] - b[0])) {
    if (level === 0 || sf <= 0) continue;
    finishedSF += sf;
    mudGal += (sf / 1000) * book.mudPer1000[level];
    const ceilings = t.ceilings.reduce((s, c) => s + (c.type.kind === 'board' && c.type.finish === level ? c.areaSF : 0), 0);
    const [usual, ...high] = wallLab(`Tape and finish, Level ${level}`, (q) => q.high.faceSF, 'sq ft', book.finishSFHr[level], t.walls.filter((q) => q.type.finish === level));
    finishLabour.push(lab(usual.task, usual.qty + ceilings, 'sq ft', book.finishSFHr[level], book.labourRate), ...high);
  }
  const levels = [...byLevel.keys()].filter((l) => l > 0 && (byLevel.get(l) ?? 0) > 0);
  add('finishing', 'Taping and finishing', `${whole(finishedSF)} sq ft${levels.length ? `, Level ${levels.sort().join(' / ')}` : ''}`, [
    mat(`Paper tape, ${whole(book.tapeRollFt)} ft roll`, up(((finishedSF / 1000) * book.tapePer1000) / book.tapeRollFt), 'rolls', book.tapeRollPrice),
    mat(`Joint compound, ${book.mudPailGal} gal pail`, up(mudGal / book.mudPailGal), 'pails', book.mudPailPrice),
    mat(`Corner bead, ${book.beadStickFt} ft`, up(((finishedSF / 1000) * book.beadPer1000) / book.beadStickFt), 'pcs', book.beadStickPrice),
  ], finishLabour);

  // ---- insulation ----
  let thermal = 0;
  let sound = 0;
  for (const q of t.walls) {
    if (q.type.insulation === 'thermal') thermal += q.insulSF;
    else if (q.type.insulation === 'sound') sound += q.insulSF;
  }
  add('insulation', 'Insulation', `${whole(thermal + sound)} sq ft`, [
    mat('Thermal batts', Math.round(thermal), 'sq ft', book.thermalPerSF),
    mat('Sound batts', Math.round(sound), 'sq ft', book.soundPerSF),
  ], wallLab('Install batts', (q) => q.high.insulSF, 'sq ft', book.insulateSFHr));

  // ---- acoustic ceilings: tile, mains, tees, wall angle, hangers ----
  const grid = { '2x2': { area: 0, edge: 0 }, '2x4': { area: 0, edge: 0 } };
  for (const c of t.ceilings) {
    if (c.type.kind !== 'grid') continue;
    grid[c.type.tile].area += c.areaSF;
    grid[c.type.tile].edge += c.edgeFt;
  }
  const area = grid['2x2'].area + grid['2x4'].area;
  const edge = grid['2x2'].edge + grid['2x4'].edge;
  const w = 1 + book.gridWaste;
  const tileLines = (['2x2', '2x4'] as const).map((s) =>
    mat(
      `Ceiling tile ${s.replace('x', '×')}, carton of ${book.tilesPerCarton[s]}`,
      up(up((grid[s].area * w) / (s === '2x2' ? 4 : 8)) / book.tilesPerCarton[s]),
      'cartons',
      book.cartonPrice[s],
    ),
  );
  add('grid', 'Acoustic ceilings', `${whole(area)} sq ft`, [
    ...tileLines,
    mat('Main runner, 12 ft', up((area * 0.25 * w) / 12), 'pcs', book.mainPrice),
    mat('Cross tee, 4 ft', up(area * 0.125 * w), 'pcs', book.tee4Price),
    mat('Cross tee, 2 ft', up(grid['2x2'].area * 0.125 * w), 'pcs', book.tee2Price),
    mat('Wall angle, 10 ft', up((edge * w) / 10), 'pcs', book.anglePrice),
    mat('Hanger wire and anchor', up(area / 16), 'pcs', book.hangerPrice),
  ], [lab('Install grid and tile', area, 'sq ft', book.gridSFHr, book.labourRate)]);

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
    sheets,
    studs: studCount,
  };
}

/** The wall type's build, in words ("2×4 wood @ 16 in., 1 layer ½ in.
 *  regular, Level 4"). */
export function describeWallType(t: WallType): string {
  const frame = t.framing === 'none' ? 'no framing' : `${STUD_NAMES[t.stud]} @ ${t.spacingIn} in.`;
  const board = `${t.layers} layer${t.layers === 1 ? '' : 's'} ${BOARD_NAMES[t.board]}`;
  const ins = t.insulation === 'none' ? '' : t.insulation === 'thermal' ? ', thermal batts' : ', sound batts';
  const up = t.extraHeightIn > 0 ? `, ${t.extraHeightIn} in. past the ceiling` : '';
  return `${frame}, ${board}${ins}, Level ${t.finish}${up}`;
}

export function describeCeilingType(c: CeilingType): string {
  return c.kind === 'grid'
    ? `${c.tile.replace('x', '×')} lay-in tile and grid`
    : `${c.layers} layer${c.layers === 1 ? '' : 's'} ${BOARD_NAMES[c.board]}, Level ${c.finish}`;
}
