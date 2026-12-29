/** The rebar cut list: every straight piece to cut, and how many 20 ft bars
 *  they take when cut well. */
import { up } from '../shared/lines';
import { BAR_SIZES, type BarSize } from './job';

export interface Cut {
  size: BarSize;
  /** Where it goes: "F-1 along", "W-1 upright". */
  where: string;
  /** Length of one, inches, to the inch. 0 = whole bars, cut to fit (a slab
   *  of any shape). */
  inches: number;
  /** Pieces; for cut to fit, whole bars. */
  n: number;
}

/** Same size, place and length: one line. */
export function addCut(list: Cut[], c: Cut): void {
  if (c.n <= 0) return;
  const had = list.find((x) => x.size === c.size && x.where === c.where && x.inches === c.inches);
  if (had) had.n += c.n;
  else list.push({ ...c });
}

/** One place's list, longest first, by size. */
export const sortCuts = (list: readonly Cut[]): Cut[] =>
  list
    .map((c) => ({ ...c, n: c.inches ? c.n : up(c.n) }))
    .sort((a, b) => BAR_SIZES.indexOf(a.size) - BAR_SIZES.indexOf(b.size) || a.where.localeCompare(b.where, 'en', { numeric: true }) || b.inches - a.inches);

/** Bars this long to cut a size's pieces from: each bar gets the longest
 *  piece left, then the longest that still fits, and so on. */
export function barsFor(list: readonly Cut[], size: BarSize, barIn: number): number {
  const left = new Map<number, number>();
  let bars = 0;
  for (const c of list) {
    if (c.size !== size) continue;
    if (!c.inches || c.inches >= barIn) bars += up(c.n);
    else left.set(c.inches, (left.get(c.inches) ?? 0) + c.n);
  }
  const lengths = [...left.keys()].sort((a, b) => b - a);
  while (lengths.some((l) => left.get(l)! > 0)) {
    let room = barIn;
    const take: [number, number][] = [];
    for (const l of lengths) {
      const k = Math.min(left.get(l)!, Math.floor(room / l));
      if (k > 0) {
        take.push([l, k]);
        room -= k * l;
      }
    }
    // The same way of cutting, as many times as there are pieces for it.
    const times = Math.min(...take.map(([l, k]) => Math.floor(left.get(l)! / k)));
    for (const [l, k] of take) left.set(l, left.get(l)! - k * times);
    bars += times;
  }
  return bars;
}

/** 220 → 18′ 4″ */
export const cutLength = (inches: number): string => {
  const f = Math.floor(inches / 12);
  const i = inches % 12;
  return [f ? `${f}′` : '', i || !f ? `${i}″` : ''].filter(Boolean).join(' ');
};
