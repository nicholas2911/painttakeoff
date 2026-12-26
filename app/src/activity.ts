/**
 * The owner's Activity page: who is testing and what they reported. The
 * server decides who may see it (supabase/owner.sql); hiding the link here is
 * only tidiness. Nothing it returns is saved on the computer.
 */
import { AuthError, callServer, currentPass } from './auth/session';

export interface Person {
  id: string;
  name: string;
  company: string;
  email: string;
  joined: number;
  used: number;
  /** Last day of access as YYYY-MM-DD, or ''. */
  ends: string;
  discord: string;
  /** Still on the invite list. */
  invited: boolean;
  owner: boolean;
  tools: string[];
}
export interface FiledReport {
  id: number;
  member: string;
  kind: string;
  message: string;
  trade: string;
  place: string;
  version: string;
  sent: number;
  status: string;
  open: boolean;
}
export interface Activity {
  latest: string;
  people: Person[];
  waiting: { email: string; invited: string }[];
  reports: FiledReport[];
}

const text = (v: unknown) => (typeof v === 'string' ? v : '');
const when = (v: unknown) => Date.parse(text(v)) || 0;
const rows = (v: unknown) => (Array.isArray(v) ? v : []).filter((x): x is Record<string, unknown> => !!x && typeof x === 'object');

/** Who the server last said yes to, so Home doesn't flicker. */
let known = '';
/** Who it has answered about: asked once each time the app is opened. */
let asked = '';
export function knownOwner(): boolean {
  return !!known && known === currentPass()?.userId;
}

/** False too when the server can't be asked. */
export async function askOwner(): Promise<boolean> {
  const user = currentPass()?.userId;
  if (!user) return false;
  if (asked === user) return knownOwner();
  try {
    known = (await callServer('am_owner', {})).owner === true ? user : '';
    asked = user;
  } catch {
    /* no internet: as before */
  }
  return knownOwner();
}

export async function loadActivity(): Promise<Activity | { trouble: string; refused?: boolean }> {
  try {
    const r = await callServer('owner_activity', {});
    if (!Array.isArray(r.people)) return { trouble: 'That didn’t load. Try again.' };
    return {
      latest: text(r.latest),
      people: rows(r.people).map((p) => ({
        id: text(p.id),
        name: text(p.name),
        company: text(p.company),
        email: text(p.email),
        joined: when(p.joined),
        used: when(p.used),
        ends: text(p.ends),
        discord: text(p.discord),
        invited: p.invited === true,
        owner: p.owner === true,
        tools: Array.isArray(p.tools) ? p.tools.filter((t): t is string => typeof t === 'string') : [],
      })),
      waiting: rows(r.waiting).map((w) => ({ email: text(w.email), invited: text(w.invited) })),
      reports: rows(r.reports).map((x) => ({
        id: Number(x.id) || 0,
        member: text(x.member),
        kind: text(x.kind),
        message: text(x.message),
        trade: text(x.trade),
        place: text(x.place),
        version: text(x.version),
        sent: when(x.sent),
        status: text(x.status),
        open: x.open === true,
      })),
    };
  } catch (e) {
    if (e instanceof AuthError && e.status === 403) {
      known = '';
      return { trouble: 'This page isn’t open to your account.', refused: true };
    }
    if (e instanceof AuthError && e.status === 401) return { trouble: 'Sign in again to see this.' };
    return { trouble: 'Can’t load this right now. Check your internet and try again.' };
  }
}

const DAY = 86_400_000;
/** Whole calendar days between two times, on this computer's calendar. */
export function daysAgo(then: number, now = Date.now()): number {
  const day = (t: number) => {
    const d = new Date(t);
    return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY;
  };
  return Math.max(0, day(now) - day(then));
}

/** "Today", "Yesterday", "12 days ago", then the date. */
export function ago(then: number, now = Date.now()): string {
  if (!then) return '';
  const n = daysAgo(then, now);
  if (n === 0) return 'Today';
  if (n === 1) return 'Yesterday';
  if (n < 31) return `${n} days ago`;
  return new Date(then).toLocaleDateString('en-CA', { month: 'short', day: 'numeric', year: 'numeric' });
}

/** They can use the app now. */
export function hasAccess(p: Person, now = Date.now()): boolean {
  const d = new Date(now);
  const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return p.invited && p.tools.length > 0 && (!p.ends || p.ends >= today);
}
