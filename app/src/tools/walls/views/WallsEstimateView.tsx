import { priceEach, qtyText, rateText } from '../../shared/lines';
import { useEscape } from '../../../useEscape';
import { fmtMoney } from '../../../money';
import type { BusinessProfile } from '../../../invoice/business';
import { describeCeilingType, describeWallType, type Estimate, type Takeoff } from '../estimate';

const whole = (x: number) => Math.round(x).toLocaleString('en-CA');
const hrs = (x: number) => `${x.toFixed(1)} hr`;

/**
 * The Walls & Ceilings estimate: price by scope, the walls and ceilings by
 * type, the material list for the supplier and the labour hours. Prints as
 * one document (Save as PDF), for the office or to send with a bid.
 */
export default function WallsEstimateView(props: {
  business: BusinessProfile;
  projectName: string;
  client: string;
  takeoff: Takeoff;
  estimate: Estimate;
  /** The price book is untouched: its numbers are starting values. */
  starterRates: boolean;
  onOpenTypes(): void;
  onOpenRates(): void;
  onSavePdf(): void;
  onCreateInvoice(): void;
  onClose(): void;
}) {
  const { takeoff: t, estimate: e } = props;
  useEscape(props.onClose);
  const today = new Date().toLocaleDateString('en-CA', { year: 'numeric', month: 'long', day: 'numeric' });
  const materials = e.scopes.flatMap((s) => s.materials);
  const labour = e.scopes.flatMap((s) => s.labour);
  const roomsOnly = t.walls.some((q) => q.rooms > 0 && q.runs === 0 && q.type.framing !== 'none');
  const roomsAndWalls = t.walls.some((q) => q.rooms > 0) && t.walls.some((q) => q.runs > 0);
  const empty = e.scopes.length === 0;

  return (
    <div className="modal-backdrop invoice-backdrop">
      <div className="modal invoice-modal proposal-modal" role="dialog" aria-label="Walls and Ceilings estimate">
        <div className="invoice-doc proposal-doc walls-estimate">
          <div className="inv-header">
            <div className="inv-from">
              <div className="inv-company">{props.business.name || 'Your business name'}</div>
              {props.business.phone && <div className="inv-from-line">{props.business.phone}</div>}
            </div>
            <div className="inv-meta">
              <div className="inv-title">ESTIMATE</div>
              <div className="inv-meta-row">
                <span>Date</span>
                <span>{today}</span>
              </div>
            </div>
          </div>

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
              <div className="inv-billto-name">Walls &amp; Ceilings</div>
            </div>
          </div>

          {props.starterRates && (
            <p className="we-note we-warn">
              These prices use the <strong>starting rates</strong>. Set your own costs and crew rates (Rates…) before
              you send this.
            </p>
          )}
          {(t.unpricedWalls > 0 || t.unpricedCeilings > 0) && (
            <p className="we-note we-warn">
              {t.unpricedWalls > 0 && `${t.unpricedWalls} wall${t.unpricedWalls === 1 ? '' : 's'} left out: the project has no wall types. `}
              {t.unpricedCeilings > 0 && `${t.unpricedCeilings} ceiling${t.unpricedCeilings === 1 ? '' : 's'} left out: the project has no ceiling types. `}
              Add one with Wall types….
            </p>
          )}

          {roomsAndWalls && (
            <p className="we-note we-warn">
              This job has both Quick Area rooms and drawn walls. If a room’s own walls are also drawn, its board is
              counted twice: right-click the room and pick “Walls drawn separately”.
            </p>
          )}

          {empty ? (
            <p className="prop-empty">
              Nothing to price yet. Measure walls (Wall) and ceilings (Ceiling), or fill rooms with Quick Area — the same
              measurements Paint uses.
            </p>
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
                  {e.scopes.map((s) => (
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
                    <td className="inv-right" data-testid="walls-price">
                      {fmtMoney(e.price)}
                    </td>
                  </tr>
                </tfoot>
              </table>

              <h3 className="prop-h">Walls and ceilings by type</h3>
              <table className="inv-table we-table" aria-label="By type">
                <thead>
                  <tr>
                    <th>Type</th>
                    <th>Built as</th>
                    <th className="inv-right">Wall length</th>
                    <th className="inv-right">Finished area</th>
                    <th className="inv-right">Board</th>
                  </tr>
                </thead>
                <tbody>
                  {t.walls.map((q) => (
                    <tr key={q.type.id}>
                      <td>
                        <strong>{q.type.code}</strong> {q.type.name}
                      </td>
                      <td className="we-dim">{describeWallType(q.type)}</td>
                      <td className="inv-right">{q.runFt > 0 ? `${whole(q.runFt)} ft` : '—'}</td>
                      <td className="inv-right">{whole(q.faceSF)} sq ft</td>
                      <td className="inv-right">{whole(q.boardSF)} sq ft</td>
                    </tr>
                  ))}
                  {t.ceilings.map((c) => (
                    <tr key={c.type.id}>
                      <td>
                        <strong>{c.type.code}</strong> {c.type.name}
                      </td>
                      <td className="we-dim">{describeCeilingType(c.type)}</td>
                      <td className="inv-right">{whole(c.edgeFt)} ft edge</td>
                      <td className="inv-right">{whole(c.areaSF)} sq ft</td>
                      <td className="inv-right">{c.type.kind === 'board' ? `${whole(c.areaSF * c.type.layers)} sq ft` : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {roomsOnly && (
                <p className="we-note">
                  Rooms from Quick Area add board, finishing and insulation but no studs (two rooms share a wall, so it
                  would count twice). To price the framing, draw the walls with Wall, then right-click the room and pick “Walls
                  drawn separately”, so its board isn’t counted twice.
                </p>
              )}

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
                  {materials.map((m) => (
                    <tr key={m.item}>
                      <td>{m.item}</td>
                      <td className="inv-right">
                        {whole(m.qty)} {m.unit}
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
                  {labour.map((l) => (
                    <tr key={l.task}>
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
            </>
          )}
        </div>

        <div className="modal-actions invoice-actions">
          <button className="tool" onClick={props.onClose}>
            Close
          </button>
          <button className="tool" onClick={props.onOpenTypes}>
            Wall types…
          </button>
          <button className="tool" onClick={props.onOpenRates}>
            Rates…
          </button>
          <button className="tool" disabled={empty} onClick={props.onSavePdf}>
            Save as PDF
          </button>
          <button className="tool go-button" disabled={empty} onClick={props.onCreateInvoice}>
            Create invoice
          </button>
        </div>
      </div>
    </div>
  );
}
