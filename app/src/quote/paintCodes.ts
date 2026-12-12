/**
 * Paint codes — the finish schedule's PT-1, PT-2… Each names one product,
 * colour and sheen. Walls, ceilings, trim and rooms can be tagged with a
 * code; the quote groups by code and the material list orders by it.
 * Per project (a finish schedule belongs to one job).
 */

export interface PaintCode {
  id: string;
  /** Short tag shown everywhere: "PT-1". */
  code: string;
  /** "Benjamin Moore Regal Select" */
  product: string;
  /** "OC-65 Chantilly Lace" */
  colour: string;
  sheen: Sheen;
}

export const SHEENS = ['Flat', 'Matte', 'Eggshell', 'Pearl', 'Satin', 'Semi-gloss', 'Gloss'] as const;
export type Sheen = (typeof SHEENS)[number];

const PREFIX = 'pt:v1:paintcodes:';

export function loadPaintCodes(projectId: string): PaintCode[] {
  try {
    const raw = localStorage.getItem(PREFIX + projectId);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Partial<PaintCode>[];
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((c) => c && typeof c.id === 'string' && typeof c.code === 'string')
      .map((c) => ({
        id: c.id!,
        code: c.code!,
        product: c.product ?? '',
        colour: c.colour ?? '',
        sheen: SHEENS.includes(c.sheen as Sheen) ? (c.sheen as Sheen) : 'Eggshell',
      }));
  } catch {
    return [];
  }
}

export function savePaintCodes(projectId: string, codes: PaintCode[]): void {
  try {
    localStorage.setItem(PREFIX + projectId, JSON.stringify(codes));
  } catch {
    /* non-fatal */
  }
}

/** The next free "PT-n" tag. */
export function nextPaintCode(codes: PaintCode[]): string {
  let n = 1;
  const taken = new Set(codes.map((c) => c.code.trim().toUpperCase()));
  while (taken.has(`PT-${n}`)) n++;
  return `PT-${n}`;
}

export function newPaintCode(codes: PaintCode[]): PaintCode {
  return {
    id: `pc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    code: nextPaintCode(codes),
    product: '',
    colour: '',
    sheen: 'Eggshell',
  };
}

/** "PT-1 · Regal Select · Chantilly Lace · Eggshell" (empty parts skipped). */
export function describePaintCode(c: PaintCode): string {
  return [c.code, c.product, c.colour, c.sheen].filter((s) => s && s.trim()).join(' · ');
}
