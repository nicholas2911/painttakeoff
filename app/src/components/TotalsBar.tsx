import type { UnitSystem } from '../measure/units';

/** What the running totals show: net walls, ceilings, trim and each-items. */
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
  page: TotalsBarNumbers;
  job: TotalsBarNumbers;
  /** The quote's grand total (with add-ons), or null to leave $ off. */
  price: number | null;
  units: UnitSystem;
  pageLabel: string;
  onOpenQuote(): void;
}

const SQFT_PER_M2 = 10.7639;
const FT_PER_M = 3.28084;

const whole = (x: number) => Math.round(x).toLocaleString('en-CA');

function parts(t: TotalsBarNumbers, units: UnitSystem): string[] {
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
  const page = parts(props.page, props.units);
  const job = parts(props.job, props.units);
  if (job.length === 0) {
    return <span className="totals-bar totals-empty">Nothing measured yet — totals show up here as you go.</span>;
  }
  return (
    <span className="totals-bar" aria-label="Running totals">
      <span className="tb-part">
        <strong>{props.pageLabel}:</strong> {page.length ? page.join(' · ') : 'nothing yet'}
      </span>
      <span className="tb-sep" aria-hidden>
        |
      </span>
      <span className="tb-part">
        <strong>Job:</strong> {job.join(' · ')}
      </span>
      {props.price !== null && (
        <button className="tb-price" title="Open the quote" onClick={props.onOpenQuote}>
          ≈ ${whole(props.price)}
        </button>
      )}
    </span>
  );
}
