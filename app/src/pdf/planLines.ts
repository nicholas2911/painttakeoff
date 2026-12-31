import type { DimMeasure, Seg } from './dimensionCheck';

/**
 * Lines on a floor plan that aren't walls but run straight across rooms:
 * dashed grid lines, the long line of a building section or match line, and
 * dimension lines (as long as the size printed on them).
 * Quick Area must not stop at them.
 *
 * Works on the page's straight strokes (page points). CAD often writes a
 * dashed line as many short strokes on one line, so the dashes are found by
 * their even gaps.
 */

/** Two lines this far apart or less are the two faces of a wall (m). */
const WALL_PAIR_M = 0.5;
/** A lone solid line shorter than this isn't a section line (m). */
const LONG_M = 8;
/** Dashes (points): longer pieces with even gaps are walls between even
 *  windows; smaller gaps are joints. */
const MAX_DASH = 60;
const MIN_GAP = 1;
const MAX_GAP = 14;
/** Even gaps as wide as this (m) are the doors of a row of rooms. */
const DOOR_GAP_M = 0.55;
/** A line this close to its printed size is a dimension line. */
const DIM_FIT = 0.015;
/** Points either side of a line that still count as on it. */
const ON_LINE = 0.4;

interface Piece {
  /** Along the line. */
  a: number;
  b: number;
  /** Across it. */
  at: number;
  dash: boolean;
}

/** `clear`: how far either side of a line will be wiped with it (points). A
 *  stretch with a solid line that close stays: glass and thin partitions often
 *  stand right on a grid line. */
export function notWallLines(segs: Seg[], pointsPerMeter: number, clear: number, dims: DimMeasure[] = []): Seg[] {
  const h: Piece[] = [];
  const v: Piece[] = [];
  for (const s of segs) {
    const dx = Math.abs(s.x1 - s.x0);
    const dy = Math.abs(s.y1 - s.y0);
    if (dy < 0.2 && dx > 0.3) h.push({ a: Math.min(s.x0, s.x1), b: Math.max(s.x0, s.x1), at: (s.y0 + s.y1) / 2, dash: !!s.dash });
    else if (dx < 0.2 && dy > 0.3) v.push({ a: Math.min(s.y0, s.y1), b: Math.max(s.y0, s.y1), at: (s.x0 + s.x1) / 2, dash: !!s.dash });
  }
  const dimLines = { h: [] as Piece[], v: [] as Piece[] };
  for (const m of dims) {
    const want = m.dim.meters * pointsPerMeter;
    const e = m.ends.filter((q) => Math.abs((q.b - q.a) / want - 1) <= DIM_FIT)[0];
    if (e) dimLines[m.dim.dir].push({ ...e, at: m.at, dash: false });
  }
  const out: Seg[] = [];
  const take = (dir: 'h' | 'v', at: number, a: number, b: number) =>
    out.push(dir === 'h' ? { x0: a, y0: at, x1: b, y1: at } : { x0: at, y0: a, x1: at, y1: b });
  for (const [dir, own, other] of [['h', h, v], ['v', v, h]] as const) {
    own.sort((p, q) => p.at - q.at || p.a - q.a);
    const lines = byLine(own);
    const crossing = [...other].sort((p, q) => p.at - q.at);
    const inRun = (p: Piece, runs: { a: number; b: number }[]) => runs.some((r) => p.a >= r.a - 0.1 && p.b <= r.b + 0.1);
    const dashes = lines.map((line) => {
      const left = line.filter((p) => !p.dash);
      const sized = dimLines[dir].filter((d) => Math.abs(d.at - line[0].at) <= ON_LINE).map((d) => ({ a: d.a, b: d.b }));
      const runs = [...line.filter((p) => p.dash).map((p) => ({ a: p.a, b: p.b })), ...sized, ...dashRuns(left, Math.min(MAX_GAP, DOOR_GAP_M * pointsPerMeter))];
      return { runs, sized, left: left.filter((p) => !inRun(p, runs)) };
    });
    // Solid strokes only from here: a grid line beside it isn't a wall face.
    const solid = dashes.flatMap((d) => d.left).sort((p, q) => p.at - q.at);
    for (const [i, line] of lines.entries()) {
      const { runs, sized, left } = dashes[i];
      for (const p of left)
        if (p.b - p.a >= LONG_M * pointsPerMeter && isLoneLine(p, solid, crossing, WALL_PAIR_M * pointsPerMeter)) runs.push({ a: p.a, b: p.b });
      if (!runs.length) continue;
      const at = line[0].at;
      const walls: Piece[] = [];
      for (let k = lower(solid, at - clear); k < solid.length && solid[k].at <= at + clear; k++)
        if (solid[k].b - solid[k].a > 2 && !(Math.abs(solid[k].at - at) <= ON_LINE && (inRun(solid[k], runs) || onSized(solid[k], sized)))) walls.push(solid[k]);
      walls.sort((p, q) => p.a - q.a);
      for (const r of runs) for (const part of without(r, walls)) if (part.b - part.a > 0.3) take(dir, at, part.a, part.b);
    }
  }
  return out;
}

