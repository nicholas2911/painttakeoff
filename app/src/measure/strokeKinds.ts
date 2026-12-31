import type { Seg } from '../pdf/dimensionCheck';

/**
 * Count's exact look: the strokes themselves. A CAD plan draws every copy of a
 * symbol with the same strokes, to a hundredth of a point. So a plain outlet
 * and one with a small slash through it, which are the same smudge to the
 * picture search, are clearly two kinds here; and a copy with a duct or a
 * leader over it is still the same symbol.
 *
 * Everything is in page points.
 */
export interface StrokeCount {
  /** Middle of each copy of the example, itself included. */
  mine: Spot[];
  /** Look-alikes that differ by some strokes, sorted into kinds, the commonest
   *  first. */
  others: Spot[][];
  /** What made a copy the same, to look for on another sheet. */
  model: Model;
}
interface Spot {
  x: number;
  y: number;
}
interface Model {
  core: Line[];
  hw: number;
  hh: number;
  /** The copy the others are held against… */
  rep: Copy;
  /** …or, when no two copies are quite alike, the strokes they all share. */
  shared: Line[] | null;
}

type P = [number, number];
interface Line {
  a: P;
  b: P;
  l: number;
}

/** How far a stroke may be off its place. */
const OFF = 0.2;
/** Strokes shorter than this are dots. */
const SHORT = 0.4;
/** Most strokes in an example, and in one copy's box. */
const MAX_STROKES = 250;
const MAX_NEAR = 1500;
/** Strokes tried as the way in to a copy. */
const ANCHORS = 10;
/** Least of the example that must be there to be a look-alike. */
const ALIKE = 0.6;
/** A sheet with this many look-alikes or more, over half of them one of a kind,
 *  has a symbol that is drawn with something different on it each time (a
 *  diffuser and its duct). */
const VARIED_MIN = 10;
/** …or this many, when the symbol is a drawing of the thing itself (a toilet, a
 *  fan) and not a small sign: a pipe or a label touches each one somewhere
 *  else, while two kinds of a sign differ by one small stroke. */
const FIXTURE_MIN = 4;
const FIXTURE_STROKES = 25;
const FIXTURE_LENGTH = 120;
/** Share of the common strokes such a copy may lack (hidden by its duct). */
const VARIED_LACK = 0.12;
/** This many the same make a kind to be sure of. */
const KIND_MIN = 3;
/** Look this far round the box for what a kind adds (share of its size). */
const ROUND = 0.4;

const len = (s: Seg) => Math.hypot(s.x1 - s.x0, s.y1 - s.y0);

/** The 8 ways a copy can face, as matrices about the symbol's middle. */
const FACINGS = [
  [1, 0, 0, 1],
  [0, 1, -1, 0],
  [-1, 0, 0, -1],
  [0, -1, 1, 0],
  [-1, 0, 0, 1],
  [1, 0, 0, -1],
  [0, 1, 1, 0],
  [0, -1, -1, 0],
];
const turn = (m: number[], p: P): P => [m[0] * p[0] + m[1] * p[1], m[2] * p[0] + m[3] * p[1]];
const turnBack = (m: number[], p: P): P => [m[0] * p[0] + m[2] * p[1], m[1] * p[0] + m[3] * p[1]];

/** The page's strokes, to look up by length and by place. */
export class StrokeIndex {
  /** Is most of the drawing round these spots there again, `by` away? */
  repeats(spots: Spot[], by: Spot, round: number): boolean {
    const xs = spots.map((p) => p.x);
    const ys = spots.map((p) => p.y);
    const lines = this.near(Math.min(...xs) - round, Math.min(...ys) - round, Math.max(...xs) + round, Math.max(...ys) + round)
      .filter((s) => len(s) > 6)
      .sort((p, q) => len(q) - len(p))
      .slice(0, 300);
    if (lines.length < 20) return false;
    const there = lines.filter((s) =>
      this.sameLength(len(s)).some(
        (o) =>
          (Math.abs(o.x0 - s.x0 - by.x) < 0.5 && Math.abs(o.y0 - s.y0 - by.y) < 0.5) || (Math.abs(o.x1 - s.x0 - by.x) < 0.5 && Math.abs(o.y1 - s.y0 - by.y) < 0.5),
      ),
    );
    return there.length >= lines.length * 0.6;
  }

  private byLength = new Map<number, Seg[]>();
  private cells = new Map<number, Seg[]>();
  private static CELL = 8;

