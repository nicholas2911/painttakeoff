import { timesOf, timesText } from '../../areas';
import { showPercent } from '../../measure/units';
import { fmtMoney } from '../../money';
import { openingFacesM2, wallSides, type Measurement, type OpeningMeasurement } from '../../measure/measureStore';
import { addExterior, exteriorKindOf, exteriorQtyOf, NO_EXTERIOR, pageExterior, timesExterior, type ExteriorQty } from './exterior';
import type { PriceBook } from './priceBook';
import { describePaintCode, paintCodeOf, type PaintCode } from './paintCodes';

const OVERRIDES_PREFIX = 'pt:v1:quoteoverrides:';
const ADDONS_PREFIX = 'pt:v1:addons:';

/** Per-project override of select Price Book fields — "just this quote",
 *  never written back to the saved (global) Price Book. */
export function loadQuoteOverrides(projectId: string): Partial<PriceBook> {
  try {
    const raw = localStorage.getItem(`${OVERRIDES_PREFIX}${projectId}`);
    const saved = JSON.parse(raw ?? 'null') as Partial<PriceBook> | null;
    if (saved && typeof saved === 'object' && !Array.isArray(saved)) return saved;
  } catch {
    /* fall through to no overrides */
  }
  return {};
}

export function saveQuoteOverrides(projectId: string, overrides: Partial<PriceBook>): void {
  try {
    localStorage.setItem(`${OVERRIDES_PREFIX}${projectId}`, JSON.stringify(overrides));
  } catch {
    /* non-fatal */
  }
}

/**
 * Quote engine — implements ESTIMATING-SPEC.md's Core quantity model.
 * Quantities are stored in meters/m² internally; the rate tables are
 * imperial (SF/LF/gal), so conversion happens here at the boundary.
 */

const SQFT_PER_M2 = 10.7639;
const FT_PER_M = 3.28084;

export interface PageTotals {
  wallsGrossM2: number;
  openingsM2: number;
  netWallM2: number;
  trimM: number;
  ceilingM2: number;
  floorM2: number;
  /** Gross wall area of Quick Area rooms only (the walls that come with a
   *  measured floor). */
  roomWallsGrossM2: number;
  /** Doors and windows marked on the plan (priced as each-items when the
   *  Price Book's doorsFrames is on). Sliders are usually prefinished. */
  doorCount: number;
  windowCount: number;
  /** Outside work: siding, fascia, soffit, decks. */
  exterior: ExteriorQty;
}

export const NO_TOTALS: PageTotals = {
  wallsGrossM2: 0,
  openingsM2: 0,
  netWallM2: 0,
  trimM: 0,
  ceilingM2: 0,
  floorM2: 0,
  roomWallsGrossM2: 0,
  doorCount: 0,
  windowCount: 0,
  exterior: NO_EXTERIOR,
};

/** Two pages' totals together. */
export function addTotals(a: PageTotals, b: PageTotals): PageTotals {
  return {
    wallsGrossM2: a.wallsGrossM2 + b.wallsGrossM2,
    openingsM2: a.openingsM2 + b.openingsM2,
    netWallM2: a.netWallM2 + b.netWallM2,
    trimM: a.trimM + b.trimM,
    ceilingM2: a.ceilingM2 + b.ceilingM2,
    floorM2: a.floorM2 + b.floorM2,
    roomWallsGrossM2: a.roomWallsGrossM2 + b.roomWallsGrossM2,
    doorCount: a.doorCount + b.doorCount,
    windowCount: a.windowCount + b.windowCount,
    exterior: addExterior(a.exterior ?? NO_EXTERIOR, b.exterior ?? NO_EXTERIOR),
  };
}

/** Aggregate one page's measurements into quote quantities. */
export function pageTotals(
  items: Measurement[],
  defaultHeightM: number,
  deduct: boolean,
): PageTotals {
  let wallsGrossM2 = 0;
  let trimM = 0;
  let ceilingM2 = 0;
  let floorM2 = 0;
  let roomWallsGrossM2 = 0;
  for (const m of items) {
    if (m.kind === 'length' && (m.purpose ?? 'wall') === 'wall') {
      wallsGrossM2 += m.totalMeters * (m.wallHeightM ?? defaultHeightM) * wallSides(m);
    } else if (m.kind === 'length' && m.purpose === 'trim') {
      trimM += m.totalMeters;
    } else if (m.kind === 'ceiling' && m.purpose !== 'deck') {
      ceilingM2 += m.areaM2;
    } else if (m.kind === 'area') {
      wallsGrossM2 += m.perimeterM * m.wallHeightM;
      roomWallsGrossM2 += m.perimeterM * m.wallHeightM;
      floorM2 += m.floorAreaM2;
    }
  }
  // Doors and windows assigned to a siding run come off the siding.
  const { sidingOpeningsM2, ...exterior } = pageExterior(items, defaultHeightM, deduct);
  const openingsM2 =
    items.filter((m): m is OpeningMeasurement => m.kind === 'opening').reduce((s, m) => s + openingFacesM2(m, items), 0) -
    sidingOpeningsM2;
  return {
    exterior,
    wallsGrossM2,
    openingsM2,
    netWallM2: deduct ? Math.max(0, wallsGrossM2 - openingsM2) : wallsGrossM2,
    trimM,
    ceilingM2,
    floorM2,
    roomWallsGrossM2,
    ...countOpenings(items),
  };
}

