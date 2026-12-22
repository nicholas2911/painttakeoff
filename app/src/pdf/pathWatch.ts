/**
 * Watch the paths pdf.js draws on a canvas, so a page can be drawn without
 * some of its lines (pdf.js itself can't leave anything out).
 */
export type Pt = [number, number];

/** One straight stroke, or a short piece of a curve. */
export interface Stroke {
  a: Pt;
  b: Pt;
  curve: boolean;
}

const CURVE_STEPS = 6;

/** The path being drawn, always in page points at `scale` pixels per point. */
export interface PathWatch {
  /** Its strokes so far, curves in short straight pieces. */
  lines(): Stroke[];
  /** x0, y0, x1, y1. */
  box(): number[];
  closed(): boolean;
  /** Stroke just these of its lines (all of them = the path as it is). */
  strokeOnly(keep: Stroke[]): void;
  /** The canvas's own calls, unwatched. */
  raw: { beginPath(): void; moveTo(x: number, y: number): void; lineTo(x: number, y: number): void; stroke(): void; fill(how?: CanvasFillRule): void };
}

export function watchPaths(ctx: CanvasRenderingContext2D, scale: number): PathWatch {
  let lines: Stroke[] = [];
  let cur: Pt | null = null;
  let start: Pt | null = null;
  let box = [Infinity, Infinity, -Infinity, -Infinity];
  const pt = (x: number, y: number): Pt => {
    const m = ctx.getTransform();
    const p: Pt = [(m.a * x + m.c * y + m.e) / scale, (m.b * x + m.d * y + m.f) / scale];
    box = [Math.min(box[0], p[0]), Math.min(box[1], p[1]), Math.max(box[2], p[0]), Math.max(box[3], p[1])];
    return p;
  };
  const line = (p: Pt, curve = false) => {
    if (cur && (Math.abs(cur[0] - p[0]) > 0.01 || Math.abs(cur[1] - p[1]) > 0.01)) lines.push({ a: cur, b: p, curve });
    cur = p;
  };
  const { beginPath, moveTo, lineTo, bezierCurveTo, closePath } = ctx;
  const stroke = ctx.stroke as (p?: Path2D) => void;
  const fill = ctx.fill as (how?: CanvasFillRule) => void;
  ctx.beginPath = () => {
    [lines, cur, start] = [[], null, null];
    box = [Infinity, Infinity, -Infinity, -Infinity];
    beginPath.call(ctx);
  };
  ctx.moveTo = (x, y) => {
    cur = start = pt(x, y);
    moveTo.call(ctx, x, y);
  };
  ctx.lineTo = (x, y) => {
    line(pt(x, y));
    lineTo.call(ctx, x, y);
  };
  ctx.bezierCurveTo = (a, b, c, d, x, y) => {
    const p0 = cur ?? pt(a, b);
    const [p1, p2, p3] = [pt(a, b), pt(c, d), pt(x, y)];
    for (let k = 1; k <= CURVE_STEPS; k++) {
      const t = k / CURVE_STEPS;
      const u = 1 - t;
      const at = (i: 0 | 1) => u * u * u * p0[i] + 3 * u * u * t * p1[i] + 3 * u * t * t * p2[i] + t * t * t * p3[i];
      line([at(0), at(1)], true);
    }
    bezierCurveTo.call(ctx, a, b, c, d, x, y);
  };
  ctx.closePath = () => {
    if (start) line(start);
    closePath.call(ctx);
  };
  return {
    lines: () => lines,
    box: () => box,
    closed: () => !!cur && !!start && Math.hypot(cur[0] - start[0], cur[1] - start[1]) <= 0.5,
    strokeOnly(keep) {
      if (keep.length === lines.length) return stroke.call(ctx);
      if (!keep.length) return;
      const back = ctx.getTransform().inverse();
      const at = ([x, y]: Pt): Pt => [(back.a * x + back.c * y) * scale + back.e, (back.b * x + back.d * y) * scale + back.f];
      const p = new Path2D();
      let end: Pt | null = null;
      for (const l of keep) {
        if (l.a !== end) p.moveTo(...at(l.a));
        p.lineTo(...at(l.b));
        end = l.b;
      }
      stroke.call(ctx, p);
    },
    raw: {
      beginPath: () => beginPath.call(ctx),
      moveTo: (x, y) => moveTo.call(ctx, x, y),
      lineTo: (x, y) => lineTo.call(ctx, x, y),
      stroke: () => stroke.call(ctx),
      fill: (how) => fill.call(ctx, how),
    },
  };
}
