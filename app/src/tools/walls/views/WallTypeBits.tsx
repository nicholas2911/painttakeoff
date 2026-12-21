/** Walls & Ceilings' bits in the core measurement list and right-click
 *  menu: the wall / ceiling type picker on each row, the types bar, and
 *  the menu chips. */
import type { Measurement } from '../../../measure/measureStore';
import {
  ceilingTypeIdOf,
  takesCeilingType,
  takesWallType,
  wallTypeIdOf,
  type CeilingType,
  type WallTypes,
} from '../wallTypes';

function Picker(props: {
  label: string;
  title: string;
  name: string;
  value: string;
  /** Shown as the empty choice: the type it counts as, or "none". */
  emptyText: string;
  options: { id: string; code: string }[];
  onSet(id: string | null): void;
}) {
  return (
    <label className="mp-code-row" onClick={(e) => e.stopPropagation()}>
      {props.label}
      <select
        className={`mp-code ${props.value ? 'set' : ''}`}
        title={props.title}
        aria-label={`${props.title} for ${props.name}`}
        value={props.value}
        onChange={(e) => props.onSet(e.target.value || null)}
      >
        <option value="">{props.emptyText}</option>
        {props.options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.code}
          </option>
        ))}
      </select>
    </label>
  );
}

/** Untagged walls count as the first type, so the empty choice says so. */
const firstOr = (list: { code: string }[], none: string) => (list[0] ? `(${list[0].code})` : none);

export function WallTypeRow(props: {
  m: Measurement;
  types: WallTypes;
  onSetWall(id: string | null): void;
  onSetCeiling(id: string | null): void;
}) {
  const { m, types } = props;
  const own = (id: string | undefined, list: { id: string }[]) => (id && list.some((t) => t.id === id) ? id : '');
  return (
    <>
      {takesWallType(m) && types.walls.length > 0 && (
        <Picker
          label="Type"
          title="Wall type"
          name={m.label}
          value={own(wallTypeIdOf(m), types.walls)}
          emptyText={firstOr(types.walls, '—')}
          options={types.walls}
          onSet={props.onSetWall}
        />
      )}
      {takesCeilingType(m) && types.ceilings.length > 0 && (
        <Picker
          label="Ceiling"
          title="Ceiling type"
          name={m.label}
          value={own(ceilingTypeIdOf(m), types.ceilings)}
          // A room's ceiling counts only when one is picked.
          emptyText={m.kind === 'area' ? 'none' : firstOr(types.ceilings, '—')}
          options={types.ceilings}
          onSet={props.onSetCeiling}
        />
      )}
    </>
  );
}

export function WallTypesBar(props: { types: WallTypes; onOpen(): void }) {
  const w = props.types.walls.length;
  const c = props.types.ceilings.length;
  return (
    <div className="mp-codes">
      <span>
        {w || c
          ? `${w} wall type${w === 1 ? '' : 's'}, ${c} ceiling type${c === 1 ? '' : 's'}`
          : 'No wall types yet'}
      </span>
      <button className="tool mp-codes-button" onClick={props.onOpen}>
        {w || c ? 'Edit…' : 'Add…'}
      </button>
    </div>
  );
}

export function WallTypeMenu(props: {
  m: Measurement;
  types: WallTypes;
  onSetWall(id: string | null): void;
  onSetCeiling(id: string | null): void;
  act(f: () => void): () => void;
}) {
  const { m, types, act } = props;
  const chips = (
    label: string,
    current: string | undefined,
    list: { id: string; code: string; name: string }[],
    emptyText: string,
    onSet: (id: string | null) => void,
  ) => (
    <>
      <div className="mm-label">{label}</div>
      <div className="mm-chips">
        <button className={!current ? 'on' : ''} onClick={act(() => onSet(null))}>
          {emptyText}
        </button>
        {list.map((t) => (
          <button key={t.id} className={current === t.id ? 'on' : ''} title={t.name} onClick={act(() => onSet(t.id))}>
            {t.code}
          </button>
        ))}
      </div>
    </>
  );
  const wallId = wallTypeIdOf(m);
  const ceilId = ceilingTypeIdOf(m);
  const known = (id: string | undefined, list: CeilingType[] | WallTypes['walls']) =>
    id && list.some((t) => t.id === id) ? id : undefined;
  return (
    <>
      {takesWallType(m) &&
        types.walls.length > 0 &&
        chips('Wall type', known(wallId, types.walls), types.walls, `Default (${types.walls[0].code})`, props.onSetWall)}
      {takesCeilingType(m) &&
        types.ceilings.length > 0 &&
        chips(
          'Ceiling type',
          known(ceilId, types.ceilings),
          types.ceilings,
          m.kind === 'area' ? 'None' : `Default (${types.ceilings[0].code})`,
          props.onSetCeiling,
        )}
    </>
  );
}
