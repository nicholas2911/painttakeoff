import { useCallback, useEffect, useState } from 'react';
import { useEscape } from '../useEscape';
import { ago, daysAgo, hasAccess, loadActivity, type Activity, type FiledReport, type Person } from '../activity';
import { REPORT_KINDS } from '../reports';
import { catalogue } from '../tools/catalogue';

const full = (t: number) => (t ? new Date(t).toLocaleString('en-CA', { dateStyle: 'medium', timeStyle: 'short' }) : undefined);

function toolsOf(p: Person): string {
  const all = catalogue();
  const mine = all.filter((t) => p.tools.includes(t.id));
  if (mine.length === all.length) return 'All';
  return mine.map((t) => t.name).join(', ') || 'None';
}

/** The owner's page: who is testing, who hasn't started, and what's been
 *  reported. Only looks; changes are made in Supabase. */
export default function ActivityPage(props: { onBack(): void }) {
  useEscape(props.onBack);
  const [data, setData] = useState<Activity | null>(null);
  const [trouble, setTrouble] = useState('');
  const [loading, setLoading] = useState(true);
  const [at, setAt] = useState(0);
  const [closedToo, setClosedToo] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const r = await loadActivity();
    if ('trouble' in r) {
      setTrouble(r.trouble);
      if (r.refused) setData(null);
    } else {
      setTrouble('');
      setData(r);
      setAt(Date.now());
    }
    setLoading(false);
  }, []);
  useEffect(() => void load(), [load]);

  const testers = data?.people.filter((p) => !p.owner && hasAccess(p)) ?? [];
  const recent = testers.filter((p) => daysAgo(p.used) < 7).length;
  const open = data?.reports.filter((r) => r.open) ?? [];
  const list = closedToo ? (data?.reports ?? []) : open;
  // People who can still get in first, each group newest first.
  const rows = data ? [...data.people].sort((a, b) => Number(hasAccess(b)) - Number(hasAccess(a)) || b.used - a.used) : [];

  return (
    <div className="dashboard tools-page activity-page">
      <div className="dash-inner">
        <button type="button" className="tool tools-back" onClick={props.onBack}>
          ← Home
        </button>
        <div className="activity-head">
          <h1 className="dash-greeting">Activity</h1>
          <button type="button" className="tool" disabled={loading} onClick={() => void load()}>
            {loading ? 'Loading…' : 'Refresh'}
          </button>
        </div>
        <p className="dash-sub">
          Testers can’t see this page.{at ? ` Loaded ${new Date(at).toLocaleTimeString('en-CA', { hour: 'numeric', minute: '2-digit' })}` : ''}
        </p>
        {trouble && (
          <p className="activity-trouble" role="alert">
            {trouble}
          </p>
        )}

        {data && (
          <>
            <dl className="activity-tiles">
              <Tile label="Testers signed in" value={testers.length} />
              <Tile label="Used it in the last 7 days" value={recent} />
              <Tile label="Invited, not signed in yet" value={data.waiting.length} />
              <Tile label="Open reports" value={open.length} />
            </dl>

            <section aria-label="People">
              <h2 className="dash-section-title">People</h2>
              <table className="activity-table">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Company</th>
                    <th>Tools</th>
                    <th>Discord</th>
                    <th>Joined</th>
                    <th>Last used</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((p) => (
                    <tr key={p.id} className={hasAccess(p) ? undefined : 'activity-off'}>
                      <td>
                        <strong>{p.name || p.email}</strong>
                        {p.owner && <span className="activity-tag">Owner</span>}
                        {!hasAccess(p) && <span className="activity-tag">No access</span>}
                        {p.name && <span className="activity-sub">{p.email}</span>}
                      </td>
                      <td>{p.company || '–'}</td>
                      <td>{toolsOf(p)}</td>
                      <td>{p.discord || '–'}</td>
                      <td title={full(p.joined)}>{ago(p.joined)}</td>
                      <td title={full(p.used)}>{ago(p.used)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="tools-note">Last used is the last time their app was online, so work done offline shows up later.</p>
            </section>

            {data.waiting.length > 0 && (
              <section aria-label="Invited, not signed in yet">
                <h2 className="dash-section-title">Invited, not signed in yet</h2>
                <ul className="activity-waiting">
                  {data.waiting.map((w) => (
                    <li key={w.email}>
                      {w.email} <span>invited {ago(Date.parse(`${w.invited}T12:00:00`)).toLowerCase()}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            <section aria-label="Reports">
              <div className="activity-head">
                <h2 className="dash-section-title">Reports</h2>
                {data.reports.length > open.length && (
                  <label className="activity-check">
                    <input type="checkbox" checked={closedToo} onChange={(e) => setClosedToo(e.target.checked)} />
                    Show closed ones too
                  </label>
                )}
              </div>
              {list.length === 0 && <p className="activity-none">{data.reports.length ? 'Nothing open.' : 'No reports yet.'}</p>}
              {list.map((r) => (
                <Report key={r.id} r={r} from={data.people.find((p) => p.id === r.member)} />
              ))}
            </section>
            {data.latest && <p className="tools-version">Newest release posted: {data.latest}</p>}
          </>
        )}
      </div>
    </div>
  );
}

function Tile(props: { label: string; value: number }) {
  return (
    <div className="activity-tile">
      <dt>{props.label}</dt>
      <dd>{props.value}</dd>
    </div>
  );
}

function Report({ r, from }: { r: FiledReport; from?: Person }) {
  const kind = REPORT_KINDS.find((k) => k.id === r.kind)?.label ?? r.kind;
  return (
    <article className={`activity-report${r.open ? '' : ' activity-off'}`}>
      <header>
        <strong>
          #{r.id} {kind}
        </strong>
        <span className="activity-tag">{r.open ? (r.status === 'fixing' ? 'Being fixed' : 'Open') : r.status === 'fixed' ? 'Fixed' : 'Closed'}</span>
        <span className="activity-when" title={full(r.sent)}>
          {ago(r.sent)}
        </span>
      </header>
      <p>{r.message}</p>
      <footer>{[from?.name || from?.email, r.trade, r.place, r.version && `version ${r.version}`].filter(Boolean).join(' · ')}</footer>
    </article>
  );
}
