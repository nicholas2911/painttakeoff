/**
 * A trade's price book: a tree of numbers with starting values, saved for
 * every job on this computer. Shared by the tools whose rates window is a
 * list of paths (Exterior, Electrical…).
 */
export type RateTree = { [k: string]: number | RateTree };

/** A rate in the book: its path ("steep.to9") and label. 'pct' shows a
 *  share as a percent, 'by' must be over 0 (the estimate divides by it). */
export type RateRow = readonly [path: string, label: string, kind?: 'pct' | 'by'];
export type RateGroup = readonly [title: string, rows: readonly RateRow[]];

/** Saved rates over the starting ones, however deep, so a rate added in a
 *  later version gets its starting value. */
function over<T>(base: T, saved: unknown): T {
  if (typeof base === 'number') return (typeof saved === 'number' && Number.isFinite(saved) ? saved : base) as T;
  const s = (saved && typeof saved === 'object' ? saved : {}) as Record<string, unknown>;
  return Object.fromEntries(Object.entries(base as object).map(([k, v]) => [k, over(v, s[k])])) as T;
}

export function loadBook<B extends object>(key: string, defaults: B): B {
  try {
    return over(defaults, JSON.parse(localStorage.getItem(key) ?? 'null'));
  } catch {
    return structuredClone(defaults);
  }
}

export function saveBook(key: string, book: object): void {
  try {
    localStorage.setItem(key, JSON.stringify(book));
  } catch {
    /* non-fatal */
  }
}

export function rateAt(book: object, path: string): number {
  return path.split('.').reduce<number | RateTree>((t, k) => (t as RateTree)[k], book as RateTree) as number;
}

export function withRate<B extends object>(book: B, path: string, v: number): B {
  const next = structuredClone(book);
  const keys = path.split('.');
  const last = keys.pop()!;
  (keys.reduce<number | RateTree>((t, k) => (t as RateTree)[k], next as unknown as RateTree) as RateTree)[last] = v;
  return next;
}
