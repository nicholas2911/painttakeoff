/**
 * The Flooring & Tile price book: setting materials, underlays, base,
 * transitions, waste, production rates and markup. Kept for all jobs
 * (pt:v1:flooring-pricebook). The flooring product itself is priced on
 * each finish code, since it changes job to job. Money is CAD.
 *
 * Every number is a starting value to change, not a fact. Mortar yields
 * follow the trades research (a 50 lb bag covers about 95 sq ft with a
 * 3/16 in. V-notch, 45 sq ft with a ½ in. square notch); waste by pattern
 * and the carpet trim allowance are common rules of thumb. Prices and
 * production rates are rough Ontario figures for late 2026 — set your own.
 */
import type { BaseKind, Pattern, TileSize } from './floorCodes';

export interface FlooringPriceBook {
  /** Loaded labour rate, $/hr. */
  labourRate: number;
  /** Markup on cost: price = cost × (1 + markup). */
  markup: number;
  /** Extra boxed flooring and tile to cover cuts, by pattern. */
  waste: Record<Pattern, number>;
  /** Added to each carpet or sheet vinyl strip for trimming, inches. */
  rollTrimIn: number;
  padWaste: number;
  /** Backer board and membrane overlap and cuts. */
  underlayWaste: number;
  baseWaste: number;
  /** Doorways taken off the base, inches wide. */
  doorWidthIn: number;
  sliderWidthIn: number;

  foamRollSF: number;
  foamRollPrice: number;
  backerSheetSF: number;
  backerSheetPrice: number;
  membranePerSF: number;
  padPerSY: number;
  tackStripFt: number;
  tackStripPrice: number;
  seamTapePerFt: number;
  sheetAdhesivePerSY: number;
  /** Thinset: 50 lb bag; sq ft per bag by tile size (trowel). */
  mortarBagPrice: number;
  mortarSFPerBag: Record<TileSize, number>;
  /** Grout: 25 lb bag; sq ft per bag by tile size. */
  groutBagPrice: number;
  groutSFPerBag: Record<TileSize, number>;
  patchBagPrice: number;
  patchSFPerBag: number;
  /** Base: $ per foot and the length it comes in (cove rolls, wood
   *  lengths, tile pieces). */
  base: Record<Exclude<BaseKind, 'none'>, { perFt: number; stockFt: number }>;
  transitionPrice: number;

  /** Production rates (per worker-hour). */
  plankSFHr: number;
  tileFloorSFHr: number;
  tileWallSFHr: number;
  carpetSYHr: number;
  sheetSYHr: number;
  backerSFHr: number;
  membraneSFHr: number;
  prepSFHr: number;
  baseFtHr: Record<Exclude<BaseKind, 'none'>, number>;
  transitionsPerHr: number;
  /** Stairs: the edge on each step ($ per ft), and steps covered an hour. */
  stairs: { nosePerFt: number; softPerHr: number; hardPerHr: number };
}

export const FLOORING_DEFAULTS: FlooringPriceBook = {
  labourRate: 65,
  markup: 0.25,
  waste: { straight: 0.1, diagonal: 0.15, herringbone: 0.2 },
  rollTrimIn: 6,
  padWaste: 0.05,
  underlayWaste: 0.1,
  baseWaste: 0.1,
  doorWidthIn: 36,
  sliderWidthIn: 72,

  foamRollSF: 100,
  foamRollPrice: 45,
  backerSheetSF: 15,
  backerSheetPrice: 16,
  membranePerSF: 1.75,
  padPerSY: 5.5,
  tackStripFt: 4,
  tackStripPrice: 1.2,
  seamTapePerFt: 0.6,
  sheetAdhesivePerSY: 1.25,
  mortarBagPrice: 28,
  mortarSFPerBag: { small: 95, medium: 60, large: 45 },
  groutBagPrice: 30,
  groutSFPerBag: { small: 75, medium: 200, large: 275 },
  patchBagPrice: 25,
  patchSFPerBag: 50,
  base: {
    cove: { perFt: 1.4, stockFt: 120 },
    wood: { perFt: 2.25, stockFt: 16 },
    tile: { perFt: 6, stockFt: 1 },
  },
  transitionPrice: 28,

  plankSFHr: 35,
  tileFloorSFHr: 12,
  tileWallSFHr: 8,
  carpetSYHr: 12,
  sheetSYHr: 10,
  backerSFHr: 40,
  membraneSFHr: 60,
  prepSFHr: 100,
  baseFtHr: { cove: 40, wood: 25, tile: 12 },
  transitionsPerHr: 3,
  stairs: { nosePerFt: 6, softPerHr: 6, hardPerHr: 2.5 },
};

export const FLOORING_BOOK_KEY = 'pt:v1:flooring-pricebook';

export function loadFlooringPriceBook(): FlooringPriceBook {
  const d = FLOORING_DEFAULTS;
  try {
    const raw = localStorage.getItem(FLOORING_BOOK_KEY);
    if (raw) {
      const p = JSON.parse(raw) as Partial<FlooringPriceBook>;
      return {
        ...structuredClone(d),
        ...p,
        waste: { ...d.waste, ...p.waste },
        mortarSFPerBag: { ...d.mortarSFPerBag, ...p.mortarSFPerBag },
        groutSFPerBag: { ...d.groutSFPerBag, ...p.groutSFPerBag },
        base: {
          cove: { ...d.base.cove, ...p.base?.cove },
          wood: { ...d.base.wood, ...p.base?.wood },
          tile: { ...d.base.tile, ...p.base?.tile },
        },
        baseFtHr: { ...d.baseFtHr, ...p.baseFtHr },
        stairs: { ...d.stairs, ...p.stairs },
      };
    }
  } catch {
    /* fall through to defaults */
  }
  return structuredClone(d);
}

export function saveFlooringPriceBook(book: FlooringPriceBook): void {
  try {
    localStorage.setItem(FLOORING_BOOK_KEY, JSON.stringify(book));
  } catch {
    /* non-fatal */
  }
}
