/** Stairs to cover. A plan shows them from above, so they're typed: how many
 *  steps, and how big. Kept with the project. */
import { newId } from '../../measure/measureStore';
import { isRolled, type FloorCode } from './floorCodes';

export interface Stair {
  id: string;
  name: string;
  /** The floor finish that goes on it. */
  code: string;
  steps: number;
  widthFt: number;
  /** Front to back of a step, and how high one is, inches. */
  runIn: number;
  riseIn: number;
  /** Flights just like it. */
  qty: number;
}

const PREFIX = 'pt:v1:floorstairs:';

export const newStair = (existing: readonly Stair[], code: string): Stair => ({
  id: newId(), name: existing.length ? `Stairs ${existing.length + 1}` : 'Stairs', code, steps: 13, widthFt: 3, runIn: 10, riseIn: 7.5, qty: 1,
});

export function loadStairs(projectId: string): Stair[] {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(PREFIX + projectId) ?? '[]');
    return Array.isArray(v) ? (v as Stair[]).filter((s) => s && typeof s.id === 'string' && [s.steps, s.widthFt, s.runIn, s.riseIn, s.qty].every((x) => Number.isFinite(x) && x >= 0)) : [];
  } catch {
    return [];
  }
}

export function saveStairs(projectId: string, stairs: readonly Stair[]): void {
  try {
    if (stairs.length) localStorage.setItem(PREFIX + projectId, JSON.stringify(stairs));
    else localStorage.removeItem(PREFIX + projectId);
  } catch {
    /* storage full: the status bar says so */
  }
}

export interface StairQty {
  stair: Stair;
  code: FloorCode;
  /** Steps in all, and what covers them, sq ft (treads and risers). */
  steps: number;
  sf: number;
  /** The front edges of the steps, ft. */
  noseFt: number;
  /** Off the roll: strips side by side, and ft of roll. */
  across: number;
  linearFt: number;
}

/** Turned over the front edge of each step, inches. */
const NOSE_IN = 1;

const up = (x: number) => Math.ceil(x - 1e-6);

/** Untagged stairs take the first floor finish, like an untagged room. */
export function stairQty(s: Stair, codes: readonly FloorCode[], trimIn: number): StairQty | null {
  const floors = codes.filter((c) => c.use === 'floor');
  const code = floors.find((c) => c.id === s.code) ?? floors[0];
  const steps = s.steps * s.qty;
  if (!code || steps <= 0 || s.widthFt <= 0) return null;
  const stepFt = (s.runIn + s.riseIn + NOSE_IN) / 12;
  // As many flights side by side as the roll takes; one wider than the roll
  // takes more than one strip.
  const across = Math.max(1, Math.floor(code.rollFt / s.widthFt + 1e-6));
  const strips = s.widthFt > code.rollFt ? up(s.widthFt / code.rollFt) * s.qty : up(s.qty / across);
  return {
    stair: s,
    code,
    steps,
    sf: steps * s.widthFt * stepFt,
    noseFt: steps * s.widthFt,
    across,
    linearFt: isRolled(code.kind) ? strips * up(s.steps * stepFt + trimIn / 12) : 0,
  };
}
