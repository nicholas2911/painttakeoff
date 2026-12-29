import EstimateDoc, { Warn } from '../../shared/EstimateDoc';
import { whole } from '../../shared/lines';
import { ductFitsOf, ductName, hvacWarnings, SHAPE, type Estimate, type Takeoff } from '../estimate';
import { groupName, insulName, noDuctFits, type HvacJob } from '../job';
import { sizeWithUnit } from '../size';

/**
 * The HVAC estimate: price by scope, the equipment and diffusers by sheet,
 * the duct by size with its gauge and weight, the metal by gauge for the
 * shop or supplier, flex and pipe, then the material list and the hours.
 */
export default function HvacEstimateView(props: {
  projectName: string;
  client: string;
  job: HvacJob;
  takeoff: Takeoff;
  estimate: Estimate;
  pageLabelOf(n: number): string;
  onOpenJob(): void;
  onOpenRates(): void;
  onCreateInvoice(): void;
  onClose(): void;
}) {
  const { takeoff: t, estimate: e, job } = props;
  const others = t.items.filter((r) => r.item.supplied).map((r) => r.item.name || r.item.code);
  const ft = (x: number) => (x > 0 ? `${whole(x)} ft` : '—');
  const share = Math.round(job.fittings * 1000) / 10;
  const fits = t.ducts.map((r) => ductFitsOf(r, job)).reduce((a, b) => ({ elbow: a.elbow + b.elbow, branch: a.branch + b.branch, change: a.change + b.change }), noDuctFits());
  const total = (k: 'sf' | 'lb') => t.ducts.reduce((s, r) => s + r[k], 0);
  const runs = [
    ...t.flex.map((r) => ({ key: `flex-${r.dia}`, name: <>Flex duct, {sizeWithUnit([r.dia], job.sizeUnit)}</>, r })),
    ...t.pipes.map((r) => ({ key: r.pipe.id, name: <><strong>{r.pipe.code}</strong> {r.pipe.name}</>, r })),
  ];

  return (
    <EstimateDoc
      {...props}
      trade="HVAC"
      toolId="hvac"
      scopes={e.scopes}
      totals={e}
      warnings={
        <>
          {hvacWarnings(t, job).map((w) => (
            <Warn key={w}>{w}</Warn>
          ))}
        </>
      }
      notes={[
        ...(others.length > 0 ? [`Supplied by others, installed by us: ${others.join(', ')}.`] : []),
        ...(!job.balance && e.scopes.length > 0 ? ['Testing and balancing isn’t in this price.'] : []),
      ]}
      emptyText="Nothing to price yet. Use Count to box one diffuser, link it to an item in the Measurements list, then trace the duct with Measure."
      labourNote={job.condition === 'normal' ? undefined : 'Site rates per hour are already slowed for this job’s working conditions.'}
    >
      {t.items.length > 0 && (
        <>
          <h3 className="prop-h">Equipment and diffusers</h3>
          <table className="inv-table we-table" aria-label="Equipment and diffusers">
            <thead>
              <tr>
                <th>Code</th>
                <th>Item</th>
                <th>Kind</th>
                <th>Where</th>
                <th className="inv-right">Count</th>
              </tr>
            </thead>
            <tbody>
              {t.items.map((r) => (
                <tr key={r.item.id}>
                  <td>
                    <strong>{r.item.code}</strong>
                  </td>
                  <td>{r.item.name}</td>
                  <td>{groupName(r.item.group)}</td>
                  <td>
                    {[...r.pages.map((p) => `${props.pageLabelOf(p.pageNum)}: ${p.count}`), ...(r.typed ? [`added: ${r.typed}`] : [])].join(', ')}
                  </td>
                  <td className="inv-right">{whole(r.count)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}

      {t.ducts.length > 0 && (
        <>
          <h3 className="prop-h">Sheet metal duct</h3>
          <table className="inv-table we-table" aria-label="Sheet metal duct">
            <thead>
              <tr>
                <th>Duct</th>
                <th>Insulation</th>
                <th className="inv-right">Gauge</th>
                <th className="inv-right">Traced</th>
                <th className="inv-right">At items</th>
                <th className="inv-right">Risers</th>
                <th className="inv-right">Metal</th>
                <th className="inv-right">Weight</th>
              </tr>
            </thead>
            <tbody>
              {t.ducts.map((r) => (
                <tr key={`${r.kind}-${r.size.join('x')}-${r.insul}`}>
                  <td>{ductName(r, job)}</td>
                  <td>{r.insul === 'none' ? '—' : insulName(r.insul)}</td>
                  <td className="inv-right">{r.gauge}</td>
                  <td className="inv-right">{ft(r.planFt)}</td>
                  <td className="inv-right">{ft(r.addedFt)}</td>
                  <td className="inv-right">{ft(r.riserFt)}</td>
                  <td className="inv-right">{whole(r.sf)} sq ft</td>
                  <td className="inv-right">{whole(r.lb)} lb</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="we-sub">
                <td colSpan={6}>Straight duct, before fittings</td>
                <td className="inv-right">{whole(total('sf'))} sq ft</td>
                <td className="inv-right">{whole(total('lb'))} lb</td>
              </tr>
            </tfoot>
          </table>

          <h3 className="prop-h">Duct metal by gauge</h3>
          <table className="inv-table we-table" aria-label="Duct metal by gauge">
            <thead>
              <tr>
                <th>Duct</th>
                <th className="inv-right">Gauge</th>
                <th className="inv-right">Metal, with fittings</th>
                <th className="inv-right">Weight, with fittings</th>
                <th className="inv-right">Order, with scrap</th>
              </tr>
            </thead>
            <tbody>
              {e.metal.map((r) => (
                <tr key={`${r.shape}-${r.gauge}`}>
                  <td>{SHAPE[r.shape]}</td>
                  <td className="inv-right">{r.gauge}</td>
                  <td className="inv-right">{whole(r.sf)} sq ft</td>
                  <td className="inv-right">{whole(r.lb)} lb</td>
                  <td className="inv-right">{whole(r.orderLb)} lb</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="we-note">
            {job.fittingsBy === 'count'
              ? `Fittings are counted from the plan: ${whole(fits.elbow)} elbows, ${whole(fits.branch)} branches and ${whole(fits.change)} size changes. Check them against the drawings.`
              : <span className="mine-only">Fittings are priced as {share}% on top of the straight duct.</span>}{' '}
            Sizes are the ones typed for this job, and gauges come from your gauge table: check both against the drawings and the specification.
          </p>
        </>
      )}

      {runs.length > 0 && (
        <>
          <h3 className="prop-h">Flex and pipe</h3>
          <table className="inv-table we-table" aria-label="Flex and pipe">
            <thead>
              <tr>
                <th>What</th>
                <th className="inv-right">Traced</th>
                <th className="inv-right">At items</th>
                <th className="inv-right">Risers</th>
                <th className="inv-right">To install</th>
              </tr>
            </thead>
            <tbody>
              {runs.map(({ key, name, r }) => (
                <tr key={key}>
                  <td>{name}</td>
                  <td className="inv-right">{ft(r.planFt)}</td>
                  <td className="inv-right">{ft(r.addedFt)}</td>
                  <td className="inv-right">{ft(r.riserFt)}</td>
                  <td className="inv-right">{ft(r.ft)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </EstimateDoc>
  );
}
