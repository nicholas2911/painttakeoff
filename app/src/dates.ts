/** YYYY-MM-DD in the user's own time zone (toISOString is UTC, so after
 *  about 7 pm in Ontario it gave tomorrow's date). */
export function localDay(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
