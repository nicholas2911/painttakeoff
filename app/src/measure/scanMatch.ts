import { trimToInk, type InkRaster } from './symbolMatch';

/**
 * Count's look at a scan. Every copy is the same drawing, but on paper: a
 * pixel off here and there, speckled, with walls, wires and notes across it.
 * So a copy is judged by two separate questions, each asked of whole strokes
 * and not of stray pixels:
 *
 *   lacks – is any of the example's ink not there? (never, for a copy)
 *   adds  – is there more on it than on the example? A line passing through is
 *           only passing; one that stops at the symbol makes it another kind
 *           (the slash through an outlet).
 *
 * Everything is in raster pixels.
 */
export interface PictureCount {
  mine: Spot[];
  /** Nearly the same, sorted into kinds, the commonest first. */
  others: Spot[][];
}
interface Spot {
  x: number;
  y: number;
}

/** The example is worked on at most this big (root of its area). */
const FINE = 110;
/** …and is about this many cells in the first, rough look. */
const ROUGH = 18;
/** Points of the example tried at every place on the sheet; a quarter of them
 *  missing and it's no copy. */
const TRIES = 32;
/** Most rough finds looked at closely. */
const MAX_CLOSE = 6000;
/** Look this far round the box (share of its short side). */
const ROUND = 0.4;
/** Share of the example's ink a copy may lack, and may have added… */
const LACKS = 0.06;
const ADDS = 0.05;
/** …but not both: a bit gone here and a bit more there is another number. */
const SWAP = 0.01;
/** …and may lack when hardly another copy has the same: the end of a wire that
 *  was in the box. */
const LACKS_ONCE = 0.09;
/** Lacking more than this it isn't even a look-alike… */
const UNLIKE = 0.3;
/** …and it isn't worth showing. Ink all over it counts too: a patch of
 *  hatching or a big letter has every line one could ask for. */
const SHOWN = 0.25;
/** …nor is one with this much more on it (alone, or as a kind). */
const ODD = 0.6;
const CROWDED = 1;
/** What makes a difference, both pictures slightly out of focus (of 81)… */
const BLUR_OFF = 34;
/** …and in how dark it is around there (0–1), for hatching a scan closed up. */
const SHADE_OFF = 0.2;
const SHADE_R = 4;

interface Pic {
  m: Uint8Array;
  w: number;
  h: number;
}

/** The example, facing one of the 8 ways. */
interface Face {
  w: number;
  h: number;
  /** Its ink. */
  xs: Int16Array;
  ys: Int16Array;
  /** A few of its ink points, spread out. */
  few: Int32Array;
  /** Its outline: points just on it and just off it (x, y, on). */
  rim: Int16Array;
  /** The next three take in the surroundings (`pad` all round). */
  own: Uint8Array;
  soft: Uint8Array;
  dark: Float32Array;
  /** Paper in the box, in pixels. */
  blank: number;
}

interface Place {
  k: number;
  x: number;
  y: number;
}

interface Copy extends Place {
  lacks: number;
  adds: number;
  /** How full its paper is of what only passes through (0–1). */
  through: number;
  /** All that is added is beside it, or drawn thinner. */
  behind: boolean;
  /** Smaller is a better copy. */
  off: number;
  /** What is different, in the example's own facing: 1 lacks, 2 adds. */
  diff: Uint8Array;
}

/** The example's size and pen, for what counts as a stroke. */
interface Kind {
  bw: number;
  bh: number;
  pad: number;
  pen: number;
  speck: number;
  core: number;
}

/** Copies of what is in `rect` (pixels of `from`) on `img`, both drawn at the
 *  same scale. `loose`: 1 is normal, more finds more. */
