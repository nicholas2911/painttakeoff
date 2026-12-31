import type { PagePoint } from '../types';
import type { ToolData } from '../tools/types';
import { migrateMeasurements } from '../tools/migrate';

/**
 * Finished measurements, stored per page. Same persistence pattern as the
 * scale store: localStorage keyed by document fingerprint + page number.
 * All values in meters / square meters (page-space points for geometry).
 */

/** What a run is priced as: a measure choice drawn as a run (see each
 *  tool's choices). Absent = wall. */
export type RunPurpose =
  | 'wall' | 'trim' | 'siding' | 'fascia' | 'soffit' | 'tilewall' | 'demowall' | 'cabinets'
  | 'gutter' | 'eave' | 'rake' | 'ridge' | 'hip' | 'valley'
  | 'circuit' | 'homerun' | 'feeder' | 'lowvolt'
  | 'coldwater' | 'hotwater' | 'drain' | 'vent' | 'underslab' | 'gaspipe'
  | 'footing' | 'concwall' | 'masonwall'
  | 'supplyduct' | 'returnduct' | 'exhaustduct' | 'flexduct' | 'lineset' | 'heatpipe' | 'condensate';
/** What a closed shape is priced as. Absent = ceiling. */
export type ShapePurpose = 'ceiling' | 'deck' | 'floor' | 'strip' | 'sidingarea' | 'roof' | 'slab' | 'masonface';

export interface LengthMeasurement {
  id: string;
  /** The unit (apartment) it's in, picked by hand: an id, or 'none'.
   *  Absent = by the boxes drawn around units (see areas.ts). */
  unit?: string;
  kind: 'length';
  /** 'wall' (length × height = wall area) or 'trim' (length only, per LF);
   *  outside: 'siding' (length × height), 'fascia' / 'soffit' (per LF).
   *  Absent in pre-0.4 data → 'wall'. */
  purpose?: RunPurpose;
  label: string;
  /** Chain of clicked points in page space (2+ points). */
  points: PagePoint[];
  totalMeters: number;
  /** Ceiling height for this wall run (m). Absent in pre-0.3 data — the
   *  panel's default height is used then. */
  wallHeightM?: number;
  /** 2 = an interior partition painted on both sides: its wall area counts
   *  twice. Absent = one side. */
  sides?: 2;
  /** Before v0.9.1 (Tool Box phase 1) the paint code lived here; it now
   *  lives in tools.paint.code. Only read when an old project is loaded. */
  paintCode?: string;
  tools?: ToolData;
  createdAt: number;
}

/** Faces painted on a wall run: 2 for "both sides", else 1. */
export function wallSides(m: { sides?: number }): 1 | 2 {
  return m.sides === 2 ? 2 : 1;
}

/** What an opening takes off the walls: both faces of a wall counted on
 *  both sides, none of a room whose walls aren't counted, else its own
 *  size. */
export function openingFacesM2(o: OpeningMeasurement, items: readonly Measurement[]): number {
  const on = o.assignedTo ? items.find((m) => m.id === o.assignedTo) : undefined;
  if (on?.kind === 'area' && on.wallsOff) return 0;
  return o.sfM2 * (on?.kind === 'length' && (on.purpose ?? 'wall') === 'wall' ? wallSides(on) : 1);
}

export interface CeilingMeasurement {
  id: string;
  /** The unit (apartment) it's in, picked by hand: an id, or 'none'.
   *  Absent = by the boxes drawn around units (see areas.ts). */
  unit?: string;
  kind: 'ceiling';
  label: string;
  /** Closed polygon in page space (3+ points). */
  points: PagePoint[];
  areaM2: number;
  perimeterM: number;
  /** 'deck' = an outside deck or porch floor (stain, per SF) instead of a
   *  ceiling. Absent → ceiling. */
  purpose?: Exclude<ShapePurpose, 'ceiling'>;
  /** Before v0.9.1 (Tool Box phase 1) the paint code lived here; it now
   *  lives in tools.paint.code. Only read when an old project is loaded. */
  paintCode?: string;
  tools?: ToolData;
  createdAt: number;
}

export type OpeningType = 'door' | 'window' | 'slider';

export interface OpeningMeasurement {
  id: string;
  /** The unit (apartment) it's in, picked by hand: an id, or 'none'.
   *  Absent = by the boxes drawn around units (see areas.ts). */
  unit?: string;
  kind: 'opening';
  label: string; // D1, W2, S1…
  openType: OpeningType;
  point: PagePoint;
  /** Deducted area in m² (defaults: door 21 / window 15 / slider 40 sq ft). */
  sfM2: number;
  /** Measurement id this opening deducts from, or null = whole page. */
  assignedTo: string | null;
  tools?: ToolData;
  createdAt: number;
}

/** What a symbol count is priced as. 'none' = a tally only. */
export type CountAs = 'door' | 'window' | 'none';

