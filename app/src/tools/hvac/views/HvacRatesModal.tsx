import RatesModal from '../../shared/RatesModal';
import type { RateGroup } from '../../shared/rates';
import type { HvacPriceBook } from '../priceBook';

export const GROUPS: readonly RateGroup[] = [
  ['Labour and markup', [
    ['labourRate', 'Labour rate ($/hr)'],
    ['markup', 'Markup on cost (%)', 'pct'],
    ['slow.difficult', 'Difficult job: labour × ', 'by'],
    ['slow.hard', 'Very difficult job: labour × ', 'by'],
    ['balance', 'Testing and balancing ($ per diffuser)'],
  ]],
  ['Sheet metal duct', [
    ['duct.rect', 'Rectangular, ready-made ($/lb)'],
    ['duct.round', 'Round, ready-made ($/lb)'],
    ['duct.sheet', 'Flat steel, for our own shop ($/lb)'],
    ['duct.scrap', 'Seams and scrap (%)', 'pct'],
    ['duct.makeLbHr', 'Make in the shop (lb per hour)', 'by'],
    ['duct.rectLbHr', 'Hang rectangular (lb per hour)', 'by'],
    ['duct.roundLbHr', 'Hang round (lb per hour)', 'by'],
    ['duct.sealer', 'Sealer, screws, tape ($/sq ft)'],
  ]],
  ['Duct fittings, when you count each one', [
    ['duct.elbowFt', 'An elbow is as much work as (ft of its duct)', 'by'],
    ['duct.branchFt', 'A branch (ft of its duct)', 'by'],
    ['duct.changeFt', 'A size change (ft of its duct)', 'by'],
  ]],
  ['Rectangular duct: widest side for each gauge (in.)', [
    ['gauge.rect.g26', '26 ga, up to'],
    ['gauge.rect.g24', '24 ga, up to'],
    ['gauge.rect.g22', '22 ga, up to'],
    ['gauge.rect.g20', '20 ga, up to (then 18)'],
  ]],
  ['Round duct: widest for each gauge (in.)', [
    ['gauge.round.g30', '30 ga, up to (0 = never)'],
    ['gauge.round.g26', '26 ga, up to'],
    ['gauge.round.g24', '24 ga, up to'],
    ['gauge.round.g22', '22 ga, up to'],
    ['gauge.round.g20', '20 ga, up to (then 18)'],
  ]],
  ['Flex and insulation', [
    ['flex.perIn', 'Flex ($/ft for each inch across)'],
    ['flex.waste', 'Flex waste (%)', 'pct'],
    ['flex.hours', 'Run and connect one flex (hours)'],
    ['insulation.wrap', 'Duct wrap ($/sq ft)'],
    ['insulation.wrapSfHr', 'Wrap duct (sq ft per hour)', 'by'],
    ['insulation.liner', 'Duct liner ($/sq ft)'],
    ['insulation.linerSfHr', 'Line duct (sq ft per hour)', 'by'],
    ['insulation.linerIn', 'Liner thickness (in.)'],
    ['insulation.waste', 'Insulation waste (%)', 'pct'],
  ]],
  ['Pipe and hangers', [
    ['pipeWaste', 'Pipe waste (%)', 'pct'],
    ['insulation.pipe', 'Pipe insulation ($/ft)'],
    ['insulation.pipeFtHr', 'Insulate pipe (ft per hour)', 'by'],
    ['hangers.duct', 'Duct hanger ($)'],
    ['hangers.ductFt', 'One every (ft)', 'by'],
    ['hangers.flex', 'Flex strap ($)'],
    ['hangers.flexFt', 'One every (ft)', 'by'],
    ['hangers.pipe', 'Pipe hanger ($)'],
    ['hangers.pipeFt', 'One every (ft)', 'by'],
  ]],
];

export const RATE_PATHS: readonly string[] = GROUPS.flatMap(([, rows]) => rows.map(([path]) => path));

/** The HVAC rates. */
export default function HvacRatesModal(props: { book: HvacPriceBook; onChange(b: HvacPriceBook): void; onClear(): void; onClose(): void }) {
  return (
    <RatesModal
      {...props}
      title="HVAC rates"
      className="hv-rates"
      groups={GROUPS}
      note="Equipment, diffusers and pipe are priced in This job."
    />
  );
}
