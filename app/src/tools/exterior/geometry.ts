/**
 * Roof and corner geometry from what's traced on a flat plan. Lengths in
 * feet; page points are turned into feet by the measurement's own size, so
 * no scale is needed here.
 */
import type { PagePoint } from '../../types';

/** A slope's true size over its size on the plan. */
export const slopeFactor = (pitch: number) => Math.sqrt(1 + (pitch / 12) ** 2);

/** A hip or valley's true length over its length on the plan. It runs at
 *  45° to the slopes, so it climbs the same height over √2 times the run. */
export const hipFactor = (pitch: number) => Math.sqrt(1 + pitch ** 2 / 288);

const dist = (a: PagePoint, b: PagePoint) => Math.hypot(b.x - a.x, b.y - a.y);

/** A run's legs, without the doubled point a double-click leaves. */
function legs(points: readonly PagePoint[]): [PagePoint, PagePoint][] {
  const out: [PagePoint, PagePoint][] = [];
  for (let i = 1; i < points.length; i++) if (dist(points[i - 1], points[i]) > 1e-6) out.push([points[i - 1], points[i]]);
  return out;
}

export interface Leg {
  ft: number;
  mid: PagePoint;
  /** Page points per foot along this run. */
  perFt: number;
}

/** A run cut into short straight pieces, feet, so one line over two slopes
 *  takes each one's pitch. One piece when it has no usable points. */
export function legsOf(points: readonly PagePoint[], totalFt: number): Leg[] {
  const ls = legs(points);
  const len = ls.reduce((s, [a, b]) => s + dist(a, b), 0);
  if (len <= 0 || totalFt <= 0) return totalFt > 0 ? [{ ft: totalFt, mid: points[0] ?? { x: 0, y: 0 }, perFt: 0 }] : [];
  const perFt = len / totalFt;
  return ls.flatMap(([a, b]) => {
    const n = Math.max(1, Math.min(500, Math.ceil(dist(a, b) / perFt / 2 - 1e-6)));
    return Array.from({ length: n }, (_, i): Leg => {
      const k = (i + 0.5) / n;
      return { ft: dist(a, b) / perFt / n, mid: { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k }, perFt };
    });
  });
}

/** How far a point is from a closed shape (0 = inside it), page points. */
export function distanceTo(shape: readonly PagePoint[], p: PagePoint): number {
  let inside = false;
  let best = Infinity;
  for (let i = 0, j = shape.length - 1; i < shape.length; j = i++) {
    const a = shape[j];
    const b = shape[i];
    if (b.y > p.y !== a.y > p.y && p.x < ((a.x - b.x) * (p.y - b.y)) / (a.y - b.y) + b.x) inside = !inside;
    const l2 = (b.x - a.x) ** 2 + (b.y - a.y) ** 2;
    const t = l2 > 0 ? Math.max(0, Math.min(1, ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / l2)) : 0;
    best = Math.min(best, Math.hypot(p.x - (a.x + t * (b.x - a.x)), p.y - (a.y + t * (b.y - a.y))));
  }
  return inside ? 0 : best;
}

export interface Corners {
  outside: number;
  inside: number;
  /** The run comes back to where it started. */
  closed: boolean;
}

const CORNER = (20 * Math.PI) / 180;

/** Corners along a run. The way the run turns overall is the outside of the
 *  house; a turn the other way is an inside corner. */
export function cornersOf(points: readonly PagePoint[], totalFt: number): Corners {
  const ls = legs(points);
  const len = ls.reduce((s, [a, b]) => s + dist(a, b), 0);
  if (ls.length < 2 || len <= 0 || totalFt <= 0) return { outside: 0, inside: 0, closed: false };
  // Back to the start, give or take a foot.
  const closed = ls.length >= 3 && dist(ls[0][0], ls[ls.length - 1][1]) <= Math.max(1e-6, len / totalFt);
  const turns: number[] = [];
  for (let i = closed ? 0 : 1; i < ls.length; i++) {
    const [a, b] = ls[(i + ls.length - 1) % ls.length];
    const [c, d] = ls[i];
    const u = { x: b.x - a.x, y: b.y - a.y };
    const v = { x: d.x - c.x, y: d.y - c.y };
    turns.push(Math.atan2(u.x * v.y - u.y * v.x, u.x * v.x + u.y * v.y));
  }
  const sharp = turns.filter((t) => Math.abs(t) > CORNER);
  const way = turns.reduce((s, t) => s + t, 0) < 0 ? -1 : 1;
  const outside = sharp.filter((t) => t * way > 0).length;
  return { outside, inside: sharp.length - outside, closed };
}

/** The sloping sides of a wall face traced on an elevation (a gable's
 *  rakes), ft: sides that are neither level nor plumb. */
export function slopingSidesFt(shape: readonly PagePoint[], perimeterFt: number): number {
  const ls = legs([...shape, shape[0]]);
  const len = ls.reduce((s, [a, b]) => s + dist(a, b), 0);
  if (len <= 0) return 0;
  const sloping = ls.filter(([a, b]) => {
    const deg = (Math.atan2(Math.abs(b.y - a.y), Math.abs(b.x - a.x)) * 180) / Math.PI;
    return deg > 5 && deg < 85;
  });
  return (sloping.reduce((s, [a, b]) => s + dist(a, b), 0) * perimeterFt) / len;
}
