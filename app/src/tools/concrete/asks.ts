/** What Concrete asks the user for: the rest of its rates are plain facts
 *  (lengths, waste) that come filled in. */
import type { ItemKit } from '../shared/mine';
import { newMix, newUnit, starterJob, type ConcreteJob } from './job';

export const STANDARD = [
  'waste.footing', 'waste.pad', 'waste.wall', 'waste.slab', 'waste.steel', 'waste.sheet', 'waste.units', 'small.under', 'lapDia', 'dowelFt',
];

export const KIT: ItemKit<ConcreteJob> = {
  tool: 'concrete',
  starter: starterJob,
  specs: [
    { list: 'mixes', title: 'Concrete', blank: () => newMix([]), fields: [['price', 'Price per m³ ($)']] },
    { list: 'units', title: 'Block and brick', blank: () => newUnit([]), fields: [['price', 'Price each ($)'], ['perHour', 'Laid in an hour, per worker', 'by']] },
  ],
};
