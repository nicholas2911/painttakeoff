import { useRef, useState, type FormEvent, type ReactNode } from 'react';
import { fmtMoney } from '../money';
import { newId } from '../pdf/projectStore';
import { readSheetFile, SheetError, type Sheet } from '../sheetFile';
import {
  buyKey, costOf, loadSuppliers, loadUsed, monthsOld, newSupplier, offersFor, perUnit, saveSuppliers, saveUsed, sourceOf, withCosts, withoutCost,
  type Buy, type Change, type Cost, type Offer, type Supplier, type Used,
} from '../suppliers';
import { useEscape } from '../useEscape';
import NumberBox, { parseNumber } from './NumberBox';
import PriceFile, { each } from './PriceFile';

const day = (t: number) => new Date(t).toLocaleDateString('en-CA', { month: 'short', day: 'numeric', ...(new Date(t).getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }) });
const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
/** "492.13 ft", or "12" of something sold one at a time. */
const pack = (per: number, unit: string) => `${+per.toFixed(2)}${unit === 'each' ? '' : ` ${unit}`}`;

interface BodyProps {
  buys: readonly Buy[];
  /** The trade to start on. */
  toolId: string;
  onUse(changes: readonly { tool: string; path: string; v: number }[]): void;
  showToast(m: string): void;
}

/** The home page. */
export default function SuppliersPage(props: BodyProps & { onBack(): void }) {
  return (
    <div className="dashboard tools-page activity-page suppliers-page">
      <div className="dash-inner">
        <button type="button" className="tool tools-back" onClick={props.onBack}>
          ← Home
        </button>
        <h1 className="dash-greeting">Supplier prices</h1>
        <p className="dash-sub">What each of your suppliers charges, side by side. Only on this computer.</p>
        <Suppliers {...props} />
      </div>
    </div>
  );
}

/** The same thing in a window, from a trade's rates. */
export function SuppliersWindow(props: BodyProps & { onClose(): void }) {
  useEscape(props.onClose);
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && props.onClose()}>
      <div className="modal supplier-modal suppliers-window wide" role="dialog" aria-label="Supplier prices">
        <div className="modal-title">Supplier prices</div>
        <Suppliers {...props} />
        <div className="modal-actions">
          <button className="tool go-button" onClick={props.onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
}

