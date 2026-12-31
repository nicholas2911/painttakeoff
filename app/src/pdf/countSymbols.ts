import type { PDFPageProxy } from 'pdfjs-dist';
import { StrokeIndex, strokeCount, strokeCountOn, strokesIn, type StrokeCount } from '../measure/strokeKinds';
import { countInPicture } from '../measure/scanMatch';
import { countRasterScale, findSymbols, trimToInk, type InkRaster } from '../measure/symbolMatch';
import { exampleText, isTypeText, keepSameText, pageWords, sameText, SAME_TEXT_THRESHOLD, type ExampleText, type PageWord } from './countText';
import { pageSegments, type Seg } from './dimensionCheck';
import { exampleIsBlack, pageInk } from './pageInk';
import { readScanInfo } from './scanCheck';

/**
 * Count: from the box round one symbol to every copy on a sheet. Three looks:
 * the letters on the plan (a tag that is only text), its strokes (a CAD plan
 * draws every copy alike), and for the rest the picture. A scan is only a
 * picture (its letters, if any, were guessed by a scanner), and is looked at in
 * its own way.
 *
 * Everything is in page points.
 */
interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
interface Pt {
  x: number;
  y: number;
}
type Hit = Pt & { score: number };

/** Tighter … looser (Count's two buttons), as the picture's threshold. */
export const COUNT_STEPS = [0.08, 0.12, 0.15, 0.2, 0.25];
/** …and on a scan, as how much a copy may differ. */
const SCAN_LOOSE = [0.5, 0.75, 1, 1.5, 2.2];
export const COUNT_DEFAULT_STEP = 2;
/** Most kinds of look-alike offered on the card. */
export const COUNT_ALIKE_MAX = 6;

/** The spots of `points` on the same drawing as the boxed one, when the sheet
 *  has that floor twice (a plan for the drains and one for the water pipes);
 *  null when it hasn't. Two flats alike look the same to this: ask. */
export function onOneDrawing(sheet: CountSheet, points: Pt[], box: Rect): Pt[] | null {
  if (sheet.scanned || points.length < 2 || points.length > 200) return null;
  const mid = { x: box.x + box.w / 2, y: box.y + box.h / 2 };
  const me = points.reduce((a, b) => (Math.hypot(b.x - mid.x, b.y - mid.y) < Math.hypot(a.x - mid.x, a.y - mid.y) ? b : a));
  const lines = sheet.lines(false);
  // The second drawing may be a slightly different one.
  const off = Math.min(box.w, box.h) / 3;
  const gap = (p: Pt, l: Pt[]) => Math.min(...l.filter((q) => q !== p).map((q) => Math.hypot(p.x - q.x, p.y - q.y)));
  let left = points;
  for (const there of points) {
    if (there === me || !left.includes(there)) continue;
    const by = { x: there.x - me.x, y: there.y - me.y };
    if (Math.hypot(by.x, by.y) < 4 * Math.max(box.w, box.h)) continue;
    const again = left.filter((q) => q !== me && left.some((p) => p !== q && Math.hypot(p.x + by.x - q.x, p.y + by.y - q.y) < off));
    if (again.length < left.length / 3) continue;
    const here = left.filter((p) => !again.includes(p));
    if (!here.includes(me)) continue;
    // Either the walls round them are there again too, or it's the same group
    // of symbols a good way off (rows of lights are as close as each other).
    const group = here.length >= 3 && again.length === here.length && Math.min(...again.map((q) => gap(q, here))) > 2 * Math.max(...here.map((p) => gap(p, here)));
    if (group || lines.repeats(here, by, 60)) left = here;
  }
  return left.length < points.length ? left : null;
}

/** Fewer copies by strokes than this and the picture has a look too. */
const SURE = 3;

/** One sheet, as read for counting. Drawn only when the picture is needed. */
export class CountSheet {
  private strokes: { black?: StrokeIndex; all?: StrokeIndex } = {};
  private picture: { key: string; img: InkRaster } | null = null;
  private constructor(
    readonly page: PDFPageProxy,
    readonly scanned: boolean,
    readonly words: PageWord[],
    readonly segs: Seg[],
  ) {}

