/**
 * The marked-up plan: each sheet with its measurements coloured in, and a
 * strip under the drawing saying what each colour is and how much of it
 * there is. Never any prices.
 */
import { areaLabel, drawLabel, drawMarks, drawTint, turnPoint } from '../measure/drawMarks';
import { drawHighlights, drawNotes, type PlanNote } from '../measure/notes';
import { choiceName, choiceOf } from '../measure/choices';
import { colorFor, KIND_COLORS } from '../measure/kindColors';
import type { AreaMeasurement, Measurement } from '../measure/measureStore';
import type { PageRotation } from '../measure/pageProps';
import { formatLength, type UnitSystem } from '../measure/units';
import type { PagePoint } from '../types';
import type { PlanDoc } from './pdfDocument';
import { writePicturePdf, type PicturePage } from './writePdf';

export interface MarkedSheet {
  pageNum: number;
  label: string;
  rotation: PageRotation;
  scale: string;
  items: readonly Measurement[];
  notes?: readonly PlanNote[];
}

export interface MarkedOptions {
  title: string;
  /** What is shown, when it isn't everything ("Electrical"). */
  only: string;
  showNames: boolean;
  units: UnitSystem;
  countColor?(m: Measurement): string | undefined;
}

export interface KeyRow {
  color: string;
  name: string;
  amount: string;
}

/** What the colours mean, with totals. */
export function keyRows(items: readonly Measurement[], o: Pick<MarkedOptions, 'units' | 'countColor'>): KeyRow[] {
  const rows = new Map<string, { color: string; name: string; ft: number; m2: number; n: number }>();
  for (const m of items) {
    const c = choiceOf(m);
    const color = (m.kind === 'count' && o.countColor?.(m)) || colorFor(m, false);
    const name =
      m.kind === 'opening'
        ? { door: 'Doors', window: 'Windows', slider: 'Sliding doors' }[m.openType]
        : m.kind === 'count'
          ? m.label
          : c
            ? choiceName(c)
            : 'Rooms';
    const key = `${m.kind}:${name}:${color}`;
    const r = rows.get(key) ?? { color, name, ft: 0, m2: 0, n: 0 };
    if (m.kind === 'length') r.ft += m.totalMeters;
    else if (m.kind === 'ceiling') r.m2 += m.areaM2;
    else if (m.kind === 'area') r.m2 += m.floorAreaM2;
    else r.n += m.kind === 'count' ? m.points.length : 1;
    rows.set(key, r);
  }
  return [...rows.values()].map((r) => ({
    color: r.color,
    name: r.name,
    amount: r.n ? `× ${r.n}` : r.ft ? formatLength(r.ft, o.units) : areaLabel(r.m2, o.units),
  }));
}

/** Sharp enough to read the small print on a 36 × 24 sheet, small enough to
 *  email a few. */
const MAX_PIXELS = 20e6;
const MAX_SCALE = 3;

const loadImage = (src: string) =>
  new Promise<HTMLImageElement>((ok, no) => {
    const img = new Image();
    img.onload = () => ok(img);
    img.onerror = () => no(new Error('A room’s picture didn’t load.'));
    img.src = src;
  });

/** A spot inside a room for its label (page space): the middle of the
 *  widest run on the room's middle row. */
function insideRoom(img: HTMLImageElement, m: AreaMeasurement): PagePoint | null {
  const w = Math.min(600, img.naturalWidth);
  const h = Math.max(1, Math.round((img.naturalHeight * w) / img.naturalWidth));
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx || !m.maskRect) return null;
  ctx.drawImage(img, 0, 0, w, h);
  const a = ctx.getImageData(0, 0, w, h).data;
  let n = 0;
  let sum = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (a[(y * w + x) * 4 + 3] > 0) { n++; sum += y; }
  if (!n) return null;
  const y = Math.round(sum / n);
  let best = [0, 0];
  let from = -1;
  for (let x = 0; x <= w; x++) {
    const on = x < w && a[(y * w + x) * 4 + 3] > 0;
    if (on && from < 0) from = x;
    if (!on && from >= 0) {
      if (x - from > best[1] - best[0]) best = [from, x];
      from = -1;
    }
  }
  if (best[1] === 0) return null;
  const { qx, qy, qw, qh } = m.maskRect;
  return { x: qx + ((best[0] + best[1]) / 2 / w) * qw, y: qy + (y / h) * qh };
}

