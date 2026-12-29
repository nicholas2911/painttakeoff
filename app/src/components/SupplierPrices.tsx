import { useMemo, useRef, useState } from 'react';
import { newId } from '../pdf/projectStore';
import { fmtMoney } from '../money';
import { readSheetFile, SheetError, type Sheet } from '../sheetFile';
import {
  buyKey, changesFrom, guessColumns, headerRow, headerText, itemsOf, ItemSearch, loadSuppliers, perOf, perUnit, saveSuppliers,
  type Buy, type Columns, type Item, type Link, type Supplier,
} from '../suppliers';
import { useEscape } from '../useEscape';
import NumberBox from './NumberBox';

type Step = 'list' | 'columns' | 'match' | 'review';
const COLS: readonly (readonly [keyof Columns, string])[] = [
  ['code', 'Item code'],
  ['name', 'Description'],
  ['unit', 'Sold by'],
  ['price', 'Your price'],
];
/** $0.0985 a foot matters; $98.50 a box doesn't need more. */
const each = (x: number) => (x < 1 ? `$${x.toFixed(4).replace(/0{1,2}$/, '')}` : fmtMoney(x));
/** Every word of ours, or nearly: "GFCI receptacle" isn't any receptacle. */
const GOOD_MATCH = 0.7;

/**
 * Prices from a supplier's file. Once per supplier: say which column is
 * which and which of their items is which of yours. After that a new file
 * goes straight to the old and new prices, and nothing changes until the
 * user says so.
 */
