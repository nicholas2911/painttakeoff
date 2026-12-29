/**
 * The project's plumbing job: the fixtures on it (what each symbol means,
 * its price, hours and hookups), the pipe, the risers between floors, and
 * what the plan can't say. Kept per project, like Electrical's devices.
 */
import type { CountMeasurement, Measurement } from '../../measure/measureStore';
import { newId } from '../../measure/measureStore';
import type { ThemeColor } from '../types';
import { linkedLabel } from '../shared/counts';
import { fitPrices, noFits, withFitPrices, type FitPrices, type FittingsBy } from '../shared/fittings';
import type { PlumbingChoice } from './choices';

export type FixtureGroup = 'fixture' | 'outlet' | 'equipment';
/** In the order the estimate lists them. */
export const GROUPS: readonly (readonly [FixtureGroup, string])[] = [
  ['fixture', 'Fixtures'],
  ['outlet', 'Drains & outlets'],
  ['equipment', 'Equipment'],
];
export const groupName = (id: FixtureGroup): string => GROUPS.find(([g]) => g === id)?.[1] ?? id;

/** Marker colours on the plan, by group. */
export const GROUP_COLORS: Record<FixtureGroup, ThemeColor> = {
  fixture: { light: '#1d4ed8', dark: '#60a5fa' },
  outlet: { light: '#4d7c0f', dark: '#a3e635' },
  equipment: { light: '#a21caf', dark: '#e879f9' },
};

export type WaterLines = 'none' | 'cold' | 'hot' | 'both';
export const WATER_LINES: readonly (readonly [WaterLines, string])[] = [
  ['both', 'Cold + hot'],
  ['cold', 'Cold'],
  ['hot', 'Hot'],
  ['none', 'None'],
];

/** A hookup's pipe: an id, '' = the job's usual one, 'none' = no such pipe. */
export type PipePick = string;

export interface Fixture {
  id: string;
  /** Its tag on the drawings or a short one of your own: WC, LAV, KS… */
  code: string;
  name: string;
  group: FixtureGroup;
  /** $ each, with its faucet or trim. */
  price: number;
  /** Someone else buys it: only the parts, labour and pipe are priced. */
  supplied: boolean;
  /** Stops, supply lines, trap, flange, box: $ each. */
  parts: number;
  /** Hours to rough it in, and to set and connect it; pipe runs not. */
  roughHours: number;
  finishHours: number;

  water: WaterLines;
  waterPipe: PipePick;
  /** Where water (and gas) connects, inches off the floor. */
  waterIn: number;
  drain: PipePick;
  /** Where the drain leaves the wall or fixture, inches off the floor. */
  drainIn: number;
  vent: PipePick;
  gas: PipePick;
  /** Ones that aren't symbols on the plan, typed for this job. */
  extra: number;
}

/** What a pipe is for. Drains and vents share theirs. */
export type PipeUse = 'water' | 'dwv' | 'buried' | 'gas';
export const PIPE_USES: readonly (readonly [PipeUse, string])[] = [
  ['water', 'Water'],
  ['dwv', 'Drain & vent'],
  ['buried', 'Under slab'],
  ['gas', 'Gas'],
];

export interface PipeType extends FitPrices {
  id: string;
  code: string;
  name: string;
  use: PipeUse;
  /** $ per ft. */
  price: number;
  /** Comes in lengths this long, ft; 0 = bought by the foot (coils). */
  stockFt: number;
  /** Fittings, glue and joints, as a share of the pipe's cost. Used unless
   *  the job counts each one (then: $ for an elbow, a tee, a coupling). */
  fittings: number;
  /** Ft per worker-hour, its fittings and hangers included. */
  ftHr: number;
  /** Ft per hookup, instead of the lengths traced and the pipe added at
   *  each fixture; null = as traced. */
  avgFt: number | null;
  /** $ for a wye; only drains take them. */
  wye: number;
}

export const isDrainPipe = (p: object & { use?: unknown }): boolean => p.use === 'dwv' || p.use === 'buried';

/** Vertical pipe a floor plan doesn't show: a stack, a water riser. */
export interface Riser {
  id: string;
  kind: PlumbingChoice;
  pipe: string;
  ft: number;
  qty: number;
}

export type Condition = 'normal' | 'difficult' | 'hard';
export const CONDITIONS: readonly (readonly [Condition, string])[] = [
  ['normal', 'Normal: new, open walls'],
  ['difficult', 'Difficult: finished walls'],
  ['hard', 'Very difficult: occupied, tight'],
];

export type Insulate = 'none' | 'hot' | 'both';

