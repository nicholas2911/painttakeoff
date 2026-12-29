import type { PDFPageProxy } from 'pdfjs-dist';
import type { Measurement } from '../measure/measureStore';
import { pageWords, type PageWord } from './countText';

/**
 * What is different between two versions of a sheet. Both are drawn, lined
 * up (the new one often sits a little over), and compared dot by dot; the
 * letters are compared as text as well, since "2x6" and "2x8" look much the
 * same as dots.
 *
 * Places are in page points of the new sheet, origin top-left.
 */
export interface Spot {
  x: number;
  y: number;
  w: number;
  h: number;
  /** Lines only there now, only there before, or both. */
  kind: 'new' | 'gone' | 'both';
  /** Words that were there, and that are there now. */
  was: string[];
  now: string[];
}

export interface SheetChanges {
  /** How far the drawing moved on the paper. */
  dx: number;
  dy: number;
  spots: Spot[];
  /** Nearly everything is different: another drawing, or a scan. */
  all?: boolean;
  /** Printed at another size: what was measured doesn't fit it. */
  resized?: boolean;
}

/** A drawn page: 2 = a line, 1 = its faint edge, 0 = paper. */
export interface Ink {
  px: Uint8Array;
  w: number;
  h: number;
}

const LONGEST_PX = 3000;
const CELL = 8;
/** More places than this and close ones are taken together. */
const MOST_SPOTS = 40;

const pause = () => new Promise((r) => setTimeout(r));

/** Every dot within `r` of a line. */
export function grow(px: Uint8Array, w: number, h: number, r: number, from = 1): Uint8Array {
  let a = new Uint8Array(px.length);
  for (let i = 0; i < px.length; i++) a[i] = px[i] >= from ? 1 : 0;
  for (let n = 0; n < r; n++) {
    const b = new Uint8Array(a.length);
    for (let y = 0; y < h; y++) {
      const o = y * w;
      for (let x = 0; x < w; x++) if (a[o + x] || (x > 0 && a[o + x - 1]) || (x < w - 1 && a[o + x + 1])) b[o + x] = 1;
    }
    const c = new Uint8Array(a.length);
    for (let i = 0; i < c.length; i++) if (b[i] || (i >= w && b[i - w]) || (i < c.length - w && b[i + w])) c[i] = 1;
    a = c;
  }
  return a;
}

/** How far the drawing moved, from `a` to `b`. Only by what no longer lies on
 *  the new one: the border and title block often stay where they were. One
 *  moved wall is a change, not a moved drawing, so a good part of the sheet
 *  has to have gone the same way. */
