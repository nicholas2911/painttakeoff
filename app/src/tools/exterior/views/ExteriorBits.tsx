/** Exterior's bits in the core measurement list and right-click menu: the
 *  product on siding and roof slopes, the pitch on slopes and sloped
 *  edges, and the job bar above the list. */
import type { Measurement } from '../../../measure/measureStore';
import { pitchTagOf, productIdOf, productsFor, productUseOf, takesPitch, type ExteriorJob, type ExteriorProduct } from '../job';

type Tag = { product?: string | null; pitch?: number | null };

/** The value shown: its own product, 'none', or '' (counts as the first). */
function current(m: Measurement, fits: ExteriorProduct[]): string {
  const id = productIdOf(m);
  if (id === 'none') return 'none';
  return id && fits.some((p) => p.id === id) ? id : '';
}

const PITCHES = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 14, 16, 18, 20, 24];
export const pitchText = (p: number) => `${Math.round(p * 100) / 100}/12`;
/** A slope takes the job's pitch; an edge the slope it touches. */
const usualPitch = (m: Measurement, job: ExteriorJob) => (m.kind === 'ceiling' ? pitchText(job.pitch) : 'From the roof');

export function ExteriorRow(props: { m: Measurement; job: ExteriorJob; sloped: string; onTag(t: Tag): void }) {
  const { m, job } = props;
  const use = productUseOf(m);
  const pitched = takesPitch(m);
  if (!use && !pitched) return null;
  const fits = productsFor(m, job.products);
  const value = current(m, fits);
  const pitch = pitchTagOf(m);
  const options = pitch !== undefined && !PITCHES.includes(pitch) ? [...PITCHES, pitch].sort((a, b) => a - b) : PITCHES;
  return (
    <div className="mp-code-row ex-row" onClick={(e) => e.stopPropagation()}>
      {use && (
        <label>
          {use === 'roof' ? 'Roofing' : 'Siding'}
          <select
            className={`mp-code ${value ? 'set' : ''}`}
            aria-label={`${use === 'roof' ? 'Roofing' : 'Siding'} for ${m.label}`}
            value={value}
            onChange={(e) => props.onTag({ product: e.target.value || null })}
          >
            <option value="">{fits[0] ? `(${fits[0].code})` : '—'}</option>
            {fits.map((p) => (
              <option key={p.id} value={p.id}>
                {p.code}
              </option>
            ))}
            <option value="none">None</option>
          </select>
        </label>
      )}
      {pitched && value !== 'none' && (
        <label>
          Pitch
          <select
            className={`mp-code ${pitch !== undefined ? 'set' : ''}`}
            title="Rise per 12 of run, from the triangle on the elevations"
            aria-label={`Pitch for ${m.label}`}
            value={pitch === undefined ? '' : String(pitch)}
            onChange={(e) => props.onTag({ pitch: e.target.value === '' ? null : Number(e.target.value) })}
          >
            <option value="">({usualPitch(m, job)})</option>
            {options.map((p) => (
              <option key={p} value={String(p)}>
                {pitchText(p)}
              </option>
            ))}
          </select>
        </label>
      )}
      {props.sloped && <span className="ex-sloped">{props.sloped}</span>}
    </div>
  );
}

export function JobBar(props: { job: ExteriorJob; onOpen(): void }) {
  return (
    <div className="mp-codes">
      <span>
        {props.job.products.length} products · usual pitch {pitchText(props.job.pitch)}
      </span>
      <button className="tool mp-codes-button" onClick={props.onOpen}>
        This job…
      </button>
    </div>
  );
}

export function ExteriorMenu(props: { m: Measurement; job: ExteriorJob; onTag(t: Tag): void; act(f: () => void): () => void }) {
  const { m, job, act } = props;
  const use = productUseOf(m);
  const pitch = pitchTagOf(m);
  const fits = productsFor(m, job.products);
  const value = current(m, fits);
  return (
    <>
      {use && (
        <>
          <div className="mm-label">{use === 'roof' ? 'Roofing' : 'Siding'}</div>
          <div className="mm-chips">
            <button className={!value ? 'on' : ''} onClick={act(() => props.onTag({ product: null }))}>
              {fits[0] ? `Default (${fits[0].code})` : 'Default'}
            </button>
            {fits.map((p) => (
              <button key={p.id} className={value === p.id ? 'on' : ''} title={p.name} onClick={act(() => props.onTag({ product: p.id }))}>
                {p.code}
              </button>
            ))}
            <button className={value === 'none' ? 'on' : ''} title="Leave it out of the exterior job" onClick={act(() => props.onTag({ product: 'none' }))}>
              None
            </button>
          </div>
        </>
      )}
      {takesPitch(m) && value !== 'none' && (
        <>
          <div className="mm-label">Pitch</div>
          <div className="mm-chips">
            <button className={pitch === undefined ? 'on' : ''} onClick={act(() => props.onTag({ pitch: null }))}>
              {usualPitch(m, job)}
            </button>
            {[3, 4, 5, 6, 7, 8, 9, 10, 12].map((p) => (
              <button key={p} className={pitch === p ? 'on' : ''} onClick={act(() => props.onTag({ pitch: p }))}>
                {pitchText(p)}
              </button>
            ))}
          </div>
        </>
      )}
    </>
  );
}
