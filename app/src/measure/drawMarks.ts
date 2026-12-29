/**
 * Drawing measurements over a plan: the screen (Overlay) and the marked-up
 * PDF (pdf/markedPlan) both use this, so the PDF looks like the screen.
 */
import type { PagePoint } from '../types';
import type { Measurement } from './measureStore';
import type { PageRotation } from './pageProps';
import { colorFor } from './kindColors';
import { formatLength, type UnitSystem } from './units';

const SQFT_PER_M2 = 10.7639;
export const areaLabel = (m2: number, units: UnitSystem) => (units === 'metric' ? `${m2.toFixed(1)} m²` : `${Math.round(m2 * SQFT_PER_M2)} sq ft`);
const areaShort = (m2: number, units: UnitSystem) => (units === 'metric' ? `${m2.toFixed(1)} m²` : `${Math.round(m2 * SQFT_PER_M2)}`);
const font = (px: number, k: number) => `600 ${px * k}px "Segoe UI", system-ui, sans-serif`;

/** A #rrggbb colour as a see-through fill. */
export function tintOf(hex: string, alpha: number): string {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!m) return `rgba(142, 68, 173, ${alpha})`;
  return `rgba(${parseInt(m[1], 16)}, ${parseInt(m[2], 16)}, ${parseInt(m[3], 16)}, ${alpha})`;
}

/** Original page point → the page as turned by the user (clockwise). */
export function turnPoint(p: PagePoint, rot: PageRotation, baseW: number, baseH: number): PagePoint {
  return rot === 90
    ? { x: baseH - p.y, y: p.x }
    : rot === 180
      ? { x: baseW - p.x, y: baseH - p.y }
      : rot === 270
        ? { x: p.y, y: baseW - p.x }
        : p;
}

export interface MarkStyle {
  /** Page point → canvas, turned and zoomed. */
  sx(p: PagePoint): number;
  sy(p: PagePoint): number;
  dark: boolean;
  units: UnitSystem;
  showNames: boolean;
  /** Size of lines and letters: 1 on screen, more on a big picture. */
  k: number;
  countColor?(m: Measurement): string | undefined;
}

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** A boxed label above a point. With `del`, room for a ✕, whose place is
 *  returned. */
export function drawLabel(ctx: CanvasRenderingContext2D, x: number, y: number, text: string, color: string, o: { dark: boolean; k: number; del?: boolean }): Box | null {
  const { k } = o;
  ctx.font = font(13, k);
  const pad = 7 * k;
  const tw = ctx.measureText(text).width;
  const delW = o.del ? 20 * k : 0;
  const bx = x - (tw + delW) / 2 - pad;
  const by = y - 32 * k;
  ctx.fillStyle = o.dark ? 'rgba(28,34,43,0.94)' : 'rgba(255,255,255,0.95)';
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.5 * k;
  ctx.beginPath();
  ctx.roundRect(bx, by, tw + delW + pad * 2, 24 * k, 5 * k);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = o.dark ? '#e8ecf1' : '#1c2634';
  ctx.fillText(text, bx + pad, by + 16 * k);
  if (!o.del) return null;
  const dx = bx + pad + tw + 4;
  ctx.strokeStyle = '#c0352f';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(dx + 4, by + 7);
  ctx.lineTo(dx + 12, by + 15);
  ctx.moveTo(dx + 12, by + 7);
  ctx.lineTo(dx + 4, by + 15);
  ctx.stroke();
  return { x: dx, y: by + 3, w: 18, h: 18 };
}

/** A room's tint (a picture of its part of the page as it was stored), turned
 *  with the page. `zoom`, `panX`, `panY` place the page on the canvas. */
export function drawTint(
  ctx: CanvasRenderingContext2D,
  source: CanvasImageSource,
  rect: { qx: number; qy: number; qw: number; qh: number },
  rot: PageRotation,
  baseW: number,
  baseH: number,
  at: { zoom: number; panX: number; panY: number },
): void {
  ctx.save();
  ctx.translate(at.panX, at.panY);
  ctx.scale(at.zoom, at.zoom);
  if (rot === 0) ctx.drawImage(source, rect.qx, rect.qy, rect.qw, rect.qh);
  else {
    const side = rot === 90 || rot === 270;
    ctx.translate((side ? baseH : baseW) / 2, (side ? baseW : baseH) / 2);
    ctx.rotate((rot * Math.PI) / 180);
    ctx.drawImage(source, rect.qx - baseW / 2, rect.qy - baseH / 2, rect.qw, rect.qh);
  }
  ctx.restore();
}

/**
 * Finished measurements, except rooms (their tint is drawn with drawTint).
 * `selectedId` highlights one; the place of its ✕ is returned.
 */
