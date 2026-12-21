import NumberBox from '../../../components/NumberBox';
import { useEscape } from '../../../useEscape';
import {
  BOARD_NAMES,
  newCeilingType,
  newWallType,
  STUD_NAMES,
  type BoardId,
  type CeilingType,
  type FinishLevel,
  type Framing,
  type StudSize,
  type WallType,
  type WallTypes,
} from '../wallTypes';

function Pick<T extends string | number>(props: {
  label: string;
  value: T;
  options: readonly (readonly [T, string])[];
  onChange(v: T): void;
  disabled?: boolean;
}) {
  return (
    <select
      aria-label={props.label}
      value={String(props.value)}
      disabled={props.disabled}
      onChange={(e) => {
        const hit = props.options.find(([v]) => String(v) === e.target.value);
        if (hit) props.onChange(hit[0]);
      }}
    >
      {props.options.map(([v, text]) => (
        <option key={String(v)} value={String(v)}>
          {text}
        </option>
      ))}
    </select>
  );
}

const FRAMING: [Framing, string][] = [
  ['wood', 'Wood'],
  ['steel', 'Steel'],
  ['none', 'None'],
];
const WOOD: [StudSize, string][] = [
  ['2x4', STUD_NAMES['2x4']],
  ['2x6', STUD_NAMES['2x6']],
];
const STEEL: [StudSize, string][] = [
  ['358', STUD_NAMES['358']],
  ['600', STUD_NAMES['600']],
];
const BOARDS = (Object.keys(BOARD_NAMES) as BoardId[]).map((b) => [b, BOARD_NAMES[b]] as const);
const LEVELS = ([0, 1, 2, 3, 4, 5] as FinishLevel[]).map((l) => [l, `Level ${l}`] as const);

/**
 * The project's wall and ceiling types: the partition schedule on the
 * drawings (A, B… or A1, 3B…). Tag walls, rooms and ceilings with a type in
 * the Measurements list; a wall with no type counts as the first one.
 */
