import { useEffect, useRef } from 'react';
import NumberBox from '../../../components/NumberBox';
import { PriceBox } from '../../shared/prices';
import { useEscape } from '../../../useEscape';
import { Heading, MaybeNumber, Select, two, Unit } from '../../shared/JobFields';
import {
  BOXES, CONDITIONS, newBreaker, newDevice, newWire, SYSTEMS, WIRE_USES,
  type Breaker, type Condition, type Device, type ElectricalJob, type WireType,
} from '../job';

/**
 * This job's devices, wire and breakers, and what the plan can't say: how
 * high things sit, how hard the building is to work in, the permit.
 */
export default function ElectricalJobModal(props: {
  job: ElectricalJob;
  /** How many of each device id the plan has, and runs of each wire id. */
  usage: Record<string, number>;
  /** A device just made from the plan: its name is ready to type. */
  focusId: string | null;
  onChange(j: ElectricalJob): void;
  onClose(): void;
}) {
  const { job, usage } = props;
  useEscape(props.onClose);
  const set = (patch: Partial<ElectricalJob>) => props.onChange({ ...job, ...patch });
  const setDevice = (id: string, patch: Partial<Device>) => set({ devices: job.devices.map((d) => (d.id === id ? { ...d, ...patch } : d)) });
  const setWire = (id: string, patch: Partial<WireType>) => set({ wires: job.wires.map((w) => (w.id === id ? { ...w, ...patch } : w)) });
  const setBreaker = (id: string, patch: Partial<Breaker>) => set({ breakers: job.breakers.map((b) => (b.id === id ? { ...b, ...patch } : b)) });

  const focusRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    focusRef.current?.scrollIntoView({ block: 'center' });
    focusRef.current?.focus();
  }, [props.focusId]);

  const branchOrLow = job.wires.filter((w) => w.use !== 'feeder');
  const breakerOptions = [['', 'None'] as const, ...job.breakers.map((b) => [b.id, b.name || 'no name'] as const)];
  const del = (label: string, title: string, onClick: () => void) => (
    <td>
      <button className="pc-delete" aria-label={label} title={title} onClick={onClick}>
        ×
      </button>
    </td>
  );
  const num = (label: string, value: number, onChange: (v: number) => void, accept: (x: number) => boolean = () => true) => (
    <NumberBox aria-label={label} value={value} format={two} accept={accept} onChange={onChange} />
  );
  /** One of the user's own prices: empty until they've typed it. */
  const own = (path: string, label: string, value: number, onChange: (v: number) => void, accept: (x: number) => boolean = () => true) => (
    <PriceBox path={path} aria-label={label} value={value} format={two} accept={accept} onChange={onChange} />
  );

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && props.onClose()}>
      <div className="modal paintcodes-modal walltypes-modal el-job-modal" role="dialog" aria-label="This electrical job">
        <div className="modal-title">
          This job <span className="pb-sub">what each symbol means, the wire, and what the plan can’t say</span>
        </div>

        <div className="fc-sub">Devices — one line per symbol; link counts to them in the Measurements list</div>
        <div className="job-scroll">
          <table className="pc-table wt-table fc-table job-table" aria-label="Devices">
            <Heading cols={[
              ['Code'], ['Name'], ['System'], ['Price', 'Each, with its plate'], ['Others buy', 'Someone else supplies it: only the box, parts and labour are priced'],
              ['Box'], ['Hours', 'To rough in and finish one, without the wiring runs'], ['Height', 'Off the floor, in inches. Empty = on the ceiling'],
              ['Drops', 'Cables down to it: 2 = in and on to the next, 1 = end of its run'], ['Drop wire'], ['Add', 'Ones that aren’t symbols on the plan'], ['On plan'], [''],
            ]} />
            <tbody>
              {job.devices.map((d, i) => (
                <tr key={d.id}>
                  <td>
                    <input
                      className="pc-code"
                      aria-label="Code"
                      value={d.code}
                      onChange={(e) => setDevice(d.id, { code: e.target.value })}
                      onBlur={() => !d.code.trim() && setDevice(d.id, { code: `E-${i + 1}` })}
                    />
                  </td>
                  <td>
                    <input
                      ref={d.id === props.focusId ? focusRef : undefined}
                      aria-label="Name"
                      value={d.name}
                      placeholder="What it is"
                      onChange={(e) => setDevice(d.id, { name: e.target.value })}
                    />
                  </td>
                  <td><Select label="System" value={d.system} options={SYSTEMS} onChange={(system) => setDevice(d.id, { system })} /></td>
                  <td><Unit before="$">{own(`devices/${d.id}/price`, 'Price', d.price, (price) => setDevice(d.id, { price }))}</Unit></td>
                  <td className="fc-check">
                    <input type="checkbox" aria-label="Others buy it" checked={d.supplied} onChange={(e) => setDevice(d.id, { supplied: e.target.checked })} />
                  </td>
                  <td><Select label="Box" value={d.box} options={BOXES} onChange={(box) => setDevice(d.id, { box })} /></td>
                  <td>{own(`devices/${d.id}/hours`, 'Hours', d.hours, (hours) => setDevice(d.id, { hours }))}</td>
                  <td>
                    <Unit after="in.">
                      <MaybeNumber label="Height" value={d.mountIn} empty="ceiling" onChange={(mountIn) => setDevice(d.id, { mountIn })} />
                    </Unit>
                  </td>
                  <td>
                    <Select
                      label="Drops"
                      value={String(d.drops) as '0' | '1' | '2'}
                      options={[['2', '2'], ['1', '1'], ['0', 'none']]}
                      onChange={(v) => setDevice(d.id, { drops: Number(v) as 0 | 1 | 2 })}
                    />
                  </td>
                  <td>
                    <Select
                      label="Drop wire"
                      value={branchOrLow.some((w) => w.id === d.wire) ? d.wire : ''}
                      options={[['', 'Usual'], ...branchOrLow.map((w) => [w.id, `${w.code} ${w.name}`] as const)]}
                      onChange={(wire) => setDevice(d.id, { wire })}
                    />
                  </td>
                  <td>{num('Add', d.extra, (v) => setDevice(d.id, { extra: Math.round(v) }))}</td>
                  <td className="pc-usage">{usage[d.id] ?? ''}</td>
                  {del(`Delete device ${d.code}`, usage[d.id] ? 'Counts linked to it stop being priced' : 'Delete', () => set({ devices: job.devices.filter((x) => x.id !== d.id) }))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <button className="tool" onClick={() => set({ devices: [...job.devices, newDevice(job.devices)] })}>
          + Add device
        </button>

        <div className="fc-sub">Wire — runs with none picked in the list use the first one for their kind of run</div>
        <div className="job-scroll">
          <table className="pc-table wt-table fc-table job-table" aria-label="Wire">
            <Heading cols={[
              ['Code'], ['Name'], ['For'], ['Type'], ['Price', 'Per ft of cable, or of empty pipe'], ['Wires in pipe', 'For one circuit, ground included, and the price of each per ft'],
              ['Per hour', 'Feet installed by one worker (pipe: without the wire)'], ['Average per device', 'Ft of this wire per device, drops and home run included, instead of tracing it. Empty = as traced'],
              ['Breaker', 'What its home runs land on'], ['Runs'], [''],
            ]} />
            <tbody>
              {job.wires.map((w, i) => (
                <tr key={w.id}>
                  <td>
                    <input
                      className="pc-code"
                      aria-label="Code"
                      value={w.code}
                      onChange={(e) => setWire(w.id, { code: e.target.value })}
                      onBlur={() => !w.code.trim() && setWire(w.id, { code: `W-${i + 1}` })}
                    />
                  </td>
                  <td><input aria-label="Name" value={w.name} placeholder="14/2 NMD90" onChange={(e) => setWire(w.id, { name: e.target.value })} /></td>
                  <td><Select label="For" value={w.use} options={WIRE_USES} onChange={(use) => setWire(w.id, { use })} /></td>
                  <td><Select label="Type" value={w.kind} options={[['cable', 'Cable'], ['pipe', 'Pipe']]} onChange={(kind) => setWire(w.id, { kind })} /></td>
                  <td><Unit before="$" after="/ft">{own(`wires/${w.id}/price`, 'Price', w.price, (price) => setWire(w.id, { price }))}</Unit></td>
                  <td>
                    {w.kind === 'pipe' ? (
                      <Unit after="/ft">
                        {num('Wires', w.wires, (v) => setWire(w.id, { wires: Math.round(v) }), (x) => x >= 1 && x <= 20)}
                        <span>× $</span>
                        {own(`wires/${w.id}/wirePrice`, 'Wire price', w.wirePrice, (wirePrice) => setWire(w.id, { wirePrice }))}
                      </Unit>
                    ) : (
                      <span className="we-dim">—</span>
                    )}
                  </td>
                  <td><Unit after="ft">{own(`wires/${w.id}/ftHr`, 'Per hour', w.ftHr, (ftHr) => setWire(w.id, { ftHr }), (x) => x > 0)}</Unit></td>
                  <td>
                    <Unit after="ft">
                      <MaybeNumber label="Average per device" value={w.avgFt} empty="traced" onChange={(avgFt) => setWire(w.id, { avgFt })} />
                    </Unit>
                  </td>
                  <td>
                    {w.use === 'low' ? (
                      <span className="we-dim">—</span>
                    ) : (
                      <Select label="Breaker" value={job.breakers.some((b) => b.id === w.breaker) ? w.breaker : ''} options={breakerOptions} onChange={(breaker) => setWire(w.id, { breaker })} />
                    )}
                  </td>
                  <td className="pc-usage">{usage[w.id] ?? ''}</td>
                  {del(`Delete wire ${w.code}`, usage[w.id] ? 'Runs using it go back to the first one that fits' : 'Delete', () => set({ wires: job.wires.filter((x) => x.id !== w.id) }))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <button className="tool" onClick={() => set({ wires: [...job.wires, newWire(job.wires)] })}>
          + Add wire
        </button>

        <div className="pb-grid ex-grid el-grid">
          <div className="pb-group el-breakers">
            <div className="pb-group-title">Breakers</div>
            <table className="pc-table wt-table fc-table job-table" aria-label="Breakers">
              <Heading cols={[['Name'], ['Price'], ['Spaces', 'Spaces it takes in the panel'], ['Add', 'Besides the ones on home runs: spares, or circuits you didn’t trace'], ['']]} />
              <tbody>
                {job.breakers.map((b) => (
                  <tr key={b.id}>
                    <td><input aria-label="Name" value={b.name} placeholder="20 A" onChange={(e) => setBreaker(b.id, { name: e.target.value })} /></td>
                    <td><Unit before="$">{own(`breakers/${b.id}/price`, 'Price', b.price, (price) => setBreaker(b.id, { price }))}</Unit></td>
                    <td>
                      <Select
                        label="Spaces"
                        value={String(b.poles) as '1' | '2' | '3'}
                        options={[['1', '1'], ['2', '2'], ['3', '3']]}
                        onChange={(v) => setBreaker(b.id, { poles: Number(v) as 1 | 2 | 3 })}
                      />
                    </td>
                    <td>{num('Add', b.extra, (v) => setBreaker(b.id, { extra: Math.round(v) }))}</td>
                    {del(`Delete breaker ${b.name}`, 'Delete', () => set({ breakers: job.breakers.filter((x) => x.id !== b.id) }))}
                  </tr>
                ))}
              </tbody>
            </table>
            <button className="tool" onClick={() => set({ breakers: [...job.breakers, newBreaker()] })}>
              + Add breaker
            </button>
          </div>
          <div className="pb-group">
            <div className="pb-group-title">Building</div>
            <label className="pb-field ex-pick">
              <span>Working conditions</span>
              <Select label="Working conditions" value={job.condition} options={CONDITIONS} onChange={(condition: Condition) => set({ condition })} />
            </label>
            <label className="pb-field" title="Added to every drop. The ceiling height is the one in the Measurements list.">
              <span>Wiring runs above the ceiling by (ft)</span>
              {num('Wiring above the ceiling', job.aboveFt, (aboveFt) => set({ aboveFt }), (x) => x <= 100)}
            </label>
            <label className="pb-field">
              <span>Panel height off the floor (ft)</span>
              {num('Panel height', job.panelFt, (panelFt) => set({ panelFt }), (x) => x <= 50)}
            </label>
            <div className="pb-group-title ex-gap">Costs for this job ($)</div>
            <label className="pb-field">
              <span>Permit and inspection</span>
              {num('Permit and inspection', job.permit, (permit) => set({ permit }))}
            </label>
            <label className="pb-field" title="Lift rental, travel, disposal…">
              <span>Other costs</span>
              {num('Other costs', job.other, (other) => set({ other }))}
            </label>
          </div>
        </div>

        <div className="modal-actions">
          <button className="tool go-button" onClick={props.onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
