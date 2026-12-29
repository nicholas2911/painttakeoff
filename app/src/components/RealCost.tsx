import { useState } from 'react';
import { localDay } from '../dates';
import { usePaper } from '../invoice/paper';
import { fmtMoney } from '../money';
import { loadChanges } from '../tools/shared/changeOrders';
import { saveWorkbook } from '../tools/shared/excel';
import {
  CHANGES, comparedWith, costResult, freshCost, hasNumbers, lessons, loadRealCost, offBy, OTHER, pct, planRate, realCostPrefix,
  type Bill, type CostPlan, type CostRow, type RealCost as Cost,
} from '../tools/shared/jobCost';
import { round2 } from '../tools/shared/lines';
import { useEscape } from '../useEscape';
import { signed } from './ChangeOrders';
import Letterhead from './Letterhead';
import { PaperNumber, PaperText, PrintAs, saveRow, uid, Who } from './paperBits';
import { EditableBlock } from './proposalParts';
import { realCostSheets } from '../tools/shared/realCostExcel';

const hrs = (x: number) => `${x.toFixed(1)} hr`;

/** Over the price in red, under it in green, in words for a black-and-white
 *  printer. */
function Diff(props: { planned: number; real: number | null; hours?: boolean }) {
  if (props.real === null) return <span className="we-dim">–</span>;
  const d = props.real - props.planned;
  if (Math.abs(d) < 0.005) return <span className="we-dim">as priced</span>;
  const share = offBy(props.planned, props.real);
  return (
    <span className={d > 0 ? 'cost-over' : 'cost-under'}>
      {props.hours ? hrs(Math.abs(d)) : fmtMoney(Math.abs(d))} {d > 0 ? 'over' : 'under'}
      {share !== null && <div className="we-dim">{pct(share)}</div>}
    </span>
  );
}

/** What the job really cost, next to what it was priced to cost. Only the
 *  user's own numbers: nothing is filled in for them. */
