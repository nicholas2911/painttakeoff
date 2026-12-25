/**
 * Which tools are on, on this computer: the ones on the person's account
 * (their pass), less any they hid on the Tools page. Without a pass every
 * tool is open while the beta is. Changes apply the next time the app
 * starts.
 */
import type { TradeTool } from './types';
import { TOOLS } from './registry';
import { currentPass } from '../auth/session';

/** The tools kept on, once someone has hidden any. */
const ON_KEY = 'pt:v1:tools-on';

/** The saved list, or null when nobody has chosen. */
function read(): string[] | null {
  try {
    const v = JSON.parse(localStorage.getItem(ON_KEY) ?? 'null');
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : null;
  } catch {
    return null;
  }
}

function write(ids: string[] | null) {
  try {
    if (ids) localStorage.setItem(ON_KEY, JSON.stringify(ids));
    else localStorage.removeItem(ON_KEY);
  } catch {
    /* storage full: the status bar says so */
  }
}

/** The tools on this account, in registry order. Never empty: the app needs
 *  one to run (an account with none is stopped at the sign-in page). */
export function toolsAllowed(): TradeTool[] {
  const mine = currentPass()?.tools;
  const list = mine ? TOOLS.filter((t) => mine.includes(t.id)) : [...TOOLS];
  return list.length ? list : [TOOLS[0]];
}

/** The first tool can't be hidden (Paint, for those who have it): the app
 *  falls back to it. */
export function isAlwaysOn(id: string): boolean {
  return toolsAllowed()[0].id === id;
}

/** The tools that are on, in registry order. */
export function toolsOn(): TradeTool[] {
  const kept = read();
  return toolsAllowed().filter((t) => !kept || isAlwaysOn(t.id) || kept.includes(t.id));
}

export function setToolOn(id: string, on: boolean): void {
  if (isAlwaysOn(id)) return;
  const next = toolsOn().map((t) => t.id as string).filter((x) => x !== id);
  if (on) next.push(id);
  // All on again: back to "nobody has chosen", so tools added later show up.
  write(toolsAllowed().every((t) => next.includes(t.id)) ? null : next);
}

/** Tools just added to the account show up even for someone who has hidden
 *  others. */
export function showNewTools(before: string[] | null, after: string[] | null): void {
  const kept = read();
  if (!kept || !before || !after) return;
  const added = after.filter((id) => !before.includes(id) && !kept.includes(id));
  if (added.length) write([...kept, ...added]);
}
