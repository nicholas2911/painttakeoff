import { newId, type Measurement } from './measureStore';

/**
 * Copy one page's measurements onto another page (typical floors: measure
 * one, copy it to the floors that repeat). Every copy gets a new id, and
 * openings keep pointing at their own room's copy.
 *
 * The geometry stays where it was on the sheet. When the target page is at
 * a different scale, the real sizes follow that scale (a line twice as long
 * in metres at 1:100 as at 1:50). Opening sizes are real-world sizes and
 * stay as they are.
 */
export function copyMeasurements(
  items: Measurement[],
  srcPointsPerMeter: number | null,
  dstPointsPerMeter: number | null,
  now = Date.now(),
): Measurement[] {
  const r =
    srcPointsPerMeter && dstPointsPerMeter && srcPointsPerMeter > 0 && dstPointsPerMeter > 0
      ? srcPointsPerMeter / dstPointsPerMeter
      : 1;
  const ids = new Map<string, string>();
  for (const m of items) ids.set(m.id, newId());
  return items.map((m): Measurement => {
    const id = ids.get(m.id)!;
    switch (m.kind) {
      case 'length':
        return { ...m, id, points: m.points.map((p) => ({ ...p })), totalMeters: m.totalMeters * r, createdAt: now };
      case 'ceiling':
        return {
          ...m,
          id,
          points: m.points.map((p) => ({ ...p })),
          areaM2: m.areaM2 * r * r,
          perimeterM: m.perimeterM * r,
          createdAt: now,
        };
      case 'area': {
        const perimeterM = m.perimeterM * r;
        return {
          ...m,
          id,
          floorAreaM2: m.floorAreaM2 * r * r,
          perimeterM,
          wallAreaM2: perimeterM * m.wallHeightM,
          cutouts: m.cutouts.map((c) => ({ ...c, areaM2: c.areaM2 * r * r })),
          maskRect: m.maskRect ? { ...m.maskRect } : undefined,
          createdAt: now,
        };
      }
      case 'opening':
        return {
          ...m,
          id,
          point: { ...m.point },
          // A room that wasn't copied along can't be pointed at: the
          // opening then deducts from the whole page.
          assignedTo: m.assignedTo ? (ids.get(m.assignedTo) ?? null) : null,
          createdAt: now,
        };
      case 'count':
        return { ...m, id, points: m.points.map((p) => ({ ...p })), createdAt: now };
    }
  });
}
