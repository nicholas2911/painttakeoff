import { OPS, Util } from 'pdfjs-dist';
import type { PDFPageProxy } from 'pdfjs-dist';

/**
 * Is this sheet a scan? A scanned plan is one big picture with (almost) no
 * vector lines: the scale note and dimensions can't be read from it, and
 * Quick Area fills follow faint, broken lines. Worth saying so up front.
 */
export interface ScanInfo {
  /** The page is mostly one raster image with few vector lines. */
  scanned: boolean;
  /** Resolution of that image on the page (dots per inch), when scanned. */
  dpi: number | null;
}

/** Scans below this are hard to measure from (300 is the usual minimum). */
export const LOW_DPI = 200;

export async function readScanInfo(page: PDFPageProxy): Promise<ScanInfo> {
  let ops;
  try {
    ops = await page.getOperatorList();
  } catch {
    return { scanned: false, dpi: null };
  }
  const vp = page.getViewport({ scale: 1 });
  const pageArea = vp.width * vp.height;
  let ctm: number[] = [1, 0, 0, 1, 0, 0];
  const stack: number[][] = [];
  let paths = 0;
  let bestArea = 0;
  let bestDpi: number | null = null;
  const { fnArray, argsArray } = ops;
  for (let i = 0; i < fnArray.length; i++) {
    const fn = fnArray[i];
    const args = argsArray[i];
    if (fn === OPS.save) stack.push(ctm.slice());
    else if (fn === OPS.restore) ctm = stack.pop() ?? ctm;
    else if (fn === OPS.transform) ctm = Util.transform(ctm, args);
    else if (fn === OPS.paintFormXObjectBegin) {
      stack.push(ctm.slice());
      if (Array.isArray(args?.[0]) && args[0].length === 6) ctm = Util.transform(ctm, args[0]);
    } else if (fn === OPS.paintFormXObjectEnd) ctm = stack.pop() ?? ctm;
    else if (fn === OPS.constructPath) paths++;
    else if (fn === OPS.paintImageXObject || fn === OPS.paintInlineImageXObject) {
      // The image fills the unit square under the CTM.
      const wPt = Math.hypot(ctm[0], ctm[1]);
      const hPt = Math.hypot(ctm[2], ctm[3]);
      const area = wPt * hPt;
      const pxW = fn === OPS.paintImageXObject ? args?.[1] : args?.[0]?.width;
      if (area > bestArea) {
        bestArea = area;
        bestDpi = typeof pxW === 'number' && wPt > 0 ? Math.round(pxW / (wPt / 72)) : null;
      }
    }
  }
  const scanned = bestArea >= pageArea * 0.6 && paths < 60;
  return { scanned, dpi: scanned ? bestDpi : null };
}