function countOpenings(items: Measurement[]): { doorCount: number; windowCount: number } {
  let doorCount = 0;
  let windowCount = 0;
  for (const m of items) {
    if (m.kind === 'opening') {
      if (m.openType === 'door') doorCount++;
      else if (m.openType === 'window') windowCount++;
    } else if (m.kind === 'count') {
      // Symbol counts priced as doors / windows (never tied to a room).
      if (m.countAs === 'door') doorCount += m.points.length;
      else if (m.countAs === 'window') windowCount += m.points.length;
    }
  }
  return { doorCount, windowCount };
}

/** Doors, frames and window casings as each-items (bundled labour +
 *  material, like trim). Zero unless the Price Book's doorsFrames is on. */
export interface EachItems {
  doors: number;
  windows: number;
  cost: number;
  price: number;
}

function eachItems(doors: number, windows: number, pb: PriceBook): EachItems {
  const cost = pb.doorsFrames ? doors * (pb.doorRate + pb.frameRate) + windows * pb.windowRate : 0;
  return { doors, windows, cost, price: cost * (1 + pb.margin) };
}

export interface QuoteCategory {
  /** Net area being painted (SF), or LF for trim. */
  qty: number;
  gallons: number;
  hours: number;
  labourCost: number;
  materialCost: number;
  cost: number;
  price: number;
}

export interface Quote {
  walls: QuoteCategory;
  ceilings: QuoteCategory;
  trim: QuoteCategory;
  /** Doors + frames and window casings, priced each. */
  items: EachItems;
  /** Outside work at the Price Book's all-in rates. */
  exterior: ExteriorPriced;
  totalGallons: number;
  totalHours: number;
  totalLabourCost: number;
  totalMaterialCost: number;
  heavyPrepCost: number;
  /** Sundries (share of the paint cost) and overhead (share of the cost),
   *  both before the markup. */
  sundriesCost: number;
  overheadCost: number;
  totalCost: number;
  totalPrice: number;
  netWallSF: number;
  floorSFMeasured: number;
  cross: {
    pricePerWallSF: number | null;
    /** Price per SF of wall, per coat — null in Simple $/SF wall mode,
     *  where there's no discrete per-coat cost to isolate. */
    pricePerWallSFPerCoat: number | null;
    pricePerFloorSF: number | null;
    floorAssumption: string;
    labourShare: number | null;
    gallons: number;
  };
  warnings: string[];
}

/** Outside quantities priced at the Price Book's all-in rates. */
export interface ExteriorPriced extends ExteriorQty {
  sidingCost: number;
  fasciaCost: number;
  soffitCost: number;
  deckCost: number;
  cost: number;
  price: number;
}

/** The measured outside lines, for the quote, invoice and spreadsheet. */
export function exteriorLines(
  e: ExteriorPriced | undefined,
  pb: PriceBook,
): { label: string; qty: number; unit: 'SF' | 'LF'; rate: number; cost: number; price: number }[] {
  if (!e) return [];
  const m = 1 + pb.margin;
  return [
    { label: 'Siding', qty: e.sidingM2 * SQFT_PER_M2, unit: 'SF' as const, rate: pb.sidingRate, cost: e.sidingCost },
    { label: 'Fascia', qty: e.fasciaM * FT_PER_M, unit: 'LF' as const, rate: pb.fasciaRate, cost: e.fasciaCost },
    { label: 'Soffit', qty: e.soffitM * FT_PER_M, unit: 'LF' as const, rate: pb.soffitRate, cost: e.soffitCost },
    { label: 'Deck', qty: e.deckM2 * SQFT_PER_M2, unit: 'SF' as const, rate: pb.deckRate, cost: e.deckCost },
  ]
    .filter((l) => l.qty > 0)
    .map((l) => ({ ...l, price: l.cost * m }));
}

export function priceExterior(q: ExteriorQty, pb: PriceBook): ExteriorPriced {
  const sidingCost = q.sidingM2 * SQFT_PER_M2 * (pb.sidingRate ?? 0);
  const fasciaCost = q.fasciaM * FT_PER_M * (pb.fasciaRate ?? 0);
  const soffitCost = q.soffitM * FT_PER_M * (pb.soffitRate ?? 0);
  const deckCost = q.deckM2 * SQFT_PER_M2 * (pb.deckRate ?? 0);
  const cost = sidingCost + fasciaCost + soffitCost + deckCost;
  return { ...q, sidingCost, fasciaCost, soffitCost, deckCost, cost, price: cost * (1 + pb.margin) };
}

