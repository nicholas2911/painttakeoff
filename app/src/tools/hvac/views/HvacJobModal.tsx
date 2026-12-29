import { Fragment, useEffect, useRef } from 'react';
import NumberBox from '../../../components/NumberBox';
import { PriceBox } from '../../shared/prices';
import { useEscape } from '../../../useEscape';
import { Heading, Select, two, Unit } from '../../shared/JobFields';
import FittingsTable from '../../shared/FittingsTable';
import { ductKey, ductName, type Takeoff } from '../estimate';
import { choiceName, DUCT_CHOICES, isDuct, METAL_CHOICES, PIPE_CHOICES, type HvacChoice, type PipeChoice } from '../choices';
import {
  CONDITIONS, CONNECTS, countable, DUCT_FITS, GROUPS, insulName, INSULS, newItem, newPipe, newRiser, noDuctFits, pipeFor,
  type Condition, type HvacJob, type Item, type PipeType, type Riser,
} from '../job';
import type { SizeUnit } from '../size';
import { SizeBox } from './HvacBits';

/** Short names, for the narrow risers table. */
const KINDS: readonly (readonly [HvacChoice, string])[] = [
  ['supplyduct', 'Supply duct'],
  ['returnduct', 'Return duct'],
  ['exhaustduct', 'Exhaust duct'],
  ['flexduct', 'Flex duct'],
  ['lineset', 'Refrigerant'],
  ['heatpipe', 'Heating pipe'],
  ['condensate', 'Condensate'],
];
const USES = PIPE_CHOICES.map((c) => [c, choiceName(c)] as const);

/**
 * This job's equipment and diffusers and how each is hooked up, the usual
 * duct sizes and insulation, the pipe, the risers a floor plan doesn't show,
 * and the rest the plan can't say.
 */
