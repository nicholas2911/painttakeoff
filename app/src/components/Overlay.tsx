import { useEffect, useRef, useState } from 'react';
import type { PagePoint, ToolMode, ViewTransform } from '../types';
import { formatLength, pointDistance, type UnitSystem } from '../measure/units';
import type { Measurement } from '../measure/measureStore';
import { colorFor, chainColor, KIND_COLORS } from '../measure/kindColors';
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
  scaleAreas?: { id: string; x: number; y: number; w: number; h: number; label: string }[];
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

/** A #rrggbb colour as a see-through fill. */
function tintOf(hex: string, alpha: number): string {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!m) return `rgba(142, 68, 173, ${alpha})`;
  return `rgba(${parseInt(m[1], 16)}, ${parseInt(m[2], 16)}, ${parseInt(m[3], 16)}, ${alpha})`;
}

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
  const cActive = '#1a66cc'; // selection highlight
  // In-progress chain takes the color of the kind being measured.
  const cChain = chainColor(props.measureKind, props.dark);

  const SQFT_PER_M2 = 10.7639;
  const formatAreaLabel = (m2: number) =>
    units === 'metric' ? `${m2.toFixed(1)} m²` : `${Math.round(m2 * SQFT_PER_M2)} sq ft`;
  const formatAreaShort = (m2: number) =>
    units === 'metric' ? `${m2.toFixed(1)} m²` : `${Math.round(m2 * SQFT_PER_M2)}`;

  /** Chain drawing is used by Measure and by Quick Area's polygon cut-out. */
  const chainMode = mode === 'measure' || (mode === 'quickArea' && props.qaDrawing);

  // ---------- rotation: stored page space ↔ displayed (rotated) space ----------
  const rot = props.rotation;
  const baseW = props.basePageW;
  const baseH = props.basePageH;
  /** Original page point → rotated page point (clockwise). */
  const rotFwd = (p: PagePoint): PagePoint =>
    rot === 90
      ? { x: baseH - p.y, y: p.x }
      : rot === 180
        ? { x: baseW - p.x, y: baseH - p.y }
        : rot === 270
          ? { x: p.y, y: baseW - p.x }
          : p;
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
  const snapTo = (p: PagePoint): PagePoint | null => {
    if (!chainMode) return null;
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
    const dpr = window.devicePixelRatio || 1;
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

    const drawLabel = (x: number, y: number, text: string, color: string, withDelete?: string) => {
      ctx.font = '600 13px "Segoe UI", system-ui, sans-serif';
      const pad = 7;
      const tw = ctx.measureText(text).width;
      const delW = withDelete ? 20 : 0;
      const bx = x - (tw + delW) / 2 - pad;
      const by = y - 32;
      ctx.fillStyle = props.dark ? 'rgba(28,34,43,0.94)' : 'rgba(255,255,255,0.95)';
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(bx, by, tw + delW + pad * 2, 24, 5);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = props.dark ? '#e8ecf1' : '#1c2634';
      ctx.fillText(text, bx + pad, by + 16);
      if (withDelete) {
        const dx = bx + pad + tw + 4;
        ctx.strokeStyle = '#c0352f';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(dx + 4, by + 7);
        ctx.lineTo(dx + 12, by + 15);
        ctx.moveTo(dx + 12, by + 7);
        ctx.lineTo(dx + 4, by + 15);
        ctx.stroke();
        deleteBoxRef.current = { x: dx, y: by + 3, w: 18, h: 18, id: withDelete };
      }
    };

    // Drawings at their own scale: dashed box + scale tag.
    for (const a of props.scaleAreas ?? []) {
      const corners = [
        { x: a.x, y: a.y },
        { x: a.x + a.w, y: a.y },
        { x: a.x + a.w, y: a.y + a.h },
        { x: a.x, y: a.y + a.h },
      ];
      const col = props.dark ? '#c9a2ff' : '#7a3fc4';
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
      if (rot === 0) {
        ctx.drawImage(
          ov.source,
          ov.rect.qx * view.zoom + view.panX,
          ov.rect.qy * view.zoom + view.panY,
          ov.rect.qw * view.zoom,
          ov.rect.qh * view.zoom,
        );
      } else {
        // Masks are full-page images captured in the page's ORIGINAL
        // orientation — rotate them about the page center with the page.
        const Wc = rot === 90 || rot === 270 ? baseH : baseW;
        const Hc = rot === 90 || rot === 270 ? baseW : baseH;
        ctx.save();
        ctx.translate(view.panX, view.panY);
        ctx.scale(view.zoom, view.zoom);
        ctx.translate(Wc / 2, Hc / 2);
        ctx.rotate((rot * Math.PI) / 180);
        ctx.drawImage(ov.source, -ov.rect.qw / 2, -ov.rect.qh / 2, ov.rect.qw, ov.rect.qh);
        ctx.restore();
      }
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

    // Finished measurements. `interactive` false = background pass: no
    // selection highlight, no delete-✕ affordance (those items aren't the
    // active layer, so clicking them shouldn't do anything).
    const drawMeasurementSet = (items: Measurement[], opacity: number, interactive: boolean) => {
      ctx.globalAlpha = opacity;
      for (const m of items) {
        if (m.kind === 'ceiling') {
          // Closed shape (ceiling, deck, floor…): tinted in its choice's
          // colour, distinct from Quick Area rooms (ceilings stay violet).
          const selected = interactive && m.id === props.selectedId;
          const edge = colorFor(m, props.dark);
          const tint = tintOf(edge, props.dark ? 0.3 : 0.2);
          ctx.beginPath();
          m.points.forEach((p, i) => (i === 0 ? ctx.moveTo(sx(p), sy(p)) : ctx.lineTo(sx(p), sy(p))));
          ctx.closePath();
          ctx.fillStyle = tint;
          ctx.fill();
          ctx.strokeStyle = selected ? cActive : edge;
          ctx.lineWidth = selected ? 3 : 1.5;
          ctx.stroke();
          const cxm = m.points.reduce((s, p) => s + p.x, 0) / m.points.length;
          const cym = m.points.reduce((s, p) => s + p.y, 0) / m.points.length;
          drawLabel(
            sx({ x: cxm, y: cym }),
            sy({ x: cxm, y: cym }),
            props.showNamesOnPlan ? `${m.label} · ${formatAreaLabel(m.areaM2)}` : formatAreaLabel(m.areaM2),
            edge,
            interactive && selected ? m.id : undefined,
          );
          continue;
        }
        if (m.kind === 'area') continue; // Quick Area rooms render via their mask overlay
        if (m.kind === 'count') {
          const selected = interactive && m.id === props.selectedId;
          const color = props.countColor?.(m) ?? colorFor(m, props.dark);
          ctx.strokeStyle = color;
          ctx.fillStyle = color;
          ctx.lineWidth = selected ? 2.5 : 1.5;
          ctx.font = '600 10px "Segoe UI", system-ui, sans-serif';
          m.points.forEach((p, i) => {
            const x = sx(p);
            const y = sy(p);
            ctx.beginPath();
            ctx.arc(x, y, selected ? 10 : 8, 0, Math.PI * 2);
            ctx.stroke();
            ctx.beginPath();
            ctx.arc(x, y, 2, 0, Math.PI * 2);
            ctx.fill();
            if (selected) ctx.fillText(String(i + 1), x + 11, y - 7);
          });
          if (m.points.length && (props.showNamesOnPlan || selected)) {
            const p = m.points[0];
            // Well below the first marker; no ✕ while counting (drags search there).
            drawLabel(sx(p), sy(p) + 34, `${m.label} × ${m.points.length}`, color, interactive && selected && mode !== 'count' ? m.id : undefined);
          }
          continue;
        }
        if (m.kind === 'opening') {
          const selected = interactive && m.id === props.selectedId;
          const color = colorFor(m, props.dark);
          const x = sx(m.point);
          const y = sy(m.point);
          ctx.fillStyle = color;
          ctx.strokeStyle = color;
          ctx.lineWidth = selected ? 3 : 1.5;
          ctx.beginPath();
          if (m.openType === 'door') ctx.arc(x, y, 6, 0, Math.PI * 2);
          else if (m.openType === 'window') {
            ctx.moveTo(x, y - 6);
            ctx.lineTo(x + 6, y);
            ctx.lineTo(x, y + 6);
            ctx.lineTo(x - 6, y);
            ctx.closePath();
          } else ctx.rect(x - 5.5, y - 5.5, 11, 11);
          ctx.fill();
          if (selected) {
            ctx.beginPath();
            ctx.arc(x, y, 11, 0, Math.PI * 2);
            ctx.stroke();
          }
          ctx.font = '600 11px "Segoe UI", system-ui, sans-serif';
          ctx.fillStyle = color;
          ctx.fillText(`−${formatAreaShort(m.sfM2)}`, x + 9, y + 4);
          continue;
        }
        if (m.kind !== 'length') continue;
        const selected = interactive && m.id === props.selectedId;
        const color = selected ? cActive : colorFor(m, props.dark);
        ctx.strokeStyle = color;
        ctx.lineWidth = selected ? 3 : 2;
        ctx.beginPath();
        m.points.forEach((p, i) => (i === 0 ? ctx.moveTo(sx(p), sy(p)) : ctx.lineTo(sx(p), sy(p))));
        ctx.stroke();
        for (const p of m.points) {
          ctx.fillStyle = color;
          ctx.beginPath();
          ctx.arc(sx(p), sy(p), selected ? 4 : 3, 0, Math.PI * 2);
          ctx.fill();
        }
        const mid = m.points[Math.floor(m.points.length / 2)];
        const prev = m.points[Math.floor(m.points.length / 2) - 1] ?? m.points[0];
        drawLabel(
          (sx(mid) + sx(prev)) / 2,
          (sy(mid) + sy(prev)) / 2,
          props.showNamesOnPlan ? `${m.label} · ${formatLength(m.totalMeters, units)}` : formatLength(m.totalMeters, units),
          color,
          interactive && selected ? m.id : undefined,
        );
      }
      ctx.globalAlpha = 1;
    };

    if (props.backgroundMeasurements?.length) {
      drawMeasurementSet(props.backgroundMeasurements, props.backgroundOpacity ?? 1, false);
    }
    drawMeasurementSet(props.measurements, 1, true);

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
        drawLabel(sx(live), sy(live), `${formatLength(seg, units)}  ·  total ${formatLength(total, units)}`, cChain);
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
    if (boxRef.current && boxLive) {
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
    if (e.button === 0 && !spaceDown && (mode === 'count' || mode === 'scaleArea')) {
      boxRef.current = toPage(pos.x, pos.y);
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
    if (mode === 'measure' || mode === 'calibrate' || mode === 'axisCheck' || mode === 'quickArea') {
      const p = toPage(pos.x, pos.y);
      setCursor(p);
      setSnapped(snapTo(p));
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
        const sp = snapTo(p);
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
      const sp = snapTo(p);
      setChain([...chain, sp ?? p]);
      return;
    }

    if (mode === 'pan') {
      const del = deleteBoxRef.current;
      if (del && pos.x >= del.x && pos.x <= del.x + del.w && pos.y >= del.y && pos.y <= del.y + del.h) {
        props.onDeleteMeasurement(del.id);
        return;
      }
      props.onSelect(hitTest(p));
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

  const cursorStyle =
    spaceDown || mode === 'pan'
      ? 'grab'
      : mode === 'calibrate' ||
          mode === 'axisCheck' ||
          mode === 'measure' ||
          mode === 'quickArea' ||
          mode === 'openings' ||
          mode === 'count' ||
          mode === 'scaleArea'
        ? 'crosshair'
        : 'default';

  return (
    <canvas
      ref={canvasRef}
      className="overlay-canvas"
      style={{ width: size.w, height: size.h, cursor: cursorStyle }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onDoubleClick={onDoubleClick}
      onContextMenu={onContextMenu}
    />
  );
}
