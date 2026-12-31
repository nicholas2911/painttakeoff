import { Util, type PDFPageProxy } from 'pdfjs-dist';
import type { PixelLine, PlanFacts } from '../measure/quickArea';
import { areaLabelsFromLines } from './areaLabels';
import { pageSegments, readDimensions, type Seg } from './dimensionCheck';
import { watchPaths, type Pt, type Stroke } from './pathWatch';
import { notWallLines, sectionBars } from './planLines';
import { roomMarks } from './roomNames';
import { readPageLines } from './scaleNotes';

/**
 * The plan drawn for Quick Area: walls, fixtures and doors, but without the
 * things written over the floor that a fill would stop at — text, the bubbles
 * and boxes around tags, and floor patterns (hatching, tiles).
 */

/** Pattern lines come in even rows: this many more at the same spacing… */
const ROW = 8;
/** …or this many when they run at an angle, as few walls do. */
const ROW_SLANTED = 5;
/** Widest spacing (m). Stair treads are 0.25 m or more, and stay. */
const SPACING_M = 0.2;
const SPACING_SLANTED_M = 0.6;
/** Tiles and ceiling grids are wider, but run both ways: this many lines each
 *  way, crossing, no further apart than this (m). */
const GRID = 4;
const SPACING_GRID_M = 0.65;
/** Tightest spacing (points): nearer lines are the two edges of one. */
const SPACING_MIN = 0.8;
/** How evenly they are spaced (points). */
const EVEN = 0.25;
/** A pattern is often broken into dashes: ones this far short of lying side
 *  by side still count (points). */
const SLACK = 6;

/** The strokes of floor patterns: parallel lines in an even row. */
export function hatchLines(segs: Seg[], pointsPerMeter: number): Set<Seg> {
  interface Line {
    s: Seg;
    /** Across the direction it runs in, and from–to along it. */
    at: number;
    a: number;
    b: number;
  }
  const byAngle = new Map<number, Line[]>();
  for (const s of segs) {
    const dx = s.x1 - s.x0;
    const dy = s.y1 - s.y0;
    if (Math.hypot(dx, dy) < 1) continue;
    const k = (Math.round((Math.atan2(dy, dx) * 180) / Math.PI) + 180) % 180;
    const t = (k * Math.PI) / 180;
    const [ux, uy] = [Math.cos(t), Math.sin(t)];
    const p0 = s.x0 * ux + s.y0 * uy;
    const p1 = s.x1 * ux + s.y1 * uy;
    let g = byAngle.get(k);
    if (!g) byAngle.set(k, (g = []));
    g.push({ s, at: ((s.y0 + s.y1) / 2) * ux - ((s.x0 + s.x1) / 2) * uy, a: Math.min(p0, p1), b: Math.max(p0, p1) });
  }
  const out = new Set<Seg>();
  const grid = new Map<number, Line[]>();
  for (const [deg, g] of byAngle) {
    const straight = deg === 0 || deg === 90;
    if (g.length < GRID) continue;
    const rows = new Map<number, Line[]>();
    const key = (at: number) => Math.round(at / EVEN);
    for (const l of g) {
      const r = rows.get(key(l.at));
      if (r) r.push(l);
      else rows.set(key(l.at), [l]);
    }
    for (const r of rows.values()) r.sort((p, q) => p.a - q.a);
    /** Is there a line at `at`, side by side with l? */
    const lineAt = (l: Line, at: number, near: number) => {
      for (let k = key(at) - 1; k <= key(at) + 1; k++) {
        const r = rows.get(k);
        if (!r) continue;
        let lo = 0;
        let hi = r.length;
        while (lo < hi) {
          const m = (lo + hi) >> 1;
          if (r[m].a <= l.b + SLACK) lo = m + 1;
          else hi = m;
        }
        for (let i = lo - 1; i >= 0 && i >= lo - 6; i--) if (r[i].b >= l.a - SLACK && Math.abs(r[i].at - at) <= near) return true;
      }
      return false;
    };
    /** Is it in an even row with `need` more, spaced from–to points? */
    const inRow = (l: Line, need: number, from: number, to: number) => {
      for (let d = Math.ceil(from / EVEN); d * EVEN <= to; d++)
        for (const side of [1, -1]) {
          const near = rows.get(key(l.at) + side * d)?.find((o) => o.b >= l.a - SLACK && o.a <= l.b + SLACK);
          if (!near) continue;
          const gap = near.at - l.at;
          const even = Math.min(EVEN, Math.max(0.1, Math.abs(gap) * 0.08));
          let n = 0;
          for (const way of [1, -1]) for (let k = 1; k <= need && n < need && lineAt(l, l.at + way * k * gap, even); k++) n++;
          if (n >= need) return true;
        }
      return false;
    };
    const need = straight ? ROW : ROW_SLANTED;
    const widest = (straight ? SPACING_M : SPACING_SLANTED_M) * pointsPerMeter;
    if (g.length > need) for (const l of g) if (inRow(l, need, SPACING_MIN, widest)) out.add(l.s);
    if (straight) grid.set(deg, g.filter((l) => !out.has(l.s) && inRow(l, GRID - 1, widest, SPACING_GRID_M * pointsPerMeter)));
  }
  // A line of a grid runs right through lines of the other way. The wall round
  // it doesn't: they stop there.
  const [across, down] = [grid.get(0) ?? [], grid.get(90) ?? []];
  // (`at` is y for a line across, and -x for one down.)
  const through = (l: Line, lAt: number, others: Line[], sign: 1 | -1) => {
    let n = 0;
    for (const o of others) {
      const at = o.at * sign;
      if (at > l.a + 1 && at < l.b - 1 && o.a < lAt - 1 && o.b > lAt + 1 && ++n >= GRID - 1) return true;
    }
    return false;
  };
  for (const l of [...across.filter((l) => through(l, l.at, down, -1)), ...down.filter((l) => through(l, -l.at, across, 1))]) out.add(l.s);
  return out;
}

