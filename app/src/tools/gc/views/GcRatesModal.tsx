import { useState } from 'react';
import NumberBox from '../../../components/NumberBox';
import { useEscape } from '../../../useEscape';
import { GC_DEFAULTS, MAX_MARGIN, RATE_NAMES, type GcPriceBook, type ProfitAs, type RateKey } from '../priceBook';

function Num(props: { label: string; value: number; max?: number; title?: string; onChange(v: number): void }) {
  return (
    <label className="pb-field" title={props.title}>
      <span>{props.label}</span>
      <NumberBox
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
export default function GcRatesModal(props: { book: GcPriceBook; onChange(b: GcPriceBook): void; onClose(): void }) {
  const b = props.book;
  const set = (patch: Partial<GcPriceBook>) => props.onChange({ ...b, ...patch });
  useEscape(props.onClose);
  const [confirmReset, setConfirmReset] = useState(false);
  const isStarter = JSON.stringify(b) === JSON.stringify(GC_DEFAULTS);
  const rates = (keys: RateKey[]) =>
    keys.map((k) => (
      <Num key={k} label={RATE_NAMES[k]} value={b.rates[k]} onChange={(v) => set({ rates: { ...b.rates, [k]: v } })} />
    ));

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && props.onClose()}>
      <div className="modal pricebook-modal walls-pricebook gc-pricebook" role="dialog" aria-label="General Contractor rates">
        <div className="modal-title">
          General Contractor rates <span className="pb-sub">saved on this computer, for every job</span>
        </div>
        {isStarter && (
          <div className="pb-starter">
            These are <strong>starting values</strong>, not facts: rough round numbers. Change them to your own costs and
            markup before you send a bid. A bid can also change any of them for that job only.
          </div>
        )}
        <div className="pb-grid">
          <div className="pb-group">
            <div className="pb-group-title">Markup</div>
            <Num label="Contingency (%)" title="On cost, for surprises" max={300} value={b.contingency * 100} onChange={(v) => set({ contingency: v / 100 })} />
            <Num label="Overhead (%)" title="On cost and contingency" max={300} value={b.overhead * 100} onChange={(v) => set({ overhead: v / 100 })} />
            <Num
              label="Profit (%)"
              max={b.profitAs === 'margin' ? MAX_MARGIN * 100 : 300}
              value={b.profit * 100}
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
              props.onChange(structuredClone(GC_DEFAULTS));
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
