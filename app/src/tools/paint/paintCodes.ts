import type { Measurement } from '../../measure/measureStore';
import type { ToolData } from '../types';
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

// ---------- a measurement's paint code ----------
// Stored in m.tools.paint.code (Tool Box phase 1). Projects saved before
// that kept it in m.paintCode; migratePaintCode moves it on load.

/** The paint code id on a measurement, if any. */
export function paintCodeOf(m: Measurement): string | undefined {
  return m.tools?.paint?.code;
}

/** The measurement with its paint code set (or cleared with null). */
export function withPaintCode<M extends Measurement>(m: M, codeId: string | null): M {
  const paint: NonNullable<ToolData['paint']> = { ...m.tools?.paint };
  if (codeId) paint.code = codeId;
  else delete paint.code;
  const tools: ToolData = { ...m.tools, paint };
  if (Object.keys(paint).length === 0) delete tools.paint;
  // no empty slots left behind
  const { tools: _old, ...rest } = m;
  void _old;
  return (Object.keys(tools).length === 0 ? rest : { ...rest, tools }) as M;
}

/** Old projects: m.paintCode → m.tools.paint.code. */
export function migratePaintCode(m: Measurement): Measurement {
  if (!('paintCode' in m)) return m;
  const { paintCode, ...rest } = m as Measurement & { paintCode?: string };
  if (!paintCode || paintCodeOf(m)) return rest as Measurement;
  return withPaintCode(rest as Measurement, paintCode);
}