/** Thickest a section line drawn as a filled bar can be (m), and how far off
 *  straight. A wall this long is thicker. */
const BAR_M = 0.05;
const BAR_TILT = 0.006;

/** The edges of long thin filled bars that run on their own through other
 *  lines: some programs fill in a heavy section line as a sliver, a hair off
 *  straight, instead of drawing it with a thick pen. */
export function sectionBars(segs: Seg[], pointsPerMeter: number): Set<Seg> {
  const out = new Set<Seg>();
  const wide = Math.max(1.5, BAR_M * pointsPerMeter);
  for (const dir of ['h', 'v'] as const) {
    const of = (s: Seg) => {
      const [a0, at0, a1, at1] = dir === 'h' ? [s.x0, s.y0, s.x1, s.y1] : [s.y0, s.x0, s.y1, s.x1];
      return { s, a: Math.min(a0, a1), b: Math.max(a0, a1), at: (at0 + at1) / 2, off: Math.abs(at1 - at0), dash: false };
    };
    const all = segs.map(of);
    const long = all.filter((l) => !l.s.pen && l.b - l.a >= LONG_M * pointsPerMeter && l.off <= (l.b - l.a) * BAR_TILT);
    if (long.length < 2) continue;
    const own = all.filter((l) => l.off < 0.2 && l.b - l.a > 0.3).sort((p, q) => p.at - q.at);
    const other = segs
      .map((s): Piece => (dir === 'h' ? { a: Math.min(s.y0, s.y1), b: Math.max(s.y0, s.y1), at: (s.x0 + s.x1) / 2, dash: Math.abs(s.x1 - s.x0) > 0.2 } : { a: Math.min(s.x0, s.x1), b: Math.max(s.x0, s.x1), at: (s.y0 + s.y1) / 2, dash: Math.abs(s.y1 - s.y0) > 0.2 }))
      .filter((p) => !p.dash && p.b - p.a > 0.3)
      .sort((p, q) => p.at - q.at);
    for (const l of long) {
      const edges = long.filter((o) => Math.abs(o.at - l.at) <= wide && Math.abs(o.a - l.a) <= wide && Math.abs(o.b - l.b) <= wide);
      if (edges.length < 2) continue;
      // (Its own edges aren't lines beside it.)
      // The other face of a wall would be one line, maybe broken by doors:
      // not the furniture it passes on its way through the building.
      const pair = WALL_PAIR_M * pointsPerMeter;
      const near = own.slice(lower(own, l.at - pair), lower(own, l.at + pair)).filter((o) => !edges.some((e) => e.s === o.s));
      const face = Math.max(0, ...byLine(near).map((ps) => covered(l, ps)));
      if (face <= (l.b - l.a) * 0.4 && runsThrough(l, other)) out.add(l.s);
    }
  }
  return out;
}