/** Symbol count: one example boxed, every copy on the page found (and
 *  hand-corrected). Each point is one symbol's centre in page space. */
export interface CountMeasurement {
  id: string;
  /** The unit (apartment) it's in, picked by hand: an id, or 'none'.
   *  Absent = by the boxes drawn around units (see areas.ts). */
  unit?: string;
  kind: 'count';
  label: string;
  points: PagePoint[];
  countAs: CountAs;
  /** Found by looking for another sheet's symbol: that count's id. */
  foundFrom?: string;
  tools?: ToolData;
  createdAt: number;
}

export interface AreaCutout {
  areaM2: number;
  /** 'flood' (clicked an enclosed obstacle) or 'poly' (hand-drawn). */
  kind?: 'flood' | 'poly';
}

export interface AreaMeasurement {
  id: string;
  /** The unit (apartment) it's in, picked by hand: an id, or 'none'.
   *  Absent = by the boxes drawn around units (see areas.ts). */
  unit?: string;
  kind: 'area';
  label: string;
  floorAreaM2: number;
  perimeterM: number;
  wallHeightM: number;
  wallAreaM2: number;
  /** Its walls are drawn on their own (Wall), so the room's aren't counted
   *  as well: floor and perimeter only. */
  wallsOff?: true;
  cutouts: AreaCutout[];
  /** Nobody has checked it yet (roomToCheck): the plan prints another size
   *  for it (planM2), or none. Until the user says it's right. */
  check?: { planM2?: number };
  /** Tinted overlay of the filled region, and its page-space bounds. */
  maskDataUrl?: string;
  maskRect?: { qx: number; qy: number; qw: number; qh: number };
  /** Red overlay for the cut-out regions (same bounds as maskRect). */
  cutoutsDataUrl?: string;
  /** Before v0.9.1 (Tool Box phase 1) the paint code lived here; it now
   *  lives in tools.paint.code. Only read when an old project is loaded. */
  paintCode?: string;
  tools?: ToolData;
  createdAt: number;
}

export type Measurement =
  | LengthMeasurement
  | AreaMeasurement
  | CeilingMeasurement
  | OpeningMeasurement
  | CountMeasurement;

export type MeasurementMap = Record<number, Measurement[]>;

const PREFIX = 'pt:v1:measure:';
const SCRATCH_PREFIX = 'pt:v1:scratch:';
const SCRATCH_OPACITY_KEY = 'pt:v1:scratch-opacity';
const PANEL_KEY = 'pt:v1:panel-open';
const DEFAULT_HEIGHT_KEY = 'pt:v1:default-height-m';
const OPENING_SIZES_KEY = 'pt:v1:opening-sizes';
const PAGE_SETTINGS_PREFIX = 'pt:v1:pagesettings:';
/** Fallback default ceiling height: 8 ft. */
export const FALLBACK_WALL_HEIGHT_M = 8 * 0.3048;

const SQFT_TO_M2 = 0.09290304;

export interface OpeningSizes {
  door: number;
  window: number;
  slider: number;
}

export const DEFAULT_OPENING_SIZES: OpeningSizes = {
  door: 21 * SQFT_TO_M2,
  window: 15 * SQFT_TO_M2,
  slider: 40 * SQFT_TO_M2,
};

export function loadOpeningSizes(): OpeningSizes {
  try {
    const raw = localStorage.getItem(OPENING_SIZES_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<OpeningSizes>;
      return {
        door: parsed.door ?? DEFAULT_OPENING_SIZES.door,
        window: parsed.window ?? DEFAULT_OPENING_SIZES.window,
        slider: parsed.slider ?? DEFAULT_OPENING_SIZES.slider,
      };
    }
  } catch {
    /* fall through */
  }
  return { ...DEFAULT_OPENING_SIZES };
}

export function saveOpeningSizes(sizes: OpeningSizes): void {
  try {
    localStorage.setItem(OPENING_SIZES_KEY, JSON.stringify(sizes));
  } catch {
    /* non-fatal */
  }
}

/** Per-page settings (deductions toggle). Default: deduct ON. */
export function loadDeductOpenings(fingerprint: string, page: number): boolean {
  try {
    const raw = localStorage.getItem(`${PAGE_SETTINGS_PREFIX}${fingerprint}:${page}`);
    if (raw) return (JSON.parse(raw) as { deduct?: boolean }).deduct !== false;
  } catch {
    /* default on */
  }
  return true;
}

export function saveDeductOpenings(
  fingerprint: string,
  page: number,
  deduct: boolean,
): void {
  try {
    localStorage.setItem(
      `${PAGE_SETTINGS_PREFIX}${fingerprint}:${page}`,
      JSON.stringify({ deduct }),
    );
  } catch {
    /* non-fatal */
  }
}

