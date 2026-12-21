/** Flooring & Tile's bits in the core measurement list and right-click
 *  menu: the finish picker on each room, floor and tile wall, the codes
 *  bar, and the menu chips. */
import type { Measurement } from '../../../measure/measureStore';
import { codesFor, floorCodeIdOf, floorPlaceOf, type FloorCode } from '../floorCodes';

/** The value shown: its own code, 'none', or '' (counts as the first). */
function current(m: Measurement, fits: FloorCode[]): string {
  const id = floorCodeIdOf(m);
  if (id === 'none') return 'none';
  return id && fits.some((c) => c.id === id) ? id : '';
}

export function FloorCodeRow(props: { m: Measurement; codes: FloorCode[]; onSet(id: string | null): void }) {
  const { m } = props;
  const fits = codesFor(m, props.codes);
  if (!floorPlaceOf(m)) return null;
  const value = current(m, fits);
  return (
    <label className="mp-code-row" onClick={(e) => e.stopPropagation()}>
      Finish
      <select
        className={`mp-code ${value ? 'set' : ''}`}
        title="Floor finish"
        aria-label={`Floor finish for ${m.label}`}
        value={value}
        onChange={(e) => props.onSet(e.target.value || null)}
      >
        <option value="">{fits[0] ? `(${fits[0].code})` : '—'}</option>
        {fits.map((c) => (
          <option key={c.id} value={c.id}>
            {c.code}
          </option>
        ))}
        <option value="none">None</option>
      </select>
    </label>
  );
}

export function FloorCodesBar(props: { codes: FloorCode[]; onOpen(): void }) {
  const n = props.codes.length;
  return (
    <div className="mp-codes">
      <span>{n ? `${n} floor finish${n === 1 ? '' : 'es'}` : 'No floor finishes yet'}</span>
      <button className="tool mp-codes-button" onClick={props.onOpen}>
        {n ? 'Edit…' : 'Add…'}
      </button>
    </div>
  );
}

export function FloorCodeMenu(props: {
  m: Measurement;
  codes: FloorCode[];
  onSet(id: string | null): void;
  act(f: () => void): () => void;
}) {
  const { m, act } = props;
  if (!floorPlaceOf(m)) return null;
  const fits = codesFor(m, props.codes);
  const value = current(m, fits);
  return (
    <>
      <div className="mm-label">Floor finish</div>
      <div className="mm-chips">
        <button className={!value ? 'on' : ''} onClick={act(() => props.onSet(null))}>
          {fits[0] ? `Default (${fits[0].code})` : 'Default'}
        </button>
        {fits.map((c) => (
          <button key={c.id} className={value === c.id ? 'on' : ''} title={c.name} onClick={act(() => props.onSet(c.id))}>
            {c.code}
          </button>
        ))}
        <button className={value === 'none' ? 'on' : ''} title="Leave it out of the flooring job" onClick={act(() => props.onSet('none'))}>
          None
        </button>
      </div>
    </>
  );
}
