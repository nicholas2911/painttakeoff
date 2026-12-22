import { useEscape } from '../../../useEscape';
import { fmtMoney } from '../../../money';
import type { BusinessProfile } from '../../../invoice/business';
import { EDGE_KINDS, iceCourses, partsOff, roofWarnings, squares, type EdgeKind, type Estimate, type Takeoff } from '../estimate';
import { JOB_PARTS, type ExteriorJob } from '../job';
import { pitchText } from './ExteriorBits';

const whole = (x: number) => Math.round(x).toLocaleString('en-CA');
/** Small counts by the hundredth (2.35 squares), the rest whole. */
const amount = (x: number) => (Number.isInteger(x) ? whole(x) : (Math.round(x * 100) / 100).toLocaleString('en-CA'));
const hrs = (x: number) => `${x.toFixed(1)} hr`;
const EDGE_NAMES: Record<EdgeKind, string> = { eave: 'Eaves', rake: 'Rakes', ridge: 'Ridges', hip: 'Hips', valley: 'Valleys' };

/**
 * The Exterior estimate: price by scope, the walls and roof slopes with
 * their true sizes, roof edges, the material list for the supplier and the
 * labour hours. Prints as one document (Save as PDF).
 */
export default function ExteriorEstimateView(props: {
  business: BusinessProfile;
  projectName: string;
  client: string;
  job: ExteriorJob;
  takeoff: Takeoff;
  estimate: Estimate;
  pageLabelOf(n: number): string;
  /** The price book is untouched: its numbers are starting values. */
  starterRates: boolean;
  onOpenJob(): void;
  onOpenRates(): void;
  onSavePdf(): void;
  onCreateInvoice(): void;
  onClose(): void;
}) {
  const { takeoff: t, estimate: e, job } = props;
  useEscape(props.onClose);
  const today = new Date().toLocaleDateString('en-CA', { year: 'numeric', month: 'long', day: 'numeric' });
  const materials = e.scopes.flatMap((s) => s.materials);
  const labour = e.scopes.flatMap((s) => s.labour);
  const empty = e.scopes.length === 0;
  const off = partsOff(job, JOB_PARTS);
  const used = [...t.siding, ...t.roofs].map((r) => r.product);
  const noPrice = [...new Set(used.filter((p) => p.price <= 0).map((p) => p.code))];
  const edges = EDGE_KINDS.filter((k) => t.edgeFt[k].plan > 0);
  const iceFt = t.roofs.map((r) => iceCourses(job, r.pitch) * 3);
  const iceUp = [...new Set([Math.min(...iceFt), Math.max(...iceFt)])].join(' to ');
  const eavesNoGutters = t.edgeFt.eave.plan > 0 && t.gutters.ft <= 0 && job.parts.gutters;

  return (
    <div className="modal-backdrop invoice-backdrop">
      <div className="modal invoice-modal proposal-modal" role="dialog" aria-label="Exterior estimate">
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
              <div className="inv-billto-name">Exterior</div>
            </div>
          </div>

          {props.starterRates && (
            <p className="we-note we-warn">
              These prices use the <strong>starting rates</strong>. Set your own costs and crew rates (Rates…) before
              you send this.
            </p>
          )}
          {noPrice.length > 0 && (
            <p className="we-note we-warn">
              {noPrice.join(', ')} {noPrice.length === 1 ? 'has' : 'have'} no price yet: set it in This job….
            </p>
          )}
          {t.unpriced > 0 && (
            <p className="we-note we-warn">
              {t.unpriced} area{t.unpriced === 1 ? '' : 's'} left out: add a siding or roofing product in This job….
            </p>
          )}
          {t.loose > 0 && (
            <p className="we-note we-warn">
              {t.loose} door{t.loose === 1 ? ' or window isn’t' : 's or windows aren’t'} placed on a wall, so{' '}
              {t.loose === 1 ? 'it doesn’t' : 'they don’t'} come off the siding or get trim. Pick the siding it comes off
              in the Measurements list.
            </p>
          )}
          {roofWarnings(t).map((w) => (
            <p key={w} className="we-note we-warn">
              {w}
            </p>
          ))}
          {eavesNoGutters && (
            <p className="we-note we-warn">
              No gutters in this price. Trace them with Gutter, or tick “Hang a gutter on every eave traced” in This job….
            </p>
          )}
          {off.length > 0 && !empty && (
            <p className="we-note we-warn">Not in this job: {off.join(', ')} (change it in This job…).</p>
          )}

          {empty ? (
            <p className="prop-empty">
              {off.length === JOB_PARTS.length
                ? 'Every part of this job is switched off. Turn on what it includes in This job….'
                : 'Nothing to price yet. Trace walls with Siding, gables with Siding area, and roof slopes with Roof on the roof plan.'}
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
                    <td className="inv-right" data-testid="exterior-price">
                      {fmtMoney(e.price)}
                    </td>
                  </tr>
                </tfoot>
              </table>

              {t.siding.length > 0 && (
                <>
                  <h3 className="prop-h">Siding</h3>
                  <table className="inv-table we-table" aria-label="Siding areas">
                    <thead>
                      <tr>
                        <th>Wall</th>
                        <th>Page</th>
                        <th>Siding</th>
                        <th className="inv-right">Size</th>
                        <th className="inv-right">Openings</th>
                        <th className="inv-right">To cover</th>
                      </tr>
                    </thead>
                    <tbody>
                      {t.siding.map((r) => (
                        <tr key={r.id}>
                          <td>{r.label}</td>
                          <td>{props.pageLabelOf(r.pageNum)}</td>
                          <td>
                            <strong>{r.product.code}</strong>
                          </td>
                          <td className="inv-right">{whole(r.grossSF)} sq ft</td>
                          <td className="inv-right">{r.openingsSF > 0 ? `−${whole(r.openingsSF)}` : '—'}</td>
                          <td className="inv-right">{whole(r.netSF)} sq ft</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </>
              )}

              {t.roofs.length > 0 && (
                <>
                  <h3 className="prop-h">Roof slopes</h3>
                  <table className="inv-table we-table" aria-label="Roof slopes">
                    <thead>
                      <tr>
                        <th>Slope</th>
                        <th>Page</th>
                        <th>Roofing</th>
                        <th className="inv-right">Pitch</th>
                        <th className="inv-right">On the plan</th>
                        <th className="inv-right">True size</th>
                      </tr>
                    </thead>
                    <tbody>
                      {t.roofs.map((r) => (
                        <tr key={r.id}>
                          <td>{r.label}</td>
                          <td>{props.pageLabelOf(r.pageNum)}</td>
                          <td>
                            <strong>{r.product.code}</strong>
                          </td>
                          <td className="inv-right">{pitchText(r.pitch)}</td>
                          <td className="inv-right">{whole(r.planSF)} sq ft</td>
                          <td className="inv-right">{whole(r.roofSF)} sq ft</td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="we-sub">
                        <td colSpan={5}>
                          {squares(e.roofSF)} squares; {Math.round(e.roofWaste * 1000) / 10}% waste added to the order
                        </td>
                        <td className="inv-right">{whole(e.roofSF)} sq ft</td>
                      </tr>
                    </tfoot>
                  </table>
                </>
              )}

              {edges.length > 0 && (
                <>
                  <h3 className="prop-h">Roof edges</h3>
                  <table className="inv-table we-table" aria-label="Roof edges">
                    <thead>
                      <tr>
                        <th>Edge</th>
                        <th className="inv-right">On the plan</th>
                        <th className="inv-right">True length</th>
                      </tr>
                    </thead>
                    <tbody>
                      {edges.map((k) => (
                        <tr key={k}>
                          <td>{EDGE_NAMES[k]}</td>
                          <td className="inv-right">{whole(t.edgeFt[k].plan)} ft</td>
                          <td className="inv-right">{whole(t.edgeFt[k].real)} ft</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {t.iceSF > 0 && (
                    <p className="we-note">
                      Ice-and-water: {iceUp} ft up from the eaves{t.edgeFt.valley.plan > 0 ? ' and along the valleys' : ''}. Check your local code: some roofs and climates need more.
                    </p>
                  )}
                </>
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
                  {materials.map((m, i) => (
                    <tr key={`${m.item}-${i}`}>
                      <td>{m.item}</td>
                      <td className="inv-right">
                        {amount(m.qty)} {m.unit}
                      </td>
                      <td className="inv-right">{fmtMoney(m.unitCost)}</td>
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
                        {whole(l.qty)} {l.unit}
                      </td>
                      <td className="inv-right">{l.rate < 10 ? l.rate.toFixed(1) : whole(l.rate)}</td>
                      <td className="inv-right">{l.hours.toFixed(1)}</td>
                      <td className="inv-right">{fmtMoney(l.cost)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {(job.storeys > 1 || t.roofs.some((r) => r.pitch > 6)) && (
                <p className="we-note">Rates per hour are already slowed for height and steep roofs.</p>
              )}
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
