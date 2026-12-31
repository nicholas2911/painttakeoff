import { useMovable } from '../useMovable';
import { useSelectOnFocus } from '../useSelectOnFocus';
import { parseNumber } from './NumberBox';
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { useWindowFrame, WindowBar } from './OwnWindow';
import { isListKey } from './sideWindow';
import { choiceName, choiceOf, listSections, sectionOf, shapeOf, takesOpenings } from '../measure/choices';
import type {
  CountAs,
  CountMeasurement,
  Measurement,
  OpeningMeasurement,
  OpeningSizes,
} from '../measure/measureStore';
import { openingFacesM2, wallSides } from '../measure/measureStore';
import { activeTool } from '../tools/registry';
import {
  formatArea,
  formatLength,
  parseLengthToMeters,
  type UnitSystem,
} from '../measure/units';

export { formatArea };

const SQFT_PER_M2 = 10.7639;

/** Gross wall area of a wall/room row, honoring per-row heights. */
export function rowWallArea(m: Measurement, defaultHeightM: number): number {
  if (m.kind === 'area' && m.wallsOff) return 0;
  if (m.kind === 'area') return m.perimeterM * m.wallHeightM;
  if (m.kind === 'length') return m.totalMeters * (m.wallHeightM ?? defaultHeightM) * wallSides(m);
  return 0;
}

/** Openings assigned to a given row (or unassigned → page-level). */
export function openingsFor(items: Measurement[], assignedTo: string | null): OpeningMeasurement[] {
  return items.filter(
    (m): m is OpeningMeasurement => m.kind === 'opening' && m.assignedTo === assignedTo,
  );
}

/** Small inline number editor for sq-ft-style values (stored in m²). */
function AreaInput(props: {
  m2: number;
  units: UnitSystem;
  title?: string;
  onCommit(m2: number): void;
}) {
  const shown =
    props.units === 'metric'
      ? props.m2.toFixed(1)
      : String(Math.round(props.m2 * SQFT_PER_M2));
  const [text, setText] = useState<string | null>(null);
  const select = useSelectOnFocus();
  return (
    <input
      className="mp-height"
      title={props.title ?? 'Square feet'}
      value={text ?? shown}
      onFocus={(e) => {
        setText(shown);
        select.soon(e.currentTarget);
      }}
      onChange={(e) => {
        select.cancel();
        setText(e.target.value);
      }}
      onBlur={() => {
        select.cancel();
        // Untouched: keep the exact size, not the rounded one shown.
        const x = text !== null && text !== shown ? parseNumber(text) : NaN;
        if (Number.isFinite(x) && x >= 0 && x < 10000) {
          props.onCommit(props.units === 'metric' ? x : x / SQFT_PER_M2);
        }
        setText(null);
      }}
      onKeyDown={(e) => {
        select.now();
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
        if (e.key === 'Escape') setText(null);
      }}
      onClick={(e) => e.stopPropagation()}
    />
  );
}

/** Small inline height editor (8', 9 ft, 2.4…). */
function HeightInput(props: {
  meters: number;
  units: UnitSystem;
  onCommit(meters: number): void;
}) {
  const shown = formatLength(props.meters, props.units);
  const [text, setText] = useState<string | null>(null);
  const select = useSelectOnFocus();
  return (
    <input
      className="mp-height"
      title="Ceiling height for this row"
      aria-label="Height"
      value={text ?? shown}
      onFocus={(e) => {
        setText(shown);
        select.soon(e.currentTarget);
      }}
      onChange={(e) => {
        select.cancel();
        setText(e.target.value);
      }}
      onBlur={() => {
        select.cancel();
        // Untouched (just focused and left) → no commit: that would pin a
        // wall that follows the default and add a history entry.
        let parsed = text !== null && text !== shown ? parseLengthToMeters(text, props.units) : null;
        // Metric heights are often typed in mm, as plans print them (2400).
        if (parsed !== null && props.units === 'metric' && parsed >= 100 && /^\s*\d+\s*$/.test(text ?? '')) parsed /= 1000;
        if (parsed !== null && parsed > 0 && parsed < 100) props.onCommit(parsed);
        setText(null);
      }}
      onKeyDown={(e) => {
        select.now();
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
        if (e.key === 'Escape') setText(null);
      }}
      onClick={(e) => e.stopPropagation()}
    />
  );
}

