import type { PlanNote } from '../measure/notes';
import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import type { PDFPageProxy, RenderTask } from 'pdfjs-dist';
import type { LoadedPlan } from '../pdf/pdfDocument';
import {
  PageRenderCache,
  isRenderingCancelled,
  rectContains,
  renderPageRegion,
  type PageRect,
  type RenderedRegion,
} from '../pdf/pageRenderer';
import type { PagePoint, ToolMode, ViewTransform } from '../types';
import type { UnitSystem } from '../measure/units';
import Overlay, { type AreaOverlay, type LiveMeasure } from './Overlay';
import type { PageRotation } from '../measure/pageProps';
import type { Measurement } from '../measure/measureStore';

export interface PageRaster {
  canvas: HTMLCanvasElement;
  /** Page points per raster pixel. */
  pointsPerPixel: number;
  /** Full page size in page space (PDF points). */
  pageW: number;
  pageH: number;
}

export interface ViewerHandle {
  fitWidth(): void;
  fitPage(): void;
  zoomBy(factor: number): void;
  /** Full-page raster at a working resolution (for Quick Area flood fill). */
  getPageRaster(maxDim?: number): Promise<PageRaster | null>;
  /** Page size in page points (original orientation), or null. */
  pageSize(): { w: number; h: number } | null;
  /** The page that is loaded: after a page change, the last one for a moment. */
  loadedPage(): number;
  /** Look at a place, as if the user had moved there. */
  moveTo(v: ViewTransform): void;
  /** A small picture of this page, once all of it is on screen. */
  snapshot(pageNum: number, width: number): string | null;
}

interface ViewerProps {
  plan: LoadedPlan | null;
  pageNum: number;
  view: ViewTransform;
  onViewChange(v: ViewTransform): void;
  /** Move the plan by (dx, dy) screen px from whatever the view is now
   *  (an updater, so it can't undo a view change still on its way). */
  onPanBy?(dx: number, dy: number): void;
  mode: ToolMode;
  spaceDown: boolean;
  dark: boolean;
  /** Page view locked: wheel, trackpad and drag don't pan or zoom. */
  viewLocked?: boolean;
  /** Someone tried to move a locked page. */
  onLockedNudge?(): void;
  pointsPerMeter: number | null;
  units: UnitSystem;
  measurements: Measurement[];
  /** Dimmed, non-interactive measurements rendered underneath — the real
   *  layer, shown while the scratch overlay is active. */
  backgroundMeasurements?: Measurement[];
  backgroundOpacity?: number;
  selectedId: string | null;
  showNamesOnPlan: boolean;
  /** Kind being measured — colors the in-progress chain. */
  measureKind: 'wall' | 'trim' | 'ceiling';
  /** User rotation (clockwise degrees) — the viewer works in rotated space;
   *  measurements stay in original page space (the Overlay transforms). */
  rotation: PageRotation;
  /** The page's saved picture, shown until the page itself is drawn. */
  poster?: string;
  /** Pages likely to be opened next: drawn ahead while nothing else happens. */
  nextPages?: { page: number; rotation: PageRotation }[];
  /** Highlight box around dimension text read off the plan (page space). */
  dimHighlight: { x: number; y: number; w: number; h: number } | null;
  areaOverlays: AreaOverlay[];
  qaDrawing: boolean;
  onTwoPoints(kind: 'calibrate' | 'axisCheck', p1: PagePoint, p2: PagePoint): void;
  onProbeDimension?(p: PagePoint): Promise<boolean>;
  onFirstPointPlaced(): void;
  onCancelIntent(): void;
  onFinishMeasurement(points: PagePoint[]): void;
  onFinishCutoutPolygon(points: PagePoint[]): void;
  onLiveMeasure(info: LiveMeasure | null): void;
  onSelect(id: string | null): void;
  onMeasureMenu?(id: string, clientX: number, clientY: number): void;
  onDeleteMeasurement(id: string): void;
  onQuickAreaClick(p: PagePoint): void;
  onOpeningClick(p: PagePoint, shown: PagePoint): void;
  countColor?(m: Measurement): string | undefined;
  onCountBox?(a: PagePoint, b: PagePoint): void;
  onCountClick?(p: PagePoint, tolPage: number): void;
  /** Notes and highlights on this sheet. */
  notes?: PlanNote[];
  noteOpen?: string | null;
  /** note mode: a click, a box dragged, a note dragged somewhere else. */
  onNoteClick?(p: PagePoint): void;
  onNoteBox?(a: PagePoint, b: PagePoint): void;
  onNoteMove?(id: string, dx: number, dy: number): void;
  /** A note was clicked, in any mode that picks things. */
  onNoteOpen?(id: string): void;
  /** Sheet numbers on the drawing that lead to their sheet. */
  links?: { x: number; y: number; w: number; h: number; no: string }[];
  onLink?(i: number): void;
  /** A copy that moves with another viewer: `view` is that one's, and moves
   *  asked for here go to it, so it never fits or centres itself. */
  follow?: boolean;
  /** There's a second sheet beside this one. */
  split?: boolean;
  /** Words that were searched for. */
  finds?: { x: number; y: number; w: number; h: number; on: boolean }[];
  scaleAreas?: { id: string; x: number; y: number; w: number; h: number; label: string; color?: string }[];
  pointsPerMeterAt?(p: PagePoint): number | null;
  onScaleAreaBox?(a: PagePoint, b: PagePoint): void;
  resetSignal: number;
  finishSignal: number;
  chainUndoSignal: number;
}