export default function HvacJobModal(props: {
  job: HvacJob;
  takeoff: Takeoff;
  /** How many of each item id the plan has, and runs of each pipe id. */
  usage: Record<string, number>;
  /** An item just made from the plan: its name is ready to type. */
  focusId: string | null;
  onChange(j: HvacJob): void;
  onClose(): void;
}) {
  const { job, usage } = props;
  useEscape(props.onClose);
  const set = (patch: Partial<HvacJob>) => props.onChange({ ...job, ...patch });
  const setItem = (id: string, patch: Partial<Item>) => set({ items: job.items.map((x) => (x.id === id ? { ...x, ...patch } : x)) });
  const setPipe = (id: string, patch: Partial<PipeType>) => set({ pipes: job.pipes.map((p) => (p.id === id ? { ...p, ...patch } : p)) });
  const setRiser = (id: string, patch: Partial<Riser>) => set({ risers: job.risers.map((r) => (r.id === id ? { ...r, ...patch } : r)) });

  const focusRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    focusRef.current?.scrollIntoView({ block: 'center' });
    focusRef.current?.focus();
  }, [props.focusId]);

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
  /** Pipes for a kind of run, the job's usual one first. */
  const pipesFor = (kind: PipeChoice) => {
    const usual = pipeFor(kind, '', job);
    return [
      ['', usual ? `(${usual.code})` : '—'] as const,
      ...job.pipes.filter((p) => p.use === kind).map((p) => [p.id, `${p.code} ${p.name}`] as const),
    ];
  };
  const byCount = job.fittingsBy === 'count';
  const setMore = (key: string, patch: Partial<ReturnType<typeof noDuctFits>>) =>
    set({ ductMore: { ...job.ductMore, [key]: { ...(job.ductMore[key] ?? noDuctFits()), ...patch } } });
  const dash = <span className="we-dim">—</span>;

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && props.onClose()}>
      <div className="modal paintcodes-modal walltypes-modal pl-job-modal" role="dialog" aria-label="This HVAC job">
        <div className="modal-title">
          This job <span className="pb-sub">what each symbol means, the usual duct, and what the plan can’t say</span>
        </div>

        <div className="fc-sub">Equipment, diffusers and dampers — one line per symbol; link counts to them in the Measurements list</div>
        <div className="job-scroll">
          <table className="pc-table wt-table fc-table job-table hv-table" aria-label="Items">
            <Heading
              cols={[
                ['Code'], ['Name'], ['Kind'], ['Price', 'Each'], ['Others buy', 'Someone else supplies it: only the parts, hookup and labour are priced'],
                ['Small parts', 'Boot, collar, venting, curb or wiring, each'], ['Hours', 'To set and connect one, without the duct and pipe runs'],
                ['Add', 'Ones that aren’t symbols on the plan'], ['On plan'], [''],
              ]}
            />
            <tbody>
              {job.items.map((x, i) => (
                <tr key={x.id}>
                  <td>
                    <input
                      className="pc-code"
                      aria-label="Code"
                      value={x.code}
                      onChange={(e) => setItem(x.id, { code: e.target.value })}
                      onBlur={() => !x.code.trim() && setItem(x.id, { code: `X-${i + 1}` })}
                    />
                  </td>
                  <td>
                    <input
                      ref={x.id === props.focusId ? focusRef : undefined}
                      aria-label="Name"
                      value={x.name}
                      placeholder="What it is"
                      onChange={(e) => setItem(x.id, { name: e.target.value })}
                    />
                  </td>
                  <td><Select label="Kind" value={x.group} options={GROUPS} onChange={(group) => setItem(x.id, { group })} /></td>
                  <td><Unit before="$">{own(`items/${x.id}/price`, 'Price', x.price, (price) => setItem(x.id, { price }))}</Unit></td>
                  <td className="fc-check">
                    <input type="checkbox" aria-label="Others buy it" checked={x.supplied} onChange={(e) => setItem(x.id, { supplied: e.target.checked })} />
                  </td>
                  <td><Unit before="$">{own(`items/${x.id}/parts`, 'Small parts', x.parts, (parts) => setItem(x.id, { parts }))}</Unit></td>
                  <td>{own(`items/${x.id}/hours`, 'Hours', x.hours, (hours) => setItem(x.id, { hours }))}</td>
                  <td>{num('Add', x.extra, (v) => setItem(x.id, { extra: Math.round(v) }))}</td>
                  <td className="pc-usage">{usage[x.id] ?? ''}</td>
                  {del(`Delete item ${x.code}`, usage[x.id] ? 'Counts linked to it stop being priced' : 'Delete', () => set({ items: job.items.filter((y) => y.id !== x.id) }))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <button className="tool" onClick={() => set({ items: [...job.items, newItem(job.items)] })}>
          + Add item
        </button>

        <div className="fc-sub">Hookups — the short round duct and the pipe at each one, added for you</div>
        <div className="job-scroll">
          <table className="pc-table wt-table fc-table job-table pl-hookups hv-table" aria-label="Hookups">
            <Heading
              cols={[
                ['Item'], ['Connects with', 'The round duct or flex that joins one to the main duct'], ['Size', 'How wide the round piece is across'],
                ['Length each', 'If you don’t trace the branches, put a whole branch here'], ['Pipe', 'Pipe that goes with each one'], ['Pipe each'],
              ]}
            />
            <tbody>
              {job.items.map((x) => (
                <tr key={x.id}>
                  <td className="pl-hook-name">
                    <strong>{x.code}</strong> {x.name}
                  </td>
                  <td><Select label="Connects with" value={x.connect} options={CONNECTS} onChange={(connect) => setItem(x.id, { connect })} /></td>
                  <td>
                    {x.connect === 'none' ? dash : (
                      <Unit after={job.sizeUnit === 'mm' ? 'mm' : 'in.'}>
                        <SizeBox label="Connection size" size={[x.connIn]} unit={job.sizeUnit} round onChange={(s) => s && setItem(x.id, { connIn: s[0] })} />
                      </Unit>
                    )}
                  </td>
                  <td>{x.connect === 'none' ? dash : <Unit after="ft">{num('Length each', x.connFt, (connFt) => setItem(x.id, { connFt }))}</Unit>}</td>
                  <td>
                    <Select
                      label="Pipe"
                      value={job.pipes.some((p) => p.id === x.pipe) ? x.pipe : 'none'}
                      options={[['none', 'None'], ...job.pipes.map((p) => [p.id, `${p.code} ${p.name}`] as const)]}
                      onChange={(id) => setItem(x.id, { pipe: id })}
                    />
                  </td>
                  <td>{job.pipes.some((p) => p.id === x.pipe) ? <Unit after="ft">{num('Pipe each', x.pipeFt, (pipeFt) => setItem(x.id, { pipeFt }))}</Unit> : dash}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="fc-sub">Pipe — pick one for each run in the list, or let runs use the usual one</div>
        <div className="job-scroll">
          <table className="pc-table wt-table fc-table job-table hv-table" aria-label="Pipe">
            <Heading
              cols={[
                ['Code'], ['Name'], ['For'], ['Price', 'Per ft. A line set’s covers both its lines'], ['Sold in', 'Length of one piece. 0 = by the foot, like a coil'],
                ['Fittings', 'Fittings and joints, as a share of the pipe’s cost'], ['Per hour', 'Feet installed by one worker, fittings and hangers included'], ['Runs'], [''],
              ]}
            />
            <tbody>
              {job.pipes.map((p, i) => (
                <tr key={p.id}>
                  <td>
                    <input
                      className="pc-code"
                      aria-label="Code"
                      value={p.code}
                      onChange={(e) => setPipe(p.id, { code: e.target.value })}
                      onBlur={() => !p.code.trim() && setPipe(p.id, { code: `P-${i + 1}` })}
                    />
                  </td>
                  <td><input aria-label="Name" value={p.name} placeholder="1 in. copper" onChange={(e) => setPipe(p.id, { name: e.target.value })} /></td>
                  <td><Select label="For" value={p.use} options={USES} onChange={(use) => setPipe(p.id, { use })} /></td>
                  <td><Unit before="$" after="/ft">{own(`pipes/${p.id}/price`, 'Price', p.price, (price) => setPipe(p.id, { price }))}</Unit></td>
                  <td><Unit after="ft">{num('Sold in', p.stockFt, (stockFt) => setPipe(p.id, { stockFt }))}</Unit></td>
                  <td>
                    {byCount && countable(p) ? <span className="we-dim">counted</span> : (
                      <Unit after="%">{own(`pipes/${p.id}/fittings`, 'Fittings', p.fittings * 100, (v) => setPipe(p.id, { fittings: v / 100 }))}</Unit>
                    )}
                  </td>
                  <td><Unit after="ft">{own(`pipes/${p.id}/ftHr`, 'Per hour', p.ftHr, (ftHr) => setPipe(p.id, { ftHr }), (x) => x > 0)}</Unit></td>
                  <td className="pc-usage">{usage[p.id] ?? ''}</td>
                  {del(`Delete pipe ${p.code}`, usage[p.id] ? 'Runs using it go back to the usual pipe' : 'Delete', () => set({ pipes: job.pipes.filter((x) => x.id !== p.id) }))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <button className="tool" onClick={() => set({ pipes: [...job.pipes, newPipe(job.pipes)] })}>
          + Add pipe
        </button>
        <div className="fc-sub fit-by">
            <label className="pb-field ex-pick" title="As a share of the pipe’s cost, or each elbow, tee and coupling on the plan">
              <span>Fittings</span>
              <Select
                label="Fittings"
                value={job.fittingsBy}
                options={[['share', 'As % of the duct and pipe'], ['count', 'Count each one']] as const}
                onChange={(fittingsBy) => set({ fittingsBy })}
              />
            </label>
        </div>
        {byCount && (
          <>
            <p className="pl-help">
              Counted from what’s traced: an elbow at every bend, two on a riser, and a branch for each item on metal duct. Type more, or fewer (−2), and the
              size changes the drawings show. How much duct each one is worth is in Rates.
            </p>
            {props.takeoff.ducts.length > 0 && (
              <div className="job-scroll">
                <table className="pc-table wt-table fc-table job-table fit-table" aria-label="Duct fittings">
                  <thead>
                    <tr>
                      <th>Duct</th>
                      {DUCT_FITS.map(([k, name]) => (
                        <Fragment key={k}>
                          {k !== 'change' && <th title="Counted from the plan">{name}</th>}
                          <th title={k === 'change' ? 'Where the duct gets smaller, or steps aside' : 'More than the plan shows, or fewer (−2)'}>{k === 'change' ? name : '+ or −'}</th>
                        </Fragment>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {props.takeoff.ducts.map((r) => {
                      const key = ductKey(r);
                      const more = job.ductMore[key] ?? noDuctFits();
                      return (
                        <tr key={key}>
                          <td className="pl-hook-name">
                            {ductName(r, job)}
                            {r.insul !== 'none' && <span className="we-dim"> {insulName(r.insul).toLowerCase()}</span>}
                          </td>
                          {DUCT_FITS.map(([k, name]) => (
                            <Fragment key={k}>
                              {k !== 'change' && <td className="fit-n">{r.fits[k]}</td>}
                              <td>
                                <NumberBox
                                  aria-label={`More ${name.toLowerCase()}, ${ductName(r, job)}`}
                                  value={more[k]}
                                  format={(v) => (v > 0 && k !== 'change' ? `+${v}` : String(v))}
                                  accept={(x) => Number.isInteger(x) && Math.abs(x) <= 10000 && (k !== 'change' || x >= 0)}
                                  onChange={(v) => setMore(key, { [k]: v })}
                                />
                              </td>
                            </Fragment>
                          ))}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            {props.takeoff.pipes.some((r) => countable(r.pipe)) && (
              <>
                <p className="pl-help">Pipe: an elbow and a tee where each item joins, and a coupling where full lengths meet. Line sets are bent, so they keep their share.</p>
                <FittingsTable rows={props.takeoff.pipes.filter((r) => countable(r.pipe))} onChange={setPipe} />
              </>
            )}
          </>
        )}

        <div className="pb-grid ex-grid pl-grid">
          <div className="pb-group">
            <div className="pb-group-title">Duct on this job</div>
            <label className="pb-field ex-pick">
              <span>Drawings give duct sizes in</span>
              <Select
                label="Duct sizes in"
                value={job.sizeUnit}
                options={[['in', 'Inches'], ['mm', 'Millimetres']] as const}
                onChange={(sizeUnit: SizeUnit) => set({ sizeUnit })}
              />
            </label>
            {DUCT_CHOICES.map((c) => (
              <label key={c} className="pb-field" title="For runs without a size of their own">
                <span>Usual size: {choiceName(c).toLowerCase()}</span>
                <SizeBox
                  label={`Usual size: ${choiceName(c)}`}
                  size={job.usualSize[c]}
                  unit={job.sizeUnit}
                  round={c === 'flexduct'}
                  onChange={(s) => s && set({ usualSize: { ...job.usualSize, [c]: s } })}
                />
              </label>
            ))}
            {METAL_CHOICES.map((c) => (
              <label key={c} className="pb-field ex-pick">
                <span>Insulation: {choiceName(c).toLowerCase()}</span>
                <Select label={`Insulation: ${choiceName(c)}`} value={job.insul[c]} options={INSULS} onChange={(v) => set({ insul: { ...job.insul, [c]: v } })} />
              </label>
            ))}
            {!byCount && <label className="pb-field" title="Elbows, tees and transitions. A plain warehouse needs less, a tight building with many turns more">
              <span>Fittings, on top of the straight duct (%)</span>
              {num('Duct fittings', job.fittings * 100, (v) => set({ fittings: v / 100 }), (x) => x <= 500)}
            </label>}
            <label className="pb-field ex-pick" title="House duct is the thin kind used inside a house: 30 gauge up to 14 in. wide, 28 when wider. Heavier is for higher pressure, or when the specification asks for it">
              <span>Metal thickness</span>
              <Select
                label="Metal thickness"
                value={String(job.heavier) as '-1' | '0' | '1' | '2'}
                options={[['0', 'As in Rates'], ['-1', 'House duct: 30 and 28 gauge'], ['1', 'One gauge heavier'], ['2', 'Two gauges heavier']] as const}
                onChange={(v) => set({ heavier: Number(v) })}
              />
            </label>
            <label className="pb-field ex-pick">
              <span>Duct is</span>
              <Select
                label="Duct is"
                value={job.make}
                options={[['buy', 'Bought ready-made'], ['shop', 'Made in our shop']] as const}
                onChange={(make) => set({ make })}
              />
            </label>
          </div>
          <div className="pb-group pl-risers hv-risers">
            <div className="pb-group-title">Risers</div>
            <p className="pl-help">Duct and pipe that goes straight up between floors or to the roof: a floor plan doesn’t show its length.</p>
            {job.risers.length > 0 && (
              <table className="pc-table wt-table fc-table job-table" aria-label="Risers">
                <Heading cols={[['What'], ['Size or pipe'], ['Height'], ['How many'], ['']]} />
                <tbody>
                  {job.risers.map((r) => (
                    <tr key={r.id}>
                      <td><Select label="What" value={r.kind} options={KINDS} onChange={(kind: HvacChoice) => setRiser(r.id, { kind, size: null, pipe: '' })} /></td>
                      <td>
                        {isDuct(r.kind) ? (
                          <SizeBox label="Riser size" size={r.size} unit={job.sizeUnit} usual={job.usualSize[r.kind]} round={r.kind === 'flexduct'} onChange={(size) => setRiser(r.id, { size })} />
                        ) : (
                          <Select
                            label="Riser pipe"
                            value={job.pipes.some((p) => p.id === r.pipe && p.use === r.kind) ? r.pipe : ''}
                            options={pipesFor(r.kind)}
                            onChange={(id) => setRiser(r.id, { pipe: id })}
                          />
                        )}
                      </td>
                      <td><Unit after="ft">{num('Riser height', r.ft, (ft) => setRiser(r.id, { ft }))}</Unit></td>
                      <td>{num('How many', r.qty, (v) => setRiser(r.id, { qty: Math.round(v) }))}</td>
                      {del('Delete riser', 'Delete', () => set({ risers: job.risers.filter((x) => x.id !== r.id) }))}
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            <button className="tool" onClick={() => set({ risers: [...job.risers, newRiser()] })}>
              + Add riser
            </button>
            <div className="pb-group-title ex-gap">Usual pipe</div>
            {PIPE_CHOICES.map((c) => (
              <label key={c} className="pb-field ex-pick">
                <span>{choiceName(c)}</span>
                <Select
                  label={`Usual pipe: ${choiceName(c)}`}
                  value={pipeFor(c, '', job)?.id ?? ''}
                  options={job.pipes.some((p) => p.use === c) ? pipesFor(c).slice(1) : [['', 'None in the list']]}
                  onChange={(id) => set({ usualPipe: { ...job.usualPipe, [c]: id } })}
                />
              </label>
            ))}
          </div>
          <div className="pb-group">
            <div className="pb-group-title">Building</div>
            <label className="pb-field ex-pick">
              <span>Working conditions</span>
              <Select label="Working conditions" value={job.condition} options={CONDITIONS} onChange={(condition: Condition) => set({ condition })} />
            </label>
            <label className="pb-field ex-pick" title="Line sets are already insulated">
              <span>Insulate heating and chilled water pipe</span>
              <Select
                label="Insulate pipe"
                value={job.insulatePipe ? 'yes' : 'no'}
                options={[['no', 'No'], ['yes', 'Yes']] as const}
                onChange={(v) => set({ insulatePipe: v === 'yes' })}
              />
            </label>
            <label className="pb-field ex-pick" title="Priced for each diffuser and grille, in Rates">
              <span>Testing and balancing</span>
              <Select
                label="Testing and balancing"
                value={job.balance ? 'in' : 'out'}
                options={[['out', 'Not in this price'], ['in', 'In this price']] as const}
                onChange={(v) => set({ balance: v === 'in' })}
              />
            </label>
            <div className="pb-group-title ex-gap">Costs for this job ($)</div>
            <label className="pb-field">
              <span>Crane and lifts</span>
              {num('Crane and lifts', job.crane, (crane) => set({ crane }))}
            </label>
            <label className="pb-field">
              <span>Permit and inspection</span>
              {num('Permit and inspection', job.permit, (permit) => set({ permit }))}
            </label>
            <label className="pb-field" title="Controls contractor, core drilling, disposal, start-up…">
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
