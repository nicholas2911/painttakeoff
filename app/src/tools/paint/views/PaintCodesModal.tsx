import { useEscape } from '../../../useEscape';
import { SHEENS, newPaintCode, type PaintCode, type Sheen } from '../paintCodes';

/**
 * The project's finish schedule: PT-1, PT-2… with product, colour and sheen.
 * Measurements are tagged with a code from the Measurements panel; the
 * quote can then break down per code.
 */
export default function PaintCodesModal(props: {
  codes: PaintCode[];
  /** How many measurements use each code id. */
  usage: Record<string, number>;
  onChange(codes: PaintCode[]): void;
  onClose(): void;
}) {
  const { codes } = props;
  const set = (id: string, patch: Partial<PaintCode>) =>
    props.onChange(codes.map((c) => (c.id === id ? { ...c, ...patch } : c)));

  useEscape(props.onClose);

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && props.onClose()}>
      <div className="modal paintcodes-modal">
        <div className="modal-title">
          Paint codes <span className="pb-sub">this project's finish schedule</span>
        </div>
        <p className="pc-help">
          One line per finish on the drawings' schedule (PT-1, PT-2…). Tag walls, rooms, ceilings and trim with a code
          in the Measurements panel; the quote can then show a price per code.
        </p>

        {codes.length > 0 ? (
          <table className="pc-table">
            <thead>
              <tr>
                <th>Code</th>
                <th>Product</th>
                <th>Colour</th>
                <th>Sheen</th>
                <th aria-label="Used by" />
                <th aria-label="Delete" />
              </tr>
            </thead>
            <tbody>
              {codes.map((c) => (
                <tr key={c.id}>
                  <td>
                    <input
                      className="pc-code"
                      aria-label="Code"
                      value={c.code}
                      onChange={(e) => set(c.id, { code: e.target.value })}
                      // A code can't be blank: it's the chip in every menu.
                      onBlur={() => {
                        if (!c.code.trim()) set(c.id, { code: `P${codes.indexOf(c) + 1}` });
                      }}
                    />
                  </td>
                  <td>
                    <input
                      aria-label="Product"
                      placeholder="e.g. Regal Select"
                      value={c.product}
                      onChange={(e) => set(c.id, { product: e.target.value })}
                    />
                  </td>
                  <td>
                    <input
                      aria-label="Colour"
                      placeholder="e.g. OC-65 Chantilly Lace"
                      value={c.colour}
                      onChange={(e) => set(c.id, { colour: e.target.value })}
                    />
                  </td>
                  <td>
                    <select
                      aria-label="Sheen"
                      value={c.sheen}
                      onChange={(e) => set(c.id, { sheen: e.target.value as Sheen })}
                    >
                      {SHEENS.map((s) => (
                        <option key={s}>{s}</option>
                      ))}
                    </select>
                  </td>
                  <td className="pc-usage">
                    {props.usage[c.id] ? `${props.usage[c.id]} used` : 'unused'}
                  </td>
                  <td>
                    <button
                      className="pc-delete"
                      title={
                        props.usage[c.id]
                          ? `Delete — its ${props.usage[c.id]} measurement(s) go back to "no code"`
                          : 'Delete'
                      }
                      onClick={() => props.onChange(codes.filter((x) => x.id !== c.id))}
                    >
                      ✕
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <div className="pc-empty">No paint codes yet.</div>
        )}

        <div className="modal-actions">
          <button className="tool" onClick={() => props.onChange([...codes, newPaintCode(codes)])}>
            + Add paint code
          </button>
          <button className="tool go-button" onClick={props.onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
