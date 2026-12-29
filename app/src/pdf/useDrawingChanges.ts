import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { openPdf, type LoadedPlan, type OpenPdf } from './pdfDocument';
import { compareSheets, type ChangesPicture, type SheetChanges } from './planChanges';
import { locate, pagesOf } from './planFiles';
import { loadPdfBytes } from './projectStore';

export interface SeenChanges extends SheetChanges {
  /** Spots ticked off, by their place in `spots`. */
  seen: number[];
  /** The measurements were moved along with the drawing. */
  moved?: boolean;
}
/** By PDF, then by project page. */
type Saved = Record<string, Record<string, SeenChanges>>;

const rowKey = (projectId: string) => `pt:v1:changes:${projectId}`;
function load(projectId: string): Saved {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(rowKey(projectId)) ?? '{}');
    return v && typeof v === 'object' ? (v as Saved) : {};
  } catch {
    return {};
  }
}

/** Compares a PDF that was swapped in with the one it took over from: the
 *  sheet on screen first, then the rest. What's found is kept. */
export function useDrawingChanges(o: { projectId: string | null; plan: LoadedPlan | null; fileKey: string | null; pageNum: number }) {
  const { projectId, plan, fileKey, pageNum } = o;
  const file = plan?.files.find((f) => f.key === fileKey) ?? null;
  const was = file?.was ?? null;
  const [saved, setSaved] = useState<Saved>({});
  const [old, setOld] = useState<OpenPdf | null>(null);
  const [failed, setFailed] = useState(false);
  const [picture, setPicture] = useState<{ page: number; drawn: ChangesPicture } | null>(null);
  const savedRef = useRef(saved);

  useEffect(() => {
    savedRef.current = projectId ? load(projectId) : {};
    setSaved(savedRef.current);
  }, [projectId, fileKey]);

  const put = useCallback(
    (page: number, c: SeenChanges) => {
      if (!projectId || !fileKey || !plan) return;
      const here = Object.fromEntries(Object.entries(savedRef.current).filter(([k]) => plan.files.some((f) => f.key === k)));
      savedRef.current = { ...here, [fileKey]: { ...here[fileKey], [page]: c } };
      setSaved(savedRef.current);
      try {
        localStorage.setItem(rowKey(projectId), JSON.stringify(savedRef.current));
      } catch {
        // Full: it's found again next time.
      }
    },
    [projectId, fileKey, plan],
  );

  // The old PDF, while its changes are on screen.
  useEffect(() => {
    setOld(null);
    setFailed(false);
    if (!was) return;
    let gone = false;
    let doc: OpenPdf | null = null;
    void loadPdfBytes(was.key)
      .then((bytes) => (bytes ? openPdf(was.name, bytes) : Promise.reject(new Error('missing'))))
      .then((d) => {
        doc = d;
        if (gone) void d.doc.destroy();
        else setOld(d);
      })
      .catch((err) => {
        console.error(err);
        if (!gone) setFailed(true);
      });
    return () => {
      gone = true;
      void doc?.doc.destroy();
    };
  }, [was]);

  const pages = useMemo(() => (was && file ? pagesOf(file).filter((n) => locate([was], n)) : []), [was, file]);

  useEffect(() => {
    if (!old || !was || !plan || !fileKey) return;
    let stop = false;
    const run = async () => {
      const mine = () => savedRef.current[fileKey] ?? {};
      const first = pages.includes(pageNum) ? [pageNum] : [];
      if (!first.length) setPicture(null);
      for (const n of [...first, ...pages.filter((p) => p !== pageNum)]) {
        if (stop) return;
        // The sheet on screen is drawn again for its picture.
        if (n !== pageNum && mine()[n]) continue;
        try {
          const [oldPage, newPage] = [await old.doc.getPage(locate([was], n)!.at), await plan.doc.getPage(n)];
          const got = await compareSheets(oldPage, newPage, () => stop).finally(() => {
            // A big set would fill the memory. (The viewer still needs the
            // sheet on screen, and lets go of it itself.)
            oldPage.cleanup();
            if (n !== pageNum) newPage.cleanup();
          });
          if (stop || !got) return;
          if (n === pageNum) setPicture({ page: n, drawn: got.picture });
          const before = mine()[n];
          if (!before) put(n, { ...got.changes, seen: [] });
        } catch (err) {
          if (stop) return;
          console.error(err);
          if (!mine()[n]) put(n, { dx: 0, dy: 0, spots: [], all: true, seen: [] });
        }
        await new Promise((r) => setTimeout(r, 30));
      }
    };
    void run();
    return () => {
      stop = true;
    };
  }, [old, was, plan, fileKey, pages, pageNum, put]);

  const sheets = (fileKey && saved[fileKey]) || {};
  return {
    file,
    was,
    failed,
    /** Sheets both versions have, in order. */
    pages,
    sheets,
    left: pages.filter((n) => !sheets[n]).length,
    picture: picture?.page === pageNum ? picture.drawn : null,
    put,
  };
}
