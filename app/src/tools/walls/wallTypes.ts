/**
 * Wall and ceiling types: the project's partition schedule. A wall run or
 * room is tagged with a wall type (A, B…) that says how it's built: studs,
 * board, insulation, finish level. Ceilings take a ceiling type (drywall
 * or an acoustic tile grid). Kept per project, like Paint's paint codes.
 */
import type { Measurement } from '../../measure/measureStore';
import { newId } from '../../measure/measureStore';

export type Framing = 'none' | 'wood' | 'steel';
/** Wood 2×4 / 2×6, steel 3⅝ in. / 6 in. */
export type StudSize = '2x4' | '2x6' | '358' | '600';
export type BoardId = 'regular' | 'typeX' | 'moisture' | 'ceiling';
/** Gypsum board finish level, 0 (board only) to 5 (skim coat). */
export type FinishLevel = 0 | 1 | 2 | 3 | 4 | 5;

export interface WallType {
  id: string;
  /** The tag on the plan: A, B, A1… */
  code: string;
  name: string;
  framing: Framing;
  stud: StudSize;
  /** Stud spacing, inches on centre. */
  spacingIn: 16 | 24;
  /** Board layers on each finished face. */
  layers: 1 | 2;
  board: BoardId;
  insulation: 'none' | 'thermal' | 'sound';
  finish: FinishLevel;
  /** Board and studs run this far past the ceiling (to the deck), inches. */
  extraHeightIn: number;
}

export interface CeilingType {
  id: string;
  code: string;
  name: string;
  kind: 'board' | 'grid';
  board: BoardId;
  layers: 1 | 2;
  finish: FinishLevel;
  /** Acoustic tile size, feet. */
  tile: '2x2' | '2x4';
}

export interface WallTypes {
  walls: WallType[];
  ceilings: CeilingType[];
}

export const STUD_NAMES: Record<StudSize, string> = {
  '2x4': '2×4 wood',
  '2x6': '2×6 wood',
  '358': '3⅝ in. steel',
  '600': '6 in. steel',
};

export const BOARD_NAMES: Record<BoardId, string> = {
  regular: '½ in. regular',
  typeX: '⅝ in. Type X',
  moisture: '½ in. moisture-resistant',
  ceiling: '½ in. ceiling (sag-resistant)',
};

export const FINISH_NAMES: Record<FinishLevel, string> = {
  0: 'Level 0 — board only',
  1: 'Level 1 — tape set',
  2: 'Level 2 — tape + one coat',
  3: 'Level 3 — two coats',
  4: 'Level 4 — three coats (usual under flat paint)',
  5: 'Level 5 — skim coat',
};

export const isWood = (s: StudSize) => s === '2x4' || s === '2x6';

/** A few common types to start each project with; edit them to match the
 *  drawings' partition schedule. */
export function starterTypes(): WallTypes {
  return {
    walls: [
      {
        id: 'wt-a',
        code: 'A',
        name: 'Partition',
        framing: 'wood',
        stud: '2x4',
        spacingIn: 16,
        layers: 1,
        board: 'regular',
        insulation: 'none',
        finish: 4,
        extraHeightIn: 0,
      },
      {
        id: 'wt-b',
        code: 'B',
        name: 'Outside wall, insulated',
        framing: 'wood',
        stud: '2x6',
        spacingIn: 16,
        layers: 1,
        board: 'regular',
        insulation: 'thermal',
        finish: 4,
        extraHeightIn: 0,
      },
      {
        id: 'wt-c',
        code: 'C',
        name: 'Steel stud, fire-rated, sound batt',
        framing: 'steel',
        stud: '358',
        spacingIn: 16,
        layers: 1,
        board: 'typeX',
        insulation: 'sound',
        finish: 4,
        extraHeightIn: 0,
      },
    ],
    ceilings: [
      { id: 'ct-gyp', code: 'GYP-1', name: 'Drywall ceiling', kind: 'board', board: 'ceiling', layers: 1, finish: 4, tile: '2x4' },
      { id: 'ct-act', code: 'ACT-1', name: 'Acoustic tile, 2×4 grid', kind: 'grid', board: 'ceiling', layers: 1, finish: 0, tile: '2x4' },
    ],
  };
}

