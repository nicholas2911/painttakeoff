import { toolsInUse } from '../tools/registry';
import { useEscape } from '../useEscape';
import { useEffect, useState, type ReactNode } from 'react';
import {
  formatLength,
  formatLengthWords,
  parseLengthToMeters,
  parseMixedNumber,
  type UnitSystem,
} from '../measure/units';

export function ModalShell(props: { title: string; children: ReactNode; onCancel: () => void; className?: string }) {
  useEscape(props.onCancel);
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && props.onCancel()}>
      <div className={`modal ${props.className ?? ''}`}>
        <div className="modal-title">{props.title}</div>
        {props.children}
      </div>
    </div>
  );
}

/**
 * The primary length input: big separate boxes that match how trades
 * actually talk — [Feet] [Inches] or [meters]. The forgiving text parser
 * still runs underneath, so "6 1/2" or "24.5" in any box just works.
 */
export function LengthBoxes(props: {
  units: UnitSystem;
  onValue(meters: number | null): void;
  onSwitchUnits(): void;
  /** Pre-fill the boxes (e.g. a dimension read off the plan). */
  initialMeters?: number | null;
  /** The user typed into a box (vs. accepting a prefill). */
  onUserEdit?(): void;
}) {
  // Feet and inches come from ONE rounded count of eighth-inches; flooring
  // metres / 0.3048 on its own turned 7 ft 0 in (2.1335999… m) into 6 ft 0 in.
  const eighths = props.initialMeters == null ? null : Math.round((props.initialMeters / 0.0254) * 8);
  const [feet, setFeet] = useState(() => (eighths == null ? '' : String(Math.floor(eighths / 96))));
  const [inches, setInches] = useState(() => (eighths == null ? '' : String((eighths % 96) / 8)));
  const [mmText, setMmText] = useState(() =>
    props.initialMeters == null ? '' : String(Math.round(props.initialMeters * 1000)),
  );

  let parsed: number | null = null;
  let touched = false;
  if (props.units === 'imperial') {
    // The boxes add their own ' and " — drop one typed at the end, and read
    // a whole length typed into Feet (10'6", 10' 6) as it is.
    const ft = feet.trim().replace(/'\s*$/, '');
    const inch = inches.trim().replace(/"\s*$/, '');
    touched = ft !== '' || inch !== '';
    if (/['"]/.test(ft) && inch === '') parsed = parseLengthToMeters(/'\s*\d+(\.\d+)?$/.test(ft) ? `${ft}"` : ft, 'imperial');
    else if (ft !== '' && inch !== '') parsed = parseLengthToMeters(`${ft}' ${inch}"`, 'imperial');
    else if (ft !== '') parsed = parseLengthToMeters(`${ft}'`, 'imperial');
    else if (inch !== '') parsed = parseLengthToMeters(`${inch}"`, 'imperial');
  } else {
    // Metric plans print dimensions in millimetres ("2520") — a bare number
    // is mm. A value with a unit suffix ("2.52 m", "2520 mm") still works.
    const t = mmText.trim().toLowerCase().replace(/,/g, '');
    touched = t !== '';
    if (t === '') parsed = null;
    else if (/^\d+(?:\.\d+)?$/.test(t)) parsed = parseFloat(t) / 1000;
    else parsed = parseLengthToMeters(t, 'metric');
  }
  const valid = parsed !== null && parsed > 0;
  // Metres typed in the millimetres box would set a scale 1000 times off.
  const metresTyped = props.units === 'metric' && valid && (parsed as number) < 0.05 && /^[\d.,\s]+$/.test(mmText);

  useEffect(() => {
    props.onValue(valid ? parsed : null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [feet, inches, mmText, props.units]);

  return (
    <div className="length-boxes">
      {props.units === 'imperial' ? (
        <div className="boxes-row">
          <label className="length-box">
            <input
              autoFocus
              value={feet}
              inputMode="decimal"
              placeholder="24"
              onChange={(e) => {
                setFeet(e.target.value);
                props.onUserEdit?.();
              }}
            />
            <span>Feet</span>
          </label>
          <label className="length-box">
            <input
              value={inches}
              inputMode="text"
              placeholder={`6 1/2`}
              onChange={(e) => {
                setInches(e.target.value);
                props.onUserEdit?.();
              }}
            />
            <span>Inches</span>
          </label>
        </div>
      ) : (
        <div className="boxes-row">
          <label className="length-box wide" key="mm">
            <input
              autoFocus
              value={mmText}
              inputMode="decimal"
              placeholder="2520"
              onChange={(e) => {
                setMmText(e.target.value);
                props.onUserEdit?.();
              }}
            />
            <span>Millimetres</span>
          </label>
        </div>
      )}
      <div className={`parse-preview ${touched && !valid ? 'invalid' : ''}`}>
        {!touched
          ? props.units === 'imperial'
            ? 'Inches can be a fraction, like 6 1/2'
            : 'Type the millimetres as printed on the plan — e.g. 2520'
          : !valid
            ? props.units === 'imperial'
              ? 'That doesn’t look like a length — try whole feet in the first box, inches in the second.'
              : 'That doesn’t look like a length — type the number as printed on the plan, like 2520.'
            : props.units === 'imperial'
              ? `= ${formatLengthWords(parsed as number, props.units)}`
              : `= ${Math.round((parsed as number) * 1000)} mm (${parseFloat(
                  (parsed as number).toFixed(3),
                )} m)`}
      </div>
      {metresTyped && (
        <div className="parse-warn" role="alert">
          That’s only {parseFloat(mmText)} mm. If you mean metres, type {parseFloat(mmText)} m.
        </div>
      )}
      <button type="button" className="unit-switch" onClick={props.onSwitchUnits}>
        {props.units === 'imperial' ? 'Work in meters instead' : 'Work in feet & inches instead'}
      </button>
    </div>
  );
}

/** Step 2: the user picked two points; ask how long that line really is. */
export function CalibrationModal(props: {
  units: UnitSystem;
  onSubmit(meters: number): void;
  onCancel(): void;
  onSwitchUnits(): void;
  /** A dimension read off the plan's text layer (prefill, never auto-accept). */
  readFromPlan?: { meters: number; text: string } | null;
  /** The user typed over the read value. */
  readEdited?: boolean;
  onEditRead?(): void;
}) {
  const [meters, setMeters] = useState<number | null>(null);
  return (
    <ModalShell title="Set the scale" onCancel={props.onCancel}>
      <p className="modal-text">How long is that line in real life?</p>
      {props.readFromPlan ? (
        props.readEdited ? (
          <p className="modal-text dim-read dim-edited">
            Edited manually — the read was “{props.readFromPlan.text}” (
            {formatLength(props.readFromPlan.meters, props.units)}).
          </p>
        ) : (
          <p className="modal-text dim-read">
            Read <strong>“{props.readFromPlan.text}”</strong> from the plan (highlighted) — check
            it, then confirm:{' '}
            <strong>{formatLength(props.readFromPlan.meters, props.units)}</strong>.
          </p>
        )
      ) : (
        <p className="modal-text dim-tip">
          Tip: while picking the two ends, you can click the written dimension on the plan
          itself — we'll read it and fill this in.
        </p>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (meters !== null && meters > 0) props.onSubmit(meters);
        }}
      >
        <LengthBoxes
          units={props.units}
          onValue={setMeters}
          onSwitchUnits={props.onSwitchUnits}
          initialMeters={props.readFromPlan?.meters ?? null}
          onUserEdit={props.onEditRead}
        />
        <div className="modal-actions">
          <button type="button" className="tool" onClick={props.onCancel}>
            Cancel
          </button>
          <button type="submit" className="tool go-button" disabled={meters === null || meters <= 0}>
            Set Scale
          </button>
        </div>
      </form>
    </ModalShell>
  );
}

/** After the scale is set: offer the double-check. */
export function AxisPromptModal(props: { onMeasure(): void; onSkip(): void }) {
  return (
    <ModalShell title="Double-check (optional, but smart)" onCancel={props.onSkip}>
      <p className="modal-text">
        Your scale is set. To be sure it’s right, measure <strong>one more thing</strong> you know
        the length of — ideally pointing the other way (up-and-down instead of side-to-side).
      </p>
      <div className="modal-actions">
        <button className="tool" onClick={props.onSkip}>
          Skip this
        </button>
        <button className="tool go-button" onClick={props.onMeasure}>
          Measure one more thing
        </button>
      </div>
    </ModalShell>
  );
}

/** Double-check: the user measured a second line; what should it be? */
export function AxisExpectedModal(props: {
  units: UnitSystem;
  measuredMeters: number;
  onSubmit(expectedMeters: number): void;
  onCancel(): void;
  onSwitchUnits(): void;
}) {
  const [meters, setMeters] = useState<number | null>(null);
  return (
    <ModalShell title="Double-check" onCancel={props.onCancel}>
      <p className="modal-text">
        That line measures <strong>{formatLength(props.measuredMeters, props.units)}</strong> with
        the current scale. How long should it really be?
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (meters !== null && meters > 0) props.onSubmit(meters);
        }}
      >
        <LengthBoxes units={props.units} onValue={setMeters} onSwitchUnits={props.onSwitchUnits} />
        <div className="modal-actions">
          <button type="button" className="tool" onClick={props.onCancel}>
            Cancel
          </button>
          <button type="submit" className="tool go-button" disabled={meters === null || meters <= 0}>
            Check it
          </button>
        </div>
      </form>
    </ModalShell>
  );
}

/** Double-check failed by more than 2%: warn, stay unconfirmed. */
export function AxisWarningModal(props: {
  units: UnitSystem;
  measuredMeters: number;
  expectedMeters: number;
  onRemeasure(): void;
  onLeaveUnverified(): void;
}) {
  const deviation =
    Math.abs(props.measuredMeters - props.expectedMeters) / props.expectedMeters;
  return (
    <ModalShell title="Hmm, that doesn’t match" onCancel={props.onLeaveUnverified}>
      <p className="modal-text warning-text">
        That line measured <strong>{formatLength(props.measuredMeters, props.units)}</strong>, but
        you said it should be{' '}
        <strong>{formatLength(props.expectedMeters, props.units)}</strong> — off by{' '}
        <strong>{(deviation * 100).toFixed(1)}%</strong>.
      </p>
      <p className="modal-text">
        The plan might be stretched, or the scale might be wrong. Best to try again — your scale is{' '}
        <strong>not confirmed</strong> yet.
      </p>
      <div className="modal-actions">
        <button className="tool" onClick={props.onLeaveUnverified}>
          Keep it anyway
        </button>
        <button className="tool go-button" onClick={props.onRemeasure}>
          Try again
        </button>
      </div>
    </ModalShell>
  );
}

/** Custom scale: metric ratio (1 : N) or imperial (X inch = 1 foot). */
export function CustomScaleModal(props: {
  onSubmit(ratio: number): void;
  onCancel(): void;
}) {
  const [ratioText, setRatioText] = useState('');
  const [inchText, setInchText] = useState('');

  // Forgiving: "1:75", "1,000", 1/4" and 1/4 in all read.
  const ratioParsed = parseMixedNumber(ratioText.replace(/^\s*1\s*:\s*/, '').replace(/,/g, ''));
  const inchParsed = parseMixedNumber(inchText.replace(/\s*(?:"|in(?:ch(?:es)?)?\.?)\s*$/i, ''));
  // X inch = 1 foot  ->  ratio = 12 / X
  const fromInch = inchParsed !== null && inchParsed > 0 ? 12 / inchParsed : null;
  const ratio =
    ratioParsed !== null && ratioParsed > 0 ? ratioParsed : fromInch;
  const touched = ratioText.trim() !== '' || inchText.trim() !== '';
  const valid = ratio !== null && ratio >= 1 && ratio <= 10000;

  let preview = 'Fill in either box — e.g. 75 on the left, or 3/16 on the right.';
  if (touched && !valid) preview = 'That doesn’t look like a scale — try 75, or 1/4.';
  else if (valid && ratio !== null) {
    preview =
      ratio >= 12
        ? `= 1:${parseFloat(ratio.toFixed(2))} — 1 mm on paper = ${parseFloat((ratio).toFixed(1))} mm in real life (1 inch = ${parseFloat((ratio / 12).toFixed(2))} ft)`
        : `= 1:${parseFloat(ratio.toFixed(2))}`;
  }

  return (
    <ModalShell title="Custom scale" onCancel={props.onCancel}>
      <p className="modal-text">
        Type the scale exactly as it’s printed on the plan — either way works.
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (valid && ratio !== null) props.onSubmit(ratio);
        }}
      >
        <div className="custom-scale-row">
          <label className="length-box">
            <div className="custom-scale-metric">
              <span className="cs-one">1 :</span>
              <input
                autoFocus
                value={ratioText}
                inputMode="decimal"
                placeholder="75"
                onChange={(e) => {
                  setRatioText(e.target.value);
                  if (e.target.value.trim()) setInchText('');
                }}
              />
            </div>
            <span>Metric ratio</span>
          </label>
          <div className="cs-or">or</div>
          <label className="length-box">
            <div className="custom-scale-metric">
              <input
                value={inchText}
                inputMode="text"
                placeholder="3/16"
                onChange={(e) => {
                  setInchText(e.target.value);
                  if (e.target.value.trim()) setRatioText('');
                }}
              />
              <span className="cs-one">inch = 1 foot</span>
            </div>
            <span>Imperial</span>
          </label>
        </div>
        <div className={`parse-preview ${touched && !valid ? 'invalid' : ''}`}>{preview}</div>
        <div className="modal-actions">
          <button type="button" className="tool" onClick={props.onCancel}>
            Cancel
          </button>
          <button type="submit" className="tool go-button" disabled={!valid}>
            Use this scale
          </button>
        </div>
      </form>
    </ModalShell>
  );
}

/** Discoverable shortcut list ("?" button in the toolbar). */
export function ShortcutsModal(props: { onClose(): void }) {
  const groups: [string, [string, string][]][] = [
    [
      'Moving around',
      [
        ['Drag (left button)', 'Move around the plan (in Count, drag boxes a symbol)'],
        ['Hold Space + drag', 'Move around in any mode, even while measuring'],
        ['Scroll', 'Move up and down'],
        ['Shift + scroll', 'Zoom in and out (also Ctrl + scroll)'],
        ['Shift + two-finger swipe', 'Zoom on a trackpad (or pinch)'],
        ['+ (or =)  -', 'Zoom in / out'],
        ['F · Shift + F', 'Fit the whole page · fit the width'],
        ['L', 'Lock / unlock the page so scrolling and dragging can’t move it'],
      ],
    ],
    [
      'Pages',
      [
        ['←  →  (or Page Up / Page Down)', 'Previous / next page'],
        ['Home · End', 'First / last page'],
        ['G (or Ctrl + G)', 'Go to a sheet by number or name'],
        ['Click a sheet number on the plan', 'Go to that sheet (in Move Around, where it’s underlined)'],
        ['B', 'Two sheets side by side · again to close it'],
        ['Shift + B', 'The second sheet in its own window, for another monitor · again to put it back'],
        ['F11', 'In that window: full screen · again, or Esc, to leave it'],
        ['Ctrl + F', 'Find words on every sheet · Enter goes to the next one'],
        ['Ctrl + O', 'Open another project'],
      ],
    ],
    [
      'Tools',
      [
        ['V · C · M · A', 'Move Around · Set Scale · Measure · Quick Area'],
        ['W · T · Shift + C', 'Measure walls · trim · ceilings'],
        ['O · K', 'Openings (doors and windows) · Count symbols'],
        ['Shift + N', 'Notes and highlights: click to write, drag to highlight'],
        ['Click, click…', 'Add points when measuring'],
        ['Double-click or Enter', 'Finish a measurement'],
        ['Ctrl + click', 'Place a point without snapping to other lines'],
        ['Enter (Quick Area)', 'Keep the room you just filled · Esc throws it away'],
        ['Esc', 'Cancel whatever you’re doing · close the window on top'],
      ],
    ],
    [
      'Editing',
      [
        ['Right-click a measurement', 'Rename, wall ↔ trim, paint code, zoom to it, delete'],
        ['Ctrl + Z', 'Undo a point while drawing · otherwise undo the last change'],
        ['Ctrl + Y (or Ctrl + Shift + Z)', 'Redo'],
        ['Delete (or Backspace)', 'Remove the selected measurement'],
        ['H', 'History for this page'],
      ],
    ],
    [
      'Windows',
      [
        // the tool's own windows (Paint: Q for the quote)
        // With two or more tools, each key says which tab it works on.
        ...toolsInUse().flatMap((t, _i, all) =>
          t.shortcuts.map((r): [string, string] => [r.keys, all.length > 1 ? `${r.what} (${t.name} tab)` : r.what]),
        ),
        ['P', 'Show / hide the Measurements list'],
        ['Shift + P', 'The Measurements list in its own window, for another monitor · again to put it back'],
        ['N', 'Show names on the plan'],
        ['Ctrl + S', 'Nothing needed — everything saves as you go'],
        ['Drag a box by its top', 'Moves it off the plan; double-click puts it back'],
        ['?', 'This list'],
      ],
    ],
  ];
  return (
    <ModalShell title="Handy shortcuts" onCancel={props.onClose} className="shortcuts-modal">
      <div className="shortcut-list">
        {groups.map(([title, rows]) => (
          <div className="shortcut-group" key={title}>
            <div className="shortcut-group-title">{title}</div>
            {rows.map(([keys, what]) => (
              <div className="shortcut-row" key={keys}>
                <span className="shortcut-keys">{keys}</span>
                <span>{what}</span>
              </div>
            ))}
          </div>
        ))}
      </div>
      <div className="modal-actions">
        <button className="tool go-button" onClick={props.onClose}>
          Got it
        </button>
      </div>
    </ModalShell>
  );
}

export interface CopyTarget {
  pageNum: number;
  label: string;
  /** Measurements already on that page. */
  count: number;
  /** What happens to its scale: "no scale yet: gets 1:100", "1:50: sizes follow it"… */
  note?: string;
  /** Not the same sheet size as the page being copied. */
  otherSize?: boolean;
}

/**
 * Copy this page's measurements to other pages (typical floors). Copies are
 * added to what's already there; each page's History can take them off.
 */
export function CopyToPagesModal(props: {
  sourceLabel: string;
  count: number;
  targets: CopyTarget[];
  onCopy(pages: number[]): void;
  onCancel(): void;
}) {
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const all = picked.size === props.targets.length && props.targets.length > 0;
  const toggle = (n: number) =>
    setPicked((s) => {
      const next = new Set(s);
      if (next.has(n)) next.delete(n);
      else next.add(n);
      return next;
    });
  return (
    <ModalShell title="Copy to other pages" onCancel={props.onCancel}>
      <p className="modal-text">
        Copies the {props.count} measurement{props.count === 1 ? '' : 's'} on <strong>{props.sourceLabel}</strong> to
        the pages you pick, in the same spots on the sheet: handy for floors that repeat. They're added to what's
        already there.
      </p>
      {props.targets.length === 0 ? (
        <p className="modal-text">This project has no other pages.</p>
      ) : (
        <>
          <label className="copy-all">
            <input
              type="checkbox"
              checked={all}
              onChange={() => setPicked(all ? new Set() : new Set(props.targets.map((t) => t.pageNum)))}
            />
            <span>All pages</span>
          </label>
          <div className="copy-list" role="group" aria-label="Pages to copy to">
            {props.targets.map((t) => (
              <label key={t.pageNum} className="copy-row">
                <input type="checkbox" checked={picked.has(t.pageNum)} onChange={() => toggle(t.pageNum)} />
                <span className="copy-name">{t.label}</span>
                <span className="copy-meta">
                  {t.count > 0 ? `${t.count} already` : 'empty'}
                  {t.note ? ` · ${t.note}` : ''}
                  {t.otherSize ? ' · different sheet size' : ''}
                </span>
              </label>
            ))}
          </div>
        </>
      )}
      <div className="modal-actions">
        <button className="tool" onClick={props.onCancel}>
          Cancel
        </button>
        <button
          className="tool go-button"
          disabled={picked.size === 0}
          onClick={() => props.onCopy(props.targets.filter((t) => picked.has(t.pageNum)).map((t) => t.pageNum))}
        >
          {picked.size === 0 ? 'Copy' : `Copy to ${picked.size} page${picked.size === 1 ? '' : 's'}`}
        </button>
      </div>
    </ModalShell>
  );
}
