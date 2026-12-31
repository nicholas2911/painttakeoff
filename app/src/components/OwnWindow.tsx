import { useEffect, useRef, useState } from 'react';
import type { OwnWindowName } from './sideWindow';

/** Is it filling the screen, and how many monitors are there? */
interface Frame {
  full: boolean;
  monitors: number;
}

/** A window opened with openOwnWindow: the app's colours, its title, and Esc
 *  and F11 for full screen. `onKey` gets the other keys. */
export function useWindowFrame(win: Window | null, name: OwnWindowName, title: string, dark: boolean, onKey: (e: KeyboardEvent) => void): Frame {
  const [frame, setFrame] = useState<Frame>({ full: false, monitors: 1 });
  const now = useRef({ frame, onKey });
  now.current = { frame, onKey };
  useEffect(() => {
    if (win) win.document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  }, [win, dark]);
  useEffect(() => {
    if (win) win.document.title = title;
  }, [win, title]);
  useEffect(() => {
    const bridge = win ? window.painttakeoff?.sideWindow : undefined;
    if (!bridge) return;
    bridge.onState(setFrame, name);
    return () => bridge.onState(null, name);
  }, [win, name]);
  useEffect(() => {
    if (!win) return;
    const key = (e: KeyboardEvent) => {
      const bar = window.painttakeoff?.sideWindow;
      if (bar && (e.key === 'F11' || (e.key === 'Escape' && now.current.frame.full))) {
        e.preventDefault();
        if (!e.repeat) bar.act('full', name);
        return;
      }
      now.current.onKey(e);
    };
    win.addEventListener('keydown', key);
    return () => win.removeEventListener('keydown', key);
  }, [win, name]);
  return frame;
}

/** The window's own bar. The installed app has it drawn here; a browser gives
 *  its windows one already. */
export function WindowBar({ name, title, frame, onClose }: { name: OwnWindowName; title: string; frame: Frame; onClose(): void }) {
  const bridge = window.painttakeoff?.sideWindow;
  if (!bridge) return null;
  return (
    <div className="titlebar">
      <span className="side-title">{title}</span>
      <div className="tb-drag" />
      {frame.monitors > 1 && (
        <button className="tb-report" onClick={() => bridge.act('next', name)} title="Move this window to your next monitor">
          Next monitor
        </button>
      )}
      <div className="tb-buttons">
        <button className="win-btn" onClick={() => bridge.act('minimize', name)} title="Minimize" aria-label="Minimize">
          <svg width="12" height="12" viewBox="0 0 12 12">
            <line x1="1" y1="6" x2="11" y2="6" stroke="currentColor" strokeWidth="1.2" />
          </svg>
        </button>
        <button
          className="win-btn"
          onClick={() => bridge.act('full', name)}
          title={frame.full ? 'Leave full screen (Esc)' : 'Full screen (F11)'}
          aria-label={frame.full ? 'Leave full screen' : 'Full screen'}
        >
          <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.2">
            <path d={frame.full ? 'M4 1v3H1M8 1v3h3M4 11V8H1M8 11V8h3' : 'M1 4V1h3M8 1h3v3M1 8v3h3M8 11h3V8'} />
          </svg>
        </button>
        <button className="win-btn close" onClick={onClose} title="Close" aria-label="Close this window">
          <svg width="12" height="12" viewBox="0 0 12 12">
            <path d="M1 1l10 10M11 1L1 11" stroke="currentColor" strokeWidth="1.2" />
          </svg>
        </button>
      </div>
    </div>
  );
}

/** Closes the window when it's done with, or with the app; `onGone` when the
 *  user closes it. */
export function useOwnWindow(win: Window | null, onGone: () => void): void {
  const last = useRef<Window | null>(null);
  const now = useRef(onGone);
  now.current = onGone;
  useEffect(() => {
    if (last.current !== win) last.current?.close();
    last.current = win;
    if (!win) return;
    let done = false;
    const gone = () => {
      if (done || !win.closed) return;
      done = true;
      now.current();
    };
    const timer = window.setInterval(gone, 300);
    win.addEventListener('pagehide', () => window.setTimeout(gone, 20));
    const close = () => win.close();
    window.addEventListener('pagehide', close);
    return () => {
      done = true;
      window.clearInterval(timer);
      window.removeEventListener('pagehide', close);
    };
  }, [win]);
}