export function findShift(a: Ink, b: Ink): { dx: number; dy: number } {
  const near = grow(b.px, b.w, b.h, 1);
  const lines: number[] = [];
  let all = 0;
  for (let i = 0; i < a.px.length; i++) {
    if (a.px[i] !== 2) continue;
    all++;
    const x = i % a.w;
    const y = (i - x) / a.w;
    if (!(x < b.w && y < b.h && near[y * b.w + x])) lines.push(i);
  }
  if (lines.length < Math.max(50, all * 0.2)) return { dx: 0, dy: 0 };
  const step = Math.max(1, Math.floor(lines.length / 20000));
  const xs: number[] = [];
  const ys: number[] = [];
  for (let k = 0; k < lines.length; k += step) {
    xs.push(lines[k] % a.w);
    ys.push(Math.floor(lines[k] / a.w));
  }
  const hits = (dx: number, dy: number) => {
    let n = 0;
    for (let k = 0; k < xs.length; k++) {
      const x = xs[k] + dx;
      const y = ys[k] + dy;
      if (x < 0 || y < 0 || x >= b.w || y >= b.h) continue;
      const i = y * b.w + x;
      // Right on it counts more than beside it.
      if (near[i]) n += b.px[i] === 2 ? 2 : 1;
    }
    return n;
  };

  // Roughly first, on a picture of how much line is in each cell.
  const cells = (ink: Ink, only?: number[]) => {
    const w = Math.ceil(ink.w / CELL);
    const n = new Uint16Array(w * Math.ceil(ink.h / CELL));
    const add = (i: number) => n[Math.floor(Math.floor(i / ink.w) / CELL) * w + Math.floor((i % ink.w) / CELL)]++;
    if (only) only.forEach(add);
    else for (let i = 0; i < ink.px.length; i++) if (ink.px[i] === 2) add(i);
    return { n, w, h: n.length / w };
  };
  const ca = cells(a, lines);
  const cb = cells(b);
  const full = [...ca.n.keys()].filter((i) => ca.n[i] > 0);
  const some = full.filter((_, k) => k % Math.max(1, Math.floor(full.length / 5000)) === 0);
  const reach = Math.min(30, Math.floor(ca.w / 6));
  const rough: { dx: number; dy: number; score: number }[] = [];
  for (let dy = -reach; dy <= reach; dy++)
    for (let dx = -reach; dx <= reach; dx++) {
      let score = 0;
      for (const i of some) {
        const x = (i % ca.w) + dx;
        const y = Math.floor(i / ca.w) + dy;
        if (x >= 0 && y >= 0 && x < cb.w && y < cb.h) score += Math.min(ca.n[i], cb.n[y * cb.w + x]);
      }
      rough.push({ dx, dy, score });
    }
  rough.sort((p, q) => q.score - p.score);
  let best = { dx: 0, dy: 0, n: 0 };
  for (const c of [...rough.slice(0, 3), { dx: 0, dy: 0 }]) {
    for (let y = c.dy * CELL - CELL; y <= c.dy * CELL + CELL; y++)
      for (let x = c.dx * CELL - CELL; x <= c.dx * CELL + CELL; x++) {
        const n = hits(x, y);
        // The nearest of equals: a hair either way scores the same.
        if (n > best.n || (n === best.n && Math.hypot(x, y) < Math.hypot(best.dx, best.dy))) best = { dx: x, dy: y, n };
      }
  }
  return best.n > xs.length ? { dx: best.dx, dy: best.dy } : { dx: 0, dy: 0 };
}

/** 1 = a line that's gone, 2 = a new one. What stayed on the paper while the
 *  drawing moved (a border) is the same too. */
export function compareInk(old: Ink, now: Ink, dx: number, dy: number, r: number): Uint8Array {
  const { w, h } = now;
  const nowNear = grow(now.px, w, h, r);
  const oldNear = grow(old.px, old.w, old.h, r);
  const moved = dx !== 0 || dy !== 0;
  const at = (px: Uint8Array, pw: number, ph: number, x: number, y: number) => x >= 0 && y >= 0 && x < pw && y < ph && px[y * pw + x] > 0;
  const out = new Uint8Array(w * h);
  for (let y = 0, i = 0; y < h; y++)
    for (let x = 0; x < w; x++, i++) if (now.px[i] === 2 && !at(oldNear, old.w, old.h, x - dx, y - dy) && !(moved && at(oldNear, old.w, old.h, x, y))) out[i] = 2;
  for (let y = 0, i = 0; y < old.h; y++)
    for (let x = 0; x < old.w; x++, i++) {
      if (old.px[i] !== 2) continue;
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h || nowNear[ny * w + nx] || (moved && at(nowNear, w, h, x, y))) continue;
      out[ny * w + nx] = 1;
    }
  return out;
}

interface Patch {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  gone: number;
  fresh: number;
}

/** Dots close together are one place; a few on their own are dust. */
export function patches(diff: Uint8Array, w: number, h: number, join: number): Patch[] {
  const cw = Math.ceil(w / CELL);
  const ch = Math.ceil(h / CELL);
  const gone = new Uint16Array(cw * ch);
  const fresh = new Uint16Array(cw * ch);
  for (let i = 0; i < diff.length; i++) {
    if (!diff[i]) continue;
    const c = Math.floor(Math.floor(i / w) / CELL) * cw + Math.floor((i % w) / CELL);
    if (diff[i] === 1) gone[c]++;
    else fresh[c]++;
  }
  const seen = new Uint8Array(cw * ch);
  const out: Patch[] = [];
  for (let s = 0; s < seen.length; s++) {
    if (seen[s] || gone[s] + fresh[s] < 2) continue;
    seen[s] = 1;
    const todo = [s];
    const p: Patch = { x0: cw, y0: ch, x1: 0, y1: 0, gone: 0, fresh: 0 };
    while (todo.length) {
      const c = todo.pop()!;
      const x = c % cw;
      const y = Math.floor(c / cw);
      p.x0 = Math.min(p.x0, x);
      p.x1 = Math.max(p.x1, x);
      p.y0 = Math.min(p.y0, y);
      p.y1 = Math.max(p.y1, y);
      p.gone += gone[c];
      p.fresh += fresh[c];
      for (let ny = Math.max(0, y - join); ny <= Math.min(ch - 1, y + join); ny++)
        for (let nx = Math.max(0, x - join); nx <= Math.min(cw - 1, x + join); nx++) {
          const n = ny * cw + nx;
          if (seen[n] || gone[n] + fresh[n] < 2) continue;
          seen[n] = 1;
          todo.push(n);
        }
    }
    if (p.gone + p.fresh >= 12) out.push({ ...p, x0: p.x0 * CELL, y0: p.y0 * CELL, x1: (p.x1 + 1) * CELL, y1: (p.y1 + 1) * CELL });
  }
  return out;
}

