/**
 * The General Contractor's usual numbers, saved on this computer for every
 * job: markup and what their own crew and site costs run. All starting
 * values to replace (CAD, rough); each bid can change any of them.
 */

/** Our own lines a new bid starts with; each has a usual rate. */
export type RateKey =
  | 'supervision'
  | 'toilet'
  | 'bin'
  | 'permit'
  | 'protection'
  | 'clean'
  | 'demowall'
  | 'strip'
  | 'cabinets'
  | 'door'
  | 'window';

export type ProfitAs = 'markup' | 'margin';

export interface GcPriceBook {
  /** On cost, for surprises. */
  contingency: number;
  /** On cost + contingency. */
  overhead: number;
  /** Markup: on cost + contingency + overhead. Margin: share of the price. */
  profit: number;
  profitAs: ProfitAs;
  rates: Record<RateKey, number>;
}

export const RATE_NAMES: Record<RateKey, string> = {
  supervision: 'Site supervision, per week',
  toilet: 'Portable toilet, per week',
  bin: 'Garbage bin, each',
  permit: 'Building permit',
  protection: 'Floor and dust protection, per sq ft of floor',
  clean: 'Final clean, per sq ft of floor',
  demowall: 'Remove walls, per sq ft of wall',
  strip: 'Strip floors and ceilings, per sq ft',
  cabinets: 'Install cabinets, per ft',
  door: 'Install doors, each',
  window: 'Install windows, each',
};

export const GC_DEFAULTS: GcPriceBook = {
  contingency: 0.05,
  overhead: 0.1,
  profit: 0.1,
  profitAs: 'markup',
  rates: {
    supervision: 1500,
    toilet: 60,
    bin: 600,
    permit: 500,
    protection: 0.35,
    clean: 0.5,
    demowall: 4,
    strip: 3,
    cabinets: 80,
    door: 250,
    window: 400,
  },
};

/** A margin of 100% has no price: keep it below that. */
export const MAX_MARGIN = 0.9;

export const GC_BOOK_KEY = 'pt:v1:gc-pricebook';

export function loadGcPriceBook(): GcPriceBook {
  const d = GC_DEFAULTS;
  try {
    const raw = localStorage.getItem(GC_BOOK_KEY);
    if (raw) {
      const p = JSON.parse(raw) as Partial<GcPriceBook>;
      return { ...structuredClone(d), ...p, rates: { ...d.rates, ...p.rates } };
    }
  } catch {
    /* fall through to defaults */
  }
  return structuredClone(d);
}

export function saveGcPriceBook(book: GcPriceBook): void {
  try {
    localStorage.setItem(GC_BOOK_KEY, JSON.stringify(book));
  } catch {
    /* non-fatal */
  }
}
