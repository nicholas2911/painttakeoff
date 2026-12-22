/**
 * The Exterior price book: trims, membranes, gutters, waste, production
 * rates and markup, kept for all jobs (pt:v1:exterior-pricebook). The
 * siding and roofing products are priced on the job. Money is CAD.
 *
 * Every number is a starting value to change, not a fact. Waste follows
 * common rules of thumb (10% on a simple gable roof, 15% with hips or
 * valleys). Prices and production rates are rough Ontario figures for late
 * 2026.
 */
import type { RoofKind, SidingKind } from './job';

export interface SidingTrim {
  /** $ per piece of `stockFt`. */
  starter: number;
  /** Around doors and windows, and up the gables (J-channel, trim board). */
  around: number;
  outside: number;
  inside: number;
}

export interface ExteriorPriceBook {
  labourRate: number;
  /** Markup on cost: price = cost × (1 + markup). */
  markup: number;
  /** Labour is this much slower on 2 and 3 storeys (1 = the same). */
  storey: { two: number; three: number };

  /** Length of siding trim, corners, soffit channel, roof flashings, ft. */
  stockFt: number;
  trimWaste: number;
  sidingTrim: Record<SidingKind, SidingTrim>;
  wrapRollSF: number;
  wrapRollPrice: number;
  /** Nails, caulking and tape, $ per 100 sq ft of siding. */
  sidingFixPerSq: number;
  /** Lath, scratch coat and mortar behind stone, $ per sq ft. */
  stoneBasePerSF: number;

  soffitPerSF: number;
  soffitWaste: number;
  soffitChannel: number;
  fascia: number;

  gutterPerFt: number;
  gutterWaste: number;
  /** One downspout for this much gutter, at least one a run. */
  gutterFtPerSpout: number;
  hangerEvery: number;
  hanger: number;
  endCap: number;
  corner: number;
  outlet: number;
  spoutPipe: number;
  elbow: number;
  elbowsPerSpout: number;
  /** Downspout length per storey, ft. */
  storeyFt: number;

  roofWaste: { simple: number; cutUp: number };
  membraneWaste: number;
  iceRollSF: number;
  iceRollPrice: number;
  underlayRollSF: number;
  underlayRollPrice: number;
  starterBundleFt: number;
  starterBundlePrice: number;
  capBundleFt: number;
  capBundlePrice: number;
  dripEdge: number;
  metalEdge: number;
  metalRidge: number;
  valleyMetal: number;
  ridgeVentFt: number;
  ridgeVentPrice: number;
  /** Nails or screws, $ per square. */
  roofFixPerSq: Record<RoofKind, number>;
  vent: number;
  boot: number;
  stepFlashPerFt: number;
  /** Dump fees, $ per 100 sq ft. */
  roofDumpPerSq: number;
  sidingDumpPerSq: number;

  /** Labour on steeper roofs, against one up to 6/12. */
  steep: { to9: number; to12: number; over12: number };

  /** Production, per worker-hour. */
  sidingSFHr: Record<SidingKind, number>;
  wrapSFHr: number;
  sidingTrimFtHr: number;
  stripSFHr: number;
  soffitFtHr: number;
  fasciaFtHr: number;
  gutterFtHr: number;
  spoutsPerHr: number;
  roofSFHr: Record<RoofKind, number>;
  membraneSFHr: number;
  roofTrimFtHr: number;
  tearOffSFHr: number;
  roofPartsPerHr: number;
}

export const EXTERIOR_DEFAULTS: ExteriorPriceBook = {
  labourRate: 65,
  markup: 0.25,
  storey: { two: 1.15, three: 1.35 },

  stockFt: 10,
  trimWaste: 0.05,
  sidingTrim: {
    vinyl: { starter: 9, around: 9, outside: 32, inside: 22 },
    board: { starter: 9, around: 24, outside: 48, inside: 24 },
    stone: { starter: 14, around: 14, outside: 160, inside: 0 },
  },
  wrapRollSF: 900,
  wrapRollPrice: 165,
  sidingFixPerSq: 12,
  stoneBasePerSF: 1.75,

  soffitPerSF: 3.25,
  soffitWaste: 0.1,
  soffitChannel: 10,
  fascia: 24,

  gutterPerFt: 3.5,
  gutterWaste: 0.05,
  gutterFtPerSpout: 35,
  hangerEvery: 2,
  hanger: 1.1,
  endCap: 4,
  corner: 14,
  outlet: 6,
  spoutPipe: 26,
  elbow: 6,
  elbowsPerSpout: 3,
  storeyFt: 10,

  roofWaste: { simple: 0.1, cutUp: 0.15 },
  membraneWaste: 0.1,
  iceRollSF: 195,
  iceRollPrice: 110,
  underlayRollSF: 1000,
  underlayRollPrice: 145,
  starterBundleFt: 100,
  starterBundlePrice: 55,
  capBundleFt: 30,
  capBundlePrice: 68,
  dripEdge: 13,
  metalEdge: 32,
  metalRidge: 38,
  valleyMetal: 30,
  ridgeVentFt: 4,
  ridgeVentPrice: 18,
  roofFixPerSq: { shingle: 5, metal: 22 },
  vent: 45,
  boot: 28,
  stepFlashPerFt: 2.5,
  roofDumpPerSq: 25,
  sidingDumpPerSq: 12,

  steep: { to9: 1.25, to12: 1.6, over12: 2 },

  sidingSFHr: { vinyl: 45, board: 25, stone: 7 },
  wrapSFHr: 250,
  sidingTrimFtHr: 30,
  stripSFHr: 90,
  soffitFtHr: 15,
  fasciaFtHr: 20,
  gutterFtHr: 20,
  spoutsPerHr: 2,
  roofSFHr: { shingle: 65, metal: 35 },
  membraneSFHr: 300,
  roofTrimFtHr: 40,
  tearOffSFHr: 90,
  roofPartsPerHr: 2,
};

const KEY = 'pt:v1:exterior-pricebook';

/** Saved rates over the starting ones, however deep, so a rate added in a
 *  later version gets its starting value. */
function over<T>(base: T, saved: unknown): T {
  if (typeof base === 'number') return (typeof saved === 'number' && Number.isFinite(saved) ? saved : base) as T;
  const s = (saved && typeof saved === 'object' ? saved : {}) as Record<string, unknown>;
  return Object.fromEntries(Object.entries(base as object).map(([k, v]) => [k, over(v, s[k])])) as T;
}

export function loadExteriorPriceBook(): ExteriorPriceBook {
  try {
    return over(EXTERIOR_DEFAULTS, JSON.parse(localStorage.getItem(KEY) ?? 'null'));
  } catch {
    return structuredClone(EXTERIOR_DEFAULTS);
  }
}

export function saveExteriorPriceBook(book: ExteriorPriceBook): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(book));
  } catch {
    /* non-fatal */
  }
}
