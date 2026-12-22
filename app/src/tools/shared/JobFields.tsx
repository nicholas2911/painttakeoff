/** Fields for a trade's This job window: tables of what it installs. */
import type { ReactNode } from 'react';
import { parseNumber } from '../../components/NumberBox';

/** Up to two decimals. */
export const two = (v: number) => String(Math.round(v * 100) / 100);
/** Column names, each with what it means as a tooltip. */
export const Heading = ({ cols }: { cols: readonly (readonly [string, string?])[] }) => (
  <thead>
    <tr>
      {cols.map(([text, title], i) => (
        <th key={text || i} title={title} aria-label={text || 'Delete'}>
          {text}
        </th>
      ))}
    </tr>
  </thead>
);

export function Select<T extends string>(props: { label: string; value: T; options: readonly (readonly [T, string])[]; onChange(v: T): void }) {
  return (
    <select aria-label={props.label} value={props.value} onChange={(e) => props.onChange(e.target.value as T)}>
      {props.options.map(([v, text]) => (
        <option key={v} value={v}>
          {text}
        </option>
      ))}
    </select>
  );
}

export function Unit(props: { before?: string; after?: string; children: ReactNode }) {
  return (
    <div className="wt-inches">
      {props.before && <span>{props.before}</span>}
      {props.children}
      {props.after && <span>{props.after}</span>}
    </div>
  );
}

/** A number that may be left empty, which means something else. */
export function MaybeNumber(props: { label: string; value: number | null; empty: string; onChange(v: number | null): void }) {
  return (
    <input
      key={String(props.value)}
      type="text"
      inputMode="decimal"
      aria-label={props.label}
      placeholder={props.empty}
      defaultValue={props.value === null ? '' : two(props.value)}
      onBlur={(e) => {
        const x = parseNumber(e.target.value);
        if (e.target.value.trim() === '') props.onChange(null);
        else if (Number.isFinite(x) && x >= 0) props.onChange(x);
        else e.target.value = props.value === null ? '' : two(props.value);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
      }}
    />
  );
}
