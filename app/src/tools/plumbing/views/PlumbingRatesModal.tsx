import RatesModal from '../../shared/RatesModal';
import type { RateGroup } from '../../shared/rates';
import type { PlumbingPriceBook } from '../priceBook';

export const GROUPS: readonly RateGroup[] = [
  ['Labour and markup', [
    ['labourRate', 'Labour rate ($/hr)'],
    ['markup', 'Markup on cost (%)', 'pct'],
    ['slow.difficult', 'Difficult job: labour × ', 'by'],
    ['slow.hard', 'Very difficult job: labour × ', 'by'],
    ['testHours', 'Tests and inspections (hours per job)'],
  ]],
  ['Pipe', [
    ['waste', 'Pipe waste (%)', 'pct'],
    ['hangers.water', 'Water pipe clamp ($)'],
    ['hangers.waterFt', 'One every (ft)', 'by'],
    ['hangers.dwv', 'Drain and vent hanger ($)'],
    ['hangers.dwvFt', 'One every (ft)', 'by'],
    ['hangers.gas', 'Gas pipe hanger ($)'],
    ['hangers.gasFt', 'One every (ft)', 'by'],
  ]],
  ['Insulation and digging', [
    ['insulation', 'Pipe insulation ($/ft)'],
    ['insulationFtHr', 'Insulate (ft per hour)', 'by'],
    ['trenchFtHr', 'Dig and backfill (ft per hour)', 'by'],
    ['beddingPerFt', 'Bedding ($/ft)'],
  ]],
];

export const RATE_PATHS: readonly string[] = GROUPS.flatMap(([, rows]) => rows.map(([path]) => path));

/** The Plumbing rates. */
export default function PlumbingRatesModal(props: { book: PlumbingPriceBook; onChange(b: PlumbingPriceBook): void; onClear(): void; onClose(): void }) {
  return (
    <RatesModal
      {...props}
      title="Plumbing rates"
      className="pl-rates"
      groups={GROUPS}
      note="Fixtures and pipe are priced in This job."
    />
  );
}