/** Walls only: detailed labour+material buildup, or a flat all-in $/SF. */
function wallMathLinear(netSF: number, pb: PriceBook): QuoteCategory {
  if (netSF === 0) {
    return { qty: 0, gallons: 0, hours: 0, labourCost: 0, materialCost: 0, cost: 0, price: 0 };
  }
  if (pb.wallPricingMode === 'simple') {
    const price = netSF * pb.simpleWallRate;
    return { qty: netSF, gallons: 0, hours: 0, labourCost: 0, materialCost: 0, cost: price, price };
  }
  return paintMathLinear(netSF, pb.production[pb.wallMethod], pb, pb.wallMethod === 'spray');
}

function paintMath(
  netSF: number,
  productionPerHr: number,
  pb: PriceBook,
  sprayed: boolean,
): QuoteCategory {
  if (netSF <= 0) {
    return { qty: 0, gallons: 0, hours: 0, labourCost: 0, materialCost: 0, cost: 0, price: 0 };
  }
  return paintMathLinear(netSF, productionPerHr, pb, sprayed);
}

/** Same math as paintMath but linear through zero — used by grouped
 *  breakdowns where a group can hold a negative deduction bucket and the
 *  group prices must still sum exactly to the grand total. */
function paintMathLinear(
  netSF: number,
  productionPerHr: number,
  pb: PriceBook,
  sprayed: boolean,
): QuoteCategory {
  if (netSF === 0) {
    return { qty: 0, gallons: 0, hours: 0, labourCost: 0, materialCost: 0, cost: 0, price: 0 };
  }
  const coats = Math.max(1, Math.round(pb.coats));
  const materialSF = netSF * coats;
  const waste = sprayed ? pb.wasteSprayed : pb.wasteRolled;
  // A 0 coverage or production rate (typed into the Price Book) would divide
  // by zero and print $∞ — treat it as "not priced" instead.
  const coverage = pb.coverage[pb.coverageChoice];
  const gallons = coverage > 0 ? (materialSF / coverage) * (1 + waste) : 0;
  // Application hours: first coat full rate, later coats at the time factor.
  const appHours = productionPerHr > 0 ? (netSF / productionPerHr) * (1 + (coats - 1) * pb.secondCoatFactor) : 0;
  let hours = appHours * (1 + pb.prepShare);
  if (pb.highCeiling) hours *= 1 + pb.highCeilingAdder;
  const labourCost = hours * pb.labourRate;
  const materialCost = gallons * pb.paintPrice[pb.paintGrade];
  const cost = labourCost + materialCost;
  return {
    qty: netSF,
    gallons,
    hours,
    labourCost,
    materialCost,
    cost,
    price: cost * (1 + pb.margin),
  };
}

/** Sundries on the paint cost, then overhead on everything but walls at a
 *  Simple rate (that one is all-in) — both linear, so grouped breakdowns
 *  still add up to the grand total. */
function extrasOn(paintCost: number, cost: number, pb: PriceBook): { sundriesCost: number; overheadCost: number } {
  const sundriesCost = paintCost * Math.max(0, pb.sundriesPct ?? 0);
  const overheadCost = (cost + sundriesCost) * Math.max(0, pb.overheadPct ?? 0);
  return { sundriesCost, overheadCost };
}