export function drawMarks(
  ctx: CanvasRenderingContext2D,
  items: readonly Measurement[],
  o: MarkStyle & { opacity?: number; selectedId?: string | null; countDelete?: boolean },
): (Box & { id: string }) | null {
  const { sx, sy, dark, units, showNames, k } = o;
  const cActive = '#1a66cc';
  let del: (Box & { id: string }) | null = null;
  const label = (m: Measurement, x: number, y: number, text: string, color: string, canDelete: boolean) => {
    const box = drawLabel(ctx, x, y, text, color, { dark, k, del: canDelete });
    if (box) del = { ...box, id: m.id };
  };
  const path = (pts: readonly PagePoint[]) => {
    ctx.beginPath();
    pts.forEach((p, i) => (i === 0 ? ctx.moveTo(sx(p), sy(p)) : ctx.lineTo(sx(p), sy(p))));
  };
  ctx.globalAlpha = o.opacity ?? 1;
  for (const m of items) {
    const selected = !!o.selectedId && m.id === o.selectedId;
    if (m.kind === 'ceiling') {
      // Closed shape (ceiling, deck, floor…): tinted in its choice's
      // colour, distinct from Quick Area rooms (ceilings stay violet).
      const edge = colorFor(m, dark);
      path(m.points);
      ctx.closePath();
      ctx.fillStyle = tintOf(edge, dark ? 0.3 : 0.2);
      ctx.fill();
      ctx.strokeStyle = selected ? cActive : edge;
      ctx.lineWidth = (selected ? 3 : 1.5) * k;
      ctx.stroke();
      const mid = {
        x: m.points.reduce((s, p) => s + p.x, 0) / m.points.length,
        y: m.points.reduce((s, p) => s + p.y, 0) / m.points.length,
      };
      const size = areaLabel(m.areaM2, units);
      label(m, sx(mid), sy(mid), showNames ? `${m.label} · ${size}` : size, edge, selected);
    } else if (m.kind === 'count') {
      const color = o.countColor?.(m) ?? colorFor(m, dark);
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.lineWidth = (selected ? 2.5 : 1.5) * k;
      ctx.font = font(10, k);
      m.points.forEach((p, i) => {
        const x = sx(p);
        const y = sy(p);
        ctx.beginPath();
        ctx.arc(x, y, (selected ? 10 : 8) * k, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(x, y, 2 * k, 0, Math.PI * 2);
        ctx.fill();
        if (selected) ctx.fillText(String(i + 1), x + 11, y - 7);
      });
      if (m.points.length && (showNames || selected)) {
        // Well below the first marker; no ✕ while counting (drags search there).
        const p = m.points[0];
        label(m, sx(p), sy(p) + 45 * k, `${m.label} × ${m.points.length}`, color, selected && !!o.countDelete);
      }
    } else if (m.kind === 'opening') {
      const color = colorFor(m, dark);
      const x = sx(m.point);
      const y = sy(m.point);
      ctx.fillStyle = color;
      ctx.strokeStyle = color;
      ctx.lineWidth = (selected ? 3 : 1.5) * k;
      ctx.beginPath();
      if (m.openType === 'door') ctx.arc(x, y, 6 * k, 0, Math.PI * 2);
      else if (m.openType === 'window') {
        ctx.moveTo(x, y - 6 * k);
        ctx.lineTo(x + 6 * k, y);
        ctx.lineTo(x, y + 6 * k);
        ctx.lineTo(x - 6 * k, y);
        ctx.closePath();
      } else ctx.rect(x - 5.5 * k, y - 5.5 * k, 11 * k, 11 * k);
      ctx.fill();
      if (selected) {
        ctx.beginPath();
        ctx.arc(x, y, 11 * k, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.font = font(11, k);
      ctx.fillStyle = color;
      ctx.fillText(`−${areaShort(m.sfM2, units)}`, x + 9 * k, y + 4 * k);
    } else if (m.kind === 'length') {
      const color = selected ? cActive : colorFor(m, dark);
      ctx.strokeStyle = color;
      ctx.lineWidth = (selected ? 3 : 2) * k;
      path(m.points);
      ctx.stroke();
      for (const p of m.points) {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(sx(p), sy(p), (selected ? 4 : 3) * k, 0, Math.PI * 2);
        ctx.fill();
      }
      const half = Math.floor(m.points.length / 2);
      const mid = m.points[half];
      const prev = m.points[half - 1] ?? m.points[0];
      const size = formatLength(m.totalMeters, units);
      label(m, (sx(mid) + sx(prev)) / 2, (sy(mid) + sy(prev)) / 2, showNames ? `${m.label} · ${size}` : size, color, selected);
    }
  }
  ctx.globalAlpha = 1;
  return del;
}
