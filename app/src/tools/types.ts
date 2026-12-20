/**
 * The Tool Box contract. The core (plans, scales, measuring, projects)
 * talks to a trade tool only through its TradeTool definition, so a new
 * trade plugs in without touching the core or the other tools.
 *
 * Phase 1 grows this one piece at a time, as Paint moves behind it; see
 * TOOLBOX-PLAN.md for the full shape it is heading to.
 */
import type { PaintChoice } from './paint/choices';
import type { Measurement } from '../measure/measureStore';
import type { UnitSystem } from '../measure/units';

export type ToolId = 'paint';

/** How a measure choice is drawn and measured by the core:
 *  'wall'    a run with a height (length × height = an area),
 *  'trim'    a run counted by length only,
 *  'ceiling' a closed shape (area and perimeter). */
export type DrawShape = 'wall' | 'trim' | 'ceiling';

export interface ThemeColor {
  light: string;
  dark: string;
}

/** One thing the Measure tool can draw while this tool is in use. */
export interface MeasureChoiceDef<Id extends string = string> {
  id: Id;
  label: string;
  shape: DrawShape;
  /** Which row of the step bar it sits in (see TradeTool.choiceGroups). */
  group: string;
  color: ThemeColor;
}

export interface ChoiceGroup {
  id: string;
  /** Shown before the group's buttons; none for the main group. */
  label?: string;
  title?: string;
}

/** Every tool's choice ids. The measurement's `purpose` holds one. */
export type MeasureChoice = PaintChoice;

/** Each tool's own fields on a measurement (`m.tools.paint`…), so tools
 *  never collide and a tool's data stays put if it is switched off. */
export interface ToolData {
  paint?: {
    /** Paint code id (PT-1…) from the project's finish schedule. */
    code?: string;
  };
}

export interface ShortcutRow {
  keys: string;
  what: string;
}

/** One counted page of a project, for its dashboard card. */
export interface CardPage {
  items: Measurement[];
  /** Whether doors and windows come off the walls on this page. */
  deduct: boolean;
}

export interface TradeTool {
  id: ToolId;
  name: string;
  /** In display order. Each id is unique across all tools. */
  measureChoices: readonly MeasureChoiceDef<MeasureChoice>[];
  choiceGroups: readonly ChoiceGroup[];
  /** Per-project storage rows this tool keeps, as key prefixes
   *  (`pt:v1:paintcodes:` + project id): copied into job templates. */
  projectKeyPrefixes: readonly string[];
  /** This tool's own keys, listed under "Windows" in the ? list. */
  shortcuts: readonly ShortcutRow[];
  /** A short line for a project's card on the dashboard ("1,234 sq ft
   *  net walls"), from its counted pages; null when there's nothing yet. */
  projectCardLine?(pages: readonly CardPage[], defaultHeightM: number, units: UnitSystem): string | null;
  /** Its parts of a saved job template, in words (keys are the prefixes). */
  describeTemplate?(data: Record<string, string>): string[];
  /** One sentence on what a template keeps for this tool. */
  templateBlurb?: string;
  /** Brings a measurement saved by an older version up to date (moving
   *  this tool's old top-level fields into `m.tools`). Run on load. */
  migrateMeasurement?(m: Measurement): Measurement;
}
