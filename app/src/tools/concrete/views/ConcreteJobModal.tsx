import { useEffect, useRef, type ReactNode, type Ref } from 'react';
import NumberBox from '../../../components/NumberBox';
import { PriceBox } from '../../shared/prices';
import { useEscape } from '../../../useEscape';
import { Heading, Select, two, Unit } from '../../shared/JobFields';
import { CONCRETE_CHOICES, type ConcreteChoice } from '../choices';
import {
  BAR_SIZES, CONDITIONS, FINISHES, LIST_OF, newFooting, newMix, newPad, newSlab, kindRates, newUnit, newWall, PAD_FORMS, REINFORCING, UNIT_KINDS, usualType,
  type BarSize, type ConcreteJob, type Condition,
} from '../job';

const BAR_OPTIONS = BAR_SIZES.map((b) => [b, b] as const);
const YES_NO = [['yes', 'Yes'], ['no', 'No']] as const;
/** 1.125 block to a sq ft, not 1.13. */
const three = (v: number) => String(Math.round(v * 1000) / 1000);
const dash = <span className="we-dim">—</span>;

/** A column of a schedule: its name, what it means, and its field. */
type Col<T> = readonly [name: string, title: string | undefined, field: (x: T, set: (patch: Partial<T>) => void) => ReactNode];

const num = (label: string, value: number, onChange: (v: number) => void, accept: (x: number) => boolean = () => true) => (
  <NumberBox aria-label={label} value={value} format={two} accept={accept} onChange={onChange} />
);
/** One of the user's own prices: empty until they've typed it. */
const own = (path: string, label: string, value: number, onChange: (v: number) => void, accept: (x: number) => boolean = () => true) => (
  <PriceBox path={path} aria-label={label} value={value} format={two} accept={accept} onChange={onChange} />
);
const inches = (label: string, value: number, onChange: (v: number) => void) => <Unit after="in.">{num(label, value, onChange)}</Unit>;
const whole = (label: string, value: number, onChange: (v: number) => void) => num(label, value, (v) => onChange(Math.round(v)), (x) => x <= 10000);
const check = (label: string, on: boolean, onChange: (v: boolean) => void) => (
  <span className="fc-check">
    <input type="checkbox" aria-label={label} checked={on} onChange={(e) => onChange(e.target.checked)} />
  </span>
);
const bar = (value: BarSize, onChange: (v: BarSize) => void) => <Select label="Bar" value={value} options={BAR_OPTIONS} onChange={onChange} />;

