import { useEscape } from '../useEscape';
import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { PlanDoc } from '../pdf/pdfDocument';
import { pagesOf, type PlanFile } from '../pdf/planFiles';
import { sheetOf } from '../pdf/sheetNumbers';

/**
 * Page picker: thumbnail grid of every page with checkboxes. Thumbnails
 * render lazily (only when scrolled into view, a few at a time) so 150-page
 * sets stay fast. Selection is a set of ORIGINAL page indices (0-based).
 * With several PDFs, each has its own heading.
 */
export default function PagePickerModal(props: {
  doc: PlanDoc;
  files: PlanFile[];
  /** Page names given in the app, by page number. */
  names?: Record<number, { label?: string }>;
  /** A line to show first (this PDF is already in a project). */
  notice?: ReactNode;
  initial: Set<number>;
  title: string;
  confirmLabel: string;
  onConfirm(pages: number[]): void;
  onCancel(): void;
}) {
  useEscape(props.onCancel);
  const [selected, setSelected] = useState<Set<number>>(new Set(props.initial));
  const groups = useMemo(() => props.files.map((f) => ({ key: f.key, name: f.name, pages: pagesOf(f) })), [props.files]);
  const order = useMemo(() => groups.flatMap((g) => g.pages.map((n) => n - 1)), [groups]);
  const numPages = order.length;
  const [sheetNos, setSheetNos] = useState<Record<number, string>>({});
  const lastClick = useRef<number | null>(null);
  const thumbsRef = useRef(new Map<number, string>());
  const [, setThumbVersion] = useState(0);
  const gridRef = useRef<HTMLDivElement>(null);

  // Lazy thumbnail rendering: only cards in view, 3 at a time, and no more
  // once this closes (on a scan they would hold up the plan itself).
  useEffect(() => {
    const grid = gridRef.current;
    if (!grid) return;
    let closed = false;
    const asked = new Set<number>();
    const waiting: [number, HTMLImageElement][] = [];
    const running = new Set<{ cancel(): void }>();
    let busy = 0;
    const renderThumb = async (pageIdx: number, img: HTMLImageElement) => {
      try {
        const page = await props.doc.getPage(pageIdx + 1);
        if (closed) return;
        void sheetOf(props.doc, pageIdx + 1).then(
          (s) => !closed && s.no && setSheetNos((m) => ({ ...m, [pageIdx]: s.no! })),
          () => {},
        );
        const vp0 = page.getViewport({ scale: 1 });
        const scale = 180 / vp0.width;
        const canvas = document.createElement('canvas');
        canvas.width = 180;
        canvas.height = Math.round(vp0.height * scale);
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        const task = page.render({
          canvasContext: ctx,
          viewport: page.getViewport({ scale }),
          background: '#ffffff',
        });
        running.add(task);
        try {
          await task.promise;
        } finally {
          running.delete(task);
        }
        thumbsRef.current.set(pageIdx, canvas.toDataURL('image/png'));
        img.src = thumbsRef.current.get(pageIdx)!;
        setThumbVersion((v) => v + 1);
        // pdf.js keeps every rendered page's operator list until cleanup();
        // across a whole set of thumbnails that was ~35 MB held for nothing.
        page.cleanup();
      } catch {
        /* thumb just stays blank */
      }
    };
    const next = () => {
      while (!closed && busy < 3 && waiting.length) {
        const [idx, img] = waiting.shift()!;
        busy++;
        void renderThumb(idx, img).finally(() => {
          busy--;
          next();
        });
      }
    };

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const img = entry.target as HTMLImageElement;
          const idx = parseInt(img.dataset.page ?? '', 10);
          if (Number.isNaN(idx) || asked.has(idx) || thumbsRef.current.has(idx)) continue;
          asked.add(idx);
          waiting.push([idx, img]);
        }
        next();
      },
      { root: grid, rootMargin: '200px' },
    );
    const imgs = grid.querySelectorAll('img[data-page]');
    imgs.forEach((img) => observer.observe(img));
    return () => {
      closed = true;
      observer.disconnect();
      running.forEach((t) => t.cancel());
    };
  }, [props.doc, numPages]);

  // Shift-click does the same to every page since the last one clicked.
  const toggle = (i: number, range: boolean) => {
    const from = range && lastClick.current !== null ? order.indexOf(lastClick.current) : -1;
    const to = order.indexOf(i);
    const run = from === -1 ? [i] : order.slice(Math.min(from, to), Math.max(from, to) + 1);
    lastClick.current = i;
    setSelected((prev) => {
      const next = new Set(prev);
      const on = !prev.has(i);
      for (const n of run) {
        if (on) next.add(n);
        else next.delete(n);
      }
      return next;
    });
  };

  const sorted = order.filter((i) => selected.has(i));
  const setAll = (pages: number[], on: boolean) =>
    setSelected((prev) => {
      const next = new Set(prev);
      for (const n of pages) {
        if (on) next.add(n - 1);
        else next.delete(n - 1);
      }
      return next;
    });

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && props.onCancel()}>
      <div className="modal picker-modal">
        <div className="modal-title">{props.title}</div>
        {props.notice}
        <p className="modal-text">
          Pick the pages you'll measure on — the rest stay out of the way. You can change this later. Shift-click picks a whole run of pages.
        </p>
        <div className="picker-links">
          <button className="unit-switch" onClick={() => setSelected(new Set(order))}>
            Select all
          </button>
          <button className="unit-switch" onClick={() => setSelected(new Set())}>
            Select none
          </button>
        </div>
        <div className="picker-grid" ref={gridRef}>
          {groups.map((g) => (
            <Fragment key={g.key}>
              {groups.length > 1 && (
                <div className="picker-group">
                  <strong title={g.name}>{g.name}</strong>
                  <button className="unit-switch" onClick={() => setAll(g.pages, true)}>
                    All {g.pages.length}
                  </button>
                  <button className="unit-switch" onClick={() => setAll(g.pages, false)}>
                    None
                  </button>
                </div>
              )}
              {g.pages.map((n) => {
                const i = n - 1;
                const name = props.names?.[n]?.label?.trim() || sheetNos[i];
                return (
                  <button
                    key={i}
                    className={`picker-card ${selected.has(i) ? 'selected' : ''}`}
                    aria-pressed={selected.has(i)}
                    onClick={(e) => toggle(i, e.shiftKey)}
                  >
                    <img data-page={i} alt="" />
                    <span className="picker-check">{selected.has(i) ? '✓' : ''}</span>
                    <span className="picker-num" title={name}>
                      Page {n}
                      {name && <> · {name}</>}
                    </span>
                  </button>
                );
              })}
            </Fragment>
          ))}
        </div>
        <div className="modal-actions picker-footer">
          <button className="tool" onClick={props.onCancel}>
            Cancel
          </button>
          <button
            className="tool go-button"
            disabled={selected.size === 0}
            onClick={() => props.onConfirm(sorted)}
          >
            {props.confirmLabel.replace('{n}', String(selected.size)).replace('{total}', String(numPages))}
          </button>
        </div>
      </div>
    </div>
  );
}
