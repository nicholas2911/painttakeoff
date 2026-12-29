/**
 * The HVAC price book: duct by the pound, flex, insulation, hangers, crew
 * rates and markup, kept for all jobs (pt:v1:hvac-pricebook). Equipment,
 * diffusers and pipe are priced on the job. Money is CAD.
 *
 * Every number is a starting value to change, not a fact. Duct speeds,
 * scrap and the round-duct gauges start from published figures (see
 * TOOLBOX-PLAN.md); prices, wages and the rectangular gauges are guesses.
 */
import { loadBook, saveBook } from '../shared/rates';

export interface HvacPriceBook {
  labourRate: number;
  /** Markup on cost: price = cost × (1 + markup). */
  markup: number;
  /** Labour is this much slower than a normal job. */
  slow: { difficult: number; hard: number };

  duct: {
    /** Bought ready-made, $ per lb. */
    rect: number;
    round: number;
    /** Made in our own shop: flat steel, $ per lb, and lb per worker-hour. */
    sheet: number;
    makeLbHr: number;
    /** Seams, laps and offcuts, as a share of the duct's weight. */
    scrap: number;
    /** Hung and joined on site, lb per worker-hour. */
    rectLbHr: number;
    roundLbHr: number;
    /** Sealer, screws and tape, $ per sq ft of duct. */
    sealer: number;
    /** Counted fittings: each is as much metal and work as this many ft of
     *  its own straight duct. */
    elbowFt: number;
    branchFt: number;
    changeFt: number;
  };
  /** The largest duct made of each gauge, inches: its wider side, or how
   *  wide a round one is across. Wider than the last is 18 gauge. */
  gauge: {
    rect: { g26: number; g24: number; g22: number; g20: number };
    round: { g30: number; g26: number; g24: number; g22: number; g20: number };
  };

  /** $ per ft for each inch across, waste, and hours to run one. */
  flex: { perIn: number; waste: number; hours: number };

  insulation: {
    wrap: number;
    wrapSfHr: number;
    liner: number;
    linerSfHr: number;
    /** Lined duct is made this much bigger on every side, inches. */
    linerIn: number;
    waste: number;
    pipe: number;
    pipeFtHr: number;
  };

  /** $ each, and one every so many ft. */
  hangers: { duct: number; ductFt: number; flex: number; flexFt: number; pipe: number; pipeFt: number };
  pipeWaste: number;
  /** Testing and balancing, $ per diffuser or grille. */
  balance: number;
}

export const HVAC_DEFAULTS: HvacPriceBook = {
  labourRate: 95,
  markup: 0.25,
  slow: { difficult: 1.25, hard: 1.5 },

  duct: { rect: 4.5, round: 5, sheet: 1.7, makeLbHr: 27, scrap: 0.15, rectLbHr: 20, roundLbHr: 15, sealer: 0.08, elbowFt: 5, branchFt: 3, changeFt: 3 },
  gauge: {
    rect: { g26: 12, g24: 30, g22: 54, g20: 84 },
    round: { g30: 0, g26: 19, g24: 29, g22: 39, g20: 49 },
  },

  flex: { perIn: 0.45, waste: 0.12, hours: 0.5 },
  insulation: { wrap: 1.1, wrapSfHr: 30, liner: 1.6, linerSfHr: 35, linerIn: 1, waste: 0.1, pipe: 1.5, pipeFtHr: 50 },
  hangers: { duct: 8, ductFt: 8, flex: 2, flexFt: 5, pipe: 2.5, pipeFt: 6 },
  pipeWaste: 0.1,
  balance: 75,
};

export const HVAC_BOOK_KEY = 'pt:v1:hvac-pricebook';
export const loadHvacPriceBook = (): HvacPriceBook => loadBook(HVAC_BOOK_KEY, HVAC_DEFAULTS);
export const saveHvacPriceBook = (book: HvacPriceBook): void => saveBook(HVAC_BOOK_KEY, book);
