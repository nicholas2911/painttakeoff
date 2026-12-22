/** Plumbing's bits in the core list, Count card and right-click menu: the
 *  fixture a count stands for, and the pipe on a run. */
import type { CountMeasurement, Measurement } from '../../../measure/measureStore';
import CountPicker from '../../shared/CountPicker';
import { fixtureOf, GROUPS, pipeFor, RUN_USE, runKindOf, tagsOf, type Fixture, type PlumbingJob, type TagPatch } from '../job';

export function FixturePicker(props: { m: CountMeasurement; fixtures: readonly Fixture[]; onPick(id: string | null): void; className?: string }) {
  const { m, fixtures } = props;
  return (
    <CountPicker
      m={m}
      what="Fixture"
      notOurs="Not plumbing"
      items={fixtures}
      groups={GROUPS}
      value={tagsOf(m).fixture === 'none' ? 'none' : (fixtureOf(m, fixtures)?.id ?? '')}
      onPick={props.onPick}
      className={props.className}
    />
  );
}

type RowProps = { m: Measurement; job: PlumbingJob; onFixture(id: string | null): void; onTag(t: TagPatch): void };

export function PlumbingRow(props: RowProps) {
  const { m, job } = props;
  if (m.kind === 'count') {
    const set = !!fixtureOf(m, job.fixtures);
    return (
      <div className="mp-code-row ex-row" onClick={(e) => e.stopPropagation()}>
        <label>
          Fixture
          <FixturePicker m={m} fixtures={job.fixtures} onPick={props.onFixture} className={`mp-code pl-fixture ${set ? 'set' : ''}`} />
        </label>
      </div>
    );
  }
  const kind = runKindOf(m);
  if (!kind) return null;
  const fits = job.pipes.filter((p) => p.use === RUN_USE[kind]);
  const own = tagsOf(m);
  const usual = pipeFor(kind, '', job);
  const now = pipeFor(kind, own.pipe, job);
  const value = own.pipe === 'none' || fits.some((p) => p.id === own.pipe) ? own.pipe! : '';
  return (
    <div className="mp-code-row ex-row" onClick={(e) => e.stopPropagation()}>
      <label>
        Pipe
        <select
          className={`mp-code ${value ? 'set' : ''}`}
          aria-label={`Pipe for ${m.label}`}
          title={now ? `${now.code} ${now.name}` : undefined}
          value={value}
          onChange={(e) => props.onTag({ pipe: e.target.value })}
        >
          <option value="">{usual ? `(${usual.code}) ${usual.name}` : '—'}</option>
          {fits.map((p) => (
            <option key={p.id} value={p.id}>
              {p.code} {p.name}
            </option>
          ))}
          <option value="none">None: leave it out</option>
        </select>
      </label>
      {kind === 'coldwater' && now && (
        <label title="Hot runs beside it: priced as two pipes this long">
          Lines
          <select
            className={`mp-code ${own.hot ? 'set' : ''}`}
            aria-label={`Lines in ${m.label}`}
            value={own.hot ? 'both' : 'cold'}
            onChange={(e) => props.onTag({ hot: e.target.value === 'both' })}
          >
            <option value="cold">Cold</option>
            <option value="both">Cold + hot</option>
          </select>
        </label>
      )}
    </div>
  );
}

export function JobBar(props: { job: PlumbingJob; untagged: number; onOpen(): void }) {
  return (
    <div className="mp-codes">
      <span>
        {props.job.fixtures.length} fixtures · {props.job.pipes.length} pipe types
        {props.untagged > 0 && <em className="job-todo"> · {props.untagged} to link</em>}
      </span>
      <button className="tool mp-codes-button" onClick={props.onOpen}>
        This job…
      </button>
    </div>
  );
}

export function PlumbingMenu(props: RowProps & { act(f: () => void): () => void }) {
  const { m, job, act } = props;
  if (m.kind === 'count')
    return (
      <>
        <div className="mm-label">Fixture</div>
        <FixturePicker m={m} fixtures={job.fixtures} className="mm-select" onPick={(id) => act(() => props.onFixture(id))()} />
      </>
    );
  const kind = runKindOf(m);
  if (!kind) return null;
  const own = tagsOf(m);
  const now = pipeFor(kind, own.pipe, job);
  return (
    <>
      <div className="mm-label">Pipe</div>
      <div className="mm-chips">
        {job.pipes
          .filter((p) => p.use === RUN_USE[kind])
          .map((p) => (
            <button key={p.id} className={now?.id === p.id ? 'on' : ''} title={p.name} onClick={act(() => props.onTag({ pipe: p.id }))}>
              {p.code}
            </button>
          ))}
        <button className={own.pipe === 'none' ? 'on' : ''} title="Leave it out of the plumbing job" onClick={act(() => props.onTag({ pipe: 'none' }))}>
          None
        </button>
      </div>
      {kind === 'coldwater' && now && (
        <>
          <div className="mm-label">Lines</div>
          <div className="mm-chips">
            <button className={own.hot ? '' : 'on'} onClick={act(() => props.onTag({ hot: false }))}>
              Cold
            </button>
            <button className={own.hot ? 'on' : ''} onClick={act(() => props.onTag({ hot: true }))}>
              Cold + hot
            </button>
          </div>
        </>
      )}
    </>
  );
}
