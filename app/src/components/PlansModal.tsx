import { useState } from 'react';
import { ModalShell } from './Modals';
import { pagesOf, type PlanFile, type SwapPlan } from '../pdf/planFiles';

/** The PDFs in this project: add, swap in a newer version, take out. */
export default function PlansModal(props: {
  files: PlanFile[];
  /** 0-based pages in use. */
  shown: number[];
  countOn(pages: number[]): number;
  onAdd(): void;
  onSwap(key: string): void;
  onChanges(key: string): void;
  onRemove(key: string): void;
  onNewProject(): void;
  onClose(): void;
}) {
  const [removing, setRemoving] = useState<string | null>(null);
  return (
    <ModalShell title="Plans in this project" onCancel={props.onClose}>
      <ul className="plans-list">
        {props.files.map((f) => {
          const pages = pagesOf(f);
          const inUse = pages.filter((n) => props.shown.includes(n - 1)).length;
          const measured = props.countOn(pages);
          return (
            <li key={f.key} className="plans-row">
              <div className="plans-what">
                <strong title={f.name}>{f.name}</strong>
                <span>
                  {inUse === pages.length ? `${pages.length} ${pages.length === 1 ? 'page' : 'pages'}` : `${inUse} of ${pages.length} pages in use`}
                  {measured > 0 && ` · ${measured} measured`}
                </span>
              </div>
              {removing === f.key ? (
                <div className="plans-sure" role="alert">
                  <span>
                    Take it out{measured > 0 ? `, with the ${measured} ${measured === 1 ? 'thing' : 'things'} measured on it` : ''}? This can’t be undone.
                  </span>
                  <button className="tool" onClick={() => setRemoving(null)}>
                    Keep it
                  </button>
                  <button className="tool danger-button" onClick={() => props.onRemove(f.key)}>
                    Take it out
                  </button>
                </div>
              ) : (
                <div className="plans-do">
                  {f.was && (
                    <button className="tool" onClick={() => props.onChanges(f.key)} title={`Against ${f.was.name}`}>
                      What changed…
                    </button>
                  )}
                  <button className="tool" onClick={() => props.onSwap(f.key)} title="The architect sent a new version: keep your scales and measurements">
                    Swap for a newer version
                  </button>
                  {props.files.length > 1 && (
                    <button className="tool" aria-label={`Take out ${f.name}`} onClick={() => setRemoving(f.key)}>
                      Take out
                    </button>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <p className="modal-text">You can also drop PDFs onto the plan.</p>
      <div className="modal-actions">
        <button className="tool" onClick={props.onClose}>
          Close
        </button>
        <button className="tool" onClick={props.onNewProject}>
          Start a new project
        </button>
        <button className="tool go-button" onClick={props.onAdd}>
          Add PDFs
        </button>
      </div>
    </ModalShell>
  );
}

/** PDFs were dropped on an open plan: what are they? */
export function DroppedModal(props: {
  dropped: File[];
  project: string;
  files: PlanFile[];
  onAdd(): void;
  onSwap(key: string): void;
  onNewProject(): void;
  onClose(): void;
}) {
  const one = props.dropped.length === 1;
  const [key, setKey] = useState(props.files[0].key);
  return (
    <ModalShell title={one ? props.dropped[0].name : `${props.dropped.length} PDFs`} onCancel={props.onClose}>
      <p className="modal-text">What should happen with {one ? 'this PDF' : 'these PDFs'}?</p>
      <div className="action-sheet-buttons">
        <button className="tool go-button action-big" onClick={props.onAdd}>
          Add to “{props.project}”
        </button>
        {one && (
          <button className="tool action-big" onClick={() => props.onSwap(key)}>
            It’s a newer version{props.files.length === 1 ? ' of this plan' : ''}
          </button>
        )}
        {one && props.files.length > 1 && (
          <label className="np-field">
            <span>The one it replaces</span>
            <select className="np-input" aria-label="Newer version of" value={key} onChange={(e) => setKey(e.target.value)}>
              {props.files.map((f) => (
                <option key={f.key} value={f.key}>
                  {f.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <button className="tool action-big" onClick={props.onNewProject}>
          Start a new project
        </button>
      </div>
      <div className="modal-actions">
        <button className="tool" onClick={props.onClose}>
          Cancel
        </button>
      </div>
    </ModalShell>
  );
}

const some = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** What swapping in the newer version will do, before it does it. */
export function SwapModal(props: { oldName: string; newName: string; plan: SwapPlan; labelOf(page: number): string; measuredOn(pages: number[]): number; onSwap(): void; onClose(): void }) {
  const { takes, stay, resized, byNumber } = props.plan;
  const matched = takes.filter((n) => n !== null).length;
  const added = takes.length - matched;
  const list = (pages: number[]) => pages.slice(0, 6).map(props.labelOf).join(', ') + (pages.length > 6 ? ` and ${pages.length - 6} more` : '');
  const kept = props.measuredOn(takes.filter((n) => n !== null));
  return (
    <ModalShell title="Swap in the newer version?" onCancel={props.onClose}>
      <p className="modal-text">
        <strong>{props.newName}</strong> takes the place of <strong>{props.oldName}</strong>.
      </p>
      <ul className="swap-points">
        {matched > 0 && (
          <li>
            {some(matched, 'sheet lines', 'sheets line')} up {byNumber ? 'by sheet number' : 'in page order'}.{kept > 0 && ` Your scales and ${some(kept, 'measurement', 'measurements')} stay on ${matched === 1 ? 'it' : 'them'}.`}
          </li>
        )}
        {added > 0 && <li>{some(added, 'new sheet is', 'new sheets are')} added.</li>}
        {stay.length > 0 && (
          <li>
            {some(stay.length, 'sheet isn’t', 'sheets aren’t')} in the newer version and {stay.length === 1 ? 'stays' : 'stay'} from the old one: {list(stay)}.
          </li>
        )}
        {resized.length > 0 && <li className="swap-warn">Another page size, so set the scale again on: {list(resized)}.</li>}
      </ul>
      <p className="modal-text">Measurements stay where you drew them. Next you’ll see what changed on the drawings, and which of your measurements are there.</p>
      <div className="modal-actions">
        <button className="tool" onClick={props.onClose}>
          Cancel
        </button>
        <button className="tool go-button" onClick={props.onSwap}>
          Swap it in
        </button>
      </div>
    </ModalShell>
  );
}
