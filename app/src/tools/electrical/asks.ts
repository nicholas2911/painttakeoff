/** What Electrical asks the user for: the rest of its rates are plain facts
 *  (lengths, waste) that come filled in. */
import type { ItemKit } from '../shared/mine';
import { newBreaker, newDevice, newWire, starterJob, type ElectricalJob } from './job';

export const STANDARD = ['boxSlackFt', 'panelSlackFt', 'cableWaste', 'pipeWaste', 'pipeStockFt'];

export const KIT: ItemKit<ElectricalJob> = {
  tool: 'electrical',
  starter: starterJob,
  specs: [
    { list: 'devices', title: 'Devices on this job', blank: () => newDevice([]), fields: [['price', 'Price each ($)'], ['hours', 'Hours to install one']] },
    {
      list: 'wires', title: 'Wire', blank: () => newWire([]),
      fields: [['price', 'Price per ft ($)'], ['wirePrice', 'Each wire in the pipe, per ft ($)'], ['ftHr', 'Feet installed in an hour', 'by']],
    },
    { list: 'breakers', title: 'Breakers', blank: newBreaker, fields: [['price', 'Price each ($)']] },
  ],
};
