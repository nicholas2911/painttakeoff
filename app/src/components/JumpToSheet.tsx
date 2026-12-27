import { useEffect, useMemo, useState } from 'react';
import { ModalShell } from './Modals';
import type { PlanDoc } from '../pdf/pdfDocument';
import { sheetOf } from '../pdf/sheetNumbers';

interface Props {
  doc: PlanDoc;
  pages: { pageNum: number; label: string; count: number }[];
  current: number;
  onGo(pageNum: number): void;
  onClose(): void;
}

/** G / Ctrl+G: type a sheet's number or part of its name, Enter to go. */
export default function JumpToSheet(props: Props) {
  const [q, setQ] = useState('');
  const [pick, setPick] = useState(0);
  // Sheet numbers off the title blocks, so "A2.01" works without naming it.
  const [nos, setNos] = useState<Record<number, string>>({});
  const { doc } = props;
  const nums = props.pages.map((p) => p.pageNum).join();
  useEffect(() => {
    let on = true;
    void (async () => {
      for (const n of nums.split(',').map(Number)) {
        if (!on) return;
        const no = await sheetOf(doc, n).then((s) => s.no, () => null);
        if (on && no) setNos((m) => ({ ...m, [n]: no }));
      }
    })();
    return () => {
      on = false;
    };
  }, [doc, nums]);
  const matches = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (!t) return props.pages;
    const no = (p: { pageNum: number }) => (nos[p.pageNum] ?? '').toLowerCase();
    const exact = props.pages.filter((p) => String(p.pageNum) === t || p.label.toLowerCase() === t || no(p) === t);
    const starts = props.pages.filter((p) => !exact.includes(p) && (p.label.toLowerCase().startsWith(t) || no(p).startsWith(t)));
    const has = props.pages.filter(
      (p) => !exact.includes(p) && !starts.includes(p) && (p.label.toLowerCase().includes(t) || String(p.pageNum).startsWith(t)),
    );
    return [...exact, ...starts, ...has];
  }, [q, props.pages, nos]);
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
            <span className="jump-label">
              {p.label}
              {nos[p.pageNum] && !p.label.toUpperCase().includes(nos[p.pageNum]) && <em className="jump-no"> {nos[p.pageNum]}</em>}
            </span>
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
