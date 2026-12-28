/**
 * Pricing the bid. Every line has a cost: a trade tool's price, the sub
 * quote carried (plus our figure for what it left out), quantity × rate,
 * or an allowance. Lines ticked for markup share the contingency, overhead
 * and profit in proportion to their cost; the others go in as they are.
 * Line prices add up to the bid to the cent.
 */
import type { Measurement } from '../../measure/measureStore';
import { wallSides } from '../../measure/measureStore';
import type { ToolPage, TradePrice } from '../types';
import {
  PHASES,
  phaseName,
  sourceUnit,
  tradePhase,
  tradeSetting,
  type Bid,
  type OwnLine,
  type PhaseId,
  type SourceId,
  type SubLine,
  type SubQuote,
} from './bid';
import { MAX_MARGIN, type GcPriceBook, type ProfitAs } from './priceBook';

const FT_PER_M = 1 / 0.3048; // exact
const SF_PER_M2 = 1 / 0.09290304; // exact
export const round2 = (x: number) => Math.round(x * 100 + 1e-7) / 100;

/** The plan's quantities a line can use, in feet and square feet. */
export type Quantities = Record<Exclude<SourceId, 'typed' | 'weeks'>, number>;

export function quantities(pages: readonly Pick<ToolPage, 'items' | 'defaultHeightM' | 'deduct'>[]): Quantities {
  const q: Quantities = {
    floor: 0, walls: 0, wallft: 0, ceiling: 0, around: 0, doors: 0, windows: 0, demowall: 0, strip: 0, cabinets: 0,
  };
  const add = (m: Measurement, defaultHeightM: number, items: readonly Measurement[], deduct: boolean) => {
    const offSF = (id: string) =>
      deduct ? items.reduce((s, o) => s + (o.kind === 'opening' && o.assignedTo === id ? o.sfM2 * SF_PER_M2 : 0), 0) : 0;
    if (m.kind === 'length') {
      const area = m.totalMeters * (m.wallHeightM ?? defaultHeightM) * SF_PER_M2;
      const purpose = m.purpose ?? 'wall';
      if (purpose === 'wall') {
        q.walls += area * wallSides(m);
        q.wallft += m.totalMeters * FT_PER_M;
      } else if (purpose === 'demowall') q.demowall += Math.max(0, area - offSF(m.id));
      else if (purpose === 'cabinets') q.cabinets += m.totalMeters * FT_PER_M;
    } else if (m.kind === 'ceiling') {
      const sf = m.areaM2 * SF_PER_M2;
      if (!m.purpose) q.ceiling += sf;
      else if (m.purpose === 'floor') q.floor += sf;
      else if (m.purpose === 'strip') q.strip += sf;
    } else if (m.kind === 'area') {
      q.floor += m.floorAreaM2 * SF_PER_M2;
      q.around += m.perimeterM * FT_PER_M;
      q.walls += m.perimeterM * m.wallHeightM * SF_PER_M2;
    } else if (m.kind === 'opening') {
      if (m.openType === 'window') q.windows += 1;
      else q.doors += 1;
    } else if (m.kind === 'count') {
      if (m.countAs === 'door') q.doors += m.points.length;
      else if (m.countAs === 'window') q.windows += m.points.length;
    }
  };
  for (const p of pages) for (const m of p.items) add(m, p.defaultHeightM, p.items, p.deduct);
  return q;
}

/** A quote with our figure for what it left out: what to compare. */
export const levelled = (q: SubQuote): number => q.amount + q.plug;

/** The quote a sub line carries: the picked one, else the lowest. A quote
 *  with no amount yet is never the lowest. */
export function carriedQuote(l: SubLine): SubQuote | null {
  const priced = l.quotes.filter((q) => q.amount > 0);
  return (
    priced.find((q) => q.id === l.chosen) ??
    priced.reduce<SubQuote | null>((best, q) => (!best || levelled(q) < levelled(best) ? q : best), null)
  );
}

export function ownQty(l: OwnLine, q: Quantities, weeks: number): number {
  if (l.source === 'typed') return l.qty;
  if (l.source === 'weeks') return weeks;
  return q[l.source];
}

export const ownUnit = (l: OwnLine): string => (l.source === 'typed' ? l.unit : sourceUnit(l.source));

export function ownRate(l: OwnLine, book: GcPriceBook): number {
  return l.rate ?? (l.rateKey ? (book.rates[l.rateKey] ?? 0) : 0);
}

export type LineKind = 'trade' | 'sub' | 'own' | 'allowance';

export interface PricedLine {
  id: string;
  kind: LineKind;
  name: string;
  phase: PhaseId;
  /** Own work: worded for the bid ("180 sq ft"); else ''. */
  qty: string;
  cost: number;
  markup: boolean;
  option: boolean;
  price: number;
}

export interface PhasePrice {
  id: PhaseId;
  name: string;
  lines: PricedLine[];
  price: number;
}

