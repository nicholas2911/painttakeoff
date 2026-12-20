/**
 * The tools this copy of the app has. Phase 1: Paint only, always on.
 * Phase 2 adds the Tool Box shell and a local on/off switch per tool;
 * accounts decide it in phase 5.
 */
import type { MeasureChoice, MeasureChoiceDef, ToolId, TradeTool } from './types';
import { paintTool } from './paint';

export const TOOLS: readonly TradeTool[] = [paintTool];

export function hasTool(id: ToolId): boolean {
  return TOOLS.some((t) => t.id === id);
}

/** The tool the workspace is showing. One tool for now. */
export function activeTool(): TradeTool {
  return TOOLS[0];
}

const CHOICES = new Map<string, MeasureChoiceDef<MeasureChoice>>(
  TOOLS.flatMap((t) => t.measureChoices.map((c) => [c.id, c] as const)),
);

/** A measure choice by id, from whichever tool defines it. */
export function choiceDef(id: string): MeasureChoiceDef<MeasureChoice> | undefined {
  return CHOICES.get(id);
}