type Box = { x: number; y: number; w: number; h: number };
const meet = (a: Box, b: Box) => a.x <= b.x + b.w && b.x <= a.x + a.w && a.y <= b.y + b.h && b.y <= a.y + a.h;
const around = (a: Box, b: Box): Box => {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y };
};

/** Words that changed. The same text cut into other pieces is not a change. */
export function wordChanges(old: PageWord[], now: PageWord[], dx: number, dy: number): (Box & { was: string[]; now: string[] })[] {
  const key = (w: PageWord, x: number, y: number) => `${w.s}|${Math.round(x / 6)}|${Math.round(y / 6)}`;
  const about = (list: PageWord[], mx: number, my: number) => {
    const has = new Set<string>();
    for (const w of list) for (const ox of [-3, 0, 3]) for (const oy of [-3, 0, 3]) has.add(key(w, w.cx + mx + ox, w.cy + my + oy));
    return has;
  };
  const moved = dx !== 0 || dy !== 0;
  const hasNow = about(now, 0, 0);
  const hasOld = about(old, dx, dy);
  const hasOldStill = moved ? about(old, 0, 0) : hasOld;
  const box = (w: PageWord, mx: number, my: number): Box => ({ x: w.cx + mx - w.hx - 1.5, y: w.cy + my - w.hy - 1.5, w: 2 * w.hx + 3, h: 2 * w.hy + 3 });
  const left = [
    ...old.filter((w) => !hasNow.has(key(w, w.cx + dx, w.cy + dy)) && !(moved && hasNow.has(key(w, w.cx, w.cy)))).map((w) => ({ s: w.s, was: true, box: box(w, dx, dy) })),
    ...now.filter((w) => !hasOld.has(key(w, w.cx, w.cy)) && !hasOldStill.has(key(w, w.cx, w.cy))).map((w) => ({ s: w.s, was: false, box: box(w, 0, 0) })),
  ].slice(0, 3000);
  left.sort((a, b) => a.box.y - b.box.y);
  const group = left.map((_, i) => i);
  const top = (i: number): number => (group[i] === i ? i : (group[i] = top(group[i])));
  for (let i = 0; i < left.length; i++)
    for (let j = i + 1; j < left.length && left[j].box.y <= left[i].box.y + left[i].box.h; j++) if (meet(left[i].box, left[j].box)) group[top(j)] = top(i);
  const groups = new Map<number, typeof left>();
  left.forEach((w, i) => groups.set(top(i), [...(groups.get(top(i)) ?? []), w]));
  return [...groups.values()].flatMap((g) => {
    const read = (was: boolean) =>
      g
        .filter((w) => w.was === was)
        .sort((a, b) => (Math.abs(a.box.y - b.box.y) > 4 ? a.box.y - b.box.y : a.box.x - b.box.x))
        .map((w) => w.s);
    const [was, is] = [read(true), read(false)];
    const flat = (s: string[]) => s.join('').replace(/\s+/g, '');
    return flat(was) === flat(is) ? [] : [{ ...g.map((w) => w.box).reduce(around), was, now: is }];
  });
}

const PAD = 5;
const round = (n: number) => Math.round(n * 10) / 10;
const few = (words: string[]) => words.slice(0, 6).map((s) => (s.length > 60 ? `${s.slice(0, 59)}…` : s));

