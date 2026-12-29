import { timesOf, timesText } from '../../areas';
import { computeGroups, type QuotePageInput } from './quote';
import { CHOICE_NAME, exteriorKindOf } from './exterior';
import type { PriceBook } from './priceBook';
import { paintCodeOf, type PaintCode } from './paintCodes';

/**
 * The crew work order: what to paint, where, in which colour, and how much
 * paint to bring. Quantities only, never prices. Built from the same
 * per-room breakdown as the quote, so its numbers match the quote's.
 */
export interface WorkOrderRow {
  name: string;
  /** "Room", "Walls", "Ceiling", "Trim" or "Other". */
  kind: string;
  /** "PT-1", or '' with no paint code. */
  code: string;
  wallsSF: number;
  ceilingSF: number;
  trimLF: number;
  doors: number;
  windows: number;
  hours: number;
}

export interface WorkOrderSheet {
  pageNum: number;
  part?: string;
  label: string;
  rows: WorkOrderRow[];
}

export interface WorkOrder {
  sheets: WorkOrderSheet[];
  total: Omit<WorkOrderRow, 'name' | 'kind' | 'code'>;
}

const NAMED = /^(Walls|Room|Ceiling|Trim|Siding|Fascia|Soffit|Deck|Other)$/;
const SQFT_PER_M2 = 10.7639;
const FT_PER_M = 3.28084;

export function workOrder(
  pages: QuotePageInput[],
  pb: PriceBook,
  labelOfPage: (pageNum: number) => string,
  codes: PaintCode[],
): WorkOrder {
  const known = new Map(codes.map((c) => [c.id, c.code]));
  const total = { wallsSF: 0, ceilingSF: 0, trimLF: 0, doors: 0, windows: 0, hours: 0 };
  const sheets: WorkOrderSheet[] = [];
  // A floor or unit that repeats is listed once, with how many there are.
  for (const [pg, n] of timesOf(pages)) {
    const byId = new Map(pg.items.map((m) => [m.id, m]));
    const rows: WorkOrderRow[] = [];
    // The crew's hours come from the production rates, even when the client's
    // price is one Simple rate.
    for (const g of computeGroups([pg], { ...pb, wallPricingMode: 'detailed' }, 'room', labelOfPage, codes)) {
      const m = byId.get(g.id);
      const outside = m ? exteriorKindOf(m) : null;
      const kind = outside
        ? CHOICE_NAME[outside]
        : !m
        ? 'Other'
        : m.kind === 'area'
          ? 'Room'
          : m.kind === 'ceiling'
            ? 'Ceiling'
            : m.kind === 'length'
              ? (m.purpose ?? 'wall') === 'trim'
                ? 'Trim'
                : 'Walls'
              : 'Other';
      const codeId = m ? paintCodeOf(m) : undefined;
      const code = codeId ? (known.get(codeId) ?? '') : '';
      const row: WorkOrderRow = {
        name: m ? m.label : g.title,
        kind: NAMED.test(kind) ? kind : 'Other',
        code,
        // Outside: siding and decks in the SF column, fascia and soffit in LF.
        wallsSF: g.walls.qty + (g.exterior.sidingM2 + g.exterior.deckM2) * SQFT_PER_M2,
        ceilingSF: g.ceilings.qty,
        trimLF: g.trim.qty + (g.exterior.fasciaM + g.exterior.soffitM) * FT_PER_M,
        doors: g.items.doors,
        windows: g.items.windows,
        hours: g.walls.hours + g.ceilings.hours + g.trim.hours,
      };
      // Rows with nothing in them are noise for a crew. Leftover deductions
      // (openings not tied to a room) stay, so the totals match the quote.
      if (Math.abs(row.wallsSF) + row.ceilingSF + row.trimLF + row.doors + row.windows < 0.5) continue;
      rows.push(row);
      total.wallsSF += row.wallsSF * n;
      total.ceilingSF += row.ceilingSF * n;
      total.trimLF += row.trimLF * n;
      total.doors += row.doors * n;
      total.windows += row.windows * n;
      total.hours += row.hours * n;
    }
    if (rows.length) sheets.push({ pageNum: pg.pageNum, part: pg.part, label: `${labelOfPage(pg.pageNum)}${pg.part ? ` · ${pg.part}` : ''}${timesText(n)}`, rows });
  }
  return { sheets, total };
}

// ---------- notes for the crew (per project) ----------
const NOTES_PREFIX = 'pt:v1:workorder-notes:';

export function loadWorkOrderNotes(projectId: string): string {
  try {
    return localStorage.getItem(NOTES_PREFIX + projectId) ?? '';
  } catch {
    return '';
  }
}

export function saveWorkOrderNotes(projectId: string, notes: string): void {
  try {
    localStorage.setItem(NOTES_PREFIX + projectId, notes);
  } catch {
    /* non-fatal */
  }
}
