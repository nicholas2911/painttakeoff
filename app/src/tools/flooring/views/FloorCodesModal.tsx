import NumberBox from '../../../components/NumberBox';
import { PriceBox } from '../../shared/prices';
import { useEscape } from '../../../useEscape';
import {
  BASE_NAMES,
  isRolled,
  KIND_NAMES,
  newFloorCode,
  PATTERN_NAMES,
  TILE_SIZE_NAMES,
  tidyCode,
  UNDERLAY_NAMES,
  UNDERLAYS_FOR,
  type BaseKind,
  type FloorCode,
  type FloorKind,
  type Pattern,
  type TileSize,
} from '../floorCodes';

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

const pairs = <T extends string>(names: Record<T, string>) => (Object.keys(names) as T[]).map((k) => [k, names[k]] as const);
const KINDS = pairs(KIND_NAMES);
const PATTERNS = pairs(PATTERN_NAMES);
const SIZES = pairs(TILE_SIZE_NAMES);
const BASES = pairs(BASE_NAMES);
const ROLLS: (readonly [number, string])[] = [
  [6, '6 ft'],
  [12, '12 ft'],
  [13.5, '13½ ft'],
  [15, '15 ft'],
];

/**
 * The project's floor finishes: the finish schedule on the drawings (LVP-1,
 * T-1, CPT-1…). Tag rooms, floors and tile walls in the Measurements list;
 * an untagged room counts as the first floor finish.
 */
export default function FloorCodesModal(props: {
  codes: FloorCode[];
  /** How many measurements use each code id. */
  usage: Record<string, number>;
  onChange(c: FloorCode[]): void;
  onClose(): void;
}) {
  const { codes, usage } = props;
  useEscape(props.onClose);
  const set = (id: string, patch: Partial<FloorCode>) =>
    props.onChange(codes.map((c) => (c.id === id ? tidyCode({ ...c, ...patch }) : c)));
  const used = (id: string) => usage[id] ?? 0;

  const table = (use: 'floor' | 'wall') => {
    const list = codes.filter((c) => c.use === use);
    return (
      <table className="pc-table wt-table fc-table" aria-label={use === 'floor' ? 'Floor finishes' : 'Wall tile'}>
        <thead>
          <tr>
            <th>Code</th>
            <th>Name</th>
            <th>Kind</th>
            <th title="Pattern (boxed flooring and tile) or tile size">Pattern / size</th>
            <th title="$ per sq ft for boxed flooring and tile, per sq yd for carpet and sheet vinyl">Price</th>
            <th title="Sq ft per carton, or the roll width">Carton / roll</th>
            <th>Under it</th>
            {use === 'floor' && <th>Base</th>}
            {use === 'floor' && <th title="Patch and level the floor first">Prep</th>}
            <th aria-label="Used by" />
            <th aria-label="Delete" />
          </tr>
        </thead>
        <tbody>
          {list.map((c, i) => (
            <tr key={c.id}>
              <td>
                <input
                  className="pc-code"
                  aria-label="Code"
                  value={c.code}
                  onChange={(e) => set(c.id, { code: e.target.value })}
                  onBlur={() => {
                    if (!c.code.trim()) set(c.id, { code: `${use === 'wall' ? 'WT' : 'FL'}-${i + 1}` });
                  }}
                />
              </td>
              <td>
                <input
                  aria-label="Name"
                  placeholder={use === 'wall' ? 'e.g. Shower walls' : 'e.g. Bedroom carpet'}
                  value={c.name}
                  onChange={(e) => set(c.id, { name: e.target.value })}
                />
              </td>
              <td>
                <Pick
                  label="Kind"
                  value={c.kind}
                  disabled={use === 'wall'}
                  options={use === 'wall' ? KINDS.filter(([k]) => k === 'tile') : KINDS}
                  onChange={(kind: FloorKind) => set(c.id, { kind })}
                />
              </td>
              <td>
                <div className="fc-pair">
                {c.kind === 'plank' || c.kind === 'tile' ? (
                  <Pick label="Pattern" value={c.pattern} options={PATTERNS} onChange={(pattern: Pattern) => set(c.id, { pattern })} />
                ) : (
                  <span className="we-dim">—</span>
                )}
                {c.kind === 'tile' && (
                  <Pick label="Tile size" value={c.tileSize} options={SIZES} onChange={(tileSize: TileSize) => set(c.id, { tileSize })} />
                )}
                </div>
              </td>
              <td>
                <div className="wt-inches">
                <span>$</span>
                <PriceBox
                  path={`codes/${c.id}/price`}
                  value={c.price}
                  format={(v) => String(Math.round(v * 100) / 100)}
                  accept={(x) => x >= 0}
                  onChange={(price) => set(c.id, { price })}
                />
                <span>{isRolled(c.kind) ? '/sq yd' : '/sq ft'}</span>
                </div>
              </td>
              <td>
                <div className="wt-inches">
                {isRolled(c.kind) ? (
                  <Pick label="Roll width" value={c.rollFt} options={ROLLS} onChange={(rollFt) => set(c.id, { rollFt })} />
                ) : (
                  <>
                    <NumberBox
                      value={c.cartonSF}
                      format={(v) => String(Math.round(v * 100) / 100)}
                      accept={(x) => x > 0}
                      onChange={(cartonSF) => set(c.id, { cartonSF })}
                    />
                    <span>sq ft</span>
                  </>
                )}
                </div>
              </td>
              <td>
                <Pick
                  label="Under it"
                  value={c.underlay}
                  disabled={UNDERLAYS_FOR[c.kind].length < 2}
                  options={UNDERLAYS_FOR[c.kind].map((u) => [u, UNDERLAY_NAMES[u]] as const)}
                  onChange={(underlay) => set(c.id, { underlay })}
                />
              </td>
              {use === 'floor' && (
                <td>
                  <Pick label="Base" value={c.base} options={BASES} onChange={(base: BaseKind) => set(c.id, { base })} />
                </td>
              )}
              {use === 'floor' && (
                <td className="fc-check">
                  <input type="checkbox" aria-label="Patch and level" checked={c.prep} onChange={(e) => set(c.id, { prep: e.target.checked })} />
                </td>
              )}
              <td className="pc-usage">{used(c.id) ? `${used(c.id)} used` : ''}</td>
              <td>
                <button
                  className="pc-delete"
                  aria-label={`Delete finish ${c.code}`}
                  title={used(c.id) ? 'Areas tagged with it go back to the first finish' : 'Delete'}
                  onClick={() => props.onChange(codes.filter((x) => x.id !== c.id))}
                >
                  ×
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    );
  };

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && props.onClose()}>
      <div className="modal paintcodes-modal walltypes-modal floorcodes-modal">
        <div className="modal-title">
          Floor finishes <span className="pb-sub">this project's finish schedule</span>
        </div>
        <p className="pc-help">
          One line per floor finish on the drawings. Tag rooms and floors in the Measurements list (or right-click one);
          an untagged room counts as the first floor finish, and None leaves it out. Price the product here; setting
          materials, base and labour are in Rates.
        </p>
        {table('floor')}
        <button className="tool" onClick={() => props.onChange([...codes, newFloorCode(codes, 'floor')])}>
          + Add floor finish
        </button>

        <div className="fc-sub">Wall tile — for Tile wall runs (showers, tub surrounds, backsplashes)</div>
        {table('wall')}
        <button className="tool" onClick={() => props.onChange([...codes, newFloorCode(codes, 'wall')])}>
          + Add wall tile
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
