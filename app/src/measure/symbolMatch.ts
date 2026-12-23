/**
 * Symbol counting: find every copy of one symbol on a page raster.
 *
 * The user boxes one example. Both the page and the example are reduced to
 * ink / no-ink, downsampled so the example fits about 32×32 cells (OR-pooled,
 * so thin lines survive), and bit-packed in 32-bit words. Every position is
 * then scored with XOR-style popcounts in 8 orientations (door swings face
 * every way). Tolerant to ±1 downsampled pixel of misalignment: a template
 * pixel counts as matched if the page has ink within 1 px, and vice versa.
 *
 *   score = the worse of: share of the example's ink with no page ink nearby,
 *           share of the page window's ink with no example ink nearby.
 * Both must be small — a wall lined up with a door's leaf explains the leaf
 * but not the swing arc, so it fails the first.               0 = perfect
 */

export interface RasterLike {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

/** A page already reduced to ink (1) / no ink (0): a quarter of the memory,
 *  so a big sheet can be searched at a sharper scale. */
export interface InkRaster {
  ink: Uint8Array;
  width: number;
  height: number;
}

export interface SymbolMatch {
  /** Centre, raster pixels. */
  x: number;
  y: number;
  /** 0 = identical; matches are kept up to the threshold. */
  score: number;
}

export interface FindOptions {
  /** Max score kept (default 0.15). Lower = stricter. */
  threshold?: number;
  /** Weight of the worst 3×3 region in the score (default 0.6). The whole
   *  window can match well while one region doesn't — an X where the example
   *  has text — so each region must match too. 0 = whole window only. */
  cellWeight?: number;
  /** Safety cap on results (default 500). */
  maxMatches?: number;
}

const INK = 160;
const MAX_T = 32;
/** …and no side longer than this: a strip light shrunk to fit 32 is two cells
 *  wide, and every line on the sheet looks like it. */
const MAX_SIDE = 128;

function popcount(v: number): number {
  v = v - ((v >>> 1) & 0x55555555);
  v = (v & 0x33333333) + ((v >>> 2) & 0x33333333);
  return (((v + (v >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
}

/** Ink map of a raster region (luminance below INK, ignoring transparent). */
export function inkOf(img: RasterLike | InkRaster, x0: number, y0: number, w: number, h: number): Uint8Array {
  const out = new Uint8Array(w * h);
  if ('ink' in img) {
    for (let y = 0; y < h; y++) {
      const o = (y0 + y) * img.width + x0;
      out.set(img.ink.subarray(o, o + w), y * w);
    }
    return out;
  }
  const d = img.data;
  const px = new Uint32Array(d.buffer, d.byteOffset, d.length >> 2);
  for (let y = 0; y < h; y++) {
    const row = (y0 + y) * img.width;
    for (let x = 0; x < w; x++) {
      if (px[row + x0 + x] === 0xffffffff) continue; // paper
      const i = (row + x0 + x) * 4;
      if (d[i + 3] > 40 && d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114 < INK) out[y * w + x] = 1;
    }
  }
  return out;
}

/** OR-pool a w×h map by f. */
function pool(m: Uint8Array, w: number, h: number, f: number): { m: Uint8Array; w: number; h: number } {
  if (f === 1) return { m, w, h };
  const W = Math.ceil(w / f);
  const H = Math.ceil(h / f);
  const out = new Uint8Array(W * H);
  for (let y = 0; y < h; y++) {
    const oy = ((y / f) | 0) * W;
    for (let x = 0; x < w; x++) if (m[y * w + x]) out[oy + ((x / f) | 0)] = 1;
  }
  return { m: out, w: W, h: H };
}

/** 3×3 dilation (separable: rows, then columns). */
function dilate(m: Uint8Array, w: number, h: number): Uint8Array {
  const row = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const o = y * w;
    for (let x = 0; x < w; x++)
      if (m[o + x] || (x > 0 && m[o + x - 1]) || (x < w - 1 && m[o + x + 1])) row[o + x] = 1;
  }
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const o = y * w;
    for (let x = 0; x < w; x++)
      if (row[o + x] || (y > 0 && row[o - w + x]) || (y < h - 1 && row[o + w + x])) out[o + x] = 1;
  }
  return out;
}

/** Pack rows into 32-bit words (bit j of word i = pixel 32i + j), with one
 *  spare word per row so a 32-bit window can always read word i+1. */
function packRows(m: Uint8Array, w: number, h: number): { words: Uint32Array; stride: number } {
  const stride = Math.ceil(w / 32) + 1;
  const words = new Uint32Array(stride * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) if (m[y * w + x]) words[y * stride + (x >>> 5)] |= 1 << (x & 31);
  return { words, stride };
}

interface Coarse {
  w: number;
  h: number;
  /** 32-bit words per row. */
  n: number;
  rows: Uint32Array; // ink, n words a row
  dil: Uint32Array; // dilated ink
  ink: number;
}

interface Fine {
  w: number;
  h: number;
  /** Ink pixel coordinates, and which 3×3 cell each falls in. */
  xs: Int32Array;
  ys: Int32Array;
  cell: Uint8Array;
  /** Ink per cell. */
  cellInk: Float64Array;
  dil: Uint8Array;
}

/** 3×3 cell of pixel (x, y) in a w×h window. */
const cellAt = (x: number, y: number, w: number, h: number) => ((y * 3) / h | 0) * 3 + ((x * 3) / w | 0);

function coarseFrom(m: Uint8Array, w: number, h: number): Coarse {
  const d = dilate(m, w, h);
  const n = Math.ceil(w / 32);
  const rows = new Uint32Array(h * n);
  const dil = new Uint32Array(h * n);
  let ink = 0;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      if (m[y * w + x]) {
        rows[y * n + (x >>> 5)] |= 1 << (x & 31);
        ink++;
      }
      if (d[y * w + x]) dil[y * n + (x >>> 5)] |= 1 << (x & 31);
    }
  return { w, h, n, rows, dil, ink };
}

function fineFrom(m: Uint8Array, w: number, h: number): Fine {
  let n = 0;
  for (let i = 0; i < m.length; i++) n += m[i];
  const xs = new Int32Array(n);
  const ys = new Int32Array(n);
  const cell = new Uint8Array(n);
  const cellInk = new Float64Array(9);
  let k = 0;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (m[y * w + x]) {
        xs[k] = x;
        ys[k] = y;
        cell[k] = cellAt(x, y, w, h);
        cellInk[cell[k++]]++;
      }
  return { w, h, xs, ys, cell, cellInk, dil: dilate(m, w, h) };
}

type Map2 = { m: Uint8Array; w: number; h: number };

/** The 8 orientations (4 rotations × mirror), duplicates removed. */
function orientations(src: Map2): Map2[] {
  const out: Map2[] = [];
  const seen = new Set<string>();
  const rot = (s: Map2): Map2 => {
    const r = new Uint8Array(s.w * s.h);
    for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) r[x * s.h + (s.h - 1 - y)] = s.m[y * s.w + x];
    return { m: r, w: s.h, h: s.w };
  };
  const flip = (s: Map2): Map2 => {
    const r = new Uint8Array(s.w * s.h);
    for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) r[y * s.w + (s.w - 1 - x)] = s.m[y * s.w + x];
    return { m: r, w: s.w, h: s.h };
  };
  for (const base of [src, flip(src)]) {
    let cur = base;
    for (let k = 0; k < 4; k++) {
      const key = `${cur.w}x${cur.h}:${cur.m.join('')}`;
      if (!seen.has(key)) {
        seen.add(key);
        out.push(cur);
      }
      cur = rot(cur);
    }
  }
  return out;
}

