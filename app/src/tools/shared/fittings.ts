/**
 * Pipe fittings counted one by one, instead of as a share of the pipe:
 * an elbow at every bend traced, an elbow and a tee where each fixture
 * joins, two elbows on a riser, and a coupling where full lengths meet.
 * What the plan can't show is typed as more (or fewer).
 */
import type { PagePoint } from '../../types';
import { mat, up, type MaterialLine } from './lines';

export type FittingsBy = 'share' | 'count';

export interface Fits {
  elbow: number;
  tee: number;
  coupling: number;
  /** Drains only: where one runs into another. */
  wye?: number;
}
export const FITS = [['elbow', 'Elbows', 'elbow'], ['tee', 'Tees', 'tee'], ['coupling', 'Couplings', 'coupling']] as const;
export const FITS_WYE = [...FITS, ['wye', 'Wyes', 'wye']] as const;
export const noFits = (): Fits => ({ elbow: 0, tee: 0, coupling: 0 });

/** What a pipe type carries for it: $ each, and how many more or fewer
 *  than the plan shows. */
export interface FitPrices extends Fits {
  more: Fits;
}
export const fitPrices = (elbow = 0, tee = 0, coupling = 0): FitPrices => ({ elbow, tee, coupling, more: noFits() });

/** A pipe saved before fittings had prices: the ones it starts with, which
 *  the user is then asked about. */
export function withFitPrices<P extends FitPrices & { id: string }>(p: P, starters: readonly P[]): P {
  const s = starters.find((x) => x.id === p.id);
  return { ...fitPrices(s?.elbow, s?.tee, s?.coupling), ...p };
}

const BEND = Math.PI / 9; // 20°

/** Bends along a traced run. A wobble under 20° isn't one, and neither is
 *  the doubled point a double-click leaves. */
export function bendsOf(points: readonly PagePoint[]): number {
  let bends = 0;
  let last: { x: number; y: number } | null = null;
  for (let i = 1; i < points.length; i++) {
    const v = { x: points[i].x - points[i - 1].x, y: points[i].y - points[i - 1].y };
    if (Math.hypot(v.x, v.y) <= 1e-6) continue;
    if (last && Math.abs(Math.atan2(last.x * v.y - last.y * v.x, last.x * v.x + last.y * v.y)) > BEND) bends++;
    last = v;
  }
  return bends;
}

/** Joints between full lengths; pipe off a coil has none. */
export const jointsIn = (ft: number, stockFt: number): number => (stockFt > 0 && ft > 0 ? up(ft / stockFt) - 1 : 0);

export function addFits(to: Fits, elbow: number, tee: number, coupling: number): void {
  to.elbow += elbow;
  to.tee += tee;
  to.coupling += coupling;
}

/** Counted, plus what was typed: never less than none. */
export const fitsOf = (counted: Fits, more: Fits): Fits => ({
  elbow: Math.max(0, counted.elbow + more.elbow),
  tee: Math.max(0, counted.tee + more.tee),
  coupling: Math.max(0, counted.coupling + more.coupling),
  wye: Math.max(0, (counted.wye ?? 0) + (more.wye ?? 0)),
});

export function fittingLines(name: string, pipe: FitPrices, counted: Fits): MaterialLine[] {
  const n = fitsOf(counted, pipe.more);
  return FITS_WYE.map(([k, many]) => mat(`${name}: ${many.toLowerCase()}`, n[k] ?? 0, 'pcs', pipe[k] ?? 0));
}

/** What to ask about each pipe, next to its price. */
export const FIT_ASKS = FITS.map(([k, , one]) => [k, `Price of one ${one} ($)`] as const);