export function computeQuote(
  totals: PageTotals,
  pb: PriceBook,
): Quote {
  const netWallSF = totals.netWallM2 * SQFT_PER_M2;
  const ceilingSF = totals.ceilingM2 * SQFT_PER_M2;
  const trimLF = totals.trimM * FT_PER_M;
  const floorSFMeasured = totals.floorM2 * SQFT_PER_M2;

  const walls = wallMathLinear(netWallSF, pb);
  const ceilings = paintMath(ceilingSF, pb.production.rollOnly, pb, false);
  const trimCost = trimLF * pb.trimRate;
  const trim: QuoteCategory = {
    qty: trimLF,
    gallons: 0,
    hours: 0,
    labourCost: trimCost, // trim rate is bundled labour+material
    materialCost: 0,
    cost: trimCost,
    price: trimCost * (1 + pb.margin),
  };

  const heavyPrepCost = pb.heavyPrep ? netWallSF * pb.heavyPrepAdder : 0;
  const items = eachItems(totals.doorCount ?? 0, totals.windowCount ?? 0, pb);
  const exterior = priceExterior(totals.exterior ?? NO_EXTERIOR, pb);
  const base = walls.cost + ceilings.cost + trim.cost + items.cost + heavyPrepCost + exterior.cost;
  const allIn = pb.wallPricingMode === 'simple' ? walls.cost : 0;
  const { sundriesCost, overheadCost } = extrasOn(walls.materialCost + ceilings.materialCost, base - allIn, pb);
  const totalCost = base + sundriesCost + overheadCost;
  const totalPrice =
    walls.price +
    ceilings.price +
    trim.price +
    items.price +
    exterior.price +
    (heavyPrepCost + sundriesCost + overheadCost) * (1 + pb.margin);
  // The sanity checks below are about the inside of the building.
  const interiorPrice = totalPrice - exterior.price * (1 + (pb.overheadPct ?? 0));
  // Each-items are bundled labour + material, counted as labour like trim.
  const totalLabourCost = walls.labourCost + ceilings.labourCost + trim.labourCost + items.cost;
  const totalMaterialCost = walls.materialCost + ceilings.materialCost;

  const pricePerWallSF = netWallSF > 0 ? interiorPrice / netWallSF : null;
  const coats = Math.max(1, Math.round(pb.coats));
  // Wall-only price per coat — a standard painter sanity check, distinct
  // from pricePerWallSF above (which blends in ceilings/trim/heavy prep).
  // Not meaningful in Simple $/SF mode: that rate has no discrete coat cost.
  const pricePerWallSFPerCoat =
    pb.wallPricingMode === 'detailed' && netWallSF > 0 ? walls.price / (netWallSF * coats) : null;
  // Floor area: measured rooms if they cover (nearly) all the walls, else
  // the wall÷3 assumption (spec). With only SOME rooms drawn as areas, the
  // whole price over a partial floor inflated $/floor SF and raised a false
  // warning.
  const roomsCoverWalls = totals.wallsGrossM2 > 0 && totals.roomWallsGrossM2 >= 0.9 * totals.wallsGrossM2;
  const useMeasuredFloor = floorSFMeasured > 0 && roomsCoverWalls;
  const floorSF = useMeasuredFloor ? floorSFMeasured : netWallSF / 3;
  const pricePerFloorSF = floorSF > 0 ? interiorPrice / floorSF : null;
  const labourShare = interiorPrice > 0 ? totalLabourCost / interiorPrice : null;

  const warnings: string[] = [];
  if (pricePerFloorSF !== null && (pricePerFloorSF < 2 || pricePerFloorSF > 11)) {
    warnings.push(
      `This works out to $${pricePerFloorSF.toFixed(2)} per sq ft of floor area — the usual Ontario band is $2 (a light repaint) to $11 (a whole new house). Check the scale and ceiling heights on this one.`,
    );
  }
  // Labour share isn't a meaningful signal when walls are priced as a flat
  // $/SF rate with no labour/material split to check.
  if (pb.wallPricingMode === 'detailed' && labourShare !== null && (labourShare < 0.5 || labourShare > 0.9)) {
    warnings.push(
      `Labour is ${(labourShare * 100).toFixed(0)}% of the price — normally 70–80%. Check the paint grade and labour rate in the Price Book.`,
    );
  }

  return {
    walls,
    ceilings,
    trim,
    items,
    exterior,
    totalGallons: walls.gallons + ceilings.gallons,
    totalHours: walls.hours + ceilings.hours,
    totalLabourCost,
    totalMaterialCost,
    heavyPrepCost,
    sundriesCost,
    overheadCost,
    totalCost,
    totalPrice,
    netWallSF,
    floorSFMeasured,
    cross: {
      pricePerWallSF,
      pricePerWallSFPerCoat,
      pricePerFloorSF,
      floorAssumption: useMeasuredFloor
        ? 'from your measured room floor areas'
        : floorSFMeasured > 0
          ? 'estimated as wall area ÷ 3 (only some rooms measured)'
          : 'estimated as wall area ÷ 3 (no rooms measured)',
      labourShare,
      gallons: walls.gallons + ceilings.gallons,
    },
    warnings,
  };
}

// Money formatting is core; re-exported so Paint's views keep one import.
export { fmtMoney };

// ---------- grouped breakdowns (per room / per page) ----------

export type QuoteGrouping = 'project' | 'room' | 'page' | 'code';

export interface QuotePageInput {
  pageNum: number;
  /** Only this unit's part of the page (see areas.ts). */
  part?: string;
  items: Measurement[];
  defaultHeightM: number;
  deduct: boolean;
}

const pageId = (pg: QuotePageInput) => `page-${pg.pageNum}${pg.part ? `-${pg.part}` : ''}`;

export interface QuoteGroup {
  id: string;
  /** Measurement label ("North wall"), "Page 5", or "Whole project". */
  title: string;
  /** Extra context, e.g. which page a room sits on. */
  detail?: string;
  walls: QuoteCategory;
  ceilings: QuoteCategory;
  trim: QuoteCategory;
  items: EachItems;
  exterior: ExteriorPriced;
  heavyPrepCost: number;
  sundriesCost: number;
  overheadCost: number;
  totalCost: number;
  totalPrice: number;
}

/** Price a bundle of quantities. Linear in every input, so any exact
 *  partition of the project's quantities prices to exactly the grand total. */
