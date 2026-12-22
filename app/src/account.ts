/**
 * Who is signed in on this computer. Beta: nothing is checked and nothing is
 * sent anywhere. Whatever is typed is kept, and the app stays signed in until
 * Sign out. There is no password on purpose: nothing would check it, and it
 * would sit here in plain text. Real accounts (phase 5) replace this file.
 */
export interface Account {
  email: string;
  name: string;
  company: string;
}

const KEY = 'pt:v1:account';
/** What was typed last time, to fill the page in after Sign out. */
const LAST_KEY = 'pt:v1:account-last';

export const EMPTY_ACCOUNT: Account = { email: '', name: '', company: '' };

function read(key: string): Account | null {
  try {
    const v = JSON.parse(localStorage.getItem(key) ?? 'null');
    if (!v || typeof v !== 'object') return null;
    const text = (x: unknown) => (typeof x === 'string' ? x : '');
    return { email: text(v.email), name: text(v.name), company: text(v.company) };
  } catch {
    return null;
  }
}

export function loadAccount(): Account | null {
  return read(KEY);
}

export function lastAccount(): Account {
  return read(LAST_KEY) ?? EMPTY_ACCOUNT;
}

export function signIn(a: Account): Account {
  const clean = { email: a.email.trim(), name: a.name.trim(), company: a.company.trim() };
  try {
    localStorage.setItem(KEY, JSON.stringify(clean));
    localStorage.setItem(LAST_KEY, JSON.stringify(clean));
  } catch {
    /* storage full: signed in for this run, asked again next time */
  }
  return clean;
}

/** Projects, prices and everything else stay on the computer. */
export function signOut(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* non-fatal */
  }
}
