import { useMovable } from '../useMovable';

/** Shown while drawing on the scratch overlay. */
export default function OverlayBar(props: { opacity: number; onOpacity(v: number): void; onExit(): void }) {
  const movable = useMovable<HTMLDivElement>('overlay');
  return (
    <div className="scratch-banner movable" ref={movable}>
      <span>Scratch overlay — drawing here never counts toward this page's total.</span>
      <label className="scratch-opacity">
        Opacity
        <input type="range" min={0.1} max={1} step={0.05} value={props.opacity} onChange={(e) => props.onOpacity(parseFloat(e.target.value))} />
      </label>
      <button className="tool" onClick={props.onExit}>
        Exit overlay
      </button>
    </div>
  );
}
