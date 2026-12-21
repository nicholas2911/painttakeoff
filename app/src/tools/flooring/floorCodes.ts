/**
 * Floor finish codes: the project's finish schedule for floors and tiled
 * walls (LVP-1, T-1, CPT-1…). A room, a drawn floor or a tile wall is
 * tagged with a code that says what goes down: the product, its price and
 * how it's packed, the pattern, what goes under it and the base. Kept per
 * project, like Paint's paint codes and the wall types.
 */
import type { Measurement } from '../../measure/measureStore';
import { newId } from '../../measure/measureStore';

/** Plank = boxed by the square foot (LVP, laminate, hardwood, VCT);
 *  tile = boxed, set in mortar and grouted; carpet and sheet vinyl come
 *  off a roll and are sold by the square yard. */
export type FloorKind = 'plank' | 'tile' | 'carpet' | 'sheet';
export type Pattern = 'straight' | 'diagonal' | 'herringbone';
/** Tile size decides the trowel (mortar yield) and grout yield. */
export type TileSize = 'small' | 'medium' | 'large';
/** What goes under it. Carpet always gets pad. */
export type Underlay = 'none' | 'foam' | 'backer' | 'membrane' | 'pad';
export type BaseKind = 'none' | 'cove' | 'wood' | 'tile';

export interface FloorCode {
  id: string;
  /** The tag on the plan's finish schedule: LVP-1, T-1, CPT-1… */
  code: string;
  name: string;
  /** Floors (rooms and drawn floors) or tiled walls. */
  use: 'floor' | 'wall';
  kind: FloorKind;
  pattern: Pattern;
  tileSize: TileSize;
  /** $ per sq ft (plank, tile) or per sq yd (carpet, sheet vinyl). */
  price: number;
  /** Sq ft in a carton (plank, tile). */
  cartonSF: number;
  /** Roll width, ft (carpet, sheet vinyl). */
  rollFt: number;
  underlay: Underlay;
  base: BaseKind;
  /** Patch and level the floor first. */
  prep: boolean;
}

export const KIND_NAMES: Record<FloorKind, string> = {
  plank: 'Plank / boxed (LVP, laminate, wood)',
  tile: 'Tile',
  carpet: 'Carpet',
  sheet: 'Sheet vinyl',
};

export const PATTERN_NAMES: Record<Pattern, string> = {
  straight: 'Straight',
  diagonal: 'Diagonal',
  herringbone: 'Herringbone',
};

export const TILE_SIZE_NAMES: Record<TileSize, string> = {
  small: 'Mosaic to 6 in.',
  medium: 'Up to 12 in.',
  large: 'Over 12 in.',
};

export const UNDERLAY_NAMES: Record<Underlay, string> = {
  none: 'None',
  foam: 'Foam underlay',
  backer: 'Cement backer board',
  membrane: 'Uncoupling membrane',
  pad: 'Carpet pad',
};

export const BASE_NAMES: Record<BaseKind, string> = {
  none: 'None',
  cove: 'Rubber cove base',
  wood: 'Wood base',
  tile: 'Tile base',
};

/** The underlays that make sense under each kind (the first is the default). */
export const UNDERLAYS_FOR: Record<FloorKind, Underlay[]> = {
  plank: ['none', 'foam'],
  tile: ['none', 'backer', 'membrane'],
  carpet: ['pad'],
  sheet: ['none'],
};

/** Sold by the square yard (carpet, sheet vinyl) rather than the square foot. */
export const isRolled = (k: FloorKind) => k === 'carpet' || k === 'sheet';

/** A few common finishes to start each project with; edit them to match
 *  the drawings' finish schedule. */
export function starterCodes(): FloorCode[] {
  const base = { pattern: 'straight', tileSize: 'medium', cartonSF: 20, rollFt: 12, prep: false } as const;
  return [
    { ...base, id: 'fc-lvp', code: 'LVP-1', name: 'Luxury vinyl plank', use: 'floor', kind: 'plank', price: 3.5, underlay: 'none', base: 'wood' },
    { ...base, id: 'fc-t1', code: 'T-1', name: 'Porcelain floor tile, 12×24', use: 'floor', kind: 'tile', tileSize: 'large', price: 4.5, cartonSF: 15.5, underlay: 'membrane', base: 'tile' },
    { ...base, id: 'fc-cpt', code: 'CPT-1', name: 'Broadloom carpet', use: 'floor', kind: 'carpet', price: 28, underlay: 'pad', base: 'none' },
    { ...base, id: 'fc-sv', code: 'SV-1', name: 'Sheet vinyl', use: 'floor', kind: 'sheet', price: 22, underlay: 'none', base: 'cove' },
    { ...base, id: 'fc-t2', code: 'T-2', name: 'Ceramic wall tile, 3×6', use: 'wall', kind: 'tile', tileSize: 'small', price: 3.25, cartonSF: 10, underlay: 'backer', base: 'none' },
  ];
}

