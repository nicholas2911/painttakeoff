import { useState } from 'react';
import { BID_STATUSES, bidAmount, bidTotals, CALL_AFTER_DAYS, daysUntil, dueText, waitedDays, withStatus, type BidInfo, type BidStatus } from '../bids';
import { fmtMoney } from '../money';
import type { ProjectMeta } from '../pdf/projectStore';
import { TOOLS } from '../tools/registry';
import { approvedTotal, loadChanges } from '../tools/shared/changeOrders';
import { signed } from './ChangeOrders';
import FinishedJobs from './FinishedJobs';
import { parseNumber } from './NumberBox';

const day = (t: number) => new Date(t).toLocaleDateString('en-CA', { month: 'short', day: 'numeric', ...(new Date(t).getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }) });
const whole = (n: number) => fmtMoney(Math.round(n)).replace(/\.\d\d$/, '');

/** On a project's card: when it's due, or how it went. */
export function BidChip({ bid, now }: { bid: BidInfo | undefined; now: number }) {
  if (!bid || bid.status === 'off') return null;
  if (bid.status === 'working') {
    if (!bid.due) return null;
    const n = daysUntil(bid.due, now);
    return <span className={`bid-chip ${n < 0 ? 'late' : n <= 7 ? 'soon' : ''}`}>{dueText(bid.due, now)}</span>;
  }
  return <span className={`bid-chip ${bid.status}`}>{bid.status === 'sent' ? `Sent ${day(bid.sentOn ?? now)}` : bid.status === 'won' ? 'Won' : 'Lost'}</span>;
}

/** Typed as money, saved when you leave it; empty goes back to what it was sent at. */
function Amount(props: { label: string; value: number | null; onChange(v: number | undefined): void }) {
  const shown = props.value === null ? '' : fmtMoney(props.value);
  const [text, setText] = useState<string | null>(null);
  const save = () => {
    if (text === null) return;
    const v = parseNumber(text);
    if (text.trim() === '') props.onChange(undefined);
    else if (Number.isFinite(v) && v >= 0 && text !== shown) props.onChange(Math.round(v * 100) / 100);
    setText(null);
  };
  return (
    <input
      aria-label={props.label}
      inputMode="decimal"
      placeholder="$"
      value={text ?? shown}
      onFocus={(e) => {
        setText(shown);
        e.target.select();
      }}
      onChange={(e) => setText(e.target.value)}
      onBlur={save}
      onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
    />
  );
}

/** A half-typed year ("202") isn't a date yet: the row would jump away. */
function Due(props: { label: string; value: string; onChange(v: string): void }) {
  const [typing, setTyping] = useState<string | null>(null);
  return (
    <input
      type="date"
      aria-label={props.label}
      value={typing ?? props.value}
      onChange={(e) => {
        const v = e.target.value;
        const ready = v === '' || v >= '2000';
        setTyping(ready ? null : v);
        if (ready) props.onChange(v);
      }}
      onBlur={() => setTyping(null)}
    />
  );
}

/** Approved change orders, in every trade. */
const changesOf = (p: ProjectMeta) => TOOLS.reduce((s, t) => s + approvedTotal(loadChanges(t.id, p.id)), 0);

const GROUPS: { status: BidStatus; title: string; none: string }[] = [
  { status: 'working', title: 'Working on', none: 'Nothing being worked on.' },
  { status: 'sent', title: 'Waiting for an answer', none: 'Nothing sent yet. “Mark as sent” on a client copy puts it here, with its price.' },
  { status: 'won', title: 'Won', none: '' },
  { status: 'lost', title: 'Lost', none: '' },
  { status: 'off', title: 'Not a bid', none: '' },
];

