import { usePaper } from '../invoice/paper';
import { fmtMoney } from '../money';

/** On a client's document: say it went out, so its prices stay put. */
export default function SentButton(props: { toolId: string; amount: number }) {
  const { projectId, bid, onSent, onUnsent } = usePaper();
  if (!projectId) return null;
  const was = bid?.trades?.[props.toolId];
  const send = (label: string) => (
    <button
      className="tool"
      title="Keeps the prices this bid was made with, so changing your prices later doesn’t change it"
      onClick={() => onSent(props.toolId, props.amount)}
    >
      {label}
    </button>
  );
  if (was === undefined) return send('Mark as sent');
  const changed = Math.abs(was - props.amount) >= 0.005;
  return (
    <span className="sent-note">
      {changed ? `Sent at ${fmtMoney(was)}, different now` : `Sent ${new Date(bid!.sentOn ?? Date.now()).toLocaleDateString('en-CA', { day: 'numeric', month: 'long' })}`}
      <button className="unit-switch" onClick={() => onUnsent(props.toolId)} title="Back to working on it, at your prices of today">
        Not sent
      </button>
      {changed && send('Mark as sent again')}
    </span>
  );
}
