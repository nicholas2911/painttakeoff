/**
 * The project's electrical job: the devices on it (what each symbol means,
 * with its box, hours and mounting height), the wire and conduit, the
 * breakers, and what the plan can't say. Kept per project, like Exterior's
 * products.
 */
import type { CountMeasurement, Measurement } from '../../measure/measureStore';
import { newId } from '../../measure/measureStore';
import type { ThemeColor } from '../types';

export type SystemId = 'power' | 'lighting' | 'safety' | 'low' | 'gear';
/** In the order the estimate lists them. */
export const SYSTEMS: readonly (readonly [SystemId, string])[] = [
  ['power', 'Power'],
  ['lighting', 'Lighting'],
  ['safety', 'Alarms & exits'],
  ['low', 'Data & low voltage'],
  ['gear', 'Panels'],
];
export const systemName = (id: SystemId): string => SYSTEMS.find(([s]) => s === id)?.[1] ?? id;

/** Marker colours on the plan, by system. */
export const SYSTEM_COLORS: Record<SystemId, ThemeColor> = {
  power: { light: '#c2410c', dark: '#fb923c' },
  lighting: { light: '#a16207', dark: '#facc15' },
  safety: { light: '#be123c', dark: '#fb7185' },
  low: { light: '#0369a1', dark: '#38bdf8' },
  gear: { light: '#7e22ce', dark: '#c084fc' },
};

export type BoxKind = 'none' | 'device' | 'double' | 'ceiling' | 'ring';
export const BOXES: readonly (readonly [BoxKind, string])[] = [
  ['device', 'Single box'],
  ['double', 'Double box'],
  ['ceiling', 'Ceiling box'],
  ['ring', 'Low-voltage ring'],
  ['none', 'No box'],
];

export interface Device {
  id: string;
  /** Its letters on the drawings or a short tag of your own: R, GFI, S3… */
  code: string;
  name: string;
  system: SystemId;
  /** $ each, plate included. */
  price: number;
  /** Someone else buys it: only the box, parts and labour are priced. */
  supplied: boolean;
  box: BoxKind;
  /** Hours to rough in and finish one, box included, wiring runs not. */
  hours: number;
  /** Height off the floor, inches; null = on the ceiling. */
  mountIn: number | null;
  /** How many cables drop to it: 2 = in and on to the next, 1 = the end of
   *  its run, 0 = none added. */
  drops: 0 | 1 | 2;
  /** The wire its drops use; '' = the first that fits. */
  wire: string;
  /** Ones that aren't symbols on the plan, typed for this job. */
  extra: number;
}

/** Branch = circuits and home runs. */
export type WireUse = 'branch' | 'feeder' | 'low';
export const WIRE_USES: readonly (readonly [WireUse, string])[] = [
  ['branch', 'Circuits'],
  ['feeder', 'Feeders'],
  ['low', 'Low voltage'],
];

export interface WireType {
  id: string;
  code: string;
  name: string;
  use: WireUse;
  /** Cable is one thing by the foot; pipe is conduit plus loose wires. */
  kind: 'cable' | 'pipe';
  /** $ per ft of cable, or of empty pipe. */
  price: number;
  /** Pipe: wires in it for one circuit, the ground included, and $ per ft
   *  of each. */
  wires: number;
  wirePrice: number;
  /** Ft installed per worker-hour (pipe: empty). */
  ftHr: number;
  /** Ft per device, drops and home run included, instead of the lengths
   *  traced; null = as traced. */
  avgFt: number | null;
  /** Breaker its home runs and feeders land on; '' = none. */
  breaker: string;
}

export interface Breaker {
  id: string;
  name: string;
  price: number;
  /** Spaces it takes in the panel. */
  poles: 1 | 2 | 3;
  extra: number;
}

