import { useState } from 'react';
import pkg from '../../package.json';
import { useEscape } from '../useEscape';
import { RollerIcon, ToolBoxIcon } from './icons';
import { catalogue } from '../tools/catalogue';
import { isAlwaysOn, setToolOn, toolsOn } from '../tools/switches';

/** Every trade tool, each with a switch. During the beta they are all open;
 *  hiding the ones you don't use keeps their tabs out of the way. */
export default function ToolsPage(props: { onBack(): void }) {
  useEscape(props.onBack);
  const [onIds, setOnIds] = useState(() => new Set<string>(toolsOn().map((t) => t.id)));
  const [atStart] = useState(() => [...onIds].sort().join());
  const changed = [...onIds].sort().join() !== atStart;

  return (
    <div className="dashboard tools-page">
      <div className="dash-inner">
        <button className="tool tools-back" onClick={props.onBack}>
          ← Home
        </button>
        <h1 className="dash-greeting">Tools</h1>
        <p className="dash-sub">Every tool is open during the beta. Hide the ones you don’t use.</p>

        <div className="tool-cards">
          {catalogue().map((t) => (
            <label key={t.id} className={`tool-card${onIds.has(t.id) ? '' : ' off'}`}>
              <div className="tool-card-head">
                <span className="tool-card-icon">{t.id === 'paint' ? <RollerIcon size={22} /> : <ToolBoxIcon size={22} />}</span>
                <div>
                  <strong>{t.name}</strong>
                  <span className="tool-card-status">{isAlwaysOn(t.id) ? 'Always on' : onIds.has(t.id) ? 'On' : 'Hidden'}</span>
                </div>
                {!isAlwaysOn(t.id) && (
                  <input
                    type="checkbox"
                    className="tool-card-switch"
                    aria-label={`Show ${t.name}`}
                    checked={onIds.has(t.id)}
                    onChange={(e) => {
                      setToolOn(t.id, e.target.checked);
                      setOnIds(new Set<string>(toolsOn().map((x) => x.id)));
                    }}
                  />
                )}
              </div>
              <p>{t.blurb}</p>
            </label>
          ))}
        </div>
        {changed && (
          <button className="big-open-button tools-apply" onClick={() => window.location.reload()}>
            Restart to use the change
          </button>
        )}
        <p className="tools-note">
          Each tool works on the plans you’ve already measured, so a wall measured once can be priced by every
          trade you have. Hiding a tool keeps its numbers.
        </p>
        <p className="tools-version">Version {pkg.version}</p>
      </div>
    </div>
  );
}
