/**
 * The project's concrete and masonry job: the schedules off the structural
 * drawings (footings, walls, slabs, pads, block and brick), the concrete
 * mixes, and what the plan can't say. Kept per project, like Plumbing's
 * fixtures.
 */
import type { CountMeasurement, Measurement } from '../../measure/measureStore';
import { newId } from '../../measure/measureStore';
import type { ThemeColor } from '../types';
import { linkedLabel } from '../shared/counts';
import type { ConcreteChoice } from './choices';

/** Rebar: weight (kg per m) and thickness (mm). Canadian sizes to CSA
 *  G30.18, U.S. ones to ASTM A615. */
export const BARS = {
  '10M': { kgM: 0.785, mm: 11.3 },
  '15M': { kgM: 1.57, mm: 16 },
  '20M': { kgM: 2.355, mm: 19.5 },
  '25M': { kgM: 3.925, mm: 25.2 },
  '#3': { kgM: 0.56, mm: 9.5 },
  '#4': { kgM: 0.994, mm: 12.7 },
  '#5': { kgM: 1.552, mm: 15.9 },
  '#6': { kgM: 2.235, mm: 19.1 },
} as const;
export type BarSize = keyof typeof BARS;
export const BAR_SIZES = Object.keys(BARS) as BarSize[];

export interface Mix {
  id: string;
  code: string;
  name: string;
  /** $ per m³, delivered. */
  price: number;
}

interface Item {
  id: string;
  /** Its mark on the drawings: F-1, W-2… */
  code: string;
  name: string;
}
interface Poured extends Item {
  /** Mix id; one that's gone means the first. */
  mix: string;
}

export interface FootingType extends Poured {
  widthIn: number;
  depthIn: number;
  bar: BarSize;
  /** Bars along it. */
  bars: number;
  /** Spacing of short bars across it and of dowels up into the wall,
   *  inches; 0 = none. */
  crossIn: number;
  dowelIn: number;
  /** Both sides formed; false = poured against the earth. */
  forms: boolean;
}

export interface WallType extends Poured {
  thickIn: number;
  bar: BarSize;
  /** Bar spacing, inches; 0 = none. */
  vertIn: number;
  horizIn: number;
  /** Layers of steel. */
  mats: 1 | 2;
  /** Dampproofing on the outside face. */
  damp: boolean;
  /** An anchor bolt every so many ft along the top; 0 = none. */
  anchorFt: number;
  /** Footing under every wall of this type, so it needn't be traced; ''
   *  or one that's gone = none. */
  footing: string;
}

export type Reinforcing = 'none' | 'mesh' | 'bars';
export const REINFORCING: readonly (readonly [Reinforcing, string])[] = [['none', 'None'], ['mesh', 'Wire mesh'], ['bars', 'Rebar']];
export type Finish = 'trowel' | 'broom' | 'float' | 'none';
export const FINISHES: readonly (readonly [Finish, string])[] = [['trowel', 'Trowel'], ['broom', 'Broom'], ['float', 'Float only'], ['none', 'None']];

export interface SlabType extends Poured {
  thickIn: number;
  reinf: Reinforcing;
  bar: BarSize;
  /** Spacing both ways, inches (rebar). */
  barIn: number;
  gravelIn: number;
  vapour: boolean;
  foam: boolean;
  finish: Finish;
  /** Forms all round; false = poured against walls. */
  edge: boolean;
  /** Saw cuts both ways, this far apart, ft; 0 = none. */
  jointFt: number;
}

export type PadForms = 'form' | 'tube' | 'none';
export const PAD_FORMS: readonly (readonly [PadForms, string])[] = [['form', 'Built forms'], ['tube', 'Tube'], ['none', 'None: earth']];

export interface PadType extends Poured {
  shape: 'rect' | 'round';
  /** Round ones use the length as their width across. */
  lengthIn: number;
  widthIn: number;
  heightIn: number;
  bar: BarSize;
  /** Bars in each direction, lying flat. */
  eachWay: number;
  upright: number;
  /** Ties around the upright bars, spacing in inches; 0 = none. */
  tieIn: number;
  forms: PadForms;
  /** Ones that aren't symbols on the plan, typed for this job. */
  extra: number;
}

export type UnitKind = 'block' | 'brick';
export const UNIT_KINDS: readonly (readonly [UnitKind, string])[] = [['block', 'Block'], ['brick', 'Brick or stone']];