export function newFloorCode(existing: FloorCode[], use: 'floor' | 'wall'): FloorCode {
  return {
    id: newId(),
    code: use === 'wall' ? `WT-${existing.filter((c) => c.use === 'wall').length + 1}` : `FL-${existing.filter((c) => c.use === 'floor').length + 1}`,
    name: '',
    use,
    kind: use === 'wall' ? 'tile' : 'plank',
    pattern: 'straight',
    tileSize: 'medium',
    price: 0,
    cartonSF: use === 'wall' ? 10 : 20,
    rollFt: 12,
    underlay: use === 'wall' ? 'backer' : 'none',
    base: 'none',
    prep: false,
  };
}

/** Keep a code's fields consistent after an edit (a wall code is tile with
 *  no base; the underlay must suit the kind). */
export function tidyCode(c: FloorCode): FloorCode {
  const kind: FloorKind = c.use === 'wall' ? 'tile' : c.kind;
  const ok = UNDERLAYS_FOR[kind];
  return {
    ...c,
    kind,
    underlay: ok.includes(c.underlay) ? c.underlay : ok[0],
    base: c.use === 'wall' ? 'none' : c.base,
  };
}

const PREFIX = 'pt:v1:floorcodes:';
/** Per-project storage prefix (templates, backup and delete find it). */
export const FLOOR_CODES_PREFIX = PREFIX;

/** The project's codes; a new project starts with the starter set. */
export function loadFloorCodes(projectId: string): FloorCode[] {
  try {
    const raw = localStorage.getItem(PREFIX + projectId);
    if (raw) {
      const v = JSON.parse(raw) as unknown;
      if (Array.isArray(v)) return v as FloorCode[];
    }
  } catch {
    /* fall through to the starter set */
  }
  return starterCodes();
}

export function saveFloorCodes(projectId: string, codes: FloorCode[]): void {
  try {
    localStorage.setItem(PREFIX + projectId, JSON.stringify(codes));
  } catch {
    /* storage full: the status bar says so */
  }
}

/** Where a measurement sits for flooring: a Quick Area room, a drawn floor,
 *  a tile wall, or nothing flooring prices. */
export function floorPlaceOf(m: Measurement): 'room' | 'floor' | 'wall' | null {
  if (m.kind === 'area') return 'room';
  if (m.kind === 'ceiling' && m.purpose === 'floor') return 'floor';
  if (m.kind === 'length' && m.purpose === 'tilewall') return 'wall';
  return null;
}

export const takesFloorCode = (m: Measurement) => floorPlaceOf(m) !== null;

/** The code id a measurement is tagged with ('none' = left out). */
export function floorCodeIdOf(m: Measurement): string | undefined {
  return m.tools?.flooring?.code;
}

export function withFloorCode(m: Measurement, id: string | null): Measurement {
  const tools = { ...(m.tools ?? {}) };
  if (id) tools.flooring = { ...(tools.flooring ?? {}), code: id };
  else delete tools.flooring;
  return { ...m, tools } as Measurement;
}

/** The codes a measurement can take: floor codes for rooms and floors,
 *  wall codes for tile walls. */
export function codesFor(m: Measurement, codes: FloorCode[]): FloorCode[] {
  const place = floorPlaceOf(m);
  if (!place) return [];
  return codes.filter((c) => (place === 'wall' ? c.use === 'wall' : c.use === 'floor'));
}

/** The code a measurement is priced as: its own, else the first that fits
 *  (an untagged room counts as the project's main floor). Null when it's
 *  left out ('none') or nothing fits. */
export function floorCodeFor(m: Measurement, codes: FloorCode[]): FloorCode | null {
  const id = floorCodeIdOf(m);
  if (id === 'none') return null;
  const fits = codesFor(m, codes);
  return fits.find((c) => c.id === id) ?? fits[0] ?? null;
}

/** Its parts of a job template, in words. */
export function describeFloorCodes(json: string): string | null {
  try {
    const v = JSON.parse(json) as FloorCode[];
    const list = Array.isArray(v) ? v.map((c) => c.code).filter(Boolean) : [];
    return list.length ? `floor finishes ${list.join(', ')}` : null;
  } catch {
    return null;
  }
}
