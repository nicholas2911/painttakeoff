import type { CountMeasurement } from '../../measure/measureStore';

/** Picked in the list: make a new one for this count. */
export const NEW_ITEM = '+new';

/** What a symbol count stands for, from the job's list, by group. */
export default function CountPicker(props: {
  m: CountMeasurement;
  /** "Device", "Fixture". */
  what: string;
  /** "Not electrical". */
  notOurs: string;
  items: readonly { id: string; code: string; name: string; group: string }[];
  groups: readonly (readonly [string, string])[];
  /** Its id; 'none' = not this trade's; '' = not said yet. */
  value: string;
  onPick(id: string | null): void;
  className?: string;
}) {
  const what = props.what.toLowerCase();
  return (
    <select
      className={props.className}
      aria-label={`${props.what} for ${props.m.label}`}
      value={props.value}
      onChange={(e) => props.onPick(e.target.value || null)}
    >
      <option value="">Pick {/^[aeiou]/.test(what) ? 'an' : 'a'} {what}…</option>
      {props.groups.map(([id, name]) => {
        const list = props.items.filter((d) => d.group === id);
        return (
          list.length > 0 && (
            <optgroup key={id} label={name}>
              {list.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.code} — {d.name || 'no name'}
                </option>
              ))}
            </optgroup>
          )
        );
      })}
      <option value={NEW_ITEM}>+ New {what}…</option>
      <option value="none">{props.notOurs}</option>
    </select>
  );
}