export function loadDefaultWallHeight(): number {
  try {
    const v = parseFloat(localStorage.getItem(DEFAULT_HEIGHT_KEY) ?? '');
    return Number.isFinite(v) && v > 0 ? v : FALLBACK_WALL_HEIGHT_M;
  } catch {
    return FALLBACK_WALL_HEIGHT_M;
  }
}

export function saveDefaultWallHeight(meters: number): void {
  try {
    localStorage.setItem(DEFAULT_HEIGHT_KEY, String(meters));
  } catch {
    /* non-fatal */
  }
}

function storageKey(fingerprint: string, page: number): string {
  return `${PREFIX}${fingerprint}:${page}`;
}

export function newId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

const isPoint = (p: unknown): boolean => Number.isFinite((p as PagePoint | null)?.x) && Number.isFinite((p as PagePoint | null)?.y);

/** Can it be drawn and totalled? One that can't would take the whole app down
 *  with it. Kinds this version doesn't know are left alone. */
function isSound(m: Measurement | null): boolean {
  if (!m || typeof m !== 'object' || typeof m.id !== 'string') return false;
  if (m.kind === 'opening') return isPoint(m.point);
  if (m.kind === 'length' || m.kind === 'ceiling' || m.kind === 'count') return Array.isArray(m.points) && m.points.every(isPoint);
  if (m.kind === 'area') return Array.isArray(m.cutouts);
  return true;
}

const DAMAGED_PREFIX = 'pt:v1:damaged:';

/** Every page's measurements. A damaged page doesn't take the others with it;
 *  what was saved of it is put aside, not lost. */
function loadPages(rows: string, fingerprint: string): MeasurementMap {
  const map: MeasurementMap = {};
  const prefix = `${rows}${fingerprint}:`;
  let keys: string[] = [];
  try {
    keys = Object.keys(localStorage).filter((k) => k.startsWith(prefix));
  } catch {
    // Unavailable storage — start empty.
  }
  for (const key of keys) {
    const page = parseInt(key.slice(prefix.length), 10);
    const raw = localStorage.getItem(key);
    if (Number.isNaN(page) || !raw) continue;
    let whole = false;
    try {
      const parsed = JSON.parse(raw) as Measurement[];
      if (Array.isArray(parsed)) {
        const sound = parsed.filter(isSound);
        map[page] = migrateMeasurements(sound);
        whole = sound.length === parsed.length;
      }
    } catch {
      /* put aside below */
    }
    if (whole) continue;
    try {
      localStorage.setItem(`${DAMAGED_PREFIX}${fingerprint}:${page}:${rows === PREFIX ? 'measure' : 'scratch'}`, raw);
    } catch {
      /* storage full */
    }
  }
  return map;
}

export function loadMeasurements(fingerprint: string): MeasurementMap {
  return loadPages(PREFIX, fingerprint);
}

export function saveMeasurements(
  fingerprint: string,
  page: number,
  items: Measurement[],
): void {
  try {
    localStorage.setItem(storageKey(fingerprint, page), JSON.stringify(items));
  } catch {
    // Storage full/blocked: measurements still live in memory this session.
  }
}

// ---------- scratch overlay ----------
// A second, independent measurement set per page — a "duplicate page"
// layered on top of the real one. Drawing here never touches the real
// measurements and is never counted toward totals/quote/Excel; it's purely
// for tracing something on the plan you don't want added to the page.

function scratchStorageKey(fingerprint: string, page: number): string {
  return `${SCRATCH_PREFIX}${fingerprint}:${page}`;
}

export function loadScratchMeasurements(fingerprint: string): MeasurementMap {
  return loadPages(SCRATCH_PREFIX, fingerprint);
}

export function saveScratchMeasurements(
  fingerprint: string,
  page: number,
  items: Measurement[],
): void {
  try {
    localStorage.setItem(scratchStorageKey(fingerprint, page), JSON.stringify(items));
  } catch {
    // Storage full/blocked: scratch items still live in memory this session.
  }
}

export function loadScratchOpacity(): number {
  try {
    const v = parseFloat(localStorage.getItem(SCRATCH_OPACITY_KEY) ?? '');
    return Number.isFinite(v) && v >= 0.05 && v <= 1 ? v : 0.4;
  } catch {
    return 0.4;
  }
}

export function saveScratchOpacity(v: number): void {
  try {
    localStorage.setItem(SCRATCH_OPACITY_KEY, String(v));
  } catch {
    /* non-fatal */
  }
}

export function loadPanelOpen(): boolean {
  try {
    return localStorage.getItem(PANEL_KEY) === '1';
  } catch {
    return false;
  }
}

export function savePanelOpen(open: boolean): void {
  try {
    localStorage.setItem(PANEL_KEY, open ? '1' : '0');
  } catch {
    /* non-fatal */
  }
}
