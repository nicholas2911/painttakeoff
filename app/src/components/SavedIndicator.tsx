import { useEffect, useState } from 'react';
import { onSaveState, saveState, type SaveState } from '../saveWatch';

function clock(ms: number): string {
  return new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

/** "✓ Saved" in the status bar; a plain warning if a save failed. */
export default function SavedIndicator(props: { onBackup?(): void }) {
  const [s, setS] = useState<SaveState>(saveState());
  const [flash, setFlash] = useState(false);
  useEffect(
    () =>
      onSaveState((next) => {
        setS(next);
        if (!next.failedAt) {
          setFlash(true);
          window.setTimeout(() => setFlash(false), 900);
        }
      }),
    [],
  );
  if (s.failedAt) {
    return (
      <span className="saved-ind failed" role="status">
        ⚠ Not saved — this computer’s storage for Pricing Toolbox is full.{' '}
        {props.onBackup && (
          <button className="unit-switch" onClick={props.onBackup}>
            Back up this project
          </button>
        )}{' '}
        then delete old projects from Home.
      </span>
    );
  }
  return (
    <span
      className={`saved-ind ${flash ? 'flash' : ''}`}
      role="status"
      title={s.at ? `Saved on this computer at ${clock(s.at)}. Everything saves as you go.` : 'Everything saves as you go.'}
    >
      ✓ Saved
    </span>
  );
}