  constructor(segs: Seg[]) {
    const put = <K>(m: Map<K, Seg[]>, k: K, s: Seg) => {
      const at = m.get(k);
      if (at) at.push(s);
      else m.set(k, [s]);
    };
    for (const s of segs) {
      const l = len(s);
      if (l < SHORT) continue;
      put(this.byLength, Math.round(l * 5), s);
      const n = Math.ceil((l / StrokeIndex.CELL) * 2) + 1;
      let last = NaN;
      for (let k = 0; k <= n; k++) {
        const c = this.cell(s.x0 + ((s.x1 - s.x0) * k) / n, s.y0 + ((s.y1 - s.y0) * k) / n);
        if (c !== last) put(this.cells, (last = c), s);
      }
    }
  }

  private cell(x: number, y: number) {
    return Math.floor(x / StrokeIndex.CELL) * 100003 + Math.floor(y / StrokeIndex.CELL);
  }

  sameLength(l: number): Seg[] {
    const k = Math.round(l * 5);
    return [k - 1, k, k + 1].flatMap((i) => this.byLength.get(i) ?? []).filter((s) => Math.abs(len(s) - l) < OFF);
  }

  /** Strokes passing by a box. */
  near(x0: number, y0: number, x1: number, y1: number): Seg[] {
    const out = new Set<Seg>();
    const C = StrokeIndex.CELL;
    for (let x = Math.floor((x0 - OFF) / C); x <= Math.floor((x1 + OFF) / C); x++)
      for (let y = Math.floor((y0 - OFF) / C); y <= Math.floor((y1 + OFF) / C); y++) for (const s of this.cells.get(x * 100003 + y) ?? []) out.add(s);
    return [...out];
  }
}

const inside = (s: Seg, x0: number, y0: number, x1: number, y1: number) =>
  Math.min(s.x0, s.x1) >= x0 - OFF && Math.max(s.x0, s.x1) <= x1 + OFF && Math.min(s.y0, s.y1) >= y0 - OFF && Math.max(s.y0, s.y1) <= y1 + OFF;

/** How much of line a–b is drawn by `by` (0–1). A line may be drawn in parts. */
function drawn(a: P, b: P, l: number, by: Line[], used?: Set<Line>): number {
  const [ux, uy] = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
  const parts: P[] = [];
  for (const s of by) {
    if (Math.abs((s.a[0] - a[0]) * uy - (s.a[1] - a[1]) * ux) > OFF || Math.abs((s.b[0] - a[0]) * uy - (s.b[1] - a[1]) * ux) > OFF) continue;
    const p = (s.a[0] - a[0]) * ux + (s.a[1] - a[1]) * uy;
    const q = (s.b[0] - a[0]) * ux + (s.b[1] - a[1]) * uy;
    const [f, t] = [Math.max(0, Math.min(p, q)), Math.min(l, Math.max(p, q))];
    if (t - f <= Math.min(OFF, l / 2)) continue;
    parts.push([f, t]);
    used?.add(s);
  }
  parts.sort((p, q) => p[0] - q[0]);
  let sum = 0;
  let end = 0;
  for (const [f, t] of parts) {
    if (t <= end) continue;
    sum += t - Math.max(f, end);
    end = t;
  }
  return sum === 0 ? 0 : Math.min(1, (sum + 2 * OFF) / l);
}

/** Length of `lines` (turned by `m`) that `by` doesn't draw; stops at `most`. */
function missing(lines: Line[], m: number[], by: Line[], most: number): number {
  let n = 0;
  for (const e of lines) {
    n += (1 - drawn(turn(m, e.a), turn(m, e.b), e.l, by)) * e.l;
    if (n > most) return n;
  }
  return n;
}

/** Splits off hatching: eight or more strokes the same way at an even pitch.
 *  It follows the sheet, not the symbol, so no two copies have it alike. */
