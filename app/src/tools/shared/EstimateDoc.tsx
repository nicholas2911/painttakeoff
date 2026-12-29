import Letterhead from '../../components/Letterhead';
import { useState, type ReactNode } from 'react';
import { useEscape } from '../../useEscape';
import { fmtMoney } from '../../money';
import ClientCopy, { MyCopyActions, MyCopyNote } from './ClientCopy';
import { mergeMaterials, whole, type Scope, type Totals, priceEach, qtyText, rateText } from './lines';

/** Small counts by the hundredth (2.35 squares), the rest whole. */
const amount = (x: number) => (Number.isInteger(x) ? whole(x) : (Math.round(x * 100) / 100).toLocaleString('en-CA'));
const hrs = (x: number) => `${x.toFixed(1)} hr`;

/** A line to check before sending. */
export function Warn(props: { children: ReactNode }) {
  return <p className="we-note we-warn">{props.children}</p>;
}

/** Which copy is saved: the client's, or your own with the costs. */
export type Copy = 'client' | 'mine';

/**
 * A trade's estimate, your own copy: letterhead, things to check, price by scope, the
 * trade's own tables (children), the material list for the supplier and
 * the labour hours. The client's copy opens from here (ClientCopy).
 */
export default function EstimateDoc(props: {
  projectName: string;
  client: string;
  /** The trade: "Exterior". */
  trade: string;
  /** Its id, for the window's label and the price's test id. */
  toolId: string;
  scopes: readonly Scope[];
  totals: Totals;
  /** Things to check, under the letterhead: on screen only. */
  warnings: ReactNode;
  /** What isn't in the price, or who supplies it: on both copies. */
  notes?: readonly string[];
  /** Said when there is nothing to price. */
  emptyText: string;
  /** Said under the labour table. */
  labourNote?: string;
  /** The trade's own tables, after the price. */
  children: ReactNode;
  onOpenJob(): void;
  onOpenRates(): void;
  onSavePdf(copy: Copy): void;
  onCreateInvoice(): void;
  onClose(): void;
}) {
  const { scopes, totals: e } = props;
  const [forClient, setForClient] = useState(false);
  useEscape(props.onClose);
  const materials = mergeMaterials(scopes.flatMap((s) => s.materials));
  const labour = scopes.flatMap((s) => s.labour);
  const empty = scopes.length === 0;

  if (forClient && !empty) {
    return (
      <ClientCopy
        trade={props.trade}
        toolId={props.toolId}
        projectName={props.projectName}
        client={props.client}
        lines={scopes}
        price={e.price}
        warnings={props.warnings}
        notes={props.notes}
        onSavePdf={() => props.onSavePdf('client')}
        onBack={() => setForClient(false)}
      />
    );
  }

  return (
    <div className="modal-backdrop invoice-backdrop">
      <div className="modal invoice-modal proposal-modal" role="dialog" aria-label={`${props.trade} estimate`}>
        <div className="invoice-doc proposal-doc walls-estimate">
          <Letterhead title="ESTIMATE" short />
          <MyCopyNote />

          <div className="inv-billto">
            <div>
              <div className="inv-billto-label">Project</div>
              <div className="inv-billto-name">{props.projectName}</div>
            </div>
            {props.client && (
              <div>
                <div className="inv-billto-label">For</div>
                <div className="inv-billto-name">{props.client}</div>
              </div>
            )}
            <div>
              <div className="inv-billto-label">Scope</div>
              <div className="inv-billto-name">{props.trade}</div>
            </div>
          </div>

          {props.warnings}
          {props.notes?.map((n) => (
            <p className="we-note" key={n}>
              {n}
            </p>
          ))}

          {empty ? (
            <p className="prop-empty">{props.emptyText}</p>
          ) : (
            <>
              <h3 className="prop-h">Price</h3>
              <table className="inv-table we-table" aria-label="Price by scope">
                <thead>
                  <tr>
                    <th>Scope</th>
                    <th>Quantity</th>
                    <th className="inv-right">Materials</th>
                    <th className="inv-right">Labour</th>
                    <th className="inv-right">Price</th>
                  </tr>
                </thead>
                <tbody>
                  {scopes.map((s) => (
                    <tr key={s.id}>
                      <td>{s.name}</td>
                      <td>{s.qty}</td>
                      <td className="inv-right">{fmtMoney(s.materialCost)}</td>
                      <td className="inv-right">
                        {fmtMoney(s.labourCost)} <span className="we-dim">({hrs(s.labourHours)})</span>
                      </td>
                      <td className="inv-right">{fmtMoney(s.price)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="we-sub">
                    <td colSpan={2}>Cost</td>
                    <td className="inv-right">{fmtMoney(e.materialCost)}</td>
                    <td className="inv-right">
                      {fmtMoney(e.labourCost)} <span className="we-dim">({hrs(e.labourHours)})</span>
                    </td>
                    <td className="inv-right">{fmtMoney(e.cost)}</td>
                  </tr>
                  <tr className="we-sub">
                    <td colSpan={4}>Markup</td>
                    <td className="inv-right">{fmtMoney(e.markupAmount)}</td>
                  </tr>
                  <tr className="we-total">
                    <td colSpan={4}>Estimate (before tax)</td>
                    <td className="inv-right" data-testid={`${props.toolId}-price`}>
                      {fmtMoney(e.price)}
                    </td>
                  </tr>
                </tfoot>
              </table>

              {props.children}

              <h3 className="prop-h">Material list</h3>
              <table className="inv-table we-table" aria-label="Material list">
                <thead>
                  <tr>
                    <th>Item</th>
                    <th className="inv-right">Qty</th>
                    <th className="inv-right">Each</th>
                    <th className="inv-right">Cost</th>
                  </tr>
                </thead>
                <tbody>
                  {materials.map((m, i) => (
                    <tr key={`${m.item}-${i}`}>
                      <td>{m.item}</td>
                      <td className="inv-right">
                        {amount(m.qty)} {m.unit}
                      </td>
                      <td className="inv-right">{priceEach(m.unitCost)}</td>
                      <td className="inv-right">{fmtMoney(m.cost)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <h3 className="prop-h">Labour</h3>
              <table className="inv-table we-table" aria-label="Labour">
                <thead>
                  <tr>
                    <th>Task</th>
                    <th className="inv-right">Qty</th>
                    <th className="inv-right">Per hour</th>
                    <th className="inv-right">Hours</th>
                    <th className="inv-right">Cost</th>
                  </tr>
                </thead>
                <tbody>
                  {labour.map((l, i) => (
                    <tr key={`${l.task}-${i}`}>
                      <td>{l.task}</td>
                      <td className="inv-right">
                        {qtyText(l.qty)} {l.unit}
                      </td>
                      <td className="inv-right">{rateText(l.rate)}</td>
                      <td className="inv-right">{l.hours.toFixed(1)}</td>
                      <td className="inv-right">{fmtMoney(l.cost)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {props.labourNote && <p className="we-note">{props.labourNote}</p>}
            </>
          )}
        </div>

        <div className="modal-actions invoice-actions">
          <button className="tool" onClick={props.onClose}>
            Close
          </button>
          <button className="tool" onClick={props.onOpenJob}>
            This job…
          </button>
          <button className="tool" onClick={props.onOpenRates}>
            Rates…
          </button>
          <MyCopyActions
            empty={empty}
            onSavePdf={() => props.onSavePdf('mine')}
            onClientCopy={() => setForClient(true)}
            onCreateInvoice={props.onCreateInvoice}
          />
        </div>
      </div>
    </div>
  );
}