export function newWallType(existing: WallType[]): WallType {
  const used = new Set(existing.map((t) => t.code));
  let code = 'A';
  for (let i = 0; i < 26 && used.has(code); i++) code = String.fromCharCode(65 + i);
  if (used.has(code)) code = `W${existing.length + 1}`;
  return {
    id: newId(),
    code,
    name: '',
    framing: 'wood',
    stud: '2x4',
    spacingIn: 16,
    layers: 1,
    board: 'regular',
    insulation: 'none',
    finish: 4,
    extraHeightIn: 0,
  };
}

export function newCeilingType(existing: CeilingType[]): CeilingType {
  return {
    id: newId(),
    code: `CLG-${existing.length + 1}`,
    name: '',
    kind: 'board',
    board: 'ceiling',
    layers: 1,
    finish: 4,
    tile: '2x4',
  };
}

const PREFIX = 'pt:v1:walltypes:';
/** Per-project storage prefix (templates, backup and delete find it). */
export const WALL_TYPES_PREFIX = PREFIX;

/** The project's types; a new project starts with the starter set. */
export function loadWallTypes(projectId: string): WallTypes {
  try {
    const raw = localStorage.getItem(PREFIX + projectId);
    if (raw) {
      const v = JSON.parse(raw) as Partial<WallTypes>;
      return { walls: Array.isArray(v.walls) ? v.walls : [], ceilings: Array.isArray(v.ceilings) ? v.ceilings : [] };
    }
  } catch {
    /* fall through to the starter set */
  }
  return starterTypes();
}

export function saveWallTypes(projectId: string, t: WallTypes): void {
  try {
    localStorage.setItem(PREFIX + projectId, JSON.stringify(t));
  } catch {
    /* storage full: the status bar says so */
  }
}

/** Wall runs and rooms take a wall type; ceilings and rooms a ceiling type. */
export const takesWallType = (m: Measurement) =>
  (m.kind === 'length' && (m.purpose ?? 'wall') === 'wall') || m.kind === 'area';
export const takesCeilingType = (m: Measurement) =>
  (m.kind === 'ceiling' && m.purpose !== 'deck') || m.kind === 'area';

export function wallTypeIdOf(m: Measurement): string | undefined {
  return m.tools?.walls?.type;
}

export function ceilingTypeIdOf(m: Measurement): string | undefined {
  return m.tools?.walls?.ceiling;
}

function withWalls(m: Measurement, patch: { type?: string | null; ceiling?: string | null }): Measurement {
  const cur = { ...(m.tools?.walls ?? {}) };
  if (patch.type !== undefined) {
    if (patch.type) cur.type = patch.type;
    else delete cur.type;
  }
  if (patch.ceiling !== undefined) {
    if (patch.ceiling) cur.ceiling = patch.ceiling;
    else delete cur.ceiling;
  }
  const tools = { ...(m.tools ?? {}) };
  if (Object.keys(cur).length) tools.walls = cur;
  else delete tools.walls;
  return { ...m, tools } as Measurement;
}

export const withWallType = (m: Measurement, id: string | null) => withWalls(m, { type: id });
export const withCeilingType = (m: Measurement, id: string | null) => withWalls(m, { ceiling: id });

/** The wall type a wall run or room is priced as: its own, else the first
 *  (an untagged wall counts as the project's main type). */
export function wallTypeFor(m: Measurement, types: WallType[]): WallType | undefined {
  const id = wallTypeIdOf(m);
  return types.find((t) => t.id === id) ?? types[0];
}

/** A ceiling's type: its own, else the first. A room's ceiling only counts
 *  when one is picked (rooms are floor plans; ceilings are drawn). */
export function ceilingTypeFor(m: Measurement, types: CeilingType[]): CeilingType | undefined {
  const id = ceilingTypeIdOf(m);
  const own = types.find((t) => t.id === id);
  if (m.kind === 'area') return own;
  return own ?? types[0];
}

/** Its parts of a job template, in words. */
export function describeWallTypes(json: string): string | null {
  try {
    const v = JSON.parse(json) as Partial<WallTypes>;
    const w = (v.walls ?? []).map((t) => t.code).filter(Boolean);
    const c = (v.ceilings ?? []).map((t) => t.code).filter(Boolean);
    const parts = [w.length ? `wall types ${w.join(', ')}` : '', c.length ? `ceiling types ${c.join(', ')}` : ''].filter(Boolean);
    return parts.length ? parts.join('; ') : null;
  } catch {
    return null;
  }
}