export type Condition = 'normal' | 'difficult' | 'hard';
export const CONDITIONS: readonly (readonly [Condition, string])[] = [
  ['normal', 'Normal: new, open walls'],
  ['difficult', 'Difficult: finished walls'],
  ['hard', 'Very difficult: occupied, high'],
];

export interface ElectricalJob {
  devices: Device[];
  wires: WireType[];
  breakers: Breaker[];
  condition: Condition;
  /** Wiring runs this far above the ceiling, ft. */
  aboveFt: number;
  /** Where cables enter the panel, ft off the floor. */
  panelFt: number;
  /** Permit and inspection, and anything else for this job, $. */
  permit: number;
  other: number;
}

const dev = (
  id: string, code: string, name: string, system: SystemId, price: number, box: BoxKind, hours: number,
  mountIn: number | null, drops: 0 | 1 | 2 = 2, wire = '',
): Device => ({ id: `el-${id}`, code, name, system, price, supplied: false, box, hours, mountIn, drops, wire: wire && `el-${wire}`, extra: 0 });

export function starterDevices(): Device[] {
  return [
    dev('r', 'R', 'Duplex receptacle', 'power', 3, 'device', 0.45, 16),
    dev('gfi', 'GFI', 'GFCI receptacle', 'power', 28, 'device', 0.55, 42),
    dev('rng', 'RNG', 'Range receptacle', 'power', 18, 'double', 0.8, 6, 1, 'w4'),
    dev('dry', 'DRY', 'Dryer receptacle', 'power', 15, 'double', 0.75, 36, 1, 'w3'),
    dev('fan', 'FAN', 'Bathroom fan', 'power', 120, 'none', 1.5, null, 1),
    dev('s', 'S', 'Switch', 'lighting', 3, 'device', 0.45, 48),
    dev('s3', 'S3', '3-way switch', 'lighting', 6, 'device', 0.6, 48),
    dev('dim', 'DIM', 'Dimmer', 'lighting', 35, 'device', 0.55, 48),
    dev('l', 'L', 'Ceiling light', 'lighting', 45, 'ceiling', 0.75, null),
    dev('pot', 'POT', 'Recessed LED light', 'lighting', 22, 'none', 0.5, null),
    dev('trf', 'T', 'LED troffer, 2 × 4', 'lighting', 95, 'none', 0.8, null),
    dev('sm', 'SM', 'Smoke and CO alarm', 'safety', 55, 'ceiling', 0.5, null),
    dev('ex', 'EX', 'Exit sign with lights', 'safety', 90, 'ceiling', 0.9, null),
    dev('d', 'D', 'Data outlet', 'low', 9, 'ring', 0.4, 16, 1),
    dev('pnl', 'PNL', 'Panel, 200 A', 'gear', 420, 'none', 7, 60, 0),
  ];
}

const W = { wires: 3, wirePrice: 0.3, avgFt: null } as const;

export function starterWires(): WireType[] {
  return [
    { ...W, id: 'el-w1', code: 'W-1', name: '14/2 NMD90', use: 'branch', kind: 'cable', price: 0.75, ftHr: 90, breaker: 'el-b15' },
    { ...W, id: 'el-w2', code: 'W-2', name: '12/2 NMD90', use: 'branch', kind: 'cable', price: 1.15, ftHr: 80, breaker: 'el-b20' },
    { ...W, id: 'el-w3', code: 'W-3', name: '10/3 NMD90', use: 'branch', kind: 'cable', price: 2.75, ftHr: 55, breaker: 'el-b30' },
    { ...W, id: 'el-w4', code: 'W-4', name: '8/3 NMD90', use: 'branch', kind: 'cable', price: 4.5, ftHr: 45, breaker: 'el-b40' },
    { ...W, id: 'el-w5', code: 'W-5', name: '12/2 AC90 (BX)', use: 'branch', kind: 'cable', price: 1.9, ftHr: 60, breaker: 'el-b20' },
    { ...W, id: 'el-w6', code: 'W-6', name: '½ in. EMT, #12 wires', use: 'branch', kind: 'pipe', price: 0.95, ftHr: 22, breaker: 'el-b20' },
    { ...W, id: 'el-f1', code: 'F-1', name: '100 A feeder cable, copper', use: 'feeder', kind: 'cable', price: 14, ftHr: 20, breaker: 'el-b100' },
    { ...W, id: 'el-l1', code: 'L-1', name: 'Cat 6 cable', use: 'low', kind: 'cable', price: 0.3, ftHr: 130, breaker: '' },
  ];
}