/** Closest and furthest apart the two faces of a wall are drawn (m). */
const FACES_MIN_M = 0.04;
const FACES_MAX_M = 0.45;

/** Straight strokes with no second line beside them, as the other face of a
 *  wall would be: dimension lines, leaders, the edges of furniture. */
export function loneLines(segs: Seg[], pointsPerMeter: number): Set<Seg> {
  const lo = Math.max(0.5, FACES_MIN_M * pointsPerMeter);
  const hi = FACES_MAX_M * pointsPerMeter;
  const byAngle = new Map<number, { s: Seg; at: number; a: number; b: number }[]>();
  for (const s of segs) {
    const dx = s.x1 - s.x0;
    const dy = s.y1 - s.y0;
    if (Math.hypot(dx, dy) < 0.3) continue;
    const k = (Math.round((Math.atan2(dy, dx) * 180) / Math.PI) + 180) % 180;
    const t = (k * Math.PI) / 180;
    const [ux, uy] = [Math.cos(t), Math.sin(t)];
    const p0 = s.x0 * ux + s.y0 * uy;
    const p1 = s.x1 * ux + s.y1 * uy;
    let g = byAngle.get(k);
    if (!g) byAngle.set(k, (g = []));
    g.push({ s, at: ((s.y0 + s.y1) / 2) * ux - ((s.x0 + s.x1) / 2) * uy, a: Math.min(p0, p1), b: Math.max(p0, p1) });
  }
  const out = new Set<Seg>();
  for (const g of byAngle.values()) {
    g.sort((p, q) => p.at - q.at);
    for (let i = 0; i < g.length; i++) {
      const l = g[i];
      // How much of it has a line beside it?
      const spans: [number, number][] = [];
      for (const step of [1, -1])
        for (let j = i + step; j >= 0 && j < g.length && Math.abs(g[j].at - l.at) <= hi; j += step) {
          const o = g[j];
          if (Math.abs(o.at - l.at) < lo) continue;
          const [a, b] = [Math.max(o.a, l.a), Math.min(o.b, l.b)];
          if (b > a) spans.push([a, b]);
        }
      spans.sort((p, q) => p[0] - q[0]);
      let covered = 0;
      let to = l.a;
      for (const [a, b] of spans) {
        if (b <= to) continue;
        covered += b - Math.max(a, to);
        to = b;
      }
      if (covered < (l.b - l.a) / 2) out.add(l.s);
    }
  }
  // The short line across the end of a wall, beside a door, is wall: it joins
  // the ends of two faces.
  const faces = segs.filter((s) => !out.has(s) && Math.hypot(s.x1 - s.x0, s.y1 - s.y0) >= lo);
  const endsAt = lookup(
    faces.flatMap((s) => [
      { x: s.x0, y: s.y0, dx: s.x1 - s.x0, dy: s.y1 - s.y0 },
      { x: s.x1, y: s.y1, dx: s.x0 - s.x1, dy: s.y0 - s.y1 },
    ]),
    (e) => [e.x, e.y],
    4,
  );
  for (const s of [...out]) {
    const [dx, dy] = [s.x1 - s.x0, s.y1 - s.y0];
    const len = Math.hypot(dx, dy);
    if (len < lo || len > hi) continue;
    /** Which side the face that ends here runs off to: 1, -1, or 0 for none. */
    const side = (x: number, y: number) => {
      for (const e of endsAt(x, y)) {
        if (Math.hypot(e.x - x, e.y - y) > 0.5) continue;
        const l = Math.hypot(e.dx, e.dy);
        if (Math.abs(e.dx * dx + e.dy * dy) < 0.1 * l * len) return Math.sign(dx * e.dy - dy * e.dx);
      }
      return 0;
    };
    const a = side(s.x0, s.y0);
    if (a && a === side(s.x1, s.y1)) out.delete(s);
  }
  return out;
}

