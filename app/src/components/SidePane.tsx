import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Viewer, { MAX_ZOOM, MIN_ZOOM } from './Viewer';
import { isSharedKey } from './sideWindow';
import type { LoadedPlan } from '../pdf/pdfDocument';
import type { PageRotation } from '../measure/pageProps';
import type { ViewTransform } from '../types';

/** What's beside the plan: the sheet you're on with nothing drawn on it, or
 *  another sheet. */
export type Beside = 'same' | number;

interface Props {
  plan: LoadedPlan;
  pageNum: number;
  what: Beside;
  pages: number[];
  labelOf(page: number): string;
  rotationOf(page: number): PageRotation;
  /** The plan's own view: the clean copy moves with it. */
  view: ViewTransform;
  onMove(v: ViewTransform): void;
  dark: boolean;
  spaceDown: boolean;
  viewLocked: boolean;
  onLockedNudge(): void;
  onWhat(what: Beside): void;
  onClose(): void;
  /** Its own window, when it isn't beside the plan. */
  win: Window | null;
  /** Into its own window, or back beside the plan. */
  onMoveOut(): void;
}

interface Size {
  w: number;
  h: number;
}

/** The view that shows, in a window of size `to`, what `v` shows in one of
 *  size `from`: the same middle, and all of it in sight. */
function fitted(v: ViewTransform, from: Size, to: Size, back = false): ViewTransform {
  if (!from.w || !from.h || !to.w || !to.h) return v;
  const [own, main] = back ? [from, to] : [to, from];
  const k = Math.min(own.w / main.w, own.h / main.h);
  const zoom = back ? Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, v.zoom / k)) : v.zoom * k;
  return { zoom, panX: to.w / 2 - ((from.w / 2 - v.panX) / v.zoom) * zoom, panY: to.h / 2 - ((from.h / 2 - v.panY) / v.zoom) * zoom };
}

const mainViewer = () => document.querySelector<HTMLElement>('.viewer-wrap .viewer');
const sizeOf = (e: Element | null | undefined): Size => ({ w: e?.clientWidth ?? 0, h: e?.clientHeight ?? 0 });

const nothing = () => {};

/** A second sheet beside the plan, or in its own window, to look at: nothing is
 *  measured on it. */
