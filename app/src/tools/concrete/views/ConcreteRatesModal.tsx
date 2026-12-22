import RatesModal from '../../shared/RatesModal';
import type { RateGroup } from '../../shared/rates';
import { CONCRETE_DEFAULTS, type ConcretePriceBook } from '../priceBook';

const GROUPS: readonly RateGroup[] = [
  ['Labour and markup', [
    ['labourRate', 'Concrete crew ($/hr per worker)'],
    ['masonRate', 'Masons and helpers ($/hr per worker)'],
    ['markup', 'Markup on cost (%)', 'pct'],
    ['slow.difficult', 'Difficult job: labour × ', 'by'],
    ['slow.hard', 'Very difficult job: labour × ', 'by'],
  ]],
  ['Waste', [
    ['waste.footing', 'Footing concrete (%)', 'pct'],
    ['waste.pad', 'Pad and pier concrete (%)', 'pct'],
    ['waste.wall', 'Wall concrete (%)', 'pct'],
    ['waste.slab', 'Slab concrete (%)', 'pct'],
    ['waste.steel', 'Rebar (%)', 'pct'],
    ['waste.sheet', 'Mesh, vapour barrier, foam (%)', 'pct'],
    ['waste.units', 'Block and brick (%)', 'pct'],
  ]],
  ['Concrete delivery', [
    ['small.under', 'Small-load charge under (m³)'],
    ['small.per', 'For each m³ short ($)'],
    ['small.max', 'Up to ($)'],
    ['winterPerM3', 'Winter handling ($/m³)'],
    ['pumpVisit', 'Concrete pump ($ per visit)'],
  ]],
  ['Forms', [
    ['form', 'Forms, ties and oil ($/sq ft)'],
    ['formSfHr.footing', 'Footings and slab edges (sq ft per hour)', 'by'],
    ['formSfHr.wall', 'Walls (sq ft per hour)', 'by'],
    ['formSfHr.pad', 'Pads and columns (sq ft per hour)', 'by'],
    ['tube', 'Form tube ($/ft for each inch across)'],
    ['tubeFtHr', 'Set tubes (ft per hour)', 'by'],
  ]],
  ['Placing and finishing', [
    ['placeM3Hr.footing', 'Footings (m³ per hour)', 'by'],
    ['placeM3Hr.wall', 'Walls (m³ per hour)', 'by'],
    ['placeM3Hr.slab', 'Slabs (m³ per hour)', 'by'],
    ['placeM3Hr.pad', 'Pads and piers (m³ per hour)', 'by'],
    ['finishSfHr.trowel', 'Trowel finish (sq ft per hour)', 'by'],
    ['finishSfHr.broom', 'Broom finish (sq ft per hour)', 'by'],
    ['finishSfHr.float', 'Float only (sq ft per hour)', 'by'],
    ['cure', 'Curing compound ($/sq ft)'],
    ['joint', 'Saw cutting ($/ft)'],
    ['jointFtHr', 'Saw cutting (ft per hour)', 'by'],
  ]],
  ['Rebar and mesh', [
    ['steelKg', 'Rebar ($/kg)'],
    ['steelKgHr', 'Place and tie (kg per hour)', 'by'],
    ['lapDia', 'Overlap (bar diameters)'],
    ['dowelFt', 'Footing dowels (ft each)'],
    ['mesh', 'Wire mesh ($/sq ft)'],
    ['meshSfHr', 'Lay mesh (sq ft per hour)', 'by'],
  ]],
  ['Under slabs', [
    ['gravelM3', 'Gravel ($/m³)'],
    ['gravelM3Hr', 'Spread and pack (m³ per hour)', 'by'],
    ['vapour', 'Vapour barrier ($/sq ft)'],
    ['vapourSfHr', 'Lay it (sq ft per hour)', 'by'],
    ['foam', 'Foam ($/sq ft)'],
    ['foamSfHr', 'Lay foam (sq ft per hour)', 'by'],
  ]],
  ['Foundation walls', [
    ['damp', 'Dampproofing ($/sq ft)'],
    ['dampSfHr', 'Dampproof (sq ft per hour)', 'by'],
    ['anchor', 'Anchor bolt ($)'],
    ['anchorHr', 'Anchor bolts (per hour)', 'by'],
  ]],
  ['Masonry', [
    ['mortarBag', 'Mortar, 30 kg bag ($)'],
    ['groutM3', 'Core fill ($/m³)'],
    ['groutM3Hr', 'Fill cores (m³ per hour)', 'by'],
    ['wire', 'Joint wire ($/ft)'],
    ['tie', 'Wall tie ($)'],
    ['lintelFt', 'Steel lintel ($/ft)'],
    ['lintelHr', 'Set lintels (per hour)', 'by'],
    ['flashing', 'Brick flashing and weep holes ($/ft)'],
    ['flashingFtHr', 'Flashing (ft per hour)', 'by'],
  ]],
];

export const RATE_PATHS: readonly string[] = GROUPS.flatMap(([, rows]) => rows.map(([path]) => path));

/** The Concrete & Masonry rates. */
export default function ConcreteRatesModal(props: { book: ConcretePriceBook; onChange(b: ConcretePriceBook): void; onClose(): void }) {
  return (
    <RatesModal
      {...props}
      title="Concrete & Masonry rates"
      className="cm-rates"
      groups={GROUPS}
      defaults={CONCRETE_DEFAULTS}
      starterNote={
        <>
          These are <strong>starting values</strong>, not facts: delivery charges from one 2026 Toronto-area price list,
          crew times based on a public handbook, and rough guesses for the rest. Change them to your own before you send an
          estimate. Concrete mixes and block are priced in This job.
        </>
      }
    />
  );
}