export interface PlumbingJob {
  fixtures: Fixture[];
  pipes: PipeType[];
  risers: Riser[];
  fittingsBy: FittingsBy;
  /** Counting them: a wye (drains) or a tee where one traced run joins
   *  another. Off for jobs from before it was there. */
  joins: boolean;
  /** The pipe a run uses until it has its own, by kind. */
  usual: Record<PlumbingChoice, string>;
  condition: Condition;
  /** Which way water and gas pipe reaches a fixture. */
  waterFrom: 'above' | 'below';
  /** How far pipe runs above the ceiling or below the floor, ft. */
  gapFt: number;
  insulate: Insulate;
  /** We dig and backfill for the under-slab drains. */
  dig: boolean;
  /** Permit and inspection, and anything else for this job, $. */
  permit: number;
  other: number;
}

type Hookup = Partial<Pick<Fixture, 'water' | 'waterPipe' | 'waterIn' | 'drain' | 'drainIn' | 'vent' | 'gas'>>;
const DRY = { water: 'none', waterPipe: '', waterIn: 20, drain: 'none', drainIn: 18, vent: 'none', gas: 'none' } as const;
const D1 = 'pl-d1', D2 = 'pl-d2', D3 = 'pl-d3';

const fix = (
  id: string, code: string, name: string, group: FixtureGroup, price: number, parts: number,
  roughHours: number, finishHours: number, hookup: Hookup, supplied = false,
): Fixture => ({ id: `pl-${id}`, code, name, group, price, supplied, parts, roughHours, finishHours, ...DRY, ...hookup, extra: 0 });

export function starterFixtures(): Fixture[] {
  return [
    fix('wc', 'WC', 'Toilet', 'fixture', 280, 35, 1.25, 1.25, { water: 'cold', waterIn: 8, drain: D3, drainIn: 0, vent: D1 }),
    fix('ur', 'UR', 'Urinal and flush valve', 'fixture', 600, 45, 1.5, 1.5, { water: 'cold', waterPipe: 'pl-p2', waterIn: 45, drain: D2, drainIn: 18, vent: D1 }),
    fix('lav', 'LAV', 'Bathroom sink and faucet', 'fixture', 220, 45, 1.25, 1.25, { water: 'both', waterIn: 21, drain: D1, drainIn: 18, vent: D1 }),
    fix('tub', 'TUB', 'Tub and shower', 'fixture', 750, 60, 2.5, 2, { water: 'both', waterIn: 40, drain: D1, drainIn: 0, vent: D1 }),
    fix('sh', 'SH', 'Shower', 'fixture', 650, 60, 2.5, 1.75, { water: 'both', waterIn: 48, drain: D2, drainIn: 0, vent: D1 }),
    fix('ks', 'KS', 'Kitchen sink and faucet', 'fixture', 450, 55, 1.25, 1.75, { water: 'both', waterIn: 23, drain: D1, drainIn: 18, vent: D1 }),
    fix('dw', 'DW', 'Dishwasher hookup', 'fixture', 0, 35, 0.25, 1, { water: 'hot', waterIn: 8 }, true),
    fix('fr', 'FR', 'Fridge water box', 'fixture', 30, 10, 0.5, 0.25, { water: 'cold', waterIn: 24 }),
    fix('wm', 'WM', 'Washer box', 'fixture', 45, 15, 1.25, 0.25, { water: 'both', waterIn: 42, drain: D2, drainIn: 42, vent: D1 }),
    fix('lt', 'LT', 'Laundry tub and faucet', 'fixture', 220, 45, 1, 1.25, { water: 'both', waterIn: 21, drain: D1, drainIn: 16, vent: D1 }),
    fix('hb', 'HB', 'Outdoor tap, frost-free', 'outlet', 45, 15, 0.5, 0.75, { water: 'cold', waterIn: 18 }),
    fix('fd', 'FD', 'Floor drain', 'outlet', 55, 20, 1, 0.25, { drain: 'pl-u1', drainIn: 0 }),
    fix('sd', 'SD', 'Shower drain, in the floor', 'outlet', 55, 20, 1, 0.25, { drain: 'pl-u3', drainIn: 0 }),
    fix('hd', 'HD', 'Hub drain', 'outlet', 40, 15, 1, 0.25, { drain: 'pl-u3', drainIn: 0 }),
    fix('co', 'CO', 'Cleanout', 'outlet', 20, 5, 0.5, 0.25, {}),
    fix('vtr', 'VTR', 'Vent through the roof', 'outlet', 30, 10, 0.75, 0.5, {}),
    fix('wh', 'WH', 'Water heater, gas', 'equipment', 1500, 150, 1.5, 3, { water: 'both', waterIn: 54, gas: '' }),
    fix('gas', 'G', 'Gas appliance hookup', 'equipment', 0, 40, 0.5, 0.75, { waterIn: 6, gas: '' }, true),
  ];
}

