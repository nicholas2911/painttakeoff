/**
 * The Walls & Ceilings price book: material prices, yields, production
 * rates and markup. Kept for all jobs (pt:v1:walls-pricebook), like
 * Paint's. Money is CAD.
 *
 * Every number is a starting value to change, not a fact. Tape and mud
 * yields come from USG figures quoted in the trades research (about 370 ft
 * of tape and 10 gal of mud per 1,000 sq ft at Level 4); screws per sheet
 * from calculator sites (about 1 per sq ft on wood, 1.75 on steel); grid
 * yields from ceiling calculators. Prices and production rates are rough
 * Ontario figures for late 2026 — set your own. Hanging and finishing sit
 * between two published hours per sq ft of wall, hung and finished: 0.018
 * (Craftsman) and 0.033 (U.S. Navy P-405).
 */
import type { BoardId, FinishLevel, StudSize } from './wallTypes';

export type SheetSize = '4x8' | '4x10' | '4x12';

export const SHEET_SF: Record<SheetSize, number> = { '4x8': 32, '4x10': 40, '4x12': 48 };

export interface WallsPriceBook {
  /** Loaded labour rate, $/hr. */
  labourRate: number;
  /** Markup on cost: price = cost × (1 + markup). */
  markup: number;
  /** Extra material to cover cuts and offcuts. */
  boardWaste: number;
  framingWaste: number;
  gridWaste: number;
  /** Openings smaller than this (sq ft) stay in the board count: their
   *  cut-outs are waste. 0 = every opening comes off. */
  minDeductSF: number;

  /** Sheet size bought and $ per sheet, per board. */
  boards: Record<BoardId, { sheet: SheetSize; price: number }>;
  /** Stud and plate stock, $ per foot. */
  studPerFt: Record<StudSize, number>;
  /** Screws per sq ft of board. */
  screwsPerSFWood: number;
  screwsPerSFSteel: number;
  screwBox: number;
  screwBoxPrice: number;
  /** Paper tape: feet per 1,000 sq ft of finished board, and the roll. */
  tapePer1000: number;
  tapeRollFt: number;
  tapeRollPrice: number;
  /** Joint compound, gallons per 1,000 sq ft, by finish level. */
  mudPer1000: Record<FinishLevel, number>;
  mudPailGal: number;
  mudPailPrice: number;
  /** Corner bead, feet per 1,000 sq ft of finished board (an allowance). */
  beadPer1000: number;
  beadStickFt: number;
  beadStickPrice: number;
  /** Batts, $ per sq ft of wall. */
  thermalPerSF: number;
  soundPerSF: number;
  /** Acoustic ceilings. */
  tilesPerCarton: { '2x2': number; '2x4': number };
  cartonPrice: { '2x2': number; '2x4': number };
  mainPrice: number;
  tee4Price: number;
  tee2Price: number;
  anglePrice: number;
  hangerPrice: number;

  /** Production rates. */
  frameWoodFtHr: number;
  frameSteelFtHr: number;
  /** Boards hung per hour, as 4×12 boards (48 sq ft). */
  hangWallPerHr: number;
  hangCeilingPerHr: number;
  /** Taping and finishing, sq ft per hour, by finish level. */
  finishSFHr: Record<FinishLevel, number>;
  insulateSFHr: number;
  gridSFHr: number;
  /** Tall walls: a lift or a scaffold. A wall over `fromFt` takes `extra`
   *  more time for all of it, one over `topFt` takes `topExtra`. */
  high: { fromFt: number; extra: number; topFt: number; topExtra: number };
}

export const WALLS_DEFAULTS: WallsPriceBook = {
  labourRate: 65,
  markup: 0.25,
  boardWaste: 0.12,
  framingWaste: 0.1,
  gridWaste: 0.1,
  minDeductSF: 0,

  boards: {
    regular: { sheet: '4x12', price: 24 },
    typeX: { sheet: '4x12', price: 31 },
    moisture: { sheet: '4x8', price: 23 },
    ceiling: { sheet: '4x12', price: 28 },
  },
  studPerFt: { '2x4': 0.85, '2x6': 1.35, '358': 1.1, '600': 1.6 },
  screwsPerSFWood: 1,
  screwsPerSFSteel: 1.75,
  screwBox: 1000,
  screwBoxPrice: 28,
  tapePer1000: 370,
  tapeRollFt: 250,
  tapeRollPrice: 6,
  mudPer1000: { 0: 0, 1: 3, 2: 5, 3: 7, 4: 10, 5: 15 },
  mudPailGal: 4.5,
  mudPailPrice: 26,
  beadPer1000: 40,
  beadStickFt: 8,
  beadStickPrice: 4.5,
  thermalPerSF: 0.75,
  soundPerSF: 0.65,
  tilesPerCarton: { '2x2': 16, '2x4': 8 },
  cartonPrice: { '2x2': 78, '2x4': 72 },
  mainPrice: 9.5,
  tee4Price: 2.6,
  tee2Price: 1.4,
  anglePrice: 4.75,
  hangerPrice: 0.6,

  frameWoodFtHr: 8,
  frameSteelFtHr: 10,
  hangWallPerHr: 2.5,
  hangCeilingPerHr: 1.7,
  finishSFHr: { 0: 0, 1: 210, 2: 140, 3: 105, 4: 70, 5: 45 },
  insulateSFHr: 150,
  gridSFHr: 50,
  high: { fromFt: 10, extra: 0.25, topFt: 14, topExtra: 0.5 },
};

export const WALLS_BOOK_KEY = 'pt:v1:walls-pricebook';

export function loadWallsPriceBook(): WallsPriceBook {
  const d = WALLS_DEFAULTS;
  try {
    const raw = localStorage.getItem(WALLS_BOOK_KEY);
    if (raw) {
      const p = JSON.parse(raw) as Partial<WallsPriceBook>;
      return {
        ...structuredClone(d),
        ...p,
        boards: {
          regular: { ...d.boards.regular, ...p.boards?.regular },
          typeX: { ...d.boards.typeX, ...p.boards?.typeX },
          moisture: { ...d.boards.moisture, ...p.boards?.moisture },
          ceiling: { ...d.boards.ceiling, ...p.boards?.ceiling },
        },
        studPerFt: { ...d.studPerFt, ...p.studPerFt },
        mudPer1000: { ...d.mudPer1000, ...p.mudPer1000 },
        tilesPerCarton: { ...d.tilesPerCarton, ...p.tilesPerCarton },
        cartonPrice: { ...d.cartonPrice, ...p.cartonPrice },
        finishSFHr: { ...d.finishSFHr, ...p.finishSFHr },
        high: { ...d.high, ...p.high },
      };
    }
  } catch {
    /* fall through to defaults */
  }
  return structuredClone(d);
}

export function saveWallsPriceBook(book: WallsPriceBook): void {
  try {
    localStorage.setItem(WALLS_BOOK_KEY, JSON.stringify(book));
  } catch {
    /* non-fatal */
  }
}