export const MIN_ZOOM = 0.05;
export const MAX_ZOOM = 16;
/** Max device pixels for one rendered region (visible window + margin). */
const PIXEL_BUDGET = 36_000_000;
const MARGIN = 0.35; // extra rendered beyond each visible edge (fraction)
const OVERPAN = 80; // px the page may be dragged past the container edge

const Viewer = forwardRef<ViewerHandle, ViewerProps>(function Viewer(props, ref) {
  const { plan, pageNum, view, onViewChange, rotation, follow } = props;
  const containerRef = useRef<HTMLDivElement>(null);
  const layerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [pageDims, setPageDims] = useState({ w: 0, h: 0 }); // page space (pt), rotated
  const [baseDims, setBaseDims] = useState({ w: 0, h: 0 }); // original (unrotated) page space
  const [committedZoom, setCommittedZoom] = useState(1);
  const pageRef = useRef<PDFPageProxy | null>(null);
  /** The page number `pageRef` holds: until a new page has loaded, that is
   *  still the last one, and must not be drawn under the new number. */
  const pageLoaded = useRef(0);
  /** What is on the canvas (page and turn). */
  const shownKey = useRef('');
  const [drawn, setDrawn] = useState('');
  const renderInfo = useRef<RenderedRegion | null>(null);
  const renderSeq = useRef(0);
  const taskSlot = useRef<RenderTask | null>(null);
  const cache = useRef(new PageRenderCache());
  const renderTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const viewRef = useRef(view);
  viewRef.current = view;
  const onPanByRef = useRef(props.onPanBy);
  onPanByRef.current = props.onPanBy;
  // Where the viewer's top edge was: a bar above it growing or shrinking
  // (step bar, offers) moves it, and the plan must not move with it.
  const topRef = useRef<number | null>(null);
  const dimsRef = useRef(pageDims);
  dimsRef.current = pageDims;
  const baseDimsRef = useRef(baseDims);
  baseDimsRef.current = baseDims;
  const sizeRef = useRef(size);
  sizeRef.current = size;

  // ---------- view helpers ----------
  const clampPan = useCallback((v: ViewTransform): ViewTransform => {
    const dims = dimsRef.current;
    const s = sizeRef.current;
    if (dims.w === 0 || s.w === 0) return v;
    const pw = dims.w * v.zoom;
    const ph = dims.h * v.zoom;
    let { panX, panY } = v;
    if (pw <= s.w) panX = (s.w - pw) / 2;
    else panX = Math.min(OVERPAN, Math.max(s.w - pw - OVERPAN, panX));
    if (ph <= s.h) panY = (s.h - ph) / 2;
    else panY = Math.min(OVERPAN, Math.max(s.h - ph - OVERPAN, panY));
    return { ...v, panX, panY };
  }, []);

  const applyView = useCallback(
    (v: ViewTransform) => {
      // Any user-driven camera change ends the initial fit-page tracking.
      needsFitRef.current = false;
      onViewChange(follow ? v : clampPan(v));
    },
    [onViewChange, clampPan, follow],
  );

  const zoomAt = useCallback(
    (cx: number, cy: number, targetZoom: number) => {
      const cur = viewRef.current;
      const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, targetZoom));
      const k = zoom / cur.zoom;
      applyView({
        zoom,
        panX: cx - (cx - cur.panX) * k,
        panY: cy - (cy - cur.panY) * k,
      });
    },
    [applyView],
  );

  useImperativeHandle(ref, () => ({
    fitWidth() {
      const dims = dimsRef.current;
      const s = sizeRef.current;
      if (!dims.w || !s.w) return;
      const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, (s.w - 24) / dims.w));
      applyView({ zoom, panX: (s.w - dims.w * zoom) / 2, panY: 12 });
    },
    fitPage() {
      const dims = dimsRef.current;
      const s = sizeRef.current;
      if (!dims.w || !s.w) return;
      const zoom = Math.min(
        MAX_ZOOM,
        Math.max(MIN_ZOOM, Math.min((s.w - 24) / dims.w, (s.h - 24) / dims.h)),
      );
      applyView({
        zoom,
        panX: (s.w - dims.w * zoom) / 2,
        panY: (s.h - dims.h * zoom) / 2,
      });
    },
    zoomBy(factor: number) {
      const s = sizeRef.current;
      zoomAt(s.w / 2, s.h / 2, viewRef.current.zoom * factor);
    },
    async getPageRaster(maxDim = 1600) {
      const page = pageRef.current;
      const dims = baseDimsRef.current; // raster stays in ORIGINAL orientation
      if (!page || dims.w === 0) return null;
      if (rasterCache.current && rasterCache.current.page === pageRef.current) {
        return rasterCache.current.raster;
      }
      const scale = Math.min(maxDim / dims.w, maxDim / dims.h);
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(dims.w * scale));
      canvas.height = Math.max(1, Math.round(dims.h * scale));
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;
      await page.render({
        canvasContext: ctx,
        viewport: page.getViewport({ scale }), // inherent rotation only
        background: '#ffffff',
      }).promise;
      const raster = { canvas, pointsPerPixel: 1 / scale, pageW: dims.w, pageH: dims.h };
      rasterCache.current = { page, raster };
      return raster;
    },
    pageSize() {
      const dims = baseDimsRef.current;
      return pageRef.current && dims.w > 0 ? { w: dims.w, h: dims.h } : null;
    },
    loadedPage: () => pageLoaded.current,
    moveTo: applyView,
    snapshot(page: number, width: number) {
      const r = renderInfo.current;
      const dims = dimsRef.current;
      const key = `${planRef.current?.fingerprint}:${page}:r0`;
      // Only a whole page, the right way up: the picture is of the sheet.
      if (!r || shownKey.current !== key || r.qx > 0 || r.qy > 0 || r.qw < dims.w || r.qh < dims.h) return null;
      const c = document.createElement('canvas');
      c.width = width;
      c.height = Math.max(1, Math.round((dims.h / dims.w) * width));
      const ctx = c.getContext('2d');
      if (!ctx) return null;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(r.canvas, 0, 0, c.width, c.height);
      return c.toDataURL('image/jpeg', 0.7);
    },
  }));

  // Full-page raster cache for Quick Area (one entry, per page).
  const rasterCache = useRef<{ page: PDFPageProxy; raster: PageRaster } | null>(null);
  useEffect(() => {
    rasterCache.current = null;
  }, [plan, pageNum]);

  // ---------- container sizing ----------
  /** Keep the plan still on screen: shift the pan by however far the top
   *  edge moved (no clamping — a page that fits would re-centre and jump). */
  const followTop = useCallback((top: number) => {
    const dTop = topRef.current === null ? 0 : top - topRef.current;
    topRef.current = top;
    if (dTop !== 0 && !needsFitRef.current && dimsRef.current.w > 0) onPanByRef.current?.(0, -dTop);
  }, []);
  // The bars above come from the same render as this one, so shift with them
  // at once. Left to the observer, a click landing before it ran was read
  // against the old position and put a point in the wrong place.
  useLayoutEffect(() => {
    if (topRef.current !== null && containerRef.current) followTop(containerRef.current.getBoundingClientRect().top);
  });
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    // (The window it's in: the second sheet can have its own, on a monitor
    // with another sharpness.)
    const home = (el.ownerDocument.defaultView ?? window) as Window & typeof globalThis;
    let sharp = home.devicePixelRatio;
    const ro = new home.ResizeObserver(() => {
      if (home.devicePixelRatio !== sharp) {
        sharp = home.devicePixelRatio;
        cache.current.clear();
        renderInfo.current = null;
      }
      const r = el.getBoundingClientRect();
      setSize({ w: r.width, h: r.height });
      followTop(r.top);
    });
    ro.observe(el);
    const r = el.getBoundingClientRect();
    topRef.current = r.top;
    setSize({ w: r.width, h: r.height });
    return () => ro.disconnect();
  }, [followTop]);

  // ---------- page loading ----------
  useEffect(() => {
    let cancelled = false;
    if (!plan) {
      pageRef.current = null;
      pageLoaded.current = 0;
      setPageDims({ w: 0, h: 0 });
      return;
    }
    let loaded: PDFPageProxy | null = null;
    plan.doc.getPage(pageNum).then(
      (page) => {
        if (cancelled) return;
        loaded = page;
        pageRef.current = page;
        pageLoaded.current = pageNum;
        // Page space = inherent orientation + the user's rotation.
        const vp = page.getViewport({ scale: 1, rotation: (page.rotate + rotation) % 360 });
        setPageDims({ w: vp.width, h: vp.height });
        const base = page.getViewport({ scale: 1 });
        setBaseDims({ w: base.width, h: base.height });
      },
      (err) => console.error('Failed to load page', err),
    );
    return () => {
      cancelled = true;
      // Leaving this page: free pdf.js's cached drawing data for it. A
      // no-op (returns false) if a render is still in flight.
      try {
        loaded?.cleanup();
      } catch {
        /* document already closed (project switched) — nothing to free */
      }
    };
  }, [plan, pageNum, rotation]);

  // Rotation changes need fresh bitmaps (the cache is keyed per rotation too).
  useEffect(() => {
    cache.current.clear();
    renderInfo.current = null;
  }, [rotation]);

  // New document: clear bitmap cache, and remember to fit the whole page
  // once the page dimensions and container size are known (they arrive
  // asynchronously, after the plan itself).
  const planRef = useRef<LoadedPlan | null>(null);
  const needsFitRef = useRef(false);
  useEffect(() => {
    if (plan !== planRef.current) {
      planRef.current = plan;
      cache.current.clear();
      renderInfo.current = null;
      shownKey.current = '';
      setDrawn('');
      pageLoaded.current = 0; // the same page number, but of another plan
      needsFitRef.current = !follow;
    }
  }, [plan, follow]);

  // Camera placement: fit the whole page on document open; re-center on
  // page switch. needsFitRef stays set until the user moves the camera
  // themselves (applyView), so late layout shifts (toolbars/bars appearing,
  // window resizes) re-fit instead of leaving a wrongly-framed first page.
  const prevPageRef = useRef(pageNum);
  const prevRotRef = useRef(rotation);
  const prevDimsRef = useRef({ w: 0, h: 0 });
  useEffect(() => {
    if (pageDims.w === 0 || size.w === 0 || follow) return;
    if (plan && needsFitRef.current) {
      prevPageRef.current = pageNum;
      prevRotRef.current = rotation;
      prevDimsRef.current = pageDims;
      const zoom = Math.min(
        MAX_ZOOM,
        Math.max(MIN_ZOOM, Math.min((size.w - 24) / pageDims.w, (size.h - 24) / pageDims.h)),
      );
      onViewChange({
        zoom,
        panX: (size.w - pageDims.w * zoom) / 2,
        panY: (size.h - pageDims.h * zoom) / 2,
      });
    } else if (
      prevPageRef.current !== pageNum ||
      prevRotRef.current !== rotation ||
      prevDimsRef.current.w !== pageDims.w ||
      prevDimsRef.current.h !== pageDims.h
    ) {
      // Page switch or rotation: re-center (dims may have swapped — and they
      // arrive a frame after the rotation flips, so watch them too).
      prevPageRef.current = pageNum;
      prevRotRef.current = rotation;
      prevDimsRef.current = pageDims;
      const cur = viewRef.current;
      onViewChange(
        clampPan({
          zoom: cur.zoom,
          panX: (size.w - pageDims.w * cur.zoom) / 2,
          panY: 12,
        }),
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plan, pageNum, rotation, pageDims, size]);

  // A second sheet opened or closed beside this one: a page that was all in
  // view still is, and otherwise the middle of the view stays the middle.
  const resized = useRef(false);
  const wasSplit = useRef(props.split);
  const wasSize = useRef(size);
  useEffect(() => {
    if (wasSplit.current !== props.split) resized.current = true;
    wasSplit.current = props.split;
  }, [props.split]);
  useEffect(() => {
    const was = wasSize.current;
    wasSize.current = size;
    if (!resized.current || was.w === size.w || was.w === 0) return;
    resized.current = false;
    if (needsFitRef.current || pageDims.w === 0) return; // it's being fitted anyway
    const v = viewRef.current;
    // Or nearly all: the bars above grow a little as a job is worked on.
    if (pageDims.w * v.zoom <= was.w * 1.15 && pageDims.h * v.zoom <= size.h * 1.15) {
      const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.min((size.w - 24) / pageDims.w, (size.h - 24) / pageDims.h)));
      onViewChange({ zoom, panX: (size.w - pageDims.w * zoom) / 2, panY: (size.h - pageDims.h * zoom) / 2 });
    } else onViewChange(clampPan({ ...v, panX: v.panX + (size.w - was.w) / 2 }));
  }, [size, pageDims, onViewChange, clampPan]);

  // ---------- CSS transform (cheap, runs on every pan/zoom) ----------
  useEffect(() => {
    const layer = layerRef.current;
    if (!layer) return;
    const k = view.zoom / committedZoom;
    layer.style.transform = `translate3d(${view.panX}px, ${view.panY}px, 0) scale(${k})`;
  }, [view, committedZoom, pageDims]);

  // ---------- rendering ----------
  const visibleRect = useCallback((): PageRect => {
    const v = viewRef.current;
    const s = sizeRef.current;
    return {
      qx: -v.panX / v.zoom,
      qy: -v.panY / v.zoom,
      qw: s.w / v.zoom,
      qh: s.h / v.zoom,
    };
  }, []);

  const expandAndClamp = useCallback((r: PageRect, margin: number): PageRect => {
    const dims = dimsRef.current;
    let { qx, qy, qw, qh } = r;
    qx -= qw * margin;
    qy -= qh * margin;
    qw *= 1 + margin * 2;
    qh *= 1 + margin * 2;
    const x2 = Math.min(qx + qw, dims.w);
    const y2 = Math.min(qy + qh, dims.h);
    qx = Math.max(0, qx);
    qy = Math.max(0, qy);
    return { qx, qy, qw: Math.max(1, x2 - qx), qh: Math.max(1, y2 - qy) };
  }, []);

  const drawRegion = useCallback(
    (region: RenderedRegion, pageKey: string) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const dpr = canvas.ownerDocument.defaultView?.devicePixelRatio || 1;
      canvas.width = region.canvas.width;
      canvas.height = region.canvas.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(region.canvas, 0, 0);
      const cssScale = region.scale / dpr;
      canvas.style.left = `${region.qx * cssScale}px`;
      canvas.style.top = `${region.qy * cssScale}px`;
      canvas.style.width = `${region.qw * cssScale}px`;
      canvas.style.height = `${region.qh * cssScale}px`;
      renderInfo.current = region;
      shownKey.current = pageKey;
      setDrawn(pageKey);
      setCommittedZoom(cssScale);
    },
    [],
  );

  const doRender = useCallback(async () => {
    const page = pageRef.current;
    const currentPlan = planRef.current;
    if (!page || pageLoaded.current !== pageNum || !currentPlan || dimsRef.current.w === 0) return;
    const dpr = containerRef.current?.ownerDocument.defaultView?.devicePixelRatio || 1;
    const v = viewRef.current;

    let rect = expandAndClamp(visibleRect(), MARGIN);
    let scale = v.zoom * dpr;
    if (rect.qw * rect.qh * scale * scale > PIXEL_BUDGET) {
      rect = expandAndClamp(visibleRect(), 0);
      if (rect.qw * rect.qh * scale * scale > PIXEL_BUDGET) {
        scale = Math.sqrt(PIXEL_BUDGET / (rect.qw * rect.qh));
      }
    }

    const pageKey = `${currentPlan.fingerprint}:${pageNum}:r${rotation}`;
    let cached = cache.current.get(pageKey, scale, rect);
    if (!cached && ahead.current?.key === pageKey) {
      // Already being drawn ahead: let it finish rather than start over.
      const seq = ++renderSeq.current;
      await ahead.current.done;
      if (seq !== renderSeq.current) return;
      cached = cache.current.get(pageKey, scale, rect);
    }
    if (cached) {
      taskSlot.current?.cancel();
      renderSeq.current++;
      drawRegion(cached, pageKey);
      return;
    }
    ahead.current?.task?.cancel();

    taskSlot.current?.cancel();
    const mySeq = ++renderSeq.current;
    try {
      const { promise } = renderPageRegion(page, rect, scale, taskSlot, rotation);
      const region = await promise;
      if (mySeq !== renderSeq.current) return; // superseded while rendering
      cache.current.put(pageKey, region);
      drawRegion(region, pageKey);
    } catch (err) {
      if (!isRenderingCancelled(err)) console.error('Render failed', err);
    }
  }, [pageNum, rotation, visibleRect, expandAndClamp, drawRegion]);

  // ---------- drawing the next page ahead ----------
  const ahead = useRef<{ key: string; task: RenderTask | null; done: Promise<void> } | null>(null);
  const nextKey = (props.nextPages ?? []).map((n) => `${n.page}:${n.rotation}`).join();
  useEffect(() => {
    // Only once this page is up and has been left alone for a moment.
    if (!plan || !nextKey || drawn !== `${plan.fingerprint}:${pageNum}:r${rotation}`) return;
    let off = false;
    const stop = () => {
      off = true;
      ahead.current?.task?.cancel();
    };
    const draw = async (n: number, turn: PageRotation) => {
      const key = `${plan.fingerprint}:${n}:r${turn}`;
      const page = await plan.doc.getPage(n);
      if (off || pageLoaded.current === n) return;
      const vp = page.getViewport({ scale: 1, rotation: (page.rotate + turn) % 360 });
      const s = sizeRef.current;
      // Until the user zooms, each page is fitted; after that the zoom stays.
      const zoom = needsFitRef.current ? Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.min((s.w - 24) / vp.width, (s.h - 24) / vp.height))) : viewRef.current.zoom;
      const scale = zoom * (window.devicePixelRatio || 1);
      // What going to it will show: centred, from its top edge (see below).
      const want = { x: (s.w - vp.width * zoom) / 2, y: vp.height * zoom <= s.h ? (s.h - vp.height * zoom) / 2 : 12 };
      const w = s.w / zoom;
      const h = s.h / zoom;
      const x1 = Math.max(0, -want.x / zoom - w * MARGIN);
      const y1 = Math.max(0, -want.y / zoom - h * MARGIN);
      const rect = { qx: x1, qy: y1, qw: Math.min(vp.width, -want.x / zoom + w * (1 + MARGIN)) - x1, qh: Math.min(vp.height, -want.y / zoom + h * (1 + MARGIN)) - y1 };
      if (rect.qw * rect.qh * scale * scale > PIXEL_BUDGET / 2 || cache.current.get(key, scale, rect)) return;
      const slot: { current: RenderTask | null } = { current: null };
      const { promise, task } = renderPageRegion(page, rect, scale, slot, turn);
      const done = promise.then(
        (region) => {
          if (planRef.current === plan) cache.current.put(key, region);
        },
        () => {},
      );
      ahead.current = { key, task, done };
      await done;
      ahead.current = null;
      if (pageLoaded.current !== n) page.cleanup();
    };
    const timer = window.setTimeout(async () => {
      for (const part of nextKey.split(',')) {
        if (off) return;
        const [n, turn] = part.split(':').map(Number);
        await draw(n, turn as PageRotation).catch(() => {});
      }
    }, 350);
    // Working on the plan comes first.
    const el = containerRef.current;
    el?.addEventListener('pointerdown', stop);
    el?.addEventListener('wheel', stop, { passive: true });
    return () => {
      off = true;
      window.clearTimeout(timer);
      el?.removeEventListener('pointerdown', stop);
      el?.removeEventListener('wheel', stop);
    };
  }, [plan, pageNum, rotation, nextKey, drawn, size]);

  // Schedule renders: zoom changes settle after 160ms (crisp re-render on
  // zoom end), pans after 90ms, page changes immediately-ish.
  useEffect(() => {
    if (!plan || pageDims.w === 0 || size.w === 0) return;
    const cur = renderInfo.current;
    const zoomSettled =
      cur !== null && Math.abs(view.zoom - committedZoom) / committedZoom < 0.015;
    const isShown = shownKey.current === `${plan.fingerprint}:${pageNum}:r${rotation}`;
    // Already covered: all of the page that is in view has been drawn.
    if (cur && zoomSettled && isShown && rectContains(cur, expandAndClamp(visibleRect(), 0))) return;
    if (renderTimer.current) clearTimeout(renderTimer.current);
    // A new page goes up at once; moving and zooming settle first.
    const delay = !isShown ? 0 : zoomSettled ? 90 : 160;
    renderTimer.current = setTimeout(() => {
      void doRender();
    }, delay);
    return () => {
      if (renderTimer.current) clearTimeout(renderTimer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plan, pageNum, rotation, view, size, pageDims, committedZoom]);

  const lockedRef = useRef(false);
  lockedRef.current = !!props.viewLocked;
  const nudgeRef = useRef(props.onLockedNudge);
  nudgeRef.current = props.onLockedNudge;

  // ---------- wheel: zoom (cursor-centred) with Shift or Ctrl, else pan ----------
  // Shift + wheel / Shift + two-finger swipe zooms; a trackpad pinch arrives
  // as Ctrl + wheel. Windows turns Shift + wheel into a sideways scroll
  // (deltaX), so take whichever axis moved.
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!planRef.current) return;
      e.preventDefault();
      if (lockedRef.current) {
        nudgeRef.current?.();
        return;
      }
      const rect = el.getBoundingClientRect();
      const cx = e.clientX - rect.left;
      const cy = e.clientY - rect.top;
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? rect.height : 1;
      if (e.ctrlKey || e.metaKey || e.shiftKey) {
        const d = (Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX) * unit;
        const factor = Math.exp(-Math.max(-300, Math.min(300, d)) * 0.0022);
        zoomAt(cx, cy, viewRef.current.zoom * factor);
      } else {
        const cur = viewRef.current;
        applyView({ ...cur, panX: cur.panX - e.deltaX, panY: cur.panY - e.deltaY });
      }
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [zoomAt, applyView]);

  const onPanBy = useCallback(
    (dx: number, dy: number) => {
      if (lockedRef.current) {
        nudgeRef.current?.();
        return;
      }
      const cur = viewRef.current;
      applyView({ ...cur, panX: cur.panX + dx, panY: cur.panY + dy });
    },
    [applyView],
  );

  return (
    <div
      ref={containerRef}
      className="viewer"
      // Working on the plan ends the open-time fit: a bar changing height
      // mid-measurement must not re-zoom the page under the cursor.
      onPointerDownCapture={() => {
        needsFitRef.current = false;
      }}
    >
      {plan && (
        <div ref={layerRef} className="page-layer">
          <canvas ref={canvasRef} className="pdf-canvas" />
          {props.poster && !drawn && rotation === 0 && pageDims.w > 0 && (
            <img className="pdf-poster" src={props.poster} alt="" style={{ width: pageDims.w * committedZoom, height: pageDims.h * committedZoom }} />
          )}
        </div>
      )}
      {plan && (
        <Overlay
          view={view}
          size={size}
          mode={props.mode}
          spaceDown={props.spaceDown}
          dark={props.dark}
          pointsPerMeter={props.pointsPerMeter}
          units={props.units}
          measurements={props.measurements}
          backgroundMeasurements={props.backgroundMeasurements}
          backgroundOpacity={props.backgroundOpacity}
          selectedId={props.selectedId}
          showNamesOnPlan={props.showNamesOnPlan}
          measureKind={props.measureKind}
          rotation={props.rotation}
          dimHighlight={props.dimHighlight}
          basePageW={baseDims.w}
          basePageH={baseDims.h}
          areaOverlays={props.areaOverlays}
          qaDrawing={props.qaDrawing}
          onTwoPoints={props.onTwoPoints}
          onProbeDimension={props.onProbeDimension}
          onPanBy={onPanBy}
          onFirstPointPlaced={props.onFirstPointPlaced}
          onCancelIntent={props.onCancelIntent}
          onFinishMeasurement={props.onFinishMeasurement}
          onFinishCutoutPolygon={props.onFinishCutoutPolygon}
          onLiveMeasure={props.onLiveMeasure}
          onSelect={props.onSelect}
          onMeasureMenu={props.onMeasureMenu}
          onDeleteMeasurement={props.onDeleteMeasurement}
          onQuickAreaClick={props.onQuickAreaClick}
          onOpeningClick={props.onOpeningClick}
          countColor={props.countColor}
          onCountBox={props.onCountBox}
          onCountClick={props.onCountClick}
          notes={props.notes}
          noteOpen={props.noteOpen}
          onNoteClick={props.onNoteClick}
          onNoteBox={props.onNoteBox}
          onNoteMove={props.onNoteMove}
          onNoteOpen={props.onNoteOpen}
          finds={props.finds}
          links={props.links}
          onLink={props.onLink}
          scaleAreas={props.scaleAreas}
          pointsPerMeterAt={props.pointsPerMeterAt}
          onScaleAreaBox={props.onScaleAreaBox}
          resetSignal={props.resetSignal}
          finishSignal={props.finishSignal}
          chainUndoSignal={props.chainUndoSignal}
        />
      )}
    </div>
  );
});

export default Viewer;
