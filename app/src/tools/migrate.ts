/** Old saved measurements → the current shape, tool by tool. In memory
 *  only: nothing is rewritten until the page is next saved. */
import type { Measurement } from '../measure/measureStore';
import { TOOLS } from './registry';

export function migrateMeasurements(items: Measurement[]): Measurement[] {
  return items.map((m) => TOOLS.reduce((acc, t) => (t.migrateMeasurement ? t.migrateMeasurement(acc) : acc), m));
}
