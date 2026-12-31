import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { changedPlan, destroyPlan, drawSmall, loadProjectPlan, openPdfFile, planFrom, whyNotOpened, type LoadedPlan } from './pdf/pdfDocument';
import { addPdfs, createProject, markFor, numberFiles, removePdf, swapPdf, type Picked } from './pdf/projectChanges';
import { filesOf, nextFreePage, pagesOf, planSwap, type SwapPlan } from './pdf/planFiles';
import { sheetOf } from './pdf/sheetNumbers';
import {
  areaAt,
  loadScales,
  loadUnits,
  saveScale,
  pointsPerMeterAt,
  saveUnits,
  type PageScale,
  type ScaleMap,
} from './measure/scaleStore';
import { formatRatio, pointsPerMeterFromRatio } from './measure/presets';
import { formatLength, pointDistance, type UnitSystem } from './measure/units';
import {
  loadMeasurements,
  loadPanelOpen,
  loadDefaultWallHeight,
  loadOpeningSizes,
  loadDeductOpenings,
  loadScratchMeasurements,
  loadScratchOpacity,
  newId,
  saveMeasurements,
  saveDefaultWallHeight,
  saveOpeningSizes,
  saveDeductOpenings,
  savePanelOpen,
  saveScratchMeasurements,
  saveScratchOpacity,
  type AreaMeasurement,
  type Measurement,
  type MeasurementMap,
  type OpeningSizes,
  type OpeningType,
  type CountAs,
  type CountMeasurement,
  type RunPurpose,
  type ShapePurpose,
} from './measure/measureStore';
import {
  loadPageProps,
  savePageProps,
  pageLabel,
  pageRotation,
  type PagePropsMap,
  type PageRotation,
} from './measure/pageProps';
import { loadPresets, savePresets, MAX_PRESETS, type ToolPreset } from './measure/toolPresets';
import { findTextAt, plausibleDimension } from './pdf/dimensions';
import { readPageLines, readSheetScale, scaleNotesWithPos, scaleRatiosOnSheet, type SheetScale, type TextLine } from './pdf/scaleNotes';
import ScaleAreaCard, { type DraftDimCheck, type ScaleAreaDraft } from './components/ScaleAreaCard';
import { judgeScale, readDimensions, type DimMeasure } from './pdf/dimensionCheck';
import { LOW_DPI, readScanInfo, type ScanInfo } from './pdf/scanCheck';
import { areaLabelsFromLines, printedAreaInRoom, type AreaLabel } from './pdf/areaLabels';
import { roomNameInRoom } from './pdf/roomNames';
import { copyMeasurements } from './measure/copyPages';
import {
  floodFillFromBarrier,
  maskPixelCount,
  maskToCanvas,
  polygonToMask,
  type FillMask,
} from './measure/floodfill';
import { prepareRoomFinder, roomNumbers, type RoomFinder } from './measure/quickArea';
import type { PagePoint, ToolMode, UpdateState, ViewTransform } from './types';
import pkg from '../package.json';
import Toolbar from './components/Toolbar';
import { useEscape } from './useEscape';
import { localDay } from './dates';
import OverlayBar from './components/OverlayBar';
import TitleBar from './components/TitleBar';
import Tutorial from './tour/Tutorial';
import { saveTour, tourParts } from './tour/parts';
import { rememberSample, sampleFile, SAMPLE_NAME, sampleProject } from './tour/sample';
import Welcome from './components/Welcome';
import ReportModal from './components/ReportForm';
import { flushReports } from './reports';
import ToolsPage from './components/ToolsPage';
import ActivityPage from './components/ActivityPage';
import Viewer, { type ViewerHandle, type PageRaster } from './components/Viewer';
import StepBar from './components/StepBar';
import Dashboard from './components/Dashboard';
import NewProjectModal from './components/NewProjectModal';
import PagePickerModal from './components/PagePickerModal';
import PlansModal, { DroppedModal, SwapModal } from './components/PlansModal';
import ProjectSwitcher from './components/ProjectSwitcher';
import MeasurementsPanel, { formatArea } from './components/MeasurementsPanel';
import {
  deleteProject,
  deleteProjectData,
  knownThumbs,
  loadProjects,
  moveThumbs,
  newId as newProjectId,
  readThumbs,
  recentFirst,
  saveProjects,
  saveThumbs,
  type ProjectMeta,
} from './pdf/projectStore';
import QuickAreaCard, { conventionAreas, matchConvention, roomToCheck, sheetConvention, type AreaConvention, type QaValues } from './components/QuickAreaCard';
import CountCard from './components/CountCard';
import { COUNT_ALIKE_MAX, COUNT_DEFAULT_STEP, COUNT_STEPS, CountSheet, countSymbol, onOneDrawing, countSymbolOn, type CountExample } from './pdf/countSymbols';
import { readRoomPlan } from './pdf/wallPicture';
import { followCount } from './measure/foundCounts';
import OpeningPopover from './components/OpeningPopover';
import { agreedPrice, keepsPrices, sentBid, unsentBid, type BidInfo } from './bids';
import BidsPage from './components/BidsPage';
import { heldPrices, holdPrices, releasePrices } from './tools/shared/held';
import { areaPrices, loadAreas, NO_AREAS, partsOf, repeated, saveAreas, timesOf, type AreaPrices, type Areas } from './areas';
import ChangesCard from './components/ChangesCard';
import { movedBy, touches } from './pdf/planChanges';
import { useDrawingChanges } from './pdf/useDrawingChanges';
import NotesCard, { NoteEditor } from './components/NotesCard';
import { loadNotes, saveNotes, type NoteColor, type PlanNote, type PlanNotes } from './measure/notes';
import { turnPoint } from './measure/drawMarks';
import FindCard from './components/FindCard';
import type { Hit } from './pdf/findWords';
import AreasModal from './components/AreasModal';
import OrderList from './components/OrderList';
import ChangeOrders from './components/ChangeOrders';
import RealCost from './components/RealCost';
import { approved, changeName, changePrice, loadChanges } from './tools/shared/changeOrders';
import { loadRealCost } from './tools/shared/jobCost';
import UnitBoxCard from './components/UnitBoxCard';
import SuppliersPage, { SuppliersWindow } from './components/SuppliersPage';
import MarkedPlanModal from './components/MarkedPlanModal';
import { markedPlanPdf } from './pdf/markedPlan';
import HistoryPanel from './components/HistoryPanel';
import CardActionSheet from './components/CardActionSheet';
import SidePane, { type Beside } from './components/SidePane';
import { useOwnWindow } from './components/OwnWindow';
import { openOwnWindow } from './components/sideWindow';
import { BackChip, CountedSheet } from './components/SheetJump';
import { useSheetLinks } from './pdf/useSheetLinks';
import { sheetKey, type SheetLink } from './pdf/sheetLinks';
import InvoiceView from './components/InvoiceView';
import { PaperContext, type Paper, type PaperKind } from './invoice/paper';
import {
  linesCents,
  loadInvoiceDraft,
  commitInvoiceNumber,
  peekInvoiceNumber,
  saveInvoiceDraft,
  type InvoiceDraft,
} from './invoice/invoiceModel';
import { invoiceHeader, loadBusiness, saveBusiness, taxRowsFor, type BusinessProfile, type Province } from './invoice/business';
import TotalsBar from './components/TotalsBar';
import MeasureMenu from './components/MeasureMenu';
import JumpToSheet from './components/JumpToSheet';
import SavedIndicator from './components/SavedIndicator';
import ZoomBar from './components/ZoomBar';
import TemplateModal from './components/TemplateModal';
import { applyTemplate, saveTemplateFrom } from './templates';
import { choiceName, itemsFor, measureChoices, shapeOf, takesOpenings, toolKnows, type MeasureChoice } from './measure/choices';
import { TOOLS, activeTool, choiceDef, setActiveTool, setToolsInUse, toolsInUse } from './tools/registry';
import type { CardPage, ToolHost, ToolPage, ToolSession, TradePrice } from './tools/types';
import { needWords } from './tools/shared/prices';
import { setAsked, wasAsked } from './tools/shared/mine';
import { TOOL_SESSIONS } from './tools/sessions';
import { showNewTools, toolsOn } from './tools/switches';
import { forgetAccount, loadAccount, saveAccount } from './account';
import { currentPass, endSession, renew, whenRenewed } from './auth/session';
import { passState } from './auth/pass';

// The trade tools switched on, read once at start-up. Each one's session
// hook runs every render, so the list is fixed for the app's life (keeps
// React's hook order); Tools page changes apply on restart.
const ON_TOOLS = toolsOn();
setToolsInUse(ON_TOOLS);
const TOOL_HOOKS = ON_TOOLS.map((t) => TOOL_SESSIONS[t.id]);
/** The order the sessions run in: a tool that rolls up the others' prices
 *  (General Contractor) runs after them. Fixed, like the list itself. */
const SESSION_ORDER = ON_TOOLS.map((_, i) => i).sort((a, b) => Number(!!ON_TOOLS[a].rollsUp) - Number(!!ON_TOOLS[b].rollsUp) || a - b);
const NO_TRADES: readonly TradePrice[] = [];
/** Tabs and trade names only show with a choice of trades. */
const MANY_TOOLS = ON_TOOLS.length > 1;
/** The tool tab last shown, so a restart comes back to it. */
const TOOL_TAB_KEY = 'pt:v1:tool-tab';
function savedToolTab(): string {
  const saved = localStorage.getItem(TOOL_TAB_KEY);
  return ON_TOOLS.some((t) => t.id === saved) ? saved! : ON_TOOLS[0].id;
}
/** A tool's first measure choice (Flooring has no Wall). */
const firstChoiceOf = (id: string): MeasureChoice =>
  ON_TOOLS.find((t) => t.id === id)?.measureChoices[0]?.id ?? 'wall';
import {
  PROJECT_EXT,
  applyProjectImport,
  copyProject,
  downloadBlob,
  exportProject,
  projectFileName,
  readProjectFile,
} from './pdf/projectFile';
import { maskBounds } from './measure/maskBounds';
import type { AreaOverlay, LiveMeasure } from './components/Overlay';
import {
  AxisExpectedModal,
  AxisPromptModal,
  AxisWarningModal,
  CalibrationModal,
  CopyToPagesModal,
  CustomScaleModal,
  ShortcutsModal,
  type CopyTarget,
} from './components/Modals';

const AXIS_TOLERANCE = 0.02;
const QA_KEEP_GOING_KEY = 'pt:v1:qa-keep-going';
const THEME_KEY = 'pt:v1:theme';

type Theme = 'light' | 'dark';

type Flow =
  | { step: 'idle' }
  | { step: 'enterLength'; p1: PagePoint; p2: PagePoint }
  | { step: 'axisPrompt' }
  | { step: 'axisMeasuring' }
  | { step: 'axisExpected'; measuredMeters: number }
  | { step: 'axisWarning'; measuredMeters: number; expectedMeters: number };

interface QaCutoutEntry {
  kind: 'flood' | 'poly';
  /** flood: the enclosed hole mask. poly: the hand-drawn region ∩ fill. */
  mask: Uint8Array;
  areaM2: number;
}

interface QaSession {
  raster: PageRaster;
  base: FillMask;
  barrier: Uint8Array;
  bigBarrier: Uint8Array;
  cleaned: Uint8Array;
  cutouts: QaCutoutEntry[];
  sub: 'fill' | 'cutout' | 'draw';
  /** Scale where the room was clicked (a drawing box's, else the page's). */
  ppm: number;
}