export interface UnitType extends Item {
  kind: UnitKind;
  /** Wall thickness, inches: a block's says how much its cores take. */
  thickIn: number;
  perSqFt: number;
  price: number;
  /** Laid with one bag of mortar. */
  perBag: number;
  /** Laid per worker-hour, helpers counted. */
  perHour: number;
  /** Block: a filled core with one bar every so many inches; 0 = none. */
  coreIn: number;
  bar: BarSize;
  /** Block: rows filled all along, with two bars. */
  beams: number;
  /** Block: wire in the joints every so many inches up; 0 = none. */
  wireIn: number;
  /** Brick: one wall tie for this many sq ft; 0 = none. */
  tieSqFt: number;
  footing: string;
}

export type Condition = 'normal' | 'difficult' | 'hard';
export const CONDITIONS: readonly (readonly [Condition, string])[] = [
  ['normal', 'Normal: trucks get close'],
  ['difficult', 'Difficult: tight site'],
  ['hard', 'Very difficult: moved by hand'],
];

export interface ConcreteJob {
  mixes: Mix[];
  footings: FootingType[];
  walls: WallType[];
  slabs: SlabType[];
  pads: PadType[];
  units: UnitType[];
  /** The type a traced one uses until it has its own. */
  usual: Record<ConcreteChoice, string>;
  condition: Condition;
  /** Concrete is ordered in cubic metres or cubic yards. */
  volume: 'm3' | 'yd3';
  winter: boolean;
  /** Steel lintels over doors and windows in masonry are ours. */
  lintels: boolean;
  pumpVisits: number;
  /** Scaffold, permit, anything else for this job, $. */
  scaffold: number;
  permit: number;
  other: number;
}

const C1 = 'cm-c1', C2 = 'cm-c2', C3 = 'cm-c3';

/** Prices from a 2026 Greater Toronto list, with its usual per-m³ fees. */
const starterMixes = (): Mix[] => [
  { id: C1, code: 'C-1', name: '20 MPa, footings and walls', price: 248 },
  { id: C2, code: 'C-2', name: '25 MPa, inside slabs', price: 257 },
  { id: C3, code: 'C-3', name: '32 MPa air, garage and outside', price: 285 },
];

const footing = (id: string, code: string, name: string, widthIn: number, depthIn: number, over: Partial<FootingType> = {}): FootingType => ({
  id, code, name, mix: C1, widthIn, depthIn, bar: '15M', bars: 2, crossIn: 0, dowelIn: 0, forms: true, ...over,
});
const wall = (id: string, code: string, name: string, thickIn: number, over: Partial<WallType> = {}): WallType => ({
  id, code, name, mix: C1, thickIn, bar: '15M', vertIn: 0, horizIn: 0, mats: 1, damp: true, anchorFt: 6, footing: '', ...over,
});
const slab = (id: string, code: string, name: string, thickIn: number, over: Partial<SlabType> = {}): SlabType => ({
  id, code, name, mix: C2, thickIn, reinf: 'none', bar: '10M', barIn: 12, gravelIn: 4, vapour: true, foam: false, finish: 'trowel', edge: false, jointFt: 15, ...over,
});
const pad = (id: string, code: string, name: string, over: Partial<PadType> = {}): PadType => ({
  id, code, name, mix: C1, shape: 'rect', lengthIn: 36, widthIn: 36, heightIn: 12, bar: '15M', eachWay: 0, upright: 0, tieIn: 0, forms: 'form', extra: 0, ...over,
});
/** 112.5 block and 675 modular brick to 100 sq ft. 13 block or 41 brick to
 *  a 30 kg bag: the block association's 16 and 50 to an 80 lb one. */
const unit = (id: string, code: string, name: string, thickIn: number, price: number, perHour: number, over: Partial<UnitType> = {}): UnitType => ({
  id, code, name, kind: 'block', thickIn, perSqFt: 1.125, price, perBag: 13, perHour, coreIn: 0, bar: '15M', beams: 0, wireIn: 16, tieSqFt: 0, footing: '', ...over,
});

