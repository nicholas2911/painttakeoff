/**
 * Per-page scale state, persisted to localStorage keyed by document
 * fingerprint + page number, so re-opening the same file restores
 * calibration. All math is in PDF-points-per-meter (see presets.ts).
 */

/** A drawing on the sheet at its own scale (a detail beside the plan):
 *  measurements that start inside the box use this scale. Page space. */
export interface ScaleArea {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  pointsPerMeter: number;
  /** The scale as the user picked it, e.g. "1:8" or a note it came from. */
  label: string;
}

export interface PageScale {
  /** PDF points (1/72") per real-world meter. */
  pointsPerMeter: number;
  verified: boolean;
  method: 'calibrated' | 'preset' | 'auto';
  axisCheckPassed: boolean;
  timestamp: number;
  /** Confirmed by this many dimensions written on the plan. */
  confirmedByDims?: number;
  /** The user chose to keep this scale although the plan's dimensions
   *  pointed elsewhere. */
  dimsIgnored?: boolean;
  /** Drawings on this sheet at other scales. */
  areas?: ScaleArea[];
  /** Copied from this page (a sheet of the same size). */
  copiedFrom?: number;
}

/** The smallest drawing box holding p, if any. */
export function areaAt(scale: PageScale | null | undefined, p: { x: number; y: number }): ScaleArea | null {
  let best: ScaleArea | null = null;
  for (const a of scale?.areas ?? [])
    if (p.x >= a.x && p.x <= a.x + a.w && p.y >= a.y && p.y <= a.y + a.h && (!best || a.w * a.h < best.w * best.h)) best = a;
  return best;
}

/** Points per metre at p: its drawing box's scale, else the page's. */
export function pointsPerMeterAt(scale: PageScale, p: { x: number; y: number }): number {
  return areaAt(scale, p)?.pointsPerMeter ?? scale.pointsPerMeter;
}

export type ScaleMap = Record<number, PageScale>;

const PREFIX = 'pt:v1:scale:';
const UNITS_KEY = 'pt:v1:units';

function storageKey(fingerprint: string, page: number): string {
  return `${PREFIX}${fingerprint}:${page}`;
}

export function loadScales(fingerprint: string): ScaleMap {
  const map: ScaleMap = {};
  const prefix = `${PREFIX}${fingerprint}:`;
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key || !key.startsWith(prefix)) continue;
      const page = parseInt(key.slice(prefix.length), 10);
      if (Number.isNaN(page)) continue;
      const raw = localStorage.getItem(key);
      if (!raw) continue;
      const parsed = JSON.parse(raw) as PageScale;
      if (typeof parsed.pointsPerMeter === 'number') {
        map[page] = parsed;
      }
    }
  } catch {
    // Corrupt or unavailable storage — start empty rather than crash.
  }
  return map;
}

export function saveScale(
  fingerprint: string,
  page: number,
  scale: PageScale,
): void {
  try {
    localStorage.setItem(storageKey(fingerprint, page), JSON.stringify(scale));
  } catch {
    // Storage full/blocked: scale still lives in memory for the session.
  }
}

export function loadUnits(): 'imperial' | 'metric' {
  try {
    return localStorage.getItem(UNITS_KEY) === 'metric' ? 'metric' : 'imperial';
  } catch {
    return 'imperial';
  }
}

export function saveUnits(units: 'imperial' | 'metric'): void {
  try {
    localStorage.setItem(UNITS_KEY, units);
  } catch {
    /* non-fatal */
  }
}
