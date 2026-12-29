/**
 * Which prices are the user's own. The books and jobs start with numbers of
 * ours; those are only suggestions, and nothing counts until the user has
 * typed it or accepted it. This file keeps the list of what they have, by
 * path, and works out which of the rest a job's price depends on.
 *
 * A rate in the price book is "steep.to9"; a price on one of the job's own
 * things is "devices/el-r/price" (list / id / field).
 */
import { heldPrices } from './held';
import { rateAt, withRate, type RateGroup } from './rates';

/** One number to ask for. */
export interface Ask {
  path: string;
  label: string;
  /** Heading it sits under. */
  group: string;
  kind?: 'pct' | 'by';
  /** Things with several numbers (a device: price and hours) share a line. */
  row?: string;
}

/** Materials a supplier sells, out of everything asked for: not hours,
 *  speeds, shares, or what the user charges for their own work. */
export const isBought = (a: Ask): boolean =>
  !a.kind &&
  /\$/.test(a.group + a.label) &&
  !/\/hr|hour|labour|permit|inspection|small parts|charge|everything included|own work|rent|disposal|dump|deliver|engineer|test|pump|truck|crane|saw cut|adder|winter|small.load|m³ short|up to \(|each inch|balanc|sealer|nails|roofing screws|staples|forms, ties/i.test(`${a.group} ${a.label}`);

/** "14/2 NMD90, per ft" → what it is and what the price is per. */
export function boughtName(a: Ask): { name: string; unit: string } {
  const label = a.label.replace(/\s*\(\$\)/, '').replace(/\(\$(?:\/|\s*per )([^)]+)\)/, 'per $1');
  // "Siding ($ per length)" says it for the whole group; a roll is a roll.
  const all = / roll$/i.test(label) ? undefined : /\(\$ per ([^)]+)\)/.exec(a.group)?.[1];
  const unit = /\bper ([^,]+?)\s*$/.exec(label)?.[1] ?? all ?? 'each';
  const words = label.replace(/,?\s*\bper [^,]+$/, '').replace(/,?\s*\beach$/i, '').trim();
  const name = a.row ? (/^price\b/i.test(words) || !words ? a.row : `${a.row}: ${words.charAt(0).toLowerCase()}${words.slice(1)}`) : words;
  return { name, unit: unit === 'sq ft of floor' ? 'sq ft' : unit };
}

/** What to ask about each thing in one of the job's lists. */
export interface ItemSpec {
  list: string;
  title: string;
  fields: readonly (readonly [field: string, label: string | ((x: Record<string, unknown>) => string), kind?: 'pct' | 'by', when?: (x: Record<string, unknown>) => boolean])[];
  /** A new, untouched one: what it starts with is ours too. */
  blank(): object;
}

type Row = { id: string; name?: string; code?: string } & Record<string, unknown>;
const rowsOf = (job: object, list: string): Row[] => ((job as Record<string, unknown>)[list] as Row[] | undefined) ?? [];

export function bookAsks(groups: readonly RateGroup[], standard: readonly string[] = []): Ask[] {
  return groups.flatMap(([group, rows]) =>
    rows.filter(([path]) => !standard.includes(path)).map(([path, label, kind]): Ask => ({ path, label: label.trim(), group, kind })),
  );
}

export function itemAsks(job: object, specs: readonly ItemSpec[]): Ask[] {
  return specs.flatMap((s) =>
    rowsOf(job, s.list).flatMap((r) =>
      s.fields.filter(([, , , when]) => !when || when(r)).map(([field, label, kind]): Ask => ({
        path: `${s.list}/${r.id}/${field}`,
        label: typeof label === 'string' ? label : label(r),
        group: s.title,
        kind,
        row: r.name || r.code || 'No name yet',
      })),
    ),
  );
}

export const isItemPath = (path: string): boolean => path.includes('/');

export function itemAt(job: object, path: string): number | undefined {
  const [list, id, field] = path.split('/');
  const v = rowsOf(job, list).find((r) => r.id === id)?.[field];
  return typeof v === 'number' ? v : undefined;
}

/** Another field of the thing a price is on (a wire's kind). */
export const fieldAt = (job: object, path: string, field: string): unknown => rowsOf(job, path.split('/')[0]).find((r) => r.id === path.split('/')[1])?.[field];

