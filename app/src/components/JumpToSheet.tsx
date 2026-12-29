import { useEffect, useMemo, useState } from 'react';
import { ModalShell } from './Modals';
import type { PlanDoc } from '../pdf/pdfDocument';
import { sheetOf } from '../pdf/sheetNumbers';
import { sameSize, sheetMap } from '../pdf/sheetLinks';
import { numbersOf } from '../pdf/useSheetLinks';

interface Props {
  doc: PlanDoc;
  pages: { pageNum: number; label: string; count: number }[];
  current: number;
  /** The pages of each PDF, in order, and what the user called some. */
  runs: number[][];
  nameOf(page: number): string;
  told: Record<string, string>;
  /** Looking for this one: a number that led nowhere. */
  title?: string;
  /** `counted`: the number it went by, when that was only counted. */
  onGo(pageNum: number, counted?: string): void;
  onClose(): void;
}

/** G / Ctrl+G: type a sheet's number or part of its name, Enter to go. */
export default function JumpToSheet(props: Props) {
  const [q, setQ] = useState('');
  const [pick, setPick] = useState(0);
  // Sheet numbers off the title blocks, so "A2.01" works without naming it.
  const [nos, setNos] = useState<Record<number, string>>({});
  const [sizes, setSizes] = useState<Map<number, { w: number; h: number }> | null>(null); // once all are read
  const { doc, runs, nameOf, told } = props;
  const nums = [...new Set([...props.pages.map((p) => p.pageNum), ...runs.flat()])].join();
  useEffect(() => {
    let on = true;
    void (async () => {
      const seen = new Map<number, { w: number; h: number }>();
      for (const n of nums.split(',').map(Number)) {
        if (!on) return;
        const s = await sheetOf(doc, n).catch(() => null);
        if (s) seen.set(n, s);
        const no = s?.no;
        if (on && no) setNos((m) => ({ ...m, [n]: no }));
      }
      if (on) setSizes(seen);
    })();
    return () => {
      on = false;
    };
  }, [doc, nums]);
  // The ones that can't be read, counted from the ones that can.
  const counted = useMemo(() => {
    if (!sizes) return new Map<number, string>();
    const all = runs.flat();
    return sheetMap(runs, numbersOf(all, new Map(Object.entries(nos).map(([n, no]) => [Number(n), no])), nameOf, told), sameSize(sizes)).guessed;
  }, [sizes, runs, nos, nameOf, told]);
  const matches = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (!t) return props.pages;
    const no = (p: { pageNum: number }) => (nos[p.pageNum] ?? told[p.pageNum] ?? '').toLowerCase();
    const maybe = (p: { pageNum: number }) => (counted.get(p.pageNum) ?? '').toLowerCase().startsWith(t);
    const exact = props.pages.filter((p) => String(p.pageNum) === t || p.label.toLowerCase() === t || no(p) === t);
    const starts = props.pages.filter((p) => !exact.includes(p) && (p.label.toLowerCase().startsWith(t) || no(p).startsWith(t)));
    const has = props.pages.filter(
      (p) => !exact.includes(p) && !starts.includes(p) && (p.label.toLowerCase().includes(t) || String(p.pageNum).startsWith(t) || maybe(p)),
    );
    return [...exact, ...starts, ...has];
  }, [q, props.pages, nos, told, counted]);
  const go = (n: number) => props.onGo(n, q.trim() ? counted.get(n) : undefined);
  const sel = Math.min(pick, Math.max(0, matches.length - 1));

  return (
    <ModalShell title={props.title ?? 'Go to sheet'} onCancel={props.onClose}>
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
            go(matches[sel].pageNum);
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
            onClick={() => go(p.pageNum)}
          >
            <span className="jump-label">
              {p.label}
              {(nos[p.pageNum] ?? told[p.pageNum]) && !p.label.toUpperCase().includes(nos[p.pageNum] ?? told[p.pageNum]) && <em className="jump-no"> {nos[p.pageNum] ?? told[p.pageNum]}</em>}
              {counted.get(p.pageNum) && (
                <em className="jump-no" title="Its number can’t be read. This is counted from the sheets around it.">
                  {' '}
                  {counted.get(p.pageNum)}?
                </em>
              )}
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
