import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useMovable } from '../useMovable';
import { LAST_BASIC, loadTour, openAt, saveTour, type TourPart } from './parts';

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
const GAP = 6;
const WIDTH = 420;

const boxesOf = (points: readonly string[]): Box[] =>
  points.flatMap((p) => {
    const r = document.querySelector(`[data-tour="${p}"]`)?.getBoundingClientRect();
    return r && r.width > 0 ? [{ x: r.x - GAP, y: r.y - GAP, w: r.width + GAP * 2, h: r.height + GAP * 2 }] : [];
  });

/**
 * The tutorial: a card that points at the real buttons, one part at a time.
 * Nothing is locked: the buttons still work while it is up. Using one moves
 * the card out of the way to the corner.
 */
export default function Tutorial(props: { parts: readonly TourPart[]; onExit(): void }) {
  const { parts } = props;
  const [id, setId] = useState(() => openAt(parts));
  const at = Math.max(0, parts.findIndex((p) => p.id === id));
  const part = parts[at];
  const [seen, setSeen] = useState<readonly string[]>(() => loadTour().seen ?? []);
  const [listOpen, setListOpen] = useState(false);
  /** They're trying the button: stop dimming, and get out of the way. */
  const [trying, setTrying] = useState(false);
  const [boxes, setBoxes] = useState<Box[]>([]);
  /** Where the plan starts: the card stays below every bar. */
  const [planTop, setPlanTop] = useState(0);
  const card = useRef<HTMLDivElement | null>(null);
  const movable = useMovable<HTMLDivElement>();
  const setCard = useCallback(
    (el: HTMLDivElement | null) => {
      card.current = el;
      movable(el);
    },
    [movable],
  );
  const last = at === parts.length - 1;

  const go = (next: string) => {
    setId(next);
    setListOpen(false);
    setTrying(false);
  };

  useEffect(() => {
    const all = [...new Set([...(loadTour().seen ?? []), part.id])];
    saveTour({ at: part.id, seen: all, offered: true });
    setSeen(all);
  }, [part.id]);

  // Where the buttons are now: the toolbar rewraps with the window.
  const points = part.points.join();
  useLayoutEffect(() => {
    let was = '';
    const look = () => {
      const now = boxesOf(points.split(','));
      setPlanTop(document.querySelector('.viewer-wrap')?.getBoundingClientRect().y ?? 0);
      const text = JSON.stringify(now);
      if (text !== was) {
        was = text;
        setBoxes(now);
      }
    };
    look();
    const t = setInterval(look, 250);
    window.addEventListener('resize', look);
    return () => {
      clearInterval(t);
      window.removeEventListener('resize', look);
    };
  }, [points]);

  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      if (!card.current?.contains(e.target as Node)) setTrying(true);
    };
    window.addEventListener('pointerdown', onDown, true);
    return () => window.removeEventListener('pointerdown', onDown, true);
  }, []);

  useEffect(() => {
    card.current?.querySelector<HTMLButtonElement>('.tour-next')?.focus({ preventScroll: true });
  }, [part.id]);

  const finish = () => {
    saveTour({ at: parts[0].id });
    props.onExit();
  };

  const low = Math.max(planTop, ...boxes.map((b) => b.y + b.h));
  const first = boxes.reduce<Box | null>((a, b) => (!a || b.y > a.y ? b : a), null);
  const left = first ? Math.min(Math.max(12, first.x + first.w / 2 - WIDTH / 2), window.innerWidth - WIDTH - 12) : 12;

  return (
    <>
      <svg className="tour-shade" aria-hidden="true">
        {!trying && (
          <>
            <defs>
              <mask id="tour-holes">
                <rect width="100%" height="100%" fill="white" />
                {boxes.map((b) => (
                  <rect key={`${b.x},${b.y}`} x={b.x} y={b.y} width={b.w} height={b.h} rx={10} fill="black" />
                ))}
              </mask>
            </defs>
            <rect width="100%" height="100%" className="tour-dim" mask="url(#tour-holes)" />
          </>
        )}
        {boxes.map((b) => (
          <rect key={`${b.x},${b.y}`} x={b.x} y={b.y} width={b.w} height={b.h} rx={10} className="tour-ring" />
        ))}
      </svg>
      <div
        ref={setCard}
        className={`tour-card movable${trying ? ' corner' : ''}`}
        role="dialog"
        aria-label="Tutorial"
        style={trying ? undefined : { left, top: low + 12 }}
        onKeyDown={(e) => {
          if (e.key !== 'Escape') return;
          e.preventDefault();
          e.stopPropagation();
          props.onExit();
        }}
      >
        <div className="tour-head">
          <button type="button" className="tour-where" aria-expanded={listOpen} onClick={() => setListOpen((v) => !v)}>
            Part {at + 1} of {parts.length} {listOpen ? '▴' : '▾'}
          </button>
          <button type="button" className="tour-exit" onClick={props.onExit}>
            Exit
          </button>
        </div>
        {listOpen ? (
          <ol className="tour-list" aria-label="Parts">
            {parts.map((p, i) => (
              <li key={p.id} className={parts[i - 1]?.id === LAST_BASIC ? 'tour-more' : undefined}>
                <button type="button" aria-current={p.id === part.id ? 'step' : undefined} onClick={() => go(p.id)}>
                  <span>{p.title}</span>
                  {seen.includes(p.id) && <span className="price-tick">✓</span>}
                </button>
              </li>
            ))}
          </ol>
        ) : (
          <>
            <h2 className="tour-title">{part.title}</h2>
            <p className="tour-text">{part.text}</p>
            <div className="tour-faq">
              {part.faq.map(([q, a]) => (
                <details key={q}>
                  <summary>{q}</summary>
                  <p>{a}</p>
                </details>
              ))}
            </div>
          </>
        )}
        <div className="tour-foot">
          <button type="button" className="tool" disabled={at === 0} onClick={() => go(parts[at - 1].id)}>
            Back
          </button>
          <button type="button" className="tool go-button tour-next" onClick={() => (last ? finish() : go(parts[at + 1].id))}>
            {last ? 'Done' : 'Next'}
          </button>
        </div>
      </div>
    </>
  );
}
