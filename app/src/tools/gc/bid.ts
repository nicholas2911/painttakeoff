/**
 * A project's bid as the general contractor builds it: the trade tools'
 * prices, subcontractor quotes, own work and site costs, allowances and
 * options, plus this job's markup and wording. Saved per project.
 */
import { newId } from '../../measure/measureStore';
import { tidyAsk, type SubAsk } from './ask';
import { GC_DEFAULTS, type ProfitAs, type RateKey } from './priceBook';

/** Where a line sits in the bid, in building order. */
export const PHASES = [
  ['general', 'General conditions'],
  ['demo', 'Demolition'],
  ['structure', 'Structure'],
  ['exterior', 'Exterior'],
  ['openings', 'Doors & windows'],
  ['plumbing', 'Plumbing'],
  ['electrical', 'Electrical'],
  ['hvac', 'Heating & cooling'],
  ['drywall', 'Walls & ceilings'],
  ['flooring', 'Flooring & tile'],
  ['cabinets', 'Cabinets & trim'],
  ['painting', 'Painting'],
  ['other', 'Other'],
] as const;
export type PhaseId = (typeof PHASES)[number][0];

export const phaseName = (id: PhaseId): string => PHASES.find(([p]) => p === id)?.[1] ?? 'Other';

/** Where a trade tool's price goes. */
const TRADE_PHASE: Record<string, PhaseId> = {
  paint: 'painting',
  walls: 'drywall',
  flooring: 'flooring',
  exterior: 'exterior',
  electrical: 'electrical',
  plumbing: 'plumbing',
  hvac: 'hvac',
  concrete: 'structure',
};
export const tradePhase = (toolId: string): PhaseId => TRADE_PHASE[toolId] ?? 'other';

/** What an own-work line's quantity comes from: typed, the job's length,
 *  or the plan. */
export const SOURCES = [
  ['typed', 'Typed', ''],
  ['weeks', 'Job length', 'wk'],
  ['floor', 'Floor area', 'sq ft'],
  ['walls', 'Wall area', 'sq ft'],
  ['wallft', 'Wall length', 'ft'],
  ['ceiling', 'Drawn ceilings', 'sq ft'],
  ['around', 'Around rooms', 'ft'],
  ['doors', 'Doors', 'each'],
  ['windows', 'Windows', 'each'],
  ['demowall', 'Walls to remove', 'sq ft'],
  ['strip', 'Areas to strip', 'sq ft'],
  ['cabinets', 'Cabinets', 'ft'],
] as const;
export type SourceId = (typeof SOURCES)[number][0];
export const sourceUnit = (id: SourceId): string => SOURCES.find(([s]) => s === id)?.[2] ?? '';

interface LineBase {
  id: string;
  name: string;
  phase: PhaseId;
  /** Gets this bid's contingency, overhead and profit. */
  markup: boolean;
  /** An option: priced beside the bid, not in it. */
  option: boolean;
}

/** Own work or a site cost: quantity × rate. */
export interface OwnLine extends LineBase {
  kind: 'own';
  source: SourceId;
  /** When typed. */
  qty: number;
  unit: string;
  /** Its usual rate from Rates; `rate` null = use it. */
  rateKey?: RateKey;
  rate: number | null;
}

/** Money set aside for something the client still has to pick. */
export interface AllowanceLine extends LineBase {
  kind: 'allowance';
  amount: number;
}

export interface SubQuote {
  id: string;
  bidder: string;
  amount: number;
  /** What the bidder left out, and what we add for it so quotes compare
   *  fairly (a "plug"). */
  missing: string;
  plug: number;
}

/** Work a subcontractor does, with their quotes side by side. */
export interface SubLine extends LineBase {
  kind: 'sub';
  /** The trade tool that would price the same work, if that's on too. */
  tradeOf?: string;
  /** Carried until a quote comes in. */
  budget: number;
  quotes: SubQuote[];
  /** The quote carried; null = the lowest. */
  chosen: string | null;
  /** The sheet that asks for quotes, once it's been changed. */
  ask?: SubAsk;
}

export type BidLine = OwnLine | AllowanceLine | SubLine;

export interface TradeSetting {
  /** False: someone else does this work, leave our tool's price out. */
  on: boolean;
  markup: boolean;
}

export interface Bid {
  weeks: number;
  /** The user has typed the length: until then it is only our example. */
  weeksSet?: boolean;
  lines: BidLine[];
  /** By tool id; missing = in the bid, carried at its own price. */
  trades: Record<string, TradeSetting>;
  /** This job's markup; null = the usual from Rates. */
  contingency: number | null;
  overhead: number | null;
  profit: number | null;
  profitAs: ProfitAs | null;
  /** The owner pays no sales tax. */
  taxExempt: boolean;
  /** Show the client each phase's price, not only the total. */
  showPhases: boolean;
  intro: string;
  exclusions: string;
  terms: string;
}

