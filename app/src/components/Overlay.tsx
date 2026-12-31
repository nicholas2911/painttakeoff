import { useEffect, useRef, useState } from 'react';
import type { PagePoint, ToolMode, ViewTransform } from '../types';
import { formatLength, pointDistance, type UnitSystem } from '../measure/units';
import type { Measurement } from '../measure/measureStore';
import { chainColor, KIND_COLORS } from '../measure/kindColors';
import { drawHighlights, drawNotes, type NoteBox, type PlanNote } from '../measure/notes';
import { drawLabel, drawMarks, drawTint, turnPoint } from '../measure/drawMarks';
import type { PageRotation } from '../measure/pageProps';

/**
 * OverlayLayer — the interaction/drawing layer above the PDF canvas.
 * Everything is stored in page space (PDF points, top-left origin) so it
 * survives pan/zoom/page switches.
 *
 * Interaction model (v0.3):
 *  - Left-DRAG always pans, in every mode. A press released within ~5px is
 *    a CLICK (tool action); beyond that it's a pan.
 *  - Measure / cut-out drawing: click adds a point, double-click (or Enter)
 *    finishes, Ctrl+Z undoes a point, Esc cancels.
 *  - Chain points snap to existing measurement vertices within ~10px.
 */

export interface AreaOverlay {
  id: string;
  rect: { qx: number; qy: number; qw: number; qh: number };
  source: HTMLCanvasElement | HTMLImageElement;
  /** Scratch-layer rooms render dimmed; real ones default to fully opaque. */
  opacity?: number;
}

export interface LiveMeasure {
  segmentMeters: number | null;
  totalMeters: number;
  points: number;
}

interface OverlayProps {
  view: ViewTransform;
  size: { w: number; h: number };
  mode: ToolMode;
  spaceDown: boolean;
  dark: boolean;
  pointsPerMeter: number | null;
  units: UnitSystem;
  measurements: Measurement[];
  /** Dimmed, non-interactive measurements drawn underneath — the real
   *  layer, shown (read-only) while the scratch overlay is active. Chain
   *  drawing still snaps to these, so you can trace over real geometry. */
  backgroundMeasurements?: Measurement[];
  backgroundOpacity?: number;
  selectedId: string | null;
  /** When on, canvas labels show the measurement's name with its size. */
  showNamesOnPlan: boolean;
  /** Kind currently being measured — colors the in-progress chain. */
  measureKind: 'wall' | 'trim' | 'ceiling';
  /** User rotation (clockwise degrees) of the current page. Measurements stay
   *  stored in the page's original space; display/input goes through the
   *  rotation transform below. */
  rotation: PageRotation;
  /** Highlight box around dimension text read off the plan (page space). */
  dimHighlight: { x: number; y: number; w: number; h: number } | null;
  /** Page size in ORIGINAL (unrotated) page space, PDF points. */
  basePageW: number;
  basePageH: number;
  areaOverlays: AreaOverlay[];
  /** Quick Area: polygon cut-out drawing is active. */
  qaDrawing: boolean;
  onTwoPoints(kind: 'calibrate' | 'axisCheck', p1: PagePoint, p2: PagePoint): void;
  /** Set Scale only: probe for written dimension text at a click. Return true
   *  if the click was a dimension read (not one of the two points). */
  onProbeDimension?(p: PagePoint): Promise<boolean>;
  onFirstPointPlaced(): void;
  onPanBy(dx: number, dy: number): void;
  onCancelIntent(): void;
  onFinishMeasurement(points: PagePoint[]): void;
  onFinishCutoutPolygon(points: PagePoint[]): void;
  onLiveMeasure(info: LiveMeasure | null): void;
  onSelect(id: string | null): void;
  /** Right-click on a measurement (nothing in progress): open its menu. */
  onMeasureMenu?(id: string, clientX: number, clientY: number): void;
  onDeleteMeasurement(id: string): void;
  onQuickAreaClick(p: PagePoint): void;
  /** p in stored page space; shown is the same point as displayed (rotated). */
  onOpeningClick(p: PagePoint, shown: PagePoint): void;
  /** A count's colour, when the tool on screen gives it one. */
  countColor?(m: Measurement): string | undefined;
  /** Count mode: a box dragged around one symbol (stored page space). */
  onCountBox?(a: PagePoint, b: PagePoint): void;
  /** Count mode: a plain click (add / remove a symbol on the active count). */
  onCountClick?(p: PagePoint, tolPage: number): void;
  /** Drawings on this sheet at their own scale (stored page space). */
  /** Notes and highlights on this sheet. */
  notes?: PlanNote[];
  noteOpen?: string | null;
  /** note mode: a click, a box dragged, a note dragged somewhere else. */
  onNoteClick?(p: PagePoint): void;
  onNoteBox?(a: PagePoint, b: PagePoint): void;
  onNoteMove?(id: string, dx: number, dy: number): void;
  /** A note was clicked, in any mode that picks things. */
  onNoteOpen?(id: string): void;
  /** Words that were searched for. */
  finds?: { x: number; y: number; w: number; h: number; on: boolean }[];
  /** Sheet numbers that can be clicked, in Move Around. */
  links?: { x: number; y: number; w: number; h: number; no: string }[];
  onLink?(i: number): void;
  scaleAreas?: { id: string; x: number; y: number; w: number; h: number; label: string; color?: string }[];
  /** Scale at a point (a drawing box's, else the page's). */
  pointsPerMeterAt?(p: PagePoint): number | null;
  /** scaleArea mode: a box dragged around a drawing. */
  onScaleAreaBox?(a: PagePoint, b: PagePoint): void;
  /** Bump to clear in-progress interaction (Escape). */
  resetSignal: number;
  /** Bump to finish the current chain (Enter / double-click). */
  finishSignal: number;
  /** Bump to remove the last chain point (Ctrl+Z). */
  chainUndoSignal: number;
}