/** The places to look at, top to bottom. `k` = dots per page point. */
export function spotsFrom(diff: Uint8Array, w: number, h: number, k: number, words: ReturnType<typeof wordChanges>): Spot[] {
  const at = (join: number): Spot[] => {
    const out: Spot[] = patches(diff, w, h, join).map((p) => ({
      x: p.x0 / k - PAD,
      y: p.y0 / k - PAD,
      w: (p.x1 - p.x0) / k + 2 * PAD,
      h: (p.y1 - p.y0) / k + 2 * PAD,
      // A few stray dots of the other sort don't make it both.
      kind: p.gone < p.fresh * 0.1 ? 'new' : p.fresh < p.gone * 0.1 ? 'gone' : 'both',
      was: [],
      now: [],
    }));
    const reach = (join * CELL) / k / 2;
    for (const g of words) {
      const wide = { x: g.x - reach, y: g.y - reach, w: g.w + 2 * reach, h: g.h + 2 * reach };
      const host = out.find((s) => meet(s, wide));
      const kind = !g.was.length ? 'new' : !g.now.length ? 'gone' : 'both';
      if (!host) out.push({ x: g.x - PAD, y: g.y - PAD, w: g.w + 2 * PAD, h: g.h + 2 * PAD, kind, was: g.was, now: g.now });
      else Object.assign(host, around(host, g), { kind: host.kind === kind ? kind : 'both', was: [...host.was, ...g.was], now: [...host.now, ...g.now] });
    }
    return out;
  };
  // Within about 1/5 inch on the paper is one place.
  const close = Math.max(2, Math.round((14 * k) / CELL));
  let spots = at(close);
  for (const join of [2, 4, 7, 12].map((n) => n * close)) {
    if (spots.length <= MOST_SPOTS) break;
    spots = at(join);
  }
  return spots
    .sort((a, b) => b.w * b.h - a.w * a.h)
    .slice(0, MOST_SPOTS)
    .sort((a, b) => a.y - b.y || a.x - b.x)
    .map((s) => ({ ...s, x: round(s.x), y: round(s.y), w: round(s.w), h: round(s.h), was: few(s.was), now: few(s.now) }));
}

async function drawInk(page: PDFPageProxy, scale: number): Promise<Ink> {
  const vp = page.getViewport({ scale });
  const c = document.createElement('canvas');
  const w = (c.width = Math.max(1, Math.round(vp.width)));
  const h = (c.height = Math.max(1, Math.round(vp.height)));
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('no canvas');
  try {
    await page.render({ canvasContext: ctx, viewport: vp, background: '#ffffff' }).promise;
    const d = ctx.getImageData(0, 0, w, h).data;
    const px = new Uint8Array(w * h);
    for (let i = 0, j = 0; i < px.length; i++, j += 4) {
      const v = Math.min(d[j], d[j + 1], d[j + 2]);
      px[i] = v < 170 ? 2 : v < 230 ? 1 : 0;
    }
    return { px, w, h };
  } finally {
    c.width = c.height = 0;
  }
}

export interface ChangesPicture {
  source: HTMLCanvasElement;
  rect: { qx: number; qy: number; qw: number; qh: number };
}

/** Old lines in red, new ones in blue, on nothing. */
function picture(diff: Uint8Array, w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(w, h);
  const dots = new Uint32Array(img.data.buffer);
  const RED = 0xe62b2bd6; // a b g r
  const BLUE = 0xe6d2640a;
  // A dot wider, so thin lines show from far away.
  for (const [v, colour] of [[2, BLUE], [1, RED]] as const)
    for (let i = 0; i < diff.length; i++)
      if (diff[i] === v) {
        dots[i] = colour;
        if ((i + 1) % w && !diff[i + 1]) dots[i + 1] = colour;
        if (i + w < dots.length && !diff[i + w]) dots[i + w] = colour;
      }
  ctx.putImageData(img, 0, 0);
  return c;
}