export default function SupplierPrices(props: {
  buys: readonly Buy[];
  onUse(changes: readonly { tool: string; path: string; v: number }[]): void;
  onClose(): void;
}) {
  const { buys } = props;
  const [suppliers, setSuppliers] = useState(loadSuppliers);
  const [step, setStep] = useState<Step>('list');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [file, setFile] = useState('');
  const [sheets, setSheets] = useState<Sheet[]>([]);
  const [sheetAt, setSheetAt] = useState(0);
  const [who, setWho] = useState<Supplier | null>(null);
  const [tool, setTool] = useState('');
  const [off, setOff] = useState<ReadonlySet<string>>(new Set());
  const input = useRef<HTMLInputElement>(null);
  /** The supplier whose new file is being picked; null = a new supplier. */
  const forWho = useRef<Supplier | null>(null);
  useEscape(props.onClose);

  const rows = sheets[sheetAt]?.rows ?? [];
  const items = useMemo(() => (who && who.columns.price >= 0 ? itemsOf(rows, who.columns) : []), [rows, who]);
  const { changes, missing } = useMemo(() => changesFrom(who?.links ?? [], items, buys), [who?.links, items, buys]);

  const keep = (s: Supplier) => {
    const had = suppliers.some((x) => x.id === s.id);
    const next = had ? suppliers.map((x) => (x.id === s.id ? s : x)) : [...suppliers, s];
    setWho(s);
    setSuppliers(next);
    if (!saveSuppliers(next)) setError('The computer’s storage for this app is full, so this wasn’t saved.');
  };

  const toReview = (s: Supplier, list: readonly Item[]) => {
    const found = changesFrom(s.links, list, buys).changes;
    setOff(new Set(found.filter((c) => c.odd).map((c) => buyKey(c.buy))));
    setStep('review');
  };

  const open = async (f: File) => {
    setError('');
    setBusy(true);
    try {
      const all = await readSheetFile(f);
      // The sheet laid out like last time, else the one that looks most
      // like a price list.
      const known = forWho.current;
      const same = known ? all.findIndex((s) => known.header !== '' && headerText(s.rows) === known.header) : -1;
      const best = all.reduce((b, s, i) => {
        const size = (x: Sheet) => (headerRow(x.rows) >= 0 ? 1e6 : 0) + x.rows.length;
        return size(s) > size(all[b]) ? i : b;
      }, 0);
      const at = same >= 0 ? same : best;
      setSheets(all);
      setSheetAt(at);
      setFile(f.name);
      const s: Supplier = {
        ...(known ?? { id: newId(), name: '', links: [], on: 0 }),
        columns: same >= 0 && known ? known.columns : guessColumns(all[at].rows),
        header: headerText(all[at].rows),
        file: f.name,
      };
      setWho(s);
      if (same >= 0 && s.links.length) toReview(s, itemsOf(all[at].rows, s.columns));
      else setStep('columns');
    } catch (e) {
      setError(e instanceof SheetError ? e.message : 'The app couldn’t read that file. Try saving it as CSV.');
    }
    setBusy(false);
  };
  const pick = (s: Supplier | null) => {
    forWho.current = s;
    input.current?.click();
  };

  const [removing, setRemoving] = useState('');
  const remove = (s: Supplier) => {
    if (removing !== s.id) return setRemoving(s.id);
    const next = suppliers.filter((x) => x.id !== s.id);
    setSuppliers(next);
    saveSuppliers(next);
    setRemoving('');
  };

  const width = Math.min(12, Math.max(0, ...rows.slice(0, 30).map((r) => r.length)));
  const setCol = (col: number, role: string) => {
    if (!who) return;
    const c = { ...who.columns };
    for (const [k] of COLS) if (c[k] === col) c[k] = -1;
    if (role) c[role as keyof Columns] = col;
    setWho({ ...who, columns: c });
  };

  const used = changes.filter((c) => !off.has(buyKey(c.buy)) && c.price !== c.buy.price);
  const moved = changes.filter((c) => c.price !== c.buy.price);
  const use = () => {
    if (!who) return;
    props.onUse(used.map((c) => ({ tool: c.buy.tool, path: c.buy.path, v: c.price })));
    keep({ ...who, on: Date.now() });
    setStep('list');
  };

  const title = step === 'list' ? 'Supplier prices' : who?.name || 'New supplier';
  return (
    <div className="modal-backdrop">
      <div className={`modal supplier-modal${step === 'list' ? '' : ' wide'}`} role="dialog" aria-label="Supplier prices">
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
        <div className="modal-title">{title}</div>
        {error && <p className="we-note we-warn" role="alert">{error}</p>}

        {step === 'list' && (
          <>
            <p>
              Ask your supplier for your price list as an Excel or CSV file. The first time, you say which of their items are
              the ones you use. After that, a new file shows you the old and new price of each, and nothing changes until you
              say so.
            </p>
            {suppliers.map((s) => (
              <div className="supplier-row" key={s.id}>
                <div>
                  <strong>{s.name || 'No name'}</strong>
                  <div className="we-dim">
                    {s.links.length} item{s.links.length === 1 ? '' : 's'} matched
                    {s.on ? ` · prices last used ${new Date(s.on).toLocaleDateString('en-CA', { day: 'numeric', month: 'long', year: 'numeric' })}` : ' · prices not used yet'}
                  </div>
                </div>
                <button className="tool" disabled={busy} onClick={() => pick(s)}>
                  New price file…
                </button>
                <button className={`tool ${removing === s.id ? 'danger-button' : ''}`} onClick={() => remove(s)} onBlur={() => setRemoving('')} title="Forget this supplier and its matches. Your prices stay as they are.">
                  {removing === s.id ? 'Remove? Click again' : 'Remove'}
                </button>
              </div>
            ))}
            {buys.length === 0 && <p className="we-note we-warn">None of your tools uses materials with a price yet.</p>}
          </>
        )}

        {step === 'columns' && who && (
          <>
            <label className="supplier-name">
              Supplier’s name
              <input value={who.name} autoFocus placeholder="e.g. your local supply house" onChange={(e) => setWho({ ...who, name: e.target.value })} />
            </label>
            {sheets.length > 1 && (
              <label className="supplier-name">
                Which sheet has the prices?
                <select
                  value={sheetAt}
                  onChange={(e) => {
                    const at = Number(e.target.value);
                    setSheetAt(at);
                    setWho({ ...who, columns: guessColumns(sheets[at].rows), header: headerText(sheets[at].rows) });
                  }}
                >
                  {sheets.map((s, i) => (
                    <option key={s.name} value={i}>
                      {s.name} ({s.rows.length} rows)
                    </option>
                  ))}
                </select>
              </label>
            )}
            <p>Check what each column is. If there’s more than one price, pick the one you pay.</p>
            <div className="supplier-scroll">
              <table className="inv-table supplier-preview" aria-label="Columns">
                <thead>
                  <tr>
                    {Array.from({ length: width }, (_, c) => (
                      <th key={c}>
                        <select
                          aria-label={`Column ${c + 1}`}
                          className={COLS.some(([k]) => who.columns[k] === c) ? 'on' : ''}
                          value={COLS.find(([k]) => who.columns[k] === c)?.[0] ?? ''}
                          onChange={(e) => setCol(c, e.target.value)}
                        >
                          <option value="">Not used</option>
                          {COLS.map(([k, label]) => (
                            <option key={k} value={k}>
                              {label}
                            </option>
                          ))}
                        </select>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.slice(Math.max(0, headerRow(rows)), Math.max(0, headerRow(rows)) + 7).map((r, i) => (
                    <tr key={i}>
                      {Array.from({ length: width }, (_, c) => (
                        <td key={c}>{r[c] ?? ''}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="we-dim">
              {items.length ? `${items.length.toLocaleString('en-CA')} items with a price found in ${file}.` : 'Pick the column with your price, and the one with the description.'}
            </p>
          </>
        )}

        {step === 'match' && who && <Matches buys={buys} items={items} supplier={who} onChange={keep} tool={tool} onTool={setTool} />}

        {step === 'review' && who && (
          <>
            {moved.length === 0 ? (
              <p>{changes.length ? 'Every matched price is the same as the one you use now.' : 'None of your matched items are in this file.'}</p>
            ) : (
              <>
                <p>Nothing has changed yet. Untick any you don’t want. Bids you marked as sent keep the prices they went out with.</p>
                <div className="supplier-scroll">
                  <table className="inv-table we-table" aria-label="Price changes">
                    <thead>
                      <tr>
                        <th />
                        <th>You buy</th>
                        <th>Their item</th>
                        <th className="inv-right">Now</th>
                        <th className="inv-right">New</th>
                        <th className="inv-right">Change</th>
                      </tr>
                    </thead>
                    <tbody>
                      {moved.map((c) => {
                        const key = buyKey(c.buy);
                        return (
                          <tr key={key} className={c.odd ? 'supplier-odd' : ''}>
                            <td>
                              <input
                                type="checkbox"
                                aria-label={`Use the new price of ${c.buy.name}`}
                                checked={!off.has(key)}
                                onChange={(e) => {
                                  const next = new Set(off);
                                  if (e.target.checked) next.delete(key);
                                  else next.add(key);
                                  setOff(next);
                                }}
                              />
                            </td>
                            <td>
                              {c.buy.name} <span className="we-dim">{c.buy.toolName}</span>
                              {c.odd && <div className="supplier-flag">Big change. Check how many are in one, or that it’s the right item.</div>}
                            </td>
                            <td className="we-dim">
                              {c.item.name}
                              {c.per !== 1 && ` (${fmtMoney(c.item.price)} for ${+c.per.toFixed(2)} ${c.buy.unit === 'each' ? '' : c.buy.unit})`}
                            </td>
                            <td className="inv-right">{c.buy.price === null ? 'none yet' : each(c.buy.price)}</td>
                            <td className="inv-right">
                              <strong>{each(c.price)}</strong>
                              <span className="we-dim"> / {c.buy.unit}</span>
                            </td>
                            <td className="inv-right">{c.by === null ? 'new' : `${c.by > 0 ? '+' : '−'}${Math.abs(c.by * 100).toFixed(Math.abs(c.by) < 0.1 ? 1 : 0)}%`}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </>
            )}
            {missing.length > 0 && (
              <p className="we-note we-warn">
                Not in this file, so they keep your price: {missing.map((b) => b.name).join(', ')}.
              </p>
            )}
          </>
        )}

        <div className="modal-actions">
          <button className="tool" onClick={props.onClose}>
            Close
          </button>
          {step === 'list' && (
            <button className="tool go-button" disabled={busy || !buys.length} onClick={() => pick(null)}>
              {busy ? 'Reading the file…' : suppliers.length ? 'Add another supplier…' : 'Pick a price file…'}
            </button>
          )}
          {step === 'columns' && who && (
            <button
              className="tool go-button"
              disabled={!who.name.trim() || !items.length || who.columns.name < 0}
              onClick={() => {
                keep({ ...who, name: who.name.trim() });
                setStep('match');
              }}
            >
              Next: match your items
            </button>
          )}
          {step === 'match' && who && (
            <>
              <button className="tool" onClick={() => setStep('columns')}>
                Back
              </button>
              <button className="tool go-button" disabled={!who.links.length} onClick={() => toReview(who, items)}>
                {who.links.length ? `See the prices (${who.links.length} matched)` : 'See the prices'}
              </button>
            </>
          )}
          {step === 'review' && (
            <>
              <button className="tool" onClick={() => setStep('match')}>
                Match more items
              </button>
              <button className="tool go-button" disabled={!used.length} onClick={use}>
                Use {used.length === 1 ? 'this price' : used.length ? `these ${used.length} prices` : 'these prices'}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/** Our items down the side, the best of theirs beside each. A suggestion
 *  counts only once it's ticked. */
function Matches(props: { buys: readonly Buy[]; items: readonly Item[]; supplier: Supplier; onChange(s: Supplier): void; tool: string; onTool(id: string): void }) {
  const { buys, supplier: s } = props;
  const search = useMemo(() => new ItemSearch(props.items), [props.items]);
  const byCode = useMemo(() => new Map(props.items.map((i) => [i.code, i])), [props.items]);
  const tools = [...new Map(buys.map((b) => [b.tool, b.toolName]))];
  const tool = tools.some(([id]) => id === props.tool) ? props.tool : tools[0]?.[0];
  const shown = buys.filter((b) => b.tool === tool);
  const suggested = useMemo(
    () => new Map(shown.map((b) => [b.path, search.find(`${b.name} ${/^\d/.test(b.name) ? b.group : ''}`, 6)])),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `shown` follows the tool
    [tool, search, buys],
  );
  const links = new Map(s.links.map((l) => [buyKey(l), l]));
  const set = (b: Buy, l: Link | null) => props.onChange({ ...s, links: [...s.links.filter((x) => buyKey(x) !== buyKey(b)), ...(l ? [l] : [])] });
  return (
    <>
      <p>
        Tick the ones that are right. Skip anything you don’t buy here. It’s remembered, so you only do this once.
      </p>
      {tools.length > 1 && (
        <div className="supplier-tools" role="tablist" aria-label="Trades">
          {tools.map(([id, name]) => {
            const n = s.links.filter((l) => l.tool === id).length;
            return (
              <button key={id} role="tab" aria-selected={id === tool} className={`tool ${id === tool ? 'active' : ''}`} onClick={() => props.onTool(id)}>
                {name}
                {n > 0 && ` ✓${n}`}
              </button>
            );
          })}
        </div>
      )}
      <div className="supplier-scroll supplier-matches" key={tool}>
        {shown.map((b) => (
          <MatchRow
            key={b.path}
            buy={b}
            link={links.get(buyKey(b)) ?? null}
            linked={byCode.get(links.get(buyKey(b))?.code ?? '') ?? null}
            suggested={suggested.get(b.path) ?? []}
            search={search}
            onChange={(l) => set(b, l)}
          />
        ))}
      </div>
    </>
  );
}

function MatchRow(props: {
  buy: Buy;
  link: Link | null;
  linked: Item | null;
  suggested: { item: Item; score: number }[];
  search: ItemSearch;
  onChange(l: Link | null): void;
}) {
  const { buy, link } = props;
  const first = props.suggested[0] && props.suggested[0].score >= GOOD_MATCH ? props.suggested[0].item : null;
  const [item, setItem] = useState<Item | null>(props.linked ?? first);
  const [per, setPer] = useState<number | null>(link?.per ?? (item ? perOf(buy.unit, item, buy.name) : null));
  const [finding, setFinding] = useState(false);
  const [words, setWords] = useState('');
  const found = finding ? (words.trim() ? props.search.find(words, 12) : props.suggested) : [];
  const save = (i: Item, n: number) => props.onChange({ tool: buy.tool, path: buy.path, code: i.code, per: n });
  const choose = (i: Item) => {
    const n = perOf(buy.unit, i, buy.name);
    setItem(i);
    setPer(n);
    setFinding(false);
    // Picked by hand: that's a yes, once its size is known.
    if (n) save(i, n);
    else if (link) props.onChange(null);
  };
  return (
    <div
      className={`supplier-match${link ? ' on' : ''}`}
      data-path={buy.path}
      onKeyDown={(e) => {
        // Esc drops the search, not the whole window.
        if (e.key !== 'Escape' || !finding) return;
        e.preventDefault();
        e.stopPropagation();
        setFinding(false);
      }}
    >
      <div className="supplier-match-line">
        <input
          type="checkbox"
          aria-label={`${buy.name} is right`}
          checked={!!link}
          disabled={!item || !per}
          onChange={(e) => (e.target.checked && item && per ? save(item, per) : props.onChange(null))}
        />
        <div className="supplier-ours">
          <strong>{buy.name}</strong>
          <span className="we-dim"> {buy.unit === 'each' ? buy.group : `per ${buy.unit}`}</span>
        </div>
        <div className="supplier-theirs">
          {item ? (
            <>
              {item.name}
              <span className="we-dim">
                {' '}
                {item.code !== item.name && `${item.code} · `}
                {fmtMoney(item.price)}
                {item.unit && ` / ${item.unit}`}
              </span>
            </>
          ) : link ? (
            <span className="we-dim">Item {link.code} isn’t in this file</span>
          ) : (
            <span className="we-dim">Nothing that looks like it</span>
          )}{' '}
          <button className="unit-switch" onClick={() => setFinding(!finding)}>
            {finding ? 'Cancel' : item ? 'Pick another' : 'Find it'}
          </button>
        </div>
      </div>
      {item && (per === null || per !== 1 || buy.unit !== 'each') && (
        <div className="supplier-per">
          One {item.unit || 'of theirs'} is{' '}
          <NumberBox
            aria-label={`How many in one, ${buy.name}`}
            value={per ?? NaN}
            format={(v) => String(+v.toFixed(2))}
            accept={(v) => v > 0}
            placeholder="how many?"
            onChange={(v) => {
              setPer(v);
              if (link) save(item, v);
            }}
          />{' '}
          {buy.unit === 'each' ? 'of yours' : buy.unit}
          {per ? (
            <>
              {' '}
              = <strong>{each(perUnit(item.price, per))}</strong> {buy.unit === 'each' ? 'each' : `per ${buy.unit}`}
            </>
          ) : (
            <span className="supplier-flag"> The file doesn’t say. Type it, then tick.</span>
          )}
        </div>
      )}
      {finding && (
        <div className="supplier-find">
          <input autoFocus placeholder="Type a few words or the item code" aria-label={`Find ${buy.name}`} value={words} onChange={(e) => setWords(e.target.value)} />
          {found.map(({ item: i }) => (
            <button key={i.code} onClick={() => choose(i)}>
              {i.name} <span className="we-dim">{i.code !== i.name && `${i.code} · `}{fmtMoney(i.price)}{i.unit && ` / ${i.unit}`}</span>
            </button>
          ))}
          {words.trim() && !found.length && <p className="we-dim">Nothing with those words.</p>}
        </div>
      )}
    </div>
  );
}
