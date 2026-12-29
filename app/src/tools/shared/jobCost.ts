/**
 * What a job really cost, next to what it was priced to cost. The user
 * types what they paid and the hours worked; the priced side is kept as it
 * was when they typed the first number, so it doesn't move after.
 */
import { round2, type Scope, type Totals } from './lines';
import { approved, approvedTotal, type Changes } from './changeOrders';

export interface PlanPart {
  id: string;
  name: string;
  hours: number;
}
export interface PlanLine {
  id: string;
  name: string;
  /** What it was priced to cost, before markup. */
  cost: number;
  /** Labour: its hours, and which work they are for. */
  hours?: number;
  parts?: PlanPart[];
}
export interface CostPlan {
  /** The job's price before tax. */
  price: number;
  lines: PlanLine[];
  /** What to know when comparing. */
  note?: string;
}

/** Something paid for: a receipt, a sub's bill, a permit. */
export interface Bill {
  id: string;
  date: string;
  /** Who was paid. */
  who: string;
  what: string;
  /** The plan line it goes with, or OTHER. */
  line: string;
  /** Before tax. */
  amount: number | null;
  /** The sales tax on it, for the books: not a cost here. */
  tax: number | null;
}

export interface RealCost {
  plan: CostPlan;
  planOn: number;
  /** Typed as one total, by plan line. */
  typed: Record<string, number>;
  /** Hours worked: by line, or by `line/part` when split. */
  hours: Record<string, number>;
  split: boolean;
  bills: Bill[];
  /** What was charged, when it isn't the price and its changes. */
  charged?: number;
  notes: string;
}

/** Costs nobody planned for. */
export const OTHER = 'other';
export const CHANGES = 'changes';
export const realCostPrefix = (tool: string) => `pt:v1:realcost:${tool}:`;

/** The seven trades that price by scope. */
export function planOf(scopes: readonly Scope[], t: Totals): CostPlan | null {
  if (!scopes.length) return null;
  const lines: PlanLine[] = [];
  if (t.materialCost > 0) lines.push({ id: 'materials', name: 'Materials', cost: t.materialCost });
  if (t.labourHours > 0)
    lines.push({
      id: 'labour', name: 'Labour', cost: t.labourCost, hours: t.labourHours,
      parts: scopes.filter((s) => s.labourHours > 0).map((s) => ({ id: s.id, name: s.name, hours: s.labourHours })),
    });
  return { price: t.price, lines };
}

export const freshCost = (plan: CostPlan, now: number): RealCost => ({ plan, planOn: now, typed: {}, hours: {}, split: false, bills: [], notes: '' });

const num = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const str = (x: unknown): string => (typeof x === 'string' ? x : '');
const numbers = (x: unknown): Record<string, number> =>
  x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).filter((e): e is [string, number] => num(e[1]))) : {};

export function readRealCost(raw: string | null): RealCost | null {
  try {
    const r = raw ? (JSON.parse(raw) as Partial<RealCost>) : null;
    if (!r || typeof r !== 'object' || !num(r.plan?.price) || !Array.isArray(r.plan.lines)) return null;
    const lines = r.plan.lines.filter((l) => l && typeof l.id === 'string' && num(l.cost));
    return {
      plan: { ...r.plan, lines },
      planOn: num(r.planOn) ? r.planOn : 0,
      typed: numbers(r.typed),
      hours: numbers(r.hours),
      split: r.split === true,
      bills: (Array.isArray(r.bills) ? r.bills : []).flatMap((b): Bill[] =>
        b && typeof b.id === 'string'
          ? [{ id: b.id, date: str(b.date), who: str(b.who), what: str(b.what), line: str(b.line) || OTHER, amount: num(b.amount) ? b.amount : null, tax: num(b.tax) ? b.tax : null }]
          : [],
      ),
      ...(num(r.charged) ? { charged: r.charged } : {}),
      notes: str(r.notes),
    };
  } catch {
    return null;
  }
}

