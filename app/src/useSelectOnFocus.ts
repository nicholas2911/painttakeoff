import { useEffect, useRef } from 'react';

/**
 * Select a box's text when it is clicked into, so typing replaces it.
 *
 * It has to wait a frame (the click itself puts the cursor back), and on a
 * busy computer that frame can come after the first keys: the selection
 * then landed mid-number and the next key wiped it, so 12.5 was saved as 5.
 * So a key pressed first does the selecting itself, before it types.
 */
export function useSelectOnFocus() {
  const waiting = useRef<{ el: HTMLInputElement; frame: number } | null>(null);
  const cancel = () => {
    if (waiting.current) cancelAnimationFrame(waiting.current.frame);
    waiting.current = null;
  };
  const now = () => {
    const el = waiting.current?.el;
    cancel();
    el?.select();
  };
  useEffect(() => cancel, []);
  return {
    /** From onFocus. */
    soon(el: HTMLInputElement) {
      cancel();
      waiting.current = { el, frame: requestAnimationFrame(now) };
    },
    /** First thing in onKeyDown. */
    now,
    /** From onChange (a paste or drop) and onBlur. */
    cancel,
  };
}