function priceQuantities(
  netWallM2: number,
  ceilingM2: number,
  trimM: number,
  pb: PriceBook,
  doors = 0,
  windows = 0,
  ext: ExteriorQty = NO_EXTERIOR,
): Omit<QuoteGroup, 'id' | 'title' | 'detail'> {
  const netWallSF = netWallM2 * SQFT_PER_M2;
  const walls = wallMathLinear(netWallSF, pb);
  const ceilings = paintMathLinear(ceilingM2 * SQFT_PER_M2, pb.production.rollOnly, pb, false);
  const trimCost = trimM * FT_PER_M * pb.trimRate;
  const trim: QuoteCategory = {
    qty: trimM * FT_PER_M,
    gallons: 0,
    hours: 0,
    labourCost: trimCost,
    materialCost: 0,
    cost: trimCost,
    price: trimCost * (1 + pb.margin),
  };
  const heavyPrepCost = pb.heavyPrep ? netWallSF * pb.heavyPrepAdder : 0;
  const items = eachItems(doors, windows, pb);
  const exterior = priceExterior(ext, pb);
  const base = walls.cost + ceilings.cost + trim.cost + items.cost + heavyPrepCost + exterior.cost;
  const allIn = pb.wallPricingMode === 'simple' ? walls.cost : 0;
  const { sundriesCost, overheadCost } = extrasOn(walls.materialCost + ceilings.materialCost, base - allIn, pb);
  return {
    walls,
    ceilings,
    trim,
    items,
    exterior,
    heavyPrepCost,
    sundriesCost,
    overheadCost,
    totalCost: base + sundriesCost + overheadCost,
    totalPrice:
      walls.price +
      ceilings.price +
      trim.price +
      items.price +
      exterior.price +
      (heavyPrepCost + sundriesCost + overheadCost) * (1 + pb.margin),
  };
}

const EPS = 1e-9;

/**
 * Break the quote into groups: one per page (sheet), or one per named
 * measurement/room. Openings stay where they were assigned — room-assigned
 * openings deduct inside that room's group; page-level openings land in the
 * page's group (per-page mode) or in a "not tied to a room" leftover group
 * (per-room mode), so group subtotals always sum exactly to the grand total.
 */
export function computeGroups(
  pages: QuotePageInput[],
  pb: PriceBook,
  grouping: QuoteGrouping,
  labelOfPage?: (pageNum: number) => string,
  paintCodes: PaintCode[] = [],
): QuoteGroup[] {
  const pageName = (n: number) => labelOfPage?.(n) ?? `Page ${n}`;
  if (grouping === 'code') return groupByCode(computeGroups(pages, pb, 'room', labelOfPage), pages, pb, paintCodes);
  if (grouping === 'project') {
    const t = pages.reduce((acc, pg) => addTotals(acc, pageTotals(pg.items, pg.defaultHeightM, pg.deduct)), NO_TOTALS);
    return [
      {
        id: 'all',
        title: 'Whole project',
        ...priceQuantities(t.netWallM2, t.ceilingM2, t.trimM, pb, t.doorCount, t.windowCount, t.exterior),
      },
    ];
  }

  // A page or unit that repeats is one group, that many times.
  const groups: QuoteGroup[] = [];
  for (const [pg, n] of timesOf(pages)) {
    const name = pageName(pg.pageNum) + (pg.part ? ` · ${pg.part}` : '');
    if (grouping === 'page') {
      const t = pageTotals(pg.items, pg.defaultHeightM, pg.deduct);
      groups.push({
        id: pageId(pg),
        title: name + timesText(n),
        ...priceQuantities(t.netWallM2 * n, t.ceilingM2 * n, t.trimM * n, pb, t.doorCount * n, t.windowCount * n, timesExterior(t.exterior, n)),
      });
      continue;
    }

    // per-room: one group per wall / room / ceiling / trim measurement.
    let accountedNetWallM2 = 0;
    let accountedDoors = 0;
    let accountedWindows = 0;
    for (const m of pg.items) {
      if (m.kind === 'opening' || m.kind === 'count') continue;
      let netWallM2 = 0;
      let ceilingM2 = 0;
      let trimM = 0;
      const ext = exteriorKindOf(m) ? exteriorQtyOf(m, pg.items, pg.defaultHeightM, pg.deduct) : NO_EXTERIOR;
      if (exteriorKindOf(m)) {
        /* outside work: ext above */
      } else if (m.kind === 'length' && (m.purpose ?? 'wall') === 'wall') {
        const gross = m.totalMeters * (m.wallHeightM ?? pg.defaultHeightM) * wallSides(m);
        const openings = pg.deduct
          ? pg.items
              .filter((o): o is OpeningMeasurement => o.kind === 'opening' && o.assignedTo === m.id)
              .reduce((s, o) => s + openingFacesM2(o, pg.items), 0)
          : 0;
        // Clamp per room, same as the page-level total: a room whose own
        // assigned openings outweigh its own gross area reads 0, not a
        // confusing negative SF/price. The leftover bucket below absorbs
        // the difference, so the page still sums to the exact same total.
        netWallM2 = Math.max(0, gross - openings);
      } else if (m.kind === 'area') {
        const gross = m.perimeterM * m.wallHeightM;
        const openings = pg.deduct
          ? pg.items
              .filter((o): o is OpeningMeasurement => o.kind === 'opening' && o.assignedTo === m.id)
              .reduce((s, o) => s + o.sfM2, 0)
          : 0;
        netWallM2 = Math.max(0, gross - openings);
      } else if (m.kind === 'ceiling') {
        ceilingM2 = m.areaM2;
      } else if (m.kind === 'length' && m.purpose === 'trim') {
        trimM = m.totalMeters;
      }
      accountedNetWallM2 += netWallM2;
      const own = countOpenings(
        pg.items.filter((o) => o.kind === 'opening' && o.assignedTo === m.id),
      );
      accountedDoors += own.doorCount;
      accountedWindows += own.windowCount;
      groups.push({
        id: m.id,
        title: m.label + timesText(n),
        detail: name,
        ...priceQuantities(netWallM2 * n, ceilingM2 * n, trimM * n, pb, own.doorCount * n, own.windowCount * n, timesExterior(ext, n)),
      });
    }
    // Whatever the named rows don't cover — page-level (unassigned) openings,
    // and the page-level clamp — goes in a leftover group so the sum holds.
    const pt = pageTotals(pg.items, pg.defaultHeightM, pg.deduct);
    const leftover = pt.netWallM2 - accountedNetWallM2;
    // Openings not assigned to a room (or assigned to one that's gone).
    const restDoors = pt.doorCount - accountedDoors;
    const restWindows = pt.windowCount - accountedWindows;
    const restItems = pb.doorsFrames && restDoors + restWindows > 0;
    if (Math.abs(leftover) > EPS || restItems) {
      groups.push({
        id: `${pageId(pg)}-rest`,
        title: 'Not tied to a room',
        detail: `${name} — unassigned ${restItems ? 'doors, windows and deductions' : 'deductions'}`,
        ...priceQuantities(leftover * n, 0, 0, pb, restDoors * n, restWindows * n),
      });
    }
  }
  return groups;
}

