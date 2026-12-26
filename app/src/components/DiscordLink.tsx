import { useEffect, useState } from 'react';
import { askDiscord, knownDiscord, linkDiscord, unlinkDiscord } from '../discord';

/** How often, and for how long, to look for the link after opening Discord. */
const LOOK_MS = 3000;
const LOOK_FOR = 5 * 60 * 1000;

/** Connect Discord, or who is connected. Shows nothing until the server says
 *  it's set up. `offer`: the longer version, after a report. */
export default function DiscordLink(props: { offer?: boolean }) {
  const [state, setState] = useState(knownDiscord);
  /** When Discord's page was opened. */
  const [since, setSince] = useState(0);
  const [trouble, setTrouble] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let on = true;
    void askDiscord().then((s) => on && s && setState(s));
    return () => {
      on = false;
    };
  }, []);

  useEffect(() => {
    if (!since) return;
    let on = true;
    const timer = window.setInterval(() => {
      if (Date.now() - since > LOOK_FOR) return setSince(0);
      void askDiscord().then((s) => {
        if (!on || !s?.name) return;
        setState(s);
        setSince(0);
      });
    }, LOOK_MS);
    return () => {
      on = false;
      window.clearInterval(timer);
    };
  }, [since]);

  if (!state?.ready) return null;

  const run = async (act: () => Promise<boolean>, then: () => void) => {
    setBusy(true);
    setTrouble('');
    if (await act()) then();
    else setTrouble('That didn’t work. Check your internet and try again.');
    setBusy(false);
  };
  const link = (label: string, act: () => void, title?: string) => (
    <button type="button" className="dash-more-link" disabled={busy} onClick={act} title={title}>
      {label}
    </button>
  );
  const connect = () => void run(linkDiscord, () => setSince(Date.now()));
  const said = trouble && <span role="alert">{trouble}</span>;

  if (state.name)
    return props.offer ? (
      <p className="modal-text">We’ll answer in your private ticket on Discord.</p>
    ) : (
      <span className="discord-link">
        <span>Discord: {state.name}</span>
        {link('Disconnect', () => void run(unlinkDiscord, () => setState(knownDiscord())), 'Reports stop opening tickets with you in them. To leave our server, do that in Discord.')}
        {said}
      </span>
    );
  if (since)
    return (
      <span className="discord-link" role="status">
        <span>Finish in your browser…</span>
        {link('Open it again', connect)}
        {said}
      </span>
    );
  return props.offer ? (
    <div className="discord-offer">
      <p className="modal-text">Use Discord? Connect it once and each report opens a private chat with us. If you don’t, we’ll email you.</p>
      {link('Connect Discord', connect)}
      {said}
    </div>
  ) : (
    <span className="discord-link">
      {link('Connect Discord', connect, 'Optional: get answers to your reports in a private chat')}
      {said}
    </span>
  );
}