export function starterBreakers(): Breaker[] {
  return [
    { id: 'el-b15', name: '15 A', price: 14, poles: 1, extra: 0 },
    { id: 'el-b20', name: '20 A', price: 16, poles: 1, extra: 0 },
    { id: 'el-baf', name: '15 A AFCI', price: 75, poles: 1, extra: 0 },
    { id: 'el-b30', name: '30 A 2-pole', price: 30, poles: 2, extra: 0 },
    { id: 'el-b40', name: '40 A 2-pole', price: 32, poles: 2, extra: 0 },
    { id: 'el-b100', name: '100 A 2-pole', price: 95, poles: 2, extra: 0 },
  ];
}

export function starterJob(): ElectricalJob {
  return {
    devices: starterDevices(),
    wires: starterWires(),
    breakers: starterBreakers(),
    condition: 'normal',
    aboveFt: 1,
    panelFt: 5,
    permit: 0,
    other: 0,
  };
}

export function newDevice(existing: readonly Device[], name = ''): Device {
  const used = new Set(existing.map((d) => d.code));
  let n = existing.length + 1;
  while (used.has(`E-${n}`)) n++;
  return { ...dev('', `E-${n}`, name, 'power', 0, 'device', 0.5, 16), id: newId() };
}

export function newWire(existing: readonly WireType[]): WireType {
  const used = new Set(existing.map((w) => w.code));
  let n = existing.length + 1;
  while (used.has(`W-${n}`)) n++;
  return { ...W, id: newId(), code: `W-${n}`, name: '', use: 'branch', kind: 'cable', price: 0, ftHr: 80, breaker: '' };
}

export const newBreaker = (): Breaker => ({ id: newId(), name: '', price: 0, poles: 1, extra: 0 });

const PREFIX = 'pt:v1:electrical:';
/** Per-project storage prefix (templates, backup and delete find it). */
export const ELECTRICAL_PREFIX = PREFIX;

export function parseJob(raw: string | null): ElectricalJob {
  const d = starterJob();
  if (!raw) return d;
  try {
    const v = JSON.parse(raw) as Partial<ElectricalJob> | null;
    if (!v || typeof v !== 'object') return d;
    return {
      ...d,
      ...v,
      devices: Array.isArray(v.devices) ? v.devices : d.devices,
      wires: Array.isArray(v.wires) ? v.wires : d.wires,
      breakers: Array.isArray(v.breakers) ? v.breakers : d.breakers,
    };
  } catch {
    return d;
  }
}

export function loadJob(projectId: string): ElectricalJob {
  try {
    return parseJob(localStorage.getItem(PREFIX + projectId));
  } catch {
    return starterJob();
  }
}

export function saveJob(projectId: string, job: ElectricalJob): void {
  try {
    localStorage.setItem(PREFIX + projectId, JSON.stringify(job));
  } catch {
    /* storage full: the status bar says so */
  }
}

/** The job without what was typed for this one building. */
export function withoutTyped(job: ElectricalJob): ElectricalJob {
  return {
    ...job,
    devices: job.devices.map((d) => ({ ...d, extra: 0 })),
    breakers: job.breakers.map((b) => ({ ...b, extra: 0 })),
    permit: 0,
    other: 0,
  };
}

export const jobForTemplate = (raw: string): string => JSON.stringify(withoutTyped(parseJob(raw)));

