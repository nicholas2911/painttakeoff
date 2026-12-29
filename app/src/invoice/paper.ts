import { createContext, useContext } from 'react';
import type { ToolPage } from '../tools/types';
import { EMPTY_BUSINESS, type BusinessProfile, type Province } from './business';

/** What every printed page needs: who it's from, and where the job is. */
export interface Paper {
  business: BusinessProfile;
  onBusinessChange(b: BusinessProfile): void;
  province: Province;
  onProvince(p: Province): void;
  /** The open project's id; '' with none open. */
  projectId: string;
  /** Its measured pages, every trade's measurements in them. */
  pages: readonly ToolPage[];
  pageLabelOf(n: number): string;
  /** Print the window on top to a PDF named after the project. */
  saveDocPdf(suffix: string, what: string): Promise<void>;
  /** A file name for this project: "Smith House-electrical-2026-12-28.xlsx". */
  fileName(suffix: string, ext: string): string;
  showToast(msg: string): void;
}

export const PaperContext = createContext<Paper>({
  business: EMPTY_BUSINESS,
  onBusinessChange: () => {},
  province: 'ON',
  onProvince: () => {},
  projectId: '',
  pages: [],
  pageLabelOf: String,
  saveDocPdf: async () => {},
  fileName: (s, ext) => `${s}.${ext}`,
  showToast: () => {},
});

export const usePaper = () => useContext(PaperContext);
