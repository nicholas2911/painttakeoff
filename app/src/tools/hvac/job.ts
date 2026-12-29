/**
 * The project's HVAC job: what each symbol means (equipment, diffusers,
 * dampers) with its price, hours and hookup, the usual duct sizes and
 * insulation, the pipe, and what the plan can't say. Kept per project, like
 * Plumbing's fixtures.
 */
import type { CountMeasurement, Measurement } from '../../measure/measureStore';
import { newId } from '../../measure/measureStore';
import type { ThemeColor } from '../types';
import { linkedLabel } from '../shared/counts';
import { fitPrices, noFits, withFitPrices, type FitPrices, type FittingsBy } from '../shared/fittings';
import { HVAC_CHOICES, type DuctChoice, type HvacChoice, type MetalChoice, type PipeChoice } from './choices';
import { isSize, type Size, type SizeUnit } from './size';

export type ItemGroup = 'equipment' | 'outlet' | 'control';
/** In the order the estimate lists them. */
export const GROUPS: readonly (readonly [ItemGroup, string])[] = [
  ['equipment', 'Equipment'],
  ['outlet', 'Diffusers & grilles'],
  ['control', 'Dampers & controls'],
];
export const groupName = (id: ItemGroup): string => GROUPS.find(([g]) => g === id)?.[1] ?? id;

/** Marker colours on the plan, by group. */
export const GROUP_COLORS: Record<ItemGroup, ThemeColor> = {
  equipment: { light: '#be123c', dark: '#fda4af' },
  outlet: { light: '#2563eb', dark: '#93c5fd' },
  control: { light: '#a16207', dark: '#fde047' },
};

/** What joins an item to the duct: a round piece of this kind. */
export type Connect = 'none' | DuctChoice;
export const CONNECTS: readonly (readonly [Connect, string])[] = [
  ['none', 'Nothing'],
  ['flexduct', 'Flex'],
  ['supplyduct', 'Supply duct'],
  ['returnduct', 'Return duct'],
  ['exhaustduct', 'Exhaust duct'],
];

export interface Item {
  id: string;
  /** Its tag on the drawings or a short one of your own: RTU, SD, T… */
  code: string;
  name: string;
  group: ItemGroup;
  /** $ each. */
  price: number;
  /** Someone else buys it: only the parts, labour and hookup are priced. */
  supplied: boolean;
  /** Boot, collar, venting, curb, wiring…: $ each. */
  parts: number;
  /** Hours to set and connect one, without the runs. */
  hours: number;
  connect: Connect;
  /** The round piece's size across, inches, and its length for each, ft. */
  connIn: number;
  connFt: number;
  /** Pipe for each one, by id ('none' = no pipe), and how much, ft. */
  pipe: string;
  pipeFt: number;
  /** Ones that aren't symbols on the plan, typed for this job. */
  extra: number;
}

export interface PipeType extends FitPrices {
  id: string;
  code: string;
  name: string;
  use: PipeChoice;
  /** $ per ft; a line set's covers both of its lines. */
  price: number;
  /** Comes in lengths this long, ft; 0 = bought by the foot (coils). */
  stockFt: number;
  /** Fittings and joints, as a share of the pipe's cost. Used unless the
   *  job counts each one; line sets are bent, so they always use it. */
  fittings: number;
  /** Ft per worker-hour, fittings and hangers included. */
  ftHr: number;
}

/** Duct or pipe a floor plan doesn't show: up between floors, to the roof. */
export interface Riser {
  id: string;
  kind: HvacChoice;
  /** Duct: its size (null = the usual one). Pipe: its id ('' = usual). */
  size: Size | null;
  pipe: string;
  ft: number;
  qty: number;
}

export type Insul = 'none' | 'wrap' | 'liner';
export const INSULS: readonly (readonly [Insul, string])[] = [
  ['none', 'None'],
  ['wrap', 'Wrapped'],
  ['liner', 'Lined'],
];
export const insulName = (id: Insul): string => INSULS.find(([i]) => i === id)?.[1] ?? id;