const pipe = (id: string, code: string, name: string, use: PipeUse, price: number, stockFt: number, fittings: number, ftHr: number, each: [number, number, number, number?] = [0, 0, 0]): PipeType => ({
  id: `pl-${id}`, code, name, use, price, stockFt, fittings, ftHr, avgFt: null, ...fitPrices(each[0], each[1], each[2]), wye: each[3] ?? 0,
});

export function starterPipes(): PipeType[] {
  return [
    pipe('p1', 'P-1', '½ in. PEX', 'water', 0.45, 0, 0.9, 45, [1.5, 2.25, 1]),
    pipe('p2', 'P-2', '¾ in. PEX', 'water', 0.8, 0, 0.8, 38, [2.5, 3.5, 1.75]),
    pipe('p3', 'P-3', '1 in. PEX', 'water', 1.4, 0, 0.8, 30, [4.5, 6, 3]),
    pipe('p4', 'P-4', '¾ in. copper, type L', 'water', 6.5, 12, 0.5, 16, [2.75, 5, 1.75]),
    pipe('d1', 'D-1', '1½ in. ABS', 'dwv', 2.2, 12, 1, 20, [3, 4.5, 1.75, 5]),
    pipe('d2', 'D-2', '2 in. ABS', 'dwv', 2.9, 12, 1, 18, [4, 6, 2.25, 7]),
    pipe('d3', 'D-3', '3 in. ABS', 'dwv', 5, 12, 0.9, 13, [8, 13, 5, 15]),
    pipe('d4', 'D-4', '4 in. ABS', 'dwv', 7.5, 12, 0.9, 10, [14, 22, 8, 25]),
    pipe('u1', 'U-1', '3 in. PVC, buried', 'buried', 4.5, 10, 0.6, 18, [8, 13, 5, 15]),
    pipe('u2', 'U-2', '4 in. PVC, buried', 'buried', 5.5, 10, 0.6, 15, [12, 19, 7, 22]),
    pipe('u3', 'U-3', '2 in. PVC, buried', 'buried', 3, 10, 0.6, 22, [4, 6, 2.25, 7]),
    pipe('g1', 'G-1', '½ in. gas pipe', 'gas', 3, 0, 0.6, 14, [2.5, 3.5, 2]),
    pipe('g2', 'G-2', '¾ in. gas pipe', 'gas', 3.9, 0, 0.6, 12, [3.5, 4.5, 2.75]),
  ];
}

export function starterJob(): PlumbingJob {
  return {
    fixtures: starterFixtures(),
    pipes: starterPipes(),
    risers: [],
    fittingsBy: 'share',
    joins: true,
    usual: { coldwater: 'pl-p1', hotwater: 'pl-p1', drain: D3, vent: D1, underslab: 'pl-u2', gaspipe: 'pl-g1' },
    condition: 'normal',
    waterFrom: 'below',
    gapFt: 1,
    insulate: 'none',
    dig: true,
    permit: 0,
    other: 0,
  };
}

/** The first free code: F-16, P-13… */
function freeCode(letter: string, existing: readonly { code: string }[]): string {
  const used = new Set(existing.map((x) => x.code));
  let n = existing.length + 1;
  while (used.has(`${letter}-${n}`)) n++;
  return `${letter}-${n}`;
}

export const newFixture = (existing: readonly Fixture[], name = ''): Fixture => ({
  ...fix('', freeCode('F', existing), name, 'fixture', 0, 0, 1, 1, { water: 'both', drain: D1, vent: D1 }),
  id: newId(),
});
export const newPipe = (existing: readonly PipeType[]): PipeType => ({ ...pipe('', freeCode('P', existing), '', 'water', 0, 0, 0.8, 30), id: newId() });
export const newRiser = (): Riser => ({ id: newId(), kind: 'drain', pipe: '', ft: 10, qty: 1 });

const PREFIX = 'pt:v1:plumbing:';
/** Per-project storage prefix (templates, backup and delete find it). */
export const PLUMBING_PREFIX = PREFIX;

