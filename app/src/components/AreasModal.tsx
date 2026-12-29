import { useMemo, useState } from 'react';
import { MOST_FLOORS, MOST_UNITS, ownFloor, type AreaPrices, type Areas, type Place, type Unit } from '../areas';
import { newId } from '../pdf/projectStore';
import { useEscape } from '../useEscape';
import { AreaPriceTables } from './AreaPrices';
import NumberBox from './NumberBox';

/** "Unit A", then the first letter not taken. */
function nextUnit(units: readonly Unit[]): string {
  for (let n = 0; ; n++) {
    const name = `Unit ${n < 26 ? String.fromCharCode(65 + n) : n + 1}`;
    if (!units.some((u) => u.name.trim() === name)) return name;
  }
}

/** Floors that repeat, units that repeat, and what each of them costs. */
export default function AreasModal(props: {
  areas: Areas;
  onChange(a: Areas): void;
  /** Sheets with something measured on them. */
  sheets: readonly { page: number; label: string }[];
  /** Trades with something measured: their price, or null while it waits. */
  trades: readonly { id: string; name: string }[];
  trade: string;
  pricesOf(toolId: string): AreaPrices | null;
  /** How many measurements are in a unit now. */
  inUnit(unitId: string): number;
  /** Close this and draw a box round the unit on the plan. */
  onDraw(unitId: string): void;
  onClose(): void;
}) {
  const { areas: a, sheets } = props;
  useEscape(props.onClose);
  const [trade, setTrade] = useState(props.trades.some((t) => t.id === props.trade) ? props.trade : (props.trades[0]?.id ?? ''));
  const prices = useMemo(() => (trade ? props.pricesOf(trade) : null), [trade, props.pricesOf]);

  const floor = (page: number): Place =>
    a.floors.find((f) => f.id === ownFloor(page)) ?? { id: ownFloor(page), name: sheets.find((s) => s.page === page)?.label ?? '', times: 1 };
  const setFloor = (page: number, patch: Partial<Place>) => {
    const next = { ...floor(page), ...patch };
    props.onChange({ ...a, floors: [...a.floors.filter((f) => f.id !== next.id), next] });
  };
  const sameAs = (page: number, other: string) => {
    const all = { ...a.sheets };
    if (other) all[page] = other;
    else delete all[page];
    // Sheets that followed this one now follow what it follows.
    if (other) for (const [p, f] of Object.entries(all)) if (f === ownFloor(page)) all[Number(p)] = other;
    props.onChange({ ...a, sheets: all });
  };
  const setUnit = (u: Unit) => props.onChange({ ...a, units: a.units.map((x) => (x.id === u.id ? u : x)) });
  const size = (p: Place, set: (sf: number | undefined) => void) => (
    <NumberBox
      aria-label={`Size of ${p.name}, sq ft`}
      value={p.sf ?? NaN}
      placeholder="sq ft"
      format={(v) => v.toLocaleString('en-CA')}
      accept={(v) => v >= 0}
      onChange={(v) => set(v > 0 ? v : undefined)}
    />
  );
  const leaders = sheets.filter((s) => !a.sheets[s.page]);

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && props.onClose()}>
      <div className="modal areas-modal" role="dialog" aria-label="Floors and units">
        <div className="modal-title">Floors and units</div>
        <p>
          For a building that repeats. Measure a floor or an apartment once, then say how many there are: what’s on it counts
          that many times, in every trade.
        </p>

        <h3 className="prop-h">Floors</h3>
        {sheets.length === 0 ? (
          <p className="we-dim">Measure something first. Its sheets are listed here.</p>
        ) : (
          <table className="inv-table we-table" aria-label="Floors">
            <thead>
              <tr>
                <th>Sheet</th>
                <th>Same floor as</th>
                <th>Floor’s name</th>
                <th>How many like it</th>
                <th>Size of one</th>
              </tr>
            </thead>
            <tbody>
              {sheets.map((s) => {
                const follows = a.sheets[s.page];
                const f = floor(s.page);
                return (
                  <tr key={s.page}>
                    <td>{s.label}</td>
                    <td>
                      <select aria-label={`${s.label} is the same floor as`} value={follows ?? ''} onChange={(e) => sameAs(s.page, e.target.value)}>
                        <option value="">a floor of its own</option>
                        {leaders.filter((x) => x.page !== s.page).map((x) => (
                          <option key={x.page} value={ownFloor(x.page)}>
                            {x.label}
                          </option>
                        ))}
                      </select>
                    </td>
                    {follows ? (
                      <td colSpan={3} className="we-dim">
                        counted with it
                      </td>
                    ) : (
                      <>
                        <td>
                          <input aria-label={`Name of the floor on ${s.label}`} value={f.name} onChange={(e) => setFloor(s.page, { name: e.target.value })} />
                        </td>
                        <td>
                          <NumberBox
                            aria-label={`How many floors like ${s.label}`}
                            value={f.times}
                            accept={(v) => Number.isInteger(v) && v >= 0 && v <= MOST_FLOORS}
                            onChange={(times) => setFloor(s.page, { times })}
                          />
                        </td>
                        <td>{size(f, (sf) => setFloor(s.page, { sf }))}</td>
                      </>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
        <p className="we-dim">The power plan of a floor is the same floor as its floor plan. Put 0 to leave a floor out.</p>

        <h3 className="prop-h">Apartments and other units</h3>
        {a.units.length > 0 && (
          <table className="inv-table we-table" aria-label="Units">
            <thead>
              <tr>
                <th>Unit</th>
                <th>How many on a floor</th>
                <th>Size of one</th>
                <th>On the plan</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {a.units.map((u) => {
                const n = props.inUnit(u.id);
                return (
                  <tr key={u.id}>
                    <td>
                      <input aria-label={`Name of ${u.name}`} value={u.name} onChange={(e) => setUnit({ ...u, name: e.target.value })} />
                    </td>
                    <td>
                      <NumberBox
                        aria-label={`How many of ${u.name} on a floor`}
                        value={u.times}
                        accept={(v) => Number.isInteger(v) && v >= 0 && v <= MOST_UNITS}
                        onChange={(times) => setUnit({ ...u, times })}
                      />
                    </td>
                    <td>{size(u, (sf) => setUnit({ ...u, sf }))}</td>
                    <td>
                      <button className="unit-switch" onClick={() => props.onDraw(u.id)}>
                        {u.boxes.length ? 'Boxes…' : 'Draw a box around it…'}
                      </button>
                      <div className={n ? 'we-dim' : 'supplier-flag'}>{n ? `${n} measurement${n === 1 ? '' : 's'} in it` : 'nothing in it yet'}</div>
                    </td>
                    <td>
                      <button className="unit-switch" aria-label={`Remove ${u.name}`} onClick={() => props.onChange({ ...a, units: a.units.filter((x) => x.id !== u.id) })}>
                        Remove
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
        <button className="tool" onClick={() => props.onChange({ ...a, units: [...a.units, { id: newId(), name: nextUnit(a.units), times: 1, boxes: [] }] })}>
          + Add a unit
        </button>
        <p className="we-dim">
          Measure one of each layout only. If you measured all of them, leave it at 1 each. Halls and lobbies need no unit.
        </p>

        <h3 className="prop-h">Price by floor{a.units.length ? ' and unit' : ''}</h3>
        {props.trades.length > 1 && (
          <div className="supplier-tools" role="tablist" aria-label="Trades">
            {props.trades.map((t) => (
              <button key={t.id} role="tab" aria-selected={t.id === trade} className={`tool ${t.id === trade ? 'active' : ''}`} onClick={() => setTrade(t.id)}>
                {t.name}
              </button>
            ))}
          </div>
        )}
        {prices ? (
          <>
            <AreaPriceTables prices={prices} />
            <p className="we-dim">
              Before tax. Costs the job has once, like a permit, are shared over the floors, so the rows add up to your price.
              You can show this to the client: tick it on the client copy.
            </p>
          </>
        ) : (
          <p className="we-dim">{props.trades.length ? 'No price yet: this trade still needs prices from you.' : 'Nothing is priced yet.'}</p>
        )}

        <div className="modal-actions">
          <button className="tool go-button" onClick={props.onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
