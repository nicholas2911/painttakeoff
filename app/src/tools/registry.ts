/**
 * The tools this copy of the app has, which of them are in use this run,
 * and which one the workspace is showing (its tab).
 *
 * Which tools are on comes from tools/switches.ts (a local setting until
 * accounts, phase 5). App reads it once at start-up and hands it here, so
 * the list never changes while the app runs: each tool's session hook is
 * called every render, and hooks can't come and go.
 */
import type { MeasureChoice, MeasureChoiceDef, ToolId, TradeTool } from './types';
import { paintTool } from './paint';
import { wallsTool } from './walls';
import { flooringTool } from './flooring';
import { gcTool } from './gc';
import { exteriorTool } from './exterior';
import { electricalTool } from './electrical';
import { plumbingTool } from './plumbing';
import { concreteTool } from './concrete';
import { hvacTool } from './hvac';

/** Every built tool, in build order. */
export const TOOLS: readonly TradeTool[] = [paintTool, wallsTool, flooringTool, gcTool, exteriorTool, electricalTool, plumbingTool, concreteTool, hvacTool];

export function hasTool(id: ToolId): boolean {
  return TOOLS.some((t) => t.id === id);
}

let inUse: readonly TradeTool[] = [paintTool];
let active: TradeTool = paintTool;

/** The tools switched on for this run (App, once, at start-up). */
export function setToolsInUse(list: readonly TradeTool[]): void {
  inUse = list.length ? list : [paintTool];
  if (!inUse.includes(active)) active = inUse[0];
}

export function toolsInUse(): readonly TradeTool[] {
  return inUse;
}

/** Show a tool's tab. Ignored for a tool that isn't in use. */
export function setActiveTool(id: string): void {
  const t = inUse.find((x) => x.id === id);
  if (t) active = t;
}

/** The tool the workspace is showing: its choices, buttons and totals. */
export function activeTool(): TradeTool {
  return active;
}

// Tools share the core choices (a wall is a wall to every trade), so the
// same id can appear in several tools: keep the first definition.
const CHOICES = new Map<string, MeasureChoiceDef<MeasureChoice>>();
for (const t of TOOLS) for (const c of t.measureChoices) if (!CHOICES.has(c.id)) CHOICES.set(c.id, c);

/** A measure choice by id, from whichever tool defines it. */
export function choiceDef(id: string): MeasureChoiceDef<MeasureChoice> | undefined {
  return CHOICES.get(id);
}