export function withItemAt<J extends object>(job: J, path: string, v: number): J {
  const [list, id, field] = path.split('/');
  return { ...job, [list]: rowsOf(job, list).map((r) => (r.id === id ? { ...r, [field]: v } : r)) };
}

/** The same data with one thing's number changed wherever the thing appears
 *  (a takeoff's rows carry the job's own objects). */
export function swapItem<T>(x: T, path: string, v: number): T {
  const [, id, field] = path.split('/');
  const walk = (o: unknown): unknown => {
    if (Array.isArray(o)) {
      let changed = false;
      const next = o.map((e) => {
        const n = walk(e);
        if (n !== e) changed = true;
        return n;
      });
      return changed ? next : o;
    }
    if (!o || typeof o !== 'object' || Object.getPrototypeOf(o) !== Object.prototype) return o;
    let next: Record<string, unknown> | null = null;
    const rec = o as Record<string, unknown>;
    for (const [k, e] of Object.entries(rec)) {
      const n = walk(e);
      if (n !== e) (next ??= { ...rec })[k] = n;
    }
    if (rec.id === id && typeof rec[field] === 'number') (next ??= { ...rec })[field] = v;
    return next ?? o;
  };
  return walk(x) as T;
}

/**
 * The asks the result depends on and the user hasn't answered. `run` works
 * the result out from a book, with `swap` applied to the job and takeoff.
 */
export function stillNeeded<B extends object>(o: {
  asks: readonly Ask[];
  has(path: string): boolean;
  book: B;
  /** The job's lists, for item asks. */
  job?: object;
  /** Item ids the job uses at all (skips the rest). */
  uses?(id: string): boolean;
  run(book: B, swap: <T>(x: T) => T): unknown;
}): Ask[] {
  const open = o.asks.filter((a) => !o.has(a.path) && (!isItemPath(a.path) || !o.uses || o.uses(a.path.split('/')[1])));
  if (!open.length) return [];
  /** The result with some of the open numbers changed; `by` says to what. */
  const text = (changed: readonly Ask[], by: (v: number, i: number) => number) => {
    let book = o.book;
    const items: [path: string, v: number][] = [];
    changed.forEach((a, i) => {
      if (isItemPath(a.path)) items.push([a.path, by(itemAt(o.job ?? {}, a.path) ?? 0, i)]);
      else book = withRate(book, a.path, by(rateAt(o.book, a.path), i));
    });
    return JSON.stringify(o.run(book, (x) => items.reduce((y, [path, v]) => swapItem(y, path, v), x)));
  };
  const base = text([], (v) => v);
  // Both ways, so a cap can't hide it, and each by its own amount, so two
  // changes can't cancel out. Nothing moves: the job uses none of them.
  const moves = (group: readonly Ask[]) =>
    text(group, (v, i) => (v > 0 ? v * (2 + i * 0.013) : 1 + i * 0.013)) !== base ||
    text(group, (v, i) => (v > 0 ? v / (2 + i * 0.017) : 1 + i * 0.017)) !== base;
  const find = (group: readonly Ask[]): Ask[] => {
    if (!moves(group)) return [];
    if (group.length === 1) return [...group];
    const half = Math.ceil(group.length / 2);
    return [...find(group.slice(0, half)), ...find(group.slice(half))];
  };
  return find(open);
}

// ---------- saving ----------

const read = <T,>(key: string): T | null => {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null') as T | null;
  } catch {
    return null;
  }
};
const write = (key: string, v: unknown) => {
  try {
    localStorage.setItem(key, JSON.stringify(v));
  } catch {
    /* storage full: the status bar says so */
  }
};
const listOf = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);

const mineKey = (tool: string) => `pt:v1:mine:${tool}`;
/** Per-project rows: which of the job's own prices are the user's. */
export const mineItemsPrefix = (tool: string) => `pt:v1:mineitems:${tool}:`;
/** What the user pays for the things every new job starts with. */
const usualKey = (tool: string) => `pt:v1:usualitems:${tool}`;

export const saveMine = (tool: string, mine: ReadonlySet<string>): void => write(mineKey(tool), [...mine]);

/** Examples we have since changed: in an old book they are ours, not a
 *  number the user typed. */
