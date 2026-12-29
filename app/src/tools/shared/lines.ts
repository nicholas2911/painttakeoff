/**
 * Priced lines and scopes, as an estimate adds them up: material and labour
 * lines to the cent, a scope's cost, and its price with markup. The
 * estimate's price is the sum of its scopes' prices, so an invoice made
 * from them always matches it.
 */

/** Round up to whole pieces, ignoring the tiny error metres ↔ feet leaves. */
import { fmtMoney } from '../../money';
export const up = (x: number) => Math.ceil(x - 1e-6);
export const round2 = (x: number) => Math.round(x * 100 + 1e-7) / 100;
export const whole = (x: number) => Math.round(x).toLocaleString('en-CA');
/** Small amounts keep their decimals: 0.29 m³, not 0. */
export const qtyText = (x: number) => (x < 10 && Math.abs(x - Math.round(x)) > 0.005 ? x.toFixed(2) : whole(x));
/** Small counts by the hundredth (2.35 squares), the rest whole. */
export const amount = (x: number) => (Number.isInteger(x) ? whole(x) : (Math.round(x * 100) / 100).toLocaleString('en-CA'));
/** Units an hour: 0.1, 6.5, 120. */
export const rateText = (x: number) => (x < 1 ? x.toFixed(2) : x < 10 ? x.toFixed(1) : whole(x));
/** A price each, with the part of a cent some have ($0.184 a foot). */
export const priceEach = (x: number) => (Math.abs(x * 100 - Math.round(x * 100)) < 1e-6 ? fmtMoney(x) : `$${+x.toFixed(4)}`);
/** Something to divide by. */
export const per = (x: number) => (x > 0 ? x : 1);

export interface MaterialLine {
  item: string;
  qty: number;
  unit: string;
  unitCost: number;
  cost: number;
}

export interface LabourLine {
  task: string;
  qty: number;
  unit: string;
  /** Units per hour, after slowing down for the job's conditions. */
  rate: number;
  hours: number;
  cost: number;
}

export interface Scope<Id extends string = string> {
  id: Id;
  name: string;
  /** What it covers, in words, for the invoice. */
  qty: string;
  materials: MaterialLine[];
  labour: LabourLine[];
  materialCost: number;
  labourHours: number;
  labourCost: number;
  cost: number;
  /** cost × (1 + markup), to the cent. The estimate's price is their sum. */
  price: number;
}

export interface Totals {
  materialCost: number;
  labourHours: number;
  labourCost: number;
  cost: number;
  markupAmount: number;
  price: number;
}

export const mat = (item: string, qty: number, unit: string, unitCost: number): MaterialLine => ({
  item, qty, unit, unitCost, cost: round2(qty * unitCost),
});

/** A scope from its lines (empty ones dropped); null when it costs nothing. */
export function priceScope<Id extends string>(
  id: Id, name: string, qty: string, materials: MaterialLine[], labour: LabourLine[], markup: number,
): Scope<Id> | null {
  const m = materials.filter((l) => l.qty > 0 && l.cost > 0);
  const l = labour.filter((x) => x.hours > 0);
  const materialCost = round2(m.reduce((s, x) => s + x.cost, 0));
  const labourCost = round2(l.reduce((s, x) => s + x.cost, 0));
  const cost = round2(materialCost + labourCost);
  if (cost <= 0) return null;
  return {
    id, name, qty, materials: m, labour: l, materialCost, labourHours: l.reduce((s, x) => s + x.hours, 0), labourCost, cost,
    price: round2(cost * (1 + markup)),
  };
}

export function totalScopes(scopes: readonly Scope[]): Totals {
  const sum = (f: (s: Scope) => number) => scopes.reduce((s, x) => s + f(x), 0);
  const cost = round2(sum((s) => s.cost));
  const price = round2(sum((s) => s.price));
  return {
    materialCost: round2(sum((s) => s.materialCost)),
    labourHours: sum((s) => s.labourHours),
    labourCost: round2(sum((s) => s.labourCost)),
    cost,
    markupAmount: round2(price - cost),
    price,
  };
}

/** One line per item for the supplier's list: the same box used by two
 *  scopes is ordered once. */
export function mergeMaterials(lines: readonly MaterialLine[]): MaterialLine[] {
  const out = new Map<string, MaterialLine>();
  for (const l of lines) {
    const key = `${l.item}|${l.unit}|${l.unitCost}`;
    const had = out.get(key);
    out.set(key, had ? { ...had, qty: had.qty + l.qty, cost: round2(had.cost + l.cost) } : { ...l });
  }
  return [...out.values()];
}
