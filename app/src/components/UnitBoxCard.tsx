import type { Unit } from '../areas';
import { useMovable } from '../useMovable';

/** Beside the plan while boxing a unit: what's inside its boxes is in it. */
export default function UnitBoxCard(props: { unit: Unit; page: number; labelOf(n: number): string; inside: number; onRemove(boxId: string): void; onDone(): void }) {
  const movable = useMovable<HTMLDivElement>('card');
  const { unit } = props;
  return (
    <div className="qa-card scale-area-card movable" ref={movable} role="region" aria-label="Box a unit">
      <div className="qa-title">Where {unit.name} is</div>
      <div className="count-help">
        Drag a box around one {unit.name}. What’s measured inside, now or later, is in it. Do it on each sheet that shows it,
        like the power plan.
      </div>
      {unit.boxes.map((b) => (
        <div key={b.id} className="unit-box-row">
          <span>{props.labelOf(b.page)}</span>
          <button className="unit-switch" onClick={() => props.onRemove(b.id)}>
            Remove
          </button>
        </div>
      ))}
      <p className="we-dim">{props.inside ? `${props.inside} measurement${props.inside === 1 ? '' : 's'} in it so far.` : 'Nothing in it yet.'}</p>
      <div className="modal-actions">
        <button className="tool go-button" onClick={props.onDone}>
          Done
        </button>
      </div>
    </div>
  );
}