const OLD_EXAMPLES: Record<string, Record<string, number>> = {
  walls: { hangWallPerHr: 4, hangCeilingPerHr: 3, 'finishSFHr.1': 300, 'finishSFHr.2': 200, 'finishSFHr.3': 150, 'finishSFHr.4': 100, 'finishSFHr.5': 60 },
  concrete: { 'formSfHr.wall': 6.5 },
};

/** The book with today's example wherever the user has no number of their
 *  own, so better examples reach people who already have the app. */
export function freshExamples<B extends object>(book: B, mine: ReadonlySet<string>, defaults: B, paths: readonly string[]): B {
  return paths.reduce((b, p) => (mine.has(p) || rateAt(b, p) === rateAt(defaults, p) ? b : withRate(b, p, rateAt(defaults, p))), book);
}

/** The user's own rates. A book from before this list existed: the numbers
 *  that aren't ours any more are theirs, the rest get asked about. */
export function loadMine(tool: string, bookKey: string, book: object, defaults: object, paths: readonly string[]): Set<string> {
  const saved = read<unknown>(mineKey(tool));
  if (Array.isArray(saved)) return new Set(listOf(saved));
  const mine = new Set(paths.filter((p) => rateAt(book, p) !== rateAt(defaults, p) && rateAt(book, p) !== OLD_EXAMPLES[tool]?.[p]));
  try {
    if (localStorage.getItem(bookKey) !== null) saveMine(tool, mine);
  } catch {
    /* non-fatal */
  }
  return mine;
}

export interface ItemKit<J extends object> {
  tool: string;
  specs: readonly ItemSpec[];
  starter(): J;
}

/** A job as it opens: which prices are the user's, with what they usually
 *  pay put in where this job has none of its own. */
export function openItems<J extends object>(kit: ItemKit<J>, projectId: string | null, job: J, saved: boolean): { job: J; mine: Set<string> } {
  const row = projectId ? read<unknown>(mineItemsPrefix(kit.tool) + projectId) : null;
  const mine = new Set(Array.isArray(row) ? listOf(row) : saved ? changedItems(kit, job) : []);
  let out = job;
  // A bid that has gone out keeps what they paid then.
  const usual = (projectId && heldPrices(kit.tool, projectId)?.usual) || read<Record<string, number>>(usualKey(kit.tool)) || {};
  for (const [path, v] of Object.entries(usual)) {
    if (mine.has(path) || typeof v !== 'number' || itemAt(out, path) === undefined) continue;
    if (itemAt(out, path) !== v) out = withItemAt(out, path, v);
    mine.add(path);
  }
  return { job: out, mine };
}

/** A job saved before the list existed: prices that differ from what the
 *  thing started with. */
function changedItems<J extends object>(kit: ItemKit<J>, job: J): string[] {
  const starter = kit.starter();
  return itemAsks(job, kit.specs)
    .map((a) => a.path)
    .filter((path) => {
      const [list, , field] = path.split('/');
      const v = itemAt(job, path);
      const ours = itemAt(starter, path) ?? (kit.specs.find((s) => s.list === list)!.blank() as Record<string, unknown>)[field];
      return v !== undefined && v !== ours;
    });
}

export const saveMineItems = (tool: string, projectId: string, mine: ReadonlySet<string>): void => write(mineItemsPrefix(tool) + projectId, [...mine]);

export const usualItems = (tool: string): Record<string, number> => read<Record<string, number>>(usualKey(tool)) ?? {};
export const mineItemsOf = (tool: string, projectId: string): string[] => listOf(read<unknown>(mineItemsPrefix(tool) + projectId));

/** Next job's price for something every job starts with. */
export function rememberItem<J extends object>(kit: ItemKit<J>, path: string, v: number): void {
  if (itemAt(kit.starter(), path) === undefined) return;
  write(usualKey(kit.tool), { ...(read<Record<string, number>>(usualKey(kit.tool)) ?? {}), [path]: v });
}
export function forgetItem(tool: string, path: string): void {
  const all = { ...(read<Record<string, number>>(usualKey(tool)) ?? {}) };
  delete all[path];
  write(usualKey(tool), all);
}

// The first-time window (hourly rate and markup) comes up once per trade.
const ASKED = 'pt:v1:asked-basics';
export const wasAsked = (tool: string): boolean => listOf(read(ASKED)).includes(tool);
export const setAsked = (tool: string): void => write(ASKED, [...new Set([...listOf(read(ASKED)), tool])]);
