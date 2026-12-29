import type { PriceBook } from './priceBook';
import type { QuoteGroup } from './quote';
import type { PaintCode } from './paintCodes';

/**
 * The paint order: gallons per product × colour × sheen, from the quote's
 * per-paint-code breakdown, rounded to what you'd buy (5-gal pails + 1-gal
 * cans). Untagged walls and ceilings get a line each.
 */
export interface PaintOrderLine {
  /** "PT-1" or "Walls (no paint code)". */
  label: string;
  product: string;
  colour: string;
  sheen: string;
  /** What it's going on: "walls", "walls + ceilings"… */
  surfaces: string;
  gallons: number;
  pails: number;
  cans: number;
}

/** Gallons for an area, from the Price Book's coats, coverage and waste —
 *  independent of the wall pricing mode (simple $/SF still needs paint). */
export function gallonsFor(sf: number, pb: PriceBook, sprayed: boolean): number {
  const coverage = pb.coverage[pb.coverageChoice];
  if (!(sf > 0) || !(coverage > 0)) return 0;
  const coats = Math.max(1, Math.round(pb.coats));
  return ((sf * coats) / coverage) * (1 + (sprayed ? pb.wasteSprayed : pb.wasteRolled));
}

/** 5-gal pails plus 1-gal cans; 4+ leftover gallons buys another pail
 *  (a pail costs about four cans). */
export function packSizes(gallons: number): { pails: number; cans: number } {
  if (!(gallons > 0)) return { pails: 0, cans: 0 };
  const whole = Math.ceil(gallons - 1e-9);
  let pails = Math.floor(whole / 5);
  let cans = whole - pails * 5;
  if (cans >= 4) {
    pails++;
    cans = 0;
  }
  return { pails, cans };
}

export function paintOrder(codeGroups: QuoteGroup[], codes: PaintCode[], pb: PriceBook): PaintOrderLine[] {
  const sprayedWalls = pb.wallMethod === 'spray';
  const byId = new Map(codes.map((c) => [`code-${c.id}`, c]));
  const lines: PaintOrderLine[] = [];
  const push = (label: string, c: Partial<PaintCode>, surfaces: string[], gallons: number) => {
    if (gallons <= 0) return;
    lines.push({
      label,
      product: c.product ?? '',
      colour: c.colour ?? '',
      sheen: c.sheen ?? '',
      surfaces: surfaces.join(' + '),
      gallons,
      ...packSizes(gallons),
    });
  };
  for (const g of codeGroups) {
    const wallsGal = gallonsFor(g.walls.qty, pb, sprayedWalls);
    const ceilGal = gallonsFor(g.ceilings.qty, pb, false);
    const code = byId.get(g.id);
    if (code) {
      const surfaces = [wallsGal > 0 ? 'walls' : '', ceilGal > 0 ? 'ceilings' : ''].filter(Boolean);
      push(code.code, code, surfaces, wallsGal + ceilGal);
    } else {
      // Untagged: walls and ceilings are usually different paint.
      push('Walls (no paint code)', {}, ['walls'], wallsGal);
      push('Ceilings (no paint code)', {}, ['ceilings'], ceilGal);
    }
  }
  // Two codes can name the same product, colour and sheen — one order line.
  const merged: PaintOrderLine[] = [];
  for (const l of lines) {
    const same = l.product
      ? merged.find((m) => m.product === l.product && m.colour === l.colour && m.sheen === l.sheen)
      : undefined;
    if (same) {
      same.label += `, ${l.label}`;
      same.surfaces = [...new Set([...same.surfaces.split(' + '), ...l.surfaces.split(' + ')])].join(' + ');
      same.gallons += l.gallons;
      Object.assign(same, packSizes(same.gallons));
    } else merged.push({ ...l });
  }
  return merged;
}

/** "2 × 5 gal + 3 × 1 gal" */
export function packText(l: { pails: number; cans: number }): string {
  return [l.pails ? `${l.pails} × 5 gal` : '', l.cans ? `${l.cans} × 1 gal` : ''].filter(Boolean).join(' + ') || '—';
}

/** The same for an order list: pails and cans on their own lines. */
export function orderItemsOf(lines: readonly PaintOrderLine[]): { item: string; qty: number; unit: string; key: string }[] {
  return lines.flatMap((l) => {
    const what = [l.product, l.colour, l.sheen].filter(Boolean).join(', ');
    const item = what ? `${what} (${l.label}, ${l.surfaces})` : `${l.label}: paint to be picked`;
    return [
      ...(l.pails ? [{ item, qty: l.pails, unit: 'pails (5 gal)', key: `${l.label}|pails` }] : []),
      ...(l.cans ? [{ item, qty: l.cans, unit: 'cans (1 gal)', key: `${l.label}|cans` }] : []),
    ];
  });
}

/** Plain-text list for the paint store (clipboard). */
export function paintOrderText(lines: PaintOrderLine[], project: string): string {
  const out = [`Paint order — ${project}`, ''];
  for (const l of lines) {
    const what = [l.product, l.colour, l.sheen].filter(Boolean).join(', ') || 'paint (not specified)';
    out.push(`${l.label}: ${what} — ${packText(l)} (${l.gallons.toFixed(1)} gal for ${l.surfaces})`);
  }
  return out.join('\n');
}
