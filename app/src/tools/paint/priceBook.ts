/**
 * Price Book — the quoting rates, all user-editable, persisted to
 * localStorage (pt:v1:pricebook). Defaults are the Ontario research values
 * from ESTIMATING-SPEC.md. Money is CAD; production/coverage are per SF.
 */

export interface PriceBook {
  /** Loaded labour rate, $/hr. */
  labourRate: number;
  /** Production rates, SF/hr. */
  production: {
    cutRoll: number;
    rollOnly: number;
    spray: number;
    textured: number;
  };
  /** Which production method walls use. */
  wallMethod: 'cutRoll' | 'rollOnly' | 'spray' | 'textured';
  /** Second+ coats take this fraction of first-coat time. */
  secondCoatFactor: number;
  /** Prep share of application hours. */
  prepShare: number;
  /** Coverage, SF/gal. */
  coverage: { smooth: number; textured: number; primer: number };
  coverageChoice: 'smooth' | 'textured' | 'primer';
  /** Paint price per gallon by grade, CAD. */
  paintPrice: { contractor: number; mid: number; premium: number };
  paintGrade: 'contractor' | 'mid' | 'premium';
  coats: number;
  wasteRolled: number;
  wasteSprayed: number;
  /** Optional adders. */
  heavyPrep: boolean;
  heavyPrepAdder: number; // $/SF
  highCeiling: boolean;
  highCeilingAdder: number; // +labour fraction
  /** Trim $ per LF. */
  trimRate: number;
  /** Price the doors and windows marked on the plan as each-items. Off by
   *  default so older quotes don't change; switch on per quote. */
  doorsFrames: boolean;
  /** $ per door slab, both sides (labour + material). */
  doorRate: number;
  /** $ per door frame. */
  frameRate: number;
  /** $ per window casing / frame. */
  windowRate: number;
  /** MARKUP on cost: price = cost × (1 + margin). (Named "margin" for saved
   *  data; the UI shows it as markup alongside the true profit margin.) */
  margin: number;
  /** Walls only: 'detailed' builds up from labour+material (above); 'simple'
   *  charges a single all-in $/SF rate instead. Ceilings/trim/heavy prep are
   *  unaffected either way. */
  wallPricingMode: 'detailed' | 'simple';
  /** All-in $/SF of net wall area (labour + materials + everything), used
   *  when wallPricingMode === 'simple'. */
  simpleWallRate: number;
  /** Sundries — tape, plastic, caulk, filler, sandpaper, roller sleeves —
   *  as a share of the paint cost. 0 = not added. */
  sundriesPct: number;
  /** Overhead — truck, insurance, office — as a share of the job's cost,
   *  added before the markup. 0 = not added. */
  overheadPct: number;
  /** Outside work, all-in cost before markup (like trim): siding and decks
   *  per SF, fascia and soffit per LF. */
  sidingRate: number;
  fasciaRate: number;
  soffitRate: number;
  deckRate: number;
}

export const ONTARIO_DEFAULTS: PriceBook = {
  labourRate: 55,
  production: { cutRoll: 200, rollOnly: 350, spray: 900, textured: 110 },
  wallMethod: 'cutRoll',
  secondCoatFactor: 0.7,
  prepShare: 0.3,
  coverage: { smooth: 375, textured: 275, primer: 325 },
  coverageChoice: 'smooth',
  paintPrice: { contractor: 32, mid: 60, premium: 100 },
  paintGrade: 'contractor',
  coats: 2,
  wasteRolled: 0.1,
  wasteSprayed: 0.2,
  heavyPrep: false,
  heavyPrepAdder: 1.5,
  highCeiling: false,
  highCeilingAdder: 0.3,
  trimRate: 2.5,
  doorsFrames: false,
  doorRate: 80,
  frameRate: 35,
  windowRate: 30,
  margin: 0.3,
  wallPricingMode: 'detailed',
  simpleWallRate: 4,
  sundriesPct: 0,
  overheadPct: 0,
  sidingRate: 1.6,
  fasciaRate: 2.25,
  soffitRate: 3,
  deckRate: 1.5,
};

export const PAINT_BOOK_KEY = 'pt:v1:pricebook';

export function loadPriceBook(): PriceBook {
  try {
    const raw = localStorage.getItem(PAINT_BOOK_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PriceBook>;
      return {
        ...ONTARIO_DEFAULTS,
        ...parsed,
        production: { ...ONTARIO_DEFAULTS.production, ...parsed.production },
        coverage: { ...ONTARIO_DEFAULTS.coverage, ...parsed.coverage },
        paintPrice: { ...ONTARIO_DEFAULTS.paintPrice, ...parsed.paintPrice },
      };
    }
  } catch {
    /* fall through to defaults */
  }
  return structuredClone(ONTARIO_DEFAULTS);
}

export function savePriceBook(book: PriceBook): void {
  try {
    localStorage.setItem(PAINT_BOOK_KEY, JSON.stringify(book));
  } catch {
    /* non-fatal */
  }
}

/** Profit margin (share of the price) from a markup on cost: 30% markup →
 *  23.1% margin. */
export function marginFromMarkup(markup: number): number {
  return markup > -1 ? markup / (1 + markup) : 0;
}

/** Markup on cost that gives a profit margin: 30% margin → 42.9% markup.
 *  Margins at or above 100% are impossible; capped at 95%. */
export function markupFromMargin(margin: number): number {
  const m = Math.min(Math.max(margin, 0), 0.95);
  return m / (1 - m);
}
