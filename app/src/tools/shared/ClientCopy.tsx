import { useState, type ReactNode } from 'react';
import JobProvince from '../../components/JobProvince';
import AreaPricesOnPaper from '../../components/AreaPrices';
import SentButton from '../../components/SentButton';
import Letterhead from '../../components/Letterhead';
import { taxRowsFor } from '../../invoice/business';
import { ratePct, taxOn } from '../../invoice/invoiceModel';
import { usePaper } from '../../invoice/paper';
import { fmtMoney } from '../../money';
import { useEscape } from '../../useEscape';
import { EditableBlock, EditableItems, OptionsList, SignBlock } from '../../components/proposalParts';
import { round2 } from './lines';
import { proposalPrefix, readProposal, save, type TradeProposal } from './proposal';

/** All the client's copy is given: no cost, hours or markup to leave in by
 *  mistake. */
export interface ClientLine {
  id: string;
  name: string;
  qty: string;
  price: number;
}

/**
 * The estimate the client gets, for every trade: the work, its price, tax
 * and the total. Ticked as a full proposal it also has a letter, what's not
 * included, options, terms and a place to sign. Prints to PDF.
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
  onBack(): void;
}) {
  const { province, onProvince, projectId, saveDocPdf } = usePaper();
  const key = proposalPrefix(props.toolId) + projectId;
  const [d, setD] = useState(() => readProposal(projectId ? localStorage.getItem(key) : null, props.toolId, props.trade));
  const set = (patch: Partial<TradeProposal>) => {
    const next = { ...d, ...patch };
    setD(next);
    if (projectId) save(key, JSON.stringify(next));
  };
  const { showPrices: each, tax, full } = d;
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
          <Letterhead title={full ? 'PROPOSAL' : 'ESTIMATE'} />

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

          <label className="prop-toggle">
            <input type="checkbox" checked={full} onChange={(e) => set({ full: e.target.checked })} /> Make it a full proposal: a letter,
            what’s not included, terms and a place to sign
          </label>
          {full && <EditableBlock className="prop-intro" label="Introduction" value={d.intro} onChange={(intro) => set({ intro })} />}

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
          {full && (
            <>
              {d.extra.length > 0 && (
                <>
                  <h3 className="prop-h">Also included</h3>
                  <ul className="prop-list">
                    <EditableItems items={d.extra} onChange={(extra) => set({ extra })} />
                  </ul>
                </>
              )}
              <button className="prop-add" onClick={() => set({ extra: [...d.extra, 'Another included item'] })}>
                + Add a line
              </button>
            </>
          )}
          <label className="prop-toggle">
            <input type="checkbox" checked={each} onChange={(e) => set({ showPrices: e.target.checked })} /> Show each price
          </label>
          <label className="prop-toggle">
            <input type="checkbox" checked={tax} onChange={(e) => set({ tax: e.target.checked })} /> Add sales tax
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

          <AreaPricesOnPaper toolId={props.toolId} />
          {props.notes?.map((n) => (
            <p className="we-note" key={n}>
              {n}
            </p>
          ))}
          {full && (
            <>
              <OptionsList items={d.options} onChange={(options) => set({ options })} />
              <h3 className="prop-h">Not included</h3>
              <ul className="prop-list">
                <EditableItems items={d.exclusions} onChange={(exclusions) => set({ exclusions })} />
              </ul>
              <button className="prop-add" onClick={() => set({ exclusions: [...d.exclusions, 'Another exclusion'] })}>
                + Add an exclusion
              </button>
              <h3 className="prop-h">Terms</h3>
              <EditableBlock className="prop-terms" label="Terms" value={d.terms} onChange={(terms) => set({ terms })} />
              <SignBlock who="Accepted by (client)" />
            </>
          )}
        </div>

        <div className="modal-actions invoice-actions">
          <button className="tool" onClick={props.onBack}>
            Back to my copy
          </button>
          <SentButton toolId={props.toolId} amount={props.price} />
          <button className="tool go-button" onClick={() => void saveDocPdf(`${props.toolId}-${full ? 'proposal' : 'estimate'}`, full ? 'Proposal' : 'Client copy')}>
            Save as PDF
          </button>
        </div>
      </div>
    </div>
  );
}
