/**
 * The PDFs a project is made of. Measurements are saved by page number, so a
 * page keeps its number for good: a PDF added later takes the next free ones,
 * and a newer version of a PDF takes over the numbers of the sheets it
 * replaces.
 */

/** [first page number in the project, first page in the PDF, how many] */
export type PageRun = [number, number, number];

export interface PlanFile {
  /** Where its bytes are kept. */
  key: string;
  /** The PDF's own file name. */
  name: string;
  runs: PageRun[];
  /** The version it took over from, for what changed: the project pages both
   *  have, and where they are in the old PDF. */
  was?: { key: string; name: string; runs: PageRun[] };
}

export interface HasFiles {
  id: string;
  name: string;
  numPages: number;
  files?: PlanFile[];
  nextPage?: number;
}

/** A project's PDFs. One saved before there could be several has just one. */
export function filesOf(p: HasFiles): PlanFile[] {
  return p.files?.length ? p.files : [{ key: p.id, name: `${p.name}.pdf`, runs: [[1, 1, p.numPages]] }];
}

/** Where all its bytes are kept, old versions too. */
export function keysOf(p: HasFiles): string[] {
  return [...new Set(filesOf(p).flatMap((f) => (f.was ? [f.key, f.was.key] : [f.key])))];
}

/** The project page numbers of one PDF, in the PDF's own order. */
export function pagesOf(f: PlanFile): number[] {
  const at: [number, number][] = [];
  for (const [first, from, count] of f.runs) for (let i = 0; i < count; i++) at.push([from + i, first + i]);
  return at.sort((a, b) => a[0] - b[0]).map((x) => x[1]);
}

/** Every page number, PDF by PDF. */
export function allPages(files: PlanFile[]): number[] {
  return files.flatMap(pagesOf);
}

/** Where a project page is: which PDF, and which of its pages. */
export function locate<F extends Pick<PlanFile, 'runs'>>(files: readonly F[], page: number): { file: F; at: number } | null {
  for (const file of files) for (const [first, from, count] of file.runs) if (page >= first && page < first + count) return { file, at: from + page - first };
  return null;
}

/** The first number no page has ever had. */
export function nextFreePage(p: HasFiles): number {
  return Math.max(p.nextPage ?? 1, ...filesOf(p).flatMap((f) => f.runs.map(([first, , count]) => first + count)));
}

/** Put chosen pages (0-based) in the order the PDFs are in. */
export function inOrder(files: PlanFile[], pages: number[]): number[] {
  const want = new Set(pages);
  return allPages(files)
    .map((n) => n - 1)
    .filter((i) => want.has(i));
}

/** Runs for a list of [project page, PDF page]. */
export function toRuns(pairs: [number, number][]): PageRun[] {
  const out: PageRun[] = [];
  for (const [page, at] of [...pairs].sort((a, b) => a[1] - b[1])) {
    const last = out[out.length - 1];
    if (last && last[0] + last[2] === page && last[1] + last[2] === at) last[2]++;
    else out.push([page, at, 1]);
  }
  return out;
}

export interface SheetInfo {
  /** The number in its title block ("A1.11"), when it can be read. */
  no: string | null;
  w: number;
  h: number;
}

export interface SwapPlan {
  /** The project page each page of the new PDF becomes (null: a new sheet). */
  takes: (number | null)[];
  /** Pages the new PDF doesn't have. They stay, from the old PDF. */
  stay: number[];
  /** Matched pages that are now another size: their scale needs a look. */
  resized: number[];
  /** Matched by sheet number, not by order. */
  byNumber: boolean;
}

const uniqueNumbers = (sheets: SheetInfo[]) => {
  const at = new Map<string, number>();
  const twice = new Set<string>();
  sheets.forEach((s, i) => {
    if (!s.no) return;
    if (at.has(s.no)) twice.add(s.no);
    at.set(s.no, i);
  });
  twice.forEach((n) => at.delete(n));
  return at;
};

/** Match a newer version of a PDF to the sheets it replaces: by sheet number
 *  when the sheets can be read, or else first to first, second to second. */
export function planSwap(old: { page: number; sheet: SheetInfo }[], fresh: SheetInfo[]): SwapPlan {
  const oldNos = uniqueNumbers(old.map((o) => o.sheet));
  const newNos = uniqueNumbers(fresh);
  const takes: (number | null)[] = fresh.map(() => null);
  const used = new Set<number>();
  // Half the smaller set must carry numbers, or they say too little.
  const byNumber = Math.min(oldNos.size, newNos.size) >= Math.max(1, Math.ceil(Math.min(old.length, fresh.length) / 2));
  if (byNumber) {
    for (const [no, i] of newNos) {
      const o = oldNos.get(no);
      if (o === undefined) continue;
      takes[i] = old[o].page;
      used.add(o);
    }
    // A sheet with no number (a cover) goes to the one in its place, if that
    // has none either and the sets are the same length up to there.
    fresh.forEach((s, i) => {
      if (s.no || takes[i] !== null || i >= old.length || used.has(i) || old[i].sheet.no) return;
      takes[i] = old[i].page;
      used.add(i);
    });
  } else {
    fresh.forEach((_, i) => {
      if (i >= old.length) return;
      takes[i] = old[i].page;
      used.add(i);
    });
  }
  const sizeOf = new Map(old.map((o) => [o.page, o.sheet]));
  const resized = fresh.flatMap((s, i) => {
    const page = takes[i];
    const was = page === null ? undefined : sizeOf.get(page);
    return page !== null && was && (Math.abs(was.w - s.w) > was.w * 0.01 || Math.abs(was.h - s.h) > was.h * 0.01) ? [page] : [];
  });
  return { takes, stay: old.filter((_, i) => !used.has(i)).map((o) => o.page), resized, byNumber };
}

/** The project's PDFs once `fresh` has taken over from `oldKey`. */
export function applySwap(files: PlanFile[], oldKey: string, fresh: { key: string; name: string }, plan: SwapPlan, next: number): { files: PlanFile[]; added: number[]; nextPage: number } {
  const added: number[] = [];
  const pairs = plan.takes.map((page, i): [number, number] => {
    if (page !== null) return [page, i + 1];
    added.push(next);
    return [next++, i + 1];
  });
  const stay = new Set(plan.stay);
  const out = files.flatMap((f) => {
    if (f.key !== oldKey) return [f];
    const left = f.runs.flatMap(([first, from, count]) => Array.from({ length: count }, (_, i): [number, number] => [first + i, from + i])).filter(([page]) => stay.has(page));
    const now: PlanFile = { ...fresh, runs: toRuns(pairs) };
    return left.length ? [now, { ...f, runs: toRuns(left) }] : [now];
  });
  return { files: out, added, nextPage: next };
}
