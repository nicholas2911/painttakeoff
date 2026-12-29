import { useEffect, useMemo, useRef, useState } from 'react';
import { findIn, readLines, type Hit, type Line } from '../pdf/findWords';
import type { PlanDoc } from '../pdf/pdfDocument';
import { useMovable } from '../useMovable';

/** The words of each open plan, by page. Read once. */
const known = new WeakMap<PlanDoc, Map<number, Line[]>>();
const MOST_SHOWN = 300;

/** The words around it, with it in bold. */
function Around({ hit }: { hit: Hit }) {
  const a = Math.max(0, hit.from - 24);
  const b = Math.min(hit.text.length, hit.to + 40);
  return (
    <span>
      {a > 0 && '…'}
      {hit.text.slice(a, hit.from)}
      <strong>{hit.text.slice(hit.from, hit.to)}</strong>
      {hit.text.slice(hit.to, b)}
      {b < hit.text.length && '…'}
    </span>
  );
}

/** Ctrl+F: find words on every sheet, and go to them. */
export default function FindCard(props: {
  doc: PlanDoc;
  /** The project's page numbers, in order. */
  pages: number[];
  page: number;
  labelOf(n: number): string;
  /** Goes up each time Ctrl+F is pressed: back to the box. */
  asked: number;
  onHits(hits: Hit[], at: Hit | null): void;
  onGo(hit: Hit): void;
  onClose(): void;
}) {
  const movable = useMovable<HTMLDivElement>('find');
  const { doc, pages, onHits } = props;
  const [query, setQuery] = useState('');
  const [whole, setWhole] = useState(false);
  const [at, setAt] = useState<Hit | null>(null);
  const [read, setRead] = useState(0);
  const box = useRef<HTMLInputElement>(null);

  useEffect(() => {
    box.current?.focus();
    box.current?.select();
  }, [props.asked]);

  const words = useMemo(() => {
    let m = known.get(doc);
    if (!m) known.set(doc, (m = new Map()));
    return m;
  }, [doc]);

  // The sheet on screen first.
  const pageRef = useRef(props.page);
  pageRef.current = props.page;
  useEffect(() => {
    let stop = false;
    const run = async () => {
      const here = pageRef.current;
      for (const n of [here, ...pages.filter((p) => p !== here)]) {
        if (stop) return;
        if (words.has(n)) continue;
        let lines: Line[] = [];
        try {
          lines = await readLines(await doc.getPage(n));
        } catch (err) {
          if (stop) return;
          console.error(err);
        }
        words.set(n, lines);
        if (!stop) setRead((r) => r + 1);
      }
    };
    void run();
    return () => {
      stop = true;
    };
  }, [doc, pages, words]);

  const hits = useMemo(
    () => (query.trim() ? pages.flatMap((n) => findIn(words.get(n) ?? [], query, whole, n)) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `read`: more words came in
    [query, whole, pages, words, read],
  );
  useEffect(() => setAt(null), [query, whole]);
  useEffect(() => {
    onHits(hits, at);
  }, [hits, at, onHits]);
  useEffect(() => () => onHits([], null), [onHits]);

  const left = pages.filter((n) => !words.has(n)).length;
  const blank = pages.filter((n) => words.get(n)?.length === 0).length;
  const index = at ? hits.findIndex((h) => h.page === at.page && h.x === at.x && h.y === at.y && h.from === at.from) : -1;
  const go = (h: Hit | undefined) => {
    if (!h) return;
    setAt(h);
    props.onGo(h);
  };
  const step = (by: number) => {
    if (!hits.length) return;
    // From the sheet on screen, the first time.
    if (index === -1) return go(hits.find((h) => h.page === props.page) ?? hits[0]);
    go(hits[(index + by + hits.length) % hits.length]);
  };
  const shown = hits.slice(0, MOST_SHOWN);
  const count = (n: number) => hits.reduce((s, h) => s + (h.page === n ? 1 : 0), 0);

  return (
    <div
      className="qa-card changes-card find-card movable"
      ref={movable}
      role="search"
      aria-label="Find words"
      onKeyDown={(e) => {
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
          e.preventDefault();
          box.current?.select();
          box.current?.focus();
        }
        if (e.key === 'Escape') {
          e.stopPropagation();
          props.onClose();
        }
      }}
    >
      <div className="qa-title">Find words on the plans</div>
      <input
        ref={box}
        className="np-input"
        aria-label="Words to find"
        placeholder="Tile, WC1, fire rated…"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== 'Enter') return;
          e.preventDefault();
          step(e.shiftKey ? -1 : 1);
        }}
      />
      <div className="find-row">
        <label className="find-whole">
          <input type="checkbox" checked={whole} onChange={(e) => setWhole(e.target.checked)} />
          Whole words only
        </label>
        {hits.length > 0 && (
          <span className="find-steps">
            <button className="tool" aria-label="Previous" title="Previous (Shift + Enter)" onClick={() => step(-1)}>
              ‹
            </button>
            <button className="tool" aria-label="Next" title="Next (Enter)" onClick={() => step(1)}>
              ›
            </button>
          </span>
        )}
      </div>
      {query.trim() !== '' && (
        <p className="we-dim" role="status">
          {hits.length === 0
            ? left > 0
              ? 'Looking…'
              : 'Not found.'
            : `${index >= 0 ? `${index + 1} of ` : ''}${hits.length} found on ${new Set(hits.map((h) => h.page)).size} ${new Set(hits.map((h) => h.page)).size === 1 ? 'sheet' : 'sheets'}${left > 0 ? ', still looking…' : ''}`}
        </p>
      )}
      <ul className="ch-sheets">
        {shown.map((h, i) => (
          <li key={`${h.page}-${i}`}>
            {(i === 0 || shown[i - 1].page !== h.page) && (
              <div className={`find-sheet ${h.page === props.page ? 'on' : ''}`}>
                <span>{props.labelOf(h.page)}</span>
                <span className="we-dim">{count(h.page)}</span>
              </div>
            )}
            <button className={`find-hit ${index === i ? 'on' : ''}`} aria-current={index === i} onClick={() => go(h)}>
              <Around hit={h} />
            </button>
          </li>
        ))}
      </ul>
      {hits.length > MOST_SHOWN && <p className="we-dim">The first {MOST_SHOWN} are listed. Type more to narrow it down.</p>}
      {blank > 0 && left === 0 && (
        <p className="np-hint">
          {blank === pages.length
            ? 'These sheets have no words to search: they are pictures (scans), or their letters are drawn as lines.'
            : `${blank} ${blank === 1 ? 'sheet has' : 'sheets have'} no words to search (a scan, or letters drawn as lines). Look ${blank === 1 ? 'it' : 'them'} over yourself.`}
        </p>
      )}
      <div className="modal-actions">
        <button className="tool" onClick={props.onClose}>
          Close
        </button>
      </div>
    </div>
  );
}
