/**
 * The Plumbing price book: waste, hangers, insulation, digging, crew rates
 * and markup, kept for all jobs (pt:v1:plumbing-pricebook). Fixtures and
 * pipe are priced on the job. Money is CAD.
 *
 * Every number is a starting value to change, not a fact: rough Ontario
 * prices for late 2026 and plain rules of thumb. The labour hours are not
 * taken from any published labour-unit manual.
 */
import { loadBook, saveBook } from '../shared/rates';

export interface PlumbingPriceBook {
  labourRate: number;
  /** Markup on cost: price = cost × (1 + markup). */
  markup: number;
  /** Labour is this much slower than a normal job. */
  slow: { difficult: number; hard: number };

  /** Pipe cut off and left over. */
  waste: number;
  /** Clamps and hangers: $ each, and one every so many ft of pipe. */
  hangers: { water: number; waterFt: number; dwv: number; dwvFt: number; gas: number; gasFt: number };
  /** Pipe insulation, $ per ft, and ft per worker-hour. */
  insulation: number;
  insulationFtHr: number;

  /** Under-slab drains: digging and backfilling by hand, ft per
   *  worker-hour, and bedding, $ per ft. */
  trenchFtHr: number;
  beddingPerFt: number;

  /** Filling, testing and meeting the inspector, hours per job. */
  testHours: number;
}

export const PLUMBING_DEFAULTS: PlumbingPriceBook = {
  labourRate: 90,
  markup: 0.25,
  slow: { difficult: 1.25, hard: 1.5 },

  waste: 0.1,
  hangers: { water: 0.6, waterFt: 2.5, dwv: 3, dwvFt: 4, gas: 2, gasFt: 6 },
  insulation: 1.5,
  insulationFtHr: 50,

  trenchFtHr: 6,
  beddingPerFt: 3.5,

  testHours: 3,
};

export const PLUMBING_BOOK_KEY = 'pt:v1:plumbing-pricebook';
export const loadPlumbingPriceBook = (): PlumbingPriceBook => loadBook(PLUMBING_BOOK_KEY, PLUMBING_DEFAULTS);
export const savePlumbingPriceBook = (book: PlumbingPriceBook): void => saveBook(PLUMBING_BOOK_KEY, book);