export default function SidePane(props: Props) {
  const { what, pageNum, win } = props;
  const same = what === 'same';
  const page = same ? pageNum : what;
  const [own, setOwn] = useState<ViewTransform>({ zoom: 1, panX: 0, panY: 0 });
  const ref = useRef<HTMLDivElement>(null);
  const dot = useRef<HTMLDivElement>(null);
  const winDot = useRef<HTMLDivElement>(null);
  /** In its own window it's another size: how big both are. */
  const [sizes, setSizes] = useState<{ main: Size; own: Size }>({ main: { w: 0, h: 0 }, own: { w: 0, h: 0 } });
  useLayoutEffect(() => {
    const [a, b] = [mainViewer(), ref.current];
    if (!win || !a || !b) return;
    const read = () => setSizes({ main: sizeOf(a), own: sizeOf(b) });
    read();
    const [ra, rb] = [new ResizeObserver(read), new (win as Window & typeof globalThis).ResizeObserver(read)];
    ra.observe(a);
    rb.observe(b);
    return () => {
      ra.disconnect();
      rb.disconnect();
    };
  }, [win]);

  // Its window: the app's colours, its own title, and the keys they share.
  useEffect(() => {
    if (win) win.document.documentElement.dataset.theme = props.dark ? 'dark' : 'light';
  }, [win, props.dark]);
  const title = `${props.labelOf(page)} · second sheet`;
  useEffect(() => {
    if (win) win.document.title = title;
  }, [win, title]);
  // The installed app draws the window's own bar; a browser has one already.
  const bridge = win ? window.painttakeoff?.sideWindow : undefined;
  const [frame, setFrame] = useState({ full: false, monitors: 1 });
  const isFull = useRef(false);
  isFull.current = frame.full;
  useEffect(() => {
    if (!bridge) return;
    bridge.onState(setFrame);
    return () => bridge.onState(null);
  }, [bridge]);
  const now = useRef(props);
  now.current = props;
  useEffect(() => {
    if (!win) return;
    const key = (e: KeyboardEvent) => {
      const bar = window.painttakeoff?.sideWindow;
      if (bar && (e.key === 'F11' || (e.key === 'Escape' && isFull.current))) {
        e.preventDefault();
        if (!e.repeat) bar.act('full');
        return;
      }
      if (win.document.activeElement?.tagName === 'SELECT') return;
      if (e.key.toLowerCase() === 'b' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if (e.shiftKey) now.current.onMoveOut();
        else now.current.onClose();
      } else if (isSharedKey(e, now.current.what === 'same')) {
        e.preventDefault();
        window.dispatchEvent(new KeyboardEvent('keydown', { key: e.key, code: e.code, shiftKey: e.shiftKey, cancelable: true }));
      }
    };
    win.addEventListener('keydown', key);
    return () => win.removeEventListener('keydown', key);
  }, [win]);

  // Where the mouse is on one copy, shown on the other.
  useEffect(() => {
    const [a, b] = [mainViewer(), ref.current];
    const [da, db] = [dot.current, winDot.current];
    if (!win || !same || !a || !b || !da || !db) return;
    const watch = (from: HTMLElement, to: HTMLElement, d: HTMLElement, within: HTMLElement) => {
      const hide = () => (d.style.display = 'none');
      const move = (e: PointerEvent) => {
        const [f, t, r] = [from.getBoundingClientRect(), to.getBoundingClientRect(), within.getBoundingClientRect()];
        const k = Math.min(b.clientWidth / a.clientWidth, b.clientHeight / a.clientHeight);
        const s = to === b ? k : 1 / k;
        const x = (e.clientX - f.left - f.width / 2) * s + t.width / 2;
        const y = (e.clientY - f.top - f.height / 2) * s + t.height / 2;
        if (x < 0 || y < 0 || x > t.width || y > t.height) return hide();
        d.style.display = 'block';
        d.style.transform = `translate(${t.left - r.left + x}px, ${t.top - r.top + y}px)`;
      };
      from.addEventListener('pointermove', move);
      from.addEventListener('pointerleave', hide);
      return () => {
        hide();
        from.removeEventListener('pointermove', move);
        from.removeEventListener('pointerleave', hide);
      };
    };
    const offs = [watch(a, b, db, b), watch(b, a, da, da.parentElement ?? a)];
    return () => offs.forEach((off) => off());
  }, [win, same]);
  useEffect(() => {
    if (win) return;
    const row = ref.current?.parentElement;
    const d = dot.current;
    if (!same || !row || !d) return;
    const hide = () => (d.style.display = 'none');
    const move = (e: PointerEvent) => {
      const on = e.target instanceof Element ? e.target.closest('.viewer') : null;
      const other = on && [...row.querySelectorAll('.viewer')].find((v) => v !== on);
      if (!on || !other) return hide();
      const a = on.getBoundingClientRect();
      const b = other.getBoundingClientRect();
      const x = e.clientX - a.left;
      if (x > b.width) return hide();
      const r = row.getBoundingClientRect();
      d.style.display = 'block';
      d.style.transform = `translate(${b.left - r.left + x}px, ${b.top - r.top + e.clientY - a.top}px)`;
    };
    row.addEventListener('pointermove', move);
    row.addEventListener('pointerleave', hide);
    return () => {
      hide();
      row.removeEventListener('pointermove', move);
      row.removeEventListener('pointerleave', hide);
    };
  }, [same, win]);

  const pane = (
    <div className={win ? 'side-pane alone' : 'side-pane'} ref={ref} role="region" aria-label="Second sheet">
      <Viewer
        key={same ? 'same' : `own:${page}`}
        plan={props.plan}
        pageNum={page}
        view={!same ? own : win ? fitted(props.view, sizes.main, sizes.own) : props.view}
        onViewChange={!same ? setOwn : win ? (v) => props.onMove(fitted(v, sizeOf(ref.current), sizeOf(mainViewer()), true)) : props.onMove}
        follow={same}
        mode="pan"
        spaceDown={props.spaceDown}
        viewLocked={same && props.viewLocked}
        onLockedNudge={props.onLockedNudge}
        dark={props.dark}
        pointsPerMeter={null}
        units="imperial"
        measurements={EMPTY}
        selectedId={null}
        showNamesOnPlan={false}
        measureKind="wall"
        rotation={props.rotationOf(page)}
        dimHighlight={null}
        areaOverlays={EMPTY}
        qaDrawing={false}
        onTwoPoints={nothing}
        onFirstPointPlaced={nothing}
        onCancelIntent={nothing}
        onFinishMeasurement={nothing}
        onFinishCutoutPolygon={nothing}
        onLiveMeasure={nothing}
        onSelect={nothing}
        onDeleteMeasurement={nothing}
        onQuickAreaClick={nothing}
        onOpeningClick={nothing}
        resetSignal={0}
        finishSignal={0}
        chainUndoSignal={0}
      />
      <div className="side-bar">
        <select
          className="preset-select"
          aria-label={win ? 'Sheet in this window' : 'Sheet beside the plan'}
          value={same ? 'same' : String(what)}
          onChange={(e) => {
            props.onWhat(e.target.value === 'same' ? 'same' : Number(e.target.value));
            e.target.blur(); // or the arrow keys keep changing it
          }}
        >
          <option value="same">This sheet, with nothing on it</option>
          {props.pages.filter((n) => n !== pageNum || n === what).map((n) => (
            <option key={n} value={n}>
              {props.labelOf(n)}
            </option>
          ))}
        </select>
        <button
          className="tool"
          onClick={props.onMoveOut}
          title={win ? 'Close this window and show the sheet beside the plan (Shift+B)' : 'Open it in a window you can put on another monitor (Shift+B)'}
        >
          {win ? 'Put it beside the plan' : 'Own window'}
        </button>
        {!win && (
          <button className="tool" onClick={props.onClose} aria-label="Close the second sheet" title="Close (B)">
            ×
          </button>
        )}
      </div>
      {win && <div className="side-dot" ref={winDot} aria-hidden />}
    </div>
  );
  return (
    <>
      {!win
        ? pane
        : createPortal(
            <div className="side-window">
              {bridge && (
                <div className="titlebar">
                  <span className="side-title">{title}</span>
                  <div className="tb-drag" />
                  {frame.monitors > 1 && (
                    <button className="tb-report" onClick={() => bridge.act('next')} title="Move this window to your next monitor">
                      Next monitor
                    </button>
                  )}
                  <div className="tb-buttons">
                    <button className="win-btn" onClick={() => bridge.act('minimize')} title="Minimize" aria-label="Minimize">
                      <svg width="12" height="12" viewBox="0 0 12 12">
                        <line x1="1" y1="6" x2="11" y2="6" stroke="currentColor" strokeWidth="1.2" />
                      </svg>
                    </button>
                    <button
                      className="win-btn"
                      onClick={() => bridge.act('full')}
                      title={frame.full ? 'Leave full screen (Esc)' : 'Full screen (F11)'}
                      aria-label={frame.full ? 'Leave full screen' : 'Full screen'}
                    >
                      <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.2">
                        <path d={frame.full ? 'M4 1v3H1M8 1v3h3M4 11V8H1M8 11V8h3' : 'M1 4V1h3M8 1h3v3M1 8v3h3M8 11h3V8'} />
                      </svg>
                    </button>
                    <button className="win-btn close" onClick={props.onClose} title="Close" aria-label="Close this window">
                      <svg width="12" height="12" viewBox="0 0 12 12">
                        <path d="M1 1l10 10M11 1L1 11" stroke="currentColor" strokeWidth="1.2" />
                      </svg>
                    </button>
                  </div>
                </div>
              )}
              {pane}
            </div>,
            win.document.body,
          )}
      <div className="side-dot" ref={dot} aria-hidden />
    </>
  );
}
const EMPTY: never[] = [];