function Suppliers(props: BodyProps) {
  const { buys } = props;
  const [suppliers, setSuppliers] = useState(loadSuppliers);
  const [used, setUsed] = useState(loadUsed);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [removing, setRemoving] = useState('');
  /** The one being edited; 'new' while adding. */
  const [editing, setEditing] = useState<Supplier | 'new' | null>(null);
  const [cost, setCost] = useState<{ supplier: Supplier; buy: Buy } | null>(null);
  const [reading, setReading] = useState<{ supplier: Supplier; sheets: Sheet[]; file: string } | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const fileFor = useRef<Supplier | null>(null);

  const saved = (ok: boolean) => setError(ok ? '' : 'The computer’s storage for this app is full, so that wasn’t saved.');
  const put = (next: Supplier[]) => {
    setSuppliers(next);
    saved(saveSuppliers(next));
  };
  const keep = (s: Supplier) => put(suppliers.some((x) => x.id === s.id) ? suppliers.map((x) => (x.id === s.id ? s : x)) : [...suppliers, s]);

  const use = (s: Supplier, list: readonly { buy: Buy; v: number }[]) => {
    if (!list.length) return;
    props.onUse(list.map((c) => ({ tool: c.buy.tool, path: c.buy.path, v: c.v })));
    const on = Date.now();
    const next: Used = { ...used, ...Object.fromEntries(list.map((c) => [buyKey(c.buy), { supplier: s.id, v: c.v, on }])) };
    setUsed(next);
    saved(saveUsed(next));
  };

  const remove = (s: Supplier) => {
    if (removing !== s.id) return setRemoving(s.id);
    put(suppliers.filter((x) => x.id !== s.id));
    const next = Object.fromEntries(Object.entries(used).filter(([, u]) => u.supplier !== s.id));
    setUsed(next);
    saveUsed(next);
    setRemoving('');
  };

  const open = async (f: File) => {
    const s = fileFor.current;
    if (!s) return;
    setError('');
    setBusy(s.id);
    try {
      setReading({ supplier: s, sheets: await readSheetFile(f), file: f.name });
    } catch (e) {
      setError(e instanceof SheetError ? e.message : 'The app couldn’t read that file. Try saving it as CSV.');
    }
    setBusy('');
  };

  const onFileSaved = (s: Supplier, n: number, changes: readonly Change[]) => {
    keep(s);
    use(s, changes.map((c) => ({ buy: c.buy, v: c.price })));
    setReading(null);
    props.showToast(`${count(n, 'cost')} saved for ${s.name}.${changes.length ? ` ${changes.length === 1 ? 'One is' : `${changes.length} are`} now your own price${changes.length === 1 ? '' : 's'}.` : ''}`);
  };

  return (
    <>
      <input
        ref={input}
        type="file"
        accept=".xlsx,.xlsm,.csv,.txt,.xls,.pdf"
        data-testid="supplier-file"
        style={{ display: 'none' }}
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) void open(f);
        }}
      />
      {error && <p className="we-note we-warn" role="alert">{error}</p>}

      <section aria-label="Your suppliers">
        {suppliers.length === 0 && (
          <p className="suppliers-lead">
            Add the places you buy from. Then type what they charge, or load their price list if they send you one as an Excel
            or CSV file. You see their costs side by side and pick which one to use as your price.
          </p>
        )}
        {suppliers.map((s) => {
          const last = Math.max(0, ...s.costs.map((c) => c.on));
          return (
            <div className="supplier-row" key={s.id}>
              <div>
                <strong>{s.name || 'No name'}</strong>
                {s.phone && <span className="we-dim"> · {s.phone}</span>}
                <div className="we-dim">{s.costs.length ? `${count(s.costs.length, 'cost')} saved, the latest on ${day(last)}` : 'No costs saved yet'}</div>
                {s.notes && <div className="supplier-notes">{s.notes}</div>}
              </div>
              <button
                className="tool"
                disabled={!!busy || !buys.length}
                onClick={() => {
                  fileFor.current = s;
                  input.current?.click();
                }}
              >
                {busy === s.id ? 'Reading the file…' : s.links.length ? 'New price file…' : 'Load price file…'}
              </button>
              <button className="tool" aria-label={`Edit ${s.name}`} onClick={() => setEditing(s)}>
                Edit…
              </button>
              <button
                className={`tool ${removing === s.id ? 'danger-button' : ''}`}
                aria-label={removing === s.id ? undefined : `Remove ${s.name}`}
                onClick={() => remove(s)}
                onBlur={() => setRemoving('')}
                title="Your own prices stay as they are"
              >
                {removing === s.id ? (s.costs.length ? `Remove with ${count(s.costs.length, 'cost')}? Click again` : 'Remove? Click again') : 'Remove'}
              </button>
            </div>
          );
        })}
        <button className={`tool supplier-add${suppliers.length ? '' : ' go-button'}`} onClick={() => setEditing('new')}>
          + Add a supplier
        </button>
      </section>

      {buys.length === 0 ? (
        <p className="we-note we-warn">None of your tools uses materials with a price yet.</p>
      ) : (
        suppliers.length > 0 && (
          <Compare
            {...props}
            suppliers={suppliers}
            used={used}
            onCost={(s, b, price) => keep(price === null ? withoutCost(s, b) : withCosts(s, [{ tool: b.tool, path: b.path, price, per: 1, on: Date.now() }]))}
            onMore={(supplier, buy) => setCost({ supplier, buy })}
            onPick={(s, b, v) => {
              use(s, [{ buy: b, v }]);
              props.showToast(`${b.name} is now ${each(v)}${b.unit === 'each' ? '' : ` per ${b.unit}`}, from ${s.name}.`);
            }}
          />
        )
      )}

      {editing && (
        <AboutSupplier
          supplier={editing === 'new' ? null : editing}
          taken={suppliers.filter((s) => s !== editing).map((s) => s.name.trim().toLowerCase())}
          onSave={(about) => {
            keep(editing === 'new' ? newSupplier(newId(), about) : { ...editing, ...about });
            setEditing(null);
          }}
          onClose={() => setEditing(null)}
        />
      )}
      {cost && (
        <CostCard
          supplier={cost.supplier}
          buy={cost.buy}
          onSave={(c) => {
            keep(c ? withCosts(cost.supplier, [c]) : withoutCost(cost.supplier, cost.buy));
            setCost(null);
          }}
          onClose={() => setCost(null)}
        />
      )}
      {reading && (
        <PriceFile
          {...reading}
          buys={buys}
          otherSource={(b) => {
            const from = sourceOf(b, used, suppliers);
            return from && from.id !== reading.supplier.id ? from.name : null;
          }}
          onKeep={keep}
          onSave={onFileSaved}
          onClose={() => setReading(null)}
        />
      )}
    </>
  );
}

