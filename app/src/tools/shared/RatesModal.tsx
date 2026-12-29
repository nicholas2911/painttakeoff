import { useState, type ReactNode } from 'react';
import { useEscape } from '../../useEscape';
import { BookNotes, PriceBox, PriceNote } from './prices';
import { rateAt, withRate, type RateGroup } from './rates';

/** A trade's rates window, drawn from its list of rates. Prices start empty,
 *  with an example behind them; plain facts (a roll's size) are filled in. */
export default function RatesModal<B extends object>(props: {
  /** "Exterior rates" */
  title: string;
  className: string;
  /** Where its other prices are. */
  note?: ReactNode;
  groups: readonly RateGroup[];
  book: B;
  onChange(b: B): void;
  /** Every price back to empty. */
  onClear(): void;
  onClose(): void;
}) {
  const { book } = props;
  useEscape(props.onClose);
  const [confirmReset, setConfirmReset] = useState(false);

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && props.onClose()}>
      <div className={`modal pricebook-modal walls-pricebook ${props.className}`} role="dialog" aria-label={props.title}>
        <div className="modal-title">
          {props.title} <span className="pb-sub">saved on this computer, for every job</span>
        </div>
        <PriceNote paths={props.groups.flatMap(([, rows]) => rows.map(([path]) => path))}>{props.note}</PriceNote>
        <BookNotes />
        <div className="pb-grid">
          {props.groups.map(([title, rows]) => (
            <div className="pb-group" key={title}>
              <div className="pb-group-title">{title}</div>
              {rows.map(([path, label, kind]) => {
                const k = kind === 'pct' ? 100 : 1;
                return (
                  <label className="pb-field" key={path}>
                    <span>{label}</span>
                    <PriceBox
                      path={path}
                      use
                      value={rateAt(book, path) * k}
                      format={(v) => String(Math.round(v * 100) / 100)}
                      accept={(x) => (kind === 'by' ? x > 0 : kind === 'pct' ? x <= 300 : x >= 0)}
                      onChange={(v) => props.onChange(withRate(book, path, v / k))}
                    />
                  </label>
                );
              })}
            </div>
          ))}
        </div>
        <div className="modal-actions">
          <button
            className={`tool ${confirmReset ? 'danger-button' : ''}`}
            onClick={() => {
              // Two clicks: this wipes every rate you've set.
              if (!confirmReset) {
                setConfirmReset(true);
                return;
              }
              setConfirmReset(false);
              props.onClear();
            }}
            onBlur={() => setConfirmReset(false)}
          >
            {confirmReset ? 'Clear all your prices? Click again' : 'Clear all my prices'}
          </button>
          <button className="tool go-button" onClick={props.onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
