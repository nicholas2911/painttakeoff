import { useEffect, useRef, useState } from 'react';
import { ToolBoxIcon } from './icons';
import { catalogue } from '../tools/catalogue';
import { toolsOn } from '../tools/switches';
import { lastAccount, type Account } from '../account';
import { AuthError, checkCode, currentPass, needsNewCode, renew, sendCode } from '../auth/session';
import { passState } from '../auth/pass';
import { OPEN_BETA } from '../auth/server';

/** Seconds before another code can be asked for (the server's own limit). */
const AGAIN_AFTER = 60;

/** The sign-in page: an emailed code, once, then not again until Sign out.
 *  Also where someone lands when their pass is too old or their access has
 *  ended. Automated tests skip it (see App). */
export default function Welcome(props: {
  projectCount: number;
  company: string;
  /** Someone already used the app here, so they can carry on without it. */
  canSkip: boolean;
  onSignedIn(a: Account): void;
  onSkip(): void;
}) {
  const on = new Set<string>(toolsOn().map((t) => t.id));
  const tools = catalogue();
  const first = useRef<HTMLInputElement>(null);
  const [a, setA] = useState<Account>(() => {
    const last = lastAccount();
    return { ...last, company: last.company || props.company };
  });
  const [code, setCode] = useState('');
  const [step, setStep] = useState<'details' | 'code' | 'stale' | 'ended'>(() => {
    const p = currentPass();
    const s = p && passState(p);
    return s === 'ended' ? 'ended' : s === 'stale' && !needsNewCode() ? 'stale' : 'details';
  });
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  /** Something on our side or the internet stopped them: let them carry on. */
  const [stuck, setStuck] = useState(false);
  const [sentAt, setSentAt] = useState(0);
  const [now, setNow] = useState(Date.now());
  const wait = Math.max(0, Math.ceil((sentAt + AGAIN_AFTER * 1000 - now) / 1000));
  useEffect(() => {
    if (step !== 'code' || !wait) return;
    const t = window.setTimeout(() => setNow(Date.now()), 1000);
    return () => window.clearTimeout(t);
  }, [step, wait, now]);
  useEffect(() => first.current?.focus(), [step]);

  const field = (k: keyof Account) => ({
    className: 'np-input',
    value: a[k],
    onChange: (e: { target: { value: string } }) => setA({ ...a, [k]: e.target.value }),
  });

  const attempt = async (what: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setProblem('');
    try {
      await what();
    } catch (e) {
      setProblem(e instanceof AuthError ? e.message : 'That didn’t work. Try again.');
      if (!(e instanceof AuthError) || e.server) setStuck(true);
      first.current?.focus();
    } finally {
      setBusy(false);
    }
  };

  const send = () => {
    const email = a.email.trim();
    if (!/^\S+@\S+\.\S+$/.test(email)) {
      setProblem(email ? 'That email address doesn’t look right. Check it and try again.' : 'Type your email to go on.');
      first.current?.focus();
      return;
    }
    void attempt(async () => {
      await sendCode(email, a.name.trim(), a.company.trim());
      setSentAt(Date.now());
      setNow(Date.now());
      setCode('');
      setStep('code');
    });
  };

  const enter = () => {
    if (!/^\d{6,10}$/.test(code.replace(/\s/g, ''))) {
      setProblem('Type the code from the email. It’s all numbers.');
      first.current?.focus();
      return;
    }
    void attempt(async () => {
      const p = await checkCode(a.email.trim(), code, a.name.trim(), a.company.trim());
      if (passState(p) === 'ended') setStep('ended');
      else props.onSignedIn({ email: p.email || a.email, name: a.name.trim() || p.name, company: a.company.trim() || p.company });
    });
  };

  /** Ask the server again: the pass was too old, or the access had ended. */
  const again = async (quiet: boolean) => {
    if (busy) return;
    setBusy(true);
    setProblem('');
    const came = await renew(true);
    setBusy(false);
    const p = currentPass();
    if (p && passState(p) === 'ok') {
      const last = lastAccount();
      props.onSignedIn({ email: p.email, name: last.name || p.name, company: last.company || p.company });
    } else if (p && passState(p) === 'ended') {
      setStep('ended');
      if (!quiet) setProblem(came ? 'Nothing has changed yet.' : 'Can’t reach the sign-in service. Check your internet and try again.');
    } else if (needsNewCode()) {
      setStep('details');
    } else if (!quiet) {
      setProblem('Can’t reach the sign-in service. Check your internet and try again.');
    }
  };
  // Usually the internet is back by now, and this page is gone in a second.
  useEffect(() => {
    if (step === 'stale' || step === 'ended') void again(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const here =
    props.projectCount > 0 ? `Your ${props.projectCount === 1 ? 'project is' : `${props.projectCount} projects are`} still here.` : '';
  const say = problem && (
    <p className="welcome-ask" role="alert">
      {problem}
    </p>
  );
  const skip = OPEN_BETA && step !== 'ended' && (props.canSkip || stuck) && (
    <button type="button" className="dash-more-link welcome-link" onClick={props.onSkip}>
      Carry on without signing in
    </button>
  );
  const other = (label: string) => (
    <button
      type="button"
      className="dash-more-link welcome-link"
      onClick={() => {
        setProblem('');
        setStep('details');
      }}
    >
      {label}
    </button>
  );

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
            if (step === 'details') send();
            else if (step === 'code') enter();
            else void again(false);
          }}
        >
          {step === 'details' && (
            <>
              <h2>{props.projectCount > 0 ? 'Welcome back' : 'Welcome'}</h2>
              <p className="welcome-card-text">
                {here ? `Sign in once to carry on. ${here}` : 'Sign in once and you stay signed in on this computer.'}
              </p>
              <label className="np-field">
                <span>Email</span>
                <input ref={first} type="email" autoComplete="email" spellCheck={false} {...field('email')} />
              </label>
              <label className="np-field">
                <span>Your name</span>
                <input autoComplete="name" maxLength={200} {...field('name')} />
              </label>
              <label className="np-field">
                <span>Company (goes on your quotes and invoices)</span>
                <input autoComplete="organization" maxLength={200} {...field('company')} />
              </label>
              {say}
              <button type="submit" className="welcome-start" disabled={busy}>
                {busy ? 'Sending…' : 'Email me a code'}
              </button>
              {skip}
              <div className="welcome-note">
                No password: we email you a code. Your email, name, company, tools and when you last used the app are
                kept online. Your plans, measurements and prices stay on this computer.
              </div>
            </>
          )}
          {step === 'code' && (
            <>
              <h2>Check your email</h2>
              <p className="welcome-card-text">
                We sent a code to <strong>{a.email.trim()}</strong>. If it isn’t there in a minute, look in junk mail.
              </p>
              <label className="np-field">
                <span>Code</span>
                <input
                  ref={first}
                  className="np-input welcome-code"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  spellCheck={false}
                  maxLength={14}
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                />
              </label>
              {say}
              <button type="submit" className="welcome-start" disabled={busy}>
                {busy ? 'Checking…' : 'Sign in'}
              </button>
              <div className="welcome-links">
                <button type="button" className="dash-more-link welcome-link" disabled={busy || wait > 0} onClick={send}>
                  {wait > 0 ? `Send a new code in ${wait} s` : 'Send a new code'}
                </button>
                {other('Change the email')}
              </div>
              {skip}
            </>
          )}
          {step === 'stale' && (
            <>
              <h2>Welcome back</h2>
              <p className="welcome-card-text">
                It’s been a while since this app was online, so it needs to check your account. Connect to the
                internet and try again. {here}
              </p>
              {say}
              <button type="submit" className="welcome-start" disabled={busy}>
                {busy ? 'Checking…' : 'Try again'}
              </button>
              {skip}
            </>
          )}
          {step === 'ended' && (
            <>
              <h2>Your access has ended</h2>
              <p className="welcome-card-text">
                {currentPass()?.email ?? 'This account'} has no tools right now. {here}
              </p>
              {say}
              <button type="submit" className="welcome-start" disabled={busy}>
                {busy ? 'Checking…' : 'Check again'}
              </button>
              {other('Use a different email')}
            </>
          )}
        </form>
      </div>
    </div>
  );
}