export default function WallTypesModal(props: {
  types: WallTypes;
  /** How many measurements use each type id. */
  usage: Record<string, number>;
  onChange(t: WallTypes): void;
  onClose(): void;
}) {
  const { types, usage } = props;
  useEscape(props.onClose);
  const setWall = (id: string, patch: Partial<WallType>) =>
    props.onChange({ ...types, walls: types.walls.map((t) => (t.id === id ? { ...t, ...patch } : t)) });
  const setCeiling = (id: string, patch: Partial<CeilingType>) =>
    props.onChange({ ...types, ceilings: types.ceilings.map((t) => (t.id === id ? { ...t, ...patch } : t)) });
  const used = (id: string) => usage[id] ?? 0;

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && props.onClose()}>
      <div className="modal paintcodes-modal walltypes-modal">
        <div className="modal-title">
          Wall and ceiling types <span className="pb-sub">this project's partition schedule</span>
        </div>
        <p className="pc-help">
          One line per wall type on the drawings. Tag walls and rooms with a type in the Measurements list (or
          right-click one); a wall with no type counts as the first type here.
        </p>

        <table className="pc-table wt-table" aria-label="Wall types">
          <thead>
            <tr>
              <th>Type</th>
              <th>Name</th>
              <th>Framing</th>
              <th>Studs</th>
              <th>Spacing</th>
              <th title="Board layers on each finished face">Layers</th>
              <th>Board</th>
              <th>Insulation</th>
              <th>Finish</th>
              <th title="Board and studs run this far past the ceiling, to the deck">Past ceiling</th>
              <th aria-label="Used by" />
              <th aria-label="Delete" />
            </tr>
          </thead>
          <tbody>
            {types.walls.map((t, i) => (
              <tr key={t.id}>
                <td>
                  <input
                    className="pc-code"
                    aria-label="Type"
                    value={t.code}
                    onChange={(e) => setWall(t.id, { code: e.target.value })}
                    onBlur={() => {
                      if (!t.code.trim()) setWall(t.id, { code: `W${i + 1}` });
                    }}
                  />
                </td>
                <td>
                  <input
                    aria-label="Name"
                    placeholder="e.g. Corridor wall"
                    value={t.name}
                    onChange={(e) => setWall(t.id, { name: e.target.value })}
                  />
                </td>
                <td>
                  <Pick
                    label="Framing"
                    value={t.framing}
                    options={FRAMING}
                    onChange={(framing) =>
                      setWall(t.id, {
                        framing,
                        // Keep the stud size in step with wood / steel.
                        stud: framing === 'steel' ? (t.stud === '2x6' ? '600' : '358') : framing === 'wood' ? (t.stud === '600' ? '2x6' : '2x4') : t.stud,
                      })
                    }
                  />
                </td>
                <td>
                  <Pick
                    label="Studs"
                    value={t.stud}
                    disabled={t.framing === 'none'}
                    options={t.framing === 'steel' ? STEEL : WOOD}
                    onChange={(stud) => setWall(t.id, { stud })}
                  />
                </td>
                <td>
                  <Pick
                    label="Spacing"
                    value={t.spacingIn}
                    disabled={t.framing === 'none'}
                    options={[
                      [16, '16 in.'],
                      [24, '24 in.'],
                    ]}
                    onChange={(spacingIn) => setWall(t.id, { spacingIn })}
                  />
                </td>
                <td>
                  <Pick
                    label="Layers"
                    value={t.layers}
                    options={[
                      [1, '1'],
                      [2, '2'],
                    ]}
                    onChange={(layers) => setWall(t.id, { layers })}
                  />
                </td>
                <td>
                  <Pick label="Board" value={t.board} options={BOARDS} onChange={(board) => setWall(t.id, { board })} />
                </td>
                <td>
                  <Pick
                    label="Insulation"
                    value={t.insulation}
                    options={[
                      ['none', 'None'],
                      ['thermal', 'Thermal batts'],
                      ['sound', 'Sound batts'],
                    ]}
                    onChange={(insulation) => setWall(t.id, { insulation })}
                  />
                </td>
                <td>
                  <Pick label="Finish level" value={t.finish} options={LEVELS} onChange={(finish) => setWall(t.id, { finish })} />
                </td>
                <td className="wt-inches">
                  <NumberBox
                    value={t.extraHeightIn}
                    accept={(x) => x >= 0 && x <= 240}
                    onChange={(extraHeightIn) => setWall(t.id, { extraHeightIn })}
                  />
                  <span>in.</span>
                </td>
                <td className="pc-usage">{used(t.id) ? `${used(t.id)} used` : ''}</td>
                <td>
                  <button
                    className="pc-delete"
                    aria-label={`Delete wall type ${t.code}`}
                    title={used(t.id) ? 'Walls tagged with it go back to the first type' : 'Delete'}
                    onClick={() => props.onChange({ ...types, walls: types.walls.filter((x) => x.id !== t.id) })}
                  >
                    ×
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <button className="tool" onClick={() => props.onChange({ ...types, walls: [...types.walls, newWallType(types.walls)] })}>
          + Add wall type
        </button>

        <table className="pc-table wt-table" aria-label="Ceiling types">
          <thead>
            <tr>
              <th>Type</th>
              <th>Name</th>
              <th>Kind</th>
              <th>Board / tile</th>
              <th>Layers</th>
              <th>Finish</th>
              <th aria-label="Used by" />
              <th aria-label="Delete" />
            </tr>
          </thead>
          <tbody>
            {types.ceilings.map((t, i) => (
              <tr key={t.id}>
                <td>
                  <input
                    className="pc-code"
                    aria-label="Type"
                    value={t.code}
                    onChange={(e) => setCeiling(t.id, { code: e.target.value })}
                    onBlur={() => {
                      if (!t.code.trim()) setCeiling(t.id, { code: `CLG-${i + 1}` });
                    }}
                  />
                </td>
                <td>
                  <input
                    aria-label="Name"
                    placeholder="e.g. Office ceilings"
                    value={t.name}
                    onChange={(e) => setCeiling(t.id, { name: e.target.value })}
                  />
                </td>
                <td>
                  <Pick
                    label="Kind"
                    value={t.kind}
                    options={[
                      ['board', 'Drywall'],
                      ['grid', 'Acoustic tile and grid'],
                    ]}
                    onChange={(kind) => setCeiling(t.id, { kind })}
                  />
                </td>
                <td>
                  {t.kind === 'board' ? (
                    <Pick label="Board" value={t.board} options={BOARDS} onChange={(board) => setCeiling(t.id, { board })} />
                  ) : (
                    <Pick
                      label="Tile"
                      value={t.tile}
                      options={[
                        ['2x2', '2×2 tile'],
                        ['2x4', '2×4 tile'],
                      ]}
                      onChange={(tile) => setCeiling(t.id, { tile })}
                    />
                  )}
                </td>
                <td>
                  <Pick
                    label="Layers"
                    value={t.layers}
                    disabled={t.kind === 'grid'}
                    options={[
                      [1, '1'],
                      [2, '2'],
                    ]}
                    onChange={(layers) => setCeiling(t.id, { layers })}
                  />
                </td>
                <td>
                  <Pick
                    label="Finish level"
                    value={t.finish}
                    disabled={t.kind === 'grid'}
                    options={LEVELS}
                    onChange={(finish) => setCeiling(t.id, { finish })}
                  />
                </td>
                <td className="pc-usage">{used(t.id) ? `${used(t.id)} used` : ''}</td>
                <td>
                  <button
                    className="pc-delete"
                    aria-label={`Delete ceiling type ${t.code}`}
                    title={used(t.id) ? 'Ceilings tagged with it go back to the first type' : 'Delete'}
                    onClick={() => props.onChange({ ...types, ceilings: types.ceilings.filter((x) => x.id !== t.id) })}
                  >
                    ×
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <button
          className="tool"
          onClick={() => props.onChange({ ...types, ceilings: [...types.ceilings, newCeilingType(types.ceilings)] })}
        >
          + Add ceiling type
        </button>

        <div className="modal-actions">
          <button className="tool go-button" onClick={props.onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