// ---------- side by side ----------

function Compare(props: BodyProps & {
  suppliers: readonly Supplier[];
  used: Used;
  onCost(s: Supplier, b: Buy, price: number | null): void;
  onMore(s: Supplier, b: Buy): void;
  onPick(s: Supplier, b: Buy, v: number): void;
}) {
  const { buys, suppliers } = props;
  const tools = [...new Map(buys.map((b) => [b.tool, b.toolName]))];
  const [picked, setPicked] = useState(props.toolId);
  const tool = tools.some(([id]) => id === picked) ? picked : tools[0][0];
  const [query, setQuery] = useState('');
  const [only, setOnly] = useState(false);
  const now = Date.now();

  const withCost = new Set(suppliers.flatMap((s) => s.costs.map(buyKey)));
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const shown = buys.filter((b) => b.tool === tool && (!only || withCost.has(buyKey(b))) && words.every((w) => `${b.name} ${b.group}`.toLowerCase().includes(w)));
  const groups = [...new Set(shown.map((b) => b.group))];

  return (
    <section aria-label="Costs side by side">
      <h2 className="dash-section-title">Side by side</h2>
      {tools.length > 1 && (
        <div className="supplier-tools" role="tablist" aria-label="Trades">
          {tools.map(([id, name]) => {
            const n = buys.filter((b) => b.tool === id && withCost.has(buyKey(b))).length;
            return (
              <button key={id} role="tab" aria-selected={id === tool} className={`tool ${id === tool ? 'active' : ''}`} onClick={() => setPicked(id)}>
                {name}
                {n > 0 && ` (${n})`}
              </button>
            );
          })}
        </div>
      )}
      <div className="supplier-filter">
        <input className="dash-search" placeholder="Find an item…" aria-label="Find an item" value={query} onChange={(e) => setQuery(e.target.value)} />
        <label>
          <input type="checkbox" checked={only} onChange={(e) => setOnly(e.target.checked)} /> Only items with a cost
        </label>
      </div>
      {shown.length === 0 ? (
        <p className="activity-none">{query.trim() ? `Nothing matches “${query.trim()}”.` : 'No costs saved for this trade yet. Untick the box above to type some in.'}</p>
      ) : (
        <div className="supplier-compare-scroll">
          <table className="supplier-compare" aria-label="Costs side by side">
            <thead>
              <tr>
                <th>Item</th>
                <th>Your price</th>
                {suppliers.map((s) => (
                  <th key={s.id}>{s.name || 'No name'}</th>
                ))}
              </tr>
            </thead>
            {groups.map((g) => (
              <tbody key={g}>
                <tr className="supplier-group">
                  <th colSpan={2 + suppliers.length} scope="rowgroup">
                    <span>{g}</span>
                  </th>
                </tr>
                {shown.filter((b) => b.group === g).map((b) => {
                  const { by, apart } = offersFor(b, suppliers);
                  const from = sourceOf(b, props.used, suppliers);
                  return (
                    <tr key={b.path} data-path={b.path}>
                      <th scope="row">
                        {b.name}
                        <span className="activity-sub">{b.unit === 'each' ? 'each' : `per ${b.unit}`}</span>
                      </th>
                      <td className="supplier-yours">
                        {b.price === null ? <span className="we-dim">None yet</span> : <strong>{each(b.price)}</strong>}
                        {from && <span className="activity-sub">from {from.name}</span>}
                        {apart && <span className="supplier-flag">Their costs are far apart. Check what each is for.</span>}
                      </td>
                      {suppliers.map((s) => (
                        <CostCell
                          key={s.id}
                          buy={b}
                          supplier={s}
                          offer={by.get(s.id)}
                          from={from?.id === s.id}
                          now={now}
                          onCost={(price) => props.onCost(s, b, price)}
                          onMore={() => props.onMore(s, b)}
                          onPick={(v) => props.onPick(s, b, v)}
                        />
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            ))}
          </table>
        </div>
      )}
      <p className="tools-note">
        Type a cost right in the table, and empty the box to take it out. Sold by the box or the roll? Click ⋯ and the app works
        out the price of each. Your own price only changes when you click Use, and bids you marked as sent keep the prices they
        went out with.
      </p>
    </section>
  );
}

function CostCell(props: {
  buy: Buy;
  supplier: Supplier;
  offer: Offer | undefined;
  /** The user's price is this supplier's. */
  from: boolean;
  now: number;
  onCost(price: number | null): void;
  onMore(): void;
  onPick(v: number): void;
}) {
  const { buy: b, supplier: s, offer: o } = props;
  const what = `${s.name}, ${b.name}`;
  const old = o ? monthsOld(o.cost.on, props.now) : 0;
  const same = !!o && b.price !== null && Math.abs(o.v - b.price) < 1e-6;
  return (
    <td className={o?.lowest ? 'supplier-lowest' : undefined}>
      <div className="supplier-cost">
        {o && o.cost.per !== 1 ? (
          <button type="button" className="supplier-packed" aria-label={`Cost: ${what}`} onClick={props.onMore}>
            {each(o.v)}
          </button>
        ) : (
          <CostBox label={`Cost: ${what}`} value={o?.v ?? null} onChange={props.onCost} />
        )}
        <button type="button" className="supplier-more" aria-label={`More: ${what}`} title="Sold by the box or roll, or take it out" onClick={props.onMore}>
          ⋯
        </button>
      </div>
      {o && (
        <>
          <span className="activity-sub">
            {o.lowest && <strong className="supplier-low">Lowest · </strong>}
            {o.cost.per !== 1 && `${fmtMoney(o.cost.price)} for ${pack(o.cost.per, b.unit)} · `}
            {day(o.cost.on)}
          </span>
          {old > 0 && <span className="supplier-flag">{old} months old</span>}
          {o.odd && <span className="supplier-flag">Far from your price. Check it.</span>}
          {same ? (
            <span className="supplier-same">{props.from ? '✓ Your price' : 'Same as yours'}</span>
          ) : (
            <button type="button" className="unit-switch" aria-label={`Use ${what}`} title="Make this your own price" onClick={() => props.onPick(o.v)}>
              Use
            </button>
          )}
        </>
      )}
    </td>
  );
}

/** Saved when you leave it. Emptied: no cost. Not a number: as it was. */
function CostBox(props: { label: string; value: number | null; onChange(v: number | null): void }) {
  const shown = props.value === null ? '' : each(props.value);
  const [text, setText] = useState<string | null>(null);
  const cancel = useRef(false);
  const save = () => {
    const t = text;
    setText(null);
    if (t === null || cancel.current) return;
    if (t.trim() === '') return props.value !== null && props.onChange(null);
    const v = perUnit(parseNumber(t), 1);
    if (v > 0 && t !== shown && v !== props.value) props.onChange(v);
  };
  return (
    <input
      type="text"
      aria-label={props.label}
      inputMode="decimal"
      placeholder="$"
      value={text ?? shown}
      onFocus={(e) => {
        cancel.current = false;
        setText(shown);
        e.target.select();
      }}
      onChange={(e) => setText(e.target.value)}
      onBlur={save}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur();
        if (e.key === 'Escape' && text !== null && text !== shown) {
          // Esc puts it back, and leaves the window open.
          e.preventDefault();
          cancel.current = true;
          e.currentTarget.blur();
        }
      }}
    />
  );
}

// ---------- the small windows ----------

function Card(props: { title: string; onSubmit(): void; onClose(): void; children: ReactNode; actions: ReactNode }) {
  useEscape(props.onClose);
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && props.onClose()}>
      <form
        className="modal supplier-modal supplier-card"
        role="dialog"
        aria-label={props.title}
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          props.onSubmit();
        }}
      >
        <div className="modal-title">{props.title}</div>
        {props.children}
        <div className="modal-actions">{props.actions}</div>
      </form>
    </div>
  );
}

function AboutSupplier(props: { supplier: Supplier | null; taken: readonly string[]; onSave(about: { name: string; phone: string; notes: string }): void; onClose(): void }) {
  const [name, setName] = useState(props.supplier?.name ?? '');
  const [phone, setPhone] = useState(props.supplier?.phone ?? '');
  const [notes, setNotes] = useState(props.supplier?.notes ?? '');
  const twice = props.taken.includes(name.trim().toLowerCase());
  const ok = name.trim() !== '' && !twice;
  return (
    <Card
      title={props.supplier ? `Edit ${props.supplier.name}` : 'Add a supplier'}
      onSubmit={() => ok && props.onSave({ name: name.trim(), phone: phone.trim(), notes: notes.trim() })}
      onClose={props.onClose}
      actions={
        <>
          <button type="button" className="tool" onClick={props.onClose}>
            Cancel
          </button>
          <button type="submit" className="tool go-button" disabled={!ok}>
            {props.supplier ? 'Save' : 'Add'}
          </button>
        </>
      }
    >
      <label className="supplier-name">
        <span>Name</span>
        <input value={name} autoFocus maxLength={80} placeholder="e.g. your local supply house" onChange={(e) => setName(e.target.value)} />
      </label>
      {twice && <p className="supplier-flag" role="alert">You already have a supplier with that name.</p>}
      <label className="supplier-name">
        <span>Phone</span>
        <input value={phone} maxLength={60} placeholder="if you like" onChange={(e) => setPhone(e.target.value)} />
      </label>
      <label className="supplier-name">
        <span>Notes</span>
        <input value={notes} maxLength={300} placeholder="who to ask for, your account number…" onChange={(e) => setNotes(e.target.value)} />
      </label>
    </Card>
  );
}

/** One cost, with how many it buys. */
function CostCard(props: { supplier: Supplier; buy: Buy; onSave(c: Cost | null): void; onClose(): void }) {
  const { buy: b } = props;
  const had = props.supplier.costs.find((c) => buyKey(c) === buyKey(b));
  const [price, setPrice] = useState(had?.price ?? NaN);
  const [per, setPer] = useState(had?.per ?? 1);
  const v = price > 0 && per > 0 ? costOf({ price, per }) : 0;
  const save = () => {
    if (!(v > 0)) return;
    // What their file calls it still holds if only the price changed.
    const same = had && had.per === per ? had.item : undefined;
    props.onSave({ tool: b.tool, path: b.path, price, per, on: Date.now(), ...(same ? { item: same } : {}) });
  };
  return (
    <Card
      title={`${b.name}, from ${props.supplier.name}`}
      onSubmit={save}
      onClose={props.onClose}
      actions={
        <>
          {had && (
            <button type="button" className="tool supplier-take-out" onClick={() => props.onSave(null)}>
              Take it out
            </button>
          )}
          <button type="button" className="tool" onClick={props.onClose}>
            Cancel
          </button>
          <button type="submit" className="tool go-button" disabled={!(v > 0)}>
            Save
          </button>
        </>
      }
    >
      {had?.item && <p className="we-dim">In their file: {had.item}</p>}
      <div className="supplier-cost-line">
        <label>
          <span>They charge ($)</span>
          <NumberBox value={price} canEmpty accept={(x) => x > 0} placeholder="e.g. 98.43" onChange={setPrice} onEnter={save} />
        </label>
        <label>
          <span>{b.unit === 'each' ? 'For how many?' : `For how much? (${b.unit})`}</span>
          <NumberBox value={per} canEmpty accept={(x) => x > 0} format={(x) => String(+x.toFixed(2))} onChange={setPer} onEnter={save} />
        </label>
      </div>
      <p>
        {v > 0 ? (
          <>
            That’s <strong>{each(v)}</strong> {b.unit === 'each' ? 'each' : `per ${b.unit}`}.
          </>
        ) : (
          <span className="we-dim">For a box or a roll, type what the whole thing costs and how much is in it.</span>
        )}
      </p>
    </Card>
  );
}
