import { OPS, Util } from 'pdfjs-dist';
import type { PDFPageProxy } from 'pdfjs-dist';
import { parseDimensionText, plausibleDimension } from './dimensions';

/**
 * Scale check from the plan's own dimensions. A written dimension ("12'-6\"",
 * "3600") sits beside the dimension line it measures. Pair each with its
 * line from the PDF's vector drawing, measure the line with the current
 * scale and compare: when most of a sheet's dimensions say the same thing,
 * the scale is confirmed — or shown to be off, and by how much.
 *
 * Everything is in page space: points, scale 1, origin top-left (the same
 * space as the text layer and measurements).
 */

export interface Seg {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  /** Drawn with a dash pattern. */
  dash?: boolean;
  /** Pen width, page points (0 = the thinnest line the screen can show). */
  pen?: number;
  /** Drawn in a middle grey: on a trade sheet, the building behind the work. */
  grey?: boolean;
}

export interface DimText {
  text: string;
  meters: number;
  /** Centre of the text, page space. */
  cx: number;
  cy: number;
  /** Text runs horizontally (h) or vertically (v). */
  dir: 'h' | 'v';
  /** Text length along its direction, and font height. */
  len: number;
  fh: number;
}

export interface DimMeasure {
  dim: DimText;
  /** Possible lengths of its dimension line (page points): between the
   *  nearest marks (extension lines, ticks, line ends) on either side of
   *  the text. A wall crossing a chain adds a wrong one; the sheet's
   *  dimensions vote out which is real. */
  spans: number[];
  /** Where each of `spans` starts and ends along the text direction. */
  ends: { a: number; b: number }[];
  /** Offset of the line across the text direction. */
  at: number;
}

/** Greys a trade sheet draws the building in, behind its own black work
 *  (0–255; anything lighter doesn't count as ink anyway). */
export function isGrey(c: ArrayLike<number>): boolean {
  const lum = c[0] * 0.299 + c[1] * 0.587 + c[2] * 0.114;
  return lum > 70 && lum < 200 && Math.max(c[0], c[1], c[2]) - Math.min(c[0], c[1], c[2]) < 24;
}

/** Straight segments of the page's vector drawing (curves skipped). Only what
 *  shows: clip boxes and white patches (CAD puts one behind each dimension's
 *  text) have edges, but no lines. */
export async function pageSegments(page: PDFPageProxy, curves = false): Promise<Seg[]> {
  let ops;
  try {
    ops = await page.getOperatorList();
  } catch {
    return [];
  }
  const vp = page.getViewport({ scale: 1 });
  const segs: Seg[] = [];
  let ctm: number[] = vp.transform.slice();
  const stack: { ctm: number[]; dash: boolean; white: boolean; pen: number; grey: boolean }[] = [];
  let pen = 1;
  let dash = false;
  let white = false; // fill colour
  let grey = false; // stroke colour
  let path = 0; // where the path being drawn starts in segs
  const pt = (x: number, y: number) => {
    const p = Util.applyTransform([x, y], ctm);
    return p as [number, number];
  };
  const push = (a: [number, number], b: [number, number]) => {
    if (a[0] !== b[0] || a[1] !== b[1]) segs.push({ x0: a[0], y0: a[1], x1: b[0], y1: b[1], pen: pen * Math.sqrt(Math.abs(ctm[0] * ctm[3] - ctm[1] * ctm[2])), ...(dash && { dash }), ...(grey && { grey }) });
  };
  const { fnArray, argsArray } = ops;
  for (let i = 0; i < fnArray.length; i++) {
    const fn = fnArray[i];
    const args = argsArray[i];
    if (fn === OPS.save) stack.push({ ctm: ctm.slice(), dash, white, pen, grey });
    else if (fn === OPS.restore) ({ ctm, dash, white, pen, grey } = stack.pop() ?? { ctm, dash, white, pen, grey });
    else if (fn === OPS.setLineWidth) pen = Number(args?.[0]) || 0;
    else if (fn === OPS.setFillRGBColor) white = Array.from(args as ArrayLike<number>).every((c) => c >= 250);
    else if (fn === OPS.setStrokeRGBColor) grey = isGrey(args as ArrayLike<number>);
    else if (fn === OPS.endPath || (white && (fn === OPS.fill || fn === OPS.eoFill))) segs.length = Math.min(segs.length, path);
    else if (fn === OPS.setDash) dash = (args?.[0] as number[] | undefined)?.some((d) => d > 0) ?? false;
    else if (fn === OPS.transform) ctm = Util.transform(ctm, args);
    else if (fn === OPS.paintFormXObjectBegin) {
      stack.push({ ctm: ctm.slice(), dash, white, pen, grey });
      if (Array.isArray(args?.[0]) && args[0].length === 6) ctm = Util.transform(ctm, args[0]);
    } else if (fn === OPS.paintFormXObjectEnd) ({ ctm, dash, white, pen, grey } = stack.pop() ?? { ctm, dash, white, pen, grey });
    else if (fn === OPS.constructPath) {
      path = segs.length;
      const pops: number[] = args?.[0] ?? [];
      const coords: number[] = args?.[1] ?? [];
      let j = 0;
      let cur: [number, number] | null = null;
      let start: [number, number] | null = null;
      for (const op of pops) {
        if (op === OPS.moveTo) {
          cur = start = pt(coords[j], coords[j + 1]);
          j += 2;
        } else if (op === OPS.lineTo) {
          const p = pt(coords[j], coords[j + 1]);
          j += 2;
          if (cur) push(cur, p);
          cur = p;
        } else if (op === OPS.curveTo) {
          const p = pt(coords[j + 4], coords[j + 5]);
          if (curves && cur) push(cur, p);
          cur = p;
          j += 6;
        } else if (op === OPS.curveTo2 || op === OPS.curveTo3) {
          const p = pt(coords[j + 2], coords[j + 3]);
          if (curves && cur) push(cur, p);
          cur = p;
          j += 4;
        } else if (op === OPS.rectangle) {
          const [x, y, w, h] = [coords[j], coords[j + 1], coords[j + 2], coords[j + 3]];
          j += 4;
          const c = [pt(x, y), pt(x + w, y), pt(x + w, y + h), pt(x, y + h)];
          for (let k = 0; k < 4; k++) push(c[k], c[(k + 1) % 4]);
          cur = start = c[0];
        } else if (op === OPS.closePath) {
          if (cur && start) push(cur, start);
          cur = start;
        }
      }
    }
  }
  return segs;
}

