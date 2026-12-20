/**
 * Outside work: siding (length × height, per SF), fascia and soffit (per
 * LF), and decks / porch floors (drawn area, per SF). Kept apart from the
 * interior walls, ceilings and trim so neither changes the other's numbers.
 */
import type { Measurement, OpeningMeasurement } from '../../measure/measureStore';

/** Everything the Measure tool can draw. */
export type MeasureChoice = 'wall' | 'trim' | 'ceiling' | 'siding' | 'fascia' | 'soffit' | 'deck';
export const INTERIOR_CHOICES = ['wall', 'trim', 'ceiling'] as const;
export const EXTERIOR_CHOICES = ['siding', 'fascia', 'soffit', 'deck'] as const;
export type ExteriorKind = (typeof EXTERIOR_CHOICES)[number];

export const CHOICE_NAME: Record<MeasureChoice, string> = {
  wall: 'Wall',
  trim: 'Trim',
  ceiling: 'Ceiling',
  siding: 'Siding',
  fascia: 'Fascia',
  soffit: 'Soffit',
  deck: 'Deck',
};

/** How the choice is drawn: a wall-like run, a trim-like run, or a closed shape. */
export function shapeOf(k: MeasureChoice): 'wall' | 'trim' | 'ceiling' {
  return k === 'deck' || k === 'ceiling' ? 'ceiling' : k === 'siding' || k === 'wall' ? 'wall' : 'trim';
}

/** A measurement's choice (what it is priced as). */
export function choiceOf(m: Measurement): MeasureChoice | null {
  if (m.kind === 'length') return m.purpose ?? 'wall';
  if (m.kind === 'ceiling') return m.purpose === 'deck' ? 'deck' : 'ceiling';
  return null;
}

export function exteriorKindOf(m: Measurement): ExteriorKind | null {
  const c = choiceOf(m);
  return c && (EXTERIOR_CHOICES as readonly string[]).includes(c) ? (c as ExteriorKind) : null;
}

export interface ExteriorQty {
  sidingM2: number;
  fasciaM: number;
  soffitM: number;
  deckM2: number;
}

export const NO_EXTERIOR: ExteriorQty = { sidingM2: 0, fasciaM: 0, soffitM: 0, deckM2: 0 };

export function addExterior(a: ExteriorQty, b: ExteriorQty): ExteriorQty {
  return {
    sidingM2: a.sidingM2 + b.sidingM2,
    fasciaM: a.fasciaM + b.fasciaM,
    soffitM: a.soffitM + b.soffitM,
    deckM2: a.deckM2 + b.deckM2,
  };
}

/** One measurement's outside quantities; siding net of the doors and
 *  windows assigned to it (when deducting). */
export function exteriorQtyOf(m: Measurement, items: Measurement[], defaultHeightM: number, deduct: boolean): ExteriorQty {
  const k = exteriorKindOf(m);
  if (!k) return NO_EXTERIOR;
  if (m.kind === 'ceiling') return { ...NO_EXTERIOR, deckM2: m.areaM2 };
  if (m.kind !== 'length') return NO_EXTERIOR;
  if (k === 'fascia') return { ...NO_EXTERIOR, fasciaM: m.totalMeters };
  if (k === 'soffit') return { ...NO_EXTERIOR, soffitM: m.totalMeters };
  const gross = m.totalMeters * (m.wallHeightM ?? defaultHeightM);
  const openings = deduct ? openingsOn(m.id, items) : 0;
  return { ...NO_EXTERIOR, sidingM2: Math.max(0, gross - openings) };
}

function openingsOn(id: string, items: Measurement[]): number {
  return items
    .filter((o): o is OpeningMeasurement => o.kind === 'opening' && o.assignedTo === id)
    .reduce((s, o) => s + o.sfM2, 0);
}

/** A page's outside quantities, and the opening area that went to siding
 *  (so it isn't also taken off the inside walls). */
export function pageExterior(items: Measurement[], defaultHeightM: number, deduct: boolean): ExteriorQty & { sidingOpeningsM2: number } {
  let q = NO_EXTERIOR;
  let sidingOpeningsM2 = 0;
  for (const m of items) {
    if (!exteriorKindOf(m)) continue;
    q = addExterior(q, exteriorQtyOf(m, items, defaultHeightM, deduct));
    if (exteriorKindOf(m) === 'siding') sidingOpeningsM2 += openingsOn(m.id, items);
  }
  return { ...q, sidingOpeningsM2 };
}

const SQFT_PER_M2 = 10.7639;
const FT_PER_M = 3.28084;
const n0 = (x: number) => Math.round(x).toLocaleString('en-CA');

export function hasExterior(q: ExteriorQty | undefined): boolean {
  return !!q && q.sidingM2 + q.fasciaM + q.soffitM + q.deckM2 > 0;
}

/** "siding 1,240 SF", "fascia 180 LF"… for what's measured. */
export function exteriorParts(q: ExteriorQty): string[] {
  return [
    q.sidingM2 > 0 ? `siding ${n0(q.sidingM2 * SQFT_PER_M2)} SF` : '',
    q.fasciaM > 0 ? `fascia ${n0(q.fasciaM * FT_PER_M)} LF` : '',
    q.soffitM > 0 ? `soffit ${n0(q.soffitM * FT_PER_M)} LF` : '',
    q.deckM2 > 0 ? `deck ${n0(q.deckM2 * SQFT_PER_M2)} SF` : '',
  ].filter(Boolean);
}
