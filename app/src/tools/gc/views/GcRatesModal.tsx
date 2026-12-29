import { useState } from 'react';
import { BookNotes, PriceBox, PriceNote } from '../../shared/prices';
import { useEscape } from '../../../useEscape';
import { bookAsks } from '../../shared/mine';
import { GROUPS } from '../asks';
import { MAX_MARGIN, RATE_NAMES, type GcPriceBook, type ProfitAs, type RateKey } from '../priceBook';

const ASKS = bookAsks(GROUPS).map((a) => a.path);

function Num(props: { label: string; path: string; value: number; max?: number; title?: string; onChange(v: number): void }) {
  return (
    <label className="pb-field" title={props.title}>
      <span>{props.label}</span>
      <PriceBox
        path={props.path}
        use
        value={props.value}
        format={(v) => String(Math.round(v * 100) / 100)}
        accept={(x) => x <= (props.max ?? Infinity)}
        onChange={props.onChange}
      />
    </label>
  );
}

const SITE: RateKey[] = ['supervision', 'toilet', 'bin', 'permit', 'protection', 'clean'];
const OWN: RateKey[] = ['demowall', 'strip', 'cabinets', 'door', 'window'];

/** The General Contractor's usual rates. Each bid can change its own. */
export default function GcRatesModal(props: { book: GcPriceBook; onChange(b: GcPriceBook): void; onClear(): void; onClose(): void }) {
  const b = props.book;
  const set = (patch: Partial<GcPriceBook>) => props.onChange({ ...b, ...patch });
  useEscape(props.onClose);
  const [confirmReset, setConfirmReset] = useState(false);
  const rates = (keys: RateKey[]) =>
    keys.map((k) => (
      <Num key={k} label={RATE_NAMES[k]} path={`rates.${k}`} value={b.rates[k]} onChange={(v) => set({ rates: { ...b.rates, [k]: v } })} />
    ));

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && props.onClose()}>
      <div className="modal pricebook-modal walls-pricebook gc-pricebook" role="dialog" aria-label="General Contractor rates">
        <div className="modal-title">
          General Contractor rates <span className="pb-sub">saved on this computer, for every job</span>
        </div>
        <PriceNote paths={ASKS}>A bid can also change any of them for that job only.</PriceNote>
        <BookNotes suppliers={false} />
        <div className="pb-grid">
          <div className="pb-group">
            <div className="pb-group-title">Markup</div>
            <Num label="Contingency (%)" title="On cost, for surprises" max={300} path="contingency" value={b.contingency * 100} onChange={(v) => set({ contingency: v / 100 })} />
            <Num label="Overhead (%)" title="On cost and contingency" max={300} path="overhead" value={b.overhead * 100} onChange={(v) => set({ overhead: v / 100 })} />
            <Num
              label="Profit (%)"
              max={b.profitAs === 'margin' ? MAX_MARGIN * 100 : 300}
              path="profit" value={b.profit * 100}
              onChange={(v) => set({ profit: v / 100 })}
            />
            <label className="pb-field" title="Markup is a share of the cost; margin is a share of the price">
              <span>Profit worked as</span>
              <select
                value={b.profitAs}
                onChange={(e) => {
                  const profitAs = e.target.value as ProfitAs;
                  set({ profitAs, ...(profitAs === 'margin' ? { profit: Math.min(b.profit, MAX_MARGIN) } : {}) });
                }}
              >
                <option value="markup">Markup on cost</option>
                <option value="margin">Margin of price</option>
              </select>
            </label>
          </div>
          <div className="pb-group">
            <div className="pb-group-title">Site costs ($)</div>
            {rates(SITE)}
          </div>
          <div className="pb-group">
            <div className="pb-group-title">Own work, labour ($)</div>
            {rates(OWN)}
          </div>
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
