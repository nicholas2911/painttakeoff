import type { Spot } from '../pdf/planChanges';
import type { SeenChanges } from '../pdf/useDrawingChanges';
import { useMovable } from '../useMovable';

const KIND = { new: 'Added', gone: 'Taken out', both: 'Changed' } as const;
const quoted = (words: string[]) => words.map((s) => `“${s}”`).join(', ');

function What({ spot }: { spot: Spot }) {
  const { was, now } = spot;
  return (
    <>
      <strong>{KIND[spot.kind]}</strong>
      {was.length > 0 && now.length > 0 ? ` ${quoted(was)} is now ${quoted(now)}` : was.length > 0 ? `, was ${quoted(was)}` : now.length > 0 ? ` ${quoted(now)}` : ''}
    </>
  );
}

const about = (points: number) => `${(Math.round((points / 72) * 10) / 10).toString()} in`;
const way = (dx: number, dy: number) =>
  [Math.abs(dx) >= 2 && `${about(Math.abs(dx))} to the ${dx > 0 ? 'right' : 'left'}`, Math.abs(dy) >= 2 && `${about(Math.abs(dy))} ${dy > 0 ? 'down' : 'up'}`].filter(Boolean).join(' and ');

/** What's different in the newer version, sheet by sheet and spot by spot. */
export default function ChangesCard(props: {
  newName: string;
  oldName: string;
  pages: number[];
  sheets: Record<string, SeenChanges>;
  left: number;
  failed: boolean;
  page: number;
  labelOf(n: number): string;
  /** Names of what's measured at a spot of this sheet. */
  measuredAt(spot: Spot): string[];
  measured: number;
  onSheet(n: number): void;
  onSpot(i: number): void;
  onSeen(i: number, on: boolean): void;
  onMove(back: boolean): void;
  onClose(): void;
}) {
  const movable = useMovable<HTMLDivElement>('changes');
  const { sheets, pages, page } = props;
  const sits = (s: SeenChanges) => (Math.hypot(s.dx, s.dy) >= 2 ? way(s.dx, s.dy) : '');
  const changed = pages.filter((n) => sheets[n] && (sheets[n].spots.length > 0 || sheets[n].all || sheets[n].resized || sits(sheets[n])));
  const same = pages.filter((n) => sheets[n] && !changed.includes(n)).length;
  const here = sheets[page];
  const moved = here && !here.resized ? sits(here) : '';
  return (
    <div className="qa-card changes-card movable" ref={movable} role="region" aria-label="What changed">
      <div className="qa-title">What changed</div>
      <div className="count-help">
        {props.newName} against {props.oldName}. <span className="ch-gone">Red</span> is gone, <span className="ch-new">blue</span> is new.
      </div>
      {props.failed && <p className="np-hint">The old version isn’t on this computer any more, so there’s nothing to compare with.</p>}
      {!props.failed && props.left > 0 && (
        <p className="we-dim" role="status">
          Comparing… {pages.length - props.left} of {pages.length} {pages.length === 1 ? 'sheet' : 'sheets'} done
        </p>
      )}
      {!props.failed && props.left === 0 && changed.length === 0 && <p>Nothing changed on the {pages.length === 1 ? 'sheet' : 'sheets'} both versions have.</p>}
      <ul className="ch-sheets">
        {changed.map((n) => {
          const s = sheets[n];
          const todo = s.spots.length - s.seen.length;
          return (
            <li key={n}>
              <button className={`ch-sheet ${n === page ? 'on' : ''}`} aria-current={n === page} onClick={() => props.onSheet(n)}>
                <span>{props.labelOf(n)}</span>
                <span className="we-dim">{s.all ? 'nearly all of it' : !s.spots.length ? (s.resized ? 'another paper size' : 'moved on the paper') : todo === 0 ? '✓ looked at' : `${todo} ${todo === 1 ? 'place' : 'places'}`}</span>
              </button>
              {n === page && (
                <>
                  {s.all && <p className="we-dim">Nearly everything is different. It may be a scan, or another drawing: look it over yourself.</p>}
                  {s.resized && <p className="we-dim">This version is printed at another size, so what you measured on the old one doesn’t fit it any more. Set the scale again and measure this sheet again.</p>}
                  {moved && (
                    <div className="ch-moved">
                      The drawing sits {moved} from where it was.
                      {props.measured > 0 && (
                        <button className="unit-switch" onClick={() => props.onMove(!!s.moved)}>
                          {s.moved ? 'Put my measurements back' : `Move my ${props.measured === 1 ? 'measurement' : `${props.measured} measurements`} with it`}
                        </button>
                      )}
                    </div>
                  )}
                  <ol className="ch-spots">
                    {s.spots.map((spot, i) => {
                      const on = s.resized ? [] : props.measuredAt(spot);
                      return (
                        <li key={i} className={s.seen.includes(i) ? 'seen' : ''}>
                          <input type="checkbox" checked={s.seen.includes(i)} aria-label={`Looked at ${i + 1}`} title="Looked at" onChange={(e) => props.onSeen(i, e.target.checked)} />
                          <button onClick={() => props.onSpot(i)} title="Show it">
                            <span>
                              {i + 1}. <What spot={spot} />
                            </span>
                            {on.length > 0 && (
                              <span className="ch-measured">
                                You measured here: {on.slice(0, 4).join(', ')}
                                {on.length > 4 && ` and ${on.length - 4} more`}
                              </span>
                            )}
                          </button>
                        </li>
                      );
                    })}
                  </ol>
                </>
              )}
            </li>
          );
        })}
      </ul>
      {same > 0 && (
        <p className="we-dim">
          {same} {same === 1 ? 'sheet is' : 'sheets are'} the same.
        </p>
      )}
      <div className="modal-actions">
        <button className="tool" onClick={props.onClose}>
          Close
        </button>
      </div>
    </div>
  );
}
