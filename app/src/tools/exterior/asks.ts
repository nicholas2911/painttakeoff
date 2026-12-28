/** What Exterior asks the user for: the rest of its rates are plain facts
 *  (lengths, waste) that come filled in. */
import type { ItemKit } from '../shared/mine';
import { newProduct, starterJob, type ExteriorJob } from './job';

export const STANDARD = [
  'roofWaste.simple', 'roofWaste.cutUp', 'membraneWaste', 'trimWaste', 'stockFt', 'wrapRollSF', 'soffitWaste', 'gutterWaste',
  'gutterFtPerSpout', 'hangerEvery', 'storeyFt', 'elbowsPerSpout', 'starterBundleFt', 'capBundleFt', 'iceRollSF', 'underlayRollSF', 'ridgeVentFt',
];

export const KIT: ItemKit<ExteriorJob> = {
  tool: 'exterior',
  starter: starterJob,
  specs: [
    {
      list: 'products', title: 'Siding and roofing on this job', blank: () => newProduct([], 'siding'),
      fields: [['price', (p) => (p.use === 'roof' ? 'Price per square, 100 sq ft ($)' : 'Price per sq ft ($)')]],
    },
  ],
};