export interface BidPrice {
  /** In the bid, in building order; lines worth nothing yet left out. */
  lines: PricedLine[];
  phases: PhasePrice[];
  options: PricedLine[];
  cost: number;
  /** The part of the cost the markup is worked on. */
  markedCost: number;
  rates: { contingency: number; overhead: number; profit: number; profitAs: ProfitAs };
  contingency: number;
  overhead: number;
  profit: number;
  /** The bid, before tax. */
  price: number;
  /** Overhead and profit as a share of the price. */
  margin: number;
  /** Subs with no quote and no budget: missing from the price. */
  noPrice: string[];
  /** Work priced by our own tool and by a sub too. */
  twice: string[];
}

const whole = (x: number) => (Math.round(x * 10) / 10).toLocaleString('en-CA');

/** Trades in the bid with work measured but prices still missing. */
export const waitingTrades = (bid: Bid, trades: readonly TradePrice[]): TradePrice[] =>
  trades.filter((t) => t.price === null && tradeSetting(bid, t.id).on);

export function priceBid(bid: Bid, q: Quantities, trades: readonly TradePrice[], book: GcPriceBook): BidPrice {
  const rates = {
    contingency: bid.contingency ?? book.contingency,
    overhead: bid.overhead ?? book.overhead,
    profit: bid.profit ?? book.profit,
    profitAs: bid.profitAs ?? book.profitAs,
  };
  const all: PricedLine[] = [];
  const noPrice: string[] = [];
  const twice: string[] = [];

  const tradeCost = new Map<string, number>();
  for (const t of trades) {
    const s = tradeSetting(bid, t.id);
    const cost = s.on ? round2(t.price ?? 0) : 0;
    tradeCost.set(t.id, cost);
    if (cost > 0)
      all.push({ id: `trade:${t.id}`, kind: 'trade', name: t.name, phase: tradePhase(t.id), qty: '', cost, markup: s.markup, option: false, price: 0 });
  }
  for (const l of bid.lines) {
    let cost: number;
    let qty = '';
    let name = l.name.trim();
    if (l.kind === 'own') {
      const n = ownQty(l, q, bid.weeks);
      cost = round2(n * ownRate(l, book));
      qty = [whole(n), ownUnit(l)].filter(Boolean).join(' ');
      name ||= 'Own work';
    } else if (l.kind === 'allowance') {
      cost = round2(l.amount);
      name ||= 'Allowance';
    } else {
      const c = carriedQuote(l);
      cost = round2(c ? levelled(c) : l.budget);
      name ||= 'Subcontractor';
      if (cost <= 0 && !l.option) noPrice.push(name);
      // A sub for a trade your own tool prices: the starter ones say which;
      // one typed in is matched by its phase.
      const same = l.tradeOf ? [l.tradeOf] : l.phase === 'other' ? [] : trades.map((t) => t.id).filter((id) => tradePhase(id) === l.phase);
      if (cost > 0 && !l.option && same.some((id) => (tradeCost.get(id) ?? 0) > 0)) twice.push(name);
    }
    if (cost > 0) all.push({ id: l.id, kind: l.kind, name, phase: l.phase, qty, cost, markup: l.markup, option: l.option, price: 0 });
  }

  const order = new Map(PHASES.map(([id], i) => [id, i]));
  const inOrder = (a: PricedLine, b: PricedLine) => order.get(a.phase)! - order.get(b.phase)!;
  const lines = all.filter((l) => !l.option).sort(inOrder);
  const options = all.filter((l) => l.option).sort(inOrder);

  const cost = round2(lines.reduce((s, l) => s + l.cost, 0));
  const markedCost = round2(lines.reduce((s, l) => s + (l.markup ? l.cost : 0), 0));
  /** Contingency, overhead and profit on a cost. */
  const markupOn = (c: number) => {
    const contingency = round2(c * rates.contingency);
    const overhead = round2((c + contingency) * rates.overhead);
    const base = c + contingency + overhead;
    const margin = Math.min(rates.profit, MAX_MARGIN);
    const profit = round2(rates.profitAs === 'margin' ? (base * margin) / (1 - margin) : base * rates.profit);
    return { contingency, overhead, profit, total: round2(base + profit) };
  };
  const m = markupOn(markedCost);

  // Share the marked-up total over its lines; the cents left over from
  // rounding go on the biggest, so the lines add up to the bid.
  const marked = lines.filter((l) => l.markup);
  for (const l of lines) l.price = l.markup ? round2((l.cost / markedCost) * m.total) : l.cost;
  if (marked.length) {
    const biggest = marked.reduce((a, b) => (b.cost > a.cost ? b : a));
    biggest.price = round2(biggest.price + m.total - marked.reduce((s, l) => s + l.price, 0));
  }
  for (const l of options) l.price = l.markup ? markupOn(l.cost).total : l.cost;

  const price = round2(cost - markedCost + m.total);
  const phases = PHASES.map(([id]): PhasePrice => {
    const own = lines.filter((l) => l.phase === id);
    return { id, name: phaseName(id), lines: own, price: round2(own.reduce((s, l) => s + l.price, 0)) };
  }).filter((p) => p.lines.length > 0);

  return {
    lines,
    phases,
    options,
    cost,
    markedCost,
    rates,
    contingency: m.contingency,
    overhead: m.overhead,
    profit: m.profit,
    price,
    margin: price > 0 ? (m.overhead + m.profit) / price : 0,
    noPrice,
    twice,
  };
}
