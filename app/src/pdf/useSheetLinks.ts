import { useCallback, useEffect, useMemo, useState } from 'react';
import type { LoadedPlan } from './pdfDocument';
import { pagesOf } from './planFiles';
import { readLines } from './findWords';
import { sheetOf } from './sheetNumbers';
import { linksFrom, numberInName, refsOn, sameSize, sheetKey, sheetMap, type Ref, type SheetLink } from './sheetLinks';

/** Sheets the user pointed at themselves: page → its number. */
const toldKey = (fingerprint: string) => `pt:v1:sheetnos:${fingerprint}`;
function readTold(fingerprint: string): Record<string, string> {
  try {
    const got: unknown = JSON.parse(localStorage.getItem(toldKey(fingerprint)) ?? '{}');
    return got && typeof got === 'object' && !Array.isArray(got) ? Object.fromEntries(Object.entries(got).filter(([, v]) => typeof v === 'string')) : {};
  } catch {
    return {};
  }
}

/** What each page's number is: the name the user gave the page, then the one
 *  in its title block. What they pointed at only counts where there's neither,
 *  so one wrong click never hides a sheet's real number. */
export function numbersOf(pages: readonly number[], read: ReadonlyMap<number, string>, nameOf: (page: number) => string, told: Record<string, string>): Map<number, string> {
  const out = new Map<number, string>();
  for (const n of pages) {
    const no = numberInName(nameOf(n)) ?? read.get(n);
    if (no) out.set(n, no);
  }
  const real = new Set([...out.values()].map(sheetKey));
  for (const n of pages) if (told[n] && !out.has(n) && !real.has(sheetKey(told[n]))) out.set(n, told[n]);
  return out;
}

/** What's written like a sheet number on each page looked at. */
const seen = new WeakMap<LoadedPlan, Map<number, Ref[]>>();

/** The sheet numbers on the page on screen that lead to another sheet. Read
 *  quietly, once the page is up; nothing at all on a scan. */
export function useSheetLinks(plan: LoadedPlan | null, page: number, nameOf: (page: number) => string) {
  const [refs, setRefs] = useState<{ plan: LoadedPlan; page: number; list: Ref[] } | null>(null);
  const [read, setRead] = useState<{ plan: LoadedPlan; numbers: Map<number, string>; sizes: Map<number, { w: number; h: number }> } | null>(null);
  const [told, setTold] = useState<Record<string, string>>({});
  useEffect(() => setTold(plan ? readTold(plan.fingerprint) : {}), [plan]);

  useEffect(() => {
    if (!plan) return;
    let on = true;
    const had = seen.get(plan)?.get(page);
    if (had) setRefs({ plan, page, list: had });
    // Drawing the page comes first.
    const timer = window.setTimeout(async () => {
      const list = had ?? (await plan.doc.getPage(page).then(readLines).then(refsOn).catch(() => []));
      if (!on) return;
      if (!had) {
        seen.set(plan, (seen.get(plan) ?? new Map<number, Ref[]>()).set(page, list));
        setRefs({ plan, page, list });
      }
      if (!list.length || plan.pages.length < 2) return;
      const numbers = new Map<number, string>();
      const sizes = new Map<number, { w: number; h: number }>();
      for (const n of plan.pages) {
        const s = await sheetOf(plan.doc, n).catch(() => null);
        if (!on) return;
        if (s) sizes.set(n, s);
        if (s?.no) numbers.set(n, s.no);
      }
      setRead((was) => (was?.plan === plan ? was : { plan, numbers, sizes }));
    }, 500);
    return () => {
      on = false;
      window.clearTimeout(timer);
    };
  }, [plan, page]);

  const links = useMemo<SheetLink[]>(() => {
    if (!plan || refs?.plan !== plan || refs.page !== page || read?.plan !== plan) return [];
    return linksFrom(refs.list, sheetMap(plan.files.map(pagesOf), numbersOf(plan.pages, read.numbers, nameOf, told), sameSize(read.sizes)), page);
  }, [plan, page, refs, read, nameOf, told]);

  /** The user says which page a number is. */
  const tell = useCallback(
    (no: string, at: number) => {
      if (!plan) return;
      // One page for each number: the last one said.
      const next = { ...Object.fromEntries(Object.entries(readTold(plan.fingerprint)).filter(([, v]) => sheetKey(v) !== sheetKey(no))), [at]: no };
      try {
        localStorage.setItem(toldKey(plan.fingerprint), JSON.stringify(next));
      } catch {
        /* no room: it still works until the project is closed */
      }
      setTold(next);
    },
    [plan],
  );
  return { links, tell, told };
}
