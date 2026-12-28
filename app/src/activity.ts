/**
 * The owner's Activity page: who is testing, inviting people, and what they
 * reported. The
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
/** On the invite list, and never signed in. */
export interface Invited {
  email: string;
  invited: string;
  note: string;
  /** What became of the welcome email. 'unknown': the server didn't say. */
  mail: 'sending' | 'sent' | 'failed' | 'none' | 'unknown';
}
export interface Activity {
  latest: string;
  people: Person[];
  waiting: Invited[];
  reports: FiledReport[];
}

const text = (v: unknown) => (typeof v === 'string' ? v : '');
const when = (v: unknown) => Date.parse(text(v)) || 0;
const rows = (v: unknown) => (Array.isArray(v) ? v : []).filter((x): x is Record<string, unknown> => !!x && typeof x === 'object');

/** The `welcome` column, as supabase/welcome.sql writes it. */
function mailOf(v: unknown): Invited['mail'] {
  if (typeof v !== 'string') return 'unknown';
  if (!v) return 'sending';
  return v.startsWith('sent') ? 'sent' : v.startsWith('failed') ? 'failed' : 'none';
}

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
      waiting: rows(r.waiting).map((w) => ({ email: text(w.email), invited: text(w.invited), note: text(w.note), mail: mailOf(w.welcome) })),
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

/** Enough to catch a slip. The server has the last word. */
export const looksLikeEmail = (v: string) => /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;".]{2,}$/.test(v.trim());

const SAID: Record<string, [ok: boolean, say: (email: string) => string]> = {
  added: [true, (e) => `${e} is on the list. The welcome email is on its way.`],
  back: [true, (e) => `${e} is back on the list. They’ve signed in before, so no email was needed.`],
  again: [true, (e) => `Sending the welcome email to ${e} again.`],
  removed: [true, (e) => `${e} is off the list.`],
  listed: [false, (e) => `${e} is already on the list, below.`],
  member: [false, (e) => `${e} is already a tester.`],
  soon: [false, () => 'It was only just sent. Give it a minute, then try again.'],
  gone: [false, (e) => `${e} isn’t on the list any more.`],
  bad: [false, () => 'That email address doesn’t look right. Check it and try again.'],
};

/** Change the invite list. Adding someone sends them the welcome email. */
export async function changeInvite(job: 'add' | 'again' | 'remove', email: string, about = ''): Promise<{ ok: boolean; say: string }> {
  const address = email.trim().toLowerCase();
  try {
    const r = await callServer('owner_invite', { job, address, about: about.trim() });
    const [ok, say] = SAID[text(r.result)] ?? [false, () => 'That didn’t work. Try again.'];
    return { ok, say: say(address) };
  } catch (e) {
    if (e instanceof AuthError && e.status === 403) return { ok: false, say: 'Only the owner can do that.' };
    if (e instanceof AuthError && e.status === 401) return { ok: false, say: 'Sign in again to do that.' };
    // It may have got there: the list says.
    return { ok: false, say: 'No answer from the server. Check your internet, press Refresh to see if it worked, then try again.' };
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
