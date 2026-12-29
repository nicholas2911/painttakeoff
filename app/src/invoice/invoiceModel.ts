/**
 * Invoice data: built from a project's quote, fully editable, persisted
 * minimally (a counter + the last draft per project).
 */

import type { Province } from './business';

export interface InvoiceLine {
  description: string;
  qty: string; // display string, e.g. "241 SF" / "20 LF"
  amount: number; // CAD
  /** Added by hand: stays when the invoice is updated from the quote. */
  own?: true;
  /** An approved change order's line (its id): follows the change order. */
  change?: string;
}

export interface TaxRow {
  label: string; // free text, e.g. "HST" / "GST" / "PST"
  rate: number; // fraction, e.g. 0.13
  on: boolean;
}

export interface InvoiceDraft {
  invoiceNumber: string;
  date: string; // ISO
  dueDate: string; // ISO
  fromCompany: string;
  /** Your address / phone / email under the company name (free text). */
  fromDetails?: string;
  /** Your GST/HST registration number — printed when set. */
  taxNumber?: string;
  /** The province's own number, as printed ("QST no. …"). */
  provTaxNumber?: string;
  /** Where the job is, and whether the owner pays no tax: what the tax rows
   *  were made for. Absent before 0.12.1. */
  province?: Province;
  taxExempt?: boolean;
  /** What the quote came to when these lines were made, in cents: only a
   *  change there makes the invoice out of date, not a line of your own.
   *  Absent before 0.12.1. */
  quoteCents?: number;
  /** The same for its approved change orders. */
  changesFrom?: string;
  /** The client: who the invoice is billed to. */
  billTo?: string;
  projectName: string;
  lines: InvoiceLine[];
  /** Configurable tax rows — start from your province (Price Book → Your
   *  business), every row editable. */
  taxRows: TaxRow[];
  notes: string;
  /** Explicit user overrides (flagged in the UI). */
  subtotalOverride: number | null;
  totalOverride: number | null;
  /** A deposit or earlier payment, tax included: comes off after the total. */
  paid?: number;
}

const COUNTER_KEY = 'pt:v1:invoice-counter';
const DRAFT_PREFIX = 'pt:v1:invoices:';

/** Commit a previewed number (from peekInvoiceNumber) so the NEXT preview
 *  moves past it. Idempotent — re-saving the same invoice (same number)
 *  is a no-op instead of burning another number on every re-save; only
 *  advances the counter the first time a given number is actually used. */
export function commitInvoiceNumber(invoiceNumber: string): void {
  // Only our own INV-#### numbers move the counter — a hand-typed
  // "2026-001" must not parse as 2026 and jump the next one to INV-2027.
  const m = /^INV-(\d+)$/.exec(invoiceNumber.trim());
  if (!m) return;
  const n = parseInt(m[1], 10);
  if (!Number.isFinite(n)) return;
  try {
    const current = parseInt(localStorage.getItem(COUNTER_KEY) ?? '0', 10) || 0;
    if (n > current) localStorage.setItem(COUNTER_KEY, String(n));
  } catch {
    /* non-fatal */
  }
}

export function peekInvoiceNumber(): string {
  try {
    const n = parseInt(localStorage.getItem(COUNTER_KEY) ?? '0', 10) || 0;
    return `INV-${String(n + 1).padStart(4, '0')}`;
  } catch {
    return 'INV-0001';
  }
}

/** Each tool keeps its own invoice per project (a drywall invoice never
 *  replaces the paint one). Paint's keeps the key it always had. */
function draftKey(projectId: string, tool?: string): string {
  return DRAFT_PREFIX + projectId + (tool && tool !== 'paint' ? `:${tool}` : '');
}

export function loadInvoiceDraft(projectId: string, tool?: string): InvoiceDraft | null {
  try {
    const raw = localStorage.getItem(draftKey(projectId, tool));
    if (!raw) return null;
    const d = JSON.parse(raw) as InvoiceDraft & { hstOn?: boolean; hstRate?: number };
    // Tolerate drafts saved before tax rows existed (single HST checkbox).
    if (!Array.isArray(d.taxRows)) {
      d.taxRows = d.hstOn === false ? [] : [{ label: 'HST', rate: d.hstRate ?? 0.13, on: true }];
    }
    return d;
  } catch {
    return null;
  }
}

export function saveInvoiceDraft(projectId: string, draft: InvoiceDraft, tool?: string): void {
  try {
    localStorage.setItem(draftKey(projectId, tool), JSON.stringify(draft));
  } catch {
    /* non-fatal */
  }
}

/** To the cent, half up, away from zero for credits. */
const cents = (x: number) => (Math.sign(x) * Math.round(Math.abs(x) * 100 + 1e-7)) / 100;

/** A tax on an amount, to the cent. Worked in whole cents and millionths:
 *  0.70 × 5% is 0.035, but the computer's 0.034999… would round down. */
export function taxOn(amount: number, rate: number): number {
  const c = Math.round(Math.abs(amount) * 100 + 1e-7) * Math.round(rate * 1e6);
  return (Math.sign(amount) * Math.round(c / 1e6)) / 100;
}

/** A rate as printed: "13%", "9.975%". */
export const ratePct = (rate: number): string => `${+(rate * 100).toFixed(3)}%`;

/** What some lines come to, in whole cents. */
export const linesCents = (ls: readonly InvoiceLine[]): number => Math.round(ls.reduce((s, l) => s + l.amount, 0) * 100);

export function invoiceMath(d: InvoiceDraft): {
  subtotal: number;
  taxAmounts: { label: string; rate: number; amount: number }[];
  tax: number;
  total: number;
  /** What's left to pay, after anything already paid. */
  balance: number;
} {
  const subtotal = cents(d.subtotalOverride ?? d.lines.reduce((s, l) => s + l.amount, 0));
  // Each tax is rounded to the cent as printed, so the printed lines
  // always add up to the printed total.
  const taxAmounts = d.taxRows.map((r) => ({
    label: r.label,
    rate: r.rate,
    amount: r.on ? taxOn(subtotal, r.rate) : 0,
  }));
  const tax = cents(taxAmounts.reduce((s, t) => s + t.amount, 0));
  const total = d.totalOverride ?? cents(subtotal + tax);
  return { subtotal, taxAmounts, tax, total, balance: cents(total - (d.paid ?? 0)) };
}
