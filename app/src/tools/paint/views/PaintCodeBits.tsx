/** Paint's own bits in the core measurement list and right-click menu:
 *  the paint-code picker on each row, the codes bar, and the menu chips. */
import type { Measurement } from '../../../measure/measureStore';
import { paintCodeOf, type PaintCode } from '../paintCodes';

/** Only walls, rooms and ceilings take a paint code. */
export const takesPaintCode = (m: Measurement) => m.kind !== 'opening' && m.kind !== 'count';

export function PaintCodeRow(props: { m: Measurement; codes: PaintCode[]; onSet(codeId: string | null): void }) {
  const { m, codes, onSet } = props;
  const codeId = paintCodeOf(m);
  const code = codeId ? codes.find((c) => c.id === codeId) : undefined;
  return (
    <>
      {codes.length > 0 && (
        <label className="mp-code-row" onClick={(e) => e.stopPropagation()}>
          Paint
          <select
            className={`mp-code ${code ? 'set' : ''}`}
            title="Paint code"
            aria-label={`Paint code for ${m.label}`}
            value={code?.id ?? ''}
            onChange={(e) => onSet(e.target.value || null)}
          >
            <option value="">—</option>
            {codes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.code}
              </option>
            ))}
          </select>
          {code && (
            <span className="mp-code-desc">
              {[code.colour, code.sheen].filter(Boolean).join(' · ')}
            </span>
          )}
        </label>
      )}
    </>
  );
}

export function PaintCodesBar(props: { codes: PaintCode[]; onOpen(): void }) {
  const { codes, onOpen } = props;
  return (
    <div className="mp-codes">
      <span>
        {codes.length
          ? `${codes.length} paint code${codes.length === 1 ? '' : 's'}`
          : 'No paint codes yet'}
      </span>
      <button className="tool mp-codes-button" onClick={onOpen}>
        {codes.length ? 'Edit…' : 'Add…'}
      </button>
    </div>
  );
}

export function PaintCodeMenu(props: {
  m: Measurement;
  codes: PaintCode[];
  onSet(codeId: string | null): void;
  act(f: () => void): () => void;
}) {
  const { m, codes, onSet, act } = props;
  const coded = m.kind === 'length' || m.kind === 'area' || m.kind === 'ceiling';
  const code = coded ? (paintCodeOf(m) ?? null) : null;
  return (
    <>
      {coded && codes.length > 0 && (
        <>
          <div className="mm-label">Paint code</div>
          <div className="mm-chips">
            <button className={code === null ? 'on' : ''} onClick={act(() => onSet(null))}>
              None
            </button>
            {codes.map((c) => (
              <button
                key={c.id}
                className={code === c.id ? 'on' : ''}
                title={[c.product, c.colour].filter(Boolean).join(' · ')}
                onClick={act(() => onSet(c.id))}
              >
                {c.code}
              </button>
            ))}
          </div>
        </>
      )}
    </>
  );
}
