import { useEffect, useRef, useState } from 'react';
import { readCommas } from '../measure/units';
import { useSelectOnFocus } from '../useSelectOnFocus';

/**
 * Read a number the way people type it: "1,200", "$500", "12.5%", " 40 ".
 * A comma before three digits is a thousands separator, before one or two
 * a decimal ("2,4" in Quebec). Anything else → NaN, so a typo never quietly
 * becomes a different number (parseFloat("1,200") is 1).
 */
export function parseNumber(text: string): number {
  const t = readCommas(text.trim().replace(/[$%\s]/g, ''));
  if (!/^-?(\d+\.?\d*|\.\d+)$/.test(t)) return NaN;
  return parseFloat(t);
}

/**
 * A number box you can empty and retype. The old `type=number` boxes were
 * bound straight to the saved value: clearing one snapped the old number
 * back, so typing 65 over 55 gave 5565, and rounding for display changed
 * 312.5 to 313 mid-typing. Here the text is yours while you type; each
 * valid number is saved as you go, and leaving the box shows the saved
 * value again (so a half-typed or bad entry just goes back).
 */
export default function NumberBox(props: {
  value: number;
  onChange(v: number): void;
  /** How the saved value is shown when you're not typing. */
  format?: (v: number) => string;
  /** Extra rule a typed number must pass to be saved (e.g. > 0). */
  accept?: (v: number) => boolean;
  className?: string;
  style?: React.CSSProperties;
  placeholder?: string;
  'aria-label'?: string;
  title?: string;
  /** Enter in the box (after it saves). */
  onEnter?(): void;
  /** Can always be emptied again (NaN), whatever is in it. */
  canEmpty?: boolean;
}) {
  const show = (v: number) => (Number.isFinite(v) ? (props.format ? props.format(v) : String(v)) : '');
  const [text, setText] = useState<string | null>(null);
  const editing = text !== null;
  const inputRef = useRef<HTMLInputElement>(null);
  const select = useSelectOnFocus();
  // A value changed from outside while typing (undo, reset) wins.
  const last = useRef(props.value);
  // The last number typed out (or there to begin with), not one passed
  // through while deleting.
  const before = useRef(props.value);
  // A box with no number yet (NaN) can be emptied again; any other keeps its.
  const blank = useRef(false);
  useEffect(() => {
    if (editing && Math.abs(props.value - last.current) > 1e-9) {
      setText(show(props.value));
      before.current = props.value;
    }
    last.current = props.value;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.value]);
  const ok = (x: number) => Number.isFinite(x) && x >= 0 && (props.accept ? props.accept(x) : true);
  return (
    <input
      ref={inputRef}
      type="text"
      inputMode="decimal"
      className={props.className}
      style={props.style}
      placeholder={props.placeholder}
      aria-label={props['aria-label']}
      title={props.title}
      value={editing ? text : show(props.value)}
      onFocus={(e) => {
        setText(show(props.value));
        before.current = props.value;
        blank.current = !!props.canEmpty || Number.isNaN(props.value);
        // Select the number so typing replaces it.
        select.soon(e.currentTarget);
      }}
      onChange={(e) => {
        select.cancel();
        setText(e.target.value);
        // Emptied or not a number: back to what it was, not to the last
        // digits on the way there (248 → 24 → 2 → empty is not 2).
        const typed = parseNumber(e.target.value);
        if (ok(typed) && e.target.value.length >= (text ?? '').length) before.current = typed;
        const x = ok(typed) ? typed : blank.current && e.target.value.trim() === '' ? NaN : before.current;
        if (Number.isNaN(x) ? !Number.isNaN(props.value) : !(Math.abs(x - props.value) <= 1e-9)) {
          last.current = x;
          props.onChange(x);
        }
      }}
      onBlur={() => {
        select.cancel();
        setText(null);
      }}
      onKeyDown={(e) => {
        select.now();
        if (e.key === 'Enter') {
          e.preventDefault();
          if (props.onEnter) props.onEnter();
          else e.currentTarget.blur();
        } else if (e.key === 'Escape' && editing && !ok(parseNumber(text ?? '')) && !(text === '' && Number.isNaN(props.value))) {
          // Esc with a bad entry: put the saved number back, stay in the box.
          e.preventDefault();
          setText(show(props.value));
        }
      }}
    />
  );
}
