import { useEffect, useRef, useState } from 'react';
import { ToolBoxIcon } from './icons';
import { catalogue } from '../tools/catalogue';
import { toolsOn } from '../tools/switches';
import { lastAccount, type Account } from '../account';

/** The sign-in page: the first screen until someone signs in, then not again
 *  until Sign out. Nothing is checked during the beta (see account.ts).
 *  Automated tests skip it (see App). */
export default function Welcome(props: { projectCount: number; company: string; onSignIn(a: Account): void }) {
  const on = new Set<string>(toolsOn().map((t) => t.id));
  const tools = catalogue();
  const first = useRef<HTMLInputElement>(null);
  useEffect(() => first.current?.focus(), []);
  const [a, setA] = useState<Account>(() => {
    const last = lastAccount();
    return { ...last, company: last.company || props.company };
  });
  const [ask, setAsk] = useState(false);
  const field = (k: keyof Account) => ({
    className: 'np-input',
    value: a[k],
    onChange: (e: { target: { value: string } }) => setA({ ...a, [k]: e.target.value }),
  });

  return (
    <div className="welcome">
      <div className="welcome-brand">
        <div className="welcome-mark">
          <ToolBoxIcon size={40} />
          <span className="welcome-name">Tool Box</span>
          <span className="welcome-pill">beta</span>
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
          </div>
        </div>
      </div>
      <div className="welcome-side">
        <form
          className="welcome-card"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            if (!a.email.trim() && !a.name.trim()) {
              setAsk(true);
              first.current?.focus();
              return;
            }
            props.onSignIn(a);
          }}
        >
          <h2>{props.projectCount > 0 ? 'Welcome back' : 'Welcome'}</h2>
          <p className="welcome-card-text">
            {props.projectCount > 0
              ? `Sign in once to carry on. Your ${props.projectCount === 1 ? 'project is' : `${props.projectCount} projects are`} still here.`
              : 'Sign in once and you stay signed in on this computer.'}
          </p>
          <label className="np-field">
            <span>Email</span>
            <input ref={first} type="email" autoComplete="email" spellCheck={false} {...field('email')} />
          </label>
          <label className="np-field">
            <span>Your name</span>
            <input autoComplete="name" {...field('name')} />
          </label>
          <label className="np-field">
            <span>Company (goes on your quotes and invoices)</span>
            <input autoComplete="organization" {...field('company')} />
          </label>
          {ask && !a.email.trim() && !a.name.trim() && (
            <p className="welcome-ask" role="alert">
              Type your email or your name to go on.
            </p>
          )}
          <button type="submit" className="welcome-start">
            Sign in
          </button>
          <div className="welcome-note">
            No password during the beta. What you type and your plans stay on this computer, and the app works
            without internet.
          </div>
        </form>
      </div>
    </div>
  );
}
