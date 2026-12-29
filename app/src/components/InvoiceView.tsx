import { LogoSlot } from './Letterhead';
import { parseNumber } from './NumberBox';
import { useEscape } from '../useEscape';
import { useState } from 'react';
import type { InvoiceDraft, InvoiceLine } from '../invoice/invoiceModel';
import { invoiceMath, ratePct } from '../invoice/invoiceModel';
import type { Province } from '../invoice/business';
import JobProvince from './JobProvince';
import { fmtMoney } from '../money';

export function EditableText(props: {
  value: string;
  className?: string;
  /** Grey stand-in while empty — shown only, never saved. */
  placeholder?: string;
  onChange(v: string): void;
}) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(props.value);
  const start = () => {
    setText(props.value);
    setEditing(true);
  };
  if (!editing) {
    const empty = props.value.trim() === '';
    return (
      <span
        className={`inv-edit ${empty ? 'inv-placeholder' : ''} ${props.className ?? ''}`}
        title="Click to edit"
        // Reachable with Tab: focusing it starts editing.
        tabIndex={0}
        onFocus={start}
        onClick={start}
      >
        {empty ? (props.placeholder ?? 'Click to add') : props.value}
      </span>
    );
  }
  return (
    <input
      className={`inv-input ${props.className ?? ''}`}
      autoFocus
      placeholder={props.placeholder}
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => {
        // Only looked at: nothing to save.
        if (text !== props.value) props.onChange(text);
        setEditing(false);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
        if (e.key === 'Escape') {
          e.preventDefault(); // just stop editing — don't close the invoice
          setEditing(false);
        }
      }}
    />
  );
}

function EditableMoney(props: {
  value: number;
  /** Below zero too: a credit. */
  credit?: boolean;
  onChange(v: number): void;
}) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState('');
  if (!editing) {
    return (
      <span
        className="inv-edit inv-money"
        title="Click to edit"
        tabIndex={0}
        onFocus={() => {
          setText(props.value.toFixed(2));
          setEditing(true);
        }}
        onClick={() => {
          setText(props.value.toFixed(2));
          setEditing(true);
        }}
      >
        {fmtMoney(props.value)}
      </span>
    );
  }
  return (
    <input
      className="inv-input inv-money-input"
      autoFocus
      value={text}
      inputMode="decimal"
      onChange={(e) => setText(e.target.value)}
      onBlur={() => {
        const x = parseNumber(text);
        // Only looked at: saving it would pin a total that should follow.
        if (Number.isFinite(x) && (props.credit || x >= 0) && text !== props.value.toFixed(2)) props.onChange(x);
        setEditing(false);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
        if (e.key === 'Escape') {
          e.preventDefault(); // just stop editing — don't close the invoice
          setEditing(false);
        }
      }}
    />
  );
}

/** "December 26, 2026", as the estimates print it. */
const printDate = (ymd: string) => (ymd ? new Date(`${ymd}T12:00`).toLocaleDateString('en-CA', { year: 'numeric', month: 'long', day: 'numeric' }) : '');