export function parseJob(raw: string | null): PlumbingJob {
  const d = starterJob();
  if (!raw) return d;
  try {
    const v = JSON.parse(raw) as Partial<PlumbingJob> | null;
    if (!v || typeof v !== 'object') return d;
    return {
      ...d,
      ...v,
      fixtures: Array.isArray(v.fixtures) ? v.fixtures : d.fixtures,
      joins: v.joins === true,
      pipes: Array.isArray(v.pipes) ? v.pipes.map((p) => ({ ...withFitPrices(p, d.pipes), wye: p.wye ?? d.pipes.find((s) => s.id === p.id)?.wye ?? 0 })) : d.pipes,
      risers: Array.isArray(v.risers) ? v.risers : d.risers,
      usual: { ...d.usual, ...(v.usual ?? {}) },
    };
  } catch {
    return d;
  }
}

export function loadJob(projectId: string): PlumbingJob {
  try {
    return parseJob(localStorage.getItem(PREFIX + projectId));
  } catch {
    return starterJob();
  }
}

export function saveJob(projectId: string, job: PlumbingJob): void {
  try {
    localStorage.setItem(PREFIX + projectId, JSON.stringify(job));
  } catch {
    /* storage full: the status bar says so */
  }
}

/** The job with only the fittings the plan shows. */
export const countedOnly = (job: PlumbingJob): PlumbingJob => ({ ...job, pipes: job.pipes.map((p) => ({ ...p, more: noFits() })) });

/** The job without what was typed for this one building. */
export function withoutTyped(job: PlumbingJob): PlumbingJob {
  return { ...countedOnly(job), fixtures: job.fixtures.map((f) => ({ ...f, extra: 0 })), risers: [], permit: 0, other: 0 };
}

export const jobForTemplate = (raw: string): string => JSON.stringify(withoutTyped(parseJob(raw)));

/** Its part of a job template, in words. */
export function describeJob(raw: string): string | null {
  const j = parseJob(raw);
  return j.fixtures.length ? `${j.fixtures.length} plumbing fixtures and their pipe` : null;
}

// ---------- tags on measurements ----------

type Tags = NonNullable<NonNullable<Measurement['tools']>['plumbing']>;
/** null takes a tag off. */
export type TagPatch = { [K in keyof Tags]?: Tags[K] | null };

export const RUN_USE: Record<PlumbingChoice, PipeUse> = {
  coldwater: 'water', hotwater: 'water', drain: 'dwv', vent: 'dwv', underslab: 'buried', gaspipe: 'gas',
};

/** The kind of pipe run a measurement is, or null when it isn't one. */
export function runKindOf(m: Measurement): PlumbingChoice | null {
  return m.kind === 'length' && m.purpose && m.purpose in RUN_USE ? (m.purpose as PlumbingChoice) : null;
}

export const tagsOf = (m: Measurement): Tags => m.tools?.plumbing ?? {};

export function withPlumbing<M extends Measurement>(m: M, patch: TagPatch): M {
  const own = { ...tagsOf(m) } as Record<string, unknown>;
  for (const [k, v] of Object.entries(patch)) {
    if (v === null || v === undefined || v === '' || v === false) delete own[k];
    else own[k] = v;
  }
  const tools = { ...(m.tools ?? {}) };
  if (Object.keys(own).length) tools.plumbing = own as Tags;
  else delete tools.plumbing;
  return { ...m, tools };
}

/** Link a count to a fixture; its name follows (see linkedLabel). */
export function asFixture(m: CountMeasurement, id: string | null, fixtures: readonly Fixture[]): CountMeasurement {
  const now = fixtures.find((f) => f.id === id);
  return { ...withPlumbing(m, { fixture: id }), label: linkedLabel(m.label, fixtureOf(m, fixtures)?.name, now?.name) };
}

/** The fixture a count is linked to; null when it isn't, or it's gone. */
export function fixtureOf(m: CountMeasurement, fixtures: readonly Fixture[]): Fixture | null {
  const id = tagsOf(m).fixture;
  return id && id !== 'none' ? (fixtures.find((f) => f.id === id) ?? null) : null;
}

/** The pipe for a kind of run: the one picked, else the job's usual, else
 *  the first that fits. Null when picked 'none' or nothing fits. */
export function pipeFor(kind: PlumbingChoice, pick: PipePick | undefined, job: Pick<PlumbingJob, 'pipes' | 'usual'>): PipeType | null {
  if (pick === 'none') return null;
  const fits = job.pipes.filter((p) => p.use === RUN_USE[kind]);
  return fits.find((p) => p.id === pick) ?? fits.find((p) => p.id === job.usual[kind]) ?? fits[0] ?? null;
}

/** A fixture's drain can go straight into the under-slab pipe. */
export function drainPipeOf(f: Fixture, job: Pick<PlumbingJob, 'pipes' | 'usual'>): PipeType | null {
  return job.pipes.find((p) => p.id === f.drain && p.use === 'buried') ?? pipeFor('drain', f.drain, job);
}
