import { useMovable } from '../useMovable';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { CountAs, CountMeasurement } from '../measure/measureStore';

interface Spot {
  x: number;
  y: number;
}

/** One kind of look-alike: its picture and how many there are. */
function Alike(props: { spots: Spot[]; busy: boolean; draw(at: Spot, canvas: HTMLCanvasElement): Promise<void>; onAdd(): void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const { spots, draw } = props;
  useEffect(() => {
    // A picture that can't be drawn leaves the number.
    if (canvas.current) draw(spots[0], canvas.current).catch(() => {});
  }, [spots, draw]);
  const n = spots.length;
  return (
    <button className="tool count-alike" onClick={props.onAdd} disabled={props.busy} title={`Count ${n === 1 ? 'this one' : `these ${n}`} too`}>
      <canvas ref={canvas} width={88} height={88} />
      <span>+{n}</span>
    </button>
  );
}

/** Count mode's side card for the selected symbol count. */
export default function CountCard(props: {
  count: CountMeasurement | null;
  busy: boolean;
  /** Stricter / Looser re-run the search (only right after a search). */
  canRetune: boolean;
  atStrictest: boolean;
  atLoosest: boolean;
  /** Doors already placed with the Openings tool on this page. */
  openingDoors: number;
  /** Price Book's Doors & frames switch. */
  pricingOn: boolean;
  /** The tab's tool prices counts as doors and windows (Paint). When it
   *  doesn't, the card leaves the pricing notes out. */
  toolPricesCounts?: boolean;
  /** A tool that prices counts its own way (Electrical): its picker, shown
   *  instead of doors and windows. */
  picker?: ReactNode;
  /** Other sheets of the project the same symbol can be looked for on
   *  (right after a search); 0 hides the button. */
  otherSheets: number;
  /** "Looking on sheet 3 of 10…" while it does. */
  progress: string | null;
  onOtherSheets(): void;
  /** Symbols nearly like this one, by kind (right after a search). */
  alike: Spot[][];
  drawAlike(at: Spot, canvas: HTMLCanvasElement): Promise<void>;
  onAddAlike(i: number): void;
  onAddAllAlike(): void;
  /** Copies left out: they're in another count already. */
  left: { n: number; name: string } | null;
  /** The sheet may show this floor twice: how many are on the drawing that was
   *  boxed. */
  twice: number | null;
  onOneDrawing(): void;
  onRename(label: string): void;
  onCountAs(as: CountAs): void;
  onStricter(): void;
  onLooser(): void;
  /** Drop every match but the boxed one. */
  onOnlyBoxed(): void;
  onDelete(): void;
  onDone(): void;
}) {
  const movable = useMovable<HTMLDivElement>('card');
  const c = props.count;
  const [name, setName] = useState(c?.label ?? '');
  useEffect(() => setName(c?.label ?? ''), [c?.id, c?.label]);

  if (!c) {
    return (
      <div className="qa-card count-card movable" ref={movable}>
        <div className="qa-title">Count</div>
        {props.busy ? (
          <div className="count-busy">Counting…</div>
        ) : (
          <div className="count-help">
            Drag a box around <strong>one</strong> symbol — a door tag, a light, an outlet — and I’ll find every copy
            on this page. Box just the symbol, not the walls around it.
          </div>
        )}
        <div className="modal-actions">
          <button className="tool" onClick={props.onDone}>Close</button>
        </div>
      </div>
    );
  }

  const commitName = () => {
    const t = name.trim();
    if (t && t !== c.label) props.onRename(t);
    else setName(c.label);
  };

  return (
    <div className="qa-card count-card movable" ref={movable}>
      <div className="qa-title">
        Count <span className="count-total">{props.busy && !props.progress ? 'Counting…' : `${c.points.length} found`}</span>
      </div>
      <label className="qa-row">
        <span>Name</span>
        <input
          className="qa-name"
          aria-label="Count name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onBlur={commitName}
          onKeyDown={(e) => {
            if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
          }}
        />
      </label>
      <div className="count-help">
        Click a marker to remove it · click a symbol it missed to add it.
      </div>
      {props.canRetune && (
        <div className="count-tune">
          <button className="tool" onClick={props.onStricter} disabled={props.busy || props.atStrictest} title="Fewer matches: only near-exact copies">
            Stricter
          </button>
          <button className="tool" onClick={props.onLooser} disabled={props.busy || props.atLoosest} title="More matches: allow copies with lines running through them">
            Looser
          </button>
        </div>
      )}
      {props.canRetune && c.points.length > 1 && (
        <button className="tool count-sheets" onClick={props.onOnlyBoxed} disabled={props.busy} title="Take off every match but the one you boxed. Then click the others yourself.">
          Keep only the one I boxed
        </button>
      )}
      {props.left && (
        <div className="count-help" role="status">
          Left out {props.left.n} already counted as “{props.left.name}”.
        </div>
      )}
      {props.twice !== null && (
        <div className="qa-printed off count-twice" role="status">
          <span>This sheet seems to show the same floor more than once. Count one drawing only, unless these are separate units.</span>
          <button className="tool" onClick={props.onOneDrawing} disabled={props.busy}>
            Only this drawing ({props.twice})
          </button>
        </div>
      )}
      {props.alike.length > 0 && (
        <div className="count-alikes">
          <div className="count-help">Nearly the same, not counted. Click one to add it:</div>
          <div className="count-alike-row">
            {props.alike.map((spots, i) => (
              <Alike key={`${spots[0].x},${spots[0].y}`} spots={spots} busy={props.busy} draw={props.drawAlike} onAdd={() => props.onAddAlike(i)} />
            ))}
          </div>
          {props.alike.length > 1 && (
            <button className="tool count-sheets" onClick={props.onAddAllAlike} disabled={props.busy}>
              Add all {props.alike.reduce((n, l) => n + l.length, 0)}
            </button>
          )}
        </div>
      )}
      {props.picker ?? (<>
      <label className="qa-row">
        <span>Count as</span>
        <select
          aria-label="Count as"
          value={c.countAs}
          onChange={(e) => props.onCountAs(e.target.value as CountAs)}
        >
          <option value="none">Just a tally</option>
          <option value="door">Doors &amp; frames</option>
          <option value="window">Window casings</option>
        </select>
      </label>
      {c.countAs === 'door' && props.openingDoors > 0 && props.toolPricesCounts !== false && (
        <div className="qa-printed off">
          <span>
            You also placed {props.openingDoors} door{props.openingDoors === 1 ? '' : 's'} with Openings on this page —
            both are priced, so don’t count the same doors twice.
          </span>
        </div>
      )}
      {c.countAs !== 'none' && !props.pricingOn && props.toolPricesCounts !== false && (
        <div className="qa-printed off">
          <span>Doors &amp; frames pricing is off — turn it on in the Price Book (or on the quote) to price these.</span>
        </div>
      )}
      </>)}
      {props.progress ? (
        <div className="count-help" role="status">{props.progress}</div>
      ) : (
        props.canRetune && props.otherSheets > 0 && (
          <button
            className="tool count-sheets"
            onClick={props.onOtherSheets}
            disabled={props.busy}
            title="Look for the same symbol on this project’s other sheets. Each gets its own count, named and priced like this one."
          >
            Find it on the other {props.otherSheets === 1 ? 'sheet' : `${props.otherSheets} sheets`}
          </button>
        )
      )}
      <div className="modal-actions">
        <button className="tool" onClick={props.onDelete}>Delete count</button>
        <button className="tool go-button" onClick={props.onDone}>Done</button>
      </div>
    </div>
  );
}
