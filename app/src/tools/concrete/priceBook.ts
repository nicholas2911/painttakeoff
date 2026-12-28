/**
 * The Concrete & Masonry price book: labour, forms, steel, slab layers and
 * masonry extras, kept for all jobs (pt:v1:concrete-pricebook). Concrete
 * mixes and block are priced on the job. Money is CAD.
 *
 * Every number is a starting value to change, not a fact. Where they start
 * from:
 *  - Small loads and winter handling: a Greater Toronto ready-mix price
 *    list for 2026.
 *  - Forming, placing, finishing and tying: the U.S. Navy's Planner's and
 *    Estimator's Handbook (NAVFAC P-405, 1996, tables 4-39 to 4-46), which
 *    is public. Forms are taken as reused, so quicker than its first use.
 *  - Lintel, tie, foam, form and steel prices: rough guesses.
 */
import { loadBook, saveBook } from '../shared/rates';

export interface ConcretePriceBook {
  labourRate: number;
  /** Bricklayers and their helpers, averaged. */
  masonRate: number;
  /** Markup on cost: price = cost × (1 + markup). */
  markup: number;
  /** Labour is this much slower than a normal job. */
  slow: { difficult: number; hard: number };

  waste: { footing: number; wall: number; slab: number; pad: number; steel: number; sheet: number; units: number };
  /** Ordering less than `under` m³ costs this much for each m³ short, up
   *  to `max`, for each pour. */
  small: { under: number; per: number; max: number };
  winterPerM3: number;
  pumpVisit: number;

  /** Lumber, panels, ties and oil, $ per sq ft of form touching concrete. */
  form: number;
  formSfHr: { footing: number; wall: number; pad: number };
  /** Form tubes, $ per ft for each inch across; ft per worker-hour. */
  tube: number;
  tubeFtHr: number;

  /** m³ per worker-hour. */
  placeM3Hr: { footing: number; wall: number; slab: number; pad: number };

  /** Rebar, $ per kg cut and delivered; kg per worker-hour. */
  steelKg: number;
  steelKgHr: number;
  /** How far bars overlap, in bar diameters. */
  lapDia: number;
  /** Dowels from a footing up into its wall, ft each. */
  dowelFt: number;

  mesh: number;
  meshSfHr: number;
  gravelM3: number;
  gravelM3Hr: number;
  vapour: number;
  vapourSfHr: number;
  foam: number;
  foamSfHr: number;
  /** Curing compound, $ per sq ft. */
  cure: number;
  finishSfHr: { trowel: number; broom: number; float: number };
  /** Saw cuts, $ and ft per worker-hour. */
  joint: number;
  jointFtHr: number;

  damp: number;
  dampSfHr: number;
  anchor: number;
  anchorHr: number;

  /** One bag of premixed mortar (30 kg). */
  mortarBag: number;
  /** Core fill, $ per m³; m³ per worker-hour. */
  groutM3: number;
  groutM3Hr: number;
  /** Wire in the joints, $ per ft; laid with the block. */
  wire: number;
  tie: number;
  lintelFt: number;
  lintelHr: number;
  /** Flashing and weep holes at the bottom of brick, $ per ft. */
  flashing: number;
  flashingFtHr: number;
}

export const CONCRETE_DEFAULTS: ConcretePriceBook = {
  labourRate: 70,
  masonRate: 75,
  markup: 0.25,
  slow: { difficult: 1.25, hard: 1.5 },

  waste: { footing: 0.1, wall: 0.05, slab: 0.08, pad: 0.1, steel: 0.1, sheet: 0.1, units: 0.05 },
  small: { under: 7, per: 50, max: 250 },
  winterPerM3: 22,
  pumpVisit: 900,

  form: 1.5,
  formSfHr: { footing: 6, wall: 6.5, pad: 4.5 },
  tube: 0.8,
  tubeFtHr: 8,

  // 1.0, 1.68, 1.5 and 1.0 worker-hours a cubic yard.
  placeM3Hr: { footing: 0.76, wall: 0.46, slab: 0.51, pad: 0.76 },

  steelKg: 2.2,
  steelKgHr: 60,
  lapDia: 40,
  dowelFt: 3,

  mesh: 0.45,
  meshSfHr: 125,
  gravelM3: 55,
  gravelM3Hr: 1.5,
  vapour: 0.12,
  vapourSfHr: 200,
  foam: 1.9,
  foamSfHr: 100,
  cure: 0.08,
  finishSfHr: { trowel: 60, broom: 40, float: 40 },
  joint: 0.3,
  jointFtHr: 20,

  damp: 0.6,
  dampSfHr: 100,
  anchor: 3,
  anchorHr: 12,

  mortarBag: 13,
  groutM3: 310,
  groutM3Hr: 0.1,
  wire: 0.45,
  tie: 0.6,
  lintelFt: 14,
  lintelHr: 2,
  flashing: 2,
  flashingFtHr: 40,
};

export const CONCRETE_BOOK_KEY = 'pt:v1:concrete-pricebook';
export const loadConcretePriceBook = (): ConcretePriceBook => loadBook(CONCRETE_BOOK_KEY, CONCRETE_DEFAULTS);
export const saveConcretePriceBook = (book: ConcretePriceBook): void => saveBook(CONCRETE_BOOK_KEY, book);