/**
 * Per paint code: the per-room partition, summed by each row's code. Rows
 * without a code land in "No paint code". Quantities are re-priced per bucket — pricing is linear, so the
 * buckets still sum exactly to the grand total.
 */
function groupByCode(rooms: QuoteGroup[], pages: QuotePageInput[], pb: PriceBook, codes: PaintCode[]): QuoteGroup[] {
  const codeOf = new Map<string, string>();
  for (const pg of pages)
    for (const m of pg.items) {
      const code = paintCodeOf(m);
      if (code) codeOf.set(m.id, code);
    }
  const known = new Map(codes.map((c) => [c.id, c]));
  const buckets = new Map<
    string,
    { netWallM2: number; ceilingM2: number; trimM: number; doors: number; windows: number; rows: number; ext: ExteriorQty }
  >();
  // Doors and windows not placed on a wall come off all of the page's walls,
  // each by its share, so every code's area (and paint) is the net one.
  const restOf = new Map(rooms.filter((g) => g.id.endsWith('-rest')).map((g) => [g.id, g.walls.qty]));
  const wallQty = new Map(rooms.map((g) => [g.id, g.walls.qty]));
  for (const pg of new Set(pages)) {
    const rest = restOf.get(`${pageId(pg)}-rest`) ?? 0;
    const own = rooms.filter((g) => g.walls.qty > 0 && pg.items.some((m) => m.id === g.id));
    const sum = own.reduce((s, g) => s + g.walls.qty, 0);
    if (rest === 0 || sum <= 0) continue;
    for (const g of own) wallQty.set(g.id, g.walls.qty * (1 + rest / sum));
    wallQty.set(`${pageId(pg)}-rest`, 0);
  }
  for (const g of rooms) {
    const id = codeOf.get(g.id);
    const key = id && known.has(id) ? id : '';
    const b = buckets.get(key) ?? { netWallM2: 0, ceilingM2: 0, trimM: 0, doors: 0, windows: 0, rows: 0, ext: NO_EXTERIOR };
    b.ext = addExterior(b.ext, g.exterior);
    b.doors += g.items.doors;
    b.windows += g.items.windows;
    b.netWallM2 += wallQty.get(g.id)! / SQFT_PER_M2;
    b.ceilingM2 += g.ceilings.qty / SQFT_PER_M2;
    b.trimM += g.trim.qty / FT_PER_M;
    if (!g.id.endsWith('-rest')) b.rows++;
    buckets.set(key, b);
  }
  const order = [...codes.map((c) => c.id), ''];
  return order
    .filter((k) => buckets.has(k))
    .map((k) => {
      const b = buckets.get(k)!;
      const c = known.get(k);
      return {
        id: k ? `code-${k}` : 'code-none',
        title: c ? describePaintCode(c) : 'No paint code',
        detail: `${b.rows} measurement${b.rows === 1 ? '' : 's'}`,
        ...priceQuantities(b.netWallM2, b.ceilingM2, b.trimM, pb, b.doors, b.windows, b.ext),
      };
    });
}

