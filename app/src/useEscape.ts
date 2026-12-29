import { useEffect, useRef } from 'react';

/**
 * Esc closes the window on top — only that one.
 *
 * Every window used to add its own keydown listener with the props as a
 * dependency. Any re-render during the keypress (the app's own Esc handling
 * clearing a selection, say) swapped the listener mid-dispatch, the browser
 * skipped the removed one, and Esc did nothing. Here the listener is added
 * once per open window and reads the latest callback from a ref; a stack
 * makes sure a window opened over another closes first.
 *
 * A focused field is blurred before closing: the proposal's and work
 * order's text saves on blur, so Esc no longer throws away what was typed.
 */
const stack: number[] = [];
let nextId = 1;
/** Where a window just left the stack. One that replaces it in the same
 *  render (an estimate turning into its list of missing prices) goes back in
 *  that place, so it doesn't jump over a window open on top of it. */
let gap = -1;

export function useEscape(onEscape: () => void, active = true): void {
  const cb = useRef(onEscape);
  cb.current = onEscape;
  useEffect(() => {
    if (!active) return;
    const id = nextId++;
    stack.splice(gap >= 0 ? gap : stack.length, 0, id);
    gap = -1;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      if (stack[stack.length - 1] !== id) return;
      e.preventDefault();
      const el = document.activeElement;
      if (el instanceof HTMLElement && el !== document.body) el.blur();
      cb.current();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      const i = stack.indexOf(id);
      if (i < 0) return;
      stack.splice(i, 1);
      gap = i;
      queueMicrotask(() => (gap = -1));
    };
  }, [active]);
}