export function countInPicture(img: InkRaster, rect: { x: number; y: number; w: number; h: number }, loose = 1, from = img): PictureCount {
  const trimmed = trimToInk(from, rect);
  if (!trimmed) return { mine: [], others: [] };
  const g = Math.max(1, Math.round(Math.sqrt(trimmed.w * trimmed.h) / FINE));
  const page = smaller(img, g);
  const home = smaller(from, g);
  const [x0, y0] = [Math.floor(trimmed.x / g), Math.floor(trimmed.y / g)];
  const all = cut(home, x0, y0, Math.ceil((trimmed.x + trimmed.w) / g) - x0, Math.ceil((trimmed.y + trimmed.h) / g) - y0);
  const pen = penOf(all);
  const speck = Math.max(3, pen * pen * 0.2);
  // Without the dust, which would make the box bigger than the symbol.
  const solid = blobs(all.m, all.w, all.h).filter((b) => b.length >= speck).map((b) => reach(b, all.w));
  if (!solid.length) return { mine: [], others: [] };
  const bx = x0 + Math.min(...solid.map((r) => r.x0));
  const by = y0 + Math.min(...solid.map((r) => r.y0));
  const bw = x0 + Math.max(...solid.map((r) => r.x1)) + 1 - bx;
  const bh = y0 + Math.max(...solid.map((r) => r.y1)) + 1 - by;
  const pad = Math.max(3, Math.round(Math.min(bw, bh) * ROUND));

  const around = cut(home, bx - pad, by - pad, bw + 2 * pad, bh + 2 * pad);
  const box = cut(home, bx, by, bw, bh);
  const size: Kind = { bw, bh, pad, pen, speck, core: pen >= 4 ? 3 : pen >= 1.9 ? 2 : 1 };
  for (const b of blobs(box.m, bw, bh)) if (b.length < speck) for (const i of b) box.m[i] = 0;

  let faces = facesOf(box, around, pad);
  if (!faces.length) return { mine: [], others: [] };
  const places = settle(page, faces, search(page, faces), size);
  let copies = judgeAll(page, faces, places, size);

  // Some of the surroundings may have come along in the box (a wall, half a
  // letter, a room name behind it).
  const alike = copies.filter((c) => c.adds < 0.3 && c.lacks < UNLIKE).slice(0, 80);
  if (alike.length >= 4 && dropStrays(box, alike, size, cutThrough(around, rect, g, bx, by, size))) {
    faces = facesOf(box, around, pad);
    if (!faces.length) return { mine: [], others: [] };
    copies = judgeAll(page, faces, places, size);
  }

  const whole = (c: Copy) => c.lacks <= LACKS * loose;
  const swapped = (c: Copy) => !c.behind && Math.min(c.lacks, c.adds) > SWAP * loose;
  const same = (c: Copy) => whole(c) && c.adds <= ADDS * loose && !swapped(c);
  const mine = copies.filter(same);
  const kinds: Copy[][] = [];
  for (const c of copies) {
    if (same(c) || c.lacks > SHOWN || c.adds > CROWDED || c.lacks + c.through > SHOWN * 1.4) continue;
    const kind = kinds.find((l) => l.slice(0, 5).some((q) => sameKind(q, c, size)));
    if (kind) kind.push(c);
    else kinds.push([c]);
  }
  // What one or two copies have on top may be a note or a door behind them, or
  // a stroke of their own (a slash): that is for the user to say.
  const odd = kinds.filter((l) => l.length <= 2 && l.every((c) => c.lacks <= LACKS_ONCE * loose && c.adds <= ADDS * loose && !swapped(c)));
  mine.push(...odd.flat());
  // The real kinds first, then the odd ones, the nearest first.
  const others = [
    ...kinds.filter((l) => l.length > 2).sort((a, b) => b.length - a.length),
    ...kinds.filter((l) => l.length <= 2 && !odd.includes(l) && l[0].adds <= ODD),
  ];
  const spot = (c: Copy): Spot => ({ x: (c.x + faces[c.k].w / 2) * g, y: (c.y + faces[c.k].h / 2) * g });
  return { mine: mine.map(spot), others: others.map((l) => l.map(spot)) };
}

// ---- pictures ----

const kept = new WeakMap<Uint8Array, Map<string, unknown>>();
/** Work done once for a sheet, kept as long as its picture is. */
function once<T>(of: Uint8Array, what: string, make: () => T): T {
  let m = kept.get(of);
  if (!m) kept.set(of, (m = new Map()));
  if (!m.has(what)) m.set(what, make());
  return m.get(what) as T;
}

const smaller = (img: InkRaster, g: number): Pic => once(img.ink, `pool${g}`, () => pool({ m: img.ink, w: img.width, h: img.height }, g));

/** f × f pixels to one: ink when any of them is. */
function pool(p: Pic, f: number): Pic {
  if (f <= 1) return p;
  const w = Math.ceil(p.w / f);
  const h = Math.ceil(p.h / f);
  const m = new Uint8Array(w * h);
  const col = Int32Array.from({ length: p.w }, (_, x) => (x / f) | 0);
  for (let y = 0; y < p.h; y++) {
    const o = ((y / f) | 0) * w;
    const r = y * p.w;
    for (let x = 0; x < p.w; x++) if (p.m[r + x]) m[o + col[x]] = 1;
  }
  return { m, w, h };
}

