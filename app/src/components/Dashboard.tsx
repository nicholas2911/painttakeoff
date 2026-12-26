import { useState } from 'react';
import type { ProjectMeta } from '../pdf/projectStore';
import type { Account } from '../account';
import { FolderIcon, MeasureIcon, RollerIcon, RulerIcon, ToolBoxIcon } from './icons';
import { toolsInUse } from '../tools/registry';
import { toolsAllowed, toolsOn } from '../tools/switches';
import AccountNotice from './AccountNotice';
import DiscordLink from './DiscordLink';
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
const WHATS_NEW: Record<string, string[]> = {
  '0.6.0': [
    'Projects! Your plans live on the home screen — pick up where you left off.',
    'Page picker: measure only the pages you need.',
    'Price Book + Quote + Excel export: measurements turn into a price.',
  ],
  '0.7.0': [
    'Project cards now have their own menu — open, go straight to the quote, edit details, or delete.',
    'Create a real invoice from a quote, with your own tax rows (HST, GST + PST, or none).',
  ],
  '0.8.0': [
    'Quote view: flip paint grade, heavy prep, and high-ceiling add-ons right on the quote, plus drop in extra price-book line items by hand.',
    'A "Simple $/SF" pricing mode for walls, for quick jobs that don’t need the full build-up.',
    'Scratch overlay: measure something on a page without it ever counting toward the total. Undo, Clear, and History are all in the toolbar now.',
  ],
  '0.8.1': [
    'A visual refresh — refined colors, friendlier buttons and dialogs, and a cleaner first-run screen.',
    'Fixed: invoice numbers no longer skip ahead when you re-save the same invoice, and deleting a project now cleans up everything it left behind.',
  ],
  '0.8.2': [
    'New look: forest green and cream, with a light/dark switch (moon/sun) at the top of the window.',
    'Measuring fixes: each wall keeps the height it was drawn at, plan dimensions like 7’-0″ fill in correctly, 15/16″ reads right, and rotated pages line up with your clicks.',
    'Quote and invoice fixes: add-ons now appear on the invoice, tax lines add up to the cent, and an invoice tells you when the quote has changed since.',
    'Quick Area room sizes are more accurate, and opening a PDF while the app is already running now uses the same window.',
  ],
  '0.8.3': [
    'The quote is now one clean line-item table, with the price in a green band and add-ons right in the list.',
    'Invoices get a classic letterhead look — your company name in serif, a green rule, and the total boxed in green.',
    'The Price Book, page picker and Measurements panel match the new forest-and-cream style, in light and dark.',
  ],
  '0.8.4': [
    'Quick Area is about 10× faster, and measures rooms more accurately — it now sees past furniture and dimension lines, and stops at doorways on large-scale house plans.',
    'The app reads the scale written on each sheet and offers it with one click — and catches “1:100 @ A1” notes on A3 PDFs (really 1:200).',
    'No more giant “rooms” when a click escapes across the whole sheet, and the app uses far less memory with big plan sets.',
  ],
  '0.8.5': [
    'Client proposal: a scope letter from your quote, with exclusions, options, prices for changes and a signature line, saved as a PDF. Paint codes (PT-1…) and a paint order list by product, colour and sheen.',
    'Count tool: box one symbol, such as a door tag, and every copy on the page is found. Counts can be priced as doors and frames, which the quote now prices per door, frame and window casing.',
    'Your business on invoices with the right taxes for your province, markup vs profit margin side by side, a check of the plan’s printed room area in Quick Area, and warnings for half-size and “not to scale” sheets.',
  ],
  '0.8.6': [
    'Scale check from the plan itself: the dimensions written on the drawing confirm your scale, or tell you which scale they actually fit, with a one-click fix.',
    'Details at their own scale: box a drawing on the sheet (e.g. a 1:20 detail beside a 1:100 plan) and measurements inside it use its scale.',
    'Quick Area also gives the room to the wall centres and to the outside of the walls, so it lines up with the area printed on the plan. Scanned sheets are now flagged up front.',
  ],
  '0.8.7': [
    'Hold Shift and scroll to zoom in and out — on a trackpad, Shift and a two-finger swipe. Pinch and Ctrl + scroll still work.',
    'New lock button by the zoom controls (or press L): the page stays put while you work, so a stray scroll or drag can’t move it.',
  ],
  '0.8.8': [
    'Floors that repeat: in Measurements, “Copy to other pages…” copies a page’s measurements onto the floors you pick. Set a scale and it offers to use it on the other sheets the same size.',
    'Quick Area “Keep going”: click room after room and each one is kept, then Enter keeps the last. Quote → Work order makes a sheet for the crew: rooms, colours and paint to bring, no prices.',
  ],
  '0.9.0': [
    'Running totals along the bottom, a right-click menu on every measurement, real Undo/Redo (Ctrl+Z / Ctrl+Y), Go to sheet (G) and more shortcuts — press ? for the list.',
    'Outside work: siding, fascia, soffit and decks, each at its own Price Book rate. Interior walls can count both sides, and Quick Area names rooms from the plan.',
    'Quotes get sundries and overhead lines and Good / Better / Best options on the proposal. Save a job as a template, back a project up to one file, and see “Saved” in the corner.',
  ],
  '0.10.0': [
    'Beta: eight more trades are open. Walls & Ceilings, Flooring & Tile, General Contractor, Exterior, Electrical, Plumbing, Concrete & Masonry and HVAC each price the plan you measured. Pick one with the tabs at the top. Their starting prices and hours are guesses to replace with your own. Tools you don’t use can be hidden: Home, “Choose your tools”.',
    'Count tells look-alike symbols apart, offers the near matches to add, and can search the other sheets.',
    'Quick Area follows walls and doors better on real drawings. Still check each room before you price it.',
    'Sign in once and you stay signed in. No password, and what you type stays on this computer.',
  ],
  // Out the same day as 0.10.0, so it repeats what 0.9.0 updaters missed.
  '0.10.1': [
    'Click a trade at the top of a plan to see what it measures: pick Circuit, Cold water or Footing and start. The trade cards on this page start a project in that trade.',
    'Fixed: on a busy computer, typing a rate or markup right after clicking its box could drop the first digits (12.5 became 5). If a rate looks wrong, type it again.',
    'Beta: eight more trades are open. Walls & Ceilings, Flooring & Tile, General Contractor, Exterior, Electrical, Plumbing, Concrete & Masonry and HVAC each price the plan you measured. Their starting prices and hours are guesses to replace with your own. Tools you don’t use can be hidden: “Choose your tools”, below.',
    'Count tells look-alike symbols apart, offers the near matches to add, and can search the other sheets.',
    'Quick Area follows walls and doors better on real drawings. Still check each room before you price it.',
    'Sign in once and you stay signed in. No password, and what you type stays on this computer.',
  ],
  // Also the same day: the last two lines are for people coming from 0.9.0.
  '0.10.2': [
    'Safer saves: your work is on disk within about a second, so a crash or power cut no longer loses the last things you measured. If something saved gets damaged, the rest of the job still opens.',
    'Count is much better on scanned plans, and faster. Symbols it isn’t sure about are offered for you to add. If you counted on a scan before this version, count it again: it could include wrong symbols.',
    'Big scanned plans open much faster, and a plan that won’t open now says why.',
    'Click a trade at the top of a plan to see what it measures. Beta: eight more trades are open, and their starting prices and hours are guesses to replace with your own.',
    'Sign in once and you stay signed in. No password, and what you type stays on this computer.',
  ],
  '0.11.0': [
    'Sign in with a code we email you, once on each computer. It can land in junk mail. Every tool is still open and free during the beta.',
    'New: your email, name, company, tools and when you last used the app are now kept online. Your plans, measurements and prices still stay on this computer.',
    'You can work without internet for 30 days at a time.',
    'Fixed: a very quick second click could put a point in the wrong place. If an old length looks wrong, measure it again.',
    'Fixed: with no internet, the update label at the top stayed on “Checking…”.',
  ],
  '0.12.0': [
    'New: Report a problem, at the top of the window. Tell us what broke or what would help, and we get it right away. Your plan and prices are never sent.',
    'If you use Discord, you can connect it on this page. Each report then opens a private chat with us. It’s optional.',
  ],
  // Right after 0.11.0, so it repeats it for people coming from 0.10.
  '0.11.1': [
    'The beta is now by invitation: sign in with the email you were invited with. If yours isn’t on the list, ask whoever sent you the app. Your projects stay on this computer either way.',
    'Sign in with a code we email you, once on each computer. It can land in junk mail. Every tool is still open and free during the beta.',
    'New: your email, name, company, tools and when you last used the app are now kept online. Your plans, measurements and prices still stay on this computer.',
    'You can work without internet for 30 days at a time.',
    'Fixed: a very quick second click could put a point in the wrong place. If an old length looks wrong, measure it again.',
    'Fixed: with no internet, the update label at the top stayed on “Checking…”.',
  ],
};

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
  onOpenProject(id: string): void;
  onDeleteProject(id: string): void;
  /** The Tools page: what's on, what's coming. */
  onOpenTools(): void;
  /** The trade plans open in, and starting a project in another. */
  activeToolId: string;
  onStartInTool(id: string): void;
  account: Account | null;
  signedIn: boolean;
  onSignIn(): void;
  onSignOut(): void;
}) {
  const empty = props.projects.length === 0;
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
            {props.signedIn && <DiscordLink />}
            <button type="button" className="dash-more-link" onClick={props.signedIn ? props.onSignOut : props.onSignIn} title={props.signedIn ? 'Your projects stay on this computer' : undefined}>
              {props.signedIn ? 'Sign out' : 'Sign in'}
            </button>
          </div>
          <h1 className="dash-greeting">{greeting()}</h1>
          <p className="dash-sub">What are we quoting today?</p>
          <button className="big-open-button" onClick={props.onNewProject}>
            <FolderIcon size={20} /> New project
          </button>
          <button className="dash-import" onClick={props.onImportProject} title="Open a .ptproj backup saved from PaintTakeoff">
            Open a backup
          </button>
        </div>
      </div>

      <div className="dash-inner">
        <AccountNotice onSignIn={props.onSignIn} />
        {props.whatsNew && notes && (
          <div className="whatsnew">
            <div className="whatsnew-title">What’s new in {pkg.version}</div>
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
                  onChange={(e) => setQuery(e.target.value)}
                />
              )}
            </div>
            <div className="dash-grid">
              {shown.map((p) => (
                <div
                  key={p.id}
                  className="dash-card"
                  onClick={() => props.onOpenProject(p.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => e.key === 'Enter' && props.onOpenProject(p.id)}
                >
                  {p.thumbDataUrl ? (
                    <img className="dash-thumb" src={p.thumbDataUrl} alt="" />
                  ) : (
                    <div className="dash-thumb dash-thumb-empty">PDF</div>
                  )}
                  <div className="dash-card-body">
                    <div className="dash-card-name" title={p.name}>{p.name}</div>
                    {p.company && <div className="dash-card-company">{p.company}</div>}
                    <div className="dash-card-meta">
                      {fmtDate(p.modifiedAt)} · {p.pages.length} of {p.numPages} pages
                    </div>
                    {props.projectStats[p.id] && (
                      <div className="dash-card-stat">{props.projectStats[p.id]}</div>
                    )}
                  </div>
                  <button
                    className="mp-trash dash-delete"
                    title="Delete project"
                    aria-label={`Delete ${p.name}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      props.onDeleteProject(p.id);
                    }}
                    // Enter/Space here mean this button, not the card.
                    onKeyDown={(e) => e.stopPropagation()}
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

        <p className="dash-footer-hint">…or drag a plan PDF anywhere onto this window.</p>
      </div>
    </div>
  );
}
