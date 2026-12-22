/**
 * Which tools are on, on this computer. During the beta every tool is open:
 * all are on until someone hides the ones they don't use (Tools page).
 * Accounts decide it later (phase 5). Changes apply the next time the app
 * starts.
 */
import type { ToolId, TradeTool } from './types';
import { TOOLS } from './registry';

/** The tools kept on, once someone has hidden any. */
const ON_KEY = 'pt:v1:tools-on';

/** Can't be hidden: the app falls back to it. */
const ALWAYS_ON: readonly ToolId[] = ['paint'];

/** The saved list, or null when nobody has chosen. */
function read(): string[] | null {
  try {
    const v = JSON.parse(localStorage.getItem(ON_KEY) ?? 'null');
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : null;
  } catch {
    return null;
  }
}

export function isAlwaysOn(id: string): boolean {
  return (ALWAYS_ON as readonly string[]).includes(id);
}

/** The built tools that are on, in registry order. */
export function toolsOn(): TradeTool[] {
  const kept = read();
  return TOOLS.filter((t) => !kept || isAlwaysOn(t.id) || kept.includes(t.id));
}

export function setToolOn(id: string, on: boolean): void {
  if (isAlwaysOn(id)) return;
  const next = toolsOn().map((t) => t.id as string).filter((x) => x !== id);
  if (on) next.push(id);
  try {
    // All on again: back to "nobody has chosen", so tools added later show up.
    if (TOOLS.every((t) => next.includes(t.id))) localStorage.removeItem(ON_KEY);
    else localStorage.setItem(ON_KEY, JSON.stringify(next));
  } catch {
    /* storage full: the status bar says so */
  }
}