/** Ink a pixel fatter all round. */
function widen({ m, w, h }: Pic): Pic {
  const row = new Uint8Array(w * h);
  for (let y = 0, o = 0; y < h; y++)
    for (let x = 0; x < w; x++, o++)
      if (m[o]) {
        row[o] = 1;
        if (x > 0) row[o - 1] = 1;
        if (x < w - 1) row[o + 1] = 1;
      }
  const out = new Uint8Array(w * h);
  for (let y = 0, o = 0; y < h; y++)
    for (let x = 0; x < w; x++, o++)
      if (row[o]) {
        out[o] = 1;
        if (y > 0) out[o - w] = 1;
        if (y < h - 1) out[o + w] = 1;
      }
  return { m: out, w, h };
}

/** Facing k: k & 4 mirrored first, then k & 3 quarter turns. */
function face(p: Pic, k: number): Pic {
  let { m, w, h } = p;
  if (k & 4) {
    const r = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) r[y * w + (w - 1 - x)] = m[y * w + x];
    m = r;
  }
  for (let q = k & 3; q > 0; q--) {
    const r = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) r[x * h + (h - 1 - y)] = m[y * w + x];
    m = r;
    [w, h] = [h, w];
  }
  return { m, w, h };
}

/** Undo `face`. */
function unface(p: Pic, k: number): Pic {
  const back = face(p, (4 - (k & 3)) & 3);
  return k & 4 ? face(back, 4) : back;
}

/** A part of a picture; paper beyond its edge. */
function cut(p: Pic, x0: number, y0: number, w: number, h: number): Pic {
  const m = new Uint8Array(w * h);
  const from = Math.max(0, -x0);
  const to = Math.min(w, p.w - x0);
  if (to > from) for (let y = Math.max(0, -y0); y < h && y0 + y < p.h; y++) m.set(p.m.subarray((y0 + y) * p.w + x0 + from, (y0 + y) * p.w + x0 + to), y * w + from);
  return { m, w, h };
}

/** Out of focus by about a pixel: 0 (paper) to 81 (ink all round). */
function soft({ m, w, h }: Pic): Uint8Array {
  let a = m;
  for (let k = 0; k < 2; k++) {
    const r = new Uint8Array(w * h);
    for (let y = 0, o = 0; y < h; y++) for (let x = 0; x < w; x++, o++) r[o] = a[o] + (x > 0 ? a[o - 1] : 0) + (x < w - 1 ? a[o + 1] : 0);
    const c = new Uint8Array(w * h);
    for (let y = 0, o = 0; y < h; y++) for (let x = 0; x < w; x++, o++) c[o] = r[o] + (y > 0 ? r[o - w] : 0) + (y < h - 1 ? r[o + w] : 0);
    a = c;
  }
  return a;
}

/** Share of ink within SHADE_R pixels. */
function darkness({ m, w, h }: Pic): Float32Array {
  const W = w + 1;
  const sum = new Uint32Array(W * (h + 1));
  for (let y = 0; y < h; y++) for (let x = 0, run = 0; x < w; x++) sum[(y + 1) * W + x + 1] = sum[y * W + x + 1] + (run += m[y * w + x]);
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const b = Math.max(0, y - SHADE_R) * W;
    const d = Math.min(h, y + SHADE_R + 1) * W;
    for (let x = 0; x < w; x++) {
      const a = Math.max(0, x - SHADE_R);
      const c = Math.min(w, x + SHADE_R + 1);
      out[y * w + x] = (sum[d + c] - sum[b + c] - sum[d + a] + sum[b + a]) / (((c - a) * (d - b)) / W);
    }
  }
  return out;
}

/** Pixels that hang together (within `gap`), as lists. */
function blobs(m: Uint8Array, w: number, h: number, gap = 1): number[][] {
  const seen = new Uint8Array(w * h);
  const out: number[][] = [];
  for (let i = 0; i < m.length; i++) {
    if (!m[i] || seen[i]) continue;
    const b = [i];
    seen[i] = 1;
    for (let q = 0; q < b.length; q++) {
      const x = b[q] % w;
      const y = (b[q] / w) | 0;
      for (let Y = Math.max(0, y - gap); Y <= Math.min(h - 1, y + gap); Y++)
        for (let X = Math.max(0, x - gap); X <= Math.min(w - 1, x + gap); X++) {
          const j = Y * w + X;
          if (m[j] && !seen[j]) {
            seen[j] = 1;
            b.push(j);
          }
        }
    }
    out.push(b);
  }
  return out;
}

