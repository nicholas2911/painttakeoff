import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { CountAs, Measurement } from '../measure/measureStore';
import type { PaintCode } from '../tools/paint/paintCodes';
import { CHOICE_NAME, choiceOf, type MeasureChoice } from '../tools/paint/exterior';

interface Props {
  m: Measurement;
  /** Where the menu opens (client px). */
  x: number;
  y: number;
  paintCodes: PaintCode[];
  /** Walls and rooms on the page an opening can come off. */
  rooms: { id: string; label: string }[];
  onRename(label: string): void;
  onSetPaintCode(codeId: string | null): void;
  onSetPurpose(purpose: MeasureChoice): void;
  onSetSides(sides: 1 | 2): void;
  onSetAssign(roomId: string | null): void;
  onSetCountAs(c: CountAs): void;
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

  // Keep the menu on screen.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    setPos({
      x: Math.max(4, Math.min(props.x, window.innerWidth - r.width - 4)),
      y: Math.max(4, Math.min(props.y, window.innerHeight - r.height - 4)),
    });
  }, [props.x, props.y]);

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
    window.addEventListener('mousedown', onDown, true);
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('wheel', props.onClose, { passive: true });
    return () => {
      window.removeEventListener('mousedown', onDown, true);
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('wheel', props.onClose);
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
  const kindName = choice ? CHOICE_NAME[choice] : KIND_NAME[m.kind];
  // What a run or a drawn shape can be priced as.
  const choices: MeasureChoice[] =
    m.kind === 'length' ? ['wall', 'trim', 'siding', 'fascia', 'soffit'] : m.kind === 'ceiling' ? ['ceiling', 'deck'] : [];
  const coded = m.kind === 'length' || m.kind === 'area' || m.kind === 'ceiling';
  const code = coded ? (m as { paintCode?: string }).paintCode ?? null : null;

  return (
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
                {CHOICE_NAME[c]}
              </button>
            ))}
          </div>
        </>
      )}
      {m.kind === 'length' && (m.purpose ?? 'wall') === 'wall' && (
        <button role="menuitem" onClick={act(() => props.onSetSides(m.sides === 2 ? 1 : 2))}>
          {m.sides === 2 ? 'Paint one side only' : 'Paint both sides (× 2)'}
        </button>
      )}
      {coded && props.paintCodes.length > 0 && (
        <>
          <div className="mm-label">Paint code</div>
          <div className="mm-chips">
            <button className={code === null ? 'on' : ''} onClick={act(() => props.onSetPaintCode(null))}>
              None
            </button>
            {props.paintCodes.map((c) => (
              <button
                key={c.id}
                className={code === c.id ? 'on' : ''}
                title={[c.product, c.colour].filter(Boolean).join(' · ')}
                onClick={act(() => props.onSetPaintCode(c.id))}
              >
                {c.code}
              </button>
            ))}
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
      {m.kind === 'count' && (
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
}