export const loadRealCost = (tool: string, projectId: string): RealCost | null =>
  projectId ? readRealCost(localStorage.getItem(realCostPrefix(tool) + projectId)) : null;

export interface CostRow {
  id: string;
  name: string;
  planned: number;
  /** Null until something is typed. */
  real: number | null;
  plannedHours?: number;
  hours?: number | null;
  /** Split by work, with some of the hours still to type. */
  partly?: boolean;
  /** How much of `real` is bills. */
  bills: number;
  billCount: number;
}

export interface CostResult {
  rows: CostRow[];
  planned: number;
  real: number;
  /** Lines with a priced cost and nothing typed yet. */
  missing: string[];
  /** The price with its approved changes, and what was charged. */
  price: number;
  charged: number;
  /** For overhead and profit. */
  plannedLeft: number;
  left: number;
  /** Approved changes with no cost typed: not in the priced side. */
  changesNoCost: number;
}

/** The hours worked on a line: null until typed. */
export function hoursOf(r: RealCost, l: PlanLine): number | null {
  if (r.split && l.parts) {
    const typed = l.parts.flatMap((p) => (`${l.id}/${p.id}` in r.hours ? [r.hours[`${l.id}/${p.id}`]] : []));
    return typed.length ? typed.reduce((s, x) => s + x, 0) : null;
  }
  return r.hours[l.id] ?? null;
}

/** Split by work: the ones with no hours typed, once some have them. */
export const partsLeft = (r: RealCost, l: PlanLine): PlanPart[] => {
  const left = r.split ? (l.parts ?? []).filter((p) => !(`${l.id}/${p.id}` in r.hours)) : [];
  return left.length < (l.parts?.length ?? 0) ? left : [];
};

/** Compare with another price from now on. Whatever was typed for work that
 *  isn't in it stays, as a bill: nothing typed goes missing. */
export function comparedWith(r: RealCost, plan: CostPlan, now: number, newId: () => string): RealCost {
  const keep = new Set([...plan.lines.map((l) => l.id), CHANGES, OTHER]);
  const bills = [...r.bills];
  const kept = (what: string, line: string, amount: number | null) => bills.push({ id: newId(), date: '', who: '', what, line, amount, tax: null });
  for (const [id, amount] of Object.entries(r.typed)) if (!keep.has(id)) kept(r.plan.lines.find((l) => l.id === id)?.name ?? 'Typed before', OTHER, amount);
  const hours = { ...r.hours };
  for (const l of r.plan.lines) {
    if (l.hours === undefined) continue;
    const next = plan.lines.find((x) => x.id === l.id);
    // Typed as an amount of money too: that already has these hours in it.
    const worth = (h: number) => (l.id in r.typed ? null : round2(h * planRate(l)));
    const gone = r.split && l.parts ? l.parts.filter((p) => !next?.parts?.some((x) => x.id === p.id)).map((p) => [`${l.id}/${p.id}`, p.name] as const) : next ? [] : [[l.id, l.name] as const];
    for (const [k, name] of gone) {
      if (!(k in hours)) continue;
      kept(`${name}: ${hours[k]} hours`, next ? l.id : OTHER, worth(hours[k]));
      delete hours[k];
    }
  }
  return { ...r, plan, planOn: now, typed: Object.fromEntries(Object.entries(r.typed).filter(([id]) => keep.has(id))), hours, bills };
}

/** The hourly cost the job was priced with. */
export const planRate = (l: PlanLine): number => (l.hours ? l.cost / l.hours : 0);

