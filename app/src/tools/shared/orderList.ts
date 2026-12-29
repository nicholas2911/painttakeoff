/** The list a supplier gets: what the job needs, and never a price. */
import { mergeMaterials, type MaterialLine } from './lines';
import { isBrought } from './brought';

export interface OrderItem {
  item: string;
  qty: number;
  unit: string;
  /** What it's remembered by, when its name changes with the amount. */
  key?: string;
}

export interface OrderSheet {
  supplier: string;
  deliverTo: string;
  /** "2027-01-15" */
  neededBy: string;
  notes: string;
  /** Items left off, and amounts changed, by item. */
  off: string[];
  qty: Record<string, number>;
  extra: (OrderItem & { id: string })[];
  /** Empty columns for the supplier to fill in. */
  room: boolean;
}

export const orderPrefix = (tool: string) => `pt:v1:orderlist:${tool}:`;
export const itemKey = (i: OrderItem) => i.key ?? `${i.item}|${i.unit}`;

/** What to buy, from priced materials: the same item at two prices is one
 *  line, and permits and cranes aren't things a supplier sends. */
export function orderFrom(lines: readonly MaterialLine[]): OrderItem[] {
  const all = mergeMaterials(lines.map((l) => ({ ...l, unitCost: 0, cost: 0 })));
  return all.filter(isBrought).map(({ item, qty, unit }) => ({ item, qty, unit }));
}

const str = (x: unknown): string => (typeof x === 'string' ? x : '');
export function readOrder(raw: string | null): OrderSheet {
  let o: Partial<OrderSheet> = {};
  try {
    const p = raw ? JSON.parse(raw) : null;
    if (p && typeof p === 'object') o = p;
  } catch {
    /* start again */
  }
  return {
    supplier: str(o.supplier), deliverTo: str(o.deliverTo), neededBy: str(o.neededBy), notes: str(o.notes),
    off: Array.isArray(o.off) ? o.off.filter((x) => typeof x === 'string') : [],
    qty: o.qty && typeof o.qty === 'object' ? Object.fromEntries(Object.entries(o.qty).filter(([, v]) => Number.isFinite(v))) : {},
    extra: Array.isArray(o.extra) ? o.extra.filter((x) => x && typeof x.id === 'string' && typeof x.item === 'string' && Number.isFinite(x.qty)).map((x) => ({ ...x, unit: str(x.unit) })) : [],
    room: o.room === true,
  };
}

/** The list as it goes out. */
export function ordered(items: readonly OrderItem[], o: OrderSheet): OrderItem[] {
  const off = new Set(o.off);
  return [
    ...items.filter((i) => !off.has(itemKey(i))).map((i) => ({ ...i, qty: o.qty[itemKey(i)] ?? i.qty })),
    ...o.extra.filter((x) => x.item.trim() && x.qty > 0).map(({ item, qty, unit }) => ({ item: item.trim(), qty, unit })),
  ];
}
