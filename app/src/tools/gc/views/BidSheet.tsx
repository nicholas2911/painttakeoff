import MorePapers from '../../../components/MorePapers';
import RoomsToCheck from '../../../components/RoomsToCheck';
import { usePaper } from '../../../invoice/paper';
import { Fragment, useState, type ReactNode } from 'react';
import NumberBox from '../../../components/NumberBox';
import { fmtMoney } from '../../../money';
import { useEscape } from '../../../useEscape';
import type { TradePrice } from '../../types';
import type { Ask } from '../../shared/mine';
import { needWords } from '../../shared/prices';
import {
  newAllowance,
  newOwnLine,
  newQuote,
  newSub,
  PHASES,
  phaseName,
  SOURCES,
  tradePhase,
  tradeSetting,
  type AllowanceLine,
  type Bid,
  type BidLine,
  type OwnLine,
  type PhaseId,
  type SourceId,
  type SubLine,
  type SubQuote,
  type TradeSetting,
} from '../bid';
import { MAX_MARGIN, type GcPriceBook, type ProfitAs } from '../priceBook';
import { carriedQuote, levelled, ownQty, ownRate, ownUnit, round2, type BidPrice, type Quantities } from '../price';

const twoPlaces = (v: number) => String(Math.round(v * 100) / 100);
const pct1 = (x: number) => `${(x * 100).toFixed(1)}%`;

function Phase(props: { name: string; value: PhaseId; onChange(p: PhaseId): void }) {
  return (
    <select aria-label={`Phase of ${props.name}`} value={props.value} onChange={(e) => props.onChange(e.target.value as PhaseId)}>
      {PHASES.map(([id, name]) => (
        <option key={id} value={id}>
          {name}
        </option>
      ))}
    </select>
  );
}

function Tick(props: { label: string; checked: boolean; onChange(v: boolean): void }) {
  return (
    <td className="fc-check">
      <input type="checkbox" aria-label={props.label} checked={props.checked} onChange={(e) => props.onChange(e.target.checked)} />
    </td>
  );
}

function Dollars(props: { label: string; value: number; example?: number; onChange(v: number): void }) {
  return (
    <div className="wt-inches">
      <span>$</span>
      <Own label={props.label} value={props.value} example={props.example} onChange={props.onChange} />
    </div>
  );
}

/** A number that can still be missing (NaN): empty, with ours as an example. */
function Own(props: { label: string; value: number; example?: number; accept?(x: number): boolean; onChange(v: number): void }) {
  const empty = Number.isNaN(props.value);
  return (
    <NumberBox
      aria-label={props.label}
      value={props.value}
      format={twoPlaces}
      accept={props.accept}
      className={empty ? 'price-empty' : undefined}
      placeholder={empty && props.example ? `e.g. ${twoPlaces(props.example)}` : undefined}
      onChange={props.onChange}
    />
  );
}

const Head = (props: { children: ReactNode }) => (
  <thead>
    <tr>{props.children}</tr>
  </thead>
);
const MARKUP_TIP = 'Adds this bid’s contingency, overhead and profit';
const OPTION_TIP = 'Priced beside the bid for the client to choose, not in the total';

/**
 * The bid worksheet: where each part of the bid gets its cost, and the
 * markup on top. The client never sees this one; "Client bid…" does theirs.
 */
