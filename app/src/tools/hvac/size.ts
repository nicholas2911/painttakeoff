/**
 * Duct sizes, the way drawings write them: "24x12" (width × height) or "10"
 * and "10ø" for round. Kept in inches; Canadian commercial sheets are often
 * in millimetres, so a job can type and show them that way.
 */
export type SizeUnit = 'in' | 'mm';
/** Inches: [across] for round duct, [width, height] for rectangular. */
export type Size = readonly number[];

const MM_PER_IN = 25.4;
/** Nothing real is bigger: 20 ft. */
const MAX_IN = 240;

export const isSize = (s: unknown): s is Size =>
  Array.isArray(s) && (s.length === 1 || s.length === 2) && s.every((x) => typeof x === 'number' && x > 0 && x <= MAX_IN);

/** Read a size as typed; null when it isn't one. "mm" or "in" typed after
 *  it wins over the job's unit. */
export function parseSize(text: string, unit: SizeUnit): Size | null {
  let t = text.toLowerCase().replace(/\s+/g, '');
  const said: SizeUnit | null = /mm/.test(t) ? 'mm' : /in|"|”|″/.test(t) ? 'in' : null;
  t = t.replace(/mm|inches|inch|in\.?|["”″]|ø|⌀|φ|round|diam?\.?|rd\.?/g, '');
  const m = /^(\d+(?:\.\d+)?|\.\d+)(?:[x×*/](\d+(?:\.\d+)?|\.\d+))?$/.exec(t);
  if (!m) return null;
  const k = (said ?? unit) === 'mm' ? MM_PER_IN : 1;
  const size = (m[2] === undefined ? [m[1]] : [m[1], m[2]]).map((x) => parseFloat(x) / k);
  return isSize(size) ? size : null;
}

/** "24 × 12", "10 ø"; millimetres to the whole one. */
export function sizeText(size: Size, unit: SizeUnit): string {
  const one = (x: number) => String(unit === 'mm' ? Math.round(x * MM_PER_IN) : Math.round(x * 100) / 100);
  return size.length === 1 ? `${one(size[0])} ø` : `${one(size[0])} × ${one(size[1])}`;
}
/** "24 × 12 in.", "10 in. round". */
export const sizeWithUnit = (size: Size, unit: SizeUnit): string =>
  `${sizeText(size, unit).replace(' ø', '')} ${unit === 'mm' ? 'mm' : 'in.'}${size.length === 1 ? ' round' : ''}`;

/** The same size, however it was typed. */
export const sizeKey = (size: Size): string => size.map((x) => x.toFixed(2)).join('x');
export const widest = (size: Size): number => Math.max(...size);
/** All the way around, inches. */
export const around = (size: Size): number => (size.length === 1 ? Math.PI * size[0] : 2 * (size[0] + size[1]));
/** Small ducts first, round before rectangular. */
export const bySize = (a: Size, b: Size): number => a.length - b.length || around(a) - around(b) || a[0] - b[0];