async function drawSheet(doc: PlanDoc, s: MarkedSheet, o: MarkedOptions): Promise<PicturePage> {
  const page = await doc.getPage(s.pageNum);
  const base = page.getViewport({ scale: 1 });
  const turned = page.getViewport({ scale: 1, rotation: (page.rotate + s.rotation) % 360 });
  const scale = Math.min(MAX_SCALE, Math.sqrt(MAX_PIXELS / (turned.width * turned.height)));
  const w = Math.round(turned.width * scale);
  const drawingH = Math.round(turned.height * scale);
  // Letters the same share of the sheet, whatever its size.
  const k = Math.max(w, drawingH) / 1200;

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('no canvas');
  // The key under the drawing: as many rows as its names need.
  const rows = keyRows(s.items, o);
  const pad = 18 * k;
  const line = 26 * k;
  ctx.font = `600 ${14 * k}px "Segoe UI", system-ui, sans-serif`;
  const cells: { x: number; y: number; r: KeyRow }[] = [];
  let x = pad;
  let y = 0;
  for (const r of rows) {
    const cw = ctx.measureText(`${r.name}  ${r.amount}`).width + 48 * k;
    if (x > pad && x + cw > w - pad) {
      x = pad;
      y += line;
    }
    cells.push({ x, y, r });
    x += cw;
  }
  const keyTop = drawingH + pad + 26 * k;
  const h = Math.round(keyTop + y + line + pad);
  canvas.width = w;
  canvas.height = h;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);

  await page.render({
    canvasContext: ctx,
    viewport: page.getViewport({ scale, rotation: (page.rotate + s.rotation) % 360 }),
    background: '#ffffff',
  }).promise;
  ctx.setTransform(1, 0, 0, 1, 0, 0);

  const sx = (p: PagePoint) => turnPoint(p, s.rotation, base.width, base.height).x * scale;
  const sy = (p: PagePoint) => turnPoint(p, s.rotation, base.width, base.height).y * scale;
  drawHighlights(ctx, s.notes ?? [], { sx, sy, k });
  const names: [PagePoint, AreaMeasurement][] = [];
  for (const m of s.items) {
    if (m.kind !== 'area' || !m.maskDataUrl || !m.maskRect) continue;
    const mask = await loadImage(m.maskDataUrl);
    drawTint(ctx, mask, m.maskRect, s.rotation, base.width, base.height, { zoom: scale, panX: 0, panY: 0 });
    if (m.cutoutsDataUrl) drawTint(ctx, await loadImage(m.cutoutsDataUrl), m.maskRect, s.rotation, base.width, base.height, { zoom: scale, panX: 0, panY: 0 });
    const spot = insideRoom(mask, m);
    if (spot) names.push([spot, m]);
  }
  for (const [p, m] of names) {
    const size = areaLabel(m.floorAreaM2, o.units);
    drawLabel(ctx, sx(p), sy(p) + 20 * k, o.showNames ? `${m.label} · ${size}` : size, KIND_COLORS.light.room, { dark: false, k });
  }
  drawMarks(ctx, s.items, { sx, sy, dark: false, units: o.units, showNames: o.showNames, k, countColor: o.countColor });
  drawNotes(ctx, s.notes ?? [], { sx, sy, k, within: { w, h: drawingH } });

  // ---- the key ----
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, drawingH, w, h - drawingH);
  ctx.fillStyle = '#26302b';
  ctx.fillRect(0, drawingH, w, 2 * k);
  ctx.font = `700 ${15 * k}px "Segoe UI", system-ui, sans-serif`;
  ctx.fillText([o.title, s.label, o.only, s.scale].filter(Boolean).join('  ·  '), pad, drawingH + pad + 12 * k, w - pad * 2);
  for (const c of cells) {
    ctx.fillStyle = c.r.color;
    ctx.beginPath();
    ctx.roundRect(c.x, keyTop + c.y + 5 * k, 16 * k, 16 * k, 3 * k);
    ctx.fill();
    ctx.fillStyle = '#1c2634';
    ctx.font = `600 ${14 * k}px "Segoe UI", system-ui, sans-serif`;
    ctx.fillText(`${c.r.name}  ${c.r.amount}`, c.x + 23 * k, keyTop + c.y + 18 * k);
  }

  const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, 'image/jpeg', 0.82));
  // Give the memory back now, not when the garbage collector gets to it.
  canvas.width = canvas.height = 1;
  page.cleanup();
  if (!blob) throw new Error('That sheet is too big to save.');
  return { w: w / scale, h: h / scale, jpeg: new Uint8Array(await blob.arrayBuffer()), pxW: w, pxH: h };
}

/** Every sheet, one at a time. null = stopped by the user. */
export async function markedPlanPdf(
  doc: PlanDoc,
  sheets: readonly MarkedSheet[],
  o: MarkedOptions,
  onSheet: (n: number) => boolean,
): Promise<Blob | null> {
  const out: PicturePage[] = [];
  for (let i = 0; i < sheets.length; i++) {
    if (!onSheet(i + 1)) return null;
    out.push(await drawSheet(doc, sheets[i], o));
  }
  // Stopped during the last one.
  if (!onSheet(sheets.length)) return null;
  return writePicturePdf(out);
}