/** Fittings on one size of duct. */
export interface DuctFits {
  elbow: number;
  /** A branch taken off for an item. */
  branch: number;
  /** A change of size, or an offset. */
  change: number;
}
export const DUCT_FITS = [['elbow', 'Elbows'], ['branch', 'Branches'], ['change', 'Size changes']] as const;
export const noDuctFits = (): DuctFits => ({ elbow: 0, branch: 0, change: 0 });
/** Pipe whose fittings can be counted. */
export const countable = (p: Pick<PipeType, 'use'>): boolean => p.use !== 'lineset';

export type Condition = 'normal' | 'difficult' | 'hard';
export const CONDITIONS: readonly (readonly [Condition, string])[] = [
  ['normal', 'Normal: new, open ceilings'],
  ['difficult', 'Difficult: high, or finished rooms'],
  ['hard', 'Very difficult: occupied, tight'],
];

export interface HvacJob {
  items: Item[];
  pipes: PipeType[];
  risers: Riser[];
  /** A run's size until it has its own, by kind. */
  usualSize: Record<DuctChoice, Size>;
  /** Insulation for each kind of duct; a run can have its own. */
  insul: Record<MetalChoice, Insul>;
  usualPipe: Record<PipeChoice, string>;
  sizeUnit: SizeUnit;
  /** Fittings by a share, or each one counted (duct and pipe). */
  fittingsBy: FittingsBy;
  /** Elbows, tees and transitions, as a share of the straight duct. */
  fittings: number;
  /** Counting: more or fewer than the plan shows, by ductKey. */
  ductMore: Record<string, DuctFits>;
  /** Gauges heavier than the rates' table says; -1 = house duct. */
  heavier: number;
  /** Duct is bought ready-made, or made in our own shop. */
  make: 'buy' | 'shop';
  insulatePipe: boolean;
  /** Testing and balancing is in this price. */
  balance: boolean;
  condition: Condition;
  crane: number;
  permit: number;
  other: number;
}

const item = (
  id: string, code: string, name: string, group: ItemGroup, price: number, parts: number, hours: number,
  hook: Partial<Pick<Item, 'connect' | 'connIn' | 'connFt' | 'pipe' | 'pipeFt'>> = {},
): Item => ({
  id: `hv-${id}`, code, name, group, price, supplied: false, parts, hours,
  connect: 'none', connIn: 6, connFt: 0, pipe: 'none', pipeFt: 0, ...hook, extra: 0,
});

export function starterItems(): Item[] {
  return [
    item('furn', 'F', 'Gas furnace, to 100,000 BTU', 'equipment', 2200, 300, 12),
    item('ac', 'AC', 'Air conditioner and coil, 2–3 ton', 'equipment', 2800, 200, 8),
    item('hp', 'HP', 'Heat pump, 2–3 ton split', 'equipment', 4500, 300, 14),
    item('ms', 'MS', 'Mini-split, one head', 'equipment', 1800, 200, 6),
    item('rtu', 'RTU', 'Rooftop unit, 5–10 ton', 'equipment', 12000, 500, 24),
    item('ahu', 'AHU', 'Air handler or fan coil', 'equipment', 6000, 400, 28),
    item('vav', 'VAV', 'VAV box', 'equipment', 900, 100, 3),
    item('hrv', 'HRV', 'Heat recovery ventilator', 'equipment', 1500, 200, 6),
    item('uh', 'UH', 'Unit heater, gas', 'equipment', 1300, 250, 8),
    item('rad', 'RAD', 'Baseboard or radiator', 'equipment', 250, 60, 2, { pipe: 'hv-h1', pipeFt: 6 }),
    item('ef', 'EF', 'Bathroom fan', 'equipment', 140, 35, 2, { connect: 'exhaustduct', connIn: 4, connFt: 10 }),
    item('ref', 'REF', 'Roof exhaust fan', 'equipment', 1200, 200, 4),
    item('sd', 'SD', 'Ceiling diffuser, 24 × 24', 'outlet', 75, 20, 0.75, { connect: 'flexduct', connIn: 8, connFt: 6 }),
    item('sr', 'SR', 'Floor or wall register, 4 × 10', 'outlet', 12, 18, 0.75, { connect: 'supplyduct', connIn: 6, connFt: 4 }),
    item('rg', 'RG', 'Return grille', 'outlet', 35, 15, 0.75),
    item('eg', 'EG', 'Exhaust grille', 'outlet', 35, 15, 0.5, { connect: 'flexduct', connIn: 6, connFt: 6 }),
    item('t', 'T', 'Thermostat', 'control', 150, 30, 1),
    item('vd', 'VD', 'Balancing damper', 'control', 35, 5, 0.5),
    item('fd', 'FD', 'Fire damper', 'control', 180, 40, 1.5),
    item('md', 'MD', 'Motorized damper', 'control', 250, 40, 1.5),
  ];
}

