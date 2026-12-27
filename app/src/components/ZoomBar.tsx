import { useEffect, useRef, useState } from 'react';
import { FitIcon, LockIcon, UnlockIcon, ZoomInIcon, ZoomOutIcon } from './icons';

/** Zoom, lock and fit, in the bar under the plan. */
export default function ZoomBar(props: {
  ready: boolean;
  zoom: number;
  onZoomIn(): void;
  onZoomOut(): void;
  onFitWidth(): void;
  onFitPage(): void;
  onRotatePage(): void;
  viewLocked?: boolean;
  onToggleViewLock?(): void;
}) {
  const [fitOpen, setFitOpen] = useState(false);
  const fitRef = useRef<HTMLDivElement>(null);
  // Esc or a click anywhere else closes the menu.
  useEffect(() => {
    if (!fitOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setFitOpen(false);
    const onDown = (e: MouseEvent) => !fitRef.current?.contains(e.target as Node) && setFitOpen(false);
    window.addEventListener('keydown', onKey);
    window.addEventListener('mousedown', onDown);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mousedown', onDown);
    };
  }, [fitOpen]);

  return (
    <div className="zoom-cluster">
      <button className="tool" disabled={!props.ready} onClick={props.onZoomOut} title="Zoom out (−)" aria-label="Zoom out">
        <ZoomOutIcon />
      </button>
      <span className="zoom-pct">{props.ready ? `${Math.round(props.zoom * 100)}%` : '—'}</span>
      <button className="tool" disabled={!props.ready} onClick={props.onZoomIn} title="Zoom in (+)" aria-label="Zoom in">
        <ZoomInIcon />
      </button>
      <button
        className={`tool${props.viewLocked ? ' active lock-on' : ''}`}
        disabled={!props.ready}
        onClick={props.onToggleViewLock}
        aria-pressed={!!props.viewLocked}
        aria-label={props.viewLocked ? 'Unlock the page' : 'Lock the page'}
        title={
          props.viewLocked
            ? 'Page locked: scrolling and dragging won’t move it. Click to unlock (L)'
            : 'Lock the page so scrolling or dragging can’t move or zoom it (L)'
        }
      >
        {props.viewLocked ? <LockIcon /> : <UnlockIcon />}
      </button>
      <div className="fit-wrap" ref={fitRef}>
        <button
          className="tool"
          disabled={!props.ready}
          onClick={() => setFitOpen((v) => !v)}
          title="Fit the page on screen"
        >
          <FitIcon /> Fit ▾
        </button>
        {fitOpen && (
          <div className="fit-menu">
            <button
              onClick={() => {
                setFitOpen(false);
                props.onFitPage();
              }}
            >
              See whole page
            </button>
            <button
              onClick={() => {
                setFitOpen(false);
                props.onFitWidth();
              }}
            >
              Fit width
            </button>
            <button
              onClick={() => {
                setFitOpen(false);
                props.onRotatePage();
              }}
            >
              Rotate page 90°
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
