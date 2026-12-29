import { agreedPrice } from '../bids';
import { fmtMoney } from '../money';
import type { ProjectMeta } from '../pdf/projectStore';
import { TOOLS } from '../tools/registry';
import { loadChanges } from '../tools/shared/changeOrders';
import { saveWorkbook } from '../tools/shared/excel';
import { costResult, hasNumbers, loadRealCost, offBy, pct } from '../tools/shared/jobCost';
import { finishedSheets, type FinishedJob } from '../tools/shared/realCostExcel';
import { localDay } from '../dates';

/** Every job with real costs typed in, newest work first. */
export function finishedJobs(projects: readonly ProjectMeta[]): FinishedJob[] {
  return projects.flatMap((p) =>
    TOOLS.flatMap((t): FinishedJob[] => {
      const r = loadRealCost(t.id, p.id);
      if (!r || !hasNumbers(r)) return [];
      const changes = loadChanges(t.id, p.id);
      const c = costResult(r, changes, changes?.base ?? agreedPrice(p.bid, t.id) ?? r.plan.price);
      const labour = c.rows.filter((x) => x.plannedHours !== undefined);
      return [
        {
          projectId: p.id, toolId: t.id, project: p.name, client: p.company, trade: t.name, c,
          plannedHours: labour.reduce((s, x) => s + x.plannedHours!, 0),
          hours: labour.length && labour.every((x) => x.hours !== null && !x.partly) ? labour.reduce((s, x) => s + x.hours!, 0) : null,
        },
      ];
    }),
  );
}

const over = (d: number | null) => (d === null ? '–' : Math.abs(d) < 0.0005 ? 'as priced' : `${pct(d)} ${d > 0 ? 'over' : 'under'}`);

/** On the bids page: how the finished jobs came out against their prices. */
export default function FinishedJobs(props: { projects: readonly ProjectMeta[]; onOpen(projectId: string, toolId: string): void; showToast(m: string): void }) {
  const jobs = finishedJobs(props.projects);
  if (!jobs.length) return null;
  const done = jobs.filter((j) => !j.c.missing.length);
  // Two or more finished in a trade say something about its prices.
  const byTrade = TOOLS.flatMap((t) => {
    const own = done.filter((j) => j.toolId === t.id);
    if (own.length < 2) return [];
    const sum = (f: (j: FinishedJob) => number, of = own) => of.reduce((s, j) => s + f(j), 0);
    const timed = own.filter((j) => j.hours !== null && j.plannedHours > 0);
    const hours = timed.length >= 2 ? offBy(sum((j) => j.plannedHours, timed), sum((j) => j.hours!, timed)) : null;
    return [`${t.name}, over ${own.length} jobs: cost ${over(offBy(sum((j) => j.c.planned), sum((j) => j.c.real)))}${hours === null ? '' : `, hours ${over(hours)}`}.`];
  });
  return (
    <section>
      <h2 className="dash-section-title">
        What they really cost<span className="dash-count-pill">{jobs.length}</span>
      </h2>
      <table className="activity-table finished-table" aria-label="What they really cost">
        <thead>
          <tr>
            <th>Job</th>
            <th>Trade</th>
            <th>Priced to cost</th>
            <th>Really cost</th>
            <th>Left over</th>
          </tr>
        </thead>
        <tbody>
          {jobs.map(({ c, ...j }) => (
            <tr key={`${j.projectId}-${j.toolId}`}>
              <td>
                <button className="bid-name" title="Open its real cost" onClick={() => props.onOpen(j.projectId, j.toolId)}>
                  {j.project}
                </button>
                {j.client && <span className="activity-sub">{j.client}</span>}
              </td>
              <td>{j.trade}</td>
              <td>{fmtMoney(c.planned)}</td>
              <td>
                {fmtMoney(c.real)}
                <span className="activity-sub">{c.missing.length ? 'so far' : over(offBy(c.planned, c.real))}</span>
              </td>
              <td>
                {c.missing.length ? '–' : fmtMoney(c.left)}
                {!c.missing.length && c.charged > 0 && <span className="activity-sub">{c.left < 0 ? '−' : ''}{pct(c.left / c.charged)} of the price</span>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {byTrade.map((x) => (
        <p className="tools-note finished-trend" key={x}>{x}</p>
      ))}
      <button
        className="tool"
        onClick={() => {
          saveWorkbook(`Finished jobs-${localDay(new Date())}.xlsx`, finishedSheets(jobs));
          props.showToast('Excel file ready. Choose where to save it.');
        }}
      >
        All of them in Excel
      </button>
    </section>
  );
}
