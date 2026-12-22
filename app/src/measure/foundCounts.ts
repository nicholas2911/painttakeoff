/** Counts found on other sheets from one count (`foundFrom`). */
import type { CountMeasurement, Measurement } from './measureStore';

const same = (a: CountMeasurement, b: CountMeasurement) =>
  a.label === b.label && a.countAs === b.countAs && JSON.stringify(a.tools ?? {}) === JSON.stringify(b.tools ?? {});

/**
 * When a count's name or tags change, the counts found from it on other
 * sheets change with it, as long as they still matched it: one that was
 * changed by hand keeps what it was given. Returns only the pages to save.
 */
export function followCount(
  byPage: Record<number, Measurement[]>,
  page: number,
  before: CountMeasurement,
  after: CountMeasurement,
): [page: number, items: Measurement[]][] {
  if (same(before, after)) return [];
  const follows = (m: Measurement) => m.kind === 'count' && m.foundFrom === before.id && same(m, before);
  return Object.entries(byPage)
    .filter(([n, items]) => Number(n) !== page && items.some(follows))
    .map(([n, items]) => [
      Number(n),
      items.map((m) => (follows(m) ? { ...after, id: m.id, points: (m as CountMeasurement).points, foundFrom: before.id, createdAt: m.createdAt } : m)),
    ]);
}
