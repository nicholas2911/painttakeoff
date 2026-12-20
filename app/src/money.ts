/** $1,234.56 (and −$12.00 for credits), Canadian style. Any trade's
 *  quote, proposal or invoice uses this. */
export const fmtMoney = (x: number): string =>
  `${x < 0 ? '−' : ''}$${Math.abs(x).toLocaleString('en-CA', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
