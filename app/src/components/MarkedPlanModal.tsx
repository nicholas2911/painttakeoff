import { useRef, useState } from 'react';
import { useEscape } from '../useEscape';

/** Which sheets go in the marked-up PDF, and what shows on them. */
export default function MarkedPlanModal(props: {
  sheets: readonly { pageNum: number; label: string; count: number; notes: number }[];
  current: number;
  /** The trades in use; one or none = nothing to choose. */
  trades: readonly { id: string; name: string }[];
  /** Save it. `onSheet` is told each sheet as it starts; false stops. */
  onSave(pick: { pages: number[]; trade: string; names: boolean; notes: boolean }, onSheet: (n: number) => boolean): Promise<boolean>;
  onClose(): void;
}) {
  const [pages, setPages] = useState(() => new Set(props.sheets.map((s) => s.pageNum)));
  const [trade, setTrade] = useState('');
  const [names, setNames] = useState(true);
  // Off to begin with: a note may be for your eyes only.
  const [notes, setNotes] = useState(false);
  const anyNotes = props.sheets.some((s) => s.notes > 0);
  const sheets = props.sheets.filter((s) => s.count > 0 || (notes && s.notes > 0));
  const picked = sheets.filter((s) => pages.has(s.pageNum)).map((s) => s.pageNum);
  const [busy, setBusy] = useState(0);
  const stop = useRef(false);
  const close = () => {
    stop.current = true;
    props.onClose();
  };
  useEscape(close);
  const save = async () => {
    stop.current = false;
    setBusy(1);
    const done = await props.onSave({ pages: picked, trade, names, notes }, (n) => {
      setBusy(n);
      return !stop.current;
    });
    setBusy(0);
    if (done) props.onClose();
  };
  return (
    <div className="modal-backdrop">
      <div className="modal marked-modal" role="dialog" aria-label="Save marked-up plan">
        <h2>Save marked-up plan</h2>
        <p>
          A PDF of the drawing with what you measured coloured in, and a key underneath. No prices are on it, so it’s safe to
          send to a client or a crew.
        </p>
        {props.sheets.length === 0 || (sheets.length === 0 && !anyNotes) ? (
          <p className="prop-empty">Nothing is measured yet. Measure something first, then come back here.</p>
        ) : (
          <>
            {props.trades.length > 1 && (
              <label className="marked-row">
                Show
                <select aria-label="What to show" value={trade} onChange={(e) => setTrade(e.target.value)}>
                  <option value="">everything measured</option>
                  {props.trades.map((t) => (
                    <option key={t.id} value={t.id}>
                      only what {t.name} prices
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label className="marked-row">
              <input type="checkbox" checked={names} onChange={(e) => setNames(e.target.checked)} /> Show names beside the sizes
            </label>
            {anyNotes && (
              <label className="marked-row">
                <input type="checkbox" checked={notes} onChange={(e) => setNotes(e.target.checked)} /> Show your notes and highlights (read them over first)
              </label>
            )}
            <div className="marked-pages" role="group" aria-label="Sheets">
              {sheets.map((s) => (
                <label key={s.pageNum}>
                  <input
                    type="checkbox"
                    checked={pages.has(s.pageNum)}
                    onChange={(e) => {
                      const next = new Set(pages);
                      if (e.target.checked) next.add(s.pageNum);
                      else next.delete(s.pageNum);
                      setPages(next);
                    }}
                  />{' '}
                  {s.label}
                  {s.pageNum === props.current && ' (this page)'} <span className="we-dim">{s.count > 0 && `${s.count} marked`}
                    {notes && s.notes > 0 && `${s.count > 0 ? ', ' : ''}${s.notes} ${s.notes === 1 ? 'note' : 'notes'}`}
                  </span>
                </label>
              ))}
            </div>
            {sheets.length > 2 && (
              <p>
                <button className="unit-switch" onClick={() => setPages(new Set(props.sheets.map((s) => s.pageNum)))}>
                  Tick all
                </button>{' '}
                <button className="unit-switch" onClick={() => setPages(new Set())}>
                  Untick all
                </button>
              </p>
            )}
          </>
        )}
        <div className="modal-actions">
          <button className="tool" onClick={close}>
            {busy ? 'Stop' : 'Close'}
          </button>
          <button className="tool go-button" disabled={!picked.length || busy > 0} onClick={() => void save()}>
            {busy ? `Drawing sheet ${busy} of ${picked.length}…` : 'Save as PDF'}
          </button>
        </div>
      </div>
    </div>
  );
}