const SCALE_BAR_LABEL = /^(\d{1,2}(?:\.\d)?\s*(?:m|M|metres?|meters?)|\d{1,3}\s*'|\d{1,3}\s*(?:ft|FT|feet))$/;

/** Written dimensions on the page, horizontal or vertical text only. */
export async function pageDimTexts(page: PDFPageProxy): Promise<DimText[]> {
  let tc;
  try {
    tc = await page.getTextContent();
  } catch {
    return [];
  }
  const vp = page.getViewport({ scale: 1 });
  // Text items with direction; neighbours on one baseline are joined, since
  // a dimension is often split ("12'" + "-6\"").
  const items: { str: string; x: number; y: number; ux: number; uy: number; w: number; fh: number }[] = [];
  for (const it of tc.items) {
    if (!('str' in it) || !it.str.trim()) continue;
    const t = Util.transform(vp.transform, it.transform);
    const fx = Math.hypot(t[0], t[1]) || 1;
    const fh = Math.hypot(t[2], t[3]) || 6;
    items.push({ str: it.str, x: t[4], y: t[5], ux: t[0] / fx, uy: t[1] / fx, w: it.width, fh });
  }
  const out: DimText[] = [];
  const consider = (str: string, x: number, y: number, ux: number, uy: number, w: number, fh: number) => {
    // Scale-bar labels ("0 1 2 5 10m", "8'", "16'") sit between the bar's
    // ticks, not on a dimension line.
    if (SCALE_BAR_LABEL.test(str.trim())) return;
    // 3-digit millimetres ("600") too: here a number only counts when it
    // sits on a dimension line and agrees with the others, so room numbers
    // don't get through the way they would for a click-to-read.
    const meters = parseDimensionText(str) ?? (/^\d{3}$/.test(str.trim()) ? parseInt(str.trim(), 10) / 1000 : null);
    if (meters === null || !plausibleDimension(meters)) return;
    const horiz = Math.abs(ux) > 0.99;
    const vert = Math.abs(uy) > 0.99;
    if (!horiz && !vert) return;
    // Up vector: perpendicular to the baseline, pointing "up" the glyphs
    // (page y grows downward).
    const upx = uy;
    const upy = -ux;
    out.push({
      text: str.trim(),
      meters,
      cx: x + ux * (w / 2) + upx * (fh * 0.35),
      cy: y + uy * (w / 2) + upy * (fh * 0.35),
      dir: horiz ? 'h' : 'v',
      len: w,
      fh,
    });
  };
  // A number running straight on from another number on its line is part
  // of a phone number, a date or a code ("401 438 7733"), not a dimension.
  const isNum = (t: string) => /^\s*\d+\s*$/.test(t);
  const follows = (p: (typeof items)[number], q: (typeof items)[number]) =>
    Math.abs(p.ux - q.ux) < 0.01 &&
    Math.abs(p.uy - q.uy) < 0.01 &&
    Math.hypot(q.x - (p.x + p.ux * p.w), q.y - (p.y + p.uy * p.w)) < p.fh * 1.2;
  const isNumish = (t: string) => /^\s*[\d\-./()]+\s*$/.test(t);
  const inRun = (i: number) =>
    isNum(items[i].str) &&
    ((i > 0 && isNumish(items[i - 1].str) && follows(items[i - 1], items[i])) ||
      (i < items.length - 1 && isNumish(items[i + 1].str) && follows(items[i], items[i + 1])));
  for (let i = 0; i < items.length; i++) {
    const a = items[i];
    if (inRun(i) || /^\s*0\d{3}\s*$/.test(a.str)) continue;
    consider(a.str, a.x, a.y, a.ux, a.uy, a.w, a.fh);
    // Join with the next item when it continues the same baseline.
    const b = items[i + 1];
    if (!b || Math.abs(a.ux - b.ux) > 0.01 || Math.abs(a.uy - b.uy) > 0.01) continue;
    const endX = a.x + a.ux * a.w;
    const endY = a.y + a.uy * a.w;
    if (Math.hypot(b.x - endX, b.y - endY) > a.fh * 0.6) continue;
    if (parseDimensionText(a.str) !== null && parseDimensionText(b.str) !== null) continue;
    consider(a.str.trim() + b.str.trim(), a.x, a.y, a.ux, a.uy, a.w + b.w, a.fh);
  }
  // A sheet in feet and inches (an imperial dimension or scale note): its
  // bare 4-digit numbers are room, door or sheet numbers (or years), not mm.
  const imperial =
    out.some((d) => /['"]/.test(d.text)) || items.some((it) => IMPERIAL_NOTE.test(it.str));
  // 3-digit millimetres only on a clearly metric sheet (a 1:NN note or
  // three different 4-digit mm dimensions) — elsewhere they're room numbers.
  const metric =
    items.some((it) => /\b1\s*:\s*\d{2,4}\b/.test(it.str)) || new Set(out.filter((d) => /^\d{4,6}$/.test(d.text)).map((d) => d.text)).size >= 3;
  const kept = imperial
    ? out.filter((d) => /['"]/.test(d.text))
    : metric
      ? out
      : out.filter((d) => !/^\d{3}$/.test(d.text));
  // Tables and schedules (room perimeters, door sizes, fastener spacing):
  // a value with 2+ other numbers stacked across its reading direction,
  // aligned by start or centre. Every number on the sheet counts here, not
  // just the ones read as dimensions ("1,060" in the next row still does).
  const numbers = items
    .filter((it) => /^\s*\d[\d,.'"\-\/ ]*$/.test(it.str))
    .map((it) => {
      const upx = it.uy;
      const upy = -it.ux;
      return {
        dir: Math.abs(it.ux) > 0.99 ? 'h' : Math.abs(it.uy) > 0.99 ? 'v' : 'x',
        cx: it.x + it.ux * (it.w / 2) + upx * (it.fh * 0.35),
        cy: it.y + it.uy * (it.w / 2) + upy * (it.fh * 0.35),
        len: it.w,
      };
    });
  return kept.filter((d) => {
    const H = d.dir === 'h';
    const start = (t: { cx: number; cy: number; len: number }) => (H ? t.cx - t.len / 2 : t.cy - t.len / 2);
    const mid = (t: { cx: number; cy: number }) => (H ? t.cx : t.cy);
    const acr = (t: { cx: number; cy: number }) => (H ? t.cy : t.cx);
    const stacked = numbers.filter(
      (o) =>
        o.dir === d.dir &&
        Math.abs(acr(o) - acr(d)) > d.fh * 0.5 &&
        Math.abs(acr(o) - acr(d)) < d.fh * 12 &&
        (Math.abs(start(o) - start(d)) < d.fh * 0.5 || Math.abs(mid(o) - mid(d)) < d.fh * 0.5),
    ).length;
    return stacked < 2;
  });
}

const IMPERIAL_NOTE = /\d\s*(?:"|”|″|'')\s*=\s*1\s*(?:'|’|′)/;

/** Bucket grid over segments for nearby lookups. */
function gridIndex(segs: Seg[], cell: number) {
  const map = new Map<string, number[]>();
  const key = (i: number, j: number) => `${i},${j}`;
  segs.forEach((s, idx) => {
    const i0 = Math.floor(Math.min(s.x0, s.x1) / cell);
    const i1 = Math.floor(Math.max(s.x0, s.x1) / cell);
    const j0 = Math.floor(Math.min(s.y0, s.y1) / cell);
    const j1 = Math.floor(Math.max(s.y0, s.y1) / cell);
    if ((i1 - i0 + 1) * (j1 - j0 + 1) > 400) return; // sheet borders etc.
    for (let i = i0; i <= i1; i++)
      for (let j = j0; j <= j1; j++) {
        const k = key(i, j);
        let a = map.get(k);
        if (!a) map.set(k, (a = []));
        a.push(idx);
      }
  });
  return (x0: number, y0: number, x1: number, y1: number): Seg[] => {
    const seen = new Set<number>();
    const res: Seg[] = [];
    for (let i = Math.floor(x0 / cell); i <= Math.floor(x1 / cell); i++)
      for (let j = Math.floor(y0 / cell); j <= Math.floor(y1 / cell); j++)
        for (const idx of map.get(key(i, j)) ?? [])
          if (!seen.has(idx)) {
            seen.add(idx);
            res.push(segs[idx]);
          }
    return res;
  };
}

/**
 * Pair each written dimension with its dimension line: a line parallel to
 * the text, within about a text height of it, running past the text (or
 * broken around it). Extension lines and ticks crossing the line split a
 * chain of dimensions; the piece under the text is its length.
 */
export function measureDimensions(texts: DimText[], segs: Seg[]): DimMeasure[] {
  const near = gridIndex(segs, 64);
  const out: DimMeasure[] = [];
  for (const d of texts) {
    const H = d.dir === 'h';
    // Work in (along, across) coordinates: along = x for horizontal text.
    const along = (x: number, y: number) => (H ? x : y);
    const across = (x: number, y: number) => (H ? y : x);
    const c = along(d.cx, d.cy);
    const o = across(d.cx, d.cy);
    const reach = Math.max(d.len, d.fh) * 40;
    const box = H
      ? near(d.cx - reach, d.cy - d.fh * 2, d.cx + reach, d.cy + d.fh * 2)
      : near(d.cx - d.fh * 2, d.cy - reach, d.cx + d.fh * 2, d.cy + reach);
    // Parallel pieces near the text, grouped by their offset across.
    const par: { a: number; b: number; at: number }[] = [];
    const cross: { at: number; lo: number; hi: number }[] = [];
    for (const s of box) {
      const a0 = along(s.x0, s.y0);
      const a1 = along(s.x1, s.y1);
      const c0 = across(s.x0, s.y0);
      const c1 = across(s.x1, s.y1);
      const dl = Math.abs(a1 - a0);
      const dc = Math.abs(c1 - c0);
      if (dc < 0.3 && dl > 0.5) {
        const at = (c0 + c1) / 2;
        if (Math.abs(at - o) <= d.fh * 1.6) par.push({ a: Math.min(a0, a1), b: Math.max(a0, a1), at });
      } else if (dl < 0.3 || Math.abs(dl - dc) < Math.max(0.6, 0.25 * Math.max(dl, dc))) {
        // Perpendicular (extension line) or 45° (tick): where it meets a line.
        cross.push({ at: (a0 + a1) / 2, lo: Math.min(c0, c1), hi: Math.max(c0, c1) });
      }
    }
    let best: DimMeasure | null = null;
    let bestOff = Infinity;
    const rows = new Map<number, { a: number; b: number; at: number }[]>();
    for (const p of par) {
      const k = Math.round(p.at * 2);
      let r = rows.get(k);
      if (!r) rows.set(k, (r = []));
      r.push(p);
    }
    for (const row of rows.values()) {
      const at = row[0].at;
      // The text must sit beside this line, not on top of the next one.
      const off = Math.abs(at - o);
      if (off >= bestOff) continue;
      row.sort((p, q) => p.a - q.a);
      // Join touching pieces; a gap is allowed only where the text sits.
      const tA = c - d.len / 2 - d.fh;
      const tB = c + d.len / 2 + d.fh;
      const runs: { a: number; b: number }[] = [];
      for (const p of row) {
        const last = runs[runs.length - 1];
        if (last && (p.a <= last.b + 0.5 || (last.b >= tA - d.fh && p.a <= tB + d.fh && last.b < c && p.a > c)))
          last.b = Math.max(last.b, p.b);
        else runs.push({ a: p.a, b: p.b });
      }
      const run = runs.find((r) => r.a <= c && r.b >= c);
      if (!run) continue;
      // Candidate ends: extension lines / ticks meeting this line, and the
      // line's own ends; up to three nearest on each side of the text.
      const marks = cross
        .filter((m) => m.lo <= at + 0.8 && m.hi >= at - 0.8 && m.at > run.a - 0.8 && m.at < run.b + 0.8)
        .map((m) => m.at);
      const lefts = [...new Set([run.a, ...marks.filter((m) => m <= c - d.len / 2 + 0.01 && m >= run.a)])]
        .sort((p, q) => q - p)
        .slice(0, 3);
      const rights = [...new Set([run.b, ...marks.filter((m) => m >= c + d.len / 2 - 0.01 && m <= run.b)])]
        .sort((p, q) => p - q)
        .slice(0, 3);
      if (!lefts.includes(run.a)) lefts.push(run.a);
      if (!rights.includes(run.b)) rights.push(run.b);
      const ends: DimMeasure['ends'] = [];
      for (const l of lefts) for (const r of rights) if (r - l > d.fh) ends.push({ a: l, b: r });
      const spans = ends.map((e) => e.b - e.a);
      if (!spans.length) continue;
      best = { dim: d, spans, ends, at };
      bestOff = off;
    }
    if (best) out.push(best);
  }
  return out;
}

export interface ScaleCheck {
  /** Dimensions paired with a line. */
  measured: number;
  /** Of those, how many agree with the winning scale (±2%). */
  agree: number;
  /** Page points per metre the dimensions point to. */
  pointsPerMeter: number;
  /** A few agreeing dimensions (text, metres, drawn length in points). */
  examples: { text: string; meters: number; spanPt: number }[];
}

/** On real sheets 87–100% of the agreeing dimensions fit this closely; where
 *  the "dimensions" were ceiling heights, 44–55% did. */
const EXACT_FIT = 0.005;
const EXACT_SHARE = 0.7;

/**
 * The scale the dimensions agree on. Each dimension offers a few possible
 * line lengths; a scale gets one vote per dimension with a length within
 * ±2% of it. The winner needs 4+ votes, 30%+ of the paired dimensions, and
 * a clear lead over any different scale — else null (no verdict).
 */
export function scaleFromDimensions(ms: DimMeasure[]): ScaleCheck | null {
  if (ms.length < 4) return null;
  const cands = ms.map((m) => m.spans.map((s) => s / m.dim.meters));
  // Each dimension votes once, weighted by how closely its best span fits:
  // the real scale gets near-exact fits, a stray tick only loose ones.
  const scored = (k: number) => {
    const hit: number[] = [];
    let score = 0;
    cands.forEach((ks, i) => {
      let best = Infinity;
      for (const x of ks) if (Math.abs(x / k - 1) <= 0.02 && Math.abs(x / k - 1) < Math.abs(best / k - 1)) best = x;
      if (best !== Infinity) {
        hit.push(i);
        score += 1 - Math.abs(best / k - 1) / 0.04;
      }
    });
    return { hit, score };
  };
  const votes = (k: number) => scored(k).hit;
  let top: { k: number; hit: number[]; score: number } | null = null;
  const tried: { k: number; n: number }[] = [];
  for (const ks of cands)
    for (const k of ks) {
      const { hit, score } = scored(k);
      tried.push({ k, n: hit.length });
      if (!top || score > top.score) top = { k, hit, score };
    }
  if (!top || top.hit.length < 4 || top.hit.length < ms.length * 0.3) return null;
  // Three different values at least: one label repeated (a table, a title
  // block's date) is not evidence.
  if (new Set(top.hit.map((i) => Math.round(ms[i].dim.meters * 1000))).size < 3) return null;
  // Refine: median of the agreeing lengths.
  const agreeing = top.hit.map((i) => cands[i].reduce((b, x) => (Math.abs(x / top!.k - 1) < Math.abs(b / top!.k - 1) ? x : b)));
  agreeing.sort((p, q) => p - q);
  const k = agreeing[(agreeing.length / 2) | 0];
  // A real scale fits nearly every dimension exactly (within half a percent);
  // chance matches, from lines that aren't dimension lines, are spread out.
  // (Where most of the sheet agrees it isn't chance: a sloppier drawing.)
  const exact = agreeing.filter((x) => Math.abs(x / k - 1) <= EXACT_FIT).length;
  if (exact < agreeing.length * EXACT_SHARE && agreeing.length < ms.length * 0.6) return null;
  // A rival scale (more than 6% away) backed by nearly as many OTHER
  // dimensions: no verdict.
  const inTop = new Set(top.hit);
  let rival = 0;
  for (const t of tried)
    if (Math.abs(t.k / k - 1) > 0.06 && t.n > rival) rival = Math.max(rival, votes(t.k).filter((i) => !inTop.has(i)).length);
  if (rival * 1.5 > top.hit.length) return null;
  return {
    measured: ms.length,
    agree: top.hit.length,
    pointsPerMeter: k,
    examples: top.hit.slice(0, 3).map((i) => ({
      text: ms[i].dim.text,
      meters: ms[i].dim.meters,
      spanPt: ms[i].spans.reduce((b, x) => (Math.abs(x / ms[i].dim.meters / k - 1) < Math.abs(b / ms[i].dim.meters / k - 1) ? x : b)),
    })),
  };
}

/** Dimensions agreeing (±2%) with a given scale: 4+, 3+ different values
 *  and a quarter of those paired. Null when fewer. */
export function agreeingWith(ms: DimMeasure[], pointsPerMeter: number): ScaleCheck | null {
  const hits: { m: DimMeasure; span: number }[] = [];
  for (const m of ms) {
    const want = m.dim.meters * pointsPerMeter;
    const span = m.spans.reduce((b, x) => (Math.abs(x / want - 1) < Math.abs(b / want - 1) ? x : b));
    if (Math.abs(span / want - 1) <= 0.02) hits.push({ m, span });
  }
  if (hits.length < 4 || hits.length < ms.length * 0.25) return null;
  if (new Set(hits.map((h) => Math.round(h.m.dim.meters * 1000))).size < 3) return null;
  const ks = hits.map((h) => h.span / h.m.dim.meters).sort((p, q) => p - q);
  return {
    measured: ms.length,
    agree: hits.length,
    pointsPerMeter: ks[(ks.length / 2) | 0],
    examples: hits.slice(0, 3).map((h) => ({ text: h.m.dim.text, meters: h.m.dim.meters, spanPt: h.span })),
  };
}

/** The page's written dimensions, each paired with its line. */
export async function readDimensions(page: PDFPageProxy): Promise<DimMeasure[]> {
  const [texts, segs] = await Promise.all([pageDimTexts(page), pageSegments(page)]);
  if (!texts.length || !segs.length) return [];
  return measureDimensions(texts, segs);
}

/** One call: read the page and check. */
export async function checkScaleWithDimensions(page: PDFPageProxy): Promise<ScaleCheck | null> {
  return scaleFromDimensions(await readDimensions(page));
}

/** What the dimensions say about a scale (page points per metre). */
export type DimVerdict =
  | { kind: 'agree'; check: ScaleCheck }
  | { kind: 'disagree'; check: ScaleCheck; ratio: number };

const STANDARD_RATIOS = [8, 10, 12, 16, 20, 24, 25, 30, 32, 40, 48, 50, 64, 75, 96, 100, 120, 125, 128, 150, 192, 200, 250, 384, 500, 1000];
const PPM_AT_1 = 72 / 0.0254;

/** Agree within 3%; off by more than 5%: the ratio the dimensions fit
 *  (snapped to a standard scale when within 3% of one). In between (a print
 *  shrunk to fit) or no clear vote: null, no verdict. */
export function judgeScale(ms: DimMeasure[], pointsPerMeter: number): DimVerdict | null {
  // A solid group agreeing with this scale confirms it, even beside a
  // drawing at another scale (whose dimensions form their own group).
  const own = agreeingWith(ms, pointsPerMeter);
  if (own) return { kind: 'agree', check: own };
  const check = scaleFromDimensions(ms);
  if (!check) return null;
  const off = Math.abs(check.pointsPerMeter / pointsPerMeter - 1);
  if (off <= 0.03) return { kind: 'agree', check };
  if (off <= 0.05) return null;
  const raw = PPM_AT_1 / check.pointsPerMeter;
  const snap = STANDARD_RATIOS.reduce((b, r) => (Math.abs(r / raw - 1) < Math.abs(b / raw - 1) ? r : b));
  return { kind: 'disagree', check, ratio: Math.abs(snap / raw - 1) <= 0.03 ? snap : Math.round(raw * 10) / 10 };
}
