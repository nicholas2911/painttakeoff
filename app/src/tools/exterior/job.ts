/**
 * The project's exterior job: the siding and roofing products on it (S-1,
 * R-1…) and what the drawings and the house say about it — usual pitch,
 * overhang, storeys, what comes off first, vents and boots. Kept per
 * project, like Flooring's finish codes.
 */
import type { Measurement } from '../../measure/measureStore';
import { newId } from '../../measure/measureStore';

export type ProductUse = 'siding' | 'roof';
/** Vinyl = panels with J-channel (vinyl, aluminum); board = lapped boards
 *  with trim (fibre cement, wood); stone = manufactured stone on mortar.
 *  Shingle = bundles; metal = panels with metal trims. */
export type SidingKind = 'vinyl' | 'board' | 'stone';
export type RoofKind = 'shingle' | 'metal';
export type ProductKind = SidingKind | RoofKind;

export interface ExteriorProduct {
  id: string;
  /** The tag on the drawings: S-1, R-1… */
  code: string;
  name: string;
  use: ProductUse;
  kind: ProductKind;
  /** Siding: $ per sq ft. Roofing: $ per square (100 sq ft). */
  price: number;
  /** Sq ft in what it's sold by (box, bundle); 1 = sold by the sq ft. */
  packSF: number;
  /** Siding only: extra for cuts. Roofing waste goes by the roof's shape. */
  waste: number;
  /** Siding only: house wrap goes on first. */
  wrap: boolean;
}

export const SIDING_KINDS: Record<SidingKind, string> = {
  vinyl: 'Panels (vinyl, aluminum)',
  board: 'Boards (fibre cement, wood)',
  stone: 'Manufactured stone',
};
export const ROOF_KINDS: Record<RoofKind, string> = {
  shingle: 'Asphalt shingles',
  metal: 'Metal panels',
};

/** Where ice-and-water membrane goes along the eaves. */
export type IceRule = 'canada' | 'us' | 'none';
export const ICE_RULES: readonly (readonly [IceRule, string])[] = [
  ['canada', 'Canada: 12 in. inside the wall, 3 ft at least'],
  ['us', 'US: 24 in. inside the wall'],
  ['none', 'None at the eaves'],
];

export type JobPart = 'siding' | 'soffit' | 'gutters' | 'roof';
export const JOB_PARTS: readonly (readonly [JobPart, string])[] = [
  ['siding', 'Siding'],
  ['soffit', 'Soffit & fascia'],
  ['gutters', 'Gutters'],
  ['roof', 'Roofing'],
];

/** Roof sizes typed off a measuring service's report, for a job with no roof
 *  plan. Areas and lengths there are already the true ones, on the slope. */
export interface RoofReport {
  roofs: { id: string; name: string; product: string; pitch: number; sf: number }[];
  /** Ft of each kind of edge, for the whole roof. */
  eave: number;
  rake: number;
  ridge: number;
  hip: number;
  valley: number;
}
export const noReport = (): RoofReport => ({ roofs: [], eave: 0, rake: 0, ridge: 0, hip: 0, valley: 0 });
export const newReportRoof = (job: Pick<ExteriorJob, 'pitch' | 'report'>): RoofReport['roofs'][number] => ({
  id: newId(), name: job.report.roofs.length ? `Roof part ${job.report.roofs.length + 1}` : 'Roof', product: '', pitch: job.pitch, sf: 0,
});

export interface ExteriorJob {
  products: ExteriorProduct[];
  /** What this job includes. Paint uses the same siding, soffit and fascia,
   *  so a repaint can leave them out here. */
  parts: Record<JobPart, boolean>;
  /** The usual pitch, inches of rise per 12. */
  pitch: number;
  /** Eave overhang (soffit depth) and wall thickness, inches. */
  overhangIn: number;
  wallIn: number;
  iceRule: IceRule;
  storeys: 1 | 2 | 3;
  /** Old roofing layers to take off. */
  tearOff: 0 | 1 | 2;
  stripSiding: boolean;
  /** Hang a gutter on every eave traced on the roof plan. */
  eaveGutters: boolean;
  ridgeVent: boolean;
  /** Counts typed for this house; null = worked out from the plan. */
  downspouts: number | null;
  outsideCorners: number | null;
  insideCorners: number | null;
  /** Roofing waste for this job (0.1 = 10%); null = by the roof's shape. */
  roofWaste: number | null;
  vents: number;
  boots: number;
  stepFlashFt: number;
  report: RoofReport;
}

export function starterProducts(): ExteriorProduct[] {
  return [
    { id: 'ex-s1', code: 'S-1', name: 'Vinyl siding, double 4 in.', use: 'siding', kind: 'vinyl', price: 1.9, packSF: 200, waste: 0.1, wrap: true },
    { id: 'ex-s2', code: 'S-2', name: 'Fibre cement lap siding', use: 'siding', kind: 'board', price: 4.25, packSF: 100, waste: 0.1, wrap: true },
    { id: 'ex-s3', code: 'ST-1', name: 'Manufactured stone', use: 'siding', kind: 'stone', price: 9.5, packSF: 10, waste: 0.1, wrap: true },
    { id: 'ex-r1', code: 'R-1', name: 'Architectural shingles', use: 'roof', kind: 'shingle', price: 125, packSF: 100 / 3, waste: 0, wrap: false },
    { id: 'ex-r2', code: 'R-2', name: 'Metal roofing panels', use: 'roof', kind: 'metal', price: 450, packSF: 1, waste: 0, wrap: false },
  ];
}

