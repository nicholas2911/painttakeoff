/**
 * Change orders: work added to (or taken off) a job after the bid. Each has
 * its own price and its own page to sign. Kept per project and trade.
 */
import { round2 } from './lines';

export type ChangeStatus = 'draft' | 'sent' | 'yes' | 'no';
export const CHANGE_STATUSES: readonly (readonly [ChangeStatus, string])[] = [
  ['draft', 'Working on it'],
  ['sent', 'Waiting for an answer'],
  ['yes', 'Approved'],
  ['no', 'Turned down'],
];
export const statusName = (s: ChangeStatus): string => CHANGE_STATUSES.find(([id]) => id === s)![1];

export interface ChangeLine {
  id: string;
  text: string;
  qty: string;
  /** NaN isn't saved: no price typed yet is null. */
  price: number | null;
  /** Work taken off the job: its price comes off. */
  off?: true;
}

export interface Change {
  id: string;
  /** 1, 2, 3… never used twice on a job. */
  no: number;
  /** "2027-01-15" */
  date: string;
  status: ChangeStatus;
  /** When it was approved or turned down. */
  answeredOn?: number;
  why: string;
  lines: ChangeLine[];
  /** Days it adds to the job. */
  days?: number;
  /** What it should cost you: only for you, and only if typed. */
  cost?: number;
}

export interface Changes {
  /** The price the job was agreed at, before any change. */
  base: number;
  /** The next number to give out. */
  next: number;
  list: Change[];
}

export const changesPrefix = (tool: string) => `pt:v1:changeorders:${tool}:`;

const num = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const str = (x: unknown): string => (typeof x === 'string' ? x : '');

/** Saved ones, without what a damaged row could have in it. */
export function readChanges(raw: string | null): Changes | null {
  try {
    const c = raw ? (JSON.parse(raw) as Partial<Changes>) : null;
    if (!c || typeof c !== 'object' || !num(c.base) || !Array.isArray(c.list)) return null;
    const list = c.list.flatMap((x): Change[] => {
      if (!x || typeof x.id !== 'string' || !num(x.no)) return [];
      return [
        {
          id: x.id,
          no: x.no,
          date: str(x.date),
          status: CHANGE_STATUSES.some(([s]) => s === x.status) ? x.status : 'draft',
          ...(num(x.answeredOn) ? { answeredOn: x.answeredOn } : {}),
          why: str(x.why),
          lines: (Array.isArray(x.lines) ? x.lines : []).flatMap((l): ChangeLine[] =>
            l && typeof l.id === 'string' ? [{ id: l.id, text: str(l.text), qty: str(l.qty), price: num(l.price) ? l.price : null, ...(l.off === true ? { off: true } : {}) }] : [],
          ),
          ...(num(x.days) ? { days: x.days } : {}),
          ...(num(x.cost) ? { cost: x.cost } : {}),
        },
      ];
    });
    return { base: c.base, next: Math.max(num(c.next) ? c.next : 1, ...list.map((x) => x.no + 1)), list };
  } catch {
    return null;
  }
}

export const loadChanges = (tool: string, projectId: string): Changes | null =>
  projectId ? readChanges(localStorage.getItem(changesPrefix(tool) + projectId)) : null;

/** What one change adds to the price (less than nothing when it takes work off). */
export const changePrice = (c: Change): number => round2(c.lines.reduce((s, l) => s + (l.price ?? 0) * (l.off ? -1 : 1), 0));

/** A line with words and no price: not ready to go out. */
export const unpriced = (c: Change): number => c.lines.filter((l) => l.price === null).length;

export const approved = (c: Changes | null): Change[] => (c?.list ?? []).filter((x) => x.status === 'yes');
export const approvedTotal = (c: Changes | null): number => round2(approved(c).reduce((s, x) => s + changePrice(x), 0));
export const waitingTotal = (c: Changes | null): number => round2((c?.list ?? []).reduce((s, x) => s + (x.status === 'sent' ? changePrice(x) : 0), 0));

/** Changes agreed to before this one: what its page adds itself to. */
export const agreedBefore = (all: Changes, c: Change): number =>
  round2(
    all.list.reduce(
      (s, x) => (x.id !== c.id && x.status === 'yes' && (c.status !== 'yes' || (x.answeredOn ?? 0) < (c.answeredOn ?? 0) || (x.answeredOn === c.answeredOn && x.no < c.no)) ? s + changePrice(x) : s),
      0,
    ),
  );

/** An approved or turned-down one stays as it was signed. */
export const isSettled = (c: Change): boolean => c.status === 'yes' || c.status === 'no';

export function withChangeStatus(c: Change, status: ChangeStatus, now: number): Change {
  const { answeredOn: _was, ...rest } = c;
  return status === 'yes' || status === 'no' ? { ...rest, status, answeredOn: c.status === status ? (c.answeredOn ?? now) : now } : { ...rest, status };
}

/** Its line on the invoice. */
export const changeName = (c: Change): string => {
  const what = c.lines.map((l) => l.text.trim()).filter(Boolean).join(', ');
  return `Change order ${c.no}${what ? `: ${what}` : ''}`;
};
