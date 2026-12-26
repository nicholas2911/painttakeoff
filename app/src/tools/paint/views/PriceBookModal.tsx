import { useState } from 'react';
import NumberBox from '../../../components/NumberBox';
import { useEscape } from '../../../useEscape';
import { ONTARIO_DEFAULTS, marginFromMarkup, markupFromMargin, type PriceBook } from '../priceBook';
import { PROV_TAX, PROVINCES, type BusinessProfile, type Province } from '../../../invoice/business';

function Text(props: { label: string; value: string; placeholder?: string; onChange(v: string): void }) {
  return (
    <label className="pb-field pb-text">
      <span>{props.label}</span>
      <input type="text" value={props.value} placeholder={props.placeholder} onChange={(e) => props.onChange(e.target.value)} />
    </label>
  );
}

function Num(props: {
  label: string;
  value: number;
  step?: number;
  onChange(v: number): void;
  /** Must be > 0 (a rate the quote divides by). */
  positive?: boolean;
  max?: number;
  format?: (v: number) => string;
}) {
  return (
    <label className="pb-field">
      <span>{props.label}</span>
      <NumberBox
        value={props.value}
        format={props.format}
        // Rates we divide by (coverage, production) must be > 0; percents
        // stop at 100.
        accept={(x) => (props.positive ? x > 0 : true) && (props.max === undefined || x <= props.max)}
        onChange={props.onChange}
      />
    </label>
  );
}

function Pct(props: { label: string; value: number; max?: number; onChange(v: number): void }) {
  return (
    <Num
      label={props.label}
      value={props.value * 100}
      // Up to 2 decimals so 12.5% shows as 12.5, not 13.
      format={(v) => String(Math.round(v * 100) / 100)}
      max={props.max ?? 100}
      onChange={(v) => props.onChange(v / 100)}
    />
  );
}

function Select<T extends string>(props: {
  label: string;
  value: T;
  options: [T, string][];
  onChange(v: T): void;
}) {
  return (
    <label className="pb-field">
      <span>{props.label}</span>
      <select value={props.value} onChange={(e) => props.onChange(e.target.value as T)}>
        {props.options.map(([v, text]) => (
          <option key={v} value={v}>
            {text}
          </option>
        ))}
      </select>
    </label>
  );
}

