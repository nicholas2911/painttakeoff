import { useMovable } from '../useMovable';
import { parseNumber } from './NumberBox';
import { useEffect, useState } from 'react';
import { SCALE_PRESETS } from '../measure/presets';
import type { ScaleArea } from '../measure/scaleStore';

/** Detail scales a plan sheet often carries beside its plan scale. */
const DETAIL_SCALES: { ratio: number; label: string }[] = [
  { ratio: 4, label: '3 inch = 1 foot' },
  { ratio: 8, label: '1 1/2 inch = 1 foot' },
  { ratio: 12, label: '1 inch = 1 foot' },
  { ratio: 16, label: '3/4 inch = 1 foot' },
  { ratio: 32, label: '3/8 inch = 1 foot' },
  { ratio: 5, label: '1:5 (metric details)' },
  { ratio: 10, label: '1:10 (metric details)' },
];

export interface ScaleAreaDraft {
  /** Page-space box. */
  x: number;
  y: number;
  w: number;
  h: number;
  /** A scale note found in or just under the box. */
  note: { ratio: number; text: string } | null;
}

/** What the dimensions inside the box say about a ratio. */
export type DraftDimCheck = { kind: 'agree'; n: number } | { kind: 'disagree'; n: number; ratio: number } | null;

/**
 * Side card for drawings at their own scale (a detail beside the plan).
 * Drag a box around the drawing, pick its scale; measurements that start
 * inside the box use it.
 */
export default function ScaleAreaCard(props: {
  areas: ScaleArea[];
  draft: ScaleAreaDraft | null;
  pageRatio: string;
  /** Checks a ratio against the dimensions written inside the draft box. */
  checkDraft(ratio: number): DraftDimCheck;
  onSave(ratio: number, label: string): void;
  onCancelDraft(): void;
  onRemove(id: string): void;
  onDone(): void;
}) {
  const { draft } = props;
  const [ratio, setRatio] = useState<number | null>(draft?.note?.ratio ?? null);
  const [custom, setCustom] = useState('');
  const movable = useMovable<HTMLDivElement>('card');
  useEffect(() => {
    setRatio(draft?.note?.ratio ?? null);
    setCustom('');
  }, [draft]);

  const options = [
    ...DETAIL_SCALES,
    ...SCALE_PRESETS.map((p) => ({ ratio: p.ratio, label: p.label })),
  ].filter((o, i, all) => all.findIndex((x) => x.ratio === o.ratio) === i);
  const customRatio = parseNumber(custom.replace(/^\s*1\s*:\s*/, ''));
  const chosen = custom.trim() ? (customRatio > 0 ? customRatio : null) : ratio;
  const dims = chosen ? props.checkDraft(chosen) : null;
  const fmt = (r: number) => `1:${parseFloat(r.toFixed(2))}`;

  return (
    <div className="qa-card scale-area-card movable" ref={movable}>
      <div className="qa-title">Drawings at their own scale</div>
      {!draft ? (
        <div className="count-help">
          Drag a box around a detail or drawing that has a different scale from the main plan (
          {props.pageRatio}). Measurements that <strong>start</strong> inside the box use its scale.
        </div>
      ) : (
        <>
          {draft.note && (
            <div className="qa-printed ok">
              <span>
                This drawing says <strong>{draft.note.text}</strong>.
              </span>
            </div>
          )}
          <label className="qa-row">
            <span>Scale</span>
            <select
              aria-label="Drawing scale"
              value={custom.trim() ? '' : ratio ?? ''}
              onChange={(e) => {
                setCustom('');
                setRatio(e.target.value ? parseFloat(e.target.value) : null);
              }}
            >
              <option value="" disabled>
                Pick a scale…
              </option>
              {options.map((o) => (
                <option key={o.ratio} value={o.ratio}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
          <label className="qa-row">
            <span>or 1 :</span>
            <input
              className="qa-num"
              aria-label="Custom drawing scale"
              style={{ width: 90 }}
              inputMode="decimal"
              value={custom}
              placeholder="e.g. 16"
              onChange={(e) => setCustom(e.target.value)}
            />
          </label>
          {dims?.kind === 'agree' && (
            <div className="qa-printed ok">
              <span>{dims.n} dimensions in this box agree ✓</span>
            </div>
          )}
          {dims?.kind === 'disagree' && (
            <div className="qa-printed off">
              <span>
                {dims.n} dimensions in this box fit <strong>{fmt(dims.ratio)}</strong>, not {fmt(chosen!)}.
              </span>
              <button
                className="tool"
                onClick={() => {
                  setCustom('');
                  setRatio(dims.ratio);
                }}
              >
                Use {fmt(dims.ratio)}
              </button>
            </div>
          )}
          <div className="modal-actions">
            <button className="tool" onClick={props.onCancelDraft}>
              Cancel
            </button>
            <button
              className="tool go-button"
              disabled={!chosen}
              onClick={() => chosen && props.onSave(chosen, fmt(chosen))}
            >
              Save drawing scale
            </button>
          </div>
        </>
      )}
      {props.areas.length > 0 && (
        <div className="qa-cutouts">
          {props.areas.map((a, i) => (
            <div className="qa-cutout" key={a.id}>
              <span>
                Drawing {i + 1}: {a.label}
              </span>
              <button onClick={() => props.onRemove(a.id)} title="Remove this drawing box (the main plan scale applies again)">
                ✕
              </button>
            </div>
          ))}
        </div>
      )}
      {!draft && (
        <div className="modal-actions">
          <button className="tool" onClick={props.onDone}>
            Done
          </button>
        </div>
      )}
    </div>
  );
}
