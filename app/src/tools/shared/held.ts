/**
 * The prices a bid went out with. The price books are shared by every job,
 * so a bid marked sent keeps its own copy: tomorrow's prices don't change
 * what the client was told.
 */
export interface Held {
  book: unknown;
  mine: string[];
  /** What the user paid for the things every job starts with. */
  usual?: Record<string, number>;
}

const key = (tool: string, projectId: string) => `pt:v1:held:${tool}:${projectId}`;
const read = (k: string): unknown => {
  try {
    return JSON.parse(localStorage.getItem(k) ?? 'null');
  } catch {
    return null;
  }
};

export function heldPrices(tool: string, projectId: string): Held | null {
  const h = read(key(tool, projectId)) as Held | null;
  return h && typeof h === 'object' && h.book && Array.isArray(h.mine) ? h : null;
}

export function saveHeld(tool: string, projectId: string, h: Held): boolean {
  try {
    localStorage.setItem(key(tool, projectId), JSON.stringify({ usual: heldPrices(tool, projectId)?.usual, ...h }));
    return true;
  } catch {
    return false;
  }
}

/** Keep today's prices with this bid. Ones held already stay as they are.
 *  False when there was no room for them: then none are. */
export function holdPrices(tools: readonly { id: string; bookKey: string }[], projectId: string): boolean {
  const fresh = tools.filter((t) => !heldPrices(t.id, projectId));
  const ok = fresh.every((t) => {
    const mine = read(`pt:v1:mine:${t.id}`);
    const usual = read(`pt:v1:usualitems:${t.id}`) as Held['usual'] | null;
    return saveHeld(t.id, projectId, { book: read(t.bookKey) ?? {}, mine: Array.isArray(mine) ? mine : [], usual: usual ?? {} });
  });
  if (!ok) releasePrices(fresh, projectId);
  return ok;
}

export function releasePrices(tools: readonly { id: string }[], projectId: string): void {
  for (const t of tools) localStorage.removeItem(key(t.id, projectId));
}

/** Saved values over the starting ones, whatever their kind: a book from an
 *  older version gets what was added since. */
export function filled<T>(base: T, saved: unknown): T {
  if (base === null || typeof base !== 'object' || Array.isArray(base)) return (typeof saved === typeof base && saved !== null ? saved : base) as T;
  const s = (saved && typeof saved === 'object' ? saved : {}) as Record<string, unknown>;
  return Object.fromEntries(Object.entries(base).map(([k, v]) => [k, filled(v, s[k])])) as T;
}