interface Door {
  hinge: Pt;
  /** Where the swing starts and ends: the jamb, and the open door's edge. */
  ends: Pt[];
  arc: Stroke[];
}

/** Widths of a door leaf (m), and how far one is drawn open (degrees). */
const LEAF_MIN_M = 0.5;
const LEAF_MAX_M = 1.4;
const OPEN_MIN = 30;
const OPEN_MAX = 100;

/** Door swings in a path: runs of strokes that bend evenly round a hinge. */
export function doorSwings(lines: Stroke[], pointsPerMeter: number): Door[] {
  const out: Door[] = [];
  const bend = (p: Stroke, q: Stroke) => {
    if (Math.hypot(p.b[0] - q.a[0], p.b[1] - q.a[1]) > 0.05) return 0;
    const [ax, ay, bx, by] = [p.b[0] - p.a[0], p.b[1] - p.a[1], q.b[0] - q.a[0], q.b[1] - q.a[1]];
    return Math.atan2(ax * by - ay * bx, ax * bx + ay * by);
  };
  for (let i = 0; i < lines.length; ) {
    let j = i;
    let side = 0;
    while (j + 1 < lines.length) {
      const t = bend(lines[j], lines[j + 1]);
      if (Math.abs(t) < 0.005 || Math.abs(t) > 0.45 || (side && Math.sign(t) !== side)) break;
      side = Math.sign(t);
      j++;
    }
    const arc = lines.slice(i, j + 1);
    i = Math.max(j, i + 1);
    if (arc.length < 4) continue;
    const pts = [arc[0].a, ...arc.map((l) => l.b)];
    const c = centre(pts[0], pts[pts.length >> 1], pts[pts.length - 1]);
    if (!c) continue;
    const r = Math.hypot(pts[0][0] - c[0], pts[0][1] - c[1]);
    if (r < LEAF_MIN_M * pointsPerMeter || r > LEAF_MAX_M * pointsPerMeter) continue;
    if (pts.some((p) => Math.abs(Math.hypot(p[0] - c[0], p[1] - c[1]) - r) > r * 0.03)) continue;
    const open = (arc.reduce((n, l) => n + Math.hypot(l.b[0] - l.a[0], l.b[1] - l.a[1]), 0) / r) * (180 / Math.PI);
    if (open < OPEN_MIN || open > OPEN_MAX) continue;
    out.push({ hinge: c, ends: [pts[0], pts[pts.length - 1]], arc });
  }
  return out;
}

/** Drops dashed circles (three or more swings round one point), and keeps the
 *  jamb end alone where the open door itself is drawn along the other. */
function realDoors(doors: Door[], segs: Seg[], pointsPerMeter: number): Door[] {
  const near = 0.08 * pointsPerMeter;
  const long = segs.filter((s) => Math.hypot(s.x1 - s.x0, s.y1 - s.y0) > 0.35 * pointsPerMeter);
  const at = lookup(long, (s) => [(s.x0 + s.x1) / 2, (s.y0 + s.y1) / 2], LEAF_MAX_M * pointsPerMeter);
  /** Is a stroke drawn from the hinge to this end? */
  const drawn = (h: Pt, e: Pt) =>
    at((h[0] + e[0]) / 2, (h[1] + e[1]) / 2).some((s) => {
      const r = Math.hypot(e[0] - h[0], e[1] - h[1]);
      const [ux, uy] = [(e[0] - h[0]) / r, (e[1] - h[1]) / r];
      const along = (x: number, y: number) => (x - h[0]) * ux + (y - h[1]) * uy;
      const off = (x: number, y: number) => Math.abs((x - h[0]) * uy - (y - h[1]) * ux);
      if (off(s.x0, s.y0) > near || off(s.x1, s.y1) > near) return false;
      const [a, b] = [along(s.x0, s.y0), along(s.x1, s.y1)].sort((p, q) => p - q);
      return a < r * 0.2 && a > -r * 0.2 && b > r * 0.8 && b < r * 1.2;
    });
  return doors
    .filter((d) => doors.filter((o) => Math.hypot(o.hinge[0] - d.hinge[0], o.hinge[1] - d.hinge[1]) < near).length < 3)
    .map((d) => {
      const jamb = d.ends.filter((e) => !drawn(d.hinge, e));
      return jamb.length === 1 ? { ...d, ends: jamb } : d;
    });
}

