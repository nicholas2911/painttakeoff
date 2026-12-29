// Bundled twice, against the released app and this one (see same-price.mjs).
import * as walls from '@app/tools/walls/estimate';
import { WALLS_DEFAULTS } from '@app/tools/walls/priceBook';
import { starterTypes } from '@app/tools/walls/wallTypes';
import * as electrical from '@app/tools/electrical/estimate';
import { ELECTRICAL_DEFAULTS } from '@app/tools/electrical/priceBook';
import * as elJob from '@app/tools/electrical/job';
import * as plumbing from '@app/tools/plumbing/estimate';
import { PLUMBING_DEFAULTS } from '@app/tools/plumbing/priceBook';
import * as plJob from '@app/tools/plumbing/job';
import * as hvac from '@app/tools/hvac/estimate';
import { HVAC_DEFAULTS } from '@app/tools/hvac/priceBook';
import * as hvJob from '@app/tools/hvac/job';
import * as concrete from '@app/tools/concrete/estimate';
import { CONCRETE_DEFAULTS } from '@app/tools/concrete/priceBook';
import * as coJob from '@app/tools/concrete/job';
import * as exterior from '@app/tools/exterior/estimate';
import { EXTERIOR_DEFAULTS } from '@app/tools/exterior/priceBook';
import * as exJob from '@app/tools/exterior/job';
import * as flooring from '@app/tools/flooring/estimate';
import { FLOORING_DEFAULTS } from '@app/tools/flooring/priceBook';
import { starterCodes } from '@app/tools/flooring/floorCodes';
import { addTotals, computeQuote, NO_TOTALS, pageTotals } from '@app/tools/paint/quote';
import { ONTARIO_DEFAULTS } from '@app/tools/paint/priceBook';
import { priceBid, quantities } from '@app/tools/gc/price';
import { GC_DEFAULTS } from '@app/tools/gc/priceBook';
import { starterBid } from '@app/tools/gc/bid';

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const H = 2.6;
/** What every new job and book starts with. */
export const starters = () => ({
  walls: starterTypes(), flooring: starterCodes(), electrical: elJob.starterJob(), plumbing: plJob.starterJob(), hvac: hvJob.starterJob(), concrete: coJob.starterJob(), exterior: exJob.starterJob(),
  books: { walls: WALLS_DEFAULTS, flooring: FLOORING_DEFAULTS, electrical: ELECTRICAL_DEFAULTS, plumbing: PLUMBING_DEFAULTS, hvac: HVAC_DEFAULTS, concrete: CONCRETE_DEFAULTS, exterior: EXTERIOR_DEFAULTS },
});
const filled = (base: Any, saved: Any): Any =>
  base === null || typeof base !== 'object' || Array.isArray(base) ? saved ?? base : Object.fromEntries(Object.entries(base).map(([k, v]) => [k, filled(v, saved?.[k])]));

/** Every trade's price for a job as it was saved. */
export function prices(saved: Any, pages: Any): Record<string, number> {
  const s = starters();
  const book = (t: keyof typeof s.books): Any => filled(s.books[t], saved.books[t]);
  const wb = book('walls');
  // New since: the user is asked, and "no longer" is what it was before.
  if (wb.high) wb.high = { ...wb.high, extra: 0, topExtra: 0 };
  const job = (m: Any, x: Any) => (m.parseJob ? m.parseJob(JSON.stringify(x)) : x);
  const [el, pl, hv, co, ex] = [job(elJob, saved.electrical), job(plJob, saved.plumbing), job(hvJob, saved.hvac), job(coJob, saved.concrete), job(exJob, saved.exterior)];
  return {
    Paint: computeQuote(pages.reduce((a: Any, x: Any) => addTotals(a, pageTotals(x.items, x.defaultHeightM, x.deduct)), NO_TOTALS), ONTARIO_DEFAULTS).totalPrice,
    Walls: walls.estimate(walls.takeoff(pages, saved.walls, wb), wb).price,
    Flooring: flooring.estimate(flooring.takeoff(pages, saved.flooring, book('flooring')), book('flooring')).price,
    Exterior: exterior.estimate(exterior.takeoff(pages, ex, book('exterior')), ex, book('exterior')).price,
    Electrical: electrical.estimate(electrical.takeoff(pages, el, book('electrical'), H), el, book('electrical')).price,
    Plumbing: plumbing.estimate(plumbing.takeoff(pages, pl, H), pl, book('plumbing')).price,
    Concrete: concrete.estimate(concrete.takeoff(pages, co, book('concrete')), co, book('concrete')).price,
    HVAC: hvac.estimate(hvac.takeoff(pages, hv, book('hvac')), hv, book('hvac')).price,
    'General Contractor': priceBid({ ...starterBid([]), weeks: 6 }, quantities(pages), [], GC_DEFAULTS).price,
  };
}
