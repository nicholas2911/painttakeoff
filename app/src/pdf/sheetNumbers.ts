import { Util } from 'pdfjs-dist';
import type { PDFPageProxy } from 'pdfjs-dist';
import type { SheetInfo } from './planFiles';

const SHEET_NO = /^[A-Z]{1,3}[-. ]?\d{1,3}(?:[.-]\d{1,3})?[A-Za-z]?$/;

/** The sheet number out of its title block: the biggest one in the bottom
 *  right corner. Null on a scan, or when it can't be told. */
export function sheetNumberFrom(items: { str: string; x: number; y: number; h: number }[], w: number, h: number): string | null {
  let best: { no: string; h: number } | null = null;
  let tie = false;
  for (const it of items) {
    const str = it.str.trim();
    if (it.x < w * 0.8 || it.y < h * 0.8 || it.h < Math.min(w, h) * 0.012 || !SHEET_NO.test(str)) continue;
    const no = str.replace(/\s+/g, '').toUpperCase();
    if (!best || it.h > best.h + 0.5) {
      best = { no, h: it.h };
      tie = false;
    } else if (Math.abs(it.h - best.h) <= 0.5 && no !== best.no) tie = true;
  }
  return best && !tie ? best.no : null;
}

export async function readSheet(page: PDFPageProxy): Promise<SheetInfo> {
  const vp = page.getViewport({ scale: 1 });
  let no: string | null = null;
  try {
    const tc = await page.getTextContent();
    const items = tc.items.flatMap((it) => {
      if (!('str' in it) || !it.str.trim()) return [];
      const t = Util.transform(vp.transform, it.transform);
      return [{ str: it.str, x: t[4], y: t[5], h: Math.hypot(t[2], t[3]) }];
    });
    no = sheetNumberFrom(items, vp.width, vp.height);
  } catch {
    /* no text to read */
  }
  return { no, w: vp.width, h: vp.height };
}

/** Sheet numbers already read, by open plan and page number. */
const known = new WeakMap<object, Map<number, Promise<SheetInfo>>>();

export function sheetOf(doc: { getPage(n: number): Promise<PDFPageProxy> }, n: number): Promise<SheetInfo> {
  let map = known.get(doc);
  if (!map) known.set(doc, (map = new Map()));
  let got = map.get(n);
  if (!got) {
    got = doc.getPage(n).then(readSheet);
    map.set(n, got);
    got.catch(() => map!.delete(n));
  }
  return got;
}
