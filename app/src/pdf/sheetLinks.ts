import { boxOf, type Box, type Line } from './findWords';

/**
 * Sheet numbers written on the drawings ("see 3/A2.1"), and which page each
 * one is. A page's number comes from its title block, or from the name the
 * user gave it. A page whose number can't be read is counted from the nearest
 * ones that can: that is a guess, and always kept apart from the rest.
 */

/** Letters, then a number: A1, A-101, S2.03, M1.1a. */
const REF = /(?<![\p{L}\p{N}.-])[A-Z]{1,3}[-. ]?\d{1,3}(?:[.-]\d{1,3})?[A-Za-z]?(?![\p{L}\p{N}]|[.-][\p{L}\p{N}])/gu;
const NAMED = /^([A-Z]{1,3}[-.]?\d{1,3}(?:[.-]\d{1,3})?[A-Za-z]?)(?=$|\s|[:,–—-]\s?\D)/;

/** The same number, however it's written: "A 2.1" and "A-2.1" are A2.1. */
export const sheetKey = (no: string) => no.toUpperCase().replace(/\s+/g, '').replace(/^([A-Z]+)[-.]/, '$1');

/** "A3 – Party Room" → A3. */
export const numberInName = (name: string): string | null => NAMED.exec(name.trim())?.[1] ?? null;

/** The sheet number `by` sheets further on. Null when it can't be counted. */
export function countOn(no: string, by: number): string | null {
  const m = /^(.*?)(\d+)$/.exec(no);
  if (!m) return null;
  const n = Number(m[2]) + by;
  // A101 is the first of its hundred: A099 and A200 are other kinds of sheet.
  if (m[2].length > 2 && (n % 100 === 0 || Math.floor(n / 100) !== Math.floor(Number(m[2]) / 100))) return null;
  return n < 1 ? null : m[1] + String(n).padStart(m[2].length, '0');
}

export interface SheetMap {
  /** Number → its page. Left out when two pages have the same one. */
  sure: Map<string, number>;
  /** Counted: number → the page it should be, and what it's counted from. */
  guess: Map<string, { page: number; no: string; from: { no: string; page: number } }>;
  /** Page → its counted number. */
  guessed: Map<number, string>;
}

/** `runs`: the pages of each PDF, in order. `numbers`: what each page's own
 *  number is, where that's known. `alike`: two pages of one paper size;
 *  letters and specs bound in with the drawings aren't sheets to count. */
export function sheetMap(runs: readonly (readonly number[])[], numbers: ReadonlyMap<number, string>, alike: (a: number, b: number) => boolean = () => true): SheetMap {
  const sure = new Map<string, number>();
  const twice = new Set<string>();
  for (const page of runs.flat()) {
    const no = numbers.get(page);
    if (!no) continue;
    const k = sheetKey(no);
    if (sure.has(k)) twice.add(k);
    sure.set(k, page);
  }
  const guess: SheetMap['guess'] = new Map();
  const unsure = new Set<string>();
  const guessed: SheetMap['guessed'] = new Map();
  for (const run of runs) {
    run.forEach((page, i) => {
      if (numbers.has(page)) return;
      const near = (step: 1 | -1) => {
        for (let j = i + step; j >= 0 && j < run.length; j += step) {
          const no = numbers.get(run[j]);
          if (!alike(run[j], page)) return null;
          if (no) return { no, page: run[j], got: countOn(no, i - j) };
        }
        return null;
      };
      const before = near(-1);
      const after = near(1);
      // Between A1.4 and S1.3 it could be the end of one or the start of the
      // other: say neither. (Before an S1.1 nothing else can come.)
      if (before?.got && after?.got && before.got !== after.got) return;
      const one = before?.got ? before : after;
      if (!one?.got) return;
      const k = sheetKey(one.got);
      if (sure.has(k)) return;
      if (guess.has(k)) unsure.add(k);
      guess.set(k, { page, no: one.got, from: { no: one.no, page: one.page } });
      guessed.set(page, one.got);
    });
  }
  for (const k of twice) sure.delete(k);
  for (const k of unsure) {
    guess.delete(k);
    for (const [page, no] of guessed) if (sheetKey(no) === k) guessed.delete(page);
  }
  return { sure, guess, guessed };
}

/** Two pages of the same paper, either way up. */
export function sameSize(sizes: ReadonlyMap<number, { w: number; h: number }>) {
  const near = (a: number, b: number) => Math.abs(a - b) <= 0.03 * Math.max(a, b);
  return (a: number, b: number): boolean => {
    const p = sizes.get(a);
    const q = sizes.get(b);
    return !!p && !!q && near(Math.min(p.w, p.h), Math.min(q.w, q.h)) && near(Math.max(p.w, p.h), Math.max(q.w, q.h));
  };
}

export interface Ref extends Box {
  no: string;
}

/** Everything on a sheet that is written like a sheet number. */
export function refsOn(lines: readonly Line[]): Ref[] {
  const out: Ref[] = [];
  for (const line of lines)
    for (const m of line.text.matchAll(REF)) out.push({ no: m[0], ...boxOf(line, m.index, m.index + m[0].length) });
  return out;
}

export interface SheetLink extends Ref {
  page: number;
  /** Set when the page's number was counted, not read. */
  counted?: { no: string; page: number };
}

/** The ones that lead somewhere, leaving out the sheet's own number. */
export function linksFrom(refs: readonly Ref[], map: SheetMap, here: number): SheetLink[] {
  return refs.flatMap((r): SheetLink[] => {
    const k = sheetKey(r.no);
    const page = map.sure.get(k);
    if (page !== undefined) return page === here ? [] : [{ ...r, page }];
    const g = map.guess.get(k);
    return g && g.page !== here ? [{ ...r, page: g.page, counted: g.from }] : [];
  });
}