interface PanelPage {
  pageNum: number;
  label: string;
  items: Measurement[];
}

/** Core kinds, or the id of a tool's own section (Paint: 'outside'). */
type KindFilter = 'all' | 'walls' | 'ceilings' | 'trim' | 'rooms' | 'openings' | 'counts' | (string & {});

interface PanelProps {
  /** Its own window, when it isn't on the plan. */
  win: Window | null;
  dark: boolean;
  pageLabel: string;
  /** Into its own window, or back on the plan. */
  onMoveOut(): void;
  items: Measurement[];
  /** Every project page (1-based, labelled) with its measurements. */
  pages: PanelPage[];
  currentPage: number;
  onGotoPage(pageNum: number): void;
  units: UnitSystem;
  selectedId: string | null;
  defaultHeightM: number;
  openingSizes: OpeningSizes;
  deduct: boolean;
  onDefaultHeightChange(meters: number): void;
  onOpeningSizesChange(s: OpeningSizes): void;
  onToggleDeduct(): void;
  onSelect(id: string | null): void;
  onRename(id: string, label: string): void;
  /** Show measurement names as canvas labels on the plan. */
  showNamesOnPlan: boolean;
  onToggleShowNames(): void;
  onSetHeight(id: string, meters: number): void;
  /** Several at once, as one step to undo. */
  onSetHeights(ids: string[], meters: number): void;
  /** Trade tools' own bits: under each row, and above the list. */
  rowExtra?(m: Measurement): React.ReactNode;
  /** A count's colour, when the tool on screen gives it one. */
  countColor?(m: Measurement): string | undefined;
  panelExtra?: React.ReactNode;
  /** The line shown when a tool's section is the filter: its totals. */
  sectionNote?(sectionId: string, rows: Measurement[], all: Measurement[]): string;
  onSetOpeningSf(id: string, m2: number): void;
  onSetOpeningAssignment(id: string, assignedTo: string | null): void;
  onSetCountAs(id: string, countAs: CountAs): void;
  /** The user looked at a room marked to check. */
  onChecked(id: string): void;
  onDelete(id: string): void;
  /** Right-click on a row: the measurement's menu. */
  onRowMenu?(id: string, clientX: number, clientY: number): void;
  /** Copy this page's measurements to other pages (typical floors). */
  onCopyToPages?(): void;
  onClose(): void;
}

