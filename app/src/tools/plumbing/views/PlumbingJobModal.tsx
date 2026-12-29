import { useEffect, useRef } from 'react';
import NumberBox from '../../../components/NumberBox';
import { PriceBox } from '../../shared/prices';
import { useEscape } from '../../../useEscape';
import { Heading, MaybeNumber, Select, two, Unit } from '../../shared/JobFields';
import FittingsTable from '../../shared/FittingsTable';
import type { Takeoff } from '../estimate';
import { PLUMBING_CHOICES, type PlumbingChoice } from '../choices';
import {
  CONDITIONS, GROUPS, newFixture, newPipe, newRiser, PIPE_USES, pipeFor, RUN_USE, WATER_LINES,
  isDrainPipe, type Condition, type Fixture, type Insulate, type PipeType, type PlumbingJob, type Riser,
} from '../job';

const KINDS = PLUMBING_CHOICES.map((c) => [c.id, c.label] as const);

/**
 * This job's fixtures and how each is hooked up, its pipe, the risers a
 * floor plan doesn't show, and the rest the plan can't say.
 */
export default function PlumbingJobModal(props: {
  job: PlumbingJob;
  takeoff: Takeoff;
  /** How many of each fixture id the plan has, and runs of each pipe id. */
  usage: Record<string, number>;
  /** A fixture just made from the plan: its name is ready to type. */
  focusId: string | null;
  onChange(j: PlumbingJob): void;
  onClose(): void;
}) {
  const { job, usage } = props;
  useEscape(props.onClose);
  const set = (patch: Partial<PlumbingJob>) => props.onChange({ ...job, ...patch });
  const setFixture = (id: string, patch: Partial<Fixture>) => set({ fixtures: job.fixtures.map((f) => (f.id === id ? { ...f, ...patch } : f)) });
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
  const pipesFor = (kind: PlumbingChoice, also?: PipeType['use']) => {
    const usual = pipeFor(kind, '', job);
    return [
      ['', usual ? `(${usual.code})` : '—'] as const,
      ...job.pipes.filter((p) => p.use === RUN_USE[kind] || p.use === also).map((p) => [p.id, `${p.code} ${p.name}`] as const),
    ];
  };
  /** A hookup's pipe; one whose pipe was deleted shows the usual. */
  const hookup = (label: string, value: string, kind: PlumbingChoice, onChange: (v: string) => void, also?: PipeType['use']) => {
    const options = [...pipesFor(kind, also), ['none', 'None'] as const];
    return <Select label={label} value={options.some(([v]) => v === value) ? value : ''} options={options} onChange={onChange} />;
  };
  const byCount = job.fittingsBy === 'count';
  const dash = <span className="we-dim">—</span>;

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && props.onClose()}>
      <div className="modal paintcodes-modal walltypes-modal pl-job-modal" role="dialog" aria-label="This plumbing job">
        <div className="modal-title">
          This job <span className="pb-sub">what each symbol means, the pipe, and what the plan can’t say</span>
        </div>

        <div className="fc-sub">Fixtures — one line per symbol; link counts to them in the Measurements list</div>
        <div className="job-scroll">
          <table className="pc-table wt-table fc-table job-table" aria-label="Fixtures">
            <Heading
              cols={[
                ['Code'], ['Name'], ['Kind'], ['Price', 'Each, with its faucet or trim'], ['Others buy', 'Someone else supplies it: only the parts, pipe and labour are priced'],
                ['Small parts', 'Stops, supply lines, trap, flange or box, each'], ['Rough-in hours', 'Each, without the pipe runs'], ['Finish hours', 'To set and connect one'],
                ['Add', 'Ones that aren’t symbols on the plan'], ['On plan'], [''],
              ]}
            />
            <tbody>
              {job.fixtures.map((f, i) => (
                <tr key={f.id}>
                  <td>
                    <input
                      className="pc-code"
                      aria-label="Code"
                      value={f.code}
                      onChange={(e) => setFixture(f.id, { code: e.target.value })}
                      onBlur={() => !f.code.trim() && setFixture(f.id, { code: `F-${i + 1}` })}
                    />
                  </td>
                  <td>
                    <input
                      ref={f.id === props.focusId ? focusRef : undefined}
                      aria-label="Name"
                      value={f.name}
                      placeholder="What it is"
                      onChange={(e) => setFixture(f.id, { name: e.target.value })}
                    />
                  </td>
                  <td><Select label="Kind" value={f.group} options={GROUPS} onChange={(group) => setFixture(f.id, { group })} /></td>
                  <td><Unit before="$">{own(`fixtures/${f.id}/price`, 'Price', f.price, (price) => setFixture(f.id, { price }))}</Unit></td>
                  <td className="fc-check">
                    <input type="checkbox" aria-label="Others buy it" checked={f.supplied} onChange={(e) => setFixture(f.id, { supplied: e.target.checked })} />
                  </td>
                  <td><Unit before="$">{own(`fixtures/${f.id}/parts`, 'Small parts', f.parts, (parts) => setFixture(f.id, { parts }))}</Unit></td>
                  <td>{own(`fixtures/${f.id}/roughHours`, 'Hours', f.roughHours, (roughHours) => setFixture(f.id, { roughHours }))}</td>
                  <td>{own(`fixtures/${f.id}/finishHours`, 'Finish hours', f.finishHours, (finishHours) => setFixture(f.id, { finishHours }))}</td>
                  <td>{num('Add', f.extra, (v) => setFixture(f.id, { extra: Math.round(v) }))}</td>
                  <td className="pc-usage">{usage[f.id] ?? ''}</td>
                  {del(`Delete fixture ${f.code}`, usage[f.id] ? 'Counts linked to it stop being priced' : 'Delete', () => set({ fixtures: job.fixtures.filter((x) => x.id !== f.id) }))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <button className="tool" onClick={() => set({ fixtures: [...job.fixtures, newFixture(job.fixtures)] })}>
          + Add fixture
        </button>

        <div className="fc-sub">Hookups — the pipe up and down to each fixture, added for you</div>
        <div className="job-scroll">
          <table className="pc-table wt-table fc-table job-table pl-hookups" aria-label="Hookups">
            <Heading
              cols={[
                ['Fixture'], ['Water'], ['Water pipe', 'In brackets: the usual pipe, picked below'], ['Water height', 'Where water or gas connects, off the floor'],
                ['Drain'], ['Drain height', 'Where the drain leaves the wall or fixture, off the floor. 0 = in the floor'],
                ['Vent', 'Goes from the drain up to above the ceiling. When fixtures share one vent, set None on the others'], ['Gas'],
              ]}
            />
            <tbody>
              {job.fixtures.map((f) => (
                <tr key={f.id}>
                  <td className="pl-hook-name">
                    <strong>{f.code}</strong> {f.name}
                  </td>
                  <td><Select label="Water" value={f.water} options={WATER_LINES} onChange={(water) => setFixture(f.id, { water })} /></td>
                  <td>
                    {f.water === 'none' ? dash : (
                      <Select
                        label="Water pipe"
                        value={job.pipes.some((p) => p.id === f.waterPipe && p.use === 'water') ? f.waterPipe : ''}
                        options={pipesFor('coldwater')}
                        onChange={(waterPipe) => setFixture(f.id, { waterPipe })}
                      />
                    )}
                  </td>
                  <td>
                    {f.water === 'none' && f.gas === 'none' ? dash : <Unit after="in.">{num('Water height', f.waterIn, (waterIn) => setFixture(f.id, { waterIn }))}</Unit>}
                  </td>
                  <td>{hookup('Drain', f.drain, 'drain', (drain) => setFixture(f.id, { drain }), 'buried')}</td>
                  <td>
                    {f.drain === 'none' && f.vent === 'none' ? dash : <Unit after="in.">{num('Drain height', f.drainIn, (drainIn) => setFixture(f.id, { drainIn }))}</Unit>}
                  </td>
                  <td>{hookup('Vent', f.vent, 'vent', (vent) => setFixture(f.id, { vent }))}</td>
                  <td>{hookup('Gas', f.gas, 'gaspipe', (gas) => setFixture(f.id, { gas }))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="fc-sub">Pipe — pick one for each run in the list, or let runs use the usual one</div>
        <div className="job-scroll">
          <table className="pc-table wt-table fc-table job-table" aria-label="Pipe">
            <Heading
              cols={[
                ['Code'], ['Name'], ['For'], ['Price', 'Per ft'], ['Sold in', 'Length of one piece. 0 = by the foot, like a coil'], ...(byCount ? [] : [['Fittings', 'Fittings, glue and joints, as a share of the pipe’s cost'] as const]),
                ['Per hour', 'Feet installed by one worker, fittings and hangers included'],
                ['Average per hookup', 'Ft of this pipe for each fixture connection, instead of tracing it. Hot and cold are one each. Empty = as traced'], ['Runs'], [''],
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
                  <td><input aria-label="Name" value={p.name} placeholder="½ in. PEX" onChange={(e) => setPipe(p.id, { name: e.target.value })} /></td>
                  <td><Select label="For" value={p.use} options={PIPE_USES} onChange={(use) => setPipe(p.id, { use })} /></td>
                  <td><Unit before="$" after="/ft">{own(`pipes/${p.id}/price`, 'Price', p.price, (price) => setPipe(p.id, { price }))}</Unit></td>
                  <td><Unit after="ft">{num('Sold in', p.stockFt, (stockFt) => setPipe(p.id, { stockFt }))}</Unit></td>
                  {!byCount && (
                    <td>
                      <Unit after="%">{own(`pipes/${p.id}/fittings`, 'Fittings', p.fittings * 100, (v) => setPipe(p.id, { fittings: v / 100 }))}</Unit>
                    </td>
                  )}
                  <td><Unit after="ft">{own(`pipes/${p.id}/ftHr`, 'Per hour', p.ftHr, (ftHr) => setPipe(p.id, { ftHr }), (x) => x > 0)}</Unit></td>
                  <td>
                    <Unit after="ft">
                      <MaybeNumber label="Average per hookup" value={p.avgFt} empty="traced" onChange={(avgFt) => setPipe(p.id, { avgFt })} />
                    </Unit>
                  </td>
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
            <label className="pb-field ex-pick" title="As a share of the pipe’s cost, or each elbow, tee, wye and coupling on the plan">
              <span>Fittings</span>
              <Select
                label="Fittings"
                value={job.fittingsBy}
                options={[['share', 'As % of the pipe'], ['count', 'Count each one']] as const}
                onChange={(fittingsBy) => set({ fittingsBy })}
              />
            </label>
            {byCount && (
              <label className="pb-field ex-pick" title="A wye where one drain runs into another, a tee where a water, vent or gas line does">
                <span>Where one line joins another</span>
                <Select
                  label="Where one line joins another"
                  value={job.joins ? 'yes' : 'no'}
                  options={[['yes', 'Count a wye or tee'], ['no', 'Don’t count it']] as const}
                  onChange={(v) => set({ joins: v === 'yes' })}
                />
              </label>
            )}
        </div>
        {byCount && (
          <>
            <p className="pl-help">
              Counted from what’s traced: an elbow at every bend, an elbow and a tee where each fixture joins, two elbows on a riser, and a coupling where full lengths meet.{job.joins && ' A drain that ends on another drain adds a wye; a water, vent or gas line adds a tee.'} Type more, or fewer (−2), for what the plan doesn’t show.
            </p>
            <FittingsTable rows={props.takeoff.pipes.filter((r) => r.ft > 0)} onChange={setPipe} wyes={(p) => isDrainPipe(p)} />
          </>
        )}

        <div className="pb-grid ex-grid pl-grid">
          <div className="pb-group">
            <div className="pb-group-title">Usual pipe</div>
            {KINDS.map(([kind, name]) => (
              <label key={kind} className="pb-field ex-pick">
                <span>{name}</span>
                <Select
                  label={`Usual pipe: ${name}`}
                  value={pipeFor(kind, '', job)?.id ?? ''}
                  options={job.pipes.some((p) => p.use === RUN_USE[kind]) ? pipesFor(kind).slice(1) : [['', 'None in the list']]}
                  onChange={(id) => set({ usual: { ...job.usual, [kind]: id } })}
                />
              </label>
            ))}
          </div>
          <div className="pb-group pl-risers">
            <div className="pb-group-title">Stacks and risers</div>
            <p className="pl-help">Pipe that goes straight up between floors: a floor plan doesn’t show its length.</p>
            {job.risers.length > 0 && (
              <table className="pc-table wt-table fc-table job-table" aria-label="Risers">
                <Heading cols={[['Carries'], ['Pipe'], ['Height'], ['How many'], ['']]} />
                <tbody>
                  {job.risers.map((r) => (
                    <tr key={r.id}>
                      <td><Select label="Carries" value={r.kind} options={KINDS} onChange={(kind) => setRiser(r.id, { kind, pipe: '' })} /></td>
                      <td>
                        <Select
                          label="Pipe"
                          value={job.pipes.some((p) => p.id === r.pipe && p.use === RUN_USE[r.kind]) ? r.pipe : ''}
                          options={pipesFor(r.kind)}
                          onChange={(id) => setRiser(r.id, { pipe: id })}
                        />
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
          </div>
          <div className="pb-group">
            <div className="pb-group-title">Building</div>
            <label className="pb-field ex-pick">
              <span>Working conditions</span>
              <Select label="Working conditions" value={job.condition} options={CONDITIONS} onChange={(condition: Condition) => set({ condition })} />
            </label>
            <label className="pb-field ex-pick">
              <span>Water and gas run</span>
              <Select
                label="Water and gas run"
                value={job.waterFrom}
                options={[['below', 'Below the floor'], ['above', 'Above the ceiling']] as const}
                onChange={(waterFrom) => set({ waterFrom })}
              />
            </label>
            <label className="pb-field" title="Added to every hookup. The ceiling height is the one in the Measurements list.">
              <span>Pipe sits below the floor or above the ceiling by (ft)</span>
              {num('Pipe gap', job.gapFt, (gapFt) => set({ gapFt }), (x) => x <= 100)}
            </label>
            <label className="pb-field ex-pick">
              <span>Insulate water pipe</span>
              <Select
                label="Insulate water pipe"
                value={job.insulate}
                options={[['none', 'No'], ['hot', 'Hot'], ['both', 'Hot and cold']] as const}
                onChange={(insulate: Insulate) => set({ insulate })}
              />
            </label>
            <label className="pb-field ex-pick">
              <span>Digging under the slab</span>
              <Select
                label="Digging under the slab"
                value={job.dig ? 'us' : 'others'}
                options={[['us', 'By us'], ['others', 'By others']] as const}
                onChange={(v) => set({ dig: v === 'us' })}
              />
            </label>
            <div className="pb-group-title ex-gap">Costs for this job ($)</div>
            <label className="pb-field">
              <span>Permit and inspection</span>
              {num('Permit and inspection', job.permit, (permit) => set({ permit }))}
            </label>
            <label className="pb-field" title="Core drilling, equipment rental, disposal…">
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
