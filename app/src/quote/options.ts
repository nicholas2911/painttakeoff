/**
 * Good / Better / Best: the same measured job priced three ways (paint
 * grade × coats), shown side by side on the quote and offered to the client
 * on the proposal. The quote's own total is whichever option is in use.
 */
import type { PriceBook } from './priceBook';
import { computeQuote, priceAddOns, type ManualAddOn, type PageTotals } from './quote';

export interface FinishOption {
  id: string;
  name: string;
  paintGrade: PriceBook['paintGrade'];
  coats: number;
  /** What the client gets, in a few words (shown on the proposal). */
  note: string;
}

export interface QuoteExtras {
  /** Show the options on the quote and the proposal. */
  optionsOn: boolean;
  options: FinishOption[];
}

export const DEFAULT_OPTIONS: FinishOption[] = [
  { id: 'good', name: 'Good', paintGrade: 'contractor', coats: 1, note: 'Contractor-grade paint, one coat — a refresh in the same colour' },
  { id: 'better', name: 'Better', paintGrade: 'mid', coats: 2, note: 'Mid-grade paint, two coats — even colour, holds up well' },
  { id: 'best', name: 'Best', paintGrade: 'premium', coats: 2, note: 'Premium paint, two coats — best hide and washability' },
];

const PREFIX = 'pt:v1:quoteextras:';
const GRADES: PriceBook['paintGrade'][] = ['contractor', 'mid', 'premium'];

export function loadQuoteExtras(projectId: string): QuoteExtras {
  try {
    const raw = localStorage.getItem(PREFIX + projectId);
    if (raw) {
      const p = JSON.parse(raw) as Partial<QuoteExtras>;
      const options = Array.isArray(p.options)
        ? p.options
            .filter((o) => o && typeof o.name === 'string' && GRADES.includes(o.paintGrade as PriceBook['paintGrade']))
            .map((o) => ({ ...o, coats: Math.min(4, Math.max(1, Math.round(Number(o.coats) || 2))), note: o.note ?? '' }))
        : [];
      return { optionsOn: !!p.optionsOn, options: options.length ? options : DEFAULT_OPTIONS.map((o) => ({ ...o })) };
    }
  } catch {
    /* defaults */
  }
  return { optionsOn: false, options: DEFAULT_OPTIONS.map((o) => ({ ...o })) };
}

export function saveQuoteExtras(projectId: string, x: QuoteExtras): void {
  try {
    localStorage.setItem(PREFIX + projectId, JSON.stringify(x));
  } catch {
    /* status bar says when storage is full */
  }
}

/** The option's Price Book: this quote's with its grade and coats. */
export function optionPriceBook(pb: PriceBook, o: FinishOption): PriceBook {
  return { ...pb, paintGrade: o.paintGrade, coats: o.coats };
}

/** Each option's price for the same measured job (add-ons included). */
export function priceOptions(
  totals: PageTotals,
  pb: PriceBook,
  addOns: ManualAddOn[],
  options: FinishOption[],
): { option: FinishOption; price: number; current: boolean }[] {
  return options.map((o) => {
    const opb = optionPriceBook(pb, o);
    return {
      option: o,
      price: computeQuote(totals, opb).totalPrice + priceAddOns(addOns, opb).price,
      current: pb.paintGrade === o.paintGrade && Math.round(pb.coats) === o.coats,
    };
  });
}