/** The invoice maker — a preview that IS the editor. */
export default function InvoiceView(props: {
  draft: InvoiceDraft;
  /** The quote has changed since this invoice's lines were built. */
  stale?: boolean;
  onRebuild?(): void;
  province: Province;
  onProvince(p: Province): void;
  onChange(d: InvoiceDraft): void;
  onSavePdf(): void;
  onClose(): void;
}) {
  useEscape(props.onClose);
  const d = props.draft;
  const set = (patch: Partial<InvoiceDraft>) => props.onChange({ ...d, ...patch });
  const { subtotal, taxAmounts, total, balance } = invoiceMath(d);

  const setLine = (i: number, patch: Partial<InvoiceLine>) =>
    set({ lines: d.lines.map((l, j) => (j === i ? { ...l, ...patch } : l)) });

  return (
    <div className="modal-backdrop invoice-backdrop">
      <div className="modal invoice-modal">
        {props.stale && props.onRebuild && (
          <div className="invoice-stale">
            <span>The quote, its approved changes or its sales tax has changed since this invoice was made.</span>
            <button className="tool" onClick={props.onRebuild}>
              Update from quote
            </button>
          </div>
        )}
        <div className="invoice-doc">
          <div className="inv-header">
            <LogoSlot />
            <div className="inv-from">
              <EditableText
                className="inv-company"
                value={d.fromCompany ?? ''}
                placeholder="Your company name"
                onChange={(v) => set({ fromCompany: v })}
              />
              {d.fromDetails?.split('\n').map((line, i) => (
                <div className="inv-from-line" key={i}>
                  {line}
                </div>
              ))}
              {d.taxNumber && <div className="inv-from-line">GST/HST no. {d.taxNumber}</div>}
              {d.provTaxNumber && <div className="inv-from-line">{d.provTaxNumber}</div>}
            </div>
            <div className="inv-meta">
              <div className="inv-title">INVOICE</div>
              <div className="inv-meta-row">
                <span>Invoice #</span>
                <EditableText value={d.invoiceNumber} onChange={(v) => set({ invoiceNumber: v })} />
              </div>
              <div className="inv-meta-row">
                <span>Date</span>
                <input
                  type="date"
                  className="inv-date"
                  aria-label="Date"
                  value={d.date}
                  onChange={(e) => set({ date: e.target.value })}
                />
                <span className="inv-date-print">{printDate(d.date)}</span>
              </div>
              <div className="inv-meta-row">
                <span>Due</span>
                <input
                  type="date"
                  className="inv-date"
                  aria-label="Due"
                  value={d.dueDate}
                  onChange={(e) => set({ dueDate: e.target.value })}
                />
                <span className="inv-date-print">{printDate(d.dueDate)}</span>
              </div>
            </div>
          </div>

          <div className="inv-billto">
            <div>
              <div className="inv-billto-label">Bill to</div>
              <EditableText
                className="inv-billto-name"
                value={d.billTo ?? ''}
                placeholder="Client name"
                onChange={(v) => set({ billTo: v })}
              />
            </div>
            <div>
              <div className="inv-billto-label">Project</div>
              <EditableText
                className="inv-billto-name"
                value={d.projectName}
                onChange={(v) => set({ projectName: v })}
              />
            </div>
          </div>

          <table className="inv-table">
            <thead>
              <tr>
                <th>Description</th>
                <th>Qty</th>
                <th className="inv-right">Amount</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {d.lines.map((l, i) => (
                <tr key={i}>
                  <td>
                    <EditableText value={l.description} onChange={(v) => setLine(i, { description: v })} />
                  </td>
                  <td>
                    <EditableText value={l.qty} onChange={(v) => setLine(i, { qty: v })} />
                  </td>
                  <td className="inv-right">
                    <EditableMoney credit value={l.amount} onChange={(v) => setLine(i, { amount: v })} />
                  </td>
                  <td>
                    <button
                      className="inv-row-del"
                      title="Remove this line"
                      onClick={() => set({ lines: d.lines.filter((_, j) => j !== i) })}
                    >
                      ✕
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <button
            className="unit-switch inv-add-line"
            onClick={() => set({ lines: [...d.lines, { description: 'New item', qty: '', amount: 0, own: true }] })}
          >
            + Add a line
          </button>

          <JobProvince value={props.province} onChange={props.onProvince} />

          <div className="inv-totals">
            <div className="inv-total-row">
              <span>Subtotal{d.subtotalOverride !== null && <em className="inv-flag"> (edited)</em>}</span>
              <EditableMoney
                value={subtotal}
                onChange={(v) => set({ subtotalOverride: v })}
              />
            </div>
            {taxAmounts.map((t, i) => (
              <div className={`inv-total-row${d.taxRows[i].on ? '' : ' off'}`} key={i}>
                <span>
                  <label className="inv-tax-toggle" title={d.taxRows[i].on ? 'Turn this tax off' : 'Turn this tax on'}>
                    <input
                      type="checkbox"
                      aria-label="Charge this tax"
                      checked={d.taxRows[i].on}
                      onChange={(e) =>
                        set({
                          taxRows: d.taxRows.map((r, j) => (j === i ? { ...r, on: e.target.checked } : r)),
                        })
                      }
                    />
                  </label>{' '}
                  <EditableText
                    value={t.label || 'Tax'}
                    onChange={(v) =>
                      set({ taxRows: d.taxRows.map((r, j) => (j === i ? { ...r, label: v } : r)) })
                    }
                  />{' '}
                  <EditableText
                    value={ratePct(t.rate)}
                    onChange={(v) => {
                      const x = parseNumber(v);
                      if (Number.isFinite(x) && x >= 0 && x <= 100)
                        set({ taxRows: d.taxRows.map((r, j) => (j === i ? { ...r, rate: x / 100 } : r)) });
                    }}
                  />{' '}
                  <button
                    className="inv-row-del"
                    title="Remove this tax"
                    onClick={() => set({ taxRows: d.taxRows.filter((_, j) => j !== i) })}
                  >
                    ✕
                  </button>
                </span>
                <span>{fmtMoney(t.amount)}</span>
              </div>
            ))}
            <button
              className="unit-switch inv-add-tax"
              onClick={() => set({ taxRows: [...d.taxRows, { label: 'Tax', rate: 0, on: true }] })}
            >
              + Add a tax
            </button>
            <div className="inv-total-row grand">
              <span>Total{d.totalOverride !== null && <em className="inv-flag"> (edited)</em>}</span>
              <EditableMoney
                value={total}
                onChange={(v) => set({ totalOverride: v })}
              />
            </div>
            {d.paid === undefined ? (
              <button className="unit-switch inv-add-tax" onClick={() => set({ paid: 0 })}>
                + Add a deposit or payment
              </button>
            ) : (
              <>
                <div className="inv-total-row">
                  <span>
                    Less: already paid{' '}
                    <button className="inv-row-del" title="Remove this" onClick={() => set({ paid: undefined })}>
                      ✕
                    </button>
                  </span>
                  <EditableMoney value={d.paid} onChange={(v) => set({ paid: v })} />
                </div>
                <div className="inv-total-row grand">
                  <span>Balance due</span>
                  <span>{fmtMoney(balance)}</span>
                </div>
              </>
            )}
            {(d.subtotalOverride !== null || d.totalOverride !== null) && (
              <button
                className="unit-switch"
                onClick={() => set({ subtotalOverride: null, totalOverride: null })}
              >
                Back to automatic totals
              </button>
            )}
          </div>

          <div className="inv-notes">
            <EditableText
              value={d.notes}
              placeholder="Add a note (payment terms, thank-you…)"
              onChange={(v) => set({ notes: v })}
            />
          </div>
        </div>

        <div className="modal-actions invoice-actions">
          <button className="tool" onClick={props.onClose}>Close</button>
          <button className="tool go-button" onClick={props.onSavePdf}>Save as PDF</button>
        </div>
      </div>
    </div>
  );
}
