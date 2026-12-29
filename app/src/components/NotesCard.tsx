import { useEffect, useRef, useState } from 'react';
import { MOST_LETTERS, NOTE_COLORS, type NoteColor, type PlanNote, type PlanNotes } from '../measure/notes';
import { useMovable } from '../useMovable';

const COLORS = Object.keys(NOTE_COLORS) as NoteColor[];

export function ColorChips(props: { value: NoteColor; onPick(c: NoteColor): void }) {
  return (
    <div className="note-colors" role="group" aria-label="Colour">
      {COLORS.map((c) => (
        <button key={c} type="button" className={c === props.value ? 'on' : ''} aria-pressed={c === props.value} title={NOTE_COLORS[c].name} aria-label={NOTE_COLORS[c].name} style={{ background: NOTE_COLORS[c].line }} onClick={() => props.onPick(c)} />
      ))}
    </div>
  );
}

/** Beside the plan while writing on it: the colour, and every note there is. */
export default function NotesCard(props: {
  notes: PlanNotes;
  pages: number[];
  page: number;
  color: NoteColor;
  shown: boolean;
  labelOf(n: number): string;
  onColor(c: NoteColor): void;
  onShown(on: boolean): void;
  onGo(page: number, n: PlanNote): void;
  onDone(): void;
}) {
  const movable = useMovable<HTMLDivElement>('card');
  const pages = props.pages.filter((n) => props.notes[n]?.length);
  return (
    <div className="qa-card notes-card movable" ref={movable} role="region" aria-label="Notes and highlights">
      <div className="qa-title">Notes and highlights</div>
      <div className="count-help">Click the plan to write a note. Drag to highlight. Drag a note to move it. They’re never measured or priced.</div>
      <ColorChips value={props.color} onPick={props.onColor} />
      {pages.length > 0 && (
        <>
          <label className="find-whole">
            <input type="checkbox" checked={props.shown} onChange={(e) => props.onShown(e.target.checked)} />
            Show them on the plan
          </label>
          <ul className="ch-sheets">
            {pages.map((p) => (
              <li key={p}>
                <div className="find-sheet">
                  <span>{props.labelOf(p)}</span>
                  <span className="we-dim">{props.notes[p].length}</span>
                </div>
                {props.notes[p].map((n) => (
                  <button key={n.id} className="find-hit note-row" onClick={() => props.onGo(p, n)}>
                    <span className="note-dot" style={{ background: NOTE_COLORS[n.color].line }} />
                    {n.text.trim() || <span className="we-dim">{n.w ? 'Highlight' : 'New note'}</span>}
                  </button>
                ))}
              </li>
            ))}
          </ul>
        </>
      )}
      <div className="modal-actions">
        <button className="tool go-button" onClick={props.onDone}>
          Done
        </button>
      </div>
    </div>
  );
}

/** Writing one, right where it is. */
export function NoteEditor(props: { note: PlanNote; x: number; y: number; onDraft(change: { text: string; color: NoteColor }): void; onDone(): void; onDelete(): void; onClose(): void }) {
  const movable = useMovable<HTMLDivElement>();
  const { note } = props;
  const [text, setText] = useState(note.text);
  const [color, setColor] = useState(note.color);
  const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    box.current?.focus();
    box.current?.setSelectionRange(box.current.value.length, box.current.value.length);
  }, []);
  const gone = useRef(false);
  const done = useRef(props.onDone);
  done.current = props.onDone;
  useEffect(
    () => () => {
      if (!gone.current) done.current();
    },
    [],
  );
  const write = (change: Partial<{ text: string; color: NoteColor }>) => {
    if (change.text !== undefined) setText(change.text);
    if (change.color) setColor(change.color);
    props.onDraft({ text, color, ...change });
  };
  return (
    <div
      ref={movable}
      className="opening-popover note-editor movable"
      role="dialog"
      aria-label="Note"
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return;
        e.preventDefault();
        e.stopPropagation();
        props.onClose();
      }}
      style={{ left: Math.max(8, Math.min(props.x, window.innerWidth - 300)), top: Math.max(8, Math.min(props.y, window.innerHeight - 320)) }}
    >
      <textarea
        ref={box}
        className="np-input"
        rows={4}
        maxLength={MOST_LETTERS}
        aria-label="Note text"
        placeholder={note.w ? 'Write something about it (optional)' : 'Write a note…'}
        value={text}
        onChange={(e) => write({ text: e.target.value })}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            e.stopPropagation();
            props.onClose();
          }
        }}
      />
      <ColorChips value={color} onPick={(c) => write({ color: c })} />
      <div className="note-acts">
        <button
          className="tool"
          onClick={() => {
            gone.current = true;
            props.onDelete();
          }}
        >
          Delete
        </button>
        <button className="tool go-button" onClick={props.onClose}>
          Done
        </button>
      </div>
      <p className="we-dim">Enter finishes. Shift + Enter starts a new line.</p>
    </div>
  );
}