function withoutHatch(lines: Line[]): { rest: Line[]; hatched: boolean } {
  const ways = new Map<number, { e: Line; at: number }[]>();
  for (const e of lines) {
    let [dx, dy] = [(e.b[0] - e.a[0]) / e.l, (e.b[1] - e.a[1]) / e.l];
    if (dx < -0.001 || (Math.abs(dx) <= 0.001 && dy < 0)) [dx, dy] = [-dx, -dy];
    const k = Math.round((Math.atan2(dy, dx) * 180) / Math.PI);
    const list = ways.get(k) ?? [];
    list.push({ e, at: e.a[0] * dy - e.a[1] * dx });
    ways.set(k, list);
  }
  const off = new Set<Line>();
  for (const list of ways.values()) {
    if (list.length < 8) continue;
    list.sort((p, q) => p.at - q.at);
    const gaps: number[] = [];
    for (let i = 1; i < list.length; i++) if (list[i].at - list[i - 1].at > 0.05) gaps.push(list[i].at - list[i - 1].at);
    if (gaps.length < 7) continue;
    const mid = [...gaps].sort((p, q) => p - q)[gaps.length >> 1];
    if (gaps.filter((g) => Math.abs(g - mid) < Math.max(0.08, mid * 0.15)).length < gaps.length * 0.7) continue;
    // A longer line the same way is the symbol's own.
    const usual = list.map(({ e }) => e.l).sort((p, q) => p - q)[list.length >> 1];
    for (const { e } of list) if (e.l < usual * 1.4) off.add(e);
  }
  return { rest: lines.filter((e) => !off.has(e)), hatched: off.size > 0 };
}

interface Copy {
  x: number;
  y: number;
  /** Its strokes about its middle, without hatching and passing clutter. */
  own: Line[];
  length: number;
  hatched: boolean;
}

const toLine = (s: Seg, x: number, y: number): Line => ({ a: [s.x0 - x, s.y0 - y], b: [s.x1 - x, s.y1 - y], l: len(s) });
const sizeAt = (f: number, hw: number, hh: number) => (FACINGS[f][0] ? [hw, hh] : [hh, hw]);

interface Place {
  x: number;
  y: number;
  has: number;
  /** Which way it faces. */
  f: number;
}

/** Every place where at least ALIKE of `core` is drawn, one each. */
function placesOf(page: StrokeIndex, core: Line[], hw: number, hh: number): Place[] {
  const total = core.reduce((n, e) => n + e.l, 0);
  const most = (1 - ALIKE) * total;
  // Look from the strokes that are rarest on the page, long ones first.
  const anchors = core
    .map((e) => ({ e, same: page.sameLength(e.l) }))
    .filter((p) => p.same.length)
    .sort((p, q) => p.same.length / p.e.l - q.same.length / q.e.l)
    .slice(0, ANCHORS);
  const tried = new Set<string>();
  const found: Place[] = [];
  for (const { e, same } of anchors)
    for (const s of same)
      for (let f = 0; f < 8; f++) {
        const a = turn(FACINGS[f], e.a);
        const b = turn(FACINGS[f], e.b);
        for (const [px, py, qx, qy] of [
          [s.x0, s.y0, s.x1, s.y1],
          [s.x1, s.y1, s.x0, s.y0],
        ]) {
          const [x, y] = [px - a[0], py - a[1]];
          if (Math.abs(qx - b[0] - x) > OFF || Math.abs(qy - b[1] - y) > OFF) continue;
          const k = `${f},${Math.round(x * 2)},${Math.round(y * 2)}`;
          if (tried.has(k)) continue;
          tried.add(k);
          const [w, h] = sizeAt(f, hw, hh);
          const near = page.near(x - w, y - h, x + w, y + h);
          if (near.length > MAX_NEAR) continue;
          const miss = missing(core, FACINGS[f], near.map((o) => toLine(o, x, y)), most);
          if (miss <= most) found.push({ x, y, has: 1 - miss / total, f });
        }
      }
  found.sort((p, q) => q.has - p.has);
  // A symbol also half matches itself, turned another way: every stroke is one
  // copy's only.
  const places: Place[] = [];
  const taken = new Set<Seg>();
  for (const c of found) {
    if (places.some((k) => Math.hypot(k.x - c.x, k.y - c.y) < Math.min(hw, hh) * 0.5 + 0.5)) continue;
    const [w, h] = sizeAt(c.f, hw, hh);
    const near = page.near(c.x - w, c.y - h, c.x + w, c.y + h);
    const free = near.filter((s) => !taken.has(s)).map((s) => toLine(s, c.x, c.y));
    if (missing(core, FACINGS[c.f], free, most) > most) continue;
    places.push(c);
    const lines = new Map(near.map((s) => [toLine(s, c.x, c.y), s]));
    const used = new Set<Line>();
    for (const e of core) drawn(turn(FACINGS[c.f], e.a), turn(FACINGS[c.f], e.b), e.l, [...lines.keys()], used);
    for (const e of used) if (e.l < 2 * Math.max(w, h) + 2 * OFF) taken.add(lines.get(e)!);
  }
  return places;
}

