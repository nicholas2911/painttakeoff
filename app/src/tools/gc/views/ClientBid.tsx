import { fmtMoney } from '../../../money';
import { useEscape } from '../../../useEscape';
import { taxNumberLines, taxRowsFor, type BusinessProfile, type Province } from '../../../invoice/business';
import { ratePct, taxOn } from '../../../invoice/invoiceModel';
import JobProvince from '../../../components/JobProvince';
import type { TradePrice } from '../../types';
import type { Bid } from '../bid';
import { round2, type BidPrice, type PricedLine } from '../price';

/** Multi-line text that reads as plain text (and prints as such). */
function Words(props: { value: string; label: string; className?: string; onChange(v: string): void }) {
  return (
    <div
      className={`prop-block ${props.className ?? ''}`}
      contentEditable
      suppressContentEditableWarning
      role="textbox"
      aria-label={props.label}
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
 * The bid the client gets: the work and its price by phase, allowances,
 * options, what's not included, tax and a signature block. No costs, no
 * markup, no sub names. Prints to PDF.
 */
export default function ClientBid(props: {
  business: BusinessProfile;
  province: Province;
  onProvince(p: Province): void;
  projectName: string;
  client: string;
  bid: Bid;
  priced: BidPrice;
  trades: readonly TradePrice[];
  onChange(b: Bid): void;
  onSavePdf(): void;
  onClose(): void;
}) {
  const { bid, priced: p, business: b } = props;
  useEscape(props.onClose);
  const set = (patch: Partial<Bid>) => props.onChange({ ...bid, ...patch });
  const today = new Date().toLocaleDateString('en-CA', { year: 'numeric', month: 'long', day: 'numeric' });
  const taxes = bid.taxExempt
    ? []
    : taxRowsFor(props.province, 'gc')
        .filter((r) => r.on)
        .map((r) => ({ label: `${r.label} (${ratePct(r.rate)})`, amount: taxOn(p.price, r.rate) }));
  const total = round2(p.price + taxes.reduce((s, t) => s + t.amount, 0));
  const allowances = p.lines.filter((l) => l.kind === 'allowance');
  const feeOnAllowances = allowances.some((l) => l.price !== l.cost);
  /** A line in the client's words. A trade lists what its price covers
   *  (its overhead is part of the price, not a piece of work). */
  const included = (l: PricedLine): string => {
    if (l.kind === 'allowance') return `${l.name} (allowance)`;
    if (l.kind !== 'trade') return l.name;
    const parts = props.trades.find((t) => `trade:${t.id}` === l.id)?.parts() ?? [];
    return parts.filter((x) => x !== 'Overhead').join('; ') || l.name;
  };

  return (
    <div className="modal-backdrop invoice-backdrop">
      <div className="modal invoice-modal proposal-modal" role="dialog" aria-label="Client bid">
        <div className="invoice-doc proposal-doc walls-estimate">
          <div className="inv-header">
            <div className="inv-from">
              <div className="inv-company">{b.name || 'Your business name'}</div>
              {b.address && <div className="inv-from-line">{b.address}</div>}
              {(b.phone || b.email) && <div className="inv-from-line">{[b.phone, b.email].filter(Boolean).join(' · ')}</div>}
              {taxNumberLines(b).map((x) => (
                <div className="inv-from-line" key={x}>
                  {x}
                </div>
              ))}
            </div>
            <div className="inv-meta">
              <div className="inv-title">BID</div>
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

          {p.noPrice.length > 0 && (
            <p className="we-note we-warn">
              Not in this price or listed below: {p.noPrice.join(', ')}. Add a quote or budget first, or list it under Not
              included. (This note doesn’t print.)
            </p>
          )}

          <Words className="prop-intro" label="Introduction" value={bid.intro} onChange={(intro) => set({ intro })} />

          <h3 className="prop-h">The work</h3>
          <table className="inv-table we-table" aria-label="The work">
            <thead>
              <tr>
                <th>Phase</th>
                <th>Included</th>
                {bid.showPhases && <th className="inv-right">Price</th>}
              </tr>
            </thead>
            <tbody>
              {p.phases.map((ph) => (
                <tr key={ph.id}>
                  <td>
                    <strong>{ph.name}</strong>
                  </td>
                  <td>{ph.lines.map(included).join('; ')}</td>
                  {bid.showPhases && <td className="inv-right">{fmtMoney(ph.price)}</td>}
                </tr>
              ))}
            </tbody>
          </table>
          <label className="prop-toggle">
            <input type="checkbox" checked={bid.showPhases} onChange={(e) => set({ showPhases: e.target.checked })} /> Show each
            phase’s price
          </label>
          <label className="prop-toggle">
            <input type="checkbox" checked={bid.taxExempt} onChange={(e) => set({ taxExempt: e.target.checked })} /> The owner
            pays no sales tax
          </label>
          <JobProvince value={props.province} onChange={props.onProvince} />

          <table className="inv-table we-table" aria-label="Total">
            <tbody>
              <tr className="we-sub">
                <td>Price before tax</td>
                <td className="inv-right" data-testid="client-price">
                  {fmtMoney(p.price)}
                </td>
              </tr>
              {taxes.map((t) => (
                <tr className="we-sub" key={t.label}>
                  <td>{t.label}</td>
                  <td className="inv-right">{fmtMoney(t.amount)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="we-total">
                <td>Total{bid.taxExempt ? ' (no sales tax)' : ''}</td>
                <td className="inv-right" data-testid="client-total">
                  {fmtMoney(total)}
                </td>
              </tr>
            </tfoot>
          </table>

          {allowances.length > 0 && (
            <>
              <h3 className="prop-h">Allowances in the price</h3>
              <table className="inv-table we-table" aria-label="Allowances in the price">
                <tbody>
                  {allowances.map((l) => (
                    <tr key={l.id}>
                      <td>{l.name}</td>
                      <td className="inv-right">{fmtMoney(l.cost)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {feeOnAllowances && (
                <p className="we-note">These are the amounts set aside. The price above also covers our work to manage them.</p>
              )}
            </>
          )}

          {p.options.length > 0 && (
            <>
              <h3 className="prop-h">Options (not in the total above, before tax)</h3>
              <table className="inv-table we-table" aria-label="Options">
                <tbody>
                  {p.options.map((l) => (
                    <tr key={l.id}>
                      <td>☐ {l.name}</td>
                      <td className="inv-right">Add {fmtMoney(l.price)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}

          <h3 className="prop-h">Not included</h3>
          <Words className="prop-terms" label="Not included" value={bid.exclusions} onChange={(exclusions) => set({ exclusions })} />
          <h3 className="prop-h">Terms</h3>
          <Words className="prop-terms" label="Terms" value={bid.terms} onChange={(terms) => set({ terms })} />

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
            Back to the bid
          </button>
          <button className="tool go-button" onClick={props.onSavePdf}>
            Save as PDF
          </button>
        </div>
      </div>
    </div>
  );
}
