import NumberBox from '../../../components/NumberBox';
import { useEscape } from '../../../useEscape';
import { EditableText } from '../../../components/InvoiceView';
import { fmtMoney } from '../quote';
import { taxNumberLines, type BusinessProfile, type Province } from '../../../invoice/business';
import JobProvince from '../../../components/JobProvince';
import type { ProposalDraft, UnitPrice } from '../proposal';

/** Multi-line text that reads as plain text (and prints as such). */
function EditableBlock(props: { value: string; className?: string; label: string; onChange(v: string): void }) {
  return (
    <div
      className={`prop-block ${props.className ?? ''}`}
      contentEditable
      suppressContentEditableWarning
      role="textbox"
      aria-label={props.label}
      data-empty={`${props.label}: click to write one`}
      title="Click to edit"
      onBlur={(e) => {
        const v = e.currentTarget.innerText.trim();
        if (v !== props.value) props.onChange(v);
      }}
    >
      {props.value}
    </div>
  );
}

/**
 * Client proposal: letterhead, scope (from the quote), exclusions,
 * alternates, the price, unit prices for changes, terms and a signature
 * block. Prints to PDF like the invoice.
 */
export default function ProposalView(props: {
  business: BusinessProfile;
  client: string;
  projectName: string;
  scope: string[];
  unitPrices: UnitPrice[];
  totalPrice: number;
  /** Good / Better / Best — shown as a choice when the quote has them on. */
  options?: { name: string; note: string; price: number; current: boolean }[];
  taxPhrase: string;
  province: Province;
  onProvince(p: Province): void;
  draft: ProposalDraft;
  onChange(d: ProposalDraft): void;
  onSavePdf(): void;
  onClose(): void;
}) {
  const d = props.draft;
  const set = (patch: Partial<ProposalDraft>) => props.onChange({ ...d, ...patch });
  const b = props.business;
  const today = new Date().toLocaleDateString('en-CA', { year: 'numeric', month: 'long', day: 'numeric' });

  useEscape(props.onClose);

  const editList = (key: 'extraInclusions' | 'exclusions', i: number, v: string) => {
    const next = [...d[key]];
    if (v.trim()) next[i] = v;
    else next.splice(i, 1);
    set({ [key]: next });
  };

  return (
    <div className="modal-backdrop invoice-backdrop">
      <div className="modal invoice-modal proposal-modal">
        <div className="invoice-doc proposal-doc">
          <div className="inv-header">
            <div className="inv-logo-slot">your logo</div>
            <div className="inv-from">
              <div className="inv-company">{b.name || 'Your business name (Price Book)'}</div>
              {b.address && <div className="inv-from-line">{b.address}</div>}
              {(b.phone || b.email) && (
                <div className="inv-from-line">{[b.phone, b.email].filter(Boolean).join(' · ')}</div>
              )}
              {taxNumberLines(b).map((x) => (
                <div className="inv-from-line" key={x}>
                  {x}
                </div>
              ))}
            </div>
            <div className="inv-meta">
              <div className="inv-title">PROPOSAL</div>
              <div className="inv-meta-row">
                <span>Date</span>
                <span>{today}</span>
              </div>
            </div>
          </div>

          <div className="inv-billto">
            <div>
              <div className="inv-billto-label">Prepared for</div>
              <div className="inv-billto-name">{props.client || 'Client'}</div>
            </div>
            <div>
              <div className="inv-billto-label">Project</div>
              <div className="inv-billto-name">{props.projectName}</div>
            </div>
          </div>

          <EditableBlock className="prop-intro" label="Introduction" value={d.intro} onChange={(v) => set({ intro: v })} />

          <h3 className="prop-h">Scope of work — included</h3>
          <ul className="prop-list">
            {props.scope.length + d.extraInclusions.length === 0 && (
              <li className="prop-empty">Nothing measured yet — measure the job, or add lines here.</li>
            )}
            {props.scope.map((s, i) => (
              <li key={`s${i}`}>{s}</li>
            ))}
            {d.extraInclusions.map((s, i) => (
              <li key={`x${i}`}>
                <EditableText value={s} onChange={(v) => editList('extraInclusions', i, v)} />
              </li>
            ))}
          </ul>
          <button
            className="prop-add"
            onClick={() => set({ extraInclusions: [...d.extraInclusions, 'Another included item'] })}
          >
            + Add a line
          </button>

          <h3 className="prop-h">Not included</h3>
          <ul className="prop-list">
            {d.exclusions.map((s, i) => (
              <li key={i}>
                <EditableText value={s} onChange={(v) => editList('exclusions', i, v)} />
              </li>
            ))}
          </ul>
          <button className="prop-add" onClick={() => set({ exclusions: [...d.exclusions, 'Another exclusion'] })}>
            + Add an exclusion
          </button>

          {props.options && props.options.length > 1 ? (
            <>
              <h3 className="prop-h">Choose your finish</h3>
              <table className="prop-table prop-options" data-testid="prop-options">
                <tbody>
                  {props.options.map((o) => (
                    <tr key={o.name} className={o.current ? 'current' : ''}>
                      <td className="prop-check">☐</td>
                      <td>
                        <strong>{o.name}</strong>
                        {o.note && <div className="prop-option-note">{o.note}</div>}
                      </td>
                      <td className="prop-amount">{fmtMoney(o.price)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {props.taxPhrase && <p className="prop-tax">Prices {props.taxPhrase}</p>}
            </>
          ) : (
            <div className="prop-price">
              <span>Total price</span>
              <strong>{fmtMoney(props.totalPrice)}</strong>
              {props.taxPhrase && <span className="prop-tax">{props.taxPhrase}</span>}
            </div>
          )}

          <JobProvince value={props.province} onChange={props.onProvince} />

          {d.alternates.length > 0 && (
            <>
              <h3 className="prop-h">Options (not in the total above)</h3>
              <table className="prop-table">
                <tbody>
                  {d.alternates.map((a) => (
                    <tr key={a.id}>
                      <td>
                        <EditableText
                          value={a.text}
                          onChange={(v) =>
                            set({
                              alternates: v.trim()
                                ? d.alternates.map((x) => (x.id === a.id ? { ...x, text: v } : x))
                                : d.alternates.filter((x) => x.id !== a.id),
                            })
                          }
                        />
                      </td>
                      <td className="num">
                        {a.amount < 0 ? 'Deduct ' : 'Add '}
                        <NumberBox
                          className="prop-amount"
                          aria-label="Option amount"
                          value={Math.abs(a.amount)}
                          onChange={(v) => {
                            const x = v * (a.amount < 0 ? -1 : 1);
                            set({ alternates: d.alternates.map((y) => (y.id === a.id ? { ...y, amount: x } : y)) });
                          }}
                        />
                        <button
                          className="prop-flip"
                          title="Switch between add and deduct"
                          onClick={() =>
                            set({
                              alternates: d.alternates.map((y) => (y.id === a.id ? { ...y, amount: -y.amount } : y)),
                            })
                          }
                        >
                          ±
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
          <button
            className="prop-add"
            onClick={() =>
              set({
                alternates: [
                  ...d.alternates,
                  { id: `alt-${Date.now().toString(36)}`, text: 'Option: describe it here', amount: 0 },
                ],
              })
            }
          >
            + Add an option
          </button>

          {d.showUnitPrices && props.unitPrices.length > 0 && (
            <>
              <h3 className="prop-h">Prices for changes</h3>
              <table className="prop-table">
                <tbody>
                  {props.unitPrices.map((u) => (
                    <tr key={u.label}>
                      <td>{u.label}</td>
                      <td className="num">
                        {fmtMoney(u.price)} {u.unit}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
          <label className="prop-toggle">
            <input
              type="checkbox"
              checked={d.showUnitPrices}
              onChange={(e) => set({ showUnitPrices: e.target.checked })}
            />
            Show prices for changes
          </label>

          <h3 className="prop-h">Terms</h3>
          <EditableBlock className="prop-terms" label="Terms" value={d.terms} onChange={(v) => set({ terms: v })} />

          <div className="prop-sign">
            <div>
              <div className="prop-sign-line" />
              Accepted by (client)
            </div>
            <div>
              <div className="prop-sign-line" />
              Date
            </div>
          </div>
        </div>

        <div className="modal-actions invoice-actions">
          <button className="tool" onClick={props.onClose}>
            Close
          </button>
          <button className="tool go-button" onClick={props.onSavePdf}>
            Save as PDF
          </button>
        </div>
      </div>
    </div>
  );
}
