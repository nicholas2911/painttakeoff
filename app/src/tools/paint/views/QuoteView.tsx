import MorePapers from '../../../components/MorePapers';
import RoomsToCheck from '../../../components/RoomsToCheck';
import { usePaper } from '../../../invoice/paper';
import { showPercent } from '../../../measure/units';
import { parseNumber } from '../../../components/NumberBox';
import { useEscape } from '../../../useEscape';
import { useEffect, useState } from 'react';
import { packText, paintOrderText, type PaintOrderLine } from '../materials';
import type { AddOnPriced, AddOnSource, ManualAddOn, Quote, QuoteGroup, QuoteGrouping } from '../quote';
import { ADD_ON_SOURCES, explainAddOns, explainQuote, exteriorLines, fmtMoney } from '../quote';
import type { PriceBook } from '../priceBook';
import type { FinishOption, QuoteExtras } from '../options';

function Row(props: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={`quote-row ${props.strong ? 'strong' : ''}`}>
      <span>{props.label}</span>
      <strong>{props.value}</strong>
    </div>
  );
}

/** A percent box (shows 10 for 0.10); commits on blur or Enter. */
function PctInput(props: { value: number; onChange(v: number): void }) {
  const [text, setText] = useState(String(Math.round((props.value ?? 0) * 1000) / 10));
  useEffect(() => setText(String(Math.round((props.value ?? 0) * 1000) / 10)), [props.value]);
  const commit = () => {
    const v = parseNumber(text);
    // Junk or an empty box keeps what was there.
    const next = Number.isFinite(v) ? Math.min(100, Math.max(0, v)) / 100 : (props.value ?? 0);
    if (Math.abs(next - (props.value ?? 0)) > 1e-9) props.onChange(next);
    else setText(String(Math.round((props.value ?? 0) * 1000) / 10));
  };
  return (
    <span className="pct-input">
      <input
        inputMode="decimal"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
      />
      %
    </span>
  );
}