export function starterJob(): ConcreteJob {
  return {
    mixes: starterMixes(),
    footings: [
      footing('cm-f1', 'F-1', 'Strip footing, 20 × 8', 20, 8),
      footing('cm-f2', 'F-2', 'Strip footing, 24 × 12', 24, 12, { bars: 3, dowelIn: 24 }),
      footing('cm-gb', 'GB-1', 'Grade beam, 10 × 24', 10, 24, { bars: 4 }),
    ],
    walls: [
      wall('cm-w1', 'W-1', '8 in. foundation wall', 8),
      wall('cm-w2', 'W-2', '10 in. foundation wall, reinforced', 10, { vertIn: 24, horizIn: 24 }),
    ],
    slabs: [
      slab('cm-s1', 'S-1', 'Basement slab', 4),
      slab('cm-s2', 'S-2', 'Garage slab', 5, { mix: C3, reinf: 'mesh', gravelIn: 6, vapour: false, jointFt: 10 }),
      slab('cm-s3', 'S-3', 'Patio, walk or driveway', 4, { mix: C3, gravelIn: 6, vapour: false, finish: 'broom', edge: true, jointFt: 8 }),
    ],
    pads: [
      pad('cm-p1', 'P-1', 'Pad footing, 36 × 36 × 12', { eachWay: 4 }),
      pad('cm-p2', 'P-2', 'Tube pier, 12 in. × 4 ft', { shape: 'round', lengthIn: 12, widthIn: 12, heightIn: 48, forms: 'tube' }),
      pad('cm-p3', 'P-3', 'Column, 12 × 12 × 8 ft', { lengthIn: 12, widthIn: 12, heightIn: 96, upright: 4, tieIn: 12 }),
    ],
    units: [
      unit('cm-m1', 'M-1', '8 in. block', 8, 4.25, 9),
      unit('cm-m2', 'M-2', '8 in. block, reinforced', 8, 4.25, 8, { coreIn: 32, beams: 1 }),
      unit('cm-m3', 'M-3', '6 in. block', 6, 3.6, 9.5),
      unit('cm-m4', 'M-4', '10 in. block', 10, 5.25, 8.5),
      unit('cm-m5', 'M-5', '12 in. block', 12, 6, 8),
      unit('cm-b1', 'B-1', 'Brick veneer, modular', 4, 1.1, 27, { kind: 'brick', perSqFt: 6.75, perBag: 41, wireIn: 0, tieSqFt: 2.67 }),
    ],
    usual: { footing: 'cm-f1', concwall: 'cm-w1', slab: 'cm-s1', masonwall: 'cm-m1', masonface: 'cm-b1' },
    condition: 'normal',
    volume: 'm3',
    winter: false,
    lintels: true,
    pumpVisits: 0,
    scaffold: 0,
    permit: 0,
    other: 0,
  };
}

/** The first free code: F-4, W-3… */
function freeCode(letter: string, existing: readonly { code: string }[]): string {
  const used = new Set(existing.map((x) => x.code));
  let n = existing.length + 1;
  while (used.has(`${letter}-${n}`)) n++;
  return `${letter}-${n}`;
}

export const newMix = (all: readonly Mix[]): Mix => ({ id: newId(), code: freeCode('C', all), name: '', price: 0 });
export const newFooting = (all: readonly FootingType[]): FootingType => footing(newId(), freeCode('F', all), '', 20, 8);
export const newWall = (all: readonly WallType[]): WallType => wall(newId(), freeCode('W', all), '', 8);
export const newSlab = (all: readonly SlabType[]): SlabType => slab(newId(), freeCode('S', all), '', 4);
export const newPad = (all: readonly PadType[], name = ''): PadType => pad(newId(), freeCode('P', all), name);
/** What laying it takes, when a type's kind is changed: block numbers under
 *  a brick would price about half the brick. Its price stays. */
export function kindRates(kind: UnitType['kind']): Partial<UnitType> {
  if (kind === 'block') return { kind, thickIn: 8, perSqFt: 1.125, perBag: 13, perHour: 9, wireIn: 16, tieSqFt: 0 };
  return { kind, thickIn: 4, perSqFt: 6.75, perBag: 41, perHour: 27, wireIn: 0, tieSqFt: 2.67, coreIn: 0, beams: 0 };
}
export const newUnit = (all: readonly UnitType[]): UnitType => unit(newId(), freeCode('M', all), '', 8, 0, 9);

const PREFIX = 'pt:v1:concrete:';
/** Per-project storage prefix (templates, backup and delete find it). */
export const CONCRETE_PREFIX = PREFIX;

