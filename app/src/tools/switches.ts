/**
 * Which tools are on, on this computer. Until accounts (phase 5) this is a
 * local setting: everyone has Paint, and a hidden developer switch on the
 * Tools page turns other built tools on for testing. Changes apply the
 * next time the app starts.
 */
import type { ToolId, TradeTool } from './types';
import { TOOLS } from './registry';

const ON_KEY = 'pt:v1:tools-on';
const DEV_KEY = 'pt:v1:dev-tools';

/** Everyone has these until accounts decide it. */
const ALWAYS_ON: readonly ToolId[] = ['paint'];

function read(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(ON_KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function isAlwaysOn(id: string): boolean {
  return (ALWAYS_ON as readonly string[]).includes(id);
}

/** The built tools that are on, in registry order. */
export function toolsOn(): TradeTool[] {
  const extra = read();
  return TOOLS.filter((t) => isAlwaysOn(t.id) || extra.includes(t.id));
}

export function setToolOn(id: string, on: boolean): void {
  if (isAlwaysOn(id)) return;
  const next = read().filter((x) => x !== id);
  if (on) next.push(id);
  try {
    localStorage.setItem(ON_KEY, JSON.stringify(next));
  } catch {
    /* storage full: the status bar says so */
  }
}

export function devToolsShown(): boolean {
  try {
    return localStorage.getItem(DEV_KEY) === '1';
  } catch {
    return false;
  }
}

export function setDevToolsShown(on: boolean): void {
  try {
    if (on) localStorage.setItem(DEV_KEY, '1');
    else localStorage.removeItem(DEV_KEY);
  } catch {
    /* non-fatal */
  }
}
