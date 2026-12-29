/**
 * The Tool Box contract. The core (plans, scales, measuring, projects)
 * talks to a trade tool only through its TradeTool definition, so a new
 * trade plugs in without touching the core or the other tools.
 *
 * Phase 1 grows this one piece at a time, as Paint moves behind it; see
 * TOOLBOX-PLAN.md for the full shape it is heading to.
 */
import type { CostPlan } from './shared/jobCost';
import type { OrderItem } from './shared/orderList';
import type { ReactNode } from 'react';
import type { PaintChoice } from './paint/choices';
import type { FlooringChoice } from './flooring/choices';
import type { GcChoice } from './gc/choices';
import type { ExteriorChoice } from './exterior/choices';
import type { ElectricalChoice } from './electrical/choices';
import type { PlumbingChoice } from './plumbing/choices';
import type { ConcreteChoice } from './concrete/choices';
import type { HvacChoice } from './hvac/choices';
import type { CountMeasurement, Measurement } from '../measure/measureStore';
import type { UnitSystem } from '../measure/units';
import type { LoadedPlan } from '../pdf/pdfDocument';
import type { ProjectMeta } from '../pdf/projectStore';
import type { BusinessProfile, Province } from '../invoice/business';
import type { InvoiceLine } from '../invoice/invoiceModel';
import type { Prices } from './shared/prices';

export type ToolId = 'paint' | 'walls' | 'flooring' | 'gc' | 'exterior' | 'electrical' | 'plumbing' | 'concrete' | 'hvac';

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
  /** A closed shape that is a wall face (a gable): doors and windows can
   *  come off it. Runs with a height always take them. */
  openings?: boolean;
  /** How to draw it, for the step bar (the core has words for its own). */
  hint?: string;
}

export interface ChoiceGroup {
  id: string;
  /** Shown before the group's buttons; none for the main group. */
  label?: string;
  title?: string;
}

/** Every tool's choice ids. The measurement's `purpose` holds one. */
export type MeasureChoice = PaintChoice | FlooringChoice | GcChoice | ExteriorChoice | ElectricalChoice | PlumbingChoice | ConcreteChoice | HvacChoice;

/** Each tool's own fields on a measurement (`m.tools.paint`…), so tools
 *  never collide and a tool's data stays put if it is switched off. */
export interface ToolData {
  paint?: {
    /** Paint code id (PT-1…) from the project's finish schedule. */
    code?: string;
  };
  walls?: {
    /** Wall type id (A, B…) for a wall run or a room's walls. */
    type?: string;
    /** Ceiling type id for a ceiling, or a room's ceiling (rooms have
     *  none unless one is picked). */
    ceiling?: string;
  };
  flooring?: {
    /** Floor finish code id (LVP-1, T-1…) for a room, floor or tile wall;
     *  'none' leaves a room out of the flooring job. */
    code?: string;
  };
  exterior?: {
    /** Siding or roofing product id (S-1, R-1…); 'none' leaves it out. */
    product?: string;
    /** Roof pitch, inches of rise per 12 of run, on a slope or a roof edge.
     *  Absent = the job's usual pitch (an edge: the slope it touches). */
    pitch?: number;
  };
  electrical?: {
    /** What a symbol count is: a device id from the job; 'none' = not
     *  electrical work. */
    device?: string;
    /** Wire or conduit id on a run (W-1…); 'none' leaves it out. */
    wire?: string;
    /** Home runs and feeders: the breaker they land on ('none' = none). */
    breaker?: string;
    /** Circuits sharing one home run line (absent = 1). */
    circuits?: number;
  };
  plumbing?: {
    /** What a symbol count is: a fixture id from the job; 'none' = not
     *  plumbing. */
    fixture?: string;
    /** Pipe id on a run (P-1…); 'none' leaves it out. */
    pipe?: string;
    /** A cold water run with a hot line beside it. */
    hot?: boolean;
  };
  concrete?: {
    /** Type id from the job's schedules (footing, wall, slab, block…), or
     *  for a symbol count its pad or pier; 'none' leaves it out. */
    type?: string;
  };
  hvac?: {
    /** What a symbol count is: an item id from the job; 'none' = not HVAC. */
    item?: string;
    /** A duct run's size in inches: [across] round, [width, height]
     *  rectangular. Absent = the job's usual size for that kind. */
    size?: readonly number[];
    /** Its insulation ('none', 'wrap', 'liner'), when not the kind's own. */
    insul?: string;
    /** Pipe id on a pipe run. */
    pipe?: string;
    /** A heating or chilled water run traced once for supply and return. */
    pair?: boolean;
    /** Leaves a run out of the HVAC job. */
    out?: boolean;
  };
}

export interface ShortcutRow {
  keys: string;
  what: string;
}

/** A measured page of the open project, as tools see it. */
export interface ToolPage {
  pageNum: number;
  items: Measurement[];
  defaultHeightM: number;
  /** Whether doors and windows come off the walls on this page. */
  deduct: boolean;
  /** Only what's in this unit on the page. A page or part that is there
   *  many times is in the list that many times (see areas.ts). */
  part?: string;
}

/** Another tool's price for the open job, as a roll-up tool sees it. */
export interface TradePrice {
  id: ToolId;
  name: string;
  /** Before tax, that tool's own markup included. Null: something is
   *  measured, but the user's own prices aren't all in yet. */
  price: number | null;
  /** Opens that tool's main window (its questions, while it needs prices). */
  open(): void;
  /** What the price covers, in the words its invoice uses. */
  parts(): string[];
  /** Its price for only these pages. */
  priceFor(pages: readonly ToolPage[]): number | null;
}

