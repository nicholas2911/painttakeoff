/** The second sheet in a window of its own, to put on another monitor. It is
 *  drawn from here (React puts the sheet in its document), so the plan is
 *  loaded once and both move together. */

/** Main lets a window with this name open, and no other (electron/main.cjs). */
const NAME = 'second-sheet';

/** Null when the browser won't open one. */
export function openSideWindow(): Window | null {
  const win = window.open('', NAME, 'popup,width=1100,height=800');
  if (!win) return null;
  const doc = win.document;
  doc.head.replaceChildren();
  doc.body.replaceChildren();
  doc.documentElement.lang = 'en';
  // The app's own styles, as they are now.
  const style = doc.createElement('style');
  style.textContent = [...document.styleSheets].flatMap((s) => [...s.cssRules].map((r) => r.cssText)).join('\n');
  doc.head.append(style);
  // A file dropped here would open in place of the sheet.
  for (const t of ['dragover', 'drop']) win.addEventListener(t, (e) => e.preventDefault());
  win.focus();
  return win;
}

/** Keys that do the same here as in the main window. The rest stay there: a
 *  Delete meant for nothing must not take a wall off the plan. */
const PAGES = ['ArrowLeft', 'ArrowRight', 'PageUp', 'PageDown', 'Home', 'End'];
const MOVES = ['f', 'F', '+', '=', '-'];

/** Is this key one for the app? `same`: both windows show the same sheet. */
export function isSharedKey(e: KeyboardEvent, same: boolean): boolean {
  if (e.ctrlKey || e.metaKey || e.altKey) return false;
  return PAGES.includes(e.key) || (same && MOVES.includes(e.key));
}