/** What each copy is made of. */
function copiesAt(page: StrokeIndex, places: Place[], core: Line[], hw: number, hh: number): Copy[] {
  const taken = new Map<Seg, number>(); // stroke → the copy it belongs to
  const parts = places.map((c, i) => {
    const [w, h] = sizeAt(c.f, hw, hh);
    const r = Math.max(hw, hh) * ROUND;
    const lines = new Map(page.near(c.x - w - r, c.y - h - r, c.x + w + r, c.y + h + r).map((s) => [toLine(s, c.x, c.y), s]));
    const by = [...lines.keys()];
    const used = new Set<Line>();
    for (const e of core) drawn(turn(FACINGS[c.f], e.a), turn(FACINGS[c.f], e.b), e.l, by, used);
    for (const e of used) if (!taken.has(lines.get(e)!)) taken.set(lines.get(e)!, i);
    return { lines, used, within: (s: Seg) => inside(s, c.x - w - r, c.y - h - r, c.x + w + r, c.y + h + r) };
  });
  return places.map((c, i): Copy => {
    const { lines, used, within } = parts[i];
    // Whatever hangs on to a line that leaves the box is passing by (a duct, a
    // leader's arrow), unless it is what the example has there.
    const loose = [...lines].filter(([e, s]) => !used.has(e) && (taken.get(s) ?? i) === i);
    const stay = new Set(notPassing(loose.map(([, s]) => s).filter(within), loose.map(([, s]) => s).filter((s) => !within(s))));
    const rest = loose.filter(([, s]) => stay.has(s)).map(([e]) => e);
    const { rest: own, hatched } = withoutHatch([...[...used].filter((e) => within(lines.get(e)!)), ...rest]);
    return { x: c.x, y: c.y, own, length: own.reduce((n, e) => n + e.l, 0), hatched };
  });
}

/** Stroke length two copies may differ by and still be the same. */
const slack = (length: number) => 0.3 + 0.02 * length;

/** Are two copies made of the same strokes? */
function alike(p: Copy, q: Copy): boolean {
  if (p.hatched !== q.hatched) return false;
  const most = slack(Math.max(p.length, q.length));
  return FACINGS.some((m) => missing(p.own, m, q.own, most) <= most && missing(q.own.map((e) => ({ ...e, a: turnBack(m, e.a), b: turnBack(m, e.b) })), FACINGS[0], p.own, most) <= most);
}

/** Does this copy have all of that kind's strokes (and maybe more)? */
const holds = (c: Copy, kind: Copy) => c.hatched === kind.hatched && FACINGS.some((m) => missing(kind.own, m, c.own, slack(kind.length)) <= slack(kind.length));

const spots = (l: Spot[]): Spot[] => l.map(({ x, y }) => ({ x, y }));

/** The strokes that lie in a box. */
export const strokesIn = (segs: Seg[], box: { x: number; y: number; w: number; h: number }) => segs.filter((s) => inside(s, box.x, box.y, box.x + box.w, box.y + box.h));

/**
 * Every copy of the boxed symbol, and its look-alikes. Null when the box holds
 * no strokes to go by (a scan, lettering). `exact`: only copies with the very
 * same strokes.
 */
export function strokeCount(page: StrokeIndex, box: { x: number; y: number; w: number; h: number }, exact = false): StrokeCount | null {
  const around = page.near(box.x, box.y, box.x + box.w, box.y + box.h);
  const boxed = strokesIn(around, box);
  const all = countFrom(page, boxed, exact);
  if (exact || (all && all.mine.length > 1)) return all;
  // Nothing like it: maybe the box caught a bit of the symbol next door. Try
  // without what hangs on to lines that leave the box.
  const kept = notPassing(boxed, around.filter((s) => !boxed.includes(s)));
  const length = (l: Seg[]) => l.reduce((n, s) => n + len(s), 0);
  const less = kept.length < boxed.length && length(kept) >= length(boxed) / 2 ? countFrom(page, kept, exact) : null;
  return less && less.mine.length >= KIND_MIN ? less : all;
}

/** `strokes` without those that join on to `out`, end to end. */
function notPassing(strokes: Seg[], out: Seg[]): Seg[] {
  const rest = new Set(strokes);
  const next = [...out];
  const meet = (ax: number, ay: number, bx: number, by: number) => Math.hypot(ax - bx, ay - by) < OFF;
  while (next.length) {
    const o = next.pop()!;
    for (const s of rest)
      if (meet(s.x0, s.y0, o.x0, o.y0) || meet(s.x0, s.y0, o.x1, o.y1) || meet(s.x1, s.y1, o.x0, o.y0) || meet(s.x1, s.y1, o.x1, o.y1)) {
        rest.delete(s);
        next.push(s);
      }
  }
  return [...rest];
}

