import type { PagePoint } from './types';
import type { Measurement } from './measure/measureStore';
import type { ToolPage } from './tools/types';

/**
 * How a building repeats: sheets belong to floors, a floor can stand for
 * many ("Floors 3 to 20 are the same"), and a unit laid out once on a floor
 * can be there many times ("Unit A × 8"). Everything measured counts that
 * many times, in every trade; and the price splits by floor and by unit.
 */
export interface Place {
  id: string;
  name: string;
  /** Floors: how many are the same. Units: how many on each floor. */
  times: number;
  /** Size in sq ft, typed, for a price per sq ft. */
  sf?: number;
}
export interface UnitBox {
  id: string;
  page: number;
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface Unit extends Place {
  /** Boxes drawn around it on the plan: what's measured inside is in it. */
  boxes: UnitBox[];
}
export interface Areas {
  floors: Place[];
  /** Sheet → floor id. A sheet not here is a floor of its own. */
  sheets: Record<number, string>;
  units: Unit[];
  /** Where each room is (its shape is a picture, read once). */
  spots: Record<string, PagePoint>;
  /** Clients' documents show the price by floor and unit. */
  onPaper?: boolean;
}

export const NO_AREAS: Areas = { floors: [], sheets: {}, units: [], spots: {} };
/** Kept to numbers a real building has, so a slip can't stop the app. */
export const MOST_FLOORS = 150;
export const MOST_UNITS = 200;
const PREFIX = 'pt:v1:areas:';

const whole = (x: unknown, most: number) => (typeof x === 'number' && Number.isFinite(x) ? Math.min(most, Math.max(0, Math.round(x))) : 1);

export function readAreas(raw: string | null): Areas {
  try {
    const a = JSON.parse(raw ?? 'null') as Partial<Areas> | null;
    if (!a || typeof a !== 'object') return NO_AREAS;
    const place = (p: Place, most: number): Place => ({
      id: String(p.id), name: String(p.name ?? ''), times: whole(p.times, most),
      ...(typeof p.sf === 'number' && p.sf > 0 ? { sf: p.sf } : {}),
    });
    return {
      floors: (Array.isArray(a.floors) ? a.floors : []).map((f) => place(f, MOST_FLOORS)),
      sheets: a.sheets && typeof a.sheets === 'object' ? a.sheets : {},
      units: (Array.isArray(a.units) ? a.units : []).map((u) => ({ ...place(u, MOST_UNITS), boxes: Array.isArray(u.boxes) ? u.boxes : [] })),
      spots: a.spots && typeof a.spots === 'object' ? a.spots : {},
      ...(a.onPaper === true ? { onPaper: true } : {}),
    };
  } catch {
    return NO_AREAS;
  }
}
export const loadAreas = (projectId: string): Areas => readAreas(localStorage.getItem(PREFIX + projectId));
export function saveAreas(projectId: string, a: Areas): boolean {
  try {
    localStorage.setItem(PREFIX + projectId, JSON.stringify(a));
    return true;
  } catch {
    return false;
  }
}

export const ownFloor = (page: number) => `sheet-${page}`;

/** The floor a sheet is on. */
export function floorOf(a: Areas, page: number, labelOf: (n: number) => string): Place {
  const id = a.sheets[page];
  // The same floor as a sheet nothing was said about: that sheet's own.
  const lead = /^sheet-(\d+)$/.exec(id ?? '');
  if (lead && !a.floors.some((f) => f.id === id)) return { id, name: labelOf(Number(lead[1])), times: 1 };
  return (id !== undefined && a.floors.find((f) => f.id === id)) || a.floors.find((f) => f.id === ownFloor(page)) || { id: ownFloor(page), name: labelOf(page), times: 1 };
}

const inBox = (p: PagePoint, b: UnitBox) => p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h;

/** The smallest unit box a place on the sheet is in. */
export function unitAt(a: Areas, page: number, p: PagePoint): string | null {
  let best: { id: string; size: number } | null = null;
  for (const u of a.units)
    for (const b of u.boxes)
      if (b.page === page && inBox(p, b) && (!best || b.w * b.h < best.size)) best = { id: u.id, size: b.w * b.h };
  return best?.id ?? null;
}

/** The point halfway along a run. */
function middle(points: readonly PagePoint[]): PagePoint {
  const legs = points.slice(1).map((q, i) => Math.hypot(q.x - points[i].x, q.y - points[i].y));
  let left = legs.reduce((s, x) => s + x, 0) / 2;
  for (let i = 0; i < legs.length; i++) {
    if (left <= legs[i] && legs[i] > 0) {
      const t = left / legs[i];
      return { x: points[i].x + (points[i + 1].x - points[i].x) * t, y: points[i].y + (points[i + 1].y - points[i].y) * t };
    }
    left -= legs[i];
  }
  return points[0] ?? { x: NaN, y: NaN };
}
const centre = (points: readonly PagePoint[]): PagePoint => {
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  return { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 };
};

/** The unit a measurement is in: chosen by hand, else by where it is. A
 *  count is asked symbol by symbol (see split). */
export function unitOf(a: Areas, page: number, m: Measurement, items: readonly Measurement[]): string | null {
  if (m.unit === 'none') return null;
  if (m.unit && a.units.some((u) => u.id === m.unit)) return m.unit;
  if (m.kind === 'opening') {
    // A door goes where its wall goes.
    const on = m.assignedTo ? items.find((x) => x.id === m.assignedTo) : undefined;
    return on ? unitOf(a, page, on, items) : unitAt(a, page, m.point);
  }
  if (m.kind === 'length') return unitAt(a, page, middle(m.points));
  if (m.kind === 'ceiling') return unitAt(a, page, centre(m.points));
  if (m.kind === 'area') return a.spots[m.id] ? unitAt(a, page, a.spots[m.id]) : null;
  return null;
}

/** Part of a sheet that counts the same number of times. */
export interface Part {
  page: ToolPage;
  floor: Place;
  unit: Unit | null;
  times: number;
}

/** What to call a unit on lists. Two called the same still have to be told
 *  apart: rows are added up by it. */
function unitName(a: Areas, u: Unit): string {
  const name = (x: Unit) => x.name.trim() || 'Unit';
  const same = a.units.filter((x) => name(x) === name(u));
  return same.length > 1 && same[0] !== u ? `${name(u)} (${same.indexOf(u) + 1})` : name(u);
}

export function partsOf(pages: readonly ToolPage[], a: Areas, labelOf: (n: number) => string): Part[] {
  if (!a.floors.length && !a.units.length) return pages.map((page) => ({ page, floor: floorOf(a, page.pageNum, labelOf), unit: null, times: 1 }));
  return pages.flatMap((page) => {
    const floor = floorOf(a, page.pageNum, labelOf);
    const groups = new Map<string | null, Measurement[]>();
    const put = (unit: string | null, m: Measurement) => {
      const had = groups.get(unit);
      if (had) had.push(m);
      else groups.set(unit, [m]);
    };
    for (const m of page.items) {
      if (m.kind !== 'count' || m.unit) {
        put(unitOf(a, page.pageNum, m, page.items), m);
        continue;
      }
      const at = new Map<string | null, PagePoint[]>();
      for (const p of m.points) {
        const u = unitAt(a, page.pageNum, p);
        at.set(u, [...(at.get(u) ?? []), p]);
      }
      if (at.size <= 1) put([...at.keys()][0] ?? null, m);
      else for (const [u, points] of at) put(u, { ...m, points });
    }
    // The floor's own first, then its units in their order.
    const order = [null, ...a.units.map((u) => u.id)];
    return [...groups]
      .sort((x, y) => order.indexOf(x[0]) - order.indexOf(y[0]))
      .map(([id, items]): Part => {
        const unit = a.units.find((u) => u.id === id) ?? null;
        return {
          page: { ...page, ...(groups.size === 1 ? {} : { items }), part: unit ? unitName(a, unit) : undefined },
          floor,
          unit,
          times: floor.times * (unit?.times ?? 1),
        };
      });
  });
}

/** Every part as often as it's there: the same sheet, over and over. The
 *  trades add up sheets, so a floor × 18 is priced as 18 floors. */
export const repeated = (parts: readonly Part[]): ToolPage[] => parts.flatMap((p) => Array.from({ length: p.times }, () => p.page));

/** Those back to one of each, with how many there are, for lists. */
export function timesOf<P extends object>(pages: readonly P[]): [P, number][] {
  const n = new Map<P, number>();
  for (const p of pages) n.set(p, (n.get(p) ?? 0) + 1);
  return [...n];
}
/** The same for rows made from them: one per measurement and part. */
export function rowsOnce<R extends { id: string; pageNum: number; part?: string }>(rows: readonly R[]): { row: R; n: number }[] {
  const by = new Map<string, { row: R; n: number }>();
  for (const row of rows) {
    const key = `${row.id}|${row.pageNum}|${row.part ?? ''}`;
    const had = by.get(key);
    if (had) had.n++;
    else by.set(key, { row, n: 1 });
  }
  return [...by.values()];
}
export const timesText = (n: number) => (n > 1 ? ` × ${n}` : '');

// ---------- the price, floor by floor and unit by unit ----------

export interface PriceRow {
  id: string;
  name: string;
  /** How many of it are in the building. */
  times: number;
  each: number;
  total: number;
  sf?: number;
}
export interface AreaPrices {
  floors: PriceRow[];
  units: PriceRow[];
  /** What's in no unit: halls, lobby, outside. */
  rest: number;
  total: number;
}

const cents = (x: number) => Math.round(x * 100) / 100;

/**
 * Splits the job's price. Each part is priced on its own; what a job costs
 * once however big it is (a permit, a visit) is shared in proportion, so
 * the rows add up to the price to the cent. Null without anything to split.
 */
export function areaPrices(parts: readonly Part[], total: number, priceFor: (pages: ToolPage[]) => number | null): AreaPrices | null {
  const once = priceFor([]) ?? 0;
  const weights = parts.map((p) => (p.times > 0 && p.page.items.length ? Math.max(0, (priceFor(repeated([p])) ?? 0) - once) : 0));
  const sum = weights.reduce((s, w) => s + w, 0);
  if (sum <= 0) return null;
  const shares = weights.map((w) => cents((total * w) / sum));
  // The odd cent goes on the biggest.
  const big = shares.indexOf(Math.max(...shares));
  shares[big] = cents(shares[big] + total - shares.reduce((s, x) => s + x, 0));

  const floors = new Map<string, PriceRow>();
  const units = new Map<string, PriceRow & { on: Set<string> }>();
  let rest = 0;
  parts.forEach((p, i) => {
    if (p.times <= 0 || !p.page.items.length) return;
    const f = floors.get(p.floor.id) ?? { id: p.floor.id, name: p.floor.name, times: p.floor.times, each: 0, total: 0, sf: p.floor.sf };
    f.total = cents(f.total + shares[i]);
    floors.set(f.id, f);
    if (!p.unit) {
      rest = cents(rest + shares[i]);
      return;
    }
    const u = units.get(p.unit.id) ?? { id: p.unit.id, name: p.unit.name, times: 0, each: 0, total: 0, sf: p.unit.sf, on: new Set() };
    // Its power plan and floor plan are the same unit: count each floor once.
    if (!u.on.has(p.floor.id)) u.times += p.times;
    u.on.add(p.floor.id);
    u.total = cents(u.total + shares[i]);
    units.set(u.id, u);
  });
  const done = <R extends PriceRow>(r: R): R => ({ ...r, each: cents(r.total / r.times) });
  return {
    floors: [...floors.values()].map(done),
    units: [...units.values()].map(({ on: _on, ...u }) => done(u)),
    rest,
    total,
  };
}