/** The boxed area trimmed to its ink (raster pixels), or null when there's
 *  next to nothing in it. */
export function trimToInk(
  from: RasterLike | InkRaster,
  rect: { x: number; y: number; w: number; h: number },
): { x: number; y: number; w: number; h: number } | null {
  const rx = Math.max(0, Math.floor(rect.x));
  const ry = Math.max(0, Math.floor(rect.y));
  const rw = Math.min(from.width - rx, Math.ceil(rect.w));
  const rh = Math.min(from.height - ry, Math.ceil(rect.h));
  if (rw < 3 || rh < 3) return null;
  const box = inkOf(from, rx, ry, rw, rh);
  let minX = rw, minY = rh, maxX = -1, maxY = -1, total = 0;
  for (let y = 0; y < rh; y++)
    for (let x = 0; x < rw; x++)
      if (box[y * rw + x]) {
        total++;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
  if (total < 6) return null;
  return { x: rx + minX, y: ry + minY, w: maxX - minX + 1, h: maxY - minY + 1 };
}

/** Most coarse candidates re-scored at full resolution. */
const MAX_CANDIDATES = 4000;

/**
 * Find copies of the symbol inside `rect` (raster pixels) across the whole
 * raster. The example itself is always among the results.
 *
 * Two passes: a coarse, bit-packed scan of the downsampled page finds
 * candidates with a loose threshold (±1 cell of slack is ±f pixels); each
 * candidate is then re-scored at full resolution with ±1 px of slack, which
 * is what tells a circle tag from a hexagon tag.
 *
 * `from` is the sheet the example is on when that isn't the one searched
 * (both drawn at the same scale); the example is then not in the results.
 */
export function findSymbols(
  img: RasterLike | InkRaster,
  rect: { x: number; y: number; w: number; h: number },
  opts: FindOptions = {},
  from: RasterLike | InkRaster = img,
): SymbolMatch[] {
  const threshold = opts.threshold ?? 0.15;
  const maxMatches = opts.maxMatches ?? 500;
  const W = img.width;
  const H = img.height;
  const trimmed = trimToInk(from, rect);
  if (!trimmed) return [];
  const { x: tx, y: ty, w: tw, h: th } = trimmed;
  const f = Math.max(1, Math.ceil(Math.sqrt(tw * th) / MAX_T), Math.ceil(Math.max(tw, th) / MAX_SIDE));

  // Full-resolution page ink (+ its dilation) for the fine pass.
  const full = 'ink' in img ? img.ink : inkOf(img, 0, 0, W, H);
  const fullDil = dilate(full, W, H);

  // Downsampled page, aligned to the example's corner so the example's own
  // cells line up exactly (other copies land within ±1 cell).
  const ox = tx % f;
  const oy = ty % f;
  const PW = Math.ceil((W - ox) / f);
  const PH = Math.ceil((H - oy) / f);
  const page = new Uint8Array(PW * PH);
  for (let y = oy; y < H; y++) {
    const o = (((y - oy) / f) | 0) * PW;
    for (let x = ox; x < W; x++) if (full[y * W + x]) page[o + (((x - ox) / f) | 0)] = 1;
  }
  const P = packRows(page, PW, PH);
  const PD = packRows(dilate(page, PW, PH), PW, PH);
  // Integral image of page ink, for the ink-count prefilter.
  const W1 = PW + 1;
  const integ = new Uint32Array(W1 * (PH + 1));
  for (let y = 0; y < PH; y++) {
    let run = 0;
    for (let x = 0; x < PW; x++) {
      run += page[y * PW + x];
      integ[(y + 1) * W1 + x + 1] = integ[y * W1 + x + 1] + run;
    }
  }
  const inkIn = (x: number, y: number, w: number, h: number) =>
    integ[(y + h) * W1 + x + w] - integ[y * W1 + x + w] - integ[(y + h) * W1 + x] + integ[y * W1 + x];

  const temps = orientations({ m: inkOf(from, tx, ty, tw, th), w: tw, h: th }).map((o) => ({
    coarse: coarseFrom(pool(o.m, o.w, o.h, f).m, Math.ceil(o.w / f), Math.ceil(o.h / f)),
    fine: fineFrom(o.m, o.w, o.h),
  }));

  const read = (words: Uint32Array, stride: number, x: number, y: number, mask: number) => {
    const i = y * stride + (x >>> 5);
    const s = x & 31;
    const v = s === 0 ? words[i] : (words[i] >>> s) | (words[i + 1] << (32 - s));
    return (v & mask) >>> 0;
  };

  // ---- pass 1: coarse candidates ----
  const loose = Math.min(0.45, threshold * 1.75 + 0.05);
  const cands: { k: number; x: number; y: number; score: number }[] = [];
  temps.forEach(({ coarse: t }, k) => {
    const last = t.w % 32 === 0 ? 0xffffffff : (1 << t.w % 32) - 1;
    const lo = t.ink * 0.5;
    const hi = t.ink * 2;
    for (let y = 0; y + t.h <= PH; y++) {
      for (let x = 0; x + t.w <= PW; x++) {
        const pInk = inkIn(x, y, t.w, t.h);
        if (pInk < lo || pInk > hi) continue;
        const budgetT = loose * t.ink;
        const budgetP = loose * pInk;
        let missT = 0;
        let missP = 0;
        for (let r = 0; r < t.h && missT <= budgetT && missP <= budgetP; r++) {
          for (let q = 0; q < t.n; q++) {
            const mask = q === t.n - 1 ? last : 0xffffffff;
            const pRow = read(P.words, P.stride, x + q * 32, y + r, mask);
            const pdRow = read(PD.words, PD.stride, x + q * 32, y + r, mask);
            missT += popcount(t.rows[r * t.n + q] & ~pdRow);
            missP += popcount(pRow & ~t.dil[r * t.n + q]);
          }
        }
        if (missT > budgetT || missP > budgetP) continue;
        cands.push({ k, x, y, score: Math.max(missT / t.ink, missP / pInk) });
      }
    }
  });
  cands.sort((a, b) => a.score - b.score);
  if (cands.length > MAX_CANDIDATES) cands.length = MAX_CANDIDATES;
  // The example itself always counts, however crowded the page.
  if (from === img) cands.push({ k: 0, x: (tx - ox) / f, y: (ty - oy) / f, score: 0 });

  // ---- pass 2: full-resolution score, best offset within ±f px ----
  const cellWeight = opts.cellWeight ?? 0.6;
  const missTC = new Float64Array(9);
  const pInkC = new Float64Array(9);
  const missPC = new Float64Array(9);
  const fineScore = (t: Fine, X: number, Y: number): number => {
    if (X < 0 || Y < 0 || X + t.w > W || Y + t.h > H) return Infinity;
    const n = t.xs.length;
    const budgetT = threshold * n;
    let missT = 0;
    missTC.fill(0);
    pInkC.fill(0);
    missPC.fill(0);
    for (let i = 0; i < n; i++) {
      if (!fullDil[(Y + t.ys[i]) * W + X + t.xs[i]]) {
        if (++missT > budgetT) return Infinity;
        missTC[t.cell[i]]++;
      }
    }
    let pInk = 0;
    let missP = 0;
    for (let r = 0; r < t.h; r++) {
      const o = (Y + r) * W + X;
      const to = r * t.w;
      const rowCell = ((r * 3) / t.h | 0) * 3;
      for (let c = 0; c < t.w; c++)
        if (full[o + c]) {
          const k = rowCell + ((c * 3) / t.w | 0);
          pInk++;
          pInkC[k]++;
          if (!t.dil[to + c]) {
            missP++;
            missPC[k]++;
          }
        }
    }
    if (pInk === 0) return Infinity;
    let s = Math.max(missT / n, missP / pInk);
    if (cellWeight > 0) {
      // Per region, against at least an average region's ink, so a region
      // with a few stray pixels can't dominate.
      const floorT = n / 9;
      const floorP = pInk / 9;
      let worst = 0;
      for (let k = 0; k < 9; k++) {
        const r = Math.max(missTC[k] / Math.max(t.cellInk[k], floorT), missPC[k] / Math.max(pInkC[k], floorP));
        if (r > worst) worst = r;
      }
      s = Math.max(s, cellWeight * worst);
    }
    return s <= threshold ? s : Infinity;
  };
  const found: { x: number; y: number; score: number; w: number; h: number }[] = [];
  const seen = new Set<number>();
  for (const c of cands) {
    const t = temps[c.k].fine;
    const X0 = ox + c.x * f;
    const Y0 = oy + c.y * f;
    let best = Infinity;
    let bx = 0;
    let by = 0;
    for (let dy = -f; dy <= f; dy++)
      for (let dx = -f; dx <= f; dx++) {
        const key = ((Y0 + dy) * W + X0 + dx) * 8 + c.k;
        if (seen.has(key)) continue;
        seen.add(key);
        const s = fineScore(t, X0 + dx, Y0 + dy);
        if (s < best) {
          best = s;
          bx = X0 + dx;
          by = Y0 + dy;
        }
      }
    if (best !== Infinity) found.push({ x: bx + t.w / 2, y: by + t.h / 2, score: best, w: t.w, h: t.h });
  }

  // Best first; keep one per symbol: a match lying mostly on a better one is
  // the same symbol. (Long symbols can stand side by side.)
  found.sort((a, b) => a.score - b.score);
  const kept: typeof found = [];
  for (const c of found) {
    if (kept.some((k) => Math.abs(k.x - c.x) < (k.w + c.w) * 0.375 && Math.abs(k.y - c.y) < (k.h + c.h) * 0.375)) continue;
    kept.push(c);
    if (kept.length >= maxMatches) break;
  }
  return kept.map(({ x, y, score }) => ({ x, y, score }));
}

/** Most pixels in a page raster for counting (a 42×30 in. sheet at 3 px per
 *  point), and when the sheet is a scan. */
const MAX_PAGE_PX = 60_000_000;
const MAX_SCAN_PX = 110_000_000;

/**
 * Raster scale (pixels per page point) to count a symbol at: sharp enough
 * that the example spans ~96 px. Tags on real sheets are 10–15 points; at
 * half this sharpness the ±1 px tolerance took "FD" for "WC". A scan is drawn
 * at one sharpness for every symbol (about its own pixels), so it is drawn
 * only once.
 */
export function countRasterScale(boxW: number, boxH: number, pageW: number, pageH: number, scanned = false): number {
  if (scanned) return Math.max(0.5, Math.min(4, Math.sqrt(MAX_SCAN_PX / (pageW * pageH))));
  const side = Math.max(4, Math.max(boxW, boxH));
  const cap = Math.sqrt(MAX_PAGE_PX / (pageW * pageH));
  // A long, thin symbol (a strip light) still needs its line weight to show.
  const want = Math.max(96 / side, side <= 200 ? 2.5 : 0);
  return Math.max(0.5, Math.min(want, cap, 4));
}