  static async read(page: PDFPageProxy): Promise<CountSheet> {
    const [{ scanned }, words, segs] = await Promise.all([readScanInfo(page), pageWords(page), pageSegments(page, true)]);
    return new CountSheet(page, scanned, words, segs);
  }

  lines(noGrey: boolean): StrokeIndex {
    return noGrey ? (this.strokes.black ??= new StrokeIndex(this.segs.filter((s) => !s.grey))) : (this.strokes.all ??= new StrokeIndex(this.segs));
  }

  async ink(scale: number, noGrey: boolean): Promise<InkRaster> {
    const key = `${scale},${noGrey}`;
    if (this.picture?.key !== key) {
      this.picture = null; // let the old one go before drawing the next
      this.picture = { key, img: await pageInk(this.page, scale, { noGrey }) };
    }
    return this.picture.img;
  }
}

export interface CountResult {
  points: Pt[];
  /** Nearly the same, but with some strokes more or less: a group for each
   *  kind, the commonest first. */
  others: Pt[][];
  /** What to look for on another sheet. */
  example: CountExample;
}

export interface CountExample {
  sheet: CountSheet;
  box: Rect;
  step: number;
  text: ExampleText | null;
  /** By strokes: what the copies are held against. */
  model: StrokeCount['model'] | null;
  noGrey: boolean;
}

const scaled = (r: Rect, k: number): Rect => ({ x: r.x * k, y: r.y * k, w: r.w * k, h: r.h * k });
const near = (p: Pt, l: Pt[], d: number) => l.some((q) => Math.hypot(p.x - q.x, p.y - q.y) < d);

export async function countSymbol(sheet: CountSheet, box: Rect, step: number): Promise<CountResult> {
  const example: CountExample = { sheet, box, step, text: null, model: null, noGrey: false };
  if (sheet.scanned) return { ...(await onScan(sheet, example)), example };
  const strict = step <= COUNT_DEFAULT_STEP;
  // The strokes say whether the symbol is black; else its picture does.
  const boxed = strokesIn(sheet.segs, box);
  const length = (l: Seg[]) => l.reduce((n, s) => n + Math.hypot(s.x1 - s.x0, s.y1 - s.y0), 0);
  const { scale } = pictureOf(sheet, box);
  example.noGrey =
    boxed.length >= 3 ? length(boxed.filter((s) => !s.grey)) >= length(boxed) * 0.3 : await exampleIsBlack(sheet.page, scale, scaled(box, scale));

  // The plan's own letters settle look-alike tags ("FD", "WC"). Looser goes
  // by the shape alone.
  if (strict && sheet.words.length) {
    const area = scaled(box, scale);
    const [x, y] = [Math.floor(area.x), Math.floor(area.y)];
    const ink = await pageInk(sheet.page, scale, { noGrey: example.noGrey, area });
    const trimmed = trimToInk(ink, { x: 0, y: 0, w: ink.width, h: ink.height });
    example.text = trimmed && exampleText(sheet.words, scaled({ ...trimmed, x: trimmed.x + x, y: trimmed.y + y }, 1 / scale));
  }

  const by = strokeCount(sheet.lines(example.noGrey), box, step < COUNT_DEFAULT_STEP);
  const text = example.text;
  if (text) {
    // Letters with a frame round them are a symbol when the other frames say
    // the same; else the strokes in the box are just passing by the letters.
    const word = text.only ?? (text.words.length === 1 ? text.words[0].s : null);
    const saying = by ? keepSameText({ ...text, only: null }, sheet.words, by.mine.map((p) => ({ ...p, score: 1 })), 0).length : 0;
    const framed = by && saying >= 2 && saying >= by.mine.length * 0.6;
    const alone = word ? sameText(sheet.words, word) : [];
    if (word && !framed && (text.only || (saying < 2 && alone.length >= SURE && alone.length > (by?.mine.length ?? Infinity)))) {
      example.text = { ...text, only: word };
      return { points: alone, others: [], example };
    }
    example.text = { ...text, only: null };
  }
  if (by) example.text = typeOnly(example.text, sheet.words, by.mine);
  if (by && strict && by.mine.length >= SURE) {
    example.model = by.model;
    return { ...says(by, example, sheet), example };
  }
  const hits = await byPicture(sheet, example);
  if (!by || by.mine.length < 2) example.text = typeOnly(example.text, sheet.words, hits);
  return { ...both(by, hits, example, sheet), example };
}