export default function RealCost(props: {
  trade: string;
  toolId: string;
  projectName: string;
  client: string;
  /** As it's priced now; null when a price is missing. */
  plan: CostPlan | null;
  /** What it was sent or agreed at, when the bid says. */
  agreed: number | null;
  backLabel: string;
  onBack(): void;
}) {
  const { projectId, showToast, saveDocPdf, fileName } = usePaper();
  // Nothing is saved until a number is typed, so until then it follows the price.
  const [saved, setSaved] = useState<Cost | null>(() => loadRealCost(props.toolId, projectId));
  const r = saved ?? (props.plan && freshCost(props.plan, Date.now()));
  const [changes] = useState(() => loadChanges(props.toolId, projectId));
  useEscape(props.onBack);
  if (!r)
    return (
      <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && props.onBack()}>
        <div className="modal" role="dialog" aria-label={`${props.trade} real cost`}>
          <div className="modal-title">Real cost</div>
          <p className="modal-text">This job has no {props.trade} price yet, so there is nothing to compare with. Measure it and put in your prices first.</p>
          <div className="modal-actions">
            <button className="tool" onClick={props.onBack}>
              {props.backLabel}
            </button>
          </div>
        </div>
      </div>
    );
  const save = (next: Cost) => {
    setSaved(next);
    saveRow(realCostPrefix(props.toolId) + projectId, next, showToast);
  };
  const c = costResult(r, changes, changes?.base ?? props.agreed ?? r.plan.price);
  const started = hasNumbers(r);
  const planLines = new Map(r.plan.lines.map((l) => [l.id, l]));
  const without = (x: Record<string, number>, k: string) => {
    const { [k]: _gone, ...rest } = x;
    return rest;
  };
  const type = (id: string, v: number | null) => save({ ...r, typed: v === null ? without(r.typed, id) : { ...r.typed, [id]: v } });
  const typeHours = (id: string, v: number | null) => save({ ...r, hours: v === null ? without(r.hours, id) : { ...r.hours, [id]: v } });

  /** A total typed before its first bill becomes a line of its own, there to
   *  see and take off: it never quietly counts twice or goes missing. */
  const setBills = (bills: Bill[]) => {
    let typed = r.typed;
    const out = [...bills];
    for (const id of Object.keys(typed)) {
      if (planLines.get(id)?.hours !== undefined || !bills.some((b) => b.line === id && b.amount !== null)) continue;
      if (typed[id] > 0) out.unshift({ id: uid(), date: '', who: '', what: 'Total typed before the bills', line: id, amount: typed[id], tax: null });
      typed = without(typed, id);
    }
    save({ ...r, typed, bills: out });
  };
  const setBill = (id: string, patch: Partial<Bill>) => setBills(r.bills.map((b) => (b.id === id ? { ...b, ...patch } : b)));
  const goesWith = [...c.rows.map((x) => [x.id, x.id === OTHER ? 'Not in the price' : x.name] as const)];
  const billsTotal = round2(r.bills.reduce((s, b) => s + (b.amount ?? 0), 0));
  const taxTotal = round2(r.bills.reduce((s, b) => s + (b.tax ?? 0), 0));

  const moved = props.plan && started && JSON.stringify(props.plan) !== JSON.stringify(r.plan);
  const useNow = () => {
    if (props.plan) save(comparedWith(r, props.plan, Date.now(), uid));
  };

  const share = (left: number, of: number) => (of > 0 ? ` (${left < 0 ? '−' : ''}${pct(left / of)} of the price)` : '');
  const learned = lessons(r, c);

  const row = (x: CostRow) => {
    const line = planLines.get(x.id);
    const parts = r.split ? (line?.parts ?? []) : [];
    const labour = x.plannedHours !== undefined;
    const own = r.typed[x.id] ?? (x.hours === null || x.hours === undefined || !line ? null : round2(x.hours * planRate(line)));
    return [
      labour && (
        <tr key={`${x.id}-hours`}>
          <td>
            {x.name}, hours
            {(line?.parts?.length ?? 0) > 1 && (
              <button type="button" className="unit-switch no-print" onClick={() => save({ ...r, split: !r.split })}>
                {r.split ? 'One total' : 'Split by work'}
              </button>
            )}
          </td>
          <td className="inv-right">{hrs(x.plannedHours!)}</td>
          <td className="inv-right">
            {parts.length ? (x.hours === null ? '–' : hrs(x.hours!)) : <PaperNumber label="Hours worked" value={r.hours[x.id] ?? null} placeholder="hours" unit="hr" onChange={(v) => typeHours(x.id, v)} />}
          </td>
          <td className="inv-right"><Diff hours planned={x.plannedHours!} real={x.partly ? null : x.hours ?? null} /></td>
        </tr>
      ),
      ...parts.map((p) => {
        const k = `${x.id}/${p.id}`;
        return (
          <tr key={k} className="cost-part">
            <td>{p.name}</td>
            <td className="inv-right">{hrs(p.hours)}</td>
            <td className="inv-right"><PaperNumber label={`Hours on ${p.name}`} value={r.hours[k] ?? null} placeholder="hours" unit="hr" onChange={(v) => typeHours(k, v)} /></td>
            <td className="inv-right"><Diff hours planned={p.hours} real={r.hours[k] ?? null} /></td>
          </tr>
        );
      }),
      <tr key={x.id}>
        <td>
          {labour ? `${x.name}, cost` : x.name}
          {labour && line && r.typed[x.id] === undefined && <div className="we-dim">Hours × {fmtMoney(planRate(line))}, what an hour costs in your price. Type over it if you paid something else.</div>}
          {x.id === CHANGES && <div className="we-dim no-print">Leave it empty if their cost is already in the lines above.</div>}
          {x.id === CHANGES && c.changesNoCost > 0 && <div className="we-dim">{c.changesNoCost === 1 ? 'One has' : `${c.changesNoCost} have`} no cost typed, so the priced side is low.</div>}
        </td>
        <td className="inv-right">{x.id === OTHER ? '–' : fmtMoney(x.planned)}</td>
        <td className="inv-right">
          {x.billCount > 0 && !labour ? (
            <>
              {fmtMoney(x.real!)}
              <div className="we-dim">{x.billCount} {x.billCount === 1 ? 'bill' : 'bills'}</div>
            </>
          ) : (
            <>
              <PaperNumber money label={`Real cost of ${x.name}`} value={own} onChange={(v) => type(x.id, v)} />
              {x.billCount > 0 && <div className="we-dim">and {fmtMoney(x.bills)} in bills</div>}
            </>
          )}
        </td>
        <td className="inv-right"><Diff planned={x.planned} real={x.real} /></td>
      </tr>,
    ];
  };

  return (
    <div className="modal-backdrop invoice-backdrop">
      <div className="modal invoice-modal proposal-modal real-cost" role="dialog" aria-label={`${props.trade} real cost`}>
        <div className="invoice-doc proposal-doc walls-estimate">
          <Letterhead title="REAL COST" short />
          <p className="my-copy-note">My copy: what the job really cost me. Not for the client.</p>
          <Who rows={[['Project', props.projectName], ['For', props.client], ['Work', props.trade]]} />
          <p className="we-note no-print">Type what you paid and the hours it took, all before tax. Type 0 for something that cost nothing. It stays on this computer.</p>
          {r.plan.note && <p className="we-note">{r.plan.note}</p>}
          {moved && (
            <p className="we-note we-warn">
              The priced side is from {new Date(r.planOn).toLocaleDateString('en-CA', { month: 'long', day: 'numeric' })}, when you started this page. The job is priced differently now.{' '}
              <button type="button" className="unit-switch" onClick={useNow}>
                Compare with today’s price
              </button>
            </p>
          )}

          <table className="inv-table we-table cost-table" aria-label="Priced and real">
            <thead>
              <tr>
                <th>Cost</th>
                <th className="inv-right">Priced</th>
                <th className="inv-right">Real</th>
                <th className="inv-right">Difference</th>
              </tr>
            </thead>
            <tbody>{c.rows.flatMap(row)}</tbody>
            <tfoot>
              <tr className="we-total">
                <td>{started && c.missing.length ? 'Cost so far' : 'What it cost'}</td>
                <td className="inv-right">{fmtMoney(c.planned)}</td>
                <td className="inv-right" data-testid="real-total">{started ? fmtMoney(c.real) : '–'}</td>
                <td className="inv-right">{started && !c.missing.length ? <Diff planned={c.planned} real={c.real} /> : '–'}</td>
              </tr>
              <tr>
                <td>What you charged, before tax</td>
                <td className="inv-right">{fmtMoney(c.price)}</td>
                <td className="inv-right"><PaperNumber money label="What you charged" value={c.charged} onChange={(v) => save(v === null || Math.abs(v - c.price) < 0.005 ? (({ charged: _was, ...x }) => x)(r) : { ...r, charged: v })} /></td>
                <td className="inv-right">{Math.abs(c.charged - c.price) < 0.005 ? <span className="we-dim">as priced</span> : signed(round2(c.charged - c.price))}</td>
              </tr>
              <tr className="we-total">
                <td>Left for overhead and profit</td>
                <td className="inv-right">{fmtMoney(c.plannedLeft)}<div className="we-dim">{share(c.plannedLeft, c.price)}</div></td>
                <td className="inv-right" data-testid="real-left">
                  {started && !c.missing.length ? <>{fmtMoney(c.left)}<div className="we-dim">{share(c.left, c.charged)}</div></> : '–'}
                </td>
                <td className="inv-right">{started && !c.missing.length ? signed(round2(c.left - c.plannedLeft)) : '–'}</td>
              </tr>
            </tfoot>
          </table>
          {started && c.missing.length > 0 && <p className="we-note we-warn">Still to fill in: {c.missing.join(', ')}. What’s left over shows once they are.</p>}

          {started && !c.missing.length && (
            <>
              <h3 className="prop-h">For the next one</h3>
              {learned.length ? (
                <ul className="prop-list">{learned.map((x) => <li key={x}>{x}</li>)}</ul>
              ) : (
                <p>Everything came in close to the price. Nothing to change.</p>
              )}
            </>
          )}

          <h3 className={r.bills.length ? 'prop-h' : 'prop-h no-print'}>Bills and receipts</h3>
          {r.bills.length === 0 && <p className="we-note no-print">Optional. List them one by one and they add up in the table above, and go on their own page in Excel for your bookkeeping.</p>}
          {r.bills.length > 0 && (
            <table className="inv-table we-table cost-bills" aria-label="Bills and receipts">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Paid to</th>
                  <th>For</th>
                  <th>Goes with</th>
                  <th className="inv-right">Before tax</th>
                  <th className="inv-right">Tax</th>
                  <th className="no-print" />
                </tr>
              </thead>
              <tbody>
                {r.bills.map((b, i) => {
                  const at = goesWith.some(([id]) => id === b.line) ? b.line : OTHER;
                  return (
                    <tr key={b.id}>
                      <td><PrintAs text={b.date}><input type="date" className="inv-date" aria-label={`Date of bill ${i + 1}`} value={b.date} onChange={(e) => setBill(b.id, { date: e.target.value })} /></PrintAs></td>
                      <td><PaperText label={`Bill ${i + 1} paid to`} value={b.who} onChange={(who) => setBill(b.id, { who })} /></td>
                      <td><PaperText label={`Bill ${i + 1} for`} value={b.what} onChange={(what) => setBill(b.id, { what })} /></td>
                      <td>
                        <PrintAs text={goesWith.find(([id]) => id === at)![1]}>
                          <select aria-label={`Bill ${i + 1} goes with`} value={at} onChange={(e) => setBill(b.id, { line: e.target.value })}>
                            {goesWith.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
                          </select>
                        </PrintAs>
                      </td>
                      <td className="inv-right"><PaperNumber money label={`Bill ${i + 1} before tax`} value={b.amount} onChange={(amount) => setBill(b.id, { amount })} /></td>
                      <td className="inv-right"><PaperNumber money label={`Tax on bill ${i + 1}`} value={b.tax} onChange={(tax) => setBill(b.id, { tax })} /></td>
                      <td className="no-print"><button className="inv-row-del" title="Remove" aria-label={`Remove bill ${i + 1}`} onClick={() => setBills(r.bills.filter((x) => x.id !== b.id))}>✕</button></td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="we-sub">
                  <td colSpan={4}>Total of the bills</td>
                  <td className="inv-right">{fmtMoney(billsTotal)}</td>
                  <td className="inv-right">{fmtMoney(taxTotal)}</td>
                  <td className="no-print" />
                </tr>
              </tfoot>
            </table>
          )}
          <button className="prop-add" onClick={() => setBills([...r.bills, { id: uid(), date: localDay(new Date()), who: '', what: '', line: r.plan.lines[0]?.id ?? OTHER, amount: null, tax: null }])}>
            + Add a bill or receipt
          </button>
          {r.bills.some((b) => b.amount === null) && <p className="we-note no-print">A bill with no amount yet isn’t counted.</p>}

          <h3 className={r.notes ? 'prop-h' : 'prop-h crew-no-notes'}>Notes to remember</h3>
          <EditableBlock className="wo-notes" label="Notes to remember" placeholder="Click to write what you’d do differently next time" value={r.notes} onChange={(notes) => save({ ...r, notes })} />
        </div>
        <div className="modal-actions invoice-actions">
          <button className="tool" onClick={props.onBack}>
            {props.backLabel}
          </button>
          <button
            className="tool"
            disabled={!started}
            title="The comparison, the hours and every bill, for your bookkeeping"
            onClick={() => {
              saveWorkbook(fileName(`${props.toolId}-real-cost`, 'xlsx'), realCostSheets({ trade: props.trade, projectName: props.projectName, client: props.client, r, c }));
              showToast('Excel file ready. Choose where to save it.');
            }}
          >
            Excel
          </button>
          <button className="tool go-button" disabled={!started} onClick={() => void saveDocPdf(`${props.toolId}-real-cost`, 'Real cost')}>
            Save as PDF
          </button>
        </div>
      </div>
    </div>
  );
}