const pipe = (id: string, code: string, name: string, use: PipeChoice, price: number, stockFt: number, fittings: number, ftHr: number, each: [number, number, number] = [0, 0, 0]): PipeType => ({
  id: `hv-${id}`, code, name, use, price, stockFt, fittings, ftHr, ...fitPrices(...each),
});

export function starterPipes(): PipeType[] {
  return [
    pipe('l1', 'L-1', 'Line set, ⅜ + ¾ in., insulated', 'lineset', 9, 0, 0.15, 10),
    pipe('l2', 'L-2', 'Line set, ¼ + ⅜ in., insulated', 'lineset', 6, 0, 0.15, 12),
    pipe('h1', 'H-1', '¾ in. PEX, oxygen barrier', 'heatpipe', 1.1, 0, 0.8, 38, [3, 4, 2]),
    pipe('h2', 'H-2', '¾ in. copper, type L', 'heatpipe', 6.5, 12, 0.5, 16, [2.75, 5, 1.75]),
    pipe('h3', 'H-3', '1¼ in. copper, type L', 'heatpipe', 13, 12, 0.5, 11, [8, 14, 5]),
    pipe('h4', 'H-4', '2 in. steel, threaded', 'heatpipe', 11, 21, 0.8, 5, [12, 18, 9]),
    pipe('c1', 'C-1', '¾ in. PVC', 'condensate', 1.2, 10, 0.6, 25, [1, 1.5, 0.6]),
  ];
}

export function starterJob(): HvacJob {
  return {
    items: starterItems(),
    pipes: starterPipes(),
    risers: [],
    usualSize: { supplyduct: [16, 8], returnduct: [20, 8], exhaustduct: [6], flexduct: [8] },
    insul: { supplyduct: 'none', returnduct: 'none', exhaustduct: 'none' },
    usualPipe: { lineset: 'hv-l1', heatpipe: 'hv-h1', condensate: 'hv-c1' },
    sizeUnit: 'in',
    fittingsBy: 'share',
    fittings: 0.3,
    ductMore: {},
    heavier: 0,
    make: 'buy',
    insulatePipe: false,
    balance: false,
    condition: 'normal',
    crane: 0,
    permit: 0,
    other: 0,
  };
}

/** The first free code: X-21, P-8… */
function freeCode(letter: string, existing: readonly { code: string }[]): string {
  const used = new Set(existing.map((x) => x.code));
  let n = existing.length + 1;
  while (used.has(`${letter}-${n}`)) n++;
  return `${letter}-${n}`;
}

export const newItem = (existing: readonly Item[], name = ''): Item => ({ ...item('', freeCode('X', existing), name, 'outlet', 0, 0, 1), id: newId() });
export const newPipe = (existing: readonly PipeType[]): PipeType => ({ ...pipe('', freeCode('P', existing), '', 'heatpipe', 0, 0, 0.5, 20), id: newId() });
export const newRiser = (): Riser => ({ id: newId(), kind: 'supplyduct', size: null, pipe: '', ft: 10, qty: 1 });

const PREFIX = 'pt:v1:hvac:';
/** Per-project storage prefix (templates, backup and delete find it). */
export const HVAC_PREFIX = PREFIX;

export function parseJob(raw: string | null): HvacJob {
  const d = starterJob();
  if (!raw) return d;
  try {
    const v = JSON.parse(raw) as Partial<HvacJob> | null;
    if (!v || typeof v !== 'object') return d;
    const usualSize = { ...d.usualSize, ...(v.usualSize ?? {}) };
    for (const k of Object.keys(d.usualSize) as DuctChoice[]) if (!isSize(usualSize[k])) usualSize[k] = d.usualSize[k];
    return {
      ...d,
      ...v,
      items: Array.isArray(v.items) ? v.items : d.items,
      pipes: Array.isArray(v.pipes) ? v.pipes.map((p) => withFitPrices(p, d.pipes)) : d.pipes,
      risers: Array.isArray(v.risers) ? v.risers : d.risers,
      usualSize,
      insul: { ...d.insul, ...(v.insul ?? {}) },
      usualPipe: { ...d.usualPipe, ...(v.usualPipe ?? {}) },
    };
  } catch {
    return d;
  }
}

