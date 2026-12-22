/** Concrete & Masonry's bits in the core list, Count card and right-click
 *  menu: the type (F-1, W-1…) each traced thing is built as, and the pad or
 *  pier a count stands for. */
import type { CountMeasurement, Measurement } from '../../../measure/measureStore';
import { choiceOf } from '../../../measure/choices';
import CountPicker from '../../shared/CountPicker';
import type { ConcreteChoice } from '../choices';
import { LIST_OF, padOf, typeIdOf, typeOf, usualType, type ConcreteJob, type PadType } from '../job';

export function PadPicker(props: { m: CountMeasurement; pads: readonly PadType[]; onPick(id: string | null): void; className?: string }) {
  const { m, pads } = props;
  return (
    <CountPicker
      m={m}
      what="Pad or pier"
      notOurs="Not concrete"
      items={pads.map((p) => ({ ...p, group: 'pad' }))}
      groups={[['pad', 'Pads, piers and columns']]}
      value={typeIdOf(m) === 'none' ? 'none' : (padOf(m, pads)?.id ?? '')}
      onPick={props.onPick}
      className={props.className}
    />
  );
}

const WORD: Record<ConcreteChoice, string> = { footing: 'Footing', concwall: 'Wall', slab: 'Slab', masonwall: 'Masonry', masonface: 'Masonry' };

/** The list a measurement picks from: a filled room can be a slab. */
function pickOf(m: Measurement, job: ConcreteJob) {
  if (m.kind === 'opening' || m.kind === 'count') return null;
  const c = m.kind === 'area' ? 'slab' : choiceOf(m);
  if (!c || !(c in LIST_OF)) return null;
  const choice = c as ConcreteChoice;
  const list: readonly { id: string; code: string; name: string }[] = job[LIST_OF[choice]];
  const id = typeIdOf(m);
  const room = m.kind === 'area';
  return {
    word: WORD[choice],
    list,
    room,
    usual: room ? null : usualType(choice, job),
    /** What it is built as now, and what the picker shows. */
    now: room && !id ? null : typeOf(m, choice, job),
    value: id === 'none' ? (room ? '' : 'none') : list.some((t) => t.id === id) ? id! : '',
  };
}

type RowProps = { m: Measurement; job: ConcreteJob; onPad(id: string | null): void; onType(id: string | null): void };

export function ConcreteRow(props: RowProps) {
  const { m, job } = props;
  if (m.kind === 'count')
    return (
      <div className="mp-code-row ex-row" onClick={(e) => e.stopPropagation()}>
        <label>
          Pad or pier
          <PadPicker m={m} pads={job.pads} onPick={props.onPad} className={`mp-code pl-fixture ${padOf(m, job.pads) ? 'set' : ''}`} />
        </label>
      </div>
    );
  const p = pickOf(m, job);
  if (!p) return null;
  return (
    <div className="mp-code-row ex-row" onClick={(e) => e.stopPropagation()}>
      <label>
        {p.word}
        <select
          className={`mp-code cm-type ${p.value ? 'set' : ''}`}
          aria-label={`${p.word} type for ${m.label}`}
          title={p.now ? `${p.now.code} ${p.now.name}` : undefined}
          value={p.value}
          onChange={(e) => props.onType(e.target.value || null)}
        >
          <option value="">{p.room ? 'Not a slab' : p.usual ? `(${p.usual.code}) ${p.usual.name}` : '—'}</option>
          {p.list.map((t) => (
            <option key={t.id} value={t.id}>
              {t.code} {t.name}
            </option>
          ))}
          {!p.room && <option value="none">None: leave it out</option>}
        </select>
      </label>
    </div>
  );
}

export function JobBar(props: { job: ConcreteJob; untagged: number; onOpen(): void }) {
  const { job } = props;
  return (
    <div className="mp-codes">
      <span>
        {job.footings.length + job.walls.length + job.slabs.length + job.pads.length} concrete types · {job.units.length} masonry
        {props.untagged > 0 && <em className="job-todo"> · {props.untagged} to link</em>}
      </span>
      <button className="tool mp-codes-button" onClick={props.onOpen}>
        This job…
      </button>
    </div>
  );
}

export function ConcreteMenu(props: RowProps & { act(f: () => void): () => void }) {
  const { m, job, act } = props;
  if (m.kind === 'count')
    return (
      <>
        <div className="mm-label">Pad or pier</div>
        <PadPicker m={m} pads={job.pads} className="mm-select" onPick={(id) => act(() => props.onPad(id))()} />
      </>
    );
  const p = pickOf(m, job);
  if (!p) return null;
  return (
    <>
      <div className="mm-label">{p.word}</div>
      <div className="mm-chips">
        {p.list.map((t) => (
          <button key={t.id} className={p.now?.id === t.id ? 'on' : ''} title={t.name} onClick={act(() => props.onType(t.id))}>
            {t.code}
          </button>
        ))}
        <button
          className={p.room ? (p.now ? '' : 'on') : typeIdOf(m) === 'none' ? 'on' : ''}
          title={p.room ? 'This room isn’t a slab' : 'Leave it out of the concrete job'}
          onClick={act(() => props.onType(p.room ? null : 'none'))}
        >
          None
        </button>
      </div>
    </>
  );
}