function Section(props: {
  title: string;
  count: number;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(true);
  return (
    <div className="mp-section">
      <button className="mp-section-header" onClick={() => setOpen(!open)}>
        <span>{open ? '▾' : '▸'}</span>
        <span className="mp-section-title">{props.title}</span>
        <span className="mp-section-count">{props.count}</span>
      </button>
      {open && props.children}
    </div>
  );
}

export default function MeasurementsPanel(props: PanelProps) {
  const { items, units, deduct } = props;
  const movable = useMovable<HTMLDivElement>('list', '.mp-header');
  const { win } = props;
  const title = `Measurements · ${props.pageLabel}`;
  const frame = useWindowFrame(win, 'measurements-list', title, props.dark, (e) => {
    const at = win?.document.activeElement;
    if (at?.closest('input:not([type=checkbox]), select, textarea, .measure-menu')) return;
    if (e.key.toLowerCase() === 'p' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      if (e.shiftKey) props.onMoveOut();
      else props.onClose();
    } else if (isListKey(e)) {
      e.preventDefault();
      window.dispatchEvent(new KeyboardEvent('keydown', { key: e.key, code: e.code, shiftKey: e.shiftKey, ctrlKey: e.ctrlKey, metaKey: e.metaKey, cancelable: true }));
    }
  });
  // What some buttons here open (wall types, copy to other pages) is in the
  // main window: bring that one to the front.
  const toMain = () => {
    const open = () => document.querySelectorAll('.modal').length;
    const before = open();
    window.setTimeout(() => {
      if (open() <= before) return;
      const bridge = window.painttakeoff?.sideWindow;
      if (bridge) bridge.act('main', 'measurements-list');
      else window.focus();
    }, 120);
  };
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState('');
  // Session-only filters. pageChoice null = follow the viewer's page.
  const [kindFilter, setKindFilter] = useState<KindFilter>('all');
  const [pageChoice, setPageChoice] = useState<number | 'all' | null>(null);

  const effPage = pageChoice ?? props.currentPage;
  const multiPage = effPage !== props.currentPage;
  /** The usual height was just changed: this page's walls and rooms still at
   *  the old one are offered the new one. */
  const [oldDefault, setOldDefault] = useState<{ m: number; page: number } | null>(null);
  const atOldDefault =
    oldDefault && oldDefault.page === props.currentPage && Math.abs(oldDefault.m - props.defaultHeightM) > 0.001
      ? items.filter(
          (m) =>
            ((m.kind === 'area' && !m.wallsOff) || (m.kind === 'length' && (m.purpose ?? 'wall') === 'wall')) &&
            m.wallHeightM !== undefined &&
            Math.abs(m.wallHeightM - oldDefault.m) < 0.001,
        )
      : [];
  const shownPages =
    effPage === 'all'
      ? props.pages.filter((p) => p.items.length > 0)
      : props.pages.filter((p) => p.pageNum === effPage);

  const sections = listSections();
  const kindOf = (m: Measurement): Exclude<KindFilter, 'all'> =>
    sectionOf(m)
      ? sectionOf(m)!.id
      : m.kind === 'opening'
      ? 'openings'
      : m.kind === 'count'
        ? 'counts'
        : m.kind === 'ceiling'
        ? 'ceilings'
        : m.kind === 'area'
          ? 'rooms'
          : (m.purpose ?? 'wall') === 'trim'
            ? 'trim'
            : 'walls';
  const matches = (m: Measurement) => kindFilter === 'all' || kindOf(m) === kindFilter;

  // Grand totals cover everything on the pages in view (unfiltered);
  // the filtered totals below use only the rows that match the chips.
  const shownItems = shownPages.flatMap((p) => p.items);
  const grandOf = (list: Measurement[]) => {
    const ws = list.filter((m) => kindOf(m) === 'walls');
    const ts = list.filter((m) => kindOf(m) === 'trim');
    const cs = list.filter((m) => kindOf(m) === 'ceilings');
    const rs = list.filter((m) => kindOf(m) === 'rooms');
    // Doors and windows on siding (a tool section) come off it, not the
    // inside walls.
    const sidingIds = new Set(list.filter((m) => sectionOf(m)).map((m) => m.id));
    const os = list.filter(
      (m): m is OpeningMeasurement => m.kind === 'opening' && !(m.assignedTo && sidingIds.has(m.assignedTo)),
    );
    const gross = [...ws, ...rs].reduce((s, m) => s + rowWallArea(m, props.defaultHeightM), 0);
    const openM2 = os.reduce((s, m) => s + openingFacesM2(m, list), 0);
    return {
      gross,
      openM2,
      openCount: os.length,
      net: deduct ? Math.max(0, gross - openM2) : gross,
      trim: ts.reduce((s, m) => s + (m.kind === 'length' ? m.totalMeters : 0), 0),
      ceiling: cs.reduce((s, m) => s + (m.kind === 'ceiling' ? m.areaM2 : 0), 0),
      floor: rs.reduce((s, m) => s + (m.kind === 'area' ? m.floorAreaM2 : 0), 0),
    };
  };
  const grand = grandOf(shownItems);
  const filtered = grandOf(shownItems.filter(matches));

  const walls = items.filter(
    (m) => m.kind === 'length' && (m.purpose ?? 'wall') === 'wall',
  ).filter(matches);
  const trims = items.filter(
    (m) => m.kind === 'length' && m.purpose === 'trim',
  ).filter(matches);
  const ceilings = items.filter((m) => m.kind === 'ceiling' && !sectionOf(m)).filter(matches);
  const toolSections = sections.map((g) => ({ g, rows: items.filter((m) => sectionOf(m)?.id === g.id).filter(matches) }));
  const outside = toolSections.flatMap((t) => t.rows);
  /** Wall-like runs in a tool section (Paint: siding): openings can come off them. */
  const isSectionWall = (m: Measurement) => m.kind === 'length' && !!sectionOf(m) && shapeOf(choiceOf(m)!) === 'wall';
  const sidingRuns = items.filter((m) => !!sectionOf(m) && takesOpenings(m));
  /** Doors and windows taken off a wall face traced as a shape. */
  const openingsOff = (m: Measurement) =>
    deduct && takesOpenings(m) ? openingsFor(items, m.id).reduce((s, o) => s + openingFacesM2(o, items), 0) : 0;
  const rooms = items.filter((m) => m.kind === 'area').filter(matches);
  const openings = items.filter(
    (m): m is OpeningMeasurement => m.kind === 'opening',
  ).filter(matches);
  const counts = items.filter((m): m is CountMeasurement => m.kind === 'count').filter(matches);

  const filterNote: string | null =
    kindFilter === 'all'
      ? null
      : kindFilter === 'walls'
        ? `Showing walls only — total wall area ${formatArea(filtered.gross, units)}`
        : kindFilter === 'ceilings'
          ? `Showing ceilings only — ${formatArea(filtered.ceiling, units)} of ceilings`
          : kindFilter === 'trim'
            ? `Showing trim only — ${formatLength(filtered.trim, units)} of trim`
            : kindFilter === 'rooms'
              ? `Showing rooms only — ${formatArea(filtered.floor, units)} of floor`
              : sections.some((g) => g.id === kindFilter)
                ? (props.sectionNote?.(kindFilter, shownItems.filter(matches), shownItems) ??
                  `Showing ${sections.find((g) => g.id === kindFilter)!.label!.toLowerCase()} only`)
              : kindFilter === 'counts'
                ? `Showing counts only — ${shownItems.filter(matches).reduce((s, m) => s + (m.kind === 'count' ? m.points.length : 0), 0)} symbols`
              : `Showing openings only — ${filtered.openCount} opening${filtered.openCount === 1 ? '' : 's'} (${formatArea(filtered.openM2, units)})`;

  const commitRename = (id: string) => {
    const label = editText.trim();
    if (label) props.onRename(id, label);
    setEditingId(null);
  };

  const labelOf = (m: Measurement) => {
    const startRename = () => {
      setEditingId(m.id);
      setEditText(m.label);
    };
    return editingId === m.id ? (
      <input
        className="mp-rename"
        autoFocus
        placeholder="Name this — e.g. North wall, office 3"
        value={editText}
        onFocus={(e) => e.currentTarget.select()}
        onChange={(e) => setEditText(e.target.value)}
        onBlur={() => commitRename(m.id)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commitRename(m.id);
          if (e.key === 'Escape') setEditingId(null);
        }}
        onClick={(e) => e.stopPropagation()}
      />
    ) : (
      <span
        className="mp-label"
        title="Click or double-click to rename"
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key !== 'Enter') return;
          e.preventDefault();
          e.stopPropagation();
          startRename();
        }}
        onClick={(e) => {
          e.stopPropagation();
          startRename();
        }}
        onDoubleClick={(e) => {
          e.stopPropagation();
          startRename();
        }}
      >
        {dotClass(m) !== '' && <span className={`mp-dot ${dotClass(m)}`} style={dotStyle(m)} aria-hidden />}
        {m.label}
      </span>
    );
  };

  /** Color-dot class per kind — matches the canvas color language. */
  const dotClass = (m: Measurement): string => {
    if (m.kind === 'opening') return ''; // openings already have a typed dot
    const sec = sectionOf(m);
    if (sec) return `${sec.id} c-${choiceOf(m)}`;
    if (m.kind === 'count') return 'count';
    if (m.kind === 'ceiling') return 'ceiling';
    if (m.kind === 'area') return 'room';
    return (m.purpose ?? 'wall') === 'trim' ? 'trim' : 'wall';
  };

  const dotStyle = (m: Measurement) => {
    const background = props.countColor?.(m);
    return background ? { background } : undefined;
  };

  /** One-line size for compact (cross-page) rows. */
  const sizeOf = (m: Measurement): string => {
    if (m.kind === 'length')
      return shapeOf(choiceOf(m)!) === 'trim'
        ? formatLength(m.totalMeters, units)
        : formatArea(m.totalMeters * (m.wallHeightM ?? props.defaultHeightM) * wallSides(m), units);
    if (m.kind === 'ceiling') return formatArea(m.areaM2, units);
    if (m.kind === 'area') return formatArea(m.floorAreaM2, units);
    if (m.kind === 'count') return `× ${m.points.length}`;
    return `−${formatArea(m.sfM2, units)}`;
  };

  const rowShell = (m: Measurement, children: React.ReactNode) => {
    return (
    <div
      key={m.id}
      className={`mp-row ${m.id === props.selectedId ? 'selected' : ''}`}
      onClick={() => props.onSelect(m.id)}
      onContextMenu={(e) => {
        if (!props.onRowMenu) return;
        e.preventDefault();
        props.onSelect(m.id);
        props.onRowMenu(m.id, e.clientX, e.clientY);
      }}
    >
      <div className="mp-main">
        {children}
        {props.rowExtra?.(m)}
      </div>
      <button
        className="mp-trash"
        title="Delete"
        onClick={(e) => {
          e.stopPropagation();
          props.onDelete(m.id);
        }}
      >
        🗑
      </button>
    </div>
  );
  };

  /** Wall/room rows with gross → assigned openings → net. */
  const wallLikeRow = (m: Measurement & { kind: 'length' | 'area' }) => {
    const off = m.kind === 'area' && m.wallsOff;
    const gross = rowWallArea(m, props.defaultHeightM);
    const assigned = openingsFor(items, m.id);
    const openingsM2 = assigned.reduce((s, o) => s + openingFacesM2(o, items), 0);
    const net = deduct ? Math.max(0, gross - openingsM2) : gross;
    return rowShell(m, (
      <>
        <div className="mp-row-top">
          {labelOf(m)}
          <span className="mp-value">
            {openingsM2 > 0 && deduct ? (
              <>
                <em className="mp-net-note">−{formatArea(openingsM2, units)}</em>{' '}
                {formatArea(net, units)}
              </>
            ) : (
              formatArea(gross, units)
            )}
          </span>
          <HeightInput
            meters={m.kind === 'area' ? m.wallHeightM : (m.wallHeightM ?? props.defaultHeightM)}
            units={units}
            onCommit={(h) => props.onSetHeight(m.id, h)}
          />
        </div>
        <span className="mp-sub">
          {m.kind === 'length'
            ? `${formatLength(m.totalMeters, units)} long${wallSides(m) === 2 ? ' · both sides' : ''}`
            : `${formatArea(m.floorAreaM2, units)} floor · ~${formatLength(m.perimeterM, units)} around`}
          {m.kind === 'length' && m.purpose && m.purpose !== 'wall'
            ? ` · ${choiceName(m.purpose).toLowerCase()}`
            : off
              ? ' · walls drawn separately'
              : ' · wall area'}
        </span>
        {m.kind === 'area' && m.check && (
          <span className="mp-check">
            <span>
              {m.check.planM2 !== undefined
                ? `⚠ The plan says ${formatArea(m.check.planM2, units)}. Check the floor and the distance around.`
                : '⚠ Not checked: the app found no printed size to compare it with. Check it against the plan.'}
            </span>
            <button
              className="tool"
              title="You’ve checked this room: take the mark off"
              onClick={(e) => {
                e.stopPropagation();
                props.onChecked(m.id);
              }}
            >
              It’s right
            </button>
          </span>
        )}
      </>
    ));
  };

  const panel = (
    <div className={win ? 'measure-panel alone' : 'measure-panel movable'} ref={win ? undefined : movable} onClick={win ? toMain : undefined}>
      <div className="mp-header">
        <span>Measurements on this page</span>
        <button
          className="tool mp-out"
          onClick={props.onMoveOut}
          title={win ? 'Close this window and show the list on the plan (Shift+P)' : 'Open the list in a window you can put on another monitor (Shift+P)'}
        >
          {win ? 'Put it on the plan' : 'Own window'}
        </button>
        {!win && <button className="mp-close" onClick={props.onClose} title="Close panel">✕</button>}
      </div>
      <div className="mp-default-height">
        <span>Default ceiling height</span>
        <HeightInput
          meters={props.defaultHeightM}
          units={units}
          onCommit={(h) => {
            if (Math.abs(h - props.defaultHeightM) > 0.001) setOldDefault({ m: props.defaultHeightM, page: props.currentPage });
            props.onDefaultHeightChange(h);
          }}
        />
      </div>
      {atOldDefault.length > 0 && oldDefault && (
        <div className="mp-copy mp-heights" role="status">
          <span>
            {atOldDefault.length === 1 ? 'One wall or room' : `${atOldDefault.length} walls and rooms`} on this page{' '}
            {atOldDefault.length === 1 ? 'is' : 'are'} still {formatLength(oldDefault.m, units)}.
          </span>
          <button
            className="tool"
            onClick={() => {
              props.onSetHeights(atOldDefault.map((m) => m.id), props.defaultHeightM);
              setOldDefault(null);
            }}
          >
            Make {atOldDefault.length === 1 ? 'it' : 'them'} {formatLength(props.defaultHeightM, units)}
          </button>
        </div>
      )}
      {props.panelExtra}
      <label className="mp-names-toggle">
        <input
          type="checkbox"
          checked={props.showNamesOnPlan}
          onChange={props.onToggleShowNames}
        />
        <span>Show names on the plan</span>
      </label>
      {props.onCopyToPages && !multiPage && items.length > 0 && props.pages.length > 1 && (
        <div className="mp-copy">
          <button
            className="tool"
            onClick={props.onCopyToPages}
            title="Floors that repeat: copy this page's measurements onto the other floors' pages"
          >
            Copy to other pages…
          </button>
        </div>
      )}
      <div className="mp-filters">
        <div className="mp-chips">
          {(
            [
              ['all', 'All'],
              ['walls', 'Walls'],
              ['ceilings', 'Ceilings'],
              ['trim', 'Trim'],
              ['rooms', 'Rooms'],
              ...sections.map((g) => [g.id, g.label ?? g.id] as const),
              ['openings', 'Openings'],
              ['counts', 'Counts'],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              className={`mp-chip ${kindFilter === value ? 'active' : ''}`}
              onClick={() => setKindFilter(value)}
            >
              {label}
            </button>
          ))}
        </div>
        <select
          className="mp-page-filter"
          title="Which pages to list"
          value={pageChoice === null ? String(props.currentPage) : String(pageChoice)}
          onChange={(e) =>
            setPageChoice(e.target.value === 'all' ? 'all' : parseInt(e.target.value, 10))
          }
        >
          <option value="all">All pages</option>
          {props.pages.map((p) => (
            <option key={p.pageNum} value={p.pageNum}>
              {p.label}
            </option>
          ))}
        </select>
      </div>
      <div className="mp-list">
        {multiPage ? (
          <div className="mp-xpage">
            {shownPages.every((p) => p.items.filter(matches).length === 0) && (
              <div className="mp-empty">Nothing matches here yet.</div>
            )}
            {shownPages.map((p) => {
              const rows = p.items.filter(matches);
              if (rows.length === 0) return null;
              return (
                <div key={p.pageNum} className="mp-xpage-group">
                  <div className="mp-xpage-title">{p.label}</div>
                  {rows.map((m) => (
                    <div
                      key={m.id}
                      className={`mp-row mp-row-x ${m.id === props.selectedId ? 'selected' : ''}`}
                      title="Jump to this measurement"
                      onClick={() => {
                        props.onGotoPage(p.pageNum);
                        props.onSelect(m.id);
                      }}
                    >
                      <span className={`mp-dot ${m.kind === 'opening' ? 'opening' : dotClass(m)}`} style={dotStyle(m)} />
                      <span className="mp-label-static">{m.label}</span>
                      <span className="mp-value">{sizeOf(m)}</span>
                    </div>
                  ))}
                </div>
              );
            })}
          </div>
        ) : (
          <>
        {items.length === 0 && (
          <div className="mp-empty">
            Nothing measured on this page yet. Use <strong>Measure</strong>,{' '}
            <strong>Quick Area</strong>, <strong>Openings</strong> or <strong>Count</strong>.
          </div>
        )}
        {items.length > 0 && [...walls, ...rooms, ...ceilings, ...trims, ...outside, ...openings, ...counts].length === 0 && (
          <div className="mp-empty">Nothing matches this filter on this page.</div>
        )}

        {walls.length > 0 && (
          <Section title="Walls" count={walls.length}>
            {walls.map((m) => wallLikeRow(m as Measurement & { kind: 'length' | 'area' }))}
          </Section>
        )}

        {rooms.length > 0 && (
          <Section title="Rooms (Quick Area)" count={rooms.length}>
            {rooms.map((m) => wallLikeRow(m as Measurement & { kind: 'length' | 'area' }))}
          </Section>
        )}

        {ceilings.length > 0 && (
          <Section title="Ceilings" count={ceilings.length}>
            {ceilings.map((m) =>
              m.kind === 'ceiling'
                ? rowShell(m, (
                    <>
                      <div className="mp-row-top">
                        {labelOf(m)}
                        <span className="mp-value">{formatArea(m.areaM2, units)}</span>
                      </div>
                      <span className="mp-sub">{formatLength(m.perimeterM, units)} around</span>
                    </>
                  ))
                : null,
            )}
          </Section>
        )}

        {trims.length > 0 && (
          <Section title="Trim" count={trims.length}>
            {trims.map((m) =>
              m.kind === 'length'
                ? rowShell(m, (
                    <>
                      <div className="mp-row-top">
                        {labelOf(m)}
                        <span className="mp-value">{formatLength(m.totalMeters, units)}</span>
                      </div>
                      <span className="mp-sub">priced per length</span>
                    </>
                  ))
                : null,
            )}
          </Section>
        )}

        {toolSections.map(({ g, rows }) => rows.length > 0 && (
          <Section key={g.id} title={g.label ?? g.id} count={rows.length}>
            {rows.map((m) =>
              isSectionWall(m)
                ? wallLikeRow(m as Measurement & { kind: 'length' })
                : m.kind === 'length'
                  ? rowShell(m, (
                      <>
                        <div className="mp-row-top">
                          {labelOf(m)}
                          <span className="mp-value">{formatLength(m.totalMeters, units)}</span>
                        </div>
                        <span className="mp-sub">{choiceName(choiceOf(m)!).toLowerCase()} · priced per length</span>
                      </>
                    ))
                  : m.kind === 'ceiling'
                    ? rowShell(m, (
                        <>
                          <div className="mp-row-top">
                            {labelOf(m)}
                            <span className="mp-value">
                              {openingsOff(m) > 0 && <em className="mp-net-note">−{formatArea(openingsOff(m), units)}</em>}{' '}
                              {formatArea(Math.max(0, m.areaM2 - openingsOff(m)), units)}
                            </span>
                          </div>
                          <span className="mp-sub">{choiceName(choiceOf(m)!).toLowerCase()} · {formatLength(m.perimeterM, units)} around</span>
                        </>
                      ))
                    : null,
            )}
          </Section>
        ))}

        {counts.length > 0 && (
          <Section title="Counts" count={counts.length}>
            {counts.map((m) =>
              rowShell(m, (
                <>
                  <div className="mp-row-top">
                    {labelOf(m)}
                    <span className="mp-value">× {m.points.length}</span>
                    {!activeTool().ownCounts && <select
                      className="mp-assign mp-count-as"
                      value={m.countAs}
                      title="What this count is priced as"
                      aria-label={`Count ${m.label} as`}
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) => props.onSetCountAs(m.id, e.target.value as CountAs)}
                    >
                      <option value="none">Just a tally</option>
                      <option value="door">Doors &amp; frames</option>
                      <option value="window">Window casings</option>
                    </select>}
                  </div>
                  {!activeTool().ownCounts && <span className="mp-sub">
                    {m.countAs === 'none'
                      ? 'counted only — not priced'
                      : `priced as ${m.points.length} ${m.countAs === 'door' ? 'door' : 'window casing'}${m.points.length === 1 ? '' : 's'} (Doors & frames)`}
                  </span>}
                </>
              )),
            )}
          </Section>
        )}

        <Section title="Openings (deduct)" count={openings.length}>
          <label className="mp-deduct-toggle" onClick={(e) => e.stopPropagation()}>
            <input type="checkbox" checked={deduct} onChange={props.onToggleDeduct} />
            <span>
              Deduct openings from wall area
              {!deduct && <em> — paused, net = gross</em>}
            </span>
          </label>
          <div className="mp-opening-sizes">
            <span>Default sizes ({units === 'metric' ? 'm²' : 'sq ft'}):</span>
            {(['door', 'window', 'slider'] as const).map((t) => (
              <label key={t}>
                <span className="mp-size-name">{t}</span>
                <AreaInput
                  m2={props.openingSizes[t]}
                  units={units}
                  title={`Default ${t} size`}
                  onCommit={(m2) =>
                    props.onOpeningSizesChange({ ...props.openingSizes, [t]: m2 })
                  }
                />
              </label>
            ))}
          </div>
          {openings.map((m) =>
            rowShell(m, (
              <>
                <div className="mp-row-top">
                  <span className={`mp-opening-dot ${m.openType}`} />
                  {labelOf(m)}
                  <AreaInput
                    m2={m.sfM2}
                    units={units}
                    title="Size of this opening"
                    onCommit={(m2) => props.onSetOpeningSf(m.id, m2)}
                  />
                  <select
                    className="mp-assign"
                    value={m.assignedTo ?? ''}
                    title="What does this opening come out of?"
                    aria-label={`What ${m.label} comes out of`}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) =>
                      props.onSetOpeningAssignment(m.id, e.target.value || null)
                    }
                  >
                    <option value="">Whole page</option>
                    {[...walls, ...rooms, ...sidingRuns.filter((w) => !walls.includes(w))].map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.label}
                      </option>
                    ))}
                  </select>
                </div>
                <span className="mp-sub">
                  {m.openType} · subtracts {formatArea(m.sfM2, units)}
                  {m.assignedTo
                    ? ` from ${items.find((w) => w.id === m.assignedTo)?.label ?? 'row'}`
                    : ' from the page total'}
                </span>
              </>
            )),
          )}
        </Section>
          </>
        )}
      </div>

      {shownItems.length > 0 && (
        <div className={`mp-totals ${kindFilter !== 'all' || multiPage ? 'muted' : ''}`}>
          {filterNote && <div className="mp-filter-note">{filterNote}</div>}
          <div className="mp-total-row">
            <span>Gross wall area</span>
            <strong>{formatArea(grand.gross, units)}</strong>
          </div>
          <div className="mp-total-row">
            <span>{deduct ? `Openings (${grand.openCount})` : 'Openings (paused)'}</span>
            <strong>{deduct ? `− ${formatArea(grand.openM2, units)}` : '—'}</strong>
          </div>
          <div className="mp-total-row grand">
            <span>Net wall area</span>
            <strong>{formatArea(grand.net, units)}</strong>
          </div>
          {(grand.trim > 0 || grand.ceiling > 0 || grand.floor > 0) && (
            <div className="mp-total-row mp-total-minor">
              <span>
                {grand.trim > 0 && <>Trim {formatLength(grand.trim, units)}</>}
                {grand.trim > 0 && grand.ceiling > 0 && ' · '}
                {grand.ceiling > 0 && <>Ceiling {formatArea(grand.ceiling, units)}</>}
                {(grand.trim > 0 || grand.ceiling > 0) && grand.floor > 0 && ' · '}
                {grand.floor > 0 && <>Floor {formatArea(grand.floor, units)}</>}
              </span>
            </div>
          )}
        </div>
      )}

      <div className="mp-legend">
        <span><i className="mp-dot wall" /> walls</span>
        <span><i className="mp-dot ceiling" /> ceilings</span>
        <span><i className="mp-dot trim" /> trim</span>
        <span><i className="mp-dot room" /> rooms</span>
        <span><i className="mp-dot opening" /> openings</span>
        <span><i className="mp-dot count" /> counts</span>
      </div>
    </div>
  );
  if (!win) return panel;
  return createPortal(
    <div className="side-window">
      <WindowBar name="measurements-list" title={title} frame={frame} onClose={props.onClose} />
      {panel}
    </div>,
    win.document.body,
  );
}
