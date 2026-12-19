import { useMemo, useState } from 'react';
import { ModalShell } from './Modals';

interface Props {
  pages: { pageNum: number; label: string; count: number }[];
  current: number;
  onGo(pageNum: number): void;
  onClose(): void;
}

/** G / Ctrl+G: type a sheet's number or part of its name, Enter to go. */
export default function JumpToSheet(props: Props) {
  const [q, setQ] = useState('');
  const [pick, setPick] = useState(0);
  const matches = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (!t) return props.pages;
    const exact = props.pages.filter((p) => String(p.pageNum) === t || p.label.toLowerCase() === t);
    const starts = props.pages.filter((p) => !exact.includes(p) && p.label.toLowerCase().startsWith(t));
    const has = props.pages.filter(
      (p) => !exact.includes(p) && !starts.includes(p) && (p.label.toLowerCase().includes(t) || String(p.pageNum).startsWith(t)),
    );
    return [...exact, ...starts, ...has];
  }, [q, props.pages]);
  const sel = Math.min(pick, Math.max(0, matches.length - 1));

  return (
    <ModalShell title="Go to sheet" onCancel={props.onClose}>
      <input
        className="np-input jump-input"
        autoFocus
        placeholder="Page number or sheet name (e.g. 5, A3, Second floor)"
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setPick(0);
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            setPick(Math.min(matches.length - 1, sel + 1));
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setPick(Math.max(0, sel - 1));
          } else if (e.key === 'Enter' && matches[sel]) {
            props.onGo(matches[sel].pageNum);
          }
        }}
      />
      <div className="jump-list" role="listbox">
        {matches.length === 0 && <div className="jump-empty">No sheet matches “{q}”.</div>}
        {matches.slice(0, 50).map((p, i) => (
          <button
            key={p.pageNum}
            role="option"
            aria-selected={i === sel}
            className={`jump-row ${i === sel ? 'sel' : ''} ${p.pageNum === props.current ? 'here' : ''}`}
            onMouseEnter={() => setPick(i)}
            onClick={() => props.onGo(p.pageNum)}
          >
            <span className="jump-label">{p.label}</span>
            <span className="jump-meta">
              {p.pageNum === props.current ? 'you are here · ' : ''}
              {p.count ? `${p.count} measured` : 'nothing yet'}
            </span>
          </button>
        ))}
      </div>
    </ModalShell>
  );
}