export const tradeSetting = (b: Bid, toolId: string): TradeSetting => b.trades[toolId] ?? { on: true, markup: false };

export const DEFAULT_WORDS = {
  intro: 'Thank you for the chance to price this work. We will supply the labour, materials and supervision for the work below.',
  exclusions: [
    'Hidden conditions: asbestos, mould, rot, or wiring and plumbing that isn’t to code',
    'Design and engineering fees unless listed',
    'Furniture, window coverings and appliances unless listed',
  ].join('\n'),
  terms:
    'This bid is valid for 30 days. Allowances are adjusted to the actual cost. Changes to the work are priced and agreed in writing before they start.',
};

function own(name: string, phase: PhaseId, source: SourceId, rateKey: RateKey, qty = 0, unit = ''): OwnLine {
  return { id: `gc-${rateKey}`, kind: 'own', name, phase, source, qty, unit, rateKey, rate: null, markup: true, option: false };
}

function sub(id: string, name: string, phase: PhaseId, tradeOf?: string): SubLine {
  return {
    id: `gc-sub-${id}`,
    kind: 'sub',
    name,
    phase,
    ...(tradeOf ? { tradeOf } : {}),
    budget: 0,
    quotes: [],
    chosen: null,
    markup: true,
    option: false,
  };
}

/** Trades a renovation usually needs: a sub for each one this company has
 *  no tool for. */
const USUAL_TRADES: readonly (readonly [tool: string, name: string, phase: PhaseId])[] = [
  ['plumbing', 'Plumbing', 'plumbing'],
  ['electrical', 'Electrical', 'electrical'],
  ['hvac', 'Heating & cooling', 'hvac'],
  ['walls', 'Framing & drywall', 'drywall'],
  ['flooring', 'Flooring & tile', 'flooring'],
];

/** What a new project's bid starts from. */
export function starterBid(toolIds: readonly string[]): Bid {
  return {
    weeks: 4,
    lines: [
      own('Site supervision', 'general', 'weeks', 'supervision'),
      own('Portable toilet', 'general', 'weeks', 'toilet'),
      own('Building permit', 'general', 'typed', 'permit', 1, 'each'),
      own('Floor and dust protection', 'general', 'floor', 'protection'),
      own('Final clean', 'general', 'floor', 'clean'),
      own('Garbage bins', 'demo', 'typed', 'bin', 1, 'each'),
      own('Remove walls', 'demo', 'demowall', 'demowall'),
      own('Strip floors and ceilings', 'demo', 'strip', 'strip'),
      own('Install doors', 'openings', 'doors', 'door'),
      own('Install windows', 'openings', 'windows', 'window'),
      own('Install cabinets', 'cabinets', 'cabinets', 'cabinets'),
      ...USUAL_TRADES.filter(([tool]) => !toolIds.includes(tool)).map(([tool, name, phase]) => sub(tool, name, phase, tool)),
    ],
    trades: {},
    contingency: null,
    overhead: null,
    profit: null,
    profitAs: null,
    taxExempt: false,
    showPhases: true,
    ...DEFAULT_WORDS,
  };
}

export const newOwnLine = (): OwnLine => ({
  id: newId(), kind: 'own', name: '', phase: 'other', source: 'typed', qty: 1, unit: 'each', rate: 0, markup: true, option: false,
});
export const newAllowance = (): AllowanceLine => ({
  // No markup unless asked: the client sees the amount, so the price must match it.
  id: newId(), kind: 'allowance', name: '', phase: 'other', amount: 0, markup: false, option: false,
});
export const newSub = (): SubLine => ({
  id: newId(), kind: 'sub', name: '', phase: 'other', budget: 0, quotes: [], chosen: null, markup: true, option: false,
});
export const newQuote = (): SubQuote => ({ id: newId(), bidder: '', amount: 0, missing: '', plug: 0 });

// ---------- saving ----------

export const GC_BID_PREFIX = 'pt:v1:gcbid:';

const num = (x: unknown, d: number) => (typeof x === 'number' && Number.isFinite(x) && x >= 0 ? x : d);
const orNull = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) && x >= 0 ? x : null);
const str = (x: unknown, d = '') => (typeof x === 'string' ? x : d);

