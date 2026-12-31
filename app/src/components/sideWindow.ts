/** The second sheet or the Measurements list in a window of its own, to put on
 *  another monitor. It is drawn from here (React puts it in that document), so
 *  the plan is loaded once and everything stays in step. */

/** Main lets windows with these names open, and no other (electron/main.cjs). */
export type OwnWindowName = 'second-sheet' | 'measurements-list';
const SIZE: Record<OwnWindowName, string> = { 'second-sheet': 'width=1100,height=800', 'measurements-list': 'width=440,height=820' };

/** Null when the browser won't open one. */
export function openOwnWindow(name: OwnWindowName): Window | null {
  const win = window.open('', name, `popup,${SIZE[name]}`);
  if (!win) return null;
  const doc = win.document;
  doc.head.replaceChildren();
  doc.body.replaceChildren();
  doc.documentElement.lang = 'en';
  // The app's own styles, as they are now.
  const style = doc.createElement('style');
  style.textContent = [...document.styleSheets].flatMap((s) => [...s.cssRules].map((r) => r.cssText)).join('\n');
  doc.head.append(style);
  // A file dropped here would open in place of what it shows.
  for (const t of ['dragover', 'drop']) win.addEventListener(t, (e) => e.preventDefault());
  win.focus();
  return win;
}

/** Keys that do the same here as in the main window. The rest stay there: a
 *  Delete meant for nothing must not take a wall off the plan. */
const PAGES = ['ArrowLeft', 'ArrowRight', 'PageUp', 'PageDown', 'Home', 'End'];
const MOVES = ['f', 'F', '+', '=', '-'];

/** Is this key, pressed on the Measurements list, one for the app? Undo, redo,
 *  Delete for the picked row, and going to another sheet. */
export function isListKey(e: KeyboardEvent): boolean {
  if (e.altKey) return false;
  if (e.ctrlKey || e.metaKey) return ['z', 'y'].includes(e.key.toLowerCase());
  return e.key === 'Delete' || PAGES.includes(e.key);
}

/** Is this key one for the app? `same`: both windows show the same sheet. */
export function isSharedKey(e: KeyboardEvent, same: boolean): boolean {
  if (e.ctrlKey || e.metaKey || e.altKey) return false;
  return PAGES.includes(e.key) || (same && MOVES.includes(e.key));
}