export function costResult(r: RealCost, changes: Changes | null, base: number): CostResult {
  const agreed = approved(changes);
  const lines: PlanLine[] = [
    ...r.plan.lines,
    ...(agreed.length ? [{ id: CHANGES, name: `Approved changes (${agreed.length})`, cost: round2(agreed.reduce((s, c) => s + (c.cost ?? 0), 0)) }] : []),
    { id: OTHER, name: 'Anything that wasn’t in the price', cost: 0 },
  ];
  const known = new Set(lines.map((l) => l.id));
  const rows = lines.map((l): CostRow => {
    const bills = r.bills.filter((b) => (known.has(b.line) ? b.line : OTHER) === l.id && b.amount !== null);
    const paid = round2(bills.reduce((s, b) => s + b.amount!, 0));
    const hours = l.hours === undefined ? null : hoursOf(r, l);
    const own = r.typed[l.id] ?? (hours === null ? null : round2(hours * planRate(l)));
    return {
      id: l.id, name: l.name, planned: l.cost, real: own === null && !bills.length ? null : round2((own ?? 0) + paid),
      ...(l.hours === undefined ? {} : { plannedHours: l.hours, hours, partly: partsLeft(r, l).length > 0 }), bills: paid, billCount: bills.length,
    };
  });
  const sum = (f: (x: CostRow) => number) => round2(rows.reduce((s, x) => s + f(x), 0));
  const planned = sum((x) => x.planned);
  const real = sum((x) => x.real ?? 0);
  const price = round2(base + approvedTotal(changes));
  const charged = r.charged ?? price;
  return {
    rows, planned, real, price, charged,
    missing: rows.filter((x) => x.planned > 0 && x.id !== CHANGES && (x.real === null || (x.partly && !(x.id in r.typed)))).map((x) => {
      const left = x.partly ? partsLeft(r, r.plan.lines.find((l) => l.id === x.id)!) : [];
      return left.length ? `hours on ${left.map((p) => p.name).join(' and ')}` : x.name;
    }),
    plannedLeft: round2(price - planned),
    left: round2(charged - real),
    changesNoCost: agreed.filter((c) => c.cost === undefined).length,
  };
}

/** Has anything been typed in it? */
export const hasNumbers = (r: RealCost): boolean =>
  Object.keys(r.typed).length > 0 || Object.keys(r.hours).length > 0 || r.bills.some((b) => b.amount !== null) || r.charged !== undefined;

/** Over (or under) by this share of what was priced; null with nothing to compare. */
export const offBy = (planned: number, real: number): number | null => (planned > 0 ? (real - planned) / planned : null);
export const pct = (x: number): string => `${(Math.abs(x) * 100).toFixed(Math.abs(x) < 0.0995 ? 1 : 0)}%`;

/** What the job says about the next one, in words. Small misses aren't worth a line. */
export function lessons(r: RealCost, c: CostResult): string[] {
  const out: string[] = [];
  const by = (d: number) => `${pct(d)} ${d > 0 ? 'more' : 'less'} than priced`;
  for (const row of c.rows) {
    if (row.id === OTHER) {
      if ((row.real ?? 0) > 0) out.push('Some costs weren’t in the price at all. Next time, look for them before the bid goes out.');
      continue;
    }
    if (row.id === CHANGES || row.real === null) continue;
    if (row.plannedHours && row.hours !== null && row.hours !== undefined) {
      const line = r.plan.lines.find((l) => l.id === row.id);
      const parts = r.split ? (line?.parts ?? []).flatMap((p) => {
        const h = r.hours[`${row.id}/${p.id}`];
        const d = h === undefined ? null : offBy(p.hours, h);
        return d !== null && Math.abs(d) >= 0.1 ? [`${p.name} took ${by(d)}`] : [];
      }) : [];
      const d = offBy(row.plannedHours, row.hours)!;
      if (!row.partly && Math.abs(d) >= 0.05) out.push(`The work took ${by(d)}: ${row.hours.toFixed(1)} hours against ${row.plannedHours.toFixed(1)}.${d > 0 ? ' If that keeps happening, slow down the “per hour” numbers in your prices.' : ''}`);
      if (parts.length) out.push(`${parts.join('. ')}.`);
      continue;
    }
    const d = offBy(row.planned, row.real);
    if (d !== null && Math.abs(d) >= 0.05) out.push(`${row.name} cost ${by(d)}.`);
  }
  return out;
}
