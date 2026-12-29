import { rowsOnce, timesText } from '../../../areas';
import EstimateDoc, { Warn } from '../../shared/EstimateDoc';
import { whole } from '../../shared/lines';
import { EDGE_KINDS, iceCourses, partsOff, roofWarnings, squares, type EdgeKind, type Estimate, type Takeoff } from '../estimate';
import { JOB_PARTS, type ExteriorJob } from '../job';
import { pitchText } from './ExteriorBits';

const EDGE_NAMES: Record<EdgeKind, string> = { eave: 'Eaves', rake: 'Rakes', ridge: 'Ridges', hip: 'Hips', valley: 'Valleys' };

/**
 * The Exterior estimate: price by scope, the walls and roof slopes with
 * their true sizes, roof edges, the material list for the supplier and the
 * labour hours. Prints as one document (Save as PDF).
 */
export default function ExteriorEstimateView(props: {
  projectName: string;
  client: string;
  job: ExteriorJob;
  takeoff: Takeoff;
  estimate: Estimate;
  pageLabelOf(n: number): string;
  onOpenJob(): void;
  onOpenRates(): void;
  onCreateInvoice(): void;
  onClose(): void;
}) {
  const { takeoff: t, estimate: e, job } = props;
  const off = partsOff(job, JOB_PARTS);
  const used = [...t.siding, ...t.roofs].map((r) => r.product);
  const noPrice = [...new Set(used.filter((p) => p.price <= 0).map((p) => p.code))];
  const edges = EDGE_KINDS.filter((k) => t.edgeFt[k].real > 0);
  const iceFt = t.roofs.map((r) => iceCourses(job, r.pitch) * 3);
  const iceUp = [...new Set([Math.min(...iceFt), Math.max(...iceFt)])].join(' to ');
  const eavesNoGutters = t.edgeFt.eave.real > 0 && t.gutters.ft <= 0 && job.parts.gutters;

  return (
    <EstimateDoc
      {...props}
      trade="Exterior"
      toolId="exterior"
      scopes={e.scopes}
      totals={e}
      warnings={
        <>
          {noPrice.length > 0 && (
            <Warn>
              {noPrice.join(', ')} {noPrice.length === 1 ? 'has' : 'have'} no price yet: set it in This job….
            </Warn>
          )}
          {t.unpriced > 0 && (
            <Warn>
              {t.unpriced} area{t.unpriced === 1 ? '' : 's'} left out: add a siding or roofing product in This job….
            </Warn>
          )}
          {t.loose > 0 && (
            <Warn>
              {t.loose} door{t.loose === 1 ? ' or window isn’t' : 's or windows aren’t'} placed on a wall, so{' '}
              {t.loose === 1 ? 'it doesn’t' : 'they don’t'} come off the siding or get trim. Pick the siding it comes off
              in the Measurements list.
            </Warn>
          )}
          {roofWarnings(t).map((w) => (
            <Warn key={w}>
              {w}
            </Warn>
          ))}
          {eavesNoGutters && (
            <Warn>
              No gutters in this price. Trace them with Gutter, or tick “Hang a gutter on every eave traced” in This job….
            </Warn>
          )}
          {off.length > 0 && e.scopes.length > 0 && (
            <Warn>Not in this job: {off.join(', ')} (change it in This job…).</Warn>
          )}
        </>
      }
      emptyText={
        off.length === JOB_PARTS.length
          ? 'Every part of this job is switched off. Turn on what it includes in This job….'
          : 'Nothing to price yet. Trace walls with Siding, gables with Siding area, and roof slopes with Roof on the roof plan. No roof plan? Type the sizes from a roof report in This job….'
      }
      labourNote={
        job.storeys > 1 || t.roofs.some((r) => r.pitch > 6)
          ? 'Rates per hour are already slowed for height and steep roofs.'
          : undefined
      }
    >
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
                {rowsOnce(t.siding).map(({ row: r, n }) => (
                  <tr key={r.id}>
                    <td>
                      {r.label}
                      {timesText(n)}
                    </td>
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
                {rowsOnce(t.roofs).map(({ row: r, n }) => (
                  <tr key={r.id}>
                    <td>
                      {r.label}
                      {timesText(n)}
                    </td>
                    <td>{r.typed ? 'From a report' : props.pageLabelOf(r.pageNum)}</td>
                    <td>
                      <strong>{r.product.code}</strong>
                    </td>
                    <td className="inv-right">{pitchText(r.pitch)}</td>
                    <td className="inv-right">{r.typed ? '—' : `${whole(r.planSF)} sq ft`}</td>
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
                    <td className="inv-right">{t.edgeFt[k].plan > 0 ? `${whole(t.edgeFt[k].plan)} ft` : '—'}</td>
                    <td className="inv-right">{whole(t.edgeFt[k].real)} ft</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {t.iceSF > 0 && (
              <p className="we-note">
                Ice-and-water: {iceUp} ft up from the eaves{t.edgeFt.valley.real > 0 ? ' and along the valleys' : ''}. Check your local code: some roofs and climates need more.
              </p>
            )}
          </>
        )}
    </EstimateDoc>
  );
}