const CLICK_SLOP = 5; // px: below this a press is a click, beyond it a pan
const SNAP_PX = 10; // screen px snap radius

export default function Overlay(props: OverlayProps) {
  const { view, size, mode, spaceDown, pointsPerMeter, units } = props;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [pending, setPending] = useState<PagePoint | null>(null); // calibrate/axisCheck first click
  const [chain, setChain] = useState<PagePoint[]>([]); // committed chain points
  const [cursor, setCursor] = useState<PagePoint | null>(null);
  const [snapped, setSnapped] = useState<PagePoint | null>(null);
  const panRef = useRef<{ x: number; y: number } | null>(null);
  const downRef = useRef<{ x: number; y: number } | null>(null);
  /** Alt+drag box in Ceiling mode: quick rectangular area (page space). */
  const boxRef = useRef<PagePoint | null>(null);
  const [boxLive, setBoxLive] = useState<PagePoint | null>(null);
  /** Where the notes are drawn, and the one being dragged. */
  const noteBoxes = useRef<NoteBox[]>([]);
  const noteDrag = useRef<{ id: string; from: PagePoint } | null>(null);
  const deleteBoxRef = useRef<{ x: number; y: number; w: number; h: number; id: string } | null>(null);
  /** Mirror of `pending` for the serialized calibrate-click chain. */
  const pendingRef = useRef<PagePoint | null>(null);
  /** Calibrate clicks are processed in order — the dimension probe is async,
   *  and rapid clicks must not race each other. */
  const probeChain = useRef<Promise<void>>(Promise.resolve());
  /** Bumped on every external reset; a queued scale click from before the
   *  reset (e.g. the page changed while its dimension probe ran) is dropped. */
  const resetEpoch = useRef(0);

  const cScale = '#e15b00'; // set-scale picking
  // In-progress chain takes the color of the kind being measured.
  const cChain = chainColor(props.measureKind, props.dark);

  /** Chain drawing is used by Measure and by Quick Area's polygon cut-out. */
  const chainMode = mode === 'measure' || (mode === 'quickArea' && props.qaDrawing);

  // ---------- rotation: stored page space ↔ displayed (rotated) space ----------
  const rot = props.rotation;
  const baseW = props.basePageW;
  const baseH = props.basePageH;
  /** Original page point → rotated page point (clockwise). */
  const rotFwd = (p: PagePoint): PagePoint => turnPoint(p, rot, baseW, baseH);
  /** Rotated page point → original page point. */
  const rotInv = (p: PagePoint): PagePoint =>
    rot === 90
      ? { x: p.y, y: baseH - p.x }
      : rot === 180
        ? { x: baseW - p.x, y: baseH - p.y }
        : rot === 270
          ? { x: baseW - p.y, y: p.x }
          : p;

  const toPage = (sx: number, sy: number): PagePoint =>
    rotInv({
      x: (sx - view.panX) / view.zoom,
      y: (sy - view.panY) / view.zoom,
    });

  // ---------- snapping ----------
  /** Ctrl held: the point goes where it was clicked (a slab's edge just inside
   *  the wall already traced). */
  const snapTo = (p: PagePoint, e: React.PointerEvent): PagePoint | null => {
    if (!chainMode || e.ctrlKey || e.metaKey) return null;
    const tol = SNAP_PX / view.zoom;
    let best: PagePoint | null = null;
    let bestD = tol;
    // Close the loop: snap to the chain's own first point.
    if (mode === 'measure' && chain.length >= 2) {
      const d = pointDistance(p, chain[0]);
      if (d < bestD) {
        bestD = d;
        best = chain[0];
      }
    }
    for (const m of [...props.measurements, ...(props.backgroundMeasurements ?? [])]) {
      if (m.kind === 'length' || m.kind === 'ceiling') {
        for (const v of m.points) {
          const d = pointDistance(p, v);
          if (d < bestD) {
            bestD = d;
            best = v;
          }
        }
      }
    }
    return best;
  };

  /** The scale for a chain: its first point's drawing box, else the page. */
  const ppmFor = (pts: PagePoint[]): number | null =>
    pts.length && props.pointsPerMeterAt ? props.pointsPerMeterAt(pts[0]) ?? pointsPerMeter : pointsPerMeter;
  const chainMeters = (pts: PagePoint[]): number => {
    const ppm = ppmFor(pts);
    if (!ppm) return 0;
    let sum = 0;
    for (let i = 1; i < pts.length; i++) sum += pointDistance(pts[i - 1], pts[i]);
    return sum / ppm;
  };

  const finishChain = (pts: PagePoint[]) => {
    // Drop trailing duplicate points (double-click adds one at the same spot).
    const cleaned = pts.filter((p, i) => i === 0 || pointDistance(p, pts[i - 1]) * view.zoom > 2);
    setChain([]);
    setCursor(null);
    setSnapped(null);
    props.onLiveMeasure(null);
    if (mode === 'quickArea') {
      if (cleaned.length >= 3) props.onFinishCutoutPolygon(cleaned);
    } else if (cleaned.length >= 2) {
      props.onFinishMeasurement(cleaned);
    }
  };

  // External reset (Escape / mode change / page change)
  useEffect(() => {
    resetEpoch.current++;
    pendingRef.current = null;
    setPending(null);
    setChain([]);
    setCursor(null);
    setSnapped(null);
    props.onLiveMeasure(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.resetSignal, mode]);

  // Enter / double-click finish
  const chainRef = useRef(chain);
  chainRef.current = chain;
  const modeRef = useRef(mode);
  modeRef.current = mode;
  useEffect(() => {
    if (props.finishSignal > 0 && chainRef.current.length >= 2) finishChain(chainRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.finishSignal]);

  // Ctrl+Z removes the last chain point
  useEffect(() => {
    if (props.chainUndoSignal > 0) {
      setChain((prev) => {
        const next = prev.slice(0, -1);
        if (next.length === 0) props.onLiveMeasure(null);
        return next;
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.chainUndoSignal]);

  // Live measure reporting for the guidance bar
  useEffect(() => {
    if (!chainMode || chain.length === 0 || !pointsPerMeter) {
      if (chainMode && chain.length === 0) props.onLiveMeasure(null);
      return;
    }
    const committed = chainMeters(chain);
    const seg =
      cursor && chain.length > 0
        ? pointDistance(chain[chain.length - 1], cursor) / (ppmFor(chain) ?? pointsPerMeter)
        : null;
    props.onLiveMeasure({
      segmentMeters: seg,
      totalMeters: committed + (seg ?? 0),
      points: chain.length,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chain, cursor, chainMode, pointsPerMeter]);

  // ---------- drawing ----------
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = canvas.ownerDocument.defaultView?.devicePixelRatio || 1;
    canvas.width = Math.max(1, Math.round(size.w * dpr));
    canvas.height = Math.max(1, Math.round(size.h * dpr));
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size.w, size.h);
    deleteBoxRef.current = null;

    const sx = (p: PagePoint) => {
      const q = rotFwd(p);
      return q.x * view.zoom + view.panX;
    };
    const sy = (p: PagePoint) => {
      const q = rotFwd(p);
      return q.y * view.zoom + view.panY;
    };

    const drawMarker = (p: PagePoint, color: string) => {
      const x = sx(p);
      const y = sy(p);
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(x, y, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(x - 9, y);
      ctx.lineTo(x + 9, y);
      ctx.moveTo(x, y - 9);
      ctx.lineTo(x, y + 9);
      ctx.stroke();
    };

    // Notes: the coloured-in boxes under everything, the words on top (below).
    const dragged = noteDrag.current && boxLive ? { id: noteDrag.current.id, dx: boxLive.x - noteDrag.current.from.x, dy: boxLive.y - noteDrag.current.from.y } : null;
    const notes = (props.notes ?? []).map((n) => (n.id === dragged?.id ? { ...n, x: n.x + dragged.dx, y: n.y + dragged.dy } : n));
    const noteStyle = { sx, sy, k: 1, selectedId: props.noteOpen, most: 4 };
    drawHighlights(ctx, notes, noteStyle);

    // Words that were searched for, marked like with a highlighter.
    for (const f of props.finds ?? []) {
      const a = { x: f.x - 1, y: f.y - 1 };
      const b = { x: f.x + f.w + 1, y: f.y + f.h + 1 };
      const x0 = Math.min(sx(a), sx(b));
      const y0 = Math.min(sy(a), sy(b));
      const w = Math.max(6, Math.abs(sx(b) - sx(a)));
      const h = Math.max(6, Math.abs(sy(b) - sy(a)));
      ctx.fillStyle = f.on ? 'rgba(255, 145, 0, 0.45)' : 'rgba(255, 214, 0, 0.4)';
      ctx.fillRect(x0, y0, w, h);
      if (f.on) {
        ctx.strokeStyle = '#d35400';
        ctx.lineWidth = 2;
        ctx.strokeRect(x0 - 2, y0 - 2, w + 4, h + 4);
      }
    }

    // Sheet numbers that lead somewhere: underlined, like a link.
    if (mode === 'pan')
      (props.links ?? []).forEach((l, i) => {
        const a = { x: l.x, y: l.y };
        const b = { x: l.x + l.w, y: l.y + l.h };
        const x0 = Math.min(sx(a), sx(b));
        const y0 = Math.min(sy(a), sy(b));
        const w = Math.abs(sx(b) - sx(a));
        const h = Math.abs(sy(b) - sy(a));
        if (Math.max(w, h) < 9) return; // too small to read, let alone click
        if (i === overLink) {
          ctx.fillStyle = 'rgba(29, 99, 200, 0.18)';
          ctx.fillRect(x0 - 3, y0 - 2, w + 6, h + 4);
        }
        ctx.strokeStyle = 'rgba(29, 99, 200, 0.8)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(x0, y0 + h + 1);
        ctx.lineTo(x0 + w, y0 + h + 1);
        ctx.stroke();
      });

    // Drawings at their own scale: dashed box + scale tag.
    for (const a of props.scaleAreas ?? []) {
      const corners = [
        { x: a.x, y: a.y },
        { x: a.x + a.w, y: a.y },
        { x: a.x + a.w, y: a.y + a.h },
        { x: a.x, y: a.y + a.h },
      ];
      const col = a.color ?? (props.dark ? '#c9a2ff' : '#7a3fc4');
      ctx.strokeStyle = col;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([8, 5]);
      ctx.beginPath();
      corners.forEach((c, i) => (i ? ctx.lineTo(sx(c), sy(c)) : ctx.moveTo(sx(c), sy(c))));
      ctx.closePath();
      ctx.stroke();
      ctx.setLineDash([]);
      const xs = corners.map(sx);
      const ys = corners.map(sy);
      const tx = Math.min(...xs);
      const ty = Math.min(...ys);
      ctx.font = '600 12px "Segoe UI", system-ui, sans-serif';
      const tw = ctx.measureText(a.label).width;
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.roundRect(tx, ty - 20, tw + 12, 20, [4, 4, 0, 0]);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.fillText(a.label, tx + 6, ty - 6);
    }

    // Quick Area region overlays (active session + accepted rooms, incl. red cutouts)
    for (const ov of props.areaOverlays) {
      ctx.globalAlpha = ov.opacity ?? 1;
      drawTint(ctx, ov.source, ov.rect, rot, baseW, baseH, view);
      ctx.globalAlpha = 1;
    }

    // Click-a-dimension highlight: exactly what was read, in page space so
    // it tracks pan/zoom/rotation. Stays up while the calibration modal is.
    if (props.dimHighlight) {
      const b = props.dimHighlight;
      const xa = sx({ x: b.x, y: b.y });
      const ya = sy({ x: b.x, y: b.y });
      const xb = sx({ x: b.x + b.w, y: b.y + b.h });
      const yb = sy({ x: b.x + b.w, y: b.y + b.h });
      const rx = Math.min(xa, xb);
      const ry = Math.min(ya, yb);
      const rw = Math.abs(xb - xa);
      const rh = Math.abs(yb - ya);
      ctx.fillStyle = props.dark ? 'rgba(225, 91, 0, 0.28)' : 'rgba(225, 91, 0, 0.15)';
      ctx.strokeStyle = '#e15b00';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(rx, ry, rw, rh, 4);
      ctx.fill();
      ctx.stroke();
    }

    // Finished measurements. The background pass has no selection or delete ✕
    // (those items aren't the active layer: clicking them does nothing).
    const style = { sx, sy, dark: props.dark, units, showNames: props.showNamesOnPlan, k: 1, countColor: props.countColor };
    if (props.backgroundMeasurements?.length) drawMarks(ctx, props.backgroundMeasurements, { ...style, opacity: props.backgroundOpacity ?? 1 });
    deleteBoxRef.current = drawMarks(ctx, props.measurements, { ...style, selectedId: props.selectedId, countDelete: mode !== 'count' });
    noteBoxes.current = drawNotes(ctx, notes, noteStyle);

    // Set-scale picking marker + rubber band
    if (pending && (mode === 'calibrate' || mode === 'axisCheck')) {
      drawMarker(pending, cScale);
      if (cursor) {
        ctx.strokeStyle = cScale;
        ctx.setLineDash([6, 4]);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(sx(pending), sy(pending));
        ctx.lineTo(sx(cursor), sy(cursor));
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }

    // Active chain (measure or polygon cut-out)
    if (chainMode && chain.length > 0) {
      ctx.strokeStyle = cChain;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      chain.forEach((p, i) => (i === 0 ? ctx.moveTo(sx(p), sy(p)) : ctx.lineTo(sx(p), sy(p))));
      const live = snapped ?? cursor;
      if (live) ctx.lineTo(sx(live), sy(live));
      ctx.stroke();
      for (const p of chain) drawMarker(p, cChain);
      if (mode === 'measure' && live && pointsPerMeter) {
        const seg = pointDistance(chain[chain.length - 1], live) / (ppmFor(chain) ?? pointsPerMeter);
        const total = chainMeters(chain) + seg;
        drawLabel(ctx, sx(live), sy(live), `${formatLength(seg, units)}  ·  total ${formatLength(total, units)}`, cChain, { dark: props.dark, k: 1 });
      }
      // Snap indicator ring
      if (snapped) {
        ctx.strokeStyle = cChain;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(sx(snapped), sy(snapped), 9, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(sx(snapped), sy(snapped), 3, 0, Math.PI * 2);
        ctx.fillStyle = cChain;
        ctx.fill();
      }
    }

    // Alt+drag ceiling box preview
    if (boxRef.current && boxLive && !noteDrag.current) {
      const x1 = sx(boxRef.current);
      const y1 = sy(boxRef.current);
      const x2 = sx(boxLive);
      const y2 = sy(boxLive);
      ctx.strokeStyle =
        mode === 'count'
          ? props.dark
            ? KIND_COLORS.dark.count
            : KIND_COLORS.light.count
          : mode === 'scaleArea'
            ? props.dark
              ? '#c9a2ff'
              : '#7a3fc4'
            : mode === 'note'
              ? '#b98900'
              : chainColor('ceiling', props.dark);
      ctx.setLineDash([6, 4]);
      ctx.lineWidth = 2;
      ctx.strokeRect(Math.min(x1, x2), Math.min(y1, y2), Math.abs(x2 - x1), Math.abs(y2 - y1));
      ctx.setLineDash([]);
    }
  });

  // ---------- hit testing ----------
  const distToSegment = (p: PagePoint, a: PagePoint, b: PagePoint): number => {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len2 = dx * dx + dy * dy;
    if (len2 === 0) return pointDistance(p, a);
    let t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2;
    t = Math.max(0, Math.min(1, t));
    return pointDistance(p, { x: a.x + t * dx, y: a.y + t * dy });
  };

  const pointInPolygon = (p: PagePoint, poly: PagePoint[]): boolean => {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const a = poly[i];
      const b = poly[j];
      if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) {
        inside = !inside;
      }
    }
    return inside;
  };

  /** The note drawn here, else the highlight around it. */
  const noteAt = (pos: { x: number; y: number }): string | null => noteBoxes.current.filter((b) => pos.x >= b.x && pos.x <= b.x + b.w && pos.y >= b.y && pos.y <= b.y + b.h).pop()?.id ?? null;
  const highlightAt = (p: PagePoint): string | null => props.notes?.filter((n) => n.w && n.h && p.x >= n.x && p.x <= n.x + n.w && p.y >= n.y && p.y <= n.y + n.h).pop()?.id ?? null;

  const [overLink, setOverLink] = useState(-1);
  const linkAt = (p: PagePoint): number => {
    const links = mode === 'pan' ? props.links : undefined;
    if (!links) return -1;
    const pad = 3 / view.zoom;
    return links.findIndex((l) => Math.max(l.w, l.h) * view.zoom >= 9 && p.x >= l.x - pad && p.x <= l.x + l.w + pad && p.y >= l.y - pad && p.y <= l.y + l.h + pad);
  };

  const hitTest = (p: PagePoint): string | null => {
    const tol = 7 / view.zoom;
    let best: string | null = null;
    let bestD = tol;
    for (const m of props.measurements) {
      if (m.kind === 'count') {
        for (const q of m.points) {
          const d = pointDistance(p, q);
          if (d < bestD) {
            bestD = d;
            best = m.id;
          }
        }
        continue;
      }
      if (m.kind === 'opening') {
        const d = pointDistance(p, m.point);
        if (d < bestD) {
          bestD = d;
          best = m.id;
        }
        continue;
      }
      if (m.kind === 'ceiling') {
        // inside the polygon counts as a hit
        if (pointInPolygon(p, m.points)) return m.id;
        continue;
      }
      if (m.kind !== 'length') continue;
      for (let i = 1; i < m.points.length; i++) {
        const d = distToSegment(p, m.points[i - 1], m.points[i]);
        if (d < bestD) {
          bestD = d;
          best = m.id;
        }
      }
    }
    return best;
  };

  /** A kept Quick Area room under the point (its tinted mask). */
  const maskCache = useRef(new Map<string, { src: AreaOverlay['source']; data: Uint8ClampedArray; w: number; h: number }>());
  const areaHit = (p: PagePoint): string | null => {
    const ids = new Set(props.measurements.filter((m) => m.kind === 'area').map((m) => m.id));
    for (const ov of props.areaOverlays) {
      if (!ids.has(ov.id)) continue;
      const { qx, qy, qw, qh } = ov.rect;
      if (p.x < qx || p.y < qy || p.x > qx + qw || p.y > qy + qh) continue;
      let hit = maskCache.current.get(ov.id);
      if (!hit || hit.src !== ov.source) {
        const w = ov.source instanceof HTMLImageElement ? ov.source.naturalWidth : ov.source.width;
        const h = ov.source instanceof HTMLImageElement ? ov.source.naturalHeight : ov.source.height;
        if (!w || !h) continue;
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        const cx = c.getContext('2d', { willReadFrequently: true });
        if (!cx) continue;
        cx.drawImage(ov.source, 0, 0);
        hit = { src: ov.source, data: cx.getImageData(0, 0, w, h).data, w, h };
        maskCache.current.set(ov.id, hit);
      }
      const ix = Math.floor(((p.x - qx) / qw) * hit.w);
      const iy = Math.floor(((p.y - qy) / qh) * hit.h);
      if (ix < 0 || iy < 0 || ix >= hit.w || iy >= hit.h) continue;
      if (hit.data[(iy * hit.w + ix) * 4 + 3] > 0) return ov.id;
    }
    return null;
  };

  // ---------- pointer handling ----------
  const localPos = (e: React.PointerEvent): { x: number; y: number } => {
    const rect = canvasRef.current!.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  const onPointerDown = (e: React.PointerEvent) => {
    (e.target as Element).setPointerCapture(e.pointerId);
    const pos = localPos(e);
    downRef.current = pos;
    // Ceiling mode + Alt: drag out a rectangle instead of panning/clicking.
    if (e.button === 0 && e.altKey && mode === 'measure' && props.measureKind === 'ceiling') {
      boxRef.current = toPage(pos.x, pos.y);
      setBoxLive(boxRef.current);
      return;
    }
    // Count mode: left-drag boxes the example symbol (pan with Space or
    // the middle button); a press without a drag is a click.
    if (e.button === 0 && !spaceDown && (mode === 'count' || mode === 'scaleArea' || mode === 'note')) {
      boxRef.current = toPage(pos.x, pos.y);
      const id = mode === 'note' ? noteAt(pos) : null;
      noteDrag.current = id ? { id, from: boxRef.current } : null;
      setBoxLive(boxRef.current);
      return;
    }
    if (e.button === 1 || spaceDown) {
      // middle mouse / spacebar: immediate pan (extras — left-drag pans too)
      panRef.current = pos;
    }
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const pos = localPos(e);
    const down = downRef.current;
    if (boxRef.current) {
      setBoxLive(toPage(pos.x, pos.y));
      return;
    }
    // Left-drag becomes a pan once it moves past the click slop — any mode.
    if (!panRef.current && down && (e.buttons & 1) !== 0) {
      if (Math.hypot(pos.x - down.x, pos.y - down.y) > CLICK_SLOP) {
        panRef.current = { x: down.x, y: down.y };
      }
    }
    if (panRef.current) {
      const dx = pos.x - panRef.current.x;
      const dy = pos.y - panRef.current.y;
      panRef.current = pos;
      props.onPanBy(dx, dy);
      return;
    }
    if (mode === 'pan') setOverLink(spaceDown ? -1 : linkAt(toPage(pos.x, pos.y)));
    if (mode === 'measure' || mode === 'calibrate' || mode === 'axisCheck' || mode === 'quickArea') {
      const p = toPage(pos.x, pos.y);
      setCursor(p);
      setSnapped(snapTo(p, e));
    }
  };

  const onPointerUp = (e: React.PointerEvent) => {
    const pos = localPos(e);
    const wasPanning = panRef.current !== null;
    panRef.current = null;
    const down = downRef.current;
    downRef.current = null;
    // Finish an Alt+drag ceiling box (or a Count search box).
    if (boxRef.current) {
      const start = boxRef.current;
      boxRef.current = null;
      setBoxLive(null);
      const p2 = toPage(pos.x, pos.y);
      const wPx = Math.abs(p2.x - start.x) * view.zoom;
      const hPx = Math.abs(p2.y - start.y) * view.zoom;
      if (mode === 'note') {
        const drag = noteDrag.current;
        noteDrag.current = null;
        const still = !down || Math.hypot(pos.x - down.x, pos.y - down.y) <= CLICK_SLOP;
        if (drag) {
          if (still) props.onNoteOpen?.(drag.id);
          else props.onNoteMove?.(drag.id, p2.x - drag.from.x, p2.y - drag.from.y);
        } else if (still) {
          const on = highlightAt(p2);
          if (on) props.onNoteOpen?.(on);
          else props.onNoteClick?.(p2);
        } else if (wPx > 6 && hPx > 6) props.onNoteBox?.(start, p2);
        return;
      }
      if (mode === 'scaleArea') {
        if (wPx > 12 && hPx > 12) props.onScaleAreaBox?.(start, p2);
        return;
      }
      if (mode === 'count') {
        if (wPx > 6 && hPx > 6) props.onCountBox?.(start, p2);
        else if (down && Math.hypot(pos.x - down.x, pos.y - down.y) <= CLICK_SLOP) props.onCountClick?.(p2, 10 / view.zoom);
        return;
      }
      if (wPx > 6 && hPx > 6) {
        props.onFinishMeasurement([
          start,
          { x: p2.x, y: start.y },
          p2,
          { x: start.x, y: p2.y },
        ]);
      }
      return;
    }
    if (wasPanning || e.button !== 0 || !down) return;
    // Released within slop = a click (tool action).
    const p = toPage(pos.x, pos.y);

    if (mode === 'calibrate' || mode === 'axisCheck') {
      // Serialized: the dimension probe is async, and two quick clicks must
      // still land as point 1 and point 2 in order.
      const clickMode = mode;
      const epoch = resetEpoch.current;
      probeChain.current = probeChain.current.then(async () => {
        if (epoch !== resetEpoch.current) return;
        // Click-a-dimension: in Set Scale mode, a click that lands on written
        // dimension text reads it (and is NOT one of the two points).
        if (clickMode === 'calibrate' && props.onProbeDimension && (await props.onProbeDimension(p))) return;
        if (epoch !== resetEpoch.current) return;
        if (!pendingRef.current) {
          pendingRef.current = p;
          setPending(p);
          props.onFirstPointPlaced();
        } else {
          const p1 = pendingRef.current;
          pendingRef.current = null;
          setPending(null);
          // An extra click made before the length box opened is dropped, or it
          // would start another line behind it.
          resetEpoch.current++;
          props.onTwoPoints(clickMode, p1, p);
        }
      });
      return;
    }

    if (mode === 'quickArea') {
      if (props.qaDrawing) {
        const sp = snapTo(p, e);
        setChain([...chain, sp ?? p]);
      } else {
        props.onQuickAreaClick(p);
      }
      return;
    }

    if (mode === 'openings') {
      props.onOpeningClick(p, rotFwd(p));
      return;
    }

    if (mode === 'measure' && pointsPerMeter) {
      const del = deleteBoxRef.current;
      if (del && pos.x >= del.x && pos.x <= del.x + del.w && pos.y >= del.y && pos.y <= del.y + del.h) {
        props.onDeleteMeasurement(del.id);
        return;
      }
      const sp = snapTo(p, e);
      setChain([...chain, sp ?? p]);
      return;
    }

    if (mode === 'pan') {
      const del = deleteBoxRef.current;
      if (del && pos.x >= del.x && pos.x <= del.x + del.w && pos.y >= del.y && pos.y <= del.y + del.h) {
        props.onDeleteMeasurement(del.id);
        return;
      }
      const note = noteAt(pos);
      const id = note ? null : hitTest(p);
      const link = note ? -1 : linkAt(p);
      // A line drawn over the number still wins; a room around it doesn't.
      if (link >= 0 && (!id || props.measurements.some((m) => m.id === id && m.kind === 'ceiling'))) {
        props.onLink?.(link);
        return;
      }
      props.onSelect(id);
      const open = note ?? (id || areaHit(p) ? null : highlightAt(p));
      if (open) props.onNoteOpen?.(open);
    }
  };

  const onDoubleClick = (e: React.MouseEvent) => {
    if (chainMode && chain.length >= 2) {
      e.preventDefault();
      finishChain(chain);
    }
  };

  const onContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    // Nothing in progress: right-click on a measurement opens its menu.
    const idle = !pendingRef.current && chain.length === 0 && !boxRef.current && mode !== 'quickArea';
    if (idle && props.onMeasureMenu) {
      const rect = canvasRef.current!.getBoundingClientRect();
      const p = toPage(e.clientX - rect.left, e.clientY - rect.top);
      const id = hitTest(p) ?? areaHit(p);
      if (id) {
        props.onMeasureMenu(id, e.clientX, e.clientY);
        return;
      }
    }
    // Right-click is never required; treat it as a plain cancel.
    pendingRef.current = null;
    setPending(null);
    props.onCancelIntent();
  };

  const pointed = mode === 'pan' && !spaceDown ? props.links?.[overLink] : undefined;
  const cursorStyle = pointed
    ? 'pointer'
    : spaceDown || mode === 'pan'
      ? 'grab'
      : mode === 'calibrate' ||
          mode === 'axisCheck' ||
          mode === 'measure' ||
          mode === 'quickArea' ||
          mode === 'openings' ||
          mode === 'count' ||
          mode === 'scaleArea' ||
          mode === 'note'
        ? 'crosshair'
        : 'default';

  return (
    <canvas
      ref={canvasRef}
      className="overlay-canvas"
      title={pointed ? `Go to sheet ${pointed.no}` : undefined}
      style={{ width: size.w, height: size.h, cursor: cursorStyle }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerLeave={() => setOverLink(-1)}
      onDoubleClick={onDoubleClick}
      // Or the double-click that ends a line selects the words beside the plan.
      onMouseDown={(e) => { if (e.detail > 1) e.preventDefault(); }}
      onContextMenu={onContextMenu}
    />
  );
}