function countFrom(page: StrokeIndex, boxed: Seg[], exact: boolean): StrokeCount | null {
  if (boxed.length < 3 || boxed.length > MAX_STROKES) return null;
  const xs = boxed.flatMap((s) => [s.x0, s.x1]);
  const ys = boxed.flatMap((s) => [s.y0, s.y1]);
  const [mx, my] = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
  const [hw, hh] = [(Math.max(...xs) - Math.min(...xs)) / 2, (Math.max(...ys) - Math.min(...ys)) / 2];
  // A hatched example is looked for by its outline.
  const core = withoutHatch(boxed.map((s) => toLine(s, mx, my))).rest;
  if (core.length < 3 || core.reduce((n, e) => n + e.l, 0) < 4) return null;

  const places = placesOf(page, core, hw, hh);
  const copies = copiesAt(page, places, core, hw, hh);
  const me = copies.find((c) => Math.hypot(c.x - mx, c.y - my) < 1);
  if (!me) return null;
  const kinds = kindsOf(copies, me);
  let mine = kinds[0];
  let shared: Line[] | null = null;
  if (!exact) {
    const fixture = core.length >= FIXTURE_STROKES && core.reduce((n, e) => n + e.l, 0) >= FIXTURE_LENGTH;
    if (copies.length >= (fixture ? FIXTURE_MIN : VARIED_MIN) && kinds.length > copies.length / 2) {
      // Partly there counts partly: a diagonal ends sooner at a bigger ring.
      const lack = (e: Line) => places.reduce((n, p) => n + lacking(page, p, [e], hw, hh), 0) / places.length;
      shared = core.filter((e) => lack(e) <= e.l * 0.5);
      if (shared.length < 3) shared = null;
    } else if (mine.length < KIND_MIN) {
      // One of a kind: most likely the usual symbol with something over it.
      const usual = kinds.filter((k) => k.length >= KIND_MIN && holds(me, k[0])).sort((p, q) => q[0].length - p[0].length)[0];
      if (usual) mine = [...usual, ...mine];
    }
  }
  const model: Model = { core, hw, hh, rep: mine[0], shared };
  return { ...sorted(page, places, copies, kinds, mine, model), model };
}

/** The same symbol on another sheet. */
export function strokeCountOn(page: StrokeIndex, model: Model): Omit<StrokeCount, 'model'> {
  const places = placesOf(page, model.core, model.hw, model.hh);
  const copies = copiesAt(page, places, model.core, model.hw, model.hh);
  const kinds = kindsOf(copies, model.rep);
  return sorted(page, places, copies, kinds, kinds[0], model);
}

/** Sorted into kinds, those like `first` first (maybe none), then by number. */
function kindsOf(copies: Copy[], first: Copy): Copy[][] {
  const kinds: { rep: Copy; copies: Copy[] }[] = [{ rep: first, copies: [] }];
  for (const c of copies) {
    const k = kinds.find((k) => alike(k.rep, c));
    if (k) k.copies.push(c);
    else kinds.push({ rep: c, copies: [c] });
  }
  const [mine, ...rest] = kinds.map((k) => k.copies);
  return [mine, ...rest.sort((p, q) => q.length - p.length)];
}

/** Length of `lines` that isn't drawn at a place. */
function lacking(page: StrokeIndex, p: Place, lines: Line[], hw: number, hh: number): number {
  const [w, h] = sizeAt(p.f, hw, hh);
  return missing(lines, FACINGS[p.f], page.near(p.x - w, p.y - h, p.x + w, p.y + h).map((o) => toLine(o, p.x, p.y)), Infinity);
}

function sorted(page: StrokeIndex, places: Place[], copies: Copy[], kinds: Copy[][], mine: Copy[], { shared, hw, hh }: Model) {
  const most = shared ? shared.reduce((n, e) => n + e.l, 0) * VARIED_LACK : 0;
  const all = shared ? copies.filter((_, i) => lacking(page, places[i], shared, hw, hh) <= most) : mine;
  const others = kinds.map((k) => k.filter((c) => !all.includes(c))).filter((k) => k.length);
  return { mine: spots(all), others: others.map(spots) };
}