function loadTheme(): Theme {
  try {
    return localStorage.getItem(THEME_KEY) === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

/** Ctrl+Y, or Ctrl+Shift+Z (⌘⇧Z on a Mac). */
function isRedoKey(e: KeyboardEvent): boolean {
  const k = e.key.toLowerCase();
  return (e.ctrlKey || e.metaKey) && (k === 'y' || (k === 'z' && e.shiftKey));
}

/** "removed Wall 3", "put back Room 2", "Room 2 changed back"… */
function describeChange(before: Measurement[], after: Measurement[]): string {
  const had = new Map(before.map((m) => [m.id, m]));
  const has = new Map(after.map((m) => [m.id, m]));
  const added = after.filter((m) => !had.has(m.id));
  const removed = before.filter((m) => !has.has(m.id));
  if (added.length === 1 && removed.length === 0) return `put back ${added[0].label}`;
  if (removed.length === 1 && added.length === 0) return `took off ${removed[0].label}`;
  if (added.length || removed.length) {
    const parts = [];
    if (added.length) parts.push(`${added.length} put back`);
    if (removed.length) parts.push(`${removed.length} taken off`);
    return parts.join(', ');
  }
  const changed = after.find((m) => JSON.stringify(m) !== JSON.stringify(had.get(m.id)));
  return changed ? `${changed.label} changed back` : 'no change';
}

/** How often an app left open asks for a fresh pass. */
const RENEW_EVERY = 6 * 60 * 60 * 1000;

/** Signed in, with a pass that's still good. */
const stillIn = () => {
  const p = currentPass();
  return !!p && passState(p) === 'ok';
};

const BOTH_SIDES_KEY = 'pt:v1:both-sides';

/** A project's name, safe in a file name. */
const fileBase = (name = '') => name.replace(/[^a-z0-9-_ ]/gi, '').trim() || 'project';

export default function App() {
  const [plan, setPlan] = useState<LoadedPlan | null>(null);
  // A plan opened from the welcome screen (dropped PDF, file opened from
  // Windows) means the user is past it: Home comes next, not the welcome.
  useEffect(() => {
    if (plan) setWelcomeOpen(false);
  }, [plan]);
  const [pageNum, setPageNum] = useState(1);
  const [view, setView] = useState<ViewTransform>({ zoom: 1, panX: 0, panY: 0 });
  const [mode, setMode] = useState<ToolMode>('pan');
  const [units, setUnits] = useState<UnitSystem>(() => loadUnits());
  const [theme, setTheme] = useState<Theme>(() => loadTheme());
  const [scales, setScales] = useState<ScaleMap>({});
  const [measurements, setMeasurements] = useState<MeasurementMap>({});
  // ---------- scratch overlay: a scratchpad layer, never counted in totals ----------
  const [scratchMeasurements, setScratchMeasurements] = useState<MeasurementMap>({});
  const [scratchActive, setScratchActive] = useState(false);
  const [scratchOpacity, setScratchOpacity] = useState<number>(() => loadScratchOpacity());
  // ---------- lightweight in-session history (last N states per page+layer) ----------
  const [history, setHistory] = useState<Record<string, { items: Measurement[]; at: number }[]>>({});
  const [historyOpen, setHistoryOpen] = useState(false);
  const [markedOpen, setMarkedOpen] = useState(false);
  const [suppliersOpen, setSuppliersOpen] = useState(false);
  const [pagePropsMap, setPagePropsMap] = useState<PagePropsMap>({});
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [panelOpen, setPanelOpen] = useState<boolean>(() => loadPanelOpen());
  const [flow, setFlow] = useState<Flow>({ step: 'idle' });
  const [customScaleOpen, setCustomScaleOpen] = useState(false);
  const [qa, setQa] = useState<QaSession | null>(null);
  /** Quick Area's prepared page (~20 MB of masks) — dropped on page change. */
  const moveSideRef = useRef<() => void>(() => {});
  const moveListRef = useRef<() => void>(() => {});
  const roomFinderRef = useRef<{ raster: PageRaster; ppm: number | null; finder: RoomFinder } | null>(null);
  /** Room areas printed on the current page (read once per page). */
  const areaLabelsRef = useRef<{ key: string; labels: Promise<AreaLabel[]>; lines: Promise<TextLine[]> } | null>(null);
  /** The last room name Quick Area filled in by itself (a name you typed is kept). */
  const qaAutoName = useRef<string | null>(null);
  /** Bumped per room fill, so a late printed-area lookup can't land on the next room. */
  const qaFillSeq = useRef(0);
  /** Per page: how its printed room areas are measured (learned from rooms
   *  that matched). */
  const planConventionRef = useRef(new Map<string, Map<string, AreaConvention>>());
  const [qaValues, setQaValues] = useState<QaValues | null>(null);
  const [qaBusy, setQaBusy] = useState(false);
  const [qaKeepGoing, setQaKeepGoing] = useState<boolean>(() => {
    try {
      return localStorage.getItem(QA_KEEP_GOING_KEY) === '1';
    } catch {
      return false;
    }
  });
  const toggleQaKeepGoing = useCallback(() => {
    setQaKeepGoing((v) => {
      try {
        localStorage.setItem(QA_KEEP_GOING_KEY, v ? '0' : '1');
      } catch {
        /* non-fatal */
      }
      return !v;
    });
  }, []);
  // acceptQa is declared below the click handler that needs it.
  const acceptQaRef = useRef<() => void>(() => {});
  const [liveMeasure, setLiveMeasure] = useState<LiveMeasure | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [spaceDown, setSpaceDown] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [resetSignal, setResetSignal] = useState(0);
  const [finishSignal, setFinishSignal] = useState(0);
  const [chainUndoSignal, setChainUndoSignal] = useState(0);
  const [defaultHeightM, setDefaultHeightM] = useState<number>(() => loadDefaultWallHeight());
  const [measureKind, setMeasureKind] = useState<MeasureChoice>(() => firstChoiceOf(savedToolTab()));
  // The tool tab the workspace shows (only drawn when 2+ tools are on).
  // Set on the registry before anything below asks for the active tool.
  const [toolTab, setToolTab] = useState<string>(savedToolTab);
  setActiveTool(toolTab);
  // The tab's own bar: what this trade measures, one click away. Shown from
  // the first click on a tab (or card on Home) until it is closed.
  const [tradeBarOpen, setTradeBarOpen] = useState(() => MANY_TOOLS && localStorage.getItem(TOOL_TAB_KEY) !== null);
  const switchToolTab = useCallback((id: string) => {
    setToolTab(id);
    setActiveTool(id);
    try {
      localStorage.setItem(TOOL_TAB_KEY, id);
    } catch {
      /* non-fatal */
    }
    // A choice the new tab doesn't have (Trim on Walls & Ceilings) falls
    // back to the tab's first one.
    setMeasureKind((k) => (activeTool().measureChoices.some((c) => c.id === k) ? k : firstChoiceOf(id)));
    setTradeBarOpen(MANY_TOOLS);
  }, []);
  // New wall runs painted on both sides (interior partitions).
  const [bothSides, setBothSides] = useState(() => localStorage.getItem(BOTH_SIDES_KEY) === '1');
  const toggleBothSides = useCallback(() => {
    setBothSides((v) => {
      try {
        localStorage.setItem(BOTH_SIDES_KEY, v ? '0' : '1');
      } catch {
        /* status bar says */
      }
      return !v;
    });
  }, []);
  /** A dimension read off the plan's text layer during Set Scale (prefill). */
  /** The scale written on the current sheet, offered while it has none. */
  const [sheetScale, setSheetScale] = useState<SheetScale | null>(null);
  const scaleNote = sheetScale?.suggestion ?? null;
  const [dimGuess, setDimGuess] = useState<{
    meters: number;
    text: string;
    box: { x: number; y: number; w: number; h: number };
  } | null>(null);
  /** True once the user edits the prefilled value — clears the highlight. */
  const [dimEdited, setDimEdited] = useState(false);
  const [presets, setPresets] = useState<ToolPreset[]>(() => loadPresets());
  const [renamingPresetId, setRenamingPresetId] = useState<string | null>(null);
  const [presetNameText, setPresetNameText] = useState('');
  const [pendingOpening, setPendingOpening] = useState<PagePoint | null>(null);
  // ---- symbol counting ----
  /** The last search: its count, page, example box (page points) and the
   *  strictness rung — Stricter / Looser re-run it. */
  const [countRun, setCountRun] = useState<{ id: string; page: number; box: { x: number; y: number; w: number; h: number }; step: number; others: PagePoint[][]; left?: { n: number; name: string }; drawing?: PagePoint[] } | null>(null);
  const [countBusy, setCountBusy] = useState(false);
  /** Looking for the symbol on the other sheets: "Looking on sheet 3 of 10…".
   *  Leaving Count or the project bumps the stop number, which ends it. */
  const [countProgress, setCountProgress] = useState<string | null>(null);
  const countStop = useRef(0);
  /** Sharp page raster kept between re-runs (dropped on leaving Count). */
  const countImgRef = useRef<{ plan: unknown; page: number; sheet: CountSheet; example?: CountExample } | null>(null);
  /** Same point in displayed (rotated) page space, for placing the popover. */
  const [pendingOpeningShown, setPendingOpeningShown] = useState<PagePoint | null>(null);
  const [openingSizes, setOpeningSizes] = useState<OpeningSizes>(() => loadOpeningSizes());
  const [deduct, setDeduct] = useState(true);
  const [business, setBusiness] = useState<BusinessProfile>(() => loadBusiness());
  // ---------- projects / dashboard ----------
  const [projects, setProjects] = useState<ProjectMeta[]>(() => loadProjects());
  const [currentProject, setCurrentProject] = useState<ProjectMeta | null>(null);
  const [selectedPages, setSelectedPages] = useState<number[]>([]); // original 0-based indices
  const [newProjectFiles, setNewProjectFiles] = useState<File[]>([]);
  const [showNewProject, setShowNewProject] = useState(false);
  const [account, setAccount] = useState(loadAccount);
  // The sign-in page shows until someone signs in, then not again until Sign
  // out (or their pass gets too old). Automated tests (the browser reports
  // navigator.webdriver) skip it unless the address asks for it.
  const [welcomeOpen, setWelcomeOpen] = useState(() => {
    return !stillIn() && (!navigator.webdriver || new URLSearchParams(window.location.search).has('welcome'));
  });
  // Keep the pass fresh in the background. Nothing waits for it.
  const [, setPassSeen] = useState(0);
  useEffect(() => {
    whenRenewed(showNewTools);
    const check = () => {
      void renew().then(() => {
        // Reports written without internet.
        void flushReports();
        // Home says so when the tools changed or a new code is needed.
        setPassSeen((n) => n + 1);
      });
    };
    check();
    const timer = window.setInterval(check, RENEW_EVERY);
    window.addEventListener('online', check);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('online', check);
    };
  }, []);
  /** Home, or the Tools page. */
  const [homePage, setHomePage] = useState<'home' | 'tools' | 'activity' | 'bids' | 'suppliers'>('home');
  /** PDFs just opened, while their pages are being picked: a new project, or
   *  more PDFs for the open one. */
  const [pending, setPending] = useState<{ plan: LoadedPlan; picked: Picked[]; create?: { project: Omit<ProjectMeta, 'pages'>; templateId?: string; twin: ProjectMeta | null } } | null>(null);
  const [pagesOpen, setPagesOpen] = useState(false);
  const [plansOpen, setPlansOpen] = useState(false);
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [dropped, setDropped] = useState<File[] | null>(null);
  const [swap, setSwap] = useState<{ key: string; oldName: string; picked: Picked; plan: SwapPlan } | null>(null);
  const [deletingProject, setDeletingProject] = useState<ProjectMeta | null>(null);
  useEscape(() => setDeletingProject(null), !!deletingProject);
  const [cardAction, setCardAction] = useState<ProjectMeta | null>(null);
  const [editingProject, setEditingProject] = useState<ProjectMeta | null>(null);
  const [invoiceDraft, setInvoiceDraft] = useState<InvoiceDraft | null>(null);
  const [firstPointPlaced, setFirstPointPlaced] = useState(false);
  const [toolHint, setToolHint] = useState<'measure' | 'quickArea' | null>(null);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [jumpOpen, setJumpOpen] = useState(false);
  const [templateOpen, setTemplateOpen] = useState(false);
  const [winMaximized, setWinMaximized] = useState(false);
  const [updateState, setUpdateState] = useState<UpdateState | null>(null);
  const isElectron = !!window.painttakeoff?.windowControls;
  const viewerRef = useRef<ViewerHandle>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  /** What the PDFs picked in the file window are for. */
  const pickingFor = useRef<'new' | 'add' | { swap: string }>('new');
  const importInputRef = useRef<HTMLInputElement>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const imgCache = useRef(new Map<string, HTMLImageElement>());
  const [, setImgVersion] = useState(0);

  const scale = plan ? scales[pageNum] : undefined;
  const pageMeasurements = plan ? measurements[pageNum] ?? [] : [];
  const pageScratch = plan ? scratchMeasurements[pageNum] ?? [] : [];
  /** Whichever layer drawing/deleting/undo currently targets. */
  const activeMeasurements = scratchActive ? pageScratch : pageMeasurements;
  const activeLayerKey = scratchActive ? 'scratch' : 'main';

  // Per-page settings (deductions toggle) follow the current page.
  useEffect(() => {
    if (plan) setDeduct(loadDeductOpenings(plan.fingerprint, pageNum));
  }, [plan, pageNum]);

  // Scratch overlay is a "right now, on this page" scratchpad — turn it off
  // when you navigate away so it's never accidentally left on elsewhere.
  useEffect(() => {
    setScratchActive(false);
  }, [pageNum]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      /* non-fatal */
    }
  }, [theme]);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 4500);
  }, []);

  // Page view lock: scrolling, trackpad and dragging leave the page put.
  const [viewLocked, setViewLocked] = useState(false);
  const lockNudgeAt = useRef(0);
  const onLockedNudge = useCallback(() => {
    const now = Date.now();
    if (now - lockNudgeAt.current < 4000) return;
    lockNudgeAt.current = now;
    showToast('The page is locked. Click the lock (or press L) to move it again.');
  }, [showToast]);

  // Auto-update events (packaged Electron builds; absent on the web).
  useEffect(() => {
    const updates = window.painttakeoff?.updates;
    if (!updates) return;
    updates.onState((s) => setUpdateState(s.phase === 'idle' ? null : s));
  }, []);

  /** Click the version number: force an update check with plain-English feedback. */
  const checkUpdatesNow = useCallback(async () => {
    const updates = window.painttakeoff?.updates;
    if (!updates) return;
    showToast('Checking for updates…');
    try {
      const res = await updates.checkNow();
      if (res.busy) return; // a check is already running — it will report itself
      if (!res.ok) showToast('Couldn’t check for updates — check your internet connection, or try again later.');
      else if (res.latest) showToast(`You’re on the latest version (${pkg.version}).`);
      // update found: the flashing "New update" button appears via onState
    } catch {
      showToast('Couldn’t check — no internet connection.');
    }
  }, [showToast]);

  /** Clear any in-progress clicking/dragging. Always safe. */
  const resetInteraction = useCallback(() => {
    setResetSignal((n) => n + 1);
    setFirstPointPlaced(false);
  }, []);

  // ---------- file opening / project flow ----------
  const openPlan = useCallback(
    (next: LoadedPlan, pages: number[], project: ProjectMeta) => {
      imgCache.current.clear();
      setPlan(next);
      setScales(loadScales(next.fingerprint));
      setMeasurements(loadMeasurements(next.fingerprint));
      setScratchMeasurements(loadScratchMeasurements(next.fingerprint));
      setScratchActive(false);
      setHistory({});
      setRedo({});
      setPagePropsMap(loadPageProps(next.fingerprint));
      setSelectedPages(pages);
      setCurrentProject(project);
      setPageNum((pages[0] ?? 0) + 1);
      setMode('pan');
      setFlow({ step: 'idle' });
      setToolHint(null);
      setSelectedId(null);
      setQa(null);
      setQaValues(null);
      resetInteraction();
      showToast(`Opened ${project.name} — ${pages.length} of ${next.pages.length} pages.`);
      if (plan) void destroyPlan(plan);
    },
    [plan, showToast, resetInteraction],
  );

  const pickPdfs = useCallback((what: typeof pickingFor.current) => {
    pickingFor.current = what;
    fileInputRef.current?.click();
  }, []);

  /** Start a new project with these PDFs, or add them to the one being started. */
  const startProjectFlow = useCallback((files: File[]) => {
    setNewProjectFiles((had) => [...had, ...files.filter((f) => !had.some((h) => h.name === f.name && h.size === f.size))]);
    setShowNewProject(true);
  }, []);
  const newProject = useCallback((files: File[] = []) => {
    setNewProjectFiles(files);
    setShowNewProject(true);
  }, []);

  /** Open every PDF, or say which one won't and open none. */
  const openPicked = useCallback(
    async (files: File[]): Promise<Picked[] | null> => {
      const got = await Promise.allSettled(files.map(async (file) => ({ file, pdf: await openPdfFile(file) })));
      const bad = got.findIndex((g) => g.status === 'rejected');
      const good = got.flatMap((g) => (g.status === 'fulfilled' ? [g.value] : []));
      if (bad === -1) return good;
      good.forEach((g) => void g.pdf.doc.destroy());
      const err = (got[bad] as PromiseRejectedResult).reason;
      console.error(err);
      showToast(files.length > 1 ? `${files[bad].name}: ${whyNotOpened(err)}` : whyNotOpened(err));
      return null;
    },
    [showToast],
  );

  // ---------- project backups (.ptproj) ----------
  const backupProject = useCallback(
    async (p: ProjectMeta) => {
      try {
        const blob = await exportProject(p);
        downloadBlob(blob, projectFileName(p));
        showToast(`Backup of “${p.name}” ready. Choose where to save it. Open it on any computer with Open a backup on Home.`);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Couldn’t back up that project.');
      }
    },
    [showToast],
  );
  const copying = useRef(false);
  const copyJob = useCallback(
    async (p: ProjectMeta) => {
      if (copying.current) return; // one at a time: a big plan takes a moment
      copying.current = true;
      try {
        const meta = await copyProject(p);
        setProjects(loadProjects());
        showToast(`Made “${meta.name}”. It uses your prices as they are now.`);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Couldn’t copy that job.');
      } finally {
        copying.current = false;
      }
    },
    [showToast],
  );
  const importProjectFile = useCallback(
    async (f: File) => {
      try {
        const meta = await applyProjectImport(await readProjectFile(f), newProjectId());
        setProjects(loadProjects());
        showToast(`Opened the backup “${meta.name}”.`);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Couldn’t open that backup.');
      }
    },
    [showToast],
  );

  /** Step A done → load the PDFs and go to the page picker. */
  const createProjectDetails = useCallback(
    async (name: string, company: string, notes: string, due: string, templateId?: string) => {
      if (!newProjectFiles.length) return;
      setLoading(true);
      try {
        const picked = await openPicked(newProjectFiles);
        if (!picked) return;
        const id = newProjectId();
        const { files, next } = numberFiles(id, picked, 1, true);
        const twin = picked.length === 1 ? loadProjects().find((p) => p.fingerprint === picked[0].pdf.fingerprint) ?? null : null;
        const fingerprint = markFor(picked);
        const now = Date.now();
        setPending({
          plan: planFrom(name, fingerprint, files.map((file, i) => ({ file, pdf: picked[i].pdf }))),
          picked,
          create: { project: { id, name, company, notes, fingerprint, files, nextPage: next, numPages: next - 1, createdAt: now, modifiedAt: now, openedAt: now, ...(due ? { bid: { status: 'working', due } } : {}) }, templateId, twin },
        });
        setShowNewProject(false);
      } finally {
        setLoading(false);
      }
    },
    [newProjectFiles, openPicked],
  );

  // ---------- the tutorial ----------
  const [tourOn, setTourOn] = useState(false);
  /** Point out the buttons on the open plan, or on our sample house. */
  const startTour = async () => {
    saveTour({ offered: true });
    setTourOn(true);
    if (plan) return;
    const before = sampleProject();
    if (before && loadProjects().some((p) => p.id === before)) {
      if (!(await openProject(before))) setTourOn(false);
      return;
    }
    setLoading(true);
    try {
      const picked = await openPicked([await sampleFile()]);
      if (!picked) return setTourOn(false);
      const id = newProjectId();
      const { files, next } = numberFiles(id, picked, 1, true);
      const fingerprint = markFor(picked);
      const now = Date.now();
      const project: ProjectMeta = {
        id, name: SAMPLE_NAME, company: '', notes: '', fingerprint, files, nextPage: next, numPages: next - 1, pages: [0], createdAt: now, modifiedAt: now, openedAt: now,
      };
      await createProject(project, picked);
      rememberSample(id);
      setProjects(loadProjects());
      openPlan(planFrom(SAMPLE_NAME, fingerprint, files.map((file, i) => ({ file, pdf: picked[i].pdf }))), project.pages, project);
    } catch (err) {
      console.error(err);
      setTourOn(false);
      showToast(err instanceof Error && err.message ? err.message : 'Couldn’t open the sample house. Try again.');
    } finally {
      setLoading(false);
    }
  };

  /** Pages not wanted after all: let the PDFs go. */
  const dropPending = useCallback(() => {
    if (pending) void destroyPlan(pending.plan);
    setPending(null);
    setNewProjectFiles([]);
  }, [pending]);

  /** The open project's PDFs changed: carry on where the user was. */
  const applyChanged = useCallback(
    (project: ProjectMeta, opened: { key: string; pdf: Picked['pdf'] }[], page?: number) => {
      if (!plan) return;
      const next = changedPlan(plan, project, opened);
      const here = new Set(next.pages);
      const only = <T,>(map: Record<number, T>) => Object.fromEntries(Object.entries(map).filter(([n]) => here.has(Number(n)))) as Record<number, T>;
      const steps = <T,>(map: Record<string, T>) => Object.fromEntries(Object.entries(map).filter(([k]) => here.has(Number(k.split(':')[1]))));
      setPlan(next);
      setScales(only);
      setMeasurements(only);
      setScratchMeasurements(only);
      setHistory(steps);
      setRedo(steps);
      setCurrentProject(project);
      setProjects(loadProjects());
      setSelectedPages(project.pages);
      const go = page ?? (project.pages.includes(pageNum - 1) ? pageNum : project.pages[0] + 1);
      setPageNum(go);
      setMode('pan');
      setFlow({ step: 'idle' });
      setSelectedId(null);
      setQa(null);
      setQaValues(null);
      setPendingOpening(null);
      resetInteraction();
    },
    [plan, pageNum, resetInteraction],
  );

  /** Pages picked → make the project (or add to this one) and show it. */
  const confirmPending = useCallback(
    async (pages: number[]) => {
      if (!pending) return;
      setLoading(true);
      try {
        if (pending.create) {
          const { project: p, templateId } = pending.create;
          const project: ProjectMeta = { ...p, pages };
          if (templateId) applyTemplate(templateId, p.id);
          try {
            await createProject(project, pending.picked);
          } catch (err) {
            deleteProjectData(null, p.id);
            throw err;
          }
          setProjects(loadProjects());
          setPending(null);
          setNewProjectFiles([]);
          openPlan(pending.plan, pages, project);
        } else if (currentProject) {
          const { files } = pending.plan;
          const project = await addPdfs(currentProject, pending.picked, files, pages);
          applyChanged(project, files.map((f, i) => ({ key: f.key, pdf: pending.picked[i].pdf })), pages[0] + 1);
          setPending(null);
          showToast(`Added ${files.length === 1 ? files[0].name : `${files.length} PDFs`}, ${pages.length} ${pages.length === 1 ? 'page' : 'pages'}.`);
        }
      } catch (err) {
        console.error(err);
        showToast(err instanceof Error && err.message ? err.message : 'Something went wrong. Try again.');
      } finally {
        setLoading(false);
      }
    },
    [pending, currentProject, openPlan, applyChanged, showToast],
  );

  /** Change which pages show, mid-project — scales and measurements are kept
   *  by page number, so nothing is disturbed. */
  const confirmPages = useCallback(
    (pages: number[]) => {
      if (!plan || !currentProject) return;
      const updated = { ...currentProject, pages, modifiedAt: Date.now() };
      saveProjects(loadProjects().map((p) => (p.id === updated.id ? updated : p)));
      setProjects(loadProjects());
      setCurrentProject(updated);
      setSelectedPages(pages);
      if (!pages.includes(pageNum - 1)) setPageNum(pages[0] + 1);
      setPagesOpen(false);
      resetInteraction();
      showToast(`Now showing ${pages.length} of ${plan.pages.length} pages.`);
    },
    [plan, currentProject, pageNum, showToast, resetInteraction],
  );

  /** More PDFs for the open project: pick their pages, then they join it. */
  const addToProject = useCallback(
    async (files: File[]) => {
      if (!currentProject) return;
      setLoading(true);
      try {
        const picked = await openPicked(files);
        if (!picked) return;
        const numbered = numberFiles(currentProject.id, picked, nextFreePage(currentProject), false).files;
        setPending({ plan: planFrom(currentProject.name, '', numbered.map((file, i) => ({ file, pdf: picked[i].pdf }))), picked });
      } finally {
        setLoading(false);
      }
    },
    [currentProject, openPicked],
  );

  /** A newer version of one PDF: line its sheets up, then ask. */
  const startSwap = useCallback(
    async (key: string, file: File) => {
      const old = currentProject && filesOf(currentProject).find((f) => f.key === key);
      if (!plan || !old) return;
      setLoading(true);
      try {
        const picked = await openPicked([file]);
        if (!picked) return;
        const { doc } = picked[0].pdf;
        const blank = () => ({ no: null, w: 0, h: 0 });
        const [was, now] = await Promise.all([
          Promise.all(pagesOf(old).map(async (page) => ({ page, sheet: await sheetOf(plan.doc, page).catch(blank) }))),
          Promise.all(Array.from({ length: doc.numPages }, (_, i) => sheetOf(doc, i + 1).catch(blank))),
        ]);
        setSwap({ key, oldName: old.name, picked: picked[0], plan: planSwap(was, now) });
      } finally {
        setLoading(false);
      }
    },
    [plan, currentProject, openPicked],
  );
  /** The swapped-in PDF whose changes are on screen. */
  const [changesOf, setChangesOf] = useState<string | null>(null);
  const changes = useDrawingChanges({ projectId: currentProject?.id ?? null, plan, fileKey: changesOf, pageNum });
  const confirmSwap = useCallback(async () => {
    if (!swap || !currentProject) return;
    setLoading(true);
    try {
      const done = await swapPdf(currentProject, swap.key, swap.picked, swap.plan);
      applyChanged(done.project, [{ key: done.key, pdf: swap.picked.pdf }]);
      setSwap(null);
      if (swap.plan.takes.some((n) => n !== null)) setChangesOf(done.key);
      showToast(`Now on ${swap.picked.file.name}.`);
    } catch (err) {
      console.error(err);
      showToast(err instanceof Error ? err.message : 'Something went wrong. Try again.');
    } finally {
      setLoading(false);
    }
  }, [swap, currentProject, applyChanged, showToast]);
  const takeOutPdf = useCallback(
    async (key: string) => {
      if (!currentProject) return;
      const name = filesOf(currentProject).find((f) => f.key === key)?.name ?? 'That PDF';
      setPlansOpen(false);
      setLoading(true);
      try {
        applyChanged(await removePdf(currentProject, key), []);
        showToast(`${name} is out of this project.`);
      } catch (err) {
        console.error(err);
        showToast(err instanceof Error ? err.message : 'Something went wrong. Try again.');
      } finally {
        setLoading(false);
      }
    },
    [currentProject, applyChanged, showToast],
  );

  /** PDFs from outside (dropped, or opened with the app). */
  const takePdfs = useCallback(
    (files: File[]) => {
      if (pending || pagesOpen || swap || loading) showToast('Finish this first, then add the PDF.');
      else if (plan && currentProject && !showNewProject) {
        setPlansOpen(false);
        setDropped(files);
      } else startProjectFlow(files);
    },
    [pending, pagesOpen, swap, loading, plan, currentProject, showNewProject, startProjectFlow, showToast],
  );
  /** PDFs from the file window, for whatever it was opened for. */
  const pickedPdfs = (files: File[]) => {
    const what = pickingFor.current;
    pickingFor.current = 'new';
    if (what === 'new') startProjectFlow(files);
    else if (what === 'add') void addToProject(files);
    else void startSwap(what.swap, files[0]);
  };

  // The card's picture: the first page as the viewer drew it, so making a
  // project doesn't wait for a second drawing of the same page.
  const [, setThumbTick] = useState(0);
  const pageNumRef = useRef(pageNum);
  pageNumRef.current = pageNum;
  useEffect(() => {
    if (!plan || !currentProject) return;
    const id = currentProject.id;
    const first = (currentProject.pages[0] ?? 0) + 1;
    let timer = 0;
    void readThumbs([id])
      .catch(() => {})
      .then(() => {
        if (timer < 0 || knownThumbs().has(id)) return;
        const save = (url: string | null) => {
          if (url) void saveThumbs([[id, url]]).catch(() => {});
        };
        let tries = 0;
        timer = window.setInterval(() => {
          const url = viewerRef.current?.snapshot(first, 320);
          // Not looking at that page: draw one after all.
          if (!url && (pageNumRef.current === first || ++tries < 6)) return;
          window.clearInterval(timer);
          if (url) save(url);
          else void drawSmall(plan.doc, first, 320).then(save, () => {});
        }, 400);
      });
    return () => {
      window.clearInterval(timer);
      timer = -1;
    };
  }, [plan, currentProject]);
  useEffect(() => {
    if (plan) return;
    let on = true;
    void (async () => {
      const moved = await moveThumbs().catch(() => false);
      if (moved && on) setProjects(loadProjects());
      if ((await readThumbs(projects.map((p) => p.id)).catch(() => false)) && on) setThumbTick((n) => n + 1);
    })();
    return () => {
      on = false;
    };
  }, [plan, projects]);

  /** Back to the dashboard — everything is persisted, so no confirm. */
  const [homeTick, setHomeTick] = useState(0);
  const goHome = useCallback(() => {
    setTourOn(false);
    setPlan(null);
    setCurrentProject(null);
    setSelectedPages([]);
    setMode('pan');
    setFlow({ step: 'idle' });
    setToolHint(null);
    setSelectedId(null);
    setQa(null);
    setQaValues(null);
    setPendingOpening(null);
    setHomeTick((n) => n + 1); // dashboard stats recompute from storage
    resetInteraction();
    if (plan) void destroyPlan(plan);
  }, [plan, resetInteraction]);

  /** Reopen a project: its PDFs come from IndexedDB. One at a time, so a
   *  double-click doesn't open it twice. */
  const opening = useRef(false);
  const openProject = useCallback(
    async (id: string) => {
      const saved = loadProjects().find((p) => p.id === id);
      if (!saved || opening.current) return false;
      opening.current = true;
      setLoading(true);
      try {
        const next = await loadProjectPlan(saved);
        const project = { ...saved, openedAt: Date.now() };
        saveProjects(loadProjects().map((p) => (p.id === id ? { ...p, openedAt: project.openedAt } : p)));
        setProjects(loadProjects());
        openPlan(next, project.pages, project);
        return true;
      } catch (err) {
        console.error(err);
        showToast('Couldn’t reopen that project — its PDF data is missing.');
        return false;
      } finally {
        opening.current = false;
        setLoading(false);
      }
    },
    [openPlan, showToast],
  );

  // Electron: a PDF path passed on the command line (or file association).
  useEffect(() => {
    const bridge = window.painttakeoff;
    if (!bridge || typeof bridge.onOpenPdfPath !== 'function') return;
    bridge.onOpenPdfPath((p) => {
      const name = p.split(/[\\/]/).pop() ?? p;
      // Reuse the flow with a File built from disk bytes.
      bridge
        .readPdf(p)
        .then((bytes) => {
          const data = new Uint8Array(bytes).buffer;
          takePdfs([new File([data], name, { type: 'application/pdf' })]);
        })
        .catch((err) => {
          console.error(err);
          showToast(whyNotOpened(err));
        });
    });
  }, [takePdfs, showToast]);

  // Drag & drop anywhere on the window.
  useEffect(() => {
    const onDragOver = (e: DragEvent) => {
      e.preventDefault();
      if (e.dataTransfer?.types.includes('Files')) setDragging(true);
    };
    const onDragLeave = (e: DragEvent) => {
      if (e.relatedTarget === null) setDragging(false);
    };
    const onDrop = (e: DragEvent) => {
      e.preventDefault();
      setDragging(false);
      const files = Array.from(e.dataTransfer?.files ?? []);
      const backup = files.find((f) => f.name.toLowerCase().endsWith(PROJECT_EXT));
      const pdfs = files.filter((f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf'));
      if (backup) void importProjectFile(backup);
      else if (pdfs.length) takePdfs(pdfs);
      else if (files.length > 0) showToast('That’s not a PDF. Drop the plan file itself.');
    };
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('dragleave', onDragLeave);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('dragleave', onDragLeave);
      window.removeEventListener('drop', onDrop);
    };
  }, [takePdfs, showToast, importProjectFile]);

  // ---------- scale management ----------
  const [scaleOfferReq, setScaleOfferReq] = useState<{ page: number; ppm: number; at: number } | null>(null);
  useEffect(() => setScaleOfferReq(null), [plan]);
  useEffect(() => setScaleOffer(null), [pageNum]);
  const [scaleOffer, setScaleOffer] = useState<{ page: number; ppm: number; pages: number[]; skipped: number } | null>(
    null,
  );
  const setPageScale = useCallback(
    (s: PageScale) => {
      if (!plan) return;
      // A new main scale keeps the sheet's drawing boxes (their own scales).
      const prevAreas = scales[pageNum]?.areas;
      const next = s.areas === undefined && prevAreas?.length ? { ...s, areas: prevAreas } : s;
      setScales((prev) => ({ ...prev, [pageNum]: next }));
      saveScale(plan.fingerprint, pageNum, next);
      // A new scale on this page: offer it to the same-size sheets.
      if (next.pointsPerMeter !== scales[pageNum]?.pointsPerMeter)
        setScaleOfferReq({ page: pageNum, ppm: next.pointsPerMeter, at: Date.now() });
    },
    [plan, pageNum, scales],
  );

  const handleTwoPoints = useCallback(
    (kind: 'calibrate' | 'axisCheck', p1: PagePoint, p2: PagePoint) => {
      // A double-click (or two clicks on the same spot) would give a zero
      // or near-zero length — a scale of 1:Infinity that breaks every tool.
      if (pointDistance(p1, p2) < 2) {
        setFirstPointPlaced(false);
        resetInteraction();
        showToast('Those two clicks were on the same spot — click the two ends of something you know the length of.');
        return;
      }
      if (kind === 'calibrate') {
        setFlow({ step: 'enterLength', p1, p2 });
      } else {
        if (!scale) return;
        const measuredMeters = pointDistance(p1, p2) / scale.pointsPerMeter;
        setMode('pan');
        setFlow({ step: 'axisExpected', measuredMeters });
      }
      setFirstPointPlaced(false);
    },
    [scale, resetInteraction, showToast],
  );

  const handleCalibrationSubmit = useCallback(
    (meters: number) => {
      if (flow.step !== 'enterLength') return;
      const pts = pointDistance(flow.p1, flow.p2);
      if (!(pts > 0) || !(meters > 0)) return;
      setPageScale({
        pointsPerMeter: pts / meters,
        verified: false,
        method: 'calibrated',
        axisCheckPassed: false,
        timestamp: Date.now(),
      });
      setFlow({ step: 'axisPrompt' });
      setDimGuess(null);
      setDimEdited(false);
      showToast('Scale set! One quick double-check will confirm it.');
    },
    [flow, setPageScale, showToast],
  );

  const applyScaleRatio = useCallback(
    (ratio: number) => {
      setPageScale({
        pointsPerMeter: pointsPerMeterFromRatio(ratio),
        verified: false,
        method: 'preset',
        axisCheckPassed: false,
        timestamp: Date.now(),
      });
      setMode('pan');
      setFlow({ step: 'axisPrompt' });
      showToast(`Scale set to 1:${parseFloat(ratio.toFixed(2))}. Not confirmed yet.`);
    },
    [setPageScale, showToast],
  );

  const startDoubleCheck = useCallback(() => {
    if (!scale) return;
    setFlow({ step: 'axisMeasuring' });
    setMode('axisCheck');
  }, [scale]);

  const handleAxisExpected = useCallback(
    (expectedMeters: number) => {
      if (flow.step !== 'axisExpected' || !scale) return;
      const deviation = Math.abs(flow.measuredMeters - expectedMeters) / expectedMeters;
      if (deviation <= AXIS_TOLERANCE) {
        setPageScale({ ...scale, verified: true, axisCheckPassed: true, timestamp: Date.now() });
        setFlow({ step: 'idle' });
        showToast('Scale confirmed ✓ You’re good to measure.');
      } else {
        setFlow({
          step: 'axisWarning',
          measuredMeters: flow.measuredMeters,
          expectedMeters,
        });
      }
    },
    [flow, scale, setPageScale, showToast],
  );

  const cancelFlow = useCallback(() => {
    setFlow({ step: 'idle' });
    setMode((m) => (m === 'axisCheck' ? 'pan' : m));
    setDimGuess(null);
    setDimEdited(false);
    resetInteraction();
  }, [resetInteraction]);

  // ---------- measurements ----------
  // Refs mirror the measurement/scratch state synchronously (no stale-closure
  // read inside a setState updater) so history can snapshot the "before"
  // state at the exact moment of each persist call.
  const measurementsRef = useRef<MeasurementMap>({});
  const scratchRef = useRef<MeasurementMap>({});
  useEffect(() => {
    measurementsRef.current = measurements;
  }, [measurements]);
  useEffect(() => {
    scratchRef.current = scratchMeasurements;
  }, [scratchMeasurements]);

  const HISTORY_LIMIT = 50;
  // Redo: snapshots an undo stepped back over, per page + layer. Any new
  // change clears it (as in every editor).
  const [redo, setRedo] = useState<Record<string, { items: Measurement[]; at: number }[]>>({});
  const pushHistory = useCallback((layer: 'main' | 'scratch', page: number, prevItems: Measurement[]) => {
    const key = `${layer}:${page}`;
    setHistory((h) => {
      const list = h[key] ?? [];
      return { ...h, [key]: [...list, { items: prevItems, at: Date.now() }].slice(-HISTORY_LIMIT) };
    });
    setRedo((r) => (r[key]?.length ? { ...r, [key]: [] } : r));
  }, []);

  const persistMeasurements = useCallback(
    (page: number, items: Measurement[]) => {
      if (!plan) return;
      pushHistory('main', page, measurementsRef.current[page] ?? []);
      // Measuring on means "not now" to the same-scale offer.
      setScaleOffer(null);
      measurementsRef.current = { ...measurementsRef.current, [page]: items };
      setMeasurements((prev) => ({ ...prev, [page]: items }));
      saveMeasurements(plan.fingerprint, page, items);
    },
    [plan, pushHistory],
  );

  const persistScratch = useCallback(
    (page: number, items: Measurement[]) => {
      if (!plan) return;
      pushHistory('scratch', page, scratchRef.current[page] ?? []);
      scratchRef.current = { ...scratchRef.current, [page]: items };
      setScratchMeasurements((prev) => ({ ...prev, [page]: items }));
      saveScratchMeasurements(plan.fingerprint, page, items);
    },
    [plan, pushHistory],
  );

  /** Whichever layer is currently interactive — scratch when the overlay is on. */
  const persistActive = useCallback(
    (page: number, items: Measurement[]) => {
      if (scratchActive) persistScratch(page, items);
      else persistMeasurements(page, items);
    },
    [scratchActive, persistScratch, persistMeasurements],
  );

  const revertToHistory = useCallback(
    (layer: 'main' | 'scratch', page: number, items: Measurement[]) => {
      if (layer === 'main') persistMeasurements(page, items);
      else persistScratch(page, items);
      showToast('Reverted to that point.');
    },
    [persistMeasurements, persistScratch, showToast],
  );

  /** Ctrl+Z / Ctrl+Y: step this page's active layer back or forward one
   *  change (adds, deletes, renames, heights, codes — anything saved).
   *  Returns false when there's nothing to step to. */
  const stepHistory = useCallback(
    (dir: 'undo' | 'redo'): boolean => {
      if (!plan) return false;
      const layer = scratchActive ? 'scratch' : 'main';
      const key = `${layer}:${pageNum}`;
      const from = (dir === 'undo' ? history[key] : redo[key]) ?? [];
      if (from.length === 0) return false;
      const target = from[from.length - 1];
      const ref = layer === 'main' ? measurementsRef : scratchRef;
      const current = ref.current[pageNum] ?? [];
      const moved = { items: current, at: Date.now() };
      if (dir === 'undo') {
        setHistory((h) => ({ ...h, [key]: (h[key] ?? []).slice(0, -1) }));
        setRedo((r) => ({ ...r, [key]: [...(r[key] ?? []), moved] }));
      } else {
        setRedo((r) => ({ ...r, [key]: (r[key] ?? []).slice(0, -1) }));
        setHistory((h) => ({ ...h, [key]: [...(h[key] ?? []), moved].slice(-HISTORY_LIMIT) }));
      }
      ref.current = { ...ref.current, [pageNum]: target.items };
      if (layer === 'main') {
        setMeasurements((prev) => ({ ...prev, [pageNum]: target.items }));
        saveMeasurements(plan.fingerprint, pageNum, target.items);
      } else {
        setScratchMeasurements((prev) => ({ ...prev, [pageNum]: target.items }));
        saveScratchMeasurements(plan.fingerprint, pageNum, target.items);
      }
      setSelectedId(null);
      showToast(`${dir === 'undo' ? 'Undo' : 'Redo'}: ${describeChange(current, target.items)}.`);
      return true;
    },
    [plan, scratchActive, pageNum, history, redo, showToast],
  );
  const undoStep = useCallback(() => {
    if (stepHistory('undo')) return;
    // Nothing recorded this session (e.g. just reopened): take off the
    // newest measurement. That step goes on the redo stack (Ctrl+Y puts it
    // back), not into the history — otherwise the next Ctrl+Z would undo the
    // removal and Ctrl+Z would just toggle the same item on and off.
    const before = activeMeasurements;
    if (before.length === 0) {
      showToast('Nothing to undo on this page.');
      return;
    }
    const last = before[before.length - 1];
    const key = `${scratchActive ? 'scratch' : 'main'}:${pageNum}`;
    // (deleting clears the redo stack as any new change does — keep the
    // steps already there, since this removal is itself an undo)
    const redoBefore = redo[key] ?? [];
    deleteActiveMeasurement(last.id);
    setHistory((h) => ({ ...h, [key]: (h[key] ?? []).slice(0, -1) }));
    setRedo((r) => ({ ...r, [key]: [...redoBefore, { items: before, at: Date.now() }] }));
    showToast(`Removed ${last.label}.`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stepHistory, activeMeasurements, scratchActive, pageNum, redo, showToast]);
  const redoStep = useCallback(() => {
    if (!stepHistory('redo')) showToast('Nothing to redo on this page.');
  }, [stepHistory, showToast]);
  const canRedo = (redo[`${scratchActive ? 'scratch' : 'main'}:${pageNum}`] ?? []).length > 0;
  const canUndoHistory = (history[`${scratchActive ? 'scratch' : 'main'}:${pageNum}`] ?? []).length > 0;

  const toggleScratch = useCallback(() => {
    setScratchActive((v) => !v);
    setSelectedId(null);
  }, []);

  const changeScratchOpacity = useCallback((v: number) => {
    setScratchOpacity(v);
    saveScratchOpacity(v);
  }, []);

  // ---------- click-a-dimension (Set Scale) ----------
  // A calibrate click that lands on written dimension text reads it instead
  // of becoming one of the two points. Vector PDFs only — scans stay manual.
  // Trust rules: the read is highlighted on the plan, quoted in the modal,
  // and implausible values (or digit-ish non-dimensions like "A3" / "3")
  // are rejected with a plain-English toast instead of prefilling.
  const probeDimension = useCallback(
    async (p: PagePoint): Promise<boolean> => {
      if (!plan) return false;
      try {
        const page = await plan.doc.getPage(pageNum);
        const hit = await findTextAt(page, p);
        if (!hit) return false; // no text there — a normal point
        if (hit.meters !== null && plausibleDimension(hit.meters)) {
          setDimGuess({ meters: hit.meters, text: hit.text, box: hit.box });
          setDimEdited(false);
          showToast(
            `Read “${hit.text}” off the plan → ${formatLength(hit.meters, units)}. Now click the two ends it belongs to.`,
          );
        } else if (/\d/.test(hit.text)) {
          // Digit-ish but not a plausible dimension (page numbers, "A3", sizes)
          showToast('That text didn’t look like a dimension — type the length instead.');
        } else {
          return false; // ordinary label text — treat as a point
        }
        return true;
      } catch {
        return false;
      }
    },
    [plan, pageNum, units, showToast],
  );

  // ---------- tool presets (Measure mode chips) ----------
  const applyPreset = useCallback(
    (p: ToolPreset) => {
      setMeasureKind(p.kind);
      if (shapeOf(p.kind) === 'wall' && p.heightM) {
        setDefaultHeightM(p.heightM);
        saveDefaultWallHeight(p.heightM);
      }
    },
    [],
  );

  const saveCurrentAsPreset = useCallback(() => {
    if (presets.length >= MAX_PRESETS) return;
    const name =
      shapeOf(measureKind) === 'wall'
        ? `${choiceName(measureKind)} · ${formatLength(defaultHeightM, units)}`
        : choiceName(measureKind);
    const next = [
      ...presets,
      {
        id: newId(),
        name,
        kind: measureKind,
        ...(shapeOf(measureKind) === 'wall' ? { heightM: defaultHeightM } : {}),
      },
    ];
    setPresets(next);
    savePresets(next);
    showToast(`Preset saved: ${name}. Double-click a chip to rename it.`);
  }, [presets, measureKind, defaultHeightM, units, showToast]);

  const deletePreset = useCallback(
    (id: string) => {
      const next = presets.filter((p) => p.id !== id);
      setPresets(next);
      savePresets(next);
    },
    [presets],
  );

  const renamePreset = useCallback(
    (id: string, name: string) => {
      const trimmed = name.trim();
      if (!trimmed) return;
      const next = presets.map((p) => (p.id === id ? { ...p, name: trimmed } : p));
      setPresets(next);
      savePresets(next);
    },
    [presets],
  );

  // One-time rename nudge: after the very first measurement is saved (ever),
  // the guidance bar points out that names are editable.
  const [showRenameTip, setShowRenameTip] = useState(false);
  const maybeShowRenameTip = useCallback(() => {
    try {
      if (localStorage.getItem('pt:v1:rename-tip-seen') === '1') return;
      localStorage.setItem('pt:v1:rename-tip-seen', '1');
    } catch {
      /* still show it */
    }
    setShowRenameTip(true);
  }, []);

  const handleFinishMeasurement = useCallback(
    (points: PagePoint[]) => {
      if (!scale || !plan || !points.length) return;
      // A measurement that starts inside a drawing box uses its scale.
      const ppu = pointsPerMeterAt(scale, points[0]);
      const items = activeMeasurements;
      const scratchNote = scratchActive ? ' (scratch — not counted)' : '';

      if (shapeOf(measureKind) === 'ceiling') {
        if (points.length < 3) return;
        let twice = 0;
        for (let i = 0; i < points.length; i++) {
          const p = points[i];
          const q = points[(i + 1) % points.length];
          twice += p.x * q.y - q.x * p.y;
        }
        const areaM2 = Math.abs(twice / 2) / (ppu * ppu);
        if (areaM2 < 0.01) return;
        let perimeterM = 0;
        for (let i = 0; i < points.length; i++) {
          perimeterM += pointDistance(points[i], points[(i + 1) % points.length]);
        }
        perimeterM /= ppu;
        // Ceiling, Deck, Floor…: the purpose says which (none = ceiling).
        const shapePurpose = measureKind === 'ceiling' ? undefined : (measureKind as Exclude<ShapePurpose, 'ceiling'>);
        const n = items.filter((m) => m.kind === 'ceiling' && m.purpose === shapePurpose).length + 1;
        const label = `${choiceName(measureKind)} ${n}`;
        const next = [
          ...items,
          {
            id: newId(),
            kind: 'ceiling' as const,
            label,
            points,
            areaM2,
            perimeterM,
            ...(shapePurpose ? { purpose: shapePurpose } : {}),
            createdAt: Date.now(),
          },
        ];
        persistActive(pageNum, next);
        showToast(`Saved ${label}: ${formatArea(areaM2, units)}.${scratchNote}`);
        if (!scratchActive) maybeShowRenameTip();
        return;
      }

      let pts = 0;
      for (let i = 1; i < points.length; i++) pts += pointDistance(points[i - 1], points[i]);
      const totalMeters = pts / ppu;
      if (totalMeters < 0.01) return;
      const purpose = measureKind as RunPurpose;
      const isWall = purpose === 'wall';
      const n = items.filter(
        (m) => m.kind === 'length' && (m.purpose ?? 'wall') === purpose,
      ).length + 1;
      const label = `${choiceName(purpose)} ${n}`;
      const sidesNote = isWall && bothSides ? ' (both sides)' : '';
      const next = [
        ...items,
        {
          id: newId(),
          kind: 'length' as const,
          purpose,
          label,
          points,
          totalMeters,
          // Pin the height in force when it was drawn — otherwise changing
          // the default later (or a Wall preset) silently re-prices it.
          ...(shapeOf(purpose) === 'wall' ? { wallHeightM: defaultHeightM } : {}),
          ...(isWall && bothSides ? { sides: 2 as const } : {}),
          createdAt: Date.now(),
        },
      ];
      persistActive(pageNum, next);
      showToast(`Saved ${label}: ${formatLength(totalMeters, units)}${sidesNote}.${scratchNote}`);
      if (!scratchActive) maybeShowRenameTip();
    },
    [
      bothSides,
      scale,
      plan,
      activeMeasurements,
      scratchActive,
      pageNum,
      persistActive,
      units,
      showToast,
      measureKind,
      maybeShowRenameTip,
      defaultHeightM,
    ],
  );

  // ---------- openings ----------
  const pickOpening = useCallback(
    (type: OpeningType, customM2?: number) => {
      if (!pendingOpening || !plan) return;
      const items = activeMeasurements;
      const n = items.filter((m) => m.kind === 'opening' && m.openType === type).length + 1;
      const letter = type === 'door' ? 'D' : type === 'window' ? 'W' : 'S';
      const sfM2 = customM2 ?? openingSizes[type];
      const next = [
        ...items,
        {
          id: newId(),
          kind: 'opening' as const,
          label: `${letter}${n}`,
          openType: type,
          point: pendingOpening,
          sfM2,
          assignedTo: null,
          createdAt: Date.now(),
        },
      ];
      persistActive(pageNum, next);
      setPendingOpening(null);
      showToast(
        scratchActive
          ? `Added ${letter}${n} on the scratch overlay — not counted toward the page total.`
          : `Added ${letter}${n} — subtracts ${formatArea(sfM2, units)} from the page total.`,
      );
      if (!scratchActive) maybeShowRenameTip();
    },
    [
      pendingOpening,
      plan,
      activeMeasurements,
      scratchActive,
      pageNum,
      persistActive,
      openingSizes,
      units,
      showToast,
      maybeShowRenameTip,
    ],
  );

  const setOpeningSf = useCallback(
    (id: string, m2: number) => {
      const items = (measurements[pageNum] ?? []).map((m) =>
        m.id === id && m.kind === 'opening' ? { ...m, sfM2: m2 } : m,
      );
      persistMeasurements(pageNum, items);
    },
    [measurements, pageNum, persistMeasurements],
  );

  const setOpeningAssignment = useCallback(
    (id: string, assignedTo: string | null) => {
      const items = (measurements[pageNum] ?? []).map((m) =>
        m.id === id && m.kind === 'opening' ? { ...m, assignedTo } : m,
      );
      persistMeasurements(pageNum, items);
    },
    [measurements, pageNum, persistMeasurements],
  );

  const deleteMeasurement = useCallback(
    (id: string) => {
      const items = (measurements[pageNum] ?? []).filter((m) => m.id !== id);
      persistMeasurements(pageNum, items);
      setSelectedId((sel) => (sel === id ? null : sel));
    },
    [measurements, pageNum, persistMeasurements],
  );

  /** Canvas-driven delete (the label's ✕, or Delete/Ctrl+Z while selecting) —
   *  always targets whichever layer is currently interactive (scratch while
   *  the overlay is on, else the real measurements). Panel rows are always
   *  the real layer, so they keep using deleteMeasurement above. */
  const deleteActiveMeasurement = useCallback(
    (id: string) => {
      if (scratchActive) {
        const items = (scratchMeasurements[pageNum] ?? []).filter((m) => m.id !== id);
        persistScratch(pageNum, items);
        setSelectedId((sel) => (sel === id ? null : sel));
      } else {
        deleteMeasurement(id);
      }
    },
    [scratchActive, scratchMeasurements, pageNum, persistScratch, deleteMeasurement],
  );

  /** Toolbar Clear button: wipe every measurement on the active layer for
   *  this page. Recoverable — the wiped state lands in History. */
  const clearAllActive = useCallback(() => {
    if (activeMeasurements.length === 0) return;
    persistActive(pageNum, []);
    setSelectedId(null);
    showToast(
      scratchActive ? 'Cleared the scratch overlay for this page.' : 'Cleared all measurements on this page.',
    );
  }, [activeMeasurements, persistActive, pageNum, scratchActive, showToast]);

  const setMeasurementHeights = useCallback(
    (ids: string[], meters: number) => {
      const items = (measurements[pageNum] ?? []).map((m) =>
        ids.includes(m.id)
          ? m.kind === 'area'
            ? { ...m, wallHeightM: meters, wallAreaM2: m.perimeterM * meters }
            : { ...m, wallHeightM: meters }
          : m,
      );
      persistMeasurements(pageNum, items);
    },
    [measurements, pageNum, persistMeasurements],
  );

  /** Change one measurement on this page (trade tools use this for
   *  their own data on it). The counts found from it on other sheets follow. */
  const editMeasurement = useCallback(
    (id: string, edit: (m: Measurement) => Measurement) => {
      const items = measurements[pageNum] ?? [];
      const before = items.find((m) => m.id === id);
      if (!before) return;
      const after = edit(before);
      persistMeasurements(pageNum, items.map((m) => (m === before ? after : m)));
      if (before.kind === 'count' && after.kind === 'count')
        for (const [n, list] of followCount(measurementsRef.current, pageNum, before, after)) persistMeasurements(n, list);
    },
    [measurements, pageNum, persistMeasurements],
  );

  const renameMeasurement = useCallback(
    (id: string, label: string) => editMeasurement(id, (m) => ({ ...m, label })),
    [editMeasurement],
  );

  // ---------- symbol counting ----------
  const countBox = countRun?.box;
  const countRunPage = countRun?.page;
  const runCount = useCallback(
    async (box: { x: number; y: number; w: number; h: number }, step: number, existingId: string | null) => {
      const viewer = viewerRef.current;
      const size = viewer?.pageSize();
      if (!viewer || !size || !plan) return;
      setCountBusy(true);
      // Let "Counting…" paint before the (synchronous) search.
      await new Promise((r) => setTimeout(r, 30));
      try {
        const pdfPage = await plan.doc.getPage(pageNum);
        let cached = countImgRef.current;
        if (!cached || cached.plan !== plan || cached.page !== pageNum) {
          countImgRef.current = null; // let the old one go before reading the next
          cached = { plan, page: pageNum, sheet: await CountSheet.read(pdfPage) };
          countImgRef.current = cached;
        }
        const { points: hits, others, example } = await countSymbol(cached.sheet, box, step);
        cached.example = example;
        if (hits.length === 0) {
          showToast('Nothing to count in that box — drag it around one symbol.');
          return;
        }
        const items = activeMeasurements;
        // One already counted as something else isn't counted (and priced) again,
        // unless that is what was boxed.
        const near = Math.min(box.w, box.h) / 3;
        const mid = { x: box.x + box.w / 2, y: box.y + box.h / 2 };
        const counted = items.filter((m): m is CountMeasurement => m.kind === 'count' && m.id !== existingId);
        const inOne = (p: PagePoint) => counted.find((m) => m.points.some((q) => pointDistance(p, q) < near));
        const again = !!inOne(mid);
        const taken = again ? [] : hits.filter(inOne);
        const points = taken.length ? hits.filter((p) => !taken.includes(p)) : hits;
        const free = again ? others : others.map((l) => l.filter((p) => !inOne(p))).filter((l) => l.length);
        let id = existingId;
        let next: Measurement[];
        if (id && items.some((m) => m.id === id && m.kind === 'count')) {
          next = items.map((m) => (m.id === id && m.kind === 'count' ? { ...m, points } : m));
        } else {
          id = newId();
          const n = items.filter((m) => m.kind === 'count').length + 1;
          next = [
            ...items,
            { id, kind: 'count' as const, label: `Count ${n}`, points, countAs: 'none' as const, createdAt: Date.now() },
          ];
        }
        persistActive(pageNum, next);
        setSelectedId(id);
        setCountRun({ id, page: pageNum, box, step, others: free.slice(0, COUNT_ALIKE_MAX), left: taken.length ? { n: taken.length, name: inOne(taken[0])!.label } : undefined, drawing: onOneDrawing(cached.sheet, points, box) ?? undefined });
        if (hits.length === 500) showToast('Stopped at 500 — box just one symbol, not a piece of wall.');
      } finally {
        setCountBusy(false);
      }
    },
    [plan, pageNum, activeMeasurements, persistActive, showToast],
  );

  /** A small picture of a look-alike, for the count card. */
  const drawAlike = useCallback(
    async (at: PagePoint, canvas: HTMLCanvasElement) => {
      if (!plan || !countBox || !countRunPage) return;
      const side = Math.max(countBox.w, countBox.h) * 1.5;
      const scale = canvas.width / side;
      const pdfPage = await plan.doc.getPage(countRunPage);
      const viewport = pdfPage.getViewport({ scale, offsetX: canvas.width / 2 - at.x * scale, offsetY: canvas.height / 2 - at.y * scale });
      await pdfPage.render({ canvasContext: canvas.getContext('2d')!, viewport, background: '#ffffff' }).promise;
    },
    [plan, countBox, countRunPage],
  );

  /** Look for the symbol just counted on the project's other sheets. Each
   *  sheet that has it gets its own count with the same name and tags; doing
   *  it again replaces those. */
  const countOtherSheets = useCallback(
    async (sheets: number[]) => {
      const run = countRun;
      const from = countImgRef.current;
      if (!run || !plan || !from?.example || from.plan !== plan || from.page !== run.page || countBusy || scratchActive) return;
      const src = (measurementsRef.current[run.page] ?? []).find((m) => m.id === run.id);
      if (!src || src.kind !== 'count') return;
      const { example } = from;
      const token = ++countStop.current;
      const found: string[] = [];
      let total = 0;
      // As on the first sheet: one already counted as something else isn't
      // counted (and priced) again, unless that is what was boxed.
      const near = Math.min(run.box.w, run.box.h) / 3;
      const inOne = (list: Measurement[], own: Measurement | undefined, p: PagePoint) =>
        list.some((m) => m.kind === 'count' && m !== own && m.points.some((q) => pointDistance(p, q) < near));
      const again = inOne(measurementsRef.current[run.page] ?? [], src, { x: run.box.x + run.box.w / 2, y: run.box.y + run.box.h / 2 });
      let left = 0;
      let failed = 0;
      setCountBusy(true);
      try {
        for (const [i, n] of sheets.entries()) {
          setCountProgress(`Looking on sheet ${i + 1} of ${sheets.length}…`);
          await new Promise((r) => setTimeout(r, 30));
          let points: PagePoint[] = [];
          try {
            const pdfPage = await plan.doc.getPage(n);
            points = await countSymbolOn(await CountSheet.read(pdfPage), example);
            // Free the sheet's drawing list: a big set would pile them up.
            pdfPage.cleanup();
          } catch {
            // One bad sheet (too big, damaged) doesn't stop the rest.
            failed++;
            continue;
          }
          if (token !== countStop.current) return;
          // Named or linked to a device while this was looking: use that.
          const now = (measurementsRef.current[run.page] ?? []).find((m) => m.id === run.id);
          if (now?.kind !== 'count') return;
          const before = measurementsRef.current[n] ?? [];
          const old = before.find((m) => m.kind === 'count' && m.foundFrom === src.id);
          if (!again) {
            const free = points.filter((p) => !inOne(before, old, p));
            left += points.length - free.length;
            points = free;
          }
          if (!points.length && !old) continue;
          const rest = before.filter((m) => m !== old);
          persistMeasurements(
            n,
            points.length
              ? [...rest, { ...now, id: old?.id ?? newId(), points, foundFrom: src.id, createdAt: Date.now() }]
              : rest,
          );
          if (points.length) {
            found.push(`${pageLabel(pagePropsMap, n)} (${points.length})`);
            total += points.length;
          }
        }
        const missed = failed ? ` ${failed} sheet${failed === 1 ? '' : 's'} couldn’t be read.` : '';
        showToast(
          (found.length
            ? `Found ${total} more: ${found.slice(0, 4).join(', ')}${found.length > 4 ? ` and ${found.length - 4} more sheets` : ''}. Check them on each sheet.`
            : 'None on the other sheets.') + (left ? ` Left out ${left} already counted as something else.` : '') + missed,
        );
      } finally {
        setCountProgress(null);
        setCountBusy(false);
      }
    },
    [countRun, plan, countBusy, scratchActive, persistMeasurements, pagePropsMap, showToast],
  );
  // Closing or switching the project ends a search under way.
  useEffect(
    () => () => {
      countStop.current++;
    },
    [plan],
  );

  const handleCountBox = useCallback(
    (a: PagePoint, b: PagePoint) => {
      if (countBusy) return;
      const box = { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y) };
      void runCount(box, COUNT_DEFAULT_STEP, null);
    },
    [countBusy, runCount],
  );

  /** Count mode click: on a marker of another count → select that count;
   *  on a marker of the selected count → remove it; elsewhere → add one. */
  const handleCountClick = useCallback(
    (p: PagePoint, tol: number) => {
      if (countBusy) return;
      const items = activeMeasurements;
      const near = (m: Measurement) =>
        m.kind === 'count' ? m.points.findIndex((q) => pointDistance(q, p) < tol) : -1;
      const sel = items.find((m) => m.id === selectedId && m.kind === 'count');
      const other = items.find((m) => m.kind === 'count' && m.id !== selectedId && near(m) >= 0);
      if (other) {
        setSelectedId(other.id);
        return;
      }
      if (!sel || sel.kind !== 'count') {
        showToast('Drag a box around one symbol to count every copy on this page.');
        return;
      }
      const i = near(sel);
      const points = i >= 0 ? sel.points.filter((_, j) => j !== i) : [...sel.points, p];
      if (points.length === 0) {
        persistActive(pageNum, items.filter((m) => m.id !== sel.id));
        setSelectedId(null);
        showToast(`Removed ${sel.label}.`);
        return;
      }
      persistActive(pageNum, items.map((m) => (m.id === sel.id ? { ...sel, points } : m)));
    },
    [countBusy, activeMeasurements, selectedId, persistActive, pageNum, showToast],
  );

  const updateActiveCount = useCallback(
    (id: string, patch: Partial<Pick<CountMeasurement, 'label' | 'countAs'>>) => {
      if (!scratchActive) return editMeasurement(id, (m) => (m.kind === 'count' ? { ...m, ...patch } : m));
      persistActive(
        pageNum,
        activeMeasurements.map((m) => (m.id === id && m.kind === 'count' ? { ...m, ...patch } : m)),
      );
    },
    [activeMeasurements, persistActive, pageNum, scratchActive, editMeasurement],
  );

  const setMeasurementPurpose = useCallback(
    (id: string, purpose: MeasureChoice) => {
      const items = (measurements[pageNum] ?? []).map((m): Measurement => {
        if (m.id !== id) return m;
        if (m.kind === 'ceiling') {
          const { purpose: _old, ...rest } = m;
          return purpose === 'ceiling' ? rest : { ...rest, purpose: purpose as Exclude<ShapePurpose, 'ceiling'> };
        }
        if (m.kind !== 'length' || shapeOf(purpose) === 'ceiling') return m;
        // "Both sides" is for inside walls only.
        const { sides: _sides, ...rest } = m;
        return { ...(purpose === 'wall' ? m : rest), purpose: purpose as RunPurpose };
      });
      persistMeasurements(pageNum, items);
    },
    [measurements, pageNum, persistMeasurements],
  );

  const setMeasurementSides = useCallback(
    (id: string, sides: 1 | 2) => {
      const items = (measurements[pageNum] ?? []).map((m) => {
        if (m.id !== id || m.kind !== 'length') return m;
        const { sides: _old, ...rest } = m;
        return sides === 2 ? { ...rest, sides: 2 as const } : rest;
      });
      persistMeasurements(pageNum, items);
    },
    [measurements, pageNum, persistMeasurements],
  );

  const toggleRoomWalls = useCallback(
    (id: string) => {
      const items = (measurements[pageNum] ?? []).map((m) => {
        if (m.id !== id || m.kind !== 'area') return m;
        const { wallsOff: off, ...rest } = m;
        return off ? rest : { ...rest, wallsOff: true as const };
      });
      persistMeasurements(pageNum, items);
    },
    [measurements, pageNum, persistMeasurements],
  );

  // Right-click menu on a measurement (plan or list).
  const [measureMenu, setMeasureMenu] = useState<{ id: string; x: number; y: number; win?: Window | null } | null>(null);
  useEffect(() => setMeasureMenu(null), [pageNum, plan]);

  /** Centre the view on some points and zoom so they fill the screen. */
  const zoomToPoints = useCallback(
    (pts: PagePoint[], least = 80) => {
      const ps = viewerRef.current?.pageSize();
      const el = document.querySelector('.viewer') as HTMLElement | null;
      if (!ps || !el) return;
      if (pts.length === 0) return;
      const rot = pageRotation(pagePropsMap, pageNum);
      const fwd = (p: PagePoint): PagePoint =>
        rot === 90
          ? { x: ps.h - p.y, y: p.x }
          : rot === 180
            ? { x: ps.w - p.x, y: ps.h - p.y }
            : rot === 270
              ? { x: p.y, y: ps.w - p.x }
              : p;
      const q = pts.map(fwd);
      const x0 = Math.min(...q.map((p) => p.x));
      const x1 = Math.max(...q.map((p) => p.x));
      const y0 = Math.min(...q.map((p) => p.y));
      const y1 = Math.max(...q.map((p) => p.y));
      const bw = Math.max(x1 - x0, least);
      const bh = Math.max(y1 - y0, least);
      const zoom = Math.min(4, Math.max(0.05, Math.min(el.clientWidth / (bw * 1.4), el.clientHeight / (bh * 1.4))));
      setView({
        zoom,
        panX: el.clientWidth / 2 - ((x0 + x1) / 2) * zoom,
        panY: el.clientHeight / 2 - ((y0 + y1) / 2) * zoom,
      });
    },
    [pagePropsMap, pageNum],
  );
  const zoomToMeasurement = useCallback(
    async (m: Measurement) => {
      let pts: PagePoint[] = [];
      if (m.kind === 'opening') pts = [m.point];
      else if (m.kind === 'area') {
        if (m.maskDataUrl && m.maskRect) pts = await maskBounds(m.maskDataUrl, m.maskRect);
      } else pts = m.points;
      if (pts.length === 0) return;
      zoomToPoints(pts);
      setSelectedId(m.id);
    },
    [zoomToPoints],
  );

  const setCountAs = useCallback(
    (id: string, countAs: CountAs) => editMeasurement(id, (m) => (m.kind === 'count' ? { ...m, countAs } : m)),
    [editMeasurement],
  );

  // ---------- Quick Area ----------
  const cancelQa = useCallback(() => {
    setQa(null);
    setQaValues(null);
    setQaBusy(false);
  }, []);

  // Offer the sheet's own written scale while the page has none.
  useEffect(() => {
    setSheetScale(null);
    if (!plan || scale) return;
    let live = true;
    void plan.doc
      .getPage(pageNum)
      .then((page) => readSheetScale(page))
      .then((s) => {
        if (live) setSheetScale(s);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [plan, pageNum, scale]);

  // The plan's own written dimensions, read once per page once it has a
  // scale: they confirm the scale, or show it's off.
  const [dimRead, setDimRead] = useState<{ key: string; ms: DimMeasure[]; multiScale: boolean } | null>(null);
  const dimCacheRef = useRef(new Map<string, { key: string; ms: DimMeasure[]; multiScale: boolean }>());
  const dimKey = plan ? `${plan.fingerprint}:${pageNum}` : '';
  const hasScale = !!scale;
  useEffect(() => {
    if (!plan || !hasScale) return;
    const cached = dimCacheRef.current.get(dimKey);
    if (cached) {
      setDimRead(cached);
      return;
    }
    let live = true;
    void plan.doc
      .getPage(pageNum)
      .then(async (page) => {
        const [ms, lines] = await Promise.all([readDimensions(page), readPageLines(page)]);
        const read = { key: dimKey, ms, multiScale: lines ? scaleRatiosOnSheet(lines.lines).length > 1 : false };
        dimCacheRef.current.set(dimKey, read);
        if (live) setDimRead(read);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [plan, pageNum, dimKey, hasScale]);
  // Dimensions inside a drawing box belong to that drawing's scale; the
  // rest judge the page scale.
  const dimVerdict = useMemo(
    () =>
      scale && dimRead?.key === dimKey
        ? judgeScale(
            dimRead.ms.filter((m) => !areaAt(scale, { x: m.dim.cx, y: m.dim.cy })),
            scale.pointsPerMeter,
          )
        : null,
    [scale, dimRead, dimKey],
  );
  // A sheet of drawings at several scales gets no sheet-wide warning until
  // its other drawings are boxed.
  const multiScaleUnboxed = !!dimRead?.multiScale && !scale?.areas?.length;
  const dimWarning =
    dimVerdict?.kind === 'disagree' && !multiScaleUnboxed && !scale?.dimsIgnored ? dimVerdict : null;
  const [scaleDraft, setScaleDraft] = useState<ScaleAreaDraft | null>(null);
  const boxingUnitRef = useRef<string | null>(null);
  const addUnitBoxRef = useRef<(r: { x: number; y: number; w: number; h: number }) => void>(() => {});
  const handleScaleAreaBox = useCallback(
    (a: PagePoint, b: PagePoint) => {
      if (!plan) return;
      const rect = { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y) };
      if (boxingUnitRef.current) return addUnitBoxRef.current(rect);
      setScaleDraft({ ...rect, note: null });
      // A scale note inside the box, or just under it (drawing titles sit
      // below their drawing).
      void plan.doc
        .getPage(pageNum)
        .then(readPageLines)
        .then((lines) => {
          if (!lines) return;
          const notes = scaleNotesWithPos(lines.lines)
            .map((n) => ({ n, cx: n.x + n.w / 2, cy: n.y + n.h / 2 }))
            .filter(
              ({ cx, cy }) =>
                cx >= rect.x - 20 &&
                cx <= rect.x + rect.w + 20 &&
                cy >= rect.y &&
                cy <= rect.y + rect.h + Math.max(40, rect.h * 0.25),
            );
          if (!notes.length) return;
          const bottom = rect.y + rect.h;
          const best = notes.reduce((p, q) => (Math.abs(q.cy - bottom) < Math.abs(p.cy - bottom) ? q : p)).n;
          setScaleDraft((d) => (d && d.x === rect.x && d.y === rect.y ? { ...d, note: { ratio: best.ratio, text: best.text } } : d));
        })
        .catch(() => {});
    },
    [plan, pageNum],
  );
  const checkScaleDraft = useCallback(
    (ratio: number): DraftDimCheck => {
      if (!scaleDraft || dimRead?.key !== dimKey) return null;
      const r = scaleDraft;
      const inside = dimRead.ms.filter((m) => m.dim.cx >= r.x && m.dim.cx <= r.x + r.w && m.dim.cy >= r.y && m.dim.cy <= r.y + r.h);
      const v = judgeScale(inside, pointsPerMeterFromRatio(ratio));
      if (!v) return null;
      return v.kind === 'agree' ? { kind: 'agree', n: v.check.agree } : { kind: 'disagree', n: v.check.agree, ratio: v.ratio };
    },
    [scaleDraft, dimRead, dimKey],
  );
  // Dimensions agree: the scale is confirmed, no double-check needed.
  // Disagree: close the double-check prompt so the warning is seen.
  useEffect(() => {
    if (!scale || !dimVerdict) return;
    if (dimVerdict.kind === 'agree' && !scale.verified) {
      setPageScale({
        ...scale,
        verified: true,
        axisCheckPassed: true,
        confirmedByDims: dimVerdict.check.agree,
        timestamp: Date.now(),
      });
      setFlow((f) => (f.step === 'axisPrompt' ? { step: 'idle' } : f));
      showToast(`Scale confirmed ✓ ${dimVerdict.check.agree} dimensions written on the plan match it.`);
    } else if (dimWarning) {
      setFlow((f) => (f.step === 'axisPrompt' ? { step: 'idle' } : f));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dimVerdict]);

  // Scanned sheets: said up front (nothing can be read from the text, and
  // fills follow faint lines).
  const [scanInfo, setScanInfo] = useState<{ key: string; info: ScanInfo } | null>(null);
  useEffect(() => {
    if (!plan) return;
    const key = `${plan.fingerprint}:${pageNum}`;
    let live = true;
    void plan.doc
      .getPage(pageNum)
      .then(readScanInfo)
      .then((info) => {
        if (live) setScanInfo({ key, info });
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [plan, pageNum]);
  const scan = scanInfo && plan && scanInfo.key === `${plan.fingerprint}:${pageNum}` && scanInfo.info.scanned ? scanInfo.info : null;
  const scanWords = scan
    ? `This sheet is a scanned picture${scan.dpi && scan.dpi < LOW_DPI ? `, and a low-resolution one (about ${scan.dpi} dpi)` : ''}`
    : '';

  // Changing page abandons anything half-done on the old page: an unfinished
  // chain, the first click of a scale, an open Quick Area room. Otherwise the
  // next click lands on the NEW page and mixes the two (a scale built from
  // points on two pages, a page-2 room saved onto page 3).
  useEffect(() => {
    resetInteraction();
    cancelQa();
    setFlow((f) => (f.step === 'idle' ? f : { step: 'idle' }));
    roomFinderRef.current = null; // free the old page's Quick Area masks
  }, [pageNum, plan, resetInteraction, cancelQa]);

  /** Display/area mask: the room's solid region (fill + interior holes +
   *  their outlines, grown back out to the drawn wall lines), minus cut-outs. */
  const qaComposite = useCallback((sess: QaSession): FillMask => {
    const n = sess.base.data.length;
    const out = sess.base.data.slice();
    for (const c of sess.cutouts) {
      for (let i = 0; i < n; i++) if (c.mask[i]) out[i] = 0;
    }
    return { ...sess.base, data: out };
  }, []);

  const qaNumbers = useCallback(
    (sess: QaSession) => {
      if (!scale) return { floorAreaM2: 0, perimeterM: 0 };
      return roomNumbers({
        base: sess.base,
        composite: qaComposite(sess).data,
        barrier: sess.barrier,
        bigBarrier: sess.bigBarrier,
        cleaned: sess.cleaned,
        holes: sess.cutouts.filter((c) => c.kind === 'flood').map((c) => c.mask),
        polys: sess.cutouts.filter((c) => c.kind === 'poly').map((c) => c.mask),
        pointsPerMeter: sess.ppm,
      });
    },
    [scale, qaComposite],
  );

  const handleQuickAreaClick = useCallback(
    async (p: PagePoint) => {
      if (!scale || !plan) return;
      // Keep going: a click outside the room on screen keeps that room
      // first (a click inside it just fills it again, as before).
      let kept: QaValues | null = null;
      if (qaKeepGoing && qa && qa.sub === 'fill' && qaValues) {
        // A click right on the room's own edge (within 2 px) counts as inside.
        const ix = Math.floor(p.x / qa.base.pointsPerPixel);
        const iy = Math.floor(p.y / qa.base.pointsPerPixel);
        let inside = false;
        for (let dy = -2; dy <= 2 && !inside; dy++)
          for (let dx = -2; dx <= 2 && !inside; dx++) {
            const x = ix + dx;
            const y = iy + dy;
            inside = x >= 0 && y >= 0 && x < qa.base.width && y < qa.base.height && !!qa.base.data[y * qa.base.width + x];
          }
        if (!inside) {
          kept = qaValues;
          acceptQaRef.current();
        }
      }
      setQaBusy(true);
      try {
        const raster = await viewerRef.current?.getPageRaster();
        if (!raster) return;
        const bx = p.x / raster.pointsPerPixel;
        const by = p.y / raster.pointsPerPixel;
        const ctx = raster.canvas.getContext('2d');
        if (!ctx) return;

        if (!qa || qa.sub === 'fill') {
          // One prepared finder per page raster: clicking a second room on
          // the same page skips the wall-map work entirely.
          const ppm = pointsPerMeterAt(scale, p);
          let ready = roomFinderRef.current;
          if (ready?.raster !== raster || ready.ppm !== ppm) {
            // Without a scale there is no telling a wall from other lines.
            const rooms = ppm ? await readRoomPlan(await plan.doc.getPage(pageNum), 1 / raster.pointsPerPixel, ppm) : null;
            const img = rooms?.walls ?? ctx.getImageData(0, 0, raster.canvas.width, raster.canvas.height);
            ready = { raster, ppm, finder: prepareRoomFinder(img, rooms ?? undefined) };
            roomFinderRef.current = ready;
          }
          const room = ready.finder.fillAt(bx, by, raster.pointsPerPixel, ppm);
          // Diagnostics: stash the cleaned barrier + fill as an image for tuning
          // (window.__qaBarrier in DevTools).
          if (room) {
            const dbg = document.createElement('canvas');
            dbg.width = raster.canvas.width;
            dbg.height = raster.canvas.height;
            const dctx = dbg.getContext('2d');
            if (dctx) {
              dctx.drawImage(raster.canvas, 0, 0);
              const im = dctx.getImageData(0, 0, dbg.width, dbg.height);
              for (let i = 0; i < room.cleaned.length; i++) {
                const o = i * 4;
                if (room.area.data[i]) {
                  im.data[o] = Math.round(im.data[o] * 0.6 + 40);
                  im.data[o + 1] = Math.round(im.data[o + 1] * 0.6 + 90);
                  im.data[o + 2] = 255;
                  im.data[o + 3] = 255;
                } else if (room.cleaned[i]) {
                  im.data[o] = 255;
                  im.data[o + 1] = 0;
                  im.data[o + 2] = 200;
                  im.data[o + 3] = 160;
                }
              }
              dctx.putImageData(im, 0, 0);
            }
            (window as unknown as { __qaBarrier?: HTMLCanvasElement }).__qaBarrier = dbg;
          }
          if (!room) {
            showToast('Couldn’t find a closed room there — click the middle of a room, or use Measure for open areas.');
            return;
          }
          const session: QaSession = {
            raster,
            base: room.area,
            barrier: room.barrier,
            bigBarrier: room.bigBarrier,
            cleaned: room.cleaned,
            cutouts: [],
            sub: qa?.sub === 'cutout' ? 'cutout' : 'fill',
            ppm,
          };
          setQa(session);
          const nums = qaNumbers(session);
          const m2PerPx = (raster.pointsPerPixel / ppm) ** 2;
          const bandsM2 = room.wallBands
            ? { centre: room.wallBands.centrePx * m2PerPx, outside: room.wallBands.outsidePx * m2PerPx }
            : null;
          const fallbackName = `Room ${activeMeasurements.filter((m) => m.kind === 'area').length + (kept ? 2 : 1)}`;
          const lastAuto = qaAutoName.current;
          qaAutoName.current = fallbackName;
          setQaValues((prev) => ({
            // A name you typed for this room stays; one we filled in follows the click.
            name: !kept && prev && prev.name !== lastAuto ? prev.name : fallbackName,
            floorAreaM2: nums.floorAreaM2,
            perimeterM: nums.perimeterM,
            filled: nums,
            // The next room keeps the ceiling height you set on the last one.
            wallHeightM: kept?.wallHeightM ?? prev?.wallHeightM ?? defaultHeightM,
            printed: null,
            bandsM2,
          }));
          // The plan's own printed area for this room, if it has one.
          const key = `${plan.fingerprint}:${pageNum}`;
          if (areaLabelsRef.current?.key !== key) {
            const lines = plan.doc
              .getPage(pageNum)
              .then(readPageLines)
              .then((r) => r?.lines ?? [])
              .catch(() => [] as TextLine[]);
            areaLabelsRef.current = { key, lines, labels: lines.then(areaLabelsFromLines) };
          }
          const fillSeq = ++qaFillSeq.current;
          // The room's own name, when the plan prints one inside it.
          void areaLabelsRef.current.lines.then((lines) => {
            if (fillSeq !== qaFillSeq.current) return;
            const planName = roomNameInRoom(lines, room.area, p);
            if (!planName) return;
            setQaValues((v) => {
              if (!v || v.name !== fallbackName) return v;
              qaAutoName.current = planName;
              return { ...v, name: planName };
            });
          });
          void areaLabelsRef.current.labels.then((labels) => {
            if (fillSeq !== qaFillSeq.current) return;
            const hit = printedAreaInRoom(labels, room.area, p);
            if (!hit) {
              setQaValues((v) => (v ? { ...v, noSize: true } : v));
              return;
            }
            // A room that matches its printed area teaches how this sheet
            // measures (inside faces, wall centres or outside of the walls).
            // This room's own say is left out, so it can't vouch for itself.
            const taught = planConventionRef.current.get(key) ?? new Map<string, AreaConvention>();
            planConventionRef.current.set(key, taught);
            const labelKey = `${hit.label.x},${hit.label.y}`;
            taught.delete(labelKey);
            const sheet = sheetConvention([...taught.values()]);
            const match =
              hit.rooms === 1
                ? matchConvention(
                    conventionAreas({ floorAreaM2: nums.floorAreaM2, bandsM2 }),
                    hit.label.m2,
                    nums.floorAreaM2,
                    sheet.key,
                    sheet.sure,
                  )
                : null;
            if (match) taught.set(labelKey, match.key);
            const pageConvention = sheet.key ?? match?.key;
            setQaValues((v) =>
              v ? { ...v, printed: { m2: hit.label.m2, text: hit.label.text, rooms: hit.rooms, pageConvention, pageSure: sheet.sure } } : v,
            );
          });
        } else if (qa.sub === 'cutout') {
          // Cut out: flood the non-barrier region at the click; whatever of
          // it lies inside the measured room is subtracted.
          const composite = qaComposite(qa);
          const compositePx = maskPixelCount(composite.data);
          const region = floodFillFromBarrier(qa.barrier, qa.base.width, qa.base.height, bx, by);
          if (!region) {
            showToast('Nothing closed-off to cut there — click inside an obstacle like an island.');
            return;
          }
          const regionPx = maskPixelCount(region.data);
          if (regionPx > compositePx * 0.5) {
            showToast('That spot isn’t closed off — it leaks way outside the room.');
            return;
          }
          const removed = new Uint8Array(region.data.length);
          let removedPx = 0;
          for (let i = 0; i < region.data.length; i++) {
            if (region.data[i] && composite.data[i]) {
              removed[i] = 1;
              removedPx++;
            }
          }
          if (removedPx < 4) {
            showToast('That’s outside the shaded room area — click inside an obstacle in the room.');
            return;
          }
          const mPerPx = qa.base.pointsPerPixel / qa.ppm;
          const cutouts: QaCutoutEntry[] = [
            ...qa.cutouts,
            { kind: 'flood', mask: removed, areaM2: removedPx * mPerPx * mPerPx },
          ];
          setQa({ ...qa, cutouts });
          const nums = qaNumbers({ ...qa, cutouts });
          setQaValues((v) => (v ? { ...v, ...nums, filled: nums } : v));
        }
      } finally {
        setQaBusy(false);
      }
    },
    [scale, plan, qa, qaValues, qaKeepGoing, qaNumbers, activeMeasurements, units, showToast],
  );

  /** Hand-drawn polygon cut-out (Quick Area "Draw a cut-out"). */
  const handleCutoutPolygon = useCallback(
    (points: PagePoint[]) => {
      if (!qa || !scale) return;
      const mask = polygonToMask(
        points,
        qa.base.width,
        qa.base.height,
        qa.base.pointsPerPixel,
      );
      // Only the part inside the measured room counts.
      const composite = qaComposite(qa);
      const removed = new Uint8Array(mask.length);
      let removedPx = 0;
      for (let i = 0; i < mask.length; i++) {
        if (mask[i] && composite.data[i]) {
          removed[i] = 1;
          removedPx++;
        }
      }
      if (removedPx < 4) {
        showToast('Draw the cut-out inside the shaded room area.');
        return;
      }
      const mPerPx = qa.base.pointsPerPixel / qa.ppm;
      const cutouts: QaCutoutEntry[] = [
        ...qa.cutouts,
        { kind: 'poly', mask: removed, areaM2: removedPx * mPerPx * mPerPx },
      ];
      setQa({ ...qa, cutouts });
      const nums = qaNumbers({ ...qa, cutouts });
      setQaValues((v) => (v ? { ...v, ...nums, filled: nums } : v));
      showToast('Cut-out added.');
    },
    [qa, scale, qaComposite, qaNumbers, showToast],
  );

  const acceptQa = useCallback(() => {
    if (!qa || !qaValues || !scale || !plan) return;
    const composite = qaComposite(qa);
    const tint: [number, number, number, number] = [13, 138, 79, 70]; // rooms = green
    const redTint: [number, number, number, number] = [214, 48, 49, 110];
    const full = maskToCanvas(composite, tint);
    const cutoutUnion = new Uint8Array(qa.base.data.length);
    let hasCutouts = false;
    for (const c of qa.cutouts) {
      for (let i = 0; i < cutoutUnion.length; i++) {
        if (c.mask[i]) {
          cutoutUnion[i] = 1;
          hasCutouts = true;
        }
      }
    }
    const cutCanvas = hasCutouts
      ? maskToCanvas({ ...qa.base, data: cutoutUnion }, redTint)
      : null;
    // Only the room's own part of the page, and small: all projects share
    // about 5 MB of storage, and this is most of what a room takes.
    const { width: W, height: H } = full;
    let [x0, y0, x1, y1] = [W, H, 0, 0];
    for (let i = 0; i < composite.data.length; i++) {
      if (!composite.data[i] && !cutoutUnion[i]) continue;
      const x = i % W;
      const y = (i / W) | 0;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
    if (x1 < x0) [x0, y0, x1, y1] = [0, 0, W - 1, H - 1];
    const [w, h] = [x1 - x0 + 1, y1 - y0 + 1];
    const scaleDown = Math.min(1, 960 / W, 300 / Math.max(w, h));
    const shrink = (src: HTMLCanvasElement) => {
      const small = document.createElement('canvas');
      small.width = Math.max(1, Math.round(w * scaleDown));
      small.height = Math.max(1, Math.round(h * scaleDown));
      small.getContext('2d')?.drawImage(src, x0, y0, w, h, 0, 0, small.width, small.height);
      return small.toDataURL('image/png');
    };
    const check = roomToCheck(qaValues);
    const m: AreaMeasurement = {
      id: newId(),
      kind: 'area',
      label: qaValues.name || 'Room',
      floorAreaM2: qaValues.floorAreaM2,
      perimeterM: qaValues.perimeterM,
      wallHeightM: qaValues.wallHeightM,
      wallAreaM2: qaValues.perimeterM * qaValues.wallHeightM,
      cutouts: qa.cutouts.map((c) => ({ areaM2: c.areaM2, kind: c.kind })),
      ...(check ? { check } : {}),
      maskDataUrl: shrink(full),
      cutoutsDataUrl: cutCanvas ? shrink(cutCanvas) : undefined,
      maskRect: { qx: (x0 / W) * qa.raster.pageW, qy: (y0 / H) * qa.raster.pageH, qw: (w / W) * qa.raster.pageW, qh: (h / H) * qa.raster.pageH },
      createdAt: Date.now(),
    };
    persistActive(pageNum, [...activeMeasurements, m]);
    showToast(
      check?.planM2 !== undefined
        ? `Saved ${m.label}, but the plan says ${formatArea(check.planM2, units)}. It’s marked to check in your list.`
        : `Saved ${m.label}: ${formatArea(m.floorAreaM2, units)}, walls ≈ ${formatArea(m.wallAreaM2, units)}.${
            scratchActive ? ' (scratch — not counted)' : check ? ' Not checked yet: it’s marked in your list.' : ''
          }`,
    );
    if (!scratchActive) maybeShowRenameTip();
    cancelQa();
  }, [
    qa,
    qaValues,
    scale,
    plan,
    pageNum,
    activeMeasurements,
    scratchActive,
    persistActive,
    units,
    showToast,
    cancelQa,
    qaComposite,
    maybeShowRenameTip,
  ]);
  acceptQaRef.current = acceptQa;

  // ---------- navigation & modes ----------
  const gotoPage = useCallback(
    (n: number) => {
      if (!plan) return;
      // Page numbers navigate the SELECTED subset (1-based position).
      if (selectedPages.length > 0) {
        const pos = Math.min(selectedPages.length, Math.max(1, n));
        setPageNum(selectedPages[pos - 1] + 1);
      } else {
        setPageNum(plan.pages[Math.min(plan.pages.length, Math.max(1, n)) - 1]);
      }
      setSelectedId(null);
      setPendingOpening(null);
    },
    [plan, selectedPages],
  );

  // prev/next move within the selected subset, in original order
  const pageOffset = useCallback(
    (delta: number) => {
      if (!plan) return;
      const pages = selectedPages.length > 0 ? selectedPages : plan.pages.map((n) => n - 1);
      const pos = pages.indexOf(pageNum - 1);
      const next = pos === -1 ? 0 : Math.min(pages.length - 1, Math.max(0, pos + delta));
      setPageNum(pages[next] + 1);
      setSelectedId(null);
      setPendingOpening(null);
    },
    [plan, selectedPages, pageNum],
  );

  const changeMode = useCallback(
    (m: ToolMode) => {
      setMode((prev) => {
        if (prev === 'quickArea' && m !== 'quickArea') cancelQa();
        if (prev === 'count' && m !== 'count') {
          setCountRun(null);
          countImgRef.current = null;
          countStop.current++;
        }
        if (prev === 'scaleArea' && m !== 'scaleArea') {
          setScaleDraft(null);
          setBoxingUnit(null);
        }
        return m;
      });
      setToolHint(null);
      setPendingOpening(null);
      resetInteraction();
    },
    [resetInteraction, cancelQa],
  );

  const toggleUnits = useCallback(() => {
    setUnits((u) => {
      const next: UnitSystem = u === 'imperial' ? 'metric' : 'imperial';
      saveUnits(next);
      return next;
    });
  }, []);

  // If the current page loses its scale while measuring, fall back to pan.
  useEffect(() => {
    if ((mode === 'measure' || mode === 'quickArea') && !scale) {
      if (mode === 'quickArea') cancelQa();
      setMode('pan');
    }
  }, [mode, scale, cancelQa]);

  // ---------- the Paint tool ----------
  // ---------- quote ----------
  const measuredPages = useMemo(() => {
    if (!plan) return [];
    return Object.entries(measurements)
      .map(([p, items]) => ({
        pageNum: parseInt(p, 10),
        items,
        defaultHeightM,
        deduct: loadDeductOpenings(plan.fingerprint, parseInt(p, 10)),
      }))
      // Pages removed via Edit pages keep their data (in case they're added
      // back) but must not count — same rule as the panel and dashboard.
      .filter(
        (pg) => pg.items.length > 0 && (selectedPages.length === 0 || selectedPages.includes(pg.pageNum - 1)),
      );
    // `deduct` is this page's tick, saved above: reading it again when it
    // changes keeps the job's price in step.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plan, measurements, defaultHeightM, selectedPages, deduct]);

  // ---------- floors and units ----------
  const [areasTick, setAreasTick] = useState(0);
  const areas = useMemo(
    () => (currentProject ? loadAreas(currentProject.id) : NO_AREAS),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- saved again: read again
    [currentProject?.id, areasTick],
  );
  const setAreas = useCallback(
    (change: (a: Areas) => Areas) => {
      if (!currentProject) return;
      // Not saved: nothing to read again (and reading it again would try again).
      if (!saveAreas(currentProject.id, change(loadAreas(currentProject.id)))) return showToast('Couldn’t save that: this computer’s storage for the app is full.');
      setAreasTick((n) => n + 1);
    },
    [currentProject, showToast],
  );
  const pageLabelOf = useCallback((n: number) => pageLabel(pagePropsMap, n), [pagePropsMap]);
  const parts = useMemo(() => partsOf(measuredPages, areas, pageLabelOf), [measuredPages, areas, pageLabelOf]);
  /** What's priced: a floor or unit that repeats is in it that many times. */
  const quotePages = useMemo(() => repeated(parts), [parts]);
  const [areasOpen, setAreasOpen] = useState(false);
  /** The unit being boxed on the plan. */
  const [boxingUnit, setBoxingUnit] = useState<string | null>(null);
  const boxing = areas.units.find((u) => u.id === boxingUnit) ?? null;
  boxingUnitRef.current = boxingUnit;
  addUnitBoxRef.current = (r) =>
    setAreas((a) => ({ ...a, units: a.units.map((u) => (u.id === boxingUnit ? { ...u, boxes: [...u.boxes, { ...r, id: newId(), page: pageNum }] } : u)) }));
  const inUnit = (id: string) => parts.reduce((s, p) => s + (p.unit?.id === id ? p.page.items.length : 0), 0);
  /** Move what's on this sheet along with its drawing, or back. */
  const moveWithDrawing = (back: boolean) => {
    const c = changes.sheets[pageNum];
    if (!c) return;
    const [dx, dy] = back ? [-c.dx, -c.dy] : [c.dx, c.dy];
    const shift = <B extends { x: number; y: number }>(b: B): B => ({ ...b, x: b.x + dx, y: b.y + dy });
    if (!plan) return;
    // Not a step to undo (its button puts it back): the steps there are
    // move along, so undoing one doesn't leave the rest behind.
    const all = (items: Measurement[]) => items.map((m) => movedBy(m, dx, dy));
    const steps = <E extends { items: Measurement[] }>(h: Record<string, E[]>): Record<string, E[]> => {
      const key = `main:${pageNum}`;
      return h[key] ? { ...h, [key]: h[key].map((e) => ({ ...e, items: all(e.items) })) } : h;
    };
    setHistory(steps);
    setRedo(steps);
    const items = all(measurementsRef.current[pageNum] ?? []);
    measurementsRef.current = { ...measurementsRef.current, [pageNum]: items };
    setMeasurements((prev) => ({ ...prev, [pageNum]: items }));
    saveMeasurements(plan.fingerprint, pageNum, items);
    if (scale?.areas?.length) setPageScale({ ...scale, areas: scale.areas.map(shift) });
    if (areas.units.some((u) => u.boxes.some((b) => b.page === pageNum)))
      setAreas((a) => ({ ...a, spots: {}, units: a.units.map((u) => ({ ...u, boxes: u.boxes.map((b) => (b.page === pageNum ? shift(b) : b)) })) }));
    for (const way of ['undo', 'redo'] as const) noteSteps.current[way] = noteSteps.current[way].map((s) => (s.page === pageNum ? { ...s, list: s.list.map(shift) } : s));
    if (notesRef.current[pageNum]?.length) writeNotes(pageNum, notesRef.current[pageNum].map(shift), 'none');
    changes.put(pageNum, { ...c, moved: !back });
  };
  const spotsHere = changes.was ? changes.sheets[pageNum] : undefined;
  // ---------- notes and highlights ----------
  const [notes, setNotes] = useState<PlanNotes>({});
  const notesRef = useRef(notes);
  const [noteColor, setNoteColor] = useState<NoteColor>('yellow');
  const [notesShown, setNotesShown] = useState(true);
  const [noteOpen, setNoteOpen] = useState<string | null>(null);
  /** Ctrl+Z and Ctrl+Y while writing on the plan: sheets as they were. */
  const noteSteps = useRef<{ undo: { page: number; list: PlanNote[] }[]; redo: { page: number; list: PlanNote[] }[] }>({ undo: [], redo: [] });
  const notesOf = plan?.fingerprint;
  useEffect(() => {
    notesRef.current = notesOf ? loadNotes(notesOf) : {};
    noteSteps.current = { undo: [], redo: [] };
    setNotes(notesRef.current);
    setNoteOpen(null);
  }, [notesOf]);
  useEffect(() => setNoteOpen(null), [pageNum]);
  const writeNotes = useCallback(
    (page: number, list: PlanNote[], step: 'new' | 'undo' | 'redo' | 'none' = 'new') => {
      if (!notesOf) return;
      const steps = noteSteps.current;
      const before = { page, list: notesRef.current[page] ?? [] };
      if (step === 'undo') steps.redo.push(before);
      else if (step !== 'none') steps.undo = [...steps.undo, before].slice(-50);
      if (step === 'new') steps.redo = [];
      if (!saveNotes(notesOf, page, list)) showToast('Couldn’t save that: this computer’s storage for the app is full.');
      notesRef.current = { ...notesRef.current, [page]: list };
      setNotes(notesRef.current);
    },
    [notesOf, showToast],
  );
  const stepNotes = (way: 'undo' | 'redo') => {
    const last = noteSteps.current[way].pop();
    if (!last) return showToast(way === 'undo' ? 'No note to undo.' : 'No note to redo.');
    setNoteOpen(null);
    writeNotes(last.page, last.list, way);
    if (last.page !== pageNum) setPageNum(last.page);
  };
  const pageNotes = notes[pageNum] ?? [];
  const openNote = pageNotes.find((n) => n.id === noteOpen);
  const addNote = (n: Pick<PlanNote, 'x' | 'y' | 'w' | 'h'>) => {
    setNotesShown(true);
    const note: PlanNote = { id: newId(), text: '', color: noteColor, createdAt: Date.now(), ...n };
    writeNotes(pageNum, [...(notesRef.current[pageNum] ?? []), note]);
    return note.id;
  };
  /** The note being written. Its text is saved letter by letter, so nothing
   *  is lost however its box closes; all of it is one step to undo, and
   *  writing a new note is part of the step that put it there. */
  const writing = useRef({ id: '', stepped: false });
  const draftNote = (page: number, id: string, change: { text: string; color: NoteColor }) => {
    const list = notesRef.current[page] ?? [];
    const was = list.find((n) => n.id === id);
    if (!was || (was.text === change.text && was.color === change.color)) return;
    if (writing.current.id !== id) writing.current = { id, stepped: !was.text && !was.w };
    writeNotes(page, list.map((n) => (n === was ? { ...n, ...change } : n)), writing.current.stepped ? 'none' : 'new');
    writing.current.stepped = true;
    setNoteColor(change.color);
  };
  /** Its box closed. An empty note goes again, as if it was never there. */
  const doneNote = (page: number, id: string) => {
    writing.current = { id: '', stepped: false };
    const list = notesRef.current[page] ?? [];
    const blank = (n: PlanNote) => n.id === id && !n.text.trim() && !n.w;
    if (!list.some(blank)) return;
    writeNotes(page, list.filter((n) => !blank(n)), 'none');
    const steps = noteSteps.current;
    const left = steps.undo.map((s) => (s.page === page ? { ...s, list: s.list.filter((n) => !blank(n)) } : s));
    const same = (x: PlanNote[], y: PlanNote[]) => x.length === y.length && x.every((n, i) => n === y[i]);
    // Steps that change nothing now are no steps.
    steps.undo = left.filter((s, i) => {
      const next = left.slice(i + 1).find((o) => o.page === s.page)?.list ?? notesRef.current[s.page] ?? [];
      return !same(s.list, next);
    });
  };
  /** Unit boxes on this sheet, drawn like the scale ones, and what changed. */
  const planBoxes = useMemo(
    () => [
      ...(scale?.areas ?? []),
      ...areas.units.flatMap((u) => u.boxes.filter((b) => b.page === pageNum).map((b) => ({ ...b, label: u.times === 1 ? u.name : `${u.name} × ${u.times}` }))),
      ...(spotsHere?.all ? [] : (spotsHere?.spots ?? []))
        .map((s, i) => ({ id: `change-${i}`, x: s.x, y: s.y, w: s.w, h: s.h, label: String(i + 1), color: '#b45309' }))
        .filter((_, i) => !spotsHere?.seen.includes(i)),
    ],
    [scale, areas, pageNum, spotsHere],
  );
  // Where each room is, for the units: its shape is a picture.
  useEffect(() => {
    if (!areas.units.some((u) => u.boxes.length)) return;
    const missing = measuredPages.flatMap((pg) => pg.items).filter((m) => m.kind === 'area' && m.maskDataUrl && m.maskRect && !areas.spots[m.id]);
    if (!missing.length) return;
    let on = true;
    void Promise.all(
      missing.map(async (m) => {
        const r = m.kind === 'area' ? m.maskRect! : null!;
        const c = await maskBounds((m as { maskDataUrl: string }).maskDataUrl, r);
        const xs = c.map((p) => p.x);
        const ys = c.map((p) => p.y);
        const at = c.length ? { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 } : { x: r.qx + r.qw / 2, y: r.qy + r.qh / 2 };
        return [m.id, at] as const;
      }),
    ).then((found) => on && setAreas((a) => ({ ...a, spots: { ...a.spots, ...Object.fromEntries(found) } })));
    return () => {
      on = false;
    };
  }, [measuredPages, areas, setAreas]);

  /** A count's colour on paper (the trade is defined further down). */
  const countColorRef = useRef<(m: Measurement, tool: string) => string | undefined>(() => undefined);
  /** The marked-up plan, saved where the user picks. False = stopped or failed. */
  const saveMarkedPlan = useCallback(
    async (pick: { pages: number[]; trade: string; names: boolean; notes: boolean }, onSheet: (n: number) => boolean): Promise<boolean> => {
      if (!plan) return false;
      const only = ON_TOOLS.find((t) => t.id === pick.trade);
      try {
        const pdf = await markedPlanPdf(
          plan.doc,
          pick.pages.map((n) => {
            const items = measuredPages.find((p) => p.pageNum === n)?.items ?? [];
            return {
              pageNum: n,
              label: pageLabel(pagePropsMap, n),
              rotation: pageRotation(pagePropsMap, n),
              scale: scales[n] ? formatRatio(scales[n].pointsPerMeter) : '',
              items: only ? itemsFor(only, items) : items,
              notes: pick.notes ? notesRef.current[n] : undefined,
            };
          }),
          { title: currentProject?.name ?? plan.name, only: only?.name ?? '', showNames: pick.names, units, countColor: (m) => countColorRef.current(m, pick.trade) },
          onSheet,
        );
        if (!pdf) return false;
        const name = `${fileBase(currentProject?.name)}-marked-up-plan.pdf`;
        downloadBlob(pdf, name);
        showToast(`${name} is ready. Choose where to save it.`);
        return true;
      } catch (err) {
        console.error(err);
        showToast('Couldn’t make the marked-up plan. Try fewer sheets at once.');
        return false;
      }
    },
    [plan, measuredPages, pagePropsMap, scales, currentProject, units, showToast],
  );
  const saveDocPdf = useCallback(async (suffix: string, what: string) => {
    if (!currentProject) return;
    const base = fileBase(currentProject.name);
    const bridge = window.painttakeoff;
    if (bridge?.printPdf) {
      try {
        const out = await bridge.printPdf(`${base}-${suffix}.pdf`);
        if (out) showToast(`${what} saved to ${out}`);
      } catch (err) {
        console.error(err);
        showToast('Couldn’t save the PDF. If it’s open in another program, close it there and try again.');
      }
    } else {
      window.print();
    }
  }, [currentProject, showToast]);
  // The invoice is core; the tool supplies its lines. (A ref: startInvoice is
  // defined further down and itself needs Paint's lines.)
  const startInvoiceRef = useRef<() => void>(() => {});
  const createInvoice = useCallback(() => startInvoiceRef.current(), []);
  const onBusinessChange = useCallback((b: BusinessProfile) => {
    setBusiness(b);
    saveBusiness(b);
  }, []);
  const jobProvince = currentProject?.province ?? business.province;
  const setJobProvince = useCallback(
    (province: Province) => {
      if (!currentProject) return;
      const updated = { ...currentProject, province };
      const next = loadProjects().map((p) => (p.id === updated.id ? { ...p, province } : p));
      saveProjects(next);
      setProjects(next);
      setCurrentProject(updated);
    },
    [currentProject],
  );
  /** Where a project's bid stands. Out the door, its trades' prices are kept
   *  with it (the General Contractor's has every trade's in it); back to
   *  working, it follows today's again. */
  const setBid = useCallback((id: string, change: (b: BidInfo | undefined) => BidInfo): boolean => {
    const p = loadProjects().find((x) => x.id === id);
    if (!p) return false;
    const bid = change(p.bid);
    const keep = new Set(TOOLS.filter((t) => keepsPrices(p.bid, bid, t.id, !!heldPrices(t.id, id))));
    const next = loadProjects().map((x) => (x.id === id ? { ...x, bid } : x));
    if (!holdPrices(ON_TOOLS.filter((t) => keep.has(t)), id) || !saveProjects(next)) {
      showToast('Couldn’t save that: this computer’s storage for the app is full.');
      return false;
    }
    releasePrices(TOOLS.filter((t) => !keep.has(t)), id);
    setProjects(next);
    setCurrentProject((c) => (c?.id === id ? { ...c, bid } : c));
    return true;
  }, [showToast]);
  const toolHost: Omit<ToolHost, 'trades'> = {
    plan,
    currentProject,
    quotePages,
    pageMeasurements,
    defaultHeightM,
    deduct,
    units,
    pageLabelOf,
    business,
    onBusinessChange,
    jobProvince,
    onJobProvince: setJobProvince,
    showToast,
    saveDocPdf,
    onCreateInvoice: createInvoice,
    editMeasurement,
  };
  // Each tool sees only what it prices (toolKnows): Paint never gets a
  // floor, Flooring never a wall run.
  const toolViews = useMemo(
    () =>
      ON_TOOLS.map((t) => ({
        // One of each first, so what repeats stays the same page.
        quotePages: timesOf(quotePages).flatMap(([pg, n]) => {
          const items = itemsFor(t, pg.items);
          return items.length ? Array<ToolPage>(n).fill({ ...pg, items }) : [];
        }),
        pageMeasurements: itemsFor(t, pageMeasurements),
      })),
    [quotePages, pageMeasurements],
  );
  // Every tool in use runs (its prices and windows stay live); the tab
  // decides which one the toolbar, totals bar and list talk to.
  const sessions: ToolSession[] = [];
  for (const i of SESSION_ORDER) {
    const trades = ON_TOOLS[i].rollsUp
      ? ON_TOOLS.flatMap((t, j): TradePrice[] =>
          t.rollsUp ? [] : [
                {
                  id: t.id,
                  name: t.name,
                  price: sessions[j].jobPrice,
                  parts: () => sessions[j].buildInvoiceLines().map((l) => l.description),
                  open: () => sessions[j].openMain(),
                  priceFor: (pages) => {
                    const own = pages.flatMap((pg) => {
                      const items = itemsFor(t, pg.items);
                      return items.length ? [{ ...pg, items }] : [];
                    });
                    return sessions[j].priceFor(own);
                  },
                },
              ],
        )
      : NO_TRADES;
    const useSession = TOOL_HOOKS[i];
    // eslint-disable-next-line react-hooks/rules-of-hooks -- fixed list and order for the app's life
    sessions[i] = useSession({ ...toolHost, ...toolViews[i], trades });
  }
  /** A trade's price by floor and unit. The General Contractor's pages keep
   *  every trade's measurements: its price is made of theirs. */
  const areaPricesOf = (toolId: string): AreaPrices | null => {
    const i = ON_TOOLS.findIndex((t) => t.id === toolId);
    const total = sessions[i]?.jobPrice ?? null;
    if (total === null || total <= 0) return null;
    const t = ON_TOOLS[i];
    const own = t.rollsUp ? parts : parts.map((p) => ({ ...p, page: { ...p.page, items: itemsFor(t, p.page.items) } }));
    return areaPrices(own, total, (pages) => sessions[i].priceFor(pages));
  };
  const closeMainRef = useRef<(toolId: string) => void>(() => {});
  closeMainRef.current = (toolId) => sessions[ON_TOOLS.findIndex((t) => t.id === toolId)]?.closeMain();
  /** A trade's order list, change orders or real cost. `direct`: opened from
   *  the bids page, not from the trade's own window. */
  const [paperOpen, setPaperOpen] = useState<{ kind: PaperKind; toolId: string; projectId: string; direct?: boolean } | null>(null);
  const areaPricesRef = useRef(areaPricesOf);
  areaPricesRef.current = areaPricesOf;
  const tabIndex = Math.max(0, ON_TOOLS.findIndex((t) => t.id === toolTab));
  const trade = sessions[tabIndex];
  const tradeTool = ON_TOOLS[tabIndex];
  // The first time a trade is picked it asks for the hourly rate and markup.
  // With one trade there is nothing to pick: the first plan asks.
  const [basicsFor, setBasicsFor] = useState<string | null>(null);
  const askBasics = (i: number) => {
    if (sessions[i]?.prices.basicsMissing && !wasAsked(ON_TOOLS[i].id)) setBasicsFor(ON_TOOLS[i].id);
  };
  const planReady = !!plan && !loading;
  useEffect(() => {
    if (planReady && !MANY_TOOLS && !tourOn) askBasics(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per plan opened
  }, [planReady]);
  const countColor = (m: Measurement) => (m.kind === 'count' ? trade.countColor?.(m)?.[theme] : undefined);
  countColorRef.current = (m, tool) => (m.kind === 'count' ? (sessions[ON_TOOLS.findIndex((t) => t.id === tool)] ?? trade).countColor?.(m)?.light : undefined);

  // ---------- keyboard ----------
  /** Esc with nothing going on: the search card, then the changes card. */
  const closeCardRef = useRef<() => boolean>(() => false);
  closeCardRef.current = () => {
    if (findAsked !== null) setFindAsked(null);
    else if (changes.was) setChangesOf(null);
    else return false;
    return true;
  };
  useEffect(() => {
    // Typing in a box: text inputs, text areas, dropdowns, sliders and the
    // proposal's editable text. Checkboxes and buttons are not typing, so a
    // click on "Both sides" or "Keep going" doesn't switch the shortcuts off.
    const isTyping = () => {
      const el = document.activeElement;
      if (el instanceof HTMLInputElement)
        return !['checkbox', 'radio', 'button', 'submit', 'reset', 'color', 'file'].includes(el.type);
      return (
        el instanceof HTMLTextAreaElement ||
        el instanceof HTMLSelectElement ||
        (el instanceof HTMLElement && el.isContentEditable)
      );
    };
    // A focused button or tick box: Space and Enter press it, not the plan.
    const onAControl = () => {
      const el = document.activeElement;
      return (
        el instanceof HTMLButtonElement ||
        el instanceof HTMLAnchorElement ||
        (el instanceof HTMLInputElement && ['checkbox', 'radio', 'button', 'submit', 'reset'].includes(el.type))
      );
    };
    const onKeyDown = (e: KeyboardEvent) => {
      // A window is open: it owns the keyboard. Nothing here may change the
      // plan behind it (Ctrl+Z, Esc dropping a half-drawn run) or re-render
      // mid-keypress — that used to swallow the window's own Esc.
      if (document.querySelector('.modal-backdrop, .invoice-backdrop')) {
        // Still stop the browser's own page-wide undo when focus isn't in a
        // text box: it would quietly un-type an earlier box (the page
        // number, say) behind the window.
        const el = document.activeElement;
        const textEditing =
          el instanceof HTMLTextAreaElement ||
          (el instanceof HTMLElement && el.isContentEditable) ||
          (el instanceof HTMLInputElement && !['checkbox', 'radio', 'button', 'submit', 'reset', 'range', 'color', 'file'].includes(el.type));
        if (!textEditing && (e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'z' || isRedoKey(e))) e.preventDefault();
        return;
      }
      if (isTyping()) {
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f' && plan && !document.activeElement?.closest('.find-card')) {
          e.preventDefault();
          setFindAsked((n) => (n ?? 0) + 1);
          return;
        }
        // A dropdown keeps Ctrl+Z / Ctrl+Y for the plan; text boxes keep
        // the browser's own text undo.
        if (document.activeElement instanceof HTMLSelectElement) {
          if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
            e.preventDefault();
            if (plan) undoStep();
          } else if (isRedoKey(e)) {
            e.preventDefault();
            if (plan) redoStep();
          }
        }
        return;
      }
      if (e.code === 'Space') {
        if (onAControl()) return;
        e.preventDefault();
        setSpaceDown(true);
        return;
      }
      // Ctrl+Z: while drawing, undo the last point; otherwise undo the last
      // change on this page (whichever layer is active). Ctrl+Y redoes.
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        if (!plan) return;
        if (liveMeasure && liveMeasure.points > 0) setChainUndoSignal((n) => n + 1);
        else if (mode === 'note') stepNotes('undo');
        else undoStep();
        return;
      }
      if (isRedoKey(e)) {
        e.preventDefault();
        if (plan && mode === 'note') stepNotes('redo');
        else if (plan) redoStep();
        return;
      }
      if (e.ctrlKey || e.metaKey) {
        const k = e.key.toLowerCase();
        if (k === 'g' && plan) {
          setMeasureMenu(null);
          e.preventDefault();
          setJumpOpen(true);
        } else if (k === 'f' && plan) {
          setMeasureMenu(null);
          e.preventDefault();
          setFindAsked((n) => (n ?? 0) + 1);
        } else if (k === 'o') {
          setMeasureMenu(null);
          e.preventDefault();
          if (projects.length) setSwitcherOpen(true);
        } else if (k === 's') {
          e.preventDefault();
          showToast('Everything saves as you go — nothing to do.');
        }
        // Other Ctrl/⌘ keys (copy, paste, print…) are not tool keys.
        return;
      }
      if (e.altKey) return;
      // Letters ignore Caps Lock; Shift picks the second meaning (Shift+F,
      // Shift+C).
      const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      // The trade tool's own keys (Paint: Q opens the quote).
      const toolKey = trade.keys[key];
      if (toolKey) {
        if (plan) {
          setMeasureMenu(null);
          toolKey();
        }
        return;
      }
      switch (key) {
        case 'ArrowLeft':
        case 'PageUp':
          pageOffset(-1);
          break;
        case 'PageDown':
          pageOffset(1);
          break;
        case 'Home':
          if (plan) pageOffset(-10000);
          break;
        case 'End':
          if (plan) pageOffset(10000);
          break;
        case 'b':
          if (plan && e.shiftKey) moveSideRef.current();
          else if (plan) setBeside((b) => (b === null ? 'same' : null));
          break;
        case 'g':
          // preventDefault: the G must not land in the box that opens.
          e.preventDefault();
          if (plan) {
            setMeasureMenu(null);
            setJumpOpen(true);
          }
          break;
        case 'f':
          if (e.shiftKey) viewerRef.current?.fitWidth();
          else viewerRef.current?.fitPage();
          break;
        case 'w':
        case 't':
          if (!plan) break;
          if (!scale) {
            setToolHint('measure');
            break;
          }
          setMeasureKind(key === 'w' ? 'wall' : 'trim');
          if (mode !== 'measure') changeMode('measure');
          break;
        case 'p':
          if (plan && e.shiftKey) moveListRef.current();
          else if (plan)
            setPanelOpen((open) => {
              savePanelOpen(!open);
              return !open;
            });
          break;
        case 'n':
          if (plan && e.shiftKey) changeMode(mode === 'note' ? 'pan' : 'note');
          else if (plan) setShowNamesOnPlan((v) => !v);
          break;
        case 'h':
          if (plan) {
            setMeasureMenu(null);
            setHistoryOpen(true);
          }
          break;
        case '?':
          setMeasureMenu(null);
          setShortcutsOpen(true);
          break;
        case 'ArrowRight':
          pageOffset(1);
          break;
        case '+':
        case '=':
          viewerRef.current?.zoomBy(1.2);
          break;
        case '-':
          viewerRef.current?.zoomBy(1 / 1.2);
          break;
        case 'Enter':
          // A focused button presses itself (a tick box doesn't use Enter).
          if (document.activeElement instanceof HTMLButtonElement || document.activeElement instanceof HTMLAnchorElement) break;
          if (mode === 'measure') setFinishSignal((n) => n + 1);
          else if (mode === 'quickArea' && qa?.sub === 'fill' && qaValues && !qaBusy) acceptQa();
          break;
        case 'Delete':
        case 'Backspace':
          if (selectedId) deleteActiveMeasurement(selectedId);
          break;
        case 'v':
          changeMode('pan');
          break;
        case 'c':
          if (!plan) break;
          if (!e.shiftKey) {
            changeMode('calibrate');
            break;
          }
          // Shift+C: measure ceilings
          if (!scale) {
            setToolHint('measure');
            break;
          }
          setMeasureKind('ceiling');
          if (mode !== 'measure') changeMode('measure');
          break;
        case 'm':
          if (!plan) break;
          if (scale) changeMode('measure');
          else setToolHint('measure');
          break;
        case 'a':
          if (!plan) break;
          if (scale) changeMode('quickArea');
          else setToolHint('quickArea');
          break;
        case 'k':
          if (plan) changeMode('count');
          break;
        case 'l':
          if (plan) setViewLocked((v) => !v);
          break;
        case 'o':
          if (plan) changeMode('openings');
          break;
        case 'Escape':
          setToolHint(null);
          setPendingOpening(null);
          // Quick Area: Esc first stops a cut-out, then throws the room
          // away (as its hint says).
          if (mode === 'quickArea' && qa) {
            if (qa.sub !== 'fill') {
              setQa({ ...qa, sub: 'fill' });
              resetInteraction();
            } else cancelQa();
            break;
          }
          if (mode === 'pan' && flow.step === 'idle' && !selectedId && closeCardRef.current()) break;
          if (mode === 'note') changeMode('pan');
          // Setting or checking the scale: Esc drops the first click, or
          // with nothing clicked yet leaves it (as its bar says).
          if ((mode === 'calibrate' || mode === 'axisCheck') && flow.step === 'idle' && !firstPointPlaced) changeMode('pan');
          if (flow.step === 'idle') {
            setSelectedId(null);
            resetInteraction();
          }
          // windows close themselves (useEscape)
          break;
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') setSpaceDown(false);
    };
    // Alt+Tab away while holding Space must not leave the plan stuck panning.
    const onBlur = () => setSpaceDown(false);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [pageNum, plan, scale, flow.step, mode, selectedId, liveMeasure, firstPointPlaced, gotoPage, pageOffset, changeMode, resetInteraction, deleteActiveMeasurement, undoStep, redoStep, qa, qaValues, qaBusy, acceptQa, cancelQa, showToast, trade.keys, projects.length]);

  // ---------- overlay images for Quick Area ----------
  const getImage = useCallback((url: string): HTMLImageElement => {
    const cached = imgCache.current.get(url);
    if (cached) return cached;
    const img = new Image();
    img.onload = () => setImgVersion((v) => v + 1);
    img.src = url;
    imgCache.current.set(url, img);
    return img;
  }, []);

  // ---------- dashboard project stats (the tool's line: Paint = net walls) ----------
  const projectStats = useMemo(() => {
    const out: Record<string, string | null> = {};
    const tools = toolsInUse();
    for (const p of projects) {
      const map = loadMeasurements(p.fingerprint);
      const own: ToolPage[] = [];
      for (const [pg, items] of Object.entries(map)) {
        const pageIdx = parseInt(pg, 10) - 1; // measurements keyed 1-based
        if (!p.pages.includes(pageIdx)) continue;
        own.push({ pageNum: pageIdx + 1, items, defaultHeightM, deduct: loadDeductOpenings(p.fingerprint, pageIdx + 1) });
      }
      const pages: CardPage[] = repeated(partsOf(own, loadAreas(p.id), String));
      // Each tool in use adds its line ("1,024 sq ft net walls · 120 ft of wall").
      const lines = tools
        .map((t) =>
          t.projectCardLine?.(
            pages.map((pg) => ({ ...pg, items: itemsFor(t, pg.items) })),
            defaultHeightM,
            units,
          ),
        )
        .filter((x): x is string => !!x);
      out[p.id] = lines.length ? lines.join(' · ') : null;
    }
    return out;
  }, [projects, defaultHeightM, units, homeTick]);

  // dashboard: just the project count — everything else was removed per user.
  const homeProjects = useMemo(() => recentFirst(projects), [projects]);
  const dashStats = useMemo(() => ({ projects: projects.length }), [projects]);

  // "What's new" card: show once per version change (not on first install).
  // No version noted but projects here: an update from before it was noted.
  const [whatsNew, setWhatsNew] = useState<boolean>(() => {
    try {
      const seen = localStorage.getItem('pt:v1:last-seen-version');
      if (seen === null && projects.length === 0) {
        localStorage.setItem('pt:v1:last-seen-version', pkg.version);
        return false;
      }
      return seen !== pkg.version;
    } catch {
      return false;
    }
  });
  const dismissWhatsNew = useCallback(() => {
    setWhatsNew(false);
    try {
      localStorage.setItem('pt:v1:last-seen-version', pkg.version);
    } catch { /* non-fatal */ }
  }, []);

  // Running totals along the bottom: this page and the whole job.
  /** Shift the plan on screen (keeps it still when a bar above the viewer
   *  changes height). An updater, so it applies to the latest view. */
  const panViewBy = useCallback((dx: number, dy: number) => {
    setView((v) => ({ ...v, panX: v.panX + dx, panY: v.panY + dy }));
  }, []);
  // Optional: draw measurement names on the plan instead of just lengths.
  const [showNamesOnPlan, setShowNamesOnPlan] = useState(false);

  // ---------- page properties (custom labels + rotation) ----------
  const currentPageRotation = pageRotation(pagePropsMap, pageNum);
  const [pageRenameOpen, setPageRenameOpen] = useState(false);
  useEscape(() => setPageRenameOpen(false), pageRenameOpen);
  const [pageRenameText, setPageRenameText] = useState('');

  const setPagePropsFor = useCallback(
    (page: number, patch: { label?: string; rotate?: PageRotation }) => {
      if (!plan) return;
      const next: PagePropsMap = { ...pagePropsMap, [page]: { ...pagePropsMap[page], ...patch } };
      setPagePropsMap(next);
      savePageProps(plan.fingerprint, next);
    },
    [plan, pagePropsMap],
  );

  const rotatePage = useCallback(() => {
    const next = ((pageRotation(pagePropsMap, pageNum) + 90) % 360) as PageRotation;
    setPagePropsFor(pageNum, { rotate: next });
  }, [pagePropsMap, pageNum, setPagePropsFor]);

  /** Panel page list: the project's selected pages with labels + items. */
  const panelPages = useMemo(() => {
    if (!plan) return [];
    const idx =
      selectedPages.length > 0 ? selectedPages : plan.pages.map((n) => n - 1);
    return idx.map((i) => {
      const n = i + 1;
      return { pageNum: n, label: pageLabel(pagePropsMap, n), items: measurements[n] ?? [] };
    });
  }, [plan, selectedPages, pagePropsMap, measurements]);

  // ---------- copy to other pages / one scale for same-size sheets ----------
  const pageSizeCache = useRef(new Map<string, Promise<{ w: number; h: number } | null>>());
  const pageSize = useCallback(
    (n: number) => {
      if (!plan) return Promise.resolve(null);
      const key = `${plan.fingerprint}:${n}`;
      let hit = pageSizeCache.current.get(key);
      if (!hit) {
        hit = plan.doc
          .getPage(n)
          .then((pg) => {
            const vp = pg.getViewport({ scale: 1 });
            return { w: vp.width, h: vp.height };
          })
          .catch(() => null);
        pageSizeCache.current.set(key, hit);
      }
      return hit;
    },
    [plan],
  );

  // A scale was just set on a page: find the project's other sheets of the
  // same size with no scale yet, leaving out any whose own written scale
  // says something else (or not to scale).
  useEffect(() => {
    const req = scaleOfferReq;
    setScaleOffer(null);
    if (!plan || !req) return;
    let live = true;
    void (async () => {
      const mine = await pageSize(req.page);
      const pages: number[] = [];
      let skipped = 0;
      for (const p of panelPages) {
        if (!live) return;
        if (p.pageNum === req.page || scales[p.pageNum]) continue;
        const other = await pageSize(p.pageNum);
        if (!mine || !other || Math.abs(mine.w - other.w) > 2 || Math.abs(mine.h - other.h) > 2) continue;
        try {
          const sheet = await readSheetScale(await plan.doc.getPage(p.pageNum));
          const r = sheet.suggestion?.ratio;
          if (sheet.notToScale || (r && Math.abs(pointsPerMeterFromRatio(r) / req.ppm - 1) > 0.03)) {
            skipped++;
            continue;
          }
        } catch {
          /* unreadable: no note to disagree */
        }
        pages.push(p.pageNum);
      }
      if (live && pages.length > 0) setScaleOffer({ page: req.page, ppm: req.ppm, pages, skipped });
    })();
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scaleOfferReq]);

  const applyScaleOffer = useCallback(() => {
    if (!plan || !scaleOffer) return;
    const src = scales[scaleOffer.page];
    if (!src) return;
    const added: ScaleMap = {};
    for (const p of scaleOffer.pages) {
      if (scales[p]) continue;
      const s: PageScale = {
        pointsPerMeter: src.pointsPerMeter,
        // Borrowed, not checked on this sheet: it asks for its own check
        // (or confirms itself from the dimensions written on it).
        verified: false,
        method: src.method,
        axisCheckPassed: false,
        timestamp: Date.now(),
        copiedFrom: scaleOffer.page,
      };
      added[p] = s;
      saveScale(plan.fingerprint, p, s);
    }
    const n = Object.keys(added).length;
    setScales((prev) => ({ ...prev, ...added }));
    setScaleOffer(null);
    showToast(
      `${formatRatio(src.pointsPerMeter)} set on ${n} more sheet${n === 1 ? '' : 's'}. Each one is marked “not checked” until you check it there.`,
    );
  }, [plan, scaleOffer, scales, showToast]);

  const [copyOpen, setCopyOpen] = useState<CopyTarget[] | null>(null);
  const openCopyToPages = useCallback(async () => {
    const src = scales[pageNum];
    const mine = await pageSize(pageNum);
    const targets: CopyTarget[] = [];
    for (const p of panelPages) {
      if (p.pageNum === pageNum) continue;
      const t = scales[p.pageNum];
      const size = await pageSize(p.pageNum);
      const note = !src
        ? undefined
        : !t
          ? `no scale yet: gets ${formatRatio(src.pointsPerMeter)}`
          : Math.abs(t.pointsPerMeter / src.pointsPerMeter - 1) > 0.005
            ? `at ${formatRatio(t.pointsPerMeter)}: sizes follow it`
            : undefined;
      targets.push({
        pageNum: p.pageNum,
        label: p.label,
        count: p.items.length,
        note,
        otherSize: !!mine && !!size && (Math.abs(mine.w - size.w) > 2 || Math.abs(mine.h - size.h) > 2),
      });
    }
    setCopyOpen(targets);
  }, [scales, pageNum, pageSize, panelPages]);

  const copyToPages = useCallback(
    (pages: number[]) => {
      if (!plan) return;
      const items = measurementsRef.current[pageNum] ?? [];
      const src = scales[pageNum];
      const added: ScaleMap = {};
      for (const p of pages) {
        let t = scales[p];
        if (!t && src) {
          // A page with no scale takes this one (and its detail boxes, when
          // the sheet is the same size).
          const same = copyOpen?.find((c) => c.pageNum === p)?.otherSize === false;
          t = {
            pointsPerMeter: src.pointsPerMeter,
            verified: false,
            method: src.method,
            axisCheckPassed: false,
            timestamp: Date.now(),
            copiedFrom: pageNum,
            ...(same && src.areas?.length ? { areas: src.areas.map((a) => ({ ...a, id: newId() })) } : {}),
          };
          added[p] = t;
          saveScale(plan.fingerprint, p, t);
        }
        const copies = copyMeasurements(items, src?.pointsPerMeter ?? null, t?.pointsPerMeter ?? null);
        persistMeasurements(p, [...(measurementsRef.current[p] ?? []), ...copies]);
      }
      if (Object.keys(added).length) setScales((prev) => ({ ...prev, ...added }));
      setCopyOpen(null);
      showToast(
        `Copied ${items.length} measurement${items.length === 1 ? '' : 's'} to ${pages.length} page${
          pages.length === 1 ? '' : 's'
        }. A page's History can take them back off.`,
      );
    },
    [plan, pageNum, scales, copyOpen, persistMeasurements, showToast],
  );

  /** Jump straight to an original 1-based page number (panel cross-page rows). */
  /** A place on the sheet as it's turned on screen. */
  const rotatePoint = (p: PagePoint): PagePoint => {
    const ps = viewerRef.current?.pageSize();
    return ps ? turnPoint(p, pageRotation(pagePropsMap, pageNum), ps.w, ps.h) : p;
  };
  // ---------- find words ----------
  /** Null = closed; goes up with each Ctrl+F. */
  const [findAsked, setFindAsked] = useState<number | null>(null);
  const [found, setFound] = useState<{ hits: Hit[]; at: Hit | null }>({ hits: [], at: null });
  const onHits = useCallback((hits: Hit[], at: Hit | null) => setFound({ hits, at }), []);
  const finds = useMemo(() => found.hits.filter((h) => h.page === pageNum).map((h) => ({ x: h.x, y: h.y, w: h.w, h: h.h, on: h === found.at || (!!found.at && h.x === found.at.x && h.y === found.at.y && h.from === found.at.from) })), [found, pageNum]);
  const findPages = useMemo(() => selectedPages.map((i) => i + 1), [selectedPages]);
  /** Quick Area rooms nobody has checked yet, on any page in the job. */
  const roomsToCheck = findPages.flatMap((page) =>
    (measurements[page] ?? []).flatMap((m) => (m.kind === 'area' && m.check ? [{ page, id: m.id }] : [])),
  );
  const zoomRef = useRef(zoomToPoints);
  zoomRef.current = zoomToPoints;
  /** Go to a place on a sheet, once that sheet is there. */
  const goingRef = useRef(0);
  const goToPlace = useCallback((n: number, box: { x: number; y: number; w: number; h: number }) => {
    const me = ++goingRef.current;
    setPageNum(n);
    let tries = 0;
    const look = () => {
      if (me !== goingRef.current) return;
      if (viewerRef.current?.loadedPage() === n) {
        // One more moment: its size is known with the next drawing.
        requestAnimationFrame(() => requestAnimationFrame(() => me === goingRef.current && zoomRef.current([{ x: box.x, y: box.y }, { x: box.x + box.w, y: box.y + box.h }], 360)));
      } else if (tries++ < 200) setTimeout(look, 25);
    };
    look();
  }, []);
  useEffect(() => setFindAsked(null), [currentProject?.id]);
  const gotoPageDirect = useCallback((n: number) => {
    goingRef.current++;
    setPageNum(n);
    setSelectedId(null);
  }, []);

  // ---------- a second sheet, and sheet numbers that lead to their sheet ----------
  const [wantBeside, setBeside] = useState<Beside | null>(null);
  // A sheet taken out of the job since isn't there to show.
  const beside = typeof wantBeside === 'number' && !findPages.includes(wantBeside) ? null : wantBeside;
  useEffect(() => {
    if (beside === null) setBeside(null);
  }, [beside]);
  /** The window it's in, when it isn't beside the plan. */
  const [sideWin, setSideWin] = useState<Window | null>(null);
  const moveSideOut = () => {
    if (sideWin) {
      setSideWin(null);
      return;
    }
    const win = openOwnWindow('second-sheet');
    if (!win) {
      showToast('The second window couldn’t open. Your browser may be blocking it.');
      return;
    }
    setBeside((b) => b ?? 'same');
    setSideWin(win);
  };
  moveSideRef.current = moveSideOut;
  const sideOpen = beside !== null && !!plan;
  useEffect(() => {
    if (!sideOpen) setSideWin(null);
  }, [sideOpen]);
  // Closed with its own ×: so is the second sheet.
  useOwnWindow(sideWin, () => {
    setSideWin(null);
    setBeside(null);
  });
  /** The Measurements list's own window, when it isn't on the plan. */
  const [listWin, setListWin] = useState<Window | null>(null);
  const moveListOut = () => {
    if (listWin) {
      setListWin(null);
      return;
    }
    const win = openOwnWindow('measurements-list');
    if (!win) {
      showToast('The list’s window couldn’t open. Your browser may be blocking it.');
      return;
    }
    savePanelOpen(true);
    setPanelOpen(true);
    setListWin(win);
  };
  moveListRef.current = moveListOut;
  const listOpen = panelOpen && !!plan;
  useEffect(() => {
    if (!listOpen) setListWin(null);
  }, [listOpen]);
  useOwnWindow(listWin, () => {
    setListWin(null);
    savePanelOpen(false);
    setPanelOpen(false);
  });
  const nameOfPage = useCallback((n: number) => pagePropsMap[n]?.label ?? '', [pagePropsMap]);
  const sheetLinks = useSheetLinks(plan, pageNum, nameOfPage);
  const [asking, setAsking] = useState<SheetLink | null>(null);
  /** Picking the page for a number that was counted wrong. */
  const [pickFor, setPickFor] = useState<string | null>(null);
  /** Where a click on a sheet number came from. */
  const [cameFrom, setCameFrom] = useState<{ page: number; view: ViewTransform; to: number; picked?: string } | null>(null);
  useEffect(() => {
    setBeside(null);
    setAsking(null);
    setPickFor(null);
    setCameFrom(null);
  }, [currentProject?.id]);
  // Gone somewhere else since: "back" would be a surprise.
  useEffect(() => setCameFrom((c) => (c && c.to !== pageNum ? null : c)), [pageNum]);
  const planRuns = useMemo(() => plan?.files.map(pagesOf) ?? [], [plan]);
  const followLink = (to: number, no?: string) => {
    setAsking(null);
    setPickFor(null);
    if (to === pageNum) return;
    if (!findPages.includes(to)) {
      showToast('That sheet is in the PDF, but not one you picked for this job. Click Pages to add it.');
      return;
    }
    // A number the user pointed at themselves can be pointed at again.
    const picked = no !== undefined && sheetLinks.told[to] !== undefined && sheetKey(sheetLinks.told[to]) === sheetKey(no) ? no : undefined;
    const from = { page: pageNum, view, to, picked };
    gotoPageDirect(to);
    setCameFrom(from);
  };
  const goBack = (keep: boolean) => {
    if (!cameFrom) return;
    const { page, view: was, to } = cameFrom;
    setCameFrom(null);
    gotoPageDirect(page);
    if (keep) setBeside(to);
    const me = goingRef.current;
    let tries = 0;
    const look = () => {
      if (me !== goingRef.current) return;
      if (viewerRef.current?.loadedPage() === page) requestAnimationFrame(() => requestAnimationFrame(() => {
        if (me !== goingRef.current) return;
        // Half the room now: the whole sheet, rather than a corner of it.
        if (keep) viewerRef.current?.fitPage();
        else viewerRef.current?.moveTo(was);
      }));
      else if (tries++ < 200) setTimeout(look, 25);
    };
    look();
  };

  // ---------- card actions + invoice ----------
  const openProjectWithQuote = useCallback(
    async (id: string) => {
      if (await openProject(id)) trade.openMain();
    },
    [openProject],
  );

  /** From the bids page: a job's real cost, in the trade it was sent for
   *  when none is named. */
  const openRealCost = useCallback(
    async (id: string, toolId?: string) => {
      const sent = Object.keys(loadProjects().find((p) => p.id === id)?.bid?.trades ?? {});
      const tool = toolId ?? TOOLS.find((t) => loadRealCost(t.id, id))?.id ?? (sent.includes('gc') ? 'gc' : sent[0]) ?? tradeTool.id;
      if (!(await openProject(id))) return;
      if (ON_TOOLS.some((t) => t.id === tool)) switchToolTab(tool);
      setPaperOpen({ kind: 'real', toolId: tool, projectId: id, direct: true });
    },
    [openProject, tradeTool, switchToolTab],
  );

  const saveProjectEdit = useCallback(
    (name: string, company: string, notes: string, due: string) => {
      if (!editingProject) return;
      const { due: _was, ...bid } = editingProject.bid ?? { status: 'working' as const };
      const updated: ProjectMeta = { ...editingProject, name, company, notes, modifiedAt: Date.now(), ...(due || editingProject.bid ? { bid: due ? { ...bid, due } : bid } : {}) };
      const next = loadProjects().map((p) => (p.id === updated.id ? updated : p));
      saveProjects(next);
      setProjects(next);
      setEditingProject(null);
      showToast('Project updated.');
    },
    [editingProject, showToast],
  );

  /** To tell whether they've changed since: their words and prices. */
  const changesMark = (lines: InvoiceDraft['lines']) => (lines.length ? JSON.stringify(lines.map((l) => [l.change, l.description, linesCents([l])])) : '');
  /** The approved change orders, as lines on the open trade's invoice. */
  const changeLines = useCallback(
    (): InvoiceDraft['lines'] => (currentProject ? approved(loadChanges(tradeTool.id, currentProject.id)).map((c) => ({ description: changeName(c), qty: '', amount: changePrice(c), own: true, change: c.id })) : []),
    [currentProject, tradeTool],
  );
  /** Does a saved invoice still match the quote it was made from? */
  const invoiceIsStale = useCallback(
    (d: InvoiceDraft) => {
      // No price to compare with until the user's own prices are all in.
      if (trade.jobPrice === null) return false;
      const now = linesCents(trade.buildInvoiceLines());
      return (
        now !== (d.quoteCents ?? linesCents(d.lines)) ||
        changesMark(changeLines()) !== (d.changesFrom ?? '') ||
        (d.province !== undefined && d.province !== jobProvince) ||
        !!d.taxExempt !== !!trade.taxExempt
      );
    },
    [trade, jobProvince, changeLines],
  );
  /** The tax part of an invoice for where the job is. */
  const invoiceTaxes = useCallback(
    (province: Province) => ({
      province,
      taxExempt: !!trade.taxExempt,
      taxRows: taxRowsFor(province, tradeTool.id).map((r) => (trade.taxExempt ? { ...r, on: false } : r)),
    }),
    [trade, tradeTool],
  );

  /** Your business, changed from the top of a page. */
  const onPaperBusiness = useCallback((b: BusinessProfile) => {
    onBusinessChange(b);
    // An invoice that's open follows, except what was typed on it by hand.
    if (!invoiceDraft || !currentProject) return;
    const was = invoiceHeader(business);
    const now = invoiceHeader(b);
    const d = { ...invoiceDraft };
    for (const k of Object.keys(now) as (keyof typeof now)[]) if ((d[k] ?? '') === (was[k] ?? '')) d[k] = now[k] ?? '';
    setInvoiceDraft(d);
    saveInvoiceDraft(currentProject.id, d, tradeTool.id);
  }, [business, onBusinessChange, currentProject, invoiceDraft, tradeTool]);
  const paper = useMemo<Paper>(
    () => ({
      business,
      onBusinessChange: onPaperBusiness,
      province: jobProvince,
      onProvince: setJobProvince,
      projectId: currentProject?.id ?? '',
      pages: quotePages,
      areaPrices: (toolId) => areaPricesRef.current(toolId),
      areasOnPaper: !!areas.onPaper,
      onAreasOnPaper: (on) => setAreas((a) => ({ ...a, onPaper: on })),
      openAreas: () => setAreasOpen(true),
      pageLabelOf,
      saveDocPdf,
      fileName: (suffix, ext) => `${fileBase(currentProject?.name)}-${suffix}-${localDay(new Date())}.${ext}`,
      showToast,
      openSuppliers: () => setSuppliersOpen(true),
      openPaper: (kind, toolId) => {
        if (!currentProject) return;
        // In place of the trade's own window: only one page prints at a time.
        closeMainRef.current(toolId);
        setPaperOpen({ kind, toolId, projectId: currentProject.id });
      },
      bid: currentProject?.bid,
      onSent: (toolId, amount) => {
        if (!currentProject) return;
        if (setBid(currentProject.id, (b) => sentBid(b, toolId, amount, Date.now()))) showToast('Marked as sent. This bid keeps these prices.');
      },
      onUnsent: (toolId) => currentProject && setBid(currentProject.id, (b) => (b ? unsentBid(b, toolId) : { status: 'working' })),
    }),
    [business, onPaperBusiness, jobProvince, setJobProvince, currentProject, quotePages, areas, setAreas, pageLabelOf, saveDocPdf, showToast, setBid],
  );
  /** Build an invoice draft from the current quote + project. */
  const startInvoice = useCallback(() => {
    if (!currentProject || trade.jobPrice === null) return;
    // The tab's tool's invoice (a window stays open over the tabs, so the
    // tab can't change while the invoice is up).
    const existing = loadInvoiceDraft(currentProject.id, tradeTool.id);
    trade.closeMain();
    if (existing) {
      setInvoiceDraft(existing);
      return;
    }
    const lines = trade.buildInvoiceLines();
    // Reserve the number now (not when the PDF is saved) — otherwise a
    // second project's invoice, opened before this one is saved, gets the
    // same number.
    const invoiceNumber = peekInvoiceNumber();
    commitInvoiceNumber(invoiceNumber);
    const due = new Date(Date.now() + 30 * 86400000);
    const draft: InvoiceDraft = {
      invoiceNumber,
      date: localDay(new Date()),
      dueDate: localDay(due),
      ...invoiceHeader(business),
      billTo: currentProject.company,
      projectName: currentProject.name,
      lines: [...lines, ...changeLines()],
      quoteCents: linesCents(lines),
      changesFrom: changesMark(changeLines()),
      ...invoiceTaxes(jobProvince),
      notes: 'Payment due within 30 days. Thank you for your business!',
      subtotalOverride: null,
      totalOverride: null,
    };
    setInvoiceDraft(draft);
    saveInvoiceDraft(currentProject.id, draft, tradeTool.id);
  }, [currentProject, trade, tradeTool, business, jobProvince, invoiceTaxes, changeLines]);
  startInvoiceRef.current = startInvoice;

  const saveInvoicePdf = useCallback(async () => {
    if (!invoiceDraft || !currentProject) return;
    // The invoice number commits when the PDF is produced.
    const committed = invoiceDraft.invoiceNumber;
    const base = currentProject.name.replace(/[^a-z0-9-_ ]/gi, '').trim() || 'invoice';
    // invoiceNumber is free text (editable in the UI) — sanitize the same
    // way as the project name before it goes into a filename.
    const numberForFile = committed.replace(/[^a-z0-9-_ ]/gi, '').trim() || 'draft';
    const fileName = `${base}-invoice-${numberForFile}.pdf`;
    const bridge = window.painttakeoff;
    if (bridge?.printPdf) {
      try {
        const out = await bridge.printPdf(fileName);
        if (!out) return; // cancelled
        showToast(`Invoice saved to ${out}`);
      } catch (err) {
        console.error(err);
        showToast('Couldn’t save the PDF. If it’s open in another program, close it there and try again.');
        return;
      }
    } else {
      window.print();
    }
    // Commits the previewed number so the next NEW invoice moves past it.
    // Idempotent — re-saving this same draft won't burn another number.
    commitInvoiceNumber(committed);
  }, [invoiceDraft, currentProject, showToast]);


  const areaOverlays = useMemo<AreaOverlay[]>(() => {    const list: AreaOverlay[] = [];
    const pushRooms = (items: Measurement[], opacity: number) => {
      for (const m of items) {
        if (m.kind === 'area' && m.maskDataUrl && m.maskRect) {
          list.push({ id: m.id, rect: m.maskRect, source: getImage(m.maskDataUrl), opacity });
          if (m.cutoutsDataUrl) {
            list.push({ id: `${m.id}-cutouts`, rect: m.maskRect, source: getImage(m.cutoutsDataUrl), opacity });
          }
        }
      }
    };
    if (changes.picture) list.push({ id: 'changes', ...changes.picture });
    pushRooms(pageMeasurements, 1);
    // The scratch overlay's own accepted Quick Area rooms, dimmed like its
    // other measurements — never counted, just visible while it's active.
    if (scratchActive) pushRooms(pageScratch, scratchOpacity);
    if (qa) {
      const composite = qaComposite(qa);
      const tint: [number, number, number, number] =
        theme === 'dark' ? [80, 150, 240, 90] : [26, 102, 204, 70];
      const red: [number, number, number, number] =
        theme === 'dark' ? [240, 100, 90, 120] : [214, 48, 49, 110];
      list.push({
        id: 'qa-active',
        rect: { qx: 0, qy: 0, qw: qa.raster.pageW, qh: qa.raster.pageH },
        source: maskToCanvas(composite, tint),
      });
      if (qa.cutouts.length > 0) {
        const union = new Uint8Array(qa.base.data.length);
        for (const c of qa.cutouts) for (let i = 0; i < union.length; i++) if (c.mask[i]) union[i] = 1;
        list.push({
          id: 'qa-cutouts',
          rect: { qx: 0, qy: 0, qw: qa.raster.pageW, qh: qa.raster.pageH },
          source: maskToCanvas({ ...qa.base, data: union }, red),
        });
      }
    }
    return list;
  }, [pageMeasurements, scratchActive, pageScratch, scratchOpacity, qa, theme, getImage, qaComposite, changes.picture]);

  // The active tool's choices, one row per group (Paint: inside, then
  // Outside).
  const choiceButtons = (current: MeasureChoice | null, onPick: (id: MeasureChoice) => void) =>
    activeTool().choiceGroups.map((g) => (
      <span key={g.id} className={`kind-picker ${g.label ? `kind-picker-${g.id}` : ''}`} title={g.title}>
        {g.label && <span className="kind-picker-label">{g.label}</span>}
        {measureChoices()
          .filter((c) => c.group === g.id)
          .map((c) => (
            <button key={c.id} className={current === c.id ? 'active' : ''} onClick={() => onPick(c.id)}>
              {c.label}
            </button>
          ))}
      </span>
    ));
  /** "Measuring", with the trade in front when there is more than one. */
  const forTrade = (title: string) => (MANY_TOOLS ? `${tradeTool.name} · ${title}` : title);
  const showTradeBar = MANY_TOOLS && tradeBarOpen && !!plan && !loading && mode === 'pan';
  const tradeBar = showTradeBar && (
    <div className="step-bar info trade-bar" role="region" aria-label={`${tradeTool.name} tools`}>
      <span className="step-bar-title">{tradeTool.name}</span>
      <span className="step-bar-text">
        {tradeTool.ownCounts && (
          <button className="tool step-bar-action trade-bar-count" onClick={() => changeMode('count')}>
            Count symbols
          </button>
        )}
        {choiceButtons(null, (id) => {
          setMeasureKind(id);
          // Same answer as the Measure button on a sheet with no scale.
          if (scale) changeMode('measure');
          else setToolHint('measure');
        })}
        {tradeTool.startHint}
      </span>
      <button className="trade-bar-close" aria-label="Close this bar" title="Close (click the trade’s tab to bring it back)" onClick={() => setTradeBarOpen(false)}>
        ✕
      </button>
    </div>
  );

  // ---------- the guidance bar ----------
  let stepBar = null;
  if (plan && !loading) {
    if (mode === 'calibrate') {
      stepBar = (
        <StepBar kind="action" title={firstPointPlaced ? 'Setting the scale — click 2 of 2' : 'Setting the scale — click 1 of 2'}>
          {firstPointPlaced
            ? 'Now click the other end. Drag moves the plan; Esc starts over.'
            : 'Click one end of something whose length you know — a wall with its length written on it is perfect. Drag moves the plan; Esc cancels.'}
        </StepBar>
      );
    } else if (mode === 'axisCheck') {
      stepBar = (
        <StepBar kind="action" title={firstPointPlaced ? 'Double-check — click 2 of 2' : 'Double-check — click 1 of 2'}>
          {firstPointPlaced
            ? 'Now click the other end. Drag moves the plan; Esc starts over.'
            : 'Click one end of something else whose length you know — pointing the other way if you can. Drag moves the plan; Esc cancels.'}
        </StepBar>
      );
    } else if (mode === 'measure') {
      stepBar = liveMeasure ? (
        <StepBar kind="info" title={forTrade('Measuring')}>
          This segment <strong>{liveMeasure.segmentMeters !== null ? formatLength(liveMeasure.segmentMeters, units) : '—'}</strong>
          {' · '}total so far <strong>{formatLength(liveMeasure.totalMeters, units)}</strong>.
          Click to add a point (it snaps to other lines; hold Ctrl and it won’t), double-click to finish, Ctrl+Z undoes a
          point, Esc cancels.
        </StepBar>
      ) : (
        <StepBar kind="info" title={forTrade('Measuring')}>
          {choiceButtons(measureKind, setMeasureKind)}
          {measureKind === 'wall' && (
            <label
              className="both-sides"
              title="For an interior wall finished on both sides — its wall area counts twice. Rooms from Quick Area already count each side from inside the room."
            >
              <input type="checkbox" checked={bothSides} onChange={toggleBothSides} /> Both sides
            </label>
          )}
          <span className="preset-chips">
            {presets.map((p) =>
              renamingPresetId === p.id ? (
                <input
                  key={p.id}
                  className="preset-rename"
                  autoFocus
                  value={presetNameText}
                  onChange={(e) => setPresetNameText(e.target.value)}
                  onBlur={() => {
                    renamePreset(p.id, presetNameText);
                    setRenamingPresetId(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      renamePreset(p.id, presetNameText);
                      setRenamingPresetId(null);
                    }
                    if (e.key === 'Escape') setRenamingPresetId(null);
                  }}
                />
              ) : (
                <span key={p.id} className="preset-chip">
                  <button
                    className="preset-chip-use"
                    title="Use this preset — double-click to rename it"
                    onClick={() => applyPreset(p)}
                    onDoubleClick={() => {
                      setRenamingPresetId(p.id);
                      setPresetNameText(p.name);
                    }}
                  >
                    {p.name}
                  </button>
                  <button className="preset-chip-x" title="Delete this preset" aria-label={`Delete ${p.name}`} onClick={() => deletePreset(p.id)}>
                    ✕
                  </button>
                </span>
              ),
            )}
            {presets.length < MAX_PRESETS ? (
              <button className="unit-switch save-preset" onClick={saveCurrentAsPreset}>
                Save as preset
              </button>
            ) : (
              <span className="preset-full-note">Preset list full — delete one with its ✕</span>
            )}
          </span>
          {' '}
          {choiceDef(measureKind)?.hint
            ? choiceDef(measureKind)!.hint
            : measureKind === 'ceiling'
            ? 'Click the corners of the ceiling, double-click to close it — or Alt+drag a quick box. Drag moves the plan.'
            : measureKind === 'deck'
              ? 'Click the corners of the deck or porch floor, double-click to close it — or Alt+drag a quick box.'
              : measureKind === 'trim'
                ? 'Click along the baseboard or casing, double-click to finish. Drag moves the plan.'
                : measureKind === 'fascia' || measureKind === 'soffit'
                  ? `Click along the ${measureKind}, double-click to finish. Priced per foot. Along the eaves, the roof plan is fine; up a gable’s slope, trace it on the elevation, where its real length shows.`
                  : measureKind === 'siding'
                    ? `Click along the wall on the plan or elevation; it is priced as length × the height above (${formatLength(defaultHeightM, units)}). Doors and windows you assign to it come off.`
                    : 'Click to start a line, keep clicking to add segments, double-click to finish. Drag always moves the plan. Ctrl+Z undoes.'}
        </StepBar>
      );
    } else if (mode === 'count') {
      stepBar = (
        <StepBar kind="info" title={forTrade('Count')}>
          Drag a box around one symbol to find every copy on this page. Click markers to fix the count. Space-drag
          moves the plan. Done when finished.
        </StepBar>
      );
    } else if (mode === 'note') {
      stepBar = (
        <StepBar kind="info" title="Notes and highlights">
          Click the plan to write a note, or drag to highlight. Space-drag moves the plan. Esc when finished.
        </StepBar>
      );
    } else if (mode === 'scaleArea' && boxing) {
      stepBar = (
        <StepBar kind="info" title={`Where ${boxing.name} is`}>
          Drag a box around one {boxing.name}. Do the same on its other sheets. Space-drag moves the plan. Done when finished.
        </StepBar>
      );
    } else if (mode === 'scaleArea') {
      stepBar = (
        <StepBar kind="info" title="Drawing at its own scale">
          Drag a box around the detail or drawing, then pick its scale. Space-drag moves the plan. Done when finished.
        </StepBar>
      );
    } else if (mode === 'openings') {
      stepBar = (
        <StepBar kind="info" title="Openings">
          Click on a door or window on the plan — I’ll ask what it is and subtract it from the
          wall area. Esc cancels.
        </StepBar>
      );
    } else if (mode === 'quickArea') {
      stepBar = (
        <StepBar kind="info" title={qa?.sub === 'cutout' ? 'Cutting out' : qa?.sub === 'draw' ? 'Drawing a cut-out' : forTrade('Quick Area')}>
          {qa?.sub === 'cutout'
            ? 'Click inside an obstacle (island, cabinets, stairs) to subtract it. Esc stops cutting out.'
            : qa?.sub === 'draw'
              ? 'Click the corners of the obstacle, double-click to finish. Ctrl+Z undoes a point, Esc stops.'
              : qaKeepGoing && qa
                ? 'Click the next room: this one is kept. Enter keeps the last room, Esc throws it away.'
                : 'Click inside a room — I’ll fill it in and give you a rough size. Then tweak the numbers on the right.'}
          {scan && !qa?.sub?.match(/cutout|draw/) && (
            <> {scanWords} — fills can leak through faint or broken lines, so check each room’s outline.</>
          )}
        </StepBar>
      );
    } else if (!scale) {
      stepBar = (
        <StepBar kind="action" title="Step 2 of 4 · Set the scale">
          {scaleNote ? (
            <>
              {scaleNote.paper ? (
                <>
                  This sheet says <strong>{scaleNote.note}</strong>, but this PDF is {scaleNote.paper.actual} size — on
                  this page the drawing is really <strong>1:{scaleNote.ratio}</strong>.{' '}
                </>
              ) : scaleNote.halfSizeStated ? (
                <>
                  This sheet says <strong>{scaleNote.note}</strong> and that it's a half-size print — so on this page
                  it's really <strong>1:{scaleNote.ratio}</strong>.{' '}
                </>
              ) : (
                <>
                  {scaleNote.others && !scaleNote.named ? (
                    <>This sheet has drawings at <strong>different scales</strong>. Use the one written under yours: </>
                  ) : scaleNote.others ? (
                    <>
                      The plan on this sheet says <strong>{scaleNote.note}</strong>. Other drawings on it are at another scale.{' '}
                    </>
                  ) : (
                    <>
                      This sheet says <strong>{scaleNote.note}</strong>.{' '}
                    </>
                  )}
                </>
              )}
              <button className="tool go-button step-bar-action" data-tour="scale-read" onClick={() => applyScaleRatio(scaleNote.ratio)}>
                {scaleNote.others && !scaleNote.paper ? `${scaleNote.note} (1:${scaleNote.ratio})` : `Use 1:${scaleNote.ratio}`}
              </button>{' '}
              {scaleNote.others?.map((o) => (
                <Fragment key={o.ratio}>
                  <button className="tool step-bar-action" onClick={() => applyScaleRatio(o.ratio)}>
                    {o.note} (1:{o.ratio})
                  </button>{' '}
                </Fragment>
              ))}
              {scaleNote.halfSize && (
                <>
                  <button className="tool step-bar-action" onClick={() => applyScaleRatio(scaleNote.halfSize!)}>
                    Half-size print? Use 1:{scaleNote.halfSize}
                  </button>{' '}
                </>
              )}
              or click <strong>Set Scale</strong> and the two ends of something whose length you know.
            </>
          ) : scan ? (
            <>
              {scanWords}: its scale and dimensions can’t be read automatically, and sizes taken off it are less
              exact. Click <strong>Set Scale</strong> and the two ends of the <strong>longest</strong> written
              dimension you can find, then do the double-check.
            </>
          ) : sheetScale?.notToScale ? (
            <>
              This sheet is marked <strong>NOT TO SCALE</strong> — measurements off it may be wrong. If you must,
              click <strong>Set Scale</strong> on a dimension written right beside what you're measuring.
            </>
          ) : (
            <>
              Click <strong>Set Scale</strong> in the toolbar, then click the two ends of anything whose length you
              know. If the plan already says its scale, pick it from <strong>Common scales…</strong> instead.
            </>
          )}
        </StepBar>
      );
    } else if (dimWarning && scale) {
      const ex = dimWarning.check.examples[0];
      stepBar = (
        <StepBar kind="action" title="Check the scale">
          The plan's own dimensions don't fit <strong>{formatRatio(scale.pointsPerMeter)}</strong>:{' '}
          {dimWarning.check.agree} of them fit <strong>1:{dimWarning.ratio}</strong>
          {ex && (
            <>
              {' '}
              (“{ex.text}” is drawn {formatLength(ex.spanPt / scale.pointsPerMeter, units)} long at{' '}
              {formatRatio(scale.pointsPerMeter)})
            </>
          )}
          .{' '}
          <button className="tool go-button step-bar-action" onClick={() => applyScaleRatio(dimWarning.ratio)}>
            Use 1:{dimWarning.ratio}
          </button>{' '}
          <button
            className="tool step-bar-action"
            onClick={() => setPageScale({ ...scale, dimsIgnored: true })}
            title="Keep this scale — e.g. you checked it against a known length"
          >
            Keep {formatRatio(scale.pointsPerMeter)}
          </button>
        </StepBar>
      );
    } else if (scaleOffer && scaleOffer.page === pageNum && scale?.pointsPerMeter === scaleOffer.ppm) {
      const n = scaleOffer.pages.length;
      stepBar = (
        <StepBar kind="action" title="Same scale on the other sheets?">
          {n} other sheet{n === 1 ? ' is' : 's are'} this size with no scale yet (
          {scaleOffer.pages.slice(0, 6).map(pageLabelOf).join(', ')}
          {n > 6 ? ` and ${n - 6} more` : ''})
          {scaleOffer.skipped > 0 && (
            <>
              {' '}
              ({scaleOffer.skipped} more {scaleOffer.skipped === 1 ? 'says' : 'say'} another scale on the sheet, so{' '}
              {scaleOffer.skipped === 1 ? 'it keeps' : 'they keep'} {scaleOffer.skipped === 1 ? 'its' : 'their'} own)
            </>
          )}
          . Use <strong>{formatRatio(scaleOffer.ppm)}</strong> on {n === 1 ? 'it' : 'them'} too?{' '}
          <button className="tool go-button step-bar-action" onClick={applyScaleOffer}>
            Use on {n} sheet{n === 1 ? '' : 's'}
          </button>{' '}
          <button className="tool step-bar-action" onClick={() => setScaleOffer(null)}>
            No thanks
          </button>
        </StepBar>
      );
    } else {
      stepBar = trade.jobPrice === null && trade.jobBar.length > 0 ? (
        <StepBar kind="action" title={`Step 4 of 4 · Check your ${MANY_TOOLS ? `${tradeTool.name} ` : ''}prices`}>
          You’ve measured {trade.jobBar.join(', ')}. To see a price, fill in {needWords(trade.prices.needs)}.{' '}
          <button className="tool go-button step-bar-action" onClick={trade.openMain}>
            Fill {trade.prices.needs.length === 1 ? 'it' : 'them'} in
          </button>
        </StepBar>
      ) : showRenameTip ? (
        <StepBar kind="info" title="Tip">
          Double-click a name in the <strong>Measurements</strong> list to rename it — e.g.{' '}
          <em>“North wall, office 3”</em>. Names show up on the quote and the Excel export.{' '}
          <button className="unit-switch" onClick={() => setShowRenameTip(false)}>
            OK
          </button>
        </StepBar>
      ) : (
        scan ? (
          <StepBar kind="info" title="Step 3 of 4 · Measure (scanned sheet)">
            {scanWords}: sizes taken off it are less exact. Check a few against dimensions written on the plan.
          </StepBar>
        ) : showTradeBar ? null : (
          <StepBar kind="success" title="Step 3 of 4 · Measure">
            Scale set! {MANY_TOOLS ? 'Click your trade in the tabs above to see what it measures. Or use' : 'Use'}{' '}
            <strong>Measure</strong> for lengths or <strong>Quick Area</strong> for a
            rough room square footage.
          </StepBar>
        )
      );
    }
  }

  /** Every trade's materials, for the suppliers' costs. */
  const supplierProps = () => ({
    buys: sessions.flatMap((s, i) => s.prices.buys().map((b) => ({ ...b, tool: ON_TOOLS[i].id, toolName: ON_TOOLS[i].name }))),
    toolId: tradeTool.id,
    onUse: (changes: readonly { tool: string; path: string; v: number }[]) =>
      sessions.forEach((s, i) => {
        const own = changes.filter((c) => c.tool === ON_TOOLS[i].id);
        if (own.length) s.prices.takePrices(own);
      }),
    showToast,
  });
  return (
    <PaperContext.Provider value={paper}>
    <div
      className={`app ${dragging ? 'dragging' : ''} ${isElectron ? 'electron' : ''} ${
        winMaximized ? 'maximized' : ''
      } ${!plan ? 'home' : ''}`}
    >
      {isElectron && (
        <TitleBar
          fileName={plan?.name ?? null}
          maximized={winMaximized}
          onMaximizedChange={setWinMaximized}
          update={updateState}
          onCheckUpdates={() => void checkUpdatesNow()}
          theme={theme}
          onToggleTheme={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
          onReport={currentPass() && (plan || !welcomeOpen) ? () => setReportOpen(true) : undefined}
        />
      )}
      <input
        ref={fileInputRef}
        type="file"
        accept="application/pdf,.pdf"
        multiple
        style={{ display: 'none' }}
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          if (files.length) pickedPdfs(files);
          e.target.value = '';
        }}
      />
      <input
        ref={importInputRef}
        type="file"
        accept={PROJECT_EXT}
        data-testid="import-input"
        style={{ display: 'none' }}
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void importProjectFile(f);
          e.target.value = '';
        }}
      />
      {plan && (
      <Toolbar
        plan={plan}
        pageNum={plan && selectedPages.length > 0 ? selectedPages.indexOf(pageNum - 1) + 1 : pageNum}
        numPages={plan && selectedPages.length > 0 ? selectedPages.length : (plan?.pages.length ?? 0)}
        onOpenPlans={() => setPlansOpen(true)}
        onSwitchProject={() => setSwitcherOpen(true)}
        onPageChange={gotoPage}
        mode={boxing ? 'pan' : mode}
        onModeChange={changeMode}
        onToolBlocked={(tool) => setToolHint(tool)}
        scale={scale}
        onPresetSelect={applyScaleRatio}
        onCustomScale={() => setCustomScaleOpen(true)}
        onScaleArea={() => {
          if (!scale) {
            showToast('Set the main plan’s scale first — then box the drawings that differ from it.');
            return;
          }
          setBoxingUnit(null);
          changeMode('scaleArea');
        }}
        onConfirmScale={startDoubleCheck}
        scaleFromLabel={scale?.copiedFrom ? pageLabelOf(scale.copiedFrom) : undefined}
        units={units}
        onToggleUnits={toggleUnits}
        onShowShortcuts={() => setShortcutsOpen(true)}
        onTutorial={() => void startTour()}
        measureCount={pageMeasurements.length}
        panelOpen={panelOpen}
        onTogglePanel={() =>
          setPanelOpen((open) => {
            savePanelOpen(!open);
            return !open;
          })
        }
        onOpenPriceBook={trade.openSettings}
        onOpenQuote={trade.openMain}
        mainLabel={tradeTool.mainLabel}
        mainTitle={tradeTool.mainTitle}
        settingsTitle={tradeTool.settingsTitle}
        toolTabs={ON_TOOLS.length > 1 ? ON_TOOLS.map((t) => ({ id: t.id, name: t.name, short: ON_TOOLS.length > 3 ? t.shortName : undefined })) : undefined}
        activeToolId={tradeTool.id}
        onToolTab={(id) => {
          switchToolTab(id);
          if (plan) askBasics(ON_TOOLS.findIndex((t) => t.id === id));
        }}
        onOpenPages={() => setPagesOpen(true)}
        onGoHome={goHome}
        pageCustomLabel={pagePropsMap[pageNum]?.label ?? ''}
        onRenamePage={() => {
          setPageRenameText(pagePropsMap[pageNum]?.label ?? '');
          setPageRenameOpen(true);
        }}
        activeCount={activeMeasurements.length}
        onUndo={undoStep}
        onRedo={redoStep}
        canRedo={canRedo}
        canUndo={canUndoHistory}
        onClearAll={clearAllActive}
        scratchActive={scratchActive}
        onToggleScratch={toggleScratch}
        onOpenHistory={() => setHistoryOpen(true)}
        onMarkedPlan={() => setMarkedOpen(true)}
        onAreas={() => setAreasOpen(true)}
        onFind={() => setFindAsked((n) => (n ?? 0) + 1)}
        onBeside={() => setBeside((b) => (b === null ? 'same' : null))}
        besideOpen={beside !== null}
        onBesideOut={moveSideOut}
        onListOut={moveListOut}
        listOut={!!listWin}
        besideOut={!!sideWin}
        onNotes={() => changeMode('note')}
        onChanges={(() => {
          const f = plan?.files.find((x) => x.was);
          return f ? () => setChangesOf(f.key) : null;
        })()}
        onBackup={currentProject ? () => void backupProject(currentProject) : undefined}
        onSaveTemplate={currentProject ? () => setTemplateOpen(true) : undefined}
      />
      )}
      {pageRenameOpen && (
        <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && setPageRenameOpen(false)}>
          <div className="modal page-rename-modal">
            <div className="modal-title">Name this page</div>
            <p className="modal-text">
              Shows in the page list, the Measurements panel, and the per-page quote — e.g.{' '}
              <em>“A3 – Party Room”</em>. Leave it blank to go back to “Page {pageNum}”.
            </p>
            <input
              className="np-input big"
              autoFocus
              placeholder={`Page ${pageNum}`}
              value={pageRenameText}
              onChange={(e) => setPageRenameText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  setPagePropsFor(pageNum, { label: pageRenameText.trim() });
                  setPageRenameOpen(false);
                }
                if (e.key === 'Escape') setPageRenameOpen(false);
              }}
            />
            <div className="modal-actions">
              <button className="tool" onClick={() => setPageRenameOpen(false)}>Cancel</button>
              <button
                className="tool go-button"
                onClick={() => {
                  setPagePropsFor(pageNum, { label: pageRenameText.trim() });
                  setPageRenameOpen(false);
                }}
              >
                Save name
              </button>
            </div>
          </div>
        </div>
      )}
      {plan && stepBar}
      {tradeBar}
      {plan && (
      <div className="plan-row">
      <div className="viewer-wrap">
        <Viewer
          ref={viewerRef}
          plan={plan}
          pageNum={pageNum}
          view={view}
          onViewChange={setView}
          onPanBy={panViewBy}
          mode={mode}
          spaceDown={spaceDown}
          viewLocked={viewLocked}
          onLockedNudge={onLockedNudge}
          dark={theme === 'dark'}
          pointsPerMeter={scale?.pointsPerMeter ?? null}
          units={units}
          measurements={activeMeasurements}
          backgroundMeasurements={scratchActive ? pageMeasurements : undefined}
          backgroundOpacity={scratchOpacity}
          selectedId={selectedId}
          showNamesOnPlan={showNamesOnPlan}
          measureKind={shapeOf(measureKind)}
          rotation={currentPageRotation}
          poster={currentProject && pageNum === (currentProject.pages[0] ?? 0) + 1 ? knownThumbs().get(currentProject.id) : undefined}
          nextPages={[selectedPages[selectedPages.indexOf(pageNum - 1) + 1], selectedPages[selectedPages.indexOf(pageNum - 1) - 1]].flatMap((i) => (i === undefined ? [] : [{ page: i + 1, rotation: pageRotation(pagePropsMap, i + 1) }]))}
          dimHighlight={dimGuess && !dimEdited ? dimGuess.box : null}
          areaOverlays={areaOverlays}
          qaDrawing={qa?.sub === 'draw'}
          onTwoPoints={handleTwoPoints}
          onProbeDimension={probeDimension}
          onFirstPointPlaced={() => setFirstPointPlaced(true)}
          onCancelIntent={() => {
            resetInteraction();
            if (qa?.sub === 'cutout') setQa({ ...qa, sub: 'fill' });
            if (qa?.sub === 'draw') setQa({ ...qa, sub: 'fill' });
          }}
          onFinishMeasurement={handleFinishMeasurement}
          onFinishCutoutPolygon={handleCutoutPolygon}
          onLiveMeasure={setLiveMeasure}
          onSelect={setSelectedId}
          onMeasureMenu={
            scratchActive
              ? undefined
              : (id, x, y) => {
                  setSelectedId(id);
                  setMeasureMenu({ id, x, y });
                }
          }
          onDeleteMeasurement={deleteActiveMeasurement}
          onQuickAreaClick={(p) => void handleQuickAreaClick(p)}
          onOpeningClick={(p, shown) => {
            setPendingOpening(p);
            setPendingOpeningShown(shown);
          }}
          countColor={countColor}
          onCountBox={handleCountBox}
          onCountClick={handleCountClick}
          notes={notesShown ? pageNotes : undefined}
          noteOpen={noteOpen}
          onNoteClick={(p) => setNoteOpen(addNote({ x: p.x, y: p.y }))}
          onNoteBox={(a, b) => void addNote({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y) })}
          onNoteMove={(id, dx, dy) => writeNotes(pageNum, pageNotes.map((n) => (n.id === id ? { ...n, x: n.x + dx, y: n.y + dy } : n)))}
          onNoteOpen={setNoteOpen}
          finds={finds}
          links={scratchActive ? undefined : sheetLinks.links}
          onLink={(i) => {
            const link = sheetLinks.links[i];
            if (link?.counted) setAsking(link);
            else if (link) followLink(link.page, link.no);
          }}
          split={beside !== null && !sideWin}
          scaleAreas={planBoxes}
          pointsPerMeterAt={(p) => (scale ? pointsPerMeterAt(scale, p) : null)}
          onScaleAreaBox={handleScaleAreaBox}
          resetSignal={resetSignal}
          finishSignal={finishSignal}
          chainUndoSignal={chainUndoSignal}
        />
        {cameFrom && cameFrom.to === pageNum && findPages.includes(cameFrom.page) && (
          <BackChip from={pageLabelOf(cameFrom.page)} beside={beside === null} picked={cameFrom.picked} onPickAgain={() => {
            setPickFor(cameFrom.picked ?? null);
            goBack(false);
          }} onBack={() => goBack(false)} onBeside={() => goBack(true)} onClose={() => setCameFrom(null)} />
        )}
        {plan && mode === 'note' && (
          <NotesCard
            notes={notes}
            pages={findPages}
            page={pageNum}
            color={noteColor}
            shown={notesShown}
            labelOf={pageLabelOf}
            onColor={setNoteColor}
            onShown={setNotesShown}
            onGo={(p, n) => goToPlace(p, { x: n.x, y: n.y, w: n.w ?? 0, h: n.h ?? 0 })}
            onDone={() => changeMode('pan')}
          />
        )}
        {plan && openNote && (() => {
          const at = rotatePoint(openNote);
          return (
            <NoteEditor
              key={openNote.id}
              note={openNote}
              x={at.x * view.zoom + view.panX + 14}
              y={at.y * view.zoom + view.panY + 18}
              onDraft={(change) => draftNote(pageNum, openNote.id, change)}
              onDone={() => doneNote(pageNum, openNote.id)}
              onDelete={() => {
                writeNotes(pageNum, pageNotes.filter((n) => n !== openNote));
                setNoteOpen(null);
              }}
              onClose={() => setNoteOpen(null)}
            />
          );
        })()}
        {plan && findAsked !== null && (
          <FindCard
            doc={plan.doc}
            pages={findPages}
            page={pageNum}
            labelOf={pageLabelOf}
            asked={findAsked}
            onHits={onHits}
            onGo={(h) => goToPlace(h.page, h)}
            onClose={() => setFindAsked(null)}
          />
        )}
        {plan && changes.file && changes.was && (
          <ChangesCard
            newName={changes.file.name}
            oldName={changes.was.name}
            pages={changes.pages}
            sheets={changes.sheets}
            left={changes.left}
            failed={changes.failed}
            page={pageNum}
            labelOf={pageLabelOf}
            measuredAt={(s) => pageMeasurements.filter((m) => touches(m, s)).map((m) => m.label)}
            measured={pageMeasurements.length}
            onSheet={gotoPageDirect}
            onSpot={(i) => {
              const s = changes.sheets[pageNum]?.spots[i];
              // With room around it, to see where on the plan it is.
              if (s) zoomToPoints([{ x: s.x, y: s.y }, { x: s.x + s.w, y: s.y + s.h }], 260);
            }}
            onSeen={(i, on) => {
              const c = changes.sheets[pageNum];
              if (c) changes.put(pageNum, { ...c, seen: on ? [...c.seen, i] : c.seen.filter((x) => x !== i) });
            }}
            onMove={moveWithDrawing}
            onClose={() => setChangesOf(null)}
          />
        )}
        {scratchActive && (
          <OverlayBar opacity={scratchOpacity} onOpacity={changeScratchOpacity} onExit={toggleScratch} />
        )}
        {pendingOpening && (
          <OpeningPopover
            x={(pendingOpeningShown ?? pendingOpening).x * view.zoom + view.panX + 14}
            y={(pendingOpeningShown ?? pendingOpening).y * view.zoom + view.panY - 10}
            units={units}
            sizes={openingSizes}
            onPick={pickOpening}
            onCancel={() => setPendingOpening(null)}
          />
        )}
        {plan && panelOpen && (
          <MeasurementsPanel
            items={pageMeasurements}
            pages={panelPages}
            currentPage={pageNum}
            onGotoPage={gotoPageDirect}
            units={units}
            selectedId={selectedId}
            defaultHeightM={defaultHeightM}
            openingSizes={openingSizes}
            deduct={deduct}
            onDefaultHeightChange={(m) => {
              setDefaultHeightM(m);
              saveDefaultWallHeight(m);
            }}
            onOpeningSizesChange={(s) => {
              setOpeningSizes(s);
              saveOpeningSizes(s);
            }}
            onToggleDeduct={() => {
              if (!plan) return;
              const next = !deduct;
              setDeduct(next);
              saveDeductOpenings(plan.fingerprint, pageNum, next);
            }}
            onSelect={setSelectedId}
            onRename={renameMeasurement}
            showNamesOnPlan={showNamesOnPlan}
            onToggleShowNames={() => setShowNamesOnPlan((v) => !v)}
            onSetHeight={(id, h) => setMeasurementHeights([id], h)}
            onSetHeights={setMeasurementHeights}
            rowExtra={(m) => (toolKnows(tradeTool, m) ? trade.rowExtra(m) : null)}
            countColor={countColor}
            sectionNote={trade.sectionNote}
            panelExtra={trade.panelExtra}
            onSetOpeningSf={setOpeningSf}
            onSetOpeningAssignment={setOpeningAssignment}
            onChecked={(id) => editMeasurement(id, (m) => (m.kind === 'area' ? (({ check: _done, ...rest }) => rest)(m) : m))}
            onSetCountAs={setCountAs}
            onDelete={deleteMeasurement}
            onRowMenu={scratchActive ? undefined : (id, x, y) => setMeasureMenu({ id, x, y, win: listWin })}
            key={listWin ? 'out' : 'in'}
            win={listWin}
            dark={theme === 'dark'}
            pageLabel={pageLabelOf(pageNum)}
            onMoveOut={moveListOut}
            onCopyToPages={scratchActive ? undefined : () => void openCopyToPages()}
            onClose={() => {
              savePanelOpen(false);
              setPanelOpen(false);
            }}
          />
        )}
        {plan && mode === 'scaleArea' && boxing && (
          <UnitBoxCard
            unit={boxing}
            page={pageNum}
            labelOf={pageLabelOf}
            inside={inUnit(boxing.id)}
            onRemove={(boxId) => setAreas((a) => ({ ...a, units: a.units.map((u) => (u.id === boxing.id ? { ...u, boxes: u.boxes.filter((b) => b.id !== boxId) } : u)) }))}
            onDone={() => {
              changeMode('pan');
              setAreasOpen(true);
            }}
          />
        )}
        {plan && mode === 'scaleArea' && !boxing && scale && (
          <ScaleAreaCard
            areas={scale.areas ?? []}
            draft={scaleDraft}
            pageRatio={formatRatio(scale.pointsPerMeter)}
            checkDraft={checkScaleDraft}
            onSave={(ratio, label) => {
              if (!scaleDraft) return;
              const { x, y, w, h } = scaleDraft;
              setPageScale({
                ...scale,
                areas: [...(scale.areas ?? []), { id: newId(), x, y, w, h, pointsPerMeter: pointsPerMeterFromRatio(ratio), label }],
              });
              setScaleDraft(null);
              showToast(`Saved. Measurements that start inside that box use ${label}.`);
            }}
            onCancelDraft={() => setScaleDraft(null)}
            onRemove={(id) => setPageScale({ ...scale, areas: (scale.areas ?? []).filter((a) => a.id !== id) })}
            onDone={() => changeMode('pan')}
          />
        )}
        {plan && mode === 'count' && (() => {
          const sel = activeMeasurements.find((m): m is CountMeasurement => m.id === selectedId && m.kind === 'count') ?? null;
          const run = countRun && sel && countRun.id === sel.id && countRun.page === pageNum ? countRun : null;
          // Those already added drop off the card (and come back with undo).
          const alike = run && sel ? run.others.filter((l) => !l.every((p) => sel.points.some((q) => pointDistance(p, q) < 0.01))) : [];
          return (
            <CountCard
              count={sel}
              busy={countBusy}
              canRetune={!!run}
              atStrictest={!run || run.step <= 0}
              atLoosest={!run || run.step >= COUNT_STEPS.length - 1}
              openingDoors={activeMeasurements.filter((m) => m.kind === 'opening' && m.openType === 'door').length}
              pricingOn={trade.countsPriced}
              toolPricesCounts={tradeTool.pricesCounts}
              picker={sel && !scratchActive && tradeTool.ownCounts ? trade.countPicker?.(sel) : undefined}
              otherSheets={run && !scratchActive ? panelPages.length - 1 : 0}
              progress={countProgress}
              onOtherSheets={() => void countOtherSheets(panelPages.map((p) => p.pageNum).filter((n) => n !== pageNum))}
              alike={alike}
              drawAlike={drawAlike}
              onAddAlike={(i) => sel && persistActive(pageNum, activeMeasurements.map((m) => (m === sel ? { ...sel, points: [...sel.points, ...alike[i]] } : m)))}
              onAddAllAlike={() => sel && persistActive(pageNum, activeMeasurements.map((m) => (m === sel ? { ...sel, points: [...sel.points, ...alike.flat()] } : m)))}
              left={run?.left ?? null}
              twice={run?.drawing && sel && sel.points.length > run.drawing.length ? run.drawing.length : null}
              onOneDrawing={() => {
                if (!run?.drawing || !sel) return;
                const { drawing } = run;
                persistActive(pageNum, activeMeasurements.map((m) => (m === sel ? { ...sel, points: drawing } : m)));
                setCountRun({ ...run, others: [], drawing: undefined });
              }}
              onRename={(label) => sel && updateActiveCount(sel.id, { label })}
              onCountAs={(countAs) => sel && updateActiveCount(sel.id, { countAs })}
              onStricter={() => run && void runCount(run.box, run.step - 1, run.id)}
              onLooser={() => run && void runCount(run.box, run.step + 1, run.id)}
              onOnlyBoxed={() => {
                if (!run || !sel) return;
                const mid = { x: run.box.x + run.box.w / 2, y: run.box.y + run.box.h / 2 };
                const boxed = sel.points.reduce((a, b) => (pointDistance(b, mid) < pointDistance(a, mid) ? b : a));
                persistActive(pageNum, activeMeasurements.map((m) => (m === sel ? { ...sel, points: [boxed] } : m)));
              }}
              onDelete={() => {
                if (!sel) return;
                deleteActiveMeasurement(sel.id);
                setCountRun(null);
              }}
              onDone={() => changeMode('pan')}
            />
          );
        })()}
        {plan && qa && qaValues && (
          <QuickAreaCard
            values={qaValues}
            cutouts={qa.cutouts.map((c) => ({ areaM2: c.areaM2, kind: c.kind }))}
            units={units}
            cuttingOut={qa.sub === 'cutout'}
            drawingCutout={qa.sub === 'draw'}
            busy={qaBusy}
            keepGoing={qaKeepGoing}
            onToggleKeepGoing={toggleQaKeepGoing}
            onChange={setQaValues}
            onToggleCutout={() =>
              setQa({ ...qa, sub: qa.sub === 'cutout' ? 'fill' : 'cutout' })
            }
            onToggleDrawCutout={() =>
              setQa({ ...qa, sub: qa.sub === 'draw' ? 'fill' : 'draw' })
            }
            onRemoveCutout={(i) => {
              const cutouts = qa.cutouts.filter((_, idx) => idx !== i);
              setQa({ ...qa, cutouts });
              const nums = qaNumbers({ ...qa, cutouts });
              setQaValues((v) => (v ? { ...v, ...nums, filled: nums } : v));
            }}
            onAccept={acceptQa}
            onCancel={cancelQa}
          />
        )}
      </div>
      {beside !== null && (
        <SidePane
          plan={plan}
          pageNum={pageNum}
          what={beside}
          pages={findPages}
          labelOf={pageLabelOf}
          rotationOf={(n) => pageRotation(pagePropsMap, n)}
          view={view}
          onMove={(v) => viewerRef.current?.moveTo(v)}
          dark={theme === 'dark'}
          spaceDown={spaceDown}
          viewLocked={viewLocked}
          onLockedNudge={onLockedNudge}
          onWhat={setBeside}
          onClose={() => setBeside(null)}
          key={sideWin ? 'out' : 'in'}
          win={sideWin}
          onMoveOut={moveSideOut}
        />
      )}
      </div>
      )}
      {historyOpen && (
        <HistoryPanel
          entries={history[`${activeLayerKey}:${pageNum}`] ?? []}
          layerLabel={scratchActive ? 'Scratch overlay' : 'Real measurements'}
          onRevert={(items) => {
            revertToHistory(activeLayerKey, pageNum, items);
            setHistoryOpen(false);
          }}
          onClose={() => setHistoryOpen(false)}
        />
      )}
      {plan && markedOpen && (
        <MarkedPlanModal
          sheets={findPages
            .map((n) => ({ pageNum: n, label: pageLabelOf(n), count: measuredPages.find((p) => p.pageNum === n)?.items.length ?? 0, notes: notes[n]?.length ?? 0 }))
            .filter((s) => s.count + s.notes > 0)}
          current={pageNum}
          trades={ON_TOOLS}
          onSave={saveMarkedPlan}
          onClose={() => setMarkedOpen(false)}
        />
      )}
      {!plan && welcomeOpen && (
        <Welcome
          projectCount={projects.length}
          company={business.name}
          onBack={stillIn() ? () => setWelcomeOpen(false) : undefined}
          onSignedIn={(a) => {
            void flushReports();
            const me = saveAccount(a);
            setAccount(me);
            // A company already typed under Your business is left alone.
            if (me.company && !business.name) {
              const b = { ...business, name: me.company };
              setBusiness(b);
              saveBusiness(b);
            }
            // Which tools are on is fixed at start-up, so a different set
            // means starting again (nothing is open here).
            const ids = (l: readonly { id: string }[]) => l.map((t) => t.id).join();
            if (ids(toolsOn()) !== ids(ON_TOOLS)) window.location.reload();
            else setWelcomeOpen(false);
          }}
        />
      )}
      {!plan && !welcomeOpen && homePage === 'tools' && <ToolsPage onBack={() => setHomePage('home')} />}
      {!plan && !welcomeOpen && homePage === 'activity' && <ActivityPage onBack={() => setHomePage('home')} />}
      {!plan && !welcomeOpen && homePage === 'bids' && <BidsPage projects={homeProjects} onBid={setBid} onOpen={(id) => void openProject(id)} onRealCost={(id, tool) => void openRealCost(id, tool)} showToast={showToast} onBack={() => setHomePage('home')} />}
      {!plan && !welcomeOpen && homePage === 'suppliers' && <SuppliersPage {...supplierProps()} onBack={() => setHomePage('home')} />}
      {!plan && !welcomeOpen && homePage === 'home' && (
        <Dashboard
          onOpenSuppliers={() => setHomePage('suppliers')}
          onTutorial={() => void startTour()}
          onOpenTools={() => setHomePage('tools')}
          onOpenActivity={() => setHomePage('activity')}
          onOpenBids={() => setHomePage('bids')}
          activeToolId={tradeTool.id}
          onStartInTool={(id) => {
            switchToolTab(id);
            newProject();
          }}
          account={account}
          signedIn={!!currentPass()}
          onSignIn={() => setWelcomeOpen(true)}
          onSignOut={() => {
            endSession();
            forgetAccount();
            setAccount(null);
            setWelcomeOpen(true);
          }}
          projects={homeProjects}
          projectStats={projectStats}
          stats={dashStats}
          whatsNew={whatsNew}
          onDismissWhatsNew={dismissWhatsNew}
          onNewProject={() => {
            newProject();
          }}
          onImportProject={() => importInputRef.current?.click()}
          thumbs={knownThumbs()}
          onOpenProject={(id) => void openProject(id)}
          onProjectMenu={(id) => setCardAction(projects.find((x) => x.id === id) ?? null)}
          onDeleteProject={(id) => {
            const p = projects.find((x) => x.id === id);
            if (p) setDeletingProject(p);
          }}
        />
      )}
      {plan && measureMenu && (() => {
        const m = pageMeasurements.find((x) => x.id === measureMenu.id);
        if (!m) return null;
        return (
          <MeasureMenu
            key={m.id}
            m={m}
            win={measureMenu.win ?? null}
            x={measureMenu.x}
            y={measureMenu.y}
            rooms={pageMeasurements
              .filter(takesOpenings)
              .map((x) => ({ id: x.id, label: x.label }))}
            onRename={(label) => renameMeasurement(m.id, label)}
            extra={(act) => (toolKnows(tradeTool, m) ? trade.menuExtra(m, act) : null)}
            onSetPurpose={(p) => setMeasurementPurpose(m.id, p)}
            onSetSides={(n) => setMeasurementSides(m.id, n)}
            onToggleWalls={() => toggleRoomWalls(m.id)}
            onSetAssign={(r) => setOpeningAssignment(m.id, r)}
            onSetCountAs={(c) => setCountAs(m.id, c)}
            units={areas.units}
            onSetUnit={(id) =>
              editMeasurement(m.id, (x) => {
                const { unit: _was, ...rest } = x;
                return (id ? { ...rest, unit: id } : rest) as Measurement;
              })
            }
            onZoomTo={() => void zoomToMeasurement(m)}
            onDelete={() => deleteMeasurement(m.id)}
            onClose={() => setMeasureMenu(null)}
          />
        );
      })()}
      <div className="statusbar">
        {loading || !plan ? (
          <span className="hint">{loading ? 'Opening your plan…' : ''}</span>
        ) : (
          <TotalsBar
            page={trade.pageBar}
            job={trade.jobBar}
            price={trade.jobPrice}
            needs={trade.prices.needs.length}
            pageLabel={pageLabelOf(pageNum)}
            onOpenQuote={trade.openMain}
            priceTitle={tradeTool.mainTitle}
            toCheck={roomsToCheck.length}
            onShowCheck={() => {
              const at = roomsToCheck.find((r) => r.page === pageNum) ?? roomsToCheck[0];
              if (!at) return;
              if (at.page !== pageNum) gotoPageDirect(at.page);
              savePanelOpen(true);
              setPanelOpen(true);
              setSelectedId(at.id);
            }}
          />
        )}
        {toast && <span className="toast">{toast}</span>}
        {plan && <SavedIndicator onBackup={currentProject ? () => void backupProject(currentProject) : undefined} />}
        {plan && (
          <ZoomBar
            ready={!!plan}
            zoom={view.zoom}
            onZoomIn={() => viewerRef.current?.zoomBy(1.2)}
            onZoomOut={() => viewerRef.current?.zoomBy(1 / 1.2)}
            onFitWidth={() => viewerRef.current?.fitWidth()}
            onFitPage={() => viewerRef.current?.fitPage()}
            viewLocked={viewLocked}
            onToggleViewLock={() => setViewLocked((v) => !v)}
            onRotatePage={rotatePage}
          />
        )}
      </div>
      {dragging && <div className="drop-veil">Drop the PDFs anywhere</div>}

      {toolHint && (
        <div className="measure-hint">
          <p>
            <strong>Set the scale first</strong> — it takes about 10 seconds, then{' '}
            {toolHint === 'measure' ? 'measuring' : 'Quick Area'} works.
          </p>
          <div className="modal-actions">
            <button className="tool" onClick={() => setToolHint(null)}>
              Not now
            </button>
            <button
              className="tool go-button"
              onClick={() => {
                setToolHint(null);
                changeMode('calibrate');
              }}
            >
              Set Scale Now
            </button>
          </div>
        </div>
      )}

      {flow.step === 'enterLength' && (
        <CalibrationModal
          units={units}
          readFromPlan={dimGuess}
          readEdited={dimEdited}
          onEditRead={() => setDimEdited(true)}
          onSubmit={handleCalibrationSubmit}
          onCancel={cancelFlow}
          onSwitchUnits={toggleUnits}
        />
      )}
      {flow.step === 'axisPrompt' && (
        <AxisPromptModal
          onMeasure={() => {
            setFlow({ step: 'axisMeasuring' });
            setMode('axisCheck');
          }}
          onSkip={cancelFlow}
        />
      )}
      {flow.step === 'axisExpected' && (
        <AxisExpectedModal
          units={units}
          measuredMeters={flow.measuredMeters}
          onSubmit={handleAxisExpected}
          onCancel={cancelFlow}
          onSwitchUnits={toggleUnits}
        />
      )}
      {flow.step === 'axisWarning' && (
        <AxisWarningModal
          units={units}
          measuredMeters={flow.measuredMeters}
          expectedMeters={flow.expectedMeters}
          onRemeasure={() => {
            setFlow({ step: 'axisMeasuring' });
            setMode('axisCheck');
          }}
          onLeaveUnverified={cancelFlow}
        />
      )}
      {customScaleOpen && (
        <CustomScaleModal
          onSubmit={(ratio) => {
            setCustomScaleOpen(false);
            applyScaleRatio(ratio);
          }}
          onCancel={() => setCustomScaleOpen(false)}
        />
      )}
      {tourOn && plan && !loading && <Tutorial parts={tourParts(tradeTool, MANY_TOOLS)} onExit={() => setTourOn(false)} />}
      {shortcutsOpen && <ShortcutsModal onClose={() => setShortcutsOpen(false)} />}
      {currentProject && templateOpen && (
        <TemplateModal
          defaultName={currentProject.name}
          onSave={(name) => {
            saveTemplateFrom(currentProject.id, name);
            setTemplateOpen(false);
            showToast(`Saved the template “${name}”. Pick it under Start from when you make a new project.`);
          }}
          onClose={() => setTemplateOpen(false)}
        />
      )}
      {plan && jumpOpen && (
        <JumpToSheet
          doc={plan.doc}
          pages={panelPages.map((p) => ({ pageNum: p.pageNum, label: p.label, count: p.items.length }))}
          current={pageNum}
          runs={planRuns}
          nameOf={nameOfPage}
          told={sheetLinks.told}
          onGo={(n, counted) => {
            setJumpOpen(false);
            gotoPageDirect(n);
            if (counted) showToast(`This should be ${counted}, counted from the sheets around it. Its own number can’t be read.`);
          }}
          onClose={() => setJumpOpen(false)}
        />
      )}
      {plan && asking && (
        <CountedSheet
          link={asking}
          from={pageLabelOf(asking.counted!.page)}
          to={pageLabelOf(asking.page)}
          onYes={() => followLink(asking.page)}
          onPick={() => {
            setPickFor(asking.no);
            setAsking(null);
          }}
          onClose={() => setAsking(null)}
        />
      )}
      {plan && pickFor && (
        <JumpToSheet
          title={`Which one is ${pickFor}?`}
          doc={plan.doc}
          pages={panelPages.map((p) => ({ pageNum: p.pageNum, label: p.label, count: p.items.length }))}
          current={pageNum}
          runs={planRuns}
          nameOf={nameOfPage}
          told={sheetLinks.told}
          onGo={(n) => {
            sheetLinks.tell(pickFor, n);
            followLink(n);
          }}
          onClose={() => setPickFor(null)}
        />
      )}
      {copyOpen && (
        <CopyToPagesModal
          sourceLabel={pageLabelOf(pageNum)}
          count={pageMeasurements.length}
          targets={copyOpen}
          onCopy={copyToPages}
          onCancel={() => setCopyOpen(null)}
        />
      )}
      {showNewProject && (
        <NewProjectModal
          files={newProjectFiles}
          trade={MANY_TOOLS ? tradeTool.name : undefined}
          onPickFile={() => pickPdfs('new')}
          onRemoveFile={(i) => setNewProjectFiles((had) => had.filter((_, j) => j !== i))}
          onCancel={() => {
            setShowNewProject(false);
            setNewProjectFiles([]);
          }}
          onCreate={(name, company, notes, due, templateId) => void createProjectDetails(name, company, notes, due, templateId)}
        />
      )}
      {pending && (
        <PagePickerModal
          doc={pending.plan.doc}
          files={pending.plan.files}
          initial={new Set(pending.plan.pages.map((n) => n - 1))}
          title={pending.create ? 'Which pages do you need?' : `Which pages go in “${currentProject?.name ?? ''}”?`}
          notice={
            pending.create?.twin && (
              <p className="picker-notice" role="status">
                You already have a project from this PDF: <strong>{pending.create.twin.name}</strong>. This one starts fresh.{' '}
                <button
                  className="unit-switch"
                  onClick={() => {
                    const { id } = pending.create!.twin!;
                    dropPending();
                    void openProject(id);
                  }}
                >
                  Open that one instead
                </button>
              </p>
            )
          }
          confirmLabel={pending.create ? 'Start with {n} of {total} pages' : 'Add {n} of {total} pages'}
          onConfirm={(pages) => void confirmPending(pages)}
          onCancel={dropPending}
        />
      )}
      {pagesOpen && plan && (
        <PagePickerModal
          doc={plan.doc}
          files={plan.files}
          names={pagePropsMap}
          initial={new Set(selectedPages)}
          title="Pages in this project"
          confirmLabel="Show {n} of {total} pages"
          onConfirm={confirmPages}
          onCancel={() => setPagesOpen(false)}
        />
      )}
      {plansOpen && plan && (
        <PlansModal
          files={plan.files}
          shown={selectedPages}
          countOn={(pages) => pages.reduce((n, p) => n + (measurements[p]?.length ?? 0), 0)}
          onAdd={() => {
            setPlansOpen(false);
            pickPdfs('add');
          }}
          onSwap={(key) => {
            setPlansOpen(false);
            pickPdfs({ swap: key });
          }}
          onChanges={(key) => {
            setPlansOpen(false);
            setChangesOf(key);
          }}
          onRemove={(key) => void takeOutPdf(key)}
          onNewProject={() => {
            setPlansOpen(false);
            newProject();
          }}
          onClose={() => setPlansOpen(false)}
        />
      )}
      {dropped && plan && currentProject && (
        <DroppedModal
          dropped={dropped}
          project={currentProject.name}
          files={plan.files}
          onAdd={() => {
            setDropped(null);
            void addToProject(dropped);
          }}
          onSwap={(key) => {
            setDropped(null);
            void startSwap(key, dropped[0]);
          }}
          onNewProject={() => {
            setDropped(null);
            newProject(dropped);
          }}
          onClose={() => setDropped(null)}
        />
      )}
      {swap && plan && (
        <SwapModal
          oldName={swap.oldName}
          newName={swap.picked.file.name}
          plan={swap.plan}
          labelOf={pageLabelOf}
          measuredOn={(pages) => pages.reduce((n, p) => n + (measurements[p]?.length ?? 0), 0)}
          onSwap={() => void confirmSwap()}
          onClose={() => {
            void swap.picked.pdf.doc.destroy();
            setSwap(null);
          }}
        />
      )}
      {switcherOpen && (
        <ProjectSwitcher
          projects={projects}
          currentId={currentProject?.id ?? null}
          onOpen={(id) => {
            setSwitcherOpen(false);
            void openProject(id);
          }}
          onNew={() => {
            setSwitcherOpen(false);
            newProject();
          }}
          onClose={() => setSwitcherOpen(false)}
        />
      )}
      {deletingProject && (
        <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && setDeletingProject(null)}>
          <div className="modal">
            <div className="modal-title">Delete project?</div>
            <p className="modal-text">
              “{deletingProject.name}” and its measurements go with it. This can’t be undone.
            </p>
            <div className="modal-actions">
              <button className="tool" onClick={() => setDeletingProject(null)}>
                Cancel
              </button>
              <button
                className="tool danger-button"
                onClick={() => {
                  deleteProject(deletingProject.id);
                  setProjects(loadProjects());
                  setDeletingProject(null);
                  showToast('Project deleted.');
                }}
              >
                Delete project
              </button>
            </div>
          </div>
        </div>
      )}
      {sessions.map((s, i) => (
        <Fragment key={ON_TOOLS[i].id}>{s.windows}</Fragment>
      ))}
      {/* Opened from the trades' windows, so they go over them. */}
      {suppliersOpen && <SuppliersWindow {...supplierProps()} onClose={() => setSuppliersOpen(false)} />}
      {plan && paperOpen && currentProject?.id === paperOpen.projectId &&
        (() => {
          const i = ON_TOOLS.findIndex((t) => t.id === paperOpen.toolId);
          const s: ToolSession | undefined = sessions[i];
          const tool = TOOLS.find((t) => t.id === paperOpen.toolId)!;
          const agreed = agreedPrice(currentProject.bid, tool.id);
          const price = agreed ?? s?.jobPrice ?? loadRealCost(tool.id, currentProject.id)?.plan.price ?? 0;
          const page = {
            trade: tool.name,
            toolId: tool.id,
            projectName: currentProject.name,
            client: currentProject.company,
            backLabel: paperOpen.direct ? 'Close' : tool.id === 'paint' ? 'Back to the quote' : tool.id === 'gc' ? 'Back to the bid' : 'Back to my copy',
            onBack: () => {
              setPaperOpen(null);
              if (!paperOpen.direct) s?.openMain();
            },
          };
          if (paperOpen.kind === 'order')
            return <OrderList {...page} items={s?.orderItems() ?? []} note={tool.id === 'paint' ? 'Tape, plastic, caulk and filler aren’t on the list: your price has them as a share of the paint. Add what you need.' : undefined} />;
          if (paperOpen.kind === 'changes') return <ChangeOrders {...page} price={price} taxExempt={!!s?.taxExempt} />;
          return <RealCost {...page} agreed={agreed} plan={s?.costPlan() ?? null} />;
        })()}
      {plan && areasOpen && (
        <AreasModal
          areas={areas}
          onChange={(a) => setAreas(() => a)}
          sheets={measuredPages.map((p) => ({ page: p.pageNum, label: pageLabelOf(p.pageNum) }))}
          trades={ON_TOOLS.filter((t, i) => t.rollsUp ? sessions[i].jobPrice !== null : measuredPages.some((p) => itemsFor(t, p.items).length > 0))}
          trade={tradeTool.id}
          pricesOf={paper.areaPrices}
          inUnit={inUnit}
          onDraw={(id) => {
            for (const s of sessions) s.closeMain();
            setAreasOpen(false);
            changeMode('scaleArea');
            setBoxingUnit(id);
          }}
          onClose={() => setAreasOpen(false)}
        />
      )}
      {basicsFor === tradeTool.id &&
        trade.prices.basics(() => {
          setAsked(tradeTool.id);
          setBasicsFor(null);
        })}
      {cardAction && (
        <CardActionSheet
          project={cardAction}
          onOpen={() => {
            void openProject(cardAction.id);
            setCardAction(null);
          }}
          onGoToQuote={() => {
            void openProjectWithQuote(cardAction.id);
            setCardAction(null);
          }}
          onCopy={() => {
            void copyJob(cardAction);
            setCardAction(null);
          }}
          onBackup={() => {
            void backupProject(cardAction);
            setCardAction(null);
          }}
          onEdit={() => {
            setEditingProject(cardAction);
            setCardAction(null);
          }}
          onDelete={() => {
            setDeletingProject(cardAction);
            setCardAction(null);
          }}
          onClose={() => setCardAction(null)}
        />
      )}
      {editingProject && (
        <NewProjectModal
          files={[]}
          edit={{ name: editingProject.name, company: editingProject.company, notes: editingProject.notes, due: editingProject.bid?.due ?? '' }}
          onPickFile={() => {}}
          onCancel={() => setEditingProject(null)}
          onCreate={saveProjectEdit}
        />
      )}
      {invoiceDraft && currentProject && (
        <InvoiceView
          draft={invoiceDraft}
          stale={invoiceIsStale(invoiceDraft)}
          onRebuild={() => {
            const lines = trade.buildInvoiceLines();
            const d = {
              ...invoiceDraft,
              lines: [...lines, ...changeLines(), ...invoiceDraft.lines.filter((l) => l.own && !l.change)],
              quoteCents: linesCents(lines),
              changesFrom: changesMark(changeLines()),
              subtotalOverride: null,
              totalOverride: null,
              // Tax lines changed by hand stay, unless the job moved.
              ...((invoiceDraft.province ?? jobProvince) !== jobProvince || !!invoiceDraft.taxExempt !== !!trade.taxExempt
                ? invoiceTaxes(jobProvince)
                : {}),
            };
            setInvoiceDraft(d);
            saveInvoiceDraft(currentProject.id, d, tradeTool.id);
          }}
          onChange={(d) => {
            setInvoiceDraft(d);
            saveInvoiceDraft(currentProject.id, d, tradeTool.id);
          }}
          province={jobProvince}
          onProvince={(p) => {
            setJobProvince(p);
            const d = { ...invoiceDraft, ...invoiceTaxes(p) };
            setInvoiceDraft(d);
            saveInvoiceDraft(currentProject.id, d, tradeTool.id);
          }}
          onSavePdf={() => void saveInvoicePdf()}
          onClose={() => setInvoiceDraft(null)}
        />
      )}
      {reportOpen && (
        <ReportModal
          trade={tradeTool.name}
          place={invoiceDraft ? 'the invoice' : plan ? 'a plan open' : homePage === 'tools' ? 'the Tools page' : homePage === 'activity' ? 'the Activity page' : homePage === 'bids' ? 'the Bids page' : homePage === 'suppliers' ? 'the Supplier prices page' : 'Home'}
          onClose={() => setReportOpen(false)}
        />
      )}
    </div>
    </PaperContext.Provider>
  );
}
