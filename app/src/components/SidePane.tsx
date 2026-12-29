import { useEffect, useRef, useState } from 'react';
import Viewer from './Viewer';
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
}

const nothing = () => {};

/** A second sheet beside the plan, to look at: nothing is measured on it. */
export default function SidePane(props: Props) {
  const { what, pageNum } = props;
  const same = what === 'same';
  const page = same ? pageNum : what;
  const [own, setOwn] = useState<ViewTransform>({ zoom: 1, panX: 0, panY: 0 });
  const ref = useRef<HTMLDivElement>(null);
  const dot = useRef<HTMLDivElement>(null);

  // Where the mouse is on one copy, shown on the other.
  useEffect(() => {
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
  }, [same]);

  return (
    <>
      <div className="side-pane" ref={ref} role="region" aria-label="Second sheet">
        <Viewer
          key={same ? 'same' : `own:${page}`}
          plan={props.plan}
          pageNum={page}
          view={same ? props.view : own}
          onViewChange={same ? props.onMove : setOwn}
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
            aria-label="Sheet beside the plan"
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
          <button className="tool" onClick={props.onClose} aria-label="Close the second sheet" title="Close (B)">
            ×
          </button>
        </div>
      </div>
      <div className="side-dot" ref={dot} aria-hidden />
    </>
  );
}
const EMPTY: never[] = [];