// ---------- manual add-ons ----------
// Price-book-rate line items the user drops onto a quote directly (not
// derived from any plan measurement) — e.g. extra trim a GC asked for,
// a heavy-prep allowance, or a flat dollar adjustment. Per-project, not
// part of the plan's measured quantities, so they're priced here and
// folded into totals at the display/export layer rather than inside
// computeQuote/computeGroups.

export type AddOnSource =
  | 'paintContractor'
  | 'paintMid'
  | 'paintPremium'
  | 'trim'
  | 'heavyPrep'
  | 'labourHours'
  | 'flat';

export const ADD_ON_SOURCES: [AddOnSource, string, string][] = [
  ['paintContractor', 'Paint — contractor grade', 'gal'],
  ['paintMid', 'Paint — mid grade', 'gal'],
  ['paintPremium', 'Paint — premium', 'gal'],
  ['trim', 'Trim', 'LF'],
  ['heavyPrep', 'Heavy prep', 'SF'],
  ['labourHours', 'Labour', 'hr'],
  ['flat', 'Flat dollar amount', '$'],
];

export interface ManualAddOn {
  id: string;
  label: string;
  source: AddOnSource;
  /** Meaning depends on source: gallons / LF / SF / hours, or dollars for 'flat'. */
  qty: number;
}

export interface AddOnPriced extends ManualAddOn {
  cost: number;
  price: number;
}

export function loadAddOns(projectId: string): ManualAddOn[] {
  try {
    const raw = localStorage.getItem(`${ADDONS_PREFIX}${projectId}`);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return (parsed as (ManualAddOn | null)[]).filter((a): a is ManualAddOn => !!a && typeof a === 'object');
    }
  } catch {
    /* fall through to none */
  }
  return [];
}

export function saveAddOns(projectId: string, items: ManualAddOn[]): void {
  try {
    localStorage.setItem(`${ADDONS_PREFIX}${projectId}`, JSON.stringify(items));
  } catch {
    /* non-fatal */
  }
}

export function priceAddOn(a: ManualAddOn, pb: PriceBook): AddOnPriced {
  let cost = 0;
  switch (a.source) {
    case 'paintContractor':
      cost = a.qty * pb.paintPrice.contractor;
      break;
    case 'paintMid':
      cost = a.qty * pb.paintPrice.mid;
      break;
    case 'paintPremium':
      cost = a.qty * pb.paintPrice.premium;
      break;
    case 'trim':
      cost = a.qty * pb.trimRate;
      break;
    case 'heavyPrep':
      cost = a.qty * pb.heavyPrepAdder;
      break;
    case 'labourHours':
      cost = a.qty * pb.labourRate;
      break;
    case 'flat':
      cost = a.qty;
      break;
  }
  // A flat dollar line is the user dialing in the exact price impact —
  // don't mark it up again.
  const price = a.source === 'flat' ? cost : cost * (1 + pb.margin);
  return { ...a, cost, price };
}

export function priceAddOns(
  addOns: ManualAddOn[],
  pb: PriceBook,
): { items: AddOnPriced[]; cost: number; price: number } {
  const items = addOns.map((a) => priceAddOn(a, pb));
  return {
    items,
    cost: items.reduce((s, i) => s + i.cost, 0),
    price: items.reduce((s, i) => s + i.price, 0),
  };
}

const unitOf = (source: AddOnSource): string => ADD_ON_SOURCES.find(([s]) => s === source)?.[2] ?? '';

export function explainAddOns(items: AddOnPriced[]): string[] {
  return items.map((a) =>
    a.source === 'flat'
      ? `${a.label}: ${fmtMoney(a.qty)} flat add-on.`
      : `${a.label}: ${a.qty} ${unitOf(a.source)} × price book rate = ${fmtMoney(a.cost)} cost × markup = ${fmtMoney(a.price)}.`,
  );
}

// ---------- pricing narrative ----------
// Plain-English derivation of the price from the price book's own numbers —
// "show your work" for the quote, so a painter (or their client) can see
// exactly which rate produced which dollar.

const WALL_METHOD_LABEL: Record<PriceBook['wallMethod'], string> = {
  cutRoll: 'cut & roll',
  rollOnly: 'roll only',
  spray: 'spray',
  textured: 'textured',
};

