/** Symbol counts that a trade links to its own things. */
import type { CountMeasurement } from '../../measure/measureStore';
import type { ToolId } from '../types';

/** What each such trade has the count linked to. */
const LINKS: Partial<Record<ToolId, (m: CountMeasurement) => string | undefined>> = {
  electrical: (m) => m.tools?.electrical?.device,
  plumbing: (m) => m.tools?.plumbing?.fixture,
  concrete: (m) => m.tools?.concrete?.type,
  hvac: (m) => m.tools?.hvac?.item,
};

/** A count that is another trade's, or doors and windows: nothing for this
 *  trade to ask about. */
export function countedElsewhere(m: CountMeasurement, trade: ToolId): boolean {
  return (
    m.countAs !== 'none' ||
    Object.entries(LINKS).some(([id, link]) => {
      const to = id === trade ? undefined : link(m);
      return !!to && to !== 'none';
    })
  );
}

/** The name a count takes when it's linked: one still called "Count 3", or
 *  after what it was linked to before, follows; your own name stays. */
export function linkedLabel(label: string, was: string | undefined, now: string | undefined): string {
  return now && (/^Count \d+$/.test(label) || label === was) ? now : label;
}
