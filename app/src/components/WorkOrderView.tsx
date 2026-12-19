import { useEffect } from 'react';
import type { BusinessProfile } from '../quote/business';
import type { PaintCode } from '../quote/paintCodes';
import { packText, type PaintOrderLine } from '../quote/materials';
import type { WorkOrder } from '../quote/workOrder';

const SF = (x: number) => (Math.abs(x) < 0.5 ? '' : Math.round(x).toLocaleString('en-CA'));
const N = (x: number) => (x ? String(x) : '');

/**
 * The crew's work order: rooms with what to paint in each, the colours, and
 * the paint to bring. No prices anywhere, so it can go straight to the
 * painters. Prints to PDF like the proposal.
 */
export default function WorkOrderView(props: {
  business: BusinessProfile;
  client: string;
  projectName: string;
  order: WorkOrder;
  paint: PaintOrderLine[];
  codes: PaintCode[];
  notes: string;
  onNotesChange(v: string): void;
  onSavePdf(): void;
  onClose(): void;
}) {
  const { order } = props;
  const today = new Date().toLocaleDateString('en-CA', { year: 'numeric', month: 'long', day: 'numeric' });
  const showHours = order.total.hours > 0.05;
  const showDoors = order.total.doors > 0 || order.total.windows > 0;
  const usedCodes = new Set(order.sheets.flatMap((s) => s.rows.map((r) => r.code)).filter(Boolean));
  const codes = props.codes.filter((c) => usedCodes.has(c.code));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') props.onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [props]);

  return (
    <div className="modal-backdrop invoice-backdrop">
      <div className="modal invoice-modal proposal-modal" role="dialog" aria-label="Work order">
        <div className="invoice-doc proposal-doc work-order-doc">
          <div className="inv-header">
            <div className="inv-from">
              <div className="inv-company">{props.business.name || 'Your business name (Price Book)'}</div>
              {props.business.phone && <div className="inv-from-line">{props.business.phone}</div>}
            </div>
            <div className="inv-meta">
              <div className="inv-title">WORK ORDER</div>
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
          </div>

          <h3 className="prop-h">Notes for the crew</h3>
          <div
            className="prop-block wo-notes"
            contentEditable
            suppressContentEditableWarning
            role="textbox"
            aria-label="Notes for the crew"
            data-placeholder="Click to add notes: access, parking, start time, what to protect…"
            title="Click to edit"
            onBlur={(e) => {
              const v = e.currentTarget.innerText.trim();
              if (v !== props.notes) props.onNotesChange(v);
            }}
          >
            {props.notes}
          </div>

          {order.sheets.length === 0 ? (
            <p className="prop-empty">Nothing measured yet.</p>
          ) : (
            <>
              <h3 className="prop-h">What to paint</h3>
              <table className="inv-table wo-table">
                <thead>
                  <tr>
                    <th>Room / area</th>
                    <th>Colour</th>
                    <th className="inv-right">Walls (SF)</th>
                    <th className="inv-right">Ceiling (SF)</th>
                    <th className="inv-right">Trim (LF)</th>
                    {showDoors && <th className="inv-right">Doors</th>}
                    {showDoors && <th className="inv-right">Windows</th>}
                    {showHours && <th className="inv-right">Hours</th>}
                  </tr>
                </thead>
                {order.sheets.map((s) => (
                  <tbody key={s.pageNum}>
                    <tr className="wo-sheet">
                      <td colSpan={5 + (showDoors ? 2 : 0) + (showHours ? 1 : 0)}>{s.label}</td>
                    </tr>
                    {s.rows.map((r, i) => (
                      <tr key={i}>
                        <td>
                          {r.name}
                          {r.kind !== 'Room' && r.kind !== 'Other' && <span className="wo-kind"> · {r.kind.toLowerCase()}</span>}
                        </td>
                        <td>{r.code}</td>
                        <td className="inv-right">{SF(r.wallsSF)}</td>
                        <td className="inv-right">{SF(r.ceilingSF)}</td>
                        <td className="inv-right">{SF(r.trimLF)}</td>
                        {showDoors && <td className="inv-right">{N(r.doors)}</td>}
                        {showDoors && <td className="inv-right">{N(r.windows)}</td>}
                        {showHours && <td className="inv-right">{r.hours > 0.05 ? r.hours.toFixed(1) : ''}</td>}
                      </tr>
                    ))}
                  </tbody>
                ))}
                <tfoot>
                  <tr className="wo-total">
                    <td>Total</td>
                    <td></td>
                    <td className="inv-right">{SF(order.total.wallsSF)}</td>
                    <td className="inv-right">{SF(order.total.ceilingSF)}</td>
                    <td className="inv-right">{SF(order.total.trimLF)}</td>
                    {showDoors && <td className="inv-right">{N(order.total.doors)}</td>}
                    {showDoors && <td className="inv-right">{N(order.total.windows)}</td>}
                    {showHours && <td className="inv-right">{order.total.hours.toFixed(1)}</td>}
                  </tr>
                </tfoot>
              </table>
              <p className="wo-foot">
                Walls are net of doors and windows
                {order.sheets.some((s) => s.rows.some((r) => r.kind === 'Other' && r.wallsSF < 0))
                  ? '; “Not tied to a room” rows are deductions for openings marked on the sheet but not in a room.'
                  : '.'}
              </p>
            </>
          )}

          {codes.length > 0 && (
            <>
              <h3 className="prop-h">Colours</h3>
              <table className="prop-table">
                <tbody>
                  {codes.map((c) => (
                    <tr key={c.id}>
                      <td>
                        <strong>{c.code}</strong>
                      </td>
                      <td>{[c.product, c.colour, c.sheen].filter(Boolean).join(' · ')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}

          {props.paint.length > 0 && (
            <>
              <h3 className="prop-h">Paint to bring</h3>
              <table className="prop-table">
                <tbody>
                  {props.paint.map((l, i) => (
                    <tr key={i}>
                      <td>
                        <strong>{l.label}</strong>
                        {(l.product || l.colour) && <> · {[l.product, l.colour, l.sheen].filter(Boolean).join(' · ')}</>}
                        <span className="wo-kind"> ({l.surfaces})</span>
                      </td>
                      <td className="num">
                        {l.gallons.toFixed(1)} gal → {packText(l)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}

          <div className="prop-sign">
            <div>
              <div className="prop-sign-line" />
              Job done by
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