/** The same symbol on another sheet. */
export async function countSymbolOn(sheet: CountSheet, example: CountExample): Promise<Pt[]> {
  if (example.sheet.scanned) return (await onScan(sheet, example)).points;
  if (example.text?.only) return sameText(sheet.words, example.text.only);
  if (example.model) return says(strokeCountOn(sheet.lines(example.noGrey), example.model), example, sheet).points;
  return both(null, await byPicture(sheet, example), example, sheet).points;
}

async function onScan(sheet: CountSheet, { sheet: from, box, step }: CountExample): Promise<{ points: Pt[]; others: Pt[][] }> {
  const { scale } = pictureOf(from, box);
  const example = await from.ink(scale, false);
  const img = sheet === from ? example : await sheet.ink(scale, false);
  const r = countInPicture(img, scaled(box, scale), SCAN_LOOSE[step], example);
  const back = (l: Pt[]) => l.map((p) => ({ x: p.x / scale, y: p.y / scale }));
  return { points: back(r.mine), others: r.others.map(back) };
}

/** The letters that other copies have too: a type ("OC"), not this one's own
 *  number or a note beside it. */
function typeOnly(text: ExampleText | null, words: PageWord[], copies: Pt[]): ExampleText | null {
  const same = text?.words.filter((w) => isTypeText({ ...text, words: [w] }, words, copies)) ?? [];
  return text && same.length ? { ...text, words: same } : null;
}

type ByStrokes = Pick<StrokeCount, 'mine' | 'others'>;

/** Copies by their strokes, less those that say something else. */
function says(by: ByStrokes, { text }: CountExample, sheet: CountSheet) {
  const same = (l: Pt[]) => (text ? keepSameText(text, sheet.words, l.map((p) => ({ ...p, score: 0 })), 1) : l).map(({ x, y }) => ({ x, y }));
  return { points: same(by.mine), others: by.others.map(same).filter((l) => l.length) };
}

/** Copies by their picture, and any by their strokes. The strokes have the
 *  last word on a look-alike, until the user asks for looser. */
function both(by: ByStrokes | null, hits: Hit[], { text, step, box }: CountExample, sheet: CountSheet) {
  const threshold = COUNT_STEPS[step];
  let found: Pt[] = text ? keepSameText(text, sheet.words, hits, threshold) : hits.filter((h) => h.score <= threshold);
  const others = by && step <= COUNT_DEFAULT_STEP ? says(by, { text } as CountExample, sheet).others : [];
  const d = Math.min(box.w, box.h) / 2;
  if (others.length) found = found.filter((h) => !near(h, others.flat(), d));
  if (by) found = [...by.mine, ...found.filter((h) => !near(h, by.mine, d))];
  return { points: found.map(({ x, y }) => ({ x, y })), others };
}

function pictureOf(sheet: CountSheet, box: Rect) {
  const { width, height } = sheet.page.getViewport({ scale: 1 });
  return { scale: countRasterScale(box.w, box.h, width, height, sheet.scanned) };
}

async function byPicture(sheet: CountSheet, { sheet: from, box, step, text, noGrey }: CountExample): Promise<Hit[]> {
  const { scale } = pictureOf(from, box);
  const threshold = text ? SAME_TEXT_THRESHOLD : COUNT_STEPS[step];
  const img = await sheet.ink(scale, noGrey);
  const example = sheet === from ? img : await from.ink(scale, noGrey);
  return findSymbols(img, scaled(box, scale), { threshold }, example).map((h) => ({ score: h.score, x: h.x / scale, y: h.y / scale }));
}
