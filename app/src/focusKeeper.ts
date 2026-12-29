/** Tab stays in the window on top: without this it walks through the page
 *  behind it. */
export function installFocusKeeper(): void {
  const CAN = 'a[href], button:not(:disabled), input:not(:disabled):not([type=hidden]), select:not(:disabled), textarea:not(:disabled), [tabindex="0"], [contenteditable="true"]';
  window.addEventListener('keydown', (e) => {
    if (e.key !== 'Tab' || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
    const open = [...document.querySelectorAll<HTMLElement>('.modal-backdrop')].filter((x) => x.getClientRects().length);
    // The last one drawn is on top, unless another sits higher.
    const z = (x: HTMLElement) => Number(getComputedStyle(x).zIndex) || 0;
    const top = open.reduce<HTMLElement | null>((a, b) => (a && z(a) > z(b) ? a : b), null);
    if (!top) return;
    const stops = [...top.querySelectorAll<HTMLElement>(CAN)].filter((x) => x.getClientRects().length);
    if (!stops.length) return;
    const at = document.activeElement;
    const [first, last] = [stops[0], stops[stops.length - 1]];
    if (at instanceof HTMLElement && top.contains(at) && at !== (e.shiftKey ? first : last)) return;
    e.preventDefault();
    (e.shiftKey ? last : first).focus();
  });
}