/** What the core gives a tool while a project is open. */
export interface ToolHost {
  /** The other tools in use and their live prices; empty unless the tool
   *  rolls them up (TradeTool.rollsUp). */
  trades: readonly TradePrice[];
  plan: LoadedPlan | null;
  currentProject: ProjectMeta | null;
  /** The project's measured pages (removed pages left out). */
  quotePages: ToolPage[];
  /** The page on screen, for the totals bar. */
  pageMeasurements: Measurement[];
  defaultHeightM: number;
  deduct: boolean;
  units: UnitSystem;
  pageLabelOf(n: number): string;
  business: BusinessProfile;
  onBusinessChange(b: BusinessProfile): void;
  /** Where the job is (sales tax goes by it): the project's own, else your
   *  business's province. */
  jobProvince: Province;
  onJobProvince(p: Province): void;
  showToast(msg: string): void;
  /** Print the window on top to a PDF named after the project. */
  saveDocPdf(suffix: string, what: string): Promise<void>;
  /** Open the project's invoice (core); the tool closes its own window first. */
  onCreateInvoice(): void;
  /** Change one measurement on the page on screen. */
  editMeasurement(id: string, edit: (m: Measurement) => Measurement): void;
}

/** What a tool gives back to the core, every render. Its hook is listed
 *  in tools/sessions.ts, not on TradeTool, so the light definition loads
 *  without the tool's windows (unit tests, core helpers). */
export interface ToolSession {
  /** Its main window (Paint: the quote) and its settings (Paint: Price Book). */
  openMain(): void;
  closeMain(): void;
  openSettings(): void;
  /** Its own keys (lower-case letter → action), listed in `shortcuts`. */
  keys: Readonly<Record<string, () => void>>;
  /** Whether counted doors and windows are priced (the Count card says so). */
  countsPriced: boolean;
  /** The totals bar's parts for the page on screen and the whole job,
   *  already worded in the user's units ("walls 1,024 sq ft"). */
  pageBar: string[];
  jobBar: string[];
  /** The job's price, add-ons included. Null while it needs a price the
   *  user hasn't given: our own numbers never count. */
  jobPrice: number | null;
  /** The same for only some of the job's pages, for a price by floor or
   *  unit. Costs a job has once are in it, even for no pages. */
  priceFor(pages: readonly ToolPage[]): number | null;
  /** What it still needs from the user, and the windows that ask. */
  prices: Pick<Prices, 'needs' | 'basicsMissing' | 'basics' | 'buys' | 'takePrices'>;
  /** Invoice lines for the job as it stands; none without a price. */
  buildInvoiceLines(): InvoiceLine[];
  /** What the job is priced to cost, to put the real cost next to; null
   *  without a price. */
  costPlan(): CostPlan | null;
  /** What to order from a supplier: no prices in it. */
  orderItems(): OrderItem[];
  /** The owner pays no sales tax on this job. */
  taxExempt?: boolean;
  /** Its bits in the measurement list and right-click menu. */
  rowExtra(m: Measurement): ReactNode;
  panelExtra: ReactNode;
  sectionNote(sectionId: string, rows: Measurement[], all: Measurement[]): string;
  menuExtra(m: Measurement, act: (f: () => void) => () => void): ReactNode;
  /** For a tool with `ownCounts`: what a symbol count is priced as, for the
   *  Count card (the list uses rowExtra), and its colour on the plan. */
  countPicker?(m: CountMeasurement): ReactNode;
  countColor?(m: CountMeasurement): ThemeColor | undefined;
  /** Its windows, drawn over the workspace. */
  windows: ReactNode;
}

/** One counted page of a project, for its dashboard card. */
export interface CardPage {
  items: Measurement[];
  /** Whether doors and windows come off the walls on this page. */
  deduct: boolean;
}

export interface TradeTool {
  id: ToolId;
  /** Where its price book is saved, for every job. */
  bookKey: string;
  name: string;
  /** For its tab when many tools are on. */
  shortName?: string;
  /** One line on what it does (Home, the Tools page, the welcome screen). */
  blurb: string;
  /** How to start measuring for it, shown beside its choices when its tab
   *  is clicked. */
  startHint: string;
  /** Its main window's toolbar button and tooltip (Paint: "Quote"). */
  mainLabel: string;
  mainTitle: string;
  /** Its settings button's tooltip (Paint: the Price Book). */
  settingsTitle: string;
  /** Whether it prices symbol counts as doors and windows (the Count card
   *  only talks about pricing them when it does). */
  pricesCounts: boolean;
  /** Prices symbol counts as its own things (Electrical: devices,
   *  Plumbing: fixtures, Concrete: pads, HVAC: equipment and diffusers), so
   *  the Count card, the list and the menu show its picker, not doors and
   *  windows. */
  ownCounts?: boolean;
  /** Prices the job from the other tools' prices (General Contractor): its
   *  session runs after theirs and gets them in ToolHost.trades. */
  rollsUp?: boolean;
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
  /** A per-project row as a job template should keep it, when part of it
   *  belongs to the one job only (a sub's quoted price). */
  forTemplate?(prefix: string, value: string): string;
  /** Its parts of a saved job template, in words (keys are the prefixes). */
  describeTemplate?(data: Record<string, string>): string[];
  /** One sentence on what a template keeps for this tool. */
  templateBlurb?: string;
  /** Brings a measurement saved by an older version up to date (moving
   *  this tool's old top-level fields into `m.tools`). Run on load. */
  migrateMeasurement?(m: Measurement): Measurement;
}
