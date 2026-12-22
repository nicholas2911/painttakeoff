import EstimateDoc, { Warn } from '../../shared/EstimateDoc';
import { whole } from '../../shared/lines';
import type { BusinessProfile } from '../../../invoice/business';
import { electricalWarnings, type Estimate, type Takeoff } from '../estimate';
import { systemName, type ElectricalJob } from '../job';

/**
 * The Electrical estimate: price by scope, the device count by sheet, the
 * wire with what was added to the plan's lengths, the breakers, then the
 * supplier's list and the hours.
 */
export default function ElectricalEstimateView(props: {
  business: BusinessProfile;
  projectName: string;
  client: string;
  job: ElectricalJob;
  takeoff: Takeoff;
  estimate: Estimate;
  pageLabelOf(n: number): string;
  starterRates: boolean;
  onOpenJob(): void;
  onOpenRates(): void;
  onSavePdf(): void;
  onCreateInvoice(): void;
  onClose(): void;
}) {
  const { takeoff: t, estimate: e, job } = props;
  const wires = t.wires.filter((r) => r.ft > 0);
  const others = t.devices.filter((r) => r.device.supplied).map((r) => r.device.name || r.device.code);

  return (
    <EstimateDoc
      {...props}
      trade="Electrical"
      toolId="electrical"
      scopes={e.scopes}
      totals={e}
      notes={
        <>
          {electricalWarnings(t, job).map((w) => (
            <Warn key={w}>{w}</Warn>
          ))}
          {others.length > 0 && <p className="we-note">Supplied by others, installed by us: {others.join(', ')}.</p>}
        </>
      }
      emptyText="Nothing to price yet. Use Count to box one symbol, link it to a device in the Measurements list, then trace the wiring with Measure."
      labourNote={job.condition === 'normal' ? undefined : 'Rates per hour are already slowed for this job’s working conditions.'}
    >
      {t.devices.length > 0 && (
        <>
          <h3 className="prop-h">Devices</h3>
          <table className="inv-table we-table" aria-label="Devices">
            <thead>
              <tr>
                <th>Code</th>
                <th>Device</th>
                <th>System</th>
                <th>Where</th>
                <th className="inv-right">Count</th>
              </tr>
            </thead>
            <tbody>
              {t.devices.map((r) => (
                <tr key={r.device.id}>
                  <td>
                    <strong>{r.device.code}</strong>
                  </td>
                  <td>{r.device.name}</td>
                  <td>{systemName(r.device.system)}</td>
                  <td>
                    {[...r.pages.map((p) => `${props.pageLabelOf(p.pageNum)}: ${p.count}`), ...(r.typed ? [`added: ${r.typed}`] : [])].join(', ')}
                  </td>
                  <td className="inv-right">{whole(r.count)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="we-sub">
                <td colSpan={4}>All devices</td>
                <td className="inv-right">{whole(e.deviceCount)}</td>
              </tr>
            </tfoot>
          </table>
        </>
      )}

      {wires.length > 0 && (
        <>
          <h3 className="prop-h">Wiring</h3>
          <table className="inv-table we-table" aria-label="Wiring">
            <thead>
              <tr>
                <th>Wire</th>
                <th className="inv-right">Traced</th>
                <th className="inv-right">Drops and slack</th>
                <th className="inv-right">To install</th>
              </tr>
            </thead>
            <tbody>
              {wires.map((r) => (
                <tr key={r.wire.id}>
                  <td>
                    <strong>{r.wire.code}</strong> {r.wire.name}
                  </td>
                  {r.wire.avgFt !== null ? (
                    <td className="inv-right" colSpan={2}>
                      {whole(r.devices)} devices at {r.wire.avgFt} ft each
                    </td>
                  ) : (
                    <>
                      <td className="inv-right">{whole(r.planFt)} ft</td>
                      <td className="inv-right">{whole(r.addedFt)} ft</td>
                    </>
                  )}
                  <td className="inv-right">
                    {whole(r.ft)} ft{r.pullFt > 0 ? ` of pipe, ${whole(r.pullFt)} ft of wire in it` : ''}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}

      {t.breakers.length > 0 && (
        <>
          <h3 className="prop-h">Breakers</h3>
          <table className="inv-table we-table" aria-label="Breakers">
            <thead>
              <tr>
                <th>Breaker</th>
                <th className="inv-right">On runs</th>
                <th className="inv-right">Added</th>
                <th className="inv-right">Spaces</th>
              </tr>
            </thead>
            <tbody>
              {t.breakers.map((r) => (
                <tr key={r.breaker.id}>
                  <td>{r.breaker.name}</td>
                  <td className="inv-right">{r.branch + r.feeder}</td>
                  <td className="inv-right">{r.typed || '—'}</td>
                  <td className="inv-right">{(r.branch + r.feeder + r.typed) * r.breaker.poles}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="we-sub">
                <td colSpan={3}>Panel spaces needed</td>
                <td className="inv-right">{t.spaces}</td>
              </tr>
            </tfoot>
          </table>
          <p className="we-note">Wire and breaker sizes are the ones picked for this job. Check them against the electrical code and the panel schedule.</p>
        </>
      )}
    </EstimateDoc>
  );
}
