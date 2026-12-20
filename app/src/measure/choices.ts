/**
 * Measure choices, as the core sees them: a measurement's `purpose` holds
 * a choice id (wall, trim, siding…); the tool that defines it says what it
 * is called, how it's drawn and its colour.
 */
import type { Measurement } from './measureStore';
import type { ChoiceGroup, DrawShape, MeasureChoice, MeasureChoiceDef } from '../tools/types';
import { activeTool, choiceDef } from '../tools/registry';

export type { MeasureChoice } from '../tools/types';

/** A measurement's choice (what it is priced as), or null for rooms,
 *  openings and counts. Old data without a purpose is a wall / ceiling. */
export function choiceOf(m: Measurement): MeasureChoice | null {
  if (m.kind === 'length') return m.purpose ?? 'wall';
  if (m.kind === 'ceiling') return m.purpose === 'deck' ? 'deck' : 'ceiling';
  return null;
}

export function choiceName(id: MeasureChoice): string {
  return choiceDef(id)?.label ?? id;
}

/** How a choice is drawn: a run with a height, a run, or a closed shape. */
export function shapeOf(id: MeasureChoice): DrawShape {
  return choiceDef(id)?.shape ?? 'wall';
}

/** The active tool's choices, in step-bar order. */
export function measureChoices(): readonly MeasureChoiceDef<MeasureChoice>[] {
  return activeTool().measureChoices;
}

/** The active tool's labelled choice groups (Paint: Outside). Each gets
 *  its own section and filter chip in the measurement list. */
export function listSections(): readonly ChoiceGroup[] {
  return activeTool().choiceGroups.filter((g) => g.label);
}

/** The labelled group a measurement belongs to, or null for the main one
 *  (and for rooms, openings and counts). */
export function sectionOf(m: Measurement): ChoiceGroup | null {
  const c = choiceOf(m);
  const g = c ? choiceDef(c)?.group : undefined;
  return (g && listSections().find((s) => s.id === g)) || null;
}

/** What an existing measurement can be switched to ("Priced as"): runs
 *  become other runs, shapes other shapes. */
export function choicesFor(m: Measurement): MeasureChoice[] {
  if (m.kind === 'length') return measureChoices().filter((c) => c.shape !== 'ceiling').map((c) => c.id);
  if (m.kind === 'ceiling') return measureChoices().filter((c) => c.shape === 'ceiling').map((c) => c.id);
  return [];
}