/** How thick the lines are: of a picture, or of one blob in it. */
function penOf({ m, w, h }: Pic, blob?: number[]): number {
  let ink = 0;
  let edge = 0;
  const look = (i: number) => {
    const x = i % w;
    ink++;
    if (x === 0 || x === w - 1 || i < w || i >= w * (h - 1) || !m[i - 1] || !m[i + 1] || !m[i - w] || !m[i + w]) edge++;
  };
  if (blob) blob.forEach(look);
  else for (let i = 0; i < m.length; i++) if (m[i]) look(i);
  return Math.max(1, (2 * ink) / Math.max(1, edge));
}

/** Has the blob a solid n × n somewhere? A line a pixel off hasn't. */
function thick(m: Uint8Array, blob: number[], w: number, n: number): boolean {
  if (n < 2) return true;
  return blob.some((i) => {
    if ((i % w) + n > w) return false;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (!m[i + y * w + x]) return false;
    return true;
  });
}

const beside = (m: Uint8Array, o: number, w: number) => m[o - 1] | m[o + 1] | m[o - w] | m[o + w] | m[o - w - 1] | m[o - w + 1] | m[o + w - 1] | m[o + w + 1];

function ones(v: number): number {
  v -= (v >>> 1) & 0x55555555;
  v = (v & 0x33333333) + ((v >>> 2) & 0x33333333);
  return (((v + (v >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
}

/** Up to n of the points, each as far from the earlier ones as can be. */
function spread(pts: number[][], n: number): number[][] {
  const d = new Float64Array(pts.length).fill(Infinity);
  const out: number[][] = [];
  let at = 0;
  while (out.length < Math.min(n, pts.length)) {
    out.push(pts[at]);
    let next = 0;
    for (let i = 0; i < pts.length; i++) {
      d[i] = Math.min(d[i], (pts[i][0] - pts[at][0]) ** 2 + (pts[i][1] - pts[at][1]) ** 2);
      if (d[i] > d[next]) next = i;
    }
    at = next;
  }
  return out;
}

// ---- the example ----

function facesOf(box: Pic, around: Pic, pad: number): Face[] {
  const s: Pic = { m: soft(around), w: around.w, h: around.h };
  const out: Face[] = [];
  for (let k = 0; k < 8; k++) {
    const f = face(box, k);
    const inkAt = (x: number, y: number) => x >= 0 && y >= 0 && x < f.w && y < f.h && !!f.m[y * f.w + x];
    const xs: number[] = [];
    const ys: number[] = [];
    const rim: number[][] = [];
    const own = new Uint8Array((f.w + 2 * pad) * (f.h + 2 * pad));
    for (let y = 0; y < f.h; y++)
      for (let x = 0; x < f.w; x++) {
        const on = inkAt(x, y);
        if (on) {
          xs.push(x);
          ys.push(y);
          own[(y + pad) * (f.w + 2 * pad) + x + pad] = 1;
        }
        if (on !== inkAt(x - 1, y) || on !== inkAt(x + 1, y) || on !== inkAt(x, y - 1) || on !== inkAt(x, y + 1)) rim.push([x, y, on ? 1 : 0]);
      }
    if (xs.length < 6) return [];
    const some = <T>(l: T[], n: number) => (l.length <= n ? l : Array.from({ length: n }, (_, i) => l[Math.floor((i * l.length) / n)]));
    out.push({
      w: f.w,
      h: f.h,
      xs: Int16Array.from(xs),
      ys: Int16Array.from(ys),
      few: Int32Array.from(some([...xs.keys()], 90)),
      rim: Int16Array.from(some(rim, 260).flat()),
      own,
      soft: face(s, k).m,
      dark: darkness(face(around, k)),
      blank: f.w * f.h - xs.length,
    });
  }
  return out;
}

/** Ink that the user's box cuts through: it goes on somewhere else. */
function cutThrough(around: Pic, rect: { x: number; y: number; w: number; h: number }, g: number, bx: number, by: number, { bw, bh, pad }: Kind): Uint8Array {
  const out = new Uint8Array(bw * bh);
  const [x0, y0, x1, y1] = [rect.x / g - bx, rect.y / g - by, (rect.x + rect.w) / g - bx, (rect.y + rect.h) / g - by].map(Math.round);
  const ink = (x: number, y: number) => around.m[(y + pad) * around.w + x + pad];
  for (let y = 0; y < bh; y++)
    for (let x = 0; x < bw; x++)
      if ((x - x0 < 2 && ink(x - 3, y)) || (x1 - x <= 2 && ink(x + 3, y)) || (y - y0 < 2 && ink(x, y - 3)) || (y1 - y <= 2 && ink(x, y + 3))) out[y * bw + x] = 1;
  return out;
}

/** Take off the example what isn't the symbol, as its copies show. */
function dropStrays(box: Pic, copies: Copy[], { pad, pen, speck }: Kind, cutOff: Uint8Array): boolean {
  const { w, h } = box;
  const has = new Uint16Array(w * h);
  for (const c of copies) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (c.diff[(y + pad) * (w + 2 * pad) + x + pad] !== 1) has[y * w + x]++;
  const atEdge = (i: number) => i % w < 2 || i % w >= w - 2 || i < 2 * w || i >= (h - 2) * w;
  let any = false;
  const drop = (most: number, stray: (b: number[], lone: Pic) => boolean) => {
    const lone = { m: box.m.map((v, i) => (v && has[i] <= most ? 1 : 0)), w, h };
    for (const b of blobs(lone.m, w, h)) {
      if (b.length < speck || !stray(b, lone)) continue;
      for (const i of b) box.m[i] = 0;
      any = true;
    }
  };
  // Cut through by the box: it stays only when most copies have it too.
  drop(copies.length * 0.6, (b) => b.some((i) => cutOff[i]));
  // At the edge, and no other copy has it.
  drop(copies.length >= 10 ? 2 : 1, (b) => b.some(atEdge));
  // Drawn thinner than the symbol: a room name behind it.
  drop(copies.length * 0.25, (b, lone) => penOf(lone, b) <= pen * 0.7);
  return any;
}

// ---- the first look: everywhere on the sheet, roughly ----

/** The sheet, f × f pixels a cell and a bit each: its ink, and near its ink. */
const roughPage = (p: Pic, f: number) =>
  once(p.m, `rough${f}`, () => {
    const ink = pool(p, f);
    const { w, h } = ink;
    const stride = Math.ceil(w / 32) + 8;
    const pack = ({ m }: Pic) => {
      const bits = new Uint32Array(stride * h);
      for (let y = 0, o = 0; y < h; y++) for (let x = 0; x < w; x++, o++) if (m[o]) bits[y * stride + (x >>> 5)] |= 1 << (x & 31);
      return bits;
    };
    return { ink: pack(ink), near: pack(widen(ink)), stride, w, h };
  });

/** Every place where hardly any of TRIES points are missing: 32 places at
 *  once, a bit each, with the misses added up in binary. */
function search(page: Pic, faces: Face[]): Place[] {
  const f = Math.max(1, Math.round(Math.sqrt(faces[0].w * faces[0].h) / ROUGH));
  const { ink, near, stride, w: PW, h: PH } = roughPage(page, f);
  const found: (Place & { off: number })[] = [];
  const seen = new Set<string>();
  const cellOf = (x: number, y: number) => y * 4096 + x;
  faces.forEach((t, k) => {
    const cells = new Map<number, number>();
    for (let i = 0; i < t.xs.length; i++) {
      const c = cellOf((t.xs[i] / f) | 0, (t.ys[i] / f) | 0);
      cells.set(c, (cells.get(c) ?? 0) + 1);
    }
    const solid = [...cells].filter(([, n]) => n >= Math.min(2, f)).map(([c]) => c).sort((a, b) => a - b);
    const id = `${t.w},${solid.join()}`;
    if (!solid.length || seen.has(id)) return; // looks the same as another facing
    seen.add(id);
    const tw = Math.ceil(t.w / f);
    const th = Math.ceil(t.h / f);
    const wordOf = ([x, y]: number[]) => [y * stride + (x >>> 5), x & 31];
    // Far-apart points first, so blank paper is ruled out after a few.
    const pts = spread(solid.map((c) => [c % 4096, Math.floor(c / 4096)]), TRIES).map(wordOf);
    // Paper on the example is mostly paper on a copy too, or every blackened
    // or hatched patch would do.
    const blank: number[][] = [];
    for (let y = 0; y < Math.floor(t.h / f); y++)
      for (let x = 0; x < Math.floor(t.w / f); x++) {
        let free = true;
        for (let dy = -1; dy <= 1 && free; dy++) for (let dx = -1; dx <= 1 && free; dx++) free = !cells.has(cellOf(x + dx, y + dy));
        if (free) blank.push([x, y]);
      }
    const paper = spread(blank, 7).map(wordOf);

    const start = 8 - Math.min(8, Math.ceil(pts.length * 0.25)); // so that 8 always means out
    const [s0, s1, s2] = [1, 2, 4].map((b) => (start & b ? 0xffffffff : 0));
    const bin = Math.max(2, Math.floor(Math.min(tw, th) / 3));
    const best = new Map<number, { x: number; y: number; miss: number }>();
    for (let y = 0; y + th <= PH; y++)
      for (let i = 0; i * 32 <= PW - tw; i++) {
        const at = y * stride + i;
        let c0 = s0;
        let c1 = s1;
        let c2 = s2;
        let out = 0;
        for (let j = 0; j < pts.length; j++) {
          const o = at + pts[j][0];
          const s = pts[j][1];
          let carry = ~(s ? (near[o] >>> s) | (near[o + 1] << (32 - s)) : near[o]);
          let t0 = c0 & carry;
          c0 ^= carry;
          carry = t0;
          t0 = c1 & carry;
          c1 ^= carry;
          carry = t0;
          t0 = c2 & carry;
          c2 ^= carry;
          out |= t0;
          if (out === -1) break;
        }
        let live = ~out;
        if (live && paper.length >= 5) {
          let [p0, p1, p2] = [0, 0, 0];
          for (const [po, s] of paper) {
            const o = at + po;
            let carry = s ? (ink[o] >>> s) | (ink[o + 1] << (32 - s)) : ink[o];
            let t0 = p0 & carry;
            p0 ^= carry;
            carry = t0;
            t0 = p1 & carry;
            p1 ^= carry;
            p2 ^= t0;
          }
          live &= ~(p2 & (p0 | p1)); // 5 or more of them inked
        }
        while (live) {
          const b = 31 - Math.clz32(live & -live);
          live &= live - 1;
          const x = i * 32 + b;
          if (x + tw > PW) continue;
          const miss = ((c0 >>> b) & 1) + 2 * ((c1 >>> b) & 1) + 4 * ((c2 >>> b) & 1);
          const key = Math.floor(y / bin) * 65536 + Math.floor(x / bin);
          const was = best.get(key);
          if (!was || miss < was.miss) best.set(key, { x, y, miss });
        }
      }

    // The whole of it at those places, still in cells.
    const nw = Math.ceil(tw / 32);
    const has = new Uint32Array(th * nw);
    const by = new Uint32Array(th * nw);
    const set = (m: Uint32Array, x: number, y: number) => {
      if (x >= 0 && y >= 0 && x < tw && y < th) m[y * nw + (x >>> 5)] |= 1 << (x & 31);
    };
    for (const c of solid) set(has, c % 4096, Math.floor(c / 4096));
    for (const c of cells.keys()) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) set(by, (c % 4096) + dx, Math.floor(c / 4096) + dy);
    const last = tw % 32 ? (1 << (tw % 32)) - 1 : -1;
    const room = tw * th - by.reduce((n, v) => n + ones(v), 0);
    for (const b of best.values()) {
      const s = b.x & 31;
      let miss = 0;
      let extra = 0;
      for (let r = 0; r < th; r++)
        for (let q = 0; q < nw; q++) {
          const o = (b.y + r) * stride + (b.x >>> 5) + q;
          const i = r * nw + q;
          miss += ones(has[i] & ~(s ? (near[o] >>> s) | (near[o + 1] << (32 - s)) : near[o]));
          extra += ones((s ? (ink[o] >>> s) | (ink[o + 1] << (32 - s)) : ink[o]) & ~by[i] & (q === nw - 1 ? last : -1));
        }
      if (miss > solid.length * 0.3 || extra > room * 0.75) continue;
      found.push({ k, x: b.x * f, y: b.y * f, off: miss / solid.length + (0.35 * extra) / Math.max(solid.length, room) });
    }
  });
  return found.sort((a, b) => a.off - b.off).slice(0, MAX_CLOSE);
}

// ---- the close look ----

/** The exact place of each find, and at most 6 facings at any place. */
function settle({ m, w: W, h: H }: Pic, faces: Face[], finds: Place[], { bw, bh }: Kind): Place[] {
  const f = Math.max(1, Math.round(Math.sqrt(bw * bh) / ROUGH));
  const reach = Math.ceil(f * 1.5) + 1;
  const out: (Place & { off: number })[] = [];
  for (const c of finds) {
    const t = faces[c.k];
    let best = t.few.length * (UNLIKE + 0.05);
    let at: Spot | null = null;
    for (let dy = -reach; dy <= reach; dy++)
      for (let dx = -reach; dx <= reach; dx++) {
        const X = c.x + dx;
        const Y = c.y + dy;
        if (X < 1 || Y < 1 || X + t.w >= W || Y + t.h >= H) continue;
        let off = 0;
        for (let q = 0; q < t.few.length && off < best; q++) {
          const o = (Y + t.ys[t.few[q]]) * W + X + t.xs[t.few[q]];
          if (!m[o]) off += beside(m, o, W) ? 0.3 : 1;
        }
        if (off < best) {
          best = off;
          at = { x: X, y: Y };
        }
      }
    if (at) out.push({ k: c.k, ...at, off: best / t.few.length });
  }
  out.sort((a, b) => a.off - b.off);
  const bin = Math.max(4, Math.min(bw, bh) / 2);
  const here = new Map<number, number>(); // facings already there, a bit each
  return out.filter((c) => {
    const t = faces[c.k];
    const key = Math.floor((c.x + t.w / 2) / bin) * 65536 + Math.floor((c.y + t.h / 2) / bin);
    const before = here.get(key) ?? 0;
    here.set(key, before | (1 << c.k));
    return !(before & (1 << c.k)) && ones(before) < 6;
  });
}

/** Every place judged; the best facing for each symbol, best copies first. */
function judgeAll(page: Pic, faces: Face[], places: Place[], size: Kind): Copy[] {
  const { pad } = size;
  const list: Copy[] = [];
  for (const c of places) {
    const at = lineUp(page, faces[c.k], c.x, c.y);
    const j = at && judge(page, faces[c.k], at.x, at.y, size);
    if (j) list.push({ k: c.k, ...at, ...j });
  }
  list.sort((a, b) => a.off - b.off);
  const best: Copy[] = [];
  for (const c of list) {
    const t = faces[c.k];
    const taken = best.some((q) => {
      const u = faces[q.k];
      return Math.abs(q.x + u.w / 2 - c.x - t.w / 2) < (u.w + t.w) * 0.375 && Math.abs(q.y + u.h / 2 - c.y - t.h / 2) < (u.h + t.h) * 0.375;
    });
    if (!taken) best.push(c);
  }
  // Told in the example's own facing, to compare them.
  for (const c of best) c.diff = unface({ m: c.diff, w: faces[c.k].w + 2 * pad, h: faces[c.k].h + 2 * pad }, c.k).m;
  return best;
}

/** To the pixel: where the outline fits best. */
function lineUp({ m, w: W, h: H }: Pic, t: Face, X: number, Y: number): Spot | null {
  if (X < 3 || Y < 3 || X + t.w + 3 > W || Y + t.h + 3 > H) return null;
  let best = Infinity;
  let at: Spot = { x: X, y: Y };
  for (let r = 0; r <= 2; r++)
    for (let dy = -r; dy <= r; dy++)
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        let off = 0;
        for (let i = 0; i < t.rim.length && off < best; i += 3) if (m[(Y + dy + t.rim[i + 1]) * W + X + dx + t.rim[i]] !== t.rim[i + 2]) off += t.rim[i + 2] ? 2 : 1;
        if (off < best) {
          best = off;
          at = { x: X + dx, y: Y + dy };
        }
      }
  return at;
}

function judge(page: Pic, t: Face, X: number, Y: number, { pad, pen, speck, core }: Kind): Omit<Copy, 'k' | 'x' | 'y'> | null {
  const n = t.xs.length;
  let miss = 0;
  for (let i = 0; i < n; i++) {
    const o = (Y + t.ys[i]) * page.w + X + t.xs[i];
    if (!page.m[o] && !beside(page.m, o, page.w)) miss++;
  }
  if (miss > n * (UNLIKE + 0.05)) return null;

  const w = t.w + 2 * pad;
  const h = t.h + 2 * pad;
  const inBox = (i: number) => i % w >= pad && i % w < w - pad && i >= pad * w && i < (h - pad) * w;
  const here = cut(page, X - pad, Y - pad, w, h);
  const blur = soft(here);
  const dark = darkness(here);
  const less = new Uint8Array(w * h);
  const more = new Uint8Array(w * h);
  let any = 0;
  for (let i = 0; i < less.length; i++) {
    const d = blur[i] - t.soft[i];
    const s = dark[i] - t.dark[i];
    if (d > BLUR_OFF || (s > SHADE_OFF && d > 9 && inBox(i))) {
      more[i] = 1;
      any++;
    } else if (t.own[i] && (d < -BLUR_OFF || s < -SHADE_OFF)) less[i] = 1;
  }

  const diff = new Uint8Array(w * h);
  let lacks = 0;
  for (const b of blobs(less, w, h)) {
    if (b.length < speck || !thick(less, b, w, core)) continue;
    lacks += b.length;
    for (const i of b) diff[i] = 1;
  }
  let adds = 0;
  let through = 0;
  let behind = true;
  const extra = (any ? blobs(more, w, h, 2) : []).filter((b) => b.length >= speck).map((b) => ({ b, ...reach(b, w) }));
  const goesOn = extra.filter((e) => e.x0 < 2 || e.y0 < 2 || e.x1 >= w - 2 || e.y1 >= h - 2);
  const thin = 2 * pen + 2;
  for (const e of extra) {
    const { b } = e;
    if (!thick(more, b, w, core)) continue;
    const inside = b.reduce((k, i) => k + (inBox(i) ? 1 : 0), 0);
    // It goes on out of the picture: a line passing through. Where that runs
    // along a line of the symbol, only pieces of it show, between its two ends.
    const across = goesOn.filter((l) => l.y1 - l.y0 < thin && e.y0 >= l.y0 - 1 && e.y1 <= l.y1 + 1);
    const down = goesOn.filter((l) => l.x1 - l.x0 < thin && e.x0 >= l.x0 - 1 && e.x1 <= l.x1 + 1);
    if (
      goesOn.includes(e) ||
      (across.some((l) => l.x0 < 2) && across.some((l) => l.x1 >= w - 2)) ||
      (down.some((l) => l.y0 < 2) && down.some((l) => l.y1 >= h - 2))
    ) {
      through += inside;
      continue;
    }
    if (inside < b.length * 0.35) {
      // Beside it: part of it only when it is joined on.
      if (b.reduce((k, i) => k + (touches(t.own, i, w) ? 1 : 0), 0) < pen) continue;
    } else if (penOf({ m: more, w, h }, b) > pen * 0.7) behind = false;
    adds += b.length;
    for (const i of b) diff[i] = 2;
  }
  if (through > t.blank * 0.5) return null; // a blackened patch, not a line
  return { lacks: lacks / n, adds: adds / n, through: through / Math.max(1, t.blank), behind, diff, off: lacks / n + 0.5 * (adds / n) + (0.05 * any) / (w * h) + 0.02 * (miss / n) };
}

/** The box round a blob. */
function reach(b: number[], w: number): { x0: number; y0: number; x1: number; y1: number } {
  const r = { x0: w, y0: Infinity, x1: 0, y1: 0 };
  for (const i of b) {
    const x = i % w;
    const y = (i / w) | 0;
    r.x0 = Math.min(r.x0, x);
    r.x1 = Math.max(r.x1, x);
    r.y0 = Math.min(r.y0, y);
    r.y1 = Math.max(r.y1, y);
  }
  return r;
}

/** Is there any of `m` within 2 pixels of pixel i (not at the edge)? */
function touches(m: Uint8Array, i: number, w: number): boolean {
  for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (m[i + dy * w + dx]) return true;
  return false;
}

/** Do two look-alikes differ from the example in the same way? The example may
 *  look the same turned or mirrored, when its extras don't. */
function sameKind(a: Copy, b: Copy, { bw, bh, pad }: Kind): boolean {
  const w = bw + 2 * pad;
  const h = bh + 2 * pad;
  const found = (p: Uint8Array, q: Uint8Array) => {
    let n = 0;
    let hit = 0;
    for (let i = 0; i < p.length; i++) {
      if (!p[i]) continue;
      n++;
      const x = i % w;
      const y = (i / w) | 0;
      look: for (let Y = Math.max(0, y - 2); Y <= Math.min(h - 1, y + 2); Y++)
        for (let X = Math.max(0, x - 2); X <= Math.min(w - 1, x + 2); X++)
          if (q[Y * w + X] === p[i]) {
            hit++;
            break look;
          }
    }
    return n ? hit / n : 1;
  };
  const much = (c: Copy) => c.lacks + c.adds;
  if (Math.max(much(a), much(b)) > 2.5 * Math.min(much(a), much(b)) + 0.05) return false;
  for (let k = 0; k < 8; k++) {
    const t = k ? face({ m: b.diff, w, h }, k) : { m: b.diff, w, h };
    if (t.w === w && found(a.diff, t.m) >= 0.6 && found(t.m, a.diff) >= 0.6) return true;
  }
  return false;
}