/** What belongs to one house only: a job template starts these again. */
const HOUSE_ONLY = {
  downspouts: null,
  outsideCorners: null,
  insideCorners: null,
  roofWaste: null,
  vents: 0,
  boots: 0,
  stepFlashFt: 0,
} as const satisfies Partial<ExteriorJob>;

/** The job without the roof typed off a report: what's traced only. */
export const withoutReport = (job: ExteriorJob): ExteriorJob => (job.report.roofs.length ? { ...job, report: noReport() } : job);

export function starterJob(): ExteriorJob {
  return {
    products: starterProducts(),
    parts: { siding: true, soffit: true, gutters: true, roof: true },
    pitch: 6,
    overhangIn: 12,
    wallIn: 6,
    iceRule: 'canada',
    storeys: 1,
    tearOff: 0,
    stripSiding: false,
    eaveGutters: false,
    ridgeVent: false,
    ...HOUSE_ONLY,
    report: noReport(),
  };
}

export function newProduct(existing: readonly ExteriorProduct[], use: ProductUse): ExteriorProduct {
  const n = existing.filter((p) => p.use === use).length + 1;
  const base = { id: newId(), name: '', use, price: 0 };
  return use === 'siding'
    ? { ...base, code: `SD-${n}`, kind: 'vinyl', packSF: 100, waste: 0.1, wrap: true }
    : { ...base, code: `RF-${n}`, kind: 'shingle', packSF: 100 / 3, waste: 0, wrap: false };
}

const PREFIX = 'pt:v1:exterior:';
/** Per-project storage prefix (templates, backup and delete find it). */
export const EXTERIOR_PREFIX = PREFIX;

export function parseJob(raw: string | null): ExteriorJob {
  const d = starterJob();
  if (!raw) return d;
  try {
    const v = JSON.parse(raw) as Partial<ExteriorJob> | null;
    if (!v || typeof v !== 'object') return d;
    return {
      ...d,
      ...v,
      products: Array.isArray(v.products) ? v.products : d.products,
      parts: { ...d.parts, ...v.parts },
      report: { ...d.report, ...v.report, roofs: Array.isArray(v.report?.roofs) ? v.report.roofs : [] },
    };
  } catch {
    return d;
  }
}

export function loadJob(projectId: string): ExteriorJob {
  try {
    return parseJob(localStorage.getItem(PREFIX + projectId));
  } catch {
    return starterJob();
  }
}

export function saveJob(projectId: string, job: ExteriorJob): void {
  try {
    localStorage.setItem(PREFIX + projectId, JSON.stringify(job));
  } catch {
    /* storage full: the status bar says so */
  }
}

export const jobForTemplate = (raw: string): string => JSON.stringify({ ...parseJob(raw), ...HOUSE_ONLY, report: noReport() });

/** Its part of a job template, in words. */
export function describeJob(raw: string): string | null {
  const list = parseJob(raw).products.map((p) => p.code).filter(Boolean);
  return list.length ? `siding and roofing ${list.join(', ')}` : null;
}

// ---------- tags on measurements ----------

/** Which products a measurement takes, or null when it takes none. */
export function productUseOf(m: Measurement): ProductUse | null {
  if (m.kind === 'length') return m.purpose === 'siding' ? 'siding' : null;
  if (m.kind === 'ceiling') return m.purpose === 'sidingarea' ? 'siding' : m.purpose === 'roof' ? 'roof' : null;
  return null;
}

/** Slopes and sloped edges, whose size depends on a pitch. */
export function takesPitch(m: Measurement): boolean {
  return m.kind === 'ceiling' ? m.purpose === 'roof' : m.kind === 'length' && ['rake', 'hip', 'valley'].includes(m.purpose ?? '');
}

export const productIdOf = (m: Measurement) => m.tools?.exterior?.product;
export const pitchTagOf = (m: Measurement) => m.tools?.exterior?.pitch;

export function withExterior(m: Measurement, patch: { product?: string | null; pitch?: number | null }): Measurement {
  const own = { ...(m.tools?.exterior ?? {}) };
  if (patch.product !== undefined) {
    if (patch.product) own.product = patch.product;
    else delete own.product;
  }
  if (patch.pitch !== undefined) {
    if (patch.pitch !== null) own.pitch = patch.pitch;
    else delete own.pitch;
  }
  const tools = { ...(m.tools ?? {}) };
  if (Object.keys(own).length) tools.exterior = own;
  else delete tools.exterior;
  return { ...m, tools } as Measurement;
}

export function productsFor(m: Measurement, products: readonly ExteriorProduct[]): ExteriorProduct[] {
  const use = productUseOf(m);
  return use ? products.filter((p) => p.use === use) : [];
}

/** What a measurement is priced as: its own product, else the first that
 *  fits. Null when it's left out ('none') or nothing fits. */
export function productFor(m: Measurement, products: readonly ExteriorProduct[]): ExteriorProduct | null {
  const id = productIdOf(m);
  if (id === 'none') return null;
  const fits = productsFor(m, products);
  return fits.find((p) => p.id === id) ?? fits[0] ?? null;
}
