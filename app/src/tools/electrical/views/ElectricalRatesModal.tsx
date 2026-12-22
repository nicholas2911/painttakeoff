import RatesModal from '../../shared/RatesModal';
import type { RateGroup } from '../../shared/rates';
import { ELECTRICAL_DEFAULTS, type ElectricalPriceBook } from '../priceBook';

const GROUPS: readonly RateGroup[] = [
  ['Labour and markup', [
    ['labourRate', 'Labour rate ($/hr)'],
    ['markup', 'Markup on cost (%)', 'pct'],
    ['slow.difficult', 'Difficult job: labour × ', 'by'],
    ['slow.hard', 'Very difficult job: labour × ', 'by'],
    ['pullFtHr', 'Pull wire in pipe (ft per hour)', 'by'],
    ['breakersHr', 'Breakers (each per hour)', 'by'],
  ]],
  ['Boxes and parts ($)', [
    ['boxes.device', 'Single box'],
    ['boxes.double', 'Double box'],
    ['boxes.ceiling', 'Ceiling box'],
    ['boxes.ring', 'Low-voltage ring'],
    ['smallParts', 'Small parts, per device'],
    ['cableFixPerFt', 'Staples and straps, per ft of cable'],
    ['pipeFittings', 'Pipe fittings (% of pipe)', 'pct'],
  ]],
  ['Slack and waste', [
    ['boxSlackFt', 'Slack per cable at a device (ft)'],
    ['panelSlackFt', 'Slack at a panel or rack (ft)'],
    ['cableWaste', 'Wire and cable waste (%)', 'pct'],
    ['pipeWaste', 'Pipe waste (%)', 'pct'],
    ['pipeStockFt', 'Pipe length (ft)', 'by'],
  ]],
];

export const RATE_PATHS: readonly string[] = GROUPS.flatMap(([, rows]) => rows.map(([path]) => path));

/** The Electrical rates. */
export default function ElectricalRatesModal(props: { book: ElectricalPriceBook; onChange(b: ElectricalPriceBook): void; onClose(): void }) {
  return (
    <RatesModal
      {...props}
      title="Electrical rates"
      className="el-rates"
      groups={GROUPS}
      defaults={ELECTRICAL_DEFAULTS}
      starterNote={
        <>
          These are <strong>starting values</strong>, not facts: rough Ontario prices and plain rules of thumb. Change
          them to your own costs and crew times before you send an estimate. Devices, wire and breakers are priced in
          This job.
        </>
      }
    />
  );
}
