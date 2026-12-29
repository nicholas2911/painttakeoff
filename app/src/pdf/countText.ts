import { Util } from 'pdfjs-dist';
import type { PDFPageProxy } from 'pdfjs-dist';

/**
 * Count's second opinion: the letters on the plan. Small tags look alike as
 * pictures ("FD" and "WC", "OC" and "LS" in a circle), but a PDF from CAD
 * also holds them as text, and text is exact.
 *
 * Everything is in page points, origin top-left.
 */
export interface PageWord {
  s: string;
  /** Centre of the letters. */
  cx: number;
  cy: number;
  /** Half the width and height of the box around them. */
  hx: number;
  hy: number;
}

interface Pt {
  x: number;
  y: number;
}

/** The page's text pieces, or [] for a scan. */
export async function pageWords(page: PDFPageProxy): Promise<PageWord[]> {
  let tc;
  try {
    tc = await page.getTextContent();
  } catch {
    return [];
  }
  const vp = page.getViewport({ scale: 1 });
  const out: PageWord[] = [];
  for (const it of tc.items) {
    if (!('str' in it) || !it.str.trim()) continue;
    const t = Util.transform(vp.transform, it.transform);
    const k = Math.hypot(t[0], t[1]) || 1;
    const ux = t[0] / k;
    const uy = t[1] / k;
    const h = Math.hypot(t[2], t[3]) || 6;
    // Capitals reach about 0.72 of the font height above the baseline.
    const up = h * 0.36;
    const long = it.width * page.userUnit;
    out.push({
      s: it.str.trim().replace(/\s+/g, ' '),
      cx: t[4] + (ux * long) / 2 + uy * up,
      cy: t[5] + (uy * long) / 2 - ux * up,
      hx: (Math.abs(ux) * long) / 2 + Math.abs(uy) * up,
      hy: (Math.abs(uy) * long) / 2 + Math.abs(ux) * up,
    });
  }
  return out;
}

/** The letters in the boxed example. */
export interface ExampleText {
  /** Each piece, and how far its centre is from the example's. */
  words: { s: string; d: number }[];
  /** The example is one piece of text and nothing else. */
  only: string | null;
  /** How far a copy's letters may sit from where the example has them. */
  slack: number;
}

/** What the example says. `rect` is the box trimmed to its ink. */
export function exampleText(words: PageWord[], rect: { x: number; y: number; w: number; h: number }): ExampleText | null {
  const cx = rect.x + rect.w / 2;
  const cy = rect.y + rect.h / 2;
  const share = (w: PageWord) => {
    const ox = Math.min(w.cx + w.hx, rect.x + rect.w) - Math.max(w.cx - w.hx, rect.x);
    const oy = Math.min(w.cy + w.hy, rect.y + rect.h) - Math.max(w.cy - w.hy, rect.y);
    return ox > 0 && oy > 0 ? (ox * oy) / (4 * w.hx * w.hy || 1) : 0;
  };
  const inside = words.filter((w) => share(w) >= 0.75);
  if (!inside.length) return null;
  // Nothing but the text: the ink's box is the text's box, give or take the
  // edge of a line or of the next tag that a hand-drawn box catches.
  const one = inside.length === 1 && !words.some((w) => w !== inside[0] && share(w) >= 0.4) ? inside[0] : null;
  const pad = one ? Math.min(one.hx, one.hy) : 0;
  const only =
    one &&
    rect.x >= one.cx - one.hx - pad &&
    rect.y >= one.cy - one.hy - pad &&
    rect.x + rect.w <= one.cx + one.hx + pad &&
    rect.y + rect.h <= one.cy + one.hy + pad
      ? one.s
      : null;
  return {
    words: inside.map((w) => ({ s: w.s, d: Math.hypot(w.cx - cx, w.cy - cy) })),
    only,
    slack: Math.max(rect.w, rect.h) * 0.2,
  };
}

/** Every place the page has exactly this text. */
export const sameText = (words: PageWord[], s: string): Pt[] =>
  words.filter((w) => w.s === s).map((w) => ({ x: w.cx, y: w.cy }));

/** Does this copy say what the example says? `null` = no letters there to
 *  compare (drawn as lines), so the picture decides. */
function agrees(ex: ExampleText, words: PageWord[], at: Pt): boolean | null {
  let read = false;
  for (const e of ex.words) {
    const there = words.filter((w) => Math.abs(Math.hypot(w.cx - at.x, w.cy - at.y) - e.d) <= ex.slack);
    if (there.some((w) => w.s === e.s)) {
      read = true;
      continue;
    }
    if (there.length) return false;
  }
  return read ? true : null;
}

/** Is the text part of the symbol (a type, "OC"), or a number of its own on
 *  each one (door 101, 102)? It's a type when another copy says the same.
 *  `hits` is the loosest look (SAME_TEXT_THRESHOLD). */
export const isTypeText = (ex: ExampleText, words: PageWord[], hits: Pt[]): boolean =>
  hits.filter((h) => agrees(ex, words, h) === true).length >= 2;

/** Count's loosest look, for copies whose letters already agree: a symbol
 *  crossed by a line or a room name is still the same symbol. */
export const SAME_TEXT_THRESHOLD = 0.35;

/** Drop the copies that say something else; `loose` ones must say the same. */
export function keepSameText<T extends Pt & { score: number }>(ex: ExampleText, words: PageWord[], hits: T[], threshold: number): T[] {
  return hits.filter((h) => {
    const same = agrees(ex, words, h);
    return same === true || (same === null && h.score <= threshold);
  });
}
