/** Where a project's bid stands, kept on the project itself. */
export type BidStatus = 'working' | 'sent' | 'won' | 'lost' | 'off';
export const BID_STATUSES: readonly (readonly [BidStatus, string])[] = [
  ['working', 'Working on it'],
  ['sent', 'Sent'],
  ['won', 'Won'],
  ['lost', 'Lost'],
  // Kept off the lists and the numbers.
  ['off', 'Not a bid'],
];

export interface BidInfo {
  status: BidStatus;
  /** The day it has to be in: "2027-01-15". */
  due?: string;
  sentOn?: number;
  /** The day it was won or lost. */
  answeredOn?: number;
  /** "Call Mike on Thursday." */
  note?: string;
  /** What each trade's price was when it went out, before tax. */
  trades?: Record<string, number>;
  /** The price, typed on the dashboard. */
  amount?: number;
}

/** What the bid was sent at, before tax: the General Contractor's price has
 *  the trades' in it. */
export function bidAmount(b: BidInfo | undefined): number | null {
  if (!b) return null;
  if (b.amount !== undefined) return b.amount;
  const t = b.trades ?? {};
  const all = Object.values(t);
  return t.gc ?? (all.length ? Math.round(all.reduce((s, x) => s + x, 0) * 100) / 100 : null);
}

/** What one trade's work was agreed at, as far as the bid says. A price typed
 *  on Your bids is for the whole bid: it's this trade's when no other was
 *  sent, and the General Contractor's when theirs was. */
export function agreedPrice(b: BidInfo | undefined, toolId: string): number | null {
  const t = b?.trades ?? {};
  if (t[toolId] === undefined) return null;
  return b?.amount !== undefined && (toolId === 'gc' || Object.keys(t).length === 1) ? b.amount : t[toolId];
}

/** One trade's price went out today. */
export function sentBid(b: BidInfo | undefined, toolId: string, amount: number, now: number): BidInfo {
  const { amount: _typed, ...rest } = b ?? { status: 'sent' };
  return { ...rest, status: b?.status === 'won' || b?.status === 'lost' ? b.status : 'sent', sentOn: now, trades: { ...b?.trades, [toolId]: amount } };
}

/** …and it didn't after all. With no trade sent, it's back to being worked on. */
export function unsentBid(b: BidInfo, toolId: string): BidInfo {
  const { [toolId]: _gone, ...trades } = b.trades ?? {};
  if (Object.keys(trades).length) return { ...b, trades };
  return backToWork(b);
}

const backToWork = (b: BidInfo, status: BidStatus = 'working'): BidInfo => ({ status, ...(b.due ? { due: b.due } : {}), ...(b.note ? { note: b.note } : {}) });

/** A saved one, without what a damaged file could have in it. */
export function readBid(x: unknown): BidInfo | undefined {
  if (!x || typeof x !== 'object') return undefined;
  const b = x as Record<string, unknown>;
  const status = BID_STATUSES.find(([s]) => s === b.status)?.[0];
  if (!status) return undefined;
  const num = (k: string) => (typeof b[k] === 'number' && Number.isFinite(b[k]) ? { [k]: b[k] } : {});
  return {
    status,
    ...(typeof b.due === 'string' && /^\d{4}-\d\d-\d\d$/.test(b.due) ? { due: b.due } : {}),
    ...num('sentOn'), ...num('answeredOn'), ...num('amount'),
    ...(typeof b.note === 'string' ? { note: b.note } : {}),
    ...(b.trades && typeof b.trades === 'object' ? { trades: Object.fromEntries(Object.entries(b.trades).filter((e): e is [string, number] => typeof e[1] === 'number')) } : {}),
  };
}

/** Trades whose prices stay with the bid. One marked sent for the whole job
 *  on the bids page keeps them all, and a trade sent after that lets none
 *  of them go: only "Not sent" does. */
export function keepsPrices(was: BidInfo | undefined, now: BidInfo, id: string, held: boolean): boolean {
  if (!isOut(now)) return false;
  if (!now.trades || 'gc' in now.trades || id in now.trades) return true;
  const undone = was?.trades && (id in was.trades || 'gc' in was.trades);
  return held && isOut(was) && !undone;
}

/** Its prices stay put from the day it goes out. */
export const isOut = (b: BidInfo | undefined): boolean => b?.status === 'sent' || b?.status === 'won' || b?.status === 'lost';

/** Status picked by hand, on the bids page. */
export function withStatus(b: BidInfo | undefined, status: BidStatus, now: number): BidInfo {
  const was = b ?? { status: 'working' };
  if (status === was.status) return was;
  if (status === 'working' || status === 'off') return { ...backToWork(was, status), ...(was.amount !== undefined ? { amount: was.amount } : {}) };
  const { answeredOn: _was, ...rest } = was;
  return { ...rest, status, sentOn: was.sentOn ?? now, ...(status === 'sent' ? {} : { answeredOn: now }) };
}

const DAY = 86400000;
/** Whole days from today to `due` ("2027-01-15"); negative when it's past. */
export function daysUntil(due: string, now: number): number {
  const [y, m, d] = due.split('-').map(Number);
  const t = new Date(now);
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(t.getFullYear(), t.getMonth(), t.getDate())) / DAY);
}

export function dueText(due: string, now: number): string {
  const n = daysUntil(due, now);
  if (n === 0) return 'Due today';
  if (n === 1) return 'Due tomorrow';
  if (n < 0) return `${-n} ${n === -1 ? 'day' : 'days'} late`;
  const [y, m, d] = due.split('-').map(Number);
  const on = new Date(y, m - 1, d);
  return `Due ${on.toLocaleDateString('en-CA', n < 7 ? { weekday: 'long' } : { month: 'short', day: 'numeric', ...(y === new Date(now).getFullYear() ? {} : { year: 'numeric' }) })}`;
}

/** Sent this long ago with no answer: worth a call. */
export const CALL_AFTER_DAYS = 14;
export function waitedDays(b: BidInfo, now: number): number {
  const day = (t: number) => {
    const d = new Date(t);
    return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  };
  return Math.max(0, Math.round((day(now) - day(b.sentOn ?? now)) / DAY));
}

export interface BidTotals {
  working: number;
  /** Not in yet, with a date from past to a week from now. */
  soon: number;
  late: number;
  waiting: number;
  waitingAmount: number;
  toCall: number;
  won: number;
  wonAmount: number;
  lost: number;
}

/** Counts for the top of the page. Won and lost are this year's. */
export function bidTotals(bids: readonly (BidInfo | undefined)[], now: number): BidTotals {
  const t: BidTotals = { working: 0, soon: 0, late: 0, waiting: 0, waitingAmount: 0, toCall: 0, won: 0, wonAmount: 0, lost: 0 };
  const year = new Date(now).getFullYear();
  for (const b of bids) {
    const status = b?.status ?? 'working';
    if (status === 'working') {
      t.working++;
      const n = b?.due ? daysUntil(b.due, now) : Infinity;
      if (n < 0) t.late++;
      else if (n <= 7) t.soon++;
    } else if (status === 'sent') {
      t.waiting++;
      t.waitingAmount += bidAmount(b) ?? 0;
      if (waitedDays(b!, now) >= CALL_AFTER_DAYS) t.toCall++;
    } else if (status !== 'off' && new Date(b!.answeredOn ?? b!.sentOn ?? now).getFullYear() === year) {
      if (status === 'won') {
        t.won++;
        t.wonAmount += bidAmount(b) ?? 0;
      } else t.lost++;
    }
  }
  return t;
}