export function loadJob(projectId: string): HvacJob {
  try {
    return parseJob(localStorage.getItem(PREFIX + projectId));
  } catch {
    return starterJob();
  }
}

export function saveJob(projectId: string, job: HvacJob): void {
  try {
    localStorage.setItem(PREFIX + projectId, JSON.stringify(job));
  } catch {
    /* storage full: the status bar says so */
  }
}

/** The job with only the fittings the plan shows. */
export const countedOnly = (job: HvacJob): HvacJob => ({ ...job, ductMore: {}, pipes: job.pipes.map((p) => ({ ...p, more: noFits() })) });

/** The job without what was typed for this one building. */
export function withoutTyped(job: HvacJob): HvacJob {
  return { ...countedOnly(job), items: job.items.map((x) => ({ ...x, extra: 0 })), risers: [], crane: 0, permit: 0, other: 0 };
}

export const jobForTemplate = (raw: string): string => JSON.stringify(withoutTyped(parseJob(raw)));

/** Its part of a job template, in words. */
export function describeJob(raw: string): string | null {
  const j = parseJob(raw);
  return j.items.length ? `${j.items.length} HVAC items, with their duct and pipe` : null;
}

// ---------- tags on measurements ----------

type Tags = NonNullable<NonNullable<Measurement['tools']>['hvac']>;
/** null takes a tag off. */
export type TagPatch = { [K in keyof Tags]?: Tags[K] | null };

const RUNS: ReadonlySet<string> = new Set(HVAC_CHOICES.map((c) => c.id));

/** The kind of duct or pipe run a measurement is, or null. */
export function runKindOf(m: Measurement): HvacChoice | null {
  return m.kind === 'length' && m.purpose && RUNS.has(m.purpose) ? (m.purpose as HvacChoice) : null;
}

export const tagsOf = (m: Measurement): Tags => m.tools?.hvac ?? {};

export function withHvac<M extends Measurement>(m: M, patch: TagPatch): M {
  const own = { ...tagsOf(m) } as Record<string, unknown>;
  for (const [k, v] of Object.entries(patch)) {
    if (v === null || v === undefined || v === '' || v === false) delete own[k];
    else own[k] = v;
  }
  const tools = { ...(m.tools ?? {}) };
  if (Object.keys(own).length) tools.hvac = own as Tags;
  else delete tools.hvac;
  return { ...m, tools };
}

/** Link a count to an item; its name follows (see linkedLabel). */
export function asItem(m: CountMeasurement, id: string | null, items: readonly Item[]): CountMeasurement {
  const now = items.find((x) => x.id === id);
  return { ...withHvac(m, { item: id }), label: linkedLabel(m.label, itemOf(m, items)?.name, now?.name) };
}

/** The item a count is linked to; null when it isn't, or it's gone. */
export function itemOf(m: CountMeasurement, items: readonly Item[]): Item | null {
  const id = tagsOf(m).item;
  return id && id !== 'none' ? (items.find((x) => x.id === id) ?? null) : null;
}

/** A run's own size; null when it uses the job's usual one. */
export const ownSize = (m: Measurement): Size | null => {
  const s = tagsOf(m).size;
  return isSize(s) ? s : null;
};
export const ownInsul = (m: Measurement): Insul | null => {
  const i = tagsOf(m).insul;
  return INSULS.some(([id]) => id === i) ? (i as Insul) : null;
};

/** The pipe for a kind of run: the one picked, else the job's usual, else
 *  the first that fits. Null when nothing fits. */
export function pipeFor(kind: PipeChoice, pick: string | undefined, job: Pick<HvacJob, 'pipes' | 'usualPipe'>): PipeType | null {
  const fits = job.pipes.filter((p) => p.use === kind);
  return fits.find((p) => p.id === pick) ?? fits.find((p) => p.id === job.usualPipe[kind]) ?? fits[0] ?? null;
}
