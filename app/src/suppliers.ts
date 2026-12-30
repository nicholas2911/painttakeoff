/**
 * The user's suppliers and what each one charges: typed in, or read from
 * their price file. For a file: which column is which, which of their items
 * is which of the user's prices, and what it would change. The matches are
 * kept by the supplier's item code, so the next file needs no matching.
 * Nothing here changes a price: the user picks whose cost to use.
 */
import type { SheetCell } from './sheetFile';

/** Something the user buys, with a price in one of the trades. */
export interface Buy {
  tool: string;
  toolName: string;
  path: string;
  name: string;
  group: string;
  /** What the price is per: "ft", "sheet", "each". */
  unit: string;
  /** Null until the user has given a price. */
  price: number | null;
}

export interface Columns {
  code: number;
  name: number;
  unit: number;
  price: number;
}

export interface Link {
  tool: string;
  path: string;
  code: string;
  /** How many of our unit are in one of theirs: 150 (ft) in a roll. */
  per: number;
}

/** What one supplier charges for one thing the user buys. */
export interface Cost {
  tool: string;
  path: string;
  /** As they sell it: $98.43 a roll. */
  price: number;
  /** How many of our unit that buys: 492.13 (ft). */
  per: number;
  /** When it was typed or loaded. */
  on: number;
  /** What their file calls it. */
  item?: string;
}

export interface Supplier {
  id: string;
  name: string;
  phone?: string;
  notes?: string;
  costs: Cost[];
  columns: Columns;
  /** The header row they were picked on: the same one again needs no asking. */
  header: string;
  links: Link[];
  file: string;
  on: number;
}

export interface Item {
  code: string;
  name: string;
  unit: string;
  price: number;
}

const KEY = 'pt:v1:suppliers';

export function loadSuppliers(): Supplier[] {
  try {
    const all = JSON.parse(localStorage.getItem(KEY) ?? '[]') as Supplier[];
    if (!Array.isArray(all)) return [];
    return all
      .filter((s) => s && typeof s.id === 'string' && Array.isArray(s.links) && s.columns)
      // Suppliers from before costs were kept have none yet.
      .map((s) => ({ ...s, name: String(s.name ?? ''), costs: Array.isArray(s.costs) ? s.costs.filter(goodCost) : [] }));
  } catch {
    return [];
  }
}

const goodCost = (c: Cost) => !!c && typeof c.tool === 'string' && typeof c.path === 'string' && Number.isFinite(c.on) && c.price > 0 && c.per > 0 && costOf(c) > 0;

export const newSupplier = (id: string, about: { name: string; phone?: string; notes?: string }): Supplier => ({
  id, ...about, costs: [], columns: { code: -1, name: -1, unit: -1, price: -1 }, header: '', links: [], file: '', on: 0,
});

export function saveSuppliers(all: readonly Supplier[]): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(all));
    return true;
  } catch {
    return false;
  }
}

// ---------- the columns ----------

const text = (c: SheetCell | undefined) => String(c ?? '').trim();

const bare = (c: SheetCell | undefined) => text(c).replace(/CAD|USD|[$\s\u00a0]/gi, '');

/** A price as written: 98.5, "$1,234.50", "12,75 $" (Quebec). NaN if not.
 *  "2,985" alone is either: `comma` says how the rest of its column goes. */
export function priceOf(c: SheetCell | undefined, comma = false): number {
  if (typeof c === 'number') return c;
  let t = bare(c);
  if (comma || /^\d{1,3}(\.\d{3})+,\d+$|^\d+,\d{1,2}$|^0?,\d+$/.test(t)) t = t.replace(/\./g, '').replace(',', '.');
  t = t.replace(/,(?=\d{3}(\D|$))/g, '');
  return /^\d*\.?\d+$/.test(t) ? parseFloat(t) : NaN;
}

/** Does this column write its cents after a comma? */
export function commaCents(cells: readonly (SheetCell | undefined)[]): boolean {
  let comma = false;
  for (const c of cells) {
    if (typeof c === 'number') continue;
    const t = bare(c);
    if (/\.\d{1,2}$|\.\d{4,}$|^0?\.\d+$|,\d{3}\./.test(t)) return false;
    if (/^[\d.]+(,\d{1,2}|,\d{4,})$|^0?,\d+$|\.\d{3},\d+$/.test(t) || (/^\d+,\d+$/.test(t) && /\d\s*\$$/.test(text(c)))) comma = true;
  }
  return comma;
}

