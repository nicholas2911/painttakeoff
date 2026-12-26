/**
 * Measure choices, as the core sees them: a measurement's `purpose` holds
 * a choice id (wall, trim, siding…); the tool that defines it says what it
 * is called, how it's drawn and its colour.
 */
import type { Measurement } from './measureStore';
import type { ChoiceGroup, DrawShape, MeasureChoice, MeasureChoiceDef } from '../tools/types';
import { activeTool, choiceDef, toolsInUse } from '../tools/registry';

export type { MeasureChoice } from '../tools/types';

/** A measurement's choice (what it is priced as), or null for rooms,
 *  openings and counts. Old data without a purpose is a wall / ceiling. */
export function choiceOf(m: Measurement): MeasureChoice | null {
  if (m.kind === 'length') return m.purpose ?? 'wall';
  if (m.kind === 'ceiling') return m.purpose ?? 'ceiling';
  return null;
}

/** Whether a tool prices this measurement. Rooms, openings and counts are
 *  every tool's; a wall, floor or siding run only the tools that list its
 *  choice — so Paint never prices a floor as a ceiling, nor Flooring a
 *  wall. */
export function toolKnows(tool: { measureChoices: readonly { id: string }[] }, m: Measurement): boolean {
  const c = choiceOf(m);
  return c === null || tool.measureChoices.some((x) => x.id === c);
}

/** Whether doors and windows can come off this measurement: walls, rooms,
 *  and wall faces traced as shapes. */
export function takesOpenings(m: Measurement): boolean {
  if (m.kind === 'area') return true;
  const c = choiceOf(m);
  return c !== null && (shapeOf(c) === 'wall' || !!choiceDef(c)?.openings);
}

/** A page's measurements as one tool sees them: what it prices, plus every
 *  opening. A door placed on something the tool doesn't price (siding, for
 *  Walls & Ceilings) is still a door, but takes nothing off its walls. The
 *  same goes for a room whose walls are drawn on their own: it has a floor,
 *  but no walls to price twice. */
export function itemsFor(tool: { measureChoices: readonly { id: string }[] }, all: readonly Measurement[]): Measurement[] {
  const bare = new Set(all.filter((m) => m.kind === 'area' && m.wallsOff).map((m) => m.id));
  const items = !bare.size
    ? all
    : all.map((m) =>
        m.kind === 'area' && m.wallsOff
          ? { ...m, wallHeightM: 0, wallAreaM2: 0 }
          : m.kind === 'opening' && m.assignedTo && bare.has(m.assignedTo)
            ? { ...m, sfM2: 0 }
            : m,
      );
  const others = new Set(items.filter((m) => !toolKnows(tool, m)).map((m) => m.id));
  if (!others.size) return [...items];
  return items
    .filter((m) => !others.has(m.id))
    .map((m) => (m.kind === 'opening' && m.assignedTo && others.has(m.assignedTo) ? { ...m, sfM2: 0 } : m));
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

/** The labelled choice groups of every tool in use (Paint: Outside). Each
 *  gets its own section and filter chip in the measurement list, whichever
 *  tab is showing: the list is the project's, not one tool's. */
export function listSections(): readonly ChoiceGroup[] {
  const seen = new Set<string>();
  return toolsInUse()
    .flatMap((t) => t.choiceGroups)
    .filter((g) => g.label && !seen.has(g.id) && (seen.add(g.id), true));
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
  const list =
    m.kind === 'length'
      ? measureChoices().filter((c) => c.shape !== 'ceiling').map((c) => c.id)
      : m.kind === 'ceiling'
        ? measureChoices().filter((c) => c.shape === 'ceiling').map((c) => c.id)
        : [];
  // Another tab's choice (Trim on Walls & Ceilings) still shows as what
  // it is now.
  const own = choiceOf(m);
  return own && list.length && !list.includes(own) ? [...list, own] : list;
}