export function parseJob(raw: string | null): ConcreteJob {
  const d = starterJob();
  if (!raw) return d;
  try {
    const v = JSON.parse(raw) as Partial<ConcreteJob> | null;
    if (!v || typeof v !== 'object') return d;
    const list = <T>(saved: T[] | undefined, own: T[]): T[] => (Array.isArray(saved) ? saved : own);
    return {
      ...d,
      ...v,
      mixes: list(v.mixes, d.mixes),
      footings: list(v.footings, d.footings),
      walls: list(v.walls, d.walls),
      slabs: list(v.slabs, d.slabs),
      pads: list(v.pads, d.pads),
      units: list(v.units, d.units),
      usual: { ...d.usual, ...(v.usual ?? {}) },
    };
  } catch {
    return d;
  }
}

export function loadJob(projectId: string): ConcreteJob {
  try {
    return parseJob(localStorage.getItem(PREFIX + projectId));
  } catch {
    return starterJob();
  }
}

export function saveJob(projectId: string, job: ConcreteJob): void {
  try {
    localStorage.setItem(PREFIX + projectId, JSON.stringify(job));
  } catch {
    /* storage full: the status bar says so */
  }
}

/** The job without what was typed for this one building. */
export function withoutTyped(job: ConcreteJob): ConcreteJob {
  return { ...job, pads: job.pads.map((p) => ({ ...p, extra: 0 })), pumpVisits: 0, scaffold: 0, permit: 0, other: 0 };
}

export const jobForTemplate = (raw: string): string => JSON.stringify(withoutTyped(parseJob(raw)));

/** Its part of a job template, in words. */
export function describeJob(raw: string): string | null {
  const j = parseJob(raw);
  const n = j.footings.length + j.walls.length + j.slabs.length + j.pads.length + j.units.length;
  return n ? `${n} footing, wall, slab and masonry types` : null;
}

// ---------- tags on measurements ----------

/** Which of the job's lists a choice picks its type from. */
export const LIST_OF = { footing: 'footings', concwall: 'walls', slab: 'slabs', masonwall: 'units', masonface: 'units' } as const satisfies Record<ConcreteChoice, keyof ConcreteJob>;

/** Its own type id; 'none' = left out. */
export const typeIdOf = (m: Measurement): string | undefined => m.tools?.concrete?.type;

export function withType<M extends Measurement>(m: M, type: string | null): M {
  const tools = { ...(m.tools ?? {}) };
  if (type) tools.concrete = { type };
  else delete tools.concrete;
  return { ...m, tools };
}

/** What kind of concrete work a measurement is, or null. A filled room is
 *  a slab only once it's given a slab type. */
export function choiceIn(m: Measurement): ConcreteChoice | null {
  if (m.kind === 'area') return typeIdOf(m) ? 'slab' : null;
  const p = m.kind === 'length' || m.kind === 'ceiling' ? m.purpose : undefined;
  return p && p in LIST_OF ? (p as ConcreteChoice) : null;
}

/** The type a choice uses with nothing picked: the job's usual, else the
 *  first in the list. */
export function usualType<C extends ConcreteChoice>(c: C, job: ConcreteJob): ConcreteJob[(typeof LIST_OF)[C]][number] | null {
  const list = job[LIST_OF[c]] as Item[];
  return (list.find((t) => t.id === job.usual[c]) ?? list[0] ?? null) as ConcreteJob[(typeof LIST_OF)[C]][number] | null;
}

/** The type a measurement is built as; null when it's left out, or a
 *  room's slab type is gone. */
export function typeOf<C extends ConcreteChoice>(m: Measurement, c: C, job: ConcreteJob): ConcreteJob[(typeof LIST_OF)[C]][number] | null {
  const id = typeIdOf(m);
  if (id === 'none') return null;
  const own = (job[LIST_OF[c]] as Item[]).find((t) => t.id === id) as ConcreteJob[(typeof LIST_OF)[C]][number] | undefined;
  return own ?? (m.kind === 'area' ? null : usualType(c, job));
}

export const PAD_COLOR: ThemeColor = { light: '#a21caf', dark: '#e879f9' };

/** The pad or pier a count is linked to; null when it isn't, or it's gone. */
export function padOf(m: CountMeasurement, pads: readonly PadType[]): PadType | null {
  const id = typeIdOf(m);
  return id && id !== 'none' ? (pads.find((p) => p.id === id) ?? null) : null;
}

/** Link a count to a pad or pier; its name follows (see linkedLabel). */
export function asPad(m: CountMeasurement, id: string | null, pads: readonly PadType[]): CountMeasurement {
  const now = pads.find((p) => p.id === id);
  return { ...withType(m, id), label: linkedLabel(m.label, padOf(m, pads)?.name, now?.name) };
}
