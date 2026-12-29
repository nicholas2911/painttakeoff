import EstimateDoc, { Warn } from '../../shared/EstimateDoc';
import { whole } from '../../shared/lines';
import { plumbingWarnings, type Estimate, type Takeoff } from '../estimate';
import { groupName, type PlumbingJob } from '../job';

/**
 * The Plumbing estimate: price by scope, the fixture count by sheet, the
 * pipe with what was added to the plan's lengths, hours by stage, then the
 * supplier's list and the hours.
 */
export default function PlumbingEstimateView(props: {
  projectName: string;
  client: string;
  job: PlumbingJob;
  takeoff: Takeoff;
  estimate: Estimate;
  pageLabelOf(n: number): string;
  onOpenJob(): void;
  onOpenRates(): void;
  onCreateInvoice(): void;
  onClose(): void;
}) {
  const { takeoff: t, estimate: e, job } = props;
  const pipes = t.pipes.filter((r) => r.ft > 0);
  const others = t.fixtures.filter((r) => r.fixture.supplied).map((r) => r.fixture.name || r.fixture.code);
  const byOthers = !job.dig && pipes.some((r) => r.pipe.use === 'buried');
  const ft = (x: number) => (x > 0 ? `${whole(x)} ft` : '—');

  return (
    <EstimateDoc
      {...props}
      trade="Plumbing"
      toolId="plumbing"
      scopes={e.scopes}
      totals={e}
      warnings={
        <>
          {plumbingWarnings(t, job).map((w) => (
            <Warn key={w}>{w}</Warn>
          ))}
        </>
      }
      notes={[
        ...(others.length > 0 ? [`Supplied by others, installed by us: ${others.join(', ')}.`] : []),
        ...(byOthers ? ['Digging and backfill for the under-slab drains is by others.'] : []),
      ]}
      emptyText="Nothing to price yet. Use Count to box one symbol, link it to a fixture in the Measurements list, then trace the pipe with Measure."
      labourNote={job.condition === 'normal' ? undefined : 'Rates per hour are already slowed for this job’s working conditions.'}
    >
      {t.fixtures.length > 0 && (
        <>
          <h3 className="prop-h">Fixtures</h3>
          <table className="inv-table we-table" aria-label="Fixtures">
            <thead>
              <tr>
                <th>Code</th>
                <th>Fixture</th>
                <th>Kind</th>
                <th>Where</th>
                <th className="inv-right">Count</th>
              </tr>
            </thead>
            <tbody>
              {t.fixtures.map((r) => (
                <tr key={r.fixture.id}>
                  <td>
                    <strong>{r.fixture.code}</strong>
                  </td>
                  <td>{r.fixture.name}</td>
                  <td>{groupName(r.fixture.group)}</td>
                  <td>
                    {[...r.pages.map((p) => `${props.pageLabelOf(p.pageNum)}: ${p.count}`), ...(r.typed ? [`added: ${r.typed}`] : [])].join(', ')}
                  </td>
                  <td className="inv-right">{whole(r.count)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="we-sub">
                <td colSpan={4}>All fixtures</td>
                <td className="inv-right">{whole(e.fixtureCount)}</td>
              </tr>
            </tfoot>
          </table>
        </>
      )}

      {pipes.length > 0 && (
        <>
          <h3 className="prop-h">Pipe</h3>
          <table className="inv-table we-table" aria-label="Pipe">
            <thead>
              <tr>
                <th>Pipe</th>
                <th className="inv-right">Traced</th>
                <th className="inv-right">At fixtures</th>
                <th className="inv-right">Risers</th>
                <th className="inv-right">To install</th>
              </tr>
            </thead>
            <tbody>
              {pipes.map((r) => (
                <tr key={r.pipe.id}>
                  <td>
                    <strong>{r.pipe.code}</strong> {r.pipe.name}
                  </td>
                  {r.pipe.avgFt !== null ? (
                    <td className="inv-right" colSpan={2}>
                      {whole(r.hookups)} hookup{r.hookups === 1 ? '' : 's'} at {r.pipe.avgFt} ft each
                    </td>
                  ) : (
                    <>
                      <td className="inv-right">{ft(r.planFt)}</td>
                      <td className="inv-right">{ft(r.addedFt)}</td>
                    </>
                  )}
                  <td className="inv-right">{ft(r.riserFt)}</td>
                  <td className="inv-right">{ft(r.ft)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {job.fittingsBy === 'count' && (
            <p className="we-note">Elbows, tees, wyes and couplings are counted from the runs traced, not from a shop drawing: check them before ordering.</p>
          )}
          <p className="we-note">Pipe sizes are the ones picked for this job. Check them, the slopes and the venting against the plumbing code.</p>
        </>
      )}

      {e.labourHours > 0 && (
        <>
          <h3 className="prop-h">Hours by stage</h3>
          <table className="inv-table we-table" aria-label="Hours by stage">
            <tbody>
              {([['Underground', e.stages.underground], ['Rough-in and tests', e.stages.rough], ['Finish', e.stages.finish]] as const)
                .filter(([, h]) => h > 0)
                .map(([name, h]) => (
                  <tr key={name}>
                    <td>{name}</td>
                    <td className="inv-right">{h.toFixed(1)} hr</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </>
      )}
    </EstimateDoc>
  );
}
