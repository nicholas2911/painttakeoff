import { useEffect, useRef } from 'react';
import { ToolBoxIcon } from './icons';
import { catalogue } from '../tools/catalogue';
import { toolsOn } from '../tools/switches';

/** The first screen at every launch. Sign-in lands here in phase 5; until
 *  then one button goes to Home. Automated tests skip it (see App). */
export default function Welcome(props: { projectCount: number; onStart(): void }) {
  const on = new Set<string>(toolsOn().map((t) => t.id));
  const tools = catalogue();
  const start = useRef<HTMLButtonElement>(null);
  useEffect(() => start.current?.focus(), []);

  return (
    <div className="welcome">
      <div className="welcome-brand">
        <div className="welcome-mark">
          <ToolBoxIcon size={40} />
          <span className="welcome-name">Tool Box</span>
          <span className="welcome-pill">working name</span>
        </div>
        <div className="welcome-pitch">
          <h1>Measure the plans once. Price your trade.</h1>
          <p>
            One app for takeoffs. Each trade is a tool: you measure a plan once, and every tool you have
            prices it its own way.
          </p>
        </div>
        <div className="welcome-tools">
          <span className="welcome-tools-label">Tools</span>
          <div className="welcome-chips">
            {tools.map((t) => (
              <span key={t.id} className={`welcome-chip ${on.has(t.id) ? 'on' : ''}`}>
                {t.name}
              </span>
            ))}
            {tools.some((t) => !on.has(t.id)) && <span className="welcome-chip more">more coming</span>}
          </div>
        </div>
      </div>
      <div className="welcome-side">
        <div className="welcome-card">
          <h2>{props.projectCount > 0 ? 'Welcome back' : 'Welcome'}</h2>
          <p className="welcome-card-text">
            {props.projectCount > 0
              ? `${props.projectCount} project${props.projectCount === 1 ? '' : 's'} on this computer.`
              : 'Start with a plan PDF. Everything stays on this computer.'}
          </p>
          <button ref={start} className="welcome-start" onClick={props.onStart}>
            Get started
          </button>
          <div className="welcome-note">Works without internet, so you can quote on site.</div>
        </div>
      </div>
    </div>
  );
}
