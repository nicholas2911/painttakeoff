import { useState } from 'react';
import pkg from '../../package.json';
import { useEscape } from '../useEscape';
import { RollerIcon, ToolBoxIcon } from './icons';
import { catalogue } from '../tools/catalogue';
import { devToolsShown, isAlwaysOn, setDevToolsShown, setToolOn, toolsOn } from '../tools/switches';

/** Clicks on the version number that show the developer switches. */
const DEV_CLICKS = 5;

/** Which trade tools this computer has, and what's coming. Accounts decide
 *  this in phase 5; for now Paint is always on and a hidden developer
 *  section switches other built tools on for testing. */
export default function ToolsPage(props: { onBack(): void }) {
  useEscape(props.onBack);
  const tools = catalogue();
  const [onIds, setOnIds] = useState(() => new Set<string>(toolsOn().map((t) => t.id)));
  const [atStart] = useState(() => [...onIds].sort().join());
  const [dev, setDev] = useState(devToolsShown);
  const [clicks, setClicks] = useState(0);
  const mine = tools.filter((t) => onIds.has(t.id));
  const coming = tools.filter((t) => !onIds.has(t.id));
  const switchable = tools.filter((t) => t.built && !isAlwaysOn(t.id));
  const changed = [...onIds].sort().join() !== atStart;

  return (
    <div className="dashboard tools-page">
      <div className="dash-inner">
        <button className="tool tools-back" onClick={props.onBack}>
          ← Home
        </button>
        <h1 className="dash-greeting">Tools</h1>
        <p className="dash-sub">{coming.length > 0 ? 'The trade tools on this computer, and the ones on the way.' : 'The trade tools on this computer.'}</p>

        <h2 className="dash-section-title">Your tools</h2>
        <div className="tool-cards">
          {mine.map((t) => (
            <div key={t.id} className="tool-card">
              <div className="tool-card-head">
                <span className="tool-card-icon">{t.id === 'paint' ? <RollerIcon size={22} /> : <ToolBoxIcon size={22} />}</span>
                <div>
                  <strong>{t.name}</strong>
                  <span className="tool-card-status">{isAlwaysOn(t.id) ? 'On · included' : 'On · developer switch'}</span>
                </div>
              </div>
              <p>{t.blurb}</p>
            </div>
          ))}
        </div>

        {coming.length > 0 && (
          <>
            <h2 className="dash-section-title">Coming to the Tool Box</h2>
            <div className="tool-more">
              {coming.map((t) => (
                <div key={t.id} className="tool-more-item">
                  <strong>{t.name}</strong>
                  <span>{t.blurb}</span>
                </div>
              ))}
            </div>
          </>
        )}
        <p className="tools-note">
          Each tool works on the plans you’ve already measured, so a wall measured once can be priced by every
          trade you have.
        </p>

        {dev && (
          <div className="tools-dev" data-testid="tools-dev">
            <h2 className="dash-section-title">Developer switches</h2>
            <p className="tools-note">Turn built tools on or off on this computer, for testing.</p>
            {switchable.length === 0 && <p className="tools-note">Only Paint is built so far.</p>}
            {switchable.length > 0 && (
              <p className="tools-note">
                Built so far: {tools.filter((t) => t.built).map((t) => t.name).join(', ')}.
              </p>
            )}
            {switchable.map((t) => (
              <label key={t.id} className="tools-dev-row">
                <input
                  type="checkbox"
                  checked={onIds.has(t.id)}
                  onChange={(e) => {
                    setToolOn(t.id, e.target.checked);
                    setOnIds(new Set<string>(toolsOn().map((x) => x.id)));
                  }}
                />
                {t.name}
              </label>
            ))}
            {changed && (
              <button className="tool" onClick={() => window.location.reload()}>
                Restart to use the change
              </button>
            )}
            <button
              className="tool"
              onClick={() => {
                setDevToolsShown(false);
                setDev(false);
              }}
            >
              Hide developer switches
            </button>
          </div>
        )}

        <button
          type="button"
          className="tools-version"
          title={dev ? undefined : 'Version'}
          onClick={() => {
            if (dev) return;
            const n = clicks + 1;
            setClicks(n);
            if (n >= DEV_CLICKS) {
              setDevToolsShown(true);
              setDev(true);
            }
          }}
        >
          Version {pkg.version}
        </button>
      </div>
    </div>
  );
}
