import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { CountAs, Measurement } from '../measure/measureStore';
import { choiceName, choiceOf, choicesFor, type MeasureChoice } from '../measure/choices';
import { activeTool } from '../tools/registry';

interface Props {
  m: Measurement;
  /** The window it opens in, when that's the list's own. */
  win: Window | null;
  /** Where the menu opens (client px). */
  x: number;
  y: number;
  /** Walls and rooms on the page an opening can come off. */
  rooms: { id: string; label: string }[];
  onRename(label: string): void;
  /** Trade tools' own menu items; `act` runs a choice and closes the menu. */
  extra?(act: (f: () => void) => () => void): React.ReactNode;
  onSetPurpose(purpose: MeasureChoice): void;
  onSetSides(sides: 1 | 2): void;
  onToggleWalls(): void;
  onSetAssign(roomId: string | null): void;
  onSetCountAs(c: CountAs): void;
  /** The project's units (apartments), when it has any, and picking one:
   *  null = by the boxes drawn, 'none' = in no unit. */
  units: readonly { id: string; name: string }[];
  onSetUnit(id: string | null): void;
  onZoomTo(): void;
  onDelete(): void;
  onClose(): void;
}

const KIND_NAME: Record<Measurement['kind'], string> = {
  length: 'Wall',
  area: 'Room',
  ceiling: 'Ceiling',
  opening: 'Opening',
  count: 'Count',
};

/** Right-click menu for one measurement (on the plan or in the list). */
export default function MeasureMenu(props: Props) {
  const { m } = props;
  const ref = useRef<HTMLDivElement>(null);
  const [name, setName] = useState(m.label);
  const [pos, setPos] = useState({ x: props.x, y: props.y });

  const win = props.win ?? window;
  // Keep the menu on screen.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    setPos({
      x: Math.max(4, Math.min(props.x, win.innerWidth - r.width - 4)),
      y: Math.max(4, Math.min(props.y, win.innerHeight - r.height - 4)),
    });
  }, [props.x, props.y, win]);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) props.onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        props.onClose();
      }
    };
    win.addEventListener('mousedown', onDown, true);
    win.addEventListener('keydown', onKey, true);
    win.addEventListener('wheel', props.onClose, { passive: true });
    return () => {
      win.removeEventListener('mousedown', onDown, true);
      win.removeEventListener('keydown', onKey, true);
      win.removeEventListener('wheel', props.onClose);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const commitName = () => {
    const v = name.trim();
    if (v && v !== m.label) props.onRename(v);
  };
  // The name saves on its own (Enter or leaving the box); actions don't
  // re-save it, so two edits never race on the same page list.
  const act = (f: () => void) => () => {
    f();
    props.onClose();
  };
  const choice = choiceOf(m);
  const kindName = choice ? choiceName(choice) : KIND_NAME[m.kind];
  // What a run or a drawn shape can be priced as.
  const choices: MeasureChoice[] = choicesFor(m);

  const menu = (
    <div
      ref={ref}
      className="measure-menu"
      role="menu"
      style={{ left: pos.x, top: pos.y }}
      onContextMenu={(e) => e.preventDefault()}
    >
      <div className="mm-head">{kindName}</div>
      <input
        className="mm-name"
        aria-label="Name"
        value={name}
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            commitName();
            props.onClose();
          }
        }}
        onBlur={commitName}
      />
      {choices.length > 0 && (
        <>
          <div className="mm-label">Priced as</div>
          <div className="mm-chips" data-testid="mm-priced-as">
            {choices.map((c) => (
              <button key={c} className={choice === c ? 'on' : ''} onClick={act(() => choice !== c && props.onSetPurpose(c))}>
                {choiceName(c)}
              </button>
            ))}
          </div>
        </>
      )}
      {m.kind === 'length' && (m.purpose ?? 'wall') === 'wall' && (
        <button role="menuitem" onClick={act(() => props.onSetSides(m.sides === 2 ? 1 : 2))}>
          {activeTool().id === 'paint'
            ? m.sides === 2
              ? 'Paint one side only'
              : 'Paint both sides (× 2)'
            : m.sides === 2
              ? 'One side only'
              : 'Both sides (× 2)'}
        </button>
      )}
      {m.kind === 'area' && (
        <button role="menuitem" title="For a room whose walls you also drew with Wall" onClick={act(props.onToggleWalls)}>
          {m.wallsOff ? 'Count this room’s walls again' : 'Walls drawn separately: don’t count them here'}
        </button>
      )}
      {props.extra?.(act)}
      {props.units.length > 0 && !(m.kind === 'opening' && m.assignedTo) && (
        <>
          <div className="mm-label">Unit</div>
          <div className="mm-chips" data-testid="mm-unit">
            <button className={!m.unit ? 'on' : ''} title="In a unit when it’s inside the box drawn around it" onClick={act(() => props.onSetUnit(null))}>
              By its place
            </button>
            {props.units.map((u) => (
              <button key={u.id} className={m.unit === u.id ? 'on' : ''} onClick={act(() => props.onSetUnit(u.id))}>
                {u.name}
              </button>
            ))}
            <button className={m.unit === 'none' ? 'on' : ''} onClick={act(() => props.onSetUnit('none'))}>
              None
            </button>
          </div>
        </>
      )}
      {m.kind === 'opening' && (
        <>
          <div className="mm-label">Comes off</div>
          <select
            className="mm-select"
            aria-label="Comes off"
            value={m.assignedTo ?? ''}
            onChange={(e) => {
              props.onSetAssign(e.target.value || null);
              props.onClose();
            }}
          >
            <option value="">Whole page</option>
            {props.rooms.map((r) => (
              <option key={r.id} value={r.id}>
                {r.label}
              </option>
            ))}
          </select>
        </>
      )}
      {m.kind === 'count' && !activeTool().ownCounts && (
        <>
          <div className="mm-label">Priced as</div>
          <div className="mm-chips">
            {(['door', 'window', 'none'] as CountAs[]).map((c) => (
              <button key={c} className={m.countAs === c ? 'on' : ''} onClick={act(() => props.onSetCountAs(c))}>
                {c === 'none' ? 'Tally only' : c === 'door' ? 'Doors' : 'Windows'}
              </button>
            ))}
          </div>
        </>
      )}
      <div className="mm-sep" />
      <button role="menuitem" onClick={act(props.onZoomTo)}>
        Zoom to it
      </button>
      <button role="menuitem" className="mm-danger" onClick={act(props.onDelete)}>
        Delete
      </button>
    </div>
  );
  return props.win ? createPortal(menu, props.win.document.body) : menu;
}
