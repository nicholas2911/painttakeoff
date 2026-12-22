import { useState, type ReactNode } from 'react';
import NumberBox from '../../components/NumberBox';
import { useEscape } from '../../useEscape';
import { rateAt, withRate, type RateGroup } from './rates';

/** A trade's rates window, drawn from its list of rates. Every number is a
 *  starting value to change. */
export default function RatesModal<B extends object>(props: {
  /** "Exterior rates" */
  title: string;
  className: string;
  /** Said while the book is untouched. */
  starterNote: ReactNode;
  groups: readonly RateGroup[];
  defaults: B;
  book: B;
  onChange(b: B): void;
  onClose(): void;
}) {
  const { book, defaults } = props;
  useEscape(props.onClose);
  const [confirmReset, setConfirmReset] = useState(false);
  const isStarter = JSON.stringify(book) === JSON.stringify(defaults);

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && props.onClose()}>
      <div className={`modal pricebook-modal walls-pricebook ${props.className}`} role="dialog" aria-label={props.title}>
        <div className="modal-title">
          {props.title} <span className="pb-sub">saved on this computer, for every job</span>
        </div>
        {isStarter && <div className="pb-starter">{props.starterNote}</div>}
        <div className="pb-grid">
          {props.groups.map(([title, rows]) => (
            <div className="pb-group" key={title}>
              <div className="pb-group-title">{title}</div>
              {rows.map(([path, label, kind]) => {
                const k = kind === 'pct' ? 100 : 1;
                return (
                  <label className="pb-field" key={path}>
                    <span>{label}</span>
                    <NumberBox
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
              props.onChange(structuredClone(defaults));
            }}
            onBlur={() => setConfirmReset(false)}
          >
            {confirmReset ? 'Replace all your rates? Click again' : 'Reset to starting values'}
          </button>
          <button className="tool go-button" onClick={props.onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
