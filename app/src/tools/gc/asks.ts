/** What the General Contractor's bid asks the user for. */
import type { RateGroup } from '../shared/rates';
import { RATE_NAMES, type RateKey } from './priceBook';

export const GROUPS: readonly RateGroup[] = [
  ['Markup', [
    ['profit', 'Profit (%)', 'pct'],
    ['overhead', 'Overhead (%)', 'pct'],
    ['contingency', 'Contingency, for surprises (%)', 'pct'],
  ]],
  ['Site costs and own work ($)', (Object.keys(RATE_NAMES) as RateKey[]).map((k) => [`rates.${k}`, RATE_NAMES[k]] as const)],
];
