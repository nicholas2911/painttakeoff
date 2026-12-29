/** What HVAC asks the user for: the rest of its rates are plain facts
 *  (lengths, waste) that come filled in. */
import type { ItemKit } from '../shared/mine';
import { FIT_ASKS } from '../shared/fittings';
import { newItem, newPipe, starterJob, type HvacJob } from './job';

export const STANDARD = [
  'duct.scrap', 'gauge.rect.g26', 'gauge.rect.g24', 'gauge.rect.g22', 'gauge.rect.g20',
  'gauge.round.g30', 'gauge.round.g26', 'gauge.round.g24', 'gauge.round.g22', 'gauge.round.g20',
  'flex.waste', 'insulation.linerIn', 'insulation.waste', 'pipeWaste', 'hangers.ductFt', 'hangers.flexFt', 'hangers.pipeFt',
];

export const KIT: ItemKit<HvacJob> = {
  tool: 'hvac',
  starter: starterJob,
  specs: [
    {
      list: 'items', title: 'Equipment and grilles on this job', blank: () => newItem([]),
      fields: [['price', 'Price each ($)'], ['parts', 'Small parts each ($)'], ['hours', 'Hours to install one']],
    },
    {
      list: 'pipes', title: 'Pipe', blank: () => newPipe([]),
      fields: [['price', 'Price per ft ($)'], ['fittings', 'Fittings and joints (% of pipe)', 'pct'], ['ftHr', 'Feet installed in an hour', 'by'], ...FIT_ASKS],
    },
  ],
};
