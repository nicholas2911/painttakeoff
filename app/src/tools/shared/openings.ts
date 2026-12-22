/** The size of a door or window from its area: its shape is the usual one
 *  for its type (a door 3 × 7, a window 3 × 5, a slider 6 ft wide). */
import type { OpeningMeasurement } from '../../measure/measureStore';

const SF_PER_M2 = 1 / 0.09290304; // exact

export function openingSizeFt(o: Pick<OpeningMeasurement, 'openType' | 'sfM2'>): { w: number; h: number } {
  const sf = o.sfM2 * SF_PER_M2;
  if (sf <= 0) return { w: 0, h: 0 };
  const wide = o.openType === 'window' ? 3 / 5 : o.openType === 'door' ? 3 / 7 : 6 / (40 / 6);
  const w = Math.sqrt(sf * wide);
  return { w, h: sf / w };
}
