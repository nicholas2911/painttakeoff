/**
 * Signing in with an emailed code, and keeping the pass fresh.
 *
 * Nothing here holds the app up: the saved pass is read once before the app
 * starts (no internet needed), and renewing happens in the background. A
 * failed renewal changes nothing; the pass simply keeps its own date.
 */
import { AUTH_KEY, AUTH_URL, REST_URL } from './server';
import { readPass, type Pass } from './pass';

/** Not under `pt:v1:`, so a project backup can never carry a sign-in. */
const KEY = 'pt:session';
const TIMEOUT_MS = 15_000;
/** Don't ask for a new pass more often than this. */
const FRESH_MS = 60 * 60 * 1000;

interface Saved {
  access: string;
  /** Gets the next pass. Null once the server has turned it down. */
  refresh: string | null;
}

let saved: Saved | null = null;
let pass: Pass | null = null;

export function currentPass(): Pass | null {
  return pass;
}

/** The server no longer renews this sign-in: a new code is needed. */
export function needsNewCode(): boolean {
  return !!saved && !saved.refresh;
}

function store(next: Saved | null, nextPass: Pass | null) {
  saved = next;
  pass = nextPass;
  try {
    if (next) localStorage.setItem(KEY, JSON.stringify(next));
    else localStorage.removeItem(KEY);
    window.painttakeoff?.flushSaves?.();
  } catch {
    /* storage full: signed in for this run */
  }
}

/** Read the saved pass. Runs once, before the app loads. */
export async function startSession(): Promise<void> {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (!v || typeof v.access !== 'string') return;
    const p = await readPass(v.access);
    if (!p) return;
    saved = { access: v.access, refresh: typeof v.refresh === 'string' ? v.refresh : null };
    pass = p;
  } catch {
    /* damaged: ask again */
  }
}

/** Why a request failed. `server`: not something the person did (no
 *  internet, or our side is down or busy). */
export class AuthError extends Error {
  constructor(
    message: string,
    readonly server: boolean,
    readonly code = '',
    readonly status = 0,
  ) {
    super(message);
  }
}

const NOT_INVITED = 'not_invited';
const OFFLINE = 'Can’t reach the sign-in service. Check your internet and try again.';

async function ask(path: string, body: unknown, access?: string, method = 'POST', base = AUTH_URL): Promise<Record<string, unknown>> {
  const stop = new AbortController();
  const timer = window.setTimeout(() => stop.abort(), TIMEOUT_MS);
  let status = 0;
  let data: Record<string, unknown> | null = null;
  try {
    const r = await fetch(base + path, {
      method,
      headers: {
        apikey: AUTH_KEY,
        'Content-Type': 'application/json',
        ...(access ? { Authorization: `Bearer ${access}` } : {}),
      },
      body: JSON.stringify(body),
      signal: stop.signal,
      cache: 'no-store',
      credentials: 'omit',
    });
    status = r.status;
    const t = await r.text();
    // Signing out answers with nothing. Anything else that isn't an object
    // (a hotel Wi-Fi page, say) isn't our server.
    const v = t ? JSON.parse(t) : {};
    if (v && typeof v === 'object') data = v;
  } catch {
    /* handled below */
  } finally {
    window.clearTimeout(timer);
  }
  if (!data) throw new AuthError(OFFLINE, true, '', status);
  if (status >= 200 && status < 300) return data;
  // Our own answer for an email that isn't on the invite list (members.sql).
  const uninvited = String(data.msg ?? data.message ?? '').includes(NOT_INVITED);
  const code = uninvited ? NOT_INVITED : String(data.error_code ?? data.code ?? '');
  throw new AuthError(plain(code, status), status >= 500 || status === 429 || code === 'email_address_not_authorized', code, status);
}

