import { priceEach, qtyText, rateText } from '../../shared/lines';
import { useEscape } from '../../../useEscape';
import { fmtMoney } from '../../../money';
import type { BusinessProfile } from '../../../invoice/business';
import { describeFloorCode, type Estimate, type Takeoff } from '../estimate';

const whole = (x: number) => Math.round(x).toLocaleString('en-CA');
const hrs = (x: number) => `${x.toFixed(1)} hr`;
const PLACE = { room: 'Room', floor: 'Floor', wall: 'Tile wall' } as const;

/**
 * The Flooring & Tile estimate: price by scope, the room finish schedule
 * (each area with its finish, size, base and roll layout), the finishes,
 * the material list for the supplier and the labour hours. Prints as one
 * document (Save as PDF).
 */
export default function FlooringEstimateView(props: {
  business: BusinessProfile;
  projectName: string;
  client: string;
  takeoff: Takeoff;
  estimate: Estimate;
  pageLabelOf(n: number): string;
  /** The price book is untouched: its numbers are starting values. */
  starterRates: boolean;
  onOpenCodes(): void;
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
  const empty = e.scopes.length === 0;
  const odd = t.areas.filter((a) => a.roll && a.odd).map((a) => a.label);
  const anyRoll = t.areas.some((a) => a.roll);
  const unpricedPrices = t.codes.filter((q) => q.code.price <= 0).map((q) => q.code.code);

  return (
    <div className="modal-backdrop invoice-backdrop">
      <div className="modal invoice-modal proposal-modal" role="dialog" aria-label="Flooring and Tile estimate">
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
              <div className="inv-billto-name">Flooring &amp; Tile</div>
            </div>
          </div>

          {props.starterRates && (
            <p className="we-note we-warn">
              These prices use the <strong>starting rates</strong>. Set your own costs and crew rates (Rates…) before
              you send this.
            </p>
          )}
          {unpricedPrices.length > 0 && (
            <p className="we-note we-warn">
              {unpricedPrices.join(', ')} {unpricedPrices.length === 1 ? 'has' : 'have'} no product price yet: set it in
              Floor finishes….
            </p>
          )}
          {t.unpriced > 0 && (
            <p className="we-note we-warn">
              {t.unpriced} area{t.unpriced === 1 ? '' : 's'} left out: no finish fits (add a floor finish or wall tile in
              Floor finishes…).
            </p>
          )}

          {odd.length > 0 && (
            <p className="we-note we-warn">
              {odd.join(', ')}: not a plain rectangle, so the roll may be short. Draw it as two or more rectangles, the way
              the strips will be laid.
            </p>
          )}

          {empty ? (
            <p className="prop-empty">
              Nothing to price yet. Fill rooms with Quick Area (the same rooms Paint uses), or draw floors and tile walls
              with Floor and Tile wall.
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
                    <td className="inv-right" data-testid="flooring-price">
                      {fmtMoney(e.price)}
                    </td>
                  </tr>
                </tfoot>
              </table>

              <h3 className="prop-h">Finish schedule</h3>
              <table className="inv-table we-table" aria-label="Finish schedule">
                <thead>
                  <tr>
                    <th>Area</th>
                    <th>Page</th>
                    <th>Finish</th>
                    <th className="inv-right">Size</th>
                    <th className="inv-right">Base</th>
                    <th>Layout</th>
                  </tr>
                </thead>
                <tbody>
                  {t.areas.map((a) => (
                    <tr key={a.id}>
                      <td>
                        {a.label} <span className="we-dim">{PLACE[a.place].toLowerCase()}</span>
                      </td>
                      <td>{props.pageLabelOf(a.pageNum)}</td>
                      <td>
                        <strong>{a.code.code}</strong>
                      </td>
                      <td className="inv-right">{whole(a.areaSF)} sq ft</td>
                      <td className="inv-right">{a.code.base !== 'none' && a.edgeFt > 0 ? `${whole(a.edgeFt)} ft` : '—'}</td>
                      <td className="we-dim">
                        {a.roll
                          ? `${a.roll.strips} strip${a.roll.strips === 1 ? '' : 's'} × ${a.roll.stripFt} ft${a.roll.seams ? `, ${a.roll.seams} seam${a.roll.seams === 1 ? '' : 's'}` : ''}`
                          : ''}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {anyRoll && (
                <p className="we-note">
                  Carpet and sheet vinyl are laid in strips off the roll, the way that uses less, with a trim allowance on
                  each strip. Odd-shaped rooms are treated as the rectangle with the same area and perimeter: check the
                  layout on site.
                </p>
              )}

              <h3 className="prop-h">Finishes</h3>
              <table className="inv-table we-table" aria-label="Finishes">
                <thead>
                  <tr>
                    <th>Finish</th>
                    <th>Built as</th>
                    <th className="inv-right">Areas</th>
                    <th className="inv-right">Area</th>
                  </tr>
                </thead>
                <tbody>
                  {t.codes.map((q) => (
                    <tr key={q.code.id}>
                      <td>
                        <strong>{q.code.code}</strong> {q.code.name}
                      </td>
                      <td className="we-dim">{describeFloorCode(q.code)}</td>
                      <td className="inv-right">{q.count}</td>
                      <td className="inv-right">{whole(q.floorSF + q.wallSF)} sq ft</td>
                    </tr>
                  ))}
                </tbody>
              </table>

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
              {t.transitions > 0 && (
                <p className="we-note">
                  Transitions: one per door or slider on the pages with flooring ({t.transitions}). Set the price to 0 in
                  Rates if a job doesn't need them.
                </p>
              )}
            </>
          )}
        </div>

        <div className="modal-actions invoice-actions">
          <button className="tool" onClick={props.onClose}>
            Close
          </button>
          <button className="tool" onClick={props.onOpenCodes}>
            Floor finishes…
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
