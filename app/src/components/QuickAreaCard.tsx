import { useMovable } from '../useMovable';
import NumberBox from './NumberBox';
import { formatArea } from './MeasurementsPanel';
import type { UnitSystem } from '../measure/units';

const SQFT_PER_M2 = 10.7639;

/** How a plan measures a room's area: to the inside faces of the walls
 *  (what you paint), to the wall centres, or to the outside of the walls. */
export type AreaConvention = 'net' | 'centre' | 'outside';
const CONVENTION_LABEL: Record<AreaConvention, string> = {
  net: 'inside faces',
  centre: 'wall centres',
  outside: 'outside of the walls',
};
/** Within this of the printed area counts as a match. */
const MATCH = 0.05;

export interface QaValues {
  name: string;
  floorAreaM2: number;
  perimeterM: number;
  wallHeightM: number;
  /** The room area printed on the plan inside this room, if any.
   *  pageConvention: how this sheet's other rooms matched their printed
   *  areas, when one did; pageSure: enough of them did to hold every room
   *  on the sheet to it. */
  printed?: { m2: number; text: string; rooms: number; pageConvention?: AreaConvention; pageSure?: boolean } | null;
  /** The plan was read and has no size printed in this room. */
  noSize?: boolean;
  /** Wall area to add to the floor area to reach the wall centres / the
   *  outside of the walls (m²). */
  bandsM2?: { centre: number; outside: number } | null;
  /** What the blue area itself came to, before any number was typed over. */
  filled?: { floorAreaM2: number; perimeterM: number };
}

/** The floor area under each convention (m²). */
export function conventionAreas(v: Pick<QaValues, 'floorAreaM2' | 'bandsM2'>): Record<AreaConvention, number> | null {
  if (!v.bandsM2) return null;
  return { net: v.floorAreaM2, centre: v.floorAreaM2 + v.bandsM2.centre, outside: v.floorAreaM2 + v.bandsM2.outside };
}

/** The convention whose area is within 5% of the printed one: the sheet's
 *  own convention (learned from its other rooms) when it fits, else the
 *  closest. When the sheet's own is sure, only that one counts: a room 10%
 *  short to the inside faces often fits "to the wall centres" by luck. */
export function matchConvention(
  areas: Record<AreaConvention, number> | null,
  printedM2: number,
  netM2: number,
  preferred?: AreaConvention,
  sure = false,
): { key: AreaConvention; gap: number } | null {
  const all: Partial<Record<AreaConvention, number>> = areas ?? { net: netM2 };
  if (preferred && all[preferred] !== undefined) {
    const gap = all[preferred]! / printedM2 - 1;
    if (Math.abs(gap) <= MATCH) return { key: preferred, gap };
    if (sure) return null;
  }
  let best: { key: AreaConvention; gap: number } | null = null;
  for (const [key, m2] of Object.entries(all) as [AreaConvention, number][]) {
    const gap = m2 / printedM2 - 1;
    if (Math.abs(gap) <= MATCH && (!best || Math.abs(gap) < Math.abs(best.gap))) best = { key, gap };
  }
  return best;
}

/** How this sheet prints its rooms, from the ones that matched so far (the
 *  newest last): the most common way, and sure once it's two ahead. */
export function sheetConvention(matched: readonly AreaConvention[]): { key?: AreaConvention; sure: boolean } {
  const n = { net: 0, centre: 0, outside: 0 };
  for (const k of matched) n[k]++;
  const top = Math.max(n.net, n.centre, n.outside);
  const key = [...matched].reverse().find((k) => n[k] === top);
  const next = Math.max(0, ...(Object.keys(n) as AreaConvention[]).filter((k) => k !== key).map((k) => n[k]));
  return { key, sure: top - next >= 2 };
}

/** A room someone still has to look at, while a number from its blue area is
 *  in use; null when all is well. planM2: the plan's area, which the blue
 *  area doesn't fit; without it, the plan had no size to compare with. The
 *  plan prints no distance around, and the walls are priced from that. */
export function roomToCheck(v: QaValues): { planM2?: number } | null {
  const { printed, filled } = v;
  if (!filled) return null;
  const typedAround = Math.abs(v.perimeterM - filled.perimeterM) > 0.005;
  if (!printed) return typedAround && Math.abs(v.floorAreaM2 - filled.floorAreaM2) > 0.005 ? null : {};
  const fits = (floorAreaM2: number) =>
    !!matchConvention(conventionAreas({ floorAreaM2, bandsM2: v.bandsM2 }), printed.m2, floorAreaM2, printed.pageConvention, printed.pageSure);
  if (fits(filled.floorAreaM2)) return null;
  return typedAround && fits(v.floorAreaM2) ? null : { planM2: printed.m2 };
}

export interface QaCutout {
  areaM2: number;
  kind?: 'flood' | 'poly';
}

/**
 * The Quick Area result card: rough numbers from the flood fill, with every
 * value editable (user correction path) and cutout management.
 */