/** Centre of the circle through three points. */
function centre([ax, ay]: Pt, [bx, by]: Pt, [cx, cy]: Pt): Pt | null {
  const d = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by));
  if (Math.abs(d) < 1e-6) return null;
  const [a, b, c] = [ax * ax + ay * ay, bx * bx + by * by, cx * cx + cy * cy];
  return [(a * (by - cy) + b * (cy - ay) + c * (ay - by)) / d, (a * (cx - bx) + b * (ax - cx) + c * (bx - ax)) / d];
}

interface Word {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Where the page's words are (points; centre and size along the page). */
async function words(page: PDFPageProxy): Promise<Word[]> {
  const vp = page.getViewport({ scale: 1 });
  const out: Word[] = [];
  for (const it of (await page.getTextContent()).items) {
    if (!('str' in it) || !it.str.trim()) continue;
    const t = Util.transform(vp.transform, it.transform);
    const f = Math.hypot(t[0], t[1]) || 1;
    const h = Math.hypot(t[2], t[3]) || 6;
    const [ux, uy] = [t[0] / f, t[1] / f];
    out.push({
      x: t[4] + (ux * it.width) / 2 + uy * h * 0.35,
      y: t[5] + (uy * it.width) / 2 - ux * h * 0.35,
      w: Math.abs(ux) * it.width + Math.abs(uy) * h,
      h: Math.abs(uy) * it.width + Math.abs(ux) * h,
    });
  }
  return out;
}

/** Grid lookup of points within `cell` of a place. */
function lookup<T>(items: T[], at: (t: T) => [number, number], cell: number) {
  const map = new Map<string, T[]>();
  for (const t of items) {
    const [x, y] = at(t);
    const k = `${Math.floor(x / cell)},${Math.floor(y / cell)}`;
    const a = map.get(k);
    if (a) a.push(t);
    else map.set(k, [t]);
  }
  return (x: number, y: number) => {
    const out: T[] = [];
    const i = Math.floor(x / cell);
    const j = Math.floor(y / cell);
    for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) out.push(...(map.get(`${i + di},${j + dj}`) ?? []));
    return out;
  };
}

/** A tag's bubble or box is this much bigger than its words at most, in
 *  heights of the text. */
const TAG_WIDER = 5;
const TAG_TALLER = 5;

/** `segs`: the page's strokes; `off`: the ones to leave out; `shut` gets the
 *  lines drawn across the doorways (pixels). */