function plain(code: string, status: number): string {
  if (code === NOT_INVITED) return 'This email isn’t on the beta’s invite list. Use the one you were invited with, or ask whoever sent you the app to add it.';
  if (code === 'otp_expired') return 'That code isn’t right, or it’s too old. Check it, or send a new one.';
  if (code === 'over_email_send_rate_limit') return 'Too many codes were sent. Wait a few minutes, then try again.';
  if (code === 'email_address_invalid' || code === 'validation_failed') return 'That email address doesn’t look right. Check it and try again.';
  if (code === 'email_address_not_authorized') return 'Codes can’t be sent to this address yet.';
  if (code === 'signup_disabled' || code === 'otp_disabled') return 'There’s no account for this email.';
  if (code === 'user_banned') return 'This account is turned off.';
  if (status === 429) return 'Too many tries. Wait a few minutes, then try again.';
  if (status >= 500) return 'The sign-in service has a problem right now. Try again in a few minutes.';
  return 'That didn’t work. Try again.';
}

/** Email someone a sign-in code. */
export async function sendCode(email: string, name: string, company: string): Promise<void> {
  await ask('/otp', { email, create_user: true, data: { name, company } });
}

async function take(r: Record<string, unknown>): Promise<Pass | null> {
  if (typeof r.access_token !== 'string' || typeof r.refresh_token !== 'string') return null;
  const p = await readPass(r.access_token);
  if (p) store({ access: r.access_token, refresh: r.refresh_token }, p);
  // Signed with a key this version doesn't know: keep the pass we have, but
  // the old refresh code is used up.
  else if (saved) store({ ...saved, refresh: r.refresh_token }, pass);
  return p;
}

/** Sign in with the emailed code. */
export async function checkCode(email: string, code: string, name: string, company: string): Promise<Pass> {
  const r = await ask('/verify', { type: 'email', email, token: code.replace(/\s/g, '') });
  const p = await take(r);
  if (!p) throw new AuthError('This version of the app is too old to sign in. Get the latest one and try again.', true);
  // The name and company only go in with a first sign-up; later changes
  // are sent on their own, and it doesn't matter if this one is lost.
  if ((name && name !== p.name) || (company && company !== p.company)) {
    void ask('/user', { data: { name: name || p.name, company: company || p.company } }, saved?.access, 'PUT').catch(() => {});
  }
  return p;
}

/** The server's answers that mean this sign-in is over, not just "try later". */
const OVER = new Set(['refresh_token_not_found', 'refresh_token_already_used', 'session_not_found', 'session_expired', 'user_not_found', 'user_banned', 'validation_failed']);

let renewing: Promise<boolean> | null = null;
let onRenew: ((before: string[] | null, after: string[] | null) => void) | null = null;
/** Told the tools before and after each new pass. */
export function whenRenewed(cb: typeof onRenew): void {
  onRenew = cb;
}

/** Get a new pass if this one is over an hour old (or `now`). True when it
 *  came. Never throws. */
export function renew(now = false): Promise<boolean> {
  if (renewing) return renewing;
  const s = saved;
  if (!s?.refresh || !pass || (!now && Date.now() - pass.signedAt < FRESH_MS)) return Promise.resolve(false);
  renewing = ask('/token?grant_type=refresh_token', { refresh_token: s.refresh })
    // Signed out, or in as someone else, while this was on its way.
    .then(async (r) => {
      if (saved !== s) return false;
      const before = pass?.tools ?? null;
      const p = await take(r);
      if (p) onRenew?.(before, p.tools);
      return !!p;
    })
    .catch((e) => {
      if (saved === s && e instanceof AuthError && OVER.has(e.code)) store({ ...s, refresh: null }, pass);
      return false;
    })
    .finally(() => {
      renewing = null;
    });
  return renewing;
}

/** The server takes a pass for an hour; get a new one a little before. */
const USABLE_MS = 55 * 60 * 1000;

/** Call one of the database functions open to signed-in people. */
export async function callServer(fn: string, body: unknown): Promise<Record<string, unknown>> {
  if (pass && Date.now() - pass.signedAt > USABLE_MS) await renew(true);
  const go = () => {
    if (!saved) throw new AuthError('Sign in first.', false, 'signed_out', 401);
    return ask(`/rpc/${fn}`, body, saved.access, 'POST', REST_URL);
  };
  try {
    return await go();
  } catch (e) {
    // Too old after all (this computer's clock may be off).
    if (e instanceof AuthError && e.status === 401 && (await renew(true))) return go();
    throw e;
  }
}

export function endSession(): void {
  const access = saved?.access;
  store(null, null);
  if (access) void ask('/logout?scope=local', {}, access).catch(() => {});
}
