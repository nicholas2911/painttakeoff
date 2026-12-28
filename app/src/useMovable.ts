import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';

/**
 * Boxes that sit over the plan can be dragged out of the way.
 *
 * Put `ref` on the box and the class "movable" (its grip). It moves by any
 * part that isn't a button or a box to type in, or only by `handle`. It
 * can't leave the plan's area, also when the window or the box changes size,
 * and a double-click on the grip's row puts it back.
 */
interface Spot {
  x: number;
  y: number;
}
const KEY = 'pt:v1:boxes';
const load = (): Record<string, Spot> => {
  try {
    const all = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, Spot> | null;
    return all && typeof all === 'object' ? all : {};
  } catch {
    return {};
  }
};
const save = (name: string, spot: Spot | null) => {
  const all = load();
  if (spot) all[name] = spot;
  else delete all[name];
  try {
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    /* it opens in its usual place next time */
  }
};
const CONTROLS = 'button, input, select, textarea, a, label, summary, canvas, [contenteditable], [role=button]';

export function useMovable<E extends HTMLElement>(
  /** Remembered under this name. Without one it opens in its usual place. */
  name?: string,
  handle?: string,
): (el: E | null) => void {
  const box = useRef<E | null>(null);
  /** Where the user put it, from the corner of the plan's area. */
  const spot = useRef<Spot | null>(null);
  const shift = useRef<Spot>({ x: 0, y: 0 });
  const undo = useRef<(() => void) | null>(null);

  const place = useCallback(() => {
    const el = box.current;
    const area = document.querySelector('.viewer-wrap')?.getBoundingClientRect();
    if (!el || !area) return;
    if (!spot.current) {
      if (shift.current.x || shift.current.y) el.style.translate = '';
      shift.current = { x: 0, y: 0 };
      return;
    }
    const now = el.getBoundingClientRect();
    const inside = (v: number, size: number, room: number) => Math.max(0, Math.min(v, room - size));
    const x = Math.round(shift.current.x + area.x + inside(spot.current.x, now.width, area.width) - now.x);
    const y = Math.round(shift.current.y + area.y + inside(spot.current.y, now.height, area.height) - now.y);
    if (x === shift.current.x && y === shift.current.y) return;
    shift.current = { x, y };
    el.style.translate = `${x}px ${y}px`;
  }, []);

  // Its usual place can change with what it shows.
  useLayoutEffect(place);
  useEffect(() => () => undo.current?.(), []);

  return useCallback(
    (el: E | null) => {
      undo.current?.();
      undo.current = null;
      box.current = el;
      if (!el) return;
      shift.current = { x: 0, y: 0 };
      if (name) spot.current = load()[name] ?? null;

      const grabs = (t: EventTarget | null) =>
        t instanceof Element && !t.closest(CONTROLS) && (!handle || !!t.closest(handle));
      const onDown = (e: PointerEvent) => {
        if (e.button !== 0 || !grabs(e.target)) return;
        const r = el.getBoundingClientRect();
        // On its own scroll bar.
        if (e.clientX > r.left + el.clientLeft + el.clientWidth) return;
        const from = { x: e.clientX, y: e.clientY };
        let moving = false;
        const onMove = (m: PointerEvent) => {
          if (m.pointerId !== e.pointerId) return;
          if (!moving && Math.hypot(m.clientX - from.x, m.clientY - from.y) < 4) return;
          const area = document.querySelector('.viewer-wrap')?.getBoundingClientRect();
          if (!area) return;
          if (!moving) {
            moving = true;
            el.classList.add('moving');
          }
          m.preventDefault();
          spot.current = { x: r.x + m.clientX - from.x - area.x, y: r.y + m.clientY - from.y - area.y };
          place();
        };
        const onUp = (u?: PointerEvent) => {
          if (u && u.pointerId !== e.pointerId) return;
          window.removeEventListener('pointermove', onMove);
          window.removeEventListener('pointerup', onUp);
          window.removeEventListener('pointercancel', onUp);
          el.classList.remove('moving');
          if (!moving) return;
          // Where it ended up, not how far past the edge the mouse went.
          const area = document.querySelector('.viewer-wrap')?.getBoundingClientRect();
          const end = el.getBoundingClientRect();
          if (area) spot.current = { x: end.x - area.x, y: end.y - area.y };
          if (name) save(name, spot.current);
        };
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
        window.addEventListener('pointercancel', onUp);
      };
      const onDouble = (e: MouseEvent) => {
        if (!spot.current || !grabs(e.target)) return;
        spot.current = null;
        if (name) save(name, null);
        place();
      };
      el.addEventListener('pointerdown', onDown);
      el.addEventListener('dblclick', onDouble);
      const sizes = new ResizeObserver(place);
      sizes.observe(el);
      const area = document.querySelector('.viewer-wrap');
      if (area) sizes.observe(area);
      undo.current = () => {
        el.removeEventListener('pointerdown', onDown);
        el.removeEventListener('dblclick', onDouble);
        sizes.disconnect();
      };
      place();
    },
    [name, handle, place],
  );
}