async function wallPicture(page: PDFPageProxy, scale: number, pointsPerMeter: number, segs: Seg[], off: Set<Seg>, shut: PixelLine[] = []): Promise<ImageData> {
  const vp = page.getViewport({ scale });
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(vp.width));
  canvas.height = Math.max(1, Math.round(vp.height));
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('no canvas');

  const isIn = (set: Set<Seg>) => {
    const at = lookup([...set], (s) => [(s.x0 + s.x1) / 2, (s.y0 + s.y1) / 2], 4);
    const near = (p: number, q: number) => Math.abs(p - q) < 0.6;
    return (a: Pt, b: Pt) =>
      at((a[0] + b[0]) / 2, (a[1] + b[1]) / 2).some(
        (s) =>
          (near(s.x0, a[0]) && near(s.y0, a[1]) && near(s.x1, b[0]) && near(s.y1, b[1])) ||
          (near(s.x0, b[0]) && near(s.y0, b[1]) && near(s.x1, a[0]) && near(s.y1, a[1])),
      );
  };
  const isOff = isIn(off);
  const bars = sectionBars(segs, pointsPerMeter);
  const isBarEdge = isIn(bars);
  /** Is the path a section line, filled in as a sliver? (With the short hook
   *  at its end that points the way.) */
  const isBar = () => {
    if (!bars.size) return false;
    let [all, bar] = [0, 0];
    for (const l of path.lines()) {
      const n = Math.hypot(l.b[0] - l.a[0], l.b[1] - l.a[1]);
      all += n;
      if (n > 4 && isBarEdge(l.a, l.b)) bar += n;
    }
    return bar > all * 0.8;
  };
  const wordAt = lookup(await words(page), (t) => [t.x, t.y], 40);

  const path = watchPaths(ctx, scale);
  /** Is the path a tag's bubble or box: closed, and only just round words? */
  const isTag = () => {
    const n = path.lines().length;
    if (n < 3 || n > 200) return false;
    const [x0, y0, x1, y1] = path.box();
    if (!(x1 - x0 < 150 && y1 - y0 < 150) || !path.closed()) return false;
    return wordAt((x0 + x1) / 2, (y0 + y1) / 2).some((t) => {
      const fh = Math.min(t.w, t.h);
      return t.x > x0 && t.x < x1 && t.y > y0 && t.y < y1 && x1 - x0 < t.w + TAG_WIDER * fh && y1 - y0 < t.h + TAG_TALLER * fh && x1 - x0 > t.w * 0.8 && y1 - y0 > t.h * 0.8;
    });
  };
  const doors: Door[] = [];
  ctx.fillText = ctx.strokeText = () => {};
  ctx.stroke = function (letter?: Path2D) {
    // A path handed over whole is a letter's outline.
    if (letter || isTag() || isBar()) return;
    const lines = path.lines();
    const arcs = doorSwings(lines, pointsPerMeter);
    for (const d of arcs) doors.push(d);
    const swing = new Set(arcs.flatMap((d) => d.arc));
    path.strokeOnly(lines.filter((l) => !swing.has(l) && (l.curve || !off.size || !isOff(l.a, l.b))));
  };
  ctx.fill = function (how?: Path2D | CanvasFillRule) {
    if (how instanceof Path2D || typeof ctx.fillStyle !== 'string' || isTag() || isBar()) return;
    path.raw.fill(how);
  };
  try {
    await page.render({ canvasContext: ctx, viewport: vp, background: '#ffffff' }).promise;
    // Shut the doors: a line across each opening.
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.lineWidth = 2 / scale;
    ctx.strokeStyle = '#000000';
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
    path.raw.beginPath();
    for (const d of realDoors(doors, segs, pointsPerMeter))
      for (const e of d.ends) {
        path.raw.moveTo(...d.hinge);
        path.raw.lineTo(...e);
        shut.push({ x0: d.hinge[0] * scale, y0: d.hinge[1] * scale, x1: e[0] * scale, y1: e[1] * scale });
      }
    path.raw.stroke();
    return ctx.getImageData(0, 0, canvas.width, canvas.height);
  } finally {
    canvas.width = canvas.height = 0;
  }
}

/** All Quick Area needs of a page: its walls (with and without the lone thin
 *  lines) at `scale` pixels per point, and where its rooms are labelled. */
export async function readRoomPlan(page: PDFPageProxy, scale: number, pointsPerMeter: number): Promise<{ walls: ImageData } & PlanFacts> {
  const segs = await pageSegments(page);
  const pattern = hatchLines(segs, pointsPerMeter);
  const lone = loneLines(pattern.size ? segs.filter((s) => !pattern.has(s)) : segs, pointsPerMeter);
  const text = await readPageLines(page);
  const areas = text ? areaLabelsFromLines(text.lines) : [];
  const doors: PixelLine[] = [];
  const walls = await wallPicture(page, scale, pointsPerMeter, segs, pattern, doors);
  const open = lone.size ? await wallPicture(page, scale, pointsPerMeter, segs, new Set([...pattern, ...lone])) : undefined;
  return {
    walls,
    open,
    doors,
    notWalls: notWallLines(segs, pointsPerMeter, 2 / scale, await readDimensions(page)).map((l) => ({ x0: l.x0 * scale, y0: l.y0 * scale, x1: l.x1 * scale, y1: l.y1 * scale })),
    marks: text ? roomMarks(text.lines, areas).map((m) => ({ x: m.x * scale, y: m.y * scale })) : [],
    labelled: areas.length > 3,
    areas: areas.map((a) => ({ x: a.x * scale, y: a.y * scale, m2: a.m2 })),
  };
}
