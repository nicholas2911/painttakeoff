/** Electrical's bits in the core list, Count card and right-click menu:
 *  the device a count stands for, the wire on a run, and a home run's
 *  breaker and circuits. */
import type { CountMeasurement, Measurement } from '../../../measure/measureStore';
import {
  breakerOf, circuitsOf, deviceOf, landsOnBreaker, SYSTEMS, tagsOf, wireOf, wireUseOf,
  type Device, type ElectricalJob, type TagPatch,
} from '../job';

/** Picked in the device list: make a new device for this count. */
export const NEW_DEVICE = '+new';

/** Every device by system, for a count. */
export function DevicePicker(props: { m: CountMeasurement; devices: readonly Device[]; onPick(id: string | null): void; className?: string }) {
  const { m, devices } = props;
  const value = tagsOf(m).device === 'none' ? 'none' : (deviceOf(m, devices)?.id ?? '');
  return (
    <select
      className={props.className}
      aria-label={`Device for ${m.label}`}
      value={value}
      onChange={(e) => props.onPick(e.target.value || null)}
    >
      <option value="">Pick a device…</option>
      {SYSTEMS.map(([id, name]) => {
        const list = devices.filter((d) => d.system === id);
        return (
          list.length > 0 && (
            <optgroup key={id} label={name}>
              {list.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.code} — {d.name || 'no name'}
                </option>
              ))}
            </optgroup>
          )
        );
      })}
      <option value={NEW_DEVICE}>+ New device…</option>
      <option value="none">Not electrical</option>
    </select>
  );
}

type RowProps = { m: Measurement; job: ElectricalJob; onDevice(id: string | null): void; onTag(t: TagPatch): void };

export function ElectricalRow(props: RowProps) {
  const { m, job } = props;
  if (m.kind === 'count') {
    const set = !!deviceOf(m, job.devices);
    return (
      <div className="mp-code-row ex-row" onClick={(e) => e.stopPropagation()}>
        <label>
          Device
          <DevicePicker m={m} devices={job.devices} onPick={props.onDevice} className={`mp-code el-device ${set ? 'set' : ''}`} />
        </label>
      </div>
    );
  }
  const use = wireUseOf(m);
  if (!use) return null;
  const fits = job.wires.filter((w) => w.use === use);
  const own = tagsOf(m);
  const wire = wireOf(m, job.wires);
  const value = own.wire === 'none' ? 'none' : own.wire && fits.some((w) => w.id === own.wire) ? own.wire : '';
  const usual = wire ? job.breakers.find((b) => b.id === wire.breaker) : undefined;
  const breaker = own.breaker === 'none' ? 'none' : own.breaker && job.breakers.some((b) => b.id === own.breaker) ? own.breaker : '';
  return (
    <div className="mp-code-row ex-row" onClick={(e) => e.stopPropagation()}>
      <label>
        Wire
        <select
          className={`mp-code ${value ? 'set' : ''}`}
          aria-label={`Wire for ${m.label}`}
          title={wire ? `${wire.code} ${wire.name}` : undefined}
          value={value}
          onChange={(e) => props.onTag({ wire: e.target.value })}
        >
          <option value="">{fits[0] ? `(${fits[0].code}) ${fits[0].name}` : '—'}</option>
          {fits.map((w) => (
            <option key={w.id} value={w.id}>
              {w.code} {w.name}
            </option>
          ))}
          <option value="none">None: leave it out</option>
        </select>
      </label>
      {wire && landsOnBreaker(m) && (
        <label>
          Breaker
          <select
            className={`mp-code ${breaker ? 'set' : ''}`}
            aria-label={`Breaker for ${m.label}`}
            value={breaker}
            onChange={(e) => props.onTag({ breaker: e.target.value })}
          >
            <option value="">({usual ? usual.name : 'none'})</option>
            {job.breakers.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name || 'no name'}
              </option>
            ))}
            <option value="none">None</option>
          </select>
        </label>
      )}
      {wire && m.kind === 'length' && m.purpose === 'homerun' && (
        <label title="Circuits drawn as one line: count the arrowheads or the circuit numbers beside it">
          Circuits
          <select
            className={`mp-code ${circuitsOf(m) > 1 ? 'set' : ''}`}
            aria-label={`Circuits in ${m.label}`}
            value={circuitsOf(m)}
            onChange={(e) => props.onTag({ circuits: Number(e.target.value) > 1 ? Number(e.target.value) : null })}
          >
            {[...new Set([1, 2, 3, 4, 5, 6, circuitsOf(m)])].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
      )}
    </div>
  );
}

export function JobBar(props: { job: ElectricalJob; untagged: number; onOpen(): void }) {
  return (
    <div className="mp-codes">
      <span>
        {props.job.devices.length} devices · {props.job.wires.length} wire types
        {props.untagged > 0 && <em className="el-todo"> · {props.untagged} to link</em>}
      </span>
      <button className="tool mp-codes-button" onClick={props.onOpen}>
        This job…
      </button>
    </div>
  );
}

export function ElectricalMenu(props: RowProps & { act(f: () => void): () => void; onClose?(): void }) {
  const { m, job, act } = props;
  if (m.kind === 'count')
    return (
      <>
        <div className="mm-label">Device</div>
        <DevicePicker m={m} devices={job.devices} className="mm-select" onPick={(id) => act(() => props.onDevice(id))()} />
      </>
    );
  const use = wireUseOf(m);
  if (!use) return null;
  const fits = job.wires.filter((w) => w.use === use);
  const own = tagsOf(m);
  const wire = wireOf(m, job.wires);
  const breaker = wire ? breakerOf(m, wire, job.breakers) : null;
  return (
    <>
      <div className="mm-label">Wire</div>
      <div className="mm-chips">
        {fits.map((w) => (
          <button key={w.id} className={wire?.id === w.id ? 'on' : ''} title={w.name} onClick={act(() => props.onTag({ wire: w.id }))}>
            {w.code}
          </button>
        ))}
        <button className={own.wire === 'none' ? 'on' : ''} title="Leave it out of the electrical job" onClick={act(() => props.onTag({ wire: 'none' }))}>
          None
        </button>
      </div>
      {wire && landsOnBreaker(m) && (
        <>
          <div className="mm-label">Breaker</div>
          <div className="mm-chips">
            {job.breakers.map((b) => (
              <button key={b.id} className={breaker?.id === b.id ? 'on' : ''} onClick={act(() => props.onTag({ breaker: b.id }))}>
                {b.name || 'no name'}
              </button>
            ))}
            <button className={!breaker ? 'on' : ''} onClick={act(() => props.onTag({ breaker: 'none' }))}>
              None
            </button>
          </div>
        </>
      )}
    </>
  );
}
