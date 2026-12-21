import { useEffect, useState } from 'react';
import type { CountAs, CountMeasurement } from '../measure/measureStore';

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
  onRename(label: string): void;
  onCountAs(as: CountAs): void;
  onStricter(): void;
  onLooser(): void;
  onDelete(): void;
  onDone(): void;
}) {
  const c = props.count;
  const [name, setName] = useState(c?.label ?? '');
  useEffect(() => setName(c?.label ?? ''), [c?.id, c?.label]);

  if (!c) {
    return (
      <div className="qa-card count-card">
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
    <div className="qa-card count-card">
      <div className="qa-title">
        Count <span className="count-total">{props.busy ? 'Counting…' : `${c.points.length} found`}</span>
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
      <div className="modal-actions">
        <button className="tool" onClick={props.onDelete}>Delete count</button>
        <button className="tool go-button" onClick={props.onDone}>Done</button>
      </div>
    </div>
  );
}
