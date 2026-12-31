import type { UnitSystem } from '../measure/units';

/** Paint's running totals: net walls, ceilings, trim and each-items.
 *  (Each tool words its own parts; totalsParts() words these.) */
export interface TotalsBarNumbers {
  wallSF: number;
  ceilingSF: number;
  trimLF: number;
  doors: number;
  windows: number;
  /** Outside work, already worded ("siding 1,240 SF"). */
  outside?: string[];
}

interface Props {
  /** The tab's parts for the page on screen and the job, already worded. */
  page: string[];
  job: string[];
  /** The tool's price for the job; null while it needs the user's prices. */
  price: number | null;
  /** How many it still needs. */
  needs: number;
  pageLabel: string;
  /** Opens the tool's main window (Paint: the quote). */
  onOpenQuote(): void;
  priceTitle?: string;
  /** Rooms whose size doesn't fit what the plan prints. */
  toCheck: number;
  onShowCheck(): void;
}

const SQFT_PER_M2 = 10.7639;
const FT_PER_M = 3.28084;

const whole = (x: number) => Math.round(x).toLocaleString('en-CA');

export function totalsParts(t: TotalsBarNumbers, units: UnitSystem): string[] {
  const area = (sf: number) => (units === 'metric' ? `${whole(sf / SQFT_PER_M2)} m²` : `${whole(sf)} sq ft`);
  const len = (lf: number) => (units === 'metric' ? `${whole(lf / FT_PER_M)} m` : `${whole(lf)} ft`);
  const out: string[] = [];
  if (Math.abs(t.wallSF) >= 0.5) out.push(`walls ${area(t.wallSF)}`);
  if (t.ceilingSF >= 0.5) out.push(`ceilings ${area(t.ceilingSF)}`);
  if (t.trimLF >= 0.5) out.push(`trim ${len(t.trimLF)}`);
  if (t.doors > 0) out.push(`${t.doors} door${t.doors === 1 ? '' : 's'}`);
  if (t.windows > 0) out.push(`${t.windows} window${t.windows === 1 ? '' : 's'}`);
  if (t.outside?.length) out.push(`outside: ${t.outside.join(', ')}`);
  return out;
}

/** Running totals along the bottom of the window while you measure. */
export default function TotalsBar(props: Props) {
  const { page, job } = props;
  if (job.length === 0) {
    return <span className="totals-bar totals-empty" title="Nothing measured yet">Nothing measured yet — totals show up here as you go.</span>;
  }
  return (
    <span className="totals-bar" aria-label="Running totals">
      <span className="tb-part" title={page.join(' · ')}>
        <strong>{props.pageLabel}:</strong> {page.length ? page.join(' · ') : 'nothing yet'}
      </span>
      <span className="tb-sep" aria-hidden>
        |
      </span>
      <span className="tb-part" title={job.join(' · ')}>
        <strong>Job:</strong> {job.join(' · ')}
      </span>
      {props.price !== null ? (
        <button className="tb-price" title={props.priceTitle ?? 'Open the quote'} onClick={props.onOpenQuote}>
          ≈ ${whole(props.price)}
        </button>
      ) : (
        <button className="tb-price tb-needs" title="Put in your own prices to see what this job comes to" onClick={props.onOpenQuote}>
          No price yet · {props.needs} still needed
        </button>
      )}
      {props.toCheck > 0 && (
        <button className="tb-price tb-needs" title="Nobody has checked these Quick Area rooms yet. Click to see them" onClick={props.onShowCheck}>
          ⚠ {props.toCheck} room{props.toCheck === 1 ? '' : 's'} to check
        </button>
      )}
    </span>
  );
}
