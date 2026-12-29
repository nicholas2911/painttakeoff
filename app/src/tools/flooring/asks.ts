/** What Flooring asks the user for: the rest of its rates are plain facts
 *  (lengths, waste) that come filled in. */
import type { ItemKit } from '../shared/mine';
import type { RateGroup } from '../shared/rates';
import { BASE_NAMES, isRolled, newFloorCode, starterCodes, type FloorCode, type FloorKind } from './floorCodes';

export interface FloorJob {
  codes: FloorCode[];
}

export const KIT: ItemKit<FloorJob> = {
  tool: 'flooring',
  starter: () => ({ codes: starterCodes() }),
  specs: [
    {
      list: 'codes', title: 'Floor finishes on this job', blank: () => newFloorCode([], 'floor'),
      fields: [['price', (c) => (isRolled(c.kind as FloorKind) ? 'Price per sq yd ($)' : 'Price per sq ft ($)')]],
    },
  ],
};

/** The rates to ask for, worded like the rates window. */
export const GROUPS: readonly RateGroup[] = [
  ['Labour and markup', [
    ['labourRate', 'Labour rate ($/hr)'],
    ['markup', 'Markup on cost (%)', 'pct'],
  ]],
  ['Materials ($)', [
    ['mortarBagPrice', 'Thinset, 50 lb bag'],
    ['groutBagPrice', 'Grout, 25 lb bag'],
    ['backerSheetPrice', 'Backer board sheet'],
    ['membranePerSF', 'Membrane, per sq ft'],
    ['foamRollPrice', 'Foam underlay roll'],
    ['padPerSY', 'Carpet pad, per sq yd'],
    ['tackStripPrice', 'Tack strip piece'],
    ['seamTapePerFt', 'Seam tape, per ft'],
    ['sheetAdhesivePerSY', 'Sheet vinyl adhesive, per sq yd'],
    ['patchBagPrice', 'Patch and leveller bag'],
    ['base.cove.perFt', `${BASE_NAMES.cove}, per ft`],
    ['base.wood.perFt', `${BASE_NAMES.wood}, per ft`],
    ['base.tile.perFt', `${BASE_NAMES.tile}, per ft`],
    ['transitionPrice', 'Transition strip, each'],
  ]],
  ['What one worker does in an hour', [
    ['plankSFHr', 'Boxed flooring (sq ft)', 'by'],
    ['tileFloorSFHr', 'Floor tile (sq ft)', 'by'],
    ['tileWallSFHr', 'Wall tile (sq ft)', 'by'],
    ['carpetSYHr', 'Carpet and pad (sq yd)', 'by'],
    ['sheetSYHr', 'Sheet vinyl (sq yd)', 'by'],
    ['backerSFHr', 'Backer board (sq ft)', 'by'],
    ['membraneSFHr', 'Membrane (sq ft)', 'by'],
    ['prepSFHr', 'Patch and level (sq ft)', 'by'],
    ['baseFtHr.cove', `${BASE_NAMES.cove} (ft)`, 'by'],
    ['baseFtHr.wood', `${BASE_NAMES.wood} (ft)`, 'by'],
    ['baseFtHr.tile', `${BASE_NAMES.tile} (ft)`, 'by'],
    ['transitionsPerHr', 'Transitions (each)', 'by'],
  ]],
  ['Stairs', [
    ['stairs.nosePerFt', 'Stair edge, per ft ($)'],
    ['stairs.softPerHr', 'Steps in carpet or sheet vinyl, in an hour', 'by'],
    ['stairs.hardPerHr', 'Steps in plank or tile, in an hour', 'by'],
  ]],
];
