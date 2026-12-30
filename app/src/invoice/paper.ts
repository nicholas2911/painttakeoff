import { createContext, useContext } from 'react';
import type { AreaPrices } from '../areas';
import type { BidInfo } from '../bids';
import type { ToolPage } from '../tools/types';
import { EMPTY_BUSINESS, type BusinessProfile, type Province } from './business';

/** Pages that come after the price (components/MorePapers). */
export type PaperKind = 'order' | 'changes' | 'real';

/** What every printed page needs: who it's from, and where the job is. */
export interface Paper {
  business: BusinessProfile;
  onBusinessChange(b: BusinessProfile): void;
  province: Province;
  onProvince(p: Province): void;
  /** The open project's id; '' with none open. */
  projectId: string;
  /** The price by floor and unit; null with nothing to split. */
  areaPrices(toolId: string): AreaPrices | null;
  /** Whether clients' documents show it. */
  areasOnPaper: boolean;
  onAreasOnPaper(on: boolean): void;
  openAreas(): void;
  /** Its measured pages, every trade's measurements in them. One that
   *  repeats is there that many times (areas.ts). */
  pages: readonly ToolPage[];
  pageLabelOf(n: number): string;
  /** Print the window on top to a PDF named after the project. */
  saveDocPdf(suffix: string, what: string): Promise<void>;
  /** A file name for this project: "Smith House-electrical-2026-12-28.xlsx". */
  fileName(suffix: string, ext: string): string;
  showToast(msg: string): void;
  /** Where this project's bid stands, and that a trade's price went out. */
  bid?: BidInfo;
  onSent(toolId: string, amount: number): void;
  onUnsent(toolId: string): void;
  /** The window with each supplier's costs. */
  openSuppliers(): void;
  /** A trade's order list, change orders or real cost, in place of its own
   *  window. */
  openPaper(kind: PaperKind, toolId: string): void;
}

export const PaperContext = createContext<Paper>({
  business: EMPTY_BUSINESS,
  onBusinessChange: () => {},
  province: 'ON',
  onProvince: () => {},
  projectId: '',
  areaPrices: () => null,
  areasOnPaper: false,
  onAreasOnPaper: () => {},
  openAreas: () => {},
  pages: [],
  pageLabelOf: String,
  saveDocPdf: async () => {},
  fileName: (s, ext) => `${s}.${ext}`,
  showToast: () => {},
  openSuppliers: () => {},
  openPaper: () => {},
  onSent: () => {},
  onUnsent: () => {},
});

export const usePaper = () => useContext(PaperContext);