export default function BidSheet(props: {
  bid: Bid;
  book: GcPriceBook;
  quantities: Quantities;
  trades: readonly TradePrice[];
  priced: BidPrice;
  /** What the bid still needs before it has a price; how many of those are
   *  its own numbers (the rest are the trades'). */
  needs: readonly Ask[];
  asks: number;
  /** The usual rates that are the user's own. */
  mine: ReadonlySet<string>;
  onAsk(): void;
  onOpenTrade(t: TradePrice): void;
  onChange(b: Bid): void;
  onOpenRates(): void;
  onOpenClientBid(): void;
  onExcel(): void;
  /** Opens the sheet that asks this sub for a quote. */
  onAskSub(id: string): void;
  /** Opens the crew's sheet; undefined when none of the work is our own. */
  onOpenCrew?(): void;
  onCreateInvoice(): void;
  onClose(): void;
}) {
  const { bid, book, priced: p, mine } = props;
  const ready = props.needs.length === 0;
  /** This bid's own markup, else the usual one, else nothing yet. */
  const markup = (key: 'contingency' | 'overhead' | 'profit') => bid[key] ?? (mine.has(key) ? book[key] : NaN);
  const rateOf = (l: OwnLine) => (l.rate === null && l.rateKey && !mine.has(`rates.${l.rateKey}`) ? NaN : ownRate(l, book));
  const dash = (x: number) => (ready ? fmtMoney(x) : '—');
  useEscape(props.onClose);
  const [openSub, setOpenSub] = useState<string | null>(null);

  const set = (patch: Partial<Bid>) => props.onChange({ ...bid, ...patch });
  const setLine = (id: string, patch: Partial<OwnLine> | Partial<AllowanceLine> | Partial<SubLine>) =>
    set({ lines: bid.lines.map((l) => (l.id === id ? ({ ...l, ...patch } as BidLine) : l)) });
  const addLine = (l: BidLine) => set({ lines: [...bid.lines, l] });
  const setTrade = (id: string, patch: Partial<TradeSetting>) =>
    set({ trades: { ...bid.trades, [id]: { ...tradeSetting(bid, id), ...patch } } });
  const setQuote = (l: SubLine, id: string, patch: Partial<SubQuote>) =>
    setLine(l.id, { quotes: l.quotes.map((q) => (q.id === id ? { ...q, ...patch } : q)) });

  const own = bid.lines.filter((l): l is OwnLine => l.kind === 'own');
  const subs = bid.lines.filter((l): l is SubLine => l.kind === 'sub');
  const allowances = bid.lines.filter((l): l is AllowanceLine => l.kind === 'allowance');

  const ends = (l: BidLine, name: string) => (
    <>
      <Tick label={`Markup on ${name}`} checked={l.markup} onChange={(markup) => setLine(l.id, { markup })} />
      <Tick label={`${name} is an option`} checked={l.option} onChange={(option) => setLine(l.id, { option })} />
      <td>
        <button
          className="pc-delete"
          aria-label={`Delete ${name}`}
          title="Delete"
          onClick={() => set({ lines: bid.lines.filter((x) => x.id !== l.id) })}
        >
          ×
        </button>
      </td>
    </>
  );
  const endHeads = (
    <>
      <th title={MARKUP_TIP}>Markup</th>
      <th title={OPTION_TIP}>Option</th>
      <th aria-label="Delete" />
    </>
  );

  const quotes = (l: SubLine, name: string) => {
    const carried = carriedQuote(l);
    return (
      <tr className="gc-quotes-row">
        <td colSpan={7}>
          <table className="pc-table wt-table gc-table gc-quotes" aria-label={`Quotes for ${name}`}>
            <Head>
              <th>Use</th>
              <th>Company</th>
              <th className="inv-right">Quote</th>
              <th title="Work this quote doesn’t cover that the others do">What they left out</th>
              <th className="inv-right" title="Your own figure for what they left out, so the quotes compare fairly">
                We add
              </th>
              <th className="inv-right">Compare</th>
              <th aria-label="Delete" />
            </Head>
            <tbody>
              {l.quotes.map((q, i) => {
                const who = q.bidder.trim() || `quote ${i + 1}`;
                return (
                  <tr key={q.id} className={carried?.id === q.id ? 'gc-carried' : ''}>
                    <td className="fc-check">
                      <input
                        type="radio"
                        name={`carry-${l.id}`}
                        aria-label={`Use ${who}`}
                        checked={carried?.id === q.id}
                        disabled={q.amount <= 0}
                        onChange={() => setLine(l.id, { chosen: q.id })}
                      />
                    </td>
                    <td>
                      <input
                        aria-label={`Company, quote ${i + 1}`}
                        placeholder="Company"
                        value={q.bidder}
                        onChange={(e) => setQuote(l, q.id, { bidder: e.target.value })}
                      />
                    </td>
                    <td className="inv-right">
                      <Dollars label={`Quote from ${who}`} value={q.amount} onChange={(amount) => setQuote(l, q.id, { amount })} />
                    </td>
                    <td>
                      <input
                        aria-label={`Left out by ${who}`}
                        placeholder="e.g. permit, patching"
                        value={q.missing}
                        onChange={(e) => setQuote(l, q.id, { missing: e.target.value })}
                      />
                    </td>
                    <td className="inv-right">
                      <Dollars label={`We add for ${who}`} value={q.plug} onChange={(plug) => setQuote(l, q.id, { plug })} />
                    </td>
                    <td className="inv-right">{q.amount > 0 ? fmtMoney(levelled(q)) : '—'}</td>
                    <td>
                      <button
                        className="pc-delete"
                        aria-label={`Delete ${who}`}
                        title="Delete this quote"
                        onClick={() =>
                          setLine(l.id, {
                            quotes: l.quotes.filter((x) => x.id !== q.id),
                            chosen: l.chosen === q.id ? null : l.chosen,
                          })
                        }
                      >
                        ×
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <div className="gc-quotes-foot">
            <button className="tool" onClick={() => setLine(l.id, { quotes: [...l.quotes, newQuote()] })}>
              + Add quote
            </button>
            <button className="tool" title="A page to send subs: the work, your quantities, and lines to answer on. It never shows your budget or other quotes" onClick={() => props.onAskSub(l.id)}>
              Ask for a quote…
            </button>
            {l.chosen ? (
              <button className="tool" onClick={() => setLine(l.id, { chosen: null })}>
                Use the lowest
              </button>
            ) : (
              <span className="we-dim">The lowest is used until you pick one.</span>
            )}
          </div>
        </td>
      </tr>
    );
  };

  const markupRow = (label: string, key: 'contingency' | 'overhead' | 'profit', amount: number, extra?: ReactNode) => (
    <tr>
      <td>
        {label} {extra}
      </td>
      <td>
        <div className="wt-inches">
          <Own
            label={`${label} (%)`}
            value={markup(key) * 100}
            example={book[key] * 100}
            accept={(x) => x <= (key === 'profit' && p.rates.profitAs === 'margin' ? MAX_MARGIN * 100 : 300)}
            onChange={(v) => set({ [key]: Number.isNaN(v) ? null : v / 100 })}
          />
          <span>%</span>
        </div>
      </td>
      <td className="inv-right">{dash(amount)}</td>
    </tr>
  );
  const { openAreas } = usePaper();
  const usualMarkup = bid.contingency === null && bid.overhead === null && bid.profit === null && bid.profitAs === null;

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && props.onClose()}>
      <div className="modal paintcodes-modal gc-sheet" role="dialog" aria-label="Bid worksheet">
        <div className="modal-title">
          Bid <span className="pb-sub">your costs and markup — the client sees “Client bid…”</span>
        </div>

        {!ready && (
          <div className="pb-starter gc-needs" data-testid="gc-needs">
            <span>
              <strong>No price yet.</strong> Still needed: {needWords(props.needs)}.
            </span>
            {props.asks > 0 && (
              <button className="tool go-button" onClick={props.onAsk}>
                Fill them in
              </button>
            )}
          </div>
        )}
        <RoomsToCheck toolId="gc" />
        {p.noPrice.length > 0 && (
          <p className="we-note we-warn" data-testid="gc-noprice">
            Not in the price yet: <strong>{p.noPrice.join(', ')}</strong>. Add a quote or a budget, or delete the line if the
            job doesn’t need it.
          </p>
        )}
        {p.twice.length > 0 && (
          <p className="we-note we-warn" data-testid="gc-twice">
            Counted twice? <strong>{p.twice.join(', ')}</strong> has a sub’s price, and your own tool prices the same work.
            Untick one.
          </p>
        )}

        {props.trades.length > 0 && (
          <>
            <div className="fc-sub">Your trades — live prices from your other tools</div>
            <table className="pc-table wt-table gc-table" aria-label="Your trades">
              <Head>
                <th title="Untick when someone else does this work">In the bid</th>
                <th>Trade</th>
                <th>Phase</th>
                <th className="inv-right">Price</th>
                <th title="Each tool’s price already has its own markup. Tick to add this bid’s markup on top.">
                  Add our markup
                </th>
              </Head>
              <tbody>
                {props.trades.map((t) => {
                  const s = tradeSetting(bid, t.id);
                  return (
                    <tr key={t.id}>
                      <Tick label={`${t.name} in the bid`} checked={s.on} onChange={(on) => setTrade(t.id, { on })} />
                      <td>{t.name}</td>
                      <td className="we-dim">{phaseName(tradePhase(t.id))}</td>
                      <td className="inv-right">
                        {t.price === null ? (
                          <button className="gc-usual" title={`Put in your ${t.name} prices, or untick it if someone else does the work`} onClick={() => props.onOpenTrade(t)}>
                            needs your prices
                          </button>
                        ) : t.price > 0 ? (
                          fmtMoney(round2(t.price))
                        ) : (
                          <span className="we-dim">nothing measured yet</span>
                        )}
                      </td>
                      <Tick label={`Markup on ${t.name}`} checked={s.markup} onChange={(markup) => setTrade(t.id, { markup })} />
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </>
        )}

        <div className="fc-sub">Subcontractors</div>
        {subs.length > 0 && (
          <table className="pc-table wt-table gc-table" aria-label="Subcontractors">
            <Head>
              <th>Work</th>
              <th>Phase</th>
              <th>Quotes</th>
              <th className="inv-right">In the bid</th>
              {endHeads}
            </Head>
            <tbody>
              {subs.map((l) => {
                const name = l.name.trim() || 'subcontractor';
                const c = carriedQuote(l);
                const open = openSub === l.id;
                return [
                  <tr key={l.id}>
                    <td>
                      <input
                        aria-label="Work"
                        placeholder="e.g. Roofing"
                        value={l.name}
                        onChange={(e) => setLine(l.id, { name: e.target.value })}
                      />
                    </td>
                    <td>
                      <Phase name={name} value={l.phase} onChange={(phase) => setLine(l.id, { phase })} />
                    </td>
                    <td>
                      <button
                        className="tool gc-quotes-btn"
                        aria-expanded={open}
                        aria-label={`Quotes for ${name}`}
                        onClick={() => {
                          if (!open && l.quotes.length === 0) setLine(l.id, { quotes: [newQuote()] });
                          setOpenSub(open ? null : l.id);
                        }}
                      >
                        {l.quotes.length ? `${l.quotes.length} quote${l.quotes.length === 1 ? '' : 's'}` : 'Add quotes'}{' '}
                        {open ? '▴' : '▾'}
                      </button>
                    </td>
                    <td className="inv-right">
                      {c ? (
                        <>
                          {fmtMoney(levelled(c))} <div className="we-dim">{c.bidder.trim() || 'quote'}</div>
                        </>
                      ) : (
                        <div className="gc-budget">
                          <span className="we-dim">budget</span>
                          <Dollars label={`Budget for ${name}`} value={l.budget} onChange={(budget) => setLine(l.id, { budget })} />
                        </div>
                      )}
                    </td>
                    {ends(l, name)}
                  </tr>,
                  open ? <Fragment key={`${l.id}-q`}>{quotes(l, name)}</Fragment> : null,
                ];
              })}
            </tbody>
          </table>
        )}
        <button className="tool" onClick={() => addLine(newSub())}>
          + Add a sub
        </button>

        <div className="fc-sub gc-own-head">
          Own work and site costs
          <label className="gc-weeks">
            Job length
            <Own
              label="Job length (weeks)"
              value={bid.weeksSet ? bid.weeks : NaN}
              example={bid.weeks}
              onChange={(v) => set(Number.isNaN(v) ? { weeks: 4, weeksSet: false } : { weeks: v, weeksSet: true })}
            />
            weeks
          </label>
        </div>
        {own.length > 0 && (
          <table className="pc-table wt-table gc-table" aria-label="Own work and site costs">
            <Head>
              <th>Work</th>
              <th>Phase</th>
              <th title="Typed in, or read from the plan and kept up to date">Quantity from</th>
              <th className="inv-right">Quantity</th>
              <th>Rate</th>
              <th className="inv-right">Cost</th>
              {endHeads}
            </Head>
            <tbody>
              {own.map((l) => {
                const name = l.name.trim() || 'own work';
                const n = ownQty(l, props.quantities, bid.weeks);
                const rate = rateOf(l);
                const noWeeks = l.source === 'weeks' && !bid.weeksSet;
                const cost = noWeeks ? 0 : round2(n * (rate || 0));
                return (
                  <tr key={l.id} className={cost > 0 || (n > 0 && Number.isNaN(rate)) || noWeeks ? '' : 'gc-zero'}>
                    <td>
                      <input
                        aria-label="Work"
                        placeholder="e.g. Frame bulkhead"
                        value={l.name}
                        onChange={(e) => setLine(l.id, { name: e.target.value })}
                      />
                    </td>
                    <td>
                      <Phase name={name} value={l.phase} onChange={(phase) => setLine(l.id, { phase })} />
                    </td>
                    <td>
                      <select
                        aria-label={`Quantity of ${name} from`}
                        value={l.source}
                        onChange={(e) => setLine(l.id, { source: e.target.value as SourceId })}
                      >
                        {SOURCES.map(([id, label]) => (
                          <option key={id} value={id}>
                            {label}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="inv-right">
                      {l.source === 'typed' ? (
                        <div className="wt-inches gc-qty">
                          <NumberBox
                            aria-label={`Quantity of ${name}`}
                            value={l.qty}
                            format={twoPlaces}
                            onChange={(qty) => setLine(l.id, { qty })}
                          />
                          <input
                            className="gc-unit"
                            aria-label={`Unit of ${name}`}
                            placeholder="unit"
                            value={l.unit}
                            onChange={(e) => setLine(l.id, { unit: e.target.value })}
                          />
                        </div>
                      ) : (
                        noWeeks ? '—' : `${(Math.round(n * 10) / 10).toLocaleString('en-CA')} ${ownUnit(l)}`
                      )}
                    </td>
                    <td>
                      <Dollars
                        label={`Rate for ${name}`}
                        value={rate}
                        example={l.rateKey && book.rates[l.rateKey]}
                        onChange={(v) => setLine(l.id, { rate: Number.isNaN(v) ? null : v })}
                      />
                      {l.rateKey && l.rate !== null && mine.has(`rates.${l.rateKey}`) && (
                        <button className="gc-usual" title="Go back to the rate in Rates…" onClick={() => setLine(l.id, { rate: null })}>
                          use {fmtMoney(book.rates[l.rateKey] ?? 0)}
                        </button>
                      )}
                    </td>
                    <td className="inv-right">{cost > 0 ? fmtMoney(cost) : '—'}</td>
                    {ends(l, name)}
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
        <button className="tool" onClick={() => addLine(newOwnLine())}>
          + Add own work
        </button>

        <div className="fc-sub">Allowances — for things the client still has to pick</div>
        {allowances.length > 0 && (
          <table className="pc-table wt-table gc-table" aria-label="Allowances">
            <Head>
              <th>For</th>
              <th>Phase</th>
              <th>Amount</th>
              {endHeads}
            </Head>
            <tbody>
              {allowances.map((l) => {
                const name = l.name.trim() || 'allowance';
                return (
                  <tr key={l.id}>
                    <td>
                      <input
                        aria-label="Allowance for"
                        placeholder="e.g. Light fixtures"
                        value={l.name}
                        onChange={(e) => setLine(l.id, { name: e.target.value })}
                      />
                    </td>
                    <td>
                      <Phase name={name} value={l.phase} onChange={(phase) => setLine(l.id, { phase })} />
                    </td>
                    <td>
                      <Dollars label={`Amount for ${name}`} value={l.amount} onChange={(amount) => setLine(l.id, { amount })} />
                    </td>
                    {ends(l, name)}
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
        <button className="tool" onClick={() => addLine(newAllowance())}>
          + Add an allowance
        </button>

        <div className="fc-sub">The price</div>
        <table className="pc-table wt-table gc-table gc-totals" aria-label="The price">
          <tbody>
            <tr>
              <td colSpan={2}>Cost of everything in the bid</td>
              <td className="inv-right">{dash(p.cost)}</td>
            </tr>
            <tr>
              <td colSpan={2} className="we-dim">
                …of which gets our markup
              </td>
              <td className="inv-right we-dim">{dash(p.markedCost)}</td>
            </tr>
            {markupRow('Contingency', 'contingency', p.contingency)}
            {markupRow('Overhead', 'overhead', p.overhead)}
            {markupRow(
              'Profit',
              'profit',
              p.profit,
              <select
                aria-label="Profit worked as"
                title="Markup is a share of the cost; margin is a share of the price. A 25% markup is a 20% margin."
                value={p.rates.profitAs}
                onChange={(e) => {
                  const profitAs = e.target.value as ProfitAs;
                  // The box can't hold more than MAX_MARGIN as a margin.
                  set({ profitAs, ...(profitAs === 'margin' && p.rates.profit > MAX_MARGIN ? { profit: MAX_MARGIN } : {}) });
                }}
              >
                <option value="markup">on cost (markup)</option>
                <option value="margin">of the price (margin)</option>
              </select>,
            )}
          </tbody>
          <tfoot>
            <tr>
              <td colSpan={2}>
                Bid, before tax {ready && <span className="we-dim">overhead and profit are {pct1(p.margin)} of it</span>}
              </td>
              <td className="inv-right" data-testid="gc-price">
                {ready ? fmtMoney(p.price) : 'No price yet'}
              </td>
            </tr>
          </tfoot>
        </table>
        {!usualMarkup && (
          <button
            className="tool"
            onClick={() => set({ contingency: null, overhead: null, profit: null, profitAs: null })}
          >
            Use my usual markup
          </button>
        )}

        <button type="button" className="unit-switch no-print" onClick={openAreas}>
          Price by floor or unit…
        </button>
        <div className="modal-actions">
          <button className="tool" onClick={props.onClose}>
            Close
          </button>
          <button className="tool" onClick={props.onOpenRates}>
            Rates…
          </button>
          <button className="tool" disabled={!ready || p.price <= 0} title="Every line with its cost, and the sub quotes, as a spreadsheet" onClick={props.onExcel}>
            Excel
          </button>
          <button className="tool" disabled={!props.onOpenCrew} title="Your own work on this job, with no prices" onClick={props.onOpenCrew}>
            Crew sheet…
          </button>
          <MorePapers toolId="gc" disabled={!ready || p.price <= 0} />
          <button className="tool" disabled={!ready || p.price <= 0} onClick={props.onCreateInvoice}>
            Create invoice
          </button>
          <button className="tool go-button" disabled={!ready || p.price <= 0} onClick={props.onOpenClientBid}>
            Client bid…
          </button>
        </div>
      </div>
    </div>
  );
}