/** Its part of a job template, in words. */
export function describeJob(raw: string): string | null {
  const j = parseJob(raw);
  return j.devices.length ? `${j.devices.length} electrical devices and their wiring` : null;
}

// ---------- tags on measurements ----------

type Tags = NonNullable<NonNullable<Measurement['tools']>['electrical']>;
/** null takes a tag off. */
export type TagPatch = { [K in keyof Tags]?: Tags[K] | null };

const RUN_USE: Record<string, WireUse> = { circuit: 'branch', homerun: 'branch', feeder: 'feeder', lowvolt: 'low' };

/** The kind of wire a run takes, or null when it isn't wiring. */
export function wireUseOf(m: Measurement): WireUse | null {
  return m.kind === 'length' ? (RUN_USE[m.purpose ?? ''] ?? null) : null;
}

/** Runs that end at a breaker. */
export const landsOnBreaker = (m: Measurement): boolean => m.kind === 'length' && (m.purpose === 'homerun' || m.purpose === 'feeder');

export const tagsOf = (m: Measurement): Tags => m.tools?.electrical ?? {};

export function withElectrical<M extends Measurement>(m: M, patch: TagPatch): M {
  const own = { ...tagsOf(m) } as Record<string, unknown>;
  for (const [k, v] of Object.entries(patch)) {
    if (v === null || v === undefined || v === '') delete own[k];
    else own[k] = v;
  }
  const tools = { ...(m.tools ?? {}) };
  if (Object.keys(own).length) tools.electrical = own as Tags;
  else delete tools.electrical;
  return { ...m, tools };
}

/** Tag a count as a device. A count still called "Count 3" takes the
 *  device's name; one that had the old device's name follows along. */
export function asDevice(m: CountMeasurement, id: string | null, devices: readonly Device[]): CountMeasurement {
  const was = deviceOf(m, devices);
  const now = devices.find((d) => d.id === id);
  const auto = /^Count \d+$/.test(m.label) || (was !== null && m.label === was.name);
  return { ...withElectrical(m, { device: id }), label: auto && now?.name ? now.name : m.label };
}

/** The device a count is tagged as; null when untagged, left out or gone. */
export function deviceOf(m: CountMeasurement, devices: readonly Device[]): Device | null {
  const id = tagsOf(m).device;
  return id && id !== 'none' ? (devices.find((d) => d.id === id) ?? null) : null;
}

/** What a run is wired with: its own wire, else the first that fits. Null
 *  when it's left out ('none') or nothing fits. */
export function wireOf(m: Measurement, wires: readonly WireType[]): WireType | null {
  const use = wireUseOf(m);
  const id = tagsOf(m).wire;
  if (!use || id === 'none') return null;
  const fits = wires.filter((w) => w.use === use);
  return fits.find((w) => w.id === id) ?? fits[0] ?? null;
}

/** The wire a device's drops use. Never feeder. */
export function dropWireOf(d: Device, wires: readonly WireType[]): WireType | null {
  return wires.find((w) => w.id === d.wire && w.use !== 'feeder') ?? wires.find((w) => w.use === (d.system === 'low' ? 'low' : 'branch')) ?? null;
}

/** The breaker a home run or feeder lands on: its own, else its wire's. */
export function breakerOf(m: Measurement, wire: WireType, breakers: readonly Breaker[]): Breaker | null {
  if (!landsOnBreaker(m)) return null;
  const id = tagsOf(m).breaker;
  if (id === 'none') return null;
  return breakers.find((b) => b.id === id) ?? breakers.find((b) => b.id === wire.breaker) ?? null;
}

/** Circuits sharing a home run line, 1 unless said. */
export const circuitsOf = (m: Measurement): number => (m.kind === 'length' && m.purpose === 'homerun' ? Math.max(1, Math.round(tagsOf(m).circuits ?? 1)) : 1);