/** The quote: what all that measuring adds up to. */
export default function QuoteView(props: {
  quote: Quote;
  grouping: QuoteGrouping;
  groups: QuoteGroup[];
  onGroupingChange(g: QuoteGrouping): void;
  onExport(): void;
  onCreateInvoice(): void;
  onCreateProposal(): void;
  /** The crew's work order: quantities and colours, no prices. */
  onCreateWorkOrder?(): void;
  onClose(): void;
  /** Effective price book for this quote (Price Book defaults + any
   *  per-quote overrides already merged in). */
  priceBook: PriceBook;
  /** Which fields are overridden for this quote only — non-empty enables
   *  the "reset" action. */
  overrides: Partial<PriceBook>;
  onOverrideChange(patch: Partial<PriceBook>): void;
  onResetOverrides(): void;
  addOns: AddOnPriced[];
  onAddAddOn(a: Omit<ManualAddOn, 'id'>): void;
  onUpdateAddOn(id: string, patch: Partial<ManualAddOn>): void;
  onRemoveAddOn(id: string): void;
  /** Gallons per product × colour × sheen (from paint codes). */
  paintOrder: PaintOrderLine[];
  projectName: string;
  /** Good / Better / Best. */
  extras?: QuoteExtras;
  optionRows?: { option: FinishOption; price: number; current: boolean }[];
  onExtrasChange?(x: QuoteExtras): void;
  onUseOption?(o: FinishOption): void;
}) {
  const q = props.quote;
  const pb = props.priceBook;
  const simple = pb.wallPricingMode === 'simple';
  const [showWhy, setShowWhy] = useState(false);
  const [showOrder, setShowOrder] = useState(false);
  const [orderCopied, setOrderCopied] = useState(false);
  const [newAddOn, setNewAddOn] = useState<{ source: AddOnSource; label: string; qty: string }>({
    source: 'trim',
    label: '',
    qty: '',
  });
  useEscape(props.onClose);
  const { openAreas } = usePaper();

  const addOnsCost = props.addOns.reduce((s, a) => s + a.cost, 0);
  const addOnsPrice = props.addOns.reduce((s, a) => s + a.price, 0);
  const grandTotalPrice = q.totalPrice + addOnsPrice;

  const submitAddOn = () => {
    const qty = parseNumber(newAddOn.qty);
    if (!Number.isFinite(qty) || qty === 0) return;
    const sourceLabel = ADD_ON_SOURCES.find(([s]) => s === newAddOn.source)?.[1] ?? newAddOn.source;
    props.onAddAddOn({ source: newAddOn.source, qty, label: newAddOn.label.trim() || sourceLabel });
    setNewAddOn({ source: newAddOn.source, label: '', qty: '' });
  };

  const unitOf = (a: AddOnPriced) => ADD_ON_SOURCES.find(([s]) => s === a.source)?.[2] ?? '';
  const addOnQty = (a: AddOnPriced) => (a.source === 'flat' ? 'flat' : `${a.qty.toLocaleString('en-CA')} ${unitOf(a)}`);

  /** One ledger line: a measured category (skipped when nothing measured). */
  const cat = (name: string, unit: string, c: Quote['walls']) =>
    c.qty > 0 ? (
      <tr className="quote-cat">
        <td>{name}</td>
        <td className="num">{`${c.qty.toLocaleString('en-CA', { maximumFractionDigits: 0 })} ${unit}`}</td>
        <td className="num">{c.hours > 0 ? `${c.hours.toFixed(1)} hr` : '—'}</td>
        <td className="num">{c.gallons > 0 ? `${c.gallons.toFixed(1)} gal` : '—'}</td>
        <td className="num dim">{fmtMoney(c.cost)}</td>
        <td className="num price">{fmtMoney(c.price)}</td>
        <td />
      </tr>
    ) : null;

  const nothingMeasured =
    q.walls.qty === 0 && q.ceilings.qty === 0 && q.trim.qty === 0 && q.items.cost === 0 && q.exterior.cost === 0;

  /** One group block in per-room / per-page mode. */
  const groupBlock = (g: QuoteGroup) => (
    <div className="quote-group" key={g.id}>
      <div className="quote-group-title">
        {g.title}
        {g.detail && <span className="quote-group-detail">{g.detail}</span>}
      </div>
      {g.walls.qty !== 0 && (
        <Row
          label="Walls (net)"
          value={`${Math.round(g.walls.qty).toLocaleString('en-CA')} SF · ${g.walls.gallons.toFixed(1)} gal · ${g.walls.hours.toFixed(1)} hr`}
        />
      )}
      {g.ceilings.qty !== 0 && (
        <Row
          label="Ceilings"
          value={`${Math.round(g.ceilings.qty).toLocaleString('en-CA')} SF · ${g.ceilings.gallons.toFixed(1)} gal · ${g.ceilings.hours.toFixed(1)} hr`}
        />
      )}
      {g.trim.qty !== 0 && (
        <Row label="Trim" value={`${Math.round(g.trim.qty).toLocaleString('en-CA')} LF`} />
      )}
      {g.items.cost !== 0 && <Row label="Doors & frames" value={[g.items.doors ? `${g.items.doors} door${g.items.doors === 1 ? '' : 's'}` : '', g.items.windows ? `${g.items.windows} window${g.items.windows === 1 ? '' : 's'}` : ''].filter(Boolean).join(', ')} />}
      {g.heavyPrepCost !== 0 && <Row label="Heavy prep" value={fmtMoney(g.heavyPrepCost)} />}
      {exteriorLines(g.exterior, pb).map((l) => (
        <Row key={l.label} label={l.label} value={`${Math.round(l.qty).toLocaleString('en-CA')} ${l.unit}`} />
      ))}
      {g.sundriesCost !== 0 && <Row label="Sundries" value={fmtMoney(g.sundriesCost)} />}
      {g.overheadCost !== 0 && <Row label="Overhead" value={fmtMoney(g.overheadCost)} />}
      <Row label="Cost" value={fmtMoney(g.totalCost)} />
      <Row label="Group subtotal" value={fmtMoney(g.totalPrice)} strong />
    </div>
  );

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && props.onClose()}>
      <div className="modal quote-modal">
        <div className="quote-head">
          <div className="modal-title quote-title">Your quote</div>

        <div className="quote-grouping" role="tablist" aria-label="Quote breakdown">
          {(
            [
              ['project', 'Whole project'],
              ['room', 'Per room'],
              ['page', 'Per page'],
              ['code', 'Per paint code'],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              role="tab"
              aria-selected={props.grouping === value}
              className={props.grouping === value ? 'active' : ''}
              onClick={() => props.onGroupingChange(value)}
            >
              {label}
            </button>
          ))}
        </div>
        </div>

        <RoomsToCheck toolId="paint" className="quote-warning" />

        <div className="quote-options">
          <div className="quote-options-row">
            <span className="quote-options-title" title="Just this quote — your Price Book defaults stay as-is">
              This quote
            </span>
            <label className="quote-opt-field">
              <span>Paint</span>
              <select
                value={pb.paintGrade}
                onChange={(e) => props.onOverrideChange({ paintGrade: e.target.value as PriceBook['paintGrade'] })}
              >
                <option value="contractor">Contractor (${pb.paintPrice.contractor}/gal)</option>
                <option value="mid">Mid (${pb.paintPrice.mid}/gal)</option>
                <option value="premium">Premium (${pb.paintPrice.premium}/gal)</option>
              </select>
            </label>
            <label className="quote-opt-check">
              <input
                type="checkbox"
                checked={pb.heavyPrep}
                onChange={(e) => props.onOverrideChange({ heavyPrep: e.target.checked })}
              />
              <span>Heavy prep (${pb.heavyPrepAdder}/SF)</span>
            </label>
            <label
              className="quote-opt-check"
              title={`Doors you marked on the plan: ${pb.doorRate} door (both sides) + ${pb.frameRate} frame each; windows ${pb.windowRate} each`}
            >
              <input
                type="checkbox"
                checked={pb.doorsFrames}
                onChange={(e) => props.onOverrideChange({ doorsFrames: e.target.checked })}
              />
              <span>Doors &amp; frames</span>
            </label>
            <label className="quote-opt-check">
              <input
                type="checkbox"
                checked={pb.highCeiling}
                onChange={(e) => props.onOverrideChange({ highCeiling: e.target.checked })}
              />
              <span>Ladders/lift for high ceilings (+{showPercent(pb.highCeilingAdder)} labour{simple ? '; not on walls at your Simple rate' : ''})</span>
            </label>
            <label className="quote-opt-field quote-opt-pct" title="Tape, plastic, caulk, filler, sandpaper, roller sleeves — as a share of the paint cost">
              <span>Sundries</span>
              <PctInput value={pb.sundriesPct} onChange={(v) => props.onOverrideChange({ sundriesPct: v })} />
            </label>
            <label className="quote-opt-field quote-opt-pct" title="Truck, insurance, office — as a share of the job's cost, before markup">
              <span>Overhead</span>
              <PctInput value={pb.overheadPct} onChange={(v) => props.onOverrideChange({ overheadPct: v })} />
            </label>
            {Object.keys(props.overrides).length > 0 && (
              <button className="quote-options-reset" onClick={props.onResetOverrides}>
                Reset to defaults
              </button>
            )}
          </div>
        </div>

        {props.grouping === 'project' ? (
          <table className="quote-ledger">
            <thead>
              <tr>
                <th>Item</th>
                <th className="num">Qty</th>
                <th className="num">Labour</th>
                <th className="num">Paint</th>
                <th className="num">Cost</th>
                <th className="num">Price</th>
                <th aria-label="Remove" />
              </tr>
            </thead>
            <tbody>
              {cat(pb.wallPricingMode === 'simple' ? 'Walls (simple $/SF)' : 'Walls', 'SF', q.walls)}
              {cat('Ceilings', 'SF', q.ceilings)}
              {cat('Trim', 'LF', q.trim)}
              {q.items.cost > 0 && (
                <tr className="quote-cat">
                  <td>Doors &amp; frames</td>
                  <td className="num">{[q.items.doors ? `${q.items.doors} door${q.items.doors === 1 ? '' : 's'}` : '', q.items.windows ? `${q.items.windows} window${q.items.windows === 1 ? '' : 's'}` : ''].filter(Boolean).join(', ')}</td>
                  <td className="num">—</td>
                  <td className="num">—</td>
                  <td className="num dim">{fmtMoney(q.items.cost)}</td>
                  <td className="num price">{fmtMoney(q.items.price)}</td>
                  <td />
                </tr>
              )}
              {q.heavyPrepCost > 0 && (
                <tr className="quote-cat">
                  <td>Heavy prep</td>
                  <td className="num">{`${Math.round(q.walls.qty).toLocaleString('en-CA')} SF`}</td>
                  <td className="num">—</td>
                  <td className="num">—</td>
                  <td className="num dim">{fmtMoney(q.heavyPrepCost)}</td>
                  <td className="num price">{fmtMoney(q.heavyPrepCost * (1 + pb.margin))}</td>
                  <td />
                </tr>
              )}
              {exteriorLines(q.exterior, pb).map((l) => (
                <tr className="quote-cat quote-outside" key={l.label}>
                  <td>{l.label}</td>
                  <td className="num">{`${Math.round(l.qty).toLocaleString('en-CA')} ${l.unit}`}</td>
                  <td className="num">—</td>
                  <td className="num">—</td>
                  <td className="num dim">{fmtMoney(l.cost)}</td>
                  <td className="num price">{fmtMoney(l.price)}</td>
                  <td />
                </tr>
              ))}
              {q.sundriesCost > 0 && (
                <tr className="quote-cat">
                  <td>Sundries</td>
                  <td className="num">{`${showPercent(pb.sundriesPct)} of paint`}</td>
                  <td className="num">—</td>
                  <td className="num">—</td>
                  <td className="num dim">{fmtMoney(q.sundriesCost)}</td>
                  <td className="num price">{fmtMoney(q.sundriesCost * (1 + pb.margin))}</td>
                  <td />
                </tr>
              )}
              {q.overheadCost > 0 && (
                <tr className="quote-cat">
                  <td>Overhead</td>
                  <td className="num">{`${showPercent(pb.overheadPct)} of cost`}</td>
                  <td className="num">—</td>
                  <td className="num">—</td>
                  <td className="num dim">{fmtMoney(q.overheadCost)}</td>
                  <td className="num price">{fmtMoney(q.overheadCost * (1 + pb.margin))}</td>
                  <td />
                </tr>
              )}
              {props.addOns.map((a) => (
                <tr className="quote-addon-row" key={a.id}>
                  <td>
                    <span className="quote-addon-label">{a.label}</span>
                    <span className="quote-addon-chip">add-on</span>
                  </td>
                  <td className="num quote-addon-qty">{addOnQty(a)}</td>
                  <td className="num">—</td>
                  <td className="num">—</td>
                  <td className="num dim">{fmtMoney(a.cost)}</td>
                  <td className="num price quote-addon-price">{fmtMoney(a.price)}</td>
                  <td>
                    <button className="quote-addon-remove" onClick={() => props.onRemoveAddOn(a.id)} title="Remove">
                      ✕
                    </button>
                  </td>
                </tr>
              ))}
              {nothingMeasured && props.addOns.length === 0 && (
                <tr>
                  <td colSpan={7} className="quote-ledger-empty">
                    Nothing measured yet — measure some walls first.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        ) : (
          <div className="quote-groups">
            {props.groups.length === 0 && (
              <p className="modal-text">Nothing measured yet — measure some walls first.</p>
            )}
            {props.groups.map(groupBlock)}
          </div>
        )}

        {props.extras && props.onExtrasChange && (
          <div className="quote-tiers" data-testid="quote-tiers">
            <label className="quote-opt-check">
              <input
                type="checkbox"
                checked={props.extras.optionsOn}
                onChange={(e) => props.onExtrasChange!({ ...props.extras!, optionsOn: e.target.checked })}
              />
              <span>Offer Good / Better / Best (same job, different paint and coats — shown on the proposal)</span>
            </label>
            {props.extras.optionsOn && simple && q.walls.qty > 0 && (
              <p className="modal-text">
                Walls are at one Simple rate, so better paint or another coat doesn’t change their price. Switch to
                Detailed in the Price Book, or use Options on the proposal and type the difference.
              </p>
            )}
            {props.extras.optionsOn && (
              <table className="quote-tier-table">
                <tbody>
                  {props.extras.options.map((o, i) => {
                    const row = props.optionRows?.find((r) => r.option.id === o.id);
                    const edit = (patch: Partial<FinishOption>) =>
                      props.onExtrasChange!({
                        ...props.extras!,
                        options: props.extras!.options.map((x, j) => (j === i ? { ...x, ...patch } : x)),
                      });
                    return (
                      <tr key={o.id} className={row?.current ? 'current' : ''}>
                        <td>
                          <input className="tier-name" value={o.name} onChange={(e) => edit({ name: e.target.value })} onBlur={() => !o.name.trim() && edit({ name: 'Option' })} aria-label="Option name" />
                        </td>
                        <td>
                          <select value={o.paintGrade} onChange={(e) => edit({ paintGrade: e.target.value as PriceBook['paintGrade'] })} aria-label="Paint">
                            <option value="contractor">Contractor</option>
                            <option value="mid">Mid</option>
                            <option value="premium">Premium</option>
                          </select>
                        </td>
                        <td>
                          <select value={o.coats} onChange={(e) => edit({ coats: Number(e.target.value) })} aria-label="Coats">
                            {[1, 2, 3].map((n) => (
                              <option key={n} value={n}>
                                {n} coat{n > 1 ? 's' : ''}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="tier-note">
                          <input value={o.note} onChange={(e) => edit({ note: e.target.value })} aria-label="What the client gets" />
                        </td>
                        <td className="num price">{row ? fmtMoney(row.price) : '—'}</td>
                        <td>
                          {row?.current ? (
                            <span className="tier-current">in use</span>
                          ) : (
                            <button className="tier-use" onClick={() => props.onUseOption?.(o)} title="Price this quote with this option">
                              Use
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        )}

        <div className="quote-addons">
          <div className="quote-addons-title">
            {props.grouping === 'project' ? 'Add a line from the Price Book' : 'Add-ons (from the Price Book)'}
          </div>
          {props.grouping !== 'project' && props.addOns.length > 0 && (
            <div className="quote-addons-list">
              {props.addOns.map((a) => (
                <div className="quote-addon-row" key={a.id}>
                  <span className="quote-addon-label">{a.label}</span>
                  <span className="quote-addon-qty">{addOnQty(a)}</span>
                  <span className="quote-addon-price">{fmtMoney(a.price)}</span>
                  <button className="quote-addon-remove" onClick={() => props.onRemoveAddOn(a.id)} title="Remove">
                    ✕
                  </button>
                </div>
              ))}
            </div>
          )}
          <div className="quote-addon-new">
            <select
              aria-label="Kind of add-on"
              value={newAddOn.source}
              onChange={(e) => setNewAddOn({ ...newAddOn, source: e.target.value as AddOnSource })}
            >
              {ADD_ON_SOURCES.map(([s, label]) => (
                <option key={s} value={s}>
                  {label}
                </option>
              ))}
            </select>
            <input
              type="text"
              placeholder="Label (optional)"
              aria-label="Label"
              value={newAddOn.label}
              onChange={(e) => setNewAddOn({ ...newAddOn, label: e.target.value })}
            />
            <input
              type="text"
              inputMode="decimal"
              aria-label="Quantity"
              placeholder={ADD_ON_SOURCES.find(([s]) => s === newAddOn.source)?.[2]}
              value={newAddOn.qty}
              onChange={(e) => setNewAddOn({ ...newAddOn, qty: e.target.value })}
              onKeyDown={(e) => {
                if (e.key === 'Enter') submitAddOn();
              }}
            />
            <button
              className="tool"
              onClick={submitAddOn}
              disabled={!(parseNumber(newAddOn.qty) !== 0 && Number.isFinite(parseNumber(newAddOn.qty)))}
              title="Type a quantity first"
            >
              Add
            </button>
          </div>
        </div>

        <div className="quote-total">
          <div className="quote-price">
            <span>
              Quote price
              <em>
                {q.totalHours.toFixed(1)} hours · {q.totalGallons.toFixed(1)} gallons
              </em>
            </span>
            <strong>{fmtMoney(grandTotalPrice)}</strong>
          </div>
          <div className="quote-costline">
            <span>Labour {fmtMoney(q.totalLabourCost)}</span>
            <span>Materials {fmtMoney(q.totalMaterialCost)}</span>
            {q.heavyPrepCost > 0 && <span>Heavy prep {fmtMoney(q.heavyPrepCost)}</span>}
            {props.addOns.length > 0 && <span>Add-ons {fmtMoney(addOnsCost)}</span>}
            <span>
              <strong>Total cost {fmtMoney(q.totalCost + addOnsCost)}</strong>
            </span>
            {grandTotalPrice > 0 && (
              <span className="quote-profit">
                {simple && q.walls.qty > 0 ? 'Walls’ profit is inside your Simple rate. The rest: ' : ''}
                Profit {fmtMoney(grandTotalPrice - q.totalCost - addOnsCost)} ·{' '}
                {(((grandTotalPrice - q.totalCost - addOnsCost) / grandTotalPrice) * 100).toFixed(1)}% margin
              </span>
            )}
          </div>
        </div>

        <div className="quote-cross">
          <div className="quote-cross-title">Sanity check</div>
          {q.cross.pricePerWallSF !== null && (
            <Row label="Per sq ft of wall" value={fmtMoney(q.cross.pricePerWallSF)} />
          )}
          {q.cross.pricePerWallSFPerCoat !== null && (
            <Row label="Per sq ft of wall, per coat" value={fmtMoney(q.cross.pricePerWallSFPerCoat)} />
          )}
          {q.cross.pricePerFloorSF !== null && (
            <Row
              label="Per sq ft of floor"
              value={`${fmtMoney(q.cross.pricePerFloorSF)} (${q.cross.floorAssumption})`}
            />
          )}
          {q.cross.labourShare !== null && (
            <Row label="Labour share" value={`${(q.cross.labourShare * 100).toFixed(0)}% of price`} />
          )}
          {q.warnings.map((w, i) => (
            <div className="quote-warning" key={i}>
              ⚠ {w}
            </div>
          ))}
        </div>

        {props.paintOrder.length > 0 && (
          <div className="quote-order">
            <button className="quote-order-toggle" onClick={() => setShowOrder((s) => !s)}>
              {showOrder ? '▾' : '▸'} Paint order ({props.paintOrder.reduce((t, l) => t + l.gallons, 0).toFixed(1)} gal)
            </button>
            {showOrder && (
              <div className="quote-order-body">
                <table className="quote-order-table">
                  <thead>
                    <tr>
                      <th>Code</th>
                      <th>Product · colour · sheen</th>
                      <th>For</th>
                      <th className="num">Gallons</th>
                      <th className="num">Buy</th>
                    </tr>
                  </thead>
                  <tbody>
                    {props.paintOrder.map((l) => (
                      <tr key={l.label}>
                        <td>{l.label}</td>
                        <td>{[l.product, l.colour, l.sheen].filter(Boolean).join(' · ') || <em>not specified</em>}</td>
                        <td>{l.surfaces}</td>
                        <td className="num">{l.gallons.toFixed(1)}</td>
                        <td className="num">{packText(l)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <div className="quote-order-foot">
                  <span>
                    {pb.coats} coat{pb.coats === 1 ? '' : 's'} at {pb.coverage[pb.coverageChoice]} SF/gal plus waste, from
                    your Price Book.{' '}
                    {props.paintOrder.some((l) => !l.product) && 'Add paint codes to split it by colour.'}
                  </span>
                  <button
                    className="tool"
                    onClick={() => {
                      void navigator.clipboard
                        ?.writeText(paintOrderText(props.paintOrder, props.projectName))
                        .then(() => setOrderCopied(true));
                    }}
                  >
                    {orderCopied ? 'Copied ✓' : 'Copy list'}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        <div className="quote-why">
          <button className="quote-why-toggle" onClick={() => setShowWhy((s) => !s)}>
            {showWhy ? '▾' : '▸'} How we got this price
          </button>
          {showWhy && (
            <div className="quote-why-body">
              {explainQuote(q, pb).map((line, i) => (
                <p key={`q${i}`}>{line}</p>
              ))}
              {explainAddOns(props.addOns).map((line, i) => (
                <p key={`a${i}`}>{line}</p>
              ))}
              <p>
                <strong>
                  Total: {fmtMoney(q.totalCost + addOnsCost)} cost → {fmtMoney(grandTotalPrice)} price.
                </strong>
              </p>
            </div>
          )}
        </div>

        <button type="button" className="unit-switch no-print" onClick={openAreas}>
          Price by floor or unit…
        </button>
        <div className="modal-actions">
          <button className="tool" onClick={props.onClose}>
            Close
          </button>
          <button className="tool" onClick={props.onExport}>
            Export to Excel
          </button>
          {props.onCreateWorkOrder && (
            <button
              className="tool"
              onClick={props.onCreateWorkOrder}
              title="A printable sheet for the painters: rooms, colours and paint to bring, no prices"
            >
              Work order
            </button>
          )}
          <MorePapers toolId="paint" disabled={grandTotalPrice <= 0} order />
          <button className="tool" onClick={props.onCreateProposal}>
            Client proposal
          </button>
          <button className="tool go-button" onClick={props.onCreateInvoice}>
            Create invoice
          </button>
        </div>
      </div>
    </div>
  );
}
