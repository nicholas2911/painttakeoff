/**
 * The Electrical price book: boxes, small parts, slack, waste, crew rates
 * and markup, kept for all jobs (pt:v1:electrical-pricebook). Devices,
 * wire and breakers are priced on the job. Money is CAD.
 *
 * Every number is a starting value to change, not a fact: rough Ontario
 * prices for late 2026 and plain rules of thumb. The labour hours are not
 * taken from any published labour-unit manual.
 */
import { loadBook, saveBook } from '../shared/rates';

export interface ElectricalPriceBook {
  labourRate: number;
  /** Markup on cost: price = cost × (1 + markup). */
  markup: number;
  /** Labour is this much slower than a normal job. */
  slow: { difficult: number; hard: number };

  /** $ each. */
  boxes: { device: number; double: number; ceiling: number; ring: number };
  /** Connectors, wire nuts, ground pigtail and screws, $ per device. */
  smallParts: number;

  /** Left in the box for each cable that enters it, ft. */
  boxSlackFt: number;
  /** Left inside a panel or rack at each run's end, ft. */
  panelSlackFt: number;
  cableWaste: number;
  pipeWaste: number;
  /** Staples and straps, $ per ft of cable. */
  cableFixPerFt: number;
  /** Pipe comes in lengths this long, ft. */
  pipeStockFt: number;
  /** Couplings, connectors and straps, as a share of the pipe's cost. */
  pipeFittings: number;

  /** Production, per worker-hour. */
  pullFtHr: number;
  breakersHr: number;
}

export const ELECTRICAL_DEFAULTS: ElectricalPriceBook = {
  labourRate: 85,
  markup: 0.25,
  slow: { difficult: 1.25, hard: 1.5 },

  boxes: { device: 3.5, double: 7, ceiling: 4.5, ring: 2 },
  smallParts: 1.5,

  boxSlackFt: 1,
  panelSlackFt: 5,
  cableWaste: 0.1,
  pipeWaste: 0.05,
  cableFixPerFt: 0.05,
  pipeStockFt: 10,
  pipeFittings: 0.35,

  pullFtHr: 300,
  breakersHr: 4,
};

export const ELECTRICAL_BOOK_KEY = 'pt:v1:electrical-pricebook';
export const loadElectricalPriceBook = (): ElectricalPriceBook => loadBook(ELECTRICAL_BOOK_KEY, ELECTRICAL_DEFAULTS);
export const saveElectricalPriceBook = (book: ElectricalPriceBook): void => saveBook(ELECTRICAL_BOOK_KEY, book);
