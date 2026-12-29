import { useEffect, useState } from 'react';
import type { ProjectMeta } from '../pdf/projectStore';
import type { Account } from '../account';
import { Logo } from './Logo';
import { FolderIcon, MeasureIcon, RollerIcon, RulerIcon, ToolBoxIcon } from './icons';
import { toolsInUse } from '../tools/registry';
import { toolsAllowed, toolsOn } from '../tools/switches';
import { askOwner, knownOwner } from '../activity';
import { bidTotals } from '../bids';
import { BidChip } from './BidsPage';
import AccountNotice from './AccountNotice';
import DiscordLink from './DiscordLink';
import { loadTour, saveTour } from '../tour/parts';
import whatsNew from '../whatsNew.json';
import pkg from '../../package.json';

function greeting(): string {
  const h = new Date().getHours();
  if (h < 12) return 'Good morning';
  if (h < 18) return 'Good afternoon';
  return 'Good evening';
}

function fmtDate(ts: number): string {
  return new Date(ts).toLocaleDateString('en-CA', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

/** Per-version "what's new" bullets — plain English, updated at release time. */
const WHATS_NEW: Record<string, string[]> = whatsNew;

const TIPS = [
  'Start a wall where the last one ended — the line snaps into place for you.',
  'Quick Area gives a rough room size in one click; cut out islands in red.',
  'Ctrl+Z undoes your last point — or your last measurement.',
  'The version number up top checks for updates when you click it.',
  'Calibrate off the LONGEST written dimension on the sheet — it’s the most accurate.',
  'Different ceiling heights? Set the height on each wall row in the Measurements list.',
  'Esc backs out of anything. Left-drag always moves the plan.',
  'Use the Pages button to hide pages you’ll never measure on.',
];

/** Projects count shown next to the recent-projects heading. */
export interface DashStats {
  projects: number;
}

/** Start screen: full-window home on cream paper. */
export default function Dashboard(props: {
  projects: ProjectMeta[];
  projectStats: Record<string, string | null>;
  stats: DashStats;
  whatsNew: boolean;
  onDismissWhatsNew(): void;
  onNewProject(): void;
  onImportProject(): void;
  thumbs: ReadonlyMap<string, string>;
  onOpenProject(id: string): void;
  onProjectMenu(id: string): void;
  onDeleteProject(id: string): void;
  /** The Tools page: what's on, what's coming. */
  onOpenTools(): void;
  onOpenSuppliers(): void;
  /** The tutorial, on our sample house. */
  onTutorial(): void;
  /** Who is testing: only offered to the app's owner. */
  onOpenActivity(): void;
  /** What's due, sent, won and lost. */
  onOpenBids(): void;
  /** The trade plans open in, and starting a project in another. */
  activeToolId: string;
  onStartInTool(id: string): void;
  account: Account | null;
  signedIn: boolean;
  onSignIn(): void;
  onSignOut(): void;
}) {
  const empty = props.projects.length === 0;
  const now = Date.now();
  const bids = bidTotals(props.projects.map((p) => p.bid), now);
  const bidNews = [
    bids.late > 0 && { text: `${bids.late} late`, warn: true },
    bids.soon > 0 && { text: `${bids.soon} due this week` },
    bids.waiting > 0 && { text: `${bids.waiting} waiting for an answer` },
    bids.toCall > 0 && { text: `${bids.toCall} worth a call` },
    bids.won > 0 && { text: `${bids.won} won this year` },
  ].filter((x) => !!x);
  const [owner, setOwner] = useState(knownOwner);
  useEffect(() => {
    let on = true;
    void askOwner().then((yes) => on && setOwner(yes));
    return () => {
      on = false;
    };
  }, []);
  const [offer, setOffer] = useState(() => !loadTour().offered);
  const [query, setQuery] = useState('');
  const shown = query.trim()
    ? props.projects.filter(
        (p) =>
          p.name.toLowerCase().includes(query.trim().toLowerCase()) ||
          p.company.toLowerCase().includes(query.trim().toLowerCase()),
      )
    : props.projects;
  const tip = TIPS[Math.floor(Date.now() / 86400000) % TIPS.length];
  // No fallback to an older version's notes — showing a past release's
  // bullets under the CURRENT version number is more confusing than just
  // not showing the card for a version that hasn't gotten its own entry yet.
  const notes = WHATS_NEW[pkg.version];
  const mine = toolsOn();
  // Hidden on the Tools page, to bring back.
  const hidden = toolsAllowed().filter((t) => !mine.includes(t));

  return (
    <div className="dashboard">
      <div className="dash-hero">
        <div className="dash-inner">
          <div className="dash-account">
            {props.account && <span>{[props.account.name || props.account.email, props.account.company].filter(Boolean).join(' · ')}</span>}
            <button type="button" className="dash-more-link" onClick={props.onOpenSuppliers} title="Update your prices from a supplier’s Excel or CSV file">
              Supplier prices
            </button>
            <button type="button" className="dash-more-link" onClick={props.onTutorial} title="A quick tour of the buttons, on a sample house">
              Tutorial
            </button>
            {props.signedIn && <DiscordLink />}
            {props.signedIn && owner && (
              <button type="button" className="dash-more-link" onClick={props.onOpenActivity}>
                Activity
              </button>
            )}
            <button type="button" className="dash-more-link" onClick={props.signedIn ? props.onSignOut : props.onSignIn} title={props.signedIn ? 'Your projects stay on this computer' : undefined}>
              {props.signedIn ? 'Sign out' : 'Sign in'}
            </button>
          </div>
          <h1 className="dash-greeting">{greeting()}</h1>
          <p className="dash-sub">What are we quoting today?</p>
          <button className="big-open-button" onClick={props.onNewProject}>
            <FolderIcon size={20} /> New project
          </button>
          <button className="dash-import" onClick={props.onImportProject} title="Open a .ptproj backup saved from Pricing Toolbox">
            Open a backup
          </button>
        </div>
      </div>

      <div className="dash-inner">
        <AccountNotice onSignIn={props.onSignIn} />
        {empty && offer && (
          <div className="tour-offer">
            <span>
              <strong>New here?</strong> Take the quick tour. It opens a sample house and shows you each button.
            </span>
            <button className="tool go-button" onClick={props.onTutorial}>
              Start the tour
            </button>
            <button
              className="tool"
              onClick={() => {
                saveTour({ offered: true });
                setOffer(false);
              }}
            >
              No thanks
            </button>
          </div>
        )}
        {props.whatsNew && notes && (
          <div className="whatsnew">
            <div className="whatsnew-title">
              <Logo size={28} />
              What’s new in {pkg.version}
            </div>
            <ul>
              {notes.map((n) => (
                <li key={n}>{n}</li>
              ))}
            </ul>
            <button className="tool whatsnew-dismiss" onClick={props.onDismissWhatsNew}>
              Got it
            </button>
          </div>
        )}

        {empty && (
          <div className="dash-howto">
            <div className="dash-howto-item">
              <span className="dash-howto-icon">
                <FolderIcon size={18} />
                <span className="dash-howto-num">1</span>
              </span>
              <span><strong>New project</strong> — name it, pick the PDF.</span>
            </div>
            <div className="dash-howto-arrow" aria-hidden="true">→</div>
            <div className="dash-howto-item">
              <span className="dash-howto-icon">
                <RulerIcon size={18} />
                <span className="dash-howto-num">2</span>
              </span>
              <span><strong>Set the scale</strong> — one real length on the page.</span>
            </div>
            <div className="dash-howto-arrow" aria-hidden="true">→</div>
            <div className="dash-howto-item">
              <span className="dash-howto-icon">
                <MeasureIcon size={18} />
                <span className="dash-howto-num">3</span>
              </span>
              <span><strong>Measure & quote</strong> — walls, ceilings, openings.</span>
            </div>
          </div>
        )}

        {!empty && (
          <div className="dash-recent">
            <div className="dash-recent-head">
              <div className="dash-recent-title">
                Pick up where you left off
                <span className="dash-count-pill">{props.stats.projects} {props.stats.projects === 1 ? 'project' : 'projects'}</span>
              </div>
              {props.projects.length > 6 && (
                <input
                  className="dash-search"
                  placeholder="Find a project…"
                  value={query}
                  aria-label="Find a project"
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => e.key === 'Escape' && setQuery('')}
                />
              )}
            </div>
            <button type="button" className="dash-bids" onClick={props.onOpenBids}>
              <strong>Your bids</strong>
              {bidNews.length ? (
                bidNews.map((b) => (
                  <span key={b.text} className={b.warn ? 'bid-late' : undefined}>
                    {b.text}
                  </span>
                ))
              ) : (
                <span>Keep track of what’s due, sent, won and lost</span>
              )}
              <span className="dash-bids-go">Open ›</span>
            </button>
            <div className="dash-grid">
              {shown.map((p) => (
                <div
                  key={p.id}
                  className="dash-card"
                  // The second click of a double-click can land here from a window that just closed.
                  onClick={(e) => e.detail < 2 && props.onOpenProject(p.id)}
                  role="button"
                  tabIndex={0}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    props.onProjectMenu(p.id);
                  }}
                  onKeyDown={(e) => {
                    if (e.target !== e.currentTarget || (e.key !== 'Enter' && e.key !== ' ')) return;
                    e.preventDefault();
                    props.onOpenProject(p.id);
                  }}
                >
                  {(props.thumbs.get(p.id) ?? p.thumbDataUrl) ? (
                    <img className="dash-thumb" src={props.thumbs.get(p.id) ?? p.thumbDataUrl} alt="" />
                  ) : (
                    <div className="dash-thumb dash-thumb-empty">PDF</div>
                  )}
                  <div className="dash-card-body">
                    <div className="dash-card-name" title={p.name}>{p.name}</div>
                    {p.company && <div className="dash-card-company">{p.company}</div>}
                    <div className="dash-card-meta">
                      {fmtDate(p.modifiedAt)} · {p.pages.length} of {p.numPages} pages
                    </div>
                    <BidChip bid={p.bid} now={now} />
                    {props.projectStats[p.id] && (
                      <div className="dash-card-stat">{props.projectStats[p.id]}</div>
                    )}
                  </div>
                  <button
                    className="dash-menu"
                    title="Quote, back up, rename or delete"
                    aria-label={`More for ${p.name}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      props.onProjectMenu(p.id);
                    }}
                  >
                    ⋯
                  </button>
                  <button
                    className="mp-trash dash-delete"
                    title="Delete project"
                    aria-label={`Delete ${p.name}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      props.onDeleteProject(p.id);
                    }}
                  >
                    🗑
                  </button>
                </div>
              ))}
              {shown.length === 0 && (
                <p className="dash-none">Nothing matches “{query}”.</p>
              )}
            </div>
          </div>
        )}

        <section className="dash-tools" aria-label="Your tools">
          <h2 className="dash-section-title">Your tools</h2>
          <div className="tool-cards">
            {mine.map((t) => {
              // One just shown on the Tools page waits for the restart.
              const ready = toolsInUse().some((x) => x.id === t.id);
              const current = mine.length > 1 && t.id === props.activeToolId;
              return (
                <button
                  key={t.id}
                  type="button"
                  className={`tool-card tool-card-start ${current ? 'current' : ''}`}
                  disabled={!ready}
                  title={ready ? `Start a new project in ${t.name}` : 'Restart the app to use it'}
                  onClick={() => props.onStartInTool(t.id)}
                >
                  <span className="tool-card-head">
                    <span className="tool-card-icon">{t.id === 'paint' ? <RollerIcon size={22} /> : <ToolBoxIcon size={22} />}</span>
                    <span className="tool-card-name">
                      <strong>{t.name}</strong>
                      <span className="tool-card-status">
                        {!ready ? 'Restart to use it' : current ? 'Plans open in this trade' : 'Start a project'}
                      </span>
                    </span>
                  </span>
                  <span className="tool-card-blurb">{t.blurb}</span>
                </button>
              );
            })}
            {hidden.length > 0 && (
              <button type="button" className="tool-card tool-card-add" onClick={props.onOpenTools}>
                <span className="tool-card-plus" aria-hidden="true">+</span>
                <strong>More tools</strong>
                <span>{hidden.length} hidden</span>
              </button>
            )}
          </div>
        </section>

        <section className="dash-more">
          <button type="button" className="dash-more-link" onClick={props.onOpenTools}>
            Choose your tools
          </button>
        </section>

        <div className="dash-tip">
          <span><strong className="dash-tip-label">Tip</strong> {tip}</span>
        </div>

        <p className="dash-footer-hint">…or drag plan PDFs or photos anywhere onto this window.</p>
      </div>
    </div>
  );
}
