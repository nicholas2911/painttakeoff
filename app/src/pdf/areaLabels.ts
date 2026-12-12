import type { PDFPageProxy } from 'pdfjs-dist';
import { readPageLines, type TextLine } from './scaleNotes';

/**
 * Room areas printed on the plan ("OFFICE 112 · 245 SF", "Bedroom 12.4 m²").
 * Quick Area checks its fill against the one printed inside the room: an
 * exact number when the drawing has one, and a warning when the fill is off.
 */
export interface AreaLabel {
  text: string;
  m2: number;
  /** Centre of the label, page space (scale 1, inherent rotation). */
  x: number;
  y: number;
  /** Size of the text line it sits on (page space). */
  w: number;
  h: number;
}

const SQFT_TO_M2 = 0.09290304;
const IMPERIAL = /(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)\s*(?:S\.?\s?F\.?|SQ\.?\s*FT\.?|SQ\.?\s*F\.?|SQUARE\s+FEET|FT²|FT2)(?![A-Z])/i;
const METRIC = /(\d+(?:[.,]\d+)?)\s*(?:m²|m2|sq\.?\s*m|sqm|M²|M2)(?![A-Za-z0-9])/;
/** Totals and gross figures aren't one room's floor. */
const NOT_A_ROOM = /\b(TOTAL|GROSS|GFA|GIA|NET|SITE|LOT|BUILDING|DWELLING|UNIT|FLOOR AREA)\b/i;

/** Pure: area labels from a page's text lines. Skips area-schedule cells
 *  (3+ labels stacked in one column) and totals. */
export function areaLabelsFromLines(lines: TextLine[]): AreaLabel[] {
  const found: AreaLabel[] = [];
  for (const l of lines) {
    if (NOT_A_ROOM.test(l.str)) continue;
    const imp = IMPERIAL.exec(l.str);
    const met = imp ? null : METRIC.exec(l.str);
    let m2 = 0;
    if (imp) m2 = parseFloat(imp[1].replace(/,/g, '')) * SQFT_TO_M2;
    else if (met) m2 = parseFloat(met[1].replace(',', '.'));
    if (!(m2 >= 0.5 && m2 <= 5000)) continue;
    found.push({ text: (imp ?? met)![0].trim(), m2, x: l.x + l.w / 2, y: l.y + l.h / 2, w: l.w, h: l.h });
  }
  return found
    .filter((a) => found.filter((o) => o !== a && Math.abs(o.x - a.x) < 1.5 * a.h && Math.abs(o.y - a.y) < 8 * a.h).length < 2);
}

export async function readAreaLabels(page: PDFPageProxy): Promise<AreaLabel[]> {
  const lines = await readPageLines(page);
  return lines ? areaLabelsFromLines(lines.lines) : [];
}

/**
 * The printed area inside a filled room: labels whose text box, padded by one
 * text height, is partly fill. (Small text rasterises to a solid ink island —
 * a hole in the fill — so the padding is what touches the room.) The nearest
 * to the click wins. `rooms` counts how many printed areas the fill holds:
 * 2+ means it most likely leaked into a neighbouring room.
 */
export function printedAreaInRoom(
  labels: AreaLabel[],
  mask: { data: Uint8Array; width: number; height: number; pointsPerPixel: number },
  click: { x: number; y: number },
): { label: AreaLabel; rooms: number } | null {
  const ppp = mask.pointsPerPixel;
  const scored = labels
    .map((l) => {
      const pad = l.h;
      const x0 = Math.max(0, Math.floor((l.x - l.w / 2 - pad) / ppp));
      const x1 = Math.min(mask.width - 1, Math.ceil((l.x + l.w / 2 + pad) / ppp));
      const y0 = Math.max(0, Math.floor((l.y - l.h / 2 - pad) / ppp));
      const y1 = Math.min(mask.height - 1, Math.ceil((l.y + l.h / 2 + pad) / ppp));
      let hits = 0;
      let total = 0;
      for (let y = y0; y <= y1; y++)
        for (let x = x0; x <= x1; x++) {
          total++;
          if (mask.data[y * mask.width + x]) hits++;
        }
      return { l, share: total ? hits / total : 0 };
    })
    // A label half outside the room belongs to the next room.
    .filter((s) => s.share >= 0.2);
  if (!scored.length) return null;
  const d = (l: AreaLabel) => Math.hypot(l.x - click.x, l.y - click.y);
  return { label: scored.reduce((b, s) => (d(s.l) < d(b.l) ? s : b)).l, rooms: scored.length };
}
