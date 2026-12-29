/** Small parts shared by the order list, change orders and real cost. */
import type { ReactNode } from 'react';
import { fmtMoney } from '../money';
import { amount } from '../tools/shared/lines';
import NumberBox from './NumberBox';

export const uid = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const withCents = (v: number) => v.toLocaleString('en-CA', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const shortNumber = (v: number) => String(+v.toFixed(2));

/** "January 15, 2027", from a date box. */
export const longDay = (iso: string): string => {
  const [y, m, d] = iso.split('-').map(Number);
  return y && m && d ? new Date(y, m - 1, d).toLocaleDateString('en-CA', { year: 'numeric', month: 'long', day: 'numeric' }) : '';
};

/** A control on screen, plain words on paper. */
export function PrintAs(props: { text: string; children: ReactNode }) {
  return (
    <>
      <span className="no-print">{props.children}</span>
      <span className="print-only">{props.text}</span>
    </>
  );
}

/** A number that can be left empty, and emptied again. */
export function PaperNumber(props: { label: string; value: number | null; money?: boolean; placeholder?: string; /** Said after it on paper: "hr". */ unit?: string; onChange(v: number | null): void }) {
  const onPaper = props.value === null ? '–' : props.money ? fmtMoney(props.value) : `${amount(props.value)}${props.unit ? ` ${props.unit}` : ''}`;
  return (
    <PrintAs text={onPaper}>
    <span className="paper-number">
      {props.money && <span>$</span>}
      <NumberBox
        className="paper-box"
        canEmpty
        aria-label={props.label}
        placeholder={props.placeholder}
        value={props.value ?? NaN}
        format={props.money ? withCents : shortNumber}
        onChange={(v) => props.onChange(Number.isNaN(v) ? null : v)}
      />
    </span>
    </PrintAs>
  );
}

export function PaperText(props: { label: string; value: string; placeholder?: string; wide?: boolean; onChange(v: string): void }) {
  return (
    <input
      type="text"
      className={`paper-box paper-text${props.wide ? ' wide' : ''}`}
      aria-label={props.label}
      placeholder={props.placeholder}
      maxLength={500}
      value={props.value}
      onChange={(e) => props.onChange(e.target.value)}
    />
  );
}

export function PaperDate(props: { label: string; value: string; none?: string; onChange(v: string): void }) {
  return (
    <PrintAs text={longDay(props.value) || (props.none ?? '')}>
      <input type="date" className="inv-date" aria-label={props.label} value={props.value} onChange={(e) => props.onChange(e.target.value)} />
    </PrintAs>
  );
}

/** The names under a page's letterhead; empty ones are left out. */
export function Who(props: { rows: readonly (readonly [string, ReactNode])[] }) {
  return (
    <div className="inv-billto">
      {props.rows.map(([label, value]) =>
        value ? (
          <div key={label}>
            <div className="inv-billto-label">{label}</div>
            <div className="inv-billto-name">{value}</div>
          </div>
        ) : null,
      )}
    </div>
  );
}

/** Saved for one project; false (and said so) when there's no room. */
export function saveRow(key: string, value: unknown, showToast: (m: string) => void): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    showToast('Couldn’t save that: this computer’s storage for the app is full.');
    return false;
  }
}