/** Editable quoting rates. Every number here is yours to change. */
export default function PriceBookModal(props: {
  book: PriceBook;
  onChange(book: PriceBook): void;
  business: BusinessProfile;
  onBusinessChange(b: BusinessProfile): void;
  onClose(): void;
}) {
  const biz = props.business;
  const setBiz = (patch: Partial<BusinessProfile>) => props.onBusinessChange({ ...biz, ...patch });
  const b = props.book;
  const set = (patch: Partial<PriceBook>) => props.onChange({ ...b, ...patch });
  const setProd = (patch: Partial<PriceBook['production']>) =>
    set({ production: { ...b.production, ...patch } });
  const setCov = (patch: Partial<PriceBook['coverage']>) =>
    set({ coverage: { ...b.coverage, ...patch } });
  const setPaint = (patch: Partial<PriceBook['paintPrice']>) =>
    set({ paintPrice: { ...b.paintPrice, ...patch } });

  useEscape(props.onClose);
  const [confirmReset, setConfirmReset] = useState(false);

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && props.onClose()}>
      <div className="modal pricebook-modal">
        <div className="modal-title">Price Book <span className="pb-sub">your rates, saved on this computer</span></div>
        {(Object.keys(ONTARIO_DEFAULTS) as (keyof PriceBook)[]).every((k) => JSON.stringify(b[k]) === JSON.stringify(ONTARIO_DEFAULTS[k])) && (
          <div className="pb-starter">
            These are <strong>starter rates</strong> (typical Ontario repaint figures). Change them to your own costs
            before you send a quote.
          </div>
        )}

        <div className="pb-group pb-group-wide pb-business">
          <div className="pb-group-title">Your business</div>
          <p className="pb-sub">Goes on your invoices and proposals. Your province sets the starting tax lines; a job somewhere else can have its own.</p>
          <div className="pb-business-grid">
            <Text label="Business name" value={biz.name} placeholder="Smith Painting Ltd." onChange={(v) => setBiz({ name: v })} />
            <Text label="GST/HST number" value={biz.taxNumber} placeholder="123456789 RT0001" onChange={(v) => setBiz({ taxNumber: v })} />
            <Text label="Address" value={biz.address} placeholder="12 Main St, Toronto ON M1M 1M1" onChange={(v) => setBiz({ address: v })} />
            <label className="pb-field pb-text">
              <span>Province</span>
              <select value={biz.province} onChange={(e) => setBiz({ province: e.target.value as Province })}>
                {PROVINCES.map(([p, name]) => (
                  <option key={p} value={p}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
            <Text label="Phone" value={biz.phone} placeholder="416-555-0100" onChange={(v) => setBiz({ phone: v })} />
            {PROV_TAX[biz.province] && (
              <Text label={`${PROV_TAX[biz.province]} number`} value={biz.provTaxNumber} onChange={(v) => setBiz({ provTaxNumber: v })} />
            )}
            <Text label="Email" value={biz.email} placeholder="you@yourbusiness.ca" onChange={(v) => setBiz({ email: v })} />
          </div>
        </div>

        <div className="pb-group pb-group-wide">
          <div className="pb-group-title">Wall pricing</div>
          <div className="pb-mode-tabs" role="tablist" aria-label="Wall pricing mode">
            {(
              [
                ['detailed', 'Detailed (labour + materials buildup)'],
                ['simple', 'Simple — one $/SF rate'],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                role="tab"
                aria-selected={b.wallPricingMode === value}
                className={b.wallPricingMode === value ? 'active' : ''}
                onClick={() => set({ wallPricingMode: value })}
              >
                {label}
              </button>
            ))}
          </div>
          {b.wallPricingMode === 'simple' ? (
            <>
              <Num
                label="All-in rate ($/SF of net wall area)"
                value={b.simpleWallRate}
                step={0.1}
                onChange={(v) => set({ simpleWallRate: v })}
              />
              <p className="pb-sub">
                One flat rate covers labour, materials, and profit for walls. Ceilings, trim, and
                heavy prep below still price from their own rates.
              </p>
            </>
          ) : (
            <p className="pb-sub">
              Walls price from the Labour and Paint groups below. Switch to Simple for a quick
              all-in $/SF quote instead.
            </p>
          )}
        </div>

        <div className="pb-grid">
          <div className="pb-group">
            <div className="pb-group-title">Labour</div>
            <Num label="Loaded labour rate ($/hr)" value={b.labourRate} onChange={(v) => set({ labourRate: v })} />
            <Select
              label="How you paint walls"
              value={b.wallMethod}
              options={[
                ['cutRoll', 'Cut & roll'],
                ['rollOnly', 'Roll only'],
                ['spray', 'Spray'],
                ['textured', 'Textured'],
              ]}
              onChange={(v) => set({ wallMethod: v })}
            />
            <Num positive label="Cut & roll (SF/hr)" value={b.production.cutRoll} onChange={(v) => setProd({ cutRoll: v })} />
            <Num positive label="Roll only (SF/hr)" value={b.production.rollOnly} onChange={(v) => setProd({ rollOnly: v })} />
            <Num positive label="Spray (SF/hr)" value={b.production.spray} onChange={(v) => setProd({ spray: v })} />
            <Num positive label="Textured (SF/hr)" value={b.production.textured} onChange={(v) => setProd({ textured: v })} />
            <Pct label="Second coat time (%)" value={b.secondCoatFactor} onChange={(v) => set({ secondCoatFactor: v })} />
            <Pct label="Prep share of hours (%)" value={b.prepShare} onChange={(v) => set({ prepShare: v })} />
          </div>

          <div className="pb-group">
            <div className="pb-group-title">Paint</div>
            <Num label="Coats" value={b.coats} step={1} onChange={(v) => set({ coats: Math.max(1, Math.round(v)) })} />
            <Select
              label="Coverage"
              value={b.coverageChoice}
              options={[
                ['smooth', 'Smooth drywall'],
                ['textured', 'Textured'],
                ['primer', 'Primer / new drywall'],
              ]}
              onChange={(v) => set({ coverageChoice: v })}
            />
            <Num positive label="Smooth (SF/gal)" value={b.coverage.smooth} onChange={(v) => setCov({ smooth: v })} />
            <Num positive label="Textured (SF/gal)" value={b.coverage.textured} onChange={(v) => setCov({ textured: v })} />
            <Num positive label="Primer (SF/gal)" value={b.coverage.primer} onChange={(v) => setCov({ primer: v })} />
            <Select
              label="Paint grade"
              value={b.paintGrade}
              options={[
                ['contractor', 'Contractor'],
                ['mid', 'Mid'],
                ['premium', 'Premium'],
              ]}
              onChange={(v) => set({ paintGrade: v })}
            />
            <Num label="Contractor ($/gal)" value={b.paintPrice.contractor} onChange={(v) => setPaint({ contractor: v })} />
            <Num label="Mid ($/gal)" value={b.paintPrice.mid} onChange={(v) => setPaint({ mid: v })} />
            <Num label="Premium ($/gal)" value={b.paintPrice.premium} onChange={(v) => setPaint({ premium: v })} />
            <Pct label="Waste, rolled (%)" value={b.wasteRolled} onChange={(v) => set({ wasteRolled: v })} />
            <Pct label="Waste, sprayed (%)" value={b.wasteSprayed} onChange={(v) => set({ wasteSprayed: v })} />
          </div>

          <div className="pb-group">
            <div className="pb-group-title">Outside (all-in cost, before markup)</div>
            <Num label="Siding ($/SF)" value={b.sidingRate} onChange={(v) => set({ sidingRate: v })} />
            <Num label="Fascia ($/LF)" value={b.fasciaRate} onChange={(v) => set({ fasciaRate: v })} />
            <Num label="Soffit ($/LF)" value={b.soffitRate} onChange={(v) => set({ soffitRate: v })} />
            <Num label="Deck / porch floor ($/SF)" value={b.deckRate} onChange={(v) => set({ deckRate: v })} />
          </div>

          <div className="pb-group">
            <div className="pb-group-title">Extras & profit</div>
            <Num label="Trim rate ($/LF)" value={b.trimRate} onChange={(v) => set({ trimRate: v })} />
            <Num label="Door, both sides ($ each)" value={b.doorRate} onChange={(v) => set({ doorRate: v })} />
            <Num label="Door frame ($ each)" value={b.frameRate} onChange={(v) => set({ frameRate: v })} />
            <Num label="Window casing ($ each)" value={b.windowRate} onChange={(v) => set({ windowRate: v })} />
            <label className="pb-check">
              <input
                type="checkbox"
                checked={b.doorsFrames}
                onChange={(e) => set({ doorsFrames: e.target.checked })}
              />
              <span>Price the doors &amp; windows I mark on the plan</span>
            </label>
            <Pct label="Markup on cost (%)" value={b.margin} max={1000} onChange={(v) => set({ margin: v })} />
            <Pct
              label="= profit margin (%)"
              value={marginFromMarkup(b.margin)}
              // a 100% margin would need infinite markup
              max={95}
              onChange={(v) => set({ margin: markupFromMargin(v) })}
            />
            <label className="pb-check">
              <input
                type="checkbox"
                checked={b.heavyPrep}
                onChange={(e) => set({ heavyPrep: e.target.checked })}
              />
              <span>Heavy prep adder ($/SF)</span>
            </label>
            <Num label="Heavy prep ($/SF)" value={b.heavyPrepAdder} onChange={(v) => set({ heavyPrepAdder: v })} />
            <label className="pb-check">
              <input
                type="checkbox"
                checked={b.highCeiling}
                onChange={(e) => set({ highCeiling: e.target.checked })}
              />
              <span>High ceiling / lift adder</span>
            </label>
            <Pct label="High ceiling labour add (%)" value={b.highCeilingAdder} max={500} onChange={(v) => set({ highCeilingAdder: v })} />
            <Pct
              label="Sundries (% of paint cost) — tape, plastic, caulk, sleeves"
              value={b.sundriesPct}
              onChange={(v) => set({ sundriesPct: v })}
            />
            <Pct
              label="Overhead (% of job cost) — truck, insurance, office"
              value={b.overheadPct}
              onChange={(v) => set({ overheadPct: v })}
            />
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
              props.onChange(structuredClone(ONTARIO_DEFAULTS));
            }}
            onBlur={() => setConfirmReset(false)}
          >
            {confirmReset ? 'Replace all your rates? Click again' : 'Reset to Ontario defaults'}
          </button>
          <button className="tool go-button" onClick={props.onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