function tidyLine(raw: unknown): BidLine | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Partial<Omit<OwnLine, 'kind'> & Omit<AllowanceLine, 'kind'> & Omit<SubLine, 'kind'>> & { kind?: string };
  const base = {
    id: str(r.id) || newId(),
    name: str(r.name),
    phase: PHASES.some(([p]) => p === r.phase) ? r.phase! : ('other' as const),
    markup: r.markup !== false,
    option: r.option === true,
  };
  if (r.kind === 'own') {
    const rateKey = r.rateKey && r.rateKey in GC_DEFAULTS.rates ? r.rateKey : undefined;
    return {
      ...base,
      kind: 'own',
      source: SOURCES.some(([s]) => s === r.source) ? r.source! : 'typed',
      qty: num(r.qty, 0),
      unit: str(r.unit),
      ...(rateKey ? { rateKey } : {}),
      rate: rateKey ? orNull(r.rate) : num(r.rate, 0),
    };
  }
  if (r.kind === 'allowance') return { ...base, kind: 'allowance', amount: num(r.amount, 0) };
  if (r.kind === 'sub') {
    const quotes = (Array.isArray(r.quotes) ? r.quotes : []).map(
      (q): SubQuote => ({
        id: str(q?.id) || newId(),
        bidder: str(q?.bidder),
        amount: num(q?.amount, 0),
        missing: str(q?.missing),
        plug: num(q?.plug, 0),
      }),
    );
    const ask = tidyAsk(r.ask);
    return {
      ...base,
      kind: 'sub',
      ...(ask ? { ask } : {}),
      ...(r.tradeOf ? { tradeOf: r.tradeOf } : {}),
      budget: num(r.budget, 0),
      quotes,
      chosen: quotes.some((q) => q.id === r.chosen) ? r.chosen! : null,
    };
  }
  return null;
}

/** Read a saved bid; null when it can't be read. */
export function parseBid(raw: string): Bid | null {
  try {
    const p = JSON.parse(raw) as Partial<Bid>;
    if (!p || !Array.isArray(p.lines)) return null;
    const trades: Bid['trades'] = {};
    for (const [k, v] of Object.entries(p.trades ?? {})) trades[k] = { on: v?.on !== false, markup: v?.markup === true };
    return {
      weeks: num(p.weeks, 4),
      // A bid from before we asked: any length but ours is theirs.
      weeksSet: typeof p.weeksSet === 'boolean' ? p.weeksSet : num(p.weeks, 4) !== 4,
      lines: p.lines.map(tidyLine).filter((l): l is BidLine => !!l),
      trades,
      contingency: orNull(p.contingency),
      overhead: orNull(p.overhead),
      profit: orNull(p.profit),
      profitAs: p.profitAs === 'markup' || p.profitAs === 'margin' ? p.profitAs : null,
      taxExempt: p.taxExempt === true,
      showPhases: p.showPhases !== false,
      intro: str(p.intro, DEFAULT_WORDS.intro),
      exclusions: str(p.exclusions, DEFAULT_WORDS.exclusions),
      terms: str(p.terms, DEFAULT_WORDS.terms),
    };
  } catch {
    return null;
  }
}

export function loadBid(projectId: string, toolIds: readonly string[]): Bid {
  try {
    const raw = localStorage.getItem(GC_BID_PREFIX + projectId);
    const b = raw ? parseBid(raw) : null;
    if (b) return b;
  } catch {
    /* fall through to a new bid */
  }
  return starterBid(toolIds);
}

export function saveBid(projectId: string, b: Bid): void {
  try {
    localStorage.setItem(GC_BID_PREFIX + projectId, JSON.stringify(b));
  } catch {
    /* storage full: the status bar says so */
  }
}

/** A bid as a job template keeps it: the lines, rates and wording, without
 *  this job's sub quotes and budgets — another job must never carry them. */
export function bidForTemplate(raw: string): string {
  const b = parseBid(raw);
  if (!b) return raw;
  return JSON.stringify({
    ...b,
    lines: b.lines.map((l) => (l.kind === 'sub' ? { ...l, budget: 0, quotes: [], chosen: null, ...(l.ask ? { ask: { ...l.ask, to: '', due: '' } } : {}) } : l)),
  });
}

export function describeBid(raw: string): string | null {
  const b = parseBid(raw);
  if (!b) return null;
  const subs = b.lines.filter((l) => l.kind === 'sub').length;
  const rest = b.lines.length - subs;
  return [`${rest} bid line${rest === 1 ? '' : 's'}`, subs ? `${subs} sub trade${subs === 1 ? '' : 's'}` : ''].filter(Boolean).join(', ');
}