/** What's due, what's waiting, what was won and lost. */
export default function BidsPage(props: { projects: ProjectMeta[]; onBid(id: string, change: (b: BidInfo | undefined) => BidInfo): void; onOpen(id: string): void; onRealCost(id: string, toolId?: string): void; showToast(m: string): void; onBack(): void }) {
  const now = Date.now();
  const [query, setQuery] = useState('');
  const t = bidTotals(props.projects.map((p) => p.bid), now);
  const q = query.trim().toLowerCase();
  const list = q ? props.projects.filter((p) => [p.name, p.company, p.bid?.note ?? ''].some((s) => s.toLowerCase().includes(q))) : props.projects;
  const inGroup = (status: BidStatus) => {
    const rows = list.filter((p) => (p.bid?.status ?? 'working') === status);
    const by: Record<BidStatus, (p: ProjectMeta) => number | string> = {
      // Soonest first, no date last; longest waiting first; newest answers first.
      working: (p) => p.bid?.due ?? '9999',
      sent: (p) => p.bid?.sentOn ?? 0,
      won: (p) => -(p.bid?.answeredOn ?? 0),
      lost: (p) => -(p.bid?.answeredOn ?? 0),
      off: (p) => p.name.toLowerCase(),
    };
    return rows.sort((a, b) => (by[status](a) < by[status](b) ? -1 : by[status](a) > by[status](b) ? 1 : 0));
  };
  const change = (p: ProjectMeta, patch: Partial<BidInfo>) =>
    props.onBid(p.id, (b) => {
      const next: BidInfo = { ...(b ?? { status: 'working' }), ...patch };
      for (const k of ['due', 'note', 'amount'] as const) if (next[k] === undefined || next[k] === '') delete next[k];
      return next;
    });
  const answered = t.won + t.lost;

  return (
    <div className="dashboard tools-page activity-page bids-page">
      <div className="dash-inner">
        <button type="button" className="tool tools-back" onClick={props.onBack}>
          ← Home
        </button>
        <h1 className="dash-greeting">Your bids</h1>
        <p className="dash-sub">Every project, by where its bid stands. Only on this computer.</p>
        <dl className="activity-tiles">
          <div className="activity-tile">
            <dt>Working on</dt>
            <dd>{t.working}</dd>
            <dd>
              {t.late > 0 && <span className="bid-late">{t.late} late</span>}
              {t.late > 0 && t.soon > 0 && ', '}
              {t.soon > 0 && `${t.soon} due this week`}
              {!t.late && !t.soon && 'Nothing due this week'}
            </dd>
          </div>
          <div className="activity-tile">
            <dt>Waiting for an answer</dt>
            <dd>{t.waiting}</dd>
            <dd>{t.waitingAmount > 0 ? `${whole(t.waitingAmount)} in all` : ' '}</dd>
          </div>
          <div className="activity-tile">
            <dt>Won this year</dt>
            <dd>{t.won}</dd>
            <dd>{t.wonAmount > 0 ? `${whole(t.wonAmount)} before tax` : ' '}</dd>
          </div>
          <div className="activity-tile">
            <dt>How often you win</dt>
            <dd>{answered ? `${Math.round((t.won / answered) * 100)}%` : '–'}</dd>
            <dd>{answered ? `${t.won} of ${answered} answered this year` : 'After your first answer'}</dd>
          </div>
        </dl>
        {props.projects.length > 8 && (
          <input className="dash-search bids-search" placeholder="Find a bid…" aria-label="Find a bid" value={query} onChange={(e) => setQuery(e.target.value)} />
        )}
        {GROUPS.map((g) => {
          const rows = inGroup(g.status);
          if (!rows.length && (!g.none || q)) return null;
          const table = rows.length > 0 && (
            <table className="activity-table bids-table" aria-label={g.title}>
              <thead>
                <tr>
                  <th>Project</th>
                  <th>Where it stands</th>
                  <th>Due</th>
                  <th>Price before tax</th>
                  <th>{g.status === 'won' || g.status === 'lost' ? 'Answered' : 'Next'}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((p) => {
                  const b = p.bid;
                  const waited = b?.status === 'sent' ? waitedDays(b, now) : 0;
                  return (
                    <tr key={p.id}>
                      <td>
                        <button className="bid-name" title="Open the project" onClick={() => props.onOpen(p.id)}>
                          {p.name}
                        </button>
                        {p.company && <span className="activity-sub">{p.company}</span>}
                        <input
                          key={b?.note ?? ''}
                          className="bid-note"
                          aria-label={`Note on ${p.name}`}
                          placeholder="Add a note…"
                          maxLength={300}
                          defaultValue={b?.note ?? ''}
                          onBlur={(e) => e.target.value.trim() !== (b?.note ?? '') && change(p, { note: e.target.value.trim() })}
                          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
                        />
                      </td>
                      <td>
                        <select aria-label={`Where ${p.name} stands`} value={g.status} onChange={(e) => props.onBid(p.id, (x) => withStatus(x, e.target.value as BidStatus, Date.now()))}>
                          {BID_STATUSES.map(([id, label]) => (
                            <option key={id} value={id}>
                              {label}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td>
                        <Due label={`When ${p.name} is due`} value={b?.due ?? ''} onChange={(due) => change(p, { due })} />
                      </td>
                      <td>
                        <Amount label={`Price of ${p.name}`} value={bidAmount(b)} onChange={(amount) => change(p, { amount })} />
                        {g.status === 'won' && changesOf(p) !== 0 && <span className="activity-sub">{signed(changesOf(p))} in approved changes</span>}
                      </td>
                      <td>
                        {g.status === 'working' && b?.due && <BidChip bid={b} now={now} />}
                        {b?.status === 'sent' && (
                          <>
                            Sent {waited === 0 ? 'today' : `${waited} ${waited === 1 ? 'day' : 'days'} ago`}
                            {waited >= CALL_AFTER_DAYS && <span className="activity-sub">Worth a call</span>}
                          </>
                        )}
                        {(b?.status === 'won' || b?.status === 'lost') && day(b.answeredOn ?? b.sentOn ?? now)}
                        {g.status === 'won' && (
                          <button className="unit-switch bid-real" title="After the job: type what it really cost, next to what you priced" onClick={() => props.onRealCost(p.id)}>
                            Real cost…
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          );
          return (
            <section key={g.status}>
              {g.status === 'off' ? (
                <details>
                  <summary className="dash-section-title">
                    {g.title} ({rows.length})
                  </summary>
                  {table}
                </details>
              ) : (
                <>
                  <h2 className="dash-section-title">
                    {g.title}
                    {rows.length > 0 && <span className="dash-count-pill">{rows.length}</span>}
                  </h2>
                  {table || <p className="activity-none">{g.none}</p>}
                </>
              )}
            </section>
          );
        })}
        {!q && <FinishedJobs projects={props.projects} onOpen={props.onRealCost} showToast={props.showToast} />}
        {q && list.length === 0 && <p className="activity-none">Nothing matches “{query}”.</p>}
        <p className="tools-note">
          A bid keeps the prices it was sent with, so changing your prices later doesn’t change it. Back to “Working on it” uses today’s prices again. Won and lost start over each January; the lists keep everything.
        </p>
      </div>
    </div>
  );
}
