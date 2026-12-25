/**
 * The pass: a signed note from the accounts server saying who someone is and
 * which tools they have. It is the server's own sign-in token, with the tools
 * added (supabase/members.sql). The app checks the signature itself, so it
 * works without internet; changing the note breaks the signature.
 *
 * The server only takes the token for an hour, but as a pass it is good for
 * PASS_DAYS from the day it was signed. The app gets a new one whenever it
 * is online (session.ts).
 */
import { AUTH_URL, SIGNING_KEYS } from './server';

export const PASS_DAYS = 30;
const DAY = 86_400_000;

export interface Pass {
  userId: string;
  email: string;
  name: string;
  company: string;
  /** Tool ids, or null when the server didn't say (no limit). */
  tools: string[] | null;
  /** Last day of access as YYYY-MM-DD, or null for no end. */
  endsOn: string | null;
  /** When it was signed (ms). */
  signedAt: number;
}

function bytes(part: string): Uint8Array {
  const b = atob(part.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
}

function json(part: string): Record<string, unknown> {
  const v = JSON.parse(new TextDecoder().decode(bytes(part)));
  if (!v || typeof v !== 'object') throw new Error('not an object');
  return v;
}

/** The pass in a token, or null if it isn't one our server signed. */
export async function readPass(token: string): Promise<Pass | null> {
  try {
    const [head, body, sig, extra] = token.split('.');
    if (!head || !body || !sig || extra !== undefined) return null;
    const h = json(head);
    const key = SIGNING_KEYS.find((k) => k.kid === h.kid);
    if (h.alg !== 'ES256' || !key) return null;
    const algo = { name: 'ECDSA', namedCurve: 'P-256' };
    const pub = await crypto.subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', x: key.x, y: key.y }, algo, false, ['verify']);
    const good = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pub, bytes(sig), new TextEncoder().encode(`${head}.${body}`));
    if (!good) return null;
    const c = json(body);
    if (c.iss !== AUTH_URL || typeof c.sub !== 'string' || typeof c.iat !== 'number') return null;
    const text = (v: unknown) => (typeof v === 'string' ? v : '');
    const about = (c.user_metadata && typeof c.user_metadata === 'object' ? c.user_metadata : {}) as Record<string, unknown>;
    return {
      userId: c.sub,
      email: text(c.email),
      name: text(about.name),
      company: text(about.company),
      tools: Array.isArray(c.app_tools) ? c.app_tools.filter((x): x is string => typeof x === 'string') : null,
      endsOn: text(c.app_ends) || null,
      signedAt: c.iat * 1000,
    };
  } catch {
    return null;
  }
}

/** The day the pass stops working if it can't be renewed (ms). */
export function passRunsOut(p: Pass): number {
  return p.signedAt + PASS_DAYS * DAY;
}

/** Whole days left, 0 on the last one, negative after. */
export function daysLeft(p: Pass, now = Date.now()): number {
  return Math.floor((passRunsOut(p) - now) / DAY);
}

function today(now: number): string {
  const d = new Date(now);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** ok; stale: too long since it was renewed; ended: the access is over, or
 *  there are no tools on the account. */
export function passState(p: Pass, now = Date.now()): 'ok' | 'stale' | 'ended' {
  if ((p.tools && p.tools.length === 0) || (p.endsOn && p.endsOn < today(now))) return 'ended';
  return passRunsOut(p) <= now ? 'stale' : 'ok';
}
