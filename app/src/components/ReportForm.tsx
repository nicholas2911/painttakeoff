import { useState } from 'react';
import pkg from '../../package.json';
import { useEscape } from '../useEscape';
import DiscordLink from './DiscordLink';
import { MAX_MESSAGE, REPORT_KINDS, sendReport, type ReportKind, type SendResult } from '../reports';

/** Kept while the app is open, so closing the window doesn't lose it. */
let draft = '';

interface About {
  trade: string;
  place: string;
  detail?: string;
}

/** Say what went wrong and send it. Shows exactly what goes with it. */
export function ReportForm(props: About & { onClose(): void }) {
  const [kind, setKind] = useState<ReportKind>('broken');
  const [message, setMessage] = useState(draft);
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<SendResult | null>(null);
  const crashed = !!props.detail;
  const ready = !!message.trim() || crashed;

  if (result) {
    const text =
      'id' in result
        ? `Thanks. It’s report number ${result.id}.`
        : result.waiting === 'offline'
          ? 'You’re not online. It’s saved here and will send by itself when you are.'
          : result.waiting === 'signin'
            ? 'It’s saved here and will send once you sign in again.'
            : 'It couldn’t be sent just now. It’s saved here and will send by itself later.';
    return (
      <div role="status">
        <p className="modal-text">{text}</p>
        {!crashed && <DiscordLink offer />}
        <div className="modal-actions">
          <button type="button" className="tool go-button" autoFocus onClick={props.onClose}>
            Done
          </button>
        </div>
      </div>
    );
  }

  const send = async () => {
    if (!ready || sending) return;
    setSending(true);
    const r = await sendReport({ kind, message: message.trim() || 'The app stopped.', trade: props.trade, place: props.place, detail: props.detail ?? '' });
    draft = '';
    setResult(r);
  };

  return (
    <form
      className="report-form"
      onSubmit={(e) => {
        e.preventDefault();
        void send();
      }}
    >
      {!crashed && (
        <div className="kind-picker report-kinds" role="group" aria-label="What is it?">
          {REPORT_KINDS.map((k) => (
            <button key={k.id} type="button" className={kind === k.id ? 'active' : ''} aria-pressed={kind === k.id} onClick={() => setKind(k.id)}>
              {k.label}
            </button>
          ))}
        </div>
      )}
      <label className="np-field">
        <span>{crashed ? 'What were you doing? (optional)' : kind === 'idea' ? 'What would help you?' : 'What did you do, and what happened?'}</span>
        <textarea
          autoFocus
          className="np-input"
          rows={5}
          maxLength={MAX_MESSAGE}
          value={message}
          placeholder={kind === 'idea' ? 'e.g. I’d like to price stairs by the step' : 'e.g. I drew a wall on page 3 and the length came out double'}
          onChange={(e) => {
            draft = e.target.value;
            setMessage(e.target.value);
          }}
        />
      </label>
      <p className="report-with">
        Sent with it: your name and email, version {pkg.version}
        {props.trade && `, ${props.trade}`}
        {props.place && `, ${props.place}`}
        {crashed && `, and the error “${props.detail}”`}. Your plan, its name and your prices are not sent.
      </p>
      <div className="modal-actions">
        <button type="button" className="tool" onClick={props.onClose}>
          Cancel
        </button>
        <button type="submit" className="tool go-button" disabled={!ready || sending}>
          {sending ? 'Sending…' : 'Send'}
        </button>
      </div>
    </form>
  );
}

export default function ReportModal(props: About & { onClose(): void }) {
  useEscape(props.onClose);
  return (
    <div className="modal-backdrop report-backdrop" onMouseDown={(e) => e.target === e.currentTarget && props.onClose()}>
      <div className="modal" role="dialog" aria-label="Report a problem">
        <div className="modal-title">Report a problem</div>
        <ReportForm {...props} />
      </div>
    </div>
  );
}