export function explainQuote(q: Quote, pb: PriceBook): string[] {
  const lines: string[] = [];
  const coats = Math.max(1, Math.round(pb.coats));

  if (q.walls.qty > 0) {
    if (pb.wallPricingMode === 'simple') {
      lines.push(
        `Walls: ${Math.round(q.walls.qty).toLocaleString('en-CA')} SF net × $${pb.simpleWallRate.toFixed(2)}/SF (your all-in wall rate) = ${fmtMoney(q.walls.price)}.`,
      );
    } else {
      const waste = pb.wallMethod === 'spray' ? pb.wasteSprayed : pb.wasteRolled;
      lines.push(
        `Walls: ${Math.round(q.walls.qty).toLocaleString('en-CA')} SF net × ${coats} coat${coats > 1 ? 's' : ''} ÷ ${pb.coverage[pb.coverageChoice]} SF/gal (${pb.coverageChoice}) × ${(1 + waste).toFixed(2)} waste factor = ${q.walls.gallons.toFixed(1)} gal of ${pb.paintGrade} paint @ $${pb.paintPrice[pb.paintGrade]}/gal = ${fmtMoney(q.walls.materialCost)} in materials.`,
      );
      lines.push(
        `At ${pb.production[pb.wallMethod]} SF/hr (${WALL_METHOD_LABEL[pb.wallMethod]})${pb.highCeiling ? `, +${showPercent(pb.highCeilingAdder)} for the high-ceiling adder,` : ''} and a ${(pb.prepShare * 100).toFixed(0)}% prep share, that's ${q.walls.hours.toFixed(1)} labour hours @ $${pb.labourRate}/hr = ${fmtMoney(q.walls.labourCost)}.`,
      );
      lines.push(
        `Walls cost ${fmtMoney(q.walls.cost)} × ${(1 + pb.margin).toFixed(2)} markup = ${fmtMoney(q.walls.price)}.`,
      );
    }
  }

  if (q.ceilings.qty > 0) {
    lines.push(
      `Ceilings: ${Math.round(q.ceilings.qty).toLocaleString('en-CA')} SF × ${coats} coats ÷ ${pb.coverage[pb.coverageChoice]} SF/gal × ${(1 + pb.wasteRolled).toFixed(2)} waste factor = ${q.ceilings.gallons.toFixed(1)} gal; ${q.ceilings.hours.toFixed(1)} hr @ $${pb.labourRate}/hr. Cost ${fmtMoney(q.ceilings.cost)} × ${(1 + pb.margin).toFixed(2)} markup = ${fmtMoney(q.ceilings.price)}.`,
    );
  }

  if (q.trim.qty > 0) {
    lines.push(
      `Trim: ${Math.round(q.trim.qty).toLocaleString('en-CA')} LF × $${pb.trimRate}/LF = ${fmtMoney(q.trim.cost)} × ${(1 + pb.margin).toFixed(2)} markup = ${fmtMoney(q.trim.price)}.`,
    );
  }

  if (q.items.cost > 0) {
    const parts = [
      q.items.doors ? `${q.items.doors} door${q.items.doors === 1 ? '' : 's'} × (${pb.doorRate} door + ${pb.frameRate} frame)` : '',
      q.items.windows ? `${q.items.windows} window${q.items.windows === 1 ? '' : 's'} × ${pb.windowRate}` : '',
    ].filter(Boolean);
    lines.push(
      `Doors & frames: ${parts.join(' + ')} = ${fmtMoney(q.items.cost)} × ${(1 + pb.margin).toFixed(2)} markup = ${fmtMoney(q.items.price)}.`,
    );
  }

  if (q.heavyPrepCost > 0) {
    lines.push(
      `Heavy prep: ${Math.round(q.netWallSF).toLocaleString('en-CA')} SF × $${pb.heavyPrepAdder}/SF adder = ${fmtMoney(q.heavyPrepCost)} × ${(1 + pb.margin).toFixed(2)} markup = ${fmtMoney(q.heavyPrepCost * (1 + pb.margin))}.`,
    );
  }

  for (const l of exteriorLines(q.exterior, pb))
    lines.push(
      `${l.label}: ${Math.round(l.qty).toLocaleString('en-CA')} ${l.unit} × $${l.rate}/${l.unit} (all-in rate) = ${fmtMoney(l.cost)} × ${(1 + pb.margin).toFixed(2)} markup = ${fmtMoney(l.price)}.`,
    );

  if (q.sundriesCost > 0) {
    lines.push(
      `Sundries (tape, plastic, caulk, filler, sandpaper, sleeves): ${showPercent(pb.sundriesPct)} of the ${fmtMoney(q.walls.materialCost + q.ceilings.materialCost)} paint cost = ${fmtMoney(q.sundriesCost)} × ${(1 + pb.margin).toFixed(2)} markup = ${fmtMoney(q.sundriesCost * (1 + pb.margin))}.`,
    );
  }
  if (q.overheadCost > 0) {
    lines.push(
      `Overhead (truck, insurance, office): ${showPercent(pb.overheadPct)} of the ${fmtMoney(q.totalCost - q.overheadCost)} job cost = ${fmtMoney(q.overheadCost)} × ${(1 + pb.margin).toFixed(2)} markup = ${fmtMoney(q.overheadCost * (1 + pb.margin))}.`,
    );
  }

  return lines;
}