export async function compareSheets(oldPage: PDFPageProxy, newPage: PDFPageProxy, stopped: () => boolean): Promise<{ changes: SheetChanges; picture: ChangesPicture } | null> {
  const a = oldPage.getViewport({ scale: 1 });
  const b = newPage.getViewport({ scale: 1 });
  const k = Math.min(2, LONGEST_PX / Math.max(b.width, b.height));
  // The same sheet printed at another size is still the same sheet.
  const fit = Math.abs((a.width / a.height) * (b.height / b.width) - 1) < 0.01 ? b.width / a.width : 1;
  const old = await drawInk(oldPage, k * fit);
  if (stopped()) return null;
  const now = await drawInk(newPage, k);
  if (stopped()) return null;
  await pause();
  const { dx, dy } = findShift(old, now);
  await pause();
  const [oldWords, newWords] = await Promise.all([pageWords(oldPage), pageWords(newPage)]);
  if (stopped()) return null;
  const grown = oldWords.map((w) => ({ ...w, cx: w.cx * fit, cy: w.cy * fit, hx: w.hx * fit, hy: w.hy * fit }));
  const words = wordChanges(grown, newWords, dx / k, dy / k);
  let diff = compareInk(old, now, dx, dy, 1);
  await pause();
  // Specks everywhere: a scan, or drawn by another program. Look less closely.
  if (patches(diff, now.w, now.h, 2).length > MOST_SPOTS) diff = compareInk(old, now, dx, dy, 2);
  let lines = 0;
  let changed = 0;
  for (let i = 0; i < diff.length; i++) if (diff[i]) changed++;
  for (const p of [old.px, now.px]) for (let i = 0; i < p.length; i++) if (p[i] === 2) lines++;
  const spots = spotsFrom(diff, now.w, now.h, k, words);
  return {
    changes: { dx: round(dx / k), dy: round(dy / k), spots, ...(Math.abs(fit - 1) > 0.005 ? { resized: true } : {}), ...(changed > 500 && changed > lines * 0.5 ? { all: true } : {}) },
    picture: { source: picture(diff, now.w, now.h), rect: { qx: 0, qy: 0, qw: b.width, qh: b.height } },
  };
}

// ---------- the measurements there ----------

type Pt = { x: number; y: number };
/** Does the line a–b pass through the box? */
function crosses(a: Pt, b: Pt, s: Box): boolean {
  let t0 = 0;
  let t1 = 1;
  for (const [p, d, lo, hi] of [[a.x, b.x - a.x, s.x, s.x + s.w], [a.y, b.y - a.y, s.y, s.y + s.h]]) {
    if (d === 0) {
      if (p < lo || p > hi) return false;
      continue;
    }
    const [u, v] = [(lo - p) / d, (hi - p) / d];
    t0 = Math.max(t0, Math.min(u, v));
    t1 = Math.min(t1, Math.max(u, v));
  }
  return t0 <= t1;
}
const inside = (p: Pt, poly: readonly Pt[]) => {
  let is = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++)
    if (poly[i].y > p.y !== poly[j].y > p.y && p.x < ((poly[j].x - poly[i].x) * (p.y - poly[i].y)) / (poly[j].y - poly[i].y) + poly[i].x) is = !is;
  return is;
};

/** Is this measured where something changed? */
export function touches(m: Measurement, s: Box): boolean {
  const holds = (p: Pt) => p.x >= s.x && p.x <= s.x + s.w && p.y >= s.y && p.y <= s.y + s.h;
  switch (m.kind) {
    case 'opening':
      return holds(m.point);
    case 'count':
      return m.points.some(holds);
    case 'length':
      return m.points.some((p, i) => i > 0 && crosses(m.points[i - 1], p, s));
    case 'ceiling':
      return m.points.some((p, i) => crosses(m.points[(i || m.points.length) - 1], p, s)) || inside({ x: s.x + s.w / 2, y: s.y + s.h / 2 }, m.points);
    case 'area': {
      const r = m.maskRect;
      return !!r && meet({ x: r.qx, y: r.qy, w: r.qw, h: r.qh }, s);
    }
  }
}

/** The same measurement, moved on the paper. */
export function movedBy<M extends Measurement>(m: M, dx: number, dy: number): M {
  const to = (p: Pt) => ({ x: p.x + dx, y: p.y + dy });
  if ('points' in m) return { ...m, points: m.points.map(to) };
  if (m.kind === 'opening') return { ...m, point: to(m.point) };
  if (m.kind === 'area' && m.maskRect) return { ...m, maskRect: { ...m.maskRect, qx: m.maskRect.qx + dx, qy: m.maskRect.qy + dy } };
  return m;
}
