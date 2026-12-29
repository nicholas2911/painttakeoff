/**
 * Where traced runs join: a run that ends partway along another branches off
 * it there, and where three or more ends meet, all but two are branches. Two
 * ends meeting is one line carrying on. Lines that only cross don't join.
 */
import type { PagePoint } from '../../types';

export interface Traced<T> {
  /** Only runs of the same system join. */
  system: string;
  points: readonly PagePoint[];
  meters: number;
  on: T;
}

/** An end this close to another line is meant to touch it, m. */
const NEAR = 0.25;

function gap(p: PagePoint, a: PagePoint, b: PagePoint): number {
  const dx = b.x - a.x, dy = b.y - a.y;
  const len = dx * dx + dy * dy;
  const t = len > 0 ? Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len)) : 0;
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
}

/** The runs joined into, one entry for each branch. */
export function joinsOf<T>(runs: readonly Traced<T>[]): T[] {
  const list = runs.flatMap((r) => {
    let pts = 0;
    for (let i = 1; i < r.points.length; i++) pts += Math.hypot(r.points[i].x - r.points[i - 1].x, r.points[i].y - r.points[i - 1].y);
    return pts > 0 && r.meters > 0 ? [{ ...r, near: (NEAR * pts) / r.meters, ends: [r.points[0], r.points[r.points.length - 1]] }] : [];
  });
  const out: T[] = [];
  const loose: { run: (typeof list)[number]; at: PagePoint }[] = [];
  const close = (a: PagePoint, b: PagePoint, near: number) => Math.hypot(a.x - b.x, a.y - b.y) <= near;
  for (const run of list)
    for (const at of run.ends) {
      const main = list.find(
        (o) => o !== run && o.system === run.system && !o.ends.some((e) => close(e, at, o.near)) && o.points.some((p, i) => i > 0 && gap(at, o.points[i - 1], p) <= o.near),
      );
      if (main) out.push(main.on);
      else loose.push({ run, at });
    }
  const done = new Set<number>();
  loose.forEach((a, i) => {
    if (done.has(i)) return;
    const met = loose.flatMap((b, k) => (k >= i && !done.has(k) && b.run.system === a.run.system && close(a.at, b.at, a.run.near) ? [k] : []));
    met.forEach((k) => done.add(k));
    for (let k = 2; k < met.length; k++) out.push(a.run.on);
  });
  return out;
}