export default function QuickAreaCard(props: {
  values: QaValues;
  cutouts: QaCutout[];
  units: UnitSystem;
  cuttingOut: boolean;
  drawingCutout: boolean;
  busy: boolean;
  /** Clicking the next room keeps this one. */
  keepGoing: boolean;
  onToggleKeepGoing(): void;
  onChange(v: QaValues): void;
  onToggleCutout(): void;
  onToggleDrawCutout(): void;
  onRemoveCutout(index: number): void;
  onAccept(): void;
  onCancel(): void;
}) {
  const movable = useMovable<HTMLDivElement>('card');
  const { values: v, units } = props;
  const wallAreaM2 = v.perimeterM * v.wallHeightM;
  // The plan's own printed area for this room, when it has one.
  const printed = v.printed ?? null;
  const gap = printed ? v.floorAreaM2 / printed.m2 - 1 : 0;
  // Two rooms' labels in one fill that's also too big: a leak, not a room.
  const leaked = !!printed && printed.rooms > 1 && gap > 0.1;
  const areas = conventionAreas(v);
  const match = printed ? matchConvention(areas, printed.m2, v.floorAreaM2, printed.pageConvention, printed.pageSure) : null;
  // No match: how far the nearest wider measurement is from the plan.
  const nearestOther =
    printed && areas && !match
      ? (['centre', 'outside'] as const)
          .map((key) => ({ key, gap: areas[key] / printed.m2 - 1 }))
          .reduce((b, c) => (Math.abs(c.gap) < Math.abs(b.gap) ? c : b))
      : null;
  // "Use plan's area" on a sheet whose rooms are printed to the wall
  // centres takes the walls back off, so the paint area stays inside faces.
  const planConvention = printed?.pageConvention ?? 'net';
  const planAreaAsNet = printed
    ? Math.max(0.1, printed.m2 - (planConvention === 'net' || !v.bandsM2 ? 0 : v.bandsM2[planConvention]))
    : 0;
  const toCheck = roomToCheck(v);
  const pct = (g: number) => `${g > 0 ? '+' : ''}${(g * 100).toFixed(0)}%`;

  // Exact values in the box's units; rounding is only for showing them, so
  // typing 312.5 isn't turned into 313 while you type.
  const areaToUi = (m2: number) => (units === 'metric' ? m2 : m2 * SQFT_PER_M2);
  const areaShow = (x: number) => (units === 'metric' ? String(parseFloat(x.toFixed(1))) : String(Math.round(x)));
  const areaFromUi = (x: number) => (units === 'metric' ? x : x / SQFT_PER_M2);
  const lenToUi = (m: number) => (units === 'metric' ? m : m / 0.3048);
  const lenShow = (x: number) => String(parseFloat(x.toFixed(units === 'metric' ? 2 : 2)));
  const lenFromUi = (x: number) => (units === 'metric' ? x : x * 0.3048);

  const numInput = (
    value: number,
    onCommit: (x: number) => void,
    width = 90,
    format: (x: number) => string = lenShow,
  ) => (
    <NumberBox
      className="qa-num"
      style={{ width }}
      value={Number.isFinite(value) ? value : 0}
      format={format}
      onChange={onCommit}
      onEnter={props.onAccept}
    />
  );

  return (
    <div className="qa-card movable" ref={movable}>
      <div className="qa-title">Quick Area <span className="qa-rough">rough estimate</span></div>

      <label className="qa-row">
        <span>Name</span>
        <input
          className="qa-name"
          value={v.name}
          onChange={(e) => props.onChange({ ...v, name: e.target.value })}
          onKeyDown={(e) => {
            // Enter keeps the room, Esc just leaves the box.
            if (e.key === 'Enter') {
              e.preventDefault();
              props.onAccept();
            } else if (e.key === 'Escape') {
              e.currentTarget.blur();
            }
          }}
        />
      </label>

      <label className="qa-row">
        <span>Floor area ({units === 'metric' ? 'm²' : 'sq ft'})</span>
        {numInput(areaToUi(v.floorAreaM2), (x) => props.onChange({ ...v, floorAreaM2: areaFromUi(x) }), 90, areaShow)}
      </label>
      {areas && (
        <div className="qa-conventions" data-testid="qa-conventions">
          Measured to the inside faces (what you paint). To the wall centres: {formatArea(areas.centre, units)} · to
          the outside of the walls: {formatArea(areas.outside, units)}
        </div>
      )}
      {!printed && v.noSize && (
        <div className="qa-around" data-testid="qa-nosize">
          No printed size found, so the app can’t check it. Make sure the blue fills the room, and check it against the plan.
        </div>
      )}
      {printed && leaked && (
        <div className="qa-printed off">
          <span>
            This fill holds <strong>{printed.rooms}</strong> rooms' printed areas and is bigger than the plan says — it
            probably leaked through a doorway. Cancel and click again, or cut out the extra.
          </span>
        </div>
      )}
      {printed && !leaked && match && (
        <div className="qa-printed ok">
          <span>
            Plan says <strong>{formatArea(printed.m2, units)}</strong>
            {match.key === 'net' ? (
              Math.abs(match.gap) <= 0.005 ? ' ✓' : <> · measured {pct(match.gap)} ✓</>
            ) : (
              <>
                {' '}— that's to the {CONVENTION_LABEL[match.key]}; we get {formatArea(areas![match.key], units)} there
                {Math.abs(match.gap) > 0.005 && <> ({pct(match.gap)})</>} ✓
                <span className="qa-printed-hint">
                  Your paint area stays at the inside faces: {formatArea(v.floorAreaM2, units)}.
                </span>
              </>
            )}
          </span>
        </div>
      )}
      {printed && !leaked && !match && (
        <div className="qa-printed off">
          <span>
            Plan says <strong>{formatArea(printed.m2, units)}</strong> · measured {pct(gap)}
            {nearestOther && (
              <>
                {' '}({pct(nearestOther.gap)} to the {CONVENTION_LABEL[nearestOther.key]})
              </>
            )}
            {printed.pageSure && nearestOther && Math.abs(nearestOther.gap) <= MATCH && (
              <span className="qa-printed-hint">
                The other rooms on this sheet are measured to the {CONVENTION_LABEL[planConvention]}, so this one looks {gap < 0 ? 'short' : 'too big'}.
              </span>
            )}
            {gap > 0.6 && <span className="qa-printed-hint">A gap that big usually means the scale is off.</span>}
            {gap < -0.4 && (
              <span className="qa-printed-hint">
                Look at the blue area: does it stop at furniture or an open doorway? Then use the plan’s area. If it fills the whole room, the scale is off.
              </span>
            )}
          </span>
          <button
            className="tool"
            title={
              planConvention === 'net'
                ? 'Set the floor area to the plan’s figure'
                : `This sheet's rooms are printed to the ${CONVENTION_LABEL[planConvention]}, so the walls are taken back off: the floor area stays what you paint`
            }
            onClick={() => props.onChange({ ...v, floorAreaM2: planAreaAsNet })}
          >
            Use plan's area{planConvention === 'net' ? '' : ` (${formatArea(planAreaAsNet, units)} inside)`}
          </button>
        </div>
      )}
      <label className="qa-row">
        <span>Perimeter, rough ({units === 'metric' ? 'm' : 'ft'})</span>
        {numInput(lenToUi(v.perimeterM), (x) => props.onChange({ ...v, perimeterM: lenFromUi(x) }))}
      </label>
      {toCheck?.planM2 !== undefined && v.perimeterM === v.filled?.perimeterM && (
        <div className="qa-around" data-testid="qa-around">
          This is the distance around the blue area, and the walls are priced from it. If the blue area isn’t the whole room, type the real distance.
        </div>
      )}
      <label className="qa-row">
        <span>Ceiling height ({units === 'metric' ? 'm' : 'ft'})</span>
        {numInput(lenToUi(v.wallHeightM), (x) => props.onChange({ ...v, wallHeightM: lenFromUi(x) }), 70)}
      </label>

      <div className="qa-result">
        Rough wall area ≈ <strong>{formatArea(wallAreaM2, units)}</strong>
        <div className="qa-result-sub">perimeter × ceiling height</div>
      </div>

      {props.cutouts.length > 0 && (
        <div className="qa-cutouts">
          {props.cutouts.map((c, i) => (
            <div className="qa-cutout" key={i}>
              <span>
                Cut-out {i + 1}
                {c.kind === 'poly' ? ' (hand-drawn)' : ''} ({formatArea(c.areaM2, units)})
              </span>
              <button onClick={() => props.onRemoveCutout(i)} title="Put it back">✕</button>
            </div>
          ))}
        </div>
      )}

      <div className="qa-cutout-buttons">
        <button
          className={`tool ${props.cuttingOut ? 'active' : ''}`}
          onClick={props.onToggleCutout}
          disabled={props.busy}
        >
          {props.cuttingOut ? 'Click inside an obstacle…' : 'Cut out an obstacle'}
        </button>
        <button
          className={`tool ${props.drawingCutout ? 'active' : ''}`}
          onClick={props.onToggleDrawCutout}
          disabled={props.busy}
          title="Trace around an obstacle yourself: click corners, double-click to finish"
        >
          {props.drawingCutout ? 'Drawing cut-out…' : 'Draw a cut-out'}
        </button>
      </div>

      <div className="modal-actions">
        <button className="tool" onClick={props.onCancel}>Cancel</button>
        <button className="tool go-button" onClick={props.onAccept} disabled={props.busy}>
          Keep this room
        </button>
      </div>
      <label className="qa-keep-going" title="Click room after room: each new click keeps the room before it. Enter keeps the last one, Esc throws it away.">
        <input type="checkbox" checked={props.keepGoing} onChange={props.onToggleKeepGoing} />
        <span>Keep going: clicking the next room keeps this one</span>
      </label>
      {!v.noSize && (
        <p className="qa-hint">
          Rough only — odd shapes or open doorways may measure better with the Measure tool.
        </p>
      )}
    </div>
  );
}

/** Default ceiling height per unit system. */
export function defaultWallHeight(units: UnitSystem): number {
  return units === 'metric' ? 2.4 : 8 * 0.3048;
}
