import { useState, type ReactNode } from 'react';
import JobProvince from '../../components/JobProvince';
import Letterhead from '../../components/Letterhead';
import { taxRowsFor } from '../../invoice/business';
import { ratePct, taxOn } from '../../invoice/invoiceModel';
import { usePaper } from '../../invoice/paper';
import { fmtMoney } from '../../money';
import { useEscape } from '../../useEscape';
import { round2 } from './lines';

/** All the client's copy is given: no cost, hours or markup to leave in by
 *  mistake. */
export interface ClientLine {
  id: string;
  name: string;
  qty: string;
  price: number;
}

/** Said at the top of your own copy, printed too. */
export function MyCopyNote() {
  return <p className="my-copy-note">My copy: shows my costs and markup. Not for the client.</p>;
}

/** The buttons under your own copy of an estimate. */
export function MyCopyActions(props: { empty: boolean; onSavePdf(): void; onClientCopy(): void; onCreateInvoice(): void }) {
  return (
    <>
      <button className="tool" disabled={props.empty} title="With your costs and markup, for your files" onClick={props.onSavePdf}>
        Save my copy
      </button>
      <button className="tool" disabled={props.empty} onClick={props.onCreateInvoice}>
        Create invoice
      </button>
      <button className="tool go-button" disabled={props.empty} title="Prices only: no costs, hours or markup" onClick={props.onClientCopy}>
        Client copy…
      </button>
    </>
  );
}

/**
 * The estimate the client gets, for every trade: the work, its price, tax
 * and the total. Prints to PDF.
 */
export default function ClientCopy(props: {
  trade: string;
  toolId: string;
  projectName: string;
  client: string;
  lines: readonly ClientLine[];
  price: number;
  /** Things to check first: on screen only. */
  warnings?: ReactNode;
  /** What the client should know ("Digging isn't in this price."). */
  notes?: readonly string[];
  onSavePdf(): void;
  onBack(): void;
}) {
  const { province, onProvince } = usePaper();
  const [each, setEach] = useState(true);
  const [tax, setTax] = useState(true);
  useEscape(props.onBack);
  const taxes = tax
    ? taxRowsFor(province, props.toolId)
        .filter((r) => r.on)
        .map((r) => ({ label: `${r.label} (${ratePct(r.rate)})`, amount: taxOn(props.price, r.rate) }))
    : [];
  const total = round2(props.price + taxes.reduce((s, t) => s + t.amount, 0));

  return (
    <div className="modal-backdrop invoice-backdrop">
      <div className="modal invoice-modal proposal-modal" role="dialog" aria-label={`${props.trade} client copy`}>
        <div className="invoice-doc proposal-doc walls-estimate">
          <Letterhead title="ESTIMATE" />

          <div className="inv-billto">
            {props.client && (
              <div>
                <div className="inv-billto-label">Prepared for</div>
                <div className="inv-billto-name">{props.client}</div>
              </div>
            )}
            <div>
              <div className="inv-billto-label">Project</div>
              <div className="inv-billto-name">{props.projectName}</div>
            </div>
            <div>
              <div className="inv-billto-label">Work</div>
              <div className="inv-billto-name">{props.trade}</div>
            </div>
          </div>

          <div className="client-check">{props.warnings}</div>

          <table className="inv-table we-table" aria-label="The work">
            <thead>
              <tr>
                <th>The work</th>
                <th>Quantity</th>
                {each && <th className="inv-right">Price</th>}
              </tr>
            </thead>
            <tbody>
              {props.lines.map((l) => (
                <tr key={l.id}>
                  <td>{l.name}</td>
                  <td>{l.qty}</td>
                  {each && <td className="inv-right">{fmtMoney(l.price)}</td>}
                </tr>
              ))}
            </tbody>
          </table>
          <label className="prop-toggle">
            <input type="checkbox" checked={each} onChange={(e) => setEach(e.target.checked)} /> Show each price
          </label>
          <label className="prop-toggle">
            <input type="checkbox" checked={tax} onChange={(e) => setTax(e.target.checked)} /> Add sales tax
          </label>
          {tax && <JobProvince value={province} onChange={onProvince} />}

          <table className="inv-table we-table" aria-label="Total">
            {taxes.length > 0 && (
              <tbody>
                <tr className="we-sub">
                  <td>Price before tax</td>
                  <td className="inv-right">{fmtMoney(props.price)}</td>
                </tr>
                {taxes.map((t) => (
                  <tr className="we-sub" key={t.label}>
                    <td>{t.label}</td>
                    <td className="inv-right">{fmtMoney(t.amount)}</td>
                  </tr>
                ))}
              </tbody>
            )}
            <tfoot>
              <tr className="we-total">
                <td>{taxes.length > 0 ? 'Total' : 'Total (before tax)'}</td>
                <td className="inv-right" data-testid={`${props.toolId}-client-total`}>
                  {fmtMoney(total)}
                </td>
              </tr>
            </tfoot>
          </table>

          {props.notes?.map((n) => (
            <p className="we-note" key={n}>
              {n}
            </p>
          ))}
        </div>

        <div className="modal-actions invoice-actions">
          <button className="tool" onClick={props.onBack}>
            Back to my copy
          </button>
          <button className="tool go-button" onClick={props.onSavePdf}>
            Save as PDF
          </button>
        </div>
      </div>
    </div>
  );
}