/** One of the job's schedules: a line per type, with its mark and name. */
function Schedule<T extends { id: string; code: string; name: string }>(props: {
  name: string;
  letter: string;
  rows: readonly T[];
  cols: readonly Col<T>[];
  usage?: Record<string, number>;
  /** Said on the delete button of a type that's in use. */
  gone: string;
  focusId?: string | null;
  focusRef?: Ref<HTMLInputElement>;
  onChange(rows: T[]): void;
  onAdd(): void;
  addLabel: string;
}) {
  const { rows, usage } = props;
  const set = (id: string, patch: Partial<T>) => props.onChange(rows.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  return (
    <>
      <div className="job-scroll">
        <table className="pc-table wt-table fc-table job-table cm-table" aria-label={props.name}>
          <Heading cols={[['Code'], ['Name'], ...props.cols.map(([n, title]) => [n, title] as const), ...(usage ? [['On plan'] as const] : []), ['']]} />
          <tbody>
            {rows.map((r, i) => (
              <tr key={r.id}>
                <td>
                  <input
                    className="pc-code"
                    aria-label="Code"
                    value={r.code}
                    onChange={(e) => set(r.id, { code: e.target.value } as Partial<T>)}
                    onBlur={() => !r.code.trim() && set(r.id, { code: `${props.letter}-${i + 1}` } as Partial<T>)}
                  />
                </td>
                <td>
                  <input
                    ref={r.id === props.focusId ? props.focusRef : undefined}
                    aria-label="Name"
                    value={r.name}
                    placeholder="What it is"
                    onChange={(e) => set(r.id, { name: e.target.value } as Partial<T>)}
                  />
                </td>
                {props.cols.map(([n, , field]) => (
                  <td key={n}>{field(r, (patch) => set(r.id, patch))}</td>
                ))}
                {usage && <td className="pc-usage">{usage[r.id] ?? ''}</td>}
                <td>
                  <button
                    className="pc-delete"
                    aria-label={`Delete ${r.code}`}
                    title={usage?.[r.id] ? props.gone : 'Delete'}
                    onClick={() => props.onChange(rows.filter((x) => x.id !== r.id))}
                  >
                    ×
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <button className="tool" onClick={props.onAdd}>
        {props.addLabel}
      </button>
    </>
  );
}

/**
 * This job's schedules, the way the structural drawings give them: footings,
 * walls, slabs, pads, block and brick; the concrete mixes; and what the plan
 * can't say.
 */
export default function ConcreteJobModal(props: {
  job: ConcreteJob;
  /** How many measurements (pads: symbols) use each type id. */
  usage: Record<string, number>;
  /** A pad just made from the plan: its name is ready to type. */
  focusId: string | null;
  onChange(j: ConcreteJob): void;
  onClose(): void;
}) {
  const { job, usage } = props;
  useEscape(props.onClose);
  const set = (patch: Partial<ConcreteJob>) => props.onChange({ ...job, ...patch });

  const focusRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    focusRef.current?.scrollIntoView({ block: 'center' });
    focusRef.current?.focus();
  }, [props.focusId]);

  const mixes = job.mixes.map((m) => [m.id, m.code] as const);
  /** One whose mix was deleted shows (and uses) the first. */
  const mix = (value: string, onChange: (v: string) => void) =>
    mixes.length ? <Select label="Mix" value={job.mixes.some((m) => m.id === value) ? value : mixes[0][0]} options={mixes} onChange={onChange} /> : dash;
  const stands = (value: string, onChange: (v: string) => void) => (
    <Select
      label="Footing under it"
      value={job.footings.some((f) => f.id === value) ? value : ''}
      options={[['', 'None'], ...job.footings.map((f) => [f.id, f.code] as const)]}
      onChange={onChange}
    />
  );
  const under = 'Adds this footing under every wall of this type, so you don’t trace it too';
  const spacing = 'Inches apart. 0 = none';
  const mixTitle = 'Which concrete, from the Concrete mixes list';

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && props.onClose()}>
      <div className="modal paintcodes-modal walltypes-modal pl-job-modal" role="dialog" aria-label="This concrete job">
        <div className="modal-title">
          This job <span className="pb-sub">copy the sizes and steel from the structural drawings, then pick a type for each thing you trace</span>
        </div>

        <div className="fc-sub">Footings and grade beams</div>
        <Schedule
          name="Footings" letter="F" rows={job.footings} usage={usage} gone="Footings using it go back to the usual one"
          onChange={(footings) => set({ footings })} onAdd={() => set({ footings: [...job.footings, newFooting(job.footings)] })} addLabel="+ Add footing"
          cols={[
            ['Width', undefined, (f, s) => inches('Width', f.widthIn, (widthIn) => s({ widthIn }))],
            ['Depth', undefined, (f, s) => inches('Depth', f.depthIn, (depthIn) => s({ depthIn }))],
            ['Bar', undefined, (f, s) => bar(f.bar, (b) => s({ bar: b }))],
            ['Bars along', 'How many run the length of the footing', (f, s) => whole('Bars along', f.bars, (bars) => s({ bars }))],
            ['Bars across', `Short bars across the width. ${spacing}`, (f, s) => inches('Bars across', f.crossIn, (crossIn) => s({ crossIn }))],
            ['Dowels', `Bars up into the wall. ${spacing}`, (f, s) => inches('Dowels', f.dowelIn, (dowelIn) => s({ dowelIn }))],
            ['Forms', 'Off = poured against the earth', (f, s) => check('Forms', f.forms, (forms) => s({ forms }))],
            ['Mix', mixTitle, (f, s) => mix(f.mix, (id) => s({ mix: id }))],
          ]}
        />

        <div className="fc-sub">Concrete walls</div>
        <Schedule
          name="Concrete walls" letter="W" rows={job.walls} usage={usage} gone="Walls using it go back to the usual one"
          onChange={(walls) => set({ walls })} onAdd={() => set({ walls: [...job.walls, newWall(job.walls)] })} addLabel="+ Add wall"
          cols={[
            ['Thick', undefined, (w, s) => inches('Thickness', w.thickIn, (thickIn) => s({ thickIn }))],
            ['Bar', undefined, (w, s) => bar(w.bar, (b) => s({ bar: b }))],
            ['Upright', `Upright bars. ${spacing}`, (w, s) => inches('Upright bars', w.vertIn, (vertIn) => s({ vertIn }))],
            ['Level', `Level bars. ${spacing}`, (w, s) => inches('Level bars', w.horizIn, (horizIn) => s({ horizIn }))],
            ['Layers', 'Layers of steel in the wall', (w, s) => (
              <Select label="Layers" value={String(w.mats) as '1' | '2'} options={[['1', '1'], ['2', '2']] as const} onChange={(v) => s({ mats: v === '2' ? 2 : 1 })} />
            )],
            ['Dampproof', 'The outside face', (w, s) => check('Dampproof', w.damp, (damp) => s({ damp }))],
            ['Anchor bolts', 'One every so many ft along the top. 0 = none', (w, s) => <Unit after="ft">{num('Anchor bolts', w.anchorFt, (anchorFt) => s({ anchorFt }))}</Unit>],
            ['Footing', under, (w, s) => stands(w.footing, (id) => s({ footing: id }))],
            ['Mix', mixTitle, (w, s) => mix(w.mix, (id) => s({ mix: id }))],
          ]}
        />

        <div className="fc-sub">Slabs</div>
        <Schedule
          name="Slabs" letter="S" rows={job.slabs} usage={usage} gone="Slabs using it go back to the usual one"
          onChange={(slabs) => set({ slabs })} onAdd={() => set({ slabs: [...job.slabs, newSlab(job.slabs)] })} addLabel="+ Add slab"
          cols={[
            ['Thick', undefined, (x, s) => inches('Thickness', x.thickIn, (thickIn) => s({ thickIn }))],
            ['Steel', undefined, (x, s) => <Select label="Steel" value={x.reinf} options={REINFORCING} onChange={(reinf) => s({ reinf })} />],
            ['Bar', undefined, (x, s) => (x.reinf === 'bars' ? bar(x.bar, (b) => s({ bar: b })) : dash)],
            ['Spacing', 'Both ways', (x, s) => (x.reinf === 'bars' ? inches('Bar spacing', x.barIn, (barIn) => s({ barIn })) : dash)],
            ['Gravel', 'Depth under the slab. 0 = none, or by others', (x, s) => inches('Gravel', x.gravelIn, (gravelIn) => s({ gravelIn }))],
            ['Vapour barrier', undefined, (x, s) => check('Vapour barrier', x.vapour, (vapour) => s({ vapour }))],
            ['Foam', undefined, (x, s) => check('Foam', x.foam, (foam) => s({ foam }))],
            ['Finish', undefined, (x, s) => <Select label="Finish" value={x.finish} options={FINISHES} onChange={(finish) => s({ finish })} />],
            ['Edge forms', 'All round. Off = poured against walls', (x, s) => check('Edge forms', x.edge, (edge) => s({ edge }))],
            ['Saw cuts', 'Both ways, this far apart. 0 = none', (x, s) => <Unit after="ft">{num('Saw cuts', x.jointFt, (jointFt) => s({ jointFt }))}</Unit>],
            ['Mix', mixTitle, (x, s) => mix(x.mix, (id) => s({ mix: id }))],
          ]}
        />

        <div className="fc-sub">Pads, piers and columns — count their symbols, then link the count in the Measurements list</div>
        <Schedule
          name="Pads" letter="P" rows={job.pads} usage={usage} gone="Counts linked to it stop being priced"
          focusId={props.focusId} focusRef={focusRef}
          onChange={(pads) => set({ pads })} onAdd={() => set({ pads: [...job.pads, newPad(job.pads)] })} addLabel="+ Add pad or pier"
          cols={[
            ['Shape', undefined, (p, s) => (
              <Select
                label="Shape" value={p.shape} options={[['rect', 'Square'], ['round', 'Round']] as const}
                onChange={(shape) => s({ shape, ...(shape === 'rect' && p.forms === 'tube' ? { forms: 'form' as const } : {}) })}
              />
            )],
            ['Length', 'Round: how wide it is across', (p, s) => inches('Length', p.lengthIn, (lengthIn) => s({ lengthIn }))],
            ['Width', undefined, (p, s) => (p.shape === 'round' ? dash : inches('Width', p.widthIn, (widthIn) => s({ widthIn })))],
            ['Height', 'How deep a pad is, or how tall a pier or column is', (p, s) => inches('Height', p.heightIn, (heightIn) => s({ heightIn }))],
            ['Bar', undefined, (p, s) => bar(p.bar, (b) => s({ bar: b }))],
            ['Each way', 'Bars lying flat, in each direction', (p, s) => whole('Bars each way', p.eachWay, (eachWay) => s({ eachWay }))],
            ['Upright', 'Upright bars', (p, s) => whole('Upright bars', p.upright, (upright) => s({ upright }))],
            ['Ties', `Around the upright bars. ${spacing}`, (p, s) => (p.upright > 0 ? inches('Ties', p.tieIn, (tieIn) => s({ tieIn })) : dash)],
            ['Forms', undefined, (p, s) => (
              <Select label="Forms" value={p.forms} options={p.shape === 'round' ? PAD_FORMS : PAD_FORMS.filter(([f]) => f !== 'tube')} onChange={(forms) => s({ forms })} />
            )],
            ['Mix', mixTitle, (p, s) => mix(p.mix, (id) => s({ mix: id }))],
            ['Add', 'Ones that aren’t symbols on the plan', (p, s) => whole('Add', p.extra, (extra) => s({ extra }))],
          ]}
        />

        <div className="fc-sub">Block, brick and stone</div>
        <Schedule
          name="Masonry" letter="M" rows={job.units} usage={usage} gone="Walls using it go back to the usual one"
          onChange={(units) => set({ units })} onAdd={() => set({ units: [...job.units, newUnit(job.units)] })} addLabel="+ Add block or brick"
          cols={[
            ['Kind', undefined, (u, s) => <Select label="Kind" value={u.kind} options={UNIT_KINDS} onChange={(kind) => s(kindRates(kind))} />],
            ['Thick', 'A block’s says how much its cores take', (u, s) => inches('Thickness', u.thickIn, (thickIn) => s({ thickIn }))],
            ['Per sq ft', 'How many to 1 sq ft of wall, mortar joints included', (u, s) => <NumberBox aria-label="Per sq ft" value={u.perSqFt} format={three} onChange={(perSqFt) => s({ perSqFt })} />],
            ['Price', 'Each', (u, s) => <Unit before="$">{own(`units/${u.id}/price`, 'Price', u.price, (price) => s({ price }))}</Unit>],
            ['Per bag', 'Laid with one 30 kg bag of mortar', (u, s) => num('Per bag', u.perBag, (perBag) => s({ perBag }), (x) => x > 0)],
            ['Per hour', 'Laid per worker-hour, counting the helpers’ hours too', (u, s) => own(`units/${u.id}/perHour`, 'Per hour', u.perHour, (perHour) => s({ perHour }), (x) => x > 0)],
            ['Filled cores', `A filled core with one bar. ${spacing}`, (u, s) => (u.kind === 'block' ? inches('Filled cores', u.coreIn, (coreIn) => s({ coreIn })) : dash)],
            ['Filled rows', 'Bond beams: rows filled all along, with two bars. Not on faces traced on an elevation', (u, s) => (u.kind === 'block' ? whole('Filled rows', u.beams, (beams) => s({ beams })) : dash)],
            ['Bar', undefined, (u, s) => (u.kind === 'block' ? bar(u.bar, (b) => s({ bar: b })) : dash)],
            ['Wire or ties', 'Block: joint wire every so many inches up the wall. Brick and stone: one wall tie for this many sq ft. 0 = none', (u, s) =>
              u.kind === 'block'
                ? inches('Joint wire', u.wireIn, (wireIn) => s({ wireIn }))
                : <Unit after="sq ft">{num('Wall ties', u.tieSqFt, (tieSqFt) => s({ tieSqFt }))}</Unit>],
            ['Footing', under, (u, s) => stands(u.footing, (id) => s({ footing: id }))],
          ]}
        />

        <div className="pb-grid ex-grid pl-grid">
          <div className="pb-group cm-mixes">
            <div className="pb-group-title">Concrete mixes</div>
            <Schedule
              name="Mixes" letter="C" rows={job.mixes} gone=""
              onChange={(m) => set({ mixes: m })} onAdd={() => set({ mixes: [...job.mixes, newMix(job.mixes)] })} addLabel="+ Add mix"
              cols={[['Price', 'Delivered, before small-load and winter charges', (m, s) => <Unit before="$" after="/m³">{own(`mixes/${m.id}/price`, 'Price', m.price, (price) => s({ price }))}</Unit>]]}
            />
          </div>
          <div className="pb-group">
            <div className="pb-group-title">Usual types</div>
            {CONCRETE_CHOICES.map((c) => {
              const id: ConcreteChoice = c.id;
              const list: readonly { id: string; code: string; name: string }[] = job[LIST_OF[id]];
              return (
                <label key={id} className="pb-field ex-pick">
                  <span>{c.label}</span>
                  <Select
                    label={`Usual type: ${c.label}`}
                    value={usualType(id, job)?.id ?? ''}
                    options={list.length ? list.map((x) => [x.id, `${x.code} ${x.name}`] as const) : [['', 'None in the list']]}
                    onChange={(v) => set({ usual: { ...job.usual, [id]: v } })}
                  />
                </label>
              );
            })}
          </div>
          <div className="pb-group">
            <div className="pb-group-title">Site</div>
            <label className="pb-field ex-pick">
              <span>Working conditions</span>
              <Select label="Working conditions" value={job.condition} options={CONDITIONS} onChange={(condition: Condition) => set({ condition })} />
            </label>
            <label className="pb-field ex-pick">
              <span>Order concrete in</span>
              <Select label="Order concrete in" value={job.volume} options={[['m3', 'Cubic metres'], ['yd3', 'Cubic yards']] as const} onChange={(v) => set({ volume: v })} />
            </label>
            <label className="pb-field ex-pick" title="Adds the supplier’s winter charge to every load">
              <span>Winter concrete</span>
              <Select label="Winter concrete" value={job.winter ? 'yes' : 'no'} options={YES_NO} onChange={(v) => set({ winter: v === 'yes' })} />
            </label>
            <label className="pb-field ex-pick" title="Over doors and windows placed on block and brick">
              <span>Steel lintels</span>
              <Select label="Steel lintels" value={job.lintels ? 'us' : 'others'} options={[['us', 'By us'], ['others', 'By others']] as const} onChange={(v) => set({ lintels: v === 'us' })} />
            </label>
            <div className="pb-group-title ex-gap">Costs for this job ($)</div>
            <label className="pb-field">
              <span>Concrete pump (visits)</span>
              {whole('Pump visits', job.pumpVisits, (pumpVisits) => set({ pumpVisits }))}
            </label>
            <label className="pb-field">
              <span>Scaffold and lifts</span>
              {num('Scaffold and lifts', job.scaffold, (scaffold) => set({ scaffold }))}
            </label>
            <label className="pb-field">
              <span>Permit and inspection</span>
              {num('Permit and inspection', job.permit, (permit) => set({ permit }))}
            </label>
            <label className="pb-field" title="Digging, backfill, disposal, concrete testing…">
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