const WORDS: Record<keyof Columns, RegExp> = {
  price: /price|prix|cost|net\b|rate|\$/i,
  code: /code|sku|item\s*(#|no|num)|part|product\s*(#|no|id|num)|catalog|stock|^item$|^no\.?$|^#$|article/i,
  name: /desc|name|product$|material/i,
  unit: /unit|uom|u\/m|um\b|per$|measure|unité/i,
};

/** The row with the headings: the first that names a price and something
 *  else, or -1. */
export function headerRow(rows: readonly SheetCell[][]): number {
  return rows.slice(0, 40).findIndex((r) => {
    const cells = r.map(text).filter((c) => c && c.length < 40);
    return cells.some((c) => WORDS.price.test(c) && Number.isNaN(priceOf(c))) && cells.some((c) => WORDS.name.test(c) || WORDS.code.test(c));
  });
}

export const headerText = (rows: readonly SheetCell[][]): string => {
  const at = headerRow(rows);
  return at < 0 ? '' : rows[at].map(text).join('|').toLowerCase();
};

export function guessColumns(rows: readonly SheetCell[][]): Columns {
  const at = headerRow(rows);
  const head = at < 0 ? [] : rows[at].map(text);
  const body = rows.slice(at + 1, at + 201);
  const width = Math.max(...rows.slice(0, 200).map((r) => r.length), 0);
  const share = (col: number, ok: (c: SheetCell) => boolean) => {
    const cells = body.map((r) => r[col] ?? '').filter((c) => text(c) !== '');
    return cells.length ? cells.filter(ok).length / Math.max(cells.length, body.length * 0.3) : 0;
  };
  const taken = new Set<number>();
  const best = (score: (col: number) => number): number => {
    let top = -1;
    let most = 0.01;
    for (let c = 0; c < width; c++) {
      if (taken.has(c)) continue;
      const s = score(c);
      if (s > most) {
        most = s;
        top = c;
      }
    }
    if (top >= 0) taken.add(top);
    return top;
  };
  const called = (k: keyof Columns, c: number) => (head[c] && WORDS[k].test(head[c]) ? 2 : 0);
  const price = best((c) => {
    const s = share(c, (x) => !Number.isNaN(priceOf(x)));
    if (s < 0.5) return 0;
    // "Your net" beats "List price", which isn't what the user pays.
    const list = /list|msrp|retail|suggest/i.test(head[c] ?? '') ? -1.5 : 0;
    const net = /net|your|contract/i.test(head[c] ?? '') ? 0.5 : 0;
    return s * 0.5 + called('price', c) + list + net + share(c, (x) => /\.\d/.test(text(x))) * 0.5;
  });
  const name = best((c) => called('name', c) + Math.min(1.5, body.reduce((n, r) => n + text(r[c]).replace(/[\d.,$]/g, '').length, 0) / Math.max(1, body.length) / 12));
  const unit = best((c) => {
    const short = share(c, (x) => /^[a-z/.]{1,8}$/i.test(text(x)));
    const few = new Set(body.map((r) => text(r[c]).toLowerCase())).size <= Math.max(3, body.length * 0.4) ? 0.5 : 0;
    return called('unit', c) || (short > 0.6 && few ? short : 0);
  });
  const code = best((c) => {
    const one = share(c, (x) => /^[\w./-]{2,24}$/.test(text(x)));
    return one < 0.5 ? 0 : called('code', c) + one * 0.5;
  });
  return { code, name, unit, price };
}

/** The file's items: rows with a name (or code) and a price. With no code
 *  column, the name stands in for it. */
export function itemsOf(rows: readonly SheetCell[][], c: Columns): Item[] {
  const body = rows.slice(headerRow(rows) + 1);
  const comma = commaCents(body.map((r) => r[c.price]));
  const all = body.flatMap((r): Item[] => {
    const price = priceOf(r[c.price], comma);
    const name = c.name >= 0 ? text(r[c.name]) : '';
    const code = (c.code >= 0 && text(r[c.code])) || name;
    return code && price > 0 ? [{ code, name: name || code, unit: c.unit >= 0 ? text(r[c.unit]) : '', price }] : [];
  });
  // One code by the box and by the piece: two items, told apart by the unit.
  const units = new Map<string, Set<string>>();
  for (const i of all) units.set(i.code, (units.get(i.code) ?? new Set()).add(i.unit.toLowerCase()));
  const out = new Map<string, Item>();
  for (const i of all) {
    const code = units.get(i.code)!.size > 1 ? `${i.code} · ${i.unit || '?'}` : i.code;
    if (!out.has(code)) out.set(code, { ...i, code });
  }
  return [...out.values()];
}

// ---------- how many of ours in one of theirs ----------

const FRACTIONS: Record<string, string> = { '½': '1/2', '¼': '1/4', '¾': '3/4', '⅜': '3/8', '⅝': '5/8', '⅛': '1/8', '⅞': '7/8' };
const simple = (s: string) =>
  s
    .toLowerCase()
    .replace(/(\d)?([½¼¾⅜⅝⅛⅞])/g, (_, n, f) => (n ? `${n}-` : '') + FRACTIONS[f])
    .replace(/[×]/g, 'x')
    .replace(/(\d),(?=\d{3}\b)/g, '$1');

/**
 * Our units in one of theirs, read off their unit and description. Null when
 * the file doesn't say: then the user is asked, never guessed at. A bare "M"
 * is a thousand to one supplier and a metre to the next, so it is asked too.
 */
export function perOf(ours: string, item: Pick<Item, 'unit' | 'name'>, oursName = ''): number | null {
  const u = simple(item.unit).replace(/[.\s]/g, '');
  const n = simple(item.name);
  const num = (re: RegExp) => {
    const m = re.exec(n);
    return m ? parseFloat(m[1]) : null;
  };
  if (u && u === ours.replace(/\s/g, '')) return 1;
  const one = /^(ea|each|pc|pcs|pce|un|unit|unité|unite)$/.test(u);
  if (ours === 'ft') {
    if (/^(ft|lf|foot|feet|linft|lnft|pi)$/.test(u)) return 1;
    if (/^(mft|mlf|1000ft|\/1000ft|kft)$/.test(u)) return 1000;
    if (/^(cft|clf|100ft)$/.test(u)) return 100;
    if (/^(mtr|metre|meter|lm)$/.test(u)) return 3.28084;
    if (u === 'm' || u === 'c') return null;
    const ft = num(/(\d+(?:\.\d+)?)\s*(?:ft\b|feet\b|foot\b|'(?!'))/);
    if (ft) return ft;
    const m = num(/(?:^|[\s(x])(\d+(?:\.\d+)?)\s*(?:m|mtr|metres?|meters?)\b/);
    return m ? Math.round(m * 3.28084 * 100) / 100 : null;
  }
  if (ours === 'sq ft') {
    if (/^(sf|sqft|ft2|pi2)$/.test(u)) return 1;
    if (/^(sy|sqyd|yd2)$/.test(u)) return 9;
    if (/^(msf)$/.test(u)) return 1000;
    if (/^(sq|square)$/.test(u)) return 100;
    return num(/(\d+(?:\.\d+)?)\s*(?:sf|sq\.?\s*ft|sqft|pi2|ft2)/);
  }
  if (ours === 'sq yd') return /^(sy|sqyd|yd2)$/.test(u) ? 1 : /^(sf|sqft)$/.test(u) ? 1 / 9 : null;
  if (ours === 'gallon') {
    if (/^(gal|gallon|gl)$/.test(u)) return 1;
    const gal = num(/(\d+(?:\.\d+)?)\s*(?:gal|gl)/);
    if (gal) return gal;
    const l = num(/(\d+(?:\.\d+)?)\s*(?:l|lt|ltr|litres?|liters?)\b/);
    return l ? Math.round((l / 3.785) * 100) / 100 : null;
  }
  if (ours === 'm³') return /^(m3|cum|cm|cubicmetre|cubicmeter)$/.test(u) ? 1 : /^(yd3|cuyd|cy)$/.test(u) ? 0.764555 : null;
  if (ours === 'sheet') {
    if (one || /^(sht|sheet|sh|pnl|panel)$/.test(u)) return 1;
    const size = /(\d+)\s*'?\s*x\s*(\d+)/.exec(n);
    if (/^msf$/.test(u) && size) return 1000 / (Number(size[1]) * Number(size[2]));
    return null;
  }
  const packed = num(/(\d+)\s*(?:\/|per\s*)?\s*(?:pk|pack|pcs?|box|bx|ctn|pkg)\b/) ?? num(/(?:box|pack|pkg|carton|bag) of (\d+)/);
  if (one) return packed && packed > 1 ? null : 1;
  if (u === 'm' || u === 'c') return null;
  // "Mud pail" by the pail.
  if (u.length > 2 && simple(oursName).split(/[^a-z0-9]+/).includes(u)) return 1;
  return packed ?? (u ? null : 1);
}

// ---------- which of theirs is which of ours ----------

const SAME: Record<string, string> = {
  recept: 'receptacle', recpt: 'receptacle', outlet: 'receptacle', gfi: 'gfci', bkr: 'breaker', brkr: 'breaker', gyp: 'drywall', gypsum: 'drywall', gwb: 'drywall',
  wc: 'toilet', tap: 'faucet', lav: 'basin', sink: 'basin', lavatory: 'basin', smk: 'smoke', sw: 'switch', cond: 'conduit', galv: 'galvanized', shgl: 'shingle', shingles: 'shingle',
  reg: 'regular', ltwt: 'light', cu: 'copper', firecode: 'typex', fc: 'typex', insul: 'insulated', ply: 'plywood', wht: 'white', dup: 'duplex',
};
const SKIP = new Set(['in', 'the', 'of', 'and', 'for', 'to', 'per', 'each', 'with', 'x', 'a', 'on', 'or', 'one', 'job']);

export function tokens(s: string): string[] {
  const t = simple(s)
    .replace(/type\s*x\b/g, 'typex')
    .replace(/(\d)\s*(?:in\b\.?|"|”|inch(?:es)?)/g, '$1 ')
    .replace(/[^a-z0-9/.-]+/g, ' ');
  return [...new Set(t.split(' ').map((w) => w.replace(/^[.\-/]+|[.\-/]+$/g, '')).map((w) => SAME[w] ?? w).filter((w) => w && !SKIP.has(w)))];
}

/** Finds a file's items by words; rarer words (14/2) count for more. */
export class ItemSearch {
  private byWord = new Map<string, number[]>();
  constructor(readonly items: readonly Item[]) {
    items.forEach((it, i) => {
      for (const w of tokens(`${it.name} ${it.code}`)) {
        const had = this.byWord.get(w);
        if (had) had.push(i);
        else this.byWord.set(w, [i]);
      }
    });
  }

  /** Best first, each with how much of the wording it has (0–1). */
  find(words: string, most: number): { item: Item; score: number }[] {
    const want = tokens(words);
    const score = new Map<number, number>();
    let total = 0;
    for (const w of want) {
      let hits = this.byWord.get(w);
      // Typing part of a word finds it too.
      if (!hits && w.length > 2) hits = [...this.byWord].filter(([k]) => k.startsWith(w)).flatMap(([, v]) => v);
      const weight = (Math.log(1 + this.items.length / (1 + (hits?.length ?? 0))) + 0.5) * (/\d/.test(w) ? 1.5 : 1);
      total += weight;
      for (const i of new Set(hits ?? [])) score.set(i, (score.get(i) ?? 0) + weight);
    }
    return [...score]
      .map(([i, s]) => ({ item: this.items[i], score: s / total }))
      .sort((a, b) => b.score - a.score || a.item.name.length - b.item.name.length)
      .slice(0, most);
  }
}

export const buyKey = (b: { tool: string; path: string }) => `${b.tool}|${b.path}`;

/** What a file would change: one row per match whose item is in it. */
export interface Change {
  buy: Buy;
  item: Item;
  per: number;
  price: number;
  /** New ÷ old − 1; null when there was no price. */
  by: number | null;
  /** So far off the old price that the size is probably wrong. */
  odd: boolean;
}

/** Prices keep four decimals: wire by the foot is a fraction of a cent. */
export const perUnit = (price: number, per: number) => Math.round((price / per) * 1e4) / 1e4;

export function changesFrom(links: readonly Link[], items: readonly Item[], buys: readonly Buy[]): { changes: Change[]; missing: Buy[] } {
  const byCode = new Map(items.map((i) => [i.code, i]));
  const byKey = new Map(buys.map((b) => [buyKey(b), b]));
  const changes: Change[] = [];
  const missing: Buy[] = [];
  for (const l of links) {
    const buy = byKey.get(buyKey(l));
    if (!buy || !(l.per > 0)) continue;
    const item = byCode.get(l.code);
    if (!item) {
      missing.push(buy);
      continue;
    }
    const price = perUnit(item.price, l.per);
    const by = buy.price ? price / buy.price - 1 : null;
    changes.push({ buy, item, per: l.per, price, by, odd: isOdd(price, buy.price) });
  }
  return { changes, missing };
}

// ---------- saved costs, side by side ----------

/** A supplier's cost for one of our unit. */
export const costOf = (c: Pick<Cost, 'price' | 'per'>) => perUnit(c.price, c.per);

/** The supplier with these costs in place of what they had for the same
 *  things. Anything not named keeps its cost, and the day it's from. */
export function withCosts(s: Supplier, costs: readonly Cost[]): Supplier {
  const fresh = new Set(costs.map(buyKey));
  return { ...s, costs: [...s.costs.filter((c) => !fresh.has(buyKey(c))), ...costs] };
}
export const withoutCost = (s: Supplier, b: { tool: string; path: string }): Supplier => ({ ...s, costs: s.costs.filter((c) => buyKey(c) !== buyKey(b)) });

/** So far off the user's own price that the size is probably wrong. */
export const isOdd = (v: number, price: number | null) => !!price && (v / price - 1 > 0.5 || v / price - 1 < -0.35);

/** Whose cost a price of the user's came from. It holds only while the
 *  price is still that number: type another over it and it's their own. */
export type Used = Record<string, { supplier: string; v: number; on: number }>;
const USED = 'pt:v1:supplier-used';

export function loadUsed(): Used {
  try {
    const all = JSON.parse(localStorage.getItem(USED) ?? '{}') as Used;
    return all && typeof all === 'object' && !Array.isArray(all) ? Object.fromEntries(Object.entries(all).filter(([, u]) => u && typeof u.supplier === 'string' && Number.isFinite(u.v))) : {};
  } catch {
    return {};
  }
}

export function saveUsed(all: Used): boolean {
  try {
    localStorage.setItem(USED, JSON.stringify(all));
    return true;
  } catch {
    return false;
  }
}

/** The supplier a price came from, or null. */
export function sourceOf(buy: Buy, used: Used, suppliers: readonly Supplier[]): Supplier | null {
  const key = buyKey(buy);
  const u = Object.prototype.hasOwnProperty.call(used, key) ? used[key] : undefined;
  if (!u || buy.price === null || Math.abs(u.v - buy.price) > 1e-6) return null;
  return suppliers.find((s) => s.id === u.supplier) ?? null;
}

export interface Offer {
  cost: Cost;
  v: number;
  odd: boolean;
  lowest: boolean;
}

/** Costs this many times apart aren't for the same thing. */
const APART = 3;

/** What each supplier (by id) charges for one thing. The lowest is marked
 *  only when there's something to compare and nothing looks wrong. */
export function offersFor(buy: Buy, suppliers: readonly Supplier[]): { by: Map<string, Offer>; apart: boolean } {
  const key = buyKey(buy);
  const by = new Map<string, Offer>();
  for (const s of suppliers) {
    const cost = s.costs.find((c) => buyKey(c) === key);
    if (!cost) continue;
    const v = costOf(cost);
    by.set(s.id, { cost, v, odd: isOdd(v, buy.price), lowest: false });
  }
  const sure = [...by.values()].filter((o) => !o.odd);
  const min = Math.min(...sure.map((o) => o.v));
  const max = Math.max(...sure.map((o) => o.v));
  const all = [...by.values()].map((o) => o.v);
  const apart = all.length > 1 && Math.max(...all) > APART * Math.min(...all);
  if (sure.length > 1 && max > min && max <= APART * min) for (const o of sure) o.lowest = o.v === min;
  return { by, apart };
}

/** Months since a cost was typed or loaded, once it's old enough to ask. */
export function monthsOld(on: number, now: number): number {
  const months = Math.floor((now - on) / (30.44 * 86400000));
  return months >= 3 ? months : 0;
}