/** The dimension line's own stroke: it runs a little past its end marks, or on
 *  through the next dimensions of a chain. */
function onSized(p: Piece, sized: { a: number; b: number }[]): boolean {
  return sized.some((r) => Math.min(p.b, r.b) - Math.max(p.a, r.a) > (r.b - r.a) * 0.4);
}

/** Pieces grouped by the line they're on (input sorted by `at`). */
function byLine<T extends Piece>(ps: T[]): T[][] {
  const out: T[][] = [];
  for (const p of ps) {
    const last = out[out.length - 1];
    if (last && p.at - last[0].at <= ON_LINE) last.push(p);
    else out.push([p]);
  }
  for (const l of out) l.sort((p, q) => p.a - q.a);
  return out;
}

/** Stretches of a line drawn as dashes: 4+ pieces with the same small gap. */
function dashRuns(line: Piece[], maxGap: number): { a: number; b: number }[] {
  const out: { a: number; b: number }[] = [];
  // Overlapping strokes are one piece.
  const ps: { a: number; b: number }[] = [];
  for (const p of line) {
    const last = ps[ps.length - 1];
    if (last && p.a <= last.b + 0.15) last.b = Math.max(last.b, p.b);
    else ps.push({ a: p.a, b: p.b });
  }
  let i = 0;
  while (i < ps.length - 3) {
    const gap = ps[i + 1].a - ps[i].b;
    let j = i + 1;
    if (gap <= maxGap) while (j < ps.length - 1 && Math.abs(ps[j + 1].a - ps[j].b - gap) <= Math.max(0.25, gap * 0.15)) j++;
    const lens = ps.slice(i, j + 1).map((p) => p.b - p.a).sort((p, q) => p - q);
    if (j - i >= 3 && gap >= MIN_GAP && lens[lens.length >> 1] <= MAX_DASH) {
      out.push({ a: ps[i].a, b: ps[j].b });
      i = j;
    } else i++;
  }
  return out;
}

/** One long stroke with no second face beside it that other lines run
 *  straight through: a section or match line, never a wall. */
function isLoneLine(p: Piece, own: Piece[], crossing: Piece[], pair: number): boolean {
  let beside = 0;
  for (let i = lower(own, p.at - pair); i < own.length && own[i].at <= p.at + pair; i++) {
    const q = own[i];
    if (Math.abs(q.at - p.at) <= ON_LINE) continue;
    beside += Math.max(0, Math.min(p.b, q.b) - Math.max(p.a, q.a));
  }
  return beside <= (p.b - p.a) * 0.4 && runsThrough(p, crossing);
}

/** How much of `p` has one of these beside it (sorted by where they start). */
function covered(p: Piece, ps: Piece[]): number {
  let sum = 0;
  let to = p.a;
  for (const q of ps) {
    const b = Math.min(q.b, p.b);
    if (b <= to) continue;
    sum += b - Math.max(q.a, to);
    to = b;
  }
  return sum;
}

function runsThrough(p: Piece, crossing: Piece[]): boolean {
  let through = 0;
  for (let i = lower(crossing, p.a + 1); i < crossing.length && crossing[i].at < p.b - 1; i++)
    if (crossing[i].a < p.at - 1.5 && crossing[i].b > p.at + 1.5 && ++through >= 4) return true;
  return false;
}

function lower(ps: Piece[], at: number): number {
  let lo = 0;
  let hi = ps.length;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (ps[m].at < at) lo = m + 1;
    else hi = m;
  }
  return lo;
}

/** `r` minus the stretches covered by `ps`. */
function without(r: { a: number; b: number }, ps: Piece[]): { a: number; b: number }[] {
  const out: { a: number; b: number }[] = [];
  let a = r.a;
  for (const p of ps) {
    if (p.b <= a || p.a >= r.b) continue;
    if (p.a > a) out.push({ a, b: p.a });
    a = Math.max(a, p.b);
  }
  if (a < r.b) out.push({ a, b: r.b });
  return out;
}
