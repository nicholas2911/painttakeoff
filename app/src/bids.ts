/** Where a project's bid stands, kept on the project itself. */
export type BidStatus = 'working' | 'sent' | 'won' | 'lost';
export const BID_STATUSES: readonly (readonly [BidStatus, string])[] = [
  ['working', 'Working on it'],
  ['sent', 'Sent'],
  ['won', 'Won'],
  ['lost', 'Lost'],
];

export interface BidInfo {
  status: BidStatus;
  /** The day it has to be in: "2027-01-15". */
  due?: string;
  sentOn?: number;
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

/** One trade's price went out today. */
export function sentBid(b: BidInfo | undefined, toolId: string, amount: number, now: number): BidInfo {
  const { amount: _typed, ...rest } = b ?? { status: 'sent' };
  return { ...rest, status: b && b.status !== 'working' ? b.status : 'sent', sentOn: now, trades: { ...b?.trades, [toolId]: amount } };
}

/** …and it didn't after all. With no trade sent, it's back to being worked on. */
export function unsentBid(b: BidInfo, toolId: string): BidInfo {
  const { [toolId]: _gone, ...trades } = b.trades ?? {};
  if (Object.keys(trades).length) return { ...b, trades };
  return b.due ? { status: 'working', due: b.due } : { status: 'working' };
}
