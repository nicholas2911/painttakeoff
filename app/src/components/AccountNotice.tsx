import { currentPass, needsNewCode } from '../auth/session';
import { daysLeft, passRunsOut, passState } from '../auth/pass';
import { toolsInUse } from '../tools/registry';
import { toolsOn } from '../tools/switches';

/** Days before the pass runs out to start saying so. */
const WARN_DAYS = 7;

/** One line on Home when the account needs something: a restart for changed
 *  tools, or to get online before the pass runs out. */
export default function AccountNotice(props: { onSignIn(): void }) {
  const p = currentPass();
  const state = p && passState(p);
  const ids = (l: readonly { id: string }[]) => l.map((t) => t.id).join();
  let text = '';
  let button: { label: string; act(): void } | null = null;
  if (p && state === 'ended') {
    text = 'Your access has ended. Your projects stay on this computer.';
  } else if (ids(toolsOn()) !== ids(toolsInUse())) {
    text = 'Your tools changed.';
    button = { label: 'Restart to use the change', act: () => window.location.reload() };
  } else if (p && state === 'ok' && daysLeft(p) < WARN_DAYS) {
    const by = new Date(passRunsOut(p)).toLocaleDateString('en-CA', { month: 'long', day: 'numeric' });
    if (needsNewCode()) {
      text = `Sign in again before ${by}.`;
      button = { label: 'Sign in', act: props.onSignIn };
    } else text = `This app hasn’t been online for a while. Connect to the internet before ${by} so it can check your account.`;
  }
  if (!text) return null;
  return (
    <div className="account-notice" role="status">
      <span>{text}</span>
      {button && (
        <button type="button" className="tool" onClick={button.act}>
          {button.label}
        </button>
      )}
    </div>
  );
}
