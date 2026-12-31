import AreaPricesOnPaper from '../../../components/AreaPrices';
import RoomsToCheck from '../../../components/RoomsToCheck';
import SentButton from '../../../components/SentButton';
import Letterhead from '../../../components/Letterhead';
import { EditableBlock, EditableItems, OptionsList, SignBlock } from '../../../components/proposalParts';
import { useEscape } from '../../../useEscape';
import { fmtMoney } from '../quote';
import { type Province } from '../../../invoice/business';
import JobProvince from '../../../components/JobProvince';
import type { ProposalDraft, UnitPrice } from '../proposal';

/**
 * Client proposal: letterhead, scope (from the quote), exclusions,
 * alternates, the price, unit prices for changes, terms and a signature
 * block. Prints to PDF like the invoice.
 */
export default function ProposalView(props: {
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

  useEscape(props.onClose);

  return (
    <div className="modal-backdrop invoice-backdrop">
      <div className="modal invoice-modal proposal-modal">
        <div className="invoice-doc proposal-doc">
          <Letterhead title="PROPOSAL" />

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

          <div className="client-check">
            <RoomsToCheck toolId="paint" />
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
            <EditableItems items={d.extraInclusions} onChange={(extraInclusions) => set({ extraInclusions })} />
          </ul>
          <button
            className="prop-add"
            onClick={() => set({ extraInclusions: [...d.extraInclusions, 'Another included item'] })}
          >
            + Add a line
          </button>

          <h3 className="prop-h">Not included</h3>
          <ul className="prop-list">
            <EditableItems items={d.exclusions} onChange={(exclusions) => set({ exclusions })} />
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

          <AreaPricesOnPaper toolId="paint" />

          <OptionsList items={d.alternates} onChange={(alternates) => set({ alternates })} />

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

          <SignBlock who="Accepted by (client)" />
        </div>

        <div className="modal-actions invoice-actions">
          <button className="tool" onClick={props.onClose}>
            Close
          </button>
          <SentButton toolId="paint" amount={props.totalPrice} />
          <button className="tool go-button" onClick={props.onSavePdf}>
            Save as PDF
          </button>
        </div>
      </div>
    </div>
  );
}
