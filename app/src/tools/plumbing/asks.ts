/** What Plumbing asks the user for: the rest of its rates are plain facts
 *  (lengths, waste) that come filled in. */
import type { ItemKit } from '../shared/mine';
import { FIT_ASKS } from '../shared/fittings';
import { isDrainPipe, newFixture, newPipe, starterJob, type PlumbingJob } from './job';

export const STANDARD = ['waste', 'hangers.waterFt', 'hangers.dwvFt', 'hangers.gasFt'];

export const KIT: ItemKit<PlumbingJob> = {
  tool: 'plumbing',
  starter: starterJob,
  specs: [
    {
      list: 'fixtures', title: 'Fixtures on this job', blank: () => newFixture([]),
      fields: [['price', 'Price each ($)'], ['parts', 'Small parts each ($)'], ['roughHours', 'Hours to rough one in'], ['finishHours', 'Hours to set and connect one']],
    },
    {
      list: 'pipes', title: 'Pipe', blank: () => newPipe([]),
      fields: [['price', 'Price per ft ($)'], ['fittings', 'Fittings and glue (% of pipe)', 'pct'], ['ftHr', 'Feet installed in an hour', 'by'], ...FIT_ASKS, ['wye', 'Price of one wye ($)', undefined, isDrainPipe]],
    },
  ],
};
